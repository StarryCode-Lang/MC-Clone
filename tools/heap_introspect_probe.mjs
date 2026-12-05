// 深度内省：定位堆增长的具体承载结构。第一轮已排除 chunks/geometry/scene/DOM，
// 本工具深入 three.js WebGPU 后端内部 Map 与 stream 模块账本。
//   node tools/heap_introspect_probe.mjs --port 8797 --minutes 3
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserArgs, resolveSpawnableBrowser } from '../test/browser_path.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const argOf = (name, def) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : def; };
const port = Number(argOf('--port', '8797'));
const debug = Number(argOf('--debug', '9473'));
const minutes = Number(argOf('--minutes', '3'));
const chrome = await resolveSpawnableBrowser();
const pause = ms => new Promise(r => setTimeout(r, ms));

// 清理上次运行遗留的同前缀浏览器 profile（运行被中断时不会自删）
const tmpRoot = path.join(root, 'node_modules/.tmp');
await Promise.all((await fs.readdir(tmpRoot).catch(() => [])).filter(n => n.startsWith('heap-introspect-')).map(n => fs.rm(path.join(tmpRoot, n), { recursive: true, force: true })));
const profile = path.join(root, 'node_modules/.tmp', `heap-introspect-${Date.now()}`);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore', windowsHide: true });
const browser = spawn(chrome, [
  ...browserArgs(chrome),
  '--headless=new', '--no-proxy-server', `--user-data-dir=${profile}`,
  `--remote-debugging-port=${debug}`, '--no-first-run', '--enable-unsafe-swiftshader',
  '--window-size=1365,900', 'about:blank',
], { stdio: 'ignore', windowsHide: true });

const SAMPLE = `(async () => {
  const { renderer } = await import('/src/render.ts');
  const { streamDiagnostics } = await import('/src/stream.ts');
  const out = { heapUsed: performance.memory ? performance.memory.usedJSHeapSize : 0 };
  // WebGPU / WebGL 后端内部 Map 尺寸（不停深挖，只看直接属性上的 Map/Set）
  const be = renderer.backend || {};
  const maps = {};
  for (const k of Object.keys(be)) {
    const v = be[k];
    if (v instanceof Map || v instanceof Set || v instanceof WeakMap) maps[k] = v.size ?? -1;
  }
  out.backendMaps = maps;
  const sd = streamDiagnostics();
  out.stream = { workers: sd.workers, inflight: sd.workerInflight, queues: sd.queues, stats: { gen: sd.stats.gen, mesh: sd.stats.mesh, dropped: sd.stats.dropped, transferMB: Math.round(sd.stats.transferBytes / 1048576) } };
  return out;
})()`;

let ws;
try {
  const end0 = Date.now() + 60000;
  while (Date.now() < end0) { try { if ((await fetch(`http://localhost:${port}`)).ok) break; } catch { /* retry */ } await pause(300); }
  const pages = await (async () => {
    const end = Date.now() + 60000;
    while (Date.now() < end) {
      try {
        const p = await (await fetch(`http://localhost:${debug}/json`)).json();
        const page = p.find(x => x.type === 'page');
        if (page) return page;
      } catch { /* retry */ }
      await pause(250);
    }
    throw new Error('browser debug timeout');
  })();
  ws = new WebSocket(pages.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0; const pending = new Map();
  ws.onmessage = event => {
    const m = JSON.parse(event.data);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p?.reject(new Error(JSON.stringify(m.error))) : p?.resolve(m.result); }
  };
  const send = (method, params = {}, timeout = 30000) => new Promise((resolve, reject) => {
    const n = ++id;
    const timer = setTimeout(() => { pending.delete(n); reject(new Error('cdp timeout ' + method)); }, timeout);
    pending.set(n, { resolve: v => { clearTimeout(timer); resolve(v); }, reject: e => { clearTimeout(timer); reject(e); } });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression, timeout = 30000) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, timeout);
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300));
    return r.result.value;
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.navigate', { url: `http://localhost:${port}/?world=natural&fresh=1&rd=16&time=6000&gl2=1&smaa=0` });
  const end = Date.now() + 90000;
  while (Date.now() < end) { try { if (await evaluate('!!window.GAME', 8000)) break; } catch { /* retry */ } await pause(500); }

  const steps = minutes * 6;
  const pointsPerLap = Math.max(6, Math.floor(steps / 2));
  for (let step = 0; step < steps; step++) {
    const point = step % pointsPerLap;
    const angle = point / pointsPerLap * Math.PI * 2;
    const x = Math.round(Math.cos(angle) * 1500) + 0.5;
    const z = Math.round(Math.sin(angle) * 1500) + 0.5;
    await evaluate(`(async()=>{
      const {player}=await import('/src/player.ts');
      const {_setCreative,_setFlying,_setDead,_setFallDist}=await import('/src/config.ts');
      _setCreative(true);_setFlying(true);_setDead(false);_setFallDist(0);
      player.health=20;player.pos.set(${x},140,${z});player.vel.set(0,0,0);player.yaw=${angle + Math.PI / 2};player.pitch=-0.12;return true;
    })()`).catch(() => { /* 驱动失败不中断 */ });
    await pause(10000);
    if ((step + 1) % 3 !== 0 && step + 1 !== steps) continue;
    const s = await evaluate(SAMPLE).catch(e => ({ error: String(e).slice(0, 200) }));
    const mb = v => (v / 1048576).toFixed(0) + 'MB';
    console.log(`[introspect] m${((step + 1) / 6).toFixed(1)} heap=${mb(s.heapUsed)}`);
    console.log(`  backendMaps=${JSON.stringify(s.backendMaps)}`);
    console.log(`  stream=${JSON.stringify(s.stream)}`);
  }
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  browser?.kill(); server?.kill();
  try { await (await import('node:fs/promises')).rm(profile, { recursive: true, force: true, maxRetries: 3 }); } catch { /* temp only */ }
}
