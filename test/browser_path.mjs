// 统一浏览器发现：所有浏览器审计脚本共用，避免每份脚本各写一套路径。
// 顺序：CHROME_PATH 环境变量 → 系统 Chrome → Chromium →
//       Playwright 自带的 chrome-headless-shell → Playwright 的完整 chromium。
// 只用 Chrome 系内核（不再回退 Edge：Edge 的扩展页会污染 CDP 首个 target）。
//
// 为什么要「探测可执行性」：受限环境里系统 chrome.exe 存在但 spawn 会返回
// `spawn UNKNOWN`（EPERM），仅靠 fs.existsSync 判断会挑到一个跑不起来的浏览器。
// 因此提供 resolveSpawnableBrowser()：逐个候选真跑一次 `--dump-dom about:blank`，
// 第一个成功的才返回。同步的 findBrowser() 仍保留给不需要探测的场景。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function exists(p) {
  try { return !!p && fs.existsSync(p); } catch { return false; }
}

/** 列出 Playwright 安装目录下的候选可执行文件（版本号大的优先）。 */
function playwrightCandidates() {
  const local = process.env['LocalAppData'] || path.join(os.homedir(), 'AppData', 'Local');
  const root = path.join(local, 'ms-playwright');
  if (!exists(root)) return [];
  let dirs = [];
  try { dirs = fs.readdirSync(root); } catch { return []; }
  const rank = (name) => {
    const m = /-(\d+)$/.exec(name);
    return m ? Number(m[1]) : 0;
  };
  const pick = (prefix) => dirs
    .filter((d) => d.startsWith(prefix))
    .sort((a, b) => rank(b) - rank(a))
    .map((d) => path.join(root, d));
  const out = [];
  for (const d of pick('chromium_headless_shell-')) {
    out.push(path.join(d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'));
    out.push(path.join(d, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell'));
    out.push(path.join(d, 'chrome-linux', 'headless_shell'));
  }
  for (const d of pick('chromium-')) {
    out.push(path.join(d, 'chrome-win', 'chrome.exe'));
    out.push(path.join(d, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'));
    out.push(path.join(d, 'chrome-linux', 'chrome'));
  }
  return out;
}

/** 所有存在的候选（按偏好顺序），供需要逐个探测的调用方使用。
 *  只收 Chrome 系内核；Edge 已从候选里移除（它的扩展页会干扰 CDP 首个 target）。 */
export function browserCandidates() {
  const out = [];
  const env = process.env.CHROME_PATH;
  if (exists(env)) out.push(env);
  const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const local = process.env['LocalAppData'] || path.join(os.homedir(), 'AppData', 'Local');
  for (const base of [pf, pf86, local]) {
    out.push(path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    out.push(path.join(base, 'Chromium', 'Application', 'chrome.exe'));
  }
  out.push(...playwrightCandidates());
  return [...new Set(out)].filter(exists);
}

/** Chrome 自动更新残留时，chrome.exe 会只留在 Application 根目录、版本子目录里缺 exe，
 *  于是进程按「exe 所在目录」找 icudtl.dat 失败，headless 直接以 -2147483645 退出并报
 *  `Invalid file descriptor to ICU data received`。可用官方开关显式指定 ICU 数据目录。 */
export function browserArgs(exe) {
  try {
    const dir = path.dirname(exe);
    if (exists(path.join(dir, 'icudtl.dat'))) return [];
    let best = '';
    for (const name of fs.readdirSync(dir)) {
      if (!/^\d+\.\d+\.\d+\.\d+$/.test(name)) continue;
      if (exists(path.join(dir, name, 'icudtl.dat')) && name.localeCompare(best, 'en', { numeric: true }) > 0) {
        best = name;
      }
    }
    return best ? [`--icu-data-dir=${path.join(dir, best)}`] : [];
  } catch { return []; }
}

/** 返回第一个真实存在的浏览器可执行文件；找不到时返回 null。 */
export function findBrowser() {
  const list = browserCandidates();
  return list.length ? list[0] : null;
}

/** 同 findBrowser，但找不到时抛错。 */
export function requireBrowser() {
  const b = findBrowser();
  if (!b) throw new Error('未发现 Chrome/Edge/Chromium —— 设置 CHROME_PATH 环境变量后重试');
  return b;
}

/** 真跑一次 `--dump-dom about:blank`，确认该可执行文件能被子进程启动。 */
function probe(exe, timeout = 12000) {
  return new Promise((resolve) => {
    const profile = path.join(os.tmpdir(), `mc-probe-${process.pid}-${Math.random().toString(36).slice(2)}`);
    let done = false;
    let child;
    let timer;
    const finish = (ok) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      try { child?.kill(); } catch { /* 忽略 */ }
      try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* 忽略 */ }
      resolve(ok);
    };
    try {
      child = spawn(exe, [
        ...browserArgs(exe),
        '--headless=new', '--no-proxy-server', `--user-data-dir=${profile}`,
        '--no-first-run', '--disable-gpu', '--dump-dom', 'about:blank',
      ], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    } catch { return finish(false); }
    let out = '';
    child.stdout?.on('data', (d) => { out += d; });
    child.on('error', () => finish(false));
    child.on('exit', (code) => finish(code === 0 && /<html/i.test(out)));
    timer = setTimeout(() => finish(false), timeout);
  });
}

let cached = null;
/** 探测并返回第一个真正可启动的浏览器（结果进程内缓存 + 7 天磁盘缓存）。
 *  磁盘缓存避免每次 verify 都真跑一次 `--dump-dom about:blank` 探测（实测 ~0.5-1s）。
 *  缓存只按 cwd 隔离；可执行文件消失/过期会重新探测。 */
export async function resolveSpawnableBrowser() {
  if (cached) return cached;
  const cacheFile = path.join(os.tmpdir(), `mc-browser-path-${projectKey()}.json`);
  try {
    const c = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    if (c && c.exe && Date.now() - c.at < 7 * 24 * 60 * 60 * 1000 && exists(c.exe)) {
      cached = c.exe;
      return cached;
    }
  } catch { /* 无缓存 */ }
  const list = browserCandidates();
  for (const exe of list) {
    if (await probe(exe)) {
      cached = exe;
      try { fs.writeFileSync(cacheFile, JSON.stringify({ exe, at: Date.now() })); } catch { /* 忽略 */ }
      return exe;
    }
  }
  throw new Error(`没有可启动的浏览器（候选 ${list.length} 个均失败）—— 用 CHROME_PATH 指定后重试`);
}

function projectKey() {
  let h = 5381;
  const s = process.cwd();
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(16);
}
