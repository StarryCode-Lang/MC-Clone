/* 我的世界 — 网页版
 * 气泡柱纯规则（气泡柱 / 岩浆块 —— 方块域与核心域共用）—— 零 DOM / 零运行时状态。
 *
 * 官方依据（minecraft.wiki/w/Bubble_Column，2026-11-22 实抓口径）：
 *   - 水下放置灵魂沙 → 向上气泡柱（把实体/玩家向上推，并补满氧气）；
 *   - 水下放置岩浆块 → 向下气泡柱（把实体/玩家向下拉）；
 *   - 气泡柱从源方块向上延伸，直到水面/非水方块；源方块本身是固体。
 * 本项目只做玩家侧物理（实体侧沿用既有游泳 AI，边界见 alignment）。
 */
import { MAGMA_BLOCK, SOUL_SAND, WATER } from '../blocktables';

export type BubbleDirection = 'up' | 'down' | null;

/** 向下扫描的最大格数（海洋最深处也远小于此值；有界 = 热路径 O(1) 上界）。 */
export const BUBBLE_SCAN_MAX = 64;
/** 玩家气泡柱状态重算间隔（秒）：与 0.25s 传感器节拍同档，避免每帧列扫描。 */
export const BUBBLE_CACHE_SECONDS = 0.25;
/** 向上/向下气泡柱的目标垂直速度（格/秒，体验校准；官方约 1.8 格/秒的上浮口径）。 */
export const BUBBLE_UP_SPEED = 3.5;
export const BUBBLE_DOWN_SPEED = -3.0;

/** 源方块 → 气泡方向（灵魂沙向上 / 岩浆块向下 / 其余 null）。 */
export function bubbleDirectionOf(block: number): BubbleDirection {
  if (block === SOUL_SAND) return 'up';
  if (block === MAGMA_BLOCK) return 'down';
  return null;
}

/** 从 (x,y,z) 向下穿过水体找气泡柱源方块；最多 maxDepth 格，命中即返回方向。 */
export function bubbleColumnAt(
  get: (x: number, y: number, z: number) => number,
  x: number, y: number, z: number, maxDepth = BUBBLE_SCAN_MAX,
): BubbleDirection {
  let yy = y;
  for (let i = 0; i < maxDepth; i++) {
    const t = get(x, yy, z);
    if (t === WATER) { yy--; continue; }
    return bubbleDirectionOf(t);
  }
  return null;
}
