// ============================================================================
// E 包 2K@90 性能矩阵 —— 24 格量测编排（断点续跑 + 自洽性护栏 + 产物可校验）
//
// 矩阵：4 世界 × 2 模式 × 3 画质 = 24 格；每格 3 轮，每轮 idle/walk/fly，
//   --ms 30000 --warm-ms 12000；轮间独立子进程（页面重启）。
//
// 护栏：
//   - 每轮健康检查：console errors 非空 / presented 明显落后 engine / jumps 异常 /
//     采样窗口兜底命中 → 记入 health.badRounds，不静默并入聚合。
//   - 同一格各运动 p50（帧时间）三轮最大/最小偏差 >15% 判受干扰；重跑该格最多
//     2 轮（round 4/5）；仍不稳标 interference="yes"，保留全部原始轮次，不取中间值糊。
//
// 产物可信度（1.1.0）：
//   - 每次运行独立输出目录 `perf-matrix/runs/<runId>/`；历史 `perf-matrix/cells/`
//     只读保留，本运行器不删除、不覆写、不从中复用旧产物。
//   - 每个格产物带 identity：runner 版本、commit、工作区 diff 指纹、世界参数、
//     采样时长、模式、后端/设备、Node 版本；每轮记 artifactHash（results.json 哈希）
//     与 roundContentHash（抽取指标内容指纹）。
//   - 续跑复用规则：仅当历史记录 exit=0、参数指纹一致、产物哈希与内容指纹都匹配
//     才复用；任一不符 → 整格重跑，不混入旧产物。
//   - 所有 JSON 落盘走临时文件 + rename 原子替换。
//
// 用法：
//   node tools/perf_matrix_run.mjs                      # 全量（断点续跑）
//   node tools/perf_matrix_run.mjs --only natural       # 只跑某世界
//   node tools/perf_matrix_run.mjs --cell natural__creative__q1
//   node tools/perf_matrix_run.mjs --headless          # 无头口径（默认有头）
//   node tools/perf_matrix_run.mjs --smoke            # 1 格 1 轮短采样，产物隔离到 F/perf-smoke
// ============================================================================
import { spawn } from 'node:child_process';
import { execSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildCells, FIXED } from './perf_matrix_manifest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (name, fallback = null) => {
  const eq = argv.find(v => v.startsWith(name + '='));
  if (eq) return eq.slice(name.length + 1);
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const has = n => argv.includes(n);

const RUNNER_VERSION = 'perf_matrix_run/1.1.0';
const SMOKE = has('--smoke');

const MATRIX_DIR = path.join(root, 'test', 'artifacts', 'perf-matrix');
// 历史产物目录（只读保留，禁止写入/删除/复用）。
const LEGACY_CELL_DIR = path.join(MATRIX_DIR, 'cells');
// 本轮运行独立输出目录；smoke 产物落到 F 域临时证据区，不进正式 runs 目录。
const OUT_ROOT = SMOKE
  ? path.join(root, 'test', 'artifacts', 'round-2026-12-05', 'F', 'perf-smoke')
  : path.join(MATRIX_DIR, 'runs', runId());
const CELL_DIR = path.join(OUT_ROOT, 'cells');
const PROGRESS_FILE = path.join(OUT_ROOT, '_progress.json');
const MANIFEST_FILE = path.join(OUT_ROOT, 'manifest.json');

const PORT = 8796;
const DEBUG_PORT = 9466;
const ROUNDS = Number(arg('--rounds', SMOKE ? '1' : '3'));
const SAMPLE_MS = Number(arg('--ms', SMOKE ? '2000' : String(FIXED.sampleMs)));
const WARM_MS = Number(arg('--warm-ms', SMOKE ? '1000' : String(FIXED.warmMs)));
const SMOKE_MODES = arg('--modes');
const MAX_RERUN = 2;
const P50_SPREAD_PCT = 15;
const ONLY_WORLD = arg('--only');
const ONLY_CELL = arg('--cell');
const HEADLESS = has('--headless');

function sha256(text) { return createHash('sha256').update(String(text)).digest('hex'); }

function gitHead() {
  try { return execSync('git rev-parse HEAD', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); }
  catch { return null; }
}
function gitDiffFingerprint() {
  try {
    const status = execSync('git status --porcelain', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    const stat = execSync('git diff HEAD --stat', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    return sha256(status + stat).slice(0, 12);
  } catch { return null; }
}

/** 本轮运行身份参数（格级别复用校验的基准）。 */
function paramsFor(cell) {
  return {
    world: cell.world, gamemode: cell.gamemode, quality: cell.quality,
    motions: cell.motions, sampleMs: SAMPLE_MS, warmMs: WARM_MS,
    rd: FIXED.rd, fov: FIXED.fov, seed: FIXED.seed, width: FIXED.width, height: FIXED.height,
    modes: SMOKE_MODES || 'idle,walk,fly', headless: HEADLESS,
  };
}

function identityFor(cell) {
  return {
    runnerVersion: RUNNER_VERSION,
    commit: gitHead(),
    dirty: (() => { try { return execSync('git status --porcelain', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().length > 0; } catch { return null; } })(),
    diffFingerprint: gitDiffFingerprint(),
    params: paramsFor(cell),
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpu: os.cpus()[0]?.model ?? null,
    sampledAt: new Date().toISOString(),
  };
}

function runId() {
  // runId 由 runner 版本 + HEAD + 固定口径参数决定；同口径续跑落同一目录。
  const seed = JSON.stringify({ v: RUNNER_VERSION, head: gitHead(), fixed: { rd: FIXED.rd, fov: FIXED.fov, seed: FIXED.seed, width: FIXED.width, height: FIXED.height } });
  return sha256(seed).slice(0, 12);
}

/** 原子写 JSON：临时文件 + rename，避免中途断电留下半写产物。 */
async function writeJsonAtomic(file, obj) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(obj, null, 2));
  await fs.rename(tmp, file);
}

const median = arr => {
  const a = arr.filter(v => typeof v === 'number').slice().sort((x, y) => x - y);
  if (!a.length) return null;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
};
const minOf = arr => { const a = arr.filter(v => typeof v === 'number'); return a.length ? Math.min(...a) : null; };
const maxOf = arr => { const a = arr.filter(v => typeof v === 'number'); return a.length ? Math.max(...a) : null; };
const spreadPct = (min, max, med) => (min == null || max == null || !med) ? null : (max - min) / med * 100;
const cleanRoundsOf = rounds => rounds.filter(r => !r.healthIssues?.length);

/** 单轮内容指纹：只抽取可比对的指标子集（不含时间戳/路径等易变字段）。 */
function contentHashOf(round) {
  const subset = { backend: round.backend, renderer: round.renderer, motions: round.motions, gamemodeApplied: round.gamemodeApplied };
  return sha256(JSON.stringify(subset));
}

/** 校验存量格产物是否可复用：参数指纹一致 + 每轮 exit=0 + 产物哈希/内容指纹匹配。 */
async function validateStoredCell(cell, key) {
  const cellFile = path.join(CELL_DIR, `${key}.json`);
  let stored;
  try { stored = JSON.parse(await fs.readFile(cellFile, 'utf8')); }
  catch { return { ok: false, reason: '格产物缺失' }; }
  if (!stored.identity || JSON.stringify(stored.identity.params) !== JSON.stringify(paramsFor(cell))) {
    return { ok: false, reason: '身份参数不匹配' };
  }
  for (const r of stored.rounds ?? []) {
    if (r.probeExitCode !== 0) return { ok: false, reason: `round ${r.round} 非零退出` };
    const rf = path.join(CELL_DIR, key, `round${r.round}`, 'results.json');
    let raw;
    try { raw = await fs.readFile(rf, 'utf8'); }
    catch { return { ok: false, reason: `round ${r.round} 原始产物缺失` }; }
    if (r.artifactHash && sha256(raw) !== r.artifactHash) return { ok: false, reason: `round ${r.round} 产物哈希不匹配` };
    if (r.roundContentHash && contentHashOf(extractRound(JSON.parse(raw))) !== r.roundContentHash) {
      return { ok: false, reason: `round ${r.round} 内容指纹不匹配` };
    }
  }
  return { ok: true };
}

// ----------------------------------------------------------------------------
// 进度读写
// ----------------------------------------------------------------------------
async function loadProgress() {
  try { return JSON.parse(await fs.readFile(PROGRESS_FILE, 'utf8')); }
  catch { return { updatedAt: null, completed: {}, current: null, failed: {} }; }
}
async function saveProgress(p) {
  p.updatedAt = new Date().toISOString();
  await writeJsonAtomic(PROGRESS_FILE, p);
}

// ----------------------------------------------------------------------------
// 单轮子进程
// ----------------------------------------------------------------------------
function runRound(cell, roundNo, outDir) {
  const args = [
    'tools/perf_visual_quality.mjs',
    '--world', cell.world,
    '--gamemode', cell.gamemode,
    '--qualities', String(cell.quality),
    '--modes', SMOKE_MODES || 'idle,walk,fly',
    '--ms', String(SAMPLE_MS), '--warm-ms', String(WARM_MS),
    '--rd', String(FIXED.rd), '--fov', String(FIXED.fov), '--seed', String(FIXED.seed),
    '--width', String(FIXED.width), '--height', String(FIXED.height),
    '--port', String(PORT), '--debug-port', String(DEBUG_PORT),
    '--out', outDir,
  ];
  if (HEADLESS) args.push('--headless');
  return new Promise(resolve => {
    const child = spawn(process.execPath, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '', stderr = '';
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    child.on('exit', code => resolve({ code, stdout, stderr }));
    child.on('error', err => resolve({ code: -1, stdout, stderr: String(err) }));
  });
}

// 从探针 results.json 抽取单轮每运动指标
function extractRound(results) {
  const q = String(results?.scenarios ? Object.keys(results.scenarios)[0] : '1');
  const scenario = results?.scenarios?.[q] ?? {};
  const env = scenario.environment ?? null;
  const availableMotions = Object.keys(scenario.modes ?? {});
  const motions = {};
  for (const motion of ['idle', 'walk', 'fly']) {
    const m = scenario.modes?.[motion];
    if (!m) { motions[motion] = { missing: true }; continue; }
    motions[motion] = {
      fps: m.quantiles?.fps ?? null,
      p50Ms: m.quantiles?.p50Ms ?? m.p50Ms ?? null,
      p95Ms: m.quantiles?.p95Ms ?? null,
      p99Ms: m.quantiles?.p99Ms ?? null,
      low1PctMs: m.quantiles?.low1PctMs ?? null,
      low1PctFps: m.quantiles?.low1PctFps ?? null,
      overBudgetRatio: m.quantiles?.overBudgetRatio ?? null,
      over16Ratio: m.quantiles?.over16Ratio ?? null,
      gpuMsP50: m.gpuMsP50 ?? null,
      cpuMsP50: m.cpuMsP50 ?? null,
      gfx: m.gfx ?? null,
      gaps: m.coreMissing?.perCategoryMax ?? null,
      gapsFrames: m.coreMissing?.perCategoryFrames ?? null,
      streamFinal: m.streamFinal ?? null,
      speedMps: m.measuredSpeedMps ?? null,
      speedErrPct: m.speed?.crossCheckErrorPct ?? null,
      frameDelta: m.window?.frameDelta ?? null,
      jumps: m.speed?.teleportJumps?.count ?? null,
      jumpEvents: (m.speed?.teleportJumps?.events ?? []).map(e => ({ tMs: e.tMs, deltaM: e.deltaM, ctx: e.ctx })),
      deadlineHit: m.window?.samplingDeadlineHit ?? null,
      postProcessing: m.postProcessing ?? null,
      gamemode: m.gamemode ?? null,
    };
  }
  const firstGm = Object.values(motions).find(m => m?.gamemode)?.gamemode ?? null;
  return {
    backend: env?.backend ?? null,
    environment: env,
    renderer: results?.renderer ?? null,
    motions,
    availableMotions,
    gamemodeApplied: firstGm,
    errors: results?.errors ?? [],
    fatalError: results?.error ?? null,
  };
}

// 单轮健康检查（返回问题列表；空数组 = 健康）
function healthCheck(round, cell) {
  const issues = [];
  if (round.fatalError) issues.push(`fatal: ${String(round.fatalError).slice(0, 200)}`);
  for (const e of round.errors ?? []) issues.push(`console: ${String(e).slice(0, 160)}`);
  // 模式落地校验：环境快照在切模式前读取，权威状态以每运动 gamemode 记录为准。
  const wantCreative = cell.gamemode === 'creative';
  const gm = round.gamemodeApplied;
  if (gm && gm.appliedCreative !== wantCreative) {
    issues.push(`gamemode: 请求 ${cell.gamemode} 但页面落地 creative=${gm.actualCreative}（command=${JSON.stringify(gm.command)} fallback=${gm.fallback}）`);
  }
  for (const motion of round.availableMotions ?? Object.keys(round.motions)) {
    const m = round.motions[motion];
    if (!m || m.missing) { issues.push(`${motion}: 无采样结果`); continue; }
    if (m.frameDelta && !m.frameDelta.match) issues.push(`${motion}: 呈现帧落后引擎帧 engine=${m.frameDelta.engine} presented=${m.frameDelta.presented}`);
    if (m.jumps > 0) issues.push(`${motion}: teleportJumps=${m.jumps}`);
    if (m.deadlineHit) issues.push(`${motion}: 采样窗口兜底命中`);
  }
  return issues;
}

// 跨轮聚合（每运动：中位数 + 三轮区间 + p50 离散度）
function aggregate(rounds) {
  const out = {};
  for (const motion of ['idle', 'walk', 'fly']) {
    const rs = rounds.map(r => r.motions?.[motion]).filter(m => m && !m.missing);
    if (!rs.length) { out[motion] = null; continue; }
    const pick = k => rs.map(r => r[k]);
    const p50 = pick('p50Ms');
    out[motion] = {
      fps: { median: median(pick('fps')), min: minOf(pick('fps')), max: maxOf(pick('fps')) },
      p50Ms: { median: median(p50), min: minOf(p50), max: maxOf(p50) },
      p95Ms: { median: median(pick('p95Ms')) },
      p99Ms: { median: median(pick('p99Ms')) },
      low1PctFps: { median: median(pick('low1PctFps')) },
      overBudgetRatio: { median: median(pick('overBudgetRatio')) },
      gpuMsP50: { median: median(pick('gpuMsP50')) },
      cpuMsP50: { median: median(pick('cpuMsP50')) },
      gfx: {
        callsCumulativeAvgMedian: median(rs.map(r => r.gfx?.callsCumulativeAvg)),
        trianglesAvgMedian: median(rs.map(r => r.gfx?.trianglesAvg)),
        trianglesMax: maxOf(rs.map(r => r.gfx?.trianglesMax)),
        drawCallsAvgMedian: median(rs.map(r => r.gfx?.drawCallsAvg)),
        drawCallsMax: maxOf(rs.map(r => r.gfx?.drawCallsMax)),
        geometries: maxOf(rs.map(r => r.gfx?.geometries)),
        textures: maxOf(rs.map(r => r.gfx?.textures)),
        jsHeapUsedMax: maxOf(rs.map(r => r.gfx?.jsHeapUsedMax)),
        jsHeapLimit: rs.map(r => r.gfx?.jsHeapLimit).find(v => typeof v === 'number') ?? null,
        wasmHeap: rs[0]?.gfx?.wasmHeap ?? '未暴露',
        gpuMemory: rs[0]?.gfx?.gpuMemory ?? '未暴露',
        note: rs[0]?.gfx?.note ?? null,
      },
      gapsMax: rs.map(r => r.gaps),
      streamBacklogFinal: rs.map(r => r.streamFinal),
      p50SpreadPct: spreadPct(minOf(p50), maxOf(p50), median(p50)),
      rounds: rs.length,
    };
  }
  return out;
}

function cellKey(c) { return `${c.world}__${c.gamemode}__q${c.quality}`; }

async function runCell(cell, progress) {
  const key = cellKey(cell);
  const cellFile = path.join(CELL_DIR, `${key}.json`);
  const rounds = [];
  let interference = 'no';
  let reruns = 0;
  let unstableMotions = [];

  const baseRounds = ROUNDS;
  let roundNo = 0;
  const totalPlanned = baseRounds + MAX_RERUN;

  let prior = null;
  try { prior = JSON.parse(await fs.readFile(cellFile, 'utf8')); } catch { /* 冷启动无存量 */ }

  while (roundNo < totalPlanned) {
    roundNo += 1;
    const outDir = path.join(CELL_DIR, key, `round${roundNo}`);
    progress.current = { key, round: roundNo, startedAt: new Date().toISOString(), state: 'running' };
    await saveProgress(progress);
    console.log(`[matrix] ${key} round ${roundNo}/${totalPlanned}`);

    const resultsPath = path.join(outDir, 'results.json');
    const priorRound = prior?.rounds?.find(r => r.round === roundNo);
    let run;
    let reused = false;
    // 轮次级复用：仅当历史轮 exit=0 且产物哈希、内容指纹都匹配时跳过子进程。
    if (priorRound && priorRound.probeExitCode === 0 && priorRound.artifactHash) {
      let raw = null;
      try { raw = await fs.readFile(resultsPath, 'utf8'); } catch { /* 产物缺失 → 重跑 */ }
      if (raw && sha256(raw) === priorRound.artifactHash &&
          priorRound.roundContentHash === contentHashOf(extractRound(JSON.parse(raw)))) {
        reused = true;
        run = { code: 0, stdout: '', stderr: '', reused: true };
      }
    }
    if (!reused) run = await runRound(cell, roundNo, outDir);

    let results = null;
    let rawResults = '';
    try { rawResults = await fs.readFile(resultsPath, 'utf8'); results = JSON.parse(rawResults); }
    catch { results = { errors: [`results.json 缺失或解析失败: ${run.stderr.slice(0, 160)}`] }; }
    const round = extractRound(results);
    round.round = roundNo;
    round.startedAt = null;
    round.finishedAt = new Date().toISOString();
    round.probeExitCode = run.code;
    round.healthIssues = healthCheck(round, cell);
    if (rawResults) round.artifactHash = sha256(rawResults);
    round.roundContentHash = contentHashOf(round);
    if (reused) round.reused = true;
    rounds.push(round);

    // 落盘中间轮次，防离线丢数据（原子替换）。
    const partial = { key, ...cell, identity: identityFor(cell), rounds, aggregate: aggregate(cleanRoundsOf(rounds)), guardrail: { interference, reruns, unstableMotions } };
    await writeJsonAtomic(cellFile, partial);

    const clean = cleanRoundsOf(rounds);
    // 健康轮次不足基线 → 继续重跑补轮（受总轮次上限约束）。
    if (round.healthIssues.length && clean.length < baseRounds && roundNo < totalPlanned) continue;

    // 稳定性判定（仅在基线健康轮次跑完后）。
    if (clean.length >= baseRounds) {
      const agg = aggregate(clean);
      unstableMotions = Object.entries(agg)
        .filter(([, v]) => v && v.p50SpreadPct != null && v.p50SpreadPct > P50_SPREAD_PCT)
        .map(([m]) => m);
      if (!unstableMotions.length) break; // 稳，结束
      // 不稳：进入重跑轮次。
    }
    if (roundNo > baseRounds) {
      const agg = aggregate(clean);
      const stillUnstable = Object.entries(agg)
        .filter(([, v]) => v && v.p50SpreadPct != null && v.p50SpreadPct > P50_SPREAD_PCT)
        .map(([m]) => m);
      if (!stillUnstable.length) { unstableMotions = []; break; }
      unstableMotions = stillUnstable;
      if (roundNo === totalPlanned) interference = 'yes';
    }
  }

  const cleanRounds = cleanRoundsOf(rounds);
  const agg = aggregate(cleanRounds);
  const badRounds = rounds.filter(r => r.healthIssues.length).map(r => ({ round: r.round, issues: r.healthIssues }));
  const cellResult = {
    key, ...cell,
    caliber: HEADLESS ? 'headless-emulation-2560x1440' : 'headed-emulation-2560x1440',
    identity: identityFor(cell),
    backend: rounds[0]?.backend ?? null,
    renderer: rounds[0]?.renderer ?? null,
    environment: rounds[0]?.environment ?? null,
    environmentNote: 'environment.gamemode 为切模式前快照；权威落地状态见每轮 rounds[*].gamemodeApplied。',
    gamemodeApplied: rounds[0]?.gamemodeApplied ?? null,
    rounds,
    cleanRounds: cleanRounds.map(r => r.round),
    aggregate: agg,
    guardrail: {
      interference, reruns: rounds.length - baseRounds, unstableMotions,
      p50SpreadThresholdPct: P50_SPREAD_PCT,
      cleanRoundCount: cleanRounds.length,
      note: interference === 'yes' ? '三轮以上 p50 离散度仍超阈值，结果受干扰，原始轮次全部保留，未取中间值' : null,
    },
    health: { badRounds, clean: badRounds.length === 0 },
  };
  await writeJsonAtomic(cellFile, cellResult);
  progress.completed[key] = { ...cell, rounds: rounds.length, interference, cellFile, finishedAt: new Date().toISOString(), badRounds: badRounds.length };
  progress.current = null;
  await saveProgress(progress);
  console.log(`[matrix] ${key} 完成 rounds=${rounds.length} interference=${interference} badRounds=${badRounds.length}`);
  return cellResult;
}

// ----------------------------------------------------------------------------
// 主流程
// ----------------------------------------------------------------------------
const allCells = buildCells();
let cells = allCells.filter(c =>
  (!ONLY_WORLD || c.world === ONLY_WORLD) &&
  (!ONLY_CELL || cellKey(c) === ONLY_CELL));
// smoke 口径：未指定格时只跑第一格，短采样验证编排链路，不污染正式产物目录。
if (SMOKE && !ONLY_WORLD && !ONLY_CELL) cells = cells.slice(0, 1);

const progress = await loadProgress();

for (const cell of cells) {
  const key = cellKey(cell);
  if (progress.completed[key]) {
    const v = await validateStoredCell(cell, key);
    if (v.ok) { console.log(`[matrix] 复用已校验 ${key}`); continue; }
    console.warn(`[matrix] ${key} 存量产物未通过校验（${v.reason}），整格重跑`);
  }
  try {
    await runCell(cell, progress);
  } catch (error) {
    progress.failed[key] = String(error?.stack ?? error).slice(0, 500);
    await saveProgress(progress);
    console.error(`[matrix] ${key} 失败: ${progress.failed[key]}`);
  }
}

// 分世界阶段 JSON（每世界跑完即落；写入本轮独立输出目录，不碰历史 stage-*.json）
for (const world of [...new Set(cells.map(c => c.world))]) {
  const worldCells = (await fs.readdir(CELL_DIR, { withFileTypes: true }).catch(() => []))
    .filter(d => d.isFile() && d.name.endsWith('.json'))
    .map(d => d.name.replace(/\.json$/, ''))
    .filter(k => k.startsWith(`${world}__`));
  await writeJsonAtomic(path.join(OUT_ROOT, `stage-${world}.json`), {
    world, updatedAt: new Date().toISOString(), cells: worldCells, count: worldCells.length,
  });
}

// 收尾闸门：任一计划格缺失/失败都必须非零退出，并明确列出缺哪格——不许静默当成功。
const plannedKeys = cells.map(cellKey);
const failedKeys = Object.keys(progress.failed);
const missingKeys = [];
for (const key of plannedKeys) {
  if (failedKeys.includes(key)) continue;
  const cellFile = path.join(CELL_DIR, `${key}.json`);
  let ok = false;
  try {
    const c = JSON.parse(await fs.readFile(cellFile, 'utf8'));
    ok = Array.isArray(c.rounds) && c.rounds.length > 0;
  } catch { ok = false; }
  if (!ok) missingKeys.push(key);
}
const badKeys = [...failedKeys, ...missingKeys];
if (badKeys.length) {
  console.error(`[matrix] 未完成格 ${badKeys.length}/${plannedKeys.length}：`);
  for (const k of failedKeys) console.error(`  - 失败: ${k} — ${String(progress.failed[k]).slice(0, 200)}`);
  for (const k of missingKeys) console.error(`  - 缺产物: ${k}`);
}

await writeJsonAtomic(MANIFEST_FILE, {
  runnerVersion: RUNNER_VERSION,
  outRoot: OUT_ROOT,
  smoke: SMOKE,
  createdAt: new Date().toISOString(),
  plannedCells: allCells.length,
  runCells: cells.length,
  completed: plannedKeys.length - badKeys.length,
  incomplete: badKeys,
  identity: {
    commit: gitHead(),
    diffFingerprint: gitDiffFingerprint(),
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpu: os.cpus()[0]?.model ?? null,
  },
});

console.log('[matrix] 本轮结束。已完成:', plannedKeys.length - badKeys.length, '/', plannedKeys.length);
process.exit(badKeys.length ? 1 : 0);
