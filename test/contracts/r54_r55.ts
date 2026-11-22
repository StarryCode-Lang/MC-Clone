/* 契约测试：R54 农业自动化 II + R55 建筑装饰 II —— node 直跑：node test/contracts/r54_r55.ts
 *
 * 覆盖：
 *   1. ext 号段 850-857 无撞号：ITEMS 不占用；BLOCKS 段内恰好 8 条目（蜂巢 851 / 旗帜 852/856/857 /
 *      玻璃板 850/853/854/855）；名称与六面 tiles 已注册（缺条目会让合成界面/创造库崩页）。
 *   2. 图集守卫：tiles ≤ 351（8×44=352 槽已被 R52 用尽——全部新块走复用 tile 换装：
 *      蜂巢=木板 10 / 红旗=羊毛 42 / 蓝旗=43 / 白旗=41 / 玻璃板=染色玻璃 235/232/225/234）。
 *   3. 实心语义：EXT_SOLID 收录蜂巢；旗帜/玻璃板为薄片不碰撞（GLASS_PANE 607 同族边界）；
 *      isBeehive/isBanner/isStainedPane 判别。
 *   4. 授粉接口（crops.pollinateCropAt，R54 官方 Bee fertilizes plants 坐标化）：
 *      未成熟作物推进且仅推进 1 个生长阶段 → true；已成熟 / 非作物 → false。
 *   5. 茎果自动断蒂（R54 QoL）：成熟茎结瓜 → 待断蒂登记；forceFruitBreaks → 果实格清空 +
 *      掉果实本体（西瓜 MELON/南瓜 PUMPKIN）+ 茎保留；随后可再结（一茎一果循环）。
 *   6. 骨粉推进钳制不变（bonemealAdvance ∈ [stage+2, stage+5]，封顶 CROP_MAX_STAGE）；
 *      resetCrops 清空断蒂登记。
 *
 * 运行方式说明（同 crops2.ts 自打包模式）：src 的无扩展名导入与 config.ts 顶层 DOM 访问
 * 需要 rolldown 打包 + banner shim。crops.ts 的重依赖（world/fx/audio/lighting/weather）以
 * 桩模块替换（world = Map 体素存档 + setBlock → __cropsNotify 晚绑定）；blocks/blocktables/
 * crops/config 全走真实代码。交互/渲染层（interaction.ts/entities.ts/redstone_ext.ts）不在
 * 打包范围——其行为由浏览器 autotest 覆盖（禁 Math.random 之外蜜蜂 AI 侧 30% 判定在 entities）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'r54_r55_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import * as BT from '../../src/blocktables';
import { notifyCrops, forceCropGrowth, resetCrops, pollinateCropAt, pendingFruitBreaks, forceFruitBreaks, bonemealAdvance } from '../../src/crops';
import { ATLAS_COLS, ATLAS_ROWS } from '../../src/tileuv';
import { setBlock as stubSetBlock, getBlock as stubGetBlock } from './r54_stub_world';
export { B, BT, notifyCrops, forceCropGrowth, resetCrops, pollinateCropAt, pendingFruitBreaks, forceFruitBreaks, bonemealAdvance, ATLAS_COLS, ATLAS_ROWS, stubSetBlock, stubGetBlock };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/* —— 桩：crops.ts 的重依赖（world = Map 体素存档；fx = 掉落收集；lighting/audio/weather 置空）——
 *  world 桩复刻真实 world.setBlock 的两行语义（同 crops2.ts）：t===AIR 时上方植物依附递归 +
 *  末尾 __cropsNotify 晚绑定。 */
const STUB_SOURCE: Record<string, string> = {
  world: `
const store = new Map();
export const chunks = new Map();
export const ckey = (cx, cz) => cx + ',' + cz;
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
  lighting: 'export function getLightRaw() { return 0xf0; }', // 天空光 15：满足生长光照 ≥ 9
  audio: 'export function playNoise() {} export function sndClick() {}',
  weather: 'export const wCur = { rain: 0 };',
};
const stubPlugin = {
  name: 'r54-r55-contracts-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (source.endsWith('r54_stub_world')) return 'stub:world';
    if (!importer) return null;
    const norm = importer.replace(/\\/g, '/');
    const m = /^\.\/(world|fx|lighting|weather|audio)$/.exec(source);
    if (m && norm.includes('/src/crops')) return 'stub:' + m[1];
    return null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { r54_r55_contracts: entryPath },
  platform: 'node',
  plugins: [stubPlugin as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'r54_r55_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }

const {
  B, BT, notifyCrops, forceCropGrowth, resetCrops, pollinateCropAt, pendingFruitBreaks, forceFruitBreaks,
  bonemealAdvance, ATLAS_COLS, ATLAS_ROWS, stubSetBlock, stubGetBlock,
} = M;
(globalThis as Record<string, unknown>).__cropsNotify = notifyCrops;
(globalThis as Record<string, unknown>).__isPlant = B.isPlant;

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
function drops(): Array<{ x: number; y: number; z: number; type: number }> {
  return ((globalThis as Record<string, unknown>).__drops as Array<{ x: number; y: number; z: number; type: number }>) ?? [];
}
function clearDrops() { (globalThis as Record<string, unknown>).__drops = []; }

/* ===== 1. ext 号段 850-857 无撞号 + 注册 ===== */
check(BT.RED_STAINED_PANE === 850 && BT.BEEHIVE === 851 && BT.BANNER_RED === 852
  && BT.BLUE_STAINED_PANE === 853 && BT.YELLOW_STAINED_PANE === 854 && BT.GREEN_STAINED_PANE === 855
  && BT.BANNER_BLUE === 856 && BT.BANNER_WHITE === 857, 'ext 号段 850-857（玻璃板 4 主色 / 蜂巢 / 旗帜三色）');
const segIds = (reg: Record<string, unknown>): number[] =>
  Object.keys(reg).map(Number).filter(n => Number.isInteger(n) && n >= 850 && n <= 857).sort((a, b) => a - b);
check(JSON.stringify(segIds(B.ITEMS)) === JSON.stringify([]), 'ITEMS 在 850-857 无条目（无撞号，nameOf 优先取 ITEMS）');
check(JSON.stringify(segIds(B.BLOCKS)) === JSON.stringify([850, 851, 852, 853, 854, 855, 856, 857]),
  `BLOCKS 在 850-857 恰好 8 条目（got ${JSON.stringify(segIds(B.BLOCKS))}）`);
check(B.BLOCKS[BT.BEEHIVE]?.name === '蜂巢' && B.BLOCKS[BT.BEEHIVE]?.en === 'Beehive', '蜂巢注册');
check(B.BLOCKS[BT.BANNER_RED]?.name === '红旗' && B.BLOCKS[BT.BANNER_BLUE]?.name === '蓝旗' && B.BLOCKS[BT.BANNER_WHITE]?.name === '白旗', '旗帜三色注册');
check(B.BLOCKS[BT.RED_STAINED_PANE]?.en === 'Red Stained Glass Pane'
  && B.BLOCKS[BT.BLUE_STAINED_PANE]?.en === 'Blue Stained Glass Pane'
  && B.BLOCKS[BT.YELLOW_STAINED_PANE]?.en === 'Yellow Stained Glass Pane'
  && B.BLOCKS[BT.GREEN_STAINED_PANE]?.en === 'Green Stained Glass Pane', '染色玻璃板 4 主色注册');
for (const id of [850, 851, 852, 853, 854, 855, 856, 857]) {
  check(B.BLOCKS[id].tiles.length === 6, `ext ${id} 六面 tiles`);
}

/* ===== 2. 图集守卫：tiles ≤ 351（复用 tile 换装，不扩图集） ===== */
check(ATLAS_COLS * ATLAS_ROWS === 720 && ATLAS_ROWS === 45, '图集 16×45=720 槽（第0波扩容 44→88；R54/R55 波次 tile 仍复用 ≤351）');
const NEW_IDS = [BT.RED_STAINED_PANE, BT.BEEHIVE, BT.BANNER_RED, BT.BLUE_STAINED_PANE, BT.YELLOW_STAINED_PANE, BT.GREEN_STAINED_PANE, BT.BANNER_BLUE, BT.BANNER_WHITE];
{
  const tileMax = Math.max(...NEW_IDS.flatMap(id => B.BLOCKS[id].tiles));
  check(tileMax <= 351, `tiles ≤ 351（tileMax=${tileMax}）`);
}
check(JSON.stringify(B.BLOCKS[BT.BEEHIVE].tiles) === JSON.stringify([10, 10, 10, 10, 10, 10]), '蜂巢复用木板 tile 10（换装模式）');
check(B.BLOCKS[BT.BANNER_RED].tiles[0] === 42 && B.BLOCKS[BT.BANNER_BLUE].tiles[0] === 43 && B.BLOCKS[BT.BANNER_WHITE].tiles[0] === 41,
  '旗帜复用羊毛 tile 42/43/41（换装模式）');
check(B.BLOCKS[BT.RED_STAINED_PANE].tiles[0] === 235 && B.BLOCKS[BT.BLUE_STAINED_PANE].tiles[0] === 232
  && B.BLOCKS[BT.YELLOW_STAINED_PANE].tiles[0] === 225 && B.BLOCKS[BT.GREEN_STAINED_PANE].tiles[0] === 234,
  '玻璃板复用 R39b 染色玻璃 tile 235/232/225/234（换装模式）');

/* ===== 3. 实心语义 ===== */
check(B.EXT_SOLID.has(BT.BEEHIVE), 'EXT_SOLID 收录蜂巢（实心整格）');
for (const id of [BT.BANNER_RED, BT.BANNER_BLUE, BT.BANNER_WHITE, BT.RED_STAINED_PANE, BT.BLUE_STAINED_PANE, BT.YELLOW_STAINED_PANE, BT.GREEN_STAINED_PANE]) {
  check(!B.EXT_SOLID.has(id), `ext ${id} 非实心（旗帜/玻璃板薄片不碰撞——GLASS_PANE 607 同族边界）`);
}
check(BT.isBeehive(BT.BEEHIVE) && !BT.isBeehive(BT.BANNER_RED), 'isBeehive');
check(BT.isBanner(BT.BANNER_RED) && BT.isBanner(BT.BANNER_BLUE) && BT.isBanner(BT.BANNER_WHITE) && !BT.isBanner(BT.BEEHIVE), 'isBanner');
check(BT.isStainedPane(BT.RED_STAINED_PANE) && BT.isStainedPane(BT.GREEN_STAINED_PANE) && !BT.isStainedPane(BT.GLASS_PANE), 'isStainedPane');

/* ===== 4. 授粉接口（官方 Bee fertilizes plants 坐标化：一次 +1 阶段） ===== */
{
  resetCrops();
  stubSetBlock(10, 10, 10, BT.FARMLAND_M7);
  stubSetBlock(10, 11, 10, BT.wheatOfStage(2));
  check(pollinateCropAt(10, 11, 10) === true, '未成熟作物授粉 → true');
  check(stubGetBlock(10, 11, 10) === BT.wheatOfStage(3), '授粉推进且仅推进 1 个生长阶段（官方 age +1）');
  check(pollinateCropAt(10, 11, 10) === true && stubGetBlock(10, 11, 10) === BT.wheatOfStage(4), '再次授粉继续 +1');
  stubSetBlock(20, 10, 20, BT.FARMLAND_M7);
  stubSetBlock(20, 11, 20, BT.WHEAT); // 成熟（阶段 7）
  check(pollinateCropAt(20, 11, 20) === false, '成熟作物授粉 → false');
  check(stubGetBlock(20, 11, 20) === BT.WHEAT, '成熟作物不被授粉改动');
  check(pollinateCropAt(30, 11, 30) === false, '非作物格授粉 → false');
  stubSetBlock(40, 10, 40, BT.FARMLAND_M7);
  stubSetBlock(40, 11, 40, BT.BEETROOT_S3); // 甜菜根成熟于 3（官方 4 age）
  check(pollinateCropAt(40, 11, 40) === false, '甜菜根成熟（阶段 3 封顶）授粉 → false');
}

/* ===== 5. 茎果自动断蒂（西瓜 / 南瓜） ===== */
{
  resetCrops(); clearDrops();
  stubSetBlock(60, 10, 60, BT.FARMLAND_M7);
  stubSetBlock(60, 11, 60, BT.MELON_STEM0);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) stubSetBlock(60 + dx, 10, 60 + dz, BT.GRASS);
  for (let i = 0; i < 7; i++) forceCropGrowth();
  check(stubGetBlock(60, 11, 60) === BT.MELON_STEM7, '西瓜茎 0 → 7（7 次 force）');
  let grew = false, fx = 0, fy = 0, fz = 0;
  for (let i = 0; i < 8 && !grew; i++) {
    forceCropGrowth();
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (stubGetBlock(60 + dx, 11, 60 + dz) === BT.MELON) { grew = true; fx = 60 + dx; fy = 11; fz = 60 + dz; }
    }
  }
  check(grew, '成熟茎在草支撑邻格结瓜（R53 级随机方向，确定性重试）');
  check(pendingFruitBreaks() === 1, `结果即登记自动断蒂（pending=${pendingFruitBreaks()}）`);
  const nDrops = drops().length;
  check(forceFruitBreaks() === 1, 'forceFruitBreaks 结算 1 格');
  check(stubGetBlock(fx, fy, fz) === 0, '果实格断蒂后为空气');
  check(drops().length === nDrops + 1 && drops().at(-1)?.type === BT.MELON, '断蒂掉果实本体（西瓜掉 MELON 方块）');
  check(stubGetBlock(60, 11, 60) === BT.MELON_STEM7, '茎保留（官方一茎一果，收获后可再结）');
  let regrew = false;
  for (let i = 0; i < 12 && !regrew; i++) {
    forceCropGrowth();
    regrew = pendingFruitBreaks() === 1;
  }
  check(regrew, '断蒂后茎可再结（AFK 农场闭环）');
  // 南瓜同构
  resetCrops(); clearDrops();
  stubSetBlock(70, 10, 70, BT.FARMLAND_M7);
  stubSetBlock(70, 11, 70, BT.PUMPKIN_STEM0);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) stubSetBlock(70 + dx, 10, 70 + dz, BT.DIRT);
  for (let i = 0; i < 7; i++) forceCropGrowth();
  let pgrew = false;
  for (let i = 0; i < 8 && !pgrew; i++) {
    forceCropGrowth();
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (stubGetBlock(70 + dx, 11, 70 + dz) === BT.PUMPKIN) pgrew = true;
    }
  }
  check(pgrew && pendingFruitBreaks() === 1, '南瓜茎同构结瓜 + 登记断蒂');
  check(forceFruitBreaks() === 1 && drops().at(-1)?.type === BT.PUMPKIN, '南瓜断蒂掉 PUMPKIN 本体');
  check(pendingFruitBreaks() === 0 && forceFruitBreaks() === 0, '结算后登记清空');
}

/* ===== 6. 骨粉推进钳制 + resetCrops 隔离 ===== */
{
  for (const stage of [0, 2, 5]) {
    const adv = bonemealAdvance(stage);
    check(adv >= stage + 2 && adv <= stage + 5, `bonemealAdvance(${stage}) ∈ [${stage + 2}, ${stage + 5}]`);
  }
  check(bonemealAdvance(6) <= BT.CROP_MAX_STAGE, 'bonemealAdvance 封顶 CROP_MAX_STAGE=7');
  stubSetBlock(80, 10, 80, BT.FARMLAND_M7);
  stubSetBlock(80, 11, 80, BT.MELON_STEM0);
  for (let i = 0; i < 20; i++) forceCropGrowth(); // 强行催到结果（可能已登记断蒂）
  resetCrops();
  check(pendingFruitBreaks() === 0, 'resetCrops 清空断蒂登记（autotest 隔离）');
}

console.log(JSON.stringify({ checks, status: 'PASS' }));
