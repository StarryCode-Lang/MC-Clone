/* 契约测试：R39-D 世界族（35 条目：海洋 8 + 下界 8 + 末地 3 + 木种 12 + 泥苔 4）
 * —— node 直跑：node test/contracts/r39d_world.ts
 *
 * 被测模块（零依赖纯数据，无 import）：
 *   src/wonder_r39_fam_world.ts —— WORLD_BASE/WORLD_TILE_BASE /
 *       WORLD_FAMILY_BLOCKS / WORLD_FAMILY_SOLID / WORLD_TILE_JOBS / WORLD_FAMILY_RECIPES
 *
 * 覆盖：
 *   1. 方块 35 条 id 787-821 连续无重复；每条 6 面；tiles ∈ [276,310]；drop 自身；木种 hard（原木/木板 2、树叶 0.2）
 *   2. TILE_JOBS 35 个与方块 tiles 一一对应；paint 多坐标采样合法（[rgb]|[rgba]|hex）且 R 至少 1 次调用；
 *      树叶 paint 返回 alpha 200（4 通道）；下界岩基色 #7A3B3B 命中（假 R=0.5 噪声归零）
 *   3. 挂接后断言：钩子模块先把 WORLD_* spread 进聚合器（模拟主线程聚合 spread，不改现有文件），
 *      blocks.ts 求值时注册 → B.BLOCKS[787]/[821] 存在、35 条全在 B.BLOCKS 且不在 B.ITEMS、
 *      聚合器三表 + SOLID 各 +35（65→100 / 配方 32→35）
 *   4. 木板配方 3 条：pattern 1×1 ['L']、行等长、out ∈ 木板 ids、out = key.L + 1、n=4、key.L ∈ B.BLOCKS
 *   5. SOLID 全 35 条与方块 id 集合一致（苔藓地毯整格碰撞近似）
 *
 * 运行方式（自打包，与 r39a/r39b 同构）：被测模块与 blocks 无扩展名说明符互相引用、
 * config.ts 顶层访问 location/localStorage —— 用项目自带 rolldown 打包为单文件 ESM
 * （BANNER 注入浏览器全局 shim）后再 import。挂接钩子为独立虚拟模块，先于 blocks.ts 求值。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', '.tmp');
mkdirSync(tmpDir, { recursive: true });

/* —— 挂接钩子（模拟主线程 wonder_r39_families.ts 的批 3 spread；ESM 先于 blocks.ts 求值）。
 * 记录 spread 前后差值（并行批次可能已聚合 stone 等族，故用增量而非绝对长度断言）—— */
const hookPath = path.join(tmpDir, 'r39d_world_hook.ts');
writeFileSync(hookPath, `
import * as W from '../../src/wonder_r39_fam_world';
import * as F from '../../src/wonder_r39_families';
const before = { b: F.FAMILY_BLOCKS.length, j: F.FAMILY_TILE_JOBS.length, r: F.FAMILY_RECIPES.length, s: F.FAMILY_SOLID_IDS.length };
F.FAMILY_BLOCKS.push(...W.WORLD_FAMILY_BLOCKS);
F.FAMILY_TILE_JOBS.push(...W.WORLD_TILE_JOBS);
F.FAMILY_RECIPES.push(...W.WORLD_FAMILY_RECIPES);
F.FAMILY_SOLID_IDS.push(...W.WORLD_FAMILY_SOLID);
(globalThis as any).__R39D_DELTA = {
  b: F.FAMILY_BLOCKS.length - before.b, j: F.FAMILY_TILE_JOBS.length - before.j,
  r: F.FAMILY_RECIPES.length - before.r, s: F.FAMILY_SOLID_IDS.length - before.s,
};
`);

/* —— 虚拟打包入口：钩子 → blocks（注册时聚合器已含世界族）→ 被测符号 —— */
const entryPath = path.join(tmpDir, 'r39d_world_entry.ts');
writeFileSync(entryPath, `
import './r39d_world_hook';
import * as B from '../../src/blocks';
import * as W from '../../src/wonder_r39_fam_world';
import * as F from '../../src/wonder_r39_families';
export { B, W, F };
`);

/* —— DOM / 浏览器全局 shim（config.ts 顶层需要；打包 banner 在模块求值前注入）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { p: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const out = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, `r39d_world_bundle.${process.pid}.mjs`);
writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as {
  W: {
    WORLD_BASE: number; WORLD_TILE_BASE: number;
    WORLD_FAMILY_BLOCKS: Array<{ id: number; def: { name: string; en: string; tiles: number[]; drop: number; hard: number } }>;
    WORLD_FAMILY_SOLID: number[];
    WORLD_TILE_JOBS: Array<{ tile: number; paint: (x: number, y: number, R: () => number) => [number, number, number] | [number, number, number, number] | string }>;
    WORLD_FAMILY_RECIPES: Array<{ pattern: string[]; key: Record<string, number>; out: number; n?: number }>;
  };
  F: { FAMILY_BLOCKS: unknown[]; FAMILY_TILE_JOBS: unknown[]; FAMILY_RECIPES: unknown[]; FAMILY_SOLID_IDS: number[] };
  B: { BLOCKS: Record<number, unknown>; ITEMS: Record<number, unknown> };
};
const DELTA = (globalThis as { __R39D_DELTA?: { b: number; j: number; r: number; s: number } }).__R39D_DELTA;
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); rmSync(hookPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }

function run(M: typeof M): void {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const W = M.W, F = M.F, B = M.B;
  const bb = B.BLOCKS as Record<number, unknown>;
  const bi = B.ITEMS as Record<number, unknown>;

  /* —— 0. 基准常量 + 挂接钩子已生效（聚合器三表 + SOLID 各 +35）—— */
  check(W.WORLD_BASE === 787 && W.WORLD_TILE_BASE === 276, `WORLD_BASE=787 / WORLD_TILE_BASE=276（实际 ${W.WORLD_BASE}/${W.WORLD_TILE_BASE}）`);
  check(!!DELTA && DELTA.b === 35 && DELTA.j === 35 && DELTA.s === 35 && DELTA.r === 3,
    `钩子 spread 增量 blocks/jobs/solid +35、recipes +3（实际 ${JSON.stringify(DELTA)}）`);

  /* —— 1. 方块 35 条：id 787-821 连续无重复；6 面；tiles ∈ [276,310]；drop 自身 —— */
  const blocks = W.WORLD_FAMILY_BLOCKS;
  check(blocks.length === 35, `方块条目 35（实际 ${blocks.length}）`);
  const ids = blocks.map((b) => b.id).sort((a, b) => a - b);
  check(ids.every((id, i) => id === 787 + i), `id 787-821 连续无重复（实际 ${ids[0]}-${ids[ids.length - 1]}）`);
  check(new Set(ids).size === 35, 'id 无重复');
  const tilesFlat: number[] = [];
  let facesOk = true;
  for (const b of blocks) {
    if (!Array.isArray(b.def.tiles) || b.def.tiles.length !== 6) facesOk = false;
    else tilesFlat.push(...b.def.tiles);
  }
  check(facesOk, '每条 tiles 6 面');
  check(tilesFlat.every((t) => Number.isInteger(t) && t >= 276 && t <= 310),
    `tiles 引用 ∈ [276,310]（越界 ${tilesFlat.filter((t) => t < 276 || t > 310).length} 处）`);
  const blockTiles = new Set(tilesFlat);
  check(blockTiles.size === 35, `tile 去重后 35（实际 ${blockTiles.size}）`);
  check(blocks.every((b) => b.def.drop === b.id && b.def.hard > 0 && typeof b.def.name === 'string' && b.def.name.length > 0 && typeof b.def.en === 'string' && b.def.en.length > 0),
    '每条 def：drop=自身 id、hard>0、中英文名齐备');
  // 木种 12 条（806-817）：原木/木板 hard=2、树叶 hard=0.2；树叶 6 面 tiles 一致
  const leafIds = [808, 811, 814, 817];
  check([806, 807, 809, 810, 812, 813, 815, 816].every((id) => blocks[id - 787]!.def.hard === 2),
    '木种原木/木板 hard=2（×8）');
  check(leafIds.every((id) => blocks[id - 787]!.def.hard === 0.2), '树叶 hard=0.2（×4）');

  /* —— 2. TILE_JOBS 35 个、tile 一一对应、paint 多坐标采样合法且 R() 被调用 —— */
  const jobs = W.WORLD_TILE_JOBS;
  check(jobs.length === 35, `TILE_JOBS 35（实际 ${jobs.length}）`);
  const jobTiles = jobs.map((j) => j.tile);
  check(new Set(jobTiles).size === 35 && jobTiles.every((t) => blockTiles.has(t)),
    'TILE_JOBS.tile 与方块 tiles 一一对应');
  let paintOk = true, rCalled = true;
  for (const j of jobs) {
    let called = false;
    for (const x of [0, 3, 8, 15]) for (const y of [0, 3, 8, 15]) {
      const v = j.paint(x, y, (): number => { called = true; return 0.5; });
      const valid = typeof v === 'string' ? v.length > 0
        : Array.isArray(v) && (v.length === 3 || v.length === 4) && (v as number[]).every((c) => typeof c === 'number' && c >= 0 && c <= 255);
      if (!valid) paintOk = false;
    }
    if (!called) rCalled = false;
  }
  check(paintOk, 'paint 多坐标采样返回合法（hex 字符串或长度 3-4 的 0-255 数组）');
  check(rCalled, 'paint 内 R() 至少被调用 1 次（防平色纹理）');
  // 树叶 alpha 200（4 通道半透明近似；渲染端 ext alpha 支持未知，不透明亦可接受）
  const leafTiles = leafIds.map((id) => blocks[id - 787]!.def.tiles[0]);
  const leafJobs = jobs.filter((j) => leafTiles.includes(j.tile));
  check(leafJobs.length === 4 && leafJobs.every((j) => {
    const v = j.paint(8, 8, () => 0.5);
    return Array.isArray(v) && v.length === 4 && v[3] === 200;
  }), `树叶 paint 返回 [r,g,b,200]（命中 ${leafJobs.length}/4）`);
  // 下界岩基色 #7A3B3B 命中（(8,8) 无掩码、假 R=0.5 噪声归零）
  const nr = jobs.find((j) => j.tile === 284)!.paint(8, 8, () => 0.5) as number[];
  check(Array.isArray(nr) && nr[0] === 122 && nr[1] === 59 && nr[2] === 59,
    `下界岩基色 #7A3B3B 命中（实际 ${nr}）`);

  /* —— 3. 挂接后断言（钩子 spread → blocks.ts 求值注册）—— */
  check(bb[787] !== undefined && bb[821] !== undefined, 'B.BLOCKS 787/821 已注册（挂接后断言）');
  const missing = ids.filter((id) => bb[id] === undefined);
  check(missing.length === 0, `35 条全在 B.BLOCKS（缺失 ${missing.join(',')}）`);
  check((bb[787] as { name?: string }).name === '海晶灯', `B.BLOCKS[787].name=海晶灯（实际 ${(bb[787] as { name?: string }).name}）`);
  const itemClash = ids.filter((id) => bi[id] !== undefined);
  check(itemClash.length === 0, `787-821 均未在 B.ITEMS 注册（方块非物品，冲突 ${itemClash.join(',')}）`);

  /* —— 4. 配方：木板 3 条、1×1 ['L']、out ∈ 木板 ids、out=key.L+1、n=4、key.L ∈ B.BLOCKS —— */
  const recs = W.WORLD_FAMILY_RECIPES;
  const plankIds = [807, 810, 813, 816], logIds = [806, 809, 812, 815];
  check(recs.length === 3, `木板配方 3 条（实际 ${recs.length}）`);
  check(recs.every((r) => r.pattern.length === 1 && r.pattern[0] === 'L'),
    '配方 pattern 为 1×1 [\'L\']（shaped 单格合法）');
  check(recs.every((r) => new Set(r.pattern.map((p) => p.length)).size === 1), '配方 pattern 行等长');
  check(recs.every((r) => plankIds.includes(r.out)), `配方 out ∈ 木板 ids ${plankIds}（实际 ${recs.map((r) => r.out)}）`);
  check(recs.every((r) => logIds.includes(r.key.L) && r.out === r.key.L + 1 && r.n === 4),
    '配方语义：1 原木（key.L）→ 对应木板 ×4（out = key.L + 1）');
  check(recs.every((r) => bb[r.key.L] !== undefined), '配方 key 原木 id 均在 B.BLOCKS（挂接后）');
  check(new Set(recs.map((r) => r.out)).size === 3, '配方 out 无重复（3 木种各 1 条）');

  /* —— 5. SOLID 全 35 条与方块 id 集合一致 —— */
  const solid = W.WORLD_FAMILY_SOLID;
  check(solid.length === 35 && solid.every((id, i) => id === 787 + i), `SOLID 全 35 条连续 787-821（实际 ${solid.length} 条）`);
  check(solid.length === ids.length && solid.every((id) => ids.includes(id)), 'SOLID 与方块 id 集合一致（苔藓地毯整格碰撞近似）');

  console.log(`R39D WORLD CONTRACTS PASS: ${checks} checks`);
}

run(M);
