// C 域渲染取证探针：四世界同机位截图 + 画质档 bundle GPU/CPU 时间 + 切档资源增长。
//
// 用法（持 DUT 锁后运行）：
//   WORLD=fantasy node test/c_render_evidence.mjs
//   WORLDS=natural,fantasy,nether,end node test/c_render_evidence.mjs
// 环境变量：SEED、QUALITY（0/1/2，默认 2）、SHOTS（逗号分隔镜头）、PORT/DEBUG 覆盖。
// 产物：test/artifacts/round-2026-12-05/C/<world>-<shot>.png + c-evidence-<world>.json
// 口径：整帧 GPU ms 来自 ?gputimer=1 → __mcGpuMs；逐 pass 单价不在本探针范围（见 effects-cost.md）。
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, startViteServer, launchChrome, openPage, killTree, until, pause, probeRenderer } from './_browser_harness.mjs';

const SEED = process.env.SEED || '1337';
const QUALITY = process.env.QUALITY || '2';
const WORLDS = (process.env.WORLDS || process.env.WORLD || 'fantasy').split(',').map((s) => s.trim()).filter(Boolean);
const SHOTS = (process.env.SHOTS || 'entry,sky-up,horizon,ground-close').split(',').map((s) => s.trim());
const PORT = Number(process.env.PORT || '8811');
const DEBUG = Number(process.env.DEBUG || '9511');

const outRoot = path.join(ROOT, 'test/artifacts/round-2026-12-05/C');
await fs.mkdir(outRoot, { recursive: true });

function provenance() {
  try { return { commitSha: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim() }; }
  catch { return { commitSha: 'unknown' }; }
}

async function runWorld(world, idx) {
  const port = PORT + idx;
  const debug = DEBUG + idx;
  const report = {
    world, seed: SEED, quality: QUALITY, startedAt: new Date().toISOString(),
    provenance: provenance(), shots: [], consoleErrors: [], shaderDiagnostics: [],
  };
  let server, browser, page;
  try {
    const query = new URLSearchParams({
      fresh: '1', seed: SEED, rd: '10', quality: QUALITY, smaa: '1', time: '6000',
      profile: '1', drs: '0', clouds: '2', gputimer: '1', world,
    });
    server = await startViteServer({ root: ROOT, port, strictPort: true, untilTimeout: 60000 });
    const profile = path.join(ROOT, 'node_modules/.tmp', `c-render-${world}-${Date.now()}`);
    browser = await launchChrome({ profile, debugPort: debug, extraArgs: ['--window-size=1600,900', '--enable-unsafe-webgpu', '--enable-unsafe-swiftshader'] });
    page = await openPage({ debugPort: debug, url: 'about:blank' });
    await page.send('Runtime.enable'); await page.send('Log.enable'); await page.send('Page.enable');

    const t0 = Date.now();
    await page.send('Page.navigate', { url: `http://localhost:${port}/?${query}` });
    await until(async () => page.evaluate(`window.GAME && globalThis.__rendererState === 'ready'`), 60000, 250);
    report.readyMs = Date.now() - t0;
    await pause(2000);

    await page.evaluate(`(()=>{
      try { document.getElementById('btnPlay')?.click(); } catch {}
      const ov = document.getElementById('overlay'); if (ov) ov.style.display = 'none';
      const hud = document.getElementById('hud'); if (hud) hud.style.display = 'none';
      document.documentElement.classList.add('game-input');
    })()`);
    await pause(1200);

    report.base = await page.evaluate(`(async()=>{
      const r = await import('/src/render.ts');
      return {
        backend: r.renderer.backend?.isWebGPUBackend ? 'webgpu' : r.renderer.backend?.isWebGLBackend ? 'webgl2' : 'unknown',
        visualQuality: (await import('/src/lighting_quality.ts')).visualQuality,
        post: { ready: r.postProcessing.ready, loading: r.postProcessing.loading, error: r.postProcessing.error, quality: r.postProcessing.quality, hasPipeline: !!r.postProcessing.pp },
        viewport: [innerWidth, innerHeight], canvas: [r.canvas.width, r.canvas.height],
      };
    })()`);
    report.gpu = await probeRenderer(page.evaluate);

    // 稳定后整帧 GPU/CPU 时间采样（200 帧窗口中位数）
    report.gpuSample = await page.evaluate(`(async()=>{
      const gpu = [], cpu = [];
      for (let i=0;i<200;i++){ await new Promise(res=>requestAnimationFrame(res));
        if (globalThis.__mcGpuMs != null) gpu.push(globalThis.__mcGpuMs);
        if (globalThis.__mcFrameCpuMs != null) cpu.push(globalThis.__mcFrameCpuMs);
      }
      const med = a => a.length ? [...a].sort((x,y)=>x-y)[Math.floor(a.length/2)] : null;
      return { gpuP50: med(gpu), gpuSamples: gpu.length, cpuP50: med(cpu) };
    })()`);

    report.renderAfterFrame = await page.evaluate(`(async()=>{
      const r = await import('/src/render.ts');
      await new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)));
      return { drawCalls: r.renderer.info.render.drawCalls, triangles: r.renderer.info.render.triangles,
        textures: r.renderer.info.memory.textures, geometries: r.renderer.info.memory.geometries };
    })()`);

    // 机位镜头
    const setPose = (yaw, pitch, dx=0, dy=0, dz=0) => page.evaluate(`(()=>{const p=window.GAME.player;p.yaw=${yaw};p.pitch=${pitch};p.vel.set(0,0,0);p.pos.x+=${dx};p.pos.y+=${dy};p.pos.z+=${dz};})()`);
    async function shot(name) {
      await pause(500);
      const res = await page.send('Page.captureScreenshot', { format: 'png' });
      const buf = Buffer.from(res.data, 'base64');
      const file = `${world}-${name}.png`;
      await fs.writeFile(path.join(outRoot, file), buf);
      const pose = await page.evaluate(`(()=>{const p=window.GAME.player;return {pos:{x:+p.pos.x.toFixed(3),y:+p.pos.y.toFixed(3),z:+p.pos.z.toFixed(3)},yaw:+p.yaw.toFixed(4),pitch:+p.pitch.toFixed(4)};})()`);
      report.shots.push({ name, file, bytes: buf.length, pose });
      return file;
    }
    if (SHOTS.includes('entry')) { await shot('entry'); }
    if (SHOTS.includes('ground-close')) { await setPose(0.65, -0.55, 0, 1.4, 0); await shot('ground-close'); }
    if (SHOTS.includes('sky-up')) { await setPose(0.65, 1.35, 0, -1.4, 0); await shot('sky-up'); }
    if (SHOTS.includes('horizon')) { await setPose(0.65, 0.05, 0, 0, 0); await shot('horizon'); }
    if (SHOTS.includes('planet')) {
      await page.evaluate(`(()=>{const p=window.GAME.player;p.yaw=0.47;p.pitch=0.5;p.vel.set(0,0,0);})()`);
      await pause(600); await shot('planet');
    }

    // 切档资源增长：q2→q1→q2→q0→q2 循环，比对 textures/geometries
    report.cycleResource = await page.evaluate(`(async()=>{
      const r = await import('/src/render.ts');
      const snap = () => ({ textures: r.renderer.info.memory.textures, geometries: r.renderer.info.memory.geometries,
        drawCalls: r.renderer.info.render.drawCalls, triangles: r.renderer.info.render.triangles });
      const before = snap();
      const rows = [];
      for (const q of [2,1,2,0,2,1,0,2,1,2]) {
        r.setVisualQuality(q);
        await new Promise(res=>setTimeout(res,350));
        rows.push({ q, after: snap() });
      }
      await new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)));
      const after = snap();
      return { before, after, rows, growth: { textures: after.textures-before.textures, geometries: after.geometries-before.geometries } };
    })()`);

    for (const e of page.events) {
      let text = '';
      if (e.method === 'Runtime.consoleAPICalled') text = (e.params.args || []).map(a => a.value ?? a.description ?? a.type).join(' ');
      else if (e.method === 'Runtime.exceptionThrown') text = e.params.exceptionDetails?.exception?.description || e.params.exceptionDetails.text;
      else if (e.method === 'Log.entryAdded') text = `${e.params.entry?.source || ''} ${e.params.entry?.text || ''}`;
      if (!text || /favicon/i.test(text)) continue;
      if (/WGSL|WebGPU|Shader|shader|Invalid|invalid|pipeline|Pipeline|Tint|GPUDevice|error/i.test(text)) report.shaderDiagnostics.push(text.slice(0, 1200));
      if (/error|exception/i.test(e.method)) report.consoleErrors.push(text.slice(0, 1200));
    }

    report.finishedAt = new Date().toISOString();
    await fs.writeFile(path.join(outRoot, `c-evidence-${world}.json`), JSON.stringify(report, null, 2));
    console.log(`[C] ${world}: backend=${report.base?.backend} gpuP50=${report.gpuSample?.gpuP50} cycleGrowth=${JSON.stringify(report.cycleResource?.growth)} shots=${report.shots.length}`);
  } catch (e) {
    report.fatal = String(e?.stack || e);
    await fs.writeFile(path.join(outRoot, `c-evidence-${world}.json`), JSON.stringify(report, null, 2));
    console.error(`[C] FAIL ${world}`, report.fatal);
  } finally {
    try { page?.close(); } catch {}
    if (browser) killTree(browser.child);
    if (server?.child) killTree(server.child);
  }
}

for (let i = 0; i < WORLDS.length; i++) {
  await runWorld(WORLDS[i], i);
}
console.log('[C] evidence done →', outRoot);
