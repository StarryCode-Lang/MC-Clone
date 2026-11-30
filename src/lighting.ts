/* 我的世界 — 网页版
 * 体素光照引擎（天空光 + 方块光洪水填充）
 * 全量路径：relightRegion（清零重算 3×3 区域）
 * 增量路径：relightBlockDelta（单方块编辑，装入当前光照 + 局部 delta BFS，wasm）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { H } from './config';
import { EMISSION, lightBlocks, lightExtra } from './blocks';
import { chunks, ckey, getChunk } from './world';
import { getW } from './wasm/registry';
import { seedExtLights } from './wave19_light';
import type { Chunk } from './chunktypes';

const RW = 48, RC = RW * RW;                       // 3x3 区块合并区域
const EMITTER_STRIDE = 20;
const rsky = new Uint8Array(RW * RW * H);
const rblk = new Uint8Array(RW * RW * H);
const rdata = new Uint16Array(RW * RW * H); // 第0波：u16 方块数据（与 wasm rdata 视图同型）
const rqueue = new Int32Array(1 << 22);

// —— 共享：收集 3×3 区块、分配稀疏光照、装配 rdata ——
function gatherRegion(cx: number, cz: number) {
  const cls: Chunk[] = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) cls.push(getChunk(cx + dx, cz + dz));
  let Hmax = 2;
  for (const ch of cls) Hmax = Math.max(Hmax, (ch.maxY || 0) + 2);
  Hmax = Math.min(H, Hmax);
  for (const ch of cls) {
    const need = 256 * Hmax;
    if (!ch.light || ch.light.length < need) ch.light = new Uint8Array(need); // 稀疏光照数组
  }
  return { cls, Hmax };
}
function assembleRdata(cls: Chunk[], Hmax: number, target: Uint16Array) {
  for (let ci = 0; ci < 9; ci++) {
    const ch = cls[ci];
    const data = ch.data;
    if (!data) throw new Error(`chunk data unavailable: ${ch.cx},${ch.cz}`);
    const bx = (ci % 3) * 16, bz = ((ci / 3) | 0) * 16;
    // 直接逐格拷贝：原先用 data.subarray(s, s+16) 会为每 (y,z) 分配一个临时视图
    // （一次 relight = 9 × 16 × 512 ≈ 7.4 万个短命对象），改为 16 元素直拷。
    for (let y = 0; y < Hmax; y++) for (let z = 0; z < 16; z++) {
      const s = z * 16 + y * 256;
      const t = bx + (bz + z) * RW + y * RC;
      for (let x = 0; x < 16; x++) target[t + x] = data[s + x];
    }
  }
}
// —— 共享：写回各区块并检测变化 ——
// 复用模块级 Set：每次 relight 都会分配一个（edit 路径高频调用 → GC 压力）
const changedChunks = new Set<Chunk>();
function writeBack(cls: Chunk[], Hmax: number, rskyT: Uint8Array<ArrayBufferLike>, rblkT: Uint8Array<ArrayBufferLike>): Set<Chunk> { // rsky/rblk 仍 u8（4+4 位打包）；rdata 已 u16
  changedChunks.clear();
  for (let ci = 0; ci < 9; ci++) {
    const ch = cls[ci];
    const light = ch.light;
    if (!light) throw new Error(`chunk light unavailable: ${ch.cx},${ch.cz}`);
    const bx = (ci % 3) * 16, bz = ((ci / 3) | 0) * 16;
    const hadOld = ch._lit === true;
    const chHmax = Math.min(Hmax, (ch.maxY || 0) + 2);
    let diff = false;
    for (let y = 0; y < chHmax; y++) for (let z = 0; z < 16; z++) {
      const src = bx + (bz + z) * RW + y * RC;
      const dst = z * 16 + y * 256;
      for (let x = 0; x < 16; x++) {
        const v = (rskyT[src + x] << 4) | rblkT[src + x];
        if (hadOld && light[dst + x] !== v) diff = true;
        light[dst + x] = v;
      }
    }
    if (hadOld && diff) changedChunks.add(ch);
    ch._lit = true;
  }
  return changedChunks;
}
// —— 共享：JS 回退路径的天空光种子 + 方块光种子（含光源列表）——
function jsSeeds(cls: Chunk[], Hmax: number, ox: number, oz: number) {
  const plane = RC;
  rsky.fill(0, 0, Hmax * plane); rblk.fill(0, 0, Hmax * plane);
  for (let z = 0; z < RW; z++) for (let x = 0; x < RW; x++) {
    let l = 15;
    for (let y = Hmax - 1; y >= 0; y--) {
      const t = rdata[x + z * RW + y * RC];
      if (lightBlocks(t)) break;
      l -= lightExtra(t);
      if (l <= 0) break;
      rsky[x + z * RW + y * RC] = l;
    }
  }
  const ems: Array<Array<{ x: number; y: number; z: number; t: number }>> = cls.map(() => []);
  for (let i = 0; i < Hmax * plane; i++) {
    const e = EMISSION[rdata[i]];
    if (!e) continue;
    rblk[i] = e;
    const y = (i / RC) | 0, rem = i - y * RC, x = rem % RW, z = (rem / RW) | 0;
    ems[((x / 16) | 0) + ((z / 16) | 0) * 3].push({ x: ox + x + 0.5, y: y + 0.5, z: oz + z + 0.5, t: rdata[i] });
  }
  return ems;
}
function jsBFS(Hmax: number) {
  for (let channel = 0; channel < 2; channel++) {
    const buf = channel === 0 ? rsky : rblk;
    let q2h = 0, q2t = 0;
    for (let i = 0; i < Hmax * RC; i++) {
      if (channel === 0) { if (rsky[i] > 0) rqueue[q2t++] = i; }
      else if (rblk[i] > 0) rqueue[q2t++] = i;
    }
    while (q2h < q2t) {
      const i = rqueue[q2h++];
      const l = buf[i];
      if (l <= 1) continue;
      const y = (i / RC) | 0, rem = i - y * RC, x = rem % RW, z = (rem / RW) | 0;
      for (let d = 0; d < 6; d++) {
        let nx = x, ny = y, nz = z;
        if (d === 0) nx++; else if (d === 1) nx--; else if (d === 2) ny++; else if (d === 3) ny--; else if (d === 4) nz++; else nz--;
        if (nx < 0 || nx >= RW || nz < 0 || nz >= RW || ny < 0 || ny >= Hmax) continue;
        const ni = nx + nz * RW + ny * RC;
        const t = rdata[ni];
        if (lightBlocks(t)) continue;
        const nl = l - 1 - lightExtra(t);
        if (nl > buf[ni]) {
          buf[ni] = nl;
          if (q2t < rqueue.length) rqueue[q2t++] = ni;
        }
      }
    }
  }
}

export function relightRegion(cx: number, cz: number) {
  const W = getW();
  const ox = cx * 16 - 16, oz = cz * 16 - 16;
  const { cls, Hmax } = gatherRegion(cx, cz);
  const rdataT = W ? W.rdata : rdata;
  assembleRdata(cls, Hmax, rdataT);
  const ems: Array<Array<{ x: number; y: number; z: number; t: number }>> = cls.map(() => []);
  let rskyT: Uint8Array<ArrayBufferLike> = rsky, rblkT: Uint8Array<ArrayBufferLike> = rblk;
  if (W) {
    W.ensureViews();
    // —— wasm 路径：种子 + 光源列表 + BFS 全部在 wasm 内完成 ——
    const n = W.relight(cx, cz, Hmax);
    for (let k = 0; k < n; k++) {
      const b = k * EMITTER_STRIDE;
      const ci = W.emit[b] | (W.emit[b + 1] << 8) | (W.emit[b + 2] << 16) | (W.emit[b + 3] << 24);
      const t = W.emit[b + 4] | (W.emit[b + 5] << 8);
      const x = W.emitF32[b / 4 + 2], y = W.emitF32[b / 4 + 3], z = W.emitF32[b / 4 + 4];
      if (ci >= 0 && ci < 9) ems[ci].push({ x, y, z, t });
    }
    rskyT = W.rsky; rblkT = W.rblk;
  } else {
    // 无 wasm 时 rdataT === rdata，上面 assembleRdata 已装配过一次：
    // 原实现在此重复装配同一份数据（每次多一轮 9×16×512×16 次拷贝）。
    const ems2 = jsSeeds(cls, Hmax, ox, oz);
    for (let ci = 0; ci < 9; ci++) ems[ci] = ems2[ci];
    jsBFS(Hmax);
  }
  // 第19波：ext 旁表光源（灵魂火把/灵魂灯笼/紫水晶芽…）不进 wasm BFS，
  // 在主通道 BFS 解之上补种 + 衰减扩散（ext 缺失时零开销）
  seedExtLights(cls, Hmax, rblkT, ox, oz);
  for (let ci = 0; ci < 9; ci++) cls[ci].emitters = ems[ci];
  return writeBack(cls, Hmax, rskyT, rblkT);
}

// —— 增量路径：单方块编辑（仅 wasm；JS 回退走全量） ——
// 前置：方块数据已更新（编辑后），但 3×3 区块光照仍是编辑前解（ch._lit === true）。
export function relightBlockDelta(cx: number, cz: number, wx: number, wy: number, wz: number) {
  const W = getW();
  if (!W) throw new Error('delta lighting requires WASM kernel');
  const ox = cx * 16 - 16, oz = cz * 16 - 16;
  const { cls, Hmax } = gatherRegion(cx, cz);
  W.ensureViews();
  assembleRdata(cls, Hmax, W.rdata);
  // 装入当前光照（编辑前解）——区域先按语义预填（数组之上=天空15/方块0，洞穴暗处由数组覆盖），
  // 再按各区块稀疏长度拷入，拆分高/低 4 位
  const rskyT = W.rsky, rblkT = W.rblk;
  rskyT.fill(15, 0, Hmax * RC);
  rblkT.fill(0, 0, Hmax * RC);
  for (let ci = 0; ci < 9; ci++) {
    const ch = cls[ci];
    const light = ch.light;
    if (!light) throw new Error(`chunk light unavailable: ${ch.cx},${ch.cz}`);
    const bx = (ci % 3) * 16, bz = ((ci / 3) | 0) * 16;
    const len = Math.min(light.length, 256 * Hmax);
    for (let y = 0; y * 256 < len; y++) for (let z = 0; z < 16; z++) {
      const s = y * 256 + z * 16;
      if (s >= len) break;
      const n = Math.min(16, len - s);
      const dSky = bx + (bz + z) * RW + y * RC;
      for (let x = 0; x < n; x++) {
        const v = light[s + x]; // 直拷索引：不再为每 (y,z) 分配 subarray 视图
        W.rsky[dSky + x] = v >> 4;
        W.rblk[dSky + x] = v & 15;
      }
    }
  }
  W.deltaLight(cx, cz, Hmax, wx, wy, wz);
  // 第19波：同上——增量路径也要补种 ext 光源（rblk 已装入当前解，取 max 幂等）
  seedExtLights(cls, Hmax, rblkT, ox, oz);
  // 光源列表：仅中心区块受影响——重扫其 EMISSION
  const chC = cls[4];
  const data = chC.data;
  if (!data) throw new Error(`chunk data unavailable: ${chC.cx},${chC.cz}`);
  const ems: Array<{ x: number; y: number; z: number; t: number }> = [];
  {
    const len = Math.min(data.length, 256 * Hmax);
    for (let i = 0; i < len; i++) {
      const e = EMISSION[data[i]];
      if (!e) continue;
      const y = (i / 256) | 0, rem = i - y * 256, x = rem % 16, z = (rem / 16) | 0;
      ems.push({ x: ox + 16 + x + 0.5, y: y + 0.5, z: oz + 16 + z + 0.5, t: data[i] });
    }
  }
  chC.emitters = ems;
  return writeBack(cls, Hmax, rskyT, rblkT);
}

export function getLightRaw(wx: number, wy: number, wz: number) {
  if (wy >= H) return 0xF0;
  if (wy < 0) return 0;
  const c = chunks.get(ckey(wx >> 4, wz >> 4));
  if (!c || !c.light) return 0xF0;
  if (wy > (c.maxY || 0) + 1) return 0xF0; // 稀疏数组之上视为全亮天空
  const idx = (wx & 15) + (wz & 15) * 16 + wy * 256;
  if (idx >= c.light.length) return 0xF0; // 数组按需分配，越界视为全亮天空
  return c.light[idx];
}
