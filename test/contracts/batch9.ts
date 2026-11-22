/* 契约测试：R9-F 变体生物 + 缓速箭（D267-268）—— node 直跑：node test/contracts/batch9.ts
 *
 * 覆盖（纯规则层；模型染色/生成池属浏览器侧，走 autotest）：
 *   1. mobDrops：husk 0–2 腐肉；stray 骨/箭各 0–2；drowned 0–2 腐肉 + 11%（+2%/级）铜锭
 *   2. mobMeleeDamage：husk/drowned 与僵尸同表（2.5/3/4.5）；stray 与骷髅同表（2/2/3）
 *   3. 缓速箭物品：TIPPED_OF_SPLASH 三档（普通/长效/IV），effects 与喷溅缓慢一致，kind tippedArrow
 *   4. 配方：箭 + 喷溅缓慢 → 缓慢药水箭（×8），总配方 144
 *
 * 运行方式：rolldown 打包为单文件 ESM 再 import（与 world3.ts 同构；无 DOM 依赖）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'batch9_entry.ts');
writeFileSync(entryPath, `
import { mobDrops, mobMeleeDamage } from '../../src/mobrules';
import { ENCHANTS, enchantDef, ENCH_THORNS, enchantLevelForCost } from '../../src/enchants';
export { ENCHANTS, enchantDef, ENCH_THORNS, enchantLevelForCost };
import { ITEMS, TIPPED_IDS, IT_TIPPED_SLOWNESS, IT_TIPPED_SLOWNESS_EXT, IT_TIPPED_SLOWNESS_IV,
  IT_FLESH, IT_BONE, IT_ARROW, IT_COPPER_INGOT, IT_REDSTONE, LINGER_OF_SPLASH,
  IT_LINGER_HEAL, IT_LINGER_SPEED, IT_LINGER_POISON, IT_SPLASH_HEAL, IT_SPLASH_POISON, IT_HONEY_BOTTLE } from '../../src/blocks';
export { mobDrops, mobMeleeDamage, ITEMS, TIPPED_IDS, IT_TIPPED_SLOWNESS, IT_TIPPED_SLOWNESS_EXT, IT_TIPPED_SLOWNESS_IV,
  IT_FLESH, IT_BONE, IT_ARROW, IT_COPPER_INGOT, IT_REDSTONE, LINGER_OF_SPLASH,
  IT_LINGER_HEAL, IT_LINGER_SPEED, IT_LINGER_POISON, IT_SPLASH_HEAL, IT_SPLASH_POISON, IT_HONEY_BOTTLE };
`);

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
  input: { batch9: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'batch9.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);
const { mobDrops, mobMeleeDamage, ITEMS, TIPPED_IDS, IT_TIPPED_SLOWNESS, IT_TIPPED_SLOWNESS_EXT,
  IT_TIPPED_SLOWNESS_IV, IT_FLESH, IT_BONE, IT_ARROW, IT_COPPER_INGOT, IT_REDSTONE,
  LINGER_OF_SPLASH, IT_LINGER_HEAL, IT_LINGER_SPEED, IT_LINGER_POISON, IT_SPLASH_HEAL, IT_SPLASH_POISON, IT_HONEY_BOTTLE,
  ENCHANTS, enchantDef, ENCH_THORNS, enchantLevelForCost } = M as {
  mobDrops: (type: string, random?: () => number, burned?: boolean, sheared?: boolean, looting?: number, color?: number) => Array<{ type: number; count: number }>;
  mobMeleeDamage: (type: string, diff?: number) => number;
  ITEMS: Record<number, { name: string; kind: string; effects?: Array<{ id: string; seconds: number; amp: number }> }>;
  TIPPED_IDS: Set<number>;
  IT_TIPPED_SLOWNESS: number; IT_TIPPED_SLOWNESS_EXT: number; IT_TIPPED_SLOWNESS_IV: number;
  IT_FLESH: number; IT_BONE: number; IT_ARROW: number; IT_COPPER_INGOT: number; IT_REDSTONE: number;
  LINGER_OF_SPLASH: ReadonlyArray<readonly [number, number]>;
  IT_LINGER_HEAL: number; IT_LINGER_SPEED: number; IT_LINGER_POISON: number; IT_SPLASH_HEAL: number; IT_SPLASH_POISON: number; IT_HONEY_BOTTLE: number;
  ENCHANTS: Array<{ id: number; max: number; weight: number; kinds: string[] }>;
  enchantDef: (id: number) => { id: number; key: string; max: number } | undefined;
  ENCH_THORNS: number;
  enchantLevelForCost: (id: number, cost: number) => number;
};

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }
const total = (drops: Array<{ type: number; count: number }>, t: number) => drops.filter(d => d.type === t).reduce((a, d) => a + d.count, 0);

// 1. 掉落表
check(total(mobDrops('husk', () => 0.999), IT_FLESH) === 2 && total(mobDrops('husk', () => 0), IT_FLESH) === 0,
  'husk drops 0-2 rotten flesh');
check(total(mobDrops('stray', () => 0.999), IT_BONE) === 2 && total(mobDrops('stray', () => 0.999), IT_ARROW) === 2
  && total(mobDrops('stray', () => 0), IT_BONE) === 0, 'stray drops 0-2 bone and arrow');
check(total(mobDrops('drowned', () => 0.999), IT_FLESH) === 2, 'drowned drops 0-2 rotten flesh');
check(total(mobDrops('drowned', () => 0.05), IT_FLESH) === 0 && total(mobDrops('drowned', () => 0.05), IT_COPPER_INGOT) === 1,
  'drowned copper at 5% roll (11% chance)');
check(total(mobDrops('drowned', () => 0.5), IT_COPPER_INGOT) === 0, 'drowned no copper at 50% roll');
{
  // 抢夺拓宽：0.15 掷 — 抢夺 0（11%）不出、抢夺 III（17%）出
  check(total(mobDrops('drowned', () => 0.15), IT_COPPER_INGOT) === 0
    && total(mobDrops('drowned', () => 0.15, false, false, 3), IT_COPPER_INGOT) === 1,
    'drowned copper chance widens with looting (11%+2%/lvl)');
}

// 2. 近战伤害表
check(mobMeleeDamage('guardian', 2) >= 4 && mobMeleeDamage('guardian', 3) === 6, 'guardian melee by difficulty (R10-B approx 3/4/6)');
check(total(mobDrops('guardian', () => 0.999), IT_COPPER_INGOT) === 2, 'guardian drops 0-2 copper (prismarine shard substitute)');
check(total(mobDrops('guardian', () => 0.999), IT_REDSTONE) === 1 && total(mobDrops('guardian', () => 0), IT_REDSTONE) === 0, 'guardian drops 0-1 redstone (crystal substitute)');
check(mobMeleeDamage('husk') === mobMeleeDamage('zombie'), 'husk melee equals zombie');
check(mobMeleeDamage('drowned') === mobMeleeDamage('zombie'), 'drowned melee equals zombie');
check(mobMeleeDamage('stray') === mobMeleeDamage('skeleton'), 'stray melee equals skeleton');

// 3. 缓速箭物品
for (const id of [IT_TIPPED_SLOWNESS, IT_TIPPED_SLOWNESS_EXT, IT_TIPPED_SLOWNESS_IV]) {
  check(ITEMS[id]?.kind === 'tippedArrow', `tipped slowness ${id} registered as tippedArrow`);
  check(ITEMS[id]?.effects?.[0]?.id === 'slowness', `tipped slowness ${id} carries slowness effect`);
  check(TIPPED_IDS.has(id), `tipped slowness ${id} in TIPPED_IDS (bow ammo)`);
}
check(ITEMS[IT_TIPPED_SLOWNESS_EXT]!.effects![0].seconds > ITEMS[IT_TIPPED_SLOWNESS]!.effects![0].seconds,
  'tipped slowness + lasts longer than base (mirrors splash)');

// 4. 配方与总数在 crafting_grid 契约（144 = 141 + 缓慢箭 ×3）；此处只验物品命名与存在
check(ITEMS[IT_TIPPED_SLOWNESS_EXT] !== undefined && ITEMS[IT_TIPPED_SLOWNESS_IV] !== undefined,
  'tipped slowness ext/iv items exist');
check(ITEMS[IT_TIPPED_SLOWNESS]?.name?.includes('缓慢') === true, 'tipped slowness item named 缓慢*箭');

// 4b. R10-F/G 狐狸与蜜蜂：狐狸无掉落；蜜蜂 0-1 蜂蜜瓶；蜂蜜瓶物品（food 6 / kind honeyBottle）
check(mobDrops('fox').length === 0, 'fox has no drops (official: none without held item)');
check(total(mobDrops('bee', () => 0.999), IT_HONEY_BOTTLE) === 1 && total(mobDrops('bee', () => 0), IT_HONEY_BOTTLE) === 0,
  'bee drops 0-1 honey bottle (boundary: official from beehive)');
check(ITEMS[IT_HONEY_BOTTLE]?.kind === 'honeyBottle' && ITEMS[IT_HONEY_BOTTLE]?.food === 6,
  'honey bottle: kind honeyBottle, food 6 (official Honey Bottle)');

// 5. R10-D 滞留药水：映射、kind lingering、效果继承（第6波补齐为 39 对：喷溅 + 龙息可酿造）
{
  check(LINGER_OF_SPLASH.length === 42, 'lingering: 42 splash pairs（第6波全量喷溅 + 第9波神龟药水三档 ↔ 滞留）');
  for (const [splash, linger] of LINGER_OF_SPLASH) {
    const sp = ITEMS[splash], li = ITEMS[linger];
    check(!!sp && !!li && typeof li.kind === 'string' && li.kind.startsWith('lingering'), `lingering ${linger} registered with lingering* kind`);
    check(li && sp && JSON.stringify(li.effects) === JSON.stringify(sp.effects) && li.col === sp.col,
      `lingering ${linger} inherits effects and color from splash`);
  }
  check(ITEMS[IT_LINGER_HEAL]?.name?.includes('滞留') === true, 'lingering heal named 滞留型治疗药水');
  check(ITEMS[IT_LINGER_SPEED] !== undefined && ITEMS[IT_LINGER_POISON] !== undefined, 'lingering speed/poison exist');
}

// 6. R10-E 荆棘：注册表、上限、护甲位、费用区间、不与保护互斥（官方 Thorns 无互斥）
{
  const t = enchantDef(ENCH_THORNS);
  check(!!t && t!.max === 3 && t!.kinds.length === 4, 'thorns: max III on 4 armor slots');
  check(ENCHANTS.some(e => e.id === ENCH_THORNS && e.weight === 1), 'thorns weight 1 (official)');
  check(enchantLevelForCost(ENCH_THORNS, 9) === 0 && enchantLevelForCost(ENCH_THORNS, 10) === 1
    && enchantLevelForCost(ENCH_THORNS, 30) >= 2 && enchantLevelForCost(ENCH_THORNS, 50) === 3,
    'thorns cost bands I 10-60 / II 30-80 / III 50-100');
  check(ITEMS[IT_LINGER_HEAL] !== undefined, 'sanity: lingering items still present');
}

console.log(`BATCH9 CONTRACTS PASS: ${checks} checks`);
