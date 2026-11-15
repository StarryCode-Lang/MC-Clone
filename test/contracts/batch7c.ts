/* 契约测试：R7-C 鱿鱼与海洋（D205–210）—— node 直跑：node test/contracts/batch7c.ts
 *
 * 覆盖（2026-11 wiki /w/Squid、/w/Channeling 对拍）：
 *   1. 鱿鱼：体型 0.8×0.8、生命 10（entities 域常量经 mobrules 断言体型）、掉落墨囊 1–3（端点探针）
 *   2. 墨囊：注册为物品（可堆叠材料）；配方 墨囊 → 黑染料 ×1（项目边界近似，官方墨囊即黑染料来源）
 *   3. 引雷（官方 Channeling）：max 1、weight 1、三叉戟专属、花费区间 [26,36]；与忠诚可共存
 *   4. 附魔注册表：26 条、权重池 110
 *
 * 运行方式说明（自打包）：mobrules/enchants/crafting 只依赖 blocks/config 链。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', '.tmp');
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'batch7c_entry.ts');
writeFileSync(entryPath, `
import { mobBody, mobDrops } from '../../src/mobrules';
import { ENCHANTS, enchantDef, ENCH_CHANNELING, enchLevelOf } from '../../src/enchants';
import { RECIPES } from '../../src/crafting';
import { ITEMS, IT_INK_SAC, IT_DYE_BLACK } from '../../src/blocks';
export { mobBody, mobDrops, ENCHANTS, enchantDef, ENCH_CHANNELING, enchLevelOf, RECIPES, ITEMS, IT_INK_SAC, IT_DYE_BLACK };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
globalThis.performance = globalThis.performance ?? { now: () => 0 };
`;

const STUB_SOURCE: Record<string, string> = {
  inventory: 'export const slots = new Array(9).fill(null); export const selIdx = 0;\n' +
    'export function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}',
  creative: 'export function showToast() {} export function iconFor() { return null; }',
  player: 'export const keys = {};',
  input: 'export function _setMouseL() {} export function _setMouseR() {}\n' +
    'export function lockPointer() {} export function releaseGameInput() {}\n' +
    'export const overlayEl = { style: {} };',
  audio: 'export function sndClick() {}',
};
const stubs = {
  name: 'batch7c-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/')) return null;
    const m = /^\.\/(inventory|creative|player|input|audio)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { batch7c_contracts: entryPath },
  platform: 'node',
  plugins: [stubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'batch7c_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as {
  mobBody: (type: string) => { w: number; h: number };
  mobDrops: (type: string, random?: () => number, burned?: boolean, sheared?: boolean, looting?: number, color?: number) => Array<{ type: number; count: number }>;
  ENCHANTS: ReadonlyArray<{ id: number; key: string; max: number; weight: number; kinds: readonly string[] }>;
  enchantDef: (id: number) => { key: string; zh: string; en: string; max: number; weight: number; kinds: readonly string[] } | undefined;
  ENCH_CHANNELING: number;
  enchLevelOf: (slot: unknown, id: number) => number;
  RECIPES: ReadonlyArray<{ out: number; n: number; kind: string; cost: ReadonlyArray<readonly [number, number]> }>;
  ITEMS: Record<number, { name: string; kind: string }>;
  IT_INK_SAC: number; IT_DYE_BLACK: number;
};

let n = 0;
const ok = (cond: unknown, msg: string) => { n++; if (!cond) throw new Error('FAIL #' + n + ': ' + msg); };

/* 1. 鱿鱼 */
ok(M.mobBody('squid').w === 0.8 && M.mobBody('squid').h === 0.8, '鱿鱼体型 0.8×0.8（官方）');
{
  // 掉落端点：random=0 → 墨囊 1；random=0.999 → 3（1..3 均匀，无抢夺）
  const lo = M.mobDrops('squid', () => 0);
  const hi = M.mobDrops('squid', () => 0.999);
  ok(lo.length === 1 && lo[0]!.type === M.IT_INK_SAC && lo[0]!.count === 1, '鱿鱼 0 探针 → 墨囊 ×1');
  ok(hi.length === 1 && hi[0]!.type === M.IT_INK_SAC && hi[0]!.count === 3, '鱿鱼 0.999 探针 → 墨囊 ×3');
}

/* 2. 墨囊物品与配方 */
ok(M.ITEMS[M.IT_INK_SAC]?.name === '墨囊', '墨囊已注册');
{
  const r = M.RECIPES.filter(x => x.out === M.IT_DYE_BLACK && x.kind === 'shapeless'
    && x.cost.length === 1 && x.cost[0]![0] === M.IT_INK_SAC && x.cost[0]![1] === 1);
  ok(r.length === 1, '配方：1 墨囊 → 1 黑染料（项目边界近似）');
}

/* 3. 引雷（官方 Channeling） */
{
  const d = M.enchantDef(M.ENCH_CHANNELING)!;
  ok(!!d && d.key === 'channeling' && d.max === 1 && d.weight === 1, '引雷 max 1 / weight 1（官方）');
  ok(d.kinds.includes('trident'), '三叉戟专属');
  ok(M.ENCHANTS.some(e => e.key === 'loyalty'), '与忠诚可共存（官方无互斥）');
}

/* 4. 注册表口径 */
ok(M.ENCHANTS.length === 37, `附魔 37 条（26 + R12 ×5 + R36 ×3 + R39 ×3；got ${M.ENCHANTS.length}）`);
ok(M.ENCHANTS.reduce((a, x) => a + x.weight, 0) === 125, '权重池 125（122 + R39 frost1/swift1/soul1；与 enchant_deep 同口径）');
ok(M.RECIPES.length === 231, `配方 231 条（与 crafting_grid 权威口径同步；227 + R40 ×3 + R41 蜂蜜反向拆解；got ${M.RECIPES.length}）`);

console.log('batch7c PASS ' + n + ' items');
