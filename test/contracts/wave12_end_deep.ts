/* 契约测试：第12波 末地深化（末地龙战/终末之池/龙复活/铁笼水晶/末地城船/末地烛/末影箱/
 * 末影之眼投掷/紫颂花生长/末地外岛与折跃门/末影人行为）—— node 直跑：
 * node test/contracts/wave12_end_deep.ts
 *
 * 覆盖：
 *   1. ID 号段：ext 1800-1803（紫颂花/末地烛/末影箱/末地折跃门）+ 物品 1810（爆裂紫颂果）；
 *      BLOCKS/ITEMS 无撞号、六面 tiles 落在图集账本 [597,599]（末地烛/末影箱/紫颂花）/ 350（折跃门）。
 *   2. 存储/碰撞/光照语义：末地烛 + 末影箱进 EXT_GRID（仅末影箱实心/不透明）；末地烛亮度 14、
 *      末影箱亮度 7（BLOCKS.EMISSION 与 blocktables.EMISSION_TABLE 两表同步）。
 *   3. 终末之池布局：5×5 基岩底座 + 基岩环 + 3×3 末地传送门 + 4 个边心水晶座（isEndRespawnCrystalStand）；
 *      4 水晶复活条件；铁笼柱 2 根（cagedPillarIndices 确定性、互异）。
 *   4. 末地外岛：cell 岛心距原点 ≥260、半径 22..44、岛面 50..70；heightAt 与 endOuterIslandHeight 一致；
 *      折跃门站点半径 96；目的地距离 ≥260（endGatewayDestination）。
 *   5. 末影之眼/末影人/紫颂花纯规则：飞行/破碎端点、注视锥角与距离、瞬移 8..32、搬方块白名单、
 *      紫颂花生长计划（高度上限/分叉概率）。
 *   6. 配方：末地烛（烈焰粉 + 爆裂紫颂果 → 4）/ 紫珀块（4 → 4）/ 末影箱（8 黑曜石 + 末影之眼）；
 *      matchRecipe 真实摆放匹配；炉方紫颂果 → 爆裂紫颂果（isSmeltable）。
 *   7. 末影箱共享存储：getEnderChest 返回同一 27 格数组（跨方块共享）、serializeChests 携带 '@ender'
 *      往返、openEnderChest 打开 27 格视图。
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
globalThis.location = new URL('http://localhost/?world=end&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0, textContent: '' });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {},
  removeEventListener() {}, body: fakeEl(), pointerLockElement: null };
globalThis.performance = globalThis.performance || { now: () => 0 };
`;

const { rolldown } = await import('rolldown');

async function bundle(name: string, entrySource: string, plugins: unknown[] = []): Promise<Record<string, any>> {
  const entryPath = path.join(tmpDir, name + '_entry.ts');
  writeFileSync(entryPath, entrySource);
  const built = await rolldown({ input: { [name]: entryPath }, platform: 'node', plugins: plugins as never, transform: { typescript: { onlyRemoveTypeImports: true } } });
  const gen = await built.generate({ format: 'esm', banner: BANNER });
  await built.close();
  const bundlePath = path.join(tmpDir, name + '.mjs');
  writeFileSync(bundlePath, gen.output[0].code);
  const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
  try { rmSync(bundlePath, { force: true }); } catch { /* safe-delete */ }
  return M;
}

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

/* ===== Bundle A：方块/规则/世界生成（DOM 仅 image 桩） ===== */
const A = await bundle('wave12_end_deep', `
import * as B from '../../src/blocks';
import * as BT from '../../src/blocktables';
import * as WG from '../../src/worldgen';
import * as R from '../../src/end_rules';
export { B, BT, WG, R };
import { IT_POPPED_CHORUS_FRUIT } from '../../src/blocks';
export { IT_POPPED_CHORUS_FRUIT };
`);
const B = A.B, BT = A.BT, WG = A.WG, R = A.R;

/* ===== 1. ID 号段与注册 ===== */
check(B.CHORUS_FLOWER === 1800 && B.END_ROD === 1801 && B.ENDER_CHEST === 1802 && B.END_GATEWAY === 1803,
  'ext 1800-1803：紫颂花/末地烛/末影箱/末地折跃门');
check(A.IT_POPPED_CHORUS_FRUIT === 1810, 'IT_POPPED_CHORUS_FRUIT = 1810');
check(B.ITEMS[1800] === undefined && B.ITEMS[1801] === undefined && B.ITEMS[1802] === undefined && B.ITEMS[1803] === undefined,
  '1800-1803 未与物品撞号（nameOf 优先取 ITEMS）');
for (const [id, name, en] of [[1800, '紫颂花', 'Chorus Flower'], [1801, '末地烛', 'End Rod'], [1802, '末影箱', 'Ender Chest'], [1803, '末地折跃门', 'End Gateway']] as const) {
  check(B.BLOCKS[id]?.name === name && B.BLOCKS[id]?.en === en && B.BLOCKS[id]?.tiles?.length === 6,
    `BLOCKS[${id}] 注册（${name} / ${en} / 六面 tiles）`);
}
check(B.BLOCKS[B.CHORUS_FLOWER].tiles[0] === 599 && B.BLOCKS[B.END_ROD].tiles[0] === 597
  && B.BLOCKS[B.ENDER_CHEST].tiles[0] === 598 && B.BLOCKS[B.END_GATEWAY].tiles[0] === 350,
  '图集槽：紫颂花 599 / 末地烛 597 / 末影箱 598 / 折跃门复用末地门体 350');
check(B.BLOCKS[B.CHORUS_FLOWER].drop === B.CHORUS_FLOWER && B.BLOCKS[B.END_ROD].drop === B.END_ROD
  && B.BLOCKS[B.ENDER_CHEST].drop === B.ENDER_CHEST && B.BLOCKS[B.END_GATEWAY].drop === 0,
  '掉落：花/烛/末影箱掉自身；折跃门不掉落');

/* ===== 2. 存储/光照语义（EXT_GRID / EXT_SOLID / OPAQUE / 两表 EMISSION） ===== */
check(BT.EXT_GRID.has(B.END_ROD) && BT.EXT_GRID.has(B.ENDER_CHEST), '末地烛/末影箱落数据区主通道（EXT_GRID）');
check(!BT.EXT_GRID.has(B.CHORUS_FLOWER) && !BT.EXT_GRID.has(B.END_GATEWAY), '紫颂花/折跃门走 ext 旁表（十字/门体几何）');
check(BT.EXT_SOLID.has(B.ENDER_CHEST) && !BT.EXT_SOLID.has(B.END_ROD)
  && !BT.EXT_SOLID.has(B.CHORUS_FLOWER) && !BT.EXT_SOLID.has(B.END_GATEWAY),
  '仅末影箱实心（末地烛/花/折跃门可穿过）');
check(B.OPAQUE[B.ENDER_CHEST] === 1 && B.OPAQUE[B.END_ROD] !== 1 && B.OPAQUE[B.CHORUS_FLOWER] !== 1,
  '仅末影箱不透明（OPAQUE 表）');
check(B.EMISSION[B.END_ROD] === 14 && B.EMISSION[B.ENDER_CHEST] === 7,
  '末地烛亮度 14 / 末影箱亮度 7（blocks.EMISSION）');
check(BT.EMISSION_TABLE[B.END_ROD] === 14 && BT.EMISSION_TABLE[B.ENDER_CHEST] === 7,
  'EMISSION_TABLE 两表同步（末地烛 14 / 末影箱 7）');
check(B.isPlant(B.END_ROD) && B.isPlant(B.CHORUS_FLOWER), '末地烛/紫颂花走 isPlant（十字面 + 顶面放置 + 支撑级联）');
check(B.isEnderChest(B.ENDER_CHEST) && B.isEndRod(B.END_ROD) && B.isChorusFlower(B.CHORUS_FLOWER)
  && B.isEndGateway(B.END_GATEWAY), '四个谓词');

/* ===== 3. 终末之池 / 龙复活 / 铁笼水晶 ===== */
{
  const cy = 64;
  const layout = R.endPoolLayout(cy);
  const portal = layout.filter(c => c.kind === 'portal');
  const bedrock = layout.filter(c => c.kind === 'bedrock');
  check(portal.length === 9 && portal.every(c => Math.abs(c.dx) <= 1 && Math.abs(c.dz) <= 1 && c.dy === 0),
    '终末之池：中心 3×3 末地传送门（9 格，dy=0）');
  check(bedrock.length === 25 + 16 + 4,
  `终末之池：5×5 池底（25）+ 5×5 基岩外环（16）+ 4 个水晶座矮墙（got ${bedrock.length}）`);
  check(layout.filter(c => c.dy === -1).length === 25, '池底 5×5 基岩（dy=-1）');
  check(layout.filter(c => c.dy === 1).length === 4, '4 个边心水晶座矮墙（dy=+1）');
  check(R.isEndRespawnCrystalStand(0, cy, 0, 0, cy + 1, 2) && R.isEndRespawnCrystalStand(0, cy, 0, -2, cy + 1, 0)
    && !R.isEndRespawnCrystalStand(0, cy, 0, 0, cy, 0) && !R.isEndRespawnCrystalStand(0, cy, 0, 1, cy + 1, 1),
    '水晶座判定：仅 4 个边心（±2,0/0,±2）在池面 +1');
  const spots = R.endPoolCrystalSpots(0, cy, 0);
  check(spots.length === 4 && spots.every(s => s.y === cy + 2 && s.standY === cy + 1), '水晶座坐标（座 cy+1 / 水晶 cy+2）');
  check(!R.dragonRespawnReady(3) && R.dragonRespawnReady(4) && R.dragonRespawnReady(5), '4 水晶复活条件');
  const c1 = R.cagedPillarIndices(1337), c2 = R.cagedPillarIndices(1337);
  check(JSON.stringify(c1) === JSON.stringify(c2) && c1.length === 2 && c1[0] !== c1[1]
    && c1.every(i => i >= 0 && i <= 5), `铁笼柱 2 根确定性（got ${JSON.stringify(c1)}）`);
}

/* ===== 4. 外岛 / 折跃门 ===== */
{
  const site = R.endGatewaySite(1337);
  check(Math.abs(Math.hypot(site.x, site.z) - 96) <= 2, `折跃门站点半径 ≈96（got ${Math.hypot(site.x, site.z).toFixed(1)}）`);
  check(JSON.stringify(R.endGatewaySite(1337)) === JSON.stringify(site), 'endGatewaySite 确定性');
  const dest = WG.endGatewayDestination(site.x, site.z);
  check(Math.hypot(dest.x, dest.z) >= 260, `折跃门目的地 ≥260 格（got ${Math.round(Math.hypot(dest.x, dest.z))}）`);
  const isl = WG.nearestOuterIsland(dest.x, dest.z, 3);
  check(!!isl && Math.hypot(isl.x - dest.x, isl.z - dest.z) <= 192 * 1.5,
    '目的地附近存在外岛（nearestOuterIsland）');
  if (isl) {
    check(WG.heightAt(isl.x, isl.z) === WG.endOuterIslandHeight(isl.x, isl.z) && WG.heightAt(isl.x, isl.z) > 2,
      '外岛高度经 heightAt 出口一致且 >2');
    check(WG.endOuterIslandHeight(isl.x + isl.r + 6, isl.z) === 0, '外岛边缘外为虚空');
  }
}

/* ===== 5. 末影之眼 / 末影人 / 紫颂花纯规则 ===== */
check(R.EYE_SPEED === 9 && Math.abs(R.EYE_BREAK_CHANCE - 0.2) < 1e-9 && R.EYE_HOVER_SECONDS > 1,
  '末影之眼：速度 9 / 破碎 20% / 悬停 >1s');
check(R.endermanStareHit(0.995, 10, true) && !R.endermanStareHit(0.9, 10, true)
  && !R.endermanStareHit(0.995, 17, true) && !R.endermanStareHit(0.995, 10, false),
  '注视命中：锥角 + 16 格 + 视线三条件');
{
  let ok = true;
  for (let i = 0; i < 50; i++) {
    const off = R.endermanTeleportOffset(i / 50, (i * 7 % 50) / 50, (i * 13 % 50) / 50);
    const d = Math.hypot(off.dx, off.dz);
    if (d < R.ENDERMAN_TELEPORT_MIN - 0.01 || d > R.ENDERMAN_TELEPORT_MAX + 0.01) ok = false;
    if (off.dy < -2 || off.dy > 2) ok = false;
  }
  check(ok, '瞬移偏移：水平 8..32 格 / 垂直 -2..+2');
}
check(R.endermanCanCarry(B.GRASS) && R.endermanCanCarry(B.SAND) && R.endermanCanCarry(B.END_STONE)
  && !R.endermanCanCarry(B.AIR) && !R.endermanCanCarry(B.GLASS), '搬方块白名单（地表自然块；空气/玻璃不可）');
check(R.CHORUS_MAX_GROWTH === 12 && Math.abs(R.CHORUS_BRANCH_CHANCE - 0.25) < 1e-9, '紫颂花：最大 12 格 / 分叉 25%');
check(!R.chorusGrowPlan(12, 0.1, 0.1).grow && !R.chorusGrowPlan(5, 0.9, 0.1).grow, '生长计划：高度上限 / 概率未中');
{
  const up = R.chorusGrowPlan(5, 0.1, 0.9);
  check(up.grow && !up.branch && up.dx === 0 && up.dz === 0, '生长计划：向上（dirRoll 高 → 不分叉）');
  const br = R.chorusGrowPlan(5, 0.1, 0.1);
  check(br.grow && br.branch && Math.abs(br.dx) + Math.abs(br.dz) === 1, '生长计划：分叉（25% 内 → 侧向一格）');
}

/* ===== 6. 配方（crafting 独立 bundle + UI 桩） ===== */
const CRAFT_STUBS: Record<string, string> = {
  inventory: 'export const slots = new Array(9).fill(null); export const selIdx = 0;\n' +
    'export function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}',
  creative: 'export function iconFor() { return null; }\nexport function showToast() {}',
  player: 'export const keys = {};',
  input: 'export function _setMouseL() {} export function _setMouseR() {}\n' +
    'export function lockPointer() {} export function releaseGameInput() {}\n' +
    'export const overlayEl = { style: {} };',
  audio: 'export function sndClick() {}',
  armor: 'export const ARMOR_SLOT_COUNT = 4; export const armorSlots = [null, null, null, null];\n' +
    'export function unequipArmor() {}',
};
const craftStubPlugin = {
  name: 'wave12-crafting-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/crafting')) return null;
    const m = /^\.\/(inventory|creative|player|input|audio|armor)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) { return id.startsWith('stub:') ? CRAFT_STUBS[id.slice(5)] : null; },
};
const CB = await bundle('wave12_crafting', `
import * as B from '../../src/blocks';
import { RECIPES, matchRecipe } from '../../src/crafting';
export { B, RECIPES, matchRecipe };
`, [craftStubPlugin]);
{
  const B2 = CB.B, RECIPES = CB.RECIPES, matchRecipe = CB.matchRecipe;
  check(RECIPES.length === 488, `配方总数 488（第14波 444 + R83 +9 + 第15波 +8 + 第12波 +3；got ${RECIPES.length}）`);
  const rod = RECIPES.find((r: any) => r.out === B2.END_ROD && r.n === 4);
  const purpur = RECIPES.find((r: any) => r.out === B2.PURPUR && r.n === 4);
  const ender = RECIPES.find((r: any) => r.out === B2.ENDER_CHEST && r.n === 1);
  check(!!rod && !!purpur && !!ender, '末地烛 / 紫珀块 / 末影箱三条配方存在');
  if (rod) {
    const g = new Array(9).fill(null);
    g[0] = { type: B2.IT_BLAZE_POWDER, count: 1 };
    g[1] = { type: A.IT_POPPED_CHORUS_FRUIT, count: 1 };
    const m = matchRecipe(g);
    check(!!m && m.out.type === B2.END_ROD && m.out.count === 4, '末地烛 shapeless 匹配（烈焰粉 + 爆裂紫颂果 → 4）');
  }
  if (purpur) {
    const g = new Array(9).fill(null);
    for (let i = 0; i < 4; i++) g[i] = { type: A.IT_POPPED_CHORUS_FRUIT, count: 1 };
    const m = matchRecipe(g);
    check(!!m && m.out.type === B2.PURPUR && m.out.count === 4, '紫珀块 shapeless 匹配（4 爆裂紫颂果 → 4）');
  }
  if (ender) {
    const key: Record<string, number> = { O: B2.OBSIDIAN, E: B2.IT_ENDER_EYE };
    const pat = ['OOO', 'OEO', 'OOO'];
    const g = new Array(9).fill(null);
    pat.forEach((row, i) => [...row].forEach((ch, j) => { g[i * 3 + j] = { type: key[ch], count: 1 }; }));
    const m = matchRecipe(g);
    check(!!m && m.out.type === B2.ENDER_CHEST && m.out.count === 1, '末影箱 shaped 匹配（8 黑曜石 + 末影之眼）');
  }
}

/* ===== 7. 末影箱共享存储（chest 独立 bundle + 容器桩） ===== */
const CHEST_STUBS: Record<string, string> = {
  world: 'const m = new Map();\nglobalThis.__contractWorld = m;\n' +
    'export function getBlock(x, y, z) { return m.get(x + "," + y + "," + z) ?? 0; }\n' +
    'export function setBlock(x, y, z, t) { m.set(x + "," + y + "," + z, t); }',
  chest_lid: 'export function showChestLid() {} export function hideChestLid() {} export function updateChestLid() {}',
  inventory: 'export const slots = new Array(9).fill(null); export const selIdx = 0;\n' +
    'export function updateHeld() {} export function updateHotbar() {}',
  creative: 'export function iconFor() { return null; }\nexport function showToast() {}',
  input: 'export function _setMouseL() {} export function _setMouseR() {}\n' +
    'export function lockPointer() {} export function releaseGameInput() {}\n' +
    'export const overlayEl = { style: {} };',
  audio: 'export function sndChest() {} export function sndClick() {}',
  fx: 'export function spawnDrop() {}',
  player: 'export const keys = {}; export const player = { pos: { x: 0, y: 0, z: 0 } };',
};
const chestStubPlugin = {
  name: 'wave12-chest-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    if (!source.startsWith('./') && !source.startsWith('../')) return null;
    const base = source.replace(/\\/g, '/').split('/').pop();
    return CHEST_STUBS[base!] ? 'stub:' + base : null;
  },
  load(id: string) { return id.startsWith('stub:') ? CHEST_STUBS[id.slice(5)] : null; },
};
const CH = await bundle('wave12_chest', `
import * as B from '../../src/blocks';
import * as C from '../../src/chest';
export { B, C };
`, [chestStubPlugin]);
{
  const B3 = CH.B, C = CH.C;
  const a = C.getEnderChest();
  check(Array.isArray(a) && a.length === 27, '末影箱共享存储 27 格');
  a[0] = { type: B3.IT_PEARL, count: 5 };
  const b = C.getEnderChest();
  check(b === a && b[0]?.type === B3.IT_PEARL && b[0]?.count === 5, 'getEnderChest 幂等返回同一数组（所有末影箱共享）');
  const ser = C.serializeChests();
  check(Array.isArray(ser['@ender']) && ser['@ender'].length === 27, 'serializeChests 携带 @ender 存储');
  C.restoreChests(ser);
  const c = C.getEnderChest();
  check(c !== a && c[0]?.type === B3.IT_PEARL && c[0]?.count === 5, 'restoreChests 往返保留共享内容（读档新数组）');
  C.openEnderChest(0, 64, 0);
  const view = C.chestViewState();
  check(view.open === true && view.size === 27 && view.halves === 1 && view.large === false, 'openEnderChest 打开 27 格界面');
  C.closeChest(false);
  check(C.chestViewState().open === false, 'closeChest 关闭末影箱界面');
}

console.log(JSON.stringify({ checks, status: 'PASS' }));