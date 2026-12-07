// 浏览器类测试的共享工具层（测试体系执行时间压缩改造新增）。
//
// 抽出来的重复项（6 个审计脚本 + autotest runner 原本各写一份）：
//   1. 浏览器发现：统一走 test/browser/browser_path.mjs 的 resolveSpawnableBrowser()。
//   2. vite dev server 起停 + 就绪等待。
//   3. Chrome 启动参数 / CDP 连接 / 标签页（支持复用同一个 Chrome 实例开新标签）。
//   4. pause / until 等待原语、killOwn / killTree 定向收尾（只结束自己 spawn 的进程）。
//   5. 溯源信息 commitSha + worktreeDirty + wasmSha。
//
// 外部行为不变：产物路径、断言、退出码与改造前逐条一致。
// 本文件不修改任何断言逻辑，只提供运行时装配。
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import http from 'node:http';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { browserArgs, resolveSpawnableBrowser } from './browser_path.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/* ---------- 等待原语 ---------- */
export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 轮询直到 fn 返回真值；超时抛错。与各脚本改造前的 until 语义一致
 * （默认值不同：调用方通过 withBrowser 的 untilTimeout/untilInterval 传入原值）。
 */
export async function until(fn, timeout = 45000, interval = 250) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { const value = await fn(); if (value) return value; } catch { /* 重试 */ }
    await pause(interval);
  }
  throw new Error('timeout');
}

/* ---------- 定向收尾（只结束自己 spawn 的进程树） ---------- */
export function killTree(child) {
  if (!child) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGKILL');
  } catch { try { child.kill(); } catch { /* 忽略 */ } }
}

/** killOwn 的通用版：收掉一组自己 spawn 的子进程（chrome / server）。 */
export function killOwn(...children) {
  for (const child of children) {
    if (!child) continue;
    try { child.kill(); } catch { /* 忽略 */ }
  }
}

/* ---------- 溯源信息 ---------- */
export async function provenance(root = ROOT) {
  const commitSha = (() => { try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })();
  const worktreeDirty = (() => { try { return !!execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim(); } catch { return true; } })();
  const wasmSha = await fsp.readFile(path.join(root, 'src', 'wasm', 'mcvoxel.wasm'))
    .then((b) => crypto.createHash('sha256').update(b).digest('hex'))
    .catch(() => 'missing');
  return { commitSha, worktreeDirty, wasmSha };
}

/* ---------- 审计脚本共用的小助手 ---------- */
/** 用独立 canvas 读 GL 厂商串（不依赖游戏 renderer 封装，WebGPU 后端同样可用），
 *  并判定是否软件渲染（SwiftShader / llvmpipe / basic render）。各浏览器审计口径一致。 */
export async function probeRenderer(evaluate) {
  const gpuName = await evaluate(`(()=>{const c=document.createElement('canvas');const gl=c.getContext('webgl2')||c.getContext('webgl');if(!gl)return '';const ext=gl.getExtension('WEBGL_debug_renderer_info');return ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):''})()`).catch(() => '');
  const software = /swiftshader|llvmpipe|software|basic render/i.test(gpuName);
  return { gpuName: gpuName || '(unknown)', software };
}

/** 清理上次运行遗留的同前缀浏览器 profile（运行被中断时不会自删）。各审计脚本共用。 */
export async function cleanupStaleProfiles(root, prefix) {
  const tmpRoot = path.join(root, 'node_modules', '.tmp');
  await Promise.all((await fsp.readdir(tmpRoot).catch(() => []))
    .filter((n) => n.startsWith(prefix))
    .map((n) => fsp.rm(path.join(tmpRoot, n), { recursive: true, force: true }).catch(() => {})));
}

/* ---------- vite dev server ---------- */
export async function startViteServer({ root = ROOT, port, strictPort = true, untilTimeout = 45000, untilInterval = 250 }) {
  const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(viteBin)) throw new Error('vite 未安装（node_modules/vite 缺失）——先 npm install');
  const child = spawn(process.execPath, [viteBin, '--port', String(port), ...(strictPort ? ['--strictPort'] : [])], {
    cwd: root, stdio: 'ignore', windowsHide: true,
  });
  const base = `http://localhost:${port}`;
  try {
    await until(async () => (await fetch(base)).ok, untilTimeout, untilInterval);
  } catch (e) {
    killTree(child);
    throw e;
  }
  return { child, port, base, owned: true };
}

/* ---------- Chrome ---------- */
export async function launchChrome({ chrome, profile, debugPort, extraArgs = [] }) {
  const exe = chrome || await resolveSpawnableBrowser();
  const child = spawn(exe, [
    ...browserArgs(exe),
    '--headless=new',
    '--no-proxy-server',
    `--user-data-dir=${profile}`,
    `--remote-debugging-port=${debugPort}`,
    '--no-first-run',
    '--enable-unsafe-swiftshader',
    ...extraArgs,
    'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  const browser = { child, exe, debugPort, profile, owned: true };
  try {
    await until(async () => {
      const r = await fetch(`http://localhost:${debugPort}/json/version`);
      return r.ok;
    }, 30000, 200);
    return browser;
  } catch (error) {
    await closeOwnedBrowser(browser);
    throw error;
  }
}

export async function closeOwnedBrowser(browser) {
  if (!browser?.owned) return;
  killTree(browser.child);
  await fsp.rm(browser.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 })
    .catch(() => {});
}

/**
 * 连接 CDP 并返回一个页面句柄。
 * mode='page'：在已有 Chrome 里挑一个 page 目标（与改造前各脚本的 /json 查找一致）。
 * mode='tab'：在已有 Chrome 里新建一个标签页（Target.createTarget）——多标签编排用。
 */
export async function openPage({ debugPort, mode = 'page', url = 'about:blank', untilTimeout = 45000, untilInterval = 250 }) {
  let wsUrl;
  let closeTarget = null;
  if (mode === 'tab') {
    const version = await (await fetch(`http://localhost:${debugPort}/json/version`)).json();
    const browserWs = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { browserWs.onopen = resolve; browserWs.onerror = reject; });
    let id = 0;
    const pending = new Map();
    browserWs.onmessage = (event) => {
      const m = JSON.parse(event.data);
      if (!m.id) return;
      const w = pending.get(m.id); pending.delete(m.id);
      m.error ? w?.reject(new Error(JSON.stringify(m.error))) : w?.resolve(m.result);
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const n = ++id; pending.set(n, { resolve, reject });
      browserWs.send(JSON.stringify({ id: n, method, params }));
    });
    const target = await send('Target.createTarget', { url });
    wsUrl = `ws://localhost:${debugPort}/devtools/page/${target.targetId}`;
    // 收尾时把这个标签页真正关掉（多标签编排下不让标签页堆积）。
    // browserWs 必须保留到 closeTarget 执行：在创建目标后立刻关闭会让后续
    // Target.closeTarget 走已断开的 WebSocket，标签页实际不会被关掉。
    closeTarget = async () => {
      try { await send('Target.closeTarget', { targetId: target.targetId }); } catch { /* 忽略 */ }
      try { browserWs.close(); } catch { /* 忽略 */ }
    };
  } else {
    const page = await until(async () => {
      const pages = await (await fetch(`http://localhost:${debugPort}/json`)).json();
      return pages.find((x) => x.type === 'page' && x.url === 'about:blank') || pages.find((x) => x.type === 'page');
    }, untilTimeout, untilInterval);
    wsUrl = page.webSocketDebuggerUrl;
  }
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map();
  const events = [];
  // 页面异常事件单独收集（与改造前各脚本 ws.onmessage 里的 Runtime.exceptionThrown 处理一致）
  const errors = [];
  const harnessErrors = [];
  ws.onmessage = (event) => {
    // CDP 消息解析失败不应让整个审计进程崩掉（事件通道不是断言通道）：
    // 记进 harnessErrors 并继续。
    let m;
    try { m = JSON.parse(event.data); } catch { harnessErrors.push('unparsable CDP message'); return; }
    if (m.id) {
      const w = pending.get(m.id); pending.delete(m.id);
      m.error ? w?.reject(new Error(JSON.stringify(m.error))) : w?.resolve(m.result);
      return;
    }
    events.push(m);
    if (m.method === 'Runtime.exceptionThrown' && m.params) errors.push(m.params.exceptionDetails);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const n = ++id; pending.set(n, { resolve, reject });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result?.value;
  };
  return {
    ws, send, evaluate, events, errors, harnessErrors,
    close: () => {
      try { ws.close(); } catch { /* 忽略 */ }
      if (closeTarget) { try { closeTarget(); } catch { /* 忽略 */ } }
    },
  };
}

/* ---------- 编排上下文（withBrowser） ---------- */
/**
 * 把「服务 + 浏览器 + CDP 页面」装配成一个上下文交给回调。
 * opts:
 *   port           —— vite dev server 端口（未提供外部 server 时在本进程起一个）
 *   server         —— 外部已就绪的 server（{ child, port, base }）→ 不再自己起
 *   browser        —— 外部已启动的 Chrome（{ child, debugPort }）→ 不再自己起，并在其中开新标签
 *   debug          —— Chrome 调试端口（自己起 Chrome 时用）
 *   profile        —— Chrome 用户数据目录（自己起 Chrome 时用）
 *   profilePrefix  —— 清理遗留 profile 的前缀（自己起 Chrome 时用）
 *   extraChromeArgs—— 追加的 Chrome 启动参数
 *   untilTimeout / untilInterval —— until() 的默认值（保持各脚本改造前的口径）
 *   pageMode       —— 'page'（挑已有 page 目标）或 'tab'（新建标签页）
 */
export async function withBrowser(opts, fn) {
  const root = opts.root || ROOT;
  const untilTimeout = opts.untilTimeout ?? 45000;
  const untilInterval = opts.untilInterval ?? 250;
  const server = opts.server || await startViteServer({ root, port: opts.port, untilTimeout, untilInterval });
  let browser = opts.browser || null;
  let ownedBrowser = false;
  let page = null;
  try {
    if (!browser) {
      const chrome = opts.chrome || await resolveSpawnableBrowser();
      const profile = opts.profile || path.join(root, 'node_modules', '.tmp', `${opts.profilePrefix || 'audit-'}${Date.now()}`);
      browser = await launchChrome({ chrome, profile, debugPort: opts.debug, extraArgs: opts.extraChromeArgs });
      ownedBrowser = true;
    }
    page = await openPage({
      debugPort: browser.debugPort,
      mode: opts.pageMode || (ownedBrowser ? 'page' : 'tab'),
      url: opts.pageUrl || 'about:blank',
      untilTimeout,
      untilInterval,
    });
    const ctx = {
      root,
      out: opts.out,
      port: server.port,
      base: server.base || `http://localhost:${server.port}`,
      debug: browser.debugPort,
      chrome: browser.exe,
      profile: browser.profile,
      server: server.child,
      browser: browser.child,
      send: page.send,
      evaluate: page.evaluate,
      events: page.events,
      errors: page.errors,
      pause,
      until: (f, t, i) => until(f, t ?? untilTimeout, i ?? untilInterval),
      close: () => page.close(),
    };
    return await fn(ctx);
  } finally {
    try { page?.close(); } catch { /* 忽略 */ }
    if (!opts.server && server.child) killTree(server.child);
    if (ownedBrowser) await closeOwnedBrowser(browser);
  }
}

/* ---------- 共享静态服务（dist/） ---------- */
/* 多个 autotest 分片必须落在不同 origin（IndexedDB 'mc-saves' / 'mc-chunks' 与
 * localStorage 的种子都是 origin 级隔离），否则并发分片会互相污染存档/缓存。
 * 共享服务 = 一个 node 进程 + N 个监听端口（127.0.0.1:portA/B/C...），
 * 共用同一份 gzip 预压缩缓存 —— 既只起一次进程，又保持 origin 隔离。 */
const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.wasm', 'application/wasm'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.ico', 'image/x-icon'],
  ['.webmanifest', 'application/manifest+json; charset=utf-8'],
]);

function staticHandler(root, gzCache) {
  return async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
    try {
      const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname);
      const relative = path.normalize(pathname).replace(/^([/\\])+/, '') || 'index.html';
      let file = path.resolve(path.join(root, relative));
      if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
      const st = await fsp.stat(file);
      if (st.isDirectory()) file = path.join(file, 'index.html');
      const body = await fsp.readFile(file);
      const headers = {
        'Content-Type': MIME.get(path.extname(file).toLowerCase()) ?? 'application/octet-stream',
        'Cache-Control': 'no-cache',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
      };
      const accept = String(req.headers['accept-encoding'] ?? '');
      if (accept.includes('gzip')) {
        let gz = gzCache.get(file);
        if (gz === undefined) {
          try { gz = zlib.gzipSync(body, { level: 9 }); } catch { gz = null; }
          gzCache.set(file, gz);
        }
        if (gz) {
          headers['Content-Encoding'] = 'gzip';
          headers['Vary'] = 'Accept-Encoding';
          res.writeHead(200, headers);
          res.end(req.method === 'HEAD' ? undefined : gz);
          return;
        }
      }
      res.writeHead(200, headers);
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    }
  };
}

/** 起一个「共享静态服务」进程：node test/browser/_browser_harness.mjs --static --ports 8765,8766 */
export async function startSharedStaticServer({ root = ROOT, ports, tmpDir }) {
  const outFile = path.join(tmpDir || path.join(root, 'node_modules', '.tmp'), `static-server.${process.pid}.json`);
  const child = spawn(process.execPath, [path.join(root, 'test', 'browser', '_browser_harness.mjs'), '--static', '--ports', ports.join(','), '--out', outFile], {
    cwd: root, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  let ready = null;
  try {
    ready = await until(() => {
      try { const d = JSON.parse(fs.readFileSync(outFile, 'utf8')); return Array.isArray(d.ports) && d.ports.length ? d : null; } catch { return null; }
    }, 30000, 100);
  } catch (e) {
    // 就绪超时/读不到产物时子进程仍在跑：定向收掉，避免泄漏静态服务进程。
    killTree(child);
    throw e;
  }
  return { child, ports: ready.ports, outFile, owned: true };
}

/* ---------- 端口独占登记 ---------- */
/* 多进程同时挑端口时，「先探测再起服务」之间有竞态窗口 —— 后起的那个会拿到
 * EADDRINUSE 直接崩掉（改造前 npm run verify 冷缓存下两个 autotest 分片都会挑到
 * 8765，其中一个崩掉，整轮验证失败）。
 * 用「独占登记文件」把挑端口变成原子操作：登记成功的进程独占该端口，
 * 其它进程换下一个端口（登记文件只约束本项目的 runner，不影响外部服务）。 */
export async function claimPort(preferred, root = ROOT) {
  const dir = path.join(root, 'node_modules', '.tmp');
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* 忽略 */ }
  for (let p = preferred; p < preferred + 50; p++) {
    const lock = path.join(dir, `autotest-port-${p}.lock`);
    try {
      fs.writeFileSync(lock, String(process.pid), { flag: 'wx' });
    } catch (e) {
      if (e.code === 'EEXIST') {
        // 持有者崩溃留下的旧登记（>60s）直接回收
        try { if (Date.now() - fs.statSync(lock).mtimeMs > 60000) fs.rmSync(lock, { force: true }); } catch { /* 忽略 */ }
        continue;
      }
      break;
    }
    // 登记成功，再确认端口确实没被别的进程占着
    const free = await new Promise((resolve) => {
      const srv = net.createServer();
      srv.once('error', () => resolve(false));
      srv.listen(p, '127.0.0.1', () => srv.close(() => resolve(true)));
    });
    if (free) return { port: p, lock };
    try { fs.rmSync(lock, { force: true }); } catch { /* 忽略 */ }
  }
  throw new Error(`端口 ${preferred}..${preferred + 49} 全部被占用`);
}

/** 释放端口登记（进程退出/服务收尾时调用）。 */
export function releasePort(claim) {
  if (!claim || !claim.lock) return;
  try { fs.rmSync(claim.lock, { force: true }); } catch { /* 忽略 */ }
}

/* ---------- 生产构建（dist/） ---------- */
/* dist 新鲜度判定：src/public 目录的最大 mtime 与 dist/index.html 比较。
 * 递归全量 stat 每次约 8ms（186 个文件），但每个分片进程各扫一遍；
 * 扫描结果按「最大 mtime + 条目数」缓存到 node_modules/.tmp/，
 * 同一批分片共享（缓存 TTL 2s：足够覆盖一次 verify 里各分片的启动窗口，
 * 又不会让「改了源码后仍判定 dist 新鲜」跨轮次生效）。 */
const DIST_STAMP_FILE = 'dist-freshness.json';
const DIST_STAMP_TTL = 2000;

function scanNewest(root, targets, out) {
  let newest = 0;
  const scan = (p) => {
    let st;
    try { st = fs.statSync(p); } catch { return; }
    if (st.isDirectory()) {
      let entries = [];
      try { entries = fs.readdirSync(p); } catch { return; }
      for (const e of entries) scan(path.join(p, e));
    } else if (st.mtimeMs > newest) newest = st.mtimeMs;
  };
  for (const t of targets) {
    const p = path.join(root, t);
    if (fs.existsSync(p)) scan(p);
  }
  return newest;
}

/** dist/ 是否比源码新（可复用）。缓存 TTL 内直接用缓存结果。 */
export function distFresh(root = ROOT, { force = false } = {}) {
  if (force || process.env.MCC_FORCE_BUILD === '1') return false;
  const distIndex = path.join(root, 'dist', 'index.html');
  const stampFile = path.join(root, 'node_modules', '.tmp', DIST_STAMP_FILE);
  try {
    const cached = JSON.parse(fs.readFileSync(stampFile, 'utf8'));
    if (cached && cached.distAt && Date.now() - cached.at < DIST_STAMP_TTL) {
      return cached.distAt >= cached.newest;
    }
  } catch { /* 无缓存 → 现算 */ }
  let distAt = 0;
  try { distAt = fs.statSync(distIndex).mtimeMs; } catch { return false; }
  const targets = ['src', 'public', 'index.html', 'package.json'];
  let newest = scanNewest(root, targets);
  // 根目录的 vite/tsconfig 配置文件也参与新鲜度判定（与改造前一致）。
  try {
    for (const f of fs.readdirSync(root)) {
      if (/^(vite\.config|tsconfig).*\.(?:js|mjs|ts|json)$/.test(f)) newest = Math.max(newest, scanNewest(root, [f]));
    }
  } catch { /* 忽略 */ }
  try {
    fs.mkdirSync(path.dirname(stampFile), { recursive: true });
    fs.writeFileSync(stampFile, JSON.stringify({ at: Date.now(), distAt, newest }));
  } catch { /* 缓存写失败不影响判定 */ }
  return distAt >= newest;
}

/**
 * 确保 dist/ 是最新的（必要时跑 vite build）。
 * 并发跑时用锁文件串行化构建；拿到锁后重新判定（等锁期间可能已被别的进程建好）。
 */
export function ensureDistBuilt(root = ROOT) {
  if (distFresh(root)) return true;
  const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(viteBin)) return false;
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
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 300000) fs.rmSync(lock, { force: true }); } catch { /* 忽略 */ }
      sleepSync(200);
    }
  }
  try {
    if (distFresh(root, { force: true })) return true;
    const r = spawnSync(process.execPath, [viteBin, 'build'], { cwd: root, stdio: 'ignore', shell: false });
    return r.status === 0;
  } finally {
    if (held) { try { fs.rmSync(lock, { force: true }); } catch { /* 忽略 */ } }
  }
}

/* ---------- CLI：--static 子模式 ---------- */
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const argOf = (name) => { const i = process.argv.indexOf(name); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : ''; };
  if (process.argv.includes('--static')) {
    const distRoot = path.resolve(ROOT, 'dist');
    const ports = argOf('--ports').split(',').map((x) => Number(x)).filter((x) => x > 0);
    const gzCache = new Map();
    const handler = staticHandler(distRoot, gzCache);
    for (const p of ports) {
      const s = http.createServer(handler);
      await new Promise((resolve, reject) => { s.once('error', reject); s.listen(p, '127.0.0.1', resolve); });
    }
    const outFile = argOf('--out');
    if (outFile) {
      fs.mkdirSync(path.dirname(outFile), { recursive: true });
      fs.writeFileSync(outFile, JSON.stringify({ ports }));
    }
    console.log('MCC shared static server: ' + ports.join(','));
  }
}
