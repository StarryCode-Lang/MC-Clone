/* 我的世界 — 网页版
 * 地形网格池（区块 / 远景 LOD / 地平线共用）。
 *
 * 为什么需要它：three 的 WebGPURenderer 会按 (对象, 材质, renderContext, lightsNode)
 * 缓存一条 RenderObject 并挂在 LightsNode 上；`scene.remove()` 只是从场景图摘下对象，
 * 并不会清掉这条缓存。于是「卸载区块 → 丢弃 Mesh → 下次重建再 new 一个」的循环会让
 * RenderObject、BufferGeometry 与全部顶点 ArrayBuffer 一直挂在渲染器上：
 * 2026-10-23 的堆快照对比里，8 分钟多出 2427 个 Mesh / 20090 个 ArrayBuffer（+172MB），
 * 而同期区块数与几何数基本不变。
 *
 * 做法：卸载时只把几何还给缓冲池（或 dispose），Mesh 对象本身回收进池；
 * 重建时优先从池里取，缓存命中同一个对象，RenderObject 不再新增。
 */
import * as THREE from 'three';
import { scene } from './render';

const EMPTY_GEO = new THREE.BufferGeometry(); // 回收后挂在池 Mesh 上的空几何（不可见，不会渲染）
const pool: THREE.Mesh[] = [];
/* 池上限按「一次传送/跨区块批量卸载」的峰值给足：长测每 10 秒换一个远点，
 * 一次会同时卸载几百个区块（每个区块最多 2 个网格）。池子小于峰值时，
 * 卸载高峰中多出来的 Mesh 仍会被丢弃 → 又回到 RenderObject 累积。
 * 池内 Mesh 只持有空几何，单个开销约 1KB，2048 个约 2MB。 */
const POOL_MAX = 2048;
let reuses = 0, creates = 0;

/** 取一个地形网格。调用方负责设置 position/矩阵。
 *  addToScene=false：只作为数据载体（区块网格不进场景 —— 近景改由「组网格」
 *  一次性绘制 16 个区块，避免每区块一次 draw call 的后端提交开销）。 */
export function acquireTerrainMesh(geo: THREE.BufferGeometry, mat: THREE.Material, order: number, addToScene = true): THREE.Mesh {
  const pooled = pool.pop();
  const m = pooled ?? new THREE.Mesh(EMPTY_GEO);
  if (pooled) reuses++; else creates++;
  m.geometry = geo;
  m.material = mat;
  m.renderOrder = order;
  m.visible = true;
  m.position.set(0, 0, 0);
  m.rotation.set(0, 0, 0);
  m.scale.set(1, 1, 1);
  // 池化网格此前可能 matrixAutoUpdate=false：重置变换后主动刷一次矩阵，
  // 防止个别调用方漏调 updateMatrix 时沿用上一任对象的旧世界矩阵。
  m.updateMatrix();
  if (addToScene) scene.add(m); else scene.remove(m);
  return m;
}

/** 回收一个地形网格：先释放几何（可注入缓冲池归还），再把 Mesh 放回池。 */
export function recycleTerrainMesh(m: THREE.Mesh | null | undefined, releaseGeo?: (g: THREE.BufferGeometry) => void) {
  if (!m) return;
  const geo = m.geometry as THREE.BufferGeometry;
  if (geo && geo !== EMPTY_GEO) {
    if (releaseGeo) releaseGeo(geo);
    else geo.dispose();
  }
  m.geometry = EMPTY_GEO;
  m.visible = false;
  scene.remove(m);
  if (pool.length < POOL_MAX) pool.push(m);
}

/** 网格池状态（测试钩子）：池内数量、复用次数、新建次数 */
export function terrainMeshPoolStats() {
  return { pooled: pool.length, reuses, creates };
}
