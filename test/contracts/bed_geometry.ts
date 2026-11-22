/* 契约测试：床 9/16 高度非整格几何（Day6 批次）—— node 直跑：node test/contracts/bed_geometry.ts
 *
 * 覆盖（数值来源 minecraft.wiki/w/Bed：碰撞箱高 9/16 格；"Falling on a bed halves the fall damage"）：
 *   1. BED_TOP_HEIGHT = 0.5625 = 9/16（×16 = 9，1/16 网格精确可表示）
 *   2. blockTopHeight 表：8 个床 ID 全为 9/16；实心方块 1；非实心（空气/水/熔岩/火把/植物/蜡烛）0
 *      ——并全 ID 扫描验证三段与 SOLID/isBed 的一致性（表是碰撞的唯一权威）
 *   3. BED_FALL_DAMAGE_FACTOR = 0.5（床上摔落伤害减半，player.ts 摔落结算处乘用）
 *   4. opaqueCullNeighbor 面剔除谓词：邻居不透明且非床才剔除——床 9/16 高、其上 7/16 为空气，
 *      邻居为床时必须照画本面（JS/WASM 两路径共用此语义；WASM 侧 rust mesher.rs culls_neighbor 同型实现）
 *
 * 运行方式说明（自打包，同 lapis.ts）：src 业务模块以无扩展名说明符互相引用且 config.ts 顶层
 * 访问 location/localStorage —— Node 原生 import 无法解析，故用项目自带 rolldown 打包为单文件
 * ESM 再 import。player.ts 的 UI 依赖（creative/menus/input/audio/survival/savedata/crops/world）
 * 以桩模块替换；被测符号（blockTopHeight/opaqueCullNeighbor/两常量）是纯函数/常量，走真实代码。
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
const entryPath = path.join(tmpDir, 'bed_geometry_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import { blockTopHeight, opaqueCullNeighbor, BED_TOP_HEIGHT, BED_FALL_DAMAGE_FACTOR } from '../../src/player';
export { B, blockTopHeight, opaqueCullNeighbor, BED_TOP_HEIGHT, BED_FALL_DAMAGE_FACTOR };
`);

/* —— DOM / 浏览器全局 shim（config.ts 顶层需要；打包 banner 在模块求值前注入）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/* —— UI 桩：player.ts 的渲染/输入/音频/存档依赖置空（被测对象只有纯几何表）—— */
const STUB_SOURCE: Record<string, string> = {
  world: 'export function getBlock() { return 0; }\nexport function setBlock() {}',
  creative: 'export function showToast() {} export function iconFor() { return null; }',
  menus: 'export function heldItem() { return null; }',
  input: 'export let sprintLatch = false;',
  audio: 'export function playNoise() {} export function sndLand() {} export function sndSplash() {} export function sndStep() {}',
  survival: 'export function damage() {}',
  savedata: 'export function markSaveDirty() {}\nexport function deserializeEffects() { return []; }\nexport function serializeEffects() { return []; }',
  crops: 'export function trampleFarmland() {}',
};
const uiStubs = {
  name: 'bed-geometry-ui-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    if (!source.startsWith('./') && !source.startsWith('../')) return null;
    const base = source.replace(/\\/g, '/').split('/').pop();
    return STUB_SOURCE[base] ? 'stub:' + base : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { bed_geometry: entryPath },
  platform: 'node',
  plugins: [uiStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'bed_geometry.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);
const { B, blockTopHeight, opaqueCullNeighbor, BED_TOP_HEIGHT, BED_FALL_DAMAGE_FACTOR } = M as {
  B: typeof import('../../src/blocks');
  blockTopHeight: (b: number) => number;
  opaqueCullNeighbor: (nb: number) => boolean;
  BED_TOP_HEIGHT: number;
  BED_FALL_DAMAGE_FACTOR: number;
};

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

const BED_IDS = [B.BED, B.BED_HEAD, B.BED_HEAD_PX, B.BED_HEAD_NX, B.BED_HEAD_NZ, B.BED_PX, B.BED_NX, B.BED_NZ];

/* —— 1. 官方高度：床碰撞箱 9/16 格 —— */
check(BED_TOP_HEIGHT === 0.5625, 'BED_TOP_HEIGHT = 0.5625');
check(Math.round(BED_TOP_HEIGHT * 16) === 9, '9/16 grid-exact (x16 = 9)');

/* —— 2. blockTopHeight 表：床 9/16、实心 1、非实心 0 —— */
for (const id of BED_IDS) check(blockTopHeight(id) === 0.5625, `bed id ${id} top height 9/16`);
check(blockTopHeight(B.STONE) === 1, 'stone top height 1 (full block)');
check(blockTopHeight(B.DIRT) === 1, 'dirt top height 1');
check(blockTopHeight(B.GLASS) === 1, 'glass (transparent but solid) top height 1');
check(blockTopHeight(B.AIR) === 0, 'air top height 0');
check(blockTopHeight(B.WATER) === 0, 'water top height 0');
check(blockTopHeight(B.LAVA) === 0, 'lava top height 0 (fluid, non-solid)');
check(blockTopHeight(B.TORCH) === 0, 'torch top height 0');
check(blockTopHeight(B.TALL_GRASS) === 0, 'tall grass top height 0');
check(blockTopHeight(B.CANDLE) === 0, 'candle top height 0');
// 全 ID 扫描：三段高度与 SOLID/isBed 逐 ID 一致（表是碰撞唯一权威，不得漏床/漏实心）
for (let t = 0; t < 256; t++) {
  const h = blockTopHeight(t);
  if (B.isBed(t)) check(h === 0.5625, `id ${t}: every bed id maps to 9/16`);
  else if (B.SOLID[t] === 1) check(h === 1, `id ${t}: solid non-bed maps to 1`);
  else check(h === 0, `id ${t}: non-solid maps to 0`);
}

// R40：ext 旁表方块（>255）的顶面高度走 EXT_SOLID（此前 blockTopHeight 只查 u8 SOLID，
// 玩家会直接穿过粘液块/蜂蜜块等所有 ext 实心方块）。
check(blockTopHeight(B.SLIME_BLOCK) === 1, 'ext 840 slime block top height 1');
check(blockTopHeight(B.HONEY_BLOCK) === 1, 'ext 841 honey block top height 1');
check(blockTopHeight(B.SMITHING_TABLE) === 1, 'ext 610 smithing table top height 1');
check(blockTopHeight(9999) === 0, 'unknown ext id top height 0 (non-solid)');

/* —— 3. 摔落减半系数（官方 wiki Bed）—— */
check(BED_FALL_DAMAGE_FACTOR === 0.5, 'BED_FALL_DAMAGE_FACTOR = 0.5 (fall damage halved on beds)');

/* —— 4. 面剔除谓词：邻居不透明且非床才剔除（床不剔除邻居）—— */
check(opaqueCullNeighbor(B.STONE) === true, 'opaque non-bed neighbor culls');
check(opaqueCullNeighbor(B.DIRT) === true, 'dirt neighbor culls');
check(opaqueCullNeighbor(B.BEDROCK) === true, 'bedrock neighbor culls');
check(opaqueCullNeighbor(B.AIR) === false, 'air neighbor does not cull');
check(opaqueCullNeighbor(B.WATER) === false, 'water neighbor does not cull');
check(opaqueCullNeighbor(B.GLASS) === false, 'glass neighbor does not cull');
check(opaqueCullNeighbor(B.TORCH) === false, 'torch neighbor does not cull');
check(opaqueCullNeighbor(B.TALL_GRASS) === false, 'plant neighbor does not cull');
for (const id of BED_IDS) check(opaqueCullNeighbor(id) === false, `bed id ${id} never culls neighbor (7/16 gap above)`);
// 全 ID 扫描：谓词 = OPAQUE 且非床（床例外是本次批次的唯一剔除放宽）
for (let t = 0; t < 256; t++) {
  check(opaqueCullNeighbor(t) === (B.OPAQUE[t] === 1 && !B.isBed(t)), `id ${t}: cull predicate = opaque && !bed`);
}

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
console.log(JSON.stringify({ checks, bedIds: BED_IDS, topHeight: BED_TOP_HEIGHT, fallFactor: BED_FALL_DAMAGE_FACTOR, status: 'PASS' }));
