/* 契约测试：R77 建筑装饰 VII（瓷砖/海晶石三形 + 末地石砖整格，ext 939-945）
 * —— node 直跑：node test/contracts/r77_deco.ts
 *
 * 覆盖：
 *   1. R77 ext 号段 939-945 无撞号：ITEMS 不占用；BLOCKS 段内恰好 7 条目
 *      （瓷砖（石英砖语义）楼梯 939/台阶 940/墙 941 / 海晶石楼梯 942/台阶 943/墙 944 /
 *        末地石砖 945 整格）。
 *   2. 图集守卫：tiles ≤ 351（8×44=352 槽已被 R52 用尽——全部 tile 复用换装：
 *      瓷砖三形 → 石英 38 / 海晶石三形 → 砂岩面序 [17,17,59,60,17,17] / 末地石砖 → 末地石 349，
 *      零新槽零扩容）。
 *   3. 注册与实心语义：7 块 BLOCKS 条目（名称/六面 tiles/掉落自指/硬度对齐官方母块
 *      石英砖 0.8 / 海晶石 1.5 / 末地石砖 3，三形继承材质硬度）；EXT_SOLID 收录 7 块；
 *      台阶部分顶面 0.5 进 EXT_TOP_HEIGHTS（940/943）；
 *      isStairBlock/isSlabBlock/isWallBlock/isDecoShape/isEndStoneBrick 判别扩展；
 *      DECO_SHAPE_IDS 展开 R77 三形 6 块（12+15+9+6=42）。
 *   4. blockGeoFor 多盒几何（R59 出盒模式谓词扩展，零新增几何代码）：
 *      楼梯 3 盒（72 顶点，默认朝向 0=+x 顶阶 x ≥ 1/6）；台阶 1 盒（24 顶点，y ∈ {0, 0.5}）；
 *      墙 5 盒（120 顶点，基座顶 0.75 + 四凸柱顶 1）；
 *      末地石砖走 blockGeoFor 整格盒体分支（isEndStoneBrick 追加进 isR67Cube 分支，24 顶点整格）。
 *   5. 配方（官方口径，2026-11 minecraft.wiki 实抓）：
 *      石英砖 831 = 4 石英块 2×2 → 4（/w/Quartz_Bricks）；瓷砖三形材料 = 母块石英砖 831
 *      （楼梯 6→4 / 台阶 3→6 / 墙 6→6，官方 Stairs/Slab/Wall 通用形状）；
 *      末地石砖 = 4 末地石 2×2 → 4（/w/End_Stone_Bricks raw wikitext Output= End Stone Bricks,4）。
 *      边界：海晶石三形（942-944）无配方——官方海晶石母块 = 4 海晶碎片→1，本项目无海晶碎片
 *      物品也无海晶石母块方块，创造库直取（R54 旗帜先例）。
 *      配方计数 237 与 crafting_grid.ts 权威断言一致（R43.5 去重口径：crafting_grid 是唯一权威）。
 *   6. 创造库收录（源码级断言）：CREATIVE_ITEMS 总表 + deco 分类页均含 R77 7 块
 *      （creative.ts 顶层 DOM 依赖重——静态源码断言，契约不入 bundle）。
 *
 * 运行方式说明（同 r73_r74.ts 自打包模式）：redstone_ext 的重依赖（world/render/atlas/
 * mesher_materials/lighting/weather/savedata/player/worldgen/config）与 crafting 的 UI 依赖
 * （inventory/creative/player/input/audio/armor）以桩模块替换；blocks/blocktables/redstone_ext/
 * crafting 全走真实代码（两个 bundle，各自独立桩集）。
 */

import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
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
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, body: fakeEl(), pointerLockElement: null };
globalThis.performance = globalThis.performance || { now: () => 0 };
`;

/* —— 桩：redstone_ext / crafting 各自的渲染/世界/UI 重依赖 —— */
const STUB_SOURCE: Record<string, string> = {
  world: `
const store = new Map();
export const chunks = new Map();
export const ckey = (cx, cz) => cx + ',' + cz;
export const ckeyDecode = () => [0, 0]; // 第0波：数值区块键反解（桩）
export function getBlock(x, y, z) {
  if (y < 0 || y >= 512) return 0;
  return store.get(x + ',' + y + ',' + z) ?? 0;
}
export function setBlock(x, y, z, t) { store.set(x + ',' + y + ',' + z, t); }
`,
  chorus: 'export function noteChorusFlower() {}',
  end_rules: 'export function endGatewaySite() { return null; }',
  render: 'export const scene = { add() {}, remove() {} };',
  atlas: 'export const atlasTex = {};',
  mesher_materials: 'export const matFurniture = {};',
  lighting: 'export function getLightRaw() { return 0xf0; }',
  weather: `export let weather = 'clear'; export const wCur = () => 0;`,
  savedata: `export function markSaveDirty() {}
export function serializeFurnaces(m) { return JSON.stringify([...m]); }
export function deserializeFurnaces(s) { return new Map(); }`,
  player: `export const player = { pos: { x: 0.5, y: 64, z: 0.5 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 };
export const keys = {};`,
  worldgen: 'export function heightAt() { return 64; } export function endGatewayDestination() { return null; }',
  config: `
export const AC = null;
export const FANTASY_WORLD = true;
export let muted = false;
export function reducedMotion() { return false; }
export let dayTime = 800;
export const H = 512;
export const SEA = 34;
export const SEED = 1337;
export const NETHER_WORLD = false;
export const END_WORLD = false;
export function T(k) { return k; }
export const creative = { enabled: false };
`,
  // crafting UI 依赖桩（crafting_grid 同清单）
  inventory: `export const slots = new Array(9).fill(null);
export const selIdx = 0;
export function updateHeld() {}
export function updateHotbar() {}
export function drawDurability() {}`,
  creative: `export function showToast() {} export function iconFor(t) { return {}; }`,
  input: `export function _setMouseL() {} export function _setMouseR() {}
export function lockPointer() {} export function releaseGameInput() {}
export const overlayEl = { style: {} };`,
  audio: `export function sndClick() {} export function playNoise() {}`,
  fx: `export function spawnDrop() {} export function emitFlame() {} export function emitSmoke() {}`,
  armor: `export const ARMOR_SLOT_COUNT = 4; export const armorSlots = [null, null, null, null];
export function unequipArmor() {}`,
};

async function bundle(name: string, entrySource: string, importerMatch: RegExp) {
  const entryPath = path.join(tmpDir, name + '_entry.ts');
  writeFileSync(entryPath, entrySource);
  const stubPlugin = {
    name: name + '-stubs',
    resolveId(source: string, importer: string | undefined) {
      if (!importer) return null;
      const norm = importer.replace(/\\/g, '/');
      if (!importerMatch.test(norm)) return null;
      const m = /^\.\/([a-z_]+)$/.exec(source);
      if (m && STUB_SOURCE[m[1]] !== undefined) return 'stub:' + m[1];
      return null;
    },
    load(id: string) {
      return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
    },
  };
  const { rolldown } = await import('rolldown');
  const built = await rolldown({
    input: { [name]: entryPath },
    platform: 'node',
    plugins: [stubPlugin as never],
    transform: { typescript: { onlyRemoveTypeImports: true } },
  });
  const gen = await built.generate({ format: 'esm', banner: BANNER });
  await built.close();
  const bundlePath = path.join(tmpDir, name + '.mjs');
  writeFileSync(bundlePath, gen.output[0].code);
  const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
  try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }
  return M;
}

/* —— Bundle A：blocks/blocktables/redstone_ext 真实（blockGeoFor 出盒几何）—— */
const A = await bundle('r77_deco_ext', `
import * as B from '../../src/blocks';
import * as BT from '../../src/blocktables';
import { blockGeoFor } from '../../src/redstone_ext';
export { B, BT, blockGeoFor };
`, /\/src\/(redstone_ext|crops|dripleaf)(\.ts)?$/);

/* —— Bundle B：crafting 真实（RECIPES 数据 + matchRecipe 纯函数）—— */
const C = await bundle('r77_deco_craft', `
import * as B from '../../src/blocks';
import { RECIPES, matchRecipe } from '../../src/crafting';
export { B, RECIPES, matchRecipe };
`, /\/src\/crafting(\.ts)?$/);

const { B, BT, blockGeoFor } = A;
const { RECIPES, matchRecipe } = C;

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

/* 几何顶点小工具：盒数 = position.count / 24（boxGeo 每盒 6 面 × 4 顶点）。 */
type Geo = { attributes: { position: { array: Float32Array; count: number } } };
const verts = (g: Geo): Array<[number, number, number]> => {
  const a = g.attributes.position.array;
  const out: Array<[number, number, number]> = [];
  for (let i = 0; i < a.length; i += 3) out.push([a[i], a[i + 1], a[i + 2]]);
  return out;
};

const R77_IDS = [BT.STAIRS_TILE, BT.SLAB_TILE, BT.WALL_TILE,
  BT.STAIRS_PRISMARINE, BT.SLAB_PRISMARINE, BT.WALL_PRISMARINE, BT.END_STONE_BRICKS];

/* ===== 1. R77 ext 号段 939-945 无撞号 + 注册 ===== */
check(BT.STAIRS_TILE === 939 && BT.SLAB_TILE === 940 && BT.WALL_TILE === 941
  && BT.STAIRS_PRISMARINE === 942 && BT.SLAB_PRISMARINE === 943 && BT.WALL_PRISMARINE === 944
  && BT.END_STONE_BRICKS === 945,
  'ext 号段 939-945（瓷砖/海晶石 × 楼梯/台阶/墙 + 末地石砖整格）');
const segIds = (reg: Record<string, unknown>, lo: number, hi: number): number[] =>
  Object.keys(reg).map(Number).filter(n => Number.isInteger(n) && n >= lo && n <= hi).sort((a, b) => a - b);
check(JSON.stringify(segIds(B.ITEMS, 939, 945)) === JSON.stringify([]), 'ITEMS 在 939-945 无条目（无撞号）');
check(JSON.stringify(segIds(B.BLOCKS, 939, 945)) === JSON.stringify([939, 940, 941, 942, 943, 944, 945]),
  `BLOCKS 在 939-945 恰好 7 条目（got ${JSON.stringify(segIds(B.BLOCKS, 939, 945))}）`);
const NAME_OF: Record<number, [string, string]> = {
  [BT.STAIRS_TILE]: ['石英砖楼梯', 'Quartz Bricks Stairs'],
  [BT.SLAB_TILE]: ['石英砖台阶', 'Quartz Bricks Slab'],
  [BT.WALL_TILE]: ['石英砖墙', 'Quartz Bricks Wall'],
  [BT.STAIRS_PRISMARINE]: ['海晶石楼梯', 'Prismarine Stairs'],
  [BT.SLAB_PRISMARINE]: ['海晶石台阶', 'Prismarine Slab'],
  [BT.WALL_PRISMARINE]: ['海晶石墙', 'Prismarine Wall'],
  [BT.END_STONE_BRICKS]: ['末地石砖', 'End Stone Bricks'],
};
for (const [id, [name, en]] of Object.entries(NAME_OF)) {
  const num = Number(id);
  const blk = B.BLOCKS[num];
  check(blk && blk.name === name && blk.en === en, `BLOCKS[${num}] 注册：${name} / ${en}`);
  check(blk.tiles.length === 6, `ext ${num} 六面 tiles`);
  check(blk.drop === num, `ext ${num} 掉落自指（挖出自身）`);
}

/* ===== 2. 图集守卫：tiles ≤ 351 全复用（零新槽零扩容） ===== */
const SANDSTONE_FACES = JSON.stringify([17, 17, 59, 60, 17, 17]); // 砂岩面序既有槽（顶/底带纹理）
for (const id of R77_IDS) {
  for (const t of B.BLOCKS[id].tiles) {
    check(Number.isInteger(t) && t >= 0 && t <= 351, `ext ${id} tile ${t} ≤ 351（图集 8×44=352 槽内）`);
  }
}
for (const id of [BT.STAIRS_TILE, BT.SLAB_TILE, BT.WALL_TILE]) {
  check(JSON.stringify(B.BLOCKS[id].tiles) === JSON.stringify([38, 38, 38, 38, 38, 38]),
    `ext ${id} 瓷砖三形全 faces 单 tile 复用石英 38`);
}
for (const id of [BT.STAIRS_PRISMARINE, BT.SLAB_PRISMARINE, BT.WALL_PRISMARINE]) {
  check(JSON.stringify(B.BLOCKS[id].tiles) === SANDSTONE_FACES, `ext ${id} 海晶石三形复用砂岩面序`);
}
check(JSON.stringify(B.BLOCKS[BT.END_STONE_BRICKS].tiles) === JSON.stringify([349, 349, 349, 349, 349, 349]),
  '末地石砖全 faces 复用末地石 349');
const HARD_OF: Record<number, number> = {
  [BT.STAIRS_TILE]: 0.8, [BT.SLAB_TILE]: 0.8, [BT.WALL_TILE]: 0.8,
  [BT.STAIRS_PRISMARINE]: 1.5, [BT.SLAB_PRISMARINE]: 1.5, [BT.WALL_PRISMARINE]: 1.5,
  [BT.END_STONE_BRICKS]: 3,
};
for (const [id, hard] of Object.entries(HARD_OF)) {
  check(B.BLOCKS[Number(id)].hard === hard, `ext ${id} 硬度对齐官方母块（${hard}）`);
}

/* ===== 3. 实心语义：EXT_SOLID / EXT_TOP_HEIGHTS / 判别 ===== */
for (const id of R77_IDS) {
  check(BT.EXT_SOLID.has(id), `ext ${id} 实心进 EXT_SOLID`);
}
for (const id of [BT.STAIRS_TILE, BT.STAIRS_PRISMARINE]) check(BT.isStairBlock(id), `ext ${id} isStairBlock 判别`);
for (const id of [BT.SLAB_TILE, BT.SLAB_PRISMARINE]) check(BT.isSlabBlock(id), `ext ${id} isSlabBlock 判别`);
for (const id of [BT.WALL_TILE, BT.WALL_PRISMARINE]) check(BT.isWallBlock(id), `ext ${id} isWallBlock 判别`);
for (const id of R77_IDS.slice(0, 6)) check(BT.isDecoShape(id), `ext ${id} isDecoShape 判别`);
check(BT.isEndStoneBrick(BT.END_STONE_BRICKS) && !BT.isEndStoneBrick(BT.STAIRS_TILE),
  'isEndStoneBrick 判别（仅 945）');
check(BT.DECO_SHAPE_IDS.includes(BT.STAIRS_TILE) && BT.DECO_SHAPE_IDS.includes(BT.WALL_PRISMARINE)
  && BT.TILE_SHAPE_IDS.every(id => BT.DECO_SHAPE_IDS.includes(id))
  && BT.PRISMARINE_SHAPE_IDS.every(id => BT.DECO_SHAPE_IDS.includes(id)),
  'DECO_SHAPE_IDS 收录 R77 三形 6 块（939-944）');
// 全局不变量（后续轮次新增三形族自动跟随，不再像快照数字那样下一轮就失效）：
// DECO_SHAPE_IDS 与「注册为装饰形状的方块集合」完全一致且无重复。
{
  const decoShapeIds = Object.keys(B.BLOCKS).map(Number).filter(id => BT.isDecoShape(id));
  check(decoShapeIds.length === BT.DECO_SHAPE_IDS.length
    && decoShapeIds.every(id => BT.DECO_SHAPE_IDS.includes(id))
    && new Set(BT.DECO_SHAPE_IDS).size === BT.DECO_SHAPE_IDS.length,
    `DECO_SHAPE_IDS 与 isDecoShape 集合一致且无重复（${BT.DECO_SHAPE_IDS.length} 块）`);
}
check(BT.EXT_TOP_HEIGHTS.get(BT.SLAB_TILE) === 0.5 && BT.EXT_TOP_HEIGHTS.get(BT.SLAB_PRISMARINE) === 0.5,
  '台阶 940/943 半格顶面 0.5 进 EXT_TOP_HEIGHTS');
check(!BT.EXT_TOP_HEIGHTS.has(BT.STAIRS_TILE) && !BT.EXT_TOP_HEIGHTS.has(BT.WALL_PRISMARINE)
  && !BT.EXT_TOP_HEIGHTS.has(BT.END_STONE_BRICKS),
  '楼梯/墙/末地石砖整格不进 EXT_TOP_HEIGHTS（整格碰撞近似，同 R59/R67）');

/* ===== 4. blockGeoFor 多盒几何（R59 出盒模式，零新增几何代码） ===== */
const stairG = blockGeoFor(BT.STAIRS_TILE) as Geo;
check(stairG && stairG.attributes.position.count === 72, '石英砖楼梯 3 盒 72 顶点（默认朝向 0=+x）');
const stairTopMaxX = Math.max(...verts(stairG).map(v => v[0]));
check(stairTopMaxX > 0.16, `楼梯顶阶贴 +x 高侧（max x = ${stairTopMaxX.toFixed(3)}）`);
const slabG = blockGeoFor(BT.SLAB_PRISMARINE) as Geo;
check(slabG && slabG.attributes.position.count === 24, '海晶石台阶 1 盒 24 顶点');
const slabYs = new Set(verts(slabG).map(v => Math.round(v[1] * 8) / 8));
check(slabYs.size === 2 && slabYs.has(0) && slabYs.has(0.5), `台阶 y ∈ {0, 0.5}（got ${[...slabYs].join(',')}）`);
const wallG = blockGeoFor(BT.WALL_TILE) as Geo;
check(wallG && wallG.attributes.position.count === 120, '石英砖墙 5 盒 120 顶点（基座 + 四凸柱）');
const wallMaxY = Math.max(...verts(wallG).map(v => v[1]));
check(wallMaxY === 1, `墙凸柱到顶（max y = ${wallMaxY}）`);
const esbG = blockGeoFor(BT.END_STONE_BRICKS) as Geo;
check(esbG && esbG.attributes.position.count === 24, '末地石砖整格盒体 24 顶点（isEndStoneBrick 分支）');
const esbYs = verts(esbG).map(v => v[1]);
check(Math.min(...esbYs) === 0 && Math.max(...esbYs) === 1, '末地石砖整格 y ∈ [0, 1]（无半格/缺口）');

/* ===== 5. 配方（官方口径，wiki 实抓）===== */
const byOut = (out: number) => RECIPES.filter(r => r.out === out);
const quartzBricks = byOut(831);
check(quartzBricks.length === 1 && quartzBricks[0]!.kind === 'shaped'
  && JSON.stringify(quartzBricks[0]!.pattern) === JSON.stringify(['QQ', 'QQ'])
  && quartzBricks[0]!.key?.Q === B.QUARTZ && quartzBricks[0]!.n === 4,
  '石英砖（831）配方：4 石英块 2×2 → 4（官方 /w/Quartz_Bricks）');
const tileStair = byOut(BT.STAIRS_TILE);
check(tileStair.length === 1 && tileStair[0]!.kind === 'shaped'
  && JSON.stringify(tileStair[0]!.pattern) === JSON.stringify(['Q  ', 'QQ ', 'QQQ']) // shaped 构建器 padEnd 后存储
  && tileStair[0]!.key?.Q === 831 && tileStair[0]!.n === 4,
  '石英砖楼梯配方：6× 石英砖（831）→ 4（官方 Stairs 通用形状）');
const tileSlab = byOut(BT.SLAB_TILE);
check(tileSlab.length === 1 && tileSlab[0]!.kind === 'shaped'
  && JSON.stringify(tileSlab[0]!.pattern) === JSON.stringify(['QQQ'])
  && tileSlab[0]!.key?.Q === 831 && tileSlab[0]!.n === 6,
  '石英砖台阶配方：3× 石英砖（831）→ 6（官方 Slab）');
const tileWall = byOut(BT.WALL_TILE);
check(tileWall.length === 1 && tileWall[0]!.kind === 'shaped'
  && JSON.stringify(tileWall[0]!.pattern) === JSON.stringify(['QQ', 'QQ', 'QQ'])
  && tileWall[0]!.key?.Q === 831 && tileWall[0]!.n === 6,
  '石英砖墙配方：6× 石英砖（831）→ 6（官方 Wall）');
const esb = byOut(BT.END_STONE_BRICKS);
check(esb.length === 1 && esb[0]!.kind === 'shaped'
  && JSON.stringify(esb[0]!.pattern) === JSON.stringify(['EE', 'EE'])
  && esb[0]!.key?.E === BT.END_STONE && esb[0]!.n === 4,
  '末地石砖配方：4 末地石 2×2 → 4（官方 /w/End_Stone_Bricks raw Output=,4）');
check(B.BLOCKS[831] && B.BLOCKS[831].name === '石英砖' && B.BLOCKS[831].drop === 831,
  '材料母块 831 = R39 石英族「石英砖」（配方材料语义锚定）');
// 行为级：楼梯图案按官方形状摆满 3×3（阶梯形 6 格）命中
const g = new Array(9).fill(null) as Array<{ type: number; count: number } | null>;
for (const idx of [0, 3, 4, 6, 7, 8]) g[idx] = { type: 831, count: 1 };
const m = matchRecipe(g as never);
check(m?.recipe === tileStair[0] && m.out.type === BT.STAIRS_TILE && m.out.count === 4,
  '石英砖楼梯图案（阶梯 6 格）命中 → 4 楼梯（matchRecipe 行为级）');
// 边界：海晶石三形无配方（无海晶碎片/母块，创造直取——R54 旗帜先例）
check(RECIPES.filter(r => r.out >= 942 && r.out <= 944).length === 0,
  '海晶石三形（942-944）无配方（官方母块 4 海晶碎片→1，项目无材料链——创造直取边界）');
check(RECIPES.length === 488,
  `配方计数 488 与 crafting_grid.ts 权威断言一致（444 + R83 +9）`);

/* ===== 6. 创造库收录（源码级断言：creative.ts 顶层 DOM 依赖重，不入 bundle） ===== */
const creativeSrc = readFileSync(path.join(root, 'src', 'creative.ts'), 'utf8');
const R77_LIST = 'STAIRS_TILE, SLAB_TILE, WALL_TILE, STAIRS_PRISMARINE, SLAB_PRISMARINE, WALL_PRISMARINE, END_STONE_BRICKS';
check((creativeSrc.match(new RegExp(R77_LIST, 'g')) ?? []).length >= 2,
  'creative.ts：R77 7 块进 import + CREATIVE_ITEMS 总表（≥2 处）');
check(creativeSrc.includes('STAIRS_TILE, SLAB_TILE, WALL_TILE, // R77：石英砖楼梯/台阶/墙')
  && creativeSrc.includes('STAIRS_PRISMARINE, SLAB_PRISMARINE, WALL_PRISMARINE, // R77：海晶石楼梯/台阶/墙')
  && creativeSrc.includes('END_STONE_BRICKS, // R77：末地石砖整格'),
  'creative.ts：R77 7 块进 deco 分类页');

console.log(`{"checks":${checks},"status":"PASS"}`);
