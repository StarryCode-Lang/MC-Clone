/* 我的世界 — 网页版
 * 第16波：重锤（Mace）纯规则 —— 零 DOM / 零渲染依赖，node 契约可直跑。
 *
 * 官方依据（minecraft.wiki，2026-11-21 实抓 /w/Mace /w/Density /w/Breach /w/Wind_Burst）：
 *  - 重锤基础伤害 6、攻击速度 0.6、耐久 500；下落高度 > 1.5 格命中触发「重击」（smash）。
 *  - 重击附加伤害按下落距离分段：前 3 格每格 4 点、其后 5 格每格 2 点、再往后每格 1 点
 *    （官方 "4 damage per block fallen, up to 3 blocks; then 2 per block up to 8; then 1"）。
 *  - 致密 Density：每级每格下落额外 +0.5 点重击伤害（官方 +0.5 damage per level per block）。
 *  - 破甲 Breach：每级使目标护甲有效性降低 15%（官方 "reduces armor effectiveness by 15% per level"）。
 *  - 风爆 Wind Burst：重击命中后把周围实体向上/向外击飞；本项目取 4 + 2×等级 格/秒竖直初速、
 *    半径 3 + 0.5×等级（官方无公开精确值，按体验校准，边界见 alignment）。
 */
import { ENCH_BREACH, ENCH_DENSITY, ENCH_WIND_BURST, enchLevelOf } from '../enchants';
import type { ItemStack } from '../types';

/** 重击触发所需最小下落距离（格）。 */
export const MACE_SMASH_MIN_FALL = 1.5;
/** 重击基础附加伤害（未计致密）。 */
export function maceSmashBonus(fallDistance: number, densityLevel = 0): number {
  if (!(fallDistance > MACE_SMASH_MIN_FALL)) return 0;
  const d = fallDistance;
  const base = Math.min(d, 3) * 4 + Math.min(Math.max(d - 3, 0), 5) * 2 + Math.max(d - 8, 0);
  const density = Math.max(0, Math.floor(densityLevel)) * 0.5 * d;
  return Math.round((base + density) * 10) / 10;
}
/** 破甲对目标护甲点数的保留系数（1 = 无破甲；每级 -15%，下限 0.4）。 */
export function maceBreachArmorFactor(breachLevel: number): number {
  return Math.max(0.4, 1 - 0.15 * Math.max(0, Math.floor(breachLevel)));
}
/** 风爆半径（格）。 */
export function windBurstRadius(level: number): number {
  const lv = Math.max(0, Math.floor(level));
  return lv > 0 ? 3 + 0.5 * lv : 0;
}
/** 风爆竖直初速（格/秒）。 */
export function windBurstLaunch(level: number): number {
  const lv = Math.max(0, Math.floor(level));
  return lv > 0 ? 4 + 2 * lv : 0;
}
/** 从手持物品一次读出重锤三条附魔（未持重锤时全 0）。 */
export function maceEnchantsOf(s: ItemStack | null | undefined): { density: number; breach: number; windBurst: number } {
  return {
    density: enchLevelOf(s, ENCH_DENSITY),
    breach: enchLevelOf(s, ENCH_BREACH),
    windBurst: enchLevelOf(s, ENCH_WIND_BURST),
  };
}