/* 我的世界 — 网页版
 * 展示框（Day16；官方 Item Frame）：ITEM_FRAME=238，贴在实心方块任一面放置。
 *  - 框体几何 = 十字面（FLAG_CROSS，JS/Rust mesher 同型渲染贴图 127 木框+透明中心）；
 *    官方是贴面方框，这里以十字面近似。
 *  - 内容物 frameContents Map<'x,y,z', 物品ID>（每框至多 1 件，官方一次只展示 1 个），
 *    与箱子同型走 save.ts 全局钩子序列化。
 *  - 显示 = 独立 sprite 网格（creative.itemSpriteGeometry），每 0.5s 与区块加载状态对账，
 *    放置/取出即时刷新；框被破坏/失去支撑时连内容一起掉落。
 */
import * as THREE from 'three';
import { ITEM_FRAME, isItem } from './blocks';
import { getBlock, setBlock } from './world';
import { registerBlockDestroyHook } from './block_destroy_hooks';
import { scene } from './render';
import { itemSpriteGeometry, itemSpriteMaterial } from './creative';
import { isSolid } from './player';
import { spawnDrop } from './fx';
import { markSaveDirty } from './savedata';
import { AIR } from './blocks';

/** 框内容物（键 'x,y,z' → 物品 ID；0/缺失 = 空）。 */
export const frameContents = new Map<string, number>();
/** 框内物品旋转档（0..7，每档 45°；官方 Item Frame 8 档，空框不记录）。 */
export const frameRot = new Map<string, number>();
const keyOf = (x: number, y: number, z: number) => `${x},${y},${z}`;

/** 是否为展示框方块。 */
export const isFrame = (t: number): boolean => t === ITEM_FRAME;

/** 放置合法性：6 邻中至少一个实心方块（官方需附着于方块面）。 */
export function frameSupportOk(x: number, y: number, z: number): boolean {
  return isSolid(getBlock(x + 1, y, z)) || isSolid(getBlock(x - 1, y, z))
    || isSolid(getBlock(x, y, z + 1)) || isSolid(getBlock(x, y, z - 1))
    || isSolid(getBlock(x, y + 1, z)) || isSolid(getBlock(x, y - 1, z));
}

/** 读某框展示的物品（0 = 空）。 */
export const frameItem = (x: number, y: number, z: number): number => frameContents.get(keyOf(x, y, z)) ?? 0;
/** 读某框的旋转档（0..7；空框恒为 0）。 */
export const frameRotation = (x: number, y: number, z: number): number => frameRot.get(keyOf(x, y, z)) ?? 0;

/** 旋转框内物品 45°（官方右键空手旋转）。返回是否发生变化（空框不旋转）。 */
export function rotateFrame(x: number, y: number, z: number): boolean {
  const k = keyOf(x, y, z);
  if (!frameContents.has(k)) return false;
  frameRot.set(k, ((frameRot.get(k) ?? 0) + 1) % 8);
  refreshFrameSprite(x, y, z);
  markSaveDirty();
  return true;
}

/** 放入/更换展示物品（0 = 取出）。返回是否发生变化。 */
export function setFrameItem(x: number, y: number, z: number, type: number): boolean {
  const k = keyOf(x, y, z);
  if (type) {
    if (!isItem(type) || frameContents.get(k) === type) return false;
    frameContents.set(k, type);
  } else {
    if (!frameContents.has(k)) return false;
    frameContents.delete(k);
    frameRot.delete(k);
  }
  refreshFrameSprite(x, y, z);
  markSaveDirty();
  return true;
}

/** 框被破坏（或失去支撑）：移除记录并返回应掉落的内容物 ID（0 = 无）。 */
export function popFrame(x: number, y: number, z: number): number {
  const k = keyOf(x, y, z);
  const item = frameContents.get(k) ?? 0;
  frameContents.delete(k);
  frameRot.delete(k);
  removeFrameSprite(k);
  return item;
}

/** 邻块被挖掉时调用：展示框失去全部支撑 → 弹出（框+内容都掉）。 */
export function frameSupportGone(x: number, y: number, z: number): void {
  if (getBlock(x, y, z) !== ITEM_FRAME) return;
  if (frameSupportOk(x, y, z)) return;
  const item = popFrame(x, y, z);
  setBlock(x, y, z, AIR);
  spawnDrop(x + 0.5, y + 0.4, z + 0.5, ITEM_FRAME);
  if (item) spawnDrop(x + 0.5, y + 0.4, z + 0.5, item);
}

/* —— 内容物 sprite：Mesh 池化（几何/材质共享，仅 Mesh 复用）—— */
const sprites = new Map<string, THREE.Mesh>();
const meshPool: THREE.Mesh[] = [];

function removeFrameSprite(k: string) {
  const m = sprites.get(k);
  if (!m) return;
  scene.remove(m);
  sprites.delete(k);
  if (meshPool.length < 32) meshPool.push(m);
}

/** 即时刷新单个框的显示物品（放置/取出时调用）。 */
export function refreshFrameSprite(x: number, y: number, z: number): void {
  const k = keyOf(x, y, z);
  const type = frameContents.get(k) ?? 0;
  const rot = frameRot.get(k) ?? 0;
  const existing = sprites.get(k);
  if (!type) { removeFrameSprite(k); return; }
  if (existing && (existing as unknown as { frameType?: number }).frameType === type) {
    // 同物品：只更新旋转（避免重建 Mesh）；旋转档未变则直接返回
    if ((existing as unknown as { frameRotV?: number }).frameRotV === rot) return;
    existing.rotation.z = rot * Math.PI / 4;
    (existing as unknown as { frameRotV?: number }).frameRotV = rot;
    return;
  }
  if (existing) { removeFrameSprite(k); }
  const m = meshPool.pop() ?? new THREE.Mesh(new THREE.BufferGeometry(), undefined as never);
  m.geometry = itemSpriteGeometry(type)!;
  m.material = itemSpriteMaterial(type)!;
  m.scale.setScalar(0.5);
  m.position.set(x + 0.5, y + 0.5, z + 0.5);
  m.rotation.set(0, 0, rot * Math.PI / 4); // 官方 8 档旋转（绕墙面法线，本项目 sprite 平面内旋转）
  (m as unknown as { frameType?: number }).frameType = type;
  (m as unknown as { frameRotV?: number }).frameRotV = rot;
  scene.add(m);
  sprites.set(k, m);
}

let reconcileT = 0;
/** 每帧推进：0.5s 一次与区块加载状态对账（框所在区块已卸载 → 隐藏 sprite；重载 → 重建）。 */
export function updateFrames(dt: number): void {
  reconcileT -= dt;
  if (reconcileT > 0) return;
  reconcileT = 0.5;
  for (const k of [...frameContents.keys()]) {
    const [xs, ys, zs] = k.split(',');
    const x = +xs, y = +ys, z = +zs;
    refreshFrameSprite(x, y, z); // 空内容会自动移除 sprite
  }
  // 区块卸载的框：sprite 挂在全局场景里，检查方块还在（chunk 数据常驻；仅当记录指向空气时清理）
  for (const [k, m] of sprites) {
    const [xs, ys, zs] = k.split(',');
    if (getBlock(+xs, +ys, +zs) !== ITEM_FRAME) { scene.remove(m); sprites.delete(k); if (meshPool.length < 32) meshPool.push(m); }
  }
}

/** 测试钩子：清空全部运行时状态（不影响世界数据）。 */
export function resetFramesRuntime(): void {
  for (const k of [...sprites.keys()]) removeFrameSprite(k);
  frameContents.clear();
  frameRot.clear();
}

/* —— 存档钩子（save.ts 全局钩子模式，与箱子/熔炉同型）—— */
(globalThis as Record<string, unknown>).__frameSerializer = () => {
  const out: Record<string, number> = {};
  for (const [k, v] of frameContents) if (v) out[k] = v;
  return out;
};
export function restoreFrames(obj: unknown): void {
  frameContents.clear();
  if (!obj || typeof obj !== 'object') return;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (typeof v === 'number' && v > 0 && isItem(v)) frameContents.set(k, v);
  }
}
(globalThis as Record<string, unknown>).__frameRestorer = restoreFrames;
/* —— 旋转档存档钩子（R9-D）：与内容物分开存，旧档无此字段 → 全部按 0 档（兼容）—— */
(globalThis as Record<string, unknown>).__frameRotSerializer = () => {
  const out: Record<string, number> = {};
  for (const [k, v] of frameRot) if (v) out[k] = v;
  return out;
};
export function restoreFrameRot(obj: unknown): void {
  frameRot.clear();
  if (!obj || typeof obj !== 'object') return;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 7) frameRot.set(k, v);
  }
}
(globalThis as Record<string, unknown>).__frameRotRestorer = restoreFrameRot;
/* 方块销毁钩子（D2.3）：爆炸路径绕过 breakBlock → 展示框内容物侧表只增不减。 */
registerBlockDestroyHook((x, y, z, id) => {
  if (id !== ITEM_FRAME) return;
  const inner = popFrame(x, y, z);
  if (inner) spawnDrop(x + 0.5, y + 0.4, z + 0.5, inner);
});
