/* 我的世界 — 网页版
 * 第14波：讲台（Lectern）。
 *
 * 官方（minecraft.wiki /w/Lectern，2026-11-21 抓取）：
 *   - 讲台可放书/成书，右键取回；比较器输出 = 当前页号（1-15，超过 15 页按 15）；
 *     无书输出 0。
 *   - 书页翻动由界面完成（本项目无书本阅读 UI → 潜行右键翻页，页号 0-14 循环）。
 * 本项目口径（简化，见 alignment 第14波行）：
 *   - 页号走运行时侧表（不落档——同楼梯朝向/蜂巢蜜位边界；有书/无书在方块 ID 内持久化）；
 *   - 书物品用既有 IT_BOOK（成书/书与笔未单列——项目无书本编辑链）；
 *   - 朝向编码在 ID（4 朝向 × 2 书态），几何为底座 + 台面 [+ 书页盒]。
 */
import { getBlock, setBlock } from './world';
import { registerBlockDestroyHook } from './block_destroy_hooks';
import { isLectern, lecternFacingOf, lecternHasBook, lecternId } from './blocks';

/** 讲台页号（横向 0-14；比较器输出 page+1）。 */
const pages = new Map<string, number>();
const keyOf = (x: number, y: number, z: number): string => x + ',' + y + ',' + z;

/** 放置/放入书：登记页号 0（首次页）。 */
export function registerLecternPage(x: number, y: number, z: number): void {
  pages.set(keyOf(x, y, z), 0);
}
/** 当前页号（0-14；非讲台/无书返回 -1）。 */
export function lecternPageOf(x: number, y: number, z: number): number {
  const t = getBlock(x, y, z);
  if (!isLectern(t) || !lecternHasBook(t)) return -1;
  return Math.min(14, Math.max(0, pages.get(keyOf(x, y, z)) ?? 0));
}
/** 比较器读数：无书 0、有书 = 页号 1-15（官方 Lectern output = page，capped 15）。 */
export function lecternSignalAt(x: number, y: number, z: number): number {
  const t = getBlock(x, y, z);
  if (!isLectern(t)) return -1;
  if (!lecternHasBook(t)) return 0;
  const page = lecternPageOf(x, y, z);
  return Math.min(15, Math.max(1, page + 1));
}
/** 翻页（潜行右键）：0-14 循环；返回新页号。 */
export function lecternNextPage(x: number, y: number, z: number): number {
  const t = getBlock(x, y, z);
  if (!isLectern(t) || !lecternHasBook(t)) return -1;
  const next = ((lecternPageOf(x, y, z) + 1) % 15 + 15) % 15;
  pages.set(keyOf(x, y, z), next);
  return next;
}
/** 放书：设置有书 ID 并登记页 0（调用方负责物品消耗）。 */
export function lecternPutBook(x: number, y: number, z: number): boolean {
  const t = getBlock(x, y, z);
  if (!isLectern(t) || lecternHasBook(t)) return false;
  setBlock(x, y, z, lecternId(lecternFacingOf(t), true));
  registerLecternPage(x, y, z);
  return true;
}
/** 取书：清书态并清除页号（调用方负责发放 IT_BOOK）。 */
export function lecternTakeBook(x: number, y: number, z: number): boolean {
  const t = getBlock(x, y, z);
  if (!isLectern(t) || !lecternHasBook(t)) return false;
  setBlock(x, y, z, lecternId(lecternFacingOf(t), false));
  pages.delete(keyOf(x, y, z));
  return true;
}
/** 破坏讲台时清理侧表。 */
export function lecternRemoved(x: number, y: number, z: number): void {
  pages.delete(keyOf(x, y, z));
}
/** 测试隔离。 */
/* 方块销毁钩子（D2.3）：爆炸路径绕过 breakBlock → 讲台页号侧表只增不减。 */
registerBlockDestroyHook((x, y, z, id) => {
  if (!isLectern(id)) return;
  lecternRemoved(x, y, z);
});
/** 测试隔离。 */
export function resetLecternRuntime(): void {
  pages.clear();
}