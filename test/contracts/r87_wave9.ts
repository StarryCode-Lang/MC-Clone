/* 契约测试：第9波「野生水陆生物与其产物链」—— node 直跑：
 * node test/contracts/r87_wave9.ts
 *
 * 覆盖（官方口径 minecraft.wiki /w/Turtle、/w/Turtle_Shell、/w/Potion_of_the_Turtle_Master、
 * /w/Goat、/w/Axolotl、/w/Panda、/w/Frog、/w/Sniffer、/w/Armadillo、/w/Wolf_Armor，2026-11-21）：
 *   1. 物品段 1443-1468：7 刷怪蛋 / 2 鳞甲 / 山羊角 / 美西螈桶 / 火把花种子·花 / 瓶子草荚果·成株 /
 *      狼铠 / 神龟药水六件；滞留 3 枚 1533-1535 表驱动。
 *   2. 方块 ext 1369-1370 火把花/瓶子草；图集槽 508/509；十字面植物/掉落/依附支撑。
 *   3. 配方 +4：海龟壳 5 鳞甲头盔形、狼铠 6 鳞甲两横排、火把花→橙染料、瓶子草→青染料。
 *   4. 酿造 132→141：粗制+海龟壳、红石/荧石修饰、喷溅/滞留全链；效果 缓慢 IV + 抗性提升 III。
 *   5. 变体/行为纯函数：熊猫官方概率、美西螈蓝色 1/1200、青蛙群系映射、狼铠吸收/修复、
 *      犰狳缩壳减伤、嗅探兽刨地掉落、山羊尖叫遗传。
 *   6. 实体行为（entities/mob_save 真实）：spawnMobAt 变体初始化、狼铠装备/吸收/存档往返、
 *      犰狳缩壳减伤。
 *   7. 源码级接线（契约不入 bundle）：entities 生成表/AI、interaction 交互、mob_models 模型、
 *      mob_save 持久化、creative 分类。
 *
 * 运行方式（自打包，同 r86）：Bundle A = 纯数据模块（blocks/mobrules/wonder/brew）无桩直跑；
 * Bundle B = crafting（UI 依赖桩）；Bundle E = entities/mob_save（渲染/UI 桩）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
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

const entryA = path.join(tmpDir, 'r87_wave9_a_entry.ts');
writeFileSync(entryA, `
import * as B from '../../src/blocks';
import * as M from '../../src/mobrules';
import * as W from '../../src/wonder_r87_wave9';
import * as BR from '../../src/brew_rules';
export { B, M, W, BR };
`);

const entryB = path.join(tmpDir, 'r87_wave9_b_entry.ts');
writeFileSync(entryB, `
import * as B from '../../src/blocks';
import { RECIPES, matchRecipe } from '../../src/crafting';
export { B, RECIPES, matchRecipe };
`);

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
  name: 'r87-wave9-ui-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.split(String.fromCharCode(92)).join('/').includes('/src/crafting')) return null;
    const m = /^\.\/(inventory|creative|player|input|audio|armor)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) { return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null; },
};

const { rolldown } = await import('rolldown');
const builtA = await rolldown({ input: { r87_a: entryA }, platform: 'node', transform: { typescript: { onlyRemoveTypeImports: true } } });
const genA = await builtA.generate({ format: 'esm', banner: BANNER });
await builtA.close();
const pathA = path.join(tmpDir, 'r87_wave9_a.mjs');
writeFileSync(pathA, genA.output[0].code);

const builtB = await rolldown({ input: { r87_b: entryB }, platform: 'node', plugins: [uiStubs as never], transform: { typescript: { onlyRemoveTypeImports: true } } });
const genB = await builtB.generate({ format: 'esm', banner: BANNER });
await builtB.close();
const pathB = path.join(tmpDir, 'r87_wave9_b.mjs');
writeFileSync(pathB, genB.output[0].code);

const A = await import(pathToFileURL(pathA).href);
const C = await import(pathToFileURL(pathB).href);
const B = A.B, M = A.M, W = A.W, BR = A.BR;

/* —— Bundle E：实体行为（entities/mob_models/mob_save 真实；桩集同 r86）—— */
const ENT_STUB_SOURCE: Record<string, string> = {
  render: 'export const scene = { add() {}, remove() {} };\n' +
    'export const camera = { position: { x: 0, y: 1.62, z: 0, isVector3: true } };',
  player: 'const player = { pos: { x: 0, y: 64, z: 0 }, vel: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, health: 20, headInWater: false, inWater: false };\n' +
    'export const keys = {};\nexport function isSolid() { return false; }\nexport function drainFood() {}\nexport function addExhaustion() {}\nexport function blockTopHeight() { return 0; }\nexport { player };',
  world: 'const store = new Map();\n' +
    'const keyOf = (x, y, z) => x + "," + y + "," + z;\n' +
    'export function getBlock(x, y, z) { return store.get(keyOf(x, y, z)) ?? 0; }\n' +
    'export function setBlock(x, y, z, v) { if (v === 0) store.delete(keyOf(x, y, z)); else store.set(keyOf(x, y, z), v); }\n' +
    'export const chunks = new Map();',
  fx: 'export function spawnParticles() {} export function burst() {} export function emitSmoke() {}\n' +
    'export function spawnArrow() {} export function spawnProj() {}\n' +
    'export function spawnDrop() {}',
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
const stubPlugin = {
  name: 'r87-wave9-entity-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    const m = /^(?:\.\.?\/)+(?:src\/)?([a-z_]+)$/.exec(source);
    return m && ENT_STUB_SOURCE[m[1]] !== undefined ? 'stub:' + m[1] : null;
  },
  load(id: string) { return id.startsWith('stub:') ? ENT_STUB_SOURCE[id.slice(5)] : null; },
};
const entryE = path.join(tmpDir, 'r87_wave9_e_entry.ts');
writeFileSync(entryE, `
import * as B from '../../src/blocks';
import {
  mobs, spawnMobAt, damageMob, equipWolfArmor, repairWolfArmor, removeWolfArmor, updateMobs,
} from '../../src/entities';
import { serializeMobs, restoreMobs } from '../../src/mob_save';
export { B, mobs, spawnMobAt, damageMob, equipWolfArmor, repairWolfArmor, removeWolfArmor, updateMobs,
  serializeMobs, restoreMobs };
`);
const builtE = await rolldown({ input: { r87_e: entryE }, platform: 'node', plugins: [stubPlugin as never], transform: { typescript: { onlyRemoveTypeImports: true } } });
const genE = await builtE.generate({ format: 'esm', banner: BANNER });
await builtE.close();
const pathE = path.join(tmpDir, 'r87_wave9_e.mjs');
writeFileSync(pathE, genE.output[0].code);
const E = await import(pathToFileURL(pathE).href);

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const src = (f: string) => readFileSync(path.join(root, 'src', f), 'utf8');

/* ==================== 1. 物品注册（1443-1468 + 滞留 1533-1535） ==================== */
{
  const eggs: Array<[number, string]> = [
    [B.IT_SPAWN_EGG_GOAT, 'goat'], [B.IT_SPAWN_EGG_AXOLOTL, 'axolotl'], [B.IT_SPAWN_EGG_PANDA, 'panda'],
    [B.IT_SPAWN_EGG_FROG, 'frog'], [B.IT_SPAWN_EGG_TADPOLE, 'tadpole'],
    [B.IT_SPAWN_EGG_SNIFFER, 'sniffer'], [B.IT_SPAWN_EGG_ARMADILLO, 'armadillo'],
  ];
  for (const [id, mob] of eggs) {
    check(B.ITEMS[id]?.kind === 'spawnEgg' && B.spawnEggMob(id) === mob, `第9波刷怪蛋 ${id} → ${mob}`);
  }
  check(B.ITEMS[B.IT_TURTLE_SCUTE]?.kind === 'turtleScute' && B.ITEMS[B.IT_TURTLE_SCUTE]?.maxStack === 64,
    '海龟鳞甲 1450：turtleScute / 64 堆叠');
  check(B.ITEMS[B.IT_TURTLE_SHELL]?.kind === 'helmet' && B.ITEMS[B.IT_TURTLE_SHELL]?.armor === 2
    && B.ITEMS[B.IT_TURTLE_SHELL]?.durability === 275, '海龟壳 653：helmet / 2 护甲点 / 275 耐久（官方）');
  check(B.ITEMS[B.IT_GOAT_HORN]?.kind === 'goatHorn' && B.ITEMS[B.IT_GOAT_HORN]?.maxStack === 1,
    '山羊角 1451：goatHorn / 不可堆叠');
  check(B.ITEMS[B.IT_AXOLOTL_BUCKET]?.kind === 'axolotlBucket' && B.ITEMS[B.IT_AXOLOTL_BUCKET]?.maxStack === 1,
    '美西螈桶 1452：axolotlBucket / 不可堆叠');
  check(B.ITEMS[B.IT_TORCHFLOWER_SEEDS]?.kind === 'torchflowerSeeds'
    && B.ITEMS[B.IT_TORCHFLOWER]?.kind === 'torchflower'
    && B.ITEMS[B.IT_PITCHER_POD]?.kind === 'pitcherPod'
    && B.ITEMS[B.IT_PITCHER_PLANT]?.kind === 'pitcherPlant',
    '嗅探兽产物四件：火把花种子/花、瓶子草荚果/成株');
  check(B.ITEMS[B.IT_ARMADILLO_SCUTE]?.kind === 'armadilloScute', '犰狳鳞甲 1457');
  check(B.ITEMS[B.IT_WOLF_ARMOR]?.kind === 'wolfArmor' && B.ITEMS[B.IT_WOLF_ARMOR]?.durability === 64
    && B.ITEMS[B.IT_WOLF_ARMOR]?.maxStack === 1, '狼铠 1458：耐久 64 / 不可堆叠（官方）');
  const potions = [
    [B.IT_POTION_TURTLE_MASTER, 20, 3, 2], [B.IT_POTION_TURTLE_MASTER_EXT, 40, 3, 2],
    [B.IT_POTION_TURTLE_MASTER_II, 20, 5, 3],
  ] as const;
  for (const [id, sec, slow, res] of potions) {
    const eff = B.ITEMS[id]?.effects ?? [];
    check(eff.some(e => e.id === 'slowness' && e.seconds === sec && e.amp === slow)
      && eff.some(e => e.id === 'resistance' && e.seconds === sec && e.amp === res),
      `神龟药水 ${id}：缓慢 ${slow + 1} / 抗性提升 ${res + 1} / ${sec}s`);
  }
  for (const id of [B.IT_SPLASH_TURTLE_MASTER, B.IT_SPLASH_TURTLE_MASTER_EXT, B.IT_SPLASH_TURTLE_MASTER_II]) {
    check(B.ITEMS[id]?.kind.startsWith('splash') && (B.ITEMS[id]?.effects ?? []).length === 2, `喷溅神龟药水 ${id}`);
  }
  const linger = B.LINGER_OF_SPLASH.filter(([s]) => [B.IT_SPLASH_TURTLE_MASTER, B.IT_SPLASH_TURTLE_MASTER_EXT, B.IT_SPLASH_TURTLE_MASTER_II].includes(s));
  check(linger.length === 3 && linger.every(([, l]) => B.ITEMS[l]?.kind === 'lingeringPotion'),
    '神龟药水三档喷溅均生成滞留对应（1533-1535）');
  check(B.BLOCKS[B.IT_WOLF_ARMOR] === undefined && B.BLOCKS[B.IT_TURTLE_SCUTE] === undefined,
    '第9波物品号段无方块撞号');
}

/* ==================== 2. 火把花/瓶子草方块 ==================== */
{
  const tf = B.BLOCKS[B.TORCHFLOWER], pp = B.BLOCKS[B.PITCHER_PLANT];
  check(!!tf && tf.name === '火把花' && tf.tiles.every(t => t === 508) && tf.drop === B.IT_TORCHFLOWER,
    '火把花 ext 1369：tile 508 / 掉自身物品');
  check(!!pp && pp.name === '瓶子草' && pp.tiles.every(t => t === 509) && pp.drop === B.IT_PITCHER_PLANT,
    '瓶子草 ext 1370：tile 509 / 掉自身物品');
  check(B.isPlant(B.TORCHFLOWER) && B.isPlant(B.PITCHER_PLANT) && B.isW9Plant(B.TORCHFLOWER),
    '火把花/瓶子草进植物通道（十字面渲染/非碰撞）');
  check(B.attachedPlantSupportOk((x, y, z) => y < 40 ? B.DIRT : 0, 0, 40, 0, B.TORCHFLOWER) === true
    && B.attachedPlantSupportOk(() => 0, 0, 40, 0, B.TORCHFLOWER) === false,
    '依附支撑：下方实心可存活、悬空不支持');
  check(B.ITEMS[B.IT_TORCHFLOWER]?.noMine === true && B.ITEMS[B.IT_PITCHER_PLANT]?.noMine === true,
    '火把花/瓶子草物品可放置（noMine）');
}

/* ==================== 3. 配方（+4，权威计数 417） ==================== */
{
  check(C.RECIPES.length === 488, `配方 488 条（第14波 444 + R83 +9；got ${C.RECIPES.length}）`);
  const has = (out: number) => C.RECIPES.filter((r: { out: number }) => r.out === out);
  for (const out of [B.IT_TURTLE_SHELL, B.IT_WOLF_ARMOR, B.IT_DYE_ORANGE, B.IT_DYE_CYAN]) {
    check(has(out).length >= 1, `配方存在：产物 ${out}`);
  }
  const grid = (list: number[]): Array<{ type: number; count: number } | null> => {
    const g = new Array(9).fill(null);
    list.forEach((t, i) => { if (t) g[i] = { type: t, count: 1 }; });
    return g;
  };
  const shellGrid = grid([B.IT_TURTLE_SCUTE, B.IT_TURTLE_SCUTE, B.IT_TURTLE_SCUTE, B.IT_TURTLE_SCUTE, 0, B.IT_TURTLE_SCUTE, 0, 0, 0]);
  const shellM = C.matchRecipe(shellGrid);
  check(!!shellM && shellM.out.type === B.IT_TURTLE_SHELL && shellM.out.count === 1,
    '海龟壳配方：5 鳞甲头盔形（上排 3 + 中排两侧）');
  const wolfGrid = grid([B.IT_ARMADILLO_SCUTE, B.IT_ARMADILLO_SCUTE, B.IT_ARMADILLO_SCUTE, B.IT_ARMADILLO_SCUTE, B.IT_ARMADILLO_SCUTE, B.IT_ARMADILLO_SCUTE, 0, 0, 0]);
  const wolfM = C.matchRecipe(wolfGrid);
  check(!!wolfM && wolfM.out.type === B.IT_WOLF_ARMOR && wolfM.out.count === 1,
    '狼铠配方：6 鳞甲两横排');
}

/* ==================== 4. 酿造链（132→141） ==================== */
{
  check(BR.BREW_RECIPES.length === 141, `酿造 141 条（第9波 +9；got ${BR.BREW_RECIPES.length}）`);
  check(BR.SPLASH_OF.size === 42 && B.LINGER_OF_SPLASH.length === 42,
    `SPLASH_OF 42 / LINGER_OF_SPLASH 42（got ${BR.SPLASH_OF.size}/${B.LINGER_OF_SPLASH.length}）`);
  check(BR.brewResultOf(B.IT_POTION_AWKWARD, B.IT_TURTLE_SHELL) === B.IT_POTION_TURTLE_MASTER,
    '粗制 + 海龟壳 → 神龟药水（官方）');
  check(BR.brewResultOf(B.IT_POTION_TURTLE_MASTER, B.IT_REDSTONE) === B.IT_POTION_TURTLE_MASTER_EXT,
    '神龟药水 + 红石 → 长效（0:40）');
  check(BR.brewResultOf(B.IT_POTION_TURTLE_MASTER, B.IT_GLOWSTONE_DUST) === B.IT_POTION_TURTLE_MASTER_II,
    '神龟药水 + 荧石 → 强效（缓慢 VI + 抗性 IV）');
  check(BR.brewResultOf(B.IT_POTION_TURTLE_MASTER, B.IT_GUNPOWDER) === B.IT_SPLASH_TURTLE_MASTER,
    '神龟药水 + 火药 → 喷溅型');
  const lingerPair = B.LINGER_OF_SPLASH.find(([s]) => s === B.IT_SPLASH_TURTLE_MASTER);
  check(!!lingerPair && BR.brewResultOf(B.IT_SPLASH_TURTLE_MASTER, B.IT_DRAGON_BREATH) === lingerPair[1],
    '喷溅神龟药水 + 龙息 → 滞留型');
  check(BR.potionModifierOf(B.IT_POTION_TURTLE_MASTER_EXT) === 'extended'
    && BR.potionModifierOf(B.IT_POTION_TURTLE_MASTER_II) === 'enhanced', '神龟药水修饰种类登记');
  check(BR.BOTTLE_ITEMS.has(B.IT_POTION_TURTLE_MASTER) && BR.BOTTLE_ITEMS.has(B.IT_SPLASH_TURTLE_MASTER_II),
    '神龟药水饮用/喷溅可入瓶位');
}

/* ==================== 5. 变体/行为纯函数 ==================== */
{
  check(W.pandaVariantRoll(0) === 0 && W.pandaVariantRoll(0.99) === 6, '熊猫变体端点 normal→brown');
  check(W.pandaVariantRoll(163 / 256) === 1 && W.pandaVariantRoll(163 / 256 + 16 / 256) === 2,
    '熊猫变体概率分段（好斗/慵懒）');
  check(W.axolotlVariantRoll(0) === 4, '美西螈 r=0 → 蓝色（1/1200 突变）');
  check(W.axolotlVariantRoll(0.5) === 0 && W.axolotlVariantRoll(0.99) === 3, '美西螈变体端点 白化/青色');
  check(W.axolotlBreedVariant(1, 2, 0) === 4 && W.axolotlBreedVariant(1, 2, 0.9) === 2,
    '美西螈繁殖：蓝色突变 / 亲本遗传');
  check(W.frogVariantOfBiome('snow') === 2 && W.frogVariantOfBiome('swamp') === 1
    && W.frogVariantOfBiome('plains') === 0, '青蛙群系映射 snow→cold / swamp→warm / plains→temperate');
  check(W.froglightOfVariant(0) === B.FROGLIGHT_OCHRE && W.froglightOfVariant(1) === B.FROGLIGHT_PEARLESCENT
    && W.froglightOfVariant(2) === B.FROGLIGHT_VERDANT, '蛙明灯映射 赭红/珍白/苔绿');
  check(JSON.stringify(W.wolfArmorAbsorb(64, 5)) === JSON.stringify({ dur: 59, absorbed: true, broke: false })
    && JSON.stringify(W.wolfArmorAbsorb(3, 5)) === JSON.stringify({ dur: 0, absorbed: true, broke: true }),
    '狼铠吸收：每点伤害 1 耐久、溢出仍全额吸收并碎裂');
  check(W.wolfArmorRepair(10) === 18 && W.wolfArmorRepair(60) === 64, '狼铠鳞甲修复 +8 上限 64');
  check(W.armadilloRolledDamage(5) === 2 && W.armadilloRolledDamage(1) === 0, '犰狳缩壳减伤 (dmg-1)/2');
  check(W.snifferDigLoot(0.2) === B.IT_TORCHFLOWER_SEEDS && W.snifferDigLoot(0.8) === B.IT_PITCHER_POD,
    '嗅探兽刨地 50/50 火把花种子 / 瓶子草荚果');
  check(W.frogTadpoleCount(0) === 2 && W.frogTadpoleCount(0.99) === 5, '青蛙产 2-5 只蝌蚪');
  check(W.goatColorByte(true, 2) === 5 && W.goatScreamingOf(5) && W.goatHornsOf(5) === 2,
    '山羊色编码：bit0 尖叫 / bit1-2 角数');
  check(W.goatBreedScreaming(true, true, 0.99) === true && W.goatBreedScreaming(true, false, 0.49) === true
    && W.goatBreedScreaming(false, false, 0.5) === false, '山羊尖叫遗传 100%/50%/2%');
  check(W.goatRamDamage(1) === 1 && W.goatRamDamage(2) === 2 && W.goatRamDamage(3) === 3,
    '山羊冲撞伤害 1/2/3（按难度）');
}

/* ==================== 6. mobrules 表 ==================== */
{
  for (const [type, hp] of [['goat', 10], ['axolotl', 14], ['panda', 20], ['frog', 10], ['tadpole', 6], ['sniffer', 14], ['armadillo', 12]] as const) {
    check(M.MOB_BODY[type] !== undefined && B.ITEMS[B.SPAWN_EGG_OF_MOB.get(type)!] !== undefined,
      `生物 ${type}：MOB_BODY + 刷怪蛋注册`);
  }
  check(M.W9_SPAWN_RULES.length === 5 && M.W9_SPAWN_RULES.every(r => r.cap > 0 && r.chance > 0 && r.group > 0),
    '声明式生成表 5 条（山羊/熊猫/青蛙/犰狳/海龟）均带 per-type 上限');
  check(M.isBreedFood('sea_turtle', B.IT_KELP) && M.isBreedFood('goat', B.IT_WHEAT)
    && M.isBreedFood('panda', B.IT_BAMBOO) && M.isBreedFood('frog', B.IT_SLIME_BALL)
    && M.isBreedFood('sniffer', B.IT_TORCHFLOWER_SEEDS) && M.isBreedFood('armadillo', B.IT_SPIDER_EYE),
    '繁殖食材：海带/小麦/竹子/粘液球/火把花种子/蜘蛛眼');
  check(M.mobMeleeDamage('goat', 2) === 2 && M.mobMeleeDamage('panda', 2) === 6, '近战表：山羊 2 / 熊猫 6');
  const pandaDrops = M.mobDrops('panda', () => 0.5);
  check(pandaDrops.length === 1 && pandaDrops[0]!.type === B.IT_BAMBOO && pandaDrops[0]!.count === 1, '熊猫掉 1 竹子');
  const turtleDrops = M.mobDrops('sea_turtle', () => 0.5);
  check(turtleDrops.length === 1 && turtleDrops[0]!.type === B.IT_KELP, '海龟掉海带 0-2（海草近似）');
}

/* ==================== 7. 实体行为（spawnMobAt / 狼铠 / 犰狳 / 存档） ==================== */
{
  const panda = E.spawnMobAt(10, 10, 'panda');
  check(panda.color !== undefined && panda.color >= 0 && panda.color <= 6, 'spawnMobAt 熊猫初始化变体 0..6');
  const goat = E.spawnMobAt(12, 12, 'goat');
  check(goat.color !== undefined && W.goatHornsOf(goat.color) === 2, 'spawnMobAt 山羊初始化双角');
  const axo = E.spawnMobAt(14, 14, 'axolotl');
  check(axo.color !== undefined && axo.color >= 0 && axo.color <= 4, 'spawnMobAt 美西螈初始化变体 0..4');
  const frog = E.spawnMobAt(16, 16, 'frog');
  check(frog.color !== undefined && frog.color >= 0 && frog.color <= 2, 'spawnMobAt 青蛙初始化群体变体 0..2');

  const wolf = E.spawnMobAt(20, 20, 'wolf');
  wolf.tame = true;
  const eq = E.equipWolfArmor(wolf, B.IT_WOLF_ARMOR);
  check(eq.ok && wolf.wolfArmor === B.IT_WOLF_ARMOR && wolf.wolfArmorDur === 64, '狼铠装备：成年驯服狼 / 耐久 64');
  const hp0 = wolf.health;
  E.damageMob(wolf, 5);
  check(wolf.health === hp0 && wolf.wolfArmorDur === 59, '狼铠吸收玩家近战：狼不掉血 / 耐久 -5');
  E.damageMob(wolf, 100);
  check(wolf.wolfArmor === undefined && wolf.wolfArmorDur === 0, '狼铠耐久耗尽：全额吸收并碎裂');
  wolf.wolfArmor = B.IT_WOLF_ARMOR; wolf.wolfArmorDur = 10;
  check(E.repairWolfArmor(wolf, 8) && wolf.wolfArmorDur === 18, '狼铠鳞甲修复 +8');
  const removed = E.removeWolfArmor(wolf);
  check(removed === B.IT_WOLF_ARMOR && wolf.wolfArmor === undefined, '剪刀卸下狼铠返回物品');

  const arm = E.spawnMobAt(22, 22, 'armadillo');
  const armHp = arm.health;
  E.damageMob(arm, 5);
  check(arm.health === armHp - 2 && (arm.rollT ?? 0) > 0, '犰狳受击缩壳：5 伤 → 2 点');

  const wolf2 = E.spawnMobAt(24, 24, 'wolf');
  wolf2.tame = true;
  E.equipWolfArmor(wolf2, B.IT_WOLF_ARMOR);
  wolf2.wolfArmorDur = 41;
  const rows = E.serializeMobs();
  E.restoreMobs(rows);
  const restored = E.mobs.find(m => m.type === 'wolf' && m.tame && m.wolfArmor === B.IT_WOLF_ARMOR);
  check(!!restored && restored.wolfArmor === B.IT_WOLF_ARMOR && restored.wolfArmorDur === 41,
    '狼铠随存档往返（flags2 bit23-30）');
  const restoredGoat = E.mobs.find(m => m.type === 'goat');
  check(!!restoredGoat && W.goatHornsOf(restoredGoat.color ?? 0) === 2, '山羊角数/尖叫位随存档 color 槽往返');
  // AI 冒烟：新生物各跑 20 拍 updateMobs，不抛异常且位置有限
  {
    const before = E.mobs.length;
    for (let i = 0; i < 20; i++) E.updateMobs(0.05);
    check(E.mobs.length <= before + 4 && E.mobs.every(m => Number.isFinite(m.pos.x) && Number.isFinite(m.pos.y) && Number.isFinite(m.pos.z)),
      '第9波 AI 冒烟：updateMobs 20 拍无异常/位置有限');
  }
}

/* ==================== 8. 源码级接线 ==================== */
{
  const ent = src('entities.ts');
  check(ent.includes('W9_SPAWN_RULES') && ent.includes('froglightOfVariant') && ent.includes('applyW9Variant'),
    'entities：声明式生成表 / 蛙明灯掉落 / 变体接线');
  check(ent.includes("m.type === 'goat'") && ent.includes("m.type === 'armadillo'") && ent.includes("m.type === 'sniffer'")
    && ent.includes("m.type === 'axolotl'") && ent.includes("m.type === 'frog'"),
    'entities：五类行为块（山羊/犰狳/嗅探兽/美西螈/青蛙）');
  check(ent.includes('IT_TURTLE_SCUTE') && ent.includes('equipWolfArmor') && ent.includes('wolfArmorAbsorb'),
    'entities：海龟鳞甲成长掉落 / 狼铠装备与吸收');
  const inter = src('interaction.ts');
  check(inter.includes('IT_AXOLOTL_BUCKET') && inter.includes('equipWolfArmor') && inter.includes('repairWolfArmor')
    && inter.includes('IT_TORCHFLOWER_SEEDS') && inter.includes('PITCHER_PLANT'),
    'interaction：美西螈桶 / 狼铠穿修卸 / 火把花·瓶子草种植');
  const mm = src('mob_models.ts');
  check(mm.includes('applyW9Variant') && mm.includes('applyWolfArmor') && mm.includes("type === 'goat'")
    && mm.includes("type === 'sniffer'") && mm.includes("type === 'armadillo'"),
    'mob_models：7 类模型 + 变体染色 + 狼铠外观盒');
  const ms = src('mob_save.ts');
  check(ms.includes('W9_COLOR_TYPES') && ms.includes('wolfArmorDur') && ms.includes('applyW9Variant'),
    'mob_save：变体 color 槽与狼铠耐久持久化');
  const cr = src('creative.ts');
  check(cr.includes('IT_SPAWN_EGG_GOAT') && cr.includes('IT_WOLF_ARMOR') && cr.includes('IT_POTION_TURTLE_MASTER')
    && cr.includes('TORCHFLOWER'),
    'creative：刷怪蛋/狼铠/神龟药水/火把花进创造库');
  const at = src('atlas.ts');
  check(at.includes('paintTile(508') && at.includes('paintTile(509'), 'atlas：第9波 tile 508/509 绘制');
}

console.log(JSON.stringify({ checks, status: 'PASS', recipes: C.RECIPES.length, brew: BR.BREW_RECIPES.length, items: 1443 + '-' + 1468, blocks: [1369, 1370] }));