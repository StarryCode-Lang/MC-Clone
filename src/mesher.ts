/* 我的世界 — 网页版
 * 网格构建（渲染着色器 / AO / 区块流送）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { FANTASY_WORLD, H, RD, SEA, SEED, UNLOAD, _setLastPC, _setPending, _setPendingIdx, lastPC, pending, pendingIdx } from './config';
import { AIR, BEDROCK, BLOCKS, CANDLE, COBBLE, DIAMOND_BLOCK, GLASS, GLOWSTONE, GOLD_BLOCK, GRASS, GRASS_JUNGLE, GRASS_SWAMP, ICE, IRON_BLOCK, LC_T, OBSIDIAN, OPAQUE, PLANKS, QUARTZ, SAND, SANDSTONE, SNOW, STONE, STONE_BRICKS, TORCH, TORCH_NX, TORCH_PX, TORCH_PZ, WATER, isPlant, isTorch, lightBlocks } from './blocks';
import { hash2, mulberry32 } from './noise';
import { atlasTex, tileUV } from './atlas';
import { ATLAS_GRID, quadTileOrigins } from './tileuv';
import { biomeAt, circleCenter, citadelCenter, colossusCenter, continentCenter, crystalCenter, heightAt, pyramidCenter, ringCenter, ruinCenter, skyCenter, villageCenter, wizardCenter, wonderCenter, zigguratCenter } from './worldgen';
import { chunkEdits, chunks, ckey, flushDirtyMeshes, getBlock, getChunk } from './world';
import { getLightRaw, relightRegion } from './lighting';
import { scene } from './render';
import { SPAWN, player } from './player';
import { getW } from './wasm/registry';
import { stream, streamReady, requestGen, requestMesh, inflightGenCount, pumpGenDone, meshQueuePush, pumpMeshQueue } from './stream';
import { cacheGet, cachePut } from './cache';
import { computeTops } from './worldgen';
import { frameNo } from './main';


/* ============================================================
   MESHING (culled faces + baked vertex AO + directional shade)
============================================================ */
export const FACES = [
  { n: [1, 0, 0],  axis: 0, s: 0.6, c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], u: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { n: [-1, 0, 0], axis: 0, s: 0.6, c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], u: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { n: [0, 1, 0],  axis: 1, s: 1.00, c: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], u: [[0, 0], [0, 1], [1, 1], [1, 0]] },
  { n: [0, -1, 0], axis: 1, s: 0.5, c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], u: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { n: [0, 0, 1],  axis: 2, s: 0.8, c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], u: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { n: [0, 0, -1], axis: 2, s: 0.8, c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], u: [[0, 0], [1, 0], [1, 1], [0, 1]] },
];
const AO_CURVE = [0.45, 0.66, 0.84, 1.0];
/* —— 地形材质（TSL 节点，WebGPU/WebGL2 双后端）：逐顶点 天空光/方块光/明暗，昼夜只调天空分量 —— */
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, clamp, cos, float, floor, fract, max, min, positionLocal, positionWorld, sin, texture, uniform, uniformArray, uv as uvAttr, vec2, vec3 } from 'three/tsl';

export const uDayUniform = uniform(new THREE.Color(1, 1, 1));
const _lightArr = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0));
export const uLightsUniform = { value: _lightArr, node: uniformArray(_lightArr, 'vec4') }; // value 数组即节点数据源，updateLightUniforms 原地修改
export const uTimeUniform = uniform(0);

const shadeA = attribute('shade');
const skylA = attribute('skyl');
const blocklA = attribute('blockl');

// 动态点光（蜡烛 / 荧石的光晕照亮周围方块）：8 光源展开求和，L.w<=0 时贡献为 0
function terrainLight(skyv, blockv, dynLights: boolean) {
  let torch = vec3(1.0, 0.84, 0.58).mul(blockv);
  if (dynLights) {
    for (let i = 0; i < 8; i++) {
      const L = uLightsUniform.node.element(i);
      const d = positionWorld.sub(L.xyz).length();
      const a = clamp(float(1.0).sub(d.div(L.w.max(1e-4))), 0.0, 1.0);
      torch = torch.add(vec3(1.0, 0.62, 0.30).mul(a.mul(a)));
    }
  }
  let light = max(skyv, torch);
  light = max(light, vec3(0.045));
  light = min(light, vec3(1.22));
  return light;
}

// WASM cell UVs repeat inside an independently supplied tile origin.
// JS, held items and distant terrain already contain normalized atlas UVs.
function terrainUV(isWater: boolean) {
  const uvCell = uvAttr();
  const uvMap = attribute('tileOrigin', 'vec2').add(0.25).add(fract(uvCell).mul(0.5)).div(ATLAS_GRID);
  if (!isWater) return uvMap;
  // 水面微波动（加在重映射后的图集 UV 上，幅度与旧版一致）
  return uvMap.add(vec2(
    sin(uTimeUniform.mul(1.3).add(positionWorld.x)).mul(0.0012),
    cos(uTimeUniform.mul(1.1).add(positionWorld.z)).mul(0.0012)));
}

function makeTerrainMat(opacity, transparent, side, isWater, opts: { dynLights: boolean; cellUV: boolean }) {
  const mat = new MeshBasicNodeMaterial();
  mat.transparent = transparent;
  mat.side = side;
  mat.depthWrite = !transparent;
  mat.fog = true; // 内置线性雾：smoothstep(fogNear, fogFar, -mv.z)，与旧手写 GLSL 逐项一致
  const uv2 = opts.cellUV ? terrainUV(isWater) : uvAttr();
  const texN = texture(atlasTex, uv2);
  let light = terrainLight(skylA.mul(uDayUniform), blocklA, opts.dynLights);
  if (isWater) {
    light = light.mul(float(1.0).add(
      sin(uTimeUniform.mul(2.2).add(positionWorld.x.mul(2.5)).add(positionWorld.z.mul(1.9))).mul(0.06)));
    const wave = sin(positionWorld.x.mul(1.8).add(uTimeUniform.mul(2.4))).mul(0.035)
      .add(cos(positionWorld.z.mul(1.5).add(uTimeUniform.mul(1.8))).mul(0.035));
    mat.positionNode = positionLocal.add(vec3(0.0, wave, 0.0)); // 仅 y 向波动（网格无旋转缩放，本地=世界）
  }
  mat.colorNode = texN.rgb.mul(shadeA).mul(light);
  mat.opacityNode = texN.a.mul(opacity);
  mat.alphaTestNode = 0.5; // 等价旧 GLSL：tex.a < 0.5 discard（植物/火把镂空）
  return mat;
}
// matOpaque：图集 UV 旧语义（fx.ts 掉落物 / inventory.ts 手持预览网格使用，勿改其 UV 解释）
export const matOpaque = makeTerrainMat(1, false, THREE.FrontSide, false, { dynLights: false, cellUV: false });
// 区块地形：单元格 UV（贪心合并逐块纹理重复）
const matTerrain = makeTerrainMat(1, false, THREE.FrontSide, false, { dynLights: false, cellUV: true });
const matWater = makeTerrainMat(0.72, true, THREE.DoubleSide, true, { dynLights: false, cellUV: true });
// 远景组 / 地平线：无 8 点光源循环（远处烛光光晕本就不可见，省一截片元开销），剪影双面
const matFarTerrain = makeTerrainMat(1, false, THREE.DoubleSide, false, { dynLights: false, cellUV: false });
const matHorizon = makeTerrainMat(1, false, THREE.DoubleSide, false, { dynLights: false, cellUV: false });
const matWaterFar = makeTerrainMat(0.72, true, THREE.DoubleSide, true, { dynLights: false, cellUV: false });
const matWaterDirect = makeTerrainMat(0.72, true, THREE.DoubleSide, true, { dynLights: false, cellUV: false });

// 近景完整网格与远景/地平线替代层在交接期间可能短暂重叠。
// 把替代层稳定地压到完整网格后方，避免同一表面争夺深度缓冲产生频闪；
// 不改变分辨率、视距、透明度或网格数量。
for (const mat of [matFarTerrain, matWaterFar]) {
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = 1;
  mat.polygonOffsetUnits = 1;
}
for (const mat of [matHorizon, matWaterDirect]) {
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = 2;
  mat.polygonOffsetUnits = 2;
}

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
  if (pooledBufs.has(buf)) meshPoolStats.hit++; else pooledBufs.add(buf);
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
(globalThis as any).__mcMeshPool = meshPoolStats;

// 从源 TypedArray 拷入池视图（wasm 路径：代替 .slice()）
function pooledFrom(src: Float32Array | Uint32Array, n: number, kind: 'f32' | 'u32') {
  const a = acquireBuf(kind, n);
  a.view.set((src as any).subarray ? (src as any).subarray(0, n) : src);
  return a.view;
}
// 从普通 number[] 拷入池视图（JS 路径 / 远景组 / 地平线构建器）
function pooledFromJS(arr: number[], itemSize: 1 | 2 | 3, kind: 'f32' | 'u32') {
  const a = acquireBuf(kind, arr.length);
  a.view.set(arr);
  void itemSize;
  return a.view;
}

/* —— wasm 网格化路径：3×3 数据/光照拷入 wasm 内存，结果拷回池视图 ——
   与 JS 路径逐步等价；容量超限或异常时返回 null 回退 JS（回退可见：警告一次 + 计数器） */
export const meshFallbackStats = { wasmFail: 0, jsFallback: 0, warned: false };
(globalThis as any).__mcMeshFallback = meshFallbackStats;

function meshWasm(c) {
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
    (globalThis as any).__mcMeshFallback = meshFallbackStats;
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
export function applyMeshResult(c, r) {
  const wx0 = c.cx * 16, wz0 = c.cz * 16;
  const oldMesh = c.mesh;
  const oldWaterMesh = c.wmesh;
  function makeMesh(p, sh_, sl_, bl_, u_, i_, mat, order) {
    if (!i_.length) return null;
    const g = new THREE.BufferGeometry();
    // 池视图直接作属性（BufferAttribute 不拷贝；数组长度=实际顶点数，包围球/绘制均按精确长度）
    g.setAttribute('position', new THREE.BufferAttribute(p as Float32Array, 3));
    g.setAttribute('shade', new THREE.BufferAttribute(sh_ as Float32Array, 1));
    g.setAttribute('skyl', new THREE.BufferAttribute(sl_ as Float32Array, 1));
    g.setAttribute('blockl', new THREE.BufferAttribute(bl_ as Float32Array, 1));
    g.setAttribute('uv', new THREE.BufferAttribute(u_ as Float32Array, 2));
    g.setAttribute('tileOrigin', new THREE.BufferAttribute(quadTileOrigins(u_), 2));
    // wasm 路径 i_ 是 Uint32Array：three 的 setIndex 对 TypedArray 只存不包，渲染端 attribute.array 会是 undefined
    g.setIndex(Array.isArray(i_) ? new (THREE as any).Uint32BufferAttribute(i_, 1) : new THREE.BufferAttribute(i_ as unknown as Uint32Array, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.position.set(wx0, 0, wz0);
    m.matrixAutoUpdate = false; m.updateMatrix();
    m.renderOrder = order;
    scene.add(m);
    return m;
  }
  // 先把新几何完整建好并加入场景，再移除旧几何。即使重建发生在交互或
  // worker 回包期间，渲染循环也不会观察到“旧层已删、新层未就绪”的空窗。
  c.mesh = makeMesh(r.pos, r.shade, r.skyl, r.blockl, r.uv, r.ind, matTerrain, 0);
  c.wmesh = makeMesh(r.wpos, r.wshade, r.wskyl, r.wblockl, r.wuv, r.wind, matWater, 1);
  disposeMeshGeo(oldMesh);
  disposeMeshGeo(oldWaterMesh);
  if (c.mesh) registerCullMesh(c.mesh, wx0 + 8, wz0 + 8);
  if (c.wmesh) registerCullMesh(c.wmesh, wx0 + 8, wz0 + 8);
}

// 网格释放（场景移除 + 属性数组归还池 + GPU 资源释放）
export function disposeMeshGeo(m: THREE.Mesh | null) {
  if (!m) return;
  scene.remove(m);
  const g = m.geometry as THREE.BufferGeometry;
  const attrs = g.attributes as any;
  for (const k in attrs) {
    const arr = attrs[k] && attrs[k].array;
    if (arr && arr.buffer) releaseBuf(arr.buffer as ArrayBuffer);
  }
  if (g.index) releaseBuf((g.index as THREE.BufferAttribute).array.buffer as ArrayBuffer);
  g.dispose();
}

export function buildChunkMesh(c) {
  const W = getW();
  const r = W ? meshWasm(c) : null;
  if (!r) { buildChunkMeshJS(c); return; }
  applyMeshResult(c, r);
}

/* ============================================================
   JS 回退路径（?nowasm / wasm 容量超限）：原始逐面网格化。
   （生产环境走 worker+wasm 贪心合并路径；本函数为旧算法保留，
   保证 wasm 不可用时渲染正确。）
============================================================ */

function buildChunkMeshJS(c) {
  const wx0 = c.cx * 16, wz0 = c.cz * 16;
  // 缓存 3x3 邻域的方块与光照数据（含各自 maxY：稀疏光照数组直取时做同样守卫）
  const nb = [], nbL = [], nbMY = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const ch = getChunk(c.cx + dx, c.cz + dz);
    nb.push(ch.data); nbL.push(ch.light); nbMY.push(ch.maxY || 0);
  }
  const getB = (wx, wy, wz) => {
    if (wy < 0) return BEDROCK;
    if (wy >= H) return AIR;
    const ccx = (wx >> 4) - c.cx + 1, ccz = (wz >> 4) - c.cz + 1;
    if (ccx < 0 || ccx > 2 || ccz < 0 || ccz > 2) return getBlock(wx, wy, wz);
    return nb[ccx + ccz * 3][((wx & 15)) + ((wz & 15)) * 16 + wy * 256];
  };
  const getL = (wx, wy, wz) => {
    // 热路径：直接索引 3×3 邻域光照数组（语义与 getLightRaw 完全一致，省去每样本的
    // 字符串键拼接 + Map 查找 —— 网格化时光照采样上万次，此项为最大单点开销）
    if (wy >= H) return 0xF0;
    if (wy < 0) return 0;
    const ccx = (wx >> 4) - c.cx + 1, ccz = (wz >> 4) - c.cz + 1;
    if (ccx < 0 || ccx > 2 || ccz < 0 || ccz > 2) return getLightRaw(wx, wy, wz);
    const k2 = ccx + ccz * 3;
    const L = nbL[k2];
    if (!L || wy > nbMY[k2] + 1) return 0xF0;
    const idx = (wx & 15) + (wz & 15) * 16 + wy * 256;
    if (idx >= L.length) return 0xF0;
    return L[idx];
  };
  // 顶点平滑光照：取面外侧 4 格（与 AO 采样同型）中透光格子的平均亮度
  const _sl = [0, 0];
  function vertLight(bx2, by2, bz2, o1, o2, o3) {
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

  const pos = [], shade = [], skyl = [], blockl = [], uv = [], ind = [];
  const wpos = [], wshade = [], wskyl = [], wblockl = [], wuv = [], wind = [];
  const data = c.data;
  const yTop = Math.min(H, (c.maxY || 0) + 1); // 只遍历到区块最高方块（H=512 时性能 ~10×）

  for (let y = 0; y < yTop; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const t = data[x + z * 16 + y * 256];
    if (!t) continue;
    const B = BLOCKS[t];
    const isWater = t === WATER;
    const wx = wx0 + x, wz = wz0 + z;
    const jit = 0.94 + hash2(wx * 3 + y * 17, wz * 7 + y * 29, SEED) * 0.06; // 每块微明暗差，打破平板感

    if (isPlant(t)) {
      // —— 交叉草叶 / 花朵（双面）——
      const [u0, v0, u1, v1] = tileUV(B.tiles[0]);
      const lv = getL(wx, y, wz);
      const sl = LC_T[lv >> 4], bl = LC_T[lv & 15];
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
      const boxF = (bx0, bx1, by0, by1, bz0, bz1, tile, sh) => {
        const emitBoxFace = fi => {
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

    if (isTorch(t)) {
      // —— 火把（官方模型：2/16 见方木棍、高 10/16、顶端炭火；墙式以 ~40° 倾斜依附墙面）——
      const lv = getL(wx, y, wz);
      const sl2 = LC_T[lv >> 4], bl2 = LC_T[lv & 15];
      const [tu0, tv0, tu1, tv1] = tileUV(B.tiles[0]);
      const U = p => tu0 + (tu1 - tu0) * p / 16;  // 纹理列（0..16）
      const V = p => tv1 - (tv1 - tv0) * p / 16;  // 纹理行（自图顶 0..16）
      const su0 = U(7), su1 = U(9), svLo = V(16), svHi = V(6);   // 棍身+炭火 侧面区域
      const cu0 = U(7), cu1 = U(9), cv0 = V(8), cv1 = V(6);      // 顶面炭火区域
      const th = 0.7, sn = Math.sin(th), cs = Math.cos(th);      // 墙式倾角
      let P, D, Av, Bv; // P=基点，D=长度方向，Av/Bv=截面正交轴（半宽 1/16）
      if (t === TORCH) { P = [0.4375, 0, 0.4375]; D = [0, 1, 0]; Av = [1, 0, 0]; Bv = [0, 0, 1]; }
      else if (t === TORCH_PX) { P = [0.125, 0.0625, 0.5]; D = [sn, cs, 0]; Av = [0, 0, 1]; Bv = [cs, -sn, 0]; }
      else if (t === TORCH_NX) { P = [0.875, 0.0625, 0.5]; D = [-sn, cs, 0]; Av = [0, 0, 1]; Bv = [cs, sn, 0]; }
      else if (t === TORCH_PZ) { P = [0.5, 0.0625, 0.125]; D = [0, cs, sn]; Av = [1, 0, 0]; Bv = [0, -sn, cs]; }
      else { P = [0.5, 0.0625, 0.875]; D = [0, cs, -sn]; Av = [1, 0, 0]; Bv = [0, sn, cs]; }
      const len = 0.625, w2 = 0.0625;
      const corner = (bp, sA, sB) => [
        x + P[0] + D[0] * bp * len + Av[0] * sA * w2 + Bv[0] * sB * w2,
        y + P[1] + D[1] * bp * len + Av[1] * sA * w2 + Bv[1] * sB * w2,
        z + P[2] + D[2] * bp * len + Av[2] * sA * w2 + Bv[2] * sB * w2,
      ];
      const quadT = (c0, c1, c2, c3, u0, v0, u1, v1, sh) => {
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

    const waterTop = isWater && getB(wx, y + 1, wz) !== WATER;
    for (let f = 0; f < 6; f++) {
      const F = FACES[f];
      const nbid = getB(wx + F.n[0], y + F.n[1], wz + F.n[2]);
      if (isWater) { if (nbid !== AIR) continue; }
      else if (OPAQUE[nbid]) continue;
      else if (t === GLASS && nbid === GLASS) continue; // 玻璃相邻面剔除

      const P = isWater ? wpos : pos, S = isWater ? wshade : shade, SL = isWater ? wskyl : skyl, BL = isWater ? wblockl : blockl, U = isWater ? wuv : uv, I = isWater ? wind : ind;
      const [u0, v0, u1, v1] = tileUV(B.tiles[f]);
      const vi = P.length / 3;
      const ao = [1, 1, 1, 1], aol = [3, 3, 3, 3];
      const t1 = (F.axis + 1) % 3, t2 = (F.axis + 2) % 3;
      const bn = [wx + F.n[0], y + F.n[1], wz + F.n[2]];
      for (let k = 0; k < 4; k++) {
        const cc = F.c[k];
        let vy = y + cc[1];
        if (isWater && cc[1] === 1 && waterTop) vy = y + 0.875;
        P.push(x + cc[0], vy, z + cc[2]);
        let slv, blv;
        if (isWater) {
          const lv = getL(bn[0], bn[1], bn[2]);
          slv = LC_T[lv >> 4]; blv = LC_T[lv & 15];
        } else {
          const o1 = [bn[0], bn[1], bn[2]], o2 = o1.slice(), o3 = o1.slice();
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
        const sh = (t === GLOWSTONE) ? 1.0 : F.s * ao[k] * jit; // 荧石自发光
        S.push(sh); SL.push(slv); BL.push(blv);
        U.push(F.u[k][0] ? u1 : u0, F.u[k][1] ? v1 : v0);
      }
      if (aol[0] + aol[2] > aol[1] + aol[3]) I.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
      else I.push(vi + 1, vi + 2, vi + 3, vi + 1, vi + 3, vi);
    }
  }

  if (c.mesh) { scene.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; }
  if (c.wmesh) { scene.remove(c.wmesh); c.wmesh.geometry.dispose(); c.wmesh = null; }
  function makeMesh(p, sh_, sl_, bl_, u_, i_, mat, order) {
    if (!i_.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('shade', new THREE.Float32BufferAttribute(sh_, 1));
    g.setAttribute('skyl', new THREE.Float32BufferAttribute(sl_, 1));
    g.setAttribute('blockl', new THREE.Float32BufferAttribute(bl_, 1));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u_, 2));
    g.setIndex(i_);
    g.computeBoundingSphere(); // 包围球按实际顶点计算——固定球心在 H=512 世界会错误剔除地形（低头时地表消失）
    const m = new THREE.Mesh(g, mat);
    m.position.set(wx0, 0, wz0);
    m.matrixAutoUpdate = false; m.updateMatrix();
    m.renderOrder = order;
    scene.add(m);
    return m;
  }
  c.mesh = makeMesh(pos, shade, skyl, blockl, uv, ind, matOpaque, 0);
  c.wmesh = makeMesh(wpos, wshade, wskyl, wblockl, wuv, wind, matWaterDirect, 1);
  if (c.mesh) registerCullMesh(c.mesh, wx0 + 8, wz0 + 8);
  if (c.wmesh) registerCullMesh(c.wmesh, wx0 + 8, wz0 + 8);
}

/* ============================================================
   CHUNK STREAMING
============================================================ */
function refreshPending(pcx, pcz) {
  _setPending([]);
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  for (let dz = -RD; dz <= RD; dz++) for (let dx = -RD; dx <= RD; dx++) {
    if (dx * dx + dz * dz > (RD + 0.5) * (RD + 0.5)) continue;
    // 严格近处优先；只在距离完全相同时用朝向打破平局。
    // 方向权重不能跨距离环，否则会把生成中心推离玩家并在脚下/侧面留下空洞。
    const d2 = dx * dx + dz * dz, ahead = dx * fx + dz * fz;
    pending.push([pcx + dx, pcz + dz, d2, -ahead]);
  }
  pending.sort((a, b) => a[2] - b[2] || a[3] - b[3]);
  _setPendingIdx(0); // 玩家跨区块后队列重排，游标归零
}
// 奇观世界的大型建筑会让单区块网格的面数和 draw call 显著增加。
// 112 格内保持完整体素细节，更远处转为 8×8 区块合并网格；自然世界保持原有 192 格精细半径。
export const NEAR_R = FANTASY_WORLD ? 7 : 12;
const CORE_R = 4; // 玩家周围 9×9 区块必须优先连续，不能等待异步 worker 队列

/* Three.js 已按每个几何体的真实包围球执行视锥剔除。旧的方位角扇区逻辑
 * 只看 128/256 格大网格的中心点，会在转身时把仍横跨视野边缘的整块网格
 * 设为 invisible，造成弹出和频闪。保留调用接口，但不再覆盖 mesh.visible；
 * 这样可见性由真实相机视锥唯一决定，也省去每帧额外分桶与切换开销。 */
export function registerCullMesh(mesh, _wx, _wz) {
  // 仅作运行时审计标记；不参与可见性决策。
  mesh.userData.terrainManaged = true;
}
export function updateSectorCulling() { /* native frustum culling */ }

const FAR_GROUP = 8; // 远景组：8×8 区块（128×128 格）合并为 1 个 draw call
const farGroups = new Map(); // "gx,gz" → { mesh, wmesh, tier, dirty, gx, gz }
function farGroupHasMembers(g) {
  for (let lx = 0; lx < FAR_GROUP; lx++) for (let lz = 0; lz < FAR_GROUP; lz++) {
    const c = chunks.get(ckey(g.gx * FAR_GROUP + lx, g.gz * FAR_GROUP + lz));
    if (c && c.tops && c.lodFar) return true;
  }
  return false;
}
export function markFarDirty(cx, cz) {
  const k = (cx >> 3) + ',' + (cz >> 3);
  let g = farGroups.get(k);
  const c: any = chunks.get(ckey(cx, cz));
  // 纯近景区块无需创建远景组；从远景回到近景时已有组仍必须标脏，
  // 从近景跨到远景时 lodFar=true，会按需创建组。
  if (!g && !c?.lodFar) return;
  if (!g) { g = { mesh: null, wmesh: null, tier: -1, dirty: true, hasFar: false, gx: cx >> 3, gz: cz >> 3 }; farGroups.set(k, g); }
  g.dirty = true;
}
export function updateChunks(budgetMs, maxN) {
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  const pcKey = pcx + ',' + pcz;
  if (!pending || pcKey !== lastPC) { refreshPending(pcx, pcz); _setLastPC(pcKey); }
  const t0 = performance.now();
  let n = 0;
  flushDirtyMeshes(); // 帧末批量重建本帧编辑的区块（每区块恰好一次）
  // —— worker 结果泵：gen 完成的近景区块补光（worker 优先）+ 网格派发 ——
  const sReady = streamReady();
  if (sReady) {
    pumpGenDone(pcx, pcz, Math.min(6, maxN));
    pumpMeshQueue(maxN);
  }
  // 游标扫描：已完成的条目永久跳过（而非每帧从头重扫数万条目），预算中断处续扫
  for (let pi = pendingIdx; pi < pending.length; pi++) {
    if (n >= maxN || performance.now() - t0 > budgetMs) break;
    const [cx, cz, d2] = pending[pi];
    const wantFar = d2 > NEAR_R * NEAR_R;
    const core = Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) <= CORE_R;
    const c = chunks.get(ckey(cx, cz));
    if (c && c.lodFar === wantFar) {
      if (wantFar) { _setPendingIdx(pi + 1); continue; } // 远景：由合并组网格负责
      if (c.mesh !== null || c.wmesh !== null) { _setPendingIdx(pi + 1); continue; } // 近景已建
    }
    // 无数据区块：缓存命中直接构建，否则 worker 异步生成（主线程同步生成仅作回退——物理到达时 getChunk 兜底）
    if (!c && sReady && !core) {
      const key0 = ckey(cx, cz);
      if (inflightGenCount() < 16) {
        cacheGet(cx, cz).then((hit) => {
          if (chunks.has(key0) || !streamReady()) return;
          if (!hit) { if (inflightGenCount() < 16) requestGen(cx, cz); return; } // 未命中 → worker 生成
          const c2: any = { cx, cz, data: hit, light: null, mesh: null, wmesh: null,
            maxY: 0, tops: null, topType: null, bots: null, botType: null,
            lodFar: false, dataFreed: false, meshVer: 0, emitters: [] };
          const em = chunkEdits.get(key0);
          if (em) for (const [i2, t2] of em) c2.data[i2] = t2;
          computeTops(c2);
          chunks.set(key0, c2);
          const pcx2 = Math.floor(player.pos.x / 16), pcz2 = Math.floor(player.pos.z / 16);
          if (Math.max(Math.abs(cx - pcx2), Math.abs(cz - pcz2)) <= NEAR_R) stream.genDone.push(key0);
          markFarDirty(cx, cz);
        });
      }
      _setPendingIdx(pi + 1); n++; continue;
    }
    const cc = getChunk(cx, cz);
    if (wantFar) {
      // 进入远景：先标记并构建替代层；完整网格必须保留到远景组就绪，
      // 避免快速移动时出现“旧层已删、新层仍在预算队列”的空洞。
      cc.lodFar = true;
      if (Math.sqrt(d2) > NEAR_R + 2 && cc.data !== null) cc.data = null;
      markFarDirty(cx, cz);
    } else {
      if (!cc.light) relightRegion(cx, cz); // 光照先行（近景需要）
      if (core) {
        // 核心区直接建网格。每帧仍受 updateChunks 的时间/数量预算限制，
        // 但不再因 worker 补光、3×3 缓存或队列拥塞留下玩家眼前的空洞。
        if (!cc.mesh && !cc.wmesh) buildChunkMesh(cc);
      } else if (sReady) {
        // 网格派发 worker；邻域缺失时排队重试；派发后 180 帧仍未建网则同步兜底
        if (!requestMesh(cc, cc.meshVer || 0)) meshQueuePush(ckey(cx, cz));
        else if (cc.meshDispatched === undefined) cc.meshDispatched = frameNo;
        if ((!cc.mesh && !cc.wmesh) && cc.meshDispatched !== undefined && frameNo - cc.meshDispatched > 180) buildChunkMesh(cc);
      } else buildChunkMesh(cc);
      cc.lodFar = false;
      markFarDirty(cx, cz); // 该列从远景组中移除
      const ht = hzGroups.get((cx >> 4) + ',' + (cz >> 4));
      if (ht) ht.dirty = true; // 真实近景网格已建成：地平线瓦片才能剔除该列（防止交接空档）
    }
    _setPendingIdx(pi + 1);
    n++;
  }
  // 内存管理（每 8 帧批量执行一次，而非每帧全表扫描）：远于全精细半径 +2 的区块
  // 释放方块数据与光照数组（组网格/顶点高度/玩家编辑均保留；数据入 IndexedDB 缓存供重访）
  if ((frameNo & 7) === 0) {
    const nr2 = (NEAR_R + 2) * (NEAR_R + 2);
    for (const [cx, cz, d2] of pending) {
      if (d2 <= nr2) continue;
      const c = chunks.get(ckey(cx, cz));
      if (c && c.data !== null) { cachePut(cx, cz, c.data); c.data = null; }
      if (c && c.light) { c.light = null; c._lit = false; } // 光照数组较大：远景不保留，回到近景时由 relightRegion 重建
    }
  }
  // 远景组重建（预算内，按距离排序，优先近的；时间预算防止成组过境时单帧爆CPU）
  rebuildFarGroups(maxN, 3);
  rebuildHorizonTiles(); // 地平线层：超出区块流送范围的解析高度壳（不生成区块数据）
  if ((frameNo & 63) === 0) {
    for (const c of chunks.values()) {
      const d = Math.max(Math.abs(c.cx - pcx), Math.abs(c.cz - pcz));
      if (d > UNLOAD) {
        disposeMeshGeo(c.mesh); c.mesh = null;
        disposeMeshGeo(c.wmesh); c.wmesh = null;
        if (c.data !== null) c.data = null; // 数据一并释放（编辑已记录，可重建）
        if (c.light) { c.light = null; c._lit = false; }
      }
    }
    // 组网格超视距释放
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
}
// 远景组构建：高度图壳（顶面 + ≤16 格高差侧壁 + 水面），中距离全采样 / 远距离 4 格采样
function buildFarGroup(g) {
  const originX = g.gx * FAR_GROUP * 16, originZ = g.gz * FAR_GROUP * 16;
  const gcx = g.gx * FAR_GROUP + FAR_GROUP / 2, gcz = g.gz * FAR_GROUP + FAR_GROUP / 2;
  const gd = Math.hypot(gcx - player.pos.x / 16, gcz - player.pos.z / 16);
  const hasFarMember = !!g.hasFar;
  // 组中心已进入近景不代表整个 8×8 组都已由完整网格接管。
  // 只要仍有远景成员，就至少保留 tier 1 替代层。
  const tier = hasFarMember ? (gd > RD + 4 ? 2 : 1) : 0;
  const oldMesh = g.mesh;
  const oldWaterMesh = g.wmesh;
  g.dirty = false; g.tier = tier;
  if (tier === 0) {
    if (oldMesh) { scene.remove(oldMesh); oldMesh.geometry.dispose(); }
    if (oldWaterMesh) { scene.remove(oldWaterMesh); oldWaterMesh.geometry.dispose(); }
    g.mesh = g.wmesh = null;
    g.coveredChunks = new Set<string>();
    return; // 全近景：成员由全精细网格负责
  }
  const step = tier === 1 ? 2 : 4;
  const pos = [], shade = [], skyl = [], blockl = [], uv = [], ind = [];
  const wpos = [], wshade = [], wskyl = [], wblockl = [], wuv = [], wind = [];
  const nextCoveredChunks = new Set<string>();
  for (let lx = 0; lx < FAR_GROUP; lx++) for (let lz = 0; lz < FAR_GROUP; lz++) {
    const cx = g.gx * FAR_GROUP + lx, cz = g.gz * FAR_GROUP + lz;
    const c = chunks.get(ckey(cx, cz));
    if (!c || !c.tops || !c.lodFar) continue; // 近景成员由全精细网格负责
    nextCoveredChunks.add(ckey(cx, cz));
    for (let x = 0; x < 16; x += step) for (let z = 0; z < 16; z += step) {
      const ti = x + z * 16;
      const top = c.tops[ti]; if (top <= 0) continue;
      const t = c.topType[ti]; if (!t) continue;
      const B = BLOCKS[t];
      const bot = c.bots ? c.bots[ti] : 0; // 列底（悬浮巨构的厚度）
      const wx = cx * 16 + x, wz = cz * 16 + z;
      const lxg = wx - originX, lzg = wz - originZ;
      const jit = 0.94 + hash2(wx * 3, wz * 7, SEED) * 0.06;
      if (t === WATER) { // 水面
        const [u0, v0, u1, v1] = tileUV(8);
        const vi = wpos.length / 3;
        wpos.push(lxg, top + 0.875, lzg, lxg + step, top + 0.875, lzg, lxg + step, top + 0.875, lzg + step, lxg, top + 0.875, lzg + step);
        for (let k2 = 0; k2 < 4; k2++) { wshade.push(1); wskyl.push(1); wblockl.push(0); }
        wuv.push(u0, v0, u1, v0, u1, v1, u0, v1);
        wind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
        continue;
      }
      const [u0, v0, u1, v1] = tileUV(B.tiles[2]);
      const vi = pos.length / 3;
      pos.push(lxg, top + 1, lzg, lxg + step, top + 1, lzg, lxg + step, top + 1, lzg + step, lxg, top + 1, lzg + step);
      for (let k2 = 0; k2 < 4; k2++) { shade.push(jit); skyl.push(1); blockl.push(0); }
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
      // 高差侧壁（悬崖 / 悬浮巨构立面）：悬浮列从列底起画，不与地面相连（避免幻影墙）
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dx, dz] of dirs) {
        const nc = chunks.get(ckey((wx + dx) >> 4, (wz + dz) >> 4));
        const nTop = (nc && nc.tops) ? nc.tops[((wx + dx) & 15) + ((wz + dz) & 15) * 16] : -1;
        if (nTop < 0 || nTop >= top) continue;
        const yLo = Math.max(nTop + 1, bot);
        if (yLo >= top + 1) continue;
        const [su0, sv0, su1, sv1] = tileUV(B.tiles[0]);
        const vi2 = pos.length / 3;
        const yHi = top + 1;
        if (dx === 1) {
          pos.push(lxg + step, yLo, lzg, lxg + step, yLo, lzg + step, lxg + step, yHi, lzg + step, lxg + step, yHi, lzg);
        } else if (dx === -1) {
          pos.push(lxg, yLo, lzg + step, lxg, yLo, lzg, lxg, yHi, lzg, lxg, yHi, lzg + step);
        } else if (dz === 1) {
          pos.push(lxg + step, yLo, lzg + step, lxg, yLo, lzg + step, lxg, yHi, lzg + step, lxg + step, yHi, lzg + step);
        } else {
          pos.push(lxg, yLo, lzg, lxg + step, yLo, lzg, lxg + step, yHi, lzg, lxg, yHi, lzg);
        }
        for (let k2 = 0; k2 < 4; k2++) { shade.push(0.72 * jit); skyl.push(1); blockl.push(0); }
        uv.push(su0, sv0, su1, sv0, su1, sv1, su0, sv1);
        ind.push(vi2, vi2 + 1, vi2 + 2, vi2, vi2 + 2, vi2 + 3);
      }
      // 悬浮列底面（浮空大陆 / 天空之城的底盘，远景从下方看不再穿透）
      if (bot > 1) {
        const BB = BLOCKS[c.botType[ti]] || B;
        const [bu0, bv0, bu1, bv1] = tileUV(BB.tiles[3] !== undefined ? BB.tiles[3] : BB.tiles[2]);
        const vi3 = pos.length / 3;
        pos.push(lxg, bot, lzg, lxg, bot, lzg + step, lxg + step, bot, lzg + step, lxg + step, bot, lzg);
        for (let k2 = 0; k2 < 4; k2++) { shade.push(0.5 * jit); skyl.push(1); blockl.push(0); }
        uv.push(bu0, bv0, bu1, bv0, bu1, bv1, bu0, bv1);
        ind.push(vi3, vi3 + 1, vi3 + 2, vi3, vi3 + 2, vi3 + 3);
      }
    }
  }
  function mkFar(p, sh_, sl_, bl_, u_, i_, mat, order) {
    if (!i_.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('shade', new THREE.Float32BufferAttribute(sh_, 1));
    geo.setAttribute('skyl', new THREE.Float32BufferAttribute(sl_, 1));
    geo.setAttribute('blockl', new THREE.Float32BufferAttribute(bl_, 1));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(u_, 2));
    geo.setIndex(i_);
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat);
    m.position.set(originX, 0, originZ);
    m.matrixAutoUpdate = false; m.updateMatrix();
    m.renderOrder = order;
    scene.add(m);
    return m;
  }
  g.mesh = mkFar(pos, shade, skyl, blockl, uv, ind, matFarTerrain, 0);
  g.wmesh = mkFar(wpos, wshade, wskyl, wblockl, wuv, wind, matWaterFar, 1);
  g.coveredChunks = nextCoveredChunks;
  if (oldMesh) { scene.remove(oldMesh); oldMesh.geometry.dispose(); }
  if (oldWaterMesh) { scene.remove(oldWaterMesh); oldWaterMesh.geometry.dispose(); }
  if (g.mesh) registerCullMesh(g.mesh, originX + FAR_GROUP * 8, originZ + FAR_GROUP * 8);
  if (g.wmesh) registerCullMesh(g.wmesh, originX + FAR_GROUP * 8, originZ + FAR_GROUP * 8);
  // 远景替代层已经在场景中，至此才释放对应成员的完整网格。
  // 新层先加入、旧层后移除，使每一帧至少存在一份可见几何。
  if (g.mesh || g.wmesh) {
    for (let lx = 0; lx < FAR_GROUP; lx++) for (let lz = 0; lz < FAR_GROUP; lz++) {
      const c = chunks.get(ckey(g.gx * FAR_GROUP + lx, g.gz * FAR_GROUP + lz));
      if (!c || !c.lodFar) continue;
      disposeMeshGeo(c.mesh); c.mesh = null;
      disposeMeshGeo(c.wmesh); c.wmesh = null;
    }
  }
  // 远景组网格已建成：其覆盖的地平线瓦片才可剔除重复列（重建在预算内进行，避免交接空档）
  for (let hx = (g.gx * FAR_GROUP) >> 4, hxEnd = (g.gx * FAR_GROUP + FAR_GROUP - 1) >> 4; hx <= hxEnd; hx++)
    for (let hz = (g.gz * FAR_GROUP) >> 4, hzEnd = (g.gz * FAR_GROUP + FAR_GROUP - 1) >> 4; hz <= hzEnd; hz++) {
      const ht = hzGroups.get(hx + ',' + hz);
      if (ht) ht.dirty = true;
    }
}
function rebuildFarGroups(maxN, budgetMs) {
  const dirty = [];
  for (const [k, g] of farGroups) {
    const gcx = g.gx * FAR_GROUP + FAR_GROUP / 2, gcz = g.gz * FAR_GROUP + FAR_GROUP / 2;
    const d = Math.hypot(gcx - player.pos.x / 16, gcz - player.pos.z / 16);
    if (d > RD + 8) { // 组远超视距：释放
      if (g.mesh) { scene.remove(g.mesh); g.mesh.geometry.dispose(); g.mesh = null; }
      if (g.wmesh) { scene.remove(g.wmesh); g.wmesh.geometry.dispose(); g.wmesh = null; }
      farGroups.delete(k);
      continue;
    }
    // 采样档位随距离变化时标记重建
    // 成员归类只在 markFarDirty 触发时变化；非脏组复用缓存，避免每帧
    // 对每个 8×8 组执行 64 次 Map 查询。
    if (g.dirty) g.hasFar = farGroupHasMembers(g);
    const tier = g.hasFar ? (d > RD + 4 ? 2 : 1) : 0;
    if (g.tier !== -1 && g.tier !== tier) g.dirty = true;
    if (g.dirty) dirty.push([d, k, g]);
  }
  dirty.sort((a, b) => a[0] - b[0]);
  const t0 = performance.now();
  for (let i = 0; i < Math.min(maxN, dirty.length); i++) {
    if (i > 0 && performance.now() - t0 > budgetMs) break;
    buildFarGroup(dirty[i][2]);
  }
}

/* ============================================================
   地平线层（HORIZON LOD）
   覆盖 RD .. 1.5×RD 的远景：完全不生成区块数据，直接按步长采样
   heightAt / biomeAt（纯解析函数，结果与真实地形一致），再把各大
   巨构以简化剪影叠加（与真实生成器共用同一批 Center 定位函数，并
   同步跳过出生点 220 格保护区），因此 2-3km 外依然能看到山脉与
   建筑的全貌，而开销只有每瓦片几百次噪声求值。
============================================================ */
const HZ_CELL = 16; // 地平线瓦片：16×16 区块（256×256 格）合并为 1 个 draw call
const hzGroups = new Map(); // "hx,hz" → { mesh, wmesh, hx, hz }
/* —— RNG 重放：远景剪影与真实生成器（stampCrystalField / stampWonder）消耗同一随机序列，
   逐元素重放得到精确的位置/材质/高度/半径，因此地平线剪影与飞近后的真实巨构形状一致，
   不再出现"远看是柱子、飞近变成别的东西"。剪影按场址坐标记忆化（每个场址只算一次）。—— */
// 收分棱柱剪影高度：与生成器的 rr = max(1, r·(1-dy/h)) 半径公式互逆
function taperTop(t, y0, hgt, rad) {
  if (t <= 1.5) return y0 + hgt; // 芯柱全程保持半径 ≥1（生成器 max(1, …)）
  if (t > rad) return -1;
  return y0 + Math.max(2, hgt * (1 - t / rad));
}
// Center 函数每次调用返回新对象，剪影按场址坐标记忆化（Map 有上限，防止长航程积累）
const _silCache = new Map();
function silMemo(c: any, build: (c: any) => any) {
  const k = c.x + ',' + c.z;
  let v = _silCache.get(k);
  if (v === undefined) {
    if (_silCache.size > 96) _silCache.clear();
    v = build(c);
    _silCache.set(k, v);
  }
  return v;
}
// 水晶田：重放 24-40 根巨型棱柱水晶（黑曜石/钻石/石英/铁/石砖，高 80-200，半径 4-9 收分）
function crystalSil(c: any) {
  return silMemo(c, (c) => {
    const R = mulberry32(c.sd);
    const MATS = [OBSIDIAN, DIAMOND_BLOCK, QUARTZ, IRON_BLOCK, STONE_BRICKS];
    const N = 24 + ((R() * 16) | 0);
    const list = [];
    for (let k = 0; k < N; k++) {
      const ex = c.x + ((R() * 400) | 0) - 200, ez = c.z + ((R() * 400) | 0) - 200;
      const mat = MATS[(R() * MATS.length) | 0];
      const ph = 80 + ((R() * 120) | 0), rad = 4 + ((R() * 5) | 0);
      list.push({ x: ex, z: ez, mat, ph, rad, base: heightAt(ex, ez) });
    }
    return list;
  });
}
// 奇观：重放 floaty/元素序列 → 塔/穹顶/蛇形墙/巨碑/落地柱（浮环细环无法用高度图表达，只消耗随机数）
function wonderSil(c: any) {
  return silMemo(c, (c) => {
    const R = mulberry32(c.sd);
    const MATS = [QUARTZ, STONE_BRICKS, IRON_BLOCK, SANDSTONE, OBSIDIAN, DIAMOND_BLOCK, GOLD_BLOCK, ICE];
    const P = MATS[(R() * MATS.length) | 0], S2 = MATS[(R() * MATS.length) | 0];
    const floaty = R() < 0.55;
    const baseY = floaty ? Math.min(H - 60, 280 + ((R() * 170) | 0)) : c.h + 1;
    const els: any[] = [];
    if (floaty) for (const [dx, dz] of [[-34, 0], [34, 0], [0, -34], [0, 34]]) els.push({ t: 'col', x: c.x + dx, z: c.z + dz, mat: P }); // 落地巨柱
    const elCount = 3 + ((R() * 3) | 0);
    for (let e = 0; e < elCount; e++) {
      const ex = c.x + ((R() * 220) | 0) - 110, ez = c.z + ((R() * 220) | 0) - 110;
      const kind = (R() * 5) | 0;
      const hh = 60 + ((R() * 240) | 0);
      if (kind === 0) els.push({ t: 'tower', x: ex, z: ez, y0: baseY, hh, r2: 8 + ((R() * 12) | 0), mat: P });
      else if (kind === 1) { R(); R(); }
      else if (kind === 2) els.push({ t: 'dome', x: ex, z: ez, y0: baseY + 2, r2: 20 + ((R() * 24) | 0), mat: P });
      else if (kind === 3) els.push({ t: 'wall', x: ex, z: ez, len: 80 + ((R() * 80) | 0), mat: S2 });
      else for (let k = 0; k < 9; k++) {
        const px = ex + ((k % 3) - 1) * 7 + ((R() * 3) | 0) - 1;
        const pz = ez + (((k / 3) | 0) - 1) * 7 + ((R() * 3) | 0) - 1;
        els.push({ t: 'mono', x: px, z: pz, hh: 10 + ((R() * 14) | 0), mat: S2 });
      }
    }
    els.push({ t: 'tower', x: c.x, z: c.z, y0: baseY, hh: Math.min(H - 14 - baseY, 180 + ((R() * 220) | 0)), r2: 12 + ((R() * 12) | 0), mat: P });
    return { floaty, baseY, els, P };
  });
}
function wonderStamp(c, wx, wz) {
  const sil = wonderSil(c);
  if (sil.floaty) return null; // 悬浮奇观由 HZ_FLOAT 盒体负责（高度图无法表达悬空）
  let best = -1, mat = 0;
  for (const el of sil.els) {
    const dx = wx - el.x, dz = wz - el.z, d2 = dx * dx + dz * dz;
    let top = -1;
    if (el.t === 'tower') top = taperTop(Math.sqrt(d2), el.y0, el.hh, el.r2);
    else if (el.t === 'dome') { if (d2 <= el.r2 * el.r2) top = el.y0 + Math.sqrt(el.r2 * el.r2 - d2); }
    else if (el.t === 'mono') { if (wx >= el.x && wx <= el.x + 1 && wz >= el.z && wz <= el.z + 1) top = sil.baseY + el.hh; }
    else if (el.t === 'col') { if (wx === el.x && wz === el.z) top = sil.baseY; }
    else if (el.t === 'wall') {
      const tt = wx - (el.x - (el.len >> 1));
      if (tt >= 0 && tt < el.len && Math.abs(wz - (el.z + Math.round(Math.sin(tt * 0.35) * 6))) <= 1)
        top = sil.baseY + 5 + (((Math.sin(tt * 0.5) + 1) * 3) | 0) + 1;
    }
    if (top > best) { best = top; mat = el.mat; }
  }
  return best > 0 ? [best, mat] : null;
}
// 地面巨构剪影：g = 区域网格尺寸（与 worldgen 一致），stamp 返回 [顶部y, 材质] 或 null
const HZ_STRUCTS = [
  { g: 160, fn: villageCenter, stamp: (c, wx, wz) => Math.hypot(wx - c.x, wz - c.z) < 26 ? [c.h + 9, PLANKS] : null },
  { g: 96, fn: ruinCenter, stamp: (c, wx, wz) => Math.hypot(wx - c.x, wz - c.z) < 12 ? [c.h + 7, COBBLE] : null },
  { g: 144, fn: pyramidCenter, stamp: (c, wx, wz) => { const d = Math.hypot(wx - c.x, wz - c.z); return d < 29 ? [c.h + 30 * (1 - d / 29) + 2, SANDSTONE] : null; } },
  { g: 96, fn: circleCenter, stamp: (c, wx, wz) => Math.hypot(wx - c.x, wz - c.z) < 17 ? [c.h + 10, STONE_BRICKS] : null },
  { g: 128, fn: wizardCenter, stamp: (c, wx, wz) => Math.hypot(wx - c.x, wz - c.z) < 7 ? [c.h + 50, COBBLE] : null },
  { g: 320, fn: citadelCenter, stamp: (c, wx, wz) => {
      const dx = Math.abs(wx - c.x), dz = Math.abs(wz - c.z), md = Math.max(dx, dz);
      let top = -1, mat = STONE_BRICKS;
      if (md <= 10) { top = c.h + 342; mat = QUARTZ; }                       // 王座塔（真实 300 格塔身 + 41 层基座）
      else if (md >= 25 && md <= 26.5) { top = c.h + 41; mat = QUARTZ; }     // 石英宫殿环廊
      else if (md >= 86 && md <= 96) top = c.h + 19;                          // 城墙环
      for (const [tx, tz] of [[-96, -96], [96, -96], [-96, 96], [96, 96], [-96, 78], [96, 78]]) {
        if (Math.abs(wx - c.x - tx) <= 6 && Math.abs(wz - c.z - tz) <= 6 && c.h + 70 > top) { top = c.h + 70; mat = STONE_BRICKS; } // 角塔
      }
      return top > 0 ? [top, mat] : null;
    } },
  { g: 320, fn: colossusCenter, stamp: (c, wx, wz) => {
      const dx = wx - c.x, dz = wz - c.z;
      let top = -1, mat = STONE_BRICKS;
      const box = (x0, z0, x1, z1, y1, m) => { if (dx >= x0 && dx <= x1 && dz >= z0 && dz <= z1 && y1 > top) { top = y1; mat = m; } };
      box(-13, -4, -6, 3, 68, STONE_BRICKS);   // 左腿（真实尺寸）
      box(5, -4, 12, 3, 68, STONE_BRICKS);     // 右腿
      box(-12, -6, 11, 5, 116, STONE_BRICKS);  // 躯干
      box(-20, -4, -14, 3, 122, STONE_BRICKS); // 左臂
      box(13, -4, 19, 3, 122, STONE_BRICKS);   // 右臂
      box(-8, -6, 7, 5, 139, STONE_BRICKS);    // 头
      box(-10, -7, 9, 6, 147, QUARTZ);         // 头冠
      return top > 0 ? [c.h + top, mat] : null;
    } },
  { g: 288, fn: zigguratCenter, stamp: (c, wx, wz) => {
      const d = Math.hypot(wx - c.x, wz - c.z);
      if (d >= 200) return null;
      let top = c.h + Math.min(8, (((200 - d) / 22) | 0) + 1) * 12; // 8 层阶梯（每层 12，真实收分 22/层）
      if (d < 12) top = Math.max(top, c.h + 96 + 15);               // 顶端神殿
      return [top, SANDSTONE];
    } },
  { g: 512, fn: crystalCenter, stamp: (c, wx, wz) => {
      let best = -1, mat = 0;
      for (const cr of crystalSil(c)) {
        const dx = wx - cr.x, dz = wz - cr.z, t2 = dx * dx + dz * dz;
        if (t2 > cr.rad * cr.rad) continue;
        const top = taperTop(Math.sqrt(t2), cr.base, cr.ph, cr.rad);
        if (top > best) { best = top; mat = cr.mat; }
      }
      return best > 0 ? [best, mat] : null;
    } },
  { g: 192, fn: wonderCenter, stamp: wonderStamp }, // 地面奇观（悬浮奇观见 HZ_FLOAT）
];
// 悬浮巨构：按地平线采样单元重放真实轮廓。每个单元独立让位给真实网格，
// 避免以结构中心区块为开关造成整座巨构同时消失，也禁止巨大包围盒冒充圆形结构。
const HZ_FLOAT = [
  { g: 160, ext: 48, fn: skyCenter, sample: (c, wx, wz, step) => {
      const dx = wx - c.x, dz = wz - c.z;
      if (Math.abs(dx) > 32 + step / 2 || Math.abs(dz) > 32 + step / 2
        || Math.abs(dx) + Math.abs(dz) > 52 + step * 0.72) return [];
      const segs: any[] = [[c.iy - 1, c.iy + 0.5, QUARTZ, QUARTZ]];
      if (Math.abs(dx) <= step / 2 + 1 && Math.abs(dz) <= step / 2 + 1)
        segs.push([c.gy, c.iy, QUARTZ, QUARTZ]);
      return segs;
    } },
  { g: 448, ext: 400, fn: continentCenter, sample: (c, wx, wz, step) => {
      const dx = wx - c.x, dz = wz - c.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > (c.R + step * 0.55) * (c.R + step * 0.55)) return [];
      const edge = Math.min(1, d2 / (c.R * c.R));
      const depth = 4 + ((hash2(Math.round(wx), Math.round(wz), SEED ^ 0xc0a1) * 6) | 0) + edge * 34;
      return [[c.topY - depth, c.topY + 0.5, GRASS, STONE]];
    } },
  { g: 400, ext: 142, fn: ringCenter, sample: (c, wx, wz, step) => {
      const dx = wx - c.x, dz = wz - c.z;
      const half = step * 0.72;
      const d = Math.hypot(dx, dz);
      const segs: any[] = [];
      if (d + half >= 102 && d - half <= 110) segs.push([c.y - 0.5, c.y + 0.5, QUARTZ, QUARTZ]);
      const cardinal = (Math.abs(Math.abs(dx) - 102) <= half && Math.abs(dz) <= half)
        || (Math.abs(Math.abs(dz) - 102) <= half && Math.abs(dx) <= half);
      if (cardinal) segs.push([heightAt(Math.round(wx), Math.round(wz)), c.y, QUARTZ, QUARTZ]);
      return segs;
    } },
  { g: 192, ext: 184, fn: wonderCenter, sample: (c, wx, wz, step) => { // 悬浮奇观：圆盘、倒锥、主塔和支柱
      const sil = wonderSil(c);
      if (!sil.floaty) return [];
      const out: any[] = [];
      const dc = Math.hypot(wx - c.x, wz - c.z);
      if (dc <= 48 + step * 0.55) {
        const depth = Math.max(1, Math.min(14, Math.floor((48 - Math.min(48, dc)) / 3.4) + 1));
        out.push([sil.baseY - depth, sil.baseY + 0.5, sil.P, sil.P]);
      }
      for (const el of sil.els) {
        if (el.t === 'tower') {
          const d = Math.hypot(wx - el.x, wz - el.z);
          if (d <= el.r2 + step * 0.55) out.push([el.y0, taperTop(Math.max(0, d - step * 0.4), el.y0, el.hh, el.r2), el.mat, el.mat]);
        } else if (el.t === 'col') {
          if (Math.abs(wx - el.x) <= step * 0.55 && Math.abs(wz - el.z) <= step * 0.55)
            out.push([heightAt(el.x, el.z), sil.baseY, el.mat, el.mat]);
        }
      }
      return out;
    } },
];
function hzBox(x0, y0, z0, x1, y1, z1, topTile, sideTile, buf) {
  const { pos, shade, skyl, blockl, uv, ind } = buf;
  const quads = [
    [x0, y1, z0, x1, y1, z0, x1, y1, z1, x0, y1, z1, 1.0],   // 顶
    [x1, y0, z0, x1, y0, z1, x1, y1, z1, x1, y1, z0, 0.6],
    [x0, y0, z1, x0, y0, z0, x0, y1, z0, x0, y1, z1, 0.6],
    [x1, y0, z1, x0, y0, z1, x0, y1, z1, x1, y1, z1, 0.8],
    [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, 0.8],
    [x0, y0, z1, x1, y0, z1, x1, y0, z0, x0, y0, z0, 0.5],   // 底
  ];
  for (const q of quads) {
    const [u0, v0, u1, v1] = tileUV(q[12] === 1.0 ? topTile : sideTile);
    const vi = pos.length / 3;
    for (let k = 0; k < 4; k++) { pos.push(q[k * 3], q[k * 3 + 1], q[k * 3 + 2]); shade.push(q[12] * (0.94 + hash2(q[0] | 0, q[2] | 0, SEED) * 0.06)); skyl.push(1); blockl.push(0); }
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
  }
}

function chunkHasRenderedCoverage(cx: number, cz: number) {
  const cc: any = chunks.get(ckey(cx, cz));
  if (!cc || !cc.tops) return false;
  if (!cc.lodFar) return !!(cc.mesh || cc.wmesh);
  const g: any = farGroups.get((cx >> 3) + ',' + (cz >> 3));
  // dirty 只表示下一版待建；原子交换期间旧网格仍在场景内，仍算有效覆盖。
  return !!(g && (g.mesh || g.wmesh) && g.coveredChunks?.has(ckey(cx, cz)));
}
function buildHorizonTile(t) {
  // 自适应步长：中距离带（最显眼、真实网格尚未流送到）用 8 格细采样，更远用 16 格
  const gd = Math.hypot(t.hx * HZ_CELL + HZ_CELL / 2 - player.pos.x / 16, t.hz * HZ_CELL + HZ_CELL / 2 - player.pos.z / 16);
  const step = (gd > NEAR_R + 4 && gd < RD + 4) ? 8 : 16;
  const N = 256 / step;
  const originX = t.hx * HZ_CELL * 16, originZ = t.hz * HZ_CELL * 16;
  const NP = N + 1;
  const gh = new Float64Array(NP * NP);   // 最终高度（含剪影）
  const base = new Float64Array(NP * NP); // 纯地形高度
  const gt = new Uint8Array(NP * NP);     // 表面材质
  for (let iz = 0; iz < NP; iz++) for (let ix = 0; ix < NP; ix++) {
    const wx = originX + ix * step, wz = originZ + iz * step;
    const h = heightAt(wx, wz);
    const i = ix + iz * NP;
    base[i] = h; gh[i] = h;
    if (h < SEA + 1) gt[i] = SAND;
    else if (h >= 140) gt[i] = SNOW;
    else if (h >= 96) gt[i] = STONE;
    else {
      const b = biomeAt(wx, wz);
      gt[i] = b === 'snow' ? SNOW : b === 'swamp' ? GRASS_SWAMP : b === 'jungle' ? GRASS_JUNGLE : GRASS;
    }
  }
  // 巨构剪影（地面型）：与真实生成器同源定位，同步 220 格出生点保护区
  for (const st of HZ_STRUCTS) {
    const r0x = Math.floor((originX - 420) / st.g), r1x = Math.floor((originX + 256 + 420) / st.g);
    const r0z = Math.floor((originZ - 420) / st.g), r1z = Math.floor((originZ + 256 + 420) / st.g);
    for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
      const c = st.fn(rx, rz);
      if (!c || Math.hypot(c.x - SPAWN.x, c.z - SPAWN.z) <= 220) continue;
      for (let iz = 0; iz < NP; iz++) for (let ix = 0; ix < NP; ix++) {
        const r = st.stamp(c, originX + ix * step, originZ + iz * step);
        if (!r) continue;
        const i = ix + iz * NP;
        if (r[0] > gh[i]) { gh[i] = r[0]; gt[i] = r[1]; }
      }
    }
  }
  // 覆盖图：该采样列是否已由真实网格（近景网格 / 已建成的远景组）渲染。
  // 仅当真实网格确实存在时才让位，杜绝"数据已生成、网格未建"的交接空档（中间空白带）。
  const cov = new Uint8Array(NP * NP);
  for (let iz = 0; iz < NP; iz++) for (let ix = 0; ix < NP; ix++) {
    const ccx = t.hx * HZ_CELL + ((ix * step) >> 4), ccz = t.hz * HZ_CELL + ((iz * step) >> 4);
    if (chunkHasRenderedCoverage(ccx, ccz)) cov[ix + iz * NP] = 1;
  }
  const pos = [], shade = [], skyl = [], blockl = [], uv = [], ind = [];
  const wpos = [], wshade = [], wskyl = [], wblockl = [], wuv = [], wind = [];
  const buf = { pos, shade, skyl, blockl, uv, ind };
  const proxyChunks = new Set<string>();
  for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) {
    const i = ix + iz * NP;
    const top = gh[i], t2 = gt[i];
    const wx = originX + ix * step, wz = originZ + iz * step;
    const lxg = wx - originX, lzg = wz - originZ;
    if (!cov[i]) {
      // 水面（未被剪影抬升的纯地形水域）：比真实水面低 0.375，真实网格覆盖后不闪面
      if (top < SEA && top === base[i] && gh[i + 1] < SEA && gh[i + NP] < SEA && gh[i + NP + 1] < SEA) {
        const [u0, v0, u1, v1] = tileUV(8);
        const vi = wpos.length / 3;
        wpos.push(lxg, SEA + 0.5, lzg, lxg + step, SEA + 0.5, lzg, lxg + step, SEA + 0.5, lzg + step, lxg, SEA + 0.5, lzg + step);
        for (let k = 0; k < 4; k++) { wshade.push(1); wskyl.push(1); wblockl.push(0); }
        wuv.push(u0, v0, u1, v0, u1, v1, u0, v1);
        wind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
        continue;
      }
      const B = BLOCKS[t2] || BLOCKS[GRASS];
      const jit = 0.94 + hash2(wx * 3, wz * 7, SEED) * 0.06;
      const [u0, v0, u1, v1] = tileUV(B.tiles[2]);
      const vi = pos.length / 3;
      pos.push(lxg, top + 0.5, lzg, lxg + step, top + 0.5, lzg, lxg + step, top + 0.5, lzg + step, lxg, top + 0.5, lzg + step);
      for (let k = 0; k < 4; k++) { shade.push(jit); skyl.push(1); blockl.push(0); }
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
    }
    // 侧壁：纯解析采样两侧高度一致，可跨全高差（山崖 / 巨构立面完整呈现）。
    // 只要本列或邻列任一侧仍由地平线层渲染就画墙——真实网格接管一侧时接缝依然闭合。
    for (const [dx, dz] of [[1, 0], [0, 1]]) {
      const ni = (ix + dx) + (iz + dz) * NP;
      const nTop = gh[ni];
      if (nTop >= top) continue;
      if (cov[i] && cov[ni]) continue; // 两列都是真实网格：边界由真实网格负责
      const B = BLOCKS[t2] || BLOCKS[GRASS];
      const jit = 0.94 + hash2(wx * 3, wz * 7, SEED) * 0.06;
      const [su0, sv0, su1, sv1] = tileUV(B.tiles[0]);
      const vi2 = pos.length / 3;
      const yLo = nTop + 0.5, yHi = top + 0.5;
      if (dx === 1) {
        pos.push(lxg + step, yLo, lzg, lxg + step, yLo, lzg + step, lxg + step, yHi, lzg + step, lxg + step, yHi, lzg);
      } else {
        pos.push(lxg + step, yLo, lzg + step, lxg, yLo, lzg + step, lxg, yHi, lzg + step, lxg + step, yHi, lzg + step);
      }
      for (let k = 0; k < 4; k++) { shade.push(0.72 * jit); skyl.push(1); blockl.push(0); }
      uv.push(su0, sv0, su1, sv0, su1, sv1, su0, sv1);
      ind.push(vi2, vi2 + 1, vi2 + 2, vi2, vi2 + 2, vi2 + 3);
    }
  }
  // 悬浮巨构远景壳：逐采样单元裁切。一个真实区块就绪时只接管自己的 16×16 区域，
  // 不再以中心区块为开关，也不会让不可碰撞的远景壳覆盖玩家附近的真实网格。
  for (const ft of HZ_FLOAT) {
    const r0x = Math.floor((originX - ft.ext) / ft.g), r1x = Math.floor((originX + 256 + ft.ext) / ft.g);
    const r0z = Math.floor((originZ - ft.ext) / ft.g), r1z = Math.floor((originZ + 256 + ft.ext) / ft.g);
    for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
      const c = ft.fn(rx, rz);
      if (!c || Math.hypot(c.x - SPAWN.x, c.z - SPAWN.z) <= 220) continue;
      for (let z = originZ; z < originZ + 256; z += step) for (let x = originX; x < originX + 256; x += step) {
        const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
        const ccx = x >> 4, ccz = z >> 4;
        // CORE_R 内的区块由同步优先队列保证真实网格完整；这里绝不允许无碰撞替身进入。
        if (Math.max(Math.abs(ccx - pcx), Math.abs(ccz - pcz)) <= CORE_R || chunkHasRenderedCoverage(ccx, ccz)) continue;
        const segs = ft.sample(c, x + step / 2, z + step / 2, step);
        for (const s of segs) {
          if (s[1] <= s[0]) continue;
          proxyChunks.add((x >> 4) + ',' + (z >> 4));
          hzBox(x - originX, s[0], z - originZ, x + step - originX, s[1], z + step - originZ, s[2], s[3], buf);
        }
      }
    }
  }
  function mkHz(p, sh_, sl_, bl_, u_, i_, mat, order) {
    if (!i_.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('shade', new THREE.Float32BufferAttribute(sh_, 1));
    geo.setAttribute('skyl', new THREE.Float32BufferAttribute(sl_, 1));
    geo.setAttribute('blockl', new THREE.Float32BufferAttribute(bl_, 1));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(u_, 2));
    geo.setIndex(i_);
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat);
    m.position.set(originX, 0, originZ);
    m.matrixAutoUpdate = false; m.updateMatrix();
    m.renderOrder = order;
    scene.add(m);
    return m;
  }
  const oldMesh = t.mesh, oldWater = t.wmesh;
  t.mesh = mkHz(pos, shade, skyl, blockl, uv, ind, matHorizon, 0);
  t.wmesh = mkHz(wpos, wshade, wskyl, wblockl, wuv, wind, matWaterDirect, 1);
  t.proxyChunks = proxyChunks;
  t.focusCx = Math.floor(player.pos.x / 16);
  t.focusCz = Math.floor(player.pos.z / 16);
  if (oldMesh) { scene.remove(oldMesh); oldMesh.geometry.dispose(); }
  if (oldWater) { scene.remove(oldWater); oldWater.geometry.dispose(); }
  if (t.mesh) registerCullMesh(t.mesh, originX + 128, originZ + 128);
  if (t.wmesh) registerCullMesh(t.wmesh, originX + 128, originZ + 128);
}
function rebuildHorizonTiles() {
  const hr = RD * 2.25; // 地平线覆盖 2.25×RD（解析层无区块生成成本，铺满整个远景）
  const pcx = player.pos.x / 16, pcz = player.pos.z / 16;
  const hx0 = Math.floor((pcx - hr) / HZ_CELL), hx1 = Math.floor((pcx + hr) / HZ_CELL);
  const hz0 = Math.floor((pcz - hr) / HZ_CELL), hz1 = Math.floor((pcz + hr) / HZ_CELL);
  const want = new Set();
  const todo = []; // [距离, hx, hz, 已建瓦片或 null]
  for (let hz = hz0; hz <= hz1; hz++) for (let hx = hx0; hx <= hx1; hx++) {
    const d = Math.hypot(hx * HZ_CELL + HZ_CELL / 2 - pcx, hz * HZ_CELL + HZ_CELL / 2 - pcz);
    if (d > hr + HZ_CELL / 2) continue;
    want.add(hx + ',' + hz);
    const ex = hzGroups.get(hx + ',' + hz);
    // 玩家跨区块移动后，核心范围内的旧替身遮罩必须重算；只标记与 9×9 核心相交的瓦片。
    if (ex && (ex.focusCx !== Math.floor(pcx) || ex.focusCz !== Math.floor(pcz))) {
      const minCx = hx * HZ_CELL, minCz = hz * HZ_CELL;
      const maxCx = minCx + HZ_CELL - 1, maxCz = minCz + HZ_CELL - 1;
      if (maxCx >= Math.floor(pcx) - CORE_R && minCx <= Math.floor(pcx) + CORE_R
        && maxCz >= Math.floor(pcz) - CORE_R && minCz <= Math.floor(pcz) + CORE_R) ex.dirty = true;
    }
    if (!ex || ex.dirty) todo.push([d, hx, hz, ex || null]);
  }
  for (const [k, t] of hzGroups) { // 移出范围的瓦片释放
    if (want.has(k)) continue;
    if (t.mesh) { scene.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh = null; }
    if (t.wmesh) { scene.remove(t.wmesh); t.wmesh.geometry.dispose(); t.wmesh = null; }
    hzGroups.delete(k);
  }
  if (!todo.length) return;
  todo.sort((a, b) => a[0] - b[0]); // 纯距离优先：玩家身边的脏瓦片必须立即重建（新瓦片在远处，晚几帧无碍）
  const t0 = performance.now();
  let nNew = 0, nDirty = 0;
  for (const [, hx, hz, ex] of todo) { // 新瓦片 ≤4/帧；脏瓦片（剔除已覆盖列）≤3/帧；总预算封顶
    if (ex ? nDirty >= 3 : nNew >= 4) continue;
    if (performance.now() - t0 > 7) break;
    const t = ex || { hx, hz, mesh: null, wmesh: null };
    buildHorizonTile(t);
    t.dirty = false;
    hzGroups.set(hx + ',' + hz, t);
    if (ex) nDirty++; else nNew++;
  }
}

// 真实浏览器连续帧审计使用：验证近景 → 远景交接期间至少一层已就绪。
export function terrainCoverageState(cx: number, cz: number) {
  const c: any = chunks.get(ckey(cx, cz));
  const g: any = farGroups.get((cx >> 3) + ',' + (cz >> 3));
  const h: any = hzGroups.get((cx >> 4) + ',' + (cz >> 4));
  return {
    loaded: !!c,
    lodFar: !!c?.lodFar,
    local: !!(c?.mesh || c?.wmesh),
    // dirty 表示下一版待重建；原子交换会让当前版继续留在场景中，因此仍是有效覆盖。
    far: !!(g && (g.mesh || g.wmesh) && g.coveredChunks?.has(ckey(cx, cz))),
    horizon: !!(h && (h.mesh || h.wmesh)),
  };
}

// 审计远景替身是否泄漏到玩家的真实交互范围，或与已接管的真实网格重叠。
export function horizonProxyState(radius = CORE_R) {
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  let total = 0, near = 0, overlaps = 0, overlapsNear = 0;
  const seen = new Set<string>();
  for (const h of hzGroups.values()) for (const key of h.proxyChunks || []) {
    if (seen.has(key)) continue;
    seen.add(key); total++;
    const [cx, cz] = key.split(',').map(Number);
    const isNear = Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) <= radius;
    if (isNear) near++;
    if (chunkHasRenderedCoverage(cx, cz)) { overlaps++; if (isNear) overlapsNear++; }
  }
  return { total, near, overlaps, overlapsNear };
}
