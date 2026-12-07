/* 契约测试：LOD / 地平线「去抖瞬态」—— node 直跑：node test/contracts/lod_urgent.ts
 *
 * 覆盖：
 *   a) far_lod：已建组后成员 lodFar 翻转（真正进入/离开远景组）必须立即重建，
 *      不受 300ms 去抖窗口约束；
 *   b) far_lod：同状态重复 markFarDirty（仅位置抖动）仍走 300ms 去抖，窗口内不重建；
 *   c) horizon：真实网格覆盖变化时立即重建；跨区块移动独自不触发重建。
 *   d) 奇观世界只保留地形地平线，不绘制程序化建筑剪影。
 *   附：首次见到的键不得制造 urgent。
 *
 * 运行方式说明：src 业务模块以无扩展名说明符互相引用、config.ts 顶层访问
 * location/localStorage、render/atlas/mesher_materials 依赖 DOM/WebGPU —— Node
 * 原生 import 无法解析。与 test/contracts/lapis.ts、tools/checks/structure_parity_check.mjs
 * 同构：用项目自带的 rolldown 打包为单文件 ESM，重依赖以桩模块替换。
 *   桩：world（chunks/ckey）、player、render（scene）、mesh_pool、mesher_materials、
 *       atlas（tileUV）、worldgen（heightAt/biomeAt + 全部中心/布局函数）、
 *       wonder_r31_mansion / wonder_r32_altar（剪影函数）。
 *   真实：far_lod / horizon 本体、far_columns、blocks、config、noise、tileuv。
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleContract, makeChecker, BANNER_NAV } from '../contracts_harness.ts';

/* —— 本契约的入口用 '../../../src/...' 三级相对路径，临时目录需三级深度 —— */
const lodTmpDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'node_modules', '.tmp', `lod-urgent-${process.pid}`);

/* —— 虚拟打包入口：只聚合被测符号（无顶层逻辑）—— */
const ENTRY_SOURCE = `
import { createFarLod } from '../../../src/far_lod';
import { createHorizon } from '../../../src/horizon';
import { chunks, ckey } from '../../../src/world';
import { player } from '../../../src/player';
export { _setFantasyWorld } from '../../../src/config';
export { createFarLod, createHorizon, chunks, ckey, player };
`;

/* ——— 桩模块 ——— */
const WORLDGEN_CENTERS = [
  'airshipCenter', 'airshipLayout', 'aqueductCenter', 'aqueductLayout', 'babelCenter', 'babelLayout',
  'bridgeCenter', 'bridgeLayout', 'cathedralCenter', 'cathedralLayout', 'circleCenter', 'citadelCenter',
  'colossusCenter', 'colosseumCenter', 'colosseumLayout', 'continentCenter', 'crystalCenter',
  'elevatorCenter', 'elevatorLayout', 'factoryCenter', 'factoryLayout', 'gardensCenter', 'gardensLayout',
  'gizaCenter', 'gizaLayout', 'heliosCenter', 'heliosLayout', 'invertedCenter', 'invertedLayout',
  'lighthouseCenter', 'lighthouseLayout', 'megatowerCenter', 'megatowerLayout', 'obeliskCenter',
  'obeliskLayout', 'obeliskSpec', 'orbitalCenter', 'orbitalLayout', 'pantheonCenter', 'pantheonLayout',
  'parthenonCenter', 'parthenonLayout', 'pyramidCenter', 'ringCenter', 'skycastleCenter',
  'skycastleLayout', 'skyCenter', 'villageCenter', 'wallCenter', 'wallLayout', 'windmillCenter',
  'windmillLayout', 'windmillSpec', 'wizardCenter', 'wonderCenter', 'zigguratCenter',
];
const STUB_SOURCE: Record<string, string> = {
  world: 'export const chunks = new Map();\n' +
    'export const ckey = (cx, cz) => ((cx & 0xffff) << 16) | (cz & 0xffff);\n',
  player: 'export const player = { pos: { x: 0, y: 80, z: 0 } };\n' +
    'export const SPAWN = { x: 0, y: 80, z: 0 };\n',
  render: 'export const scene = { add() {}, remove() {} };\n',
  mesh_pool: 'export function acquireTerrainMesh(geo, mat, order) {\n' +
    '  return { geometry: geo, material: mat, renderOrder: order, visible: true, matrixAutoUpdate: true,\n' +
    '    position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },\n' +
    '    updateMatrix() {} };\n' +
    '}\n' +
    'export function recycleTerrainMesh(m) { if (m) { m.geometry = null; m.visible = false; } }\n',
  mesher_materials: 'export const matTerrain = { name: "terrain" };\n' +
    'export const matWater = { name: "water" };\n' +
    'export const matHorizon = { name: "horizon" };\n' +
    'export const matWaterDirect = { name: "waterDirect" };\n',
  atlas: 'export const atlasTex = null;\nexport function tileUV() { return [0, 0, 1, 1]; }\n',
  worldgen: 'export function heightAt() { return 40; }\n' +
    'export function biomeAt() { return "plains"; }\n' +
    'export function overworldBiomeAt() { return "plains"; }\n' +
    'export function ruinCenter(rx, rz) { return rx === 4 && rz === 0 ? { x: 384, z: 0, h: 40 } : null; }\n' +
    WORLDGEN_CENTERS.map((n) => `export function ${n}() { return null; }`).join('\n') + '\n',
  wonder_r31_mansion: 'export function mansionCenter() { return null; }\n' +
    'export function mansionSilTop() { return null; }\nexport function stampMansion() {}\n',
  wonder_r32_altar: 'export function altarCenter() { return null; }\n' +
    'export function altarSilTop() { return null; }\nexport function stampAltar() {}\n',
};

/* 只对被测模块（及其入口）的直接依赖做替换；其余（blocks/config/noise/far_columns 等）走真实代码。 */
const STUB_SPECIFIERS: Record<string, string> = {
  './world': 'stub:world',
  '../../../src/world': 'stub:world',
  './player': 'stub:player',
  '../../../src/player': 'stub:player',
  './render': 'stub:render',
  './mesh_pool': 'stub:mesh_pool',
  './mesher_materials': 'stub:mesher_materials',
  './atlas': 'stub:atlas',
  './worldgen': 'stub:worldgen',
  './wonders/wonder_r31_mansion': 'stub:wonder_r31_mansion',
  './wonders/wonder_r32_altar': 'stub:wonder_r32_altar',
};
function isSubject(importer: string | undefined): boolean {
  if (!importer) return false;
  const p = importer.replace(/\\/g, '/');
  return /\/(far_lod|horizon)\.ts$/.test(p) || p.includes('lod_urgent_entry');
}
const lodStubs = {
  name: 'lod-urgent-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!isSubject(importer)) return null;
    const id = STUB_SPECIFIERS[source];
    return id ?? null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] ?? null : null;
  },
};

const M = await bundleContract('lod_urgent', {
  entrySource: ENTRY_SOURCE,
  banner: BANNER_NAV,
  entryFile: 'lod_urgent_entry',
  tmpDir: lodTmpDir,
  plugins: [lodStubs as never],
}) as {
  createFarLod: typeof import('../../src/far_lod')['createFarLod'];
  createHorizon: typeof import('../../src/horizon')['createHorizon'];
  chunks: typeof import('../../src/world')['chunks'];
  ckey: typeof import('../../src/world')['ckey'];
  player: typeof import('../../src/player')['player'];
  _setFantasyWorld: typeof import('../../src/config')['_setFantasyWorld'];
};
const { createFarLod, createHorizon, chunks, ckey, player, _setFantasyWorld } = M;

const { check, checks } = makeChecker();

type FakeChunk = import('../../src/chunktypes')['Chunk'];
/** 最小合法区块：地表 y=10（GRASS），下方 STONE，其余 AIR。 */
function makeChunk(cx: number, cz: number, lodFar: boolean): FakeChunk {
  const data = new Uint16Array(256 * 11);
  for (let i = 0; i < 256; i++) {
    for (let y = 0; y <= 9; y++) data[i + y * 256] = 3; // STONE
    data[i + 10 * 256] = 1; // GRASS
  }
  return {
    cx, cz, data, light: null, mesh: null, wmesh: null, maxY: 10,
    tops: new Int16Array(256).fill(10), topType: new Uint16Array(256).fill(1),
    bots: null, botType: null, lodFar, dataFreed: false,
  };
}

/* ============================================================
   A. far_lod：成员状态翻转 → urgent 立即重建；同状态重复标脏 → 去抖
============================================================ */
let farBuilds = 0;
// 组网格移除回调：生产字段名是 markGroupRemoved（src/far_lod.ts:41）。
// 此处此前误传 markGroupDirty（生产代码里根本不读这个键）→ 移除链路零覆盖。
let groupRemoved = 0;
const far = createFarLod({
  disposeMeshGeo(m) { if (m) m.geometry = null as never; },
  registerCullMesh() { farBuilds++; },
  markHorizonDirtyForRegion() {},
  markGroupRemoved() { groupRemoved++; },
});
const GKEY = '0,0'; // 区块 (0..7, 0..7)
for (let lz = 0; lz < 8; lz++) for (let lx = 0; lx < 8; lx++) {
  chunks.set(ckey(lx, lz), makeChunk(lx, lz, true));
  far.markFarDirty(lx, lz); // 真实路径：区块生成/重建后由 world.ts 调用
}
function drainFar() {
  for (let i = 0; i < 200; i++) {
    far.rebuild(1, 1000);
    const g = far.groups.get(GKEY);
    if (!g || (g.tier > 0 && !g.dirty)) break;
  }
}
drainFar();
const g0 = far.groups.get(GKEY);
check(!!g0 && g0.tier > 0, 'far_lod: 组 (0,0) 完成首次构建');
check(farBuilds > 0, 'far_lod: 首次构建产生了 mesh 注册');
check(!!g0 && g0.coveredChunks?.has(ckey(5, 5)), 'far_lod: 构建覆盖成员 (5,5)');
check(!!g0 && !g0.dirty, 'far_lod: 首次构建后 dirty 复位');

/* b) 同状态重复标脏：窗口内不重建，且不得置 urgent */
const sameBuilds = farBuilds;
far.markFarDirty(1, 1);
check(!!g0 && g0.dirty, 'far_lod: 同状态重复标脏置 dirty');
check(!!g0 && !g0.urgent, 'far_lod: 同状态重复标脏不置 urgent（走 300ms 去抖）');
far.rebuild(1, 1000);
check(farBuilds === sameBuilds, 'far_lod: 去抖窗口内同状态重复标脏不重建');
check(!!g0 && g0.dirty, 'far_lod: 去抖期间保持 dirty（旧网格继续可见）');

/* a) 成员真正离开远景组（lodFar true→false）：立即重建，绕过去抖 */
const flipBuilds = farBuilds;
const removedBefore = groupRemoved;
const c55 = chunks.get(ckey(5, 5))!;
c55.lodFar = false;
far.markFarDirty(5, 5);
check(!!g0 && g0.urgent === true, 'far_lod: 成员 lodFar 翻转置 urgent');
far.rebuild(1, 1000);
check(farBuilds > flipBuilds, 'far_lod: urgent 绕过去抖立即重建');
check(!!g0 && g0.urgent !== true, 'far_lod: 构建开始后清 urgent');
check(!!g0 && !g0.coveredChunks?.has(ckey(5, 5)), 'far_lod: 重建后移除离开的成员 (5,5)');
// 移除链路断言：生产代码在成员离开远景组时必须回调 markGroupRemoved（组网格要剔除该区块几何）。
// 此前 deps 里误传 markGroupDirty（生产根本不读该键）→ 这条链路零覆盖。
check(groupRemoved > removedBefore, `far_lod: 成员离开远景组时回调 markGroupRemoved（${groupRemoved - removedBefore} 次）`);

/* 首次见到的键不制造 urgent（新组走新建路径） */
far.markFarDirty(20, 20); // 无 chunk、无组、无历史
check(!far.groups.has('2,2'), 'far_lod: 纯近景（无 chunk）不创建远景组');
chunks.set(ckey(20, 20), makeChunk(20, 20, true));
far.markFarDirty(20, 20);
const gNew = far.groups.get('2,2');
check(!!gNew && gNew.urgent !== true, 'far_lod: 首次见到的键不置 urgent（新建路径立即执行）');
drainFar();
check(!!gNew && gNew.tier > 0, 'far_lod: 新组完成构建');

/* 已建组 + 新区块「首次以 far 状态」进入：prevFar 尚未记录也必须立即重建
 * （stream.ts 新生成区块直接置 lodFar 后 markFarDirty，不能等 300ms 去抖） */
const firstFarBuilds = farBuilds;
chunks.set(ckey(16, 16), makeChunk(16, 16, true)); // 组 '2,2' 此前无 (16,16)
far.markFarDirty(16, 16);
check(!!gNew && gNew.urgent === true, 'far_lod: 新区块首次以 far 进入已建组置 urgent');
far.rebuild(1, 1000);
check(farBuilds > firstFarBuilds, 'far_lod: 首次 far 成员加入绕过去抖立即重建');
check(!!gNew && gNew.coveredChunks?.has(ckey(16, 16)), 'far_lod: 重建后覆盖新成员 (16,16)');

/* ============================================================
   C. horizon：公开标脏立即重建；玩家跨区块不重建旧地平线
============================================================ */
let hzBuilds = 0;
let focusTileBuilds = 0;
const hz = createHorizon({
  nearRadius: () => 2,
  coreRadius: 2,
  chunkHasRenderedCoverage: () => false,
  registerCullMesh(_mesh, x, z) {
    hzBuilds++;
    if (x === 128 && z === 128) focusTileBuilds++;
  },
  getTerrainCoverage: () => ({ loaded: false, lodFar: false, local: false, far: false }),
});
function drainHz() {
  for (let i = 0; i < 200; i++) {
    const before = hzBuilds;
    hz.rebuild(1000);
    if (hzBuilds === before) break;
  }
}
drainHz();
check(hzBuilds > 0, 'horizon: 初始瓦片构建产生了 mesh 注册');
const baseBuilds = focusTileBuilds;

/* c) 公开标脏（真实网格覆盖面变化）→ 立即重建，即使距上次构建 < 250ms */
hz.markDirtyForChunk(0, 0); // 瓦片 "0,0" 覆盖区块 0..15，已建
hz.rebuild(1000);
check(focusTileBuilds > baseBuilds, 'horizon: markDirtyForChunk 立即重建（绕过去抖）');
const afterUrgent = focusTileBuilds;

/* 玩家移动时，仍在范围内且未发生覆盖变化的瓦片保持原网格。 */
player.pos.x += 16; // 跨一个区块，仅统计当前瓦片，新增地平线边缘瓦片不影响断言。
hz.rebuild(1000);
check(focusTileBuilds === afterUrgent, 'horizon: 单纯跨区块不重建旧瓦片');
check(hz.horizonProxyState().total > 0, 'horizon: 自然世界描绘测试遗迹');
_setFantasyWorld(true);
drainHz();
check(hz.horizonProxyState().total === 0, 'horizon: 奇观世界不绘制仅由地平线推算的建筑');
check(hz.terrainCoverageState(24, 0).horizon, 'horizon: 移除建筑剪影后地形仍存在');

console.log(`lod_urgent: ${checks} checks OK (farBuilds=${farBuilds}, hzBuilds=${hzBuilds})`);
