import type { ItemStack } from './types';

/** 扁平附魔数组长度上限，保存、加载和附魔操作共用。 */
export const MAX_ENCH_ENTRIES = 24;

/** 两件物品能否合并成同一堆：类型相同、附魔相同、自定义名相同（官方 Anvil：
 *  "renamed items do not stack with unnamed ones"——改名后与无名/异名不再同堆）。 */
export function sameItem(a: ItemStack | null | undefined, b: ItemStack | null | undefined): boolean {
  if (!a || !b) return a === b;
  if (a.type !== b.type) return false;
  if ((a.name ?? '') !== (b.name ?? '')) return false;
  if ((a.tint ?? -1) !== (b.tint ?? -1)) return false;
  const ea = a.ench ?? [], eb = b.ench ?? [];
  if (ea.length !== eb.length) return false;
  for (let i = 0; i < ea.length; i++) if (ea[i] !== eb[i]) return false;
  return true;
}

/** 克隆一件物品实例（附魔数组单独切片，避免源槽与目标槽共享可变引用）。 */
export function cloneItem(s: ItemStack): ItemStack {
  const out: ItemStack = { ...s };
  if (out.ench) out.ench = out.ench.slice();
  return out;
}
