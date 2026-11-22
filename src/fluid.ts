/* 我的世界 — 网页版
 * 简化流体模拟（水 / 熔岩）：有界元胞更新 + 固定模拟 tick（与帧率解耦）。
 * 触发：仅由玩家改动（setBlock）调度 —— 挖掉方块/放置方块波及液体时入队；
 *       世界生成与存档回放直接写数据数组不走 setBlock，地形输出完全不受影响。
 * 规则：
 *   - 水：水平扩散最多 8 格（流动层级 1..8，对齐官方 flowdistance 8），下方为空气则优先下落；
 *   - 熔岩：同规则但扩散 4 格（官方主世界 flowdistance 4），且 tick 间隔更慢（LAVA_INTERVAL）；
 *   - 只替换空气；源方块（地形水体，无流动记录）永不干涸；
 *   - 流动格失去供给（源被挖/上游干涸）→ 反向 tick 逐格干涸；
 *   - 水遇熔岩：熔岩源→黑曜石(OBSIDIAN)，流动熔岩→圆石(COBBLE)。
 * 速率（对齐 minecraft.wiki Water / Lava 词条的 flowrate）：水 5 tick/格 = 0.25s/格；
 *   熔岩（主世界）30 tick/格 = 1.5s/格（20 tick/s，见 config.ts 昼夜注释）。
 *   tick 由累计 dt 驱动；每次 tick 只处理该 tick 开始前已入队的格，因此链式扩散每 tick 推进 1 层，
 *   不同帧率下扩散速度一致（旧实现按"每帧 64 格"处理，帧率越高水扩散越快）。
 * 持久化：流动层级（非源格）随存档保存为 [x,y,z,level]（save.ts 的 fluid 字段），
 *   重载后这些格仍是流动格、失去供给时会继续干涸；旧档无该字段 → 空表，按原简化语义全部视为源。
 *   队列本身不持久化（重载后无待处理格，直到再次被玩家改动调度）。
 * 性能：每 tick 预算 MAX_PER_TICK 格，队列去重并有界（MAX_QUEUE），零逐帧分配。
 * 坐标范围：流动坐标按 16 位打包，仅 |x|,|z| ≤ 32767 且 1 ≤ y ≤ 511 的格参与模拟
 *   （超出范围的格直接不调度，避免与相隔 65536 格的坐标互相污染）。
 * 仍未对齐原版（记录）：下界熔岩 10 tick/8 格、流体队列本身不持久化。
 *   水位递减渲染已于 2026-10-26（Day7）实现：waterHeightAt/waterCornerHeight（本文件末尾纯函数）+ mesher/mesher.rs 按层渲染。
 */
import { AIR, COBBLE, LAVA, OBSIDIAN, WATER, isConcretePowder, concreteOfPowder } from './blocks';
import { getBlock, setBlock } from './world';
import type { SerializedFluidCell } from './types';


/* ============================================================
   常量与队列
============================================================ */
export const MAX_SPREAD_WATER = 8; // 水平扩散上限（格，官方 flowdistance 8）
export const MAX_SPREAD_LAVA = 4;  // 熔岩水平扩散上限（官方主世界 flowdistance 4）
const TICK_HZ = 20;                // 模拟 tick 频率（与 config.ts 昼夜注释一致）
const WATER_INTERVAL = 5 / TICK_HZ;   // 水：5 tick/格 = 0.25s
const LAVA_INTERVAL = 30 / TICK_HZ;   // 熔岩（主世界）：30 tick/格 = 1.5s
const MAX_CATCHUP_TICKS = 4;       // 单帧最多补算 tick 数（长卡顿后不追算，避免尖刺）
const MAX_PER_TICK = 4096;         // 单次 tick 处理格数上限（其余留到下一 tick）
const MAX_QUEUE = 20000;           // 队列有界（防极端地形爆内存）
const MAX_FLOW_SAVE = 65536;       // 单档最多保存的流动格数（超出截断，仅影响重载后的干涸语义）

const flow = new Map<number, number>(); // packed → 流动层级 1..MAX_SPREAD（无记录的液体块 = 源，层级 0）
const waterQ: number[] = []; // 水队列（FIFO，游标读取避免 shift）
const lavaQ: number[] = [];
const waterQSet = new Set<number>();
const lavaQSet = new Set<number>();
let waterAcc = 0;
let lavaAcc = 0;

/* —— 坐标打包（±32767 内双射；y ≤ 511）—— */
const pack = (x: number, y: number, z: number) => (x & 0xFFFF) + (z & 0xFFFF) * 65536 + y * 4294967296;
const inRange = (x: number, y: number, z: number) => x >= -32768 && x <= 32767 && z >= -32768 && z <= 32767 && y >= 1 && y <= 511;
const DIRS4: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];


/* ============================================================
   调度（world.setBlock 尾部钩子调用）
============================================================ */
function schedule(x: number, y: number, z: number) {
  if (!inRange(x, y, z)) return; // 超出打包范围：不参与模拟（避免 ±65536 坐标碰撞）
  const t = getBlock(x, y, z);
  if (t !== WATER && t !== LAVA) return;
  const k = pack(x, y, z);
  if (t === WATER) {
    if (!waterQSet.has(k) && waterQ.length < MAX_QUEUE) { waterQSet.add(k); waterQ.push(k); }
  } else {
    if (!lavaQSet.has(k) && lavaQ.length < MAX_QUEUE) { lavaQSet.add(k); lavaQ.push(k); }
  }
}
export function notifyFluid(x: number, y: number, z: number, oldT: number, newT: number) {
  void oldT; void newT;
  // 只在改动可能波及液体时入队：改动本身与六邻逐格调度的成本可忽略（6 次 getBlock）
  schedule(x, y, z);
  schedule(x + 1, y, z); schedule(x - 1, y, z);
  schedule(x, y + 1, z); schedule(x, y - 1, z);
  schedule(x, y, z + 1); schedule(x, y, z - 1);
}

/** 第5波冰霜行者用：该格是否为水源（WATER 且无流动记录——flow 表键 = pack(x,y,z)）。
 *  官方 Frost Walker 只冻结水源（15w43a 起不含流动水）。 */
export function isWaterSource(x: number, y: number, z: number): boolean {
  if (getBlock(x, y, z) !== WATER) return false;
  if (!inRange(x, y, z)) return true; // 超出模拟范围的格不参与流动记录，按源处理（与重载语义一致）
  return !flow.has(pack(x, y, z));
}


/* ============================================================
   单格 tick
============================================================ */
/* 水遇熔岩（或熔岩遇水）：熔岩源 → 黑曜石；流动熔岩 → 圆石 */
function solidifyLava(x: number, y: number, z: number) {
  const k = pack(x, y, z);
  const src = !flow.has(k);
  flow.delete(k);
  setBlock(x, y, z, src ? OBSIDIAN : COBBLE);
}
/** R82 混凝土粉末遇水固化（官方 /w/Concrete：粉末 6 邻任一为水即固化）。
 *  水扩散落格后检查该格 6 邻的粉末（事件驱动——水只在扩散时触发一次检查，
 *  零周期扫描；放置侧接线在 interaction.tryPlace）。导出为契约端点（r82 契约
 *  以桩 world 直测固化行为）。 */
export function hardenConcreteAround(x: number, y: number, z: number): void {
  for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
    const nx = x + dx, ny = y + dy, nz = z + dz;
    const cur = getBlock(nx, ny, nz);
    if (isConcretePowder(cur)) setBlock(nx, ny, nz, concreteOfPowder(cur));
  }
}
function tickWater(x: number, y: number, z: number) {
  const k = pack(x, y, z);
  if (getBlock(x, y, z) !== WATER) { flow.delete(k); return; }
  // 支撑判定：上方同为水 → 悬空下落格（层级重置 1）；否则取四邻最小层级 +1
  const above = getBlock(x, y + 1, z);
  let minN = Infinity;
  if (above !== WATER) {
    for (const [dx, dz] of DIRS4) {
      if (getBlock(x + dx, y, z + dz) === WATER) {
        const nl = flow.get(pack(x + dx, y, z + dz)) || 0;
        if (nl < minN) minN = nl;
      }
    }
  }
  const lvl = flow.get(k) || 0;
  if (flow.has(k)) { // 源（无流动记录）永不干涸
    const expected = above === WATER ? 1 : minN + 1;
    if (expected > lvl) { // 失去供给 → 干涸（反向 tick 链式传播）
      flow.delete(k);
      setBlock(x, y, z, AIR);
      return;
    }
    if (expected < lvl) flow.set(k, expected); // 补给增强（新源出现）
  }
  // 向下流动优先（下落时暂不横向扩散）
  const below = getBlock(x, y - 1, z);
  if (below === AIR) {
    flow.set(pack(x, y - 1, z), 1);
    setBlock(x, y - 1, z, WATER);
    hardenConcreteAround(x, y - 1, z); // R82：水流到粉末旁 → 固化
    return;
  }
  if (below === LAVA) { solidifyLava(x, y - 1, z); return; } // 水压在熔岩上
  // 横向扩散（只进空气）
  const max = MAX_SPREAD_WATER;
  if (lvl < max) {
    for (const [dx, dz] of DIRS4) {
      if (getBlock(x + dx, y, z + dz) !== AIR) continue;
      flow.set(pack(x + dx, y, z + dz), lvl + 1);
      setBlock(x + dx, y, z + dz, WATER);
      hardenConcreteAround(x + dx, y, z + dz); // R82：水流到粉末旁 → 固化
    }
  }
}
function tickLava(x: number, y: number, z: number) {
  const k = pack(x, y, z);
  if (getBlock(x, y, z) !== LAVA) { flow.delete(k); return; }
  // 水熔岩相遇：任一水平邻或上方为水 → 固化（源→黑曜石 / 流→圆石）
  for (const [dx, dz] of DIRS4) if (getBlock(x + dx, y, z + dz) === WATER) { solidifyLava(x, y, z); return; }
  if (getBlock(x, y + 1, z) === WATER) { solidifyLava(x, y, z); return; }
  const above = getBlock(x, y + 1, z);
  let minN = Infinity;
  if (above !== LAVA) {
    for (const [dx, dz] of DIRS4) {
      if (getBlock(x + dx, y, z + dz) === LAVA) {
        const nl = flow.get(pack(x + dx, y, z + dz)) || 0;
        if (nl < minN) minN = nl;
      }
    }
  }
  const lvl = flow.get(k) || 0;
  if (flow.has(k)) { // 源（无流动记录）永不干涸
    const expected = above === LAVA ? 1 : minN + 1;
    if (expected > lvl) { flow.delete(k); setBlock(x, y, z, AIR); return; }
    if (expected < lvl) flow.set(k, expected);
  }
  const below = getBlock(x, y - 1, z);
  if (below === AIR) {
    flow.set(pack(x, y - 1, z), 1);
    setBlock(x, y - 1, z, LAVA);
    return;
  }
  const max = MAX_SPREAD_LAVA;
  if (lvl < max) {
    for (const [dx, dz] of DIRS4) {
      if (getBlock(x + dx, y, z + dz) !== AIR) continue;
      flow.set(pack(x + dx, y, z + dz), lvl + 1);
      setBlock(x + dx, y, z + dz, LAVA);
    }
  }
}


/* ============================================================
   固定 tick 驱动（main 循环调用）
============================================================ */
/* 只处理本 tick 开始前已入队的格：本 tick 内新入队的（链式扩散产物）留到下一 tick，
 * 因此每 tick 只推进 1 层，扩散速度由 tick 间隔决定、与帧率无关。 */
function processTick(q: number[], qSet: Set<number>, tick: (x: number, y: number, z: number) => void) {
  const end = Math.min(q.length, MAX_PER_TICK);
  let ptr = 0;
  while (ptr < end) {
    const k = q[ptr++];
    qSet.delete(k);
    const y = Math.floor(k / 4294967296);
    const rem = k - y * 4294967296;
    const zr = Math.floor(rem / 65536);
    const xr = rem - zr * 65536;
    const x = xr >= 32768 ? xr - 65536 : xr;
    const z = zr >= 32768 ? zr - 65536 : zr;
    tick(x, y, z);
  }
  if (ptr > 0) q.splice(0, ptr); // 移出已处理段（摊销 O(1)）
}
export function updateFluid(dt: number) {
  waterAcc += dt;
  for (let i = 0; i < MAX_CATCHUP_TICKS && waterAcc >= WATER_INTERVAL; i++) {
    waterAcc -= WATER_INTERVAL;
    processTick(waterQ, waterQSet, tickWater);
  }
  if (waterAcc > WATER_INTERVAL) waterAcc = 0; // 超出补算上限的积压直接丢弃
  lavaAcc += dt;
  if (lavaAcc >= LAVA_INTERVAL) { lavaAcc = 0; processTick(lavaQ, lavaQSet, tickLava); }
}

/* ============================================================
   流动层级持久化（存档 fluid 字段；源方块不入表）
============================================================ */
export function serializeFluidFlow(): SerializedFluidCell[] {
  const out: SerializedFluidCell[] = [];
  for (const [k, lvl] of flow) {
    if (out.length >= MAX_FLOW_SAVE) break;
    const y = Math.floor(k / 4294967296);
    const rem = k - y * 4294967296;
    const zr = Math.floor(rem / 65536);
    const xr = rem - zr * 65536;
    out.push([xr >= 32768 ? xr - 65536 : xr, y, zr >= 32768 ? zr - 65536 : zr, lvl]);
  }
  return out;
}
/* 读档：先清空（旧档/损坏输入 → 空表 = 全部按源处理），逐条校验范围与层级 */
export function deserializeFluidFlow(arr: unknown): void {
  flow.clear();
  if (!Array.isArray(arr)) return;
  for (const e of arr) {
    if (!Array.isArray(e) || e.length !== 4) continue;
    const [x, y, z, lvl] = e as number[];
    if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z) || !Number.isInteger(lvl)) continue;
    if (!inRange(x, y, z) || lvl < 1 || lvl > MAX_SPREAD_WATER) continue;
    flow.set(pack(x, y, z), lvl);
  }
}
/* —— 测试钩子：清空全部流体状态（autotest 隔离用）—— */
export function resetFluid() {
  flow.clear(); waterQ.length = 0; lavaQ.length = 0;
  waterQSet.clear(); lavaQSet.clear(); waterAcc = 0; lavaAcc = 0;
}


/* ============================================================
   水位渲染（Day7）：层 → 高度 纯函数（mesher JS / WASM 内核共用语义）
   —— 本节只追加纯函数导出，不读不写上方的模拟状态 ——

   层编码（getLevel 回调的返回值，渲染专用，与 flow Map 的模拟层级同刻度）：
     -1      非水格
      0      源（无流动记录，或重建时未被任何竖直水流触及）
      1..8   流动层（项目语义：1 = 紧邻源/落地格，8 = 最远；见文件头）
      9      水上满柱（该格上方也是水 —— wiki Water「Height」规则：满柱高 1.0）

   与 minecraft.wiki/w/Water 的映射（抓取于 2026-10，#Block_state / #Height 节）：
     - wiki fluidstate level：0 = 源、1..7 = 流动（1 紧邻源）、8 = falling —— 与本项目
       「流动层级 1..8、1 紧邻源」同刻度，即 项目层 L ↔ wiki level L；
     - 高度：wiki 高度表 0→8/9≈0.889、n→(8−n)/9；本项目源沿用既有渲染高度 14/16=0.875，
       流动格按同式 (8−L)/9；wiki 流动层最高到 7（高 1/9），项目第 8 层钳到 1/9
       （否则最远环高度为 0、与地面 z-fighting）；
     - 满柱：wiki「If the block above the current one also contains water, then the
       water's height will instead be 1.0 blocks.」→ 层 9 渲染 1.0（顶面被水面剔除规则吞掉）。

   渲染层的层来源 = 下方 reconstructFlowLevels 的重建结果（为什么不用 flow Map：
   WASM 内核只拿得到 3×3 方块数据，模拟层不在区块数据里；两侧用同一套「从方块数据
   重建」才能保证 JS↔WASM 面集合逐格一致）。重建与模拟层在一切含竖直流动的场景
   （倒水/瀑布/落地环）逐格一致；纯水平源流（湖泊开渠、无任何落水柱）重建不出层、
   整片按源平铺 0.875 —— 记录为已知边界。
============================================================ */
/** getLevel 回调类型：见上表。 */
export type WaterLevelFn = (x: number, y: number, z: number) => number;

/** 源格水面高度（项目沿用 14/16；wiki 为 8/9≈0.889，不改以保持既有海面渲染不变）。 */
export const WATER_SOURCE_HEIGHT = 0.875;
/** 流动层最低渲染高度（wiki 最远流动层 7 的高度 1/9；项目层 8 钳到此值）。 */
export const WATER_FLOW_MIN_HEIGHT = 1 / 9;

/** 层 → 本格水面高度。源 0.875；流动 (8−L)/9（L=8 钳 1/9）；满柱 1.0（wiki Height 规则）。 */
export function waterHeightAt(getLevel: WaterLevelFn, x: number, y: number, z: number): number {
  const l = getLevel(x, y, z);
  if (l === 9) return 1.0; // 满柱（水上有水）
  if (l <= 0) return l === 0 ? WATER_SOURCE_HEIGHT : 0; // 源 / 非水
  return Math.max((8 - l) / 9, WATER_FLOW_MIN_HEIGHT); // 流动层（wiki (8−level)/9，L=8 钳 1/9）
}

/**
 * 角点高度（wiki/官方 getCornerHeight 语义）：格 (x,z) 在角 (x+dx, z+dz)（dx,dz ∈ {0,1}）
 * 处的水面高 = 触及该角的 4 格（本格 + 两正交邻 + 对角邻）水面高的平均；
 * 水格取各自 waterHeightAt（满柱邻贡献 1.0），非水格按本格高度 selfHeight 计入
 * （岸线不向地形内塌陷）。调用方保证 selfHeight 为本格自身水面高。
 */
export function waterCornerHeight(getLevel: WaterLevelFn, x: number, y: number, z: number,
                                  dx: 0 | 1, dz: 0 | 1, selfHeight: number): number {
  // 求和顺序固定（两两正交邻 + 对角），JS/Rust 两侧逐运算一致（浮点次序敏感）
  const x0 = x - 1 + dx, x1 = x + dx, z0 = z - 1 + dz, z1 = z + dz;
  const sum = waterTouchH(getLevel, x0, y, z0, selfHeight)
    + waterTouchH(getLevel, x1, y, z0, selfHeight)
    + waterTouchH(getLevel, x0, y, z1, selfHeight)
    + waterTouchH(getLevel, x1, y, z1, selfHeight);
  return sum / 4;
}
/** 角点平均的单格贡献：水格取其水面高，非水格取本格高度。 */
function waterTouchH(getLevel: WaterLevelFn, x: number, y: number, z: number, selfHeight: number): number {
  return getLevel(x, y, z) < 0 ? selfHeight : waterHeightAt(getLevel, x, y, z);
}

/**
 * 重建渲染水位层（纯函数）：区域 [x0..x1]×[y0..y1]×[z0..z1]（闭区间）内，
 *   根 = 水上有水的格（模拟里落水/满柱格恒为层 1）→ 记 9；
 *   之后按模拟同款传播 L(n) = 1 + min(L(4 水平水邻)) 逐环 BFS 到层 8；
 *   未触及的水格保持 lvlSet 未调用（调用方以 0 = 源渲染）。
 * isWater 对区域外/越界必须返回 false（两侧实现一致钳制在 3×3 区块邻域）。
 * lvlGet/lvlSet 操作调用方的层存储：初始应全为 0（0 兼作「未定/源」）。
 */
export function reconstructFlowLevels(
  x0: number, x1: number, y0: number, y1: number, z0: number, z1: number,
  isWater: (x: number, y: number, z: number) => boolean,
  lvlGet: (x: number, y: number, z: number) => number,
  lvlSet: (x: number, y: number, z: number, lvl: number) => void,
): void {
  const cols = x1 - x0 + 1; // 前沿打包：p = (z−z0)*cols + (x−x0)，k = p*512 + y（全非负、f64 精确）
  let roots: number[] = [];
  const pack = (x: number, y: number, z: number) => ((z - z0) * cols + (x - x0)) * 512 + y;
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    if (isWater(x, y, z) && isWater(x, y + 1, z)) { lvlSet(x, y, z, 9); roots.push(pack(x, y, z)); }
  }
  const DIRS4: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let lvl = 2; lvl <= 8 && roots.length > 0; lvl++) {
    const next: number[] = [];
    for (let i = 0; i < roots.length; i++) {
      const k = roots[i], y = k % 512, p = (k - y) / 512;
      const x = x0 + (p % cols), z = z0 + Math.floor(p / cols);
      for (const [dx, dz] of DIRS4) {
        const nx = x + dx, nz = z + dz;
        if (nx < x0 || nx > x1 || nz < z0 || nz > z1) continue;
        if (isWater(nx, y, nz) && lvlGet(nx, y, nz) === 0) { lvlSet(nx, y, nz, lvl); next.push(pack(nx, y, nz)); }
      }
    }
    roots = next;
  }
}
