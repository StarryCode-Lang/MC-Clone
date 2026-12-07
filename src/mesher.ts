/* 我的世界 — 网页版
 * 网格构建（渲染着色器 / AO / 区块流送）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { CHUNK, CONTINUOUS_VOXELS, H, RD, SEED, UNLOAD, detailedMeshRadius, voxelViewLimit, _setLastPC, _setPending, _setPendingIdx, lastPC, pending, pendingIdx } from './config';
import { AIR, BEDROCK, BLOCKS, CANDLE, GLASS, GLOWSTONE, LC_T, OPAQUE, TORCH, TORCH_NX, TORCH_PX, TORCH_PZ, WATER, isBed, isChest, isPlant, isTorch, chestFrontDir, lightBlocks, isRepeater,
  isRedstoneTorch, isRedstoneDetail, isRedstoneWire, isRedstonePart, isLever, LEVER_ON, BUTTON_WOOD_ON, BUTTON_STONE_ON, isFlatDecor, SNOW_LAYER,
  isDoor, DOOR_WOOD, DOOR_IRON, BREWING_STAND, isComparator,
  wireShapeMask, wireShapeTile } from './blocks'; // 第14波：红石线连接形状贴图（四邻掩码 → 图集 tile）
import { waterHeightAt, waterCornerHeight, reconstructFlowLevels } from './fluid';
import { hash2 } from './noise';
import { tileUV } from './atlas';
import { writeQuadTileOrigins } from './tileuv';
import { applyChunkEdits, chunkEdits, chunks, ckey, ckeyDecode, dirtyMeshes, flushDirtyMeshes, getBlock, getChunk, registerChunkExtCells, setSyncGenAnchor } from './world';
import { stampWorldgenExt } from './extworldgen';
import { extCellUnregisterChunk } from './ext_registry'; // 第0波：区块卸载 → ext 登记批量注销（渲染对账与批释放由各消费者自愈）
import { unregisterChunkSpawners } from './spawner_registry'; // 第10波：刷怪笼登记随区块数据释放/卸载注销
import { geologyUnregisterChunk } from './geology_registry'; // 第15波：生长件登记随区块数据释放/卸载注销
import { fireUnregisterChunk } from './fire_registry'; // 第17波：火焰登记随区块数据释放/卸载注销
import { campfireUnregisterChunk } from './campfire'; // 第17波：营火登记随区块数据释放/卸载注销
import { lightningRodUnregisterChunk } from './lightning_rod'; // 第13波：避雷针登记随区块数据释放/卸载注销
import { getLightRaw, relightRegion } from './lighting';
import { scene } from './render';
import { BED_TOP_HEIGHT, opaqueCullNeighbor, player } from './player';
import { getW } from './wasm/registry';
import { acquireTerrainMesh, recycleTerrainMesh } from './mesh_pool';
import { chunkGroupHasCoverage, markChunkGroupDirty, markChunkGroupRemoved, rebuildDirtyGroups } from './chunk_group';
import { dropChunkState, enqueueGenDone, resetStreamBudget, stream, streamReady, requestGen, requestMesh, requestLightFor, inflightGenCount, pumpGenDone, meshQueuePush, pumpMeshQueue, pumpMeshReplies, meshReplyBacklog } from './stream';
import { cacheGet, cachePut } from './cache';
import { computeTops } from './worldgen';
import { frameNo } from './frame_clock';
import type { Chunk } from './chunktypes';
import { matOpaque, matTerrain, matWater, matWaterDirect } from './mesher_materials';
import { createHorizon } from './horizon';
import { FAR_GROUP, createFarLod } from './far_lod';
import type { FarGroup } from './far_lod';
import { encodeFarColumns } from './far_columns';

export { matOpaque, uDayUniform, uLightsUniform, uTimeUniform } from './mesher_materials';



/* ============================================================
   MESHING (culled faces + baked vertex AO + directional shade)
============================================================ */
type Vec3 = [number, number, number];
interface FaceDef { n: Vec3; axis: 0 | 1 | 2; s: number; c: Vec3[]; u: Array<[number, number]> }
interface MeshResult {
  pos: Float32Array; shade: Float32Array; skyl: Float32Array; blockl: Float32Array; uv: Float32Array; ind: Uint32Array;
  wpos: Float32Array; wshade: Float32Array; wskyl: Float32Array; wblockl: Float32Array; wuv: Float32Array; wind: Uint32Array;
}

export const FACES: FaceDef[] = [
  { n: [1, 0, 0],  axis: 0, s: 0.6, c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], u: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { n: [-1, 0, 0], axis: 0, s: 0.6, c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], u: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { n: [0, 1, 0],  axis: 1, s: 1.00, c: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], u: [[0, 0], [0, 1], [1, 1], [1, 0]] },
  { n: [0, -1, 0], axis: 1, s: 0.5, c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], u: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { n: [0, 0, 1],  axis: 2, s: 0.8, c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], u: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { n: [0, 0, -1], axis: 2, s: 0.8, c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], u: [[0, 0], [1, 0], [1, 1], [0, 1]] },
];
const AO_CURVE = [0.45, 0.66, 0.84, 1.0];
/* ============================================================
   几何属性池（size-class 复用，消除逐次建网的 .slice()/Float32Array 分配垃圾）
   - acquireBuf 返回"池容量 × 4 字节 buffer 上的精确长度视图"（byteOffset 恒 0，
     three 各后端对视图均按 array.length/count 处理，无额外拷贝）
   - 网格 geometry 释放时（disposeMeshGeo）把 buffer 归还池；超过每级保留额度的交给 GC
   - worker transferable 路径的 buffer 不属于池（pooledBufs 弱集合判定），释放时自然跳过
============================================================ */
const POOL_CLASSES = [4096, 16384, 65536, 262144, 1048576]; // 元素数（f32/u32 通用 4 字节）
const POOL_KEEP: Record<number, number> = { 4096: 24, 16384: 12, 65536: 6, 262144: 3, 1048576: 2 };
const poolFree = new Map<number, ArrayBuffer[]>();
const pooledBufs = new WeakSet<ArrayBuffer>();
const poolSeen = new WeakSet<ArrayBuffer>();
export const meshPoolStats = { acq: 0, hit: 0, rel: 0, drop: 0 };

function acquireBuf(kind: 'f32' | 'u32', n: number): { view: Float32Array | Uint32Array; buf: ArrayBuffer } {
  meshPoolStats.acq++;
  let cls = 0;
  while (cls < POOL_CLASSES.length && POOL_CLASSES[cls] < n) cls++;
  if (cls === POOL_CLASSES.length) { // 超最大等级：精确一次性分配（不入池）
    const buf = new ArrayBuffer(n * 4);
    return { view: kind === 'f32' ? new Float32Array(buf) : new Uint32Array(buf), buf };
  }
  const cap = POOL_CLASSES[cls];
  const free = poolFree.get(cap);
  const buf = free && free.length ? free.pop()! : new ArrayBuffer(cap * 4);
  if (free && free.length === 0) poolFree.delete(cap);
  if (poolSeen.has(buf)) meshPoolStats.hit++; else poolSeen.add(buf);
  pooledBufs.add(buf);
  return { view: kind === 'f32' ? new Float32Array(buf, 0, n) : new Uint32Array(buf, 0, n), buf };
}

function releaseBuf(buf: ArrayBuffer | null | undefined) {
  if (!buf || !pooledBufs.has(buf)) return; // 非池缓冲（worker 转移/一次性）：交给 GC
  pooledBufs.delete(buf);
  const idx = POOL_CLASSES.indexOf(buf.byteLength >>> 2);
  if (idx < 0) { meshPoolStats.drop++; return; }
  const cap = POOL_CLASSES[idx];
  let free = poolFree.get(cap);
  if (!free) { free = []; poolFree.set(cap, free); }
  if (free.length < POOL_KEEP[cap]) { free.push(buf); meshPoolStats.rel++; }
  else meshPoolStats.drop++;
}
globalThis.__mcMeshPool = meshPoolStats;

// 从源 TypedArray 拷入池视图（wasm 路径：代替 .slice()）
function pooledFrom(src: Float32Array, n: number, kind: 'f32'): Float32Array;
function pooledFrom(src: Uint32Array, n: number, kind: 'u32'): Uint32Array;
function pooledFrom(src: Float32Array | Uint32Array, n: number, kind: 'f32' | 'u32'): Float32Array | Uint32Array {
  const a = acquireBuf(kind, n);
  a.view.set(src.subarray(0, n));
  return a.view;
}
/** tileOrigin 属性走缓冲池（与其它 11 个属性一致）。
 *  原实现直接用 tileuv.quadTileOrigins(u_) 的新分配数组：既不入池（releaseBuf 因
 *  pooledBufs.has() 为 false 直接 return），最大 2.4MB/网格也全靠 GC。 */
function pooledTileOrigins(u_: Float32Array): Float32Array {
  const a = acquireBuf('f32', u_.length);
  writeQuadTileOrigins(u_, a.view as Float32Array, 0);
  return a.view as Float32Array;
}
/* —— wasm 网格化路径：3×3 数据/光照拷入 wasm 内存，结果拷回池视图 ——
   与 JS 路径逐步等价；容量超限或异常时返回 null 回退 JS（回退可见：警告一次 + 计数器） */
export const meshFallbackStats = { wasmFail: 0, jsFallback: 0, warned: false };
globalThis.__mcMeshFallback = meshFallbackStats;

function meshWasm(c: Chunk): MeshResult | null {
  const W = getW();
  if (!W) return null;
  W.ensureViews();
  const DSZ = 16 * 16 * 512;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) getChunk(c.cx + dx, c.cz + dz);
  const my = [0, 0, 0, 0, 0, 0, 0, 0, 0], ll = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const ch = chunks.get(ckey(c.cx + dx, c.cz + dz));
    const k = (dx + 1) + (dz + 1) * 3;
    if (!ch || !ch.data) return null;
    W.data.set(ch.data, k * DSZ);
    const lo = k * DSZ;
    if (ch.light) W.light.set(ch.light, lo); else W.light.fill(0, lo, lo + DSZ);
    my[k] = ch.maxY || 0; ll[k] = ch.light ? ch.light.length : 0;
  }
  const yTop = Math.min(H, (c.maxY || 0) + 1);
  const rc = W.meshChunk(c.cx, c.cz, yTop, my, ll);
  if (rc !== 0) {
    meshFallbackStats.wasmFail++;
    globalThis.__mcMeshFallback = meshFallbackStats;
    if (!meshFallbackStats.warned) {
      meshFallbackStats.warned = true;
      console.warn('[mesher] wasm 网格化容量超限（rc=' + rc + '）→ 本区块回退 JS 路径（每会话警告一次）', { cx: c.cx, cz: c.cz });
    }
    return null;
  }
  const ov = W.counts[0], ofc = W.counts[1], wv = W.counts[2], wfc = W.counts[3];
  if (ov < 0 || wv < 0) return null;
  return {
    pos: pooledFrom(W.oPos, ov * 3, 'f32'), shade: pooledFrom(W.oShade, ov, 'f32'), skyl: pooledFrom(W.oSkyl, ov, 'f32'),
    blockl: pooledFrom(W.oBlockl, ov, 'f32'), uv: pooledFrom(W.oUv, ov * 2, 'f32'), ind: pooledFrom(W.oInd, ofc * 6, 'u32'),
    wpos: pooledFrom(W.wPos, wv * 3, 'f32'), wshade: pooledFrom(W.wShade, wv, 'f32'), wskyl: pooledFrom(W.wSkyl, wv, 'f32'),
    wblockl: pooledFrom(W.wBlockl, wv, 'f32'), wuv: pooledFrom(W.wUv, wv * 2, 'f32'), wind: pooledFrom(W.wInd, wfc * 6, 'u32'),
  };
}

// 网格创建尾段（wasm 主线程路径与 worker 结果共用）：dispose 旧网格 + 建新网格
export function applyMeshResult(c: Chunk, r: MeshResult) {
  const wx0 = c.cx * 16, wz0 = c.cz * 16;
  const oldMesh = c.mesh;
  const oldWaterMesh = c.wmesh;
  function makeMesh(existing: THREE.Mesh | null, p: Float32Array, sh_: Float32Array, sl_: Float32Array, bl_: Float32Array, u_: Float32Array, i_: Uint32Array, mat: THREE.Material, order: number) {
    if (!i_.length) { if (existing) disposeMeshGeo(existing); return null; }
    const g = new THREE.BufferGeometry();
    // 池视图直接作属性（BufferAttribute 不拷贝；数组长度=实际顶点数，包围球/绘制均按精确长度）
    g.setAttribute('position', new THREE.BufferAttribute(p as Float32Array, 3));
    g.setAttribute('shade', new THREE.BufferAttribute(sh_ as Float32Array, 1));
    g.setAttribute('skyl', new THREE.BufferAttribute(sl_ as Float32Array, 1));
    g.setAttribute('blockl', new THREE.BufferAttribute(bl_ as Float32Array, 1));
    g.setAttribute('uv', new THREE.BufferAttribute(u_ as Float32Array, 2));
    g.setAttribute('tileOrigin', new THREE.BufferAttribute(pooledTileOrigins(u_), 2));
    // wasm 路径 i_ 是 Uint32Array：three 的 setIndex 对 TypedArray 只存不包，渲染端 attribute.array 会是 undefined
    g.setIndex(new THREE.BufferAttribute(i_, 1));
    g.computeBoundingSphere();
    return reuseOrCreateMesh(existing, g, mat, order, wx0, wz0);
  }
  // 先把新几何完整建好并挂到（复用的）Mesh 上，再释放旧几何。即使重建发生在交互或
  // worker 回包期间，渲染循环也不会观察到“旧层已删、新层未就绪”的空窗。
  c.mesh = makeMesh(oldMesh, r.pos, r.shade, r.skyl, r.blockl, r.uv, r.ind, matTerrain, 0);
  c.wmesh = makeMesh(oldWaterMesh, r.wpos, r.wshade, r.wskyl, r.wblockl, r.wuv, r.wind, matWater, 1);
  if (c.mesh) registerCullMesh(c.mesh, wx0 + 8, wz0 + 8);
  if (c.wmesh) registerCullMesh(c.wmesh, wx0 + 8, wz0 + 8);
  markChunkGroupDirty(c.cx, c.cz); // 所在组需要把该区块的新几何写入组缓冲
  finishNearHandoff(c);
}

function finishNearHandoff(c: Chunk) {
  const dx = c.cx - Math.floor(player.pos.x / 16), dz = c.cz - Math.floor(player.pos.z / 16);
  if (c.lodFar && dx * dx + dz * dz <= detailedMeshRadius() ** 2 && (c.mesh || c.wmesh)) {
    c.lodFar = false;
    markFarDirty(c.cx, c.cz);
  }
}

// 只释放几何（归还池 buffer + GPU 资源），不动 Mesh 对象本身 —— 重建时复用 Mesh
function releaseGeometry(g: THREE.BufferGeometry | null | undefined) {
  if (!g) return;
  // 顺序要求：先 dispose 再归还缓冲。
  // dispose 会派发 three 的 onGeometryDispose（清理 RenderObject.attributes 与 GPU 缓冲）。
  // 若先归还池，RenderObject 仍持有这些 ArrayBuffer 的 BufferAttribute 视图：池缓冲被钉住，
  // 且下次 acquireBuf 复用同一 buffer 时会与旧视图别名共享（画面错乱风险）。
  // BufferGeometry.dispose() 只派发事件，不清空 attributes，因此之后仍可安全读取。
  g.dispose();
  const attrs = g.attributes as Record<string, THREE.BufferAttribute>;
  for (const k in attrs) {
    const arr = attrs[k] && attrs[k].array;
    if (arr && arr.buffer) releaseBuf(arr.buffer as ArrayBuffer);
  }
  if (g.index) releaseBuf((g.index as THREE.BufferAttribute).array.buffer as ArrayBuffer);
}
// 网格释放（几何还给缓冲池 + Mesh 回收进池；不再丢弃 Mesh 对象，见 mesh_pool.ts）
export function disposeMeshGeo(m: THREE.Mesh | null) {
  recycleTerrainMesh(m, releaseGeometry);
}
/* 重建时复用同一个 Mesh，只替换 geometry。
 * 原因：three 的 WebGPURenderer 按 (object, material, renderContext, lightsNode) 缓存 RenderObject，
 * 每次新建 Mesh 都会新增一条 RenderObject 并挂在 LightsNode 上 —— 长测里 2 分钟泄漏 7441 个
 * Mesh / 58046 个 ArrayBuffer（约 490MB）。复用 Mesh 后对象数只随区块数变化。 */
function reuseOrCreateMesh(existing: THREE.Mesh | null, g: THREE.BufferGeometry, mat: THREE.Material, order: number, wx0: number, wz0: number) {
  if (existing) {
    const old = existing.geometry as THREE.BufferGeometry;
    existing.geometry = g;
    if (existing.material !== mat) existing.material = mat;
    existing.position.set(wx0, 0, wz0);
    existing.renderOrder = order;
    existing.updateMatrix();
    releaseGeometry(old);
    return existing;
  }
  // 区块网格不进场景：近景由「组网格」（4×4 区块合并）统一绘制，
  // 每区块一次 draw call 的后端提交开销是渲染段的主要成本（实测 ~19µs/对象）。
  const m = acquireTerrainMesh(g, mat, order, false);
  m.position.set(wx0, 0, wz0);
  m.matrixAutoUpdate = false; m.updateMatrix();
  return m;
}

export function buildChunkMesh(c: Chunk) {
  const _tMesh = PROF_NOW(); streamPerf.meshBuildN++;
  const _tDone = () => { streamPerf.meshBuildMs += PROF_NOW() - _tMesh; };
  const W = getW();
  const r = W ? meshWasm(c) : null;
  if (!r) { buildChunkMeshJS(c); _tDone(); return; }
  applyMeshResult(c, r);
  _tDone();
}

/* ============================================================
   JS 回退路径（?nowasm / wasm 容量超限）：原始逐面网格化。
   （生产环境走 worker+wasm 贪心合并路径；本函数为旧算法保留，
   保证 wasm 不可用时渲染正确。）
============================================================ */

/* —— 双箱正面左右半（官方 Chest：正面只有一半带锁扣，锁扣在面朝观察者的右半）——
 * 判定 = 沿「观察者右侧」向量 (fz,−fx)（chest.ts 合并判定同向量）的邻格是同朝向箱子、
 * 且反侧不是 → 本格是双箱左半，正面改用无锁扣图块 CHEST_FRONT_LEFT(103)。
 * chest.ts chestFrontTile（权威纯函数，契约测试直测）与 rust mesher.rs 同型实现。 */
const CHEST_FRONT_TILE = 31;         // 单箱/右半正面（带锁扣）
const CHEST_FRONT_LEFT_TILE = 103;   // 双箱左半正面（无锁扣；atlas.ts chestBase）
function chestFrontLeftHalf(getB: (x: number, y: number, z: number) => number, wx: number, wy: number, wz: number, t: number): boolean {
  const [fx, fz] = chestFrontDir(t);
  const rx = fz, rz = -fx; // 面朝箱子时观察者的右手方向
  const sameFacing = (x: number, z: number): boolean => {
    const b = getB(x, wy, z);
    if (!isChest(b)) return false;
    const [nfx, nfz] = chestFrontDir(b);
    return nfx === fx && nfz === fz;
  };
  return sameFacing(wx + rx, wz + rz) && !sameFacing(wx - rx, wz - rz);
}

/* 水位重建层图 scratch（48×48×512 = 3×3 区块邻域；懒分配，逐次建网复用）。
 * 0 = 源/未触及，2..8 = 流动层，9 = 水上满柱 —— 语义见 fluid.ts 水位渲染节。 */
let waterLvlScratch: Int8Array | null = null;


function buildChunkMeshJS(c: Chunk) {
  const wx0 = c.cx * 16, wz0 = c.cz * 16;
  // 缓存 3x3 邻域的方块与光照数据（含各自 maxY：稀疏光照数组直取时做同样守卫）
  const nb: Array<Uint16Array | null> = [], nbL: Array<Uint8Array | null> = [], nbMY: number[] = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const ch = getChunk(c.cx + dx, c.cz + dz);
    nb.push(ch.data); nbL.push(ch.light); nbMY.push(ch.maxY || 0);
  }
  const getB = (wx: number, wy: number, wz: number): number => {
    if (wy < 0) return BEDROCK;
    if (wy >= H) return AIR;
    const ccx = (wx >> 4) - c.cx + 1, ccz = (wz >> 4) - c.cz + 1;
    if (ccx < 0 || ccx > 2 || ccz < 0 || ccz > 2) return getBlock(wx, wy, wz);
    const data = nb[ccx + ccz * 3];
    return data?.[((wx & 15)) + ((wz & 15)) * 16 + wy * 256] ?? AIR;
  };
  const getL = (wx: number, wy: number, wz: number): number => {
    // 热路径：直接索引 3×3 邻域光照数组（语义与 getLightRaw 完全一致，省去每样本的
    // 字符串键拼接 + Map 查找 —— 网格化时光照采样上万次，此项为最大单点开销）
    if (wy >= H) return 0xF0;
    if (wy < 0) return 0;
    const ccx = (wx >> 4) - c.cx + 1, ccz = (wz >> 4) - c.cz + 1;
    if (ccx < 0 || ccx > 2 || ccz < 0 || ccz > 2) return getLightRaw(wx, wy, wz);
    const k2 = ccx + ccz * 3;
    const L = nbL[k2];
    if (!L || wy > (nbMY[k2] ?? 0) + 1) return 0xF0;
    const idx = (wx & 15) + (wz & 15) * 16 + wy * 256;
    if (idx >= L.length) return 0xF0;
    return L[idx];
  };
  // 顶点平滑光照：取面外侧 4 格（与 AO 采样同型）中透光格子的平均亮度
  const _sl = [0, 0];
  function vertLight(bx2: number, by2: number, bz2: number, o1: Vec3, o2: Vec3, o3: Vec3): number[] {
    let s = 0, b = 0, n = 0;
    for (let k = 0; k < 4; k++) {
      const ox = k === 0 ? 0 : k === 1 ? o1[0] : k === 2 ? o2[0] : o3[0];
      const oy = k === 0 ? 0 : k === 1 ? o1[1] : k === 2 ? o2[1] : o3[1];
      const oz = k === 0 ? 0 : k === 1 ? o1[2] : k === 2 ? o2[2] : o3[2];
      const tx = bx2 + ox, ty = by2 + oy, tz = bz2 + oz;
      if (lightBlocks(getB(tx, ty, tz))) continue;
      const lv = getL(tx, ty, tz);
      s += lv >> 4; b += lv & 15; n++;
    }
    if (n === 0) { const lv = getL(bx2, by2, bz2); s = lv >> 4; b = lv & 15; n = 1; }
    _sl[0] = LC_T[Math.min(15, (s / n) | 0)];
    _sl[1] = LC_T[Math.min(15, (b / n) | 0)];
    return _sl;
  }

  /* —— 水位层图（Day7）：区块含水时在 3×3 邻域上重建（语义与 rust mesher.rs 逐式一致）——
   * 层编码见 fluid.ts 水位渲染节：0 源/未触及、2..8 流动层、9 水上满柱。
   * root = 水上有水（满柱），4 邻 BFS 到 8；两侧同钳 3×3 区域 → JS↔WASM 面集合一致。
   * 渲染层查询（fluid.ts WaterLevelFn 语义）：区域外/非水 = -1，水格 = 层图值。 */
  const wRegion = (bx: number, by: number, bz: number): number => {
    const lx = bx - wx0 + 16, lz = bz - wz0 + 16;
    return lx >= 0 && lx <= 47 && lz >= 0 && lz <= 47 && by >= 0 && by < H ? lx + lz * 48 + by * 2304 : -1;
  };

  const pos: number[] = [], shade: number[] = [], skyl: number[] = [], blockl: number[] = [], uv: number[] = [], ind: number[] = [];
  const wpos: number[] = [], wshade: number[] = [], wskyl: number[] = [], wblockl: number[] = [], wuv: number[] = [], wind: number[] = [];
  const data = c.data;
  if (!data) return;
  const yTop = Math.min(H, (c.maxY || 0) + 1); // 只遍历到区块最高方块（H=512 时性能 ~10×）

  let wLvl: Int8Array | null = null;
  if (data.includes(WATER)) {
    wLvl = waterLvlScratch ?? (waterLvlScratch = new Int8Array(48 * 48 * 512));
    wLvl.fill(0, 0, 2304 * yTop);
    reconstructFlowLevels(wx0 - 16, wx0 + 31, 0, yTop - 1, wz0 - 16, wz0 + 31,
      (bx, by, bz) => wRegion(bx, by, bz) >= 0 && getB(bx, by, bz) === WATER,
      (bx, by, bz) => wLvl![wRegion(bx, by, bz)],
      (bx, by, bz, l) => { wLvl![wRegion(bx, by, bz)] = l; });
  }
  const wLvlOf = (bx: number, by: number, bz: number): number => {
    const i = wRegion(bx, by, bz);
    return i < 0 || getB(bx, by, bz) !== WATER ? -1 : wLvl![i];
  };

  for (let y = 0; y < yTop; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const t = data[x + z * 16 + y * 256];
    if (!t) continue;
    const B = BLOCKS[t];
    const isWater = t === WATER;
    const wx = wx0 + x, wz = wz0 + z;
    const jit = 0.94 + hash2(wx * 3 + y * 17, wz * 7 + y * 29, SEED) * 0.06; // 每块微明暗差，打破平板感

    if (isPlant(t) || isFlatDecor(t)) {
      // —— 交叉草叶 / 花朵（双面）——
      const [u0, v0, u1, v1] = tileUV(B.tiles[0]);
      const lv = getL(wx, y, wz);
      const sl = LC_T[lv >> 4], bl = LC_T[lv & 15];
      if (isRedstoneWire(t)) {
        // —— D129 红石线连接视觉（官方 Redstone Dust）：轴对齐细带 + 中心块；四向邻接为红石元件时
        // 延伸到块边缘，孤立段保持中心块。高度 1/16（官方薄片近似），双面索引。
        // D437：方块 ID 编码强度（151-166）→ 每级独立贴图（暗红→亮红），无需运行时 tint。 ——
        const con = (dx: number, dz: number) => isRedstonePart(getB(wx + dx, y, wz + dz));
        const emit = (ax: number, az: number, bx: number, bz: number) => {
          const vi = pos.length / 3;
          pos.push(x + ax, y + 0.0625, z + az, x + bx, y + 0.0625, z + bz, x + bx, y + 0.0625, z + bz, x + ax, y + 0.0625, z + az);
          for (let k = 0; k < 4; k++) { shade.push(1); skyl.push(sl); blockl.push(bl); }
          uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
          ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3, vi + 1, vi, vi + 2, vi, vi + 3, vi + 2);
        };
        emit(0.375, 0.375, 0.625, 0.625); // 中心块
        if (con(1, 0)) emit(0.625, 0.375, 1, 0.625);
        if (con(-1, 0)) emit(0, 0.375, 0.375, 0.625);
        if (con(0, 1)) emit(0.375, 0.625, 0.625, 1);
        if (con(0, -1)) emit(0.375, 0, 0.625, 0.375);
        continue;
      }
      const quads = [[[0.15, 0.15], [0.85, 0.85]], [[0.85, 0.15], [0.15, 0.85]]];
      for (const [a, b2] of quads) {
        const vi = pos.length / 3;
        pos.push(x + a[0], y, z + a[1], x + b2[0], y, z + b2[1], x + b2[0], y + 0.85, z + b2[1], x + a[0], y + 0.85, z + a[1]);
        for (let k = 0; k < 4; k++) { shade.push(1); skyl.push(sl); blockl.push(bl); }
        uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
        ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3, vi + 1, vi, vi + 2, vi, vi + 3, vi + 2);
      }
      continue;
    }

    if (t === CANDLE) {
      // —— 蜡烛模型：双层蜡身 + 蜡泪顶面（火苗为动态精灵）——
      const lv = getL(wx, y, wz);
      const sl = LC_T[lv >> 4], bl = LC_T[lv & 15];
      const boxF = (bx0: number, bx1: number, by0: number, by1: number, bz0: number, bz1: number, tile: number, sh: number) => {
        const emitBoxFace = (fi: number) => {
          const F = FACES[fi];
          const [u0, v0, u1, v1] = tileUV(tile);
          const vi = pos.length / 3;
          for (let k = 0; k < 4; k++) {
            const cc = F.c[k];
            pos.push(x + (cc[0] ? bx1 : bx0), y + by0 + cc[1] * (by1 - by0), z + (cc[2] ? bz1 : bz0));
            shade.push(sh); skyl.push(sl); blockl.push(bl);
            uv.push(F.u[k][0] ? u1 : u0, F.u[k][1] ? v1 : v0);
          }
          ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
        };
        for (const fi of [0, 1, 4, 5]) emitBoxFace(fi);
        emitBoxFace(2); // 顶面
      };
      boxF(0.4375, 0.5625, 0, 0.375, 0.4375, 0.5625, B.tiles[0], 0.75);        // 底层蜡身
      boxF(0.46875, 0.53125, 0.375, 0.4375, 0.46875, 0.53125, B.tiles[0], 0.85);     // 上层细蜡
      boxF(0.4375, 0.5625, 0.375, 0.375, 0.4375, 0.5625, B.tiles[2], 1);        // 顶面
      continue;
    }

    if (isTorch(t) || isRedstoneTorch(t)) {
      // —— 火把（官方模型：2/16 见方木棍、高 10/16、顶端炭火；墙式以 ~40° 倾斜依附墙面）——
      // 红石火把（亮/灭）复用同一几何：只有站立式，贴图取自图块 120/121 的同一像素区域。
      const lv = getL(wx, y, wz);
      const sl2 = LC_T[lv >> 4], bl2 = LC_T[lv & 15];
      const [tu0, tv0, tu1, tv1] = tileUV(B.tiles[0]);
      const U = (p: number) => tu0 + (tu1 - tu0) * p / 16;  // 纹理列（0..16）
      const V = (p: number) => tv1 - (tv1 - tv0) * p / 16;  // 纹理行（自图顶 0..16）
      const su0 = U(7), su1 = U(9), svLo = V(16), svHi = V(6);   // 棍身+炭火 侧面区域
      const cu0 = U(7), cu1 = U(9), cv0 = V(8), cv1 = V(6);      // 顶面炭火区域
      const th = 0.7, sn = Math.sin(th), cs = Math.cos(th);      // 墙式倾角
      let P: Vec3, D: Vec3, Av: Vec3, Bv: Vec3; // P=基点，D=长度方向，Av/Bv=截面正交轴（半宽 1/16）
      if (t === TORCH || isRedstoneTorch(t)) { P = [0.4375, 0, 0.4375]; D = [0, 1, 0]; Av = [1, 0, 0]; Bv = [0, 0, 1]; }
      else if (t === TORCH_PX) { P = [0.125, 0.0625, 0.5]; D = [sn, cs, 0]; Av = [0, 0, 1]; Bv = [cs, -sn, 0]; }
      else if (t === TORCH_NX) { P = [0.875, 0.0625, 0.5]; D = [-sn, cs, 0]; Av = [0, 0, 1]; Bv = [cs, sn, 0]; }
      else if (t === TORCH_PZ) { P = [0.5, 0.0625, 0.125]; D = [0, cs, sn]; Av = [1, 0, 0]; Bv = [0, -sn, cs]; }
      else { P = [0.5, 0.0625, 0.875]; D = [0, cs, -sn]; Av = [1, 0, 0]; Bv = [0, sn, cs]; }
      const len = 0.625, w2 = 0.0625;
      const corner = (bp: number, sA: number, sB: number): Vec3 => [
        x + P[0] + D[0] * bp * len + Av[0] * sA * w2 + Bv[0] * sB * w2,
        y + P[1] + D[1] * bp * len + Av[1] * sA * w2 + Bv[1] * sB * w2,
        z + P[2] + D[2] * bp * len + Av[2] * sA * w2 + Bv[2] * sB * w2,
      ];
      const quadT = (c0: Vec3, c1: Vec3, c2: Vec3, c3: Vec3, u0: number, v0: number, u1: number, v1: number, sh: number) => {
        const vi = pos.length / 3;
        for (const cc of [c0, c1, c2, c3]) pos.push(cc[0], cc[1], cc[2]);
        for (let k2 = 0; k2 < 4; k2++) { shade.push(sh); skyl.push(sl2); blockl.push(bl2); }
        uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
        ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3, vi + 2, vi + 1, vi, vi + 3, vi + 2, vi); // 双面索引
      };
      const b1 = corner(0, -1, -1), b2 = corner(0, 1, -1), b3 = corner(0, 1, 1), b4 = corner(0, -1, 1);
      const q1 = corner(1, -1, -1), q2 = corner(1, 1, -1), q3 = corner(1, 1, 1), q4 = corner(1, -1, 1);
      quadT(b1, b2, q2, q1, su0, svLo, su1, svHi, 0.8);
      quadT(b2, b3, q3, q2, su0, svLo, su1, svHi, 0.8);
      quadT(b3, b4, q4, q3, su0, svLo, su1, svHi, 0.8);
      quadT(b4, b1, q1, q4, su0, svLo, su1, svHi, 0.8);
      quadT(q1, q2, q3, q4, cu0, cv0, cu1, cv1, 1.0); // 顶端炭火
      continue;
    }

    if (isRedstoneDetail(t) || t === SNOW_LAYER || isDoor(t) || t === BREWING_STAND) {
      /* —— 红石 I（Day11）+ 雪片（Day26）+ 门/酿造台（批 F）：非整格件的特判几何 ——
       * 线 = 顶面薄板（1/16 厚，整格footprint，十字贴图自带镂空）；雪片 = 1/8 薄板；
       * 门 = 贴北缘/西缘的竖薄板（关/开；单格门、无朝向，边界见 alignment）；
       * 酿造台 = 底座 + 中心立杆。与 rust/mcvoxel/src/mesher.rs 的 rs_detail_mesh 逐面一致。
       * 拉杆 = 底座 + 摇杆（关/开以摇杆左右倾斜区分）；按钮 = 底座小件（按下变薄）。
       * 与 rust/mcvoxel/src/mesher.rs 的 rs_detail_mesh 逐面一致（5 面盒：±x/±z/顶）。
       * 不做逐格朝向/形状：线不区分拐角与端点（简化，见 redstone.ts 头注释）。 */
      const lv = getL(wx, y, wz);
      const sl3 = LC_T[lv >> 4], bl3 = LC_T[lv & 15];
      // 第14波：红石线按四邻连接掩码选形状贴图（5 亮度档 × 16 掩码，见 blocktables）
      const tile = isRedstoneWire(t) ? wireShapeTile(t, wireShapeMask(getB, wx, y, wz)) : B.tiles[0];
      const [ru0, rv0, ru1, rv1] = tileUV(tile);
      const rsBox = (bx0: number, bx1: number, by0: number, by1: number, bz0: number, bz1: number, sh: number) => {
        for (const fi of [0, 1, 4, 5, 2]) {
          const F = FACES[fi];
          const vi = pos.length / 3;
          for (let k = 0; k < 4; k++) {
            const cc = F.c[k];
            pos.push(x + (cc[0] ? bx1 : bx0), y + by0 + cc[1] * (by1 - by0), z + (cc[2] ? bz1 : bz0));
            shade.push(sh); skyl.push(sl3); blockl.push(bl3);
            uv.push(F.u[k][0] ? ru1 : ru0, F.u[k][1] ? rv1 : rv0);
          }
          ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
        }
      };
      if (t === SNOW_LAYER) {
        rsBox(0, 1, 0, 0.125, 0, 1, 1.0); // 雪片：1/8 薄板（官方 2px；Day26）
      } else if (isDoor(t)) {
        // 门（批 F）：关 = 北缘竖板，开 = 西缘竖板（官方 3px ≈ 0.1875）
        if (t === DOOR_WOOD || t === DOOR_IRON) rsBox(0, 1, 0, 1, 0, 0.1875, 1.0);
        else rsBox(0, 0.1875, 0, 1, 0, 1, 1.0);
      } else if (t === BREWING_STAND) {
        rsBox(0.3125, 0.6875, 0, 0.125, 0.3125, 0.6875, 0.9); // 底座
        rsBox(0.4375, 0.5625, 0.125, 0.625, 0.4375, 0.5625, 1.0); // 立杆
      } else if (isRepeater(t)) {
        // 红石中继器（D433）：1/8 高整格薄台（官方 0.125），顶面贴图带朝向箭头
        rsBox(0, 1, 0, 0.125, 0, 1, 1.0);
      } else if (isComparator(t)) {
        // 红石比较器（D434）：与中继器同型的 1/8 高整格薄台（官方 0.125）
        rsBox(0, 1, 0, 0.125, 0, 1, 1.0);
      } else if (isRedstoneWire(t)) {
        rsBox(0, 1, 0, 0.0625, 0, 1, 1.0);
      } else if (isLever(t)) {
        rsBox(0.3125, 0.6875, 0, 0.125, 0.3125, 0.6875, 0.9); // 底座
        if (t === LEVER_ON) rsBox(0.53125, 0.71875, 0.125, 0.5625, 0.4375, 0.5625, 1.0); // 摇杆（开：右倾）
        else rsBox(0.28125, 0.46875, 0.125, 0.5625, 0.4375, 0.5625, 1.0);                // 摇杆（关：左倾）
      } else {
        const down = t === BUTTON_WOOD_ON || t === BUTTON_STONE_ON;
        rsBox(0.375, 0.625, 0, down ? 0.0625 : 0.125, 0.375, 0.625, 0.9); // 按钮（按下变薄）
      }
      continue;
    }

    if (isBed(t)) {
      // —— 床（官方模型：整格宽 × 9/16 高的盒体，双格床头/床脚各一格）——
      // 六面剔除沿用标准谓词（邻居不透明且非床才剔；床头/床脚相接面照画），
      // 逐顶点 AO/平滑光与立方体面同型；shade 不乘每块 jit（与 wasm 路径逐值一致）。
      for (let f = 0; f < 6; f++) {
        const F = FACES[f];
        const nbid = getB(wx + F.n[0], y + F.n[1], wz + F.n[2]);
        if (opaqueCullNeighbor(nbid)) continue;
        const [u0, v0, u1, v1] = tileUV(B.tiles[f]);
        const vi = pos.length / 3;
        const ao = [1, 1, 1, 1], aol = [3, 3, 3, 3];
        const t1 = (F.axis + 1) % 3, t2 = (F.axis + 2) % 3;
        const bn = [wx + F.n[0], y + F.n[1], wz + F.n[2]];
        for (let k = 0; k < 4; k++) {
          const cc = F.c[k];
          pos.push(x + cc[0], y + cc[1] * BED_TOP_HEIGHT, z + cc[2]);
          const o1: Vec3 = [bn[0], bn[1], bn[2]], o2: Vec3 = [...o1], o3: Vec3 = [...o1];
          const d1 = cc[t1] ? 1 : -1, d2 = cc[t2] ? 1 : -1;
          o1[t1] += d1; o2[t2] += d2; o3[t1] += d1; o3[t2] += d2;
          const s1 = OPAQUE[getB(o1[0], o1[1], o1[2])];
          const s2 = OPAQUE[getB(o2[0], o2[1], o2[2])];
          const s3 = OPAQUE[getB(o3[0], o3[1], o3[2])];
          const l = (s1 && s2) ? 0 : 3 - (s1 + s2 + s3);
          aol[k] = l; ao[k] = AO_CURVE[l];
          const lv = vertLight(bn[0], bn[1], bn[2], o1, o2, o3);
          shade.push(F.s * ao[k]); skyl.push(lv[0]); blockl.push(lv[1]);
          uv.push(F.u[k][0] ? u1 : u0, F.u[k][1] ? v1 : v0);
        }
        if (aol[0] + aol[2] > aol[1] + aol[3]) ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
        else ind.push(vi + 1, vi + 2, vi + 3, vi + 1, vi + 3, vi);
      }
      continue;
    }

    /* —— 水面（Day7）：逐格顶高 + 四角各自高度（fluid.ts waterHeightAt / waterCornerHeight）。
     * 源 0.875、流动 (8−L)/9、满柱（水上有水）1.0；角点 = 触角 4 格水面高平均（非水邻按本格高）。
     * 与空气相邻的侧面照常画（顶边随角高倾斜）；相邻水格高度差由下方条面补齐。 —— */
    const wOwn = isWater ? waterHeightAt(wLvlOf, wx, y, wz) : 0;
    const wCorner = isWater ? [
      waterCornerHeight(wLvlOf, wx, y, wz, 0, 0, wOwn), // 角 (0,0) → 索引 dz*2+dx = 0
      waterCornerHeight(wLvlOf, wx, y, wz, 1, 0, wOwn), // (1,0) → 1
      waterCornerHeight(wLvlOf, wx, y, wz, 0, 1, wOwn), // (0,1) → 2
      waterCornerHeight(wLvlOf, wx, y, wz, 1, 1, wOwn), // (1,1) → 3
    ] : null; // 索引 = dz*2+dx
    for (let f = 0; f < 6; f++) {
      const F = FACES[f];
      const nbid = getB(wx + F.n[0], y + F.n[1], wz + F.n[2]);
      if (isWater) { if (nbid !== AIR) continue; }
      else if (opaqueCullNeighbor(nbid)) continue; // 邻居不透明且非床才剔：床 9/16 高，其上 7/16 空隙必须照画邻居面
      else if (t === GLASS && nbid === GLASS) continue; // 玻璃相邻面剔除

      const P = isWater ? wpos : pos, S = isWater ? wshade : shade, SL = isWater ? wskyl : skyl, BL = isWater ? wblockl : blockl, U = isWater ? wuv : uv, I = isWater ? wind : ind;
      // 双箱正面：本格是左半（观察者右侧邻为同朝向箱）→ 无锁扣图块 103；其余照常
      const ftile = isChest(t) && B.tiles[f] === CHEST_FRONT_TILE && chestFrontLeftHalf(getB, wx, y, wz, t)
        ? CHEST_FRONT_LEFT_TILE : B.tiles[f];
      const [u0, v0, u1, v1] = tileUV(ftile);
      const vi = P.length / 3;
      const ao = [1, 1, 1, 1], aol = [3, 3, 3, 3];
      const t1 = (F.axis + 1) % 3, t2 = (F.axis + 2) % 3;
      const bn = [wx + F.n[0], y + F.n[1], wz + F.n[2]];
      for (let k = 0; k < 4; k++) {
        const cc = F.c[k];
        let vy = y + cc[1];
        if (isWater && cc[1] === 1) vy = y + wCorner![cc[2] * 2 + cc[0]]; // 顶边随角高（底边恒 y）
        P.push(x + cc[0], vy, z + cc[2]);
        let slv, blv;
        if (isWater) {
          const lv = getL(bn[0], bn[1], bn[2]);
          slv = LC_T[lv >> 4]; blv = LC_T[lv & 15];
        } else {
          const o1: Vec3 = [bn[0], bn[1], bn[2]], o2: Vec3 = [...o1], o3: Vec3 = [...o1];
          const d1 = cc[t1] ? 1 : -1, d2 = cc[t2] ? 1 : -1;
          o1[t1] += d1; o2[t2] += d2; o3[t1] += d1; o3[t2] += d2;
          const s1 = OPAQUE[getB(o1[0], o1[1], o1[2])];
          const s2 = OPAQUE[getB(o2[0], o2[1], o2[2])];
          const s3 = OPAQUE[getB(o3[0], o3[1], o3[2])];
          const l = (s1 && s2) ? 0 : 3 - (s1 + s2 + s3);
          aol[k] = l; ao[k] = AO_CURVE[l];
          const lv = vertLight(bn[0], bn[1], bn[2], o1, o2, o3);
          slv = lv[0]; blv = lv[1];
        }
        const sh = (t === GLOWSTONE) ? 1.0 : isWater ? F.s : F.s * ao[k] * jit; // 水面无 AO/jit（与 wasm 路径一致）
        S.push(sh); SL.push(slv); BL.push(blv);
        U.push(F.u[k][0] ? u1 : u0, F.u[k][1] ? v1 : v0);
      }
      if (aol[0] + aol[2] > aol[1] + aol[3]) I.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
      else I.push(vi + 1, vi + 2, vi + 3, vi + 1, vi + 3, vi);
    }

    /* —— 水位差竖直条面：相邻水格在共享边上的角高不同时补 [min..max] 条面。
     * 只由「较高一侧」发射（求和比较，平局看首角），保证每条边恰好一张；
     * 光照取对侧（较低格，等价于较高格侧面朝外采样），贴图整格。
     * 角高/层查询用世界坐标，输出顶点用区块局部坐标（与立方/水面一致）。 —— */
    if (isWater) {
      for (const f of [0, 1, 4, 5]) {
        const F = FACES[f];
        const nx = wx + F.n[0], nz = wz + F.n[2];
        if (getB(nx, y, nz) !== WATER) continue;
        const isX = F.n[0] !== 0;
        const plX = x + (isX ? (F.n[0] > 0 ? 1 : 0) : 0);  // 共享边平面（局部坐标）
        const plZ = z + (isX ? 0 : (F.n[2] > 0 ? 1 : 0));
        const c1x = isX ? plX : x, c1z = isX ? z : plZ;         // 规范序：±x 边按 z 升序
        const c2x = isX ? plX : x + 1, c2z = isX ? z + 1 : plZ; //           ±z 边按 x 升序
        const ownN = waterHeightAt(wLvlOf, nx, y, nz);
        const eA0 = wCorner![(c1z - z) * 2 + (c1x - x)], eA1 = wCorner![(c2z - z) * 2 + (c2x - x)];
        const eB0 = waterCornerHeight(wLvlOf, nx, y, nz, (c1x - x - F.n[0]) as 0 | 1, (c1z - z - F.n[2]) as 0 | 1, ownN);
        const eB1 = waterCornerHeight(wLvlOf, nx, y, nz, (c2x - x - F.n[0]) as 0 | 1, (c2z - z - F.n[2]) as 0 | 1, ownN);
        const sa = eA0 + eA1, sb = eB0 + eB1;
        if ((eA0 === eB0 && eA1 === eB1) || !(sa > sb || (sa === sb && eA0 > eB0))) continue;
        const b0 = Math.min(eA0, eB0), t0 = Math.max(eA0, eB0);
        const b1 = Math.min(eA1, eB1), t1 = Math.max(eA1, eB1);
        const lv = getL(nx, y, nz);
        const [u0, v0, u1, v1] = tileUV(B.tiles[f]);
        const vi = wpos.length / 3;
        if (isX) wpos.push(plX, y + b0, c1z, plX, y + b1, c2z, plX, y + t1, c2z, plX, y + t0, c1z);
        else wpos.push(c1x, y + b0, plZ, c2x, y + b1, plZ, c2x, y + t1, plZ, c1x, y + t0, plZ);
        for (let k = 0; k < 4; k++) { wshade.push(F.s); wskyl.push(LC_T[lv >> 4]); wblockl.push(LC_T[lv & 15]); }
        wuv.push(u0, v0, u1, v0, u1, v1, u0, v1);
        wind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
      }
    }
  }

  const oldMesh = c.mesh, oldWaterMesh = c.wmesh;
  function makeMesh(existing: THREE.Mesh | null, p: number[], sh_: number[], sl_: number[], bl_: number[], u_: number[], i_: number[], mat: THREE.Material, order: number) {
    if (!i_.length) { if (existing) disposeMeshGeo(existing); return null; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('shade', new THREE.Float32BufferAttribute(sh_, 1));
    g.setAttribute('skyl', new THREE.Float32BufferAttribute(sl_, 1));
    g.setAttribute('blockl', new THREE.Float32BufferAttribute(bl_, 1));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u_, 2));
    g.setIndex(i_);
    g.computeBoundingSphere(); // 包围球按实际顶点计算——固定球心在 H=512 世界会错误剔除地形（低头时地表消失）
    return reuseOrCreateMesh(existing, g, mat, order, wx0, wz0);
  }
  c.mesh = makeMesh(oldMesh, pos, shade, skyl, blockl, uv, ind, matOpaque, 0);
  c.wmesh = makeMesh(oldWaterMesh, wpos, wshade, wskyl, wblockl, wuv, wind, matWaterDirect, 1);
  if (c.mesh) registerCullMesh(c.mesh, wx0 + 8, wz0 + 8);
  if (c.wmesh) registerCullMesh(c.wmesh, wx0 + 8, wz0 + 8);
  markChunkGroupDirty(c.cx, c.cz); // JS 回退路径同样要同步组缓冲
  finishNearHandoff(c);
}

/* ============================================================
   CHUNK STREAMING
============================================================ */
const PENDING_STRIDE = 4; // 扁平待加载队列的条目步长：[cx, cz, d2, priority]
/** 桶内插入排序用的 4 槽暂存（跨帧复用，避免排序内层分配）。 */
const _pendTmp = new Int32Array(PENDING_STRIDE);
/** 计数排序的距离桶游标（按 RD 尺寸惰性扩容，跨帧复用）。 */
let bucketStart = new Int32Array(1024);
function refreshPending(pcx: number, pcz: number): Int32Array {
  // 前视方向：高速移动时按实际速度矢量（含侧滑/转向），静止/低速时按视线朝向。
  // 严格距离环优先的排序不变；朝向权重只在同 d2 环内打破平局，不在环间跨级（避免脚下留洞）。
  const vx = player.vel.x, vz = player.vel.z;
  const vmag = Math.hypot(vx, vz);
  let fx: number, fz: number;
  if (vmag > 0.5) { fx = vx / vmag; fz = vz / vmag; }
  else { fx = -Math.sin(player.yaw); fz = -Math.cos(player.yaw); }
  // —— 计数排序（按距离环 d2）+ 桶内按朝向权重插入排序 ——
  // 原实现用比较排序：RD=48 时约 9400 条 → 12 万次比较 ≈ 2-5ms，
  // 而队列在每次跨区块时重建 → 每秒 1~3 次的周期性卡顿尖峰。
  // d2 是 0..2RD² 的整数，计数排序为 O(n + 2RD²)，桶内条目很少（平均 < 10）。
  // 排序结果与原实现逐位一致（同 d2 按 ahead 升序，ahead 相同保持扫描顺序）。
  // 队列本体为扁平 Int32Array（1 次分配替代 9400 个元组数组，消重建期 GC 波）。
  const maxD2 = 2 * RD * RD;
  /* 「背后」降权：高速前进/转头时，速度反方向那一半近景看不到，却和正前方抢同一份派发预算。
   * 只对 d ≥ 6 格、且与移动/视线的夹角超过约 110° 的条目加固定环数惩罚（约 3 圈），
   * 让它排在"看得到的那一圈"之后，但仍排在自己的远端：转回头时只需补几帧，不会留洞。
   * 近处（<6 格）不加惩罚——脚下方块必须最先到位。 */
  const BEHIND_PEN = 14;
  const BEHIND_D2_MIN = 36;
  const BEHIND_COS2 = 0.1225; // cos(110°)²
  const keyMax = maxD2 + BEHIND_PEN;
  const limit2 = (RD + 0.5) * (RD + 0.5);
  if (bucketStart.length < keyMax + 2) bucketStart = new Int32Array(keyMax + 2);
  bucketStart.fill(0, 0, keyMax + 2);
  for (let dz = -RD; dz <= RD; dz++) for (let dx = -RD; dx <= RD; dx++) {
    const d2 = dx * dx + dz * dz;
    if (d2 > limit2) continue;
    const ahead = dx * fx + dz * fz;
    const pen = (d2 >= BEHIND_D2_MIN && ahead < 0 && ahead * ahead > d2 * BEHIND_COS2) ? BEHIND_PEN : 0;
    bucketStart[d2 + pen + 1]++;
  }
  for (let i = 1; i <= keyMax + 1; i++) bucketStart[i] += bucketStart[i - 1];
  const total = bucketStart[keyMax + 1];
  const next = new Int32Array(total * PENDING_STRIDE);
  const cursor = bucketStart.slice(0, keyMax + 2);
  for (let dz = -RD; dz <= RD; dz++) for (let dx = -RD; dx <= RD; dx++) {
    const d2 = dx * dx + dz * dz;
    if (d2 > limit2) continue;
    // 同一桶内按朝向打破平局（不跨环重排，脚下方块永远最先）。
    const ahead = dx * fx + dz * fz;
    const pen = (d2 >= BEHIND_D2_MIN && ahead < 0 && ahead * ahead > d2 * BEHIND_COS2) ? BEHIND_PEN : 0;
    const b = cursor[d2 + pen]++ * PENDING_STRIDE;
    next[b] = pcx + dx; next[b + 1] = pcz + dz; next[b + 2] = d2; next[b + 3] = -ahead;
  }
  for (let k = 0; k <= keyMax; k++) {
    const s = bucketStart[k], e = bucketStart[k + 1];
    for (let i = s + 1; i < e; i++) {
      const b = i * PENDING_STRIDE;
      _pendTmp.set(next.subarray(b, b + PENDING_STRIDE));
      const key = next[b + 3];
      let j = i - 1;
      while (j >= s && next[j * PENDING_STRIDE + 3] > key) {
        next.copyWithin((j + 1) * PENDING_STRIDE, j * PENDING_STRIDE, (j + 1) * PENDING_STRIDE); // 条目 j → j+1
        j--;
      }
      next.set(_pendTmp, (j + 1) * PENDING_STRIDE);
    }
  }
  _setPending(next);
  // 旧实现每次跨区块都从这里把游标归零：队列按距离排序，而每帧扫描受「帧时间预算 +
  // 每帧迭代上限」约束，高速移动时每 0.1-0.2s 就重置一次，游标永远扫不到队列尾部
  // （也就是近景最外圈 11-12 格）——那几圈区块有数据、有光照，却永远等不到建网派发，
  // 于是整片视野长期停在远景低模（实测这类「卡住」的区块稳定占用近景 1-10%）。
  // 改为保序续扫 + 到尾部回绕，保证每个待办条目都会在一个完整巡回内被处理。
  const len = next.length / PENDING_STRIDE;
  if (pendingIdx >= len) _setPendingIdx(0);
  return next;
}
const CORE_R = 4; // 玩家周围 9×9 区块必须优先连续，不能等待异步 worker 队列
/** 组网格提交（已建几何 → 可见）的每帧时间下限（毫秒）。
 *  流送扫描吃光帧预算时 deadline 已过，若不给下限，rebuildDirtyGroups 会整帧零提交，
 *  近景几何「已建但不可见」。0.6ms 约可提交 1–3 块（单块 = 一次 CPU 拷贝 + 局部 GPU 上传）。 */
const GROUP_COMMIT_FLOOR_MS = 0.6;

/* —— 远景数据释放拆帧队列（1.1a）——
 * 旧实现每 8 帧在流送扫描内对整队列中数据仍驻留的区块同步执行 encodeFarColumns + cachePut
 * （cachePut 内部同步 encodeChunk，RLE/调色板仍是 O(体积)）+ 多次登记注销，批量释放可单帧
 * 数毫秒。现在分两级：
 *   1) 扫描只登记候选（数值键 ckey 去重），单次扫描有上界；
 *   2) 编码/落盘/注销在 processReleaseQueue 中按「剩余帧预算」逐块执行（≤0.75ms 或 ≤8 块，
 *      先到先停），未完成的留到下一帧，不再挤在同一帧。
 * 候选条件与原实现一致：距离 > (NEAR_R+2)^2 且 data 仍驻留；处理时重新校验（可能已被其他
 * 路径释放/卸载，或玩家已靠近）。光照释放仍留在扫描阶段（与原顺序一致，且不依赖编码结果）。 */
const releaseQueue = new Set<number>();
const RELEASE_SCAN_MAX = 4096; // 单次扫描条目上界：队列异常增长时也不会再整表遍历成尖峰
const RELEASE_BATCH_MAX = 8;   // 单帧最多释放的区块数
const RELEASE_MS_MAX = 0.75;   // 单帧释放队列的时间上限
/* 数据释放半径 = NEAR_R + RELEASE_MARGIN。必须大于 NEAR_R + 1：
 * 建网需要 3×3 邻域，若邻域刚被释放，主线程就要同步 getChunk 把它「复活」（单块 2-5ms），
 * 而复活额度只有 1-3 块/帧 —— 高速飞行/转镜时这正是「新区域半天没有细节」和偶发
 * 22ms 顿挫的来源。留 6 格余量后，近景区块的所有邻域都必然驻留，复活路径在正常游玩中
 * 基本不再触发（内存代价是半径 14→18 的一圈区块数据，约 20-40MB）。 */
const RELEASE_MARGIN = 6;
/* 每帧「落地」的网格数上限（落地 = 新建 BufferGeometry 并写入所在组缓冲）。
 * worker 回包先入队（stream.ts meshReplies），主线程按帧预算抽取落地；上限只是防单帧爆量。
 * `?apply=N` 只用于单变量 A/B（默认 4 不变）：与 `mn`（派发/近景工作预算）是两个独立
 * 旋钮——mn 改的是「一帧派发多少建网任务」，apply 改的是「一帧落地多少回包」。 */
const APPLY_PER_FRAME = (() => {
  const base = 4;
  try {
    const q = (globalThis as unknown as { location?: { search?: string } }).location?.search;
    if (!q) return base;
    const v = Number.parseInt(new URLSearchParams(q).get('apply') || '', 10);
    return Number.isFinite(v) && v >= 1 && v <= 32 ? v : base;
  } catch { return base; }
})();
/* 回包积压上限：积压到这个数就不再派发新网格（游标停在原条目等下一帧），
 * 避免「派发跑得比落地快 → 回包队列溢出丢件 → 同一块反复重建」的空转。 */
const MESH_BACKLOG_GATE = 8;
let releaseScanIdx = 0;        // 扫描游标（跨扫描周期续扫）
let releaseScanQueue: Int32Array | null = null; // 上次扫描的队列引用：变化即玩家跨区块重建

function scanReleaseCandidates(queue: Int32Array) {
  if (queue !== releaseScanQueue) { releaseScanQueue = queue; releaseScanIdx = 0; } // 队列整体重建：游标归零
  const nr2 = (detailedMeshRadius() + RELEASE_MARGIN) ** 2;
  let scanned = 0;
  for (; releaseScanIdx < queue.length / PENDING_STRIDE && scanned < RELEASE_SCAN_MAX; releaseScanIdx++, scanned++) {
    const b = releaseScanIdx * PENDING_STRIDE;
    const cx = queue[b], cz = queue[b + 1], d2 = queue[b + 2];
    if (d2 <= nr2) continue;
    const c = chunks.get(ckey(cx, cz));
    if (!c) continue;
    // 光照数组较大：远景不保留，回到近景时由 relightRegion 重建
    if (c.light) { c.light = null; c._lit = false; }
    if (c.data !== null) releaseQueue.add(ckey(cx, cz));
  }
  if (releaseScanIdx >= queue.length / PENDING_STRIDE) releaseScanIdx = 0; // 本轮扫完：下个周期从头覆盖（编辑可能让数据重新驻留）
}

/** 在剩余帧预算内处理释放队列（每帧调用，不是每 8 帧）。 */
function processReleaseQueue(deadline: number, pcx: number, pcz: number) {
  if (releaseQueue.size === 0) return;
  const _t = PROF_NOW();
  const nr2 = (detailedMeshRadius() + RELEASE_MARGIN) ** 2;
  let done = 0;
  for (const key of releaseQueue) {
    if (done >= RELEASE_BATCH_MAX || performance.now() - _t >= RELEASE_MS_MAX || performance.now() >= deadline) break;
    releaseQueue.delete(key);
    const [cx, cz] = ckeyDecode(key);
    const dx = cx - pcx, dz = cz - pcz;
    const c = chunks.get(key);
    // 重新校验：可能已被其他路径释放/卸载，或玩家已回到附近（数据必须保留）
    if (!c || c.data === null || dx * dx + dz * dz <= nr2) continue;
    if (!c.farColumns) c.farColumns = encodeFarColumns(c.data, c.maxY);
    // CR-02：入 IndexedDB 缓存的是首次编辑前的纯生成底图（baseData）；实时编辑不进可丢弃缓存，
    // 重载时由 chunkEdits 统一回放。避免旧行为把已编辑底图入缓存、命中后再回放一次造成脏底图/重复落格。
    cachePut(cx, cz, c.baseData ?? c.data, c.maxY);
    c.baseData = null; c.data = null;
    unregisterChunkSpawners(cx, cz); // 第10波：数据释放 → 刷怪笼登记注销（重载时 stamp/edits 重放）
    geologyUnregisterChunk(cx, cz); // 第15波：生长件登记注销（重载时 stamp/edits 重放）
    fireUnregisterChunk(cx, cz); // 第17波：火焰计时注销（重载后由引燃重新登记）
    campfireUnregisterChunk(cx, cz); // 第17波：营火烹饪槽注销（重载后由放置/点燃重新登记）
    lightningRodUnregisterChunk(cx, cz); // 第13波：避雷针登记注销（重载后由 syncSweep 补登记）
    done++;
  }
  streamPerf.memGc += PROF_NOW() - _t;
}

/* Three.js 已按每个几何体的真实包围球执行视锥剔除。旧的方位角扇区逻辑
 * 只看 128/256 格大网格的中心点，会在转身时把仍横跨视野边缘的整块网格
 * 设为 invisible，造成弹出和频闪。保留调用接口，但不再覆盖 mesh.visible；
 * 这样可见性由真实相机视锥唯一决定，也省去每帧额外分桶与切换开销。 */
export function registerCullMesh(mesh: THREE.Mesh, _wx: number, _wz: number) {
  // 仅作运行时审计标记；不参与可见性决策。
  mesh.userData.terrainManaged = true;
}
export function updateSectorCulling() { /* native frustum culling */ }

let horizon: ReturnType<typeof createHorizon>;

const farLod = createFarLod({
  disposeMeshGeo,
  registerCullMesh,
  markGroupRemoved: markChunkGroupRemoved,
  markHorizonDirtyForRegion: (minCx, maxCx, minCz, maxCz) => horizon.markDirtyForRegion(minCx, maxCx, minCz, maxCz),
});
const farGroups = farLod.groups;
export const markFarDirty = farLod.markFarDirty;
const rebuildFarGroups = farLod.rebuild;
// Cache reads are asynchronous. Keep their state separate from the main cursor
// so a full worker queue cannot permanently skip a cache miss.
const cacheLoading = new Set<number>();
const cacheRetry = new Set<number>();

const PROF_NOW = () => performance.now();
/* R42 流送细分计时（?profile=1 审计口径；snapshot 读取即清零） */
export const streamPerf = { flushDirty: 0, pumpGen: 0, pumpMesh: 0, pumpApply: 0, applyN: 0, nearWork: 0, scan: 0, scanRelease: 0, scanNear: 0, scanFar: 0, far: 0, horizon: 0, group: 0, refreshPending: 0, memGc: 0,
  meshBuildMs: 0, meshBuildN: 0, relightMs: 0, relightN: 0, gcMs: 0 };
export function streamPerfSnapshot() {
  const out: Record<string, number> = {};
  for (const k of Object.keys(streamPerf) as Array<keyof typeof streamPerf>) out[k] = Math.round((streamPerf[k] as number) * 100) / 100;
  for (const k of Object.keys(streamPerf) as Array<keyof typeof streamPerf>) (streamPerf[k] as number) = 0;
  return out;
}
/* ============================================================
   增量内存清扫（跨帧游标）
   —— 旧实现每 64 帧对 chunks（RD=48 时约 1.1 万条）做 3 遍全量扫描，
      单帧尖峰 2-4ms，是「每 1 秒卡一下」的周期性卡顿主因。
   改为两级：
     1) 只有玩家跨区块才需要重扫（距离判定只依赖玩家坐标，没动就没有新结论）；
     2) 用 Map 迭代器把一轮扫描摊到多帧，每帧最多处理 SWEEP_BATCH 个条目。
   Map 迭代器在遍历中删除条目是安全的（JS 规范保证迭代器不失效）。
============================================================ */
const SWEEP_BATCH = 256;
let sweepIter: MapIterator<[number, Chunk]> | null = null;
let sweepPcX = 0, sweepPcZ = 0, sweepHasPc = false;

/** 组网格（远景合并层）超视距释放：一轮扫描结束时做一次（farGroups 体量小）。 */
function releaseFarGroups(pcx: number, pcz: number): void {
  for (const [k, g] of farGroups) {
    const gcx = g.gx * FAR_GROUP + FAR_GROUP / 2, gcz = g.gz * FAR_GROUP + FAR_GROUP / 2;
    const d = Math.max(Math.abs(gcx - pcx), Math.abs(gcz - pcz));
    if (d > UNLOAD + 8) {
      if (g.mesh) { scene.remove(g.mesh); g.mesh.geometry.dispose(); g.mesh = null; }
      if (g.wmesh) { scene.remove(g.wmesh); g.wmesh.geometry.dispose(); g.wmesh = null; }
      farGroups.delete(k);
    }
  }
}

function sweepChunks(pcx: number, pcz: number): void {
  if (!sweepIter) {
    if (sweepHasPc && sweepPcX === pcx && sweepPcZ === pcz) return; // 玩家未跨区块：结论不变
    sweepIter = chunks.entries();
    sweepPcX = pcx; sweepPcZ = pcz; sweepHasPc = true;
  }
  const it = sweepIter;
  for (let i = 0; i < SWEEP_BATCH; i++) {
    const r = it.next();
    if (r.done) { sweepIter = null; releaseFarGroups(pcx, pcz); return; }
    const entry = r.value;
    const k = entry[0];
    const c = entry[1];
    const d = Math.max(Math.abs(c.cx - pcx), Math.abs(c.cz - pcz));
    if (d > UNLOAD) {
      if (c.mesh) { disposeMeshGeo(c.mesh); c.mesh = null; markChunkGroupRemoved(c.cx, c.cz); }
      if (c.wmesh) { disposeMeshGeo(c.wmesh); c.wmesh = null; markChunkGroupRemoved(c.cx, c.cz); }
      if (c.data !== null) {
        c.data = null;
        unregisterChunkSpawners(c.cx, c.cz); geologyUnregisterChunk(c.cx, c.cz);
        fireUnregisterChunk(c.cx, c.cz); campfireUnregisterChunk(c.cx, c.cz); lightningRodUnregisterChunk(c.cx, c.cz);
      } // 数据一并释放（编辑已记录，可重建；第10/13/15/17波登记同步注销）
      if (c.light) { c.light = null; c._lit = false; }
    }
    // Drop empty chunk records as well as their buffers.  Keeping every
    // visited coordinate in `chunks` made long flights grow the map forever;
    // edited chunks remain because their edit map is the authoritative source.
    const groupKey = (c.cx >> 3) + ',' + (c.cz >> 3);
    if (d > UNLOAD + 8 && c.data === null && !c.mesh && !c.wmesh && !chunkEdits.has(k) && !farGroups.has(groupKey) && !dirtyMeshes.has(k)) {
      extCellUnregisterChunk(c.cx, c.cz, c.ext); // 第0波：增量登记注销（对账器按登记表自愈，无泄漏）
      unregisterChunkSpawners(c.cx, c.cz); // 第10波：刷怪笼登记注销
      geologyUnregisterChunk(c.cx, c.cz); // 第15波：紫水晶母岩/滴水石锥生长登记注销
      fireUnregisterChunk(c.cx, c.cz); // 第17波：火焰计时注销
      campfireUnregisterChunk(c.cx, c.cz); // 第17波：营火登记注销
      lightningRodUnregisterChunk(c.cx, c.cz); // 第13波：避雷针登记注销
      dropChunkState(k);
      chunks.delete(k);
    }
  }
}

export function updateChunks(budgetMs: number, maxN: number) {
  resetStreamBudget(); // 每帧重置「邻域物化」预算（缺失邻域按帧逐块复活）
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  const detailedRadiusSq = detailedMeshRadius() ** 2;
  setSyncGenAnchor(pcx, pcz); // getBlock 远距离读不再同步重建已释放区块（见 world.ts）
  const pcKey = pcx + ',' + pcz;
  let queue = pending;
  if (!queue || pcKey !== lastPC) { const _tR = PROF_NOW(); queue = refreshPending(pcx, pcz); streamPerf.refreshPending += PROF_NOW() - _tR; _setLastPC(pcKey); }
  const t0 = performance.now();
  // 帧预算截止时刻：far/地平线/释放队列都按「主扫描消耗后的剩余时间」分配，
  // 而不是各自重新取样 budgetMs（旧实现 _t 紧邻取样，实际每次都拿到满额预算）。
  const deadline = t0 + budgetMs;
  let n = 0;
  let coreDone = 0; // 本帧已处理的核心区块数（核心区走主线程同步生成/补光/建网，单块可达 10ms+）
  // 编辑网格共享本帧流送预算；超出这段时间保留在 dirtyMeshes，避免连锁编辑
  // 在一个渲染帧内吞掉全部预算。核心区仍由后续 updateChunks 保底重建。
  { const _t = performance.now(); flushDirtyMeshes(Math.max(0.5, Math.min(2, budgetMs * 0.35))); streamPerf.flushDirty += performance.now() - _t; }
  // —— worker 结果泵：gen 完成的近景区块补光（worker 优先）+ 网格派发 ——
  const sReady = streamReady();
  if (sReady) {
    // 网格回包优先消化（已排队的成功回包 → 版本校验 + 几何写入）：
    // 单帧按时间预算而非固定条数，既让新出现的近景尽快有细节，又不把一帧顶穿。
    // 但每帧最多只「落地」1 个网格（APPLY_PER_FRAME）：落地 = 新建 BufferGeometry + 首次绘制时
    // 上传顶点/索引缓冲。一帧落地多个会在 GPU 侧多打几次驱动上传，JS 侧看着只花 0.2-2ms，
    // 帧却整拍掉到 22.2/33.4/44.5ms（实测 105m/s 飞行时这类尖峰全部是 JS 分段≈0 的帧）。
    // 派发侧可以放宽到 4 个/帧（worker 并行建网），落地侧仍按 1 个/帧摊平，稳态 90fps 下
    // 落地能力 90 块/秒，远高于高速飞行实际需要的 ~34 块/秒。
    { const _t = performance.now(); const n = pumpMeshReplies(Math.max(0.6, Math.min(2.2, budgetMs * 0.55)), APPLY_PER_FRAME); streamPerf.applyN += n; streamPerf.pumpApply += performance.now() - _t; }
    { const _t = performance.now(); pumpGenDone(pcx, pcz, Math.min(6, maxN), Math.max(1.5, budgetMs * 0.5)); streamPerf.pumpGen += performance.now() - _t; } // R42：泵内同步回退受剩余预算约束
    { const _t = performance.now(); pumpMeshQueue(maxN); streamPerf.pumpMesh += performance.now() - _t; }
    if (inflightGenCount() < 16) {
      // Set 迭代中 delete 是安全的（JS 规范保证），无需 Array.from 的每帧数组分配
      for (const key of cacheRetry) {
        const [cx, cz] = ckeyDecode(key);
        if (!Number.isFinite(cx) || !Number.isFinite(cz) || chunks.has(key)) { cacheRetry.delete(key); continue; }
        if (requestGen(cx, cz)) cacheRetry.delete(key);
        if (inflightGenCount() >= 16) break;
      }
    }
  }
  // 游标扫描：已完成的条目永久跳过（而非每帧从头重扫数万条目），预算中断处续扫。
  // 迭代上限与「工作量」上限分开：跳过条目只花一次 Map 查表（µs 级），不该和
  // 「派发一次网格 / 请求一次补光」占用同一个名额——旧实现里远景列标记（纯标记，几乎零成本）
  // 也在 n++ 里计数，结果每帧只放行 1 个近景动作，飞行时近景只能以 30 块/秒的速度长细节，
  // 大片视野长期停在远景低模（用户观感就是「转个身/飞一段，东西半天才变精细」）。
  const MAX_SCAN_PER_FRAME = 192;
  let nearWork = 0;
  { const _tScan = performance.now();
  let scanned = 0;
  for (let pi = pendingIdx; pi * PENDING_STRIDE < queue.length; pi++) {
    if (nearWork >= maxN || scanned >= MAX_SCAN_PER_FRAME || performance.now() - t0 > budgetMs) break;
    scanned++;
    const qb = pi * PENDING_STRIDE;
    const cx = queue[qb], cz = queue[qb + 1], d2 = queue[qb + 2];
    const core = Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) <= CORE_R;
    const c = chunks.get(ckey(cx, cz));
    /* 近景/远景按 d2 划界（NEAR_R²）。曾试过 1 格迟滞，但区块距离是整数格：
     * 要留出迟滞带就必须把近景半径缩一圈（精细范围 12→10 圈），或者把远景扩一圈
     * （近景网格数 +39%），两者都比"边界区块偶尔切一次"更亏。
     * 边界切换的观感问题改由「切回来能多快重建」解决——见 updateChunks 的近景工作量上限。 */
    const wantFar = d2 > detailedRadiusSq;
    if (c && c.lodFar === wantFar) {
      if (wantFar) { _setPendingIdx(pi + 1); continue; } // 远景：由合并组网格负责
      if (c.mesh !== null || c.wmesh !== null) { _setPendingIdx(pi + 1); continue; } // 近景已建
    }
    // 无数据区块：缓存命中直接构建，否则 worker 异步生成（主线程同步生成仅作回退——物理到达时 getChunk 兜底）
    // 核心区（玩家周围 9×9）此前一律主线程同步生成 —— 流送高峰帧尖峰的主因：
    // 单块生成 2-5ms，且后续 relightRegion 会再同步物化最多 9 个邻域（各 2-5ms）。
    // 现核心区同样走 worker；仅「玩家正下方那一块」保留同步保底
    //（物理需要脚下地面即刻可用，且每次只多 1 块）。
    // 核心区也走 worker 生成（此前主线程同步生成，单块 2-5ms）。
    // worker 端邻域缓存失步的问题已修：光照每次都发、数据被回收重建时 meshVer+1、
    // 零面网格由主线程用最新邻域兜底重建。仅「玩家正下方那一块」保留同步保底
    //（物理需要脚下地面即刻可用）。
    const underPlayer = cx === pcx && cz === pcz;
    if (!c && sReady && !(core && underPlayer)) {
      const key0 = ckey(cx, cz);
      if (cacheLoading.has(key0) || cacheRetry.has(key0)) {
        _setPendingIdx(pi + 1); continue;
      }
      // When all generation slots are occupied, leave the cursor at this item;
      // advancing here would make the request permanently unreachable.
      if (inflightGenCount() >= 16) break;
      cacheLoading.add(key0);
      {
        cacheGet(cx, cz).then((hit) => {
          cacheLoading.delete(key0);
          if (chunks.has(key0) || !streamReady()) return;
          if (!hit) { if (!requestGen(cx, cz)) cacheRetry.add(key0); return; } // 未命中 → worker 生成
          const cachedData = hit;
          const dx = cx - Math.floor(player.pos.x / 16), dz = cz - Math.floor(player.pos.z / 16);
          const c2: Chunk = { cx, cz, data: cachedData, light: null, mesh: null, wmesh: null,
            maxY: 0, tops: null, topType: null, bots: null, botType: null,
            lodFar: dx * dx + dz * dz > detailedMeshRadius() ** 2,
            dataFreed: false, meshVer: 0, emitters: [] };
          // 编辑回放（ext 感知——非整格状态件进旁表，整格 ext 落数据区；与 stream gen 路径同语义）
          stampWorldgenExt(c2); // R18：晶洞等扩展结构
          registerChunkExtCells(c2); // 第0波：旁表增量登记
          applyChunkEdits(c2);
          computeTops(c2);
          chunks.set(key0, c2);
          if (!c2.lodFar) stream.genDone.push(key0);
          markFarDirty(cx, cz);
        });
      }
      _setPendingIdx(pi + 1); continue;
    }
    // 核心区每帧最多处理 1 块：其同步生成+补光+建网单块可达 10ms+，
    // 一次处理多块会把单帧顶穿（帧预算只有 3ms）。其余核心块下一帧继续。
    if (core && coreDone >= 1) break;
    // 取区块：**远景块的数据若已释放且列高编码已在，不需要重建**。
    // 旧实现无条件 getChunk → 把刚被内存回收释放的远景数据又同步重建一遍
    // （单块 2-5ms，且建完立刻再被释放），实测每帧白烧约 3ms 帧预算。
    const _tNear = performance.now();
    let cc = c;
    if (!cc) {
      cc = getChunk(cx, cz);
    } else if (cc.data === null && !(wantFar && cc.farColumns)) {
      cc = getChunk(cx, cz); // 近景（或缺列高编码）需要真实数据
    }
    if (wantFar) {
      // 进入远景：先标记并构建替代层；完整网格必须保留到远景组就绪，
      // 避免快速移动时出现“旧层已删、新层仍在预算队列”的空洞。
      const _tFar = performance.now();
      cc.lodFar = true;
      if (cc.data && !cc.farColumns) cc.farColumns = encodeFarColumns(cc.data, cc.maxY);
      markFarDirty(cx, cz);
      streamPerf.scanFar += performance.now() - _tFar;
    } else {
      const key0 = ckey(cx, cz);
      if (!cc.light) {
        if (!sReady) {
          // 无 worker（?pool=0）：只能同步补光（JS 路径）
          relightRegion(cx, cz);
        } else if (!stream.lightPending.has(key0)) {
          const lr = requestLightFor(cc);
          if (lr === 'noworker') { stream.stats.relightFallback++; relightRegion(cx, cz); } // worker 不可用：同步回退
          else if (lr === 'missing') enqueueGenDone(key0); // 邻域生成中 → 进补光队列，下帧重试
        }
      }
      // —— 近景网格 ——
      if (cc.light && !cc.mesh && !cc.wmesh) {
        // 回包积压已满：本帧先不派发，游标停在原条目（下一帧继续），免得队列溢出丢件。
        if (meshReplyBacklog() >= MESH_BACKLOG_GATE) break;
        if (!sReady) {
          buildChunkMesh(cc); // 无 worker：主线程建网
        } else {
          // 网格派发 worker；邻域缺失时排队重试；派发后 180 帧仍未建网则同步兜底。
          // 派发帧号由 requestMesh 统一登记（四条派发路径同一记账点），此处只做兜底判定。
          if (!requestMesh(cc, cc.meshVer || 0)) meshQueuePush(key0);
          if ((!cc.mesh && !cc.wmesh) && cc.meshDispatched !== undefined && frameNo - cc.meshDispatched > 180) buildChunkMesh(cc);
        }
      } else if (!cc.light && !cc.mesh && !cc.wmesh && sReady) {
        // 既无光照也无网格：重新入补光队列（游标是一过性的，不登记就没人管）
        enqueueGenDone(key0);
      }
      if (core) coreDone++;
      // Keep the far member until its asynchronous replacement actually exists.
      if (cc.mesh || cc.wmesh) cc.lodFar = false;
      markFarDirty(cx, cz); // 该列从远景组中移除
      horizon.markDirtyForChunk(cx, cz); // 真实近景网格已建成：地平线瓦片才能剔除该列（防止交接空档）
      streamPerf.scanNear += performance.now() - _tNear;
    }
    _setPendingIdx(pi + 1);
    if (!wantFar) nearWork++; // 只有近景动作占「每帧工作量」名额（远景标记几乎零成本）
  }
  // 巡回到底 → 回绕到队列头继续（否则游标停在末尾，直到玩家再跨区块才恢复扫描，
  // 队列尾部的条目（近景最外圈）会被无限期跳过）。
  if (pendingIdx * PENDING_STRIDE >= queue.length) _setPendingIdx(0);
  // 内存管理（每 8 帧扫描一次）：远于全精细半径 +2 的区块释放方块数据与光照数组
  // （组网格/顶点高度/玩家编辑均保留；数据入 IndexedDB 缓存供重访）。
  // 扫描只登记候选，编码/落盘/注销由 processReleaseQueue 在剩余预算内逐块完成（拆帧）。
  if ((frameNo & 7) === 0) { const _tR = performance.now(); scanReleaseCandidates(queue); streamPerf.scanRelease += performance.now() - _tR; }
  processReleaseQueue(deadline, pcx, pcz);
  streamPerf.scan += performance.now() - _tScan; streamPerf.nearWork += nearWork;
  }
  // 收敛守卫：核心区里「数据+光照都齐、却始终没有网格」的区块，一旦 pending 游标扫过就再没人认领，
  // 会变成常驻空洞（奇观视角审计偶发抓到：区块在、数据在、光照在，就是不建网；手动 requestMesh 立刻收敛）。
  // 每帧最多补 2 个，只在剩余预算内做，成本 ≈ 81 次 Map 查表（约 µs 级）。
  if (sReady) {
    let fixed = 0;
    for (let dz = -CORE_R; dz <= CORE_R && fixed < 2; dz++) {
      for (let dx = -CORE_R; dx <= CORE_R && fixed < 2; dx++) {
        const key0 = ckey(pcx + dx, pcz + dz);
        const cc = chunks.get(key0);
        if (!cc || !cc.data || !cc.light || cc.mesh || cc.wmesh || cc.lodFar) continue;
        // 刚派发且还在 180 帧兜底窗口内：交给原有兜底逻辑，不重复占用守卫名额
        if (cc.meshDispatched !== undefined && frameNo - cc.meshDispatched <= 180) continue;
        if (performance.now() >= deadline) { fixed = 2; break; }
        if (!requestMesh(cc, cc.meshVer || 0)) meshQueuePush(key0);
        fixed++;
      }
    }
  }
  // 远景组和地平线共享 updateChunks 的剩余时间，避免三个独立预算叠加超出一帧。
  if (!CONTINUOUS_VOXELS) {
    const _t = performance.now();
    const farBudget = Math.max(0, deadline - _t);
    rebuildFarGroups(maxN, Math.min(2.5, farBudget * 0.12));
    streamPerf.far += performance.now() - _t;
  }
  // 组网格重建（近景 4×4 区块合并 → 每组一次 draw）：在流送预算内每帧最多 4 块。
  // 这一步是「已建几何 → 可见提交」的最后一公里：区块网格建好后自身不进场景，只调
  // markChunkGroupDirty；槽位不写就永远不可见（审计里 76.4% 的 fly 帧有核心缺口、峰值 25）。
  // 因此给一个独立下限，不与流送扫描抢预算；核心区优先提交。
  {
    const _t = performance.now();
    const gBudget = Math.max(GROUP_COMMIT_FLOOR_MS, deadline - _t);
    rebuildDirtyGroups(gBudget, 4, horizon.markDirtyForChunk, pcx, pcz, CORE_R);
    streamPerf.group += performance.now() - _t;
  }
  if (!CONTINUOUS_VOXELS) {
    const _t = performance.now();
    horizon.rebuild(Math.min(5, Math.max(0, deadline - _t) * 0.10));
    streamPerf.horizon += performance.now() - _t;
  }
  sweepChunks(pcx, pcz);
}

function chunkHasRenderedCoverage(cx: number, cz: number) {
  if (chunkGroupHasCoverage(cx, cz)) return true;
  const g: FarGroup | undefined = farGroups.get((cx >> 3) + ',' + (cz >> 3));
  // dirty 只表示下一版待建；原子交换期间旧网格仍在场景内，仍算有效覆盖。
  return !!(g && (g.mesh || g.wmesh) && g.coveredChunks?.has(ckey(cx, cz)));
}

/** 到最近一个尚未提交网格的区块边缘的水平距离，限制在预留缓冲带以内。 */
export function readyVoxelDistance(x: number, z: number): number {
  const limit = voxelViewLimit();
  let safeSq = limit * limit;
  const minCx = Math.floor((x - limit) / CHUNK), maxCx = Math.floor((x + limit) / CHUNK);
  const minCz = Math.floor((z - limit) / CHUNK), maxCz = Math.floor((z + limit) / CHUNK);
  for (let cz = minCz; cz <= maxCz; cz++) {
    const dz = Math.max(cz * CHUNK - z, z - (cz + 1) * CHUNK, 0);
    for (let cx = minCx; cx <= maxCx; cx++) {
      const dx = Math.max(cx * CHUNK - x, x - (cx + 1) * CHUNK, 0);
      const d2 = dx * dx + dz * dz;
      if (d2 < safeSq && !chunkGroupHasCoverage(cx, cz)) {
        if (d2 === 0) return 0;
        safeSq = d2;
      }
    }
  }
  return Math.sqrt(safeSq);
}

horizon = createHorizon({
  nearRadius: detailedMeshRadius,
  coreRadius: CORE_R,
  chunkHasRenderedCoverage,
  registerCullMesh,
  getTerrainCoverage(cx, cz) {
    const c = chunks.get(ckey(cx, cz));
    const g: FarGroup | undefined = farGroups.get((cx >> 3) + ',' + (cz >> 3));
    return {
      loaded: !!c,
      lodFar: !!c?.lodFar,
      local: chunkGroupHasCoverage(cx, cz),
      far: !!(g && (g.mesh || g.wmesh) && g.coveredChunks?.has(ckey(cx, cz))),
    };
  },
});

// 真实浏览器连续帧审计使用：验证近景 → 远景交接期间至少一层已就绪。
export function terrainCoverageState(cx: number, cz: number) {
  return horizon.terrainCoverageState(cx, cz);
}

// 审计远景替身是否泄漏到玩家的真实交互范围，或与已接管的真实网格重叠。
export function horizonProxyState(radius = CORE_R) {
  return horizon.horizonProxyState(radius);
}
