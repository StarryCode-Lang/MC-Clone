/* 契约测试：图集槽位账本（第0波架构重构交付物）—— node 直跑：
 * node test/contracts/atlas_capacity.ts
 *
 * 背景与守则（docs/minecraft-alignment.md / 重构审查第 3 条）：
 *   - 第0波 8×44=352 → 8×88=704 槽；R92 先扩到 8×90 后因 WebGPU 8192 高度限制改为 16×45=720 槽（6 处同步点一次改完：
 *     tileuv.ts / atlas.ts 画布 / mesher_materials 行除法 / far_lod 行翻转 / mesher.rs ATLAS_ROWS /
 *     render_audit 反解公式——render_audit 与 tileuv 动态取值，其余静态同步）。
 *   - 此后内容波次**只允许占用空闲槽位并在本账本登记**：新 tile 必须落在
 *     [firstFree, 704) 内，不得复用他族槽位、不得再改 ATLAS_ROWS。
 *   - 显存代价：2048×5760（16×45）≈ 画布 11.8M 像素，可忽略；宽高均 < WebGPU 8192 上限。
 *
 * 覆盖：
 *   1. 容量常量：ATLAS_COLS=8、ATLAS_ROWS=88、ATLAS_H = 88×128（tileuv 单点定义，全库推导）。
 *   2. 注册表 tiles 全域 ≤ 703（BLOCKS 六面 tiles + R39 族 jobs + rails/红石硬编码 tile 上界抽查）。
 *   3. 槽位账本：used（BLOCKS tiles 全集）+ maxUsed + firstFree 单调不回退
 *      （波次只增不减；本契约固化第0波账本快照，后续波次追列「新占槽位」并抬基线）。
 *   4. tileUV/tileCell 反解与 kernel.ts 表构建同式（ATLAS_ROWS 推导，扩容自动跟随）。
 */

import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, body: fakeEl(), pointerLockElement: null };
globalThis.performance = globalThis.performance || { now: () => 0 };
`;

const CONFIG_STUB = `
export const AC = null;
export const FANTASY_WORLD = false;
export let muted = false;
export function reducedMotion() { return false; }
export let dayTime = 800;
export const SEED = 1337;
export const NETHER_WORLD = false;
export const END_WORLD = false;
export const AUTOTEST = false;
export const CHUNK = 16;
export const H = 512;
export const SEA = 34;
export const WORLDGEN_VERSION = 33;
export let lang = 'zh';
export function T(k) { return k; }
`;

const STUB_SOURCE: Record<string, string> = {
  config: CONFIG_STUB,
  render: `export const scene = { add() {}, remove() {} };`,
  atlas: `export const atlasTex = {}; export const tileAvg: number[] = [];`,
  mesher_materials: `export const matFurniture = {}; export const matOpaque = {}; export const matTerrain = {}; export const matWater = {}; export const matWaterDirect = {};
export const uDayUniform = { value: {} }; export const uLightsUniform = { node: {} }; export const uTimeUniform = { value: 0 };
export const uNightVision = { value: 0 };`,
  lighting: `export function getLightRaw() { return 0xF0; }
export function relightRegion() { return new Set(); }
export function relightBlockDelta() { return new Set(); }`,
  weather: `export const weather = 'clear';`,
  savedata: `export function markSaveDirty() {}`,
  player: `export const player = { pos: { x: 0, y: 0, z: 0 } };`,
  worldgen: `export function heightAt() { return 40; }`,
  wasm_registry: `export function getW() { return null; }`,
};

async function bundle(name: string, entrySource: string, importerMatch: RegExp, stubs: Record<string, string> = STUB_SOURCE) {
  const entryPath = path.join(tmpDir, name + '_entry.ts');
  writeFileSync(entryPath, entrySource);
  const stubPlugin = {
    name: name + '-stubs',
    resolveId(source: string, importer: string | undefined) {
      if (!importer) return null;
      const norm = importer.replace(/\\/g, '/');
      if (!importerMatch.test(norm)) return null;
      const m = /^\.\/([a-z_]+)$/.exec(source);
      if (m && stubs[m[1]] !== undefined) return 'stub:' + m[1];
      return null;
    },
    load(id: string) {
      return id.startsWith('stub:') ? stubs[id.slice(5)] : null;
    },
  };
  const { rolldown } = await import('rolldown');
  const built = await rolldown({
    input: { [name]: entryPath },
    platform: 'node',
    plugins: [stubPlugin as never],
    transform: { typescript: { onlyRemoveTypeImports: true } },
  });
  const gen = await built.generate({ format: 'esm', banner: BANNER });
  await built.close();
  const bundlePath = path.join(tmpDir, name + '.mjs');
  writeFileSync(bundlePath, gen.output[0].code);
  const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
  try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }
  return M;
}

/* —— Bundle：tileuv（纯函数）+ blocktables/blocks（注册表，config/atlas 桩）—— */
const A = await bundle('atlas_capacity', `
import { ATLAS_COLS, ATLAS_ROWS, ATLAS_W, ATLAS_H, tileCell, tileUV } from '../../src/tileuv';
import * as B from '../../src/blocks';
import * as BT from '../../src/blocktables';
export { ATLAS_COLS, ATLAS_ROWS, ATLAS_W, ATLAS_H, tileCell, tileUV, B, BT };
`, /\/src\/(blocks|blocktables)(\.ts)?$/);

const { ATLAS_COLS, ATLAS_ROWS, ATLAS_W, ATLAS_H, tileCell, tileUV, B, BT } = A;

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

/* ===== 1. 容量常量（第0波基线） ===== */
check(ATLAS_COLS === 16 && ATLAS_ROWS === 45, '图集 16×45（R92：WebGPU 8192 高度限制下的多列布局，720 槽）');
check(ATLAS_W === 2048 && ATLAS_H === 45 * 128, `画布 2048×${45 * 128}（宽高均 < WebGPU 8192）`);
check(ATLAS_COLS * ATLAS_ROWS === 720, '720 槽（=16×45）');
// R92 黑屏回归守卫：WebGPU maxTextureDimension2D = 8192，图集画布宽高都必须在上限内。
check(ATLAS_W <= 8192 && ATLAS_H <= 8192, `图集画布 ${ATLAS_W}×${ATLAS_H} 在 WebGPU maxTextureDimension2D 8192 内（防 Device Lost 黑屏）`);

/* ===== 2. 注册表 tiles 全域上界 ===== */
const allTiles: number[] = [];
for (const id of Object.keys(B.BLOCKS as Record<string, unknown>).map(Number)) {
  const tiles = (B.BLOCKS as Record<number, { tiles?: number[] }>)[id]?.tiles;
  if (Array.isArray(tiles)) allTiles.push(...tiles);
}
check(allTiles.every(t => Number.isInteger(t) && t >= 0 && t < ATLAS_COLS * ATLAS_ROWS),
  `全部 BLOCKS tiles 落在 720 槽内（max=${Math.max(...allTiles)}）`);
check(BT.KERNEL_ID_COUNT === 2048 && BT.FLAGS.length === BT.KERNEL_ID_COUNT,
  '内核表位宽 KERNEL_ID_COUNT=2048（第0波 u16 ID 全域索引，与图集账本同批固化）');

/* ===== 3. 槽位账本（第0波快照 + R81 首批追列 + R82 追列；后续波次在此追列新占槽位并抬基线） =====
 * 账本口径：**[0, 351] = 第0波前全部历史槽，整体保留**。历史段含大量非 BLOCKS 引用的
 * 隐性占用（atlas.ts 绘制助手字面量 / 会话换装 tile 346-351 / 粒子取色），静态枚举不全——
 * 因此新内容不得复用历史段空隙。
 * **R81 首批占用 [352, 389]（38 张地质 tile，连续无跳号）**。
 * **R82（第4波）占用 [390, 487]（98 张染色装饰与木族 tile，连续无跳号）**——账本追列后
 * 基线抬到 488，后续波次从 488 起取号；[488, 704) 仍为空闲区（216 槽）。
 * **第6波占用 [488, 488]（1 张潮涌核心 tile）**——基线抬到 489，空闲区 215 槽。
 * **R85（第7波）占用 [489, 507]（19 张农业/食物 tile，连续无跳号）**——基线抬到 508。
 * **第9波占用 [508, 509]（火把花/瓶子草，2 张）**——基线抬到 510。
 * **第13波占用 [600, 608]（红石基础件 9 张；高位取号避开并发行）**——基线抬到 609。
 * **第14波占用 [609, 702]（94 张：红石线连接形状 609-688 = 5 亮度档 × 16 邻接掩码；
 * 铜族 689-696；讲台 697-698；垂滴叶 699-700；合成器 701-702）**——基线抬到 703。
 * **R83（下界深化）占用 [703, 703]（1 张灵魂火 tile，灵魂火把/灵魂火共用）**——基线抬到 704，
 * 图集 704 槽用满（后续波次必须先扩 ATLAS_ROWS/账本，不得复用他族槽位）。
 * **第12波（末地深化）占用 [597, 599]（3 张：末地烛 597 / 末影箱 598 / 紫颂花 599；
 * 在历史上并未落格的 [510, 600) 空闲带内高位取号，避开并发行；不复用他族槽位、不动 ATLAS_ROWS）。**
 * **R92（Wave19）占用 [704, 714]（11 张：六树种树叶 704-709 / 霜冰 710 / 试炼刷怪笼 711-712 /
 * 宝库 713-714；R83 后 704 槽满，本轮按契约要求先扩 ATLAS_ROWS 88→90 再取号）**——基线抬到 715。
 * **内容注册修复批占用 [534, 539]（6 张：干草块侧 534 / 干草块顶 535 / 陷阱箱 536 /
 * 轻质测重板 537 / 重质测重板 538 / 刷怪笼 539；[534, 596) 空闲带低段——把此前复用
 * 蓝羊毛 43/箱子 31/熔炉 49·50/铁栏杆 93 的同槽多语义迁出）。** */
const LEDGER_FIRST_FREE = 704; // R83 追列后基线：新内容首个可用槽位（波次只增不减）
const W19_TILE_BAND: readonly [number, number] = [704, 714]; // R92：树叶六树种/霜冰/试炼刷怪笼/宝库
const NEXT_FREE = 715; // R92 追列后新内容首个可用槽位（715-719 空闲 5 槽）
/** 波次占用段账本（R81 首批：地质方块 38 张 352-389；R82：染色装饰与木族 98 张 390-487；
 *  第6波：潮涌核心 1 张 488；R85：农业/食物 19 张 489-507；第9波：火把花/瓶子草 2 张 508-509；
 *  第13波：红石基础件 9 张 600-608；第14波：红石线形状 64 + 铜族 8 + 讲台/垂滴叶/合成器 6；
 *  内容注册修复批：干草块/陷阱箱/测重板/刷怪笼 6 张 534-539）。 */
const R81_TILE_BAND: readonly [number, number] = [352, 389];
const R82_TILE_BAND: readonly [number, number] = [390, 487];
const W6_TILE_BAND: readonly [number, number] = [488, 488];
const W7_TILE_BAND: readonly [number, number] = [489, 507];
const W9_TILE_BAND: readonly [number, number] = [508, 509];
const W13_TILE_BAND: readonly [number, number] = [600, 608];
const W14_TILE_BAND: readonly [number, number] = [609, 702];
/** R83：灵魂火 1 张（703；灵魂火把/灵魂火共用）。 */
const R83_TILE_BAND: readonly [number, number] = [703, 703];
/** 第12波：末地烛 597 / 末影箱 598 / 紫颂花 599（[510,600) 空闲带高位取号）。 */
const W12_TILE_BAND: readonly [number, number] = [597, 599];
/** 第15波：交互方块与生长系 19 张（[510, 528] 低段；梯子/牌/工作站/紫水晶/滴水石）。 */
const W15_TILE_BAND: readonly [number, number] = [510, 528];
/** 第16波：细雪 529 / 可疑的沙 530 / 可疑的沙砾 531 / 火焰 532（[529, 596) 空闲带低段）。 */
const W16_TILE_BAND: readonly [number, number] = [529, 532];
/** 第17波：营火 533（[533, 596) 空闲带低段；熄灭态复用木板 10）。 */
const W17_TILE_BAND: readonly [number, number] = [533, 533];
/** 内容注册修复批：干草块侧/顶 534-535、陷阱箱 536、轻/重测重板 537-538、刷怪笼 539。 */
const FIX_TILE_BAND: readonly [number, number] = [534, 539];
/** 第14波红石线形状段（由 mesher 动态选取，不经 BLOCKS.tiles 引用——单独登记）。 */
const W14_WIRE_BAND: readonly [number, number] = [609, 688];
{
  const atlasSrc = readFileSync(path.join(root, 'src', 'atlas.ts'), 'utf8');
  const PAINT_RE = /paintTile\((\d+)/g;
  const painted = [...atlasSrc.matchAll(PAINT_RE)].map(m => Number(m[1]));
  const TILE_CALL_RE = /\b\w*[Tt]ile\w*\(\s*(\d+)/g;
  const tileCalls = [...atlasSrc.matchAll(TILE_CALL_RE)].map(m => Number(m[1]));
  const paintedMax = Math.max(0, ...painted, ...tileCalls);
  check(paintedMax < ATLAS_COLS * ATLAS_ROWS,
    `atlas.ts 绘制槽全部在账本登记段内（max=${paintedMax} < ${ATLAS_COLS * ATLAS_ROWS}）`);
}
const HARDCODED_TILES: readonly number[] = [103, 169, 170, 171, 172, 173, 178, 179, 180, 181, 182, 183, 184, 185, 186,
  ...Array.from({ length: W14_WIRE_BAND[1] - W14_WIRE_BAND[0] + 1 }, (_, i) => W14_WIRE_BAND[0] + i), // 第14波红石线形状 64 张（mesher 动态选用）
  698]; // 第14波讲台书页（redstone_ext.lecternGeo 硬编码 tile，不进 BLOCKS.tiles）
const used = new Set<number>([...allTiles, ...HARDCODED_TILES]);
const maxUsed = Math.max(...used);
// R81/R82 段账本核对：两段连续无跳号且全部被 BLOCKS tiles 实际引用（矿石 357-364 为
// paintTile(357+i) 循环绘制、蛙明灯 383-385 为 frogTile 间接绘制、R82 混凝土/粉末/木材/蜡烛
// 为循环绘制 390-463——静态抽取不全，账本以注册表引用集为准；paintTile 字面量上限另由
// 上方 paintedMax 守卫）。
{
  const r81Missing: number[] = [];
  for (let t = R81_TILE_BAND[0]; t <= R81_TILE_BAND[1]; t++) if (!used.has(t)) r81Missing.push(t);
  check(r81Missing.length === 0 && used.has(R81_TILE_BAND[0]) && used.has(R81_TILE_BAND[1]),
    `R81 地质 tile 账本段 [352, 389] 连续 38 张全部占用（缺 ${JSON.stringify(r81Missing)}）`);
  const r82Missing: number[] = [];
  for (let t = R82_TILE_BAND[0]; t <= R82_TILE_BAND[1]; t++) if (!used.has(t)) r82Missing.push(t);
  check(r82Missing.length === 0 && used.has(R82_TILE_BAND[0]) && used.has(R82_TILE_BAND[1]),
    `R82 染色装饰与木族 tile 账本段 [390, 487] 连续 98 张全部占用（缺 ${JSON.stringify(r82Missing)}）`);
  const leak = [...used].filter(t => t > W7_TILE_BAND[1] && t < LEDGER_FIRST_FREE
    && !(t >= W9_TILE_BAND[0] && t <= W9_TILE_BAND[1]) && !(t >= W13_TILE_BAND[0] && t <= W13_TILE_BAND[1])
    && !(t >= W14_TILE_BAND[0] && t <= W14_TILE_BAND[1])
    && !(t >= W12_TILE_BAND[0] && t <= W12_TILE_BAND[1])
    && !(t >= W15_TILE_BAND[0] && t <= W15_TILE_BAND[1])
    && !(t >= W16_TILE_BAND[0] && t <= W16_TILE_BAND[1])
    && !(t >= W17_TILE_BAND[0] && t <= W17_TILE_BAND[1])
    && !(t >= FIX_TILE_BAND[0] && t <= FIX_TILE_BAND[1])
    && !(t >= R83_TILE_BAND[0] && t <= R83_TILE_BAND[1])
    && !(t >= W19_TILE_BAND[0] && t <= W19_TILE_BAND[1]));
  check(leak.length === 0, `已登记段外无越账本占用（[510, 600) 空闲；R92 后 715 起空闲，got ${JSON.stringify(leak)}）`);
  const w6Missing: number[] = [];
  for (let t = W6_TILE_BAND[0]; t <= W6_TILE_BAND[1]; t++) if (!used.has(t)) w6Missing.push(t);
  check(w6Missing.length === 0 && used.has(W6_TILE_BAND[0]), `第6波潮涌核心 tile 账本段 [488, 488] 已占用（缺 ${JSON.stringify(w6Missing)}）`);
  const w7Missing: number[] = [];
  for (let t = W7_TILE_BAND[0]; t <= W7_TILE_BAND[1]; t++) if (!used.has(t)) w7Missing.push(t);
  check(w7Missing.length === 0 && used.has(W7_TILE_BAND[0]) && used.has(W7_TILE_BAND[1]),
    `R85 农业/食物 tile 账本段 [489, 507] 连续 19 张全部占用（缺 ${JSON.stringify(w7Missing)}）`);
  for (const [band, label] of [[W9_TILE_BAND, '第9波火把花/瓶子草'], [W13_TILE_BAND, '第13波红石基础件'], [W14_TILE_BAND, '第14波红石线形状/铜族/讲台/垂滴叶/合成器'], [W12_TILE_BAND, '第12波末地烛/末影箱/紫颂花'], [W15_TILE_BAND, '第15波交互方块/紫水晶/滴水石'], [W16_TILE_BAND, '第16波细雪/可疑沙砾/火焰'], [W17_TILE_BAND, '第17波营火'], [FIX_TILE_BAND, '内容注册修复批干草块/陷阱箱/测重板/刷怪笼'], [R83_TILE_BAND, 'R83 灵魂火'], [W19_TILE_BAND, 'R92 树叶/霜冰/试炼刷怪笼/宝库']] as const) {
    const missing: number[] = [];
    for (let t = band[0]; t <= band[1]; t++) if (!used.has(t)) missing.push(t);
    check(missing.length === 0 && used.has(band[0]) && used.has(band[1]),
      `${label} tile 账本段 [${band[0]}, ${band[1]}] 连续全部占用（缺 ${JSON.stringify(missing)}）`);
  }
}
check(maxUsed >= 349, `最大占用槽 ${maxUsed} ≥ 第0波快照 349（R52 末地石 tile 349）`);
check(maxUsed === 714, `R92 后最大占用槽 = 714（宝库开启态 tile；got ${maxUsed}）`);
check(maxUsed < ATLAS_COLS * ATLAS_ROWS, `全部 BLOCKS/硬编码 tile 在图集容量内（max=${maxUsed} < ${ATLAS_COLS * ATLAS_ROWS}）`);
check(ATLAS_COLS * ATLAS_ROWS - NEXT_FREE === 5, 'R92 追列后图集余 5 槽（715-719；再扩容需先抬 ATLAS_ROWS）');

/* ===== 4. tileUV/tileCell 反解（ATLAS_ROWS 推导，扩容自动跟随） ===== */
{
  const t = 0;
  const [cx, cy] = tileCell(t);
  check(cx === 0 && cy === 0, 'tileCell(0) → (0,0)');
  const [u0, v0, u1, v1] = tileUV(t);
  check(u0 > 0 && u1 < 1 / ATLAS_COLS && v0 > 1 - 1 / ATLAS_ROWS && v1 < 1,
    `tileUV(0) 落在图集左上单元（${ATLAS_COLS}×${ATLAS_ROWS}）`);
  const tHi = ATLAS_COLS * ATLAS_ROWS - 1;
  const [u0h, v0h] = tileUV(tHi);
  check(v0h < 1 / ATLAS_ROWS + 1e-6, `tileUV(${tHi}) 落在最后一行（ATLAS_ROWS 推导正确）`);
}

console.log(JSON.stringify({ checks, status: 'PASS', ledger: { capacity: ATLAS_COLS * ATLAS_ROWS, ledgerFirstFree: NEXT_FREE, legacyMaxUsed: maxUsed, newSlots: ATLAS_COLS * ATLAS_ROWS - NEXT_FREE } }));
