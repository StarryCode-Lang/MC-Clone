/* 契约测试：R39-E 物品族（13 条目：白色染料 1 + 杂物 12）
 * —— node 直跑：node test/contracts/r39e_items.ts
 *
 * 被测模块（零依赖纯数据，无 import）：
 *   src/wonder_r39_fam_items.ts —— DYE_FAMILY_ITEMS / MISC_FAMILY_ITEMS / ITEMS_FAMILY_RECIPES
 *
 * 覆盖（任务原规格按前勘修正：官方 16 色染料在 blocks.ts 260-274 + 骨粉已全部存在，
 * 染料族仅补白色独立条目 822；819-821 被 R39-D 世界族方块占用（787-821），故染料顺延、
 * 823-828 留空；杂物任务清单实列 12 条，648-659 连续）：
 *   1. 13 条 id 互不重复；染料 ∈ [822,828]、杂物 ∈ [648,659] 连续
 *   2. 挂接后：B.ITEMS[822]/[659] 存在、13 条全在 B.ITEMS 且不在 B.BLOCKS
 *   3. def 完整（name/en/kind/col 非空）；horseArmor maxStack 1；海龟壳 armor 2 / durability 275 / maxStack 1
 *   4. 配方 ≤5、材料 id 在 B.ITEMS/B.BLOCKS 存在、out 全部已注册
 *   5. kind 覆盖清单打印（供主线程 creative_icon_data 的 ITEM_MAPS 展开，本契约不做 icon）
 *
 * 运行方式（自打包，与 r39a/r39b/r39d 同构）：被测模块与 blocks 无扩展名说明符互相引用、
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

/* —— 挂接钩子（模拟主线程 wonder_r39_families.ts 的物品族 spread；ESM 先于 blocks.ts 求值）。
 * 记录 spread 前后差值（聚合器可能已含其他族，故用增量而非绝对长度断言）—— */
const hookPath = path.join(tmpDir, 'r39e_items_hook.ts');
writeFileSync(hookPath, `
import * as I from '../../src/wonder_r39_fam_items';
import * as F from '../../src/wonder_r39_families';
const before = { i: F.FAMILY_ITEMS.length, r: F.FAMILY_RECIPES.length };
F.FAMILY_ITEMS.push(...I.DYE_FAMILY_ITEMS, ...I.MISC_FAMILY_ITEMS);
F.FAMILY_RECIPES.push(...I.ITEMS_FAMILY_RECIPES);
(globalThis as any).__R39E_DELTA = {
  i: F.FAMILY_ITEMS.length - before.i, r: F.FAMILY_RECIPES.length - before.r,
};
`);

/* —— 虚拟打包入口：钩子 → blocks（求值时注册族物品）→ 被测符号 —— */
const entryPath = path.join(tmpDir, 'r39e_items_entry.ts');
writeFileSync(entryPath, `
import './r39e_items_hook';
import * as B from '../../src/blocks';
import * as I from '../../src/wonder_r39_fam_items';
import * as F from '../../src/wonder_r39_families';
export { B, I, F };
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

type FamItem = { id: number; def: { name: string; en: string; kind: string; col: number; noMine?: boolean; maxStack?: number; armor?: number; tough?: number; durability?: number } };

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { p: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const out = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, `r39e_items_bundle.${process.pid}.mjs`);
writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as {
  I: {
    DYE_FAMILY_ITEMS: FamItem[];
    MISC_FAMILY_ITEMS: FamItem[];
    ITEMS_FAMILY_RECIPES: Array<{ pattern: string[]; key: Record<string, number>; out: number; n?: number }>;
  };
  F: { FAMILY_ITEMS: unknown[]; FAMILY_RECIPES: unknown[] };
  B: { BLOCKS: Record<number, unknown>; ITEMS: Record<number, unknown> };
};
const DELTA = (globalThis as { __R39E_DELTA?: { i: number; r: number } }).__R39E_DELTA;
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); rmSync(hookPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }

function run(M: typeof M): void {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const I = M.I, B = M.B;
  const bi = B.ITEMS as Record<number, unknown>;
  const bb = B.BLOCKS as Record<number, unknown>;

  /* —— 0. 挂接钩子已生效（聚合器 FAMILY_ITEMS +13、FAMILY_RECIPES +4）—— */
  check(!!DELTA && DELTA.i === 13 && DELTA.r === 4,
    `钩子 spread 增量 items +13、recipes +4（实际 ${JSON.stringify(DELTA)}）`);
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
}

run(M);
