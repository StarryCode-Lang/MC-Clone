/* 契约测试：R83 下界深化（结构 / 矿石 / 传送门 / 灵魂火 / 巨型菌 / 玄武岩 / 重生锚 / 猪灵）
 * node 直跑：node test/contracts/r89_nether_deep.ts
 *
 * 覆盖（?world=nether 语义，banner 桩注入；nether2.ts 自打包模式扩展）：
 *   1. ext 2008-2047 注册完整性（BLOCKS/EXT_GRID/OPAQUE/EXT_SOLID/EMISSION；ITEMS 不撞号）
 *   2. 矿石：下界石英/金矿掉落 + 经验 + 采集等级 + 精准采集
 *   3. 下界要塞/堡垒遗迹/化石/废弃传送门：中心函数确定性 + extworldgen 盖章产物
 *   4. 巨型菌/菌类/灵魂火/下界疣自然生成 + 玄武岩柱/岩浆块 + 地表 h 不变（兼容 R78 契约）
 *   5. 多格传送门：2×3 内口识别、框架一圈校验、门体级联收集、8:1 坐标映射
 *   6. 重生锚充能/发光/重生消耗规则；哭泣黑曜石/灵魂火/灵魂灯笼/岩浆块发光
 *   7. 猪灵/猪灵蛮兵/岩浆怪生成表与数值 + 猪灵以物易物表
 *   8. WORLDGEN_VERSION 38
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'r89_nether_deep_entry.ts');
writeFileSync(entryPath, `
export { genChunkData, heightAt, netherBiomeAt, fortressCenter, bastionCenter, netherFossilSite } from '../../src/worldgen';
export { stampWorldgenExt } from '../../src/extworldgen';
export {
  NETHER_BRICKS, RED_NETHER_BRICKS, CRACKED_NETHER_BRICKS, CHISELED_NETHER_BRICKS,
  NETHER_BRICK_STAIRS, NETHER_BRICK_SLAB, NETHER_QUARTZ_ORE, NETHER_GOLD_ORE,
  SOUL_SOIL, CRYING_OBSIDIAN, GILDED_BLACKSTONE, RESPAWN_ANCHOR_BASE, RESPAWN_ANCHOR_END,
  RESPAWN_ANCHOR_LIT_BASE, respawnAnchorOf, respawnAnchorCharge, isRespawnAnchor,
  SOUL_TORCH, SOUL_TORCH_PX, SOUL_TORCH_NX, SOUL_TORCH_PZ, SOUL_TORCH_NZ, isSoulTorch, soulTorchIdForFace,
  SOUL_LANTERN, SOUL_FIRE, CRIMSON_STEM, WARPED_STEM, CRIMSON_FUNGUS, WARPED_FUNGUS,
  TWISTING_VINES, WEEPING_VINES, NETHER_SPROUTS, CRIMSON_ROOTS, WARPED_ROOTS,
  NETHER_WART_PLANT_BASE, NETHER_WART_PLANT_END, NETHER_WART_MAX_STAGE,
  netherWartStageOf, isNetherWartPlant, netherWartOfStage,
  POLISHED_BASALT, SMOOTH_BASALT, MAGMA_BLOCK, SPAWNER_BLAZE, NETHER_R83_GRID_IDS,
  isNetherR83Cube, isR83Plant, EXT_GRID, EXT_SOLID, EXT_TOP_HEIGHTS, OPAQUE_SET, EMISSION_TABLE,
  KERNEL_ID_COUNT,
} from '../../src/blocktables';
export {
  BLOCKS, ITEMS, IT_QUARTZ, IT_NETHER_BRICK, IT_SPAWN_EGG_PIGLIN, IT_SPAWN_EGG_PIGLIN_BRUTE, IT_GOLD_NUGGET,
  SPAWN_EGG_OF_MOB, AIR, STONE, BASALT, LAVA, CHEST, BONE_BLOCK, spawnerMobOf, spawnerIdOfMob,
} from '../../src/blocks';
export { blockLoot, canHarvest } from '../../src/mining';
export { blockXp } from '../../src/experience';
export { ENCH_SILK_TOUCH } from '../../src/enchants';
export {
  BARTER_TABLE, BARTER_SECONDS, barterLoot, MOB_BODY, mobMeleeDamage,
} from '../../src/mobrules';
export {
  PORTAL_SCALE, portalMappedCoord, portalScaleFor, findPortalInterior, collectPortalGates,
} from '../../src/portal_rules';
export {
  NETHER_BIOME_SPAWN_TABLES, netherBiomeSpawnPick, mobBaseHealth,
} from '../../src/entities';
export { NETHER_WORLD, WORLDGEN_VERSION } from '../../src/config';
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?world=nether&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
const fakeCtx = { fillStyle: '', drawImage() {}, clearRect() {}, fillRect() {} };
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => fakeCtx, width: 0, height: 0, textContent: '', title: '', parentNode: null });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null };
`;

const STUB_SOURCE: Record<string, string> = {
  render: 'export const scene = { add() {}, remove() {} };\n' +
    'export const camera = { position: { x: 0, y: 1.62, z: 0, isVector3: true } };',
  world: 'export const chunks = new Map();\n' +
    'export function getBlock() { return 0; }\nexport function setBlock() {}\n' +
    'export function ckey() { return ""; }\nexport const ckeyDecode = () => [0, 0];\nexport function getChunk() { return null; }',
  lighting: 'export function getLightRaw() { return 0; }',
  fx: 'export function burst() {}\nexport function emitSmoke() {}\nexport function spawnArrow() {}\nexport function spawnDrop() {}\nexport function spawnProj() {}\nexport function spawnParticles() {}',
  audio: 'export function playNoise() {}\nexport function playTone() {}\nexport function sndHurt() {}\n' +
    'export function sndMobAt() {} export function sndPatrolHorn() {}\nexport function sndSquid() {}\nexport function sndClick() {}\nexport function sndLand() {}\n' +
    'export function sndSplash() {}\nexport function sndStep() {}',
  input: 'export function _setMouseL() {}\nexport function _setMouseR() {}\nexport function lockPointer() {}\n' +
    'export function releaseGameInput() {}\nexport const sprintLatch = false;',
  interaction: 'export let target = null;\nexport function camDir() { return { x: 0, y: 0, z: 1 }; }',
  inventory: 'export const selIdx = 0;\nexport const slots = [];\nexport function updateHotbar() {}\nexport function updateHeld() {}\nexport function addItem() { return true; }',
  creative: 'export function showToast() {}\nexport function makePixIcon() { return { width: 16, height: 14 }; }',
  weather: 'export const weather = ["clear"];\nexport const wCur = { rain: 0, snow: 0 };',
  crops: 'export function trampleFarmland() {}\nexport function berryStageOf() { return 0; }',
  menus: 'export function heldItem() { return null; }',
  atlas: 'export const atlasTex = {};',
  mesher_materials: 'export const matFurniture = {};',
};
const leafStubs = {
  name: 'r89-nether-deep-leaf-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/')) return null;
    const m = /^\.\/(render|world|lighting|fx|audio|input|interaction|inventory|creative|weather|crops|menus|atlas|mesher_materials)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { r89: entryPath },
  platform: 'node',
  plugins: [leafStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'r89_nether_deep.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); } catch { /* safe-delete */ }

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const {
  genChunkData, heightAt, netherBiomeAt, fortressCenter, bastionCenter, netherFossilSite,
  stampWorldgenExt,
  NETHER_BRICKS, RED_NETHER_BRICKS, CRACKED_NETHER_BRICKS, CHISELED_NETHER_BRICKS,
  NETHER_BRICK_STAIRS, NETHER_BRICK_SLAB, NETHER_QUARTZ_ORE, NETHER_GOLD_ORE,
  SOUL_SOIL, CRYING_OBSIDIAN, GILDED_BLACKSTONE, RESPAWN_ANCHOR_BASE, RESPAWN_ANCHOR_END,
  RESPAWN_ANCHOR_LIT_BASE, respawnAnchorOf, respawnAnchorCharge, isRespawnAnchor,
  SOUL_TORCH, SOUL_TORCH_PX, SOUL_TORCH_NX, SOUL_TORCH_PZ, SOUL_TORCH_NZ, isSoulTorch, soulTorchIdForFace,
  SOUL_LANTERN, SOUL_FIRE, CRIMSON_STEM, WARPED_STEM, CRIMSON_FUNGUS, WARPED_FUNGUS,
  TWISTING_VINES, WEEPING_VINES, NETHER_SPROUTS, CRIMSON_ROOTS, WARPED_ROOTS,
  NETHER_WART_PLANT_BASE, NETHER_WART_PLANT_END, NETHER_WART_MAX_STAGE,
  netherWartStageOf, isNetherWartPlant, netherWartOfStage,
  POLISHED_BASALT, SMOOTH_BASALT, MAGMA_BLOCK, SPAWNER_BLAZE, NETHER_R83_GRID_IDS,
  isNetherR83Cube, isR83Plant, EXT_GRID, EXT_SOLID, EXT_TOP_HEIGHTS, OPAQUE_SET, EMISSION_TABLE,
  KERNEL_ID_COUNT,
  BLOCKS, ITEMS, IT_QUARTZ, IT_NETHER_BRICK, IT_SPAWN_EGG_PIGLIN, IT_SPAWN_EGG_PIGLIN_BRUTE, IT_GOLD_NUGGET,
  SPAWN_EGG_OF_MOB, AIR, STONE, BASALT, LAVA, CHEST, BONE_BLOCK, spawnerMobOf, spawnerIdOfMob,
  blockLoot, canHarvest, blockXp, ENCH_SILK_TOUCH,
  BARTER_TABLE, BARTER_SECONDS, barterLoot, MOB_BODY, mobMeleeDamage,
  PORTAL_SCALE, portalMappedCoord, portalScaleFor, findPortalInterior, collectPortalGates,
  NETHER_BIOME_SPAWN_TABLES, netherBiomeSpawnPick, mobBaseHealth,
  NETHER_WORLD, WORLDGEN_VERSION,
} = M;

/* ===== 1. 注册完整性 ===== */
check(NETHER_WORLD === true, '?world=nether → NETHER_WORLD');
check(WORLDGEN_VERSION === 38, `WORLDGEN_VERSION 38（got ${WORLDGEN_VERSION}）`);
check(KERNEL_ID_COUNT === 2048 && SPAWNER_BLAZE === 2047, '内核表 2048 且段尾 2047 = 烈焰刷怪笼');
const R83_IDS = [
  NETHER_BRICKS, RED_NETHER_BRICKS, CRACKED_NETHER_BRICKS, CHISELED_NETHER_BRICKS, NETHER_BRICK_STAIRS, NETHER_BRICK_SLAB,
  NETHER_QUARTZ_ORE, NETHER_GOLD_ORE, SOUL_SOIL, CRYING_OBSIDIAN, GILDED_BLACKSTONE,
  ...Array.from({ length: 5 }, (_, i) => RESPAWN_ANCHOR_BASE + i), SOUL_TORCH, SOUL_TORCH_PX, SOUL_TORCH_NX,
  SOUL_TORCH_PZ, SOUL_TORCH_NZ, SOUL_LANTERN, SOUL_FIRE, CRIMSON_STEM, WARPED_STEM, CRIMSON_FUNGUS,
  WARPED_FUNGUS, TWISTING_VINES, WEEPING_VINES, NETHER_SPROUTS, CRIMSON_ROOTS, WARPED_ROOTS,
  NETHER_WART_PLANT_BASE, NETHER_WART_PLANT_BASE + 1, NETHER_WART_PLANT_BASE + 2, NETHER_WART_PLANT_END,
  POLISHED_BASALT, SMOOTH_BASALT, MAGMA_BLOCK, SPAWNER_BLAZE,
];
check(new Set(R83_IDS).size === 40, `R83 占满 2008-2047 共 40 个 ID（got ${new Set(R83_IDS).size}）`);
check(R83_IDS.every(id => BLOCKS[id] !== undefined), '全部 R83 方块有 BLOCKS 注册条目（nameOf/tiles 不崩页）');
check(R83_IDS.every(id => ITEMS[id] === undefined), 'R83 方块 ID 不被 ITEMS 占用（nameOf 优先面零撞号）');
for (const id of [NETHER_BRICKS, NETHER_QUARTZ_ORE, RESPAWN_ANCHOR_BASE, SOUL_LANTERN, CRIMSON_STEM, SPAWNER_BLAZE]) {
  check(EXT_GRID.has(id) && OPAQUE_SET.has(id) && EXT_SOLID.has(id) && isNetherR83Cube(id), `${id} 整格数据区/不透明/实心`);
}
for (const id of [SOUL_FIRE, CRIMSON_FUNGUS, WARPED_FUNGUS, TWISTING_VINES, WEEPING_VINES, NETHER_SPROUTS,
  CRIMSON_ROOTS, WARPED_ROOTS, NETHER_WART_PLANT_BASE, NETHER_WART_PLANT_END]) {
  check(EXT_GRID.has(id) && !OPAQUE_SET.has(id) && isR83Plant(id), `${id} 十字植物数据区（非不透明）`);
}
for (const id of [SOUL_TORCH, SOUL_TORCH_PX, SOUL_TORCH_NX, SOUL_TORCH_PZ, SOUL_TORCH_NZ]) {
  check(isSoulTorch(id) && !EXT_GRID.has(id), `${id} 灵魂火把旁表状态件（非整格）`);
}
check(EXT_TOP_HEIGHTS.get(NETHER_BRICK_SLAB) === 0.5, '下界砖台阶半格顶面 0.5');
check(EMISSION_TABLE[SOUL_FIRE] === 10 && EMISSION_TABLE[SOUL_LANTERN] === 10
  && EMISSION_TABLE[CRYING_OBSIDIAN] === 10, '灵魂火/灵魂灯笼/哭泣黑曜石亮度 10');
check(EMISSION_TABLE[MAGMA_BLOCK] === 3, '岩浆块亮度 3');
check(EMISSION_TABLE[RESPAWN_ANCHOR_BASE] === undefined && EMISSION_TABLE[RESPAWN_ANCHOR_LIT_BASE] === 15
  && EMISSION_TABLE[RESPAWN_ANCHOR_END] === 15, '重生锚 0 充能不亮 / 1-4 充能亮度 15');
check(spawnerMobOf(SPAWNER_BLAZE) === 'blaze' && spawnerIdOfMob('blaze') === SPAWNER_BLAZE, '烈焰刷怪笼类型映射');
check(respawnAnchorOf(-1) === RESPAWN_ANCHOR_BASE && respawnAnchorOf(9) === RESPAWN_ANCHOR_END
  && respawnAnchorCharge(RESPAWN_ANCHOR_BASE + 2) === 2 && isRespawnAnchor(RESPAWN_ANCHOR_END)
  && !isRespawnAnchor(NETHER_BRICKS), '重生锚充能编码 0-4');
check(netherWartStageOf(NETHER_WART_PLANT_BASE) === 0 && netherWartStageOf(NETHER_WART_PLANT_END) === NETHER_WART_MAX_STAGE
  && netherWartOfStage(9) === NETHER_WART_PLANT_END && isNetherWartPlant(NETHER_WART_PLANT_BASE + 1)
  && !isNetherWartPlant(SOUL_FIRE), '下界疣 4 阶段编码');
check(soulTorchIdForFace(1, 0, 0) === SOUL_TORCH && soulTorchIdForFace(0, 1, 0) === SOUL_TORCH_PX
  && soulTorchIdForFace(0, -1, 0) === SOUL_TORCH_NX && soulTorchIdForFace(0, 0, 1) === SOUL_TORCH_PZ
  && soulTorchIdForFace(0, 0, -1) === SOUL_TORCH_NZ, '灵魂火把放置面编码');

/* ===== 2. 物品与掉落 ===== */
check(IT_QUARTZ === 1606 && IT_NETHER_BRICK === 1609, 'R83 物品段 1606/1609');
check(ITEMS[IT_QUARTZ]?.name === '下界石英' && ITEMS[IT_NETHER_BRICK]?.name === '下界砖', '石英/下界砖物品注册');
check(SPAWN_EGG_OF_MOB.get('piglin') === IT_SPAWN_EGG_PIGLIN
  && SPAWN_EGG_OF_MOB.get('piglin_brute') === IT_SPAWN_EGG_PIGLIN_BRUTE, '猪灵/蛮兵刷怪蛋映射');
const quartzDrops = blockLoot(NETHER_QUARTZ_ORE, { kind: 'pick', tier: 1 }, () => 0);
check(quartzDrops.length === 1 && quartzDrops[0]!.type === IT_QUARTZ && quartzDrops[0]!.count === 1, '石英矿掉 1 石英');
const goldDrops = blockLoot(NETHER_GOLD_ORE, { kind: 'pick', tier: 1 }, () => 0);
check(goldDrops.length === 1 && goldDrops[0]!.count === 2, '下界金矿掉 2 金粒（random=0）');
const goldMax = blockLoot(NETHER_GOLD_ORE, { kind: 'pick', tier: 1 }, () => 0.999);
check(goldMax[0]!.count === 6, '下界金矿掉 6 金粒（random→1）');
const gilded = blockLoot(GILDED_BLACKSTONE, { kind: 'pick', tier: 1 }, () => 0);
check(gilded[0]!.count === 2 && gilded[0]!.type === IT_GOLD_NUGGET, '鎏金黑石掉金粒 2');
const silkQuartz = blockLoot(NETHER_QUARTZ_ORE, { kind: 'pick', tier: 1 }, () => 0, [ENCH_SILK_TOUCH, 1]);
check(silkQuartz.length === 1 && silkQuartz[0]!.type === NETHER_QUARTZ_ORE, '石英矿精准采集掉本体');
const wartMature = blockLoot(NETHER_WART_PLANT_END, null, () => 0.999);
check(wartMature.length === 1 && wartMature[0]!.type === 305 && wartMature[0]!.count === 4, '成熟下界疣掉 4（random→1）');
const wartYoung = blockLoot(NETHER_WART_PLANT_BASE, null, () => 0.999);
check(wartYoung[0]?.count === 1, '未成熟下界疣掉 1');
check(canHarvest(NETHER_QUARTZ_ORE, { kind: 'pick', tier: 1 }) && canHarvest(NETHER_GOLD_ORE, { kind: 'pick', tier: 1 }),
  '下界矿石木镐可采');
check(!canHarvest(CRYING_OBSIDIAN, { kind: 'pick', tier: 3 }) && canHarvest(CRYING_OBSIDIAN, { kind: 'pick', tier: 4 }),
  '哭泣黑曜石需钻石镐');
check(blockXp(NETHER_QUARTZ_ORE, () => 0) === 2 && blockXp(NETHER_QUARTZ_ORE, () => 0.999) === 5, '石英矿经验 2-5');
check(blockXp(NETHER_GOLD_ORE, () => 0) === 2 && blockXp(NETHER_GOLD_ORE, () => 0.999) === 4, '下界金矿经验 2-4');

/* ===== 3. 传送门规则 ===== */
const frame = new Map<string, number>();
const key = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
for (let x = -1; x <= 2; x++) for (let y = -1; y <= 3; y++) {
  const isFrame = x === -1 || x === 2 || y === -1 || y === 3;
  frame.set(key(x, y, 0), isFrame ? 35 : AIR); // 35 = OBSIDIAN
}
const getF = (x: number, y: number, z: number) => frame.get(key(x, y, z)) ?? AIR;
const inter = findPortalInterior(getF, 0, -1, 0);
check(inter !== null && inter.axis === 'x' && inter.cells.length === 6, '2×3 内口识别（6 格）');
check(inter !== null && inter.minU === 0 && inter.maxU === 1 && inter.minY === 0 && inter.maxY === 2, '内口包围盒 2×3');
for (const [x, y, z] of inter?.cells ?? []) frame.set(key(x, y, z), 844); // PORTAL_GATE = 844
check(collectPortalGates(getF, 0, 0, 0).length === 6, '门体 6 邻级联收集 6 格');
check(findPortalInterior((x, y, z) => (x === 0 && y === 0 && z === 0 ? 35 : AIR), 0, 0, 0) === null, '单体框架（无内口）不点火');
check(PORTAL_SCALE === 8 && portalMappedCoord(64, true) === 8 && portalMappedCoord(64, false) === 512
  && portalMappedCoord(-9, true) === -2, '8:1 坐标映射（进入 floor(/8)，返回 ×8）');
check(portalScaleFor('natural', 'nether')?.(80) === 10 && portalScaleFor('nether', 'fantasy')?.(10) === 80
  && portalScaleFor('end', 'nether') === null, '维度切换缩放仅主世界↔下界');

/* ===== 4. 世界生成盖章 ===== */
const bidx = (lx: number, y: number, lz: number): number => lx + lz * 16 + y * 256;
const chunkWith = (cx: number, cz: number) => {
  const raw = genChunkData(cx, cz) as Uint16Array;
  const c = { cx, cz, data: raw.slice(), ext: undefined as Map<number, number> | undefined };
  stampWorldgenExt(c as never);
  return { raw, c };
};
const countId = (data: Uint16Array, id: number): number => {
  let n = 0; for (let i = 0; i < data.length; i++) if (data[i] === id) n++;
  return n;
};
// 要塞
let fort: { rx: number; rz: number; s: any } | null = null;
for (let rx = -30; rx <= 30 && !fort; rx++) for (let rz = -30; rz <= 30 && !fort; rz++) {
  const s = fortressCenter(rx, rz); if (s) fort = { rx, rz, s };
}
check(!!fort, '找到下界要塞中心（cell 160 门控）');
if (fort) {
  const { raw, c } = chunkWith(fort.s.x >> 4, fort.s.z >> 4);
  check(countId(c.data!, NETHER_BRICKS) + countId(c.data!, RED_NETHER_BRICKS) + countId(c.data!, CRACKED_NETHER_BRICKS) > 30,
    '要塞盖章下界砖 >30 格');
  check(countId(c.data!, SPAWNER_BLAZE) === 1, '要塞中心烈焰刷怪笼 1 座');
  let fortChests = 0;
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    const cc = dx === 0 && dz === 0 ? c : chunkWith((fort.s.x >> 4) + dx, (fort.s.z >> 4) + dz).c;
    fortChests += countId(cc.data!, CHEST);
  }
  check(fortChests >= 2, `要塞宝箱 ≥2（got ${fortChests}）`);
  // 地表 h 不变（R78 契约兼容）
  let surfaceOk = true;
  for (let lx = 0; lx < 16; lx++) for (let lz = 0; lz < 16; lz++) {
    const x = c.cx * 16 + lx, z = c.cz * 16 + lz, h = heightAt(x, z);
    if (h <= 2 || h >= 500) continue;
    const bio = netherBiomeAt(x, z), want = bio === 'soul_sand_valley' ? 946 : bio === 'crimson_forest' ? 947
      : bio === 'warped_forest' ? 948 : bio === 'basalt_deltas' ? 923 : STONE;
    const cur = c.data![bidx(lx, h, lz)];
    if (raw[bidx(lx, h, lz)] === STONE && cur !== want) surfaceOk = false;
  }
  check(surfaceOk, '要塞盖章不覆盖群系地表 h（R78 契约兼容）');
}
// 堡垒遗迹
let bast: { s: any } | null = null;
for (let rx = -30; rx <= 30 && !bast; rx++) for (let rz = -30; rz <= 30 && !bast; rz++) {
  const s = bastionCenter(rx, rz); if (s) bast = { s };
}
check(!!bast, '找到堡垒遗迹中心（cell 192 门控）');
if (bast) {
  const { c } = chunkWith(bast.s.x >> 4, bast.s.z >> 4);
  check(countId(c.data!, GILDED_BLACKSTONE) > 0 && countId(c.data!, LAVA) > 0 && countId(c.data!, CHEST) > 0,
    '堡垒遗迹含鎏金黑石/岩浆池/宝箱');
}
// 化石
let fos: any = null;
for (let rx = -40; rx <= 40 && !fos; rx++) for (let rz = -40; rz <= 40 && !fos; rz++) {
  const s = netherFossilSite(rx, rz); if (s) fos = s;
}
check(!!fos, '找到下界化石（灵魂沙谷/荒地地下）');
if (fos) {
  const { c } = chunkWith(fos.x >> 4, fos.z >> 4);
  check(countId(c.data!, BONE_BLOCK) >= 5, '化石骨块 ≥5 格');
}
// 矿石：连续采样区块总量
let quartzN = 0, goldN = 0, oreChunks = 0;
for (let cx = -3; cx <= 3; cx++) for (let cz = -3; cz <= 3; cz++) {
  const { c } = chunkWith(cx, cz);
  const q = countId(c.data!, NETHER_QUARTZ_ORE), g = countId(c.data!, NETHER_GOLD_ORE);
  quartzN += q; goldN += g; if (q + g > 0) oreChunks++;
}
check(quartzN > 0 && goldN > 0 && oreChunks >= 5, `下界矿石生成（石英 ${quartzN} / 金 ${goldN} / 含矿区块 ${oreChunks}）`);
// 确定性
{
  const a = chunkWith(1, 1), b = chunkWith(1, 1);
  let same = a.c.data!.length === b.c.data!.length;
  for (let i = 0; same && i < a.c.data!.length; i++) if (a.c.data![i] !== b.c.data![i]) same = false;
  const ea = a.c.ext ?? new Map(), eb = b.c.ext ?? new Map();
  if (ea.size !== eb.size) same = false;
  for (const [k, v] of ea) if (eb.get(k) !== v) same = false;
  check(same, 'extworldgen 重放确定性（数据区 + 旁表逐格一致）');
}

/* ===== 5. 植被/群系生成 ===== */
function findBiomeChunk(bio: string): [number, number] {
  for (let cx = -40; cx <= 40; cx++) for (let cz = -40; cz <= 40; cz++) {
    const x = cx * 16 + 8, z = cz * 16 + 8;
    if (netherBiomeAt(x, z) === bio && heightAt(x, z) > 34) return [cx, cz];
  }
  return [0, 0];
}
const [ccx, ccz] = findBiomeChunk('crimson_forest');
let stemN = 0, capN = 0, wartN = 0;
for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
  const { c } = chunkWith(ccx + dx, ccz + dz);
  stemN += countId(c.data!, CRIMSON_STEM);
  capN += countId(c.data!, 992); // NETHER_WART_BLOCK
  wartN += countId(c.data!, NETHER_WART_PLANT_BASE + NETHER_WART_MAX_STAGE);
}
check(stemN > 0 && capN > 0, `绯红森林巨型菌（菌柄 ${stemN} / 疣块冠 ${capN}）`);
check(wartN > 0, `绯红森林自然下界疣（${wartN} 株成熟）`);
const [wcx, wcz] = findBiomeChunk('warped_forest');
let wstemN = 0, wcapN = 0;
for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
  const { c } = chunkWith(wcx + dx, wcz + dz);
  wstemN += countId(c.data!, WARPED_STEM);
  wcapN += countId(c.data!, 993); // WARPED_WART_BLOCK
}
check(wstemN > 0 && wcapN > 0, `诡异森林巨型菌（菌柄 ${wstemN} / 疣块冠 ${wcapN}）`);
const [scx, scz] = findBiomeChunk('soul_sand_valley');
let fireN = 0;
for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
  const { c } = chunkWith(scx + dx, scz + dz);
  fireN += countId(c.data!, SOUL_FIRE);
}
check(fireN > 0, `灵魂沙谷灵魂火自然生成（${fireN} 格）`);
const [bcx, bcz] = findBiomeChunk('basalt_deltas');
let polN = 0, magmaN = 0;
for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
  const { c } = chunkWith(bcx + dx, bcz + dz);
  polN += countId(c.data!, POLISHED_BASALT);
  magmaN += countId(c.data!, MAGMA_BLOCK);
}
check(polN > 0, `玄武岩三角洲石柱林（磨制玄武岩柱顶 ${polN}）`);
check(magmaN > 0, `玄武岩三角洲岩浆块点缀（${magmaN}）`);

/* ===== 6. 生成表 / 生物数值 / 以物易物 ===== */
const NETHER_BIOMES = ['crimson_forest', 'warped_forest', 'soul_sand_valley', 'basalt_deltas', 'nether_wasteland'] as const;
for (const b of NETHER_BIOMES) {
  const table = NETHER_BIOME_SPAWN_TABLES[b] as ReadonlyArray<readonly [string, number]>;
  const sum = table.reduce((s, e) => s + e[1], 0);
  check(Math.abs(sum - 1) < 1e-9, `${b} 生成表权重归一（${sum}）`);
  const set = new Set(table.map(e => e[0]));
  let pickOk = true, seen = new Set<string>();
  for (let i = 0; i < 256; i++) {
    const p = netherBiomeSpawnPick(b, (i * 0.61803398875) % 1);
    if (!set.has(p)) pickOk = false;
    seen.add(p);
  }
  check(pickOk && seen.size === set.size, `${b} 生成表输出全覆盖`);
}
const crimsonSet = new Set((NETHER_BIOME_SPAWN_TABLES.crimson_forest as ReadonlyArray<readonly [string, number]>).map(e => e[0]));
const basaltSet = new Set((NETHER_BIOME_SPAWN_TABLES.basalt_deltas as ReadonlyArray<readonly [string, number]>).map(e => e[0]));
const wasteSet = new Set((NETHER_BIOME_SPAWN_TABLES.nether_wasteland as ReadonlyArray<readonly [string, number]>).map(e => e[0]));
check(crimsonSet.has('piglin'), '绯红森林生成猪灵');
check(basaltSet.has('magma_cube'), '玄武岩三角洲生成岩浆怪');
check(wasteSet.has('piglin_brute'), '荒地生成猪灵蛮兵');
check(mobBaseHealth('piglin') === 16 && mobBaseHealth('piglin_brute') === 50, '猪灵 16 HP / 蛮兵 50 HP');
check(MOB_BODY.piglin.w === 0.6 && MOB_BODY.piglin.h === 1.95 && MOB_BODY.piglin_brute.h === 1.95, '猪灵 hitbox');
check(mobMeleeDamage('piglin', 2) === 8 && mobMeleeDamage('piglin_brute', 2) === 13, '猪灵金剑 8 / 蛮兵金斧 13（普通档）');
check(BARTER_SECONDS === 6, '以物易物回礼 6 秒');
const barterSum = BARTER_TABLE.reduce((s, e) => s + e.weight, 0);
check(Math.abs(barterSum - 1) < 1e-9, `以物易物权重归一（${barterSum}）`);
check(BARTER_TABLE.length === 19, `官方全表 19 项（数据包 gameplay/piglin_bartering，总权重 469；got ${BARTER_TABLE.length}）`);
let barterOk = true;
for (let i = 0; i < 512; i++) {
  const got = barterLoot(() => i / 512);
  const entry = BARTER_TABLE.find(e => e.type === got.type);
  if (!entry || got.count < entry.min || got.count > entry.max) barterOk = false;
}
check(barterOk, '以物易物 512 连掷输出在表内且数量合法');
const firstBarter = barterLoot(() => 0);
check(firstBarter.type === BARTER_TABLE[0]!.type, 'r=0 命中首项（确定性端点）');

console.log(JSON.stringify({ checks, status: 'PASS' }));