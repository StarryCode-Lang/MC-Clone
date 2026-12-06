// C 域渲染取证探针：四世界同机位截图 + 画质档 bundle GPU/CPU 时间 + 切档资源增长。
//
// 用法（持 DUT 锁后运行）：
//   WORLD=fantasy node test/c_render_evidence.mjs
//   WORLDS=natural,fantasy,nether,end node test/c_render_evidence.mjs
// 环境变量：SEED、QUALITY（0/1/2，默认 2）、SHOTS（逗号分隔镜头）、PORT/DEBUG 覆盖。
// 产物：test/artifacts/round-2026-12-05/C/<world>-<shot>.png + c-evidence-<world>.json
// 口径：整帧 GPU ms 来自 ?gputimer=1 → __mcGpuMs；逐 pass 单价不在本探针范围（见 effects-cost.md）。
//
// MODE（2026-12-06 C 域新增，默认 legacy 行为不变）：
//   MODE=legacy  传统四世界取证（默认）
//   MODE=cycle   FND-C-009 短切档资源归因：2-3 轮切档，逐段记 textures/geometries + 按名归集的
//                已注册纹理清单（memoryMap），产物 c-cycle-<world>.json
//   MODE=backend 后端回退与首帧取证：default / ?gl2=1 强制 WebGL2 / 注入移除 navigator.gpu 触发
//                自动回退三例，记录后端字段、错误面板、帧调用增量与首帧截图，产物 c-backend.json
// OUT_DIR 可覆盖产物目录（默认 legacy 目录）。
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
const MODE = (process.env.MODE || 'legacy').toLowerCase();

const outRoot = path.join(ROOT, process.env.OUT_DIR || 'test/artifacts/round-2026-12-05/C');
await fs.mkdir(outRoot, { recursive: true });

function provenance() {
  try { return { commitSha: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim() }; }
  catch { return { commitSha: 'unknown' }; }
}

// GPU/防节流开关：缺 --enable-gpu / 防后台节流参数时，headless 下 renderer.init 会长时间
// pending、rAF 被节流，首帧永远等不到（主控 boot_attrib_probe 同款参数）。
const CHROME_FLAGS = [
  '--enable-gpu', '--enable-unsafe-webgpu', '--enable-unsafe-swiftshader',
  '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion',
];

async function preparePage(page) {
  await page.send('Page.bringToFront');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
}

/** 资源快照：info.memory 计数 + memoryMap 中仅纹理类键按名归集（探针侧只读注入，不改生产代码）。 */
async function snapResources(evaluate) {
  return evaluate(`(async()=>{
    const r = await import('/src/render.ts');
    const info = r.renderer.info;
    const byName = {};
    const texList = [];
    const ctorHist = {};
    let mapSize = 0, nonTex = 0;
    if (info.memoryMap) {
      mapSize = info.memoryMap.size;
      for (const [t, size] of info.memoryMap) {
        const ctor = t?.constructor?.name || '?';
        ctorHist[ctor] = (ctorHist[ctor] || 0) + 1;
        const isTex = !!(t.isTexture || t.isRenderTargetTexture || t.isDepthTexture || t.isVideoTexture || t.isCanvasTexture || t.isDataTexture);
        if (!isTex) { nonTex++; continue; }
        const name = t.name || '(unnamed)';
        const w = (t.image && (t.image.width || t.width)) || 0;
        const h = (t.image && (t.image.height || t.height)) || 0;
        const e = byName[name] || { count: 0, sizes: [], wh: [], flags: [] };
        e.count++;
        e.sizes.push(size);
        e.wh.push(w + 'x' + h);
        if (t.isDepthTexture) e.flags.push('depth');
        texList.push({ name, ctor: t.constructor?.name || null, isRT: !!t.isRenderTargetTexture, isDepth: !!t.isDepthTexture, w, h, size });
      }
    }
    for (const k of Object.keys(byName)) {
      byName[k].sizes = [...new Set(byName[k].sizes)];
      byName[k].wh = [...new Set(byName[k].wh)];
      byName[k].flags = [...new Set(byName[k].flags)];
    }
    return {
      textures: info.memory.textures, geometries: info.memory.geometries,
      renderTargets: info.memory.renderTargets, texturesSize: info.memory.texturesSize,
      mapSize, nonTex, ctorHist, texList, byName,
      post: { ready: r.postProcessing.ready, loading: !!r.postProcessing.loading, quality: r.postProcessing.quality, hasPipeline: !!r.postProcessing.pp },
    };
  })()`);
}

function diffByName(a, b) {
  const out = {};
  for (const name of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    const ca = a[name]?.count || 0, cb = b[name]?.count || 0;
    if (cb !== ca) out[name] = { baseline: ca, final: cb, delta: cb - ca };
  }
  return out;
}

function collectConsole(page, report) {
  for (const e of page.events) {
    let text = '';
    if (e.method === 'Runtime.consoleAPICalled') text = (e.params.args || []).map((x) => x.value ?? x.description ?? x.type).join(' ');
    else if (e.method === 'Runtime.exceptionThrown') text = e.params.exceptionDetails?.exception?.description || e.params.exceptionDetails.text;
    else if (e.method === 'Log.entryAdded') text = `${e.params.entry?.source || ''} ${e.params.entry?.text || ''}`;
    if (!text || /favicon/i.test(text)) continue;
    if (/error|exception/i.test(e.method)) report.consoleErrors.push(text.slice(0, 1200));
  }
}

/** FND-C-009：2-3 轮短切档资源归因（不是 30 轮正式样本）。 */
async function runCycle(world, idx) {
  const port = PORT + idx, debug = DEBUG + idx;
  const report = { world, seed: SEED, mode: 'cycle', startedAt: new Date().toISOString(), provenance: provenance(), steps: [], consoleErrors: [] };
  let server, browser, page;
  try {
    const query = new URLSearchParams({
      fresh: '1', seed: SEED, rd: '10', quality: '2', smaa: '1', time: '6000',
      profile: '1', drs: '0', clouds: '2', gputimer: '1', world,
    });
    server = await startViteServer({ root: ROOT, port, strictPort: true, untilTimeout: 60000 });
    const profile = path.join(ROOT, 'node_modules/.tmp', `c-cycle-${world}-${Date.now()}`);
    browser = await launchChrome({ profile, debugPort: debug, extraArgs: ['--window-size=1600,900', ...CHROME_FLAGS] });
    page = await openPage({ debugPort: debug, url: 'about:blank' });
    await page.send('Runtime.enable'); await page.send('Log.enable'); await page.send('Page.enable');
    await preparePage(page);
    const t0 = Date.now();
    await page.send('Page.navigate', { url: `http://localhost:${port}/?${query}` });
    await until(async () => page.evaluate(`window.GAME && globalThis.__rendererState === 'ready'`), 60000, 250);
    report.readyMs = Date.now() - t0;
    await pause(1500);
    await page.evaluate(`(()=>{try{document.getElementById('btnPlay')?.click();}catch{}const ov=document.getElementById('overlay');if(ov)ov.style.display='none';const hud=document.getElementById('hud');if(hud)hud.style.display='none';document.documentElement.classList.add('game-input');})()`);
    await pause(1000);

    report.base = await page.evaluate(`(async()=>{const r=await import('/src/render.ts');const b=r.renderer.backend;return {backend:b?.isWebGPUBackend?'webgpu':b?.isWebGLBackend?'webgl2':'unknown',ctor:b?.constructor?.name||null,viewport:[innerWidth,innerHeight],canvas:[r.canvas.width,r.canvas.height]};})()`);

    report.baseline = await snapResources(page.evaluate);
    // 2.5 轮短切档：q2 基线 → 1 → 0 → 2 → 1 → 2（5 次 setVisualQuality）。
    const seq = [1, 0, 2, 1, 2];
    for (const q of seq) {
      const before = await snapResources(page.evaluate);
      await page.evaluate(`(async()=>{const m=await import('/src/render.ts');m.setVisualQuality(${q});})()`);
      await until(async () => {
        const st = await page.evaluate(`(async()=>{const m=await import('/src/render.ts');return {loading:!!m.postProcessing.loading};})()`);
        return !st.loading;
      }, 5000, 120).catch(() => null);
      await pause(350);
      await page.evaluate(`new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)))`);
      const after = await snapResources(page.evaluate);
      report.steps.push({
        q, before, after,
        delta: { textures: after.textures - before.textures, geometries: after.geometries - before.geometries, renderTargets: after.renderTargets - before.renderTargets },
      });
    }
    await pause(500);
    report.final = await snapResources(page.evaluate);
    report.growth = {
      textures: report.final.textures - report.baseline.textures,
      geometries: report.final.geometries - report.baseline.geometries,
      renderTargets: report.final.renderTargets - report.baseline.renderTargets,
    };
    report.staleByFinal = diffByName(report.baseline.byName, report.final.byName);
    collectConsole(page, report);
    report.finishedAt = new Date().toISOString();
    await fs.writeFile(path.join(outRoot, `c-cycle-${world}.json`), JSON.stringify(report, null, 2));
    console.log(`[C-cycle] ${world}: backend=${report.base.backend} growth=${JSON.stringify(report.growth)} stale=${JSON.stringify(report.staleByFinal)}`);
  } catch (e) {
    report.fatal = String(e?.stack || e);
    await fs.writeFile(path.join(outRoot, `c-cycle-${world}.json`), JSON.stringify(report, null, 2));
    console.error(`[C-cycle] FAIL ${world}`, report.fatal);
  } finally {
    try { page?.close(); } catch {}
    if (browser) killTree(browser.child);
    if (server?.child) killTree(server.child);
  }
}

/** 后端回退与首帧取证：default / ?gl2=1 / 注入移除 navigator.gpu 三例。 */
async function runBackend() {
  const port = 8797, debug = 9452;
  const report = { startedAt: new Date().toISOString(), provenance: provenance(), cases: [], consoleErrors: [] };
  let server, browser, page;
  try {
    server = await startViteServer({ root: ROOT, port, strictPort: true, untilTimeout: 60000 });
    const profile = path.join(ROOT, 'node_modules/.tmp', `c-backend-${Date.now()}`);
    browser = await launchChrome({ profile, debugPort: debug, extraArgs: ['--window-size=1600,900', ...CHROME_FLAGS] });
    page = await openPage({ debugPort: debug, url: 'about:blank' });
    await page.send('Runtime.enable'); await page.send('Log.enable'); await page.send('Page.enable');
    await preparePage(page);

    const cases = [
      { id: 'default', gl2: null, removeGpu: false },
      { id: 'gl2-forced', gl2: '1', removeGpu: false },
      { id: 'gpu-lost-fallback', gl2: null, removeGpu: true },
    ];
    for (const c of cases) {
      const errorsBefore = (page.errors || []).length;
      const query = new URLSearchParams({ fresh: '1', seed: SEED, rd: '10', quality: QUALITY, smaa: '1', time: '6000', drs: '0', clouds: '2', world: 'fantasy' });
      if (c.gl2) query.set('gl2', c.gl2);
      if (c.removeGpu) {
        await page.send('Page.addScriptToEvaluateOnNewDocument', {
          source: 'try{Object.defineProperty(navigator,"gpu",{value:undefined,configurable:true,writable:true});}catch(e){}',
        });
      }
      const t0 = Date.now();
      await page.send('Page.navigate', { url: `http://localhost:${port}/?${query}` });
      let state = 'timeout';
      try {
        await until(async () => {
          const s = await page.evaluate(`globalThis.__rendererState || 'pending'`);
          return s === 'ready' || s === 'failed';
        }, 60000, 250);
        state = await page.evaluate(`globalThis.__rendererState || 'pending'`);
      } catch { state = 'timeout'; }
      const readyMs = Date.now() - t0;
      // 首帧判据：__mcPlaying 每帧在越过 ready 准入后写入（__mcFrameCpuMs 仅 ?profile=1 非零，不用它）。
      let playing = false;
      try {
        await until(async () => (await page.evaluate(`window.__mcPlaying !== undefined`)) === true, 8000, 200);
        playing = true;
      } catch { playing = false; }
      await pause(400);
      const info = await page.evaluate(`(async()=>{
        const r=await import('/src/render.ts');
        const b=r.renderer.backend;
        const calls0=r.renderer.info.render.calls;
        await new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)));
        const calls1=r.renderer.info.render.calls;
        return {
          backend: b?.isWebGPUBackend?'webgpu':b?.isWebGLBackend?'webgl2':'unknown',
          ctor: b?.constructor?.name||null,
          errorPanel: !!document.getElementById('rendererError'),
          canvas:[r.canvas.width,r.canvas.height],
          playing: window.__mcPlaying !== undefined,
          callsDelta: calls1-calls0,
          post:{ready:r.postProcessing.ready,loading:!!r.postProcessing.loading,quality:r.postProcessing.quality,hasPipeline:!!r.postProcessing.pp},
        };
      })()`).catch((e) => ({ fatal: String(e) }));
      const shot = `backend-${c.id}.png`;
      const res = await page.send('Page.captureScreenshot', { format: 'png' });
      const buf = Buffer.from(res.data, 'base64');
      await fs.writeFile(path.join(outRoot, shot), buf);
      const exceptions = (page.errors || []).slice(errorsBefore)
        .map((e) => String(e?.exception?.description || e?.text || e).slice(0, 800));
      report.cases.push({ id: c.id, query: query.toString(), removeGpu: c.removeGpu, readyMs, state, playing, shot, bytes: buf.length, exceptions, ...info });
      console.log(`[C-backend] ${c.id}: state=${state} backend=${info.backend} playing=${playing} callsDelta=${info.callsDelta} panel=${info.errorPanel} exc=${exceptions.length}`);
    }
    collectConsole(page, report);
    report.finishedAt = new Date().toISOString();
    await fs.writeFile(path.join(outRoot, 'c-backend.json'), JSON.stringify(report, null, 2));
  } catch (e) {
    report.fatal = String(e?.stack || e);
    await fs.writeFile(path.join(outRoot, 'c-backend.json'), JSON.stringify(report, null, 2));
    console.error('[C-backend] FAIL', report.fatal);
  } finally {
    try { page?.close(); } catch {}
    if (browser) killTree(browser.child);
    if (server?.child) killTree(server.child);
  }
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

if (MODE === 'cycle') {
  await runCycle(WORLDS[0] || 'fantasy', 0);
  console.log('[C] cycle done →', outRoot);
} else if (MODE === 'backend') {
  await runBackend();
  console.log('[C] backend done →', outRoot);
} else {
  for (let i = 0; i < WORLDS.length; i++) {
    await runWorld(WORLDS[i], i);
  }
  console.log('[C] evidence done →', outRoot);
}
