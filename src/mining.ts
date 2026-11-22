/* 我的世界 — 网页版：方块硬度 / 采集资格 / 挖掘耗时 / 掉落表（纯函数，零 DOM）。
 * Day3 追加：blockLoot 增加可选 ench 形参，实现时运（Fortune）与精准采集（Silk Touch）掉落。
 * 官方依据（minecraft.wiki）：/w/Fortune（ore_drops 乘数、沙砾燧石概率、矮草/小麦种子加成）、
 * /w/Silk_Touch（可采集方块清单；与时运互斥，同持时精准优先）。
 * 兼容性：ench 为可选形参，既有 1–3 参调用（interaction/autotest/契约测试）行为不变。
 */
import * as B from './blocks';
import { isTrappedChest } from './blocks';
import { ENCH_FORTUNE, ENCH_SILK_TOUCH, enchListLevel } from './enchants';

interface MiningTool {
  kind?: string;
  tier?: number;
  speed?: number;
}

// Java-style base rules, without enchantments or status effects.
const pickLevels = new Map<number, number>([
  ...[B.STONE, B.COBBLE, B.MOSS_COBBLE, B.STONE_BRICKS, B.BRICKS,
    B.SANDSTONE, B.COAL_ORE, B.QUARTZ, B.FURNACE, B.FURNACE_PX, B.FURNACE_NX, B.FURNACE_NZ,
    B.FURNACE_LIT, B.FURNACE_LIT_PX, B.FURNACE_LIT_NX, B.FURNACE_LIT_NZ].map(id => [id, 1] as [number, number]),
  ...[B.IRON_ORE, B.COPPER_ORE, B.IRON_BLOCK, B.COPPER_BLOCK].map(id => [id, 2] as [number, number]),
  // 青金石矿石：官方 needs_stone_tool（石镐及以上）
  [B.LAPIS_ORE, 2],
  // 红石矿石（R9-A）：官方 needs_iron_tool（铁镐及以上，与金/钻石矿同档）
  [B.REDSTONE_ORE, 3],
  ...[B.GOLD_ORE, B.DIAMOND_ORE, B.EMERALD_ORE, B.GOLD_BLOCK,
    B.DIAMOND_BLOCK, B.EMERALD_BLOCK].map(id => [id, 3] as [number, number]),
  [B.OBSIDIAN, 4],
  [B.ANCIENT_DEBRIS_BLOCK, 4], // R29：远古残骸官方 needs_diamond_tool（钻石镐及以上）
  ...[B.STATION_COMPOSTER, B.STATION_LOOM, B.STATION_CARTOGRAPHY, B.STATION_SMOKER].map(id => [id, 1] as [number, number]), // R30：工作站任意镐可采
  // 铁砧 / 砂轮：任意等级镐可采集（官方 Anvil / Grindstone：Pickaxe required）
  [B.ANVIL, 1], [B.GRINDSTONE, 1], [B.LAPIS_BLOCK, 2],
  // R81 地质石材（官方石质：镐加速；深板岩系 hardness 3-3.5 需镐，对齐 STONE_BRICKS 既有 level 1 口径；
  // 深层矿石变体采集等级对齐各自母矿）
  [B.DEEPSLATE, 1], [B.COBBLED_DEEPSLATE, 1], [B.POLISHED_DEEPSLATE, 1], [B.DEEPSLATE_BRICKS, 1], [B.DEEPSLATE_TILES, 1],
  [B.DEEPSLATE_COAL_ORE, 1],
  [B.DEEPSLATE_IRON_ORE, 2], [B.DEEPSLATE_COPPER_ORE, 2], [B.DEEPSLATE_LAPIS_ORE, 2],
  [B.DEEPSLATE_GOLD_ORE, 3], [B.DEEPSLATE_REDSTONE_ORE, 3], [B.DEEPSLATE_DIAMOND_ORE, 3], [B.DEEPSLATE_EMERALD_ORE, 3],
  [B.TUFF, 1], [B.CALCITE, 1], [B.RED_SANDSTONE, 1], [B.SMOOTH_RED_SANDSTONE, 1],
  [B.PRISMARINE_BRICKS, 1], [B.DARK_PRISMARINE, 1], [B.BLACKSTONE, 1],
  ...B.GEO_TRIAD_IDS.map(id => [id, 1] as [number, number]), // R81 三形 57 块（石材三形官方 Pickaxe，level 1）
  ...B.R82_GRID_IDS.filter(t => B.isConcrete(t) || B.isCoralBlock(t)).map(id => [id, 1] as [number, number]), // R82：混凝土 16 色（官方 Pickaxe）/ 珊瑚块（官方 Pickaxe）
  // 第13波：铁活板门/钟/避雷针/下界砖栅栏（官方 Pickaxe；木活板门/橡木栅栏/栅栏门走斧加速）
  [B.BELL, 1], [B.LIGHTNING_ROD, 1], [B.NETHER_BRICK_FENCE, 1],
  ...Array.from({ length: 6 }, (_, i) => [B.TRAPDOOR_IRON_BASE + i, 1] as [number, number]),
  // 第10波：刷怪笼 5 型（官方 Pickaxe required，任意等级镐）
  ...B.SPAWNER_IDS.map(id => [id, 1] as [number, number]),
  // R83 下界砖族/矿石/玄武岩/岩浆块（任意镐）；哭泣黑曜石/重生锚（钻石镐）
  ...[B.NETHER_BRICKS, B.RED_NETHER_BRICKS, B.CRACKED_NETHER_BRICKS, B.CHISELED_NETHER_BRICKS,
    B.NETHER_BRICK_STAIRS, B.NETHER_BRICK_SLAB, B.NETHER_QUARTZ_ORE, B.NETHER_GOLD_ORE,
    B.GILDED_BLACKSTONE, B.POLISHED_BASALT, B.SMOOTH_BASALT, B.MAGMA_BLOCK].map(id => [id, 1] as [number, number]),
  ...[B.CRYING_OBSIDIAN, ...Array.from({ length: 5 }, (_, i) => B.RESPAWN_ANCHOR_BASE + i)].map(id => [id, 4] as [number, number]),
  // 第15波：高炉/切石机/紫水晶母岩/滴水石块（官方 Pickaxe required，任意等级）
  ...[B.BLAST_FURNACE, B.STONECUTTER, B.BUDDING_AMETHYST, B.DRIPSTONE_BLOCK].map(id => [id, 1] as [number, number]),
]);
/** 第15波：镐加速但不要求镐的方块（官方：石锥/紫水晶芽簇任何方式可采，镐最快）。 */
const PICK_FAST_IDS: ReadonlySet<number> = new Set<number>([
  ...Array.from({ length: B.AMETHYST_STAGES * B.AMETHYST_FACES }, (_, i) => B.AMETHYST_BUD_BASE + i),
  ...Array.from({ length: 8 }, (_, i) => B.DRIPSTONE_POINT_BASE + i),
]);
const axeBlocks = new Set([B.LOG, B.PLANKS, B.BOOKSHELF, B.CHEST, B.PUMPKIN, B.MELON, B.CRAFTING_TABLE,
  B.BONE_BLOCK,
  ...B.R82_GRID_IDS.filter(t => B.isWoodAny(t) || B.isCarvedPumpkin(t)), // R82：六木材族原木/去皮/木板 + 雕刻南瓜/南瓜灯（官方斧加速）
  B.OAK_STRIPPED, B.CHERRY_STRIPPED, // R82：既有橡/樱去皮原木（官方斧加速）
  B.OAK_FENCE, B.FENCE_GATE, B.FENCE_GATE_OPEN, // 第13波：橡木栅栏/栅栏门（官方斧加速）
  ...Array.from({ length: 6 }, (_, i) => B.TRAPDOOR_WOOD_BASE + i),
  B.CRIMSON_STEM, B.WARPED_STEM,
  // 第15波：梯子/告示牌/悬挂牌/木桶/制箭台（官方斧加速）
  B.LADDER_BASE, B.LADDER_BASE + 1, B.LADDER_BASE + 2, B.LADDER_BASE + 3,
  B.SIGN_STAND, B.SIGN_WALL_BASE, B.SIGN_WALL_BASE + 1, B.SIGN_WALL_BASE + 2, B.SIGN_WALL_BASE + 3,
  B.HANGING_SIGN_CEIL, B.HANGING_SIGN_WALL_BASE, B.HANGING_SIGN_WALL_BASE + 1, B.HANGING_SIGN_WALL_BASE + 2, B.HANGING_SIGN_WALL_BASE + 3,
  B.BARREL, B.FLETCHING_TABLE]); // R83 下界菌柄（官方斧加速）
const shovelBlocks = new Set([B.DIRT, B.GRASS, B.GRASS_SWAMP, B.GRASS_JUNGLE, B.SAND, B.GRAVEL, B.SNOW,
  B.SOUL_SOIL, // R83 灵魂土（官方 Shovel）
  B.RED_SAND, B.COARSE_DIRT, B.PODZOL, B.MYCELIUM, B.ROOTED_DIRT, B.DIRT_PATH,
  ...B.R82_GRID_IDS.filter(t => B.isConcretePowder(t))]); // R82：混凝土粉末（官方 Shovel 加速）
const shearBlocks = new Set([B.LEAVES, B.WOOL_WHITE, B.WOOL_RED, B.WOOL_BLUE, B.TALL_GRASS]);
/** 第14波：铜族（官方 Stone Pickaxe required，tier 2）/ 合成器（任意镐，tier 1）。
 *  族谓词 O(1) 算术判定（isCopperFamily 内嵌号段），不新增逐 ID 表项。 */
const pickLevelFor = (id: number): number =>
  pickLevels.get(id) ?? (B.isCopperFamily(id) ? 2 : B.isCrafter(id) || B.isTopSlab(id) ? 1 : 0);

export function canHarvest(id: number, tool: MiningTool | null = null): boolean {
  const level = pickLevelFor(id);
  if (level) return tool?.kind === 'pick' && (tool.tier ?? 0) >= level;
  if (id === B.SNOW) return tool?.kind === 'shovel';
  return id !== B.BEDROCK && id !== B.WATER && id !== B.LAVA;
}

export function miningSeconds(id: number, tool: MiningTool | null = null, airborne = false, submerged = false, speedMul = 1, hasteMul = 1): number {
  const hard = B.BLOCKS[id]?.hard ?? Infinity;
  if (!Number.isFinite(hard)) return Infinity;
  const effective = tool && (tool.kind === 'pick' && (pickLevelFor(id) > 0 || id === B.ICE || PICK_FAST_IDS.has(id))
    || tool.kind === 'axe' && (axeBlocks.has(id) || isTrappedChest(id) || B.isLectern(id) || B.isBigDripleaf(id)) // R79：陷阱箱（ext）与箱子同族斧加速（官方 Trapped Chest 木桶族）；第14波：讲台/大型垂滴叶斧加速
    || tool.kind === 'shovel' && shovelBlocks.has(id)
    || tool.kind === 'shears' && shearBlocks.has(id));
  // 效率附魔只对「该工具有效的方块」加速（官方：基础速度乘 1 + level²）；
  // 第5波急迫（Haste）：对**一切方块**生效（官方 BLOCK_BREAK_SPEED 属性是全局乘数）。
  const speed = (effective ? tool.speed || 1 : 1) * (effective ? Math.max(1, speedMul) : 1) * Math.max(1, hasteMul);
  const seconds = hard * (canHarvest(id, tool) ? 1.5 : 5) / speed
    * (airborne ? 5 : 1) * (submerged ? 5 : 1);
  return Math.ceil(seconds * 20) / 20;
}

/* ============================================================
   时运 / 精准采集掉落（Day3；官方依据 minecraft.wiki/w/Fortune、/w/Silk_Touch）
============================================================ */

/** 精准采集掉落表：方块 id → 精准采集下掉落的方块 id（官方 Silk Touch 可获得清单中
 *  本项目已有的方块）。矿石掉矿石方块自身、玻璃/冰/树叶/书架/荧石/雪块/矮草掉自身、
 *  石头掉石头（非圆石）、沙砾掉沙砾（不出燧石）；耕地不在清单内（精准也掉泥土），
 *  8 个湿度阶段的耕地统一映射为泥土。 */
const SILK_DROPS: ReadonlyMap<number, number> = (() => {
  const m = new Map<number, number>([
    [B.STONE, B.STONE],
    [B.COAL_ORE, B.COAL_ORE], [B.IRON_ORE, B.IRON_ORE], [B.GOLD_ORE, B.GOLD_ORE],
    [B.COPPER_ORE, B.COPPER_ORE], [B.DIAMOND_ORE, B.DIAMOND_ORE], [B.EMERALD_ORE, B.EMERALD_ORE],
    [B.LAPIS_ORE, B.LAPIS_ORE],
    [B.REDSTONE_ORE, B.REDSTONE_ORE],
    [B.GLASS, B.GLASS], [B.ICE, B.ICE], [B.LEAVES, B.LEAVES], [B.BOOKSHELF, B.BOOKSHELF],
    [B.GLOWSTONE, B.GLOWSTONE], [B.GRAVEL, B.GRAVEL], [B.SNOW, B.SNOW], [B.TALL_GRASS, B.TALL_GRASS],
    [B.MELON, B.MELON], // 官方：西瓜精准采集掉方块本身（无精准时掉 3-7 片）
    // R81：深板岩精准掉自身（非圆石）；深层矿石变体/砂土/灰化土/菌丝体/缠根泥土精准掉自身
    //（官方 /w/Deepslate 与各 Ore 变体、/w/Podzol /w/Mycelium /w/Coarse_Dirt /w/Rooted_Dirt；
    // 土径不在精准清单内——官方 Dirt Path 精准也掉泥土，走 drop 字段）。
    [B.DEEPSLATE, B.DEEPSLATE],
    [B.DEEPSLATE_COAL_ORE, B.DEEPSLATE_COAL_ORE], [B.DEEPSLATE_IRON_ORE, B.DEEPSLATE_IRON_ORE],
    [B.DEEPSLATE_COPPER_ORE, B.DEEPSLATE_COPPER_ORE], [B.DEEPSLATE_GOLD_ORE, B.DEEPSLATE_GOLD_ORE],
    [B.DEEPSLATE_REDSTONE_ORE, B.DEEPSLATE_REDSTONE_ORE], [B.DEEPSLATE_LAPIS_ORE, B.DEEPSLATE_LAPIS_ORE],
    [B.DEEPSLATE_DIAMOND_ORE, B.DEEPSLATE_DIAMOND_ORE], [B.DEEPSLATE_EMERALD_ORE, B.DEEPSLATE_EMERALD_ORE],
    [B.COARSE_DIRT, B.COARSE_DIRT], [B.PODZOL, B.PODZOL], [B.MYCELIUM, B.MYCELIUM], [B.ROOTED_DIRT, B.ROOTED_DIRT],
    // R85：巨型蘑菇块（官方 Silk Touch 掉自身；无精准掉 0-2 蘑菇）
    [B.MUSHROOM_STEM, B.MUSHROOM_STEM], [B.MUSHROOM_RED_BLOCK, B.MUSHROOM_RED_BLOCK],
    [B.MUSHROOM_BROWN_BLOCK, B.MUSHROOM_BROWN_BLOCK],
    // 第10波：刷怪笼（官方 Silk Touch 掉本体；无精准不掉落——drop 0）
    ...B.SPAWNER_IDS.map(id => [id, id] as [number, number]),
    // R83 下界矿石/鎏金黑石（精准掉本体）
    [B.NETHER_QUARTZ_ORE, B.NETHER_QUARTZ_ORE], [B.NETHER_GOLD_ORE, B.NETHER_GOLD_ORE],
    [B.GILDED_BLACKSTONE, B.GILDED_BLACKSTONE], [B.SOUL_SOIL, B.SOUL_SOIL],
  ]);
  for (let stage = 0; stage <= 7; stage++) m.set(B.farmlandOf(stage), B.DIRT);
  return m;
})();

/** 官方 ore_drops 公式（Java ApplyBonusCount.OreDrops）：乘数 = max(1, rand(0..level+1))。
 *  时运 I：1/3 概率 ×2；II：各 1/4 概率 ×2/×3；III：各 1/5 概率 ×2/×3/×4（wiki Fortune 表）。
 *  作用于煤/钻石/绿宝石/青金石/铜矿（铁/金矿掉粗金属，官方不受时运影响）。 */
const oreDropsMultiplier = (level: number, random: () => number): number =>
  level > 0 ? Math.max(1, Math.floor(random() * (level + 2))) : 1;

/** 沙砾出燧石概率（wiki Fortune 表）：10% → 1/7（I）→ 1/4（II）→ 100%（III）。 */
const flintChance = (level: number): number => [1 / 10, 1 / 7, 1 / 4, 1][Math.max(0, Math.min(3, level | 0))];

/** 矮草种子：基础 1/8 概率掉 1 个；时运 L 级 = (L+1) 次独立的 1/8 判定（官方均值 0.125×(L+1)：
 *  0.125 / 0.25 / 0.375 / 0.5，恰好对应 wiki Fortune 表四行均值）。 */
const tallGrassSeedCount = (level: number, random: () => number): number => {
  let n = 0;
  for (let i = 0; i <= Math.max(0, level | 0); i++) if (random() < 0.125) n++;
  return n;
};

/** 小麦种子（成熟小麦）：官方 1 + Binomial(3+L, 4/7)（wiki Fortune 表：基础 1 + 3 次 4/7 判定，
 *  时运每级多一次判定；I 均值 3.29、III 均值 4.43，III 范围 1–7）。 */
const wheatSeedCount = (level: number, random: () => number): number => {
  let n = 1;
  for (let i = 0; i < 3 + Math.max(0, level | 0); i++) if (random() < 4 / 7) n++;
  return n;
};

/** 作物掉落 + 时运修正（只在成熟期生效，官方：未成熟只掉 1 个种子/作物，不受时运影响）。
 *  - 小麦种子：官方 1 + Binomial(3+L, 4/7)（覆盖默认条目；L=0 时保持项目既有的均匀 1–4 口径，
 *    见 gameplay_contracts 既有断言）；
 *  - 胡萝卜/马铃薯：官方同 ore_drops 乘数（毒马铃薯条目不受影响）；
 *  - 甜菜根种子：官方 "Fortune can be used to improve the drop rate" → 同小麦种子公式
 *    1 + Binomial(3+L, 4/7)（成熟判定按甜菜根 4 阶段的 cropMaxStageOf）；
 *  - 西瓜/南瓜茎种子：官方未记载时运加成，不放大。 */
function cropLoot(id: number, fortune: number, random: () => number): { type: number; count: number }[] {
  const drops = B.cropDrops(id, random);
  const kind = B.cropKindOf(id);
  if (fortune <= 0 || B.cropStageOf(id) < B.cropMaxStageOf(kind)) return drops; // 未成熟：不放大
  for (const d of drops) {
    if (B.isWheatCrop(id) && d.type === B.IT_SEEDS) {
      d.count = wheatSeedCount(fortune, random);
    } else if (B.isBeetrootCrop(id) && d.type === B.IT_BEETROOT_SEEDS) {
      d.count = wheatSeedCount(fortune, random);
    } else if ((B.isCarrotCrop(id) && d.type === B.IT_CARROT) || (B.isPotatoCrop(id) && d.type === B.IT_POTATO)) {
      d.count *= oreDropsMultiplier(fortune, random);
    }
  }
  return drops;
}

/** 西瓜片掉落（官方 Melon：破坏掉 3-7 片；时运 "increases the chance of getting 9 slices"
 *  —— 上限 9，每级时运按 4/7 追加 1 片后钳到 9；L=3 均值 ≈6.7，官方 6.43 的近似，见交付报告）。 */
const melonSlices = (fortune: number, random: () => number): number => {
  let n = 3 + Math.floor(random() * 5);
  for (let i = 0; i < Math.max(0, fortune | 0); i++) if (random() < 4 / 7) n++;
  return Math.min(9, n);
};

export function blockLoot(id: number, tool: MiningTool | null = null, random: () => number = Math.random,
  ench?: readonly number[]): { type: number; count: number }[] {
  if (!canHarvest(id, tool)) return [];
  const one = (type: number, count = 1) => type ? [{ type, count }] : [];
  const fortune = enchListLevel(ench, ENCH_FORTUNE);
  const silk = enchListLevel(ench, ENCH_SILK_TOUCH) > 0;
  if (B.isCrop(id)) return cropLoot(id, fortune, random); // 小麦/胡萝卜/马铃薯：成熟产量与未成熟掉落见 cropDrops
  // R85：海带/竹/可可果/洞穴藤蔓的掉落走 crops.notifyCrops（柱状/挂藤需世界上下文逐格掉落；
  // 可可果时运等级经 interaction.breakBlock 的 __mcBreakFortune 钩子传入）。此处统一返回空，
  // 避免玩家直接挖的那格双份。
  if (B.isKelp(id) || B.isBamboo(id) || B.isCocoa(id) || B.isGlowVine(id) || B.isCakeBlock(id)) return [];
  // 精准采集优先（官方：与时运互斥，注册表已拦截共现；这里双保险 —— 精准生效时不给时运加成）
  if (silk) {
    const silkType = SILK_DROPS.get(id);
    if (silkType !== undefined) return one(silkType);
  }
  // 第15波：紫水晶芽/簇（官方 /w/Amethyst_Cluster）——精准采集保留本体；无精准只有成熟簇
  // 掉碎片（镐 4 / 其他方式 2；时运近似 4..4+2×等级）。母岩任何方式都不掉。
  if (B.isBuddingAmethyst(id)) return [];
  if (B.isAmethystBud(id)) {
    if (silk) return one(id);
    if (!B.isAmethystCluster(id)) return [];
    const base = tool?.kind === 'pick' ? 4 : 2;
    const bonus = fortune > 0 ? Math.floor(random() * (fortune * 2 + 1)) : 0;
    return one(B.IT_AMETHYST_SHARD, base + bonus);
  }
  // R83 下界疣植株：成熟收 2-4（时运每级 +1 上限），未成熟 1（官方 /w/Nether_Wart）
  if (B.isNetherWartPlant(id)) {
    if (B.netherWartStageOf(id) < B.NETHER_WART_MAX_STAGE) return one(B.IT_NETHER_WART, 1);
    return one(B.IT_NETHER_WART, Math.min(6, 2 + Math.floor(random() * 3) + Math.max(0, fortune)));
  }
  switch (id) {
    case B.COBWEB: return one(tool?.kind === 'shears' || silk ? B.COBWEB : B.IT_STRING); // 官方：剪刀/精准采集体，否则线（D33）
    case B.COAL_ORE: case B.DEEPSLATE_COAL_ORE: return one(B.IT_COAL, oreDropsMultiplier(fortune, random)); // R81：深板岩煤矿同母矿链
    case B.IRON_ORE: case B.DEEPSLATE_IRON_ORE: return one(B.IT_RAW_IRON);      // 官方：粗铁不受时运影响
    case B.GOLD_ORE: case B.DEEPSLATE_GOLD_ORE: return one(B.IT_RAW_GOLD);      // 官方：粗金不受时运影响
    case B.COPPER_ORE: case B.DEEPSLATE_COPPER_ORE: return one(B.IT_RAW_COPPER, (2 + Math.floor(random() * 4)) * oreDropsMultiplier(fortune, random));
    case B.LAPIS_ORE: case B.DEEPSLATE_LAPIS_ORE: return one(B.IT_LAPIS, (4 + Math.floor(random() * 6)) * oreDropsMultiplier(fortune, random)); // 官方 4-9 × ore_drops
    // 红石矿石（R9-A）：官方 4–5 个红石粉；时运为**加算**（I 4–6 / II 4–7 / III 4–8，wiki Redstone_Ore），
    // 不是 ore_drops 乘数（精准采集走 SILK_DROPS 掉本体）
    case B.REDSTONE_ORE: case B.DEEPSLATE_REDSTONE_ORE: return one(B.IT_REDSTONE, 4 + Math.floor(random() * 2) + (fortune > 0 ? Math.floor(random() * (fortune + 1)) : 0));
    case B.AMETHYST_BLOCK: return one(B.IT_AMETHYST_SHARD, 4); // D532 官方：紫水晶块掉 4 碎片
    case B.ANCIENT_DEBRIS_BLOCK: return one(B.IT_ANCIENT_DEBRIS); // R29：官方掉自身（不受时运影响）
    // R83 下界矿石：石英 1 × ore_drops；下界金矿 2-6 金粒 × ore_drops；鎏金黑石 2-5 金粒（无精准）
    case B.NETHER_QUARTZ_ORE: return one(B.IT_QUARTZ, oreDropsMultiplier(fortune, random));
    case B.NETHER_GOLD_ORE: return one(B.IT_GOLD_NUGGET, (2 + Math.floor(random() * 5)) * oreDropsMultiplier(fortune, random));
    case B.GILDED_BLACKSTONE: return one(B.IT_GOLD_NUGGET, (2 + Math.floor(random() * 4)) * oreDropsMultiplier(fortune, random));
    case B.DIAMOND_ORE: case B.DEEPSLATE_DIAMOND_ORE: return one(B.IT_DIAMOND, oreDropsMultiplier(fortune, random));
    case B.EMERALD_ORE: case B.DEEPSLATE_EMERALD_ORE: return one(B.IT_EMERALD, oreDropsMultiplier(fortune, random));
    case B.SNOW: return one(B.IT_SNOWBALL, 4);
    case B.GLASS: case B.ICE: return [];
    case B.GLOWSTONE: return one(B.IT_GLOWSTONE_DUST, 2 + Math.floor(random() * 3));
    case B.BOOKSHELF: return one(B.IT_BOOK, 3);
    case B.GRAVEL: return one(random() < flintChance(fortune) ? B.IT_FLINT : B.GRAVEL); // 官方 10%→1/7→1/4→100%
    case B.TALL_GRASS: return tool?.kind === 'shears' ? one(id) : (() => { const n = tallGrassSeedCount(fortune, random); return n > 0 ? one(B.IT_SEEDS, n) : []; })();
    case B.MELON: return one(B.IT_MELON_SLICE, melonSlices(fortune, random));  // 官方 3-7 片（时运上限 9）
    // R85 巨型蘑菇块：无精准掉 0-2 蘑菇（官方 Huge Mushroom）；柄随机红/棕。
    case B.MUSHROOM_RED_BLOCK: { const n = Math.floor(random() * 3); return n > 0 ? one(B.IT_MUSHROOM_RED, n) : []; }
    case B.MUSHROOM_BROWN_BLOCK: { const n = Math.floor(random() * 3); return n > 0 ? one(B.IT_MUSHROOM_BROWN, n) : []; }
    case B.MUSHROOM_STEM: {
      const n = Math.floor(random() * 3);
      return n > 0 ? one(random() < 0.5 ? B.IT_MUSHROOM_RED : B.IT_MUSHROOM_BROWN, n) : [];
    }
    // 甘蔗：blockLoot 统一不掉——掉落入口在 crops.ts notifyCrops（破坏整串需世界上下文：
    // world.setBlock 的依附物递归逐格移除并对每格各掉 1 甘蔗，blockLoot 再掉会使玩家直接
    // 挖的那格双份）。可采集性仍由 canHarvest 保证（官方 "mined instantly with anything"）。
    case B.SUGAR_CANE: return [];
    case B.LEAVES: return tool?.kind === 'shears' ? one(id) : random() < 0.005 ? one(B.IT_APPLE) : [];
    default: return one(B.BLOCKS[id]?.drop || 0);
  }
}

/* —— 自动化测试探针（浏览器 autotest 与 node 契约测试共用；random 注入可测两端点）—— */
/** 钻石镐形状的工具：能采集本项目一切时运/精准目标（探针专用，不参与真实物品栏）。 */
export const PROBE_PICK: MiningTool = { kind: 'pick', tier: 3, speed: 8 };
/** 时运探针：等价 blockLoot(id, 工具, random, [ENCH_FORTUNE, level])。工具按目标自动选取
 *  （雪块用锹，其余用钻石镐形状）；level 0 = 无时运。 */
export function fortuneProbe(id: number, level: number, random: () => number = Math.random): { type: number; count: number }[] {
  const tool: MiningTool = id === B.SNOW ? { kind: 'shovel' } : PROBE_PICK;
  return blockLoot(id, tool, random, level > 0 ? [ENCH_FORTUNE, level] : undefined);
}
/** 精准采集探针：等价 blockLoot(id, 工具, random, [ENCH_SILK_TOUCH, 1])。 */
export function silkProbe(id: number, random: () => number = Math.random): { type: number; count: number }[] {
  const tool: MiningTool = id === B.SNOW ? { kind: 'shovel' } : PROBE_PICK;
  return blockLoot(id, tool, random, [ENCH_SILK_TOUCH, 1]);
}
