/* 契约测试：Day8 新作物（甘蔗 / 甜菜根 / 西瓜 / 南瓜茎）+ 染料花世界生成 —— node 直跑：
 *   node test/contracts/crops2.ts
 *
 * 覆盖（数值来源 minecraft.wiki/w/Beetroot_Seeds、/w/Beetroot、/w/Melon、/w/Melon_Seeds、
 * /w/Pumpkin_Seeds、/w/Sugar_Cane、/w/Sugar、/w/Paper、/w/Book、/w/Flower、/w/Pumpkin）：
 *   1. ID/作物族编码：SUGAR_CANE=184、BEETROOT_S0..S3=185-188（官方 4 age）、MELON=189、
 *      MELON_STEM0..S7=190-197、PUMPKIN_STEM0..S7=198-205；CROP_BEETROOT/MELON_STEM/PUMPKIN_STEM。
 *      （任务原计划 182-203/260-262 与既有 IT_LAPIS=182、IT_ENCH_BOOK=183、IT_DYE_RED=260 冲突，
 *      沿用 102→255 迁移先例顺延到物品号段之外的空闲区——见 blocktables.ts 注释。）
 *   2. 甜菜根 4 age 往返 + 分族钳制（cropOfStage(CROP_BEETROOT, 6) 停在 S3）；茎 8 age 往返 +
 *      外观阶段 4（tiles 0-1/2-3/4-6/7）；种子 plant/plantCrop 属性。
 *   3. 掉落：甜菜根成熟 = 根 1 + 种子 1-4（官方 1 + Binomial(3, 4/7)）、未成熟 = 1 种子；
 *      茎 = 0-3 种子随 age 增大（Binomial(3, (age+1)/15)）；瓜 = 3-7 片端点（时运上限 9、
 *      精准采集掉方块本身）；甘蔗 blockLoot 不掉（整串掉落走 crops.notifyCrops 逐格 1）。
 *   4. crops.ts 随机刻：甘蔗破坏整串逐格各掉 1（创造不掉）；甜菜根 4 阶段封顶；
 *      茎成熟后在四邻生成果实且一茎同时一果（官方 StemBlock）；甘蔗自然生长上限 3。
 *   5. 配方走 matchRecipe：甘蔗→糖 1:1（shapeless）、甘蔗×3 横排→纸×3（官方形状）、
 *      纸×3+皮革→书（官方 shapeless）、瓜片×9 ⇄ 西瓜块。
 *   6. 世界生成（seed 1337 自然世界，WORLDGEN_VERSION===10）：
 *      窗口 A（±10 区块，丛林为主）：甘蔗 / 丛林西瓜 / 蒲公英确实生成；
 *      窗口 B（区块 9..23 × -6..8）：4 种新染料花 + 虞美人 + 野生南瓜确实生成；输出确定性。
 *
 * 运行方式说明（为什么自打包）：同 lapis.ts —— src 的无扩展名导入与 config.ts 顶层 DOM 访问
 * 需要 rolldown 打包 + banner shim。crops.ts 的重依赖（world/fx/audio/lighting/weather）以桩
 * 模块替换：world 桩提供 Map 体素存档并复刻 world.setBlock 的「依附物递归 + notifyCrops 钩子」
 * 两行语义，fx 桩收集 spawnDrop；crafting.ts 的 UI 桩同 lapis.ts。其余被测模块
 * （blocks/blocktables/mining/crafting/worldgen/config/crops）全部走真实代码。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', '.tmp');
mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：只聚合被测符号（无顶层逻辑）。'./crops2_stub_world' 由插件映射到 world 桩，
 *    使测试能像真实 world.ts 一样驱动 setBlock（含依附物递归 + notifyCrops 钩子）。—— */
const entryPath = path.join(tmpDir, 'crops2_contracts_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import * as BT from '../../src/blocktables';
import { blockLoot, silkProbe } from '../../src/mining';
import { ENCH_FORTUNE } from '../../src/enchants';
import { matchRecipe, RECIPES } from '../../src/crafting';
import { genChunkData, setWorldGenContext } from '../../src/worldgen';
import { WORLDGEN_VERSION, _setCreative } from '../../src/config';
import { notifyCrops, forceCropGrowth, resetCrops } from '../../src/crops';
import { setBlock as stubSetBlock, getBlock as stubGetBlock } from './crops2_stub_world';
export { B, BT, blockLoot, silkProbe, ENCH_FORTUNE, matchRecipe, RECIPES, genChunkData, setWorldGenContext, WORLDGEN_VERSION, _setCreative, notifyCrops, forceCropGrowth, resetCrops, stubSetBlock, stubGetBlock };
`);

/* —— DOM / 浏览器全局 shim（config.ts / crafting.ts 顶层需要；打包 banner 在模块求值前注入）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/* —— 桩：crops.ts 的重依赖（world = Map 体素存档；fx = 掉落收集；lighting/audio/weather 置空）——
 *  world 桩复刻真实 world.setBlock 与本批相关的两行语义：
 *    1) t===AIR 时上方植物失去依附一并破坏（递归，官方：breaking supporting block uproots）；
 *    2) 每次 setBlock 末尾调用 notifyCrops（经 __cropsNotify 晚绑定注入真实实现，
 *       真实世界里由 world.ts 调用）。 */
const STUB_SOURCE: Record<string, string> = {
  world: `
const store = new Map();
export const chunks = new Map();
export const ckey = (cx, cz) => cx + ',' + cz;
export function getBlock(x, y, z) {
  if (y < 0 || y >= 512) return 0;
  return store.get(x + ',' + y + ',' + z) ?? 0;
}
export function setBlock(x, y, z, t) {
  const key = x + ',' + y + ',' + z;
  const old = store.get(key) ?? 0;
  if (t === 0) {
    const above = store.get(x + ',' + (y + 1) + ',' + z) ?? 0;
    // isPlant 经 __isPlant 注入（虚拟桩模块的相对导入无法解析 src 别名）
    if (globalThis.__isPlant && globalThis.__isPlant(above)) setBlock(x, y + 1, z, 0);
  }
  store.set(key, t);
  if (globalThis.__cropsNotify) globalThis.__cropsNotify(x, y, z, old, t);
}
`,
  fx: 'export function spawnDrop(x, y, z, type) { (globalThis.__drops ||= []).push({ x, y, z, type }); }',
  lighting: 'export function getLightRaw() { return 0xf0; }', // 天空光 15：满足生长光照 ≥ 9
  audio: 'export function playNoise() {} export function sndClick() {}',
  weather: 'export const wCur = { rain: 0 };',
  // —— crafting.ts 的 UI 桩（同 lapis.ts；被测对象只有 RECIPES/matchRecipe 数据）——
  inventory: 'export const slots = new Array(9).fill(null); export const selIdx = 0;\n' +
    'export function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}',
  creative: 'export function showToast() {} export function iconFor() { return null; }',
  player: 'export const keys = {};',
  input: 'export function _setMouseL() {} export function _setMouseR() {}\n' +
    'export function lockPointer() {} export function releaseGameInput() {}\n' +
    'export const overlayEl = { style: {} };',
  armor: 'export const ARMOR_SLOT_COUNT = 4; export const armorSlots = [null, null, null, null];\n' +
    'export function unequipArmor() {}',
};
const uiStubs = {
  name: 'crops2-contracts-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (source.endsWith('crops2_stub_world')) return 'stub:world'; // 入口的测试助手别名
    if (!importer) return null;
    const norm = importer.replace(/\\/g, '/');
    const m = /^\.\/(world|fx|lighting|weather|audio)$/.exec(source);
    if (m && norm.includes('/src/crops')) return 'stub:' + m[1];
    const c = /^\.\/(inventory|creative|player|input|audio|armor)$/.exec(source);
    if (c && norm.includes('/src/crafting')) return 'stub:' + c[1];
    return null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { crops2_contracts: entryPath },
  platform: 'node',
  plugins: [uiStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'crops2_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);
const { B, BT, blockLoot, silkProbe, ENCH_FORTUNE, matchRecipe, RECIPES, genChunkData, setWorldGenContext,
  WORLDGEN_VERSION, _setCreative, notifyCrops, forceCropGrowth, resetCrops, stubSetBlock, stubGetBlock } = M as {
  B: typeof import('../../src/blocks');
  BT: typeof import('../../src/blocktables');
  blockLoot: typeof import('../../src/mining')['blockLoot'];
  silkProbe: typeof import('../../src/mining')['silkProbe'];
  ENCH_FORTUNE: number;
  matchRecipe: typeof import('../../src/crafting')['matchRecipe'];
  RECIPES: { out: number; n: number; kind: string; cost: ReadonlyArray<readonly [number, number]> }[];
  genChunkData: typeof import('../../src/worldgen')['genChunkData'];
  setWorldGenContext: typeof import('../../src/worldgen')['setWorldGenContext'];
  WORLDGEN_VERSION: number;
  _setCreative: (v: boolean) => void;
  notifyCrops: (x: number, y: number, z: number, oldT: number, newT: number) => void;
  forceCropGrowth: () => number;
  resetCrops: () => void;
  stubSetBlock: (x: number, y: number, z: number, t: number) => void;
  stubGetBlock: (x: number, y: number, z: number) => number;
};
// world 桩的 setBlock → notifyCrops 晚绑定（真实世界由 world.ts 调用）；isPlant 注入给依附物递归
(globalThis as Record<string, unknown>).__cropsNotify = notifyCrops;
(globalThis as Record<string, unknown>).__isPlant = B.isPlant;

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }
const stack = (type: number, count = 1) => ({ type, count });
const grid = (...cells: Array<{ type: number; count: number } | null>) => {
  const g: Array<{ type: number; count: number } | null> = [...cells];
  while (g.length < 9) g.push(null);
  return g;
};

/* ============================================================
   1. ID / 作物族编码
============================================================ */
check(WORLDGEN_VERSION === 10, 'WORLDGEN_VERSION at 10 (v10: igloo + outpost + wreck; v9 jungle temple + smithy; v7 flowers etc.)');
check(BT.SUGAR_CANE === 184 && BT.BEETROOT_S0 === 185 && BT.BEETROOT_S3 === 188, 'sugar cane 184, beetroot stages 185-188');
check(BT.MELON === 189, 'melon block 189');
check(BT.MELON_STEM0 === 190 && BT.MELON_STEM7 === 197, 'melon stems 190-197');
check(BT.PUMPKIN_STEM0 === 198 && BT.PUMPKIN_STEM7 === 205, 'pumpkin stems 198-205');
check(BT.CROP_BEETROOT === 3 && BT.CROP_MELON_STEM === 4 && BT.CROP_PUMPKIN_STEM === 5, 'new crop family codes 3/4/5');
check(B.ITEMS[B.IT_LAPIS]?.en === 'Lapis Lazuli' && B.ITEMS[274]?.en === 'Blue Dye' && B.ITEMS[B.IT_SUGAR]?.en === 'Sugar',
  'item ids 182/260-274 unharmed; new items start at 275 (no registry collision)');
check(BT.isCrop(BT.BEETROOT_S0) && BT.isCrop(BT.MELON_STEM7) && BT.isCrop(BT.PUMPKIN_STEM3) && !BT.isCrop(BT.SUGAR_CANE),
  'isCrop covers beetroot + stems but not sugar cane');
check(B.isPlant(BT.SUGAR_CANE) && B.isPlant(BT.BEETROOT_S2) && B.isPlant(BT.MELON_STEM5) && B.isPlant(BT.PUMPKIN_STEM7),
  'isPlant covers sugar cane + new crops (cross-face rendering / support recursion)');
check(B.OPAQUE[BT.MELON] === 1 && !B.OPAQUE[BT.SUGAR_CANE] && !B.OPAQUE[BT.MELON_STEM0], 'melon opaque, cane/stems not');
check((BT.FLAGS[BT.SUGAR_CANE] & BT.FLAG_CROSS) !== 0, 'kernel FLAGS: sugar cane is a cross-face plant');
check(BT.isFarmland(BT.FARMLAND) && BT.growthChance(9) === 1 / 3 && BT.growthChance(1) === 1 / 26,
  'growth template intact: 9 points = 1/3, dry lone farmland = 1/26 (TEST:crops semantics)');

/* ============================================================
   2. 甜菜根 4 age 往返 + 分族钳制；茎 8 age 往返 + 外观阶段 4
============================================================ */
for (let s = 0; s <= 3; s++) {
  check(BT.cropStageOf(BT.BEETROOT_S0 + s) === s, 'beetroot stage roundtrip ' + s);
  check(BT.cropKindOf(BT.BEETROOT_S0 + s) === BT.CROP_BEETROOT, 'beetroot family ' + s);
  check(BT.cropOfStage(BT.CROP_BEETROOT, s) === BT.BEETROOT_S0 + s, 'beetroot cropOfStage ' + s);
}
check(BT.cropMaxStageOf(BT.CROP_BEETROOT) === 3, 'beetroot max stage is 3 (official 4 ages)');
check(BT.cropMaxStageOf(BT.CROP_WHEAT) === 7 && BT.cropMaxStageOf(BT.CROP_MELON_STEM) === 7 && BT.cropMaxStageOf(BT.CROP_PUMPKIN_STEM) === 7,
  'other crops keep 8 ages');
check(BT.cropOfStage(BT.CROP_BEETROOT, 6) === BT.BEETROOT_S3, 'beetroot cropOfStage clamps to S3');
check(BT.cropStageOf(BT.BEETROOT_S3) === 3, 'beetroot mature stage 3');
for (let s = 0; s <= 7; s++) {
  check(BT.cropStageOf(BT.MELON_STEM0 + s) === s && BT.cropStageOf(BT.PUMPKIN_STEM0 + s) === s, 'stem stage roundtrip ' + s);
  check(BT.cropOfStage(BT.CROP_MELON_STEM, s) === BT.MELON_STEM0 + s, 'melon stem cropOfStage ' + s);
  check(BT.cropOfStage(BT.CROP_PUMPKIN_STEM, s) === BT.PUMPKIN_STEM0 + s, 'pumpkin stem cropOfStage ' + s);
}
check(BT.cropOfStage(BT.CROP_MELON_STEM, 9) === BT.MELON_STEM7 && BT.cropOfStage(BT.CROP_PUMPKIN_STEM, 9) === BT.PUMPKIN_STEM7,
  'stem cropOfStage clamps to 7');
// 外观阶段 4（官方 8 age 只有 4 张贴图：age 0-1 / 2-3 / 4-6 / 7）——西瓜茎贴图 111-114、南瓜茎 115-118
const appearance = [0, 0, 1, 1, 2, 2, 2, 3];
for (let s = 0; s <= 7; s++) {
  check(B.BLOCKS[BT.MELON_STEM0 + s].tiles[0] === 111 + appearance[s], 'melon stem appearance tile ' + s);
  check(B.BLOCKS[BT.PUMPKIN_STEM0 + s].tiles[0] === 115 + appearance[s], 'pumpkin stem appearance tile ' + s);
}
check(B.BLOCKS[BT.BEETROOT_S0 + 3].tiles[0] === 108, 'beetroot has 4 own textures (105-108)');
check(B.BLOCKS[BT.SUGAR_CANE].tiles[0] === 104 && B.BLOCKS[BT.MELON].tiles[2] === 110, 'cane tile 104, melon top 110');
{
  let maxTile = 0;
  for (const id of [BT.SUGAR_CANE, BT.BEETROOT_S3, BT.MELON, BT.MELON_STEM7, BT.PUMPKIN_STEM7]) {
    for (const t of B.BLOCKS[id].tiles) maxTile = Math.max(maxTile, t);
  }
  check(maxTile <= 118 && maxTile < 128, 'atlas budget: new tiles within 104-118 (< 128 slots)');
}

/* ============================================================
   3. 种子 plant 属性 + 食物数值
============================================================ */
check(B.ITEMS[B.IT_SEEDS].plant === true && B.ITEMS[B.IT_SEEDS].plantCrop === BT.CROP_WHEAT, 'wheat seeds template intact (TEST:crops)');
check(B.ITEMS[B.IT_BEETROOT_SEEDS].plant === true && B.ITEMS[B.IT_BEETROOT_SEEDS].plantCrop === BT.CROP_BEETROOT, 'beetroot seeds plant CROP_BEETROOT');
check(B.ITEMS[B.IT_MELON_SEEDS].plant === true && B.ITEMS[B.IT_MELON_SEEDS].plantCrop === BT.CROP_MELON_STEM, 'melon seeds plant CROP_MELON_STEM');
check(B.ITEMS[B.IT_PUMPKIN_SEEDS].plant === true && B.ITEMS[B.IT_PUMPKIN_SEEDS].plantCrop === BT.CROP_PUMPKIN_STEM, 'pumpkin seeds plant CROP_PUMPKIN_STEM');
check(B.ITEMS[B.IT_BEETROOT].food === 1 && B.ITEMS[B.IT_BEETROOT].sat === 0.4, 'beetroot food 1/0.4 (official)');
check(B.ITEMS[B.IT_MELON_SLICE].food === 2 && B.ITEMS[B.IT_MELON_SLICE].sat === 1.2, 'melon slice food 2/1.2 (official)');

/* ============================================================
   4. 掉落表（random 注入测端点；时运注入 [ENCH_FORTUNE, level]）
============================================================ */
{
  // random()=0 使所有 Binomial 判定通过（random() < p 为真）；0.999 使其全部失败
  const lo = blockLoot(BT.BEETROOT_S3, null, () => 0.999);
  check(lo.length === 2 && lo[0].type === B.IT_BEETROOT && lo[0].count === 1 && lo[1].type === B.IT_BEETROOT_SEEDS && lo[1].count === 1,
    'mature beetroot drops 1 beetroot + 1 seed (lower bound)');
  const hi = blockLoot(BT.BEETROOT_S3, null, () => 0);
  check(hi.length === 2 && hi[1].count === 4, 'mature beetroot drops 1 beetroot + 4 seeds (upper bound, avg 2 5/7)');
  const im = blockLoot(BT.BEETROOT_S1, null, () => 0.999);
  check(im.length === 1 && im[0].type === B.IT_BEETROOT_SEEDS && im[0].count === 1, 'immature beetroot drops 1 seed');
  const f1 = blockLoot(BT.BEETROOT_S3, null, () => 0, [ENCH_FORTUNE, 1]);
  check(f1.length === 2 && f1[1].count === 5, 'fortune I beetroot seeds 1 + Binomial(4, 4/7) = 5');
  const stemLo = blockLoot(BT.MELON_STEM7, null, () => 0.999);
  check(stemLo.length === 0, 'mature melon stem can drop 0 seeds (official 10.16%)');
  const stemHi = blockLoot(BT.MELON_STEM7, null, () => 0);
  check(stemHi.length === 1 && stemHi[0].type === B.IT_MELON_SEEDS && stemHi[0].count === 3, 'mature melon stem drops up to 3 seeds');
  const stemAge0 = blockLoot(BT.MELON_STEM0, null, () => 0.999);
  check(stemAge0.length === 0, 'age-0 stem almost always drops nothing (1/15 per trial)');
  const pStem = blockLoot(BT.PUMPKIN_STEM7, null, () => 0);
  check(pStem.length === 1 && pStem[0].type === B.IT_PUMPKIN_SEEDS && pStem[0].count === 3, 'pumpkin stem mirrors melon stem');
  const melLo = blockLoot(BT.MELON, null, () => 0);
  check(melLo.length === 1 && melLo[0].type === B.IT_MELON_SLICE && melLo[0].count === 3, 'melon drops 3 slices (lower bound)');
  const melHi = blockLoot(BT.MELON, null, () => 0.999);
  check(melHi.length === 1 && melHi[0].count === 7, 'melon drops 7 slices (upper bound)');
  // 时运 III 上限：基掷 7（0.999）+ 3 次 4/7 判定全过（0）→ 10 → 官方上限 9
  const seq = [0.999, 0, 0, 0];
  let si = 0;
  const melF3 = blockLoot(BT.MELON, null, () => seq[(si++) % 4], [ENCH_FORTUNE, 3]);
  check(melF3[0].count === 9, 'fortune III melon capped at 9 slices (official cap)');
  const silk = silkProbe(BT.MELON);
  check(silk.length === 1 && silk[0].type === BT.MELON && silk[0].count === 1, 'silk touch melon returns the block');
  check(blockLoot(BT.SUGAR_CANE, null, () => 0.5).length === 0, 'blockLoot drops nothing for cane (stack drop owned by crops.notifyCrops)');
  check(blockLoot(BT.BEETROOT_S3, null, () => 0.5).length > 0, 'crops are harvestable bare-handed');
}

/* ============================================================
   5. crops.ts（stub 世界）：甘蔗整串掉落 / 随机刻生长 / 茎结瓜
============================================================ */
function drops(): Array<{ x: number; y: number; z: number; type: number }> {
  return ((globalThis as Record<string, unknown>).__drops as Array<{ x: number; y: number; z: number; type: number }>) ?? [];
}
function clearDrops() { (globalThis as Record<string, unknown>).__drops = []; }
resetCrops();
clearDrops();

/* 5a. 甘蔗整串掉落：3 高甘蔗破坏底格 → 整串逐格各掉 1（stub world 复刻依附物递归）。 */
{
  stubSetBlock(5, 12, 7, BT.SUGAR_CANE);
  stubSetBlock(5, 13, 7, BT.SUGAR_CANE);
  stubSetBlock(5, 14, 7, BT.SUGAR_CANE);
  stubSetBlock(5, 11, 7, BT.GRASS); // 支撑
  check(drops().length === 0, 'placing canes drops nothing');
  stubSetBlock(5, 12, 7, 0); // 破坏底格甘蔗 → 上方两格随依附物递归破坏
  check(drops().length === 3, 'breaking bottom cane drops the whole stack (3 blocks)');
  check(drops().every(d => d.type === BT.SUGAR_CANE), 'each broken cane block drops 1 sugar cane');
  check(drops().map(d => Math.floor(d.y)).sort().join(',') === '12,13,14', 'each cane drops at its own position');
  check(stubGetBlock(5, 13, 7) === 0 && stubGetBlock(5, 14, 7) === 0, 'upper canes are gone after the break');
  // 创造模式不掉落
  clearDrops();
  stubSetBlock(8, 12, 7, BT.SUGAR_CANE);
  _setCreative(true);
  stubSetBlock(8, 12, 7, 0);
  _setCreative(false);
  check(drops().length === 0, 'creative mode drops nothing from cane breaks');
}

/* 5b. 甜菜根 4 阶段封顶（forceCropGrowth = 测试钩子，跳过随机刻概率，保留支撑/光照/成熟约束）。 */
{
  resetCrops(); clearDrops();
  stubSetBlock(20, 10, 20, BT.FARMLAND_M7);
  stubSetBlock(20, 11, 20, BT.BEETROOT_S0);
  for (let i = 0; i < 3; i++) forceCropGrowth();
  check(stubGetBlock(20, 11, 20) === BT.BEETROOT_S3, 'beetroot advances 0 -> 3 in 3 force ticks');
  forceCropGrowth(); forceCropGrowth();
  check(stubGetBlock(20, 11, 20) === BT.BEETROOT_S3, 'beetroot stays at stage 3 (official 4 ages, no fruit branch)');
}

/* 5c. 茎结瓜：成熟茎在四邻生成果实（其下为草地），且一茎同时至多一果（官方 StemBlock）。 */
{
  resetCrops(); clearDrops();
  stubSetBlock(30, 10, 30, BT.FARMLAND_M7);
  stubSetBlock(30, 11, 30, BT.MELON_STEM0);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) stubSetBlock(30 + dx, 10, 30 + dz, BT.GRASS);
  for (let i = 0; i < 7; i++) forceCropGrowth();
  check(stubGetBlock(30, 11, 30) === BT.MELON_STEM7, 'melon stem advances 0 -> 7 in 7 force ticks');
  check(drops().length === 0, 'stem growth drops nothing');
  for (let i = 0; i < 4; i++) forceCropGrowth();
  let fruits = 0, fruitPos = '';
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (stubGetBlock(30 + dx, 11, 30 + dz) === BT.MELON) { fruits++; fruitPos = dx + ',' + dz; }
  }
  check(fruits === 1, 'mature stem grew exactly one melon on a grass-supported neighbor (' + fruitPos + ')');
  for (let i = 0; i < 8; i++) forceCropGrowth();
  let fruits2 = 0;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (stubGetBlock(30 + dx, 11, 30 + dz) === BT.MELON) fruits2++;
  }
  check(fruits2 === 1, 'stem does not grow a second melon while one is adjacent (official one-fruit-at-a-time)');
  // 南瓜茎同构
  resetCrops(); clearDrops();
  stubSetBlock(40, 10, 40, BT.FARMLAND_M7);
  stubSetBlock(40, 11, 40, BT.PUMPKIN_STEM0);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) stubSetBlock(40 + dx, 10, 40 + dz, BT.DIRT);
  for (let i = 0; i < 11; i++) forceCropGrowth();
  let pumpkins = 0;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (stubGetBlock(40 + dx, 11, 40 + dz) === BT.PUMPKIN) pumpkins++;
  }
  check(pumpkins === 1 && stubGetBlock(40, 11, 40) === BT.PUMPKIN_STEM7, 'pumpkin stem mirrors melon stem (fruit on dirt)');
}

/* 5d. 甘蔗随机刻生长：向上长、上限 3（官方 age 0-15 顶格生长的 1/16 概率等价）。 */
{
  resetCrops(); clearDrops();
  stubSetBlock(50, 10, 50, BT.SAND);
  stubSetBlock(50, 11, 50, BT.SUGAR_CANE);
  for (let i = 0; i < 10; i++) forceCropGrowth();
  let h = 0;
  for (let y = 11; y <= 16 && stubGetBlock(50, y, 50) === BT.SUGAR_CANE; y++) h++;
  check(h === 3, 'sugar cane grows to the natural cap of 3 blocks (got ' + h + ')');
  check(stubGetBlock(50, 14, 50) === 0, 'nothing above the cap');
}

/* ============================================================
   6. 配方（matchRecipe；官方 wiki/w/Sugar、/w/Paper、/w/Book、/w/Melon）
============================================================ */
{
  const sugar = matchRecipe(grid(stack(BT.SUGAR_CANE)));
  check(!!sugar && sugar.out.type === B.IT_SUGAR && sugar.out.count === 1, '1 sugar cane -> 1 sugar (shapeless)');
  const paper = matchRecipe(grid(stack(BT.SUGAR_CANE), stack(BT.SUGAR_CANE), stack(BT.SUGAR_CANE)));
  check(!!paper && paper.out.type === B.IT_PAPER && paper.out.count === 3, '3 sugar cane in a row -> 3 paper (official shaped)');
  // 竖排不匹配（官方 shaped 允许平移/镜像、不旋转）——纸的官方形状是横排
  check(!matchRecipe(grid(stack(BT.SUGAR_CANE), null, null, stack(BT.SUGAR_CANE), null, null, stack(BT.SUGAR_CANE))), 'vertical cane column does NOT craft paper (no rotation)');
  const book = matchRecipe(grid(stack(B.IT_PAPER), stack(B.IT_PAPER), null, stack(B.IT_PAPER), stack(B.IT_LEATHER)));
  check(!!book && book.out.type === B.IT_BOOK && book.out.count === 1, '3 paper + leather -> book (official shapeless)');
  const compact = RECIPES.find(r => r.out === BT.MELON);
  check(!!compact && compact.n === 1 && compact.cost.length === 1 && compact.cost[0][0] === B.IT_MELON_SLICE && compact.cost[0][1] === 9,
    '9 melon slices -> 1 melon block');
  const decompose = RECIPES.find(r => r.out === B.IT_MELON_SLICE);
  check(!!decompose && decompose.n === 9 && decompose.cost.length === 1 && decompose.cost[0][0] === BT.MELON,
    '1 melon block -> 9 melon slices (task-opened reverse, official 3DS recipe)');
  check(matchRecipe(grid(stack(B.IT_MELON_SLICE), stack(B.IT_MELON_SLICE), stack(B.IT_MELON_SLICE),
    stack(B.IT_MELON_SLICE), stack(B.IT_MELON_SLICE), stack(B.IT_MELON_SLICE),
    stack(B.IT_MELON_SLICE), stack(B.IT_MELON_SLICE), stack(B.IT_MELON_SLICE)))?.out.type === BT.MELON,
    '9 slices compact via matchRecipe');
  check(matchRecipe(grid(stack(BT.MELON)))?.out.count === 9, 'melon decomposes via matchRecipe');
}

/* ============================================================
   7. 世界生成（seed 1337 自然世界；计数为确定性数值，阈值留 50% 余量）
============================================================ */
setWorldGenContext(1337, false);
{
  const scan = (x0: number, z0: number, size: number): Record<number, number> => {
    const counts: Record<number, number> = {};
    for (let cz = z0; cz < z0 + size; cz++) for (let cx = x0; cx < x0 + size; cx++) {
      const data = genChunkData(cx, cz);
      for (let i = 0; i < data.length; i++) { const t = data[i]; counts[t] = (counts[t] ?? 0) + 1; }
    }
    return counts;
  };
  // 窗口 A：出生区 ±10 区块（本种子以丛林为主）——甘蔗 / 丛林西瓜 / 蒲公英确实生成
  const a = scan(-10, -10, 21);
  check((a[BT.SUGAR_CANE] ?? 0) >= 40, 'sugar cane generates along shores (seed 1337: ' + (a[BT.SUGAR_CANE] ?? 0) + ')');
  check((a[BT.MELON] ?? 0) >= 4, 'wild melons generate in jungle (seed 1337: ' + (a[BT.MELON] ?? 0) + ')');
  check((a[B.DANDELION] ?? 0) >= 100, 'dandelion template still present (seed 1337: ' + (a[B.DANDELION] ?? 0) + ')');
  check((a[BT.PUMPKIN] ?? 0) >= 1, 'wild pumpkins generate on grass (seed 1337: ' + (a[BT.PUMPKIN] ?? 0) + ')');
  // 窗口 B：区块 9..23 × -6..8（平原为主）——4 种新染料花 + 虞美人确实生成
  const b = scan(9, -6, 15);
  check((b[BT.ALLIUM] ?? 0) >= 20, 'allium generates in the flower band (seed 1337: ' + (b[BT.ALLIUM] ?? 0) + ')');
  check((b[BT.CORNFLOWER] ?? 0) >= 15, 'cornflower generates (seed 1337: ' + (b[BT.CORNFLOWER] ?? 0) + ')');
  check((b[BT.AZURE_BLUET] ?? 0) >= 15, 'azure bluet generates (seed 1337: ' + (b[BT.AZURE_BLUET] ?? 0) + ')');
  check((b[BT.OXEYE_DAISY] ?? 0) >= 15, 'oxeye daisy generates (seed 1337: ' + (b[BT.OXEYE_DAISY] ?? 0) + ')');
  check((b[B.POPPY] ?? 0) >= 30, 'poppy coexists in the band (seed 1337: ' + (b[B.POPPY] ?? 0) + ')');
  check((b[BT.PUMPKIN] ?? 0) >= 1, 'wild pumpkins also generate in plains (seed 1337: ' + (b[BT.PUMPKIN] ?? 0) + ')');
  // 确定性：同一区块两次生成逐位一致
  const again1 = genChunkData(3, -2);
  const again2 = genChunkData(3, -2);
  check(again1.every((v, i) => v === again2[i]), 'genChunkData is deterministic for the same seed');
}

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
console.log(JSON.stringify({ checks, status: 'PASS' }));
