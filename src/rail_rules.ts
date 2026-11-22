/* 我的世界 — 网页版
 * 红石 IV（D466）铁轨纯规则层（零 world/THREE 依赖，node 可直跑）。
 * 官方依据（minecraft.wiki，/w/Rail、/w/Powered_Rail、/w/Detector_Rail 2026-11-11 经 r.jina.ai 实抓）：
 *   - 铁轨 6 铁锭 + 木棍 → 16；充能铁轨 6 金锭 + 木棍 + 红石粉 → 6；探测铁轨 6 铁锭 + 石质压力板 + 红石粉 → 6；
 *   - 轨道形状由相邻铁轨自动连接（直线 / 弯轨），放置/破坏时邻轨重排；
 *   - 探测铁轨：矿车经过 → 输出信号 15；矿车离开 → 熄灭；
 *   - 充能铁轨：供能 → 加速（9.375 级速度梯度，本项目简化为固定加速）。
 * 简化（与原版的已知差异，详见 docs/minecraft-alignment.md）：
 *   - 只支持平轨（无斜坡轨道；官方 10 形状含 4 上坡）；
 *   - 形状只编码连接方向（官方含 ascending 位）；
 *   - 轨道为扩展方块（>255，Chunk.ext 旁表 + 专用池化渲染），不进区块网格。
 */
import {
  RAIL_X, RAIL_Z, RAIL_NX, RAIL_NW, RAIL_SX, RAIL_SW,
  PRAIL_X_OFF, PRAIL_X_ON, PRAIL_Z_OFF, PRAIL_Z_ON,
  DRAIL_X_OFF, DRAIL_X_ON, DRAIL_Z_OFF, DRAIL_Z_ON,
  ARAIL_X_OFF, ARAIL_X_ON, ARAIL_Z_OFF, ARAIL_Z_ON,
  isRailFamily, isRail, isPrail, isDrail, isArail, prailOn, drailOn, arailOn, railAxisOf,
} from './blocks';

export type RsGet = (x: number, y: number, z: number) => number;

/** 四向连接探测：东(+x)/西(-x)/南(+z)/北(-z) 是否有同族轨道。 */
export interface RailLinks { e: boolean; w: boolean; s: boolean; n: boolean }

/** 由连接关系推导轨道形状 ID（family = 铁轨/充能铁轨/探测铁轨的基段）。
 *  两相反向 → 直线；两垂直 → 弯轨；单连接/三向以上 → 取可用方向的直线（官方 T 岔取弯轨，简化直线）。 */
export function railShapeOf(links: RailLinks, base: number): number {
  const ew = links.e && links.w;
  const ns = links.n && links.s;
  if (base === RAIL_X) {
    // 弯轨只在恰好两垂直连接时形成
    if (links.n && links.e && !links.w && !links.s) return RAIL_NX;
    if (links.n && links.w && !links.e && !links.s) return RAIL_NW;
    if (links.s && links.e && !links.w && !links.n) return RAIL_SX;
    if (links.s && links.w && !links.e && !links.n) return RAIL_SW;
    return links.e || links.w || !links.n ? RAIL_X : RAIL_Z;
  }
  // 充能/探测铁轨只有直线：轴向 = 有东西连接 → x，否则 z
  void ew; void ns;
  return (base === RAIL_X || base === RAIL_Z) ? (links.e || links.w ? RAIL_X : RAIL_Z) : base;
}

/** 扫描四邻的轨道连接（get 为方块读取回调）。 */
export function railLinksAt(get: RsGet, x: number, y: number, z: number): RailLinks {
  return {
    e: isRailFamily(get(x + 1, y, z)),
    w: isRailFamily(get(x - 1, y, z)),
    s: isRailFamily(get(x, y, z + 1)),
    n: isRailFamily(get(x, y, z - 1)),
  };
}

/** 同族基段：铁轨 → RAIL_X；充能/探测/激活铁轨 → 各自 OFF 基段。 */
export function railBaseOf(t: number): number {
  if (isRail(t)) return RAIL_X;
  if (isPrail(t)) return PRAIL_X_OFF;
  if (isDrail(t)) return DRAIL_X_OFF;
  if (isArail(t)) return ARAIL_X_OFF;
  return RAIL_X;
}

/** 重排目标 ID：给定当前 id 与新连接，产出同族同通断的新形状/轴向。 */
export function railRetarget(t: number, links: RailLinks): number {
  if (isRail(t)) return railShapeOf(links, RAIL_X);
  const on = isPrail(t) ? prailOn(t) : isDrail(t) ? drailOn(t) : arailOn(t);
  const axis: 0 | 1 = links.e || links.w ? 0 : 1;
  if (isPrail(t)) return axis === 0 ? (on ? PRAIL_X_ON : PRAIL_X_OFF) : (on ? PRAIL_Z_ON : PRAIL_Z_OFF);
  if (isArail(t)) return axis === 0 ? (on ? ARAIL_X_ON : ARAIL_X_OFF) : (on ? ARAIL_Z_ON : ARAIL_Z_OFF);
  return axis === 0 ? (on ? DRAIL_X_ON : DRAIL_X_OFF) : (on ? DRAIL_Z_ON : DRAIL_Z_OFF);
}

/** 矿车沿轨道前进：从进入方向得出离开方向（直线直行、弯轨转弯）。
 *  enter = 进入本格的方向向量（矿车来的方向）；返回离开方向（单位向量），无有效连接 → null（停车）。 */
export function railExitDir(shape: number, enter: [number, number]): [number, number] | null {
  // 各形状的连接方向集合（单位向量）
  const CONN: ReadonlyArray<readonly [number, number][]> = [
    [[1, 0], [-1, 0]],   // RAIL_X：东西
    [[0, 1], [0, -1]],   // RAIL_Z：南北
    [[0, -1], [1, 0]],   // RAIL_NX：北(+z 的反)-东
    [[0, -1], [-1, 0]],  // RAIL_NW：北-西
    [[0, 1], [1, 0]],    // RAIL_SX：南-东
    [[0, 1], [-1, 0]],   // RAIL_SW：南-西
  ];
  const idx = isRail(shape) ? shape - RAIL_X : railAxisOf(shape) === 0 ? 0 : 1;
  const conns = CONN[idx]!;
  // 来向侧 = 与运动方向相反的邻边；必须是本轨的连接边（否则非法进入 → 停车）
  const back: [number, number] = [-enter[0], -enter[1]];
  const entryOk = conns.some(c => c[0] === back[0] && c[1] === back[1]);
  if (!entryOk) return null;
  // 出口 = 另一侧连接边（直线 = 继续直行；弯轨 = 转向）
  const exit = conns.find(c => !(c[0] === back[0] && c[1] === back[1]))!;
  return [exit[0], exit[1]];
}
