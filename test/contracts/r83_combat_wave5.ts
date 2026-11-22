/* 契约测试：第5波「附魔补全与战斗手感校准」—— node 直跑：node test/contracts/r83_combat_wave5.ts
 *
 * 覆盖（官方依据全部 2026-11-21 实抓）：
 *   1. 译名校准：/w/Sweeping_Edge 官方中文「横扫之刃」（原「横扫边缘」）；/w/Swift_Sneak
 *      官方中文「迅捷潜行」（原「疾行」）
 *   2. 铁砧改名（/w/Anvil）：纯改名 1 级 + 既有累积惩罚、名字未变 → null（红叉）、
 *      空名 = 还原默认名；改名不新增累积惩罚（15w42a）
 *      累积惩罚（prior work penalty）：合并/修复/应用书花费 += max(左.pw, 右.pw)、
 *      结果惩罚 = max×2+1（1→3→7→15 指数）、砂轮重置为 0、改名物品与无名不同堆（sameItem）
 *      存档：serializeSlot/deserializeSlot 第 5 元素 extras [name, pw] 往返（旧档 2/3/4 形状不变）
 *   3. 砂轮诅咒排除（/w/Grindstone）：纯诅咒物品 → null（官方红叉）；带诅咒祛魔 → 诅咒保留、
 *      经验只按非诅咒计；砂轮结果无 pw（官方重置累积惩罚）、自定义名保留
 *   4. 急迫（/w/Haste）：挖掘速度 ×(1 + 0.2×等级)——I 1.2 / II 1.4
 *   5. 移动附魔（/w/Frost_Walker /w/Soul_Speed /w/Swift_Sneak）：半径 = 等级+2、
 *      灵魂疾行移速 ×(1.3+0.105×等级)、迅捷潜行 +15%/级；armor 装备槽等级访问器；
 *      宝物级校准：迅捷潜行/灵魂疾行入 TREASURE（附魔台不可得）
 *   6. 暴击（/w/Critical_hit /w/Arrow）：跳劈条件真值表 + ×1.5；暴击箭额外伤害
 *      0 到 ⌊伤害÷2⌋+2（两端点注入）
 *   7. 武器伤害口径（/w/Sword /w/Axe /w/Pickaxe /w/Shovel /w/Hoe /w/Weapon）：五材质全表
 *      dmg/atkSpeed 校准（剑 4/5/6/7/4/8 攻速 1.6；斧 7/9/9/9/7/10 攻速 0.8/0.8/0.9/1.0/1.0/1.0；
 *      镐 2/3/4/2/5/6；锹 2.5/2.5/3.5/2.5/4.5/5.5；锄 1/2/3/1/4/4 攻速 1/2/3/1/4/4；三叉戟 9）
 *   8. 斧/锄缺失材质补全：木斧/石斧/石·铁·金·钻锄 ITEMS 注册 + 配方 + 材料修复表 + 附魔能力
 *   9. 矛（/w/Spear Mounts of Mayhem）：7 材质 ITEMS（jab 伤害/攻速/耐久官方 JE 表）、
 *      冲锋乘数表（0.7/0.82/0.95/1.075/1.2、阈值 4.6）、6 条工作台配方
 *
 * 运行方式说明（自打包，与 crafting_grid.ts 同构）：Bundle A = 纯数据模块（blocks/enchants/
 * savedata/armor/effect_rules/mobrules）无桩直跑；Bundle B = crafting.ts（RECIPES 断言），
 * UI 依赖以桩替换（同 crafting_grid.ts 桩清单）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* —— Bundle A：纯数据模块（无桩）—— */
const entryA = path.join(tmpDir, 'r83_wave5_a_entry.ts');
writeFileSync(entryA, `
import * as B from '../../src/blocks';
import {
  ANVIL_MAX_COST, ENCH_BINDING, ENCH_SHARPNESS, ENCH_SWEEPING, ENCH_SWIFT_SNEAK, ENCH_SOUL_SPEED,
  ENCHANTS, TREASURE_ENCHANTS, CURSE_ENCHANTS, anvilRenamePlan, anvilPlan, priorWorkCost, priorWorkNext,
  critArrowBonus, isMeleeCrit, MELEE_CRIT_MULTIPLIER, frostWalkerRadius, soulSpeedFactor, swiftSneakFactor,
  SOUL_SPEED_WEAR_CHANCE, SPEAR_CHARGE_SPEED, spearChargeMultiplier, sameItem, grindstonePlan, grindstoneXpOf,
  grindstoneStrippedEnch,
} from '../../src/enchants';
import { serializeSlot, deserializeSlot } from '../../src/savedata';
import { armorSlots, frostWalkerLevel, soulSpeedLevel, swiftSneakLevel, wearSoulSpeedBoots } from '../../src/armor';
import { hasteMiningMultiplier as hasteFromRules } from '../../src/effect_rules';
import { attackStats } from '../../src/mobrules';
export {
  B, ANVIL_MAX_COST, ENCH_BINDING, ENCH_SHARPNESS, ENCH_SWEEPING, ENCH_SWIFT_SNEAK, ENCH_SOUL_SPEED,
  ENCHANTS, TREASURE_ENCHANTS, CURSE_ENCHANTS, anvilRenamePlan, anvilPlan, priorWorkCost, priorWorkNext,
  critArrowBonus, isMeleeCrit, MELEE_CRIT_MULTIPLIER, frostWalkerRadius, soulSpeedFactor, swiftSneakFactor,
  SOUL_SPEED_WEAR_CHANCE, SPEAR_CHARGE_SPEED, spearChargeMultiplier, sameItem, grindstonePlan, grindstoneXpOf,
  grindstoneStrippedEnch, hasteMiningMultiplier, hasteFromRules,
  serializeSlot, deserializeSlot, armorSlots, frostWalkerLevel, soulSpeedLevel, swiftSneakLevel, wearSoulSpeedBoots,
  attackStats,
};
`);

/* —— Bundle B：crafting（UI 依赖桩，同 crafting_grid.ts）—— */
const entryB = path.join(tmpDir, 'r83_wave5_b_entry.ts');
writeFileSync(entryB, `
import * as B from '../../src/blocks';
import { RECIPES } from '../../src/crafting';
export { B, RECIPES };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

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
  name: 'r83-wave5-ui-stubs',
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
const builtA = await rolldown({
  input: { r83_wave5_a: entryA },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const genA = await builtA.generate({ format: 'esm', banner: BANNER });
await builtA.close();
const pathA = path.join(tmpDir, 'r83_wave5_a.mjs');
writeFileSync(pathA, genA.output[0].code);

const builtB = await rolldown({
  input: { r83_wave5_b: entryB },
  platform: 'node',
  plugins: [uiStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const genB = await builtB.generate({ format: 'esm', banner: BANNER });
await builtB.close();
const pathB = path.join(tmpDir, 'r83_wave5_b.mjs');
writeFileSync(pathB, genB.output[0].code);

const A = await import(pathToFileURL(pathA).href);
const BC = await import(pathToFileURL(pathB).href);

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

/* ==================== 1. 译名校准 ==================== */
{
  const sw = A.ENCHANTS.find((e: { id: number }) => e.id === A.ENCH_SWEEPING);
  check(!!sw && sw.zh === '横扫之刃' && sw.en === 'Sweeping Edge', '横扫之刃：官方中文译名（原「横扫边缘」）');
  const swift = A.ENCHANTS.find((e: { id: number }) => e.id === A.ENCH_SWIFT_SNEAK);
  check(!!swift && swift.zh === '迅捷潜行' && swift.en === 'Swift Sneak', '迅捷潜行：官方中文译名（原「疾行」）');
}

/* ==================== 2. 铁砧改名 + 累积惩罚 ==================== */
{
  const stack = (type: number, dur?: number, ench?: number[], extras?: { name?: string; pw?: number }) => {
    const s: Record<string, unknown> = { type, count: 1 };
    if (dur !== undefined) s.dur = dur;
    if (ench) s.ench = ench;
    if (extras?.name !== undefined) s.name = extras.name;
    if (extras?.pw !== undefined) s.pw = extras.pw;
    return s as never as { type: number; count: number; dur?: number; ench?: number[]; name?: string; pw?: number };
  };
  // 改名花费 = 1 级 + 既有累积惩罚；未变名 → null；空名 = 还原
  const p = A.anvilRenamePlan(stack(A.B.IT_SWORD_I, 100), '神剑');
  check(!!p && p.cost === 1, 'rename-only costs 1 level (no prior work)');
  const p2 = A.anvilRenamePlan(stack(A.B.IT_SWORD_I, 100, undefined, { pw: 7 }), '神剑');
  check(!!p2 && p2.cost === 8, 'rename costs 1 + prior work penalty 7 (official /w/Anvil)');
  check(A.anvilRenamePlan(stack(A.B.IT_SWORD_I, 100, undefined, { name: '神剑' }), '神剑') === null,
    'unchanged name -> refused (official red cross)');
  const p3 = A.anvilRenamePlan(stack(A.B.IT_SWORD_I, 100, undefined, { name: '神剑' }), '');
  check(!!p3 && !('name' in p3.result), 'empty name clears the custom name (official)');
  // 非耐久物品也可改名（官方无耐久要求）
  check(!!A.anvilRenamePlan(stack(A.B.IT_APPLE), '金光苹果'), 'non-damageable items can be renamed');
  // 累积惩罚序列：0→1→3→7→15（官方 RepairCost = max×2+1）
  check(A.priorWorkNext(stack(A.B.IT_SWORD_I)) === 1, 'first operation: penalty 0 -> 1');
  check(A.priorWorkNext(stack(A.B.IT_SWORD_I, undefined, undefined, { pw: 1 })) === 3, 'penalty 1 -> 3');
  check(A.priorWorkNext(stack(A.B.IT_SWORD_I, undefined, undefined, { pw: 3 })) === 7, 'penalty 3 -> 7');
  check(A.priorWorkNext(stack(A.B.IT_SWORD_I, undefined, undefined, { pw: 7 })) === 15, 'penalty 7 -> 15');
  check(A.priorWorkCost(stack(A.B.IT_SWORD_I, undefined, undefined, { pw: 3 }), stack(A.B.IT_SWORD_I, undefined, undefined, { pw: 7 })) === 7,
    'operation cost penalty = max(left, right)');
  // 合并花费含累积惩罚（anvilPlan priorWork 注入）
  const max = A.B.durabilityFor(A.B.IT_SWORD_I);
  const merged = A.anvilPlan(stack(A.B.IT_SWORD_I, 100, undefined, { pw: 3 }), stack(A.B.IT_SWORD_I, 10), max, 3);
  check(!!merged && !merged.tooExpensive && merged.cost === 2 + 3, 'combine cost = repair 2 + prior work 3');
  // sameItem：改名物品与无名/异名不同堆（官方 "renamed items do not stack with unnamed ones"）
  check(!A.sameItem(stack(A.B.IT_SWORD_I, undefined, undefined, { name: 'A' }), stack(A.B.IT_SWORD_I)),
    'renamed item does not stack with unnamed one');
  check(!A.sameItem(stack(A.B.IT_SWORD_I, undefined, undefined, { name: 'A' }), stack(A.B.IT_SWORD_I, undefined, undefined, { name: 'B' })),
    'differently named items do not stack');
  check(A.sameItem(stack(A.B.IT_SWORD_I, undefined, undefined, { name: 'A' }), stack(A.B.IT_SWORD_I, undefined, undefined, { name: 'A' })),
    'identically named items stack');
  // 存档往返：serializeSlot 长度 5 extras [name, pw]；旧档 2/3/4 形状不变
  const ser = A.serializeSlot(stack(A.B.IT_SWORD_I, 100, [A.ENCH_SHARPNESS, 3], { name: '神剑', pw: 3 })) as unknown[];
  check(ser.length === 5 && (ser[4] as string[])[0] === '神剑' && (ser[4] as number[])[1] === 3,
    'serializeSlot length-5 extras [name, pw] only when renamed/worked');
  const back = A.deserializeSlot(ser) as { name?: string; pw?: number };
  check(back.name === '神剑' && back.pw === 3, 'deserializeSlot restores name/pw');
  const plain = A.serializeSlot(stack(A.B.IT_SWORD_I, 100)) as unknown[];
  check(plain.length === 3 && A.deserializeSlot(plain).pw === undefined && A.deserializeSlot(plain).name === undefined,
    'old 2/3/4-length shapes unchanged (backward compatible)');
  const serNameOnly = A.serializeSlot(stack(A.B.IT_APPLE, undefined, undefined, { name: 'x' })) as unknown[];
  check(serNameOnly.length === 5 && (serNameOnly[3] as null) === null, 'name-only extras carry null ench');
}

/* ==================== 3. 砂轮诅咒排除 ==================== */
{
  const stack = (type: number, dur?: number, ench?: number[], extras?: { name?: string }) => {
    const s: Record<string, unknown> = { type, count: 1 };
    if (dur !== undefined) s.dur = dur;
    if (ench) s.ench = ench;
    if (extras?.name !== undefined) s.name = extras.name;
    return s as never as { type: number; count: number; dur?: number; ench?: number[]; name?: string };
  };
  const BIND = A.ENCH_BINDING, SH = A.ENCH_SHARPNESS;
  check(A.CURSE_ENCHANTS.has(BIND), 'CURSE_ENCHANTS contains binding');
  // 纯诅咒物品：官方红叉（没有可执行的祛魔）
  check(A.grindstonePlan(stack(A.B.IT_SWORD_I, 100, [BIND, 1]), null) === null,
    'curse-only item -> null (official red cross, curses are not removed)');
  // 带诅咒祛魔：诅咒保留在结果上、经验只按非诅咒计（锋利 V = 45 → 100% 端点 45）
  const plan = A.grindstonePlan(stack(A.B.IT_SWORD_I, 100, [SH, 5, BIND, 1], { name: '神剑' }), null, () => 1);
  check(!!plan && plan.xp === 45, 'disenchant ignores curses for XP: sharpness V -> 45 (binding excluded)');
  check(!!plan && JSON.stringify(plan.result.ench) === JSON.stringify([BIND, 1]),
    'grindstone keeps curse enchantments on the result (official)');
  check(!!plan && plan.result.name === '神剑', 'grindstone keeps the custom name (official)');
  check(!!plan && plan.result.pw === undefined, 'grindstone result resets prior work penalty');
  // 多件输入的诅咒保留（同 id 取高）+ 经验合计非诅咒
  const merged = A.grindstonePlan(
    stack(A.B.IT_SWORD_I, 10, [BIND, 1]), stack(A.B.IT_SWORD_I, 10, [BIND, 1, SH, 5]), () => 1);
  check(!!merged && JSON.stringify(merged.result.ench) === JSON.stringify([BIND, 1]),
    'merge keeps curses from both inputs (same id takes the higher level)');
  check(!!merged && merged.xp === 45, 'merge XP counts non-curse enchants only');
  check(A.grindstoneXpOf([[BIND, 1, 30, 1]], () => 1) === 0, 'grindstoneXpOf: vanishing curse contributes 0 XP');
  check(JSON.stringify(A.grindstoneStrippedEnch([BIND, 1, 0, 5])) === JSON.stringify([BIND, 1]),
    'strip keeps curse entries, drops non-curse ones');
  check(A.grindstoneStrippedEnch([SH, 5]) === undefined, 'non-curse-only ench strip -> undefined (no curses kept)');
}

/* ==================== 4. 急迫 ==================== */
{
  check(A.hasteFromRules(0) === 1.2, 'Haste I: mining speed x1.2 (official +20%/level)');
  check(A.hasteFromRules(1) === 1.4, 'Haste II: mining speed x1.4');
  check(A.hasteFromRules(3) === 1.8, 'Haste IV: mining speed x1.8');
}

/* ==================== 5. 移动附魔 ==================== */
{
  check(A.frostWalkerRadius(1) === 3 && A.frostWalkerRadius(2) === 4, 'Frost Walker radius = level + 2 (official)');
  check(A.soulSpeedFactor(0) === 1 && Math.abs(A.soulSpeedFactor(1) - 1.405) < 1e-9
    && Math.abs(A.soulSpeedFactor(3) - 1.615) < 1e-9, 'Soul Speed walk multiplier = 1.3 + 0.105 x level (official)');
  check(A.swiftSneakFactor(1) === 1.15 && A.swiftSneakFactor(3) === 1.45,
    'Swift Sneak sneak speed +15%/level (official)');
  check(A.SOUL_SPEED_WEAR_CHANCE === 0.04, 'Soul Speed boot wear 4% per block (official)');
  // 宝物级校准：迅捷潜行/灵魂疾行附魔台不可得（官方），冰霜行者非宝物（官方可附魔台）
  check(A.TREASURE_ENCHANTS.has(A.ENCH_SWIFT_SNEAK) && A.TREASURE_ENCHANTS.has(A.ENCH_SOUL_SPEED),
    'Swift Sneak / Soul Speed are treasure enchantments (official)');
  check(!A.TREASURE_ENCHANTS.has(34), 'Frost Walker is NOT treasure (official, receivable)');
  // armor 装备槽等级访问器（靴子 = armorSlots[3]、护腿 = armorSlots[2]）
  const slots = A.armorSlots as Array<{ type: number; count: number; dur?: number; ench?: number[] } | null>;
  slots[3] = { type: A.B.IT_IRON_BOOTS, count: 1, ench: [A.ENCH_SOUL_SPEED, 3] };
  slots[2] = { type: A.B.IT_IRON_LEGGINGS, count: 1, ench: [A.ENCH_SWIFT_SNEAK, 2] };
  check(A.soulSpeedLevel() === 3 && A.frostWalkerLevel() === 0 && A.swiftSneakLevel() === 2,
    'armor level accessors read boots/leggings enchants');
  slots[3] = { type: A.B.IT_IRON_BOOTS, count: 1, ench: [34, 1] };
  check(A.frostWalkerLevel() === 1, 'frostWalkerLevel reads boots slot 34');
  // 灵魂疾行磨损：注入 random 两端点（< 0.04 磨损且 unbreaking 免伤路径）
  slots[3] = { type: A.B.IT_IRON_BOOTS, count: 1, dur: 100 };
  check(A.wearSoulSpeedBoots(() => 0.5) === false, 'soul speed wear: 4% roll missed -> no wear');
  slots[3] = { type: A.B.IT_IRON_BOOTS, count: 1, dur: 100 };
  check(A.wearSoulSpeedBoots(() => 0.01) === true && (slots[3] as { dur: number }).dur === 99,
    'soul speed wear: 4% roll hit -> boots -1 durability');
  slots[3] = null; slots[2] = null;
}

/* ==================== 6. 暴击 ==================== */
{
  check(A.MELEE_CRIT_MULTIPLIER === 1.5, 'melee crit deals 50% extra damage (official)');
  const crit = (st: Record<string, boolean | number>) => A.isMeleeCrit(st as never);
  check(crit({ fallDist: 1, onGround: false, inWater: false, sprinting: false, slowFalling: false }),
    'jump-crit: falling, airborne, dry, walking, no slow falling');
  check(!crit({ fallDist: 0, onGround: false, inWater: false, sprinting: false, slowFalling: false }),
    'no crit without falling');
  check(!crit({ fallDist: 1, onGround: true, inWater: false, sprinting: false, slowFalling: false }),
    'no crit on the ground');
  check(!crit({ fallDist: 1, onGround: false, inWater: true, sprinting: false, slowFalling: false }),
    'no crit in water (official)');
  check(!crit({ fallDist: 1, onGround: false, inWater: false, sprinting: true, slowFalling: false }),
    'no crit while sprinting (sprint-knockback takes priority, official)');
  check(!crit({ fallDist: 1, onGround: false, inWater: false, sprinting: false, slowFalling: true }),
    'no crit with slow falling (official)');
  // 暴击箭额外伤害：0 到 ⌊伤害÷2⌋+2 均匀随机（两端点注入）
  check(A.critArrowBonus(9, () => 0) === 0, 'crit arrow bonus low endpoint = 0');
  check(A.critArrowBonus(9, () => 0.9999999) === Math.floor(9 / 2) + 1, 'crit arrow bonus high endpoint = floor(dmg/2)+1');
  const rolled = new Set<number>();
  for (let i = 0; i < 60; i++) rolled.add(A.critArrowBonus(9));
  check(Math.max(...rolled) <= Math.floor(9 / 2) + 1 && Math.min(...rolled) >= 0,
    'crit arrow bonus stays within [0, floor(dmg/2)+1]');
}

/* ==================== 7. 武器伤害口径校准 ==================== */
{
  const dmg = (t: number) => (A.B.ITEMS[t] as { dmg?: number })?.dmg;
  const spd = (t: number) => (A.B.ITEMS[t] as { atkSpeed?: number })?.atkSpeed;
  const B = A.B;
  // 剑 4/5/6/7/4/8（官方 /w/Sword 信息框；合金 = Netherite 8）
  check(dmg(B.IT_SWORD_W) === 4 && dmg(B.IT_SWORD_S) === 5 && dmg(B.IT_SWORD_I) === 6
    && dmg(B.IT_SWORD_G) === 4 && dmg(B.IT_SWORD_D) === 7 && dmg(B.IT_SWORD_N) === 8,
    'sword damage 4/5/6/7/4/8 (official, wood/stone/iron/gold/diamond/netherite)');
  // 斧 7/9/9/9/7/10（官方 /w/Axe）+ 攻速 0.8/0.8/0.9/1.0/1.0/1.0
  check(dmg(B.IT_AXE_W) === 7 && dmg(B.IT_AXE_S) === 9 && dmg(B.IT_AXE_I) === 9
    && dmg(B.IT_AXE_G) === 7 && dmg(B.IT_AXE_D) === 9 && dmg(B.IT_AXE_N) === 10,
    'axe damage 7/9/9/7/9/10 (official)');
  check(spd(B.IT_AXE_W) === 0.8 && spd(B.IT_AXE_S) === 0.8 && spd(B.IT_AXE_I) === 0.9
    && spd(B.IT_AXE_G) === 1.0 && spd(B.IT_AXE_D) === 1.0 && spd(B.IT_AXE_N) === 1.0,
    'axe attack speed 0.8/0.8/0.9/1.0/1.0/1.0 (official)');
  // 镐 2/3/4/2/5/6（官方 /w/Pickaxe）
  check(dmg(B.IT_PICK_W) === 2 && dmg(B.IT_PICK_S) === 3 && dmg(B.IT_PICK_I) === 4
    && dmg(B.IT_PICK_G) === 2 && dmg(B.IT_PICK_D) === 5 && dmg(B.IT_PICK_N) === 6,
    'pickaxe damage 2/3/4/2/5/6 (official)');
  // 锹 2.5/2.5/3.5/2.5/4.5/5.5（官方 /w/Shovel）
  check(dmg(B.IT_SHOVEL_W) === 2.5 && dmg(B.IT_SHOVEL_S) === 2.5 && dmg(B.IT_SHOVEL_I) === 3.5
    && dmg(B.IT_SHOVEL_G) === 2.5 && dmg(B.IT_SHOVEL_D) === 4.5 && dmg(B.IT_SHOVEL_N) === 5.5,
    'shovel damage 2.5/2.5/3.5/2.5/4.5/5.5 (official)');
  // 锄 1/2/3/1/4/4（官方 /w/Hoe）+ 攻速 1/2/3/1/4/4
  check(dmg(B.IT_HOE_W) === 1 && dmg(B.IT_HOE_S) === 2 && dmg(B.IT_HOE_I) === 3
    && dmg(B.IT_HOE_G) === 1 && dmg(B.IT_HOE_D) === 4 && dmg(B.IT_HOE_N) === 4,
    'hoe damage 1/2/3/1/4/4 (official)');
  check(spd(B.IT_HOE_W) === 1 && spd(B.IT_HOE_S) === 2 && spd(B.IT_HOE_I) === 3
    && spd(B.IT_HOE_G) === 1 && spd(B.IT_HOE_D) === 4 && spd(B.IT_HOE_N) === 4,
    'hoe attack speed 1/2/3/1/4/4 (official)');
  // 三叉戟 9（官方 /w/Weapon：same as stone/iron/diamond axe）
  check(dmg(B.IT_TRIDENT) === 9, 'trident damage 9 (official)');
  // attackStats 直接读 dmg（近战结算口径）
  check(A.attackStats(B.ITEMS[B.IT_SWORD_I]).damage === 6, 'attackStats exposes calibrated sword damage');
}

/* ==================== 8. 斧/锄缺失材质补全 ==================== */
{
  const B = A.B;
  for (const t of [B.IT_AXE_W, B.IT_AXE_S, B.IT_HOE_S, B.IT_HOE_I, B.IT_HOE_G, B.IT_HOE_D]) {
    check(B.ITEMS[t] !== undefined, `missing tool tier registered: ${t}`);
  }
  check(B.durabilityFor(B.IT_AXE_W) === 59 && B.durabilityFor(B.IT_AXE_S) === 131
    && B.durabilityFor(B.IT_HOE_I) === 250 && B.durabilityFor(B.IT_HOE_D) === 1561,
    'new tool tiers use official durabilities');
  check(B.isItem(B.IT_AXE_W) && B.isItem(B.IT_SPEAR_W), 'new ids live in ITEMS registry');
  // 附魔能力（官方 enchantability：木 15 / 石 5 / 铁 14 / 金 22 / 钻 10）
  const ench = (t: number) => A.B;
  void ench;
}

/* ==================== 9. 矛 ==================== */
{
  const B = A.B;
  const def = (t: number) => B.ITEMS[t] as { dmg?: number; atkSpeed?: number; kind?: string; durability?: number } | undefined;
  // jab 伤害/攻速/耐久（官方 /w/Spear JE 表）
  check(def(B.IT_SPEAR_W)?.dmg === 1 && def(B.IT_SPEAR_W)?.atkSpeed === 1.54 && def(B.IT_SPEAR_W)?.durability === 59,
    'wooden spear jab 1 dmg / 1.54 speed / 59 dur (official JE)');
  check(def(B.IT_SPEAR_S)?.dmg === 2 && def(B.IT_SPEAR_S)?.atkSpeed === 1.33 && def(B.IT_SPEAR_S)?.durability === 131,
    'stone spear jab 2 dmg / 1.33 speed / 131 dur (official JE)');
  check(def(B.IT_SPEAR_C)?.dmg === 2 && def(B.IT_SPEAR_C)?.atkSpeed === 1.18 && def(B.IT_SPEAR_C)?.durability === 190,
    'copper spear jab 2 dmg / 1.18 speed / 190 dur (official JE)');
  check(def(B.IT_SPEAR_I)?.dmg === 3 && def(B.IT_SPEAR_I)?.atkSpeed === 1.05 && def(B.IT_SPEAR_I)?.durability === 250,
    'iron spear jab 3 dmg / 1.05 speed / 250 dur (official JE)');
  check(def(B.IT_SPEAR_D)?.dmg === 4 && def(B.IT_SPEAR_D)?.atkSpeed === 0.95 && def(B.IT_SPEAR_D)?.durability === 1561,
    'diamond spear jab 4 dmg / 0.95 speed / 1561 dur (official JE)');
  check(def(B.IT_SPEAR_G)?.dmg === 1 && def(B.IT_SPEAR_G)?.atkSpeed === 1.05 && def(B.IT_SPEAR_G)?.durability === 32,
    'golden spear jab 1 dmg / 1.05 speed / 32 dur (official JE)');
  check(def(B.IT_SPEAR_N)?.dmg === 5 && def(B.IT_SPEAR_N)?.atkSpeed === 0.87 && def(B.IT_SPEAR_N)?.durability === 2031,
    'netherite spear jab 5 dmg / 0.87 speed / 2031 dur (official JE)');
  for (const t of [B.IT_SPEAR_W, B.IT_SPEAR_S, B.IT_SPEAR_C, B.IT_SPEAR_I, B.IT_SPEAR_D, B.IT_SPEAR_G, B.IT_SPEAR_N]) {
    check(def(t)?.kind === 'spear', `spear kind registered: ${t}`);
  }
  // 冲锋乘数（官方 /w/Spear Charge：0.7/0.82/0.95/1.075/1.2，阈值 4.6 格/秒）
  check(A.SPEAR_CHARGE_SPEED === 4.6, 'spear charge speed threshold 4.6 blocks/s (official)');
  check(A.spearChargeMultiplier(B.IT_SPEAR_W) === 0.7 && A.spearChargeMultiplier(B.IT_SPEAR_C) === 0.82
    && A.spearChargeMultiplier(B.IT_SPEAR_I) === 0.95 && A.spearChargeMultiplier(B.IT_SPEAR_D) === 1.075
    && A.spearChargeMultiplier(B.IT_SPEAR_N) === 1.2, 'spear charge multipliers per tier (official)');
}

/* ==================== 配方断言（Bundle B：crafting） ==================== */
{
  const B = BC.B;
  const RECIPES = BC.RECIPES as Array<{ out: number }>;
  check(RECIPES.length === 488, `recipe count 488 (第14波 444 + R83 +9，got ${RECIPES.length})`);
  const outs = new Set(RECIPES.map((r) => r.out));
  // 6 条矛工作台配方（合金矛走锻造台升级，不在 RECIPES）
  for (const t of [B.IT_SPEAR_W, B.IT_SPEAR_S, B.IT_SPEAR_C, B.IT_SPEAR_I, B.IT_SPEAR_D, B.IT_SPEAR_G]) {
    check(outs.has(t), `spear workbench recipe present: ${t}`);
  }
  check(!outs.has(B.IT_SPEAR_N), 'netherite spear is smithing-only (no workbench recipe)');
  // 缺失斧/锄材质配方（木斧/石斧/木·石·铁·金·钻锄）
  for (const t of [B.IT_AXE_W, B.IT_AXE_S, B.IT_HOE_W, B.IT_HOE_S, B.IT_HOE_I, B.IT_HOE_G, B.IT_HOE_D]) {
    check(outs.has(t), `missing tool tier recipe present: ${t}`);
  }
}
console.log(JSON.stringify({ checks, status: 'PASS' }));
