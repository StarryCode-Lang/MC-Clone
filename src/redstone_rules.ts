/* 我的世界 — 网页版
 * 红石 I（Day11）纯规则层：能量传播 + 元件状态机（零 world 依赖，node 可直跑）。
 * 运行时调度（世界读写 / 按钮计时 / 振荡节流）在 redstone.ts。
 *
 * 官方依据（minecraft.wiki，Day11 抓取）：
 *   /w/Redstone_dust  —— 红石线最大强度 15，每经过一格衰减 1，强度 0 时不再传递；
 *                        「Redstone dust can be powered by … a redstone torch, lever, button …」；
 *                        线只能放在方块顶面（下方必须有支撑方块）。
 *   /w/Redstone_torch —— 亮度 7；作为电源输出 15；**其依附方块被充能时熄灭**（反相器/Torch inverter）；
 *                        熄灭状态不输出能量。
 *   /w/Lever          —— 输出 15；右键切换开关状态；只能附着在方块顶面/侧面。
 *   /w/Button         —— 输出 15；石质按钮按下 1 秒（20 游戏刻）、木质 1.5 秒（30 游戏刻）后自动弹起。
 *   /w/Redstone_Lamp  —— 被供能时点亮（方块光 15），失去供能立即熄灭（官方 Java 无延迟）。
 *
 * 本实现的状态编码：全部状态直接落在方块 ID 上（拉杆 LEVER/LEVER_ON、按钮 *_ON、火把亮/灭、
 * 灯亮/灭）—— 因此随 chunkEdits 自动持久化，不需要新增存档字段；代价是红石线本身不带强度，
 * 强度只在运行时 Map 里（重载后由网络重算恢复，与流体层级持久化的取舍不同，见日志边界）。
 *
 * 简化（文档化，与原版的已知差异）：
 *   - 线不做逐格朝向/形状（不区分十字、拐角、端点），统一渲染为顶面薄板；
 *   - 只支持「放在方块顶面」的元件，不支持贴墙拉杆/按钮/火把（官方可挂侧面）；
 *   - 不做原版的「弱充能/强充能」区分与方块间接充能（红石块、中继器、比较器均未实现）；
 *   - 网络重算范围 = 与被改动格连通的元件集合（上限 NET_LIMIT），不做跨区延迟调度。
 */
import {
  RS_TORCH, RS_TORCH_OFF, BUTTON_WOOD, BUTTON_WOOD_ON, BUTTON_STONE, BUTTON_STONE_ON,
  isRedstonePart, isRedstoneWire, isRedstoneTorch, isButton, isRedstoneLamp, isLever, isIronDoor, doorIronPowered,
  rsSourcePower, leverToggled, buttonPressed, buttonReleased, lampOf,
  isRepeater, repeaterDir, repeaterDelay, repeaterOn, repeaterId, REPEATER_DIRS,
} from './blocks';

/** 红石线最大强度（官方 15）。 */
export const WIRE_MAX = 15;
/** 单个红石网络的重算上限（防止病态电路拖垮一帧）。 */
export const NET_LIMIT = 4096;
/** 按钮按下时长（官方：石质 1s、木质 1.5s）。 */
export const BUTTON_SECONDS_WOOD = 1.5;
export const BUTTON_SECONDS_STONE = 1.0;
/** 单次网络重算的最大迭代轮数（火把反相可能改变供电 → 需要再算一轮）。 */
export const MAX_PASSES = 4;
/** 振荡节流：1 红石刻（0.1s），对应官方红石火把的 1 tick 延迟。 */
export const CLOCK_GUARD_SECONDS = 0.1;

/** 坐标 → 数值键（|x|,|z| ≤ 32767、0 ≤ y < 1024；范围外返回 -1）。 */
export function rsKey(x: number, y: number, z: number): number {
  if (x < -32768 || x > 32767 || z < -32768 || z > 32767 || y < 0 || y > 1023) return -1;
  return ((x + 32768) * 65536 + (z + 32768)) * 1024 + y;
}
export function rsUnkey(k: number): [number, number, number] {
  const y = k % 1024, rest = (k - y) / 1024;
  const z = (rest % 65536) - 32768, x = ((rest - (rest % 65536)) / 65536) - 32768;
  return [x, y, z];
}

export interface RsCell { x: number; y: number; z: number; t: number; k: number }
export type RsGet = (x: number, y: number, z: number) => number;

/** 与被改动格连通的红石元件集合（洪泛；不含空气/普通方块）。
 *  连通关系（官方 /w/Redstone_dust「Connectivity」的简化）：
 *    - 元件之间 6 邻直接相连；
 *    - 火把通过其**依附方块**（下方方块）与相邻元件相连：火把 T 的支撑 S = T−(0,1,0)，
 *      S 的 6 邻元件都属于同一网络 —— 否则「拉杆→线→方块→火把」的反相器无法被发现。 */
export function collectNetwork(get: RsGet, sx: number, sy: number, sz: number, limit = NET_LIMIT): RsCell[] {
  const start = get(sx, sy, sz);
  if (!isRedstonePart(start)) return [];
  const seen = new Set<number>();
  const out: RsCell[] = [];
  const stack: number[][] = [[sx, sy, sz]];
  while (stack.length && out.length < limit) {
    const [x, y, z] = stack.pop()!;
    const k = rsKey(x, y, z);
    if (k < 0 || seen.has(k)) continue;
    seen.add(k);
    const t = get(x, y, z);
    if (!isRedstonePart(t)) continue;
    out.push({ x, y, z, t, k });
    // 直接相邻
    stack.push([x + 1, y, z], [x - 1, y, z], [x, y + 1, z], [x, y - 1, z], [x, y, z + 1], [x, y, z - 1]);
    // 支撑方块关联：本格的邻居若是某火把的依附方块（火把在其上方）→ 纳入该火把
    for (const [dx, dy, dz] of NEIGHBORS) {
      if (isRedstoneTorch(get(x + dx, y + dy + 1, z + dz))) stack.push([x + dx, y + dy + 1, z + dz]);
    }
    // 本格是火把 → 其依附方块周围的元件也属于同一网络
    if (isRedstoneTorch(t)) {
      for (const [dx, dy, dz] of NEIGHBORS) {
        const bx = x + dx, by = y - 1 + dy, bz = z + dz;
        if (isRedstonePart(get(bx, by, bz))) stack.push([bx, by, bz]);
      }
    }
  }
  return out;
}

/** 红石线强度 BFS：电源 15 → 相邻线 15，之后每格 −1，最低 1（官方衰减规则）。 */
export function computeWirePower(get: RsGet, cells: readonly RsCell[]): Map<number, number> {
  const wire = new Set<number>();
  for (const c of cells) if (isRedstoneWire(c.t)) wire.add(c.k);
  const power = new Map<number, number>();
  if (!wire.size) return power;
  const queue: Array<{ k: number; level: number }> = [];
  for (const c of cells) {
    if (isRepeater(c.t)) {
      // 中继器：只向正面（输出端）的线注满强度（官方单向二极管）
      if (!repeaterOn(c.t)) continue;
      const [fx, fy, fz] = repeaterFront(c.t, c.x, c.y, c.z);
      const fk = rsKey(fx, fy, fz);
      if (fk >= 0 && wire.has(fk)) queue.push({ k: fk, level: WIRE_MAX });
      continue;
    }
    if (rsSourcePower(c.t) <= 0) continue;
    for (const [dx, dy, dz] of NEIGHBORS) {
      const nk = rsKey(c.x + dx, c.y + dy, c.z + dz);
      if (nk >= 0 && wire.has(nk)) queue.push({ k: nk, level: WIRE_MAX });
    }
  }
  // 线性扫描队列（网络规模小，避免排序开销）
  for (let i = 0; i < queue.length; i++) {
    const { k, level } = queue[i];
    const cur = power.get(k) || 0;
    if (level <= cur) continue;
    power.set(k, level);
    if (level <= 1) continue;
    const [x, y, z] = rsUnkey(k);
    for (const [dx, dy, dz] of NEIGHBORS) {
      const nk = rsKey(x + dx, y + dy, z + dz);
      if (nk >= 0 && wire.has(nk)) queue.push({ k: nk, level: level - 1 });
    }
  }
  return power;
}

export const NEIGHBORS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];

/** 中继器背面（输入端）坐标。 */
export function repeaterBack(t: number, x: number, y: number, z: number): [number, number, number] {
  const [dx, dz] = REPEATER_DIRS[repeaterDir(t)];
  return [x - dx, y, z - dz];
}
/** 中继器正面（输出端）坐标。 */
export function repeaterFront(t: number, x: number, y: number, z: number): [number, number, number] {
  const [dx, dz] = REPEATER_DIRS[repeaterDir(t)];
  return [x + dx, y, z + dz];
}
/** 本格是否被「正面朝向它的通电中继器」供电（官方：中继器只向正前方输出）。 */
export function poweredByRepeater(get: RsGet, x: number, y: number, z: number): boolean {
  for (const [dx, dy, dz] of NEIGHBORS) {
    const nt = get(x + dx, y + dy, z + dz);
    if (!isRepeater(nt) || !repeaterOn(nt)) continue;
    const [fx, fz] = REPEATER_DIRS[repeaterDir(nt)];
    if (fx === -dx && fz === -dz) return true; // 中继器的正面正对本格
  }
  return false;
}
/** 中继器的输入：只取背面一格（电源 / 带电红石线 / 正对本格的通电中继器）。 */
export function repeaterInputPowered(get: RsGet, power: ReadonlyMap<number, number>,
  x: number, y: number, z: number, t: number): boolean {
  const [bx, by, bz] = repeaterBack(t, x, y, z);
  if (rsSourcePower(get(bx, by, bz)) > 0) return true;
  const bk = rsKey(bx, by, bz);
  if (bk >= 0 && (power.get(bk) || 0) > 0) return true;
  return poweredByRepeater(get, bx, by, bz);
}

/** 方块是否被充能：任一 6 邻是电源（火把亮/拉杆开/按钮按下/红石块）或带电红石线。
 *  exclude 用于排除自身（红石火把不能给自己的依附方块充能，否则会自锁熄灭）。 */
export function blockPowered(get: RsGet, power: ReadonlyMap<number, number>,
  x: number, y: number, z: number, exclude: readonly [number, number, number] | null = null): boolean {
  for (const [dx, dy, dz] of NEIGHBORS) {
    const nx = x + dx, ny = y + dy, nz = z + dz;
    if (exclude && nx === exclude[0] && ny === exclude[1] && nz === exclude[2]) continue;
    const nt = get(nx, ny, nz);
    if (rsSourcePower(nt) > 0) return true;
    const nk = rsKey(nx, ny, nz);
    if (nk >= 0 && (power.get(nk) || 0) > 0) return true;
  }
  return poweredByRepeater(get, x, y, z);
}

/** 元件目标状态（火把反相 / 灯点亮）；返回与当前不同的状态变更列表。 */
export function resolveStates(get: RsGet, cells: readonly RsCell[], power: ReadonlyMap<number, number>):
  Array<{ x: number; y: number; z: number; from: number; to: number }> {
  const out: Array<{ x: number; y: number; z: number; from: number; to: number }> = [];
  for (const c of cells) {
    if (isRedstoneTorch(c.t)) {
      // 依附方块 = 下方方块（本项目只支持站立式）；被充能 → 熄灭
      const supportPowered = blockPowered(get, power, c.x, c.y - 1, c.z, [c.x, c.y, c.z]);
      const want = supportPowered ? RS_TORCH_OFF : RS_TORCH;
      if (want !== c.t) out.push({ x: c.x, y: c.y, z: c.z, from: c.t, to: want });
    } else if (isRedstoneLamp(c.t)) {
      const lit = blockPowered(get, power, c.x, c.y, c.z, null);
      const want = lampOf(c.t, lit);
      if (want !== c.t) out.push({ x: c.x, y: c.y, z: c.z, from: c.t, to: want });
    } else if (isRepeater(c.t)) {
      // 中继器：背面有输入 → 通电（输出 15）；实际落盘由 redstone.ts 按延迟档排队
      const want = repeaterId(repeaterDir(c.t), repeaterDelay(c.t), repeaterInputPowered(get, power, c.x, c.y, c.z, c.t));
      if (want !== c.t) out.push({ x: c.x, y: c.y, z: c.z, from: c.t, to: want });
    } else if (isIronDoor(c.t)) {
      // 铁门（D32）：供电 → 开，失电 → 关（官方 iron door 只能由红石/部件开启）
      const want = doorIronPowered(c.t, blockPowered(get, power, c.x, c.y, c.z, null));
      if (want !== c.t) out.push({ x: c.x, y: c.y, z: c.z, from: c.t, to: want });
    }
  }
  return out;
}

/** 供测试：从方块数组/回调计算某格红石线强度（不写世界）。 */
export function wirePowerAt(get: RsGet, x: number, y: number, z: number): number {
  const cells = collectNetwork(get, x, y, z);
  const power = computeWirePower(get, cells);
  return power.get(rsKey(x, y, z)) || 0;
}
