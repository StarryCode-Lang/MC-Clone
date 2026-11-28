// 流送归因探针：在 fly 场景窗口内按消息类型统计 worker 传输字节/次数/重发槽位。
//
// 目的：perf_probe.mjs 的 stream.stats 是「页面加载以来」的累计值，无法区分
// 「加载期」与「fly 窗口」的增量。本脚本在 fly 场景前后各取一次快照，输出净增量。
//
// 用法：node tools/stream_attrib.mjs --out test/artifacts/perf/attrib.json [--ms 4000] [--rd 18]
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { resolveSpawnableBrowser } from '../test/browser_path.mjs';

const root = path.resolve('.');
const argv = process.argv.slice(2);
const arg = (name, fallback = null) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const outFile = arg('--out', 'test/artifacts/perf/attrib.json');
const port = Number(arg('--port', '8773'));
const debugPort = Number(arg('--debug-port', '9453'));
const scenarioMs = Number(arg('--ms', '4000'));
const rd = arg('--rd', '18');
const profile = path.join(root, 'node_modules/.tmp', `stream-attrib-${Date.now()}`);

const pause = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, timeout = 60000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; } catch { /* retry */ }
    await pause(200);
  }
  throw new Error('timeout');
}

/** 取当前流送统计快照（主线程 → worker 负载 + worker → 主线程回包 + 派发/重发计数） */
const SNAP = `(async () => {
  const {streamDiagnostics} = await import('/src/stream.ts');
  const d = streamDiagnostics();
  const s = d.stats;
  return {
    dispatches: { ...s.dispatches },
    transferBytes: s.transferBytes,
    transferBuffers: s.transferBuffers,
    transferBytesByType: { ...s.transferBytesByType },
    transferBuffersByType: { ...s.transferBuffersByType },
    replyBytesByType: { ...s.replyBytesByType },
    replyBuffersByType: { ...s.replyBuffersByType },
    staleDataSlotsByType: { ...s.staleDataSlotsByType },
    staleLightSlotsByType: { ...s.staleLightSlotsByType },
    fullPayloadByType: { ...s.fullPayloadByType },
    meshFail: s.meshFail, meshEmpty: s.meshEmpty, meshRetry: s.meshRetry, lightRetry: s.lightRetry,
    stale: s.stale, dropped: s.dropped,
    meshApplied: s.mesh, genApplied: s.gen, meshRedundant: s.meshRedundant ?? 0,
    relightFallback: s.relightFallback ?? 0,
    affinityHeld: { ...s.affinityHeld }, affinityFull: { ...s.affinityFull },
    affinityPicks: { ...(s.affinityPicks ?? { gen: 0, light: 0, mesh: 0 }) },
    workers: d.workers,
  };
})()`;

const results = { meta: {}, snap: null, delta: null, fly: null, error: null };
let browser, ws, server;
try {
  await fs.mkdir(path.dirname(path.join(root, outFile)), { recursive: true });
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], {
    stdio: 'ignore', windowsHide: true,
  });
  await until(async () => (await fetch(`http://localhost:${port}`)).ok, 60000);

  const chrome = await resolveSpawnableBrowser();
  browser = spawn(chrome, [
    '--headless=new', '--no-proxy-server', `--user-data-dir=${profile}`, `--remote-debugging-port=${debugPort}`,
    '--no-first-run', '--enable-unsafe-swiftshader', '--window-size=1280,800', 'about:blank',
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
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  results.meta = { at: new Date().toISOString(), scenarioMs, rd, note: 'fly 窗口净增量（场景前后快照差）' };

  const base = `world=natural&demo=1&fresh=1&rd=${rd}&time=6000&profile=1`;
  await send('Page.navigate', { url: `http://localhost:${port}/?${base}` });
  await until(() => evaluate('!!window.GAME'), 60000);
  await pause(2500);
  await until(async () => await evaluate(`(async()=>{const {chunks,ckey}=await import('/src/world.ts');const {player}=await import('/src/player.ts');const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);let n=0;for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){const c=chunks.get(ckey(pcx+dx,pcz+dz));if(!c||(!c.mesh&&!c.wmesh))n++;}return n===0})()`), 90000).catch(() => {});
  await pause(800);

  // —— 起飞：创造 + 飞行 + 每帧位移（与 perf_probe 的 fly 场景一致）——
  await evaluate(`(async()=>{const {player}=await import('/src/player.ts');const {_setCreative,_setFlying}=await import('/src/config.ts');_setCreative(true);_setFlying(true);player.pos.y+=24;})()`);
  await pause(1500);
  await evaluate(`(async()=>{
    const {player}=await import('/src/player.ts');
    let stop=false;
    window.__probeStop=()=>{stop=true;};
    const step=()=>{ if(stop) return; player.pos.x+=0.9; player.pos.z+=0.9; requestAnimationFrame(step); };
    requestAnimationFrame(step);
  })()`);
  await pause(1200);

  const before = await evaluate(SNAP);
  const fly = await evaluate(`(async () => {
    const frames = [];
    let last = performance.now();
    const start = last;
    await new Promise(resolve => {
      const tick = now => { frames.push(now - last); last = now; if (now - start >= ${scenarioMs}) return resolve(); requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    const sorted = frames.slice().sort((a, b) => a - b);
    const q = p => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] || 0;
    return {
      frames: frames.length,
      fps: +(frames.length * 1000 / (last - start)).toFixed(2),
      p95Ms: +q(0.95).toFixed(2), p99Ms: +q(0.99).toFixed(2),
      over33: frames.filter(v => v > 33.3).length,
      over50: frames.filter(v => v > 50).length,
    };
  })()`);
  const after = await evaluate(SNAP);
  await evaluate(`window.__probeStop && window.__probeStop()`);

  const d = { dispatches: {}, transferBytesByType: {}, transferBuffersByType: {}, replyBytesByType: {}, replyBuffersByType: {},
    staleDataSlotsByType: {}, staleLightSlotsByType: {}, fullPayloadByType: {},
    affinityHeld: {}, affinityFull: {}, affinityPicks: {} };
  for (const k of ['gen', 'light', 'mesh']) {
    d.dispatches[k] = (after.dispatches[k] || 0) - (before.dispatches[k] || 0);
    d.transferBytesByType[k] = (after.transferBytesByType[k] || 0) - (before.transferBytesByType[k] || 0);
    d.transferBuffersByType[k] = (after.transferBuffersByType[k] || 0) - (before.transferBuffersByType[k] || 0);
    d.replyBytesByType[k] = (after.replyBytesByType[k] || 0) - (before.replyBytesByType[k] || 0);
    d.replyBuffersByType[k] = (after.replyBuffersByType[k] || 0) - (before.replyBuffersByType[k] || 0);
    d.staleDataSlotsByType[k] = (after.staleDataSlotsByType[k] || 0) - (before.staleDataSlotsByType[k] || 0);
    d.staleLightSlotsByType[k] = (after.staleLightSlotsByType[k] || 0) - (before.staleLightSlotsByType[k] || 0);
    d.fullPayloadByType[k] = (after.fullPayloadByType[k] || 0) - (before.fullPayloadByType[k] || 0);
    d.affinityHeld[k] = (after.affinityHeld[k] || 0) - (before.affinityHeld[k] || 0);
    d.affinityFull[k] = (after.affinityFull[k] || 0) - (before.affinityFull[k] || 0);
    d.affinityPicks[k] = (after.affinityPicks[k] || 0) - (before.affinityPicks[k] || 0);
  }
  d.misc = {
    meshApplied: (after.meshApplied || 0) - (before.meshApplied || 0),
    genApplied: (after.genApplied || 0) - (before.genApplied || 0),
    meshRedundant: (after.meshRedundant || 0) - (before.meshRedundant || 0),
    relightFallback: (after.relightFallback || 0) - (before.relightFallback || 0),
  };
  d.transferBytesTotal = d.transferBytesByType.gen + d.transferBytesByType.light + d.transferBytesByType.mesh;
  d.replyBytesTotal = d.replyBytesByType.gen + d.replyBytesByType.light + d.replyBytesByType.mesh;
  results.snap = { before, after };
  results.delta = d;
  results.fly = fly;
  results.errors = errors;
} catch (e) {
  results.error = String(e?.message ?? e);
} finally {
  ws?.close();
  browser?.kill();
  server?.kill();
  await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }).catch(() => {});
}

await fs.writeFile(path.join(root, outFile), JSON.stringify(results, null, 2));
console.log(JSON.stringify({ meta: results.meta, fly: results.fly, delta: results.delta, error: results.error }, null, 2));
