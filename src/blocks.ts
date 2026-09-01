/* 我的世界 — 网页版
 * 方块与物品注册表（ID / 名称 / 硬度 / 光照参数）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { lang } from './config';


/* ============================================================
   BLOCKS
============================================================ */
export const AIR = 0, GRASS = 1, DIRT = 2, STONE = 3, LOG = 4, LEAVES = 5, WATER = 6, SAND = 7, BEDROCK = 8;
export const PLANKS = 9, COBBLE = 10, GLASS = 11, BRICKS = 12, GLOWSTONE = 13, GRAVEL = 14;
export const STONE_BRICKS = 15, SANDSTONE = 16, COAL_ORE = 17, IRON_ORE = 18, DIAMOND_ORE = 19;
export const TALL_GRASS = 20, DANDELION = 21, POPPY = 22, CANDLE = 23;
export const SNOW = 24, GRASS_SWAMP = 25, GRASS_JUNGLE = 26, ICE = 27, WHEAT = 28, CHEST = 29;
export const MOSS_COBBLE = 30, IRON_BLOCK = 31, GOLD_BLOCK = 32, DIAMOND_BLOCK = 33, QUARTZ = 34;
export const OBSIDIAN = 35, BOOKSHELF = 36, WOOL_WHITE = 37, WOOL_RED = 38, WOOL_BLUE = 39, PUMPKIN = 40;
// —— 火把（官方规格：顶置 1 种 + 墙式 4 朝向；光照 14 级；只能放顶面/侧面，不能挂天花板）——
export const TORCH = 41, TORCH_PX = 42, TORCH_NX = 43, TORCH_PZ = 44, TORCH_NZ = 45;
export const isTorch = t => t >= TORCH && t <= TORCH_NZ;
// —— 物品（非方块）——
export const IT_SWORD_W = 100, IT_SWORD_S = 101, IT_SWORD_D = 102;
export const IT_PICK_W = 103, IT_PICK_S = 104, IT_PICK_D = 105;
export const IT_HELMET = 106, IT_APPLE = 107;
export const IT_SEEDS = 108, IT_SWORD_G = 109, IT_PICK_G = 110;
export const IT_SWORD_I = 111, IT_PICK_I = 112, IT_AXE_I = 113, IT_AXE_D = 114, IT_SHOVEL_I = 115, IT_SHOVEL_D = 116;
export const IT_BOW = 117;
// —— 扩展物品（按官方 Wiki 分类：食物 / 投掷物 / 材料 / 工具 / 盔甲）——
export const IT_COAL = 118, IT_BREAD = 119, IT_PORKCHOP = 120, IT_STEAK = 121, IT_GAPPLE = 122;
export const IT_CARROT = 123, IT_COD = 124, IT_SNOWBALL = 125, IT_EGG = 126, IT_PEARL = 127;
export const IT_FEATHER = 128, IT_SHEARS = 129, IT_ROD = 130, IT_BUCKET = 131, IT_BUCKET_W = 132, IT_CHESTPLATE = 133;
export const isItem = id => id >= 100;
export const ITEMS = {
  [IT_SWORD_W]: { name: '木剑', en: 'Wooden Sword', dmg: 3, kind: 'sword', col: 0x9a6b39, noMine: true },
  [IT_SWORD_S]: { name: '石剑', en: 'Stone Sword', dmg: 4, kind: 'sword', col: 0x8f8f8f, noMine: true },
  [IT_SWORD_I]: { name: '铁剑', en: 'Iron Sword', dmg: 4.5, kind: 'sword', col: 0xd8d8d8, noMine: true },
  [IT_SWORD_D]: { name: '钻石剑', en: 'Diamond Sword', dmg: 5.5, kind: 'sword', col: 0x4aedd9, noMine: true },
  [IT_SWORD_G]: { name: '金剑', en: 'Golden Sword', dmg: 3.5, kind: 'sword', col: 0xf2c53d, noMine: true },
  [IT_PICK_W]: { name: '木镐', en: 'Wooden Pickaxe', speed: 3, tier: 1, kind: 'pick', col: 0x9a6b39 },
  [IT_PICK_S]: { name: '石镐', en: 'Stone Pickaxe', speed: 5, tier: 2, kind: 'pick', col: 0x8f8f8f },
  [IT_PICK_I]: { name: '铁镐', en: 'Iron Pickaxe', speed: 7, tier: 3, kind: 'pick', col: 0xd8d8d8 },
  [IT_PICK_D]: { name: '钻石镐', en: 'Diamond Pickaxe', speed: 9, tier: 4, kind: 'pick', col: 0x4aedd9 },
  [IT_PICK_G]: { name: '金镐', en: 'Golden Pickaxe', speed: 7, tier: 3, kind: 'pick', col: 0xf2c53d },
  [IT_AXE_I]: { name: '铁斧', en: 'Iron Axe', speed: 6, dmg: 2.5, kind: 'axe', col: 0xd8d8d8 },
  [IT_AXE_D]: { name: '钻石斧', en: 'Diamond Axe', speed: 9, dmg: 3, kind: 'axe', col: 0x4aedd9 },
  [IT_SHOVEL_I]: { name: '铁锹', en: 'Iron Shovel', speed: 6, dmg: 1.5, kind: 'shovel', col: 0xd8d8d8 },
  [IT_SHOVEL_D]: { name: '钻石锹', en: 'Diamond Shovel', speed: 9, dmg: 2, kind: 'shovel', col: 0x4aedd9 },
  [IT_HELMET]: { name: '铁头盔', en: 'Iron Helmet', armor: 0.25, kind: 'helmet', col: 0xd8d8d8, noMine: true },
  [IT_APPLE]: { name: '苹果', en: 'Apple', food: 4, kind: 'apple', col: 0xe03030, noMine: true },
  [IT_SEEDS]: { name: '小麦种子', en: 'Wheat Seeds', plant: true, kind: 'seeds', col: 0x5a9e2a, noMine: true },
  [IT_BOW]: { name: '弓', en: 'Bow', kind: 'bow', col: 0x9a6b39, noMine: true },
  [IT_COAL]: { name: '煤炭', en: 'Coal', kind: 'coal', col: 0x2a2a2e, noMine: true },
  [IT_BREAD]: { name: '面包', en: 'Bread', food: 6, kind: 'bread', col: 0xc88a3a, noMine: true },
  [IT_PORKCHOP]: { name: '熟猪排', en: 'Cooked Porkchop', food: 7, kind: 'meat', col: 0xa04828, noMine: true },
  [IT_STEAK]: { name: '牛排', en: 'Steak', food: 8, kind: 'meat', col: 0x8a3a1e, noMine: true },
  [IT_GAPPLE]: { name: '金苹果', en: 'Golden Apple', food: 10, heal: true, kind: 'gapple', col: 0xf2c53d, noMine: true },
  [IT_CARROT]: { name: '胡萝卜', en: 'Carrot', food: 3, kind: 'carrot', col: 0xe87a1a, noMine: true },
  [IT_COD]: { name: '鳕鱼', en: 'Cod', food: 3, kind: 'fish', col: 0x8aa8c8, noMine: true },
  [IT_SNOWBALL]: { name: '雪球', en: 'Snowball', kind: 'snowball', col: 0xeef3fa, noMine: true },
  [IT_EGG]: { name: '鸡蛋', en: 'Egg', kind: 'egg', col: 0xe8dcc8, noMine: true },
  [IT_PEARL]: { name: '末影珍珠', en: 'Ender Pearl', kind: 'pearl', col: 0x2a8a7a, noMine: true },
  [IT_FEATHER]: { name: '羽毛', en: 'Feather', kind: 'feather', col: 0xf0f0f0, noMine: true },
  [IT_SHEARS]: { name: '剪刀', en: 'Shears', speed: 8, kind: 'shears', col: 0xd8d8d8 },
  [IT_ROD]: { name: '钓鱼竿', en: 'Fishing Rod', kind: 'rod', col: 0x9a6b39, noMine: true },
  [IT_BUCKET]: { name: '铁桶', en: 'Bucket', kind: 'bucket', col: 0xd8d8d8, noMine: true },
  [IT_BUCKET_W]: { name: '水桶', en: 'Water Bucket', kind: 'bucketW', col: 0x3a6ad0, noMine: true },
  [IT_CHESTPLATE]: { name: '铁胸甲', en: 'Iron Chestplate', armor: 0.35, kind: 'chestplate', col: 0xd8d8d8, noMine: true },
};
// tiles order: [+x, -x, +y(top), -y(bottom), +z, -z]
export const BLOCKS = {
  [GRASS]:   { name: '草方块',   tiles: [1, 1, 0, 2, 1, 1], drop: DIRT,   hard: 0.7 },
  [DIRT]:    { name: '泥土',     tiles: [2, 2, 2, 2, 2, 2], drop: DIRT,   hard: 0.6 },
  [STONE]:   { name: '石头',     tiles: [3, 3, 3, 3, 3, 3], drop: STONE,  hard: 2.0 },
  [LOG]:     { name: '橡木原木', tiles: [4, 4, 5, 5, 4, 4], drop: LOG,    hard: 1.5 },
  [LEAVES]:  { name: '橡树树叶', tiles: [6, 6, 6, 6, 6, 6], drop: LEAVES, hard: 0.3 },
  [WATER]:   { name: '水',       tiles: [8, 8, 8, 8, 8, 8], drop: 0,      hard: Infinity },
  [SAND]:    { name: '沙子',     tiles: [7, 7, 7, 7, 7, 7], drop: SAND,   hard: 0.55 },
  [BEDROCK]: { name: '基岩',     tiles: [9, 9, 9, 9, 9, 9], drop: 0,      hard: Infinity },
  [PLANKS]:  { name: '木板',     tiles: [10, 10, 10, 10, 10, 10], drop: PLANKS,   hard: 1.5 },
  [COBBLE]:  { name: '圆石',     tiles: [11, 11, 11, 11, 11, 11], drop: COBBLE,   hard: 2.0 },
  [GLASS]:   { name: '玻璃',     tiles: [12, 12, 12, 12, 12, 12], drop: GLASS,    hard: 0.4 },
  [BRICKS]:  { name: '砖块',     tiles: [13, 13, 13, 13, 13, 13], drop: BRICKS,   hard: 2.0 },
  [GLOWSTONE]: { name: '荧石',   tiles: [14, 14, 14, 14, 14, 14], drop: GLOWSTONE, hard: 0.4 },
  [GRAVEL]:  { name: '沙砾',     tiles: [15, 15, 15, 15, 15, 15], drop: GRAVEL,   hard: 0.6 },
  [STONE_BRICKS]: { name: '石砖',     tiles: [16, 16, 16, 16, 16, 16], drop: STONE_BRICKS, hard: 2.0 },
  [SANDSTONE]:    { name: '砂岩',     tiles: [17, 17, 17, 17, 17, 17], drop: SANDSTONE,    hard: 1.2 },
  [COAL_ORE]:     { name: '煤矿石',   tiles: [18, 18, 18, 18, 18, 18], drop: COAL_ORE,     hard: 2.5 },
  [IRON_ORE]:     { name: '铁矿石',   tiles: [19, 19, 19, 19, 19, 19], drop: IRON_ORE,     hard: 2.5 },
  [DIAMOND_ORE]:  { name: '钻石矿石', tiles: [20, 20, 20, 20, 20, 20], drop: DIAMOND_ORE,  hard: 3.0 },
  [TALL_GRASS]:   { name: '矮草',     tiles: [21, 21, 21, 21, 21, 21], drop: 0,            hard: 0.05 },
  [DANDELION]:    { name: '蒲公英',   tiles: [22, 22, 22, 22, 22, 22], drop: DANDELION,    hard: 0.05 },
  [POPPY]:        { name: '玫瑰',     tiles: [23, 23, 23, 23, 23, 23], drop: POPPY,        hard: 0.05 },
  [CANDLE]:       { name: '蜡烛',     tiles: [24, 24, 25, 24, 24, 24], drop: CANDLE,       hard: 0.1 },
  [SNOW]:         { name: '雪块',     tiles: [26, 26, 26, 26, 26, 26], drop: SNOW,         hard: 0.5 },
  [GRASS_SWAMP]:  { name: '沼泽草方块', tiles: [1, 1, 27, 2, 1, 1], drop: DIRT,   hard: 0.7 },
  [GRASS_JUNGLE]: { name: '丛林草方块', tiles: [1, 1, 28, 2, 1, 1], drop: DIRT,   hard: 0.7 },
  [ICE]:          { name: '冰',       tiles: [29, 29, 29, 29, 29, 29], drop: ICE,          hard: 0.6 },
  [WHEAT]:        { name: '小麦',     tiles: [30, 30, 30, 30, 30, 30], drop: 0,            hard: 0.05 },
  [CHEST]:        { name: '宝箱',     tiles: [32, 32, 33, 32, 31, 32], drop: 0,            hard: 0.8 },
  [MOSS_COBBLE]:  { name: '苔石',     tiles: [34, 34, 34, 34, 34, 34], drop: MOSS_COBBLE,  hard: 2.0 },
  [IRON_BLOCK]:   { name: '铁块',     tiles: [35, 35, 35, 35, 35, 35], drop: IRON_BLOCK,   hard: 3.0 },
  [GOLD_BLOCK]:   { name: '金块',     tiles: [36, 36, 36, 36, 36, 36], drop: GOLD_BLOCK,   hard: 3.0 },
  [DIAMOND_BLOCK]:{ name: '钻石块',   tiles: [37, 37, 37, 37, 37, 37], drop: DIAMOND_BLOCK, hard: 3.5 },
  [QUARTZ]:       { name: '石英块',   tiles: [38, 38, 38, 38, 38, 38], drop: QUARTZ,       hard: 1.8 },
  [OBSIDIAN]:     { name: '黑曜石',   tiles: [39, 39, 39, 39, 39, 39], drop: OBSIDIAN,     hard: 5.0 },
  [BOOKSHELF]:    { name: '书架',     tiles: [40, 40, 10, 10, 40, 40], drop: BOOKSHELF,    hard: 1.5 },
  [WOOL_WHITE]:   { name: '白色羊毛', tiles: [41, 41, 41, 41, 41, 41], drop: WOOL_WHITE,   hard: 0.8 },
  [WOOL_RED]:     { name: '红色羊毛', tiles: [42, 42, 42, 42, 42, 42], drop: WOOL_RED,     hard: 0.8 },
  [WOOL_BLUE]:    { name: '蓝色羊毛', tiles: [43, 43, 43, 43, 43, 43], drop: WOOL_BLUE,    hard: 0.8 },
  [PUMPKIN]:      { name: '南瓜',     tiles: [44, 44, 45, 45, 44, 44], drop: PUMPKIN,      hard: 1.0 },
  [TORCH]:        { name: '火把',     tiles: [46, 46, 46, 46, 46, 46], drop: TORCH,        hard: 0.05 },
  [TORCH_PX]:     { name: '火把',     tiles: [46, 46, 46, 46, 46, 46], drop: TORCH,        hard: 0.05 },
  [TORCH_NX]:     { name: '火把',     tiles: [46, 46, 46, 46, 46, 46], drop: TORCH,        hard: 0.05 },
  [TORCH_PZ]:     { name: '火把',     tiles: [46, 46, 46, 46, 46, 46], drop: TORCH,        hard: 0.05 },
  [TORCH_NZ]:     { name: '火把',     tiles: [46, 46, 46, 46, 46, 46], drop: TORCH,        hard: 0.05 },
};
export const OPAQUE = new Array(64).fill(0);
for (const id of [GRASS, DIRT, STONE, LOG, LEAVES, SAND, BEDROCK, PLANKS, COBBLE, BRICKS, GLOWSTONE, GRAVEL, STONE_BRICKS, SANDSTONE, COAL_ORE, IRON_ORE, DIAMOND_ORE, SNOW, GRASS_SWAMP, GRASS_JUNGLE, ICE, CHEST, MOSS_COBBLE, IRON_BLOCK, GOLD_BLOCK, DIAMOND_BLOCK, QUARTZ, OBSIDIAN, BOOKSHELF, WOOL_WHITE, WOOL_RED, WOOL_BLUE, PUMPKIN]) OPAQUE[id] = 1;
export const SOLID = OPAQUE.slice();
SOLID[GLASS] = 1; // 玻璃透明但可碰撞
export const isPlant = t => t === TALL_GRASS || t === DANDELION || t === POPPY || t === WHEAT;
const BLOCK_EN = { [GRASS]: 'Grass Block', [DIRT]: 'Dirt', [STONE]: 'Stone', [LOG]: 'Oak Log', [LEAVES]: 'Oak Leaves', [WATER]: 'Water', [SAND]: 'Sand', [BEDROCK]: 'Bedrock', [PLANKS]: 'Oak Planks', [COBBLE]: 'Cobblestone', [GLASS]: 'Glass', [BRICKS]: 'Bricks', [GLOWSTONE]: 'Glowstone', [GRAVEL]: 'Gravel', [STONE_BRICKS]: 'Stone Bricks', [SANDSTONE]: 'Sandstone', [COAL_ORE]: 'Coal Ore', [IRON_ORE]: 'Iron Ore', [DIAMOND_ORE]: 'Diamond Ore', [TALL_GRASS]: 'Tall Grass', [DANDELION]: 'Dandelion', [POPPY]: 'Poppy', [CANDLE]: 'Candle', [SNOW]: 'Snow Block', [GRASS_SWAMP]: 'Swamp Grass', [GRASS_JUNGLE]: 'Jungle Grass', [ICE]: 'Ice', [WHEAT]: 'Wheat', [CHEST]: 'Chest', [MOSS_COBBLE]: 'Mossy Cobblestone', [IRON_BLOCK]: 'Block of Iron', [GOLD_BLOCK]: 'Block of Gold', [DIAMOND_BLOCK]: 'Block of Diamond', [QUARTZ]: 'Quartz Block', [OBSIDIAN]: 'Obsidian', [BOOKSHELF]: 'Bookshelf', [WOOL_WHITE]: 'White Wool', [WOOL_RED]: 'Red Wool', [WOOL_BLUE]: 'Blue Wool', [PUMPKIN]: 'Pumpkin', [TORCH]: 'Torch', [TORCH_PX]: 'Torch', [TORCH_NX]: 'Torch', [TORCH_PZ]: 'Torch', [TORCH_NZ]: 'Torch' };
export function nameOf(id) {
  const B = ITEMS[id] || BLOCKS[id];
  if (!B) return '?';
  if (lang === 'en') return B.en || BLOCK_EN[id] || B.name;
  return B.name;
}

/* ---- 光照参数：天空光 / 方块光（洪水填充） ---- */
export const EMISSION = new Array(64).fill(0);
EMISSION[GLOWSTONE] = 15;
EMISSION[CANDLE] = 13;
EMISSION[TORCH] = EMISSION[TORCH_PX] = EMISSION[TORCH_NX] = EMISSION[TORCH_PZ] = EMISSION[TORCH_NZ] = 14; // 官方光照 14 级
export const lightBlocks = t => OPAQUE[t] === 1 && t !== LEAVES; // 树叶透光（衰减）
export const lightExtra = t => (t === WATER ? 2 : t === LEAVES ? 1 : 0);
export const LC_T = new Float32Array(16); // 光照等级 → 亮度曲线（0.8^(15-l)，与官方一致）
for (let i = 0; i < 16; i++) LC_T[i] = Math.pow(0.8, 15 - i);
