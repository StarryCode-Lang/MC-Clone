import * as B from './blocks';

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
  ...[B.GOLD_ORE, B.DIAMOND_ORE, B.EMERALD_ORE, B.GOLD_BLOCK,
    B.DIAMOND_BLOCK, B.EMERALD_BLOCK].map(id => [id, 3] as [number, number]),
  [B.OBSIDIAN, 4],
  // 铁砧 / 砂轮：任意等级镐可采集（官方 Anvil / Grindstone：Pickaxe required）
  [B.ANVIL, 1], [B.GRINDSTONE, 1], [B.LAPIS_BLOCK, 2],
]);
const axeBlocks = new Set([B.LOG, B.PLANKS, B.BOOKSHELF, B.CHEST, B.PUMPKIN]);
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

export function blockLoot(id: number, tool: MiningTool | null = null, random: () => number = Math.random): { type: number; count: number }[] {
  if (!canHarvest(id, tool)) return [];
  const one = (type: number, count = 1) => type ? [{ type, count }] : [];
  if (B.isCrop(id)) return B.cropDrops(id, random); // 小麦/胡萝卜/马铃薯：成熟产量与未成熟掉落见 cropDrops
  switch (id) {
    case B.COAL_ORE: return one(B.IT_COAL);
    case B.IRON_ORE: return one(B.IT_RAW_IRON);
    case B.GOLD_ORE: return one(B.IT_RAW_GOLD);
    case B.COPPER_ORE: return one(B.IT_RAW_COPPER, 2 + Math.floor(random() * 4));
    case B.LAPIS_ORE: return one(B.IT_LAPIS, 4 + Math.floor(random() * 6)); // 官方掉落 4-9
    case B.DIAMOND_ORE: return one(B.IT_DIAMOND);
    case B.EMERALD_ORE: return one(B.IT_EMERALD);
    case B.SNOW: return one(B.IT_SNOWBALL, 4);
    case B.GLASS: case B.ICE: return [];
    case B.GLOWSTONE: return one(B.IT_GLOWSTONE_DUST, 2 + Math.floor(random() * 3));
    case B.BOOKSHELF: return one(B.IT_BOOK, 3);
    case B.GRAVEL: return one(random() < 0.1 ? B.IT_FLINT : B.GRAVEL);
    case B.TALL_GRASS: return tool?.kind === 'shears' ? one(id) : random() < 0.125 ? one(B.IT_SEEDS) : [];
    case B.LEAVES: return tool?.kind === 'shears' ? one(id) : random() < 0.005 ? one(B.IT_APPLE) : [];
    default: return one(B.BLOCKS[id]?.drop || 0);
  }
}
