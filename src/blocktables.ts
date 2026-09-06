/* 方块注册表 —— 单一权威数据源（wasm 内核表 / 光照表 / 块 ID）
 * 设计约束：纯 TS、零依赖、零 DOM —— Node 24 类型剥离可直接 import（tools/table_drift_check.mjs）。
 *
 * 与 src/blocks.ts 的关系：blocks.ts 的 ID 常量与 OPAQUE/EMISSION 在语义上必须与本文件一致，
 * 一致性由 tools/table_drift_check.mjs 静态校验（解析 blocks.ts / tools/delta_test.mjs 源码比对）。
 * 无法直接改 blocks.ts 反向引用本文件（blocks.ts 的 ID 常量正是本文件的输入，反向引用会构成
 * 循环导入，且 blocks.ts 由并行工作的其他 agent 周边文件共享，故保持单向：本文件为权威，blocks.ts 为镜像）。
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

/* ---- wasm 内核 gen 表块 ID 序列（0..36 顺序 + 41 火把族） ---- */
export const GEN_IDS: number[] = Array.from({ length: 37 }, (_, i) => i);
GEN_IDS.push(TORCH);

/* ---- 不透明集合（wasm flags bit0）----
 * = blocks.ts 的 OPAQUE 列表（注意含 WOOL_WHITE/WOOL_BLUE/PUMPKIN，与内核 OPAQUE_SET 一致） */
export const OPAQUE_IDS = [
  GRASS, DIRT, STONE, LOG, LEAVES, SAND, BEDROCK, PLANKS, COBBLE, BRICKS, GLOWSTONE, GRAVEL,
  STONE_BRICKS, SANDSTONE, COAL_ORE, IRON_ORE, DIAMOND_ORE, SNOW, GRASS_SWAMP, GRASS_JUNGLE,
  ICE, CHEST, MOSS_COBBLE, IRON_BLOCK, GOLD_BLOCK, DIAMOND_BLOCK, QUARTZ, OBSIDIAN, BOOKSHELF,
  WOOL_WHITE, WOOL_RED, WOOL_BLUE, PUMPKIN, BED, FURNACE, LAVA,
  GOLD_ORE, COPPER_ORE, EMERALD_ORE, COPPER_BLOCK, EMERALD_BLOCK,
];
export const OPAQUE_SET = new Set(OPAQUE_IDS);

/* ---- 光照参数 ---- */
// 透光但不透明（衰减通过）：树叶 / 玻璃 —— blocks.ts lightBlocks = OPAQUE && t!==LEAVES；内核 lb = [LEAVES, GLASS, WATER] 附加衰减
export const LIGHT_BLOCK_IDS = [LEAVES, GLASS, WATER];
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
    if (t >= TALL_GRASS && t <= POPPY || t === WHEAT) f |= FLAG_CROSS;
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
export const LE = new Uint8Array(256); LE[LIGHT_EXTRA_ID] = 1;
export const EM = new Uint8Array(256); for (const [t, v] of Object.entries(EMISSION_TABLE)) EM[+t] = v;
export const LC = new Float32Array(16); // 光照等级 → 亮度曲线 0.8^(15-l)
for (let i = 0; i < 16; i++) LC[i] = Math.pow(0.8, 15 - i);
