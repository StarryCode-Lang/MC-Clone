/* 契约测试：R73 建筑装饰 VI（石材三形）+ R74 烹饪扩展（烟熏炉生效/烧烤链确认）
 * —— node 直跑：node test/contracts/r73_r74.ts
 *
 * 覆盖：
 *   1. R73 ext 号段 930-938 无撞号：ITEMS 不占用；BLOCKS 段内恰好 9 条目
 *      （安山岩楼梯 930/台阶 931/墙 932 / 闪长岩 933-935 / 花岗岩 936-938）。
 *   2. 图集守卫：tiles ≤ 351（8×44=352 槽已被 R52 用尽——全部 tile 复用换装：
 *      安山岩 → 石砖 16 / 闪长岩 → 石英 38 / 花岗岩 → 砖 13，零新槽）。
 *   3. 注册与实心语义：9 块 BLOCKS 条目（名称/六面 tiles/掉落自指/硬度对齐官方母石 1.5）；
 *      EXT_SOLID 收录 9 块三形；台阶部分顶面 0.5 进 EXT_TOP_HEIGHTS；
 *      isStairBlock/isSlabBlock/isWallBlock/isDecoShape 判别扩展。
 *   4. blockGeoFor 多盒几何（R59 出盒模式谓词扩展，零新增几何代码）：
 *      楼梯 3 盒（72 顶点，默认朝向 0=+x 顶阶 x ≥ 1/6）；台阶 1 盒（24 顶点，y ∈ {0, 0.5}）；
 *      墙 5 盒（120 顶点，基座顶 0.75 + 四凸柱顶 1）；registerStairFacing 朝向键缓存换几何。
 *   5. R74 烟熏炉生效（行为级）：isSmoker/isFurnace 谓词；烧烤链 isSmeltable 全覆盖；
 *      烟熏炉 2× 熔炼速度实测（生牛肉 5 步出炉 vs 熔炉生猪排同刻未出炉、10 步出炉）；
 *      燃烧外观——熔炉切 FURNACE_LIT(91)、烟熏炉无点亮变体保持 ext 632 身份。
 *
 * 运行方式说明（同 r59_de.ts / r61_deco2.ts / r67_r68.ts 自打包模式）：redstone_ext 的重依赖
 * （world/render/atlas/mesher_materials/lighting/weather/savedata/player/worldgen）与 furnace 的
 * 重依赖（config/inventory/creative/input/savedata/audio/fx/chest/stack_ops/experience）以桩模块
 * 替换；blocks/blocktables/redstone_rules/crops/redstone_ext/furnace 全走真实代码
 * （redstone_ext 的 crops 侧表 / R71 redstone_rules comparatorOutputColor 均为纯规则层零 world 依赖）。
 */

import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'r73_r74_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import * as BT from '../../src/blocktables';
import { blockGeoFor, registerStairFacing, resetRedstoneExtRuntime } from '../../src/redstone_ext';
import * as F from '../../src/furnace';
import { setBlock as worldSetBlock, getBlock as worldGetBlock, chunks } from '../../src/world';
export { B, BT, blockGeoFor, registerStairFacing, resetRedstoneExtRuntime, F, worldSetBlock, worldGetBlock, chunks };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, body: fakeEl(), pointerLockElement: null };
globalThis.performance = globalThis.performance || { now: () => 0 };
`;

/* —— 桩：redstone_ext.ts（渲染/世界重依赖）与 furnace.ts（容器/UI/音频重依赖）—— */
const STUB_SOURCE: Record<string, string> = {
  dripleaf: 'export function updateDripleaf() {} export function resetDripleafRuntime() {}', // R83：redstone_ext 新依赖（叶片状态机）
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
  render: 'export const scene = { add() {}, remove() {} };',
  atlas: 'export const atlasTex = {};',
  mesher_materials: 'export const matFurniture = {};',
  lighting: 'export function getLightRaw() { return 0xf0; }',
  weather: 'export let weather = \'clear\'; export const wCur = () => 0;',
  savedata: `export function markSaveDirty() {}
export function serializeFurnaces(m) { return JSON.stringify([...m]); }
export function deserializeFurnaces(s) { return new Map(); }`,
  player: `export const player = { pos: { x: 0.5, y: 64, z: 0.5 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 };
export const keys = {};`,
  worldgen: 'export function heightAt() { return 64; }',
  config: `
export const AC = null;
export const FANTASY_WORLD = true;
export let muted = false;
export function reducedMotion() { return false; }
export let dayTime = 800;
export const H = 512;
export const SEA = 34;
export const NETHER_WORLD = false;
export const END_WORLD = false;
export function T(k) { return k; }
export const creative = { enabled: false };
`,
  // furnace 专属桩（容器/输入/音频/粒子/经验——行为级熔炼只走 updateFurnaces 数据路径）
  inventory: `export const slots = new Array(9).fill(null);
export function updateHeld() {}
export function updateHotbar() {}`,
  creative: `export function iconFor(t) { return {}; }`,
  input: `export function _setMouseL() {} export function _setMouseR() {}
export function lockPointer() {} export function releaseGameInput() {}`,
  audio: `export const SND_RANGE = 16;
export function attenuationGain(d) { return 0.5; }
export function setFurnaceCrackle() {}
export function sndClick() {}
export function sndFurnaceCrackle() {}
export function playNoise() {}`,
  fx: `export function emitFlame() {} export function emitSmoke() {}
export function spawnDrop() {}`,
  chest: `export function drawStack() {} export function mergeInto(cur, held) { return held; }
export function makeCell(parent) {
  const el = { appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} }, style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 };
  return { el, cv: el, cnt: el };
}`,
  stack_ops: 'export function transferStack() {}',
  experience: `export function addXp(n) {} export function smeltXp(t) { return 0; }`,
};

const stubPlugin = {
  name: 'r73-r74-contracts-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    const norm = importer.replace(/\\/g, '/');
    // redstone_ext（渲染/世界/天气/光照/存档/玩家/世界生成）+ crops（同族重依赖）+ furnace（容器/UI/音频）
    if (norm.includes('/src/redstone_ext') || norm.includes('/src/crops') || norm.includes('/src/furnace') || norm.includes('/src/dripleaf')) {
      const m = /^\.\/(world|render|atlas|mesher_materials|lighting|weather|savedata|player|worldgen|config|inventory|creative|input|audio|fx|chest|stack_ops|experience)$/.exec(source);
      if (m) return 'stub:' + m[1];
    }
    // 入口文件的 world 引入指向桩（供烟熏炉行为级断言写世界方块）
    if (source === '../../src/world' && norm.includes('r73_r74_entry')) return 'stub:world';
    return null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { r73_r74: entryPath },
  platform: 'node',
  plugins: [stubPlugin as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'r73_r74.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }

const { B, BT, blockGeoFor, registerStairFacing, resetRedstoneExtRuntime, F, worldSetBlock, worldGetBlock, chunks } = M;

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

/* ===== 1. R73 ext 号段 930-938 无撞号 + 注册 ===== */
check(BT.STAIRS_ANDESITE === 930 && BT.SLAB_ANDESITE === 931 && BT.WALL_ANDESITE === 932
  && BT.STAIRS_DIORITE === 933 && BT.SLAB_DIORITE === 934 && BT.WALL_DIORITE === 935
  && BT.STAIRS_GRANITE === 936 && BT.SLAB_GRANITE === 937 && BT.WALL_GRANITE === 938,
  'ext 号段 930-938（安山岩/闪长岩/花岗岩 × 楼梯/台阶/墙）');
const segIds = (reg: Record<string, unknown>, lo: number, hi: number): number[] =>
  Object.keys(reg).map(Number).filter(n => Number.isInteger(n) && n >= lo && n <= hi).sort((a, b) => a - b);
check(JSON.stringify(segIds(B.ITEMS, 930, 938)) === JSON.stringify([]), 'ITEMS 在 930-938 无条目（无撞号）');
check(JSON.stringify(segIds(B.BLOCKS, 930, 938)) === JSON.stringify([930, 931, 932, 933, 934, 935, 936, 937, 938]),
  `BLOCKS 在 930-938 恰好 9 条目（got ${JSON.stringify(segIds(B.BLOCKS, 930, 938))}）`);
const NAME_OF: Record<number, [string, string]> = {
  [BT.STAIRS_ANDESITE]: ['安山岩楼梯', 'Andesite Stairs'],
  [BT.SLAB_ANDESITE]: ['安山岩台阶', 'Andesite Slab'],
  [BT.WALL_ANDESITE]: ['安山岩墙', 'Andesite Wall'],
  [BT.STAIRS_DIORITE]: ['闪长岩楼梯', 'Diorite Stairs'],
  [BT.SLAB_DIORITE]: ['闪长岩台阶', 'Diorite Slab'],
  [BT.WALL_DIORITE]: ['闪长岩墙', 'Diorite Wall'],
  [BT.STAIRS_GRANITE]: ['花岗岩楼梯', 'Granite Stairs'],
  [BT.SLAB_GRANITE]: ['花岗岩台阶', 'Granite Slab'],
  [BT.WALL_GRANITE]: ['花岗岩墙', 'Granite Wall'],
};
for (const [id, [name, en]] of Object.entries(NAME_OF)) {
  const num = Number(id);
  const blk = B.BLOCKS[num];
  check(blk && blk.name === name && blk.en === en, `BLOCKS[${num}] 注册：${name} / ${en}`);
  check(blk.tiles.length === 6, `ext ${num} 六面 tiles`);
  check(blk.drop === num, `ext ${num} 掉落自指（挖出自身）`);
}

/* ===== 2. 图集守卫：tiles ≤ 351 全复用（零新槽） ===== */
const REUSE_TILES = new Set([16, 38, 13]); // R59 石砖 16 / 石英 38 / 砖 13 既有槽（石材近缘换装）
for (const id of Object.keys(NAME_OF).map(Number)) {
  for (const t of B.BLOCKS[id].tiles) {
    check(Number.isInteger(t) && t >= 0 && t <= 351, `ext ${id} tile ${t} ≤ 351（图集 8×44=352 槽内）`);
    check(REUSE_TILES.has(t), `ext ${id} tile ${t} 为既有槽复用（石砖 16 / 石英 38 / 砖 13）`);
  }
}
check(JSON.stringify(B.BLOCKS[BT.STAIRS_ANDESITE].tiles) === JSON.stringify([16, 16, 16, 16, 16, 16])
  && JSON.stringify(B.BLOCKS[BT.SLAB_DIORITE].tiles) === JSON.stringify([38, 38, 38, 38, 38, 38])
  && JSON.stringify(B.BLOCKS[BT.WALL_GRANITE].tiles) === JSON.stringify([13, 13, 13, 13, 13, 13]),
  '石材三形全 faces 单 tile 复用（安山岩 16 / 闪长岩 38 / 花岗岩 13）');
check([BT.STAIRS_ANDESITE, BT.SLAB_ANDESITE, BT.WALL_ANDESITE, BT.STAIRS_DIORITE, BT.SLAB_DIORITE,
  BT.WALL_DIORITE, BT.STAIRS_GRANITE, BT.SLAB_GRANITE, BT.WALL_GRANITE].every(id => B.BLOCKS[id].hard === 1.5),
  '石材三形硬度对齐官方母石（1.5）');

/* ===== 3. 实心语义：EXT_SOLID / EXT_TOP_HEIGHTS / 判别 ===== */
const STONE_9 = [BT.STAIRS_ANDESITE, BT.SLAB_ANDESITE, BT.WALL_ANDESITE,
  BT.STAIRS_DIORITE, BT.SLAB_DIORITE, BT.WALL_DIORITE, BT.STAIRS_GRANITE, BT.SLAB_GRANITE, BT.WALL_GRANITE];
for (const id of STONE_9) {
  check(BT.EXT_SOLID.has(id), `ext ${id} 实心进 EXT_SOLID`);
  check(BT.isDecoShape(id), `ext ${id} isDecoShape 判别`);
}
check(BT.isStairBlock(BT.STAIRS_ANDESITE) && BT.isStairBlock(BT.STAIRS_DIORITE) && BT.isStairBlock(BT.STAIRS_GRANITE),
  'isStairBlock 纳入石材楼梯 930/933/936');
check(BT.isSlabBlock(BT.SLAB_ANDESITE) && BT.isSlabBlock(BT.SLAB_DIORITE) && BT.isSlabBlock(BT.SLAB_GRANITE),
  'isSlabBlock 纳入石材台阶 931/934/937');
check(BT.isWallBlock(BT.WALL_ANDESITE) && BT.isWallBlock(BT.WALL_DIORITE) && BT.isWallBlock(BT.WALL_GRANITE),
  'isWallBlock 纳入石材墙 932/935/938');
check(BT.DECO_SHAPE_IDS.includes(BT.STAIRS_ANDESITE) && BT.DECO_SHAPE_IDS.includes(BT.WALL_GRANITE)
  && BT.ANDESITE_SHAPE_IDS.every(id => BT.DECO_SHAPE_IDS.includes(id))
  && BT.DIORITE_SHAPE_IDS.every(id => BT.DECO_SHAPE_IDS.includes(id))
  && BT.GRANITE_SHAPE_IDS.every(id => BT.DECO_SHAPE_IDS.includes(id)),
  'DECO_SHAPE_IDS 收录 R73 石材三形 9 块（930-938）——只断言本轮贡献，总数随后续轮次增长（总数不变量在 r77_deco）');
for (const id of [BT.SLAB_ANDESITE, BT.SLAB_DIORITE, BT.SLAB_GRANITE]) {
  check(BT.EXT_TOP_HEIGHTS.get(id) === 0.5, `ext ${id} 台阶半格顶面 0.5 进 EXT_TOP_HEIGHTS`);
}
check(!BT.EXT_TOP_HEIGHTS.has(BT.STAIRS_ANDESITE) && !BT.EXT_TOP_HEIGHTS.has(BT.WALL_DIORITE),
  '楼梯/墙整格不进 EXT_TOP_HEIGHTS（整格碰撞近似，同 R59）');

/* ===== 4. blockGeoFor 多盒几何（R59 出盒模式，零新增几何代码） ===== */
const stairG = blockGeoFor(BT.STAIRS_ANDESITE) as Geo;
check(stairG && stairG.attributes.position.count === 72, '安山岩楼梯 3 盒 72 顶点（默认朝向 0=+x）');
const stairTopMaxX = Math.max(...verts(stairG).map(v => v[0]));
check(stairTopMaxX > 0.16, `楼梯顶阶贴 +x 高侧（max x = ${stairTopMaxX.toFixed(3)}）`);
const slabG = blockGeoFor(BT.SLAB_DIORITE) as Geo;
check(slabG && slabG.attributes.position.count === 24, '闪长岩台阶 1 盒 24 顶点');
const slabYs = new Set(verts(slabG).map(v => Math.round(v[1] * 8) / 8));
check(slabYs.size === 2 && slabYs.has(0) && slabYs.has(0.5), `台阶 y ∈ {0, 0.5}（got ${[...slabYs].join(',')}）`);
const wallG = blockGeoFor(BT.WALL_GRANITE) as Geo;
check(wallG && wallG.attributes.position.count === 120, '花岗岩墙 5 盒 120 顶点（基座 + 四凸柱）');
const wallMaxY = Math.max(...verts(wallG).map(v => v[1]));
check(wallMaxY === 1, `墙凸柱到顶（max y = ${wallMaxY}）`);
// 朝向侧表：登记 +z 朝向后几何换键（顶阶翻到 z 侧）
resetRedstoneExtRuntime();
registerStairFacing(3, 64, 3, 0, 1); // dz>0 → 上升方向 2=+z
const stairZ = blockGeoFor(BT.STAIRS_ANDESITE, 3, 64, 3) as Geo;
const stairZMaxZ = Math.max(...verts(stairZ).map(v => v[2]));
check(stairZMaxZ > 0.16, `朝向侧表生效：+z 上升楼梯顶阶贴 +z（max z = ${stairZMaxZ.toFixed(3)}）`);

/* ===== 5. R74 烟熏炉生效（谓词 + 行为级） ===== */
check(BT.isSmoker(BT.STATION_SMOKER), 'isSmoker(ext 632) 谓词');
check(BT.isFurnace(47) && BT.isFurnace(BT.FURNACE_LIT) && BT.isFurnace(BT.STATION_SMOKER),
  'isFurnace 覆盖熔炉全朝向/燃烧态 + 烟熏炉 632');
// 烧烤链（官方炉方全在册——R74 侦察确认无缺，仅去重鲑鱼重复条目）
check(F.isSmeltable(B.IT_PORK_RAW) && F.isSmeltable(B.IT_BEEF_RAW) && F.isSmeltable(B.IT_CHICKEN_RAW)
  && F.isSmeltable(B.IT_MUTTON_RAW) && F.isSmeltable(B.IT_COD) && F.isSmeltable(B.IT_SALMON),
  '烧烤链输入全覆盖（生猪排/生牛肉/生鸡肉/生羊肉/鳕鱼/鲑鱼）');
check(F.isFuel(B.IT_COAL), '煤为燃料（行为级点火用）');
check(F.isSmeltable(B.IT_CHORUS_FRUIT), '第12波炉方：紫颂果 → 爆裂紫颂果（isSmeltable）');

chunks.set('0,0', 1); // 烟熏炉/熔炉所在区块标记已加载（syncFurnaceLit 前置）

/* —— 行为级：烟熏炉 2× 熔炼速度（生牛肉 → 牛排）——
 * dt=1 步进：第 1 步点火（消耗 1 煤，burn=80s），此后 prog += 1×2/步 → 第 5 步 prog=10 出炉。 */
worldSetBlock(5, 64, 5, BT.STATION_SMOKER);
F.furnaceState.set('5,64,5', { i: { type: B.IT_BEEF_RAW, count: 1 }, f: { type: B.IT_COAL, count: 1 }, o: null, prog: 0, burn: 0, burnMax: 1 });
for (let i = 0; i < 5; i++) F.updateFurnaces(1);
const smokerSt = F.furnaceState.get('5,64,5');
check(smokerSt && smokerSt.o && smokerSt.o.type === B.IT_STEAK && smokerSt.o.count === 1,
  `烟熏炉 2×：5 步（≈5s）生牛肉出炉牛排 ×1（got ${smokerSt?.o ? smokerSt.o.type + '×' + smokerSt.o.count : 'none'}）`);
check(worldGetBlock(5, 64, 5) === BT.STATION_SMOKER, '烟熏炉燃烧中保持 ext 632 身份（无点亮变体，不切方块 ID）');

/* —— 行为级：熔炉 1× 熔炼速度（生猪排 → 熟猪排）——同刻 7 步未出炉、10 步出炉。
 * 烟熏炉第 5 步已出炉（上组断言过）——7 步对照点锁死速度差。 */
worldSetBlock(10, 64, 10, 47); // FURNACE
F.furnaceState.set('10,64,10', { i: { type: B.IT_PORK_RAW, count: 1 }, f: { type: B.IT_COAL, count: 1 }, o: null, prog: 0, burn: 0, burnMax: 1 });
for (let i = 0; i < 7; i++) F.updateFurnaces(1);
const furnaceSt7 = F.furnaceState.get('10,64,10');
check(furnaceSt7 && !furnaceSt7.o, `熔炉 1×：7 步同刻未出炉（烟熏炉同点已出炉——速度差 ×2）`);
check(worldGetBlock(10, 64, 10) === BT.FURNACE_LIT, '熔炉燃烧中切换 FURNACE_LIT(91)（点亮外观语义保留）');
for (let i = 0; i < 3; i++) F.updateFurnaces(1);
const furnaceSt10 = F.furnaceState.get('10,64,10');
check(furnaceSt10 && furnaceSt10.o && furnaceSt10.o.type === B.IT_PORKCHOP && furnaceSt10.o.count === 1,
  `熔炉 10 步（SMELT_SECONDS=10s）生猪排出炉熟猪排 ×1（got ${furnaceSt10?.o ? furnaceSt10.o.type + '×' + furnaceSt10.o.count : 'none'}）`);
check(worldGetBlock(5, 64, 5) === BT.STATION_SMOKER, '烟熏炉全程保持 ext 632（熔炉切点亮的同时身份不受污染）');

console.log(`{"checks":${checks},"status":"PASS"}`);
