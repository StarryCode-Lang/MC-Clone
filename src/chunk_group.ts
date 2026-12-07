/* 我的世界 — 网页版
 * 近景区块合并网格（4×4 区块 = 64×64 格为一组）+ 槽位式增量更新
 *
 * 为什么存在：
 *   three 的 WebGPU 后端每个「绘制对象」有约 9~19µs 的 CPU 提交开销
 *   （实测：+500 个小立方体 → 渲染段 +4.3ms；隐藏 498 个视锥内区块网格 → 渲染段 -9.6ms）。
 *   近景按「每区块一个 Mesh」时，视锥内约 500 个区块网格 = 渲染段约 10 ms/帧，
 *   占 60fps 帧预算的 60%（实测飞行场景 render 段 10.2ms，隐藏区块网格后仅 1.3ms）。
 *
 * 做法：
 *   - 每区块仍保留自己的 Mesh（作为「该区块已有几何」的标记 + 几何来源），
 *     但**不进场景**（不进场景 = 不会被 three 提交 = 不产生 draw call，也不上传 GPU 缓冲）；
 *   - 场景里只放「组网格」：组内 4×4 区块的几何合并进同一份缓冲，一次 draw 画完 16 块；
 *   - **槽位式增量更新**：每个区块在组缓冲里占一个槽位，区块变化时只重写它自己那一段
 *     （CPU 拷贝与 GPU 上传都只有 1/16），并用 three 的 updateRanges 做**局部上传**。
 *     早期版本每次重建都整组合并（CPU 2.2MB + GPU 2.2MB/次），实测占 1.7ms/帧。
 */
import * as THREE from 'three';
import { ckey, chunks } from './world';
import { scene } from './render';
import { matTerrain, matWater } from './mesher_materials';
import { writeQuadTileOrigins } from './tileuv';
import { acquireTerrainMesh, recycleTerrainMesh } from './mesh_pool';

const GROUP_SHIFT = 2;                 // 4×4 区块一组
const GROUP_SPAN = 1 << GROUP_SHIFT;   // 4
const GROUP_BLOCK = GROUP_SPAN * 16;   // 64 格

interface Slot {
  vOff: number; vCount: number; vCap: number;
  iOff: number; iCount: number; iCap: number;
}
interface Arr {
  pos: Float32Array; shade: Float32Array; skyl: Float32Array; blockl: Float32Array;
  uv: Float32Array; tile: Float32Array; ind: Uint32Array;
}
interface Attrs {
  pos: THREE.BufferAttribute; shade: THREE.BufferAttribute; skyl: THREE.BufferAttribute;
  blockl: THREE.BufferAttribute; uv: THREE.BufferAttribute; tile: THREE.BufferAttribute; ind: THREE.BufferAttribute;
}
interface MeshState {
  mesh: THREE.Mesh | null;
  geo: THREE.BufferGeometry | null;
  attr: Attrs | null;
  arr: Arr | null;
  slots: Map<number, Slot>;
  vUsed: number; iUsed: number; vCap: number; iCap: number;
  minY: number; maxY: number;
}
interface Group { gx: number; gz: number; terrain: MeshState; water: MeshState; }

const groups = new Map<string, Group>();
/** 待同步的区块：'update' = 几何变了；'remove' = 该区块的近景网格没了（被远景接管/卸载）。 */
const dirty = new Map<number, 'update' | 'remove'>();

/** 区块几何变化 → 其所在组需要把该区块的新几何写入组缓冲。 */
export function markChunkGroupDirty(cx: number, cz: number): void {
  dirty.set(ckey(cx, cz), 'update');
}

/** 区块近景网格消失（被远景接管/卸载）→ 组缓冲里要清掉它的索引段。 */
export function markChunkGroupRemoved(cx: number, cz: number): void {
  dirty.set(ckey(cx, cz), 'remove');
}

/** 组网格统计（性能审计用）。arenaBytes = 组缓冲 CPU 侧 TypedArray 字节合计；
 *  empty = 地形/水面两态均无槽位无网格的空组条目（FND-B-010 持有链记账用）。 */
export function chunkGroupStats() {
  let meshes = 0, members = 0, slots = 0, arenaBytes = 0, empty = 0;
  for (const g of groups.values()) {
    let nonEmpty = false;
    for (const st of [g.terrain, g.water]) {
      if (st.mesh) meshes++;
      slots += st.slots.size;
      if (st.arr) {
        arenaBytes += st.arr.pos.byteLength + st.arr.shade.byteLength + st.arr.skyl.byteLength
          + st.arr.blockl.byteLength + st.arr.uv.byteLength + st.arr.tile.byteLength + st.arr.ind.byteLength;
      }
      if (st.slots.size > 0 || st.mesh) nonEmpty = true;
    }
    if (!nonEmpty) empty++;
  }
  for (const c of chunks.values()) if (c.mesh || c.wmesh) members++;
  return { groups: groups.size, meshes, chunkMeshes: members, dirty: dirty.size, slots, arenaBytes, empty };
}

/** 只读观测钩子（性能探针/审计用；不参与任何调度决策，不改写场景图状态）。
 *  返回某区块的几何是否已进入其近景组网格的可见提交：
 *   - meshExists：组网格对象是否存在；
 *   - meshInScene：是否挂在场景图上（场景外的池化对象不会被提交绘制）；
 *   - visible：mesh.visible 标记；
 *   - slotPresent：该区块几何是否已写入组缓冲槽位（已建几何但槽位缺失 = 尚未同步进可见集）。
 *  探针关闭/无人调用时本函数零开销；正常玩法路径不调用它。 */
export function chunkGroupDiagnostics(cx: number, cz: number) {
  const g = groups.get((cx >> GROUP_SHIFT) + ',' + (cz >> GROUP_SHIFT));
  const key = ckey(cx, cz);
  const diag = (st: MeshState) => ({
    meshExists: !!st.mesh,
    meshInScene: !!st.mesh && st.mesh.parent === scene,
    visible: !!st.mesh && st.mesh.visible,
    slotPresent: st.slots.has(key),
  });
  return g
    ? { groupKnown: true, terrain: diag(g.terrain), water: diag(g.water) }
    : { groupKnown: false, terrain: null, water: null };
}

export function chunkGroupHasCoverage(cx: number, cz: number): boolean {
  const group = groups.get((cx >> GROUP_SHIFT) + ',' + (cz >> GROUP_SHIFT));
  if (!group) return false;
  const key = ckey(cx, cz);
  return (group.terrain.mesh?.parent === scene && group.terrain.slots.has(key))
    || (group.water.mesh?.parent === scene && group.water.slots.has(key));
}

function newMeshState(): MeshState {
  return {
    mesh: null, geo: null, attr: null, arr: null, slots: new Map(),
    vUsed: 0, iUsed: 0, vCap: 0, iCap: 0, minY: Infinity, maxY: -Infinity,
  };
}

/** 扩容组缓冲（按需翻倍）。扩容会重建 BufferAttribute（GPU 缓冲重建 → 全量上传，罕见）。 */
function ensureArena(st: MeshState, needV: number, needI: number): void {
  if (needV <= st.vCap && needI <= st.iCap) return;
  const vCap = Math.max(needV, st.vCap * 2, 8192);
  const iCap = Math.max(needI, st.iCap * 2, 16384);
  const old = st.arr;
  const arr: Arr = {
    pos: new Float32Array(vCap * 3), shade: new Float32Array(vCap), skyl: new Float32Array(vCap),
    blockl: new Float32Array(vCap), uv: new Float32Array(vCap * 2), tile: new Float32Array(vCap * 2),
    ind: new Uint32Array(iCap),
  };
  if (old) {
    arr.pos.set(old.pos); arr.shade.set(old.shade); arr.skyl.set(old.skyl);
    arr.blockl.set(old.blockl); arr.uv.set(old.uv); arr.tile.set(old.tile); arr.ind.set(old.ind);
  }
  st.arr = arr; st.vCap = vCap; st.iCap = iCap;
  buildAttrs(st);
}

/** 建立/重建 BufferAttribute（几何对象整体替换，GPU 缓冲随之重建）。 */
function buildAttrs(st: MeshState): void {
  const arr = st.arr!;
  const geo = new THREE.BufferGeometry();
  const attr: Attrs = {
    pos: new THREE.BufferAttribute(arr.pos, 3),
    shade: new THREE.BufferAttribute(arr.shade, 1),
    skyl: new THREE.BufferAttribute(arr.skyl, 1),
    blockl: new THREE.BufferAttribute(arr.blockl, 1),
    uv: new THREE.BufferAttribute(arr.uv, 2),
    tile: new THREE.BufferAttribute(arr.tile, 2),
    ind: new THREE.BufferAttribute(arr.ind, 1),
  };
  geo.setAttribute('position', attr.pos);
  geo.setAttribute('shade', attr.shade);
  geo.setAttribute('skyl', attr.skyl);
  geo.setAttribute('blockl', attr.blockl);
  geo.setAttribute('uv', attr.uv);
  geo.setAttribute('tileOrigin', attr.tile);
  geo.setIndex(attr.ind);
  geo.setDrawRange(0, st.iUsed); // 绘制区间限于索引高位水位；空洞段索引已清零为退化三角形
  const old = st.geo;
  st.geo = geo; st.attr = attr;
  if (st.mesh) st.mesh.geometry = geo;
  if (old) old.dispose(); // 自有组几何：Mesh 尚未挂接时旧 GPU 缓冲也需释放，避免几何泄漏
}

/** 组网格对象（场景内，位置恒为 0：顶点坐标已是世界坐标）。 */
function ensureMesh(st: MeshState, mat: THREE.Material, order: number): void {
  if (st.mesh) return;
  if (!st.arr) ensureArena(st, 8192, 16384);
  buildAttrs(st);
  const m = acquireTerrainMesh(st.geo!, mat, order);
  m.position.set(0, 0, 0);
  m.matrixAutoUpdate = false; m.updateMatrix();
  // 本轮不启用渲染器阴影贴图；接触阴影由 GTAO 提供，避免自定义 TSL 与 ShadowNode 冲突。
  m.castShadow = false;
  m.receiveShadow = false;
  st.mesh = m;
}

/** 索引段清零（槽位废弃时用：退化三角形不产生像素）。 */
function zeroIndexRange(st: MeshState, slot: Slot): void {
  const arr = st.arr!;
  arr.ind.fill(0, slot.iOff, slot.iOff + slot.iCount);
  if (st.attr) {
    st.attr.ind.addUpdateRange(slot.iOff, slot.iCount);
    st.attr.ind.needsUpdate = true;
  }
}

/** 写入一个区块的几何（只改它自己的槽位 → CPU 拷贝与 GPU 上传都只有 1/16）。 */
function writeChunk(st: MeshState, key: number, src: THREE.BufferGeometry, ox: number, oz: number): void {
  const a = src.attributes as unknown as Record<string, THREE.BufferAttribute>;
  const n = a.position?.count ?? 0;
  const ic = src.index?.count ?? 0;
  if (!n || !ic) { removeChunk(st, key); return; }
  let slot = st.slots.get(key);
  if (!slot || slot.vCap < n || slot.iCap < ic) {
    if (slot) { zeroIndexRange(st, slot); st.slots.delete(key); }
    slot = { vOff: st.vUsed, vCount: 0, vCap: n, iOff: st.iUsed, iCount: 0, iCap: ic };
    st.vUsed += n; st.iUsed += ic;
    ensureArena(st, st.vUsed, st.iUsed);
    st.slots.set(key, slot);
  }
  const arr = st.arr!;
  const p = a.position.array as Float32Array;
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const y = p[i * 3 + 1];
    const o = (slot.vOff + i) * 3;
    arr.pos[o] = p[i * 3] + ox;
    arr.pos[o + 1] = y;
    arr.pos[o + 2] = p[i * 3 + 2] + oz;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  arr.shade.set(a.shade.array as Float32Array, slot.vOff);
  arr.skyl.set(a.skyl.array as Float32Array, slot.vOff);
  arr.blockl.set(a.blockl.array as Float32Array, slot.vOff);
  arr.uv.set(a.uv.array as Float32Array, slot.vOff * 2);
  writeQuadTileOrigins(a.uv.array as Float32Array, arr.tile, slot.vOff * 2);
  const idx = src.index!.array as Uint32Array;
  for (let i = 0; i < ic; i++) arr.ind[slot.iOff + i] = idx[i] + slot.vOff;
  // 复用槽位缩容：旧索引尾段必须清零。three 按 index.count（= 缓冲容量）全量提交绘制，
  // 残留的旧索引会把上一版几何的三角形当幽灵面画出来（残影/错贴图/局部闪烁）；
  // 索引置 0 后退化为零面积三角形，不产生像素。
  const tailI = slot.iCap - ic;
  if (tailI > 0) {
    arr.ind.fill(0, slot.iOff + ic, slot.iOff + slot.iCap);
    if (st.attr) st.attr.ind.addUpdateRange(slot.iOff + ic, tailI);
  }
  slot.vCount = n; slot.iCount = ic;
  if (minY < st.minY) st.minY = minY;
  if (maxY > st.maxY) st.maxY = maxY;
  st.geo?.setDrawRange(0, st.iUsed);
  markRanges(st, slot);
}

/** 标记局部上传区间（three 上传后会自动清空 → 可安全累积）。 */
function markRanges(st: MeshState, slot: Slot): void {
  const at = st.attr;
  if (!at) return;
  at.pos.addUpdateRange(slot.vOff * 3, slot.vCount * 3);
  at.shade.addUpdateRange(slot.vOff, slot.vCount);
  at.skyl.addUpdateRange(slot.vOff, slot.vCount);
  at.blockl.addUpdateRange(slot.vOff, slot.vCount);
  at.uv.addUpdateRange(slot.vOff * 2, slot.vCount * 2);
  at.tile.addUpdateRange(slot.vOff * 2, slot.vCount * 2);
  at.ind.addUpdateRange(slot.iOff, slot.iCount);
  at.pos.needsUpdate = true; at.shade.needsUpdate = true; at.skyl.needsUpdate = true;
  at.blockl.needsUpdate = true; at.uv.needsUpdate = true; at.tile.needsUpdate = true;
  at.ind.needsUpdate = true;
}

/** 移除区块（近景网格没了）→ 清零其索引段（退化三角形），槽位回收。 */
function removeChunk(st: MeshState, key: number): void {
  const slot = st.slots.get(key);
  if (!slot) return;
  zeroIndexRange(st, slot);
  st.slots.delete(key);
}

/** 组包围球：按组覆盖范围 + 实际 y 范围解析求得（避免 O(顶点) 重算）。 */
function updateBounds(st: MeshState, gx: number, gz: number): void {
  if (!st.geo) return;
  const minY = st.minY === Infinity ? 0 : st.minY;
  const maxY = st.maxY === -Infinity ? 0 : st.maxY;
  const cx = gx * GROUP_BLOCK + GROUP_BLOCK / 2;
  const cz = gz * GROUP_BLOCK + GROUP_BLOCK / 2;
  const cy = (minY + maxY) / 2;
  const half = Math.max(Math.abs(maxY - minY) / 2, 1);
  const radius = Math.sqrt(GROUP_BLOCK * GROUP_BLOCK / 2 + half * half) + 2;
  st.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), radius);
}

function getGroup(gx: number, gz: number): Group {
  const key = gx + ',' + gz;
  let g = groups.get(key);
  if (!g) { g = { gx, gz, terrain: newMeshState(), water: newMeshState() }; groups.set(key, g); }
  return g;
}

/** 释放空组的网格与缓冲（该组已无近景区块）。 */
function dropIfEmpty(st: MeshState): void {
  if (st.slots.size !== 0 || !st.mesh) return;
  recycleTerrainMesh(st.mesh);
  st.mesh = null; st.geo = null; st.attr = null; st.arr = null;
  st.vUsed = 0; st.iUsed = 0; st.vCap = 0; st.iCap = 0;
  st.minY = Infinity; st.maxY = -Infinity;
}

/** 组内地形/水面两态均无槽位、无网格 → 从 groups 表摘除条目。
 *  旧实现只回收 Mesh 与缓冲，Group 条目和两个空 slots Map 永久留在 Map 里：
 *  每到访一个 4×4 组就留一条，条目数随历史访问区域单调增长（FND-B-010 修前实测 22→544）。
 *  下次该组有区块进入近景时 getGroup 按需重建，摘除本身不丢任何状态。 */
function pruneIfEmpty(g: Group): void {
  const t = g.terrain, w = g.water;
  if ((t.slots.size === 0 && !t.mesh) && (w.slots.size === 0 && !w.mesh)) {
    groups.delete(`${g.gx},${g.gz}`);
  }
}

/** 把某个区块的当前几何同步进组缓冲（地形 + 水面）。 */
function syncChunk(g: Group, cx: number, cz: number, remove: boolean): void {
  const c = chunks.get(ckey(cx, cz));
  const key = ckey(cx, cz);
  const ox = cx * 16, oz = cz * 16;
  const terrainSrc = remove || !c ? null : c.mesh?.geometry ?? null;
  const waterSrc = remove || !c ? null : c.wmesh?.geometry ?? null;
  if (terrainSrc) {
    writeChunk(g.terrain, key, terrainSrc, ox, oz);
    ensureMesh(g.terrain, matTerrain, 0);
    updateBounds(g.terrain, g.gx, g.gz);
  } else {
    removeChunk(g.terrain, key);
    dropIfEmpty(g.terrain);
  }
  if (waterSrc) {
    writeChunk(g.water, key, waterSrc, ox, oz);
    ensureMesh(g.water, matWater, 1);
    updateBounds(g.water, g.gx, g.gz);
  } else {
    removeChunk(g.water, key);
    dropIfEmpty(g.water);
  }
  pruneIfEmpty(g);
}

/** 在流送预算内同步脏区块（每帧至多 maxChunks 块，超时留到下一帧）。
 *
 * 两条保证（离线审计 native-natural-q1 fly 实测：76.4% 的帧存在核心缺口、coreGap 峰值 25，
 * 分类为 dataPending=0 / meshPending=25 / meshBuiltNotShown=22 —— 几何已建好但没进可见集）：
 *
 * 1) **每帧至少提交 1 块**。原实现的 break 条件 `performance.now() - t0 > budgetMs` 在
 *    budgetMs 为 0（流送扫描已把帧预算吃光）时，第一轮就成立（0.0001 > 0），于是整帧
 *    零提交 —— 区块网格建好后自身不进场景，只调 markChunkGroupDirty，槽位不写就永远不可见。
 *    改为「已完成 ≥1 块后才允许超时退出」。
 *
 * 2) **近核心优先**。dirty 是插入序的 Map，玩家周围的核心区会被远景脏项挤掉名额。
 *    传入 pcx/pcz/coreR 后先扫核心区，再扫其余。
 */
export function rebuildDirtyGroups(
  budgetMs: number, maxChunks: number, onSync?: (cx: number, cz: number) => void,
  pcx = 0, pcz = 0, coreR = 0,
): number {
  if (!dirty.size) return 0;
  const t0 = performance.now();
  let done = 0;
  const pass = (near: boolean) => {
    for (const [key, mode] of dirty) {
      if (done >= maxChunks) return;
      if (done > 0 && performance.now() - t0 > budgetMs) return;
      const cx = key >> 16;
      const lo = key & 0xffff;
      const cz = lo >= 0x8000 ? lo - 0x10000 : lo;
      if (coreR > 0) {
        const isNear = Math.abs(cx - pcx) <= coreR && Math.abs(cz - pcz) <= coreR;
        if (isNear !== near) continue;
      }
      dirty.delete(key);
      const g = getGroup(cx >> GROUP_SHIFT, cz >> GROUP_SHIFT);
      syncChunk(g, cx, cz, mode === 'remove');
      onSync?.(cx, cz);
      done++;
    }
  };
  if (coreR > 0) { pass(true); if (done < maxChunks) pass(false); } else pass(false);
  return done;
}
