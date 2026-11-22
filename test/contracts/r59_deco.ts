/* 契约测试：R59 建筑装饰 III（楼梯/台阶/墙，ext 888-899）—— node 直跑：node test/contracts/r59_deco.ts
 *
 * 覆盖：
 *   1. ext 号段 888-899 无撞号：ITEMS 不占用；BLOCKS 段内恰好 12 条目
 *      （楼梯 888/891/894/897 / 台阶 889/892/895/898 / 墙 890/893/896/899 × 石砖/砂岩/砖/石英）。
 *   2. 图集守卫：tiles ≤ 351（8×44=352 槽已被 R52 用尽——全部 tile 复用换装：
 *      石砖 16 / 砂岩 17(顶59 底60) / 砖 13 / 石英 38，零新槽）。
 *   3. 注册与实心语义：12 块 BLOCKS 条目（名称/六面 tiles/掉落自指/硬度对齐母块）；
 *      EXT_SOLID 全收录；台阶部分顶面 0.5 进 EXT_TOP_HEIGHTS，楼梯/墙整格（无条目）；
 *      isStairBlock/isSlabBlock/isWallBlock/isDecoShape 判别。
 *   4. blockGeoFor 多盒几何（redstone_ext 出盒模式）：
 *      楼梯 3 盒（72 顶点：底 1/3 全底面 / 中 2/3 后半 / 顶全高后 1/3，朝向侧表登记生效）；
 *      台阶 1 盒（24 顶点，y ∈ {0, 0.5}）；墙 5 盒（120 顶点，基座顶 0.75 + 四凸柱顶 1）。
 *   5. 楼梯朝向：registerStairFacing 登记后几何按朝向翻转（+z 朝向顶阶 z ≥ 1/6）；
 *      resetRedstoneExtRuntime 清侧表 → 回退默认朝向 0=+x（读档回退语义）。
 *
 * 运行方式说明（同 r54_r55.ts 自打包模式）：redstone_ext.ts 的重依赖（world/render/atlas/
 * mesher_materials/lighting/weather/savedata/player/worldgen）与应用入口 main 以桩模块替换，
 * 且桩对「所有导入方」生效（不只 /src/redstone_ext）——否则 redstone_ext→crops→fx→mesher
 * 会把真实 atlas.ts 拉进图集（模块作用域建 canvas，导入即抛）；blocks/blocktables/
 * redstone_ext_rules/sticky_rules/piston_anim/tileuv/three 全走真实代码。
 * 假 DOM/BANNER 需覆盖整包图的模块作用域 DOM 触碰（详见 BANNER 注释）。
 */

import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'r59_deco_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import * as BT from '../../src/blocktables';
import { blockGeoFor, registerStairFacing, resetRedstoneExtRuntime } from '../../src/redstone_ext';
export { B, BT, blockGeoFor, registerStairFacing, resetRedstoneExtRuntime };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
globalThis.devicePixelRatio = 1;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.getComputedStyle = () => ({ display: 'block', getPropertyValue: () => '' });
// 契约只走纯逻辑路径，但整包图里仍有模块作用域的 DOM 触碰（menus.ts 的
// document.querySelector(...).closest(...)、brew/furnace 的 document.body.appendChild、
// main/input 的 window.addEventListener…）→ 假 DOM 需覆盖这些形状，否则导入即抛。
// 2D 上下文用 Proxy 兜底：任何未实现的绘制方法一律空转（契约不校验像素）。
const fakeCtx2d = () => {
  const known = {
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createConicGradient: () => ({ addColorStop() {} }),
    measureText: () => ({ width: 0 }),
  };
  const store = Object.create(null);
  return new Proxy(store, {
    get(t, p) {
      if (p in t) return t[p];
      if (p in known) return known[p];
      if (typeof p === 'symbol') return undefined;
      return () => {};
    },
    set(t, p, v) { t[p] = v; return true; },
  });
};
const fakeEl = () => {
  const el = { appendChild() {}, removeChild() {}, insertBefore() {}, append() {}, remove() {},
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    style: {}, dataset: {}, setAttribute() {}, getAttribute: () => null,
    getContext: (kind) => (kind === '2d' ? fakeCtx2d() : null),
    width: 0, height: 0, value: '', checked: false, textContent: '', innerHTML: '', title: '',
    selectedIndex: 0, children: [], childNodes: [], nextSibling: null, parentNode: null,
    options: [{ textContent: '', value: '' }, { textContent: '', value: '' }],
    getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }),
    closest: () => fakeEl(), querySelector: () => fakeEl(), querySelectorAll: () => [],
    focus() {}, blur() {}, click() {} };
  el.parentNode = el; // 元素自引用：parentNode.insertBefore(...) 链可空转
  return el;
};
globalThis.document = {
  getElementById: () => fakeEl(), createElement: () => fakeEl(),
  querySelector: () => fakeEl(), querySelectorAll: () => [],
  body: fakeEl(), documentElement: fakeEl(), pointerLockElement: null,
  title: '', visibilityState: 'visible',
  addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, exitPointerLock() {},
};
`;

/* —— 桩：redstone_ext.ts 的渲染/世界重依赖（契约只走 blockGeoFor 纯几何路径，不触模拟/渲染）——
 * 桩对「所有导入方」生效（不再只限 /src/redstone_ext）：redstone_ext → crops → fx → mesher →
 * stream 这条链会把真实 atlas.ts 拉进图集，而 atlas.ts 在模块作用域 createElement('canvas') +
 * getContext('2d')，契约的假 document 给不出 2d 上下文 → 导入即抛
 * "2D canvas context unavailable for atlas"。故下列 9 个浏览器/世界重依赖一律换桩。
 * 每个桩都按「图内真实消费者」补齐导出（缺一个就是 rolldown MISSING_EXPORT）：
 *   world            ← crops/redstone_ext/fx/mesher/stream/far_lod（getChunk/chunkEdits/applyChunkEdits/dirtyMeshes/flushDirtyMeshes）
 *   render           ← redstone_ext/wonder_fx/fx/mesher/entities/orbs/audio/far_lod（scene/camera/sunDir…）
 *   atlas            ← redstone_ext(atlasTex)/mesher(tileUV)/fx(tileAvg)/inventory(atlasCanvas,tileUV)
 *   mesher_materials ← redstone_ext(matFurniture)/mesher(matOpaque,matTerrain,matWater,matWaterDirect)+转出 uLightsUniform/uDayUniform/uTimeUniform
 *   lighting         ← crops/mesher/stream/redstone_ext（getLightRaw/relightRegion）
 *   weather          ← redstone_ext(weather)/crops(wCur)/fx(wCur)
 *   savedata         ← redstone_ext/achievements/entities（markSaveDirty 及存档序列化族）
 *   player           ← redstone_ext/wonder_fx/fx(isSolid)/mesher(BED_TOP_HEIGHT,opaqueCullNeighbor)
 *   worldgen         ← redstone_ext(heightAt)/mesher+stream(computeTops)/wasm worker(genChunkData,setWorldGenContext)
 */
/* 图内消费者从 worldgen 导入的地标/布局族（本契约不测世界生成，一律返回 null）。 */
const WORLDGEN_NULL_FNS = [
  'airshipCenter', 'airshipLayout', 'aqueductCenter', 'aqueductLayout', 'babelCenter', 'babelLayout',
  'bridgeCenter', 'bridgeLayout', 'cathedralCenter', 'cathedralLayout', 'circleCenter', 'citadelCenter',
  'colosseumCenter', 'colosseumLayout', 'colossusCenter', 'continentCenter', 'crystalCenter', 'desertTempleCenter',
  'dungeonCenter', 'dungeonNear', 'elevatorCenter', 'elevatorLayout', 'factoryCenter', 'factoryLayout',
  'gardensCenter', 'gardensLayout', 'gizaCenter', 'gizaLayout', 'heliosCenter', 'heliosLayout',
  'iglooCenter', 'invertedCenter', 'invertedLayout', 'jungleTempleCenter', 'lighthouseCenter',
  'lighthouseLayout', 'locateStructure', 'makeSet', 'megatowerCenter', 'megatowerLayout',
  'mineshaftCenter', 'monumentCenter', 'obeliskCenter', 'obeliskLayout', 'obeliskSpec', 'orbitalCenter',
  'orbitalLayout', 'outpostCenter', 'pantheonCenter', 'pantheonLayout', 'parthenonCenter',
  'parthenonLayout', 'pyramidCenter', 'ringCenter', 'ruinCenter', 'ruinedPortalCenter', 'skyCenter',
  'skycastleCenter', 'skycastleLayout', 'strongholdCenter', 'villageCenter', 'villageNear',
  'wallCenter', 'wallLayout', 'windmillCenter', 'windmillLayout', 'windmillSpec', 'witchHutCenter',
  'wizardCenter', 'wonderCenter', 'wreckCenter', 'zigguratCenter',
  'bastionCenter', 'fortressCenter', 'netherFossilSite', // R83 下界深化（entities/extworldgen 新导出）
];
const STUB_SOURCE: Record<string, string> = {
  world: `
const store = new Map();
export const chunks = new Map();
export const chunkEdits = new Map();
export const dirtyMeshes = new Map();
export const ckey = (cx, cz) => cx + ',' + cz;
export function getBlock(x, y, z) {
  if (y < 0 || y >= 512) return 0;
  return store.get(x + ',' + y + ',' + z) ?? 0;
}
export function setBlock(x, y, z, t) { store.set(x + ',' + y + ',' + z, t); }
export function getChunk() { return null; }
export function applyChunkEdits() {}
export function registerChunkExtCells() {} // 第0波：增量登记钩子（桩为 no-op）
export const ckeyDecode = () => [0, 0]; // 第0波：数值区块键反解（桩）
export function flushDirtyMeshes() {}
export function columnTops() { return new Map(); }
export function setSyncGenAnchor() {} // getBlock 同步重建边界锚点（桩为 no-op）
`,
  render: `
export const scene = { add() {}, remove() {}, traverse() {}, fog: null, background: null };
export const camera = {
  position: { x: 0, y: 0, z: 0, set() {}, copy() {}, addScaledVector() {} },
  rotation: { order: 'YXZ', x: 0, y: 0, z: 0 },
  fov: 75, aspect: 1, near: 0.1, far: 1700,
  add() {}, updateProjectionMatrix() {}, lookAt() {}, translateX() {}, translateY() {},
};
export const renderer = { domElement: {}, setSize() {}, setPixelRatio() {}, render() {} };
export const canvas = { style: {}, tabIndex: 0, width: 0, height: 0,
  focus() {}, requestPointerLock() {}, addEventListener() {}, removeEventListener() {}, getContext: () => null };
export const sunDir = { x: 0, y: 1, z: 0 };
export function ensureSmaa() {}
export function setSmaa() {}
export const smaaEnabled = false;
export const postProcessing = { pp: null };
export const CLOUD_PERIOD = 64;
export const DAY_TOP = 1; export const DAY_HOR = 0.2;
export const NIGHT_TOP = 0.05; export const NIGHT_HOR = 0.02;
export const SUNSET_TOP = 0.4; export const SUNSET_HOR = 0.15;
export const _topC = { r: 0, g: 0, b: 0 };
export const _horC = { r: 0, g: 0, b: 0 };
export const _grayC = { r: 0, g: 0, b: 0 };
export const uSkyTop = { value: null }; export const uSkyHor = { value: null };
export const uSunDir = { value: null }; export const uGlowAmt = { value: 0 };
export const skyGeo = null; export const skyWeights = null;
export const stars = null; export const sun = null; export const sunGlow = null; export const moon = null;
export const cloudTex = null; export const cloudTex2 = null;
export const cloudMat = null; export const cloudMat2 = null;
export const clouds = null; export const clouds2 = null;
export function smooth01(x) { return x; }
`,
  atlas: `
// atlas.ts 是 DOM 模块（模块作用域建 canvas + getContext('2d')），必须桩掉。
// tileUV/TILE_PAD 是 atlas.ts 对 ./tileuv 的转出（mesher.ts:12 从 './atlas' 取 tileUV），
// 这里按 src/tileuv.ts 原样实现同一公式（纯函数，数值与真实实现一致）。
export const TILE_PAD = 0.0006;
export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 44;
export const ATLAS_W = ATLAS_COLS * 128;
export const ATLAS_H = ATLAS_ROWS * 128;
export const tileCell = (t) => [t % ATLAS_COLS, (t / ATLAS_COLS) | 0];
export function tileUV(t) {
  const [cx, cy] = tileCell(t);
  const x0 = cx * 128 + 32, y0 = cy * 128 + 32;
  return [x0 / ATLAS_W + TILE_PAD, 1 - (y0 + 64) / ATLAS_H + TILE_PAD, (x0 + 64) / ATLAS_W - TILE_PAD, 1 - y0 / ATLAS_H - TILE_PAD];
}
export const atlasTex = {};
export const atlasCanvas = { width: ATLAS_W, height: ATLAS_H, getContext: () => null };
export const atlasCanvasW = ATLAS_W, atlasCanvasH = ATLAS_H;
export const tileAvg = [];
`,
  mesher_materials: `
export const uDayUniform = { value: 0 };
export const uLightsUniform = { value: [] };
export const uTimeUniform = { value: 0 };
export const uNightVision = { value: 0 };
export const matOpaque = {};
export const matTerrain = {};
export const matWater = {};
export const matFarTerrain = {};
export const matHorizon = {};
export const matWaterFar = {};
export const matWaterDirect = {};
export const matFurniture = {};
`,
  lighting: `
export function getLightRaw() { return 0xf0; }
export function relightRegion() {}
export function relightBlockDelta() {}
`,
  weather: `
export let weather = 'clear';
export const weatherTarget = 'clear';
export const wCur = { fogN: 0, fogF: 0, cloudO: 0, dim: 1, rain: 0, snow: 0, gray: 0 };
export function updateWeather() {}
export function setColumnTopSource() {}
export function setPrecipViewpointSource() {}
export const precipStats = { drops: 0 };
export function precipBlocked() { return false; }
export function columnTopAt() { return 0; }
export function updatePrecip() {}
export function _setWeather() {}
export function _setWeatherT() {}
`,
  savedata: `
export const saveDirty = false;
export const saveRevision = 0;
export function markSaveDirty() {}
export function clearSaveDirty() {}
export function serializeEdits() { return []; }
export function deserializeEdits() {}
export function serializeSlot() { return null; }
export function serializeSlots() { return []; }
export function deserializeSlot() {}
export function deserializeSlots() {}
export function serializeEntities() { return []; }
export function deserializeEntities() {}
export function serializeEffects() { return []; }
export function deserializeEffects() {}
export function serializeFurnaces() { return []; }
export function deserializeFurnaces() {}
export function serializeBrews() { return []; }
export function deserializeBrews() {}
export function serializeDispensers() { return []; }
export function deserializeDispensers() {}
export function serializeHoppers() { return []; }
export function deserializeHoppers() {}
export function validateSaveData() { return true; }
export function migrateSaveData() {}
export function remapLegacyItemId(t) { return t; }
export const MAX_ENCH_ENTRIES = 0;
export function validSlot() { return true; }
`,
  player: `
export const player = { pos: { x: 0.5, y: 64, z: 0.5 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 };
export const keys = {};
export const KEY_ALIAS = {};
export const respawnPos = { x: 0, y: 64, z: 0 };
export function setRespawnPos() {}
export function isSolid() { return false; }
export const BED_TOP_HEIGHT = 0.5625;
export const BED_FALL_DAMAGE_FACTOR = 1;
export function opaqueCullNeighbor() { return false; }
export function blockTopHeight() { return 1; }
export function drainFood() {}
export function addExhaustion() {}
export function physicsStep() {}
export let targetFov = 70;
export const SPAWN = { x: 0, y: 64, z: 0 };
`,
  worldgen: `
export function heightAt() { return 64; }
export function computeTops() {}
export function genChunkData() { return null; }
export function setWorldGenContext() {}
export function worldSeed() { return 1337; }
export function biomeAt() { return 'plains'; }
export function netherBiomeAt() { return 'nether_wasteland'; }
export function netherBiomeNameAt() { return 'Nether Wasteland'; }
export function cherryZone() { return false; }
export function overworldBiomeAt() { return 'plains'; }
export function overworldBiomeKeyAt() { return 'bPlains'; }
export function overworldBiomeNameAt() { return '平原'; }
export function trialChamberCenter() { return null; }
export function trialChamberVaultAt() { return false; }
export function campCenter() { return null; }
export function oceanRuinCenter() { return null; }
export function trailRuinsCenter() { return null; }
export function endCitySites() { return []; }
export function endObsidianPillars() { return []; }
export const SPAWN = { x: 0, y: 64, z: 0 };
export const StructureCenter = null;
` + WORLDGEN_NULL_FNS.map(n => `export function ${n}() { return null; }`).join('\n') + '\n',
  // main.ts 是应用入口（模块作用域 installDefaultDebugSurface() + 顶层 await initWasm/initCache/initSave
  // + animate 循环），只因 mesher.ts:24 `import { frameNo } from './main'` 被拉进契约图——
  // 它会让契约在导入期跑整段启动流程（含 DOM/IndexedDB/wasm），与被测逻辑无关，必须桩掉。
  main: 'export let frameNo = 0;',
};
const stubPlugin = {
  name: 'r59-deco-contracts-stubs',
  resolveId(source: string, importer: string | undefined) {
    // `?url` 是 Vite 专有后缀，裸 rolldown 不认——它把 './x.wasm?url' 当字面文件名去打开，
    // Windows 报 ERROR_INVALID_NAME（os error 123）。真实打包链里
    // mesher→stream→`new URL('./wasm/worker.ts', import.meta.url)` 会把 wasm/worker→wasm/kernel
    // 一并拉进来，于是 src/wasm/kernel.ts 的 `import wasmUrl from './mcvoxel.wasm?url'` 必然炸。
    // 契约不测 wasm 内核（wasmUrl 只在运行时 fetch），这里替换成占位 URL。
    if (/\.wasm\?url$/.test(source)) return 'stub:wasm-url';
    if (!importer) return null;
    // 9 个浏览器/世界重依赖对所有导入方换桩（见 STUB_SOURCE 注释）+ 应用入口 main。
    const m = /^\.\/(world|render|atlas|mesher_materials|lighting|weather|savedata|player|worldgen|main)$/.exec(source);
    if (m) return 'stub:' + m[1];
    return null;
  },
  load(id: string) {
    if (id === 'stub:wasm-url') return "export default 'mcvoxel.wasm';";
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { r59_deco: entryPath },
  platform: 'node',
  plugins: [stubPlugin as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
// 多分片输出：主入口与 worker 入口（stream 的 new URL('./wasm/worker.ts')）共享 worldgen/three，
// rolldown 会额外切出共享 chunk，入口 chunk 以相对路径 import 它们。
// 只落盘入口 chunk 会 ERR_MODULE_NOT_FOUND —— 其余分片必须一并写出（按本契约独立目录，避免并行契约互串）。
const outDir = path.join(tmpDir, 'r59_deco_out');
mkdirSync(outDir, { recursive: true });
const entryChunk = gen.output.find(c => c.isEntry) ?? gen.output[0];
for (const c of gen.output) {
  if (c === entryChunk) continue;
  writeFileSync(path.join(outDir, c.fileName), c.code);
}
const bundlePath = path.join(outDir, 'r59_deco.mjs');
writeFileSync(bundlePath, entryChunk.code);

const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }
try { rmSync(outDir, { recursive: true, force: true }); } catch { /* safe-delete：批量阈值可能 fail-closed */ }

const { B, BT, blockGeoFor, registerStairFacing, resetRedstoneExtRuntime } = M;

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
const EPS = 1e-6;

/* ===== 1. ext 号段 888-899 无撞号 + 注册 ===== */
check(BT.STAIRS_STONE_BRICKS === 888 && BT.SLAB_STONE_BRICKS === 889 && BT.WALL_STONE_BRICKS === 890
  && BT.STAIRS_SANDSTONE === 891 && BT.SLAB_SANDSTONE === 892 && BT.WALL_SANDSTONE === 893
  && BT.STAIRS_BRICKS === 894 && BT.SLAB_BRICKS === 895 && BT.WALL_BRICKS === 896
  && BT.STAIRS_QUARTZ === 897 && BT.SLAB_QUARTZ === 898 && BT.WALL_QUARTZ === 899,
  'ext 号段 888-899（石砖/砂岩/砖/石英 × 楼梯/台阶/墙）');
const segIds = (reg: Record<string, unknown>): number[] =>
  Object.keys(reg).map(Number).filter(n => Number.isInteger(n) && n >= 888 && n <= 899).sort((a, b) => a - b);
check(JSON.stringify(segIds(B.ITEMS)) === JSON.stringify([]), 'ITEMS 在 888-899 无条目（无撞号，nameOf 优先取 ITEMS）');
check(JSON.stringify(segIds(B.BLOCKS)) === JSON.stringify([888, 889, 890, 891, 892, 893, 894, 895, 896, 897, 898, 899]),
  `BLOCKS 在 888-899 恰好 12 条目（got ${JSON.stringify(segIds(B.BLOCKS))}）`);
const NAME_OF: Record<number, [string, string]> = {
  [BT.STAIRS_STONE_BRICKS]: ['石砖楼梯', 'Stone Brick Stairs'],
  [BT.SLAB_STONE_BRICKS]: ['石砖台阶', 'Stone Brick Slab'],
  [BT.WALL_STONE_BRICKS]: ['石砖墙', 'Stone Brick Wall'],
  [BT.STAIRS_SANDSTONE]: ['砂岩楼梯', 'Sandstone Stairs'],
  [BT.SLAB_SANDSTONE]: ['砂岩台阶', 'Sandstone Slab'],
  [BT.WALL_SANDSTONE]: ['砂岩墙', 'Sandstone Wall'],
  [BT.STAIRS_BRICKS]: ['砖楼梯', 'Brick Stairs'],
  [BT.SLAB_BRICKS]: ['砖台阶', 'Brick Slab'],
  [BT.WALL_BRICKS]: ['砖墙', 'Brick Wall'],
  [BT.STAIRS_QUARTZ]: ['石英楼梯', 'Quartz Stairs'],
  [BT.SLAB_QUARTZ]: ['石英台阶', 'Quartz Slab'],
  [BT.WALL_QUARTZ]: ['石英墙', 'Quartz Wall'],
};
for (const [id, [name, en]] of Object.entries(NAME_OF)) {
  const num = Number(id);
  const blk = B.BLOCKS[num];
  check(blk && blk.name === name && blk.en === en, `BLOCKS[${num}] 注册：${name} / ${en}`);
  check(blk.tiles.length === 6, `ext ${num} 六面 tiles`);
  check(blk.drop === num, `ext ${num} 掉落自指（挖出自身）`);
}

/* ===== 2. 图集守卫：tiles ≤ 351 全复用（零新槽） ===== */
const REUSE_TILES = new Set([16, 13, 17, 59, 60, 38]); // 石砖/砖/砂岩侧·顶·底/石英（母块既有槽）
for (const id of Object.keys(NAME_OF).map(Number)) {
  for (const t of B.BLOCKS[id].tiles) {
    check(Number.isInteger(t) && t >= 0 && t <= 351, `ext ${id} tile ${t} ≤ 351（图集 8×44=352 槽内）`);
    check(REUSE_TILES.has(t), `ext ${id} tile ${t} 为既有槽复用（${[...REUSE_TILES].join('/')}）`);
  }
}
check(JSON.stringify(B.BLOCKS[BT.STAIRS_STONE_BRICKS].tiles) === JSON.stringify([16, 16, 16, 16, 16, 16])
  && JSON.stringify(B.BLOCKS[BT.SLAB_BRICKS].tiles) === JSON.stringify([13, 13, 13, 13, 13, 13])
  && JSON.stringify(B.BLOCKS[BT.WALL_QUARTZ].tiles) === JSON.stringify([38, 38, 38, 38, 38, 38]), '石砖/砖/石英全 faces 单 tile 复用');
check(JSON.stringify(B.BLOCKS[BT.STAIRS_SANDSTONE].tiles) === JSON.stringify([17, 17, 59, 60, 17, 17])
  && JSON.stringify(B.BLOCKS[BT.SLAB_SANDSTONE].tiles) === JSON.stringify([17, 17, 59, 60, 17, 17])
  && JSON.stringify(B.BLOCKS[BT.WALL_SANDSTONE].tiles) === JSON.stringify([17, 17, 59, 60, 17, 17]),
  '砂岩族面序同母块 SANDSTONE（[+x,-x,顶,底,+z,-z] = 17/17/59/60/17/17）');
check(B.BLOCKS[BT.STAIRS_STONE_BRICKS].hard === 1.5 && B.BLOCKS[BT.STAIRS_SANDSTONE].hard === 0.8
  && B.BLOCKS[BT.STAIRS_BRICKS].hard === 2.0 && B.BLOCKS[BT.STAIRS_QUARTZ].hard === 0.8,
  '硬度对齐母块（石砖 1.5 / 砂岩 0.8 / 砖 2.0 / 石英 0.8）');

/* ===== 3. 实心语义：EXT_SOLID / EXT_TOP_HEIGHTS / 判别 ===== */
for (const id of Object.keys(NAME_OF).map(Number)) {
  check(BT.EXT_SOLID.has(id), `EXT_SOLID 收录 ext ${id}`);
}
check(JSON.stringify(Object.keys(NAME_OF).map(Number).filter(t => !BT.isDecoShape(t))) === '[]', 'isDecoShape 覆盖全部 12 块');
check(BT.isStairBlock(BT.STAIRS_STONE_BRICKS) && BT.isStairBlock(BT.STAIRS_QUARTZ)
  && !BT.isStairBlock(BT.SLAB_STONE_BRICKS) && !BT.isStairBlock(BT.WALL_QUARTZ), 'isStairBlock 判别（仅楼梯四族）');
check(BT.isSlabBlock(BT.SLAB_SANDSTONE) && BT.isSlabBlock(BT.SLAB_BRICKS)
  && !BT.isSlabBlock(BT.STAIRS_SANDSTONE) && !BT.isSlabBlock(BT.WALL_BRICKS), 'isSlabBlock 判别（仅台阶四族）');
check(BT.isWallBlock(BT.WALL_STONE_BRICKS) && BT.isWallBlock(BT.WALL_QUARTZ)
  && !BT.isWallBlock(BT.SLAB_QUARTZ) && !BT.isWallBlock(BT.STAIRS_BRICKS), 'isWallBlock 判别（仅墙四族）');
for (const slab of [BT.SLAB_STONE_BRICKS, BT.SLAB_SANDSTONE, BT.SLAB_BRICKS, BT.SLAB_QUARTZ]) {
  check(BT.EXT_TOP_HEIGHTS.get(slab) === 0.5, `台阶 ext ${slab} 部分顶面 0.5（半格碰撞，blockTopHeight 通道）`);
}
for (const id of [BT.STAIRS_STONE_BRICKS, BT.STAIRS_SANDSTONE, BT.STAIRS_BRICKS, BT.STAIRS_QUARTZ,
  BT.WALL_STONE_BRICKS, BT.WALL_SANDSTONE, BT.WALL_BRICKS, BT.WALL_QUARTZ]) {
  check(BT.EXT_TOP_HEIGHTS.get(id) === undefined, `楼梯/墙 ext ${id} 无部分顶面条目（整格近似，R41 探测器先例）`);
}

/* ===== 4. blockGeoFor 多盒几何 ===== */
// 台阶：单盒 24 顶点，全顶点 y ∈ {0, 0.5}（半格薄板，任务书 y0=0 y1=0.5 口径）
{
  const g = blockGeoFor(BT.SLAB_STONE_BRICKS) as Geo | null;
  check(!!g, 'blockGeoFor(台阶) 非空');
  if (g) {
    check(g.attributes.position.count === 24, `台阶单盒 24 顶点（got ${g.attributes.position.count}）`);
    const ys = new Set(verts(g).map(v => v[1]));
    check(ys.size === 2 && ys.has(0) && ys.has(0.5), '台阶顶点 y ∈ {0, 0.5}（半格薄板）');
  }
}
// 墙：5 盒（基座 + 四凸柱）120 顶点；基座顶 0.75（4 顶点）+ 四凸柱顶 1（16 顶点）
{
  const g = blockGeoFor(BT.WALL_STONE_BRICKS) as Geo | null;
  check(!!g, 'blockGeoFor(墙) 非空');
  if (g) {
    check(g.attributes.position.count === 120, `墙 5 盒 120 顶点（got ${g.attributes.position.count}）`);
    const at = (y: number) => verts(g).filter(v => Math.abs(v[1] - y) < EPS);
    check(at(1).length === 48, `墙四凸柱到顶（y=1 顶点 48 = 4 柱 × 12，got ${at(1).length}）`);
    check(at(0.75).length === 12, `墙基座顶 0.75（y=0.75 顶点 12 = 基座盒 y1，got ${at(0.75).length}）`);
    const pillarXs = new Set(at(1).map(v => v[0]));
    check(pillarXs.has(-0.375) && pillarXs.has(0.375), '凸柱落在四角（±0.125..±0.375）');
  }
}
// 楼梯：3 盒 72 顶点；默认朝向 0=+x（未登记坐标）→ 顶阶（y=1）全在 x ≥ 1/6（后 1/3）
{
  const g = blockGeoFor(BT.STAIRS_STONE_BRICKS) as Geo | null;
  check(!!g, 'blockGeoFor(楼梯) 非空（默认朝向 0=+x）');
  if (g) {
    check(g.attributes.position.count === 72, `楼梯 3 盒 72 顶点（got ${g.attributes.position.count}）`);
    const at = (y: number) => verts(g).filter(v => Math.abs(v[1] - y) < EPS);
    check(at(0).length === 12 && at(0).every(v => v[0] >= -0.5 - EPS && v[0] <= 0.5 + EPS),
      '底阶全底面（y=0 铺满 x -0.5..0.5）');
    check(at(1).length === 12 && at(1).every(v => v[0] >= 1 / 6 - EPS), '顶阶后 1/3（y=1 顶点全在 x ≥ 1/6）');
    check(at(2 / 3).length === 24 && at(2 / 3).every(v => v[0] >= -EPS), '中阶后半（y=2/3 顶点 24，x ≥ 0）');
  }
}
// 朝向登记：registerStairFacing(x,y,z, dx,dz) → 视线主轴 = 上升方向；+z 登记后顶阶翻到 z ≥ 1/6
{
  registerStairFacing(5, 64, 5, 0, 1); // 视线朝 +z → 上升方向 +z（dir 2）
  const g = blockGeoFor(BT.STAIRS_QUARTZ, 5, 64, 5) as Geo | null;
  check(!!g, 'blockGeoFor(楼梯, 登记坐标) 非空');
  if (g) {
    check(g.attributes.position.count === 72, '登记朝向后仍为 3 盒 72 顶点');
    const top = verts(g).filter(v => Math.abs(v[1] - 1) < EPS);
    check(top.every(v => v[2] >= 1 / 6 - EPS), '+z 朝向：顶阶（y=1）全在 z ≥ 1/6（上升方向背离放置者）');
  }
  // 未登记坐标 → 默认 0=+x（读档回退语义）
  const g0 = blockGeoFor(BT.STAIRS_QUARTZ, 99, 64, 99) as Geo | null;
  check(!!g0 && verts(g0).filter(v => Math.abs(v[1] - 1) < EPS).every(v => v[0] >= 1 / 6 - EPS),
    '未登记坐标回退默认朝向 0=+x');
}
/* ===== 5. resetRedstoneExtRuntime 清朝向侧表（测试隔离/读档回退） ===== */
{
  resetRedstoneExtRuntime();
  const g = blockGeoFor(BT.STAIRS_QUARTZ, 5, 64, 5) as Geo | null;
  check(!!g && verts(g).filter(v => Math.abs(v[1] - 1) < EPS).every(v => v[0] >= 1 / 6 - EPS),
    'reset 后朝向侧表清空 → 同坐标回退默认 0=+x（读档回退语义）');
}

console.log(JSON.stringify({ checks, status: 'PASS' }));
