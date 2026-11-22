/* 契约测试：战斗与保护附魔（Day15+24）—— node 直跑：node test/contracts/enchant_combat.ts
 *
 * 覆盖（数值来源 2026-10-27 实抓 minecraft.wiki：/w/Enchanting/Levels 花费区间表、
 * /w/Creeper 伤害端点、/w/Armor#Enchantments EPF 体系、/w/Power、/w/Flame、/w/Respiration）：
 *   1. 注册表：10 个新附魔（火附加/击退/力量/冲击/火矢/防火/爆炸保护/弹射物保护/摔落缓冲/水下呼吸）
 *      的 max / kinds / weight 与官方一致；互斥组：保护类四选一两两互斥、跨组不互斥
 *   2. 花费区间 → 等级（enchantLevelForCost 实抓端点抽查）
 *   3. EPF 体系：因子 保护1(全)/防火2/爆炸2/弹射物2/摔落3；类别过滤；上限 20 → 减伤 = EPF×4%
 *   4. armor 接线：enchantProtectionMultiplier(cause) 按死因分类（causeDamageKind）、
 *      respirationLevel 读头盔
 *   5. 战斗纯函数：火附加 4s×级、击退加成、力量 1+25%×(级+1)×蓄力、冲击、火矢 5s、呼吸 1+级
 *
 * 运行方式：同 difficulty.ts —— rolldown 自打包 + DOM shim；enchants/armor/blocks/config 全真实，
 * 无渲染/输入依赖，不挂叶子桩（正则拦截器留着以防 import 图扩散）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'enchant_combat_entry.ts');
writeFileSync(entryPath, `
import * as E from '../../src/enchants';
import * as A from '../../src/armor';
import { ITEMS, IT_DIAMOND_HELMET, IT_DIAMOND_BOOTS, IT_GUNPOWDER } from '../../src/blocks';
export const enchants = E;
export const armor = A;
export const ITEMS_ = ITEMS;
export const IT_DIAMOND_HELMET_ = IT_DIAMOND_HELMET;
export const IT_DIAMOND_BOOTS_ = IT_DIAMOND_BOOTS;
export const IT_GUNPOWDER_ = IT_GUNPOWDER;
export const armorSlots = A.armorSlots;
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
const fakeCtx = { fillStyle: '', drawImage() {}, clearRect() {}, fillRect() {} };
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => fakeCtx, width: 0, height: 0, textContent: '', title: '', parentNode: null });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null };
`;

const STUB_SOURCE: Record<string, string> = {
  render: 'export const scene = { add() {}, remove() {} };',
  world: 'export const chunks = new Map();\nexport function getBlock() { return 0; }\nexport function setBlock() {}',
  audio: 'export function playNoise() {}',
};
const leafStubs = {
  name: 'enchant-combat-leaf-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/')) return null;
    const m = /^\.\/(render|world|lighting|fx|audio|input|interaction|inventory|creative|weather|crops|menus)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { enchant_combat: entryPath },
  platform: 'node',
  plugins: [leafStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'enchant_combat.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);
const E = M.enchants as typeof import('../../src/enchants');
const A = M.armor as typeof import('../../src/armor');

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

/* —— 1. 注册表 —— */
check(E.ENCHANTS.length === 42, 'ENCHANTS registry: 26 + R12 ×5 + R36 ×3 + R39 ×3 + R79 ×2');
const def = (id: number) => E.enchantDef(id)!;
check(def(E.ENCH_FIRE_ASPECT).max === 2 && def(E.ENCH_FIRE_ASPECT).key === 'fireAspect'
  && JSON.stringify(def(E.ENCH_FIRE_ASPECT).kinds) === JSON.stringify(['sword', 'spear'])
  && def(E.ENCH_FIRE_ASPECT).weight === 2, 'Fire Aspect: sword+spear（第5波官方矛）, max II, weight 2');
check(def(E.ENCH_KNOCKBACK).max === 2 && def(E.ENCH_KNOCKBACK).weight === 5
  && JSON.stringify(def(E.ENCH_KNOCKBACK).kinds) === JSON.stringify(['sword', 'spear']), 'Knockback: sword+spear（第5波官方矛）, max II, weight 5');
check(def(E.ENCH_POWER).max === 5 && def(E.ENCH_POWER).weight === 10
  && JSON.stringify(def(E.ENCH_POWER).kinds) === JSON.stringify(['bow']), 'Power: bow only, max V, weight 10');
check(def(E.ENCH_PUNCH).max === 2 && JSON.stringify(def(E.ENCH_PUNCH).kinds) === JSON.stringify(['bow']), 'Punch: bow only, max II');
check(def(E.ENCH_FLAME).max === 1 && JSON.stringify(def(E.ENCH_FLAME).kinds) === JSON.stringify(['bow']), 'Flame: bow only, max I');
for (const id of [E.ENCH_PROTECTION_F, E.ENCH_PROTECTION_B, E.ENCH_PROTECTION_P]) {
  check(def(id).max === 4 && def(id).weight === 5
    && JSON.stringify(def(id).kinds) === JSON.stringify(['helmet', 'chestplate', 'leggings', 'boots']),
    `armor protection id ${id}: 4 kinds, max IV, weight 5`);
}
check(JSON.stringify(def(E.ENCH_FEATHER_FALL).kinds) === JSON.stringify(['boots']) && def(E.ENCH_FEATHER_FALL).max === 4,
  'Feather Falling: boots only, max IV');
check(JSON.stringify(def(E.ENCH_RESPIRATION).kinds) === JSON.stringify(['helmet']) && def(E.ENCH_RESPIRATION).max === 3,
  'Respiration: helmet only, max III');

/* —— 2. 花费区间 → 等级（官方 Enchanting/Levels 表；区间重叠处取可得的最高级）—— */
const cost = (id: number, c: number) => E.enchantLevelForCost(id, c);
check(cost(E.ENCH_FIRE_ASPECT, 10) === 1 && cost(E.ENCH_FIRE_ASPECT, 30) === 2
  && cost(E.ENCH_FIRE_ASPECT, 60) === 2 && cost(E.ENCH_FIRE_ASPECT, 80) === 2
  && cost(E.ENCH_FIRE_ASPECT, 9) === 0 && cost(E.ENCH_FIRE_ASPECT, 81) === 0, 'Fire Aspect ranges I 10-60 / II 30-80 (overlap -> II)');
check(cost(E.ENCH_KNOCKBACK, 5) === 1 && cost(E.ENCH_KNOCKBACK, 25) === 2
  && cost(E.ENCH_KNOCKBACK, 75) === 2 && cost(E.ENCH_KNOCKBACK, 76) === 0, 'Knockback ranges I 5-55 / II 25-75');
check(cost(E.ENCH_POWER, 1) === 1 && cost(E.ENCH_POWER, 11) === 2 && cost(E.ENCH_POWER, 21) === 3
  && cost(E.ENCH_POWER, 31) === 4 && cost(E.ENCH_POWER, 41) === 5
  && cost(E.ENCH_POWER, 16) === 2 && cost(E.ENCH_POWER, 46) === 5 && cost(E.ENCH_POWER, 57) === 0,
  'Power ranges I 1-16 / II 11-26 / III 21-36 / IV 31-46 / V 41-56');
check(cost(E.ENCH_PUNCH, 12) === 1 && cost(E.ENCH_PUNCH, 32) === 2 && cost(E.ENCH_PUNCH, 58) === 0,
  'Punch ranges I 12-37 / II 32-57');
check(cost(E.ENCH_FLAME, 20) === 1 && cost(E.ENCH_FLAME, 50) === 1 && cost(E.ENCH_FLAME, 19) === 0, 'Flame range 20-50');
check(cost(E.ENCH_PROTECTION_F, 10) === 1 && cost(E.ENCH_PROTECTION_F, 18) === 2 && cost(E.ENCH_PROTECTION_F, 26) === 3
  && cost(E.ENCH_PROTECTION_F, 34) === 4 && cost(E.ENCH_PROTECTION_F, 42) === 4 && cost(E.ENCH_PROTECTION_F, 9) === 0,
  'Fire Protection ranges I 10-18 … IV 34-42');
check(cost(E.ENCH_PROTECTION_B, 5) === 1 && cost(E.ENCH_PROTECTION_B, 13) === 2 && cost(E.ENCH_PROTECTION_B, 21) === 3
  && cost(E.ENCH_PROTECTION_B, 29) === 4 && cost(E.ENCH_PROTECTION_B, 38) === 0, 'Blast Protection ranges I 5-13 … IV 29-37');
check(cost(E.ENCH_PROTECTION_P, 3) === 1 && cost(E.ENCH_PROTECTION_P, 9) === 2 && cost(E.ENCH_PROTECTION_P, 15) === 3
  && cost(E.ENCH_PROTECTION_P, 21) === 4 && cost(E.ENCH_PROTECTION_P, 28) === 0, 'Projectile Protection ranges I 3-9 … IV 21-27');
check(cost(E.ENCH_FEATHER_FALL, 5) === 1 && cost(E.ENCH_FEATHER_FALL, 11) === 2 && cost(E.ENCH_FEATHER_FALL, 17) === 3
  && cost(E.ENCH_FEATHER_FALL, 23) === 4 && cost(E.ENCH_FEATHER_FALL, 30) === 0,
  'Feather Falling ranges I 5-11 … IV 23-29');
check(cost(E.ENCH_RESPIRATION, 10) === 1 && cost(E.ENCH_RESPIRATION, 20) === 2
  && cost(E.ENCH_RESPIRATION, 30) === 3 && cost(E.ENCH_RESPIRATION, 61) === 0, 'Respiration ranges I 10-40 / II 20-50 / III 30-60');

/* —— 3. 互斥组：保护类四选一 —— */
const P = E.ENCH_PROTECTION, F = E.ENCH_PROTECTION_F, B_ = E.ENCH_PROTECTION_B, PP = E.ENCH_PROTECTION_P;
for (const [a, b] of [[P, F], [P, B_], [P, PP], [F, B_], [F, PP], [B_, PP]] as const) {
  check(E.enchantsConflict(a, b), `protection family ${a}/${b} mutually exclusive`);
}
check(!E.enchantsConflict(P, E.ENCH_FEATHER_FALL), 'Protection coexists with Feather Falling (different group)');
check(!E.enchantsConflict(P, P), 'same id never conflicts with itself');
check(E.enchantsConflict(E.ENCH_FORTUNE, E.ENCH_SILK_TOUCH), 'Fortune/Silk Touch conflict preserved');

/* —— 4. EPF 体系（因子：保护1全类 / 防火2火 / 爆炸2爆 / 弹射物2箭 / 摔落3摔；上限 20）—— */
const epf = E.epfFor;
check(epf([[E.ENCH_PROTECTION, 4]], 'generic') === 4, 'Protection IV = 4 EPF on generic');
check(epf([[E.ENCH_PROTECTION, 4]], 'fall') === 4 && epf([[E.ENCH_PROTECTION, 4]], 'fire') === 4,
  'Protection applies to all damage kinds');
check(epf([[E.ENCH_FEATHER_FALL, 4]], 'fall') === 12, 'Feather Falling IV = 12 EPF on fall (factor 3)');
check(epf([[E.ENCH_FEATHER_FALL, 4]], 'generic') === 0 && epf([[E.ENCH_FEATHER_FALL, 4]], 'fire') === 0,
  'Feather Falling only counts for fall damage');
check(epf([[E.ENCH_PROTECTION_F, 3]], 'fire') === 6 && epf([[E.ENCH_PROTECTION_F, 3]], 'blast') === 0,
  'Fire Protection factor 2 on fire only');
check(epf([[E.ENCH_PROTECTION_B, 4]], 'blast') === 8, 'Blast Protection factor 2 on blast');
check(epf([[E.ENCH_PROTECTION_P, 4]], 'projectile') === 8, 'Projectile Protection factor 2 on projectile');
check(epf([[E.ENCH_PROTECTION, 4], [E.ENCH_FEATHER_FALL, 4]], 'fall') === 16,
  'EPF adds across pieces (Protection 4 + Feather Falling 12 on fall)');
check(epf([[E.ENCH_PROTECTION, 4], [E.ENCH_PROTECTION, 4], [E.ENCH_PROTECTION, 4], [E.ENCH_PROTECTION, 4], [E.ENCH_PROTECTION, 4], [E.ENCH_FEATHER_FALL, 4]], 'fall') === 20,
  'EPF capped at 20');
check(Math.abs(1 - epf([[E.ENCH_PROTECTION, 4]], 'generic') * 0.04 - 0.84) < 1e-9, 'reduction = EPF x 4%');

/* —— 5. armor 接线（真实 armorSlots + 死因字符串分类）—— */
check(A.causeDamageKind('causeFire') === 'fire' && A.causeDamageKind('causeLava') === 'fire'
  && A.causeDamageKind('causeExplosion') === 'blast' && A.causeDamageKind('causeArrow') === 'projectile'
  && A.causeDamageKind('causeFall') === 'fall' && A.causeDamageKind('causeDrown') === 'generic'
  && A.causeDamageKind('causeStarve') === 'generic' && A.causeDamageKind('causeZombie') === 'generic',
  'cause strings map to EPF kinds');
const stack = (type: number, ench: number[]) => ({ type, count: 1, ench }) as never;
M.armorSlots[0] = stack(M.IT_DIAMOND_HELMET_, [E.ENCH_RESPIRATION, 2, E.ENCH_PROTECTION, 4]);
M.armorSlots[3] = stack(M.IT_DIAMOND_BOOTS_, [E.ENCH_FEATHER_FALL, 4, E.ENCH_PROTECTION_B, 2]);
check(Math.abs(A.enchantProtectionMultiplier('generic') - 0.84) < 1e-9, 'armor wiring: generic -> Protection 4 EPF -> x0.84');
check(Math.abs(A.enchantProtectionMultiplier('causeFall') - (1 - 16 * 0.04)) < 1e-9,
  'armor wiring: fall -> Protection 4 + Feather 12 = 16 EPF -> x0.36');
check(Math.abs(A.enchantProtectionMultiplier('causeArrow') - 0.84) < 1e-9, 'armor wiring: arrow -> 4 EPF (no projectile ench)');
check(Math.abs(A.enchantProtectionMultiplier('causeExplosion') - (1 - 8 * 0.04)) < 1e-9,
  'armor wiring: blast -> 4 + Blast II 4 = 8 EPF -> x0.68');
check(Math.abs(A.enchantProtectionMultiplier('causeFire') - 0.84) < 1e-9, 'armor wiring: fire -> 4 EPF (no fire prot)');
check(A.respirationLevel() === 2, 'respirationLevel reads helmet ench');
M.armorSlots[0] = null; M.armorSlots[3] = null;
check(A.enchantProtectionMultiplier() === 1 && A.respirationLevel() === 0, 'bare armor: multiplier 1, respiration 0');

/* —— 6. 战斗纯函数 —— */
check(E.fireAspectSeconds(0) === 0 && E.fireAspectSeconds(1) === 4 && E.fireAspectSeconds(2) === 8,
  'Fire Aspect ignite = 4s x level');
check(E.knockbackBonus(-1) === 0 && E.knockbackBonus(1) === 1 && E.knockbackBonus(2) === 2,
  'Knockback bonus = level (clamped >= 0)');
check(E.powerMultiplier(0, 1) === 1, 'no Power = x1');
check(Math.abs(E.powerMultiplier(5, 1) - 2.5) < 1e-9, 'Power V full charge = x2.5 (wiki 250%)');
check(Math.abs(E.powerMultiplier(5, 0) - 1) < 1e-9, 'Power V zero charge = x1');
check(Math.abs(E.powerMultiplier(2, 0.5) - 1.375) < 1e-9, 'Power II half charge = x1.375');
check(E.punchBonus(2) === 2, 'Punch bonus = level');
check(E.FLAME_SECONDS === 5, 'Flame ignite = 5s');
check(E.respirationFactor(0) === 1 && E.respirationFactor(3) === 4, 'Respiration factor = 1 + level');

/* —— 7. 顺带：火药物品注册（苦力怕掉落物）—— */
check(!!M.ITEMS_[M.IT_GUNPOWDER_] && M.ITEMS_[M.IT_GUNPOWDER_].kind === 'gunpowder', 'IT_GUNPOWDER registered as material');

console.log(JSON.stringify({ checks, status: 'PASS' }));
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
