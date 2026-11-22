/* 我的世界 — 网页版
 * 疲劳值（exhaustion）规则层 —— 纯常量 / 纯函数，零 DOM / 零运行时状态。
 *
 * 官方依据（minecraft.wiki/w/Hunger#Exhaustion，2026-11-22 实抓口径）：
 *   - 每 4.0 点 exhaustion 折算 1 点饥饿值（先扣饱和度，再扣饥饿值）。
 *   - 疾跑 0.1 / 格、行走 0.01 / 格、游泳 0.01 / 格；
 *   - 跳跃 0.05 / 次、疾跑跳 0.2 / 次；
 *   - 攻击 0.1 / 次、受伤 0.1 / 次、挖掉方块 0.005 / 个；
 *   - 自然回复 6.0 / 点生命；饥饿效果 0.005 / tick × 等级。
 *
 * 与 brew_rules / redstone_rules / mobrules 同层：player / effects / interaction 只做调用，
 * 数值与折算在这里，node 契约测试可直接加载。
 */
/** 每 4.0 点 exhaustion 折算 1 点饥饿值。 */
export const EXHAUSTION_PER_FOOD = 4;
/** 移动消耗（每格）。 */
export const SPRINT_EXHAUSTION_PER_METER = 0.1;
export const WALK_EXHAUSTION_PER_METER = 0.01;
export const SWIM_EXHAUSTION_PER_METER = 0.01;
/** 跳跃消耗（普通 / 疾跑跳）。 */
export const JUMP_EXHAUSTION = 0.05;
export const SPRINT_JUMP_EXHAUSTION = 0.2;
/** 单次攻击 / 单次受伤。 */
export const ATTACK_EXHAUSTION = 0.1;
export const DAMAGE_EXHAUSTION = 0.1;
/** 每回复 1 点生命。 */
export const REGEN_EXHAUSTION_PER_HP = 6;
/** 每挖掉一个方块。 */
export const MINE_EXHAUSTION = 0.005;
/** 饥饿效果每 tick 每级（20 tick/s）。 */
export const HUNGER_EFFECT_EXHAUSTION_PER_TICK = 0.005;

export interface ExhaustionSplit {
  /** 本次折算出的饥饿点数（整数）。 */
  food: number;
  /** 折算后剩余的 exhaustion（< 4）。 */
  remainder: number;
}

/** exhaustion → 饥饿点数（纯函数；玩家侧再把饥饿点数经 drainFood 先扣饱和度）。 */
export function exhaustionToFood(exhaustion: number): ExhaustionSplit {
  const total = Math.max(0, Number.isFinite(exhaustion) ? exhaustion : 0);
  const food = Math.floor(total / EXHAUSTION_PER_FOOD);
  return { food, remainder: total - food * EXHAUSTION_PER_FOOD };
}

/** 位移 → exhaustion 增量（sprinting 优先于水中：疾跑游泳按疾跑口径，与官方移动状态一致）。 */
export function movementExhaustion(meters: number, sprinting: boolean, inWater: boolean): number {
  const m = Math.max(0, Number.isFinite(meters) ? meters : 0);
  if (m === 0) return 0;
  if (sprinting) return SPRINT_EXHAUSTION_PER_METER * m;
  if (inWater) return SWIM_EXHAUSTION_PER_METER * m;
  return WALK_EXHAUSTION_PER_METER * m;
}

/** 跳跃 → exhaustion（疾跑跳 0.2 / 普通跳 0.05）。 */
export function jumpExhaustion(sprinting: boolean): number {
  return sprinting ? SPRINT_JUMP_EXHAUSTION : JUMP_EXHAUSTION;
}
