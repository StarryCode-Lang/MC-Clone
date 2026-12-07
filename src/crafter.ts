/* 我的世界 — 网页版
 * 第14波：合成器（Crafter）。
 *
 * 官方（minecraft.wiki /w/Crafter，2026-11-21 抓取）：
 *   - 9 格内部库存按 3×3 形状匹配配方；红石信号上升沿合成一次；
 *   - 产物从正面推出；比较器输出 = 9 格容量读数；
 *   - 合成完成时正面亮起（triggered 状态 1 红石刻），可被比较器读取为「正在合成」。
 * 本项目口径（简化，见 alignment 第14波行）：
 *   - 无合成器 UI：右键手持物品依次填入首个空位/可堆叠位，潜行右键空手取回全部内容物；
 *     形状配方需按 3×3 顺序投料（无序配方不受影响）；
 *   - 产物缓冲只有 1 格：合成后立即从正面喷出（官方「推出」的项目近似）；正面被占不阻塞；
 *   - triggered 视觉用方块 ID 位编码，持续 0.1s 后由 updateCrafters 还原；
 *   - 库存随存档（savedata.crafters：朝向 + 9 格 + 输出缓冲）。
 */
import {
  isCrafter, crafterFacingOf, crafterTriggeredId, crafterTriggered, CRAFTER_DIRS, maxStackFor,
} from './blocks';
import { getBlock, setBlock } from './world';
import { registerBlockDestroyHook } from './block_destroy_hooks';
import { matchRecipe } from './crafting';
import { spawnDrop } from './fx';
import { markSaveDirty } from './savedata';
import { slotsSignal } from './comparator_readings';
import type { ItemStack } from './types';

export interface CrafterState {
  facing: number;
  slots: Array<ItemStack | null>; // 9
  output: ItemStack | null;
  edge: boolean;
}
export const crafterState = new Map<string, CrafterState>();
const keyOf = (x: number, y: number, z: number): string => x + ',' + y + ',' + z;

/** 放置时登记（interaction.setBlock 后调用；朝向从方块 ID 解出）。 */
export function registerCrafter(x: number, y: number, z: number, t: number): void {
  const k = keyOf(x, y, z);
  const st = crafterState.get(k);
  if (!st) crafterState.set(k, { facing: crafterFacingOf(t), slots: Array(9).fill(null), output: null, edge: false });
  else st.facing = crafterFacingOf(t);
  markSaveDirty();
}
/** 读档/世界生成兜底：缺侧表时建空状态。 */
export function ensureCrafter(x: number, y: number, z: number, t: number): CrafterState {
  const k = keyOf(x, y, z);
  let st = crafterState.get(k);
  if (!st) { st = { facing: crafterFacingOf(t), slots: Array(9).fill(null), output: null, edge: false }; crafterState.set(k, st); }
  return st;
}
/** 破坏：清记录并返回散落内容物（输出缓冲一并散落）。 */
export function dropCrafterContents(x: number, y: number, z: number): Array<{ type: number; count: number }> {
  const st = crafterState.get(keyOf(x, y, z));
  if (!st) return [];
  const drops: Array<{ type: number; count: number }> = [];
  for (const s of st.slots) if (s) drops.push({ type: s.type, count: s.count });
  if (st.output) drops.push({ type: st.output.type, count: st.output.count });
  crafterState.delete(keyOf(x, y, z));
  markSaveDirty();
  return drops;
}
/** 创造模式破坏只清记录。 */
export function deleteCrafterRecord(x: number, y: number, z: number): void {
  if (crafterState.delete(keyOf(x, y, z))) markSaveDirty();
}
/** 右键投料：优先并入同类型未满堆，其次首个空位；返回实际放入数量。 */
export function insertIntoCrafter(x: number, y: number, z: number, t: number, type: number, count: number): number {
  const st = ensureCrafter(x, y, z, t);
  const cap = maxStackFor(type);
  let left = Math.max(0, count | 0);
  for (const s of st.slots) {
    if (left <= 0) break;
    if (!s || s.type !== type) continue;
    const room = cap - s.count;
    if (room <= 0) continue;
    const n = Math.min(room, left);
    s.count += n; left -= n;
  }
  for (let i = 0; i < 9 && left > 0; i++) {
    if (st.slots[i]) continue;
    const n = Math.min(cap, left);
    st.slots[i] = { type, count: n };
    left -= n;
  }
  const put = Math.max(0, count - left);
  if (put > 0) markSaveDirty();
  return put;
}
/** 取回全部内容物（潜行右键空手）：返回散落列表并清空 9 格 + 输出。 */
export function takeCrafterContents(x: number, y: number, z: number): Array<{ type: number; count: number }> {
  const st = crafterState.get(keyOf(x, y, z));
  if (!st) return [];
  const drops: Array<{ type: number; count: number }> = [];
  for (let i = 0; i < 9; i++) {
    const s = st.slots[i];
    if (s) { drops.push({ type: s.type, count: s.count }); st.slots[i] = null; }
  }
  if (st.output) { drops.push({ type: st.output.type, count: st.output.count }); st.output = null; }
  if (drops.length) markSaveDirty();
  return drops;
}
/** 正面格（输出方向）。 */
export function crafterFront(x: number, y: number, z: number, facing: number): [number, number, number] {
  const [dx, dz] = CRAFTER_DIRS[((facing % 4) + 4) % 4]!;
  return [x + dx, y, z + dz];
}
/** 合成一次：9 格按 RECIPES 匹配 → 每格 -1、产物并入输出缓冲。 */
export function craftOnce(st: CrafterState): boolean {
  const m = matchRecipe(st.slots);
  if (!m) return false;
  const out = { type: m.out.type, count: m.out.count };
  const cap = maxStackFor(out.type);
  if (st.output) {
    if (st.output.type !== out.type || st.output.count + out.count > cap) return false; // 输出缓冲占满/异种 → 暂停
  }
  for (let i = 0; i < 9; i++) {
    const s = st.slots[i];
    if (!s) continue;
    s.count--;
    if (s.count <= 0) st.slots[i] = null;
  }
  if (st.output) st.output.count += out.count;
  else st.output = out;
  markSaveDirty();
  return true;
}
/** 红石供能（redstone.ts 每轮网络重算后经 globalThis 钩子调用）：上升沿合成一次并触发视觉。 */
export function notifyCrafterPower(x: number, y: number, z: number, t: number, powered: boolean): void {
  const st = ensureCrafter(x, y, z, t);
  const was = st.edge;
  st.edge = powered;
  // triggered 视觉跟随电平（官方 2 游戏刻脉冲 → 本项目电平近似；无新增 tick 逻辑）
  if (crafterTriggered(t) !== powered) setBlock(x, y, z, crafterTriggeredId(t, powered));
  if (!powered || was) return;
  const crafted = craftOnce(st);
  if (!crafted || !st.output) return;
  const [fx, fy, fz] = crafterFront(x, y, z, st.facing);
  // spawnDrop 每次一枚实体 → 按产物数量逐枚喷出（同容器破坏散落口径）
  for (let i = 0; i < st.output.count; i++) {
    spawnDrop(fx + 0.5, fy + 0.5, fz + 0.5, st.output.type,
      i % 2 === 0 ? 0.4 : -0.3, i % 3 === 0 ? 0.3 : -0.2, 0.4);
  }
  st.output = null;
  markSaveDirty();
  // 9 格库存变化 → 比较器读数需重算（无方块更新事件；redstone.ts 注册的全局钩子，防循环）
  (globalThis as { __mcNotifyRedstone?: (x: number, y: number, z: number, old: number, t: number) => void })
    .__mcNotifyRedstone?.(x, y, z, t, t);
}
/** 比较器读数（redstone.ts containerFillAt → 9 格容量公式）；非合成器返回 -1。 */
export function crafterFillSignal(x: number, y: number, z: number): number {
  const t = getBlock(x, y, z);
  if (!isCrafter(t)) return -1;
  const st = crafterState.get(keyOf(x, y, z));
  return slotsSignal(st ? st.slots : [], maxStackFor);
}

/* —— 存档（save.ts 全局钩子，同发射器/漏斗模式）—— */
function serializeCrafters(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, st] of crafterState) {
    out[k] = [st.facing,
      ...st.slots.map(s => (s ? [s.type, s.count] : 0)),
      st.output ? [st.output.type, st.output.count] : 0];
  }
  return out;
}
function deserializeCrafters(obj: unknown): void {
  crafterState.clear();
  if (!obj || typeof obj !== 'object') return;
  const src = obj as Record<string, unknown>;
  for (const k of Object.keys(src)) {
    const arr = src[k];
    if (!Array.isArray(arr) || arr.length !== 11) continue;
    const facing = Number.isInteger(arr[0]) ? Math.max(0, Math.min(3, arr[0] as number)) : 0;
    const readSlot = (v: unknown): ItemStack | null => {
      if (!Array.isArray(v) || v.length < 2) return null;
      const type = v[0], count = v[1];
      if (!Number.isInteger(type) || !Number.isInteger(count) || (type as number) <= 0 || (count as number) <= 0) return null;
      return { type: type as number, count: Math.min(64, count as number) };
    };
    const slots: Array<ItemStack | null> = [];
    for (let i = 1; i <= 9; i++) slots.push(readSlot(arr[i]));
    const output = readSlot(arr[10]);
    crafterState.set(k, { facing, slots, output, edge: false });
  }
}
(globalThis as Record<string, unknown>).__crafterSerializer = serializeCrafters;
(globalThis as Record<string, unknown>).__crafterRestorer = deserializeCrafters;
/* 方块销毁钩子（D2.3）：爆炸路径绕过 breakBlock → 合成器侧表只增不减，内容物凭空消失。 */
registerBlockDestroyHook((x, y, z, id) => {
  if (!isCrafter(id)) return;
  for (const d of dropCrafterContents(x, y, z)) {
    for (let i = 0; i < d.count; i++) spawnDrop(x + 0.5, y + 0.4, z + 0.5, d.type, 0, 0, 0.6);
  }
});
// 红石钩子（redstone.ts 消费者通知 / 比较器读数；同活塞/发射器全局钩子模式）
(globalThis as Record<string, unknown>).__mcNotifyCrafterPower = notifyCrafterPower;
(globalThis as Record<string, unknown>).__mcCrafterFill = crafterFillSignal;
/** 测试隔离。 */
export function resetCrafterRuntime(): void {
  crafterState.clear();
}