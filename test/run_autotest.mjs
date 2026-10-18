// CI-portable autotest runner（替代旧版 test/autotest_full.js 的硬编码路径 + taskkill 方案）
//   node test/run_autotest.mjs [--url BASE] [--no-serve] [--budget MS]
// 行为：
//   1. 发现浏览器：CHROME_PATH 环境变量 → 常见 Chrome/Edge/Chromium 安装路径 → `where chrome msedge` 回退。
//      Edge (msedge.exe) 是 Chromium 内核，同样可用。
//   2. 服务：默认自动拉起 vite dev server（项目内 node_modules，端口 8765 strictPort）；
//      若 8765 已有服务（开发者自开）则直接复用。--no-serve 跳过自启，只打既有服务。
//   3. 以 --headless=new --dump-dom 驱动 ?autotest=1，解析 testlog，退出码 0/1。
// 安全约定：只 kill 自己 spawn 的子进程（绝不 taskkill 全局 chrome.exe）；
//   execFile/spawn 的程序与参数数组全部为字面量或本机探测到的可执行文件路径，外部输入不参与构造命令行。
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const PORT = 8765;

const argv = process.argv.slice(2);
const argOf = (name, def) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : def; };
const BASE = argOf('--url', `http://localhost:${PORT}`);
const NO_SERVE = argv.includes('--no-serve');
const BUDGET = argOf('--budget', '120000');

/* ---------- 浏览器发现 ---------- */
function findBrowserSync() {
  const cands = [];
  if (process.env.CHROME_PATH) cands.push(process.env.CHROME_PATH);
  const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const lf = process.env['LocalAppData'] || path.join(os.homedir(), 'AppData', 'Local');
  for (const base of [pf, pf86, lf]) {
    cands.push(path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    cands.push(path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
    cands.push(path.join(base, 'Chromium', 'Application', 'chrome.exe'));
  }
  for (const c of cands) { try { if (c && fs.existsSync(c)) return c; } catch { /* 忽略 */ } }
  return null;
}
// 同步路径失败后 `where chrome / msedge` 回退（PATH 内）
function findBrowserAsync() {
  return new Promise(resolve => {
    const sync = findBrowserSync();
    if (sync) return resolve(sync);
    const names = ['chrome', 'msedge'];
    let i = 0;
    const next = () => {
      if (i >= names.length) return resolve(null);
      execFile('where', [names[i++]], (err, stdout) => {
        if (!err) {
          const first = String(stdout).split(/\r?\n/).map(s => s.trim()).find(Boolean);
          if (first && fs.existsSync(first)) return resolve(first);
        }
        next();
      });
    };
    next();
  });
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
  const child = spawn(process.execPath, [viteBin, '--port', String(PORT), '--strictPort'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', () => { /* 静默 */ });
  child.stderr.on('data', d => process.stderr.write('[vite] ' + d));
  return child;
}

/* ---------- 主流程 ---------- */
const server = NO_SERVE ? null : startVite();
let browser = null;
let exitCode = 0;
try {
  const deadline = Date.now() + 30000;
  let up = await probe(BASE);
  if (!up && NO_SERVE) throw new Error(`${BASE} 不可达且指定了 --no-serve`);
  while (!up && Date.now() < deadline) { await new Promise(r => setTimeout(r, 400)); up = await probe(BASE); }
  if (!up) throw new Error(`vite dev server 未在 30s 内就绪（${BASE}）`);
  console.log(`[runner] serving: ${BASE}${server ? ' (spawned vite dev)' : ' (already running, reused)'}`);

  browser = await findBrowserAsync();
  if (!browser) {
    throw new Error('未发现 Chrome/Edge/Chromium —— 设置 CHROME_PATH 环境变量后重试');
  }
  console.log(`[runner] browser: ${browser}`);

  const profile = path.join(os.tmpdir(), `mc-autotest-prof-${process.pid}-${Date.now()}`);
  fs.rmSync(profile, { recursive: true, force: true });
  const url = `${BASE}/index.html?autotest=1&rd=6`;
  const out = await new Promise((resolve, reject) => {
    execFile(browser, [
      '--headless=new',
    '--no-proxy-server',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--enable-unsafe-swiftshader',
      `--virtual-time-budget=${BUDGET}`,
      '--dump-dom',
      '--', url,
    ], { encoding: 'utf8', timeout: 300000, maxBuffer: 1e8 }, (err, stdout) => err ? reject(err) : resolve(stdout));
  }).finally(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* 忽略 */ } });

  const requiredTests = new Set([
    'single-click-entry', 'escape-cursor-release', 'overlay-clickable', 'wasm-kernel',
    'spawn-grounded', 'jump', 'walk', 'collision', 'mine-collect', 'place',
    'creative-fly-place', 'daynight-clock', 'lighting', 'lighting-delta', 'mobs',
    'terrain', 'torch', 'underground', 'dig-down', 'spawn-underground', 'deep-dig',
    'roundtrip', 'furnace-smelt', 'fluid-flow', 'mob-save',
  ]);
  const seenTests = new Set();
  let failN = 0, passN = 0, done = false;
  const eIdx = out.indexOf('id="errtrap"');
  if (eIdx >= 0) {
    const msg = out.slice(eIdx, out.indexOf('</div>', eIdx)).replace(/<[^>]+>/g, '').slice(0, 400);
    if (msg.trim()) { console.log('ERROR:', msg); failN++; }
  }
  const i = out.indexOf('testlog');
  const seg = i >= 0 ? out.slice(i, out.indexOf('</div>', i)).replace(/<[^>]+>/g, '') : '';
  if (/\b(?:PAGEERROR|REJECTION):/.test(seg)) {
    console.error('[runner] testlog 包含页面异常或未处理 rejection');
    failN++;
  }
  for (const line of seg.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    if (t === 'TEST:DONE') { done = true; continue; }
    const match = /^TEST:([^:]+):(PASS|FAIL)\b/.exec(t);
    if (match) seenTests.add(match[1]);
    if (/^TEST:.*:FAIL\b/.test(t)) { failN++; console.log('FAIL ' + t); }
    else if (/^TEST:.*:PASS\b/.test(t)) { passN++; console.log('pass ' + t); }
  }
  const missing = [...requiredTests].filter(name => !seenTests.has(name));
  if (missing.length) { console.error('[runner] 缺少必需用例: ' + missing.join(', ')); failN++; }
  console.log(`\n[runner] ${passN} pass, ${failN} fail, TEST:DONE=${done}`);
  if (!done) { console.error('[runner] 测试未跑完（无 TEST:DONE）——可能超时或页面崩溃'); failN++; }
  exitCode = failN === 0 ? 0 : 1;
} catch (e) {
  console.error('[runner] ' + (e && e.message || e));
  exitCode = 1;
} finally {
  if (server) { try { server.kill(); } catch { /* 忽略 */ } }
}
process.exit(exitCode);
