#!/usr/bin/env node
// MCC 离线采集编排器（替换上一轮临时写在会话里的脚本）。
//
// 为什么重写：2026-12-05 的首次离线采集把「空退出码」记成失败——steps.csv 里 11 步全部
// failed、exitCode 为空、reason 只有 "exit "，实际日志显示 build/verify-node/wasm/census
// 都成功了。于是编排判浏览器前置失败，后面 24 格矩阵、长跑、堆快照、A/B 全部没跑。
// 本工具的第一条硬规则：**进程退出码 0 才是成功**；只有 timedOut 才算 TIMEOUT；
// exit=null 且无信号无 spawn 错误属于「未知」，单独记 UNKNOWN，绝不与失败混为一谈。
//
// 用法：
//   node tools/offline_run.mjs plan                 # 只打印计划（命令/预计耗时/磁盘/依赖/判据/产物/恢复方式）
//   node tools/offline_run.mjs run --hours=8        # 正式采集
//   node tools/offline_run.mjs run --resume         # 续跑最近一次（默认行为就是续跑）
//   node tools/offline_run.mjs status               # 看最近一次的步骤状态
//   node tools/offline_run.mjs self-test            # 四条路径自测（成功/非零/超时/续跑复用+失效）
//
// 状态语义（与 assertions 分开）：
//   PASS     退出码 0 且产物校验通过
//   FAIL     退出码非 0，或退出码 0 但产物校验不通过（断言失败/产物缺失）
//   TIMEOUT  到达本步超时被收掉（进程树一起收）
//   BLOCKED  前置条件不成立（例如浏览器预检失败、磁盘不足），依赖它的步骤一并 BLOCKED
//   NOT_RUN  时间预算不足或收到中断，压根没启动
//   REUSED   上一次运行已完成且身份（HEAD/源码/脚本/参数/产物）完全一致
//   UNKNOWN  退出码为空且非超时非信号（例如子进程被外部杀掉）——单列，不吞
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const cmd = argv[0] || 'plan';
const flag = (n, d) => {
  const i = argv.indexOf(n);
  if (i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--')) return argv[i + 1];
  const pre = n + '=';
  const hit = argv.find((a) => a.startsWith(pre));
  return hit ? hit.slice(pre.length) : d;   // 同时支持 --hours 8 与 --hours=8
};
const has = (n) => argv.includes(n) || argv.some((a) => a.startsWith(n + '='));
const hours = Number(flag('--hours', '8'));
const RUNS = path.join(root, 'test', 'artifacts', 'offline-runs');

const git = (...a) => { try { return execGit(a); } catch { return ''; } };
function execGit(a) { return spawnSync('git', a, { cwd: root, encoding: 'utf8', windowsHide: true }).stdout.trim(); }

function sha256File(p) { try { return createHash('sha256').update(fs.readFileSync(p)).digest('hex'); } catch { return 'missing'; } }
function headSha() { return git('rev-parse', 'HEAD'); }
function lockHash() { return sha256File(path.join(root, 'package-lock.json')); }

/* ---- 源码快照：与契约缓存同口径（src 全量内容哈希，含 wasm） ---- */
let srcCache = null;
function srcSnapshot() {
  if (srcCache) return srcCache;
  const files = [];
  const walk = (d) => {
    let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : files.push(p); }
  };
  walk(path.join(root, 'src'));
  files.sort();
  const h = createHash('sha1');
  for (const f of files) { h.update(path.relative(root, f)); try { h.update(fs.readFileSync(f)); } catch { /* 忽略 */ } }
  srcCache = h.digest('hex');
  return srcCache;
}

/* ---------- 步骤注册表 ----------
 * outputs：产物路径（相对仓库根）；判据 = 存在、非空、能解析（json 时）
 * marker：日志里必须出现的成功标记（进程退出 0 之外的第二重校验，防「跑完但什么都没做」）
 * est：预计分钟；timeout：硬超时分钟；need：前置能力
 */
const STEPS = [
  {
    name: 'build', est: 1, timeout: 10, need: [],
    cmd: process.execPath, args: ['node_modules/vite/bin/vite.js', 'build'],
    outputs: ['dist/index.html'], marker: 'built in',
    note: '生产构建；产物是后续浏览器步骤的唯一来源',
  },
  {
    name: 'verify-node', est: 2, timeout: 25, need: [],
    cmd: process.execPath, args: ['test/verify.mjs', '--node-only'],
    marker: 'VERIFY PASS', logMarkerOut: 'VERIFY PASS',
    note: 'typecheck + 79 契约 + 结构奇偶 + 纯 Node 工具（115 项）',
  },
  {
    name: 'browser-preflight', est: 1, timeout: 5, need: [],
    cmd: process.execPath, args: ['-e', "import('./test/browser_path.mjs').then(async m=>{const p=await m.resolveSpawnableBrowser();console.log('BROWSER:'+p)})"],
    marker: 'BROWSER:', markerIsPrefix: true,
    note: '浏览器可启动判定；失败则所有浏览器步骤 BLOCKED（上一轮就死在这里）',
  },
  {
    name: 'verify-browser', est: 4, timeout: 40, need: ['browser'],
    cmd: process.execPath, args: ['test/verify.mjs', '--browser-only'],
    marker: 'VERIFY PASS', needOutput: 'browserFull',
    note: '浏览器 autotest 全量（104 用例并集）+ 真实 IndexedDB 存档兼容',
  },
  {
    name: 'idb-save-compat', est: 4, timeout: 40, need: ['browser'],
    cmd: process.execPath, args: ['tools/save_compat_test.mjs'],
    marker: 'SAVE COMPAT ALL PASS', needOutput: 'idb',
    note: '真实 IndexedDB：旧档迁移、家族/版本校验、备份轮转、清档',
  },
  {
    name: 'render-resources', est: 5, timeout: 30, need: ['browser', 'gpu'],
    cmd: process.execPath, args: ['test/c_render_evidence.mjs'],
    marker: '[C] evidence done', needOutput: 'gpu',
    note: '渲染资源取证（纹理/几何计数）——只有它会碰 GPU 计数器',
  },
  {
    name: 'matrix', est: 78, timeout: 110, need: ['browser', 'gpu'],
    cmd: process.execPath, args: ['tools/perf_matrix_run.mjs', '--rounds=3'],
    marker: '[matrix] 本轮结束', needOutput: 'gpu',
    note: '24 格 × 3 轮；2560×1440 CDP 仿真，非原生面板；缺格/失败由矩阵运行器非零退出',
  },
  {
    // 接线证明步骤：只证明 --query 旋钮真的落到页面 URL（PAGE_URL 行可核），
    // 不是性能结论；位移速度/外圈追平等正式口径属于离线独占窗口的正式 A/B 采集。
    name: 'ab-mn', est: 12, timeout: 25, need: ['browser', 'gpu'],
    cmd: process.execPath, args: ['tools/perf_visual_quality.mjs', '--world', 'natural', '--gamemode', 'creative', '--qualities', '0',
      '--modes', 'fly', '--query', 'mn=1', '--ms', '30000', '--warm-ms', '12000', '--width', '2560', '--height', '1440',
      '--port', '8781', '--debug-port', '9441',
      '--out', 'test/artifacts/round-2026-12-06/A/ab-mn1'],
    outputs: ['test/artifacts/round-2026-12-06/A/ab-mn1/result.json'],
    marker: 'PERF_RESULT', pageUrlQuery: 'mn=1', needOutput: 'gpu',
    note: 'mn=1 单变量接线证明（非性能结论）；产物独立目录 ab-mn1，不与 apply/矩阵/证据互覆',
  },
  {
    name: 'ab-apply', est: 12, timeout: 25, need: ['browser', 'gpu'],
    cmd: process.execPath, args: ['tools/perf_visual_quality.mjs', '--world', 'natural', '--gamemode', 'creative', '--qualities', '0',
      '--modes', 'fly', '--query', 'apply=1', '--ms', '30000', '--warm-ms', '12000', '--width', '2560', '--height', '1440',
      '--port', '8782', '--debug-port', '9442',
      '--out', 'test/artifacts/round-2026-12-06/A/ab-apply1'],
    outputs: ['test/artifacts/round-2026-12-06/A/ab-apply1/result.json'],
    marker: 'PERF_RESULT', pageUrlQuery: 'apply=1', needOutput: 'gpu',
    note: 'apply=1 单变量接线证明（非性能结论）；产物独立目录 ab-apply1，不与 mn/矩阵/证据互覆',
  },
  {
    name: 'long-20m', est: 22, timeout: 32, need: ['browser', 'gpu'],
    cmd: process.execPath, args: ['tools/long_exploration_probe.mjs', '--minutes=20'],
    marker: 'LONG', needOutput: 'gpu',
    note: '20 分钟双路线长跑；堆趋平断言是该步的硬判据',
  },
  {
    name: 'heap-snapshot', est: 25, timeout: 40, need: ['browser', 'gpu'],
    cmd: process.execPath, args: ['tools/heap_growth_probe.mjs', '--minutes', '20', '--out', 'test/artifacts/perf/heap'],
    marker: 'HEAP', needOutput: 'gpu',
    note: '堆快照 a/b + 差分；需要 ≥8 GiB 空闲磁盘',
  },
  {
    name: 'wonder-census', est: 2, timeout: 15, need: [],
    cmd: process.execPath, args: ['tools/wonder_site_census.mjs'],
    outputs: ['test/artifacts/wonder-site-census.json'], marker: 'wrote',
    note: '四档半径站点普查（纯 CPU）',
  },
  {
    name: 'structure-audit', est: 3, timeout: 20, need: [],
    cmd: process.execPath, args: ['tools/structure_instance_audit.mjs', '--world', 'natural', '--seed', '1337',
      '--out', 'test/artifacts/structures-audit/instance-natural-1337.json'],
    marker: 'audit', outputs: ['test/artifacts/structures-audit/instance-natural-1337.json'],
    note: '结构实例审计（纯 CPU）；奇观族另跑 --world fantasy',
  },
];

/* ---------- 运行目录与日志 ---------- */
function newRunDir() {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');
  const dir = path.join(RUNS, `${stamp}-${headSha().slice(0, 7)}-${process.pid}`);
  for (const d of ['logs', 'data']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  fs.writeFileSync(path.join(RUNS, 'latest.txt'), dir);
  return dir;
}
function readLatestRun() {
  try {
    const p = fs.readFileSync(path.join(RUNS, 'latest.txt'), 'utf8').replace(/^\uFEFF/, '').trim();
    return fs.existsSync(p) ? p : null;
  } catch { return null; }
}

/* 定向结束自己 spawn 的进程树（Windows taskkill /T /F 连子进程一起收）。 */
function killTree(child) {
  if (!child) return;
  if (process.platform === 'win32') {
    try { spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 10000 }); } catch { /* 忽略 */ }
  }
  try { child.kill(); } catch { /* 忽略 */ }
}

/* PAGE_URL 判据：日志必须有 PAGE_URL 行，且该行 href 真的带本步要求的查询旋钮。
 * 纯函数，便于 self-test 直接钉断言。返回 '' 成立，否则给失败原因。 */
function checkPageUrlQuery(step, text) {
  if (!step.pageUrlQuery) return '';
  const lines = String(text || '').split(/\r?\n/).filter((l) => l.includes('PAGE_URL'));
  if (!lines.length) return '日志缺少 PAGE_URL 行';
  if (!lines.some((l) => l.includes(step.pageUrlQuery))) return `PAGE_URL 行未含 ${step.pageUrlQuery}`;
  return '';
}

/* ---------- 单步执行 ---------- */
function runStep(step, opts = {}) {
  const { cwd = root, env = process.env, timeoutMs, runDir, logBase, childHolder } = opts;
  const started = Date.now();
  const outPath = logBase + '.out.log';
  const errPath = logBase + '.err.log';
  const out = fs.openSync(outPath, 'w');
  const err = fs.openSync(errPath, 'w');
  let child;
  try {
    child = spawn(step.cmd, step.args, { cwd, env, stdio: ['ignore', out, err], windowsHide: true });
    if (childHolder) childHolder.child = child;
  } finally { fs.closeSync(out); fs.closeSync(err); }

  return new Promise((resolve) => {
    let timedOut = false;
    let spawnErr = null;
    const kill = () => killTree(child);
    const timer = setTimeout(() => { timedOut = true; kill(); }, timeoutMs);
    child.once('error', (e) => { spawnErr = e; });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      if (childHolder) childHolder.child = null;
      const elapsedMs = Date.now() - started;
      const text = readLog(outPath) + readLog(errPath);
      // 判据一：退出码。timedOut → TIMEOUT；spawn 失败 → FAIL；code===0 → 继续查产物；
      // code 非 0 → FAIL；code 为空但没有超时/信号/错误 → UNKNOWN（**不再冒充失败**）。
      let status;
      let reason;
      if (timedOut) { status = 'TIMEOUT'; reason = `超过 ${Math.round(timeoutMs / 1000)}s 未结束`; }
      else if (spawnErr) { status = 'FAIL'; reason = 'spawn: ' + spawnErr.message; }
      else if (code === 0) { status = 'PASS'; reason = ''; }
      else if (typeof code === 'number') { status = 'FAIL'; reason = `exit ${code}`; }
      else { status = 'UNKNOWN'; reason = `exit 为空（signal=${signal || 'none'}）`; }

      // 判据二：产物 / 日志标记 / PAGE_URL（仅当进程自身成功时才要求，避免把断言失败吞成通过）。
      if (status === 'PASS') {
        const bad = checkOutputs(step);
        if (bad) { status = 'FAIL'; reason = bad; }
        else if (step.marker && !text.includes(step.marker)) { status = 'FAIL'; reason = `日志缺少标记 ${step.marker}`; }
        else {
          const urlBad = checkPageUrlQuery(step, text);
          if (urlBad) { status = 'FAIL'; reason = urlBad; }
        }
      }
      resolve({ status, code: typeof code === 'number' ? code : null, signal: signal || null, timedOut, elapsedMs, reason, outPath, errPath });
    });
  });
}
function readLog(p) { try { const s = fs.readFileSync(p, 'utf8'); return s.length > 65536 ? s.slice(-65536) : s; } catch { return ''; } }
function checkOutputs(step) {
  for (const rel of step.outputs || []) {
    const p = path.join(root, rel);
    let st; try { st = fs.statSync(p); } catch { return `产物缺失 ${rel}`; }
    if (!st.size) return `产物为空 ${rel}`;
    if (rel.endsWith('.json')) {
      try { JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return `产物 JSON 不可解析 ${rel}`; }
    }
  }
  return '';
}

/* ---------- 身份指纹：HEAD + 源码 + 依赖锁 + 脚本内容 + 参数 + 产物清单 + 编排器自身 ---------- */
function stepFingerprint(step) {
  const h = createHash('sha1');
  h.update(headSha()); h.update(srcSnapshot()); h.update(lockHash());
  h.update(step.name); h.update(step.cmd); h.update(JSON.stringify(step.args));
  h.update(JSON.stringify(step.outputs || []));
  // 脚本自身内容参与指纹：脚本改了口径就不能复用上轮结果
  const scriptArg = step.args.find((a) => /\.(mjs|js|ts)$/.test(a));
  if (scriptArg) h.update(sha256File(path.join(root, scriptArg)));
  // 编排器判据口径变了，旧 PASS 也不得复用
  h.update(sha256File(fileURLToPath(import.meta.url)));
  return h.digest('hex').slice(0, 16);
}

/* 复用判定：仅当上轮 PASS、身份指纹一致、产物仍完好才复用；FAIL/UNKNOWN/BLOCKED/NOT_RUN 一律不复用。 */
function isReusable(step, prior, fp) {
  return !!(prior && prior.status === 'PASS' && prior.fingerprint === fp && !checkOutputs(step));
}
function readJournal(dir) {
  const p = path.join(dir, 'steps.jsonl');
  const map = new Map();
  try {
    for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
      if (!line.trim()) continue;
      const e = JSON.parse(line);
      if (e.name) map.set(e.name, e); // 后写覆盖先写
    }
  } catch { /* 无日志 */ }
  return map;
}
function appendJournal(dir, entry) { fs.appendFileSync(path.join(dir, 'steps.jsonl'), JSON.stringify(entry) + '\n'); }

/* ---------- plan ---------- */
function printPlan() {
  const rows = STEPS.map((s) => ({ step: s.name, 预计分钟: s.est, 超时分钟: s.timeout, 依赖: s.need.join('+') || '-', 命令: [s.cmd === process.execPath ? 'node' : s.cmd, ...s.args].join(' '), 产物: (s.outputs || []).join(',') || '(日志标记)', 判据: s.marker || 'exit 0', 说明: s.note }));
  console.log(JSON.stringify({ head: headSha(), srcSnapshot: srcSnapshot().slice(0, 12), budgetHours: hours, totalEstMinutes: STEPS.reduce((a, s) => a + s.est, 0), steps: rows }, null, 2));
}

/* ---------- run ---------- */
async function main() {
  let runDir = has('--resume') ? (flag('--resume', '') || readLatestRun()) : newRunDir();
  if (!runDir) runDir = newRunDir();
  fs.mkdirSync(path.join(runDir, 'logs'), { recursive: true });
  const journal = readJournal(runDir);
  const deadline = Date.now() + hours * 3600000;
  const results = [];
  let interrupted = false;
  const childHolder = { child: null };
  const onSig = () => {
    interrupted = true;
    // 中断立即收掉在途子进程树；未启动的步骤记 NOT_RUN，已落盘日志/部分 JSONL 保留。
    killTree(childHolder.child);
  };
  process.on('SIGINT', onSig);
  process.on('SIGTERM', onSig);

  const base = { head: headSha(), srcSnapshot: srcSnapshot(), lock: lockHash(), node: process.version, startedAt: new Date().toISOString(), hours, deadline: new Date(deadline).toISOString() };
  fs.writeFileSync(path.join(runDir, 'run.json'), JSON.stringify({ ...base, steps: STEPS.map((s) => ({ name: s.name, est: s.est, timeout: s.timeout, need: s.need, args: s.args })) }, null, 2));

  const caps = { browser: null };
  const statusOf = new Map();

  for (const step of STEPS) {
    const fp = stepFingerprint(step);
    const prior = journal.get(step.name);
    const reused = isReusable(step, prior, fp);
    if (reused) {
      statusOf.set(step.name, 'REUSED');
      results.push({ name: step.name, status: 'REUSED', elapsedMs: 0, reason: '', fingerprint: fp, log: prior.log || '' });
      appendJournal(runDir, { name: step.name, status: 'REUSED', at: new Date().toISOString(), fingerprint: fp, head: base.head });
      console.log(`${step.name}: REUSED`);
      continue;
    }
    // 前置能力
    let blocked = '';
    for (const need of step.need) {
      if (need === 'browser' && caps.browser === false) blocked = '浏览器不可用';
      if (need === 'gpu' && process.env.MCC_NO_GPU === '1') blocked = 'MCC_NO_GPU=1（本轮不占 GPU）';
      const dep = statusOf.get(need);
      if (dep && dep !== 'PASS' && dep !== 'REUSED') blocked = `依赖 ${need}=${dep}`;
    }
    if (blocked) {
      statusOf.set(step.name, 'BLOCKED');
      results.push({ name: step.name, status: 'BLOCKED', elapsedMs: 0, reason: blocked, fingerprint: fp });
      appendJournal(runDir, { name: step.name, status: 'BLOCKED', at: new Date().toISOString(), fingerprint: fp, reason: blocked, head: base.head });
      console.log(`${step.name}: BLOCKED (${blocked})`);
      continue;
    }
    // 预算：装不下的步骤直接 NOT_RUN，不要用「剩一点也先起」把长跑切成半截
    // （上一版按 ≥1min 起跑，结果 3min 预算把 78min 的矩阵拉起来了）。
    const remainingMin = (deadline - Date.now()) / 60000;
    if (interrupted || remainingMin < step.est) {
      const why = interrupted ? '收到中断信号' : `预算不足：需 ${step.est}min，剩 ${remainingMin.toFixed(1)}min`;
      statusOf.set(step.name, 'NOT_RUN');
      results.push({ name: step.name, status: 'NOT_RUN', elapsedMs: 0, reason: why, fingerprint: fp });
      appendJournal(runDir, { name: step.name, status: 'NOT_RUN', at: new Date().toISOString(), fingerprint: fp, reason: why, head: base.head });
      console.log(`${step.name}: NOT_RUN (${why})`);
      continue;
    }
    // 硬超时同时受剩余预算约束：预算耗尽时整步记 TIMEOUT 并保留已落盘日志
    const timeoutMs = Math.min(step.timeout, Math.max(1, Math.floor(remainingMin))) * 60000;

    const logBase = path.join(runDir, 'logs', `${String(results.length + 1).padStart(2, '0')}-${step.name}`);
    console.log(`Running ${step.name} ...`);
    const r = await runStep(step, { timeoutMs, runDir, logBase, childHolder });
    statusOf.set(step.name, r.status);
    if (step.name === 'browser-preflight') caps.browser = r.status === 'PASS';
    results.push({ name: step.name, status: r.status, elapsedMs: r.elapsedMs, code: r.code, reason: r.reason, fingerprint: fp, log: logBase });
    appendJournal(runDir, { name: step.name, status: r.status, at: new Date().toISOString(), fingerprint: fp, head: base.head, elapsedMs: r.elapsedMs, code: r.code, reason: r.reason, log: logBase });
    console.log(`${step.name}: ${r.status}${r.reason ? ' — ' + r.reason : ''} (${(r.elapsedMs / 1000).toFixed(1)}s)`);
  }

  writeSummary(runDir, results, base);
  const hardFail = results.filter((r) => r.status === 'FAIL' || r.status === 'TIMEOUT' || r.status === 'UNKNOWN');
  console.log(`\n证据目录：${runDir}`);
  console.log(`汇总：PASS ${results.filter((r) => r.status === 'PASS').length} / REUSED ${results.filter((r) => r.status === 'REUSED').length} / FAIL ${results.filter((r) => r.status === 'FAIL').length} / TIMEOUT ${results.filter((r) => r.status === 'TIMEOUT').length} / BLOCKED ${results.filter((r) => r.status === 'BLOCKED').length} / NOT_RUN ${results.filter((r) => r.status === 'NOT_RUN').length} / UNKNOWN ${results.filter((r) => r.status === 'UNKNOWN').length}`);
  process.exit(hardFail.length ? 1 : 0);
}

function writeSummary(runDir, results, base) {
  const csv = ['"name","status","exitCode","wallSeconds","reason","fingerprint"']
    .concat(results.map((r) => `"${r.name}","${r.status}",${r.code ?? ''},${(r.elapsedMs / 1000).toFixed(1)},"${(r.reason || '').replace(/"/g, "'")}","${r.fingerprint}"`));
  fs.writeFileSync(path.join(runDir, 'steps.csv'), csv.join('\n') + '\n');
  fs.writeFileSync(path.join(runDir, 'summary.json'), JSON.stringify({ ...base, results }, null, 2));
  const lines = [
    `# 离线采集摘要 ${base.startedAt}`, '',
    `HEAD \`${base.head.slice(0, 7)}\`　源码快照 \`${base.srcSnapshot.slice(0, 12)}\`　预算 ${base.hours}h`, '',
    '| 步骤 | 状态 | 退出码 | 墙钟 | 说明 |', '| --- | --- | ---: | ---: | --- |',
    ...results.map((r) => `| ${r.name} | **${r.status}** | ${r.code ?? '—'} | ${(r.elapsedMs / 1000).toFixed(1)}s | ${r.reason || ''} |`),
    '', '> PASS/FAIL 由进程退出码与产物校验共同决定；TIMEOUT 单独列；BLOCKED 表示前置条件缺失（不是跑失败）；',
    '> NOT_RUN 是预算/中断，UNKNOWN 是退出码缺失且非超时非信号——四者不可混写。',
  ];
  fs.writeFileSync(path.join(runDir, 'summary.md'), lines.join('\n') + '\n');
}

/* ---------- self-test：四条路径 ---------- */
async function selfTest() {
  const dir = fs.mkdtempSync(path.join(process.env.TEMP || '/tmp', 'mcc-offline-selftest-'));
  const okScript = path.join(dir, 'ok.mjs');
  fs.writeFileSync(okScript, "import fs from 'node:fs';fs.writeFileSync(process.argv[2],JSON.stringify({ok:true}));console.log('SELFTEST_OK');\n");
  const failScript = path.join(dir, 'fail.mjs');
  fs.writeFileSync(failScript, "console.log('SELFTEST_ASSERT_FAIL');process.exit(3);\n");
  const silentScript = path.join(dir, 'silent.mjs');
  fs.writeFileSync(silentScript, "process.kill(process.pid,'SIGKILL');\n");
  const hangScript = path.join(dir, 'hang.mjs');
  fs.writeFileSync(hangScript, "setTimeout(()=>{},60000);\n");

  const checks = [];
  const expect = (label, got, want) => { checks.push({ label, got, want, ok: got === want }); console.log(`${got === want ? 'PASS' : 'FAIL'} ${label}: ${got} (want ${want})`); };

  const artifact = path.join(dir, 'artifact.json');
  const rOk = await runStep({ name: 'ok', cmd: process.execPath, args: [okScript, artifact], outputs: [path.relative(root, artifact)], marker: 'SELFTEST_OK' },
    { timeoutMs: 20000, logBase: path.join(dir, 'ok') });
  expect('成功路径 → PASS', rOk.status, 'PASS');
  expect('成功路径退出码 0', rOk.code, 0);

  const rFail = await runStep({ name: 'fail', cmd: process.execPath, args: [failScript] }, { timeoutMs: 20000, logBase: path.join(dir, 'fail') });
  expect('非零退出 → FAIL', rFail.status, 'FAIL');
  expect('非零退出码被保留', rFail.code, 3);

  const rHang = await runStep({ name: 'hang', cmd: process.execPath, args: [hangScript] }, { timeoutMs: 2000, logBase: path.join(dir, 'hang') });
  expect('超时 → TIMEOUT', rHang.status, 'TIMEOUT');
  expect('超时有标记', rHang.timedOut, true);

  const rSilent = await runStep({ name: 'silent', cmd: process.execPath, args: [silentScript] }, { timeoutMs: 20000, logBase: path.join(dir, 'silent') });
  checks.push({ label: '被杀/空退出码 → 不得记 PASS', ok: rSilent.status !== 'PASS' });
  console.log(`${rSilent.status !== 'PASS' ? 'PASS' : 'FAIL'} 被杀/空退出码 → ${rSilent.status}（不得记 PASS）`);

  // 产物校验三类坏态：缺失 / 0 字节 / JSON 不可解析，都必须被判无效。
  const missingRel = path.relative(root, path.join(dir, 'never-written.json'));
  const missingBad = checkOutputs({ outputs: [missingRel] });
  checks.push({ label: '缺失产物判为无效', ok: !!missingBad });
  console.log(`${missingBad ? 'PASS' : 'FAIL'} 缺失产物判为无效: ${missingBad}`);

  fs.writeFileSync(artifact, '');
  const emptyBad = checkOutputs({ outputs: [path.relative(root, artifact)] });
  checks.push({ label: '空产物判为无效', ok: !!emptyBad });
  console.log(`${emptyBad ? 'PASS' : 'FAIL'} 空产物判为无效: ${emptyBad}`);

  fs.writeFileSync(artifact, '{"ok":');
  const badOut = checkOutputs({ outputs: [path.relative(root, artifact)] });
  checks.push({ label: '截断产物判为无效', ok: !!badOut });
  console.log(`${badOut ? 'PASS' : 'FAIL'} 截断产物判为无效: ${badOut}`);

  // 端到端：退出码 0 但产物缺失 → runStep 必须判 FAIL（不能被退出码放过去）。
  const noopScript = path.join(dir, 'noop.mjs');
  fs.writeFileSync(noopScript, "console.log('NOOP');\n");
  const rNoop = await runStep({ name: 'noop', cmd: process.execPath, args: [noopScript], outputs: [missingRel] },
    { timeoutMs: 20000, logBase: path.join(dir, 'noop') });
  checks.push({ label: '退出码 0 但缺产物 → FAIL', ok: rNoop.status === 'FAIL' });
  console.log(`${rNoop.status === 'FAIL' ? 'PASS' : 'FAIL'} 退出码 0 但缺产物 → ${rNoop.status}（reason=${rNoop.reason}）`);

  // 续跑复用 + 参数/脚本变更失效（复用要求产物完好，所以先把上一步截断的产物写回有效内容）
  fs.writeFileSync(artifact, JSON.stringify({ ok: true }));
  const step = { name: 'resume-demo', cmd: process.execPath, args: [okScript, artifact], outputs: [path.relative(root, artifact)] };
  const runDir = path.join(dir, 'run');
  fs.mkdirSync(runDir, { recursive: true });
  appendJournal(runDir, { name: step.name, status: 'PASS', fingerprint: stepFingerprint(step), head: headSha() });
  const j = readJournal(runDir);
  const reuseOk = isReusable(step, j.get(step.name), stepFingerprint(step));
  checks.push({ label: '同身份已完成 → 可复用', ok: reuseOk });
  console.log(`${reuseOk ? 'PASS' : 'FAIL'} 同身份已完成 → 可复用`);
  const changed = { ...step, args: [...step.args, '--extra=1'] };
  const invalidatedArgs = stepFingerprint(changed) !== stepFingerprint(step);
  checks.push({ label: '参数变化 → 指纹失效', ok: invalidatedArgs });
  console.log(`${invalidatedArgs ? 'PASS' : 'FAIL'} 参数变化 → 指纹失效`);

  // 脚本内容改了（同参数同路径形状）→ 指纹必须失效。
  const okScript2 = path.join(dir, 'ok2.mjs');
  fs.writeFileSync(okScript2, "import fs from 'node:fs';fs.writeFileSync(process.argv[2],JSON.stringify({v:2}));console.log('SELFTEST_OK2');\n");
  const changedScript = { ...step, args: [okScript2, artifact] };
  const invalidatedScript = stepFingerprint(changedScript) !== stepFingerprint(step);
  checks.push({ label: '脚本内容变化 → 指纹失效', ok: invalidatedScript });
  console.log(`${invalidatedScript ? 'PASS' : 'FAIL'} 脚本内容变化 → 指纹失效`);

  // 上轮 FAIL（即便产物看起来在）→ 不得复用。
  const failPrior = { status: 'FAIL', fingerprint: stepFingerprint(step) };
  const failReused = isReusable(step, failPrior, stepFingerprint(step));
  checks.push({ label: '上轮 FAIL → 不复用', ok: failReused === false });
  console.log(`${failReused === false ? 'PASS' : 'FAIL'} 上轮 FAIL → 不复用`);

  // PAGE_URL 判据：缺行 / 行内无旋钮 / 命中，三种口径。
  const urlStep = { pageUrlQuery: 'mn=1' };
  const urlMissing = checkPageUrlQuery(urlStep, 'PERF_RESULT ok=1');
  const urlWrong = checkPageUrlQuery(urlStep, 'PAGE_URL http://localhost/?apply=1');
  const urlHit = checkPageUrlQuery(urlStep, 'PAGE_URL http://localhost/?fresh=1&mn=1');
  checks.push({ label: '缺 PAGE_URL 行 → 判失败', ok: !!urlMissing });
  checks.push({ label: 'PAGE_URL 无目标旋钮 → 判失败', ok: !!urlWrong });
  checks.push({ label: 'PAGE_URL 命中旋钮 → 成立', ok: urlHit === '' });
  console.log(`${urlMissing ? 'PASS' : 'FAIL'} 缺 PAGE_URL 行 → ${urlMissing}`);
  console.log(`${urlWrong ? 'PASS' : 'FAIL'} PAGE_URL 无目标旋钮 → ${urlWrong}`);
  console.log(`${urlHit === '' ? 'PASS' : 'FAIL'} PAGE_URL 命中旋钮 → 成立`);

  const allOk = checks.every((c) => c.ok);
  fs.writeFileSync(path.join(root, 'test', 'artifacts', 'perf', 'offline-selftest.json'), JSON.stringify({ at: new Date().toISOString(), checks }, null, 2));
  console.log(`\nself-test ${allOk ? 'PASS' : 'FAILED'}（${checks.length} 项）`);
  process.exit(allOk ? 0 : 1);
}

if (cmd === 'plan') { printPlan(); }
else if (cmd === 'run') { await main(); }
else if (cmd === 'status') {
  const dir = flag('--resume', '') || readLatestRun();
  if (!dir) { console.log('没有历史运行'); process.exit(0); }
  const j = readJournal(dir);
  console.log(JSON.stringify({ run: dir, steps: [...j.values()].map((e) => ({ name: e.name, status: e.status, elapsedMs: e.elapsedMs, reason: e.reason })) }, null, 2));
}
else if (cmd === 'self-test') { await selfTest(); }
else { console.error('用法: node tools/offline_run.mjs plan|run|status|self-test [--hours=8] [--resume[=dir]]'); process.exit(2); }

