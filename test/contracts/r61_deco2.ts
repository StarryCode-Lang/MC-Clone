/* 契约测试：R61 建筑装饰 IV + environment challenge —— node 直跑：node test/contracts/r61_deco2.ts
 *
 * 覆盖：
 *   1. ext 号段 900-920 无撞号：ITEMS 不占用；BLOCKS 段内恰好 21 条目
 *      （染色陶瓦楼梯 900/903/906/909/912 / 台阶 901/904/907/910/913 / 墙 902/905/908/911/914
 *      × 白/橙/红/黑/青五主色 + 染色玻璃板新 6 色 915-920）。
 *   2. 图集守卫：tiles ≤ 351（8×44=352 槽已被 R52 用尽——全部 tile 复用换装：
 *      R39 染色陶瓦段 189-204 取白 189/橙 190/青 198/红 203/黑 204；
 *      R39b 染色玻璃段 221-236 取品红 223/黄绿 226/粉 227/灰 228/淡灰 229/棕 233，零新槽）。
 *   3. 注册与实心语义：21 块 BLOCKS 条目（名称/六面 tiles/掉落自指/硬度对齐母块
 *      陶瓦 1.25 / 玻璃板 0.3）；EXT_SOLID 收录 15 块三形、玻璃板薄片不收录；
 *      台阶部分顶面 0.5 进 EXT_TOP_HEIGHTS；isStairBlock/isSlabBlock/isWallBlock/
 *      isDecoShape/isStainedPane 判别。
 *   4. blockGeoFor 多盒几何（R59 出盒模式谓词扩展，零新增几何代码）：
 *      楼梯 3 盒（72 顶点，默认朝向 0=+x 顶阶 x ≥ 1/6）；台阶 1 盒（24 顶点，y ∈ {0, 0.5}）；
 *      墙 5 盒（120 顶点，基座顶 0.75 + 四凸柱顶 1）；玻璃板 1 盒（24 顶点全高薄板厚 1/16，
 *      轴向邻接判定：z 邻实心 → 沿 z 摊开 x 向薄）。
 *   5. environment challenge（wonder_fx）：挑战光柱注册断言——10 个巨构入表、
 *      高度恰 5 档（CHALLENGE_PILLAR_HEIGHTS）、颜色与 defs.color 粒子色同源；
 *      updateWonderFx 端到端：地标候选 → 光柱生成（位置/高度）→ 每帧自旋 + 呼吸闪烁。
 *
 * 运行方式说明（同 r59_deco.ts / r60_ambient.ts 自打包模式）：redstone_ext 的重依赖
 * （world/render/atlas/mesher_materials/lighting/weather/savedata/player/worldgen）与
 * 应用入口 main 以桩模块替换，桩对「所有导入方」生效；wonder_fx 的重依赖
 * （config/achievements）仅对 wonder_fx/redstone_ext 导入方换桩，其余模块走真实实现；
 * blocks/blocktables/redstone_ext_rules/sticky_rules/piston_anim/tileuv/noise/three 全走真实代码。
 * worldgen 桩仅 citadel/colossus 两中心在 (0,0) 单元返回坐标（其余一律 null），
 * 供挑战光柱端到端断言（玩家在 720 搜索半径内 → 恰 2 根光柱）。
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

const entryPath = path.join(tmpDir, 'r61_deco2_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import * as BT from '../../src/blocktables';
import { blockGeoFor, registerStairFacing, resetRedstoneExtRuntime } from '../../src/redstone_ext';
import * as WF from '../../src/wonder_fx';
import { setBlock as worldSetBlock } from '../../src/world';
export { B, BT, blockGeoFor, registerStairFacing, resetRedstoneExtRuntime, WF, worldSetBlock };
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

/* —— 桩：redstone_ext.ts（渲染/世界重依赖）与 wonder_fx.ts（config/achievements 重依赖）——
 * config 桩内含 fake AudioContext（updateWonderDrone 的 gain/oscillator 链路空转不抛错）。
 *
 * 9 个浏览器/世界重依赖 + 应用入口 main 对「所有导入方」换桩（不再只限 /src/redstone_ext、
 * /src/wonder_fx）：redstone_ext → crops → fx → mesher 这条链会把真实 atlas.ts 拉进图集，
 * 而 atlas.ts 在模块作用域 createElement('canvas') + getContext('2d')，契约的假 document
 * 给不出 2d 上下文 → 导入即抛 "2D canvas context unavailable for atlas"。
 * 每个桩都按「图内真实消费者」补齐导出（缺一个就是 rolldown MISSING_EXPORT）：
 *   world            ← crops/redstone_ext/fx/mesher/stream/far_lod（getChunk/chunkEdits/applyChunkEdits/dirtyMeshes/flushDirtyMeshes）
 *   render           ← redstone_ext/wonder_fx/fx/mesher/entities/orbs/audio/far_lod（scene/camera/sunDir/canvas…）
 *   atlas            ← redstone_ext(atlasTex)/mesher(tileUV)/fx(tileAvg)/inventory(atlasCanvas,tileUV)
 *   mesher_materials ← redstone_ext(matFurniture)/mesher(matOpaque,matTerrain,matWater,matWaterDirect)+转出 uLightsUniform/uDayUniform/uTimeUniform
 *   lighting         ← crops/mesher/stream/redstone_ext（getLightRaw/relightRegion）
 *   weather          ← redstone_ext(weather)/crops(wCur)/fx(wCur)
 *   savedata         ← redstone_ext/achievements/entities（markSaveDirty 及存档序列化族）
 *   player           ← redstone_ext/wonder_fx/fx(isSolid)/mesher(BED_TOP_HEIGHT,opaqueCullNeighbor)
 *   worldgen         ← redstone_ext(heightAt)/mesher+stream(computeTops)/wasm worker(genChunkData,setWorldGenContext)
 *   main             ← mesher(frameNo)；应用入口含顶层 await + 启动流程，与被测逻辑无关
 */
/* 图内消费者从 worldgen 导入的地标/布局族（本契约不测世界生成，一律返回 null；
   citadel/colossus 另有实坐标桩，见 STUB_SOURCE.worldgen）。 */
const WORLDGEN_NULL_FNS = [
  'airshipCenter', 'airshipLayout', 'aqueductCenter', 'aqueductLayout', 'babelCenter', 'babelLayout',
  'bridgeCenter', 'bridgeLayout', 'cathedralCenter', 'cathedralLayout', 'circleCenter',
  'colosseumCenter', 'colosseumLayout', 'continentCenter', 'crystalCenter', 'desertTempleCenter',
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
  'bastionCenter', 'fortressCenter', 'netherFossilSite', // R83 下界深化（entities/worldgen 新导出）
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
// 挑战光柱端到端：仅 citadel/colossus 两中心在 (0,0) 单元返回坐标（其余一律 null）
export function citadelCenter(rx, rz) { return rx === 0 && rz === 0 ? { x: 40, z: -20, y: 64 } : null; }
export function colossusCenter(rx, rz) { return rx === 0 && rz === 0 ? { x: -30, z: 10, y: 64 } : null; }
` + WORLDGEN_NULL_FNS.map(n => `export function ${n}() { return null; }`).join('\n') + '\n',
  main: 'export let frameNo = 0;',
  config: `
const fakeParam = (name) => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {},
  linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
const fakeAC = {
  currentTime: 0, destination: {},
  createGain() { return { gain: fakeParam('gain'), connect() {} }; },
  createOscillator() { return { type: '', frequency: fakeParam('osc'), connect() {}, start() {}, stop() {} }; },
};
export const AC = fakeAC;
export const FANTASY_WORLD = true;
export let muted = false;
export function reducedMotion() { return false; }
// redstone_ext 的 config 依赖（本桩同时服务 wonder_fx 与 redstone_ext）
export let dayTime = 800;
export const H = 512;
export const SEA = 34;
export const NETHER_WORLD = false;
export const END_WORLD = false;
`,
  achievements: 'export function achvWonder() {} export function achvNetherEnter() {} export function achvEndEnter() {}',
};
const stubPlugin = {
  name: 'r61-deco2-contracts-stubs',
  resolveId(source: string, importer: string | undefined) {
    // `?url` 是 Vite 专有后缀，裸 rolldown 不认（把 './x.wasm?url' 当字面文件名 → Windows os error 123）。
    // 真实打包链里 mesher→stream→`new URL('./wasm/worker.ts')` 会把 wasm/worker→wasm/kernel 拉进来；
    // 契约不测 wasm 内核（wasmUrl 只在运行时 fetch），这里替换成占位 URL。
    if (/\.wasm\?url$/.test(source)) return 'stub:wasm-url';
    if (!importer) return null;
    const norm = importer.replace(/\\/g, '/');
    // config/achievements 只服务 wonder_fx 与 redstone_ext（其余模块走真实 config/achievements：
    // blocks 的 lang、entities 的成就回调等仍需真实实现）。
    const m = /^\.\/(config|achievements)$/.exec(source);
    if (m && (norm.includes('/src/redstone_ext') || norm.includes('/src/wonder_fx'))) return 'stub:' + m[1];
    // 9 个浏览器/世界重依赖 + 应用入口 main 对所有导入方换桩（见 STUB_SOURCE 注释）。
    const m2 = /^\.\/(world|render|atlas|mesher_materials|lighting|weather|savedata|player|worldgen|main)$/.exec(source);
    if (m2) return 'stub:' + m2[1];
    // 入口文件的 world 引入同样指向桩（供玻璃板轴向邻接断言写世界方块；与 redstone_ext 的
    // './world' 解析到同一 stub:world 模块 id → 共享同一份方块存储）
    if (source === '../../src/world' && norm.includes('r61_deco2_entry')) return 'stub:world';
    return null;
  },
  load(id: string) {
    if (id === 'stub:wasm-url') return "export default 'mcvoxel.wasm';";
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { r61_deco2: entryPath },
  platform: 'node',
  plugins: [stubPlugin as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
// 多分片输出：主入口与 worker 入口（stream 的 new URL('./wasm/worker.ts')）共享 worldgen/three，
// rolldown 会额外切出共享 chunk，入口 chunk 以相对路径 import 它们。
// 只落盘入口 chunk 会 ERR_MODULE_NOT_FOUND —— 其余分片必须一并写出（按本契约独立目录，避免并行契约互串）。
const outDir = path.join(tmpDir, 'r61_deco2_out');
mkdirSync(outDir, { recursive: true });
const entryChunk = gen.output.find(c => c.isEntry) ?? gen.output[0];
for (const c of gen.output) {
  if (c === entryChunk) continue;
  writeFileSync(path.join(outDir, c.fileName), c.code);
}
const bundlePath = path.join(outDir, 'r61_deco2.mjs');
writeFileSync(bundlePath, entryChunk.code);

const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }
try { rmSync(outDir, { recursive: true, force: true }); } catch { /* safe-delete：批量阈值可能 fail-closed */ }

const { B, BT, blockGeoFor, registerStairFacing, resetRedstoneExtRuntime, WF, worldSetBlock } = M;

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

/* ===== 1. ext 号段 900-920 无撞号 + 注册 ===== */
check(BT.STAIRS_WHITE_TERRACOTTA === 900 && BT.SLAB_WHITE_TERRACOTTA === 901 && BT.WALL_WHITE_TERRACOTTA === 902
  && BT.STAIRS_ORANGE_TERRACOTTA === 903 && BT.SLAB_ORANGE_TERRACOTTA === 904 && BT.WALL_ORANGE_TERRACOTTA === 905
  && BT.STAIRS_RED_TERRACOTTA === 906 && BT.SLAB_RED_TERRACOTTA === 907 && BT.WALL_RED_TERRACOTTA === 908
  && BT.STAIRS_BLACK_TERRACOTTA === 909 && BT.SLAB_BLACK_TERRACOTTA === 910 && BT.WALL_BLACK_TERRACOTTA === 911
  && BT.STAIRS_CYAN_TERRACOTTA === 912 && BT.SLAB_CYAN_TERRACOTTA === 913 && BT.WALL_CYAN_TERRACOTTA === 914,
  'ext 号段 900-914（白/橙/红/黑/青 × 楼梯/台阶/墙）');
check(BT.MAGENTA_STAINED_PANE === 915 && BT.LIME_STAINED_PANE === 916 && BT.PINK_STAINED_PANE === 917
  && BT.GRAY_STAINED_PANE === 918 && BT.LIGHT_GRAY_STAINED_PANE === 919 && BT.BROWN_STAINED_PANE === 920,
  'ext 号段 915-920（染色玻璃板新 6 色）');
const segIds = (reg: Record<string, unknown>): number[] =>
  Object.keys(reg).map(Number).filter(n => Number.isInteger(n) && n >= 900 && n <= 920).sort((a, b) => a - b);
check(JSON.stringify(segIds(B.ITEMS)) === JSON.stringify([]), 'ITEMS 在 900-920 无条目（无撞号，nameOf 优先取 ITEMS）');
check(JSON.stringify(segIds(B.BLOCKS)) === JSON.stringify([900, 901, 902, 903, 904, 905, 906, 907, 908, 909, 910, 911, 912, 913, 914, 915, 916, 917, 918, 919, 920]),
  `BLOCKS 在 900-920 恰好 21 条目（got ${JSON.stringify(segIds(B.BLOCKS))}）`);
const NAME_OF: Record<number, [string, string]> = {
  [BT.STAIRS_WHITE_TERRACOTTA]: ['白色染色陶瓦楼梯', 'White Terracotta Stairs'],
  [BT.SLAB_WHITE_TERRACOTTA]: ['白色染色陶瓦台阶', 'White Terracotta Slab'],
  [BT.WALL_WHITE_TERRACOTTA]: ['白色染色陶瓦墙', 'White Terracotta Wall'],
  [BT.STAIRS_ORANGE_TERRACOTTA]: ['橙色染色陶瓦楼梯', 'Orange Terracotta Stairs'],
  [BT.SLAB_ORANGE_TERRACOTTA]: ['橙色染色陶瓦台阶', 'Orange Terracotta Slab'],
  [BT.WALL_ORANGE_TERRACOTTA]: ['橙色染色陶瓦墙', 'Orange Terracotta Wall'],
  [BT.STAIRS_RED_TERRACOTTA]: ['红色染色陶瓦楼梯', 'Red Terracotta Stairs'],
  [BT.SLAB_RED_TERRACOTTA]: ['红色染色陶瓦台阶', 'Red Terracotta Slab'],
  [BT.WALL_RED_TERRACOTTA]: ['红色染色陶瓦墙', 'Red Terracotta Wall'],
  [BT.STAIRS_BLACK_TERRACOTTA]: ['黑色染色陶瓦楼梯', 'Black Terracotta Stairs'],
  [BT.SLAB_BLACK_TERRACOTTA]: ['黑色染色陶瓦台阶', 'Black Terracotta Slab'],
  [BT.WALL_BLACK_TERRACOTTA]: ['黑色染色陶瓦墙', 'Black Terracotta Wall'],
  [BT.STAIRS_CYAN_TERRACOTTA]: ['青色染色陶瓦楼梯', 'Cyan Terracotta Stairs'],
  [BT.SLAB_CYAN_TERRACOTTA]: ['青色染色陶瓦台阶', 'Cyan Terracotta Slab'],
  [BT.WALL_CYAN_TERRACOTTA]: ['青色染色陶瓦墙', 'Cyan Terracotta Wall'],
  [BT.MAGENTA_STAINED_PANE]: ['品红色染色玻璃板', 'Magenta Stained Glass Pane'],
  [BT.LIME_STAINED_PANE]: ['黄绿色染色玻璃板', 'Lime Stained Glass Pane'],
  [BT.PINK_STAINED_PANE]: ['粉红色染色玻璃板', 'Pink Stained Glass Pane'],
  [BT.GRAY_STAINED_PANE]: ['灰色染色玻璃板', 'Gray Stained Glass Pane'],
  [BT.LIGHT_GRAY_STAINED_PANE]: ['淡灰色染色玻璃板', 'Light Gray Stained Glass Pane'],
  [BT.BROWN_STAINED_PANE]: ['棕色染色玻璃板', 'Brown Stained Glass Pane'],
};
for (const [id, [name, en]] of Object.entries(NAME_OF)) {
  const num = Number(id);
  const blk = B.BLOCKS[num];
  check(blk && blk.name === name && blk.en === en, `BLOCKS[${num}] 注册：${name} / ${en}`);
  check(blk.tiles.length === 6, `ext ${num} 六面 tiles`);
  check(blk.drop === num, `ext ${num} 掉落自指（挖出自身）`);
}

/* ===== 2. 图集守卫：tiles ≤ 351 全复用（零新槽） ===== */
const REUSE_TILES = new Set([189, 190, 198, 203, 204, 223, 226, 227, 228, 229, 233]); // R39 染色陶瓦 + R39b 染色玻璃既有槽
for (const id of Object.keys(NAME_OF).map(Number)) {
  for (const t of B.BLOCKS[id].tiles) {
    check(Number.isInteger(t) && t >= 0 && t <= 351, `ext ${id} tile ${t} ≤ 351（图集 8×44=352 槽内）`);
    check(REUSE_TILES.has(t), `ext ${id} tile ${t} 为既有槽复用（${[...REUSE_TILES].join('/')}）`);
  }
}
check(JSON.stringify(B.BLOCKS[BT.STAIRS_WHITE_TERRACOTTA].tiles) === JSON.stringify([189, 189, 189, 189, 189, 189])
  && JSON.stringify(B.BLOCKS[BT.WALL_BLACK_TERRACOTTA].tiles) === JSON.stringify([204, 204, 204, 204, 204, 204])
  && JSON.stringify(B.BLOCKS[BT.SLAB_CYAN_TERRACOTTA].tiles) === JSON.stringify([198, 198, 198, 198, 198, 198]),
  '染色陶瓦三形全 faces 单 tile 复用（白 189 / 黑 204 / 青 198）');
check(JSON.stringify(B.BLOCKS[BT.MAGENTA_STAINED_PANE].tiles) === JSON.stringify([223, 223, 223, 223, 223, 223])
  && JSON.stringify(B.BLOCKS[BT.BROWN_STAINED_PANE].tiles) === JSON.stringify([233, 233, 233, 233, 233, 233]),
  '染色玻璃板全 faces 单 tile 复用（品红 223 / 棕 233）');
check(B.BLOCKS[BT.STAIRS_ORANGE_TERRACOTTA].hard === 1.25 && B.BLOCKS[BT.SLAB_RED_TERRACOTTA].hard === 1.25
  && B.BLOCKS[BT.WALL_CYAN_TERRACOTTA].hard === 1.25,
  '染色陶瓦三形硬度对齐母块（1.25）');
check(BT.MAGENTA_STAINED_PANE !== undefined && [BT.MAGENTA_STAINED_PANE, BT.LIME_STAINED_PANE, BT.PINK_STAINED_PANE,
  BT.GRAY_STAINED_PANE, BT.LIGHT_GRAY_STAINED_PANE, BT.BROWN_STAINED_PANE].every(id => B.BLOCKS[id].hard === 0.3),
  '染色玻璃板硬度 0.3（同 R55 四主色板）');

/* ===== 3. 实心语义：EXT_SOLID / EXT_TOP_HEIGHTS / 判别 ===== */
const DECO_15 = [BT.STAIRS_WHITE_TERRACOTTA, BT.SLAB_WHITE_TERRACOTTA, BT.WALL_WHITE_TERRACOTTA,
  BT.STAIRS_ORANGE_TERRACOTTA, BT.SLAB_ORANGE_TERRACOTTA, BT.WALL_ORANGE_TERRACOTTA,
  BT.STAIRS_RED_TERRACOTTA, BT.SLAB_RED_TERRACOTTA, BT.WALL_RED_TERRACOTTA,
  BT.STAIRS_BLACK_TERRACOTTA, BT.SLAB_BLACK_TERRACOTTA, BT.WALL_BLACK_TERRACOTTA,
  BT.STAIRS_CYAN_TERRACOTTA, BT.SLAB_CYAN_TERRACOTTA, BT.WALL_CYAN_TERRACOTTA];
const PANES_6 = [BT.MAGENTA_STAINED_PANE, BT.LIME_STAINED_PANE, BT.PINK_STAINED_PANE,
  BT.GRAY_STAINED_PANE, BT.LIGHT_GRAY_STAINED_PANE, BT.BROWN_STAINED_PANE];
for (const id of DECO_15) {
  check(BT.EXT_SOLID.has(id), `EXT_SOLID 收录 ext ${id}`);
}
for (const id of PANES_6) {
  check(!BT.EXT_SOLID.has(id), `玻璃板 ext ${id} 薄片不碰撞（不进 EXT_SOLID，同 R55/GLASS_PANE 边界）`);
}
check(DECO_15.every(t => BT.isDecoShape(t)), 'isDecoShape 覆盖 R61 全部 15 块三形');
check(JSON.stringify([...BT.DECO_SHAPE_IDS.filter((t: number) => t >= 900 && t <= 914)].sort((a: number, b: number) => a - b))
  === JSON.stringify([...DECO_15].sort((a, b) => a - b)),
  'DECO_SHAPE_IDS 含 R61 段 15 块（EXT_SOLID 展开同源）');
check(DECO_15.filter(t => BT.isStairBlock(t)).length === 5 && DECO_15.filter(t => BT.isSlabBlock(t)).length === 5
  && DECO_15.filter(t => BT.isWallBlock(t)).length === 5,
  'isStairBlock/isSlabBlock/isWallBlock 各收 R61 五色（5/5/5）');
check(PANES_6.every(t => BT.isStainedPane(t)) && !BT.isStainedPane(BT.STAIRS_WHITE_TERRACOTTA)
  && BT.isStainedPane(BT.RED_STAINED_PANE) && BT.isStainedPane(BT.GREEN_STAINED_PANE),
  'isStainedPane 收 R61 六新色且保留 R55 四主色判别');
for (const slab of [BT.SLAB_WHITE_TERRACOTTA, BT.SLAB_ORANGE_TERRACOTTA, BT.SLAB_RED_TERRACOTTA,
  BT.SLAB_BLACK_TERRACOTTA, BT.SLAB_CYAN_TERRACOTTA]) {
  check(BT.EXT_TOP_HEIGHTS.get(slab) === 0.5, `台阶 ext ${slab} 部分顶面 0.5（半格碰撞，blockTopHeight 通道）`);
}
for (const id of [BT.STAIRS_WHITE_TERRACOTTA, BT.STAIRS_CYAN_TERRACOTTA,
  BT.WALL_WHITE_TERRACOTTA, BT.WALL_CYAN_TERRACOTTA]) {
  check(BT.EXT_TOP_HEIGHTS.get(id) === undefined, `楼梯/墙 ext ${id} 无部分顶面条目（整格近似，R59 同口径）`);
}

/* ===== 4. blockGeoFor 多盒几何（R59 出盒模式谓词扩展） ===== */
// 台阶：单盒 24 顶点，全顶点 y ∈ {0, 0.5}
{
  const g = blockGeoFor(BT.SLAB_WHITE_TERRACOTTA) as Geo | null;
  check(!!g, 'blockGeoFor(白色陶瓦台阶) 非空');
  if (g) {
    check(g.attributes.position.count === 24, `台阶单盒 24 顶点（got ${g.attributes.position.count}）`);
    const ys = new Set(verts(g).map(v => v[1]));
    check(ys.size === 2 && ys.has(0) && ys.has(0.5), '台阶顶点 y ∈ {0, 0.5}（半格薄板）');
  }
}
// 墙：5 盒（基座 + 四凸柱）120 顶点
{
  const g = blockGeoFor(BT.WALL_BLACK_TERRACOTTA) as Geo | null;
  check(!!g, 'blockGeoFor(黑色陶瓦墙) 非空');
  if (g) {
    check(g.attributes.position.count === 120, `墙 5 盒 120 顶点（got ${g.attributes.position.count}）`);
    const at = (y: number) => verts(g).filter(v => Math.abs(v[1] - y) < EPS);
    check(at(1).length === 48, `墙四凸柱到顶（y=1 顶点 48，got ${at(1).length}）`);
    check(at(0.75).length === 12, `墙基座顶 0.75（y=0.75 顶点 12，got ${at(0.75).length}）`);
    const pillarXs = new Set(at(1).map(v => v[0]));
    check(pillarXs.has(-0.375) && pillarXs.has(0.375), '凸柱落在四角（±0.125..±0.375）');
  }
}
// 楼梯：3 盒 72 顶点；默认朝向 0=+x → 顶阶（y=1）全在 x ≥ 1/6
{
  const g = blockGeoFor(BT.STAIRS_RED_TERRACOTTA) as Geo | null;
  check(!!g, 'blockGeoFor(红色陶瓦楼梯) 非空（默认朝向 0=+x）');
  if (g) {
    check(g.attributes.position.count === 72, `楼梯 3 盒 72 顶点（got ${g.attributes.position.count}）`);
    const at = (y: number) => verts(g).filter(v => Math.abs(v[1] - y) < EPS);
    check(at(0).length === 12 && at(0).every(v => v[0] >= -0.5 - EPS && v[0] <= 0.5 + EPS),
      '底阶全底面（y=0 铺满 x -0.5..0.5）');
    check(at(1).length === 12 && at(1).every(v => v[0] >= 1 / 6 - EPS), '顶阶后 1/3（y=1 顶点全在 x ≥ 1/6）');
    check(at(2 / 3).length === 24 && at(2 / 3).every(v => v[0] >= -EPS), '中阶后半（y=2/3 顶点 24，x ≥ 0）');
  }
}
// 朝向登记：registerStairFacing(x,y,z, dx,dz) → +z 登记后顶阶翻到 z ≥ 1/6（青色陶瓦楼梯）
{
  registerStairFacing(5, 64, 5, 0, 1);
  const g = blockGeoFor(BT.STAIRS_CYAN_TERRACOTTA, 5, 64, 5) as Geo | null;
  check(!!g, 'blockGeoFor(青色陶瓦楼梯, 登记坐标) 非空');
  if (g) {
    check(g.attributes.position.count === 72, '登记朝向后仍为 3 盒 72 顶点');
    const top = verts(g).filter(v => Math.abs(v[1] - 1) < EPS);
    check(top.every(v => v[2] >= 1 / 6 - EPS), '+z 朝向：顶阶（y=1）全在 z ≥ 1/6');
  }
  resetRedstoneExtRuntime();
  const g0 = blockGeoFor(BT.STAIRS_CYAN_TERRACOTTA, 5, 64, 5) as Geo | null;
  check(!!g0 && verts(g0).filter(v => Math.abs(v[1] - 1) < EPS).every(v => v[0] >= 1 / 6 - EPS),
    'reset 后朝向侧表清空 → 回退默认 0=+x（读档回退语义）');
}
// 玻璃板：全高薄板厚 1/16（24 顶点）；未传坐标 → 默认 x 轴摊开（z 向薄）
{
  const g = blockGeoFor(BT.MAGENTA_STAINED_PANE) as Geo | null;
  check(!!g, 'blockGeoFor(品红玻璃板) 非空');
  if (g) {
    check(g.attributes.position.count === 24, `玻璃板单盒 24 顶点（got ${g.attributes.position.count}）`);
    const zs = new Set(verts(g).map(v => v[2]));
    check(zs.size === 2 && zs.has(-0.03125) && zs.has(0.03125), '玻璃板 z ∈ {±0.03125}（厚 1/16 薄板）');
    const ys = new Set(verts(g).map(v => v[1]));
    check(ys.size === 2 && ys.has(0) && ys.has(1), '玻璃板全高（y ∈ {0, 1}）');
  }
}
// 玻璃板轴向邻接判定：无邻接 → 默认 x 轴摊开（z 向薄）；z 邻实心（STONE）→ 沿 z 摊开、x 向薄
{
  const g = blockGeoFor(BT.LIME_STAINED_PANE, 7, 64, 7) as Geo | null;
  check(!!g, 'blockGeoFor(黄绿玻璃板, 无邻接) 非空（默认 x 轴）');
  if (g) {
    const zs = new Set(verts(g).map(v => v[2]));
    check(zs.has(-0.03125) && zs.has(0.03125), '无邻接 → 默认 x 轴摊开（z 向薄）');
  }
  worldSetBlock(7, 64, 8, B.STONE); // z+1 邻居放实心 → paneAnchor 命中
  const gz = blockGeoFor(BT.LIME_STAINED_PANE, 7, 64, 7) as Geo | null;
  check(!!gz, 'blockGeoFor(黄绿玻璃板, z 邻实心) 非空');
  if (gz) {
    const xs = new Set(verts(gz).map(v => v[0]));
    check(xs.has(-0.03125) && xs.has(0.03125), 'z 邻实心 → 沿 z 轴摊开（x 向薄，轴向判定生效）');
  }
  worldSetBlock(7, 64, 8, 0); // 还原（不影响后续断言）
}

/* ===== 5. environment challenge：挑战光柱（wonder_fx） ===== */
const pillarKinds = WF.challengePillarKinds() as string[];
check(pillarKinds.length === 10, `挑战光柱入表 10 个巨构（got ${pillarKinds.length}）`);
const HEIGHTS = WF.CHALLENGE_PILLAR_HEIGHTS as readonly number[];
check(JSON.stringify(HEIGHTS) === JSON.stringify([32, 48, 64, 80, 96]), '挑战高度 5 档 [32, 48, 64, 80, 96]');
const tierSet = new Set<number>();
for (const kind of pillarKinds) {
  const d = WF.challengePillarDef(kind) as { kind: string; h: number; color: number } | undefined;
  check(!!d && d.kind === kind, `challengePillarDef(${kind}) 存在`);
  check(!!d && Number.isFinite(d.h) && d.h > 0 && HEIGHTS.includes(d.h), `光柱高度 ${kind} h=${d?.h} 在 5 档内`);
  if (d) tierSet.add(d.h);
  const w = WF.wonderDef(kind) as { kind: string; color: number } | undefined;
  check(!!d && !!w && d.color === w.color, `光柱颜色 ${kind} 与 defs.color 粒子色同源（0x${(d?.color >>> 0).toString(16)}）`);
  check(!WF.challengePillarDef('nonesuch'), '未知 kind → challengePillarDef 返回 undefined');
}
check(tierSet.size === 5, `10 座巨构恰好覆盖全部 5 档高度（got ${tierSet.size} 档）`);
// 端到端：updateWonderFx → 地标候选（citadel 40,-20 / colossus -30,10）→ 光柱生成 + 自旋 + 闪烁
WF.updateWonderFx(1.0);
const s1 = WF.challengePillarState() as Array<{ x: number; z: number; h: number; rotY: number; opacity: number }>;
check(s1.length === 2, `搜索半径内恰 2 根光柱（citadel/colossus，got ${s1.length}）`);
check(s1.some(p => p.h === 96) && s1.some(p => p.h === 48), 'citadel 96 档 / colossus 48 档（端到端高度正确）');
check(s1.some(p => Math.abs(p.x - 40) < EPS && Math.abs(p.z - -20) < EPS), 'citadel 光柱落在地标中心（40, -20）');
check(s1.every(p => p.rotY > 0), '光柱已自旋（rotY > 0，now=1.0s × spin）');
WF.updateWonderFx(2.5);
const s2 = WF.challengePillarState() as Array<{ x: number; z: number; h: number; rotY: number; opacity: number }>;
check(s2.length === 2 && s2[0].rotY !== s1[0].rotY, '每帧自旋推进（rotY 随 now 增长）');
check(Math.abs(s2[0].opacity - s1[0].opacity) > 1e-4, '呼吸闪烁（opacity 随 now 波动）');
check(s2.every(p => p.opacity > 0 && p.opacity <= 0.4), 'additive 半透明（opacity ∈ (0, 0.4]）');

console.log(JSON.stringify({ checks, status: 'PASS' }));
