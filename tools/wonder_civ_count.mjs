// 奇观世界「非自然造物」可复算计数：把每个结构 stamp 在一张空白区块上重放，
// 只统计结构自身写入的非空气方块（不混入地形），按区块去重后汇总。
//
// 用法：
//   node tools/wonder_civ_count.mjs --radius=2048 --min=100000 --out=test/artifacts/wonder-count.json
//   node tools/wonder_civ_count.mjs --radius=4096 --seed=1337
//
// 口径：
//   * 只统计奇观世界（banner world=fantasy）。
//   * “非自然造物”= 结构 stamp 写入的非空气方块数；同一区块内多个结构重叠时只算一次。
//   * 结构中心按各自 cell 扫描（与 stampStructures 同构），半径外不统计。
//   * 这是“可建造/已写入存档的造物方块”下界：不含玩家手改、宝箱/实体等非方块内容。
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

// chunkKey -> 该区块内需要重放的结构实例
const chunkJobs = new Map();
const perType = new Map();
let sites = 0;
for (const d of STRUCTURES) {
  const r0x = Math.floor((cxWorld - RADIUS) / d.cell), r1x = Math.floor((cxWorld + RADIUS) / d.cell);
  const r0z = Math.floor((czWorld - RADIUS) / d.cell), r1z = Math.floor((czWorld + RADIUS) / d.cell);
  let count = 0;
  for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
    const s = d.center(rx, rz);
    if (!s) continue;
    if (Math.hypot(s.x - cxWorld, s.z - czWorld) > RADIUS + d.ext) continue;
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

// 每类结构的独立写入量（不去重，便于看内容量；与总数口径分开标注）
const solo = new Map();
for (const d of STRUCTURES) {
  const r0x = Math.floor((cxWorld - RADIUS) / d.cell), r1x = Math.floor((cxWorld + RADIUS) / d.cell);
  const r0z = Math.floor((czWorld - RADIUS) / d.cell), r1z = Math.floor((czWorld + RADIUS) / d.cell);
  let blocks = 0, nSites = 0;
  const local = new Uint16Array(CELL * H * CELL);
  for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
    const s = d.center(rx, rz);
    if (!s) continue;
    if (Math.hypot(s.x - cxWorld, s.z - czWorld) > RADIUS + d.ext) continue;
    nSites++;
    const bx0 = Math.floor((s.x - d.ext) / CELL), bx1 = Math.floor((s.x + d.ext) / CELL);
    const bz0 = Math.floor((s.z - d.ext) / CELL), bz1 = Math.floor((s.z + d.ext) / CELL);
    for (let cz = bz0; cz <= bz1; cz++) for (let cx = bx0; cx <= bx1; cx++) {
      local.fill(0);
      d.stamp(local, cx, cz, s);
      blocks += countNonAir(local);
    }
  }
  solo.set(d.name, { sites: nSites, blocks });
}

const rows = [];
const seenTypes = new Set();
for (const d of STRUCTURES) {
  if (seenTypes.has(d.name)) continue;
  seenTypes.add(d.name);
  const s = solo.get(d.name) ?? { sites: 0, blocks: 0 };
  rows.push({ kind: d.name, sites: s.sites, blocks: s.blocks });
}
rows.sort((a, b) => b.blocks - a.blocks);
const civKinds = new Set(['aurelian', 'voidchoir', 'mycelia', 'prism', 'titan', 'jovian', 'seraph', 'cloudreef']);
const civBlocks = rows.filter((r) => civKinds.has(r.kind)).reduce((a, r) => a + r.blocks, 0);
const civSites = rows.filter((r) => civKinds.has(r.kind)).reduce((a, r) => a + r.sites, 0);
const report = {
  seed: SEED, radius: RADIUS, center: { x: Math.round(cxWorld), z: Math.round(czWorld) },
  uniqueChunks: chunkJobs.size, sites,
  uniqueNonNaturalBlocks: total,
  independentStampBlocks: rows.reduce((a, r) => a + r.blocks, 0),
  civSites, civBlocks,
  minRequired: MIN, passed: total >= MIN,
  rows,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
if (!report.passed) {
  console.error(`[count] FAIL: ${total} < ${MIN}`);
  process.exit(1);
}
