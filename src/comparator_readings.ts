/* 我的世界 — 网页版
 * 比较器容器读数（纯函数层，零 world/THREE 依赖，node 可直跑）。
 * 第13波扩展：漏斗（5 格）/ 唱片机（播放中 1）/ 展示框（旋转档 1-8）。
 *
 * 官方依据（minecraft.wiki，2026-11-21 抓取）：
 *   /w/Redstone_Comparator —— 容器信号 = floor(1 + 占用率 × 14)，空容器 0；
 *     /w/Hopper —— 5 格；/w/Jukebox —— 播放唱片时输出 1，空/停止 0；
 *     /w/Item_Frame —— 有物品时输出旋转档 + 1（0..7 → 1..8），空框 0。
 * 既有实现（箱子/熔炉/酿造台/堆肥桶）继续在 redstone.ts containerFillAt 内联；
 * 本模块只承载第13波新增的三类可读容器，公式与既有口径一致。 */

export interface SignalSlot { type: number; count: number }

/** 通用容器信号：sum = 每槽 count/maxStack 之和，slots = 总槽数。空容器 0。 */
export function fillSignal(sum: number, slots: number): number {
  if (!(sum > 0) || slots <= 0) return 0;
  return Math.max(0, Math.min(15, Math.floor(1 + (sum / slots) * 14)));
}

/** 槽位数组 → 容器信号（maxStack 由调用方注入 blocks.maxStackFor，纯函数保持零依赖）。 */
export function slotsSignal(
  slots: ReadonlyArray<SignalSlot | null>,
  maxStack: (type: number) => number,
): number {
  let sum = 0;
  for (const s of slots) {
    if (!s) continue;
    const cap = Math.max(1, maxStack(s.type));
    sum += s.count / cap;
  }
  return fillSignal(sum, slots.length);
}

/** 展示框信号：空框 0；有物品 = 旋转档 0..7 + 1（官方 8 档）。 */
export function frameSignal(item: number, rotation: number): number {
  if (!item) return 0;
  const rot = ((rotation | 0) % 8 + 8) % 8;
  return 1 + rot;
}

/** 唱片机播放中信号（官方 Jukebox：播放时 1，否则 0）。 */
export const JUKEBOX_PLAYING_SIGNAL = 1;