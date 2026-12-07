/* 我的世界 — 网页版
 * 存档数据编解码（纯函数、零依赖，可被 node 单测直接加载）
 * chunkEdits: Map("cx,cz" → Map(格索引→方块ID)) ⇄ 紧凑 JSON（扁平 [i0,t0,i1,t1,...] 省键名）
 */
import type { EntityLike, EntitySave, BrewSave, FurnaceSave, ItemStack, SaveData, SerializedBrew, SerializedDispenser, SerializedEffect, SerializedEntity, SerializedFurnace, SerializedSlot } from './types';
import { MAX_ENCH_ENTRIES } from './ench_limits.ts';

/* —— 玩家编辑记录（写档）——
 * 第0波：chunkEdits 键为数值区块键（ckey：cx/cz 低 16 位打包）——存档边界还原为
 * "cx,cz" 字符串（键格式向后兼容，存档无需升版）。 */
export function serializeEdits(edits: Map<number, Map<number, number>>): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [k, m] of edits) {
    const lo = k & 0xffff;
    const key = (k >> 16) + ',' + (lo >= 0x8000 ? lo - 0x10000 : lo);
    const arr: number[] = [];
    for (const [i, t] of m) { arr.push(i, t); }
    out[key] = arr;
  }
  return out;
}
/* —— 玩家编辑记录（读档，返回新 Map）—— */
export function deserializeEdits(obj: unknown): Map<number, Map<number, number>> {
  const edits = new Map<number, Map<number, number>>();
  if (!obj || typeof obj !== 'object') return edits;
  const source = obj as Record<string, unknown>;
  for (const k in source) {
    const arr = source[k];
    const mm = /^(-?\d+),(-?\d+)$/.exec(k);
    if (!mm || !Array.isArray(arr) || arr.length % 2) continue;
    const cx = Number(mm[1]), cz = Number(mm[2]);
    const ckey = ((cx & 0xffff) << 16) | (cz & 0xffff);
    const m = new Map<number, number>();
    for (let i = 0; i + 1 < arr.length; i += 2) {
      const idx = arr[i], type = arr[i + 1];
      // 上界 65535 与 validateSaveData 一致（>255 = ext 方块段）。此前 255 上界会把 ext
      // 编辑静默丢弃（validate 放行、deserialize 截断）——读档丢 ext 方块的既有缺陷一并修复。
      if (Number.isInteger(idx) && idx >= 0 && idx < 16 * 16 * 512 && Number.isInteger(type) && type >= 0 && type <= 65535) m.set(idx, type);
    }
    if (m.size) edits.set(ckey, m);
  }
  return edits;
}
/* —— 物品格子 ⇄ 紧凑数组（0=空 / [type,count] / [type,count,dur] / [type,count,dur|null,ench] /
 *     [type,count,dur|null,ench|null,extras]——extras 仅在「有自定义名或累积惩罚」时出现，
 *     形状 [name, pw]，第5波官方 Anvil 改名/累积惩罚落档）——
 * 旧档的 2/3/4 长度形状不变（向后兼容）。
 * 全部容器（物品栏 / 装备槽 / 快捷栏光标 / 箱子 / 熔炉）共用这里的编解码。 */
// 上限见 src/ench_limits.ts（单一来源）：24 个数 = 12 条附魔。
// 写入侧 serializeSlot 按同一上限截断 —— 写出的存档一定能被 validEnch 读回（此前 >=5 条附魔即整档被拒）。
export { MAX_ENCH_ENTRIES };
export const MAX_CUSTOM_NAME = 50; // 官方 Anvil：Java 名字上限 50 字符（/w/Anvil）
export const MAX_PRIOR_WORK = 63;  // 累积惩罚上界（39 级上限下惩罚 ≥ 63 已必然过于昂贵）
const MAX_TINT = 0xffffff;         // R86 皮革盔甲染色：24 位 RGB
function validEnch(v: unknown): v is number[] {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_ENCH_ENTRIES || v.length % 2 !== 0) return false;
  for (let i = 0; i + 1 < v.length; i += 2) {
    const id = v[i], lv = v[i + 1];
    if (!Number.isInteger(id) || (id as number) < 0 || (id as number) > 63) return false;
    if (!Number.isInteger(lv) || (lv as number) < 1 || (lv as number) > 5) return false;
  }
  return true;
}
/** [name, pw]（第5波）或 [name, pw, tint]（R86 皮革染色；tint 省略时保持两值形状）。 */
function validExtras(v: unknown): v is [string, number] | [string, number, number] {
  if (!Array.isArray(v) || (v.length !== 2 && v.length !== 3)) return false;
  if (typeof v[0] !== 'string' || (v[0] as string).length > MAX_CUSTOM_NAME) return false;
  if (!Number.isInteger(v[1]) || (v[1] as number) < 0 || (v[1] as number) > MAX_PRIOR_WORK) return false;
  if (v.length === 3 && (!Number.isInteger(v[2]) || (v[2] as number) < 0 || (v[2] as number) > MAX_TINT)) return false;
  return true;
}
export function serializeSlot(s: ItemStack | null): SerializedSlot {
  if (!s) return 0;
  const tint = s.tint !== undefined ? Math.max(0, Math.min(MAX_TINT, Math.round(s.tint))) : undefined;
  const extras: [string, number] | [string, number, number] | null =
    s.name !== undefined || s.pw !== undefined || tint !== undefined
      ? (tint !== undefined
        ? [s.name ?? '', Math.max(0, Math.min(MAX_PRIOR_WORK, Math.round(s.pw ?? 0))), tint]
        : [s.name ?? '', Math.max(0, Math.min(MAX_PRIOR_WORK, Math.round(s.pw ?? 0)))])
      : null;
  if (s.ench && s.ench.length) {
    // 截断到校验上限：即便运行期出现超限附魔（外部导入的旧档 / 未来新增附魔源），
    // 写出的存档也不会被自己的 validEnch 判为损坏（此前 >=5 条附魔即整档被拒）。
    const ench = s.ench.length > MAX_ENCH_ENTRIES ? s.ench.slice(0, MAX_ENCH_ENTRIES) : s.ench;
    if (extras) return [s.type, s.count, s.dur === undefined ? null : s.dur, ench.slice(), extras] as SerializedSlot;
    return [s.type, s.count, s.dur === undefined ? null : s.dur, ench.slice()] as SerializedSlot;
  }
  if (extras) return [s.type, s.count, s.dur === undefined ? null : s.dur, null, extras] as SerializedSlot;
  return s.dur !== undefined ? [s.type, s.count, s.dur] : [s.type, s.count];
}
export function serializeSlots(slots: Array<ItemStack | null>): SerializedSlot[] {
  return slots.map(serializeSlot);
}
/** 槽位物品 ID 上界。方块 ID 用满 0..255；物品 ID 已扩到 1500+（第6/7/8波药水/滞留/农业/装备段）。
 *  旧实现写死 255（D62 修为 999），R86 第8波 1422-1442 再次越过 → 统一抬到 2047（与 crafted 上界同口径）。
 *  注意：上界只放宽不收紧，旧档照常读取。 */
const MAX_SLOT_ID = 2047;
export function validSlot(e: unknown): e is Exclude<SerializedSlot, 0> {
  if (!Array.isArray(e) || e.length < 2 || e.length > 5) return false;
  if (!Number.isInteger(e[0]) || e[0] < 0 || e[0] > MAX_SLOT_ID) return false;
  if (!Number.isInteger(e[1]) || e[1] < 1 || e[1] > 64) return false;
  if (e.length === 2) return true;
  if (e[2] !== null && !(Number.isInteger(e[2]) && (e[2] as number) >= 0)) return false;
  if (e.length === 3) return e[2] !== null;
  if (e.length === 4) return validEnch(e[3]);
  return (e[3] === null || validEnch(e[3])) && validExtras(e[4]); // 长度 5：ench 可空 + extras
}
export function deserializeSlot(e: unknown): ItemStack | null {
  if (!validSlot(e)) return null;
  const out: ItemStack = { type: e[0], count: e[1] };
  if (e.length >= 3 && e[2] !== null) out.dur = e[2] as number;
  if (e.length >= 4 && e[3] !== null) out.ench = (e[3] as number[]).slice();
  if (e.length === 5) {
    const [name, pw, tint] = e[4];
    if (name) out.name = name; // 空串 = 未改名
    if (pw > 0) out.pw = pw;
    if (tint !== undefined) out.tint = tint;
  }
  return out;
}
export function deserializeSlots(arr: unknown, n = 9): Array<ItemStack | null> {
  const out: Array<ItemStack | null> = new Array(n).fill(null);
  if (Array.isArray(arr)) {
    for (let i = 0; i < Math.min(n, arr.length); i++) out[i] = deserializeSlot(arr[i]);
  }
  return out;
}
/* —— 熔炉状态 ⇄ 紧凑数组（["x,y,z" → [输入,燃料,产出,进度,燃烧剩余,燃烧总量]]，槽位为 [type,count] 或 0；
 * 可选第 7 元素 = 待领取经验，为 0 时省略以保持旧档形状）—— */
export function serializeFurnaces(map: Map<string, FurnaceSave>): Record<string, SerializedFurnace> {
  const out: Record<string, SerializedFurnace> = {};
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const serSlot = serializeSlot;
  for (const [k, st] of map) {
    out[k] = st.xp && st.xp > 0
      ? [serSlot(st.i), serSlot(st.f), serSlot(st.o), r2(st.prog), r2(st.burn), r2(st.burnMax), r2(st.xp)]
      : [serSlot(st.i), serSlot(st.f), serSlot(st.o), r2(st.prog), r2(st.burn), r2(st.burnMax)];
  }
  return out;
}
export function deserializeFurnaces(obj: unknown): Map<string, FurnaceSave> {
  const map = new Map<string, FurnaceSave>();
  if (!obj || typeof obj !== 'object') return map;
  const source = obj as Record<string, unknown>;
  const slot = deserializeSlot;
  for (const k in source) {
    const a = source[k];
    if (!Array.isArray(a) || (a.length !== 6 && a.length !== 7)) continue;
    const nums = a.slice(3).map(Number);
    if (!nums.every(Number.isFinite) || nums.some(v => v < 0)) continue;
    map.set(k, { i: slot(a[0]), f: slot(a[1]), o: slot(a[2]), prog: nums[0], burn: nums[1], burnMax: nums[2] || 1, xp: nums[3] > 0 ? nums[3] : undefined });
  }
  return map;
}
/* —— 酿造台状态 ⇄ 紧凑数组（["x,y,z" → [瓶0,瓶1,瓶2,材料,燃料,剩余燃料次数,进度秒]]）—— */
export function serializeBrews(map: Map<string, BrewSave>): Record<string, SerializedBrew> {
  const out: Record<string, SerializedBrew> = {};
  const r2 = (v: number) => Math.round(v * 100) / 100;
  for (const [k, st] of map) {
    out[k] = [
      serializeSlot(st.b[0] ?? null), serializeSlot(st.b[1] ?? null), serializeSlot(st.b[2] ?? null),
      serializeSlot(st.i), serializeSlot(st.f), Math.max(0, Math.round(st.uses)), r2(st.prog),
    ];
  }
  return out;
}
export function deserializeBrews(obj: unknown): Map<string, BrewSave> {
  const map = new Map<string, BrewSave>();
  if (!obj || typeof obj !== 'object') return map;
  const source = obj as Record<string, unknown>;
  for (const k in source) {
    const a = source[k];
    if (!Array.isArray(a) || a.length !== 7) continue;
    const uses = Number(a[5]), prog = Number(a[6]);
    if (!Number.isFinite(uses) || !Number.isFinite(prog) || uses < 0 || prog < 0) continue;
    map.set(k, {
      b: [deserializeSlot(a[0]), deserializeSlot(a[1]), deserializeSlot(a[2])],
      i: deserializeSlot(a[3]), f: deserializeSlot(a[4]),
      uses: Math.min(1e6, Math.floor(uses)), prog: Math.min(120, prog),
    });
  }
  return map;
}
/* —— 状态效果 ⇄ 紧凑数组（[[id, amplifier, 剩余秒], ...]；吸收点数不单独存，重载按等级恢复满额）—— */
export interface EffectLike { id: string; t: number; amp: number }

/* —— 发射器/投掷器 ⇄ [朝向, 9 槽]（D444；朝向 0-5 = +x/-x/+y/-y/+z/-z）—— */
export interface DispenserLike { face: number; slots: Array<ItemStack | null> }
export function serializeDispensers(map: Map<string, DispenserLike>): Record<string, SerializedDispenser> {
  const out: Record<string, SerializedDispenser> = {};
  for (const [k, st] of map) {
    out[k] = [st.face, ...Array.from({ length: 9 }, (_, i) => serializeSlot(st.slots[i] ?? null))] as SerializedDispenser;
  }
  return out;
}
export function deserializeDispensers(obj: unknown): Map<string, DispenserLike> {
  const map = new Map<string, DispenserLike>();
  if (!obj || typeof obj !== 'object') return map;
  const source = obj as Record<string, unknown>;
  for (const k in source) {
    const a = source[k];
    if (!Array.isArray(a) || a.length !== 10) continue;
    const face = Number(a[0]);
    if (!Number.isInteger(face) || face < 0 || face > 5) continue;
    map.set(k, { face, slots: Array.from({ length: 9 }, (_, i) => deserializeSlot(a[i + 1])) });
  }
  return map;
}
/* —— 漏斗 ⇄ [朝向, 5 槽]（D448；复用 SerializedDispenser 元组形状）—— */
export interface HopperLike { face: number; slots: Array<ItemStack | null> }
export function serializeHoppers(map: Map<string, HopperLike>): Record<string, SerializedDispenser> {
  const out: Record<string, SerializedDispenser> = {};
  for (const [k, st] of map) {
    out[k] = [st.face, ...Array.from({ length: 5 }, (_, i) => serializeSlot(st.slots[i] ?? null))] as SerializedDispenser;
  }
  return out;
}
export function deserializeHoppers(obj: unknown): Map<string, HopperLike> {
  const map = new Map<string, HopperLike>();
  if (!obj || typeof obj !== 'object') return map;
  const source = obj as Record<string, unknown>;
  for (const k in source) {
    const a = source[k];
    if (!Array.isArray(a) || a.length !== 6) continue;
    const face = Number(a[0]);
    if (!Number.isInteger(face) || face < 0 || face > 5) continue;
    map.set(k, { face, slots: Array.from({ length: 5 }, (_, i) => deserializeSlot(a[i + 1])) });
  }
  return map;
}
export function serializeEffects(list: EffectLike[]): SerializedEffect[] {
  const out: SerializedEffect[] = [];
  for (const e of list) {
    if (e && typeof e.id === 'string' && e.id && Number.isFinite(e.t) && e.t > 0) {
      out.push([e.id, Math.max(0, Math.round(e.amp)), Math.round(e.t * 100) / 100]);
    }
  }
  return out;
}
export function deserializeEffects(arr: unknown): EffectLike[] {
  const out: EffectLike[] = [];
  if (!Array.isArray(arr)) return out;
  for (const e of arr) {
    if (!Array.isArray(e) || e.length !== 3) continue;
    const [id, amp, t] = e as [unknown, unknown, unknown];
    if (typeof id !== 'string' || !id || !Number.isInteger(amp) || (amp as number) < 0 || (amp as number) > 255
      || !Number.isFinite(t) || (t as number) <= 0 || (t as number) > 1e6) continue;
    out.push({ id, amp: amp as number, t: t as number });
  }
  return out.slice(0, 32);
}
/* —— 实体快照 ⇄ 紧凑数组（[type,x,y,z,yaw,health]，可选追加 home / flags）——
 * 长度语义：6 = 基础；7 = 基础 + flags；8 = 基础 + home；9 = 基础 + home + flags。
 * flags bit0 = 羊已剪毛（sheared），bit1 = 幼崽（baby）。旧档只有 6 / 8，7 与 9 是新增且与旧格式不冲突。 */
const ENT_FLAG_SHEARED = 1;
const ENT_FLAG_BABY = 2;
export function serializeEntities(mobs: EntityLike[], refPos: { x: number; y: number; z: number } | null, cap = 64): SerializedEntity[] {
  const list: Array<[number, SerializedEntity]> = [];
  for (const m of mobs) {
    if (!m || m.dying !== undefined) continue; // 濒死/死亡中的不保留
    const d2 = refPos ? (m.pos.x - refPos.x) ** 2 + (m.pos.y - refPos.y) ** 2 + (m.pos.z - refPos.z) ** 2 : 0;
    const fields = [Math.round(m.pos.x * 100) / 100, Math.round(m.pos.y * 100) / 100, Math.round(m.pos.z * 100) / 100,
      Math.round(m.yaw * 1000) / 1000, Math.max(1, Math.round(m.health))] as [number, number, number, number, number];
    const flags = (m.sheared ? ENT_FLAG_SHEARED : 0) | (m.baby ? ENT_FLAG_BABY : 0);
    const base: SerializedEntity = m.home
      ? (flags
        ? [m.type, ...fields, Math.round(m.home.x * 100) / 100, Math.round(m.home.z * 100) / 100, flags]
        : [m.type, ...fields, Math.round(m.home.x * 100) / 100, Math.round(m.home.z * 100) / 100])
      : (flags ? [m.type, ...fields, flags] : [m.type, ...fields]);
    list.push([d2, base]);
  }
  list.sort((a, b) => a[0] - b[0]); // 距玩家近者优先保留
  return list.slice(0, cap).map(e => e[1]);
}
export function deserializeEntities(arr: unknown): EntitySave[] {
  const out: EntitySave[] = [];
  if (!Array.isArray(arr)) return out;
  for (const e of arr as unknown[]) {
    if (!Array.isArray(e) || typeof e[0] !== 'string') continue;
    const len = e.length;
    if (len !== 6 && len !== 7 && len !== 8 && len !== 9) continue; // 6 基础 / 7 +flags / 8 +home / 9 +home+flags
    const nums = e.slice(1).map(Number);
    if (!nums.every(Number.isFinite)) continue;
    const hasHome = len === 8 || len === 9;
    const home = hasHome ? { x: nums[5], z: nums[6] } : undefined;
    const flags = hasHome ? (len === 9 ? nums[7] : 0) : (len === 7 ? nums[5] : 0);
    const sheared = (flags & ENT_FLAG_SHEARED) !== 0;
    const baby = (flags & ENT_FLAG_BABY) !== 0;
    out.push({ type: e[0], x: nums[0], y: nums[1], z: nums[2], yaw: nums[3], health: Math.max(1, nums[4]), home, sheared, baby });
  }
  return out;
}
/* —— 存档脏标记（避免每次 setBlock 都序列化；由 save.ts 的定时器消费）—— */
export let saveDirty = false;
export let saveRevision = 0;
export function markSaveDirty() { saveDirty = true; saveRevision++; }
export function clearSaveDirty() { saveDirty = false; }

export function validateSaveData(d: unknown): d is SaveData {
  if (!d || typeof d !== 'object') return false;
  const x = d as Record<string, unknown>;
  if (x.ver !== 1 && x.ver !== 2 && x.ver !== 3 && x.ver !== 4) return false;
  if (!Number.isInteger(x.seed) || (x.seed as number) < 0 || (x.seed as number) > 0xffffffff) return false;
  const p = x.player;
  if (!p || typeof p !== 'object') return false;
  const player = p as Record<string, unknown>;
  if (!['x', 'y', 'z', 'yaw', 'pitch', 'health', 'hunger', 'air'].every(k => Number.isFinite(player[k]))) return false;
  // 饱和度（ver 2 可选字段）：缺省 = 旧档（按原版初始值 5 处理）；存在时必须是 0..20 的有限数
  if (player.saturation !== undefined
    && (!Number.isFinite(player.saturation) || (player.saturation as number) < 0 || (player.saturation as number) > 20)) return false;
  // 累计经验（ver 2 可选字段）：缺省 = 旧档（0）；存在时必须是 0..1e9 的有限数
  if (player.xp !== undefined
    && (!Number.isFinite(player.xp) || (player.xp as number) < 0 || (player.xp as number) > 1e9)) return false;
  // 第17波疲劳值（可选字段）：缺省 = 旧档（0）；存在时必须是 0..100 的有限数
  if (player.exhaustion !== undefined
    && (!Number.isFinite(player.exhaustion) || (player.exhaustion as number) < 0 || (player.exhaustion as number) > 100)) return false;

  const slotsValid = (value: unknown, max: number) => Array.isArray(value) && value.length <= max
    && value.every((e: unknown) => e === 0 || validSlot(e));
  if (!slotsValid(x.inv, 9)) return false;
  if (x.bp !== undefined && !slotsValid(x.bp, 27)) return false; // 背包主区（可选，最多 27 格）
  if (x.armor !== undefined && !slotsValid(x.armor, 4)) return false;
  if (x.cursorStack !== undefined && x.cursorStack !== null && !validSlot(x.cursorStack)) return false;
  // 界面暂存物品溢出（ver 3 可选）：最多 8 格（铁砧/砂轮/附魔台输入格合计）
  if (x.heldOverflow !== undefined && !slotsValid(x.heldOverflow, 8)) return false;

  const coordKey = (key: string) => /^-?\d+,-?\d+(?:,-?\d+)?$/.test(key);
  const recordOf = (value: unknown) => value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
  const edits = recordOf(x.edits);
  if (x.edits !== undefined && (!edits || Object.entries(edits).some(([key, value]) => {
    if (!/^-?\d+,-?\d+$/.test(key) || !Array.isArray(value) || value.length % 2 !== 0) return true;
    for (let i = 0; i < value.length; i += 2) {
      if (!Number.isInteger(value[i]) || (value[i] as number) < 0 || (value[i] as number) >= 16 * 16 * 512
        || !Number.isInteger(value[i + 1]) || (value[i + 1] as number) < 0 || (value[i + 1] as number) > 65535) return true; // >255 = 扩展方块（D463 铁轨等旁表方块，u16 段）
    }
    return false;
  }))) return false;

  const chests = recordOf(x.chests);
  if (x.chests !== undefined && (!chests || Object.entries(chests).some(([key, value]) => {
    // 第12波：末影箱共享存储挂在保留键 '@ender'（非坐标键）；其余仍按 x,y,z 容器键校验
    if (key === '@ender') return !Array.isArray(value) || !slotsValid(value, 27);
    if (!coordKey(key) || !Array.isArray(value)) return true;
    // Day7：可选第 28 元素 === 1 = 「潜行放置不合并」标记；剥离后按 27 槽校验（旧档 27 形状不变）
    const slots = value.length === 28 && value[27] === 1 ? value.slice(0, 27) : value;
    return !slotsValid(slots, 27);
  }))) return false;

  const furnaces = recordOf(x.furnaces);
  if (x.furnaces !== undefined && (!furnaces || Object.entries(furnaces).some(([key, value]) => {
    if (!coordKey(key) || !Array.isArray(value) || (value.length !== 6 && value.length !== 7)) return true;
    const f = value as unknown[];
    return (f[0] !== 0 && !validSlot(f[0])) || (f[1] !== 0 && !validSlot(f[1])) || (f[2] !== 0 && !validSlot(f[2]))
      || !f.slice(3).every(v => Number.isFinite(v) && (v as number) >= 0);
  }))) return false;

  // 第17波营火烹饪槽（可选）：坐标键 + 扁平 [type, t] 对（最多 4 槽）
  if (x.campfires !== undefined) {
    const campfires = recordOf(x.campfires);
    if (!campfires) return false;
    for (const [key, value] of Object.entries(campfires)) {
      if (!coordKey(key) || !Array.isArray(value) || value.length % 2 !== 0 || value.length > 8) return false;
      for (let i = 0; i < value.length; i += 2) {
        if (!Number.isInteger(value[i]) || (value[i] as number) < 0 || (value[i] as number) > 65535) return false;
        if (!Number.isFinite(value[i + 1]) || (value[i + 1] as number) < 0) return false;
      }
    }
  }

  if (x.brews !== undefined) {
    const brews = recordOf(x.brews);
    if (!brews) return false;
    for (const [key, value] of Object.entries(brews)) {
      if (!coordKey(key) || !Array.isArray(value) || value.length !== 7) return false;
      const b = value as unknown[];
      if (![0, 1, 2, 3, 4].every(i => b[i] === 0 || validSlot(b[i]))) return false;
      if (!Number.isFinite(b[5]) || !Number.isFinite(b[6]) || (b[5] as number) < 0 || (b[6] as number) < 0) return false;
    }
  }

  if (x.dispensers !== undefined) {
    const disp = recordOf(x.dispensers);
    if (!disp) return false;
    for (const [key, value] of Object.entries(disp)) {
      if (!coordKey(key) || !Array.isArray(value) || value.length !== 10) return false;
      const d = value as unknown[];
      if (!Number.isInteger(d[0]) || (d[0] as number) < 0 || (d[0] as number) > 5) return false;
      if (!d.slice(1).every(v => v === 0 || validSlot(v))) return false;
    }
  }
  if (x.crafters !== undefined) {
    const cr = recordOf(x.crafters);
    if (!cr) return false;
    for (const [key, value] of Object.entries(cr)) {
      if (!coordKey(key) || !Array.isArray(value) || value.length !== 11) return false;
      const c = value as unknown[];
      if (!Number.isInteger(c[0]) || (c[0] as number) < 0 || (c[0] as number) > 3) return false;
      if (!c.slice(1).every(v => v === 0 || validSlot(v))) return false;
    }
  }
  if (x.observers !== undefined) {
    if (!Array.isArray(x.observers) || x.observers.length > 4096
      || !x.observers.every(o => Array.isArray(o) && o.length === 4
        && Number.isInteger(o[0]) && Number.isInteger(o[1]) && Number.isInteger(o[2]) && Number.isInteger(o[3])
        && (o[3] as number) >= 0 && (o[3] as number) <= 5)) return false;
  }
  if (x.hoppers !== undefined) {
    const hop = recordOf(x.hoppers);
    if (!hop) return false;
    for (const [key, value] of Object.entries(hop)) {
      if (!coordKey(key) || !Array.isArray(value) || value.length !== 6) return false;
      const h = value as unknown[];
      if (!Number.isInteger(h[0]) || (h[0] as number) < 0 || (h[0] as number) > 5) return false;
      if (!h.slice(1).every(v => v === 0 || validSlot(v))) return false;
    }
  }

  // 第15波 告示牌：键 'x,y,z' → [朝向 0..3, 行 ≤4 × 每行 ≤15 字符]；旧档缺省 = 无。
  if (x.signs !== undefined) {
    const sg = recordOf(x.signs);
    if (!sg) return false;
    for (const [key, value] of Object.entries(sg)) {
      if (!coordKey(key) || !Array.isArray(value) || value.length !== 2) return false;
      const f = value[0], lines = value[1];
      if (!Number.isInteger(f) || (f as number) < 0 || (f as number) > 3) return false;
      if (!Array.isArray(lines) || lines.length > 4) return false;
      if (!lines.every(s => typeof s === 'string' && s.length <= 15)) return false;
    }
  }

  if (x.entities !== undefined && (!Array.isArray(x.entities) || x.entities.length > 64 || x.entities.some(e => {
    // 长度 6/7/8/9 都是合法快照（7 = +flags、9 = +home+flags）；旧实现只允许 6/8，
    // 会把「剪过毛的羊」或「幼崽」写出的存档整体判为损坏（P0：整档被拒 → 读档等于丢档）。
    // 长度 10 = 9 形状 + color（羊 16 色，0..15；Day9）；长度 13 = 再追加拴绳桩坐标
    //（knotX/knotY/knotZ，D68–73：驯服/坐下/拴绳 flags bit2-4 + leashKnot）。
    // R41/R86：11/14 = 项圈色尾项（旧形状）；15/18 = R86 扩展行（+6 数字尾部，18 带拴绳桩）。
    // R90：17/20 = 命名行（15 列扩展行 + color + 行尾 name；20 为扩展行 + 拴绳桩 3 + color + name）。
    // R92：16/19/18/21 = 15/18/17/20 扩展行 + 行尾羊驼储物 JSON 字符串（≤27 格）。
    // 这些长度**只有行尾是合法 JSON 字符串**时才成立；纯数字的超长行仍然拒绝（旧回归守卫）。
    const ENTITY_LENGTHS = [6, 7, 8, 9, 10, 11, 13, 14, 15, 17, 18, 20];
    if (!Array.isArray(e) || typeof e[0] !== 'string' || e[0].length === 0) return true;
    let body: unknown[] = e;
    if ([16, 18, 19, 21].includes(body.length) && typeof body[body.length - 1] === 'string') {
      const tail = body[body.length - 1] as string;
      if (tail.length > 16384) return true;
      try {
        const inv = JSON.parse(tail);
        if (!Array.isArray(inv) || inv.length === 0 || inv.length > 27) return true;
      } catch { return true; }
      body = body.slice(0, -1); // 剥离后按既有 15/17/18/20 行校验
    }
    if (!ENTITY_LENGTHS.includes(body.length)) return true;
    // 含 color 槽的行（10/11/13/14）第 10 元素 = 羊/狼色 0..15；15/17/18/20 的第 10 元素是马生命属性，
    // 不再是颜色槽（R86 扩展行以 9 元素基础 + 6 数字尾部构成；命名行末尾另有独立 color 槽）。
    if (body.length >= 10 && body.length <= 14 && (!Number.isInteger(body[9]) || (body[9] as number) < 0 || (body[9] as number) > 15)) return true;
    if (body.length === 17 || body.length === 20) {
      const nm = body[body.length - 1];
      const col = body[body.length - 2];
      if (typeof nm !== 'string' || nm.length === 0 || nm.length > 50) return true;
      if (!Number.isInteger(col) || (col as number) < 0 || (col as number) > 15) return true;
      return !body.slice(1, body.length - 2).every(v => Number.isFinite(v));
    }
    return !body.slice(1).every(v => Number.isFinite(v));
  }))) return false;
  // 画（ver 3 可选）：[[x,y,z,f,w,h,motif], ...]；f 0..3、w/h 为官方 9 种画布尺寸之一、motif 0..9
  // 官方尺寸（minecraft.wiki/w/Painting「Canvases」）：1×1、1×2、2×1、2×2、3×3、3×4、4×2、4×3、4×4。
  // 这里内联常量而非 import painting_rules —— savedata 是零依赖纯模块（契约桩按硬拷贝替换）。
  const PAINTING_CANVASES: ReadonlyArray<readonly [number, number]> = [
    [1, 1], [1, 2], [2, 1], [2, 2], [3, 3], [3, 4], [4, 2], [4, 3], [4, 4],
  ];
  if (x.paintings !== undefined && (!Array.isArray(x.paintings) || x.paintings.length > 256 || x.paintings.some(e => {
    if (!Array.isArray(e) || e.length !== 7) return true;
    const p = e as number[];
    if (!p.every(Number.isInteger)) return true;
    if (p[3] < 0 || p[3] > 3 || p[6] < 0 || p[6] > 9) return true;
    if (!PAINTING_CANVASES.some(s => s[0] === p[4] && s[1] === p[5])) return true;
    return p[0] < -32768 || p[0] > 32767 || p[2] < -32768 || p[2] > 32767 || p[1] < 1 || p[1] > 511;
  }))) return false;
  // 空拴绳桩（ver 3 可选）：[[x,y,z], ...]
  if (x.leashKnots !== undefined && (!Array.isArray(x.leashKnots) || x.leashKnots.length > 128 || x.leashKnots.some(e => {
    if (!Array.isArray(e) || e.length !== 3) return true;
    const k = e as number[];
    if (!k.every(Number.isInteger)) return true;
    return k[0] < -32768 || k[0] > 32767 || k[2] < -32768 || k[2] > 32767 || k[1] < 1 || k[1] > 511;
  }))) return false;
  // 展示框旋转档（可选）：键 'x,y,z' → 0..7（官方 8 档）
  if (x.frameRot !== undefined && (typeof x.frameRot !== 'object' || x.frameRot === null || Array.isArray(x.frameRot)
    || Object.keys(x.frameRot as object).length > 256
    || Object.entries(x.frameRot as Record<string, unknown>).some(([k, v]) =>
      !/^-?\d+,-?\d+,-?\d+$/.test(k) || !Number.isInteger(v) || (v as number) < 0 || (v as number) > 7))) return false;
  // 失眠计时（ver 3 可选）：距上次睡眠的秒数
  if (x.rest !== undefined && (!Number.isFinite(x.rest) || (x.rest as number) < 0 || (x.rest as number) > 1e7)) return false;
  // 流体流动层级（可选：[[x,y,z,level], ...]；坐标须在 16 位打包范围内，层级 1..7）
  if (x.fluid !== undefined && (!Array.isArray(x.fluid) || x.fluid.length > 65536 || x.fluid.some(e => {
    if (!Array.isArray(e) || e.length !== 4) return true;
    const c = e as number[];
    if (!c.every(Number.isInteger)) return true;
    return c[0] < -32768 || c[0] > 32767 || c[2] < -32768 || c[2] > 32767 || c[1] < 1 || c[1] > 511
      || c[3] < 1 || c[3] > 8;
  }))) return false;
  // 状态效果（可选：[[id, amp, 剩余秒], ...]；与 deserializeEffects 同一套界：amp 0..255、剩余 0<t≤1e6、上限 32 条）
  if (x.effects !== undefined && (!Array.isArray(x.effects) || x.effects.length > 32 || x.effects.some(e => {
    if (!Array.isArray(e) || e.length !== 3) return true;
    const [id, amp, t] = e as unknown[];
    return typeof id !== 'string' || id.length === 0 || !Number.isInteger(amp) || (amp as number) < 0 || (amp as number) > 255
      || !Number.isFinite(t) || (t as number) <= 0 || (t as number) > 1e6;
  }))) return false;
  if (x.savedAt !== undefined && !Number.isFinite(x.savedAt)) return false;
  // /sethome 家点（可选）：有限坐标 + 世界高度范围
  if (x.home !== undefined && x.home !== null) {
    const h = recordOf(x.home);
    if (!h || ![h.x, h.y, h.z].every(Number.isFinite)) return false;
    if ((h.y as number) < 1 || (h.y as number) > 511) return false;
  }
  // 游戏规则（可选）：只接受布尔值
  if (x.rules !== undefined) {
    const r = recordOf(x.rules);
    if (!r) return false;
    for (const k of ['keepInventory', 'doDaylightCycle', 'doMobSpawning']) {
      const v = r[k];
      if (v !== undefined && typeof v !== 'boolean') return false;
    }
  }
  // 弩已装填（可选）：[槽位 0..8, 弹药 1 箭 / 2 烟花]
  if (x.crossbow !== undefined) {
    const c = x.crossbow;
    if (!Array.isArray(c) || c.length !== 2 || !Number.isInteger(c[0]) || (c[0] as number) < 0 || (c[0] as number) > 8
      || !(typeof c[1] === 'number' && Number.isInteger(c[1]) && c[1] >= 1 && c[1] <= 20)) return false;
  }
  // R8-A D224 已合成配方列表（ver 3 可选；≤500 项、0..2047 整数——R81/R82 起配方产物含
  // ext 段方块（三形 1024-1080 / 染色蜡烛·床 1139-1295），上界对齐 ext 号段端点；
  // 第5波修复：原 999 上界把 ext 段产物挡在解锁集外（/recipe give all 后 crafted 集缺项，
  // r62 契约 expected≠crafted 暴露））
  if (x.crafted !== undefined && (!Array.isArray(x.crafted) || x.crafted.length > 500
    || !x.crafted.every(v => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 2047))) return false;
  // R9-G D269 交易状态（可选；day ≥0 整数、uses/demand 行 = ['seed:index', 0..64] 且 ≤512 行）
  if (x.tradeState !== undefined) {
    const ts = x.tradeState as { day?: unknown; uses?: unknown; demand?: unknown } | undefined;
    if (!ts || typeof ts !== 'object' || !Number.isInteger(ts.day) || (ts.day as number) < 0
      || (ts.day as number) > 1e7) return false;
    for (const key of ['uses', 'demand'] as const) {
      const rows = ts[key];
      if (!Array.isArray(rows) || rows.length > 512
        || !rows.every(r => Array.isArray(r) && r.length === 2 && typeof r[0] === 'string'
          && /^-?\d+:\d+$/.test(r[0]) && Number.isInteger(r[1]) && (r[1] as number) >= 0 && (r[1] as number) <= 64)) return false;
    }
  }
  // 第18波 袭击状态（可选）：坐标/等级/波次/阶段/倒计时；旧档缺省 = 无袭击
  if (x.raidState !== undefined) {
    const r = recordOf(x.raidState);
    if (!r || ![r.cx, r.cz, r.level, r.wave, r.t].every(v => Number.isFinite(v))
      || (r.level as number) < 1 || (r.level as number) > 5
      || (r.wave as number) < 0 || (r.wave as number) > 64
      || (r.t as number) < 0 || (r.t as number) > 3600
      || (r.phase !== 'fighting' && r.phase !== 'between')) return false;
  }
  // 第18波 村民声望（可选）：≤256 行，每行 [seed, 5 个 0..200 的整数]
  if (x.gossip !== undefined && (!Array.isArray(x.gossip) || x.gossip.length > 256 || x.gossip.some(e => {
    if (!Array.isArray(e) || e.length !== 2 || !Array.isArray(e[1]) || e[1].length !== 5) return true;
    return !Number.isFinite(e[0]) || !(e[1] as unknown[]).every(v => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 200);
  }))) return false;
  if (x.sel !== undefined && (!Number.isInteger(x.sel) || (x.sel as number) < 0 || (x.sel as number) > 8)) return false;
  // 难度（可选）：0..3 整数，旧档缺省 = 普通
  if (x.difficulty !== undefined && (!Number.isInteger(x.difficulty) || (x.difficulty as number) < 0 || (x.difficulty as number) > 3)) return false;
  if (x.dayTime !== undefined && !Number.isFinite(x.dayTime)) return false;
  if (x.weather !== undefined && typeof x.weather !== 'string') return false;
  if (x.respawn !== undefined && x.respawn !== null) {
    const r = recordOf(x.respawn);
    if (!r || ![r.x, r.y, r.z].every(Number.isFinite)) return false;
  }
  return true;
}

/* —— 方块 ID 重编号迁移（ver ≤ 2 → ver 3，2026-10-26）——
 * 物品注册表占用 100-181 号段，而 isItem(id)=id>=100 的粗判使 ≥100 的方块无法从
 * 创造库放置（附魔台 102 被解释成钻石剑 IT_SWORD_D）。把附魔台/铁砧/砂轮/青金石
 * 迁到 u8 空间顶段 251-255；旧档只有 edits（世界编辑记录）携带方块 ID 需要重映射：
 *   102(附魔台)→255、103→253、104→254、105→251、106→252。
 * 103-106 在 ver ≤ 2 的世界里不可能由生成或玩家产生（当时方块 ID 止于 102），
 * 重映射是无害的；物品栏/箱子/熔炉槽位携带的都是物品 ID（100-181 语义未变），不迁移。 */
const BLOCK_ID_REMAP: Record<number, number> = { 102: 255, 103: 253, 104: 254, 105: 251, 106: 252 };

/* —— 物品 ID 段迁移（ver ≤ 3 → ver 4，D433）——
 * 方块与物品共用 0-255 的 u8 空间：物品注册表的 84 个历史常量占满 100-183，导致方块号段
 * 只剩 0-99 与 184-255（红石块/中继器/比较器/绊线等红石 II 方块无处可放）。
 * 本批把这 84 个物品整体后移到 **500-583**（偏移 +400，相对顺序不变），把 102-183 让给方块。
 * 旧档中携带物品 ID 的位置全部需要重映射：物品栏/装备槽/光标堆/界面溢出、箱子、熔炉、
 * 酿造台、展示框内容物、弩的已装填弹药。方块侧（edits）不动 —— 100/101 仍是床的朝向变体。 */
const ITEM_ID_SHIFT = 400;
const ITEM_ID_MIN = 100;
const ITEM_ID_MAX = 183;
/** 旧物品 ID（100-183）→ 新 ID（500-583）；其它值原样返回。导出供测试与存档工具复用。 */
export function remapLegacyItemId(id: number): number {
  return id >= ITEM_ID_MIN && id <= ITEM_ID_MAX ? id + ITEM_ID_SHIFT : id;
}
function remapSlot(s: unknown): unknown {
  if (!Array.isArray(s) || s.length < 2 || typeof s[0] !== 'number') return s;
  const out = s.slice() as unknown[];
  out[0] = remapLegacyItemId(out[0] as number);
  return out;
}
function remapSlotList(list: unknown): unknown {
  return Array.isArray(list) ? list.map(remapSlot) : list;
}
function migrateItemIds(d: SaveData): SaveData {
  const out = { ...d } as SaveData & Record<string, unknown>;
  if (d.inv) out.inv = remapSlotList(d.inv) as SaveData['inv'];
  if (d.bp) out.bp = remapSlotList(d.bp) as SaveData['bp'];
  if (d.armor) out.armor = remapSlotList(d.armor) as SaveData['armor'];
  if (d.cursorStack) out.cursorStack = remapSlot(d.cursorStack) as SaveData['cursorStack'];
  if (d.heldOverflow) out.heldOverflow = remapSlotList(d.heldOverflow) as SaveData['heldOverflow'];
  if (d.chests) {
    const chests: Record<string, unknown> = {};
    for (const k in d.chests) chests[k] = remapSlotList(d.chests[k]);
    out.chests = chests as SaveData['chests'];
  }
  if (d.furnaces) {
    const furnaces: Record<string, unknown> = {};
    for (const k in d.furnaces) {
      const f = (d.furnaces[k] as unknown[]).slice();
      for (let i = 0; i < 3; i++) f[i] = remapSlot(f[i]);
      furnaces[k] = f;
    }
    out.furnaces = furnaces as SaveData['furnaces'];
  }
  if (d.brews) {
    const brews: Record<string, unknown> = {};
    for (const k in d.brews) {
      const b = (d.brews[k] as unknown[]).slice();
      for (let i = 0; i < 5; i++) b[i] = remapSlot(b[i]);
      brews[k] = b;
    }
    out.brews = brews as SaveData['brews'];
  }
  if (d.dispensers) {
    const disp: Record<string, unknown> = {};
    for (const k in d.dispensers) {
      const dd = (d.dispensers[k] as unknown[]).slice();
      for (let i = 1; i < 10; i++) dd[i] = remapSlot(dd[i]);
      disp[k] = dd;
    }
    out.dispensers = disp as SaveData['dispensers'];
  }
  if (d.hoppers) {
    const hop: Record<string, unknown> = {};
    for (const k in d.hoppers) {
      const hh = (d.hoppers[k] as unknown[]).slice();
      for (let i = 1; i < 6; i++) hh[i] = remapSlot(hh[i]);
      hop[k] = hh;
    }
    out.hoppers = hop as SaveData['hoppers'];
  }
  if (d.crafters) {
    const cr: Record<string, unknown> = {};
    for (const k in d.crafters) {
      const cc = (d.crafters[k] as unknown[]).slice();
      for (let i = 1; i < 11; i++) cc[i] = remapSlot(cc[i]);
      cr[k] = cc;
    }
    out.crafters = cr as SaveData['crafters'];
  }
  if (d.frames) {
    const frames: Record<string, number> = {};
    for (const k in d.frames) frames[k] = remapLegacyItemId(d.frames[k]);
    out.frames = frames;
  }
  if (d.crossbow) out.crossbow = [d.crossbow[0], remapLegacyItemId(d.crossbow[1])] as SaveData['crossbow'];
  out.ver = 4;
  return out as SaveData;
}

export function migrateSaveData(d: SaveData): SaveData {
  let out = d;
  if (out.ver < 3 && out.edits) {
    const edits: Record<string, number[]> = {};
    for (const k in out.edits) {
      const arr = out.edits[k];
      const next: number[] = [];
      for (let i = 0; i + 1 < arr.length; i += 2) next.push(arr[i], BLOCK_ID_REMAP[arr[i + 1]] ?? arr[i + 1]);
      edits[k] = next;
    }
    out = { ...out, ver: 3, edits };
  }
  if (out.ver < 4) out = migrateItemIds(out);
  return out;
}
