/* R40（2026-11-14）粘液块 / 蜂蜜块 —— 纯规则层（零 world/DOM 依赖，node 契约可直测）。
 *
 * 官方依据（2026-11-14 实抓 https://r.jina.ai/https://minecraft.wiki/w/Slime_Block
 *   与 https://r.jina.ai/https://minecraft.wiki/w/Honey_Block 、/w/Piston）：
 *
 *  /w/Slime_Block ——
 *   - 9 个粘液球合成 1 个粘液块、1 块拆回 9 球；hardness 0 / blast resistance 0 / 瞬时破坏。
 *   - 落地**完全免摔落伤害**并按落下速度反弹；按住潜行不反弹、仍免伤；最大反弹高度 57.625 格，
 *     从 50 格落下约反弹 22 格，从 255 格落下约反弹 50 格（反弹高度随落下速度快速衰减）。
 *   - 顶部行走速度 1.359 m/s（约比普通行走慢 70%）；侧面碰撞不反弹。
 *   - 被活塞移动时**尝试带动所有相邻方块**沿同向移动；相邻粘液块会继续带动它自己的邻接；
 *     活塞最多移动 12 格仍适用；不可移动方块（黑曜石等）被忽略，但若某个可移动方块因存在
 *     不可移动方块而被阻挡，则整个粘液块拒绝移动；液体不移动也不阻挡。
 *   - **与蜂蜜块永不粘连**；带釉陶瓦被忽略。
 *   - 活塞推动时前方实体被弹射，初速 20 格/秒（本项目仅做玩家竖直反弹，实体弹射为边界）。
 *
 *  /w/Honey_Block ——
 *   - 4 个蜂蜜瓶合成 1 个蜂蜜块（2×2 网格即可），反向拆解需 3×3 + 4 玻璃瓶。
 *   - 落到顶部**摔落伤害减少 80%**（10 HP → 2 HP）；贴侧面滑落慢速下滑且不受摔落伤害。
 *   - 顶部行走 2.508 m/s（约慢 60%）；跳跃高度从 1¼ 格降到 3/16 格（约 85% 降幅）。
 *   - 被活塞移动时带动所有相邻方块，**但不带动粘液块**；顶部实体随块移动、不弹射。
 *   - Java Edition 非导电（本项目 ext 旁表方块本就不参与红石传导，语义一致）。
 *
 * 本项目简化（写入 docs/minecraft-alignment.md）：
 *   - 两者碰撞箱按整格近似（官方 honey 14×15 px）；无侧面滑落/实体弹射/飞行器；
 *   - 反弹按线性系数建模，不复刻官方逐格衰减表；移动减速只作用于玩家水平速度。
 */

import { AIR, WATER, LAVA, SLIME_BLOCK, HONEY_BLOCK, GLAZED_TERRACOTTA_BASE, GLAZED_TERRACOTTA_END,
  PISTON_DIRS, isStickyStructureBlock, isGlazedTerracotta } from './blocktables';

export const STICKY_PUSH_LIMIT = 12;
/** 官方 2×2×2 立方体可由单个活塞整体推动；12 格上限含活塞头前方所有被带方块。 */
export const STICKY_GROUP_MAX = STICKY_PUSH_LIMIT;

export type Cell = readonly [number, number, number];
export interface StickyMove { from: Cell; to: Cell; t: number }
export interface StickyPlan {
  ok: boolean;
  reason: 'ok' | 'limit' | 'immovable' | 'blocked' | 'bounds';
  /** 需要整体搬移的格（按「离活塞由远到近」排序，供运行时从远端写入避免覆盖）。 */
  moves: StickyMove[];
  /** 是否为粘性组推动（false = 与单链 pistonPlan 等价）。 */
  grouped: boolean;
  /** 组内粘性结构块数量（诊断/契约用）。 */
  stickyCount: number;
}

const key = (x: number, y: number, z: number) => x + ',' + y + ',' + z;

/** 官方「slime 与 honey 永不粘连」：相邻粘性块只有同类型才互相带动。 */
export function stickyAdheres(mover: number, neighbor: number): boolean {
  if (!isStickyStructureBlock(mover) || !isStickyStructureBlock(neighbor)) return true;
  return mover === neighbor;
}

/** 粘液/蜂蜜块邻接时会被忽略、且不会阻挡活塞的特殊方块（官方：带釉陶瓦 + 液体）。 */
export function stickyIgnored(t: number): boolean {
  return t === AIR || t === WATER || t === LAVA || isGlazedTerracotta(t);
}

/** 6 邻接偏移（官方「相邻」指共面 6 邻，不含对角）。 */
export const NEIGHBORS6: ReadonlyArray<Cell> = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];

export type StickyGet = (x: number, y: number, z: number) => number;
export type StickyReplaceable = (t: number) => boolean;
export type StickyImmovable = (t: number) => boolean;

/** 活塞推动粘性组规划：以活塞正面第一格为种子，BFS 扩散「共面相邻且可移动」的方块。
 *  与 redstone_ext_rules.pistonPlan 同语义的 12 格上限 / 不可推阻断 / 越界，
 *  额外实现官方「粘液块/蜂蜜块带动相邻方块」与「两者互不粘连」「带釉陶瓦忽略」。
 *  纯函数：谓词由调用方注入，避免把 world / 光照链拉进契约桩。 */
export function stickyGroupPlan(
  get: StickyGet, replaceable: StickyReplaceable, immovable: StickyImmovable,
  x: number, y: number, z: number, dir: number, maxY: number,
): StickyPlan {
  const [dx, dy, dz] = PISTON_DIRS[dir & 7] ?? PISTON_DIRS[0];
  const sx = x + dx, sy = y + dy, sz = z + dz;
  const empty: StickyPlan = { ok: false, reason: 'blocked', moves: [], grouped: false, stickyCount: 0 };

  // 先扫出活塞正面直线链（与 pistonPlan 同语义）：链内任一格是粘液/蜂蜜块即启动组规划。
  // 官方：只有「被活塞移动的粘性块」才会带动相邻；链中间的粘性块同样满足（被前方方块推动）。
  const chain: Array<{ c: Cell; t: number }> = [];
  let cx = sx, cy = sy, cz = sz;
  for (;;) {
    if (cy < 0 || cy >= maxY) return { ...empty, reason: 'bounds' };
    const t = get(cx, cy, cz);
    if (replaceable(t)) break;
    // 官方：链中已有粘性块时，可移动方块被不可移动方块阻挡 → 整体拒绝（区别于首格即不可推）。
    if (immovable(t)) return { ...empty, reason: chain.some(e => isStickyStructureBlock(e.t)) ? 'blocked' : 'immovable' };
    if (chain.length >= STICKY_PUSH_LIMIT) return { ...empty, reason: 'limit' };
    chain.push({ c: [cx, cy, cz], t });
    cx += dx; cy += dy; cz += dz;
  }
  if (!chain.some(e => isStickyStructureBlock(e.t))) {
    // 与原有单链语义完全等价：交给调用方回退 pistonPlan（保持 D613 的 200 项契约不变）。
    return { ...empty, ok: true, reason: 'ok', moves: [] };
  }

  const cells = new Map<string, { c: Cell; t: number }>();
  const queue: Array<{ c: Cell; t: number }> = [];
  const push = (px: number, py: number, pz: number, t: number) => {
    const k = key(px, py, pz);
    if (cells.has(k)) return;
    cells.set(k, { c: [px, py, pz], t });
    queue.push({ c: [px, py, pz], t });
  };
  for (const e of chain) push(e.c[0], e.c[1], e.c[2], e.t);

  while (queue.length) {
    const cur = queue.shift()!;
    const [px, py, pz] = cur.c;
    // 1) 沿推动方向的下一格：若非空且非可替换，必须一起移动（官方：被带方块继续推动其他方块）
    const nx = px + dx, ny = py + dy, nz = pz + dz;
    if (ny < 0 || ny >= maxY) return { ...empty, reason: 'bounds' };
    const nt = get(nx, ny, nz);
    if (!replaceable(nt) && !cells.has(key(nx, ny, nz))) {
      if (immovable(nt)) return { ...empty, reason: 'immovable' };
      if (cells.size >= STICKY_GROUP_MAX) return { ...empty, reason: 'limit' };
      push(nx, ny, nz, nt);
    }
    // 2) 粘性结构块带动全部 6 邻格（官方「尝试移动所有相邻方块」）
    if (!isStickyStructureBlock(cur.t)) continue;
    for (const [ox, oy, oz] of NEIGHBORS6) {
      const ax = px + ox, ay = py + oy, az = pz + oz;
      if (ay < 0 || ay >= maxY) return { ...empty, reason: 'bounds' };
      if (cells.has(key(ax, ay, az))) continue;
      const at = get(ax, ay, az);
      if (replaceable(at) || stickyIgnored(at)) continue; // 空气/液体/带釉陶瓦：忽略
      if (immovable(at)) continue;                        // 不可移动方块：忽略（不阻挡）
      if (!stickyAdheres(cur.t, at)) continue;            // slime ↔ honey 永不粘连
      if (cells.size >= STICKY_GROUP_MAX) return { ...empty, reason: 'limit' };
      push(ax, ay, az, at);
    }
  }

  // 目标格校验：任一被带方块的前方被不可移动方块挡住 → 整体拒绝（官方 Piston B 规则）
  const moves: StickyMove[] = [];
  let stickyCount = 0;
  for (const { c, t } of cells.values()) {
    if (isStickyStructureBlock(t)) stickyCount++;
    const tx = c[0] + dx, ty = c[1] + dy, tz = c[2] + dz;
    if (ty < 0 || ty >= maxY) return { ...empty, reason: 'bounds' };
    if (!cells.has(key(tx, ty, tz))) {
      const tt = get(tx, ty, tz);
      if (immovable(tt)) return { ...empty, reason: 'blocked' };
      if (!replaceable(tt)) return { ...empty, reason: 'blocked' }; // 有可推方块却不在组内：规划不自洽
    }
    moves.push({ from: c, to: [tx, ty, tz], t });
  }
  // 从远端写起：沿推动方向的投影越大越先写，避免近端写入覆盖尚未搬走的方块。
  moves.sort((a, b) =>
    (b.from[0] * dx + b.from[1] * dy + b.from[2] * dz) - (a.from[0] * dx + a.from[1] * dy + a.from[2] * dz));
  return { ok: true, reason: 'ok', moves, grouped: true, stickyCount };
}

/* ============================================================
   落地 / 移动交互（官方数值见文件头）
============================================================ */
/** 粘液块：落地免摔伤；反弹速度按落下速度线性折算并封顶（官方反弹高度 ∝ 下落速度、快速衰减）。
 *  本项目 GRAVITY=32 / JUMP_V=9.2；从 50 格落下反弹约 22 格 → v≈√(2·32·22)≈37.5，
 *  取入射速度 0.7 倍并封顶 34（≈18 格），避免复刻官方逐格衰减表。潜行不反弹但仍免伤。 */
export const SLIME_BOUNCE_RATIO = 0.7;
export const SLIME_BOUNCE_CAP = 34;
/** 蜂蜜块：摔落伤害减少 80% → 系数 0.2。 */
export const HONEY_FALL_FACTOR = 0.2;
/** 顶部行走速度系数：slime 1.359/4.317≈0.315（官方 -70%）；honey 2.508/4.317≈0.581（官方 -60%）。
 *  官方 2.508 m/s 对应 ~60% reduction 是相对疾跑基准，本项目按 WALK=4.3 统一折算取 0.4。 */
export const SLIME_WALK_FACTOR = 0.315;
export const HONEY_WALK_FACTOR = 0.4;
/** 蜂蜜块跳跃高度 3/16 格 vs 正常 1¼ 格 → 0.15；速度按 √h 折算 ≈0.387。 */
export const HONEY_JUMP_FACTOR = 0.387;

export function stickyFallFactor(t: number): number {
  if (t === SLIME_BLOCK) return 0;
  if (t === HONEY_BLOCK) return HONEY_FALL_FACTOR;
  return 1;
}
export function stickyWalkFactor(t: number): number {
  if (t === SLIME_BLOCK) return SLIME_WALK_FACTOR;
  if (t === HONEY_BLOCK) return HONEY_WALK_FACTOR;
  return 1;
}
export function stickyJumpFactor(t: number): number {
  return t === HONEY_BLOCK ? HONEY_JUMP_FACTOR : 1;
}
/** 粘液块反弹：incident 为落地瞬间的下落速度绝对值（正数）。潜行 → 0。 */
export function slimeBounceVelocity(incident: number, sneaking: boolean): number {
  if (sneaking || incident <= 0) return 0;
  return Math.min(SLIME_BOUNCE_CAP, incident * SLIME_BOUNCE_RATIO);
}
/** 蜂蜜块侧面滑落：下行速度上限（官方「慢速下滑、不受摔伤」；本项目取 2 格/秒近似）。 */
export const HONEY_SLIDE_MAX_FALL = 2;

/* ============================================================
   R41（2026-11-15）活塞移动对实体的效果
   官方 /w/Slime_Block：活塞推动粘液块时，被推入实体所在格 → 实体沿推动方向弹射
   初速 20 格/秒；粘液/蜂蜜块移动时，站在其顶部的实体随块移动（不弹射）。
   收回（粘性拉回）对顶部实体同样随块移动，不弹射（官方收回为「拉」语义）。
============================================================ */
/** 官方弹射初速 20 格/秒（本项目 GRAVITY=32，弹射 ≈ 6.25 格抬升）。 */
export const SLIME_LAUNCH_SPEED = 20;

export interface PistonEntityEffect {
  /** 弹射（速度增量，格/秒）——优先于随块移动。 */
  launch: boolean;
  /** 顶部随块移动（位置增量 = 方块位移向量）。 */
  carry: boolean;
  dx: number; dy: number; dz: number;
}

const NO_EFFECT: PistonEntityEffect = { launch: false, carry: false, dx: 0, dy: 0, dz: 0 };

/** 活塞移动对玩家的效果（纯函数，redstone_ext 运行时与 node 契约共用）。
 *  - launch：任一 slime 方块的「目标格」落入玩家身体占据格 → 沿推动方向 +20 格/秒。
 *  - carry：否则玩家脚下方块恰是某次移动的「源格」→ 玩家位置随块平移 1 格。
 *  身体格由调用方给（脚部 + 头部两格），脚下方块 y-0.1 由调用方取整。 */
export function pistonEntityEffect(
  moves: ReadonlyArray<StickyMove>, dir: number,
  bodyCells: ReadonlyArray<Cell>, standCell: Cell | null,
): PistonEntityEffect {
  const [dx, dy, dz] = PISTON_DIRS[dir & 7] ?? PISTON_DIRS[0];
  const eq = (a: Cell, b: Cell) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  for (const mv of moves) {
    if (mv.t !== SLIME_BLOCK) continue;
    for (const b of bodyCells) {
      if (eq(mv.to, b)) return { launch: true, carry: false, dx: dx * SLIME_LAUNCH_SPEED, dy: dy * SLIME_LAUNCH_SPEED, dz: dz * SLIME_LAUNCH_SPEED };
    }
  }
  if (standCell) {
    for (const mv of moves) {
      if (eq(mv.from, standCell)) return { launch: false, carry: true, dx: mv.to[0] - mv.from[0], dy: mv.to[1] - mv.from[1], dz: mv.to[2] - mv.from[2] };
    }
  }
  return NO_EFFECT;
}

/* player.ts 经 globalThis 钩子消费本模块（避免 player → sticky_rules 的新增 import
 * 打断 test/contracts 的 STUB_SOURCE 硬拷贝桩；同 chest / minecart / piston 的既有约定）。 */
export interface StickyRulesHook {
  SLIME_BLOCK: number; HONEY_BLOCK: number;
  stickyFallFactor: typeof stickyFallFactor;
  stickyWalkFactor: typeof stickyWalkFactor;
  stickyJumpFactor: typeof stickyJumpFactor;
  slimeBounceVelocity: typeof slimeBounceVelocity;
  HONEY_SLIDE_MAX_FALL: number;
}
export const STICKY_RULES_HOOK_KEY = '__mcStickyRules';
(globalThis as Record<string, unknown>)[STICKY_RULES_HOOK_KEY] = {
  SLIME_BLOCK, HONEY_BLOCK, stickyFallFactor, stickyWalkFactor, stickyJumpFactor,
  slimeBounceVelocity, HONEY_SLIDE_MAX_FALL,
} satisfies StickyRulesHook;
