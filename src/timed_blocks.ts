/* 计时方块侧表补登记 —— 零依赖共享模块（无 imports，可被任意模块安全引用）。
 *
 * 背景（缺陷 2.6）：火焰 / 霜冰 / 垂滴叶的**计时状态**只存在内存侧表里，
 * 而方块本身是通过 chunkEdits 落盘的。于是区块被卸载再重建（或读档）之后：
 *   - 火焰方块还在世界里，但 TTL 侧表没了 → 永远不熄灭（永久火焰）；
 *   - 霜冰方块还在，但融化计时没了 → 永远不融（永久霜冰）；
 *   - 垂滴叶的倾斜档位编码在方块 ID 里（随 chunkEdits 落档），但复位计时没了
 *     → 完全倾斜的叶片永远不复位。
 *
 * 修法：区块编辑回放（world.applyChunkEdits）时把编辑记录交给各模块，
 * 由各模块按自己的方块类型补登记计时项 —— 计时从「读档/往返后永久化」
 * 回到「重建后按默认时长继续」。剩余 TTL 不跨档保留是已知近似
 * （火焰重置为完整 FIRE_TTL，霜冰重置为 age 0）。
 *
 * 之所以做成共享注册表而不是让 world.ts 直接 import 各模块：
 * world.ts ← fire_registry/frosted_ice/dripleaf 已经是反向依赖，
 * 直接 import 会形成模块环；注册表零依赖，谁都能安全引用。
 */

/** 补登记回调：区块坐标 + 该区块的编辑表（格索引 → 方块 ID）。 */
export type TimedBlockRehydrator = (cx: number, cz: number, edits: Map<number, number>) => void;

const rehydrators: TimedBlockRehydrator[] = [];

/** 注册一个补登记回调（模块加载时调用一次）。 */
export function registerTimedBlockRehydrator(fn: TimedBlockRehydrator): void {
  if (!rehydrators.includes(fn)) rehydrators.push(fn);
}

/** 对某区块的编辑表跑一遍所有补登记回调。 */
export function rehydrateTimedBlocks(cx: number, cz: number, edits: Map<number, number>): void {
  for (const fn of rehydrators) fn(cx, cz, edits);
}

/** 编辑表格索引 → 世界坐标（与 world.applyChunkEdits 的解码同口径）。 */
export function decodeEditCell(cx: number, cz: number, i: number): [number, number, number] {
  const ey = (i / 256) | 0;
  const erest = i - ey * 256;
  const elz = (erest / 16) | 0;
  const elx = erest - elz * 16;
  return [cx * 16 + elx, ey, cz * 16 + elz];
}
