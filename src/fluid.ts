/* 我的世界 — 网页版
 * 简化流体模拟（水 / 熔岩）：有界元胞更新。
 * 触发：仅由玩家改动（setBlock）调度 —— 挖掉方块/放置方块波及液体时入队；
 *       世界生成与存档回放直接写数据数组不走 setBlock，地形输出完全不受影响。
 * 规则：
 *   - 水：水平扩散最多 3 格（流动层级 1..3），下方为空气则优先下落（直至支撑）；
 *   - 熔岩：同规则但扩散 2 格，且 tick 节流更慢（LAVA_INTERVAL）；
 *   - 只替换空气；源方块（地形水体，无流动记录）永不干涸；
 *   - 流动格失去供给（源被挖/上游干涸）→ 反向 tick 逐格干涸；
 *   - 水遇熔岩：熔岩源→黑曜石(OBSIDIAN)，流动熔岩→圆石(COBBLE)。
 * 性能：每帧预算 BUDGET 格（水/熔岩各 64），队列去重并有界（MAX_QUEUE），零逐帧分配。
 * 简化取舍（文档化）：流体层级（哪些格是"流动"）不持久化 —— 存档只保存方块 ID，
 *   重载后此前的流动格按普通水源处理（不再干涸）；流动地图坐标按 ±32767 取模打包。
 */
import { AIR, COBBLE, LAVA, OBSIDIAN, WATER } from './blocks';
import { getBlock, setBlock } from './world';


/* ============================================================
   常量与队列
============================================================ */
export const MAX_SPREAD_WATER = 3; // 水平扩散上限（格）
export const MAX_SPREAD_LAVA = 2;  // 熔岩水平扩散上限
const BUDGET = 64;                 // 每帧处理格数上限
const LAVA_INTERVAL = 0.45;        // 熔岩 tick 间隔（秒）—— 比水慢
const MAX_QUEUE = 20000;           // 队列有界（防极端地形爆内存）

const flow = new Map<number, number>(); // packed → 流动层级 1..MAX_SPREAD（无记录的液体块 = 源，层级 0）
const waterQ: number[] = []; // 水队列（FIFO，游标读取避免 shift）
const lavaQ: number[] = [];
const waterQSet = new Set<number>();
const lavaQSet = new Set<number>();
let lavaAcc = 0;

/* —— 坐标打包（±32767 内双射；y ≤ 511）—— */
const pack = (x: number, y: number, z: number) => (x & 0xFFFF) + (z & 0xFFFF) * 65536 + y * 4294967296;
const DIRS4: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];


/* ============================================================
   调度（world.setBlock 尾部钩子调用）
============================================================ */
function schedule(x: number, y: number, z: number) {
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
   帧驱动（main 循环调用）
============================================================ */
function processQueue(q: number[], qSet: Set<number>, tick: (x: number, y: number, z: number) => void) {
  let budget = BUDGET;
  let ptr = 0;
  while (budget > 0 && ptr < q.length) {
    const k = q[ptr++];
    qSet.delete(k);
    budget--;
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
  processQueue(waterQ, waterQSet, tickWater);
  lavaAcc += dt;
  if (lavaAcc >= LAVA_INTERVAL) { lavaAcc = 0; processQueue(lavaQ, lavaQSet, tickLava); }
}
/* —— 测试钩子：清空全部流体状态（autotest 隔离用）—— */
export function resetFluid() {
  flow.clear(); waterQ.length = 0; lavaQ.length = 0;
  waterQSet.clear(); lavaQSet.clear(); lavaAcc = 0;
}
