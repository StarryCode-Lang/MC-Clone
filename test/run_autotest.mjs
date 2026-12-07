// CI-portable autotest runner（替代旧版 test/autotest_full.js 的硬编码路径 + taskkill 方案）
//   node test/run_autotest.mjs [--url BASE] [--no-serve] [--budget MS] [--dev]
// 行为：
//   1. 发现浏览器：见 test/browser/browser_path.mjs（CHROME_PATH → 系统 Chrome/Edge/Chromium →
//      Playwright 自带 chrome-headless-shell）。受限环境里系统 chrome.exe 可能 EPERM，兜底仍可跑。
//   2. 服务：默认自动拉起 vite dev server（项目内 node_modules，端口 8765 strictPort）；
//      若 8765 已有服务（开发者自开）则直接复用。--no-serve 跳过自启，只打既有服务。
//   3. 驱动 ?autotest=1 并解析 testlog，退出码 0/1。
//
// 提速（第二轮）：
//   旧实现 `--dump-dom + --virtual-time-budget=120000` 要等 Chrome 把预算走完才退出；
//   用例 5~7s 就跑完，实测仍多等 8~12s 真实时间。现在用 `--enable-logging=stderr`
//   实时读取页面 console.log 的 TEST: 行，读到 TEST:DONE 立刻结束 Chrome（定向 kill
//   自己 spawn 的进程树），不再等预算耗尽。--enable-logging 不可用/没有 console 输出时
//   自动回退旧 dump-dom 路径。
// 安全约定：只 kill 自己 spawn 的子进程（绝不 taskkill 全局 chrome.exe）；
//   spawn 的程序与参数数组全部为字面量或本机探测到的可执行文件路径，外部输入不参与构造命令行。
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserArgs, resolveSpawnableBrowser } from './browser/browser_path.mjs';
import { ensureDistBuilt, claimPort, releasePort, killTree } from './browser/_browser_harness.mjs';
import { REQUIRED_TESTS } from './autotest_manifest.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const DEFAULT_PORT = 8765;

const argv = process.argv.slice(2);
const argOf = (name, def) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : def; };
const NO_SERVE = argv.includes('--no-serve');
const BUDGET = Number.parseInt(argOf('--budget', '120000'), 10) || 120000;
// 分片：verify 用 2 个 Chrome 进程并行跑同一套用例的不同段落；单个 runner 只看
// 自己那部分，缺用例的全局校验交给 verify（按 autotest_manifest 的 ALL_TESTS 并集）。
const SHARD = Math.max(0, Number.parseInt(argOf('--shard', '0'), 10) || 0);
const SHARDS = Math.max(1, Number.parseInt(argOf('--shards', '1'), 10) || 1);
// 服务模式：默认跑「生产构建 dist/」（静态服务），--dev 走 vite dev server。
// 生产模式省掉 dev server 逐模块 TS 转换（实测 ~6s/次），且测的就是玩家拿到的产物。
const USE_DEV = argv.includes('--dev');
// 调试开关：AUTOTEST_STDERR=0 可强制回退 dump-dom。
const USE_STDERR = process.env.AUTOTEST_STDERR !== '0';
// 默认用虚拟时间预算把页面等待快进；AUTOTEST_NO_VT=1 可关掉（对照/排障用）。
const VT_FLAGS = process.env.AUTOTEST_NO_VT === '1' ? [] : [`--virtual-time-budget=${BUDGET}`];
// Windows 上显式指定 D3D11 ANGLE：默认 headless 走 SwiftShader 软渲染，autotest 的
// 网格/光照/流体用例实测多花 ~4-5s；D3D11 可用时回落到硬件（失败仍有 SwiftShader 兜底）。
const DEFAULT_FLAGS = process.platform === 'win32' ? ['--use-angle=d3d11'] : [];
const EXTRA_FLAGS = [...DEFAULT_FLAGS, ...(process.env.AUTOTEST_CHROME_FLAGS || '').split(/\s+/).filter(Boolean)];

// 清理 2h 前的本 runner 残留 profile：Windows 上 Chrome 退出后仍可能短暂持有文件句柄，
// 本次 finally 里的 rmSync 常常删不掉，逐次累积会让 TEMP 涨到 GB 级。尽力而为，失败忽略。
try {
  const cutoff = Date.now() - 2 * 3600 * 1000;
  for (const name of fs.readdirSync(os.tmpdir())) {
    if (!name.startsWith('mc-autotest-log-')) continue;
    const p = path.join(os.tmpdir(), name);
    try { if (fs.statSync(p).mtimeMs < cutoff) fs.rmSync(p, { recursive: true, force: true }); } catch { /* 忽略 */ }
  }
} catch { /* 忽略 */ }


// 端口：默认 8765；被占用（开发者自开/上次运行残留）时顺延，绝不与既有服务抢端口，
// 也避免复用旧服务时 dist 正被并发重写导致页面加载到半成品。
async function pickPort(preferred) {
  for (let p = preferred; p < preferred + 50; p++) {
    const ok = await new Promise((resolve) => {
      const srv = net.createServer();
      srv.once('error', () => resolve(false));
      srv.listen(p, '127.0.0.1', () => srv.close(() => resolve(true)));
    });
    if (ok) return p;
  }
  throw new Error(`端口 ${preferred}..${preferred + 49} 全部被占用`);
}
const explicitUrl = argOf('--url', '');
const AUTO_PORT = explicitUrl ? 0 : await pickPort(DEFAULT_PORT);
let BASE = explicitUrl || `http://localhost:${AUTO_PORT}`;

/* ---------- 浏览器发现 ---------- */
// 统一走 test/browser/browser_path.mjs：会真跑一次探测，跳过存在但无法 spawn 的候选
// （受限环境里系统 chrome.exe 可能 EPERM）。再退到 `where chrome / msedge`。
async function findBrowserAsync() {
  try { return await resolveSpawnableBrowser(); } catch { /* PATH 回退 */ }
  const names = ['chrome', 'msedge'];
  for (const name of names) {
    const found = await new Promise((resolve) => {
      execFile('where', [name], (err, stdout) => {
        if (err) return resolve(null);
        const first = String(stdout).split(/\r?\n/).map(s => s.trim()).find(Boolean);
        resolve(first && fs.existsSync(first) ? first : null);
      });
    });
    if (found) return found;
  }
  return null;
}

/* ---------- 端口探测 / 服务管理 ---------- */
function probe(base) {
  return new Promise(resolve => {
    fetch(base + '/index.html', { signal: AbortSignal.timeout(1500) })
      .then(r => resolve(r.ok))
      .catch(() => resolve(false));
  });
}

function startVite() {
  const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(viteBin)) throw new Error('vite 未安装（node_modules/vite 缺失）——先 npm install');
  const child = spawn(process.execPath, [viteBin, '--port', String(AUTO_PORT || DEFAULT_PORT), '--strictPort'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', () => { /* 静默 */ });
  child.stderr.on('data', d => process.stderr.write('[vite] ' + d));
  return child;
}

/* ---------- 生产构建模式 ---------- */
// 先 vite build 出 dist/，再用 tools/local_server.mjs 静态服务它。
// 失败（构建报错 / vite 缺失）则回退 dev server —— 绝不因为构建问题让回归跑不起来。
// 构建与 dist 新鲜度判定已抽到 test/browser/_browser_harness.mjs（ensureDistBuilt）：
// verify 与本 runner 共用 —— 同一批分片只构建一次，新鲜度结果缓存到 node_modules/.tmp/。
function buildProd() {
  return ensureDistBuilt(root);
}
function startStatic(port) {
  const child = spawn(process.execPath, [path.join(root, 'tools', 'local_server.mjs'), '--port', String(port)], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', () => { /* 静默 */ });
  child.stderr.on('data', d => process.stderr.write('[static] ' + d));
  return child;
}
/* 静态服务就绪等待：50ms 轮询（改造前主流程是 400ms 轮询，固定多等 ~350ms/分片）。 */
async function waitStaticUp(port, child, timeout = 30000) {
  const url = `http://localhost:${port}/index.html`;
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (child.exitCode !== null) return false;
    try { const r = await fetch(url, { signal: AbortSignal.timeout(1500) }); if (r.ok) return true; } catch { /* 还没起来 */ }
    await new Promise(r => setTimeout(r, 50));
  }
  return false;
}

/* ---------- 页面输出解析（stderr / dump-dom 共用，口径与旧版一致）---------- */
// 分片模式下 REQUIRED_TESTS 的完整性由 verify 的并集校验负责；单页全量仍在这里检查。
function parseTestlog(seg, errtrapText, { requireAll = true } = {}) {
  let failN = 0, passN = 0, done = false;
  if (errtrapText && errtrapText.trim()) { console.log('ERROR:', errtrapText.trim().slice(0, 400)); failN++; }
  if (/\b(?:PAGEERROR|REJECTION):/.test(seg)) {
    console.error('[runner] testlog 包含页面异常或未处理 rejection');
    failN++;
  }
  const seenTests = new Set();
  for (const line of seg.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    if (t === 'TEST:DONE') { done = true; continue; }
    if (t.startsWith('DIAG ')) { console.log(t); continue; }
    const match = /^TEST:([^:]+):(PASS|FAIL)\b/.exec(t);
    if (match) seenTests.add(match[1]);
    if (/^TEST:.*:FAIL\b/.test(t)) { failN++; console.log('FAIL ' + t); }
    else if (/^TEST:.*:PASS\b/.test(t)) { passN++; console.log('pass ' + t); }
  }
  if (requireAll) {
    const missing = [...REQUIRED_TESTS].filter(name => !seenTests.has(name));
    if (missing.length) { console.error('[runner] 缺少必需用例: ' + missing.join(', ')); failN++; }
  }
  const timingLine = seg.split(/\r?\n/).find(l => l.startsWith('TIMING:'));
  if (timingLine) console.log(timingLine);
  console.log(`\n[runner] ${passN} pass, ${failN} fail, TEST:DONE=${done}`);
  if (!done) { console.error('[runner] 测试未跑完（无 TEST:DONE）——可能超时或页面崩溃'); failN++; }
  return { ok: failN === 0, seen: [...seenTests] };
}

/* ---------- stderr 日志驱动（主路径）---------- */
// Chrome 的 --enable-logging=stderr 会把页面 console.log 以 INFO:CONSOLE 实时写到 stderr：
//   [pid:tid:date:INFO:CONSOLE:101] "TEST:xxx:PASS[...]", source: ...
// 读到 "TEST:DONE" 立即结束，省掉 dump-dom 等虚拟时间预算的 ~8-12s。
async function runLogged(browser, url) {
  const profile = path.join(os.tmpdir(), `mc-autotest-log-${process.pid}-${SHARD}-${Math.random().toString(36).slice(2, 8)}`);
  fs.rmSync(profile, { recursive: true, force: true });
  const child = spawn(browser, [
    ...browserArgs(browser),
    '--headless=new',
    '--no-proxy-server',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--enable-unsafe-swiftshader',
    ...VT_FLAGS,
    '--enable-logging=stderr',
    '--v=0',
    ...EXTRA_FLAGS,
    url,
  ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  // 与 node 组并行时，Chrome 是墙钟瓶颈；给浏览器进程树提优先级，避免被同机后台任务饿死。
  // 失败（权限不足/非 Windows）则保持默认。
// 浏览器是 verify 的墙钟关键路径：ABOVE_NORMAL 让它略优先于并行的 node 作业，
// 但不用 HIGH（HIGH 会让渲染/GPU/raster 子进程把契约/tsc 饿慢 3-5 倍）。
  try { os.setPriority(child.pid, os.constants.priority.PRIORITY_ABOVE_NORMAL); } catch { /* 忽略 */ }
  let buf = '';
  const lines = [];
  let sawDone = false;
  let sawConsole = false;
  let pageError = '';
  const onLine = (raw) => {
    const m = /INFO:CONSOLE:\d+\] (".*")\s*(?:, source:|$)/.exec(raw);
    if (!m) return;
    let text;
    try { text = JSON.parse(m[1]); } catch { text = m[1].slice(1, -1); }
    sawConsole = true;
    lines.push(text);
    if (text.trim() === 'TEST:DONE') sawDone = true;
    // 与 dump-dom 路径的 PAGEERROR/REJECTION 口径对齐：Chrome 把未捕获异常/未处理
    // rejection 以 "Uncaught ..." 打到 console，同样计入失败。
    if (!pageError && /^(?:Uncaught\b|PAGEERROR:|REJECTION:)/.test(text.trim())) pageError = text.trim();
  };
  child.stderr.on('data', (d) => {
    buf += d.toString();
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      onLine(buf.slice(0, idx));
      buf = buf.slice(idx + 1);
    }
  });
  const tStart = Date.now();
  try {
    await new Promise((resolve) => {
      const poll = setInterval(() => {
        if (sawDone || child.exitCode !== null) { clearInterval(poll); clearTimeout(timer); resolve(); }
      }, 50);
      const timer = setTimeout(() => { clearInterval(poll); resolve(); }, BUDGET + 15000);
    });
    const elapsed = Date.now() - tStart;
    killTree(child);
    await new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      const t = setTimeout(resolve, 3000);
      child.once('exit', () => { clearTimeout(t); resolve(); });
    });
    if (!sawConsole) throw new Error('未从 stderr 捕获到页面 console 输出');
    if (process.env.AUTOTEST_DIAG) console.log(`[runner] stderr-done at ${elapsed}ms (done=${sawDone})`);
    return { seg: lines.join('\n') + (pageError ? '\nPAGEERROR: ' + pageError : ''), errtrap: '' };
  } finally {
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome 可能仍持有锁 */ }
  }
}

/* ---------- CDP 事件驱动（主路径，直连 DevTools 协议）----------
 * 不依赖 --enable-logging=stderr 的日志路由：通过 --remote-debugging-port 连到页面
 * target 的 WebSocket，订阅 Runtime.consoleAPICalled / Runtime.exceptionThrown。
 * 相比 stderr 快路径：走协议接口，不经过浏览器/渲染进程的日志继承链；
 * 也不挂 --virtual-time-budget，真实时间驱动，后续动态分包（import()）不会被虚拟时间锁住。
 */
function argText(a) {
  if (a.value !== undefined) return typeof a.value === 'string' ? a.value : JSON.stringify(a.value);
  return a.description || '';
}

async function runCdp(browser, url) {
  const profile = path.join(os.tmpdir(), `mc-autotest-cdp-${process.pid}-${SHARD}-${Math.random().toString(36).slice(2, 8)}`);
  fs.rmSync(profile, { recursive: true, force: true });
  // 调试端口必须**独占登记**：pickPort 是「探测→关闭→返回」三步，两个分片同时探测会
  // 拿到同一个端口。后启动的 Chrome 绑定失败，但它的 CDP 客户端仍会连上先启动的那个
  // ——四个分片读到同一页输出、同一段用例（实测四个 shard 全部报 seg1、计时逐毫秒相同），
  // 父进程按并集校验就报「缺少用例 76」。与 verify 的静态服务端口同一类竞态，
  // 复用 _browser_harness 的原子登记；收尾必须释放，否则下一次运行顺延端口。
  const debugClaim = await claimPort(9440, root);
  const debugPort = debugClaim.port;
  process.once('exit', () => releasePort(debugClaim)); // 所有退出路径（含异常）都归还端口
  const child = spawn(browser, [
    ...browserArgs(browser),
    '--headless=new',
    '--no-proxy-server',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--enable-unsafe-swiftshader',
    `--remote-debugging-port=${debugPort}`,
    ...EXTRA_FLAGS,
    url,
  ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  try { os.setPriority(child.pid, os.constants.priority.PRIORITY_ABOVE_NORMAL); } catch { /* 忽略 */ }

  const lines = [];
  let sawDone = false;
  let sawConsole = false;
  let pageError = '';
  let spawnErr = null;
  child.on('error', (e) => { spawnErr = e; });

  // 等待**本页**（url 已带 ?autotest=1&shard=…）出现；不再接受 about:blank ——
  // 认错页面会让分片读到别人的输出（端口竞态的次生灾害），宁可直接失败。
  const target = await new Promise((resolve, reject) => {
    const t0 = Date.now();
    const poll = setInterval(async () => {
      if (spawnErr) { clearInterval(poll); reject(spawnErr); return; }
      try {
        const list = await (await fetch(`http://localhost:${debugPort}/json`)).json();
        const page = list.find((t) => t.type === 'page' && /index\.html/.test(t.url));
        if (page) {
          // 身份校验：页面 URL 里的 shard 必须是自己请求的那个，否则说明连到了别的 Chrome。
          if (SHARDS > 1 && !new RegExp(`[?&]shard=${SHARD}(?:&|$)`).test(page.url)) {
            clearInterval(poll);
            reject(new Error(`CDP 目标 shard 不匹配（期望 ${SHARD}，实际 ${page.url}）——调试端口被别的分片复用`));
            return;
          }
          clearInterval(poll); resolve(page); return;
        }
      } catch { /* 端口未起，重试 */ }
      if (Date.now() - t0 > 15000) { clearInterval(poll); reject(new Error('页面 target 15s 内未出现')); }
    }, 150);
  });

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('CDP WebSocket 连接失败')); });

  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.id) { pending.get(m.id)?.resolve(m.result); pending.delete(m.id); return; }
    if (m.method === 'Runtime.consoleAPICalled') {
      sawConsole = true;
      const text = (m.params.args || []).map(argText).join(' ');
      lines.push(text);
      if (text.trim() === 'TEST:DONE') sawDone = true;
      if (!pageError && /^(?:Uncaught\b|PAGEERROR:|REJECTION:)/.test(text.trim())) pageError = text.trim();
    } else if (m.method === 'Runtime.exceptionThrown' && m.params) {
      const d = m.params.exceptionDetails;
      if (!pageError) pageError = `Uncaught ${d.exception?.description || d.text || ''}`;
    }
  };
  const send = (method, params = {}) => new Promise((resolve) => {
    const n = ++id; pending.set(n, { resolve });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  await send('Runtime.enable');

  await new Promise((resolve) => {
    const poll = setInterval(() => {
      if (sawDone || child.exitCode !== null) { clearInterval(poll); clearTimeout(timer); resolve(); }
    }, 50);
    const timer = setTimeout(() => { clearInterval(poll); resolve(); }, BUDGET + 15000);
  });

  killTree(child);
  await new Promise((resolve) => {
    if (child.exitCode !== null) return resolve();
    const t = setTimeout(resolve, 3000);
    child.once('exit', () => { clearTimeout(t); resolve(); });
  });
  try { ws.close(); } catch { /* 忽略 */ }
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome 可能仍持有锁 */ }
  if (!sawConsole) throw new Error('CDP 未捕获到页面 console 输出');
  return { seg: lines.join('\n') + (pageError ? '\nPAGEERROR: ' + pageError : ''), errtrap: '', channel: 'cdp' };
}

/* ---------- dump-dom 回退路径（旧实现）---------- */
async function runDumpDom(browser, url) {
  const profile = path.join(os.tmpdir(), `mc-autotest-prof-${process.pid}-${SHARD}-${Math.random().toString(36).slice(2, 8)}`);
  fs.rmSync(profile, { recursive: true, force: true });
  try {
    const out = await new Promise((resolve, reject) => {
      execFile(browser, [
        ...browserArgs(browser),
        '--headless=new',
        '--no-proxy-server',
        `--user-data-dir=${profile}`,
        '--no-first-run',
        '--enable-unsafe-swiftshader',
        ...VT_FLAGS,
        '--dump-dom',
        ...EXTRA_FLAGS,
        '--', url,
      ], { encoding: 'utf8', timeout: 300000, maxBuffer: 1e8 }, (err, stdout) => err ? reject(err) : resolve(stdout));
    });
    let errtrap = '';
    const eIdx = out.indexOf('id="errtrap"');
    if (eIdx >= 0) errtrap = out.slice(eIdx, out.indexOf('</div>', eIdx)).replace(/<[^>]+>/g, '');
    const i = out.indexOf('testlog');
    const seg = i >= 0 ? out.slice(i, out.indexOf('</div>', i)).replace(/<[^>]+>/g, '') : '';
    return { seg, errtrap };
  } finally {
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* 忽略 */ }
  }
}

/* ---------- 主流程 ---------- */
const tStart = Date.now();
// 服务模式：默认生产构建（dist/ 静态服务），--dev 才起 vite dev server。
// 构建失败自动回退 dev server。
let server = null;
let serveLabel = '(reused)';
if (!NO_SERVE) {
  if (USE_DEV) {
    server = startVite();
    serveLabel = '(spawned vite dev)';
  } else if (buildProd()) {
    // 独占登记端口后再起服务：多进程并发时不会两个分片抢同一个端口
    // （改造前两个分片都会挑到 8765，后起的那个拿到 EADDRINUSE 直接崩掉）。
    const claim = await claimPort(AUTO_PORT || DEFAULT_PORT);
    const st = startStatic(claim.port);
    if (await waitStaticUp(claim.port, st)) {
      server = st;
      BASE = `http://localhost:${claim.port}`;
      serveLabel = '(spawned static dist/)';
    } else {
      try { killTree(st); } catch { /* 忽略 */ }
      releasePort(claim); // 静态服务没起来：释放独占端口锁，避免残留锁污染下一轮
      console.error('[runner] 静态服务启动失败，回退 vite dev server');
      server = startVite();
      serveLabel = '(spawned vite dev, fallback)';
    }
  } else {
    console.error('[runner] 生产构建失败，回退 vite dev server');
    server = startVite();
    serveLabel = '(spawned vite dev, fallback)';
  }
}
let browser = null;
let exitCode = 0;
try {
  const deadline = Date.now() + 30000;
  let up = await probe(BASE);
  if (!up && NO_SERVE) throw new Error(`${BASE} 不可达且指定了 --no-serve`);
  while (!up && Date.now() < deadline) { await new Promise(r => setTimeout(r, 400)); up = await probe(BASE); }
  if (!up) throw new Error(`静态服务未在 30s 内就绪（${BASE}）`);
  console.log(`[runner] serving: ${BASE} ${serveLabel}`);
  const tServe = Date.now();

  browser = await findBrowserAsync();
  if (!browser) {
    throw new Error('未发现 Chrome/Edge/Chromium —— 设置 CHROME_PATH 环境变量后重试');
  }
  console.log(`[runner] browser: ${browser}`);
  const tBrowser = Date.now();

  // ?diag=1：让页面把逐段耗时诊断写进 testlog（默认关闭，不影响用例与计时口径）
  const url = `${BASE}/index.html?autotest=1&rd=6&shard=${SHARD}&shards=${SHARDS}${process.env.AUTOTEST_DIAG ? '&diag=1' : ''}`;
  if (SHARDS > 1) console.log(`[runner] shard ${SHARD}/${SHARDS} url=${url}`);
  let result;
  // 通道链：CDP 事件驱动（主）→ stderr 日志路由（旧快路径兜底）→ dump-dom（最终兜底）。
  // AUTOTEST_STDERR=0 时跳过前两条，直接 dump-dom（排障用）。
  const channels = USE_STDERR ? ['cdp', 'stderr', 'dumpdom'] : ['dumpdom'];
  let lastErr = null;
  for (const ch of channels) {
    try {
      if (ch === 'cdp') result = await runCdp(browser, url);
      else if (ch === 'stderr') result = await runLogged(browser, url);
      else result = await runDumpDom(browser, url);
      result.channel = result.channel || ch;
      break;
    } catch (e) {
      lastErr = e;
      console.error(`[runner] 通道 ${ch} 失败: ${e && e.message || e}`);
    }
  }
  if (!result) throw lastErr || new Error('所有日志通道均失败');
  const tRun = Date.now();
  console.log(`[runner] phases: serve=${tServe - tStart}ms browserFind=${tBrowser - tServe}ms pageRun=${tRun - tBrowser}ms channel=${result.channel}`);
  const parsed = parseTestlog(result.seg, result.errtrap, { requireAll: SHARDS <= 1 });
  console.log(`TESTS_SEEN:${parsed.seen.join(',')}`);
  exitCode = parsed.ok ? 0 : 1;
} catch (e) {
  console.error('[runner] ' + (e && e.message || e));
  exitCode = 1;
} finally {
  if (server) { try { killTree(server); } catch { /* 忽略 */ } }
}
process.exit(exitCode);