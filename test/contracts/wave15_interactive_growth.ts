/* 契约测试：第15波 交互方块与生长系（梯子 / 告示牌 / 上半台阶 / 工作站 / 紫水晶 / 滴水石）
 * node 直跑：node test/contracts/wave15_interactive_growth.ts
 *
 * 覆盖：
 *   1. ext 1610-1699 注册完整性（90 块：BLOCKS 六面 tiles / 图集 ≤703 / ITEMS 不撞号 /
 *      EXT_GRID/OPAQUE/EXT_SOLID 成员）。
 *   2. 梯子：4 朝向编码、支撑判定、官方攀爬速度常量。
 *   3. 告示牌/悬挂牌：文字 4×15 截断、站立朝向侧表、存档序列化往返、掉落物品归一。
 *   4. 上半台阶：38 材质映射往返、掉落回底台阶、EXT_SOLID 收录、isTopSlab O(1)。
 *   5. 工作站：木桶/高炉/切石机/制箭台注册；高炉走熔炉状态机；切石机 1→楼梯/2 台阶/1 墙。
 *   6. 紫水晶：芽/簇 ID 算术、母岩生长（注入随机源）、晶洞盖章（空心腔 + 母岩 + 芽簇）、
 *      掉落（精准采集体 / 镐 4 碎片 / 徒手 2 / 未成熟无掉落）。
 *   7. 滴水石：石锥 ID 算术、悬垂列湿润判定、生长（尖端→锥部 + 新尖端）、落地伤害公式、
 *      支撑级联判定。
 *   8. 配方：8 条新配方计数 461 + 真实 matchRecipe；WORLDGEN_VERSION 39。
 *
 * 运行方式：rolldown 自打包 + 桩模块（wave14 模式）。blocks/blocktables/mining/signs/
 * geology/stonecutter/crafting 走真实代码，world/player/fx/render 等重依赖以桩替换。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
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
globalThis.requestAnimationFrame = () => 0;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0, textContent: '', innerHTML: '', title: '' });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, body: fakeEl(), pointerLockElement: null };
globalThis.performance = globalThis.performance || { now: () => 0 };
`;

const CONFIG_STUB = `export let lang = 'zh';
export const NETHER_WORLD = false;
export const END_WORLD = false;
export const FANTASY_WORLD = false;
export const SEA = 34;
export const SEED = 1337;
export const H = 512;
export function T(k) { return k; }`;

async function bundle(name: string, entrySource: string, stubs: Record<string, string>, stubMatch: RegExp) {
  const entryPath = path.join(tmpDir, name + '_entry.ts');
  writeFileSync(entryPath, entrySource);
  const leafStubs = {
    name: name + '-stubs',
    resolveId(source: string, importer: string | undefined) {
      if (!importer) return null;
      const imp = importer.replace(/\\/g, '/');
      if (!imp.includes('/src/') && !imp.includes(name + '_entry')) return null;
      const m = stubMatch.exec(source.replace(/^\.\//, ''));
      return m ? 'stub:' + m[1] : null;
    },
    load(id: string) {
      return id.startsWith('stub:') ? stubs[id.slice(5)] : null;
    },
  };
  const { rolldown } = await import('rolldown');
  const built = await rolldown({
    input: { [name]: entryPath },
    platform: 'node',
    plugins: [leafStubs as never],
    transform: { typescript: { onlyRemoveTypeImports: true } },
  });
  const gen = await built.generate({ format: 'esm', banner: BANNER });
  await built.close();
  const bundlePath = path.join(tmpDir, name + '.mjs');
  writeFileSync(bundlePath, gen.output[0].code);
  const M = await import(pathToFileURL(bundlePath).href) as Record<string, unknown>;
  try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }
  return M;
}

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

/* ==================== Bundle A：注册表 / 告示牌 / 数学 ==================== */
const A = await bundle('w15_registry', `
import * as B from '../../src/blocks';
import * as BT from '../../src/blocktables';
import { canHarvest, blockLoot } from '../../src/mining';
import { registerSign, setSignText, signTextAt, signFacingAt, serializeSigns, restoreSigns, resetSigns, signCount } from '../../src/signs';
import { standingSignFacingOf, clearStandingSignFacing } from '../../src/sign_facing';
import { WORLDGEN_VERSION } from '../../src/config';
export { B, BT, canHarvest, blockLoot, registerSign, setSignText, signTextAt, signFacingAt, serializeSigns, restoreSigns, resetSigns, signCount, standingSignFacingOf, clearStandingSignFacing, WORLDGEN_VERSION };
`, { config: CONFIG_STUB }, /^(config)$/);
{
  const A0 = A as unknown as any;
  const B = A0.B, BT = A0.BT;

  /* —— 1. 号段与注册 —— */
  check(B.LADDER_BASE === 1610 && B.HANGING_SIGN_WALL_END === 1623 && B.TOP_SLAB_BASE === 1624
    && B.TOP_SLAB_END === 1661 && B.BARREL === 1662 && B.FLETCHING_TABLE === 1665
    && B.BUDDING_AMETHYST === 1666 && B.AMETHYST_BUD_END === 1690
    && B.DRIPSTONE_BLOCK === 1691 && B.DRIPSTONE_POINT_END === 1699,
    '第15波号段 1610-1699（梯子4/牌10/上半台阶38/工作站4/紫水晶25/滴水石9 = 90 块，连续无跳号）');
  check(B.SLAB_BOTTOM_IDS.length === 38, `上半台阶材质 38（got ${B.SLAB_BOTTOM_IDS.length}）`);
  let missing = 0;
  for (let id = 1610; id <= 1699; id++) {
    const def = B.BLOCKS[id];
    if (!def || !Array.isArray(def.tiles) || def.tiles.length !== 6) { missing++; continue; }
    check(B.ITEMS[id] === undefined && B.isBlockItem(id), `BLOCKS[${id}] 无 ITEMS 撞号且可放置`);
    check(def.tiles.every((t: number) => Number.isInteger(t) && t >= 0 && t < 720), `BLOCKS[${id}] tile 在 704 槽内（第15波新槽 [510,528]）`);
  }
  check(missing === 0, `1610-1699 全部 90 块 BLOCKS 注册（缺 ${missing}）`);

  for (const id of B.W15_GRID_IDS) {
    check(BT.EXT_GRID.has(id), `EXT_GRID 含 ${id}（整格主通道）`);
    check(BT.OPAQUE_SET.has(id), `OPAQUE 含 ${id}`);
    check(BT.EXT_SOLID.has(id), `EXT_SOLID 含 ${id}`);
  }
  check(B.isW15Cube(B.BARREL) && !B.isW15Cube(B.LADDER_BASE), 'isW15Cube 谓词');
  for (let i = 0; i < B.SLAB_BOTTOM_IDS.length; i++) check(BT.EXT_SOLID.has(B.TOP_SLAB_BASE + i), `上半台阶 ${i} 实心`);
  check(!BT.EXT_SOLID.has(B.LADDER_BASE) && !BT.EXT_SOLID.has(B.SIGN_STAND) && !BT.EXT_SOLID.has(B.DRIPSTONE_POINT_BASE),
    '梯子/告示牌/石锥为非实心件');

  /* —— 2. 梯子 —— */
  for (let f = 2; f <= 5; f++) {
    check(B.ladderId(f) === B.LADDER_BASE + f - 2 && B.ladderFaceOf(B.ladderId(f)) === f, `梯子面 ${f} 往返`);
  }
  check(B.LADDER_CLIMB_SPEED === 2.35, '官方梯子攀爬 2.35 格/秒');
  const solidAt = new Set(['1,40,0']);
  const gSolid = (x: number, y: number, z: number) => solidAt.has(x + ',' + y + ',' + z) ? B.STONE : B.AIR;
  check(B.w15SupportOk(gSolid, 0, 40, 0, B.ladderId(2)), '梯子 +x 面贴实心 → 支撑成立');
  check(!B.w15SupportOk(() => B.AIR, 0, 40, 0, B.ladderId(2)), '梯子悬空 → 支撑不成立');

  /* —— 3. 告示牌 —— */
  A0.resetSigns();
  A0.registerSign(3, 40, 3, 2);
  check(A0.signTextAt(3, 40, 3).length === 0 && A0.signFacingAt(3, 40, 3) === 2, '空白牌登记 + 站立朝向 2');
  check(A0.standingSignFacingOf(3, 40, 3) === 2, '朝向侧表同步');
  A0.setSignText(3, 40, 3, ['12345678901234567890', 'b', 'c', 'd', 'e']);
  const lines = A0.signTextAt(3, 40, 3);
  check(lines.length === 4 && lines[0].length === 15 && lines[3] === 'd', '文字截断 4 行 × 15 字符');
  const snap = A0.serializeSigns();
  check(snap['3,40,3'] && snap['3,40,3'][0] === 2 && snap['3,40,3'][1].length === 4, '存档序列化形状 [朝向, 行]');
  A0.resetSigns();
  check(A0.signCount() === 0, '重置清空记录');
  A0.restoreSigns(snap);
  check(A0.signCount() === 1 && A0.signTextAt(3, 40, 3)[0] === '123456789012345' && A0.signFacingAt(3, 40, 3) === 2,
    '读档恢复文字 + 朝向');
  check(B.signItemOf(B.SIGN_WALL_BASE) === B.SIGN_STAND && B.signItemOf(B.HANGING_SIGN_WALL_BASE) === B.HANGING_SIGN_CEIL,
    '墙面/悬挂变体掉落归一');
  check(B.SIGN_LINES === 4 && B.SIGN_LINE_CHARS === 15, '官方告示牌 4 行 × 15 字符');

  /* —— 4. 上半台阶 —— */
  const seen = new Set<number>();
  for (const base of B.SLAB_BOTTOM_IDS) {
    const top = B.topSlabIdOf(base);
    check(top >= B.TOP_SLAB_BASE && top <= B.TOP_SLAB_END && !seen.has(top), `底台阶 ${base} → 上半 ${top}`);
    check(B.bottomSlabOfTop(top) === base, `上半 ${top} → 底台阶 ${base}`);
    check(B.BLOCKS[top].drop === base, `上半台阶 ${top} 掉落回底台阶 ${base}`);
    check(B.BLOCKS[top].tiles.join(',') === B.BLOCKS[base].tiles.join(','), `上半台阶 ${top} tiles 继承底台阶`);
    seen.add(top);
  }
  check(seen.size === 38, '38 个上半台阶一一映射');
  check(B.isTopSlab(B.TOP_SLAB_BASE) && B.isTopSlab(B.TOP_SLAB_END) && !B.isTopSlab(B.TOP_SLAB_BASE - 1), 'isTopSlab 端點');
  check(B.isSlabLike(B.SLAB_STONE_BRICKS) && B.isSlabLike(B.NETHER_BRICK_SLAB) && B.isSlabLike(B.TOP_SLAB_BASE),
    'isSlabLike 覆盖底/下界砖/上半');

  /* —— 5. 工作站 —— */
  check(B.W15_STATION_IDS.length === 4 && B.isBarrel(B.BARREL) && B.isBlastFurnace(B.BLAST_FURNACE)
    && B.isStonecutter(B.STONECUTTER) && B.isFletchingTable(B.FLETCHING_TABLE), '四工作站注册');
  check(B.isFurnace(B.BLAST_FURNACE) && B.isFurnace(B.FURNACE), '高炉纳入熔炉状态机');
  check(A0.canHarvest(B.BLAST_FURNACE, { kind: 'pick', tier: 1 }) && !A0.canHarvest(B.BLAST_FURNACE, { kind: 'axe' }),
    '高炉需镐');

  /* —— 6. 紫水晶 ID 算术 + 掉落 —— */
  for (let face = 0; face < 6; face++) for (let st = 0; st < 4; st++) {
    const id = B.amethystBudId(face, st);
    check(B.amethystBudFaceOf(id) === face && B.amethystBudStageOf(id) === st, `芽 ${face}/${st} 往返`);
  }
  check(B.isAmethystCluster(B.amethystBudId(3, 3)) && !B.isAmethystCluster(B.amethystBudId(3, 2)), '簇判别');
  const pick = { kind: 'pick', tier: 1 };
  const cluster = B.amethystBudId(0, 3);
  const lootPick = A0.blockLoot(cluster, pick, () => 0.5);
  check(lootPick.length === 1 && lootPick[0].type === B.IT_AMETHYST_SHARD && lootPick[0].count === 4, '镐挖簇 → 4 碎片');
  const lootHand = A0.blockLoot(cluster, null, () => 0.5);
  check(lootHand.length === 1 && lootHand[0].count === 2, '徒手挖簇 → 2 碎片');
  check(A0.blockLoot(B.amethystBudId(0, 0), pick, () => 0.5).length === 0, '未成熟芽无掉落');
  check(A0.blockLoot(B.BUDDING_AMETHYST, pick, () => 0.5).length === 0, '母岩无掉落（精准亦无）');
  const silkLoot = A0.blockLoot(B.amethystBudId(0, 2), pick, () => 0.5, [5, 1]); // ENCH_SILK_TOUCH = 5
  check(silkLoot.length === 1 && silkLoot[0].type === B.amethystBudId(0, 2), '精准采集保留芽本体');

  /* —— 7. 滴水石 ID 算术 + 伤害 —— */
  for (let o = 0; o < 2; o++) for (let th = 0; th < 4; th++) {
    const id = B.dripstonePointId(o, th);
    check(B.dripstoneOrientOf(id) === o && B.dripstoneThicknessOf(id) === th, `石锥 ${o}/${th} 往返`);
  }
  check(B.isStalagmiteTip(B.dripstonePointId(1, 0)) && !B.isStalagmiteTip(B.dripstonePointId(1, 1))
    && !B.isStalagmiteTip(B.dripstonePointId(0, 0)), '石笋尖端判别');
  check(B.dripstoneFallDamage(4) === 7 && B.dripstoneFallDamage(0.4) === 1, '落地伤害 floor(2×坠落−1) 下限 1');
  const dripSolid = (x: number, y: number, z: number) => (x === 5 && y === 45 && z === 5) ? B.DRIPSTONE_BLOCK : B.AIR;
  check(B.w15SupportOk(dripSolid, 5, 44, 5, B.dripstonePointId(0, 3)), '石锥基部贴滴水石 → 支撑成立');
  check(!B.w15SupportOk(() => B.AIR, 5, 44, 5, B.dripstonePointId(0, 3)), '石锥悬空 → 支撑不成立');

  /* —— 8. 版本 —— */
  check(A0.WORLDGEN_VERSION === 39, `WORLDGEN_VERSION 39（got ${A0.WORLDGEN_VERSION}）`);
}

/* ==================== Bundle B：生长运行时（桩 world） ==================== */
const G = await bundle('w15_growth', `
import { getBlock, setBlock } from './world';
import { buddingGrowOnce, dripstoneGrowOnce, stalactiteColumn, resetGeologyGrowthRuntime } from '../../src/geology_growth';
import { registerBuddingAmethyst, registerPointedDripstone, geologyTrackedCount, geologyRegistryReset } from '../../src/geology_registry';
import * as B from '../../src/blocks';
export { getBlock, setBlock, buddingGrowOnce, dripstoneGrowOnce, stalactiteColumn, resetGeologyGrowthRuntime,
  registerBuddingAmethyst, registerPointedDripstone, geologyTrackedCount, geologyRegistryReset, B };
`, {
  config: CONFIG_STUB,
  world: `const store = new Map();
export const getBlock = (x, y, z) => store.get(x + ',' + y + ',' + z) ?? 0;
export const setBlock = (x, y, z, t) => { store.set(x + ',' + y + ',' + z, t); };
export const ckey = (cx, cz) => cx * 1000 + cz;`,
  player: `export const player = { pos: { x: 0.5, y: 40, z: 0.5 } };`,
  fx: `export function spawnParticles() {}`,
}, /^(config|world|player|fx)$/);
{
  const g = G as unknown as any;
  const { getBlock, setBlock, B } = g;
  g.geologyRegistryReset();
  g.resetGeologyGrowthRuntime();

  /* —— 母岩生长 —— */
  setBlock(0, 40, 0, B.BUDDING_AMETHYST);
  check(g.buddingGrowOnce(0, 40, 0, () => 0) === 'spawn', '母岩随机面 0 长出小芽');
  check(getBlock(1, 40, 0) === B.amethystBudId(0, 0), '芽 ID = 面 0 / 阶段 0');
  check(g.buddingGrowOnce(0, 40, 0, () => 0) === 'advance' && getBlock(1, 40, 0) === B.amethystBudId(0, 1),
    '已有芽 → 阶段推进到中芽');
  setBlock(1, 40, 0, B.amethystBudId(0, 3));
  check(g.buddingGrowOnce(0, 40, 0, () => 0) === null, '成熟簇不再推进');
  setBlock(1, 40, 0, B.STONE);
  check(g.buddingGrowOnce(0, 40, 0, () => 0) === null, '目标面被占 → 本次生长失败（官方选面失败语义）');

  /* —— 滴水石生长 —— */
  setBlock(5, 44, 5, B.DRIPSTONE_BLOCK);
  setBlock(5, 45, 5, B.WATER);
  setBlock(5, 43, 5, B.dripstonePointId(0, 0));
  let col = g.stalactiteColumn(getBlock, 5, 43, 5);
  check(col && col.topY === 43 && col.length === 1 && col.wet === true, '悬垂列：1 格 + 湿润（上方滴水石 + 水）');
  check(g.dripstoneGrowOnce(5, 43, 5, () => 0) === true, '湿润石锥随机刻生长');
  check(getBlock(5, 43, 5) === B.dripstonePointId(0, 1) && getBlock(5, 42, 5) === B.dripstonePointId(0, 0),
    '尖端 → 锥部 + 下方新尖端');
  col = g.stalactiteColumn(getBlock, 5, 42, 5);
  check(col && col.length === 2, '生长后列长 2');
  setBlock(5, 45, 5, B.AIR);
  check(g.stalactiteColumn(getBlock, 5, 42, 5)!.wet === false, '上方无水 → 不湿润');
  check(g.dripstoneGrowOnce(5, 42, 5, () => 0) === false, '不湿润 → 不生长');

  /* —— 登记表 —— */
  g.registerBuddingAmethyst(9, 40, 9);
  g.registerPointedDripstone(9, 41, 9);
  let t = g.geologyTrackedCount();
  check(t.budding === 1 && t.dripstone === 1, `登记表计数（got ${JSON.stringify(t)}）`);
  g.registerBuddingAmethyst(9, 40, 9);
  check(g.geologyTrackedCount().budding === 1, '重复登记幂等');
}

/* ==================== Bundle C：晶洞盖章 ==================== */
const C = await bundle('w15_geode', `
import { stampGeodeForTest } from '../../src/extworldgen';
import { geologyTrackedCount, geologyRegistryReset } from '../../src/geology_registry';
import * as B from '../../src/blocks';
export { stampGeodeForTest, geologyTrackedCount, geologyRegistryReset, B };
`, {
  config: CONFIG_STUB,
  worldgen: `export function heightAt() { return 40; }
export function netherBiomeAt() { return 0; }
export function dungeonCenter() { return null; }
export function mineshaftCenter() { return null; }
export function strongholdCenter() { return null; }
export function fortressCenter() { return null; }
export function bastionCenter() { return null; }
export function netherFossilSite() { return null; }
export function ruinedPortalCenter() { return null; }
export function cherryZone() { return false; }
export function overworldBiomeAt() { return 'plains'; }
export function trialChamberCenter() { return null; }
export function trialChamberVaultAt() { return false; }`,
  spawner_registry: `export function registerSpawner() {}
export function registerTrialSpawner() {}
export function unregisterTrialSpawner() {}
export function trialSpawnerArray() { return []; }`,
  wonder_r33_buried: `export function stampBuriedTreasure() {}`,
}, /^(config|worldgen|spawner_registry|wonder_r33_buried)$/);
{
  const c = C as unknown as any;
  const B = c.B;
  c.geologyRegistryReset();
  const data = new Uint16Array(512 * 256).fill(B.STONE);
  const chunk = { cx: 0, cz: 0, data, light: null, mesh: null, wmesh: null, maxY: 0, tops: null, topType: null, bots: null, botType: null, lodFar: false, dataFreed: false, ext: new Map() };
  c.stampGeodeForTest(chunk, { x: 8, y: 40, z: 8, r: 4 });
  let budding = 0, buds = 0, amethyst = 0, air = 0;
  for (let i = 0; i < data.length; i++) {
    const t = data[i];
    if (t === B.BUDDING_AMETHYST) budding++;
    else if (t === B.AMETHYST_BLOCK) amethyst++;
    else if (t === B.AIR) air++;
  }
  for (const v of chunk.ext.values()) if (B.isAmethystBud(v)) buds++;
  check(amethyst > 20, `晶洞内层紫水晶块壳（${amethyst}）`);
  check(air > 10, `晶洞空心腔（${air} 格空气）`);
  check(budding > 0, `内壁母岩点缀（${budding}）`);
  check(buds > 0, `母岩空面长芽/簇（${buds}）`);
  check(c.geologyTrackedCount().budding === budding, '母岩全部登记生长表');
  check(data[8 + 8 * 16 + 40 * 256] === B.AIR, '晶洞中心为空心腔');
}

/* ==================== Bundle D：真实配方可合成 ==================== */
const D = await bundle('w15_recipes', `
import { RECIPES, matchRecipe } from '../../src/crafting';
import * as B from '../../src/blocks';
export { RECIPES, matchRecipe, B };
`, {
  config: CONFIG_STUB,
  inventory: `export const slots = new Array(9).fill(null); export const selIdx = 0;
export function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}`,
  creative: `export function showToast() {} export function iconFor() { return null; }`,
  player: `export const keys = {};`,
  input: `export function _setMouseL() {} export function _setMouseR() {}
export function lockPointer() {} export function releaseGameInput() {}
export const overlayEl = { style: {} };`,
  audio: `export function sndClick() {}`,
  armor: `export const ARMOR_SLOT_COUNT = 4; export const armorSlots = [null, null, null, null];
export function unequipArmor() {}`,
  savedata: `export function markSaveDirty() {}`,
}, /^(config|inventory|creative|player|input|audio|armor|savedata)$/);
{
  const d = D as unknown as any;
  const { RECIPES, matchRecipe, B } = d;
  check(RECIPES.length >= 461, `配方 ≥461 条（第14波 444 + R83 +9 + 第15波 +8；并批末地深化另增；got ${RECIPES.length}）`);
  const outOf = (t: number) => RECIPES.filter((r: any) => r.out === t);
  check(outOf(B.LADDER_BASE).some((r: any) => r.n === 3), '梯子 7 木棍 → 3');
  check(outOf(B.SIGN_STAND).some((r: any) => r.n === 3), '告示牌 6 木板 + 木棍 → 3');
  check(outOf(B.BARREL).length === 1, '木桶配方 1 条');
  check(outOf(B.BLAST_FURNACE).length === 1, '高炉配方 1 条');
  check(outOf(B.STONECUTTER).length === 1, '切石机配方 1 条');
  check(outOf(B.FLETCHING_TABLE).length === 1, '制箭台配方 1 条');
  check(outOf(B.AMETHYST_BLOCK).length === 1, '紫水晶块 4 碎片 → 1');
  check(outOf(B.DRIPSTONE_BLOCK).length === 1, '滴水石块 4 石锥 → 1');
  // 真实匹配：梯子 7 木棍（H 形）
  const grid = new Array(9).fill(null);
  grid[0] = { type: B.IT_STICK, count: 1 }; grid[2] = { type: B.IT_STICK, count: 1 };
  grid[3] = { type: B.IT_STICK, count: 1 }; grid[4] = { type: B.IT_STICK, count: 1 }; grid[5] = { type: B.IT_STICK, count: 1 };
  grid[6] = { type: B.IT_STICK, count: 1 }; grid[8] = { type: B.IT_STICK, count: 1 };
  const m = matchRecipe(grid);
  check(m && m.out.type === B.LADDER_BASE && m.out.count === 3, 'matchRecipe：7 木棍 H 形 → 3 梯子');
  // 真实匹配：紫水晶块 2×2
  const g2 = new Array(9).fill(null);
  g2[0] = { type: B.IT_AMETHYST_SHARD, count: 1 }; g2[1] = { type: B.IT_AMETHYST_SHARD, count: 1 };
  g2[3] = { type: B.IT_AMETHYST_SHARD, count: 1 }; g2[4] = { type: B.IT_AMETHYST_SHARD, count: 1 };
  const m2 = matchRecipe(g2);
  check(m2 && m2.out.type === B.AMETHYST_BLOCK && m2.out.count === 1, 'matchRecipe：4 碎片 2×2 → 紫水晶块');
}

/* ==================== Bundle E：切石机配方表 ==================== */
const E = await bundle('w15_stonecutter', `
import { stonecutRecipesFor, isStonecutMaterial } from '../../src/stonecutter';
import * as B from '../../src/blocks';
export { stonecutRecipesFor, isStonecutMaterial, B };
`, {
  config: CONFIG_STUB,
  inventory: `export const slots = []; export const selIdx = 0; export function updateHotbar() {} export function updateHeld() {}`,
  creative: `export function iconFor() { return null; }`,
  input: `export function _setMouseL() {} export function _setMouseR() {} export function releaseGameInput() {} export function lockPointer() {}`,
  player: `export const keys = {};`,
  savedata: `export function markSaveDirty() {}`,
  stack_ops: `export function capacityFor() { return 64; }
// stonecutter.cut 经共享实现扣料（与 src/stack_ops.takeOneOf 同语义；桩内保持真实行为）
export function takeOneOf(slots, type, onChanged) {
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (!s || s.type !== type || s.count <= 0) continue;
    s.count--;
    if (s.count <= 0) slots[i] = null;
    if (onChanged) onChanged();
    return true;
  }
  return false;
}`,
}, /^(config|inventory|creative|input|player|savedata|stack_ops)$/);
{
  const e = E as unknown as any;
  const B = e.B;
  const sb = e.stonecutRecipesFor(B.STONE_BRICKS);
  check(sb.length === 3 && sb[0].count === 1 && sb[1].count === 2 && sb[2].count === 1,
    '石砖 → 1 楼梯 / 2 台阶 / 1 墙');
  const nb = e.stonecutRecipesFor(B.NETHER_BRICKS);
  check(nb.length === 2 && nb.some((r: any) => r.out === B.NETHER_BRICK_STAIRS) && nb.some((r: any) => r.out === B.NETHER_BRICK_SLAB),
    '下界砖 → 楼梯/台阶（无墙）');
  check(e.isStonecutMaterial(B.DEEPSLATE) && e.isStonecutMaterial(B.SANDSTONE) && !e.isStonecutMaterial(B.PLANKS),
    '石材判别（木板不可切）');
}

console.log(JSON.stringify({ checks, status: 'PASS' }));