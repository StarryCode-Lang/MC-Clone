/* 我的世界 — 网页版
 * 状态效果纯数值规则（无 DOM / 无 player / 无存档依赖）。
 *
 * 为什么单独成文件：`effects.ts` 依赖 player → menus → render（模块求值时取 `#game` 画布），
 * 无法在 node 契约测试里真实加载。把可测的数值公式放这里，`effects.ts` 原样重导出，
 * 契约测试直接 import 本模块 —— 与 brew_rules / redstone_rules / mobrules 的「纯规则 + 运行时」分层一致。
 *
 * 数值口径（Java 版，普通难度）：
 * - 中毒 Poison：每 25 tick（1.25s）扣 1 点血，不会致死；等级每 +1 间隔减半。
 * - 再生 Regeneration：每 50 tick（2.5s）回 1 点血；等级每 +1 间隔减半。
 * - 伤害吸收 Absorption：4 点/级。
 * - 饥饿 Hunger：exhaustion 0.005 × 等级 /tick，4 点 exhaustion 折 1 点饥饿。
 * - 虚弱 Weakness：近战伤害 −4/级（/w/Weakness）。
 */

/** 中毒结算间隔（秒）。amp = 等级 - 1。 */
export function poisonInterval(amp: number) { return 1.25 / (1 + Math.max(0, amp)); }
/** 再生结算间隔（秒）。 */
export function regenInterval(amp: number) { return 2.5 / (1 + Math.max(0, amp)); }
/** 伤害吸收点数（官方 4 点/级）。 */
export function absorptionFor(amp: number) { return 4 * (1 + Math.max(0, amp)); }
/** 饥饿效果每秒折算的饥饿点数（官方 exhaustion 0.005/tick，4 点折 1 点饥饿）。 */
export function hungerDrainPerSecond(amp: number) { return 0.005 * (1 + Math.max(0, amp)) * 20 / 4; }
/** 虚弱惩罚（官方 Weakness 近战伤害 −4/级；interaction 近战结算调用）。 */
/** D203 官方 Slowness：移速每级 -15%（I -15% … IV -60%，下限 x0.4）。 */
export function slownessFactor(amp: number): number {
  return Math.max(0.4, 1 - 0.15 * (Math.trunc(amp) + 1));
}
/** D200 官方 Jump Boost：跳高 1.25 -> 1.83（I），v 正比根号 h -> 每级 +21%。 */
export function jumpBoostMultiplier(amp: number): number {
  return 1 + 0.21 * (Math.trunc(amp) + 1);
}
export function weaknessMeleePenalty(amp: number) { return 4 * (1 + Math.max(0, amp)); }
/** 第5波官方 Haste（急迫）：挖掘速度每级 +20%（Haste I ×1.2、II ×1.4；Java BLOCK_BREAK_SPEED
 *  属性修正 level×0.2）。对一切方块生效（不止工具有效方块），见 mining.miningSeconds hasteMul。 */
export function hasteMiningMultiplier(amp: number) { return 1 + 0.2 * (1 + Math.max(0, Math.trunc(amp))); }
/** 第10波官方 Mining Fatigue（/w/Mining_Fatigue）：挖掘速度乘数 0.3 / 0.09 / 0.0027 / 0.00081
 *  （I-III 为官方 Java 值，IV 为 wiki 表末档近似）；远古守卫者施加 III（amp 2）。 */
export function miningFatigueMultiplier(amp: number): number {
  return [0.3, 0.09, 0.0027, 0.00081][Math.max(0, Math.min(3, Math.trunc(amp)))] ?? 0.00081;
}

/* —— 第6波缺失状态效果数值（2026-11-21，官方 /w/Effect 子页实抓口径）—— */
/** 饱和 Saturation（瞬时）：每级 +1 饥饿点 +2 饱和度（官方 "Restores hunger and saturation"；
 *  上限钳制由 effects.addEffect 负责）。 */
export function saturationRestore(amp: number) {
  const lv = 1 + Math.max(0, Math.trunc(amp));
  return { hunger: lv, saturation: 2 * lv };
}
/** 生命提升 Health Boost：最大生命 +4/级（官方 Attribute，2 颗心/级）。 */
export function healthBoostBonus(amp: number) { return 4 * (1 + Math.max(0, Math.trunc(amp))); }
/** 幸运 Luck：影响战利品表；本项目唯一战利品表 = 钓鱼三档，每级 +1 幸运（= 海之眷顾同参）。 */
export function luckFishingBonus(amp: number) { return 1 + Math.max(0, Math.trunc(amp)); }
/** 盘丝 Weaving：蛛网移动速度惩罚降低 25%（官方 "Lessens the movement speed decrease from
 *  being in a cobweb by 25%"）。普通蛛网速度系数 0.05 → 惩罚 0.95 ×0.75 = 0.7125 → 系数 0.2875。 */
export const WEAVING_WEB_SPEED_FACTOR = 0.2875;
export function webSpeedFactor(weaving: boolean): number { return weaving ? WEAVING_WEB_SPEED_FACTOR : 0.05; }
/** 急迫与潮涌能量不叠加（官方 Conduit Power "does not stack"）：取两者较高的等效等级；
 *  hasteAmp = null 表示无急迫效果。返回 -1 表示两者皆无。 */
export function effectiveHasteAmp(hasteAmp: number | null, conduit: boolean): number {
  const h = hasteAmp === null ? -1 : Math.max(0, Math.trunc(hasteAmp));
  return Math.max(h, conduit ? 0 : -1);
}
