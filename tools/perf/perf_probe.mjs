// 性能量化探针：真实浏览器里测量帧时间分布 + 分段 CPU 预算 + 渲染负载 + 流送细分。
//
// 目的：让「优化了多少」有可复现的数字，而不是感觉。
//   基线：node tools/perf/perf_probe.mjs --out test/artifacts/perf/baseline.json
//   对比：node tools/perf/perf_probe.mjs --baseline test/artifacts/perf/baseline.json \
//                          --out test/artifacts/perf/after.json
//
// 采集场景：
//   idle —— 玩家静止 4s：测稳定态帧预算（相机/天空/HUD/模拟/渲染各段）
//   fly  —— 创造飞行前进 6s：测流送压力（区块生成/光照/网格化在主线程的占比）
//   bench—— ?bench=1 的 CPU 基准（heightAt×200k / gen×12 / light×12 / mesh×12）
//
// 头显浏览器在无 GPU 时走 SwiftShader 软件渲染，render 段数值会远大于真实显卡；
// 因此报告会标注 renderer 字符串与 software 标记，CPU 段（physics/camera/sky/
// streaming/fx/hud/sim）在两种渲染器下都可比。
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserArgs, resolveSpawnableBrowser } from '../../test/browser/browser_path.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const arg = (name, fallback = null) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const has = name => argv.includes(name);
const outFile = arg('--out', 'test/artifacts/perf/probe.json');
const baselineFile = arg('--baseline', null);
const port = Number(arg('--port', '8771'));
const debugPort = Number(arg('--debug-port', '9451'));
const scenarioMs = Number(arg('--ms', '4000'));
const rd = arg('--rd', '18');
/** 飞行场景每帧位移（区块边长 16m，外推对角线速度 ≈ d·√2·fps） */
const flyStep = Number(arg('--fly', '0.9')) || 0.9;
/** 快速转镜场景：每帧偏航角增量（度）。0 表示不测转镜。 */
const turnDeg = Number(arg('--turn', '0'));
// 视口尺寸：默认 1280×800；--w/--h 可跑真实 2560×1440（2K）等目标分辨率
const winW = Math.max(320, Number(arg('--w', '1280')) || 1280);
const winH = Math.max(240, Number(arg('--h', '800')) || 800);
const profile = path.join(root, 'node_modules/.tmp', `perf-probe-${Date.now()}`);

const pause = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, timeout = 60000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; } catch { /* retry */ }
    await pause(200);
  }
  throw new Error('timeout');
}

/** 页面内采集：帧间隔分布 + 场景指标 + 分段预算。 */
const COLLECT = (ms) => `(async () => {
  const {renderer, scene, camera} = await import('/src/render.ts');
  const {chunks, ckey} = await import('/src/world.ts');
  const {player} = await import('/src/player.ts');
  const {streamPerfSnapshot} = await import('/src/mesher.ts');
  const {streamDiagnostics} = await import('/src/stream.ts');
  const {cacheStats} = await import('/src/cache.ts');
  const frames = [];
  const cpu = [];
  // 逐帧读取流送分段计时（读取即清零）→ 既能得到场景总量，也能把一次越线归因到具体子系统
  const spSum = {};
  const longFrames = [];
  let last = performance.now();
  const start = last;
  await new Promise(resolve => {
    const tick = now => {
      const dt = now - last; last = now;
      const c = globalThis.__mcFrameCpuMs || 0;
      const sp = streamPerfSnapshot();
      for (const k in sp) if (typeof sp[k] === 'number') spSum[k] = (spSum[k] || 0) + sp[k];
      frames.push(dt); cpu.push(c);
      if (dt > 15) {
        const hot = Object.entries(sp).filter(([, v]) => typeof v === 'number' && v > 0.5)
          .sort((a, b) => b[1] - a[1]).slice(0, 6);
        longFrames.push({ at: +(now - start).toFixed(0), dt: +dt.toFixed(1), cpu: +c.toFixed(2), hot });
      }
      if (now - start >= ${ms}) return resolve();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  // 长帧归因：帧间隔 >25ms 的帧里，主循环 CPU 占多少（CPU 瓶颈 vs GPU 瓶颈）
  let longCpu = 0, longN = 0, allCpu = 0;
  for (let i = 0; i < frames.length; i++) { allCpu += cpu[i] || 0; if (frames[i] > 25) { longCpu += cpu[i] || 0; longN++; } }
  const cpuAttr = { avgCpuMs: +(allCpu / frames.length).toFixed(2), longFrames: longN, longAvgCpuMs: longN ? +(longCpu / longN).toFixed(2) : 0 };
  const sorted = frames.slice().sort((a, b) => a - b);
  const q = p => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] || 0;
  const sum = sorted.reduce((a, b) => a + b, 0);
  let meshed = 0, withMesh = 0;
  for (const c of chunks.values()) { meshed++; if (c.mesh || c.wmesh) withMesh++; }
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  let coreMissing = 0;
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
    const c = chunks.get(ckey(pcx + dx, pcz + dz));
    if (!c || (!c.mesh && !c.wmesh)) coreMissing++;
  }
  const mem = performance.memory ? { used: performance.memory.usedJSHeapSize, total: performance.memory.totalJSHeapSize } : null;
  // 单次渲染的真实 draw call：renderer.info 在 WebGPU 后端跨帧累积，
  // 故用「渲染前后差值」量出这一帧的批次数（基线口径：idle 2400 / fly 4575）。
  const callsBefore = renderer.info.render.calls;
  renderer.render(scene, camera);
  const drawCallsPerRender = renderer.info.render.calls - callsBefore;
  // 场景对象构成（合并组网格后：场景对象数应远小于区块网格数）
  let sceneMeshes = 0, chunkMeshes = 0;
  scene.traverse(o => { if (o.isMesh) sceneMeshes++; });
  for (const c of chunks.values()) if (c.mesh || c.wmesh) chunkMeshes++;
  return {
    frames: frames.length,
    cpuAttr,
    fps: +(frames.length * 1000 / (last - start)).toFixed(2),
    avgMs: +(sum / frames.length).toFixed(3),
    p50Ms: +q(0.5).toFixed(2),
    p90Ms: +q(0.9).toFixed(2),
    p95Ms: +q(0.95).toFixed(2),
    p99Ms: +q(0.99).toFixed(2),
    maxMs: +Math.max(...frames).toFixed(2),
    over16: frames.filter(v => v > 16.7).length,
    over16Pct: +(frames.filter(v => v > 16.7).length * 100 / frames.length).toFixed(2),
    over33: frames.filter(v => v > 33.3).length,
    over50: frames.filter(v => v > 50).length,
    frameProfile: (window.__frameProfile ?? null),
    drawCalls: renderer.info.render.calls,
    drawCallsPerRender,
    sceneMeshes, chunkMeshes,
    triangles: renderer.info.render.triangles,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    programs: renderer.info.programs?.length ?? null,
    objects: scene.children.length,
    chunks: chunks.size, meshed, withMesh, coreMissing,
    streamPerf: spSum, stream: streamDiagnostics(), cache: cacheStats(),
    longFrames,
    mem,
    pos: { x: +player.pos.x.toFixed(1), y: +player.pos.y.toFixed(1), z: +player.pos.z.toFixed(1) },
    drs: (window.__mcDrs ?? null), rd: (window.__mcRd ?? null),
  };
})()`;

const results = { meta: {}, scenarios: {}, bench: null, renderer: '' };
let browser, ws, server;
try {
  await fs.mkdir(path.dirname(path.join(root, outFile)), { recursive: true });
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], {
    cwd: root, stdio: 'ignore', windowsHide: true,
  });
  await until(async () => (await fetch(`http://localhost:${port}`)).ok, 60000);

  const chrome = await resolveSpawnableBrowser();
  browser = spawn(chrome, [
    ...browserArgs(chrome),
    '--headless=new', '--no-proxy-server', `--user-data-dir=${profile}`, `--remote-debugging-port=${debugPort}`,
    '--no-first-run', '--enable-unsafe-swiftshader', `--window-size=${winW},${winH}`, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });

  const page = await until(async () => {
    const pages = await (await fetch(`http://localhost:${debugPort}/json`)).json();
    return pages.find(c => c.type === 'page' && c.url === 'about:blank') || pages.find(c => c.type === 'page');
  });
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const errors = [];
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id) {
      const req = pending.get(m.id); pending.delete(m.id);
      m.error ? req?.reject(new Error(JSON.stringify(m.error))) : req?.resolve(m.result);
    }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.text ?? 'exception');
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const rid = ++id; pending.set(rid, { resolve: res, reject: rej });
    ws.send(JSON.stringify({ id: rid, method, params }));
  });
  const evaluate = async expression => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: winW, height: winH, deviceScaleFactor: 1, mobile: false });

  results.renderer = await evaluate(`(()=>{const c=document.createElement('canvas');const gl=c.getContext('webgl2')||c.getContext('webgl');if(!gl)return '(no webgl)';const e=gl.getExtension('WEBGL_debug_renderer_info');return e?String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)):'webgl(unknown)'})()`).catch(() => '(unknown)');
  const software = /swiftshader|llvmpipe|software|basic render/i.test(results.renderer);
  results.meta = {
    renderer: results.renderer, software,
    node: process.version, at: new Date().toISOString(),
    scenarioMs, rd, flyStep, turnDeg, pool: 'auto', viewport: `${winW}x${winH}`,
    caveat: software ? '软件渲染（SwiftShader）：render 段数值不代表真实显卡，仅 CPU 段可比' : '真实 GPU',
  };

  const pr = arg('--pr', ''); // DRS 判决实验：像素比降采样（需配合 src/config.ts effRes() 的 pr 参数支持）
  const q = arg('--q', '');   // 附加实验参数（如 &drs=0 / &cb=1），A/B 归因用
  const base = `world=natural&demo=1&fresh=1&rd=${rd}&time=6000&profile=1${pr ? `&pr=${pr}` : ''}${q}`;
  // 场景内增量归因：snapshot 读取即清零 → 场景开始时清一次，结束时读到的是「本场景净增」
  const resetStreamPerf = async () => { await evaluate(`(async()=>{const m=await import('/src/mesher.ts'); m.streamPerfSnapshot(); return 1})()`).catch(() => {}); };
  // —— 场景 1：静止（稳定态预算）——
  await send('Page.navigate', { url: `http://localhost:${port}/?${base}` });
  await until(() => evaluate('!!window.GAME'), 60000);
  await pause(2500);
  // 等核心区收敛
  await until(async () => await evaluate(`(async()=>{const {chunks,ckey}=await import('/src/world.ts');const {player}=await import('/src/player.ts');const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);let n=0;for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){const c=chunks.get(ckey(pcx+dx,pcz+dz));if(!c||(!c.mesh&&!c.wmesh))n++;}return n===0})()`), 90000).catch(() => {});
  await pause(800);
  await resetStreamPerf();
  results.scenarios.idle = await evaluate(COLLECT(scenarioMs));

  // —— 场景 2：飞行前进（流送压力）——
  await evaluate(`(async()=>{const {player}=await import('/src/player.ts');const {_setCreative,_setFlying}=await import('/src/config.ts');_setCreative(true);_setFlying(true);player.pos.y+=24;})()`);
  await pause(1500);
  await evaluate(`(()=>{window.__probeMove = true;})()`);
  // 每帧推进玩家：直接驱动 physics 之外的移动 —— 用 config 的 flying + 每帧位移
  // --fly 为每帧位移（对角线速度 = fly × √2 × fps）：0.9 ≈ 114m/s（超速包线），0.83 ≈ 105m/s（目标极速）
  await evaluate(`(async()=>{
    const {player}=await import('/src/player.ts');
    const {params}=await import('/src/config.ts');
    let stop=false;
    const d=${flyStep}, dy=${turnDeg} * Math.PI / 180;
    window.__probeStop=()=>{stop=true;};
    const step=()=>{ if(stop) return; if(d){player.pos.x+=d;player.pos.z+=d;} if(dy){player.yaw=(player.yaw||0)+dy;} requestAnimationFrame(step); };
    requestAnimationFrame(step);
  })()`);
  await pause(1200);
  await resetStreamPerf();
  results.scenarios.fly = await evaluate(COLLECT(scenarioMs));
  await evaluate(`window.__probeStop && window.__probeStop()`);

  // —— 场景 3：CPU 基准 ——
  await send('Page.navigate', { url: `http://localhost:${port}/?${base}&bench=1` });
  await until(() => evaluate('!!window.GAME'), 60000);
  await pause(1500);
  results.bench = await until(async () => {
    const v = await evaluate(`(()=>{const e=document.getElementById('bench');return e?e.textContent:null})()`);
    return v ? JSON.parse(v) : null;
  }, 120000).catch(() => null);
  results.errors = errors;
  // 缓存解码耗时（主线程 RLE 解码）
  results.cacheDecode = await evaluate(`(async()=>{const m=await import('/src/cache.ts');return m.cacheDecodeStats})()`).catch(() => null);
  // 合并组网格统计（src/chunk_group.ts）
  results.groupStats = await evaluate(`(async()=>{const m=await import('/src/chunk_group.ts'); return m.chunkGroupStats()})()`).catch(() => null);
  // 不变量：核心区无缺失 + 合并组网格生效（场景对象数 < 区块网格数的 1/2）
  for (const s of ['idle', 'fly']) {
    const sc = results.scenarios[s];
    if (!sc) continue;
    sc.invariants = {
      coreMissing: sc.coreMissing,
      objectReduction: sc.chunkMeshes ? +(sc.chunkMeshes / Math.max(1, sc.sceneMeshes)).toFixed(2) : null,
      ok: sc.coreMissing === 0 && sc.sceneMeshes * 2 < Math.max(1, sc.chunkMeshes),
    };
  }
} catch (e) {
  results.error = String(e?.message ?? e);
} finally {
  ws?.close();
  browser?.kill();
  server?.kill();
  await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }).catch(() => {});
}

/** 与基线对比：给出关键指标的倍数/差值。 */
function compare(base, now) {
  const rows = [];
  const num = (path, label, unit = '', betterLower = true) => {
    const get = o => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
    const b = get(base), n = get(now);
    if (typeof b !== 'number' || typeof n !== 'number') return;
    const delta = +(n - b).toFixed(3);
    const ratio = b !== 0 ? +(n / b).toFixed(3) : null;
    const improved = betterLower ? n < b : n > b;
    rows.push({ metric: label, before: b, after: n, delta, ratio, improved, unit });
  };
  for (const s of ['idle', 'fly']) {
    num(`scenarios.${s}.fps`, `${s}.fps (帧率)`, 'fps', false);
    num(`scenarios.${s}.p50Ms`, `${s}.帧间隔 p50 (ms)`);
    num(`scenarios.${s}.p95Ms`, `${s}.帧间隔 p95 (ms)`);
    num(`scenarios.${s}.p99Ms`, `${s}.帧间隔 p99 (ms)`);
    num(`scenarios.${s}.maxMs`, `${s}.最长帧 (ms)`);
    num(`scenarios.${s}.over50`, `${s}.>50ms 长帧数`);
    num(`scenarios.${s}.over33`, `${s}.>33ms 帧数`);
    num(`scenarios.${s}.avgMs`, `${s}.平均帧间隔 (ms)`);
  }
  for (const seg of ['physics', 'camera', 'sky', 'interaction', 'streaming', 'fx', 'hud', 'steve', 'sim', 'debug', 'render']) {
    num(`scenarios.idle.frameProfile.${seg}`, `idle 分段 ${seg} (ms)`);
    num(`scenarios.fly.frameProfile.${seg}`, `fly 分段 ${seg} (ms)`);
  }
  num('bench.heightAt200k', 'bench heightAt×200k (ms)');
  num('bench.gen12', 'bench 生成×12 (ms)');
  num('bench.light12', 'bench 光照×12 (ms)');
  num('bench.mesh12', 'bench 网格×12 (ms)');
  num('scenarios.idle.drawCalls', 'idle draw calls');
  num('scenarios.fly.drawCalls', 'fly draw calls');
  num('scenarios.idle.triangles', 'idle 三角形数');
  return rows;
}

if (baselineFile) {
  const base = JSON.parse(await fs.readFile(path.join(root, baselineFile), 'utf8'));
  results.comparison = compare(base, results);
}
await fs.writeFile(path.join(root, outFile), JSON.stringify(results, null, 2));
console.log(JSON.stringify({
  meta: results.meta,
  idle: results.scenarios.idle && {
    fps: results.scenarios.idle.fps, p50: results.scenarios.idle.p50Ms, p95: results.scenarios.idle.p95Ms,
    p99: results.scenarios.idle.p99Ms, max: results.scenarios.idle.maxMs, over50: results.scenarios.idle.over50,
    profile: results.scenarios.idle.frameProfile, calls: results.scenarios.idle.drawCalls,
    tris: results.scenarios.idle.triangles,
  },
  fly: results.scenarios.fly && {
    fps: results.scenarios.fly.fps, p50: results.scenarios.fly.p50Ms, p95: results.scenarios.fly.p95Ms,
    p99: results.scenarios.fly.p99Ms, max: results.scenarios.fly.maxMs, over50: results.scenarios.fly.over50,
    profile: results.scenarios.fly.frameProfile, calls: results.scenarios.fly.drawCalls,
  },
  bench: results.bench && { h: results.bench.heightAt200k, g: results.bench.gen12, l: results.bench.light12, m: results.bench.mesh12 },
  error: results.error,
}, null, 2));
if (results.comparison) {
  console.log('\n=== 与基线对比 ===');
  for (const r of results.comparison) {
    const mark = r.improved === undefined ? '  ' : r.improved ? '✅' : '⚠️ ';
    console.log(`${mark} ${r.metric}: ${r.before} → ${r.after} (${r.ratio ?? '-'}x, Δ${r.delta}${r.unit})`);
  }
}