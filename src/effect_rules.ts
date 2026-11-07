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
