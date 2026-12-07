/* 附魔规则 —— 纯函数、零 DOM、零渲染依赖（可被 node 契约测试直接加载）。
 *
 * 数值与结构参考 minecraft.wiki 的 Enchanting / Enchantment 词条；
 * 文件末尾追加铁砧（Anvil mechanics）/ 砂轮（Grindstone）/ 材料修复（Repair）的纯函数。
 * Day3 追加：时运 / 精准采集 / 抢夺 / 经验修补的注册表与互斥组、附魔书（Enchanted Book）、
 * 铁砧应用附魔书（anvilEnchantedBookPlan）。本批官方依据页面：
 *   /w/Fortune /w/Silk_Touch /w/Looting /w/Mending /w/Enchanted_Book
 *   /w/Enchanting /w/Enchanting_table_mechanics /w/Enchanting/Levels /w/Anvil_mechanics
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
import { MAX_ENCH_ENTRIES } from './ench_limits.ts';
import {
  COBBLE, durabilityFor, ITEMS, IT_AXE_D, IT_AXE_G, IT_AXE_I, IT_AXE_S, IT_AXE_W, IT_BOW, IT_BOOK, IT_CHESTPLATE,
  IT_DIAMOND, IT_COPPER_INGOT, IT_SPEAR_C, IT_SPEAR_D, IT_SPEAR_G, IT_SPEAR_I, IT_SPEAR_N, IT_SPEAR_S, IT_SPEAR_W,
  IT_DIAMOND_BOOTS, IT_DIAMOND_CHESTPLATE, IT_DIAMOND_HELMET, IT_DIAMOND_LEGGINGS, IT_ENCH_BOOK, IT_GOLD_BOOTS,
  IT_GOLD_CHESTPLATE, IT_GOLD_HELMET, IT_GOLD_INGOT, IT_GOLD_LEGGINGS, IT_HELMET, IT_HOE_D, IT_HOE_G, IT_HOE_I,
  IT_HOE_S, IT_HOE_W,
  IT_IRON_BOOTS, IT_IRON_INGOT, IT_IRON_LEGGINGS, IT_LEATHER, IT_LEATHER_BOOTS, IT_LEATHER_CHESTPLATE,
  IT_LEATHER_HELMET, IT_LEATHER_LEGGINGS, IT_PICK_D, IT_PICK_G, IT_PICK_I, IT_PICK_S, IT_PICK_W,
  IT_ROD, IT_SHEARS, IT_SHIELD, IT_SHOVEL_D, IT_SHOVEL_G, IT_SHOVEL_I, IT_SHOVEL_S, IT_SHOVEL_W,
  IT_CROSSBOW, IT_SWORD_D, IT_SWORD_G, IT_SWORD_I, IT_SWORD_S, IT_SWORD_W, IT_TRIDENT, PLANKS, IT_MACE,
  // R86 第8波：铜质装备 / 锁链盔甲（附魔能力：铜工具 13 / 铜护甲 8 / 锁链 12）
  IT_SWORD_C, IT_PICK_C, IT_AXE_C, IT_SHOVEL_C, IT_HOE_C,
  IT_COPPER_HELMET, IT_COPPER_CHESTPLATE, IT_COPPER_LEGGINGS, IT_COPPER_BOOTS,
  IT_CHAINMAIL_HELMET, IT_CHAINMAIL_CHESTPLATE, IT_CHAINMAIL_LEGGINGS, IT_CHAINMAIL_BOOTS,
} from './blocks';

/* ---- 附魔 ID（写进存档的整数，只能追加）----
 * Day3 追加：时运 / 精准采集 / 抢夺 / 经验修补。
 * 官方依据：minecraft.wiki/w/Enchantment、/w/Fortune、/w/Silk_Touch、/w/Looting、/w/Mending。 */
export const ENCH_SHARPNESS = 0, ENCH_EFFICIENCY = 1, ENCH_PROTECTION = 2, ENCH_UNBREAKING = 3;
export const ENCH_FORTUNE = 4, ENCH_SILK_TOUCH = 5, ENCH_LOOTING = 6, ENCH_MENDING = 7;
/* Day15+24 追加（战斗与保护；官方依据 minecraft.wiki/w/Enchanting/Levels，2026-10-27 实抓）。 */
export const ENCH_FIRE_ASPECT = 8, ENCH_KNOCKBACK = 9, ENCH_POWER = 10, ENCH_PUNCH = 11, ENCH_FLAME = 12;
export const ENCH_PROTECTION_F = 13, ENCH_PROTECTION_B = 14, ENCH_PROTECTION_P = 15;
export const ENCH_FEATHER_FALL = 16, ENCH_RESPIRATION = 17;
/* 第三轮 D63 追加（钓鱼竿；官方依据 minecraft.wiki/w/Lure、/w/Luck_of_the_Sea，2026-10-31 实抓）：
 * 两者均 max III / weight 2 / 主物品钓鱼竿；花费区间（Enchanting/Levels 表）：15–65 / 24–74 / 33–83。 */
export const ENCH_LURE = 18, ENCH_LUCK_OF_SEA = 19;
/* D89 追加（弩；官方依据 minecraft.wiki/w/Quick_Charge、/w/Multishot、/w/Piercing，2026-11 实抓）：
 * 快速装填 max III / weight 5；多重射击 max I / weight 2；穿透 max IV / weight 10。
 * 官方 Multishot 与 Piercing 互斥（"Multishot and Piercing are mutually exclusive"）。 */
export const ENCH_QUICK_CHARGE = 20, ENCH_MULTISHOT = 21, ENCH_PIERCING = 22;
/* 第四轮 D104 追加（三叉戟；官方依据 minecraft.wiki/w/Loyalty：max III / weight 2 / 主物品三叉戟）：
 * 投出后自动飞回主人手中，等级越高回飞越快（本项目回飞速度 12 + 2×等级）。 */
export const ENCH_LOYALTY = 23;
export const ENCH_CHANNELING = 24; // R7-C D209 官方 Channeling（引雷）：雷暴中三叉戟命中触发闪电
export const ENCH_THORNS = 25; // R10-E D293 官方 Thorns（荆棘）：护甲反伤
export const ENCH_SMITE = 26;     // R12-D D351 官方 Smite（亡灵杀手）：对亡灵 +2.5×级
export const ENCH_BANE = 27;      // R12-D D352 官方 Bane of Arthropods（节肢杀手）：对节肢 +2.5×级
export const ENCH_IMPALING = 28;  // R12-D D353 官方 Impaling（穿刺）：三叉戟对水生 +2.5×级
export const ENCH_BINDING = 29;   // R12-E D355 官方 Curse of Binding（绑定诅咒）：穿上不可脱下（宝物级）
export const ENCH_VANISHING = 30; // R12-E D356 官方 Curse of Vanishing（消失诅咒）：死亡时物品销毁（宝物级）
export const ENCH_SWEEPING = 31, ENCH_DEPTH_STRIDER = 32, ENCH_RIPTIDE = 33; // R36（D1003-1032）附魔 III
export const ENCH_FROST_WALKER = 34, ENCH_SWIFT_SNEAK = 35, ENCH_SOUL_SPEED = 36; // R39-F 附魔 III 续（官方 Frost Walker/Swift Sneak/Soul Speed）
export const ENCH_INFINITY = 37, ENCH_AQUA_AFFINITY = 38; // R79 快赢补丁：无限（弓）+ 水下速掘（头盔）
/* 第16波：重锤专属附魔（官方 /w/Density /w/Breach /w/Wind_Burst，2026-11-21 抓取）：
 *   Density 致密 max III / weight 5；Breach 破甲 max IV / weight 2；Wind Burst 风爆 max III / weight 1。
 *   官方法三者互斥（mace exclusive set）；风爆为宝物级——本项目为可玩性按附魔台可抽，边界见 alignment。 */
export const ENCH_DENSITY = 39, ENCH_BREACH = 40, ENCH_WIND_BURST = 41;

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
  { id: ENCH_SHARPNESS, key: 'sharpness', zh: '锋利', en: 'Sharpness', max: 5, weight: 10, kinds: ['sword', 'axe', 'spear'] }, // 第5波：矛可附（官方 /w/Spear）
  { id: ENCH_EFFICIENCY, key: 'efficiency', zh: '效率', en: 'Efficiency', max: 5, weight: 10, kinds: ['pick', 'shovel', 'axe', 'hoe', 'shears'] },
  { id: ENCH_PROTECTION, key: 'protection', zh: '保护', en: 'Protection', max: 4, weight: 10, kinds: ['helmet', 'chestplate', 'leggings', 'boots'] },
  { id: ENCH_UNBREAKING, key: 'unbreaking', zh: '耐久', en: 'Unbreaking', max: 3, weight: 5, kinds: ['sword', 'pick', 'axe', 'shovel', 'hoe', 'shears', 'bow', 'rod', 'crossbow', 'shield', 'trident', 'spear', 'mace', 'helmet', 'chestplate', 'leggings', 'boots'] }, // 第5波：+矛 // 第16波：+重锤
  // 时运：镐/锹/斧/锄（官方 primary: Pickaxe/Shovel/Axe/Hoe）；上限 III、权重 2。
  { id: ENCH_FORTUNE, key: 'fortune', zh: '时运', en: 'Fortune', max: 3, weight: 2, kinds: ['pick', 'shovel', 'axe', 'hoe'] },
  // 精准采集：同上四种工具（Shears 仅基岩版可经书获得，不纳入）；上限 I、权重 1。
  { id: ENCH_SILK_TOUCH, key: 'silkTouch', zh: '精准采集', en: 'Silk Touch', max: 1, weight: 1, kinds: ['pick', 'shovel', 'axe', 'hoe'] },
  // 抢夺：剑（官方 primary: Sword）；上限 III、权重 2。
  { id: ENCH_LOOTING, key: 'looting', zh: '抢夺', en: 'Looting', max: 3, weight: 2, kinds: ['sword', 'spear'] }, // 第5波：矛可附
  // 经验修补：一切有耐久的物品（官方 "any item with durability"）；上限 I、权重 2。
  // R75 复核：消费端已实现（Day3）——experience.addXp 入账前每 1 点经验修 2 点耐久，
  // 快捷栏数据经 registerMendingSource 晚绑定（anvil.ts 注册 live 快捷栏）；r75_r76.ts 契约行为级锁定。
  { id: ENCH_MENDING, key: 'mending', zh: '经验修补', en: 'Mending', max: 1, weight: 2,
    kinds: ['sword', 'pick', 'axe', 'shovel', 'hoe', 'shears', 'bow', 'rod', 'crossbow', 'shield', 'trident', 'spear', 'mace', 'helmet', 'chestplate', 'leggings', 'boots'] }, // 第5波：+矛 // 第16波：+重锤
  // —— Day15+24 战斗附魔 ——
  { id: ENCH_FIRE_ASPECT, key: 'fireAspect', zh: '火附加', en: 'Fire Aspect', max: 2, weight: 2, kinds: ['sword', 'spear'] }, // 第5波：矛可附
  { id: ENCH_KNOCKBACK, key: 'knockback', zh: '击退', en: 'Knockback', max: 2, weight: 5, kinds: ['sword', 'spear'] }, // 第5波：矛可附
  { id: ENCH_POWER, key: 'power', zh: '力量', en: 'Power', max: 5, weight: 10, kinds: ['bow'] },
  { id: ENCH_PUNCH, key: 'punch', zh: '冲击', en: 'Punch', max: 2, weight: 2, kinds: ['bow'] },
  { id: ENCH_FLAME, key: 'flame', zh: '火矢', en: 'Flame', max: 1, weight: 2, kinds: ['bow'] },
  // —— 保护系（与「保护」四选一，见 ENCH_EXCLUSIVE_GROUPS）——
  { id: ENCH_PROTECTION_F, key: 'fireProtection', zh: '防火', en: 'Fire Protection', max: 4, weight: 5, kinds: ['helmet', 'chestplate', 'leggings', 'boots'] },
  { id: ENCH_PROTECTION_B, key: 'blastProtection', zh: '爆炸保护', en: 'Blast Protection', max: 4, weight: 5, kinds: ['helmet', 'chestplate', 'leggings', 'boots'] },
  { id: ENCH_PROTECTION_P, key: 'projectileProtection', zh: '弹射物保护', en: 'Projectile Protection', max: 4, weight: 5, kinds: ['helmet', 'chestplate', 'leggings', 'boots'] },
  { id: ENCH_FEATHER_FALL, key: 'featherFalling', zh: '摔落缓冲', en: 'Feather Falling', max: 4, weight: 5, kinds: ['boots'] },
  { id: ENCH_RESPIRATION, key: 'respiration', zh: '水下呼吸', en: 'Respiration', max: 3, weight: 2, kinds: ['helmet'] },
  // —— D63 钓鱼竿附魔（官方 1.9+：饵钓只减等待不改战利品比例）——
  { id: ENCH_LURE, key: 'lure', zh: '饵钓', en: 'Lure', max: 3, weight: 2, kinds: ['rod'] },
  { id: ENCH_LUCK_OF_SEA, key: 'luckOfTheSea', zh: '海之眷顾', en: 'Luck of the Sea', max: 3, weight: 2, kinds: ['rod'] },
  // —— D89 弩附魔（官方 Quick Charge / Multishot / Piercing，2026-11 实抓）——
  { id: ENCH_QUICK_CHARGE, key: 'quickCharge', zh: '快速装填', en: 'Quick Charge', max: 3, weight: 5, kinds: ['crossbow'] },
  { id: ENCH_MULTISHOT, key: 'multishot', zh: '多重射击', en: 'Multishot', max: 1, weight: 2, kinds: ['crossbow'] },
  { id: ENCH_PIERCING, key: 'piercing', zh: '穿透', en: 'Piercing', max: 4, weight: 10, kinds: ['crossbow'] },
  // —— 第四轮 D104 三叉戟附魔（官方 /w/Loyalty：max III / weight 2 / 主物品三叉戟）——
  { id: ENCH_LOYALTY, key: 'loyalty', zh: '忠诚', en: 'Loyalty', max: 3, weight: 2, kinds: ['trident'] },
  { id: ENCH_CHANNELING, key: 'channeling', zh: '引雷', en: 'Channeling', max: 1, weight: 1, kinds: ['trident'] }, // R7-C D209
  // —— R10-E D293 荆棘（官方 /w/Thorns：max III / weight 1 / 四护甲位；反伤 15%×(级+1) 概率反弹 1–4 点）——
  { id: ENCH_THORNS, key: 'thorns', zh: '荆棘', en: 'Thorns', max: 3, weight: 1, kinds: ['helmet', 'chestplate', 'leggings', 'boots'] },
  // —— R12-D（D351-353）目标伤害附魔三连（官方 /w/Smite、/w/Bane_of_Arthropods、/w/Impaling）——
  { id: ENCH_SMITE, key: 'smite', zh: '亡灵杀手', en: 'Smite', max: 5, weight: 1, kinds: ['sword', 'axe', 'spear'] }, // 第5波：矛可附
  { id: ENCH_BANE, key: 'baneOfArthropods', zh: '节肢杀手', en: 'Bane of Arthropods', max: 5, weight: 1, kinds: ['sword', 'axe', 'spear'] }, // 第5波：矛可附
  { id: ENCH_IMPALING, key: 'impaling', zh: '穿刺', en: 'Impaling', max: 5, weight: 2, kinds: ['trident'] },
  // —— R12-E（D355-356）诅咒（宝物级，仅铁砧附魔书途径）——
  // R75 复核：诅咒消费端均已实现——绑定诅咒 armor.takeArmorItem 返回 null（穿上不可脱下，
  // 死亡才解除）；消失诅咒 survival 死亡掉落链清格不掉落（快捷栏 + 盔甲两路）。r75_r76.ts 契约锁定注册。
  { id: ENCH_BINDING, key: 'bindingCurse', zh: '绑定诅咒', en: 'Curse of Binding', max: 1, weight: 1, kinds: ['helmet', 'chestplate', 'leggings', 'boots'] },
  { id: ENCH_VANISHING, key: 'vanishingCurse', zh: '消失诅咒', en: 'Curse of Vanishing', max: 1, weight: 1, kinds: ['sword', 'pick', 'axe', 'shovel', 'hoe', 'bow', 'rod', 'crossbow', 'shield', 'trident', 'spear', 'mace', 'helmet', 'chestplate', 'leggings', 'boots'] }, // 第5波：+矛 // 第16波：+重锤
  // —— R36（D1003-1032）附魔 III（官方 /w/Sweeping_Edge、/w/Depth_Strider、/w/Riptide）——
  { id: ENCH_SWEEPING, key: 'sweepingEdge', zh: '横扫之刃', en: 'Sweeping Edge', max: 3, weight: 2, kinds: ['sword'] }, // 第5波译名校准：官方简体中文译名「横扫之刃」
  { id: ENCH_DEPTH_STRIDER, key: 'depthStrider', zh: '深海探索者', en: 'Depth Strider', max: 3, weight: 2, kinds: ['boots'] },
  { id: ENCH_RIPTIDE, key: 'riptide', zh: '激流', en: 'Riptide', max: 3, weight: 2, kinds: ['trident'] },
  // —— R39-F 附魔 III 续（官方 /w/Frost_Walker、/w/Swift_Sneak、/w/Soul_Speed）——
  { id: ENCH_FROST_WALKER, key: 'frostWalker', zh: '冰霜行者', en: 'Frost Walker', max: 2, weight: 1, kinds: ['boots'] },
  { id: ENCH_SWIFT_SNEAK, key: 'swiftSneak', zh: '迅捷潜行', en: 'Swift Sneak', max: 3, weight: 1, kinds: ['leggings'] }, // 第5波译名校准：官方简体中文「迅捷潜行」
  { id: ENCH_SOUL_SPEED, key: 'soulSpeed', zh: '灵魂疾行', en: 'Soul Speed', max: 3, weight: 1, kinds: ['boots'] },
  // R79 快赢补丁（官方 /w/Enchantment 摘要表，2026-11-21 实抓）：
  //   无限 Infinity：弓、上限 I、权重 1——「Prevents consumption of arrows, but not spectral arrows
  //   or tipped arrows」（普通箭不消耗，药水箭仍消耗）；与经验修补互斥（Incompatibilities: Mending）。
  //   消费端 interaction.fireHeldBow（有无限弓时：普通箭不消耗 / 无箭也可射出普通箭）。
  { id: ENCH_INFINITY, key: 'infinity', zh: '无限', en: 'Infinity', max: 1, weight: 1, kinds: ['bow'] },
  //   水下速掘 Aqua Affinity：头盔、上限 I、权重 2——「Removes the mining speed reduction that
  //   occurs when underwater」（水下挖掘不乘 ×5 惩罚）；消费端 interaction 挖掘路径（armor.aquaAffinityLevel）。
  { id: ENCH_AQUA_AFFINITY, key: 'aquaAffinity', zh: '水下速掘', en: 'Aqua Affinity', max: 1, weight: 2, kinds: ['helmet'] },
  // —— 第16波 重锤三附魔（官方 /w/Density /w/Breach /w/Wind_Burst）——
  { id: ENCH_DENSITY, key: 'density', zh: '致密', en: 'Density', max: 3, weight: 5, kinds: ['mace'] },
  { id: ENCH_BREACH, key: 'breach', zh: '破甲', en: 'Breach', max: 4, weight: 2, kinds: ['mace'] },
  { id: ENCH_WIND_BURST, key: 'windBurst', zh: '风爆', en: 'Wind Burst', max: 3, weight: 1, kinds: ['mace'] },
  // R63 复核：灵魂疾行/迅捷潜行注册已实现（R39-F，max III/weight 1/靴子·护腿 + COST_RANGES 三档费用）。
  // 第5波消费端接线完成：灵魂疾行（player 灵魂沙上方移速 + 靴子磨损）、迅捷潜行（潜行移速）、
  // 冰霜行者（水面结冰）——纯数值公式见下方 soulSpeedFactor / swiftSneakFactor / frostWalkerRadius。
  // 宝物级校准：两者均入 TREASURE_ENCHANTS（官方附魔台不可得，见上方注释）。
];
export const enchantDef = (id: number): EnchantDef | undefined => ENCHANTS.find(e => e.id === id);

/** 官方「宝藏级」附魔（Treasure，minecraft.wiki/w/Enchanting）：不能从附魔台抽出（也不出现在
 *  Receivable enchantments 表中），只能经铁砧应用附魔书、战利品等途径获得。经验修补在此列。
 *  本项目暂无战利品箱子 / 村民交易来源，经验修补的唯一入口 = 创造物品库取附魔书 → 铁砧应用
 *  （见交付报告「集成遗留项」）。rollOffers 抽取池会跳过本集合中的附魔。
 *  第5波校准：迅捷潜行（/w/Swift_Sneak "Primary items: None"——附魔台不可得，只能古遗迹 loot
 *  附魔书）、灵魂疾行（/w/Soul_Speed 明确 "Soul Speed is a treasure enchantment"，本项目唯一
 *  入口同为创造附魔书 → 铁砧；官方猪灵以物易物本项目无此来源，边界见 alignment）。
 *  冰霜行者非宝物（官方可附魔台，r75 契约锁定）。 */
export const TREASURE_ENCHANTS: ReadonlySet<number> = new Set<number>([
  ENCH_MENDING, ENCH_BINDING, ENCH_VANISHING, ENCH_SWIFT_SNEAK, ENCH_SOUL_SPEED,
]);
/** 诅咒类附魔（官方 Curses）：砂轮不祛除（/w/Grindstone "removes all enchantments, except
 *  for curses, from items"），返还经验只按非诅咒附魔计。 */
export const CURSE_ENCHANTS: ReadonlySet<number> = new Set<number>([ENCH_BINDING, ENCH_VANISHING]);
export const isCurse = (id: number): boolean => CURSE_ENCHANTS.has(id);

/** 官方互斥组（minecraft.wiki/w/Enchantment 的 Incompatibilities）：同组附魔不能共存于同一物品。
 *  - 时运 ↔ 精准采集（官方；命令强加同持时精准优先，本注册表在抽取/合并两条写入路径都拦截）。
 *  - 结构预留：后续批次的保护类互斥（保护/防火/爆炸保护/弹射物保护四选一）只需往新组里加 id；
 *    锋利/亡灵杀手/节肢杀手同理。组与组之间不互斥，同组内两两互斥。 */
export const ENCH_EXCLUSIVE_GROUPS: ReadonlyArray<readonly number[]> = [
  [ENCH_FORTUNE, ENCH_SILK_TOUCH],
  // 保护类四选一（官方 Incompatibilities：Protection / Fire / Blast / Projectile 互斥）
  [ENCH_PROTECTION, ENCH_PROTECTION_F, ENCH_PROTECTION_B, ENCH_PROTECTION_P],
  // D89：多重射击 ↔ 穿透（官方 Multishot 词条："Multishot and Piercing are mutually exclusive"）
  [ENCH_MULTISHOT, ENCH_PIERCING],
  // R12-D 官方：锋利 ↔ 亡灵杀手 ↔ 节肢杀手 三选一（组只在尾部追加，既有索引不变）
  [ENCH_SHARPNESS, ENCH_SMITE, ENCH_BANE],
  // R36 官方：激流 ↔ 忠诚 ↔ 引雷（/w/Riptide exclusive_set）
  [ENCH_RIPTIDE, ENCH_LOYALTY, ENCH_CHANNELING],
  // R79 官方：无限 ↔ 经验修补（/w/Enchantment Infinity 行 Incompatibilities: Mending）
  [ENCH_INFINITY, ENCH_MENDING],
  // 第16波 官方 /w/Mace：Density ↔ Breach ↔ Wind Burst 三选一
  [ENCH_DENSITY, ENCH_BREACH, ENCH_WIND_BURST],
];
/** 两条附魔是否互斥（同一物品上不能共存）。 */
export function enchantsConflict(a: number, b: number): boolean {
  if (a === b) return false;
  return ENCH_EXCLUSIVE_GROUPS.some(g => g.includes(a) && g.includes(b));
}

/* ---- 物品附魔能力（官方 Enchanting 词条：木质 15、石质 5、铁 14、金 22、钻石 10；护甲皮革 15、铁 9、金 25、钻石 10）---- */
const ENCHANTABILITY: ReadonlyMap<number, number> = new Map<number, number>([
  // 工具（木 15 / 石 5 / 铁 14 / 金 22 / 钻石 10）
  [IT_SWORD_W, 15], [IT_PICK_W, 15], [IT_SHOVEL_W, 15], [IT_HOE_W, 15],
  [IT_AXE_W, 15], // 第5波：木斧（官方附魔能力 15）
  [IT_SWORD_S, 5], [IT_PICK_S, 5], [IT_SHOVEL_S, 5], [IT_AXE_S, 5], [IT_HOE_S, 5], // 第5波：石斧/石锄 5
  [IT_SWORD_I, 14], [IT_PICK_I, 14], [IT_AXE_I, 14], [IT_SHOVEL_I, 14], [IT_HOE_I, 14], // 第5波：铁锄 14
  [IT_SWORD_G, 22], [IT_PICK_G, 22], [IT_AXE_G, 22], [IT_SHOVEL_G, 22], [IT_HOE_G, 22], // 第5波：金锄 22
  [IT_SWORD_D, 10], [IT_PICK_D, 10], [IT_AXE_D, 10], [IT_SHOVEL_D, 10], [IT_HOE_D, 10], // 第5波：钻石锄 10
  // R86 铜质装备（官方 Copper Sword/Pickaxe/Axe/Shovel/Hoe Enchantability 13；铜护甲 8）
  [IT_SWORD_C, 13], [IT_PICK_C, 13], [IT_AXE_C, 13], [IT_SHOVEL_C, 13], [IT_HOE_C, 13],
  [IT_COPPER_HELMET, 8], [IT_COPPER_CHESTPLATE, 8], [IT_COPPER_LEGGINGS, 8], [IT_COPPER_BOOTS, 8],
  // 第5波矛（官方 /w/Spear stat 表材质族近似：木 15/石 5/铜 13/铁 14/金 22/钻·合金 10）
  [IT_SPEAR_W, 15], [IT_SPEAR_S, 5], [IT_SPEAR_C, 13], [IT_SPEAR_I, 14], [IT_SPEAR_G, 22], [IT_SPEAR_D, 10], [IT_SPEAR_N, 10],
  [IT_SHEARS, 14], [IT_BOW, 1],
  // 弩：附魔能力 1（官方 Crossbow 词条 "Enchantability: 1"；D89）
  [IT_CROSSBOW, 1],
  // 三叉戟：附魔能力 10（官方 Trident Enchantability = 10；D104）
  [IT_TRIDENT, 10],
  // 重锤：附魔能力 15（官方 /w/Mace Enchantability = 15；第16波）
  [IT_MACE, 15],
  // 钓鱼竿：附魔能力 1（官方与弓同为 1；D63）
  [IT_ROD, 1],
  // 盾牌：附魔能力 1（官方 Shield Enchantability = 1；D95）
  [IT_SHIELD, 1],
  // 护甲（皮革 15 / 铁 9 / 金 25 / 钻石 10）
  [IT_LEATHER_HELMET, 15], [IT_LEATHER_CHESTPLATE, 15], [IT_LEATHER_LEGGINGS, 15], [IT_LEATHER_BOOTS, 15],
  [IT_HELMET, 9], [IT_CHESTPLATE, 9], [IT_IRON_LEGGINGS, 9], [IT_IRON_BOOTS, 9],
  [IT_CHAINMAIL_HELMET, 12], [IT_CHAINMAIL_CHESTPLATE, 12], [IT_CHAINMAIL_LEGGINGS, 12], [IT_CHAINMAIL_BOOTS, 12], // R86 官方 Chainmail 12
  [IT_GOLD_HELMET, 25], [IT_GOLD_CHESTPLATE, 25], [IT_GOLD_LEGGINGS, 25], [IT_GOLD_BOOTS, 25],
  [IT_DIAMOND_HELMET, 10], [IT_DIAMOND_CHESTPLATE, 10], [IT_DIAMOND_LEGGINGS, 10], [IT_DIAMOND_BOOTS, 10],
  // 书：附魔能力 1（官方 Enchantability 表 Book = 1；因此一次附魔几乎没有加成区间）
  [IT_BOOK, 1],
]);

/** 物品的附魔能力；0 = 不可附魔（方块、食物、材料等）。 */
export const enchantabilityOf = (type: number): number => ENCHANTABILITY.get(type) ?? 0;
export const isEnchantable = (type: number): boolean => enchantabilityOf(type) > 0;

/** 书架数量 → 附魔之力（官方上限 15）。 */
export const bookshelfPower = (count: number): number => Math.max(0, Math.min(15, count | 0));

/** 青金石消耗（官方：槽位 0/1/2 → 1/2/3 颗）。本项目未生成青金石矿石，因此只做展示与接口，不实际扣除。 */
export const lapisCost = (slot: number): number => Math.max(1, Math.min(3, slot + 1));

/* —— 附魔等级花费区间（官方 Enchanting table mechanics 的 Receivable enchantments 表）——
 * 某个附魔的花费落在哪一段，就取该段的等级；都不落在区间内则本次不提供该附魔。
 * Day3 新增（同一张表）：时运 I 15–23 / II 24–32 / III 33–83（权重 2）、
 * 精准采集 I 15–65（权重 1）、抢夺 I 15–23 / II 24–32 / III 33–83（权重 2）。
 * 经验修补是宝藏级附魔，不在 Receivable 表中（见 TREASURE_ENCHANTS）；
 * 这里的 25–75 取官方基础花费（minecraft.wiki/w/Enchanting/Levels），供砂轮经验
 * （minModifiedEnchantLevel）与注册表完整性使用。 */
const COST_RANGES: Record<number, ReadonlyArray<readonly [level: number, min: number, max: number]>> = {
  [ENCH_CHANNELING]: [[1, 26, 36]], // R7-C 官方区间近似
  // 官方 /w/Enchanting/Levels（2026-11 实抓）Loyalty 行：I 12–50 / II 19–50 / III 26–50。
  // 此前本表漏登记忠诚 → enchantLevelForCost 恒返回 0 → rollOffers 永远不把忠诚列为候选，
  // 附魔台抽不出忠诚（注册了却拿不到）。R36 复核时按官方表补齐。
  [ENCH_LOYALTY]: [[1, 12, 50], [2, 19, 50], [3, 26, 50]],
  [ENCH_THORNS]: [[1, 10, 60], [2, 30, 80], [3, 50, 100]], // R10-E 官方 /w/Thorns I 10-60 / II 30-80 / III 50-100
  [ENCH_SMITE]: [[1, 5, 15], [2, 13, 23], [3, 21, 31], [4, 29, 39], [5, 37, 47]],   // R12-D 官方区间
  [ENCH_BANE]: [[1, 5, 15], [2, 13, 23], [3, 21, 31], [4, 29, 39], [5, 37, 47]],    // 官方区间与亡灵杀手同带
  [ENCH_IMPALING]: [[1, 1, 16], [2, 11, 26], [3, 21, 36], [4, 31, 46], [5, 41, 56]], // 官方区间近似
  [ENCH_BINDING]: [[1, 25, 50]],   // R12-E 官方区间近似
  [ENCH_VANISHING]: [[1, 25, 50]], // 官方区间近似
  [ENCH_SHARPNESS]: [[1, 1, 11], [2, 12, 22], [3, 23, 33], [4, 34, 44], [5, 45, 65]],
  [ENCH_EFFICIENCY]: [[1, 1, 10], [2, 11, 20], [3, 21, 30], [4, 31, 40], [5, 41, 91]],
  [ENCH_PROTECTION]: [[1, 5, 12], [2, 13, 20], [3, 21, 28], [4, 29, 37]],
  [ENCH_UNBREAKING]: [[1, 5, 12], [2, 13, 20], [3, 21, 71]],
  [ENCH_FORTUNE]: [[1, 15, 23], [2, 24, 32], [3, 33, 83]],
  [ENCH_SILK_TOUCH]: [[1, 15, 65]],
  [ENCH_LOOTING]: [[1, 15, 23], [2, 24, 32], [3, 33, 83]],
  [ENCH_MENDING]: [[1, 25, 75]],
  // Day15+24（官方 Enchanting/Levels 表实抓）
  [ENCH_FIRE_ASPECT]: [[1, 10, 60], [2, 30, 80]],
  [ENCH_KNOCKBACK]: [[1, 5, 55], [2, 25, 75]],
  [ENCH_POWER]: [[1, 1, 16], [2, 11, 26], [3, 21, 36], [4, 31, 46], [5, 41, 56]],
  [ENCH_PUNCH]: [[1, 12, 37], [2, 32, 57]],
  [ENCH_FLAME]: [[1, 20, 50]],
  [ENCH_PROTECTION_F]: [[1, 10, 18], [2, 18, 26], [3, 26, 34], [4, 34, 42]],
  [ENCH_PROTECTION_B]: [[1, 5, 13], [2, 13, 21], [3, 21, 29], [4, 29, 37]],
  [ENCH_PROTECTION_P]: [[1, 3, 9], [2, 9, 15], [3, 15, 21], [4, 21, 27]],
  [ENCH_FEATHER_FALL]: [[1, 5, 11], [2, 11, 17], [3, 17, 23], [4, 23, 29]],
  [ENCH_RESPIRATION]: [[1, 10, 40], [2, 20, 50], [3, 30, 60]],
  // D63（官方 Enchanting/Levels 实抓：两条区间相同）
  [ENCH_LURE]: [[1, 15, 65], [2, 24, 74], [3, 33, 83]],
  [ENCH_LUCK_OF_SEA]: [[1, 15, 65], [2, 24, 74], [3, 33, 83]],
  // D89（官方 Enchantment/Levels 表 2026-11 实抓）
  // 注意：官方表里 Quick Charge III 一栏写作「52 – 50」（区间上界小于下界，疑似排版错误），
  // 这里按同列递增规律把上界取 60，否则该等级将永远不可得 —— 已在当日日志标注。
  [ENCH_QUICK_CHARGE]: [[1, 12, 50], [2, 32, 50], [3, 52, 60]],
  [ENCH_MULTISHOT]: [[1, 20, 50]],
  [ENCH_PIERCING]: [[1, 1, 50], [2, 11, 50], [3, 21, 50], [4, 31, 50]],
  [ENCH_SWEEPING]: [[1, 5, 20], [2, 14, 29], [3, 23, 38]],
  [ENCH_DEPTH_STRIDER]: [[1, 10, 25], [2, 20, 35], [3, 30, 45]],
  [ENCH_RIPTIDE]: [[1, 17, 50], [2, 24, 50], [3, 31, 50]],
  [ENCH_FROST_WALKER]: [[1, 4, 29], [2, 13, 38]],
  [ENCH_SWIFT_SNEAK]: [[1, 9, 54], [2, 18, 54], [3, 27, 54]],
  [ENCH_SOUL_SPEED]: [[1, 9, 54], [2, 18, 54], [3, 27, 54]],
  // R79（官方 /w/Enchanting/Levels 2026-11-21 实抓）：Infinity I 20–50 / Aqua Affinity I 1–41。
  [ENCH_INFINITY]: [[1, 20, 50]],
  [ENCH_AQUA_AFFINITY]: [[1, 1, 41]],
  // 第16波 重锤（官方 /w/Enchanting/Levels 摘要区间近似；风爆为宝物级但项目按可抽处理）
  [ENCH_DENSITY]: [[1, 5, 25], [2, 15, 40], [3, 25, 60]],
  [ENCH_BREACH]: [[1, 5, 25], [2, 15, 40], [3, 25, 55], [4, 35, 75]],
  [ENCH_WIND_BURST]: [[1, 15, 40], [2, 25, 55], [3, 35, 75]],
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
  // 变更侧闸门：条目已满时不再新增（升级已有条目仍允许）。
  // 此前无上限 → 物品可带 >=5 条附魔 → serializeSlot 写出超限数组 → 读档时 validEnch 判损坏 → 整份存档被拒。
  if (!replaced && list.length >= MAX_ENCH_ENTRIES) return false;
  if (!replaced) list.push(id, lv);
  s.ench = list;
  return true;
}
/** 两件物品能否合并成同一堆：类型相同、附魔相同、自定义名相同（官方 Anvil：
 *  "renamed items do not stack with unnamed ones"——改名后与无名/异名不再同堆）。 */
export function sameItem(a: ItemStack | null | undefined, b: ItemStack | null | undefined): boolean {
  if (!a || !b) return a === b;
  if (a.type !== b.type) return false;
  if ((a.name ?? '') !== (b.name ?? '')) return false;
  if ((a.tint ?? -1) !== (b.tint ?? -1)) return false; // R86 皮革盔甲：不同染色不同堆（官方同语义）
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
 *  按 eCost 落在哪个等级区间决定每条附魔的等级，选中一条后 eCost 减半再选下一条（最多 3 条）。
 *  Day3 修正：
 *  - 抽取池跳过宝藏级附魔（TREASURE_ENCHANTS，官方经验修补不能从附魔台抽出）；
 *  - 书（kind 'book'）最多得 1 条附魔（官方：对书附魔产物为单条附魔的附魔书）；
 *  - 互斥组（ENCH_EXCLUSIVE_GROUPS）：已选中的附魔会把同组候选从池中剔除（官方时运↔精准互斥）。 */
export function rollOffers(type: number, bookshelves: number, random: () => number = Math.random): EnchantOffer[] {
  const power = bookshelfPower(bookshelves);
  const e = enchantabilityOf(type);
  const kind = kindOfItem(type);
  const isBook = kind === 'book' || kind === 'enchBook';
  const maxEnchants = isBook ? 1 : 3; // 官方：书每次只得 1 条
  const pool = applicableEnchants(type).filter(d => !TREASURE_ENCHANTS.has(d.id));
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
    while (eCost > 0 && picked.length < maxEnchants) {
      const cand = pool.filter(d => !picked.some(p => p.id === d.id)
        && !picked.some(p => enchantsConflict(p.id, d.id)) // 官方互斥：时运与精准不共现
        && enchantLevelForCost(d.id, eCost) > 0);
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
/** 该物品可用的附魔集合（按 kind 过滤）。
 *  官方：书（普通书 / 附魔书）可承载附魔台的全部附魔（Java 1.21+ 的 #minecraft:enchantable/book
 *  覆盖所有附魔），因此 kind 为 book/enchBook 时返回全表 —— 书是铁砧转移经验修补等宝藏附魔的载体。 */
export function applicableEnchants(type: number): EnchantDef[] {
  const k = kindOfItem(type);
  if (k === 'book' || k === 'enchBook') return ENCHANTS.slice();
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

/** 铁砧附魔等级花费乘数（官方 Anvil mechanics 乘数表「from item」列：锋利/效率/保护 1、耐久 2；
 *  Day3 按同一张表补齐：时运 4、精准采集 8、抢夺 4、经验修补 4 —— 用于两件同类工具合并）。 */
export const ANVIL_COST_MULTIPLIER: ReadonlyMap<number, number> = new Map<number, number>([
  [ENCH_SHARPNESS, 1], [ENCH_EFFICIENCY, 1], [ENCH_PROTECTION, 1], [ENCH_UNBREAKING, 2],
  [ENCH_FORTUNE, 4], [ENCH_SILK_TOUCH, 8], [ENCH_LOOTING, 4], [ENCH_MENDING, 4],
]);
/** 铁砧「附魔书」花费乘数（官方 Anvil mechanics 乘数表「from book」列 —— Java 对书来源减半：
 *  锋利/效率/保护/耐久 1、时运/抢夺/经验修补 2、精准采集 4）。
 *  官方说明："using an enchanted book gets significant discounts at the anvil"。 */
export const ANVIL_BOOK_COST_MULTIPLIER: ReadonlyMap<number, number> = new Map<number, number>([
  [ENCH_SHARPNESS, 1], [ENCH_EFFICIENCY, 1], [ENCH_PROTECTION, 1], [ENCH_UNBREAKING, 1],
  [ENCH_FORTUNE, 2], [ENCH_SILK_TOUCH, 4], [ENCH_LOOTING, 2], [ENCH_MENDING, 2],
]);
/** 某条附魔在铁砧上的等级花费（官方 Java：「结果等级 × 乘数」；等级不变/取高时也照计）。 */
export const anvilEnchantCost = (id: number, level: number): number =>
  Math.max(0, Math.floor(level)) * (ANVIL_COST_MULTIPLIER.get(id) ?? 1);
/** 附魔书来源的等级花费（结果等级 × from-book 乘数）。 */
export const anvilBookEnchantCost = (id: number, level: number): number =>
  Math.max(0, Math.floor(level)) * (ANVIL_BOOK_COST_MULTIPLIER.get(id) ?? 1);

/** 附魔的「最小修正附魔等级」：附魔台花费区间中该等级的下限（官方 Grindstone 经验公式的基数：
 *  锋利 V = 45、效率 V = 41、保护 IV = 29、耐久 III = 21）。 */
export function minModifiedEnchantLevel(id: number, level: number): number {
  for (const [lv, min] of COST_RANGES[id] ?? []) if (lv === level) return min;
  return 0;
}

/** 砂轮祛魔返还经验（官方 Grindstone）：Σ各条**非诅咒**附魔的「最小修正附魔等级」，
 *  随机返还其中的 50%–100%（向上取整）。random 可注入，契约测试用它覆盖两端点。
 *  第5波诅咒排除：/w/Grindstone 明确 "the experience is calculated from the non-curse
 *  enchantments' minimum modified enchantment levels"——诅咒不返还经验。 */
export function grindstoneXpOf(lists: ReadonlyArray<readonly number[] | undefined>, random: () => number = Math.random): number {
  let total = 0;
  for (const list of lists) {
    const l = list ?? [];
    for (let i = 0; i + 1 < l.length; i += 2) if (!isCurse(l[i] ?? 0)) total += minModifiedEnchantLevel(l[i] ?? 0, l[i + 1] ?? 0);
  }
  if (total <= 0) return 0;
  const r = Math.max(0, Math.min(1, random()));
  return Math.ceil(total * (0.5 + 0.5 * r));
}
/** 单件物品的祛魔返还经验（grindstoneXpOf 的单物品简写）。 */
export const grindstoneXp = (ench: readonly number[] | undefined, random: () => number = Math.random): number =>
  grindstoneXpOf([ench], random);

/* ---- 扁平附魔数组（ItemStack.ench 形状 [id, level, ...]）的小工具 ---- */
/** 读取扁平附魔数组里某条附魔的等级（无该条 = 0）。
 *  公开给 mining.ts / mobrules.ts 等纯模块按 ench 形参读取时运 / 精准 / 抢夺等级。 */
export function enchListLevel(list: readonly number[] | undefined, id: number): number {
  if (!list) return 0;
  for (let i = 0; i + 1 < list.length; i += 2) if (list[i] === id) return list[i + 1] ?? 0;
  return 0;
}
const flatLevel = (list: readonly number[] | undefined, id: number): number => enchListLevel(list, id);
const flatSet = (list: number[], id: number, level: number): void => {
  for (let i = 0; i + 1 < list.length; i += 2) if (list[i] === id) { list[i + 1] = level; return; }
  list.push(id, level);
};

export interface AnvilEnchMerge { ench: number[]; cost: number }
/** 铁砧合并附魔（官方 Java 规则，Anvil mechanics「Combining enchantments」）：
 *  - 同 id：牺牲件更高 → 取高；同级且未满级 → 等级 +1；牺牲件更低或同级已满 → 不变；
 *  - 不同 id → 直接共存，但互斥组（ENCH_EXCLUSIVE_GROUPS）冲突的附魔忽略（官方：不可共存的
 *    附魔不转移；Java 还会为每个不兼容项加 1 级费用 —— 本项目互斥在写入路径已拦截，该 +1 不可达）；
 *  - 不能作用于该物品 kind 的附魔忽略（官方忽略不可用附魔）；
 *  - 花费 = 每条「结果等级 × 乘数」（Java：即使等级不变也照计）；fromBook = 牺牲件是附魔书时
 *    用减半的 from-book 乘数（官方 "significant discounts"）。
 *  注：书与书同名同级同样按 +1 升级（官方铁砧对书/工具走同一套同 id 合并逻辑）。 */
export function anvilMergeEnchants(
  target: readonly number[] | undefined,
  sacrifice: readonly number[] | undefined,
  type: number,
  fromBook = false,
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
    // 官方互斥：与目标已有附魔冲突的条目不转移（Anvil mechanics「Ignore any enchantment that
    // cannot be applied」；时运/精准经命令强加同持时精准优先，这里直接丢弃冲突条目）
    if (merged.some(mid => enchantsConflict(mid, id))) continue;
    const cur = flatLevel(merged, id);
    let next = cur;
    if (cur < lv) next = lv;                              // 异级 → 取高
    else if (cur === lv && cur < def.max) next = cur + 1; // 同级且未满级 → +1
    const final = Math.min(def.max, next);
    flatSet(merged, id, final);
    cost += fromBook ? anvilBookEnchantCost(id, final) : anvilEnchantCost(id, final);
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
 *    该字段，默认 0，参数预留给后续批次。 */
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

/* ---- 附魔书（Day3）----
 * 官方 Enchanted Book / Anvil mechanics：
 *  - 附魔台对书附魔 → 产物是「附魔书」，只带 1 条附魔（rollOffers 对书 cap 1）；
 *  - 铁砧：目标物品 + 附魔书（牺牲格）→ 书上的兼容附魔转移到物品（同名取高、同级 +1，
 *    与工具合并同一套逻辑），书被消耗；书来源不收 2 级修理费（"If the sacrifice is a book,
 *    there is no repair"），每条附魔按 from-book 乘数计费；
 *  - 与物品 kind 不兼容的条目丢失（"the appropriate spells are transferred, while the
 *    unusable ones are lost"）。 */

/** 对「书」附魔后的产物转换：带附魔的 IT_BOOK 原地变为 IT_ENCH_BOOK（官方产物形状）。
 *  返回是否发生了转换；无附魔的书保持原样。 */
export function materializeEnchantedBook(s: ItemStack): boolean {
  if (!s || s.type !== IT_BOOK || !s.ench || s.ench.length === 0) return false;
  s.type = IT_ENCH_BOOK;
  s.count = 1; // 附魔书 maxStack 1
  return true;
}

/** 铁砧应用附魔书的方案（纯计算，不改物品、不扣经验；anvilPlan 的「牺牲件是书」变体）。
 *  - 结果 = 目标物品本体（耐久不变）+ 书上兼容附魔的合并（同名取高、同级 +1，互斥条目丢失）；
 *  - 花费 = Σ「结果等级 × from-book 乘数」+ priorWork（书来源没有 2 级修理费）；
 *  - 返回 null = 无可执行操作（目标无耐久 / 书无附魔 / 无附魔可并 —— 官方红叉）；
 *  - 目标是书（书+书合并）官方支持但本项目未实现，见交付报告边界。 */
export function anvilEnchantedBookPlan(
  target: ItemStack | null | undefined,
  book: ItemStack | null | undefined,
  priorWork = 0,
): AnvilPlan | null {
  if (!target || !book) return null;
  if (book.type !== IT_ENCH_BOOK) return null;
  if (!book.ench || book.ench.length === 0) return null; // 无附魔的附魔书：无操作
  const maxDur = durabilityFor(target.type);
  if (!Number.isFinite(maxDur) || maxDur <= 0) return null; // 铁砧应用只对有耐久的物品有效
  const { ench, cost: enchCost } = anvilMergeEnchants(target.ench, book.ench, target.type, true);
  if (enchCost <= 0) return null; // 书上没有该物品可用的附魔：官方拒绝
  const cost = enchCost + Math.max(0, Math.floor(priorWork));
  if (cost > ANVIL_MAX_COST) return { tooExpensive: true, cost };
  return { tooExpensive: false, result: { dur: Math.max(0, Math.min(maxDur, target.dur ?? maxDur)), ench }, cost };
}

/** 材料修复表（官方 Repair 词条：工具/盔甲用其制造材质修复；弓、剪刀、钓竿没有材料修复，
 *  只能与同类合并）。键 = 工具/盔甲物品，值 = 对应材料物品。 */
export const REPAIR_MATERIALS: ReadonlyMap<number, number> = new Map<number, number>([
  // 木质工具 → 木板；石质工具 → 圆石
  [IT_SWORD_W, PLANKS], [IT_PICK_W, PLANKS], [IT_SHOVEL_W, PLANKS], [IT_HOE_W, PLANKS],
  [IT_AXE_W, PLANKS], [IT_SPEAR_W, PLANKS], // 第5波：木斧/木矛
  [IT_SWORD_S, COBBLE], [IT_PICK_S, COBBLE], [IT_SHOVEL_S, COBBLE],
  [IT_AXE_S, COBBLE], [IT_HOE_S, COBBLE], [IT_SPEAR_S, COBBLE], // 第5波：石斧/石锄/石矛
  // 铁质 → 铁锭
  [IT_SWORD_I, IT_IRON_INGOT], [IT_PICK_I, IT_IRON_INGOT], [IT_AXE_I, IT_IRON_INGOT], [IT_SHOVEL_I, IT_IRON_INGOT],
  [IT_HOE_I, IT_IRON_INGOT], [IT_SPEAR_I, IT_IRON_INGOT], // 第5波：铁锄/铁矛
  [IT_HELMET, IT_IRON_INGOT], [IT_CHESTPLATE, IT_IRON_INGOT], [IT_IRON_LEGGINGS, IT_IRON_INGOT], [IT_IRON_BOOTS, IT_IRON_INGOT],
  // 金质 → 金锭
  [IT_SWORD_G, IT_GOLD_INGOT], [IT_PICK_G, IT_GOLD_INGOT], [IT_AXE_G, IT_GOLD_INGOT], [IT_SHOVEL_G, IT_GOLD_INGOT],
  [IT_HOE_G, IT_GOLD_INGOT], [IT_SPEAR_G, IT_GOLD_INGOT], // 第5波：金锄/金矛
  [IT_GOLD_HELMET, IT_GOLD_INGOT], [IT_GOLD_CHESTPLATE, IT_GOLD_INGOT], [IT_GOLD_LEGGINGS, IT_GOLD_INGOT], [IT_GOLD_BOOTS, IT_GOLD_INGOT],
  // 钻石质 → 钻石
  [IT_SWORD_D, IT_DIAMOND], [IT_PICK_D, IT_DIAMOND], [IT_AXE_D, IT_DIAMOND], [IT_SHOVEL_D, IT_DIAMOND],
  [IT_HOE_D, IT_DIAMOND], [IT_SPEAR_D, IT_DIAMOND], // 第5波：钻石锄/钻石矛
  [IT_SPEAR_C, IT_COPPER_INGOT], // 第5波：铜矛 → 铜锭（官方 Copper Spear 修复材料）
  // R86：铜质工具/护甲 → 铜锭；锁链盔甲 → 铁锭（官方 Repair 表）
  [IT_SWORD_C, IT_COPPER_INGOT], [IT_PICK_C, IT_COPPER_INGOT], [IT_AXE_C, IT_COPPER_INGOT],
  [IT_SHOVEL_C, IT_COPPER_INGOT], [IT_HOE_C, IT_COPPER_INGOT],
  [IT_COPPER_HELMET, IT_COPPER_INGOT], [IT_COPPER_CHESTPLATE, IT_COPPER_INGOT],
  [IT_COPPER_LEGGINGS, IT_COPPER_INGOT], [IT_COPPER_BOOTS, IT_COPPER_INGOT],
  [IT_CHAINMAIL_HELMET, IT_IRON_INGOT], [IT_CHAINMAIL_CHESTPLATE, IT_IRON_INGOT],
  [IT_CHAINMAIL_LEGGINGS, IT_IRON_INGOT], [IT_CHAINMAIL_BOOTS, IT_IRON_INGOT],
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
  /** 结果物品（非诅咒附魔被祛除；count = 1）。 */
  result: { type: number; count: number; dur?: number; ench?: number[]; name?: string };
  /** 取出结果时返还的经验点（官方公式，只按非诅咒附魔计；无可祛附魔 = 0）。 */
  xp: number;
}

/** 砂轮祛魔后结果上保留的附魔数组：剔除全部非诅咒附魔，诅咒（绑定/消失）原样保留（官方
 *  /w/Grindstone："removes all enchantments, except for curses, from items"）。
 *  无诅咒时返回 undefined = 结果无附魔。 */
export function grindstoneStrippedEnch(ench: readonly number[] | undefined): number[] | undefined {
  const l = ench ?? [];
  const kept: number[] = [];
  for (let i = 0; i + 1 < l.length; i += 2) if (isCurse(l[i] ?? 0)) kept.push(l[i] ?? 0, l[i + 1] ?? 1);
  return kept.length > 0 ? kept : undefined;
}
/** 是否存在至少一条非诅咒附魔（砂轮单件祛魔的可执行判定——纯诅咒物品无可祛附魔）。 */
function hasDisenchantable(ench: readonly number[] | undefined): boolean {
  const l = ench ?? [];
  for (let i = 0; i + 1 < l.length; i += 2) if (!isCurse(l[i] ?? 0)) return true;
  return false;
}

/** 砂轮方案（官方 Grindstone 词条）：
 *  - b 为同类物品：合并耐久 = min(最大, a + b + ⌊5%×最大⌋)，结果祛除全部非诅咒附魔（官方
 *    "Output is a non-enchanted item"——第5波修正为**诅咒保留**）；非诅咒附魔按 50%–100%
 *    （向上取整）公式返还经验（两件一起计），两件都无附魔 → 只修理、不给经验（既有口径）；
 *  - 只放一件：带**非诅咒**附魔 → 祛魔副本（耐久不变、诅咒保留、自定义名保留——官方砂轮
 *    "does not remove ... an item's custom name"）并返经验；
 *    无附魔或只有诅咒 → 官方显示红叉，返回 null；
 *  - 结果重置 prior work penalty（官方 Grindstone "resets the prior work penalty"——结果不带 pw）。 */
export function grindstonePlan(
  a: ItemStack | null | undefined,
  b: ItemStack | null | undefined,
  random: () => number = Math.random,
): GrindstonePlan | null {
  if (!a) return null;
  if (b && b.type === a.type) {
    const maxDur = durabilityFor(a.type);
    if (maxDur <= 0) return null; // 无耐久物品（书等）不能在砂轮上合并
    const aDur = Math.max(0, Math.min(maxDur, a.dur ?? maxDur));
    const bDur = Math.max(0, Math.min(maxDur, b.dur ?? maxDur));
    const dur = Math.min(maxDur, aDur + bDur + Math.floor(maxDur * GRINDSTONE_DURABILITY_BONUS));
    const result: { type: number; count: number; dur?: number; ench?: number[]; name?: string } = { type: a.type, count: 1, dur };
    // 诅咒不可祛除：两件输入的诅咒都保留（同 id 取高）
    const kept: number[] = [];
    for (const src of [a.ench, b.ench]) {
      const l = src ?? [];
      for (let i = 0; i + 1 < l.length; i += 2) {
        if (!isCurse(l[i] ?? 0)) continue;
        const cur = flatLevel(kept, l[i] ?? 0);
        if ((l[i + 1] ?? 1) > cur) flatSet(kept, l[i] ?? 0, l[i + 1] ?? 1);
        else if (cur === 0) kept.push(l[i] ?? 0, l[i + 1] ?? 1);
      }
    }
    if (kept.length > 0) result.ench = kept;
    if (a.name) result.name = a.name;
    return { result, xp: grindstoneXpOf([a.ench, b.ench], random) };
  }
  if (!hasDisenchantable(a.ench)) return null; // 单件无附魔或只有诅咒：官方拒绝（红叉——没有可执行的祛魔）
  const maxDur = durabilityFor(a.type);
  const result: { type: number; count: number; dur?: number; ench?: number[]; name?: string } = { type: a.type, count: 1 };
  if (maxDur > 0) result.dur = Math.max(0, Math.min(maxDur, a.dur ?? maxDur)); // 祛魔保留原耐久
  const keptCurses = grindstoneStrippedEnch(a.ench); // 诅咒保留（无诅咒 = undefined）
  if (keptCurses) result.ench = keptCurses;
  if (a.name) result.name = a.name; // 自定义名保留（官方砂轮不除名）
  return { result, xp: grindstoneXpOf([a.ench], random) };
}

/* ============================================================
   Day15+24 战斗与保护附魔（纯函数；EPF 体系官方依据 minecraft.wiki/w/Armor#Enchantments）
============================================================ */

/* —— 保护附魔 EPF 体系 ——
 * 总 EPF = Σ(每件护甲上每个保护系附魔的 因子×等级)，上限 20；减伤倍率 = 1 − EPF × 4%。
 * 因子：保护 1（对一切伤害）、防火/爆炸保护/弹射物保护 2（仅对应伤害类型）、摔落缓冲 3（仅摔落）。 */
const EPF_ALL = 0, EPF_FIRE = 1, EPF_BLAST = 2, EPF_PROJ = 3, EPF_FALL = 4;
const EPF_SPEC: ReadonlyMap<number, { f: number; kind: number }> = new Map([
  [ENCH_PROTECTION, { f: 1, kind: EPF_ALL }],
  [ENCH_PROTECTION_F, { f: 2, kind: EPF_FIRE }],
  [ENCH_PROTECTION_B, { f: 2, kind: EPF_BLAST }],
  [ENCH_PROTECTION_P, { f: 2, kind: EPF_PROJ }],
  [ENCH_FEATHER_FALL, { f: 3, kind: EPF_FALL }],
]);

/** 伤害类别（与 survival.damage 的 cause 字符串映射，见 armor.causeDamageKind）。 */
export type DamageKind = 'generic' | 'fire' | 'blast' | 'projectile' | 'fall';
const KIND_TAG: Record<Exclude<DamageKind, 'generic'>, number> = {
  fire: EPF_FIRE, blast: EPF_BLAST, projectile: EPF_PROJ, fall: EPF_FALL,
};

/** 计算一组护甲附魔列表（ench 编码：[id, level, ...]）对某类伤害的 EPF，上限 20。 */
export function epfFor(enchLists: ReadonlyArray<readonly number[] | undefined>, kind: DamageKind): number {
  let total = 0;
  for (const list of enchLists) {
    if (!list) continue;
    for (let i = 0; i + 1 < list.length; i += 2) {
      const spec = EPF_SPEC.get(list[i] ?? 0);
      if (!spec) continue;
      if (spec.kind !== EPF_ALL && (kind === 'generic' || spec.kind !== KIND_TAG[kind])) continue;
      total += spec.f * (list[i + 1] ?? 0);
    }
  }
  return Math.min(20, total);
}

/** 火附加：目标燃烧秒数 = 4 × 等级（官方 Fire Aspect）。 */
export const fireAspectSeconds = (level: number): number => (level > 0 ? 4 * level : 0);
/** 击退：额外击退强度 = 等级（官方 Knockback：I 相当 +1 格、II +2 格）。 */
export const knockbackBonus = (level: number): number => Math.max(0, level);
/** 力量：箭矢伤害倍率 = 1 + 25% × (等级 + 1)，随蓄力线性生效（官方 Power：I 150% … V 250%）。
 *  等级 0 = 未附魔，恒为 1。 */
export const powerMultiplier = (level: number, charge: number): number =>
  level <= 0 ? 1 : 1 + 0.25 * (level + 1) * Math.max(0, Math.min(1, charge));
/** 冲击：箭矢击退加成 = 等级（官方 Punch：每级 +1 击退强度）。 */
export const punchBonus = knockbackBonus;
/** 火矢：命中点燃 5 秒（官方 Flame）。 */
export const FLAME_SECONDS = 5;
/** 水下呼吸：氧气时长倍数 = 1 + 等级（官方 Respiration 每级延长 15s，基础 15s）。 */
export const respirationFactor = (level: number): number => 1 + Math.max(0, level);

/* —— D89 弩（官方 Crossbow 词条：蓄力 1.25s、耐久 465、箭伤 7–11 HP）——
 * 快速装填缩短蓄力时间：I → 1s、II → 0.75s、III → 0.5s（官方 Charge time 一栏）。 */
export const CROSSBOW_CHARGE_SECONDS = 1.25;
/** 弩的蓄力时间（秒）：按快速装填等级取官方值。 */
export function crossbowChargeTime(quickCharge: number): number {
  if (quickCharge >= 3) return 0.5;
  if (quickCharge === 2) return 0.75;
  if (quickCharge === 1) return 1.0;
  return CROSSBOW_CHARGE_SECONDS;
}
/** 弩箭伤害（HP）：官方蓄满 7–11（"Arrow: 7 HP to 11 HP"）。 */
export function crossbowArrowDamage(random: () => number = Math.random): number {
  return 7 + Math.floor(Math.max(0, Math.min(0.999999, random())) * 5);
}
/** 多重射击一次射出的箭数（官方：中间 1 支 + 左右各 1 支，共 3 支，只消耗 1 支箭）。 */
export const MULTISHOT_ARROWS = 3;
/** 多重射击的水平散布角（度；官方 "10° apart horizontally"）。 */
export const MULTISHOT_SPREAD_DEG = 10;
/** 穿透可伤害的实体总数（官方："for a total of level + 1 entities damaged"）。 */
export function piercingEntities(level: number): number {
  return level > 0 ? level + 1 : 1;
}

/* ============================================================
   第5波（2026-11-21）铁砧改名 + 累积惩罚 / 近战暴击 / 箭矢暴击 / 移动附魔数值
   官方依据（2026-11-21 实抓）：/w/Anvil（prior work penalty 1→3→7→15→31 指数；
   改名 1 级 + 既有惩罚；15w42a 起纯改名不再累积惩罚）、/w/Critical_hit（跳劈 ×1.5，
   条件：下落中 + 不在地面 + 非攀爬 + 不在水中 + 未疾跑 + 无缓降）、/w/Arrow
   （crit 箭额外伤害 = 0 到 ⌊伤害÷2⌋+2 的均匀随机）、/w/Frost_Walker（半径 = 等级+2）、
   /w/Soul_Speed（移速 ×(1.3 + 0.105×等级)，替代灵魂沙减速）、/w/Swift_Sneak（潜行速度
   每级 +15% 步行速度比例）。
============================================================ */

/** 累积惩罚（官方 prior work penalty，ItemStack.pw = 已累计惩罚）：
 *  合并/材料修复/应用附魔书的**花费加成** = max(左.pw, 右.pw)；
 *  结果物品的新惩罚 = max × 2 + 1（首操 1 → 3 → 7 → 15 → 31…）；
 *  纯改名不累积（15w42a）；砂轮重置为 0（/w/Grindstone）。 */
export const priorWorkCost = (a: ItemStack | null | undefined, b?: ItemStack | null | undefined): number =>
  Math.max(a?.pw ?? 0, b?.pw ?? 0);
/** 操作完成后的新惩罚值（官方 RepairCost = max × 2 + 1）。 */
export const priorWorkNext = (a: ItemStack | null | undefined, b?: ItemStack | null | undefined): number =>
  Math.max(a?.pw ?? 0, b?.pw ?? 0) * 2 + 1;

/** 铁砧纯改名方案（纯计算，不改物品、不扣经验）：任何物品都可改名（官方无耐久要求）；
 *  花费 = 1 级 + 既有累积惩罚（纯改名**不**累积新惩罚）；newName 空 = 去掉名字（官方允许清名）。
 *  返回 null = 名字未变化（无可执行操作，官方红叉）。 */
export function anvilRenamePlan(
  target: ItemStack | null | undefined,
  newName: string | undefined,
): { result: { name?: string }; cost: number } | null {
  if (!target) return null;
  const name = (newName ?? '').trim();
  if (name === (target.name ?? '')) return null; // 名字未变：官方红叉
  return { result: name ? { name } : {}, cost: ANVIL_RENAME_LEVELS + priorWorkCost(target) };
}

/** 近战暴击判定（官方 /w/Critical_hit Java 条件全表）：
 *  下落中（fallDistance > 0）+ 不在地面 + 不在水中 + 未疾跑（疾跑击退攻击优先）+ 无缓降效果。
 *  （攀爬/骑乘本项目玩家侧无对应状态位，边界见 alignment；伤害倍率恒 ×1.5。） */
export function isMeleeCrit(st: { fallDist: number; onGround: boolean; inWater: boolean; sprinting: boolean; slowFalling: boolean }): boolean {
  return st.fallDist > 0 && !st.onGround && !st.inWater && !st.sprinting && !st.slowFalling;
}
/** 近战暴击倍率（官方 "deal 50% extra damage"）。 */
export const MELEE_CRIT_MULTIPLIER = 1.5;

/** 暴击箭矢的额外伤害（官方 /w/Arrow crit 词条：0 到 ⌊伤害÷2⌋+2 的均匀随机，含两端）。
 *  注入 random 可测端点：random() → 0 = 额外 0、random() ≥ 1-ε = 额外 ⌊伤害÷2⌋+1。 */
export function critArrowBonus(dmg: number, random: () => number = Math.random): number {
  const base = Math.max(0, Math.floor(dmg));
  return Math.floor(Math.max(0, Math.min(0.9999999, random())) * (Math.floor(base / 2) + 2));
}

/** 冰霜行者结冰半径（官方 /w/Frost_Walker：radius = min(2 + level, 28)——本项目上限 II → 3/4 格）。 */
export const frostWalkerRadius = (level: number): number => Math.min(28, 2 + Math.max(0, Math.floor(level)));
/** 灵魂疾行移速倍率（官方 /w/Soul_Speed：walk speed × (1.3 + 0.105 × level)，替代灵魂沙减速 ×0.4）。 */
export const soulSpeedFactor = (level: number): number => (level > 0 ? 1.3 + 0.105 * level : 1);
/** 迅捷潜行潜行速度倍率（官方 /w/Swift_Sneak：每级 +15% 步行速度比例——基础潜行 30% × (1 + 0.15×等级)）。 */
export const swiftSneakFactor = (level: number): number => 1 + 0.15 * Math.max(0, level);
/** 灵魂疾行靴子磨损概率（官方：踩到一个灵魂沙格 4% 概率 -1 耐久；unbreaking 概率保护）。 */
export const SOUL_SPEED_WEAR_CHANCE = 0.04;

/* —— 第5波 矛（官方 Mounts of Mayhem /w/Spear）—— */
/** 矛冲锋伤害乘数（官方 /w/Spear Charge：damage = multiplier × 相对速度，速度阈值 4.6 格/秒）。
 *  官方表：木/石 0.7、铜 0.82、铁 0.95、钻 1.075、合金 1.2（金未单列——按木/石档 0.7 取）。 */
const SPEAR_CHARGE_MULT: ReadonlyMap<number, number> = new Map<number, number>([
  [IT_SPEAR_W, 0.7], [IT_SPEAR_S, 0.7], [IT_SPEAR_G, 0.7], [IT_SPEAR_C, 0.82],
  [IT_SPEAR_I, 0.95], [IT_SPEAR_D, 1.075], [IT_SPEAR_N, 1.2],
]);
export const spearChargeMultiplier = (type: number): number => SPEAR_CHARGE_MULT.get(type) ?? 0.7;
/** 矛冲锋的速度阈值（官方 "closing distance at ≥4.6 blocks/second"）。 */
export const SPEAR_CHARGE_SPEED = 4.6;
