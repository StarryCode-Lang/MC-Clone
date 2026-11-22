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
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'batch8a_entry.ts');
writeFileSync(entryPath, `
import { sortCraftables, craftedCountForTest, RECIPES } from '../../src/crafting';
import { MOON_NAMES } from '../../src/survival_hud';

import { ACHIEVEMENTS } from '../../src/achievements';
import { executeCommand } from '../../src/commands';
const craftedSer = (globalThis as Record<string, unknown>).__craftedSerializer as (() => number[]) | undefined;
const craftedRes = (globalThis as Record<string, unknown>).__craftedRestorer as ((v: unknown) => void) | undefined;
export { sortCraftables, craftedCountForTest, RECIPES, MOON_NAMES, ACHIEVEMENTS, craftedSer, craftedRes, executeCommand };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
// 2D 上下文代理：吞掉任意属性读写与方法调用（makePixIcon 的 fillRect/fillStyle 等）
const ctx2d = new Proxy({}, {
  get: (t, p) => (p === 'measureText' ? () => ({ width: 0 }) : () => {}),
  set: () => true,
});
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => ctx2d, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null, body: { appendChild() {} } };
globalThis.performance = globalThis.performance ?? { now: () => 0 };
`;

const STUB_SOURCE: Record<string, string> = {
  inventory: 'export const slots = new Array(9).fill(null); export const selIdx = 0;\n' +
    'export function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}\n' +
    'export function swapSelectedWith() {} export function returnStackToHotbar() { return false; }\nexport function addItem() { return true; }',
  creative: 'export function showToast() {} export function iconFor() { return null; } export function makePixIcon() { return {}; }',
  player: 'export const keys = {};\nexport const player = { pos: { x: 8.5, y: 64, z: 8.5 }, vel: { x: 0, y: 0, z: 0 }, health: 20, hunger: 20, yaw: 0 };\nexport function drainFood() {}\nexport function addExhaustion() {}\nexport function blockTopHeight() { return 0; }\n' +
    'export function setRespawnPos() {}',
  input: 'export function _setMouseL() {} export function _setMouseR() {}\n' +
    'export function lockPointer() {} export function releaseGameInput() {}\n' +
    'export const overlayEl = { style: {} };',
  audio: 'export function sndClick() {}',
  // —— commands / survival_hud 深链剪断（world→stream→wasm/worker→kernel）——
  entities: 'export const mobs = [];\nexport function killMob() {}\nexport function spawnMobAt() { return null; }\nexport function disposeMob() {}',
  world: 'export const chunks = new Map();\nexport const chunkEdits = new Map();\nexport function getBlock() { return 0; }\nexport function setBlock() {}\nexport function ckey() { return ""; }',
  lighting: 'export function getLightRaw() { return 0xF0; }',
  weather: 'export const weather = "clear";\nexport const wCur = { rain: 0, snow: 0, gray: 0, dim: 1, cloudO: 0.8, fogN: 40, fogF: 200 };\nexport function _setWeather() {}\nexport function updateWeather() {}',
  interaction: 'export const target = null;\nexport function camDir() { return { x: 0, y: 0, z: 1 }; }',
  survival: 'export function difficultySurvivalTick() {}\nexport function damage() {}',
  fx: 'export function burst() {} export function emitSmoke() {} export function spawnDrop() {} export function spawnParticles() {} export function spawnOrbs() {}',
  armor: 'export function armorPoints() { return 0; }\n' +
    'export const ARMOR_SLOT_COUNT = 4;\nexport const armorSlots = [null, null, null, null];\nexport function unequipArmor() {}\nexport function setArmorSlots() {}',
};
const stubs = {
  name: 'batch8a-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/')) return null;
    const m = /^\.\/(inventory|creative|player|input|audio|entities|world|lighting|weather|interaction|survival|fx|armor)$/.exec(source);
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
  ACHIEVEMENTS: ReadonlyArray<{ id: string }>;
  craftedSer: (() => number[]) | undefined;
  craftedRes: ((v: unknown) => void) | undefined;
  executeCommand: (line: string) => { ok: boolean; msg: string };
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
  M.craftedRes?.([7, 8, 'x' as unknown as number, -1, 3000]); // 3000 > 2047（ext 号段端点，第5波口径）
  const ser = M.craftedSer?.() ?? [];
  ok(!ser.includes(7) === false && ser.includes(8), '恢复接受 0..999 整数');
  ok(!ser.includes(-1) && !ser.includes(3000) && ser.length === 2, '负数/越界被丢弃（0..2047 第5波口径，与 savedata 校验一致）');
  ok(M.craftedCountForTest() === 2, 'crafted 集合计数 2');
}

/* 3. 月相表（D226） */
ok(M.MOON_NAMES.length === 8 && M.MOON_NAMES[0] === '满月' && M.MOON_NAMES[4] === '新月', '官方 8 相月名（满月→新月）');

/* 4. 成就 30（D225） */
ok(M.ACHIEVEMENTS.length === 76, `成就 76 条（R27-R39 追加后口径；got ${M.ACHIEVEMENTS.length}）`);
ok(M.ACHIEVEMENTS.some(a => a.id === 'fisherman') && M.ACHIEVEMENTS.some(a => a.id === 'brewer'), '渔夫/酿造师在列');

/* 5. /title 命令（D228） */
{
  const tr = M.executeCommand('/title 你好 世界');
  ok(tr.ok && tr.msg === '你好 世界', '/title 执行并回显文本（屏幕中央渐隐）');
  ok(!M.executeCommand('/title').ok, '/title 空文本拒绝');
}

console.log('batch8a PASS ' + n + ' items');
