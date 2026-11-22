/* ext 方块实体增量登记表（第0波架构重构：消灭「周期遍历 chunks.values() × 全部 ext 条目」的对账）
 *
 * 为什么：redstone_ext.syncSweep（0.25s）/ rails.updateRails（0.5s）/ crops.sweepExtCrops（3s）/
 * entities.nearestHive（每只蜂）此前每拍全量扫描所有区块的 ext 旁表——区块数 × 旁表条目，
 * Wiki 级内容（大量 ext 方块出现在结构/生物群系里）下是首要 sim 段开销。
 *
 * 模式：setBlock / applyChunkEdits / stampWorldgenExt 写旁表时登记，ext 被覆盖/移除时注销，
 * 区块整体卸载（mesher.updateChunks UNLOAD）时批量注销；周期对账只遍历登记集合并设预算上限
 * （模式对齐 crops.ts CROP_TICK_BUDGET / redstone.ts MAX_UPDATES_PER_FRAME）。
 * 登记幂等（Map.set 重复写无副作用）；零依赖（worker 安全，不 import world/render）。
 */

/** 登记容量上限（与 crops MAX_TRACKED 同风格；超出后新登记丢弃——只影响新放置件的
 *  渲染对账与查询，不丢世界数据，chunkEdits/旁表仍是权威）。 */
export const EXT_REGISTRY_MAX = 32768;

/** cellKey → 方块 ID（全部仍走旁表渲染/查询的 ext 方块；整格方块回归数据区后不登记）。 */
export const extCells = new Map<string, number>();

export const extCellKey = (x: number, y: number, z: number): string => x + ',' + y + ',' + z;

/** 登记表版本号：增删即递增（消费者据此懒重建轮转镜像，模式对齐 crops.ts 的 cropDirty/cropArr）。 */
export let extCellsVersion = 0;

/** 登记（幂等）。已满时保持原集合不变并返回 false（调用方无需处理）。 */
export function extCellRegister(x: number, y: number, z: number, t: number): boolean {
  if (extCells.size >= EXT_REGISTRY_MAX && !extCells.has(extCellKey(x, y, z))) return false;
  extCells.set(extCellKey(x, y, z), t);
  extCellsVersion++;
  return true;
}

/** 注销（按当前 ID 判空可省——Map.delete 幂等）。 */
export function extCellUnregister(x: number, y: number, z: number): void {
  if (extCells.delete(extCellKey(x, y, z))) extCellsVersion++;
}

/** 区块整体卸载时批量注销（按该区块旁表的格索引反解世界坐标）。 */
export function extCellUnregisterChunk(cx: number, cz: number, ext: Map<number, number> | null | undefined): void {
  if (!ext) return;
  for (const i of ext.keys()) {
    const y = (i / 256) | 0, rest = i - y * 256, lz = (rest / 16) | 0, lx = rest - lz * 16;
    extCells.delete(extCellKey(cx * 16 + lx, y, cz * 16 + lz));
  }
  extCellsVersion++;
}

/** 登记表镜像（版本化懒重建；周期对账按预算轮转遍历此数组，模式对齐 crops.ts cropArr/cropCursor）。 */
let mirrorArr: Array<[string, number]> = [];
let mirrorVersion = -1;
export function extCellsArray(): Array<[string, number]> {
  if (mirrorVersion !== extCellsVersion) {
    mirrorArr = Array.from(extCells.entries());
    mirrorVersion = extCellsVersion;
  }
  return mirrorArr;
}

/** 诊断/测试：登记数。 */
export function extCellCount(): number { return extCells.size; }

/** 测试隔离：清空登记表（不影响世界数据；与 resetRedstoneExtRuntime 等同约定）。 */
export function extRegistryReset(): void { extCells.clear(); extCellsVersion++; }
