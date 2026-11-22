/* 契约测试：R81 地质方块批量注册与石材三形大补齐 —— node 直跑：
 *   node test/contracts/r81_geology.ts
 *
 * 覆盖（官方依据 minecraft.wiki：/w/Deepslate 系列与 Deepslate Ore 族 / /w/Tuff / /w/Calcite /
 * /w/Red_Sand 与 /w/Red_Sandstone / /w/Coarse_Dirt / /w/Podzol / /w/Mycelium / /w/Rooted_Dirt /
 * /w/Dirt_Path / /w/Prismarine_Bricks / /w/Dark_Prismarine / /w/Bone_Block / /w/Froglight /
 * /w/Nether_Wart_Block / /w/Warped_Wart_Block / /w/Shroomlight / /w/Blackstone）：
 *   1. ext 号段：本体 963-995 连续 33 块（BLOCKS 恰好覆盖、ITEMS 无撞号）；三形段 1024-1080
 *      恰好 57 块（19 材质 × stair/slab/wall，(t-1024)%3 算术判形）；KERNEL_ID_COUNT=2048 内。
 *   2. 三形算术谓词：isGeoStair/isGeoSlab/isGeoWall O(1) 号段算术（性能守则第 1 条——禁数组
 *      线性扫）；isStairBlock/isSlabBlock/isWallBlock/isDecoShape 全量扩展一致（含既有族）。
 *   3. 注册语义：本体名称/六面 tiles/硬度对齐官方（深板岩 3 / 圆石系 3.5 / 凝灰岩 1.5 /
 *      方解石 0.75 / 土径 0.65 / 骨块 2 / 蛙明灯 0.3 等）；drop 官方（深板岩→圆石变体 /
 *      灰化土·菌丝体·缠根泥土·土径→泥土）；三形 tiles/硬度与母块一致。
 *   4. 实心语义：33 块本体进 EXT_GRID（第0波数据区主通道）+ EXT_SOLID + OPAQUE；
 *      三形 57 块进 EXT_SOLID（经 DECO_SHAPE_IDS 展开）；EXT_TOP_HEIGHTS：三形台阶 0.5 ×19、
 *      土径 0.9375（官方 15/16）。
 *   5. 发光：蛙明灯 ×3 / 菌光体 EMISSION = 15（blocks.EMISSION 与 blocktables.EM 双表一致）。
 *   6. blockGeoFor 多盒几何（R59 出盒模式谓词扩展，零新增几何代码）：三形抽查楼梯 72 / 台阶 24 /
 *      墙 120 顶点；本体走 EXT_GRID 数据区主通道，blockGeoFor 只剩活塞动画兜底（cubeGeo 24 顶点）。
 *   7. 配方（官方口径）：深板岩链 2×2×3 / 红砂岩 2×2→1 / 切制红砂岩 2×2→4 / 砂土 2 土 + 2 砂砾 → 4 /
 *      骨块 6 骨粉 → 1 双向 9 / 下界疣块 2×2 → 1 双向 4 / 三形抽查（6→4 / 3→6 / 6→6）；
 *      计数 468 与 crafting_grid.ts 权威断言一致（468 = 第14波 444 + R83 下界深化 +9）。
 *   8. 挖掘链：深板岩挖掉圆石、深层矿石变体掉落/采集等级/时运/精准对齐母矿；骨块斧加速；
 *      红沙/泥土系无镐可采 + 铲加速；canPath 铲子压实集合 / canTill 扩展灰化土·菌丝体。
 *   9. 世界生成（真实 genChunkData + stampWorldgenExt，seed 1337 自然世界）：
 *      y≤8 深板岩层（STONE→DEEPSLATE、母矿→深板岩矿变体）、y 9-14 凝灰岩 hash 门控（确定性）；
 *      幂等重放零变化；晶洞外层真玄武岩 923 / 中层真方解石 977 换装。
 *  10. 创造库收录（源码级断言）：CREATIVE_ITEMS 总表 + 分类页均含 R81 全部新块。
 *
 * 运行方式说明（同 crops2/r77 自打包模式）：crafting 的 UI 依赖与 redstone_ext 的渲染重依赖
 * 以桩替换；blocks/blocktables/mining/crafting/redstone_ext/extworldgen/worldgen/config 全走真实代码。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'r81_geology_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import * as BT from '../../src/blocktables';
import { blockGeoFor } from '../../src/redstone_ext';
import { RECIPES, matchRecipe } from '../../src/crafting';
import { blockLoot, canHarvest, miningSeconds, PROBE_PICK } from '../../src/mining';
import { stampWorldgenExt, geodeCenter } from '../../src/extworldgen';
import { genChunkData, setWorldGenContext } from '../../src/worldgen';
import { WORLDGEN_VERSION } from '../../src/config';
export { B, BT, blockGeoFor, RECIPES, matchRecipe, blockLoot, canHarvest, miningSeconds, PROBE_PICK, stampWorldgenExt, geodeCenter, genChunkData, setWorldGenContext, WORLDGEN_VERSION };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/* —— 桩（按 importer 分派）：crafting UI 依赖 / redstone_ext 渲染重依赖 —— */
const STUB_SOURCE: Record<string, string> = {
  world: `
const store = new Map();
export const chunks = new Map();
export const ckey = (cx, cz) => cx + ',' + cz;
export const ckeyDecode = () => [0, 0];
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
  savedata: `export function markSaveDirty() {}`,
  player: `export const player = { pos: { x: 0.5, y: 64, z: 0.5 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 };
export const keys = {};`,
  worldgen: 'export function heightAt() { return 64; } export function endGatewayDestination() { return null; }',
  config: `
export const AC = null;
export const FANTASY_WORLD = false;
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

const stubPlugin = {
  name: 'r81-geology-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    const norm = importer.replace(/\\/g, '/');
    // redstone_ext / crops / dripleaf 发起的重依赖导入 → 桩（r77_deco 同款；
    // dripleaf 经 world 拉入 mesher→stream→wasm/kernel 的 .wasm?url 在 node 打包必炸）
    if (/(redstone_ext|crops|dripleaf)\.ts$/.test(norm)) {
      const m = /^\.\/([a-z_]+)$/.exec(source);
      if (m && STUB_SOURCE[m[1]] !== undefined) return 'stub:' + m[1];
      return null;
    }
    // crafting 发起的 UI 依赖导入 → 桩（crops2 同款）
    if (/crafting\.ts$/.test(norm)) {
      const m = /^\.\/(inventory|creative|player|input|audio|armor)$/.exec(source);
      if (m) return 'stub:' + m[1];
    }
    return null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { r81_geology: entryPath },
  platform: 'node',
  plugins: [stubPlugin as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
const bundlePath = path.join(tmpDir, 'r81_geology.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }

const { B, BT, blockGeoFor, RECIPES, matchRecipe, blockLoot, canHarvest, miningSeconds, PROBE_PICK,
  stampWorldgenExt, geodeCenter, genChunkData, setWorldGenContext, WORLDGEN_VERSION } = M;

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

type Geo = { attributes: { position: { array: Float32Array; count: number } } };

/* ===== 1. ext 号段：本体 963-995 / 三形 1024-1080 ===== */
check(BT.DEEPSLATE === 963 && BT.BLACKSTONE === 995 && BT.GEO_CUBE_IDS.length === 33
  && BT.GEO_CUBE_IDS[0] === 963 && BT.GEO_CUBE_IDS[32] === 995,
  '本体段 963-995 连续 33 块（GEO_CUBE_IDS 号段算术）');
check(BT.GEO_TRIAD_BASE === 1024 && BT.GEO_TRIAD_END === 1080 && BT.GEO_TRIAD_IDS.length === 57
  && BT.GEO_TRIAD_MATERIALS.length === 19,
  '三形段 1024-1080：19 材质 × 3 形 = 57 块');
check(BT.KERNEL_ID_COUNT === 2048 && BT.GEO_TRIAD_END < BT.KERNEL_ID_COUNT,
  '三形段顶 1080 < KERNEL_ID_COUNT 2048（表位宽零变化）');
const segIds = (reg: Record<string, unknown>, lo: number, hi: number): number[] =>
  Object.keys(reg).map(Number).filter(n => Number.isInteger(n) && n >= lo && n <= hi).sort((a, b) => a - b);
check(JSON.stringify(segIds(B.ITEMS, 963, 1080)) === JSON.stringify([]), 'ITEMS 在 963-1080 无条目（无撞号）');
check(JSON.stringify(segIds(B.BLOCKS, 963, 995)) === JSON.stringify(BT.GEO_CUBE_IDS),
  `BLOCKS 在 963-995 恰好 33 条目（got ${segIds(B.BLOCKS, 963, 995).length}）`);
const triadIds = segIds(B.BLOCKS, 1024, 1080);
check(JSON.stringify(triadIds) === JSON.stringify(BT.GEO_TRIAD_IDS),
  `BLOCKS 在 1024-1080 恰好 57 条目（got ${triadIds.length}）`);

/* ===== 2. 三形算术谓词（O(1) 号段算术） ===== */
check(BT.isGeoStair(1024) && BT.isGeoSlab(1025) && BT.isGeoWall(1026)
  && BT.isGeoStair(1027) && BT.isGeoSlab(1028) && BT.isGeoWall(1029),
  '三形段 (t-1024)%3 算术判形（1024 楼梯 / 1025 台阶 / 1026 墙，下一材质同构）');
check(!BT.isGeoTriad(1023) && !BT.isGeoTriad(1081) && !BT.isGeoTriad(999) && !BT.isGeoTriad(962),
  '三形段界外判别为 false（1023/1081/999/962）');
for (const id of BT.GEO_TRIAD_IDS) {
  const shp = (id - 1024) % 3;
  check(BT.isStairBlock(id) === (shp === 0) && BT.isSlabBlock(id) === (shp === 1) && BT.isWallBlock(id) === (shp === 2),
    `三形 ${id} isStair/isSlab/isWallBlock 判别一致`);
  check(BT.isDecoShape(id), `三形 ${id} isDecoShape 判别`);
}
// 全局不变量：DECO_SHAPE_IDS 与 isDecoShape 集合完全一致且无重复（R77 不变量延续）
{
  const decoShapeIds = Object.keys(B.BLOCKS).map(Number).filter(id => BT.isDecoShape(id));
  check(decoShapeIds.length === BT.DECO_SHAPE_IDS.length
    && decoShapeIds.every(id => BT.DECO_SHAPE_IDS.includes(id))
    && new Set(BT.DECO_SHAPE_IDS).size === BT.DECO_SHAPE_IDS.length,
    `DECO_SHAPE_IDS 与 isDecoShape 集合一致且无重复（${BT.DECO_SHAPE_IDS.length} = 42 + R81 57 块）`);
}

/* ===== 3. 本体注册语义（名称/tiles/硬度/drop 官方对齐） ===== */
const BODY_DEF: ReadonlyArray<readonly [number, string, string, number, number]> = [
  [BT.DEEPSLATE, '深板岩', 'Deepslate', 3, BT.COBBLED_DEEPSLATE],
  [BT.COBBLED_DEEPSLATE, '深板岩圆石', 'Cobbled Deepslate', 3.5, BT.COBBLED_DEEPSLATE],
  [BT.POLISHED_DEEPSLATE, '磨制深板岩', 'Polished Deepslate', 3.5, BT.POLISHED_DEEPSLATE],
  [BT.DEEPSLATE_BRICKS, '深板岩砖', 'Deepslate Bricks', 3.5, BT.DEEPSLATE_BRICKS],
  [BT.DEEPSLATE_TILES, '深板岩瓦', 'Deepslate Tiles', 3.5, BT.DEEPSLATE_TILES],
  [BT.TUFF, '凝灰岩', 'Tuff', 1.5, BT.TUFF],
  [BT.CALCITE, '方解石', 'Calcite', 0.75, BT.CALCITE],
  [BT.RED_SAND, '红沙', 'Red Sand', 0.5, BT.RED_SAND],
  [BT.RED_SANDSTONE, '红砂岩', 'Red Sandstone', 0.8, BT.RED_SANDSTONE],
  [BT.SMOOTH_RED_SANDSTONE, '平滑红砂岩', 'Smooth Red Sandstone', 2, BT.SMOOTH_RED_SANDSTONE],
  [BT.COARSE_DIRT, '砂土', 'Coarse Dirt', 0.5, BT.COARSE_DIRT],
  [BT.PODZOL, '灰化土', 'Podzol', 0.5, B.DIRT],
  [BT.MYCELIUM, '菌丝体', 'Mycelium', 0.6, B.DIRT],
  [BT.ROOTED_DIRT, '缠根泥土', 'Rooted Dirt', 0.5, B.DIRT],
  [BT.DIRT_PATH, '土径', 'Dirt Path', 0.65, B.DIRT],
  [BT.PRISMARINE_BRICKS, '海晶石砖', 'Prismarine Bricks', 1.5, BT.PRISMARINE_BRICKS],
  [BT.DARK_PRISMARINE, '暗海晶石', 'Dark Prismarine', 1.5, BT.DARK_PRISMARINE],
  [BT.BONE_BLOCK, '骨块', 'Bone Block', 2, BT.BONE_BLOCK],
  [BT.FROGLIGHT_OCHRE, '赭红蛙明灯', 'Ochre Froglight', 0.3, BT.FROGLIGHT_OCHRE],
  [BT.FROGLIGHT_VERDANT, '苔绿蛙明灯', 'Verdant Froglight', 0.3, BT.FROGLIGHT_VERDANT],
  [BT.FROGLIGHT_PEARLESCENT, '珍白蛙明灯', 'Pearlescent Froglight', 0.3, BT.FROGLIGHT_PEARLESCENT],
  [BT.NETHER_WART_BLOCK, '下界疣块', 'Nether Wart Block', 1, BT.NETHER_WART_BLOCK],
  [BT.WARPED_WART_BLOCK, '诡异疣块', 'Warped Wart Block', 1, BT.WARPED_WART_BLOCK],
  [BT.SHROOMLIGHT, '菌光体', 'Shroomlight', 1, BT.SHROOMLIGHT],
  [BT.BLACKSTONE, '黑石', 'Blackstone', 1.5, BT.BLACKSTONE],
];
for (const [id, name, en, hard, drop] of BODY_DEF) {
  const blk = B.BLOCKS[id];
  check(blk && blk.name === name && blk.en === en, `BLOCKS[${id}] 注册：${name} / ${en}`);
  check(blk.tiles.length === 6 && blk.tiles.every(t => Number.isInteger(t) && ((t >= 352 && t < 390) || t === 2)),
    `本体 ${id} 六面 tiles 落 R81 账本段 [352, 390)（灰化土/菌丝体/土径底面复用泥土 tile 2——GRASS_SWAMP 面序先例）`);
  check(blk.drop === drop, `本体 ${id} drop 对齐官方（${drop}）`);
  check(blk.hard === hard, `本体 ${id} 硬度对齐官方（${hard}）`);
}
const ORE_NAMES: ReadonlyArray<readonly [number, string, string]> = [
  [BT.DEEPSLATE_COAL_ORE, '深板岩煤矿石', 'Deepslate Coal Ore'],
  [BT.DEEPSLATE_IRON_ORE, '深板岩铁矿石', 'Deepslate Iron Ore'],
  [BT.DEEPSLATE_COPPER_ORE, '深板岩铜矿石', 'Deepslate Copper Ore'],
  [BT.DEEPSLATE_GOLD_ORE, '深板岩金矿石', 'Deepslate Gold Ore'],
  [BT.DEEPSLATE_REDSTONE_ORE, '深板岩红石矿石', 'Deepslate Redstone Ore'],
  [BT.DEEPSLATE_LAPIS_ORE, '深板岩青金石矿石', 'Deepslate Lapis Ore'],
  [BT.DEEPSLATE_DIAMOND_ORE, '深板岩钻石矿石', 'Deepslate Diamond Ore'],
  [BT.DEEPSLATE_EMERALD_ORE, '深板岩绿宝石矿石', 'Deepslate Emerald Ore'],
];
for (const [id, name, en] of ORE_NAMES) {
  const blk = B.BLOCKS[id];
  check(blk && blk.name === name && blk.en === en && blk.hard === 3, `深层矿石 ${id}：${name}（硬度 3 同母矿）`);
}
// 三形 tiles/硬度与母块一致（静态表与注册表对拍）
for (let m = 0; m < BT.GEO_TRIAD_MATERIALS.length; m++) {
  const mat = BT.GEO_TRIAD_MATERIALS[m]!;
  const mb = B.BLOCKS[mat];
  for (let s = 0; s < 3; s++) {
    const id = BT.geoTriadId(m, s);
    check(B.BLOCKS[id].tiles.join(',') === mb.tiles.join(','),
      `三形 ${id} tiles 与母块 ${mat} 一致（tile 复用零新槽）`);
    check(B.BLOCKS[id].hard === mb.hard, `三形 ${id} 硬度继承母块（${mb.hard}）`);
    check(B.BLOCKS[id].drop === id, `三形 ${id} 掉落自指`);
  }
}

/* ===== 4. 实心语义：EXT_GRID / EXT_SOLID / OPAQUE / EXT_TOP_HEIGHTS ===== */
for (const id of BT.GEO_CUBE_IDS) {
  check(BT.isExtGridBlock(id), `本体 ${id} 进 EXT_GRID（第0波数据区主通道）`);
  check(BT.EXT_SOLID.has(id), `本体 ${id} 进 EXT_SOLID`);
  check(B.BLOCKS[id] && BT.FLAGS[id] & BT.FLAG_OPAQUE, `本体 ${id} OPAQUE（内核 flags bit0）`);
}
check(BT.EXT_TOP_HEIGHTS.get(BT.DIRT_PATH) === 0.9375, '土径顶面 15/16 = 0.9375 进 EXT_TOP_HEIGHTS（官方）');
check(BT.EXT_TOP_HEIGHTS.get(BT.geoTriadId(0, 1)) === 0.5 && BT.EXT_TOP_HEIGHTS.get(BT.geoTriadId(18, 1)) === 0.5,
  '三形台阶（首/末材质）半格顶面 0.5 进 EXT_TOP_HEIGHTS');
check(!BT.EXT_TOP_HEIGHTS.has(BT.DEEPSLATE) && !BT.EXT_TOP_HEIGHTS.has(BT.geoTriadId(0, 0)),
  '本体/楼梯/墙整格不进 EXT_TOP_HEIGHTS');

/* ===== 5. 发光：蛙明灯 ×3 / 菌光体 EMISSION 15 ===== */
for (const id of [BT.FROGLIGHT_OCHRE, BT.FROGLIGHT_VERDANT, BT.FROGLIGHT_PEARLESCENT, BT.SHROOMLIGHT]) {
  check(B.EMISSION[id] === 15 && BT.EM[id] === 15, `发光块 ${id} EMISSION = 15（blocks/blocktables 双表一致）`);
}
check(B.EMISSION[BT.DEEPSLATE] === 0 && BT.EM[BT.TUFF] === 0, '深板岩/凝灰岩不发光');

/* ===== 6. blockGeoFor 多盒几何（R59 出盒模式，零新增几何代码） ===== */
{
  const stairG = blockGeoFor(BT.geoTriadId(0, 0)) as Geo;
  check(stairG && stairG.attributes.position.count === 72, '深板岩楼梯 3 盒 72 顶点（默认朝向 0=+x）');
  const slabG = blockGeoFor(BT.geoTriadId(11, 1)) as Geo;
  check(slabG && slabG.attributes.position.count === 24, '凝灰岩台阶 1 盒 24 顶点');
  const wallG = blockGeoFor(BT.geoTriadId(12, 2)) as Geo;
  check(wallG && wallG.attributes.position.count === 120, '方解石墙 5 盒 120 顶点（基座 + 四凸柱）');
  const cubeG = blockGeoFor(BT.DEEPSLATE) as Geo;
  check(cubeG && cubeG.attributes.position.count === 24, '深板岩整格兜底（活塞动画）24 顶点');
}

/* ===== 7. 配方（官方口径，matchRecipe 行为级） ===== */
check(RECIPES.length === 488, `配方计数 488 与 crafting_grid.ts 权威断言一致（444 + R83 +9）`);
const grid = (): Array<{ type: number; count: number } | null> => new Array(9).fill(null);
const put = (g: Array<{ type: number; count: number } | null>, idx: number, type: number) => { g[idx] = { type, count: 1 }; };
{
  // 深板岩圆石 2×2 → 4 磨制深板岩（官方 /w/Polished_Deepslate）
  const g = grid();
  put(g, 0, BT.COBBLED_DEEPSLATE); put(g, 1, BT.COBBLED_DEEPSLATE);
  put(g, 3, BT.COBBLED_DEEPSLATE); put(g, 4, BT.COBBLED_DEEPSLATE);
  const m = matchRecipe(g as never);
  check(m?.out.type === BT.POLISHED_DEEPSLATE && m.out.count === 4, '深板岩圆石 2×2 → 4 磨制深板岩（行为级）');
  // 深板岩链后两环
  const g2 = grid();
  put(g2, 0, BT.POLISHED_DEEPSLATE); put(g2, 1, BT.POLISHED_DEEPSLATE);
  put(g2, 3, BT.POLISHED_DEEPSLATE); put(g2, 4, BT.POLISHED_DEEPSLATE);
  check(matchRecipe(g2 as never)?.out.type === BT.DEEPSLATE_BRICKS, '磨制深板岩 2×2 → 4 深板岩砖');
  const g3 = grid();
  put(g3, 0, BT.DEEPSLATE_BRICKS); put(g3, 1, BT.DEEPSLATE_BRICKS);
  put(g3, 3, BT.DEEPSLATE_BRICKS); put(g3, 4, BT.DEEPSLATE_BRICKS);
  check(matchRecipe(g3 as never)?.out.type === BT.DEEPSLATE_TILES, '深板岩砖 2×2 → 4 深板岩瓦');
  // 红砂岩：4 红沙 2×2 → 1（官方 /w/Red_Sandstone）；红砂岩 → 4 切制红砂岩
  const g4 = grid();
  put(g4, 0, BT.RED_SAND); put(g4, 1, BT.RED_SAND); put(g4, 3, BT.RED_SAND); put(g4, 4, BT.RED_SAND);
  check(matchRecipe(g4 as never)?.out.type === BT.RED_SANDSTONE && matchRecipe(g4 as never)!.out.count === 1,
    '红沙 2×2 → 1 红砂岩（官方）');
  const g5 = grid();
  put(g5, 0, BT.RED_SANDSTONE); put(g5, 1, BT.RED_SANDSTONE);
  put(g5, 3, BT.RED_SANDSTONE); put(g5, 4, BT.RED_SANDSTONE);
  check(matchRecipe(g5 as never)?.out.type === BT.CUT_RED_SANDSTONE && matchRecipe(g5 as never)!.out.count === 4,
    '红砂岩 2×2 → 4 切制红砂岩（官方 cut 变体）');
  // 砂土：2 泥土 + 2 砂砾 shapeless → 4（官方 2×2 任意排列）
  const g6 = grid();
  put(g6, 0, B.DIRT); put(g6, 1, B.GRAVEL); put(g6, 4, B.DIRT); put(g6, 5, B.GRAVEL);
  const m6 = matchRecipe(g6 as never);
  check(m6?.out.type === BT.COARSE_DIRT && m6.out.count === 4, '砂土：2 泥土 + 2 砂砾 → 4（官方）');
  // 骨块：6 骨粉 2×3 → 1 / 1 → 9 骨粉（官方双向）
  const g7 = grid();
  for (const i of [0, 1, 3, 4, 6, 7]) put(g7, i, B.IT_BONE_MEAL);
  check(matchRecipe(g7 as never)?.out.type === BT.BONE_BLOCK, '骨块：6 骨粉 2×3 → 1（官方）');
  const g8 = grid();
  put(g8, 0, BT.BONE_BLOCK);
  const m8 = matchRecipe(g8 as never);
  check(m8?.out.type === B.IT_BONE_MEAL && m8.out.count === 9, '骨块 → 9 骨粉（官方双向）');
  // 下界疣块：2×2 下界疣 → 1 / 1 → 4（官方双向）
  const g9 = grid();
  put(g9, 0, B.IT_NETHER_WART); put(g9, 1, B.IT_NETHER_WART);
  put(g9, 3, B.IT_NETHER_WART); put(g9, 4, B.IT_NETHER_WART);
  check(matchRecipe(g9 as never)?.out.type === BT.NETHER_WART_BLOCK, '下界疣块：2×2 下界疣 → 1（官方）');
  const g10 = grid();
  put(g10, 0, BT.NETHER_WART_BLOCK);
  check(matchRecipe(g10 as never)?.out.type === B.IT_NETHER_WART
    && matchRecipe(g10 as never)!.out.count === 4, '下界疣块 → 4 下界疣（官方双向）');
  // 三形抽查：深板岩楼梯 6→4 / 台阶 3→6 / 墙 6→6（官方 Stairs/Slab/Wall 通用形状）
  const gs = grid();
  for (const idx of [0, 3, 4, 6, 7, 8]) put(gs, idx, BT.DEEPSLATE);
  check(matchRecipe(gs as never)?.out.type === BT.geoTriadId(0, 0)
    && matchRecipe(gs as never)!.out.count === 4, '深板岩楼梯：6× 深板岩 阶梯 6 格 → 4（官方 Stairs 形状）');
  const gsl = grid();
  put(gsl, 0, BT.TUFF); put(gsl, 1, BT.TUFF); put(gsl, 2, BT.TUFF);
  check(matchRecipe(gsl as never)?.out.type === BT.geoTriadId(11, 1)
    && matchRecipe(gsl as never)!.out.count === 6, '凝灰岩台阶：3× 凝灰岩 → 6（官方 Slab 形状）');
  const gw = grid();
  for (const idx of [0, 1, 3, 4, 6, 7]) put(gw, idx, BT.CALCITE);
  check(matchRecipe(gw as never)?.out.type === BT.geoTriadId(12, 2)
    && matchRecipe(gw as never)!.out.count === 6, '方解石墙：6× 方解石 2×3 → 6（官方 Wall 形状）');
}

/* ===== 8. 挖掘链（矿石变体对齐母矿 / 工具族扩展） ===== */
const det = (() => { let s = 1337; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
check(blockLoot(BT.DEEPSLATE, PROBE_PICK, det)[0]?.type === BT.COBBLED_DEEPSLATE,
  '深板岩挖掉深板岩圆石（官方，无精准）');
check(blockLoot(BT.DEEPSLATE_COAL_ORE, PROBE_PICK, det)[0]?.type === B.IT_COAL, '深板岩煤矿 → 煤炭（母矿链）');
check(blockLoot(BT.DEEPSLATE_IRON_ORE, PROBE_PICK, det)[0]?.type === B.IT_RAW_IRON, '深板岩铁矿 → 粗铁（母矿链）');
check(blockLoot(BT.DEEPSLATE_REDSTONE_ORE, PROBE_PICK, det)[0]?.type === B.IT_REDSTONE
  && blockLoot(BT.DEEPSLATE_REDSTONE_ORE, PROBE_PICK, det)[0]!.count >= 4
  && blockLoot(BT.DEEPSLATE_REDSTONE_ORE, PROBE_PICK, det)[0]!.count <= 5, '深板岩红石矿 → 4-5 红石粉（母矿链）');
check(blockLoot(BT.DEEPSLATE_LAPIS_ORE, PROBE_PICK, det)[0]?.type === B.IT_LAPIS
  && blockLoot(BT.DEEPSLATE_LAPIS_ORE, PROBE_PICK, det)[0]!.count >= 4, '深板岩青金矿 → 4-9 青金石 × 时运');
check(canHarvest(BT.DEEPSLATE_COAL_ORE, { kind: 'pick', tier: 1 }), '深板岩煤矿：木镐可采（level 1 同母矿）');
check(canHarvest(BT.DEEPSLATE_IRON_ORE, { kind: 'pick', tier: 2 })
  && !canHarvest(BT.DEEPSLATE_IRON_ORE, { kind: 'pick', tier: 1 }), '深板岩铁矿：石镐可采 / 木镐不可（level 2）');
check(canHarvest(BT.DEEPSLATE_DIAMOND_ORE, { kind: 'pick', tier: 3 })
  && !canHarvest(BT.DEEPSLATE_DIAMOND_ORE, { kind: 'pick', tier: 2 }), '深板岩钻石矿：铁镐可采 / 石镐不可（level 3）');
check(canHarvest(BT.RED_SAND) && canHarvest(BT.COARSE_DIRT) && canHarvest(BT.DIRT_PATH),
  '红沙/砂土/土径：无工具可采（官方 shovel 族，非 pickLevels）');
check(!canHarvest(BT.DEEPSLATE), '深板岩：无镐不可采（官方 stone tool）');
const axed = miningSeconds(BT.BONE_BLOCK, { kind: 'axe', speed: 6 });
const bare = miningSeconds(BT.BONE_BLOCK, null);
check(axed < bare, `骨块斧加速（axe ${axed}s < 徒手 ${bare}s，官方 Bone Block 斧最快）`);
// canPath / canTill
check(B.canPath(B.DIRT) && B.canPath(B.GRASS) && B.canPath(BT.COARSE_DIRT) && B.canPath(BT.PODZOL)
  && B.canPath(BT.MYCELIUM) && B.canPath(BT.ROOTED_DIRT) && B.canPath(B.GRASS_SWAMP) && B.canPath(B.GRASS_JUNGLE),
  'canPath 铲子压实集合（泥土/草/砂土/灰化土/菌丝体/缠根泥土 + 沼泽·丛林草变体）');
check(!B.canPath(B.STONE) && !B.canPath(B.SAND) && !B.canPath(BT.DIRT_PATH), 'canPath：石头/沙/土径不可再压实');
check(B.canTill(BT.PODZOL) && B.canTill(BT.MYCELIUM) && !B.canTill(BT.COARSE_DIRT),
  'canTill 扩展灰化土/菌丝体（官方 hoe → farmland）；砂土官方不可直接耕（需先转泥土）');

/* ===== 9. 世界生成：深板岩层 / 凝灰岩带 / 晶洞换装（真实 genChunkData + stampWorldgenExt） ===== */
check(WORLDGEN_VERSION === 38, 'WORLDGEN_VERSION = 38（第12波末地外岛/末地城/末地船 + 第15波紫水晶晶洞；缓存命名空间失效重建）');
setWorldGenContext(1337, false);
{
  const cx = 4, cz = -3;
  // genChunkData 返回纯 Uint16Array（parity 通道）——stampWorldgenExt 需要 Chunk 形状，
  // 包最小壳（stamp 通道只读写 cx/cz/data，ext 旁表由 stamp 惰性创建）。
  const c = { cx, cz, data: genChunkData(cx, cz) } as never as { cx: number; cz: number; data: Uint16Array; ext?: Map<number, number> };
  stampWorldgenExt(c);
  // 深板岩层：y 2-8 的非空气/非熔岩格 ∈ {DEEPSLATE, 深板岩矿 ×8}；基岩/洞穴空气/岩浆湖不动
  const DEEP_IDS = new Set<number>([BT.DEEPSLATE, BT.DEEPSLATE_COAL_ORE, BT.DEEPSLATE_IRON_ORE,
    BT.DEEPSLATE_COPPER_ORE, BT.DEEPSLATE_GOLD_ORE, BT.DEEPSLATE_REDSTONE_ORE, BT.DEEPSLATE_LAPIS_ORE,
    BT.DEEPSLATE_DIAMOND_ORE, BT.DEEPSLATE_EMERALD_ORE]);
  let deepCells = 0, bandCells = 0, tuffCells = 0, oreCells = 0;
  for (let y = 2; y <= 8; y++) for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const t = c.data![lx + lz * 16 + y * 256];
    if (t === 0 || t === 48) continue; // 洞穴空气 / 岩浆湖
    check(DEEP_IDS.has(t), `深板岩层 y=${y} 非空气格 ∈ {深板岩, 深板岩矿}（got ${t} @ ${lx},${y},${lz}）`);
    deepCells++;
    if (t >= BT.DEEPSLATE_COAL_ORE && t <= BT.DEEPSLATE_EMERALD_ORE) oreCells++;
  }
  check(deepCells > 1200 && oreCells > 0, `深板岩层落格量（deep=${deepCells}、矿石变体=${oreCells}，16×16×7 洞穴除外）`);
  // 凝灰岩混入带：y 9-14 非空气格 ∈ {STONE, TUFF, 母矿（y>8 矿石不换）, LAVA}；TUFF 全部命中 hash 门控
  const MOTHER_ORES = new Set<number>([17, 18, 19, 49, 50, 51, 207, 251]); // 煤/铁/钻石/金/铜/绿宝/红石/青金
  for (let y = 9; y <= 14; y++) for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const t = c.data![lx + lz * 16 + y * 256];
    if (t === 0) continue;
    check(t === 3 /* STONE */ || t === BT.TUFF || MOTHER_ORES.has(t) || t === 48,
      `凝灰岩带 y=${y} 非空气格 ∈ {石头, 凝灰岩, 母矿, 熔岩}（got ${t}）`);
    bandCells++;
    if (t === BT.TUFF) tuffCells++;
  }
  check(bandCells > 0 && tuffCells > 0, `凝灰岩混入带存在（band=${bandCells}、tuff=${tuffCells}）`);
  // 幂等：重放零变化
  const afterFirst = Uint16Array.from(c.data!);
  stampWorldgenExt(c);
  check(Buffer.from(afterFirst).equals(Buffer.from(c.data!)), '深板岩层重放幂等（零变化）');
}
// 晶洞换装：扫 geodeCenter 找一个晶洞，stamp 覆盖区块后断言外层玄武岩/中层方解石/内层紫水晶
{
  let geode: { x: number; y: number; z: number; r: number } | null = null;
  outer: for (let rx = 0; rx < 24; rx++) for (let rz = 0; rz < 24; rz++) {
    const g = geodeCenter(rx, rz);
    if (g) { geode = g; break outer; }
  }
  check(geode !== null, '晶洞存在（geodeCenter 确定性，128 格区域 ≈30%）');
  if (geode) {
    const g = geode as { x: number; y: number; z: number; r: number };
    const c = { cx: g.x >> 4, cz: g.z >> 4, data: genChunkData(g.x >> 4, g.z >> 4) } as never as { cx: number; cz: number; data: Uint16Array; ext?: Map<number, number> };
    stampWorldgenExt(c);
    let basalt = 0, calcite = 0, amethyst = 0;
    const r = Math.ceil(g.r);
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) {
      const wx = g.x + dx, wy = g.y + dy, wz = g.z + dz;
      if ((wx >> 4) !== (g.x >> 4) || (wz >> 4) !== (g.z >> 4)) continue;
      const t = c.data![(wx & 15) + (wz & 15) * 16 + wy * 256];
      if (t === BT.BASALT) basalt++;
      else if (t === BT.CALCITE) calcite++;
      else if (t === BT.AMETHYST_BLOCK) amethyst++;
    }
    check(basalt > 0 && calcite > 0 && amethyst > 0,
      `晶洞三层换装（玄武岩=${basalt} / 方解石=${calcite} / 紫水晶=${amethyst}）`);
  }
}

/* ===== 10. 创造库收录（源码级断言：creative.ts 顶层 DOM 依赖重，不入 bundle） ===== */
{
  const creativeSrc = readFileSync(path.join(root, 'src', 'creative.ts'), 'utf8');
  const R81_BODY = 'DEEPSLATE, COBBLED_DEEPSLATE, POLISHED_DEEPSLATE, DEEPSLATE_BRICKS, DEEPSLATE_TILES';
  check((creativeSrc.match(new RegExp(R81_BODY, 'g')) ?? []).length >= 2,
    'creative.ts：R81 深板岩系进 import + CREATIVE_ITEMS 总表（≥2 处）');
  check(creativeSrc.includes('FROGLIGHT_OCHRE, FROGLIGHT_VERDANT, FROGLIGHT_PEARLESCENT, SHROOMLIGHT, ...GEO_TRIAD_IDS')
    && creativeSrc.includes('...GEO_TRIAD_IDS, // R81：石材三形大补齐 57 块'),
    'creative.ts：R81 蛙明灯/菌光体 + 三形 57 块进总表与 deco 分类页');
  check(creativeSrc.includes('RED_SAND, COARSE_DIRT, PODZOL, MYCELIUM, ROOTED_DIRT, DIRT_PATH, // R81')
    && creativeSrc.includes('DEEPSLATE_COAL_ORE, DEEPSLATE_IRON_ORE, DEEPSLATE_COPPER_ORE, DEEPSLATE_GOLD_ORE'),
    'creative.ts：R81 红沙/泥土系 + 深层矿石进 nature 分类页');
  check(creativeSrc.includes('TUFF, CALCITE, BLACKSTONE, // R81') && creativeSrc.includes('PRISMARINE_BRICKS, DARK_PRISMARINE, BONE_BLOCK'),
    'creative.ts：R81 凝灰岩/方解石/黑石 + 海晶石砖/暗海晶石/骨块进 building 分类页');
}

console.log(`{"checks":${checks},"status":"PASS"}`);
