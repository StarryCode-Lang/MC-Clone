// 堆增长取证探针：dev server 下驱动长测同款环形路线（Teleport 1500 半径圆周），
// 在第 1/8 分钟分别 collectGarbage + takeHeapSnapshot，输出两个 .heapsnapshot。
// 用法（项目根，Node 22+ 自带 WebSocket）：
//   node tools/heap_growth_probe.mjs --port 8799 --minutes 8 --out /tmp/heap
// 之后用 node tools/heap_snapshot_diff.mjs <snapA> <snapB> 看构造器计数差。
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserArgs, resolveSpawnableBrowser } from '../test/browser_path.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const argOf = (name, def) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : def; };
const port = Number(argOf('--port', '8799'));
const debug = Number(argOf('--debug', '9471'));
const minutes = Number(argOf('--minutes', '8'));
const outDir = argOf('--out', path.join(root, 'node_modules/.tmp/heapshot'));
const chrome = await resolveSpawnableBrowser();
const pause = ms => new Promise(r => setTimeout(r, ms));

await fs.mkdir(outDir, { recursive: true });
// 清理上次运行遗留的同前缀浏览器 profile（运行被中断时不会自删）
const tmpRoot = path.join(root, 'node_modules/.tmp');
await Promise.all((await fs.readdir(tmpRoot).catch(() => [])).filter(n => n.startsWith('heap-probe-')).map(n => fs.rm(path.join(tmpRoot, n), { recursive: true, force: true })));
const profile = path.join(root, 'node_modules/.tmp', `heap-probe-${Date.now()}`);
await fs.mkdir(path.dirname(profile), { recursive: true });
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore', windowsHide: true });
const browser = spawn(chrome, [
  ...browserArgs(chrome),
  '--headless=new', '--no-proxy-server', `--user-data-dir=${profile}`,
  `--remote-debugging-port=${debug}`, '--no-first-run', '--enable-unsafe-swiftshader',
  '--window-size=1365,900', 'about:blank',
], { stdio: 'ignore', windowsHide: true });

let ws;
try {
  const pages = await (async () => {
    const end = Date.now() + 60000;
    while (Date.now() < end) {
      try { if ((await fetch(`http://localhost:${port}`)).ok) break; } catch { /* retry */ }
      await pause(300);
    }
    while (Date.now() < end) {
      try {
        const p = await (await fetch(`http://localhost:${debug}/json`)).json();
        const page = p.find(x => x.type === 'page');
        if (page) return page;
      } catch { /* retry */ }
      await pause(250);
    }
    throw new Error('browser/debug timeout');
  })();
  ws = new WebSocket(pages.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0; const pending = new Map();
  const chunks = [];
  ws.onmessage = event => {
    const m = JSON.parse(event.data);
    if (m.method === 'HeapProfiler.addHeapSnapshotChunk') chunks.push(m.params.chunk);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p?.reject(new Error(JSON.stringify(m.error))) : p?.resolve(m.result); }
  };
  // 所有 CDP 调用带超时：响应丢失（ws 抖动）时快速失败，绝不让探针无限挂起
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
  await send('Runtime.enable');
  await send('Page.enable');
  await send('HeapProfiler.enable');
  await send('Page.navigate', { url: `http://localhost:${port}/?world=natural&fresh=1&rd=16&time=6000&gl2=1&smaa=0` });
  const end = Date.now() + 90000;
  while (Date.now() < end) { try { if (await evaluate('!!window.GAME')) break; } catch { /* retry */ } await pause(500); }

  // 与 long_exploration_probe 完全相同的驱动：半径 1500 圆周 Teleport，创造飞行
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
    })()`);
    await pause(10000);
    const minute = step + 1;
    // 采样点：区块加载完成之后（1/6）与更晚（1/2），避开「首次加载」的正常增长
    const firstStep = Math.max(2, Math.floor(steps / 6));
    const midStep = Math.max(firstStep + 2, Math.floor(steps / 2));
    if (minute !== firstStep && minute !== midStep) continue;
    await send('HeapProfiler.collectGarbage');
    await pause(300);
    const before = await evaluate('performance.memory ? performance.memory.usedJSHeapSize : 0');
    chunks.length = 0;
    await send('HeapProfiler.takeHeapSnapshot', { reportProgress: false }, 420000);
    await pause(1500); // 等待 chunk 流式传输完成
    const file = path.join(outDir, `heap-${minute === firstStep ? 'a' : 'b'}.heapsnapshot`);
    await fs.writeFile(file, chunks.join(''));
    const after = await evaluate('performance.memory ? performance.memory.usedJSHeapSize : 0');
    console.log(`[heap-probe] minute ${minute}: usedMB=${(before / 1048576).toFixed(0)} snapshotMB=${(chunks.join('').length / 1048576).toFixed(0)} afterMB=${(after / 1048576).toFixed(0)} -> ${file}`);
  }
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  browser?.kill(); server?.kill();
  try { await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }); } catch { /* temp only */ }
}
