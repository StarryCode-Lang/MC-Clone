/* 附魔规则 —— 纯函数、零 DOM、零渲染依赖（可被 node 契约测试直接加载）。
 *
 * 数值与结构参考 minecraft.wiki 的 Enchanting / Enchantment 词条；
 * 文件末尾追加铁砧（Anvil mechanics）/ 砂轮（Grindstone）/ 材料修复（Repair）的纯函数。
 * - 附魔台界面固定 3 个选项，等级消耗 1 / 2 / 3 级（官方 lapis 消耗同为 1/2/3；
 *   2026-10-26 起青金石矿石已生成（LAPIS_ORE 251），附魔台按官方语义同时扣除等级与青金石）。
 * - 书架提供附魔之力：水平 ±2 格、垂直 0..+1 层，上限 15。
 * - 每个选项的「附魔等级基数」：`1 + rand(0..7) + floor(power/2) + rand(0..power)`，
 *   再按槽位修正：槽 0 → `max(1, base/3)`、槽 1 → `base*2/3 + 1`、槽 2 → `max(base, power*2)`。
 * - 物品附魔能力（enchantability）加成：`base + rand(0..e/4) + rand(0..e/4)`。
 * - 单个附魔等级：`1 + rand(0..L/2) + rand(0..L/2)`，夹到该附魔的上限；选中一条后 L 减半再选下一条。
 * 以上是对官方 Java 版 EnchantmentMenu 的等价形状实现，权重表只覆盖本项目已有的 4 种附魔。
 */
import type { ItemStack } from './types';
import {
  COBBLE, durabilityFor, ITEMS, IT_AXE_D, IT_AXE_G, IT_AXE_I, IT_BOW, IT_CHESTPLATE, IT_DIAMOND,
  IT_DIAMOND_BOOTS, IT_DIAMOND_CHESTPLATE, IT_DIAMOND_HELMET, IT_DIAMOND_LEGGINGS, IT_GOLD_BOOTS,
  IT_GOLD_CHESTPLATE, IT_GOLD_HELMET, IT_GOLD_INGOT, IT_GOLD_LEGGINGS, IT_HELMET, IT_HOE_W,
  IT_IRON_BOOTS, IT_IRON_INGOT, IT_IRON_LEGGINGS, IT_LEATHER, IT_LEATHER_BOOTS, IT_LEATHER_CHESTPLATE,
  IT_LEATHER_HELMET, IT_LEATHER_LEGGINGS, IT_PICK_D, IT_PICK_G, IT_PICK_I, IT_PICK_S, IT_PICK_W,
  IT_SHEARS, IT_SHOVEL_D, IT_SHOVEL_G, IT_SHOVEL_I, IT_SHOVEL_S, IT_SHOVEL_W,
  IT_SWORD_D, IT_SWORD_G, IT_SWORD_I, IT_SWORD_S, IT_SWORD_W, PLANKS,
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

/* ============================================================
   铁砧 / 砂轮（官方 Anvil mechanics / Grindstone / Repair 词条；Day1 附魔闭环）
   —— 全部为纯函数：node 契约测试（test/contracts/anvil_grindstone.ts）与
      UI 模块（src/anvil.ts、src/grindstone.ts）共用；不触碰 DOM / 音频 / 世界。
============================================================ */

/* ---- 常量（数值来源：minecraft.wiki/w/Anvil_mechanics、/w/Repair、/w/Grindstone）---- */
/** 铁砧等级花费上限：39 级；总花费 40 级及以上拒绝执行（官方 "Too Expensive!"）。 */
export const ANVIL_MAX_COST = 39;
/** 合并两件同类物品的耐久修理费：目标未满耐久时固定 2 级（官方 "This repair costs 2 levels"）。 */
export const ANVIL_REPAIR_LEVELS = 2;
/** 改名费用：1 级（官方 "renaming costs 1 level"；本项目未实现改名，见 docs 边界）。 */
export const ANVIL_RENAME_LEVELS = 1;
/** 铁砧合并耐久奖励：12% × 最大耐久（官方 "a bonus of 12% of the maximum durability"，向下取整）。 */
export const ANVIL_DURABILITY_BONUS = 0.12;
/** 砂轮合并耐久奖励：5% × 最大耐久（官方 Grindstone，向下取整）。 */
export const GRINDSTONE_DURABILITY_BONUS = 0.05;
/** 材料修复：每件材料恢复 25% × 最大耐久（官方 Repair "rounded down"），每件 1 级。 */
export const MATERIAL_REPAIR_RATIO = 0.25;

/** 铁砧附魔等级花费乘数（官方 Anvil mechanics 乘数表「from item」列：锋利/效率/保护 1、耐久 2）。 */
export const ANVIL_COST_MULTIPLIER: ReadonlyMap<number, number> = new Map<number, number>([
  [ENCH_SHARPNESS, 1], [ENCH_EFFICIENCY, 1], [ENCH_PROTECTION, 1], [ENCH_UNBREAKING, 2],
]);
/** 某条附魔在铁砧上的等级花费（官方 Java：「结果等级 × 乘数」；等级不变/取高时也照计）。 */
export const anvilEnchantCost = (id: number, level: number): number =>
  Math.max(0, Math.floor(level)) * (ANVIL_COST_MULTIPLIER.get(id) ?? 1);

/** 附魔的「最小修正附魔等级」：附魔台花费区间中该等级的下限（官方 Grindstone 经验公式的基数：
 *  锋利 V = 45、效率 V = 41、保护 IV = 29、耐久 III = 21）。 */
export function minModifiedEnchantLevel(id: number, level: number): number {
  for (const [lv, min] of COST_RANGES[id] ?? []) if (lv === level) return min;
  return 0;
}

/** 砂轮祛魔返还经验（官方 Grindstone）：Σ各条非诅咒附魔的「最小修正附魔等级」，
 *  随机返还其中的 50%–100%（向上取整）。random 可注入，契约测试用它覆盖两端点。 */
export function grindstoneXpOf(lists: ReadonlyArray<readonly number[] | undefined>, random: () => number = Math.random): number {
  let total = 0;
  for (const list of lists) {
    const l = list ?? [];
    for (let i = 0; i + 1 < l.length; i += 2) total += minModifiedEnchantLevel(l[i] ?? 0, l[i + 1] ?? 0);
  }
  if (total <= 0) return 0;
  const r = Math.max(0, Math.min(1, random()));
  return Math.ceil(total * (0.5 + 0.5 * r));
}
/** 单件物品的祛魔返还经验（grindstoneXpOf 的单物品简写）。 */
export const grindstoneXp = (ench: readonly number[] | undefined, random: () => number = Math.random): number =>
  grindstoneXpOf([ench], random);

/* ---- 扁平附魔数组（ItemStack.ench 形状 [id, level, ...]）的小工具 ---- */
const flatLevel = (list: readonly number[] | undefined, id: number): number => {
  if (!list) return 0;
  for (let i = 0; i + 1 < list.length; i += 2) if (list[i] === id) return list[i + 1] ?? 0;
  return 0;
};
const flatSet = (list: number[], id: number, level: number): void => {
  for (let i = 0; i + 1 < list.length; i += 2) if (list[i] === id) { list[i + 1] = level; return; }
  list.push(id, level);
};

export interface AnvilEnchMerge { ench: number[]; cost: number }
/** 铁砧合并附魔（官方 Java 规则，Anvil mechanics「Combining enchantments」）：
 *  - 同 id：牺牲件更高 → 取高；同级且未满级 → 等级 +1；牺牲件更低或同级已满 → 不变；
 *  - 不同 id → 直接共存（本项目仅 4 种附魔，彼此无官方互斥集合）；
 *  - 不能作用于该物品 kind 的附魔忽略（官方忽略不可用附魔）；
 *  - 花费 = 每条「结果等级 × 乘数」（Java：即使等级不变也照计）。 */
export function anvilMergeEnchants(
  target: readonly number[] | undefined,
  sacrifice: readonly number[] | undefined,
  type: number,
): AnvilEnchMerge {
  const merged = target ? target.slice() : [];
  const applicable = new Set(applicableEnchants(type).map(d => d.id));
  let cost = 0;
  const sac = sacrifice ?? [];
  for (let i = 0; i + 1 < sac.length; i += 2) {
    const id = sac[i] ?? 0;
    const lv = Math.max(1, sac[i + 1] ?? 1);
    const def = enchantDef(id);
    if (!def || !applicable.has(id)) continue;
    const cur = flatLevel(merged, id);
    let next = cur;
    if (cur < lv) next = lv;                              // 异级 → 取高
    else if (cur === lv && cur < def.max) next = cur + 1; // 同级且未满级 → +1
    const final = Math.min(def.max, next);
    flatSet(merged, id, final);
    cost += anvilEnchantCost(id, final);
  }
  return { ench: merged, cost };
}

/** 铁砧合并方案（纯计算，不改物品、不扣经验）。 */
export type AnvilPlan =
  | { tooExpensive: true; cost: number }
  | { tooExpensive: false; result: { dur: number; ench: number[] }; cost: number };

/** 铁砧方案：把 sacrifice（右格）合并进 target（左格），maxDur = 该物品的最大耐久。
 *  - 耐久 = min(最大耐久, 目标耐久 + 牺牲耐久 + ⌊12%×最大耐久⌋)（官方，封顶最大耐久）；
 *  - 花费 = 附魔花费 +（目标未满耐久 ? 2 : 0）+ priorWork；
 *  - 总花费 > 39 → { tooExpensive: true }（官方 "Too Expensive!"，创造模式由 UI 免检）；
 *  - 返回 null = 无可执行操作（类型不同 / 无耐久物品 / 目标满耐久且无附魔可并 —— 官方显示红叉）；
 *  - priorWork：官方 prior work penalty（每用一次铁砧指数累计）；本项目未在 ItemStack 上实现
 *    该字段，默认 0，参数预留给后续批次（见 docs/minecraft-alignment.md 边界）。 */
export function anvilPlan(
  target: ItemStack | null | undefined,
  sacrifice: ItemStack | null | undefined,
  maxDur: number,
  priorWork = 0,
): AnvilPlan | null {
  if (!target || !sacrifice || target.type !== sacrifice.type) return null;
  if (!Number.isFinite(maxDur) || maxDur <= 0) return null; // 铁砧合并只对有耐久的物品有效
  const tDur = Math.max(0, Math.min(maxDur, target.dur ?? maxDur));
  const sDur = Math.max(0, Math.min(maxDur, sacrifice.dur ?? maxDur));
  const { ench, cost: enchCost } = anvilMergeEnchants(target.ench, sacrifice.ench, target.type);
  const repairCost = tDur < maxDur ? ANVIL_REPAIR_LEVELS : 0;
  if (repairCost === 0 && enchCost === 0) return null; // 满耐久且无附魔可并：官方拒绝
  const cost = enchCost + repairCost + Math.max(0, Math.floor(priorWork));
  const dur = Math.min(maxDur, tDur + sDur + Math.floor(maxDur * ANVIL_DURABILITY_BONUS));
  if (cost > ANVIL_MAX_COST) return { tooExpensive: true, cost };
  return { tooExpensive: false, result: { dur, ench }, cost };
}

/** 材料修复表（官方 Repair 词条：工具/盔甲用其制造材质修复；弓、剪刀、钓竿没有材料修复，
 *  只能与同类合并）。键 = 工具/盔甲物品，值 = 对应材料物品。 */
export const REPAIR_MATERIALS: ReadonlyMap<number, number> = new Map<number, number>([
  // 木质工具 → 木板；石质工具 → 圆石
  [IT_SWORD_W, PLANKS], [IT_PICK_W, PLANKS], [IT_SHOVEL_W, PLANKS], [IT_HOE_W, PLANKS],
  [IT_SWORD_S, COBBLE], [IT_PICK_S, COBBLE], [IT_SHOVEL_S, COBBLE],
  // 铁质 → 铁锭
  [IT_SWORD_I, IT_IRON_INGOT], [IT_PICK_I, IT_IRON_INGOT], [IT_AXE_I, IT_IRON_INGOT], [IT_SHOVEL_I, IT_IRON_INGOT],
  [IT_HELMET, IT_IRON_INGOT], [IT_CHESTPLATE, IT_IRON_INGOT], [IT_IRON_LEGGINGS, IT_IRON_INGOT], [IT_IRON_BOOTS, IT_IRON_INGOT],
  // 金质 → 金锭
  [IT_SWORD_G, IT_GOLD_INGOT], [IT_PICK_G, IT_GOLD_INGOT], [IT_AXE_G, IT_GOLD_INGOT], [IT_SHOVEL_G, IT_GOLD_INGOT],
  [IT_GOLD_HELMET, IT_GOLD_INGOT], [IT_GOLD_CHESTPLATE, IT_GOLD_INGOT], [IT_GOLD_LEGGINGS, IT_GOLD_INGOT], [IT_GOLD_BOOTS, IT_GOLD_INGOT],
  // 钻石质 → 钻石
  [IT_SWORD_D, IT_DIAMOND], [IT_PICK_D, IT_DIAMOND], [IT_AXE_D, IT_DIAMOND], [IT_SHOVEL_D, IT_DIAMOND],
  [IT_DIAMOND_HELMET, IT_DIAMOND], [IT_DIAMOND_CHESTPLATE, IT_DIAMOND], [IT_DIAMOND_LEGGINGS, IT_DIAMOND], [IT_DIAMOND_BOOTS, IT_DIAMOND],
  // 皮革甲 → 皮革
  [IT_LEATHER_HELMET, IT_LEATHER], [IT_LEATHER_CHESTPLATE, IT_LEATHER], [IT_LEATHER_LEGGINGS, IT_LEATHER], [IT_LEATHER_BOOTS, IT_LEATHER],
]);
/** 物品对应的修复材料（无 = null，如剪刀/弓/钓竿与一切材料/方块）。 */
export const repairMaterialOf = (type: number): number | null => REPAIR_MATERIALS.get(type) ?? null;

/** 铁砧材料修复方案（纯计算，不改物品、不扣经验）。 */
export type AnvilMaterialPlan =
  | { tooExpensive: true; cost: number; units: number }
  | { tooExpensive: false; result: { dur: number }; cost: number; units: number };

/** 铁砧材料修复（官方 Repair / Anvil mechanics）：每件材料恢复 ⌊25%×最大耐久⌋、花费 1 级；
 *  一次点击消耗「补满所需的最少件数」（不超过第二格现有件数，部分修复用光所有件数）。
 *  附魔保留（官方：与砂轮不同，铁砧修复保留甚至提升附魔）。
 *  返回 null = 不可修复（无耐久 / 非对应材料 / 已满耐久 / 无可用材料件）。 */
export function anvilMaterialPlan(
  target: ItemStack | null | undefined,
  materialType: number,
  availableUnits: number,
  maxDur: number,
  priorWork = 0,
): AnvilMaterialPlan | null {
  if (!target || !Number.isFinite(maxDur) || maxDur <= 0) return null;
  if (REPAIR_MATERIALS.get(target.type) !== materialType) return null;
  const dur = Math.max(0, Math.min(maxDur, target.dur ?? maxDur));
  const missing = maxDur - dur;
  const perUnit = Math.max(1, Math.floor(maxDur * MATERIAL_REPAIR_RATIO));
  if (missing <= 0) return null; // 满耐久无需修复
  const units = Math.min(Math.ceil(missing / perUnit), Math.max(0, Math.floor(availableUnits)));
  if (units <= 0) return null;
  const cost = units + Math.max(0, Math.floor(priorWork)); // 每件材料 1 级
  if (cost > ANVIL_MAX_COST) return { tooExpensive: true, cost, units };
  return { tooExpensive: false, result: { dur: Math.min(maxDur, dur + units * perUnit) }, cost, units };
}

/** 砂轮方案（纯计算；官方 Grindstone：全程免费、不耗等级、重置 prior work penalty）。 */
export interface GrindstonePlan {
  /** 结果物品（永远无附魔；count = 1）。 */
  result: { type: number; count: number; dur?: number };
  /** 取出结果时返还的经验点（官方公式；无可祛附魔 = 0）。 */
  xp: number;
}

/** 砂轮方案（官方 Grindstone 词条）：
 *  - b 为同类物品：合并耐久 = min(最大, a + b + ⌊5%×最大⌋)，结果永远无附魔（官方 "Output is a
 *    non-enchanted item"）；任一输入带附魔时按 50%–100%（向上取整）公式返还经验（两件一起计），
 *    两件都无附魔 → 修理不给经验；
 *  - 只放一件：带附魔 → 祛魔副本（耐久不变）并返经验；无附魔 → 官方显示红叉，返回 null。
 *  返回 null = 无可执行操作。诅咒类附魔本项目不存在（无需排除）。 */
export function grindstonePlan(
  a: ItemStack | null | undefined,
  b: ItemStack | null | undefined,
  random: () => number = Math.random,
): GrindstonePlan | null {
  if (!a) return null;
  const enchA = a.ench ?? [];
  if (b && b.type === a.type) {
    const maxDur = durabilityFor(a.type);
    if (maxDur <= 0) return null; // 无耐久物品（书等）不能在砂轮上合并
    const aDur = Math.max(0, Math.min(maxDur, a.dur ?? maxDur));
    const bDur = Math.max(0, Math.min(maxDur, b.dur ?? maxDur));
    const dur = Math.min(maxDur, aDur + bDur + Math.floor(maxDur * GRINDSTONE_DURABILITY_BONUS));
    const xp = (enchA.length > 0 || (b.ench !== undefined && b.ench.length > 0))
      ? grindstoneXpOf([enchA, b.ench], random) : 0;
    return { result: { type: a.type, count: 1, dur }, xp };
  }
  if (enchA.length === 0) return null; // 单件无附魔：官方拒绝（红叉）
  const maxDur = durabilityFor(a.type);
  const result: { type: number; count: number; dur?: number } = { type: a.type, count: 1 };
  if (maxDur > 0) result.dur = Math.max(0, Math.min(maxDur, a.dur ?? maxDur)); // 祛魔保留原耐久
  return { result, xp: grindstoneXpOf([enchA], random) };
}
