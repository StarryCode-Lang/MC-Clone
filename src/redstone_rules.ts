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
 *   - 线不做逐格朝向/形状（不区分十字、拐角、端点），统一渲染为顶面薄板——R57 评估过连接形状
 *     贴图变体：需图集新槽而 8×44=352 槽已被 R52 用尽，按任务预案跳过（见 atlas.ts R57 注释）；
 *   - R57 起拉杆/按钮支持附着方向编码：地面附着 = 既有 u8 基础 ID，墙面/天花板 = ext 858-887
 *     变体（setBlock 后处理钩子重编码，见 redstone.ts）；火把仍只支持站立式（官方可挂侧面）；
 *   - 不做原版的「弱充能/强充能」区分与方块间接充能（红石块、中继器、比较器均未实现）；
 *   - 网络重算范围 = 与被改动格连通的元件集合（上限 NET_LIMIT），不做跨区延迟调度。
 */
import {
  RS_TORCH, RS_TORCH_OFF, BUTTON_WOOD, BUTTON_WOOD_ON, BUTTON_STONE, BUTTON_STONE_ON,
  isRedstonePart, isRedstoneWire, isRedstoneTorch, isButton, isRedstoneLamp, isLever, isIronDoor, doorIronPowered,
  rsSourcePower, leverToggled, buttonPressed, buttonReleased, lampOf,
  isRepeater, repeaterDir, repeaterDelay, repeaterOn, repeaterId, REPEATER_DIRS,
  isComparator, comparatorDir, comparatorSubtract, comparatorId,
  isPlate, isWeightedPlate, isTrappedChest, REDSTONE_BLOCK, OPAQUE,
  wireOfLevel,
  SOLID, EXT_SOLID, // R57：支撑判定（u8 SOLID + ext 实心旁表方块）
  isAttachVariant, attachFaceOf, attachFaceForDir, // R57 附着方向编码（ext 858-887）
  isRsTorchWall, rsTorchWallFace, rsTorchWallId, RS_TORCH_WALL_DIRS, torchSupportOf, rsTorchOnOf, rsTorchOffOf, // 第13波：红石火把墙面附着
  isTrapdoor, trapdoorOpen, trapdoorPowered, // 第13波：活板门红石开闭
  isFenceGate, fenceGatePowered, // 第13波：栅栏门红石开闭
  isCopperDoor, copperDoorPowered, // 第14波：铜门红石开闭
  isPrail, prailPoweredOf, isArail, arailPoweredOf, // 第13波：充能/激活铁轨通断落态
} from './blocks';

/** R47 QC（准连接性，官方 quasi-connectivity）：线在元件侧下一层（面邻 y-1）且线的指向包含
 *  「元件正下格」时，元件被该线弱供能（官方：线激活它指向的方块上方的元件）。
 *  线指向 = 4 水平邻中「线 / 可连接元件」方向；无任何连接 → 4 向全开（官方孤立线全指向）。
 *  QC 只作用于元件接收侧（不传线）——红线语义：QC 供能的活塞不会反过来激活该线。
 *  R75+R76 契约确认：r75_r76.ts 经 blockPowered 行为级锁定（指向覆盖正下格 → 供能、不指向 / 同层常规路径 → 不走 QC）。 */
const WIRE_CONNECTABLE = (t: number): boolean => isRedstonePart(t) || t === RS_TORCH;
/** 水平方向的位掩码（NEIGHBORS 索引 0(+x) 1(-x) 4(+z) 5(-z) → 位 0..3）。
 *  热路径用位掩码代替每次 new Set()（红石密集场景每帧可调用数千次）。 */
const WIRE_DIR_BITS = [1, 2, 8, 16] as const;
const WIRE_DIR_IDX = [0, 1, 4, 5] as const;

/** 线指向的位掩码版本（内部热路径用；对外的 Set 版由它派生）。 */
function wireDirectionsMask(get: RsGet, x: number, y: number, z: number): number {
  let mask = 0, any = false;
  for (let b = 0; b < 4; b++) {
    const i = WIRE_DIR_IDX[b]!;
    const [dx, , dz] = NEIGHBORS[i];
    const nt = get(x + dx, y, z + dz);
    if (isRedstoneWire(nt) || WIRE_CONNECTABLE(nt)) { mask |= WIRE_DIR_BITS[b]!; any = true; }
  }
  if (!any) for (let b = 0; b < 4; b++) mask |= WIRE_DIR_BITS[b]!;
  return mask;
}

export function wireDirections(get: RsGet, x: number, y: number, z: number): Set<number> {
  const mask = wireDirectionsMask(get, x, y, z);
  const dirs = new Set<number>();
  for (let b = 0; b < 4; b++) if (mask & WIRE_DIR_BITS[b]!) dirs.add(WIRE_DIR_IDX[b]!);
  return dirs;
}
export function qcPoweredByWire(get: RsGet, power: ReadonlyMap<number, number>, x: number, y: number, z: number): boolean {
  // 元件 P 的 4 个水平侧下格：线且带强度 → 检查线指向是否覆盖 P 正下格方向
  for (const i of [0, 1, 4, 5]) {
    const [dx, , dz] = NEIGHBORS[i];
    const lx = x + dx, lz = z + dz;
    const lt = get(lx, y - 1, lz);
    if (!isRedstoneWire(lt)) continue;
    const lk = rsKey(lx, y - 1, lz);
    if (lk < 0 || (power.get(lk) || 0) <= 0) continue;
    // 线指向 P 正下格的方向 = 从线格看向 P 正下格
    const dirs = wireDirectionsMask(get, lx, y - 1, lz);
    // 方向归一：NEIGHBORS 中找到 (P.x-1 的格) 与线格的差
    for (let b = 0; b < 4; b++) {
      const j = WIRE_DIR_IDX[b]!;
      const [jdx, , jdz] = NEIGHBORS[j];
      if (lx + jdx === x && lz + jdz === z && (dirs & WIRE_DIR_BITS[b]!)) return true;
    }
  }
  return false;
}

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
 *    - 火把通过其**依附方块**与相邻元件相连：站立式支撑 S = T−(0,1,0)，墙面变体
 *      S = T + 面方向（第13波 ext 1935-1942），S 的 6 邻元件都属于同一网络 ——
 *      否则「拉杆→线→方块→火把」的反相器无法被发现。 */
export function collectNetwork(get: RsGet, sx: number, sy: number, sz: number, limit = NET_LIMIT): RsCell[] {
  const start = get(sx, sy, sz);
  if (!isRedstonePart(start)) return [];
  const seen = new Set<number>();
  const out: RsCell[] = [];
  // 扁平栈（x,y,z 三元一组）：原先每格 push 6 个数组 → 红石密集场景每帧上万短命对象（GC 停顿来源）
  const stack: number[] = [sx, sy, sz];
  while (stack.length && out.length < limit) {
    const z = stack.pop()!, y = stack.pop()!, x = stack.pop()!;
    const k = rsKey(x, y, z);
    if (k < 0 || seen.has(k)) continue;
    seen.add(k);
    const t = get(x, y, z);
    if (!isRedstonePart(t)) continue;
    out.push({ x, y, z, t, k });
    // 直接相邻
    stack.push(x + 1, y, z, x - 1, y, z, x, y + 1, z, x, y - 1, z, x, y, z + 1, x, y, z - 1);
    // 支撑方块关联：本格的邻居若是某火把的依附方块（站立式在上方 / 墙面在侧面）→ 纳入该火把
    for (const [dx, dy, dz] of NEIGHBORS) {
      const bx = x + dx, by = y + dy, bz = z + dz;
      if (isRedstoneTorch(get(bx, by + 1, bz))) stack.push(bx, by + 1, bz);
      // 第13波：邻居是方块时，检查贴附其四个侧面的墙面红石火把
      if (get(bx, by, bz) > 0) {
        for (let face = 2; face <= 5; face++) {
          const [fx, fz] = RS_TORCH_WALL_DIRS[face - 2]!;
          // face 方向 = 火把格 → 支撑方块；支撑 = 邻居格 → 火把 = 支撑 − face 方向
          const tx = bx - fx, tz = bz - fz;
          const wt = get(tx, by, tz);
          if (isRsTorchWall(wt) && rsTorchWallFace(wt) === attachFaceForDir(fx, 0, fz)) stack.push(tx, by, tz);
        }
      }
    }
    // 本格是火把 → 其依附方块周围的元件也属于同一网络
    if (isRedstoneTorch(t)) {
      const [tx, ty, tz] = torchSupportOf(t, x, y, z);
      for (const [dx, dy, dz] of NEIGHBORS) {
        const bx = tx + dx, by = ty + dy, bz = tz + dz;
        if (isRedstonePart(get(bx, by, bz))) stack.push(bx, by, bz);
      }
    }
    // R41 官方强充能桥接（/w/Redstone_Block 等）：强充能块（电源邻接的不透明方块）是网络枢纽——
    // 电源 → 块 → 块另一侧元件、元件 → 块 → 块另一侧电源 双向桥接（缺任一方向，线被独立网络
    // 重算时看不到另一侧的强充能而熄灭）。火把为弱充能（官方），不作桥接源。
    if (!isRedstoneTorch(t)) {
      for (const [dx, dy, dz] of NEIGHBORS) {
        const bx = x + dx, by = y + dy, bz = z + dz;
        const bt2 = get(bx, by, bz);
        if (bt2 <= 0 || bt2 > 255 || OPAQUE[bt2] !== 1) continue;
        // 块的 6 邻有电源 → 强充能块 → 桥接其全部邻接元件
        let bridged = false;
        for (const [ex, ey, ez] of NEIGHBORS) {
          if (rsSourcePower(get(bx + ex, by + ey, bz + ez)) > 0) { bridged = true; break; }
        }
        if (!bridged) continue;
        for (const [ex, ey, ez] of NEIGHBORS) {
          const ex2 = bx + ex, ey2 = by + ey, ez2 = bz + ez;
          if (isRedstonePart(get(ex2, ey2, ez2))) stack.push(ex2, ey2, ez2);
        }
      }
    }
  }
  return out;
}

/** 模拟电源回调（红石 V，D613）：给定元件格返回 0-15 的模拟强度，0 = 非模拟电源。
 *  由运行时注入（阳光探测器 / 目标方块），纯规则层零 world 依赖。 */
export type AnalogSource = (c: RsCell) => number;

/** 红石线强度 BFS：电源 15 → 相邻线 15，之后每格 −1，最低 1（官方衰减规则）。
 *  seeds 用于比较器输出注入（D434）：比较器正面朝向的线以其计算强度为种子（官方「输出端
 *  的线获得比较器的模拟强度」）。
 *  analog（D613）：模拟电源（探测器/目标方块）以自身强度作为种子，而非恒 15。
 *  简化边界（R71 红石线连接形状贴图）：官方线的十字/直线/转角形状随邻接组合变化——
 *  变体贴图需按邻接出多套 tile，图集 352 槽已被用尽（atlas.ts R57 段「红石线连接形状
 *  贴图同理无空闲槽」），按任务预案跳过：渲染保持单贴图 + mesher 薄台形状，连接语义由
 *  wireDirections / 本函数的强度 BFS 表达（贴图不区分直线/转角）。 */
export function computeWirePower(get: RsGet, cells: readonly RsCell[],
  seeds?: ReadonlyArray<{ k: number; level: number }>, analog?: AnalogSource,
  strong?: ReadonlySet<number>): Map<number, number> {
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
      // R41 官方强充能：中继器正面指向的不透明方块 → 该块的 6 邻线注满 15
      const bt = get(fx, fy, fz);
      if (bt > 0 && bt <= 255 && OPAQUE[bt] === 1) {
        for (const [dx, dy, dz] of NEIGHBORS) {
          const nk = rsKey(fx + dx, fy + dy, fz + dz);
          if (nk >= 0 && nk !== fk && wire.has(nk)) queue.push({ k: nk, level: WIRE_MAX });
        }
      }
      continue;
    }
    const src = rsSourcePower(c.t);
    if (src <= 0) continue;
    const level = analog ? Math.max(1, Math.min(WIRE_MAX, analog(c) || src)) : WIRE_MAX;
    for (const [dx, dy, dz] of NEIGHBORS) {
      const nk = rsKey(c.x + dx, c.y + dy, c.z + dz);
      if (nk >= 0 && wire.has(nk)) queue.push({ k: nk, level });
    }
  }
  if (seeds) for (const s of seeds) if (wire.has(s.k)) queue.push(s);
  // R41 强充能块：其 6 邻的线注满 15（官方 strong power 不衰减传播）
  if (strong) {
    for (const k of strong) {
      const [x, y, z] = rsUnkey(k);
      for (const [dx, dy, dz] of NEIGHBORS) {
        const nk = rsKey(x + dx, y + dy, z + dz);
        if (nk >= 0 && wire.has(nk)) queue.push({ k: nk, level: WIRE_MAX });
      }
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
/* ---- 红石 III（D434）：比较器模拟强度 ----
 * 官方（/w/Redstone_Comparator）：
 *   - 背面输入 = 背后格的信号强度：红石线等级 / 电源 15 / 通电中继器正面 15 / 比较器输出；
 *     背后格是可读容器时改为输出容量信号（floor(1 + 占用率 × 14)，空容器 0）。
 *   - 侧面输入同背面取法（左右对称取 max）。
 *   - 比较模式：rear 且左右都 ≤ rear → 输出 rear，否则 0；减法模式：max(rear − max(左右), 0)。
 *   - 正面朝向的线获得比较器的模拟强度（非恒 15）。
 * containerFill 回调（由运行时注入，纯规则层零 world 依赖）：(x,y,z) → 0-15 容量信号，
 *   -1 = 该格不可读；未传则不读容器（纯测试可注入桩）。 */

/** 容量读取回调类型：返回 0-15 的容量信号，-1 = 该格不是可读容器。 */
export type ComparatorFill = (x: number, y: number, z: number) => number;

const EMPTY_COMP_OUT: ReadonlyMap<number, number> = new Map();

/** 比较器背面（输入端）坐标。 */
export function comparatorBack(t: number, x: number, y: number, z: number): [number, number, number] {
  const [dx, dz] = REPEATER_DIRS[comparatorDir(t)];
  return [x - dx, y, z - dz];
}
/** 比较器正面（输出端）坐标。 */
export function comparatorFront(t: number, x: number, y: number, z: number): [number, number, number] {
  const [dx, dz] = REPEATER_DIRS[comparatorDir(t)];
  return [x + dx, y, z + dz];
}
/** 某格向 (cx, cz) 提供的信号强度（比较器输入端的取法）。 */
export function comparatorInputAt(get: RsGet, power: ReadonlyMap<number, number>,
  compOut: ReadonlyMap<number, number>, cx: number, cy: number, cz: number,
  nx: number, ny: number, nz: number, fill?: ComparatorFill | null): number {
  if (fill) {
    const cf = fill(nx, ny, nz);
    if (cf >= 0) return Math.max(0, Math.min(WIRE_MAX, cf | 0));
  }
  const t = get(nx, ny, nz);
  const nk = rsKey(nx, ny, nz);
  if (isRedstoneWire(t)) return nk >= 0 ? (power.get(nk) || 0) : 0;
  if (rsSourcePower(t) > 0) return WIRE_MAX;
  if (isRepeater(t) && repeaterOn(t)) {
    const [fdx, fdz] = REPEATER_DIRS[repeaterDir(t)];
    if (nx + fdx === cx && nz + fdz === cz) return WIRE_MAX; // 中继器正面朝比较器 → 15
  }
  if (isComparator(t)) {
    const [fdx, fdz] = REPEATER_DIRS[comparatorDir(t)];
    if (nx + fdx === cx && nz + fdz === cz) return compOut.get(nk) || 0; // 比较器正面朝比较器
  }
  return 0;
}
/** 单个比较器的输出强度（0-15）。 */
export function comparatorOutputOf(get: RsGet, power: ReadonlyMap<number, number>,
  compOut: ReadonlyMap<number, number>, t: number, x: number, y: number, z: number,
  fill?: ComparatorFill | null): number {
  const [dx, dz] = REPEATER_DIRS[comparatorDir(t)];
  const rear = comparatorInputAt(get, power, compOut, x, y, z, x - dx, y, z - dz, fill);
  if (rear <= 0) return 0;
  const [sx, sz] = [dz, dx]; // 两侧 = 垂直于朝向的两格（对称取 max）
  const side = Math.max(
    comparatorInputAt(get, power, compOut, x, y, z, x + sx, y, z + sz, fill),
    comparatorInputAt(get, power, compOut, x, y, z, x - sx, y, z - sz, fill),
  );
  if (comparatorSubtract(t)) return Math.max(rear - side, 0);
  return side > rear ? 0 : rear;
}
/* —— R71 比较器输出强度刻度（运行时色调调制）——
 * 官方比较器输出端随 1-15 强度有贴图亮度变化；落地成贴图变体需 15 强度 × 4 朝向 × 2 通断
 * = 120 tile，图集 352 槽已满（atlas.ts R57 段同因）→ 改为渲染层按本函数调制材质 color
 *（红→绿渐变，红石信号语义），不需要新贴图。纯规则层零 three 依赖：返回 hex，渲染侧
 *（redstone_ext 刻度条材质）转 Color 消费；契约直测端点。 */

/** HSL → hex（h 单位度，s/l 0-1）；redstone_rules 不引 three，内联换算。 */
function hslHex(h: number, s: number, l: number): number {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = ((h % 360) + 360) % 360 / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r, g, b] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = l - c / 2;
  const to = (v: number) => Math.round(Math.max(0, Math.min(1, v + m)) * 255);
  return (to(r) << 16) | (to(g) << 8) | to(b);
}
/** 比较器输出强度 → 输出端刻度色：0 = 熄灭暗红（贴图 off 态同族）；1-15 hue 0°（红）
 *  线性升到 120°（绿），亮度随强度提升（低强度暗、满强度亮绿）——「红→绿渐变」口径。 */
export function comparatorOutputColor(level: number): number {
  const l = Math.max(0, Math.min(15, Math.round(level)));
  if (l <= 0) return 0x3a0a0a;
  return hslHex((l / 15) * 120, 0.85, 0.3 + 0.25 * (l / 15));
}

/** 一轮比较器输出计算（prev 作为比较器→比较器读数的前值）。 */
export function computeComparatorOutputs(get: RsGet, power: ReadonlyMap<number, number>,
  compCells: readonly RsCell[], fill?: ComparatorFill | null,
  prev: ReadonlyMap<number, number> = EMPTY_COMP_OUT): Map<number, number> {
  const next = new Map<number, number>();
  for (const c of compCells) {
    next.set(c.k, comparatorOutputOf(get, power, prev, c.t, c.x, c.y, c.z, fill));
  }
  return next;
}
export interface AnalogResult { power: Map<number, number>; compOut: Map<number, number>; strong: Set<number> }
/** R41 强充能块集合（官方 strong power）：电源供能的 u8 不透明方块——
 *  其 6 邻的线全部注满 15（隔块传电），且 blockPowered 的消费者（活塞/发射器/漏斗/门）
 *  把「相邻强充能块」视为被供能。
 *  精确：压力板 ON → 下方块、红石块 → 6 邻、中继器/比较器正面（有朝向编码）；
 *  R57：拉杆/按钮强充能精确到**依附方块**（官方 powers the attached block）——基础 ID 语义 =
 *  地面附着 → 只强充能下方方块（原 6 邻近似的精确化）；墙面/天花板 ext 变体（858-887）按
 *  编码内的附着面指向支撑方块。
 *  火把为弱充能（官方）→ 不在此表（现况已等价：火把直接供能邻线、附着块不传线）；
 *  观察者/绊线钩无朝向编码 → 跳过（边界）；ext 方块不被强充能（官方活塞可，留后续）。 */
export function stronglyPoweredBlocks(get: RsGet, cells: readonly RsCell[]): Set<number> {
  const strong = new Set<number>();
  const opaqueAt = (x: number, y: number, z: number): boolean => {
    const t = get(x, y, z);
    return t > 0 && t <= 255 && OPAQUE[t] === 1;
  };
  const addNeighbors = (x: number, y: number, z: number, only?: 'below') => {
    if (only === 'below') { if (opaqueAt(x, y - 1, z)) strong.add(rsKey(x, y - 1, z)); return; }
    for (const [dx, dy, dz] of NEIGHBORS) {
      if (opaqueAt(x + dx, y + dy, z + dz)) strong.add(rsKey(x + dx, y + dy, z + dz));
    }
  };
  for (const c of cells) {
    // 压力板（官方 Pressure Plate：激活时强充能下方方块）
    // R79：测重板（957-960）与开着的陷阱箱（949-956）同官方语义强充能下方不透明方块
    //（/w/Weighted_Pressure_Plate、/w/Trapped_Chest "strongly powers any full solid opaque
    // block beneath the trapped chest"）。
    if ((isPlate(c.t) || isWeightedPlate(c.t) || isTrappedChest(c.t)) && rsSourcePower(c.t) > 0) addNeighbors(c.x, c.y, c.z, 'below');
    // 红石块（官方 Block of Redstone：强充能全部 6 邻方块）
    else if (c.t === REDSTONE_BLOCK) addNeighbors(c.x, c.y, c.z);
    // 拉杆/按钮（官方 Lever/Button：强充能**依附方块**）——R57 附着方向编码后精确化：
    // ext 附着变体按编码面指向支撑方块；基础 ID = 地面附着语义 → 只强充能下方方块
    //（原「无朝向编码 → 6 邻近似」随 R57 编码落地翻掉）。
    else if (rsSourcePower(c.t) > 0 && (isLever(c.t) || isButton(c.t))) {
      if (isAttachVariant(c.t)) {
        const face = attachFaceOf(c.t);
        const [dx, dy, dz] = face === 1 ? [0, 1, 0] : face === 2 ? [1, 0, 0]
          : face === 3 ? [-1, 0, 0] : face === 4 ? [0, 0, 1] : [0, 0, -1];
        if (opaqueAt(c.x + dx, c.y + dy, c.z + dz)) strong.add(rsKey(c.x + dx, c.y + dy, c.z + dz));
      } else {
        addNeighbors(c.x, c.y, c.z, 'below');
      }
    }
  }
  return strong;
}

/** R57 附着面放置判定（纯函数，redstone.ts 的 setBlock 后处理钩子调用）：基础拉杆/按钮落到
 *  (x,y,z) 时按 6 邻支撑探测附着面。返回 0 = 保持基础 ID（地面附着 / 无支撑悬浮），1-5 =
 *  ext 附着变体面（1=顶面悬挂 2=+x 3=-x 4=+z 5=-z）。
 *  优先级：下方实心（地面，最常见路径）> 四侧墙（+x/-x/+z/-z）> 上方实心（悬挂）。
 *  support 缺省 = u8 SOLID 表 + EXT_SOLID（ext 实心旁表方块同作支撑，与玩家碰撞语义一致）。 */
export function attachFaceForPlacement(get: RsGet, x: number, y: number, z: number,
  support?: (t: number) => boolean): number {
  const solid: (t: number) => boolean = support
    ?? ((t: number) => (t > 0 && t <= 255 && SOLID[t] === 1) || EXT_SOLID.has(t));
  if (solid(get(x, y - 1, z))) return 0;
  if (solid(get(x + 1, y, z))) return 2;
  if (solid(get(x - 1, y, z))) return 3;
  if (solid(get(x, y, z + 1))) return 4;
  if (solid(get(x, y, z - 1))) return 5;
  if (solid(get(x, y + 1, z))) return 1;
  return 0;
}
/** 模拟强度全量计算：线 BFS + 比较器迭代注入（最多 MAX_PASSES 轮至收敛）。 */
export function computeAnalog(get: RsGet, cells: readonly RsCell[], fill?: ComparatorFill | null, analog?: AnalogSource): AnalogResult {
  const strong = stronglyPoweredBlocks(get, cells);
  let power = computeWirePower(get, cells, undefined, analog, strong);
  const compCells = cells.filter(c => isComparator(c.t));
  const compOut = new Map<number, number>();
  if (!compCells.length) return { power, compOut, strong };
  for (let round = 0; round < MAX_PASSES; round++) {
    const next = computeComparatorOutputs(get, power, compCells, fill, compOut);
    const seeds: Array<{ k: number; level: number }> = [];
    for (const c of compCells) {
      const out = next.get(c.k) || 0;
      if (out <= 0) continue;
      const [fx, fy, fz] = comparatorFront(c.t, c.x, c.y, c.z);
      // R41 官方强充能：比较器正面指向的不透明方块 → 其 6 邻线注满 15
      const bt = get(fx, fy, fz);
      if (bt > 0 && bt <= 255 && OPAQUE[bt] === 1) {
        const bk = rsKey(fx, fy, fz);
        if (bk >= 0) strong.add(bk);
        for (const [dx, dy, dz] of NEIGHBORS) {
          const nk = rsKey(fx + dx, fy + dy, fz + dz);
          if (nk >= 0 && isRedstoneWire(get(fx + dx, fy + dy, fz + dz))) seeds.push({ k: nk, level: WIRE_MAX });
        }
        continue;
      }
      const fk = rsKey(fx, fy, fz);
      if (fk >= 0 && isRedstoneWire(get(fx, fy, fz))) seeds.push({ k: fk, level: out });
    }
    let same = next.size === compOut.size;
    if (same) for (const [k, v] of next) if (compOut.get(k) !== v) { same = false; break; }
    compOut.clear();
    for (const [k, v] of next) compOut.set(k, v);
    if (seeds.length) power = computeWirePower(get, cells, seeds, analog, strong);
    if (same) break;
  }
  return { power, compOut, strong };
}
/** 本格是否被「正面朝向它的有输出比较器」供电（官方：比较器正面强充能前方）。 */
export function poweredByComparator(get: RsGet, compOut: ReadonlyMap<number, number>,
  x: number, y: number, z: number): boolean {
  for (const [dx, , dz] of NEIGHBORS) {
    if (dx === 0 && dz === 0) continue;
    const nx = x + dx, nz = z + dz;
    const nt = get(nx, y, nz);
    if (!isComparator(nt)) continue;
    if ((compOut.get(rsKey(nx, y, nz)) || 0) <= 0) continue;
    const [fdx, fdz] = REPEATER_DIRS[comparatorDir(nt)];
    if (nx + fdx === x && nz + fdz === z) return true;
  }
  return false;
}
/** 中继器是否被侧面朝向它的有输出比较器锁定（官方 Repeater locking：锁定时保持当前输出）。 */
export function repeaterLockedBy(get: RsGet, compOut: ReadonlyMap<number, number>,
  x: number, y: number, z: number): boolean {
  for (const [dx, , dz] of NEIGHBORS) {
    if (dx === 0 && dz === 0) continue;
    const nx = x + dx, nz = z + dz;
    const nt = get(nx, y, nz);
    if (!isComparator(nt)) continue;
    if ((compOut.get(rsKey(nx, y, nz)) || 0) <= 0) continue;
    const [fdx, fdz] = REPEATER_DIRS[comparatorDir(nt)];
    if (nx + fdx === x && nz + fdz === z) return true;
  }
  return false;
}

/** 中继器的输入：只取背面一格（电源 / 带电红石线 / 正对本格的通电中继器）。
 *  被比较器锁定时（D434）忽略输入、保持当前输出（官方 Repeater locking）。 */
export function repeaterInputPowered(get: RsGet, power: ReadonlyMap<number, number>,
  x: number, y: number, z: number, t: number,
  compOut: ReadonlyMap<number, number> = EMPTY_COMP_OUT): boolean {
  if (compOut.size && repeaterLockedBy(get, compOut, x, y, z)) return repeaterOn(t);
  const [bx, by, bz] = repeaterBack(t, x, y, z);
  if (rsSourcePower(get(bx, by, bz)) > 0) return true;
  const bk = rsKey(bx, by, bz);
  if (bk >= 0 && (power.get(bk) || 0) > 0) return true;
  return poweredByRepeater(get, bx, by, bz);
}

/** 方块是否被充能：任一 6 邻是电源（火把亮/拉杆开/按钮按下/红石块）或带电红石线，
 *  或被「正面朝向本格的有输出比较器」供电（D434）。
 *  exclude 用于排除自身（红石火把不能给自己的依附方块充能，否则会自锁熄灭）。 */
/** 不含 QC 的「本格直接供能」判定（QC 递归检查上方方块时调用，避免无限递归）。
 *  语义与原 blockPowered 的 6 邻/强充能/中继器/比较器部分逐条一致。 */
export function blockPoweredDirect(get: RsGet, power: ReadonlyMap<number, number>,
  x: number, y: number, z: number, exclude: readonly [number, number, number] | null = null,
  compOut: ReadonlyMap<number, number> = EMPTY_COMP_OUT,
  strong: ReadonlySet<number> | null = null): boolean {
  for (const [dx, dy, dz] of NEIGHBORS) {
    const nx = x + dx, ny = y + dy, nz = z + dz;
    if (exclude && nx === exclude[0] && ny === exclude[1] && nz === exclude[2]) continue;
    const nt = get(nx, ny, nz);
    if (rsSourcePower(nt) > 0) return true;
    const nk = rsKey(nx, ny, nz);
    if (nk >= 0 && (power.get(nk) || 0) > 0) return true;
    // R41 官方强充能：相邻不透明方块被强充能 → 本格被供能（隔块传电的消费侧）
    if (strong && nk >= 0 && strong.has(nk)) return true;
  }
  return poweredByRepeater(get, x, y, z) || poweredByComparator(get, compOut, x, y, z);
}
/** 方块是否被充能：直接供能（6 邻电源/带电红石线/强充能/中继器/比较器）+ R47 斜下 QC。 */
export function blockPowered(get: RsGet, power: ReadonlyMap<number, number>,
  x: number, y: number, z: number, exclude: readonly [number, number, number] | null = null,
  compOut: ReadonlyMap<number, number> = EMPTY_COMP_OUT,
  strong: ReadonlySet<number> | null = null): boolean {
  if (blockPoweredDirect(get, power, x, y, z, exclude, compOut, strong)) return true;
  if (qcPoweredByWire(get, power, x, y, z)) return true; // R47 QC：斜下指向线弱供能
  return false;
}

/** 第14波：活塞准连接性（QC）完整语义——官方把「元件正上方」当作元件自身来读供能：
 *  元件 P=(x,y,z) 的 QC 成立当且仅当正上方格 A=(x,y+1,z) 被直接充能（不含 QC 递归）：
 *    - 红石线放在 A 上 / A 侧向指向 A（blockPoweredDirect 的邻线判定）；
 *    - 火把/拉杆/按钮依附在 A 的侧面或顶部（rsSourcePower 邻接）；
 *    - 中继器/比较器正面指向 A（poweredByRepeater/poweredByComparator）；
 *    - A 是强充能方块（strong 集合）。
 *  另外保留 R47 既有「侧下一层指向线」弱供能（项目先例，r75_r76/redstone.ts 契约锁定）。
 *  仅活塞/发射器/投掷器使用本函数（官方 QC 只作用于这类 mechanism；灯/门等仍走 blockPowered）。
 *  边界：QC 供能不反向激活红石线（computeWirePower 不读 QC，官方一致）。 */
export function mechanismPowered(get: RsGet, power: ReadonlyMap<number, number>,
  x: number, y: number, z: number, exclude: readonly [number, number, number] | null = null,
  compOut: ReadonlyMap<number, number> = EMPTY_COMP_OUT,
  strong: ReadonlySet<number> | null = null): boolean {
  if (blockPowered(get, power, x, y, z, exclude, compOut, strong)) return true;
  // 官方 QC：正上方（元件头顶）被直接充能 → 元件被激活。A 本身是红石线的情况已由
  // blockPowered 的 6 邻分支覆盖（线是元件的邻居），此处只补「A 是被充能的方块/空间」。
  return blockPoweredDirect(get, power, x, y + 1, z, exclude, compOut, strong);
}

/** 第13波 活板门铰链侧（0=+x 1=-x 2=+z 3=-z）：取首个水平实心支撑，无支撑回 0=+x。
 *  开态板面贴该侧，兼作手开/红石开的开门方向。 */
export function trapdoorHingeDir(get: RsGet, x: number, y: number, z: number): number {
  const solid = (t: number): boolean => (t > 0 && t <= 255 && SOLID[t] === 1) || EXT_SOLID.has(t);
  if (solid(get(x + 1, y, z))) return 0;
  if (solid(get(x - 1, y, z))) return 1;
  if (solid(get(x, y, z + 1))) return 2;
  if (solid(get(x, y, z - 1))) return 3;
  return 0;
}

/** 元件目标状态（火把反相 / 灯点亮 / 比较器输出态）；返回与当前不同的状态变更列表。
 *  compOut（D434）：computeAnalog 产出的比较器输出表，用于比较器落态与被其供能的元件。 */
export function resolveStates(get: RsGet, cells: readonly RsCell[], power: ReadonlyMap<number, number>,
  compOut: ReadonlyMap<number, number> = EMPTY_COMP_OUT,
  strong: ReadonlySet<number> | null = null):
  Array<{ x: number; y: number; z: number; from: number; to: number }> {
  const out: Array<{ x: number; y: number; z: number; from: number; to: number }> = [];
  for (const c of cells) {
    if (isRedstoneTorch(c.t)) {
      // 依附方块：站立式 = 下方；第13波墙面变体 = 编码面方向（torchSupportOf）——被充能 → 熄灭
      const [sx, sy, sz] = torchSupportOf(c.t, c.x, c.y, c.z);
      const supportPowered = blockPowered(get, power, sx, sy, sz, [c.x, c.y, c.z], compOut, strong);
      const want = supportPowered ? rsTorchOffOf(c.t) : rsTorchOnOf(c.t);
      if (want !== c.t) out.push({ x: c.x, y: c.y, z: c.z, from: c.t, to: want });
    } else if (isTrapdoor(c.t)) {
      // 第13波：铁/木/铜活板门——供能 → 开（方向 = 铰链侧）；断电 → 关（官方 /w/Trapdoor）
      const want = trapdoorPowered(c.t, blockPowered(get, power, c.x, c.y, c.z, null, compOut, strong),
        trapdoorHingeDir(get, c.x, c.y, c.z));
      if (want !== c.t) out.push({ x: c.x, y: c.y, z: c.z, from: c.t, to: want });
    } else if (isFenceGate(c.t)) {
      // 第13波：栅栏门——供能 → 开；断电 → 关（官方 /w/Fence_Gate；木板门可手开）
      const want = fenceGatePowered(c.t, blockPowered(get, power, c.x, c.y, c.z, null, compOut, strong));
      if (want !== c.t) out.push({ x: c.x, y: c.y, z: c.z, from: c.t, to: want });
    } else if (isCopperDoor(c.t)) {
      // 第14波：铜门——供能 → 开；断电 → 关（官方 Copper Door，可手开 + 红石）
      const want = copperDoorPowered(c.t, blockPowered(get, power, c.x, c.y, c.z, null, compOut, strong));
      if (want !== c.t) out.push({ x: c.x, y: c.y, z: c.z, from: c.t, to: want });
    } else if (isPrail(c.t) || isArail(c.t)) {
      // 第13波：充能铁轨/激活铁轨通断落态（此前 PRAIL_*_ON 无运行时落态路径）
      const powered = blockPowered(get, power, c.x, c.y, c.z, null, compOut, strong);
      const want = isPrail(c.t) ? prailPoweredOf(c.t, powered) : arailPoweredOf(c.t, powered);
      if (want !== c.t) out.push({ x: c.x, y: c.y, z: c.z, from: c.t, to: want });
    } else if (isRedstoneLamp(c.t)) {
      const lit = blockPowered(get, power, c.x, c.y, c.z, null, compOut, strong);
      const want = lampOf(c.t, lit);
      if (want !== c.t) out.push({ x: c.x, y: c.y, z: c.z, from: c.t, to: want });
    } else if (isRepeater(c.t)) {
      // 中继器：背面有输入 → 通电（输出 15）；实际落盘由 redstone.ts 按延迟档排队
      const want = repeaterId(repeaterDir(c.t), repeaterDelay(c.t), repeaterInputPowered(get, power, c.x, c.y, c.z, c.t, compOut));
      if (want !== c.t) out.push({ x: c.x, y: c.y, z: c.z, from: c.t, to: want });
    } else if (isComparator(c.t)) {
      // 比较器（D434）：输出 > 0 → 通电态；实际落盘由 redstone.ts 按 0.1s 延迟排队（官方 1 红石刻）
      const outLevel = compOut.get(c.k) || 0;
      const want = comparatorId(comparatorDir(c.t), comparatorSubtract(c.t), outLevel > 0);
      if (want !== c.t) out.push({ x: c.x, y: c.y, z: c.z, from: c.t, to: want });
    } else if (isRedstoneWire(c.t)) {
      // 红石线（D437）：强度编码进方块 ID（官方 power 是 block state）→ 落盘随 chunkEdits，
      // mesher 按强度取贴图（暗红→亮红）。旧 221 一并归一化到 151 段。
      const want = wireOfLevel(c.t, power.get(c.k) || 0);
      if (want !== c.t) out.push({ x: c.x, y: c.y, z: c.z, from: c.t, to: want });
    } else if (isIronDoor(c.t)) {
      // 铁门（D32）：供电 → 开，失电 → 关（官方 iron door 只能由红石/部件开启）
      const want = doorIronPowered(c.t, blockPowered(get, power, c.x, c.y, c.z, null, compOut, strong));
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
