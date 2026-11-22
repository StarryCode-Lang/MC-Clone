/* 我的世界 — 网页版
 * R86 第8波：皮革盔甲染色（纯规则层，零 DOM 依赖——crafting / inventory / 契约共用）。
 *
 * 官方口径（minecraft.wiki/w/Leather_Armor、/w/Dye、/w/Armor#Dyeing，2026-11 实抓）：
 *  - 皮革盔甲可与 1–8 个染料在合成格里染色（Java `crafting_special_armordye`）。
 *  - 颜色混合 = 对「已有的自定义颜色（若有）+ 每个染料色」逐通道取平均；
 *    未染色盔甲只按染料平均（红染料 → 红甲，#B02E26，不与默认皮革色 #A06540 混合）。
 *  - 未染色的默认皮革色为 #A06540（官方原文 "Default undyed color is #A06540"）。
 *  - 本项目无炼药锅，去色（cauldron washing）不做——边界见 alignment。
 */
import {
  ITEMS,
  IT_LEATHER_HELMET, IT_LEATHER_CHESTPLATE, IT_LEATHER_LEGGINGS, IT_LEATHER_BOOTS,
  IT_BONE_MEAL, IT_DYE_ORANGE, IT_DYE_MAGENTA, IT_DYE_LIGHT_BLUE, IT_DYE_YELLOW, IT_DYE_LIME,
  IT_DYE_PINK, IT_DYE_GRAY, IT_DYE_LIGHT_GRAY, IT_DYE_CYAN, IT_DYE_PURPLE, IT_DYE_BLUE,
  IT_DYE_BROWN, IT_DYE_GREEN, IT_DYE_RED, IT_DYE_BLACK,
} from './blocks';

/** 未染色皮革盔甲的默认颜色（官方 #A06540）。 */
export const DEFAULT_LEATHER_COLOR = 0xa06540;
/** 可染色皮革盔甲四件（头盔/胸甲/护腿/靴子）。 */
export const LEATHER_ARMOR_IDS: ReadonlySet<number> = new Set([
  IT_LEATHER_HELMET, IT_LEATHER_CHESTPLATE, IT_LEATHER_LEGGINGS, IT_LEATHER_BOOTS,
]);
export function isLeatherArmor(type: number): boolean {
  return LEATHER_ARMOR_IDS.has(type);
}
/** 官方 16 染料基色（Java DyeColor 的 texture diffuse color；与羊毛 16 色同源）。 */
export const DYE_RGB: readonly number[] = [
  0xf9fffe, // 0 white（骨粉）
  0xf9801d, // 1 orange
  0xc74ebd, // 2 magenta
  0x3ab3da, // 3 light_blue
  0xfed83d, // 4 yellow
  0x80c71f, // 5 lime
  0xf38baa, // 6 pink
  0x474f52, // 7 gray
  0x9d9d97, // 8 light_gray
  0x169c9c, // 9 cyan
  0x8932b8, // 10 purple
  0x3c44aa, // 11 blue
  0x835432, // 12 brown
  0x5e7c16, // 13 green
  0xb02e26, // 14 red
  0x1d1d21, // 15 black
];
/** 染料物品 → 官方颜色序号（0..15；不是染料返回 -1）。白 = 骨粉（与羊染色同一口径）。 */
const DYE_INDEX: ReadonlyMap<number, number> = new Map<number, number>([
  [IT_BONE_MEAL, 0], [IT_DYE_ORANGE, 1], [IT_DYE_MAGENTA, 2], [IT_DYE_LIGHT_BLUE, 3],
  [IT_DYE_YELLOW, 4], [IT_DYE_LIME, 5], [IT_DYE_PINK, 6], [IT_DYE_GRAY, 7],
  [IT_DYE_LIGHT_GRAY, 8], [IT_DYE_CYAN, 9], [IT_DYE_PURPLE, 10], [IT_DYE_BLUE, 11],
  [IT_DYE_BROWN, 12], [IT_DYE_GREEN, 13], [IT_DYE_RED, 14], [IT_DYE_BLACK, 15],
]);
export function dyeColorIndex(item: number): number {
  return DYE_INDEX.get(item) ?? -1;
}
/** 染料物品 → 24 位 RGB（非染料返回 -1）。 */
export function dyeColorOf(item: number): number {
  const i = dyeColorIndex(item);
  return i >= 0 ? DYE_RGB[i]! : -1;
}
/** 任意物品的实际显示色（染色皮革盔甲 = tint；否则取注册表 col）。 */
export function itemDisplayColor(type: number, tint?: number): number {
  return tint !== undefined ? tint & 0xffffff : (ITEMS[type]?.col ?? 0xffffff);
}
/**
 * 官方染色混合（纯函数）：
 *  - base = 盔甲已有自定义颜色（未染过 = null，不参与平均）；
 *  - dyes = 每个染料物品的 RGB；
 *  - 逐通道四舍五入平均；无染料 → 返回 base ?? 默认皮革色。
 * 注入数组顺序不影响结果（求和可交换），便于契约端点测试。
 */
export function blendLeatherColor(base: number | null, dyes: readonly number[]): number {
  const parts = base !== null ? [...dyes, base] : [...dyes];
  if (parts.length === 0) return DEFAULT_LEATHER_COLOR;
  let r = 0, g = 0, b = 0;
  for (const c of parts) {
    r += (c >> 16) & 0xff; g += (c >> 8) & 0xff; b += c & 0xff;
  }
  const n = parts.length;
  return ((Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n)) & 0xffffff;
}
/** 染色结果（供 UI/契约展示）：base=null 表示未染色。 */
export function dyeLeather(base: number | null, dyeItems: readonly number[]): number {
  const colors = dyeItems.map(dyeColorOf).filter(c => c >= 0);
  return blendLeatherColor(base, colors);
}
/** 一个物品栏堆的 tint（未染色返回 undefined）。 */
export function tintOf(stack: { type: number; tint?: number } | null | undefined): number | undefined {
  return stack && isLeatherArmor(stack.type) ? stack.tint : undefined;
}