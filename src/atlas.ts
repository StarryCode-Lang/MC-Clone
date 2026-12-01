/* 我的世界 — 网页版
 * 程序化纹理图集（所有方块贴图在此绘制）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
const TEXTURE_SEED = 1337;
import { hash2, mulberry32, vnoise } from './noise';
import { TALL_GRASS } from './blocktables'; // R52：末地承载块粒子取色（TALL_GRASS 承载紫颂植物）
import { ATLAS_COLS, ATLAS_ROWS } from './tileuv';
import { FAMILY_TILE_JOBS } from './wonder_r39_families';
import { NETHER_WORLD, END_WORLD } from './config';


/* ============================================================
   TEXTURE ATLAS (procedural, 16px tiles, 8x8 grid)
============================================================ */
export const atlasCanvas = document.createElement('canvas');
// 16 列 × 45 行，每格 128px（R92：宽高均 < WebGPU maxTextureDimension2D 8192）（64px 高清贴图 + 32px 边距防 mipmap 串色）；图块 0-118，
// 47/62/63 为耕地贴图，64-67 胡萝卜 4 个外观阶段、68-71 马铃薯 4 个外观阶段，
// 104-118 为 Day8 新作物（甘蔗/甜菜根/西瓜/茎）。
// D433 扩到 20 行（160 槽）：128 红石块 / 129-132 中继器（未通电，4 方向）/ 133-136 中继器（通电）。
export const atlasCanvasW = ATLAS_COLS * 128, atlasCanvasH = ATLAS_ROWS * 128;
atlasCanvas.width = atlasCanvasW; atlasCanvas.height = atlasCanvasH;
export const tileAvg: number[] = []; // average color per tile for particles
{
  const g = atlasCanvas.getContext('2d');
  if (!g) throw new Error('2D canvas context unavailable for atlas');
  const atlasCtx = g;
  const rng = mulberry32(TEXTURE_SEED ^ 0xbeef);
  type Pixel = number[];
  type TilePainter = (x: number, y: number, random: () => number) => Pixel;
  const cl2 = (c: readonly number[], d: number): Pixel => [cl(c[0] ?? 0, d), cl(c[1] ?? 0, d), cl(c[2] ?? 0, d), c[3] === undefined ? 255 : c[3]];
  const tileCanvas = document.createElement('canvas');
  tileCanvas.width = 16; tileCanvas.height = 16;
  const tg = tileCanvas.getContext('2d');
  if (!tg) throw new Error('2D canvas context unavailable for tile');
  const tileCtx = tg;
  function paintTile(i: number, fn: TilePainter) {
    const img = tileCtx.createImageData(16, 16);
    let r = 0, gg = 0, b = 0;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const [pr, pg, pb, pa] = fn(x, y, rng);
      const k = (y * 16 + x) * 4;
      img.data[k] = pr; img.data[k + 1] = pg; img.data[k + 2] = pb; img.data[k + 3] = pa === undefined ? 255 : pa;
      r += pr; gg += pg; b += pb;
    }
    tileCtx.putImageData(img, 0, 0);
    // 128px 单元格：16px 原图最近邻放大 4 倍（原版式锐利像素方块），四周 32px 边距延展防 mipmap 串色
    const cx = (i % ATLAS_COLS) * 128, cy = ((i / ATLAS_COLS) | 0) * 128; // R92：列数随 tileuv 单点常量
    atlasCtx.imageSmoothingEnabled = false;
    atlasCtx.drawImage(tileCanvas, 0, 0, 16, 16, cx + 32, cy + 32, 64, 64);
    atlasCtx.drawImage(tileCanvas, 0, 0, 16, 1, cx + 32, cy, 64, 32);
    atlasCtx.drawImage(tileCanvas, 0, 15, 16, 1, cx + 32, cy + 96, 64, 32);
    atlasCtx.drawImage(tileCanvas, 0, 0, 1, 16, cx, cy + 32, 32, 64);
    atlasCtx.drawImage(tileCanvas, 15, 0, 1, 16, cx + 96, cy + 32, 32, 64);
    atlasCtx.drawImage(tileCanvas, 0, 0, 1, 1, cx, cy, 32, 32);
    atlasCtx.drawImage(tileCanvas, 15, 0, 1, 1, cx + 96, cy, 32, 32);
    atlasCtx.drawImage(tileCanvas, 0, 15, 1, 1, cx, cy + 96, 32, 32);
    atlasCtx.drawImage(tileCanvas, 15, 15, 1, 1, cx + 96, cy + 96, 32, 32);
    tileAvg[i] = (r / 256 << 16) | (gg / 256 << 8) | (b / 256);
  }
  const cl = (c: number, v: number) => Math.max(0, Math.min(255, c + v));
  // 0 草顶（原版式色块团簇）
  paintTile(0, (x, y, R) => {
    const c = (vnoise(x * 0.5, y * 0.5, 11) + 1) / 2;
    const t = [[100, 160, 58], [110, 172, 64], [97, 150, 52], [122, 184, 70]][Math.min(3, (c * 4) | 0)];
    const n = (R() - 0.5) * 10;
    return [cl(t[0], n), cl(t[1], n), cl(t[2], n)];
  });
  // 1 grass side
  paintTile(1, (x, y, R) => {
    const n = (R() - 0.5) * 30;
    const edge = 2 + ((x * 7 + 3) % 3); // jagged grass fringe
    if (y < edge) return [cl(96, n), cl(158, n), cl(56, n * 0.6)];
    let c = [134, 96, 67]; if (R() < 0.1) c = [110, 78, 52];
    return [cl(c[0], n), cl(c[1], n), cl(c[2], n)];
  });
  // 2 dirt（色块 + 小石粒）
  paintTile(2, (x, y, R) => {
    const c = (vnoise(x * 0.45, y * 0.45, 12) + 1) / 2;
    const t = [[134, 96, 67], [121, 86, 60], [146, 105, 74], [110, 78, 54]][Math.min(3, (c * 4) | 0)];
    if (hash2(x, y, 13) < 0.05) return [150, 148, 146];
    const n = (R() - 0.5) * 10;
    return [cl(t[0], n), cl(t[1], n), cl(t[2], n)];
  });
  // 3 stone（灰色团簇）
  paintTile(3, (x, y, R) => {
    const c = (vnoise(x * 0.5, y * 0.5, 14) + 1) / 2;
    const v = [104, 120, 134, 112][Math.min(3, (c * 4) | 0)];
    const n = (R() - 0.5) * 8;
    return [cl(v, n), cl(v, n), cl(v, n)];
  });
  // 4 log side (vertical bark stripes)
  paintTile(4, (x, y, R) => {
    const stripe = hash2(x, 0, 77) * 22 - 11;
    const n = (R() - 0.5) * 12;
    return [cl(104, stripe + n), cl(82, stripe + n), cl(50, stripe * 0.7 + n)];
  });
  // 5 log top (rings)
  paintTile(5, (x, y, R) => {
    const dx = x - 7.5, dy = y - 7.5;
    const d = Math.sqrt(dx * dx + dy * dy);
    const ring = (Math.sin(d * 2.2) > 0) ? 12 : -12;
    const n = (R() - 0.5) * 10;
    return [cl(156, ring + n), cl(127, ring + n), cl(78, ring + n)];
  });
  // 6 leaves (some transparent pixels)
  paintTile(6, (x, y, R) => {
    if (R() < 0.12) return [0, 0, 0, 0];
    const n = (R() - 0.5) * 36;
    let c = [58, 112, 34]; if (R() < 0.15) c = [44, 88, 26];
    return [cl(c[0], n * 0.7), cl(c[1], n), cl(c[2], n * 0.5), 255];
  });
  // 7 sand（官方色 + 微波纹）
  paintTile(7, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const wave = Math.sin(x * 0.9 + (y >> 2) * 2.1) * 7;
    let c = [219, 207, 163]; if (R() < 0.08) c = [200, 188, 145];
    return [cl(c[0], wave + n), cl(c[1], wave + n), cl(c[2], wave + n)];
  });
  // 8 water（波峰亮线）
  paintTile(8, (x, y, R) => {
    const n = (R() - 0.5) * 20;
    const crest = (y % 5 === 2 && hash2(x >> 1, y, 55) < 0.4) ? 24 : 0;
    return [cl(52 + crest * 0.4, n * 0.5), cl(110 + crest * 0.6, n * 0.7), cl(206 + crest, n), 235];
  });
  // 9 bedrock
  paintTile(9, (x, y, R) => {
    const v = (hash2(x >> 1, y >> 1, 991) < 0.5) ? 60 : 105;
    const n = (R() - 0.5) * 18;
    return [cl(v, n), cl(v, n), cl(v, n)];
  });
  // 10 木板（横条纹 + 板缝）
  paintTile(10, (x, y, R) => {
    const seam = (y % 4 === 3) || (y < 4 && x === 7) || (y >= 8 && y < 12 && x === 3);
    const grain = hash2(x, y >> 2, 55) * 16 - 8;
    const n = (R() - 0.5) * 10;
    const base = seam ? [96, 74, 44] : [164, 130, 80];
    return [cl(base[0], grain + n), cl(base[1], grain + n), cl(base[2], grain + n)];
  });
  // 11 圆石（石块拼贴 + 深缝）
  paintTile(11, (x, y, R) => {
    const cell = hash2(x >> 2, y >> 2, 313) * 46 - 23;
    const edge = (x % 4 === 0 || y % 4 === 0) ? -32 : 0;
    const n = (R() - 0.5) * 14;
    const v = cl(122, cell + edge + n);
    return [v, v, v];
  });
  // 12 玻璃（边框 + 斜向高光，中间透明）
  paintTile(12, (x, y, R) => {
    if (x === 0 || y === 0 || x === 15 || y === 15) return [205, 224, 232, 255];
    if ((x + y) % 16 === 6 || (x + y) % 16 === 7) return [238, 248, 252, 150];
    return [0, 0, 0, 0];
  });
  // 13 砖块（错缝红砖）
  paintTile(13, (x, y, R) => {
    const row = y >> 2;
    const offset = (row % 2) * 4;
    const n = (R() - 0.5) * 14;
    if (y % 4 === 3 || (x + offset) % 8 === 7) return [cl(186, n), cl(178, n), cl(168, n)];
    return [cl(152, n), cl(72, n), cl(58, n)];
  });
  // 14 荧石（明亮斑驳）
  paintTile(14, (x, y, R) => {
    const n = (R() - 0.5) * 26;
    const c = (R() < 0.3) ? [246, 224, 148] : [224, 188, 98];
    return [cl(c[0], n), cl(c[1], n * 0.7), cl(c[2], n * 0.5)];
  });
  // 15 沙砾（碎石颗粒）
  paintTile(15, (x, y, R) => {
    const cell = hash2(x >> 1, y >> 1, 777) * 52 - 26;
    const n = (R() - 0.5) * 16;
    const v = cl(128, cell + n);
    return [v, v * 0.97, v * 0.94];
  });
  // 16 石砖（灰色砖缝）
  paintTile(16, (x, y, R) => {
    const row = y >> 2;
    const offset = (row % 2) * 4;
    const n = (R() - 0.5) * 12;
    if (y % 4 === 3 || (x + offset) % 8 === 7) { const m = cl(96, n); return [m, m, m]; }
    const v = cl(138, n + hash2(x >> 2, row, 41) * 14 - 7);
    return [v, v, v];
  });
  // 17 砂岩（层理）
  paintTile(17, (x, y, R) => {
    const band = Math.sin(y * 1.4 + hash2(x >> 3, y >> 3, 63) * 2) * 8;
    const n = (R() - 0.5) * 12;
    return [cl(216, band + n), cl(202, band + n), cl(158, band * 0.8 + n)];
  });
  // 18 煤矿石 / 19 铁矿石 / 20 钻石矿石（石底 + 矿斑）
  const oreTile = (i: number, seed: number, col: readonly number[]) => paintTile(i, (x, y, R) => {
    const n = (R() - 0.5) * 18;
    const blob = hash2(x >> 2, y >> 2, seed);
    const inner = hash2(x >> 1, y >> 1, seed ^ 5) < 0.6;
    if (blob < 0.32 && inner) return [cl(col[0], n), cl(col[1], n), cl(col[2], n)];
    const v = cl(127, n);
    return [v, v, v];
  });
  oreTile(18, 811, [38, 38, 40]);     // 煤
  oreTile(19, 913, [216, 172, 138]);  // 铁
  oreTile(20, 1021, [98, 226, 222]);  // 钻石
  // 21 矮草（垂直草叶，透明背景）
  paintTile(21, (x, y, R) => {
    const c0 = hash2(x, 0, 91);
    if (c0 < 0.42) return [0, 0, 0, 0];   // 空列
    const hgt = 5 + c0 * 10;              // 每列草叶高度不同
    if (y >= 16 - hgt) {
      const n = (R() - 0.5) * 26;
      const tip = y < 18 - hgt;
      return [cl(98, n * 0.6), cl(tip ? 170 : 150, n), cl(58, n * 0.5), 255];
    }
    return [0, 0, 0, 0];
  });
  // 22 蒲公英 / 23 玫瑰（花茎 + 花朵）
  const flowerTile = (i: number, seed: number, col: readonly number[]) => paintTile(i, (x, y, R) => {
    const stem = (x === 7 || x === 8) && y > 6;
    const leaf = y === 10 && (x === 5 || x === 6 || x === 9 || x === 10);
    const dx = x - 7.5, dy = y - 4.5;
    const bloom = dx * dx + dy * dy < 7;
    const n = (R() - 0.5) * 24;
    if (bloom) return [cl(col[0], n), cl(col[1], n), cl(col[2], n), 255];
    if (stem || leaf) return [cl(62, n * 0.6), cl(128, n * 0.8), cl(44, n * 0.5), 255];
    return [0, 0, 0, 0];
  });
  flowerTile(22, 331, [248, 216, 68]);   // 蒲公英
  flowerTile(23, 332, [214, 48, 48]);    // 玫瑰
  // 24 蜡烛侧面（蜡身 + 烛芯；火苗由动态火苗精灵负责）
  paintTile(24, (x, y, R) => {
    // 蜡柱侧面：竖向蜡纹 + 顶部受热微融亮带
    const n = (R() - 0.5) * 10;
    const streak = hash2(x, 0, 331) * 16 - 8;
    const warm = (y <= 2) ? 12 : 0;
    if (y === 1 && x >= 7 && x <= 8) return [40, 30, 25, 255]; // 烛芯
    return [cl(238, streak * 0.6 + n + warm), cl(230, streak * 0.5 + n + warm), cl(212, streak * 0.4 + n), 255];
  });
  paintTile(25, (x, y, R) => {
    // 蜡柱顶面：融化唇缘 + 凹槽 + 烛芯孔
    const n = (R() - 0.5) * 10;
    const dx = x - 7.5, dy = y - 7.5;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < 2.2) return [64, 48, 36, 255];               // 烛芯孔
    if (d < 3.6) return [cl(206, n), cl(194, n), cl(176, n), 255]; // 融蜡凹槽
    if (d > 6.6) return [cl(228, n), cl(220, n), cl(202, n), 255]; // 外缘融唇
    return [cl(246, n), cl(238, n), cl(220, n), 255];
  });
  // 26 雪块（白底 + 星光闪点）
  paintTile(26, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    if (hash2(x, y, 81) < 0.06) return [255, 255, 255, 255]; // 闪点
    if (R() < 0.08) return [cl(214, n), cl(226, n), cl(240, n), 255];
    return [cl(246, n), cl(248, n), cl(252, n), 255];
  });
  // 27 沼泽草顶（暗绿） / 28 丛林草顶（亮绿）
  const grassTopTile = (i: number, seed: number, base: readonly number[]) => paintTile(i, (x, y, R) => {
    const n = (R() - 0.5) * 30;
    let c = base;
    if (R() < 0.12) c = [base[0] * 0.8, base[1] * 0.8, base[2] * 0.8];
    return [cl(c[0], n * 0.7), cl(c[1], n), cl(c[2], n * 0.6), 255];
  });
  grassTopTile(27, 441, [74, 104, 52]);   // 沼泽
  grassTopTile(28, 442, [118, 186, 58]);  // 丛林
  // 29 冰（淡蓝半透明纹理）
  paintTile(29, (x, y, R) => {
    const n = (R() - 0.5) * 16;
    const crack = hash2(x >> 2, y >> 2, 717) < 0.2 ? 26 : 0;
    return [cl(158, n + crack * 0.5), cl(196, n + crack), cl(242, n + crack), 235];
  });
  // 30 小麦（麦秆 + 麦穗）
  paintTile(30, (x, y, R) => {
    const col = hash2(x, 0, 61);
    if (col < 0.55) return [0, 0, 0, 0];
    const hgt = 8 + col * 7;
    if (y >= 16 - hgt) {
      if (y < 16 - hgt + 5) { // 麦穗
        const n = (R() - 0.5) * 20;
        return [cl(226, n), cl(196, n), cl(84, n), 255];
      }
      const n = (R() - 0.5) * 20;
      return [cl(126, n * 0.6), cl(146, n), cl(60, n * 0.5), 255];
    }
    return [0, 0, 0, 0];
  });
  // 31 宝箱正面（锁扣）/ 32 宝箱侧面 / 33 宝箱顶面
  const chestBase: TilePainter = (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const grain = hash2(x, y >> 2, 87) * 16 - 8;
    const band = (y === 5 || y === 6);
    if (band) return [cl(96, n), cl(70, n * 0.6), cl(38, n * 0.5), 255];
    return [cl(158, grain + n), cl(118, grain + n), cl(64, grain * 0.7 + n), 255];
  };
  paintTile(31, (x, y, R) => {
    if ((y === 5 || y === 6) && x >= 6 && x <= 9) return [222, 222, 226, 255]; // 锁扣
    if (y === 5 && x === 7) return [180, 170, 60, 255];
    return chestBase(x, y, R);
  });
  paintTile(32, chestBase);
  paintTile(33, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const dx = Math.abs(x - 7.5), dy = Math.abs(y - 7.5);
    if (dx < 1.5 || dy < 1.5) return [cl(104, n), cl(76, n * 0.6), cl(42, n * 0.5), 255];
    return [cl(164, n), cl(124, n), cl(68, n), 255];
  });
  // 34 苔石（圆石 + 苔藓斑）
  paintTile(34, (x, y, R) => {
    const cell = hash2(x >> 2, y >> 2, 313) * 46 - 23;
    const edge = (x % 4 === 0 || y % 4 === 0) ? -32 : 0;
    const moss = hash2(x >> 1, y >> 1, 353) < 0.3;
    const n = (R() - 0.5) * 14;
    if (moss && edge === 0) return [cl(96, n * 0.6), cl(132, n), cl(66, n * 0.5), 255];
    const v = cl(122, cell + edge + n);
    return [v, v, v];
  });
  // 35 铁块 / 36 金块 / 37 钻石块 / 38 石英块（金属拉丝边框 + 铆钉）
  const metalTile = (i: number, base: readonly number[], hi: readonly number[], dark: readonly number[]) => paintTile(i, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const border = x === 0 || y === 0 || x === 15 || y === 15;
    const rivet = (x === 3 || x === 12) && (y === 3 || y === 12);
    if (border) return [cl(dark[0], n), cl(dark[1], n), cl(dark[2], n), 255];
    if (rivet) return [hi[0], hi[1], hi[2], 255];
    const sheen = hash2(y, x >> 2, i * 7) * 14 - 7;
    return [cl(base[0], sheen + n), cl(base[1], sheen + n), cl(base[2], sheen + n), 255];
  });
  metalTile(35, [206, 206, 210], [240, 240, 244], [150, 150, 156]);   // 铁
  metalTile(36, [240, 196, 60], [255, 232, 130], [176, 136, 30]);     // 金
  metalTile(37, [96, 222, 212], [178, 250, 242], [52, 158, 150]);     // 钻石
  metalTile(38, [232, 228, 220], [252, 250, 246], [186, 180, 172]);   // 石英
  // 39 黑曜石（暗紫 + 紫色流纹）
  paintTile(39, (x, y, R) => {
    const s = vnoise(x * 0.4, y * 0.4, TEXTURE_SEED ^ 0x0b11);
    if (s > 0.4) return [56, 44, 88];
    if (hash2(x, y, 99) < 0.05) return [104, 84, 148];
    const n = (R() - 0.5) * 10;
    return [cl(24, n), cl(20, n), cl(40, n)];
  });
  // 40 书架（木板框 + 两排彩色书脊）
  const BOOK_COLS = [[168, 58, 48], [62, 110, 168], [74, 142, 58], [196, 162, 64], [130, 84, 168], [210, 140, 60]];
  paintTile(40, (x, y, R) => {
    if (y < 2 || y > 13) { const n = (R() - 0.5) * 10; const t = ((x + y) % 8 < 4) ? [164, 130, 80] : [156, 122, 72]; return cl2(t, n); }
    if (y === 2 || y === 13 || y === 7 || y === 8) return [44, 30, 16];
    const shelf = y < 7 ? 0 : 1;
    const bc = BOOK_COLS[(hash2(x >> 1, shelf, 91) * BOOK_COLS.length) | 0];
    const n = (R() - 0.5) * 12;
    return cl2(bc, n);
  });
  // 41-43 羊毛（白 / 红 / 蓝，织纹）
  const woolTile = (i: number, base: readonly number[]) => paintTile(i, (x, y, R) => {
    const w = ((x + y) & 1) ? 8 : -8;
    const n = (R() - 0.5) * 10;
    return cl2(base, w + n);
  });
  woolTile(41, [230, 230, 230]);
  woolTile(42, [176, 48, 40]);
  woolTile(43, [62, 94, 180]);
  // 44 南瓜侧（竖棱）/ 45 南瓜顶（瓜蒂）
  paintTile(44, (x, y, R) => {
    const rib = (x % 5 === 0) ? -26 : 0;
    const n = (R() - 0.5) * 14;
    return [cl(216, rib * 0.9 + n), cl(126, rib * 0.8 + n * 0.6), cl(34, rib * 0.6 + n * 0.4)];
  });
  paintTile(45, (x, y, R) => {
    if (Math.abs(x - 7.5) < 1.5 && Math.abs(y - 7.5) < 1.5) return [92, 122, 44];
    const rib = (x % 5 === 0) ? -20 : 0;
    const n = (R() - 0.5) * 12;
    return [cl(202, rib + n), cl(118, rib * 0.8 + n * 0.6), cl(30, rib * 0.5 + n * 0.4)];
  });
  // 46 火把（官方样式：中央 2px 木棍柱 y6..15，顶端 2×2 燃烧炭火，其余透明）
  paintTile(46, (x, y, R) => {
    if (x < 7 || x > 8 || y < 6) return [0, 0, 0, 0];
    if (y <= 7) { // 炭火：黄白热斑 / 亮橙 / 深橙
      const hot = hash2(x * 3 + 1, y * 5 + 2, TEXTURE_SEED ^ 0x7071);
      return hot < 0.35 ? [255, 223, 112] : hot < 0.7 ? [255, 154, 42] : [224, 120, 24];
    }
    const shade = x === 7 ? -14 : 8; // 左暗右亮（圆柱立体感）
    const knot = (y === 10 || y === 13) && hash2(x, y, TEXTURE_SEED ^ 0x7072) < 0.5 ? -18 : 0; // 木节
    const n = (R() - 0.5) * 10;
    return [cl(106, shade + knot + n), cl(74, shade * 0.8 + knot + n), cl(40, shade * 0.6 + knot * 0.8 + n)];
  });
  // 47 耕地侧面（泥土底 + 顶部深色翻耕带）/ 62 耕地干顶（犁沟）/ 63 耕地湿顶（深色犁沟）
  paintTile(47, (x, y, R) => {
    const c = (vnoise(x * 0.45, y * 0.45, 12) + 1) / 2;
    const t = [[134, 96, 67], [121, 86, 60], [146, 105, 74], [110, 78, 54]][Math.min(3, (c * 4) | 0)];
    if (hash2(x, y, 13) < 0.05) return [150, 148, 146];
    const n = (R() - 0.5) * 10;
    if (y < 4) return [cl(t[0] * 0.72, n), cl(t[1] * 0.72, n), cl(t[2] * 0.72, n)]; // 顶部深色翻耕带
    return [cl(t[0], n), cl(t[1], n), cl(t[2], n)];
  });
  paintTile(62, (x, y, R) => {
    const furrow = (y % 4 === 3) ? -22 : 0; // 犁沟（每 4px 一道）
    const c = (vnoise(x * 0.5, y * 0.5, 12) + 1) / 2;
    const t = [[134, 96, 67], [121, 86, 60], [146, 105, 74]][Math.min(2, (c * 3) | 0)];
    const n = (R() - 0.5) * 10;
    return [cl(t[0] + furrow, n), cl(t[1] + furrow, n), cl(t[2] + furrow * 0.8, n)];
  });
  paintTile(63, (x, y, R) => {
    const furrow = (y % 4 === 3) ? -26 : 0; // 湿土更深
    const c = (vnoise(x * 0.5, y * 0.5, 12) + 1) / 2;
    const t = [[104, 74, 50], [94, 66, 44], [114, 82, 56]][Math.min(2, (c * 3) | 0)];
    const n = (R() - 0.5) * 10;
    return [cl(t[0] + furrow, n), cl(t[1] + furrow, n), cl(t[2] + furrow * 0.8, n)];
  });
  // 48 熔炉正面（石身 + 深色炉口；燃烧态不做贴图区分，炉口底部一抹暖光暗示炭火）
  paintTile(48, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    const cell = hash2(x >> 2, y >> 2, 949) * 30 - 15;
    // 炉口：居中矩形开口（x5..10，y7..13），外圈一圈深色石框
    if (x >= 5 && x <= 10 && y >= 7 && y <= 13) {
      const ember = false;
      return ember ? [236, 118, 24] : [26 + (R() * 10 | 0), 18, 14];
    }
    if ((x >= 4 && x <= 11 && (y === 6 || y === 14)) || ((x === 4 || x === 11) && y >= 6 && y <= 14)) {
      return [cl(66, n), cl(62, n), cl(60, n)]; // 炉口石框（深灰勾边）
    }
    const v = cl(116, cell + n);
    return [v, v, v]; // 石身（圆石拼块基调，略深于圆石）
  });
  // 49 熔炉侧面 / 50 熔炉顶面（光滑石身 + 勾边）
  const furnBase = (x: number, y: number, R: () => number, top: boolean): Pixel => {
    const n = (R() - 0.5) * 10;
    const vnoiseV = (vnoise(x * 0.5, y * 0.5, 15) + 1) / 2;
    let v = cl(top ? 138 : 120, (vnoiseV - 0.5) * 24 + n);
    if (x === 0 || y === 0 || x === 15 || y === 15) v = cl(top ? 96 : 86, n); // 外缘勾边
    if (!top && (y === 5 || y === 10) && x % 8 !== 7) v = cl(96, n); // 侧缝（石砖式横缝）
    return [v, v, v];
  };
  paintTile(49, (x, y, R) => furnBase(x, y, R, false));
  paintTile(50, (x, y, R) => furnBase(x, y, R, true));
  // 51 熔岩（炽亮斑驳：橙红基底 + 亮黄热斑 + 暗红结壳）
  paintTile(51, (x, y, R) => {
    const c = (vnoise(x * 0.42, y * 0.42, TEXTURE_SEED ^ 0x1a7a) + 1) / 2;
    const n = (R() - 0.5) * 20;
    if (c > 0.66) return [cl(255, n * 0.4), cl(196 + n * 0.3, n * 0.4), cl(48, n * 0.3)]; // 亮黄热斑
    if (c < 0.3) return [cl(148, n * 0.5), cl(34, n * 0.4), cl(8, n * 0.3)];              // 暗红结壳
    return [cl(232, n * 0.5), cl(96, n * 0.5), cl(16, n * 0.4)];                          // 橙红流动基底
  });
  // 52-54 新矿石（石底 + 矿斑，复用 oreTile：金 / 铜 / 绿宝石）
  oreTile(52, 1129, [250, 208, 68]);  // 金
  oreTile(53, 1201, [222, 130, 72]);  // 铜
  oreTile(54, 1277, [60, 210, 110]);  // 绿宝石
  oreTile(105, 1601, [214, 44, 40]);  // 红石（R9-A；槽位 105 此前空闲）
  // 55 铜块 / 56 绿宝石块（复用 metalTile：金属/宝石光泽 + 铆钉 + 勾边）
  metalTile(55, [206, 118, 66], [248, 178, 120], [148, 76, 34]);   // 铜
  metalTile(56, [52, 198, 100], [164, 250, 192], [22, 130, 62]);
  // Biome tint changes only the grass fringe; dirt retains its base colour.
  for (const [tile, base] of [[57, [74,104,52]], [58, [118,186,58]]] as [number, number[]][]) {
    paintTile(tile, (x,y,R) => {
      const n = (R()-0.5)*20;
      return y < 2 + ((x*7+3)%3) ? cl2(base,n) : cl2([134,96,67],n);
    });
  }
  paintTile(59, (x,y,R) => cl2([219,207,163], (R()-0.5)*12)); // sandstone top
  paintTile(60, (x,y,R) => cl2([199,184,137], ((x+y*3)%7===0 ? -15 : 0)+(R()-0.5)*10)); // bottom
  paintTile(61, (x,y,R) => {
    if (y < 4) return cl2([231,227,218], (R()-0.5)*8); // pillow
    return cl2([166,37,32], (x===0 || x===15 ? -18 : 0)+(R()-0.5)*10);
  });
  // Quartz has fine mineral flecks, not the rivets used by metal blocks.
  paintTile(38, (x,y,R) => cl2([231,226,216],(R()-0.5)*9+(x===0 || y===15 ? -9 : 0)));   // 绿宝石
  /* 64-67 胡萝卜 / 68-71 马铃薯：官方 8 个 age 只有 4 个外观阶段（0-1 / 2-3 / 4-6 / 7），
     因此每种作物只需 4 张 16px 贴图；作物走十字面，透明背景。 */
  const CROP_H = [4, 7, 11, 15];
  const carrotTile = (i: number, stage: number) => paintTile(i, (x, y, R) => {
    const h = CROP_H[stage], top = 15 - h;
    if (y < top) return [0, 0, 0, 0];
    const n = (R() - 0.5) * 18;
    // 成熟：底部露出橙色根头（原版成熟胡萝卜贴图的辨识特征）
    if (stage === 3 && y >= 12 && Math.abs(x - 7.5) <= 1.6 && hash2(x, y, 171) > 0.22) {
      return [cl(232, n), cl(126, n * 0.7), cl(26, n * 0.5), 255];
    }
    // 5 条羽状叶：顶部散开、底部收拢
    for (let k = 0; k < 5; k++) {
      const t = (y - top) / h;
      const cxp = 7.5 + (k - 2) * 2.4 * (1 - t);
      const wide = k === 2 ? 1.2 : 0.95;
      if (Math.abs(x - cxp) <= wide && (y + k * 3) % 7 !== 0) {
        const shade = k === 2 ? 1 : 0.85;
        return [cl(74 * shade, n * 0.6), cl(140 * shade, n), cl(46 * shade, n * 0.5), 255];
      }
    }
    return [0, 0, 0, 0];
  });
  const potatoTile = (i: number, stage: number) => paintTile(i, (x, y, R) => {
    const h = CROP_H[stage], top = 15 - h;
    if (y < top) return [0, 0, 0, 0];
    const n = (R() - 0.5) * 18;
    // 成熟：顶端两朵小白花（原版马铃薯成熟贴图的辨识特征）
    if (stage === 3 && y <= top + 2 && (x === 5 || x === 6 || x === 9 || x === 10)) {
      return y === top + 1 && (x === 6 || x === 9) ? [246, 232, 160, 255] : [238, 242, 226, 255];
    }
    if (Math.abs(x - 7.5) <= 0.6) return [cl(84, n * 0.6), cl(118, n), cl(50, n * 0.5), 255]; // 主茎
    const pairs = stage === 0 ? 1 : stage === 1 ? 2 : 3;
    for (let k = 0; k < pairs; k++) {
      const ly = 15 - Math.round(h * (0.22 + k * 0.28));
      const half = 4.4 - k * 0.5;
      const dx = Math.abs(x - 7.5), dy = Math.abs(y - ly);
      if (dx > 0.8 && dx <= half && dy <= 1.2) {
        const shade = dx > half - 1 ? 0.82 : 1;
        return [cl(76 * shade, n * 0.6), cl(136 * shade, n), cl(54 * shade, n * 0.5), 255];
      }
    }
    return [0, 0, 0, 0];
  });
  for (let s = 0; s < 4; s++) carrotTile(64 + s, s);
  for (let s = 0; s < 4; s++) potatoTile(68 + s, s);
  /* 72 熔炉正面（燃烧态）：与 48 同构，但炉口内是炽亮炭火 + 外圈暖色反光。 */
  paintTile(72, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    const cell = hash2(x >> 2, y >> 2, 949) * 30 - 15;
    if (x >= 5 && x <= 10 && y >= 7 && y <= 13) {
      // 炉膛：底部最亮（炭床），向上过渡到暗红烟道
      const t = (y - 7) / 6;              // 0 = 顶部，1 = 底部
      const flick = (vnoise(x * 0.9, y * 0.9, 733) + 1) / 2;
      const heat = Math.max(0, t * 0.85 + flick * 0.35 - 0.15);
      return [cl(90 + 165 * heat, n * 0.3), cl(28 + 130 * heat * heat, n * 0.3), cl(10 + 40 * heat * heat, n * 0.2)];
    }
    if ((x >= 4 && x <= 11 && (y === 6 || y === 14)) || ((x === 4 || x === 11) && y >= 6 && y <= 14)) {
      // 炉口石框：靠近炉膛的一侧被火光照暖
      const warm = y >= 12 ? 22 : 0;
      return [cl(66 + warm, n), cl(62 + warm * 0.7, n), cl(60, n)];
    }
    // 石身：炉口上下方各有一圈被烤暖的渐变
    const glow = y > 14 ? Math.max(0, 10 - (y - 14) * 3) : y < 6 ? Math.max(0, 10 - (6 - y) * 3) : 0;
    const v = cl(116, cell + n);
    return [cl(v + glow, 0), cl(v + glow * 0.55, 0), v];
  });
  /* 73 床脚顶面：纯被面（与床头 61 的枕头区分），带横向被缝与轻微褶皱。 */
  paintTile(73, (x, y, R) => {
    const seam = (y % 5 === 0) ? -16 : 0;
    const edge = x === 0 || x === 15 || y === 0 || y === 15 ? -14 : 0;
    const n = (R() - 0.5) * 9;
    return cl2([166, 37, 32], seam + edge + n);
  });
  /* 74 附魔台顶面：红毯 + 中央摊开的书（官方外观：红毯、书与金色包角）。 */
  paintTile(74, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    if (x >= 5 && x <= 10 && y >= 5 && y <= 10) {
      if (x === 7 || x === 8) return cl2([126, 92, 60], n);          // 书脊
      if (y === 5 || y === 10) return cl2([70, 46, 30], n);           // 封面上下沿
      if ((x === 6 && y === 7) || (x === 9 && y === 7)) return cl2([212, 176, 74], n); // 金色包角
      return cl2([232, 224, 202], n);                                 // 书页
    }
    const edge = x === 0 || x === 15 || y === 0 || y === 15 ? -30 : 0;
    const weave = ((x + y) & 1) ? -12 : 0;
    return cl2([150, 32, 28], edge + weave + n);
  });
  /* 75 附魔台侧面：黑曜石身 + 底部钻石镶嵌带（官方外观：黑曜石、钻石、红毯）。 */
  paintTile(75, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    if (y >= 12) return cl2([26, 22, 40], n);                         // 底座：更暗的黑曜石
    if ((y === 9 || y === 10) && x % 5 === 2) return cl2([92, 226, 214], n); // 钻石镶嵌
    if (y <= 1) return cl2([120, 26, 24], n);                          // 顶部红毯边缘
    const cell = hash2(x >> 1, y >> 1, 977) * 24 - 12;
    return cl2([44, 36, 58], cell + n);
  });
  /* 76 铁砧顶面 / 77 铁砧侧面 / 78 铁砧底座（官方外观：深灰铁质、磨损划痕）。
     顶面带砧角缺口（上宽下窄的十字面），侧面为整块铁身。 */
  const anvilMetal = (x: number, y: number, R: () => number, hi = 0): Pixel => {
    const n = (R() - 0.5) * 10;
    const wear = hash2(x, y >> 1, 601) < 0.18 ? 18 : 0; // 划痕亮斑
    if (hi) return cl2([196, 200, 206], n + wear);
    return cl2([72 + wear, 74 + wear, 80 + wear], n);
  };
  paintTile(76, (x, y, R) => anvilMetal(x, y, R, (x >= 3 && x <= 12 && y >= 5 && y <= 10) ? 1 : 0));
  paintTile(77, (x, y, R) => {
    // 砧身侧面：上沿砧口收窄（顶部两角内收由碰撞箱表达，贴图整面铁身）
    const n = (R() - 0.5) * 10;
    if (y <= 3) return cl2([88, 90, 96], n);                            // 砧颈上部
    if (y >= 12) return cl2([58, 60, 66], n);                           // 底座
    return anvilMetal(x, y, R);
  });
  paintTile(78, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const step = (x >= 4 && x <= 11 && y >= 4 && y <= 11) ? 16 : 0;
    return cl2([50 + step, 52 + step, 58 + step], n);                   // 底座（中央凸台）
  });
  /* 79 砂轮顶面（磨石圆盘 + 中心木轴）/ 80 砂轮侧面（石盘 + 木脚架）。 */
  paintTile(79, (x, y, R) => {
    const dx = x - 7.5, dy = y - 7.5;
    const d = Math.sqrt(dx * dx + dy * dy);
    const n = (R() - 0.5) * 12;
    if (d < 1.8) return cl2([120, 86, 48], n);                          // 中心木轴
    if (d < 7.2) {
      const grain = hash2(x, y, 709) * 30 - 15;
      return cl2([128 + grain, 126 + grain, 120 + grain], n);           // 磨石盘面
    }
    return cl2([70, 50, 30], n);                                        // 木架边缘
  });
  paintTile(80, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    if (y <= 8) { const grain = hash2(x, y, 709) * 26 - 13; return cl2([120 + grain, 118 + grain, 112 + grain], n); }
    const leg = (x >= 3 && x <= 5) || (x >= 10 && x <= 12);
    if (leg) return cl2([104, 74, 42], n);
    return cl2([46, 34, 22], n * 0.6); // 木脚之间的暗色填充（侧面为整格贴图）
  });
  /* 81 青金石矿石（石底 + 蓝色矿斑，复用 oreTile）/ 82 青金石块（蓝色石质块）。 */
  oreTile(81, 1483, [38, 86, 200]);   // 青金石
  paintTile(82, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const cell = hash2(x >> 1, y >> 1, 633) * 30 - 15;
    if (x === 0 || y === 0 || x === 15 || y === 15) return cl2([26, 54, 128], n);
    return cl2([38 + cell * 0.5, 86 + cell * 0.5, 200 + cell * 0.4], n);
  });
  /* 83 工作台顶面（木板底 + 3×3 合成网格线）/ 84 工作台侧面（木板 + 工具图案简化为锯与锤色块）
     / 85 工作台正面（同侧面 + 锯图案）。官方外观：顶面网格、侧面锯与锤。 */
  const craftWood = (x: number, y: number, R: () => number): Pixel => {
    const grain = hash2(x, y >> 2, 87) * 16 - 8;
    const n = (R() - 0.5) * 10;
    return cl2([164 + grain, 130 + grain, 80 + grain], n);
  };
  paintTile(83, (x, y, R) => {
    const grid = (x === 5 || x === 10 || y === 5 || y === 10) && x >= 2 && x <= 13 && y >= 2 && y <= 13;
    if (grid) return cl2([96, 74, 44], (R() - 0.5) * 8);            // 网格深缝
    if (x < 2 || x > 13 || y < 2 || y > 13) return cl2([120, 92, 54], (R() - 0.5) * 10); // 外框
    return craftWood(x, y, R);
  });
  paintTile(84, (x, y, R) => {
    // 侧面：上半锯（浅银斜纹）+ 下半锤柄暗示
    if (y >= 3 && y <= 6 && x >= 4 && x <= 11 && ((x + y) & 1) === 0) return cl2([196, 198, 204], (R() - 0.5) * 8); // 锯齿
    if (y >= 9 && y <= 12 && x >= 6 && x <= 9) return cl2([110, 74, 42], (R() - 0.5) * 8);  // 锤头暗块
    return craftWood(x, y, R);
  });
  paintTile(85, (x, y, R) => {
    // 正面：横向锯身（银灰横条 + 深色锯口）
    if (y >= 4 && y <= 7 && x >= 3 && x <= 12) return y === 7 ? cl2([70, 52, 34], (R() - 0.5) * 8) : cl2([188, 190, 196], (R() - 0.5) * 8);
    return craftWood(x, y, R);
  });
  /* 86-98 羊毛 13 个新色（41-43 白红蓝同款织纹）；99-102 染料源花卉（花茎 + 花冠，22/23 同款）。 */
  woolTile(86, [224, 122, 42]);   // 橙
  woolTile(87, [240, 196, 60]);   // 黄
  woolTile(88, [136, 192, 38]);   // 黄绿
  woolTile(89, [84, 120, 42]);    // 绿
  woolTile(90, [42, 146, 146]);   // 青
  woolTile(91, [110, 170, 220]);  // 淡蓝
  woolTile(92, [120, 62, 172]);   // 紫
  woolTile(93, [190, 92, 190]);   // 品红
  woolTile(94, [222, 140, 152]);  // 粉红
  woolTile(95, [114, 72, 52]);    // 棕
  woolTile(96, [34, 34, 40]);     // 黑
  woolTile(97, [88, 88, 92]);     // 灰
  woolTile(98, [142, 142, 136]);  // 淡灰
  flowerTile(99, 351, [188, 100, 208]);  // 绛紫花（球状花冠）
  flowerTile(100, 352, [78, 110, 200]);  // 矢车菊
  flowerTile(101, 353, [214, 220, 238]); // 蓝色花美草
  flowerTile(102, 354, [238, 236, 224]); // 滨菊
  /* 103 大箱子正面·左半（无锁扣；双箱右半仍用 31——官方 Chest 双箱正面只有一半带锁扣）。 */
  paintTile(103, chestBase);
  /* 119-126 红石系（Day11）：线（地面平面）/ 火把亮灭 / 灯亮灭 / 拉杆 / 木石按钮。 */
  paintTile(119, (x, y, R) => {
    // 红石线：十字走线 + 暗红导电颗粒（旧槽，D437 后仅作为遗留贴图保留）
    const cross = x >= 6 && x <= 9 || y >= 6 && y <= 9;
    const n = (R() - 0.5) * 16;
    if (!cross) return [0, 0, 0, 0];
    const dot = hash2(x, y, 811) < 0.3 ? 18 : 0;
    return [cl(150 + dot, n), cl(24, n * 0.5), cl(24, n * 0.5), 255];
  });
  /* —— D437 红石线 16 档强度贴图（145-160）：官方 power block state（暗红 → 亮红渐变，
     /w/Redstone_Dust 2026-11-11 实抓：仅给定性描述，数值取 Java 常用近似 0x4B0B0B → 0xD8070E 线性插值）。
     旧槽 119 由 BLOCKS[RS_WIRE_LEGACY] 复用（tile 145）。 */
  for (let lv = 0; lv <= 15; lv++) {
    paintTile(145 + lv, (x: number, y: number, R: () => number) => {
      const cross = x >= 6 && x <= 9 || y >= 6 && y <= 9;
      const n = (R() - 0.5) * 16;
      if (!cross) return [0, 0, 0, 0];
      const dot = hash2(x, y, 811) < 0.3 ? 18 : 0;
      const p = lv / 15;
      const r = 74 + (216 - 74) * p, g = 11 + (7 - 11) * p, b = 11 + (14 - 11) * p;
      return [cl(Math.round(r) + dot + Math.round(30 * p), n), cl(Math.round(g) + Math.round(6 * p), n * 0.5), cl(Math.round(b), n * 0.5), 255];
    });
  }
  const rsTorchTile = (i: number, lit: boolean) => paintTile(i, (x, y, R) => {
    if (x < 7 || x > 8 || y < 6) return [0, 0, 0, 0];
    if (y <= 7) return lit ? [255, 96, 96] : [96, 32, 32]; // 火头：亮红/暗红
    const shade = x === 7 ? -14 : 8;
    const n = (R() - 0.5) * 10;
    return [cl(106, shade + n), cl(74, shade * 0.8 + n), cl(40, shade * 0.6 + n), 255];
  });
  rsTorchTile(120, true);
  rsTorchTile(121, false);
  const rsLampTile = (i: number, lit: boolean) => paintTile(i, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const border = x === 0 || y === 0 || x === 15 || y === 15;
    if (border) return cl2(lit ? [120, 74, 34] : [64, 44, 26], n);
    const cell = hash2(x >> 1, y >> 1, 733) * 20 - 10;
    return cl2(lit ? [248 + cell, 208 + cell, 120] : [122 + cell, 84 + cell, 48], n);
  });
  rsLampTile(122, false);
  rsLampTile(123, true);
  paintTile(124, (x, y, R) => {
    // 拉杆：中轴基座 + 斜杆
    const base = y >= 11 && x >= 5 && x <= 10;
    const stick = Math.abs(x - (11 - y)) <= 1 && y >= 3 && y <= 10;
    const n = (R() - 0.5) * 10;
    if (stick) return cl2([150, 110, 62], n);
    if (base) return cl2([118, 118, 122], n);
    return [0, 0, 0, 0];
  });
  const buttonTile = (i: number, col: readonly number[]) => paintTile(i, (x, y, R) => {
    if (x < 4 || x > 11 || y < 6 || y > 12) return [0, 0, 0, 0];
    const n = (R() - 0.5) * 8;
    return cl2(col, n);
  });
  buttonTile(125, [164, 130, 80]);
  buttonTile(126, [122, 122, 126]);
  /* 127 展示框（图集末槽）：四边木框 + 中心全透明（展示物品由运行时贴精灵）。 */
  paintTile(127, (x, y, R) => {
    const border = x <= 1 || x >= 14 || y <= 1 || y >= 14;
    const inner = x === 2 || x === 13 || y === 2 || y === 13;
    const n = (R() - 0.5) * 10;
    if (border) return cl2([150, 112, 62], n);
    if (inner) return cl2([112, 82, 46], n);
    return [0, 0, 0, 0];
  });
  /* —— D433 红石 II（图集扩到 8×20 = 160 槽）：128 红石块 / 129-132 中继器未通电（4 方向）/
     133-136 中继器通电。中继器贴图以「输入侧 → 输出侧」的箭头表示朝向（u 沿输出方向）。 */
  paintTile(128, (x, y, R) => {
    // 红石块：深红压实的红石颗粒 + 四周暗边（官方 Block of Redstone）
    const edge = x === 0 || y === 0 || x === 15 || y === 15;
    const n = (R() - 0.5) * 26;
    if (edge) return cl2([104, 12, 12], n);
    const grain = ((x * 7 + y * 13) % 5 === 0) ? 18 : 0;
    return cl2([176 + grain, 24 + grain * 0.4, 24 + grain * 0.4], n);
  });
  const repeaterTile = (i: number, dir: number, lit: boolean) => paintTile(i, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const edge = x === 0 || y === 0 || x === 15 || y === 15;
    if (edge) return cl2([84, 84, 88], n);
    // 沿输出方向的坐标 u（0=输入端，15=输出端）与横向偏移 v（-7..7）
    const u = dir === 0 ? x : dir === 1 ? 15 - x : dir === 2 ? y : 15 - y;
    const v = dir === 0 || dir === 1 ? y - 7 : x - 7;
    const av = Math.abs(v);
    // 箭头（输出端三角）
    if (u >= 10 && av <= (14 - u) + 1) return cl2(lit ? [226, 70, 52] : [150, 148, 146], n);
    // 中央二极管条（2px 宽）
    if (av <= 1 && u >= 2 && u <= 12) return cl2(lit ? [208, 52, 40] : [116, 114, 112], n);
    // 两侧火把位（官方 1-4 档由小火把数量表示；本项目只用两枚固定位，延迟档靠右键提示）
    if (u === 5 && av >= 4 && av <= 5) return cl2(lit ? [246, 118, 72] : [92, 74, 62], n);
    return cl2([132, 130, 128], n);
  });
  for (let d = 0; d < 4; d++) { repeaterTile(129 + d, d, false); repeaterTile(133 + d, d, true); }
  /* —— D434 红石 III：137-140 比较器未通电（4 方向）/ 141-144 通电。
     顶面 = 石台 + 背面双火把 + 正面单火把（官方 Redstone Comparator 俯视布局）；
     通电态正面火把亮红。减法模式不在贴图上区分（边界见日志）。 */
  const comparatorTile = (i: number, dir: number, lit: boolean) => paintTile(i, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const edge = x === 0 || y === 0 || x === 15 || y === 15;
    if (edge) return cl2([84, 84, 88], n);
    // 沿输出方向的坐标 u（0=输入端，15=输出端）与横向偏移 v（-7..7）
    const u = dir === 0 ? x : dir === 1 ? 15 - x : dir === 2 ? y : 15 - y;
    const v = dir === 0 || dir === 1 ? y - 7 : x - 7;
    const av = Math.abs(v);
    // 正面单火把（u≈12）与背面双火把（u≈3，横向 ±4）：官方布局
    if (u >= 11 && u <= 13 && av <= 1) return cl2(lit ? [246, 118, 72] : [92, 74, 62], n);
    if (u === 3 && av >= 4 && av <= 5) return cl2([92, 74, 62], n);
    // 正面朝向的短箭头刻度
    if (u >= 7 && u <= 9 && av <= 1) return cl2(lit ? [208, 52, 40] : [116, 114, 112], n);
    return cl2([132, 130, 128], n);
  });
  for (let d = 0; d < 4; d++) { comparatorTile(137 + d, d, false); comparatorTile(141 + d, d, true); }
  /* —— D440 绊线（161 钩未激活 / 162 钩激活 / 163 绊线细线）——
     钩 = 木底板 + 金属扣环（激活态扣环亮银）；绊线 = 水平细线（官方 3/32 高的细 hitbox 近似）。 */
  const tripwireHookTile = (i: number, on: boolean) => paintTile(i, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    if (x < 2 || x > 13) return [0, 0, 0, 0];
    // 水平板条（木色）+ 中央扣环
    if (y >= 6 && y <= 9) return cl2([110, 82, 48], n);
    if (x >= 6 && x <= 9 && y >= 3 && y <= 12) return cl2(on ? [216, 216, 224] : [130, 130, 136], n);
    if (x >= 7 && x <= 8 && y >= 5 && y <= 6) return cl2(on ? [246, 118, 72] : [92, 74, 62], n);
    return [0, 0, 0, 0];
  });
  tripwireHookTile(161, false);
  tripwireHookTile(162, true);
  paintTile(163, (x, y, R) => {
    // 绊线：水平细线（官方 String 连线；中间细、两端到边）
    const n = (R() - 0.5) * 8;
    const line = y >= 7 && y <= 8;
    if (!line) return [0, 0, 0, 0];
    return [cl(226, n), cl(222, n * 0.5), cl(208, n * 0.5), 255];
  });
  /* —— D444 发射器（164）/ 投掷器（165）：圆石底 + 中央洞口（六面对称，朝向不走贴图）—— */
  const dispenserTile = (i: number, big: boolean) => paintTile(i, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const cobble = hash2(x, y, 77) < 0.5 ? 6 : 0;
    const hole = x >= (big ? 5 : 6) && x <= (big ? 10 : 9) && y >= (big ? 5 : 6) && y <= (big ? 10 : 9);
    if (hole) return cl2([26, 26, 30], n);
    return cl2([118 + cobble, 118 + cobble, 120 + cobble], n);
  });
  dispenserTile(164, true);
  dispenserTile(165, false);
  const observerTile = (i: number, on: boolean) => paintTile(i, (x, y, R) => {
    // D453 观察者：石质壳体 + 中央「眼」孔（开态亮红；朝向不走贴图，边界见日志）
    const n = (R() - 0.5) * 12;
    const shell = x === 0 || y === 0 || x === 15 || y === 15 || x === 1 || y === 1 || x === 14 || y === 14;
    if (shell) return cl2([100, 100, 104], n);
    const eye = x >= 5 && x <= 10 && y >= 5 && y <= 10;
    if (eye) return cl2(on ? [216, 40, 32] : [30, 30, 34], n);
    return cl2([126, 126, 130], n);
  });
  observerTile(167, false);
  observerTile(168, true);
  /* —— D466 铁轨（169 直轨 / 170 弯轨 / 171-172 充能关/开 / 173 探测）——
     深灰底 + 双金属轨条（充能铁轨轨条金黄、探测铁轨带红色感应点）；弯曲轨条沿对角。 */
  const railTileBase = (i: number, kind: 'rail' | 'prail' | 'drail', on: boolean, curve: boolean) => paintTile(i, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    // 轨条位置：直轨 = 两条横线（y=3-4 与 y=11-12）；弯轨 = 对角曲线
    let rail = false;
    if (!curve) rail = (y >= 3 && y <= 4) || (y >= 11 && y <= 12);
    else {
      const d1 = Math.abs(x - y), d2 = Math.abs(x - (15 - y));
      rail = (y >= 3 && y <= 4) || (y >= 11 && y <= 12) || d1 <= 3 || d2 <= 3;
    }
    if (!rail) return [0, 0, 0, 0];
    if (kind === 'prail') return cl2(on ? [246, 196, 82] : [172, 142, 60], n); // 金轨条
    if (kind === 'drail') return (x >= 7 && x <= 8 && y >= 7 && y <= 8) ? cl2(on ? [226, 60, 48] : [110, 30, 26], n) : cl2([148, 150, 156], n);
    return cl2([150, 152, 158], n);
  });
  /* —— D537 樱花原木（175 樱粉树皮）/ 樱叶（176 粉叶团）—— */
  paintTile(175, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const band = (y % 6 < 2) ? 14 : 0;
    const pink = x % 5 === 0 ? 22 : 0;
    return cl2([128 + band + pink, 74 + band * 0.4, 88 + pink * 0.4], n);
  });
  paintTile(176, (x, y, R) => {
    const n = (R() - 0.5) * 20;
    const bloom = hash2(x, y, 9011) < 0.3 ? 22 : 0;
    return cl2([244 + bloom * 0.3, 184 + bloom, 208 + bloom * 0.4], n);
  });
  /* —— R20（D588）锻造台（178 灰铁面 + 哈默图标）/ 末地传送门框架（179 石绿框 + 中心绿眼）—— */
  paintTile(178, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    const edge = x === 0 || y === 0 || x === 15 || y === 15;
    if (edge) return cl2([64, 64, 68], n);
    const dark = y < 4 ? 18 : 0; // 顶部暗带（锻造面）
    return cl2([100 + dark, 100 + dark, 106 + dark], n);
  });
  paintTile(179, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const frame = x < 2 || x > 13 || y < 2 || y > 13;
    if (frame) return cl2([92, 116, 92], n); // 石绿框
    const eye = x >= 5 && x <= 10 && y >= 5 && y <= 10;
    if (eye) return cl2([28, 80, 52], n); // 绿眼
    return cl2([116, 140, 116], n);
  });
  /* —— D532 紫水晶块（174）：紫底 + 层状晶面 —— */
  paintTile(174, (x, y, R) => {
    const n = (R() - 0.5) * 18;
    const band = y % 5 === 0 ? 16 : 0;
    const fac = hash2(x, y, 4411) < 0.25 ? 14 : 0;
    return cl2([138 + band + fac, 90 + band * 0.5, 200 + fac], n);
  });
  railTileBase(169, 'rail', false, false);
  railTileBase(170, 'rail', false, true);
  railTileBase(171, 'prail', false, false);
  railTileBase(172, 'prail', true, false);
  railTileBase(173, 'drail', false, false);
  paintTile(166, (x, y, R) => {
    // D448 漏斗：铁质顶面 + 中央漏口（六面对称；官方顶面为格栅、侧面带漏斗形，边界见日志）
    const n = (R() - 0.5) * 12;
    const edge = x === 0 || y === 0 || x === 15 || y === 15;
    if (edge) return cl2([92, 94, 98], n);
    const hole = x >= 4 && x <= 11 && y >= 4 && y <= 11;
    if (hole) return cl2([22, 22, 26], n);
    const grate = (x % 4 === 0 || y % 4 === 0) ? 10 : 0;
    return cl2([150 + grate, 152 + grate, 158 + grate], n);
  });
  /* —— Day8 新作物贴图 104-118（图集 8×16=128 槽的 104-118，仍余 119-127）——
     104 甘蔗（带节青绿蔗茎）/ 105-108 甜菜根 4 age / 109 西瓜侧面 / 110 西瓜顶面 /
     111-114 西瓜茎 4 外观阶段（age 0-1/2-3/4-6/7）/ 115-118 南瓜茎 4 外观阶段。 */
  paintTile(104, (x, y, R) => {
    // 官方样式：两根带节的蔗茎（每 5px 一道深色蔗节），左暗右亮做圆柱感，背景透明
    const stalk = x === 3 || x === 4 || x === 10 || x === 11;
    if (!stalk || y < 1) return [0, 0, 0, 0];
    const n = (R() - 0.5) * 18;
    const shade = (x === 3 || x === 10) ? -16 : 8;
    if (y % 5 === 0) return cl2([84, 124, 52], shade * 0.5 + n);          // 蔗节
    return cl2([116 + shade, 166 + shade, 72], n);
  });
  const beetrootTile = (i: number, stage: number) => paintTile(i, (x, y, R) => {
    // 官方 4 个 age 各一张：叶丛渐高；成熟（stage 3）叶丛底部露出紫色根头
    const h = CROP_H[stage], top = 15 - h;
    if (y < top) return [0, 0, 0, 0];
    const n = (R() - 0.5) * 18;
    if (stage >= 2 && y >= 15 - Math.max(2, Math.round(h * 0.32)) && Math.abs(x - 7.5) <= (stage === 3 ? 2.1 : 1.5)) {
      return [cl(150, n), cl(46, n * 0.6), cl(80, n * 0.6), 255];          // 紫红根头
    }
    const dx = Math.abs(x - 7.5), t = (y - top) / h;
    const spread = 1.4 + t * 5.4 - hash2(x, 0, 191) * 1.4;                 // 圆叶向上张开
    if (dx <= spread && (y + x) % 9 !== 0) {
      const shade = dx > spread - 1 ? 0.85 : 1;
      return [cl(64 * shade, n * 0.6), cl(126 * shade, n), cl(56 * shade, n * 0.5), 255];
    }
    return [0, 0, 0, 0];
  });
  for (let s = 0; s < 4; s++) beetrootTile(105 + s, s);
  paintTile(109, (x, y, R) => {
    // 西瓜侧面：深浅相间的锯齿竖纹（官方 Melon side 的斑驳条纹）
    const band = hash2(x >> 1, y >> 3, 211) < 0.45;
    const n = (R() - 0.5) * 12;
    return cl2(band ? [86, 138, 40] : [134, 180, 66], n);
  });
  paintTile(110, (x, y, R) => {
    // 西瓜顶面：同色系粗斑（官方顶面为斑驳圆纹）
    const band = hash2(x >> 2, y >> 2, 212) < 0.45;
    const n = (R() - 0.5) * 12;
    return cl2(band ? [86, 138, 40] : [134, 180, 66], n);
  });
  const stemTile = (i: number, stage: number, young: readonly number[], ripe: readonly number[]) => paintTile(i, (x, y, R) => {
    // 官方 StemBlock：细茎 + 卷须，逐龄长高；完全成熟转黄褐（"green when young, yellow once fully grown"）
    const h = CROP_H[stage], top = 15 - h;
    if (y < top) return [0, 0, 0, 0];
    const n = (R() - 0.5) * 16;
    const col = stage === 3 ? ripe : young;
    const curl = Math.round(hash2(0, y >> 2, 221) * 2.4) - 1;              // 茎身左右蜿蜒 -1..1
    if (Math.abs(x - (7.5 + curl)) <= 0.8) return cl2(col, n);
    if (stage >= 1 && ((y === top + 2 && (x === 5 || x === 10)) || (y === top + 7 && (x === 5 || x === 10)))) {
      return cl2(col, n * 0.85);                                           // 侧卷须
    }
    return [0, 0, 0, 0];
  });
  for (let s = 0; s < 4; s++) stemTile(111 + s, s, [70, 130, 52], [172, 150, 60]);  // 西瓜茎
  for (let s = 0; s < 4; s++) stemTile(115 + s, s, [84, 124, 54], [180, 144, 66]);  // 南瓜茎

  /* —— 红石 V（D613）：177 灯笼补绘 / 178-184 探测器·目标方块·活塞 ——
   * 177 灯笼在 R19 注册了贴图槽位却从未绘制（渲染为全透明），本批补齐（视觉缺陷修复）。 */
  paintTile(177, (x, y, R) => {
    // 灯笼：深铁框 + 暖黄灯芯（官方 Lantern 为铁笼内火光）
    const n = (R() - 0.5) * 12;
    const frame = x <= 1 || x >= 14 || y <= 1 || y >= 14 || (x === 7 || x === 8) && y > 2 && y < 13;
    if (frame) return cl2([54, 50, 46], n);
    const glow = y < 4 ? 0.72 : 1;                       // 顶部略暗（铁盖阴影）
    return cl2([236 * glow, 196 * glow, 96 * glow], n * 0.6);
  });
  paintTile(178, (x, y, R) => {
    // 阳光探测器顶面：蓝黑太阳能板 + 分格亮线（官方 Daylight Detector 顶面为蓝色电池板）
    const n = (R() - 0.5) * 10;
    if (x === 0 || y === 0 || x === 15 || y === 15) return cl2([44, 52, 74], n);
    if (x % 5 === 0 || y % 5 === 0) return cl2([96, 130, 190], n * 0.5);
    return cl2([32, 62, 128], n);
  });
  paintTile(179, (x, y, R) => {
    // 探测器侧面：深石底座 + 顶缘一道电池板蓝边
    const n = (R() - 0.5) * 14;
    if (y <= 2) return cl2([38, 66, 132], n * 0.6);
    if (y === 3) return cl2([86, 118, 172], n * 0.6);
    return cl2([92, 90, 86], n);
  });
  const targetRing = (x: number, y: number, n: number): number[] => {
    // 目标方块：同心环（官方 Target 为干草底 + 红白靶环）
    const d = Math.hypot(x - 7.5, y - 7.5);
    if (d > 6.6) return cl2([176, 148, 92], n);          // 干草外框
    const band = Math.floor(d / 1.45) % 2;
    return cl2(band ? [206, 74, 58] : [232, 226, 210], n);
  };
  paintTile(180, (x, y, R) => targetRing(x, y, (R() - 0.5) * 10));
  paintTile(181, (x, y, R) => targetRing(x, y, (R() - 0.5) * 10));
  paintTile(182, (x, y, R) => {
    // 活塞正面：木板外框 + 深色推杆座（官方 Piston 正面中央为圆孔与推杆）
    const n = (R() - 0.5) * 12;
    const d = Math.hypot(x - 7.5, y - 7.5);
    if (d < 2.2) return cl2([88, 78, 62], n * 0.5);
    if (d < 4.2) return cl2([128, 112, 88], n * 0.6);
    if (x <= 1 || y <= 1 || x >= 14 || y >= 14) return cl2([150, 132, 104], n * 0.6);
    return cl2([176, 154, 120], n);
  });
  paintTile(183, (x, y, R) => {
    // 粘性活塞正面：木框中央一块半透明感史莱姆（官方 Sticky Piston 为粘液面）
    const n = (R() - 0.5) * 12;
    const d = Math.hypot(x - 7.5, y - 7.5);
    if (x <= 1 || y <= 1 || x >= 14 || y >= 14) return cl2([150, 132, 104], n * 0.6);
    if (d < 5.6) {
      const blob = hash2(x >> 1, y >> 1, 233) < 0.5 ? [118, 196, 96] : [146, 214, 118];
      return cl2(blob, n * 0.7);
    }
    return cl2([168, 148, 116], n);
  });
  paintTile(184, (x, y, R) => {
    // 活塞头：浅木推板 + 四边压深（官方 Piston Head 为木质推板）
    const n = (R() - 0.5) * 10;
    if (x <= 1 || y <= 1 || x >= 14 || y >= 14) return cl2([150, 132, 104], n * 0.6);
    if (x === 2 || y === 2) return cl2([196, 176, 142], n * 0.5);
    return cl2([180, 160, 126], n);
  });
  paintTile(185, (x, y, R) => {
    // 活塞侧面：竖木纹 + 底部石座（官方活塞侧面上木下石）
    const n = (R() - 0.5) * 10;
    if (y >= 13) return cl2([122, 118, 112], n * 0.8);
    const grain = (x * 5 + (y >> 2)) % 7 === 0;
    return cl2(grain ? [162, 142, 110] : [176, 154, 120], n);
  });
  paintTile(186, (x, y, R) => {
    // 活塞顶/底面：木板 + 四角铆钉
    const n = (R() - 0.5) * 10;
    const corner = (x <= 2 || x >= 13) && (y <= 2 || y >= 13);
    if (corner) return cl2([128, 112, 88], n * 0.6);
    const seam = y === 7 || y === 8;
    return cl2(seam ? [156, 136, 106] : [176, 154, 120], n);
  });
  paintTile(187, (x, y, R) => {
    // R29 远古残骸矿石面：深棕基底 + 螺旋状黑褐色纹路（官方 Ancient Debris 面近似）
    const n = (R() - 0.5) * 12;
    const spiral = Math.abs(Math.round(Math.sqrt((x - 7.5) ** 2 + (y - 7.5) ** 2)) % 5 - 2) < 1
      && ((x * 7 + y * 3) % 11) < 5;
    if (spiral) return cl2([64, 48, 40], n * 0.5);
    const speck = (x * 5 + y * 11) % 13 === 0;
    return cl2(speck ? [98, 74, 58] : [110, 82, 64], n);
  });
  // —— R40 粘液块 / 蜂蜜块（ext 840/841；图集槽 320/321，8×44 = 352 槽内无需扩容）——
  // 官方 Slime Block：半透明绿色胶状，四边略深、内部有气泡高光；本项目为不透明像素近似。
  paintTile(320, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const edge = x <= 1 || y <= 1 || x >= 14 || y >= 14;
    if (edge) return cl2([68, 132, 56], n * 0.7);
    const bubble = ((x - 5) ** 2 + (y - 5) ** 2 < 6) || ((x - 11) ** 2 + (y - 10) ** 2 < 4);
    if (bubble) return cl2([168, 224, 132], n * 0.5);
    const vein = (x * 3 + y * 5) % 17 === 0;
    return cl2(vein ? [96, 176, 74] : [112, 196, 88], n);
  });
  // 官方 Honey Block：琥珀橙，顶部有浅色蜜面、侧面竖向流淌纹。
  paintTile(321, (x, y, R) => {
    const n = (R() - 0.5) * 9;
    if (x <= 1 || x >= 14) return cl2([176, 112, 32], n * 0.7);
    if (y <= 1) return cl2([236, 184, 76], n * 0.6);
    if (y >= 14) return cl2([168, 104, 28], n * 0.7);
    const drip = (x % 5 === 2) && y > 3;
    return cl2(drip ? [224, 156, 52] : [206, 138, 42], n);
  });

  // —— R46-D1225：中继器延迟档贴图（tiles 322-345，24 张 = 4 方向 × delay 2-4 × 通/断）——
  // 官方 Redstone Repeater：第二火把（可动火把）沿 u 轴随延迟档位从输入端向输出端移动（1 档 u≈5 标准位、
  // 2 档 u≈7、3 档 u≈9、4 档 u≈11），顶边 4 刻度点亮到当前档。delay 1 沿用既有 129-136（标准位）。
  const repeaterDelayTile = (i: number, dir: number, delay: number, lit: boolean) => paintTile(i, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const edge = x === 0 || y === 0 || x === 15 || y === 15;
    if (edge) return cl2([84, 84, 88], n);
    const u = dir === 0 ? x : dir === 1 ? 15 - x : dir === 2 ? y : 15 - y;
    const v = dir === 0 || dir === 1 ? y - 7 : x - 7;
    const av = Math.abs(v);
    // 可动火把（位置随 delay：2→7、3→9、4→11）
    const torchU = 5 + delay * 2;
    if (u === torchU && av >= 4 && av <= 5) return cl2(lit ? [246, 118, 72] : [92, 74, 62], n);
    // 固定输入端火把（u=5 已被可动火把占用时省略——delay 2 起固定火把与刻度并存）
    if (u === 5 && av >= 4 && av <= 5) return cl2(lit ? [246, 118, 72] : [92, 74, 62], n);
    // 顶边刻度（4 刻度，点亮到 delay：y=1..2、u = 3/6/9/12）
    if (y <= 2 && av <= 1) { const tick = Math.round((u - 3) / 3); if (tick >= 0 && tick < delay) return cl2(lit ? [226, 70, 52] : [150, 148, 146], n); }
    // 中央二极管条
    if (av <= 1 && u >= 2 && u <= 12) return cl2(lit ? [208, 52, 40] : [116, 114, 112], n);
    // 箭头（输出端三角）
    if (u >= 10 && av <= (14 - u) + 1 && u !== torchU) return cl2(lit ? [226, 70, 52] : [150, 148, 146], n);
    return cl2([132, 130, 128], n);
  });
  let repDelayTile = 322;
  for (let dir = 0; dir < 4; dir++) for (let delay = 2; delay <= 4; delay++) {
    repeaterDelayTile(repDelayTile++, dir, delay, false);
    repeaterDelayTile(repDelayTile++, dir, delay, true);
  }
  // —— R48-D1273 下界维度贴图（tiles 346-348，8×44=352 槽内）——
  // 346 下界岩：红褐色粗噪点（官方 Netherrack #7A3B3B 基色 + 大颗粒噪声 + 暗斑簇）。
  paintTile(346, (x, y, R) => {
    const n = (R() - 0.5) * 36;
    const m = ((x >> 2) + (y >> 2)) % 3 === 0 ? 0.86 : 1;
    const speck = (x * 5 + y * 9) % 13 < 2 ? 0.8 : 1;
    return cl2([122, 59, 59], n * m * speck);
  });
  // 347 下界传送门框架：黑曜石黑底（微噪）+ 四边紫色镶边（官方传送门紫纹近似）。
  paintTile(347, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const edge = x === 0 || y === 0 || x === 15 || y === 15;
    if (edge) return cl2([126, 62, 176], n);
    if ((x === 1 || x === 14 || y === 1 || y === 14) && (x + y) % 3 !== 0) return cl2([94, 44, 138], n);
    return cl2([24, 20, 32], n + (((x >> 1) + (y >> 1)) % 2 === 0 ? 6 : 0));
  });
  // 348 下界传送门（门体）：紫色旋涡（同心弧纹明暗呼吸），alpha 190 半透明近似
  // （池化渲染端 alpha 支持未证实，按不透明渲染也可接受——与樱花叶同边界）。
  paintTile(348, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const dx = x - 7.5, dy = y - 7.5;
    const r = Math.sqrt(dx * dx + dy * dy);
    const swirl = Math.sin(r * 2.1 - Math.atan2(dy, dx) * 2 + 1.2);
    const m = (0.82 + 0.18 * swirl) * (r < 3.2 ? 1.18 : 1);
    return [cl(96 * m, n), cl(38 * m, n), cl(168 * m, n), 190];
  });
  // —— R52-D1432 末地维度贴图（tiles 349-351，8×44=352 槽内最后三槽）——
  // 349 末地石：淡黄绿色粗粉底（官方 End Stone #DBDE9C 基色 + 颗粒噪声 + 浅色斑块）。
  paintTile(349, (x, y, R) => {
    const n = (R() - 0.5) * 22;
    const m = ((x >> 2) + (y >> 2)) % 4 === 0 ? 1.06 : ((x >> 3) + (y >> 3)) % 3 === 0 ? 0.92 : 1;
    const speck = (x * 7 + y * 5) % 11 < 2 ? 0.9 : 1;
    return cl2([219, 222, 156], n * m * speck);
  });
  // 350 末地传送门（门体）：深黑星空（官方星点门体近似：近黑底 + 稀疏亮点），不透明渲染。
  paintTile(350, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    const star = hash2(x, y, TEXTURE_SEED ^ 0x3e0d) < 0.06;
    const glimmer = ((x + y) % 7 === 0 && (x * y) % 5 === 0) ? 26 : 0;
    if (star) return cl2([190, 210, 235], 0);
    return cl2([9, 7, 14], n + glimmer);
  });
  // 351 紫颂植物：灰紫茎干（官方 Chorus Plant #9070A8 近似：竖向纤维 + 节点明暗）。
  paintTile(351, (x, y, R) => {
    const n = (R() - 0.5) * 16;
    const fiber = (x + (y >> 1)) % 4 === 0 ? 0.86 : 1;
    const node = y % 6 === 0 ? 1.12 : 1;
    return cl2([148, 116, 172], n * fiber * node);
  });
  // R57 拉杆/按钮附着方向变体（ext 858-887）：图集 8×44=352 槽已被 R52 用尽（349-351 为
  // 最后三槽）——三处同步的 atlas 侧按换装先例（R53 水晶/紫珀、R54 蜂巢、R55 旗帜）复用
  // 基础件贴图（拉杆 124 / 木按钮 125 / 石按钮 126），零新槽；附着几何由 redstone_ext
  // .blockGeoFor 按面组装，贴图槽位不变。红石线连接形状贴图（十字/直线/转角变体）同理
  // 无空闲槽，按任务预案跳过（见 redstone_rules.ts 简化边界注释）。
  // R48 下界承载块换装（blocks.ts 对 BLOCKS[STONE] 的下界覆盖配套）：
  // 下界会话挖掘承载块（STONE=3）的粒子取色跟随下界岩贴图。
  if (NETHER_WORLD) tileAvg[3] = tileAvg[346];
  // R52 末地承载块换装（blocks.ts 对 BLOCKS[STONE]/BLOCKS[TALL_GRASS] 的末地覆盖配套）：
  // 末地会话挖掘承载块（STONE=3 / TALL_GRASS=17）的粒子取色跟随末地石 / 紫颂植物贴图。
  if (END_WORLD) { tileAvg[3] = tileAvg[349]; tileAvg[TALL_GRASS] = tileAvg[351]; }
  // —— R81 地质方块贴图（tiles 352-389，38 张；第0波扩容账本段 [352,704) 首批占用，
  // 见 test/contracts/atlas_capacity.ts 账本追列与 docs/minecraft-alignment.md 槽位登记）——
  // 352 深板岩：深灰横层理（官方 Deepslate #43434E 基色 + 层带明暗）
  paintTile(352, (x, y, R) => {
    const band = (y % 8 < 4) ? 1 : 0.88;
    const n = (R() - 0.5) * 10;
    return cl2([67 + band * 8, 67 + band * 8, 80 + band * 6], n);
  });
  // 353 深板岩圆石：圆石拼贴（tile 11 模式深灰化）
  paintTile(353, (x, y, R) => {
    const cell = hash2(x >> 2, y >> 2, 813) * 34 - 17;
    const edge = (x % 4 === 0 || y % 4 === 0) ? -26 : 0;
    const n = (R() - 0.5) * 12;
    return cl2([76, 76, 88], cell + edge + n);
  });
  // 354 磨制深板岩：细密纹 + 边框（官方 Polished Deepslate 亮暗四分格）
  paintTile(354, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    if (x === 0 || y === 0 || x === 15 || y === 15) return cl2([54, 54, 64], n);
    const quad = ((x >> 3) + (y >> 3)) % 2 === 0 ? 6 : -4;
    return cl2([74, 74, 86], quad + n);
  });
  // 355 深板岩砖：砖纹（两行错缝）
  paintTile(355, (x, y, R) => {
    const row = y >> 2;
    const seam = (y % 4 === 3) || (x === ((row % 2 === 0) ? 7 : 3) % 16 && y % 4 !== 3) || (x === ((row % 2 === 0) ? 15 : 11) && y % 4 !== 3);
    const n = (R() - 0.5) * 9;
    return cl2(seam ? [48, 48, 58] : [82, 82, 94], n);
  });
  // 356 深板岩瓦：小方瓦纹（官方 Deepslate Tiles 2×2 细瓦）
  paintTile(356, (x, y, R) => {
    const seam = (x % 4 === 0 || y % 4 === 0) ? -30 : ((x % 2) ^ (y % 2)) === 0 ? 5 : 0;
    const n = (R() - 0.5) * 8;
    return cl2([80, 80, 92], seam + n);
  });
  // 357-364 深板岩矿 ×8：深板岩底 + 母矿色矿斑簇（对齐母矿 tile 色相）
  {
    const ORE_TILE_COLORS: ReadonlyArray<readonly [number, number, number]> = [
      [42, 42, 46],    // 煤
      [216, 175, 147], // 铁
      [226, 162, 102], // 铜
      [252, 238, 75],  // 金
      [255, 44, 44],   // 红石
      [38, 92, 208],   // 青金石
      [98, 237, 228],  // 钻石
      [23, 217, 191],  // 绿宝石
    ];
    for (let i = 0; i < 8; i++) {
      const oc = ORE_TILE_COLORS[i]!;
      paintTile(357 + i, (x, y, R) => {
        const band = (y % 8 < 4) ? 1 : 0.9;
        const n = (R() - 0.5) * 9;
        const spot = hash2(x, y, 837 + i * 17) < 0.13;
        if (spot) return cl2(oc, (R() - 0.5) * 14);
        return cl2([70, 70, 82], n * band);
      });
    }
  }
  // 365 凝灰岩：灰褐斑驳层理（官方 Tuff #6D6356 近似）
  paintTile(365, (x, y, R) => {
    const n = (R() - 0.5) * 16;
    const patch = hash2(x >> 1, y >> 1, 853) < 0.2 ? 10 : 0;
    return cl2([112, 102, 88], n + patch);
  });
  // 366 方解石：白灰大理石纹（官方 Calcite #DFDFDC）
  paintTile(366, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    const vein = hash2(x >> 1, y >> 1, 859) < 0.16 ? -22 : 0;
    return cl2([223, 223, 216], n + vein);
  });
  // 367 红沙：红橙微波纹（官方 Red Sand #B4683B 近似，tile 7 模式红化）
  paintTile(367, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const wave = Math.sin(x * 0.9 + (y >> 2) * 2.1) * 7;
    let c = [186, 106, 58]; if (R() < 0.08) c = [168, 94, 50];
    return cl2([c[0] + wave, c[1] + wave, c[2] + wave], n);
  });
  // 368/369 红砂岩侧/顶：横条层理 / 平滑顶（tile 17/59 砂岩模式红化）
  paintTile(368, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    const band = (y % 6 < 2) ? -10 : 0;
    return cl2([188, 106, 58], n + band);
  });
  paintTile(369, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const smooth = hash2(x >> 2, y >> 2, 863) < 0.2 ? -8 : 0;
    return cl2([196, 114, 64], n + smooth);
  });
  // 370 平滑红砂岩：更平直（官方 Smooth Red Sandstone）
  paintTile(370, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    return cl2([200, 118, 66], n);
  });
  // 371 砂土：泥土 + 灰石粒更多（官方 Coarse Dirt = dirt with gravel）
  paintTile(371, (x, y, R) => {
    const c = (vnoise(x * 0.45, y * 0.45, 12) + 1) / 2;
    const t = [[134, 96, 67], [121, 86, 60], [146, 105, 74], [110, 78, 54]][Math.min(3, (c * 4) | 0)];
    if (hash2(x, y, 867) < 0.14) return [150, 148, 146];
    const n = (R() - 0.5) * 10;
    return cl2(t, n);
  });
  // 372/373 灰化土顶/侧：橙棕腐殖顶（官方 Podzol）+ 侧土面顶部橙边
  paintTile(372, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const patch = hash2(x >> 1, y >> 1, 871) < 0.18 ? 14 : 0;
    return cl2([104, 62, 30], n + patch);
  });
  paintTile(373, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    if (y < 3 + ((x * 7 + 3) % 2)) return cl2([104, 62, 30], n);
    let c = [134, 96, 67]; if (R() < 0.1) c = [110, 78, 52];
    return cl2(c, n);
  });
  // 374/375 菌丝体顶/侧：紫灰菌丝顶（官方 Mycelium）+ 侧土面顶部紫灰边
  paintTile(374, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const speck = hash2(x, y, 877) < 0.12 ? 18 : 0;
    return cl2([122, 99, 133], n + speck);
  });
  paintTile(375, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    if (y < 3 + ((x * 5 + 1) % 2)) return cl2([122, 99, 133], n);
    let c = [134, 96, 67]; if (R() < 0.1) c = [110, 78, 52];
    return cl2(c, n);
  });
  // 376 缠根泥土：泥土 + 根须线（官方 Rooted Dirt）
  paintTile(376, (x, y, R) => {
    const c = (vnoise(x * 0.45, y * 0.45, 12) + 1) / 2;
    const t = [[134, 96, 67], [121, 86, 60], [146, 105, 74], [110, 78, 54]][Math.min(3, (c * 4) | 0)];
    const root = ((x * 3 + y * 7) % 11 === 0) || ((x * 7 - y * 5 + 80) % 13 === 0);
    const n = (R() - 0.5) * 10;
    if (root) return cl2([92, 64, 42], n * 0.6);
    return cl2(t, n);
  });
  // 377/378 土径顶/侧：压实浅黄顶（官方 Dirt Path）+ 侧土面顶部浅黄边
  paintTile(377, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const grain = hash2(x >> 1, y >> 1, 881) < 0.15 ? -10 : 0;
    return cl2([151, 115, 73], n + grain);
  });
  paintTile(378, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    if (y < 4) return cl2([151, 115, 73], n);
    let c = [134, 96, 67]; if (R() < 0.1) c = [110, 78, 52];
    return cl2(c, n);
  });
  // 379 海晶石砖：青绿砖纹（官方 Prismarine Bricks #6B8C72 近似）
  paintTile(379, (x, y, R) => {
    const seam = (y % 4 === 3) || (x === ((y >> 2) % 2 === 0 ? 7 : 3));
    const n = (R() - 0.5) * 12;
    return cl2(seam ? [78, 104, 88] : [112, 146, 120], n);
  });
  // 380 暗海晶石：深青绿暗砖（官方 Dark Prismarine #32594D）
  paintTile(380, (x, y, R) => {
    const seam = (y % 4 === 3) || (x === ((y >> 2) % 2 === 0 ? 7 : 3));
    const n = (R() - 0.5) * 10;
    return cl2(seam ? [26, 46, 40] : [54, 94, 80], n);
  });
  // 381/382 骨块侧/顶：骨白竖纹 / 骨环顶（官方 Bone Block）
  paintTile(381, (x, y, R) => {
    const stripe = hash2(x, 0, 883) * 18 - 9;
    const seam = x % 8 === 7 ? -20 : 0;
    const n = (R() - 0.5) * 8;
    return cl2([220, 216, 200], stripe + seam + n);
  });
  paintTile(382, (x, y, R) => {
    const dx = x - 7.5, dy = y - 7.5;
    const ring = Math.abs(Math.sin(Math.sqrt(dx * dx + dy * dy) * 1.6)) > 0.6 ? -18 : 0;
    const n = (R() - 0.5) * 8;
    return cl2([222, 218, 202], ring + n);
  });
  // 383-385 蛙明灯三色：赭红/苔绿/珍白（官方 Froglight 内亮外框微暗）
  const frogTile = (i: number, c: readonly [number, number, number]) => paintTile(i, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    const frame = x === 0 || y === 0 || x === 15 || y === 15 ? 0.9 : 1;
    const core = ((x - 8) ** 2 + (y - 8) ** 2 < 30) ? 1.08 : 1;
    return cl2([c[0] * frame * core, c[1] * frame * core, c[2] * frame * core], n);
  });
  frogTile(383, [249, 223, 135]);
  frogTile(384, [194, 233, 140]);
  frogTile(385, [232, 221, 232]);
  // 386/387 下界疣块/诡异疣块：暗红/青蓝疣粒（官方 Nether/Warped Wart Block）
  paintTile(386, (x, y, R) => {
    const n = (R() - 0.5) * 20;
    const wart = hash2(x >> 1, y >> 1, 887) < 0.3 ? 22 : 0;
    return cl2([140, 15, 30], n + wart);
  });
  paintTile(387, (x, y, R) => {
    const n = (R() - 0.5) * 20;
    const wart = hash2(x >> 1, y >> 1, 889) < 0.3 ? 22 : 0;
    return cl2([24, 127, 120], n + wart);
  });
  // 388 菌光体：橙黄光斑同心（官方 Shroomlight）
  paintTile(388, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    const dx = x - 7.5, dy = y - 7.5;
    const glow = 1 + 0.16 * Math.cos(Math.sqrt(dx * dx + dy * dy) * 1.4);
    return cl2([249 * glow, 165 * glow, 92 * glow], n);
  });
  // 389 黑石：深黑石质（官方 Blackstone #2B2528 + 碎斑）
  paintTile(389, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const speck = hash2(x >> 1, y >> 1, 893) < 0.16 ? 12 : 0;
    return cl2([43, 37, 40], n + speck);
  });

  /* —— R82（第4波）染色装饰与木族批量贴图（tiles 390-487，98 张；第0波账本段 [352,704)
   * 第二批占用，见 test/contracts/atlas_capacity.ts 账本追列基线 488）——
   * 染色玻璃板/旗帜/床零新槽（玻璃板 tile=221+色序、旗帜/床侧复用羊毛段，见 blocks.ts R82 段）。 */

  // 390-405 混凝土 16 色：官方色值（/w/Dyed_items 色表）压暗平滑面 + 细颗粒
  // 406-421 混凝土粉末 16 色：同色系沙砾感（粗颗粒 + 明暗斑）
  {
    const DYE_RGB: ReadonlyArray<readonly [number, number, number]> = [
      [233, 236, 236], [240, 118, 19], [189, 68, 179], [58, 175, 217], [248, 198, 39], [112, 185, 25],
      [237, 141, 172], [62, 68, 71], [142, 142, 134], [21, 140, 145], [121, 42, 172], [53, 57, 157],
      [114, 71, 40], [84, 109, 27], [161, 39, 34], [20, 21, 25],
    ];
    for (let i = 0; i < 16; i++) {
      const c = DYE_RGB[i]!;
      paintTile(390 + i, (x, y, R) => {
        const n = (R() - 0.5) * 9;
        const pit = hash2(x >> 1, y >> 1, 901 + i * 7) < 0.1 ? -14 : 0;
        return cl2([c[0] * 0.92, c[1] * 0.92, c[2] * 0.92], n + pit); // 混凝土比染料略哑
      });
      paintTile(406 + i, (x, y, R) => {
        const n = (R() - 0.5) * 22;
        const grain = hash2(x, y, 941 + i * 7) < 0.24 ? (hash2(x, y, 953 + i * 7) < 0.5 ? 18 : -20) : 0;
        return cl2([c[0] * 0.96, c[1] * 0.96, c[2] * 0.96], n + grain);
      });
    }
  }

  // 422-445 六木材族 ×4（原木侧/原木顶/木板/去皮侧）：竖树皮纹 / 年轮 / 横板缝 / 平滑竖纹
  // 446 橡木去皮侧 / 447 樱木去皮侧（既有两族补剥皮态）
  {
    const WOOD_PAL: ReadonlyArray<{ bark: [number, number, number]; top: [number, number, number]; plank: [number, number, number] }> = [
      { bark: [58, 38, 24], top: [100, 80, 50], plank: [114, 84, 54] },   // 云杉
      { bark: [214, 212, 196], top: [192, 180, 140], plank: [192, 175, 122] }, // 白桦（树皮带深色横斑）
      { bark: [84, 66, 42], top: [150, 120, 90], plank: [160, 115, 80] }, // 丛林
      { bark: [90, 60, 36], top: [168, 110, 70], plank: [168, 90, 50] },  // 金合欢
      { bark: [56, 42, 26], top: [110, 86, 54], plank: [66, 43, 20] },    // 深色橡木
      { bark: [86, 48, 32], top: [150, 90, 60], plank: [118, 54, 48] },   // 红树
    ];
    for (let f = 0; f < 6; f++) {
      const p = WOOD_PAL[f]!;
      const base = 422 + f * 4;
      paintTile(base, (x, y, R) => { // 原木侧：竖树皮沟纹
        const n = (R() - 0.5) * 10;
        const seam = (x % 5 === 0 && hash2(x, y >> 2, 971 + f * 3) < 0.6) ? -16 : 0;
        const knot = hash2(x >> 1, y >> 1, 981 + f * 3) < 0.05 ? 10 : 0;
        return cl2(p.bark, n + seam + knot);
      });
      paintTile(base + 1, (x, y, R) => { // 原木顶：年轮
        const dx = x - 7.5, dy = y - 7.5;
        const ring = Math.abs(Math.sin(Math.sqrt(dx * dx + dy * dy) * 1.7)) > 0.55 ? -16 : 0;
        const n = (R() - 0.5) * 8;
        return cl2(p.top, ring + n);
      });
      paintTile(base + 2, (x, y, R) => { // 木板：横板缝错缝
        const row = y >> 2;
        const seam = (y % 4 === 3) || (x === ((row % 2 === 0) ? 7 : 3) % 16 && y % 4 !== 3) ? -18 : 0;
        const n = (R() - 0.5) * 9;
        return cl2(p.plank, seam + n);
      });
      paintTile(base + 3, (x, y, R) => { // 去皮原木侧：平滑竖木纹（比树皮亮）
        const n = (R() - 0.5) * 8;
        const grain = (x % 6 === 2 && (y + x) % 7 < 3) ? -9 : 0;
        const light = 1.12;
        return cl2([p.plank[0] * light, p.plank[1] * light, p.plank[2] * light], n + grain);
      });
    }
    paintTile(446, (x, y, R) => { // 橡木去皮侧：橡木板色偏亮平滑
      const n = (R() - 0.5) * 8;
      const grain = (x % 6 === 2 && (y + x) % 7 < 3) ? -9 : 0;
      return cl2([146, 116, 72], n + grain);
    });
    paintTile(447, (x, y, R) => { // 樱木去皮侧：樱木粉棕平滑（CHERRY_LOG 深红棕 → 去皮浅粉棕）
      const n = (R() - 0.5) * 8;
      const grain = (x % 6 === 2 && (y + x) % 7 < 3) ? -9 : 0;
      return cl2([188, 116, 124], n + grain);
    });
  }

  // 448-463 染色蜡烛 16 色：蜡身竖纹 + 蜡泪顶面（u8 CANDLE tile 24 模式按染料色着色）
  {
    const DYE_RGB2: ReadonlyArray<readonly [number, number, number]> = [
      [233, 236, 236], [240, 118, 19], [189, 68, 179], [58, 175, 217], [248, 198, 39], [112, 185, 25],
      [237, 141, 172], [62, 68, 71], [142, 142, 134], [21, 140, 145], [121, 42, 172], [53, 57, 157],
      [114, 71, 40], [84, 109, 27], [161, 39, 34], [20, 21, 25],
    ];
    for (let i = 0; i < 16; i++) {
      const c = DYE_RGB2[i]!;
      paintTile(448 + i, (x, y, R) => {
        const n = (R() - 0.5) * 8;
        const drip = y < 3 ? 1.12 : 1; // 蜡泪顶面提亮
        const wick = x === 8 && y < 2 ? -60 : 0; // 烛芯暗痕
        return cl2([c[0] * drip, c[1] * drip, c[2] * drip], n + wick);
      });
    }
  }

  // 464-468 珊瑚块 5 型（活）：官方珊瑚色 + 珊瑚虫瘤状凸斑
  // 469-473 珊瑚株 5 型（活）：枝杈状纹理（十字面/扇共用）
  // 474-478 失活珊瑚块 5 型：灰化版本（官方失活一律灰色）
  // 479-483 失活珊瑚株 5 型：灰化枝杈
  {
    const CORAL_PAL: ReadonlyArray<readonly [number, number, number]> = [
      [50, 100, 165], [200, 100, 150], [145, 80, 185], [195, 45, 45], [220, 190, 75],
    ];
    for (let i = 0; i < 5; i++) {
      const c = CORAL_PAL[i]!;
      paintTile(464 + i, (x, y, R) => { // 活块：瘤状珊瑚虫
        const n = (R() - 0.5) * 14;
        const polyp = hash2(x >> 1, y >> 1, 991 + i * 5) < 0.3 ? 22 : 0;
        return cl2(c, n + polyp);
      });
      paintTile(469 + i, (x, y, R) => { // 活株：枝杈（暗背景 + 亮枝）
        const n = (R() - 0.5) * 10;
        const branch = (x * 5 + y * 3 + (hash2(x, y, 1001 + i * 5) * 4 | 0)) % 8 < 3;
        if (branch) return cl2([c[0] * 1.1, c[1] * 1.1, c[2] * 1.1], n);
        return cl2([c[0] * 0.62, c[1] * 0.62, c[2] * 0.62], n);
      });
      const g = 150; // 失活灰
      paintTile(474 + i, (x, y, R) => {
        const n = (R() - 0.5) * 14;
        const polyp = hash2(x >> 1, y >> 1, 1011 + i * 5) < 0.3 ? 16 : 0;
        return cl2([g, g, g], n + polyp);
      });
      paintTile(479 + i, (x, y, R) => {
        const n = (R() - 0.5) * 10;
        const branch = (x * 5 + y * 3 + (hash2(x, y, 1021 + i * 5) * 4 | 0)) % 8 < 3;
        if (branch) return cl2([168, 168, 168], n);
        return cl2([118, 118, 118], n);
      });
    }
  }

  // 484/485 海绵 / 湿海绵：官方 Sponge 黄多孔 / 湿海绵暗黄棕 + 孔洞
  paintTile(484, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const hole = hash2(x >> 1, y >> 1, 1031) < 0.18 ? -46 : 0;
    return cl2([196, 178, 74], n + hole);
  });
  paintTile(485, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const hole = hash2(x >> 1, y >> 1, 1037) < 0.18 ? -40 : 0;
    return cl2([142, 122, 60], n + hole);
  });

  // 486 雕刻南瓜正面：南瓜橙 + 深色鬼脸雕痕（tile 44 南瓜皮色底）
  paintTile(486, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const rib = x % 4 === 0 ? -10 : 0;
    const eye = ((y >= 4 && y <= 6) && ((x >= 3 && x <= 6) || (x >= 9 && x <= 12)))
      || (y >= 9 && y <= 12 && x >= 4 && x <= 11 && !(y === 9 && (x === 5 || x === 10)) && !(y >= 11 && x >= 6 && x <= 9));
    if (eye) return cl2([64, 40, 12], n);
    return cl2([204, 122, 34], n + rib);
  });
  // 487 南瓜灯正面：暗南瓜底 + 发光黄脸（官方 Jack o'Lantern 亮度 15 的外观语义）
  paintTile(487, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const rib = x % 4 === 0 ? -8 : 0;
    const eye = ((y >= 4 && y <= 6) && ((x >= 3 && x <= 6) || (x >= 9 && x <= 12)))
      || (y >= 9 && y <= 12 && x >= 4 && x <= 11 && !(y === 9 && (x === 5 || x === 10)) && !(y >= 11 && x >= 6 && x <= 9));
    if (eye) return cl2([255, 214, 92], n + 10);
    return cl2([112, 66, 18], n + rib);
  });

  // —— 第6波 潮涌核心（tile 488；图集账本 [488,704) 首槽，见 atlas_capacity 追列）——
  // 官方 Conduit：海晶石青绿壳 + 中央海之心橙黄眼。16×16 内做「外框深青 + 四角开口 + 中心眼」，
  // 四面对称（潮涌核心无朝向语义；激活态由 conduit_rules 运行时判定，贴图不区分开关）。
  paintTile(488, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    const dx = x - 7.5, dy = y - 7.5;
    const r2 = dx * dx + dy * dy;
    if (x === 0 || y === 0 || x === 15 || y === 15) return cl2([36, 74, 74], n);
    const notch = (x >= 6 && x <= 9) || (y >= 6 && y <= 9);
    if (r2 <= 6.25) return cl2([238, 176, 58], n + 12); // 中心眼（海之心橙黄）
    if (r2 <= 16) return cl2([84, 140, 132], n + 6);
    if (notch) return cl2([54, 104, 98], n);
    return cl2([64, 118, 110], n);
  });


  // —— R85（第7波）农业作物与食物合成链（tiles 489-507，19 张；账本基线 508）——
  // 489/490 红/棕蘑菇（十字面植物，透明背景）
  for (const [tile, cap, spot] of [[489, [176, 48, 40], [232, 220, 200]], [490, [138, 96, 64], [210, 190, 150]]] as const) {
    paintTile(tile, (x, y, R) => {
      const n = (R() - 0.5) * 16;
      const inCap = y >= 2 && y <= 7 && x >= 3 && x <= 12 && !(y === 2 && (x < 5 || x > 10));
      const inStem = x >= 6 && x <= 9 && y >= 8 && y <= 14;
      if (!inCap && !inStem) return [0, 0, 0, 0];
      if (inCap && hash2(x, y, 2101 + tile) < 0.18) return [spot[0] + n, spot[1] + n, spot[2] + n, 255];
      const c = inCap ? cap : [222, 210, 186];
      return [cl(c[0], n), cl(c[1], n), cl(c[2], n), 255];
    });
  }
  // 491 蘑菇柄（米白竖纹）
  paintTile(491, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    const line = x === 4 || x === 8 || x === 12 ? -12 : 0;
    return cl2([214, 202, 176], n + line);
  });
  // 492/493 红/棕蘑菇块（菌盖色 + 浅色斑点，六面同 tile）
  paintTile(492, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    return hash2(x >> 1, y >> 1, 2111) < 0.16 ? cl2([232, 220, 200], n) : cl2([176, 48, 40], n);
  });
  paintTile(493, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    return hash2(x >> 1, y >> 1, 2117) < 0.16 ? cl2([210, 190, 150], n) : cl2([138, 96, 64], n);
  });
  // 494 海带（透明背景 + 波浪绿带）
  paintTile(494, (x, y, R) => {
    const off = Math.round(Math.sin(y * 0.8) * 1.5);
    if (x < 6 + off || x > 9 + off) return [0, 0, 0, 0];
    const n = (R() - 0.5) * 14;
    return cl2(y % 5 === 0 ? [42, 90, 34] : [62, 122, 48], n);
  });
  // 495-497 可可果 age 0/1/2（小→大，绿黄→橙→棕）
  const COCOA_COLORS: ReadonlyArray<readonly [number, number, number]> = [[118, 150, 60], [212, 132, 42], [138, 74, 32]];
  for (let age = 0; age < 3; age++) {
    const col = COCOA_COLORS[age]!;
    paintTile(495 + age, (x, y, R) => {
      const n = (R() - 0.5) * 14;
      const w = 2 + age;
      if (y < 3 || y > 13 || x < 8 - w || x > 7 + w) return [0, 0, 0, 8];
      const ridge = (x + age) % 3 === 0 ? -14 : 0;
      return cl2(col, n + ridge);
    });
  }
  // 498 竹竿（透明背景 + 节环）/ 499 竹笋
  paintTile(498, (x, y, R) => {
    if (x < 6 || x > 9) return [0, 0, 0, 0];
    const n = (R() - 0.5) * 12;
    if (y % 6 === 0) return cl2([84, 112, 42], n - 8);
    return cl2([122, 154, 58], n);
  });
  paintTile(499, (x, y, R) => {
    if (y > 11 || x < 4 || x > 11) return [0, 0, 0, 0];
    const n = (R() - 0.5) * 12;
    return cl2(y > 8 ? [92, 118, 44] : [150, 176, 90], n);
  });
  // 500/501 脚手架侧/顶（竹架 + 横杆）
  paintTile(500, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const post = x <= 2 || x >= 13 || y <= 2 || y >= 13;
    const brace = Math.abs(x - y) <= 1 || Math.abs(x + y - 15) <= 1;
    return post || brace ? cl2([168, 148, 92], n) : [0, 0, 0, 0];
  });
  paintTile(501, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const grid = x % 5 <= 1 || y % 5 <= 1 || x === 15 || y === 15;
    return grid ? cl2([178, 158, 100], n) : [0, 0, 0, 0];
  });
  // 502/503 蛋糕顶/侧（奶油白 + 顶面红点；侧面蛋糕层）
  paintTile(502, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    if (hash2(x, y, 2131) < 0.12) return cl2([220, 60, 60], n);
    return cl2([240, 234, 216], n);
  });
  paintTile(503, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    if (y < 4) return cl2([240, 234, 216], n);
    if (y === 4 || y === 9) return cl2([208, 178, 138], n);
    return cl2([232, 206, 168], n);
  });
  // 504/505 洞穴藤蔓（有/无发光浆果，透明背景）
  paintTile(504, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    const vine = x >= 7 && x <= 8;
    const berry = (x - 5) * (x - 5) + (y - 6) * (y - 6) <= 3 || (x - 10) * (x - 10) + (y - 11) * (y - 11) <= 3;
    if (berry) return cl2([232, 161, 58], n + 12);
    if (vine) return cl2([86, 120, 52], n);
    return [0, 0, 0, 0];
  });
  paintTile(505, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const vine = (x >= 7 && x <= 8) || (y > 3 && y < 12 && (x === 6 || x === 9));
    return vine ? cl2([86, 120, 52], n) : [0, 0, 0, 0];
  });
  // 506/507 堆肥桶侧/顶（木桶 + 深色堆肥）
  paintTile(506, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    if (x % 5 === 0) return cl2([96, 68, 38], n);
    if (y < 2 || y > 13) return cl2([112, 80, 44], n);
    return cl2([150, 112, 64], n);
  });
  paintTile(507, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const rim = x < 2 || x > 13 || y < 2 || y > 13;
    return rim ? cl2([112, 80, 44], n) : cl2([68, 54, 32], n + (hash2(x, y, 2143) < 0.2 ? -12 : 0));
  });

  /* —— 第9波（2026-11-21）火把花/瓶子草（tiles 508/509，2 张；账本基线 508 → 510）——
   * 十字面植物：透明底 + 茎/花冠像素（官方 Torchflower 橙红火把花 / Pitcher Plant 青绿瓶状）。 */
  paintTile(508, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    const stem = x >= 7 && x <= 8 && y >= 6 && y <= 14;
    const leaf = (y === 11 && (x === 5 || x === 6 || x === 9 || x === 10));
    const petal = (y >= 2 && y <= 6) && ((x - 7.5) ** 2 + (y - 4) ** 2 < 12);
    if (stem) return cl2([74, 118, 54], n);
    if (leaf) return cl2([96, 146, 62], n);
    if (petal) {
      const core = (x - 7.5) ** 2 + (y - 4) ** 2 < 2.5;
      return cl2(core ? [255, 232, 150] : [240, 146, 42], n);
    }
    return [0, 0, 0, 0];
  });
  paintTile(509, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    const stem = x >= 7 && x <= 8 && y >= 12 && y <= 15;
    const body = (y >= 5 && y <= 12) && Math.abs(x - 7.5) <= (y <= 7 ? 2 : 3);
    const lip = y === 5 && x >= 5 && x <= 10;
    if (stem) return cl2([62, 106, 58], n);
    if (body) return cl2(lip ? [140, 206, 196] : [90, 168, 160], n + (x < 7 ? 8 : -6));
    if (y === 2 && x >= 6 && x <= 9) return cl2([110, 190, 118], n); // 顶部叶片
    return [0, 0, 0, 0];
  });

  /* —— 第15波（2026-11-21）交互方块与生长系（tiles 510-528，19 张；占用 [510,600) 空闲区
   * 的低段，账本追列 [510, 528]，基线仍为 704）——
   *   510 梯子 / 511 告示牌 / 512 悬挂牌 / 513-514 木桶侧·顶 / 515-517 高炉前·侧·顶
   *   518-519 切石机顶·侧 / 520-521 制箭台顶·侧 / 522 紫水晶母岩 / 523-526 芽小·中·大·簇
   *   527 滴水石块 / 528 石锥。上半台阶复用底台阶 tile。 */
  paintTile(510, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const rail = x === 2 || x === 3 || x === 12 || x === 13;
    const rung = (y === 3 || y === 7 || y === 11) && x >= 2 && x <= 13;
    if (rail || rung) return cl2([156, 112, 60], n);
    return [0, 0, 0, 0];
  });
  paintTile(511, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    if (x < 2 || x > 13 || y < 2 || y > 13) return cl2([112, 78, 40], n);
    if (y === 5 || y === 9) return cl2([186, 146, 88], n);
    return cl2([202, 166, 106], n + (hash2(x, y, 2301) < 0.12 ? -10 : 0));
  });
  paintTile(512, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    if (y < 3) return cl2([92, 92, 96], n); // 吊链横梁
    if (x < 2 || x > 13 || y < 4 || y > 14) return cl2([118, 82, 44], n);
    return cl2([164, 126, 76], n + (y === 8 ? -12 : 0));
  });
  paintTile(513, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    if (y === 2 || y === 3 || y === 12 || y === 13) return cl2([108, 108, 112], n); // 铁箍
    if (x % 4 === 0) return cl2([94, 64, 34], n);
    return cl2([148, 108, 62], n);
  });
  paintTile(514, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    const rim = x < 2 || x > 13 || y < 2 || y > 13;
    if (rim) return cl2([108, 108, 112], n);
    if (x % 4 === 0 || y % 4 === 0) return cl2([104, 72, 38], n);
    return cl2([162, 120, 70], n);
  });
  paintTile(515, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    if (x < 2 || x > 13 || y < 2 || y > 13) return cl2([86, 86, 90], n);
    if (y >= 9 && y <= 10 && x >= 5 && x <= 10) return cl2([255, 154, 52], n + 16); // 炉口
    if (x >= 6 && x <= 9 && y >= 3 && y <= 7) return cl2([54, 54, 58], n);
    return cl2([118, 112, 108], n);
  });
  paintTile(516, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    if (x % 6 === 0 || y % 6 === 0) return cl2([92, 88, 86], n);
    return cl2([126, 120, 116], n);
  });
  paintTile(517, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    const vent = x >= 6 && x <= 9 && y >= 6 && y <= 9;
    return vent ? cl2([72, 72, 76], n) : cl2([132, 126, 122], n);
  });
  paintTile(518, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    if (x < 2 || x > 13 || y < 2 || y > 13) return cl2([96, 96, 100], n);
    if (y >= 7 && y <= 8 && x >= 3 && x <= 12) return cl2([174, 174, 178], n + 10); // 锯槽
    return cl2([138, 136, 132], n);
  });
  paintTile(519, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    if (y >= 2 && y <= 3) return cl2([174, 174, 178], n); // 铁台面
    if (x % 5 === 0) return cl2([104, 102, 98], n);
    return cl2([134, 132, 128], n);
  });
  paintTile(520, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    if (x % 4 === 0 || y % 4 === 0) return cl2([118, 84, 44], n);
    if ((x + y) % 7 === 0) return cl2([198, 198, 202], n); // 燧石箭头
    return cl2([182, 146, 88], n);
  });
  paintTile(521, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    if (y === 3 || y === 12) return cl2([118, 84, 44], n);
    if (x >= 7 && x <= 8 && y >= 4 && y <= 11) return cl2([218, 218, 222], n); // 羽毛/箭杆
    return cl2([174, 138, 84], n);
  });
  paintTile(522, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    if (hash2(x, y, 2311) < 0.2) return cl2([196, 146, 236], n + 20);
    return cl2([132, 86, 178], n);
  });
  const AME_TILES: ReadonlyArray<readonly [number, number, number]> = [
    [166, 116, 204], [184, 136, 222], [202, 158, 236], [228, 196, 248],
  ];
  for (let st = 0; st < 4; st++) {
    const [cr, cg, cb] = AME_TILES[st]!;
    paintTile(523 + st, (x, y, R) => {
      const n = (R() - 0.5) * 12;
      const facet = (x + y + st * 3) % 5 === 0 || (x - y + 8) % 7 === 0;
      return cl2(facet ? [cl(cr, 18), cl(cg, 18), cl(cb, 18)] : [cr, cg, cb], n);
    });
  }
  paintTile(527, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const streak = x === 4 || x === 5 || x === 11;
    return cl2(streak ? [154, 130, 104] : [172, 148, 120], n + (hash2(x, y, 2321) < 0.18 ? -12 : 0));
  });
  paintTile(528, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const shine = x >= 7 && x <= 9;
    return cl2(shine ? [196, 172, 142] : [164, 140, 112], n);
  });

  // —— 第13波 红石基础件（tiles 600-608，9 张；账本基线 609）——
  // 600/601/602 木·铁·铜活板门：横向板缝 + 金属铆钉/铜绿斑
  paintTile(600, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    if (x < 1 || x > 14 || y < 1 || y > 14) return cl2([96, 66, 38], n);
    if (y % 5 === 0) return cl2([112, 78, 44], n - 8);
    return cl2([150, 110, 64], n);
  });
  paintTile(601, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    if (x < 1 || x > 14 || y < 1 || y > 14) return cl2([112, 112, 116], n);
    if ((x === 3 || x === 12) && (y === 3 || y === 12)) return cl2([196, 196, 200], n + 20);
    if (y === 7 || y === 8) return cl2([136, 136, 140], n - 6);
    return cl2([158, 158, 162], n);
  });
  paintTile(602, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    if (x < 1 || x > 14 || y < 1 || y > 14) return cl2([104, 62, 38], n);
    const patina = hash2(x, y, 2311) < 0.12;
    if (patina) return cl2([74, 138, 116], n);
    if (y % 5 === 0) return cl2([148, 88, 52], n - 8);
    return cl2([196, 116, 70], n);
  });
  // 603 橡木栅栏（柱/横杆共用）：竖木纹 + 深色边
  paintTile(603, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    const grain = x % 4 === 1 ? -14 : 0;
    return cl2(x < 1 || x > 14 ? [92, 64, 36] : [148, 108, 62], n + grain);
  });
  // 604 下界砖栅栏：深红砖块 + 暗缝
  paintTile(604, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const row = y >> 3, off = row % 2 === 0 ? 0 : 4;
    if (y % 8 === 7 || (x + off) % 8 === 7) return cl2([52, 24, 24], n);
    return cl2([92, 40, 38], n);
  });
  // 605 钟：金色钟体轮廓（几何为多盒，贴图提供金属明暗）
  paintTile(605, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    const dx = x - 7.5, dy = y - 8;
    const d = Math.sqrt(dx * dx + dy * dy * 0.7);
    if (d < 3) return cl2([96, 70, 20], n);
    if (d < 5.5) return cl2([214, 168, 52], n + 8);
    return cl2([242, 206, 92], n);
  });
  // 606/607 避雷针关/开：铜杆竖纹（开态提亮 + 白热顶端）
  paintTile(606, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    if (x < 6 || x > 9) return cl2([116, 72, 44], n);
    return cl2(y < 2 ? [226, 146, 82] : [168, 100, 58], n);
  });
  paintTile(607, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    if (x < 6 || x > 9) return cl2([150, 94, 54], n);
    return cl2(y < 3 ? [255, 250, 220] : [242, 176, 90], n + 10);
  });
  // 608 激活铁轨：深灰底 + 橙黄双轨 + 中央红 T 形激活条
  paintTile(608, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    if (x === 3 || x === 12) return cl2([214, 142, 42], n + 8);
    if (y === 7 || y === 8) return cl2([196, 62, 32], n + 4);
    return cl2([86, 86, 90], n);
  });

  /* —— 第14波（2026-11-21）铜族 / 讲台 / 垂滴叶 / 合成器 + 红石线连接形状 ——
   * 账本 [609, 702]（见 test/contracts/atlas_capacity.ts 第14波追列；基线 609 → 703）：
   *   609-688 红石线形状 5 亮度档 × 16 邻接掩码（透明底 + 2px 走线，alphaTest 裁掉空像素）
   *   689-692 铜四阶段实心面 / 693-696 铜格栅 / 697-698 讲台（木面/书页）
   *   699-700 垂滴叶（叶面/茎）/ 701-702 合成器（顶面网格/侧面） */
  // 红石线连接形状：mask bit0=+x 1=-x 2=+z 3=-z；band 0 = 无电（level 0），1-4 = 1-4/5-8/9-12/13-15
  const WIRE_BAND_RGB: ReadonlyArray<readonly [number, number, number]> = [
    [92, 10, 8], [132, 22, 14], [174, 32, 18], [214, 46, 26], [255, 66, 42],
  ];
  for (let band = 0; band < 5; band++) {
    const [cr, cg, cb] = WIRE_BAND_RGB[band]!;
    for (let mask = 0; mask < 16; mask++) {
      paintTile(609 + band * 16 + mask, (x, y, R) => {
        const n = (R() - 0.5) * 16;
        const armE = (mask & 1) !== 0 && x >= 8 && y >= 7 && y <= 8;
        const armW = (mask & 2) !== 0 && x <= 7 && y >= 7 && y <= 8;
        const armS = (mask & 4) !== 0 && y >= 8 && x >= 7 && x <= 8;
        const armN = (mask & 8) !== 0 && y <= 7 && x >= 7 && x <= 8;
        const center = x >= 6 && x <= 9 && y >= 6 && y <= 9;
        if (!(armE || armW || armS || armN || center)) return [0, 0, 0, 0];
        const core = center && x >= 7 && x <= 8 && y >= 7 && y <= 8;
        return cl2([cl(cr, core ? 18 : 0), cl(cg, core ? 10 : 0), cl(cb, core ? 8 : 0)], n);
      });
    }
  }
  // 铜四阶段实心面（块/切制/楼梯/台阶/墙/灯/门共用换装；板缝 + 边缘暗化 + 高龄铜绿斑）
  const COPPER_STAGE_RGB: ReadonlyArray<readonly [number, number, number]> = [
    [196, 116, 70], [206, 148, 112], [128, 168, 140], [94, 158, 122],
  ];
  for (let s = 0; s < 4; s++) {
    const [br, bg, bb] = COPPER_STAGE_RGB[s]!;
    paintTile(689 + s, (x, y, R) => {
      const n = (R() - 0.5) * 14;
      const edge = x < 1 || x > 14 || y < 1 || y > 14;
      const seam = x === 7 || y === 7;
      if (s >= 2 && hash2(x, y, 2401 + s) < 0.18) return cl2([72, 138, 112], n); // 铜绿斑
      return cl2(edge ? [cl(br, -40), cl(bg, -30), cl(bb, -24)] : seam ? [cl(br, -18), cl(bg, -14), cl(bb, -10)] : [br, bg, bb], n);
    });
    // 铜格栅：孔洞网格（整格不透明近似——孔用暗色而非透明，避免引入透明通道）
    paintTile(693 + s, (x, y, R) => {
      const n = (R() - 0.5) * 12;
      const hole = (x % 5 === 2 || x % 5 === 3) && (y % 5 === 2 || y % 5 === 3);
      const edge = x < 1 || x > 14 || y < 1 || y > 14;
      if (hole) return cl2([34, 28, 24], n);
      return cl2(edge ? [cl(br, -44), cl(bg, -34), cl(bb, -26)] : [cl(br, -6), cl(bg, -4), cl(bb, -2)], n);
    });
  }
  // 697 讲台木面（底座/柱；书页几何由 redstone_ext 出盒）
  paintTile(697, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const edge = x < 1 || x > 14 || y < 1 || y > 14;
    const grain = x % 5 === 1 ? -12 : 0;
    return cl2(edge ? [86, 58, 32] : [146, 104, 60], n + grain);
  });
  // 698 讲台书页：米白纸 + 横向字行
  paintTile(698, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    if (y >= 2 && y <= 13 && (y % 3 === 0) && x >= 3 && x <= 12) return cl2([128, 118, 100], n);
    return cl2([232, 224, 200], n);
  });
  // 699 大型垂滴叶叶面：亮绿 + 主脉/侧脉
  paintTile(699, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    if (Math.abs(x - 7.5) < 1) return cl2([96, 156, 66], n + 6);
    if ((x + y) % 6 === 0) return cl2([112, 174, 78], n + 4);
    return cl2([128, 190, 88], n);
  });
  // 700 垂滴叶茎：深绿竖纹
  paintTile(700, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    if (x < 4 || x > 11) return cl2([58, 96, 44], n);
    return cl2([86, 136, 62], n + (x % 3 === 0 ? -6 : 4));
  });
  // 701 合成器顶面：暗铁底 + 3×3 凹格
  paintTile(701, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    const grid = x % 5 === 0 || y % 5 === 0;
    return cl2(grid ? [66, 62, 58] : [118, 112, 104], n);
  });
  // 702 合成器侧面：深灰铁身 + 铆钉/输出口
  paintTile(702, (x, y, R) => {
    const n = (R() - 0.5) * 8;
    if ((x === 3 || x === 12) && (y === 3 || y === 12)) return cl2([176, 172, 164], n + 12);
    if (y >= 7 && y <= 8 && x >= 6 && x <= 9) return cl2([58, 54, 50], n);
    return cl2([132, 126, 118], n);
  });
  // 703 R83 灵魂火（灵魂火把/灵魂火共用）：青蓝火焰 + 暗底（第0波最后一槽，账本基线抬到 704）
  paintTile(703, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const cx = Math.abs(x - 7.5);
    const cy = (y - 2) / 12;
    const half = cy < 0.25 ? 1.2 : cy < 0.6 ? 2.4 : cy < 0.85 ? 3.2 : 2.0;
    if (y >= 2 && y <= 13 && cx < half) {
      const core = cx < 1.1;
      return cl2(core ? [206, 250, 255] : [74, 190, 232], n + (core ? 12 : 4));
    }
    return cl2([18, 28, 44], n);
  });

  /* —— 第12波（2026-11-21）末地深化：末地烛 / 末影箱 / 紫颂花 ——
   * 账本 [597, 599]（第0波扩容后的空闲槽 [510, 600) 内取号；见 test/contracts/atlas_capacity.ts
   * 第12波追列；ATLAS_ROWS 不动、不复用他族槽位）：
   *   597 末地烛：透明底 + 纵向白杆（十字面渲染；alphaTest 裁掉空气像素）
   *   598 末影箱：黑曜石底 + 紫色眼睛/镶边（整格不透明）
   *   599 紫颂花：紫红花瓣 + 浅色花心（十字面） */
  paintTile(597, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const cx = Math.abs(x - 7.5);
    if (cx > 1.6) return [0, 0, 0, 0]; // 透明底（十字面镂空）
    const core = cx < 0.7;
    const tip = y <= 3;
    return cl2(tip ? (core ? [246, 242, 255] : [214, 206, 240]) : (core ? [238, 234, 246] : [198, 194, 218]), n + (core ? 6 : 0));
  });
  paintTile(598, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    const edge = x < 1 || x > 14 || y < 1 || y > 14;
    if (edge) return cl2([26, 22, 36], n);
    // 中央紫色「眼」：椭圆眼白 + 竖瞳
    const dx = (x - 7.5) / 4.6, dy = (y - 7.5) / 2.8;
    if (dx * dx + dy * dy < 1) {
      if (Math.abs(x - 7.5) < 1.1) return cl2([40, 12, 48], n + 4);
      return cl2([176, 92, 214], n + 10);
    }
    if (hash2(x >> 1, y >> 1, 1201) < 0.16) return cl2([54, 40, 66], n); // 紫黑曜石斑
    return cl2([34, 30, 44], n);
  });
  paintTile(599, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    const dx = (x - 7.5) / 6.2, dy = (y - 7.5) / 6.8;
    if (dx * dx + dy * dy > 1) return [0, 0, 0, 0]; // 透明底
    const core = Math.abs(x - 7.5) < 2 && Math.abs(y - 7.5) < 2;
    if (core) return cl2([236, 196, 236], n + 8);
    return cl2([178, 108, 190], n + (y < 6 ? 6 : 0));
  });

  /* —— 第16波（2026-11-21）探索/考古/细雪/火焰（tiles 529-532；账本 [529, 532]，
   * 占用 [529, 596) 空闲带低段，ATLAS_ROWS 不动、不复用他族槽位；见 atlas_capacity 追列）：
   *   529 细雪：近白冷蓝颗粒（整格不透明）
   *   530 可疑的沙：沙底 + 深色刷痕漩涡
   *   531 可疑的沙砾：沙砾灰底 + 深色刷痕
   *   532 火焰：橙黄火舌（透明底，十字面渲染） */
  paintTile(529, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    const v = vnoise(x * 0.5, y * 0.5, 5291);
    return cl2(v > 0.25 ? [242, 246, 252] : v < -0.3 ? [214, 224, 238] : [230, 238, 248], n);
  });
  paintTile(530, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const swirl = Math.sin((x + y * 0.6) * 0.8 + hash2(x >> 2, y >> 2, 5301) * 3) * 0.5 + 0.5;
    if (swirl > 0.72 && (x + y) % 3 === 0) return cl2([176, 150, 100], n);
    return cl2([218, 202, 154], n);
  });
  paintTile(531, (x, y, R) => {
    const n = (R() - 0.5) * 18;
    const swirl = Math.sin((x - y * 0.7) * 0.75 + hash2(x >> 1, y >> 1, 5311) * 4) * 0.5 + 0.5;
    if (swirl > 0.7) return cl2([84, 80, 76], n);
    return cl2([126, 122, 118], n);
  });
  paintTile(532, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const cx = Math.abs(x - 7.5);
    const cy = (y - 2) / 12;
    const half = cy < 0.2 ? 2.0 : cy < 0.5 ? 3.4 : cy < 0.78 ? 3.0 : 2.2;
    if (y >= 2 && y <= 13 && cx < half) {
      const core = cx < 1.3 && y > 4;
      return cl2(core ? [255, 236, 132] : [244, 140, 36], n + (core ? 10 : 4));
    }
    return [0, 0, 0, 0];
  });

  /* —— 第17波（2026-11-22）营火（tile 533；账本 [533, 533]，占用 [533,596] 空闲带低段，
   * ATLAS_ROWS 不动、不复用他族槽位；见 atlas_capacity 第17波追列）：
   *   533 营火：交叉原木 + 橙黄火舌（点燃态；熄灭态复用木板 tile 10）。 */
  paintTile(533, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const logA = Math.abs((x - 15) - (y - 15) * 0.9) < 1.6;
    const logB = Math.abs(x - y * 0.9) < 1.6;
    if (y >= 9 && (logA || logB)) return cl2([126, 82, 42], n);
    const cx = Math.abs(x - 7.5);
    const cy = (y - 1) / 9;
    const half = cy < 0.25 ? 3.2 : cy < 0.6 ? 2.4 : 1.4;
    if (y >= 3 && y <= 12 && cx < half) {
      const core = cx < 1.0 && y > 5;
      return cl2(core ? [255, 226, 110] : [238, 128, 32], n + (core ? 8 : 2));
    }
    return cl2([74, 52, 30], n); // 炭底
  });

  // —— R39 族批量纹理（180 条目族；paint 返回 [r,g,b] 自动加噪/或 [r,g,b,a] 完整/或 hex 字符串）——
  const famHex = (h: string): Pixel => {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
  };
  for (const j of FAMILY_TILE_JOBS) {
    paintTile(j.tile, (x, y, R) => {
      const v = j.paint(x, y, R);
      if (typeof v === 'string') return famHex(v);
      if (v.length === 4) return v;
      return cl2(v, (R() - 0.5) * 12);
    });
  }

  /* —— 内容注册修复批（2026-11-22）：历史复用槽迁出，tiles 534-539 ——
   * 账本 [534, 539]（第0波扩容后的空闲带 [534,596) 低段；见 atlas_capacity 修复批追列）：
   *   534 干草块侧 / 535 干草块顶 / 536 陷阱箱 / 537 轻质测重板 / 538 重质测重板 / 539 刷怪笼。
   * 此前分别复用蓝羊毛 43 / 箱子 31 / 熔炉 49·50 / 铁栏杆 93——同槽多语义的注册违规已消除。
   * 置于 R39 族批量纹理之后：不改变既有 tile 的 RNG 序列（图集像素零漂移）。 */
  paintTile(534, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const strand = hash2(x >> 1, y, 5341) < 0.16 ? 9 : 0;
    const bind = y === 3 || y === 12 ? -26 : 0; // 两道捆绳阴影
    return cl2([210, 178, 74], n + strand + bind);
  });
  paintTile(535, (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const dx = x - 7.5, dy = y - 7.5;
    const ring = Math.sin(Math.sqrt(dx * dx + dy * dy) * 2.4) > 0 ? 9 : -9;
    const cut = x === 0 || y === 0 || x === 15 || y === 15 ? -18 : 0;
    return cl2([214, 184, 82], n + ring + cut);
  });
  paintTile(536, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    if (x === 0 || y === 0 || x === 15 || y === 15) return cl2([58, 36, 20], n);
    if (y < 3 || y > 12) return cl2([104, 68, 36], n); // 上下木框
    const latch = x >= 6 && x <= 9 && y >= 5 && y <= 10;
    if (latch) return cl2(x === 7 || x === 8 ? [176, 56, 48] : [78, 48, 30], n + 6); // 红色锁扣（陷阱箱）
    return cl2([128, 88, 48], n + (hash2(x >> 1, y >> 1, 5361) < 0.2 ? 7 : 0));
  });
  paintTile(537, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const edge = x < 1 || y < 1 || x > 14 || y > 14 ? -26 : 0;
    const bevel = x === 1 || y === 1 ? 16 : 0;
    return cl2([214, 178, 64], n + edge + bevel + (hash2(x, y, 5371) < 0.08 ? 10 : 0));
  });
  paintTile(538, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const edge = x < 1 || y < 1 || x > 14 || y > 14 ? -30 : 0;
    const bevel = x === 1 || y === 1 ? 18 : 0;
    return cl2([176, 178, 184], n + edge + bevel + (hash2(x, y, 5381) < 0.07 ? 8 : 0));
  });
  paintTile(539, (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const bar = x % 4 === 1 || y % 4 === 1;
    if (bar) return cl2([62, 66, 78], n + 10); // 笼状铁栏
    const glow = hash2(x >> 1, y >> 1, 5391) < 0.14 ? 14 : 0;
    return cl2([24, 26, 34], n + glow); // 深色笼内空腔
  });

  /* —— R92 自然生态 / 霜冰 / 试炼密室（tiles [704, 714]，ATLAS_ROWS 88→90 扩容）——
   * 六树种树叶：基色 + 叶隙暗点 + 叶脉亮线（程序化，不是官方资源包）；
   * 霜冰：淡蓝冰面 + 细裂纹；试炼刷怪笼：铜框 + 暗腔 + 中心光核（激活态更亮）；
   * 宝库：铜面 + 钥匙孔（开态中心发光）。 */
  const leafPaint = (tile: number, base: readonly [number, number, number], accent: readonly [number, number, number]) =>
    paintTile(tile, (x, y, R) => {
      const n = (R() - 0.5) * 16;
      const gap = hash2(x, y, tile * 7 + 1) < 0.17;
      const vein = (x * 3 + y * 5) % 11 === 0;
      if (gap) return cl2([base[0] * 0.55, base[1] * 0.6, base[2] * 0.55], n);
      return cl2(vein ? accent : base, n);
    });
  leafPaint(704, [46, 82, 58], [70, 108, 74]);   // 云杉：深冷绿
  leafPaint(705, [96, 132, 66], [126, 158, 86]); // 白桦：黄绿
  leafPaint(706, [36, 110, 44], [58, 140, 60]);  // 丛林：浓绿
  leafPaint(707, [104, 128, 52], [134, 152, 70]); // 金合欢：橄榄
  leafPaint(708, [40, 72, 34], [62, 96, 48]);    // 深色橡木：暗绿
  leafPaint(709, [52, 104, 62], [78, 132, 82]);  // 红树：青绿
  paintTile(710, (x, y, R) => {
    const n = (R() - 0.5) * 12;
    const crack = hash2(x * 3 + y, y * 5 - x, 7101) < 0.09;
    const edge = x === 0 || y === 0 || x === 15 || y === 15 ? 18 : 0;
    return crack ? cl2([148, 190, 220], n - 16) : cl2([172, 212, 236], n + edge);
  });
  const trialPaint = (tile: number, core: readonly [number, number, number], coreGlow: number) =>
    paintTile(tile, (x, y, R) => {
      const n = (R() - 0.5) * 12;
      const frame = x < 2 || y < 2 || x > 13 || y > 13;
      if (frame) return cl2([132, 96, 62], n + (x === 2 || y === 2 ? 16 : 0)); // 铜框
      const dx = x - 7.5, dy = y - 7.5;
      const r = Math.sqrt(dx * dx + dy * dy);
      if (r < 3.2) return cl2(core, n + coreGlow);
      if (r < 4.2) return cl2([38, 40, 48], n);
      return cl2([58, 60, 70], n + (hash2(x >> 1, y >> 1, tile) < 0.2 ? 8 : 0));
    });
  trialPaint(711, [86, 74, 52], 4);   // 关：暗核
  trialPaint(712, [236, 168, 72], 26); // 激活：亮核
  const vaultPaint = (tile: number, open: boolean) =>
    paintTile(tile, (x, y, R) => {
      const n = (R() - 0.5) * 12;
      const frame = x < 2 || y < 2 || x > 13 || y > 13;
      if (frame) return cl2([150, 104, 58], n + 10);
      const keyhole = x >= 7 && x <= 8 && y >= 6 && y <= 10;
      if (keyhole) return cl2([30, 26, 24], n);
      if (open) {
        const glow = Math.max(0, 1 - Math.abs(x - 7.5) / 6) * 26;
        return cl2([96, 78, 52], n + glow);
      }
      return cl2([112, 88, 58], n + (hash2(x >> 1, y >> 1, tile * 3 + 1) < 0.15 ? 10 : 0));
    });
  vaultPaint(713, false);
  vaultPaint(714, true);

}
export const atlasTex = new THREE.CanvasTexture(atlasCanvas);
atlasTex.magFilter = THREE.NearestFilter;              // 近处保持像素风
atlasTex.minFilter = THREE.NearestMipmapLinearFilter;  // 远处：层内最近邻、层间线性——比 LinearMipmapLinear 明显锐利，像素风不被双线性糊平
atlasTex.generateMipmaps = true;
atlasTex.anisotropy = 16; // 各向异性过滤拉满，斜视角更清晰（显卡不支持会自动降级）
atlasTex.colorSpace = THREE.SRGBColorSpace;
// tileUV 抽离到 tileuv.ts（纯函数，worker 安全）；此处转出保持兼容
export { tileUV, TILE_PAD } from './tileuv';
