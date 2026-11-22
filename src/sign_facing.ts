/* 第15波：站立式告示牌朝向（零依赖侧表）
 * 站牌只有 1 个方块 ID（号段经济），朝向由 signs.ts 在放置/读档时写入本表；
 * redstone_ext 的几何构建只读本表。零依赖 → 不与 world/signs 形成环。
 * 朝向 0=+z 1=+x 2=-z 3=-x（与床/讲台朝向序一致）。
 */
const KEY = (x: number, y: number, z: number): string => x + ',' + y + ',' + z;
const facing = new Map<string, number>();

export function setStandingSignFacing(x: number, y: number, z: number, f: number): void {
  facing.set(KEY(x, y, z), ((f | 0) % 4 + 4) % 4);
}
export function standingSignFacingOf(x: number, y: number, z: number): number {
  return facing.get(KEY(x, y, z)) ?? 0;
}
export function clearStandingSignFacing(x: number, y: number, z: number): void {
  facing.delete(KEY(x, y, z));
}
/** 测试隔离。 */
export function resetStandingSignFacing(): void { facing.clear(); }
/** 测试/契约：已登记朝向数量。 */
export function standingSignFacingCount(): number { return facing.size; }