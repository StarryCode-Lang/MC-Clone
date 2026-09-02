/* 我的世界 — 网页版
 * 世界存储与访问（区块 / getBlock / setBlock / 编辑持久化 / 按需数据释放）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { H } from './config';
import { AIR, BEDROCK, TORCH, TORCH_NX, TORCH_NZ, TORCH_PX, TORCH_PZ, isPlant } from './blocks';
import { genChunkData } from './worldgen';
import { relightRegion, relightBlockDelta } from './lighting';
import { buildChunkMesh, markFarDirty } from './mesher';
import { W } from './wasm/wasm';


/* ============================================================
   WORLD STORAGE + ACCESS
============================================================ */
export const chunks = new Map();
export const ckey = (cx, cz) => cx + ',' + cz;
export const chunkEdits = new Map(); // "cx,cz" → Map(索引 → 方块ID)：玩家编辑记录（数据释放后重建时回放）

export function computeTops(c) {
  // 每列最高非空气方块（y 值 + 方块类型），供远景 LOD 与光照使用；
  // 同时记录顶块所在连续实体柱的底 y（bots）：悬浮巨构（浮空大陆/天空之城/巨环）
  // 的远景壳依赖它画出有厚度的侧壁与底面，否则远景呈现"薄片"。
  c.maxY = 0;
  if (!c.tops) {
    c.tops = new Int16Array(256); c.topType = new Uint8Array(256);
    c.bots = new Int16Array(256); c.botType = new Uint8Array(256);
  } else { c.tops.fill(0); c.topType.fill(0); c.bots.fill(0); c.botType.fill(0); }
  let remaining = 256;
  for (let y = H - 1; y >= 0 && remaining > 0; y--) {
    const base = y * 256;
    for (let i = 0; i < 256; i++) {
      if (c.tops[i] !== 0 || c.topType[i] !== 0) continue;
      const t = c.data[base + i];
      if (t) {
        c.tops[i] = y; c.topType[i] = t; remaining--; if (y > c.maxY) c.maxY = y;
        let yb = y - 1;
        while (yb > 0 && c.data[yb * 256 + i] !== 0) yb--;
        if (yb <= 0 || c.data[yb * 256 + i] === 0) { // 到底=普通地形（bots 0）；遇空=悬空实体
          c.bots[i] = yb <= 0 ? 0 : yb + 1;
          if (c.bots[i] > 0) c.botType[i] = c.data[c.bots[i] * 256 + i] || t;
        }
      }
    }
  }
}
export function getChunk(cx, cz) {
  const k = ckey(cx, cz);
  let c = chunks.get(k);
  const wasFreed = c && c.data === null;
  const isNewChunk = !c;
  if (!c) {
    const data = genChunkData(cx, cz);
    c = { cx, cz, data, light: null, mesh: null, wmesh: null, maxY: 0, tops: null, topType: null, lodFar: false, dataFreed: false };
    chunks.set(k, c);
    applyChunkEdits(c);
    computeTops(c);
  } else if (wasFreed) {
    // 数据曾被释放（远景内存管理）：重新生成并回放玩家编辑
    c.data = genChunkData(cx, cz);
    applyChunkEdits(c);
    computeTops(c);
    c.dataFreed = false;
  }
  // 新生成/重建的区块若在远景带，标记其所在组需要重建（markFarDirty 自带近景过滤）
  if ((isNewChunk || wasFreed) && typeof markFarDirty === 'function') markFarDirty(cx, cz);
  return c;
}
function applyChunkEdits(c) {
  const em = chunkEdits.get(ckey(c.cx, c.cz));
  if (!em) return;
  for (const [i, t] of em) c.data[i] = t;
}
export function getBlock(x, y, z) {
  if (y < 0) return BEDROCK;
  if (y >= H) return AIR;
  return getChunk(x >> 4, z >> 4).data[((x & 15)) + ((z & 15)) * 16 + y * 256];
}
export function setBlock(x, y, z, t) {
  if (y < 1 || y >= H) return;
  const cx = x >> 4, cz = z >> 4;
  const k = ckey(cx, cz);
  const c = getChunk(cx, cz);
  const i = ((x & 15)) + ((z & 15)) * 16 + y * 256;
  const old = c.data[i];
  if (old === t) return;
  c.data[i] = t;
  // 记录玩家编辑：区块数据被远景内存管理释放后，重建时会回放这些修改
  let em = chunkEdits.get(k);
  if (!em) { em = new Map(); chunkEdits.set(k, em); }
  em.set(i, t);
  // 维护每列最高方块（远景 LOD 依赖）
  const ti = (x & 15) + (z & 15) * 16;
  if (t !== AIR && y > c.tops[ti]) { c.tops[ti] = y; c.topType[ti] = t; if (y > c.maxY) c.maxY = y; }
  else if (t === AIR && y === c.tops[ti]) {
    let yy = y - 1;
    while (yy > 0 && c.data[(x & 15) + (z & 15) * 16 + yy * 256] === AIR) yy--;
    c.tops[ti] = yy; c.topType[ti] = c.data[(x & 15) + (z & 15) * 16 + yy * 256];
  }
  // 维护列底（远景悬浮巨构侧壁/底面依赖）
  if (c.bots) {
    if (c.tops[ti] > 0) {
      let yb = c.tops[ti] - 1;
      while (yb > 0 && c.data[(x & 15) + (z & 15) * 16 + yb * 256] !== 0) yb--;
      c.bots[ti] = (yb > 0 && c.data[(x & 15) + (z & 15) * 16 + yb * 256] === 0) ? yb + 1 : 0;
      c.botType[ti] = c.bots[ti] > 0 ? (c.data[(x & 15) + (z & 15) * 16 + c.bots[ti] * 256] || c.topType[ti]) : 0;
    } else { c.bots[ti] = 0; c.botType[ti] = 0; }
  }
  // 放置方块抬高区块最高点时，扩容稀疏光照数组（保留旧内容——增量光照需要编辑前解）
  if (t !== AIR && y > c.maxY) {
    c.maxY = y;
    const need = 256 * Math.min(H, c.maxY + 2);
    if (!c.light || c.light.length < need) {
      const nl = new Uint8Array(need);
      if (c.light) nl.set(c.light);
      c.light = nl;
    }
  }
  // 挖掉方块时，依附物失去支撑一并破坏（植物 / 顶置火把 / 墙式火把）
  if (t === AIR) {
    if (y + 1 < H) {
      const above = c.data[(x & 15) + (z & 15) * 16 + (y + 1) * 256];
      if (isPlant(above) || above === TORCH) setBlock(x, y + 1, z, AIR);
    }
    if (getBlock(x + 1, y, z) === TORCH_PX) setBlock(x + 1, y, z, AIR);
    if (getBlock(x - 1, y, z) === TORCH_NX) setBlock(x - 1, y, z, AIR);
    if (getBlock(x, y, z + 1) === TORCH_PZ) setBlock(x, y, z + 1, AIR);
    if (getBlock(x, y, z - 1) === TORCH_NZ) setBlock(x, y, z - 1, AIR);
  }
  // 纯植物变动不影响光照；其余情况更新 3x3 区域光照
  // 增量路径（wasm + 区块已有光照解）：局部 delta BFS；否则全量重算
  const lightInert = (isPlant(t) && (old === AIR || isPlant(old))) || (t === AIR && isPlant(old));
  let changed = null;
  if (!lightInert || !c.light) {
    if (W && c._lit === true) changed = relightBlockDelta(cx, cz, x, y, z);
    else changed = relightRegion(cx, cz);
  }
  const lx = x & 15, lz = z & 15;
  buildChunkMesh(c);
  if (changed) {
    for (const ch of changed) if (ch !== c && (ch.mesh || ch.wmesh)) buildChunkMesh(ch);
  } else {
    if (lx === 0) rebuildIfMeshed(cx - 1, cz); if (lx === 15) rebuildIfMeshed(cx + 1, cz);
    if (lz === 0) rebuildIfMeshed(cx, cz - 1); if (lz === 15) rebuildIfMeshed(cx, cz + 1);
  }
}
function rebuildIfMeshed(cx, cz) {
  const c = chunks.get(ckey(cx, cz));
  if (c && (c.mesh || c.wmesh)) buildChunkMesh(c);
}
