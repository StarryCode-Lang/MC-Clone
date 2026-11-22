/* 契约测试：R86 第8波「驯服、骑乘与装备扩展」—— node 直跑：node test/contracts/r86_wave8.ts
 *
 * 覆盖（官方口径 minecraft.wiki /w/Horse、/w/Horse_Armor、/w/Llama、/w/Camel、/w/Parrot、
 * /w/Ocelot、/w/Copper_Pickaxe、/w/Chainmail_Helmet、/w/Leather_Armor、/w/Dye，2026-11）：
 *   1. 物品段 1422-1442：3 枚扩展刷怪蛋 / 5 马铠 / 4 锁链盔甲 / 5 铜制工具 / 4 铜制护甲；
 *      名称/kind/护甲点/耐久/工具伤害与攻速与官方一致；刷怪蛋双向映射。
 *   2. 配方：铜制工具 ×5 + 铜制护甲 ×4 + 皮革马铠 ×1（RECIPES 395→417（第9波 +4 + 红石基础件 +8））；
 *      锁链盔甲官方不可合成（配方表零命中）；皮革马铠 Bedrock U 形 7 皮革。
 *   3. 皮革盔甲染色（crafting_special_armordye）：1 件皮革盔甲 + 1–8 染料动态产物；
 *      未染色按染料平均、已染色把原 tint 纳入平均；保留耐久/附魔/自定义名/累积惩罚；
 *      9 染料/混入非染料拒绝；tint 参与同堆判定 + 存档槽往返。
 *   4. 护甲：锁链全套 12 点 / 铜全套 10 点 / 皮革 7 点；附魔能力 铜工具 13、铜护甲 8、锁链 12。
 *   5. 马：属性区间、繁殖反射遗传、驯化阈值/每次 +5、跳跃速度、马铠护甲点与减伤。
 *   6. 羊驼/骆驼/鹦鹉/豹猫：强度分布端点、储物格数、繁殖强度、疾冲常量、驯化概率端点；
 *      繁殖食材/驯服门禁/马×驴跨种配对（→ 骡）与骡不可繁殖。
 *   7. 掉落：骡/羊驼/骆驼 0-2 皮革、鹦鹉 0-2 羽毛、豹猫 0-2 线、溺尸 2% 锁链头盔。
 *   8. 声明式生成表：羊驼/骆驼/鹦鹉/豹猫的 cap/chance/群组/群系/地面/昼行字段。
 *   9. 源码级接线（契约不入 bundle）：entities 属性/驯化/骑乘/生成表/掉落、mob_save 15/18 行、
 *      mob_models 新模型与马铠/地毯外观、interaction 驯化/装鞍/马铠/地毯/骑乘、creative 栏目。
 *
 * 运行方式（自打包，同 r83）：Bundle A = 纯数据模块（blocks/mobrules/armor/armor_dye/
 * savedata/enchants）无桩直跑；Bundle B = crafting（UI 依赖桩）。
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

const entryA = path.join(tmpDir, 'r86_wave8_a_entry.ts');
writeFileSync(entryA, `
import * as B from '../../src/blocks';
import * as M from '../../src/mobrules';
import * as D from '../../src/armor_dye';
import * as A from '../../src/armor';
import { serializeSlot, deserializeSlot } from '../../src/savedata';
import { enchantabilityOf, repairMaterialOf } from '../../src/enchants';
export { B, M, D, A, serializeSlot, deserializeSlot, enchantabilityOf, repairMaterialOf };
`);

const entryB = path.join(tmpDir, 'r86_wave8_b_entry.ts');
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
  name: 'r86-wave8-ui-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/crafting')) return null;
    const m = /^\.\/(inventory|creative|player|input|audio|armor)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) { return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null; },
};

const { rolldown } = await import('rolldown');
const builtA = await rolldown({ input: { r86_a: entryA }, platform: 'node', transform: { typescript: { onlyRemoveTypeImports: true } } });
const genA = await builtA.generate({ format: 'esm', banner: BANNER });
await builtA.close();
const pathA = path.join(tmpDir, 'r86_wave8_a.mjs');
writeFileSync(pathA, genA.output[0].code);

const builtB = await rolldown({ input: { r86_b: entryB }, platform: 'node', plugins: [uiStubs as never], transform: { typescript: { onlyRemoveTypeImports: true } } });
const genB = await builtB.generate({ format: 'esm', banner: BANNER });
await builtB.close();
const pathB = path.join(tmpDir, 'r86_wave8_b.mjs');
writeFileSync(pathB, genB.output[0].code);

const A = await import(pathToFileURL(pathA).href);
const C = await import(pathToFileURL(pathB).href);
const B = A.B, M = A.M, D = A.D;

/* —— Bundle E：实体行为（entities/mob_models/mob_save 真实；桩集同 r80）—— */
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
  name: 'r86-wave8-entity-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    const m = /^(?:\.\.?\/)+(?:src\/)?([a-z_]+)$/.exec(source);
    return m && ENT_STUB_SOURCE[m[1]] !== undefined ? 'stub:' + m[1] : null;
  },
  load(id: string) { return id.startsWith('stub:') ? ENT_STUB_SOURCE[id.slice(5)] : null; },
};
const entryE = path.join(tmpDir, 'r86_wave8_e_entry.ts');
writeFileSync(entryE, `
import * as B from '../../src/blocks';
import {
  mobs, spawnMobAt, applyRideTame, equipHorseArmor, equipLlamaCarpet, damageMob,
  mountMob, dismountMob, getRiding, killMob, updateMobs,
} from '../../src/entities';
import { serializeMobs, restoreMobs } from '../../src/mob_save';
export { B, mobs, spawnMobAt, applyRideTame, equipHorseArmor, equipLlamaCarpet, damageMob,
  mountMob, dismountMob, getRiding, killMob, updateMobs, serializeMobs, restoreMobs };
`);
const builtE = await rolldown({ input: { r86_e: entryE }, platform: 'node', plugins: [stubPlugin as never], transform: { typescript: { onlyRemoveTypeImports: true } } });
const genE = await builtE.generate({ format: 'esm', banner: BANNER });
await builtE.close();
const pathE = path.join(tmpDir, 'r86_wave8_e.mjs');
writeFileSync(pathE, genE.output[0].code);
const E = await import(pathToFileURL(pathE).href);

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const src = (f: string) => readFileSync(path.join(root, 'src', f), 'utf8');

/* ==================== 1. 物品注册 ==================== */
{
  const expected = [
    [B.IT_SPAWN_EGG_CAMEL, 'camel'], [B.IT_SPAWN_EGG_PARROT, 'parrot'], [B.IT_SPAWN_EGG_OCELOT, 'ocelot'],
  ] as const;
  for (const [id, mob] of expected) {
    check(!!B.ITEMS[id] && B.spawnEggMob(id) === mob, `扩展刷怪蛋 ${id} → ${mob}`);
  }
  const sheepEgg = B.SPAWN_EGG_OF_MOB.get('sheep')!;
  check(B.SPAWN_EGGS.length === 52 && B.SPAWN_EGG_EXTRA.length === 18 && B.spawnEggMob(sheepEgg) === 'sheep', '刷怪蛋表：既有 52 枚 + SPAWN_EGG_EXTRA 18 枚（含 R83 猪灵/蛮兵）= 70 枚');

  const armorPts = [
    [B.IT_HORSE_ARMOR_LEATHER, 3], [B.IT_HORSE_ARMOR_COPPER, 4], [B.IT_HORSE_ARMOR_IRON, 5],
    [B.IT_HORSE_ARMOR_GOLD, 7], [B.IT_HORSE_ARMOR_DIAMOND, 11],
  ] as const;
  for (const [id, points] of armorPts) {
    check(B.ITEMS[id]?.kind === 'horseArmor' && M.horseArmorPointsOf(id) === points,
      `马铠 ${id}：kind=horseArmor / 护甲点 ${points}（官方 /w/Horse_Armor）`);
    check(B.ITEMS[id]?.durability === undefined && B.ITEMS[id]?.maxStack === 1, `马铠 ${id}：无耐久 / 不可堆叠`);
  }
  const chain = [
    [B.IT_CHAINMAIL_HELMET, 2, 165], [B.IT_CHAINMAIL_CHESTPLATE, 5, 240],
    [B.IT_CHAINMAIL_LEGGINGS, 4, 225], [B.IT_CHAINMAIL_BOOTS, 1, 195],
  ] as const;
  for (const [id, pts, dur] of chain) {
    check(B.ITEMS[id]?.armor === pts && B.ITEMS[id]?.durability === dur, `锁链盔甲 ${id}：${pts} 点 / ${dur} 耐久`);
  }
  const copperTools = [
    [B.IT_SWORD_C, 'sword', 5], [B.IT_PICK_C, 'pick', 3], [B.IT_AXE_C, 'axe', 9],
    [B.IT_SHOVEL_C, 'shovel', 3.5], [B.IT_HOE_C, 'hoe', 1],
  ] as const;
  for (const [id, kind, dmg] of copperTools) {
    check(B.ITEMS[id]?.kind === kind && B.ITEMS[id]?.dmg === dmg && B.ITEMS[id]?.durability === 190,
      `铜工具 ${id}：${kind} / ${dmg} 伤 / 190 耐久（官方 Copper Age）`);
  }
  check(B.ITEMS[B.IT_PICK_C]?.speed === 5 && B.ITEMS[B.IT_PICK_C]?.tier === 2,
    '铜镐：挖掘效率 5、采集等级与石镐同档（tier 2，官方 Mining level 1）');
  const copperArmor = [
    [B.IT_COPPER_HELMET, 2, 121], [B.IT_COPPER_CHESTPLATE, 4, 176],
    [B.IT_COPPER_LEGGINGS, 3, 165], [B.IT_COPPER_BOOTS, 1, 143],
  ] as const;
  for (const [id, pts, dur] of copperArmor) {
    check(B.ITEMS[id]?.armor === pts && B.ITEMS[id]?.durability === dur, `铜护甲 ${id}：${pts} 点 / ${dur} 耐久`);
  }
  check(B.ITEMS[B.IT_LEATHER_HELMET]?.col === 0xa06540 && D.DEFAULT_LEATHER_COLOR === 0xa06540,
    '皮革盔甲默认色 #A06540（官方原文）');
  check(A.enchantabilityOf(B.IT_SWORD_C) === 13 && A.enchantabilityOf(B.IT_COPPER_HELMET) === 8
    && A.enchantabilityOf(B.IT_CHAINMAIL_CHESTPLATE) === 12, '附魔能力：铜工具 13 / 铜护甲 8 / 锁链 12');
  check(A.repairMaterialOf(B.IT_SWORD_C) === B.IT_COPPER_INGOT && A.repairMaterialOf(B.IT_COPPER_BOOTS) === B.IT_COPPER_INGOT
    && A.repairMaterialOf(B.IT_CHAINMAIL_HELMET) === B.IT_IRON_INGOT, '材料修复：铜装备→铜锭 / 锁链→铁锭（官方 Repair 表）');
}

/* ==================== 2. 配方 ==================== */
{
  check(C.RECIPES.length === 488, `配方 488 条（第14波 444 + R83 +9，got ${C.RECIPES.length}）`);
  const has = (out: number) => C.RECIPES.filter((r: { out: number }) => r.out === out);
  for (const id of [B.IT_SWORD_C, B.IT_PICK_C, B.IT_AXE_C, B.IT_SHOVEL_C, B.IT_HOE_C,
    B.IT_COPPER_HELMET, B.IT_COPPER_CHESTPLATE, B.IT_COPPER_LEGGINGS, B.IT_COPPER_BOOTS,
    B.IT_HORSE_ARMOR_LEATHER]) {
    check(has(id).length === 1, `配方存在：物品 ${id} 且仅 1 条`);
  }
  for (const id of [B.IT_CHAINMAIL_HELMET, B.IT_CHAINMAIL_CHESTPLATE, B.IT_CHAINMAIL_LEGGINGS, B.IT_CHAINMAIL_BOOTS]) {
    check(has(id).length === 0, `锁链盔甲 ${id} 官方不可合成（配方表零命中）`);
  }
  const grid = (list: number[]): Array<{ type: number; count: number } | null> => {
    const g = new Array(9).fill(null);
    list.forEach((t, i) => { if (t) g[i] = { type: t, count: 1 }; });
    return g;
  };
  // 铜剑：竖排 2 锭 + 木棍（shaped 平移允许 → 放在中列）
  const swordGrid = grid([0, B.IT_COPPER_INGOT, 0, 0, B.IT_COPPER_INGOT, 0, 0, B.IT_STICK, 0]);
  const swordM = C.matchRecipe(swordGrid);
  check(!!swordM && swordM.out.type === B.IT_SWORD_C && swordM.out.count === 1, '铜剑配方：2 铜锭 + 木棍（竖排）');
  // 皮革马铠：Bedrock 7 皮革 U 形
  const horseGrid = grid([B.IT_LEATHER, 0, B.IT_LEATHER, B.IT_LEATHER, B.IT_LEATHER, B.IT_LEATHER, B.IT_LEATHER, 0, B.IT_LEATHER]);
  const horseM = C.matchRecipe(horseGrid);
  check(!!horseM && horseM.out.type === B.IT_HORSE_ARMOR_LEATHER, '皮革马铠：7 皮革 U 形（Bedrock 口径）');
}

/* ==================== 3. 皮革盔甲染色 ==================== */
{
  check(D.blendLeatherColor(null, []) === D.DEFAULT_LEATHER_COLOR, '无染料 → 默认皮革色');
  check(D.blendLeatherColor(null, [0xb02e26]) === 0xb02e26, '未染色 + 红染料 → 纯红（不与默认色混合）');
  check(D.blendLeatherColor(0x000000, [0xb02e26]) === 0x581713, '已有黑色 + 红 → 逐通道平均 0x581713');
  check(D.dyeColorOf(B.IT_DYE_RED) === 0xb02e26 && D.dyeColorOf(B.IT_BONE_MEAL) === 0xf9fffe,
    '染料色表：红 #B02E26 / 骨粉白 #F9FFFE');
  check(D.itemDisplayColor(B.IT_LEATHER_CHESTPLATE, 0x123456) === 0x123456
    && D.itemDisplayColor(B.IT_LEATHER_CHESTPLATE) === 0xa06540, '显示色：tint 优先，否则注册表默认色');
  check(D.isLeatherArmor(B.IT_LEATHER_BOOTS) && !D.isLeatherArmor(B.IT_COPPER_BOOTS),
    'isLeatherArmor 只认四件皮革盔甲');

  const mk = (type: number, count: number) => ({ type, count });
  const helmet = { type: B.IT_LEATHER_HELMET, count: 1, dur: 40, ench: [1, 2], name: 'Red Cap', pw: 3 };
  const g = new Array(9).fill(null);
  g[0] = helmet; g[1] = mk(B.IT_DYE_RED, 1);
  const m = C.matchRecipe(g);
  check(!!m && m.out.type === B.IT_LEATHER_HELMET && m.out.tint === 0xb02e26, '染色配方：皮革头盔 + 红染料 → tint 红');
  check(!!m && m.out.dur === 40 && JSON.stringify(m.out.ench) === '[1,2]' && m.out.name === 'Red Cap' && m.out.pw === 3,
    '染色产物继承耐久/附魔/自定义名/累积惩罚');
  const g2 = new Array(9).fill(null);
  g2[0] = { type: B.IT_LEATHER_CHESTPLATE, count: 1, tint: 0x000000 }; g2[1] = mk(B.IT_DYE_RED, 1);
  check(C.matchRecipe(g2)?.out.tint === 0x581713, '重复染色：原 tint 纳入平均（黑 + 红 = 0x581713）');
  const g3 = new Array(9).fill(null);
  g3[0] = mk(B.IT_LEATHER_HELMET, 1);
  for (let i = 0; i < 9; i++) g3[i + 1] = mk(B.IT_DYE_RED, 1);
  check(C.matchRecipe(g3) === null, '超过 8 种染料 → 不构成染色配方');
  const g4 = new Array(9).fill(null);
  g4[0] = mk(B.IT_LEATHER_HELMET, 1); g4[1] = mk(B.IT_STONE, 1);
  check(C.matchRecipe(g4) === null, '混入非染料 → 不构成染色配方');

  const slot = A.serializeSlot({ type: B.IT_LEATHER_HELMET, count: 1, dur: 40, tint: 0xb02e26 });
  const back = A.deserializeSlot(slot);
  check(back?.tint === 0xb02e26 && back?.dur === 40, '存档槽：tint 24 位 RGB 往返');
  const extras = (slot as unknown[])[4] as unknown[];
  check(Array.isArray(extras) && extras.length === 3 && extras[2] === 0xb02e26, '染色走 extras 第三值（旧 [name,pw] 形状不变）');
  }

/* ==================== 4. 护甲点数与减伤 ==================== */
{
  const save = A.A.armorSlots.map((s: unknown) => s);
  A.A.setArmorSlots([]);
  A.A.setArmorSlots([
    { type: B.IT_CHAINMAIL_HELMET, count: 1 }, { type: B.IT_CHAINMAIL_CHESTPLATE, count: 1 },
    { type: B.IT_CHAINMAIL_LEGGINGS, count: 1 }, { type: B.IT_CHAINMAIL_BOOTS, count: 1 },
  ]);
  check(A.A.armorPoints() === 12, '锁链全套 12 点（2+5+4+1）');
  A.A.setArmorSlots([
    { type: B.IT_COPPER_HELMET, count: 1 }, { type: B.IT_COPPER_CHESTPLATE, count: 1 },
    { type: B.IT_COPPER_LEGGINGS, count: 1 }, { type: B.IT_COPPER_BOOTS, count: 1 },
  ]);
  check(A.A.armorPoints() === 10, '铜全套 10 点（2+4+3+1）');
  A.A.setArmorSlots([
    { type: B.IT_LEATHER_HELMET, count: 1 }, { type: B.IT_LEATHER_CHESTPLATE, count: 1 },
    { type: B.IT_LEATHER_LEGGINGS, count: 1 }, { type: B.IT_LEATHER_BOOTS, count: 1 },
  ]);
  check(A.A.armorPoints() === 7, '皮革全套 7 点（官方）');
  A.A.setArmorSlots(save as never);
}

/* ==================== 5. 马属性 / 驯化 / 马铠 ==================== */
{
  const lo = M.rollHorseStats(() => 0);
  const hi = M.rollHorseStats(() => 0.999999);
  check(lo.hp === 15 && lo.speed === 4.86 && lo.jump === 1.153, '马属性下限 15 / 4.86 / 1.153（官方）');
  check(hi.hp === 30 && hi.speed === 14.57 && hi.jump === 5.92, '马属性上限 30 / 14.57 / 5.9197（四舍五入 5.92）');
  const mid = M.breedHorseStat(20, 20, 15, 30, () => 0.5);
  check(mid === 20, '繁殖遗传：两亲本相同 + 中位随机 → 属性不变');
  const reflectHi = M.breedHorseStat(30, 30, 15, 30, () => 0.999999);
  check(reflectHi >= 15 && reflectHi <= 30, '繁殖遗传：上越界反射回区间');
  const reflectLo = M.breedHorseStat(15, 15, 15, 30, () => 0);
  check(reflectLo >= 15 && reflectLo <= 30, '繁殖遗传：下越界反射回区间');
  const t0 = M.horseTameAttempt(0, 99);
  check(t0.result === 'failed' && t0.temper === 5, '驯化：首次骑乘 temper 0→5，未超过阈值 99 → 失败');
  const t1 = M.horseTameAttempt(95, 99);
  check(t1.result === 'tamed' && t1.temper === 100, '驯化：temper 95→100 超过阈值 99 → 成功');
  const t2 = M.horseTameAttempt(99, 99);
  check(t2.temper === 100, '驯化：temper 上限 100');
  check(M.horseTameThreshold(() => 0) === 0 && M.horseTameThreshold(() => 0.999999) === 99, '驯化阈值 0..99');
  check(Math.abs(M.horseJumpVelocity(1.153) - Math.sqrt(2 * 24 * 1.153)) < 1e-9, '跳跃速度 = sqrt(2gh)（g=24）');
  check(M.damageAfterHorseArmor(B.IT_HORSE_ARMOR_DIAMOND, 20) < M.damageAfterHorseArmor(B.IT_HORSE_ARMOR_LEATHER, 20),
    '马铠减伤：钻石 < 皮革承受伤害（护甲点越高越少）');
  check(M.HORSE_ARMOR_POINTS.leather === 3 && M.HORSE_ARMOR_POINTS.diamond === 11, '马铠护甲点表 3/4/5/7/11');
}

/* ==================== 6. 羊驼 / 骆驼 / 鹦鹉 / 豹猫 ==================== */
{
  check(M.llamaStrengthRoll(0) === 1 && M.llamaStrengthRoll(0.327) === 1
    && M.llamaStrengthRoll(0.328) === 2 && M.llamaStrengthRoll(0.983) === 3
    && M.llamaStrengthRoll(0.984) === 4 && M.llamaStrengthRoll(0.992) === 5,
    '羊驼强度分布：32.8%/32.8%/32.8%/0.8%/0.8%（1–5）');
  check(M.llamaChestSlots(1) === 3 && M.llamaChestSlots(5) === 15 && M.llamaChestSlots(9) === 15,
    '羊驼储物格 = strength×3（收敛 3..15）');
  check(M.llamaBreedStrength(5, 5, () => 0.999999) === 5 && M.llamaBreedStrength(1, 1, () => 0) === 1,
    '羊驼繁殖强度：父母 5/5 与 1/1 的端点收敛');
  check(M.CAMEL_DASH.cooldown === 2.75 && M.CAMEL_DASH.distance === 12 && M.CAMEL_DASH.up === 1,
    '骆驼疾冲：2.75s / 12 格 / +1 格（官方）');
  check(M.PARROT_TAME_CHANCE === 0.1 && M.parrotTameRoll(() => 0.05) && !M.parrotTameRoll(() => 0.1),
    '鹦鹉驯化 1/10（端点：0.05 成功 / 0.1 失败）');
  check(M.OCELOT_TRUST_CHANCE === 1 / 3 && M.ocelotTrustRoll(() => 0.3) && !M.ocelotTrustRoll(() => 1 / 3),
    '豹猫信任 1/3（端点）');
  check(M.isParrotTameItem(B.IT_SEEDS) && M.isParrotTameItem(B.IT_MELON_SEEDS) && !M.isParrotTameItem(B.IT_WHEAT),
    '鹦鹉驯化食材：任意种子');
  check(M.isOcelotTrustItem(B.IT_COD) && M.isOcelotTrustItem(B.IT_SALMON) && !M.isOcelotTrustItem(B.IT_BEEF_RAW),
    '豹猫信任食材：生鳕鱼/生鲑鱼');
  check(M.isRideTameType('horse') && M.isRideTameType('llama') && !M.isRideTameType('camel'),
    '骑乘驯化类型：马/驴/骡/羊驼；骆驼天然已驯服');
  check(M.rideSpeedOf('horse', 14.57) > M.rideSpeedOf('horse', 4.86)
    && M.rideSpeedOf('camel', 0) === 2.6 && M.rideSpeedOf('pig', 0) === 1.8,
    '骑乘速度：马属性差异保留 / 骆驼 2.6 / 猪 1.8');
  check(M.canPair({ type: 'horse', loveT: 1 }, { type: 'donkey', loveT: 1 }, 2)
    && !M.canPair({ type: 'horse', loveT: 1 }, { type: 'llama', loveT: 1 }, 2),
    '跨种配对：马×驴唯一合法（→ 骡）');
  check(M.BREED_FOOD.horse.includes(B.IT_GAPPLE) && M.BREED_FOOD.llama.includes(B.HAY_BLOCK)
    && M.BREED_FOOD.camel.includes(B.CACTUS) && !M.BREED_FOOD.mule,
    '繁殖食材：马/驴金苹果、羊驼干草块、骆驼仙人掌；骡不可繁殖');
  check(M.BREED_NEEDS_TAME.has('horse') && M.BREED_NEEDS_TAME.has('llama') && M.BREED_NEEDS_TAME.has('ocelot'),
    '驯服门禁：马/驴/羊驼/豹猫需先驯服/信任');
}

/* ==================== 7. 掉落 ==================== */
{
  const total = (drops: Array<{ type: number; count: number }>, t: number) =>
    drops.filter((d: { type: number }) => d.type === t).reduce((n: number, d: { count: number }) => n + d.count, 0);
  for (const mob of ['mule', 'llama', 'camel']) {
    check(total(M.mobDrops(mob, () => 0.999), B.IT_LEATHER) === 2, `${mob} 掉皮革 0-2（官方）`);
  }
  check(total(M.mobDrops('parrot', () => 0.999), B.IT_FEATHER) === 2, '鹦鹉掉羽毛 0-2');
  check(total(M.mobDrops('ocelot', () => 0.999), B.IT_STRING) === 2, '豹猫掉线 0-2');
  check(total(M.mobDrops('drowned', () => 0), B.IT_CHAINMAIL_HELMET) === 1, '溺尸锁链头盔来源（2% 端点命中）');
}

/* ==================== 8. 声明式生成表 ==================== */
{
  check(M.R86_SPAWN_RULES.length === 4, 'R86 生成表 4 条规则');
  const byType = new Map(M.R86_SPAWN_RULES.map((r: { type: string }) => [r.type, r]));
  check(byType.get('llama')?.cap === 3 && byType.get('camel')?.cap === 2
    && byType.get('parrot')?.cap === 4 && byType.get('ocelot')?.cap === 3, '逐类型上限 3/2/4/3');
  check(byType.get('llama')?.biome === 'plains' && byType.get('ocelot')?.biome === 'jungle'
    && byType.get('camel')?.ground === 'sand' && byType.get('parrot')?.dayOnly === true,
    '群系/地面/昼行字段（羊驼平原草、骆驼沙地、鹦鹉豹猫丛林）');
}

/* ==================== 9. 实体行为（entities/mob_save 真实模块） ==================== */
{
  const horse = E.spawnMobAt(4, 4, 'horse');
  check(horse.horseStats && horse.health >= 15 && horse.health <= 30, 'spawn：马带属性且生命取属性值');
  horse.tameThreshold = 0; horse.temper = 0;
  check(E.applyRideTame(horse) === 'tamed' && horse.tame === true, 'applyRideTame：temper 0→5 超过阈值 0 → 驯服');
  const hpBefore = horse.health;
  const dealt = E.damageMob(horse, 20);
  check(dealt === 20 && horse.health === hpBefore - dealt, 'damageMob：无马铠全额承伤');
  check(E.equipHorseArmor(horse, B.IT_HORSE_ARMOR_DIAMOND).ok === true, 'equipHorseArmor：成年马可装备');
  const hp2 = horse.health;
  const dealt2 = E.damageMob(horse, 20);
  check(dealt2 < dealt && horse.health === hp2 - dealt2, '马铠：钻石减少伤害低于无甲');
  check(E.equipHorseArmor(horse, B.IT_LEATHER_CHESTPLATE).ok === false, 'equipHorseArmor：非马铠物品拒绝');
  const donkey = E.spawnMobAt(6, 4, 'donkey');
  check(E.equipHorseArmor(donkey, B.IT_HORSE_ARMOR_IRON).ok === false, 'equipHorseArmor：驴不可穿马铠');

  const llama = E.spawnMobAt(8, 4, 'llama');
  check((llama.strength ?? 0) >= 1 && (llama.strength ?? 0) <= 5 && llama.chestSlots === (llama.strength ?? 0) * 3,
    'spawn：羊驼强度 1..5 + 储物格 = 强度×3');
  llama.tameThreshold = 0;
  check(E.applyRideTame(llama) === 'tamed', 'applyRideTame：羊驼可骑乘驯化');
  check(E.mountMob(llama) === false, 'mountMob：羊驼未铺地毯不可骑');
  check(E.equipLlamaCarpet(llama, B.WOOL_RED) === 0 && llama.carpet === B.WOOL_RED, 'equipLlamaCarpet：铺红地毯');
  check(E.mountMob(llama) === true && E.getRiding() === llama, 'mountMob：羊驼铺地毯后可骑');
  E.dismountMob();

  const camel = E.spawnMobAt(10, 4, 'camel');
  check(camel.tame === true && camel.saddled !== true, 'spawn：骆驼天然已驯服、未装鞍');
  check(E.mountMob(camel) === false, 'mountMob：骆驼无鞍不可骑');
  camel.saddled = true;
  check(E.mountMob(camel) === true, 'mountMob：骆驼装鞍后可骑');
  E.dismountMob();

  // 存档：15 行往返（属性/驯服/鞍/马铠/地毯）
  const llama2 = E.spawnMobAt(12, 4, 'llama');
  llama2.tame = true; llama2.strength = 5; llama2.chestSlots = 15;
  llama2.carpet = B.WOOL_BLUE;
  horse.saddled = true;
  const rows = E.serializeMobs() as unknown as unknown[][];
  const horseRow = rows.find(r => Array.isArray(r) && r[0] === 'horse');
  const llamaRow = rows.find(r => Array.isArray(r) && r[0] === 'llama');
  check(!!horseRow && horseRow.length === 15 && horseRow[12] === B.IT_HORSE_ARMOR_DIAMOND,
    'serializeMobs：马 → 长度 15 行，含马铠物品');
  check(!!llamaRow && llamaRow.length === 15 && (((llamaRow[13] as number) | 0) & (1 << 8)) !== 0,
    'serializeMobs：羊驼 → 长度 15 行，flags2 带地毯位');
  const horseHp = horse.horseStats!.hp;
  E.restoreMobs(rows);
  const horse2 = (E.mobs as Array<Record<string, any>>).find(m => m.type === 'horse');
  const llama3 = (E.mobs as Array<Record<string, any>>).find(m => m.type === 'llama');
  check(!!horse2 && horse2.tame === true && horse2.saddled === true && horse2.horseArmor === B.IT_HORSE_ARMOR_DIAMOND
    && Math.abs(horse2.horseStats.hp - horseHp) < 1e-6, 'restoreMobs：马属性/驯服/鞍/马铠往返');
  check(!!llama3 && llama3.strength === 5 && llama3.chestSlots === 15 && llama3.carpet === B.WOOL_BLUE,
    'restoreMobs：羊驼强度/储物格/地毯往返');
  E.updateMobs(0.016);
  for (const m of [...E.mobs]) E.killMob(m);
  E.updateMobs(2);
}

/* ==================== 10. 源码级接线 ==================== */
{
  const ent = src('entities.ts');
  const inter = src('interaction.ts');
  const models = src('mob_models.ts');
  const save = src('mob_save.ts');
  const creative = src('creative.ts');
  check(ent.includes('R86_SPAWN_RULES') && ent.includes('applyRideTame') && ent.includes('equipHorseArmor')
    && ent.includes('horseJumpVelocity') && ent.includes('CAMEL_DASH'), 'entities：生成表/驯化/马铠/骑乘属性接线');
  check(ent.includes("babyType = crossEquine ? 'mule' : a.type") && ent.includes('breedHorseStats(sa, sb)')
    && ent.includes('llamaBreedStrength'), 'entities：马×驴 → 骡 + 属性/强度遗传');
  check(ent.includes("m.carpet") && ent.includes('m.horseArmor') && ent.includes("if (m.saddled) spawnDrop"),
    'entities：装备掉落（马铠/鞍/地毯）');
  check(inter.includes('applyRideTame(mobT)') && inter.includes('equipHorseArmor(mobT') && inter.includes('equipLlamaCarpet')
    && inter.includes("it?.kind === 'horseArmor'") && inter.includes('isWoolBlock(feedStack.type)'),
    'interaction：骑乘驯化 / 马铠 / 羊驼地毯');
  check(inter.includes('isParrotTameItem') && inter.includes('isOcelotTrustItem'), 'interaction：鹦鹉/豹猫驯化分支');
  check(models.includes("type === 'camel'") && models.includes("type === 'parrot'") && models.includes("type === 'ocelot'")
    && models.includes("type === 'mule'") && models.includes('applyHorseArmor') && models.includes('applyLlamaCarpet'),
    'mob_models：骡/骆驼/鹦鹉/豹猫模型 + 马铠/地毯外观');
  check(save.includes('e.length === 15 || e.length === 17 || e.length === 18 || e.length === 20') && save.includes('flags2')
    && save.includes('horseStats') && save.includes('applyHorseArmor') && save.includes('applyLlamaCarpet'),
    'mob_save：15/18 扩展行解析（属性/驯化/鞍/地毯/马铠）');
  check(src('savedata.ts').includes('body.length <= 14') && src('savedata.ts').includes('15, 17, 18, 20') && src('savedata.ts').includes('16, 18, 19, 21'),
    'savedata：15/18 扩展行 + R92 羊驼储物 16/19/21 白名单 + 颜色槽仅 10–14 行');
  for (const id of ['IT_SWORD_C', 'IT_PICK_C', 'IT_AXE_C', 'IT_SHOVEL_C', 'IT_HOE_C',
    'IT_COPPER_HELMET', 'IT_COPPER_CHESTPLATE', 'IT_COPPER_LEGGINGS', 'IT_COPPER_BOOTS',
    'IT_CHAINMAIL_HELMET', 'IT_CHAINMAIL_CHESTPLATE', 'IT_CHAINMAIL_LEGGINGS', 'IT_CHAINMAIL_BOOTS',
    'IT_HORSE_ARMOR_LEATHER', 'IT_HORSE_ARMOR_COPPER', 'IT_HORSE_ARMOR_IRON', 'IT_HORSE_ARMOR_GOLD',
    'IT_HORSE_ARMOR_DIAMOND', 'IT_SPAWN_EGG_CAMEL', 'IT_SPAWN_EGG_PARROT', 'IT_SPAWN_EGG_OCELOT']) {
    check(creative.includes(id), `creative：${id} 已入创造栏`);
  }
  check(src('player.ts').includes('rideSeatOffset'), 'player：坐骑鞍座高度消费 rideSeatOffset');
  check(src('inventory.ts').includes('s.tint') && src('crafting.ts').includes('s.tint'),
    'UI：快捷栏/合成格按 tint 绘制染色皮革');
}

console.log(JSON.stringify({ checks, status: 'PASS', wave: 'R86 第8波 驯服、骑乘与装备扩展' }));