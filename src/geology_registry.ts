/* 第15波（交互方块与生长系）：地质生长登记表（零依赖，worker/契约安全）
 *
 * 为什么单独建表：紫水晶母岩与滴水石锥的生长必须走「登记制」——禁止新增遍历
 * chunks.values() 的周期对账（性能守则第 2 条）。登记点：
 *   - world.setBlock / applyChunkEdits：放置与读档回放；
 *   - extworldgen.stampGeode：晶洞母岩确定性盖章（import 本模块，不反向依赖 world）；
 *   - mesher UNLOAD：区块卸载批量注销（按区块分桶，O(本区块)）。
 * 周期 tick 只遍历本登记集合，按预算轮转（geology_growth.ts）。
 */

import { isBuddingAmethyst, isPointedDripstone } from './blocks';

/** world.setBlock / applyChunkEdits 钩子：按新旧类型维护登记集合。
 *  放在本模块（而非 geology_growth）避免 world ↔ growth 循环导入。 */
export function notifyGeology(x: number, y: number, z: number, oldT: number, newT: number): void {
  if (isBuddingAmethyst(oldT) && !isBuddingAmethyst(newT)) unregisterBuddingAmethyst(x, y, z);
  if (!isBuddingAmethyst(oldT) && isBuddingAmethyst(newT)) registerBuddingAmethyst(x, y, z);
  if (isPointedDripstone(oldT) && !isPointedDripstone(newT)) unregisterPointedDripstone(x, y, z);
  if (!isPointedDripstone(oldT) && isPointedDripstone(newT)) registerPointedDripstone(x, y, z);
}

/** 坐标打包（与 crops/fluid 同规约：x/z ±32767，y ≤ 511）。 */
export const geologyPack = (x: number, y: number, z: number): number =>
  (x & 0xFFFF) + (z & 0xFFFF) * 65536 + y * 4294967296;
export const geologyUnpack = (k: number): [number, number, number] => {
  const y = Math.floor(k / 4294967296);
  const rem = k - y * 4294967296;
  const zr = Math.floor(rem / 65536);
  const xr = rem - zr * 65536;
  return [xr >= 32768 ? xr - 65536 : xr, y, zr >= 32768 ? zr - 65536 : zr];
};

/** 登记上限（超出后新件不参与生长；世界数据不受影响）。 */
export const GEOLOGY_MAX_TRACKED = 8192;

const budding = new Set<number>();
const dripstone = new Set<number>();
/** 区块桶：ckey → 坐标集合（卸载时 O(本区块) 注销）。 */
const chunkBuckets = new Map<number, Set<number>>();
const chunkKey = (cx: number, cz: number): number => ((cx & 0xffff) << 16) | (cz & 0xffff);

export let geologyVersion = 0;
let buddingArr: number[] = [];
let dripstoneArr: number[] = [];
let mirrorVersion = -1;

function bucketOf(x: number, z: number): Set<number> {
  const k = chunkKey(x >> 4, z >> 4);
  let s = chunkBuckets.get(k);
  if (!s) { s = new Set<number>(); chunkBuckets.set(k, s); }
  return s;
}
function addTo(set: Set<number>, x: number, y: number, z: number): void {
  if (set.size >= GEOLOGY_MAX_TRACKED) return;
  const p = geologyPack(x, y, z);
  if (set.has(p)) return;
  set.add(p);
  bucketOf(x, z).add(p);
  geologyVersion++;
}
function removeFrom(set: Set<number>, x: number, y: number, z: number): void {
  const p = geologyPack(x, y, z);
  if (set.delete(p)) {
    const s = chunkBuckets.get(chunkKey(x >> 4, z >> 4));
    s?.delete(p);
    geologyVersion++;
  }
}

/** 登记母岩（幂等）。 */
export function registerBuddingAmethyst(x: number, y: number, z: number): void {
  addTo(budding, x, y, z);
}
export function unregisterBuddingAmethyst(x: number, y: number, z: number): void {
  removeFrom(budding, x, y, z);
}
/** 登记滴水石锥（幂等）。 */
export function registerPointedDripstone(x: number, y: number, z: number): void {
  addTo(dripstone, x, y, z);
}
export function unregisterPointedDripstone(x: number, y: number, z: number): void {
  removeFrom(dripstone, x, y, z);
}

/** 区块卸载：批量注销该区块内全部生长件。 */
export function geologyUnregisterChunk(cx: number, cz: number): void {
  const k = chunkKey(cx, cz);
  const s = chunkBuckets.get(k);
  if (!s) return;
  for (const p of s) { budding.delete(p); dripstone.delete(p); }
  chunkBuckets.delete(k);
  geologyVersion++;
}

/** 轮转镜像（版本化懒重建）。 */
export function buddingArray(): readonly number[] {
  if (mirrorVersion !== geologyVersion) {
    buddingArr = Array.from(budding);
    dripstoneArr = Array.from(dripstone);
    mirrorVersion = geologyVersion;
  }
  return buddingArr;
}
export function dripstoneArray(): readonly number[] {
  if (mirrorVersion !== geologyVersion) {
    buddingArr = Array.from(budding);
    dripstoneArr = Array.from(dripstone);
    mirrorVersion = geologyVersion;
  }
  return dripstoneArr;
}

/** 测试钩子：登记数。 */
export function geologyTrackedCount(): { budding: number; dripstone: number } {
  return { budding: budding.size, dripstone: dripstone.size };
}
/** 测试隔离：清空登记（不影响世界数据）。 */
export function geologyRegistryReset(): void {
  budding.clear(); dripstone.clear(); chunkBuckets.clear(); geologyVersion++;
}