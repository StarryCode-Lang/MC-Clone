/* 契约测试：3×3 形状合成 + 配方书（Day4 批次）—— node 直跑：node test/contracts/crafting_grid.ts
 *
 * 覆盖（语义来源 minecraft.wiki/w/Crafting、/w/Recipe_book、/w/Crafting_Table）：
 *   1. 配方表完整性：60 条既有产物全部保留（旧列表配方 → shaped/shapeless 迁移的硬验收）
 *   2. cost / pattern / ingredients / result 四种表达互相一致（构建器不变量）
 *   3. 全部旧配方在新匹配器下可合成：遍历 RECIPES 按图案/清单构造网格 → matchRecipe 命中同一产物
 *   4. shaped 平移：图案在 3×3 内任意位置（石砖四角、木棍任意列、铁斧左右两列）
 *   5. shaped 镜像：官方「可水平翻转、不可垂直翻转、不旋转」——斧/剪刀/弓镜像可合成；
 *      垂直翻转的镐与竖放的面包不匹配（负例）
 *   6. shapeless 顺序无关：荧石粉×4 散布、青金石块单格分解
 *   7. 空网格 / 部分材料 → null；匹配只看类型不看堆叠数
 *   8. 产物数量：木棍/木板/火把/箭/石砖 ×4，块 ×1，分解 ×9；工具产物带满耐久
 *   9. 9⇄块双向：9 锭 3×3 shaped → 块；块 shapeless → 9 锭（lapis 契约依赖的旧 cost 形状同时复核）
 *  10. 消耗正确：consumeGridOnce 每格 -1、清空置 null、材料耗尽拒绝；countCraftable 受
 *      最少格约束 / 产物总量上限（64，Shift 合成语义）约束
 *  11. UI 状态钩子烟测（node 可直跑的部分）：craftTableState / recipeBookState / craftTableUiPut
 *
 * 运行方式说明（自打包，与 test/contracts/lapis.ts 同构）：src 业务模块互相以无扩展名说明符
 * 引用且 config.ts 顶层访问 location/localStorage —— 这里用项目自带的 rolldown 打包为单文件
 * ESM 再 import。crafting.ts 的 UI 依赖（inventory/creative/player/input/audio/armor）以桩模块
 * 替换（同 lapis.ts 的桩清单）；被测对象 = RECIPES 数据 + matchRecipe/consumeGridOnce/
 * countCraftable 纯函数 + UI 状态钩子（fake DOM 下可求值）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：只聚合被测符号（无顶层逻辑）—— */
const entryPath = path.join(tmpDir, 'crafting_grid_contracts_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import {
  RECIPES, matchRecipe, consumeGridOnce, countCraftable,
  craftTableState, recipeBookState, craftTableUiPut,
} from '../../src/crafting';
export { B, RECIPES, matchRecipe, consumeGridOnce, countCraftable, craftTableState, recipeBookState, craftTableUiPut };
`);

/* —— DOM / 浏览器全局 shim（config.ts 顶层需要；打包 banner 在模块求值前注入）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/* —— UI 桩：crafting.ts 的渲染/输入依赖置空（同 lapis.ts 桩清单）—— */
const STUB_SOURCE: Record<string, string> = {
  inventory: 'export const slots = new Array(9).fill(null); export const selIdx = 0;\n' +
    'export function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}',
  creative: 'export function showToast() {} export function iconFor() { return null; }',
  player: 'export const keys = {};',
  input: 'export function _setMouseL() {} export function _setMouseR() {}\n' +
    'export function lockPointer() {} export function releaseGameInput() {}\n' +
    'export const overlayEl = { style: {} };',
  audio: 'export function sndClick() {}',
  armor: 'export const ARMOR_SLOT_COUNT = 4; export const armorSlots = [null, null, null, null];\n' +
    'export function unequipArmor() {}',
};
const uiStubs = {
  name: 'crafting-grid-contracts-ui-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/crafting')) return null;
    const m = /^\.\/(inventory|creative|player|input|audio|armor)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { crafting_grid_contracts: entryPath },
  platform: 'node',
  plugins: [uiStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'crafting_grid_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);
const { B, RECIPES, matchRecipe, consumeGridOnce, countCraftable, craftTableState, recipeBookState, craftTableUiPut } = M as {
  B: typeof import('../../src/blocks');
  RECIPES: import('../../src/crafting').Recipe[];
  matchRecipe: typeof import('../../src/crafting')['matchRecipe'];
  consumeGridOnce: typeof import('../../src/crafting')['consumeGridOnce'];
  countCraftable: typeof import('../../src/crafting')['countCraftable'];
  craftTableState: typeof import('../../src/crafting')['craftTableState'];
  recipeBookState: typeof import('../../src/crafting')['recipeBookState'];
  craftTableUiPut: typeof import('../../src/crafting')['craftTableUiPut'];
};

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

type Grid = Array<{ type: number; count: number } | null>;
const empty = (): Grid => new Array(9).fill(null);
const put = (g: Grid, idx: number, type: number, count = 1) => { g[idx] = { type, count }; };

/** 按 shaped 图案在 (r0,c0) 锚点摆网格；mirror = 水平翻转（官方允许的镜像摆放）。 */
function gridFromPattern(pattern: string[], key: Record<string, number>, r0 = 0, c0 = 0, mirror = false): Grid {
  const g = empty();
  const w = Math.max(...pattern.map(row => row.length));
  pattern.forEach((row, i) => {
    const chars = row.padEnd(w, ' ').split('');
    if (mirror) chars.reverse();
    chars.forEach((ch, j) => {
      if (ch === ' ') return;
      g[(r0 + i) * 3 + (c0 + j)] = { type: key[ch], count: 1 };
    });
  });
  return g;
}
/** shapeless：材料按清单顺序逐格摆放（顺序无关是断言目标，摆放顺序随意）。 */
function gridFromIngredients(ingredients: number[]): Grid {
  const g = empty();
  ingredients.forEach((t, i) => put(g, i, t));
  return g;
}
const find = (out: number, n = 1) => {
  const r = RECIPES.find(x => x.out === out && x.n === n);
  check(!!r, `recipe out=${out} n=${n} exists`);
  return r!;
};

/* —— 1. 配方表完整性：60 条旧产物一个不少（旧列表配方 → 新表达的硬验收）—— */
const EXPECTED: Array<[number, number]> = [
  [616, 1], // R28 奇观罗盘（IT_WONDER_COMPASS = 616）
  [619, 1], // R29 合金锭（碎片×4+金锭×4）
  [619, 1], // R51 残骸直炼变体（残骸×4+金锭×4，与碎片链并存——同产物双配方）
  [620, 1], [621, 1], [622, 1], [623, 1], [624, 1], // R29 合金工具 ×5
  [625, 1], [626, 1], [627, 1], [628, 1], // R29 合金盔甲 ×4
  [629, 1], [630, 1], [631, 1], [632, 1], // R30 工作站 ×4
  [634, 1], // R34 凋灵召唤符
  [637, 1], // R35 信标
  ...Array.from({ length: 16 }, (_, i) => [701 + i, 1] as [number, number]), // R39 染色陶瓦 ×16
  ...Array.from({ length: 16 }, (_, i) => [749 + i, 3] as [number, number]), // R39 地毯 ×16（n=3）
  [768, 4], [769, 4], [770, 4], // R39 磨制石 ×3
  [786, 1], // R39 雪块
  [807, 4], [810, 4], [813, 4], // R39 木板 ×3
  [822, 1], [654, 1], [658, 1], [659, 1], // R39 物品族 ×4（白染料/烟花星/漏斗矿车/TNT 矿车）
  [840, 1], [B.IT_SLIME_BALL, 9], [841, 1], // R40 粘液块/粘液球×9/蜂蜜块 ×3
  [B.IT_HONEY_BOTTLE, 4], // R41 蜂蜜块反向拆解（容器返还）
  [B.IT_ARMOR_STAND, 1], // R14-A 盔甲架配方
  [B.REDSTONE_BLOCK, 1], [B.IT_REDSTONE, 9], [B.IT_REPEATER, 1], // D433 红石 II
  [B.IT_COMPARATOR, 1], // D434 红石 III
  [B.DISPENSER, 1], [B.DROPPER, 1], // D444 发射器/投掷器
  [B.HOPPER, 1], // D448 漏斗
  [B.OBSERVER, 1], // D453 观察者
  [B.RAIL_X, 16], [B.PRAIL_X_OFF, 6], [B.DRAIL_X_OFF, 6], // D466 铁轨三件套
  [B.IT_MINECART, 1], // D472 矿车
  [B.GLASS_PANE, 16], [B.IRON_BARS, 16], [B.LANTERN, 1], [B.IT_COOKIE, 8], // D571 建筑补块（R85 曲奇改官方 2 小麦 + 1 可可豆 → 8）
  [B.IT_ENDER_EYE, 1],
  [B.SMITHING_TABLE, 1], // D588 锻造台 // D583 末影之眼
  [B.DAYLIGHT_SENSOR, 1], [B.TARGET_BLOCK, 1], [B.PISTON_BASE, 1], [B.STICKY_PISTON_BASE, 1], // D613 红石 V
  [431, 4], // R79 碗（3 木板 V 形 → 4）
  [B.IT_BEETROOT_SOUP, 1], // R79 甜菜汤（6 甜菜根 + 碗）
  [962, 1], [B.IT_WHEAT, 9], // R79 干草块 9 小麦 → 1 / 1 → 9 小麦
  [958, 1], [960, 1], // R79 轻质/重质测重压力板
  [950, 1], // R79 陷阱箱子（箱子+绊线钩）
  [B.IT_STICK, 4], [B.IT_BREAD, 1], [B.IT_ARROW, 4], [B.BOOKSHELF, 1], [B.GLOWSTONE, 1],
  [B.IT_PICK_D, 1], [B.IT_PICK_G, 1], [B.IT_SWORD_D, 1], [B.IT_SWORD_G, 1], [B.IT_AXE_D, 1], [B.IT_SHOVEL_D, 1],
  [B.PLANKS, 4], [B.TORCH, 4], [B.IT_SWORD_W, 1], [B.IT_PICK_W, 1], [B.IT_SWORD_S, 1], [B.IT_PICK_S, 1],
  [B.IT_SWORD_I, 1], [B.IT_PICK_I, 1], [B.IT_AXE_I, 1], [B.IT_SHOVEL_I, 1],
  [B.IRON_BLOCK, 1], [B.IT_IRON_INGOT, 9], [B.GOLD_BLOCK, 1], [B.IT_GOLD_INGOT, 9],
  [B.DIAMOND_BLOCK, 1], [B.IT_DIAMOND, 9], [B.COPPER_BLOCK, 1], [B.IT_COPPER_INGOT, 9],
  [B.EMERALD_BLOCK, 1], [B.IT_EMERALD, 9], [B.LAPIS_BLOCK, 1], [B.IT_LAPIS, 9],
  [B.IT_SHOVEL_W, 1], [B.IT_SHOVEL_S, 1], [B.IT_SHOVEL_G, 1], [B.IT_AXE_G, 1], [B.IT_SHEARS, 1],
  [B.FURNACE, 1], [B.ENCHANTING_TABLE, 1], [B.CHEST, 1], [B.BED, 1], [B.STONE_BRICKS, 4], [B.IT_BOW, 1],
  [B.CRAFTING_TABLE, 1],
  // —— Day9 染料系统 32 条（花→染料 6 / 青金石→蓝染料 1 / 调和 9 / 染羊毛 16）——
  [B.IT_DYE_RED, 1], [B.IT_DYE_YELLOW, 1], [B.IT_DYE_MAGENTA, 1], [B.IT_DYE_BLUE, 1], [B.IT_DYE_LIGHT_GRAY, 1], [B.IT_DYE_LIGHT_GRAY, 1],
  [B.IT_DYE_BLUE, 1], [B.IT_DYE_ORANGE, 1], [B.IT_DYE_LIGHT_BLUE, 1], [B.IT_DYE_CYAN, 1], [B.IT_DYE_PINK, 1],
  [B.IT_DYE_LIME, 1], [B.IT_DYE_PURPLE, 1], [B.IT_DYE_MAGENTA, 1], [B.IT_DYE_GRAY, 1], [B.IT_DYE_LIGHT_GRAY, 1],
  [B.WOOL_RED, 1], [B.WOOL_YELLOW, 1], [B.WOOL_LIME, 1], [B.WOOL_GREEN, 1], [B.WOOL_BLUE, 1], [B.WOOL_LIGHT_BLUE, 1],
  [B.WOOL_ORANGE, 1], [B.WOOL_PURPLE, 1], [B.WOOL_MAGENTA, 1], [B.WOOL_PINK, 1], [B.WOOL_BROWN, 1], [B.WOOL_BLACK, 1],
  [B.WOOL_GRAY, 1], [B.WOOL_LIGHT_GRAY, 1], [B.WOOL_WHITE, 1], [B.WOOL_CYAN, 1],
  [B.IT_SUGAR, 1], [B.IT_PAPER, 3], [B.IT_BOOK, 1], [B.MELON, 1], [B.IT_MELON_SLICE, 9],
  [B.IT_LEATHER_HELMET, 1], [B.IT_LEATHER_CHESTPLATE, 1], [B.IT_LEATHER_LEGGINGS, 1], [B.IT_LEATHER_BOOTS, 1],
  [B.IT_HELMET, 1], [B.IT_CHESTPLATE, 1], [B.IT_IRON_LEGGINGS, 1], [B.IT_IRON_BOOTS, 1],
  [B.IT_GOLD_HELMET, 1], [B.IT_GOLD_CHESTPLATE, 1], [B.IT_GOLD_LEGGINGS, 1], [B.IT_GOLD_BOOTS, 1],
  [B.IT_DIAMOND_HELMET, 1], [B.IT_DIAMOND_CHESTPLATE, 1], [B.IT_DIAMOND_LEGGINGS, 1], [B.IT_DIAMOND_BOOTS, 1],
  // —— Day22 食物深度 3 条（南瓜派/蛋糕/金胡萝卜）——
  [B.IT_PUMPKIN_PIE, 1], [B.IT_CAKE, 1], [B.IT_GOLDEN_CARROT, 1],
  // —— 批 F（D31-34）：TNT/木门×3/铁门/酿造台/玻璃瓶×3 ——
  // D62：5 条药水快捷配方移出工作台（改由酿造台产出，见 src/brew_rules.ts）
  [B.TNT, 1], [B.DOOR_WOOD, 3], [B.DOOR_IRON, 1], [B.BREWING_STAND, 1],
  [B.IT_GLASS_BOTTLE, 3],
  [B.IT_SADDLE, 1], // 批 G：鞍（皮革×3）
  // —— D63+：盾牌（板×6 + 铁锭）/ 金苹果（金锭×8 + 苹果）/ 拴绳（线×5；蛋糕改用奶桶×3 但产物不变）——
  [B.IT_SHIELD, 1], [B.IT_GAPPLE, 1], [B.IT_LEAD, 1],
  [B.IT_PAINTING, 1], // D88：画（木棍×8 + 羊毛×1，官方 Painting）
  [B.IT_CROSSBOW, 1], [B.IT_TRIPWIRE_HOOK, 2], // D89：弩 / 绊线钩（官方 Crossbow / Tripwire Hook）
  [B.IT_FIREWORK_ROCKET, 1], // D93：烟花火箭（纸 + 火药）
  // —— 第四轮批次 A（D104-108）：打火石 / 附魔金苹果 / 药水箭 ×16（每配方产 8 支）——
  [B.IT_FLINT_AND_STEEL, 1], [B.IT_ENCH_GOLDEN_APPLE, 1],
  // —— 第四轮批次 C（D114-118）：金粒链 / 闪烁西瓜 ——
  [B.IT_GOLD_NUGGET, 9], [B.IT_GOLD_INGOT, 1], [B.IT_GLISTERING_MELON, 1],
  // —— 第四轮批次 E（D124-128）：烟花飞行层级 ——
  [B.IT_FIREWORK_2, 1], [B.IT_FIREWORK_3, 1],
  // —— 第五轮批次 G（D133-137）：兔子皮→皮革 ——
  [B.IT_LEATHER, 1],
  // —— R6-D（D182/183）：指南针/时钟 ——
  [B.IT_COMPASS, 1], [B.IT_CLOCK, 1],
  // —— R7-C（D206）：墨囊 → 黑染料 ——
  [B.IT_DYE_BLACK, 1],
  ...B.TIPPED_OF_SPLASH.map(x => [x[1], 8] as [number, number]),
  // —— R77 建筑装饰 VII（石英砖 831 + 瓷砖三形 939-941 + 末地石砖 945；海晶石无配方创造直取）——
  [831, 4], [939, 4], [940, 6], [941, 6], [945, 4],
  // —— R81 地质方块批量（深板岩链 3 / 红砂岩 2 / 砂土 1 / 骨块 2 / 下界疣块 2 / 三形 57 条）——
  [B.POLISHED_DEEPSLATE, 4], [B.DEEPSLATE_BRICKS, 4], [B.DEEPSLATE_TILES, 4],
  [B.RED_SANDSTONE, 1], [B.CUT_RED_SANDSTONE, 4], [B.COARSE_DIRT, 4],
  [B.BONE_BLOCK, 1], [B.IT_BONE_MEAL, 9], [B.NETHER_WART_BLOCK, 1], [B.IT_NETHER_WART, 4],
  ...B.GEO_TRIAD_MATERIALS.flatMap((mat, m) => [
    [B.geoTriadId(m, 0), 4], [B.geoTriadId(m, 1), 6], [B.geoTriadId(m, 2), 6],
  ] as Array<[number, number]>),
  // —— R82（第4波）染色装饰与木族批量（混凝土粉末 16 / 染色蜡烛 16 / 染色床 16 / 木材族 6 / 南瓜灯 1）——
  ...Array.from({ length: 16 }, (_, i) => [B.CONCRETE_POWDER_BASE + i, 8] as [number, number]), // 4 沙+4 砂砾+染料 → 8 粉末
  ...Array.from({ length: 16 }, (_, i) => [B.CANDLE_DYE_BASE + i, 1] as [number, number]), // 蜡烛 + 染料
  ...Array.from({ length: 16 }, (_, c) => [B.extBedOf(0, false, c), 1] as [number, number]), // 床 + 染料（官方 Any bed + dye）
  ...B.WOOD_PLANK_IDS.map((planks) => [planks, 4] as [number, number]), // 原木 → 4 木板
  [B.JACK_O_LANTERN, 1], // 雕刻南瓜 + 火把
  // —— 第5波（2026-11-21）斧/锄缺失材质补全 + 矛（官方 Mounts of Mayhem）——
  [B.IT_AXE_W, 1], [B.IT_AXE_S, 1], // 木斧/石斧（官方 /w/Axe 五材质补齐）
  [B.IT_HOE_W, 1], [B.IT_HOE_S, 1], [B.IT_HOE_I, 1], [B.IT_HOE_G, 1], [B.IT_HOE_D, 1], // 锄五材质（官方 /w/Hoe）
  [B.IT_SPEAR_W, 1], [B.IT_SPEAR_S, 1], [B.IT_SPEAR_I, 1], [B.IT_SPEAR_D, 1], [B.IT_SPEAR_G, 1], [B.IT_SPEAR_C, 1], // 矛 ×6（合金矛走锻造台）
  // —— 第6波（2026-11-21）岩浆膏（官方烈焰粉 + 粘液球 → 1，抗火药水酿造材料）——
  [B.IT_MAGMA_CREAM, 1],
  [B.CONDUIT, 1], // 第6波：潮涌核心（官方 1 鹦鹉螺壳 + 1 海洋之心）
  // —— R85（第7波）农业作物与食物合成链（+14 条）——
  [B.IT_MUSHROOM_STEW, 1], // 红+棕蘑菇+碗
  [B.IT_RABBIT_STEW, 1], [B.IT_RABBIT_STEW, 1], // 兔肉煲（红/棕蘑菇两变体）
  [B.IT_SUSPICIOUS_STEW_DANDELION, 1], [B.IT_SUSPICIOUS_STEW_POPPY, 1], [B.IT_SUSPICIOUS_STEW_ALLIUM, 1],
  [B.IT_SUSPICIOUS_STEW_CORNFLOWER, 1], [B.IT_SUSPICIOUS_STEW_AZURE_BLUET, 1], [B.IT_SUSPICIOUS_STEW_OXEYE_DAISY, 1],
  [B.DRIED_KELP_BLOCK, 1], [B.IT_DRIED_KELP, 9], // 干海带块 9 ⇄ 9
  [B.BAMBOO_BLOCK, 1], [B.IT_BAMBOO, 9], // 竹块 9 ⇄ 9
  [B.SCAFFOLDING, 6], // 6 竹 + 1 线 → 6
  // —— 第8波（2026-11-21）铜质装备 + 皮革马铠 ——
  [B.IT_SWORD_C, 1], [B.IT_PICK_C, 1], [B.IT_AXE_C, 1], [B.IT_SHOVEL_C, 1], [B.IT_HOE_C, 1],
  [B.IT_COPPER_HELMET, 1], [B.IT_COPPER_CHESTPLATE, 1], [B.IT_COPPER_LEGGINGS, 1], [B.IT_COPPER_BOOTS, 1],
  [B.IT_HORSE_ARMOR_LEATHER, 1],
  // 第9波：海龟壳 / 狼铠 / 火把花→橙染料 / 瓶子草→青染料
  [B.IT_TURTLE_SHELL, 1], [B.IT_WOLF_ARMOR, 1], [261, 1], [265, 1],
  // 第13波：活板门 ×3 / 栅栏 / 栅栏门 / 钟 / 避雷针 / 激活铁轨
  [B.TRAPDOOR_WOOD_BASE, 2], [B.TRAPDOOR_IRON_BASE, 1], [B.TRAPDOOR_COPPER_BASE, 1],
  [B.OAK_FENCE, 3], [B.FENCE_GATE, 1], [B.BELL, 1], [B.LIGHTNING_ROD, 1], [B.ARAIL_X_OFF, 6],
  // 第14波：铜族 24（切制/三形/格栅/铜灯 ×4 阶段）+ 铜门 / 讲台 / 合成器 3
  ...[0, 1, 2, 3].flatMap(s => [
    [B.cutCopperId(s), 4], [B.copperStairId(s), 4], [B.copperSlabId(s), 6],
    [B.copperWallId(s), 6], [B.copperGrateId(s), 4], [B.copperBulbId(s, false), 4],
  ] as Array<[number, number]>),
  [B.copperDoorId(0, false), 3], [B.lecternId(0, false), 1], [B.crafterId(0, false), 1],
  // R83 下界深化 9 条：下界砖 / 红砖 / 錾制 / 楼梯 / 台阶 / 灵魂火把 / 灵魂灯笼 / 重生锚 / 磨制玄武岩
  [B.NETHER_BRICKS, 1], [B.RED_NETHER_BRICKS, 1], [B.CHISELED_NETHER_BRICKS, 1],
  [B.NETHER_BRICK_STAIRS, 4], [B.NETHER_BRICK_SLAB, 6],
  [B.SOUL_TORCH, 4], [B.SOUL_LANTERN, 1], [B.RESPAWN_ANCHOR_BASE, 1], [B.POLISHED_BASALT, 4],
  // 第15波：梯子 / 告示牌 / 木桶 / 高炉 / 切石机 / 制箭台 / 紫水晶块 / 滴水石块
  [B.LADDER_BASE, 3], [B.SIGN_STAND, 3], [B.BARREL, 1], [B.BLAST_FURNACE, 1],
  [B.STONECUTTER, 1], [B.FLETCHING_TABLE, 1], [B.AMETHYST_BLOCK, 1], [B.DRIPSTONE_BLOCK, 1],
  // 第12波 末地深化（同批伙伴）：末地烛 / 紫珀块 / 末影箱
  [B.END_ROD, 4], [B.PURPUR, 4], [B.ENDER_CHEST, 1],
  // 第16波：刷子 / 重锤 / 海洋·林地探险家地图
  [B.IT_BRUSH, 1], [B.IT_MACE, 1], [B.IT_OCEAN_EXPLORER_MAP, 1], [B.IT_WOODLAND_EXPLORER_MAP, 1],
  // 第17波：营火（3 木棍 + 3 原木 + 1 煤）
  [B.CAMPFIRE, 1],
  // 遗留边界补齐：木板楼梯/台阶 14 条 / 悬挂式告示牌 / 蜡烛 / 铁链 / 铁粒 ⇄ 铁锭
  // （木墙无官方配方，且任意 6 木板配方与门/活板门输入歧义——只注册方块，见 crafting.ts）
  ...B.WOOD_TRIAD_MATERIALS.flatMap((mat, m) => [
    [B.woodTriadId(m, 0), 4], [B.woodTriadId(m, 1), 6],
  ] as Array<[number, number]>),
  [B.HANGING_SIGN_CEIL, 6], [B.CANDLE, 1], [B.IT_CHAIN, 1],
  [B.IT_IRON_NUGGET, 9], [B.IT_IRON_INGOT, 1],
];
// 拴绳配方（官方 1.21.90+：线×5）
{
  const lead = RECIPES.filter(r => r.out === B.IT_LEAD);
  check(lead.length === 1 && lead[0]!.kind === 'shapeless' && lead[0]!.ingredients.length === 5
    && lead[0]!.ingredients.every(t => t === B.IT_STRING), 'lead recipe: 5 string (official)');
}
// 画配方（官方 Painting：木棍×8 + 任意羊毛×1；本项目用白色羊毛）
{
  const painting = RECIPES.filter(r => r.out === B.IT_PAINTING);
  check(painting.length === 1 && painting[0]!.kind === 'shaped' && painting[0]!.pattern?.length === 3
    && painting[0]!.cost.some(c => c[0] === B.IT_STICK && c[1] === 8)
    && painting[0]!.cost.some(c => c[0] === B.WOOL_WHITE && c[1] === 1), 'painting recipe: 8 sticks + 1 wool');
}
// D89：弩（3 木棍 + 2 线 + 1 铁锭 + 1 绊线钩）与绊线钩（铁锭/木棍/木板 竖排 → 2）
{
  const hook = RECIPES.filter(r => r.out === B.IT_TRIPWIRE_HOOK);
  check(hook.length === 1 && hook[0]!.kind === 'shaped' && hook[0]!.n === 2
    && hook[0]!.cost.some(c => c[0] === B.IT_IRON_INGOT && c[1] === 1)
    && hook[0]!.cost.some(c => c[0] === B.IT_STICK && c[1] === 1)
    && hook[0]!.cost.some(c => c[0] === B.PLANKS && c[1] === 1), 'tripwire hook recipe: iron ingot + stick + planks -> 2');
  const cb = RECIPES.filter(r => r.out === B.IT_CROSSBOW);
  check(cb.length === 1 && cb[0]!.kind === 'shaped' && cb[0]!.n === 1
    && cb[0]!.cost.some(c => c[0] === B.IT_STICK && c[1] === 3)
    && cb[0]!.cost.some(c => c[0] === B.IT_STRING && c[1] === 2)
    && cb[0]!.cost.some(c => c[0] === B.IT_IRON_INGOT && c[1] === 1)
    && cb[0]!.cost.some(c => c[0] === B.IT_TRIPWIRE_HOOK && c[1] === 1),
    'crossbow recipe: 3 sticks + 2 string + iron ingot + tripwire hook (official)');
}
// 第四轮批次 A（D104-108）：打火石（燧石+铁锭）/ 附魔金苹果（金块×8 环绕金苹果）/ 药水箭（箭+喷溅 → 8 支）
{
  const fl = RECIPES.filter(r => r.out === B.IT_FLINT_AND_STEEL);
  check(fl.length === 1 && fl[0]!.kind === 'shapeless' && fl[0]!.ingredients?.length === 2
    && fl[0]!.ingredients?.includes(B.IT_FLINT) && fl[0]!.ingredients?.includes(B.IT_IRON_INGOT),
    'flint and steel: flint + iron ingot (shapeless)');
  const ea = RECIPES.filter(r => r.out === B.IT_ENCH_GOLDEN_APPLE);
  check(ea.length === 1 && ea[0]!.kind === 'shaped'
    && ea[0]!.cost.some(c => c[0] === B.GOLD_BLOCK && c[1] === 8)
    && ea[0]!.cost.some(c => c[0] === B.IT_GAPPLE && c[1] === 1),
    'enchanted golden apple: 8 gold blocks surrounding golden apple (official)');
  const ta = RECIPES.filter(r => r.out === B.IT_TIPPED_POISON);
  check(ta.length === 1 && ta[0]!.kind === 'shapeless' && ta[0]!.n === 8
    && ta[0]!.ingredients?.includes(B.IT_ARROW) && ta[0]!.ingredients?.includes(B.IT_SPLASH_POISON),
    'tipped arrow: arrow + splash potion -> 8 (Bedrock recipe)');
  check(RECIPES.filter(r => B.TIPPED_IDS.has(r.out) && r.n === 8).length === 19, '19 tipped arrow recipes (one per splash; R9-F +3 slowness)');
}
// R40 粘液块 / 蜂蜜块（官方 /w/Slime_Block、/w/Honey_Block 的 Crafting 表）
{
  const sb = RECIPES.filter(r => r.out === 840);
  check(sb.length === 1 && sb[0]!.kind === 'shaped' && sb[0]!.pattern?.join('|') === 'SSS|SSS|SSS'
    && sb[0]!.key?.S === B.IT_SLIME_BALL && sb[0]!.n === 1, '9 粘液球 → 1 粘液块（3×3）');
  const ball = RECIPES.filter(r => r.out === B.IT_SLIME_BALL && r.n === 9);
  check(ball.length === 1 && ball[0]!.kind === 'shapeless' && ball[0]!.ingredients?.length === 1
    && ball[0]!.ingredients?.[0] === 840, '1 粘液块 → 9 粘液球（官方反向拆解）');
  const hb = RECIPES.filter(r => r.out === 841);
  check(hb.length === 1 && hb[0]!.kind === 'shaped' && hb[0]!.pattern?.join('|') === 'HH|HH'
    && hb[0]!.key?.H === B.IT_HONEY_BOTTLE, '4 蜂蜜瓶 → 1 蜂蜜块（2×2，官方 2×2 网格即可）');
  // R41 翻转：容器返还通道落地，反向拆解已收录（官方 1 块 + 4 瓶 → 4 蜂蜜瓶，玻璃瓶消耗即返还）
  const rev = RECIPES.filter(r => r.out === B.IT_HONEY_BOTTLE && r.n === 4);
  check(rev.length === 1 && rev[0]!.kind === 'shapeless'
    && rev[0]!.ingredients?.length === 5
    && rev[0]!.ingredients?.filter(t => t === B.IT_GLASS_BOTTLE).length === 4
    && rev[0]!.ingredients?.includes(841)
    && rev[0]!.containers?.length === 1 && rev[0]!.containers?.[0][0] === B.IT_GLASS_BOTTLE && rev[0]!.containers?.[0][1] === 4,
    '蜂蜜块反向拆解：1 块 + 4 玻璃瓶 → 4 蜂蜜瓶，容器返还 4 玻璃瓶');
  const cake = RECIPES.filter(r => r.out === B.IT_CAKE);
  check(cake.length === 1 && cake[0]!.containers?.length === 1
    && cake[0]!.containers?.[0][0] === B.IT_BUCKET && cake[0]!.containers?.[0][1] === 3,
    '蛋糕配方容器返还 3 空桶（官方语义，R41 通道）');
}
check(RECIPES.length === 488, `recipe count preserved: 488（444 + R83 下界深化 +9：下界砖 / 红砖 / 錾制 / 楼梯 / 台阶 / 灵魂火把 / 灵魂灯笼 / 重生锚 / 磨制玄武岩） (got ${RECIPES.length})`);
{
  const actual = RECIPES.map(r => `${r.out}:${r.n}`).sort();
  const expected = EXPECTED.map(([t, n]) => `${t}:${n}`).sort();
  check(JSON.stringify(actual) === JSON.stringify(expected), 'old product multiset fully preserved (out:n pairs)');
}

/* —— 2. 构建器不变量：cost / pattern / ingredients / result 互相一致 —— */
for (const r of RECIPES) {
  const want = new Map<number, number>();
  if (r.kind === 'shaped') {
    check(!!r.pattern && !!r.key && r.pattern.length <= 3 && r.pattern[0].length <= 3, `shaped ${r.out} fits 3x3`);
    for (const row of r.pattern!) for (const ch of row) {
      if (ch === ' ') continue;
      const t = r.key![ch];
      check(t !== undefined, `shaped ${r.out}: key has char '${ch}'`);
      want.set(t, (want.get(t) ?? 0) + 1);
    }
  } else {
    check(!!r.ingredients && r.ingredients!.length >= 1 && r.ingredients!.length <= 9, `shapeless ${r.out} ingredient count`);
    for (const t of r.ingredients!) want.set(t, (want.get(t) ?? 0) + 1);
  }
  const got = new Map<number, number>(r.cost.map(([t, q]) => [t, q]));
  check(want.size === got.size && [...want].every(([t, q]) => got.get(t) === q), `cost matches pattern for out=${r.out}`);
  check(r.result.type === r.out && r.result.count === r.n, `result mirrors legacy out/n for out=${r.out}`);
}

/* —— 3. 全部旧配方在新匹配器下可合成（遍历：构造图案网格 → 命中同一产物）——
 * R79 边界豁免：轻质测重板（1 金锭 shaped 1×1）与「金锭 → 9 金粒 shapeless」输入完全相同
 * （单格金锭），matcher 按 RECIPES 顺序先命中金粒——原版 JE 注册顺序下金粒同样优先
 * （1 gold ingot in grid → nuggets），实机经配方书指定合成目标，不影响可获得性。
 * 轻质板配方的数据级断言在 r79_quick_wins.ts。 */
for (const r of RECIPES) {
  if (r.out === 958 /* LIGHT_WEIGHTED_PLATE */) continue; // 输入歧义豁免（见上）
  const g = r.kind === 'shaped' ? gridFromPattern(r.pattern!, r.key!) : gridFromIngredients(r.ingredients!);
  const m = matchRecipe(g);
  check(!!m && m.out.type === r.out && m.out.count === r.n, `old recipe still crafts under new matcher: out=${r.out} n=${r.n} got=${m?.out.type}:${m?.out.count}`);
}

/* —— 4. shaped 平移：图案在 3×3 内任意位置 —— */
{
  const bricks = find(B.STONE_BRICKS, 4); // 2×2
  check(bricks.kind === 'shaped' && bricks.pattern![0] === 'SS', 'stone bricks is the official 2x2 shaped');
  for (const [r0, c0] of [[0, 0], [0, 1], [1, 0], [1, 1]] as const) {
    const g = gridFromPattern(bricks.pattern!, bricks.key!, r0, c0);
    check(matchRecipe(g)?.recipe === bricks, `stone bricks matches at offset (${r0},${c0})`);
  }
  const stick = RECIPES[0]; // 1×2 竖排
  check(stick.out === B.IT_STICK && stick.pattern![0] === 'P' && stick.pattern![1] === 'P', 'sticks = 2 planks stacked (official)');
  for (const [r0, c0] of [[0, 0], [0, 2], [1, 1]] as const) {
    check(matchRecipe(gridFromPattern(stick.pattern!, stick.key!, r0, c0))?.recipe === stick, `sticks translate to (${r0},${c0})`);
  }
  const axe = find(B.IT_AXE_I); // 2×3，左右两列都可（平移）
  for (const c0 of [0, 1] as const) {
    check(matchRecipe(gridFromPattern(axe.pattern!, axe.key!, 0, c0))?.recipe === axe, `iron axe translates to column ${c0}`);
  }
  // 工作台语义同款：3×3 占满型配方（铁块）只有一种摆法，但居中/贴边等价——9 格占满无平移空间
  const ironBlock = find(B.IRON_BLOCK);
  check(matchRecipe(gridFromPattern(ironBlock.pattern!, ironBlock.key!))?.recipe === ironBlock, 'full 3x3 iron block matches');
}

/* —— 5. shaped 镜像：官方「可水平翻转、不可垂直翻转、不旋转」—— */
{
  const axe = find(B.IT_AXE_I);
  check(matchRecipe(gridFromPattern(axe.pattern!, axe.key!, 0, 0, true))?.recipe === axe,
    'mirrored iron axe (head on the right) matches — wiki: "They can also be flipped horizontally"');
  const shears = find(B.IT_SHEARS);
  check(matchRecipe(gridFromPattern(shears.pattern!, shears.key!))?.recipe === shears
    && matchRecipe(gridFromPattern(shears.pattern!, shears.key!, 0, 0, true))?.recipe === shears,
    'shears craft in both diagonal orientations (mirror)');
  const bow = find(B.IT_BOW);
  check(matchRecipe(gridFromPattern(bow.pattern!, bow.key!))?.recipe === bow
    && matchRecipe(gridFromPattern(bow.pattern!, bow.key!, 0, 0, true))?.recipe === bow,
    'bow crafts with the string on the right or on the left (wiki bow example)');
  const pick = find(B.IT_PICK_W);
  const flipped = gridFromPattern([' S ', ' S ', 'PPP'], pick.key!); // 手工垂直翻转
  check(matchRecipe(flipped) === null, 'vertically flipped pickaxe does NOT match (wiki: no vertical flip)');
  const bread = find(B.IT_BREAD);
  check(bread.kind === 'shaped' && bread.pattern![0] === 'WWW', 'bread is a horizontal row of 3 wheat (official)');
  check(matchRecipe(gridFromPattern(['W', 'W', 'W'], bread.key!)) === null,
    'bread placed as a column does NOT match (no rotation)');
}

/* —— 6. shapeless：多重集合相等，顺序无关 —— */
{
  const glow = find(B.GLOWSTONE);
  check(glow.kind === 'shapeless' && glow.ingredients!.length === 4, 'glowstone = 4 dust, shapeless (official)');
  const g = empty();
  for (const c of [0, 3, 5, 8]) put(g, c, B.IT_GLOWSTONE_DUST);
  check(matchRecipe(g)?.recipe === glow && matchRecipe(g)!.out.count === 1, 'glowstone dust scattered anywhere still matches');
  const decomp = find(B.IT_LAPIS, 9);
  check(decomp.kind === 'shapeless', 'lapis decompose is shapeless');
  const g2 = empty();
  put(g2, 8, B.LAPIS_BLOCK);
  check(matchRecipe(g2)?.recipe === decomp && matchRecipe(g2)!.out.count === 9, 'lapis block in any single cell -> 9 lapis');
  const planks = find(B.PLANKS, 4);
  const g3 = empty();
  put(g3, 4, B.LOG);
  check(matchRecipe(g3)?.recipe === planks && matchRecipe(g3)!.out.count === 4, 'one log anywhere -> 4 planks (shapeless)');
}

/* —— 7. 空网格 / 部分材料 → null；只看类型不看堆叠数 —— */
check(matchRecipe(empty()) === null, 'empty grid matches nothing');
{
  const g = empty();
  put(g, 4, B.IT_WHEAT);
  check(matchRecipe(g) === null, 'single wheat matches nothing');
  const torch = find(B.TORCH, 4);
  const g1 = gridFromPattern(torch.pattern!, torch.key!);
  const g2 = gridFromPattern(torch.pattern!, torch.key!);
  g2[0]!.count = 64; // 煤堆 64 件
  check(matchRecipe(g1)?.recipe === torch && matchRecipe(g2)?.recipe === torch,
    'matcher is type-only: a 64-stack matches like a single item');
  check(matchRecipe(g2)!.out.count === 4, 'torch yields 4');
}

/* —— 8. 产物数量（含官方 ×4 组）—— */
{
  check(find(B.IT_STICK, 4).n === 4 && find(B.PLANKS, 4).n === 4 && find(B.IT_ARROW, 4).n === 4
    && find(B.STONE_BRICKS, 4).n === 4, 'sticks/planks/arrows/stone bricks craft x4');
  const sword = matchRecipe(gridFromPattern(['D', 'D', 'S'], { D: B.IT_DIAMOND, S: B.IT_STICK }));
  check(sword !== null && sword.out.type === B.IT_SWORD_D && sword.out.count === 1, 'diamond sword yields 1');
  check(sword !== null && sword.out.dur === B.durabilityFor(B.IT_SWORD_D), 'crafted tool carries fresh durability');
}

/* —— 9. 9⇄块双向（含 lapis 契约依赖的旧 cost 形状）—— */
{
  const pairs: Array<[number, number, number]> = [
    [B.IRON_BLOCK, B.IT_IRON_INGOT, 1], [B.GOLD_BLOCK, B.IT_GOLD_INGOT, 1],
    [B.DIAMOND_BLOCK, B.IT_DIAMOND, 1], [B.COPPER_BLOCK, B.IT_COPPER_INGOT, 1],
    [B.EMERALD_BLOCK, B.IT_EMERALD, 1], [B.LAPIS_BLOCK, B.IT_LAPIS, 1],
  ];
  for (const [block, ingot] of pairs) {
    const compact = find(block);
    check(compact.kind === 'shaped' && compact.pattern!.length === 3
      && compact.pattern!.every(row => row.length === 3 && !row.includes(' ')),
      `9x -> ${block} is the official full 3x3 shaped`);
    const g = gridFromPattern(compact.pattern!, compact.key!);
    check(matchRecipe(g)?.out.type === block && matchRecipe(g)!.out.count === 1, `9 ingots -> 1 ${block}`);
    const decomp = find(ingot, 9);
    check(decomp.kind === 'shapeless' && decomp.ingredients!.length === 1 && decomp.ingredients![0] === block
      && decomp.cost.length === 1 && decomp.cost[0][0] === block && decomp.cost[0][1] === 1,
      `1 ${block} -> 9 ${ingot} is shapeless with legacy cost shape`);
    const g2 = empty();
    put(g2, 4, block);
    check(matchRecipe(g2)?.out.type === ingot && matchRecipe(g2)!.out.count === 9, `${block} -> 9 ingots anywhere`);
  }
  const lapisCompact = find(B.LAPIS_BLOCK);
  check(lapisCompact.n === 1 && lapisCompact.cost.length === 1 && lapisCompact.cost[0][0] === B.IT_LAPIS && lapisCompact.cost[0][1] === 9,
    'lapis compact keeps legacy cost [[IT_LAPIS,9]] (test/contracts/lapis.ts depends on it)');
}

/* —— 10. 消耗正确（每格 -1、清空置 null、耗尽拒绝）与连续合成上限 —— */
{
  const g = empty();
  put(g, 0, B.PLANKS, 3);
  put(g, 3, B.PLANKS, 2); // 木棍：两格竖排
  check(matchRecipe(g)?.out.type === B.IT_STICK, 'two plank cells vertically = sticks');
  check(countCraftable(g, 64) === 2, 'material-limited crafts = min(3,2) = 2');
  check(consumeGridOnce(g) === true && g[0]!.count === 2 && g[3]!.count === 1, 'consume decrements every occupied cell by 1');
  check(consumeGridOnce(g) === true && g[0]!.count === 1 && g[3] === null, 'cell cleared when count reaches 0');
  check(consumeGridOnce(g) === false, 'third craft refused (remaining bbox 1x1 != 1x2)');
  const gFull = empty();
  for (let i = 0; i < 9; i++) put(gFull, i, B.IT_IRON_INGOT, 9);
  check(countCraftable(gFull, 64) === 9, '9x9 ingots craft 9 blocks (materials bind before the 64 cap)');
  const gStick = empty();
  put(gStick, 0, B.PLANKS, 64);
  put(gStick, 3, B.PLANKS, 64);
  check(countCraftable(gStick, 64) === 16, 'shift-craft cap: 64 output items = 16 stick crafts');
  check(countCraftable(gStick, 8) === 2, 'limit parameter respected (8 sticks = 2 crafts)');
  const gLapis = empty();
  put(gLapis, 4, B.LAPIS_BLOCK, 64);
  check(countCraftable(gLapis, 64) === 7, '64 lapis blocks -> 7 crafts (7x9 = 63 <= 64 output cap)');
  check(consumeGridOnce(g) === false && g[0]!.count === 1, 'materials exhausted: consume refuses and leaves the grid untouched');
}

/* —— 11. UI 状态钩子烟测（fake DOM 下可求值的部分）—— */
{
  const book = recipeBookState();
  check(book.count === RECIPES.length && book.count === 488, 'recipe book lists every recipe (unlock simplified to all-visible; 488 = 444 + R83 +9 + 第15波 +8）');
  check(book.firstRecipe !== null && book.firstRecipe!.out === B.IT_STICK && book.firstRecipe!.n === 4
    && book.firstRecipe!.cost.length === 1 && book.firstRecipe!.cost[0].type === B.PLANKS && book.firstRecipe!.cost[0].count === 2,
    'recipeBookState.firstRecipe exposes the sticks recipe with its material summary');
  const st0 = craftTableState();
  check(st0.open === false && st0.grid.length === 9 && st0.grid.every(s => s === null) && st0.result === null,
    'craftTableState starts closed with an empty grid');
  craftTableUiPut(0, B.PLANKS, 1);
  craftTableUiPut(3, B.PLANKS, 1);
  const st1 = craftTableState();
  check(st1.grid[0]?.type === B.PLANKS && st1.grid[3]?.type === B.PLANKS, 'craftTableUiPut places stacks into the 3x3');
  check(st1.result !== null && st1.result!.type === B.IT_STICK && st1.result!.count === 4,
    'craftTableState.result is the live matchRecipe derivation (sticks)');
}

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
console.log(JSON.stringify({ checks, recipes: RECIPES.length, status: 'PASS' }));
