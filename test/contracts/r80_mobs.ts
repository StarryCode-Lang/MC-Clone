/* 契约测试：R80 第 2 波「已注册生物点亮与繁殖接线」 —— node 直跑：node test/contracts/r80_mobs.ts
 *
 * 覆盖（官方口径 minecraft.wiki /w/Breeding、/w/Wolf、/w/Cat、/w/Fox、/w/Bee、/w/Hoglin、
 * /w/Strider、/w/Bat、/w/Mooshroom、/w/Glow_Squid、/w/Dolphin、/w/Polar_Bear、/w/Name_Tag、
 * /w/Spawn_Egg、/w/Tempt、/w/Dolphin%27s_Grace，2026-11）：
 *   1. 物品注册：IT_NAME_TAG 432 / 绯红·诡异菌 433-434 / 刷怪蛋 52 枚（435..486 连续段）；
 *      SPAWN_EGGS 表驱动（mob 唯一、col/col2 配色、zh/en 名）、spawnEggMob 双向映射与越界；
 *      载具/Boss 不在蛋表（boat/minecart/armorstand/dragon/wither）。
 *   2. 繁殖食材表（官方 Breeding）：狼=生肉/生鱼、猫=生鳕鱼·鲑鱼、狐=甜浆果、蜂=花、
 *      哞菇=小麦、疣猪兽=绯红菌、炽足兽=诡异菌；驯服门禁（狼/猫未驯服 refuse）+
 *      敌对繁殖豁免（疣猪兽）；繁殖经验 1-7（breedXp 端点）；Tempt 常量与纯函数。
 *   3. 行为（entities 真实模块 + 桩）：未驯服狼/猫喂食拒绝、驯服后进入求爱、敌对疣猪兽可求爱；
 *      繁殖 → 幼崽 + 双亲冷却；狐狸幼崽信任（trust）、狼幼崽毛色继承；手持繁殖食物吸引
 *      （10 格内走向玩家、贴身 2.5 格停步）；北极熊护崽激怒（幼崽 12 格 + 玩家 16 格 → hostile）；
 *      海豚的恩惠（玩家水中 6 格内 → dolphins_grace 效果）；哞菇剪菇变牛（幼崽不可剪）；
 *      命名牌命名（trim/截断/空名拒绝）与命名免 despawn；鹦鹉停肩（仅驯服、perchSide ±1、
 *      再右键离肩）与曲奇致死（health=0 + 进入 dying 流程；非鹦鹉返回 false）。
 *   4. 哞菇掉落（官方同牛：生牛肉 1-3 + 皮革 0-2，mobDrops 真实表）。
 *   5. 源码级接线（契约不入 bundle）：creative 刷怪蛋页/物品、图标像素、语言键、
 *      interaction 命名条/刷怪蛋/剪菇/挤奶、player 海豚恩惠 ×1.75、entities 生成块与
 *      护崽/诱惑/免 despawn/北极熊近战通路、mob_save 旧档迁移、commands/autotest 口径。
 *
 * 运行方式（同 batch_r58.ts 自打包模式）：render/player/world/fx/audio/lighting/interaction/
 * survival/inventory/creative/input/armor/weather 以桩模块替换；blocks/mobrules/entities/
 * mob_models/mob_save/effects/worldgen 全走真实代码。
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
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0, innerHTML: '' });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, body: fakeEl(), pointerLockElement: null };
globalThis.performance = globalThis.performance || { now: () => 0 };
`;

/* —— 注册表 bundle（blocks + mobrules 真实；config 走真实模块——banner 提供 DOM shim）—— */
const REG_STUBS: Record<string, string> = {};

/* —— 行为 bundle（entities 真实；桩集对齐 batch_r58）—— */
const STUB_SOURCE: Record<string, string> = {
  render: 'export const scene = { add() {}, remove() {} };\n' +
    'export const camera = { position: { x: 0, y: 1.62, z: 0, isVector3: true } };',
  player: 'const player = { pos: { x: 0, y: 64, z: 0 }, vel: { x: 0, y: 0, z: 0 }, health: 20, headInWater: false, inWater: false };\n' +
    '(globalThis).__r80StubPlayer = player;\n' +
    'export const keys = {};\nexport function isSolid() { return false; }\nexport function drainFood() {}\nexport function addExhaustion() {}\nexport { player };',
  world: 'const store = new Map();\n' +
    'const keyOf = (x, y, z) => x + "," + y + "," + z;\n' +
    'export function getBlock(x, y, z) { return store.get(keyOf(x, y, z)) ?? 0; }\n' +
    'export function setBlock(x, y, z, v) { if (v === 0) store.delete(keyOf(x, y, z)); else store.set(keyOf(x, y, z), v); }\n' +
    'export const chunks = new Map();',
  fx: 'export function burst() {} export function emitSmoke() {}\n' +
    'export function spawnArrow() {} export function spawnProj() {} export function spawnParticles() {}\n' +
    '(globalThis).__r80drops = [];\n' +
    'export function spawnDrop(x, y, z, t) { (globalThis).__r80drops.push({ x, y, z, t }); }',
  audio: 'export function playTone() {} export function sndMobAt() {} export function sndPatrolHorn() {}\nexport function sndSquid() {} export function sndClick() {} export function playNoise() {}',
  weather: 'export const weather = ["clear"];\nexport const wCur = { rain: 0, snow: 0 };',
  lighting: 'export function getLightRaw() { return 0; }',
  interaction: 'export function camDir() { return { x: 0, y: 0, z: -1 }; }',
  survival: 'export function damage() {}',
  inventory: 'export const slots = new Array(9).fill(null); export const selIdx = 0;\n' +
    'export function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}',
  creative: 'export function showToast() {} export function iconFor() { return null; }',
  input: 'export function _setMouseL() {} export function _setMouseR() {}\n' +
    'export function lockPointer() {} export function releaseGameInput() {}\n' +
    'export const overlayEl = { style: {} };',
  armor: 'export const ARMOR_SLOT_COUNT = 4; export const armorSlots = [null, null, null, null];\n' +
    'export function unequipArmor() {}',
};

async function bundle(name: string, entrySource: string, stubs: Record<string, string>) {
  const entryPath = path.join(tmpDir, name + '_entry.ts');
  writeFileSync(entryPath, entrySource);
  const stubPlugin = {
    name: name + '-stubs',
    resolveId(source: string, importer: string | undefined) {
      if (!importer) return null;
      // ./x（src 内部相对引用）与 ../../src/x（node_modules/.tmp 虚拟入口直引）统一映射到桩
      const m = /^(?:\.\.?\/)+(?:src\/)?([a-z_]+)$/.exec(source);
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

/* —— Bundle R：注册表（blocks + mobrules 真实）—— */
const R = await bundle('r80_reg', `
import * as B from '../../src/blocks';
import {
  BREED_FOOD, BREED_NEEDS_TAME, BREED_HOSTILE_OK, canEnterLove, isBreedFood, mobDrops,
  breedXp, isTemptingItem, temptShouldMove, TEMPT_RANGE, TEMPT_STOP_DIST,
  POLAR_CUB_PROTECT_RANGE, POLAR_AGGRO_RANGE,
} from '../../src/mobrules';
export { B, BREED_FOOD, BREED_NEEDS_TAME, BREED_HOSTILE_OK, canEnterLove, isBreedFood, mobDrops,
  breedXp, isTemptingItem, temptShouldMove, TEMPT_RANGE, TEMPT_STOP_DIST,
  POLAR_CUB_PROTECT_RANGE, POLAR_AGGRO_RANGE };
`, REG_STUBS);

/* —— Bundle E：行为（entities/mobrules/mob_models/mob_save/effects 真实）—— */
const E = await bundle('r80_ent', `
import * as B from '../../src/blocks';
import {
  mobs, spawnMobAt, updateMobs, feedMob, killMob, shearMooshroom, applyNameTag, mobBreedState,
  serializeMobs, restoreMobs, toggleParrotPerch, parrotEatsCookie,
} from '../../src/entities';
import { slots, selIdx } from '../../src/inventory';
import {
  BREED_FOOD, BREED_NEEDS_TAME, BREED_HOSTILE_OK, canEnterLove, breedXp, isTemptingItem, temptShouldMove,
  TEMPT_RANGE, TEMPT_STOP_DIST, POLAR_CUB_PROTECT_RANGE, POLAR_AGGRO_RANGE,
} from '../../src/mobrules';
import { effectRemaining } from '../../src/effects';
import { setWorldGenContext } from '../../src/worldgen';
export { B, mobs, spawnMobAt, updateMobs, feedMob, killMob, shearMooshroom, applyNameTag, mobBreedState, serializeMobs, restoreMobs, slots, selIdx,
  toggleParrotPerch, parrotEatsCookie,
  BREED_FOOD, BREED_NEEDS_TAME, BREED_HOSTILE_OK, canEnterLove, breedXp, isTemptingItem, temptShouldMove,
  TEMPT_RANGE, TEMPT_STOP_DIST, POLAR_CUB_PROTECT_RANGE, POLAR_AGGRO_RANGE, effectRemaining, setWorldGenContext };
`, STUB_SOURCE);

const { B, isBreedFood } = R;
void isBreedFood;
let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const segIds = (reg: Record<string, unknown>, lo: number, hi: number): number[] =>
  Object.keys(reg).map(Number).filter(n => Number.isInteger(n) && n >= lo && n <= hi).sort((a, b) => a - b);
const total = (drops: Array<{ type: number; count: number }>, t: number) =>
  drops.filter(d => d.type === t).reduce((a, d) => a + d.count, 0);

/* ===== 1. 物品注册：命名牌 / 绯红·诡异菌 / 刷怪蛋 ×52 ===== */
check(B.IT_NAME_TAG === 432 && B.IT_CRIMSON_FUNGUS === 433 && B.IT_WARPED_FUNGUS === 434 && B.IT_SPAWN_EGG_BASE === 435,
  'IT 号段 432-435（命名牌 / 绯红菌 / 诡异菌 / 刷怪蛋基址——IT_BOWL 431 之后首个空号）');
check(JSON.stringify(segIds(B.ITEMS, 432, 486)) === JSON.stringify(Array.from({ length: 55 }, (_, i) => 432 + i)),
  `ITEMS 432..486 恰好 55 条连续（3 物品 + 52 蛋，got ${segIds(B.ITEMS, 432, 486).length}）`);
check(B.SPAWN_EGGS.length === 52, `SPAWN_EGGS 52 枚（got ${B.SPAWN_EGGS.length}）`);
check(B.SPAWN_EGGS.every((e: { mob: string }, i: number) => B.spawnEggMob(B.IT_SPAWN_EGG_BASE + i) === e.mob),
  'spawnEggMob：id → mob 表驱动一致（435..486 全覆盖）');
check(new Set(B.SPAWN_EGGS.map((e: { mob: string }) => e.mob)).size === 52, '刷怪蛋 mob 键无重复');
check(B.SPAWN_EGGS.every((e: { zh: string; en: string; col: number; col2: number }, i: number) => {
  const it = B.ITEMS[B.IT_SPAWN_EGG_BASE + i];
  return it && it.kind === 'spawnEgg' && it.name === `${e.zh}刷怪蛋` && it.en === `${e.en} Spawn Egg`
    && Number.isFinite(it.col) && Number.isFinite(it.col2);
}), '刷怪蛋 ITEMS 条目（kind spawnEgg / zh·en 名 / col·col2 配色齐全）');
const eggMobs: string[] = B.SPAWN_EGGS.map((e: { mob: string }) => e.mob);
for (const must of ['polar_bear', 'glow_squid', 'dolphin', 'mooshroom', 'bat', 'wolf', 'cat', 'fox', 'bee', 'hoglin', 'strider', 'zombified_piglin']) {
  check(eggMobs.includes(must), `刷怪蛋覆盖 ${must}（R80 统一键收录）`);
}
for (const no of ['polarbear', 'boat', 'minecart', 'dragon', 'wither', 'armorstand']) {
  check(!eggMobs.includes(no), `刷怪蛋不含 ${no}（旧键/载具/Boss 无官方蛋）`);
}
check(B.spawnEggMob(B.IT_NAME_TAG) === undefined && B.spawnEggMob(B.IT_COD) === undefined && B.spawnEggMob(9999) === undefined,
  'spawnEggMob 非蛋物品/越界返回 undefined');
check(B.ITEMS[B.IT_NAME_TAG].kind === 'nameTag' && B.ITEMS[B.IT_NAME_TAG].name === '命名牌'
  && B.ITEMS[B.IT_CRIMSON_FUNGUS].kind === 'fungusCrimson' && B.ITEMS[B.IT_WARPED_FUNGUS].kind === 'fungusWarped'
  && B.ITEMS[B.IT_CRIMSON_FUNGUS].food === undefined,
  '命名牌/绯红·诡异菌注册（kind 与名称；菌类不可食）');
check(B.SPAWN_EGG_OF_MOB.get('zombie') === B.IT_SPAWN_EGG_BASE && B.SPAWN_EGG_OF_MOB.size === 70,
  'SPAWN_EGG_OF_MOB 反查表（70 条 = R80 52 + R86 3 + 第9波 7 + 第10波 6 + R83 2、基址对齐）');

/* ===== 2. 繁殖食材表 + 门禁（官方 Breeding） ===== */
check(R.isBreedFood('wolf', B.IT_BEEF_RAW) && R.isBreedFood('wolf', B.IT_COD) && R.isBreedFood('wolf', B.IT_SALMON)
  && R.isBreedFood('wolf', B.IT_PORK_RAW) && R.isBreedFood('wolf', B.IT_MUTTON_RAW) && R.isBreedFood('wolf', B.IT_CHICKEN_RAW)
  && R.isBreedFood('wolf', B.IT_RABBIT_RAW) && !R.isBreedFood('wolf', B.IT_WHEAT),
  '狼繁殖食材 = 生肉/生鱼 7 种（官方 any raw meat；小麦不是）');
check(R.isBreedFood('cat', B.IT_COD) && R.isBreedFood('cat', B.IT_SALMON) && !R.isBreedFood('cat', B.IT_BEEF_RAW),
  '猫繁殖食材 = 生鳕鱼/生鲑鱼（官方 raw cod or raw salmon）');
check(R.isBreedFood('fox', B.IT_SWEET_BERRIES), '狐繁殖食材 = 甜浆果（官方）');
check(R.isBreedFood('bee', B.DANDELION) && R.isBreedFood('bee', B.POPPY) && R.isBreedFood('bee', B.ALLIUM)
  && R.isBreedFood('bee', B.CORNFLOWER) && R.isBreedFood('bee', B.AZURE_BLUET) && R.isBreedFood('bee', B.OXEYE_DAISY)
  && !R.isBreedFood('bee', B.IT_WHEAT),
  '蜂繁殖食材 = 6 种染料花（官方 any flower 的项目口径）');
check(R.isBreedFood('mooshroom', B.IT_WHEAT) && !R.isBreedFood('mooshroom', B.IT_CRIMSON_FUNGUS),
  '哞菇繁殖食材 = 小麦（官方同牛）');
check(R.isBreedFood('hoglin', B.IT_CRIMSON_FUNGUS) && R.isBreedFood('strider', B.IT_WARPED_FUNGUS),
  '疣猪兽=绯红菌 / 炽足兽=诡异菌（官方）');
check(R.BREED_NEEDS_TAME.has('wolf') && R.BREED_NEEDS_TAME.has('cat') && !R.BREED_NEEDS_TAME.has('hoglin'),
  '驯服门禁集 = {wolf, cat}（官方野生个体不可繁殖）');
check(R.BREED_HOSTILE_OK.has('hoglin') && !R.BREED_HOSTILE_OK.has('zombie'),
  '敌对繁殖豁免 = {hoglin}（官方敌对可繁殖的例外）');
check(!R.canEnterLove('wolf', 0, true, false) && R.canEnterLove('wolf', 0, false, true)
  && !R.canEnterLove('cat', 0, false, false) && R.canEnterLove('cat', 0, false, true),
  'canEnterLove：狼/猫未驯服拒绝、驯服后放行');
check(R.canEnterLove('hoglin', 0, true, false) && !R.canEnterLove('zombie', 0, true),
  'canEnterLove：疣猪兽敌对可求爱；僵尸仍拒绝');
check(!R.canEnterLove('cow', 300, false, true) && R.canEnterLove('cow', 0, false, true),
  'canEnterLove：冷却期拒绝（既有口径零回归）');
check(R.breedXp(() => 0) === 1 && R.breedXp(() => 0.999) === 7,
  '繁殖经验官方 1-7（breedXp 端点）');
check(R.TEMPT_RANGE === 10 && R.TEMPT_STOP_DIST === 2.5 && R.temptShouldMove(3) === true && R.temptShouldMove(2) === false
  && R.isTemptingItem('cow', B.IT_WHEAT) === true && R.isTemptingItem('cow', B.IT_BONE) === false,
  'Tempt：半径 10 / 贴身 2.5 停步 / 手持繁殖食物判定（官方 TemptGoal 项目口径）');
check(R.POLAR_CUB_PROTECT_RANGE === 12 && R.POLAR_AGGRO_RANGE === 16,
  '北极熊护崽常量（幼崽 12 格 + 玩家 16 格 → 激怒）');

/* ===== 3. 哞菇掉落（官方同牛） ===== */
{
  const beef = B.IT_BEEF_RAW, leather = B.IT_LEATHER;
  check(total(R.mobDrops('mooshroom', () => 0.999), beef) === 3 && total(R.mobDrops('mooshroom', () => 0.999), leather) === 2,
    '哞菇掉落上界：生牛肉 3 + 皮革 2（官方 Mooshroom 同 Cow 表）');
  check(total(R.mobDrops('mooshroom', () => 0), beef) === 1 && total(R.mobDrops('mooshroom', () => 0), leather) === 0,
    '哞菇掉落下界：生牛肉 1 + 皮革 0');
}

/* ===== 4. 行为：繁殖门禁 / 信任 / 诱惑 / 护崽 / 海豚恩惠 / 剪菇 / 命名牌 ===== */
const {
  mobs, spawnMobAt, updateMobs, feedMob, killMob, shearMooshroom, applyNameTag, serializeMobs, restoreMobs,
  breedXp, isTemptingItem, temptShouldMove, effectRemaining, setWorldGenContext,
  toggleParrotPerch, parrotEatsCookie,
} = E;
setWorldGenContext(1337, false);
const P = (globalThis as Record<string, unknown>).__r80StubPlayer as { pos: { x: number; y: number; z: number }; headInWater: boolean };
const inMobs = (m: unknown): boolean => mobs.includes(m as never);

/* —— 4a. 狼/猫驯服门禁 + 敌对疣猪兽求爱 —— */
{
  mobs.length = 0;
  const wolf = spawnMobAt(4, 4, 'wolf'); // 野生狼以敌对态生成
  check(wolf.hostile === true && feedMob(wolf, B.IT_BEEF_RAW) === 'refuse', '野生狼（敌对）喂生肉拒绝');
  wolf.tame = true; wolf.hostile = false;
  check(feedMob(wolf, B.IT_BEEF_RAW) === 'love', '驯服狼喂生肉进入求爱（官方）');
  const cat = spawnMobAt(6, 4, 'cat');
  check(cat.hostile === false && feedMob(cat, B.IT_COD) === 'refuse', '未驯服猫喂鳕鱼拒绝（驯服门禁）');
  cat.tame = true;
  check(feedMob(cat, B.IT_COD) === 'love', '驯服猫喂鳕鱼进入求爱（官方）');
  const hog = spawnMobAt(8, 4, 'hoglin');
  check(hog.hostile === true && feedMob(hog, B.IT_CRIMSON_FUNGUS) === 'love', '敌对疣猪兽喂绯红菌进入求爱（敌对繁殖豁免）');
  const str = spawnMobAt(10, 4, 'strider');
  check(feedMob(str, B.IT_WARPED_FUNGUS) === 'love', '炽足兽喂诡异菌进入求爱');
  const bee = spawnMobAt(12, 4, 'bee');
  check(feedMob(bee, B.DANDELION) === 'love' && feedMob(bee, B.IT_WHEAT) === 'refuse', '蜜蜂喂花进入求爱、喂小麦拒绝');
  const fox = spawnMobAt(14, 4, 'fox');
  check(feedMob(fox, B.IT_SWEET_BERRIES) === 'love' && feedMob(fox, B.IT_WHEAT) === 'refuse', '狐狸喂甜浆果进入求爱、喂小麦拒绝');
  const msh = spawnMobAt(16, 4, 'mooshroom');
  check(msh.hostile === false && feedMob(msh, B.IT_WHEAT) === 'love', '哞菇喂小麦进入求爱（官方同牛）');
}

/* —— 4b. 繁殖：幼崽 + 双亲冷却 + 经验球（官方 1-7） —— */
{
  mobs.length = 0;
  const a = spawnMobAt(4, 4, 'mooshroom');
  const b = spawnMobAt(5, 4, 'mooshroom');
  check(feedMob(a, B.IT_WHEAT) === 'love' && feedMob(b, B.IT_WHEAT) === 'love', '两只哞菇进入求爱');
  for (let i = 0; i < 3 && !mobs.some(m => m.baby === true); i++) updateMobs(0.5); // breedTick 0.5s 节拍 → 求爱汇合后配对
  const baby = mobs.find(m => m.baby === true && m.type === 'mooshroom');
  check(!!baby && a.breedCd === 300 && b.breedCd === 300,
    '哞菇配对 → 幼崽 + 双亲 5 分钟冷却');
  check(breedXp() >= 1 && breedXp() <= 7, '繁殖经验滚动在 1-7 区间（繁殖时 spawnOrbs 落球，见源码级断言）');
}

/* —— 4c. 狐狸信任（官方 trusted fox）—— */
{
  mobs.length = 0;
  const a = spawnMobAt(4, 4, 'fox');
  const b = spawnMobAt(5, 4, 'fox');
  feedMob(a, B.IT_SWEET_BERRIES); feedMob(b, B.IT_SWEET_BERRIES);
  for (let i = 0; i < 3 && !mobs.some(m => m.baby === true); i++) updateMobs(0.5); // 0.5s 繁殖节拍
  const baby = mobs.find(m => m.baby === true && m.type === 'fox');
  check(!!baby && baby.trust === true, '玩家喂食繁殖的狐狸幼崽获得信任（trust，运行时状态）');
}

/* —— 4d. 狼幼崽毛色继承（官方 variant inheritance 近似）—— */
{
  mobs.length = 0;
  const a = spawnMobAt(4, 4, 'wolf');
  const b = spawnMobAt(5, 4, 'wolf');
  a.tame = true; a.hostile = false; a.color = 1;
  b.tame = true; b.hostile = false; b.color = 2;
  feedMob(a, B.IT_BEEF_RAW); feedMob(b, B.IT_BEEF_RAW);
  for (let i = 0; i < 3 && !mobs.some(m => m.baby === true); i++) updateMobs(0.5); // 0.5s 繁殖节拍
  const baby = mobs.find(m => m.baby === true && m.type === 'wolf');
  check(!!baby && (baby.color === 1 || baby.color === 2), `狼幼崽毛色取一亲本（got ${baby?.color}）`);
}

/* —— 4e. 手持食物吸引（官方 TemptGoal：10 格内走向玩家、贴身停步）—— */
{
  mobs.length = 0;
  P.pos.x = 0; P.pos.y = 64; P.pos.z = 0;
  const cow = spawnMobAt(4, 4, 'cow'); // 距玩家约 6.4 格 < 10
  cow.timer = 5; cow.moving = false;
  E.slots[0] = { type: B.IT_WHEAT, count: 1 }; // 手持小麦（桩 slots 直赋）
  updateMobs(0.15);
  check(cow.aiState === 'chase' && cow.moving === true, '手持小麦：牛在 10 格内走向玩家（TemptGoal）');
  cow.pos.set(P.pos.x + 1.5, cow.pos.y, P.pos.z + 1.5); // 贴身 2.12 格 < 2.5
  cow.timer = 5;
  updateMobs(0.15);
  check(cow.moving === false && cow.aiState === 'chase', '贴身 2.5 格内停步、面向玩家');
  E.slots[0] = null; // 收起食物
  const bx2 = cow.pos.x, bz2 = cow.pos.z;
  cow.timer = 5;
  updateMobs(0.15);
  check(cow.moving === false && Math.abs(cow.pos.x - bx2) < 0.01 && Math.abs(cow.pos.z - bz2) < 0.01,
    '收起食物：不再被吸引（timer 冻结下零位移）');
}

/* —— 4f. 北极熊护崽激怒（官方 cubs present → hostile）—— */
{
  mobs.length = 0;
  P.pos.x = 6; P.pos.y = 64; P.pos.z = 6;
  const adult = spawnMobAt(4, 4, 'polar_bear');
  const cub = spawnMobAt(5, 5, 'polar_bear', undefined, true);
  check(adult.hostile === false && cub.baby === true && cub.health === 15, '北极熊成年 30 基础下幼崽 15 HP、成年被动');
  updateMobs(0.5);
  check(adult.hostile === true, '幼崽 12 格内 + 玩家 16 格内 → 成年熊激怒（hostile）');
  P.pos.x = 24; P.pos.z = 24; // 出 16 格激怒半径，但留在 32 格内：避开官方 32–128 格随机 despawn 抖动
  updateMobs(0.5);
  check(adult.hostile === false && inMobs(adult), '玩家远离 16 格 → 复原被动（个体仍在场）');
  mobs.length = 0;
  P.pos.x = 6; P.pos.y = 64; P.pos.z = 6;
  const lone = spawnMobAt(4, 4, 'polar_bear');
  updateMobs(0.5);
  check(lone.hostile === false, '无幼崽的成年熊不激怒（纯中立）');
}

/* —— 4g. 海豚的恩惠（官方 Dolphin's Grace：水中玩家 6 格内授效果）—— */
{
  mobs.length = 0;
  P.pos.x = 0; P.pos.y = 64; P.pos.z = 0;
  P.headInWater = true;
  const d = spawnMobAt(2, 2, 'dolphin');
  d.pos.set(0.5, 63.5, 0.5); d.group.position.copy(d.pos); // 贴身 1 格内（heightAt 不确定，显式落位）
  updateMobs(0.1);
  check(effectRemaining('dolphins_grace') > 0, '海豚 6 格内 + 玩家头在水中 → dolphins_grace 效果授予');
  P.headInWater = false;
  check(d.health === 10, '海豚 10 HP（R39 批 5 官方口径，此前缺项落默认 8）');
  mobs.length = 0;
}

/* —— 4h. 哞菇剪菇变牛（官方 shears → cow；幼崽不可剪）—— */
{
  mobs.length = 0;
  const msh = spawnMobAt(6, 6, 'mooshroom');
  const px = msh.pos.x, pz = msh.pos.z;
  check(shearMooshroom(msh) === true && !inMobs(msh), '哞菇剪菇：原个体移除');
  const cow = mobs.find(m => m.type === 'cow');
  check(!!cow && Math.abs(cow.pos.x - px) < 0.01 && Math.abs(cow.pos.z - pz) < 0.01, '原位生成成年牛（官方 Mooshroom → Cow）');
  const mb = spawnMobAt(8, 6, 'mooshroom', undefined, true);
  check(shearMooshroom(mb) === false && inMobs(mb), '幼年哞菇不可剪（官方 baby 不可剪）');
}

/* —— 4i. 命名牌：命名收敛 + 命名免 despawn —— */
{
  mobs.length = 0;
  const named = spawnMobAt(0, 0, 'cow');
  check(applyNameTag(named, '  小白  ') === '小白' && named.name === '小白', '命名牌命名（trim 收敛）');
  check(applyNameTag(named, '') === null, '空名拒绝（不消耗语义由 interaction 侧处理）');
  const long = applyNameTag(named, 'x'.repeat(40));
  check(!!long && long.length === 32, `长名截断到 32（got ${long?.length}）`);
  // 命名免 despawn：玩家拉远 → 未命名个体消失、命名个体保留（官方 Named mobs do not despawn）
  const plain = spawnMobAt(1, 1, 'cow');
  P.pos.x = 600; P.pos.y = 64; P.pos.z = 600;
  updateMobs(0.5);
  check(inMobs(named) && !inMobs(plain), '命名生物免 despawn、未命名生物 >128 格消失');
  mobs.length = 0;
  P.pos.x = 0; P.pos.y = 64; P.pos.z = 0;
}

/* —— 4i-b. 命名牌名字持久化（R90：flags bit13 + color + 行尾 name；17/20 行）—— */
{
  mobs.length = 0;
  const named = spawnMobAt(0, 0, 'sheep');
  named.color = 14;
  applyNameTag(named, '存档名');
  const snap = serializeMobs() as unknown as Array<Array<string | number>>;
  const row = snap.find(e => e[0] === 'sheep');
  check(!!row && row.length === 17 && row[15] === 14 && row[16] === '存档名' && ((row[8] as number) & (1 << 13)) !== 0,
    `命名行长度 17 + color/name + flags bit13（got len=${row?.length} color=${row?.[15]} name=${row?.[16]}）`);
  mobs.length = 0;
  const n = restoreMobs(snap);
  check(n === 1 && mobs[0]?.name === '存档名' && mobs[0]?.color === 14,
    '命名牌名字 + 羊色经 serializeMobs/restoreMobs 往返恢复');
  mobs.length = 0;
}

/* —— 4j. 新生物注册口径（蝙蝠 6 HP / 发光鱿鱼 10 HP 非敌对 / 哞菇 10 HP）—— */
{
  mobs.length = 0;
  const bat = spawnMobAt(4, 4, 'bat');
  const gs = spawnMobAt(5, 4, 'glow_squid');
  check(bat.health === 6 && bat.hostile === false, '蝙蝠 6 HP 被动（官方）');
  check(gs.health === 10 && gs.hostile === false, '发光鱿鱼 10 HP 被动（官方）');
  killMob(bat); killMob(gs);
  mobs.length = 0;
}

/* —— 4k. 鹦鹉停肩 / 曲奇致死（官方 /w/Parrot）—— */
{
  mobs.length = 0;
  // 桩 player 没有 yaw（真实 player 才有）；肩位计算读 yaw，这里补 0 避免 NaN 干扰后续断言
  (P as unknown as { yaw: number }).yaw = 0;
  const wild = spawnMobAt(4, 4, 'parrot');
  check(toggleParrotPerch(wild) === false && wild.perched !== true, '未驯服鹦鹉不能停肩（toggle 返回 false）');
  wild.tame = true;
  const mounted = toggleParrotPerch(wild);
  check(mounted === true && wild.perched === true && (wild.perchSide === 1 || wild.perchSide === -1),
    `驯服鹦鹉停肩且 perchSide ∈ {+1,-1}（got perched=${wild.perched} side=${wild.perchSide}）`);
  check(toggleParrotPerch(wild) === true && wild.perched === false, '再右键 → 离肩（perched 回到 false）');
  const snack = spawnMobAt(5, 4, 'parrot');
  snack.tame = true;
  check(parrotEatsCookie(snack) === true && snack.health === 0 && snack.dying !== undefined,
    '曲奇 → 鹦鹉 health=0 并进入死亡流程（dying 已置）');
  check(parrotEatsCookie(spawnMobAt(6, 4, 'cow')) === false, '曲奇对非鹦鹉无效（返回 false）');
  mobs.length = 0;
}

/* ===== 5. 源码级接线断言（契约不入 bundle） ===== */
const src = (p: string): string => readFileSync(path.join(root, 'src', p), 'utf8');
const creativeSrc = src('creative.ts');
check(creativeSrc.includes('IT_NAME_TAG, IT_CRIMSON_FUNGUS, IT_WARPED_FUNGUS, ...SPAWN_EGGS.map')
  && creativeSrc.includes("id: 'eggs', label: 'catEggs'"), '创造库：R80 物品入总表 + 刷怪蛋独立分类页');
check(creativeSrc.includes("it.kind === 'spawnEgg'") && creativeSrc.includes('it.col2'), 'itemTone 刷怪蛋分支（蛋体 col / 斑点 col2）');
const iconSrc = src('creative_icon_data.ts');
check(iconSrc.includes('ITEM_MAPS.spawnEgg') && iconSrc.includes('ITEM_MAPS.nameTag')
  && iconSrc.includes('ITEM_MAPS.fungusCrimson') && iconSrc.includes('fungusWarped: { X'), '像素图标：蛋形/吊牌/菌类（双色斑）');
const configSrc = src('config.ts');
check(configSrc.includes("catEggs: '刷怪蛋'") && configSrc.includes("catEggs: 'Spawn Eggs'") && configSrc.includes('nameTagAsk'), '语言键：分类页 + 命名条文案（zh/en）');
const interSrc = src('interaction.ts');
check(interSrc.includes('openNameInput(mobT)') && interSrc.includes('applyNameTag') && interSrc.includes("it?.kind === 'nameTag'"),
  'interaction：命名牌右键 → 命名输入条（Enter 消耗 / Esc 取消）');
check(interSrc.includes("it?.kind === 'spawnEgg'") && interSrc.includes('spawnEggMob(eggId)') && interSrc.includes("spawnMobAt(Math.floor(mobT.pos.x), Math.floor(mobT.pos.z), eggMob, undefined, true)"),
  'interaction：刷怪蛋右键——同类生物产幼崽 / 方块顶面生成成年');
check(interSrc.includes('shearMooshroom(mobT)') && interSrc.includes("mobT?.type === 'mooshroom'") && interSrc.includes("mobT?.type === 'goat'"),
  'interaction：哞菇剪菇分支 + 哞菇/山羊可挤奶（官方）');
check(interSrc.includes('updateMobNameplate(mobT'), 'interaction：准星指向命名生物显示名字标签');
const playerSrc = src('player.ts');
check(playerSrc.includes("effectRemaining('dolphins_grace') > 0 ? 1.75 : 1"), 'player：海豚的恩惠游泳 ×1.75（官方 Dolphin%27s Grace）');
const entSrc = src('entities.ts');
check(entSrc.includes('spawnOrbs(mx, baby.pos.y + 0.3, mz, breedXp())'), 'entities：繁殖经验球（官方 1-7）');
check(entSrc.includes('baby.trust = true') && entSrc.includes('applyWolfVariant(baby)'), 'entities：狐狸幼崽信任 + 狼色继承');
check(entSrc.includes('isTemptingItem(m.type, slots[selIdx]!.type)') && entSrc.includes('temptShouldMove(tpd)'), 'entities：Tempt 消费端（纯函数判定）');
check(entSrc.includes("m.type === 'polar_bear' && !m.baby") && entSrc.includes('POLAR_CUB_PROTECT_RANGE'), 'entities：北极熊护崽激怒块');
check(entSrc.includes("|| m.type === 'polar_bear'") && entSrc.includes("m.type === 'polar_bear' ? 'wolf'"), 'entities：北极熊走近战通路 + 兽类音');
check(entSrc.includes("&& !m.name && m.type !== 'villager'"), 'entities：命名生物免 despawn（despawn 豁免链）');
check(entSrc.includes("'dolphins_grace'") && entSrc.includes("m.type === 'dolphin' ? 2.4"), 'entities：海豚恩惠授予 + 海豚游速 ×2.2');
check(entSrc.includes("m.type === 'squid' || m.type === 'glow_squid'"), 'entities：发光鱿鱼并入窒息/喷墨通路');
check(entSrc.includes("spawnMobAt(x, z, 'bat')") && entSrc.includes("spawnMobAt(x, z, 'mooshroom')") && entSrc.includes("spawnMobAt(x, z, 'glow_squid')") && entSrc.includes("spawnMobAt(x, z, 'dolphin')"),
  'entities：蝙蝠/哞菇/发光鱿鱼/海豚声明式生成块（带 spawnCount 上限）');
check(entSrc.includes("'polar_bear', undefined, true)") && !entSrc.includes("spawnMobAt(x, z, 'polarbear')"), 'entities：北极熊生成统一 polar_bear 键 + 护崽幼崽');
const saveSrc = src('mob_save.ts');
check(saveSrc.includes("e.type === 'polarbear' ? 'polar_bear'"), 'mob_save：旧档 polarbear → polar_bear 迁移');
const cmdSrc = src('commands.ts');
check(cmdSrc.includes("'polar_bear'") && cmdSrc.includes("'bat', 'mooshroom', 'glow_squid', 'dolphin'"), 'commands：/summon 口径统一 + 新生物可召唤');
const autoSrc = src('autotest.ts');
check(autoSrc.includes("spawnMobAt(bx + 18, bz, 'polar_bear')") && autoSrc.includes('pb.health === 30'), 'autotest：北极熊统一键断言（30 HP）');
const mobRulesSrc = src('mobrules.ts');
check(mobRulesSrc.includes("case 'mooshroom'"), 'mobrules：哞菇掉落表（官方同牛）');

console.log(JSON.stringify({ checks, eggs: B.SPAWN_EGGS.length, status: 'PASS' }));
