/* 我的世界 — 网页版
 * 红石 III（D448）漏斗运行时：上方容器/掉落物 → 自身 5 格 → 朝向容器输出；供能锁定。
 * 官方依据（minecraft.wiki，/w/Hopper 2026-11-11 经 r.jina.ai 实抓）：
 *   - 每 8 游戏刻（0.4s）传输 1 件；红石供能时锁定不传输；
 *   - 吸取：上方容器或自身/上方格的掉落物实体；输出：朝向容器（含下方）；
 *   - 配方：铁锭×5 + 箱子（官方放置默认朝下，潜行放置朝点击面）。
 * 简化：
 *   - 放置朝向：顶面放置 = 朝下，侧面放置 = 视线水平主轴（近似官方潜行放置语义）；
 *   - 容器支持：箱子（大箱两半）、熔炉（上方→输入 / 侧面→燃料 / 只从产物格抽物）、
 *     发射器/投掷器、漏斗链、堆肥桶（满层抽骨粉 / 投料升层）；酿造台/展示框不接入（边界）；
 *   - 无玩家界面（右键插入手持物品堆，取出靠破坏散落；官方漏斗有 5 格界面，边界）；
 *   - 传输数量 = 每次操作 1 件（官方同）；掉落物吸取为整格判定（官方为漏斗上方区域近似）。
 */
import {
  HOPPER, isChest, isDispenser, isDropper, isFurnace, isHopper,
  isComposter, composterLevelOf, composterOfLevel, IT_BONE_MEAL,
} from './blocks';
import * as BLOCKS from './blocks'; // D-2.11：maxStackFor 经命名空间取（契约桩的假 blocks 模块不导出它 → 回落 64）
import { serializeHoppers, deserializeHoppers, markSaveDirty, type HopperLike } from './savedata';
import { getBlock, setBlock } from './world';
import { registerBlockDestroyHook } from './block_destroy_hooks';
import { COMPOST_LEVELS, compostChanceOf, compostUse } from './agri_rules';
import { chestContents, getChest } from './chest';
import { furnaceState, isFuel, isSmeltable } from './furnace';
import { dispenserState } from './dispenser';
import { consumeDropsInCell, spawnDrop } from './fx';
import type { ItemStack } from './types';

export interface HopperState extends HopperLike { cool: number; locked: boolean }
export const hopperState = new Map<string, HopperState>();
const hkeyOf = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
const DIRS6: ReadonlyArray<readonly [number, number, number]> =
  [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const FACE_DOWN = 3; // DIRS6[3] = -y
/** D-2.11：漏斗槽位与搬运统一用 ItemStack（存档层 HopperLike.slots 本来就是 ItemStack[]）——
 *  原实现只搬 type/count，耐久/附魔/改名/染色在漏斗里被抹掉。 */
type Item = ItemStack;

/** 单件堆叠上限：走 blocks.maxStackFor（物品自身 maxStack 规则：工具/盔甲=1、雪球/蛋/末影珍珠=16、其余 64）。
 *  D-2.11：原实现把上限写死 64 —— 工具/盔甲（maxStack=1）会被并成一堆，耐久/附魔随之串味。
 *  契约桩里的假 blocks 模块不导出 maxStackFor → 回落 64（桩环境不校验堆叠上限）。 */
function maxStackOf(type: number): number {
  // 键名走变量：打包器（rolldown）对命名空间的静态成员解析会在契约桩下报「导出不存在」告警，
  // 动态取键则只在桩环境拿到 undefined → 回落 64（真实构建里仍是 blocks.maxStackFor）。
  const ns = BLOCKS as unknown as Record<string, unknown>;
  const key = 'maxStackFor';
  const fn = ns[key];
  return typeof fn === 'function' ? (fn as (t: number) => number)(type) : 64;
}

/** 同一物品实例判定（类型 / 改名 / 染色 / 附魔都相同才可并堆）——与 enchants.sameItem 同口径；
 *  这里就地实现：漏斗契约桩环境不提供 enchants 模块（引入会连带真实 blocks 依赖，桩缺导出）。 */
function sameItem(a: Item | null, b: Item | null): boolean {
  if (!a || !b) return a === b;
  if (a.type !== b.type) return false;
  if ((a.name ?? '') !== (b.name ?? '')) return false;
  if ((a.tint ?? -1) !== (b.tint ?? -1)) return false;
  const ea = a.ench ?? [], eb = b.ench ?? [];
  if (ea.length !== eb.length) return false;
  for (let i = 0; i < ea.length; i++) if (ea[i] !== eb[i]) return false;
  return true;
}

/** 克隆一件物品实例（附魔数组单独切片，避免源槽与目标槽共享可变引用）。 */
function cloneItem(s: Item): Item {
  const out: Item = { ...s };
  if (out.ench) out.ench = out.ench.slice();
  return out;
}

/** 放置登记：顶面放置 = 朝下；侧面放置 = 视线水平主轴（官方潜行放置语义近似）。 */
export function registerHopper(x: number, y: number, z: number, hitFy: number, lookX: number, lookZ: number): void {
  const face = hitFy === 1 ? FACE_DOWN
    : Math.abs(lookX) >= Math.abs(lookZ) ? (lookX > 0 ? 0 : 1) : (lookZ > 0 ? 4 : 5);
  hopperState.set(hkeyOf(x, y, z), { face, slots: Array(5).fill(null), cool: 0, locked: false });
  markSaveDirty();
}
export function ensureHopper(x: number, y: number, z: number): HopperState {
  const k = hkeyOf(x, y, z);
  let st = hopperState.get(k);
  if (!st) {
    st = { face: FACE_DOWN, slots: Array(5).fill(null), cool: 0, locked: false };
    hopperState.set(k, st);
  }
  return st;
}
export function deleteHopperRecord(x: number, y: number, z: number): void {
  if (hopperState.delete(hkeyOf(x, y, z))) markSaveDirty();
}
/** 比较器读数（第13波）：5 格槽位快照；未登记 = 空漏斗（返回空数组，信号 0）。 */
export function hopperContentsAt(x: number, y: number, z: number): ReadonlyArray<{ type: number; count: number } | null> {
  return hopperState.get(hkeyOf(x, y, z))?.slots ?? [];
}
/** 破坏散落（breakBlock 调用）。 */
export function dropHopperContents(x: number, y: number, z: number): Array<Item> {
  const st = hopperState.get(hkeyOf(x, y, z));
  if (!st) return [];
  const drops: Array<Item> = [];
  for (const s of st.slots) if (s) drops.push({ type: s.type, count: s.count });
  deleteHopperRecord(x, y, z);
  return drops;
}
/** 右键插入手持物品堆（可用性妥协，边界见日志）。 */
export function insertIntoHopper(x: number, y: number, z: number, type: number, count: number): boolean {
  const st = ensureHopper(x, y, z);
  const limit = maxStackOf(type); // D-2.11：上限走物品自身 maxStack 规则（工具/盔甲=1 不并堆）
  const fresh: Item = { type, count };
  for (const s of st.slots) {
    if (s && sameItem(s, fresh) && s.count + count <= limit) { s.count += count; markSaveDirty(); return true; }
  }
  for (let i = 0; i < 5; i++) {
    if (!st.slots[i]) { st.slots[i] = fresh; markSaveDirty(); return true; }
  }
  return false;
}
/** 红石供能状态（redstone.ts 网络邻接回调）：供能 → 锁定（官方供能不传输）。 */
export function notifyHopperPower(x: number, y: number, z: number, powered: boolean): void {
  ensureHopper(x, y, z).locked = powered;
}

/* —— 自身槽位插入（先查容量再落格，避免先拉后满导致的丢物）——
 *  D-2.11：并堆要求「同一物品实例」（改名/染色/附魔不同不并堆，官方同口径），
 *  且上限走物品自身 maxStack 规则（工具/盔甲=1 不并堆）。 */
function hasRoom(st: HopperState, item: Item): boolean {
  const limit = maxStackOf(item.type);
  for (const s of st.slots) {
    if (!s) return true;                                  // 空槽：可放
    if (sameItem(s, item) && s.count < limit) return true; // 同一实例且未满：可并
  }
  return false;
}
function insertItem(st: HopperState, item: Item): boolean {
  const limit = maxStackOf(item.type);
  for (const s of st.slots) {
    if (!s || !sameItem(s, item) || s.count + item.count > limit) continue;
    s.count += item.count; markSaveDirty(); return true;
  }
  for (let i = 0; i < st.slots.length; i++) {
    if (st.slots[i]) continue;
    st.slots[i] = cloneItem(item); markSaveDirty(); return true; // 整堆转移：保留附魔/改名/染色
  }
  return false;
}

/* —— 拉取源（上方容器；只读探查 + 确认自身后取出）——
 *  D-2.11：探查结果改为「源堆的克隆 + count=1」，耐久/附魔/改名/染色随物品一起搬进漏斗。 */
function peekPull(above: number, key: string): Item | null {
  if (isChest(above)) {
    const arr = chestContents.get(key);
    if (arr) for (const s of arr) if (s) return oneOf(s);
    return null;
  }
  if (isFurnace(above)) {
    const st = furnaceState.get(key);
    // 官方 /w/Furnace：漏斗只能从产物槽抽物品；产物经验留在炉内，由玩家开界面取出时结算
    // （furnace.outputClick 按取出比例结算 xp，本路径刻意不碰 st.xp）。
    if (st?.o) return oneOf(st.o);
    return null;
  }
  if (isComposter(above)) {
    // R87 官方 /w/Composter：满 7 层的堆肥桶可被下方漏斗抽出 1 骨粉（未满不产出）。
    return composterLevelOf(above) >= COMPOST_LEVELS ? { type: IT_BONE_MEAL, count: 1 } : null;
  }
  const arr = slotsOf(key, above);
  if (arr) for (const s of arr) if (s) return oneOf(s);
  return null;
}

/** 取源堆的一件（克隆实例，保留耐久/附魔/改名/染色等字段）。 */
function oneOf(s: Item): Item {
  const out = cloneItem(s);
  out.count = 1;
  return out;
}
function takePull(above: number, key: string, type: number): boolean {
  if (isChest(above)) {
    const [cx, cy, cz] = key.split(',').map(Number);
    const arr = getChest(cx, cy, cz);
    for (let i = 0; i < arr.length; i++) {
      const s = arr[i]!;
      if (s && s.type === type) { s.count--; if (s.count <= 0) arr[i] = null; markSaveDirty(); return true; }
    }
    return false;
  }
  if (isFurnace(above)) {
    const st = furnaceState.get(key);
    if (st?.o && st.o.type === type) { st.o.count--; if (st.o.count <= 0) st.o = null; markSaveDirty(); return true; }
    return false;
  }
  if (isComposter(above)) {
    // 抽骨粉：等级清零（官方满层取骨粉后回到 0 层）
    if (type !== IT_BONE_MEAL || composterLevelOf(above) < COMPOST_LEVELS) return false;
    const [cx, cy, cz] = key.split(',').map(Number);
    setBlock(cx, cy, cz, composterOfLevel(0));
    markSaveDirty();
    return true;
  }
  const arr = slotsOf(key, above);
  if (arr) for (let i = 0; i < arr.length; i++) {
    const s = arr[i];
    if (s && s.type === type) { s.count--; if (s.count <= 0) arr[i] = null; markSaveDirty(); return true; }
  }
  return false;
}
/** 发射器/投掷器/漏斗的槽位表（按方块类型路由）。 */
function slotsOf(key: string, t: number): Array<Item | null> | null {
  if (isHopper(t)) return hopperState.get(key)?.slots ?? null;
  if (isDispenser(t) || isDropper(t)) return dispenserState.get(key)?.slots ?? null;
  return null;
}

/* —— 推送目标（朝向容器；写入 1 件）—— */
function halfPartner(cx: number, cy: number, cz: number): Array<[number, number, number]> {
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    if (isChest(getBlock(cx + dx, cy, cz + dz))) return [[cx + dx, cy, cz + dz]];
  }
  return [];
}
function pushItem(fx: number, fy: number, fz: number, t: number, item: Item, fromY: number): boolean {
  const key = fx + ',' + fy + ',' + fz;
  if (isChest(t)) {
    for (const [ax, ay, az] of [[fx, fy, fz], ...halfPartner(fx, fy, fz)]) {
      // getChest 惰性初始化（玩家放置的箱子为空 27 格；世界生成宝箱首次访问按战利品表填充）
      const arr = getChest(ax, ay, az);
      let left = item.count;
      const limit = maxStackOf(item.type);
      for (let i = 0; i < arr.length && left > 0; i++) {
        const cur = arr[i];
        // D-2.11：并堆要求同一物品实例且不超物品自身 maxStack；落格时整实例写入（保留附魔/改名/染色）
        if (cur && sameItem(cur, item) && cur.count + left <= limit) { cur.count += left; left = 0; }
        else if (!cur) { const placed = cloneItem(item); placed.count = left; arr[i] = placed; left = 0; }
      }
      if (left === 0) { markSaveDirty(); return true; }
    }
    return false;
  }
  if (isFurnace(t)) {
    const st = furnaceState.get(key);
    if (!st) return false;
    // 官方 /w/Furnace#Automation：熔炉的三格按**漏斗相对位置**分派，而不是按物品类型猜：
    //   · 上方漏斗（炉在下方，fy < fromY）→ 输入槽，只收可熔炼物（燃料必须从侧面进）；
    //   · 侧面漏斗（同层，fy === fromY）→ 燃料槽，只收官方燃料（furnace.isFuel 判定表）；
    //   · 下方漏斗（炉在上方，fy > fromY）→ 正对产物槽，只取不放 → 拒收。
    if (fy > fromY) return false;
    if (fy < fromY) {
      if (!isSmeltable(item.type)) return false;
      const limit = maxStackOf(item.type);
      if (!st.i) { st.i = cloneItem(item); markSaveDirty(); return true; }
      if (sameItem(st.i, item) && st.i.count + item.count <= limit) { st.i.count += item.count; markSaveDirty(); return true; }
      return false;
    }
    if (!isFuel(item.type)) return false;
    const fuelLimit = maxStackOf(item.type);
    if (!st.f) { st.f = cloneItem(item); markSaveDirty(); return true; }
    if (sameItem(st.f, item) && st.f.count + item.count <= fuelLimit) { st.f.count += item.count; markSaveDirty(); return true; }
    return false;
  }
  if (isComposter(t)) {
    // R87 官方 /w/Composter：漏斗向堆肥桶输入可堆肥物——消耗 1 件并按官方成功率推进一层
    // （成功率表复用 agri_rules.compostUse；未满层才收，满层/不可堆肥拒收）。
    // 随机源：漏斗更新走 dt 节拍、项目内既无确定性 hash 口径，故沿用 Math.random（与玩家右键
    // interaction.ts 的 compostUse 默认随机器一致）。
    const lv = composterLevelOf(t);
    if (lv < 0 || lv >= COMPOST_LEVELS || compostChanceOf(item.type) === undefined) return false;
    const r = compostUse(lv, item.type, Math.random);
    if (!r.consumed) return false;
    setBlock(fx, fy, fz, composterOfLevel(r.level));
    markSaveDirty();
    return true; // 消耗 1 件（无论是否升层，官方同）
  }
  const arr = slotsOf(key, t);
  if (!arr) return false;
  const limit = maxStackOf(item.type);
  for (const cur of arr) {
    if (cur && sameItem(cur, item) && cur.count + item.count <= limit) { cur.count += item.count; markSaveDirty(); return true; }
  }
  for (let i = 0; i < arr.length; i++) {
    if (!arr[i]) { arr[i] = cloneItem(item); markSaveDirty(); return true; }
  }
  return false;
}

/** 每 0.4s 推进：拉取 + 推送（各 1 件；锁定时跳过）。 */
export function updateHoppers(dt: number): void {
  if (!hopperState.size) return;
  for (const [k, st] of hopperState) {
    const [hx, hy, hz] = k.split(',').map(Number);
    if (getBlock(hx, hy, hz) !== HOPPER) { hopperState.delete(k); continue; }
    st.cool -= dt;
    if (st.cool > 1e-6) continue; // 0.4-0.1-0.3 的浮点残差不应吞掉整拍（R92 节拍守卫）
    st.cool = 0.4;
    if (st.locked) continue;
    // 拉取：上方容器（先查容量再取，不丢物）→ 掉落物吸取
    const above = getBlock(hx, hy + 1, hz);
    const peek = peekPull(above, hx + ',' + (hy + 1) + ',' + hz);
    if (peek && hasRoom(st, peek) && takePull(above, hx + ',' + (hy + 1) + ',' + hz, peek.type)) {
      insertItem(st, peek);
      continue;
    }
    // 掉落物吸取：自身格与上方格（官方为漏斗上方区域近似）
    const pulled = consumeDropsInCell(hx, hy, hz).concat(consumeDropsInCell(hx, hy + 1, hz));
    let dropHandled = false;
    for (const d of pulled) {
      if (!dropHandled && insertItem(st, d)) dropHandled = true;
      else spawnDropBack(d, hx, hy, hz); // 放不进：留成掉落物（简化的溢出语义）
    }
    if (dropHandled) continue;
    // 推送：朝向容器
    const idx = st.slots.findIndex(s => s);
    if (idx < 0) continue;
    // D-2.11：推送时整实例搬运（耐久/附魔/改名/染色随物品一起进目标容器）
    const item = cloneItem(st.slots[idx]!);
    item.count = 1;
    const [fx, fy, fz] = [hx + DIRS6[st.face][0], hy + DIRS6[st.face][1], hz + DIRS6[st.face][2]];
    if (pushItem(fx, fy, fz, getBlock(fx, fy, fz), item, hy)) {
      const s = st.slots[idx]!;
      s.count--;
      if (s.count <= 0) st.slots[idx] = null;
      markSaveDirty();
    }
  }
}
/** 溢出掉落物放回原格（吸取失败时；简单上抛一次自然落回）。 */
function spawnDropBack(d: Item, x: number, y: number, z: number): void {
  for (let i = 0; i < d.count; i++) spawnDrop(x + 0.5, y + 0.6, z + 0.5, d.type, 0, 0, 0.6);
}
/** 存档钩子注册。 */
globalThis.__hopperSerializer = () => serializeHoppers(hopperState);
function restoreHoppers(obj: unknown): void {
  const m = deserializeHoppers(obj);
  hopperState.clear();
  for (const [k, h] of m) hopperState.set(k, { ...h, cool: 0, locked: false });
}
globalThis.__hopperRestorer = restoreHoppers;
/* 方块销毁钩子（D2.3）：爆炸路径绕过 breakBlock → 漏斗侧表只增不减，内容物凭空消失。 */
registerBlockDestroyHook((x, y, z, id) => {
  if (!isHopper(id)) return;
  for (const d of dropHopperContents(x, y, z)) {
    for (let i = 0; i < d.count; i++) spawnDrop(x + 0.5, y + 0.4, z + 0.5, d.type, 0, 0, 0.6);
  }
});
/** 供 autotest 读取内容槽。 */
export function hopperSlotsForTest(x: number, y: number, z: number): Array<{ type: number; count: number } | null> {
  return hopperState.get(hkeyOf(x, y, z))?.slots ?? [];
}
