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
// 8 列 × 20 行，每格 128px（64px 高清贴图 + 32px 边距防 mipmap 串色）；图块 0-118，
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
    const cx = (i % 8) * 128, cy = ((i / 8) | 0) * 128;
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

}
export const atlasTex = new THREE.CanvasTexture(atlasCanvas);
atlasTex.magFilter = THREE.NearestFilter;              // 近处保持像素风
atlasTex.minFilter = THREE.LinearMipmapLinearFilter;   // 远处用 mipmap 抗闪烁
atlasTex.generateMipmaps = true;
atlasTex.anisotropy = 16; // 各向异性过滤拉满，斜视角更清晰（显卡不支持会自动降级）
atlasTex.colorSpace = THREE.SRGBColorSpace;
// tileUV 抽离到 tileuv.ts（纯函数，worker 安全）；此处转出保持兼容
export { tileUV, TILE_PAD } from './tileuv';
