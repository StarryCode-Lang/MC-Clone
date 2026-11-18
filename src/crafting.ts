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
import { STATION_RECIPES } from './wonder_r30_station';
import { FAMILY_RECIPES } from './wonder_r39_families';
import { BED, CHEST, COBBLE, REDSTONE_BLOCK, RS_TORCH, IT_REPEATER, COPPER_BLOCK, DIAMOND_BLOCK, EMERALD_BLOCK, ENCHANTING_TABLE, CRAFTING_TABLE, FURNACE, IT_LAPIS, LAPIS_BLOCK, OBSIDIAN, GOLD_BLOCK, IRON_BLOCK, TNT, COBWEB, BREWING_STAND, DOOR_WOOD, DOOR_IRON, SAND, GLASS, IT_LEAD, IT_WONDER_COMPASS, IT_AXE_G, IT_AXE_I, IT_BOW, IT_COAL, IT_COPPER_INGOT, IT_DIAMOND, IT_EMERALD, IT_FEATHER, IT_GOLD_INGOT, IT_IRON_INGOT, IT_PICK_I, IT_PICK_S, IT_PICK_W, IT_SHEARS, IT_SHOVEL_G, IT_SHOVEL_I, IT_SHOVEL_S, IT_SHOVEL_W, IT_SWORD_I, IT_SWORD_S, IT_SWORD_W, LOG, nameOf, PLANKS, STONE_BRICKS, TORCH, WOOL_WHITE, IT_STICK, IT_WHEAT, IT_BREAD, IT_STRING, IT_ARROW, IT_FLINT, IT_BOOK, IT_GLOWSTONE_DUST, GLOWSTONE, BOOKSHELF, STONE, IT_PICK_D, IT_PICK_G, IT_SWORD_D, IT_SWORD_G, IT_AXE_D, IT_SHOVEL_D, IT_LEATHER, IT_HELMET, IT_CHESTPLATE, IT_IRON_LEGGINGS, IT_IRON_BOOTS, IT_LEATHER_HELMET, IT_LEATHER_CHESTPLATE, IT_LEATHER_LEGGINGS, IT_LEATHER_BOOTS, IT_GOLD_HELMET, IT_GOLD_CHESTPLATE, IT_GOLD_LEGGINGS, IT_GOLD_BOOTS, IT_DIAMOND_HELMET, IT_DIAMOND_CHESTPLATE, IT_DIAMOND_LEGGINGS, IT_DYE_BLUE, DYE_OF_FLOWER, DYE_MIXES, durabilityFor, SUGAR_CANE, MELON, IT_SUGAR, IT_PAPER, IT_MELON_SLICE, PUMPKIN, IT_EGG, IT_CARROT, IT_PUMPKIN_PIE, IT_CAKE, IT_GOLDEN_CARROT, IT_GUNPOWDER, IT_GLASS_BOTTLE, IT_WATER_BOTTLE, IT_POTION_HEAL, IT_POTION_REGEN, IT_POTION_SPEED, IT_POTION_STRENGTH, IT_SPLASH_POISON, IT_FLESH, IT_SADDLE, IT_SHIELD, IT_MILK_BUCKET, IT_BUCKET, IT_GAPPLE, IT_APPLE, IT_PAINTING, IT_CROSSBOW, IT_TRIPWIRE_HOOK, IT_FIREWORK_ROCKET, IT_TRIDENT, IT_FLINT_AND_STEEL, IT_ENCH_GOLDEN_APPLE, IT_GOLD_NUGGET, IT_GLISTERING_MELON, IT_FIREWORK_2, IT_FIREWORK_3, IT_RABBIT_HIDE, IT_COMPASS, IT_CLOCK, IT_REDSTONE, IT_INK_SAC, IT_DYE_BLACK, TIPPED_OF_SPLASH, IT_ARMOR_STAND, IT_COMPARATOR, QUARTZ, DISPENSER, DROPPER, HOPPER, OBSERVER, RAIL_X, PRAIL_X_OFF, DRAIL_X_OFF, PLATE_STONE, IT_MINECART, GLASS_PANE, IRON_BARS, LANTERN, IT_COOKIE, IT_ENDER_EYE, IT_PEARL, IT_BLAZE_POWDER, IT_WITHER_TALISMAN, IT_NETHER_STAR, IT_SKULL_WITHER, BEACON_BLOCK, SLIME_BLOCK, HONEY_BLOCK, IT_HONEY_BOTTLE, IT_ANCIENT_DEBRIS, IT_NETHERITE_SCRAP, IT_NETHERITE_INGOT, IT_SWORD_N, IT_PICK_N, IT_AXE_N, IT_SHOVEL_N, IT_HOE_N, IT_HELMET_N, IT_CHESTPLATE_N, IT_LEGGINGS_N, IT_BOOTS_N, IT_HOE_W, IT_DIAMOND_BOOTS, DAYLIGHT_SENSOR, TARGET_BLOCK, PISTON_BASE, STICKY_PISTON_BASE, IT_SLIME_BALL, SMITHING_TABLE, END_STONE, STAIRS_TILE, SLAB_TILE, WALL_TILE, END_STONE_BRICKS } from './blocks';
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
import { sndClick } from './audio';
import { markSaveDirty } from './savedata';
import { capacityFor, craftStacksAtomic } from './stack_ops';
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
  shapeless([IT_WHEAT, IT_WHEAT, IT_WHEAT, IT_SUGAR, IT_MILK_BUCKET, IT_MILK_BUCKET, IT_MILK_BUCKET], IT_CAKE, 1, [[IT_BUCKET, 3]]), // 蛋糕（官方小麦×3+糖+牛奶×3，返还 3 空桶——R41 容器返还通道）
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
  shaped(['PP', 'PP', 'PP'], { P: PLANKS }, DOOR_WOOD, 3),                               // 木门：板6→3（官方）
  shaped(['II', 'II'], { I: IT_IRON_INGOT }, DOOR_IRON, 1),                              // 铁门：锭4→1（官方）
  shaped([' I ', 'CCC'], { I: IT_STICK, C: COBBLE }, BREWING_STAND, 1),                  // 酿造台（官方烈焰棒 → 木棍边界）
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
  // D472 矿车（官方 5 铁锭 U 形 → 1）
  shaped(['I I', 'III'], { I: IT_IRON_INGOT }, IT_MINECART, 1),
  // D571 玻璃板（官方 6 玻璃 → 16）/ 铁栏杆（官方 6 铁 → 16）/ 灯笼（4 铁 + 火把）/ 曲奇（小麦替代可可豆，边界）
  shaped(['GGG', 'GGG'], { G: GLASS }, GLASS_PANE, 16),
  shaped(['I I', 'I I', 'I I'], { I: IT_IRON_INGOT }, IRON_BARS, 16), // 官方 3×3 中列空
  shaped(['I', 'T', 'I'], { I: IT_IRON_INGOT, T: TORCH }, LANTERN, 1),
  shaped(['WW', 'WW'], { W: IT_WHEAT }, IT_COOKIE, 4),
  // D583 末影之眼（官方 末影珍珠 + 烈焰粉）
  shapeless([IT_PEARL, IT_BLAZE_POWDER], IT_ENDER_EYE, 1),
  shapeless([IT_COMPASS, IT_ENDER_EYE], IT_WONDER_COMPASS, 1), // R28 奇观罗盘（罗盘+末影之眼）
  // —— R29 下界合金链（官方碎片×4+金锭×4 无序；锭+钻石装备升级 9 条，锄以木锄为基底——本项目无钻石锄，边界）——
  shapeless([IT_NETHERITE_SCRAP, IT_NETHERITE_SCRAP, IT_NETHERITE_SCRAP, IT_NETHERITE_SCRAP, IT_GOLD_INGOT, IT_GOLD_INGOT, IT_GOLD_INGOT, IT_GOLD_INGOT], IT_NETHERITE_INGOT, 1),
  shapeless([IT_ANCIENT_DEBRIS, IT_ANCIENT_DEBRIS, IT_ANCIENT_DEBRIS, IT_ANCIENT_DEBRIS, IT_GOLD_INGOT, IT_GOLD_INGOT, IT_GOLD_INGOT, IT_GOLD_INGOT], IT_NETHERITE_INGOT, 1), // R51 锻造台批次：残骸直炼变体（跳过碎片熔炼步的便利配方，与官方碎片链并存）
  shapeless([IT_NETHERITE_INGOT, IT_SWORD_D], IT_SWORD_N, 1),
  shapeless([IT_NETHERITE_INGOT, IT_PICK_D], IT_PICK_N, 1),
  shapeless([IT_NETHERITE_INGOT, IT_AXE_D], IT_AXE_N, 1),
  shapeless([IT_NETHERITE_INGOT, IT_SHOVEL_D], IT_SHOVEL_N, 1),
  shapeless([IT_NETHERITE_INGOT, IT_HOE_W], IT_HOE_N, 1),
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
  shaped(['GGG', 'QQQ', 'PPP'], { G: GLASS, Q: QUARTZ, P: PLANKS }, DAYLIGHT_SENSOR, 1),   // 阳光探测器
  shaped([' R ', 'RWR', ' R '], { R: IT_REDSTONE, W: IT_WHEAT }, TARGET_BLOCK, 1),         // 目标方块（干草捆 → 小麦）
  shaped(['PPP', 'CIC', 'CRC'], { P: PLANKS, C: COBBLE, I: IT_IRON_INGOT, R: IT_REDSTONE }, PISTON_BASE, 1), // 活塞
  shapeless([PISTON_BASE, IT_SLIME_BALL], STICKY_PISTON_BASE, 1),                          // 粘性活塞（官方无序）
  // R40 粘液块 / 蜂蜜块（官方 /w/Slime_Block、/w/Honey_Block 的 Crafting 表）：
  //   9 粘液球 → 1 粘液块（3×3）、1 粘液块 → 9 粘液球、4 蜂蜜瓶 → 1 蜂蜜块（2×2，2×2 网格即可）。
  //   官方另有「1 蜂蜜块 + 4 玻璃瓶 → 4 蜂蜜瓶」——R41 容器返还通道落地后收录（玻璃瓶消耗即返还，maxStack=1 逐格放置）。
  shaped(['SSS', 'SSS', 'SSS'], { S: IT_SLIME_BALL }, SLIME_BLOCK, 1),
  shapeless([SLIME_BLOCK], IT_SLIME_BALL, 9),
  shaped(['HH', 'HH'], { H: IT_HONEY_BOTTLE }, HONEY_BLOCK, 1),
  shapeless([HONEY_BLOCK, IT_GLASS_BOTTLE, IT_GLASS_BOTTLE, IT_GLASS_BOTTLE, IT_GLASS_BOTTLE], IT_HONEY_BOTTLE, 4, [[IT_GLASS_BOTTLE, 4]]), // 蜂蜜块反向拆解（R41：官方 1 块 + 4 瓶 → 4 蜂蜜瓶，玻璃瓶消耗即返还）
  shaped(['P', 'S', 'S'], { P: PLANKS, S: IT_STICK }, IT_SHOVEL_W),                      // 木锹
  shaped(['C', 'S', 'S'], { C: COBBLE, S: IT_STICK }, IT_SHOVEL_S),                      // 石锹
  shaped(['G', 'S', 'S'], { G: IT_GOLD_INGOT, S: IT_STICK }, IT_SHOVEL_G),               // 金锹
  shaped(['GG', 'GS', ' S'], { G: IT_GOLD_INGOT, S: IT_STICK }, IT_AXE_G),               // 金斧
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

/** 匹配 3×3 网格（ItemStack|null ×9，空格 = null）→ 命中配方与产物，未命中返回 null。 */
export function matchRecipe(grid: readonly (ItemStack | null)[]): RecipeMatch | null {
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
      g.imageSmoothingEnabled = false; g.drawImage(iconFor(s.type), 0, 0);
      // 护甲耐久条（与快捷栏同一套绘制）
      if (s.dur !== undefined) {
        const maxDur = durabilityFor(s.type);
        if (maxDur > 0 && s.dur < maxDur) drawDurability(g, s.dur / maxDur);
      }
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

/** 格内堆绘制（与铁砧工作格同一套：图标 + 耐久条 + 右上角数量）。 */
function drawStack(cv: HTMLCanvasElement, s: ItemStack | null) {
  const g = cv.getContext('2d');
  if (!g) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, 48, 48);
  if (!s) return;
  g.imageSmoothingEnabled = false;
  g.drawImage(iconFor(s.type), 0, 0);
  const maxDur = durabilityFor(s.type);
  if (s.dur !== undefined && maxDur > 0 && s.dur < maxDur) drawDurability(g, s.dur / maxDur);
  if (s.count > 1) {
    g.font = 'bold 13px Consolas,monospace';
    g.textAlign = 'right'; g.textBaseline = 'alphabetic';
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.85)';
    g.strokeText(String(s.count), 44, 14);
    g.fillStyle = '#fff';
    g.fillText(String(s.count), 44, 14);
  }
}
function renderGrid() {
  for (let i = 0; i < 9; i++) {
    drawStack(gridSlots[i].cv, grid3[i]);
    const s = grid3[i];
    gridSlots[i].el.title = s ? nameOf(s.type) + (s.count > 1 ? ' ×' + s.count : '') : '';
  }
}
/** 结果格 = matchRecipe(grid3) 的实时视图；返回当前匹配（供点击处理复用）。 */
function renderResult(): RecipeMatch | null {
  const m = matchRecipe(grid3);
  drawStack(resultCv, m ? m.out : null);
  resultSlotEl.classList.toggle('no', !m);
  resultSlotEl.title = m ? nameOf(m.out.type) + (m.out.count > 1 ? ' ×' + m.out.count : '') : '';
  resultSlotEl.setAttribute('aria-label', resultSlotEl.title);
  return m;
}
function gridClick(i: number) {
  if (!isCraftOpen) return;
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
    // 逐次放产物：工具/护甲（maxStack 1）每次 1 件进空格（耐久对象保留）；可堆叠自动合并/分堆
    if (!invGrid.returnStackToHotbar(freshOutput(m.out.type, n))) return; // 容量已预检，防御性兜底
  }
  // R41 容器返还（官方 /w/Cake 3 空桶、/w/Honey_Block 反向拆解 4 玻璃瓶）；
  // addStackAtomic 按 maxStack 自动分堆（奶桶 maxStack=1 → 逐格独立放置）。
  if (m.recipe.containers) {
    for (const [ct, cc] of m.recipe.containers) {
      if (!invGrid.returnStackToHotbar({ type: ct, count: cc * times })) return; // 预检已保证
    }
  }
  achvCraft(m.out.type); // 成就（Day17）：工作台/石镐/熔炉
  bumpStat('crafted', times); // 统计（D41）
  showToast(T('craftMake').replace('{0}', nameOf(m.out.type)) + (times > 1 ? ' ×' + times : ''));
  sndClick();
  markSaveDirty();
  renderGrid();
  renderResult();
}
resultSlotEl.addEventListener('click', () => takeResult(false));
resultSlotEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); takeResult(false); } });

/* ============================================================
   配方书：全部配方可见（解锁机制简化为全量，见交付报告边界）
   可合成的正常显示，缺料置灰；点击 = 自动从快捷栏摆料（不够摆到缺为止 + toast）。
============================================================ */
function countOf(type: number): number {
  let n = 0;
  for (const s of slots) if (s && s.type === type) n += s.count;
  return n;
}
/** 该配方按背包材料最多能合成几次（既有导出，列表 UI 与配方书共用）。 */
export function maxCraftable(r: Recipe): number {
  let n = Infinity;
  for (const [t, q] of r.cost) n = Math.min(n, Math.floor(countOf(t) / q));
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}
/** 从快捷栏扣 1 件 type（fillRecipe 用）。 */
function takeOneFromHotbar(type: number): boolean {
  for (let i = 0; i < 9; i++) {
    const s = slots[i];
    if (!s || s.type !== type || s.count <= 0) continue;
    s.count--;
    if (s.count <= 0) slots[i] = null;
    updateHotbar(); updateHeld();
    return true;
  }
  return false;
}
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
function rebuildBook() {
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
  search.placeholder = T('invSearch');
  search.value = bookQuery;
  search.style.cssText = 'margin:2px 2px 4px;width:calc(100% - 10px);background:#161616;color:#e8e8e8;border:1px solid #5a5a5a;font-size:12px;padding:2px 6px;';
  search.addEventListener('input', () => { bookQuery = search.value; rebuildBook(); });
  bookEl.appendChild(search);
  // R8-A D223 排序：可合成优先 → 已合成 → 注册表序（搜索过滤后仍按该序）
  const rows = sortCraftables(RECIPES.map((r, idx) => ({ r, idx, out: r.out, max: maxCraftable(r) })));
  rows.forEach(({ r, idx }) => {
    if (bookQuery && !nameOf(r.out).toLowerCase().includes(bookQuery.trim().toLowerCase())) return;
    const ok = maxCraftable(r) > 0;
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
    bookEl.appendChild(row);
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
  if (Array.isArray(v)) for (const x of v) if (Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 999) crafted.add(x as number);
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
  isCraftOpen = true;
  tablePos = pos;
  releaseGameInput(false);
  rebuild();
  rebuildBook();
  renderGrid();
  renderResult();
  renderArmorSlots();
  titleEl.textContent = T(pos ? 'craftTableTitle' : 'craftTitle');
  hintEl.textContent = T(pos ? 'craftTableHint' : 'craftHint');
  panel.classList.add('open');
  for (const k in keys) keys[k] = false;
  _setMouseR(false); _setMouseL(false);
  if (pos && document.pointerLockElement) document.exitPointerLock(); // 右键打开时与附魔台/铁砧同一处理
}
/** E 键打开（随身合成界面；本面板直接提供 3×3 + 配方书，玩家 2×2 随身合成不做）。 */
export function openCrafting() {
  openPanel(null);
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
/** 测试钩子：点击配方书某条（自动摆料）。 */
export function recipeBookFill(recipeIndex: number) { fillRecipe(recipeIndex); }

/** 当前打开的工作台锚点（interaction 接线「工作台被破坏时关界面」可用；未打开为 null）。 */
export function craftTableAnchor(): { x: number; y: number; z: number } | null {
  return tablePos;
}
