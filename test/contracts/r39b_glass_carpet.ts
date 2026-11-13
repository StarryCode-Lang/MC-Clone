/* 契约测试：R39-B 染色玻璃 16 + 地毯 16（32 条目族数据）
 * —— node 直跑：node test/contracts/r39b_glass_carpet.ts
 *
 * 被测模块（零依赖纯数据，无 import）：
 *   src/wonder_r39_fam_glass_carpet.ts —— GLASS_BASE/CARPET_BASE/GLASS_TILE_BASE/CARPET_TILE_BASE /
 *       GLASS_CARPET_FAMILY_BLOCKS / GLASS_CARPET_FAMILY_SOLID / GLASS_CARPET_TILE_JOBS /
 *       GLASS_CARPET_FAMILY_RECIPES
 *
 * 覆盖：
 *   1. 32 条方块 id 733-764 连续无重复；tiles ∈ [221,252]；6 面同 tile；drop 自身
 *   2. TILE_JOBS 32 个与方块 tile 一一对应；paint(8,8,假R) 返回合法（[rgb]|[rgba]|hex）且 R 至少 1 次调用
 *   3. 与 blocks.ts 现有 BLOCKS 无冲突（B.BLOCKS[733] !== undefined && B.BLOCKS[764] !== undefined
 *   4. 16 条地毯配方：out ∈ 749-764 且互不重复、key.W 为 blocktables WOOL_* 实测值白名单；
 *      染色玻璃无配方（GLASS=11 无染色前置，省略，创造库可得）
 *   5. solid 全 32 条与方块 id 集合一致
 *
 * 运行方式（自打包，与 batch7a.ts 同构）：wonder_r39_fam_glass_carpet 与 blocks 无扩展名说明符
 * 互相引用、config.ts 顶层访问 location/localStorage —— 用项目自带 rolldown 打包为单文件 ESM
 * （BANNER 注入浏览器全局 shim）后再 import。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', '.tmp');
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'r39b_glass_carpet_entry.ts');
writeFileSync(entryPath, `
import * as G from '../../src/wonder_r39_fam_glass_carpet';
import * as B from '../../src/blocks';
export { G, B };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { r39b_glass_carpet_contracts: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'r39b_glass_carpet_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as {
  G: {
    GLASS_BASE: number; CARPET_BASE: number; GLASS_TILE_BASE: number; CARPET_TILE_BASE: number;
    GLASS_CARPET_FAMILY_BLOCKS: Array<{ id: number; def: { name: string; en: string; tiles: number[]; drop: number; hard: number } }>;
    GLASS_CARPET_FAMILY_SOLID: number[];
    GLASS_CARPET_TILE_JOBS: Array<{ tile: number; paint: (x: number, y: number, R: () => number) => [number, number, number] | [number, number, number, number] | string }>;
    GLASS_CARPET_FAMILY_RECIPES: Array<{ pattern: string[]; key: Record<string, number>; out: number; n?: number }>;
  };
  B: { BLOCKS: Record<number, unknown> };
};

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
