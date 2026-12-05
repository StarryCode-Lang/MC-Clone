// 生产构建内存/帧率探针：对 dist 静态服务（tools/local_server.mjs）跑 N 分钟，
// 沿途按住 W 前进驱动区块流送，每 10s 采样 JS 堆与渲染统计，输出平台值。
// 用途：与 test/artifacts/long-exploration.json（vite dev server 下的 1.18GB 平台）
// 对照，区分「dev 未压缩模块源码占堆」与「真实运行时占用」。
//   node tools/local_server.mjs --port 8790 &        # dist + gzip
//   node tools/prod_memory_probe.mjs --url http://127.0.0.1:8790 --minutes 5
// 审计脚本（long/fantasy 等）依赖页面内 import('/src/*.ts') 只能打 dev server，
// 因此 prod 复测走本探针；查询参数与 long_exploration_probe 对齐（rd=16/gl2=1/smaa=0）。
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserArgs, resolveSpawnableBrowser } from '../test/browser_path.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const argOf = (name, def) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : def; };
const BASE = argOf('--url', 'http://127.0.0.1:8765').replace(/\/+$/, '');
const minutes = Math.max(1, Number(argOf('--minutes', '5')) | 0);
const chrome = await resolveSpawnableBrowser();
const debug = 9461;
// 清理上次运行遗留的同前缀浏览器 profile（运行被中断时不会自删）
const tmpRoot = path.join(root, 'node_modules/.tmp');
await Promise.all((await fs.readdir(tmpRoot).catch(() => [])).filter(n => n.startsWith('prod-memory-')).map(n => fs.rm(path.join(tmpRoot, n), { recursive: true, force: true })));
const profile = path.join(root, 'node_modules/.tmp', `prod-memory-${Date.now()}`);
const pause = ms => new Promise(r => setTimeout(r, ms));

await fs.mkdir(path.dirname(profile), { recursive: true });
const browser = spawn(chrome, [
  ...browserArgs(chrome),
  '--headless=new', '--no-proxy-server', `--user-data-dir=${profile}`,
  `--remote-debugging-port=${debug}`, '--no-first-run', '--enable-unsafe-swiftshader',
  '--window-size=1365,900', 'about:blank',
], { stdio: 'ignore', windowsHide: true });

let ws;
try {
  const pages = await (async () => {
    const end = Date.now() + 30000;
    while (Date.now() < end) {
      try {
        const p = await (await fetch(`http://localhost:${debug}/json`)).json();
        const page = p.find(x => x.type === 'page');
        if (page) return page;
      } catch { /* retry */ }
      await pause(250);
    }
    throw new Error('chrome debug endpoint timeout');
  })();
  ws = new WebSocket(pages.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0; const pending = new Map();
  ws.onmessage = event => {
    const m = JSON.parse(event.data);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p?.reject(new Error(JSON.stringify(m.error))) : p?.resolve(m.result); }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => { const n = ++id; pending.set(n, { resolve, reject }); ws.send(JSON.stringify({ id: n, method, params })); });
  const evaluate = async expression => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
    return r.result.value;
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Performance.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1365, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `${BASE}/?world=natural&fresh=1&rd=16&time=6000&gl2=1&smaa=0` });

  const end = Date.now() + 90000;
  let ready = false;
  while (Date.now() < end) {
    try { if (await evaluate('!!window.GAME')) { ready = true; break; } } catch { /* retry */ }
    await pause(500);
  }
  if (!ready) throw new Error('game did not boot within 90s');

  // 进入游戏：点“开始游戏”，再点画布触发指针锁定（无头下 CDP 真实点击可锁定，
  // autotest single-click-entry 已验证）。锁定时 simulationActive 才有物理与流送全负载。
  await evaluate(`document.getElementById('btnPlay')?.click()`);
  await pause(500);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 682, y: 450, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 682, y: 450, button: 'left', clickCount: 1 });
  await pause(1500);
  const inGame = await evaluate("document.getElementById('overlay')?.style.display === 'none'").catch(() => false);
  // Teleport 飞行驱动：与 long_exploration_probe 同型（直接设 player.pos），保证 5 分钟内
  // 持续跨区块流送 + 远景卸载 + worker 往返，而不是站在原地只加载初始视野。
  await evaluate(`window.GAME.setCreative(true)`).catch(() => { /* 旧版本无此面 */ });

  // 合成按键：按住 W 前进（keyDown 不带 keyUp），与 Teleport 双保险驱动移动
  const key = (type, key, code, windowsVirtualKeyCode) => send('Input.dispatchKeyEvent', {
    type, key, code, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode,
  });
  await key('keyDown', 'w', 'KeyW', 87);


  const samples = [];
  const totalMs = minutes * 60000;
  const endT = Date.now() + totalMs;
  let i = 0;
  // 驱动路线与 long_exploration_probe 一致：半径 1500 圆周，每 10s 传送一点（≈157 格/跳），
  // 创造飞行、贴地高度。该路线比早期版本的 +32 格/10s 激进 5 倍，专门压测流送/卸载路径。
  const steps = minutes * 6;
  const pointsPerLap = Math.max(6, Math.floor(steps / 2));
  while (Date.now() < endT) {
    await pause(10000);
    i++;
    const point = (i - 1) % pointsPerLap;
    const angle = point / pointsPerLap * Math.PI * 2;
    const px = Math.round(Math.cos(angle) * 1500) + 0.5;
    const pz = Math.round(Math.sin(angle) * 1500) + 0.5;
    await evaluate(`(()=>{const g=window.GAME;if(!g)return;const x=${px},z=${pz};const h=g.heightAt(x,z);g.setCreative(true);g.player.pos.set(x,h+3,z);g.player.vel.set(0,0,0);})()`).catch(() => { /* 驱动失败不中断采样 */ });
    let m = null;
    try {
      m = await send('Performance.getMetrics');
    } catch { /* fall back below */ }
    const pick = name => m?.metrics?.find(x => x.name === name)?.value ?? null;
    const heap = pick('JSHeapUsedSize') ?? await evaluate('performance.memory ? performance.memory.usedJSHeapSize : 0').catch(() => 0);
    const heapTotal = pick('JSHeapTotalSize') ?? await evaluate('performance.memory ? performance.memory.totalJSHeapSize : 0').catch(() => 0);
    const layoutCount = pick('LayoutCount') ?? 0;
    const scriptDuration = pick('ScriptDuration') ?? 0;
    const chunks = await evaluate('window.GAME ? window.GAME.chunkCount() : -1').catch(() => -1);
    samples.push({ minute: i, heapUsed: heap, heapTotal, layoutCount, scriptDuration, chunks, inGame });
    console.log(`[prod-probe] minute ${i}: heap=${(heap / 1048576).toFixed(1)}MB total=${(heapTotal / 1048576).toFixed(1)}MB layout=${layoutCount} scriptMs=${(scriptDuration * 1000).toFixed(0)} chunks=${chunks} inGame=${inGame}`);
  }
  await key('keyUp', 'w', 'KeyW', 87);

  const tail = samples.slice(-3);
  const plateau = tail.length ? Math.round(tail.reduce((s, x) => s + x.heapUsed, 0) / tail.length) : 0;
  const out = { url: BASE, minutes, samples, plateau, generatedAt: new Date().toISOString() };
  await fs.mkdir(path.join(root, 'test/artifacts'), { recursive: true });
  await fs.writeFile(path.join(root, 'test/artifacts/prod-memory.json'), JSON.stringify(out, null, 2));
  console.log(`[prod-probe] PLATEAU ${(plateau / 1048576).toFixed(1)}MB (avg of last ${tail.length} samples) → test/artifacts/prod-memory.json`);
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  browser?.kill();
  try { await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }); } catch { /* diagnostic temp only */ }
}
