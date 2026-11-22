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

/* —— 第19波（R92）：试炼刷怪笼独立登记表 ——————————————————————————
 * 为什么单开一张表：TRIAL_SPAWNER / TRIAL_SPAWNER_ACTIVE(1007/1008) 不是 SPAWNER_IDS 成员
 * （spawnerMobOf 对它们无类型），且波次推进是「整波 3 只 + 冷却 60s」的状态机，与既有 6+1 型
 * 「每拍逐格尝试生成」语义不同。独立表让 registerSpawner/notifySpawnerBlock 路径零改动。
 * 表内只存坐标（wave/timer/cd/alive 运行时状态在 trial_chamber.ts）：方块 ID 即状态，
 * 读档后由 stampTrialSite / setBlock 重新登记，区块卸载无需注销（按坐标惰性读方块）。
 * 实体表除「登记制」守则：每拍只遍历本表，不扫 chunks。 */
export interface TrialSite {
  x: number;
  y: number;
  z: number;
}
const trialSites = new Map<string, TrialSite>();
let trialVersion = 0;
let trialMirror: TrialSite[] = [];
let trialMirrorVersion = -1;

/** 登记试炼刷怪笼坐标（幂等；不校验方块 ID——关/激活两态都属同一笼）。 */
export function registerTrialSpawner(x: number, y: number, z: number): void {
  const k = keyOf(x, y, z);
  const prev = trialSites.get(k);
  if (prev) return;
  trialSites.set(k, { x, y, z });
  trialVersion++;
}
/** 注销试炼刷怪笼（方块被破坏/替换时调用）。 */
export function unregisterTrialSpawner(x: number, y: number, z: number): void {
  if (trialSites.delete(keyOf(x, y, z))) trialVersion++;
}
/** 登记集合快照（缓存镜像；每拍遍历用，稳态零分配）。 */
export function trialSpawnerArray(): readonly TrialSite[] {
  if (trialMirrorVersion !== trialVersion) {
    trialMirror = Array.from(trialSites.values());
    trialMirrorVersion = trialVersion;
  }
  return trialMirror;
}
export function trialSpawnerCount(): number { return trialSites.size; }
/** 测试隔离：清空试炼笼登记表（与 resetSpawnerRegistry 独立）。 */
export function resetTrialRegistry(): void { trialSites.clear(); trialVersion++; trialMirrorVersion = -1; trialMirror = []; }