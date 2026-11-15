/* 我的世界 — 网页版
 * 红石 V（D613）纯规则层：阳光探测器信号曲线 / 目标方块命中强度 / 活塞推动规划。
 * 零 world 依赖（只依赖 blocktables 的方块 ID 与谓词）→ node 直跑的契约测试可覆盖。
 *
 * 官方依据（2026-11-12 实抓）：
 *   /w/Daylight_Detector —— 普通模式输出只取决于「内部天空光照」（方块光完全不影响）；
 *     晴天满光照 15、午夜 0；反相模式 = 15 − 内部天空光照（晴天午夜 11，因夜间天空光照为 4）；
 *     雨/雪天峰值降到 12；右键切换反相；每 20 游戏刻（1s）刷新；不充能毗邻方块。
 *     官方逐刻时间表（晴天）：信号 15 覆盖 4295-7705、0 覆盖 13670-22330，
 *     两端各用 5965 刻线性过渡 → 本模块按该折线建模（中间档与官方表最多差 1 级，见日志）。
 *   /w/Target —— 弹射物命中 → 信号 1-15（越靠中心越强）；箭/三叉戟持续 20 刻（1s）。
 *   /w/Piston —— 最多推动 12 格；任一格不可推则整个活塞不伸出；粘性活塞收回时拉回 1 格；
 *     方块实体（箱子/熔炉/漏斗/酿造台/发射器/投掷器/音符盒/唱片机/附魔台/铁砧/砂轮/展示框）
 *     与基岩/黑曜石/已伸出的活塞/活塞头不可推。
 */
import {
  AIR, WATER, LAVA, BEDROCK, OBSIDIAN, CHEST, BREWING_STAND, ENCHANTING_TABLE, ANVIL, GRINDSTONE,
  NOTE_BLOCK, JUKEBOX, ITEM_FRAME, TALL_GRASS, DANDELION, POPPY, CANDLE, SUGAR_CANE, SNOW_LAYER,
  isChest, isFurnace, isHopper, isDispenser, isDropper, isPiston, isPistonHead, pistonExtended, isBed, isDoor,
  isCrop, isRedstoneWire, isTripwire, isTripwireHook, isPlate,
  PISTON_DIRS,
} from './blocktables';

/** 一天的游戏刻数（官方 24000）。 */
export const DAY_TICKS = 24000;
/** 晴天满信号平台区间（官方表：信号 15 覆盖 4295-7705）。 */
export const NOON_START = 4295, NOON_END = 7705;
/** 夜间零信号区间（官方表：信号 0 覆盖 13670-22330）。 */
export const NIGHT_START = 13670, NIGHT_END = 22330;
/** 夜间内部天空光照（官方：晴天午夜反相输出 11 = 15 − 4）。 */
export const NIGHT_SKY = 4;
/** 雨/雪天的信号峰值系数（官方：雨天峰值 12 = 15 × 0.8）。 */
export const PRECIP_FACTOR = 0.8;
/** 活塞单次最多推动的方块数（官方 12）。 */
export const PISTON_PUSH_LIMIT = 12;

/* —— 官方逐刻时间表（/w/Daylight_Detector 晴天列）——
 * 下降段：从 7705 起信号 15 → 1 的档位起点；上升段：从 22331 起信号 1 → 15 的档位起点（跨零点）。
 * 直接查表比折线近似更接近官方（折线在黎明段会低估 3 级）。 */
const FALL_LEVEL_STARTS = [7705, 8826, 9557, 10136, 10629, 11067, 11465, 11835, 12041, 12233, 12471, 12705, 12931, 13219];
const RISE_LEVEL_STARTS = [22331, 22782, 23070, 23297, 23530, 23768, 23961,
  DAY_TICKS + 167, DAY_TICKS + 536, DAY_TICKS + 934, DAY_TICKS + 1372, DAY_TICKS + 1866,
  DAY_TICKS + 2445, DAY_TICKS + 3176, DAY_TICKS + 4295];

/** 官方时间表查值：返回 0-15 的「内部天空光照档位」（晴天、无遮挡）。 */
export function skyLevelAt(timeOfDay: number): number {
  const t = ((timeOfDay % DAY_TICKS) + DAY_TICKS) % DAY_TICKS;
  if (t >= NOON_START && t <= NOON_END) return 15;
  if (t >= NIGHT_START && t <= NIGHT_END) return 0;
  if (t > NOON_END && t < NIGHT_START) {
    let level = 15;
    for (const s of FALL_LEVEL_STARTS) if (t >= s) level--;
    return Math.max(1, level);
  }
  // 上升段（跨零点）：把 0..4295 映射到 24000 之后，与 22331..23961 连成一条
  const u = t < NOON_START ? t + DAY_TICKS : t;
  let level = 0;
  for (const s of RISE_LEVEL_STARTS) if (u >= s) level++;
  return Math.min(15, level);
}

/** 昼夜亮度系数 0..1（= 内部天空光照 / 15，供反相模式与外部查询使用）。 */
export function daylightFactor(timeOfDay: number): number {
  return skyLevelAt(timeOfDay) / 15;
}

/** 天气系数：雨/雪 0.8，其余 1。 */
export const precipFactor = (rain: boolean): number => (rain ? PRECIP_FACTOR : 1);

/** 普通模式信号（0-15）：官方「阳光越强输出越强」，雨雪峰值 12。 */
export function daylightLevel(timeOfDay: number, rain = false): number {
  const l = skyLevelAt(timeOfDay) * precipFactor(rain);
  return Math.max(0, Math.min(15, Math.round(l)));
}

/** 反相模式信号（0-15）= 15 − 内部天空光照（内部天空光照 = 4 + 11 × 档位/15）。 */
export function daylightInvertedLevel(timeOfDay: number, rain = false): number {
  const sky = NIGHT_SKY + (15 - NIGHT_SKY) * (skyLevelAt(timeOfDay) / 15) * precipFactor(rain);
  return Math.max(0, Math.min(15, Math.round(15 - sky)));
}

/** 目标方块命中强度（官方 1-15，越靠中心越强）：offset 为命中点相对方块中心的格内偏移。 */
export function targetLevelFromHit(dx: number, dy: number, dz: number): number {
  const d = Math.hypot(dx, dy, dz);
  return Math.max(1, Math.min(15, Math.round(15 - d * 28)));
}

/** 可被活塞推入/覆盖的格（空气、流体、可破坏的小件）。 */
export function pistonReplaceable(t: number): boolean {
  if (t === AIR || t === WATER || t === LAVA) return true;
  if (t === TALL_GRASS || t === DANDELION || t === POPPY || t === CANDLE || t === SUGAR_CANE || t === SNOW_LAYER) return true;
  if (isCrop(t) || isTripwire(t) || isTripwireHook(t) || isPlate(t) || isRedstoneWire(t)) return true;
  return false;
}

/** 不可被活塞推动的方块（官方列表的本项目子集：无世界边界/刷怪笼等未实现项）。 */
export function pistonImmovable(t: number): boolean {
  if (t === BEDROCK || t === OBSIDIAN) return true;
  // R41 修正（官方 /w/Piston：未伸出的活塞可被推动，已伸出的活塞与活塞头不可推）——
  // 此前无条件拦截所有活塞，注释与代码不符；被推活塞保持朝向/粘性/伸缩态（ID 原样搬移）。
  if (isPistonHead(t) || (isPiston(t) && pistonExtended(t))) return true;
  if (isChest(t) || t === CHEST) return true;                   // 方块实体：容器
  if (isFurnace(t) || t === BREWING_STAND || isHopper(t) || isDispenser(t) || isDropper(t)) return true;
  if (t === ENCHANTING_TABLE || t === ANVIL || t === GRINDSTONE || t === NOTE_BLOCK || t === JUKEBOX) return true;
  if (t === ITEM_FRAME) return true;
  if (isBed(t) || isDoor(t)) return true;                       // 多格结构（推动会拆散，官方亦不可推）
  return false;
}

export type PistonGet = (x: number, y: number, z: number) => number;

export interface PistonMove { from: [number, number, number]; to: [number, number, number]; t: number }
export interface PistonPlan {
  ok: boolean;
  reason: 'ok' | 'limit' | 'immovable' | 'blocked' | 'bounds';
  /** 推动链（从近到远；每格沿朝向 +1 移动）。 */
  chain: PistonMove[];
  /** 活塞头将要占据的格。 */
  head: [number, number, number];
}

/** 活塞伸出规划：从正面格起连续收集可推方块，直到遇到可替换格（终点）或不可推方块。 */
export function pistonPlan(get: PistonGet, x: number, y: number, z: number, dir: number, maxY: number): PistonPlan {
  const [dx, dy, dz] = PISTON_DIRS[dir & 7] ?? PISTON_DIRS[0];
  const head: [number, number, number] = [x + dx, y + dy, z + dz];
  const chain: PistonMove[] = [];
  let cx = head[0], cy = head[1], cz = head[2];
  for (;;) {
    if (cy < 0 || cy >= maxY) return { ok: false, reason: 'bounds', chain: [], head };
    const t = get(cx, cy, cz);
    if (pistonReplaceable(t)) return { ok: true, reason: 'ok', chain, head };
    if (pistonImmovable(t)) return { ok: false, reason: 'immovable', chain: [], head };
    if (chain.length >= PISTON_PUSH_LIMIT) return { ok: false, reason: 'limit', chain: [], head };
    chain.push({ from: [cx, cy, cz], to: [cx + dx, cy + dy, cz + dz], t });
    cx += dx; cy += dy; cz += dz;
  }
}

/** 粘性活塞收回时可拉回的方块（头前方那一格的方块；空气/不可推 → 只收头）。 */
export function stickyPullTarget(get: PistonGet, x: number, y: number, z: number, dir: number): { t: number; from: [number, number, number] } | null {
  const [dx, dy, dz] = PISTON_DIRS[dir & 7] ?? PISTON_DIRS[0];
  const fx = x + dx * 2, fy = y + dy * 2, fz = z + dz * 2; // 头在 +1，被推方块在 +2
  const t = get(fx, fy, fz);
  if (t === AIR || pistonImmovable(t)) return null;
  return { t, from: [fx, fy, fz] };
}
