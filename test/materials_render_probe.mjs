// 材质/渲染路径取证探针（基线 / 修复后复用）。
// 环境变量：
//   PHASE=baseline|after        证据子目录
//   WORLD=natural|fantasy       世界类型
//   GL2=0|1                    1 强制 WebGL2 回退
//   SEED=1337                  固定种子
//   SHOTS=entry,sky,horizon    要拍的镜头
// 输出：test/artifacts/materials-render/<phase>/ 下 JSON + PNG。
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, startViteServer, launchChrome, openPage, killTree, until, pause, probeRenderer } from './_browser_harness.mjs';

const PHASE = process.env.PHASE || 'baseline';
const WORLD = process.env.WORLD || 'natural';
const GL2 = process.env.GL2 === '1';
const SEED = process.env.SEED || '1337';
const PORT = 8791, DEBUG = 9471;
const outRoot = path.join(ROOT, 'test/artifacts/materials-render', PHASE);
await fs.mkdir(outRoot, { recursive: true });

const provenance = (() => {
  const commitSha = (() => { try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })();
  const dirty = (() => { try { return execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return ''; } })();
  return { commitSha, dirtyLines: dirty ? dirty.split('\n') : [] };
})();

const query = new URLSearchParams({
  fresh: '1', seed: SEED, rd: '10', quality: '2', smaa: '1', time: '6000',
  profile: '1', drs: '0', clouds: '2', ...(GL2 ? { gl2: '1' } : {}), ...(WORLD === 'fantasy' ? { world: 'fantasy' } : {}),
});

let server, browser, page;
const report = {
  startedAt: new Date().toISOString(), phase: PHASE, world: WORLD, gl2: GL2, seed: SEED,
  provenance, url: `/?${query}`, shots: [], consoleErrors: [], shaderDiagnostics: [],
};

try {
  server = await startViteServer({ root: ROOT, port: PORT, strictPort: true, untilTimeout: 60000 });
  const profile = path.join(ROOT, 'node_modules/.tmp', `mat-render-${PHASE}-${Date.now()}`);
  browser = await launchChrome({ profile, debugPort: DEBUG, extraArgs: ['--window-size=1600,900', '--enable-unsafe-webgpu', '--enable-unsafe-swiftshader'] });
  page = await openPage({ debugPort: DEBUG, url: 'about:blank' });
  await page.send('Runtime.enable');
  await page.send('Log.enable');
  await page.send('Page.enable');
  await page.send('Page.navigate', { url: `http://localhost:${PORT}/?${query}` });
  await until(async () => page.evaluate(`window.GAME && globalThis.__rendererState === 'ready'`), 60000, 250);
  await pause(2500);

  // 进入可玩视角（点开始按钮；无头下指针锁会失败被吞掉），隐藏菜单与 HUD 便于纯画面取证
  await page.evaluate(`(()=>{
    try { document.getElementById('btnPlay')?.click(); } catch {}
    const ov = document.getElementById('overlay'); if (ov) ov.style.display = 'none';
    const hud = document.getElementById('hud'); if (hud) hud.style.display = 'none';
    document.documentElement.classList.add('game-input');
  })()`);
  await pause(1200);

  // 后端与基础状态
  const base = await page.evaluate(`(async()=>{
    const r = await import('/src/render.ts');
    const l = await import('/src/lighting_quality.ts');
    return {
      backend: r.renderer.backend?.isWebGPUBackend ? 'webgpu' : r.renderer.backend?.isWebGLBackend ? 'webgl2' : 'unknown',
      visualQuality: l.visualQuality,
      post: { ready: r.postProcessing.ready, loading: r.postProcessing.loading, error: r.postProcessing.error, quality: r.postProcessing.quality, hasPipeline: !!r.postProcessing.pp },
      viewport: [innerWidth, innerHeight], canvas: [r.canvas.width, r.canvas.height],
    };
  })()`);
  report.base = base;
  report.gpu = await probeRenderer(page.evaluate);

  // 场景材质清单（SSR 遮罩判定依据）
  report.materialInventory = await page.evaluate(`(async()=>{
    const r = await import('/src/render.ts');
    const mats = new Map(); const order = new Set();
    r.scene.traverse((o)=>{
      const m = o.material; if(!m) return;
      const list = Array.isArray(m) ? m : [m];
      for(const mm of list){
        const key = mm.name || mm.type || 'anon';
        if(!mats.has(key)) mats.set(key,{ name:mm.name||'', type:mm.type, transparent:!!mm.transparent, depthWrite:mm.depthWrite!==false, side:mm.side, blending:mm.blending, fog:mm.fog!==false, meshes:0 });
        mats.get(key).meshes++;
      }
      if(o.renderOrder!==0) order.add(o.renderOrder);
    });
    return { materials:[...mats.values()], renderOrders:[...order] };
  })()`);

  // 帧后读一次渲染计数（info.render 每帧清零）
  report.renderAfterFrame = await page.evaluate(`(async()=>{
    const r = await import('/src/render.ts');
    await new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)));
    return { drawCalls: r.renderer.info.render.drawCalls, triangles: r.renderer.info.render.triangles };
  })()`);

  // 入口镜头（等待 player 挂载；GL2 启动较慢，避免读取 undefined）
  await page.evaluate(`(async()=>{for(let i=0;i<60;i++){if(window.GAME&&window.GAME.player)return;await new Promise(r=>requestAnimationFrame(r));}})()`);
  const entry = await page.evaluate(`(async()=>{
    const p = window.GAME.player;
    return { pos:{x:p.pos.x,y:p.pos.y,z:p.pos.z}, yaw:p.yaw, pitch:p.pitch };
  })()`);
  report.entryPose = entry;

  async function shot(name) {
    await pause(600);
    const res = await page.send('Page.captureScreenshot', { format: 'png' });
    const buf = Buffer.from(res.data, 'base64');
    const file = `${PHASE}-${name}.png`;
    await fs.writeFile(path.join(outRoot, file), buf);
    const px = await page.evaluate(`(async()=>{const img=new Image();img.src='data:image/png;base64,${res.data}';await img.decode();const c=document.createElement('canvas');c.width=160;c.height=90;const g=c.getContext('2d');g.drawImage(img,0,0,160,90);const d=g.getImageData(0,0,160,90).data;let min=255,max=0,sum=0,sum2=0,n=0;for(let k=0;k<d.length;k+=16){const v=(d[k]+d[k+1]+d[k+2])/3;min=Math.min(min,v);max=Math.max(max,v);sum+=v;sum2+=v*v;n++;}const mean=sum/n;return {min,max,mean,variance:sum2/n-mean*mean};})()`);
    report.shots.push({ name, file, bytes: buf.length, pixels: px, pose: await page.evaluate(`(()=>{const p=window.GAME.player;return {pos:{x:+p.pos.x.toFixed(3),y:+p.pos.y.toFixed(3),z:+p.pos.z.toFixed(3)},yaw:+p.yaw.toFixed(4),pitch:+p.pitch.toFixed(4)};})()`) });
    return file;
  }

  const setPose = (yaw, pitch, dx=0, dy=0, dz=0) => page.evaluate(`(()=>{const p=window.GAME.player;p.yaw=${yaw};p.pitch=${pitch};p.vel.set(0,0,0);p.pos.x+=${dx};p.pos.y+=${dy};p.pos.z+=${dz};})()`);

  await shot('entry');

  // 俯视近处地面/块面（凹凸串味脏边证据）
  await setPose(0.65, -0.55, 0, 1.4, 0);
  await pause(600);
  await shot('ground-close');

  // 抬头看天空（banding 证据）：实测正 pitch 朝上（负 pitch 朝下）
  await setPose(0.65, 1.35, 0, -1.4, 0);
  await pause(500);
  await shot('sky-up');

  // 水平远景（雾色趋同 / 背景抢主体）
  await setPose(0.65, 0.05, 0, 0, 0);
  await pause(500);
  await shot('horizon');

  // —— 资源释放：画质切档若干轮，对比 textures/geometries/RT 计数 ——
  report.cycleResource = await page.evaluate(`(async()=>{
    const r = await import('/src/render.ts');
    const snap = () => ({ textures: r.renderer.info.memory.textures, geometries: r.renderer.info.memory.geometries,
      drawCalls: r.renderer.info.render.drawCalls, triangles: r.renderer.info.render.triangles });
    const before = snap();
    const seq = [2,1,2,0,2,1,0,2,1,2];
    const rows = [];
    for(const q of seq){
      r.setVisualQuality(q);
      await new Promise(res=>setTimeout(res,350));
      rows.push({ q, after: snap() });
    }
    await new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)));
    const after = snap();
    return { before, after, rows, growth: { textures: after.textures-before.textures, geometries: after.geometries-before.geometries } };
  })()`);

  // 收集 console error / shader 诊断
  const shaderRe = /WGSL|WebGPU|Shader|shader|Invalid|invalid|pipeline|Pipeline|Tint|GPUDevice|error/i;
  for (const e of page.events) {
    let text = '';
    if (e.method === 'Runtime.consoleAPICalled') text = (e.params.args || []).map(a => a.value ?? a.description ?? a.type).join(' ');
    else if (e.method === 'Runtime.exceptionThrown') text = e.params.exceptionDetails?.exception?.description || e.params.exceptionDetails.text;
    else if (e.method === 'Log.entryAdded') text = `${e.params.entry?.source||''} ${e.params.entry?.text||''}`;
    if (!text || /favicon/i.test(text)) continue;
    if (shaderRe.test(text)) report.shaderDiagnostics.push(text.slice(0, 1200));
    if (/error|exception/i.test(e.method)) report.consoleErrors.push(text.slice(0, 1200));
  }

  report.finishedAt = new Date().toISOString();
  await fs.writeFile(path.join(outRoot, 'state.json'), JSON.stringify(report, null, 2));
  console.log('PROBE DONE', JSON.stringify({ phase: PHASE, backend: report.base.backend, materialKinds: report.materialInventory.materials.length, cycle: report.cycleResource.growth, errors: report.consoleErrors.length }));
} catch (e) {
  report.fatal = String(e?.stack || e);
  await fs.writeFile(path.join(outRoot, 'fatal.json'), JSON.stringify(report, null, 2));
  console.error('PROBE FAIL', report.fatal);
  process.exitCode = 1;
} finally {
  try { page?.close(); } catch {}
  if (browser) killTree(browser.child);
  if (server?.child) killTree(server.child);
}
