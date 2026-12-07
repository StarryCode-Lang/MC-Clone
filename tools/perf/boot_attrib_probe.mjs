/* ============================================================================
 * 启动归因探针（boot attribution）· v2
 *
 * 回答的问题（只回答这几个，不掺性能结论）：
 *   1. 生产 dist 的真实首屏：从导航开始到「首帧落账」共多久？
 *   2. 这段时间里，JS 资源（下载+解析/求值）占多少，模块初始化等待占多少？
 *   3. 首屏到底拉了哪些文件、多少未压缩字节？
 *
 * 口径：
 *   - 只用 dist（生产 HTML）经 `vite preview` 打开；不用 vite dev（dev 是未打包模块图，字节数没有意义）。
 *   - 里程碑由注入脚本在 document 载入前开始轮询，全部是「相对注入时刻的毫秒」：
 *       game        window.GAME 出现（入口模块求值完成）
 *       saveReady   window.__mcSaveReady === true（initSave 结束）
 *       uiReady     window.__mcUiReady
 *       renderer_*  window.__rendererState 状态迁移（initializing → ready|failed）
 *       firstFrame  window.__mcPlaying 首次出现（每帧都会写；__mcFrameCpuMs 只在 ?profile=1/autotest
 *                   下非零，纯首屏用它会永远测不到首帧——这是本探针第一版踩到的坑）
 *   - 这些是「启动等待」，不是游戏帧时间，也不是 90fps 结论。
 *
 * 用法：
 *   node tools/perf/boot_attrib_probe.mjs --out <dir> [--rounds 3] [--port 8772] [--debug 9439]
 * ==========================================================================*/
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserArgs, resolveSpawnableBrowser } from '../../test/browser/browser_path.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const arg = (name, fallback = null) => {
  const eq = argv.find(v => v.startsWith(name + '='));
  if (eq) return eq.slice(name.length + 1);
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const has = n => argv.includes(n);
const outDir = path.resolve(root, arg('--out', 'test/artifacts/boot-attrib'));
const rounds = Number(arg('--rounds', '3'));
const port = Number(arg('--port', '8772'));
const debugPort = Number(arg('--debug', '9439'));
const width = Number(arg('--width', '1600'));
const height = Number(arg('--height', '900'));
const profile = path.join(root, 'node_modules/.tmp', `boot-attrib-${Date.now()}`);
// --dist：被测构建目录（默认 dist）。用它可以把「改动前/module 快照」与「改动后」并排量，
// 而不必在两轮之间反复覆盖 dist（覆盖会打断并发跑着的其它域）。
const distDir = arg('--dist', 'dist');

const pause = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, timeout = 45000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; } catch { /* 启动期重试 */ }
    await pause(150);
  }
  throw new Error('timeout');
}

const STAMP = `(() => {
  const M = { t0: performance.now(), marks: {}, status: [], done: false };
  Object.defineProperty(window, '__bootAttrib', { value: M, configurable: true });
  const rec = (k) => { if (M.marks[k] == null) M.marks[k] = Math.round((performance.now() - M.t0) * 10) / 10; };
  let lastStatus = null;
  const poll = () => {
    try {
      if (window.GAME) rec('game');
      if (window.__mcUiReady) rec('uiReady');
      if (window.__mcSaveReady === true) rec('saveReady');
      const st = window.__rendererState;
      if (st && st !== lastStatus) { lastStatus = st; M.status.push({ st, at: Math.round(performance.now() - M.t0) }); rec('renderer_' + st); }
      if (window.__mcPlaying !== undefined || window.__mcFrameCpuMs > 0) rec('firstFrame');
      M.done = M.marks.firstFrame != null || st === 'failed';
    } catch { /* 启动期异常不打断 */ }
    if (!M.done) requestAnimationFrame(poll);
  };
  requestAnimationFrame(poll);
})()`;

const COLLECT = `(() => {
  const nav = performance.getEntriesByType('navigation')[0] || {};
  const pick = e => ({
    name: e.name.replace(location.origin + '/', ''),
    bytes: e.decodedBodySize || e.encodedBodySize || e.transferSize || 0,
    transfer: e.transferSize || 0,
    duration: Math.round(e.duration * 10) / 10,
    start: Math.round(e.startTime * 10) / 10,
    end: Math.round(e.responseEnd * 10) / 10,
  });
  const res = performance.getEntriesByType('resource').filter(e => /\\.(js|wasm|css)$/.test(e.name)).map(pick).sort((a, b) => b.bytes - a.bytes);
  return {
    marks: window.__bootAttrib.marks,
    status: window.__bootAttrib.status,
    rendererState: window.__rendererState ?? null,
    webgpu: !!navigator.gpu,
    nav: {
      responseStart: Math.round(nav.responseStart ?? 0), responseEnd: Math.round(nav.responseEnd ?? 0),
      domContentLoaded: Math.round(nav.domContentLoadedEventEnd ?? 0), loadEvent: Math.round(nav.loadEventEnd ?? 0),
    },
    paints: performance.getEntriesByType('paint').map(e => ({ name: e.name, at: Math.round(e.startTime) })),
    resources: res,
    jsBytes: res.filter(r => r.name.endsWith('.js')).reduce((s, r) => s + r.bytes, 0),
    preloads: Array.from(document.querySelectorAll('link[rel=modulepreload]')).map(l => l.getAttribute('href')),
    errtrap: !!document.querySelector('#errtrap'),
  };
})()`;

const out = { schema: 'mcc-boot-attrib-v2', at: new Date().toISOString(), node: process.version, rounds: [], dist: null };
await fs.mkdir(outDir, { recursive: true });
try {
  const st = await fs.stat(path.join(root, 'dist/index.html'));
  out.dist = { indexMtime: st.mtime.toISOString(), bytes: st.size };
} catch (e) { out.dist = { error: String(e) }; }

let server, browser, ws;
try {
  console.log(`[boot] preview :${port}`);
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort', '--outDir', distDir], { cwd: root, stdio: 'ignore', windowsHide: true });
  await until(async () => (await fetch(`http://localhost:${port}/`)).ok, 30000);
  console.log('[boot] preview ok');

  const chrome = await resolveSpawnableBrowser();
  browser = spawn(chrome, [
    ...browserArgs(chrome),
    '--no-proxy-server', `--user-data-dir=${profile}`, `--remote-debugging-port=${debugPort}`,
    '--no-first-run', '--enable-gpu', '--enable-unsafe-webgpu', '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion',
    `--window-size=${width},${height}`, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  const page = await until(async () => {
    const pages = await (await fetch(`http://localhost:${debugPort}/json`)).json();
    return pages.find(p => p.type === 'page' && p.url === 'about:blank') || pages.find(p => p.type === 'page');
  }, 30000);
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id) { const q = pending.get(m.id); pending.delete(m.id); m.error ? q?.reject(new Error(JSON.stringify(m.error))) : q?.resolve(m.result); }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const rid = ++id; pending.set(rid, { resolve: res, reject: rej });
    ws.send(JSON.stringify({ id: rid, method, params }));
  });
  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
    return r.result.value;
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await send('Page.bringToFront');

  const base = `http://localhost:${port}`;
  const urls = [
    { label: 'cold-plain', url: `${base}/` },
    { label: 'warm-plain', url: `${base}/` },
    { label: 'warm-rd16-probe', url: `${base}/?rd=16&fov=80&time=6000&playing=1&probe=1&profile=1&quality=1` },
  ].slice(0, Math.max(1, Math.min(rounds, 3)));

  for (const u of urls) {
    const t0 = Date.now();
    const rec = { label: u.label, url: u.url };
    try {
      await send('Page.navigate', { url: 'about:blank' });
      await pause(150);
      await send('Page.addScriptToEvaluateOnNewDocument', { source: STAMP });
      await send('Page.navigate', { url: u.url });
      await until(() => evaluate('!!document.querySelector("#game")'), 30000);
      await until(() => evaluate('!!(window.__bootAttrib && window.__bootAttrib.done)'), 60000);
      Object.assign(rec, await evaluate(COLLECT));
      rec.readyKind = rec.marks.firstFrame != null ? 'firstFrame' : (rec.rendererState === 'failed' ? 'renderer-failed' : 'unknown');
    } catch (e) {
      rec.error = String(e).slice(0, 300);
      try { Object.assign(rec, { partial: await evaluate(COLLECT) }); } catch { /* 页面已崩 */ }
    }
    rec.wallMs = Date.now() - t0;
    out.rounds.push(rec);
    const m = rec.marks || rec.partial?.marks || {};
    console.log(`[boot] ${rec.label}: ${rec.error ? 'ERROR ' + rec.error : ''} firstFrame=${m.firstFrame ?? '-'} renderer_ready=${m.renderer_ready ?? '-'} game=${m.game ?? '-'} saveReady=${m.saveReady ?? '-'} kind=${rec.readyKind ?? '-'} wall=${rec.wallMs}ms`);
  }
} catch (e) {
  out.error = String(e?.stack || e);
  console.log(`[boot] FATAL ${String(e).slice(0, 300)}`);
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch { /* 忽略 */ }
  try { browser?.kill(); } catch { /* 忽略 */ }
  try { server?.kill(); } catch { /* 忽略 */ }
  await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }).catch(() => {});
  await fs.writeFile(path.join(outDir, 'boot-attrib.json'), JSON.stringify(out, null, 2));
  console.log(`[boot] 写入 ${path.join(outDir, 'boot-attrib.json')}`);
}
if (has('--self-check')) console.log('[boot] self-check 模式：只验证服务/浏览器/CDP 可达，不判结论');
