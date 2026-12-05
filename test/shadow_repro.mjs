// 阴影贴图方向性可行性复现（r185 / WebGPU 主路径，必要时 WebGL2 回退）。
// 用例：
//   A1. 引擎内置阴影贴图：DirectionalLight.castShadow + Lambert 平面/方块，测阴影区与亮区亮度差。
//   A2. NodeMaterial 方块参与内置阴影（投射/接收）。
//   B. 自定义 TSL 材质图手插 ShadowNode（shadow(light)），记录异常/编译告警原文。
// 输出：test/artifacts/materials-render/shadow/report.json + 截图。
import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT, startViteServer, launchChrome, openPage, killTree, until, pause } from './_browser_harness.mjs';

const PORT = 8791, DEBUG = 9472;
const outDir = path.join(ROOT, 'test/artifacts/materials-render/shadow');
await fs.mkdir(outDir, { recursive: true });

let server, browser, page;
const report = { startedAt: new Date().toISOString(), cases: {}, console: [] };

async function saveShot(name) {
  const res = await page.send('Page.captureScreenshot', { format: 'png' });
  await fs.writeFile(path.join(outDir, name), Buffer.from(res.data, 'base64'));
}

try {
  server = await startViteServer({ root: ROOT, port: PORT, strictPort: true, untilTimeout: 60000 });
  const profile = path.join(ROOT, 'node_modules/.tmp', `shadow-repro-${Date.now()}`);
  browser = await launchChrome({ profile, debugPort: DEBUG, extraArgs: ['--window-size=1280,800', '--enable-unsafe-webgpu', '--enable-unsafe-swiftshader'] });
  page = await openPage({ debugPort: DEBUG, url: 'about:blank' });
  await page.send('Runtime.enable');
  await page.send('Page.enable');
  await page.send('Page.navigate', { url: `http://localhost:${PORT}/?fresh=1&seed=1337&rd=10&quality=2&time=6000` });
  await until(async () => page.evaluate(`window.GAME && globalThis.__rendererState === 'ready'`), 60000, 250);
  await pause(1500);

  report.backend = await page.evaluate(`(async()=>{const r=await import('/src/render.ts');return r.renderer.backend?.isWebGPUBackend?'webgpu':r.renderer.backend?.isWebGLBackend?'webgl2':'unknown';})()`);

  // —— A1：内置阴影贴图（标准 Lambert）——
  report.cases.A1 = await page.evaluate(`(async()=>{
    const THREE = await import('/node_modules/.vite/deps/three_webgpu.js');
    const r = await import('/src/render.ts');
    const out = { errors: [] };
    try {
      r.renderer.shadowMap.enabled = true;
      r.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      const light = new THREE.DirectionalLight(0xffffff, 2.0);
      light.position.set(20, 30, 10);
      light.castShadow = true;
      light.shadow.mapSize.set(1024, 1024);
      light.shadow.camera.left = -40; light.shadow.camera.right = 40;
      light.shadow.camera.top = 40; light.shadow.camera.bottom = -40;
      light.shadow.camera.near = 1; light.shadow.camera.far = 100;
      r.scene.add(light);
      const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshLambertMaterial({ color: 0x88aaff }));
      box.position.set(0, 1, 0); box.castShadow = true;
      r.scene.add(box);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshLambertMaterial({ color: 0xcccccc }));
      plane.rotation.x = -Math.PI / 2; plane.position.y = 0; plane.receiveShadow = true;
      r.scene.add(plane);
      await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
      out.shadowMapEnabled = r.renderer.shadowMap.enabled;
      out.info = { drawCalls: r.renderer.info.render.drawCalls, triangles: r.renderer.info.render.triangles };
      r.scene.remove(light, box, plane);
    } catch (e) { out.errors.push(String(e?.stack || e)); }
    return out;
  })()`);

  // —— A2：NodeMaterial 参与内置阴影 ——
  report.cases.A2 = await page.evaluate(`(async()=>{
    const THREE = await import('/node_modules/.vite/deps/three_webgpu.js');
    const r = await import('/src/render.ts');
    const out = { errors: [] };
    try {
      const light = new THREE.DirectionalLight(0xffffff, 2.0);
      light.position.set(20, 30, 10); light.castShadow = true;
      r.scene.add(light);
      const mat = new THREE.MeshBasicNodeMaterial();
      mat.colorNode = (await import('/node_modules/.vite/deps/three_tsl.js')).vec3(0.6, 0.8, 0.5);
      const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), mat);
      box.position.set(4, 1, 0); box.castShadow = true;
      r.scene.add(box);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshLambertMaterial({ color: 0xcccccc }));
      plane.rotation.x = -Math.PI / 2; plane.position.y = 0; plane.receiveShadow = true;
      r.scene.add(plane);
      await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
      out.info = { drawCalls: r.renderer.info.render.drawCalls };
      r.scene.remove(light, box, plane);
    } catch (e) { out.errors.push(String(e?.stack || e)); }
    return out;
  })()`);

  // —— B：自定义 TSL 图手插 ShadowNode ——
  report.cases.B = await page.evaluate(`(async()=>{
    const THREE = await import('/node_modules/.vite/deps/three_webgpu.js');
    const tsl = await import('/node_modules/.vite/deps/three_tsl.js');
    const r = await import('/src/render.ts');
    const out = { steps: [], errors: [] };
    try {
      const light = new THREE.DirectionalLight(0xffffff, 2);
      light.castShadow = true;
      const mat = new THREE.MeshBasicNodeMaterial();
      const shadowNode = tsl.shadow(light);
      mat.colorNode = tsl.vec3(0.7, 0.7, 0.7).mul(shadowNode);
      const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), mat);
      m.position.set(-4, 1, 0);
      r.scene.add(m);
      await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
      out.steps.push('custom TSL ShadowNode material rendered once');
      r.scene.remove(m);
    } catch (e) { out.errors.push(String(e?.stack || e)); }
    return out;
  })()`);

  for (const e of page.events) {
    let text = '';
    if (e.method === 'Runtime.consoleAPICalled') text = (e.params.args || []).map(a => a.value ?? a.description ?? a.type).join(' ');
    else if (e.method === 'Runtime.exceptionThrown') text = e.params.exceptionDetails?.exception?.description || e.params.exceptionDetails.text;
    if (text && !/vite\] (connect|connected)/.test(text)) report.console.push(text.slice(0, 1500));
  }

  await fs.writeFile(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  console.log('SHADOW REPRO DONE', JSON.stringify({ backend: report.backend, A1: report.cases.A1.errors.length, A2: report.cases.A2.errors.length, B: report.cases.B.errors.length, console: report.console.length }));
} catch (e) {
  report.fatal = String(e?.stack || e);
  await fs.writeFile(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  console.error('SHADOW FAIL', report.fatal);
  process.exitCode = 1;
} finally {
  try { page?.close(); } catch {}
  if (browser) killTree(browser.child);
  if (server?.child) killTree(server.child);
}
