/* R39（180 条目族）聚合模块：汇总各族 agent 模块的方块/物品/配方/纹理/碰撞数据。
 * 本模块零外部依赖（族数据自包含），供 atlas/blocktables/blocks/crafting 四挂接点消费。
 * 条目计数以 r39_families 契约为准（180 = 方块 119 + 物品 24 + 附魔 4 + 成就 21 + 生物 12）。 */
export interface FamilyBlock { id: number; def: { name: string; en: string; tiles: number[]; drop: number; hard: number } }
export interface FamilyItem { id: number; def: { name: string; en: string; kind: string; col: number; noMine?: boolean; maxStack?: number; food?: number; sat?: number; armor?: number; tough?: number; durability?: number } }
export interface FamilyTileJob { tile: number; paint: (x: number, y: number, R: () => number) => [number, number, number] | [number, number, number, number] | string }
export interface FamilyRecipe { pattern: string[]; key: Record<string, number>; out: number; n?: number }

import { TERRACOTTA_FAMILY_BLOCKS, TERRACOTTA_TILE_JOBS, TERRACOTTA_FAMILY_RECIPES, TERRACOTTA_FAMILY_SOLID } from './wonder_r39_fam_terracotta.ts';
import { GLASS_CARPET_FAMILY_BLOCKS, GLASS_CARPET_FAMILY_SOLID, GLASS_CARPET_TILE_JOBS, GLASS_CARPET_FAMILY_RECIPES } from './wonder_r39_fam_glass_carpet.ts';
import { STONE_FAMILY_BLOCKS, STONE_FAMILY_SOLID, STONE_TILE_JOBS, STONE_FAMILY_RECIPES } from './wonder_r39_fam_stone.ts';
import { DYE_FAMILY_ITEMS, MISC_FAMILY_ITEMS, ITEMS_FAMILY_RECIPES } from './wonder_r39_fam_items.ts';
import { QUARTZ_FAMILY_BLOCKS, QUARTZ_FAMILY_SOLID, QUARTZ_TILE_JOBS } from './wonder_r39_fam_quartz.ts';
import { WORLD_FAMILY_BLOCKS, WORLD_TILE_JOBS, WORLD_FAMILY_RECIPES, WORLD_FAMILY_SOLID } from './wonder_r39_fam_world.ts';

export const FAMILY_BLOCKS: FamilyBlock[] = [];
export const FAMILY_ITEMS: FamilyItem[] = [];
export const FAMILY_RECIPES: FamilyRecipe[] = [];
export const FAMILY_TILE_JOBS: FamilyTileJob[] = [];
export const FAMILY_SOLID_IDS: number[] = [];

// —— 批 1 染色族聚合（terracotta 33 + glass/carpet 32 = 65）——
FAMILY_BLOCKS.push(...TERRACOTTA_FAMILY_BLOCKS);
FAMILY_TILE_JOBS.push(...TERRACOTTA_TILE_JOBS);
FAMILY_RECIPES.push(...TERRACOTTA_FAMILY_RECIPES);
FAMILY_SOLID_IDS.push(...TERRACOTTA_FAMILY_SOLID);
FAMILY_BLOCKS.push(...GLASS_CARPET_FAMILY_BLOCKS);
FAMILY_SOLID_IDS.push(...GLASS_CARPET_FAMILY_SOLID);
FAMILY_TILE_JOBS.push(...GLASS_CARPET_TILE_JOBS);
FAMILY_RECIPES.push(...GLASS_CARPET_FAMILY_RECIPES);
// —— 批 2 方块族聚合（stone 22 + world 35 = 57，累计 122）——
FAMILY_BLOCKS.push(...STONE_FAMILY_BLOCKS);
FAMILY_SOLID_IDS.push(...STONE_FAMILY_SOLID);
FAMILY_TILE_JOBS.push(...STONE_TILE_JOBS);
FAMILY_RECIPES.push(...STONE_FAMILY_RECIPES);
FAMILY_BLOCKS.push(...WORLD_FAMILY_BLOCKS);
FAMILY_TILE_JOBS.push(...WORLD_TILE_JOBS);
FAMILY_RECIPES.push(...WORLD_FAMILY_RECIPES);
FAMILY_SOLID_IDS.push(...WORLD_FAMILY_SOLID);
// —— 批 3 物品族聚合（白染料 1 + 杂物 12 = 13）——
FAMILY_ITEMS.push(...DYE_FAMILY_ITEMS, ...MISC_FAMILY_ITEMS);
FAMILY_RECIPES.push(...ITEMS_FAMILY_RECIPES);
// —— 批 5 石英/生物补聚合（quartz 9 → 累计 131）——
FAMILY_BLOCKS.push(...QUARTZ_FAMILY_BLOCKS);
FAMILY_SOLID_IDS.push(...QUARTZ_FAMILY_SOLID);
FAMILY_TILE_JOBS.push(...QUARTZ_TILE_JOBS);
