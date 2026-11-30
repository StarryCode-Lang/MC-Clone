// Node 真实时钟基准：JS 实现 vs wasm 内核（同一台机器、同一进程调度）
// JS 实现从 src/worldgen.ts / src/lighting.ts 逐字移植（纯算法部分）
import fs from 'node:fs';

const SEED = 1337, SEA = 34, H = 512;
// ---------- JS 噪声（与 noise.js 一字不差） ----------
function hash2(x, z, s) {
  let h = (Math.imul(x, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1) ^ (s | 0)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
function vnoise(x, z, s) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = fade(xf), v = fade(zf);
  const a = hash2(xi, zi, s), b = hash2(xi + 1, zi, s);
  const c = hash2(xi, zi + 1, s), d = hash2(xi + 1, zi + 1, s);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
function fbm(x, z, oct, s) {
  let sum = 0, amp = 1, tot = 0;
  for (let i = 0; i < oct; i++) { sum += vnoise(x, z, s + i * 1013) * amp; tot += amp; amp *= 0.5; x *= 2; z *= 2; }
  return sum / tot;
}
function biomeAt(x, z) {
  const t = fbm(x * 0.0011 + 3000, z * 0.0011, 2, SEED ^ 0x1eaf);
  const m = fbm(x * 0.0014 - 3000, z * 0.0014, 2, SEED ^ 0x30a5);
  if (t < -0.26) return 'snow';
  if (t > 0.2 && m > 0.02) return 'jungle';
  if (m > 0.24 && t >= -0.26 && t <= 0.2) return 'swamp';
  return 'plains';
}
function heightAt(x, z) {
  const e = fbm(x * 0.004, z * 0.004, 4, SEED);
  const d = fbm(x * 0.022 + 999, z * 0.022, 2, SEED ^ 0x9e37);
  let h = 36 + Math.sign(e) * Math.pow(Math.abs(e), 1.2) * 13 + d * 2.5;
  const m = fbm(x * 0.0028 + 500, z * 0.0028, 2, SEED ^ 0x5151);
  if (m > 0.16) h += (m - 0.16) * 62;
  const mMask = fbm(x * 0.0009 + 9100, z * 0.0009, 2, SEED ^ 0x4d63);
  if (mMask > 0.15) {
    const ridge = 1 - Math.abs(fbm(x * 0.006 + 555, z * 0.006, 3, SEED ^ 0x7331));
    h += Math.pow(ridge, 1.7) * (mMask - 0.15) * 520;
  }
  const riv = fbm(x * 0.0013 + 7777, z * 0.0013 - 7777, 2, SEED ^ 0x5177);
  const rf = Math.max(0, Math.min(1, (0.045 - Math.abs(riv)) / 0.045));
  if (rf > 0 && h > SEA - 3) h = h * (1 - rf) + Math.min(h, SEA - 2) * rf;
  const bio = biomeAt(x, z);
  if (bio === 'swamp') {
    h = Math.round((h - (SEA + 1)) * 0.22) + SEA + 1;
    if (vnoise(x * 0.07, z * 0.07, SEED ^ 0xb105) < -0.52) h = SEA - 1;
  } else if (bio === 'jungle') h += 2;
  h = Math.floor(Math.max(2, Math.min(470, h)));
  return h;
}
function treeAt(x, z) {
  const r = hash2(x, z, SEED ^ 0x51ab);
  const bio = biomeAt(x, z);
  const density = bio === 'jungle' ? 0.02 : bio === 'swamp' ? 0.013 : bio === 'snow' ? 0.004 : 0.009;
  if (r >= density) return 0;
  const th0 = heightAt(x, z);
  if (th0 <= SEA + 2 || th0 > 90) return 0;
  return bio === 'jungle' ? 8 + ((r * 10000) | 0) % 4 : 5 + ((r * 10000) | 0) % 3;
}
// ---------- JS genChunkData（地形+植被+树，与 worldgen.ts 等价） ----------
function jsGenTerrain(cx, cz) {
  const data = new Uint8Array(16 * 16 * H);
  const AIR = 0, GRASS = 1, DIRT = 2, STONE = 3, LOG = 4, LEAVES = 5, WATER = 6, SAND = 7, BEDROCK = 8;
  const COAL_ORE = 17, IRON_ORE = 18, DIAMOND_ORE = 19, TALL_GRASS = 20, DANDELION = 21, POPPY = 22;
  const SNOW = 24, GRASS_SWAMP = 25, GRASS_JUNGLE = 26, ICE = 27;
  const bidx = (x, y, z) => x + z * 16 + y * 256;
  const hg = new Int16Array(18 * 18);
  for (let dz = -1; dz <= 16; dz++) for (let dx = -1; dx <= 16; dx++) {
    hg[(dx + 1) + (dz + 1) * 18] = heightAt(cx * 16 + dx, cz * 16 + dz);
  }
  const H2 = (x, z) => hg[(x + 1) + (z + 1) * 18];
  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const x = cx * 16 + lx, z = cz * 16 + lz;
    const h = H2(lx, lz);
    const bio = biomeAt(x, z);
    const beach = h >= SEA - 1 && h <= SEA + 1 && bio !== 'swamp';
    const slope = Math.max(Math.abs(H2(lx + 1, lz) - h), Math.abs(H2(lx - 1, lz) - h), Math.abs(H2(lx, lz + 1) - h), Math.abs(H2(lx, lz - 1) - h));
    for (let y = 0; y < H; y++) {
      let t = AIR;
      if (y === 0) t = BEDROCK;
      else if (y < h - 2) {
        t = STONE;
        if (y > 3 && y < h - 4) {
          if (hash2(x + y * 57, z + y * 131, SEED ^ 0xa11) < 0.012) t = COAL_ORE;
          else if (y < 30 && hash2(x + y * 91, z + y * 47, SEED ^ 0xfe7) < 0.009) t = IRON_ORE;
          else if (y < 14 && hash2(x + y * 23, z + y * 69, SEED ^ 0xd1a) < 0.004) t = DIAMOND_ORE;
        }
      }
      else if (y < h) t = beach ? SAND : DIRT;
      else if (y === h) {
        if (h >= 140) t = SNOW;
        else if (h >= 96) t = STONE;
        else if (h < SEA || beach) t = SAND;
        else if (bio === 'snow') t = SNOW;
        else if (bio === 'swamp') t = slope >= 3 ? DIRT : GRASS_SWAMP;
        else if (bio === 'jungle') t = slope >= 5 ? STONE : slope >= 3 ? DIRT : GRASS_JUNGLE;
        else t = slope >= 5 ? STONE : slope >= 3 ? DIRT : GRASS;
      }
      else if (y <= SEA) t = (bio === 'snow' && y === SEA) ? ICE : WATER;
      if (t) data[bidx(lx, y, lz)] = t;
    }
    const surface = data[bidx(lx, h, lz)];
    if (bio !== 'snow' && (surface === GRASS || surface === GRASS_SWAMP || surface === GRASS_JUNGLE) && !treeAt(x, z)) {
      const dense = bio === 'jungle' ? 0.2 : bio === 'swamp' ? 0.15 : 0.09;
      const r = hash2(x, z, SEED ^ 0x77aa);
      if (r < dense) data[bidx(lx, h + 1, lz)] = TALL_GRASS;
      else if (r < dense + 0.009) data[bidx(lx, h + 1, lz)] = bio === 'jungle' ? DANDELION : (r * 1000 | 0) % 2 ? DANDELION : POPPY;
    }
  }
  for (let tz = cz * 16 - 3; tz < cz * 16 + 19; tz++) for (let tx = cx * 16 - 3; tx < cx * 16 + 19; tx++) {
    const th = treeAt(tx, tz);
    if (!th) continue;
    const hh = heightAt(tx, tz);
    const set = (wx, wy, wz, t, onlyAir) => {
      if (((wx >> 4) !== cx) || ((wz >> 4) !== cz) || wy < 0 || wy >= H) return;
      const i = bidx(wx & 15, wy, wz & 15);
      if (onlyAir && data[i] !== AIR) return;
      data[i] = t;
    };
    set(tx, hh, tz, DIRT, false);
    for (let i = 1; i <= th; i++) set(tx, hh + i, tz, LOG, false);
    for (let dy = th - 3; dy <= th + 1; dy++) {
      const r = dy <= th - 1 ? 2 : 1;
      for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
        if (dx === 0 && dz === 0 && dy <= th) continue;
        if (dy === th + 1 && Math.abs(dx) + Math.abs(dz) > 1) continue;
        if (Math.abs(dx) === r && Math.abs(dz) === r && r === 2 && hash2(tx + dx, tz + dz + dy * 31, SEED) < 0.5) continue;
        set(tx + dx, hh + dy, tz + dz, LEAVES, true);
      }
    }
  }
  return data;
}
// ---------- JS 光照 BFS（与 lighting.ts 等价） ----------
const RW = 48, RC = RW * RW;
const rdataJ = new Uint8Array(RW * RW * H), rskyJ = new Uint8Array(RW * RW * H), rblkJ = new Uint8Array(RW * RW * H);
const rqueueJ = new Int32Array(1 << 22);
const LIGHT_BLOCKS = new Uint8Array(256); [5, 6, 11].forEach(t => LIGHT_BLOCKS[t] = 1);
const LIGHT_EXTRA = new Uint8Array(256); LIGHT_EXTRA[6] = 1;
const EMISSION_J = new Uint8Array(256); EMISSION_J[13] = 15; EMISSION_J[23] = 13; EMISSION_J[41] = 14;
function jsLightBFS(hmax) {
  const plane = RC;
  rskyJ.fill(0, 0, hmax * plane); rblkJ.fill(0, 0, hmax * plane);
  for (let z = 0; z < RW; z++) for (let x = 0; x < RW; x++) {
    let l = 15;
    for (let y = hmax - 1; y >= 0; y--) {
      const t = rdataJ[x + z * RW + y * RC];
      if (LIGHT_BLOCKS[t]) break;
      l -= LIGHT_EXTRA[t];
      if (l <= 0) break;
      rskyJ[x + z * RW + y * RC] = l;
    }
  }
  for (let i = 0; i < hmax * plane; i++) { const e = EMISSION_J[rdataJ[i]]; if (e) rblkJ[i] = e; }
  for (let channel = 0; channel < 2; channel++) {
    const buf = channel === 0 ? rskyJ : rblkJ;
    let q2h = 0, q2t = 0;
    for (let i = 0; i < hmax * plane; i++) if (buf[i] > 0) rqueueJ[q2t++] = i;
    while (q2h < q2t) {
      const i = rqueueJ[q2h++];
      const l = buf[i];
      if (l <= 1) continue;
      const y = (i / RC) | 0, rem = i - y * RC, x = rem % RW, z = (rem / RW) | 0;
      for (let d = 0; d < 6; d++) {
        let nx = x, ny = y, nz = z;
        if (d === 0) nx++; else if (d === 1) nx--; else if (d === 2) ny++; else if (d === 3) ny--; else if (d === 4) nz++; else nz--;
        if (nx < 0 || nx >= RW || nz < 0 || nz >= RW || ny < 0 || ny >= hmax) continue;
        const ni = nx + nz * RW + ny * RC;
        const t = rdataJ[ni];
        if (LIGHT_BLOCKS[t]) continue;
        const nl = l - 1 - LIGHT_EXTRA[t];
        if (nl > buf[ni]) { buf[ni] = nl; if (q2t < rqueueJ.length) rqueueJ[q2t++] = ni; }
      }
    }
  }
}
// ---------- wasm ----------
const { instance } = await WebAssembly.instantiate(fs.readFileSync(new URL('../src/wasm/mcvoxel.wasm', import.meta.url)), {});
const ex = instance.exports;
const OFFS = new Int32Array(ex.memory.buffer, ex.offsets(), 22);
const [O_DATA, O_LIGHT, O_RDATA, O_RSKY, O_RBLK, , O_GEN, , , , , , , , , , , , , O_COUNTS, O_EMIT] = Array.from(OFFS);
const MAX_EMIT = OFFS[21];
const u8full = new Uint8Array(ex.memory.buffer);
const IDS = Array.from({ length: 37 }, (_, i) => i); IDS.push(41);
const flags = new Uint32Array(256);
const OPAQUE_SET = new Set([1, 2, 3, 4, 5, 7, 8, 9, 10, 12, 13, 14, 15, 16, 17, 18, 19, 24, 25, 26, 27, 29, 30, 31, 32, 33, 34, 35, 36]);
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
const lb = new Uint8Array(256); [5, 6, 11].forEach(t => lb[t] = 1);
const le = new Uint8Array(256); le[6] = 1;
const em = new Uint8Array(256); em[13] = 15; em[23] = 13; em[41] = 14; em[42] = em[43] = em[44] = em[45] = 14;
const lc = new Float32Array(16); for (let i = 0; i < 16; i++) lc[i] = Math.pow(0.8, 15 - i);
new Int32Array(ex.memory.buffer, O_GEN, 38).set(IDS);
new Uint32Array(ex.memory.buffer, O_GEN + 38 * 4, 256).set(flags);
new Float32Array(ex.memory.buffer, O_GEN + (38 + 256) * 4, uv.length).set(uv);
const lbOff = O_GEN + (38 + 256) * 4 + uv.length * 4;
u8full.set(lb, lbOff); u8full.set(le, lbOff + 256); u8full.set(em, lbOff + 512);
new Float32Array(ex.memory.buffer, lbOff + 768, 16).set(lc);
ex.init(SEED, SEA, O_GEN, 38, O_GEN + 38 * 4, O_GEN + (38 + 256) * 4, lbOff, lbOff + 256, lbOff + 512, lbOff + 768);
u8full.fill(0, O_GEN, O_GEN + 131072);

// ---------- 基准 ----------
const now = () => Number(process.hrtime.bigint() / 1000n) / 1000; // ms 含小数
function timed(label, runs, fn) {
  fn(0); // 预热（JIT + 缓存）
  const t0 = now();
  let acc = 0;
  for (let k = 0; k < runs; k++) acc += fn(k) | 0;
  const ms = now() - t0;
  console.log(`${label}: ${ms.toFixed(1)}ms`);
  return ms;
}
const HN = 200000;
const jsH = timed('JS   heightAt x200k', 1, () => { for (let k = 0; k < HN; k++) heightAt((k * 7919) % 100000 - 50000, (k * 104729) % 100000 - 50000); return 0; });
const waH = timed('WASM heightAt x200k', 1, () => { for (let k = 0; k < HN; k++) ex.height_at((k * 7919) % 100000 - 50000, (k * 104729) % 100000 - 50000); return 0; });
const jsG = timed('JS   genTerrain x12 ', 1, () => { for (let k = 0; k < 12; k++) jsGenTerrain((k - 6) * 4, (k % 5) * 4); return 0; });
const waG = timed('WASM genTerrain x12 ', 1, () => { for (let k = 0; k < 12; k++) ex.gen_terrain((k - 6) * 4, (k % 5) * 4); return 0; });
function fillRegion(cx, cz, target) {
  for (let ci = 0; ci < 9; ci++) {
    const dx = (ci % 3) - 1, dz = ((ci / 3) | 0) - 1;
    const d = jsGenTerrain(cx + dx, cz + dz);
    const bx = (ci % 3) * 16, bz = ((ci / 3) | 0) * 16;
    for (let y = 0; y < 64; y++) for (let z = 0; z < 16; z++) {
      const s = z * 16 + y * 256;
      target.set(d.subarray(s, s + 16), bx + (bz + z) * RW + y * RC);
    }
  }
}
const jsL = timed('JS   relight   x12 ', 1, () => { for (let k = 0; k < 12; k++) { fillRegion((k - 6) * 4, (k % 5) * 4, rdataJ); jsLightBFS(64); } return 0; });
const waRdata = new Uint16Array(ex.memory.buffer, O_RDATA, RW * RW * H); // 内核 rdata 是 u16：8 位表 id 高字节为 0，用 u8 视图会把相邻字节读成非法 id
const waL = timed('WASM relight   x12 ', 1, () => { for (let k = 0; k < 12; k++) { fillRegion((k - 6) * 4, (k % 5) * 4, waRdata); ex.relight((k - 6) * 4, (k % 5) * 4, 64); } return 0; });
// 纯 BFS 对比（rdata 预装配，剔除装配开销）
fillRegion(0, 0, rdataJ);
fillRegion(0, 0, waRdata);
const jsL2 = timed('JS   BFS-only   x24 ', 1, () => { for (let k = 0; k < 24; k++) jsLightBFS(64); return 0; });
const waL2 = timed('WASM BFS-only   x24 ', 1, () => { for (let k = 0; k < 24; k++) ex.relight(0, 0, 64); return 0; });
for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
  const k = (dx + 1) + (dz + 1) * 3;
  ex.gen_terrain(dx * 4, dz * 4);
  u8full.copyWithin(O_DATA + k * 131072, O_GEN, O_GEN + 131072);
  u8full.fill(0xF0, O_LIGHT + k * 131072, O_LIGHT + (k + 1) * 131072);
}
const waM = timed('WASM mesh      x48  ', 1, () => { for (let k = 0; k < 48; k++) ex.mesh_chunk(0, 0, 64, 63, 63, 63, 63, 63, 63, 63, 63, 63, 131072, 131072, 131072, 131072, 131072, 131072, 131072, 131072, 131072); return 0; });
console.log('\n== 汇总（越小越快） ==');
console.log(`heightAt x200k : JS ${jsH.toFixed(1)}ms | WASM ${waH.toFixed(1)}ms | ${(jsH / waH).toFixed(1)}x`);
console.log(`gen     x12    : JS ${jsG.toFixed(1)}ms | WASM ${waG.toFixed(1)}ms | ${(jsG / waG).toFixed(1)}x`);
console.log(`relight x12    : JS ${jsL.toFixed(1)}ms | WASM ${waL.toFixed(1)}ms | ${(jsL / waL).toFixed(1)}x`);
console.log(`BFS-only x24   : JS ${jsL2.toFixed(1)}ms | WASM ${waL2.toFixed(1)}ms | ${(jsL2 / waL2).toFixed(1)}x`);
console.log(`mesh    x48    : WASM ${waM.toFixed(1)}ms (${(waM / 48).toFixed(2)}ms/区块)`);
