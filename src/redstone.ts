/* 我的世界 — 网页版
 * 红石 I（Day11）运行时调度：世界改动 → 队列 → 帧内按预算重算网络。
 * 纯逻辑（网络洪泛 / 强度 BFS / 元件目标状态）在 redstone_rules.ts（零 world 依赖，
 * 供 node 直跑的契约测试使用）；本文件只做世界读写、按钮计时与振荡节流。
 */
import {
  LEVER, BUTTON_WOOD, BUTTON_STONE,
  isRedstonePart, isLever, isButton, RS_LAMP_LIT, RS_LAMP, RS_TORCH, RS_TORCH_OFF, TNT, NOTE_BLOCK, DOOR_IRON_OPEN, rsSourcePower, OPAQUE,
  leverToggled, buttonPressed, buttonReleased,
  // R57 附着方向编码（ext 858-887）：基础 ID 重编码 / 依附弹出 / 按钮计时与弹起按变体族判定
  LEVER_WALL_BASE, BUTTON_WOOD_WALL_BASE, BUTTON_STONE_WALL_BASE,
  isAttachVariant, attachVariantId, attachFaceOf, attachFaceForDir,
  isButtonWood, isButtonWoodOn, isButtonStoneOn,
  isRepeater, repeaterDir, repeaterDelay, repeaterId, REPEATER_SECONDS_PER_TICK,
  isComparator, comparatorDir, comparatorSubtract, comparatorId,
  isChest, isFurnace, isHopper, BREWING_STAND, maxStackFor, isFrame, isComposter, composterLevelOf,
  isDispenser, isDropper,
  isPiston, pistonDir, PISTON_DIRS,
  isBell, JUKEBOX,
  isRsTorchWall, rsTorchWallFace, RS_TORCH_WALL_DIRS, torchSupportOf, rsTorchLit, // 第13波：红石火把墙面附着 / 烧毁判定
  isCopperBulb, copperBulbToggled, copperBulbLit, isLectern, isCrafter, // 第14波：铜灯上升沿/比较器读数 / 讲台比较器 / 合成器
} from './blocks';
import { lecternSignalAt } from './lectern'; // 第14波：讲台页号读数（轻依赖：world/blocks）
import { getBlock, setBlock } from './world';
import type { RsCell } from './redstone_rules';
import { igniteTnt } from './tnt';
import { playNoteBlock, ringBell, jukeboxIsPlaying } from './notes';
import { achvIronDoor } from './achievements';
import { player } from './player';
import { mobs } from './entities';
import { isPlate, platePressed, isWeightedPlate, isHeavyWeightedPlate, weightedPlatePressed, weightedPlateSignal } from './blocks';
import {
  NEIGHBORS, NET_LIMIT, MAX_PASSES, CLOCK_GUARD_SECONDS, BUTTON_SECONDS_WOOD, BUTTON_SECONDS_STONE,
  rsKey, rsUnkey, collectNetwork, computeWirePower, computeAnalog, resolveStates, repeaterInputPowered,
  comparatorBack, blockPowered, mechanismPowered, attachFaceForPlacement,
} from './redstone_rules';
import { chestContents, chestPartner } from './chest';
import { frameContents, frameRotation } from './frames';
import { hopperContentsAt } from './hopper';
import { slotsSignal, frameSignal, JUKEBOX_PLAYING_SIGNAL } from './comparator_readings';
import { noteLightningRod, onChunkUnload } from './lightning_rod';
import { furnaceState } from './furnace';
import { brewState } from './brew';
import { notifyDispenserPower } from './dispenser';
import { notifyHopperPower } from './hopper';
import { composterComparatorSignal } from './rules/agri_rules';

const pending = new Set<number>();
/** 已登记的压力板（放置/重算时发现 → 实体检测集合）。 */
const plateCells = new Set<number>();
/** R41 踩踏检测修复：plateCells 此前从未被填充（全项目无 .add），updatePlates 是死代码——
 *  压力板踩踏从不切换 ON/OFF，也没有供电语义（不在 rsSourcePower/isRedstonePart）。
 *  改为「实体所站格 → 查压力板」的反向检测（O(实体数)，免全表扫描）：
 *  板 OFF 且有实体 → 切 ON；板 ON 且无实体 → 切 OFF；切换经 setBlock → notifyRedstone 入网络。
 *  R79：测重板（ext 957-960）入同一通道——踩踏切换共用，强度计数走 weightedLevels。 */
function plateTouch(px: number, py: number, pz: number): void {
  const x = Math.floor(px), y = Math.floor(py), z = Math.floor(pz);
  const t = getBlock(x, y, z);
  if (!isPlate(t) && !isWeightedPlate(t)) return;
  if (rsSourcePower(t) > 0) return; // OFF 板 + 有实体 → 按下
  setBlock(x, y, z, isWeightedPlate(t) ? weightedPlatePressed(t) : platePressed(t));
  const k = rsKey(x, y, z);
  if (k >= 0) { plateCells.add(k); pending.add(k); }
  redstoneStats.changes++;
}
/** R79 测重板模拟强度侧表（key = rsKey → 0-15；经 __mcWeightedPlateLevels 供
 *  redstone_ext.analogLevelAt 注入线 BFS 种子——官方 /w/Weighted_Pressure_Plate：
 *  轻质信号 = 实体数、重质 = ceil(实体数/10)，上限 15）。 */
const weightedLevels = new Map<number, number>();
/** R79 测重板上一帧实体计数（变化检测：计数不变不打扰网络）。 */
const weightedCounts = new Map<number, number>();
(globalThis as Record<string, unknown>).__mcWeightedPlateLevels = (x: number, y: number, z: number): number => {
  const k = rsKey(x, y, z);
  return weightedLevels.get(k) ?? 0;
};
/** 测重板格踩踏实体数（玩家脚/躯干两格 + 生物脚部，同 u8 板占用判定口径）。 */
function weightedCellCount(x: number, y: number, z: number): number {
  const inCell = (a: number, b: number, c: number) => Math.floor(a) === x && Math.floor(b) === y && Math.floor(c) === z;
  let n = 0;
  if (inCell(player.pos.x, player.pos.y + 0.1, player.pos.z) || inCell(player.pos.x, player.pos.y + 1.1, player.pos.z)) n++;
  for (const m of mobs) if (m.dying === undefined && inCell(m.pos.x, m.pos.y, m.pos.z)) n++;
  return n;
}
function updatePlates(dt: number): void {
  // 已按下的板：实体离开 → 弹起（pending 入邻接网络重算）
  if (plateCells.size) {
    for (const k of [...plateCells]) {
      const [x, y, z] = rsUnkey(k);
      const t = getBlock(x, y, z);
      if (!isPlate(t) && !isWeightedPlate(t)) { plateCells.delete(k); weightedLevels.delete(k); weightedCounts.delete(k); continue; }
      const occupied = (a: number, b: number, c: number) => Math.floor(a) === x && Math.floor(b) === y && Math.floor(c) === z;
      let held = occupied(player.pos.x, player.pos.y + 0.1, player.pos.z) || occupied(player.pos.x, player.pos.y + 1.1, player.pos.z);
      if (!held) for (const m of mobs) { if (m.dying === undefined && occupied(m.pos.x, m.pos.y, m.pos.z)) { held = true; break; } }
      if (isWeightedPlate(t)) {
        // R79 测重板：计数式（官方 10 game tick 刷新周期近似为逐帧差分——计数变化才动网络）
        const count = weightedCellCount(x, y, z);
        if (count <= 0) { // 无实体 → OFF（官方信号 0）
          setBlock(x, y, z, weightedPlatePressed(t));
          weightedLevels.delete(k); weightedCounts.delete(k);
          plateCells.delete(k); pending.add(k); redstoneStats.changes++;
        } else {
          const level = weightedPlateSignal(count, isHeavyWeightedPlate(t));
          if (level !== (weightedLevels.get(k) ?? 0)) { // 强度变化 → 重算（模拟强度种子更新）
            weightedLevels.set(k, level);
            pending.add(k); redstoneStats.changes++;
          }
          weightedCounts.set(k, count);
        }
        continue;
      }
      if (!held) { setBlock(x, y, z, platePressed(getBlock(x, y, z))); plateCells.delete(k); pending.add(k); redstoneStats.changes++; }
    }
  }
  // 玩家脚部与躯干两格 + 生物脚部：踩到 OFF 板 → 按下（u8 板与 R79 测重板同通道）
  plateTouch(player.pos.x, player.pos.y + 0.1, player.pos.z);
  plateTouch(player.pos.x, player.pos.y + 1.1, player.pos.z);
  for (const m of mobs) {
    if (m.dying !== undefined) continue;
    plateTouch(m.pos.x, m.pos.y, m.pos.z);
  }
}
let applying = false;
let clockGuard = 0;
/** 按下中的按钮 → 剩余秒数。 */
const buttonTimers = new Map<number, number>();
/** 钟的上一次供能态（第13波：rising edge 鸣响，官方 Bell 被红石供能时响一次）。 */
const bellPowered = new Map<number, boolean>();
/** 铜灯上一次供能态（第14波：官方 Copper Bulb 每个上升沿切换亮/灭）。 */
const bulbPowered = new Map<number, boolean>();
/** 铜灯/钟边沿表的区块索引：卸载时按桶清理（O(桶大小)），不做全表扫描（性能守则：卸载热路径禁线性扫）。 */
const bulbChunkKeys = new Map<number, Set<number>>();
const bellChunkKeys = new Map<number, Set<number>>();
const chunkKeyOfCell = (x: number, z: number): number => (((x >> 4) & 0xffff) << 16) | ((z >> 4) & 0xffff);
function noteEdgeKey(bucket: Map<number, Set<number>>, x: number, z: number, k: number): void {
  const ck = chunkKeyOfCell(x, z);
  let s = bucket.get(ck);
  if (!s) { s = new Set(); bucket.set(ck, s); }
  s.add(k);
}
/** 区块卸载：清铜灯/钟边沿键（避免键永久累积与重载后「首次观察」误判成上升沿）。 */
function unregisterBulbChunk(cx: number, cz: number): void {
  const ck = ((cx & 0xffff) << 16) | (cz & 0xffff);
  const b = bulbChunkKeys.get(ck);
  if (b) { for (const k of b) bulbPowered.delete(k); bulbChunkKeys.delete(ck); }
  const e = bellChunkKeys.get(ck);
  if (e) { for (const k of e) bellPowered.delete(k); bellChunkKeys.delete(ck); }
}
onChunkUnload(unregisterBulbChunk);
/** 红石时钟（秒；官方 60 game ticks = 3s 的烧毁窗口计时基准）。 */
let rsClock = 0;
/** 红石火把最近熄灭时刻（官方 Redstone Torch burnout：60 ticks 内熄灭 8 次 → 烧毁消失）。 */
const torchOffTimes = new Map<number, number[]>();
/** 灯熄灭延迟队列（官方 Redstone Lamp：点亮瞬时、熄灭 4 tick = 0.2s 延迟）→ 到期时刻。 */
const lampOffQueue = new Map<number, number>();
/** 中继器延迟队列（官方 1-4 红石刻 = 0.1-0.4s）：键 → 到期时刻。到期时**重新采样输入**再落状态
 *  （官方语义：延迟结束时刻的输入决定输出，中途翻转不会提前生效）。 */
const repeaterQueue = new Map<number, number>();
/** 比较器延迟队列（D434，官方 1 红石刻 = 0.1s）：键 → 到期时刻。到期时重新采样输出强度再落状态。 */
const comparatorQueue = new Map<number, number>();
/** 背面读容器的比较器（D434 运行时发现 → 0.25s 轮询重采样）。官方在容器变更事件时更新，
 *  本项目容器变更点分散（箱子/熔炉/酿造台 20+ 处），统一轮询近似，边界见日志。 */
const containerComparators = new Set<number>();
let containerPollT = 0;
/** world.isChunkDataLoaded 经 globalThis 钩子取用（world.ts 注册）。不在此新增 world 命名导入：
 *  node 契约以桩模块替换 world，多一个导出名就会让整批契约打包失败。
 *  钩子缺失（桩世界/旧调用方）时按「已加载」处理，退化为引入门控前的行为。 */
function chunkDataLoaded(cx: number, cz: number): boolean {
  const fn = (globalThis as Record<string, unknown>).__mcChunkDataLoaded as
    ((cx: number, cz: number) => boolean) | undefined;
  return fn ? fn(cx, cz) : true;
}
/** 诊断计数（autotest / 长测可读）。 */
export const redstoneStats = { updates: 0, changes: 0, passes: 0, overflow: 0, oscillations: 0, burnouts: 0 };
globalThis.__mcRedstone = redstoneStats;

/* ============================================================
   R57 拉杆/按钮附着方向编码（setBlock 后处理钩子）
============================================================ */
/** BUD 方块更新检测边界（R57 评估记录，按任务预案跳过）：notifyRedstone 对**任意**方块更新
 *  事件已登记 6 邻全部红石元件（下方主分支），观察者（BUD 等价物，observer.ts 朝向侧表 +
 *  OBSERVER_ON 输出）作为红石元件天然被覆盖——「特定位置注册 BUD 感知」的监听表在现有
 *  消费者（活塞/发射器/漏斗/观察者均已走邻接更新路径）之外无注册方，新增 BUD_POWER 注册表
 *  会是死代码。留待出现「非邻接/非红石元件的更新消费者」时再落地。 */
/** ① 基础拉杆/按钮落格 → attachFaceForPlacement 探测附着面：非地面（face 0）→ 重编码为
 *  ext 附着变体（墙面/天花板）。参照 R48 ignitePortal 的白名单外接线模式——interaction 的
 *  放置闸门（红石元件仅顶面 hit.fy===1）不在 R57 文件白名单内，钩子对任何 setBlock 路径
 *  生效（命令/后续交互层解锁墙面放置时无需再改本模块）。地面附着保持基础 ID（零迁移），
 *  无支撑悬浮同样保持（边界：依附弹出只按变体面判定，悬浮基础件不弹）。 */
let reencoding = false;
function reencodeAttachment(x: number, y: number, z: number, t: number): void {
  if (reencoding) return;
  if (t !== LEVER && t !== BUTTON_WOOD && t !== BUTTON_STONE) return;
  const face = attachFaceForPlacement(getBlock, x, y, z);
  if (face === 0) return;
  const base = t === LEVER ? LEVER_WALL_BASE : t === BUTTON_WOOD ? BUTTON_WOOD_WALL_BASE : BUTTON_STONE_WALL_BASE;
  reencoding = true;
  setBlock(x, y, z, attachVariantId(base, face, false));
  reencoding = false;
}
/** ② 支撑被挖 → 附着在该格上的墙面/天花板变体连带消失。world.setBlock 的 u8 依附级联只查
 *  「上方 isRedstoneDetail」（ext 变体数据区为 AIR 读不到，且变体挂在侧面/底面）——这里按
 *  变体编码面反查补齐。地面附着的旧路径（基础 ID）由 world.setBlock 既有级联覆盖，不重复。 */
function popDetachedVariants(x: number, y: number, z: number): void {
  for (const [dx, dy, dz] of NEIGHBORS) {
    const face = attachFaceForDir(-dx, -dy, -dz);
    if (face === 0) continue; // -y 地面方向无变体（基础 ID 走 world.setBlock 级联）
    const nx = x + dx, ny = y + dy, nz = z + dz;
    const nt = getBlock(nx, ny, nz);
    if (!isAttachVariant(nt) || attachFaceOf(nt) !== face) continue;
    if (!isLever(nt) && !isButton(nt)) continue;
    setBlock(nx, ny, nz, 0); // → 递归 notifyRedstone → 邻接网络重算
  }
  // 第13波：墙面红石火把依附在本格侧面 → 支撑破坏连带移除
  for (let face = 2; face <= 5; face++) {
    const [dx, dz] = RS_TORCH_WALL_DIRS[face - 2]!;
    const tx = x + dx, tz = z + dz;
    const nt = getBlock(tx, y, tz);
    // 支撑在 (x,y,z) → 火把编码面 = 火把格指向回支撑的方向
    if (isRsTorchWall(nt) && rsTorchWallFace(nt) === attachFaceForDir(-dx, 0, -dz)) setBlock(tx, y, tz, 0);
  }
}

/** 世界改动钩子（world.setBlock 调用）：只登记红石相关格的网络重算。 */
export function notifyRedstone(x: number, y: number, z: number, old: number, t: number): void {
  // 第14波：铜灯供能边沿表随方块移除清理（避免同坐标重放继承旧边沿/键长期累积）
  if (isCopperBulb(old) && !isCopperBulb(t)) bulbPowered.delete(rsKey(x, y, z));
  // 第13波：钟供能边沿表同口径清理（否则同坐标重放的新钟继承旧 true 边沿，首个供能沿不响铃）
  if (isBell(old) && !isBell(t)) bellPowered.delete(rsKey(x, y, z));
  // 第13波：避雷针登记（放置/破坏/ON⇄OFF）；静态 ext 批置脏（栅栏邻接/活板门/钟等几何随状态重建）
  noteLightningRod(x, y, z, t);
  (globalThis as { __mcMarkDecoBatchDirty?: (x: number, y: number, z: number) => void }).__mcMarkDecoBatchDirty?.(x, y, z);
  reencodeAttachment(x, y, z, t); // R57 ①：基础拉杆/按钮按支撑面重编码（先于登记，变体格自登记）
  if (t === 0) popDetachedVariants(x, y, z); // R57 ②：支撑破坏 → 附着变体连带消失
  if (!isRedstonePart(old) && !isRedstonePart(t)) {
    // 普通方块也可能改变邻近元件的依附/供电（例如挖掉线下面的方块）——登记 6 邻
    for (const [dx, dy, dz] of NEIGHBORS) {
      if (isRedstonePart(getBlock(x + dx, y + dy, z + dz))) { pending.add(rsKey(x + dx, y + dy, z + dz)); }
    }
    if (isRedstonePart(getBlock(x, y + 1, z))) pending.add(rsKey(x, y + 1, z));
    return;
  }
  const k = rsKey(x, y, z);
  if (k >= 0) pending.add(k);
  for (const [dx, dy, dz] of NEIGHBORS) {
    const nk = rsKey(x + dx, y + dy, z + dz);
    if (nk >= 0 && isRedstonePart(getBlock(x + dx, y + dy, z + dz))) pending.add(nk);
  }
  // R41：电源态翻转（压力板/拉杆/按钮 ON⇄OFF、红石块放/挖）→ 强充能块另一侧的元件也要重算
  //（隔块桥接的灭向传播：线隔着石头看不到板熄灭，否则亮后永不熄灭）
  if (rsSourcePower(old) !== rsSourcePower(t)) {
    for (const [dx, dy, dz] of NEIGHBORS) {
      const bt2 = getBlock(x + dx, y + dy, z + dz);
      if (bt2 <= 0 || bt2 > 255 || OPAQUE[bt2] !== 1) continue;
      for (const [ex, ey, ez] of NEIGHBORS) {
        const k2 = rsKey(x + dx + ex, y + dy + ey, z + dz + ez);
        if (k2 >= 0 && isRedstonePart(getBlock(x + dx + ex, y + dy + ey, z + dz + ez))) pending.add(k2);
      }
    }
  }
}

/** 比较器容量信号（D434，官方 /w/Redstone_Comparator：signal = floor(1 + 占用率 × 14)，空容器 0；
 *  非可读方块 → -1）。占用率按每槽 count / maxStackFor 折算（官方「不可堆叠物品按满格 64 计」
 *  与本项目 maxStackFor=1 等价）；大箱两半合并读。
 *  R75+R76 契约确认：公式行为级锁定于 r75_r76.ts——经 __mcComparatorLevel 断言箱容量 27/27→15、
 *  14/27→8（floor(1 + 占用率 × 14)）、空→0，走真实 containerFillAt → computeAnalog → 落表全链。 */
function containerFillAt(x: number, y: number, z: number): number {
  const ckey = (px: number, py: number, pz: number) => px + ',' + py + ',' + pz;
  const b = getBlock(x, y, z);
  if (isChest(b)) {
    const self = chestContents.get(ckey(x, y, z));
    const partner = chestPartner(x, y, z, b);
    let sum = 0, slots = 27;
    if (self) for (const s of self) if (s) sum += s.count / maxStackFor(s.type);
    if (partner) {
      slots = 54;
      const parr = chestContents.get(ckey(partner[0], partner[1], partner[2]));
      if (parr) for (const s of parr) if (s) sum += s.count / maxStackFor(s.type);
    }
    if (!self && !partner) return 0;
    return sum <= 0 ? 0 : Math.floor(1 + (sum / slots) * 14);
  }
  if (isFurnace(b)) {
    const st = furnaceState.get(ckey(x, y, z));
    if (!st) return 0;
    const sum = (st.i ? st.i.count / maxStackFor(st.i.type) : 0)
      + (st.f ? st.f.count / maxStackFor(st.f.type) : 0)
      + (st.o ? st.o.count / maxStackFor(st.o.type) : 0);
    return sum <= 0 ? 0 : Math.floor(1 + (sum / 3) * 14);
  }
  if (isFrame(b)) {
    // 展示框（D457；第13波补全）：空 0、有物品 = 旋转档 0..7 + 1（官方 1-8 分级）
    return frameSignal(frameContents.get(ckey(x, y, z)) ?? 0, frameRotation(x, y, z));
  }
  if (isHopper(b)) {
    // 第13波：漏斗 5 格容量读数（官方 /w/Hopper 同容器公式）
    return slotsSignal(hopperContentsAt(x, y, z), maxStackFor);
  }
  if (b === JUKEBOX) {
    // 第13波：唱片机播放中输出 1（官方 /w/Jukebox；无唱片/已停止 0）
    return jukeboxIsPlaying() ? JUKEBOX_PLAYING_SIGNAL : 0;
  }
  if (b === BREWING_STAND) {
    const st = brewState.get(ckey(x, y, z));
    if (!st) return 0;
    let sum = 0;
    for (const bt of st.b) if (bt) sum += 1; // 瓶位上限 1，占用即满
    if (st.i) sum += st.i.count / maxStackFor(st.i.type);
    if (st.f) sum += st.f.count / maxStackFor(st.f.type);
    return sum <= 0 ? 0 : Math.floor(1 + (sum / 5) * 14);
  }
  if (isComposter(b)) {
    // R85 官方 /w/Composter：比较器输出 = 填充层数 0-7（不按容量比例放大）
    return composterComparatorSignal(composterLevelOf(b));
  }
  if (isLectern(b)) {
    // 第14波 官方 /w/Lectern：比较器输出 = 当前页号（1-15）；无书 0
    return lecternSignalAt(x, y, z);
  }
  if (isCopperBulb(b)) {
    // 第14波 官方 /w/Copper_Bulb：比较器读取亮/灭 → 15 / 0
    return copperBulbLit(b) ? 15 : 0;
  }
  if (isCrafter(b)) {
    // 第14波 官方 /w/Crafter：比较器输出 = 9 格容量读数（crafter.ts 全局钩子，避免重依赖进契约桩）
    const hook = (globalThis as { __mcCrafterFill?: (x: number, y: number, z: number) => number }).__mcCrafterFill;
    return hook ? hook(x, y, z) : 0;
  }
  return -1;
}

/** 红石 V（D613）运行时钩子：模拟电源强度（探测器/目标方块）与活塞供能通知。
 *  经 globalThis 注入（redstone_ext.ts 注册），避免把渲染链拉进契约桩。 */
type AnalogHook = (x: number, y: number, z: number, t: number) => number;
type PistonHook = (x: number, y: number, z: number, powered: boolean) => void;
/** 第14波：合成器供能通知（crafter.ts 注册；同活塞钩子模式，避免 redstone → crafting 重依赖）。 */
type CrafterHook = (x: number, y: number, z: number, t: number, powered: boolean) => void;
/** R71 比较器输出强度侧表写入钩子（redstone_ext 注册）：x/y/z + 0-15 输出强度。 */
type ComparatorLevelHook = (x: number, y: number, z: number, level: number) => void;
const g = globalThis as { __mcAnalogLevel?: AnalogHook; __mcNotifyPistonPower?: PistonHook; __mcComparatorLevel?: ComparatorLevelHook; __mcNotifyCrafterPower?: CrafterHook };
const analogSource = (c: RsCell): number => (g.__mcAnalogLevel ? g.__mcAnalogLevel(c.x, c.y, c.z, c.t) : 0);

/** 重算单个网络（最多 MAX_PASSES 轮，直到火把/灯状态稳定）。返回是否发生变化。 */
function recomputeAt(sx: number, sy: number, sz: number): boolean {
  if (applying) return false;
  applying = true;
  let changed = false;
  let unstable = false;
  /** 最后一轮的网元快照：消费者（发射器/漏斗/活塞）在循环外统一通知——
   *  否则「只有供能变化、没有任何方块状态变更」的网络（如红石块直接给活塞供电）
   *  会在 `if (!changes.length) break` 处提前退出，消费者永远收不到通知。 */
  let lastCells: readonly RsCell[] = [];
  let lastPower: ReadonlyMap<number, number> = new Map();
  let lastCompOut: ReadonlyMap<number, number> = new Map();
  let lastStrong: ReadonlySet<number> = new Set();
  try {
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      redstoneStats.passes++;
      unstable = false;
      const cells = collectNetwork(getBlock, sx, sy, sz);
      if (!cells.length) break;
      const { power, compOut, strong } = computeAnalog(getBlock, cells, containerFillAt, analogSource);
      lastCells = cells; lastPower = power; lastCompOut = compOut; lastStrong = strong;
      // 背面是可读容器的比较器 → 登记轮询（容器内容变化无方块更新事件）
      for (const c of cells) {
        if (!isComparator(c.t)) continue;
        const [bx, by, bz] = comparatorBack(c.t, c.x, c.y, c.z);
        if (containerFillAt(bx, by, bz) >= 0) containerComparators.add(c.k);
      }
      const changes = resolveStates(getBlock, cells, power, compOut, strong);
      // 按下中的按钮登记计时（含读档后恢复的按下态：无计时则补满；R57 起含附着变体）
      for (const c of cells) {
        if (isButtonWoodOn(c.t)) { if (!buttonTimers.has(c.k)) buttonTimers.set(c.k, BUTTON_SECONDS_WOOD); }
        else if (isButtonStoneOn(c.t)) { if (!buttonTimers.has(c.k)) buttonTimers.set(c.k, BUTTON_SECONDS_STONE); }
        else if (buttonTimers.has(c.k)) buttonTimers.delete(c.k);
      }
      if (!changes.length) break;
      let applied = 0;
      for (const ch of changes) {
        // 灯熄灭延迟（D97：官方 Redstone Lamp 点亮瞬时、熄灭 4 tick 延迟）→ 排队到期再落
        if (ch.from === RS_LAMP_LIT && ch.to === RS_LAMP) { lampOffQueue.set(rsKey(ch.x, ch.y, ch.z), rsClock + 0.2); continue; }
        // 中继器延迟（D433）：按延迟档排队，到期时重新采样输入（见 updateRedstone）
        if (isRepeater(ch.from) && isRepeater(ch.to)) {
          const rk = rsKey(ch.x, ch.y, ch.z);
          if (!repeaterQueue.has(rk)) repeaterQueue.set(rk, rsClock + repeaterDelay(ch.to) * REPEATER_SECONDS_PER_TICK);
          continue;
        }
        // 比较器输出态切换（D434）：官方 1 红石刻（0.1s）延迟，到期重新采样
        if (isComparator(ch.from) && isComparator(ch.to)) {
          const rk = rsKey(ch.x, ch.y, ch.z);
          if (!comparatorQueue.has(rk)) comparatorQueue.set(rk, rsClock + REPEATER_SECONDS_PER_TICK);
          continue;
        }
        setBlock(ch.x, ch.y, ch.z, ch.to);
        applied++;
        redstoneStats.changes++;
        // 火把烧毁（D97：官方 Redstone Torch —— 60 game ticks（3s）内熄灭 8 次即烧毁消失）
        // 第13波：墙面变体同族判定（rsTorchLit 覆盖站立/墙面）
        if (rsTorchLit(ch.from) && !rsTorchLit(ch.to)) {
          const k = rsKey(ch.x, ch.y, ch.z);
          const list = (torchOffTimes.get(k) ?? []).filter(t => rsClock - t < 3);
          list.push(rsClock);
          if (list.length >= 8) {
            torchOffTimes.delete(k);
            setBlock(ch.x, ch.y, ch.z, 0);
            redstoneStats.burnouts++;
            continue;
          }
          torchOffTimes.set(k, list);
        }
      }
      for (const ch of changes) { if (ch.to === DOOR_IRON_OPEN) achvIronDoor(); }
      if (!applied) break; // 本轮只有延迟中的变更 → 网络已稳定，不再空转
      changed = true;
      unstable = pass === MAX_PASSES - 1; // 最后一轮仍在变 → 视为振荡（火把钟）
      // TNT 红石点火（D31）+ 音符盒触发（D46，供电沿发声；音高由 Y 位置近似官方调音）
      for (const c of cells) {
        if (rsSourcePower(c.t) > 0 || c.t === RS_LAMP_LIT || (power.get(c.k) || 0) > 0 || (compOut.get(c.k) || 0) > 0) {
          for (const [dx, dy, dz] of NEIGHBORS) {
            const nb = getBlock(c.x + dx, c.y + dy, c.z + dz);
            if (nb === TNT) igniteTnt(c.x + dx, c.y + dy, c.z + dz);
            else if (nb === NOTE_BLOCK) playNoteBlock(((c.y + dy) % 25) / 25, getBlock(c.x + dx, c.y + dy - 1, c.z + dz)); // D124：乐器音色按下方方块
          }
        }
      }
    }
    // 消费者通知（D444/D448/D613）：放在状态机循环之外——只有供能变化、没有任何方块状态变更的
    // 网络（红石块直接给活塞/发射器供电）不会进入上面的 changes 分支，循环内通知会漏掉。
    // 三者都是边沿/电平语义（notifyDispenserPower 内部做上升沿判定），重复调用安全。
    const consider = (nx: number, ny: number, nz: number) => {
      const nb = getBlock(nx, ny, nz);
      if (isDispenser(nb) || isDropper(nb)) {
        // 第14波：发射器/投掷器同受官方 QC（mechanismPowered = 直接供能 + 头顶 QC）
        notifyDispenserPower(nx, ny, nz, nb, mechanismPowered(getBlock, lastPower, nx, ny, nz, null, lastCompOut, lastStrong));
      } else if (nb === 181) {
        notifyHopperPower(nx, ny, nz, blockPowered(getBlock, lastPower, nx, ny, nz, null, lastCompOut, lastStrong)); // 漏斗供能锁定（D448）
      } else if (isPiston(nb)) {
        // 活塞（D613）：除头部方向外任意面可充能（官方）；供能变化 → 运行时排队伸缩
        const [hdx, hdy, hdz] = PISTON_DIRS[pistonDir(nb)] ?? PISTON_DIRS[0];
        // 第14波：活塞 QC 完整语义（官方头顶准连接性 + R47 斜下指向线先例）
        g.__mcNotifyPistonPower?.(nx, ny, nz, mechanismPowered(getBlock, lastPower, nx, ny, nz, [nx + hdx, ny + hdy, nz + hdz], lastCompOut, lastStrong));
      } else if (isCopperBulb(nb)) {
        // 第14波 铜灯：每个供能上升沿切换亮/灭（官方 Copper Bulb，非电平跟随）
        const bk = rsKey(nx, ny, nz);
        const powered = blockPowered(getBlock, lastPower, nx, ny, nz, null, lastCompOut, lastStrong);
        // 首次观察（读档/新放置）只记录电平、不补一次切换（否则读档时亮灯会被误关）
        const prevBulb = bulbPowered.get(bk);
        if (prevBulb !== undefined && powered && !prevBulb) {
          setBlock(nx, ny, nz, copperBulbToggled(nb));
          pending.add(bk);
          redstoneStats.changes++;
        }
        bulbPowered.set(bk, powered);
        noteEdgeKey(bulbChunkKeys, nx, nz, bk);
      } else if (isCrafter(nb)) {
        // 第14波 合成器：上升沿合成一次（crafter.ts 全局钩子，内部做边沿判定）
        const powered = mechanismPowered(getBlock, lastPower, nx, ny, nz, null, lastCompOut, lastStrong);
        g.__mcNotifyCrafterPower?.(nx, ny, nz, nb, powered);
      } else if (isBell(nb)) {
        // 第13波：钟——供能上升沿鸣响（官方 Bell：被红石信号激活时响一次）
        const bk = rsKey(nx, ny, nz);
        const powered = blockPowered(getBlock, lastPower, nx, ny, nz, null, lastCompOut, lastStrong);
        if (powered && !bellPowered.get(bk)) ringBell(nx, ny, nz);
        bellPowered.set(bk, powered);
        noteEdgeKey(bellChunkKeys, nx, nz, bk);
      }
    };
    // R71 比较器输出强度刻度（渲染侧表）：输出强度 1-15 不进方块 ID（号段不足，ID 只编码
    // 通/断），重算后把网络内每个比较器的最新 compOut 写给 redstone_ext（globalThis 钩子，
    // 同 __mcNotifyPistonPower 模式）——渲染层按 comparatorOutputColor 调制输出端刻度色。
    for (const c of lastCells) {
      if (!isComparator(c.t)) continue;
      g.__mcComparatorLevel?.(c.x, c.y, c.z, lastCompOut.get(c.k) || 0);
    }
    for (const c of lastCells) {
      consider(c.x, c.y, c.z); // 断电后网络里可能只剩消费者自身（红石块被挖掉）
      for (const [dx, dy, dz] of NEIGHBORS) consider(c.x + dx, c.y + dy, c.z + dz);
    }
  } finally {
    applying = false;
  }
  // 振荡（如火把反相器自馈）时按官方 1 红石刻节流，避免逐帧翻转
  if (unstable) { clockGuard = CLOCK_GUARD_SECONDS; redstoneStats.oscillations++; }
  redstoneStats.updates++;
  return changed;
}

/** 每帧推进：按钮计时 + 待处理网络（预算 MAX_UPDATES_PER_FRAME 个网络）。 */
const MAX_UPDATES_PER_FRAME = 8;
export function updateRedstone(dt: number): void {
  rsClock += dt;
  updatePlates(dt);
  // 容器读数比较器轮询（D434）：0.25s 重新入队，走统一网络重算；不再读容器则注销
  containerPollT -= dt;
  if (containerPollT <= 0 && containerComparators.size) {
    containerPollT = 0.25;
    for (const k of containerComparators) {
      const [x, y, z] = rsUnkey(k);
      // 未加载区块：跳过但保留登记（不 delete）。getBlock 对 data=null 的区块会同步重建
      // （噪声 + 盖章 + computeTops + 作物扫描），远处残留比较器每 0.25s 触发一次即可击穿预算；
      // 玩家回到附近后区块加载，本条登记自然恢复轮询。
      if (!chunkDataLoaded(x >> 4, z >> 4)) continue;
      const t = getBlock(x, y, z);
      if (!isComparator(t)) { containerComparators.delete(k); continue; }
      const [bx, by, bz] = comparatorBack(t, x, y, z);
      // 容器背面格同判（跨区块边界的比较器）：未加载时同样不得读格，否则 containerFillAt
      // 会读到 AIR 而注销登记。
      if (!chunkDataLoaded(bx >> 4, bz >> 4)) continue;
      if (containerFillAt(bx, by, bz) < 0) { containerComparators.delete(k); pending.add(k); continue; }
      pending.add(k);
    }
  }
  // 灯熄灭延迟到期（D97）：落方块并触发邻接重算
  if (lampOffQueue.size) {
    for (const [k, due] of lampOffQueue) {
      if (rsClock < due) continue;
      lampOffQueue.delete(k);
      const [x, y, z] = rsUnkey(k);
      if (getBlock(x, y, z) === RS_LAMP_LIT) { setBlock(x, y, z, RS_LAMP); redstoneStats.changes++; pending.add(k); }
    }
  }
  // 中继器延迟到期：重新采样背面输入再落状态（官方：延迟结束时刻的输入决定输出）
  if (repeaterQueue.size) {
    for (const [k, due] of repeaterQueue) {
      if (rsClock < due) continue;
      repeaterQueue.delete(k);
      const [x, y, z] = rsUnkey(k);
      const t = getBlock(x, y, z);
      if (!isRepeater(t)) continue;
      const cells = collectNetwork(getBlock, x, y, z);
      const { power, compOut } = computeAnalog(getBlock, cells, containerFillAt, analogSource);
      const want = repeaterId(repeaterDir(t), repeaterDelay(t), repeaterInputPowered(getBlock, power, x, y, z, t, compOut));
      if (want !== t) { setBlock(x, y, z, want); redstoneStats.changes++; pending.add(k); }
    }
  }
  // 比较器延迟到期（D434）：重新采样输出强度再落状态（官方 1 红石刻）
  if (comparatorQueue.size) {
    for (const [k, due] of comparatorQueue) {
      if (rsClock < due) continue;
      comparatorQueue.delete(k);
      const [x, y, z] = rsUnkey(k);
      const t = getBlock(x, y, z);
      if (!isComparator(t)) continue;
      const cells = collectNetwork(getBlock, x, y, z);
      const { compOut } = computeAnalog(getBlock, cells, containerFillAt, analogSource);
      const want = comparatorId(comparatorDir(t), comparatorSubtract(t), (compOut.get(k) || 0) > 0);
      if (want !== t) { setBlock(x, y, z, want); redstoneStats.changes++; pending.add(k); }
    }
  }
  // 按钮计时
  if (buttonTimers.size) {
    for (const [k, left] of buttonTimers) {
      const next = left - dt;
      if (next > 0) { buttonTimers.set(k, next); continue; }
      buttonTimers.delete(k);
      const [x, y, z] = rsUnkey(k);
      const t = getBlock(x, y, z);
      if (isButton(t)) setBlock(x, y, z, buttonReleased(t)); // R57：附着变体同族翻转
    }
  }
  if (clockGuard > 0) { clockGuard = Math.max(0, clockGuard - dt); return; } // 振荡节流（红石刻）
  if (!pending.size) return;
  let budget = MAX_UPDATES_PER_FRAME;
  for (const k of pending) {
    if (budget-- <= 0) break;
    pending.delete(k);
    const [x, y, z] = rsUnkey(k);
    if (!isRedstonePart(getBlock(x, y, z))) continue;
    recomputeAt(x, y, z);
  }
  if (pending.size > NET_LIMIT) { pending.clear(); redstoneStats.overflow++; }
}

/* ============================================================
   交互辅助（interaction.ts 使用）
============================================================ */
/** 右键拉杆：切换开关，返回是否发生了切换。 */
export function toggleLever(x: number, y: number, z: number): boolean {
  const t = getBlock(x, y, z);
  if (!isLever(t)) return false;
  const next = leverToggled(t);
  setBlock(x, y, z, next);
  pending.add(rsKey(x, y, z));
  return true;
}
/** 右键按钮：按下并登记计时（已在按下态则不重复触发）。 */
export function pressButton(x: number, y: number, z: number): boolean {
  const t = getBlock(x, y, z);
  if (!isButton(t)) return false;
  const next = buttonPressed(t);
  if (next === t) return false;
  setBlock(x, y, z, next);
  buttonTimers.set(rsKey(x, y, z), isButtonWood(t) ? BUTTON_SECONDS_WOOD : BUTTON_SECONDS_STONE); // R57：附着变体按族计时
  pending.add(rsKey(x, y, z));
  return true;
}
/** 清空运行时状态（测试隔离用；不影响世界数据）。 */
export function resetRedstoneRuntime(): void {
  pending.clear();
  buttonTimers.clear();
  bellPowered.clear(); // 第13波：钟供能边沿
  bulbPowered.clear(); // 第14波：铜灯供能边沿
  weightedLevels.clear(); // R79 测重板模拟强度侧表
  weightedCounts.clear();
  torchOffTimes.clear();
  lampOffQueue.clear();
  repeaterQueue.clear();
  comparatorQueue.clear();
  containerComparators.clear();
  containerPollT = 0;
  applying = false;
  clockGuard = 0;
}
/** 待处理网络数（诊断）。 */
export const redstonePending = (): number => pending.size;
// 第14波：容器内容变化（合成器投料/合成/取回）无方块更新事件 → 由 crafter.ts 经此钩子登记重算
(globalThis as { __mcNotifyRedstone?: (x: number, y: number, z: number, old: number, t: number) => void }).__mcNotifyRedstone =
  (x: number, y: number, z: number, old: number, t: number) => notifyRedstone(x, y, z, old, t);
