/* R39-D 世界族（35 条目）：海洋 8 + 下界 8 + 末地 3 + 木种 12 + 泥苔 4。
 *
 * 零依赖纯数据模块：禁止 import（主线程聚合时 spread 进 wonder_r39_families.ts 消费，
 * 见该文件批 1 的 terracotta / glass_carpet 同构写法）。
 *
 * id/tile 分配（严格连续）：
 *   海洋 8：sea_lantern 787 / prismarine 788 / dry_kelp_block 789 / coral 790-794；tile 276-283
 *   下界 8：netherrack 795 / soul_sand 796 / soul_soil 797 / blackstone 798 / polished_blackstone 799 /
 *           basalt 800 / nether_bricks 801 / red_nether_bricks 802；tile 284-291
 *   末地 3：end_stone 803 / purpur_block 804 / purpur_pillar 805；tile 292-294
 *   木种 12：云杉/白桦/丛林/金合欢 各 原木+木板+树叶（806-817）；tile 295-306
 *   泥苔 4：mud_block 818 / moss_block 819 / moss_carpet 820 / packed_mud 821；tile 307-310
 *
 * 边界注明：
 *   - 树叶 paint 返回 [r,g,b,200] 半透明近似（atlas paintTile 对 4 通道原样透传）；渲染端 ext
 *     方块 alpha 支持与否未知，若按不透明渲染也是可接受近似。
 *   - 苔藓地毯官方为薄片，此处整格碰撞近似（与批 1 地毯同边界），全 35 条实心。
 *   - 原木 6 面同 tile（端面年轮省略，统一皮纹理）。
 *   - 木板/树叶基色任务色表未给，取官方近似（spruce #7A5B3E / birch #C6B787 /
 *     jungle #A2824E / acacia #AD5D32；树叶见 WOODS）。
 *   - 配方仅木板 3 条（1 原木 → 4 木板，shaped 1×1 合法；金合欢按任务规定省略，创造库存取），
 *     其余（海晶灯玻璃环绕海晶石等材料不足）省略。
 * paint 返回 [r,g,b]（树叶 [r,g,b,200]）；R() 为注入式 PRNG（禁 Math.random），每个 paint 至少调用 1 次。
 */

export const WORLD_BASE = 787;
export const WORLD_TILE_BASE = 276;
export const OCEAN_BASE = 787, NETHER_BASE = 795, END_BASE = 803, WOOD_BASE = 806, MUD_MOSS_BASE = 818;

/** 与 wonder_r39_families.ts 的 FamilyBlock/FamilyTileJob/FamilyRecipe 结构兼容（零 import，结构化类型）。 */
export interface WorldFamilyBlock { id: number; def: { name: string; en: string; tiles: number[]; drop: number; hard: number } }
export interface WorldTileJob { tile: number; paint: (x: number, y: number, R: () => number) => [number, number, number] | [number, number, number, number] | string }
export interface WorldFamilyRecipe { pattern: string[]; key: Record<string, number>; out: number; n?: number }

/** '#RRGGBB' → [r,g,b]（零依赖解析）。 */
function hexRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const clamp255 = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
const six = (t: number): number[] => [t, t, t, t, t, t];
/** 注入式噪声：(R()-0.5)*amp ∈ [-amp/2, amp/2)。 */
const noise = (R: () => number, amp: number): number => (R() - 0.5) * amp;
/** 基色 ×m + n 后 clamp。 */
const shade = (c: [number, number, number], m: number, n: number): [number, number, number] =>
  [clamp255(c[0] * m + n), clamp255(c[1] * m + n), clamp255(c[2] * m + n)];

/* —— 官方基色（近似，任务色表；海晶灯中心亮块 #D8F0E0、灵魂沙暗斑 #2E241E）—— */
const SEA_LANTERN = hexRgb('#A8C8B8'), SEA_LANTERN_CORE = hexRgb('#D8F0E0'), PRISMARINE = hexRgb('#66896B');
const DRY_KELP = hexRgb('#3E5C2E');
const CORALS = ['#E8E8E8', '#EF9EA5', '#C1353F', '#3B5BC7', '#8946B8'].map(hexRgb); // white/pink/red/blue/purple
const NETHERRACK = hexRgb('#7A3B3B'), SOUL_SAND = hexRgb('#514038'), SOUL_SPOT = hexRgb('#2E241E');
const SOUL_SOIL = hexRgb('#463830'), BLACKSTONE = hexRgb('#2C2529'), POLISHED_BLACKSTONE = hexRgb('#352E33');
const BASALT = hexRgb('#4A4A50'), NETHER_BRICKS = hexRgb('#2C161A'), RED_NETHER_BRICKS = hexRgb('#46141B');
const END_STONE = hexRgb('#DBDE9F'), PURPUR = hexRgb('#A976A5');
const MUD = hexRgb('#3C3A3C'), MOSS = hexRgb('#5A7A31'), PACKED_MUD = hexRgb('#8A6B52');

type Paint = WorldTileJob['paint'];

/* —— 海晶灯：边框海晶暗 + 中心亮菱形（|dx|+|dy| ≤ 4.5）—— */
const paintSeaLantern: Paint = (x, y, R) => {
  const n = noise(R, 8);
  if (x === 0 || y === 0 || x === 15 || y === 15) return shade(PRISMARINE, 0.8, n);
  if (Math.abs(x - 7.5) + Math.abs(y - 7.5) <= 4.5) return shade(SEA_LANTERN_CORE, 1, n);
  return shade(SEA_LANTERN, 1, n);
};

/* —— 海晶石：单元格块 + 暗缝斑（风化石感）—— */
const paintPrismarine: Paint = (x, y, R) => {
  const n = noise(R, 10);
  let m = ((x >> 3) + (y >> 3)) % 2 === 0 ? 1 : 0.92;
  if ((x * 5 + y * 9) % 13 < 2) m *= 0.85;
  return shade(PRISMARINE, m, n);
};

/* —— 干海带块：横层暗绿（压捆层理）—— */
const paintDryKelp: Paint = (x, y, R) => {
  const n = noise(R, 8);
  return shade(DRY_KELP, y % 4 < 2 ? 0.85 : 1, n);
};

/* —— 珊瑚块：斑点纹理（%5 斑：暗息肉孔 + 亮斑）—— */
const paintCoral = (rgb: [number, number, number]): Paint => (x, y, R) => {
  const n = noise(R, 6);
  let m = 1;
  if (x % 5 === 2 && y % 5 === 3) m *= 0.8;
  if ((x + 3) % 5 === 0 && (y + 1) % 5 === 0) m *= 1.12;
  return shade(rgb, m, n);
};

/* —— 下界岩：暗红大颗粒（噪声 ±20）+ 粗斑 —— */
const paintNetherrack: Paint = (x, y, R) => {
  const n = noise(R, 40);
  return shade(NETHERRACK, ((x >> 2) + (y >> 2)) % 3 === 0 ? 0.9 : 1, n);
};

/* —— 灵魂沙：三脸暗斑（(x*3+y*7)%11<2 → #2E241E）—— */
const paintSoulSand: Paint = (x, y, R) => {
  const n = noise(R, 6);
  if ((x * 3 + y * 7) % 11 < 2) return shade(SOUL_SPOT, 1, n);
  return shade(SOUL_SAND, 1, n);
};

/* —— 灵魂土：平滑暗 + 稀疏暗斑 —— */
const paintSoulSoil: Paint = (x, y, R) => {
  const n = noise(R, 6);
  return shade(SOUL_SOIL, (x * 3 + y * 7) % 13 < 2 ? 0.78 : 1, n);
};

/* —— 黑石：平滑黑 + 8px 粗糙边缘 + 微亮斑 —— */
const paintBlackstone: Paint = (x, y, R) => {
  const n = noise(R, 6);
  let m = 1;
  if (x % 8 === 0 || y % 8 === 0) m *= 0.72;
  if ((x * 5 + y * 3) % 11 === 0) m *= 1.15;
  return shade(BLACKSTONE, m, n);
};

/* —— 磨制黑石：平滑 + 单像素接缝 —— */
const paintPolishedBlackstone: Paint = (x, y, R) => {
  const n = noise(R, 4);
  return shade(POLISHED_BLACKSTONE, x === 0 || y === 0 ? 0.85 : 1, n);
};

/* —— 玄武岩：竖柱纹（x%4<1 暗，x%4=2 微亮）—— */
const paintBasalt: Paint = (x, y, R) => {
  const n = noise(R, 5);
  const m = x % 4 < 1 ? 0.85 : x % 4 === 2 ? 1.06 : 1;
  return shade(BASALT, m, n);
};

/* —— 下界砖（含红色变体）：横缝 + 错位竖缝（ mortar 压暗）—— */
const paintBricks = (rgb: [number, number, number]): Paint => (x, y, R) => {
  const n = noise(R, 5);
  let m = 1;
  if (y % 4 === 0) m *= 0.7;
  else if ((x + ((y >> 2) % 2) * 4) % 8 === 0) m *= 0.7;
  return shade(rgb, m, n);
};

/* —— 末地石：淡黄斑点 —— */
const paintEndStone: Paint = (x, y, R) => {
  const n = noise(R, 6);
  let m = 1;
  if ((x * 5 + y * 3) % 7 < 2) m *= 0.93;
  if ((x * 7 + y * 5) % 17 === 0) m *= 1.08;
  return shade(END_STONE, m, n);
};

/* —— 紫珀块：%6 网格块状 —— */
const paintPurpurBlock: Paint = (x, y, R) => {
  const n = noise(R, 5);
  return shade(PURPUR, x % 6 === 0 || y % 6 === 0 ? 0.85 : 1, n);
};

/* —— 紫珀柱：竖线条 + 上下端面压暗 —— */
const paintPurpurPillar: Paint = (x, y, R) => {
  const n = noise(R, 4);
  let m = x % 4 < 1 ? 0.9 : x % 4 === 2 ? 1.05 : 1;
  if (y === 0 || y === 15) m *= 0.92;
  return shade(PURPUR, m, n);
};

/* —— 原木：竖木纹（x%5<1 皮色暗 0.8）；白桦皮白斑带深色横裂 —— */
const paintLog = (rgb: [number, number, number], birchDashes: boolean): Paint => (x, y, R) => {
  const n = noise(R, 6);
  let m = x % 5 < 1 ? 0.8 : 1;
  if (birchDashes && (x * 3 + y * 7) % 17 < 2) m *= 0.5;
  return shade(rgb, m, n);
};

/* —— 木板：横板（y%4 缝压暗 0.75）+ 错位竖板缝 —— */
const paintPlanks = (rgb: [number, number, number]): Paint => (x, y, R) => {
  const n = noise(R, 5);
  let m = 1;
  if (y % 4 === 0) m *= 0.75;
  else if ((x + (y >> 2) * 5) % 8 === 0) m *= 0.88;
  return shade(rgb, m, n);
};

/* —— 树叶：噪点 + 暗孔洞；alpha 200 半透明近似（渲染端 ext alpha 支持未知，不透明亦可接受）—— */
const paintLeaves = (rgb: [number, number, number]): Paint => (x, y, R) => {
  const n = noise(R, 14);
  const m = (x * 3 + y * 5) % 9 < 2 ? 0.55 : 1;
  return [clamp255(rgb[0] * m + n), clamp255(rgb[1] * m + n), clamp255(rgb[2] * m + n), 200];
};

/* —— 泥块：平滑暗 —— */
const paintMud: Paint = (x, y, R) => {
  const n = noise(R, 5);
  return shade(MUD, y % 8 === 0 ? 0.92 : 1, n);
};

/* —— 苔藓块：颗粒斑（暗斑 + 亮点）—— */
const paintMoss: Paint = (x, y, R) => {
  const n = noise(R, 10);
  let m = 1;
  if ((x * 7 + y * 5) % 11 < 3) m *= 0.82;
  if ((x * 3 + y * 11) % 13 === 0) m *= 1.15;
  return shade(MOSS, m, n);
};

/* —— 苔藓地毯：苔藓色 + 顶行提亮/底行压暗（薄片整格碰撞近似）—— */
const paintMossCarpet: Paint = (x, y, R) => {
  const n = noise(R, 10);
  let m = 1;
  if ((x * 7 + y * 5) % 11 < 3) m *= 0.82;
  if (y === 0) m *= 1.1;
  if (y === 15) m *= 0.85;
  return shade(MOSS, m, n);
};

/* —— 泥坯块：颗粒斑 —— */
const paintPackedMud: Paint = (x, y, R) => {
  const n = noise(R, 7);
  return shade(PACKED_MUD, (x * 5 + y * 7) % 11 < 2 ? 0.85 : 1, n);
};

/* —— 木种 4 组基色（bark 官方任务色；plank/leaf 官方近似，见文件头边界）—— */
const WOODS: ReadonlyArray<{ cn: string; en: string; bark: [number, number, number]; plank: [number, number, number]; leaf: [number, number, number] }> = [
  { cn: '云杉', en: 'Spruce', bark: hexRgb('#3B2A17'), plank: hexRgb('#7A5B3E'), leaf: hexRgb('#4E7A3A') },
  { cn: '白桦', en: 'Birch', bark: hexRgb('#D7CFC3'), plank: hexRgb('#C6B787'), leaf: hexRgb('#79B04C') },
  { cn: '丛林', en: 'Jungle', bark: hexRgb('#55441E'), plank: hexRgb('#A2824E'), leaf: hexRgb('#3E8F27') },
  { cn: '金合欢', en: 'Acacia', bark: hexRgb('#676157'), plank: hexRgb('#AD5D32'), leaf: hexRgb('#6EA23E') },
];

/* —— 35 条规格表（顺序即 id/tile 顺序：海洋 → 下界 → 末地 → 木种 → 泥苔）——
 * hard：官方近似（海晶灯 0.3、海晶石/珊瑚 1.5/0.5、下界岩 0.4、灵魂沙/土 0.5、黑石 1.5、
 * 磨制黑石 2、玄武岩 1.25、下界砖 2、末地石 3、紫珀 1.5、原木/木板 2、树叶 0.2、泥 0.5、
 * 苔藓 0.1、泥坯 1.5）。 */
const SPEC: ReadonlyArray<{ cn: string; en: string; hard: number; paint: Paint }> = [
  // —— 海洋 8（787-794 / tile 276-283）——
  { cn: '海晶灯', en: 'Sea Lantern', hard: 0.3, paint: paintSeaLantern },
  { cn: '海晶石', en: 'Prismarine', hard: 1.5, paint: paintPrismarine },
  { cn: '干海带块', en: 'Dried Kelp Block', hard: 0.5, paint: paintDryKelp },
  { cn: '白色珊瑚块', en: 'White Coral Block', hard: 0.5, paint: paintCoral(CORALS[0]!) },
  { cn: '粉红色珊瑚块', en: 'Pink Coral Block', hard: 0.5, paint: paintCoral(CORALS[1]!) },
  { cn: '红色珊瑚块', en: 'Red Coral Block', hard: 0.5, paint: paintCoral(CORALS[2]!) },
  { cn: '蓝色珊瑚块', en: 'Blue Coral Block', hard: 0.5, paint: paintCoral(CORALS[3]!) },
  { cn: '紫色珊瑚块', en: 'Purple Coral Block', hard: 0.5, paint: paintCoral(CORALS[4]!) },
  // —— 下界 8（795-802 / tile 284-291）——
  { cn: '下界岩', en: 'Netherrack', hard: 0.4, paint: paintNetherrack },
  { cn: '灵魂沙', en: 'Soul Sand', hard: 0.5, paint: paintSoulSand },
  { cn: '灵魂土', en: 'Soul Soil', hard: 0.5, paint: paintSoulSoil },
  { cn: '黑石', en: 'Blackstone', hard: 1.5, paint: paintBlackstone },
  { cn: '磨制黑石', en: 'Polished Blackstone', hard: 2, paint: paintPolishedBlackstone },
  { cn: '玄武岩', en: 'Basalt', hard: 1.25, paint: paintBasalt },
  { cn: '下界砖', en: 'Nether Bricks', hard: 2, paint: paintBricks(NETHER_BRICKS) },
  { cn: '红色下界砖', en: 'Red Nether Bricks', hard: 2, paint: paintBricks(RED_NETHER_BRICKS) },
  // —— 末地 3（803-805 / tile 292-294）——
  { cn: '末地石', en: 'End Stone', hard: 3, paint: paintEndStone },
  { cn: '紫珀块', en: 'Purpur Block', hard: 1.5, paint: paintPurpurBlock },
  { cn: '紫珀柱', en: 'Purpur Pillar', hard: 1.5, paint: paintPurpurPillar },
  // —— 木种 12（806-817 / tile 295-306；每组 原木/木板/树叶）——
  ...WOODS.flatMap((w): Array<{ cn: string; en: string; hard: number; paint: Paint }> => [
    { cn: `${w.cn}原木`, en: `${w.en} Log`, hard: 2, paint: paintLog(w.bark, w.en === 'Birch') },
    { cn: `${w.cn}木板`, en: `${w.en} Planks`, hard: 2, paint: paintPlanks(w.plank) },
    { cn: `${w.cn}树叶`, en: `${w.en} Leaves`, hard: 0.2, paint: paintLeaves(w.leaf) },
  ]),
  // —— 泥苔 4（818-821 / tile 307-310）——
  { cn: '泥块', en: 'Mud Block', hard: 0.5, paint: paintMud },
  { cn: '苔藓块', en: 'Moss Block', hard: 0.1, paint: paintMoss },
  { cn: '苔藓地毯', en: 'Moss Carpet', hard: 0.1, paint: paintMossCarpet },
  { cn: '泥坯块', en: 'Packed Mud', hard: 1.5, paint: paintPackedMud },
];

/* —— 方块：35 条，drop 自身（def kind 友好），6 面同 tile —— */
export const WORLD_FAMILY_BLOCKS: WorldFamilyBlock[] = SPEC.map((s, i): WorldFamilyBlock => ({
  id: WORLD_BASE + i,
  def: { name: s.cn, en: s.en, tiles: six(WORLD_TILE_BASE + i), drop: WORLD_BASE + i, hard: s.hard },
}));

/* —— tile 纹理作业：35 个，与方块 tiles 一一对应 —— */
export const WORLD_TILE_JOBS: WorldTileJob[] = SPEC.map((s, i) => ({ tile: WORLD_TILE_BASE + i, paint: s.paint }));

/* —— 碰撞：全 35 条实心（苔藓地毯薄片按整格近似，边界见文件头）—— */
export const WORLD_FAMILY_SOLID: number[] = Array.from({ length: SPEC.length }, (_, i) => WORLD_BASE + i);

/* —— 配方：木板 = 1 原木 → 4 木板（shaped 1×1 合法：crafting.ts shaped() 对 pattern 补行、
 * patternFits 在 3×3 内平移匹配）。任务规定 3 条：云杉/白桦/丛林；金合欢省略（创造库存取）。 —— */
export const WORLD_FAMILY_RECIPES: WorldFamilyRecipe[] = [
  { pattern: ['L'], key: { L: 806 }, out: 807, n: 4 }, // 云杉原木 → 云杉木板×4
  { pattern: ['L'], key: { L: 809 }, out: 810, n: 4 }, // 白桦原木 → 白桦木板×4
  { pattern: ['L'], key: { L: 812 }, out: 813, n: 4 }, // 丛林原木 → 丛林木板×4
];
