// 八文明巨构「真实包围盒 / 封顶自检」探针。
//
// 用途：回答“这座巨构到底有多高、有没有被世界顶压扁、有没有越界写块”，
// 而不是靠肉眼在截图里猜。逐站点把一个结构的全部区块按真实 stamp 重放，
// 统计非空气方块的世界坐标包围盒、每一层的方块数、顶部平台宽度与裁剪计数。
//
// 用法：
//   node tools/world/wonder_civ_bbox.mjs --seed=1337 --radius=2048 --out=test/artifacts/wonder-civ-bbox.json
//   node tools/world/wonder_civ_bbox.mjs --kinds=seraph,mycelia --limit=2
//
// 口径：
//   * 只统计结构自身写入的方块（空白区块重放，不含地形/既有奇观）。
//   * topClip = 设计 y 映射后越过 H 的写入次数；>0 表示该结构被世界顶切掉。
//   * floorClip = 映射后低于 y=0 的写入次数；>0 表示穿透世界底。
//   * topPlateau = 最顶层同一 y 上的方块数；数值很大说明剪影被削平（平切）。
//   * 不修改任何历史数据，输出只写到 --out。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '../..');
const argv = process.argv.slice(2);
const arg = (name, def) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : def;
};
const SEED = Number(arg('seed', '1337')) | 0;
const RADIUS = Math.max(256, Number(arg('radius', '1024')) | 0);
const OUT = path.resolve(root, arg('out', 'test/artifacts/wonder-civ-bbox.json'));
const KIND_FILTER = arg('kinds', '').split(',').filter(Boolean);
const LIMIT = Math.max(1, Number(arg('limit', '3')) | 0);
const CELL = 16, H = 512;
const CIV_KINDS = ['aurelian', 'voidchoir', 'mycelia', 'prism', 'titan', 'jovian', 'seraph', 'cloudreef'];

const tmpDir = path.join(root, 'node_modules', '.tmp');
fs.mkdirSync(tmpDir, { recursive: true });
const entry = path.join(tmpDir, `.wonder_bbox_entry.${process.pid}.ts`);
fs.writeFileSync(entry, `
import { STRUCTURES, wonderSpawnAnchor } from '../../src/worldgen';
import { civStats, resetCivStats } from '../../src/wonders/wonder_civ';
export { STRUCTURES, wonderSpawnAnchor, civStats, resetCivStats };
`);
const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({
  input: { wonder_bbox: entry },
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
const bundlePath = path.join(tmpDir, `.wonder_bbox.${process.pid}.mjs`);
fs.writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);
const { STRUCTURES, civStats, resetCivStats } = M;
const anchor = M.wonderSpawnAnchor(8.5, 8.5);
const cxWorld = anchor ? anchor.x : 0;
const czWorld = anchor ? anchor.z : 0;

const data = new Uint16Array(CELL * H * CELL);
const layerCount = new Int32Array(H);

function measure(d, s) {
  resetCivStats();
  layerCount.fill(0);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  let blocks = 0, chunks = 0;
  const reach = Math.max(d.ext, -d.margin[0], d.margin[1], -d.margin[2], d.margin[3]) + CELL;
  const bx0 = Math.floor((s.x - reach) / CELL), bx1 = Math.floor((s.x + reach) / CELL);
  const bz0 = Math.floor((s.z - reach) / CELL), bz1 = Math.floor((s.z + reach) / CELL);
  for (let cz = bz0; cz <= bz1; cz++) for (let cx = bx0; cx <= bx1; cx++) {
    data.fill(0);
    d.stamp(data, cx, cz, s);
    chunks++;
    const ox = cx * 16, oz = cz * 16;
    for (let y = 0; y < H; y++) {
      let n = 0;
      const base = y * 256;
      for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
        if (data[base + z * 16 + x] !== 0) n++;
      }
      if (n === 0) continue;
      layerCount[y] += n;
      blocks += n;
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      if (minX === Infinity) { minX = ox; maxX = ox + 15; minZ = oz; maxZ = oz + 15; }
      else { minX = Math.min(minX, ox); maxX = Math.max(maxX, ox + 15); minZ = Math.min(minZ, oz); maxZ = Math.max(maxZ, oz + 15); }
    }
  }
  // 更精确的水平包围盒：逐列找最外侧的方块
  let hMinX = Infinity, hMaxX = -Infinity, hMinZ = Infinity, hMaxZ = -Infinity;
  for (let cz = bz0; cz <= bz1; cz++) for (let cx = bx0; cx <= bx1; cx++) {
    data.fill(0);
    d.stamp(data, cx, cz, s);
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      let any = false;
      for (let y = 0; y < H; y++) { if (data[y * 256 + z * 16 + x] !== 0) { any = true; break; } }
      if (!any) continue;
      const wx = cx * 16 + x, wz = cz * 16 + z;
      if (wx < hMinX) hMinX = wx; if (wx > hMaxX) hMaxX = wx;
      if (wz < hMinZ) hMinZ = wz; if (wz > hMaxZ) hMaxZ = wz;
    }
  }
  const topPlateau = maxY >= 0 ? layerCount[maxY] : 0;
  const top3 = [layerCount[maxY] || 0, layerCount[maxY - 1] || 0, layerCount[maxY - 2] || 0];
  return {
    site: { x: s.x, z: s.z, h: s.h },
    worldBBox: { x: [hMinX, hMaxX], y: [minY, maxY], z: [hMinZ, hMaxZ] },
    sizeY: maxY - minY + 1,
    blocks, chunks,
    topPlateau, top3,
    designTop: civStats.designTop, rawTop: civStats.rawTop, capHit: civStats.capHit,
    worldTop: civStats.worldTop, shift: civStats.shift, kY: civStats.kY,
    mappedBot: civStats.mappedBot, botWorld: civStats.botWorld, topWorld: civStats.topWorld,
    topClip: civStats.topClip,
    floorClip: civStats.floorClip,
    touchesWorldTop: maxY >= H - 2,
  };
}

const rows = [];
for (const d of STRUCTURES) {
  if (!CIV_KINDS.includes(d.name)) continue;
  if (KIND_FILTER.length && !KIND_FILTER.includes(d.name)) continue;
  const r0x = Math.floor((cxWorld - RADIUS - d.ext) / d.cell), r1x = Math.floor((cxWorld + RADIUS + d.ext) / d.cell);
  const r0z = Math.floor((czWorld - RADIUS - d.ext) / d.cell), r1z = Math.floor((czWorld + RADIUS + d.ext) / d.cell);
  const sites = [];
  for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
    const s = d.center(rx, rz);
    if (!s) continue;
    if (Math.hypot(s.x - cxWorld, s.z - czWorld) > RADIUS) continue;
    sites.push(s);
  }
  sites.sort((a, b) => (Math.hypot(a.x - cxWorld, a.z - czWorld) - Math.hypot(b.x - cxWorld, b.z - czWorld)));
  const picks = sites.slice(0, LIMIT);
  const measured = picks.map((s) => measure(d, s));
  const worst = measured.reduce((a, b) => (b.topClip > a.topClip ? b : a), measured[0]);
  rows.push({
    kind: d.name, cell: d.cell, ext: d.ext, margin: d.margin,
    siteCountInRadius: sites.length,
    samples: measured,
    maxY: measured.length ? Math.max(...measured.map((m) => m.worldBBox.y[1])) : null,
    anyTopClip: measured.some((m) => m.topClip > 0),
    anyFloorClip: measured.some((m) => m.floorClip > 0),
    worstTopClip: worst ? worst.topClip : 0,
  });
  const m = measured[0];
  console.log(`[bbox] ${d.name.padEnd(10)} sites=${sites.length} y=${m ? `${m.worldBBox.y[0]}..${m.worldBBox.y[1]} (h=${m.sizeY})` : '-'} shift=${m ? m.shift : 0} topClip=${worst ? worst.topClip : 0} plateau=${m ? m.topPlateau : 0}`);
}

const report = {
  seed: SEED, radius: RADIUS, center: { x: cxWorld, z: czWorld }, worldHeight: H,
  ceiling: 486,
  rows,
  // 失败判据：任何样本被世界顶/底裁掉，或几何顶点贴到世界最上两格（剪影必然被削平）。
  failed: rows.filter((r) => r.anyTopClip || r.anyFloorClip || r.samples.some((m) => m.touchesWorldTop)).map((r) => r.kind),
  plateaus: rows.map((r) => ({ kind: r.kind, plateau: r.samples[0] ? r.samples[0].topPlateau : 0, y: r.samples[0] ? r.samples[0].worldBBox.y[1] : null })),
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(`[bbox] wrote ${path.relative(root, OUT)}`);
if (report.failed.length) {
  console.error(`[bbox] FAIL: 顶部/底部裁剪 ${report.failed.join(',')}`);
  process.exitCode = 1;
}
