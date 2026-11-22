/* 我的世界 — 网页版 · R83 下界传送门规则（纯函数，零 world/config 依赖，契约可直测）
 *
 * 官方口径（minecraft.wiki/w/Nether_Portal，2026-11-21 实抓）：
 *  - 框架：黑曜石（本项目另有装饰身份 OBSIDIAN_PORTAL_FRAME 843，同样视为框架）；
 *  - 内口最小 2×3、最大 21×21；打火石点燃后内部填充传送门方块；
 *  - 进入下界坐标 ×(1/8)（X/Z），返回主世界 ×8（本项目取 floor，跨维度整页跳转）；
 *  - 站入 1.5s 切换维度（redstone_ext.updatePortalStanding 既有语义）。
 *
 * 本模块只做几何/映射：
 *  - findPortalInterior(get, x, y, z)：从被点击框架格向外找相邻空气内口，洪水填充出
 *    矩形内口并校验四周一圈为框架；失败返回 null（不点火）。
 *  - collectPortalGates(get, x, y, z)：框架被破坏时沿 6 邻收集相连门体（级联熄灭）。
 *  - portalMappedCoord / portalScale：8:1 坐标映射。
 * get 为 (x,y,z)=>blockId 注入，node 契约无需 DOM。 */
import { AIR, OBSIDIAN, OBSIDIAN_PORTAL_FRAME, PORTAL_GATE } from './blocktables';

export interface PortalInterior {
  /** 内口所在竖直平面：'x' = 平面沿 x 展开（法线 z）；'z' = 沿 z 展开（法线 x）。 */
  axis: 'x' | 'z';
  minU: number;
  maxU: number;
  minY: number;
  maxY: number;
  /** 世界坐标内口格（用于填充门体）。 */
  cells: Array<readonly [number, number, number]>;
}

const MAX_PORTAL = 21;
const MIN_WIDTH = 2;
const MIN_HEIGHT = 3;

export const isPortalFrameBlock = (t: number): boolean => t === OBSIDIAN || t === OBSIDIAN_PORTAL_FRAME;
const isInteriorBlock = (t: number): boolean => t === AIR || t === PORTAL_GATE;

const NEIGHBOR_DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0],
];

/** 从被点击的框架格寻找相邻内口并洪水填充；返回矩形内口或 null。
 *  玩家通常点底梁，内口在其正上方；侧面/顶梁同样支持。候选格先试 x-y 平面再试 z-y 平面，
 *  由「矩形四边外一圈全为框架」的校验排除错平面。 */
export function findPortalInterior(
  get: (x: number, y: number, z: number) => number,
  sx: number, sy: number, sz: number,
): PortalInterior | null {
  if (!isPortalFrameBlock(get(sx, sy, sz))) return null;
  for (const [dx, dy, dz] of NEIGHBOR_DIRS) {
    const ix = sx + dx, iy = sy + dy, iz = sz + dz;
    if (!isInteriorBlock(get(ix, iy, iz))) continue;
    for (const axis of ['x', 'z'] as const) {
      const r = floodInterior(get, ix, iy, iz, axis);
      if (r) return r;
    }
  }
  return null;
}

function floodInterior(
  get: (x: number, y: number, z: number) => number,
  ix: number, iy: number, iz: number, axis: 'x' | 'z',
): PortalInterior | null {
  const uOf = (x: number, z: number): number => axis === 'x' ? x : z;
  const world = (u: number, y: number): readonly [number, number, number] =>
    axis === 'x' ? [u, y, iz] as const : [ix, y, u] as const;
  const startU = uOf(ix, iz);
  const seen = new Set<number>();
  const queue: Array<readonly [number, number]> = [[startU, iy]];
  const cells: Array<readonly [number, number, number]> = [];
  let minU = startU, maxU = startU, minY = iy, maxY = iy;
  while (queue.length) {
    const [u, y] = queue.pop()!;
    const key = (u + 32768) * 65536 + (y + 32768);
    if (seen.has(key)) continue;
    seen.add(key);
    if (seen.size > MAX_PORTAL * MAX_PORTAL) return null;
    const [wx, wy, wz] = world(u, y);
    const t = get(wx, wy, wz);
    if (!isInteriorBlock(t)) return null; // 遇到非框架/非空气（漏口）→ 不成立
    cells.push([wx, wy, wz]);
    minU = Math.min(minU, u); maxU = Math.max(maxU, u);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    if (maxU - minU + 1 > MAX_PORTAL || maxY - minY + 1 > MAX_PORTAL) return null;
    for (const [du, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nu = u + du, ny = y + dy;
      const [nx, _, nz] = world(nu, ny);
      const nt = get(nx, ny, nz);
      if (isPortalFrameBlock(nt)) continue; // 边界：停在框架（校验在下方统一做）
      if (!isInteriorBlock(nt)) return null;
      queue.push([nu, ny]);
    }
  }
  const w = maxU - minU + 1, h = maxY - minY + 1;
  if (w < MIN_WIDTH || h < MIN_HEIGHT) return null;
  // 矩形完整性：洪水填充已保证内部连通且无漏口；再校验内口矩形四边外一圈全为框架。
  for (let u = minU - 1; u <= maxU + 1; u++) {
    for (const y of [minY - 1, maxY + 1]) {
      const [wx, wy, wz] = world(u, y);
      if (!isPortalFrameBlock(get(wx, wy, wz))) return null;
    }
  }
  for (let y = minY; y <= maxY; y++) {
    for (const u of [minU - 1, maxU + 1]) {
      const [wx, wy, wz] = world(u, y);
      if (!isPortalFrameBlock(get(wx, wy, wz))) return null;
    }
  }
  // 矩形内所有格必须都是空气/门体（洪水填充的 seen 集是否覆盖完整矩形）
  if (cells.length !== w * h) return null;
  return { axis, minU, maxU, minY, maxY, cells };
}

/** 框架被破坏时收集 6 邻相连的门体（级联熄灭；上限 21×21 内口规模）。 */
export function collectPortalGates(
  get: (x: number, y: number, z: number) => number,
  x: number, y: number, z: number,
): Array<readonly [number, number, number]> {
  const out: Array<readonly [number, number, number]> = [];
  const seen = new Set<string>();
  const queue: Array<readonly [number, number, number]> = [];
  const push = (ax: number, ay: number, az: number) => {
    const k = ax + ',' + ay + ',' + az;
    if (seen.has(k)) return;
    seen.add(k);
    if (get(ax, ay, az) === PORTAL_GATE) queue.push([ax, ay, az]);
  };
  push(x, y, z);
  while (queue.length) {
    const [cx, cy, cz] = queue.pop()!;
    out.push([cx, cy, cz]);
    if (out.length > MAX_PORTAL * MAX_PORTAL + 8) break;
    push(cx + 1, cy, cz); push(cx - 1, cy, cz);
    push(cx, cy + 1, cz); push(cx, cy - 1, cz);
    push(cx, cy, cz + 1); push(cx, cy, cz - 1);
  }
  return out;
}

/** 下界坐标映射比例（官方 8:1）。 */
export const PORTAL_SCALE = 8;
/** 进入下界时坐标除以 8（floor），返回主世界时乘 8。 */
export function portalMappedCoord(value: number, enteringNether: boolean): number {
  return enteringNether ? Math.floor(value / PORTAL_SCALE) : Math.trunc(value * PORTAL_SCALE);
}
/** 维度切换时的坐标缩放：目标 nether = 进入下界；源 nether = 返回主世界；其余不变。 */
export function portalScaleFor(fromWorld: string, toWorld: string): ((v: number) => number) | null {
  // 仅主世界 ↔ 下界 8:1；末地与其他维度切换不做坐标缩放。
  if (toWorld === 'nether' && (fromWorld === 'natural' || fromWorld === 'fantasy')) return v => portalMappedCoord(v, true);
  if (fromWorld === 'nether' && toWorld !== 'nether') return v => portalMappedCoord(v, false);
  return null;
}