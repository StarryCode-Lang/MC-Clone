/* 我的世界 — 网页版
 * 营火烹饪纯规则 —— 零 DOM / 零运行时状态，node 契约可直接加载。
 *
 * 官方依据（minecraft.wiki/w/Campfire，2026-11-22 实抓口径）：
 *   - 4 个烹饪槽；每件 30 秒；只接受可熔炼食物（生肉/鱼/马铃薯）；
 *   - 成品在槽位上方弹出（本项目直接 spawnDrop 到营火中心）；
 *   - 营火被破坏时槽内物品以生食形态掉落。
 * 熔炉配方表在 furnace.ts（UI 模块），这里只维护营火官方食物子集，避免把 DOM 链拉进规则层。
 */
import {
  IT_BEEF_RAW, IT_CHICKEN_RAW, IT_COD, IT_MUTTON_RAW, IT_PORK_RAW, IT_POTATO, IT_RABBIT_RAW, IT_SALMON,
  IT_STEAK, IT_CHICKEN_COOKED, IT_COD_COOKED, IT_MUTTON_COOKED, IT_PORKCHOP, IT_BAKED_POTATO,
  IT_RABBIT_COOKED, IT_SALMON_COOKED, IT_KELP, IT_DRIED_KELP,
} from './blocks';

/** 营火槽位数（官方 4）。 */
export const CAMPFIRE_SLOTS = 4;
/** 单件烹饪时长（秒，官方 30s）。 */
export const CAMPFIRE_COOK_SECONDS = 30;

/** 生食 → 熟食（营火官方可烹饪食物子集；数值保持与熔炉食物链一致）。 */
const CAMPFIRE_COOKS: ReadonlyMap<number, number> = new Map<number, number>([
  [IT_BEEF_RAW, IT_STEAK],
  [IT_CHICKEN_RAW, IT_CHICKEN_COOKED],
  [IT_COD, IT_COD_COOKED],
  [IT_MUTTON_RAW, IT_MUTTON_COOKED],
  [IT_PORK_RAW, IT_PORKCHOP],
  [IT_POTATO, IT_BAKED_POTATO],
  [IT_RABBIT_RAW, IT_RABBIT_COOKED],
  [IT_SALMON, IT_SALMON_COOKED],
  [IT_KELP, IT_DRIED_KELP],
]);

/** 该物品在营火上的成品（不可烹饪返回 undefined）。 */
export function campfireCookedOf(type: number): number | undefined {
  return CAMPFIRE_COOKS.get(type);
}

/** 是否可放上营火烹饪。 */
export function canCookOnCampfire(type: number): boolean {
  return CAMPFIRE_COOKS.has(type);
}
