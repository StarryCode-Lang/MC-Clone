/* 契约测试：R67+R68 农业 III + 装饰 V —— node 直跑：node test/contracts/r67_r68.ts
 *
 * 覆盖：
 *   1. ext 号段 921-929 无撞号：ITEMS 段内零条目（IT_SWEET_BERRIES=430 在物品段、不撞方块）；
 *      BLOCKS 段内恰好 9 条目（甜浆果丛 921 / 磨制黑石 922 / 玄武岩 923 / 黑石砖 924 /
 *      平滑石 925 / 平滑砂岩 926 / 切制砂岩 927 / 切制红砂岩 928 / 仙人掌 929）。
 *   2. 图集守卫：tiles ≤ 351（8×44=352 槽已被 R52 用尽——全部 tile 复用换装：
 *      甜浆果丛=虞美人 23 / 磨制黑石·黑石砖=黑曜石 39 / 玄武岩·平滑石=石头 3 /
 *      平滑·切制砂岩族=砂岩面序 17/59/60 / 仙人掌=绿色羊毛 89，零新槽）。
 *   3. 注册与实心语义：9 块 BLOCKS 条目（名称/六面 tiles/掉落语义）；EXT_SOLID 收录 8 块整格
 *      （R67_CUBE_IDS），甜浆果丛为十字面植物不收录；isSweetBerryBush/isCactus/isR67Cube 判别；
 *      IT_SWEET_BERRIES=430 注册（食物 2/0.4，官方 /w/Sweet_Berries）。
 *   4. 甜浆果丛（crops，官方 /w/Sweet_Berry_Bush）：耕地上 force 生长 0→3 封顶；非耕地不长；
 *      harvestSweetBerries 成熟掉 1-3（注入确定性 random 两端各拍一次）并回阶段 2；未成熟/非丛 → 0；
 *      bonemealBerryBush 阶段 +1 封顶（官方 bone meal advances one stage）；
 *      bonemealAdvance u8 旧口径不回归（∈ [stage+2, stage+5] 封顶 CROP_MAX_STAGE）。
 *   5. 仙人掌自动收获（crops，同瓜果断蒂 QoL 口径）：沙底 force 生长至柱高 3 封顶；
 *      柱高 ≥ 2 顶段登记自动断蒂（pendingCactusBreaks）；forceCactusBreaks 顶段清空 +
 *      掉 IT_DYE_GREEN（仙人掌绿染色）；底段保留 → 可再生长（AFK 闭环）；
 *      非沙底不生长（官方 Cactus needs sand）。
 *   6. blockGeoFor 出盒（redstone_ext）：8 整格单盒 24 顶点（y ∈ {0,1}）；甜浆果丛十字面
 *      8 顶点且高度随阶段缩放（幼株 0.3 → 成熟 1.0，阶段侧表 crops.berryStageOf）；
 *      紫颂植物 crossGeo 默认全高不回归。
 *
 * 运行方式说明（同 r61_deco2.ts / r54_r55.ts 自打包模式）：redstone_ext 的重依赖
 * （world/render/atlas/mesher_materials/lighting/weather/savedata/player/worldgen）与
 * crops 的重依赖（world/fx/audio/lighting/weather）以桩模块替换（同一 world 桩双服务）；
 * blocks/blocktables/crops/config/redstone_ext_rules/sticky_rules/piston_anim/tileuv/noise/three
 * 全走真实代码。interaction.ts 不在打包范围——种植/骨粉/右键采集接线由浏览器 autotest 覆盖，
 * 契约对拍 crops 层的同名接口（harvestSweetBerries/bonemealBerryBush）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'r67_r68_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import * as BT from '../../src/blocktables';
import {
  resetCrops, forceCropGrowth, notifyCrops, bonemealAdvance,
  bonemealBerryBush, harvestSweetBerries, berryStageOf,
  pendingCactusBreaks, forceCactusBreaks,
} from '../../src/crops';
import { blockGeoFor, resetRedstoneExtRuntime } from '../../src/redstone_ext';
import { setBlock as stubSetBlock, getBlock as stubGetBlock } from '../../src/world';
export { B, BT, resetCrops, forceCropGrowth, notifyCrops, bonemealAdvance,
  bonemealBerryBush, harvestSweetBerries, berryStageOf,
  pendingCactusBreaks, forceCactusBreaks, blockGeoFor, resetRedstoneExtRuntime, stubSetBlock, stubGetBlock };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/* —— 桩：crops.ts 与 redstone_ext.ts 的重依赖（world 桩双服务）——
 *  world 桩复刻真实 world.setBlock 的两行语义（同 r54_r55.ts）：t===AIR 时上方植物依附递归 +
 *  末尾 __cropsNotify 晚绑定；ext 方块（>255）同样按 Map 体素存取（真实 world 的旁表细节
 *  不在本契约范围——notifyCrops 靠该晚绑定收到 ext 方块写入）。 */
const STUB_SOURCE: Record<string, string> = {
  dripleaf: 'export function updateDripleaf() {} export function resetDripleafRuntime() {}',
  world: `
const store = new Map();
export const chunks = new Map();
export const ckey = (cx, cz) => cx + ',' + cz;
export const ckeyDecode = () => [0, 0]; // 第0波：数值区块键反解（桩）
export function getBlock(x, y, z) {
  if (y < 0 || y >= 512) return 0;
  return store.get(x + ',' + y + ',' + z) ?? 0;
}
export function setBlock(x, y, z, t) {
  const key = x + ',' + y + ',' + z;
  const old = store.get(key) ?? 0;
  if (t === 0) {
    const above = store.get(x + ',' + (y + 1) + ',' + z) ?? 0;
    if (globalThis.__isPlant && globalThis.__isPlant(above)) setBlock(x, y + 1, z, 0);
  }
  store.set(key, t);
  if (globalThis.__cropsNotify) globalThis.__cropsNotify(x, y, z, old, t);
}
`,
  fx: 'export function spawnDrop(x, y, z, type) { (globalThis.__drops ||= []).push({ x, y, z, type }); }',
  lighting: 'export function getLightRaw() { return 0xf0; }', // 天空光 15（作物光照门槛满足）
  audio: 'export function playNoise() {} export function sndClick() {}',
  weather: 'export const wCur = { rain: 0 }; export let weather = \'clear\';',
  render: 'export const scene = { add() {}, remove() {} };',
  atlas: 'export const atlasTex = {};',
  mesher_materials: 'export const matFurniture = {};',
  savedata: 'export function markSaveDirty() {}',
  player: 'export const player = { pos: { x: 0.5, y: 64, z: 0.5 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 };',
  worldgen: 'export function heightAt() { return 64; }',
};
const stubPlugin = {
  name: 'r67-r68-contracts-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    const norm = importer.replace(/\\/g, '/');
    const m = /^\.\/(world|fx|lighting|weather|audio|render|atlas|mesher_materials|savedata|player|worldgen|dripleaf)$/.exec(source);
    if (m && (norm.includes('/src/crops') || norm.includes('/src/redstone_ext'))) return 'stub:' + m[1];
    // 入口文件的 world 引入同样指向桩（供行为断言写世界方块）
    if (source === '../../src/world' && norm.includes('r67_r68_entry')) return 'stub:world';
    return null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { r67_r68: entryPath },
  platform: 'node',
  plugins: [stubPlugin as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'r67_r68.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }

const {
  B, BT, resetCrops, forceCropGrowth, notifyCrops, bonemealAdvance,
  bonemealBerryBush, harvestSweetBerries, berryStageOf,
  pendingCactusBreaks, forceCactusBreaks, blockGeoFor, resetRedstoneExtRuntime, stubSetBlock, stubGetBlock,
} = M;
(globalThis as Record<string, unknown>).__cropsNotify = notifyCrops;
(globalThis as Record<string, unknown>).__isPlant = B.isPlant;

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
function drops(): Array<{ x: number; y: number; z: number; type: number }> {
  return ((globalThis as Record<string, unknown>).__drops as Array<{ x: number; y: number; z: number; type: number }>) ?? [];
}
function clearDrops() { (globalThis as Record<string, unknown>).__drops = []; }

/* ===== 1. ext 号段 921-929 无撞号 + 注册 ===== */
check(BT.SWEET_BERRY_BUSH === 921
  && BT.POLISHED_BLACKSTONE === 922 && BT.BASALT === 923 && BT.BLACKSTONE_BRICKS === 924
  && BT.SMOOTH_STONE === 925 && BT.SMOOTH_SANDSTONE === 926
  && BT.CUT_SANDSTONE === 927 && BT.CUT_RED_SANDSTONE === 928
  && BT.CACTUS === 929, 'ext 号段 921-929（丛 921 / 黑石三件套 922-924 / 平滑·切制石族 925-928 / 仙人掌 929）');
const segIds = (reg: Record<string, unknown>, lo: number, hi: number): number[] =>
  Object.keys(reg).map(Number).filter(n => Number.isInteger(n) && n >= lo && n <= hi).sort((a, b) => a - b);
check(JSON.stringify(segIds(B.ITEMS, 921, 929)) === JSON.stringify([]), 'ITEMS 在 921-929 无条目（无撞号，nameOf 优先取 ITEMS）');
check(JSON.stringify(segIds(B.BLOCKS, 921, 929)) === JSON.stringify([921, 922, 923, 924, 925, 926, 927, 928, 929]),
  `BLOCKS 在 921-929 恰好 9 条目（got ${JSON.stringify(segIds(B.BLOCKS, 921, 929))}）`);
const NAME_OF: Record<number, [string, string]> = {
  [BT.SWEET_BERRY_BUSH]: ['甜浆果丛', 'Sweet Berry Bush'],
  [BT.POLISHED_BLACKSTONE]: ['磨制黑石', 'Polished Blackstone'],
  [BT.BASALT]: ['玄武岩', 'Basalt'],
  [BT.BLACKSTONE_BRICKS]: ['黑石砖', 'Blackstone Bricks'],
  [BT.SMOOTH_STONE]: ['平滑石', 'Smooth Stone'],
  [BT.SMOOTH_SANDSTONE]: ['平滑砂岩', 'Smooth Sandstone'],
  [BT.CUT_SANDSTONE]: ['切制砂岩', 'Cut Sandstone'],
  [BT.CUT_RED_SANDSTONE]: ['切制红砂岩', 'Cut Red Sandstone'],
  [BT.CACTUS]: ['仙人掌', 'Cactus'],
};
for (const [id, [name, en]] of Object.entries(NAME_OF)) {
  const num = Number(id);
  const blk = B.BLOCKS[num];
  check(blk && blk.name === name && blk.en === en, `BLOCKS[${num}] 注册：${name} / ${en}`);
  check(blk.tiles.length === 6, `ext ${num} 六面 tiles`);
}

/* ===== 2. 图集守卫：tiles ≤ 351 全复用（零新槽） ===== */
const REUSE_TILES = new Set([23, 39, 3, 17, 59, 60, 89]); // 虞美人/黑曜石/石头/砂岩面序/绿色羊毛既有槽
for (const id of Object.keys(NAME_OF).map(Number)) {
  for (const t of B.BLOCKS[id].tiles) {
    check(Number.isInteger(t) && t >= 0 && t <= 351, `ext ${id} tile ${t} ≤ 351（图集 8×44=352 槽内）`);
    check(REUSE_TILES.has(t), `ext ${id} tile ${t} 为既有槽复用（${[...REUSE_TILES].join('/')}）`);
  }
}
check(JSON.stringify(B.BLOCKS[BT.SWEET_BERRY_BUSH].tiles) === JSON.stringify([23, 23, 23, 23, 23, 23]),
  '甜浆果丛复用虞美人 tile 23（换装模式）');
check(JSON.stringify(B.BLOCKS[BT.CACTUS].tiles) === JSON.stringify([89, 89, 89, 89, 89, 89]),
  '仙人掌复用绿色羊毛 tile 89（换装模式）');
check(JSON.stringify(B.BLOCKS[BT.POLISHED_BLACKSTONE].tiles) === JSON.stringify([39, 39, 39, 39, 39, 39])
  && JSON.stringify(B.BLOCKS[BT.BLACKSTONE_BRICKS].tiles) === JSON.stringify([39, 39, 39, 39, 39, 39])
  && JSON.stringify(B.BLOCKS[BT.BASALT].tiles) === JSON.stringify([3, 3, 3, 3, 3, 3])
  && JSON.stringify(B.BLOCKS[BT.SMOOTH_STONE].tiles) === JSON.stringify([3, 3, 3, 3, 3, 3]),
  '黑石家族/平滑石全 faces 单 tile 复用（黑曜石 39 / 石头 3）');
check(JSON.stringify(B.BLOCKS[BT.SMOOTH_SANDSTONE].tiles) === JSON.stringify([17, 17, 59, 60, 17, 17])
  && JSON.stringify(B.BLOCKS[BT.CUT_RED_SANDSTONE].tiles) === JSON.stringify([17, 17, 59, 60, 17, 17]),
  '平滑/切制砂岩族复用砂岩面序 [17,17,59,60,17,17]（同母块 SANDSTONE 面序）');
// 硬度对齐官方词条
check(B.BLOCKS[BT.POLISHED_BLACKSTONE].hard === 2 && B.BLOCKS[BT.BASALT].hard === 1.25
  && B.BLOCKS[BT.BLACKSTONE_BRICKS].hard === 1.5 && B.BLOCKS[BT.SMOOTH_STONE].hard === 2
  && B.BLOCKS[BT.SMOOTH_SANDSTONE].hard === 2 && B.BLOCKS[BT.CUT_SANDSTONE].hard === 0.8
  && B.BLOCKS[BT.CUT_RED_SANDSTONE].hard === 0.8 && B.BLOCKS[BT.CACTUS].hard === 0.4
  && B.BLOCKS[BT.SWEET_BERRY_BUSH].hard === 0,
  '硬度对齐官方（磨制黑石 2 / 玄武岩 1.25 / 黑石砖 1.5 / 平滑石·平滑砂岩 2 / 切制砂岩族 0.8 / 仙人掌 0.4 / 丛 0）');
// 掉落语义：装饰 7 块掉自身；丛掉甜浆果；仙人掌掉自身
for (const id of [BT.POLISHED_BLACKSTONE, BT.BASALT, BT.BLACKSTONE_BRICKS, BT.SMOOTH_STONE,
  BT.SMOOTH_SANDSTONE, BT.CUT_SANDSTONE, BT.CUT_RED_SANDSTONE, BT.CACTUS]) {
  check(B.BLOCKS[id].drop === id, `ext ${id} 掉落自指（挖出自身）`);
}
check(B.BLOCKS[BT.SWEET_BERRY_BUSH].drop === B.IT_SWEET_BERRIES, '甜浆果丛破坏掉甜浆果（官方无精准采集不掉丛本体）');

/* ===== 3. 实心语义：EXT_SOLID / 判别 / IT_SWEET_BERRIES ===== */
const CUBES_8 = [BT.POLISHED_BLACKSTONE, BT.BASALT, BT.BLACKSTONE_BRICKS, BT.SMOOTH_STONE,
  BT.SMOOTH_SANDSTONE, BT.CUT_SANDSTONE, BT.CUT_RED_SANDSTONE, BT.CACTUS];
for (const id of CUBES_8) {
  check(BT.EXT_SOLID.has(id), `EXT_SOLID 收录 ext ${id}（整格实心）`);
  check(BT.isR67Cube(id), `isR67Cube 覆盖 ext ${id}`);
}
check(JSON.stringify([...BT.R67_CUBE_IDS].sort((a: number, b: number) => a - b))
  === JSON.stringify([...CUBES_8].sort((a, b) => a - b)), 'R67_CUBE_IDS 与 EXT_SOLID 展开同源（8 块整格）');
check(!BT.EXT_SOLID.has(BT.SWEET_BERRY_BUSH), '甜浆果丛非实心（十字面植物不碰撞——紫颂植物同族边界）');
check(BT.isSweetBerryBush(BT.SWEET_BERRY_BUSH) && !BT.isSweetBerryBush(BT.CACTUS), 'isSweetBerryBush');
check(BT.isCactus(BT.CACTUS) && !BT.isCactus(BT.SWEET_BERRY_BUSH), 'isCactus');
check(B.IT_SWEET_BERRIES === 430, 'IT_SWEET_BERRIES=430（IT_ELYTRA 429 之后首个空号）');
check(B.BLOCKS[B.IT_SWEET_BERRIES] === undefined && B.ITEMS[B.IT_SWEET_BERRIES] !== undefined,
  '物品 430 不撞方块（BLOCKS 无 430 条目，ITEMS 注册）');
const itBerries = B.ITEMS[B.IT_SWEET_BERRIES];
check(itBerries.name === '甜浆果' && itBerries.en === 'Sweet Berries', '甜浆果注册：甜浆果 / Sweet Berries');
check(itBerries.food === 2 && itBerries.sat === 0.4, '甜浆果食物 2/0.4（官方 /w/Sweet_Berries Food table）');

/* ===== 4. 甜浆果丛行为（crops） ===== */
{
  resetCrops(); clearDrops();
  // 种植（interaction 特判落 ext 921）→ 登记进随机刻集合（notifyCrops 路径）
  stubSetBlock(10, 10, 10, BT.FARMLAND_M7);
  stubSetBlock(10, 11, 10, BT.SWEET_BERRY_BUSH);
  check(stubGetBlock(10, 11, 10) === BT.SWEET_BERRY_BUSH, '丛落格 ext 921');
  check(berryStageOf(10, 11, 10) === 0, '种植即阶段 0 幼株（侧表默认）');
  for (let i = 0; i < 3; i++) forceCropGrowth(); // force 路径每调用 +1 阶段
  check(berryStageOf(10, 11, 10) === 3, '3 次 force 生长 0→3（官方 4 阶段 0-3）');
  for (let i = 0; i < 3; i++) forceCropGrowth();
  check(berryStageOf(10, 11, 10) === 3, '阶段 3 封顶（不再推进）');
  // 采集：成熟丛掉 1-3 甜浆果并回阶段 2（random 注入两端：0 → 1 颗 / 0.99 → 3 颗）
  const nHi = harvestSweetBerries(10, 11, 10, () => 0.99);
  check(nHi === 3, `成熟丛采集上限 3 颗（got ${nHi}）`);
  check(berryStageOf(10, 11, 10) === 2, '采集后回阶段 2（官方 harvest → age 2）');
  check(drops().length === 3 && drops().every(d => d.type === B.IT_SWEET_BERRIES)
    && drops().every(d => d.x === 10.5 && d.y === 11.3 && d.z === 10.5),
    '采集掉 3 颗甜浆果（IT_SWEET_BERRIES，落点格中心）');
  clearDrops();
  check(harvestSweetBerries(10, 11, 10, () => 0.99) === 0, '阶段 2 未成熟采集 → 0（无掉落）');
  check(drops().length === 0, '未成熟采集不掉落');
  for (let i = 0; i < 1; i++) forceCropGrowth(); // 阶段 2 → 3
  const nLo = harvestSweetBerries(10, 11, 10, () => 0);
  check(nLo === 1 && drops().length === 1, `采集下限 1 颗（got ${nLo}）`);
  clearDrops();
  // 骨粉：阶段 +1 封顶（官方 bone meal advances one stage）
  check(berryStageOf(10, 11, 10) === 2, '采集后停在阶段 2');
  check(bonemealBerryBush(10, 11, 10) === true && berryStageOf(10, 11, 10) === 3, '骨粉阶段 2→3（+1 阶段）');
  check(bonemealBerryBush(10, 11, 10) === false && berryStageOf(10, 11, 10) === 3, '成熟丛骨粉 → false（已封顶）');
  // 非耕地不长（生长前置：下方必须耕地）
  stubSetBlock(20, 10, 20, B.STONE);
  stubSetBlock(20, 11, 20, BT.SWEET_BERRY_BUSH);
  for (let i = 0; i < 5; i++) forceCropGrowth();
  check(berryStageOf(20, 11, 20) === 0, '非耕地支撑的丛不生长（任务口径：种植在耕地）');
  check(harvestSweetBerries(20, 11, 20) === 0, '幼株采集 → 0');
  // 非丛格：骨粉/采集均拒绝
  check(bonemealBerryBush(30, 11, 30) === false && harvestSweetBerries(30, 11, 30) === 0, '非丛格骨粉/采集 → false/0');
  // u8 作物骨粉旧口径不回归
  for (const stage of [0, 2, 5]) {
    const adv = bonemealAdvance(stage);
    check(adv >= stage + 2 && adv <= stage + 5, `bonemealAdvance(${stage}) ∈ [${stage + 2}, ${stage + 5}]（旧口径）`);
  }
  check(bonemealAdvance(6) <= BT.CROP_MAX_STAGE, 'bonemealAdvance 封顶 CROP_MAX_STAGE=7');
}

/* ===== 5. 仙人掌自动收获（crops，同瓜果断蒂 QoL） ===== */
{
  resetCrops(); clearDrops();
  stubSetBlock(30, 10, 30, B.SAND);
  stubSetBlock(30, 11, 30, BT.CACTUS);
  forceCropGrowth(); // 柱高 1 → 2：顶段 y12 登记自动断蒂
  check(stubGetBlock(30, 12, 30) === BT.CACTUS, '沙底仙人掌 force 生长 +1（柱高 2）');
  check(pendingCactusBreaks() >= 1, `柱高 ≥ 2 顶段登记自动断蒂（pending=${pendingCactusBreaks()}）`);
  forceCropGrowth(); // 柱高 2 → 3：顶段 y13 同样登记
  check(stubGetBlock(30, 13, 30) === BT.CACTUS, '柱高 3（自然生长上限）');
  for (let i = 0; i < 3; i++) forceCropGrowth();
  check(stubGetBlock(30, 14, 30) === 0, '柱高 3 封顶（不再生长）');
  const pendingBefore = pendingCactusBreaks();
  check(pendingBefore >= 2, `两段顶段均已登记（pending=${pendingBefore}）`);
  const nPop = forceCactusBreaks();
  check(nPop === pendingBefore, `forceCactusBreaks 结算全部登记顶段（${nPop}/${pendingBefore}）`);
  check(stubGetBlock(30, 12, 30) === 0 && stubGetBlock(30, 13, 30) === 0, '顶段断蒂后为空气');
  check(stubGetBlock(30, 11, 30) === BT.CACTUS, '底段保留（柱高 ≥ 2 才断蒂——农场可持续）');
  check(drops().length === nPop && drops().every(d => d.type === B.IT_DYE_GREEN),
    `断蒂掉仙人掌绿染色 ×${nPop}（IT_DYE_GREEN）`);
  clearDrops();
  check(pendingCactusBreaks() === 0, '结算后登记清空');
  // 断蒂后再生长（AFK 闭环）：底段（柱高 1）重新长到 2 → 再次登记断蒂
  forceCropGrowth();
  check(stubGetBlock(30, 12, 30) === BT.CACTUS && pendingCactusBreaks() === 1, '底段再生长 + 重新登记（循环闭环）');
  check(forceCactusBreaks() === 1 && stubGetBlock(30, 12, 30) === 0, '再断蒂掉绿染色（二次收获）');
  clearDrops();
  stubSetBlock(30, 10, 30, B.DIRT); // 拆沙底：柱 30 停止再生长（隔离后续断言——底段在则每拍重长）
  // 非沙底不生长（官方 Cactus needs sand）
  stubSetBlock(40, 10, 40, B.DIRT);
  stubSetBlock(40, 11, 40, BT.CACTUS);
  for (let i = 0; i < 5; i++) forceCropGrowth();
  check(stubGetBlock(40, 12, 40) === 0, '非沙底仙人掌不生长（官方 needs sand）');
  check(pendingCactusBreaks() === 0, '柱高 1 不登记断蒂（底段永不自毁）');
  // 仙人掌被破坏 → 断蒂登记作废（notifyCrops 清理）
  stubSetBlock(50, 10, 50, B.SAND);
  stubSetBlock(50, 11, 50, BT.CACTUS);
  forceCropGrowth();
  check(pendingCactusBreaks() === 1, '第二列柱高 2 登记断蒂');
  stubSetBlock(50, 12, 50, 0); // 手动挖掉顶段
  check(pendingCactusBreaks() === 0, '顶段被挖 → 该格断蒂登记作废');
  // resetCrops 隔离
  resetCrops();
  check(pendingCactusBreaks() === 0, 'resetCrops 清空仙人掌断蒂登记');
}

/* ===== 6. blockGeoFor 出盒（redstone_ext） ===== */
type Geo = { attributes: { position: { array: Float32Array; count: number } } };
const ysOf = (g: Geo): number[] => {
  const a = g.attributes.position.array, out: number[] = [];
  for (let i = 0; i < a.length; i += 3) out.push(a[i + 1]);
  return out;
};
const EPS = 1e-6;
/** y 值容差命中（position 是 Float32Array——0.3 等值经 f32 量化为 0.3000000119...）。 */
const hasY = (g: Geo, v: number): boolean => ysOf(g).some(y => Math.abs(y - v) < EPS);
// 8 整格立方：单盒 24 顶点（6 面 × 4），y ∈ {0, 1}
for (const id of CUBES_8) {
  const g = blockGeoFor(id) as Geo | null;
  check(!!g, `blockGeoFor(ext ${id}) 非空（整格立方出盒，R40 模式）`);
  if (g) {
    check(g.attributes.position.count === 24, `ext ${id} 单盒 24 顶点（got ${g.attributes.position.count}）`);
    const ys = new Set(ysOf(g));
    check(ys.size === 2 && ys.has(0) && ys.has(1), `ext ${id} 整格 y ∈ {0, 1}`);
  }
}
// 甜浆果丛：十字面 8 顶点，高度随阶段缩放（0 幼株 0.3 → 3 成熟 1.0）
{
  resetRedstoneExtRuntime();
  const g0 = blockGeoFor(BT.SWEET_BERRY_BUSH, 60, 64, 60) as Geo | null;
  check(!!g0, 'blockGeoFor(甜浆果丛) 非空（十字面出盒）');
  if (g0) {
    check(g0.attributes.position.count === 8, `丛十字面 8 顶点（2 对角面 × 4，got ${g0.attributes.position.count}）`);
    const ys = [...new Set(ysOf(g0))];
    check(ys.length === 2 && hasY(g0, 0) && hasY(g0, 0.3), `幼株高度 0.3（got [${ys.join(', ')}]）`);
  }
  // 种一丛并 force 长到阶段 3 → 高度 1.0；采集回阶段 2 → 0.75
  stubSetBlock(60, 63, 60, BT.FARMLAND_M7);
  stubSetBlock(60, 64, 60, BT.SWEET_BERRY_BUSH);
  for (let i = 0; i < 3; i++) forceCropGrowth();
  const g3 = blockGeoFor(BT.SWEET_BERRY_BUSH, 60, 64, 60) as Geo | null;
  check(!!g3 && ysOf(g3).every(y => y <= 1 + EPS) && hasY(g3, 1),
    `成熟丛高度 1.0（阶段 3）`);
  harvestSweetBerries(60, 64, 60, () => 0.99);
  const g2 = blockGeoFor(BT.SWEET_BERRY_BUSH, 60, 64, 60) as Geo | null;
  check(!!g2 && hasY(g2, 0.75), `采集后阶段 2 → 高度 0.75（阶段驱动渲染生效）`);
  // 紫颂植物 crossGeo 默认全高不回归（y1 默认 1）
  const gc = blockGeoFor(BT.CHORUS_PLANT) as Geo | null;
  check(!!gc && new Set(ysOf(gc)).has(1) && gc.attributes.position.count === 8, '紫颂植物十字面全高不回归（y1 默认 1）');
}

console.log(JSON.stringify({ checks, status: 'PASS' }));
