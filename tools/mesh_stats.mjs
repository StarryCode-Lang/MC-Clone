// 网格统计：对 5 个结构区域的 9 区块样本集跑 wasm 网格化，报告顶点/四边形数量与耗时。
// 用于 greedy meshing 前后对比（顶点数应下降，耗时不应回退），并读取光照 BFS 队列峰值。
// 用法: node tools/mesh_stats.mjs
import fs from 'node:fs';

const SEED = 1337, SEA = 34;
const { instance } = await WebAssembly.instantiate(fs.readFileSync(new URL('../src/wasm/mcvoxel.wasm', import.meta.url)), {});
const ex = instance.exports;
const OFFS = new Int32Array(ex.memory.buffer, ex.offsets(), 22);
const [O_DATA, O_LIGHT, O_RDATA, O_RSKY, O_RBLK, , O_GEN, , , , , , , , , , , , , O_COUNTS] = Array.from(OFFS);
const RW = 48, RC = 2304, H = 512, DSZ = 131072;
const u8 = new Uint8Array(ex.memory.buffer);
const rdata = new Uint8Array(ex.memory.buffer, O_RDATA, RW * RW * H);
const rsky = new Uint8Array(ex.memory.buffer, O_RSKY, RW * RW * H);
const rblk = new Uint8Array(ex.memory.buffer, O_RBLK, RW * RW * H);

const IDS = Array.from({ length: 37 }, (_, i) => i); IDS.push(41, 49, 50, 51); // + 金/铜/绿宝石矿（id 槽 38..40）
const flags = new Uint32Array(256);
const OPAQUE_SET = new Set([1, 2, 3, 4, 5, 7, 8, 9, 10, 12, 13, 14, 15, 16, 17, 18, 19, 24, 25, 26, 27, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 46, 49, 50, 51, 52, 53]);
for (let t = 0; t < 256; t++) {
  let f = 0;
  if (OPAQUE_SET.has(t)) f |= 1;
  if (t >= 20 && t <= 22 || t === 28) f |= 2;
  if (t >= 41 && t <= 45) f |= 4;
  if (t === 13) f |= 8;
  if (t === 6) f |= 16;
  if (t === 11) f |= 32;
  if (t === 23) f |= 64;
  flags[t] = f;
}
const uv = new Float32Array(256 * 6 * 4);
const lb = new Uint8Array(256); OPAQUE_SET.forEach(t => { if (t !== 5) lb[t] = 1; });
const le = new Uint8Array(256); le[5] = 1; le[6] = 2;
const em = new Uint8Array(256); em[13] = 15; em[23] = 13; em[41] = 14; em[42] = em[43] = em[44] = em[45] = 14;
const lc = new Float32Array(16); for (let i = 0; i < 16; i++) lc[i] = Math.pow(0.8, 15 - i);
const NIDS = IDS.length; // 41（含矿石槽 38..40）
new Int32Array(ex.memory.buffer, O_GEN, NIDS).set(IDS);
new Uint32Array(ex.memory.buffer, O_GEN + NIDS * 4, 256).set(flags);
new Float32Array(ex.memory.buffer, O_GEN + (NIDS + 256) * 4, uv.length).set(uv);
const lbOff = O_GEN + (NIDS + 256) * 4 + uv.length * 4;
u8.set(lb, lbOff); u8.set(le, lbOff + 256); u8.set(em, lbOff + 512);
new Float32Array(ex.memory.buffer, lbOff + 768, 16).set(lc);
ex.init(SEED, SEA, O_GEN, NIDS, O_GEN + NIDS * 4, O_GEN + (NIDS + 256) * 4, lbOff, lbOff + 256, lbOff + 512, lbOff + 768);
u8.fill(0, O_GEN, O_GEN + DSZ);

// 结构区域中心（与 tools/parity_baseline.json 的 centers 一致）
const REGIONS = [
  ['spawn', 0, 0], ['crystal', 290, 241], ['citadel', 460, 580], ['ziggurat', 367, 65], ['continent', 1450, 611],
];
const bidx = (x, y, z) => x + z * 16 + y * 256;

function colMaxY(d) {
  let my = 0;
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    for (let y = H - 1; y >= 0; y--) { if (d[bidx(x, y, z)]) { if (y > my) my = y; break; } }
  }
  return my;
}

const HMAX = H; // 全高 relight：同时给出 BFS 队列的最坏情况
let totOv = 0, totOf = 0, totWv = 0, totWf = 0, maxOv = 0, maxWv = 0, meshMs = 0, nMesh = 0;
ex.queue_peak_reset();

const t0 = performance.now();
for (const [name, sx, sz] of REGIONS) {
  const pcx = sx >> 4, pcz = sz >> 4;
  // 5×5 地形缓存
  const grid = new Map();
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    ex.gen_terrain(pcx + dx, pcz + dz);
    grid.set(dx + ',' + dz, new Uint8Array(u8.buffer, O_GEN, DSZ).slice());
  }
  let rOv = 0, rWv = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const cx = pcx + dx, cz = pcz + dz;
    // 装配 rdata（48×48×HMAX）并全量补光
    for (let ci = 0; ci < 9; ci++) {
      const ddx = (ci % 3) - 1, ddz = ((ci / 3) | 0) - 1;
      const d = grid.get(ddx + ',' + ddz);
      const bx = (ci % 3) * 16, bz = ((ci / 3) | 0) * 16;
      for (let y = 0; y < HMAX; y++) for (let z = 0; z < 16; z++) {
        const s = z * 16 + y * 256;
        rdata.set(d.subarray(s, s + 16), bx + (bz + z) * RW + y * RC);
      }
    }
    ex.relight(cx, cz, HMAX);
    // 填 3×3 DATA/LIGHT 槽位
    const my = [0, 0, 0, 0, 0, 0, 0, 0, 0], ll = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let ci = 0; ci < 9; ci++) {
      const ddx = (ci % 3) - 1, ddz = ((ci / 3) | 0) - 1;
      const d = grid.get(ddx + ',' + ddz);
      u8.set(d, O_DATA + ci * DSZ);
      const light = new Uint8Array(256 * HMAX);
      const bx = (ci % 3) * 16, bz = ((ci / 3) | 0) * 16;
      for (let y = 0; y < HMAX; y++) for (let z = 0; z < 16; z++) {
        const src = bx + (bz + z) * RW + y * RC;
        const dst = z * 16 + y * 256;
        for (let x = 0; x < 16; x++) light[dst + x] = (rsky[src + x] << 4) | rblk[src + x];
      }
      u8.set(light, O_LIGHT + ci * DSZ);
      my[ci] = HMAX - 1; ll[ci] = light.length;
    }
    const yTop = Math.min(H, colMaxY(grid.get('0,0')) + 1);
    const t1 = performance.now();
    const rc = ex.mesh_chunk(cx, cz, yTop, my[0], my[1], my[2], my[3], my[4], my[5], my[6], my[7], my[8],
      ll[0], ll[1], ll[2], ll[3], ll[4], ll[5], ll[6], ll[7], ll[8]);
    meshMs += performance.now() - t1;
    if (rc !== 0) { console.log('mesh rc', rc, 'at', cx, cz); process.exit(1); }
    const counts = new Int32Array(u8.buffer, O_COUNTS, 4);
    const [ov, ofc, wv, wfc] = counts;
    totOv += ov; totOf += ofc; totWv += wv; totWf += wfc;
    if (ov > maxOv) maxOv = ov; if (wv > maxWv) maxWv = wv;
    rOv += ov; rWv += wv;
    nMesh++;
  }
  console.log(`${name.padEnd(10)} opaque-verts ${String(rOv).padStart(7)}  water-verts ${String(rWv).padStart(6)}`);
}
console.log(`\n== ${nMesh} chunks ==`);
console.log(`opaque verts total ${totOv} (avg ${(totOv / nMesh).toFixed(0)}, max ${maxOv}), quads ${totOf}`);
console.log(`water  verts total ${totWv} (avg ${(totWv / nMesh).toFixed(0)}, max ${maxWv}), quads ${totWf}`);
console.log(`mesh time ${meshMs.toFixed(1)}ms total (${(meshMs / nMesh).toFixed(2)}ms/chunk)`);
console.log(`BFS queue peak (entries): ${ex.queue_peak()}`);
console.log(`total wall ${((performance.now() - t0) / 1000).toFixed(1)}s`);
