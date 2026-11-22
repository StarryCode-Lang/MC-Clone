/* 契约测试：染料系统 + 羊 16 色（Day9 批次）—— node 直跑：node test/contracts/dye_sheep.ts
 *
 * 覆盖（数值来源 minecraft.wiki/w/Sheep、/w/Dye、/w/Wool，2026-10-26 实抓）：
 *   1. 颜色序号表（0=white…15=black，官方 Color byte 顺序）：WOOL_OF_COLOR / DYE_OF_COLOR 16 全，
 *      与 blocks 的 WOOL_OF_DYE 交叉一致；16 色羊毛均已注册进 BLOCKS/OPAQUE
 *   2. sheepSpawnColor 官方生成概率表：端点（0/0.999/区间边界）+ 百万网格分布
 *      （白 81.836%、浅灰/灰/黑各 5%、棕 3%、粉 0.164%）
 *   3. babySheepColor 官方遗传规则：同色→同色（不消耗随机数）、异色可调和→混合色（9 组官方
 *      Color mixing，双向确定）、异色不可调和→等概率取一亲本
 *   4. DYE_MIXES（blocks）与官方 9 组调和一致（测试内置独立对照表）
 *   5. mobDrops 羊毛带色（color 参 + 越界收敛 + sheared 不掉 + 4 参旧调用兼容）
 *   6. 配方：花→染料 6 条、青金石→蓝 1 条、二次调和 9 条、染羊毛 16 条（全部 shapeless，
 *      走真实 matchRecipe 3×3 网格语义）
 *   7. applySheepDye / sheepDyeDecision：变色 / 同色不消耗 / 剪过毛不可染（官方）/ 非染料拒绝；
 *      染色不改 sheared；剪毛掉对应色（shearDropType）；长回羊毛用新色（applyShearedLook）
 *   8. 渲染配色：sheepWoolHex 16 色且白 = 既有 0xE6E6E6（视觉零回归）；生成羊外观按 color
 *   9. 繁殖遗传接线：两只求爱羊经 updateMobs 真实 tryBreed → 幼崽按规则着色
 *  10. 实体快照：长度 10 = [type,x,y,z,yaw,health,homeX,homeZ,flags,color]（仅非白羊升级），
 *      旧档 6/7/8/9 语义不变（缺省色 = 白）；roundtrip 颜色/剪毛状态保持
 *
 * 运行方式说明（为什么自打包）：同 test/contracts/lapis.ts、orbs.ts —— src 业务模块以无扩展名
 * 说明符互相引用，config.ts 顶层访问 location/localStorage，Node 原生 import 无法解析；用项目
 * 自带的 rolldown 打包为单文件 ESM 再 import。entities/crafting 的渲染与 UI 依赖（render/world/
 * fx/audio/lighting/interaction/survival/inventory/creative/input/armor/player）以桩模块替换；
 * mobrules/blocks/crafting(matchRecipe)/savedata/experience/enchants/worldgen/pathfind/orbs 全走真实代码。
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
const entryPath = path.join(tmpDir, 'dye_sheep_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import { RECIPES, matchRecipe } from '../../src/crafting';
import {
  mobDrops, sheepSpawnColor, babySheepColor, SHEEP_COLORS, WOOL_OF_COLOR, DYE_OF_COLOR,
  sheepColorOfDye, sheepColorIndex,
} from '../../src/mobrules';
import {
  mobs, spawnMobAt, updateMobs, serializeMobs, restoreMobs, shearMob, applySheepDye, sheepDyeDecision,
  sheepWoolHex, shearDropType, applyShearedLook,
} from '../../src/entities';
import { setWorldGenContext } from '../../src/worldgen';
export { B, RECIPES, matchRecipe, mobDrops, sheepSpawnColor, babySheepColor, SHEEP_COLORS, WOOL_OF_COLOR,
  DYE_OF_COLOR, sheepColorOfDye, sheepColorIndex, mobs, spawnMobAt, updateMobs, serializeMobs, restoreMobs,
  shearMob, applySheepDye, sheepDyeDecision, sheepWoolHex, shearDropType, applyShearedLook, setWorldGenContext };
`);

/* —— DOM / 浏览器全局 shim（config.ts 顶层需要；打包 banner 在模块求值前注入）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0, innerHTML: '' });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/* —— 渲染 / UI 依赖桩：node 无 WebGL 与世界数据。player 桩经 globalThis.__dyeStubPlayer
 *  暴露玩家位置句柄（serializeMobs 按距玩家排序要用）。 —— */
const STUB_SOURCE: Record<string, string> = {
  render: 'export const scene = { add() {}, remove() {} };\n' +
    'export const camera = { position: { x: 0, y: 1.62, z: 0, isVector3: true } };',
  player: 'const player = { pos: { x: 0, y: 64, z: 0 }, vel: { x: 0, y: 0, z: 0 } };\n' +
    'export function drainFood() {}\nexport function addExhaustion() {}\n' +
    '(globalThis).__dyeStubPlayer = player;\n' +
    'export const keys = {};\nexport function isSolid() { return false; }\nexport { player };',
  world: 'export function getBlock() { return 0; }\nexport const chunks = new Map();\nexport function setBlock() {}',
  fx: 'export function spawnParticles() {} export function burst() {} export function emitSmoke() {}\n' +
    'export function spawnArrow() {} export function spawnDrop() {} export function spawnProj() {}',
  audio: 'export function playTone() {} export function sndMobAt() {} export function sndPatrolHorn() {}\nexport function sndSquid() {} export function sndClick() {} export function playNoise() {}\nexport function setRainAmbient() {}',
  weather: 'export const weather = ["clear"];\nexport const wCur = { rain: 0, snow: 0 };',
  lighting: 'export function getLightRaw() { return 0; }',
  interaction: 'export function camDir() { return { x: 0, y: 0, z: -1 }; }',
  survival: 'export function damage() {}',
  inventory: 'export const slots = new Array(9).fill(null); export const selIdx = 0;\n' +
    'export function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}\n' +
    'export function returnStackToHotbar() { return false; } export function swapSelectedWith() {}\n' +
    'export function addStackAtomic() { return false; }',
  creative: 'export function showToast() {} export function iconFor() { return null; }',
  input: 'export function _setMouseL() {} export function _setMouseR() {}\n' +
    'export function lockPointer() {} export function releaseGameInput() {}\n' +
    'export const overlayEl = { style: {} };',
  armor: 'export const ARMOR_SLOT_COUNT = 4; export const armorSlots = [null, null, null, null];\n' +
    'export function unequipArmor() {}',
};
const stubs = {
  name: 'dye-sheep-contracts-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/')) return null;
    const m = /^\.\/(render|player|world|fx|audio|lighting|interaction|survival|inventory|creative|input|armor)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { dye_sheep_contracts: entryPath },
  platform: 'node',
  plugins: [stubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'dye_sheep_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);
const { B, RECIPES, matchRecipe, mobDrops, sheepSpawnColor, babySheepColor, SHEEP_COLORS, WOOL_OF_COLOR,
  DYE_OF_COLOR, sheepColorOfDye, mobs, spawnMobAt, updateMobs, serializeMobs, restoreMobs, shearMob,
  applySheepDye, sheepDyeDecision, sheepWoolHex, shearDropType, applyShearedLook, setWorldGenContext } = M as {
  B: typeof import('../../src/blocks');
  RECIPES: { kind: string; out: number; n: number; ingredients?: number[] }[];
  matchRecipe: typeof import('../../src/crafting')['matchRecipe'];
  mobDrops: typeof import('../../src/mobrules')['mobDrops'];
  sheepSpawnColor: typeof import('../../src/mobrules')['sheepSpawnColor'];
  babySheepColor: typeof import('../../src/mobrules')['babySheepColor'];
  SHEEP_COLORS: readonly string[];
  WOOL_OF_COLOR: readonly number[];
  DYE_OF_COLOR: readonly number[];
  sheepColorOfDye: typeof import('../../src/mobrules')['sheepColorOfDye'];
  mobs: import('../../src/entities')['mobs'];
  spawnMobAt: typeof import('../../src/entities')['spawnMobAt'];
  updateMobs: typeof import('../../src/entities')['updateMobs'];
  serializeMobs: typeof import('../../src/entities')['serializeMobs'];
  restoreMobs: typeof import('../../src/entities')['restoreMobs'];
  shearMob: typeof import('../../src/entities')['shearMob'];
  applySheepDye: typeof import('../../src/entities')['applySheepDye'];
  sheepDyeDecision: typeof import('../../src/entities')['sheepDyeDecision'];
  sheepWoolHex: typeof import('../../src/entities')['sheepWoolHex'];
  shearDropType: typeof import('../../src/entities')['shearDropType'];
  applyShearedLook: typeof import('../../src/entities')['applyShearedLook'];
  setWorldGenContext: typeof import('../../src/worldgen')['setWorldGenContext'];
};

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

setWorldGenContext(1337, false);

/* —— 官方对照数据（测试内置，独立于实现）—— */
// 颜色序号（minecraft.wiki/w/Sheep ID 表 = Java Color byte 顺序）
const EXPECTED = {
  colors: ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray',
    'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'],
  wools: ['WOOL_WHITE', 'WOOL_ORANGE', 'WOOL_MAGENTA', 'WOOL_LIGHT_BLUE', 'WOOL_YELLOW', 'WOOL_LIME',
    'WOOL_PINK', 'WOOL_GRAY', 'WOOL_LIGHT_GRAY', 'WOOL_CYAN', 'WOOL_PURPLE', 'WOOL_BLUE', 'WOOL_BROWN',
    'WOOL_GREEN', 'WOOL_RED', 'WOOL_BLACK'],
  dyes: ['IT_BONE_MEAL', 'IT_DYE_ORANGE', 'IT_DYE_MAGENTA', 'IT_DYE_LIGHT_BLUE', 'IT_DYE_YELLOW',
    'IT_DYE_LIME', 'IT_DYE_PINK', 'IT_DYE_GRAY', 'IT_DYE_LIGHT_GRAY', 'IT_DYE_CYAN', 'IT_DYE_PURPLE',
    'IT_DYE_BLUE', 'IT_DYE_BROWN', 'IT_DYE_GREEN', 'IT_DYE_RED', 'IT_DYE_BLACK'],
  // 官方繁殖调和 9 组（wiki/w/Sheep#Breeding 的 Color mixing 表；与 /w/Dye 一致）
  mixes: [
    ['white', 'gray', 'light_gray'], ['white', 'black', 'gray'], ['white', 'red', 'pink'],
    ['white', 'green', 'lime'], ['white', 'blue', 'light_blue'], ['red', 'yellow', 'orange'],
    ['red', 'blue', 'purple'], ['green', 'blue', 'cyan'], ['purple', 'pink', 'magenta'],
  ],
} as const;
const colorIdx = (name: string) => EXPECTED.colors.indexOf(name);

/* —— 1. 颜色序号表与映射 —— */
check(SHEEP_COLORS.length === 16 && SHEEP_COLORS.every((n, i) => n === EXPECTED.colors[i]),
  'SHEEP_COLORS = official 16-color order 0=white..15=black');
check(WOOL_OF_COLOR.length === 16 && WOOL_OF_COLOR.every((id, i) => id === B[EXPECTED.wools[i] as keyof typeof B]),
  'WOOL_OF_COLOR maps every color to its wool block');
check(DYE_OF_COLOR.length === 16 && DYE_OF_COLOR.every((id, i) => id === B[EXPECTED.dyes[i] as keyof typeof B]),
  'DYE_OF_COLOR maps every color to its dye item (white = bone meal)');
for (let c = 0; c < 16; c++) {
  check(B.OPAQUE[WOOL_OF_COLOR[c]] === 1, `wool of color ${c} is registered opaque`);
  check(B.WOOL_OF_DYE[DYE_OF_COLOR[c]] === WOOL_OF_COLOR[c], `WOOL_OF_DYE[DYE_OF_COLOR[${c}]] closes the loop`);
}
check(sheepColorOfDye(B.IT_DYE_RED) === 14 && sheepColorOfDye(B.IT_BONE_MEAL) === 0,
  'sheepColorOfDye inverse mapping (red=14, bone meal=0)');
check(sheepColorOfDye(B.IT_WHEAT) === -1 && sheepColorOfDye(B.WOOL_WHITE) === -1,
  'non-dye items map to -1');

/* —— 2. sheepSpawnColor：端点 + 分布（官方 81.836 / 5 / 5 / 5 / 3 / 0.164）—— */
check(sheepSpawnColor(() => 0) === 0, 'spawn color at 0 = white');
check(sheepSpawnColor(() => 0.5) === 0, 'spawn color at midpoint = white');
check(sheepSpawnColor(() => 0.81836) === colorIdx('light_gray'), 'spawn boundary 0.81836 -> light_gray');
check(sheepSpawnColor(() => 0.86836) === colorIdx('gray'), 'spawn boundary 0.86836 -> gray');
check(sheepSpawnColor(() => 0.9) === colorIdx('gray'), 'spawn 0.9 -> gray');
check(sheepSpawnColor(() => 0.91836) === colorIdx('black'), 'spawn boundary 0.91836 -> black');
check(sheepSpawnColor(() => 0.96836) === colorIdx('brown'), 'spawn boundary 0.96836 -> brown');
check(sheepSpawnColor(() => 0.99836) === colorIdx('pink'), 'spawn boundary 0.99836 -> pink (rarest 0.164%)');
check(sheepSpawnColor(() => 0.999) === colorIdx('pink'), 'spawn color at 0.999 = pink (rarest 0.164%)');
check(sheepSpawnColor(() => 1) === 0, 'degenerate random >= 1 falls back to white');
{
  const N = 1_000_000;
  const counts = new Array(16).fill(0);
  for (let i = 0; i < N; i++) counts[sheepSpawnColor(() => i / N)]++;
  const expected: Array<[number, number]> = [
    [0, 0.81836], [8, 0.05], [7, 0.05], [15, 0.05], [12, 0.03], [6, 0.00164],
  ];
  for (const [c, p] of expected) {
    check(Math.abs(counts[c] - p * N) <= 2, `spawn distribution color ${c} ~ ${(p * 100).toFixed(3)}%`);
  }
  check(counts.reduce((a, b) => a + b, 0) === N, 'spawn distribution covers all rolls');
  const SPAWNABLE = [0, 8, 7, 15, 12, 6]; // 白/浅灰/灰/黑/棕/粉 之外只能染色获得
  for (let c = 0; c < 16; c++) {
    if (!SPAWNABLE.includes(c)) check(counts[c] === 0, `color ${c} never spawns naturally (dye-only)`);
  }
}

/* —— 3. babySheepColor：同色 / 可调和 / 不可调和 —— */
{
  let calls = 0;
  const rnd = () => { calls++; return 0.5; };
  check(babySheepColor(14, 14, rnd) === 14, 'same-color parents -> same color');
  check(calls === 0, 'same-color path consumes no randomness');
  for (const [a, b, mix] of EXPECTED.mixes) {
    const ia = colorIdx(a), ib = colorIdx(b), im = colorIdx(mix);
    check(babySheepColor(ia, ib, rnd) === im, `breed ${a}+${b} -> ${mix}`);
    check(babySheepColor(ib, ia, rnd) === im, `breed ${b}+${a} -> ${mix} (order independent)`);
  }
  check(calls === 0, 'mixable path is deterministic (no randomness)');
  check(babySheepColor(colorIdx('yellow'), colorIdx('blue'), () => 0) === colorIdx('yellow'),
    'non-mixable pair: random < 0.5 -> parent A');
  check(babySheepColor(colorIdx('yellow'), colorIdx('blue'), () => 0.999) === colorIdx('blue'),
    'non-mixable pair: random >= 0.5 -> parent B');
  check(babySheepColor(colorIdx('white'), colorIdx('yellow'), () => 0.5) === colorIdx('yellow'),
    'white+yellow not mixable (wiki "—") -> random parent');
  check(babySheepColor(99, 14, () => 0) === colorIdx('pink'),
    'out-of-range parent color clamps to white first (white+red -> pink)');
  check(babySheepColor(99, colorIdx('yellow'), () => 0) === 0,
    'clamped white + non-mixable yellow -> random parent (A = white)');
}

/* —— 4. DYE_MIXES（blocks）与官方 9 组一致（键序无关：两侧都按「色名排序」归一后比对）—— */
{
  const official = new Map(EXPECTED.mixes.map(([a, b, m]) =>
    [[a, b].sort().join(','), DYE_OF_COLOR[colorIdx(m)]] as const));
  const actual = Object.entries(B.DYE_MIXES);
  check(actual.length === 9, 'DYE_MIXES has exactly the 9 official secondary mixes');
  for (const [pair, dye] of actual) {
    check(official.get(pair.split(',').sort().join(',')) === dye,
      `DYE_MIXES[${pair}] matches the official mixing table`);
  }
}

/* —— 5. mobDrops 羊毛带色 —— */
{
  const red = mobDrops('sheep', () => 0, false, false, 0, 14);
  check(red.some(d => d.type === B.WOOL_RED && d.count === 1) && red.some(d => d.type === B.IT_MUTTON_RAW),
    'red sheep drops red wool + mutton');
  check(mobDrops('sheep', () => 0, false, false, 0).some(d => d.type === B.WOOL_WHITE),
    'default color = white wool (backward compatible)');
  check(mobDrops('sheep', () => 0, false, false, 0, 6).every(d => d.type !== B.WOOL_WHITE)
    && mobDrops('sheep', () => 0, false, false, 0, 6).some(d => d.type === B.WOOL_PINK),
    'pink sheep drops pink wool');
  check(mobDrops('sheep', () => 0, false, false, 0, 99).every(d => d.type === B.WOOL_WHITE || d.type === B.IT_MUTTON_RAW),
    'out-of-range color clamps to white');
  check(mobDrops('sheep', () => 0, false, true, 0, 14).every(d => d.type !== B.WOOL_RED),
    'sheared sheep drops no wool (any color)');
  const legacy4 = mobDrops('sheep', () => 0.5, false, true); // autotest TEST:shear 的既有 4 参调用
  check(legacy4.some(d => d.type === B.IT_MUTTON_RAW) && legacy4.every(d => d.type !== B.WOOL_WHITE),
    'legacy 4-arg call still works (mutton only when sheared)');
}

/* —— 6. 配方：花→染料 / 青金石→蓝 / 调和 / 染羊毛（真实 matchRecipe）—— */
const grid1 = (t: number) => { const g: Array<{ type: number; count: number } | null> = Array(9).fill(null); g[0] = { type: t, count: 1 }; return g; };
const grid2 = (a: number, b: number) => { const g: Array<{ type: number; count: number } | null> = Array(9).fill(null); g[0] = { type: a, count: 1 }; g[4] = { type: b, count: 1 }; return g; };
{
  const flowers: Array<[number, number]> = [
    [B.POPPY, B.IT_DYE_RED], [B.DANDELION, B.IT_DYE_YELLOW], [B.ALLIUM, B.IT_DYE_MAGENTA],
    [B.CORNFLOWER, B.IT_DYE_BLUE], [B.AZURE_BLUET, B.IT_DYE_LIGHT_GRAY], [B.OXEYE_DAISY, B.IT_DYE_LIGHT_GRAY],
  ];
  for (const [flower, dye] of flowers) {
    const m = matchRecipe(grid1(flower));
    check(!!m && m.out.type === dye && m.out.count === 1 && m.recipe.kind === 'shapeless',
      `flower -> dye recipe: ${B.BLOCKS[flower]?.name ?? flower} -> ${dye}`);
  }
  check(Object.entries(B.DYE_OF_FLOWER).length === 6, 'DYE_OF_FLOWER has 6 official entries');
  const lapis = matchRecipe(grid1(B.IT_LAPIS));
  check(!!lapis && lapis.out.type === B.IT_DYE_BLUE && lapis.recipe.kind === 'shapeless',
    'lapis -> blue dye (official 1:1)');
  for (const [a, b, mix] of EXPECTED.mixes) {
    const m = matchRecipe(grid2(DYE_OF_COLOR[colorIdx(a)], DYE_OF_COLOR[colorIdx(b)]));
    check(!!m && m.out.type === DYE_OF_COLOR[colorIdx(mix)], `dye mixing crafts ${a}+${b} -> ${mix}`);
  }
  for (let c = 0; c < 16; c++) {
    const m = matchRecipe(grid2(DYE_OF_COLOR[c], B.WOOL_WHITE));
    check(!!m && m.out.type === WOOL_OF_COLOR[c] && m.out.count === 1 && m.recipe.kind === 'shapeless',
      `dyeing wool: dye ${c} + white wool -> wool ${c}`);
  }
  // RECIPES 层面：16 条染羊毛 shapeless 且无重复产物缺失
  const woolRecipes = RECIPES.filter(r => r.kind === 'shapeless' && r.ingredients?.includes(B.WOOL_WHITE));
  check(woolRecipes.length === 16, 'exactly 16 wool-dyeing recipes registered');
  check(new Set(woolRecipes.map(r => r.out)).size === 16, 'each wool color has its dyeing recipe');
}

/* —— 7. 生成羊 color + 渲染配色 —— */
check(sheepWoolHex(0) === 0xe6e6e6, 'white wool hex unchanged (0xE6E6E6, zero visual regression)');
check(new Set(Array.from({ length: 16 }, (_, c) => sheepWoolHex(c))).size === 16, '16 distinct wool display colors');
check(sheepWoolHex(14) === 0xb02e26 && sheepWoolHex(-1) === 0xe6e6e6 && sheepWoolHex(NaN) === 0xe6e6e6,
  'sheepWoolHex clamps out-of-range to white');

/* —— 8. applySheepDye / sheepDyeDecision / 剪毛 / 长回 —— */
{
  mobs.length = 0;
  const sh = spawnMobAt(4, 4, 'sheep');
  check(Number.isInteger(sh.color) && sh.color! >= 0 && sh.color! <= 15, 'spawned sheep has a color in 0..15');
  check(sh.woolMat!.base.getHex() === sheepWoolHex(sh.color!), 'wool box rendered in the spawned color');
  sh.color = 0; applyShearedLook(sh);
  check(sh.woolMat!.base.getHex() === 0xe6e6e6, 'white sheep keeps the classic look');

  check(applySheepDye(sh, B.IT_DYE_RED) === 'dyed' && sh.color === 14,
    'dyeing white sheep red consumes -> color 14');
  check(sh.woolMat!.base.getHex() === 0xb02e26, 'wool box recolored after dyeing');
  const before = sh.color;
  check(applySheepDye(sh, B.IT_DYE_RED) === 'same' && sh.color === before,
    'same-color dye is a no-op (nothing consumed)');
  check(applySheepDye(sh, B.IT_BONE_MEAL) === 'dyed' && sh.color === 0,
    'bone meal dyes sheep back to white (official white dye)');
  check(applySheepDye(sh, B.IT_DYE_BLUE) === 'dyed' && sh.color === 11, 'blue dye -> color 11');
  check(applySheepDye(sh, B.IT_WHEAT) === 'refuse' && sh.color === 11, 'non-dye item refused');
  check(applySheepDye(sh, B.WOOL_WHITE) === 'refuse', 'wool block is not a dye item');
  // 判定纯函数：只读，不改状态
  const snapshot = sh.color;
  check(sheepDyeDecision(sh, B.IT_DYE_PINK) === 'dyed' && sh.color === snapshot,
    'sheepDyeDecision is pure (no mutation)');
  // 剪毛：剪过毛的羊官方不可染色；长回羊毛用新色
  const shearedCount = shearMob(sh, () => 0.5);
  check(shearedCount >= 1 && shearedCount <= 3 && sh.sheared === true, 'shearing still yields 1-3 wool');
  check(sh.woolMat!.base.getHex() === 0xd9b7a5, 'sheared undercoat color independent of dye');
  check(applySheepDye(sh, B.IT_DYE_PINK) === 'sheared' && sh.color === 11,
    'official: sheared sheep cannot be dyed until wool regrows');
  check(shearDropType(sh) === B.WOOL_BLUE, 'shearing drops the sheep\'s current color wool');
  sh.sheared = false; applyShearedLook(sh);
  check(sh.woolMat!.base.getHex() === 0x3c44aa, 'regrown wool comes back in the dyed color (blue)');
  // 非羊 / 濒死
  const pig = spawnMobAt(8, 8, 'pig');
  check(applySheepDye(pig, B.IT_DYE_RED) === 'refuse', 'dyeing a non-sheep refused');
  check(shearDropType(pig) === 0, 'non-sheep has no wool drop type');
}

/* —— 9. 繁殖遗传接线（真实 tryBreed via updateMobs）—— */
{
  mobs.length = 0;
  const a = spawnMobAt(4, 4, 'sheep');
  const b = spawnMobAt(5, 5, 'sheep');
  a.color = 0; b.color = 14; applyShearedLook(a); applyShearedLook(b);
  a.loveT = 1; b.loveT = 1;
  updateMobs(0.1); // breedTick 初始 0 → 本帧内触发一次 tryBreed
  const baby = mobs.find(m => m.type === 'sheep' && m.baby);
  check(!!baby, 'two sheep in love produce a lamb via updateMobs');
  check(baby!.color === 6, 'white + red parents -> pink lamb (official color mixing)');
  check(a.breedCd === 300 && b.breedCd === 300 && (a.loveT ?? 0) === 0, 'parents enter the 5-minute cooldown');
}

/* —— 10. 实体快照：长度 10 = 基础+home+flags+color；旧档 6/7/8/9 不变 —— */
{
  mobs.length = 0;
  const white = spawnMobAt(2, 2, 'sheep');
  white.color = 0;
  const colored = spawnMobAt(3, 3, 'sheep');
  colored.color = 14; applyShearedLook(colored);
  const coloredSheared = spawnMobAt(6, 6, 'sheep');
  coloredSheared.color = 11; applyShearedLook(coloredSheared);
  shearMob(coloredSheared, () => 0.5);
  const snap = serializeMobs() as unknown as Array<[string, ...number[]]>;
  const whiteRow = snap.find(e => e[0] === 'sheep' && e[1] === 2.5)!;
  const coloredRow = snap.find(e => e[0] === 'sheep' && e[9] === 14)!;
  const shearedRow = snap.find(e => e[0] === 'sheep' && e[9] === 11)!;
  check(whiteRow.length === 6, 'white sheep keeps the legacy length-6 shape (default color)');
  check(coloredRow.length === 10 && coloredRow[8] === 0 && coloredRow[9] === 14,
    'colored sheep upgrades to length 10: [...base, homeX=0, homeZ=0, flags=0, color=14]');
  check(shearedRow.length === 10 && shearedRow[8] === 1 && shearedRow[9] === 11,
    'sheared colored sheep persists flags=1 + color=11');
  const restored = restoreMobs(JSON.parse(JSON.stringify(snap)));
  check(restored === 3, 'snapshot roundtrip restores 3 sheep');
  const rWhite = mobs.find(m => m.type === 'sheep' && (m.color ?? 0) === 0)!;
  const rRed = mobs.find(m => m.color === 14)!;
  const rBlue = mobs.find(m => m.color === 11)!;
  check(!!rWhite && !!rRed && !!rBlue, 'all three sheep restored');
  check(rBlue.sheared === true && rBlue.woolMat!.base.getHex() === 0xd9b7a5,
    'sheared + color restored (undercoat look intact)');
  rBlue.sheared = false; applyShearedLook(rBlue);
  check(rBlue.woolMat!.base.getHex() === 0x3c44aa, 'restored sheep regrows in its saved color');
  check(rRed.woolMat!.base.getHex() === 0xb02e26, 'restored red sheep renders red');

  // 旧档形状兼容（缺省色 = 白）+ 长度 10 的容错
  const legacy = [
    ['sheep', 3, 70, 3, 0, 8],                       // 6 = 基础
    ['sheep', 5, 70, 5, 0, 8, 1],                    // 7 = +flags(sheared)
    ['sheep', 9, 70, 9, 0, 8, 100, 200],             // 8 = +home
    ['sheep', 11, 70, 11, 0, 8, 100, 200, 2],        // 9 = +home+flags(baby)
    ['villager', 13, 70, 13, 0, 12, 4, 5],           // 8（村民 home）
    ['sheep', 15, 70, 15, 0, 8, 0, 0, 0, 12],        // 10 = +color（棕羊）
    ['sheep', 17, 70, 17, 0, 8, 0, 0, 0, 'x'],       // 10 非法 color → 整行丢弃
  ];
  mobs.length = 0;
  const n = restoreMobs(legacy);
  check(n === 6, 'legacy 6/7/8/9 shapes restore unchanged; invalid length-10 row dropped');
  const sheep = mobs.filter(m => m.type === 'sheep');
  check(sheep.every(m => (m.color ?? 0) === 0 || m.color === 12), 'legacy sheep default to white; length-10 keeps color');
  check(sheep.find(m => m.pos.x === 5)?.sheared === true, 'length-7 sheared flag still honored');
  check(sheep.find(m => m.pos.x === 11)?.baby === true, 'length-9 baby flag still honored');
  check(sheep.find(m => m.pos.x === 15)?.color === 12, 'length-10 color restored');
  check(mobs.find(m => m.type === 'villager')?.home?.x === 4, 'villager home unchanged');
  // 白色羊的二次序列化不升级形状（存档 diff 最小化）
  mobs.length = 0;
  const w2 = spawnMobAt(1, 1, 'sheep'); w2.color = 0;
  const snap2 = serializeMobs() as unknown as Array<[string, ...number[]]>;
  check(snap2.every(e => e.length === 6), 'white-only snapshot stays legacy shape');
}

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
console.log(JSON.stringify({ checks, status: 'PASS' }));
