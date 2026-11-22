/* 我的世界 — 网页版
 * 红石 IV（D466）铁轨运行时：扩展方块（>255）的专用池化渲染 + 形状重排 + 探测铁轨矿车检测。
 * 轨道不进区块网格/光照/wasm（Chunk.ext 旁表；u8 数据区为 AIR）——同画/箱盖的独立小网格模式。
 * 纯规则（形状推导 / 重排 / 矿车出口方向）在 rail_rules.ts（契约可测）。
 * 对账式渲染：每 0.5s 遍历已加载区块的 ext 表（稀疏，仅玩家轨道）同步 Mesh 池。
 */
import * as THREE from 'three';
import {
  AIR, RAIL_X, RAIL_Z, RAIL_NX, RAIL_NW, RAIL_SX, RAIL_SW, AMETHYST_BLOCK, CHERRY_LOG, CHERRY_LEAVES, isAmethystBlock, isCherryLog, isCherryLeaves,
  PRAIL_X_OFF, PRAIL_X_ON, PRAIL_Z_OFF, PRAIL_Z_ON,
  DRAIL_X_OFF, DRAIL_X_ON, DRAIL_Z_OFF, DRAIL_Z_ON,
  ARAIL_X_OFF, ARAIL_X_ON, ARAIL_Z_OFF, ARAIL_Z_ON,
  isRailFamily, isDrail, drailOn, isArail, arailOn,
} from './blocks';
import { chunks, ckey, getBlock, setBlock } from './world';
import { extCellsArray } from './ext_registry'; // 第0波：登记制对账（此前 0.5s 全扫 chunks.values()）
import { scene } from './render';
import { railLinksAt, railRetarget } from './rail_rules';
import { atlasTex, tileAvg } from './atlas';
import { tileUV } from './tileuv';
import { markSaveDirty } from './savedata';
import { mobs } from './entities';
import { railExitDir } from './rail_rules';

export const railStats = { cells: 0, reshapes: 0, detectorTicks: 0 };
globalThis.__mcRails = railStats;

/* —— 放置/破坏后的形状重排（自身 + 四邻；setBlock 早退防级联死循环）—— */
export function notifyRails(x: number, y: number, z: number, oldT: number, t: number): void {
  if (!isRailFamily(oldT) && !isRailFamily(t)) return;
  // 自身格被替换/破坏：立即从渲染登记注销（不等登记表轮转窗口，避免残留网格）
  if (isRailFamily(oldT) && !isRailFamily(t)) dropRailCell(x, y, z);
  for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const cx = x + dx, cz = z + dz;
    const cur = getBlock(cx, y, cz);
    if (!isRailFamily(cur)) continue;
    const want = railRetarget(cur, railLinksAt(getBlock, cx, y, cz));
    if (want !== cur) {
      setBlock(cx, y, cz, want); // setBlock 早退（同 ID）→ 级联收敛
      railStats.reshapes++;
    }
    const finalT = getBlock(cx, y, cz);
    if (isRailFamily(finalT)) noteRailCell(cx, y, cz, finalT); else dropRailCell(cx, y, cz);
  }
}

/* —— 专用渲染：按区块合批 ——
 * 此前逐格一个 Mesh：大型轨道网络（激活铁轨长段常见 >64 格）draw call 随格数线性增长。
 * 现把 16×16 区块内的轨道 quad 合并进一份几何（贴图/旋转烘焙进顶点），每区块 1 个 Mesh；
 * 与 redstone_ext 的 deco 合批守则一致。0.5s 对账只扫描登记窗口，脏区块按预算重建。 */
/** 各形状的旋转（绕 y，弧度）：x 直轨 0 / z 直轨 90° / 弯轨对角（贴图 170 为北东向曲线）。 */
function railRotation(t: number): number {
  switch (t) {
    case RAIL_X: case PRAIL_X_OFF: case PRAIL_X_ON: case DRAIL_X_OFF: case DRAIL_X_ON: case ARAIL_X_OFF: case ARAIL_X_ON: return 0;
    case RAIL_Z: case PRAIL_Z_OFF: case PRAIL_Z_ON: case DRAIL_Z_OFF: case DRAIL_Z_ON: case ARAIL_Z_OFF: case ARAIL_Z_ON: return Math.PI / 2;
    case RAIL_NX: return 0;         // 北(-z)-东(+x)：贴图基准
    case RAIL_NW: return Math.PI / 2;
    case RAIL_SX: return Math.PI;   // 南-东
    case RAIL_SW: return -Math.PI / 2;
    default: return 0;
  }
}
function railTile(t: number): number {
  if (isArail(t)) return 608; // 第13波：激活铁轨新画 tile 608（账本 [600,608]）
  if (isDrail(t)) return 173;
  if (t === PRAIL_X_OFF || t === PRAIL_Z_OFF) return 171;
  if (t === PRAIL_X_ON || t === PRAIL_Z_ON) return 172;
  return t === RAIL_X || t === RAIL_Z ? 169 : 170;
}
interface RailCell { x: number; y: number; z: number; t: number }
interface RailBatch { mesh: THREE.Mesh | null; cells: Map<string, RailCell>; dirty: boolean }
const railCells = new Map<string, RailCell>();
const railBatches = new Map<string, RailBatch>();
const railMat = new THREE.MeshBasicMaterial({ map: atlasTex, alphaTest: 0.5, side: THREE.DoubleSide });
const amWantSet = new Set<string>();
const RAIL_LIFE = 0.5;
/** 单拍登记遍历预算（登记上限 32768；超出时轮转覆盖）。 */
const RAIL_SWEEP_BUDGET = 4096;
/** 单拍脏区块重建预算：世界生成首次发现大量轨道时摊到多个 0.5s 拍，避免一次性建几何尖峰。 */
const RAIL_BATCH_REBUILD_BUDGET = 128;
const RAIL_CORNERS = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] as const;
let railCursor = 0;
let railT = 0;
const railCellKey = (x: number, y: number, z: number): string => x + ',' + y + ',' + z;
const railBatchKey = (x: number, z: number): string => (x >> 4) + ',' + (z >> 4);

/** 登记/更新一格轨道（幂等）；区块批次标脏，下一次对账重建。 */
function noteRailCell(x: number, y: number, z: number, t: number): void {
  const k = railCellKey(x, y, z);
  const prev = railCells.get(k);
  if (prev && prev.t === t) return;
  const ck = railBatchKey(x, z);
  let batch = railBatches.get(ck);
  if (!batch) { batch = { mesh: null, cells: new Map(), dirty: true }; railBatches.set(ck, batch); }
  const cell: RailCell = { x, y, z, t };
  railCells.set(k, cell);
  batch.cells.set(k, cell);
  batch.dirty = true;
}

/** 注销一格轨道（破坏/替换）。空批次由 syncRailBatches 释放。 */
function dropRailCell(x: number, y: number, z: number): void {
  const k = railCellKey(x, y, z);
  const cell = railCells.get(k);
  if (!cell) return;
  railCells.delete(k);
  const batch = railBatches.get(railBatchKey(cell.x, cell.z));
  if (!batch) return;
  batch.cells.delete(k);
  batch.dirty = true;
}

function disposeRailBatch(batch: RailBatch): void {
  if (!batch.mesh) return;
  scene.remove(batch.mesh);
  batch.mesh.geometry.dispose();
  batch.mesh = null;
}

/** 重建成一个区块的合并几何：每个轨道格 4 顶点 / 2 三角形，避免逐格 Mesh。 */
function rebuildRailBatch(batch: RailBatch): void {
  const count = batch.cells.size;
  const pos = new Float32Array(count * 12);
  const uv = new Float32Array(count * 8);
  const idx = new Uint32Array(count * 6);
  let p = 0, u = 0, n = 0, vi = 0;
  for (const c of batch.cells.values()) {
    const [u0, v0, u1, v1] = tileUV(railTile(c.t));
    const rot = railRotation(c.t);
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const ox = c.x + 0.5, oy = c.y + 0.0625, oz = c.z + 0.5;
    for (const [lx, lz] of RAIL_CORNERS) {
      pos[p++] = ox + lx * cos + lz * sin;
      pos[p++] = oy;
      pos[p++] = oz - lx * sin + lz * cos;
    }
    uv[u++] = u0; uv[u++] = v0; uv[u++] = u1; uv[u++] = v0;
    uv[u++] = u1; uv[u++] = v1; uv[u++] = u0; uv[u++] = v1;
    idx[n++] = vi; idx[n++] = vi + 1; idx[n++] = vi + 2;
    idx[n++] = vi; idx[n++] = vi + 2; idx[n++] = vi + 3;
    vi += 4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  if (batch.mesh) {
    batch.mesh.geometry.dispose();
    batch.mesh.geometry = geo;
  } else {
    batch.mesh = new THREE.Mesh(geo, railMat);
    scene.add(batch.mesh);
  }
  batch.dirty = false;
}

/** 区块批次对账：卸载/数据释放的区块整批释放；脏批次按预算重建。 */
function syncRailBatches(): void {
  let rebuilt = 0;
  for (const [ck, batch] of railBatches) {
    if (batch.cells.size === 0) { // 已无轨道：释放几何与批次
      disposeRailBatch(batch);
      railBatches.delete(ck);
      continue;
    }
    const comma = ck.indexOf(',');
    const cx = Number(ck.slice(0, comma)), cz = Number(ck.slice(comma + 1));
    const chunk = chunks.get(ckey(cx, cz));
    if (!chunk || !chunk.data) { // 卸载/数据释放：整批释放（重载后由登记窗口重新发现）
      disposeRailBatch(batch);
      for (const k of batch.cells.keys()) railCells.delete(k);
      batch.cells.clear();
      railBatches.delete(ck);
      continue;
    }
    if (!batch.dirty || rebuilt >= RAIL_BATCH_REBUILD_BUDGET) continue;
    rebuildRailBatch(batch);
    rebuilt++;
  }
}

/** 每 0.5s 对账：按预算轮转遍历 ext 增量登记表，发现/更新轨道格并按区块合批；
 *  顺带处理探测铁轨矿车检测。 */
export function updateRails(dt: number): void {
  railT -= dt;
  if (railT > 0) { tickDetectors(); return; }
  railT = RAIL_LIFE;
  const seen = new Set<string>();
  const registry = extCellsArray();
  const n = registry.length;
  const scanned = Math.min(n, RAIL_SWEEP_BUDGET);
  for (let i = 0; i < scanned; i++) {
    const [cellKey, t] = registry[(railCursor + i) % n]!;
    seen.add(cellKey);
    if (isAmethystBlock(t)) {
      const [wx, y, wz] = cellKey.split(',').map(Number);
      syncAmethystAt(wx, y, wz);
      amWantSet.add(wx + ',' + y + ',' + wz);
      continue;
    }
    if (isCherryLog(t) || isCherryLeaves(t)) {
      const [wx, y, wz] = cellKey.split(',').map(Number);
      syncCherryAt(wx, y, wz, t);
      amWantSet.add(wx + ',' + y + ',' + wz);
      continue;
    }
    if (!isRailFamily(t)) continue;
    const [wx, y, wz] = cellKey.split(',').map(Number);
    noteRailCell(wx, y, wz, t);
  }
  railCursor = n ? (railCursor + scanned) % n : 0;
  syncRailBatches();
  railStats.cells = railCells.size;
  // 紫水晶块（D532）+ 樱花树（D537）：本帧扫描窗口收集 amWantSet → 统一 sweep → 清空
  for (const [k, m] of cherryMeshes) {
    if (amWantSet.has(k) || !seen.has(k)) continue;
    scene.remove(m);
    cherryMeshes.delete(k);
  }
  amSweep(amWantSet, seen);
  amWantSet.clear();
}

/* —— 探测铁轨：矿车脚部格重合 → 通电（官方：矿车经过 → 信号 15；离开 → 熄灭）—— */
const drailActive = new Set<string>();
function tickDetectors(): void {
  for (const k of drailActive) {
    const [x, y, z] = k.split(',').map(Number);
    const cur = getBlock(x, y, z);
    if (!isDrail(cur)) { drailActive.delete(k); continue; }
    if (!cartInCell(x, y, z) && drailOn(cur)) { setBlock(x, y, z, cur - 1); markSaveDirty(); railStats.detectorTicks++; }
  }
  for (const m of mobs) {
    if (m.dying !== undefined || m.type !== 'minecart') continue;
    const x = Math.floor(m.pos.x), y = Math.floor(m.pos.y), z = Math.floor(m.pos.z); // pos.y 即格底也算（同 cartInCell 修正）
    const k = x + ',' + y + ',' + z;
    const cur = getBlock(x, y, z);
    if (isDrail(cur) && !drailOn(cur)) { setBlock(x, y, z, cur + 1); drailActive.add(k); markSaveDirty(); }
    else if (isDrail(cur) && drailOn(cur) && !drailActive.has(k)) drailActive.add(k);
  }
}
function cartInCell(x: number, y: number, z: number): boolean {
  for (const m of mobs) {
    if (m.dying !== undefined || m.type !== 'minecart') continue;
    if (Math.floor(m.pos.x) === x && Math.floor(m.pos.y) === y && Math.floor(m.pos.z) === z) return true; // pos.y 即格底也算（同绊线/压力板修正）
  }
  return false;
}
/** 紫水晶块渲染（D532）：共享 BoxGeometry + 紫晶材质，cell 定位（与轨道同一对账循环）。 */
const amGeo = new THREE.BoxGeometry(1, 1, 1);
const amMat = new THREE.MeshBasicMaterial({ color: 0x8a5ac8 });
const amMeshes = new Map<string, THREE.Mesh>();
const amPool: THREE.Mesh[] = [];
/** 紫水晶块渲染对账（第0波：登记表坐标直达；此前 amKey/格索引反解走区块对象）。 */
function syncAmethystAt(wx: number, y: number, wz: number): void {
  const k = wx + ',' + y + ',' + wz;
  let m = amMeshes.get(k);
  if (!m) {
    m = amPool.pop() ?? new THREE.Mesh(amGeo, amMat);
    m.position.set(wx + 0.5, y + 0.5, wz + 0.5);
    scene.add(m);
    amMeshes.set(k, m);
  }
}
/** 樱花原木/树叶渲染（D537）：树干竖盒、树叶粉盒（材质分色）。 */
const cherryLogMat = new THREE.MeshBasicMaterial({ color: 0x9a6a78 });
const cherryLeafMat = new THREE.MeshBasicMaterial({ color: 0xf4b8d0 });
const cherryMeshes = new Map<string, THREE.Mesh>();
/** 樱花原木/树叶渲染对账（第0波：登记表坐标直达）。 */
function syncCherryAt(wx: number, y: number, wz: number, t: number): void {
  const k = wx + ',' + y + ',' + wz;
  let m = cherryMeshes.get(k);
  const mat = isCherryLog(t) ? cherryLogMat : cherryLeafMat;
  if (!m) {
    const geo = isCherryLog(t) ? new THREE.BoxGeometry(0.6, 1, 0.6) : new THREE.BoxGeometry(1, 1, 1);
    m = new THREE.Mesh(geo, mat);
    m.position.set(wx + 0.5, y + 0.5, wz + 0.5);
    scene.add(m);
    cherryMeshes.set(k, m);
  } else if (m.material !== mat) {
    m.material = mat;
    m.position.set(wx + 0.5, y + 0.5, wz + 0.5);
  }
}
/** 对账末尾：清掉不再是紫水晶的 Mesh（seen 传入时只清理本拍扫描窗口内的格）。 */
export function amSweep(want: Set<string>, seen?: Set<string>): void {
  for (const [k, m] of amMeshes) {
    if (want.has(k) || (seen && !seen.has(k))) continue;
    scene.remove(m);
    amPool.push(m);
    amMeshes.delete(k);
  }
}
/** 供矿车物理读取：本格是否有通电充能铁轨（加速）。 */
export function prailPoweredAt(x: number, y: number, z: number): boolean {
  const t = getBlock(x, y, z);
  return t === PRAIL_X_ON || t === PRAIL_Z_ON;
}
/** 第13波：通电激活铁轨（官方 Activator Rail：弹出乘客/TNT 矿车点火；本项目矿车无乘客，
 *  以「通电即刹停」表达——无乘客可弹，边界见 alignment）。 */
export function arailPoweredAt(x: number, y: number, z: number): boolean {
  return arailOn(getBlock(x, y, z));
}

/* —— 矿车轨道物理（D472；entities 的 minecart 分支调用）——
 * 沿轨道中心线移动：进入方向由记忆/速度推导，railExitDir 决定出口；
 * 充能铁轨（供电）加速至 8 格/s，否则摩擦衰减；离轨（支撑被破坏）→ 停车。 */
export interface CartLike {
  pos: { x: number; y: number; z: number };
  vel: { x: number; y: number; z: number };
  yaw: number;
  cartDir?: [number, number];
  cartSpd?: number;
}
export function minecartStep(m: CartLike, dt: number): void {
  const cx = Math.floor(m.pos.x), cy = Math.floor(m.pos.y + 0.01), cz = Math.floor(m.pos.z);
  const t = getBlock(cx, cy, cz);
  if (!isRailFamily(t)) { m.cartSpd = 0; m.cartDir = undefined; return; }
  let dir = m.cartDir;
  if (!dir) {
    dir = Math.abs(m.vel.x) >= Math.abs(m.vel.z)
      ? [m.vel.x >= 0 ? 1 : -1, 0]
      : [0, m.vel.z >= 0 ? 1 : -1];
  }
  const exit = railExitDir(t, dir);
  if (!exit) { m.cartSpd = 0; m.cartDir = undefined; return; }
  // 第13波：通电激活铁轨 → 刹停（官方弹出乘客；本项目矿车无乘客，刹停为可见语义）
  if (arailPoweredAt(cx, cy, cz) || arailPoweredAt(cx + exit[0], cy, cz + exit[1])) { m.cartSpd = 0; m.cartDir = undefined; return; }
  let s = m.cartSpd ?? 0;
  if (prailPoweredAt(cx, cy, cz) || prailPoweredAt(cx + exit[0], cy, cz + exit[1])) s = Math.min(8, s + 6 * dt);
  else s = Math.max(0, s - 1.2 * dt);
  if (s < 0.05) { m.cartSpd = 0; m.cartDir = undefined; return; }
  m.cartSpd = s;
  m.cartDir = exit;
  const tx = cx + exit[0] + 0.5, tz = cz + exit[1] + 0.5;
  const dl = Math.hypot(tx - m.pos.x, tz - m.pos.z);
  const step = s * dt;
  if (dl <= step) { m.pos.x = tx; m.pos.z = tz; } // 到达格心，下一拍过格
  else {
    m.pos.x += (tx - m.pos.x) / dl * step;
    m.pos.z += (tz - m.pos.z) / dl * step;
  }
  m.pos.y = cy;
  m.yaw = Math.atan2(-exit[0], -exit[1]);
  m.vel.x = 0; m.vel.z = 0; m.vel.y = 0;
}
/** 清空渲染批次（测试隔离；不影响世界数据）。 */
/** entities 的矿车分支经此钩子调用（避免 entities→rails→render 直连 import 打断契约桩）。 */
(globalThis as { __mcMinecartStep?: unknown }).__mcMinecartStep = minecartStep;
export function resetRailsRuntime(): void {
  for (const [, batch] of railBatches) disposeRailBatch(batch);
  railBatches.clear();
  railCells.clear();
  drailActive.clear();
  railStats.cells = 0;
  railT = 0;
  railCursor = 0;
}
// tileAvg 仅供粒子取色（轨道不产粒子）；保留引用防未用告警
void tileAvg; void AIR; void DRAIL_X_OFF; void DRAIL_Z_OFF;
