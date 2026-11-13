/* R39-B 族数据模块：染色玻璃 16 色 + 地毯 16 色（共 32 条目）。
 *
 * 零依赖纯数据模块：禁止 import（本文件被主线程聚合进 wonder_r39_families.ts 消费，
 * 羊毛方块 id 以 blocktables.ts 实测值字面量写死，见 WOOL_IDS 注释对照表）。
 *
 * id/tile 分配（white → black 同序）：
 *   染色玻璃 ext 733-748 / tile 221-236（GLASS=11 无染色前置，配方省略，创造库可得）
 *   地毯     ext 749-764 / tile 237-252（官方 2 羊毛 → 3 地毯，16 条 shaped 配方）
 *
 * 色值为官方 wiki Dyed items 色表：
 *   white #E9ECEC, orange #F07613, magenta #BD44B3, light_blue #3AAFD9, yellow #F8C627,
 *   lime #70B919, pink #ED8DAC, gray #3E4447, light_gray #8E8E86, cyan #158C91,
 *   purple #792AAC, blue #35399D, brown #724728, green #546D1B, red #A12722, black #141519
 */

export const GLASS_BASE = 733;
export const CARPET_BASE = 749;
export const GLASS_TILE_BASE = 221;
export const CARPET_TILE_BASE = 237;

/** 与 wonder_r39_families.ts 的 FamilyBlock/FamilyTileJob/FamilyRecipe 结构兼容（零 import，结构化类型）。 */
export interface GlassCarpetBlock { id: number; def: { name: string; en: string; tiles: number[]; drop: number; hard: number } }
export interface GlassCarpetTileJob { tile: number; paint: (x: number, y: number, R: () => number) => [number, number, number] | [number, number, number, number] | string }
export interface GlassCarpetRecipe { pattern: string[]; key: Record<string, number>; out: number; n?: number }

/** 16 色（固定顺序 white → black）：[中文名, 英文名, 官方色值]。 */
const DYES: ReadonlyArray<readonly [cn: string, en: string, hex: string]> = [
  ['白色', 'White', '#E9ECEC'],
  ['橙色', 'Orange', '#F07613'],
  ['品红色', 'Magenta', '#BD44B3'],
  ['淡蓝色', 'Light Blue', '#3AAFD9'],
  ['黄色', 'Yellow', '#F8C627'],
  ['黄绿色', 'Lime', '#70B919'],
  ['粉红色', 'Pink', '#ED8DAC'],
  ['灰色', 'Gray', '#3E4447'],
  ['淡灰色', 'Light Gray', '#8E8E86'],
  ['青色', 'Cyan', '#158C91'],
  ['紫色', 'Purple', '#792AAC'],
  ['蓝色', 'Blue', '#35399D'],
  ['棕色', 'Brown', '#724728'],
  ['绿色', 'Green', '#546D1B'],
  ['红色', 'Red', '#A12722'],
  ['黑色', 'Black', '#141519'],
];

/** 16 色羊毛方块 id 字面量（与 DYES 同序；blocktables.ts 实测值）：
 *  white=37 red=38 blue=39 orange=208 yellow=209 lime=210 green=211 cyan=212
 *  light_blue=213 purple=214 magenta=215 pink=216 brown=217 black=218 gray=219 light_gray=220 */
const WOOL_IDS: readonly number[] = [37, 208, 215, 213, 209, 210, 216, 219, 220, 212, 214, 39, 217, 211, 38, 218];

/** '#RRGGBB' → [r,g,b]（零依赖解析）。 */
function hexRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** 染色玻璃 paint：色底 + 2×2 网格高光分区 + 对角高光条 + 颗粒噪声（R 至少 1 次调用）。 */
function glassPaint(hex: string): GlassCarpetTileJob['paint'] {
  const [r, g, b] = hexRgb(hex);
  return (x, y, R) => {
    const n = (R() - 0.5) * 10;
    let m = 1;
    m *= (x < 8) === (y < 8) ? 1.08 : 0.92;        // 2×2 网格高光分区（玻璃面板拼缝感）
    if (((x - y) % 16 + 16) % 16 < 2) m *= 1.15;   // 对角高光条（玻璃反光）
    return [r * m + n, g * m + n, b * m + n];
  };
}

/** 地毯 paint：色底 + 纤维竖纹 + 边缘行压暗 + 颗粒噪声（R 至少 1 次调用）。 */
function carpetPaint(hex: string): GlassCarpetTileJob['paint'] {
  const [r, g, b] = hexRgb(hex);
  return (x, y, R) => {
    const n = (R() - 0.5) * 14;
    let m = 1;
    if (x % 4 < 1) m *= 0.85;            // 纤维竖纹（织物纹理）
    if (y === 0 || y === 15) m *= 0.8;   // 上下边缘行压暗（地毯厚度感）
    return [r * m + n, g * m + n, b * m + n];
  };
}

export const GLASS_CARPET_FAMILY_BLOCKS: GlassCarpetBlock[] = [];
/** 全 32 条实心（边界注明：地毯官方为 1/16 高薄片，此处整格碰撞近似；染色玻璃官方透明，此处按整格实心近似）。 */
export const GLASS_CARPET_FAMILY_SOLID: number[] = [];
export const GLASS_CARPET_TILE_JOBS: GlassCarpetTileJob[] = [];
export const GLASS_CARPET_FAMILY_RECIPES: GlassCarpetRecipe[] = [];

for (let i = 0; i < 16; i++) {
  const [cn, en, hex] = DYES[i];
  // —— 染色玻璃（drop 自身，hard 0.3）——
  const gid = GLASS_BASE + i;
  const gtile = GLASS_TILE_BASE + i;
  GLASS_CARPET_FAMILY_BLOCKS.push({
    id: gid,
    def: {
      name: `${cn}染色玻璃`,
      en: `${en} Stained Glass`,
      tiles: [gtile, gtile, gtile, gtile, gtile, gtile],
      drop: gid,
      hard: 0.3,
    },
  });
  GLASS_CARPET_TILE_JOBS.push({ tile: gtile, paint: glassPaint(hex) });
  // —— 地毯（drop 自身，hard 0.1）——
  const cid = CARPET_BASE + i;
  const ctile = CARPET_TILE_BASE + i;
  GLASS_CARPET_FAMILY_BLOCKS.push({
    id: cid,
    def: {
      name: `${cn}地毯`,
      en: `${en} Carpet`,
      tiles: [ctile, ctile, ctile, ctile, ctile, ctile],
      drop: cid,
      hard: 0.1,
    },
  });
  GLASS_CARPET_TILE_JOBS.push({ tile: ctile, paint: carpetPaint(hex) });
  GLASS_CARPET_FAMILY_SOLID.push(gid, cid);
  // —— 配方：2 同色羊毛 → 3 地毯（官方 shaped；染色玻璃无染色前置省略，创造库可得）——
  GLASS_CARPET_FAMILY_RECIPES.push({ pattern: ['WW'], key: { W: WOOL_IDS[i] }, out: cid, n: 3 });
}
