/* 我的世界 — 网页版
 * 合成系统（Day4：3×3 形状合成网格 + 配方书）
 *  - 配方定义升级为官方语义（minecraft.wiki/w/Crafting）：
 *      shaped    = 图案配方，允许在 3×3 内任意平移 + 水平镜像（官方："They can also be
 *                  flipped horizontally, but not vertically"，不旋转）；
 *      shapeless = 无序配方，材料多重集合相等即可（如 9 锭⇄块的分解向、木板、荧石）。
 *  - 右键工作台打开 3×3（openCraftTable，interaction 接线）；E 键仍打开随身合成
 *    （openCrafting，同一面板：2×2 随身合成不做，直接提供 3×3 + 配方书，见交付报告边界）。
 *  - 结果格点击取出（每格消耗 1 件）；Shift+点击连续合成（产物总量 ≤64 上限，材料/背包空间约束）。
 *  - 配方书列出全部配方，点击自动从快捷栏摆料（不够料摆到缺为止并 toast，官方 Bedrock 行为）。
 *  - 列表区（#craftList）保留为「一键合成」入口：净效果等价于配方书摆料+取出，走
 *    craftStacksAtomic 原子扣料（强于逐格摆料的原子性，见交付报告）。
 *  - 存档安全：3×3 格里的物品不在快捷栏，逐格注册 __containerCursorSerializers
 *    （1 光标 + 8 heldOverflow 恰好 9 格，参照 enchanting.ts / anvil.ts 做法）；
 *    界面关闭时全部退回快捷栏，放不下的留在格内（经上述钩子落档，不丢）。
 * 兼容：Recipe 保留 out/n/cost 字段（lapis 契约测试与列表 UI 依赖），新增 kind/pattern/key/
 * ingredients/result 字段；matchRecipe / countCraftable / consumeGridOnce 为纯函数，node 可直跑。
 */
import { T } from './config';
import { STATION_RECIPES } from './wonders/wonder_r30_station';
import { FAMILY_RECIPES } from './content/wonder_r39_families';
import { W9_SHAPED_RECIPES, W9_SHAPELESS_RECIPES } from './wonders/wonder_r87_wave9'; // 第9波：海龟壳/狼铠/花染
import { BED, CHEST, COBBLE, REDSTONE_BLOCK, RS_TORCH, IT_REPEATER, COPPER_BLOCK, DIAMOND_BLOCK, EMERALD_BLOCK, ENCHANTING_TABLE, CRAFTING_TABLE, FURNACE, IT_LAPIS, LAPIS_BLOCK, OBSIDIAN, GOLD_BLOCK, IRON_BLOCK, TNT, COBWEB, BREWING_STAND, DOOR_WOOD, DOOR_IRON, SAND, GLASS, IT_LEAD, IT_WONDER_COMPASS, IT_AXE_G, IT_AXE_I, IT_BOW, IT_COAL, IT_COPPER_INGOT, IT_DIAMOND, IT_EMERALD, IT_FEATHER, IT_GOLD_INGOT, IT_IRON_INGOT, IT_PICK_I, IT_PICK_S, IT_PICK_W, IT_SHEARS, IT_SHOVEL_G, IT_SHOVEL_I, IT_SHOVEL_S, IT_SHOVEL_W, IT_SWORD_I, IT_SWORD_S, IT_SWORD_W, LOG, nameOf, PLANKS, STONE_BRICKS, TORCH, WOOL_WHITE, IT_STICK, IT_WHEAT, IT_BREAD, IT_STRING, IT_ARROW, IT_FLINT, IT_BOOK, IT_GLOWSTONE_DUST, GLOWSTONE, BOOKSHELF, STONE, IT_PICK_D, IT_PICK_G, IT_SWORD_D, IT_SWORD_G, IT_AXE_D, IT_SHOVEL_D, IT_LEATHER, IT_HELMET, IT_CHESTPLATE, IT_IRON_LEGGINGS, IT_IRON_BOOTS, IT_LEATHER_HELMET, IT_LEATHER_CHESTPLATE, IT_LEATHER_LEGGINGS, IT_LEATHER_BOOTS, IT_GOLD_HELMET, IT_GOLD_CHESTPLATE, IT_GOLD_LEGGINGS, IT_GOLD_BOOTS, IT_DIAMOND_HELMET, IT_DIAMOND_CHESTPLATE, IT_DIAMOND_LEGGINGS, IT_DYE_BLUE, DYE_OF_FLOWER, DYE_MIXES, durabilityFor, SUGAR_CANE, MELON, IT_SUGAR, IT_PAPER, IT_MELON_SLICE, PUMPKIN, IT_EGG, IT_CARROT, IT_PUMPKIN_PIE, IT_CAKE, IT_GOLDEN_CARROT, IT_GUNPOWDER, IT_GLASS_BOTTLE, IT_WATER_BOTTLE, IT_POTION_HEAL, IT_POTION_REGEN, IT_POTION_SPEED, IT_POTION_STRENGTH, IT_SPLASH_POISON, IT_FLESH, IT_SADDLE, IT_SHIELD, IT_MILK_BUCKET, IT_BUCKET, IT_GAPPLE, IT_APPLE, IT_PAINTING, IT_CROSSBOW, IT_TRIPWIRE_HOOK, IT_FIREWORK_ROCKET, IT_TRIDENT, IT_FLINT_AND_STEEL, IT_ENCH_GOLDEN_APPLE, IT_GOLD_NUGGET, IT_GLISTERING_MELON, IT_FIREWORK_2, IT_FIREWORK_3, IT_RABBIT_HIDE, IT_COMPASS, IT_CLOCK, IT_REDSTONE, IT_INK_SAC, IT_DYE_BLACK, TIPPED_OF_SPLASH, IT_ARMOR_STAND, IT_COMPARATOR, QUARTZ, DISPENSER, DROPPER, HOPPER, OBSERVER, RAIL_X, PRAIL_X_OFF, DRAIL_X_OFF, PLATE_STONE, IT_MINECART, GLASS_PANE, IRON_BARS, LANTERN, IT_COOKIE, IT_ENDER_EYE, IT_PEARL, IT_BLAZE_POWDER, IT_WITHER_TALISMAN, IT_NETHER_STAR, IT_SKULL_WITHER, BEACON_BLOCK, CONDUIT, SLIME_BLOCK, HONEY_BLOCK, IT_HONEY_BOTTLE, IT_ANCIENT_DEBRIS, IT_NETHERITE_SCRAP, IT_NETHERITE_INGOT, IT_SWORD_N, IT_PICK_N, IT_AXE_N, IT_SHOVEL_N, IT_HOE_N, IT_HELMET_N, IT_CHESTPLATE_N, IT_LEGGINGS_N, IT_BOOTS_N, IT_HOE_W, IT_HOE_S, IT_HOE_I, IT_HOE_G, IT_HOE_D, IT_AXE_W, IT_AXE_S, IT_SPEAR_W, IT_SPEAR_S, IT_SPEAR_I, IT_SPEAR_D, IT_SPEAR_G, IT_SPEAR_C, IT_DIAMOND_BOOTS, DAYLIGHT_SENSOR, TARGET_BLOCK, PISTON_BASE, STICKY_PISTON_BASE, IT_SLIME_BALL, SMITHING_TABLE, END_STONE, STAIRS_TILE, SLAB_TILE, WALL_TILE, END_STONE_BRICKS, TRAPPED_CHEST_BASE, LIGHT_WEIGHTED_PLATE, HEAVY_WEIGHTED_PLATE, HAY_BLOCK, IT_BOWL, IT_BEETROOT, IT_BEETROOT_SOUP, IT_MAGMA_CREAM, IT_NAUTILUS_SHELL, IT_HEART_OF_THE_SEA, CAMPFIRE,
  COBBLED_DEEPSLATE, POLISHED_DEEPSLATE, DEEPSLATE_BRICKS, DEEPSLATE_TILES, RED_SAND, RED_SANDSTONE, CUT_RED_SANDSTONE, COARSE_DIRT, BONE_BLOCK, NETHER_WART_BLOCK, DIRT, GRAVEL, IT_BONE_MEAL, IT_NETHER_WART, GEO_TRIAD_MATERIALS, geoTriadId,
  CONCRETE_POWDER_BASE, CANDLE_DYE_BASE, CARVED_PUMPKIN, JACK_O_LANTERN, extBedOf, woodLogId, WOOD_PLANK_IDS, CANDLE } from './blocks';
/* —— 遗留边界补齐（2026-11-22）：铁链 / 蜜脾 / 铁粒 / 木板三形 —— */
import { IT_CHAIN, IT_HONEYCOMB, IT_IRON_NUGGET, OAK_STRIPPED, WOOD_TRIAD_MATERIALS, woodTriadId } from './blocks';
/* —— R83 下界深化配方材料 —— */
import {
  NETHER_BRICKS, RED_NETHER_BRICKS, CHISELED_NETHER_BRICKS, NETHER_BRICK_STAIRS, NETHER_BRICK_SLAB,
  SOUL_TORCH, SOUL_LANTERN, SOUL_SAND, RESPAWN_ANCHOR_BASE, CRYING_OBSIDIAN, POLISHED_BASALT, IT_NETHER_BRICK, BASALT,
} from './blocks';
import {
  IT_RABBIT_STEW, IT_MUSHROOM_STEW, IT_SUSPICIOUS_STEW_DANDELION, IT_SUSPICIOUS_STEW_POPPY,
  IT_SUSPICIOUS_STEW_ALLIUM, IT_SUSPICIOUS_STEW_CORNFLOWER, IT_SUSPICIOUS_STEW_AZURE_BLUET,
  IT_SUSPICIOUS_STEW_OXEYE_DAISY, IT_MUSHROOM_RED, IT_MUSHROOM_BROWN, IT_DRIED_KELP, IT_COCOA_BEANS,
  IT_BAMBOO, DRIED_KELP_BLOCK, BAMBOO_BLOCK, SCAFFOLDING,
  DANDELION, POPPY, ALLIUM, CORNFLOWER, AZURE_BLUET, OXEYE_DAISY, IT_RABBIT_COOKED, IT_BAKED_POTATO,
} from './blocks'; // R85（第7波）农业作物与食物合成链
// R86 第8波：铜质装备 / 皮革马铠（锁链盔甲官方不可合成，不入配方）
import { IT_SWORD_C, IT_PICK_C, IT_AXE_C, IT_SHOVEL_C, IT_HOE_C,
  IT_COPPER_HELMET, IT_COPPER_CHESTPLATE, IT_COPPER_LEGGINGS, IT_COPPER_BOOTS, IT_HORSE_ARMOR_LEATHER } from './blocks';
// 第13波：红石基础件配方产物（活板门/栅栏/栅栏门/钟/避雷针/激活铁轨）
import {
  TRAPDOOR_WOOD_BASE, TRAPDOOR_IRON_BASE, TRAPDOOR_COPPER_BASE,
  OAK_FENCE, FENCE_GATE, BELL, LIGHTNING_ROD, ARAIL_X_OFF,
} from './blocks';
// 第14波：铜族 / 讲台 / 合成器配方产物
import {
  copperBlockId, cutCopperId, copperStairId, copperSlabId, copperWallId, copperGrateId,
  copperBulbId, copperDoorId, lecternId, crafterId,
} from './blocks';
// 第15波：梯子/告示牌/木桶/高炉/切石机/制箭台/紫水晶块/滴水石块
import {
  LADDER_BASE, SIGN_STAND, HANGING_SIGN_CEIL, BARREL, BLAST_FURNACE, STONECUTTER, FLETCHING_TABLE,
  AMETHYST_BLOCK, IT_AMETHYST_SHARD, DRIPSTONE_BLOCK, DRIPSTONE_ITEM, SMOOTH_STONE,
} from './blocks';
// 第12波：末地烛 / 紫珀块 / 末影箱（末地深化配方产物）
import { END_ROD, PURPUR, ENDER_CHEST, IT_POPPED_CHORUS_FRUIT } from './blocks';
// 第16波：考古刷子 / 重锤 / 探险家地图（官方 Cartographer 交易的项目合成近似）
import {
  IT_BRUSH, IT_MACE, IT_HEAVY_CORE, IT_OCEAN_EXPLORER_MAP, IT_WOODLAND_EXPLORER_MAP,
  IT_BREEZE_ROD, IT_DYE_GREEN,
} from './blocks';
import { dyeColorOf, isLeatherArmor, blendLeatherColor } from './armor_dye';
import { DYE_OF_COLOR, SHEEP_COLORS, WOOL_OF_COLOR } from './mobrules';
import { achvCraft } from './achievements';
import { bumpStat } from './stats';
import { slots, updateHeld, updateHotbar, drawDurability } from './inventory';
// Day4 新增辅助（3×3 格 ↔ 快捷栏）经命名空间访问：lapis 契约测试以桩替换 ./inventory，
// 命名空间导入不会因桩缺少新导出而构建失败（具名导入会），运行时也不会在顶层调用。
import * as invGrid from './inventory';
import { showToast, iconFor } from './creative';
import { keys } from './player';
import { _setMouseL, _setMouseR, lockPointer, overlayEl, releaseGameInput } from './input';
import { closePanelsInGroup, markPanelOpen } from './ui/panels';
import { sndClick } from './audio';
import { markSaveDirty } from './savedata';
import { capacityFor, craftStacksAtomic, takeOneOf } from './stack_ops';
import { bindStackPainters, drawItemStack } from './ui/gui_draw';
import { ARMOR_SLOT_COUNT, armorSlots, unequipArmor } from './armor';
import type { ItemStack } from './types';

/* ============================================================
   配方定义（官方 shaped / shapeless 语义）
============================================================ */
export type RecipeCost = readonly [type: number, count: number];
export interface Recipe {
  kind: 'shaped' | 'shapeless';
  /** 产物类型（兼容字段 = result.type；lapis 契约与列表 UI 依赖）。 */
  out: number;
  /** 产物数量（兼容字段 = result.count）。 */
  n: number;
  /** 官方语义的产物（与 out/n 同源，构建时一起算出）。 */
  result: { type: number; count: number };
  /** 材料多重集合汇总（shaped 按图案字符计数 / shapeless 按清单计数）；
   *  列表 UI、maxCraftable 与 craftStacksAtomic 消耗都用它。 */
  cost: RecipeCost[];
  /** shaped：图案（每行等宽，' ' = 空格），在 3×3 内可平移 + 水平镜像。 */
  pattern?: string[];
  /** shaped：图案字符 → 物品类型。 */
  key?: Record<string, number>;
  /** shapeless：材料类型多重集合（已排序，顺序无关）。 */
  ingredients?: number[];
  /** R41 容器返还（官方 Cake → 3 空桶 / Honey Block → 4 玻璃瓶语义）：
   *  每次合成后按清单返还「空容器」到背包（形状不变，材料消耗照常）。 */
  containers?: ReadonlyArray<RecipeCost>;
}

/** shaped 配方构造：由图案推导 cost / result，保证三种表达永不脱节。 */
function shaped(pattern: string[], key: Record<string, number>, out: number, n = 1): Recipe {
  const w = Math.max(...pattern.map(row => row.length));
  const rows = pattern.map(row => row.padEnd(w, ' '));
  const cost = new Map<number, number>();
  for (const row of rows) for (const ch of row) {
    if (ch === ' ') continue;
    const t = key[ch];
    if (t === undefined) throw new Error('shaped recipe key missing char: ' + ch);
    cost.set(t, (cost.get(t) ?? 0) + 1);
  }
  return {
    kind: 'shaped', pattern: rows, key, out, n,
    result: { type: out, count: n },
    cost: [...cost.entries()].sort((a, b) => a[0] - b[0]),
  };
}
/** shapeless 配方构造：ingredients 为多重集合（顺序无关），产出 n 个 out；containers 为容器返还清单。 */
function shapeless(ingredients: number[], out: number, n: number, containers?: ReadonlyArray<RecipeCost>): Recipe {
  const cost = new Map<number, number>();
  for (const t of ingredients) cost.set(t, (cost.get(t) ?? 0) + 1);
  return {
    kind: 'shapeless', ingredients: [...ingredients].sort((a, b) => a - b), out, n,
    result: { type: out, count: n },
    cost: [...cost.entries()].sort((a, b) => a[0] - b[0]),
    containers,
  };
}

/* —— Day9 染料配方（官方 minecraft.wiki/w/Dye 的 Crafting / Color mixing 表）——
 *  - 花 → 染料：1:1 shapeless（DYE_OF_FLOWER 6 条：虞美人→红、蒲公英→黄、绛紫花→品红、
 *    矢车菊→蓝、蓝色花美草/滨菊→淡灰）。
 *  - 青金石 → 蓝色染料：1:1 shapeless（官方 Lapis Lazuli → Blue Dye）。
 *  - 二次调和：DYE_MIXES 9 条（官方 Color mixing，各 1:1 shapeless；键 = 两染料名排序，
 *    白 = 骨粉 —— 见 mobrules 的颜色序号表）。
 *  - 染羊毛：1 染料 + 1 羊毛 → 1 对应色羊毛，16 条 shapeless（白 = 骨粉 + 白羊毛 → 白羊毛）。
 *    边界：官方允许「任意色羊毛 + 染料」都产出对应色；本批按任务口径只开放白羊毛底
 *    （16 条），其余色羊毛可由调和/花染获得后再染回白色（骨粉）闭环。 */
const FLOWER_DYE_RECIPES: Recipe[] = Object.entries(DYE_OF_FLOWER)
  .map(([blk, dye]) => shapeless([Number(blk)], dye, 1));
const DYE_MIX_RECIPES: Recipe[] = Object.entries(DYE_MIXES).map(([pair, out]) => {
  const [aName, bName] = pair.split(',');
  const a = DYE_OF_COLOR[SHEEP_COLORS.indexOf(aName)], b = DYE_OF_COLOR[SHEEP_COLORS.indexOf(bName)];
  return shapeless([a, b], out, 1);
});
const WOOL_DYE_RECIPES: Recipe[] = DYE_OF_COLOR.map((dye, c) => shapeless([dye, WOOL_WHITE], WOOL_OF_COLOR[c], 1));

/* —— 配方表：形状按官方（minecraft.wiki/w/Crafting 各条目）；
 *    产物集合与旧列表配方完全一致（硬验收：全部产物继续可合成，见契约测试）。 —— */
export const RECIPES: Recipe[] = [
  shaped(['P', 'P'], { P: PLANKS }, IT_STICK, 4),                                        // 木棍：木板竖排 ×2
  shaped(['WWW'], { W: IT_WHEAT }, IT_BREAD),                                            // 面包：小麦一横排
  // —— 食物深度（Day22；D74 起奶桶上线：蛋糕改回官方配方 牛奶×3；金胡萝卜官方金粒 → 金锭，边界保留）——
  shapeless([PUMPKIN, IT_SUGAR, IT_EGG], IT_PUMPKIN_PIE, 1),                             // 南瓜派：南瓜+糖+蛋
  // —— R79 碗 + 甜菜汤（官方 /w/Bowl、/w/Beetroot_Soup，2026-11-21 实抓）——
  // 碗：3 木板 V 形 → 4（官方 /w/Bowl 配方图）。甜菜汤：官方 1.14+ 无序配方 = 6 甜菜根 + 1 碗；
  // 饮用返还空碗走 interaction 食用通道（官方 "After eating, the empty bowl remains"）。
  // 蘑菇煲官方配方需红/棕蘑菇（本项目无蘑菇方块，配方跳过——创造/掉落来源不变，边界见 docs）。
  shaped(['P P', ' P '], { P: PLANKS }, IT_BOWL, 4),                                     // 碗：3 木板 V 形 → 4（官方）
  shapeless([IT_BEETROOT, IT_BEETROOT, IT_BEETROOT, IT_BEETROOT, IT_BEETROOT, IT_BEETROOT, IT_BOWL], IT_BEETROOT_SOUP, 1), // 甜菜汤：官方 6 甜菜根 + 碗（无序）
  shapeless([IT_WHEAT, IT_WHEAT, IT_WHEAT, IT_SUGAR, IT_MILK_BUCKET, IT_MILK_BUCKET, IT_MILK_BUCKET], IT_CAKE, 1, [[IT_BUCKET, 3]]), // 蛋糕（官方小麦×3+糖+牛奶×3，返还 3 空桶——R41 容器返还通道）
  // —— R85 农业作物与食物合成链（官方 /w/Mushroom_Stew /w/Rabbit_Stew /w/Suspicious_Stew /
  //    /w/Dried_Kelp_Block /w/Block_of_Bamboo /w/Scaffolding /w/Cookie，2026-11-21 实抓）——
  shapeless([IT_MUSHROOM_RED, IT_MUSHROOM_BROWN, IT_BOWL], IT_MUSHROOM_STEW, 1), // 蘑菇煲：红+棕蘑菇+碗（官方 shapeless）
  shapeless([IT_RABBIT_COOKED, IT_BAKED_POTATO, IT_CARROT, IT_MUSHROOM_RED, IT_BOWL], IT_RABBIT_STEW, 1), // 兔肉煲（红蘑菇）
  shapeless([IT_RABBIT_COOKED, IT_BAKED_POTATO, IT_CARROT, IT_MUSHROOM_BROWN, IT_BOWL], IT_RABBIT_STEW, 1), // 兔肉煲（棕蘑菇）
  // 谜之炖菜：碗 + 红蘑菇 + 棕蘑菇 + 花（官方任意花；项目 6 种可用花各一条，产出对应效果变体）
  shapeless([IT_BOWL, IT_MUSHROOM_RED, IT_MUSHROOM_BROWN, DANDELION], IT_SUSPICIOUS_STEW_DANDELION, 1),
  shapeless([IT_BOWL, IT_MUSHROOM_RED, IT_MUSHROOM_BROWN, POPPY], IT_SUSPICIOUS_STEW_POPPY, 1),
  shapeless([IT_BOWL, IT_MUSHROOM_RED, IT_MUSHROOM_BROWN, ALLIUM], IT_SUSPICIOUS_STEW_ALLIUM, 1),
  shapeless([IT_BOWL, IT_MUSHROOM_RED, IT_MUSHROOM_BROWN, CORNFLOWER], IT_SUSPICIOUS_STEW_CORNFLOWER, 1),
  shapeless([IT_BOWL, IT_MUSHROOM_RED, IT_MUSHROOM_BROWN, AZURE_BLUET], IT_SUSPICIOUS_STEW_AZURE_BLUET, 1),
  shapeless([IT_BOWL, IT_MUSHROOM_RED, IT_MUSHROOM_BROWN, OXEYE_DAISY], IT_SUSPICIOUS_STEW_OXEYE_DAISY, 1),
  // 干海带块 9 ⇄ 9（官方双向）；竹块 9 ⇄ 9；脚手架 6 竹 + 1 线 → 6
  shapeless([IT_DRIED_KELP, IT_DRIED_KELP, IT_DRIED_KELP, IT_DRIED_KELP, IT_DRIED_KELP, IT_DRIED_KELP, IT_DRIED_KELP, IT_DRIED_KELP, IT_DRIED_KELP], DRIED_KELP_BLOCK, 1),
  shapeless([DRIED_KELP_BLOCK], IT_DRIED_KELP, 9),
  shapeless([IT_BAMBOO, IT_BAMBOO, IT_BAMBOO, IT_BAMBOO, IT_BAMBOO, IT_BAMBOO, IT_BAMBOO, IT_BAMBOO, IT_BAMBOO], BAMBOO_BLOCK, 1),
  shapeless([BAMBOO_BLOCK], IT_BAMBOO, 9),
  shapeless([IT_BAMBOO, IT_BAMBOO, IT_BAMBOO, IT_BAMBOO, IT_BAMBOO, IT_BAMBOO, IT_STRING], SCAFFOLDING, 6),
  // 金胡萝卜（D115 官方化：金粒×8 环绕胡萝卜）/ 金粒链 / 闪烁西瓜片（官方 Glistering Melon）
  shaped(['GGG', 'GCG', 'GGG'], { G: IT_GOLD_NUGGET, C: IT_CARROT }, IT_GOLDEN_CARROT, 1),
  shapeless([IT_GOLD_INGOT], IT_GOLD_NUGGET, 9),       // 金锭 → 9 金粒（官方）
  shaped(['NNN', 'NNN', 'NNN'], { N: IT_GOLD_NUGGET }, IT_GOLD_INGOT, 1), // 9 金粒 → 金锭（官方）
  shaped(['NNN', 'NMN', 'NNN'], { N: IT_GOLD_NUGGET, M: IT_MELON_SLICE }, IT_GLISTERING_MELON, 1),
  // R7-C（D206 项目边界近似）：墨囊 → 黑染料（官方墨囊即黑色染料来源，本项目染料独立注册）
  shapeless([IT_INK_SAC], IT_DYE_BLACK, 1),
  // R6-D（D182/183）：指南针/时钟（官方 Crafting：铁/金 ×4 十字环绕红石）
  shaped([' I ', 'IRI', ' I '], { I: IT_IRON_INGOT, R: IT_REDSTONE }, IT_COMPASS, 1),
  shaped([' G ', 'GRG', ' G '], { G: IT_GOLD_INGOT, R: IT_REDSTONE }, IT_CLOCK, 1),
  // D126 烟花飞行层级（官方：火药越多飞得越久）
  shapeless([IT_PAPER, IT_GUNPOWDER, IT_GUNPOWDER], IT_FIREWORK_2, 1),
  shapeless([IT_PAPER, IT_GUNPOWDER, IT_GUNPOWDER, IT_GUNPOWDER], IT_FIREWORK_3, 1),
  // D135 兔子皮 → 皮革（官方 Rabbit Hide：4 张合成 1 皮革）
  shapeless([IT_RABBIT_HIDE, IT_RABBIT_HIDE, IT_RABBIT_HIDE, IT_RABBIT_HIDE], IT_LEATHER, 1),
  shaped(['III', 'IAI', 'III'], { I: IT_GOLD_INGOT, A: IT_APPLE }, IT_GAPPLE),           // 金苹果（D74：官方金锭×8 环 + 苹果；效果=吸收+再生，见 items effects）
  shapeless([IT_PAPER, IT_GUNPOWDER], IT_FIREWORK_ROCKET, 1),                            // 烟花火箭（D93：官方纸+火药）
  // —— 批 F（D31-34）：TNT/门/酿造台/药水链（酿造材料替代边界见 alignment）——
  shapeless([IT_GUNPOWDER, IT_GUNPOWDER, IT_GUNPOWDER, IT_GUNPOWDER, IT_GUNPOWDER, SAND, SAND, SAND, SAND], TNT, 1), // TNT：火药5+沙4（官方）
  // 第17波 营火：官方 3 木棍 + 3 原木 + 1 煤/木炭（无序）；项目无木炭物品 → 仅煤，边界见 alignment
  shapeless([IT_STICK, IT_STICK, IT_STICK, LOG, LOG, LOG, IT_COAL], CAMPFIRE, 1),
  shaped(['PP', 'PP', 'PP'], { P: PLANKS }, DOOR_WOOD, 3),                               // 木门：板6→3（官方）
  shaped(['II', 'II', 'II'], { I: IT_IRON_INGOT }, DOOR_IRON, 1),                         // 铁门：锭6→1（官方 2×3；原 2×2 与铁活板门冲突，R87 校正）
  shaped([' I ', 'CCC'], { I: IT_STICK, C: COBBLE }, BREWING_STAND, 1),                  // 酿造台（官方烈焰棒 → 木棍边界）
  shapeless([IT_BLAZE_POWDER, IT_SLIME_BALL], IT_MAGMA_CREAM, 1),                        // 第6波官方 Magma Cream：烈焰粉 + 粘液球 → 1（抗火药水材料）
  shapeless([IT_NAUTILUS_SHELL, IT_HEART_OF_THE_SEA], CONDUIT, 1),                        // 第6波官方 Conduit：鹦鹉螺壳 + 海洋之心 → 1
  shaped(['G', 'G', 'G'], { G: GLASS }, IT_GLASS_BOTTLE, 3),                             // 玻璃瓶：玻璃3→3（官方 V 形即竖排）
  // D62：药水链改由酿造台产出（brew.ts），工作台的 5 条药水快捷配方已移除（对齐官方酿造树）
  shapeless([IT_LEATHER, IT_LEATHER, IT_LEATHER], IT_SADDLE, 1),                           // 鞍（官方无合成 → 皮革×3 边界）
  shaped(['F', 'S', 'E'], { F: IT_FLINT, S: IT_STICK, E: IT_FEATHER }, IT_ARROW, 4),     // 箭：燧石/木棍/羽毛 竖排
  shaped(['PPP', 'BBB', 'PPP'], { P: PLANKS, B: IT_BOOK }, BOOKSHELF),                   // 书架：板6 + 书3
  shapeless([IT_GLOWSTONE_DUST, IT_GLOWSTONE_DUST, IT_GLOWSTONE_DUST, IT_GLOWSTONE_DUST], GLOWSTONE, 1), // 荧石：粉×4 无序
  // —— D89 弩 + 绊线钩（官方 Crossbow / Tripwire Hook 配方，2026-11 实抓 Wiki 词条）——
  // 绊线钩：铁锭/木棍/木板 竖排（matcher 按包围盒对齐，3×3 内居中与紧凑写法等价）→ 2
  shaped(['I', 'S', 'P'], { I: IT_IRON_INGOT, S: IT_STICK, P: PLANKS }, IT_TRIPWIRE_HOOK, 2),
  shaped(['SIS', 'THT', ' S '], { S: IT_STICK, I: IT_IRON_INGOT, T: IT_STRING, H: IT_TRIPWIRE_HOOK }, IT_CROSSBOW, 1), // 弩：3木棍+2线+1铁锭+1绊线钩
  shaped(['DDD', ' S ', ' S '], { D: IT_DIAMOND, S: IT_STICK }, IT_PICK_D),              // 钻石镐
  shaped(['GGG', ' S ', ' S '], { G: IT_GOLD_INGOT, S: IT_STICK }, IT_PICK_G),           // 金镐
  shaped(['D', 'D', 'S'], { D: IT_DIAMOND, S: IT_STICK }, IT_SWORD_D),                   // 钻石剑
  shaped(['G', 'G', 'S'], { G: IT_GOLD_INGOT, S: IT_STICK }, IT_SWORD_G),                // 金剑
  shaped(['DD', 'DS', ' S'], { D: IT_DIAMOND, S: IT_STICK }, IT_AXE_D),                  // 钻石斧（镜像可换边）
  shaped(['D', 'S', 'S'], { D: IT_DIAMOND, S: IT_STICK }, IT_SHOVEL_D),                  // 钻石锹
  shapeless([LOG], PLANKS, 4),                                                           // 木板：原木 1 → 4（无序）
  shaped(['PP', 'PP'], { P: PLANKS }, CRAFTING_TABLE),                                   // 工作台：2×2 木板（Day4 新增方块）
  shaped(['C', 'S'], { C: IT_COAL, S: IT_STICK }, TORCH, 4),                             // 火把：煤上棍下
  shaped(['P', 'P', 'S'], { P: PLANKS, S: IT_STICK }, IT_SWORD_W),                       // 木剑
  shaped(['PPP', ' S ', ' S '], { P: PLANKS, S: IT_STICK }, IT_PICK_W),                  // 木镐
  shaped(['C', 'C', 'S'], { C: COBBLE, S: IT_STICK }, IT_SWORD_S),                       // 石剑
  shaped(['CCC', ' S ', ' S '], { C: COBBLE, S: IT_STICK }, IT_PICK_S),                  // 石镐
  shaped(['I', 'I', 'S'], { I: IT_IRON_INGOT, S: IT_STICK }, IT_SWORD_I),                // 铁剑
  shaped(['III', ' S ', ' S '], { I: IT_IRON_INGOT, S: IT_STICK }, IT_PICK_I),           // 铁镐
  shaped(['II', 'IS', ' S'], { I: IT_IRON_INGOT, S: IT_STICK }, IT_AXE_I),               // 铁斧
  shaped(['I', 'S', 'S'], { I: IT_IRON_INGOT, S: IT_STICK }, IT_SHOVEL_I),               // 铁锹
  shaped(['III', 'III', 'III'], { I: IT_IRON_INGOT }, IRON_BLOCK),                       // 官方压缩配方：9 锭 → 铁块
  shapeless([IRON_BLOCK], IT_IRON_INGOT, 9),                                             // 铁块 ⇄ 9 锭（旧档兼容分解向）
  shaped(['GGG', 'GGG', 'GGG'], { G: IT_GOLD_INGOT }, GOLD_BLOCK),                       // 9 金锭 ⇄ 金块（双向）
  shapeless([GOLD_BLOCK], IT_GOLD_INGOT, 9),
  shaped(['DDD', 'DDD', 'DDD'], { D: IT_DIAMOND }, DIAMOND_BLOCK),                       // 9 钻石 ⇄ 钻石块（双向）
  shapeless([DIAMOND_BLOCK], IT_DIAMOND, 9),
  shaped(['CCC', 'CCC', 'CCC'], { C: IT_COPPER_INGOT }, COPPER_BLOCK),                   // 9 铜锭 ⇄ 铜块（双向）
  shapeless([COPPER_BLOCK], IT_COPPER_INGOT, 9),
  shaped(['EEE', 'EEE', 'EEE'], { E: IT_EMERALD }, EMERALD_BLOCK),                       // 9 绿宝石 ⇄ 绿宝石块（双向）
  shapeless([EMERALD_BLOCK], IT_EMERALD, 9),
  shaped(['LLL', 'LLL', 'LLL'], { L: IT_LAPIS }, LAPIS_BLOCK),                           // 9 青金石 ⇄ 青金石块（双向，官方配方）
  shapeless([LAPIS_BLOCK], IT_LAPIS, 9),
  // —— D433 红石 II：红石块 9⇄1（官方 Block of Redstone）+ 中继器（官方 3 石头 + 红石火把 + 红石粉）——
  shaped(['RRR', 'RRR', 'RRR'], { R: IT_REDSTONE }, REDSTONE_BLOCK),
  shapeless([REDSTONE_BLOCK], IT_REDSTONE, 9),
  shaped([' R ', ' T ', 'SSS'], { R: IT_REDSTONE, T: RS_TORCH, S: STONE }, IT_REPEATER, 1),
  // D434 比较器（官方 3 红石火把 + 下界石英 + 3 石头；下界石英暂缺，以石英块替代，边界见日志）
  shaped(['TTT', ' Q ', 'SSS'], { T: RS_TORCH, Q: QUARTZ, S: STONE }, IT_COMPARATOR, 1),
  // D444 发射器（官方 7 圆石 + 弓 + 红石粉）/ 投掷器（官方 7 圆石 + 红石粉）
  shaped(['CCC', 'CBC', 'CRC'], { C: COBBLE, B: IT_BOW, R: IT_REDSTONE }, DISPENSER, 1),
  shaped(['CCC', 'C C', 'CRC'], { C: COBBLE, R: IT_REDSTONE }, DROPPER, 1),
  // D448 漏斗（官方 5 铁锭 + 箱子：上排 3 铁、中排两侧铁 + 中央箱子）
  shaped(['III', 'ICI', ' I '], { I: IT_IRON_INGOT, C: CHEST }, HOPPER, 1),
  // D453 观察者（官方 6 圆石 + 2 红石粉 + 下界石英；石英块替代，边界同比较器）
  shaped(['CCC', 'RQR', 'CCC'], { C: COBBLE, R: IT_REDSTONE, Q: QUARTZ }, OBSERVER, 1),
  // D466 铁轨（官方：铁轨 6 铁 + 木棍 → 16；充能铁轨 6 金 + 木棍 + 红石粉 → 6；探测铁轨 6 铁 + 石质压力板 + 红石粉 → 6）
  shaped(['I I', 'ISI', 'I I'], { I: IT_IRON_INGOT, S: IT_STICK }, RAIL_X, 16),
  shaped(['G G', 'GSG', 'GRG'], { G: IT_GOLD_INGOT, S: IT_STICK, R: IT_REDSTONE }, PRAIL_X_OFF, 6),
  shaped(['I I', 'IPI', 'IRI'], { I: IT_IRON_INGOT, P: PLATE_STONE, R: IT_REDSTONE }, DRAIL_X_OFF, 6),
  // —— 第13波 红石基础件（官方 /w/Trapdoor /w/Fence /w/Fence_Gate /w/Bell /w/Lightning_Rod /w/Activator_Rail）——
  shaped(['PPP', 'PPP'], { P: PLANKS }, TRAPDOOR_WOOD_BASE, 2),   // 橡木活板门：6 木板 → 2
  shaped(['II', 'II'], { I: IT_IRON_INGOT }, TRAPDOOR_IRON_BASE, 1),   // 铁活板门：4 铁锭 → 1
  shaped(['CC', 'CC'], { C: IT_COPPER_INGOT }, TRAPDOOR_COPPER_BASE, 1), // 铜活板门：4 铜锭 → 1
  shaped(['PSP', 'PSP'], { P: PLANKS, S: IT_STICK }, OAK_FENCE, 3),   // 栅栏：4 木板 + 2 木棍 → 3
  shaped(['SPS', 'SPS'], { P: PLANKS, S: IT_STICK }, FENCE_GATE, 1),  // 栅栏门：2 木板 + 4 木棍 → 1
  shaped(['GG', 'GG'], { G: IT_GOLD_INGOT }, BELL, 1),               // 钟：4 金锭 → 1
  shaped(['C', 'C', 'C'], { C: IT_COPPER_INGOT }, LIGHTNING_ROD, 1), // 避雷针：3 铜锭 → 1
  shaped(['IRI', 'ISI', 'ITI'], { I: IT_IRON_INGOT, R: IT_REDSTONE, S: IT_STICK, T: RS_TORCH }, ARAIL_X_OFF, 6), // 激活铁轨：6 铁 + 红石粉 + 木棍 + 红石火把 → 6
  // D472 矿车（官方 5 铁锭 U 形 → 1）
  shaped(['I I', 'III'], { I: IT_IRON_INGOT }, IT_MINECART, 1),
  // D571 玻璃板（官方 6 玻璃 → 16）/ 铁栏杆（官方 6 铁 → 16）/ 灯笼（4 铁 + 火把）/ 曲奇（小麦替代可可豆，边界）
  shaped(['GGG', 'GGG'], { G: GLASS }, GLASS_PANE, 16),
  shaped(['I I', 'I I', 'I I'], { I: IT_IRON_INGOT }, IRON_BARS, 16), // 官方 3×3 中列空
  shaped(['I', 'T', 'I'], { I: IT_IRON_INGOT, T: TORCH }, LANTERN, 1),
  shapeless([IT_WHEAT, IT_WHEAT, IT_COCOA_BEANS], IT_COOKIE, 8), // R85 官方 Cookie：2 小麦 + 1 可可豆 → 8
  // D583 末影之眼（官方 末影珍珠 + 烈焰粉）
  shapeless([IT_PEARL, IT_BLAZE_POWDER], IT_ENDER_EYE, 1),
  shapeless([IT_COMPASS, IT_ENDER_EYE], IT_WONDER_COMPASS, 1), // R28 奇观罗盘（罗盘+末影之眼）
  // —— R29 下界合金链（官方碎片×4+金锭×4 无序；锭+钻石装备升级 9 条，锄基底第5波改为钻石锄——已补齐，对齐官方）——
  shapeless([IT_NETHERITE_SCRAP, IT_NETHERITE_SCRAP, IT_NETHERITE_SCRAP, IT_NETHERITE_SCRAP, IT_GOLD_INGOT, IT_GOLD_INGOT, IT_GOLD_INGOT, IT_GOLD_INGOT], IT_NETHERITE_INGOT, 1),
  shapeless([IT_ANCIENT_DEBRIS, IT_ANCIENT_DEBRIS, IT_ANCIENT_DEBRIS, IT_ANCIENT_DEBRIS, IT_GOLD_INGOT, IT_GOLD_INGOT, IT_GOLD_INGOT, IT_GOLD_INGOT], IT_NETHERITE_INGOT, 1), // R51 锻造台批次：残骸直炼变体（跳过碎片熔炼步的便利配方，与官方碎片链并存）
  shapeless([IT_NETHERITE_INGOT, IT_SWORD_D], IT_SWORD_N, 1),
  shapeless([IT_NETHERITE_INGOT, IT_PICK_D], IT_PICK_N, 1),
  shapeless([IT_NETHERITE_INGOT, IT_AXE_D], IT_AXE_N, 1),
  shapeless([IT_NETHERITE_INGOT, IT_SHOVEL_D], IT_SHOVEL_N, 1),
  shapeless([IT_NETHERITE_INGOT, IT_HOE_D], IT_HOE_N, 1), // 第5波：钻石锄已补齐 → 升级基底对齐官方（原木锄）
  shapeless([IT_NETHERITE_INGOT, IT_DIAMOND_HELMET], IT_HELMET_N, 1),
  shapeless([IT_NETHERITE_INGOT, IT_DIAMOND_CHESTPLATE], IT_CHESTPLATE_N, 1),
  shapeless([IT_NETHERITE_INGOT, IT_DIAMOND_LEGGINGS], IT_LEGGINGS_N, 1),
  shapeless([IT_NETHERITE_INGOT, IT_DIAMOND_BOOTS], IT_BOOTS_N, 1),
  shaped(['BSB', 'SBS', 'BSB'], { B: IT_SKULL_WITHER, S: STONE }, IT_WITHER_TALISMAN, 1), // R34 凋灵召唤符（无灵魂沙——石头近似，边界）
  shaped(['GGG', 'GSG', 'OOO'], { G: GLASS, S: IT_NETHER_STAR, O: OBSIDIAN }, BEACON_BLOCK, 1), // R35 信标：官方（下界之星+5玻璃+3黑曜石）
  // D588 锻造台（官方 4 铁 + 3 木板 → 简化 4 铁 + 2 木板）
  shaped(['I I', 'PPP'], { I: IT_IRON_INGOT, P: PLANKS }, SMITHING_TABLE, 1),
  // D613 红石 V（官方配方；木质台阶/干草捆在本项目不存在 → 分别以木板/小麦替代，边界见 docs）
  ...STATION_RECIPES.map(r => shaped(r.pattern, r.key, r.out, r.n)), // R30 村民工作站 4 条
  ...FAMILY_RECIPES.map(r => shaped(r.pattern, r.key, r.out, r.n ?? 1)), // R39 族配方（agent 数据）
  // 第9波（2026-11-21）：海龟壳 5 鳞甲头盔形 / 狼铠 6 鳞甲两横排 / 火把花→橙染料 / 瓶子草→青染料
  ...W9_SHAPED_RECIPES.map(r => shaped(r.pattern, r.key, r.out, r.n ?? 1)),
  ...W9_SHAPELESS_RECIPES.map(r => shapeless([...r.ingredients], r.out, r.n ?? 1)),
  shaped(['GGG', 'QQQ', 'PPP'], { G: GLASS, Q: QUARTZ, P: PLANKS }, DAYLIGHT_SENSOR, 1),   // 阳光探测器
  // 目标方块：官方材料 = 干草捆（Hay Bale）+ 9 红石——干草块上线前以小麦替代（D613 边界），
  // R79 干草块（HAY_BLOCK ext 961）落地后回接官方材料（产物不变，配方书/契约产物断言不受影响）。
  shaped([' R ', 'RHR', ' R '], { R: IT_REDSTONE, H: HAY_BLOCK }, TARGET_BLOCK, 1),        // 目标方块（官方干草捆 → 本项目干草块）
  // R79 快赢补丁（官方 /w/Light_Weighted_Pressure_Plate、/w/Heavy_Weighted_Pressure_Plate、
  // /w/Trapped_Chest，2026-11-21 实抓）：轻质测重板 1 金锭 → 1；重质测重板 2 铁锭横排 → 1；
  // 陷阱箱子 = 箱子 + 绊线钩 shapeless → 1（官方 16w05a 起无序）。
  shaped(['G'], { G: IT_GOLD_INGOT }, LIGHT_WEIGHTED_PLATE, 1),
  shaped(['II'], { I: IT_IRON_INGOT }, HEAVY_WEIGHTED_PLATE, 1),
  shapeless([CHEST, IT_TRIPWIRE_HOOK], TRAPPED_CHEST_BASE, 1),
  shaped(['PPP', 'CIC', 'CRC'], { P: PLANKS, C: COBBLE, I: IT_IRON_INGOT, R: IT_REDSTONE }, PISTON_BASE, 1), // 活塞
  shapeless([PISTON_BASE, IT_SLIME_BALL], STICKY_PISTON_BASE, 1),                          // 粘性活塞（官方无序）
  // R40 粘液块 / 蜂蜜块（官方 /w/Slime_Block、/w/Honey_Block 的 Crafting 表）：
  //   9 粘液球 → 1 粘液块（3×3）、1 粘液块 → 9 粘液球、4 蜂蜜瓶 → 1 蜂蜜块（2×2，2×2 网格即可）。
  //   官方另有「1 蜂蜜块 + 4 玻璃瓶 → 4 蜂蜜瓶」——R41 容器返还通道落地后收录（玻璃瓶消耗即返还，maxStack=1 逐格放置）。
  shaped(['SSS', 'SSS', 'SSS'], { S: IT_SLIME_BALL }, SLIME_BLOCK, 1),
  shapeless([SLIME_BLOCK], IT_SLIME_BALL, 9),
  // R79 干草块（官方 /w/Hay_Block：9 小麦 3×3 → 1 储方块；1 块 → 9 小麦双向）。
  shaped(['WWW', 'WWW', 'WWW'], { W: IT_WHEAT }, HAY_BLOCK, 1),
  shapeless([HAY_BLOCK], IT_WHEAT, 9),
  shaped(['HH', 'HH'], { H: IT_HONEY_BOTTLE }, HONEY_BLOCK, 1),
  shapeless([HONEY_BLOCK, IT_GLASS_BOTTLE, IT_GLASS_BOTTLE, IT_GLASS_BOTTLE, IT_GLASS_BOTTLE], IT_HONEY_BOTTLE, 4, [[IT_GLASS_BOTTLE, 4]]), // 蜂蜜块反向拆解（R41：官方 1 块 + 4 瓶 → 4 蜂蜜瓶，玻璃瓶消耗即返还）
  shaped(['P', 'S', 'S'], { P: PLANKS, S: IT_STICK }, IT_SHOVEL_W),                      // 木锹
  shaped(['C', 'S', 'S'], { C: COBBLE, S: IT_STICK }, IT_SHOVEL_S),                      // 石锹
  shaped(['G', 'S', 'S'], { G: IT_GOLD_INGOT, S: IT_STICK }, IT_SHOVEL_G),               // 金锹
  shaped(['GG', 'GS', ' S'], { G: IT_GOLD_INGOT, S: IT_STICK }, IT_AXE_G),               // 金斧
  // —— 第5波斧/锄缺失材质补全（官方 /w/Axe /w/Hoe 全五材质配方；此前缺 木斧/石斧/石·铁·金·钻锄）——
  shaped(['PP', 'PS', ' S'], { P: PLANKS, S: IT_STICK }, IT_AXE_W),                      // 木斧
  shaped(['CC', 'CS', ' S'], { C: COBBLE, S: IT_STICK }, IT_AXE_S),                      // 石斧
  shaped(['PP', ' S', ' S'], { P: PLANKS, S: IT_STICK }, IT_HOE_W),                      // 木锄（官方 Hoe：2 材料 + 右列双棍）
  shaped(['CC', ' S', ' S'], { C: COBBLE, S: IT_STICK }, IT_HOE_S),                      // 石锄
  shaped(['II', ' S', ' S'], { I: IT_IRON_INGOT, S: IT_STICK }, IT_HOE_I),               // 铁锄
  shaped(['GG', ' S', ' S'], { G: IT_GOLD_INGOT, S: IT_STICK }, IT_HOE_G),               // 金锄
  shaped(['DD', ' S', ' S'], { D: IT_DIAMOND, S: IT_STICK }, IT_HOE_D),                  // 钻石锄
  // —— 第5波 矛（官方 Mounts of Mayhem /w/Spear：材质 + 2 木棍**斜置**——斜杆武器形状，
  // 与竖排的锹 1×3 区分（官方 wiki 只给材料清单不给格位，斜置为项目口径）；镜像可合成）——
  shaped(['P  ', ' S ', '  S'], { P: PLANKS, S: IT_STICK }, IT_SPEAR_W),                 // 木矛
  shaped(['C  ', ' S ', '  S'], { C: COBBLE, S: IT_STICK }, IT_SPEAR_S),                 // 石矛
  shaped(['I  ', ' S ', '  S'], { I: IT_IRON_INGOT, S: IT_STICK }, IT_SPEAR_I),          // 铁矛
  shaped(['D  ', ' S ', '  S'], { D: IT_DIAMOND, S: IT_STICK }, IT_SPEAR_D),             // 钻石矛
  shaped(['G  ', ' S ', '  S'], { G: IT_GOLD_INGOT, S: IT_STICK }, IT_SPEAR_G),          // 金矛
  shaped(['U  ', ' S ', '  S'], { U: IT_COPPER_INGOT, S: IT_STICK }, IT_SPEAR_C),        // 铜矛（官方 Copper Spear）
  shaped([' I', 'I '], { I: IT_IRON_INGOT }, IT_SHEARS),                                 // 剪刀：两锭对角（镜像 = 两种对角都行）
  shaped(['CCC', 'C C', 'CCC'], { C: COBBLE }, FURNACE),                                 // 熔炉：圆石×8 环形
  shaped([' B ', 'DOD', 'OOO'], { B: IT_BOOK, D: IT_DIAMOND, O: OBSIDIAN }, ENCHANTING_TABLE), // 附魔台：书/钻×2/黑曜石×4
  shaped(['PPP', 'P P', 'PPP'], { P: PLANKS }, CHEST),                                   // 箱子：板×8 环形
  shaped(['WWW', 'PPP'], { W: WOOL_WHITE, P: PLANKS }, BED),                             // 床：羊毛×3 + 板×3
  shaped(['SS', 'SS'], { S: STONE }, STONE_BRICKS, 4),                                   // 石砖：石×4（2×2）
  // —— R77 建筑装饰 VII（官方口径，2026-11 minecraft.wiki 实抓）——
  // 石英砖（831 = R39 石英族既有方块「石英砖」，本项目无独立导出常量故用字面量）：
  //   4 石英块 2×2 → 4（官方 /w/Quartz_Bricks）。
  // 瓷砖（石英砖语义）三形：材料 = 母块石英砖 831（楼梯 6→4 / 台阶 3→6 / 墙 6→6，
  //   官方 /w/Stairs「six blocks result in four stairs」/ /w/Slab / /w/Wall 通用形状）。
  // 末地石砖：4 末地石 2×2 → 4（官方 /w/End_Stone_Bricks raw wikitext Output= End Stone Bricks,4）。
  // 边界：海晶石三形（942-944）无配方——官方海晶石母块 = 4 海晶碎片→1，本项目既无海晶碎片
  //   物品也无海晶石母块方块，无法落地材料链——创造库直取（R54 旗帜「无配方创造直取」先例）。
  shaped(['QQ', 'QQ'], { Q: QUARTZ }, 831, 4),                                           // 石英砖：石英块×4（2×2）
  shaped(['Q ', 'QQ', 'QQQ'], { Q: 831 }, STAIRS_TILE, 4),                               // 石英砖楼梯：6→4
  shaped(['QQQ'], { Q: 831 }, SLAB_TILE, 6),                                             // 石英砖台阶：3→6
  shaped(['QQ', 'QQ', 'QQ'], { Q: 831 }, WALL_TILE, 6),                                  // 石英砖墙：6→6
  shaped(['EE', 'EE'], { E: END_STONE }, END_STONE_BRICKS, 4),                           // 末地石砖：末地石×4（2×2）
  // —— 第14波：铜族配方（官方 /w/Block_of_Copper /w/Cut_Copper /w/Copper_Grate /
  //    /w/Copper_Bulb /w/Copper_Door，2026-11-21 抓取）——
  // 切制铜：4 铜块 2×2 → 4（四氧化阶段各一条，材料 = 对应阶段铜块）；三形 6→4 / 3→6 / 6→6。
  // 铜格栅：4 铜块 2×2 → 4（四阶段）；铜灯：3 铜块 + 1 烈焰粉 → 4（四阶段，材料对应阶段）；
  // 铜门：6 铜锭 2×3 → 3（官方；项目门无朝向，产出关态）。
  ...Array.from({ length: 4 }, (_, s) => [
    shaped(['CC', 'CC'], { C: copperBlockId(s) }, cutCopperId(s), 4),
    shaped(['C ', 'CC', 'CCC'], { C: cutCopperId(s) }, copperStairId(s), 4),
    shaped(['CCC'], { C: cutCopperId(s) }, copperSlabId(s), 6),
    shaped(['CC', 'CC', 'CC'], { C: cutCopperId(s) }, copperWallId(s), 6),
    // 铜格栅：官方材料为铜块，但与本表「4 铜块 2×2 → 4 切制铜」同形冲突（2×2 只能命中先登记
// 的切制铜）——项目口径改为 4 切制铜 2×2 → 4 格栅（保持四阶段完整、配方可达；边界见 alignment）。
    shaped(['CC', 'CC'], { C: cutCopperId(s) }, copperGrateId(s), 4),
    shapeless([copperBlockId(s), copperBlockId(s), copperBlockId(s), IT_BLAZE_POWDER], copperBulbId(s, false), 4),
  ]).flat(),
  shaped(['CC', 'CC', 'CC'], { C: IT_COPPER_INGOT }, copperDoorId(0, false), 3),
  // 讲台：官方 4 木台阶 + 1 书架（项目无木台阶物品 → 4 木板近似，shapeless）
  shapeless([PLANKS, PLANKS, PLANKS, PLANKS, BOOKSHELF], lecternId(0, false), 1),
  // 合成器：官方 5 铁锭 + 2 红石 + 2 工作台（项目 shapeless 同材料口径）
  shapeless([IT_IRON_INGOT, IT_IRON_INGOT, IT_IRON_INGOT, IT_IRON_INGOT, IT_IRON_INGOT,
    IT_REDSTONE, IT_REDSTONE, CRAFTING_TABLE, CRAFTING_TABLE], crafterId(0, false), 1),
  shaped([' IS', 'I S', ' IS'], { I: IT_STICK, S: IT_STRING }, IT_BOW),                  // 弓：弦在右列（镜像 = 弦在左）
  shaped(['WWI', 'WWW', ' W '], { W: PLANKS, I: IT_IRON_INGOT }, IT_SHIELD),             // 盾牌（D63：官方 Shield 配方 板×6 + 铁锭 1，铁在右上角）
  shapeless([IT_STRING, IT_STRING, IT_STRING, IT_STRING, IT_STRING], IT_LEAD, 1),         // 拴绳（官方 1.21.90+：线×5）
  shaped(['SSS', 'SWS', 'SSS'], { S: IT_STICK, W: WOOL_WHITE }, IT_PAINTING),             // 画（官方 Painting：木棍×8 + 任意羊毛×1；本项目取白色羊毛）
  // —— 护甲（官方配方：头盔 5 / 胸甲 8 / 护腿 7 / 靴子 4 份材料）——
  shaped(['XXX', 'X X'], { X: IT_LEATHER }, IT_LEATHER_HELMET),
  shaped(['X X', 'XXX', 'XXX'], { X: IT_LEATHER }, IT_LEATHER_CHESTPLATE),
  shaped(['XXX', 'X X', 'X X'], { X: IT_LEATHER }, IT_LEATHER_LEGGINGS),
  shaped(['X X', 'X X'], { X: IT_LEATHER }, IT_LEATHER_BOOTS),
  shaped(['XXX', 'X X'], { X: IT_IRON_INGOT }, IT_HELMET),
  shaped(['X X', 'XXX', 'XXX'], { X: IT_IRON_INGOT }, IT_CHESTPLATE),
  shaped(['XXX', 'X X', 'X X'], { X: IT_IRON_INGOT }, IT_IRON_LEGGINGS),
  shaped(['X X', 'X X'], { X: IT_IRON_INGOT }, IT_IRON_BOOTS),
  shaped(['XXX', 'X X'], { X: IT_GOLD_INGOT }, IT_GOLD_HELMET),
  shaped(['X X', 'XXX', 'XXX'], { X: IT_GOLD_INGOT }, IT_GOLD_CHESTPLATE),
  shaped(['XXX', 'X X', 'X X'], { X: IT_GOLD_INGOT }, IT_GOLD_LEGGINGS),
  shaped(['X X', 'X X'], { X: IT_GOLD_INGOT }, IT_GOLD_BOOTS),
  shaped(['XXX', 'X X'], { X: IT_DIAMOND }, IT_DIAMOND_HELMET),
  shaped(['X X', 'XXX', 'XXX'], { X: IT_DIAMOND }, IT_DIAMOND_CHESTPLATE),
  shaped(['XXX', 'X X', 'X X'], { X: IT_DIAMOND }, IT_DIAMOND_LEGGINGS),
  shaped(['X X', 'X X'], { X: IT_DIAMOND }, IT_DIAMOND_BOOTS),
  // —— Day9 染料（官方 minecraft.wiki/w/Dye）——
  ...FLOWER_DYE_RECIPES,                            // 花 → 染料（6 条 1:1）
  shapeless([IT_LAPIS], IT_DYE_BLUE, 1),            // 青金石 → 蓝色染料
  ...DYE_MIX_RECIPES,                               // 二次调和（9 条，官方 Color mixing）
  ...WOOL_DYE_RECIPES,                              // 染羊毛（16 条：染料 + 白羊毛 → 对应色）
  // —— Day8 新作物链（官方 minecraft.wiki/w/Sugar、/w/Paper、/w/Book、/w/Melon）——
  shapeless([SUGAR_CANE], IT_SUGAR, 1),             // 糖：甘蔗 1:1（官方无序配方）
  shaped(['CCC'], { C: SUGAR_CANE }, IT_PAPER, 3),  // 纸：甘蔗 3 横排 → 3（官方形状；shaped 可平移不旋转）
  shapeless([IT_PAPER, IT_PAPER, IT_PAPER, IT_LEATHER], IT_BOOK, 1), // 书：纸×3 + 皮革（官方 1.14 起 shapeless）
  shaped(['MMM', 'MMM', 'MMM'], { M: IT_MELON_SLICE }, MELON),        // 瓜片×9 → 西瓜块（官方）
  shapeless([MELON], IT_MELON_SLICE, 9),            // 西瓜块 ⇄ 9 瓜片（官方仅 New 3DS 版可逆，任务口径开放）
  // —— 第四轮批次 A（D104-108）——
  shapeless([IT_FLINT, IT_IRON_INGOT], IT_FLINT_AND_STEEL, 1), // 打火石（官方 shaped 竖排燧石/铁锭，本项目无序等价）
  shaped(['GGG', 'GAG', 'GGG'], { G: GOLD_BLOCK, A: IT_GAPPLE }, IT_ENCH_GOLDEN_APPLE, 1), // 附魔金苹果：金块×8 环绕金苹果（官方）
  // 药水箭 ×16（Bedrock 口径：箭 + 对应喷溅药水 → 8 支；Java 官方用滞留药水，本项目无滞留，边界见 alignment）
  ...TIPPED_OF_SPLASH.map(([splash, tipped]) => shapeless([IT_ARROW, splash], tipped, 8)),
  shapeless([IT_STICK, IT_STICK, IT_STICK, IT_STICK, IT_STICK, IT_STICK, STONE], IT_ARMOR_STAND, 1), // R14-A 官方 Armor Stand 配方近似（无石台阶边界）
  // —— R81 地质方块批量（官方口径，2026-11 minecraft.wiki 实抓）——
  // 深板岩链：深板岩圆石 2×2 → 4 磨制深板岩 → 4 深板岩砖 → 4 深板岩瓦
  //（官方 /w/Polished_Deepslate /w/Deepslate_Bricks /w/Deepslate_Tiles 各 2×2 → 4）。
  // 深板岩本体无配方（挖掘掉圆石——BLOCKS[DEEPSLATE].drop）；圆石熔炼回深板岩（furnace SMELTS）。
  shaped(['CC', 'CC'], { C: COBBLED_DEEPSLATE }, POLISHED_DEEPSLATE, 4),
  shaped(['CC', 'CC'], { C: POLISHED_DEEPSLATE }, DEEPSLATE_BRICKS, 4),
  shaped(['CC', 'CC'], { C: DEEPSLATE_BRICKS }, DEEPSLATE_TILES, 4),
  // 红砂岩：4 红沙 2×2 → 1（官方 /w/Red_Sandstone）+ 红砂岩 2×2 → 4 切制红砂岩（官方 cut 变体）；
  // 平滑红砂岩走熔炼（furnace SMELTS，官方 smelting 红砂岩 → 平滑红砂岩）。
  shaped(['RR', 'RR'], { R: RED_SAND }, RED_SANDSTONE, 1),
  shaped(['RR', 'RR'], { R: RED_SANDSTONE }, CUT_RED_SANDSTONE, 4),
  // 砂土：官方 2 泥土 + 2 砂砾（2×2 任意排列）→ 4（shapeless 多重集合等价）。
  shapeless([DIRT, DIRT, GRAVEL, GRAVEL], COARSE_DIRT, 4),
  // 骨块：官方 6 骨粉（2×3）→ 1 / 1 → 9 骨粉（双向）。
  shaped(['BB', 'BB', 'BB'], { B: IT_BONE_MEAL }, BONE_BLOCK, 1),
  shapeless([BONE_BLOCK], IT_BONE_MEAL, 9),
  // 下界疣块：官方 2×2 下界疣 → 1 / 1 → 4（双向）。诡异疣块无材料链（无诡异疣物品）——创造直取。
  shaped(['WW', 'WW'], { W: IT_NETHER_WART }, NETHER_WART_BLOCK, 1),
  shapeless([NETHER_WART_BLOCK], IT_NETHER_WART, 4),
  // R81 三形大补齐 57 条（官方 Stairs 6→4 / Slab 3→6 / Wall 6→6 通用形状；材料 = 各母块，
  // 表驱动 GEO_TRIAD_MATERIALS × 3 形——海晶石砖/暗海晶石母块同 R77 海晶石三形边界：官方母块
  // 需海晶碎片，项目无碎片物品 → 母块本体创造直取（本批已注册本体），三形以母块为材料落地）。
  ...GEO_TRIAD_MATERIALS.map((mat, m) => shaped(['Q ', 'QQ', 'QQQ'], { Q: mat }, geoTriadId(m, 0), 4)),
  ...GEO_TRIAD_MATERIALS.map((mat, m) => shaped(['QQQ'], { Q: mat }, geoTriadId(m, 1), 6)),
  ...GEO_TRIAD_MATERIALS.map((mat, m) => shaped(['QQ', 'QQ', 'QQ'], { Q: mat }, geoTriadId(m, 2), 6)),
  // —— R82（第4波）染色装饰与木族批量（官方口径，2026-11 minecraft.wiki）——
  // 混凝土粉末 ×16：4 沙 + 4 砂砾 + 1 染料 → 8 粉末（官方 /w/Concrete_Powder 无序；混凝土 =
  //   粉末遇水固化——interaction 放置 + fluid 水扩散两通道，无配方）。
  ...DYE_OF_COLOR.map((dye) => shapeless([SAND, SAND, SAND, SAND, GRAVEL, GRAVEL, GRAVEL, GRAVEL, dye], CONCRETE_POWDER_BASE + DYE_OF_COLOR.indexOf(dye), 8)),
  // 蜡烛基础配方（官方 /w/Candle：蜜脾 + 线 竖排 S/H → 1）；下方染色蜡烛 16 条以 CANDLE 为基。
  shaped(['S', 'H'], { S: IT_STRING, H: IT_HONEYCOMB }, CANDLE, 1),
  // 染色蜡烛 ×16：蜡烛 + 染料 → 对应色（官方 /w/Candle 染色；u8 CANDLE 为未染色本体）。
  ...DYE_OF_COLOR.map((dye) => shapeless([CANDLE, dye], CANDLE_DYE_BASE + DYE_OF_COLOR.indexOf(dye), 1)),
  // 染色床 ×16：任意床 + 染料 → 对应色床（官方 /w/Bed「Any bed + dye」；u8 红床为基底）。
  ...DYE_OF_COLOR.map((dye) => shapeless([BED, dye], extBedOf(0, false, DYE_OF_COLOR.indexOf(dye)), 1)),
  // 六木材族木板 ×6：原木 1 → 4 木板（官方 Log→Planks；与既有橡木同型）。去皮原木 = 斧右键
  //   剥皮（interaction），无配方；木板三形在本批以 1702-1722 第二段落地（橡木 + 六族）。
  ...WOOD_PLANK_IDS.map((planks, f) => shapeless([woodLogId(f)], planks, 4)),
  // 木板三形配方：楼梯 6→4 / 台阶 3→6（官方形状）。木墙官方不存在，且任意 6 木板配方
//   都会与木门 shaped(['PP','PP','PP']) / 木活板门 shaped(['PPP','PPP']) 在无标签匹配器下
//   产生同一输入歧义（crafting.ts:208/270），故木墙仅注册方块（创造库/渲染/碰撞），不伪造配方。
  ...WOOD_TRIAD_MATERIALS.map((mat, m) => shaped(['Q ', 'QQ', 'QQQ'], { Q: mat }, woodTriadId(m, 0), 4)),
  ...WOOD_TRIAD_MATERIALS.map((mat, m) => shaped(['QQQ'], { Q: mat }, woodTriadId(m, 1), 6)),
  // 铁链（官方 /w/Chain：2 铁粒 + 1 铁锭 竖排 → 1）+ 铁粒 ⇄ 铁锭官方双向。
  shaped(['N', 'I', 'N'], { N: IT_IRON_NUGGET, I: IT_IRON_INGOT }, IT_CHAIN, 1),
  shapeless([IT_IRON_INGOT], IT_IRON_NUGGET, 9),
  shaped(['NNN', 'NNN', 'NNN'], { N: IT_IRON_NUGGET }, IT_IRON_INGOT, 1),
  // 南瓜灯：雕刻南瓜 + 火把 → 1（官方 /w/Jack_o%27Lantern 无序；雕刻南瓜 = 剪刀右键南瓜）。
  shapeless([CARVED_PUMPKIN, TORCH], JACK_O_LANTERN, 1),
  // —— R86 第8波「驯服、骑乘与装备扩展」：铜质装备 + 皮革马铠 ——
  // 铜质工具：官方 Copper Age 配方与其他材质同型（剑 2 锭 + 木棍竖排、镐 3+2、斧 3 L 形 + 2、锹 1+2、锄 2+2）。
  shaped(['C', 'C', 'S'], { C: IT_COPPER_INGOT, S: IT_STICK }, IT_SWORD_C, 1),
  shaped(['CCC', ' S ', ' S '], { C: IT_COPPER_INGOT, S: IT_STICK }, IT_PICK_C, 1),
  shaped(['CC', 'CS', ' S'], { C: IT_COPPER_INGOT, S: IT_STICK }, IT_AXE_C, 1),
  shaped(['C', 'S', 'S'], { C: IT_COPPER_INGOT, S: IT_STICK }, IT_SHOVEL_C, 1),
  shaped(['CC', ' S', ' S'], { C: IT_COPPER_INGOT, S: IT_STICK }, IT_HOE_C, 1),
  // 铜质护甲：官方 5/8/7/4 锭（与铁/金/钻石同型）。
  shaped(['CCC', 'C C'], { C: IT_COPPER_INGOT }, IT_COPPER_HELMET, 1),
  shaped(['C C', 'CCC', 'CCC'], { C: IT_COPPER_INGOT }, IT_COPPER_CHESTPLATE, 1),
  shaped(['CCC', 'C C', 'C C'], { C: IT_COPPER_INGOT }, IT_COPPER_LEGGINGS, 1),
  shaped(['C C', 'C C'], { C: IT_COPPER_INGOT }, IT_COPPER_BOOTS, 1),
  // 皮革马铠：官方 Java 不可合成；Bedrock 版 7 皮革「U 形」配方（项目取 Bedrock 口径落地，
  // 其余材质马铠保持战利品/创造来源——官方同样不可合成）。
  shaped(['L L', 'LLL', 'L L'], { L: IT_LEATHER }, IT_HORSE_ARMOR_LEATHER, 1),
  // —— R83 下界深化（官方 /w/Nether_Bricks /w/Red_Nether_Bricks /w/Nether_Brick_Stairs /
  //    /w/Nether_Brick_Slab /w/Soul_Torch /w/Soul_Lantern /w/Respawn_Anchor /w/Polished_Basalt）——
  shaped(['NN', 'NN'], { N: IT_NETHER_BRICK }, NETHER_BRICKS, 1),                              // 4 下界砖 → 1
  shapeless([NETHER_BRICKS, NETHER_BRICKS, IT_NETHER_WART, IT_NETHER_WART], RED_NETHER_BRICKS, 1), // 官方无序 2+2
  shapeless([NETHER_BRICK_SLAB, NETHER_BRICK_SLAB], CHISELED_NETHER_BRICKS, 1),                // 官方 2 台阶 → 錾制
  shaped(['N  ', 'NN ', 'NNN'], { N: NETHER_BRICKS }, NETHER_BRICK_STAIRS, 4),                 // 官方 6 → 4
  shaped(['NNN'], { N: NETHER_BRICKS }, NETHER_BRICK_SLAB, 6),                                 // 官方 3 → 6
  shapeless([IT_COAL, IT_STICK, SOUL_SAND], SOUL_TORCH, 4),                                    // 官方 1 煤/炭 + 1 木棍 + 1 灵魂沙/土 → 4
  shapeless([IT_IRON_INGOT, SOUL_TORCH], SOUL_LANTERN, 1),                                     // 官方 8 铁粒 + 灵魂火把（本项目无铁粒 → 1 铁锭近似）
  shaped(['CGC', 'GCG', 'CCC'], { C: CRYING_OBSIDIAN, G: GLOWSTONE }, RESPAWN_ANCHOR_BASE, 1),  // 官方 6 哭泣黑曜石 + 3 荧石
  shaped(['BB', 'BB'], { B: BASALT }, POLISHED_BASALT, 4),                                     // 官方 2×2 → 4
  // —— 第15波 交互方块与生长系（官方 /w/Ladder /w/Sign /w/Barrel /w/Blast_Furnace /
  //    /w/Stonecutter /w/Fletching_Table /w/Block_of_Amethyst /w/Dripstone_Block）——
  shaped(['S S', 'SSS', 'S S'], { S: IT_STICK }, LADDER_BASE, 3),                              // 梯子：7 木棍 → 3
  shaped(['PPP', 'PPP', ' S '], { P: PLANKS, S: IT_STICK }, SIGN_STAND, 3),                    // 告示牌：6 木板 + 木棍 → 3
  // 悬挂式告示牌（官方 /w/Hanging_Sign：6 去皮原木 + 2 铁链 → 6；项目单一方块，取去皮橡木口径）。
  shaped(['X X', '###', '###'], { X: IT_CHAIN, '#': OAK_STRIPPED }, HANGING_SIGN_CEIL, 6),
  // 木桶官方 6 木板 + 2 木台阶（木板三形落地后恢复官方材料；项目无标签，取橡木口径）。
  shaped(['PSP', 'P P', 'PSP'], { P: PLANKS, S: woodTriadId(0, 1) }, BARREL, 1),
  shaped(['III', 'ISI', 'SFS'], { I: IT_IRON_INGOT, S: SMOOTH_STONE, F: FURNACE }, BLAST_FURNACE, 1), // 5 铁锭 + 2 平滑石 + 熔炉
  shaped([' I ', 'SSS'], { I: IT_IRON_INGOT, S: STONE }, STONECUTTER, 1),                      // 切石机：铁锭 + 3 石头
  shaped(['PP', 'PP', 'FF'], { P: PLANKS, F: IT_FLINT }, FLETCHING_TABLE, 1),                   // 制箭台：4 木板 + 2 燧石
  shaped(['SS', 'SS'], { S: IT_AMETHYST_SHARD }, AMETHYST_BLOCK, 1),                           // 紫水晶块：4 碎片 2×2
  shaped(['DD', 'DD'], { D: DRIPSTONE_ITEM }, DRIPSTONE_BLOCK, 1),                             // 滴水石块：4 石锥 2×2
  // —— 第12波 末地深化（官方 /w/End_Rod /w/Purpur_Block /w/Ender_Chest）——
  // 末地烛官方 1 烈焰棒 + 1 爆裂紫颂果 → 4；项目无烈焰棒物品（烈焰人只掉粉）→ 1 烈焰粉近似（边界）。
  shapeless([IT_BLAZE_POWDER, IT_POPPED_CHORUS_FRUIT], END_ROD, 4),
  shapeless([IT_POPPED_CHORUS_FRUIT, IT_POPPED_CHORUS_FRUIT, IT_POPPED_CHORUS_FRUIT, IT_POPPED_CHORUS_FRUIT], PURPUR, 4), // 官方 4 → 4
  shaped(['OOO', 'OEO', 'OOO'], { O: OBSIDIAN, E: IT_ENDER_EYE }, ENDER_CHEST, 1),             // 末影箱：8 黑曜石 + 末影之眼
  // —— 第16波（2026-11-21）探索 / 考古 / 重锤（官方 /w/Brush /w/Mace /w/Explorer_Map）——
  shapeless([IT_FEATHER, IT_COPPER_INGOT, IT_STICK], IT_BRUSH, 1),                    // 刷子：羽毛 + 铜锭 + 木棍
  shapeless([IT_HEAVY_CORE, IT_BREEZE_ROD], IT_MACE, 1),                              // 重锤：重核 + 旋风棒
  // 探险家地图：官方为制图师交易（项目无制图师专属交易行），按「纸×6 + 指南针 + 染料×2」项目口径合成
  //（shapeless 上限 9 格）；海洋=蓝色染料 / 林地=绿色染料，两条材料不同、互不遮挡（边界见 alignment）。
  shapeless([IT_PAPER, IT_PAPER, IT_PAPER, IT_PAPER, IT_PAPER, IT_PAPER, IT_COMPASS, IT_DYE_BLUE, IT_DYE_BLUE], IT_OCEAN_EXPLORER_MAP, 1),
  shapeless([IT_PAPER, IT_PAPER, IT_PAPER, IT_PAPER, IT_PAPER, IT_PAPER, IT_COMPASS, IT_DYE_GREEN, IT_DYE_GREEN], IT_WOODLAND_EXPLORER_MAP, 1),
];

/* ============================================================
   匹配器（纯函数，node 可直跑）
   shaped：网格非空格的包围盒与图案尺寸一致 + 逐格类型相等（原图案或水平镜像）；
           即官方「图案可上下左右平移 + 水平镜像、不旋转」的语义。
   shapeless：非空格类型的多重集合与 ingredients 相等（顺序无关）。
   匹配只看物品类型，不看堆叠数 / 耐久 / 附魔。
============================================================ */
export interface RecipeMatch { recipe: Recipe; out: ItemStack }

function typesOf(grid: readonly (ItemStack | null)[]): Array<number | null> {
  const types: Array<number | null> = [];
  for (let i = 0; i < 9; i++) {
    const s = grid[i];
    types.push(s && s.count > 0 ? s.type : null);
  }
  return types;
}
/** 图案（可镜像后）从 (r0,c0) 起逐格与网格类型比对（' ' 要求空格）。 */
function patternFits(pat: string[], key: Record<string, number>, types: Array<number | null>, r0: number, c0: number): boolean {
  for (let i = 0; i < pat.length; i++) for (let j = 0; j < pat[i].length; j++) {
    const ch = pat[i][j];
    const want = ch === ' ' ? null : key[ch];
    if (types[(r0 + i) * 3 + (c0 + j)] !== want) return false;
  }
  return true;
}
/** 水平镜像（官方允许左右翻转，不允许上下翻转/旋转）。 */
function mirrorPattern(pat: string[]): string[] {
  return pat.map(row => row.split('').reverse().join(''));
}
/** 产物堆（工具新带满耐久由 returnStackToHotbar/addStackAtomic 入栏语义保持一致）。 */
function freshOutput(type: number, count: number): ItemStack {
  const dur = durabilityFor(type);
  return dur > 0 ? { type, count, dur } : { type, count };
}

/* —— R86 官方皮革盔甲染色（crafting_special_armordye）：1 件皮革盔甲 + 1–8 染料 → 同款染色盔甲。
 * 颜色 = 已有自定义色（若有）+ 各染料色逐通道平均（armor_dye.blendLeatherColor）；
 * 产物继承原件的耐久/附魔/自定义名/累积惩罚（官方合成结果保留这些组件）。
 * 这是「动态产物」配方（tint 随网格变化），因此不进 RECIPES 表、也不进配方书；
 * 由 matchRecipe 前置匹配，消耗规则与普通 shapeless 相同（每格 -1）。 */
function matchArmorDye(grid: readonly (ItemStack | null)[]): RecipeMatch | null {
  let armor: ItemStack | null = null;
  const dyeTypes: number[] = [];
  let slotsUsed = 0;
  for (const s of grid) {
    if (!s || s.count <= 0) continue;
    slotsUsed++;
    if (isLeatherArmor(s.type) && !armor) { armor = s; continue; }
    if (dyeColorOf(s.type) >= 0) { dyeTypes.push(s.type); continue; }
    return null; // 混入非染料物品 → 不构成染色配方
  }
  if (!armor || dyeTypes.length < 1 || dyeTypes.length > 8 || slotsUsed !== dyeTypes.length + 1) return null;
  const tint = blendLeatherColor(armor.tint ?? null, dyeTypes.map(dyeColorOf));
  const cost: RecipeCost[] = [[armor.type, 1]];
  for (const t of dyeTypes) {
    const hit = cost.find(c => c[0] === t);
    if (hit) (hit as [number, number])[1]++; else cost.push([t, 1]);
  }
  cost.sort((a, b) => a[0] - b[0]);
  const recipe: Recipe = {
    kind: 'shapeless', out: armor.type, n: 1,
    result: { type: armor.type, count: 1 },
    cost,
    ingredients: [armor.type, ...dyeTypes].sort((a, b) => a - b),
  };
  const out: ItemStack = { type: armor.type, count: 1, tint };
  if (armor.dur !== undefined) out.dur = armor.dur;
  if (armor.ench && armor.ench.length) out.ench = armor.ench.slice();
  if (armor.name !== undefined) out.name = armor.name;
  if (armor.pw !== undefined) out.pw = armor.pw;
  return { recipe, out };
}

/** 匹配 3×3 网格（ItemStack|null ×9，空格 = null）→ 命中配方与产物，未命中返回 null。 */
export function matchRecipe(grid: readonly (ItemStack | null)[]): RecipeMatch | null {
  const dyeMatch = matchArmorDye(grid); // R86 皮革染色（动态 tint 产物，优先于固定配方）
  if (dyeMatch) return dyeMatch;
  const types = typesOf(grid);
  // 非空格包围盒（shaped 平移 = 图案与包围盒对齐比较）
  let minR = 3, maxR = -1, minC = 3, maxC = -1;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    if (types[r * 3 + c] !== null) {
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
      if (c < minC) minC = c;
      if (c > maxC) maxC = c;
    }
  }
  const have: number[] = [];
  for (const t of types) if (t !== null) have.push(t);
  have.sort((a, b) => a - b);
  for (const r of RECIPES) {
    if (r.kind === 'shapeless') {
      const want = r.ingredients!;
      if (want.length === have.length && want.every((v, i) => v === have[i])) {
        return { recipe: r, out: freshOutput(r.out, r.n) };
      }
    } else {
      if (maxR < 0) continue; // 空网格不匹配 shaped
      const pat = r.pattern!;
      const h = pat.length, w = pat[0].length;
      if (maxR - minR + 1 !== h || maxC - minC + 1 !== w) continue;
      const key = r.key!;
      if (patternFits(pat, key, types, minR, minC) || patternFits(mirrorPattern(pat), key, types, minR, minC)) {
        return { recipe: r, out: freshOutput(r.out, r.n) };
      }
    }
  }
  return null;
}
/** 纯函数：按「每格 -1」消耗规则合成一次；无匹配时不动网格并返回 false。 */
export function consumeGridOnce(grid: Array<ItemStack | null>): boolean {
  if (!matchRecipe(grid)) return false;
  for (let i = 0; i < 9; i++) {
    const s = grid[i];
    if (!s) continue;
    s.count--;
    if (s.count <= 0) grid[i] = null;
  }
  return true;
}
/** 纯函数：当前网格的材料按每格 -1 最多能连续合成几次（limit = 产物总量上限，Shift 合成用 64）。 */
export function countCraftable(grid: readonly (ItemStack | null)[], limit = 64): number {
  const sim: Array<ItemStack | null> = [];
  for (let i = 0; i < 9; i++) {
    const s = grid[i];
    sim.push(s ? { type: s.type, count: s.count } : null);
  }
  const n = matchRecipe(sim)?.out.count ?? 0;
  if (n <= 0) return 0;
  let times = 0;
  while ((times + 1) * n <= limit && matchRecipe(sim)) {
    times++;
    for (let i = 0; i < 9; i++) {
      const s = sim[i];
      if (!s) continue;
      s.count--;
      if (s.count <= 0) sim[i] = null;
    }
  }
  return times;
}

const panel = document.getElementById('craftPanel') as HTMLElement;
const listEl = document.getElementById('craftList') as HTMLElement;
const armorRowEl = document.getElementById('armorSlots') as HTMLElement;
const gridEl = document.getElementById('craftGrid3') as HTMLElement;
const resultSlotEl = document.getElementById('craftResultSlot') as HTMLElement;
const bookEl = document.getElementById('recipeBook') as HTMLElement;
let bookQuery = ''; // D138 配方书搜索词（跨开关界面保持）
const titleEl = document.getElementById('craftTitleEl') as HTMLElement;
const hintEl = document.getElementById('craftHintEl') as HTMLElement;
if (!panel || !listEl || !armorRowEl || !gridEl || !resultSlotEl || !bookEl || !titleEl || !hintEl) {
  throw new Error('Missing crafting UI elements');
}
export let isCraftOpen = false;
/** 工作台模式（右键打开）锚点；E 键随身模式为 null（仅影响标题/提示文案，2×2 随身合成不做）。 */
let tablePos: { x: number; y: number; z: number } | null = null;

/* —— 3×3 工作格（不属于快捷栏；存档经下方逐格光标序列化钩子落档）—— */
const grid3: Array<ItemStack | null> = new Array<ItemStack | null>(9).fill(null);
// 存档钩子：1 个 cursorStack + 8 个 heldOverflow 恰好容纳 9 格（save.ts 的收集规则）。
const cursorHooks = globalThis.__containerCursorSerializers || (globalThis.__containerCursorSerializers = []);
for (let i = 0; i < 9; i++) {
  const idx = i;
  cursorHooks.push(() => {
    const s = grid3[idx];
    return s ? { type: s.type, count: s.count, dur: s.dur, ench: s.ench ? s.ench.slice() : undefined } : null;
  });
}

/* ============================================================
   装备槽（护甲）：4 个格子，点击把护甲脱回快捷栏。
   穿装备走「手持护甲右键」（interaction.tryPlace），这里只负责查看与脱下。
============================================================ */
const ARMOR_SLOT_HINT = ['armorHelmet', 'armorChestplate', 'armorLeggings', 'armorBoots'];
const ARMOR_SLOT_GHOST = [IT_HELMET, IT_CHESTPLATE, IT_IRON_LEGGINGS, IT_IRON_BOOTS]; // 空槽剪影
const armorSlotEls: Array<{ el: HTMLDivElement; cv: HTMLCanvasElement }> = [];
for (let i = 0; i < ARMOR_SLOT_COUNT; i++) {
  const d = document.createElement('div');
  d.className = 'armorSlot';
  d.setAttribute('role', 'button');
  d.tabIndex = 0;
  const cv = document.createElement('canvas');
  cv.width = 48; cv.height = 48;
  d.appendChild(cv);
  d.addEventListener('click', () => unequipToHotbar(i));
  d.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); unequipToHotbar(i); } });
  armorRowEl.appendChild(d);
  armorSlotEls.push({ el: d, cv });
}
function unequipToHotbar(i: number) {
  const stack = armorSlots[i];
  if (!stack) return;
  const free = slots.findIndex(s => !s);
  if (free < 0) { showToast(T('craftNo')); return; }
  unequipArmor(i);
  slots[free] = stack;
  showToast(T('armorUnequip').replace('{0}', nameOf(stack.type)));
  sndClick();
  markSaveDirty();
  updateHotbar(); updateHeld();
  renderArmorSlots();
}
export function renderArmorSlots() {
  for (let i = 0; i < ARMOR_SLOT_COUNT; i++) {
    const { el, cv } = armorSlotEls[i];
    const s = armorSlots[i];
    const g = cv.getContext('2d');
    if (!g) continue;
    g.clearRect(0, 0, 48, 48);
    el.classList.toggle('empty', !s);
    el.dataset.hint = T(ARMOR_SLOT_HINT[i]);
    el.title = s ? nameOf(s.type) : T(ARMOR_SLOT_HINT[i]);
    el.setAttribute('aria-label', el.title);
    if (s) {
      g.imageSmoothingEnabled = false; g.drawImage(iconFor(s.type, s.tint), 0, 0); // R86 染色皮革按 tint
      // 护甲耐久条（与快捷栏同一套绘制）
      if (s.dur !== undefined) {
        const maxDur = durabilityFor(s.type);
        if (maxDur > 0 && s.dur < maxDur) drawDurability(g, s.dur / maxDur);
      }
    } else {
      // 空格画对应部位的半透明剪影（Minecraft 装备槽的观感），替代此前的「头/胸/腿/脚」文字
      g.imageSmoothingEnabled = false;
      g.globalAlpha = 0.32;
      g.drawImage(iconFor(ARMOR_SLOT_GHOST[i]), 0, 0);
      g.globalAlpha = 1;
    }
  }
}

/* ============================================================
   3×3 工作格 UI：左键点击 = 与快捷栏选中格整堆交换（最简方案，见交付报告）
============================================================ */
const gridSlots: Array<{ el: HTMLDivElement; cv: HTMLCanvasElement }> = [];
for (let i = 0; i < 9; i++) {
  const d = document.createElement('div');
  d.className = 'workSlot';
  d.setAttribute('role', 'button');
  d.tabIndex = 0;
  const cv = document.createElement('canvas');
  cv.width = 48; cv.height = 48;
  d.appendChild(cv);
  d.addEventListener('click', () => gridClick(i));
  d.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); gridClick(i); } });
  gridEl.appendChild(d);
  gridSlots.push({ el: d, cv });
}
const resultCv = document.createElement('canvas');
resultCv.width = 48; resultCv.height = 48;
resultSlotEl.appendChild(resultCv);

/** 格内堆绘制（共享 48×48：图标 + 耐久条 + 右上角数量）。 */
bindStackPainters({ icon: iconFor, durability: drawDurability });
function renderGrid() {
  for (let i = 0; i < 9; i++) {
    drawItemStack(gridSlots[i].cv, grid3[i]);
    const s = grid3[i];
    gridSlots[i].el.title = s ? nameOf(s.type) + (s.count > 1 ? ' ×' + s.count : '') : '';
  }
}
/* —— 2×2 / 3×3 工作格 ——
 * Minecraft 的随身合成是 2×2（背包内），只有工作台才是 3×3。此前 E 打开也铺 3×3，
 * 和玩家习惯不一致，也让「合成」面板看起来像工作台。这里用显示/占位切换实现两种规格：
 * 2×2 使用 3×3 数组的 [0,1,3,4] 四格（左上角窗口），其余 5 格隐藏。
 * 切到 2×2 前先把隐藏格里的材料退回快捷栏；退不下（背包满）就保持 3×3 可见，
 * 绝不让物品留在隐藏格里变成「看不见也拿不回」。 */
let gridSpan: 2 | 3 = 3;
const SPAN2_CELLS = [0, 1, 3, 4];
const isCellActive = (i: number) => gridSpan === 3 || SPAN2_CELLS.includes(i);
function setGridSpan(span: 2 | 3): boolean {
  if (span === 2) {
    for (let i = 0; i < 9; i++) {
      if (SPAN2_CELLS.includes(i)) continue;
      const s = grid3[i];
      if (!s) continue;
      const free = slots.findIndex(v => !v);
      if (free < 0) return false; // 背包满：保持在 3×3，材料仍然可见可取
      slots[free] = s;
      grid3[i] = null;
    }
  }
  gridSpan = span;
  panel.dataset.span = String(span); // 供 menus.ts 切语言时刷新提示（避免 menus→crafting 的循环依赖）
  for (let i = 0; i < 9; i++) gridSlots[i].el.style.display = isCellActive(i) ? '' : 'none';
  gridEl.style.gridTemplateColumns = `repeat(${span}, var(--ui-slot))`;
  updateHotbar();
  return true;
}
/** 结果格 = matchRecipe(grid3) 的实时视图；返回当前匹配（供点击处理复用）。 */
function renderResult(): RecipeMatch | null {
  const m = matchRecipe(grid3);
  drawItemStack(resultCv, m ? m.out : null);
  resultSlotEl.classList.toggle('no', !m);
  resultSlotEl.title = m ? nameOf(m.out.type) + (m.out.count > 1 ? ' ×' + m.out.count : '') : '';
  resultSlotEl.setAttribute('aria-label', resultSlotEl.title);
  return m;
}
function gridClick(i: number) {
  if (!isCraftOpen) return;
  if (!isCellActive(i)) return; // 2×2 模式下隐藏格不可放料
  invGrid.swapSelectedWith(grid3, i); // 左键整堆交换（含 HUD 刷新与存档标记）
  renderGrid();
  renderResult();
}

/* —— 结果格取出 —— */
const SHIFT_CRAFT_LIMIT = 64; // Shift 连续合成的产物总量上限（官方无上限；本项目简化为一次一叠）
function takeResult(shift = false) {
  if (!isCraftOpen) return;
  const m = matchRecipe(grid3);
  if (!m) {
    if (grid3.some(s => s)) showToast(T('craftShapeNo')); // 有料但形状不对
    return;
  }
  const n = m.out.count;
  let times = 1;
  if (shift) {
    const byRoom = Math.floor(capacityFor(slots, m.out.type) / n);
    // R41 容器返还：Shift 连续合成的次数还受「返还容器放得下」截断
    let byContainers = Infinity;
    if (m.recipe.containers) {
      for (const [ct, cc] of m.recipe.containers) byContainers = Math.min(byContainers, Math.floor(capacityFor(slots, ct) / cc));
    }
    times = Math.min(countCraftable(grid3, SHIFT_CRAFT_LIMIT), byRoom, byContainers);
    if (times <= 0) { showToast(T('craftNo')); return; }
  } else {
    if (capacityFor(slots, m.out.type) < n) { showToast(T('craftNo')); return; } // 背包放不下：结果留在格里
    if (m.recipe.containers) {
      for (const [ct, cc] of m.recipe.containers) {
        if (capacityFor(slots, ct) < cc) { showToast(T('craftNo')); return; } // 容器放不下：整体不合成
      }
    }
  }
  for (let k = 0; k < times; k++) consumeGridOnce(grid3); // R41 改序：先消耗（腾出产物与容器的共用空间）
  for (let k = 0; k < times; k++) {
    // 逐次放产物：工具/护甲（maxStack 1）每次 1 件进空格（耐久对象保留）；可堆叠自动合并/分堆。
    // R86：产物以 matchRecipe 的 out 为模板（皮革染色产物携带 tint / 原件耐久与附魔）。
    if (!invGrid.returnStackToHotbar({ ...m.out, count: n })) return; // 容量已预检，防御性兜底
  }
  // R41 容器返还（官方 /w/Cake 3 空桶、/w/Honey_Block 反向拆解 4 玻璃瓶）；
  // addStackAtomic 按 maxStack 自动分堆（奶桶 maxStack=1 → 逐格独立放置）。
  if (m.recipe.containers) {
    for (const [ct, cc] of m.recipe.containers) {
      if (!invGrid.returnStackToHotbar({ type: ct, count: cc * times })) return; // 预检已保证
    }
  }
  achvCraft(m.out.type); // 成就（Day17）：工作台/石镐/熔炉
  bumpStat('crafted', times); ((globalThis as Record<string, unknown>).__mcStatsCrafted as ((t: number, n?: number) => void) | undefined)?.(m.out.type, times); // 统计（D41 + 第18波分类）
  showToast(T('craftMake').replace('{0}', nameOf(m.out.type)) + (times > 1 ? ' ×' + times : ''));
  sndClick();
  markSaveDirty();
  renderGrid();
  renderResult();
}
resultSlotEl.addEventListener('click', (e) => takeResult(e.shiftKey));
resultSlotEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); takeResult(e.shiftKey); } });

/* ============================================================
   配方书：全部配方可见（解锁机制简化为全量，见交付报告边界）
   可合成的正常显示，缺料置灰；点击 = 自动从快捷栏摆料（不够摆到缺为止 + toast）。
============================================================ */
function countOf(type: number): number {
  let n = 0;
  for (const s of slots) if (s && s.type === type) n += s.count;
  for (const s of invGrid.backpack) if (s && s.type === type) n += s.count;
  return n;
}
/** 该配方按背包材料最多能合成几次（既有导出，列表 UI 与配方书共用）。 */
export function maxCraftable(r: Recipe): number {
  let n = Infinity;
  for (const [t, q] of r.cost) n = Math.min(n, Math.floor(countOf(t) / q));
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}
/** 从快捷栏扣 1 件 type（fillRecipe 用；共享实现见 stack_ops.takeOneOf）。 */
const takeOneFromHotbar = (type: number): boolean => {
  if (takeOneOf(slots, type, () => { updateHotbar(); updateHeld(); })) return true;
  return takeOneOf(invGrid.backpack, type, () => { updateHotbar(); updateHeld(); invGrid.refreshStorageUI(); });
};
/** 自动摆料：shaped 按图案从左上角锚定、shapeless 逐格；不够料摆到缺为止并 toast（craftMissing）。 */
function fillRecipe(idx: number) {
  if (!isCraftOpen) return;
  const r = RECIPES[idx];
  if (!r) return;
  const missing = new Map<number, number>();
  const need = (t: number) => missing.set(t, (missing.get(t) ?? 0) + 1);
  if (r.kind === 'shaped') {
    const pat = r.pattern!, key = r.key!;
    for (let i = 0; i < pat.length; i++) for (let j = 0; j < pat[i].length; j++) {
      const ch = pat[i][j];
      if (ch === ' ') continue;
      const t = key[ch];
      const cell = i * 3 + j;
      const cur = grid3[cell];
      if (cur && cur.type === t) continue; // 该格已摆好同类
      if (takeOneFromHotbar(t)) grid3[cell] = { type: t, count: 1 };
      else need(t);
    }
  } else {
    let cell = 0;
    for (const t of r.ingredients!) {
      while (cell < 9 && grid3[cell]) cell++; // 逐格找空位（已占用格不覆盖）
      if (cell >= 9) { need(t); continue; }
      if (takeOneFromHotbar(t)) { grid3[cell] = { type: t, count: 1 }; cell++; }
      else need(t);
    }
  }
  if (missing.size > 0) {
    const txt = [...missing.entries()].map(([t, q]) => nameOf(t) + '×' + q).join(', ');
    showToast(T('craftMissing').replace('{0}', txt));
  }
  sndClick();
  markSaveDirty();
  renderGrid();
  renderResult();
}
/* 配方书：搜索框与行容器**常驻**（此前 rebuildBook 整块清空 bookEl → 搜索框被销毁重建
   → 输入一个字符就丢焦点 → 搜索框只能用 1 个字符）。 */
let bookRowsEl: HTMLElement | null = null;
function rebuildBook() {
  if (!bookRowsEl) {
  bookEl.innerHTML = '';
  // 头部：标题 + 清空网格按钮（craftClear）
  const head = document.createElement('div');
  head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px;padding:0 2px 2px;';
  const label = document.createElement('span');
  label.textContent = T('recipeBookL');
  label.style.cssText = 'color:#cfcfd8;font-size:12px;font-weight:700;letter-spacing:1px;';
  const clearBtn = document.createElement('span');
  clearBtn.textContent = '✕ ' + T('craftClear');
  clearBtn.setAttribute('role', 'button');
  clearBtn.tabIndex = 0;
  clearBtn.style.cssText = 'color:#e0c88a;font-size:12px;cursor:pointer;padding:1px 6px;border:1px solid #5a5a5a;';
  const clearGrid = () => { if (returnGridToHotbar() === 0) sndClick(); };
  clearBtn.addEventListener('click', clearGrid);
  clearBtn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clearGrid(); } });
  head.appendChild(label);
  head.appendChild(clearBtn);
  bookEl.appendChild(head);
  // D138 配方书搜索：按产物名过滤（dataset.recipe 仍是全局索引，fillRecipe 语义不变）
  const search = document.createElement('input');
  search.className = 'uiInput'; // 统一输入框 token（此前是第 4 套手写样式）
  search.placeholder = T('invSearch');
  search.value = bookQuery;
  search.style.cssText = 'margin:2px 2px 4px;font-size:12px;';
  search.addEventListener('input', () => { bookQuery = search.value; rebuildBook(); });
  // 搜索框内 Esc 关闭合成面板（提示文案说「E/Esc 关闭」；聚焦时全局 Esc 被 input.ts
  // 的 INPUT 早退拦下，这里补自己的分支，否则 Esc 在搜索框里完全失效）
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); search.blur(); closeCrafting(); }
  });
  bookEl.appendChild(search);
  bookRowsEl = document.createElement('div');
  bookEl.appendChild(bookRowsEl);
  }
  // 重绘前清空旧行：否则再次 rebuildBook（取料合成 / 搜索输入）会在旧行上重复追加，配方行累积翻倍。
  bookRowsEl!.innerHTML = '';
  // R8-A D223 排序：可合成优先 → 已合成 → 注册表序（搜索过滤后仍按该序）
  const rows = sortCraftables(RECIPES.map((r, idx) => ({ r, idx, out: r.out, max: maxCraftable(r) })));
  rows.forEach(({ r, idx, max }) => {
    if (bookQuery && !nameOf(r.out).toLowerCase().includes(bookQuery.trim().toLowerCase())) return;
    const ok = max > 0; // 复用排序时算好的值（此前每行又算一遍 maxCraftable → 翻倍开销）
    const row = document.createElement('div');
    row.className = 'craftRow' + (ok ? '' : ' no');
    row.setAttribute('role', 'button'); row.tabIndex = 0;
    row.dataset.recipe = String(idx);
    row.title = T('recipeBookHint');
    const cv = document.createElement('canvas');
    cv.width = 48; cv.height = 48;
    const g = cv.getContext('2d');
    if (g) { g.imageSmoothingEnabled = false; g.drawImage(iconFor(r.out), 0, 0); }
    row.appendChild(cv);
    const nm = document.createElement('span');
    nm.className = 'cName';
    nm.textContent = nameOf(r.out) + (r.n > 1 ? ' ×' + r.n : '') + (crafted.has(r.out) ? ' ✓' : ''); // D224 已合成角标
    row.appendChild(nm);
    const cost = document.createElement('span');
    cost.className = 'cCost';
    cost.textContent = r.cost.map(([t, q]) => nameOf(t) + '×' + q).join(' + ');
    row.appendChild(cost);
    const activate = () => fillRecipe(idx);
    row.addEventListener('click', activate); // 缺料也允许点：摆到缺为止 + toast（官方 Bedrock 行为）
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); } });
    bookRowsEl!.appendChild(row);
  });
}

/* ============================================================
   列表式合成（一键合成入口）与背包含量
============================================================ */
/* —— R8-A D224 已合成配方标记（官方 Recipe Book 解锁近似：合成一次即点亮 ✓ 角标）—— */
const crafted = new Set<number>();
export function craftedCountForTest(): number { return crafted.size; }
function markCrafted(out: number): void {
  if (crafted.has(out)) return;
  crafted.add(out);
  markSaveDirty();
}
(globalThis as Record<string, unknown>).__craftedSerializer = () => Array.from(crafted);
(globalThis as Record<string, unknown>).__craftedRestorer = (v: unknown) => {
  crafted.clear();
  // 上界 2047 对齐 ext 号段端点（R81/R82 起配方产物含 ext 方块；999 旧上界把三形/染色床等
  // 挡在解锁集外——第5波随 savedata 校验同步放宽，见 savedata.validSaveData crafted 注释）。
  if (Array.isArray(v)) for (const x of v) if (Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 2047) crafted.add(x as number);
};
/** R8-A D223 排序（纯函数，契约可测）：可合成优先 → 已合成次之 → 注册表序稳定。 */
export function sortCraftables<T extends { max: number; out: number; idx: number }>(items: readonly T[]): T[] {
  return items.slice().sort((a, b) => {
    const ka = a.max > 0 ? 0 : 1, kb = b.max > 0 ? 0 : 1;
    if (ka !== kb) return ka - kb;
    const ca = crafted.has(a.out) ? 0 : 1, cb = crafted.has(b.out) ? 0 : 1;
    if (ca !== cb) return ca - cb;
    return a.idx - b.idx;
  });
}
function craft(r: Recipe): void {
  if (!craftStacksAtomic(slots, r.cost, r.out, r.n)) { showToast(T('craftNo')); return; }
  showToast(T('craftMake').replace('{0}', nameOf(r.out)));
  markCrafted(r.out); // R8-A D224 已合成标记
  sndClick();
  markSaveDirty();
  updateHotbar(); updateHeld();
  rebuild();
  rebuildBook(); // 材料变化 → 配方书可合成态刷新
}
function rebuild(): void {
  listEl.innerHTML = '';
  // R8-A D223 排序：可合成优先 → 已合成 → 注册表序
  for (const { r, max } of sortCraftables(RECIPES.map((r, idx) => ({ r, idx, out: r.out, max: maxCraftable(r) })))) {
    const ok = max > 0;
    const row = document.createElement('div');
    row.className = 'craftRow' + (ok ? '' : ' no');
    row.setAttribute('role', 'button'); row.tabIndex = ok ? 0 : -1;
    const cv = document.createElement('canvas');
    cv.width = 48; cv.height = 48;
    const g = cv.getContext('2d');
    if (!g) continue;
    g.imageSmoothingEnabled = false;
    g.drawImage(iconFor(r.out), 0, 0);
    row.appendChild(cv);
    const nm = document.createElement('span');
    nm.className = 'cName';
    nm.textContent = nameOf(r.out) + (r.n > 1 ? ' ×' + r.n : '');
    row.appendChild(nm);
    const cost = document.createElement('span');
    cost.className = 'cCost';
    cost.textContent = r.cost.map(([t, q]) => nameOf(t) + '×' + q).join(' + ');
    row.appendChild(cost);
    // 缺料明细 / 可合成上限（C07）：缺料时列出还差多少，够料时给出次数
    const status = document.createElement('span');
    status.className = 'cCost';
    status.style.color = ok ? '#8fe06a' : '#e08a8a';
    if (ok) status.textContent = T('craftMax').replace('{0}', String(max));
    else {
      const missing = r.cost.filter(([t, q]) => countOf(t) < q)
        .map(([t, q]) => nameOf(t) + '×' + (q - countOf(t))).join(', ');
      status.textContent = T('craftMissing').replace('{0}', missing);
    }
    row.appendChild(status);
    if (ok) {
      row.setAttribute('aria-label', nameOf(r.out) + (r.n > 1 ? ' ×' + r.n : ''));
      row.addEventListener('click', () => craft(r));
      row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); craft(r); } });
    }
    listEl.appendChild(row);
  }
}

/* —— 3×3 物品退回：快捷栏放不下的留在格内（经光标序列化钩子落档，不丢；见交付报告） —— */
function returnGridToHotbar(): number {
  let kept = 0;
  for (let i = 0; i < 9; i++) {
    const s = grid3[i];
    if (!s) continue;
    if (invGrid.returnStackToHotbar(s)) grid3[i] = null;
    else kept++;
  }
  renderGrid();
  renderResult();
  return kept;
}

/* ============================================================
   开关：E 键随身合成（openCrafting）/ 右键工作台（openCraftTable）
   E / Esc 关闭由 input.ts 既有接线调用 closeCrafting → 3×3 物品退回快捷栏。
============================================================ */
function openPanel(pos: { x: number; y: number; z: number } | null) {
  if (isCraftOpen) return;
  closePanelsInGroup('panel', 'craftPanel'); // 同组面板互斥（与其余 11 个面板一致）
  isCraftOpen = true;
  tablePos = pos;
  markPanelOpen('craftPanel');
  releaseGameInput(false);
  // 工作台（右键）= 3×3；随身（E）= 2×2（Minecraft 背包内合成规格）
  setGridSpan(pos ? 3 : 2);
  rebuild();
  rebuildBook();
  renderGrid();
  renderResult();
  renderArmorSlots();
  titleEl.textContent = T(pos ? 'craftTableTitle' : 'craftTitle');
  hintEl.textContent = T(craftHintKey());
  panel.classList.add('open');
  for (const k in keys) keys[k] = false;
  _setMouseR(false); _setMouseL(false);
  if (pos && document.pointerLockElement) document.exitPointerLock(); // 右键打开时与附魔台/铁砧同一处理
}
/** E 键打开（随身合成 = 2×2 格 + 配方书；工作台才是 3×3）。 */
export function openCrafting() {
  openPanel(null);
}
/** 当前界面提示对应的 i18n key（切语言时 menus.ts 用它刷新，避免把 2×2 界面写成 3×3 文案）。 */
export function craftHintKey(): 'craftTableHint' | 'craftHint2' {
  return gridSpan === 3 ? 'craftTableHint' : 'craftHint2';
}
/** 右键工作台打开（interaction 接线；锚点用于后续「工作台被破坏时关界面」的定位）。 */
export function openCraftTable(x: number, y: number, z: number) {
  openPanel({ x, y, z });
}
export function closeCrafting(backToPause = false) {
  if (!isCraftOpen) return;
  isCraftOpen = false;
  panel.classList.remove('open');
  returnGridToHotbar(); // 3×3 全部退回快捷栏；放不下的留在格内（不丢，见交付报告）
  tablePos = null;
  if (backToPause) overlayEl.style.display = 'flex';
  else {
    lockPointer();
  }
}
/** 右键工作台路径的显式关闭（与 closeCrafting 同一清理语义；工作台被破坏时也调它）。 */
export function closeCraftTable() {
  closeCrafting();
}

/* ============================================================
   自动化测试钩子（浏览器 autotest 与后续接线共用）
============================================================ */
const snap = (s: ItemStack | null) => (s ? { type: s.type, count: s.count, dur: s.dur, ench: s.ench ? s.ench.slice() : undefined } : null);
/** 测试钩子：工作台界面状态（开闭、3×3 快照、当前结果；result 为纯派生值，与铁砧 anvilState 同风格）。 */
export function craftTableState() {
  const m = matchRecipe(grid3);
  return {
    open: isCraftOpen,
    grid: grid3.map(snap),
    result: m ? { type: m.out.type, count: m.out.count, dur: m.out.dur } : null,
  };
}
/** 测试钩子：直接往 3×3 某格放一堆（等价摆料；原格物品先并回快捷栏，放不下则放弃放置）。 */
export function craftTableUiPut(idx: number, type: number, count: number) {
  if (idx < 0 || idx > 8) return;
  const cur = grid3[idx];
  if (cur && !invGrid.returnStackToHotbar(cur)) return;
  grid3[idx] = { type, count };
  markSaveDirty();
  renderGrid();
  renderResult();
}
/** 测试钩子：点击结果格（shift = Shift+点击 连续合成）。 */
export function craftTableUiTakeResult(shift = false) { takeResult(shift); }
/** 测试钩子：清空 3×3（全部退回快捷栏）。 */
export function craftTableUiClear() { if (isCraftOpen) returnGridToHotbar(); }
/** 测试钩子：打开 / 关闭工作台界面（等价右键方块）。 */
export function craftTableOpen(x: number, y: number, z: number) { openCraftTable(x, y, z); }
export function craftTableClose() { closeCraftTable(); }
/** 测试钩子：配方书状态（条目数 + 首条摘要）。 */
export function recipeBookState() {
  const first = RECIPES[0];
  return {
    count: RECIPES.length,
    firstRecipe: first ? { kind: first.kind, out: first.out, n: first.n, cost: first.cost.map(([t, q]) => ({ type: t, count: q })) } : null,
  };
}

/** 当前打开的工作台锚点（interaction 接线「工作台被破坏时关界面」可用；未打开为 null）。 */
export function craftTableAnchor(): { x: number; y: number; z: number } | null {
  return tablePos;
}
