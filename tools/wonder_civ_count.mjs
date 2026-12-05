// 奇观世界「非自然造物」可复算计数：把每个结构 stamp 在一张空白区块上重放，
// 只统计结构自身写入的非空气方块（不混入地形），按区块去重后汇总。
//
// 用法：
//   node tools/wonder_civ_count.mjs --radius=2048 --min=100000 --out=test/artifacts/wonder-count.json
//   node tools/wonder_civ_count.mjs --radius=4096 --seed=1337
//
// 枚举 / 过滤规则（口径不变式）：
//   * 对每类结构 d，先按世界窗口 [普查圆心 ± (RADIUS + d.ext)] 反推 cell 索引区间枚举候选格；
//     再用同一 reach = RADIUS + d.ext 做距离过滤：中心到圆心水平欧氏距离 ≤ reach 才入选。
//   * 不变式：枚举候选集 ⊇ 过滤后入选集。旧版枚举窗口只按 RADIUS 展开，会漏掉落在
//     (RADIUS, RADIUS + d.ext] 环带内的站点；现版枚举与过滤使用同一 reach，环带不再漏。
//   * 中心坐标落在其所属 cell 槽位内（x ∈ [rx*cell, rx*cell+cell)，z 同理），故上述窗口足够覆盖。
//   * 本口径不要求 ext ≤ cell：ext > cell 的类型（如 seraph：cell=448、ext=474）由加宽枚举窗口
//     正常覆盖；正确性只依赖「枚举窗口半径 = 过滤阈值 = RADIUS + d.ext」，与 ext/cell 大小无关。
//
// 指标口径（三项分开报告，不混成一个数）：
//   * sites：入选（通过距离过滤）的结构实例数。
//   * generatedInstances：入选实例中，独立 stamp 后至少写入 1 个非空气方块的实例数；
//     只清场（写空气）而未留下非空气方块的实例不计入。
//   * uniqueNonNaturalBlocks：逐区块 union 去重后的唯一非空气方块数（同一区块内跨类型/跨站点重叠只算一次）。
//   * independentStampBlocks：各实例独立 stamp 不去重求和，仅作展示口径，不替代去重总数。
//   * 只统计奇观世界（banner world=fantasy）；不含玩家手改、宝箱/实体等非方块内容。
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
const RADIUS = Math.max(256, Number(arg('radius', '2048')) | 0);
const MIN = Math.max(0, Number(arg('min', '100000')) | 0);
const SEED = Number(arg('seed', '1337')) | 0;
const OUT = path.resolve(root, arg('out', 'test/artifacts/wonder-count.json'));
const CELL = 16, H = 512;

const tmpDir = path.join(root, 'node_modules', '.tmp');
fs.mkdirSync(tmpDir, { recursive: true });
const entry = path.join(tmpDir, `.wonder_count_entry.${process.pid}.ts`);
fs.writeFileSync(entry, `
import { STRUCTURES, wonderSpawnAnchor } from '../../src/worldgen';
export { STRUCTURES, wonderSpawnAnchor };
`);
const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({
  input: { wonder_count: entry },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const banner = `
globalThis.location = new URL('http://localhost/?world=fantasy&seed=${SEED}');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
try { globalThis.navigator = globalThis.navigator || { hardwareConcurrency: 4 }; } catch (e) { /* Node 21+ */ }
`;
const out = await built.generate({ format: 'esm', banner });
const bundlePath = path.join(tmpDir, `.wonder_count.${process.pid}.mjs`);
fs.writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);
const { STRUCTURES } = M;
if (!Array.isArray(STRUCTURES)) throw new Error('STRUCTURES 导出失败');

const anchor = M.wonderSpawnAnchor(8.5, 8.5);
const cxWorld = anchor ? anchor.x : 0;
const czWorld = anchor ? anchor.z : 0;

// 类型目录快照（随报告输出，便于复核口径；extGtCell 标记 ext > cell 的类型）。
const typeTable = STRUCTURES.map((d) => ({
  name: d.name, cell: d.cell, ext: d.ext, margin: d.margin, extGtCell: d.ext > d.cell,
}));

// chunkKey -> 该区块内需要重放的结构实例
const chunkJobs = new Map();
const perType = new Map();
let sites = 0;
for (const d of STRUCTURES) {
  // 枚举窗口与距离过滤使用同一 reach = RADIUS + d.ext，保证枚举集 ⊇ 入选集（环带不漏）。
  const reach = RADIUS + d.ext;
  const r0x = Math.floor((cxWorld - reach) / d.cell), r1x = Math.floor((cxWorld + reach) / d.cell);
  const r0z = Math.floor((czWorld - reach) / d.cell), r1z = Math.floor((czWorld + reach) / d.cell);
  let count = 0;
  for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
    const s = d.center(rx, rz);
    if (!s) continue;
    if (Math.hypot(s.x - cxWorld, s.z - czWorld) > reach) continue;
    count++; sites++;
    const bx0 = Math.floor((s.x - d.ext) / CELL), bx1 = Math.floor((s.x + d.ext) / CELL);
    const bz0 = Math.floor((s.z - d.ext) / CELL), bz1 = Math.floor((s.z + d.ext) / CELL);
    for (let cz = bz0; cz <= bz1; cz++) for (let cx = bx0; cx <= bx1; cx++) {
      // 只保留与结构包围盒确有交集的区块（stamp 自身还会再裁剪一次）
      const kx0 = cx * CELL, kx1 = kx0 + CELL - 1, kz0 = cz * CELL, kz1 = kz0 + CELL - 1;
      if (kx1 < s.x - d.ext || kx0 > s.x + d.ext || kz1 < s.z - d.ext || kz0 > s.z + d.ext) continue;
      const key = `${cx},${cz}`;
      let arr = chunkJobs.get(key);
      if (!arr) { arr = []; chunkJobs.set(key, arr); }
      arr.push([d, s]);
    }
  }
  perType.set(d.name, { sites: count, blocks: 0 });
}

// 每两个 u16 合成一个 u32 读取，减少全高区块扫描的循环次数；逐半字判断，口径不变。
function countNonAir(data) {
  const words = new Uint32Array(data.buffer, data.byteOffset, data.byteLength >>> 2);
  let n = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w === 0) continue;
    if ((w & 0xffff) !== 0) n++;
    if ((w >>> 16) !== 0) n++;
  }
  return n;
}

// 逐区块重放：一张空白 u16 区块，多个结构按 stamp 顺序叠加；只统计非空气。
const data = new Uint16Array(CELL * H * CELL);
let total = 0;
let done = 0;
for (const [key, jobs] of chunkJobs) {
  const [cx, cz] = key.split(',').map(Number);
  data.fill(0);
  // 去重同一结构实例（同一区块可能被重复登记）
  const seen = new Set();
  for (const [d, s] of jobs) {
    const sig = `${d.name}:${s.x},${s.z}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    d.stamp(data, cx, cz, s);
  }
  const n = countNonAir(data);
  total += n;
  // 把本区块数量摊回各结构类型：按结构包围盒粗分，避免重复计数时的归属争议，
  // 这里只做展示用估算；总量以逐区块去重后的 total 为准。
  for (const [d] of jobs) perType.get(d.name).blocks += 0; // 保留字段
  done++;
  if (done % 2000 === 0) process.stderr.write(`[count] ${done}/${chunkJobs.size} chunks...\n`);
}

// 每类结构的独立写入量（不去重，便于看内容量；与总数口径分开标注）。
// 同时统计 generated：该实例在其包围盒区块内独立 stamp 后，是否至少留下 1 个非空气方块。
const solo = new Map();
for (const d of STRUCTURES) {
  const reach = RADIUS + d.ext; // 枚举窗口与过滤同一 reach（环带不漏）
  const r0x = Math.floor((cxWorld - reach) / d.cell), r1x = Math.floor((cxWorld + reach) / d.cell);
  const r0z = Math.floor((czWorld - reach) / d.cell), r1z = Math.floor((czWorld + reach) / d.cell);
  let blocks = 0, nSites = 0, generated = 0;
  const local = new Uint16Array(CELL * H * CELL);
  for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
    const s = d.center(rx, rz);
    if (!s) continue;
    if (Math.hypot(s.x - cxWorld, s.z - czWorld) > reach) continue;
    nSites++;
    let wrote = false;
    const bx0 = Math.floor((s.x - d.ext) / CELL), bx1 = Math.floor((s.x + d.ext) / CELL);
    const bz0 = Math.floor((s.z - d.ext) / CELL), bz1 = Math.floor((s.z + d.ext) / CELL);
    for (let cz = bz0; cz <= bz1; cz++) for (let cx = bx0; cx <= bx1; cx++) {
      local.fill(0);
      d.stamp(local, cx, cz, s);
      const n = countNonAir(local);
      blocks += n;
      if (n > 0) wrote = true;
    }
    if (wrote) generated++;
  }
  solo.set(d.name, { sites: nSites, blocks, generated });
}

const rows = [];
const seenTypes = new Set();
for (const d of STRUCTURES) {
  if (seenTypes.has(d.name)) continue;
  seenTypes.add(d.name);
  const s = solo.get(d.name) ?? { sites: 0, blocks: 0, generated: 0 };
  rows.push({ kind: d.name, sites: s.sites, blocks: s.blocks, generated: s.generated });
}
rows.sort((a, b) => b.blocks - a.blocks);
const civKinds = new Set(['aurelian', 'voidchoir', 'mycelia', 'prism', 'titan', 'jovian', 'seraph', 'cloudreef']);
const civBlocks = rows.filter((r) => civKinds.has(r.kind)).reduce((a, r) => a + r.blocks, 0);
const civSites = rows.filter((r) => civKinds.has(r.kind)).reduce((a, r) => a + r.sites, 0);
const generatedInstances = rows.reduce((a, r) => a + r.generated, 0);
const report = {
  seed: SEED, radius: RADIUS, center: { x: Math.round(cxWorld), z: Math.round(czWorld) },
  uniqueChunks: chunkJobs.size, sites,
  generatedInstances,
  uniqueNonNaturalBlocks: total,
  independentStampBlocks: rows.reduce((a, r) => a + r.blocks, 0),
  civSites, civBlocks,
  minRequired: MIN, passed: total >= MIN,
  methodology: {
    centerRaw: { x: cxWorld, z: czWorld },
    enumerationRule: 'per type d: enumerate the cell-index window covering world window [center ± (RADIUS + d.ext)]',
    filterRule: 'keep a site iff hypot(site.x - center.x, site.z - center.z) <= RADIUS + d.ext; enumeration and filter use the same reach',
    invariants: [
      'enumerated candidate set ⊇ filtered selected set (no annulus miss in (RADIUS, RADIUS + d.ext])',
      'each center lies inside its own cell slot (x ∈ [rx*cell, rx*cell+cell), z likewise)',
      'no ext <= cell requirement: ext > cell types (e.g. seraph cell=448 ext=474) are covered by the widened window; correctness depends only on enumeration reach == filter threshold',
    ],
    typeTable,
  },
  rows,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
if (!report.passed) {
  console.error(`[count] FAIL: ${total} < ${MIN}`);
  process.exit(1);
}
