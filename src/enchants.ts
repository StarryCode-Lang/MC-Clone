/* 附魔规则 —— 纯函数、零 DOM、零渲染依赖（可被 node 契约测试直接加载）。
 *
 * 数值与结构参考 minecraft.wiki 的 Enchanting / Enchantment 词条：
 * - 附魔台界面固定 3 个选项，等级消耗 1 / 2 / 3 级（官方 lapis 消耗同为 1/2/3；
 *   本项目未生成青金石矿石，因此只消耗经验等级，不消耗青金石 —— 见 docs/minecraft-alignment.md 的边界说明）。
 * - 书架提供附魔之力：水平 ±2 格、垂直 0..+1 层，上限 15。
 * - 每个选项的「附魔等级基数」：`1 + rand(0..7) + floor(power/2) + rand(0..power)`，
 *   再按槽位修正：槽 0 → `max(1, base/3)`、槽 1 → `base*2/3 + 1`、槽 2 → `max(base, power*2)`。
 * - 物品附魔能力（enchantability）加成：`base + rand(0..e/4) + rand(0..e/4)`。
 * - 单个附魔等级：`1 + rand(0..L/2) + rand(0..L/2)`，夹到该附魔的上限；选中一条后 L 减半再选下一条。
 * 以上是对官方 Java 版 EnchantmentMenu 的等价形状实现，权重表只覆盖本项目已有的 4 种附魔。
 */
import type { ItemStack } from './types';
import {
  ITEMS, IT_AXE_D, IT_AXE_G, IT_AXE_I, IT_BOW, IT_CHESTPLATE, IT_DIAMOND_BOOTS, IT_DIAMOND_CHESTPLATE,
  IT_DIAMOND_HELMET, IT_DIAMOND_LEGGINGS, IT_GOLD_BOOTS, IT_GOLD_CHESTPLATE, IT_GOLD_HELMET, IT_GOLD_LEGGINGS,
  IT_HELMET, IT_HOE_W, IT_IRON_BOOTS, IT_IRON_LEGGINGS, IT_LEATHER_BOOTS, IT_LEATHER_CHESTPLATE,
  IT_LEATHER_HELMET, IT_LEATHER_LEGGINGS, IT_PICK_D, IT_PICK_G, IT_PICK_I, IT_PICK_S, IT_PICK_W,
  IT_SHEARS, IT_SHOVEL_D, IT_SHOVEL_G, IT_SHOVEL_I, IT_SHOVEL_S, IT_SHOVEL_W,
  IT_SWORD_D, IT_SWORD_G, IT_SWORD_I, IT_SWORD_S, IT_SWORD_W,
} from './blocks';

/* ---- 附魔 ID（写进存档的整数，只能追加）---- */
export const ENCH_SHARPNESS = 0, ENCH_EFFICIENCY = 1, ENCH_PROTECTION = 2, ENCH_UNBREAKING = 3;

export interface EnchantDef {
  id: number;
  key: string;
  zh: string;
  en: string;
  /** 最高等级 */
  max: number;
  /** 抽取权重（官方 weight：锋利/效率/保护 10、耐久 5） */
  weight: number;
  /** 可附魔的物品 kind（与 ItemDefinition.kind 对齐） */
  kinds: string[];
}

export const ENCHANTS: readonly EnchantDef[] = [
  { id: ENCH_SHARPNESS, key: 'sharpness', zh: '锋利', en: 'Sharpness', max: 5, weight: 10, kinds: ['sword', 'axe'] },
  { id: ENCH_EFFICIENCY, key: 'efficiency', zh: '效率', en: 'Efficiency', max: 5, weight: 10, kinds: ['pick', 'shovel', 'axe', 'hoe', 'shears'] },
  { id: ENCH_PROTECTION, key: 'protection', zh: '保护', en: 'Protection', max: 4, weight: 10, kinds: ['helmet', 'chestplate', 'leggings', 'boots'] },
  { id: ENCH_UNBREAKING, key: 'unbreaking', zh: '耐久', en: 'Unbreaking', max: 3, weight: 5, kinds: ['sword', 'pick', 'axe', 'shovel', 'hoe', 'shears', 'bow', 'helmet', 'chestplate', 'leggings', 'boots'] },
];
export const enchantDef = (id: number): EnchantDef | undefined => ENCHANTS.find(e => e.id === id);

/* ---- 物品附魔能力（官方 Enchanting 词条：木质 15、石质 5、铁 14、金 22、钻石 10；护甲皮革 15、铁 9、金 25、钻石 10）---- */
const ENCHANTABILITY: ReadonlyMap<number, number> = new Map<number, number>([
  // 工具（木 15 / 石 5 / 铁 14 / 金 22 / 钻石 10）
  [IT_SWORD_W, 15], [IT_PICK_W, 15], [IT_SHOVEL_W, 15], [IT_HOE_W, 15],
  [IT_SWORD_S, 5], [IT_PICK_S, 5], [IT_SHOVEL_S, 5],
  [IT_SWORD_I, 14], [IT_PICK_I, 14], [IT_AXE_I, 14], [IT_SHOVEL_I, 14],
  [IT_SWORD_G, 22], [IT_PICK_G, 22], [IT_AXE_G, 22], [IT_SHOVEL_G, 22],
  [IT_SWORD_D, 10], [IT_PICK_D, 10], [IT_AXE_D, 10], [IT_SHOVEL_D, 10],
  [IT_SHEARS, 14], [IT_BOW, 1],
  // 护甲（皮革 15 / 铁 9 / 金 25 / 钻石 10）
  [IT_LEATHER_HELMET, 15], [IT_LEATHER_CHESTPLATE, 15], [IT_LEATHER_LEGGINGS, 15], [IT_LEATHER_BOOTS, 15],
  [IT_HELMET, 9], [IT_CHESTPLATE, 9], [IT_IRON_LEGGINGS, 9], [IT_IRON_BOOTS, 9],
  [IT_GOLD_HELMET, 25], [IT_GOLD_CHESTPLATE, 25], [IT_GOLD_LEGGINGS, 25], [IT_GOLD_BOOTS, 25],
  [IT_DIAMOND_HELMET, 10], [IT_DIAMOND_CHESTPLATE, 10], [IT_DIAMOND_LEGGINGS, 10], [IT_DIAMOND_BOOTS, 10],
]);

/** 物品的附魔能力；0 = 不可附魔（方块、食物、材料等）。 */
export const enchantabilityOf = (type: number): number => ENCHANTABILITY.get(type) ?? 0;
export const isEnchantable = (type: number): boolean => enchantabilityOf(type) > 0;

/** 书架数量 → 附魔之力（官方上限 15）。 */
export const bookshelfPower = (count: number): number => Math.max(0, Math.min(15, count | 0));

/** 青金石消耗（官方：槽位 0/1/2 → 1/2/3 颗）。本项目未生成青金石矿石，因此只做展示与接口，不实际扣除。 */
export const lapisCost = (slot: number): number => Math.max(1, Math.min(3, slot + 1));

/* —— 附魔等级花费区间（官方 Enchanting table mechanics 的 Receivable enchantments 表）——
 * 某个附魔的花费落在哪一段，就取该段的等级；都不落在区间内则本次不提供该附魔。 */
const COST_RANGES: Record<number, ReadonlyArray<readonly [level: number, min: number, max: number]>> = {
  [ENCH_SHARPNESS]: [[1, 1, 11], [2, 12, 22], [3, 23, 33], [4, 34, 44], [5, 45, 65]],
  [ENCH_EFFICIENCY]: [[1, 1, 10], [2, 11, 20], [3, 21, 30], [4, 31, 40], [5, 41, 91]],
  [ENCH_PROTECTION]: [[1, 5, 12], [2, 13, 20], [3, 21, 28], [4, 29, 37]],
  [ENCH_UNBREAKING]: [[1, 5, 12], [2, 13, 20], [3, 21, 71]],
};
/** 花费 → 该附魔的等级（0 = 本次不提供）。 */
export function enchantLevelForCost(id: number, cost: number): number {
  let best = 0;
  for (const [level, min, max] of COST_RANGES[id] ?? []) if (cost >= min && cost <= max) best = Math.max(best, level);
  return best;
}

export interface EnchantRoll { id: number; level: number }
export interface EnchantOffer {
  /** 槽位 0..2 */
  slot: number;
  /** 消耗的经验等级（官方：界面显示的花费 = 槽位修正后的等级基数，玩家等级必须够） */
  cost: number;
  /** 青金石消耗（1/2/3；本项目未扣除，见文档边界） */
  lapis: number;
  /** 该选项的附魔等级基数（与 cost 相同，保留给界面与测试） */
  power: number;
  enchants: EnchantRoll[];
}

/** 读取物品上某条附魔的等级（无该附魔 = 0）。 */
export function enchLevelOf(s: ItemStack | null | undefined, id: number): number {
  const list = s?.ench;
  if (!list) return 0;
  for (let i = 0; i + 1 < list.length; i += 2) if (list[i] === id) return list[i + 1];
  return 0;
}
/** 物品上的附魔列表（[{id, level}]）。 */
export function enchantsOf(s: ItemStack | null | undefined): EnchantRoll[] {
  const out: EnchantRoll[] = [];
  const list = s?.ench;
  if (!list) return out;
  for (let i = 0; i + 1 < list.length; i += 2) out.push({ id: list[i], level: list[i + 1] });
  return out;
}
/** 把一条附魔写进物品（保留更高等级；返回是否有改动）。 */
export function setEnchant(s: ItemStack, id: number, level: number): boolean {
  const def = enchantDef(id);
  if (!def) return false;
  const lv = Math.max(1, Math.min(def.max, Math.round(level)));
  const cur = enchLevelOf(s, id);
  if (cur >= lv) return false;
  const list = s.ench ? s.ench.slice() : [];
  let replaced = false;
  for (let i = 0; i + 1 < list.length; i += 2) if (list[i] === id) { list[i + 1] = lv; replaced = true; break; }
  if (!replaced) list.push(id, lv);
  s.ench = list;
  return true;
}
/** 两件物品能否合并成同一堆：类型相同、附魔相同（工具/盔甲 count 恒为 1）。 */
export function sameItem(a: ItemStack | null | undefined, b: ItemStack | null | undefined): boolean {
  if (!a || !b) return a === b;
  if (a.type !== b.type) return false;
  const ea = a.ench ?? [], eb = b.ench ?? [];
  if (ea.length !== eb.length) return false;
  for (let i = 0; i < ea.length; i++) if (ea[i] !== eb[i]) return false;
  return true;
}

/* —— 选项生成（纯函数，随机源可注入）—— */
function weightedPick(pool: EnchantDef[], random: () => number): EnchantDef | null {
  let total = 0;
  for (const d of pool) total += d.weight;
  if (total <= 0) return null;
  let r = random() * total;
  for (const d of pool) { r -= d.weight; if (r < 0) return d; }
  return pool[pool.length - 1] ?? null;
}

/** 生成某个物品在给定书架数量下的 3 个附魔选项（不修改物品）。
 *  官方流程：先算槽位等级基数 base（= 界面上要求的花费），再加上附魔能力的小幅随机得到 eCost，
 *  按 eCost 落在哪个等级区间决定每条附魔的等级，选中一条后 eCost 减半再选下一条（最多 3 条）。 */
export function rollOffers(type: number, bookshelves: number, random: () => number = Math.random): EnchantOffer[] {
  const power = bookshelfPower(bookshelves);
  const e = enchantabilityOf(type);
  const pool = applicableEnchants(type);
  const out: EnchantOffer[] = [];
  for (let slot = 0; slot < 3; slot++) {
    const lapis = lapisCost(slot);
    if (e <= 0 || pool.length === 0) { out.push({ slot, cost: lapis, lapis, power: 0, enchants: [] }); continue; }
    let base = 1 + Math.floor(random() * 8) + (power >> 1) + Math.floor(random() * (power + 1));
    if (slot === 0) base = Math.max(1, Math.floor(base / 3));
    else if (slot === 1) base = Math.floor(base * 2 / 3) + 1;
    else base = Math.max(base, power * 2);
    // eCost = (base + 1 + 两次 rand(0..floor(enchantability/4))) × (1 ± 最多 15% 的三角分布)
    const q = Math.floor(e / 4);
    const spread = (random() + random() - 1) * 0.15;
    let eCost = Math.round((base + 1 + Math.floor(random() * (q + 1)) + Math.floor(random() * (q + 1))) * (1 + spread));
    const picked: EnchantRoll[] = [];
    while (eCost > 0 && picked.length < 3) {
      const cand = pool.filter(d => !picked.some(p => p.id === d.id) && enchantLevelForCost(d.id, eCost) > 0);
      if (cand.length === 0) break;
      const def = weightedPick(cand, random);
      if (!def) break;
      picked.push({ id: def.id, level: enchantLevelForCost(def.id, eCost) });
      eCost = Math.floor(eCost / 2);
    }
    out.push({ slot, cost: base, lapis, power: base, enchants: picked });
  }
  return out;
}

/** 物品 kind（用于判断附魔是否适用）。与 blocks.ItemDefinition.kind 同一套字符串。 */
export const kindOfItem = (type: number): string => ITEMS[type]?.kind ?? '';
export const kindsOf = (type: number): string[] => {
  const k = kindOfItem(type);
  return k ? [k] : [];
};
/** 该物品可用的附魔集合（按 kind 过滤）。 */
export function applicableEnchants(type: number): EnchantDef[] {
  const k = kindOfItem(type);
  return k ? ENCHANTS.filter(d => d.kinds.includes(k)) : [];
}

/* ---- 附魔效果（官方 Enchantment 词条）---- */
/** 效率：工具速度倍率 = 1 + 等级²（官方：正确工具的基础速度乘 1 + level²）。 */
export const efficiencyMultiplier = (level: number): number => 1 + Math.max(0, level) ** 2;
/** 锋利：额外伤害 = 0.5 × 等级 + 0.5（官方：1 + 0.5×(level−1)，即 level 1 → +1）。 */
export const sharpnessBonus = (level: number): number => (level <= 0 ? 0 : 0.5 * level + 0.5);
/** 保护：每级 4% 减伤（官方 EPF 1 点 = 4%），总和上限 80%。返回剩余伤害倍率。 */
export function protectionMultiplier(levels: readonly number[]): number {
  let epf = 0;
  for (const lv of levels) epf += Math.max(0, lv);
  return 1 - Math.min(0.8, epf * 0.04);
}
/** 耐久：每次损耗有 1/(等级+1) 的概率不扣耐久（官方：等级 I 50%、II 67%、III 75%）。 */
export const unbreakingSave = (level: number, random: () => number = Math.random): boolean =>
  level > 0 && random() < 1 / (level + 1);

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
export const romanOf = (n: number): string => ROMAN[Math.max(0, Math.min(ROMAN.length - 1, Math.round(n)))] ?? '';
/** 附魔列表 → 界面文案（「锋利 III」/「Sharpness III」）。 */
export function enchantLabel(list: readonly EnchantRoll[], en = false): string {
  return list.map(e => {
    const def = enchantDef(e.id);
    if (!def) return '';
    return `${en ? def.en : def.zh} ${romanOf(e.level)}`;
  }).filter(Boolean).join(', ');
}
/** 物品自带附魔的界面文案（无附魔 = 空串）。 */
export function itemEnchantLabel(s: ItemStack | null | undefined, en = false): string {
  return enchantLabel(enchantsOf(s), en);
}
