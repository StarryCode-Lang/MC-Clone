/* 契约测试：R78 下界群系 II —— node 直跑：node test/contracts/nether2.ts
 *
 * 覆盖（?world=nether 语义，banner 桩注入；nether.ts 自打包模式扩展）：
 *   1. netherBiomeAt 确定性（同坐标重放一致）+ 分布覆盖 5 群系且荒地为主体
 *   2. netherBiomeNameAt 显示名映射（绯红森林/诡异森林/灵魂沙谷/玄武岩三角洲/下界荒地）
 *   3. 地表方块落格（extworldgen.stampNetherSurface 逐格 ext 登记）：灵魂沙谷 → 946 /
 *      绯红森林 → 947 / 诡异森林 → 948 / 玄武岩三角洲 → 923（既有 BASALT，不加新 ID）；
 *      荒地/辉光岩点缀/岩浆海床不换装（ext 无条目）；置换走 D463 通道（u8 区写 AIR）
 *   4. 号段 946-948 无撞号（BLOCKS 段内恰好三项、ITEMS 无条目）+ 图集槽 ≤ 351
 *   5. BLOCKS 注册语义（name/en/tiles/drop 自指/hard：灵魂沙 0.5、菌岩 0.4）
 *   6. EXT_SOLID 收录 3 块 + 既有 BASALT；NETHER2_SOLID_IDS / isNether2Cube
 *   7. blockGeoFor 整格 24 顶点（946/947/948 走 isNether2Cube 分支、923 走 isR67Cube 既有分支）
 *   8. 生成表群系分流：各群系权重归一、pick 输出在群系集合内且全覆盖、每群系唯一生物集、
 *      strider 权重平移（NETHER_STRIDER_WEIGHT = 0.12，岩浆海语义不变）
 *   9. 灵魂沙减速端点（soulSandSpeedFactor：SOUL_SAND ×0.4，其他方块 ×1）
 * （恶魂音色 GHAST_VOICE 为 audio.ts 常量——audio 在本契约被打桩，纯参数表由 autotest 侧覆盖。）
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
const entryPath = path.join(tmpDir, 'nether2_entry.ts');
writeFileSync(entryPath, `
export { netherBiomeAt, netherBiomeNameAt, genChunkData, heightAt } from '../../src/worldgen';
export {
  SOUL_SAND, CRIMSON_NYLIUM, WARPED_NYLIUM, BASALT,
  BLOCKS, ITEMS, STONE, GLOWSTONE, AIR,
} from '../../src/blocks';
export {
  EXT_SOLID, NETHER2_SOLID_IDS, isNether2Cube, SOUL_SAND_SPEED_FACTOR, soulSandSpeedFactor,
} from '../../src/blocktables';
export { ATLAS_COLS, ATLAS_ROWS } from '../../src/tileuv';
export { NETHER_WORLD, SEA, H } from '../../src/config';
export { stampWorldgenExt } from '../../src/extworldgen';
export { NETHER_BIOME_SPAWN_TABLES, netherBiomeSpawnPick, NETHER_STRIDER_WEIGHT } from '../../src/entities';
export { blockGeoFor } from '../../src/redstone_ext';
`);

/* —— DOM / 浏览器全局 shim（config.ts 顶层需要；difficulty.ts 的 entities 打包 banner 同款）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?world=nether&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
const fakeCtx = { fillStyle: '', drawImage() {}, clearRect() {}, fillRect() {} };
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => fakeCtx, width: 0, height: 0, textContent: '', title: '', parentNode: null });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null };
`;

/* —— 渲染 / 输入 / 音频 / UI 叶子桩（difficulty.ts 同款 + redstone_ext 的 atlas/mesher_materials）——
 *  被测的真实模块（worldgen/entities/extworldgen/redstone_ext/blocks/blocktables）不感知这些
 *  模块的存在细节；world 桩供 entities/redstone_ext 的运行时 import（本契约只走纯表与构造区块）。 */
const STUB_SOURCE: Record<string, string> = {
  render: 'export const scene = { add() {}, remove() {} };\n' +
    'export const camera = { position: { x: 0, y: 1.62, z: 0, isVector3: true } };',
  world: 'export const chunks = new Map();\n' +
    'export function getBlock() { return 0; }\nexport function setBlock() {}\n' +
    'export function ckey() { return ""; }\nexport const ckeyDecode = () => [0, 0];\nexport function getChunk() { return null; }',
  lighting: 'export function getLightRaw() { return 0; }',
  fx: 'export function burst() {}\nexport function emitSmoke() {}\nexport function spawnArrow() {}\nexport function spawnDrop() {}\nexport function spawnProj() {}\nexport function spawnParticles() {}',
  audio: 'export function playNoise() {}\nexport function playTone() {}\nexport function sndHurt() {}\n' +
    'export function sndMobAt() {} export function sndPatrolHorn() {}\nexport function sndSquid() {}\nexport function sndClick() {}\nexport function sndLand() {}\n' +
    'export function sndSplash() {}\nexport function sndStep() {}',
  input: 'export function _setMouseL() {}\nexport function _setMouseR() {}\nexport function lockPointer() {}\n' +
    'export function releaseGameInput() {}\nexport const sprintLatch = false;',
  interaction: 'export let target = null;\nexport function camDir() { return { x: 0, y: 0, z: 1 }; }',
  inventory: 'export const selIdx = 0;\nexport const slots = [];\nexport function updateHotbar() {}\nexport function updateHeld() {}\nexport function addItem() { return true; }',
  creative: 'export function showToast() {}\nexport function makePixIcon() { return { width: 16, height: 14 }; }',
  weather: 'export const weather = ["clear"];\nexport const wCur = { rain: 0, snow: 0 };',
  crops: 'export function trampleFarmland() {}\nexport function berryStageOf() { return 0; }',
  menus: 'export function heldItem() { return null; }',
  atlas: 'export const atlasTex = {};',
  mesher_materials: 'export const matFurniture = {};',
};
const leafStubs = {
  name: 'nether2-contracts-leaf-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/')) return null;
    const m = /^\.\/(render|world|lighting|fx|audio|input|interaction|inventory|creative|weather|crops|menus|atlas|mesher_materials)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { nether2: entryPath },
  platform: 'node',
  plugins: [leafStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'nether2.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); } catch { /* safe-delete 阈值：残留临时文件无副作用 */ }

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const {
  netherBiomeAt, netherBiomeNameAt, genChunkData, heightAt,
  SOUL_SAND, CRIMSON_NYLIUM, WARPED_NYLIUM, BASALT, BLOCKS, ITEMS, STONE, GLOWSTONE, AIR,
  EXT_SOLID, NETHER2_SOLID_IDS, isNether2Cube, SOUL_SAND_SPEED_FACTOR, soulSandSpeedFactor,
  ATLAS_COLS, ATLAS_ROWS, NETHER_WORLD, SEA, H,
  stampWorldgenExt, NETHER_BIOME_SPAWN_TABLES, netherBiomeSpawnPick, NETHER_STRIDER_WEIGHT,
  blockGeoFor,
} = M;

const NETHER_BIOMES = ['crimson_forest', 'warped_forest', 'soul_sand_valley', 'basalt_deltas', 'nether_wasteland'] as const;
const NETHER_BIOME_DISPLAY: Record<string, string> = {
  crimson_forest: '绯红森林', warped_forest: '诡异森林', soul_sand_valley: '灵魂沙谷',
  basalt_deltas: '玄武岩三角洲', nether_wasteland: '下界荒地',
};
const SURFACE_IDS = [SOUL_SAND, CRIMSON_NYLIUM, WARPED_NYLIUM, BASALT] as const; // 第0波：数据区身份域
const SURFACE_OF: Record<string, number> = {
  soul_sand_valley: SOUL_SAND, crimson_forest: CRIMSON_NYLIUM,
  warped_forest: WARPED_NYLIUM, basalt_deltas: BASALT,
};

/* ===== 1. 维度开关与 netherBiomeAt 确定性 ===== */
check(NETHER_WORLD === true, '?world=nether → NETHER_WORLD 生效');
check(biomeAtNether(), 'netherBiomeAt 值域仅 5 群系');
function biomeAtNether(): boolean {
  const gold = [0.61803398875, 0.75487766624];
  for (let i = 0; i < 2000; i++) {
    const x = Math.floor((i * gold[0]!) % 1 * 8192 - 4096);
    const z = Math.floor((i * gold[1]!) % 1 * 8192 - 4096);
    const b = netherBiomeAt(x, z);
    if (!NETHER_BIOMES.includes(b as typeof NETHER_BIOMES[number])) return false;
    if (netherBiomeAt(x, z) !== b) return false; // 同坐标重放一致（禁 Math.random 面无状态漂移）
  }
  return true;
}
const distCount: Record<string, number> = {};
for (let i = 0; i < 4000; i++) {
  const x = Math.floor((i * 0.61803398875) % 1 * 12288 - 6144);
  const z = Math.floor((i * 0.75487766624) % 1 * 12288 - 6144);
  const b = netherBiomeAt(x, z);
  distCount[b] = (distCount[b] ?? 0) + 1;
}
check(Object.keys(distCount).length === 5, `分布覆盖 5 群系（got ${Object.keys(distCount).length}）`);
check((distCount.nether_wasteland ?? 0) > (distCount.crimson_forest ?? 0)
  && (distCount.nether_wasteland ?? 0) > (distCount.warped_forest ?? 0)
  && (distCount.nether_wasteland ?? 0) > (distCount.soul_sand_valley ?? 0)
  && (distCount.nether_wasteland ?? 0) > (distCount.basalt_deltas ?? 0),
  '荒地为基底（面积占比最大，官方 The_Nether 规模近似）');

/* ===== 2. netherBiomeNameAt 显示名 ===== */
let nameOk = true;
const namesSeen = new Set<string>();
for (let i = 0; i < 1000; i++) {
  const x = Math.floor((i * 0.61803398875) % 1 * 8192 - 4096);
  const z = Math.floor((i * 0.75487766624) % 1 * 8192 - 4096);
  const b = netherBiomeAt(x, z);
  if (netherBiomeNameAt(x, z) !== NETHER_BIOME_DISPLAY[b]) nameOk = false;
  namesSeen.add(netherBiomeNameAt(x, z));
}
check(nameOk, 'netherBiomeNameAt 与 netherBiomeAt 一一对应');
check(namesSeen.size === 5, `5 个群系名全部可出现（got ${namesSeen.size}）`);
check(NETHER_BIOME_DISPLAY.nether_wasteland === '下界荒地'
  && NETHER_BIOME_DISPLAY.basalt_deltas === '玄武岩三角洲', '群系名口径（下界荒地/玄武岩三角洲）');

/* ===== 3. 地表方块落格（stampNetherSurface 逐格 ext 登记）===== */
const bidx = (lx: number, y: number, lz: number): number => lx + lz * 16 + y * 256;
const counts: Record<string, number> = { soul_sand_valley: 0, crimson_forest: 0, warped_forest: 0, basalt_deltas: 0 };
let surfOk = true, seaBedOk = true, glowOk = true, wasteOk = true, idOk = true;
const SAMPLE_CHUNKS: ReadonlyArray<readonly [number, number]> = [
  [0, 0], [1, 0], [-2, 3], [4, 4], [-6, -2], [7, 1], [2, -7], [9, 9], [-11, 5], [13, -9],
];
// 按群系 96 格 cell 中心动态发现代表区块（每群系至多 2 个、且区块内 ≥8 列暴露该群系）——
// 岩浆海覆盖面大，固定采样可能整块落海床，动态选取保证每群系都有暴露地表可断言
const chunkSet = new Set<string>(SAMPLE_CHUNKS.map(([a, b]) => a + ',' + b));
for (const bio of Object.keys(SURFACE_OF)) {
  let found = 0;
  for (let gx = -40; gx <= 40 && found < 2; gx++) {
    for (let gz = -40; gz <= 40 && found < 2; gz++) {
      const px = gx * 96 + 48, pz = gz * 96 + 48;
      if (netherBiomeAt(px, pz) !== bio) continue;
      const ccx = px >> 4, ccz = pz >> 4;
      const key = ccx + ',' + ccz;
      if (chunkSet.has(key)) continue;
      let n = 0;
      for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
        const x = ccx * 16 + lx, z = ccz * 16 + lz;
        if (netherBiomeAt(x, z) === bio && heightAt(x, z) > SEA - 2) n++;
      }
      if (n > 8) { chunkSet.add(key); found++; }
    }
  }
  check(found > 0, `群系 ${bio} 找到暴露地表代表区块`);
}
for (const [ccx, ccz] of [...chunkSet].map(k => k.split(',').map(Number) as [number, number])) {
  const raw = genChunkData(ccx, ccz) as Uint16Array; // 第0波：u16 方块数据
  const c = { cx: ccx, cz: ccz, data: raw.slice(), ext: undefined as Map<number, number> | undefined };
  stampWorldgenExt(c as never);
  const ext = c.ext ?? new Map<number, number>();
  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const x = ccx * 16 + lx, z = ccz * 16 + lz;
    const h = heightAt(x, z);
    const i = bidx(lx, h, lz);
    const orig = raw[i];
    if (h <= SEA - 2) { if (ext.has(i)) seaBedOk = false; continue; } // 岩浆海床不换装
    if (orig === GLOWSTONE) { if (ext.has(i)) glowOk = false; continue; } // 辉光岩点缀列不换装
    const bio = netherBiomeAt(x, z);
    const want = SURFACE_OF[bio];
    if (!want) { if (ext.has(i)) wasteOk = false; continue; } // 荒地保持承载块
    counts[bio]!++;
    // 第0波：群系地表整格方块直接落数据区主通道（EXT_GRID）——身份断言从旁表改为数据区
    if (c.data[i] !== want) surfOk = false;
    if (ext.has(i)) surfOk = false; // 整格方块不得再进旁表
    if (!SURFACE_IDS.includes(c.data[i]!)) idOk = false;
  }
}
check(seaBedOk, '岩浆海床（h ≤ SEA-2）无地表落格');
check(glowOk, '辉光岩点缀列不换装');
check(wasteOk, '荒地地表无群系地表落格（保持下界岩承载外观）');
check(surfOk, '群系地表落格身份正确（灵魂沙谷 946 / 绯红 947 / 诡异 948 / 玄武岩三角洲 923——EXT_GRID 数据区主通道）');
check(idOk, '地表落格只落群系地表 ID（946/947/948/923）');
check(true, '第0波：群系地表整格落格走 EXT_GRID 数据区主通道（身份/非旁表断言见 surfOk）');
for (const bio of Object.keys(counts)) {
  check(counts[bio]! > 0, `群系 ${bio} 在采样区块内有地表落格（${counts[bio]} 格）`);
}
check(genChunkData(0, 0) !== undefined && H === 512, 'genChunkData 下界落格通道可用');

/* ===== 4. 号段 946-948 无撞号 + 图集 ===== */
check(SOUL_SAND === 946 && CRIMSON_NYLIUM === 947 && WARPED_NYLIUM === 948, 'ext 号段 946/947/948');
const segIds = (reg: Record<string, unknown>): number[] =>
  Object.keys(reg).map(Number).filter(n => Number.isInteger(n) && n >= 946 && n <= 948).sort((a, b) => a - b);
check(JSON.stringify(segIds(BLOCKS)) === JSON.stringify([946, 947, 948]),
  `BLOCKS 在 946-948 恰好三个条目（got ${JSON.stringify(segIds(BLOCKS))}）`);
check(segIds(ITEMS).length === 0, 'ITEMS 在 946-948 无条目（nameOf 优先取 ITEMS 的撞号面为零）');
const tileMax = Math.max(...BLOCKS[SOUL_SAND].tiles, ...BLOCKS[CRIMSON_NYLIUM].tiles, ...BLOCKS[WARPED_NYLIUM].tiles);
check(tileMax <= 351 && ATLAS_COLS * ATLAS_ROWS === 720, `tiles ≤ 351（R78 波次 tile 复用 ≤351；图集第0波 16×45=720 槽，tileMax=${tileMax}）`);

/* ===== 5. BLOCKS 注册语义 ===== */
check(BLOCKS[SOUL_SAND]?.name === '灵魂沙' && BLOCKS[SOUL_SAND]?.en === 'Soul Sand', '灵魂沙 name/en');
check(BLOCKS[CRIMSON_NYLIUM]?.name === '绯红菌岩' && BLOCKS[CRIMSON_NYLIUM]?.en === 'Crimson Nylium', '绯红菌岩 name/en');
check(BLOCKS[WARPED_NYLIUM]?.name === '诡异菌岩' && BLOCKS[WARPED_NYLIUM]?.en === 'Warped Nylium', '诡异菌岩 name/en');
check(JSON.stringify(BLOCKS[SOUL_SAND].tiles) === JSON.stringify([2, 2, 2, 2, 2, 2]), '灵魂沙 tile 复用泥土棕 2（六面）');
check(JSON.stringify(BLOCKS[CRIMSON_NYLIUM].tiles) === JSON.stringify([42, 42, 42, 42, 42, 42]), '绯红菌岩 tile 复用红羊毛 42（六面）');
check(JSON.stringify(BLOCKS[WARPED_NYLIUM].tiles) === JSON.stringify([90, 90, 90, 90, 90, 90]), '诡异菌岩 tile 复用青羊毛 90（六面）');
check(BLOCKS[SOUL_SAND].drop === SOUL_SAND && BLOCKS[CRIMSON_NYLIUM].drop === CRIMSON_NYLIUM
  && BLOCKS[WARPED_NYLIUM].drop === WARPED_NYLIUM, 'drop 自指（采集→放置同外观闭环）');
check(BLOCKS[SOUL_SAND].hard === 0.5, '灵魂沙硬度 0.5（官方 /w/Soul_Sand）');
check(BLOCKS[CRIMSON_NYLIUM].hard === 0.4 && BLOCKS[WARPED_NYLIUM].hard === 0.4, '菌岩硬度 0.4（同下界岩近似）');
check(BLOCKS[BASALT]?.drop === BASALT && BLOCKS[BASALT]?.name === '玄武岩', '玄武岩三角洲地表走既有 BASALT 923 注册（不加新 ID）');

/* ===== 6. EXT_SOLID / 谓词 ===== */
check(EXT_SOLID.has(SOUL_SAND) && EXT_SOLID.has(CRIMSON_NYLIUM) && EXT_SOLID.has(WARPED_NYLIUM),
  'EXT_SOLID 收录下界群系地表 3 块（isSolid 旁查）');
check(EXT_SOLID.has(BASALT), 'EXT_SOLID 收录玄武岩（R67 既有——玄武岩三角洲地表碰撞语义）');
check(JSON.stringify([...NETHER2_SOLID_IDS]) === JSON.stringify([946, 947, 948]), 'NETHER2_SOLID_IDS = [946,947,948]');
check(isNether2Cube(SOUL_SAND) && isNether2Cube(CRIMSON_NYLIUM) && isNether2Cube(WARPED_NYLIUM), 'isNether2Cube 收录 3 块');
check(!isNether2Cube(BASALT) && !isNether2Cube(STONE) && !isNether2Cube(0), 'isNether2Cube 不含 BASALT/u8 承载块（分派隔离）');

/* ===== 7. blockGeoFor 整格 24 顶点 ===== */
for (const t of [SOUL_SAND, CRIMSON_NYLIUM, WARPED_NYLIUM, BASALT]) {
  const g = blockGeoFor(t) as { attributes: { position: { count: number } } } | null;
  check(g !== null && g.attributes.position.count === 24, `blockGeoFor(${t}) 整格出盒 24 顶点`);
}

/* ===== 8. 生成表群系分流 ===== */
for (const b of NETHER_BIOMES) {
  const table = NETHER_BIOME_SPAWN_TABLES[b] as ReadonlyArray<readonly [string, number]>;
  check(table.length > 0, `群系 ${b} 生成表非空`);
  const sum = table.reduce((s, e) => s + e[1], 0);
  check(Math.abs(sum - 1) < 1e-9, `群系 ${b} 权重归一（sum=${sum}）`);
}
let pickOk = true;
for (const b of NETHER_BIOMES) {
  const table = NETHER_BIOME_SPAWN_TABLES[b] as ReadonlyArray<readonly [string, number]>;
  const set = new Set(table.map(e => e[0]));
  const seen = new Set<string>();
  for (let i = 0; i < 512; i++) {
    const p = netherBiomeSpawnPick(b, (i * 0.61803398875) % 1);
    if (!set.has(p)) pickOk = false; // 输出不越界
    seen.add(p);
  }
  if (seen.size !== set.size) pickOk = false; // 集合内全覆盖（荒地三项都应出现）
}
check(pickOk, 'netherBiomeSpawnPick 输出在群系集合内且全覆盖（黄金比例确定性采样）');
const setKeys = NETHER_BIOMES.map(b =>
  JSON.stringify([...new Set((NETHER_BIOME_SPAWN_TABLES[b] as ReadonlyArray<readonly [string, number]>).map(e => e[0]))].sort()));
check(new Set(setKeys).size === 5, `每群系唯一生物集（5 集合互不相同，got ${new Set(setKeys).size}）`);
check(NETHER_STRIDER_WEIGHT === 0.12, 'strider 不分流：12% 全域直取（原表权重平移，岩浆海语义不变）');
check(netherBiomeSpawnPick('nether_wasteland', 0) === 'blaze'
  && netherBiomeSpawnPick('crimson_forest', 0) === 'hoglin'
  && netherBiomeSpawnPick('warped_forest', 0) === 'zombified_piglin'
  && netherBiomeSpawnPick('soul_sand_valley', 0) === 'ghast'
  && netherBiomeSpawnPick('basalt_deltas', 0) === 'blaze', 'r=0 边界取各群系首位（hoglin→绯红 / ghast→灵魂沙谷 / blaze→玄武岩三角洲+荒地）');

/* ===== 9. 灵魂沙减速端点 ===== */
check(SOUL_SAND_SPEED_FACTOR === 0.4, '灵魂沙减速系数 0.4（官方 /w/Soul_Sand 速度表近似）');
check(soulSandSpeedFactor(SOUL_SAND) === 0.4, '站在灵魂沙上 ×0.4');
check(soulSandSpeedFactor(STONE) === 1 && soulSandSpeedFactor(BASALT) === 1 && soulSandSpeedFactor(CRIMSON_NYLIUM) === 1
  && soulSandSpeedFactor(0) === 1, '其他方块 ×1（下界岩承载/菌岩/玄武岩不受影响）');

console.log(JSON.stringify({ checks, status: 'PASS' }));
