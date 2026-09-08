import type { ItemStack } from './types';

export const STACK_LIMIT = 64;

export function stackTotal(slots: ReadonlyArray<ItemStack | null>): number {
  return slots.reduce((sum, stack) => sum + (stack?.count ?? 0), 0);
}

export function capacityFor(slots: ReadonlyArray<ItemStack | null>, type: number): number {
  return slots.reduce((capacity, stack) => capacity + (!stack ? STACK_LIMIT : stack.type === type ? Math.max(0, STACK_LIMIT - stack.count) : 0), 0);
}

export function transferStack(source: Array<ItemStack | null>, sourceIndex: number, target: Array<ItemStack | null>): number {
  const stack = source[sourceIndex];
  if (!stack || stack.count <= 0 || source === target) return 0;
  const before = stack.count;
  for (const dst of target) {
    if (!dst || dst.type !== stack.type || dst.count >= STACK_LIMIT) continue;
    const moved = Math.min(STACK_LIMIT - dst.count, stack.count);
    dst.count += moved;
    stack.count -= moved;
    if (stack.count === 0) break;
  }
  if (stack.count > 0) {
    const empty = target.indexOf(null);
    if (empty >= 0) {
      target[empty] = { type: stack.type, count: stack.count };
      stack.count = 0;
    }
  }
  source[sourceIndex] = stack.count > 0 ? stack : null;
  return before - stack.count;
}

export function addStackAtomic(slots: Array<ItemStack | null>, type: number, count: number): boolean {
  if (!Number.isInteger(count) || count < 0 || capacityFor(slots, type) < count) return false;
  let left = count;
  for (const stack of slots) {
    if (!stack || stack.type !== type || stack.count >= STACK_LIMIT) continue;
    const moved = Math.min(STACK_LIMIT - stack.count, left);
    stack.count += moved;
    left -= moved;
    if (left === 0) return true;
  }
  for (let i = 0; i < slots.length && left > 0; i++) {
    if (slots[i]) continue;
    const moved = Math.min(STACK_LIMIT, left);
    slots[i] = { type, count: moved };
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
