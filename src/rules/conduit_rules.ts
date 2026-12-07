/* 我的世界 — 网页版
 * 潮涌核心纯规则（第6波，2026-11-21；无 DOM / 无运行时状态，node 契约可直接加载）。
 *
 * 官方依据（minecraft.wiki/w/Conduit，2026-11-21 经 https://r.jina.ai 实抓）：
 *  - 框架：三块 5×5「开口方框」分别位于过核心的 XZ / XY / YZ 三个平面（方框 = 5×5 外圈，
 *    不是实心面），并集 42 格；至少 16 格才激活，完整 42 格半径 96。
 *  - 水体：核心必须位于 3×3×3 水体中心（保留核心自身，其余 26 格全为水）。
 *  - 半径（官方按框数分级）：16→32、21→48、28→64、35→80、42→96。
 *  - 效果：潮涌能量（水下呼吸 + 夜视 + 急迫）；完整框架时每 2s 对 8 格内敌对水生生物 4 点伤害。
 *  - 发光：亮度 15（与是否激活无关；EMISSION 表已登记）。
 * 本项目口径：核心以 WATER 方块判水（水源/流动同 ID）；效果只对玩家结算（单人语义，同喷溅边界）；
 *   框架方块集 = 海晶石(788)/海晶灯(787)/海晶石砖(986)/暗海晶石(987)（官方四类，排除台阶/楼梯/墙）。
 * 性能：扫描只发生在放置登记表（interaction.conduitPlaced，通常 ≤4 个）与 main 的 1s 节拍，
 *   单核每次 ≤ 42 框架 + 26 水体查表；不做区块全扫、不新增每帧逻辑。
 */
import {
  CONDUIT, CONDUIT_MIN_FRAME, CONDUIT_MAX_FRAME, CONDUIT_WATER_SHELL,
  PRISMARINE_BRICKS, DARK_PRISMARINE, WATER,
} from '../blocks';
import { OCEAN_BASE } from '../content/wonder_r39_fam_world.ts';

/** 框架方块集（官方 four valid blocks：sea lantern / prismarine / prismarine bricks / dark prismarine）。 */
export const CONDUIT_FRAME_IDS: ReadonlySet<number> = new Set([
  OCEAN_BASE,       // 海晶灯 Sea Lantern
  OCEAN_BASE + 1,   // 海晶石 Prismarine
  PRISMARINE_BRICKS,
  DARK_PRISMARINE,
]);

/** 三向 5×5 开口方框的并集（42 格，去掉核心自身）。顺序固定（确定性，契约可复算）。 */
export const CONDUIT_FRAME_OFFSETS: ReadonlyArray<readonly [number, number, number]> = (() => {
  const out: Array<readonly [number, number, number]> = [];
  const seen = new Set<string>();
  const push = (x: number, y: number, z: number) => {
    const k = x + ',' + y + ',' + z;
    if (seen.has(k)) return;
    seen.add(k);
    out.push([x, y, z]);
  };
  // XZ 平面（y=0）：|x|==2 或 |z|==2
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
    if (Math.abs(x) === 2 || Math.abs(z) === 2) push(x, 0, z);
  }
  // XY 平面（z=0）
  for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) {
    if (Math.abs(x) === 2 || Math.abs(y) === 2) push(x, y, 0);
  }
  // YZ 平面（x=0）
  for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) {
    if (Math.abs(y) === 2 || Math.abs(z) === 2) push(0, y, z);
  }
  return out;
})();

/** 3×3×3 水体壳（26 格偏移；核心自身除外）。 */
export const CONDUIT_WATER_OFFSETS: ReadonlyArray<readonly [number, number, number]> = (() => {
  const out: Array<readonly [number, number, number]> = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    if (x !== 0 || y !== 0 || z !== 0) out.push([x, y, z]);
  }
  return out;
})();

/** 框数 → 半径（官方分级；<16 = 0 未激活）。 */
export function conduitRange(frame: number): number {
  if (frame < CONDUIT_MIN_FRAME) return 0;
  if (frame >= CONDUIT_MAX_FRAME) return 96;
  if (frame >= 35) return 80;
  if (frame >= 28) return 64;
  if (frame >= 21) return 48;
  return 32;
}

/** 统计核心周围的框架方块数（scan 注入世界查询；只数官方四类方块）。 */
export function conduitFrameCount(cx: number, cy: number, cz: number, scan: (x: number, y: number, z: number) => number): number {
  let n = 0;
  for (const [dx, dy, dz] of CONDUIT_FRAME_OFFSETS) if (CONDUIT_FRAME_IDS.has(scan(cx + dx, cy + dy, cz + dz))) n++;
  return n;
}

/** 统计 3×3×3 水体壳中的水格数（官方要求 26/26）。 */
export function conduitWaterShellCount(cx: number, cy: number, cz: number, scan: (x: number, y: number, z: number) => number): number {
  let n = 0;
  for (const [dx, dy, dz] of CONDUIT_WATER_OFFSETS) if (scan(cx + dx, cy + dy, cz + dz) === WATER) n++;
  return n;
}

export interface ConduitState { frame: number; range: number }

/** 单核心激活判定：本体仍是 CONDUIT + 水体壳 26/26 + 框数 ≥16。返回 { frame, range } 或 null。
 *  登记表过期（核心已破坏/替换）时 scan 读不到 CONDUIT → null（同信标模式）。 */
export function conduitStateAt(cx: number, cy: number, cz: number, scan: (x: number, y: number, z: number) => number): ConduitState | null {
  if (scan(cx, cy, cz) !== CONDUIT) return null;
  if (conduitWaterShellCount(cx, cy, cz, scan) < CONDUIT_WATER_SHELL) return null;
  const frame = conduitFrameCount(cx, cy, cz, scan);
  const range = conduitRange(frame);
  return range > 0 ? { frame, range } : null;
}

/** 玩家增益查询：遍历登记表，取范围内等级最高（半径更大）的激活核心。 */
export function conduitBuffAt(
  pos: { x: number; y: number; z: number },
  conduits: Array<{ x: number; y: number; z: number }>,
  scan: (x: number, y: number, z: number) => number,
): ConduitState | null {
  let best: ConduitState | null = null;
  for (const c of conduits) {
    const cx = Math.floor(c.x), cy = Math.floor(c.y), cz = Math.floor(c.z);
    const st = conduitStateAt(cx, cy, cz, scan);
    if (!st) continue;
    // 官方球形范围：玩家中心到核心中心的距离 ≤ 半径
    const d = Math.hypot(pos.x - (cx + 0.5), pos.y + 0.9 - (cy + 0.5), pos.z - (cz + 0.5));
    if (d > st.range) continue;
    if (!best || st.range > best.range) best = st;
  }
  return best;
}

/** 完整框架（42 格）才具备电击能力；返回该核心是否可攻击。 */
export function conduitFullyPowered(st: ConduitState | null): boolean {
  return st !== null && st.frame >= CONDUIT_MAX_FRAME;
}