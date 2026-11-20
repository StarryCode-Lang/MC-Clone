// CI-portable autotest runner（替代旧版 test/autotest_full.js 的硬编码路径 + taskkill 方案）
//   node test/run_autotest.mjs [--url BASE] [--no-serve] [--budget MS]
// 行为：
//   1. 发现浏览器：见 test/browser_path.mjs（CHROME_PATH → 系统 Chrome/Edge/Chromium →
//      Playwright 自带 chrome-headless-shell）。受限环境里系统 chrome.exe 可能 EPERM，兜底仍可跑。
//   2. 服务：默认自动拉起 vite dev server（项目内 node_modules，端口 8765 strictPort）；
//      若 8765 已有服务（开发者自开）则直接复用。--no-serve 跳过自启，只打既有服务。
//   3. 以 --headless=new --dump-dom 驱动 ?autotest=1，解析 testlog，退出码 0/1。
// 安全约定：只 kill 自己 spawn 的子进程（绝不 taskkill 全局 chrome.exe）；
//   execFile/spawn 的程序与参数数组全部为字面量或本机探测到的可执行文件路径，外部输入不参与构造命令行。
import { spawn, spawnSync, execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveSpawnableBrowser } from './browser_path.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const PORT = 8765;

const argv = process.argv.slice(2);
const argOf = (name, def) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : def; };
const BASE = argOf('--url', `http://localhost:${PORT}`);
const NO_SERVE = argv.includes('--no-serve');
const BUDGET = argOf('--budget', '120000');
// 服务模式：默认跑「生产构建 dist/」（静态服务），--dev 走 vite dev server。
// 生产模式省掉 dev server 逐模块 TS 转换（实测 ~6s/次），且测的就是玩家拿到的产物。
const USE_DEV = argv.includes('--dev');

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
  const child = spawn(process.execPath, [viteBin, '--port', String(PORT), '--strictPort'], {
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
  const r = spawnSync(process.execPath, [viteBin, 'build'], { cwd: root, stdio: 'ignore', shell: false });
  return r.status === 0;
}
function startStatic() {
  const child = spawn(process.execPath, [path.join(root, 'tools', 'local_server.mjs'), '--port', String(PORT)], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', () => { /* 静默 */ });
  child.stderr.on('data', d => process.stderr.write('[static] ' + d));
  return child;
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

  const profile = path.join(os.tmpdir(), `mc-autotest-prof-${process.pid}-${Date.now()}`);
  fs.rmSync(profile, { recursive: true, force: true });
  // ?diag=1：让页面把逐段耗时诊断写进 testlog（默认关闭，不影响用例与计时口径）
  const url = `${BASE}/index.html?autotest=1&rd=6${process.env.AUTOTEST_DIAG ? '&diag=1' : ''}`;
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
  const tRun = Date.now();
  console.log(`[runner] phases: serve=${tServe - tStart}ms browserFind=${tBrowser - tServe}ms pageRun=${tRun - tBrowser}ms`);

  const requiredTests = new Set([
    'single-click-entry', 'escape-cursor-release', 'overlay-clickable', 'wasm-kernel',
    'spawn-grounded', 'jump', 'walk', 'collision', 'mine-collect', 'place',
    'creative-fly-place', 'daynight-clock', 'lighting', 'lighting-delta', 'mobs',
    'terrain', 'torch', 'underground', 'dig-down', 'spawn-underground', 'deep-dig',
    'roundtrip', 'furnace-smelt', 'fluid-flow', 'mob-save', 'mob-los', 'shear', 'effects', 'fx-pool', 'large-chest', 'mesh-pool',
    'armor', 'breed', 'equipment-replace-100', 'redstone2', 'totem', 'redstoneext',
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
    if (t.startsWith('DIAG ')) { console.log(t); continue; }
    const match = /^TEST:([^:]+):(PASS|FAIL)\b/.exec(t);
    if (match) seenTests.add(match[1]);
    if (/^TEST:.*:FAIL\b/.test(t)) { failN++; console.log('FAIL ' + t); }
    else if (/^TEST:.*:PASS\b/.test(t)) { passN++; console.log('pass ' + t); }
  }
  const missing = [...requiredTests].filter(name => !seenTests.has(name));
  if (missing.length) { console.error('[runner] 缺少必需用例: ' + missing.join(', ')); failN++; }
  // 耗时汇总行（autotest 输出，非用例）——直接打印，便于判断浏览器 autotest 的时间去向
  const timingLine = seg.split(/\r?\n/).find(l => l.startsWith('TIMING:'));
  if (timingLine) console.log(timingLine);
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
