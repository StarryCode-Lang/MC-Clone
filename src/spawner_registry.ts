/* 我的世界 — 网页版 · 第10波
 * 刷怪笼登记表（零运行时依赖；world/extworldgen/mesher 与实体层共用）。
 *
 * 设计（对齐第0波架构守则「登记制」）：
 *  - 世界生成/编辑时登记，破坏/区块卸载时注销；每拍只遍历登记集合，不扫 chunks.values()。
 *  - 刷怪笼类型编码在方块 ID（blocktables.SPAWNER_IDS）；本表只缓存坐标与类型，
 *    读档后由 stampWorldgenExt（自然生成）与 applyChunkEdits（玩家编辑）重放重建。
 *  - 每格冷却（cd）在运行时推进；登记表本身不落档（方块 ID 即状态）。
 */
import { isSpawnerBlock, spawnerMobOf } from './blocktables';

export interface SpawnerCell {
  x: number;
  y: number;
  z: number;
  type: string;
  /** 距下次尝试生成的秒数（运行时，不落档）。 */
  cd: number;
}
const cells = new Map<string, SpawnerCell>();
let version = 0;
let mirror: SpawnerCell[] = [];
let mirrorVersion = -1;
const keyOf = (x: number, y: number, z: number): string => x + ',' + y + ',' + z;

/** 登记刷怪笼（幂等；类型由方块 ID 推导，未知 ID 拒绝）。 */
export function registerSpawner(x: number, y: number, z: number, t: number): boolean {
  const type = spawnerMobOf(t);
  if (!type) return false;
  const k = keyOf(x, y, z);
  const prev = cells.get(k);
  if (prev && prev.type === type) return true;
  cells.set(k, { x, y, z, type, cd: prev?.cd ?? 0 });
  version++;
  return true;
}
/** 注销刷怪笼（坐标精确匹配）。 */
export function unregisterSpawner(x: number, y: number, z: number): void {
  if (cells.delete(keyOf(x, y, z))) version++;
}
/** setBlock 的差量入口：旧格是刷怪笼、新格不是 → 注销；新格是 → 登记。 */
export function notifySpawnerBlock(x: number, y: number, z: number, oldT: number, newT: number): void {
  const wasSpawner = isSpawnerBlock(oldT);
  const isSpawner = isSpawnerBlock(newT);
  if (wasSpawner && !isSpawner) unregisterSpawner(x, y, z);
  else if (isSpawner) registerSpawner(x, y, z, newT);
}
/** applyChunkEdits 直接写数据区的入口（无旧值参数：按新值登记/注销）。 */
export function notifySpawnerEdit(x: number, y: number, z: number, newT: number): void {
  if (isSpawnerBlock(newT)) registerSpawner(x, y, z, newT);
  else unregisterSpawner(x, y, z);
}
/** 区块卸载：移除该区块内全部登记（每格坐标整数；bounded 于登记表规模）。 */
export function unregisterChunkSpawners(cx: number, cz: number): void {
  const x0 = cx * 16, z0 = cz * 16;
  for (const [k, c] of cells) {
    if (c.x >= x0 && c.x < x0 + 16 && c.z >= z0 && c.z < z0 + 16) { cells.delete(k); version++; }
  }
}
/** 登记集合快照（缓存镜像；每拍遍历用，稳态零分配）。 */
export function spawnerCellsArray(): readonly SpawnerCell[] {
  if (mirrorVersion !== version) {
    mirror = Array.from(cells.values());
    mirrorVersion = version;
  }
  return mirror;
}
export function spawnerCellCount(): number { return cells.size; }
export function spawnerTypeAt(x: number, y: number, z: number): string | undefined {
  return cells.get(keyOf(x, y, z))?.type;
}
/** 测试隔离：清空登记表。 */
export function resetSpawnerRegistry(): void { cells.clear(); version++; mirrorVersion = -1; mirror = []; }