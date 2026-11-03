/* 我的世界 — 网页版
 * 画（Painting）纯规则：尺寸表、贴墙锚点、占用格、AABB 与射线求交。
 * 刻意不 import three / DOM / world：契约测试可直接在 node 里跑（与 mobrules / brew_rules 同型）。
 *
 * 坐标约定：画的锚点 (x,y,z) 是「占据体积的最小角」，即沿 h 轴的第 0 列、最下面一层。
 * f = 墙面外法线方向：0:+X、1:-X、2:+Z、3:-Z。
 * h 轴取「面朝该法线时的右手方向」，与平面几何的局部 +X 对齐（见 painting.ts 的 rotY）：
 *   f0 → (0,0,-1)、f1 → (0,0,+1)、f2 → (+1,0,0)、f3 → (-1,0,0)。
 */

export interface PaintingFacing {
  nx: number; nz: number;   // 外法线（水平）
  hx: number; hz: number;   // 宽度轴（与法线垂直）
  rotY: number;             // 平面网格绕 Y 的旋转（局部 +Z 对齐法线、局部 +X 对齐 h 轴）
}

/** 四向贴墙（官方画只能挂在方块的垂直面上，不能挂天花板/地面）。 */
export const PAINTING_FACINGS: ReadonlyArray<PaintingFacing> = [
  { nx: 1, nz: 0, hx: 0, hz: -1, rotY: Math.PI / 2 },
  { nx: -1, nz: 0, hx: 0, hz: 1, rotY: -Math.PI / 2 },
  { nx: 0, nz: 1, hx: 1, hz: 0, rotY: 0 },
  { nx: 0, nz: -1, hx: -1, hz: 0, rotY: Math.PI },
];

/**
 * 每种图案的原始像素尺寸（16 px/格，官方画作同样是方形像素）。
 * 索引 0..4 为早期 5 幅；5..9 对应官方新增的大尺寸画布（3×3 / 3×4 / 4×2 / 4×3 / 4×4）。
 * 官方共 47 幅画作，本项目取 10 幅程序化图案覆盖全部 9 种官方尺寸（边界见 alignment）。
 */
export const PAINTING_MOTIF_SIZE: ReadonlyArray<{ w: number; h: number }> = [
  { w: 2, h: 2 }, { w: 2, h: 2 }, { w: 2, h: 1 }, { w: 1, h: 2 }, { w: 1, h: 1 },
  { w: 3, h: 3 }, { w: 3, h: 4 }, { w: 4, h: 2 }, { w: 4, h: 3 }, { w: 4, h: 4 },
];

/** 图案总数（painting.ts 的程序化图集按此数量生成）。 */
export const PAINTING_MOTIF_COUNT = 10;

/** 单幅画的最大边长（官方最大画布 4×4）。 */
export const PAINTING_MAX_SPAN = 4;

/**
 * 以点击格为中心量到的可用空间（单位：格）。
 *  left/right = 沿墙面宽度轴（h 轴）左右两侧连续可用的格数（不含中心格）
 *  down/up    = 竖直方向中心格上下两侧连续可用的格数（不含中心格）
 */
export interface PaintingSpace {
  left: number; right: number; down: number; up: number;
}

/**
 * 官方 9 种画布尺寸（minecraft.wiki/w/Painting「Canvases」）：
 * 1×1、1×2、2×1、2×2、3×3、3×4、4×2、4×3、4×4。
 * 按面积降序排列——放置时取「可用空间内面积最大的尺寸」（官方：从可用空间里挑最大画布再随机）。
 */
export const PAINTING_SIZES: ReadonlyArray<{ w: number; h: number; motifs: readonly number[] }> = [
  { w: 4, h: 4, motifs: [9] },
  { w: 4, h: 3, motifs: [8] },
  { w: 3, h: 4, motifs: [6] },
  { w: 3, h: 3, motifs: [5] },
  { w: 4, h: 2, motifs: [7] },
  { w: 2, h: 2, motifs: [0, 1] },
  { w: 2, h: 1, motifs: [2] },
  { w: 1, h: 2, motifs: [3] },
  { w: 1, h: 1, motifs: [4] },
];

/**
 * 宽度 w 的画以点击格为中心时，两侧各需要几格（偶数宽有两种镜像，与 paintingAnchors 对齐）。
 *  奇数 w=2k+1 → 左右各 k 格；偶数 w=2k → {k-1, k} 或 {k, k-1}。
 */
function widthNeed(w: number): Array<[number, number]> {
  if (w % 2 === 1) { const k = (w - 1) >> 1; return [[k, k]]; }
  const k = w >> 1; return [[k - 1, k], [k, k - 1]];
}

/** 高度 h 的画以点击格为中心时，上下各需要几格（偶数高有两种镜像）。 */
function heightNeed(h: number): Array<[number, number]> {
  if (h % 2 === 1) { const k = (h - 1) >> 1; return [[k, k]]; }
  const k = h >> 1; return [[k - 1, k], [k, k - 1]];
}

/** 某官方尺寸能否放进给定空间（宽高各取一种镜像组合）。 */
export function paintingSizeFits(w: number, h: number, s: PaintingSpace): boolean {
  for (const [l, r] of widthNeed(w)) {
    if (l > s.left || r > s.right) continue;
    for (const [d, u] of heightNeed(h)) {
      if (d <= s.down && u <= s.up) return true;
    }
  }
  return false;
}

/** 能放进该空间的全部官方尺寸（按面积降序）。 */
export function paintingSizesInSpace(s: PaintingSpace): Array<{ w: number; h: number; motifs: readonly number[] }> {
  return PAINTING_SIZES.filter(z => paintingSizeFits(z.w, z.h, s));
}

/**
 * 取面积最大的可放尺寸集合（可能并列，官方是「随机挑一个最大画布」）。
 * 放不下任何官方尺寸时返回空数组。
 */
export function paintingMaxSizes(s: PaintingSpace): Array<{ w: number; h: number; motifs: readonly number[] }> {
  const ok = paintingSizesInSpace(s);
  if (!ok.length) return [];
  const maxArea = ok.reduce((a, z) => Math.max(a, z.w * z.h), 0);
  return ok.filter(z => z.w * z.h === maxArea);
}

/** 由点击面的法线求朝向索引；天花板/地面（fy ≠ 0）或非法法线返回 null。 */
export function paintingFacingOf(fx: number, fy: number, fz: number): number | null {
  if (fy !== 0) return null;
  if (fx === 1 && fz === 0) return 0;
  if (fx === -1 && fz === 0) return 1;
  if (fx === 0 && fz === 1) return 2;
  if (fx === 0 && fz === -1) return 3;
  return null;
}

/** 画占据的方块格（w 列 × h 层，全部应是空气）。 */
export function paintingCells(ax: number, ay: number, az: number, f: number, w: number, h: number): Array<[number, number, number]> {
  const F = PAINTING_FACINGS[f];
  const out: Array<[number, number, number]> = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out.push([ax + F.hx * i, ay + j, az + F.hz * i]);
  return out;
}

/** 画背后的墙格（每个占用格正后方一格，须为实心方块）。 */
export function paintingWallCells(ax: number, ay: number, az: number, f: number, w: number, h: number): Array<[number, number, number]> {
  const F = PAINTING_FACINGS[f];
  return paintingCells(ax, ay, az, f, w, h).map(([x, y, z]) => [x - F.nx, y, z - F.nz] as [number, number, number]);
}

/**
 * 候选锚点：以点击格为中心向四周扩张（官方：画以点击位置为中心）。
 * 偶数尺寸无法严格居中，两侧各给一个候选（多出的 1 列分别落在 h 轴的 +侧 / −侧、y 轴的 +侧 / −侧）；
 * 候选按「先左上偏置、再逐个镜像」排列，运行时逐个试放，第一个放得下的即采用。
 */
export function paintingAnchors(cx: number, cy: number, cz: number, f: number, w: number, h: number): Array<[number, number, number]> {
  const F = PAINTING_FACINGS[f];
  const hxA = (w - 1) >> 1, hxB = w >> 1;   // 偶数宽：多出的 1 列落 +h 侧 或 −h 侧
  const vyA = (h - 1) >> 1, vyB = h >> 1;   // 偶数高：多出的 1 层落 +y 侧 或 −y 侧
  const out: Array<[number, number, number]> = [];
  const seen = new Set<string>();
  for (const hx of [hxB, hxA]) {
    for (const vy of [vyB, vyA]) {
      const a: [number, number, number] = [cx - F.hx * hx, cy - vy, cz - F.hz * hx];
      const k = a[0] + ',' + a[1] + ',' + a[2];
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(a);
    }
  }
  return out;
}

/** 画的轴对齐包围盒（世界坐标；厚度 0.1 格，贴墙面向外）。 */
export function paintingBox(p: { x: number; y: number; z: number; f: number; w: number; h: number }) {
  const F = PAINTING_FACINGS[p.f];
  const x0 = p.x, x1 = p.x + F.hx * (p.w - 1);
  const z0 = p.z, z1 = p.z + F.hz * (p.w - 1);
  const minX = Math.min(x0, x1), maxX = Math.max(x0, x1) + 1;
  const minZ = Math.min(z0, z1), maxZ = Math.max(z0, z1) + 1;
  const minY = p.y, maxY = p.y + p.h;
  // 厚度沿法线：从墙面（格边界）向外 0.1
  const T = 0.1;
  if (F.nx === 1) return { minX: minX + 0, maxX: minX + T, minY, maxY, minZ, maxZ };
  if (F.nx === -1) return { minX: maxX - T, maxX, minY, maxY, minZ, maxZ };
  if (F.nz === 1) return { minX, maxX, minY, maxY, minZ: minZ, maxZ: minZ + T };
  return { minX, maxX, minY, maxY, minZ: maxZ - T, maxZ };
}

/** 射线 × AABB（slab 法）。返回命中距离（沿射线），未命中返回 null。 */
export function rayPainting(
  ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
  box: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number },
  maxD: number,
): number | null {
  let tmin = 0, tmax = maxD;
  const axes: Array<[number, number, number, number]> = [
    [ox, dx, box.minX, box.maxX],
    [oy, dy, box.minY, box.maxY],
    [oz, dz, box.minZ, box.maxZ],
  ];
  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return null;
      continue;
    }
    let t0 = (lo - o) / d, t1 = (hi - o) / d;
    if (t0 > t1) { const t = t0; t0 = t1; t1 = t; }
    if (t0 > tmin) tmin = t0;
    if (t1 < tmax) tmax = t1;
    if (tmin > tmax) return null;
  }
  return tmin;
}
