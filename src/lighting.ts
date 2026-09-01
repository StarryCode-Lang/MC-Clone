/* 我的世界 — 网页版
 * 体素光照引擎（天空光 + 方块光洪水填充）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { H } from './config';
import { EMISSION, lightBlocks, lightExtra } from './blocks';
import { chunks, ckey, getChunk } from './world';
import { W } from './wasm/wasm';


/* ============================================================
   光照引擎（体素洪水填充：天空光 + 方块光，洞穴会变暗）
   每格光照 1 字节：高 4 位天空光，低 4 位方块光（0-15）
   性能：只处理到 3x3 区块最高非空气方块（maxY）+2 的高度，
   光照数组按需分配（稀疏），使 H=512 的世界依然可以实时重算。
============================================================ */
const RW = 48, RC = RW * RW;                       // 3x3 区块合并区域
const rsky = new Uint8Array(RW * RW * H);
const rblk = new Uint8Array(RW * RW * H);
const rdata = new Uint8Array(RW * RW * H);
const rqueue = new Int32Array(1 << 22);

export function relightRegion(cx, cz) {
  const ox = cx * 16 - 16, oz = cz * 16 - 16;
  const cls = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) cls.push(getChunk(cx + dx, cz + dz));
  // 只需处理到区域最高方块 + 2 的高度
  let Hmax = 2;
  for (const ch of cls) Hmax = Math.max(Hmax, (ch.maxY || 0) + 2);
  Hmax = Math.min(H, Hmax);
  const plane = RW * RW; // 一层的数据量
  for (const ch of cls) {
    const need = 256 * Hmax;
    if (!ch.light || ch.light.length < need) ch.light = new Uint8Array(need); // 稀疏光照数组
  }
  // 拷贝方块数据（按行复制，只到 Hmax；wasm 可用时直接写入 wasm 内存省一次拷贝）
  const rdataT = W ? W.rdata : rdata;
  for (let ci = 0; ci < 9; ci++) {
    const ch = cls[ci];
    const bx = (ci % 3) * 16, bz = ((ci / 3) | 0) * 16;
    for (let y = 0; y < Hmax; y++) for (let z = 0; z < 16; z++) {
      const s = z * 16 + y * 256;
      rdataT.set(ch.data.subarray(s, s + 16), bx + (bz + z) * RW + y * RC);
    }
  }
  const ems = cls.map(() => []);
  let rskyT = rsky, rblkT = rblk;
  if (W) {
    // —— wasm 路径：种子 + 光源列表 + BFS 全部在 wasm 内完成 ——
    const n = W.relight(cx, cz, Hmax);
    for (let k = 0; k < n; k++) {
      const b = k * 20;
      const ci = W.emit[b] | (W.emit[b + 1] << 8) | (W.emit[b + 2] << 16) | (W.emit[b + 3] << 24);
      const t = W.emit[b + 4] | (W.emit[b + 5] << 8);
      const x = W.emitF32[b / 4 + 2], y = W.emitF32[b / 4 + 3], z = W.emitF32[b / 4 + 4];
      if (ci >= 0 && ci < 9) ems[ci].push({ x, y, z, t });
    }
    rskyT = W.rsky; rblkT = W.rblk;
  } else {
    rsky.fill(0, 0, Hmax * plane); rblk.fill(0, 0, Hmax * plane);
    // 天空光种子：每列自上而下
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
    // 方块光种子（荧石 / 蜡烛），同时记录光源世界坐标（供火苗动画与动态点光）
    for (let i = 0; i < Hmax * plane; i++) {
      const e = EMISSION[rdata[i]];
      if (!e) continue;
      rblk[i] = e;
      const y = (i / RC) | 0, rem = i - y * RC, x = rem % RW, z = (rem / RW) | 0;
      ems[((x / 16) | 0) + ((z / 16) | 0) * 3].push({ x: ox + x + 0.5, y: y + 0.5, z: oz + z + 0.5, t: rdata[i] });
    }
    // BFS 传播（先天空光后台块光，逐通道重建队列）
    for (let channel = 0; channel < 2; channel++) {
      const buf = channel === 0 ? rsky : rblk;
      let q2h = 0, q2t = 0;
      for (let i = 0; i < Hmax * plane; i++) {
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
  for (let ci = 0; ci < 9; ci++) cls[ci].emitters = ems[ci];
  // 写回各区块并检测变化（超出区块自身稀疏数组高度的写入会被忽略——那里没有方块，无需光照）
  const changedSet = new Set();
  for (let ci = 0; ci < 9; ci++) {
    const ch = cls[ci];
    const bx = (ci % 3) * 16, bz = ((ci / 3) | 0) * 16;
    const hadOld = ch._lit === true;
    const chHmax = Math.min(Hmax, (ch.maxY || 0) + 2);
    let diff = false;
    for (let y = 0; y < chHmax; y++) for (let z = 0; z < 16; z++) {
      const src = bx + (bz + z) * RW + y * RC;
      const dst = z * 16 + y * 256;
      for (let x = 0; x < 16; x++) {
        const v = (rskyT[src + x] << 4) | rblkT[src + x];
        if (hadOld && ch.light[dst + x] !== v) diff = true;
        ch.light[dst + x] = v;
      }
    }
    if (hadOld && diff) changedSet.add(ch);
    ch._lit = true;
  }
  return changedSet;
}
export function getLightRaw(wx, wy, wz) {
  if (wy >= H) return 0xF0;
  if (wy < 0) return 0;
  const c = chunks.get(ckey(wx >> 4, wz >> 4));
  if (!c || !c.light) return 0xF0;
  if (wy > (c.maxY || 0) + 1) return 0xF0; // 稀疏数组之上视为全亮天空
  const idx = (wx & 15) + (wz & 15) * 16 + wy * 256;
  if (idx >= c.light.length) return 0xF0; // 数组按需分配，越界视为全亮天空
  return c.light[idx];
}
