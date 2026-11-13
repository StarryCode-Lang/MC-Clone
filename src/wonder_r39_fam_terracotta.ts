/* R39 陶瓦族（33 条目）：陶瓦 + 16 染色陶瓦 + 16 带釉陶瓦。
 * 零依赖纯数据模块（禁止 import——被 blocktables/atlas/blocks/crafting 经聚合模块 wonder_r39_families 消费）。
 * 方块 ext ID：陶瓦 700 / 染色 701-716 / 带釉 717-732；tile：188 / 189-204 / 205-220。
 * 配方：染色陶瓦 = 染料 + 陶瓦 1:1（pattern ['D','T']，染料 id 硬编码镜像 blocks.ts 常量，
 *       16 种染料常量全部存在）；陶瓦本体与带釉陶瓦无配方（创造库存取，省略）。
 * paint 返回 [r,g,b]（atlas 消费端自动加噪 + alpha）；
 * R() 为注入式 PRNG（禁 Math.random），paint 内至少调用 1 次防平色纹理。 */

export interface TerracottaFamilyBlock { id: number; def: { name: string; en: string; tiles: number[]; drop: number; hard: number } }
export interface TerracottaTileJob { tile: number; paint: (x: number, y: number, R: () => number) => [number, number, number] | [number, number, number, number] | string }
export interface TerracottaFamilyRecipe { pattern: string[]; key: Record<string, number>; out: number; n?: number }

export const TERRACOTTA_BASE = 700, GLAZED_BASE = 717;
export const TILE_BASE = 188, GLAZED_TILE_BASE = 205;

/* 陶瓦基色 #985E43（minecraft.wiki /w/Terracotta 未染色） */
const TERRA_RGB: [number, number, number] = [152, 94, 67];

/* 16 染色基色（minecraft.wiki /w/Wool & /w/Terracotta 染色基色，官方值直接使用）。
 * 顺序即 id/tile 顺序；dye = blocks.ts 染料物品 id 镜像（白 = 骨粉 IT_BONE_MEAL 559）。 */
const DYE16: Array<{ cn: string; en: string; rgb: [number, number, number]; dye: number }> = [
  { cn: '白色', en: 'White', rgb: [233, 236, 236], dye: 559 },      // IT_BONE_MEAL
  { cn: '橙色', en: 'Orange', rgb: [240, 118, 19], dye: 261 },      // IT_DYE_ORANGE
  { cn: '品红色', en: 'Magenta', rgb: [189, 68, 179], dye: 268 },   // IT_DYE_MAGENTA
  { cn: '淡蓝色', en: 'Light Blue', rgb: [58, 175, 217], dye: 266 },// IT_DYE_LIGHT_BLUE
  { cn: '黄色', en: 'Yellow', rgb: [248, 198, 39], dye: 262 },      // IT_DYE_YELLOW
  { cn: '黄绿色', en: 'Lime', rgb: [112, 185, 25], dye: 263 },      // IT_DYE_LIME
  { cn: '粉红色', en: 'Pink', rgb: [237, 141, 172], dye: 269 },     // IT_DYE_PINK
  { cn: '灰色', en: 'Gray', rgb: [62, 68, 71], dye: 272 },          // IT_DYE_GRAY
  { cn: '淡灰色', en: 'Light Gray', rgb: [142, 142, 134], dye: 273 },// IT_DYE_LIGHT_GRAY
  { cn: '青色', en: 'Cyan', rgb: [21, 140, 145], dye: 265 },        // IT_DYE_CYAN
  { cn: '紫色', en: 'Purple', rgb: [121, 42, 172], dye: 267 },      // IT_DYE_PURPLE
  { cn: '蓝色', en: 'Blue', rgb: [53, 57, 157], dye: 274 },         // IT_DYE_BLUE
  { cn: '棕色', en: 'Brown', rgb: [114, 71, 40], dye: 270 },        // IT_DYE_BROWN
  { cn: '绿色', en: 'Green', rgb: [84, 109, 27], dye: 264 },        // IT_DYE_GREEN
  { cn: '红色', en: 'Red', rgb: [161, 39, 34], dye: 260 },          // IT_DYE_RED
  { cn: '黑色', en: 'Black', rgb: [20, 21, 25], dye: 271 },         // IT_DYE_BLACK
];

const clamp255 = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
const six = (t: number): number[] => [t, t, t, t, t, t];

/* 染色陶瓦色 = 染料 ×0.45 与陶瓦基色 ×0.55 调和（任务指定近似） */
const mixDye = (d: [number, number, number]): [number, number, number] => [
  Math.round(d[0] * 0.45 + TERRA_RGB[0] * 0.55),
  Math.round(d[1] * 0.45 + TERRA_RGB[1] * 0.55),
  Math.round(d[2] * 0.45 + TERRA_RGB[2] * 0.55),
];

/* 带釉陶瓦色 = 染料色提亮（染料保留 ×0.85、向白提亮 0.15），全色系花点可见 */
const glazeDye = (d: [number, number, number]): [number, number, number] => [
  clamp255(d[0] * 0.85 + 255 * 0.15),
  clamp255(d[1] * 0.85 + 255 * 0.15),
  clamp255(d[2] * 0.85 + 255 * 0.15),
];

/* 陶瓦面：基色 ±8 噪声 + 水平条带（y%5<2 略暗 0.92） */
const paintTerracotta = (x: number, y: number, R: () => number): [number, number, number] => {
  const n = Math.floor(R() * 17) - 8;
  const d = y % 5 < 2 ? 0.92 : 1;
  return [clamp255(TERRA_RGB[0] * d + n), clamp255(TERRA_RGB[1] * d + n), clamp255(TERRA_RGB[2] * d + n)];
};

/* 染色陶瓦面：mixDye 色 ±6 噪声 + 同款水平条带 */
const paintStained = (mix: [number, number, number]) =>
  (x: number, y: number, R: () => number): [number, number, number] => {
    const n = Math.floor(R() * 13) - 6;
    const d = y % 5 < 2 ? 0.92 : 1;
    return [clamp255(mix[0] * d + n), clamp255(mix[1] * d + n), clamp255(mix[2] * d + n)];
  };

/* 带釉陶瓦面：提亮色 + 对角花纹（16 色花纹一致——简化）：
 * (x+y)%8<3 暗条 0.75；(x*3+y*5)%11<2 亮点 1.1；其余基色 ±4 噪声 */
const paintGlazed = (g: [number, number, number]) =>
  (x: number, y: number, R: () => number): [number, number, number] => {
    const n = (R() - 0.5) * 8;
    const m = (x + y) % 8 < 3 ? 0.75 : (x * 3 + y * 5) % 11 < 2 ? 1.1 : 1;
    return [clamp255(g[0] * m + n), clamp255(g[1] * m + n), clamp255(g[2] * m + n)];
  };

/* —— 方块：33 条（陶瓦 + 16 染色 + 16 带釉），全实心、drop 自身、hard 1.25 —— */
export const TERRACOTTA_FAMILY_BLOCKS: TerracottaFamilyBlock[] = [
  { id: 700, def: { name: '陶瓦', en: 'Terracotta', tiles: six(TILE_BASE), drop: 700, hard: 1.25 } },
  ...DYE16.map((c, i): TerracottaFamilyBlock => ({
    id: 701 + i,
    def: { name: `${c.cn}陶瓦`, en: `${c.en} Terracotta`, tiles: six(189 + i), drop: 701 + i, hard: 1.25 },
  })),
  ...DYE16.map((c, i): TerracottaFamilyBlock => ({
    id: 717 + i,
    def: { name: `${c.cn}带釉陶瓦`, en: `${c.en} Glazed Terracotta`, tiles: six(205 + i), drop: 717 + i, hard: 1.25 },
  })),
];

/* —— tile 纹理作业：33 个，与方块 tiles 一一对应 —— */
export const TERRACOTTA_TILE_JOBS: TerracottaTileJob[] = [
  { tile: TILE_BASE, paint: paintTerracotta },
  ...DYE16.map((c, i) => ({ tile: 189 + i, paint: paintStained(mixDye(c.rgb)) })),
  ...DYE16.map((c, i) => ({ tile: 205 + i, paint: paintGlazed(glazeDye(c.rgb)) })),
];

/* —— 碰撞：全 33 条实心 —— */
export const TERRACOTTA_FAMILY_SOLID: number[] = Array.from({ length: 33 }, (_, i) => 700 + i);

/* —— 配方：染色陶瓦 = 染料 + 陶瓦 1:1（16 种染料常量全部存在 → 16 条全覆盖）。
 * 陶瓦本体（烧制粘土）与带釉陶瓦无配方，省略（创造库存取）。 —— */
export const TERRACOTTA_FAMILY_RECIPES: TerracottaFamilyRecipe[] = DYE16.map((c, i) => ({
  pattern: ['D', 'T'],
  key: { D: c.dye, T: 700 },
  out: 701 + i,
  n: 1,
}));
