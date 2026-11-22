/* 契约测试：R39 合并族（7 个原始契约合 1 bundle）—— node 直跑：node test/contracts/r39_families.ts
 *
 * 合并来源（7 → 1，断言零删减）：
 *   r39_manifest       180 条目总验收 manifest
 *   r39a_terracotta    陶瓦族（33 条目：700-732）
 *   r39b_glass_carpet  染色玻璃 16 + 地毯 16（733-764）
 *   r39c_stone         石族（22 条目：765-786）
 *   r39d_world         世界族（35 条目：787-821）
 *   r39e_items         物品族（13 条目：648-659 + 822）
 *   r39f_creatures     12 新生物 + 3 新附魔 + 19 新成就
 *
 * 挂接拓扑（合并后仍按原顺序求值，ESM 依赖顺序保证）：
 *   1. world_hook：把 WORLD 族 spread 进 wonder_r39_families 聚合器（记录增量 __R39D_DELTA）
 *   2. items_hook：把物品族 spread 进聚合器（记录增量 __R39E_DELTA）
 *   3. blocks.ts：求值时按 blocks.ts:1178 同款语义把 FAMILY_BLOCKS/FAMILY_ITEMS 注册进
 *      BLOCKS/ITEMS（两个 hook 先于 blocks 求值 → 挂接后语义成立）
 *   4. 入口顶层：按 blocks.ts:1105 同款语义把石族 22 条补挂进 B.BLOCKS（原 r39c 契约语义）
 *   两个 hook 的增量断言都是「相对 before/after 差值」，合并后互不影响。
 *
 * 桩拓扑：全族零 UI 桩（族模块零 import 纯数据；blocks/enchants/achievements 走真实代码，
 *   achievements → savedata 只有类型级依赖）。BANNER 保留 config.ts 顶层需要的
 *   location/localStorage/window/document（seed 1337）。
 *
 * 运行方式说明（同 r65_r66 / r73_r74 模式）：1 次 rolldown 打包出全族入口；
 * 多分片输出（主入口 + 共享 chunk）必须一并落盘；`.wasm?url` 为 Vite 专有后缀，预置拦截桩。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* —— 挂接钩子：模拟主线程 wonder_r39_families.ts 的批 3/批 2 spread（ESM 先于 blocks.ts 求值）。
 * 记录 spread 前后差值（聚合器可能已含其他族，故用增量而非绝对长度断言）—— */
const worldHookPath = path.join(tmpDir, 'r39_families_world_hook.ts');
writeFileSync(worldHookPath, `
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

const itemsHookPath = path.join(tmpDir, 'r39_families_items_hook.ts');
writeFileSync(itemsHookPath, `
import * as I from '../../src/wonder_r39_fam_items';
import * as F from '../../src/wonder_r39_families';
const before = { i: F.FAMILY_ITEMS.length, r: F.FAMILY_RECIPES.length };
F.FAMILY_ITEMS.push(...I.DYE_FAMILY_ITEMS, ...I.MISC_FAMILY_ITEMS);
F.FAMILY_RECIPES.push(...I.ITEMS_FAMILY_RECIPES);
(globalThis as any).__R39E_DELTA = {
  i: F.FAMILY_ITEMS.length - before.i, r: F.FAMILY_RECIPES.length - before.r,
};
`);

/* —— 虚拟打包入口：钩子 → blocks（注册时聚合器已含世界族/物品族）→ 族模块与对照表 —— */
const entryPath = path.join(tmpDir, 'r39_families_entry.ts');
writeFileSync(entryPath, `
import './r39_families_world_hook';
import './r39_families_items_hook';
import * as B from '../../src/blocks';
import * as T from '../../src/wonder_r39_fam_terracotta';
import * as G from '../../src/wonder_r39_fam_glass_carpet';
import * as ST from '../../src/wonder_r39_fam_stone';
import * as W from '../../src/wonder_r39_fam_world';
import * as I from '../../src/wonder_r39_fam_items';
import * as Q from '../../src/wonder_r39_fam_quartz';
import * as C from '../../src/wonder_r39_fam_creatures';
import * as F from '../../src/wonder_r39_families';
import { ENCHANTS } from '../../src/enchants';
import { ACHIEVEMENTS } from '../../src/achievements';
// 石族补挂接（原 r39c 契约语义：blocks.ts:1105 同款）
for (const e of ST.STONE_FAMILY_BLOCKS) (B.BLOCKS as Record<number, unknown>)[e.id] = e.def;
export { B, T, G, ST, W, I, Q, C, F, ENCHANTS, ACHIEVEMENTS };
`);

/* —— DOM / 浏览器全局 shim（config.ts 顶层需要；打包 banner 在模块求值前注入）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?world=fantasy&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/* —— `.wasm?url` 拦截（Vite 专有后缀，裸 rolldown 不认；本族图内未触达，防御性保留）—— */
const wasmUrlStub = {
  name: 'r39-families-wasm-url-stub',
  resolveId(source: string) {
    return /\.wasm\?url$/.test(source) ? 'stub:wasm-url' : null;
  },
  load(id: string) {
    return id === 'stub:wasm-url' ? "export default 'mcvoxel.wasm';" : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { r39_families: entryPath },
  platform: 'node',
  plugins: [wasmUrlStub as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
// 多分片输出：主入口 chunk 之外的共享 chunk 必须一并落盘（只落入口会 ERR_MODULE_NOT_FOUND）。
const outDir = path.join(tmpDir, 'r39_families_out');
mkdirSync(outDir, { recursive: true });
const entryChunk = gen.output.find(c => c.isEntry) ?? gen.output[0];
for (const c of gen.output) {
  if (c === entryChunk) continue;
  writeFileSync(path.join(outDir, c.fileName), c.code);
}
const bundlePath = path.join(outDir, 'r39_families.mjs');
writeFileSync(bundlePath, entryChunk.code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
const DELTA_D = (globalThis as { __R39D_DELTA?: { b: number; j: number; r: number; s: number } }).__R39D_DELTA;
const DELTA_E = (globalThis as { __R39E_DELTA?: { i: number; r: number } }).__R39E_DELTA;
try { rmSync(entryPath, { force: true }); rmSync(worldHookPath, { force: true }); rmSync(itemsHookPath, { force: true }); } catch { /* safe-delete 阈值：残留临时文件无副作用 */ }
try { rmSync(outDir, { recursive: true, force: true }); } catch { /* safe-delete 阈值：残留临时文件无副作用 */ }

/* ==================== R39 总验收 manifest ==================== */
function runR39Manifest(M: any): number {
  let checks = 0;
  const check = (ok: boolean, msg: string) => { checks++; assert.ok(ok, msg); };

  const dyed = M.T.TERRACOTTA_FAMILY_BLOCKS.length + M.G.GLASS_CARPET_FAMILY_BLOCKS.length; // 陶瓦 17 + 带釉 16 + 染玻璃 16 + 地毯 16
  const stone = M.ST.STONE_FAMILY_BLOCKS.length; // 石 9 + 砂 6 + 砖 4 + 冰雪 3
  const world = M.W.WORLD_FAMILY_BLOCKS.length; // 海 8 + 下界 8 + 末地 3 + 木 12
  const quartz = M.Q.QUARTZ_FAMILY_BLOCKS.length; // 石英 9
  const items = M.I.DYE_FAMILY_ITEMS.length + M.I.MISC_FAMILY_ITEMS.length; // 染料 1 + 杂 12
  const creatures = M.C.CREATURES.length; // 生物 14
  const ench = M.C.ENCH_R39_DEFS.length; // 附魔 3
  const achv = M.C.ACHV19.length; // 成就 19

  const total = dyed + stone + world + quartz + items + creatures + ench + achv;
  check(total >= 180, `总条目 ${total} ≥ 180（方块 ${dyed}+${stone}+${world}+${quartz}=${dyed + stone + world + quartz} / 物品 ${items} / 生物 ${creatures} / 附魔 ${ench} / 成就 ${achv}）`);

  // 方块段抽样注册（挂接后）
  const samples = [700, 732, 748, 764, 786, 817, 821, 831];
  for (const id of samples) check(M.B.BLOCKS[id] !== undefined, `BLOCKS[${id}] 已注册`);
  // 物品段抽样
  for (const id of [648, 659, 822]) check(M.B.ITEMS[id] !== undefined, `ITEMS[${id}] 已注册`);
  // 附魔抽样
  check(M.ENCHANTS.some((e: any) => e.id === 34), 'ENCH_FROST_WALKER 已挂入 ENCHANTS');
  check(M.ENCHANTS.some((e: any) => e.id === 36), 'ENCH_SOUL_SPEED 已挂入 ENCHANTS');
  // 成就抽样
  check(M.ACHIEVEMENTS.some((a: any) => a.id === 'stoneAge'), '成就 stoneAge 已挂入');
  check(M.ACHIEVEMENTS.some((a: any) => a.id === 'weNeedToGoDeeper'), '成就 weNeedToGoDeeper 已挂入');

  console.log(`R39 MANIFEST CONTRACTS PASS: ${checks} checks（总条目 ${total} ≥ 180）`);
  return checks;
}

/* ==================== R39A 陶瓦族（33 条目） ==================== */
function runR39a(M: any): number {
  let checks = 0;
  const check = (ok: boolean, msg: string) => { checks++; assert.ok(ok, msg); };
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
  return checks;
}

/* ==================== R39B 染色玻璃 16 + 地毯 16 ==================== */
function runR39b(M: any): number {
  let checks = 0;
  const ok = (cond: unknown, msg: string) => { checks++; if (!cond) throw new Error('FAIL #' + checks + ': ' + msg); };

  const G = M.G;
  const { GLASS_BASE, CARPET_BASE, GLASS_TILE_BASE, CARPET_TILE_BASE } = G;
  ok(GLASS_BASE === 733 && CARPET_BASE === 749, 'BASE 733/749');
  ok(GLASS_TILE_BASE === 221 && CARPET_TILE_BASE === 237, 'TILE BASE 221/237');

  /* 1. 方块 32 条：id 733-764 连续无重复、6 面同 tile、drop 自身、tiles ∈ [221,252] */
  ok(G.GLASS_CARPET_FAMILY_BLOCKS.length === 32, '方块 32 条');
  {
    const ids = G.GLASS_CARPET_FAMILY_BLOCKS.map(b => b.id).sort((a, b) => a - b);
    ok(ids.every((v, i) => v === 733 + i), 'id 733-764 连续无重复');
    const tileSet = new Set<number>();
    for (const b of G.GLASS_CARPET_FAMILY_BLOCKS) {
      ok(b.def.tiles.length === 6, `方块 ${b.id} 6 面`);
      ok(new Set(b.def.tiles).size === 1, `方块 ${b.id} 六面同 tile`);
      ok(b.def.drop === b.id, `方块 ${b.id} drop 自身`);
      ok(b.def.name.length > 0 && b.def.en.length > 0, `方块 ${b.id} 中英文名`);
      ok(b.def.hard === 0.3 || b.def.hard === 0.1, `方块 ${b.id} 硬度 0.3/0.1`);
      for (const t of b.def.tiles) { ok(Number.isInteger(t) && t >= 221 && t <= 252, `tile ${t} ∈ [221,252]`); tileSet.add(t); }
    }
    ok(tileSet.size === 32, '32 个 tile 互不重复');
    // 分区：玻璃 tile 221-236、地毯 tile 237-252 与 id 分区对齐
    const glassTiles = G.GLASS_CARPET_FAMILY_BLOCKS.filter(b => b.id < 749).map(b => b.def.tiles[0]).sort((a, b) => a - b);
    const carpetTiles = G.GLASS_CARPET_FAMILY_BLOCKS.filter(b => b.id >= 749).map(b => b.def.tiles[0]).sort((a, b) => a - b);
    ok(glassTiles.every((t, i) => t === 221 + i), '玻璃 tile 221-236 同序');
    ok(carpetTiles.every((t, i) => t === 237 + i), '地毯 tile 237-252 同序');
    ok(glassTiles.every((t, i) => G.GLASS_CARPET_FAMILY_BLOCKS.find(b => b.id === 733 + i)!.def.tiles[0] === t)
      && carpetTiles.every((t, i) => G.GLASS_CARPET_FAMILY_BLOCKS.find(b => b.id === 749 + i)!.def.tiles[0] === t),
      'glass white→black / carpet white→black 同序');
  }

  /* 2. TILE_JOBS 32 个与方块 tile 一一对应；paint(8,8,假R) 合法且 R 至少 1 次调用 */
  ok(G.GLASS_CARPET_TILE_JOBS.length === 32, 'TILE_JOBS 32 个');
  {
    const blockTiles = new Set(G.GLASS_CARPET_FAMILY_BLOCKS.flatMap(b => b.def.tiles));
    const jobTiles = G.GLASS_CARPET_TILE_JOBS.map(j => j.tile);
    ok(new Set(jobTiles).size === 32 && jobTiles.every(t => blockTiles.has(t)), 'TILE_JOBS 与方块 tile 一一对应');
    let calls = 0;
    const fakeR = () => { calls++; return 0.5; }; // 假 R：确定性 0.5
    for (const j of G.GLASS_CARPET_TILE_JOBS) {
      calls = 0;
      const v = j.paint(8, 8, fakeR);
      ok(calls >= 1, `tile ${j.tile} paint 至少 1 次 R 调用`);
      if (typeof v === 'string') {
        ok(/^#[0-9a-fA-F]{3,8}$/.test(v), `tile ${j.tile} hex 返回合法`);
      } else {
        ok(Array.isArray(v) && (v.length === 3 || v.length === 4)
          && v.every(c => typeof c === 'number' && Number.isFinite(c) && c >= 0),
          `tile ${j.tile} rgb(a) 返回合法`);
      }
    }
  }

  /* 3. 与 blocks.ts 现有 BLOCKS 无冲突 */
  ok(M.B.BLOCKS[733] !== undefined && M.B.BLOCKS[764] !== undefined, 'BLOCKS 733-764 已注册（挂接后断言）');

  /* 4. 16 条地毯配方：out ∈ 749-764 互不重复、key.W ∈ WOOL_* 白名单；玻璃无配方 */
  ok(G.GLASS_CARPET_FAMILY_RECIPES.length === 16, '配方 16 条（仅地毯）');
  {
    // blocktables.ts 实测 WOOL_* 字面量白名单（grep 确认）：
    // WOOL_WHITE=37 WOOL_RED=38 WOOL_BLUE=39 WOOL_ORANGE=208 WOOL_YELLOW=209 WOOL_LIME=210
    // WOOL_GREEN=211 WOOL_CYAN=212 WOOL_LIGHT_BLUE=213 WOOL_PURPLE=214 WOOL_MAGENTA=215
    // WOOL_PINK=216 WOOL_BROWN=217 WOOL_BLACK=218 WOOL_GRAY=219 WOOL_LIGHT_GRAY=220
    const WOOL = new Set([37, 38, 39, 208, 209, 210, 211, 212, 213, 214, 215, 216, 217, 218, 219, 220]);
    const outs = new Set<number>();
    for (const r of G.GLASS_CARPET_FAMILY_RECIPES) {
      ok(r.out >= 749 && r.out <= 764, `配方 out ${r.out} ∈ [749,764]`);
      ok(!outs.has(r.out), `配方 out ${r.out} 不重复`);
      outs.add(r.out);
      ok(r.key.W !== undefined && WOOL.has(r.key.W), `配方 out ${r.out} key.W=${r.key.W} 为 WOOL_* 值`);
      ok(r.pattern.length === 1 && r.pattern[0] === 'WW', `配方 out ${r.out} pattern ['WW']`);
      ok(r.n === 3, `配方 out ${r.out} 产出 3 个`);
    }
    ok(outs.size === 16, '16 条配方覆盖全部 16 地毯');
    ok(!G.GLASS_CARPET_FAMILY_RECIPES.some(r => r.out >= 733 && r.out <= 748), '染色玻璃无配方（创造库可得）');
  }

  /* 5. solid 全 32 条与方块 id 集合一致 */
  ok(G.GLASS_CARPET_FAMILY_SOLID.length === 32, 'solid 32 条');
  {
    const blockIds = new Set(G.GLASS_CARPET_FAMILY_BLOCKS.map(b => b.id));
    ok(G.GLASS_CARPET_FAMILY_SOLID.every(id => blockIds.has(id)) && new Set(G.GLASS_CARPET_FAMILY_SOLID).size === 32,
      'solid 与方块 id 集合一致');
  }

  console.log(`R39B GLASS_CARPET CONTRACTS PASS: ${checks} checks`);
  return checks;
}

/* ==================== R39C 石族（22 条目） ==================== */
function runR39c(M: any): number {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const S = M.ST, B = M.B;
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

  /* —— 4. 配方 ≤4、行等长、out ∈ 族 id、key 材料 id 在 B.ITEMS/B.BLOCKS 存在 —— */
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
  return checks;
}

/* ==================== R39D 世界族（35 条目） ==================== */
function runR39d(M: any): number {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const W = M.W, F = M.F, B = M.B;
  const bb = B.BLOCKS as Record<number, unknown>;
  const bi = B.ITEMS as Record<number, unknown>;

  /* —— 0. 基准常量 + 挂接钩子已生效（聚合器三表 + SOLID 各 +35）—— */
  check(W.WORLD_BASE === 787 && W.WORLD_TILE_BASE === 276, `WORLD_BASE=787 / WORLD_TILE_BASE=276（实际 ${W.WORLD_BASE}/${W.WORLD_TILE_BASE}）`);
  check(!!DELTA_D && DELTA_D.b === 35 && DELTA_D.j === 35 && DELTA_D.s === 35 && DELTA_D.r === 3,
    `钩子 spread 增量 blocks/jobs/solid +35、recipes +3（实际 ${JSON.stringify(DELTA_D)}）`);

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
  return checks;
}

/* ==================== R39E 物品族（13 条目） ==================== */
function runR39e(M: any): number {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const I = M.I, B = M.B;
  const bi = B.ITEMS as Record<number, unknown>;
  const bb = B.BLOCKS as Record<number, unknown>;

  /* —— 0. 挂接钩子已生效（聚合器 FAMILY_ITEMS +13、FAMILY_RECIPES +4）—— */
  check(!!DELTA_E && DELTA_E.i === 13 && DELTA_E.r === 4,
    `钩子 spread 增量 items +13、recipes +4（实际 ${JSON.stringify(DELTA_E)}）`);
  check(I.DYE_FAMILY_ITEMS.length === 1 && I.MISC_FAMILY_ITEMS.length === 12,
    `染料 1 条 + 杂物 12 条（实际 ${I.DYE_FAMILY_ITEMS.length}+${I.MISC_FAMILY_ITEMS.length}）`);

  /* —— 1. id 分配：互不重复；染料 ∈ [819,828]、杂物 ∈ [648,659] 连续 —— */
  const items = [...I.DYE_FAMILY_ITEMS, ...I.MISC_FAMILY_ITEMS];
  const ids = items.map((e) => e.id).sort((a, b) => a - b);
  check(new Set(ids).size === 13, '13 条 id 互不重复');
  const dyes = I.DYE_FAMILY_ITEMS.map((e) => e.id);
  check(dyes.every((id) => id >= 822 && id <= 828), `染料 id ∈ [822,828]（实际 ${dyes}；823-828 留空）`);
  const misc = I.MISC_FAMILY_ITEMS.map((e) => e.id).sort((a, b) => a - b);
  check(misc.every((id, i) => id === 648 + i), `杂物 id 648-659 连续无空洞（实际 ${misc[0]}-${misc[misc.length - 1]}）`);

  /* —— 2. 挂接后断言（钩子 spread → blocks.ts 求值注册 ITEMS）—— */
  check(bi[822] !== undefined && bi[659] !== undefined, 'B.ITEMS[822]/[659] 已注册（挂接后断言）');
  const missing = ids.filter((id) => bi[id] === undefined);
  check(missing.length === 0, `13 条全在 B.ITEMS（缺失 ${missing.join(',')}）`);
  const blockClash = ids.filter((id) => bb[id] !== undefined);
  check(blockClash.length === 0, `648-659/822 均未在 B.BLOCKS 注册（物品非方块，冲突 ${blockClash.join(',')}）`);
  check((bi[822] as { name?: string }).name === '白色染料' && (bi[659] as { name?: string }).name === 'TNT 矿车',
    `B.ITEMS[822].name=白色染料 / [659].name=TNT 矿车（实际 ${(bi[822] as { name?: string }).name}/${(bi[659] as { name?: string }).name}）`);
  // 号段边界回归：R39-D 世界族方块止于 821，物品 822 起接续（无双注册歧义）
  check(bb[821] !== undefined && bi[821] === undefined && bb[822] === undefined,
    '号段边界：B.BLOCKS[821]（packed_mud）存在且无同名物品、B.BLOCKS[822] 为空（方块/物品无重叠）');
  // 与既有染料段无 id 冲突（260-274 仍在，819 为新增不覆盖）
  check([260, 261, 262, 263, 264, 265, 266, 267, 268, 269, 270, 271, 272, 273, 274].every((id) => bi[id] !== undefined),
    '既有 15 色染料 260-274 未被覆盖（同注册表并存）');

  /* —— 3. def 完整性与语义字段 —— */
  const defOk = items.every((e) =>
    typeof e.def.name === 'string' && e.def.name.length > 0 &&
    typeof e.def.en === 'string' && e.def.en.length > 0 &&
    typeof e.def.kind === 'string' && e.def.kind.length > 0 &&
    Number.isInteger(e.def.col) && e.def.col >= 0);
  check(defOk, '13 条 def：name/en/kind 非空、col 为非负整数');
  check(items.every((e) => e.def.noMine === true), '13 条 noMine=true（纯物品，与 ITEM_DEFS 风格一致）');
  const horses = I.MISC_FAMILY_ITEMS.filter((e) => e.def.kind === 'horseArmor');
  check(horses.length === 2 && horses.every((e) => e.def.maxStack === 1), '马铠 ×2 maxStack=1');
  const shell = I.MISC_FAMILY_ITEMS.find((e) => e.id === 653)!;
  check(shell.def.kind === 'helmet' && shell.def.armor === 2 && shell.def.durability === 275 && shell.def.maxStack === 1,
    `海龟壳（653）kind=helmet、armor=2、durability=275、maxStack=1（官方值）`);
  const carts = I.MISC_FAMILY_ITEMS.filter((e) => e.def.kind === 'minecartVariant');
  check(carts.length === 2 && carts.every((e) => e.def.maxStack === 1), '矿车变体 ×2 maxStack=1');
  const sherds = I.MISC_FAMILY_ITEMS.filter((e) => e.def.kind === 'potterySherd');
  check(sherds.length === 3 && sherds.every((e) => e.def.maxStack === 64), '陶片 ×3 maxStack=64');

  /* —— 4. 配方：≤5、行等长、材料 id 在 B.ITEMS/B.BLOCKS、out 已注册 —— */
  const recs = I.ITEMS_FAMILY_RECIPES;
  check(recs.length >= 3 && recs.length <= 5, `配方 3-5 条（实际 ${recs.length}）`);
  check(recs.every((r) => new Set(r.pattern.map((p) => p.length)).size === 1), '配方 pattern 行等长');
  let keyOk = true;
  for (const r of recs) {
    for (const k of Object.keys(r.key)) {
      const v = r.key[k];
      if (bi[v] === undefined && bb[v] === undefined) keyOk = false;
    }
  }
  check(keyOk, '配方材料 id 均在 B.ITEMS/B.BLOCKS（骨粉 559/火药 283/红染料 260/矿车 586 物品、漏斗 181/TNT 236 方块）');
  check(recs.every((r) => bi[r.out] !== undefined), `配方 out 全部已注册（实际 ${recs.map((r) => r.out)}）`);
  const sem = recs.find((r) => r.out === 654)!;
  check(sem.key.G === 283 && sem.key.D === 260 && sem.pattern.join('|') === 'G|D',
    '烟花之星语义：火药 G=283 + 红染料 D=260 两材料');
  const cartRecs = recs.filter((r) => r.out === 658 || r.out === 659);
  check(cartRecs.length === 2 && cartRecs.every((r) => r.key.M === 586 && (r.key.H === 181 || r.key.T === 236)),
    '矿车变体语义：底格矿车 M=586 + 上格漏斗 181 / TNT 236（官方 1×2 竖排同型）');

  /* —— 5. kind 覆盖清单（主线程 creative_icon_data 展开 ITEM_MAPS 用；本契约不实现 icon）—— */
  const kinds = [...new Set(items.map((e) => e.def.kind))].sort();
  console.log(`R39E kinds (${kinds.length}): ${kinds.join(', ')}`);
  check(kinds.length === 9, `kind 去重 9 种（实际 ${kinds.length}）`);
  const kindCount = (k: string): number => items.filter((e) => e.def.kind === k).length;
  check(kinds.every((k) => kindCount(k) >= 1) && kindCount('horseArmor') === 2 && kindCount('potterySherd') === 3 && kindCount('minecartVariant') === 2 && kindCount('dyeWhite') === 1,
    'kind 覆盖计数：horseArmor×2 / potterySherd×3 / minecartVariant×2 / dyeWhite×1，其余各 ×1（合计 13）');

  console.log(`R39E ITEMS CONTRACTS PASS: ${checks} checks`);
  return checks;
}

/* ==================== R39F 批次（12 新生物 + 3 新附魔 + 19 新成就） ==================== */
function runR39f(M: any): number {
  let checks = 0;
  function check(cond: unknown, msg: string) {
    assert.ok(cond, msg);
    checks++;
  }

  /* ---- 1. CREATURES 基础结构（12 条） ---- */
  {
    check(M.C.CREATURES.length === 14, 'CREATURES has 14 entries (12 + 批 5 海豚/哞菇)');
    const types = M.C.CREATURES.map(c => c.type);
    check(new Set(types).size === types.length, 'CREATURES types unique (14 条含批 5 补充)');
    check(types[0] === 'dolphin' && types[1] === 'mooshroom', 'type order: 批 5 追加在头部（dolphin/mooshroom）');
    for (const c of M.C.CREATURES) {
      check(c.hp > 0, `${c.type}: hp > 0`);
      check(c.hitW > 0 && c.hitH > 0, `${c.type}: hitbox positive`);
      if (c.hostile) check(c.dmg !== null && c.dmg.length === 3 && c.dmg.every(d => d > 0), `${c.type}: hostile -> 3-tier dmg`);
    }
    check(M.C.CREATURES.find(c => c.type === 'hoglin')!.hp === 40, 'hoglin hp 40');
    check(M.C.CREATURES.find(c => c.type === 'blaze')!.hostile === true, 'blaze hostile');
    check(M.C.CREATURES.find(c => c.type === 'zombified_piglin')!.hostile === false, 'zombified_piglin neutral (not hostile)');
  }

  /* ---- 2. creatureModel：4-10 盒、颜色/坐标合法 ---- */
  {
    const validColor = (n: number) => Number.isFinite(n) && n >= 0 && n <= 0xffffff;
    for (const c of M.C.CREATURES) {
      const spec = M.C.creatureModel(c.type);
      check(spec !== null, `${c.type}: creatureModel returns spec`);
      if (!spec) continue;
      check(spec.boxes.length >= 4 && spec.boxes.length <= 10, `${c.type}: 4-10 boxes (got ${spec.boxes.length})`);
      check(spec.eyes.length >= 1, `${c.type}: has eyes`);
      for (const b of spec.boxes) {
        check(validColor(b.color), `${c.type}: box color valid`);
        check(b.w > 0 && b.h > 0 && b.d > 0, `${c.type}: box dims positive`);
        check([b.x, b.y, b.z].every(Number.isFinite), `${c.type}: box coords finite`);
      }
      for (const e of spec.eyes) check(validColor(e.color), `${c.type}: eye color valid`);
    }
    check(M.C.creatureModel('unknown_mob') === null, 'creatureModel unknown type -> null');
    check(M.C.creatureModel('polar_bear')!.boxes.length === 9, 'polar_bear 9 boxes');
    check(M.C.creatureModel('magma_cube')!.boxes.length === 5, 'magma_cube 5 boxes');
  }

  /* ---- 3. creatureDropRoll：端点注入 + chance 门 + null 路径 ---- */
  {
    // polar_bear：鳕鱼 0-2 —— rand=0 → min 0（不产出）；rand=0.99 → max 2
    check(M.C.creatureDropRoll('polar_bear', () => 0).length === 0, 'polar_bear rand=0 -> 0 fish (min=0 drops nothing)');
    check(M.C.creatureDropRoll('polar_bear', () => 0.99).length === 1
      && M.C.creatureDropRoll('polar_bear', () => 0.99)[0].item === 524
      && M.C.creatureDropRoll('polar_bear', () => 0.99)[0].count === 2, 'polar_bear rand=0.99 -> 2 cod (max)');
    // strider：线 2-5 —— 两端都产出，边界 2/5
    check(M.C.creatureDropRoll('strider', () => 0)[0].count === 2, 'strider rand=0 -> min 2 string');
    check(M.C.creatureDropRoll('strider', () => 0.99)[0].count === 5, 'strider rand=0.99 -> max 5 string');
    // magma_cube：烈焰粉 0-1 / chance 0.25 —— rand=0.99 过不了概率门
    check(M.C.creatureDropRoll('magma_cube', () => 0).length === 0, 'magma_cube rand=0 -> min 0 cream (nothing)');
    check(M.C.creatureDropRoll('magma_cube', () => 0.99).length === 0, 'magma_cube rand=0.99 >= chance 0.25 -> gated');
    // 序列注入验证 chance 门通过后的产出：rand1=0.1 过门（<0.25），rand2=0.6 roll 出 count=floor(0.6*2)=1
    const seq = [0.1, 0.6];
    let si = 0;
    const cream = M.C.creatureDropRoll('magma_cube', () => seq[si++ % 2]);
    check(cream.length === 1 && cream[0].item === 306 && cream[0].count === 1, 'magma_cube gate 0.1<0.25 pass, then rand 0.6 -> 1 blaze powder');
    // 多条掉落（wither_skeleton：煤 0-1 + 骨 0-2）
    const ws = M.C.creatureDropRoll('wither_skeleton', () => 0.99);
    check(ws.length === 2 && ws[0].count === 1 && ws[1].count === 2, 'wither_skeleton rand=0.99 -> 1 coal + 2 bone');
    // drops=null 与未知类型
    check(M.C.creatureDropRoll('bat', () => 0.5).length === 0, 'bat drops=null -> empty');
    check(M.C.creatureDropRoll('unknown_mob', () => 0.5).length === 0, 'unknown type -> empty');
    // 上表一致性：CREATURE_MELEE 含 6 条带伤害生物
    check(Object.keys(M.C.CREATURE_MELEE).length === 6, 'CREATURE_MELEE has 6 dmg-bearing types');
    check(M.C.CREATURE_MELEE.blaze[2] === 9 && M.C.CREATURE_MELEE.hoglin[0] === 3, 'CREATURE_MELEE hard tiers spot-check');
    check(M.C.CREATURE_MOB_BODY.wither_skeleton.w === 0.7 && M.C.CREATURE_MOB_BODY.wither_skeleton.h === 2.4, 'CREATURE_MOB_BODY wither_skeleton 0.7x2.4');
  }

  /* ---- 4. CREATURE_MOB_HEALTH 与 CREATURES.hp 一致 ---- */
  {
    check(Object.keys(M.C.CREATURE_MOB_HEALTH).length === 14, 'CREATURE_MOB_HEALTH has 14 entries (批 5 +2)');
    for (const c of M.C.CREATURES) check(M.C.CREATURE_MOB_HEALTH[c.type] === c.hp, `${c.type}: health table matches hp`);
    check(Object.keys(M.C.CREATURE_MOB_BODY).length === 14, 'CREATURE_MOB_BODY has 14 entries (批 5 +2)');
  }

  /* ---- 5. ENCH_R39_DEFS：id ∈ [34,36]、kinds、与既有 ENCHANTS 无冲突 ---- */
  {
    check(M.C.CREATURE_ENCH4 === null, 'CREATURE_ENCH4 placeholder is null (enchantment batch is 3)');
    check(M.C.ENCH_R39_DEFS.length === 3, 'ENCH_R39_DEFS has exactly 3 entries');
    check(M.C.ENCH_R39_DEFS.map(e => e.id).join(',') === '34,35,36', 'ENCH_R39_DEFS ids 34/35/36');
    check(M.C.ENCH_R39_DEFS.every(e => e.id >= 34 && e.id <= 36), 'ENCH_R39_DEFS ids within [34,36]');
    check(M.C.ENCH_R39_DEFS[0].kinds.join(',') === 'boots', 'frostWalker boots');
    check(M.C.ENCH_R39_DEFS[1].kinds.join(',') === 'leggings', 'swiftSneak leggings');
    check(M.C.ENCH_R39_DEFS[2].kinds.join(',') === 'boots', 'soulSpeed boots');
    check(M.C.ENCH_R39_DEFS[0].max === 2 && M.C.ENCH_R39_DEFS[1].max === 3 && M.C.ENCH_R39_DEFS[2].max === 3, 'max levels II/III/III');
    const existingIds = new Set(M.ENCHANTS.map(e => e.id));
    check(M.C.ENCH_R39_DEFS.every(e => existingIds.has(e.id)), 'ench3 defs present in ENCHANTS (挂接后断言)');
    const existingKeys = new Set(M.ENCHANTS.map(e => e.key));
    check(M.C.ENCH_R39_DEFS.every(e => existingKeys.has(e.key)), 'ench3 keys verified in ENCHANTS (挂接后断言)');
  }

  /* ---- 6. ACHV19：19 条、id 唯一、zh/en 非空、不与现有 ACHIEVEMENTS 重复 ---- */
  {
    check(M.C.ACHV19.length === 19, 'ACHV19 has exactly 19 entries');
    check(new Set(M.C.ACHV19.map(a => a.id)).size === 19, 'ACHV19 ids unique');
    for (const a of M.C.ACHV19) check(a.zh.length > 0 && a.en.length > 0, `${a.id}: zh/en non-empty`);
    const existing = new Set(M.ACHIEVEMENTS.map(a => a.id));
    check(M.C.ACHV19.every(a => M.ACHIEVEMENTS.map(x => x.id).includes(a.id)), 'ACHV19 all present in achievements.ts (挂接后断言)');
    const existingEn = new Set(M.ACHIEVEMENTS.map(a => a.id));
    check(M.C.ACHV19.every(a => existingEn.has(a.id)), 'ACHV19 all shadowed→present (挂接后断言)');
    check(M.C.ACHV19.some(a => a.id === 'stoneAge') && M.C.ACHV19.some(a => a.id === 'weNeedToGoDeeper'),
      'ACHV19 contains stoneAge and weNeedToGoDeeper');
  }

  /* ---- 7. drops 非 null 条目的物品 id 在 blocks.ts ITEMS 存在 ---- */
  {
    for (const c of M.C.CREATURES) {
      if (!c.drops) continue;
      for (const d of c.drops) check(d.item in M.B.ITEMS, `${c.type}: drop item ${d.item} registered in ITEMS`);
    }
  }

  console.log(`R39F CREATURES CONTRACTS PASS: ${checks} checks`);
  return checks;
}

/* ==================== 汇总 ==================== */
const groups: Array<[string, (m: any) => number]> = [
  ['R39M', runR39Manifest], ['R39A', runR39a], ['R39B', runR39b], ['R39C', runR39c],
  ['R39D', runR39d], ['R39E', runR39e], ['R39F', runR39f],
];
let total = 0;
const per: string[] = [];
for (const [label, fn] of groups) {
  const n = fn(M);
  total += n;
  per.push(`${label} ${n}`);
}
console.log(`R39 FAMILY CONTRACTS PASS: ${total} checks（7 组：${per.join(' / ')}）`);
