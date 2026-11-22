// CI-portable autotest runner（替代旧版 test/autotest_full.js 的硬编码路径 + taskkill 方案）
//   node test/run_autotest.mjs [--url BASE] [--no-serve] [--budget MS] [--dev]
// 行为：
//   1. 发现浏览器：见 test/browser_path.mjs（CHROME_PATH → 系统 Chrome/Edge/Chromium →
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
import { spawn, spawnSync, execFile } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveSpawnableBrowser } from './browser_path.mjs';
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
const BASE = explicitUrl || `http://localhost:${AUTO_PORT}`;

/* ---------- 浏览器发现 ---------- */
// 统一走 test/browser_path.mjs：会真跑一次探测，跳过存在但无法 spawn 的候选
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
function buildProd() {
  const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(viteBin)) return false;
  // dist 构建缓存：源码/入口/配置都没比 dist/index.html 新时直接复用（verify 反复跑时省 ~1.3s）。
  // MCC_FORCE_BUILD=1 可强制重建。
  const distIndex = path.join(root, 'dist', 'index.html');
  const distFresh = () => {
    if (process.env.MCC_FORCE_BUILD === '1') return false;
    try {
      const distAt = fs.statSync(distIndex).mtimeMs;
      let newest = 0;
      const scan = (p) => {
        const st = fs.statSync(p);
        if (st.isDirectory()) { for (const e of fs.readdirSync(p)) scan(path.join(p, e)); }
        else newest = Math.max(newest, st.mtimeMs);
      };
      for (const p of ['src', 'public', 'index.html', 'package.json']) {
        if (fs.existsSync(path.join(root, p))) scan(path.join(root, p));
      }
      for (const f of fs.readdirSync(root)) {
        if (/^(vite\.config|tsconfig).*\.(?:js|mjs|ts|json)$/.test(f)) scan(path.join(root, f));
      }
      return distAt >= newest;
    } catch { return false; /* dist 缺失/统计失败 → 重建 */ }
  };
  if (distFresh()) return true;
  // 并发 verify 双跑时串行化构建：两个 vite build 同时清空/写入 dist 会让另一路的
  // Chrome 读到半成品。拿锁后重新检查缓存（等锁期间可能已被另一进程建好）。
  const lockDir = path.join(root, 'node_modules', '.tmp');
  const lock = path.join(lockDir, 'dist-build.lock');
  let held = false;
  try { fs.mkdirSync(lockDir, { recursive: true }); } catch { /* 忽略 */ }
  const deadline = Date.now() + 120000;
  const sleepSync = (ms) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };
  while (Date.now() < deadline) {
    try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); held = true; break; }
    catch (e) {
      if (e.code !== 'EEXIST') break;
      // 持有者崩溃留下的旧锁（>5min）直接回收
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 300000) fs.rmSync(lock, { force: true }); } catch { /* 忽略 */ }
      sleepSync(200);
    }
  }
  try {
    if (distFresh()) return true;
    const r = spawnSync(process.execPath, [viteBin, 'build'], { cwd: root, stdio: 'ignore', shell: false });
    return r.status === 0;
  } finally {
    if (held) { try { fs.rmSync(lock, { force: true }); } catch { /* 忽略 */ } }
  }
}
function startStatic() {
  const child = spawn(process.execPath, [path.join(root, 'tools', 'local_server.mjs'), '--port', String(AUTO_PORT || DEFAULT_PORT)], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', () => { /* 静默 */ });
  child.stderr.on('data', d => process.stderr.write('[static] ' + d));
  return child;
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

/* ---------- 定向结束自己 spawn 的 Chrome 进程树 ---------- */
function killTree(child) {
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGKILL');
  } catch { try { child.kill(); } catch { /* 忽略 */ } }
}

/* ---------- stderr 日志驱动（主路径）---------- */
// Chrome 的 --enable-logging=stderr 会把页面 console.log 以 INFO:CONSOLE 实时写到 stderr：
//   [pid:tid:date:INFO:CONSOLE:101] "TEST:xxx:PASS[...]", source: ...
// 读到 "TEST:DONE" 立即结束，省掉 dump-dom 等虚拟时间预算的 ~8-12s。
async function runLogged(browser, url) {
  const profile = path.join(os.tmpdir(), `mc-autotest-log-${process.pid}-${Date.now()}`);
  fs.rmSync(profile, { recursive: true, force: true });
  const child = spawn(browser, [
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

/* ---------- dump-dom 回退路径（旧实现）---------- */
async function runDumpDom(browser, url) {
  const profile = path.join(os.tmpdir(), `mc-autotest-prof-${process.pid}-${Date.now()}`);
  fs.rmSync(profile, { recursive: true, force: true });
  try {
    const out = await new Promise((resolve, reject) => {
      execFile(browser, [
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
    server = startStatic();
    serveLabel = '(spawned static dist/)';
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
  if (SHARDS > 1) console.log(`[runner] shard ${SHARD}/${SHARDS}`);
  let result;
  if (USE_STDERR) {
    try {
      result = await runLogged(browser, url);
    } catch (e) {
      console.error('[runner] stderr 日志驱动失败，回退 dump-dom: ' + (e && e.message || e));
      result = await runDumpDom(browser, url);
    }
  } else {
    result = await runDumpDom(browser, url);
  }
  const tRun = Date.now();
  console.log(`[runner] phases: serve=${tServe - tStart}ms browserFind=${tBrowser - tServe}ms pageRun=${tRun - tBrowser}ms`);
  const parsed = parseTestlog(result.seg, result.errtrap, { requireAll: SHARDS <= 1 });
  console.log(`TESTS_SEEN:${parsed.seen.join(',')}`);
  exitCode = parsed.ok ? 0 : 1;
} catch (e) {
  console.error('[runner] ' + (e && e.message || e));
  exitCode = 1;
} finally {
  if (server) { try { server.kill(); } catch { /* 忽略 */ } }
}
process.exit(exitCode);