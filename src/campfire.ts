/* 我的世界 — 网页版
 * 第17波：营火运行时（4 格烹饪槽 / 点燃状态 / 破坏掉落 / 存档）
 *
 * 性能守则：登记制，零 chunks.values() 周期对账。
 *   - 玩家放置/点燃时 registerCampfire（O(1)）；
 *   - updateCampfires 每 0.5s 拍只遍历登记表，预算 CAMPFIRE_TICK_BUDGET；
 *   - 方块被爆炸/活塞/命令移除时，下一拍检测 isCampfire 后注销并掉落槽内物品。
 * 存档走 savedata 的全局钩子（同 furnace/sign 模式），字段可选、旧档缺省为空。
 */
import { CAMPFIRE, CAMPFIRE_UNLIT, isCampfire, isLitCampfire } from './blocks';
import { chunks, ckey, getBlock, setBlock } from './world';
import { registerBlockDestroyHook } from './block_destroy_hooks';
import { spawnDrop } from './fx';
import { markSaveDirty } from './savedata';
import { CAMPFIRE_COOK_SECONDS, CAMPFIRE_SLOTS, campfireCookedOf } from './rules/campfire_rules';

export const CAMPFIRE_MAX = 128;
export const CAMPFIRE_TICK_BUDGET = 32;

interface CampfireSlot { type: number; t: number }
interface CampfireEntry { x: number; y: number; z: number; slots: Array<CampfireSlot | null> }
const fires = new Map<string, CampfireEntry>();
const keyOf = (x: number, y: number, z: number): string => x + ',' + y + ',' + z;
let acc = 0;
/** 预算轮转游标：固定扫表头会让 >32 条的营火永远不推进烹饪。 */
let tickCursor = 0;

function ensureEntry(x: number, y: number, z: number): CampfireEntry | null {
  const k = keyOf(x, y, z);
  let e = fires.get(k);
  if (e) return e;
  // D-2.12：登记表额度满时，优先回收「无内容物」的条目（多为已卸载的旧空营火），
  // 保证玩家仍能新建/继续使用营火；有食物的条目不回收（数据不可丢）。
  if (fires.size >= CAMPFIRE_MAX && !evictEmptyEntry()) return null;
  e = { x, y, z, slots: new Array(CAMPFIRE_SLOTS).fill(null) };
  fires.set(k, e);
  return e;
}

/** 回收一条没有食物的营火条目（额度满时的腾位手段）。成功返回 true。 */
function evictEmptyEntry(): boolean {
  for (const [k, e] of fires) {
    if (e.slots.some(Boolean)) continue; // 有食物 → 不动
    fires.delete(k);
    return true;
  }
  return false;
}

/** 登记营火（放置/点燃时调用；重复登记幂等）。 */
export function registerCampfire(x: number, y: number, z: number): void {
  if (!isCampfire(getBlock(x, y, z))) return;
  ensureEntry(x, y, z);
}

/** 注销营火（破坏时调用；不在这里掉落，掉落在 breakBlock 的 dropCampfireContents）。 */
export function unregisterCampfire(x: number, y: number, z: number): void {
  fires.delete(keyOf(x, y, z));
}

/** 区块数据释放/卸载时批量注销（mesher.updateChunks 调用）。
 *  D-2.12：卸载不是破坏。原实现无条件删条目 → 槽内食物随条目一起从内存和存档同时消失
 *  （读档后营火空空，食物凭空蒸发）。改为：
 *   · 槽内仍有食物的条目一律保留——存档序列化（serializeCampfires）走同一张表，food 随之落档；
 *     区块未加载期间 updateCampfires 按 chunk.data 判定跳过，烹饪自动暂停，重新加载后接着煮。
 *   · 只有「空营火」条目在此注销，避免空条目长期占用 CAMPFIRE_MAX（空营火无数据可丢）。 */
export function campfireUnregisterChunk(cx: number, cz: number): void {
  for (const [k, e] of fires) {
    if ((e.x >> 4) !== cx || (e.z >> 4) !== cz) continue;
    if (e.slots.some(Boolean)) continue; // 有食物 → 保留（随存档落盘，重载后接着煮）
    fires.delete(k);
  }
}

/** 放入一件食物（仅点燃营火；4 槽满/不可烹饪返回 false）。 */
export function campfireAddFood(x: number, y: number, z: number, type: number): boolean {
  if (campfireCookedOf(type) === undefined) return false;
  if (!isLitCampfire(getBlock(x, y, z))) return false;
  const e = ensureEntry(x, y, z);
  if (!e) return false;
  const i = e.slots.findIndex(s => s === null);
  if (i < 0) return false;
  e.slots[i] = { type, t: 0 };
  markSaveDirty();
  return true;
}

/** 水桶/水瓶熄火：点燃 → 熄灭（槽内烹饪暂停，物品保留）。返回是否发生变化。 */
export function campfireExtinguish(x: number, y: number, z: number): boolean {
  if (!isLitCampfire(getBlock(x, y, z))) return false;
  setBlock(x, y, z, CAMPFIRE_UNLIT);
  markSaveDirty();
  return true;
}

/** 打火石重新点燃（熄灭态 → 点燃态）。 */
export function campfireLight(x: number, y: number, z: number): boolean {
  if (getBlock(x, y, z) !== CAMPFIRE_UNLIT) return false;
  setBlock(x, y, z, CAMPFIRE);
  registerCampfire(x, y, z);
  markSaveDirty();
  return true;
}

/** 破坏营火：槽内物品以生食形态散落，然后注销。 */
export function dropCampfireContents(x: number, y: number, z: number): void {
  const k = keyOf(x, y, z);
  const e = fires.get(k);
  if (!e) return;
  for (const s of e.slots) if (s) spawnDrop(x + 0.5, y + 0.8, z + 0.5, s.type, 0, 0, 0.4);
  unregisterCampfire(x, y, z);
  markSaveDirty();
}

/** 0.5s 拍：烹饪推进 + 失效方块注销。dt 由 main 每帧注入（暂停时不调用）。 */
export function updateCampfires(dt: number): void {
  acc += dt;
  if (acc < 0.5) return;
  const step = acc;
  acc = 0;
  // 快照 + 游标轮转：每拍最多 CAMPFIRE_TICK_BUDGET 条，避免表尾营火长期得不到烹饪推进。
  const list = Array.from(fires.entries());
  const n = list.length;
  const scanned = Math.min(n, CAMPFIRE_TICK_BUDGET);
  for (let i = 0; i < scanned; i++) {
    const [k, e] = list[(tickCursor + i) % n]!;
    if (fires.get(k) !== e) continue; // 本拍已注销
    // 区块未加载/数据已释放：暂停烹饪（官方营火只在加载区块运行时推进），
    // 且避免 getBlock 触发的同步重生成（流送热路径守则）。
    const chunk = chunks.get(ckey(e.x >> 4, e.z >> 4));
    if (!chunk || !chunk.data) continue;
    const b = getBlock(e.x, e.y, e.z);
    if (!isCampfire(b)) {
      for (const s of e.slots) if (s) spawnDrop(e.x + 0.5, e.y + 0.8, e.z + 0.5, s.type, 0, 0, 0.4);
      fires.delete(k);
      markSaveDirty();
      continue;
    }
    if (!e.slots.some(Boolean)) { fires.delete(k); continue; } // 空营火无需继续登记
    if (!isLitCampfire(b)) continue; // 熄灭：暂停烹饪，物品保留
    for (let i = 0; i < e.slots.length; i++) {
      const s = e.slots[i];
      if (!s) continue;
      s.t += step;
      if (s.t >= CAMPFIRE_COOK_SECONDS) {
        const cooked = campfireCookedOf(s.type);
        if (cooked !== undefined) spawnDrop(e.x + 0.5, e.y + 0.9, e.z + 0.5, cooked, 0, 0, 0.5);
        e.slots[i] = null;
        markSaveDirty();
      }
    }
    if (!e.slots.some(Boolean)) fires.delete(k);
  }
  tickCursor = n ? (tickCursor + scanned) % n : 0;
}

/** 存档：'x,y,z' → [type, 已烹饪秒数, ...]（空槽省略；空营火不写字段）。 */
export function serializeCampfires(): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [k, e] of fires) {
    const arr: number[] = [];
    for (const s of e.slots) if (s) arr.push(s.type, Math.round(s.t * 100) / 100);
    if (arr.length) out[k] = arr;
  }
  return out;
}

/** 读档恢复（旧档/缺字段 → 空表；非法条目静默跳过）。 */
export function restoreCampfires(obj: unknown): void {
  fires.clear();
  acc = 0;
  tickCursor = 0;
  if (!obj || typeof obj !== 'object') return;
  const src = obj as Record<string, unknown>;
  for (const k in src) {
    const mm = /^(-?\d+),(-?\d+),(-?\d+)$/.exec(k);
    const arr = src[k];
    if (!mm || !Array.isArray(arr) || arr.length % 2 !== 0) continue;
    if (fires.size >= CAMPFIRE_MAX) break;
    const slots: Array<CampfireSlot | null> = new Array(CAMPFIRE_SLOTS).fill(null);
    let si = 0;
    for (let i = 0; i + 1 < arr.length && si < CAMPFIRE_SLOTS; i += 2) {
      const type = Number(arr[i]), t = Number(arr[i + 1]);
      if (!Number.isInteger(type) || !Number.isFinite(t) || t < 0) continue;
      if (campfireCookedOf(type) === undefined) continue;
      slots[si++] = { type, t: Math.min(CAMPFIRE_COOK_SECONDS, t) };
    }
    if (slots.some(Boolean)) fires.set(k, { x: Number(mm[1]), y: Number(mm[2]), z: Number(mm[3]), slots });
  }
}

/** 测试/诊断：登记数。 */
export function campfireCount(): number { return fires.size; }
/** 测试/诊断：某营火的槽位快照。 */
export function campfireStateAt(x: number, y: number, z: number): Array<{ type: number; t: number } | null> | null {
  const e = fires.get(keyOf(x, y, z));
  return e ? e.slots.map(s => s ? { ...s } : null) : null;
}
/** 测试隔离：清空登记与计时。 */
export function resetCampfires(): void { fires.clear(); acc = 0; tickCursor = 0; }

(globalThis as Record<string, unknown>).__campfireSerializer = serializeCampfires;
(globalThis as Record<string, unknown>).__campfireRestorer = restoreCampfires;
/* 方块销毁钩子（D2.3）：爆炸路径绕过 breakBlock → 营火侧表只增不减，槽内食物凭空消失。 */
registerBlockDestroyHook((x, y, z, id) => {
  if (!isCampfire(id)) return;
  dropCampfireContents(x, y, z);
});
