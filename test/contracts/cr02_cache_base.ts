/* 契约测试：CR-02 缓存底图编辑代际隔离 —— node 直跑：node test/contracts/cr02_cache_base.ts
 *
 * 缓存回归背景：
 *   旧实现释放入 IndexedDB 缓存的是「已被玩家编辑落格」的区块数据；缓存命中后又
 *   applyChunkEdits 回放一次编辑 → 脏底图 + 重复落格风险。编码层无法区分纯生成与含编辑。
 *
 * 现行口径（方向一：首次编辑前快照纯生成底图）：
 *   - 首次实时编辑前，Chunk.baseData 留存编辑前底图（含存档层回放、不含本次改动）；
 *   - 释放入缓存只缓存这份纯底图；实时编辑永远由 chunkEdits 在重载时统一回放；
 *   - 回放幂等：二次 applyChunkEdits 不改变落格；重建后与纯底图的差异格数 == 编辑记录条数。
 *
 * 回归场景（CR-02 要求）：放置方块 → 卸载 → 重载 → 命中/重建后状态与编辑表一致且无重复落格。
 * 本契约在 world.ts 同步路径上锁定同一不变量（异步 cacheGet 命中路径复用同一个 applyChunkEdits）。
 *
 * 运行方式（自打包，同 world_far_read.ts）：src 业务模块以无扩展名说明符互相引用，config.ts
 * 顶层访问 location/localStorage —— Node 原生 import 无法解析，用项目自带 rolldown 打包为单文件
 * ESM 再 import；浏览器依赖以桩模块替换；被测符号（getChunk / setBlock / chunks / chunkEdits /
 * ckey / applyChunkEdits）走真实代码。
 */
import { bundleContract, makeChecker, BANNER_DOC_3, SHARED_STUBS } from '../contracts_harness.ts';

/* —— 桩源码：worldgen 埋可识别标记，其余依赖空转 —— */
const GEN_MARK_INDEX = 64 * 256; // 局部 (x=0, y=64, z=0)
const GEN_MARK_VALUE = 7;       // 非 AIR；断言「纯底图未被编辑污染」用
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
  lighting: 'export function relightRegion() { return null; }\nexport function relightBlockDelta() { return null; }\nexport function getLightRaw() { return 0; }',
  fluid: 'export function notifyFluid() {}',
  crops: 'export function notifyCrops() {}\nexport function registerChunkCrops() {}',
  spawner_registry: 'export function notifySpawnerBlock() {}\nexport function notifySpawnerEdit() {}',
  redstone: 'export function notifyRedstone() {}',
  rails: 'export function notifyRails() {}',
  extworldgen: 'export function stampWorldgenExt() {}',
  geology_registry: 'export function notifyGeology() {}',
  savedata: SHARED_STUBS.savedata,
  portal_rules: 'export function collectPortalGates() { return []; }\nexport function isPortalFrameBlock() { return false; }',
  ext_registry: 'export function extCellRegister() {}\nexport function extCellUnregister() {}',
  registry: 'export function getW() { return undefined; }',
};
const worldStubs = {
  name: 'cr02-cache-base-stubs',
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

const M = await bundleContract('cr02_cache_base', {
  entrySource: `
import * as W from '../../src/world';
import * as B from '../../src/blocks';
export { registerTimedBlockRehydrator } from '../../src/timed_blocks';
export { W, B };
`,
  banner: BANNER_DOC_3,
  transform: { typescript: { onlyRemoveTypeImports: true } },
  plugins: [worldStubs as never],
});

const { W, registerTimedBlockRehydrator } = M as {
  W: typeof import('../../src/world');
  registerTimedBlockRehydrator: typeof import('../../src/timed_blocks').registerTimedBlockRehydrator;
};

const { check, checks } = makeChecker();

const iA = GEN_MARK_INDEX;            // (0, 64, 0)
const iB = 65 * 256 + 5;              // (5, 65, 0)
const k = W.ckey(0, 0);

/* ============================================================
   1. 生成：纯底图就位，尚未有 baseData 快照
============================================================ */
{
  const c0 = W.getChunk(0, 0);
  check(c0.data !== null && c0.data[iA] === GEN_MARK_VALUE, 'generated chunk holds pure base marker');
  check(c0.baseData === undefined, 'no base snapshot before first edit');
}

/* ============================================================
   2. 首次编辑：data 落格，baseData 保留编辑前原值；编辑表记录
============================================================ */
{
  W.setBlock(0, 64, 0, 3);
  const c = W.chunks.get(k) as unknown as { data: Uint16Array; baseData?: Uint16Array };
  check(c.data[iA] === 3, 'first edit lands in live data');
  check(!!c.baseData && c.baseData[iA] === GEN_MARK_VALUE, 'base snapshot keeps pre-edit value at edited cell');
  const em = W.chunkEdits.get(k);
  check(!!em && em.get(iA) === 3, 'edit recorded in chunkEdits');

  // 第二次编辑（另一格）：baseData 同样保持原值，不被后续编辑污染
  W.setBlock(5, 65, 0, 4);
  check(c.data[iB] === 4, 'second edit lands in live data');
  check(c.baseData![iB] === 0, 'base snapshot keeps pre-edit value at second cell');
  check(em!.get(iB) === 4, 'second edit recorded in chunkEdits');
  check(em!.size === 2, 'exactly two edit entries recorded');
}

/* ============================================================
   3. 卸载（data=null）→ 同步重建：回放两次编辑，各落格一次
============================================================ */
{
  const cBefore = W.chunks.get(k) as unknown as { data: Uint16Array; baseData?: Uint16Array | null };
  const base = cBefore.baseData!;
  let replays = 0;
  registerTimedBlockRehydrator((cx, cz, edits) => {
    if (cx !== 0 || cz !== 0) return;
    check(edits.get(iA) === 3 && edits.get(iB) === 4, 'timer rehydration receives the replayed edit table');
    replays++;
  });
  cBefore.data = null; // 模拟远景内存管理释放（编辑表 chunkEdits 保留）

  const c1 = W.getChunk(0, 0);
  check(replays === 1, 'chunk rebuild invokes timer rehydration once');
  check(c1.data !== null, 'freed chunk rebuilds in place');
  check(c1.data[iA] === 3, 'rebuild replay restores first edit once');
  check(c1.data[iB] === 4, 'rebuild replay restores second edit once');
  check(c1.baseData === undefined, 'base snapshot reset after rebuild (re-captured on next edit)');

  // 4. 二次手动回放：幂等，不重复落格
  W.applyChunkEdits(c1);
  check(c1.data[iA] === 3, 'second replay leaves first edit intact');
  check(c1.data[iB] === 4, 'second replay leaves second edit intact');

  // 5. 重建结果与纯底图的差异格数 == 编辑条数（没有额外被烘焙进来的格）
  let diff = 0;
  for (let q = 0; q < c1.data!.length; q++) if (c1.data![q] !== base[q]) diff++;
  check(diff === 2, 'exactly the two edited cells differ from pure base (diff=' + diff + ')');
}

console.log(JSON.stringify({
  checks,
  scenario: {
    cacheBase: 'pre-edit pure base snapshot; live edits replayed from chunkEdits',
    replayIdempotent: true,
    duplicateLanding: 'none',
  },
  status: 'PASS',
}));
