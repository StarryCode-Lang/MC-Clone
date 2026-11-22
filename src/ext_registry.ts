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

/** 登记容量软上限（与 crops MAX_TRACKED 同风格）。达到后按 25% 扩容，而不是静默丢弃
 *  新登记；扩到硬上限后淘汰最旧条目（登记表是旁表派生索引，权威数据仍在 chunk.ext/编辑
 *  记录中）。消费者可读返回值/`extRegistryStats` 诊断扩容与淘汰。 */
export const EXT_REGISTRY_MAX = 32768;
/** 扩容硬上限：避免极端世界无限增长；到顶后淘汰最旧一格（FIFO，非 LRU）。
 *  策略口径：硬上限淘汰是既定取舍——被淘汰的仍加载格会暂时不参与渲染对账，直到区块
 *  重载或该格被再次编辑（届时重新登记）；world.ts 的调用方忽略返回值 `evicted` 属于
 *  该策略的一部分，不做强制重登记。为让极端世界可观测，首次淘汰打一次 console.warn。 */
export const EXT_REGISTRY_HARD_MAX = EXT_REGISTRY_MAX * 4;

/** 登记结果（可诊断）：ok 恒为 true（总有空间或已淘汰最旧）；size/capacity 供调用方观测，
 *  policy 标明本次触发的容量策略，evicted 是被淘汰的格键。 */
export interface ExtCellRegisterResult {
  ok: boolean;
  size: number;
  capacity: number;
  policy?: 'grow' | 'evict';
  evicted?: string;
}

/** 容量诊断计数（autotest / 长测可读；不参与渲染语义）。 */
export const extRegistryStats = {
  grows: 0,
  evictions: 0,
  peak: 0,
  capacity: EXT_REGISTRY_MAX,
};
let capacity = EXT_REGISTRY_MAX;
/** 首次硬上限淘汰的告警哨兵（每会话仅一次，避免极端世界刷屏）。 */
let evictWarned = false;

/** cellKey → 方块 ID（全部仍走旁表渲染/查询的 ext 方块；整格方块回归数据区后不登记）。 */
export const extCells = new Map<string, number>();

export const extCellKey = (x: number, y: number, z: number): string => x + ',' + y + ',' + z;

/** 登记表版本号：增删即递增（消费者据此懒重建轮转镜像，模式对齐 crops.ts 的 cropDirty/cropArr）。 */
export let extCellsVersion = 0;

/** 登记（幂等）。容量满时先扩容；到硬上限后淘汰最旧条目，返回可诊断结果。 */
export function extCellRegister(x: number, y: number, z: number, t: number): ExtCellRegisterResult {
  const k = extCellKey(x, y, z);
  let policy: 'grow' | 'evict' | undefined;
  let evicted: string | undefined;
  if (!extCells.has(k) && extCells.size >= capacity) {
    if (capacity < EXT_REGISTRY_HARD_MAX) {
      capacity = Math.min(EXT_REGISTRY_HARD_MAX, capacity + (capacity >> 2));
      extRegistryStats.grows++;
      extRegistryStats.capacity = capacity;
      policy = 'grow';
    } else {
      const oldest = extCells.keys().next().value;
      if (oldest !== undefined) {
        extCells.delete(oldest);
        mirrorDel(oldest);
        extRegistryStats.evictions++;
        policy = 'evict';
        evicted = oldest;
        if (!evictWarned) {
          evictWarned = true;
          console.warn('[ext_registry] 登记表达到硬上限 ' + EXT_REGISTRY_HARD_MAX + '，开始淘汰最旧条目（本次淘汰 ' + oldest
            + '）。被淘汰的仍加载格在区块重载/再次编辑前不参与渲染对账（消费者忽略 evicted 为既定策略）。');
        }
      }
    }
  }
  extCells.set(k, t);
  mirrorAdd(k, t);
  extCellsVersion++;
  const size = extCells.size;
  if (size > extRegistryStats.peak) extRegistryStats.peak = size;
  const out: ExtCellRegisterResult = { ok: true, size, capacity };
  if (policy) out.policy = policy;
  if (evicted !== undefined) out.evicted = evicted;
  return out;
}

/** 注销（按当前 ID 判空可省——Map.delete 幂等）。 */
export function extCellUnregister(x: number, y: number, z: number): void {
  const k = extCellKey(x, y, z);
  if (extCells.delete(k)) { extCellsVersion++; mirrorDel(k); }
}

/** 区块整体卸载时批量注销（按该区块旁表的格索引反解世界坐标）。 */
export function extCellUnregisterChunk(cx: number, cz: number, ext: Map<number, number> | null | undefined): void {
  if (!ext) return;
  let removed = false;
  for (const i of ext.keys()) {
    const y = (i / 256) | 0, rest = i - y * 256, lz = (rest / 16) | 0, lx = rest - lz * 16;
    const k = extCellKey(cx * 16 + lx, y, cz * 16 + lz);
    if (extCells.delete(k)) { removed = true; mirrorDel(k); }
  }
  if (removed) extCellsVersion++;
}

/** 登记表镜像（增量维护：register/unregister 同步增删，O(1)；周期对账按预算轮转遍历此数组）。
 *  此前版本化懒重建用 Array.from 全量复制，131072 条时单次 31.5ms，远超 4ms/2ms 帧预算。 */
const mirrorArr: Array<[string, number]> = [];
const mirrorIdx = new Map<string, number>();
function mirrorAdd(k: string, t: number): void {
  const i = mirrorIdx.get(k);
  if (i === undefined) { mirrorIdx.set(k, mirrorArr.length); mirrorArr.push([k, t]); }
  else mirrorArr[i] = [k, t];
}
function mirrorDel(k: string): void {
  const i = mirrorIdx.get(k);
  if (i === undefined) return;
  const last = mirrorArr.length - 1;
  const tail = mirrorArr[last]!;
  mirrorArr[i] = tail;
  mirrorIdx.set(tail[0], i);
  mirrorArr.pop();
  mirrorIdx.delete(k);
}
export function extCellsArray(): Array<[string, number]> { return mirrorArr; }

/** 诊断端点（长测/F3 可直接读，不必 import）。 */
(globalThis as Record<string, unknown>).__mcExtRegistryStats = extRegistryStats;
