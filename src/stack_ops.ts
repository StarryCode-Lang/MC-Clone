import type { ItemStack } from './types';
import { maxStackFor, durabilityFor } from './blocks';

export function stackTotal(slots: ReadonlyArray<ItemStack | null>): number {
  return slots.reduce((sum, stack) => sum + (stack?.count ?? 0), 0);
}

export function capacityFor(slots: ReadonlyArray<ItemStack | null>, type: number): number {
  const limit = maxStackFor(type);
  return slots.reduce((capacity, stack) => capacity + (!stack ? limit : stack.type === type ? Math.max(0, limit - stack.count) : 0), 0);
}

export function transferStack(source: Array<ItemStack | null>, sourceIndex: number, target: Array<ItemStack | null>): number {
  const stack = source[sourceIndex];
  if (!stack || stack.count <= 0 || source === target) return 0;
  const before = stack.count;
  const limit = maxStackFor(stack.type);
  // 工具/盔甲（maxStack=1）不合并到已有堆叠，只进空槽
  if (limit > 1) {
    for (const dst of target) {
      if (!dst || dst.type !== stack.type || dst.count >= limit) continue;
      const moved = Math.min(limit - dst.count, stack.count);
      dst.count += moved;
      stack.count -= moved;
      if (stack.count === 0) break;
    }
  }
  if (stack.count > 0) {
    const empty = target.indexOf(null);
    if (empty >= 0) {
      // 空槽整堆转移：保留附魔/改名/累积惩罚/弩装填等物品实例字段（浅克隆，与 craftStacksAtomic 同款）；
      // ench 数组单独切片，避免源槽与目标槽共享可变引用。
      const clone: ItemStack = { ...stack, count: stack.count };
      if (clone.ench) clone.ench = clone.ench.slice();
      target[empty] = clone;
      stack.count = 0;
    }
  }
  source[sourceIndex] = stack.count > 0 ? stack : null;
  return before - stack.count;
}

export function addStackAtomic(slots: Array<ItemStack | null>, type: number, count: number): boolean {
  if (!Number.isInteger(count) || count < 0 || capacityFor(slots, type) < count) return false;
  const limit = maxStackFor(type);
  const dur = durabilityFor(type);
  let left = count;
  if (limit > 1) {
    for (const stack of slots) {
      if (!stack || stack.type !== type || stack.count >= limit) continue;
      const moved = Math.min(limit - stack.count, left);
      stack.count += moved;
      left -= moved;
      if (left === 0) return true;
    }
  }
  for (let i = 0; i < slots.length && left > 0; i++) {
    if (slots[i]) continue;
    const moved = Math.min(limit, left);
    slots[i] = dur > 0 ? { type, count: moved, dur } : { type, count: moved };
    left -= moved;
  }
  return left === 0;
}

export function craftStacksAtomic(slots: Array<ItemStack | null>, cost: ReadonlyArray<readonly [number, number]>, outputType: number, outputCount: number): boolean {
  const counts = new Map<number, number>();
  for (const stack of slots) if (stack) counts.set(stack.type, (counts.get(stack.type) ?? 0) + stack.count);
  for (const [type, need] of cost) if ((counts.get(type) ?? 0) < need) return false;
  const next = slots.map(stack => stack ? { ...stack } : null);
  for (const [type, required] of cost) {
    let left = required;
    for (let i = 0; i < next.length && left > 0; i++) {
      const stack = next[i];
      if (!stack || stack.type !== type) continue;
      const used = Math.min(left, stack.count);
      stack.count -= used;
      left -= used;
      if (stack.count === 0) next[i] = null;
    }
  }
  if (!addStackAtomic(next, outputType, outputCount)) return false;
  for (let i = 0; i < slots.length; i++) slots[i] = next[i];
  return true;
}

/**
 * 从快捷栏扣 1 件 type（crafting.fillRecipe 与 stonecutter.cut 原为两份逐字重复的实现）。
 * 按槽序找首个匹配堆 → count-- → 归零置 null → 回调 onChanged（两处界面的 HUD 刷新/存档标记
 * 各自不同，故用回调而不是直接 import inventory）。返回是否扣到。
 */
export function takeOneOf(slots: Array<ItemStack | null>, type: number, onChanged?: () => void): boolean {
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (!s || s.type !== type || s.count <= 0) continue;
    s.count--;
    if (s.count <= 0) slots[i] = null;
    onChanged?.();
    return true;
  }
  return false;
}
