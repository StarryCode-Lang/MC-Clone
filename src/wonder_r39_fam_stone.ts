/* R39-C 族数据模块：石族 22 条目（石 9 + 砂岩 6 + 石砖 4 + 冰雪 3）。
 *
 * 零依赖纯数据模块：禁止 import（本文件被主线程聚合进 wonder_r39_families.ts，
 * 供 blocktables/atlas/blocks/crafting 四挂接点消费）。
 *
 * id/tile 分配（连续 22 条）：
 *   石 9     ext 765-773 / tile 253-261（granite…dripstone_block）
 *   砂岩 6   ext 774-779 / tile 262-267（cut/smooth/chiseled sandstone + red 三件套）
 *   石砖 4   ext 780-783 / tile 268-271（mossy/cracked/chiseled stone bricks + deepslate_tiles）
 *   冰雪 3   ext 784-786 / tile 272-274（packed_ice/blue_ice/snow_block）
 *
 * 配方 4 条（材料 id 字面量均经实测存在：基石 = 族方块 765-767，雪球 IT_SNOWBALL=525）：
 *   磨制花岗岩/闪长岩/安山岩 = 4 × 基石 2×2（官方 n=4）；
 *   雪块 = 4 × 雪球（官方 n=1）。
 *   省略注明：浮冰（官方 = 3×3 冰块，ICE=27 可用）与蓝冰（官方 = 3×3 浮冰）配方
 *   为守住 4 条上限省略，创造库存取。石砖变体无配方（官方烧炼/创造库）。
 *
 * paint 返回 [r,g,b]（atlas 消费端自动加噪 + alpha，内部 clamp255 兜底）；
 * R() 为注入式 PRNG（禁 Math.random），每个 paint 至少调用 1 次防平色；
 * 斑块/砖纹等确定性花纹用内置整数 hash（hash2），不依赖 R 的跨像素调用顺序。
 */

export const STONE_BASE = 765;
export const STONE_TILE_BASE = 253;

/** 与 wonder_r39_families.ts 的 FamilyBlock/FamilyTileJob/FamilyRecipe 结构兼容（零 import，结构化类型）。 */
export interface StoneFamilyBlock { id: number; def: { name: string; en: string; tiles: number[]; drop: number; hard: number } }
export interface StoneTileJob { tile: number; paint: (x: number, y: number, R: () => number) => [number, number, number] | [number, number, number, number] | string }
export interface StoneFamilyRecipe { pattern: string[]; key: Record<string, number>; out: number; n?: number }

type RGB = [number, number, number];

/** '#RRGGBB' → [r,g,b]（零依赖解析）。 */
function hexRgb(h: string): RGB {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const clamp255 = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
const six = (t: number): number[] => [t, t, t, t, t, t];

/** 确定性 2D 整数 hash → [0,1)（斑块/裂纹用，同一像素结果稳定）。 */
function hash2(x: number, y: number, salt: number): number {
  let h = Math.imul(x + 7, 374761393) ^ Math.imul(y + 31, 668265263) ^ Math.imul(salt + 127, 2246822519);
  h = Math.imul(h ^ (h >>> 15), 2654435761);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** 着色：基色 × m + 噪声 n，逐通道 clamp255。 */
const shade = (c: RGB, m: number, n: number): RGB =>
  [clamp255(c[0] * m + n), clamp255(c[1] * m + n), clamp255(c[2] * m + n)];

/* —— 石族 paint —— */

/** 粗糙石面：基色 ±7 噪声 + 3×3 斑块（hash<0.3 暗 0.85，花岗岩多孔斑驳感）。 */
const paintRough = (rgb: RGB, salt: number): StoneTileJob['paint'] =>
  (x, y, R) => {
    const n = (R() - 0.5) * 14;
    const m = hash2(Math.floor(x / 3), Math.floor(y / 3), salt) < 0.3 ? 0.85 : 1;
    return shade(rgb, m, n);
  };

/** 磨制面：边缘 1px 亮框 1.05 + 内部微斑（hash<0.15 暗 0.94）+ ±5 噪声。 */
const paintPolished = (rgb: RGB, salt: number): StoneTileJob['paint'] =>
  (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const m = x === 0 || x === 15 || y === 0 || y === 15 ? 1.05 : hash2(x, y, salt) < 0.15 ? 0.94 : 1;
    return shade(rgb, m, n);
  };

/** 凝灰岩：大颗粒斑（(x*7+y*13)%9<3 暗 0.88）+ ±6 噪声。 */
const paintTuff = (rgb: RGB): StoneTileJob['paint'] =>
  (x, y, R) => shade(rgb, ((x * 7 + y * 13) % 9) < 3 ? 0.88 : 1, (R() - 0.5) * 12);

/** 深板岩：深色横条纹（y%4<1 暗 0.85）+ ±5 噪声。 */
const paintDeepslate = (rgb: RGB): StoneTileJob['paint'] =>
  (_x, y, R) => shade(rgb, y % 4 < 1 ? 0.85 : 1, (R() - 0.5) * 10);

/** 滴水石块：2×2 团块（hash<0.25 暗 0.9）+ ±8 噪声。 */
const paintDripstone = (rgb: RGB, salt: number): StoneTileJob['paint'] =>
  (x, y, R) => shade(rgb, hash2(x >> 1, y >> 1, salt) < 0.25 ? 0.9 : 1, (R() - 0.5) * 16);

/* —— 砂岩 paint —— */

/** 切制砂岩（红砂岩本体同款层理）：水平分层（y%8<1 暗 0.85）+ ±5 噪声。 */
const paintSandCut = (rgb: RGB): StoneTileJob['paint'] =>
  (_x, y, R) => shade(rgb, y % 8 < 1 ? 0.85 : 1, (R() - 0.5) * 10);

/** 平滑砂岩：仅 ±5 噪声。 */
const paintSandSmooth = (rgb: RGB): StoneTileJob['paint'] =>
  (_x, _y, R) => shade(rgb, 1, (R() - 0.5) * 10);

/** 錾制砂岩：中心菱形纹（|x-8|+|y-8|<4 亮 1.1）+ ±5 噪声。 */
const paintSandChiseled = (rgb: RGB): StoneTileJob['paint'] =>
  (x, y, R) => shade(rgb, Math.abs(x - 8) + Math.abs(y - 8) < 4 ? 1.1 : 1, (R() - 0.5) * 10);

/* —— 石砖 paint —— */

/** 砖缝：每 4 行一条横缝 + 交错竖缝（x%8 === (y>>2)%2*4）。 */
const brickMortar = (x: number, y: number): boolean => y % 4 === 0 || x % 8 === ((y >> 2) % 2) * 4;

/** 苔石砖：砖缝 0.8 + 苔绿斑（hash<0.22 处向 #4E6B3A 靠 70%）+ ±6 噪声。 */
const MOSS_RGB: RGB = [78, 107, 58]; // #4E6B3A
const paintMossyBricks = (rgb: RGB, salt: number): StoneTileJob['paint'] =>
  (x, y, R) => {
    const n = (R() - 0.5) * 12;
    if (brickMortar(x, y)) return shade(rgb, 0.8, n);
    const out = shade(rgb, 1, n);
    return hash2(x, y, salt) < 0.22
      ? [Math.round(out[0] * 0.3 + MOSS_RGB[0] * 0.7),
         Math.round(out[1] * 0.3 + MOSS_RGB[1] * 0.7),
         Math.round(out[2] * 0.3 + MOSS_RGB[2] * 0.7)]
      : out;
  };

/** 裂纹石砖：砖缝 0.8 + 斜向裂纹（(x+y)%16===5 主裂 0.72；相邻 hash 续裂 0.8）+ ±6 噪声。 */
const paintCrackedBricks = (rgb: RGB, salt: number): StoneTileJob['paint'] =>
  (x, y, R) => {
    const n = (R() - 0.5) * 12;
    if (brickMortar(x, y)) return shade(rgb, 0.8, n);
    const d = (x + y) % 16;
    const m = d === 5 ? 0.72 : d === 6 && hash2(x, y, salt) < 0.4 ? 0.8 : 1;
    return shade(rgb, m, n);
  };

/** 錾制石砖：砖缝 0.8 + 中心菱形徽标（|x-8|+|y-8|<4 亮 1.08）+ ±5 噪声。 */
const paintChiseledBricks = (rgb: RGB): StoneTileJob['paint'] =>
  (x, y, R) => {
    const n = (R() - 0.5) * 10;
    const m = brickMortar(x, y) ? 0.8 : Math.abs(x - 8) + Math.abs(y - 8) < 4 ? 1.08 : 1;
    return shade(rgb, m, n);
  };

/** 深板岩瓦：同款砖缝（基色更暗）+ 逐砖 hash 微色调（0.94-1.06）+ ±4 噪声。 */
const paintDeepslateTiles = (rgb: RGB, salt: number): StoneTileJob['paint'] =>
  (x, y, R) => {
    const n = (R() - 0.5) * 8;
    if (brickMortar(x, y)) return shade(rgb, 0.8, n);
    return shade(rgb, 0.94 + hash2(Math.floor(x / 8), Math.floor(y / 4), salt) * 0.12, n);
  };

/* —— 冰雪 paint —— */

/** 浮冰：冰蓝横纹（y%4<2 亮 1.05 / 其余 0.95）+ ±6 噪声。 */
const paintPackedIce = (rgb: RGB): StoneTileJob['paint'] =>
  (_x, y, R) => shade(rgb, y % 4 < 2 ? 1.05 : 0.95, (R() - 0.5) * 12);

/** 蓝冰：更深蓝基色 + 对角纹（(x+y)%6<2 亮 1.08 / 其余 0.94）+ ±5 噪声。 */
const paintBlueIce = (rgb: RGB): StoneTileJob['paint'] =>
  (x, y, R) => shade(rgb, (x + y) % 6 < 2 ? 1.08 : 0.94, (R() - 0.5) * 10);

/** 雪块：近白基色 + ±3 微噪声。 */
const paintSnow = (rgb: RGB): StoneTileJob['paint'] =>
  (_x, _y, R) => shade(rgb, 1, (R() - 0.5) * 6);

/* —— 条目表：22 条，顺序即 id/tile 顺序（基色为官方 wiki 近似值）—— */
const ENTRIES: ReadonlyArray<{ cn: string; en: string; hard: number; paint: StoneTileJob['paint'] }> = [
  // —— 石 9：ext 765-773 / tile 253-261 ——
  { cn: '花岗岩',       en: 'Granite',             hard: 1.5, paint: paintRough(hexRgb('#9A6B4F'), 1) },
  { cn: '闪长岩',       en: 'Diorite',             hard: 1.5, paint: paintRough(hexRgb('#B8B8BC'), 2) },
  { cn: '安山岩',       en: 'Andesite',            hard: 1.5, paint: paintRough(hexRgb('#8C8C8C'), 3) },
  { cn: '磨制花岗岩',   en: 'Polished Granite',    hard: 1.5, paint: paintPolished(hexRgb('#A5745A'), 4) },
  { cn: '磨制闪长岩',   en: 'Polished Diorite',    hard: 1.5, paint: paintPolished(hexRgb('#C4C4C8'), 5) },
  { cn: '磨制安山岩',   en: 'Polished Andesite',   hard: 1.5, paint: paintPolished(hexRgb('#9A9A9E'), 6) },
  { cn: '凝灰岩',       en: 'Tuff',                hard: 1.5, paint: paintTuff(hexRgb('#6E6B63')) },
  { cn: '深板岩',       en: 'Deepslate',           hard: 3,   paint: paintDeepslate(hexRgb('#4C4C50')) },
  { cn: '滴水石块',     en: 'Dripstone Block',     hard: 1.5, paint: paintDripstone(hexRgb('#86675B'), 7) },
  // —— 砂岩 6：ext 774-779 / tile 262-267 ——
  { cn: '切制砂岩',     en: 'Cut Sandstone',       hard: 0.8, paint: paintSandCut(hexRgb('#DBCB9C')) },
  { cn: '平滑砂岩',     en: 'Smooth Sandstone',    hard: 0.8, paint: paintSandSmooth(hexRgb('#E2D5AE')) },
  { cn: '錾制砂岩',     en: 'Chiseled Sandstone',  hard: 0.8, paint: paintSandChiseled(hexRgb('#D9C795')) },
  { cn: '红砂岩',       en: 'Red Sandstone',       hard: 0.8, paint: paintSandCut(hexRgb('#BF6E30')) },
  { cn: '切制红砂岩',   en: 'Cut Red Sandstone',   hard: 0.8, paint: paintSandCut(hexRgb('#C67834')) },
  { cn: '平滑红砂岩',   en: 'Smooth Red Sandstone', hard: 0.8, paint: paintSandSmooth(hexRgb('#CF8238')) },
  // —— 石砖 4：ext 780-783 / tile 268-271 ——
  { cn: '苔石砖',       en: 'Mossy Stone Bricks',  hard: 1.5, paint: paintMossyBricks(hexRgb('#6A7260'), 8) },
  { cn: '裂纹石砖',     en: 'Cracked Stone Bricks', hard: 1.5, paint: paintCrackedBricks(hexRgb('#7A7A7A'), 9) },
  { cn: '錾制石砖',     en: 'Chiseled Stone Bricks', hard: 1.5, paint: paintChiseledBricks(hexRgb('#7C7C7E')) },
  { cn: '深板岩瓦',     en: 'Deepslate Tiles',     hard: 3,   paint: paintDeepslateTiles(hexRgb('#3B3B40'), 10) },
  // —— 冰雪 3：ext 784-786 / tile 272-274 ——
  { cn: '浮冰',         en: 'Packed Ice',          hard: 0.5, paint: paintPackedIce(hexRgb('#9DBFF5')) },
  { cn: '蓝冰',         en: 'Blue Ice',            hard: 0.5, paint: paintBlueIce(hexRgb('#74A8F0')) },
  { cn: '雪块',         en: 'Snow Block',          hard: 0.2, paint: paintSnow(hexRgb('#F0FAFA')) },
];

/* —— 方块：22 条，全实心、drop 自身 —— */
export const STONE_FAMILY_BLOCKS: StoneFamilyBlock[] = ENTRIES.map((e, i): StoneFamilyBlock => ({
  id: STONE_BASE + i,
  def: { name: e.cn, en: e.en, tiles: six(STONE_TILE_BASE + i), drop: STONE_BASE + i, hard: e.hard },
}));

/* —— tile 纹理作业：22 个，与方块 tiles 一一对应 —— */
export const STONE_TILE_JOBS: StoneTileJob[] = ENTRIES.map((e, i) => ({ tile: STONE_TILE_BASE + i, paint: e.paint }));

/* —— 碰撞：全 22 条实心 —— */
export const STONE_FAMILY_SOLID: number[] = ENTRIES.map((_, i) => STONE_BASE + i);

/* —— 配方：4 条（磨制 = 4 基石 2×2 官方 n=4；雪块 = 4 雪球官方 n=1；
 *    浮冰/蓝冰配方省略见文件头注明，创造库存取）—— */
export const STONE_FAMILY_RECIPES: StoneFamilyRecipe[] = [
  { pattern: ['GG', 'GG'], key: { G: 765 }, out: 768, n: 4 }, // 磨制花岗岩 = 4× 花岗岩
  { pattern: ['GG', 'GG'], key: { G: 766 }, out: 769, n: 4 }, // 磨制闪长岩 = 4× 闪长岩
  { pattern: ['GG', 'GG'], key: { G: 767 }, out: 770, n: 4 }, // 磨制安山岩 = 4× 安山岩
  { pattern: ['SS', 'SS'], key: { S: 525 }, out: 786, n: 1 }, // 雪块 = 4× 雪球（IT_SNOWBALL=525）
];
