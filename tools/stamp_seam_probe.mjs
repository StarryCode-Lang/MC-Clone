// 结构盖章「区块边缘漏 stamp（竖直接缝）」探针。
//
// 背景：src/worldgen.ts stampStructures() 枚举候选 cell 时用 d.ext 作环形半径，
// 随后又用 d.margin（±不等值四元组）过滤“该站点是否影响本区块”。margin 正/负
// 偏移经常大于 ext（例 ruins margin[1]=42 > ext=24），落在 margin  fringe 内、
// 但 ext 环覆盖不到的站点会被漏盖，表现为跨区块竖直接缝。
//
// 三层审计：
//   1. 真实站点模型审计（站点视角）：对扫描范围内每个真实站点，按 margin 推出
//      “应当受其影响的区块集合”，分别用旧公式（ext 环）与修正公式（按轴 margin
//      reach）判断站点 cell 是否被枚举到；旧公式漏掉的站点-区块对逐站点重放盖章，
//      统计漏掉的方块数与坐标样例。
//   2. 确定性缝隙夹具（fixture）：对每个类型在合成缝隙窗口内放置一个受控站点，
//      走真实 stamp 函数重放，验证旧公式确实丢弃、修正公式覆盖；用于在真实种子
//      尚未触发 latent 缺陷时，确定性地复现缺陷机制并给出方块级证据。夹具站点坐标
//      与普通真实站点分开标注（fixture: true）。
//   3. 端到端生产奇偶审计：抽样区块先跑生产管线 genChunkData() 得 P；再在 P 副本上
//      按修正枚举重放全部结构盖章得 Q；逐位对比 16×16×512 数据区：
//        missing   = Q 有方块而 P 没有（生产漏盖）
//        extra     = P 有方块而 Q 没有（生产多盖 / 参考集漏掉，应为 0）
//        valueDiff = 两侧都非空但方块 ID 不同（应为 0）
//
// 用法（一条命令重跑）：
//   node tools/stamp_seam_probe.mjs --tag=pre-fix  --out=test/artifacts/seams/seam-pre-fix.json
//   node tools/stamp_seam_probe.mjs --tag=post-fix --out=test/artifacts/seams/seam-post-fix.json
//   可选：--seeds=1337,20261204,777 --worlds=fantasy,natural --radius=1536 --step=8
//
// 口径：
//   * 只审计结构盖章通道；地形/树木/矿脉是区块局部确定性输出，两侧一致，不参与对比。
//   * 参考重放逐位复刻 stampStructures 的门控：出生点 220 格保护、margin 过滤、
//     文明净空（civAirspaceAt）抑制；盖章顺序与 STRUCTURES 表序一致。
//   * 不修改任何历史基线；输出只写 --out 指定路径。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const argv = process.argv.slice(2);
const arg = (name, def) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : def;
};
const SEEDS = arg('seeds', '1337,20261204,777').split(',').map((s) => Number(s) | 0);
const WORLDS = arg('worlds', 'fantasy,natural').split(',').filter(Boolean);
const RADIUS = Math.max(256, Number(arg('radius', '1536')) | 0);
const GRID_STEP = Math.max(1, Number(arg('step', '8')) | 0);
const TAG = arg('tag', 'report');
const OUT = path.resolve(root, arg('out', `test/artifacts/seams/seam-${TAG}.json`));

const CELL = 16, H = 512, LAYER = CELL * CELL;

// —— 打包 TS 侧入口（与 wonder_civ_bbox.mjs / wonder_site_census.mjs 同方案）——
const tmpDir = path.join(root, 'node_modules', '.tmp');
fs.mkdirSync(tmpDir, { recursive: true });
const entry = path.join(tmpDir, `.stamp_seam_entry.${process.pid}.ts`);
fs.writeFileSync(entry, `
import { STRUCTURES, genChunkData, setWorldGenContext, SPAWN, stampScaleCue, CIV_DISABLED, heightAt } from '../../src/worldgen';
import { CIV_STRUCTURES, civAirspaceAt } from '../../src/wonder_civ';
export { STRUCTURES, genChunkData, setWorldGenContext, SPAWN, stampScaleCue, CIV_DISABLED, heightAt, CIV_STRUCTURES, civAirspaceAt };
`);
const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({
  input: { stamp_seam: entry },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const banner = `
globalThis.location = new URL('http://localhost/?world=fantasy&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
try { globalThis.navigator = globalThis.navigator || { hardwareConcurrency: 4 }; } catch (e) { /* Node 21+ */ }
`;
const out = await built.generate({ format: 'esm', banner });
const bundlePath = path.join(tmpDir, `.stamp_seam.${process.pid}.mjs`);
fs.writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);

const { STRUCTURES, CIV_STRUCTURES } = M;
const civSet = new Set(CIV_STRUCTURES);
// 与 worldgen.ts AIRSPACE_KEEP / SCALE_CUE_KINDS 保持一致（审计侧副本，不参与生产）。
const AIRSPACE_KEEP = new Set(['giza', 'babel', 'cathedral', 'pantheon', 'colosseum']);
const SCALE_CUE_KINDS = new Set([
  'citadel', 'colossus', 'wonder', 'ziggurat', 'continent', 'crystal',
  'giza', 'babel', 'gardens', 'obelisk', 'parthenon', 'pantheon', 'colosseum', 'aqueduct', 'helios',
  'cathedral', 'greatwall', 'skycastle', 'windmills', 'lighthouse', 'factory', 'bridge', 'airship',
  'megatower', 'elevator', 'orbital', 'inverted',
  'aurelian', 'voidchoir', 'mycelia', 'prism', 'titan', 'jovian', 'seraph',
]);

// —— 枚举区间公式 ——
// 旧（生产缺陷公式）：ext 对称环。
function oldRange(d, bx0, bz0) {
  return {
    r0x: Math.floor((bx0 - d.ext) / d.cell), r1x: Math.floor((bx0 + CELL + d.ext) / d.cell),
    r0z: Math.floor((bz0 - d.ext) / d.cell), r1z: Math.floor((bz0 + CELL + d.ext) / d.cell),
  };
}
// 修正（参考公式）：按轴取 reach，负向 max(ext, -margin[0/2])，正向 max(ext, margin[1/3])。
// 严禁写成对称值：margin 四元组 ±不等，各轴独立。
function fixedRange(d, bx0, bz0) {
  const rxNeg = Math.max(d.ext, -d.margin[0]), rxPos = Math.max(d.ext, d.margin[1]);
  const rzNeg = Math.max(d.ext, -d.margin[2]), rzPos = Math.max(d.ext, d.margin[3]);
  return {
    r0x: Math.floor((bx0 - rxNeg) / d.cell), r1x: Math.floor((bx0 + CELL + rxPos) / d.cell),
    r0z: Math.floor((bz0 - rzNeg) / d.cell), r1z: Math.floor((bz0 + CELL + rzPos) / d.cell),
  };
}
const inRange = (r, rx, rz) => rx >= r.r0x && rx <= r.r1x && rz >= r.r0z && rz <= r.r1z;

// 与 stampStructures 一致的站点门控（margin 过滤 + 出生点保护；文明净空按区块前置）。
function gatePass(d, s, cx, cz) {
  const bx0 = cx * CELL, bz0 = cz * CELL;
  if (Math.hypot(s.x - M.SPAWN.x, s.z - M.SPAWN.z) < 220) return false;
  if (s.x < bx0 + d.margin[0] || s.x > bx0 + d.margin[1] || s.z < bz0 + d.margin[2] || s.z > bz0 + d.margin[3]) return false;
  return true;
}

function countNonzero(data) {
  let n = 0;
  for (let i = 0; i < data.length; i++) if (data[i] !== 0) n++;
  return n;
}

// 在空白缓冲上重放单个站点盖章（含体量参照装置，与生产一致）。
function stampSite(data, d, cx, cz, s) {
  d.stamp(data, cx, cz, s);
  if (SCALE_CUE_KINDS.has(d.name)) M.stampScaleCue(data, cx, cz, s, d.ext);
}

// 参考重放：对一个区块缓冲按修正枚举盖全部结构（门控/顺序复刻生产）。
// 返回访问过的站点键集合；重复访问即违约（同一站点不得在同一区块盖两次）。
function referenceStampChunk(data, cx, cz) {
  const bx0 = cx * CELL, bz0 = cz * CELL;
  const civClear = !M.CIV_DISABLED && M.civAirspaceAt(bx0 + 8, bz0 + 8);
  const visited = new Set();
  for (const d of STRUCTURES) {
    if (civClear && !civSet.has(d) && !AIRSPACE_KEEP.has(d.name)) continue;
    const rng = fixedRange(d, bx0, bz0);
    for (let rz = rng.r0z; rz <= rng.r1z; rz++) for (let rx = rng.r0x; rx <= rng.r1x; rx++) {
      const s = d.center(rx, rz);
      if (!s) continue;
      if (!gatePass(d, s, cx, cz)) continue;
      const key = `${d.name}:${rx}:${rz}`;
      if (visited.has(key)) throw new Error(`duplicate site visit ${key}`);
      visited.add(key);
      d.stamp(data, cx, cz, s);
      if (SCALE_CUE_KINDS.has(d.name)) M.stampScaleCue(data, cx, cz, s, d.ext);
    }
  }
  return visited;
}

// 确定性夹具：枚举合成缝隙窗口内所有“旧环漏访、新区间覆盖”的候选站点-区块对。
// 返回候选列表；空数组表示该类型几何上无可达缝隙。
function findFixtureCandidates(d) {
  const { cell, margin: m } = d;
  const out = [];
  for (let cx = -3; cx <= 3; cx++) {
    const bx0 = cx * CELL;
    for (let sx = bx0 - cell; sx < bx0 + 2 * cell; sx++) {
      const cxLo = Math.ceil((sx - m[1]) / CELL), cxHi = Math.floor((sx - m[0]) / CELL);
      if (cx < cxLo || cx > cxHi) continue;
      const o = oldRange(d, bx0, 0), f = fixedRange(d, bx0, 0);
      const rx = Math.floor(sx / cell);
      if (!inRange(o, rx, 0) && inRange(f, rx, 0)) out.push({ sx, sz: Math.floor(cell / 2), cx, cz: 0 });
    }
  }
  return out;
}

const report = {
  meta: {
    tag: TAG, seeds: SEEDS, worlds: WORLDS, radius: RADIUS, gridStep: GRID_STEP,
    structureCount: STRUCTURES.length, generatedAt: new Date().toISOString(), node: process.version,
  },
  summary: {
    // 真实站点模型审计：旧公式相对修正公式漏掉的站点-区块对 / 方块
    realMissKinds: 0, realMissPairs: 0, realMissBlocks: 0,
    // 确定性夹具复现：旧公式丢弃、修正公式覆盖的受控站点方块
    fixtureKinds: 0, fixturePairs: 0, fixtureBlocks: 0, fixtureSiteBlocks: 0,
    // 端到端生产奇偶审计
    parityChunksChecked: 0, parityChunksMissing: 0, parityChunksExtra: 0, parityChunksValueDiff: 0,
    parityMissingBlocks: 0, parityExtraBlocks: 0, parityValueDiffCells: 0,
    invariantViolations: 0,
  },
  byType: [],
  fixtures: [],
  parity: { chunks: [], samples: [] },
  perWorldSeed: [],
};

function diffChunks(P, Q) {
  let missing = 0, extra = 0, valueDiff = 0;
  const missingCells = [], extraCells = [], valueDiffCells = [];
  for (let i = 0; i < P.length; i++) {
    const p = P[i], q = Q[i];
    if (q !== 0 && p === 0) { missing++; if (missingCells.length < 8) missingCells.push(i); }
    else if (p !== 0 && q === 0) { extra++; if (extraCells.length < 8) extraCells.push(i); }
    else if (p !== 0 && q !== 0 && p !== q) { valueDiff++; if (valueDiffCells.length < 8) valueDiffCells.push(i); }
  }
  return { missing, extra, valueDiff, missingCells, extraCells, valueDiffCells };
}

function idxToWorld(i, cx, cz) {
  const y = Math.floor(i / LAYER);
  const rem = i % LAYER;
  const lz = Math.floor(rem / CELL), lx = rem % CELL;
  return { wx: cx * CELL + lx, wy: y, wz: cz * CELL + lz };
}

// —— 夹具审计（与种子/世界无关：纯几何 + 真实 stamp 重放）——
for (const d of STRUCTURES) {
  const candidates = findFixtureCandidates(d);
  if (candidates.length === 0) {
    report.fixtures.push({ name: d.name, hasGap: false });
    continue;
  }
  // 锚点取 16*cell（cell 的整数倍格距）：平移后区块相对站点的相位保持不变；
  // 位置远离出生点，避开 220 格保护。区块号按局部相对关系平移（站点本就不属于
  // 被盖区块，不能由站点坐标反推区块）。
  const AX = 16 * d.cell;
  let chosen = null;
  let totalCandidatePairs = candidates.length;
  for (const fx of candidates) {
    const site = { x: AX + fx.sx, z: AX + fx.sz, h: M.heightAt(AX + fx.sx, AX + fx.sz) };
    const cx = d.cell + fx.cx, cz = d.cell + fx.cz;
    const bx0 = cx * CELL, bz0 = cz * CELL;
    const o = oldRange(d, bx0, bz0), f = fixedRange(d, bx0, bz0);
    const rx = Math.floor(site.x / d.cell), rz = Math.floor(site.z / d.cell);
    const oldHit = inRange(o, rx, rz), fixedHit = inRange(f, rx, rz);
    const data = new Uint16Array(CELL * CELL * H);
    stampSite(data, d, cx, cz, site);
    const blocks = countNonzero(data);
    // 站点自身区块重放：记录结构总规模与水平投影半径（归因用，不代表漏盖区块内方块）。
    const ownCx = Math.floor(site.x / CELL), ownCz = Math.floor(site.z / CELL);
    const own = new Uint16Array(CELL * CELL * H);
    stampSite(own, d, ownCx, ownCz, site);
    let siteBlocks = 0, reachX = 0, reachZ = 0;
    for (let i = 0; i < own.length; i++) {
      if (own[i] === 0) continue;
      siteBlocks++;
      const c = idxToWorld(i, ownCx, ownCz);
      reachX = Math.max(reachX, Math.abs(c.wx - site.x), Math.abs(c.wx - site.x - 15));
      reachZ = Math.max(reachZ, Math.abs(c.wz - site.z), Math.abs(c.wz - site.z - 15));
    }
    if (!chosen) {
      const cells = [];
      for (let i = 0; i < data.length && cells.length < 6; i++) {
        if (data[i] !== 0) cells.push({ ...idxToWorld(i, cx, cz), id: data[i] });
      }
      chosen = { site: { x: site.x, z: site.z, h: site.h }, chunk: { cx, cz }, oldHit, fixedHit,
        blocks, siteBlocks, reachX, reachZ, cells };
    }
  }
  if (chosen) {
    report.summary.fixtureKinds++; report.summary.fixturePairs++; report.summary.fixtureBlocks += chosen.blocks;
    report.summary.fixtureSiteBlocks += chosen.siteBlocks;
  }
  report.fixtures.push({
    name: d.name, hasGap: true, fixture: true, candidatePairs: totalCandidatePairs,
    writesBlocks: !!(chosen && chosen.blocks > 0), ...(chosen || {}),
  });
}

for (const world of WORLDS) {
  const fantasy = world === 'fantasy';
  for (const seed of SEEDS) {
    M.setWorldGenContext(seed, fantasy);
    const spawn = { x: M.SPAWN.x, z: M.SPAWN.z };
    const ws = { world, seed, spawn, realMissPairs: 0, realMissBlocks: 0, parityChunks: 0, parityMissing: 0, parityExtra: 0, parityValueDiff: 0 };

    // —— 1. 真实站点模型审计 ——
    const typeAcc = new Map();
    for (const d of STRUCTURES) {
      const acc = { name: d.name, cell: d.cell, ext: d.ext, margin: d.margin, pairs: 0, blocks: 0, siteBlocks: 0, sites: new Set(), chunks: new Set(), samples: [] };
      typeAcc.set(d.name, acc);
      const r0x = Math.floor((spawn.x - RADIUS) / d.cell), r1x = Math.floor((spawn.x + RADIUS) / d.cell);
      const r0z = Math.floor((spawn.z - RADIUS) / d.cell), r1z = Math.floor((spawn.z + RADIUS) / d.cell);
      for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
        const s = d.center(rx, rz);
        if (!s) continue;
        if (Math.hypot(s.x - spawn.x, s.z - spawn.z) < 220) continue;
        // margin 推出应当受影响的区块范围（与过滤边界逐位对应）。
        const cxLo = Math.ceil((s.x - d.margin[1]) / CELL), cxHi = Math.floor((s.x - d.margin[0]) / CELL);
        const czLo = Math.ceil((s.z - d.margin[3]) / CELL), czHi = Math.floor((s.z - d.margin[2]) / CELL);
        for (let cz = czLo; cz <= czHi; cz++) for (let cx = cxLo; cx <= cxHi; cx++) {
          const bx0 = cx * CELL, bz0 = cz * CELL;
          const civClear = !M.CIV_DISABLED && M.civAirspaceAt(bx0 + 8, bz0 + 8);
          if (civClear && !civSet.has(d) && !AIRSPACE_KEEP.has(d.name)) continue;
          const fr = fixedRange(d, bx0, bz0);
          if (!inRange(fr, rx, rz)) {
            // 不变量：修正公式必须覆盖所有 margin 命中的区块；违反即参考公式写错。
            report.summary.invariantViolations++;
            continue;
          }
          const orng = oldRange(d, bx0, bz0);
          if (inRange(orng, rx, rz)) continue; // 旧公式也覆盖：无漏盖
          // 旧公式漏掉：目标区块空白缓冲重放该站点，统计落入目标区块的漏盖方块；
          // 另在站点自身区块重放，记录该站点结构总规模（归属归因用）。
          const data = new Uint16Array(CELL * CELL * H);
          stampSite(data, d, cx, cz, s);
          const blocks = countNonzero(data);
          const ownCx = Math.floor(s.x / CELL), ownCz = Math.floor(s.z / CELL);
          const ownData = new Uint16Array(CELL * CELL * H);
          stampSite(ownData, d, ownCx, ownCz, s);
          const siteBlocks = countNonzero(ownData);
          acc.pairs++; acc.blocks += blocks; acc.siteBlocks += siteBlocks;
          acc.sites.add(`${s.x},${s.z}`); acc.chunks.add(`${cx},${cz}`);
          ws.realMissPairs++; ws.realMissBlocks += blocks;
          report.summary.realMissPairs++; report.summary.realMissBlocks += blocks;
          if (acc.samples.length < 5) {
            const cells = [];
            for (let i = 0; i < data.length && cells.length < 6; i++) {
              if (data[i] !== 0) cells.push({ ...idxToWorld(i, cx, cz), id: data[i] });
            }
            acc.samples.push({ site: { x: s.x, z: s.z, h: s.h }, chunk: { cx, cz }, blocks, cells });
          }
        }
      }
    }
    for (const acc of typeAcc.values()) {
      if (acc.pairs === 0) continue;
      report.byType.push({ world, seed, name: acc.name, cell: acc.cell, ext: acc.ext, margin: acc.margin,
        missedPairs: acc.pairs, missedBlocks: acc.blocks, missedSiteBlocks: acc.siteBlocks, missedSites: acc.sites.size, affectedChunks: acc.chunks.size, samples: acc.samples });
    }

    // —— 3. 端到端生产奇偶审计：抽样区块 ——
    const cx0 = Math.floor((spawn.x - RADIUS) / CELL), cx1 = Math.floor((spawn.x + RADIUS) / CELL);
    const cz0 = Math.floor((spawn.z - RADIUS) / CELL), cz1 = Math.floor((spawn.z + RADIUS) / CELL);
    for (let cz = cz0; cz <= cz1; cz += GRID_STEP) for (let cx = cx0; cx <= cx1; cx += GRID_STEP) {
      const P = M.genChunkData(cx, cz);
      const Q = P.slice();
      referenceStampChunk(Q, cx, cz);
      const diff = diffChunks(P, Q);
      ws.parityChunks++;
      report.summary.parityChunksChecked++;
      if (diff.missing > 0) { report.summary.parityChunksMissing++; ws.parityMissing += diff.missing; }
      if (diff.extra > 0) { report.summary.parityChunksExtra++; ws.parityExtra += diff.extra; }
      if (diff.valueDiff > 0) { report.summary.parityChunksValueDiff++; ws.parityValueDiff += diff.valueDiff; }
      report.summary.parityMissingBlocks += diff.missing;
      report.summary.parityExtraBlocks += diff.extra;
      report.summary.parityValueDiffCells += diff.valueDiff;
      if (diff.missing > 0 || diff.extra > 0 || diff.valueDiff > 0) {
        const entry = { world, seed, chunk: { cx, cz }, ...diff,
          missingCells: diff.missingCells.map((i) => idxToWorld(i, cx, cz)),
          extraCells: diff.extraCells.map((i) => idxToWorld(i, cx, cz)),
          valueDiffCells: diff.valueDiffCells.map((i) => idxToWorld(i, cx, cz)) };
        report.parity.chunks.push(entry);
        if (report.parity.samples.length < 20) report.parity.samples.push(entry);
      }
    }
    report.perWorldSeed.push(ws);
    console.log(`[seam] ${world} seed=${seed} realMiss(pairs=${ws.realMissPairs}, blocks=${ws.realMissBlocks}) parity(chunks=${ws.parityChunks} missing=${ws.parityMissing} extra=${ws.parityExtra} valueDiff=${ws.parityValueDiff})`);
  }
}

report.summary.realMissKinds = new Set(report.byType.map((r) => r.name)).size;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(`[seam] wrote ${path.relative(root, OUT)}`);
console.log(`[seam] SUMMARY realMiss(kinds=${report.summary.realMissKinds}, pairs=${report.summary.realMissPairs}, blocks=${report.summary.realMissBlocks}) fixture(kinds=${report.summary.fixtureKinds}, pairs=${report.summary.fixturePairs}, blocks=${report.summary.fixtureBlocks}) | parity missing=${report.summary.parityMissingBlocks} extra=${report.summary.parityExtraBlocks} valueDiff=${report.summary.parityValueDiffCells} invariantViolations=${report.summary.invariantViolations}`);

// 退出码：不变量被破坏 → 1；否则 0（漏盖计数由报告与对照基线判定，探针本身不预设期望）。
if (report.summary.invariantViolations > 0) process.exit(1);
