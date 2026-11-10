/* 我的世界 — 网页版
 * 世界存储与访问（区块 / getBlock / setBlock / 编辑持久化 / 按需数据释放）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { H, SEED } from './config';
import { AIR, BEDROCK, TORCH, TORCH_NX, TORCH_NZ, TORCH_PX, TORCH_PZ, isFarmland, isPlant, isRedstoneDetail } from './blocks';
import { computeTops, genChunkData } from './worldgen';
import { relightRegion, relightBlockDelta } from './lighting';
import { buildChunkMesh, markFarDirty } from './mesher';
import { getW } from './wasm/registry';
import { markSaveDirty } from './savedata'; // 存档脏标记（零依赖模块，避免与 save.ts 循环导入）
import { notifyFluid } from './fluid'; // 简化流体调度（仅玩家 setBlock 路径触发；世界生成/存档回放不走此处）
import { notifyCrops, registerChunkCrops } from './crops'; // 耕地湿度/作物生长登记（同流体模式：世界生成与回放走扫描登记）
import { notifyRedstone } from './redstone'; // 红石网络重算登记（同流体模式）
import { notifyRails } from './rails'; // 轨道形状重排（红石 IV；扩展方块）
import { stampWorldgenExt } from './extworldgen'; // R18 扩展方块世界生成（紫水晶晶洞）
import type { Chunk } from './chunktypes';


/* ============================================================
   WORLD STORAGE + ACCESS
============================================================ */
export const chunks = new Map<string, Chunk>();
export const ckey = (cx: number, cz: number): string => cx + ',' + cz;
export type ChunkEdits = Map<number, number>;
export const chunkEdits = new Map<string, ChunkEdits>(); // "cx,cz" → Map(索引 → 方块ID)：玩家编辑记录（数据释放后重建时回放）

/* —— 同步回退侧缓存（recently-evicted snapshot）——
 * getChunk 是同步的而 IndexedDB 是异步的：区块数据被流送层释放（mesher 内存管理）后，
 * 异步路径走 cacheGet 命中缓存，但同步物理/交互回退只会从噪声重生成。
 * 若玩家曾在该区块编辑过，这里保留带编辑的数据快照（有界 LRU，64 区块约 8MB），
 * getChunk 重建时优先采用快照（再幂等回放 chunkEdits），编辑永不丢失。快照直接复用
 * 当前区块数组；这样连续编辑不会为每次 setBlock 再复制一份 128 KiB，区块卸载后仍由
 * snap.slice() 生成新的可写数组。
 */
const RECENT_MAX = 64;
const recentChunkData = new Map<string, Uint8Array>(); // "seed:cx:cz" → Uint8Array 快照
const snapKey = (cx: number, cz: number): string => SEED + ':' + cx + ':' + cz;
function snapshotChunkData(cx: number, cz: number, data: Uint8Array): void {
  const k = snapKey(cx, cz);
  if (recentChunkData.has(k)) recentChunkData.delete(k);
  recentChunkData.set(k, data);
  while (recentChunkData.size > RECENT_MAX) {
    const oldest = recentChunkData.keys().next().value;
    if (oldest === undefined) break;
    recentChunkData.delete(oldest);
  }
}

function requireChunkData(c: Chunk): Uint8Array {
  if (!c.data) throw new Error(`chunk data unavailable: ${c.cx},${c.cz}`);
  return c.data;
}

export function getChunk(cx: number, cz: number): Chunk {
  const k = ckey(cx, cz);
  let c = chunks.get(k);
  const wasFreed = c && c.data === null;
  const isNewChunk = !c;
  if (!c) {
    const snap = recentChunkData.get(snapKey(cx, cz));
    const data = snap ? snap.slice() : genChunkData(cx, cz); // 优先快照（可能含上一次释放前的编辑），否则噪声重生成
    c = { cx, cz, data, light: null, mesh: null, wmesh: null, maxY: 0, tops: null, topType: null, bots: null, botType: null, lodFar: false, dataFreed: false };
    chunks.set(k, c);
    stampWorldgenExt(c); // R18：晶洞等扩展结构（确定性重放，两路径同语义）
    applyChunkEdits(c); // 编辑记录幂等回放（同步路径与异步 cacheGet 路径同语义）
    computeTops(c);
    registerChunkCrops(c.cx, c.cz, data); // 农业登记（世界生成/回放不走 setBlock）
  } else if (wasFreed) {
    // 数据曾被释放（远景内存管理）：优先快照，否则重新生成；再回放玩家编辑
    const snap = recentChunkData.get(snapKey(cx, cz));
    c.data = snap ? snap.slice() : genChunkData(cx, cz);
    stampWorldgenExt(c);
    applyChunkEdits(c);
    computeTops(c);
    registerChunkCrops(c.cx, c.cz, c.data); // 重新登记（卸载期间被 tick 清除）
    c.dataFreed = false;
  }
  // 新生成/重建的区块若在远景带，标记其所在组需要重建（markFarDirty 自带近景过滤）
  if ((isNewChunk || wasFreed) && typeof markFarDirty === 'function') markFarDirty(cx, cz);
  return c;
}
/** 编辑回放（ext 感知）：>255 的方块进旁表、u8 数据区写 AIR。流送/缓存重建路径共用。 */
export function applyChunkEdits(c: Chunk): void {
  const em = chunkEdits.get(ckey(c.cx, c.cz));
  if (!em) return;
  const data = requireChunkData(c);
  for (const [i, t] of em) {
    if (t > 255) {
      if (!c.ext) c.ext = new Map<number, number>();
      c.ext.set(i, t);
      data[i] = 0;
    } else {
      if (c.ext) c.ext.delete(i);
      data[i] = t;
    }
  }
}
/** 已加载区块的每列最高方块表；未加载返回 null（不触发按需生成）。
 *  降水遮挡等只读查询用这个入口，避免为远处列提前生成区块。 */
export function columnTops(cx: number, cz: number): Int16Array | null {
  const c = chunks.get(ckey(cx, cz));
  return c && c.tops ? c.tops : null;
}
export function getBlock(x: number, y: number, z: number): number {
  if (y < 0) return BEDROCK;
  if (y >= H) return AIR;
  const c = getChunk(x >> 4, z >> 4);
  const i = ((x & 15)) + ((z & 15)) * 16 + y * 256;
  const ex = c.ext;
  if (ex) { const e = ex.get(i); if (e !== undefined) return e; } // 扩展方块（>255，D463）
  return requireChunkData(c)[i];
}
export function setBlock(x: number, y: number, z: number, t: number): void {
  if (y < 1 || y >= H) return;
  const cx = x >> 4, cz = z >> 4;
  const k = ckey(cx, cz);
  const c = getChunk(cx, cz);
  const i = ((x & 15)) + ((z & 15)) * 16 + y * 256;
  const data = requireChunkData(c);
  const oldExt = c.ext ? c.ext.get(i) : undefined;
  const old = oldExt !== undefined ? oldExt : data[i];
  if (old === t) return;
  if (t > 255) {
    // 扩展方块（>255）：旁表记录；u8 数据区写 AIR（不进区块网格/光照/wasm，边界见日志）
    if (!c.ext) c.ext = new Map<number, number>();
    c.ext.set(i, t);
    data[i] = 0;
  } else {
    if (c.ext) c.ext.delete(i);
    data[i] = t;
  }
  c.farColumns = undefined;
  // 记录玩家编辑：区块数据被远景内存管理释放后，重建时会回放这些修改
  let em = chunkEdits.get(k);
  if (!em) { em = new Map<number, number>(); chunkEdits.set(k, em); }
  em.set(i, t);
  markSaveDirty(); // 玩家编辑：置存档脏标记（30s 定时器/页面隐藏时统一序列化）
  snapshotChunkData(cx, cz, data); // 同步回退侧缓存同步更新（有界，见 recentChunkData 注释）
  // 维护每列最高方块（远景 LOD 依赖）
  const ti = (x & 15) + (z & 15) * 16;
  if (!c.tops || !c.topType || !c.bots || !c.botType) computeTops(c);
  const tops = c.tops;
  const topType = c.topType;
  const bots = c.bots;
  const botType = c.botType;
  if (!tops || !topType || !bots || !botType) throw new Error('chunk summary unavailable');
  if (t !== AIR && y >= tops[ti]) {
    // Replacing a block at the current top must update topType as well; the
    // old strict comparison left the far LOD showing the removed material.
    tops[ti] = y; topType[ti] = t;
    if (y > c.maxY) c.maxY = y;
  }
  else if (t === AIR && y === tops[ti]) {
    let yy = y - 1;
    while (yy > 0 && data[(x & 15) + (z & 15) * 16 + yy * 256] === AIR) yy--;
    tops[ti] = yy; topType[ti] = data[(x & 15) + (z & 15) * 16 + yy * 256];
    c.maxY = 0;
    for (let q = 0; q < tops.length; q++) if (tops[q] > c.maxY) c.maxY = tops[q];
  }
  // 维护列底（远景悬浮巨构侧壁/底面依赖）
  if (tops[ti] > 0) {
    let yb = tops[ti] - 1;
    while (yb > 0 && data[(x & 15) + (z & 15) * 16 + yb * 256] !== 0) yb--;
    bots[ti] = (yb > 0 && data[(x & 15) + (z & 15) * 16 + yb * 256] === 0) ? yb + 1 : 0;
    botType[ti] = bots[ti] > 0 ? (data[(x & 15) + (z & 15) * 16 + bots[ti] * 256] || topType[ti]) : 0;
  } else { bots[ti] = 0; botType[ti] = 0; }
  // 放置方块抬高区块最高点时，扩容稀疏光照数组（保留旧内容——增量光照需要编辑前解）
  if (t !== AIR && y >= c.maxY) {
    const need = 256 * Math.min(H, c.maxY + 2);
    if (!c.light || c.light.length < need) {
      const nl = new Uint8Array(need);
      if (c.light) nl.set(c.light);
      c.light = nl;
    }
  }
  // 挖掉方块时，依附物失去支撑一并破坏（植物 / 顶置火把 / 墙式火把 / 红石元件）
  if (t === AIR) {
    if (y + 1 < H) {
      const above = data[(x & 15) + (z & 15) * 16 + (y + 1) * 256];
      if (isPlant(above) || above === TORCH || isRedstoneDetail(above)) setBlock(x, y + 1, z, AIR);
    }
    if (getBlock(x + 1, y, z) === TORCH_PX) setBlock(x + 1, y, z, AIR);
    if (getBlock(x - 1, y, z) === TORCH_NX) setBlock(x - 1, y, z, AIR);
    if (getBlock(x, y, z + 1) === TORCH_PZ) setBlock(x, y, z + 1, AIR);
    if (getBlock(x, y, z - 1) === TORCH_NZ) setBlock(x, y, z - 1, AIR);
  }
  // 纯植物变动不影响光照；耕地湿度变化（同为不透明块）也不影响；其余情况更新 3x3 区域光照
  // 增量路径（wasm + 区块已有光照解）：局部 delta BFS；否则全量重算
  const lightInert = (isPlant(t) && (old === AIR || isPlant(old))) || (t === AIR && isPlant(old)) || (isFarmland(t) && isFarmland(old));
  let changed: Set<Chunk> | null = null;
  if (!lightInert || !c.light) {
    const W = getW();
    if (W && c._lit === true) changed = relightBlockDelta(cx, cz, x, y, z);
    else changed = relightRegion(cx, cz);
  }
  const lx = x & 15, lz = z & 15;
  c.meshVer = (c.meshVer || 0) + 1; // worker 网格结果版本号：编辑使在途结果过期（亦是 worker 数据缓存版本）
  // —— 重建批处理：标记脏区块，帧末（updateChunks 开头）统一 flush ——
  // 同帧多次编辑（挖放连击/依附物连锁/爆炸）每个受影响区块只重建一次
  markChunkDirty(cx, cz, true);
  if (changed) {
    for (const ch of changed) {
      ch.meshVer = (ch.meshVer || 0) + 1; // 光照被增量更新波及：worker 缓存同步失效
      if (ch !== c && (ch.mesh || ch.wmesh)) markChunkDirty(ch.cx, ch.cz, false);
    }
  } else {
    if (lx === 0) markChunkDirty(cx - 1, cz, false); if (lx === 15) markChunkDirty(cx + 1, cz, false);
    if (lz === 0) markChunkDirty(cx, cz - 1, false); if (lz === 15) markChunkDirty(cx, cz + 1, false);
  }
  notifyRails(x, y, z, old, t); // 轨道形状重排（D466：自身与四邻按新连接重排；早退防级联）
  // 简化流体调度：玩家改动波及液体时入队（帧末 updateFluid 按预算处理，仍走本函数的脏网格批处理）
  notifyFluid(x, y, z, old, t);
  // 耕地/作物登记（湿度变化与生长阶段推进都走 setBlock，tick 集合持续有效）
  notifyCrops(x, y, z, old, t);
  // 红石网络登记（元件增删/依附方块变化 → 帧内按预算重算供电与元件状态）
  notifyRedstone(x, y, z, old, t);
}
// —— 脏区块集合：true=强制重建（编辑中心区块，即使尚无网格）；false=仅已建网格时重建 ——
export const dirtyMeshes = new Map<string, boolean>();
function markChunkDirty(cx: number, cz: number, force: boolean): void {
  const k = ckey(cx, cz);
  if (force || !dirtyMeshes.has(k)) dirtyMeshes.set(k, force);
}
// 帧末统一重建（mesher.updateChunks 每帧调用；保持在 delta_light 即时更新之后，光照始终正确）
export function flushDirtyMeshes(maxMs = Infinity): void {
  if (!dirtyMeshes.size) return;
  const started = performance.now();
  for (const [k, force] of dirtyMeshes) {
    if (performance.now() - started >= maxMs) break;
    dirtyMeshes.delete(k);
    const c = chunks.get(k);
    if (!c || !c.data) continue; // 已卸载/数据已释放
    if (!force && !c.mesh && !c.wmesh) continue;
    buildChunkMesh(c);
  }
}
