// 统一浏览器发现：所有浏览器审计脚本共用，避免每份脚本各写一套路径。
// 顺序：CHROME_PATH 环境变量 → 系统 Chrome → Chromium →
//       Playwright 自带的 chrome-headless-shell → Playwright 的完整 chromium。
// 只用 Chrome 系内核（不再回退 Edge：Edge 的扩展页会污染 CDP 首个 target）。
//
// 为什么要「探测可执行性」：受限环境里系统 chrome.exe 存在但 spawn 会返回
// `spawn UNKNOWN`（EPERM），仅靠 fs.existsSync 判断会挑到一个跑不起来的浏览器。
// 因此提供 resolveSpawnableBrowser()：逐个候选真跑一次 `--dump-dom about:blank`，
// 第一个成功的才返回。同步的 findBrowser() 仍保留给不需要探测的场景。
//
// 探测分类（probeCandidate 返回 verdict）：
//   ok             —— 退出码 0 且 DOM 含 <html>，可被子进程启动；
//   missing-exe    —— 路径下没有可执行文件（安装目录名/版本号未命中）；
//   spawn-eperm    —— spawn 抛 EPERM/EACCES（受限环境常见）；
//   spawn-error    —— 其它 spawn 错误（ENOENT 归 missing-exe）；
//   icu-data       —— ICU 数据目录缺失（Invalid file descriptor to ICU data / -2147483645）；
//   crashpad       —— 崩溃报告器 / Crashpad 相关失败；
//   nonzero-exit   —— 非零退出且未匹配以上类别；
//   timeout        —— 超过探测超时仍未退出。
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
    out.push(path.join(d, 'chrome-headless-shell-win32', 'chrome-headless-shell.exe'));
    out.push(path.join(d, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell'));
    out.push(path.join(d, 'chrome-linux', 'headless_shell'));
  }
  for (const d of pick('chromium-')) {
    // Windows 1234 构建实际目录是 chrome-win64；保留 chrome-win 以兼容旧版本安装。
    out.push(path.join(d, 'chrome-win64', 'chrome.exe'));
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
  if (env) out.push(env); // 环境变量候选即使不存在也保留，便于探测归类为 missing-exe
  const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const local = process.env['LocalAppData'] || path.join(os.homedir(), 'AppData', 'Local');
  for (const base of [pf, pf86, local]) {
    out.push(path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    out.push(path.join(base, 'Chromium', 'Application', 'chrome.exe'));
  }
  out.push(...playwrightCandidates());
  return [...new Set(out)];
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
  const list = browserCandidates().filter(exists);
  return list.length ? list[0] : null;
}

/** 同 findBrowser，但找不到时抛错。 */
export function requireBrowser() {
  const b = findBrowser();
  if (!b) throw new Error('未发现 Chrome/Edge/Chromium —— 设置 CHROME_PATH 环境变量后重试');
  return b;
}

const TAIL = 400;
function tail(s, n = TAIL) {
  const t = String(s || '').trim();
  return t.length > n ? t.slice(-n) : t;
}

/** 真跑一次 `--dump-dom about:blank`，返回结构化探测记录（不抛错）。 */
export async function probeCandidate(exe, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? 12000;
  const rec = {
    exe,
    exists: exists(exe),
    args: [],
    exitCode: null,
    timedOut: false,
    durationMs: 0,
    ok: false,
    verdict: 'missing-exe',
    reason: '',
    stdoutTail: '',
    stderrTail: '',
    spawnError: null,
  };
  if (!rec.exists) {
    rec.reason = '可执行文件不存在（路径未命中实际安装目录名/版本号）';
    return rec;
  }
  rec.args = [...browserArgs(exe), '--headless=new', '--no-proxy-server', '--user-data-dir=<probe-profile>',
    '--no-first-run', '--disable-gpu', '--dump-dom', 'about:blank'];

  const profile = path.join(os.tmpdir(), `mc-probe-${process.pid}-${Math.random().toString(36).slice(2)}`);
  const realArgs = [...browserArgs(exe), '--headless=new', '--no-proxy-server', `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-gpu', '--dump-dom', 'about:blank'];
  const t0 = Date.now();
  return new Promise((resolve) => {
    let done = false;
    let child = null;
    let timer;
    let stdout = '';
    let stderr = '';
    const finalize = () => {
      if (rec.verdict === 'ok' || rec.verdict.startsWith('spawn-')) return;
      if (rec.timedOut) { rec.verdict = 'timeout'; rec.reason = `超过 ${timeoutMs}ms 未退出`; }
      else if (rec.exitCode !== 0) { rec.verdict = 'nonzero-exit'; rec.reason = `非零退出码 ${rec.exitCode}`; }
    };
    const finish = () => {
      if (done) return;
      done = true;
      rec.durationMs = Date.now() - t0;
      clearTimeout(timer);
      try { child?.kill(); } catch { /* 忽略 */ }
      try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* 忽略 */ }
      finalize();
      resolve(rec);
    };
    const classifyExit = (code) => {
      const text = `${stdout}\n${stderr}`;
      if (rec.timedOut) { rec.verdict = 'timeout'; rec.reason = `超过 ${timeoutMs}ms 未退出`; return; }
      if (/Invalid file descriptor to ICU data|icudtl\.dat|ICU data/i.test(text) || code === -2147483645) {
        rec.verdict = 'icu-data'; rec.reason = 'ICU 数据目录缺失，进程在初始化 ICU 时退出'; return;
      }
      if (/crashpad/i.test(text)) {
        rec.verdict = 'crashpad'; rec.reason = '崩溃报告器（Crashpad）相关失败'; return;
      }
      if (code === 0 && /<html/i.test(stdout)) {
        rec.verdict = 'ok'; rec.ok = true; rec.reason = '退出码 0 且成功输出 about:blank DOM'; return;
      }
      rec.verdict = 'nonzero-exit';
      rec.reason = code === 0 ? '退出码 0 但未输出 DOM' : `非零退出码 ${code}`;
    };
    try {
      child = spawn(exe, realArgs, {
        stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
      });
    } catch (e) {
      rec.spawnError = `${e.code || e.name}: ${e.message}`;
      if (e.code === 'EPERM' || e.code === 'EACCES') rec.verdict = 'spawn-eperm';
      else if (e.code === 'ENOENT') rec.verdict = 'missing-exe';
      else rec.verdict = 'spawn-error';
      rec.reason = `spawn 阶段失败：${rec.spawnError}`;
      finish();
      return;
    }
    child.stdout?.on('data', (d) => { stdout += d; });
    child.stderr?.on('data', (d) => { stderr += d; });
    child.on('error', (e) => {
      rec.spawnError = `${e.code || e.name}: ${e.message}`;
      if (e.code === 'EPERM' || e.code === 'EACCES') rec.verdict = 'spawn-eperm';
      else if (e.code === 'ENOENT') rec.verdict = 'missing-exe';
      else rec.verdict = 'spawn-error';
      rec.reason = `子进程错误：${rec.spawnError}`;
      finish();
    });
    child.on('exit', (code) => {
      rec.exitCode = code;
      classifyExit(code);
      rec.stdoutTail = tail(stdout);
      rec.stderrTail = tail(stderr);
      finish();
    });
    timer = setTimeout(() => { rec.timedOut = true; finish(); }, timeoutMs);
  });
}

/** 逐个探测全部候选，返回结构化记录数组；可选写人读日志与 JSON 原始记录。
 *  opts.logPath  人读日志路径；opts.jsonPath 原始记录 JSON 路径。 */
export async function probeAllBrowsers(opts = {}) {
  const records = [];
  for (const exe of browserCandidates()) {
    records.push(await probeCandidate(exe, { timeoutMs: opts.timeoutMs }));
  }
  if (opts.logPath || opts.jsonPath) {
    const stamp = new Date().toISOString();
    if (opts.jsonPath) {
      fs.mkdirSync(path.dirname(opts.jsonPath), { recursive: true });
      fs.writeFileSync(opts.jsonPath, JSON.stringify({ at: stamp, records }, null, 2));
    }
    if (opts.logPath) {
      fs.mkdirSync(path.dirname(opts.logPath), { recursive: true });
      const lines = [`# 浏览器候选探测日志 ${stamp}`, ''];
      for (const r of records) {
        lines.push(`[${r.verdict}] ${r.exe}`);
        lines.push(`    存在=${r.exists} 退出码=${r.exitCode} 超时=${r.timedOut} 耗时=${r.durationMs}ms`);
        lines.push(`    参数: ${r.args.join(' ')}`);
        lines.push(`    判定: ${r.reason}`);
        if (r.stderrTail) lines.push(`    stderr: ${r.stderrTail.replace(/\n/g, ' / ')}`);
      }
      fs.writeFileSync(opts.logPath, lines.join('\n') + '\n', 'utf8');
    }
  }
  return records;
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
  const records = await probeAllBrowsers();
  const first = records.find((r) => r.ok);
  if (!first) {
    const summary = records.map((r) => `${path.basename(r.exe)}=${r.verdict}`).join(', ');
    throw new Error(`没有可启动的浏览器（候选 ${records.length} 个均失败：${summary}）—— 用 CHROME_PATH 指定后重试`);
  }
  cached = first.exe;
  try { fs.writeFileSync(cacheFile, JSON.stringify({ exe: cached, at: Date.now() })); } catch { /* 忽略 */ }
  return cached;
}

function projectKey() {
  let h = 5381;
  const s = process.cwd();
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(16);
}
