/* 脚手架（Scaffolding）规则：顶面单向碰撞 + 无支撑整块掉落
 *
 * 官方口径（minecraft.wiki/w/Scaffolding，2026-11-22 抓取）：
 *   - 碰撞：只有顶面可站立；侧面与下方均可穿过（因此可从结构内部向上攀爬）；
 *   - 支撑：下方是实心方块或另一个脚手架，或水平四邻有脚手架；否则整块掉落。
 *
 * 本项目简化（写入 docs/remaining-issues.md 边界第 6 条）：
 *   - 无 falling-block 实体：掉落近似为「移除方块 + spawnDrop(SCAFFOLDING)」，
 *     不做下落实体动画/砸落伤害；
 *   - 支撑判定只按「下方 + 水平四邻」的官方逐块规则，不做整片结构连通性搜索
 *     （两两相邻的脚手架按逐块规则互撑，与官方逐块判定一致）；
 *   - 扫描为玩家周围 ±8 格立方体、0.5s 一拍、每拍 512 格预算轮转 + 本拍连锁移除（见下）。
 *
 * player.ts 经 globalThis 钩子消费 scaffoldLanding（同 sticky_rules 约定）：契约的
 * STUB_SOURCE 是硬拷贝，给 player.ts 新增 import 会打断所有桩，故不在 player.ts 里
 * 直接 import 本模块。
 */
import { AIR, SCAFFOLDING, isScaffolding } from './blocks';
import { H } from './config';
import { getBlock, setBlock, isChunkDataLoaded } from './world';
import { isSolid, player } from './player';
import { spawnDrop } from './fx';

/* ============================================================
   纯函数（node 契约直测，零世界状态依赖）
============================================================ */

/** 单格脚手架是否有支撑：下方实心/脚手架，或水平四邻任一为脚手架。
 *  `get`/`isSolidFn` 由调用方注入（运行时传 getBlock/isSolid，契约传 Map 读取器）。 */
export function scaffoldSupported(
  get: (x: number, y: number, z: number) => number,
  isSolidFn: (t: number) => boolean,
  x: number, y: number, z: number,
): boolean {
  const below = get(x, y - 1, z);
  if (isSolidFn(below) || isScaffolding(below)) return true;
  return isScaffolding(get(x + 1, y, z)) || isScaffolding(get(x - 1, y, z))
    || isScaffolding(get(x, y, z + 1)) || isScaffolding(get(x, y, z - 1));
}

/** 顶面单向碰撞：仅向下移动（delta < 0）且移动前脚底不低于该格顶面时落地。
 *  从下方跳跃/从内部穿越（prevFeetY < blockY + 1）以及向上/水平移动一律不碰撞。 */
export function scaffoldLanding(prevFeetY: number, blockY: number, delta: number): boolean {
  return delta < 0 && prevFeetY >= blockY + 1 - 1e-4;
}

/* ============================================================
   运行时：0.5s 一拍扫描无支撑脚手架
============================================================ */
const STEP_SECONDS = 0.5;
const SCAN_RADIUS = 8;
const SCAN_SPAN = SCAN_RADIUS * 2 + 1;      // 17
const SCAN_LAYER = SCAN_SPAN * SCAN_SPAN;   // 289
const SCAN_CELLS = SCAN_LAYER * SCAN_SPAN;  // 4913（17³）
/* 每拍检查格数上限：17³ = 4913 格，512 格/拍 ≈ 10 拍（5s）走完一整圈；单格只有一次
 * 已加载门控 + 数组读（未加载区块直接跳过），实测单拍成本约 0.1ms，不会成为帧预算尖峰。
 * 无支撑结构的「整块掉落」由 cascadeDrop 在本拍内连锁完成，不依赖走完一圈的时间。 */
const SCAN_BUDGET = 512;
/** 单拍连锁移除上限：玩家建造的悬空结构（塔/桥，几十格）在一拍内整块掉落；更大的巨构
 *  分拍收尾。上限取 32 是因为每次 setBlock 都要走光照增量（relightBlockDelta）+ 脏网格，
 *  单拍几十次以上才会成为帧尖峰（getBlock 扫描本身远便宜）。 */
const DROP_CASCADE_MAX = 32;

let acc = 0;
/** 立方体扫描游标：0 表示本拍开始新一圈（同时把锚点重定到玩家当前格）。 */
let cursor = 0;
let anchorX = 0, anchorY = 0, anchorZ = 0;

/** 邻格所在区块是否都已加载：未加载时本拍跳过该脚手架（而不是把缺失当空气误判为无支撑，
 *  也避免 getBlock 对 data=null 的区块触发同步重建）。下方与中心同区块，只需查四邻。 */
function neighborsLoaded(x: number, z: number): boolean {
  return isChunkDataLoaded((x + 1) >> 4, z >> 4) && isChunkDataLoaded((x - 1) >> 4, z >> 4)
    && isChunkDataLoaded(x >> 4, (z + 1) >> 4) && isChunkDataLoaded(x >> 4, (z - 1) >> 4);
}

/** 无支撑脚手架整块掉落（无 falling-block 实体，用「移除 + 掉落物」近似，见文件头）。
 *  移除一格后只有两类邻居会失去支撑：上方（原本靠本格托底）与水平四邻（原本靠本格侧撑），
 *  沿这两类邻格连锁即在本拍内完成整棵悬空结构（与官方「整块掉落」观感一致），
 *  单拍上限 DROP_CASCADE_MAX 防极端结构拖帧。 */
function cascadeDrop(x: number, y: number, z: number): number {
  let removed = 0;
  const queue: Array<[number, number, number]> = [[x, y, z]];
  while (queue.length && removed < DROP_CASCADE_MAX) {
    const [cx, cy, cz] = queue.shift()!;
    if (!isScaffolding(getBlock(cx, cy, cz))) continue; // 已被本拍移除（重复入队）
    setBlock(cx, cy, cz, AIR);
    spawnDrop(cx + 0.5, cy + 0.5, cz + 0.5, SCAFFOLDING);
    removed++;
    for (const [nx, ny, nz] of [[cx, cy + 1, cz], [cx + 1, cy, cz], [cx - 1, cy, cz],
      [cx, cy, cz + 1], [cx, cy, cz - 1]] as ReadonlyArray<readonly [number, number, number]>) {
      if (ny < 1 || ny >= H) continue;
      if (!isChunkDataLoaded(nx >> 4, nz >> 4) || !neighborsLoaded(nx, nz)) continue;
      if (!isScaffolding(getBlock(nx, ny, nz))) continue;
      if (!scaffoldSupported(getBlock, isSolid, nx, ny, nz)) queue.push([nx, ny, nz]);
    }
  }
  return removed;
}

/** 检查第 i 格（索引序：y 由高到低 → z → x，保证同拍先处理上层再做下层判定）。 */
function sweepCell(i: number): void {
  const layer = (i / SCAN_LAYER) | 0;
  const rem = i - layer * SCAN_LAYER;
  const dz = ((rem / SCAN_SPAN) | 0) - SCAN_RADIUS;
  const dx = (rem % SCAN_SPAN) - SCAN_RADIUS;
  const x = anchorX + dx, y = anchorY + SCAN_RADIUS - layer, z = anchorZ + dz;
  if (y < 1 || y >= H) return;
  if (!isChunkDataLoaded(x >> 4, z >> 4)) return; // 未加载区块：跳过（不触发按需生成）
  if (!isScaffolding(getBlock(x, y, z))) return;
  if (!neighborsLoaded(x, z)) return;             // 邻区块未加载：本拍跳过，等下一圈
  if (scaffoldSupported(getBlock, isSolid, x, y, z)) return;
  cascadeDrop(x, y, z);
}

/** 主循环调用（main.ts sim 段，与 updateGeologyGrowth 同层）：0.5s 拍 + 每拍预算轮转。 */
export function updateScaffolding(dt: number): void {
  acc += dt;
  if (acc < STEP_SECONDS) return;
  let steps = Math.min(4, Math.floor(acc / STEP_SECONDS));
  acc -= steps * STEP_SECONDS;
  while (steps-- > 0) {
    if (cursor === 0) {
      // 新一圈：锚定玩家当前格；一圈扫完前玩家移动也不改锚点，保证本圈覆盖完整
      anchorX = Math.floor(player.pos.x);
      anchorY = Math.floor(player.pos.y);
      anchorZ = Math.floor(player.pos.z);
    }
    const n = Math.min(SCAN_BUDGET, SCAN_CELLS - cursor);
    for (let k = 0; k < n; k++, cursor++) sweepCell(cursor);
    if (cursor >= SCAN_CELLS) cursor = 0;
  }
}

/** 测试钩子：重置累加器/游标/锚点（契约隔离）。 */
export function resetScaffoldRuntime(): void {
  acc = 0;
  cursor = 0;
  anchorX = 0; anchorY = 0; anchorZ = 0;
}

/* ============================================================
   player.ts 钩子（避免新增 import 打断契约桩）
============================================================ */
export const SCAFFOLD_LANDING_HOOK_KEY = '__mcScaffoldLanding';
(globalThis as Record<string, unknown>)[SCAFFOLD_LANDING_HOOK_KEY] = scaffoldLanding;
