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
 * mesher_materials/lighting/weather/savedata/player/worldgen）以桩模块替换；blocks/
 * blocktables/config/redstone_ext_rules/sticky_rules/piston_anim/tileuv/three 全走真实代码。
 */

import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', '.tmp');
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
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/* —— 桩：redstone_ext.ts 的渲染/世界重依赖（契约只走 blockGeoFor 纯几何路径，不触模拟/渲染）—— */
const STUB_SOURCE: Record<string, string> = {
  world: `
const store = new Map();
export const chunks = new Map();
export const ckey = (cx, cz) => cx + ',' + cz;
export function getBlock(x, y, z) {
  if (y < 0 || y >= 512) return 0;
  return store.get(x + ',' + y + ',' + z) ?? 0;
}
export function setBlock(x, y, z, t) { store.set(x + ',' + y + ',' + z, t); }
`,
  render: 'export const scene = { add() {}, remove() {} };',
  atlas: 'export const atlasTex = {};',
  mesher_materials: 'export const matFurniture = {};',
  lighting: 'export function getLightRaw() { return 0xf0; }',
  weather: 'export let weather = \'clear\';',
  savedata: 'export function markSaveDirty() {}',
  player: 'export const player = { pos: { x: 0.5, y: 64, z: 0.5 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 };',
  worldgen: 'export function heightAt() { return 64; }',
};
const stubPlugin = {
  name: 'r59-deco-contracts-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    const norm = importer.replace(/\\/g, '/');
    const m = /^\.\/(world|render|atlas|mesher_materials|lighting|weather|savedata|player|worldgen)$/.exec(source);
    if (m && norm.includes('/src/redstone_ext')) return 'stub:' + m[1];
    return null;
  },
  load(id: string) {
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
const bundlePath = path.join(tmpDir, 'r59_deco.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }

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
