/* R43 奇观美学专项（2026-11-16）—— 多风格抽象融合装饰库
 *
 * 目标：奇观世界每个非自然造物的审美与壮观效果升级、精细度拉高。
 * 设计语言：五种风格体系，按地标气质分配（可两两融合）：
 *   hallowed  圣辉——石英白体 + 鎏金饰 + 灯笼点睛（神殿/教堂/先贤祠/要塞）
 *   terracotta 赤陶——砂岩体 + 带釉陶瓦马赛克带 + 火焰灯（陵墓/阶梯塔/通天塔）
 *   prismatic 晶簇——钻石体 + 紫水晶饰 + 荧石核 + 冰棱（水晶田/光环/奇观）
 *   obsidian 黑曜——黑曜石体 + 铁框 + 荧石魔核（巨像/方尖碑/通天塔基座）
 *   verdigris 铜绿——铜体 + 苔石 + 樱花冠 + 灯笼（花园/水道/竞技场）
 *
 * 原语全部是纯函数（set/capY/rng 注入，零 world 依赖），在 stamp 主体完成后叠加装饰层；
 * 不重写既有主体几何（风险隔离），只做「材质主题化 + 装饰语言 + 轮廓强化」三层升级。
 * 坐标约定与 worldgen.ts stamp 一致：世界绝对坐标 + capY 限高 + set(..., false)（不进编辑表）。
 */
import {
  QUARTZ, STONE_BRICKS, SANDSTONE, OBSIDIAN, GLOWSTONE, GOLD_BLOCK, DIAMOND_BLOCK,
  ICE, IRON_BLOCK, COPPER_BLOCK, LANTERN, AMETHYST_BLOCK, CHERRY_LEAVES, WOOL_RED, WOOL_WHITE,
} from './blocks';
import { GLAZED_BASE } from './wonder_r39_fam_terracotta';

/* ============ 风格调色板 ============ */
export interface WonderStyle {
  /** 主体材质（大面）。 */
  main: number;
  /** 次级材质（内衬/分段交替）。 */
  secondary: number;
  /** 饰带/镶边（檐口/线脚/鎏金）。 */
  trim: number;
  /** 灯源。 */
  lamp: number;
  /** 点缀（小面积高对比）。 */
  accent: number;
  /** 顶部冠饰。 */
  crown: number;
  /** 马赛克带（glazed 染色序号 0..15 或 -1 = 不用）。 */
  mosaic: readonly number[];
}

export const STYLES: Record<string, WonderStyle> = {
  hallowed: { main: QUARTZ, secondary: STONE_BRICKS, trim: GOLD_BLOCK, lamp: LANTERN, accent: IRON_BLOCK, crown: GLOWSTONE,
    mosaic: [0, 0, 4, 4, 0, 0, 12, 12, 0, 0, 4, 4, 0, 0, 12, 12] }, // 白/黄/淡灰 几何带（带釉序号）
  terracotta: { main: SANDSTONE, secondary: STONE_BRICKS, trim: GLAZED_BASE + 4 /* 黄釉 */, lamp: GLOWSTONE, accent: GLAZED_BASE + 1 /* 橙釉 */, crown: GLAZED_BASE + 14 /* 红釉 */,
    mosaic: [4, 1, 14, 1, 4, 12, 1, 4, 14, 1, 4, 12, 1, 4, 14, 1] }, // 黄/橙/红/灰 火焰带
  prismatic: { main: DIAMOND_BLOCK, secondary: ICE, trim: AMETHYST_BLOCK, lamp: GLOWSTONE, accent: ICE, crown: AMETHYST_BLOCK,
    mosaic: [3, 10, 3, 10, 6, 3, 10, 6, 3, 10, 3, 10, 6, 3, 10, 6] }, // 淡蓝/青/黄绿 冰晶带
  obsidian: { main: OBSIDIAN, secondary: STONE_BRICKS, trim: IRON_BLOCK, lamp: GLOWSTONE, accent: LANTERN, crown: GLOWSTONE,
    mosaic: [8, 15, 8, 15, 8, 15, 8, 15, 8, 15, 8, 15, 8, 15, 8, 15] }, // 灰/黑 条带
  verdigris: { main: COPPER_BLOCK, secondary: STONE_BRICKS, trim: LANTERN, lamp: LANTERN, accent: CHERRY_LEAVES, crown: CHERRY_LEAVES,
    mosaic: [13, 0, 13, 0, 6, 13, 0, 6, 13, 0, 13, 0, 6, 13, 0, 6] }, // 棕/白/黄绿 苔纹带
};

export interface StyleCtx {
  /** 与 worldgen BlockSetter 同形（onlyAir 必传，装饰一律 false = 直接写入）。 */
  set: (x: number, y: number, z: number, t: number, onlyAir: boolean) => void;
  capY: (y: number) => number;
  rng: () => number;
}

const mosaicOf = (st: WonderStyle, i: number): number => st.mosaic[((i % st.mosaic.length) + st.mosaic.length) % st.mosaic.length] >= 0
  ? GLAZED_BASE + st.mosaic[((i % st.mosaic.length) + st.mosaic.length) % st.mosaic.length]
  : st.main;

/* ============ 原语库 ============ */

/** 檐口：y 层外挑一圈（半径 half 外挑 1 格），下挂齿饰（每 2 格一齿，t2 齿色）。 */
export function cornice(ctx: StyleCtx, x: number, y: number, z: number, half: number, t: number, tooth: number): void {
  for (let dx = -half - 1; dx <= half + 1; dx++) for (let dz = -half - 1; dz <= half + 1; dz++) {
    const ax = Math.abs(dx), az = Math.abs(dz);
    if (ax > half || az > half) continue; // 只处理外圈矩形边（方体建筑）
    const edge = ax === half || az === half;
    if (!edge) continue;
    ctx.set(x + dx, ctx.capY(y), z + dz, t, false);
    if (((dx + dz) & 1) === 0) ctx.set(x + dx, ctx.capY(y - 1), z + dz, tooth, false); // 下挂齿
  }
}

/** 圆檐口（圆形主体用）：外挑一圈圆环 + 齿饰。 */
export function corniceRound(ctx: StyleCtx, x: number, y: number, z: number, r: number, t: number, tooth: number): void {
  for (let dx = -r - 1; dx <= r + 1; dx++) for (let dz = -r - 1; dz <= r + 1; dz++) {
    const d2 = dx * dx + dz * dz;
    if (d2 > r * r + 2 || d2 < (r - 1) * (r - 1)) continue;
    ctx.set(x + dx, ctx.capY(y), z + dz, t, false);
    if (((dx + dz) & 1) === 0) ctx.set(x + dx, ctx.capY(y - 1), z + dz, tooth, false);
  }
}

/** 柱廊：沿边线周期立柱（柱身 t / 柱头 trim / 柱础 secondary），gap = 周期。 */
export function colonnade(ctx: StyleCtx, x: number, z: number, y0: number, h: number, half: number, gap: number, st: WonderStyle): void {
  for (let t2 = -half; t2 <= half; t2 += gap) {
    for (const [px, pz] of [[x + t2, z - half], [x + t2, z + half], [x - half, z + t2], [x + half, z + t2]] as const) {
      for (let dy = 0; dy < h; dy++) ctx.set(px, ctx.capY(y0 + dy), pz, st.main, false);
      ctx.set(px, ctx.capY(y0 - 1), pz, st.secondary, false); // 柱础
      ctx.set(px, ctx.capY(y0 + h), pz, st.trim, false);      // 柱头
    }
  }
}

/** 分节尖顶：3-5 节收分（每节高度 hSeg，半径按 ratio 收），节间 trim 环，顶端 tip。 */
export function spire(ctx: StyleCtx, x: number, z: number, y0: number, h: number, r0: number, t: number, trim: number, tip: number): void {
  const segs = 3 + (ctx.rng() * 2 | 0);
  const hSeg = Math.max(2, Math.round(h / segs));
  let y = y0;
  for (let s2 = 0; s2 < segs; s2++) {
    const rr = Math.max(1, Math.round(r0 * (1 - s2 / segs)));
    for (let dy = 0; dy < hSeg && y + dy < ctx.capY(H_MAX); dy++) {
      for (let dx = -rr; dx <= rr; dx++) for (let dz = -rr; dz <= rr; dz++) {
        if (dx * dx + dz * dz > rr * rr + 1) continue;
        ctx.set(x + dx, ctx.capY(y + dy), z + dz, dy === hSeg - 1 ? trim : t, false);
      }
    }
    y += hSeg;
  }
  ctx.set(x, ctx.capY(y), z, tip, false);
  ctx.set(x, ctx.capY(y + 1), z, tip, false);
}
/** 高度上限（worldgen H 由调用方注入避免循环 import——set 已做 capY，此处兜底）。 */
const H_MAX = 512;

/** 灯带：y 层矩形周圈每 step 格嵌一盏 lamp（其余 t）。 */
export function lampBand(ctx: StyleCtx, x: number, y: number, z: number, half: number, lamp: number, t: number, step = 6): void {
  for (let t2 = -half; t2 <= half; t2++) {
    for (const [px, pz] of [[x + t2, z - half], [x + t2, z + half], [x - half, z + t2], [x + half, z + t2]] as const) {
      ctx.set(px, ctx.capY(y), pz, ((t2 % step) + step) % step === 0 ? lamp : t, false);
    }
  }
}

/** 悬浮碎块环：围绕 (cx, cy, cz) 半径 radius 的圆周散布 n 个小浮块（菱形/单块，随机大小），缓慢发光点缀。 */
export function floatShards(ctx: StyleCtx, cx: number, cy: number, cz: number, radius: number, n: number, t: number, glow: number, rng: () => number): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng() * 0.4;
    const rr = radius * (0.85 + rng() * 0.3);
    const fx = Math.round(cx + Math.cos(a) * rr);
    const fz = Math.round(cz + Math.sin(a) * rr);
    const fy = Math.round(cy + (rng() - 0.5) * radius * 0.25);
    const size = 1 + (rng() * 2.4 | 0); // 1-3 格
    for (let dx = 0; dx < size; dx++) for (let dz = 0; dz < size; dz++) for (let dy = 0; dy < size; dy++) {
      if (dx + dz + dy > size + 1) continue;
      ctx.set(fx + dx, ctx.capY(fy + dy), fz + dz, rng() < 0.14 ? glow : t, false);
    }
    if (rng() < 0.4) ctx.set(fx, ctx.capY(fy + size), fz + (size >> 1), glow, false); // 顶灯
  }
}

/** 水晶簇：从 (x,y,z) 向随机方向生长 len 长尖刺（越到尖端越细，核 glow）。 */
export function crystalSpikes(ctx: StyleCtx, x: number, y: number, z: number, n: number, len: number, t: number, glow: number, rng: () => number): void {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2;
    const tilt = rng() * 0.7;
    const dxn = Math.cos(a), dzn = Math.sin(a);
    const L = Math.max(3, len * (0.6 + rng() * 0.8));
    for (let d = 0; d < L; d++) {
      const px = Math.round(x + dxn * d * (1 - tilt * 0.3));
      const pz = Math.round(z + dzn * d * (1 - tilt * 0.3));
      const py = ctx.capY(y + Math.round(d * (0.6 + tilt)));
      const w = d < L * 0.55 ? 1 : 0;
      ctx.set(px, py, pz, d > L * 0.75 ? glow : t, false);
      if (w) { ctx.set(px + 1, py, pz, t, false); ctx.set(px, py, pz + 1, t, false); }
    }
  }
}

/** 拱列：沿 x 或 z 轴的连续拱（span 跨度、pier 墩宽、h 高），桥墩 t / 拱顶 trim / 墩间灯。 */
export function archRow(ctx: StyleCtx, x: number, y: number, z: number, len: number, axis: 'x' | 'z', span: number, h: number, st: WonderStyle): void {
  const dir = axis === 'x' ? [1, 0] : [0, 1];
  for (let d = -Math.floor(len / 2); d < Math.ceil(len / 2); d += span + 1) {
    const px = x + dir[0] * d, pz = z + dir[1] * d;
    for (let p = 0; p <= span; p++) {
      const ax = px + dir[0] * p, az = pz + dir[1] * p;
      const archH = Math.round(Math.sin((p / span) * Math.PI) * h) + 2;
      for (let dy = 0; dy <= archH; dy++) {
        const edge = p === 0 || p === span || dy === archH;
        if (!edge && dy < archH - 1) continue;
        ctx.set(ax, ctx.capY(y + dy), az, dy === archH ? st.trim : st.main, false);
        ctx.set(ax + dir[1], ctx.capY(y + dy), az + dir[0], st.main, false);
      }
    }
    ctx.set(px + dir[0] * (span >> 1), ctx.capY(y + h + 1), pz + dir[1] * (span >> 1), st.lamp, false);
  }
}

/** 马赛克带：y 层矩形周圈按 palette 周期拼色（glazed 序号）。 */
export function mosaicBand(ctx: StyleCtx, x: number, y: number, z: number, half: number, st: WonderStyle): void {
  let i = 0;
  for (let t2 = -half; t2 <= half; t2++) {
    for (const [px, pz] of [[x + t2, z - half], [x + t2, z + half], [x - half, z + t2], [x + half, z + t2]] as const) {
      ctx.set(px, ctx.capY(y), pz, mosaicOf(st, i++), false);
    }
  }
}

/** 马赛克圆带（圆形主体用）。 */
export function mosaicBandRound(ctx: StyleCtx, x: number, y: number, z: number, r: number, st: WonderStyle): void {
  let i = 0;
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    const d2 = dx * dx + dz * dz;
    if (d2 > r * r || d2 < (r - 1) * (r - 1)) continue;
    ctx.set(x + dx, ctx.capY(y), z + dz, mosaicOf(st, i++), false);
  }
}

/** 窗列：塔身四周周期亮窗（lamp 内嵌 + trim 框），y0..y1 每 step 层一道。 */
export function windowCol(ctx: StyleCtx, x: number, z: number, y0: number, y1: number, half: number, lamp: number, step = 7): void {
  for (let dy = y0; dy <= y1; dy += step) {
    for (const [px, pz] of [[x - half, z], [x + half, z], [x, z - half], [x, z + half]] as const) {
      ctx.set(px, ctx.capY(dy), pz, lamp, false);
    }
  }
}

/** 角尖塔群：矩形四角 + 边中点立小尖塔（spire 复用）。 */
export function pinnacles(ctx: StyleCtx, x: number, z: number, y0: number, half: number, h: number, r: number, st: WonderStyle, rng: () => number): void {
  const pts: Array<[number, number]> = [
    [x - half, z - half], [x + half, z - half], [x - half, z + half], [x + half, z + half],
    [x, z - half], [x, z + half], [x - half, z], [x + half, z],
  ];
  for (const [px, pz] of pts) spire(ctx, px, pz, y0, h + (rng() * h * 0.3 | 0), r, st.main, st.trim, st.crown);
}

/** 扶壁：从塔身 (x,z) 向 dir 方向斜撑（y0 到 y1，逐层内收）。 */
export function buttress(ctx: StyleCtx, x: number, z: number, y0: number, y1: number, dir: readonly [number, number], t: number, trim: number): void {
  const span = y1 - y0;
  for (let dy = 0; dy <= span; dy++) {
    const out = Math.round((1 - dy / span) * 5);
    const px = x + dir[0] * (6 - out), pz = z + dir[1] * (6 - out);
    ctx.set(px, ctx.capY(y0 + dy), pz, dy === span ? trim : t, false);
    ctx.set(px + dir[1], ctx.capY(y0 + dy), pz + dir[0], t, false);
  }
}

/** 旗列：沿边线周期垂挂双段旗（pole trim + 旗面 wool）。 */
export function bannerRun(ctx: StyleCtx, x: number, z: number, y0: number, half: number, pole: number, wool: number, step = 14): void {
  for (let t2 = -half + 6; t2 <= half - 6; t2 += step) {
    for (const [px, pz] of [[x + t2, z - half], [x + t2, z + half], [x - half, z + t2], [x + half, z + t2]] as const) {
      ctx.set(px, ctx.capY(y0 + 1), pz, pole, false);
      ctx.set(px, ctx.capY(y0 + 2), pz, wool, false);
      ctx.set(px, ctx.capY(y0 + 3), pz, wool, false);
    }
  }
}

/** 冰棱垂饰：圆形主体底面向下生长冰棱（len 随距离变化，尖 glow）。 */
export function icicles(ctx: StyleCtx, x: number, z: number, y: number, r0: number, r1: number, t: number, glow: number, rng: () => number, step = 8): void {
  for (let dx = -r1; dx <= r1; dx += step) for (let dz = -r1; dz <= r1; dz += step) {
    const d2 = dx * dx + dz * dz;
    if (d2 > r1 * r1 * 0.92 || d2 < r0 * r0 * 0.9) continue;
    const len = 2 + (rng() * 5 | 0);
    for (let dy = 1; dy <= len; dy++) ctx.set(x + dx, ctx.capY(y - dy), z + dz, dy === len && rng() < 0.3 ? glow : t, false);
  }
}

/* ============ 通用装饰包：给既有 stamp 一站式风格化（cornice + lamp + pinnacles + shards + mosaic） ============ */
export function decorateWonder(
  ctx: StyleCtx, x: number, z: number, baseY: number, half: number,
  st: WonderStyle, opts: { shards?: [number, number][]; round?: boolean; lampStep?: number } = {},
): void {
  if (opts.round) {
    corniceRound(ctx, x, baseY, z, half, st.trim, st.secondary);
    mosaicBandRound(ctx, x, baseY + 1, z, half, st);
  } else {
    cornice(ctx, x, baseY, z, half, st.trim, st.secondary);
    mosaicBand(ctx, x, baseY + 1, z, half, st);
  }
  lampBand(ctx, x, baseY + 2, z, half, st.lamp, st.main, opts.lampStep ?? 9);
  pinnacles(ctx, x, z, baseY + 3, half, 5, 2, st, ctx.rng);
  for (const [dy, rr] of opts.shards ?? []) floatShards(ctx, x, baseY + dy, z, rr, 10, st.main, st.lamp, ctx.rng);
}
