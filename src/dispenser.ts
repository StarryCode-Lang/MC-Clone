/* 我的世界 — 网页版
 * 红石 III（D444）发射器/投掷器运行时：9 格内容物 + 朝向侧表 + 红石上升沿触发。
 * 官方依据（minecraft.wiki，/w/Dispenser、/w/Dropper 2026-11-11 经 r.jina.ai 实抓）：
 *   - 发射器 7 圆石 + 弓 + 红石粉；投掷器 7 圆石 + 红石粉；
 *   - 红石信号上升沿触发一次（本项目 blockPowered 边沿检测）；
 *   - 发射器行为表：箭 / 喷溅药水 / 水桶放水 / TNT 点燃 / 默认弹射；
 *   - 投掷器只弹射物品。
 * 简化：
 *   - 朝向不进方块 ID（号段仅剩 5 个空号）：运行时侧表 + 存档 dispensers；贴图六面对称；
 *   - 官方发射器无玩家界面（物品经漏斗进入）：本项目右键手持物品插入（无漏斗前的可用性妥协）；
 *   - 弹射槽位取首个非空格（官方按 slot 轮转位移）；
 *   - TNT 在前方格是 TNT 时直接点燃（官方为发射已点燃的 TNT 实体）；火焰弹/盔甲装备等未实现；
 *   - 只支持水平朝向（放置按视线水平主轴，俯仰忽略）。
 */
import {
  AIR, DISPENSER, DROPPER, IT_ARROW, IT_BUCKET, IT_BUCKET_W, ITEMS, TNT, WATER,
  IT_FIREWORK_ROCKET, IT_FIREWORK_2, IT_FIREWORK_3, IT_SHEARS,
  IT_SNOWBALL, IT_EGG, IT_PEARL, IT_EXP_BOTTLE, IT_TRIDENT, IT_MILK_BUCKET, IT_FLINT_AND_STEEL,
  IT_BONE_MEAL, TIPPED_OF_SPLASH, PUMPKIN, CARVED_PUMPKIN,
  isDispenser, isDropper, isSmallDripleaf, isCrop, cropKindOf, cropStageOf, cropOfStage, cropMaxStageOf,
  bigDripleafId,
} from './blocks';
import { mobs, shearMob } from './entities';
import { serializeDispensers, deserializeDispensers, markSaveDirty, type DispenserLike } from './savedata';
import { getBlock, setBlock } from './world';
import { registerBlockDestroyHook } from './block_destroy_hooks';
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
  const face = Math.abs(lookX) >= Math.abs(lookZ) ? (lookX > 0 ? 1 : 0) : (lookZ > 0 ? 5 : 4);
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
/* —— 第14波：发射器行为表补全（官方 /w/Dispenser 行为表，2026-11-21 抓取）——
 * 行为分类是纯函数（契约直测）：箭/药水箭/雪球/鸡蛋/末影珍珠/经验瓶/三叉戟/喷溅·滞留药水/
 * 烟花/剪刀/水桶/奶桶/TNT/打火石/骨粉，其余默认弹射。投掷器一律默认弹射（官方 Dropper）。
 * 未覆盖（边界见 alignment）：船/矿车等载具生成（项目载具实体链只服务玩家乘坐）、
 * 盔甲穿戴（无盔甲架实体装备槽）、火焰弹（无火焰方块）、桶装生物（项目无桶装生物物品）。 */
export type DispenserAction =
  | 'arrow' | 'tippedArrow' | 'snowball' | 'egg' | 'pearl' | 'expBottle' | 'trident'
  | 'splash' | 'lingering' | 'firework' | 'shears' | 'waterBucket' | 'milkBucket'
  | 'tnt' | 'flintSteel' | 'boneMeal' | 'default';

/** 药水箭 → 喷溅药水（命中按 payload 结算效果；TIPPED_OF_SPLASH 单一权威表反查）。 */
const TIPPED_PAYLOAD = new Map<number, number>();
for (const [splash, tipped] of TIPPED_OF_SPLASH) TIPPED_PAYLOAD.set(tipped, splash);

/** 物品类型 → 发射器行为（dispenserBlock=false = 投掷器 → 恒 default）。 */
export function dispenserActionFor(type: number, dispenserBlock = true): DispenserAction {
  if (!dispenserBlock) return 'default';
  if (type === IT_ARROW) return 'arrow';
  if (TIPPED_PAYLOAD.has(type)) return 'tippedArrow';
  if (type === IT_SNOWBALL) return 'snowball';
  if (type === IT_EGG) return 'egg';
  if (type === IT_PEARL) return 'pearl';
  if (type === IT_EXP_BOTTLE) return 'expBottle';
  if (type === IT_TRIDENT) return 'trident';
  if (type === IT_FIREWORK_ROCKET || type === IT_FIREWORK_2 || type === IT_FIREWORK_3) return 'firework';
  if (type === IT_SHEARS) return 'shears';
  if (type === IT_BUCKET_W) return 'waterBucket';
  if (type === IT_MILK_BUCKET) return 'milkBucket';
  if (type === TNT) return 'tnt';
  if (type === IT_FLINT_AND_STEEL) return 'flintSteel';
  if (type === IT_BONE_MEAL) return 'boneMeal';
  const kind = ITEMS[type]?.kind ?? '';
  if (kind.startsWith('splash') || kind === 'potionSplash') return 'splash';
  if (kind.startsWith('lingering')) return 'lingering';
  return 'default';
}

/** 触发一次发射/弹射。 */
export function dispense(x: number, y: number, z: number, type: number): void {
  const st = ensureDispenser(x, y, z, type);
  const i = firstSlot(st);
  if (i < 0) return;
  const item = st.slots[i]!;
  const [fx, fy, fz] = frontCell(x, y, z, st.face);
  const [dx, dy, dz] = DIRS6[st.face];
  const action = dispenserActionFor(item.type, isDispenser(type));
  switch (action) {
    case 'arrow':
      // 箭：射出（伤害 5，非敌对箭）
      spawnArrow(fx + 0.5 + dx * 0.4, fy + 0.5 + dy * 0.4, fz + 0.5 + dz * 0.4,
        dx * 12, dy * 12 + (dy === 0 ? 0.6 : 0), dz * 12, 5, false);
      consume(st, i);
      return;
    case 'tippedArrow':
      // 药水箭：同箭弹道，payload = 对应喷溅药水（fx 命中按 ITEMS.effects 结算）
      spawnArrow(fx + 0.5 + dx * 0.4, fy + 0.5 + dy * 0.4, fz + 0.5 + dz * 0.4,
        dx * 12, dy * 12 + (dy === 0 ? 0.6 : 0), dz * 12, 5, false,
        { payload: TIPPED_PAYLOAD.get(item.type) });
      consume(st, i);
      return;
    case 'snowball':
    case 'egg':
    case 'pearl':
    case 'expBottle':
      // 雪球/鸡蛋/末影珍珠/经验瓶：投掷物（fx 落地行为完整：击退/1/8 孵鸡/传送/经验）
      spawnProj(action, fx + 0.5 + dx * 0.4, fy + 0.5 + dy * 0.4, fz + 0.5 + dz * 0.4,
        dx * 12, dy * 12 + 1, dz * 12, false, item.type);
      consume(st, i);
      return;
    case 'trident':
      // 三叉戟：投掷（官方 8 伤害；无忠诚附魔来源 → 不回收）
      spawnProj('trident', fx + 0.5 + dx * 0.4, fy + 0.5 + dy * 0.4, fz + 0.5 + dz * 0.4,
        dx * 22, dy * 22 + 2.5, dz * 22, false, undefined, 8);
      consume(st, i);
      return;
    case 'splash':
    case 'lingering':
      // 喷溅/滞留药水：投掷（携带物品 id，落地按表结算——与玩家/女巫同链路）
      spawnProj('potionSplash', fx + 0.5 + dx * 0.4, fy + 0.5 + dy * 0.4, fz + 0.5 + dz * 0.4,
        dx * 10, dy * 10 + 1, dz * 10, false, item.type);
      consume(st, i);
      return;
    case 'firework': {
      // 烟花火箭：向前发射（官方 Dispenser；伤害随火药层级 5/7/9，与弩烟花弹同链路）
      const pw = item.type === IT_FIREWORK_ROCKET ? 5 : item.type === IT_FIREWORK_2 ? 7 : 9;
      spawnProj('firework', fx + 0.5 + dx * 0.4, fy + 0.5 + dy * 0.4, fz + 0.5 + dz * 0.4,
        dx * 26, dy * 26 + 1.5, dz * 26, false, item.type, pw);
      consume(st, i);
      return;
    }
    case 'shears': {
      // 剪刀：前方 3 格内的羊剪毛（官方 Dispenser + Shears；无目标不消耗）；前方南瓜 → 雕刻
      for (const m of mobs) {
        if (m.dying !== undefined || m.type !== 'sheep' || m.sheared) continue;
        const d2 = (m.pos.x - (x + 0.5)) ** 2 + (m.pos.y - (y + 0.5)) ** 2 + (m.pos.z - (z + 0.5)) ** 2;
        if (d2 <= 9) { shearMob(m); consume(st, i); return; }
      }
      if (getBlock(fx, fy, fz) === PUMPKIN) { setBlock(fx, fy, fz, CARVED_PUMPKIN); consume(st, i); }
      return;
    }
    case 'waterBucket':
      // 水桶：前方空气 → 放水，桶变空桶（官方 Dispenser）
      if (getBlock(fx, fy, fz) === AIR) {
        setBlock(fx, fy, fz, WATER);
        st.slots[i] = { type: IT_BUCKET, count: 1 };
        markSaveDirty();
      }
      return;
    case 'milkBucket':
      // 奶桶：弹出后变空桶（官方 Dispenser 发射牛奶无效果，项目同口径）
      st.slots[i] = { type: IT_BUCKET, count: 1 };
      markSaveDirty();
      return;
    case 'tnt':
      // TNT：前方是 TNT 块 → 点燃；否则弹出物品（官方为发射已点燃 TNT 实体，边界）
      if (getBlock(fx, fy, fz) === TNT) { igniteTnt(fx, fy, fz); consume(st, i); return; }
      break;
    case 'flintSteel':
      // 打火石：点燃前方 TNT（官方还可点燃传送门/营火——项目无营火，传送门走玩家交互通道）
      if (getBlock(fx, fy, fz) === TNT) { igniteTnt(fx, fy, fz); consume(st, i); return; }
      return;
    case 'boneMeal': {
      // 骨粉：前方作物推进一级 / 小型垂滴叶长成大型垂滴叶（官方骨粉行为子集）
      const ft = getBlock(fx, fy, fz);
      if (isSmallDripleaf(ft)) { setBlock(fx, fy, fz, bigDripleafId(0)); consume(st, i); return; }
      if (isCrop(ft)) {
        const kind = cropKindOf(ft), stage = cropStageOf(ft);
        if (stage >= 0 && stage < cropMaxStageOf(kind)) { setBlock(fx, fy, fz, cropOfStage(kind, stage + 1)); consume(st, i); return; }
      }
      return;
    }
    default:
      break;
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
/* 方块销毁钩子（D2.3）：爆炸路径绕过 breakBlock → 发射器侧表只增不减，内容物凭空消失。 */
registerBlockDestroyHook((x, y, z, id) => {
  if (!isDispenser(id) && !isDropper(id)) return;
  for (const d of dropDispenserContents(x, y, z)) {
    for (let i = 0; i < d.count; i++) spawnDrop(x + 0.5, y + 0.4, z + 0.5, d.type, 0, 0, 0.6);
  }
});
/** 供 autotest 读取内容槽。 */
export function dispenserSlotsForTest(x: number, y: number, z: number): Array<{ type: number; count: number } | null> {
  return dispenserState.get(dkeyOf(x, y, z))?.slots ?? [];
}
/** 供 autotest 读取朝向。 */
export function dispenserFaceForTest(x: number, y: number, z: number): number {
  return dispenserState.get(dkeyOf(x, y, z))?.face ?? -1;
}
