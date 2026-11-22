/* 契约测试：第19波 旁表（ext）光源真实光照 + 霜冰 —— node 直跑：node test/contracts/wave19_light.ts
 *
 * 覆盖（1 个自打包 bundle：lighting/frosted_ice/wave19_light/blocks 真实 + world 世界桩）：
 *   1. ext 光源补种（seedExtLights 经 relightRegion 全量路径）：灵魂火把（10）落格、
 *      6 邻 -1、距离 10 归 0；灵魂灯笼（10）同口径
 *   2. 紫水晶芽簇按阶段亮度（stage3 = 5）：落格 5、邻格 4、距离 5 归 0
 *   3. 零回归：ext 缺失 / ext 只有非发光件时，rblk 与不调用 seedExtLights 逐字节一致
 *   4. 冰霜行者落点纯函数 frostWalkerTargets：半径 = 2+等级、水+上方空气、等级 0 空集
 *   5. 霜冰：WATER → FROSTED_ICE、重复 freeze 不重置计时、5s 后融回 WATER、
 *      区块卸载注销、非水格拒绝
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* 通用 banner（r65/r71 同款）：config.ts 读 location，blocks.ts 读 lang */
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
`;

async function bundle(name: string, entrySource: string, stubs: Record<string, string>, stubMatch: RegExp) {
  const entryPath = path.join(tmpDir, name + '_entry.ts');
  writeFileSync(entryPath, entrySource);
  const leafStubs = {
    name: name + '-leaf-stubs',
    resolveId(source: string, importer: string | undefined) {
      if (!importer) return null;
      const imp = importer.replace(/\\/g, '/');
      if (!imp.includes('/src/') && !imp.includes(name + '_entry')) return null;
      const m = stubMatch.exec(source.replace(/^\.\//, ''));
      return m ? 'stub:' + m[2] : null;
    },
    load(id: string) {
      return id.startsWith('stub:') ? stubs[id.slice(5)] : null;
    },
  };
  const { rolldown } = await import('rolldown');
  const built = await rolldown({
    input: { [name]: entryPath },
    platform: 'node',
    plugins: [leafStubs as never],
    transform: { typescript: { onlyRemoveTypeImports: true } },
  });
  const gen = await built.generate({ format: 'esm', banner: BANNER });
  await built.close();
  const bundlePath = path.join(tmpDir, name + '.mjs');
  writeFileSync(bundlePath, gen.output[0].code);
  const M = await import(pathToFileURL(bundlePath).href) as Record<string, unknown>;
  try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }
  return M;
}

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

/* —— world 世界桩：真 Map 区块 + u16 data（getChunk 按需建块，maxY=40 让 Hmax=42）—— */
const WORLD_STUB = `
export const chunks = new Map();
export const ckey = (cx, cz) => ((cx & 0xffff) << 16) | (cz & 0xffff);
export function getChunk(cx, cz) {
  const k = ckey(cx, cz);
  let c = chunks.get(k);
  if (!c) {
    c = { cx, cz, data: new Uint16Array(256 * 512), ext: null, light: null, mesh: null, wmesh: null,
      maxY: 40, tops: null, topType: null, bots: null, botType: null, lodFar: false, dataFreed: false, _lit: false };
    chunks.set(k, c);
  }
  return c;
}
export function getBlock(x, y, z) {
  if (y < 0 || y >= 512) return 0;
  const c = chunks.get(ckey(x >> 4, z >> 4));
  if (!c || !c.data) return 0;
  const i = (x & 15) + (z & 15) * 16 + y * 256;
  const e = c.ext ? c.ext.get(i) : undefined;
  return e !== undefined ? e : c.data[i];
}
export function setBlock(x, y, z, t) {
  if (y < 1 || y >= 512) return;
  const c = getChunk(x >> 4, z >> 4);
  c.data[(x & 15) + (z & 15) * 16 + y * 256] = t;
}
`;

const M = await bundle('wave19_light', `
import { relightRegion } from '../../src/lighting';
import { seedExtLights, extLightStats, clearExtLightCache, frostWalkerTargets } from '../../src/wave19_light';
import { freezeWaterAt, updateFrostedIce, frostedIceCells } from '../../src/frosted_ice';
import { SOUL_TORCH, SOUL_LANTERN, amethystBudId, FROSTED_ICE, WATER, AIR, STONE } from '../../src/blocks';
import { chunks, ckey, getChunk, getBlock, setBlock } from './world';
export const api = { relightRegion, seedExtLights, extLightStats, clearExtLightCache, frostWalkerTargets,
  freezeWaterAt, updateFrostedIce, frostedIceCells };
export const B = { SOUL_TORCH, SOUL_LANTERN, amethystBudId, FROSTED_ICE, WATER, AIR, STONE };
export const world = { chunks, ckey, getChunk, getBlock, setBlock };
`, { world: WORLD_STUB }, /^(\.\.\/\.\.\/src\/)?\.?\/?(world)$/);

const api = (M as any).api;
const W = (M as any).world;
const B = (M as any).B;

const KEY = (x: number, y: number, z: number) => (x & 15) + (z & 15) * 16 + y * 256;
const blk = (ch: any, x: number, y: number, z: number) => (ch.light[KEY(x, y, z)] & 15);

/* ==================== 1+2. ext 光源补种（经 relightRegion 全量 JS 路径） ==================== */
{
  // 3×3 区块全部 AIR；ext 放灵魂火把(4,20,4)、灵魂灯笼(12,20,12)、紫水晶簇(4,30,4)
  const center = W.getChunk(0, 0);
  center.ext = new Map();
  center.ext.set(KEY(4, 20, 4), B.SOUL_TORCH);
  center.ext.set(KEY(12, 20, 12), B.SOUL_LANTERN);
  center.ext.set(KEY(4, 30, 4), B.amethystBudId(0, 3)); // 阶段 3 → 亮度 5

  api.clearExtLightCache();
  api.relightRegion(0, 0);

  check(blk(center, 4, 20, 4) === 10, `灵魂火把落在 ext 格且亮度 10（got ${blk(center, 4, 20, 4)}）`);
  check(blk(center, 5, 20, 4) === 9, `邻格 +x 衰减 1 级（got ${blk(center, 5, 20, 4)}）`);
  check(blk(center, 4, 19, 4) === 9, `邻格 -y 衰减 1 级（got ${blk(center, 4, 19, 4)}）`);
  check(blk(center, 14, 20, 4) === 0, `距离 10 归 0（got ${blk(center, 14, 20, 4)}）`);
  check(blk(center, 13, 20, 4) === 1, `距离 9 余 1（got ${blk(center, 13, 20, 4)}）`);

  check(blk(center, 12, 20, 12) === 10, '灵魂灯笼亮度 10');
  check(blk(center, 12, 20, 11) === 9, '灵魂灯笼邻格 9');

  check(blk(center, 4, 30, 4) === 5, `紫水晶簇 stage3 亮度 5（got ${blk(center, 4, 30, 4)}）`);
  check(blk(center, 5, 30, 4) === 4, `紫水晶衰减 1 级 → 4（got ${blk(center, 5, 30, 4)}）`);
  check(blk(center, 4, 28, 4) === 3, `紫水晶距离 2 → 3（got ${blk(center, 4, 28, 4)}）`);
  check(blk(center, 9, 30, 4) === 0, `紫水晶距离 5 归 0（got ${blk(center, 9, 30, 4)}）`);

  check(api.extLightStats.seeded >= 3, `诊断计数 seeded ≥ 3（got ${api.extLightStats.seeded}）`);
  check(api.extLightStats.passes > 0, '诊断计数 passes > 0（BFS 确实扩散）');

  // 光源列表不被污染：ext 光源不进 ch.emitters（fx 火焰粒子口径不变）
  check(Array.isArray(center.emitters) && center.emitters.length === 0, 'ext 光源不进 emitters（零回归）');
}

/* ==================== 3. 零回归：无 ext 光源时 rblk 逐字节不变 ==================== */
{
  const cls: any[] = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) cls.push(W.getChunk(dx, dz));
  const Hmax = 42;
  const size = 48 * 48 * Hmax;

  // (a) ext 全 null
  for (const c of cls) c.ext = null;
  const a = new Uint8Array(size);
  const b = new Uint8Array(size);
  b.set(a);
  api.seedExtLights(cls, Hmax, b, -16, -16);
  check(a.every((v: number, i: number) => v === b[i]), 'ext 缺失：seedExtLights 零改动');

  // (b) ext 有非发光件（霜冰 id，EMISSION = 0）
  for (const c of cls) c.ext = null;
  const c3 = cls[4];
  c3.ext = new Map();
  c3.ext.set(KEY(1, 5, 1), B.FROSTED_ICE);
  const d = new Uint8Array(size);
  const e = new Uint8Array(size);
  e.set(d);
  const before = api.extLightStats.seeded;
  api.seedExtLights(cls, Hmax, e, -16, -16);
  check(d.every((v: number, i: number) => v === e[i]), 'ext 只有非发光件：seedExtLights 零改动');
  check(api.extLightStats.seeded === before, '非发光件不计入 seeded');

  // (c) ext 光源被实心件包围时不出光（lightBlocks 阻断）
  for (const c of cls) c.ext = null;
  c3.ext = new Map();
  c3.ext.set(KEY(2, 6, 2), B.SOUL_TORCH);
  const ring: Array<[number, number, number]> = [
    [3, 6, 2], [1, 6, 2], [2, 7, 2], [2, 5, 2], [2, 6, 3], [2, 6, 1],
  ];
  for (const [x, y, z] of ring) {
    const ci = (((z >> 4) + 1) * 3) + ((x >> 4) + 1); // x/z ∈ 0..15 → 中心区块
    cls[ci].data[KEY(x, y, z)] = B.STONE;
  }
  const f = new Uint8Array(size);
  api.seedExtLights(cls, Hmax, f, -16, -16);
  const ri = (16 + 2) + (16 + 2) * 48 + 6 * 48 * 48;
  check(f[ri] === 10, '被石头包围的 ext 光源自身仍点亮');
  check(f[ri + 1] === 0 && f[ri + 48] === 0 && f[ri - 48] === 0 && f[ri + 48 * 48] === 0 && f[ri - 48 * 48] === 0,
    'lightBlocks 阻断：光不穿石头');
}

/* ==================== 4. frostWalkerTargets 纯函数 ==================== */
{
  const scan = (x: number, y: number, z: number): number => {
    if (y === 63) return (x >= 0 && x <= 15 && z >= 0 && z <= 15) ? B.WATER : B.STONE;
    if (y === 64) return B.AIR;
    return B.STONE;
  };
  const t1 = api.frostWalkerTargets(8.5, 64, 8.5, 1, scan); // 半径 3 → 7×7 = 49
  check(t1.length === 49, `等级 1 半径 3 → 49 格（got ${t1.length}）`);
  check(t1.every(([x, y, z]: number[]) => y === 63 && x >= 5 && x <= 11 && z >= 5 && z <= 11), '落点都在脚下层 63 且限制在半径 3 内');
  check(api.frostWalkerTargets(8.5, 64, 8.5, 2, scan).length === 81, '等级 2 半径 4 → 81 格');
  check(api.frostWalkerTargets(8.5, 64, 8.5, 0, scan).length === 0, '等级 0 → 空集');

  // 上方被占（水面被压住）不结霜
  const scan2 = (x: number, y: number, z: number): number => {
    if (y === 63) return B.WATER;
    if (y === 64) return x === 8 && z === 8 ? B.STONE : B.AIR;
    return B.STONE;
  };
  const t2 = api.frostWalkerTargets(8.5, 64, 8.5, 1, scan2);
  check(t2.length === 48 && !t2.some(([x, , z]: number[]) => x === 8 && z === 8), '上方非空气的水格被排除');
}

/* ==================== 5. 霜冰：冻结 / 计时 / 融化 / 注销 ==================== */
{
  // 铺一格水（y = 63）
  W.setBlock(2, 63, 2, B.WATER);
  W.setBlock(3, 63, 2, B.WATER);
  W.setBlock(2, 63, 3, B.STONE); // 非水：拒绝

  check(api.frostedIceCells() === 0, '初始登记表为空');
  check(api.freezeWaterAt(2, 63, 2) === true, 'water → frosted ice 成功');
  check(W.getBlock(2, 63, 2) === B.FROSTED_ICE, '方块实际变为 FROSTED_ICE');
  check(api.frostedIceCells() === 1, '登记表 +1');
  check(api.freezeWaterAt(2, 63, 3) === false, '非水格拒绝');
  check(api.freezeWaterAt(2, 64, 2) === false, '空气格拒绝');

  // 重复 freeze 不重置计时：4s 后再冻（false），再 1.1s 总 5.1s 应已融回水
  api.updateFrostedIce(4);
  check(W.getBlock(2, 63, 2) === B.FROSTED_ICE, '4s 未到 5s：仍为霜冰');
  check(api.freezeWaterAt(2, 63, 2) === false, '重复 freeze 返回 false');
  api.updateFrostedIce(1.1);
  check(W.getBlock(2, 63, 2) === B.WATER, '5.1s 后融回 WATER（计时未被重复 freeze 重置）');
  check(api.frostedIceCells() === 0, '融化后登记注销');

  // 另一格：踩踏语义由「重复 freeze 不重置」覆盖；这里只验证独立计时
  check(api.freezeWaterAt(3, 63, 2) === true, '第二格冻结');
  api.updateFrostedIce(4.8); // 前序留下 0.1s 拍余量：本格累计 4 拍
  check(W.getBlock(3, 63, 2) === B.FROSTED_ICE, '累计 4 拍仍冻结');
  api.updateFrostedIce(0.3);
  check(W.getBlock(3, 63, 2) === B.WATER, '累计 5.1s 融回水');

  // 区块卸载注销（data 释放 → 不再计时/写块）
  check(api.freezeWaterAt(2, 63, 2) === true, '再次冻结用于卸载测试');
  const ch = W.getChunk(0, 0);
  const saved = ch.data;
  ch.data = null;
  api.updateFrostedIce(1);
  check(api.frostedIceCells() === 0, '区块数据释放 → 登记注销');
  ch.data = saved;
  check(W.getBlock(2, 63, 2) === B.FROSTED_ICE, '注销不写块（保持原状，由重建流程接管）');

  // 被外部改方块：注销且不覆盖
  W.setBlock(2, 63, 2, B.WATER);
  check(api.freezeWaterAt(2, 63, 2) === true, '重新冻结用于外部改动测试');
  W.setBlock(2, 63, 2, B.STONE);
  api.updateFrostedIce(1);
  check(api.frostedIceCells() === 0, '方块被改 → 登记注销');
  check(W.getBlock(2, 63, 2) === B.STONE, '外部修改不被融水覆盖');
}

console.log(JSON.stringify({ checks, status: 'PASS' }));
