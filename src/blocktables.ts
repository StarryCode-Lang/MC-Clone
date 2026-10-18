/* 方块注册表 —— 单一权威数据源（wasm 内核表 / 光照表 / 块 ID）
 * 设计约束：纯 TS、零依赖、零 DOM —— Node 24 类型剥离可直接 import（tools/table_drift_check.mjs）。
 *
 * 与 src/blocks.ts 的关系：blocks.ts 直接重导出这里的方块 ID，运行时名称、贴图、掉落和交互语义
 * 仍由 blocks.ts 维护；OPAQUE/EMISSION 的语义由 tools/table_drift_check.mjs 与本表逐项校验。
 */

/* ---- 块 ID（权威定义；blocks.ts 的 export const 与此一一对应） ---- */
export const AIR = 0, GRASS = 1, DIRT = 2, STONE = 3, LOG = 4, LEAVES = 5, WATER = 6, SAND = 7, BEDROCK = 8;
export const PLANKS = 9, COBBLE = 10, GLASS = 11, BRICKS = 12, GLOWSTONE = 13, GRAVEL = 14;
export const STONE_BRICKS = 15, SANDSTONE = 16, COAL_ORE = 17, IRON_ORE = 18, DIAMOND_ORE = 19;
export const TALL_GRASS = 20, DANDELION = 21, POPPY = 22, CANDLE = 23;
export const SNOW = 24, GRASS_SWAMP = 25, GRASS_JUNGLE = 26, ICE = 27, WHEAT = 28, CHEST = 29;
export const MOSS_COBBLE = 30, IRON_BLOCK = 31, GOLD_BLOCK = 32, DIAMOND_BLOCK = 33, QUARTZ = 34;
export const OBSIDIAN = 35, BOOKSHELF = 36, WOOL_WHITE = 37, WOOL_RED = 38, WOOL_BLUE = 39, PUMPKIN = 40;
export const TORCH = 41, TORCH_PX = 42, TORCH_NX = 43, TORCH_PZ = 44, TORCH_NZ = 45;
export const BED = 46; // 床（仅玩家放置；gen 表不含，镜像 blocks.ts 追加块）
export const FURNACE = 47; // 熔炉（仅玩家放置；镜像 blocks.ts 追加块）
export const LAVA = 48; // 熔岩（简化流体，15 级自发光；镜像 blocks.ts 追加块）
export const GOLD_ORE = 49, COPPER_ORE = 50, EMERALD_ORE = 51; // 新增矿石（镜像 blocks.ts 追加块）
export const COPPER_BLOCK = 52, EMERALD_BLOCK = 53; // 新增存储块（镜像 blocks.ts 追加块）
/* ---- 农业（C04：耕地湿度 0-7、小麦/胡萝卜/马铃薯各 8 个生长阶段；仅玩家放置，gen 表不含）----
 * 耕地：FARMLAND(54)=湿度 0（干）…FARMLAND_M7(61)=湿度 7（湿）；破坏一律掉泥土。
 * 小麦：WHEAT_S0(62)..WHEAT_S6(68) = 阶段 0..6；阶段 7（成熟）= 既有 WHEAT(28)。
 * 胡萝卜：CARROT_S0(69)..CARROT_S7(76) = 阶段 0..7（成熟在范围内，无历史遗留 ID）。
 * 马铃薯：POTATO_S0(77)..POTATO_S7(84) = 阶段 0..7。 */
export const FARMLAND = 54;
export const FARMLAND_M1 = 55, FARMLAND_M2 = 56, FARMLAND_M3 = 57, FARMLAND_M4 = 58;
export const FARMLAND_M5 = 59, FARMLAND_M6 = 60, FARMLAND_M7 = 61;
export const WHEAT_S0 = 62, WHEAT_S1 = 63, WHEAT_S2 = 64, WHEAT_S3 = 65;
export const WHEAT_S4 = 66, WHEAT_S5 = 67, WHEAT_S6 = 68;
export const CARROT_S0 = 69, CARROT_S1 = 70, CARROT_S2 = 71, CARROT_S3 = 72;
export const CARROT_S4 = 73, CARROT_S5 = 74, CARROT_S6 = 75, CARROT_S7 = 76;
export const POTATO_S0 = 77, POTATO_S1 = 78, POTATO_S2 = 79, POTATO_S3 = 80;
export const POTATO_S4 = 81, POTATO_S5 = 82, POTATO_S6 = 83, POTATO_S7 = 84;
/* ---- 熔炉朝向（C02：正面 = 炉口所在面；FURNACE(47) 正面为 +z，追加另外三个方向）---- */
export const FURNACE_PX = 85, FURNACE_NX = 86, FURNACE_NZ = 87; // 正面 +z 复用 FURNACE(47)
/** 熔炉（任意朝向；正面朝向由方块 ID 编码）。 */
export const isFurnace = (t: number): boolean => t === FURNACE || (t >= FURNACE_PX && t <= FURNACE_NZ);
/** 耕地（任意湿度状态）。 */
export const isFarmland = (t: number): boolean => t >= FARMLAND && t <= FARMLAND_M7;
/** 湿度 → 耕地 ID（0=干 … 7=湿）。 */
export const farmlandOf = (moisture: number): number => FARMLAND + moisture;
/** 耕地 ID → 湿度（0-7）。 */
export const moistureOf = (t: number): number => t - FARMLAND;

/* ---- 作物族（kind 用于区分掉落与贴图；stage 0-7，7 = 成熟）---- */
export const CROP_WHEAT = 0, CROP_CARROT = 1, CROP_POTATO = 2;
export const CROP_MAX_STAGE = 7;
/** 小麦作物（任意生长阶段；成熟阶段沿用既有 WHEAT(28)）。 */
export const isWheatCrop = (t: number): boolean => t === WHEAT || (t >= WHEAT_S0 && t <= WHEAT_S6);
/** 胡萝卜作物（任意生长阶段，成熟 = CARROT_S7）。 */
export const isCarrotCrop = (t: number): boolean => t >= CARROT_S0 && t <= CARROT_S7;
/** 马铃薯作物（任意生长阶段，成熟 = POTATO_S7）。 */
export const isPotatoCrop = (t: number): boolean => t >= POTATO_S0 && t <= POTATO_S7;
/** 任意作物（小麦/胡萝卜/马铃薯）。 */
export const isCrop = (t: number): boolean => isWheatCrop(t) || isCarrotCrop(t) || isPotatoCrop(t);
/** 作物 ID → 族（CROP_WHEAT/CARROT/POTATO；非作物返回 -1）。 */
export const cropKindOf = (t: number): number =>
  isWheatCrop(t) ? CROP_WHEAT : isCarrotCrop(t) ? CROP_CARROT : isPotatoCrop(t) ? CROP_POTATO : -1;
/** 作物 ID → 生长阶段（0-7）。 */
export const cropStageOf = (t: number): number => {
  if (t === WHEAT) return CROP_MAX_STAGE;
  if (isWheatCrop(t)) return t - WHEAT_S0;
  if (isCarrotCrop(t)) return t - CARROT_S0;
  if (isPotatoCrop(t)) return t - POTATO_S0;
  return -1;
};
/** (族, 阶段) → 作物 ID（阶段 ≥ 7 一律取成熟 ID）。 */
export const cropOfStage = (kind: number, stage: number): number => {
  const s = stage >= CROP_MAX_STAGE ? CROP_MAX_STAGE : stage < 0 ? 0 : stage;
  if (kind === CROP_CARROT) return CARROT_S0 + s;
  if (kind === CROP_POTATO) return POTATO_S0 + s;
  return s >= CROP_MAX_STAGE ? WHEAT : WHEAT_S0 + s;
};
/** 小麦作物 ID → 生长阶段（0-7）。 */
export const wheatStageOf = (t: number): number => t === WHEAT ? CROP_MAX_STAGE : t - WHEAT_S0;
/** 生长阶段 → 小麦作物 ID（阶段 7 = WHEAT）。 */
export const wheatOfStage = (stage: number): number => cropOfStage(CROP_WHEAT, stage);
/** 作物生长点数（官方 CropBlock.getGrowthSpeed）：中心耕地干 1 / 湿 3；周围 8 格耕地各 (干 1 / 湿 3)/4。
 *  因此孤立干耕地 1 点、孤立湿耕地 3 点、9 格全湿 9 点。 */
export function growthPoints(get: (x: number, y: number, z: number) => number, x: number, y: number, z: number): number {
  let f = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const below = get(x + dx, y - 1, z + dz);
    let g = 0;
    if (isFarmland(below)) g = moistureOf(below) > 0 ? 3 : 1;
    if (dx !== 0 || dz !== 0) g /= 4;
    f += g;
  }
  return f;
}
/** 点数 → 每次随机刻的生长概率：1/(floor(25/points)+1)（官方公式：1→1/26、3→1/9、9→1/3）。 */
export const growthChance = (points: number): number => points <= 0 ? 0 : 1 / (Math.floor(25 / points) + 1);

/* ---- wasm 内核 gen 表块 ID 序列：地形基础块 + 火把 + 新增矿石 ---- */
export const GEN_IDS: number[] = Array.from({ length: 37 }, (_, i) => i);
GEN_IDS.push(TORCH, GOLD_ORE, COPPER_ORE, EMERALD_ORE);

/* ---- 不透明集合（wasm flags bit0）----
 * = blocks.ts 的 OPAQUE 列表（注意含 WOOL_WHITE/WOOL_BLUE/PUMPKIN，与内核 OPAQUE_SET 一致） */
export const OPAQUE_IDS = [
  GRASS, DIRT, STONE, LOG, LEAVES, SAND, BEDROCK, PLANKS, COBBLE, BRICKS, GLOWSTONE, GRAVEL,
  STONE_BRICKS, SANDSTONE, COAL_ORE, IRON_ORE, DIAMOND_ORE, SNOW, GRASS_SWAMP, GRASS_JUNGLE,
  ICE, CHEST, MOSS_COBBLE, IRON_BLOCK, GOLD_BLOCK, DIAMOND_BLOCK, QUARTZ, OBSIDIAN, BOOKSHELF,
  WOOL_WHITE, WOOL_RED, WOOL_BLUE, PUMPKIN, BED, FURNACE, FURNACE_PX, FURNACE_NX, FURNACE_NZ, LAVA,
  GOLD_ORE, COPPER_ORE, EMERALD_ORE, COPPER_BLOCK, EMERALD_BLOCK,
  ...Array.from({ length: 8 }, (_, i) => FARMLAND + i), // 耕地湿度 0-7（整格实心简化）
];
export const OPAQUE_SET = new Set(OPAQUE_IDS);

/* ---- 光照参数 ---- */
// 方块光阻挡表：与 blocks.ts `lightBlocks` 语义一致——不透明且不是树叶
// 的方块阻挡方块光；树叶/玻璃/水的额外衰减由 LE 单独表达。
export const LIGHT_BLOCK_IDS = OPAQUE_IDS.filter(t => t !== LEAVES);
// 额外衰减表：水 2 / 树叶 1（blocks.ts lightExtra）
export const LIGHT_EXTRA_ID = LEAVES; // le[6]=1
export const EMISSION_TABLE: Record<number, number> = {
  [GLOWSTONE]: 15,
  [CANDLE]: 3,
  [LAVA]: 15,
  [TORCH]: 14, [TORCH_PX]: 14, [TORCH_NX]: 14, [TORCH_PZ]: 14, [TORCH_NZ]: 14,
};

/* ---- wasm 内核 flags 位域 ---- */
// bit0 opaque / bit1 交叉面(植物) / bit2 火把族 / bit3 光源 / bit4 水体 / bit5 玻璃 / bit6 蜡烛
export const FLAG_OPAQUE = 1, FLAG_CROSS = 2, FLAG_TORCH = 4, FLAG_LIGHT = 8, FLAG_WATER = 16, FLAG_GLASS = 32, FLAG_CANDLE = 64;
export function buildFlags(): Uint32Array {
  const flags = new Uint32Array(256);
  for (let t = 0; t < 256; t++) {
    let f = 0;
    if (OPAQUE_SET.has(t)) f |= FLAG_OPAQUE;
    if (t >= TALL_GRASS && t <= POPPY || isCrop(t)) f |= FLAG_CROSS;
    if (t >= TORCH && t <= TORCH_NZ) f |= FLAG_TORCH;
    if (t === GLOWSTONE) f |= FLAG_LIGHT;
    if (t === WATER) f |= FLAG_WATER;
    if (t === GLASS) f |= FLAG_GLASS;
    if (t === CANDLE) f |= FLAG_CANDLE;
    flags[t] = f;
  }
  return flags;
}
export const FLAGS: Uint32Array = buildFlags();

/* ---- 内核辅助表（lb / le / em / lc）—— 与 tools/delta_test.mjs 装配逻辑一致 ---- */
export const LB = new Uint8Array(256); LIGHT_BLOCK_IDS.forEach(t => (LB[t] = 1));
export const LE = new Uint8Array(256); LE[LIGHT_EXTRA_ID] = 1; LE[WATER] = 2;
export const EM = new Uint8Array(256); for (const [t, v] of Object.entries(EMISSION_TABLE)) EM[+t] = v;
export const LC = new Float32Array(16); // 光照等级 → 亮度曲线 0.8^(15-l)
for (let i = 0; i < 16; i++) LC[i] = Math.pow(0.8, 15 - i);
