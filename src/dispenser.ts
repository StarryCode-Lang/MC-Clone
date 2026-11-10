/* 我的世界 — 网页版
 * 红石 III（D444）发射器/投掷器运行时：9 格内容物 + 朝向侧表 + 红石上升沿触发。
 * 官方依据（minecraft.wiki，/w/Dispenser、/w/Dropper 2026-11-11 经 r.jina.ai 实抓）：
 *   - 发射器 7 圆石 + 弓 + 红石粉；投掷器 7 圆石 + 红石粉；
 *   - 红石信号上升沿触发一次（本项目 blockPowered 边沿检测）；
 *   - 发射器行为表：箭 / 喷溅药水 / 水桶放水 / TNT 点燃 / 默认弹射；
 *   - 投掷器只弹射物品。
 * 简化（与原版的已知差异，详见 docs/minecraft-alignment.md）：
 *   - 朝向不进方块 ID（号段仅剩 5 个空号）：运行时侧表 + 存档 dispensers；贴图六面对称；
 *   - 官方发射器无玩家界面（物品经漏斗进入）：本项目右键手持物品插入（无漏斗前的可用性妥协）；
 *   - 弹射槽位取首个非空格（官方按 slot 轮转位移）；
 *   - TNT 在前方格是 TNT 时直接点燃（官方为发射已点燃的 TNT 实体）；火焰弹/盔甲装备等未实现；
 *   - 只支持水平朝向（放置按视线水平主轴，俯仰忽略）。
 */
import {
  AIR, DISPENSER, DROPPER, IT_ARROW, IT_BUCKET, IT_BUCKET_W, ITEMS, TNT, WATER,
  IT_FIREWORK_ROCKET, IT_FIREWORK_2, IT_FIREWORK_3, IT_SHEARS,
  isDispenser,
} from './blocks';
import { mobs, shearMob } from './entities';
import { serializeDispensers, deserializeDispensers, markSaveDirty, type DispenserLike } from './savedata';
import { getBlock, setBlock } from './world';
import { igniteTnt } from './tnt';
import { spawnArrow, spawnDrop, spawnProj } from './fx';

export interface DispenserState extends DispenserLike { edge: boolean }
/** 发射器/投掷器注册表："x,y,z" → { face, slots[9], edge }。 */
export const dispenserState = new Map<string, DispenserState>();
const dkeyOf = (x: number, y: number, z: number) => x + ',' + y + ',' + z;

/** 朝向 0-5 = +x/-x/+y/-y/+z/-z。 */
export const DIRS6: ReadonlyArray<readonly [number, number, number]> =
  [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/** 放置时按视线水平主轴定朝向（官方：正面朝向放置者 = 视线的相反方向）。 */
export function registerDispenser(x: number, y: number, z: number, type: number, lookX: number, lookZ: number): void {
  const face = Math.abs(lookX) >= Math.abs(lookZ) ? (lookX > 0 ? 1 : 0) : (lookZ > 0 ? 3 : 4);
  dispenserState.set(dkeyOf(x, y, z), { face, slots: Array(9).fill(null), edge: false });
  markSaveDirty();
}
/** 记录到已放置但侧表缺失的发射器/投掷器（世界生成 / 读档方块先行的情况）。 */
export function ensureDispenser(x: number, y: number, z: number, type: number): DispenserState {
  const k = dkeyOf(x, y, z);
  let st = dispenserState.get(k);
  if (!st) {
    st = { face: 0, slots: Array(9).fill(null), edge: false };
    dispenserState.set(k, st);
  }
  void type;
  return st;
}
/** 移除记录（破坏时）。 */
export function deleteDispenserRecord(x: number, y: number, z: number): void {
  if (dispenserState.delete(dkeyOf(x, y, z))) markSaveDirty();
}
/** 内容物散落（破坏时调用；返回散落列表供调用方 spawnDrop）。 */
export function dropDispenserContents(x: number, y: number, z: number): Array<{ type: number; count: number }> {
  const st = dispenserState.get(dkeyOf(x, y, z));
  if (!st) return [];
  const drops: Array<{ type: number; count: number }> = [];
  for (const s of st.slots) if (s) drops.push({ type: s.type, count: s.count });
  deleteDispenserRecord(x, y, z);
  return drops;
}
/** 右键插入手持物品堆（官方无界面；本项目可用性妥协，日志边界）。 */
export function insertIntoDispenser(x: number, y: number, z: number, type: number, count: number): boolean {
  const st = ensureDispenser(x, y, z, type);
  for (const s of st.slots) {
    if (s && s.type === type && s.count + count <= 64) { s.count += count; markSaveDirty(); return true; }
  }
  for (let i = 0; i < 9; i++) {
    if (!st.slots[i]) { st.slots[i] = { type, count }; markSaveDirty(); return true; }
  }
  return false; // 满
}
/** 首个非空槽（官方按 slot 轮转；本项目简化，日志边界）。 */
function firstSlot(st: DispenserState): number {
  for (let i = 0; i < 9; i++) if (st.slots[i]) return i;
  return -1;
}
function consume(st: DispenserState, i: number): void {
  const s = st.slots[i]!;
  s.count--;
  if (s.count <= 0) st.slots[i] = null;
  markSaveDirty();
}
/** 前方格坐标。 */
function frontCell(x: number, y: number, z: number, face: number): [number, number, number] {
  const [dx, dy, dz] = DIRS6[face];
  return [x + dx, y + dy, z + dz];
}
/** 红石供能边沿检测（redstone.ts 每次重算后对网络内的发射器/投掷器调用）。 */
export function notifyDispenserPower(x: number, y: number, z: number, type: number, powered: boolean): void {
  const st = ensureDispenser(x, y, z, type);
  const was = st.edge;
  st.edge = powered;
  if (powered && !was) dispense(x, y, z, type);
}
/** 触发一次发射/弹射。 */
export function dispense(x: number, y: number, z: number, type: number): void {
  const st = ensureDispenser(x, y, z, type);
  const i = firstSlot(st);
  if (i < 0) return;
  const item = st.slots[i]!;
  const [fx, fy, fz] = frontCell(x, y, z, st.face);
  const [dx, dy, dz] = DIRS6[st.face];
  const isDisp = isDispenser(type);
  // —— 发射器特例行为（官方 Dispenser 行为表的简化集）——
  if (isDisp && item.type === IT_ARROW) {
    // 箭：射出（伤害 5，非敌对箭）
    spawnArrow(fx + 0.5 + dx * 0.4, fy + 0.5 + dy * 0.4, fz + 0.5 + dz * 0.4,
      dx * 12, dy * 12 + (dy === 0 ? 0.6 : 0), dz * 12, 5, false);
    consume(st, i);
    return;
  }
  if (isDisp && ITEMS[item.type]?.kind?.startsWith('splash')) {
    // 喷溅药水：投掷（携带物品 id，落地按表结算——与玩家/女巫同链路）
    spawnProj('potionSplash', fx + 0.5 + dx * 0.4, fy + 0.5 + dy * 0.4, fz + 0.5 + dz * 0.4,
      dx * 10, dy * 10 + 1, dz * 10, false, item.type);
    consume(st, i);
    return;
  }
  if (isDisp && (item.type === IT_FIREWORK_ROCKET || item.type === IT_FIREWORK_2 || item.type === IT_FIREWORK_3)) {
    // 烟花火箭：向前发射（官方 Dispenser；伤害随火药层级 5/7/9，与弩烟花弹同链路）
    const pw = item.type === IT_FIREWORK_ROCKET ? 5 : item.type === IT_FIREWORK_2 ? 7 : 9;
    spawnProj('firework', fx + 0.5 + dx * 0.4, fy + 0.5 + dy * 0.4, fz + 0.5 + dz * 0.4,
      dx * 26, dy * 26 + 1.5, dz * 26, false, item.type, pw);
    consume(st, i);
    return;
  }
  if (isDisp && item.type === IT_SHEARS) {
    // 剪刀：前方 3 格内的羊剪毛（官方 Dispenser + Shears；无目标不消耗）
    for (const m of mobs) {
      if (m.dying !== undefined || m.type !== 'sheep' || m.sheared) continue;
      const d2 = (m.pos.x - (x + 0.5)) ** 2 + (m.pos.y - (y + 0.5)) ** 2 + (m.pos.z - (z + 0.5)) ** 2;
      if (d2 <= 9) { shearMob(m); consume(st, i); return; }
    }
    return;
  }
  if (isDisp && item.type === IT_BUCKET_W) {
    // 水桶：前方空气 → 放水，桶变空桶（官方 Dispenser）
    if (getBlock(fx, fy, fz) === AIR) {
      setBlock(fx, fy, fz, WATER);
      st.slots[i] = { type: IT_BUCKET, count: 1 };
      markSaveDirty();
    }
    return;
  }
  if (isDisp && item.type === TNT) {
    // TNT：前方是 TNT 块 → 点燃；否则弹出物品（官方为发射已点燃 TNT 实体，边界）
    if (getBlock(fx, fy, fz) === TNT) {
      igniteTnt(fx, fy, fz);
      consume(st, i);
      return;
    }
  }
  // —— 默认：弹射物品（发射器与投掷器共用）——
  spawnDrop(fx + 0.5 + dx * 0.3, fy + 0.5 + dy * 0.3, fz + 0.5 + dz * 0.3, item.type, dx * 4, dz * 4);
  consume(st, i);
}
/** 存档钩子注册（与 brew/chest 同型）。 */
globalThis.__dispenserSerializer = () => serializeDispensers(dispenserState);
function restoreDispensers(obj: unknown): void {
  const m = deserializeDispensers(obj);
  dispenserState.clear();
  for (const [k, st] of m) dispenserState.set(k, { ...st, edge: false });
}
globalThis.__dispenserRestorer = restoreDispensers;
/** 供 autotest 读取内容槽。 */
export function dispenserSlotsForTest(x: number, y: number, z: number): Array<{ type: number; count: number } | null> {
  return dispenserState.get(dkeyOf(x, y, z))?.slots ?? [];
}
/** 供 autotest 读取朝向。 */
export function dispenserFaceForTest(x: number, y: number, z: number): number {
  return dispenserState.get(dkeyOf(x, y, z))?.face ?? -1;
}
