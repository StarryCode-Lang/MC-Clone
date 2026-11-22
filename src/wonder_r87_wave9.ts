/* 我的世界 — 网页版
 * 第9波「野生水陆生物与其产物链」——纯数据 + 纯函数模块。
 *
 * 条目：海龟（含海龟壳与神龟药水）/ 山羊 / 美西螈 / 熊猫 / 青蛙与蝌蚪（含蛙明灯获取链）/
 *       嗅探兽（含火把花/瓶子草）/ 犰狳与狼铠。
 *
 * 职责边界（与主线程的分工）：本文件只产出「数据 + 纯函数」，零运行时依赖
 * （仅 type-only import，保证可被 node 契约测试直接打包）。实体注册 / AI / 模型挂接 /
 * 交互 / 配方表接入全部由主线程完成，消费方式见各导出的注释。
 *
 * 数值口径：minecraft.wiki 各生物词条（HP / hitbox / 近战分档 / 掉落 / 繁殖 / 变体概率），
 * 2026-11-21 实抓；项目不存在或未实现的物品按先例近似（海草≈海带、热带鱼桶≈热带鱼、
 * 刷子≈自然蜕甲）并在模块内逐条注明。
 */
import type { ItemDefinition } from './blocks';

/* ============================================================
   一、物品 id 与定义（blocks.ts 只读消费；id 号段 1443-1464）
   ============================================================ */
/** 号段核对（运行期 ITEMS/BLOCKS 全表扫描）：1443-1499 空闲；1443-1449 刷怪蛋，
 *  1450-1464 本波产物/药水；1500-1532 既有滞留扩展段，1533-1535 本波新增滞留（表驱动自动分配）。 */
export const W9_ITEM_IDS = {
  turtleScute: 1450,
  goatHorn: 1451,
  axolotlBucket: 1452,
  torchflowerSeeds: 1453,
  torchflower: 1454,
  pitcherPod: 1455,
  pitcherPlant: 1456,
  armadilloScute: 1457,
  wolfArmor: 1458,
  potionTurtleMaster: 1459,
  potionTurtleMasterExt: 1460,
  potionTurtleMasterII: 1461,
  splashTurtleMaster: 1462,
  splashTurtleMasterExt: 1463,
  splashTurtleMasterII: 1464,
} as const;

/** 海龟壳（官方 Turtle Shell：5 鳞甲头盔形 → 1；已有物品 653 由 R39 族注册）。 */
export const TURTLE_SHELL_ITEM = 653;

/** 神龟药水数值（官方 /w/Potion_of_the_Turtle_Master）：
 *  基础 0:20（缓慢 IV + 抗性提升 III = 减速 60% / 减伤 60%）；
 *  红石延长 0:40；荧石增强 0:20（缓慢 VI + 抗性提升 IV = 减速 90% / 减伤 80%）。
 *  效果 id 沿用项目既有 'slowness' / 'resistance'。 */
const TURTLE_MASTER_BASE = [
  { id: 'slowness', chance: 1, seconds: 20, amp: 3 },
  { id: 'resistance', chance: 1, seconds: 20, amp: 2 },
] as const;
const TURTLE_MASTER_EXT = [
  { id: 'slowness', chance: 1, seconds: 40, amp: 3 },
  { id: 'resistance', chance: 1, seconds: 40, amp: 2 },
] as const;
const TURTLE_MASTER_II = [
  { id: 'slowness', chance: 1, seconds: 20, amp: 5 },
  { id: 'resistance', chance: 1, seconds: 20, amp: 3 },
] as const;
/** 历史药水颜色（官方页面只给效果色 #8D82E6 / 增强 #8D85E6，瓶身色未公布——按效果色近似）。 */
const TURTLE_MASTER_COL = 0x8d82e6;
const TURTLE_MASTER_II_COL = 0x8d85e6;

/** 本波物品定义（blocks.ts 在 ITEMS 主对象闭合后、滞留生成之前统一 Object.assign）。 */
export const W9_ITEMS: ReadonlyArray<{ id: number; def: ItemDefinition }> = [
  { id: W9_ITEM_IDS.turtleScute, def: { name: '海龟鳞甲', en: 'Turtle Scute', kind: 'turtleScute', col: 0x5a8f5a, noMine: true, maxStack: 64 } },
  { id: W9_ITEM_IDS.goatHorn, def: { name: '山羊角', en: 'Goat Horn', kind: 'goatHorn', col: 0xc8b898, noMine: true, maxStack: 1 } },
  { id: W9_ITEM_IDS.axolotlBucket, def: { name: '美西螈桶', en: 'Bucket of Axolotl', kind: 'axolotlBucket', col: 0xf0a0b8, noMine: true, maxStack: 1 } },
  { id: W9_ITEM_IDS.torchflowerSeeds, def: { name: '火把花种子', en: 'Torchflower Seeds', kind: 'torchflowerSeeds', col: 0xe8a040, noMine: true, maxStack: 64 } },
  { id: W9_ITEM_IDS.torchflower, def: { name: '火把花', en: 'Torchflower', kind: 'torchflower', col: 0xf0a020, noMine: true, maxStack: 64 } },
  { id: W9_ITEM_IDS.pitcherPod, def: { name: '瓶子草荚果', en: 'Pitcher Pod', kind: 'pitcherPod', col: 0x7aa84a, noMine: true, maxStack: 64 } },
  { id: W9_ITEM_IDS.pitcherPlant, def: { name: '瓶子草', en: 'Pitcher Plant', kind: 'pitcherPlant', col: 0x5aa0a0, noMine: true, maxStack: 64 } },
  { id: W9_ITEM_IDS.armadilloScute, def: { name: '犰狳鳞甲', en: 'Armadillo Scute', kind: 'armadilloScute', col: 0x9a7a5a, noMine: true, maxStack: 64 } },
  /* 狼铠（官方 /w/Wolf_Armor：6 鳞甲 → 1；耐久 64；吸收狼受到的一切可挡伤害，
   * 每点伤害扣 1 耐久，致命一击仍全额吸收但铠甲碎裂；可用鳞甲直接修复 +8）。 */
  { id: W9_ITEM_IDS.wolfArmor, def: { name: '狼铠', en: 'Wolf Armor', kind: 'wolfArmor', col: 0x9a8a6a, noMine: true, maxStack: 1, durability: 64 } },
  { id: W9_ITEM_IDS.potionTurtleMaster, def: { name: '神龟药水', en: 'Potion of the Turtle Master', kind: 'potionTurtleMaster', col: TURTLE_MASTER_COL, noMine: true, maxStack: 1, food: 0, sat: 0, effects: TURTLE_MASTER_BASE.map(e => ({ ...e })) } },
  { id: W9_ITEM_IDS.potionTurtleMasterExt, def: { name: '长效神龟药水', en: 'Potion of the Turtle Master +', kind: 'potionTurtleMasterExt', col: TURTLE_MASTER_COL, noMine: true, maxStack: 1, food: 0, sat: 0, effects: TURTLE_MASTER_EXT.map(e => ({ ...e })) } },
  { id: W9_ITEM_IDS.potionTurtleMasterII, def: { name: '强效神龟药水', en: 'Potion of the Turtle Master II', kind: 'potionTurtleMasterII', col: TURTLE_MASTER_II_COL, noMine: true, maxStack: 1, food: 0, sat: 0, effects: TURTLE_MASTER_II.map(e => ({ ...e })) } },
  { id: W9_ITEM_IDS.splashTurtleMaster, def: { name: '喷溅型神龟药水', en: 'Splash Potion of the Turtle Master', kind: 'splashTurtleMaster', col: TURTLE_MASTER_COL, noMine: true, maxStack: 1, effects: TURTLE_MASTER_BASE.map(e => ({ ...e })) } },
  { id: W9_ITEM_IDS.splashTurtleMasterExt, def: { name: '喷溅型长效神龟药水', en: 'Splash Potion of the Turtle Master +', kind: 'splashTurtleMasterExt', col: TURTLE_MASTER_COL, noMine: true, maxStack: 1, effects: TURTLE_MASTER_EXT.map(e => ({ ...e })) } },
  { id: W9_ITEM_IDS.splashTurtleMasterII, def: { name: '喷溅型强效神龟药水', en: 'Splash Potion of the Turtle Master II', kind: 'splashTurtleMasterII', col: TURTLE_MASTER_II_COL, noMine: true, maxStack: 1, effects: TURTLE_MASTER_II.map(e => ({ ...e })) } },
];

/* ============================================================
   二、合成配方（crafting.ts 消费；官方 shaped/shapeless 语义）
   ============================================================ */
export interface W9ShapedRecipe { pattern: string[]; key: Record<string, number>; out: number; n?: number }
export interface W9ShapelessRecipe { ingredients: number[]; out: number; n?: number }

export const W9_SHAPED_RECIPES: readonly W9ShapedRecipe[] = [
  // 海龟壳：官方 5 鳞甲「头盔形」（上排 3 + 中排两侧）
  { pattern: ['SSS', 'S S'], key: { S: W9_ITEM_IDS.turtleScute }, out: TURTLE_SHELL_ITEM, n: 1 },
  // 狼铠：官方 6 鳞甲两横排
  { pattern: ['SSS', 'SSS'], key: { S: W9_ITEM_IDS.armadilloScute }, out: W9_ITEM_IDS.wolfArmor, n: 1 },
];
export const W9_SHAPELESS_RECIPES: readonly W9ShapelessRecipe[] = [
  // 火把花 → 橙色染料 1:1（官方 Torchflower 页）
  { ingredients: [W9_ITEM_IDS.torchflower], out: 261, n: 1 },
  // 瓶子草 → 青色染料 1:1（官方 Pitcher Plant 页）
  { ingredients: [W9_ITEM_IDS.pitcherPlant], out: 265, n: 1 },
];

/* ============================================================
   三、生物基础数据（mobrules / entities 消费）
   ============================================================ */
export interface W9MobDef {
  type: string;
  zh: string;
  en: string;
  hp: number;
  hitW: number;
  hitH: number;
  /** 近战三档 [简单, 普通, 困难]；纯被动 null。 */
  dmg: [number, number, number] | null;
  /** 击杀经验档：被动 1-3（mobXp 默认）。 */
  model: 'quadruped' | 'axolotl' | 'frog' | 'tadpole';
}

export const W9_MOBS: readonly W9MobDef[] = [
  // 山羊：10 HP，0.9×1.3；官方冲撞 1/2/3 点（按难度）
  { type: 'goat', zh: '山羊', en: 'Goat', hp: 10, hitW: 0.9, hitH: 1.3, dmg: [1, 2, 3], model: 'quadruped' },
  // 美西螈：14 HP，0.75×0.42；对玩家被动，主动攻击水生小型生物
  { type: 'axolotl', zh: '美西螈', en: 'Axolotl', hp: 14, hitW: 0.75, hitH: 0.42, dmg: null, model: 'axolotl' },
  // 熊猫：20 HP（虚弱变体 10），1.3×1.25；中立（好斗变体受击反击）
  { type: 'panda', zh: '熊猫', en: 'Panda', hp: 20, hitW: 1.3, hitH: 1.25, dmg: [4, 6, 9], model: 'quadruped' },
  // 青蛙：10 HP，0.5×0.5
  { type: 'frog', zh: '青蛙', en: 'Frog', hp: 10, hitW: 0.5, hitH: 0.5, dmg: null, model: 'frog' },
  // 蝌蚪：6 HP，0.3×0.2（官方 0.3×0.2 近似）
  { type: 'tadpole', zh: '蝌蚪', en: 'Tadpole', hp: 6, hitW: 0.3, hitH: 0.2, dmg: null, model: 'tadpole' },
  // 嗅探兽：14 HP，1.9×1.75
  { type: 'sniffer', zh: '嗅探兽', en: 'Sniffer', hp: 14, hitW: 1.9, hitH: 1.75, dmg: null, model: 'quadruped' },
  // 犰狳：12 HP，0.7×0.65；缩壳减伤 (伤害-1)/2
  { type: 'armadillo', zh: '犰狳', en: 'Armadillo', hp: 12, hitW: 0.7, hitH: 0.65, dmg: null, model: 'quadruped' },
];

export const W9_MOB_HEALTH: Record<string, number> = Object.fromEntries(W9_MOBS.map(m => [m.type, m.hp]));
export const W9_MOB_BODY: Record<string, { w: number; h: number }> = Object.fromEntries(W9_MOBS.map(m => [m.type, { w: m.hitW, h: m.hitH }]));
export const W9_MELEE: Record<string, readonly [number, number, number]> = Object.fromEntries(
  W9_MOBS.filter(m => m.dmg).map(m => [m.type, m.dmg as [number, number, number]]),
);

/* ============================================================
   四、繁殖 / 变体（官方概率）
   ============================================================ */
/** 繁殖食材：海龟=海带（官方海草的项目近似）；山羊=小麦；美西螈=热带鱼（官方热带鱼桶——
 * 项目无鱼桶，以热带鱼物品近似）；熊猫=竹子；青蛙=粘液球；嗅探兽=火把花种子；
 * 犰狳=蜘蛛眼。 */
export const W9_BREED_FOOD: Record<string, readonly number[]> = {
  sea_turtle: [1416], // IT_KELP
  goat: [552],        // IT_WHEAT（552，2026-11 运行期实测）
  axolotl: [380],     // IT_TROPICAL_FISH（官方热带鱼桶的项目近似）
  panda: [1419],      // IT_BAMBOO
  frog: [424],        // IT_SLIME_BALL
  sniffer: [W9_ITEM_IDS.torchflowerSeeds],
  armadillo: [312],   // IT_SPIDER_EYE
};
/* 注：上表使用字面量是为了避免 data→blocks 运行时依赖；契约测试按 blocks.IT_* 交叉校验。 */

/** 熊猫变体（官方概率）：normal 163/256、aggressive/lazy/worried/playful 各 1/16、
 *  weak 25/256、brown 1/64。 */
export const PANDA_VARIANTS = ['normal', 'aggressive', 'lazy', 'worried', 'playful', 'weak', 'brown'] as const;
export type PandaVariant = typeof PANDA_VARIANTS[number];
export function pandaVariantRoll(r: number): number {
  let u = Math.max(0, Math.min(0.9999999, r)) * 256;
  if (u < 163) return 0; u -= 163;               // normal
  if (u < 16) return 1; u -= 16;                 // aggressive
  if (u < 16) return 2; u -= 16;                 // lazy
  if (u < 16) return 3; u -= 16;                 // worried
  if (u < 16) return 4; u -= 16;                 // playful
  if (u < 25) return 5; u -= 25;                 // weak
  return 6;                                      // brown (1/64 ≈ 4/256)
}
/** 变体序号 → 中文名（HUD/提示用）。 */
export const PANDA_VARIANT_ZH: Readonly<Record<string, string>> = {
  normal: '普通', aggressive: '好斗', lazy: '慵懒', worried: '胆小', playful: '顽皮', weak: '虚弱', brown: '棕色',
};

/** 美西螈 5 变体（官方：白化 50%、棕色/金色/青色各约 1/6、蓝色 1/1200 突变）。 */
export const AXOLOTL_VARIANTS = ['leucistic', 'wild', 'gold', 'cyan', 'blue'] as const;
export type AxolotlVariant = typeof AXOLOTL_VARIANTS[number];
const BLUE_CHANCE = 1 / 1200;
export function axolotlVariantRoll(r: number): number {
  const u = Math.max(0, Math.min(0.9999999, r));
  if (u < BLUE_CHANCE) return 4; // blue
  const t = (u - BLUE_CHANCE) / (1 - BLUE_CHANCE);
  return t < 0.5 ? 0 : t < 0.6667 ? 1 : t < 0.8334 ? 2 : 3;
}
/** 繁殖变体遗传：蓝色 1/1200 突变，否则等概率取一亲本变体（官方）。 */
export function axolotlBreedVariant(a: number, b: number, r: number): number {
  const u = Math.max(0, Math.min(0.9999999, r));
  if (u < BLUE_CHANCE) return 4;
  return u < (1 + BLUE_CHANCE) / 2 ? a : b;
}

/** 青蛙 3 变体：tadpole 成熟时按所在群系决定（官方与亲本无关）。 */
export const FROG_VARIANTS = ['temperate', 'warm', 'cold'] as const;
export type FrogVariant = typeof FROG_VARIANTS[number];
export function frogVariantOfBiome(biome: string): number {
  if (biome === 'snow') return 2; // cold
  if (biome === 'swamp' || biome === 'jungle') return 1; // warm
  return 0; // temperate
}
/** 蛙明灯映射（官方）：temperate→赭红 989 / warm→珍白 991 / cold→苔绿 990。 */
export function froglightOfVariant(variant: number): number {
  return variant === 2 ? 990 : variant === 1 ? 991 : 989;
}

/* ============================================================
   五、行为数值（entities / interaction 消费）
   ============================================================ */
export const W9_AI = {
  /** 山羊冲撞：每 30s-5min 选 4-16 格内静止目标（官方），这里取 45-150s 项目节奏。 */
  goatRamMin: 45, goatRamMax: 150, goatRamRangeMin: 4, goatRamRangeMax: 16, goatRamSpeed: 2.4,
  goatScreamingChance: 0.02,
  /** 犰狳缩壳：受击/附近亡灵/疾跑玩家触发；3s 无威胁展开；缩壳伤害 (dmg-1)/2。 */
  armadilloRollSeconds: 3, armadilloScuteMin: 300, armadilloScuteMax: 600,
  /** 美西螈装死：水下受伤 1/3 触发 10s 装死 + 再生 I。 */
  axolotlPlayDeadChance: 1 / 3, axolotlPlayDeadSeconds: 10,
  /** 青蛙舌击 8 格；吃小型岩浆怪/史莱姆（size=1）；蛙明灯掉落。 */
  frogTongueRange: 8,
  /** 嗅探兽刨地 60-120s（官方 8 分钟冷却的项目节奏近似），产出火把花种子/瓶子草荚果各 50%。 */
  snifferDigMin: 60, snifferDigMax: 120,
  /** 蝌蚪 20 分钟成熟（官方）；嗅探兽幼崽 40 分钟（官方）。 */
  tadpoleGrowSeconds: 1200, snifferGrowSeconds: 2400,
} as const;

/** 山羊冲撞伤害（按难度 1/2/3；和平档不冲撞——entities 门禁用 hostileSpawnAllowed 近似）。 */
export function goatRamDamage(diff: number): number {
  return diff >= 3 ? 3 : diff === 2 ? 2 : diff >= 1 ? 1 : 0;
}
/** 尖叫山羊判定（自然生成/繁殖基础概率 2%）。 */
export function goatScreamingRoll(r: number): boolean { return r < W9_AI.goatScreamingChance; }
/** 繁殖尖叫遗传：双亲皆尖叫 100%，单亲 50%，否则 2%。 */
export function goatBreedScreaming(a: boolean, b: boolean, r: number): boolean {
  if (a && b) return true;
  if (a || b) return r < 0.5;
  return goatScreamingRoll(r);
}
/** 山羊色编码：bit0 = 尖叫，bit1-2 = 剩余角数 0..2（存档 color 槽 0..15）。 */
export const goatColorByte = (screaming: boolean, horns: number): number =>
  (screaming ? 1 : 0) | ((Math.max(0, Math.min(2, horns | 0))) << 1);
export const goatScreamingOf = (byte: number): boolean => (byte & 1) !== 0;
export const goatHornsOf = (byte: number): number => (byte >> 1) & 3;

/** 犰狳缩壳减伤公式（官方 "(original damage-1)/2"，/kill 除外——项目无 /kill 生物通道）。 */
export function armadilloRolledDamage(damage: number): number {
  if (damage <= 1) return 0;
  return (damage - 1) / 2;
}
/** 犰狳自然蜕甲间隔（秒，官方 5-10 分钟）。 */
export function armadilloScuteDelay(r: number): number {
  return W9_AI.armadilloScuteMin + Math.max(0, Math.min(0.9999999, r)) * (W9_AI.armadilloScuteMax - W9_AI.armadilloScuteMin);
}
/** 美西螈装死判定。 */
export function axolotlPlayDeadRoll(r: number): boolean { return r < W9_AI.axolotlPlayDeadChance; }

/** 嗅探兽刨地掉落：火把花种子 / 瓶子草荚果各 50%。 */
export function snifferDigLoot(r: number): number {
  return r < 0.5 ? W9_ITEM_IDS.torchflowerSeeds : W9_ITEM_IDS.pitcherPod;
}
export function snifferDigDelay(r: number): number {
  return W9_AI.snifferDigMin + Math.max(0, Math.min(0.9999999, r)) * (W9_AI.snifferDigMax - W9_AI.snifferDigMin);
}
/** 青蛙产卵量：2-5 只蝌蚪（官方）。 */
export function frogTadpoleCount(r: number): number {
  return 2 + Math.min(3, Math.max(0, Math.floor(r * 4)));
}

/** 狼铠吸收：吸收一切可挡伤害；每点伤害 1 耐久，耐久不足时仍全额吸收并碎裂。 */
export function wolfArmorAbsorb(dur: number, damage: number): { dur: number; absorbed: boolean; broke: boolean } {
  if (dur <= 0) return { dur: 0, absorbed: false, broke: false };
  const next = Math.max(0, dur - Math.max(0, damage));
  return { dur: next, absorbed: true, broke: next <= 0 };
}
/** 狼铠用鳞甲直接修复：每片 +8 耐久（上限 64）。 */
export const WOLF_ARMOR_MAX_DURABILITY = 64;
export function wolfArmorRepair(dur: number, amount = 8): number {
  return Math.min(WOLF_ARMOR_MAX_DURABILITY, Math.max(0, dur) + amount);
}
/** 海龟幼崽成年掉落 1 鳞甲（官方：baby grows into adult → 1 scute）。 */
export const TURTLE_SCUTE_ON_GROW = 1;

/* ============================================================
   六、声明式生成表（entities 消费；每类上限 + 全局上限 30）
   ============================================================ */
export interface W9SpawnRule {
  type: string;
  /** 单类型上限。 */
  cap: number;
  /** 每 2.2s 生成拍的单次概率。 */
  chance: number;
  /** 群组数量。 */
  group: number;
  biome?: 'snow' | 'jungle' | 'swamp';
  ground: 'snow' | 'grass' | 'sand';
  dayOnly?: boolean;
  /** 需要 4 格内有水（海龟海滩 / 青蛙水边）。 */
  nearWater?: boolean;
}
/** 自然生成口径（官方群系的项目近似）：山羊雪原、熊猫丛林、青蛙沼泽水边、
 *  犰狳沙地、海龟沙滩。美西螈为深水特例（entities 专用分支，cap 2）。 */
export const W9_SPAWN_RULES: readonly W9SpawnRule[] = [
  { type: 'goat', cap: 3, chance: 0.12, group: 2, biome: 'snow', ground: 'snow' },
  { type: 'panda', cap: 2, chance: 0.06, group: 1, biome: 'jungle', ground: 'grass', dayOnly: true },
  { type: 'frog', cap: 2, chance: 0.12, group: 2, biome: 'swamp', ground: 'grass', nearWater: true },
  { type: 'armadillo', cap: 3, chance: 0.12, group: 2, ground: 'sand', dayOnly: true },
  { type: 'sea_turtle', cap: 3, chance: 0.08, group: 1, ground: 'sand', dayOnly: true, nearWater: true },
];
/** 美西螈深水生成（cap 2）与蝌蚪/嗅探兽无自然生成（繁殖/创造来源）。 */
export const AXOLOTL_SPAWN_CAP = 2;

/* ============================================================
   七、测试端点：变体色表（models 消费）
   ============================================================ */
/** 熊猫变体颜色：0 白身黑肢、1 好斗、2 慵懒、3 胆小、4 顽皮、5 虚弱、6 棕色。 */
export const PANDA_BODY_COLORS: ReadonlyArray<{ body: number; limb: number }> = [
  { body: 0xe8e8e8, limb: 0x2a2a2e }, { body: 0xe8e8e8, limb: 0x2a2a2e },
  { body: 0xe8e8e8, limb: 0x2a2a2e }, { body: 0xe8e8e8, limb: 0x2a2a2e },
  { body: 0xe8e8e8, limb: 0x2a2a2e }, { body: 0xd8d8d8, limb: 0x2a2a2e },
  { body: 0x9a6b4a, limb: 0x4a3220 },
];
/** 美西螈变体颜色（体色 / 鳃色）。 */
export const AXOLOTL_COLORS: ReadonlyArray<{ body: number; gill: number }> = [
  { body: 0xf0a0b8, gill: 0xe86a96 }, // leucistic
  { body: 0x7a5a3a, gill: 0xc87a50 }, // wild
  { body: 0xe8c040, gill: 0xf0e070 }, // gold
  { body: 0x5ac8c8, gill: 0x8ae8e8 }, // cyan
  { body: 0x4a6ae8, gill: 0x8a9af8 }, // blue
];
/** 青蛙变体颜色（体色）。 */
export const FROG_COLORS: readonly number[] = [0xe08a3a, 0x6a8a4a, 0x4a9a5a];

/** 契约/引导共用：本波自然生成类型集合。 */
export const W9_SPAWN_TYPES: ReadonlySet<string> = new Set(W9_SPAWN_RULES.map(r => r.type));