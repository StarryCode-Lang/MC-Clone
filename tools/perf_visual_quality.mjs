// 三档写实光影的 2K 真实浏览器回归。默认启动有界面 Chrome 以优先使用本地 GPU。
// 示例：node tools/perf_visual_quality.mjs
// 软件渲染诊断（结论不可外推真实显卡）：node tools/perf_visual_quality.mjs --headless
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveSpawnableBrowser } from '../test/browser_path.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (name, fallback = null) => {
  const eq = argv.find(v => v.startsWith(name + '='));
  if (eq) return eq.slice(name.length + 1);
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const has = name => argv.includes(name);
const outDir = path.resolve(root, arg('--out', 'test/artifacts/perf/visual-quality'));
const width = Number(arg('--width', '2560'));
const height = Number(arg('--height', '1440'));
const rd = Number(arg('--rd', '18'));
const fov = Number(arg('--fov', '80'));
const seed = Number(arg('--seed', '1337'));
const sampleMs = Number(arg('--ms', '12000'));
const warmMs = Number(arg('--warm-ms', '30000'));
const port = Number(arg('--port', '8773'));
const debugPort = Number(arg('--debug-port', '9453'));
const qualities = (arg('--qualities', '0,1,2')).split(',').map(Number);
const headless = has('--headless');
const profile = path.join(root, 'node_modules/.tmp', `visual-quality-${Date.now()}`);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, timeout = 60000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { const value = await fn(); if (value) return value; } catch { /* 启动期间重试 */ }
    await pause(200);
  }
  throw new Error('等待超时');
}

// 同一世界、同一机位、同一真实时间速度。手动驱动相机而不依赖帧数，避免低帧率改变线速度。
async function placeScenario(kind, start) {
  const r = await import('/src/render.ts');
  const { player } = await import('/src/player.ts');
  const { heightAt, SEA, treeAt } = await import('/src/worldgen.ts');
  const { _setBobAmp, _setWalkPhase, _setCreative, _setFlying, _setFastFlight } = await import('/src/config.ts');
  const { keys } = await import('/src/player.ts');
  const { wCur } = await import('/src/weather.ts');
  const c = await import('/src/config.ts');
  keys.KeyW = false; keys.ShiftLeft = false; keys.ControlLeft = false;
  _setCreative(kind !== 'walk'); _setFlying(kind === 'fly'); _setFastFlight(kind === 'fly');
  c._setFovBase(FOV);
  c._setDayTime(6000);
  wCur.fogN = RD * 16 * 1.65; wCur.fogF = RD * 16 * 2.85;
  wCur.cloudO = 0.8; wCur.dim = 1; wCur.rain = 0; wCur.snow = 0; wCur.gray = 0;
  // 出生点可能紧贴树干；确定性寻找 64 格内无树、坡度平缓的固定机位。
  let x = start.x, z = start.z, ground = heightAt(x, z);
  outer: for (let radius = 0; radius <= 64; radius += 8) for (let a = 0; a < 12; a++) {
    const cx = Math.floor(start.x + Math.cos(a / 12 * Math.PI * 2) * radius);
    const cz = Math.floor(start.z + Math.sin(a / 12 * Math.PI * 2) * radius);
    const hs = [heightAt(cx, cz), heightAt(cx + 3, cz), heightAt(cx - 3, cz), heightAt(cx, cz + 3), heightAt(cx, cz - 3)];
    if (Math.max(...hs) - Math.min(...hs) > 2 || hs[0] <= SEA + 2) continue;
    if (treeAt(cx, cz) || treeAt(cx + 3, cz) || treeAt(cx - 3, cz) || treeAt(cx, cz + 3) || treeAt(cx, cz - 3)) continue;
    x = cx + 0.5; z = cz + 0.5; ground = hs[0]; break outer;
  }
  const y = kind === 'fly' ? Math.max(ground + 28, SEA + 36) : ground + 1;
  player.pos.set(x, y, z);
  player.vel.set(0, 0, 0);
  player.yaw = 0.65; player.pitch = kind === 'fly' ? -0.18 : -0.08;
  player.onGround = kind === 'walk'; player.inWater = false; player.headInWater = false;
  _setBobAmp(0); _setWalkPhase(0);
  r.camera.fov = FOV; r.camera.updateProjectionMatrix();
  return { x, y, z, yaw: player.yaw, pitch: player.pitch, mode: kind };
}

// 每次场景回到同一起点，预热后采样原始帧间隔、DRS/SMAA/GPU 状态。
async function collectScenario(kind, start) {
  const r = await import('/src/render.ts');
  const { player, keys, physicsStep, targetFov } = await import('/src/player.ts');
  const { _setBobAmp, effectivePixelRatio, STEP } = await import('/src/config.ts');
  const { drsState } = await import('/src/drs.ts');
  const { chunks, ckey } = await import('/src/world.ts');
  const { streamDiagnostics } = await import('/src/stream.ts');
  const { farPerfStats } = await import('/src/far_lod.ts');
  const { smaaEnabled, camera, postProcessing } = r;
  const origin = await placeScenario(kind, start);
  const speed = kind === 'idle' ? 0 : kind === 'walk' ? 4.3 : 105;
  const begin = performance.now();
  let last = begin;
  let accumulator = 0;
  keys.KeyW = kind !== 'idle';
  window.__vqStopMotion = false;
  const step = now => {
    if (window.__vqStopMotion) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    accumulator += dt;
    let steps = 0;
    while (accumulator >= STEP && steps < 6) { physicsStep(STEP); accumulator -= STEP; steps++; }
    if (accumulator > STEP) accumulator = 0;
    if (kind === 'idle') _setBobAmp(0);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  await new Promise(resolve => setTimeout(resolve, WARM_MS));
  const frames = [];
  const sampleStart = performance.now();
  let previous = sampleStart;
  await new Promise(resolve => {
    const tick = now => {
      const dt = now - previous; previous = now;
      frames.push({
        t: +(now - sampleStart).toFixed(3), dt: +dt.toFixed(4),
        x: +player.pos.x.toFixed(3), y: +player.pos.y.toFixed(3), z: +player.pos.z.toFixed(3),
        fov: +camera.fov.toFixed(4), targetFov: +targetFov.toFixed(4),
        drsScale: +effectivePixelRatio().toFixed(5), drs: drsState(),
        smaaEnabled, ppReady: postProcessing.ready, ppQuality: postProcessing.quality,
        ppLoading: !!postProcessing.loading, gpuMs: window.__mcGpuMs ?? null,
        cpuMs: +((window.__mcFrameCpuMs || 0) * 1000).toFixed(4),
        coreMissing: (() => {
          const cx = Math.floor(player.pos.x / 16), cz = Math.floor(player.pos.z / 16);
          let missing = 0;
          for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
            const chunk = chunks.get(ckey(cx + dx, cz + dz));
            if (!chunk || (!chunk.mesh && !chunk.wmesh)) missing++;
          }
          return missing;
        })(),
        stream: streamDiagnostics(), farPerf: farPerfStats(),
      });
      if (now - sampleStart >= SAMPLE_MS) return resolve();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  window.__vqStopMotion = true;
  keys.KeyW = false;
  const elapsed = performance.now() - sampleStart;
  const times = frames.map(f => f.dt);
  const sorted = times.slice().sort((a, b) => a - b);
  const quantile = p => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
  const scales = frames.map(f => f.drsScale);
  const uniqueScales = [...new Set(scales)].sort((a, b) => a - b);
  const states = {};
  for (const f of frames) {
    const key = `${f.smaaEnabled}:${f.ppReady}:${f.ppQuality}`;
    states[key] = (states[key] || 0) + 1;
  }
  const end = { x: player.pos.x, y: player.pos.y, z: player.pos.z };
  return {
    origin, requestedSpeedMps: speed, measuredSpeedMps: +((Math.hypot(end.x - origin.x, end.z - origin.z) * 1000) / elapsed).toFixed(3),
    warmupMs: WARM_MS, sampleMs: SAMPLE_MS, frameCount: frames.length,
    avgMs: +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(3),
    p05Ms: +quantile(0.05).toFixed(3), p50Ms: +quantile(0.5).toFixed(3), p90Ms: +quantile(0.9).toFixed(3), p99Ms: +quantile(0.99).toFixed(3),
    maxMs: +Math.max(...times).toFixed(3), over11_1Ms: times.filter(v => v > 11.1).length,
    over16_7Ms: times.filter(v => v > 16.7).length, over33_3Ms: times.filter(v => v > 33.3).length,
    drsScaleMin: Math.min(...scales), drsScaleMax: Math.max(...scales), drsScaleFinal: scales.at(-1),
    drsScaleChanges: scales.filter((v, i) => i > 0 && Math.abs(v - scales[i - 1]) > 0.001).length,
    drsScaleUnique: uniqueScales, smaaPipelineStates: states,
    coreMissingMax: Math.max(...frames.map(f => f.coreMissing)),
    coreMissingFrames: frames.filter(f => f.coreMissing > 0).length,
    streamFinal: frames.at(-1)?.stream ?? null, farPerfFinal: frames.at(-1)?.farPerf ?? null,
    fovMin: Math.min(...frames.map(f => f.fov)), fovMax: Math.max(...frames.map(f => f.fov)),
    targetFovMin: Math.min(...frames.map(f => f.targetFov)), targetFovMax: Math.max(...frames.map(f => f.targetFov)),
    gpuMsP50: (() => { const a = frames.map(f => f.gpuMs).filter(v => typeof v === 'number').sort((a, b) => a - b); return a.length ? a[Math.floor(a.length * 0.5)] : null; })(),
    cpuMsP50: +quantileCpu(frames, 0.5).toFixed(4),
    drsFinal: drsState(), postProcessing: { ready: postProcessing.ready, quality: postProcessing.quality, features: postProcessing.features },
    end, frames,
  };
}
function quantileCpu(frames, p) {
  const sorted = frames.map(f => f.cpuMs).sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] || 0;
}

// 切档尖峰：机位静止，记录切换前后原始帧；第二次切换用于区分首次编译与热切换。
async function measureSwitch(from, to, repeat) {
  const r = await import('/src/render.ts');
  const { player } = await import('/src/player.ts');
  const c = await import('/src/config.ts');
  c._setDayTime(6000); c._setFlying(false); c._setFastFlight(false);
  player.vel.set(0, 0, 0); player.onGround = true;
  const { physicsStep, keys } = await import('/src/player.ts');
  keys.KeyW = false; physicsStep(c.STEP);
  r.camera.fov = FOV; r.camera.updateProjectionMatrix();
  await new Promise(resolve => setTimeout(resolve, 1500));
  const frames = [];
  let last = performance.now();
  let switched = false;
  const start = last;
  await new Promise(resolve => {
    const tick = now => {
      const dt = now - last; last = now;
      frames.push({ t: +(now - start).toFixed(3), dt: +dt.toFixed(4), quality: r.postProcessing.quality, ready: r.postProcessing.ready, loading: !!r.postProcessing.loading, drs: +c.effectivePixelRatio().toFixed(5), smaa: r.smaaEnabled });
      if (!switched && now - start >= 700) {
        switched = true;
        // 切档会重建/销毁后处理图，必须离开 rAF 渲染回调再执行，避免销毁正在使用的节点。
        setTimeout(() => {
          r.setVisualQuality(to);
          window.__vqSwitchAt = performance.now();
        }, 0);
      }
      if (now - start >= 3500) return resolve();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const post = frames.filter(f => f.t >= 0.7);
  const sorted = post.map(f => f.dt).sort((a, b) => a - b);
  const ready = frames.find(f => f.t >= 0.7 && (f.quality === 0 ? !f.loading : f.ready && !f.loading) && f.quality === to);
  return {
    from, to, repeat: repeat ? 'warm' : 'first',
    frameCount: frames.length, postFrameCount: post.length,
    p50Ms: +sorted[Math.floor(sorted.length * 0.5)].toFixed(3),
    p90Ms: +sorted[Math.floor(sorted.length * 0.9)].toFixed(3),
    p99Ms: +sorted[Math.floor(sorted.length * 0.99)].toFixed(3),
    maxMs: +Math.max(...post.map(f => f.dt)).toFixed(3),
    over33Ms: post.filter(f => f.dt > 33.3).length,
    readyAfterMs: ready ? +(ready.t - 0.7).toFixed(3) : null,
    finalReady: r.postProcessing.ready, finalQuality: r.postProcessing.quality, finalError: r.postProcessing.error ?? null,
    frames,
  };
}

async function mapAudit(world) {
  const m = await import('/src/map.ts');
  const c = await import('/src/config.ts');
  c._setDayTime(6000);
  m.closeMap(); m.openMap();
  await new Promise(resolve => setTimeout(resolve, 500));
  const button = document.getElementById('mapScaleBtn');
  const canvas = document.getElementById('mapCanvas');
  const levels = [];
  for (let i = 0; i < 4; i++) {
    const t = performance.now();
    button.click();
    const syncMs = performance.now() - t;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let hash = 2166136261;
    for (let k = 0; k < pixels.length; k += 257) hash = Math.imul(hash ^ pixels[k], 16777619);
    levels.push({ level: i, label: button.textContent, syncMs: +syncMs.toFixed(3), canvasHash: hash >>> 0, width: canvas.width, height: canvas.height, icons: m.mapIcons.length, center: m.mapCenter });
  }
  return levels;
}

const results = {
  schema: 'mc-visual-quality-perf-v1',
  meta: {
    at: new Date().toISOString(), node: process.version, viewport: { width, height, deviceScaleFactor: 1 },
    rd, fov, seed, sampleMs, warmupMs: warmMs, qualities, headless,
    method: '有界面 Chrome（默认）；固定 seed/时间/晴天/FOV/起点；手动真实时间速度；预热后采样 rAF 原始帧间隔',
    targetFrameMs: 1000 / 90, caveat: null,
  },
  renderer: null, scenarios: {}, switches: [], map: {}, errors: [],
};
let browser, server, ws;
try {
  await fs.mkdir(outDir, { recursive: true });
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore', windowsHide: true });
  await until(async () => (await fetch(`http://localhost:${port}`)).ok);
  const chrome = await resolveSpawnableBrowser();
  const launchArgs = [
    '--no-proxy-server', `--user-data-dir=${profile}`, `--remote-debugging-port=${debugPort}`,
    '--no-first-run', '--enable-gpu', '--enable-unsafe-webgpu', '--enable-unsafe-swiftshader',
    `--window-size=${width},${height}`, 'about:blank',
  ];
  if (headless) launchArgs.unshift('--headless=new');
  browser = spawn(chrome, launchArgs, { stdio: 'ignore', windowsHide: true });
  const page = await until(async () => {
    const pages = await (await fetch(`http://localhost:${debugPort}/json`)).json();
    return pages.find(p => p.type === 'page' && p.url === 'about:blank') || pages.find(p => p.type === 'page');
  });
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const request = pending.get(message.id); pending.delete(message.id);
      message.error ? request?.reject(new Error(JSON.stringify(message.error))) : request?.resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') results.errors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? 'exception');
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') results.errors.push(message.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 500));
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id; pending.set(requestId, { resolve, reject });
    ws.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails).slice(0, 700));
    return response.result.value;
  };
  const screenshot = async name => {
    // DRS 改像素比会重建后台附件；等稳定后再截图，避免把 resize 中间态误判为黑屏。
    await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(resolve,250)))))`);
    const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
    await fs.writeFile(path.join(outDir, name), Buffer.from(shot.data, 'base64'));
  };
  const runPage = async (fn, args = []) => {
    const expression = `(()=>{const placeScenario=${placeScenario.toString()};const quantileCpu=${quantileCpu.toString()};return (${fn.toString()})(${args.map(a => JSON.stringify(a)).join(',')});})()`;
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      try { return await evaluate(expression); }
      catch (error) { lastError = error; if (!/Failed to fetch dynamically imported module/.test(String(error))) throw error; await pause(400); }
    }
    throw lastError;
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await send('Page.bringToFront');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `globalThis.FOV=${fov};globalThis.RD=${rd};globalThis.WARM_MS=${warmMs};globalThis.SAMPLE_MS=${sampleMs};` });
  // WebGPU 仅在安全上下文暴露；先进入 localhost，避免 about:blank 上误判为不支持。
  await send('Page.navigate', { url: `http://localhost:${port}/?world=natural&demo=1&fresh=1&seed=${seed}&rd=${rd}&fov=${fov}&quality=1&playing=1` });
  await until(() => evaluate('location.origin === "http://localhost:' + port + '" && !!document.querySelector("#game")'), 60000);
  results.renderer = await evaluate(`(async()=>{
    let adapter=null, adapterError=null;
    if(navigator.gpu){try{adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});}catch(e){adapterError=String(e);}}
    const c=document.createElement('canvas');const gl=c.getContext('webgl2')||c.getContext('webgl');
    const ext=gl&&gl.getExtension('WEBGL_debug_renderer_info');
    return {userAgent:navigator.userAgent,webgpu:!!navigator.gpu,adapter:adapter?{vendor:adapter.info?.vendor||null,architecture:adapter.info?.architecture||null,device:adapter.info?.device||null,description:adapter.info?.description||null}:null,adapterError,webglRenderer:gl?(ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown'):null};
  })()`);
  const rendererText = [results.renderer.adapter?.description, results.renderer.adapter?.architecture, results.renderer.webglRenderer].filter(Boolean).join(' | ');
  const software = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(rendererText);
  results.meta.software = software;
  results.meta.rendererText = rendererText;
  results.meta.caveat = software
    ? '软件渲染，不可作为 2K@90 结论；数据仅用于功能回归与相对趋势。'
    : '检测到硬件 GPU 字符串；仍需结合显示器刷新率与后台负载解释，不把单次采样当作绝对保证。';

  for (const quality of qualities) {
    const base = `world=natural&demo=1&fresh=1&seed=${seed}&rd=${rd}&fov=${fov}&time=6000&quality=${quality}&playing=1&profile=1&gputimer=1&hand=0`;
    await send('Page.navigate', { url: `http://localhost:${port}/?${base}` });
    await until(() => evaluate('!!window.GAME'), 90000);
    await until(() => evaluate(`(async()=>{const r=await import('/src/render.ts');const q=${quality};return !r.postProcessing.loading&&(r.postProcessing.quality===q)&&(q===0?(!r.postProcessing.pp||r.postProcessing.ready):r.postProcessing.ready)})()`), 90000);
    await until(() => evaluate(`(async()=>{const {chunks,ckey}=await import('/src/world.ts');const {player}=await import('/src/player.ts');const x=Math.floor(player.pos.x/16),z=Math.floor(player.pos.z/16);for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){const c=chunks.get(ckey(x+dx,z+dz));if(!c||(!c.mesh&&!c.wmesh))return false;}return true})()`), 90000).catch(() => results.errors.push(`quality=${quality}: 核心区预热未完全收敛`));
    const environment = await until(() => evaluate(`(async()=>{const c=await import('/src/config.ts');const r=await import('/src/render.ts');const l=await import('/src/lighting_quality.ts');const {SPAWN}=await import('/src/worldgen.ts');const d=await import('/src/drs.ts');return {quality:l.visualQuality,backend:r.renderer.backend?.isWebGPUBackend?'webgpu':'webgl2',pixelRatio:r.renderer.getPixelRatio(),canvas:{width:r.canvas.width,height:r.canvas.height},rd:c.RD,fovBase:c.fovBase,seed:c.SEED,spawn:SPAWN,drs:d.drsState(),features:r.postProcessing.features,smaa:r.smaaEnabled,ao:{resolutionScale:r.postProcessing.quality===2?0.65:0.5,samples:r.postProcessing.quality===2?16:8},ssr:r.postProcessing.quality===2?{resolutionScale:0.5,maxDistance:48,quality:0.35,intensity:0.45}:null,shadow:{enabled:false,mapSize:null,range:0}}})()`), 15000);
    const start = environment.spawn;
    const result = { environment, modes: {} };
    for (const mode of ['idle', 'walk', 'fly']) {
      results.meta.current = `quality=${quality} mode=${mode}`;
      result.modes[mode] = await runPage(collectScenario, [mode, start]);
      await evaluate(`document.querySelectorAll('#overlay,#hud,.uiPanel').forEach(e=>e.style.visibility='hidden')`);
      await screenshot(`q${quality}-${mode}-end.png`);
      await evaluate(`document.querySelectorAll('#overlay,#hud,.uiPanel').forEach(e=>e.style.visibility='')`);
      console.log(`quality=${quality} mode=${mode}: p50=${result.modes[mode].p50Ms}ms p90=${result.modes[mode].p90Ms}ms p99=${result.modes[mode].p99Ms}ms DRS=${result.modes[mode].drsScaleFinal}`);
    }
    results.scenarios[quality] = result;
  }

  // 在同一世界里测切档；1→2→1→0→1 覆盖升级、降级和经典往返，各执行首次/热切换。
  const transitionResult = { environment: results.scenarios[qualities.at(-1)]?.environment, transitions: [] };
  for (const repeat of [false, true]) {
    for (const [from, to] of [[1, 2], [2, 1], [1, 0], [0, 1]]) {
      const current = await evaluate(`(async()=>{const r=await import('/src/render.ts');r.setVisualQuality(${from});await new Promise(res=>setTimeout(res,500));return r.postProcessing.ready})()`);
      if (!current) await until(() => evaluate(`(async()=>{const r=await import('/src/render.ts');const q=${from};return !r.postProcessing.loading&&(q===0?(!r.postProcessing.pp||r.postProcessing.ready):r.postProcessing.ready)})()`), 90000);
      const data = await runPage(measureSwitch, [from, to, repeat]);
      transitionResult.transitions.push(data);
      console.log(`switch ${from}->${to} ${repeat ? 'warm' : 'first'}: max=${data.maxMs}ms ready=${data.readyAfterMs}ms`);
    }
  }
  results.switches = transitionResult;

  // 地图缩放是同步 heightAt 扫描，单独记录 512/2048/8192/32768 格四档的同步重建时间。
  results.map = { worlds: {} };
  for (const world of ['natural', 'fantasy']) {
    await send('Page.navigate', { url: `http://localhost:${port}/?world=${world}&demo=1&fresh=1&seed=${seed}&rd=${rd}&fov=${fov}&time=6000&quality=1&playing=1&profile=1` });
    await until(() => evaluate('!!window.GAME'), 90000);
    await until(() => evaluate(`(async()=>{const r=await import('/src/render.ts');return r.postProcessing.ready&&!r.postProcessing.loading})()`), 90000);
    await new Promise(resolve => setTimeout(resolve, 1500));
    results.map.worlds[world] = await runPage(mapAudit, [world]);
    await screenshot(`map-${world}-zoom4.png`);
  }
  await send('Page.navigate', { url: `http://localhost:${port}/?world=natural&demo=1&fresh=1&seed=${seed}&rd=${rd}&fov=${fov}&time=6000&quality=1&playing=1&profile=1&gputimer=1` });
  await until(() => evaluate('!!window.GAME'), 90000);
  await until(() => evaluate(`(async()=>{const r=await import('/src/render.ts');return r.postProcessing.ready&&!r.postProcessing.loading})()`), 90000);
  const { SPAWN } = await evaluate(`(async()=>{const {SPAWN}=await import('/src/worldgen.ts');return {SPAWN}})()`);
  await evaluate(`(async()=>{const m=await import('/src/map.ts');m.closeMap();window.__mapSample=null;window.__vqMapStop=false;const p=(await import('/src/player.ts')).player;const h=(await import('/src/worldgen.ts')).heightAt;let last=performance.now(),phase='closed',start=last,frames=[];const out=window.__mapSample=[];const tick=now=>{if(window.__vqMapStop)return;const dt=now-last;last=now;frames.push(dt);if(phase==='open'&&now-start>=2500){out.push({phase,frames});frames=[];m.closeMap();phase='closed';start=now;}else if(phase==='closed'&&now-start>=2500){out.push({phase,frames});frames=[];m.openMap();phase='open';start=now;}requestAnimationFrame(tick)};requestAnimationFrame(tick)})()`);
  await new Promise(resolve => setTimeout(resolve, 10500));
  results.map.openInterferenceMs = await evaluate(`(()=>{window.__vqMapStop=true;return window.__mapSample})()`);
  results.meta.completedAt = new Date().toISOString();
} catch (error) {
  results.error = String(error?.stack ?? error);
  process.exitCode = 1;
} finally {
  ws?.close(); browser?.kill(); server?.kill();
  await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }).catch(() => {});
  await fs.writeFile(path.join(outDir, 'results.json'), JSON.stringify(results, null, 2));
}
console.log(JSON.stringify({ meta: results.meta, renderer: results.renderer, error: results.error, output: outDir }, null, 2));
