/* 契约测试：R39C 石族（22 条目）—— node 直跑：node test/contracts/r39c_stone.ts
 *
 * 被测模块（独立文件，零 import 纯数据）：
 *   src/wonder_r39_fam_stone.ts —— STONE_FAMILY_BLOCKS / STONE_FAMILY_SOLID /
 *                                  STONE_TILE_JOBS / STONE_FAMILY_RECIPES
 *                                  + STONE_BASE / STONE_TILE_BASE 常量
 *
 * 覆盖：
 *   1. 方块 22 条 id 765-786 连续无重复；tiles 引用 ∈ [253,274] 且每条 6 面；
 *      hard 分段（石/石砖 1.5-3、砂岩 0.8、冰 0.5、雪 0.2）
 *   2. TILE_JOBS 22 个、tile 与方块 tiles 一一对应、paint 用假 R（固定 0.5 / LCG 变值）
 *      返回合法（长度 3-4 的 0-255 数组）、R() 至少被调用 1 次、纹理非平色
 *   3. 挂接后断言：B.BLOCKS[765]/[786] 已注册、22 条全部在 B.BLOCKS（注册对象即族 def）、
 *      22 条均未占用 B.ITEMS（方块非物品）
 *   4. 配法 ≤4 条、pattern 行等长、out ∈ 族 id、key 材料 id 在 B.ITEMS/BLOCKS 存在
 *   5. SOLID 全 22 条连续
 *
 * 运行方式与 r39a_terracotta.ts 同构：src 模块以无扩展名说明符互相引用且 config.ts 顶层
 * 访问 location/localStorage，Node 原生 import 无法解析 —— 用项目自带的 rolldown 打包为
 * 单文件 ESM（BANNER 注入浏览器全局 shim）后再 import。
 * 主线程聚合（wonder_r39_families.ts spread → blocks.ts 注册）尚未落盘，故虚拟入口内
 * 按 blocks.ts:1105 同款语义先挂接石族方块，再断言挂接后语义。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', '.tmp');
mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：聚合被测符号 + 模拟主线程聚合挂接（blocks.ts:1105 同款语义）—— */
const entryPath = path.join(tmpDir, 'r39c_stone_entry.ts');
writeFileSync(entryPath, `
import * as S from '../../src/wonder_r39_fam_stone';
import * as B from '../../src/blocks';
for (const e of S.STONE_FAMILY_BLOCKS) (B.BLOCKS as Record<number, unknown>)[e.id] = e.def;
export { S, B };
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
const bundlePath = path.join(tmpDir, `r39c_stone_bundle.${process.pid}.mjs`);
writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }

function run(M: any): void {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const S = M.S, B = M.B;
  const bb = B.BLOCKS as Record<number, any>;
  const bi = B.ITEMS as Record<number, any>;

  /* —— 0. 基准常量 —— */
  check(S.STONE_BASE === 765 && S.STONE_TILE_BASE === 253,
    `STONE_BASE=765 / STONE_TILE_BASE=253（实际 ${S.STONE_BASE}/${S.STONE_TILE_BASE}）`);

  /* —— 1. 方块 22 条：id 765-786 连续无重复；tiles ∈ [253,274] 且 6 面 —— */
  const blocks = S.STONE_FAMILY_BLOCKS;
  check(blocks.length === 22, `方块条目 22（实际 ${blocks.length}）`);
  const ids = blocks.map((b: any) => b.id).sort((a: number, b: number) => a - b);
  check(ids.every((id: number, i: number) => id === 765 + i), `id 765-786 连续无重复（实际 ${ids[0]}-${ids[ids.length - 1]}）`);
  check(new Set(ids).size === 22, 'id 无重复');
  const tilesFlat: number[] = [];
  let facesOk = true;
  for (const b of blocks) {
    if (!Array.isArray(b.def.tiles) || b.def.tiles.length !== 6) facesOk = false;
    else tilesFlat.push(...b.def.tiles);
  }
  check(facesOk, '每条 tiles 6 面');
  check(tilesFlat.every((t) => Number.isInteger(t) && t >= 253 && t <= 274),
    `tiles 引用 ∈ [253,274]（越界 ${tilesFlat.filter((t) => t < 253 || t > 274).length} 处）`);
  const blockTiles = new Set(tilesFlat);
  check(blockTiles.size === 22, `tile 去重后 22（实际 ${blockTiles.size}）`);
  check(blocks.every((b: any) => b.def.drop === b.id && typeof b.def.name === 'string' && typeof b.def.en === 'string'),
    '每条 def：drop=自身 id、中英文名齐备');
  const hardOk = blocks.every((b: any) => {
    const h: number = b.def.hard, id: number = b.id;
    if (id <= 773 || (id >= 780 && id <= 783)) return h >= 1.5 && h <= 3; // 石 9 + 石砖 4
    if (id >= 774 && id <= 779) return h === 0.8;                          // 砂岩 6
    if (id === 784 || id === 785) return h === 0.5;                        // 冰 2
    return id === 786 && h === 0.2;                                        // 雪块
  });
  check(hardOk, 'hard 分段：石/石砖 1.5-3、砂岩 0.8、冰 0.5、雪块 0.2');

  /* —— 2. TILE_JOBS 22 个、tile 一一对应、paint 合法、R() 被调用、纹理非平色 —— */
  const jobs = S.STONE_TILE_JOBS;
  check(jobs.length === 22, `TILE_JOBS 22（实际 ${jobs.length}）`);
  const jobTiles = jobs.map((j: any) => j.tile);
  check(new Set(jobTiles).size === 22 && jobTiles.every((t: number) => blockTiles.has(t)),
    'TILE_JOBS.tile 与方块 tiles 一一对应');
  let paintOk = true, rCalled = true, flatOk = true;
  for (const j of jobs) {
    let called = false;
    const probe = (): number => { called = true; return 0.5; };
    const v = j.paint(8, 8, probe);
    const valid = typeof v === 'string' ? v.length > 0
      : Array.isArray(v) && (v.length === 3 || v.length === 4) && (v as number[]).every((c) => typeof c === 'number' && c >= 0 && c <= 255);
    if (!valid) paintOk = false;
    if (!called) rCalled = false;
    /* 非平色：LCG 变值 R 下 5 个采样像素至少 2 种输出（噪声/花纹生效） */
    let seed = 987654321;
    const lcg = (): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) / 16777216; };
    const outs = new Set([[2, 3], [9, 5], [13, 11], [6, 9], [1, 14]]
      .map(([px, py]) => (j.paint(px, py, lcg) as number[]).join(',')));
    if (outs.size < 2) flatOk = false;
  }
  check(paintOk, 'paint(8,8,R) 返回合法（长度 3-4 的 0-255 数组）');
  check(rCalled, 'paint 内 R() 至少被调用 1 次（防平色纹理）');
  check(flatOk, 'paint 非平色（LCG R 下 5 像素采样 ≥2 种输出）');

  /* —— 3. 挂接后断言（虚拟入口已按 blocks.ts:1105 语义注册石族 22 条）—— */
  check(bb[765] !== undefined && bb[786] !== undefined, 'B.BLOCKS[765]/[786] 已注册（挂接后断言）');
  const missing = ids.filter((id: number) => bb[id] === undefined);
  check(missing.length === 0, `765-786 全部在 B.BLOCKS 注册（缺失 ${missing.join(',')}）`);
  const defMatch = blocks.every((b: any) => bb[b.id] === b.def);
  check(defMatch, 'B.BLOCKS 注册对象即族 def（挂接数据一致）');
  const itemClash = ids.filter((id: number) => bi[id] !== undefined);
  check(itemClash.length === 0, `765-786 均未在 B.ITEMS 注册（方块非物品，冲突 ${itemClash.join(',')}）`);

  /* —— 4. 配方 ≤4、行等长、out ∈ 族 id、key 材料 id 在 B.ITEMS/BLOCKS 存在 —— */
  const recs = S.STONE_FAMILY_RECIPES;
  check(recs.length >= 3 && recs.length <= 4, `配方 3-4 条（实际 ${recs.length}）`);
  check(recs.every((r: any) => new Set(r.pattern.map((p: string) => p.length)).size === 1),
    '配方 pattern 行等长');
  const idSet = new Set(ids);
  check(recs.every((r: any) => idSet.has(r.out)), '配方 out 均为族方块 id');
  let keyOk = true;
  for (const r of recs) {
    for (const k of Object.keys(r.key)) {
      const v = (r.key as Record<string, number>)[k];
      if (bi[v] === undefined && bb[v] === undefined) keyOk = false;
    }
  }
  check(keyOk, '配方 key 材料 id 在 B.ITEMS/BLOCKS 中存在（基石=族方块挂接后可查，雪球=525）');
  check(recs.some((r: any) => r.key.S === 525 && r.out === 786), '雪块配方：4× 雪球（IT_SNOWBALL=525）→ 786');

  /* —— 5. SOLID 全 22 —— */
  const solid = S.STONE_FAMILY_SOLID;
  check(solid.length === 22 && solid.every((id: number, i: number) => id === 765 + i),
    `SOLID 全 22 条连续 765-786（实际 ${solid.length} 条）`);

  console.log(`R39C STONE CONTRACTS PASS: ${checks} checks`);
}

run(M);
