/* 契约测试：getBlock 远距读语义（P1 1.5 边界锁定）—— node 直跑：node test/contracts/world_far_read.ts
 *
 * 背景（docs/remaining-issues.md 1.5）：getBlock 是纯读接口，但历史上每次未命中都会走 getChunk，
 * 于是「数据已被远景内存管理释放」的区块会被一次远处读取重新生成（噪声 + 结构盖章 + computeTops
 * + 作物扫描，单块数毫秒），一次实体/天气查询即可在渲染帧里触发链式同步重建。
 * 现行口径（src/world.ts setSyncGenAnchor / SYNC_REBUILD_RADIUS = 8）：
 *   - 已存在但 data=null 的区块，距流送锚点 > 8 区块 → 返回 AIR，且不得触发 genChunkData；
 *   - 同种区块距锚点 ≤ 8 区块 → 同步重建一次并返回真实数据（物理兜底语义保留）；
 *   - 从未生成过的坐标 → 仍按需生成（自动测试/交互依赖任意坐标可读，语义未变）。
 *
 * 运行方式（自打包，同 water_chest.ts / bed_geometry.ts）：src 业务模块以无扩展名说明符互相引用，
 * config.ts 顶层访问 location/localStorage —— Node 原生 import 无法解析，用项目自带 rolldown
 * 打包为单文件 ESM 再 import。world.ts 的浏览器依赖（worldgen/mesher/lighting/fluid/crops/
 * spawner_registry/redstone/rails/extworldgen/geology_registry/savedata/portal_rules）以桩模块
 * 替换；genChunkData 桩计数，用于断言「远距读不重建」。被测符号（getBlock / getChunk /
 * setSyncGenAnchor / isChunkDataLoaded / ckey）走真实代码。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：只聚合被测符号（无顶层逻辑）—— */
const entryPath = path.join(tmpDir, 'world_far_read_entry.ts');
writeFileSync(entryPath, `
import * as W from '../../src/world';
import * as B from '../../src/blocks';
export { W, B };
`);

/* —— DOM / 浏览器全局 shim（config.ts 顶层需要）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null,
  addEventListener() {}, removeEventListener() {} };
`;

/* —— 浏览器依赖桩：worldgen 的 genChunkData 计数 + 在 (0,64,0) 局部格埋可识别标记 —— */
const GEN_MARK_INDEX = 64 * 256; // 局部 (x=0, y=64, z=0)
const GEN_MARK_VALUE = 7;        // 非 AIR；断言「返回真实数据」用
const STUB_SOURCE: Record<string, string> = {
  worldgen:
    'globalThis.__contractGenCalls = 0;\n' +
    'export function genChunkData(cx, cz) {\n' +
    '  globalThis.__contractGenCalls++;\n' +
    '  const d = new Uint16Array(16 * 16 * 512);\n' +
    '  d[' + GEN_MARK_INDEX + '] = ' + GEN_MARK_VALUE + ';\n' +
    '  return d;\n' +
    '}\n' +
    'export function computeTops(c) {\n' +
    '  c.maxY = 0;\n' +
    '  if (!c.tops || !c.topType || !c.bots || !c.botType) {\n' +
    '    c.tops = new Int16Array(256); c.topType = new Uint16Array(256);\n' +
    '    c.bots = new Int16Array(256); c.botType = new Uint16Array(256);\n' +
    '  }\n' +
    '}',
  mesher: 'export function buildChunkMesh() {}\nexport function markFarDirty() {}',
  lighting: 'export function relightRegion() { return null; }\nexport function relightBlockDelta() { return null; }',
  fluid: 'export function notifyFluid() {}',
  crops: 'export function notifyCrops() {}\nexport function registerChunkCrops() {}',
  spawner_registry: 'export function notifySpawnerBlock() {}\nexport function notifySpawnerEdit() {}',
  redstone: 'export function notifyRedstone() {}',
  rails: 'export function notifyRails() {}',
  extworldgen: 'export function stampWorldgenExt() {}',
  geology_registry: 'export function notifyGeology() {}',
  savedata: 'export function markSaveDirty() {}',
  portal_rules: 'export function collectPortalGates() { return []; }\nexport function isPortalFrameBlock() { return false; }',
};
const worldStubs = {
  name: 'world-far-read-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    if (!source.startsWith('./') && !source.startsWith('../')) return null;
    const base = source.replace(/\\/g, '/').split('/').pop();
    return STUB_SOURCE[base!] ? 'stub:' + base : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { world_far_read: entryPath },
  platform: 'node',
  plugins: [worldStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'world_far_read.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);
const { W, B } = M as {
  W: typeof import('../../src/world');
  B: typeof import('../../src/blocks');
};
const genCalls = () => (globalThis as unknown as { __contractGenCalls: number }).__contractGenCalls;

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

/** 造一条「数据已被远景内存管理释放」的区块记录（流送层真实形状）。 */
function freedChunk(cx: number, cz: number) {
  const c = {
    cx, cz, data: null, light: null, mesh: null, wmesh: null, maxY: 0,
    tops: null, topType: null, bots: null, botType: null,
    lodFar: true, dataFreed: true,
  };
  W.chunks.set(W.ckey(cx, cz), c as never);
  return c as unknown as { data: Uint16Array | null };
}

/* ============================================================
   1. 已释放且远于 8 区块：返回 AIR 且不触发 genChunkData
============================================================ */
{
  W.setSyncGenAnchor(0, 0);
  const far = freedChunk(30, 30); // 锚点 (0,0) → 切比雪夫距离 30 > 8
  const before = genCalls();
  const t = W.getBlock(30 * 16, 64, 30 * 16);
  check(t === B.AIR, 'far freed chunk read returns AIR (' + t + '), got AIR');
  check(genCalls() === before, 'far freed chunk read does not call genChunkData (calls=' + (genCalls() - before) + ')');
  check(far.data === null, 'far freed chunk keeps data=null (no silent rebuild)');
  check(W.isChunkDataLoaded(30, 30) === false, 'isChunkDataLoaded reports false for a freed chunk');
  check(W.chunks.get(W.ckey(30, 30)) !== undefined, 'freed chunk record is kept (streaming can rebuild it in place)');
}

/* ============================================================
   2. 已释放但在 8 区块内：同步重建一次并返回真实数据
============================================================ */
{
  W.setSyncGenAnchor(0, 0);
  const near = freedChunk(5, 5); // 距离 5 ≤ 8
  const before = genCalls();
  const t = W.getBlock(5 * 16, 64, 5 * 16);
  check(genCalls() - before === 1, 'near freed chunk read rebuilds exactly once (calls=' + (genCalls() - before) + ')');
  check(t === GEN_MARK_VALUE, 'near freed chunk read returns the regenerated block (' + t + ')');
  check(near.data !== null, 'near freed chunk data is materialised in place');
  check(W.isChunkDataLoaded(5, 5) === true, 'isChunkDataLoaded reports true after the sync rebuild');
}

/* ============================================================
   3. 从未生成过的远端区块：仍按需生成（既有语义保留）
============================================================ */
{
  W.setSyncGenAnchor(0, 0); // 远距锚点不改变「从未生成」分支
  const before = genCalls();
  const t = W.getBlock(-40 * 16, 64, -40 * 16);
  check(genCalls() - before === 1, 'never-generated far chunk still generates on demand (calls=' + (genCalls() - before) + ')');
  check(t === GEN_MARK_VALUE, 'never-generated far chunk returns the generated block (' + t + ')');
  check(W.chunks.has(W.ckey(-40, -40)), 'never-generated chunk record is inserted into the chunk map');
  check(W.isChunkDataLoaded(-40, -40) === true, 'never-generated chunk is loaded after the read');
}

/* ============================================================
   4. 未设置锚点时保持旧的全量按需生成语义（setSyncGenAnchor 之前）
============================================================ */
{
  // 该分支在真实运行时只在流送层首帧调用前出现；此处用同一锚点语义反证
  // 「远距读的 AIR 短路依赖锚点」——把锚点搬到远处后，原远区块应可读。
  W.setSyncGenAnchor(30, 30);
  const c = W.chunks.get(W.ckey(30, 30)) as unknown as { data: Uint16Array | null } | undefined;
  check(!!c && c.data === null, 'far chunk still holds no data before the anchor moves next to it');
  const before = genCalls();
  const t = W.getBlock(30 * 16, 64, 30 * 16);
  check(genCalls() - before === 1, 'anchoring next to the freed chunk restores the sync rebuild (calls=' + (genCalls() - before) + ')');
  check(t === GEN_MARK_VALUE, 'anchored freed chunk returns the regenerated block (' + t + ')');
}

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }
console.log(JSON.stringify({
  checks,
  scenario: {
    farFreedChunkReads: 'AIR (no genChunkData)',
    nearFreedChunkReads: 'rebuilt once (real data)',
    neverGeneratedFarChunk: 'generated on demand',
    syncGenAnchorRadius: 8,
  },
  status: 'PASS',
}));
