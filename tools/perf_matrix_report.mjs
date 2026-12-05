// ============================================================================
// E 包 2K@90 性能矩阵 —— 汇总生成器（纯 Node，只读 JSON，不启动浏览器）
//
// 扫描 test/artifacts/perf-matrix/cells/<key>.json（编排器落盘的定稿格）与
//   _progress.json；按 4 世界 × 2 模式 × 3 画质生成 24 行汇总。
// 产物：
//   - PERF-MATRIX-TABLE.md（可直接贴进 PERF-MATRIX.md）
//   - matrix.json（结构化全量结果，含原始各轮值与护栏信息）
//
// 纪律：缺格输出「未测」并给原因，不用别的格子填充；不伪造/估算/外推数字。
// 用法：
//   node tools/perf_matrix_report.mjs [--rebuild] [--out-md <path>] [--out-json <path>]
//   --rebuild 仅为与编排器口径对齐而保留；本生成器每次都从磁盘现有 JSON 重建。
// ============================================================================
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCells, WORLDS, GAMEMODES, QUALITIES, MOTIONS, FIXED } from './perf_matrix_manifest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MATRIX_DIR = path.join(root, 'test', 'artifacts', 'perf-matrix');
const CELL_DIR = path.join(MATRIX_DIR, 'cells');
const PROGRESS_FILE = path.join(MATRIX_DIR, '_progress.json');

const argv = process.argv.slice(2);
const arg = (name, fallback = null) => {
  const eq = argv.find(v => v.startsWith(name + '='));
  if (eq) return eq.slice(name.length + 1);
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const has = n => argv.includes(n);

const OUT_MD = arg('--out-md', path.join(MATRIX_DIR, 'PERF-MATRIX-TABLE.md'));
const OUT_JSON = arg('--out-json', path.join(MATRIX_DIR, 'matrix.json'));

const BUDGET_MS = FIXED.frameBudgetMs; // 11.111
const TARGET_FPS = FIXED.targetHz;      // 90

// ----------------------------------------------------------------------------
// 小工具
// ----------------------------------------------------------------------------
const fmt = (n, dp = 2) => (typeof n === 'number' && Number.isFinite(n)) ? Number(n.toFixed(dp)) : null;
const fmtPct = n => (typeof n === 'number' && Number.isFinite(n)) ? `${(n * 100).toFixed(1)}%` : '—';
const mb = n => (typeof n === 'number' && Number.isFinite(n)) ? `${(n / 1048576).toFixed(0)} MB` : '—';
const cellKey = c => `${c.world}__${c.gamemode}__q${c.quality}`;

async function readJson(p) {
  try { return JSON.parse(await fs.readFile(p, 'utf8')); }
  catch { return null; }
}

// 分段归因：依据 GPU/CPU p50 谁先触碰 11.1ms 预算；数据缺失写不可分。
function attribute(agg) {
  const gpu = agg?.gpuMsP50?.median ?? null;
  const cpu = agg?.cpuMsP50?.median ?? null;
  const gpuOver = gpu != null && gpu >= BUDGET_MS;
  const cpuOver = cpu != null && cpu >= BUDGET_MS;
  let segment;
  if (gpu == null && cpu == null) {
    segment = '不可分：探针未拿到 CPU/GPU 分段计时';
  } else if (gpuOver && cpuOver) {
    segment = `CPU/GPU 双段均超预算（GPU p50 ${fmt(gpu, 2)}ms，CPU p50 ${fmt(cpu, 2)}ms，预算 ${BUDGET_MS.toFixed(2)}ms）`;
  } else if (gpuOver && (!cpuOver || gpu >= cpu)) {
    segment = `GPU 段先超预算（GPU p50 ${fmt(gpu, 2)}ms ≥ ${BUDGET_MS.toFixed(2)}ms；CPU p50 ${fmt(cpu, 2)}ms）`;
  } else if (cpuOver && (!gpuOver || cpu >= gpu)) {
    segment = `CPU 主线程段先超预算（CPU p50 ${fmt(cpu, 2)}ms ≥ ${BUDGET_MS.toFixed(2)}ms；GPU p50 ${fmt(gpu, 2)}ms）`;
  } else {
    segment = `分段 p50 均未超 ${BUDGET_MS.toFixed(2)}ms 预算；未达标来自帧时间长尾（p95/p99）或呈现节流，单看分段不可分`;
  }
  // 流送积压旁证：取最后一轮收尾快照的队列/在飞。
  const backlog = agg?.streamBacklogFinal?.at(-1) ?? null;
  let backlogNote = null;
  if (backlog) {
    const inflight = backlog.workerInflight?.reduce((a, b) => a + (b || 0), 0) ?? 0;
    const q = backlog.queues ?? {};
    const queued = (q.gen || 0) + (q.mesh || 0) + (q.light || 0);
    if (inflight > 0 || queued > 0) backlogNote = `流送在飞 ${inflight}、排队 ${queued}（gen/mesh/light）`;
    else backlogNote = '流送收尾无积压（在飞 0、排队 0）';
  }
  return { segment, backlogNote, gpuMsP50: gpu, cpuMsP50: cpu };
}

// 同轴（同世界同模式）已测画质排名：先按 idle fps 中位，其次 idle p50 帧时间；含当前格自身。
function axisRanking(cell, measured) {
  const axis = measured.filter(x => x.world === cell.world && x.gamemode === cell.gamemode);
  axis.sort((a, b) => {
    const fa = a.aggregate?.idle?.fps?.median ?? -1;
    const fb = b.aggregate?.idle?.fps?.median ?? -1;
    if (fb !== fa) return fb - fa;
    return (a.aggregate?.idle?.p50Ms?.median ?? Infinity) - (b.aggregate?.idle?.p50Ms?.median ?? Infinity);
  });
  return axis;
}

function bestConfigSuggestion(cell, measured) {
  const axis = axisRanking(cell, measured);
  if (axis.length <= 1) return '同轴其它画质未测，暂无法给档位建议；待 24 格补齐后按画质梯位回填。';
  const best = axis[0];
  const bestIdle = best.aggregate?.idle;
  const bestStat = `idle fps 中位 ${fmt(bestIdle?.fps?.median)}，GPU p50 ${fmt(bestIdle?.gpuMsP50?.median, 2)}ms，CPU p50 ${fmt(bestIdle?.cpuMsP50?.median, 2)}ms`;
  if (best.quality === cell.quality) {
    return `当前 q${cell.quality} 已是同轴已测最优（${bestStat}）；未达 ${TARGET_FPS} 非降档可解，瓶颈见归因，受限场景以 walk/fly 为准。`;
  }
  return `同轴已测最优为 q${best.quality}（${bestStat}）；本格可对照该档定位画质开销，受限场景以 walk/fly 为准。`;
}

// ----------------------------------------------------------------------------
// 载入定稿格
// ----------------------------------------------------------------------------
// 把 cell JSON 的聚合/轮次字段填进 entry（定稿与临时进行中格共用）。
function parseCellJson(entry, cellJson) {
  const firstRound = cellJson.rounds?.[0] ?? null;
  entry.caliber = cellJson.caliber ?? null;
  entry.backend = cellJson.backend ?? firstRound?.backend ?? null;
  entry.renderer = cellJson.renderer ?? firstRound?.renderer ?? null;
  entry.environment = cellJson.environment ?? firstRound?.environment ?? null;
  entry.gamemodeApplied = cellJson.gamemodeApplied ?? firstRound?.gamemodeApplied ?? null;
  entry.interference = cellJson.guardrail?.interference ?? 'no';
  entry.reruns = cellJson.guardrail?.reruns ?? null;
  entry.unstableMotions = cellJson.guardrail?.unstableMotions ?? [];
  entry.cleanRoundCount = cellJson.guardrail?.cleanRoundCount ?? cellJson.rounds?.length ?? null;
  entry.totalRounds = cellJson.rounds?.length ?? null;
  const badFromHealth = (cellJson.health?.badRounds ?? []).map(b => ({ round: b.round, issues: b.issues }));
  const badFromRounds = (cellJson.rounds ?? []).filter(r => (r.healthIssues ?? []).length)
    .map(r => ({ round: r.round, issues: r.healthIssues }));
  entry.badRounds = badFromHealth.length ? badFromHealth : badFromRounds;
  entry.rawRounds = (cellJson.rounds ?? []).map(r => ({
    round: r.round,
    finishedAt: r.finishedAt ?? null,
    gamemodeApplied: r.gamemodeApplied ?? null,
    issues: r.healthIssues ?? [],
    probeExitCode: r.probeExitCode ?? null,
  }));

  for (const motion of MOTIONS) {
    const agg = cellJson.aggregate?.[motion];
    if (!agg) { entry.motions[motion] = { missing: true }; continue; }
    const gfx = agg.gfx ?? {};
    const g = agg.gapsMax?.at(-1) ?? {};
    const rounds = (cellJson.rounds ?? []).map(r => {
      const m = r.motions?.[motion] ?? {};
      return {
        round: r.round,
        fps: m.fps ?? null,
        p50Ms: m.p50Ms ?? null,
        p95Ms: m.p95Ms ?? null,
        p99Ms: m.p99Ms ?? null,
        low1PctFps: m.low1PctFps ?? null,
        overBudgetRatio: m.overBudgetRatio ?? null,
        gpuMsP50: m.gpuMsP50 ?? null,
        cpuMsP50: m.cpuMsP50 ?? null,
        issues: r.healthIssues ?? [],
      };
    });

    const attribution = attribute(agg);
    const fpsMed = agg.fps?.median ?? null;
    const pass90 = fpsMed != null && fpsMed >= TARGET_FPS;
    const geomUnavailable = !gfx.note || /未暴露|不可分|清零/.test(gfx.note);

    entry.motions[motion] = {
      missing: false,
      fps: { median: fpsMed, min: agg.fps?.min ?? null, max: agg.fps?.max ?? null },
      p50Ms: agg.p50Ms?.median ?? null,
      p95Ms: agg.p95Ms?.median ?? null,
      p99Ms: agg.p99Ms?.median ?? null,
      low1PctFps: agg.low1PctFps?.median ?? null,
      overBudgetRatio: agg.overBudgetRatio?.median ?? null,
      gpuMsP50: attribution.gpuMsP50,
      cpuMsP50: attribution.cpuMsP50,
      gaps: {
        dataPending: g.dataPending ?? null,
        meshPending: g.meshPending ?? null,
        emptyHandled: g.emptyHandled ?? null,
        meshBuiltNotShown: g.meshBuiltNotShown ?? null,
        lodFarHandled: g.lodFarHandled ?? null,
      },
      geometry: {
        triangles: geomUnavailable ? null : gfx.trianglesAvgMedian ?? null,
        drawCalls: geomUnavailable ? null : gfx.drawCallsAvgMedian ?? null,
        trianglesAvailability: geomUnavailable ? '后端未暴露（WebGPU 逐帧计数器在只读采样时点被异步编码后清零）' : 'measured',
        drawCallsAvailability: geomUnavailable ? '后端未暴露（同上）' : 'measured',
        callsCumulativeAvgMedian: gfx.callsCumulativeAvgMedian != null ? Math.round(gfx.callsCumulativeAvgMedian) : null,
      },
      memory: {
        geometries: gfx.geometries ?? null,
        textures: gfx.textures ?? null,
        jsHeapUsedMax: gfx.jsHeapUsedMax ?? null,
        jsHeapLimit: gfx.jsHeapLimit ?? null,
        wasmHeap: gfx.wasmHeap ?? '未暴露（探针无只读接口）',
        gpuMemory: gfx.gpuMemory ?? '未暴露（浏览器无只读接口）',
      },
      streamBacklogFinal: agg.streamBacklogFinal ?? [],
      pass90,
      measuredMaxFps: agg.fps?.max ?? null,
      attribution: attribution.segment,
      backlogNote: attribution.backlogNote,
      bestConfig: null, // 待同轴定稿格载入后回填
      rounds,
    };
  }
}

async function loadCells() {
  const progress = await readJson(PROGRESS_FILE) ?? { completed: {}, current: null, failed: {} };
  const completedSet = new Set(Object.keys(progress.completed ?? {}));
  const failedMap = progress.failed ?? {};
  const currentKey = progress.current?.key ?? null;
  const cells = buildCells();
  const out = [];

  for (const cell of cells) {
    const key = cellKey(cell);
    const cellJson = await readJson(path.join(CELL_DIR, `${key}.json`));
    const entry = {
      key, ...cell,
      status: 'pending',
      provisional: false,
      reason: null,
      caliber: null, backend: null, renderer: null, environment: null,
      gamemodeApplied: null,
      interference: null, reruns: null, unstableMotions: [], cleanRoundCount: null, totalRounds: null, badRounds: [],
      motions: {},
      rawRounds: [],
    };

    if (failedMap[key]) {
      entry.status = 'failed';
      entry.reason = `主控记录失败：${String(failedMap[key]).slice(0, 200)}`;
    } else if (cellJson?.aggregate) {
      if (completedSet.has(key)) {
        entry.status = 'measured';
      } else if (key === currentKey) {
        entry.status = 'in-progress';
        entry.provisional = true;
        entry.reason = `量测进行中（第 ${progress.current.round ?? '?'} 轮，${progress.current.state ?? 'running'}）；现有聚合为临时轮次结果，非定稿`;
      } else {
        entry.status = 'in-progress';
        entry.provisional = true;
        entry.reason = '存在临时 cell JSON 但未进入 completed 清单，定稿尚未落盘；数字为临时聚合';
      }
      parseCellJson(entry, cellJson);
    } else if (key === currentKey) {
      entry.status = 'in-progress';
      entry.reason = `轮次进行中（第 ${progress.current.round ?? '?'} 轮，${progress.current.state ?? 'running'}），定稿 cell JSON 尚未落盘`;
    } else {
      entry.status = 'pending';
      entry.reason = '主控尚未跑到该格；无 cell JSON 与轮次结果';
    }
    out.push(entry);
  }

  // 同轴排名/最优档建议只取定稿已测格；临时进行中格不参与排名。
  const measured = out.filter(e => e.status === 'measured');
  for (const e of out) {
    if (e.status !== 'measured') continue;
    for (const motion of MOTIONS) {
      const m = e.motions[motion];
      if (m && !m.missing) m.bestConfig = bestConfigSuggestion(e, measured, m);
    }
  }
  return { entries: out, progress };
}

// ----------------------------------------------------------------------------
// Markdown 渲染
// ----------------------------------------------------------------------------
function motionRow(e, motion) {
  const m = e.motions[motion];
  if (!m || m.missing) return `| ${motion} | — | — | — | — | — | — | — | — | — | — | — | 未测 | 无该场景采样 |`;
  const geom = m.geometry.trianglesAvailability.startsWith('后端未暴露')
    ? `三角面 未暴露 / DC 未暴露（累计 calls 旁证 ${m.geometry.callsCumulativeAvgMedian ?? '—'}）`
    : `三角面 ${m.geometry.triangles} / DC ${m.geometry.drawCalls}`;
  const mem = `geo ${m.memory.geometries ?? '—'} · tex ${m.memory.textures ?? '—'} · JS堆 ${mb(m.memory.jsHeapUsedMax)} · WASM ${m.memory.wasmHeap} · 显存 ${m.memory.gpuMemory}`;
  const gaps = `${m.gaps.dataPending}/${m.gaps.meshPending}/${m.gaps.emptyHandled}/${m.gaps.meshBuiltNotShown}`;
  const verdict = m.pass90 ? `达标 ≥${TARGET_FPS}` : `未达 ${TARGET_FPS}`;
  let attr;
  if (e.provisional) attr = `临时数据，非定稿；${m.attribution ?? '—'}`;
  else if (m.pass90) attr = '—';
  else attr = `${m.attribution}；${m.bestConfig}`;
  return `| ${motion} | ${fmt(m.fps.median)} [${fmt(m.fps.min)}–${fmt(m.fps.max)}] | ${fmt(m.p50Ms, 1)} | ${fmt(m.p95Ms, 1)} | ${fmt(m.p99Ms, 1)} | ${fmt(m.low1PctFps)} | ${fmtPct(m.overBudgetRatio)} | ${fmt(m.gpuMsP50, 2)} | ${fmt(m.cpuMsP50, 2)} | ${gaps} | ${geom} | ${mem} | ${verdict} | ${attr} |`;
}

const STATUS_LABEL = { measured: '已测', 'in-progress': '进行中', failed: '失败', pending: '未测' };

function renderMd(entries, progress) {
  const measured = entries.filter(e => e.status === 'measured').length;
  const inProgress = entries.filter(e => e.status === 'in-progress').length;
  const failed = entries.filter(e => e.status === 'failed').length;
  const pending = entries.filter(e => e.status === 'pending').length;
  const interferenceCount = entries.filter(e => e.interference === 'yes').length;
  const lines = [];
  lines.push('# 2K@90 矩阵汇总表（自动生成，勿手改数字）');
  lines.push('');
  lines.push(`- 生成时间：${new Date().toISOString()}`);
  lines.push(`- 矩阵规模：${entries.length} 格（${WORLDS.join(' / ')} × ${GAMEMODES.join(' / ')} × q${QUALITIES.join('/q')}）；场景 idle / walk / fly`);
  lines.push(`- 定稿已测 **${measured}** 格；进行中 **${inProgress}**；失败 **${failed}**；未跑到 **${pending}**。` +
    `其中 interference=yes **${interferenceCount}** 格（外源负载干扰，原始各轮值保留在 matrix.json，未取中位掩盖）`);
  lines.push(`- 帧预算 ${BUDGET_MS.toFixed(2)}ms（${TARGET_FPS}Hz vsync 口径）；达标判定：呈现 FPS 中位 ≥ ${TARGET_FPS}`);
  lines.push(`- 固定项：RD=${FIXED.rd}，FOV=${FIXED.fov}，seed=${FIXED.seed}，DRS=off（renderScale=1），视口 2560×1440，预热 ${FIXED.warmMs}ms / 采样 ${FIXED.sampleMs}ms`);
  lines.push('- 几何口径：本批 WebGPU 后端逐帧三角面 / draw call 在只读采样时点被异步编码后清零，标「未暴露」；`callsCumulative` 为累计渲染调用旁证，不等于逐帧 draw call。');
  lines.push('- 内存口径：WASM 线性堆与 GPU 显存浏览器无只读接口，记「未暴露」；JS 堆取自 `performance.memory`。');
  lines.push('');

  // 24 格汇总表
  lines.push('## A. 24 格汇总');
  lines.push('');
  lines.push('| 世界 | 模式 | 画质 | 后端 | 口径 | 护栏 | 干净/总轮次 | 坏轮 | 最弱场景 FPS 中位 | 状态/达标 | 归因摘要 |');
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|');
  for (const e of entries) {
    if (e.status !== 'measured' && !e.provisional) {
      lines.push(`| ${e.world} | ${e.gamemode} | q${e.quality} | — | — | — | — | — | — | ${STATUS_LABEL[e.status]} | ${e.reason} |`);
      continue;
    }
    const motionFps = MOTIONS.map(m => e.motions[m]?.fps?.median).filter(v => typeof v === 'number');
    const worst = motionFps.length ? Math.min(...motionFps) : null;
    const worstMotion = MOTIONS.find(m => e.motions[m]?.fps?.median === worst);
    const attrShort = e.motions[worstMotion]?.attribution ?? '—';
    const bad = e.badRounds.length;
    const verdict = e.provisional
      ? `进行中（临时）`
      : (motionFps.every(v => v >= TARGET_FPS) ? '达标' : '未达');
    lines.push(`| ${e.world} | ${e.gamemode} | q${e.quality} | ${e.backend ?? '—'} | ${e.caliber ?? '—'} | ${e.interference === 'yes' ? 'interference=yes' : 'clean'} | ${e.cleanRoundCount}/${e.totalRounds} | ${bad} | ${worstMotion} ${fmt(worst)}${e.provisional ? '（临时）' : ''} | ${verdict} | ${attrShort} |`);
  }
  lines.push('');

  // 逐场景明细
  lines.push('## B. 逐场景明细（每格 × idle/walk/fly）');
  lines.push('');
  lines.push('缺口四分类顺序：dataPending / meshPending / emptyHandled / meshBuiltNotShown。');
  lines.push('');
  for (const world of WORLDS) {
    lines.push(`### B.${WORLDS.indexOf(world) + 1} ${world}`);
    lines.push('');
    for (const gamemode of GAMEMODES) {
      for (const quality of QUALITIES) {
        const e = entries.find(x => x.world === world && x.gamemode === gamemode && x.quality === quality);
        const tag = e.status === 'measured' ? '' : ` —— ${STATUS_LABEL[e.status]}：${e.reason}`;
        lines.push(`**${e.key}**${tag}`);
        lines.push('');
        if (e.status !== 'measured' && !e.provisional) {
          lines.push('| 场景 | FPS 中位[区间] | p50 ms | p95 ms | p99 ms | 1%low fps | >11.1ms | GPU p50 ms | CPU p50 ms | 缺口 | 几何 | 内存 | 判定 | 归因 / 建议 |');
          lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
          lines.push(`| idle/walk/fly | 未测 | — | — | — | — | — | — | — | — | — | — | 未测 | 无采样 |`);
          lines.push(''); continue;
        }
        lines.push('| 场景 | FPS 中位[区间] | p50 ms | p95 ms | p99 ms | 1%low fps | >11.1ms | GPU p50 ms | CPU p50 ms | 缺口 | 几何 | 内存 | 判定 | 归因 / 建议 |');
        lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
        for (const motion of MOTIONS) lines.push(motionRow(e, motion));
        lines.push('');
      }
    }
  }

  // 未测/进行中/失败清单
  const missing = entries.filter(e => e.status !== 'measured');
  lines.push('## C. 未测格清单（进行中 / 失败 / 未跑到）');
  lines.push('');
  if (!missing.length) lines.push('无。');
  else for (const e of missing) lines.push(`- \`${e.key}\`【${STATUS_LABEL[e.status]}】：${e.reason}`);
  lines.push('');
  return lines.join('\n');
}

// ----------------------------------------------------------------------------
// 主流程
// ----------------------------------------------------------------------------
const { entries, progress } = await loadCells();
const count = s => entries.filter(e => e.status === s).length;
const measured = count('measured');

const matrix = {
  generatedAt: new Date().toISOString(),
  fixed: FIXED,
  targetFps: TARGET_FPS,
  budgetMs: BUDGET_MS,
  progress: { completed: Object.keys(progress.completed ?? {}), current: progress.current ?? null, failed: progress.failed ?? {} },
  summary: {
    total: entries.length,
    measured,
    inProgress: count('in-progress'),
    failed: count('failed'),
    pending: count('pending'),
    unmeasured: entries.length - measured,
    interference: entries.filter(e => e.interference === 'yes').map(e => e.key),
  },
  cells: Object.fromEntries(entries.map(e => [e.key, e])),
};

await fs.mkdir(MATRIX_DIR, { recursive: true });
await fs.writeFile(OUT_JSON, JSON.stringify(matrix, null, 2));
await fs.writeFile(OUT_MD, renderMd(entries, progress));

console.log(`[report] 定稿已测 ${measured}/${entries.length}；进行中 ${count('in-progress')}，失败 ${count('failed')}，未跑到 ${count('pending')}`);
console.log(`[report] 矩阵 JSON: ${path.relative(root, OUT_JSON)}`);
console.log(`[report] 汇总 MD:   ${path.relative(root, OUT_MD)}`);
if (has('--rebuild')) console.log('[report] --rebuild：已从磁盘现有 JSON 重建（未启动浏览器）');
