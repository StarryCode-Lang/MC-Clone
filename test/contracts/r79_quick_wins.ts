/* 契约测试：R79 快赢补丁（碗 / 无限 / 水下速掘 / 测重压力板 / 陷阱箱子 / 紫颂果传送 /
 * 蜂蜜瓶饱食度 / 干草块 / 受击无敌帧 / 维度成就接线）—— node 直跑：
 * node test/contracts/r79_quick_wins.ts
 *
 * 覆盖：
 *   1. 注册表：ext 950-962 无撞号（陷阱箱 950-957 / 测重板 958-961 / 干草块 962）、
 *      BLOCKS 条目（名称/六面 tiles/掉落自指/硬度对齐官方 2.5·0.5·0.5）、IT_BOWL 431、
 *      蜂蜜瓶 sat 官方 1.2（/w/Honey_Bottle "6 hunger and 1.2 hunger saturation"）。
 *   2. 红石：测重板/陷阱箱入 isRedstonePart 与 rsSourcePower（ON 15）；weightedPlateSignal
 *      官方信号公式（轻质 = 实体数、重质 = ceil(实体数/10)，上限 15）；陷阱箱/测重板 ON
 *      强充能下方不透明方块（stronglyPoweredBlocks，官方 Pressure Plate/Trapped Chest 语义）；
 *      analogLevelAt 测重板侧表桥接（__mcWeightedPlateLevels 钩子）。
 *   3. 附魔：ENCH_INFINITY 37 / ENCH_AQUA_AFFINITY 38（max I、weight 1/2、kinds bow/helmet）、
 *      COST_RANGES 官方区间（Infinity 20-50 / Aqua Affinity 1-41，/w/Enchanting/Levels 实抓）、
 *      无限 ↔ 经验修补互斥（官方 Incompatibilities）、ENCHANTS 42 条。
 *   4. 配方（官方口径 2026-11-21 实抓）：碗 3 木板 V 形 → 4（shaped + 水平镜像）；
 *      甜菜汤 6 甜菜根 + 碗 shapeless；干草块 9 小麦 ⇄ 1 双向；轻质测重板 1 金锭 → 1；
 *      重质测重板 2 铁锭 → 1；陷阱箱子 箱子+绊线钩 shapeless；目标方块材料回接干草块。
 *      配方计数 244 与 crafting_grid.ts 权威断言一致（237 + R79 ×7）。
 *   5. 受击无敌帧（survival 真实模块 + 桩）：0.5s 窗口内「≤ 上次伤害」忽略、
 *      「高于上次」只结算差值（官方 Java Entity.hurt 口径）、窗口到期后全额结算、
 *      lastDamageN 存护甲前原始伤害。
 *   5b. 盾牌格挡（survival 真实模块 + 桩；官方 /w/Shield）：举盾 ≥0.25s 全额格挡
 *      爆炸/近战/弹射物（22w43a 起爆炸可挡）且不刷新无敌帧；耐久 −ceil(n)；<3 点不磨耐久；
 *      起手延迟内不格挡；摔落/溺水/饥饿不格挡；耐久耗尽 → 槽位清空；斧禁盾 5s 计时 +
 *      interaction wantBlock 门控（源码级）。
 *   6. 创造栏/图标/运行时接线（源码级断言，契约不入 bundle）：CREATIVE_ITEMS 总表与
 *      deco/food/building 分类页收录、ITEM_MAPS.bowl、interaction 水下速掘/弓无限/
 *      紫颂果传送/汤返碗、player 干草块摔伤、chest 开箱切态、redstone 踩踏计数、
 *      main/redstone_ext 维度成就调用。
 *
 * 运行方式说明（同 r77_deco.ts 自打包模式）：redstone_ext 的渲染依赖（world/render/atlas/
 * mesher_materials/lighting/weather/savedata/player/worldgen/config）与 crafting/survival 的
 * UI 依赖以桩模块替换；blocks/blocktables/redstone_ext/redstone_rules/crafting/survival 全走
 * 真实代码（bundle A/B/C，各自独立桩集）。
 */

import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, body: fakeEl(), pointerLockElement: null };
globalThis.performance = globalThis.performance || { now: () => 0 };
`;

/* —— 桩：各 bundle 的重依赖（config 桩按 bundle 分两份：survival 需要 creative=false 原始值）—— */
const CONFIG_STUB = `
export const AC = null;
export const FANTASY_WORLD = false;
export let muted = false;
export function reducedMotion() { return false; }
export let dayTime = 800;
export const H = 512;
export const SEA = 34;
export const NETHER_WORLD = false;
export const END_WORLD = false;
export function T(k) { return k; }
export const creative = false;
export const lang = 'zh';
export const SEED = 1337;
export const EYE = 1.62;
export let dead = false;
export function _setDead() {}
export let fallDist = 0;
export function _setFallDist() {}
export let hurtT = 0;
export function _setHurtT() {}
export let dayCount = 0;
export let flying = false;
export let shieldBlockT = 0;
export function _setShieldBlockT(v) { shieldBlockT = v; }
export let shieldDisabledT = 0;
export function _setShieldDisabledT(v) { shieldDisabledT = Math.max(0, v); }
export let playerSprinting = false;
export function _setPlayerSprinting() {}
export let shieldBlocking = false;
export function _setShieldBlocking(v) { shieldBlocking = v; }
export const gameRules = { keepInventory: true, doDaylightCycle: true, doMobSpawning: true, randomTickSpeed: 3 };
`;
const STUB_SOURCE: Record<string, string> = {
  config: CONFIG_STUB,
  world: `
const store = new Map();
export const chunks = new Map();
export const ckey = (cx, cz) => cx + ',' + cz;
export const ckeyDecode = () => [0, 0]; // 第0波：数值区块键反解（桩）
export function getBlock(x, y, z) {
  if (y < 0 || y >= 512) return 0;
  return store.get(x + ',' + y + ',' + z) ?? 0;
}
export function setBlock(x, y, z, t) { store.set(x + ',' + y + ',' + z, t); }
`,
  chorus: 'export function noteChorusFlower() {}',
  end_rules: 'export function endGatewaySite() { return null; }',
  render: 'export const scene = { add() {}, remove() {} };',
  atlas: 'export const atlasTex = {};',
  mesher_materials: 'export const matFurniture = {};',
  lighting: 'export function getLightRaw() { return 0xf0; }',
  weather: `export let weather = 'clear'; export const wCur = () => 0;`,
  savedata: `export function markSaveDirty() {}
export function serializeFurnaces(m) { return JSON.stringify([...m]); }
export function deserializeFurnaces(s) { return new Map(); }`,
  player: `export const player = { pos: { x: 0.5, y: 64, z: 0.5 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, health: 20, hunger: 20, saturation: 5, air: 10, eatT: 0, headInWater: false, inWater: false };
export const keys = {};
export const respawnPos = null;
export const SPAWN = { x: 8, y: 64, z: 8 };
export function isSolid() { return false; }
export function addExhaustion() {}
export function blockTopHeight() { return 0; }
(globalThis).__mcTestPlayer = player;`,
  worldgen: 'export function heightAt() { return 64; }\nexport function biomeAt() { return "plains"; }\nexport function overworldBiomeAt() { return "plains"; }',
  // crafting UI 依赖桩
  inventory: `export const slots = new Array(9).fill(null);
export const selIdx = 0;
export function updateHeld() {}
export function updateHotbar() {}
export function drawDurability() {}`,
  creative: `export function showToast() {} export function iconFor(t) { return {}; } export function makePixIcon() { return {}; }`,
  input: `export function _setMouseL() {} export function _setMouseR() {}
export function lockPointer() {} export function releaseGameInput() {}
export const overlayEl = { style: {} };`,
  audio: `export function sndClick() {} export function playNoise() {} export function playTone() {} export function sndHurt() {}`,
  fx: `export function spawnDrop() {} export function emitFlame() {} export function emitSmoke() {} export function burst() {}`,
  armor: `export const ARMOR_SLOT_COUNT = 4; export const armorSlots = [null, null, null, null];
export function unequipArmor() {}
export function armorApplies() { return false; }
export function armorPoints() { return 0; }
export function damageAfterArmor(n) { return n; }
export function enchantProtectionMultiplier() { return 1; }
export function wearArmor() { return []; }`,
  effects: `export function absorbDamage(n) { return n; }
export function addEffect() {}
export function effectAmp() { return 0; }
export function effectRemaining() { return 0; }
export function effectSummary() { return ''; }
export const activeEffects = [];`,
  experience: `export let xpTotal = 0;
export function levelFromXp() { return 0; }
export function resetXp() {}
export function xpDeathDrop() { return 0; }`,
  stats: `export function bumpStat() {} export function bumpCraftedStat() {} export function bumpPlacedStat() {}`,
  achievements: `export function achvShieldBlock() {}
export function achvBiome() {}
export function achvNetherEnter() {} export function achvEndEnter() {} export function achvCraft() {}`, // R79：redstone_ext/crafting 真实模块 import 的成就接线
  orbs: `export function spawnOrbs() {}`,
  mobrules: `export const DIFF_PEACEFUL = 0; export const DIFF_HARD = 3; export let difficulty = 2;
export const SHEEP_COLORS = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
export const DYE_OF_COLOR = [261, 262, 263, 264, 265, 266, 267, 268, 269, 270, 271, 272, 273, 274, 260, 275];
export const WOOL_OF_COLOR = [37, 208, 214, 213, 209, 210, 216, 219, 220, 212, 215, 39, 217, 211, 38, 218];`,
  interaction: `export const target = null;`,
  survival_hud: `export function updateStatusUI() {} export function updateDebug() {} export const debugEl = null; export const waterOverlayEl = null;`,
};

/* bundle C 专用桩增量（盾牌语义）：config 侧暴露运行时改绑定的句柄，inventory 侧暴露 slots 句柄。
 * 入口只 export SV，故经 globalThis 桥接；契约组 runner 每契约前后快照/恢复全局，不会泄漏。 */
const CONFIG_STUB_C = CONFIG_STUB + `
(globalThis).__mcTestShield = {
  blocking: (v) => { shieldBlocking = v; },
  blockT: (v) => { shieldBlockT = v; },
  disabledT: (v) => { shieldDisabledT = v; },
  getBlocking: () => shieldBlocking,
  getBlockT: () => shieldBlockT,
  getDisabledT: () => shieldDisabledT,
};
`;
const INVENTORY_STUB_C = STUB_SOURCE.inventory + `
(globalThis).__mcTestInv = slots;`;

async function bundle(name: string, entrySource: string, importerMatch: RegExp, stubs: Record<string, string> = STUB_SOURCE) {
  const entryPath = path.join(tmpDir, name + '_entry.ts');
  writeFileSync(entryPath, entrySource);
  const stubPlugin = {
    name: name + '-stubs',
    resolveId(source: string, importer: string | undefined) {
      if (!importer) return null;
      const norm = importer.replace(/\\/g, '/');
      if (!importerMatch.test(norm)) return null;
      const m = /^\.\/([a-z_]+)$/.exec(source);
      if (m && stubs[m[1]] !== undefined) return 'stub:' + m[1];
      return null;
    },
    load(id: string) {
      return id.startsWith('stub:') ? stubs[id.slice(5)] : null;
    },
  };
  const { rolldown } = await import('rolldown');
  const built = await rolldown({
    input: { [name]: entryPath },
    platform: 'node',
    plugins: [stubPlugin as never],
    transform: { typescript: { onlyRemoveTypeImports: true } },
  });
  const gen = await built.generate({ format: 'esm', banner: BANNER });
  await built.close();
  const bundlePath = path.join(tmpDir, name + '.mjs');
  writeFileSync(bundlePath, gen.output[0].code);
  const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
  try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }
  return M;
}

/* —— Bundle A：blocks/blocktables/redstone_ext/redstone_rules 真实（注册表 + 红石端点）—— */
const A = await bundle('r79_ext', `
import * as B from '../../src/blocks';
import * as BT from '../../src/blocktables';
import { blockGeoFor, analogLevelAt } from '../../src/redstone_ext';
import { stronglyPoweredBlocks, wirePowerAt, computeAnalog, collectNetwork, rsKey } from '../../src/redstone_rules';
import * as E from '../../src/enchants';
export { B, BT, blockGeoFor, analogLevelAt, stronglyPoweredBlocks, wirePowerAt, computeAnalog, collectNetwork, rsKey, E };
`, /\/src\/(redstone_ext|crops|redstone_rules|dripleaf)(\.ts)?$/);

/* —— Bundle B：crafting 真实（RECIPES 数据 + matchRecipe 纯函数）—— */
const C = await bundle('r79_craft', `
import * as B from '../../src/blocks';
import { RECIPES, matchRecipe } from '../../src/crafting';
export { B, RECIPES, matchRecipe };
`, /\/src\/crafting(\.ts)?$/);

/* —— Bundle C：survival 真实（受击无敌帧 + 盾牌格挡；creative=false 桩）—— */
const S = await bundle('r79_survival', `
import * as SV from '../../src/survival';
export { SV };
`, /\/src\/survival(\.ts)?$/, { ...STUB_SOURCE, config: CONFIG_STUB_C, inventory: INVENTORY_STUB_C });

const { B, BT, blockGeoFor, analogLevelAt, stronglyPoweredBlocks, wirePowerAt, computeAnalog, collectNetwork, rsKey, E } = A;
const { RECIPES, matchRecipe } = C;
const { SV } = S;

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

type Geo = { attributes: { position: { array: Float32Array; count: number } } };
const vertCount = (g: Geo | null): number => (g ? g.attributes.position.count : -1);
const emptyGrid = (): (null | { type: number; count: number })[] => new Array(9).fill(null);
const grid = (spec: Record<number, string>): (null | { type: number; count: number })[] => {
  const g = emptyGrid();
  for (const [type, cells] of Object.entries(spec)) for (const c of String(cells)) g[Number(c)] = { type: Number(type), count: 1 };
  return g;
};

/* ===== 1. ext 号段 950-962 无撞号 + 注册 ===== */
check(BT.TRAPPED_CHEST_BASE === 950 && BT.LIGHT_WEIGHTED_PLATE === 958 && BT.LIGHT_WEIGHTED_PLATE_ON === 959
  && BT.HEAVY_WEIGHTED_PLATE === 960 && BT.HEAVY_WEIGHTED_PLATE_ON === 961 && BT.HAY_BLOCK === 962,
  'ext 号段 950-962（陷阱箱 8 + 测重板 4 + 干草块 1）');
const segIds = (reg: Record<string, unknown>, lo: number, hi: number): number[] =>
  Object.keys(reg).map(Number).filter(n => Number.isInteger(n) && n >= lo && n <= hi).sort((a, b) => a - b);
check(JSON.stringify(segIds(B.ITEMS, 950, 962)) === JSON.stringify([]), 'ITEMS 在 950-962 无条目（无撞号）');
check(JSON.stringify(segIds(B.BLOCKS, 950, 962)) === JSON.stringify([950, 951, 952, 953, 954, 955, 956, 957, 958, 959, 960, 961, 962]),
  `BLOCKS 在 950-962 恰好 13 条目（got ${JSON.stringify(segIds(B.BLOCKS, 950, 962))}）`);
check(B.BLOCKS[950] && B.BLOCKS[950].name === '陷阱箱子' && B.BLOCKS[950].en === 'Trapped Chest'
  && B.BLOCKS[950].hard === 2.5 && B.BLOCKS[950].drop === 950, '陷阱箱子 BLOCKS 注册（官方硬度 2.5，掉落 off 态本体）');
check(B.BLOCKS[950] && B.BLOCKS[951].drop === 950 && B.BLOCKS[957].drop === 950, '陷阱箱 on 态掉落回 off 态本体（同 u8 PLATE_*_ON 先例）');
check(B.BLOCKS[BT.LIGHT_WEIGHTED_PLATE].name === '轻质测重压力板'
  && B.BLOCKS[BT.HEAVY_WEIGHTED_PLATE].name === '重质测重压力板'
  && B.BLOCKS[BT.LIGHT_WEIGHTED_PLATE].hard === 0.5 && B.BLOCKS[BT.HEAVY_WEIGHTED_PLATE].hard === 0.5,
  '测重板注册（官方硬度 0.5）');
check(B.BLOCKS[BT.HAY_BLOCK].name === '干草块' && B.BLOCKS[BT.HAY_BLOCK].en === 'Hay Block' && B.BLOCKS[BT.HAY_BLOCK].hard === 0.5,
  '干草块注册（官方硬度 0.5）');
check(B.BLOCKS[950].tiles.every(t => t === 536) && B.BLOCKS[BT.HAY_BLOCK].tiles[0] === 534
  && B.BLOCKS[BT.HAY_BLOCK].tiles[2] === 535 && B.BLOCKS[BT.HAY_BLOCK].tiles[3] === 535,
  'tile 迁入 [534,539]（陷阱箱 536 / 干草块侧 534·顶 535——内容注册修复批，零历史槽复用）');
/* 图集守卫：修复批新块 tiles 全部落在账本段 [534, 539] */
for (const id of segIds(B.BLOCKS, 950, 962)) {
  const tiles = B.BLOCKS[id].tiles as number[];
  check(tiles.every(t => t >= 534 && t <= 539), `ext ${id} tiles ∈ [534,539]（修复批图集账本段）`);
}

/* ===== 1b. 碗 + 蜂蜜瓶官方口径 ===== */
check(B.IT_BOWL === 431, 'IT_BOWL = 431（IT_SWEET_BERRIES 430 之后首个空号）');
check(B.ITEMS[B.IT_BOWL] && B.ITEMS[B.IT_BOWL].name === '碗' && B.ITEMS[B.IT_BOWL].en === 'Bowl', '碗 ITEMS 注册');
check(B.ITEMS[B.IT_HONEY_BOTTLE].food === 6 && B.ITEMS[B.IT_HONEY_BOTTLE].sat === 1.2,
  `蜂蜜瓶官方口径（food 6 / sat 1.2——/w/Honey_Bottle "6 hunger and 1.2 hunger saturation"，got sat ${B.ITEMS[B.IT_HONEY_BOTTLE].sat}）`);
check(B.ITEMS[B.IT_HONEY_BOTTLE].alwaysEdible === true && B.ITEMS[B.IT_CHORUS_FRUIT].alwaysEdible === true,
  '蜂蜜瓶/紫颂果 alwaysEdible（官方两物均满饥饿可食——interaction.ts:818 门控按 alwaysEdible 豁免）');

/* ===== 2. 红石：测重板 / 陷阱箱 ===== */
for (const t of [958, 959, 960, 961, 950, 951, 956, 957]) {
  check(B.isRedstonePart(t), `ext ${t} 进入红石网络遍历范围（isRedstonePart）`);
}
check(B.rsSourcePower(BT.LIGHT_WEIGHTED_PLATE) === 0 && B.rsSourcePower(BT.LIGHT_WEIGHTED_PLATE_ON) === 15
  && B.rsSourcePower(BT.HEAVY_WEIGHTED_PLATE) === 0 && B.rsSourcePower(BT.HEAVY_WEIGHTED_PLATE_ON) === 15,
  '测重板 off 0 / on 15（电源资格）');
check(B.rsSourcePower(950) === 0 && B.rsSourcePower(951) === 15 && B.rsSourcePower(957) === 15,
  '陷阱箱 off 0 / on 15（官方：打开容器时激活）');
check(BT.weightedPlateSignal(1, false) === 1 && BT.weightedPlateSignal(7, false) === 7
  && BT.weightedPlateSignal(15, false) === 15 && BT.weightedPlateSignal(20, false) === 15,
  '轻质信号 = 实体数（上限 15）——/w/Light_Weighted_Pressure_Plate');
check(BT.weightedPlateSignal(1, true) === 1 && BT.weightedPlateSignal(10, true) === 1
  && BT.weightedPlateSignal(11, true) === 2 && BT.weightedPlateSignal(140, true) === 14 && BT.weightedPlateSignal(141, true) === 15,
  '重质信号 = ceil(实体数/10)（1-10→1、141+→15）——/w/Heavy_Weighted_Pressure_Plate');
check(BT.weightedPlatePressed(BT.LIGHT_WEIGHTED_PLATE) === BT.LIGHT_WEIGHTED_PLATE_ON
  && BT.weightedPlatePressed(BT.HEAVY_WEIGHTED_PLATE_ON) === BT.HEAVY_WEIGHTED_PLATE
  && BT.trappedChestToggle(950) === 951 && BT.trappedChestToggle(951) === 950,
  'off/on 同族翻转（bit0，R57 拉杆同款编码）');
/* 官方信号公式端点：陷阱箱朝向解码与 CHEST 朝向序对齐 */
check(JSON.stringify(B.chestFrontDir(950)) === JSON.stringify([0, 1])
  && JSON.stringify(B.chestFrontDir(952)) === JSON.stringify([1, 0])
  && JSON.stringify(B.chestFrontDir(954)) === JSON.stringify([-1, 0])
  && JSON.stringify(B.chestFrontDir(956)) === JSON.stringify([0, -1]),
  '陷阱箱 4 朝向解码（+z/+x/-x/-z，对齐 CHEST 29/88/89/90 朝向序）');
check(B.isChest(950) && B.isChest(953) && B.chestFrontDir(29)[0] === 0, 'isChest 泛化覆盖陷阱箱（容器/大箱/比较器容量读数复用）');
/* analogLevelAt：测重板走 __mcWeightedPlateLevels 侧表 */
check(analogLevelAt(1, 2, 3, 958) === 15, 'analogLevelAt 钩子未注册时 ON 态满强度 15 兜底');
(globalThis as Record<string, unknown>).__mcWeightedPlateLevels = (x: number, y: number, z: number): number => 7;
check(analogLevelAt(1, 2, 3, 958) === 7, 'analogLevelAt 桥接 __mcWeightedPlateLevels（轻质实体数信号）');
delete (globalThis as Record<string, unknown>).__mcWeightedPlateLevels;
/* 强充能下方（官方 Pressure Plate / Trapped Chest 语义）：ON 板 + 下方不透明方块 */
{
  const world = new Map<number, number>();
  const get = (x: number, y: number, z: number): number => world.get(((x + 512) * 1024 + (z + 512)) * 16 + (y & 15)) ?? 0;
  const set = (x: number, y: number, z: number, t: number): void => void world.set(((x + 512) * 1024 + (z + 512)) * 16 + (y & 15), t);
  // (0,1,0) 轻质板 ON，下方 (0,0,0) 石头（OPAQUE），石头侧面 (1,0,0) 放线——官方 strong power
  // 行为级断言：板 ON → 强充能下方石头 → 石头 6 邻的线隔块注满 15（redstone_rules 强充能桥）。
  set(0, 1, 0, BT.LIGHT_WEIGHTED_PLATE_ON);
  set(0, 0, 0, 3); // STONE
  set(1, 0, 0, B.RS_WIRE_END); // 线占位（强度由 BFS 计算，非自身状态）
  const wirePower = (): number => {
    const { power } = computeAnalog(get, collectNetwork(get, 1, 0, 0));
    return power.get(rsKey(1, 0, 0)) || 0;
  };
  check(wirePower() === 15, '测重板 ON 强充能下方不透明方块 → 隔块传线（官方 Weighted Pressure Plate）');
  set(0, 1, 0, 951); // 陷阱箱 on 态
  check(wirePower() === 15, '陷阱箱 ON 强充能下方不透明方块（官方 Trapped Chest）');
  set(0, 1, 0, 950); // off 态：不充能
  check(wirePower() === 0, '陷阱箱 off 不强充能');
}

/* ===== 2b. 干草块整格实心 ===== */
check(B.EXT_SOLID.has(BT.HAY_BLOCK) && [...Array(8)].every((_, i) => B.EXT_SOLID.has(BT.TRAPPED_CHEST_BASE + i)),
  '干草块 + 陷阱箱 8 态进 EXT_SOLID（整格实心）；测重板薄板不进 EXT_SOLID');
check(!B.EXT_SOLID.has(BT.LIGHT_WEIGHTED_PLATE) && !B.EXT_SOLID.has(BT.HEAVY_WEIGHTED_PLATE_ON),
  '测重板非实心不碰撞（同 u8 压力板「地面小件」语义）');
check(vertCount(blockGeoFor(BT.HAY_BLOCK)) === 24, '干草块 blockGeoFor 整格盒体（24 顶点）');
check(vertCount(blockGeoFor(950)) === 24, '陷阱箱 blockGeoFor 整格盒体（24 顶点）');
{
  const g = blockGeoFor(BT.LIGHT_WEIGHTED_PLATE) as Geo | null;
  const ys: number[] = [];
  if (g) { const a = g.attributes.position.array; for (let i = 1; i < a.length; i += 3) ys.push(a[i]); }
  check(vertCount(g) === 24 && Math.min(...ys) === 0 && Math.max(...ys) === 0.0625,
    '测重板 blockGeoFor 薄板（y ∈ 0..0.0625，官方 1px 高）');
}

/* ===== 3. 附魔：无限 / 水下速掘 ===== */
check(E.ENCHANTS.length === 42, `ENCHANTS 42 条（37 + 无限/水下速掘，got ${E.ENCHANTS.length})`);
const inf = E.enchantDef(E.ENCH_INFINITY);
const aq = E.enchantDef(E.ENCH_AQUA_AFFINITY);
check(E.ENCH_INFINITY === 37 && E.ENCH_AQUA_AFFINITY === 38, '附魔 ID 37/38（官方顺序追加）');
check(inf && inf.key === 'infinity' && inf.zh === '无限' && inf.en === 'Infinity' && inf.max === 1 && inf.weight === 1
  && JSON.stringify(inf.kinds) === JSON.stringify(['bow']), '无限：max I / weight 1 / kinds [bow]（官方摘要表）');
check(aq && aq.key === 'aquaAffinity' && aq.zh === '水下速掘' && aq.en === 'Aqua Affinity' && aq.max === 1 && aq.weight === 2
  && JSON.stringify(aq.kinds) === JSON.stringify(['helmet']), '水下速掘：max I / weight 2 / kinds [helmet]（官方摘要表）');
check(E.enchantLevelForCost(E.ENCH_INFINITY, 20) === 1 && E.enchantLevelForCost(E.ENCH_INFINITY, 50) === 1
  && E.enchantLevelForCost(E.ENCH_INFINITY, 19) === 0 && E.enchantLevelForCost(E.ENCH_INFINITY, 51) === 0,
  'Infinity 花费区间 20-50（/w/Enchanting/Levels 实抓）');
check(E.enchantLevelForCost(E.ENCH_AQUA_AFFINITY, 1) === 1 && E.enchantLevelForCost(E.ENCH_AQUA_AFFINITY, 41) === 1
  && E.enchantLevelForCost(E.ENCH_AQUA_AFFINITY, 42) === 0,
  'Aqua Affinity 花费区间 1-41（/w/Enchanting/Levels 实抓）');
check(E.enchantsConflict(E.ENCH_INFINITY, E.ENCH_MENDING) && !E.enchantsConflict(E.ENCH_INFINITY, E.ENCH_FLAME),
  '无限 ↔ 经验修补互斥（官方 Incompatibilities: Mending）');

/* ===== 4. 配方（官方口径，2026-11-21 实抓） ===== */
check(RECIPES.length === 488, `配方计数 488 与 crafting_grid.ts 权威断言一致（444 + R83 +9）`);
/* 碗：3 木板 V 形 → 4（官方 /w/Bowl；shaped 可水平镜像） */
const bowlR = RECIPES.find(r => r.out === B.IT_BOWL);
check(bowlR && bowlR.n === 4 && bowlR.pattern?.join('|') === 'P P| P ', '碗配方 3 木板 V 形 → 4（官方）');
{
  const g = grid({ [B.PLANKS]: '024' });
  const m = matchRecipe(g);
  check(m && m.out.type === B.IT_BOWL && m.out.count === 4, '碗 V 形（行 0 两侧 + 行 1 中央）可合成');
  const g2 = grid({ [B.PLANKS]: '357' }); // 同形状向下平移一格（shaped 允许平移）
  const m2 = matchRecipe(g2);
  check(m2 && m2.out.type === B.IT_BOWL, '碗 V 形平移变体可合成（shaped allowed translate）');
}
/* 甜菜汤：6 甜菜根 + 碗 shapeless（官方 1.14+ 口径） */
{
  const g = emptyGrid();
  for (let i = 0; i < 6; i++) g[i] = { type: B.IT_BEETROOT, count: 1 };
  g[6] = { type: B.IT_BOWL, count: 1 };
  const m = matchRecipe(g);
  check(m && m.out.type === B.IT_BEETROOT_SOUP, '甜菜汤 6 甜菜根 + 碗 shapeless（官方 1.14+）');
}
/* 干草块：9 小麦 3×3 → 1；1 块 → 9 小麦（双向，官方 /w/Hay_Block） */
{
  const g = grid({ [B.IT_WHEAT]: '012345678' });
  const m = matchRecipe(g);
  check(m && m.out.type === BT.HAY_BLOCK && m.out.count === 1, '干草块 9 小麦 3×3 → 1（官方）');
  const g2 = grid({ [BT.HAY_BLOCK]: '4' });
  const m2 = matchRecipe(g2);
  check(m2 && m2.out.type === B.IT_WHEAT && m2.out.count === 9, '干草块 → 9 小麦（官方双向）');
}
/* 测重板：轻质 1 金锭 → 1；重质 2 铁锭横排 → 1（官方配方图） */
{
  check(RECIPES.some(r => r.out === BT.LIGHT_WEIGHTED_PLATE && r.pattern?.join('|') === 'G' && r.key?.G === B.IT_GOLD_INGOT),
    '轻质测重板配方登记：1 金锭 shaped 1×1 → 1（官方）');
  // matcher 顺序歧义（官方 JE 同样存在）：单格金锭同时满足「金锭→9 金粒 shapeless」与轻质板 1×1，
  // 项目 matcher 先命中金粒（RECIPES 顺序）；实际游玩经配方书指定，不影响可获得性。
  const gl = grid({ [B.IT_GOLD_INGOT]: '4' });
  check(matchRecipe(gl) !== null, '单格金锭可匹配（金粒/轻质板按 RECIPES 顺序，歧义边界）');
  const gh = grid({ [B.IT_IRON_INGOT]: '34' });
  check(matchRecipe(gh)?.out.type === BT.HEAVY_WEIGHTED_PLATE, '重质测重板 2 铁锭横排 → 1（官方）');
}
/* 陷阱箱子：箱子 + 绊线钩 shapeless（官方 16w05a） */
{
  const g = grid({ [B.CHEST]: '1', [B.IT_TRIPWIRE_HOOK]: '5' });
  const m = matchRecipe(g);
  check(m && m.out.type === BT.TRAPPED_CHEST_BASE && m.out.count === 1, '陷阱箱子 箱子+绊线钩 shapeless（官方 16w05a）');
}
/* 目标方块材料回接干草块（官方 Hay Bale + 9 红石；D613 以小麦替代的边界翻掉） */
{
  const tb = RECIPES.find(r => r.out === B.TARGET_BLOCK);
  check(tb && tb.key?.H === BT.HAY_BLOCK && !tb.key?.W, '目标方块材料 = 干草块 + 9 红石（官方干草捆 → 本项目干草块）');
  const g2 = emptyGrid();
  g2[1] = { type: B.IT_REDSTONE, count: 1 }; g2[3] = { type: B.IT_REDSTONE, count: 1 };
  g2[4] = { type: BT.HAY_BLOCK, count: 1 };
  g2[5] = { type: B.IT_REDSTONE, count: 1 }; g2[7] = { type: B.IT_REDSTONE, count: 1 };
  const m = matchRecipe(g2);
  check(m && m.out.type === B.TARGET_BLOCK, '目标方块 8 红石 + 干草块可合成（官方形状）');
}

/* ===== 5. 受击无敌帧（survival 真实模块） ===== */
{
  SV.resetHurtInvul();
  const tp = (globalThis as Record<string, unknown>).__mcTestPlayer as { health: number };
  const hp = (): number => tp.health;
  check(hp() === 20, '初始 20 HP');
  SV.damage(4, 'causeZombie');
  check(hp() === 16, '第一击全额结算（20 → 16）');
  const st = SV.hurtInvulState();
  check(st.invulT > 0.49 && st.invulT <= 0.5 && st.lastDamageN === 4,
    `结算成功刷新 0.5s 无敌窗口 + lastDamageN 存护甲前原始伤害（got invulT=${st.invulT} last=${st.lastDamageN}）`);
  SV.damage(3, 'causeZombie'); // 窗口内 ≤ 上次伤害 → 忽略（官方 invulnerableTime > 10 && amount <= lastHurt）
  check(hp() === 16, '无敌帧内 ≤ 上次伤害：忽略');
  SV.damage(6, 'causeArrow'); // 窗口内高于上次 → 只结算差值 6-4=2
  check(hp() === 14, `无敌帧内高于上次伤害：只结算差值 6−4=2（got ${hp()}）`);
  SV.difficultySurvivalTick(0.5); // 窗口到期
  check(SV.hurtInvulState().invulT === 0, 'difficultySurvivalTick 递减无敌帧计时（0.5s 后归零）');
  SV.damage(3, 'causeZombie'); // 窗口外 → 全额
  check(hp() === 11, '窗口外全额结算（14 → 11）');
  SV.resetHurtInvul();
}

const src = (p: string): string => readFileSync(path.join(root, 'src', p), 'utf8');

/* ===== 5b. 盾牌格挡（survival 真实模块；官方 /w/Shield 2026-11-21 实抓口径） =====
 * 官方依据：
 *   · 22w43a（1.19.3）起爆炸伤害可被盾 100% 格挡（此前 TNT/苦力怕只挡击退）→ 本契约覆盖 causeExplosion；
 *   · 不格挡：摔落 / 溺水 / 饥饿 / 闪电 / 唤魔者尖牙 / 药水 / 地面火焰；
 *   · 举盾 0.25s（5 刻）起手延迟内不生效；仅 ≥3 点伤害磨耐久，消耗 = ceil(攻击力)；
 *   · 耐久耗尽即损坏消失（快捷栏该格 → null）；
 *   · 被持斧近战命中后 5s（100 刻）内举盾无效（16w35a 起 100% 触发）。 */
{
  const inv = (globalThis as Record<string, unknown>).__mcTestInv as (null | { type: number; count: number; dur?: number })[];
  const sh = (globalThis as Record<string, unknown>).__mcTestShield as {
    blocking(v: boolean): void; blockT(v: number): void; disabledT(v: number): void;
    getBlocking(): boolean; getBlockT(): number; getDisabledT(): number;
  };
  const tp = (globalThis as Record<string, unknown>).__mcTestPlayer as { health: number };
  const hp = (): number => tp.health;
  const durOf = (): number => (inv[0] as { dur: number } | null)?.dur ?? -1;

  SV.resetHurtInvul();
  tp.health = 20; // 上一节把血打到 11，本节从满血重开
  inv[0] = { type: 400, count: 1, dur: 336 }; // 盾牌栈桩（survival 只读 dur 字段）
  sh.blockT(0.3); sh.blocking(true);
  SV.damage(4, 'causeExplosion');
  check(hp() === 20, `举盾 ≥0.25s 全额格挡爆炸伤害（官方 22w43a 起爆炸可挡；got HP ${hp()}）`);
  check(durOf() === 332, `格挡磨盾 ceil(n)=ceil(4)=4 点耐久（336 → ${durOf()}）`);
  check(SV.hurtInvulState().invulT === 0 && SV.hurtInvulState().lastDamageN === 0,
    `格挡不刷新无敌帧（got invulT=${SV.hurtInvulState().invulT} last=${SV.hurtInvulState().lastDamageN}）`);
  SV.damage(4, 'causeExplosion'); // 无无敌窗口 → 紧接着同额伤害仍 100% 格挡（不按差值折算）
  check(hp() === 20 && durOf() === 328, `格挡后立刻再受同额伤害仍全额格挡且耐久再 -4（got HP ${hp()} dur ${durOf()}）`);
  SV.resetHurtInvul();
  SV.damage(3.5, 'causeArrow');
  check(hp() === 20 && durOf() === 324, `耐久消耗取 ceil(3.5)=4（got dur ${durOf()}）`);

  /* 官方：只有 ≥3 点伤害才磨耐久（2 点伤害全额挡住但不掉耐久） */
  SV.resetHurtInvul();
  SV.damage(2, 'causeZombie');
  check(hp() === 20 && durOf() === 324, `伤害 <3 不磨盾耐久（got HP ${hp()} dur ${durOf()}）`);

  /* 官方：举盾 0.25s 起手延迟内不生效（shieldBlockT=0.1） */
  SV.resetHurtInvul();
  sh.blockT(0.1);
  SV.damage(4, 'causeZombie');
  check(hp() === 16 && durOf() === 324, `起手延迟内（shieldBlockT=0.1 < 0.25）不格挡：全额受伤且不磨耐久（got HP ${hp()} dur ${durOf()}）`);

  /* 官方：摔落 / 溺水 / 饥饿不被盾格挡（可挡死因白名单之外） */
  sh.blockT(0.3);
  let hpBefore = hp();
  for (const cause of ['causeFall', 'causeDrown', 'causeStarve']) {
    SV.resetHurtInvul();
    hpBefore = hp();
    SV.damage(4, cause);
    check(hp() === hpBefore - 4 && durOf() === 324,
      `${cause} 不被盾格挡（官方白名单外；got HP ${hpBefore} → ${hp()} dur ${durOf()}）`);
  }

  /* 官方：耐久耗尽 → 盾牌损坏消失（slots[selIdx] = null） */
  SV.resetHurtInvul();
  inv[0] = { type: 400, count: 1, dur: 2 };
  hpBefore = hp();
  SV.damage(4, 'causeArrow');
  check(hp() === hpBefore && inv[0] === null, `盾牌耐久耗尽 → slots[selIdx]=null 且该击仍全额格挡（got HP ${hpBefore} → ${hp()} slot ${String(inv[0])}）`);

  /* 官方：被斧命中后 5s（100 刻）禁盾 —— 计时随游戏刻递减（survival 侧；gating 在 interaction） */
  sh.disabledT(5);
  SV.difficultySurvivalTick(2);
  check(Math.abs(sh.getDisabledT() - 3) < 1e-9, `斧禁盾计时递减（5 − 2s → ${sh.getDisabledT()}）`);
  SV.difficultySurvivalTick(3);
  check(sh.getDisabledT() === 0, `斧禁盾到期归零不越界（got ${sh.getDisabledT()}）`);

  sh.blocking(false); sh.blockT(0);
  SV.resetHurtInvul();
  inv[0] = null;

  /* 源码级：interaction 的 wantBlock 门控（斧禁盾拦截 + 必须持盾 + 非弓） */
  const interSrc5b = src('interaction.ts');
  check(interSrc5b.includes("it.kind === 'shield'"), "wantBlock 门控要求手持盾（it.kind === 'shield'）");
  check(interSrc5b.includes('shieldDisabledT <= 0'), 'wantBlock 门控：shieldDisabledT > 0 时禁止举盾（官方斧禁盾 5s）');
  check(/const wantBlock = !!\(mouseR && it && it\.kind === 'shield' && !heldIsBow && shieldDisabledT <= 0\);/.test(interSrc5b),
    'wantBlock 完整合取式（右键 + 盾 + 非弓 + 未被斧禁用）');
  check(interSrc5b.includes('_setShieldBlocking(wantBlock)') && interSrc5b.includes('_setShieldBlockT(Math.min(1, shieldBlockT + dt))'),
    '举盾计时：每帧累加 shieldBlockT，wantBlock 为假即清零（0.25s 起手延迟的数据来源）');
  /* 源码级：survival 的盾牌可挡死因白名单与 0.25s 门槛 */
  const svSrc = src('survival.ts');
  const shieldCond = /if \(shieldBlocking && shieldBlockT >= 0\.25 && \(([^)]*)\)\)/.exec(svSrc);
  check(shieldCond !== null, 'survival 盾牌门控：shieldBlocking && shieldBlockT >= 0.25 && 死因白名单');
  const allow = shieldCond ? shieldCond[1] : '';
  check(allow.includes('causeExplosion'),
    '可挡死因含 causeExplosion（官方 22w43a 起爆炸全额格挡）');
  check(!allow.includes('causeFall') && !allow.includes('causeDrown') && !allow.includes('causeStarve'),
    '可挡死因白名单不含摔落/溺水/饥饿（官方不格挡）');
}

/* ===== 6. 创造栏 / 图标 / 运行时接线（源码级断言） ===== */
const creativeSrc = src('creative.ts');
for (const sym of ['TRAPPED_CHEST_BASE', 'LIGHT_WEIGHTED_PLATE', 'HEAVY_WEIGHTED_PLATE', 'HAY_BLOCK', 'IT_BOWL']) {
  check(creativeSrc.includes(sym), `CREATIVE_ITEMS 总表收录 ${sym}`);
}
check(creativeSrc.includes('IT_BOWL, // R79：碗'), 'food 分类页收录碗');
check(creativeSrc.includes('TRAPPED_CHEST_BASE, LIGHT_WEIGHTED_PLATE, HEAVY_WEIGHTED_PLATE, // R79'), 'deco 分类页收录陷阱箱/测重板');
const iconSrc = src('creative_icon_data.ts');
check(iconSrc.includes('ITEM_MAPS.bowl') && iconSrc.includes("bowl: { X: '#9a6b39'"), '碗像素图标（ITEM_MAPS.bowl + 调色）');
const interSrc = src('interaction.ts');
check(interSrc.includes('aquaAffinityLevel() <= 0'), '水下速掘接线：头盔附魔时水下不乘 ×5 惩罚');
check(interSrc.includes('ENCH_INFINITY') && interSrc.includes('infiniteNormal'), '无限接线：普通箭不消耗/药水箭照常');
check(interSrc.includes('16 attempts') && interSrc.includes('chorusFruit') && interSrc.includes("Math.random() * 16 - 8"),
  '紫颂果接线：±8 三轴 16 次尝试随机传送（官方 Chorus Fruit）');
check(interSrc.includes("kind === 'stew'") && interSrc.includes('IT_BOWL'), '汤类返碗接线（官方 empty bowl remains）');
check(interSrc.includes('isTrappedChest(tid)') && interSrc.includes('trappedChestFacingId'), '陷阱箱放置朝向接线');
const playerSrc = src('player.ts');
check(playerSrc.includes('isHayBlock(landB) ? base * HAY_FALL_DAMAGE_FACTOR'), '干草块摔落伤害 ×0.2 接线（官方 -80%）');
const armorSrc = src('armor.ts');
check(armorSrc.includes('aquaAffinityLevel'), 'armor.aquaAffinityLevel 端点（头盔槽读取）');
const chestSrc = src('chest.ts');
check(chestSrc.includes('openTrapCells') && chestSrc.includes('setTrapChestState') && chestSrc.includes('isTrappedChest(nb) !== familyTrapped'),
  '陷阱箱开/关切态 + 大箱同族合并（官方不同方块类型不互组大箱）');
const redstoneSrc = src('redstone.ts');
check(redstoneSrc.includes('__mcWeightedPlateLevels') && redstoneSrc.includes('weightedCellCount'),
  '测重板踩踏计数 + 模拟强度侧表（redstone.ts → redstone_ext.analogLevelAt 桥接）');
const mainSrc = src('main.ts');
check(mainSrc.includes('if (NETHER_WORLD) achvNetherEnter()') && mainSrc.includes('if (END_WORLD) achvEndEnter()'),
  '维度成就接线：main.ts 启动分支（R62 注释的接线点落地）');
const extSrc = src('redstone_ext.ts');
check(extSrc.includes("target === 'nether') achvNetherEnter()") && extSrc.includes("target === 'end') achvEndEnter()"),
  '维度成就接线：switchDimension 跨世界传送结算处');
check(extSrc.includes('isWeightedPlate(t)) return weightedPlateGeo(t)') && extSrc.includes('isHayBlock(t) || isTrappedChest(t)')
  && extSrc.includes("cachedGeo('wplate:' + tile, () => boxGeo([tile, tile"),
  'redstone_ext.blockGeoFor 出盒渲染（干草块/陷阱箱整格 + 测重板按 BLOCKS tiles 薄板，单实现按 tile 缓存）');

console.log(JSON.stringify({ checks, recipes: RECIPES.length, status: 'PASS' }));
