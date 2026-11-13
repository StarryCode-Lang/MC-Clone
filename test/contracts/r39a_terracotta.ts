/* 契约测试：R39A 陶瓦族（33 条目）—— node 直跑：node test/contracts/r39a_terracotta.ts
 *
 * 被测模块（独立文件，零 import 纯数据）：
 *   src/wonder_r39_fam_terracotta.ts —— TERRACOTTA_FAMILY_BLOCKS / TERRACOTTA_FAMILY_SOLID /
 *                                        TERRACOTTA_TILE_JOBS / TERRACOTTA_FAMILY_RECIPES
 *                                        + BASE 常量
 *
 * 覆盖：
 *   1. 方块 33 条 id 700-732 连续无重复；tiles 引用 ∈ [188,220] 且每条 6 面
 *   2. TILE_JOBS 33 个、tile 与方块 tiles 一一对应、paint(8,8,R) 用假 R（固定 0.5）
 *      返回合法（hex 字符串或长度 3-4 的 0-255 数组）、R() 至少被调用 1 次
 *   3. 与 blocks.ts 现有 ITEMS/BLOCKS 无 id 冲突（700-732 均未注册）
 *   4. 配方：out ∈ [701,716]、pattern 行等长、key 染料 id 在 B.ITEMS/BLOCKS 存在（可选检测）
 *   5. SOLID 全 33 条连续
 *
 * 运行方式与 r32_altar.ts 同构：src 模块以无扩展名说明符互相引用且 config.ts 顶层
 * 访问 location/localStorage，Node 原生 import 无法解析 —— 用项目自带的 rolldown 打包为
 * 单文件 ESM（BANNER 注入浏览器全局 shim）后再 import。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', '.tmp');
mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：只聚合被测符号（无顶层逻辑）—— */
const entryPath = path.join(tmpDir, 'r39a_terracotta_entry.ts');
writeFileSync(entryPath, `
import * as T from '../../src/wonder_r39_fam_terracotta';
import * as B from '../../src/blocks';
export { T, B };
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

const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({
  input: { p: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const out = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, `r39a_terracotta_bundle.${process.pid}.mjs`);
writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }

function run(M: any): void {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const T = M.T, B = M.B;
  const bb = B.BLOCKS as Record<number, unknown>;
  const bi = B.ITEMS as Record<number, unknown>;

  /* —— 0. 基准常量 —— */
  check(T.TERRACOTTA_BASE === 700 && T.GLAZED_BASE === 717, `TERRACOTTA_BASE=700 / GLAZED_BASE=717（实际 ${T.TERRACOTTA_BASE}/${T.GLAZED_BASE}）`);
  check(T.TILE_BASE === 188 && T.GLAZED_TILE_BASE === 205, `TILE_BASE=188 / GLAZED_TILE_BASE=205（实际 ${T.TILE_BASE}/${T.GLAZED_TILE_BASE}）`);

  /* —— 1. 方块 33 条：id 700-732 连续无重复；tiles ∈ [188,220] 且 6 面 —— */
  const blocks = T.TERRACOTTA_FAMILY_BLOCKS;
  check(blocks.length === 33, `方块条目 33（实际 ${blocks.length}）`);
  const ids = blocks.map((b: any) => b.id).sort((a: number, b: number) => a - b);
  check(ids.every((id: number, i: number) => id === 700 + i), `id 700-732 连续无重复（实际 ${ids[0]}-${ids[ids.length - 1]}）`);
  check(new Set(ids).size === 33, 'id 无重复');
  const tilesFlat: number[] = [];
  let facesOk = true;
  for (const b of blocks) {
    if (!Array.isArray(b.def.tiles) || b.def.tiles.length !== 6) facesOk = false;
    else tilesFlat.push(...b.def.tiles);
  }
  check(facesOk, '每条 tiles 6 面');
  check(tilesFlat.every((t) => Number.isInteger(t) && t >= 188 && t <= 220),
    `tiles 引用 ∈ [188,220]（越界 ${tilesFlat.filter((t) => t < 188 || t > 220).length} 处）`);
  const blockTiles = new Set(tilesFlat);
  check(blockTiles.size === 33, `tile 去重后 33（实际 ${blockTiles.size}）`);
  check(blocks.every((b: any) => b.def.drop === b.id && b.def.hard === 1.25 && typeof b.def.name === 'string' && typeof b.def.en === 'string'),
    '每条 def：drop=自身 id、hard=1.25、中英文名齐备');

  /* —— 2. TILE_JOBS 33 个、tile 一一对应、paint(8,8,R) 合法且 R() 被调用 —— */
  const jobs = T.TERRACOTTA_TILE_JOBS;
  check(jobs.length === 33, `TILE_JOBS 33（实际 ${jobs.length}）`);
  const jobTiles = jobs.map((j: any) => j.tile);
  check(new Set(jobTiles).size === 33 && jobTiles.every((t: number) => blockTiles.has(t)),
    'TILE_JOBS.tile 与方块 tiles 一一对应');
  const fakeR = (): number => 0.5;
  let paintOk = true, rCalled = true;
  for (const j of jobs) {
    let called = false;
    const v = j.paint(8, 8, (): number => { called = true; return 0.5; });
    const valid = typeof v === 'string' ? v.length > 0
      : Array.isArray(v) && (v.length === 3 || v.length === 4) && (v as number[]).every((c) => typeof c === 'number' && c >= 0 && c <= 255);
    if (!valid) paintOk = false;
    if (!called) rCalled = false;
  }
  check(paintOk, 'paint(8,8,R) 返回合法（hex 字符串或长度 3-4 的 0-255 数组）');
  check(rCalled, 'paint 内 R() 至少被调用 1 次（防平色纹理）');
  const t0 = jobs[0].paint(8, 8, fakeR) as number[];
  check(Array.isArray(t0) && t0[0] === 152 && t0[1] === 94 && t0[2] === 67,
    `陶瓦基色 #985E43 命中（假 R=0.5 时噪声归零，实际 ${t0}）`);

  /* —— 3. 与 blocks.ts 挂接后断言（700-732 全部注册进 BLOCKS；ITEMS 无冲突）—— */
  check(bb[700] !== undefined && bb[716] !== undefined, 'B.BLOCKS 700-732 已注册（挂接后断言）');
  const blockClash = ids.filter((id: number) => bb[id] === undefined);
  check(blockClash.length === 0, `700-732 均已在 B.BLOCKS 注册（缺失 ${blockClash.join(',')}）`);
  const itemClash = ids.filter((id: number) => bi[id] !== undefined);
  check(itemClash.length === 0, `700-732 均未在 B.ITEMS 注册（方块非物品，冲突 ${itemClash.join(',')}）`);

  /* —— 4. 配方：out ∈ [701,716]、行等长、key 染料 id 存在（可选检测）—— */
  const recs = T.TERRACOTTA_FAMILY_RECIPES;
  check(recs.length === 16, `染色陶瓦配方 16 条（实际 ${recs.length}）`);
  check(recs.every((r: any) => new Set(r.pattern.map((p: string) => p.length)).size === 1),
    '配方 pattern 行等长');
  const outs = recs.map((r: any) => r.out).sort((a: number, b: number) => a - b);
  check(outs.every((o: number, i: number) => o === 701 + i), '配方 out 覆盖 701-716 全部 16 色（无越界/无重复）');
  let keyOk = true;
  for (const r of recs) {
    for (const k of Object.keys(r.key)) {
      const v = (r.key as Record<string, number>)[k];
      if (v === 700) continue; // T=陶瓦自身（族方块，主线程聚合时才注册进 B.BLOCKS）
      if (bi[v] === undefined && bb[v] === undefined) keyOk = false;
    }
  }
  check(keyOk, '配方 key 染料 id 在 B.ITEMS/BLOCKS 中存在（T=700 为族方块豁免）');
  check(recs.every((r: any) => r.key.T === 700 && r.pattern.join('|') === 'D|T'),
    '配方语义：染料 D + 陶瓦 T=700 竖两行 1:1');

  /* —— 5. SOLID 全 33 —— */
  const solid = T.TERRACOTTA_FAMILY_SOLID;
  check(solid.length === 33 && solid.every((id: number, i: number) => id === 700 + i),
    `SOLID 全 33 条连续 700-732（实际 ${solid.length} 条）`);

  console.log(`R39A TERRACOTTA CONTRACTS PASS: ${checks} checks`);
}

run(M);
