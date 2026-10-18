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
 * 仍未对齐原版（记录，本批未实现）：水位按 flowlevel 递减渲染高度（本项目流体始终整格）、
 *   下界熔岩 10 tick/8 格、流体队列本身不持久化、原版水位方块状态编码。
 */
import { AIR, COBBLE, LAVA, OBSIDIAN, WATER } from './blocks';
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
