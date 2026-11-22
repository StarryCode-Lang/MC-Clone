/* 契约测试：第7波「农业作物与食物合成链」—— node 直跑：node test/contracts/w7_agri.ts
 *
 * 覆盖条目（11 项）：
 *   1. 蘑菇种植（红/棕蘑菇 + 巨型蘑菇）—— ext 1335/1336 植物、1331-1333 巨型蘑菇块、
 *      骨粉布局 3 高柄 + 3×3×2 盖（21 块）、暗处扩散/光照门槛静态接线。
 *   2. 兔肉煲 —— 官方 10 饥饿/12 饱和度；熟兔肉+烤马铃薯+胡萝卜+任一蘑菇+碗（红/棕两变体）。
 *   3. 谜之炖菜 —— 6 种花变体（饱和/夜视/抗火/跳跃/失明/再生），物品 effects 与花表一致。
 *   4. 蛋糕分片 —— 7 片（bites 0-6）、每片 2/0.4、EXT_TOP_HEIGHTS 0.5、吃完移除。
 *   5. 堆肥桶 —— 7 层、30/50/65/85/100% 分档、满层产骨粉清零、比较器 0-7。
 *   6. 干海带（海带）—— 海带 ext 1337 + 物品 1416/1417、炉方海带→干海带、干海带块 9⇄9、
 *      干海带块燃料 20 件（源码静态）。
 *   7. 可可豆（可可果）—— 12 状态（3 age × 4 face）、age 掉落 1/2/3、时运 +1 端点。
 *   8. 竹子（竹笋/竹块）—— 植物 1350/1351、竹块 1334（EXT_GRID）、9⇄9 配方。
 *   9. 脚手架 —— ext 1352、6 竹 + 1 线 → 6、非实心可攀爬（player 静态接线）。
 *  10. 发光浆果（洞穴藤蔓）—— 1367/1368、有果亮度 14、采集 1-2 + 时运、骨粉/生长静态。
 *  11. 时运（作物掉落加成）—— 可可豆/发光浆果/甜浆果统一 bonus 端点 + 既有小麦/胡萝卜路径不回归。
 *
 * 运行方式：rolldown 自打包（src 无扩展名导入 + config/crafting 顶层 DOM 需要 banner shim）。
 * Bundle A = blocks/blocktables/agri_rules/mining/fishing 真实；Bundle B = crafting（UI 桩）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });
const src = (p: string): string => readFileSync(path.join(root, 'src', p), 'utf8');

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, body: fakeEl(), pointerLockElement: null };
globalThis.performance = globalThis.performance || { now: () => 0 };
`;

/* crafting.ts 的 UI 依赖桩（同 r79 契约口径） */
const STUB_SOURCE: Record<string, string> = {
  inventory: `export const slots = new Array(9).fill(null);
export const selIdx = 0;
export function updateHeld() {}
export function updateHotbar() {}
export function drawDurability() {}
export function returnStackToHotbar() { return true; }
export function swapSelectedWith() {}`,
  creative: `export function showToast() {} export function iconFor(t) { return {}; }`,
  player: `export const keys = {};`,
  input: `export function _setMouseL() {} export function _setMouseR() {}
export function lockPointer() {} export function releaseGameInput() {}
export const overlayEl = { style: {} };`,
  audio: `export function sndClick() {}`,
  savedata: `export function markSaveDirty() {}`,
  stats: `export function bumpStat() {}`,
  achievements: `export function achvCraft() {}`,
  stack_ops: `export function capacityFor() { return 64; } export function craftStacksAtomic() { return true; }
// crafting.fillRecipe 经共享实现扣料（与 src/stack_ops.takeOneOf 同语义；桩内保持真实行为）
export function takeOneOf(slots, type, onChanged) {
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (!s || s.type !== type || s.count <= 0) continue;
    s.count--;
    if (s.count <= 0) slots[i] = null;
    if (onChanged) onChanged();
    return true;
  }
  return false;
}`,
  armor: `export const ARMOR_SLOT_COUNT = 4; export const armorSlots = [null, null, null, null];
export function unequipArmor() {}`,
};

async function bundle(name: string, entrySource: string, importerMatch: RegExp, stubs: Record<string, string> = {}) {
  const entryPath = path.join(tmpDir, name + '_entry.ts');
  writeFileSync(entryPath, entrySource);
  const stubPlugin = {
    name: name + '-stubs',
    resolveId(source: string, importer: string | undefined) {
      if (!importer) return null;
      const norm = importer.replace(/\\/g, '/');
      // 先处理显式桩名（entry 也可直接 import ../../src/world 等），再按 importer 范围兜底
      const m = /^(?:\.\.\/\.\.\/src\/|\.\/)([a-z_]+)$/.exec(source);
      if (m && stubs[m[1]] !== undefined) return 'stub:' + m[1];
      if (!importerMatch.test(norm)) return null;
      return null;
    },
    load(id: string) { return id.startsWith('stub:') ? stubs[id.slice(5)] : null; },
  };
  const { rolldown } = await import('rolldown');
  const built = await rolldown({ input: { [name]: entryPath }, platform: 'node', plugins: [stubPlugin as never],
    transform: { typescript: { onlyRemoveTypeImports: true } } });
  const gen = await built.generate({ format: 'esm', banner: BANNER });
  await built.close();
  const out = path.join(tmpDir, name + '.mjs');
  writeFileSync(out, gen.output[0].code);
  const M = await import(pathToFileURL(out).href) as Record<string, any>;
  try { rmSync(out, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }
  return M;
}

const A = await bundle('w7_agri_a', `
import * as B from '../../src/blocks';
import * as BT from '../../src/blocktables';
import * as AR from '../../src/agri_rules';
import { blockLoot, silkProbe, fortuneProbe } from '../../src/mining';
import { FISHING_JUNK } from '../../src/fishing';
export { B, BT, AR, blockLoot, silkProbe, fortuneProbe, FISHING_JUNK };
`, /\/src\/(blocks|blocktables|agri_rules|mining|fishing|enchants)(\.ts)?$/);
const C = await bundle('w7_agri_c', `
import * as B from '../../src/blocks';
import { RECIPES, matchRecipe } from '../../src/crafting';
export { B, RECIPES, matchRecipe };
`, /\/src\/crafting(\.ts)?$/, STUB_SOURCE);

/* Bundle R：crops 真实 + world/fx/lighting/audio/weather 桩（运行期登记/掉落/巨菇/采集） */
const CROP_STUBS: Record<string, string> = {
  config: `export const creative = false; export const lang = 'zh'; export const NETHER_WORLD = false; export const END_WORLD = false;`,
  world: `
const store = new Map();
export const chunks = new Map();
export const ckey = (cx, cz) => cx + ',' + cz;
export const ckeyDecode = () => [0, 0];
export function getBlock(x, y, z) { return store.get(x + ',' + y + ',' + z) ?? 0; }
export function setBlock(x, y, z, t) {
  const k = x + ',' + y + ',' + z;
  const old = store.get(k) ?? 0;
  if (old === t) return;
  if (t === 0) store.delete(k); else store.set(k, t);
  const n = globalThis.__w7Notify;
  if (n) n(x, y, z, old, t);
}`,
  ext_registry: `export function extCellsArray() { return []; }`,
  lighting: `export function getLightRaw() { return 0xf0; }`,
  audio: `export function playNoise() {}`,
  weather: `export const wCur = { rain: 0 };`,
  fx: `export const drops = [];
export function spawnDrop(x, y, z, type, vx = 0, vy = 0, vz = 0) { drops.push({ x, y, z, type, vx, vy, vz }); }`,
};
const R = await bundle('w7_agri_r', `
import { notifyCrops, growGiantMushroom, bonemealWave7Plant, harvestGlowBerries, resetCrops } from '../../src/crops';
import { getBlock, setBlock } from '../../src/world';
import { drops } from '../../src/fx';
export { notifyCrops, growGiantMushroom, bonemealWave7Plant, harvestGlowBerries, resetCrops, getBlock, setBlock, drops };
`, /\/src\/crops(\.ts)?$/, CROP_STUBS);

const { B, BT, AR, blockLoot, silkProbe, fortuneProbe, FISHING_JUNK } = A;
const { RECIPES, matchRecipe } = C;
(globalThis as Record<string, unknown>).__w7Notify = R.notifyCrops;
let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const emptyGrid = (): Array<null | { type: number; count: number }> => new Array(9).fill(null);
const grid = (spec: Record<number, string>): Array<null | { type: number; count: number }> => {
  const g = emptyGrid();
  for (const [type, cells] of Object.entries(spec)) for (const c of String(cells)) g[Number(c)] = { type: Number(type), count: 1 };
  return g;
};
const seg = (reg: Record<string, unknown>, lo: number, hi: number): number[] =>
  Object.keys(reg).map(Number).filter(n => Number.isInteger(n) && n >= lo && n <= hi).sort((a, b) => a - b);
const outs = (id: number) => RECIPES.filter((r: { out: number }) => r.out === id);

/* ===== 1. 号段 / 注册表 ===== */
check(BT.MUSHROOM_STEM === 1331 && BT.MUSHROOM_RED_BLOCK === 1332 && BT.MUSHROOM_BROWN_BLOCK === 1333
  && BT.BAMBOO_BLOCK === 1334 && BT.MUSHROOM_RED === 1335 && BT.MUSHROOM_BROWN === 1336
  && BT.KELP === 1337 && BT.COCOA_BASE === 1338 && BT.COCOA_END === 1349
  && BT.BAMBOO === 1350 && BT.BAMBOO_SHOOT === 1351 && BT.SCAFFOLDING === 1352
  && BT.CAKE_BLOCK_BASE === 1353 && BT.CAKE_BLOCK_END === 1359
  && BT.COMPOSTER_LEVEL_BASE === 1360 && BT.COMPOSTER_LEVEL_END === 1366
  && BT.GLOW_VINE === 1367 && BT.GLOW_VINE_BERRIES === 1368,
  'R85 ext 方块号段 1331-1368 连续（38 块：4 整格 + 34 状态件）');
check(B.BLOCKS[BT.MUSHROOM_STEM]?.name === '蘑菇柄' && B.BLOCKS[BT.BAMBOO_BLOCK]?.name === '竹块'
  && B.BLOCKS[BT.SCAFFOLDING]?.name === '脚手架' && B.BLOCKS[BT.KELP]?.name === '海带'
  && B.BLOCKS[BT.GLOW_VINE_BERRIES]?.name === '洞穴藤蔓', '新方块 BLOCKS 名称注册');
check(seg(B.ITEMS, 1331, 1368).length === 0, '物品表在 1331-1368 无条目（方块/物品不同号）');
check(seg(B.BLOCKS, 1331, 1368).length === 38, `BLOCKS 在 1331-1368 恰好 38 条目（got ${seg(B.BLOCKS, 1331, 1368).length}）`);
check(B.IT_MUSHROOM_RED === 1407 && B.IT_MUSHROOM_BROWN === 1408 && B.IT_RABBIT_STEW === 1409
  && B.IT_SUSPICIOUS_STEW_DANDELION === 1410 && B.IT_SUSPICIOUS_STEW_OXEYE_DAISY === 1415
  && B.IT_KELP === 1416 && B.IT_DRIED_KELP === 1417 && B.IT_COCOA_BEANS === 1418
  && B.IT_BAMBOO === 1419 && B.IT_BAMBOO_SHOOT === 1420 && B.IT_GLOW_BERRIES === 1421,
  'R85 物品号段 1407-1421（15 件：2 蘑菇 + 兔肉煲 + 6 谜之炖菜 + 海带/干海带 + 可可豆 + 竹/竹笋 + 发光浆果）');
check(seg(B.ITEMS, 1407, 1421).length === 15, 'ITEMS 1407-1421 连续 15 条');
check(B.ITEMS[B.IT_RABBIT_STEW].food === 10 && B.ITEMS[B.IT_RABBIT_STEW].sat === 12,
  '兔肉煲 10 饥饿 / 12 饱和度（官方）');
check(B.ITEMS[B.IT_KELP].food === 1 && B.ITEMS[B.IT_KELP].sat === 0.6
  && B.ITEMS[B.IT_DRIED_KELP].food === 1 && B.ITEMS[B.IT_DRIED_KELP].sat === 0.6
  && B.ITEMS[B.IT_DRIED_KELP].alwaysEdible === true,
  '海带/干海带 1/0.6；干海带满饥饿可食');
check(B.ITEMS[B.IT_GLOW_BERRIES].food === 2 && B.ITEMS[B.IT_GLOW_BERRIES].sat === 0.4
  && B.ITEMS[B.IT_GLOW_BERRIES].alwaysEdible === true, '发光浆果 2/0.4 且满饥饿可食');
check(B.ITEMS[B.IT_CAKE].food === undefined && B.ITEMS[B.IT_CAKE].maxStack === 1,
  '蛋糕不再是手持食物（改为放置方块分片）');

/* ===== 2. 主通道 / 碰撞 / 光照 / 图集静态 ===== */
const gridIds = new Set(B.EXT_GRID_IDS);
for (const id of [BT.MUSHROOM_STEM, BT.MUSHROOM_RED_BLOCK, BT.MUSHROOM_BROWN_BLOCK, BT.BAMBOO_BLOCK]) {
  check(gridIds.has(id) && B.OPAQUE[id] === 1 && B.SOLID[id] === 1, `整格方块 ${id} 进 EXT_GRID/OPAQUE/SOLID`);
}
check(B.EXT_GRID.has(BT.GLOW_VINE) && B.EXT_GRID.has(BT.GLOW_VINE_BERRIES)
  && B.OPAQUE[BT.GLOW_VINE_BERRIES] === 0 && B.isExtGridBlock(BT.GLOW_VINE_BERRIES),
  '洞穴藤蔓进数据区主通道（wasm 光照 BFS 可见）但非不透明（十字面透光）');
check(B.EMISSION[BT.GLOW_VINE_BERRIES] === 14 && B.EMISSION[BT.GLOW_VINE] === 0,
  '洞穴藤蔓有果亮度 14 / 无果 0');
check(B.EXT_TOP_HEIGHTS.get(BT.CAKE_BLOCK_BASE) === 0.5 && B.EXT_SOLID.has(BT.CAKE_BLOCK_END)
  && B.EXT_SOLID.has(BT.COMPOSTER_LEVEL_BASE) && B.EXT_SOLID.has(BT.COMPOSTER_LEVEL_END),
  '蛋糕半格顶面 + 蛋糕/堆肥桶等级实心');
check(!B.EXT_SOLID.has(BT.SCAFFOLDING) && !B.EXT_SOLID.has(BT.MUSHROOM_RED)
  && !B.EXT_SOLID.has(BT.KELP) && !B.EXT_SOLID.has(BT.COCOA_BASE) && !B.EXT_SOLID.has(BT.GLOW_VINE),
  '脚手架/植物/可可果/藤蔓非实心（脚手架可攀爬穿过）');
check(B.isCocoa(BT.COCOA_BASE) && B.cocoaId(2, 3) === BT.COCOA_END
  && B.cocoaAgeOf(BT.COCOA_END) === 2 && B.cocoaFaceOf(BT.COCOA_END) === 3,
  '可可果 age/face 编码往返（age 0-2 × face 0-3）');
check(B.cakeBlockOf(0) === BT.CAKE_BLOCK_BASE && B.cakeBlockOf(6) === BT.CAKE_BLOCK_END
  && B.cakeBlockOf(99) === BT.CAKE_BLOCK_END && B.cakeBitesOf(BT.CAKE_BLOCK_END) === 6,
  '蛋糕 bites 0-6 编码往返（钳制）');
check(B.composterLevelOf(B.STATION_COMPOSTER) === 0 && B.composterOfLevel(1) === BT.COMPOSTER_LEVEL_BASE
  && B.composterOfLevel(7) === BT.COMPOSTER_LEVEL_END && B.composterOfLevel(99) === BT.COMPOSTER_LEVEL_END,
  '堆肥桶等级 0（既有工作站）与 1-7 往返');
const atlasSrc = src('atlas.ts');
for (const t of [491, 492, 493, 494, 498, 499, 500, 501, 502, 503, 504, 505, 506, 507]) {
  check(atlasSrc.includes(`paintTile(${t},`), `atlas 新画 tile ${t}`);
}
check(atlasSrc.includes('[[489, [176, 48, 40]') && atlasSrc.includes('paintTile(495 + age'),
  'atlas 循环绘制蘑菇植物 489/490 与可可果 495-497');
const ledger = src('../test/contracts/atlas_capacity.ts');
const ledgerFree = /const LEDGER_FIRST_FREE = ([0-9]+)/.exec(ledger);
check(!!ledgerFree && Number(ledgerFree[1]) >= 508 && ledger.includes('const W7_TILE_BAND: readonly [number, number] = [489, 507]'),
  '图集账本 R85 [489, 507] 已登记（后续波次基线 ≥ 508）');

/* ===== 3. 蘑菇种植 / 巨型蘑菇 ===== */
check(B.isMushroomPlant(BT.MUSHROOM_RED) && B.isMushroomPlant(BT.MUSHROOM_BROWN)
  && B.BLOCKS[BT.MUSHROOM_RED].drop === 0 && B.BLOCKS[BT.MUSHROOM_BROWN].drop === 0,
  '红/棕蘑菇植物掉落统一走 notifyCrops（blockLoot 不双掉）');
const redLayout = AR.giantMushroomLayout(true);
const brownLayout = AR.giantMushroomLayout(false);
check(redLayout.length === 21 && redLayout.filter(b => b.type === BT.MUSHROOM_STEM).length === 3
  && redLayout.filter(b => b.type === BT.MUSHROOM_RED_BLOCK).length === 18,
  '红巨型蘑菇布局 = 3 柄 + 18 红块（2 层 3×3 盖）');
check(brownLayout.every(b => b.type !== BT.MUSHROOM_RED_BLOCK) && brownLayout.some(b => b.type === BT.MUSHROOM_BROWN_BLOCK),
  '棕巨型蘑菇布局使用棕蘑菇块');
check(AR.giantMushroomAirCells().length === 21 && AR.giantMushroomAirCells().every(([dx, , dz]) => Math.abs(dx) <= 1 && Math.abs(dz) <= 1),
  '巨型蘑菇空间检查 21 格（3×3 盖 + 柄）');
check(silkProbe(BT.MUSHROOM_RED_BLOCK)[0]?.type === BT.MUSHROOM_RED_BLOCK
  && silkProbe(BT.MUSHROOM_STEM)[0]?.type === BT.MUSHROOM_STEM,
  '精准采集巨型蘑菇块掉自身');
check(blockLoot(BT.MUSHROOM_RED_BLOCK, null, () => 0.999)[0]?.type === B.IT_MUSHROOM_RED
  && blockLoot(BT.MUSHROOM_RED_BLOCK, null, () => 0.999)[0]?.count === 2,
  '无精准红蘑菇块上限掉 2 红蘑菇');
check(blockLoot(BT.MUSHROOM_BROWN_BLOCK, null, () => 0).length === 0,
  '无精准棕蘑菇块下限掉 0');
const cropsSrc = src('crops.ts');
check(cropsSrc.includes('export function growGiantMushroom') && cropsSrc.includes('const grew = growGiantMushroom') === false
  && src('interaction.ts').includes('growGiantMushroom(hit.x, hit.y, hit.z)'),
  '骨粉催熟巨型蘑菇接线（crops 导出 + interaction 消费）');
check(cropsSrc.includes('tickMushroom') && cropsSrc.includes('>= 13') && cropsSrc.includes('1 / 25'),
  '蘑菇暗处扩散（光照 <13、1/25 随机刻）');

/* ===== 4. 兔肉煲 / 谜之炖菜 ===== */
const rabbit = outs(B.IT_RABBIT_STEW);
check(rabbit.length === 2 && rabbit.every((r: any) => r.kind === 'shapeless' && r.n === 1
  && r.cost.some((c: any) => c[0] === B.IT_RABBIT_COOKED && c[1] === 1)
  && r.cost.some((c: any) => c[0] === B.IT_BAKED_POTATO && c[1] === 1)
  && r.cost.some((c: any) => c[0] === B.IT_CARROT && c[1] === 1)
  && r.cost.some((c: any) => c[0] === B.IT_BOWL && c[1] === 1)),
  '兔肉煲两条官方 shapeless（熟兔肉 + 烤马铃薯 + 胡萝卜 + 碗 + 红/棕蘑菇）');
check(rabbit.some((r: any) => r.cost.some((c: any) => c[0] === B.IT_MUSHROOM_RED))
  && rabbit.some((r: any) => r.cost.some((c: any) => c[0] === B.IT_MUSHROOM_BROWN)),
  '兔肉煲红/棕蘑菇两变体各一');
check(outs(B.IT_MUSHROOM_STEW).length === 1 && outs(B.IT_MUSHROOM_STEW)[0].cost.some((c: any) => c[0] === B.IT_BOWL),
  '蘑菇煲官方 shapeless（红+棕蘑菇+碗）');
const stewFlowers: Array<[number, number, string]> = [
  [B.DANDELION, B.IT_SUSPICIOUS_STEW_DANDELION, 'saturation'],
  [B.POPPY, B.IT_SUSPICIOUS_STEW_POPPY, 'nightVision'],
  [B.ALLIUM, B.IT_SUSPICIOUS_STEW_ALLIUM, 'fireres'],
  [B.CORNFLOWER, B.IT_SUSPICIOUS_STEW_CORNFLOWER, 'jumpBoost'],
  [B.AZURE_BLUET, B.IT_SUSPICIOUS_STEW_AZURE_BLUET, 'blindness'],
  [B.OXEYE_DAISY, B.IT_SUSPICIOUS_STEW_OXEYE_DAISY, 'regeneration'],
];
for (const [flower, item, effect] of stewFlowers) {
  const r = outs(item);
  check(r.length === 1 && r[0].kind === 'shapeless'
    && r[0].cost.some((c: any) => c[0] === flower && c[1] === 1)
    && r[0].cost.some((c: any) => c[0] === B.IT_MUSHROOM_RED && c[1] === 1)
    && r[0].cost.some((c: any) => c[0] === B.IT_MUSHROOM_BROWN && c[1] === 1)
    && r[0].cost.some((c: any) => c[0] === B.IT_BOWL && c[1] === 1),
    `谜之炖菜配方（${effect} 花 ${flower}）`);
  check(B.ITEMS[item].effects?.[0]?.id === effect, `谜之炖菜 ${item} 效果 = ${effect}`);
  check(AR.SUSPICIOUS_STEW_EFFECTS.get(flower)?.id === effect && AR.suspiciousStewItemOf(flower) === item,
    `谜之炖菜花表 ${flower} → ${effect}/${item}`);
}
check(AR.SUSPICIOUS_STEW_EFFECTS.size === 6 && AR.SUSPICIOUS_STEW_ITEMS.size === 6,
  '谜之炖菜 6 种花效果/物品变体全表');
check(matchRecipe(grid({ [B.IT_BOWL]: '4', [B.IT_MUSHROOM_RED]: '0', [B.IT_MUSHROOM_BROWN]: '1', [B.ALLIUM]: '2' }))?.out.type === B.IT_SUSPICIOUS_STEW_ALLIUM,
  'matchRecipe 实际匹配红+棕蘑菇+碗+绛紫花 → 谜之炖菜（抗火变体）');

/* ===== 5. 蛋糕分片 ===== */
check(BT.CAKE_SLICES === 7 && BT.CAKE_SLICE_FOOD === 2 && BT.CAKE_SLICE_SAT === 0.4,
  '蛋糕 7 片、每片 2 饥饿 / 0.4 饱和度（官方）');
check(B.BLOCKS[BT.CAKE_BLOCK_BASE].drop === 0 && B.BLOCKS[BT.CAKE_BLOCK_END].drop === 0,
  '蛋糕方块破坏不掉落（官方无掉落）');
check(blockLoot(BT.CAKE_BLOCK_BASE, null, () => 0).length === 0, 'blockLoot 蛋糕返回空');
check(src('interaction.ts').includes('isCakeBlock(target.b)') && src('interaction.ts').includes('CAKE_SLICES')
  && src('interaction.ts').includes('player.hunger < 20'), 'interaction 蛋糕分片食用（满饥饿不可吃）');

/* ===== 6. 堆肥桶 ===== */
check(AR.COMPOST_LEVELS === 7 && AR.compostChanceOf(B.IT_SEEDS) === 0.3
  && AR.compostChanceOf(B.IT_WHEAT) === 0.5 && AR.compostChanceOf(B.IT_BREAD) === 0.65
  && AR.compostChanceOf(B.IT_CAKE) === 1 && AR.compostChanceOf(B.IT_KELP) === 0.3
  && AR.compostChanceOf(999999) === undefined,
  '堆肥成功率分档 30/50/65/85/100%（不可堆肥 undefined）');
check(AR.compostUse(0, B.IT_WHEAT, () => 0).level === 1
  && AR.compostUse(0, B.IT_WHEAT, () => 0.999).level === 0
  && AR.compostUse(6, B.IT_CAKE, () => 0.5).level === 7,
  '堆肥随机推进端点（成功 +1 / 失败不变）');
check(AR.compostUse(7, B.IT_WHEAT, () => 0.5).boneMeal === true
  && AR.compostUse(7, B.IT_WHEAT, () => 0.5).level === 0
  && AR.compostUse(7, B.IT_WHEAT, () => 0.5).consumed === false
  && AR.compostUse(7, 999999, () => 0.5).consumed === false,
  '满 7 层使用 → 1 骨粉并清零，且不消耗手持物品（官方 collect 语义）');
check(AR.composterExtract(7).boneMeal === true && AR.composterExtract(7).level === 0
  && AR.composterExtract(6).boneMeal === false && AR.composterExtract(6).level === 6,
  '空手取满层堆肥桶 → 1 骨粉并清零；未满无产出');
check(src('interaction.ts').includes('const extract = composterExtract(lv)'),
  'interaction 满层优先走取骨粉通道（不被投料分支吞掉）');
check(AR.composterComparatorSignal(0) === 0 && AR.composterComparatorSignal(7) === 7
  && src('redstone.ts').includes('composterComparatorSignal(composterLevelOf(b))'),
  '比较器输出 = 堆肥层数 0-7（运行时接线）');
check(src('interaction.ts').includes('isComposter(target.b)') && src('interaction.ts').includes('compostUse(')
  && src('interaction.ts').includes('composterExtract('), 'interaction 堆肥桶右键接线');

/* ===== 7. 干海带 / 海带 ===== */
check(B.isKelp(BT.KELP) && B.BLOCKS[BT.KELP].drop === 0 && B.ITEMS[B.IT_KELP].food === 1,
  '海带植物 ext 1337 / 掉落走 notifyCrops / 物品可食');
const furnaceSrc = src('furnace.ts');
check(furnaceSrc.includes('[IT_KELP, IT_DRIED_KELP]'), '熔炉海带 → 干海带（官方炉方）');
check(furnaceSrc.includes('[DRIED_KELP_BLOCK, 20]') && furnaceSrc.includes('[IT_BAMBOO, 0.5]')
  && furnaceSrc.includes('[BAMBOO_BLOCK, 1.5]') && furnaceSrc.includes('[SCAFFOLDING, 0.5]'),
  '燃料：干海带块 20 / 竹块 1.5 / 竹子 0.5 / 脚手架 0.5');
check(B.DRIED_KELP_BLOCK === 789 && B.BLOCKS[789]?.en === 'Dried Kelp Block' && B.EXT_SOLID.has(789),
  '干海带块复用 R39 族方块 789（已实心注册）');
check(outs(B.DRIED_KELP_BLOCK).length === 1 && outs(B.DRIED_KELP_BLOCK)[0].n === 1
  && outs(B.IT_DRIED_KELP).some((r: any) => r.n === 9),
  '干海带块 9 ⇄ 9 双向配方');
check(FISHING_JUNK.includes(B.IT_KELP) && FISHING_JUNK.includes(B.IT_BAMBOO),
  '钓鱼垃圾池含海带/竹子（官方 Junk 表来源）');
check(src('interaction.ts').includes("foodIt.kind.startsWith('potion') || foodIt.kind === 'bottleW'"),
  '普通食物（海带/干海带/发光浆果）不返还玻璃瓶（仅水瓶/药水返瓶）');
check(src('crops.ts').includes('function tickKelp') && src('crops.ts').includes('>= 26'),
  '海带随机刻向上生长、柱高上限 26');
check(src('interaction.ts').includes('slots[selIdx]?.type === IT_KELP'),
  '海带放置射线纳入水体（否则 hit.b 永远不是 WATER，放置分支不可达）');
check(src('crops.ts').includes('if (t === KELP)') && src('crops.ts').includes('from bone meal usage'),
  '骨粉海带向上长一格（官方 /w/Kelp）');

/* ===== 8. 可可豆 / 可可果 ===== */
check(B.isCocoaLog(B.LOG) && B.isCocoaLog(B.CHERRY_LOG) && B.isCocoaLog(1119) && !B.isCocoaLog(B.STONE),
  '可可果可附着原木（橡/樱/六木材族/R39 世界族）');
check(AR.cocoaDropCount(0) === 1 && AR.cocoaDropCount(1) === 2 && AR.cocoaDropCount(2) === 3,
  '可可果 age 0/1/2 掉落 1/2/3');
check(AR.cocoaDropCount(2, 3, () => 0) === 4 && AR.cocoaDropCount(2, 3, () => 0.999) === 3,
  '时运 III 可可豆上限 +1 端点（上限 4）');
check(B.BLOCKS[BT.COCOA_BASE].drop === 0 && src('crops.ts').includes('cocoaDropCount(cocoaAgeOf(oldT), harvestFortune())'),
  '可可果掉落走 notifyCrops（含时运钩子）');
check(outs(B.IT_COOKIE).length === 1 && outs(B.IT_COOKIE)[0].n === 8
  && outs(B.IT_COOKIE)[0].cost.some((c: any) => c[0] === B.IT_COCOA_BEANS && c[1] === 1)
  && outs(B.IT_COOKIE)[0].cost.some((c: any) => c[0] === B.IT_WHEAT && c[1] === 2),
  '曲奇改官方配方 2 小麦 + 1 可可豆 → 8');
check(src('interaction.ts').includes('isCocoaLog(hit.b)') && src('interaction.ts').includes('cocoaId(0, face)'),
  '可可豆右键原木侧面种植接线');
check(src('crops.ts').includes('function tickCocoa') && src('crops.ts').includes('cocoaId(age + 1, cocoaFaceOf(t))'),
  '可可果随机刻 age+1（保持附着面）');
check(src('crops.ts').includes('if (isCocoa(t))') && src('crops.ts').includes('force the cocoa pod forward by one growth stage'),
  '骨粉可可果推进 1 个 age（官方 /w/Cocoa）');

/* ===== 9. 竹子 / 竹块 / 脚手架 ===== */
check(B.isBamboo(BT.BAMBOO) && B.isBambooShoot(BT.BAMBOO_SHOOT) && B.BLOCKS[BT.BAMBOO_BLOCK].drop === BT.BAMBOO_BLOCK,
  '竹/竹笋植物与竹块注册');
check(outs(B.BAMBOO_BLOCK).length === 1 && outs(B.BAMBOO_BLOCK)[0].n === 1
  && outs(B.IT_BAMBOO).some((r: any) => r.n === 9), '竹块 9 ⇄ 9 双向配方');
check(outs(B.SCAFFOLDING).length === 1 && outs(B.SCAFFOLDING)[0].n === 6
  && outs(B.SCAFFOLDING)[0].cost.some((c: any) => c[0] === B.IT_BAMBOO && c[1] === 6)
  && outs(B.SCAFFOLDING)[0].cost.some((c: any) => c[0] === B.IT_STRING && c[1] === 1),
  '脚手架 6 竹 + 1 线 → 6（官方 shapeless）');
check(B.isScaffolding(BT.SCAFFOLDING) && B.BLOCKS[BT.SCAFFOLDING].hard === 0,
  '脚手架 ext 1352 / 硬度 0');
check(src('player.ts').includes('isScaffolding(feetB)') && src('player.ts').includes('SCAFFOLD_CLIMB_SPEED'),
  '脚手架攀爬（空格上爬/潜行下降/缓降）接线');
check(src('interaction.ts').includes('isScaffolding(tid)') && src('interaction.ts').includes('BAMBOO_SHOOT'),
  '脚手架放置支撑 + 竹/竹笋种植接线');
check(src('crops.ts').includes('function tickBamboo') && src('crops.ts').includes('>= 12'),
  '竹子随机刻生长、柱高上限 12');

/* ===== 10. 发光浆果 / 洞穴藤蔓 ===== */
check(B.isGlowVine(BT.GLOW_VINE) && B.isGlowVine(BT.GLOW_VINE_BERRIES)
  && B.glowVineHasBerries(BT.GLOW_VINE_BERRIES) && !B.glowVineHasBerries(BT.GLOW_VINE)
  && B.glowVineOf(true) === BT.GLOW_VINE_BERRIES,
  '洞穴藤蔓有/无果两态');
check(AR.glowBerryDropCount(false) === 0 && AR.glowBerryDropCount(true, 0, () => 0) === 1
  && AR.glowBerryDropCount(true, 0, () => 0.999) === 2,
  '发光浆果无果 0 / 有果 1-2');
{
  let gi = 0;
  const seq = [0.999, 0]; // base 2 + 时运判定通过 → 3
  check(AR.glowBerryDropCount(true, 3, () => seq[(gi++) % 2]) === 3,
    '发光浆果时运 III 上限端点（基础 2 + 时运 +1）');
  gi = 0;
  const seqLow = [0, 0.999]; // base 1 + 时运判定失败 → 1
  check(AR.glowBerryDropCount(true, 3, () => seqLow[(gi++) % 2]) === 1,
    '发光浆果时运 III 下限端点（基础 1 + 时运失败）');
}
check(src('crops.ts').includes('export function harvestGlowBerries') && src('crops.ts').includes('function tickGlowVine')
  && src('interaction.ts').includes('harvestGlowBerries(target.x'),
  '发光浆果采集/随机刻/骨粉接线');
check(src('interaction.ts').includes('hit.fy === -1 && isSolid(hit.b)') && src('interaction.ts').includes('GLOW_VINE_BERRIES'),
  '发光浆果右键实心底面挂藤');
check(B.BLOCKS[BT.GLOW_VINE].drop === 0 && B.BLOCKS[BT.GLOW_VINE_BERRIES].drop === 0,
  '藤蔓掉落走 notifyCrops（有果掉浆果、无果不掉藤）');
check(src('crops.ts').includes('glowBerryDropCount(glowVineHasBerries(oldT), harvestFortune())'),
  '藤蔓破坏/支撑级联掉落含时运');

/* ===== 11. 时运（作物掉落加成） ===== */
check(AR.sweetBerryDropCount(0, () => 0.999) === 3 && AR.sweetBerryDropCount(0, () => 0) === 1,
  '甜浆果基础 1-3');
{
  let si = 0;
  const seqHi = [0.999, 0];
  const seqLo = [0, 0.999];
  check(AR.sweetBerryDropCount(3, () => seqHi[(si++) % 2]) === 4,
    '甜浆果时运 III 上限端点（基础 3 + 时运 +1）');
  si = 0;
  check(AR.sweetBerryDropCount(3, () => seqLo[(si++) % 2]) === 1,
    '甜浆果时运 III 下限端点（基础 1 + 时运失败）');
}
check(src('crops.ts').includes('harvestSweetBerries(x: number, y: number, z: number, random: () => number = Math.random,')
  && src('crops.ts').includes('fortune = 0'), '甜浆果采集接受时运参数');
check(src('interaction.ts').includes('harvestSweetBerries(target.x, target.y, target.z, Math.random, enchLevelOf(slots[selIdx], ENCH_FORTUNE))')
  && src('interaction.ts').includes('harvestGlowBerries(target.x, target.y, target.z, Math.random, enchLevelOf(slots[selIdx], ENCH_FORTUNE))'),
  '右键采集甜浆果/发光浆果传入手持时运等级');
check((globalThis as Record<string, unknown>).__mcBreakFortune === undefined,
  '破坏时运钩子默认未设置（interaction.breakBlock 前后成对写/清）');
check(src('interaction.ts').includes('__mcBreakFortune = enchListLevel(slots[selIdx]?.ench, ENCH_FORTUNE)')
  && src('interaction.ts').includes('__mcBreakFortune = 0'), 'breakBlock 时运钩子成对写入/清零');
check(BT.CAKE_SLICES === 7 && RECIPES.length >= 405, `配方总数 ≥ 405（第7波 395 + 第8波 +10；后续波次只增不减，got ${RECIPES.length}）`);

/* ===== 12. 运行期（crops 真实 + world/fx 桩）：登记/掉落/巨菇/骨粉/采集 ===== */
const clearDrops = () => { R.drops.length = 0; };
const dropTypes = (): number[] => R.drops.map((d: { type: number }) => d.type);
R.resetCrops(); clearDrops();
R.setBlock(0, 63, 0, B.SAND);
R.setBlock(0, 64, 0, BT.KELP);
check(R.getBlock(0, 64, 0) === BT.KELP, '海带放置入桩世界');
R.setBlock(0, 64, 0, 0);
check(dropTypes().length === 1 && dropTypes()[0] === B.IT_KELP, '海带破坏经 notifyCrops 掉 1 海带');

R.setBlock(1, 63, 1, B.SAND);
R.setBlock(1, 64, 1, BT.MUSHROOM_RED);
clearDrops();
R.setBlock(1, 64, 1, 0);
check(dropTypes().length === 1 && dropTypes()[0] === B.IT_MUSHROOM_RED, '蘑菇破坏经 notifyCrops 掉 1 红蘑菇');

R.setBlock(5, 63, 5, B.LOG);
R.setBlock(5, 64, 5, B.LOG);
R.setBlock(5, 64, 6, B.cocoaId(2, 0));
clearDrops();
R.setBlock(5, 64, 6, 0);
check(dropTypes().filter(t => t === B.IT_COCOA_BEANS).length === 3, '可可果 age2 破坏掉 3 可可豆');
check(R.getBlock(5, 64, 5) === B.LOG, '可可果附着原木保留');

R.setBlock(2, 64, 2, BT.GLOW_VINE_BERRIES);
clearDrops();
const got = R.harvestGlowBerries(2, 64, 2, () => 0.999);
check(got === 2 && R.getBlock(2, 64, 2) === BT.GLOW_VINE
  && dropTypes().filter(t => t === B.IT_GLOW_BERRIES).length === 2,
  '发光浆果采集 2 个并回到无果态');

R.setBlock(10, 63, 10, B.GRASS);
R.setBlock(10, 64, 10, BT.MUSHROOM_RED);
check(R.growGiantMushroom(10, 64, 10) === true, '骨粉巨型蘑菇空间检查通过并建成');
check(R.getBlock(10, 67, 10) === BT.MUSHROOM_STEM && R.getBlock(10, 68, 10) === BT.MUSHROOM_RED_BLOCK
  && R.getBlock(9, 68, 9) === BT.MUSHROOM_RED_BLOCK, '巨型蘑菇 3 高柄 + 3×3×2 红块盖');
R.setBlock(10, 64, 10, BT.MUSHROOM_RED);
const noSpace = (() => {
  R.setBlock(10, 65, 10, B.STONE);
  return R.growGiantMushroom(10, 64, 10);
})();
check(noSpace === false, '巨型蘑菇空间被占时不生成');

R.setBlock(20, 64, 20, BT.BAMBOO_SHOOT);
check(R.bonemealWave7Plant(20, 64, 20) === true && R.getBlock(20, 64, 20) === BT.BAMBOO,
  '骨粉竹笋 → 竹子');

// 骨粉海带：顶端上方水体 → 向上长一格（官方 /w/Kelp bone meal usage）
R.setBlock(30, 63, 30, B.SAND);
R.setBlock(30, 64, 30, BT.KELP);
R.setBlock(30, 65, 30, B.WATER);
check(R.bonemealWave7Plant(30, 64, 30) === true && R.getBlock(30, 65, 30) === BT.KELP,
  '骨粉海带 → 顶端长高一格');

// 骨粉可可果：age 0 → 1 且附着面保持（face 0 = +z 侧，支撑原木在 z-1）
R.setBlock(32, 64, 31, B.LOG);
R.setBlock(32, 64, 32, B.cocoaId(0, 0));
const cocoaGrew = R.bonemealWave7Plant(32, 64, 32);
check(cocoaGrew === true && B.cocoaAgeOf(R.getBlock(32, 64, 32)) === 1
  && B.cocoaFaceOf(R.getBlock(32, 64, 32)) === 0,
  '骨粉可可果 age 0→1（face 编码保持）');

R.resetCrops(); clearDrops();

console.log(JSON.stringify({ checks, status: 'PASS', recipes: RECIPES.length, blocks: 38, items: 15 }));