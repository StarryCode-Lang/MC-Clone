/* 我的世界 — 网页版：方块硬度 / 采集资格 / 挖掘耗时 / 掉落表（纯函数，零 DOM）。
 * Day3 追加：blockLoot 增加可选 ench 形参，实现时运（Fortune）与精准采集（Silk Touch）掉落。
 * 官方依据（minecraft.wiki）：/w/Fortune（ore_drops 乘数、沙砾燧石概率、矮草/小麦种子加成）、
 * /w/Silk_Touch（可采集方块清单；与时运互斥，同持时精准优先）。
 * 兼容性：ench 为可选形参，既有 1–3 参调用（interaction/autotest/契约测试）行为不变。
 */
import * as B from './blocks';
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
]);
const axeBlocks = new Set([B.LOG, B.PLANKS, B.BOOKSHELF, B.CHEST, B.PUMPKIN, B.MELON, B.CRAFTING_TABLE]);
const shovelBlocks = new Set([B.DIRT, B.GRASS, B.GRASS_SWAMP, B.GRASS_JUNGLE, B.SAND, B.GRAVEL, B.SNOW]);
const shearBlocks = new Set([B.LEAVES, B.WOOL_WHITE, B.WOOL_RED, B.WOOL_BLUE, B.TALL_GRASS]);

export function canHarvest(id: number, tool: MiningTool | null = null): boolean {
  const level = pickLevels.get(id);
  if (level) return tool?.kind === 'pick' && (tool.tier ?? 0) >= level;
  if (id === B.SNOW) return tool?.kind === 'shovel';
  return id !== B.BEDROCK && id !== B.WATER && id !== B.LAVA;
}

export function miningSeconds(id: number, tool: MiningTool | null = null, airborne = false, submerged = false, speedMul = 1): number {
  const hard = B.BLOCKS[id]?.hard ?? Infinity;
  if (!Number.isFinite(hard)) return Infinity;
  const effective = tool && (tool.kind === 'pick' && (pickLevels.has(id) || id === B.ICE)
    || tool.kind === 'axe' && axeBlocks.has(id)
    || tool.kind === 'shovel' && shovelBlocks.has(id)
    || tool.kind === 'shears' && shearBlocks.has(id));
  // 效率附魔只对「该工具有效的方块」加速（官方：基础速度乘 1 + level²）
  const speed = (effective ? tool.speed || 1 : 1) * (effective ? Math.max(1, speedMul) : 1);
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
  // 精准采集优先（官方：与时运互斥，注册表已拦截共现；这里双保险 —— 精准生效时不给时运加成）
  if (silk) {
    const silkType = SILK_DROPS.get(id);
    if (silkType !== undefined) return one(silkType);
  }
  switch (id) {
    case B.COBWEB: return one(tool?.kind === 'shears' || silk ? B.COBWEB : B.IT_STRING); // 官方：剪刀/精准采集体，否则线（D33）
    case B.COAL_ORE: return one(B.IT_COAL, oreDropsMultiplier(fortune, random));
    case B.IRON_ORE: return one(B.IT_RAW_IRON);                    // 官方：粗铁不受时运影响
    case B.GOLD_ORE: return one(B.IT_RAW_GOLD);                    // 官方：粗金不受时运影响
    case B.COPPER_ORE: return one(B.IT_RAW_COPPER, (2 + Math.floor(random() * 4)) * oreDropsMultiplier(fortune, random));
    case B.LAPIS_ORE: return one(B.IT_LAPIS, (4 + Math.floor(random() * 6)) * oreDropsMultiplier(fortune, random)); // 官方 4-9 × ore_drops
    // 红石矿石（R9-A）：官方 4–5 个红石粉；时运为**加算**（I 4–6 / II 4–7 / III 4–8，wiki Redstone_Ore），
    // 不是 ore_drops 乘数（精准采集走 SILK_DROPS 掉本体）
    case B.REDSTONE_ORE: return one(B.IT_REDSTONE, 4 + Math.floor(random() * 2) + (fortune > 0 ? Math.floor(random() * (fortune + 1)) : 0));
    case B.AMETHYST_BLOCK: return one(B.IT_AMETHYST_SHARD, 4); // D532 官方：紫水晶块掉 4 碎片
    case B.ANCIENT_DEBRIS_BLOCK: return one(B.IT_ANCIENT_DEBRIS); // R29：官方掉自身（不受时运影响）
    case B.DIAMOND_ORE: return one(B.IT_DIAMOND, oreDropsMultiplier(fortune, random));
    case B.EMERALD_ORE: return one(B.IT_EMERALD, oreDropsMultiplier(fortune, random));
    case B.SNOW: return one(B.IT_SNOWBALL, 4);
    case B.GLASS: case B.ICE: return [];
    case B.GLOWSTONE: return one(B.IT_GLOWSTONE_DUST, 2 + Math.floor(random() * 3));
    case B.BOOKSHELF: return one(B.IT_BOOK, 3);
    case B.GRAVEL: return one(random() < flintChance(fortune) ? B.IT_FLINT : B.GRAVEL); // 官方 10%→1/7→1/4→100%
    case B.TALL_GRASS: return tool?.kind === 'shears' ? one(id) : (() => { const n = tallGrassSeedCount(fortune, random); return n > 0 ? one(B.IT_SEEDS, n) : []; })();
    case B.MELON: return one(B.IT_MELON_SLICE, melonSlices(fortune, random));  // 官方 3-7 片（时运上限 9）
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
