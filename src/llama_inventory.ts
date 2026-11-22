/* 我的世界 — 网页版
 * 羊驼储物（官方 /w/Llama「Chest」）：未装箱的成年羊驼被右键手持箱子时装箱，
 * 储物格数 = 强度 × 3（强度 1..5 → 3..15 格），装箱后可右键打开容器界面。
 * 存储数组直接挂在 Mob 上（m.llamaInv），由 mob_save 的扩展行尾部落档；
 * 容器界面复用 chest.ts 的通用 27 格面板（末影箱同型：传入外部 storage）。
 */
import { CHEST, isChest, woolColorIndexOfBlock } from './blocks';
import { llamaChestSlots } from './mobrules';
import { openChest } from './chest';
import type { ItemStack } from './types';
import type { Mob } from './entities';

/** 羊驼容器标题（项目无 i18n 键位——config.ts 非本批白名单，UI 直接给中文）。 */
export const LLAMA_INVENTORY_TITLE = '羊驼';
/** 单只羊驼的储物格上限（官方最大强度 5 → 15 格；存档校验取 27 作为容器通用上界）。 */
export const LLAMA_MAX_SLOTS = 27;

/** 储物格数 = max(3, strength×3)（官方 /w/Llama：strength 1-5 → 3/6/9/12/15）。 */
export function llamaSlotCount(m: Mob): number {
  const strength = Math.max(1, Math.min(5, Math.trunc(m.strength ?? 1)));
  return Math.min(LLAMA_MAX_SLOTS, Math.max(3, llamaChestSlots(strength)));
}

/** 已装箱 → 返回储物数组（惰性补齐到当前强度应有的格数）；未装箱 → null。
 *  只补不裁：强度被改动/旧档格数偏多时保留既有内容（不静默丢物品）。 */
export function llamaStorage(m: Mob | null | undefined): Array<ItemStack | null> | null {
  if (!m || !m.llamaInv) return null;
  const n = llamaSlotCount(m);
  while (m.llamaInv.length < n) m.llamaInv.push(null);
  return m.llamaInv;
}

/** 装箱：仅「成年 + 未装箱（且非濒死）羊驼」通过。物品扣减由调用方负责。 */
export function equipLlamaChest(m: Mob | null | undefined): boolean {
  if (!m || m.type !== 'llama' || m.baby || m.dying !== undefined) return false;
  if (m.llamaInv) return false; // 已装箱：重复使用不重置既有内容
  m.llamaInv = new Array<ItemStack | null>(llamaSlotCount(m)).fill(null);
  return true;
}

/** 打开羊驼容器界面（复用 chest 面板；虚坐标 = 生物位置，不写世界方块）。 */
export function openLlamaInventory(m: Mob | null | undefined): boolean {
  const storage = llamaStorage(m);
  if (!m || !storage) return false;
  // blockId 0 = 非方块容器：openChest 收到外部 storage + 标题时不查上方遮挡、不做大箱合并、
  // 不切陷阱箱方块状态（关闭时也不会回写世界）。
  return openChest(m.pos.x, m.pos.y, m.pos.z, 0, storage, LLAMA_INVENTORY_TITLE);
}

/** 手持物是否为「箱子」（项目里箱子以方块 id 入物品栏，含朝向变体）。 */
function isChestItem(type: number): boolean {
  return type === CHEST || isChest(type);
}

/** 右键羊驼的统一入口（interaction 调用；返回 true = 事件已被消耗）。
 *  优先级：手持箱子且未装箱 → 装箱；手持地毯 → 交回既有骑乘逻辑；
 *  已装箱且（空手 或 潜行）→ 打开界面；其余 false。 */
export function tryUseLlama(m: Mob | null | undefined, held: ItemStack | null, sneaking: boolean): boolean {
  if (!m || m.type !== 'llama' || m.baby || m.dying !== undefined) return false;
  if (held && held.count > 0 && isChestItem(held.type) && !m.llamaInv) return equipLlamaChest(m);
  if (held && held.count > 0 && woolColorIndexOfBlock(held.type) >= 0) return false; // 地毯 → 官方骑乘装备
  if (m.llamaInv && (!held || sneaking)) return openLlamaInventory(m);
  return false;
}
