// 八文明巨构「通道连通性」探针：把一座站点按真实 stamp 重放到体素网格，
// 6 邻接洪泛，统计连通分量、最大分量占比，并检查关键通道锚点是否与主体连通。
//
// 用法：
//   node tools/civ_connectivity.mjs --seed=1337 --radius=2048 --limit=1 --out=test/artifacts/civ-design/after/connectivity.json
//
// 口径：
//   * 只统计结构自身写入的方块（空白区块重放，不含地形）。
//   * 连通判定为 6 邻接（上下左右前后），台阶式站立不在本探针内判定。
//   * 锚点为世界空间近似位置；nearestSolid 给出最近实体方块距离，reachable 表示是否与种子分量同分量。
//   * 不改历史数据，输出只写 --out。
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
const SEED = Number(arg('seed', '1337')) | 0;
const RADIUS = Math.max(256, Number(arg('radius', '1024')) | 0);
const OUT = path.resolve(root, arg('out', 'test/artifacts/civ-connectivity.json'));
const KIND_FILTER = arg('kinds', '').split(',').filter(Boolean);
const LIMIT = Math.max(1, Number(arg('limit', '1')) | 0);
const CELL = 16, H = 512;
const CIV_KINDS = ['aurelian', 'voidchoir', 'mycelia', 'prism', 'titan', 'jovian', 'seraph', 'cloudreef'];

const tmpDir = path.join(root, 'node_modules', '.tmp');
fs.mkdirSync(tmpDir, { recursive: true });
const entry = path.join(tmpDir, `.wonder_conn_entry.${process.pid}.ts`);
fs.writeFileSync(entry, `
import { STRUCTURES, wonderSpawnAnchor } from '../../src/worldgen';
import { civStats, resetCivStats } from '../../src/wonder_civ';
export { STRUCTURES, wonderSpawnAnchor, civStats, resetCivStats };
`);
const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({
  input: { wonder_conn: entry },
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
const bundlePath = path.join(tmpDir, `.wonder_conn.${process.pid}.mjs`);
fs.writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);
const { STRUCTURES, resetCivStats } = M;
const anchor = M.wonderSpawnAnchor(8.5, 8.5);
const cxWorld = anchor ? anchor.x : 0;
const czWorld = anchor ? anchor.z : 0;

const data = new Uint16Array(CELL * H * CELL);
const key = (x, y, z) => ((x + 2048) * 4096 + (z + 2048)) * 512 + y;

function nearestSolid(vox, tx, ty, tz, maxR = 12) {
  let best = null, bd = maxR + 1;
  for (let r = 0; r <= maxR; r++) {
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) {
      if (Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) !== r) continue;
      if (vox.has(key(tx + dx, ty + dy, tz + dz))) {
        const d = Math.hypot(dx, dy, dz);
        if (d < bd) { bd = d; best = [tx + dx, ty + dy, tz + dz]; }
      }
    }
    if (best) break;
  }
  return best ? { x: best[0], y: best[1], z: best[2], dist: Number(bd.toFixed(2)) } : null;
}

function analyze(d, s) {
  resetCivStats();
  const vox = new Set();
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const reach = Math.max(d.ext, -d.margin[0], d.margin[1], -d.margin[2], d.margin[3]) + CELL;
  const bx0 = Math.floor((s.x - reach) / CELL), bx1 = Math.floor((s.x + reach) / CELL);
  const bz0 = Math.floor((s.z - reach) / CELL), bz1 = Math.floor((s.z + reach) / CELL);
  for (let cz = bz0; cz <= bz1; cz++) for (let cx = bx0; cx <= bx1; cx++) {
    data.fill(0);
    d.stamp(data, cx, cz, s);
    const ox = cx * 16, oz = cz * 16;
    for (let y = 0; y < H; y++) {
      const base = y * 256;
      for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
        if (data[base + z * 16 + x] === 0) continue;
        const wx = ox + x, wz = oz + z;
        vox.add(key(wx, y, wz));
        if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
        if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
  }
  // 洪泛
  const comp = new Map();
  let components = 0, largest = 0;
  const dirs = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
  for (const start of vox) {
    if (comp.has(start)) continue;
    components++;
    const q = [start]; comp.set(start, components);
    let size = 0;
    while (q.length) {
      const k = q.pop(); size++;
      const y = k % 512, rem = (k - y) / 512, z = rem % 4096 - 2048, x = Math.floor(rem / 4096) - 2048;
      for (const [dx, dy, dz] of dirs) {
        const nk = key(x + dx, y + dy, z + dz);
        if (vox.has(nk) && !comp.has(nk)) { comp.set(nk, components); q.push(nk); }
      }
    }
    if (size > largest) largest = size;
  }
  const total = vox.size;
  const midY = Math.round((minY + maxY) / 2);
  const rad = Math.max(1, Math.round((Math.max(maxX - minX, maxZ - minZ) / 2)));

  // 锚点定义（世界空间近似）：标签 → [x 偏移, y 偏移, z 偏移]，半径按结构尺度缩放
  const anchors = anchorDefs(d.name, s, rad, minY, midY, maxY);
  const results = anchors.map((a) => {
    const target = { x: s.x + a.ox, y: a.oy, z: s.z + a.oz };
    const near = nearestSolid(vox, target.x, target.y, target.z, 14);
    let reachable = false, compId = null;
    if (near) {
      compId = comp.get(key(near.x, near.y, near.z)) ?? null;
      const seedNear = nearestSolid(vox, s.x, midY, s.z, 14);
      if (seedNear) reachable = compId === comp.get(key(seedNear.x, seedNear.y, seedNear.z));
    }
    return { label: a.label, target, nearestSolid: near, reachable, component: compId };
  });

  return {
    site: { x: s.x, z: s.z, h: s.h },
    blocks: total, components, largestBlocks: largest,
    largestShare: total ? Number((largest / total).toFixed(3)) : 0,
    bbox: { x: [minX, maxX], y: [minY, maxY], z: [minZ, maxZ] },
    anchors: results,
  };
}

function anchorDefs(kind, s, rad, minY, midY, maxY) {
  const o = (label, ox, oy, oz) => ({ label, ox, oy, oz });
  switch (kind) {
    case 'aurelian': return [
      o('ring-deck', Math.round(rad * 0.8), minY + 2, 0),
      o('city-platform', Math.round(rad), midY + 5, 0),
      o('core', 0, midY, 0),
    ];
    case 'voidchoir': return [
      o('bell-chamber', 0, minY + 18, 0),
      o('chain-anchor', 18, maxY - 4, 18),
      o('cathedral-floor', 0, minY + 2, 0),
    ];
    case 'mycelia': return [
      o('central-stem', 0, midY, 0),
      o('bridge-end', Math.round(rad * 0.6), midY - 10, 0),
      o('satellite-cap', Math.round(rad * 0.7), maxY - 10, Math.round(rad * 0.4)),
    ];
    case 'prism': return [
      o('archive-cube', 0, midY, 0),
      o('crystal-column', Math.round(rad * 0.6), midY + 20, 0),
    ];
    case 'titan': return [
      o('main-deck', Math.round(rad * 0.7), minY + 2, 0),
      o('maint-ring', 0, midY, 0),
      o('gear', -62, midY - 10, 0),
    ];
    case 'jovian': return [
      o('lower-ring', Math.round(rad * 0.8), minY + 2, 0),
      o('mid-ring', Math.round(rad * 0.6), minY + 20, 0),
      o('upper-ring', Math.round(rad * 0.4), minY + 38, 0),
      o('stair-tower', 0, midY, 0),
    ];
    case 'seraph': return [
      o('body', 0, midY, 0),
      o('wing-left', -Math.round(rad * 0.6), midY + 10, -10),
      o('wing-right', Math.round(rad * 0.6), midY + 10, -10),
    ];
    case 'cloudreef': return [
      o('main-lighthouse', Math.round(rad - 14), midY, Math.round(rad - 14)),
      o('route-buoy', Math.round(rad * 0.7), minY + 14, 0),
      o('deck', 0, minY + 2, 0),
    ];
    default: return [o('core', 0, midY, 0)];
  }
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
  const samples = picks.map((s) => analyze(d, s));
  rows.push({ kind: d.name, siteCountInRadius: sites.length, samples });
  const m = samples[0];
  if (m) console.log(`[conn] ${d.name.padEnd(10)} blocks=${m.blocks} comp=${m.components} share=${m.largestShare} anchors=${m.anchors.filter((a) => a.reachable).length}/${m.anchors.length}`);
}

const report = { seed: SEED, radius: RADIUS, center: { x: cxWorld, z: czWorld }, worldHeight: H, rows };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(`[conn] wrote ${path.relative(root, OUT)}`);
