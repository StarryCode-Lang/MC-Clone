/* 契约测试：时运 / 精准采集 / 抢夺 / 经验修补 / 附魔书 / 铁砧应用附魔书（Day3 批次）
 * —— node 直跑：先 npx tsx 本文件或经 test/run_contracts.mjs（自打包，见下）。
 *
 * 覆盖（数值来源，全部实际抓取核对于 2026-10-26）：
 *   minecraft.wiki/w/Fortune              —— ore_drops 乘数（I 1/3 ×2；II 各 1/4 ×2/×3；III 各 1/5 ×2/×3/×4）、
 *                                            沙砾燧石 10%→1/7→1/4→100%、矮草种子均值 0.125×(L+1)、
 *                                            小麦种子 1 + Binomial(3+L, 4/7)
 *   minecraft.wiki/w/Silk_Touch           —— 可采集方块清单；与时运互斥（同持时精准优先）
 *   minecraft.wiki/w/Looting + /w/Zombie、/w/Skeleton、/w/Cow、/w/Pig、/w/Chicken、/w/Sheep
 *                                         —— 常见掉落每级 +1、基础上限 +3 封顶；羊毛不受影响
 *   minecraft.wiki/w/Mending              —— 每点经验修 2 点耐久、每次修一件、溢出经验给玩家
 *   minecraft.wiki/w/Enchanted_Book       —— 附魔台对书附魔得单条附魔的附魔书；铁砧应用后书消耗
 *   minecraft.wiki/w/Enchanting_table_mechanics —— Receivable enchantments 表（时运 I 15–23 /
 *                                            II 24–32 / III 33–83 权重 2；精准 15–65 权重 1；
 *                                            抢夺同时运；经验修补为宝藏级不在表中）
 *   minecraft.wiki/w/Enchanting/Levels    —— 经验修补基础花费 25–75（供砂轮经验公式）
 *   minecraft.wiki/w/Anvil_mechanics      —— 乘数表 from item / from book 两列（时运 4/2、
 *                                            精准 8/4、抢夺 4/2、修补 4/2、耐久 2/1）
 *
 * 运行方式说明（为什么自打包，与 test/contracts/lapis.ts 同构）：src 的业务模块互相以
 * 无扩展名说明符引用，且 config.ts 顶层访问 location/localStorage —— Node 原生 import 无法
 * 解析。这里用项目自带的 rolldown 打包为单文件 ESM 再 import；被测模块（blocks/mining/
 * enchants/mobrules/experience/armor/config）全部为无 DOM 的真实代码，无需任何 UI 桩。
 * experience.addXp 的快捷栏数据源经 registerMendingSource 注入桩（真实接线在浏览器端由
 * anvil.ts 顶层注册 live 快捷栏，见 src/anvil.ts）。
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
const entryPath = path.join(tmpDir, 'enchant_deep_contracts_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import { blockLoot, canHarvest, fortuneProbe, silkProbe } from '../../src/mining';
import {
  ANVIL_BOOK_COST_MULTIPLIER, ANVIL_COST_MULTIPLIER, ENCH_EFFICIENCY, ENCH_EXCLUSIVE_GROUPS,
  ENCH_BINDING, ENCH_BANE, ENCH_FORTUNE, ENCH_IMPALING, ENCH_LOOTING, ENCH_MENDING, ENCH_MULTISHOT, ENCH_PIERCING, ENCH_SILK_TOUCH, ENCH_SMITE, ENCH_VANISHING, ENCHANTS, ENCH_SHARPNESS, ENCH_UNBREAKING,
  TREASURE_ENCHANTS, anvilEnchantedBookPlan, anvilMergeEnchants, anvilBookEnchantCost, enchantsConflict,
  enchantLevelForCost, enchantabilityOf, applicableEnchants, isEnchantable, materializeEnchantedBook,
  minModifiedEnchantLevel, rollOffers,
} from '../../src/enchants';
import { lootingProbe, mobDrops } from '../../src/mobrules';
import { addXp, registerMendingSource, setXpTotal, xpTotal } from '../../src/experience';
import { armorSlots } from '../../src/armor';
import { _setCreative } from '../../src/config';
export {
  B, blockLoot, canHarvest, fortuneProbe, silkProbe,
  ANVIL_BOOK_COST_MULTIPLIER, ANVIL_COST_MULTIPLIER, ENCH_EFFICIENCY, ENCH_EXCLUSIVE_GROUPS,
  ENCH_BINDING, ENCH_BANE, ENCH_FORTUNE, ENCH_IMPALING, ENCH_LOOTING, ENCH_MENDING, ENCH_MULTISHOT, ENCH_PIERCING, ENCH_SILK_TOUCH, ENCH_SMITE, ENCH_VANISHING, ENCHANTS, ENCH_SHARPNESS, ENCH_UNBREAKING,
  TREASURE_ENCHANTS, anvilEnchantedBookPlan, anvilMergeEnchants, anvilBookEnchantCost, enchantsConflict,
  enchantLevelForCost, enchantabilityOf, applicableEnchants, isEnchantable, materializeEnchantedBook,
  minModifiedEnchantLevel, rollOffers,
  lootingProbe, mobDrops, addXp, registerMendingSource, setXpTotal, xpTotal, armorSlots, _setCreative,
};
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

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { enchant_deep_contracts: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'enchant_deep_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);
const {
  B, blockLoot, canHarvest, fortuneProbe, silkProbe,
  ANVIL_BOOK_COST_MULTIPLIER, ANVIL_COST_MULTIPLIER, ENCH_EFFICIENCY, ENCH_EXCLUSIVE_GROUPS,
  ENCH_BINDING, ENCH_BANE, ENCH_FORTUNE, ENCH_IMPALING, ENCH_LOOTING, ENCH_MENDING, ENCH_MULTISHOT, ENCH_PIERCING, ENCH_SILK_TOUCH, ENCH_SMITE, ENCH_VANISHING, ENCHANTS, ENCH_SHARPNESS, ENCH_UNBREAKING,
  TREASURE_ENCHANTS, anvilEnchantedBookPlan, anvilMergeEnchants, anvilBookEnchantCost, enchantsConflict,
  enchantLevelForCost, enchantabilityOf, applicableEnchants, isEnchantable, materializeEnchantedBook,
  minModifiedEnchantLevel, rollOffers,
  lootingProbe, mobDrops, addXp, registerMendingSource, setXpTotal, armorSlots, _setCreative,
} = M as {
  B: typeof import('../../src/blocks');
  blockLoot: typeof import('../../src/mining')['blockLoot'];
  canHarvest: typeof import('../../src/mining')['canHarvest'];
  fortuneProbe: typeof import('../../src/mining')['fortuneProbe'];
  silkProbe: typeof import('../../src/mining')['silkProbe'];
  ANVIL_BOOK_COST_MULTIPLIER: ReadonlyMap<number, number>;
  ANVIL_COST_MULTIPLIER: ReadonlyMap<number, number>;
  ENCH_EFFICIENCY: number; ENCH_FORTUNE: number; ENCH_LOOTING: number;
  ENCH_MENDING: number; ENCH_SILK_TOUCH: number; ENCH_SHARPNESS: number; ENCH_UNBREAKING: number;
  ENCH_MULTISHOT: number; ENCH_PIERCING: number;
  ENCHANTS: readonly { id: number; max: number; weight: number; kinds: readonly string[] }[];
  ENCH_EXCLUSIVE_GROUPS: ReadonlyArray<readonly number[]>;
  TREASURE_ENCHANTS: ReadonlySet<number>;
  anvilEnchantedBookPlan: typeof import('../../src/enchants')['anvilEnchantedBookPlan'];
  anvilMergeEnchants: typeof import('../../src/enchants')['anvilMergeEnchants'];
  anvilBookEnchantCost: typeof import('../../src/enchants')['anvilBookEnchantCost'];
  enchantsConflict: typeof import('../../src/enchants')['enchantsConflict'];
  enchantLevelForCost: typeof import('../../src/enchants')['enchantLevelForCost'];
  enchantabilityOf: typeof import('../../src/enchants')['enchantabilityOf'];
  applicableEnchants: typeof import('../../src/enchants')['applicableEnchants'];
  isEnchantable: typeof import('../../src/enchants')['isEnchantable'];
  materializeEnchantedBook: typeof import('../../src/enchants')['materializeEnchantedBook'];
  minModifiedEnchantLevel: typeof import('../../src/enchants')['minModifiedEnchantLevel'];
  rollOffers: typeof import('../../src/enchants')['rollOffers'];
  lootingProbe: typeof import('../../src/mobrules')['lootingProbe'];
  mobDrops: typeof import('../../src/mobrules')['mobDrops'];
  addXp: typeof import('../../src/experience')['addXp'];
  registerMendingSource: typeof import('../../src/experience')['registerMendingSource'];
  setXpTotal: typeof import('../../src/experience')['setXpTotal'];
  armorSlots: Array<{ type: number; count: number; dur?: number } | null>;
  _setCreative: (v: boolean) => void;
};

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }
/** 可注入种子的确定性 PRNG（互斥扫描用）。 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const stack = (type: number, dur?: number, ench?: number[]) =>
  ({ type, count: 1, ...(dur !== undefined ? { dur } : {}), ...(ench ? { ench } : {}) });
/** 附魔书（无耐久；ench 为其携带的附魔）。 */
const enchBook = (ench?: number[]) => stack(B.IT_ENCH_BOOK, undefined, ench);
const first = (drops: { type: number; count: number }[]) => drops[0];

/* ============================================================
   1. 注册表：类别 / 上限 / 权重 / 宝藏级 / 互斥组 / 花费区间端点
============================================================ */
check(ENCH_FORTUNE === 4 && ENCH_SILK_TOUCH === 5 && ENCH_LOOTING === 6 && ENCH_MENDING === 7,
  'new enchant ids appended after the original four (save integers are append-only)');
const defOf = (id: number) => ENCHANTS.find(d => d.id === id)!;
check(defOf(ENCH_FORTUNE).max === 3 && defOf(ENCH_SILK_TOUCH).max === 1
  && defOf(ENCH_LOOTING).max === 3 && defOf(ENCH_MENDING).max === 1,
  'max levels: fortune III / silk I / looting III / mending I');
check(defOf(ENCH_FORTUNE).weight === 2 && defOf(ENCH_SILK_TOUCH).weight === 1
  && defOf(ENCH_LOOTING).weight === 2 && defOf(ENCH_MENDING).weight === 2,
  'weights: fortune 2 / silk 1 / looting 2 / mending 2 (wiki tables)');
const kinds = (id: number) => defOf(id).kinds;
for (const k of ['pick', 'shovel', 'axe', 'hoe']) {
  check(kinds(ENCH_FORTUNE).includes(k) && kinds(ENCH_SILK_TOUCH).includes(k), `fortune/silk applies to ${k}`);
}
check(kinds(ENCH_LOOTING).join() === 'sword,spear', 'looting applies to swords (第5波官方矛可附)');
for (const k of ['sword', 'pick', 'axe', 'shovel', 'hoe', 'shears', 'bow', 'helmet', 'chestplate', 'leggings', 'boots']) {
  check(kinds(ENCH_MENDING).includes(k), `mending applies to durable kind ${k}`);
}
check(ENCHANTS.reduce((a, d) => a + d.weight, 0) === 136,
  'weight pool sums to 136（128 + 第16波 density5/breach2/windBurst1）');
check(TREASURE_ENCHANTS.has(ENCH_MENDING) && TREASURE_ENCHANTS.size === 5 && TREASURE_ENCHANTS.has(ENCH_BINDING) && TREASURE_ENCHANTS.has(ENCH_VANISHING)
  && TREASURE_ENCHANTS.has(35) && TREASURE_ENCHANTS.has(36),
  'treasure enchants: mending + 2 curses + swift sneak/soul speed (R12-E + 第5波官方校准，not receivable from the table)');
check(enchantsConflict(ENCH_FORTUNE, ENCH_SILK_TOUCH) && !enchantsConflict(ENCH_FORTUNE, ENCH_LOOTING)
  && !enchantsConflict(ENCH_FORTUNE, ENCH_FORTUNE), 'exclusive group: fortune <-> silk touch only');
check(ENCH_EXCLUSIVE_GROUPS.length === 7 && // R36 +激流组 / R79 +无限↔修补组
  ENCH_EXCLUSIVE_GROUPS[4].includes(33) /* ENCH_RIPTIDE */ && ENCH_EXCLUSIVE_GROUPS[0].includes(ENCH_FORTUNE)
  && ENCH_EXCLUSIVE_GROUPS[0].includes(ENCH_SILK_TOUCH)
  && ENCH_EXCLUSIVE_GROUPS[1].length === 4
  && ENCH_EXCLUSIVE_GROUPS[2].includes(ENCH_MULTISHOT) && ENCH_EXCLUSIVE_GROUPS[2].includes(ENCH_PIERCING)
  && ENCH_EXCLUSIVE_GROUPS[3].includes(ENCH_SHARPNESS) && ENCH_EXCLUSIVE_GROUPS[3].includes(ENCH_SMITE) && ENCH_EXCLUSIVE_GROUPS[3].includes(ENCH_BANE),
  'exclusive groups: fortune/silk + protection family + multishot/piercing (D89) + mace trio (第16波)');

/* —— 花费区间端点（Receivable enchantments 表；注入整数成本覆盖两端）—— */
check(enchantLevelForCost(ENCH_FORTUNE, 14) === 0 && enchantLevelForCost(ENCH_FORTUNE, 15) === 1
  && enchantLevelForCost(ENCH_FORTUNE, 23) === 1 && enchantLevelForCost(ENCH_FORTUNE, 24) === 2
  && enchantLevelForCost(ENCH_FORTUNE, 32) === 2 && enchantLevelForCost(ENCH_FORTUNE, 33) === 3
  && enchantLevelForCost(ENCH_FORTUNE, 83) === 3 && enchantLevelForCost(ENCH_FORTUNE, 84) === 0,
  'fortune cost bands 15-23 / 24-32 / 33-83 (wiki receivable table)');
check(enchantLevelForCost(ENCH_SILK_TOUCH, 14) === 0 && enchantLevelForCost(ENCH_SILK_TOUCH, 15) === 1
  && enchantLevelForCost(ENCH_SILK_TOUCH, 65) === 1 && enchantLevelForCost(ENCH_SILK_TOUCH, 66) === 0,
  'silk touch cost band 15-65');
check(enchantLevelForCost(ENCH_LOOTING, 15) === 1 && enchantLevelForCost(ENCH_LOOTING, 33) === 3
  && enchantLevelForCost(ENCH_LOOTING, 83) === 3 && enchantLevelForCost(ENCH_LOOTING, 84) === 0,
  'looting cost bands match fortune bands');
check(enchantLevelForCost(ENCH_MENDING, 25) === 1 && enchantLevelForCost(ENCH_MENDING, 75) === 1,
  'mending registered with vanilla base cost 25-75 (Enchanting/Levels, for grindstone XP)');
check(minModifiedEnchantLevel(ENCH_FORTUNE, 3) === 33 && minModifiedEnchantLevel(ENCH_SILK_TOUCH, 1) === 15
  && minModifiedEnchantLevel(ENCH_LOOTING, 3) === 33 && minModifiedEnchantLevel(ENCH_MENDING, 1) === 25,
  'min modified enchant levels (grindstone xp base) for the new enchants');

/* —— 书的附魔能力（官方 Enchantability：Book = 1）—— */
check(enchantabilityOf(B.IT_BOOK) === 1 && isEnchantable(B.IT_BOOK), 'book enchantability is 1');
check(!isEnchantable(B.IT_ENCH_BOOK), 'enchanted books cannot be re-enchanted in the table');
check(applicableEnchants(B.IT_BOOK).some(d => d.id === ENCH_FORTUNE)
  && applicableEnchants(B.IT_BOOK).some(d => d.id === ENCH_SILK_TOUCH)
  && applicableEnchants(B.IT_BOOK).some(d => d.id === ENCH_LOOTING)
  && applicableEnchants(B.IT_BOOK).some(d => d.id === ENCH_MENDING),
  'books can carry every enchantment (official #enchantable/book)');

/* ============================================================
   2. 时运端点（random 注入两端；fortuneProbe = blockLoot + [ENCH_FORTUNE, L]）
============================================================ */
check(first(fortuneProbe(B.COAL_ORE, 0))!.type === B.IT_COAL && first(fortuneProbe(B.COAL_ORE, 0))!.count === 1,
  'coal base drop is 1 coal');
check(first(fortuneProbe(B.COAL_ORE, 1, () => 0.999))!.count === 2, 'coal fortune I upper endpoint x2 (1/3 chance)');
check(first(fortuneProbe(B.COAL_ORE, 1, () => 0))!.count === 1, 'coal fortune I lower endpoint x1');
check(first(fortuneProbe(B.COAL_ORE, 3, () => 0.999))!.count === 4, 'coal fortune III upper endpoint x4');
check(first(fortuneProbe(B.DIAMOND_ORE, 0))!.count === 1, 'diamond base drop is 1');
check(first(fortuneProbe(B.DIAMOND_ORE, 3, () => 0.999))!.count === 4, 'diamond fortune III x4 = level+1 endpoint');
check(first(fortuneProbe(B.DIAMOND_ORE, 2, () => 0.999))!.count === 3, 'diamond fortune II x3 endpoint');
check(first(fortuneProbe(B.EMERALD_ORE, 3, () => 0.999))!.count === 4, 'emerald fortune III x4 endpoint');
check(first(blockLoot(B.LAPIS_ORE, { kind: 'pick', tier: 2 }, () => 0.999))!.count === 9,
  'lapis base upper bound 9 (4-9 official)');
check(first(fortuneProbe(B.LAPIS_ORE, 1, () => 0.999))!.count === 18, 'lapis fortune I upper endpoint 9x2');
check(first(fortuneProbe(B.LAPIS_ORE, 1, () => 0))!.count === 4, 'lapis fortune I lower endpoint 4x1');
check(first(fortuneProbe(B.COPPER_ORE, 1, () => 0.999))!.count === 10, 'copper fortune I upper endpoint 5x2');
check(first(fortuneProbe(B.COPPER_ORE, 0, () => 0))!.count === 2, 'copper base lower bound 2 (random injected)');
check(first(fortuneProbe(B.IRON_ORE, 3, () => 0.999))!.type === B.IT_RAW_IRON
  && first(fortuneProbe(B.IRON_ORE, 3, () => 0.999))!.count === 1,
  'raw iron is unaffected by fortune (official)');
check(first(fortuneProbe(B.GOLD_ORE, 3, () => 0.999))!.count === 1, 'raw gold is unaffected by fortune');

/* —— 沙砾燧石：10% → 1/7 → 1/4 → 100% —— */
check(first(fortuneProbe(B.GRAVEL, 0, () => 0.09))!.type === B.IT_FLINT, 'gravel base flint below 10%');
check(first(fortuneProbe(B.GRAVEL, 0, () => 0.11))!.type === B.GRAVEL, 'gravel base gravel above 10%');
check(first(fortuneProbe(B.GRAVEL, 1, () => 0.14))!.type === B.IT_FLINT
  && first(fortuneProbe(B.GRAVEL, 1, () => 0.15))!.type === B.GRAVEL,
  'gravel fortune I flint chance 1/7');
check(first(fortuneProbe(B.GRAVEL, 2, () => 0.24))!.type === B.IT_FLINT
  && first(fortuneProbe(B.GRAVEL, 2, () => 0.26))!.type === B.GRAVEL,
  'gravel fortune II flint chance 1/4');
check(first(fortuneProbe(B.GRAVEL, 3, () => 0.999))!.type === B.IT_FLINT, 'gravel fortune III always flint');

/* —— 矮草种子：(L+1) 次 1/8 判定（均值 0.125/0.25/0.375/0.5）—— */
check(first(fortuneProbe(B.TALL_GRASS, 0, () => 0))!.type === B.IT_SEEDS
  && first(fortuneProbe(B.TALL_GRASS, 0, () => 0))!.count === 1, 'tall grass base: one seed roll at 1/8');
check(fortuneProbe(B.TALL_GRASS, 0, () => 0.999).length === 0, 'tall grass base can drop nothing');
check(first(fortuneProbe(B.TALL_GRASS, 3, () => 0))!.count === 4, 'tall grass fortune III max 4 seeds');
check(fortuneProbe(B.TALL_GRASS, 3, () => 0.999).length === 0, 'tall grass fortune III keeps 1/8 per-roll gate');

/* —— 小麦种子：官方 1 + Binomial(3+L, 4/7)；L=0 保持项目既有均匀 1–4 —— */
check(first(blockLoot(B.WHEAT, null, () => 0.999, undefined))!.type === B.IT_WHEAT
  && blockLoot(B.WHEAT, null, () => 0.999, undefined)![1].count === 4,
  'wheat without fortune keeps legacy 1-4 seeds');
check(blockLoot(B.WHEAT, null, () => 0, [ENCH_FORTUNE, 3])![1].count === 7,
  'wheat fortune III max 7 seeds (1 + 6 successes at 4/7)');
check(blockLoot(B.WHEAT, null, () => 0, [ENCH_FORTUNE, 1])![1].count === 5,
  'wheat fortune I max 5 seeds (1 + 4 successes)');
check(blockLoot(B.WHEAT, null, () => 0.999, [ENCH_FORTUNE, 3])![1].count === 1,
  'wheat fortune III min 1 seed (all binomial rolls miss)');
check(blockLoot(B.WHEAT_S0, null, () => 0, [ENCH_FORTUNE, 3])![0].count === 1,
  'immature wheat ignores fortune (drops 1 seed)');
check(blockLoot(B.CARROT_S7, null, () => 0, [ENCH_FORTUNE, 3])![0].count === 5
  && blockLoot(B.CARROT_S7, null, () => 0.999, [ENCH_FORTUNE, 3])![0].count === 8,
  'carrot fortune III: base binomial x ore_drops multiplier (official)');

/* ============================================================
   3. 精准采集清单（矿石掉自身 / 玻璃 / 冰 / 树叶 / 书架 / 荧石 / 石头 / 沙砾 / 雪块 / 耕地→泥土）
============================================================ */
check(first(silkProbe(B.COAL_ORE))!.type === B.COAL_ORE, 'silk: coal ore drops itself');
check(first(silkProbe(B.IRON_ORE))!.type === B.IRON_ORE, 'silk: iron ore drops itself');
check(first(silkProbe(B.LAPIS_ORE))!.type === B.LAPIS_ORE, 'silk: lapis ore drops itself');
check(first(silkProbe(B.DIAMOND_ORE))!.type === B.DIAMOND_ORE, 'silk: diamond ore drops itself');
check(blockLoot(B.GLASS, null, Math.random).length === 0 && first(silkProbe(B.GLASS))!.type === B.GLASS,
  'silk: glass drops itself (shatters without silk)');
check(blockLoot(B.ICE, null, Math.random).length === 0 && first(silkProbe(B.ICE))!.type === B.ICE,
  'silk: ice drops itself');
check(first(silkProbe(B.LEAVES))!.type === B.LEAVES, 'silk: leaves drop themselves');
check(first(blockLoot(B.BOOKSHELF, null, Math.random))!.type === B.IT_BOOK
  && first(silkProbe(B.BOOKSHELF))!.type === B.BOOKSHELF, 'silk: bookshelf drops itself (3 books without)');
check(first(blockLoot(B.GLOWSTONE, null, () => 0.999))!.type === B.IT_GLOWSTONE_DUST
  && first(silkProbe(B.GLOWSTONE))!.type === B.GLOWSTONE, 'silk: glowstone drops the block (2-4 dust without)');
check(first(blockLoot(B.STONE, { kind: 'pick', tier: 1 }))!.type === B.COBBLE
  && first(silkProbe(B.STONE))!.type === B.STONE, 'silk: stone drops stone instead of cobblestone');
check(first(silkProbe(B.GRAVEL, () => 0))!.type === B.GRAVEL, 'silk: gravel never drops flint');
check(first(silkProbe(B.SNOW))!.type === B.SNOW, 'silk: snow block drops itself');
for (let stage = 0; stage <= 7; stage++) {
  check(first(silkProbe(B.farmlandOf(stage)))!.type === B.DIRT, `silk: farmland stage ${stage} drops dirt`);
}
check(first(blockLoot(B.COAL_ORE, { kind: 'pick', tier: 3 }, () => 0.999, [ENCH_SILK_TOUCH, 1, ENCH_FORTUNE, 3]))!.type === B.COAL_ORE
  && blockLoot(B.COAL_ORE, { kind: 'pick', tier: 3 }, () => 0.999, [ENCH_SILK_TOUCH, 1, ENCH_FORTUNE, 3]).length === 1,
  'silk beats fortune when both present (official precedence, double safety)');
check(blockLoot(B.DIAMOND_ORE, { kind: 'pick', tier: 1 }, Math.random, [ENCH_SILK_TOUCH, 1]).length === 0,
  'silk touch does not bypass harvest tier (diamond ore needs iron pick)');

/* ============================================================
   4. 互斥：rollOffers 不产生时运+精准双条（种子化扫描），宝藏级不出现
============================================================ */
{
  let offers = 0, conflictPairs = 0, treasureOffers = 0, multiEnchantBooks = 0;
  for (const type of [B.IT_PICK_D, B.IT_SWORD_I, B.IT_BOOK]) {
    for (let power = 0; power <= 15; power++) {
      for (let i = 0; i < 40; i++) {
        for (const off of rollOffers(type, power, mulberry32(power * 1000 + i + (type << 8)))) {
          offers++;
          const ids = off.enchants.map(e => e.id);
          if (ids.includes(ENCH_FORTUNE) && ids.includes(ENCH_SILK_TOUCH)) conflictPairs++;
          if (ids.includes(ENCH_MENDING)) treasureOffers++;
          if (type === B.IT_BOOK && off.enchants.length > 1) multiEnchantBooks++;
        }
      }
    }
  }
  check(offers > 1000, `mutual exclusion scan ran (${offers} offers generated)`);
  check(conflictPairs === 0, 'no offer contains both fortune and silk touch');
  check(treasureOffers === 0, 'treasure enchantments are never offered by the table');
  check(multiEnchantBooks === 0, 'books receive at most one enchantment per offer (official)');
  const seeded = rollOffers(B.IT_BOOK, 15, mulberry32(20261026));
  check(seeded[2].enchants.length === 1, 'book at full bookshelf power always gets exactly one enchantment (slot 2)');
  check(seeded[2].enchants[0].level >= 1, 'book enchantment level is at least I');
}

/* ============================================================
   5. 抢夺端点（lootingProbe = mobDrops(..., level)；0/1/2/3 级）
============================================================ */
check(lootingProbe('zombie', 0, () => 0).length === 0, 'zombie L0 can drop nothing');
check(first(lootingProbe('zombie', 0, () => 0.999))!.count === 2, 'zombie flesh 0-2 base');
check(first(lootingProbe('zombie', 1, () => 0.999))!.count === 3, 'zombie flesh L1 max 3');
check(first(lootingProbe('zombie', 2, () => 0.999))!.count === 4, 'zombie flesh L2 max 4');
check(first(lootingProbe('zombie', 3, () => 0.999))!.count === 5, 'zombie flesh L3 max 5 (cap)');
check(first(lootingProbe('zombie', 7, () => 0.999))!.count === 5, 'looting clamps above III (official cap)');
const skel = lootingProbe('skeleton', 3, () => 0.999);
check(skel.length === 2 && skel[0].type === B.IT_BONE && skel[0].count === 5
  && skel[1].type === B.IT_ARROW && skel[1].count === 5, 'skeleton L3: 0-5 bones + 0-5 arrows');
const cowL3 = lootingProbe('cow', 3, () => 0.999);
check(cowL3[0].type === B.IT_BEEF_RAW && cowL3[0].count === 6 && cowL3[1].type === B.IT_LEATHER
  && cowL3[1].count === 5, 'cow L3: beef 1-6, leather 0-5');
check(lootingProbe('cow', 3, () => 0).length === 1, 'cow L3 lower bound: 1 beef, 0 leather (skipped)');
check(first(lootingProbe('pig', 3, () => 0.999))!.count === 6, 'pig L3 porkchop 1-6');
const chick = lootingProbe('chicken', 3, () => 0.999);
check(chick[0].type === B.IT_CHICKEN_RAW && chick[0].count === 4 && chick[1].type === B.IT_FEATHER
  && chick[1].count === 5, 'chicken L3: raw chicken 1-4, feather 0-5');
check(first(lootingProbe('chicken', 0, () => 0))!.type === B.IT_CHICKEN_RAW
  && lootingProbe('chicken', 0, () => 0).length === 1, 'chicken L0 lower bound: 1 raw chicken only');
const sheepL3 = lootingProbe('sheep', 3, () => 0.999);
check(sheepL3.some(d => d.type === B.IT_MUTTON_RAW && d.count === 5)
  && sheepL3.some(d => d.type === B.WOOL_WHITE && d.count === 1), 'sheep L3: mutton 1-5, wool unaffected by looting');
const burnCow = mobDrops('cow', () => 0.999, true, false, 3);
check(burnCow.some(d => d.type === B.IT_STEAK && d.count === 6)
  && burnCow.every(d => d.type === B.IT_STEAK || d.type === B.IT_LEATHER),
  'burned cow drops steak (looting III max = 6 under constant random; leather also boosted to 5)');

/* ============================================================
   6. 经验修补（registerMendingSource 注入桩；armor 走真实模块；只修带该附魔的物品）
============================================================ */
{
  const maxPick = B.durabilityFor(B.IT_PICK_I);
  const mend = [ENCH_MENDING, 1];
  const hotbar: Array<{ type: number; count: number; dur?: number; ench?: number[] } | null> = [
    stack(B.IT_PICK_I, 10, mend), stack(B.IT_SWORD_I, 20, mend), null, null, null, null, null, null, null,
  ];
  registerMendingSource('contracts', { slots: () => hotbar });
  setXpTotal(0);
  check(addXp(3) === 0, 'mending consumes all xp while the tool is damaged (nothing to the player)');
  check(hotbar[0]!.dur === 16, `repair rate 2 durability per xp point (10 + 3x2 = 16 of ${maxPick})`);
  check((M as { xpTotal: number }).xpTotal === 0, 'no xp reaches the player while mending is not full');
  check(addXp(100) === 0 && hotbar[0]!.dur === 216,
    'one repair per xp intake: 16 + min(234, 200) = 216, rest consumed');
  check(addXp(100) === 83 && hotbar[0]!.dur === maxPick,
    'overflow xp goes to the player after the tool is full (100 - 34/2 = 83)');
  check(hotbar[1]!.dur === 20, 'only one damaged item is repaired per intake (official)');
  // 修复顺序：注册源内按数组顺序（快捷栏选中格在前）
  hotbar[0] = null;
  check(addXp(2) === 0 && hotbar[1]!.dur === 24, 'next damaged item in scan order is repaired');
  // 小数经验：亚点级走累加器，不泄漏给玩家
  const before = (M as { xpTotal: number }).xpTotal;
  addXp(0.9); addXp(0.7);
  check(hotbar[1]!.dur === 26 && (M as { xpTotal: number }).xpTotal === before,
    'fractional xp repairs floor(points*2) durability, sub-point remainder stays in the accumulator');
  // 不带经验修补附魔的受损物品不重定向（官方：只修带该附魔的物品）
  hotbar[1] = stack(B.IT_SWORD_I, undefined, mend); // 满耐久：退出扫描
  const plainTool = stack(B.IT_SHOVEL_I, 5);
  hotbar[2] = plainTool;
  const before2 = (M as { xpTotal: number }).xpTotal;
  check(addXp(4) === 4 && plainTool.dur === 5 && hotbar[1]!.dur === undefined,
    'a damaged tool without the mending enchant is never repaired by xp');
  setXpTotal(before2);
  hotbar[2] = null;
  // 装备槽：armor.ts 真实模块（注册源为空数组时不拦截）
  registerMendingSource('contracts', { slots: () => [] });
  armorSlots[1] = stack(B.IT_CHESTPLATE, 100, mend);
  setXpTotal(0);
  check(addXp(10) === 0 && armorSlots[1]!.dur === 120, 'equipped armor is repaired when the hotbar has nothing damaged');
  armorSlots[1] = null;
  setXpTotal(before);
  // 创造模式：不入账也不修补
  hotbar[0] = stack(B.IT_PICK_I, 10, mend);
  _setCreative(true);
  check(addXp(50) === 0 && hotbar[0]!.dur === 10, 'creative mode gains no xp and mends nothing');
  _setCreative(false);
  hotbar[0] = null;
}

/* ============================================================
   7. 书 → 附魔书（附魔台产物的纯转换）
============================================================ */
{
  const book = stack(B.IT_BOOK, undefined, [ENCH_FORTUNE, 3]);
  book.count = 3;
  check(materializeEnchantedBook(book), 'enchanted book conversion applies');
  check(book.type === B.IT_ENCH_BOOK && book.count === 1 && book.ench![0] === ENCH_FORTUNE,
    'book becomes IT_ENCH_BOOK with maxStack 1, keeping the enchantment');
  const plain = { type: B.IT_BOOK, count: 2 };
  check(!materializeEnchantedBook(plain) && plain.type === B.IT_BOOK,
    'a book without enchantments is untouched');
}

/* ============================================================
   8. 铁砧应用附魔书（花费 = 结果等级 × from-book 乘数；书消耗；同名取高/同级+1）
============================================================ */
check(ANVIL_COST_MULTIPLIER.get(ENCH_FORTUNE) === 4 && ANVIL_COST_MULTIPLIER.get(ENCH_SILK_TOUCH) === 8
  && ANVIL_COST_MULTIPLIER.get(ENCH_LOOTING) === 4 && ANVIL_COST_MULTIPLIER.get(ENCH_MENDING) === 4,
  'from-item multipliers: fortune 4 / silk 8 / looting 4 / mending 4 (wiki anvil table)');
check(ANVIL_BOOK_COST_MULTIPLIER.get(ENCH_FORTUNE) === 2 && ANVIL_BOOK_COST_MULTIPLIER.get(ENCH_SILK_TOUCH) === 4
  && ANVIL_BOOK_COST_MULTIPLIER.get(ENCH_LOOTING) === 2 && ANVIL_BOOK_COST_MULTIPLIER.get(ENCH_MENDING) === 2
  && ANVIL_BOOK_COST_MULTIPLIER.get(ENCH_UNBREAKING) === 1,
  'from-book multipliers are the discounted column of the wiki anvil table');
check(anvilBookEnchantCost(ENCH_FORTUNE, 3) === 6, 'book enchant cost = level x from-book multiplier');

{
  const pickMax = B.durabilityFor(B.IT_PICK_I);
  // 同级 → +1（官方铁砧对书/工具同一套同 id 合并）
  const p1 = anvilEnchantedBookPlan(stack(B.IT_PICK_I, 123, [ENCH_EFFICIENCY, 3]), stack(B.IT_ENCH_BOOK, undefined, [ENCH_EFFICIENCY, 3]));
  check(!!p1 && !p1.tooExpensive && p1.result.ench[0] === ENCH_EFFICIENCY && p1.result.ench[1] === 4,
    'equal-level book upgrades the tool by one level');
  check(!!p1 && !p1.tooExpensive && p1.result.dur === 123, 'book application keeps the tool durability and has no repair fee');
  check(!!p1 && !p1.tooExpensive && p1.cost === 4, 'efficiency IV from a book costs 4 levels (4 x book multiplier 1)');
  // 异级 → 取高
  const p2 = anvilEnchantedBookPlan(stack(B.IT_PICK_I, 200, [ENCH_FORTUNE, 2]), stack(B.IT_ENCH_BOOK, undefined, [ENCH_FORTUNE, 3]));
  check(!!p2 && !p2.tooExpensive && p2.result.ench[0] === ENCH_FORTUNE && p2.result.ench[1] === 3 && p2.cost === 6,
    'higher-level book wins; fortune III from a book costs 6 (3 x 2)');
  // 与物品 kind 不兼容的条目丢失
  const p3 = anvilEnchantedBookPlan(stack(B.IT_SWORD_I, 200), stack(B.IT_ENCH_BOOK, undefined, [ENCH_LOOTING, 3, ENCH_FORTUNE, 3]));
  check(!!p3 && !p3.tooExpensive && p3.result.ench.length === 2 && p3.result.ench[0] === ENCH_LOOTING
    && p3.result.ench[1] === 3 && p3.cost === 6, 'sword takes looting III from the book; fortune is unusable and lost');
  // 互斥：目标有时运时书上的精准被忽略
  const p4 = anvilEnchantedBookPlan(stack(B.IT_PICK_I, 200, [ENCH_FORTUNE, 3]), stack(B.IT_ENCH_BOOK, undefined, [ENCH_SILK_TOUCH, 1]));
  check(p4 === null, 'silk touch book on a fortune tool transfers nothing (official red X)');
  // 经验修补经书转移到工具
  const p5 = anvilEnchantedBookPlan(stack(B.IT_PICK_I, 100), stack(B.IT_ENCH_BOOK, undefined, [ENCH_MENDING, 1]));
  check(!!p5 && !p5.tooExpensive && p5.result.ench[0] === ENCH_MENDING && p5.result.ench[1] === 1 && p5.cost === 2,
    'mending transfers via book at 2 levels (book multiplier)');
  const p6 = anvilEnchantedBookPlan(stack(B.IT_PICK_I, 100, [ENCH_MENDING, 1]), stack(B.IT_ENCH_BOOK, undefined, [ENCH_MENDING, 1]));
  check(!!p6 && !p6.tooExpensive && p6.result.ench[1] === 1 && p6.cost === 2,
    'same-level maxed mending stays but is still charged (official Java)');
  // 过于昂贵：prior work penalty 注入跨过 39 级上限
  const p7 = anvilEnchantedBookPlan(stack(B.IT_PICK_D, 100), stack(B.IT_ENCH_BOOK, undefined, [ENCH_EFFICIENCY, 5]), 35);
  check(!!p7 && p7.tooExpensive && p7.cost === 40, 'prior work penalty pushes the cost past 39 (Too Expensive!)');
  // 同一合并走 from-item 乘数（两件同类工具合并，不是书）
  const m1 = anvilMergeEnchants([ENCH_FORTUNE, 2], [ENCH_FORTUNE, 3], B.IT_PICK_I);
  const m2 = anvilMergeEnchants([ENCH_FORTUNE, 2], [ENCH_FORTUNE, 3], B.IT_PICK_I, true);
  check(m1.cost === 12 && m2.cost === 6, 'same-item merge uses the from-item multiplier, book path the discounted one');
  // 无操作路径：只放书 / 普通书 / 无附魔书 / 书在目标格
  check(anvilEnchantedBookPlan(null, stack(B.IT_ENCH_BOOK, undefined, [ENCH_FORTUNE, 1])) === null, 'no target: no plan');
  check(anvilEnchantedBookPlan(stack(B.IT_PICK_I, 100), null) === null, 'no book: no plan');
  check(anvilEnchantedBookPlan(stack(B.IT_PICK_I, 100), stack(B.IT_BOOK, 1)) === null, 'plain book is not a sacrifice');
  check(anvilEnchantedBookPlan(stack(B.IT_ENCH_BOOK, undefined, [ENCH_FORTUNE, 1]), stack(B.IT_PICK_I, 100)) === null,
    'enchanted book in the target slot is not supported (boundary)');
  check(anvilEnchantedBookPlan(stack(B.IT_BOOK, undefined), enchBook([ENCH_FORTUNE, 1])) === null,
    'book + book merge is out of scope (no durability target)');
  check(pickMax > 0, 'sanity: iron pick has durability');
}

/* ============================================================
   9. 既有契约的向后兼容抽查（3 参 blockLoot / 4 参 mobDrops 行为不变）
============================================================ */
check(first(blockLoot(B.STONE, { kind: 'pick', tier: 1 }))!.type === B.COBBLE, 'stone still drops cobblestone');
check(first(blockLoot(B.COAL_ORE, { kind: 'pick', tier: 1 }))!.count === 1, 'coal still drops 1 without enchants');
check(blockLoot(B.GLASS).length === 0, 'glass still shatters without silk touch');
check(mobDrops('cow', () => 0, true)[0].type === B.IT_STEAK, 'burned cow still drops steak');
check(mobDrops('villager', () => 0.5).length === 0, 'villager still drops nothing');
check(!canHarvest(B.DIAMOND_ORE, { kind: 'pick', tier: 2 }), 'harvest tiers unchanged');

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
console.log(JSON.stringify({ checks, status: 'PASS' }));
