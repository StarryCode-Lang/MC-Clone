/* 我的世界 — 网页版
 * 酿造规则（D62，纯函数；无 DOM / 无运行时依赖，node 契约测试可直接 import）。
 *
 * 官方依据（minecraft.wiki，D62 抓取）：
 *   /w/Brewing —— 水瓶 + 下界疣 = 粗制的药水；粗制 + 材料 = 效果药水；
 *     任意药水 + 火药 = 对应喷溅药水；单次酿造 20 秒（400 tick）。
 *   /w/Brewing_Stand —— 燃料烈焰粉，1 份 = 20 次酿造。
 *
 * 材料替代（本项目无下界维度，边界见 docs/minecraft-alignment.md）：
 *   闪烁的西瓜片 → 西瓜片；恶魂之泪 → 金胡萝卜；蜘蛛眼 → 腐肉。
 */
import {
  IT_BLAZE_POWDER, IT_FLESH, IT_GOLDEN_CARROT, IT_GUNPOWDER, IT_MELON_SLICE, IT_NETHER_WART,
  IT_POTION_AWKWARD, IT_POTION_HEAL, IT_POTION_POISON, IT_POTION_REGEN, IT_POTION_SPEED, IT_POTION_STRENGTH,
  IT_SPLASH_POISON, IT_SUGAR, IT_WATER_BOTTLE,
} from './blocks';

/** 单次酿造时长（秒）：官方 400 tick = 20 秒。 */
export const BREW_SECONDS = 20;
/** 1 份烈焰粉可支持的酿造次数（官方 20）。 */
export const BREW_FUEL_USES = 20;

/** 可放入瓶位的物品（水瓶与各类药水）。 */
export const BOTTLE_ITEMS: ReadonlySet<number> = new Set([
  IT_WATER_BOTTLE, IT_POTION_AWKWARD, IT_POTION_HEAL, IT_POTION_REGEN,
  IT_POTION_SPEED, IT_POTION_STRENGTH, IT_POTION_POISON, IT_SPLASH_POISON,
]);

export interface BrewRecipe { from: number; ing: number; to: number }

/** 酿造配方表（官方酿造树；替代材料见文件头）。 */
export const BREW_RECIPES: readonly BrewRecipe[] = [
  { from: IT_WATER_BOTTLE, ing: IT_NETHER_WART, to: IT_POTION_AWKWARD },
  { from: IT_POTION_AWKWARD, ing: IT_SUGAR, to: IT_POTION_SPEED },
  { from: IT_POTION_AWKWARD, ing: IT_MELON_SLICE, to: IT_POTION_HEAL },
  { from: IT_POTION_AWKWARD, ing: IT_GOLDEN_CARROT, to: IT_POTION_REGEN },
  { from: IT_POTION_AWKWARD, ing: IT_BLAZE_POWDER, to: IT_POTION_STRENGTH },
  { from: IT_POTION_AWKWARD, ing: IT_FLESH, to: IT_POTION_POISON },
  { from: IT_POTION_POISON, ing: IT_GUNPOWDER, to: IT_SPLASH_POISON },
];

/** 纯函数：给定瓶内物品与材料，返回产物（无配方 → null）。 */
export function brewResultOf(from: number, ing: number): number | null {
  for (const r of BREW_RECIPES) if (r.from === from && r.ing === ing) return r.to;
  return null;
}
/** 该物品能否作为酿造材料（配方表里出现过）。 */
export function isBrewIngredient(type: number): boolean {
  return BREW_RECIPES.some(r => r.ing === type);
}
/** 该材料能作用于哪些瓶位（无效配方不消耗材料）。 */
export function brewActiveSlots(bottles: ReadonlyArray<{ type: number } | null>, ing: number | null): number[] {
  if (ing === null) return [];
  const out: number[] = [];
  for (let k = 0; k < bottles.length; k++) {
    const s = bottles[k];
    if (s && brewResultOf(s.type, ing) !== null) out.push(k);
  }
  return out;
}
