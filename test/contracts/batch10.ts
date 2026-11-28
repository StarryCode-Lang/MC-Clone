/* 契约测试：R12 批次（史莱姆/溺尸三叉戟/亡灵杀手/节肢杀手/穿刺/诅咒）—— node 直跑
 *
 * 运行方式：rolldown 打包为单文件 ESM 再 import（与 batch9 同构；无 DOM 依赖）。
 */
import { bundleContract, makeChecker, BANNER_DOC } from '../contracts_harness.ts';

const M = await bundleContract('batch10', {
  entrySource: `
import { mobDrops, mobMeleeDamage, raidWaveComposition } from '../../src/mobrules';
import { ITEMS, IT_SLIME_BALL, IT_LEATHER, IT_ARMOR_STAND, IT_COD } from '../../src/blocks';
import { ENCHANTS, enchantDef, ENCH_SMITE, ENCH_BANE, ENCH_IMPALING, ENCH_BINDING, ENCH_VANISHING,
  ENCH_SHARPNESS, ENCH_MENDING, TREASURE_ENCHANTS, ENCH_EXCLUSIVE_GROUPS, enchantsConflict, enchantLevelForCost } from '../../src/enchants';
export { mobDrops, mobMeleeDamage, raidWaveComposition, ITEMS, IT_SLIME_BALL, IT_LEATHER, IT_ARMOR_STAND, IT_COD, ENCHANTS, enchantDef, ENCH_SMITE, ENCH_BANE, ENCH_IMPALING,
  ENCH_BINDING, ENCH_VANISHING, ENCH_SHARPNESS, ENCH_MENDING, TREASURE_ENCHANTS, ENCH_EXCLUSIVE_GROUPS, enchantsConflict, enchantLevelForCost };
`,
  banner: BANNER_DOC,
  transform: { typescript: { onlyRemoveTypeImports: true } },
});

const { mobDrops, mobMeleeDamage, raidWaveComposition, ITEMS, IT_SLIME_BALL, IT_LEATHER, IT_ARMOR_STAND, IT_COD, ENCHANTS, enchantDef, ENCH_SMITE, ENCH_BANE, ENCH_IMPALING,
  ENCH_BINDING, ENCH_VANISHING, ENCH_SHARPNESS, ENCH_MENDING, TREASURE_ENCHANTS, ENCH_EXCLUSIVE_GROUPS, enchantsConflict, enchantLevelForCost } = M as {
  mobDrops: (type: string, random?: () => number, burned?: boolean, sheared?: boolean, looting?: number, color?: number) => Array<{ type: number; count: number }>;
  mobMeleeDamage: (type: string, diff?: number) => number;
  raidWaveComposition: (level: number, wave: number) => string[];
  ITEMS: Record<number, { name: string; kind: string }>;
  IT_SLIME_BALL: number; IT_LEATHER: number; IT_ARMOR_STAND: number; IT_COD: number;
  ENCHANTS: Array<{ id: number; max: number; weight: number; kinds: string[] }>;
  enchantDef: (id: number) => { id: number; key: string; max: number; kinds: string[] } | undefined;
  ENCH_SMITE: number; ENCH_BANE: number; ENCH_IMPALING: number; ENCH_BINDING: number; ENCH_VANISHING: number;
  ENCH_SHARPNESS: number; ENCH_MENDING: number;
  TREASURE_ENCHANTS: Set<number>;
  ENCH_EXCLUSIVE_GROUPS: ReadonlyArray<readonly number[]>;
  enchantsConflict: (a: number, b: number) => boolean;
  enchantLevelForCost: (id: number, cost: number) => number;
};

const { check, checks } = makeChecker();
const total = (drops: Array<{ type: number; count: number }>, t: number) => drops.filter(d => d.type === t).reduce((a, d) => a + d.count, 0);

// 1. R12-A 史莱姆：0-2 粘液球 + 大体近战表
check(total(mobDrops('slime', () => 0.999), IT_SLIME_BALL) === 2 && total(mobDrops('slime', () => 0), IT_SLIME_BALL) === 0,
  'slime drops 0-2 slimeball');
check(mobMeleeDamage('slime') >= 2 && mobMeleeDamage('slime') <= 4, 'slime big melee in 2-4 band');
check(ITEMS[IT_SLIME_BALL]?.kind === 'slimeball', 'slimeball registered (kind slimeball)');
check(total(mobDrops('horse', () => 0.999), IT_LEATHER) === 2 && total(mobDrops('horse', () => 0), IT_LEATHER) === 0,
  'horse drops 0-2 leather (official)');
check(mobMeleeDamage('vindicator') >= 5 && mobMeleeDamage('vindicator') <= 12, 'vindicator melee 5-12 by difficulty (R13-B official-scaled)');
check(total(mobDrops('polar_bear', () => 0.999), IT_COD) === 2 && total(mobDrops('polar_bear', () => 0), IT_COD) === 0,
  'polar bear unified key drops 0-2 cod (R80: polarbear -> polar_bear, official)');
check(total(mobDrops('armorstand'), IT_ARMOR_STAND) === 1, 'armor stand drops itself (R14-A)');
{
  const w3 = raidWaveComposition(2, 3), w4 = raidWaveComposition(2, 4), w2 = raidWaveComposition(2, 2);
  check(w2.every(k => k !== 'vindicator') && w3.filter(k => k === 'vindicator').length === 1
    && w4.filter(k => k === 'vindicator').length === 2, 'raid waves 3/4 add 1/2 vindicators (R13-B)');
  check(w3.every(k => k === 'pillager' || k === 'vindicator' || k === 'witch' || k === 'ravager'), 'wave 3 composition valid (incl. ravager)');
}

// 2. R12-D 目标伤害附魔：注册表 / 互斥 / 费用区间
{
  const smite = enchantDef(ENCH_SMITE)!, bane = enchantDef(ENCH_BANE)!, imp = enchantDef(ENCH_IMPALING)!;
  check(smite.max === 5 && smite.kinds.includes('sword') && smite.kinds.includes('axe'), 'smite: max V on sword+axe');
  check(bane.max === 5 && bane.kinds.includes('sword') && bane.kinds.includes('axe'), 'bane: max V on sword+axe');
  check(imp.max === 5 && imp.kinds.length === 1 && imp.kinds[0] === 'trident', 'impaling: max V trident-only');
  check(enchantsConflict(ENCH_SMITE, ENCH_SHARPNESS) && enchantsConflict(ENCH_BANE, ENCH_SHARPNESS)
    && enchantsConflict(ENCH_SMITE, ENCH_BANE), 'sharpness/smite/bane pairwise exclusive (official)');
  check(enchantLevelForCost(ENCH_SMITE, 5) === 1 && enchantLevelForCost(ENCH_SMITE, 37) === 5 && enchantLevelForCost(ENCH_SMITE, 48) === 0,
    'smite bands I 5-15 ... V 37-47');
  check(enchantLevelForCost(ENCH_IMPALING, 1) === 1 && enchantLevelForCost(ENCH_IMPALING, 41) === 5,
    'impaling bands I 1-16 ... V 41-56');
  check(ENCHANTS.some(e => e.id === ENCH_IMPALING && e.weight === 2), 'impaling weight 2');
}

// 3. R12-E 诅咒：宝物级 + 注册 + 费用
{
  const bind = enchantDef(ENCH_BINDING)!, van = enchantDef(ENCH_VANISHING)!;
  check(bind.max === 1 && bind.kinds.length === 4, 'binding curse: max I on 4 armor slots');
  check(van.max === 1 && van.kinds.length >= 10, 'vanishing curse: max I on all gear kinds');
  check(TREASURE_ENCHANTS.has(ENCH_BINDING) && TREASURE_ENCHANTS.has(ENCH_VANISHING), 'curses are treasure enchants (anvil-book only)');
  check(enchantLevelForCost(ENCH_BINDING, 25) === 1 && enchantLevelForCost(ENCH_BINDING, 51) === 0, 'binding band 25-50');
  check(!TREASURE_ENCHANTS.has(ENCH_SMITE), 'smite remains table-receivable');
}

console.log(`BATCH10 CONTRACTS PASS: ${checks} checks`);
