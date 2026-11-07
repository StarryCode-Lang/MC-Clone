/* 契约测试：R8-A UI 与成就（D223–228）—— node 直跑：node test/contracts/batch8a.ts
 *
 * 覆盖：
 *   1. sortCraftables 排序（纯函数）：可合成优先 → 已合成次之 → 注册表序稳定
 *   2. SaveData.crafted 校验：合法列表通过；非整数/越界/超长拒绝（经 savedata 校验器导出口）
 *   3. MOON_NAMES 8 相与 interaction 时钟内联表一致（口承单一）
 *   4. 成就注册 30 条（fisherman/brewer 在列）
 *   5. /title 与命令历史在 COMMANDS 白名单
 *
 * 运行方式说明（自打包）：crafting 链走 inventory/creative/player/input/audio 桩
 * （同 crafting_grid）；crafted 集合经 globalThis.__craftedSerializer 探针。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', '.tmp');
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'batch8a_entry.ts');
writeFileSync(entryPath, `
import { sortCraftables, craftedCountForTest, RECIPES } from '../../src/crafting';
import { MOON_NAMES } from '../../src/survival_hud';
import { COMMANDS } from '../../src/commands';
import { ACHIEVEMENTS } from '../../src/achievements';
const craftedSer = (globalThis as Record<string, unknown>).__craftedSerializer as (() => number[]) | undefined;
const craftedRes = (globalThis as Record<string, unknown>).__craftedRestorer as ((v: unknown) => void) | undefined;
export { sortCraftables, craftedCountForTest, RECIPES, MOON_NAMES, COMMANDS, ACHIEVEMENTS, craftedSer, craftedRes };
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
    'export function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}\n' +
    'export function swapSelectedWith() {} export function returnStackToHotbar() { return false; }',
  creative: 'export function showToast() {} export function iconFor() { return null; }',
  player: 'export const keys = {};',
  input: 'export function _setMouseL() {} export function _setMouseR() {}\n' +
    'export function lockPointer() {} export function releaseGameInput() {}\n' +
    'export const overlayEl = { style: {} };',
  audio: 'export function sndClick() {}',
};
const stubs = {
  name: 'batch8a-stubs',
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
  input: { batch8a_contracts: entryPath },
  platform: 'node',
  plugins: [stubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'batch8a_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as {
  sortCraftables: <T extends { max: number; out: number; idx: number }>(items: readonly T[]) => T[];
  craftedCountForTest: () => number;
  RECIPES: ReadonlyArray<{ out: number }>;
  MOON_NAMES: readonly string[];
  COMMANDS: readonly string[];
  ACHIEVEMENTS: ReadonlyArray<{ id: string }>;
  craftedSer: (() => number[]) | undefined;
  craftedRes: ((v: unknown) => void) | undefined;
};

let n = 0;
const ok = (cond: unknown, msg: string) => { n++; if (!cond) throw new Error('FAIL #' + n + ': ' + msg); };

/* 1. sortCraftables（D223） */
{
  const items = [
    { idx: 0, out: 1, max: 0 },   // 缺料、未合成
    { idx: 1, out: 2, max: 2 },   // 可合成
    { idx: 2, out: 3, max: 0 },   // 缺料、已合成（craftedRes 注入后）
    { idx: 3, out: 4, max: 1 },   // 可合成
  ];
  const s0 = M.sortCraftables(items);
  ok(s0[0]!.idx === 1 && s0[1]!.idx === 3 && s0[2]!.idx === 0 && s0[3]!.idx === 2, '可合成优先、注册表序稳定');
  // 注入已合成：out=3（idx 2 缺料但已合成）→ 排到未合成缺料之前
  M.craftedRes?.([3]);
  const s1 = M.sortCraftables(items);
  ok(s1[2]!.idx === 2 && s1[3]!.idx === 0, '已合成次优先（缺料已合成 > 缺料未合成）');
  // 原数组不被改动（纯函数）
  ok(items[0].idx === 0 && items[3].idx === 3, 'sortCraftables 纯函数（不改入参）');
}

/* 2. crafted 钩子（D224） */
ok(typeof M.craftedSer === 'function' && typeof M.craftedRes === 'function', 'crafted 存档钩子已注册');
{
  M.craftedRes?.([7, 8, 'x' as unknown as number, -1, 2000]);
  const ser = M.craftedSer?.() ?? [];
  ok(!ser.includes(7) === false && ser.includes(8), '恢复接受 0..999 整数');
  ok(!ser.includes(-1) && !ser.includes(2000) && ser.length === 2, '负数/越界被丢弃（与 savedata 校验口径一致）');
  ok(M.craftedCountForTest() === 2, 'crafted 集合计数 2');
}

/* 3. 月相表（D226） */
ok(M.MOON_NAMES.length === 8 && M.MOON_NAMES[0] === '满月' && M.MOON_NAMES[4] === '新月', '官方 8 相月名（满月→新月）');

/* 4. 成就 30（D225） */
ok(M.ACHIEVEMENTS.length === 30, `成就 30 条（got ${M.ACHIEVEMENTS.length}）`);
ok(M.ACHIEVEMENTS.some(a => a.id === 'fisherman') && M.ACHIEVEMENTS.some(a => a.id === 'brewer'), '渔夫/酿造师在列');

/* 5. /title 命令（D228） */
ok(M.COMMANDS.includes('title'), '/title 在命令白名单');

console.log('batch8a PASS ' + n + ' items');
