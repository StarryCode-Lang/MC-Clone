/* 契约测试：第18波「村民经济、袭击与进度体系」—— node 直跑。
 *
 * 覆盖：
 *   1. 盔甲匠之外的经济数值（PRICE_MULTIPLIER / GEAR、tradePrice 声望/英雄加法公式）
 *   2. 声望与八卦（gossip.ts）：5 类增量/上限/衰减/传播/序列化
 *   3. 村民繁殖/治愈/流浪商人/铁傀儡纯规则（village_rules.ts）
 *   4. 进度树（advancements.ts）：全成就覆盖、父链、两步可见性、分页进度
 *   5. 分类统计（stats.ts）：方块/物品/生物分项 + 落档往返
 *   6. 劫掠兽 / 村庄英雄（mobrules.ts）
 *   7. 不祥旗帜物品注册（blocks.ts）
 *
 * 运行方式同 trading.ts：rolldown 打包 + 浏览器全局桩（config.ts 顶层访问 location）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'village_economy_entry.ts');
writeFileSync(entryPath, `export * from '../../src/gossip';
export * from '../../src/village_rules';
export * from '../../src/advancements';
export * from '../../src/stats';
export * from '../../src/mobrules';
export { ACHIEVEMENTS, unlocked, resetAchievements } from '../../src/achievements';
export { ITEMS, IT_OMINOUS_BANNER, IT_BREAD, IT_CARROT, IT_EMERALD, IT_SADDLE, IT_FLESH, STONE } from '../../src/blocks';
export { tradePrice, PRICE_MULTIPLIER, PRICE_MULTIPLIER_GEAR, PROFESSIONS } from '../../src/trading_rules';
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, style: {}, classList: { add() {}, remove() {}, toggle() {} },
  setAttribute() {}, getContext: () => ({ clearRect() {}, setTransform() {}, drawImage() {}, fillRect() {}, fillText() {} }), width: 0, height: 0, textContent: '' });
globalThis.document = { getElementById: () => null, createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null };
`;

const STUB_SOURCE: Record<string, string> = {
  inventory: 'export const slots = []; export function updateHotbar() {} export function updateHeld() {}',
  input: 'export function _setMouseL() {} export function _setMouseR() {} export function releaseGameInput() {}',
  player: 'export const keys = {};',
  savedata: 'export function markSaveDirty() {}',
  creative: 'export function iconFor() { return { width: 16, height: 16 }; } export function showToast() {}',
  audio: 'export function playNoise() {}',
};
const STUB_NAMES = new Set(['./inventory', './input', './player', './savedata', './creative', './audio']);
const leafStubs = {
  name: 'village-economy-leaf-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !(importer.includes('/src/') || importer.includes(path.sep + 'src' + path.sep)) || !STUB_NAMES.has(source)) return null;
    return 'stub:' + source.slice(2);
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { village_economy: entryPath },
  platform: 'node',
  plugins: [leafStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'village_economy.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, unknown>;

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

const G = M as unknown as typeof import('../../src/gossip');
const V = M as unknown as typeof import('../../src/village_rules');
const A = M as unknown as typeof import('../../src/advancements');
const S = M as unknown as typeof import('../../src/stats');
const R = M as unknown as typeof import('../../src/mobrules');
const T = M as unknown as {
  tradePrice: (base: number, demand: number, discount?: number, mult?: number, reputation?: number) => number;
  PRICE_MULTIPLIER: number; PRICE_MULTIPLIER_GEAR: number; PROFESSIONS: readonly string[];
  ACHIEVEMENTS: ReadonlyArray<{ id: string }>; unlocked: Set<string>; resetAchievements: () => void;
  ITEMS: Record<number, { name: string; en?: string; kind: string; maxStack?: number }>;
  IT_OMINOUS_BANNER: number; IT_BREAD: number; IT_CARROT: number; IT_SADDLE: number; IT_FLESH: number;
};

/* —— 1. 交易经济公式 —— */
{
  check(T.PRICE_MULTIPLIER === 0.05 && T.PRICE_MULTIPLIER_GEAR === 0.2, 'price multipliers 0.05 / 0.2');
  check(T.PROFESSIONS.length === 13 && T.PROFESSIONS.includes('armorer'), '13 professions incl. armorer');
  check(T.tradePrice(20, 0, 0) === 20, 'no demand/discount keeps base');
  check(T.tradePrice(20, 10, 0, 0.05) === 30, 'demand 10 × 0.05 → 30');
  check(T.tradePrice(20, 10, 0, 0.2) === 60, 'gear multiplier 0.2 → 60');
  check(T.tradePrice(20, 0, 0, 0.2, 20) === 16, 'reputation +20 reduces by floor(0.2×20)=4');
  check(T.tradePrice(20, 0, 0, 0.2, -20) === 24, 'negative reputation raises price (Java)');
  check(T.tradePrice(20, 0, 0.3) === 14, 'hero I 30% → 14');
  check(T.tradePrice(20, 0, 0.425) === 12, 'hero III 42.5% → floor(8.5)=8 → 12');
  check(T.tradePrice(20, 0, 0.55) === 9, 'hero V 55% → 9');
  check(T.tradePrice(1, 0, 0.55) === 1, 'hero discount never below 1');
}

/* —— 2. 声望与八卦 —— */
{
  G.resetGossip();
  check(G.reputationOf(11) === 0, 'initial reputation 0');
  check(G.addGossip(11, 'trading', 1) === 4 && G.reputationOf(11) === 4, 'trading +4');
  for (let i = 0; i < 20; i++) G.addGossip(11, 'trading', 1);
  check(G.gossipValue(11, 'trading') === 25, 'trading capped at 25');
  G.decayGossip();
  check(G.gossipValue(11, 'trading') === 23, 'trading decays 2 per 20 min');
  G.addGossip(11, 'major_positive', 1);
  check(G.gossipValue(11, 'major_positive') === 20 && G.reputationOf(11) === 123, 'major positive +100 reputation');
  G.decayGossip();
  check(G.gossipValue(11, 'major_positive') === 20, 'major positive never decays');
  G.addGossip(11, 'minor_negative', 1);
  G.addGossip(11, 'major_negative', 1);
  check(G.reputationOf(11) === 21 + 100 - 25 - 125, 'negative gossip weights -1 / -5');
  G.shareGossip(11, 12);
  check(G.gossipValue(12, 'trading') === 1, 'share cost 20 → 21-20 = 1');
  check(G.gossipValue(12, 'major_positive') === 0, 'major positive is not shareable (share 100 > max 20)');
  check(G.reputationPriceDelta(20, 0.05, 20) === 1, 'reputation price delta floor(0.05×20)=1');
  check(G.reputationPriceDelta(20, 0.05, -20) === -1, 'negative reputation delta -1');
  const ser = G.serializeGossip();
  check(Array.isArray(ser) && ser.length === 2, 'serialize two seeds (gossip sharing created the second)');
  G.resetGossip();
  G.restoreGossip(ser);
  check(G.gossipSize() === 2 && G.gossipValue(11, 'major_positive') === 20, 'restore round trip');
  G.resetGossip();
  G.updateGossip(1199);
  check(G.gossipSize() === 0, 'no decay before 1200s');
  G.addGossip(21, 'minor_negative', 1);
  G.updateGossip(1200.5);
  check(G.gossipValue(21, 'minor_negative') === 5, 'decay 20 applied after 20 min');
  G.resetGossip();
}

/* —— 3. 村民繁殖 / 治愈 / 流浪商人 / 铁傀儡 —— */
{
  check(V.nutritionOf(T.IT_BREAD) === 4 && V.nutritionOf(T.IT_CARROT) === 1, 'nutrition bread 4 / carrot 1');
  let f = V.villagerFeed(8, T.IT_BREAD);
  check(f.points === 12 && f.willing, '8 + bread(4) reaches willing 12');
  f = V.villagerFeed(11, T.IT_CARROT);
  check(f.points === 12 && f.willing, '11 + carrot(1) reaches willing 12');
  f = V.villagerFeed(0, T.IT_BREAD);
  check(f.points === 4 && !f.willing, 'single bread is not enough');
  check(V.villagePopulationCap(6) === 6 && V.villagePopulationCap(1) === 2 && V.villagePopulationCap(99) === 10,
    'population cap = houses clamped 2..10');
  check(V.canVillageBreed(5, 6) && !V.canVillageBreed(6, 6), 'breeding stops at cap');
  check(V.cureSeconds(() => 0) === 180 && V.cureSeconds(() => 0.999999) === 300, 'cure 180..300s endpoints');
  check(V.TRADER_DESPAWN_SECONDS === 2400, 'wandering trader despawns after 40 min');
  check(V.traderShouldTurnInvisible(0) && !V.traderShouldTurnInvisible(6000) && V.traderShouldTurnInvisible(12000),
    'trader invisibility at night only');
  check(V.golemSpawnAllowed(5, false) && !V.golemSpawnAllowed(4, false) && !V.golemSpawnAllowed(5, true),
    'golem spawn requires pop>=5 and no nearby golem');
  check(V.VILLAGE_SPAWN_RULES.length === 1 && V.VILLAGE_SPAWN_RULES[0].type === 'zombie_villager'
    && V.VILLAGE_SPAWN_RULES[0].nightOnly, 'declarative village spawn rule for zombie villagers');
  const villagers = [
    { type: 'villager', home: { x: 10, z: 20 }, baby: false },
    { type: 'villager', home: { x: 10, z: 20 }, baby: true },
    { type: 'villager', home: { x: 10, z: 20 }, baby: false },
    { type: 'villager', home: { x: 99, z: 99 }, baby: false },
    { type: 'zombie_villager', home: { x: 10, z: 20 }, baby: false },
  ];
  check(V.countVillagePopulation(villagers, V.villageKeyOf({ x: 10, z: 20 })) === 2, 'population counts adults of that village only');
}

/* —— 4. 进度树 —— */
{
  check(A.ADVANCEMENT_TABS.length === 6, 'six advancement tabs');
  const tree = A.allAdvancements();
  check(tree.length === T.ACHIEVEMENTS.length, 'tree covers every achievement');
  check(new Set(tree.map(n => n.id)).size === tree.length, 'no duplicate advancement ids');
  const ids = new Set(tree.map(n => n.id));
  check(tree.every(n => n.parent === null || ids.has(n.parent)), 'every parent exists');
  check(tree.every(n => n.parent === null ? n.depth === 0 : n.depth === A.advancementNode(n.parent)!.depth + 1), 'depth = parent depth + 1');
  const total = tree.length;
  let tabSum = 0;
  for (const tab of A.ADVANCEMENT_TABS) tabSum += A.tabProgress(tab.id, new Set()).total;
  check(tabSum === total, 'tab totals sum to tree size');
  T.resetAchievements();
  check(A.advancementProgress(T.unlocked).done === 0, 'empty unlock progress 0');
  check(A.advancementVisible('takingInventory', T.unlocked), 'root visible when locked');
  const deep = tree.find(n => n.depth >= 2)!;
  check(!A.advancementVisible(deep.id, T.unlocked), 'depth>=2 hidden with nothing unlocked');
  T.unlocked.add(deep.parent!);
  check(A.advancementVisible(deep.id, T.unlocked), 'visible when parent unlocked');
  T.unlocked.clear();
  const grand = tree.find(n => n.depth >= 2)!;
  const gpParent = A.advancementNode(grand.id)!.parent!;
  const gpGrand = A.advancementNode(gpParent)!.parent!;
  T.unlocked.add(gpGrand);
  check(A.advancementVisible(grand.id, T.unlocked), 'visible when grandparent unlocked');
  T.resetAchievements();
  check(A.advancementNode('freeTheEnd')?.frame === 'goal' && A.advancementNode('theBeginning')?.frame === 'challenge',
    'goal/challenge frames');
}

/* —— 5. 分类统计 —— */
{
  S.resetStats();
  S.bumpMinedStat(3, 2);
  S.bumpPlacedStat(3, 1);
  S.bumpCraftedStat(5, 2);
  S.bumpKillStat('zombie', 1);
  S.bumpKillStat('zombie', 1);
  check(S.stats.mined === 2 && S.stats.placed === 1 && S.stats.crafted === 2 && S.stats.kills === 2, 'totals updated');
  const cat = S.statsCategories(3);
  check(cat.mined.length === 1 && cat.mined[0].key === 3 && cat.mined[0].count === 2, 'mined breakdown');
  check(cat.placed[0].key === 3 && cat.placed[0].count === 1, 'placed breakdown');
  check(cat.crafted[0].key === 5 && cat.crafted[0].count === 2, 'crafted breakdown');
  check(cat.kills[0].key === 'zombie' && cat.kills[0].count === 2, 'mob kill breakdown');
  const snap = S.snapshotStats();
  check(snap['b:3'] === 2 && snap['p:3'] === 1 && snap['c:5'] === 2 && snap['k:zombie'] === 2, 'flat category save keys');
  S.resetStats();
  S.restoreStats(snap);
  check(S.stats.mined === 2 && S.statsCategories(3).kills[0].key === 'zombie', 'stats round trip');
  S.resetStats();
}

/* —— 6. 劫掠兽 / 村庄英雄 —— */
{
  check(R.RAVAGER.health === 100 && R.RAVAGER.follow === 32 && R.RAVAGER.chargeKb === 5, 'ravager stats');
  check(R.ZOMBIE_VILLAGER.health === 20, 'zombie villager 20 HP');
  check(near(R.heroDiscount(1), 0.3) && near(R.heroDiscount(5), 0.55) && R.heroDiscount(0) === 0, 'hero discount 30..55%');
  const w3 = R.raidWaveComposition(2, 3);
  check(w3.includes('ravager'), 'raid wave 3 includes ravager');
  check(!R.raidWaveComposition(2, 1).includes('ravager'), 'wave 1 has no ravager');
  check(R.mobMeleeDamage('ravager', 2) === 12, 'ravager normal melee 12');
  check(R.mobDrops('ravager', () => 0).some(d => d.type === T.IT_SADDLE && d.count === 1), 'ravager always drops a saddle');
  check(R.mobDrops('zombie_villager', () => 0.5).some(d => d.type === T.IT_FLESH), 'zombie villager drops rotten flesh');
}

/* —— 7. 不祥旗帜物品 —— */
{
  const def = T.ITEMS[T.IT_OMINOUS_BANNER];
  check(!!def && def.name === '不祥旗帜' && def.en === 'Ominous Banner', 'ominous banner registered');
  check(def.kind === 'ominousBanner' && def.maxStack === 16, 'banner icon kind + stack 16');
}

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响结果 */ }
console.log(JSON.stringify({ checks, status: 'PASS' }));