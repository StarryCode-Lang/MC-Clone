/* 我的世界 — 网页版
 * R85（第7波）农业作物与食物合成链纯规则层（零 DOM / 零 world 依赖，node 契约可直跑）。
 *
 * 官方依据（minecraft.wiki，2026-11-21 抓取）：
 *   /w/Composter —— 7 层堆肥；每层按物品成功率推进（种子 30% / 作物 50% / 熟食 65% /
 *     蛋糕·南瓜派 100% 等）；满 7 层后使用产 1 骨粉并清零；比较器输出 = 填充层数（0-7）。
 *   /w/Huge_Mushroom —— 骨粉催熟蘑菇成巨型蘑菇（柄 + 3×3 菌盖；本项目取 3 高柄 + 3×3×2 盖）。
 *   /w/Fortune —— 作物掉落加成；可可豆/发光浆果/甜浆果按「每级 1/(L+1) 概率 +1」近似
 *     （官方各作物表不完全统一，本项目取统一 bonus 口径并在 alignment 记录边界）。
 *   /w/Suspicious_Stew —— 花决定效果：蒲公英饱和 / 虞美人夜视 / 绛紫花抗火 /
 *     矢车菊跳跃提升 / 蓝色花美草失明 / 滨菊再生。
 *
 * 运行时接线：crops.ts（随机刻/采集）、interaction.ts（放置/骨粉/堆肥/蛋糕）、mining.ts
 * （掉落时运）、crafting.ts（配方）共同消费本模块；规则层不读写世界。
 */
import {
  IT_SEEDS, IT_BEETROOT_SEEDS, IT_MELON_SEEDS, IT_PUMPKIN_SEEDS, IT_WHEAT, IT_CARROT, IT_POTATO,
  IT_BEETROOT, IT_MELON_SLICE, IT_SUGAR, IT_KELP, IT_DRIED_KELP, IT_COCOA_BEANS, IT_GLOW_BERRIES,
  IT_SWEET_BERRIES, IT_BREAD, IT_COOKIE, IT_BAKED_POTATO, IT_CAKE, IT_PUMPKIN_PIE, IT_MUSHROOM_RED,
  IT_MUSHROOM_BROWN, IT_MUSHROOM_STEW, IT_RABBIT_STEW, DRIED_KELP_BLOCK,
  SUGAR_CANE, CACTUS, PUMPKIN, MELON, TALL_GRASS,
  MUSHROOM_STEM, MUSHROOM_RED_BLOCK, MUSHROOM_BROWN_BLOCK,
  IT_SUSPICIOUS_STEW_DANDELION, IT_SUSPICIOUS_STEW_POPPY, IT_SUSPICIOUS_STEW_ALLIUM,
  IT_SUSPICIOUS_STEW_CORNFLOWER, IT_SUSPICIOUS_STEW_AZURE_BLUET, IT_SUSPICIOUS_STEW_OXEYE_DAISY,
  DANDELION, POPPY, ALLIUM, CORNFLOWER, AZURE_BLUET, OXEYE_DAISY,
} from '../blocks';

/* ============================================================
   堆肥桶（Composter）
============================================================ */
export const COMPOST_LEVELS = 7;
/** 物品 → 推进一层的成功率（官方 Composter 表的分档近似；未列出的物品不可堆肥）。 */
export const COMPOSTABLES: ReadonlyMap<number, number> = new Map<number, number>([
  // 30%：种子 / 小型植物
  [IT_SEEDS, 0.3], [IT_BEETROOT_SEEDS, 0.3], [IT_MELON_SEEDS, 0.3], [IT_PUMPKIN_SEEDS, 0.3],
  [CACTUS, 0.3], [TALL_GRASS, 0.3], [SUGAR_CANE, 0.3], [IT_KELP, 0.3],
  // 50%：作物 / 浆果 / 蘑菇
  [IT_WHEAT, 0.5], [IT_CARROT, 0.5], [IT_POTATO, 0.5], [IT_BEETROOT, 0.5], [IT_MELON_SLICE, 0.5],
  [PUMPKIN, 0.5], [MELON, 0.5], [IT_GLOW_BERRIES, 0.5], [IT_SWEET_BERRIES, 0.5],
  [IT_COCOA_BEANS, 0.5], [IT_MUSHROOM_RED, 0.65], [IT_MUSHROOM_BROWN, 0.65],
  [MUSHROOM_STEM, 0.65], [MUSHROOM_RED_BLOCK, 0.65], [MUSHROOM_BROWN_BLOCK, 0.65],
  // 65%：熟食 / 干海带
  [IT_BREAD, 0.65], [IT_COOKIE, 0.65], [IT_BAKED_POTATO, 0.65], [IT_DRIED_KELP, 0.65],
  // 85%：汤 / 干海带块
  [IT_MUSHROOM_STEW, 0.85], [IT_RABBIT_STEW, 0.85], [DRIED_KELP_BLOCK, 0.85],
  // 100%：蛋糕 / 南瓜派（官方表高价值食物）
  [IT_CAKE, 1], [IT_PUMPKIN_PIE, 1], [IT_SUGAR, 0.3],
]);
/** 物品可堆肥概率（不可堆肥返回 undefined）。 */
export const compostChanceOf = (type: number): number | undefined => COMPOSTABLES.get(type);
/** 一次堆肥使用的结果：消耗物品、下一等级、是否产出骨粉。
 *  满 7 层时使用 = 取骨粉（官方「collected by using the composter a final time」），
 *  不消耗手持物品并清零。 */
export function compostUse(level: number, type: number, random: () => number = Math.random):
  { consumed: boolean; level: number; boneMeal: boolean } {
  const chance = COMPOSTABLES.get(type);
  const lv = Math.max(0, Math.min(COMPOST_LEVELS, level | 0));
  if (chance === undefined) return { consumed: false, level: lv, boneMeal: false };
  if (lv >= COMPOST_LEVELS) return { consumed: false, level: 0, boneMeal: true };
  return { consumed: true, level: random() < chance ? lv + 1 : lv, boneMeal: false };
}
/** 空手/非堆肥物品使用满层堆肥桶：取 1 骨粉并清零；未满不产出。 */
export function composterExtract(level: number): { level: number; boneMeal: boolean } {
  const lv = Math.max(0, Math.min(COMPOST_LEVELS, level | 0));
  return lv >= COMPOST_LEVELS ? { level: 0, boneMeal: true } : { level: lv, boneMeal: false };
}
/** 比较器读取堆肥桶：官方输出 = 填充层数（0-7）。 */
export const composterComparatorSignal = (level: number): number =>
  Math.max(0, Math.min(COMPOST_LEVELS, level | 0));

/* ============================================================
   巨型蘑菇（Huge Mushroom）
============================================================ */
export interface GiantMushroomBlock { dx: number; dy: number; dz: number; type: number }
/** 巨型蘑菇布局（相对种植格 (0,0,0)）：3 高柄 + 顶部 3×3×2 菌盖（中心柱在盖层内保留菌盖色）。
 *  红/棕蘑菇共用结构，仅菌盖块 ID 不同。契约直测 21 块与包围盒。 */
export function giantMushroomLayout(red: boolean): GiantMushroomBlock[] {
  const cap = red ? MUSHROOM_RED_BLOCK : MUSHROOM_BROWN_BLOCK;
  const out: GiantMushroomBlock[] = [];
  for (let dy = 1; dy <= 3; dy++) out.push({ dx: 0, dy, dz: 0, type: MUSHROOM_STEM });
  for (let dy = 4; dy <= 5; dy++) {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      out.push({ dx, dy, dz, type: cap });
    }
  }
  return out;
}
/** 巨型蘑菇所需空间：柄 3 格 + 盖 2 层（3×3）。返回需全部为空气/可替换植物的相对格。 */
export function giantMushroomAirCells(): Array<readonly [number, number, number]> {
  const out: Array<readonly [number, number, number]> = [];
  for (let dy = 1; dy <= 3; dy++) out.push([0, dy, 0]);
  for (let dy = 4; dy <= 5; dy++) {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) out.push([dx, dy, dz]);
  }
  return out;
}

/* ============================================================
   时运作物掉落加成（统一 bonus 口径）
============================================================ */
/** 时运额外件数：每级 1/(L+1) 概率 +1（L=0 → 0）。 */
function fortuneBonus(fortune: number, random: () => number): number {
  const lv = Math.max(0, Math.floor(fortune));
  if (lv <= 0) return 0;
  return random() < 1 / (lv + 1) ? 1 : 0;
}
/** 可可豆：age 0/1/2 → 1/2/3，时运每级最多 +1（上限 4，官方 Cocoa 近似）。 */
export function cocoaDropCount(age: number, fortune = 0, random: () => number = Math.random): number {
  const base = 1 + Math.max(0, Math.min(2, age | 0));
  return Math.min(4, base + fortuneBonus(fortune, random));
}
/** 发光浆果：无果 0；有果 1-2 + 时运，每级最多 +1（上限 4）。 */
export function glowBerryDropCount(hasBerries: boolean, fortune = 0, random: () => number = Math.random): number {
  if (!hasBerries) return 0;
  const base = 1 + Math.floor(random() * 2);
  return Math.min(4, base + fortuneBonus(fortune, random));
}
/** 甜浆果：成熟丛 1-3 + 时运每级最多 +1（上限 5）。 */
export function sweetBerryDropCount(fortune = 0, random: () => number = Math.random): number {
  const base = 1 + Math.floor(random() * 3);
  return Math.min(5, base + fortuneBonus(fortune, random));
}

/* ============================================================
   谜之炖菜：花 → 效果 / 物品变体
============================================================ */
export interface StewEffect { id: string; seconds: number; amp: number }
/** 官方 /w/Suspicious_Stew：本项目可用 6 种花的效果表（花色 → 效果 + 物品变体）。 */
export const SUSPICIOUS_STEW_EFFECTS: ReadonlyMap<number, StewEffect> = new Map([
  [DANDELION, { id: 'saturation', seconds: 0, amp: 0 }],
  [POPPY, { id: 'nightVision', seconds: 5, amp: 0 }],
  [ALLIUM, { id: 'fireres', seconds: 4, amp: 0 }],
  [CORNFLOWER, { id: 'jumpBoost', seconds: 6, amp: 0 }],
  [AZURE_BLUET, { id: 'blindness', seconds: 6, amp: 0 }],
  [OXEYE_DAISY, { id: 'regeneration', seconds: 6, amp: 0 }],
]);
/** 花 → 谜之炖菜物品变体（未列出返回 0）。 */
export const SUSPICIOUS_STEW_ITEMS: ReadonlyMap<number, number> = new Map([
  [DANDELION, IT_SUSPICIOUS_STEW_DANDELION],
  [POPPY, IT_SUSPICIOUS_STEW_POPPY],
  [ALLIUM, IT_SUSPICIOUS_STEW_ALLIUM],
  [CORNFLOWER, IT_SUSPICIOUS_STEW_CORNFLOWER],
  [AZURE_BLUET, IT_SUSPICIOUS_STEW_AZURE_BLUET],
  [OXEYE_DAISY, IT_SUSPICIOUS_STEW_OXEYE_DAISY],
]);
export const suspiciousStewItemOf = (flower: number): number => SUSPICIOUS_STEW_ITEMS.get(flower) ?? 0;

/* ============================================================
   蛋糕分片 / 脚手架
============================================================ */
/** 蛋糕每片：2 饥饿 / 0.4 饱和度（官方 /w/Cake）；7 片吃完。 */
export const CAKE_SLICE_FOOD_VALUE = 2, CAKE_SLICE_SAT_VALUE = 0.4;
/** 脚手架攀爬速度（格/秒；玩家物理在 player.physicsStep 消费）。 */
export const SCAFFOLD_CLIMB_SPEED = 3.2, SCAFFOLD_SLIDE_SPEED = 1.4;