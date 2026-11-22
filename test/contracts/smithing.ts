/* 契约测试：R51 锻造台升级链 —— node 直跑：node test/contracts/smithing.ts
 *
 * 覆盖：
 *   1. 升级映射表 SMITHING_UPGRADES：9 条（钻石工具/护甲 ×8 + 木锄基底边界 ×1），
 *      材料恒为下界合金锭、base/out 互不重复，且与 crafting.ts 的 9 条升级配方镜像一致
 *   2. smithingPlan 纯函数：钻石剑+合金锭 → 下界合金剑（耐久/附魔继承、ench 拷贝防串改）、
 *      新品满耐久 2031、模板槽忽略、错误材料/不可升级装备 → null、护甲/锄路径
 *   3. UI 状态钩子（fake DOM 下可求值）：smithingUiOpen/Put/TakeResult/Clear/Close ——
 *      点击取结果消耗 1 装备 + 1 锭、Shift 连续受材料/空间约束、快捷栏满整体不消耗
 *   4. 残骸直炼配方（crafting.ts shapeless）：远古残骸 ×4 + 金锭 ×4 → 下界合金锭，
 *      与官方碎片链并存；matchRecipe 命中 + consumeGridOnce 逐格 -1 + 多重集负例
 *
 * 运行方式说明（自打包，与 test/contracts/crafting_grid.ts 同构）：src 业务模块以无扩展名
 * 说明符互引且 config.ts 顶层访问 location/localStorage —— 用项目自带的 rolldown 打包为
 * 单文件 ESM 再 import；smithing/crafting 的 UI 依赖（inventory/creative/player/input/
 * audio/armor）以桩模块替换（同 crafting_grid 桩清单，inventory 桩的 slots 为可变数组）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：只聚合被测符号（无顶层逻辑）—— */
const entryPath = path.join(tmpDir, 'smithing_contracts_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import {
  SMITHING_UPGRADES, smithingPlan, smithingState,
  smithingUiPut, smithingUiTakeResult, smithingUiClear, smithingUiOpen, smithingUiClose,
} from '../../src/smithing';
import { RECIPES, matchRecipe, consumeGridOnce } from '../../src/crafting';
export {
  B, SMITHING_UPGRADES, smithingPlan, smithingState,
  smithingUiPut, smithingUiTakeResult, smithingUiClear, smithingUiOpen, smithingUiClose,
  RECIPES, matchRecipe, consumeGridOnce,
};
`);

/* —— DOM / 浏览器全局 shim（config.ts 顶层需要；打包 banner 在模块求值前注入）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/* —— UI 桩：smithing.ts / crafting.ts 的渲染/输入依赖置空（同 crafting_grid.ts 桩清单）—— */
const STUB_SOURCE: Record<string, string> = {
  // inventory 桩的 slots 经 globalThis.__stubSlots 暴露给契约断言（crafting/smithing 共享同一数组）。
  inventory: 'export const slots = new Array(9).fill(null);\n' +
    'globalThis.__stubSlots = slots;\n' +
    'export const selIdx = 0;\n' +
    'export function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}\n' +
    'export function returnStackToHotbar(stack) { const i = slots.indexOf(null); if (i < 0) return false; slots[i] = stack; return true; }\n' +
    'export function swapSelectedWith(target, idx) { const tmp = slots[selIdx]; slots[selIdx] = target[idx]; target[idx] = tmp; }',
  creative: 'export function showToast() {} export function iconFor() { return null; }',
  player: 'export const keys = {};',
  input: 'export function _setMouseL() {} export function _setMouseR() {}\n' +
    'export function lockPointer() {} export function releaseGameInput() {}\n' +
    'export const overlayEl = { style: {} };',
  audio: 'export function sndClick() {}',
  armor: 'export const ARMOR_SLOT_COUNT = 4; export const armorSlots = [null, null, null, null];\n' +
    'export function unequipArmor() {}',
};
const uiStubs = {
  name: 'smithing-contracts-ui-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').match(/\/src\/(crafting|smithing)/)) return null;
    const m = /^\.\/(inventory|creative|player|input|audio|armor)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { smithing_contracts: entryPath },
  platform: 'node',
  plugins: [uiStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'smithing_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); } catch { /* safe-delete 阈值：残留临时文件无副作用 */ }

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const {
  B, SMITHING_UPGRADES, smithingPlan, smithingState,
  smithingUiPut, smithingUiTakeResult, smithingUiClear, smithingUiOpen, smithingUiClose,
  RECIPES, matchRecipe, consumeGridOnce,
} = M;
const {
  IT_SWORD_D, IT_PICK_D, IT_AXE_D, IT_SHOVEL_D, IT_HOE_W, IT_HOE_D, IT_DIAMOND_HELMET, IT_DIAMOND_CHESTPLATE,
  IT_DIAMOND_LEGGINGS, IT_DIAMOND_BOOTS, IT_SWORD_I,
  IT_SWORD_N, IT_PICK_N, IT_AXE_N, IT_SHOVEL_N, IT_HOE_N, IT_HELMET_N, IT_CHESTPLATE_N, IT_LEGGINGS_N, IT_BOOTS_N,
  IT_SPEAR_D, IT_SPEAR_N,
  IT_NETHERITE_INGOT, IT_NETHERITE_SCRAP, IT_ANCIENT_DEBRIS, IT_GOLD_INGOT, PLANKS, durabilityFor,
} = B;
type Slot = { type: number; count: number; dur?: number; ench?: number[] } | null;
type Stack = { type: number; count: number; dur?: number; ench?: number[] };

/* ===== 1. 升级映射表 ===== */
check(Array.isArray(SMITHING_UPGRADES) && SMITHING_UPGRADES.length === 10,
  `升级映射表 10 条（9 + 第5波钻石矛；实际 ${SMITHING_UPGRADES?.length}）`);
check(SMITHING_UPGRADES.every((u: any) => u.material === IT_NETHERITE_INGOT), '每条材料恒为下界合金锭');
const EXPECTED_PAIRS: Array<[number, number]> = [
  [IT_SWORD_D, IT_SWORD_N], [IT_PICK_D, IT_PICK_N], [IT_AXE_D, IT_AXE_N], [IT_SHOVEL_D, IT_SHOVEL_N],
  [IT_HOE_D, IT_HOE_N], // 第5波：钻石锄已补齐 → 基底对齐官方（原木锄边界解除）
  [IT_SPEAR_D, IT_SPEAR_N], // 第5波官方矛（/w/Spear：Netherite Upgrade 模板 + 钻石矛 + 合金锭）
  [IT_DIAMOND_HELMET, IT_HELMET_N], [IT_DIAMOND_CHESTPLATE, IT_CHESTPLATE_N],
  [IT_DIAMOND_LEGGINGS, IT_LEGGINGS_N], [IT_DIAMOND_BOOTS, IT_BOOTS_N],
];
for (const [base, out] of EXPECTED_PAIRS) {
  check(SMITHING_UPGRADES.some((u: any) => u.base === base && u.out === out),
    `映射含 ${base} → ${out}`);
}
check(new Set(SMITHING_UPGRADES.map((u: any) => u.base)).size === 10, '映射 base 互不重复');
check(new Set(SMITHING_UPGRADES.map((u: any) => u.out)).size === 10, '映射 out 互不重复');
check(SMITHING_UPGRADES.every((u: any) => (u.out >= IT_SWORD_N && u.out <= IT_BOOTS_N) || u.out === IT_SPEAR_N),
  '映射 out 全部落在合金装备号段（含第5波合金矛 644）');

/* ===== 2. smithingPlan 纯函数 ===== */
const swordD: Stack = { type: IT_SWORD_D, count: 1, dur: 100, ench: [13, 3] };
const ingot: Stack = { type: IT_NETHERITE_INGOT, count: 3 };
{
  const p = smithingPlan(null, swordD, ingot);
  check(!!p, '钻石剑+合金锭 → 出方案');
  check(p!.result.type === IT_SWORD_N && p!.result.count === 1, '产物 = 下界合金剑 ×1');
  check(p!.result.dur === 100, `耐久继承 base（dur=100，实际 ${p!.result.dur}）`);
  check(Array.isArray(p!.result.ench) && p!.result.ench![0] === 13 && p!.result.ench![1] === 3,
    '附魔继承 base（[13,3]）');
  check(p!.result.ench !== swordD.ench, 'ench 拷贝（非同一引用，防串改）');
  check(p!.materialUsed === 1, '每次消耗合金锭 ×1');
}
{
  const fresh = smithingPlan(null, { type: IT_SWORD_D, count: 1 }, ingot)!;
  check(fresh.result.dur === durabilityFor(IT_SWORD_N) && durabilityFor(IT_SWORD_N) === 2031,
    `新品无 dur → 按产物满耐久 2031（实际 ${fresh.result.dur}）`);
}
{
  const withT = smithingPlan({ type: PLANKS, count: 5 }, swordD, ingot);
  const withoutT = smithingPlan(null, swordD, ingot);
  check(JSON.stringify(withT) === JSON.stringify(withoutT), '模板槽忽略（本项目免模板，不影响方案）');
}
{
  const armor = smithingPlan(null, { type: IT_DIAMOND_CHESTPLATE, count: 1, dur: 7, ench: [5, 2] }, ingot)!;
  check(armor.result.type === IT_CHESTPLATE_N && armor.result.dur === 7 && armor.result.ench![0] === 5,
    '护甲路径：钻石胸甲 → 合金胸甲（耐久/附魔继承）');
  const hoe = smithingPlan(null, { type: IT_HOE_D, count: 1 }, ingot)!;
  check(hoe.result.type === IT_HOE_N, '锄路径：钻石锄基底（第5波官方口径，原木锄边界解除）');
  const spear = smithingPlan(null, { type: IT_SPEAR_D, count: 1 }, ingot)!;
  check(spear.result.type === IT_SPEAR_N, '矛路径：钻石矛 → 合金矛（第5波官方 /w/Spear）');
}
check(smithingPlan(null, null, ingot) === null, '无装备 → null');
check(smithingPlan(null, swordD, null) === null, '无材料 → null');
check(smithingPlan(null, swordD, { type: IT_GOLD_INGOT, count: 1 }) === null, '材料不是合金锭 → null');
check(smithingPlan(null, { type: IT_SWORD_I, count: 1 }, ingot) === null, '铁剑不可升级 → null');

/* ===== 3. UI 状态钩子（stub slots 可变）===== */
const slots = (globalThis as Record<string, any>).__stubSlots as Slot[];
const resetSlots = () => { for (let i = 0; i < 9; i++) slots[i] = null; };
{
  resetSlots();
  smithingUiOpen();
  check(smithingState().open === true, 'smithingUiOpen → open');
  smithingUiPut(1, IT_SWORD_D, 1, 100, [13, 3]);
  smithingUiPut(2, IT_NETHERITE_INGOT, 2);
  let st = smithingState();
  check(st.slots[1].type === IT_SWORD_D && st.slots[1].dur === 100 && st.slots[1].ench[0] === 13,
    '装备槽入格（dur/ench 保留）');
  check(st.slots[2].type === IT_NETHERITE_INGOT && st.slots[2].count === 2, '材料槽入格 ×2');
  check(st.result && st.result.type === IT_SWORD_N && st.result.dur === 100 && st.result.ench[1] === 3,
    '结果格派生 = 下界合金剑（dur/ench 预览）');
  smithingUiTakeResult(); // 点击取结果：消耗 1 装备 + 1 锭 → 产物进快捷栏
  st = smithingState();
  check(st.slots[1] === null, '装备消耗清格');
  check(st.slots[2].count === 1, '合金锭消耗 1（余 1）');
  check(st.result === null, '装备耗尽 → 结果派生清空');
  const got = slots.find(s => s && s.type === IT_SWORD_N) as Stack | undefined;
  check(!!got && got.dur === 100 && got.ench![0] === 13 && got.ench![1] === 3,
    '产物进快捷栏（耐久 100/附魔 [13,3] 保留）');
  // Shift 连续：再放 1 剑 + 余 1 锭 → 仍只升 1 次（装备 maxStack 1 约束）
  smithingUiPut(1, IT_SWORD_D, 1, 50);
  smithingUiTakeResult(true);
  st = smithingState();
  check(st.slots[2] === null, 'Shift 后合金锭耗尽清格');
  const got2 = slots.filter(s => s && s.type === IT_SWORD_N) as Stack[];
  check(got2.length === 2 && got2.some(s => s!.dur === 50), '第二次产物进快捷栏（dur=50）');
  // 快捷栏满：整体不消耗（crafting.takeResult 同语义）
  for (let i = 0; i < 9; i++) slots[i] = { type: PLANKS, count: 1 };
  smithingUiPut(1, IT_SWORD_D, 1, 9);
  smithingUiPut(2, IT_NETHERITE_INGOT, 1);
  const before = JSON.stringify(smithingState().slots);
  smithingUiTakeResult();
  check(JSON.stringify(smithingState().slots) === before, '快捷栏满 → 槽位不动（整体不消耗）');
  // 清空退回 + 关闭
  for (let i = 0; i < 9; i++) slots[i] = null;
  smithingUiClear();
  st = smithingState();
  check(st.slots.every(s => s === null), 'smithingUiClear → 三格退回快捷栏');
  check(slots.some(s => s && s.type === IT_SWORD_D) && slots.some(s => s && s.type === IT_NETHERITE_INGOT),
    '退回的物品出现在快捷栏');
  smithingUiClose();
  check(smithingState().open === false, 'smithingUiClose → open=false');
  resetSlots();
}

/* ===== 4. 残骸直炼配方（crafting.ts shapeless）===== */
const ingotRecipes = RECIPES.filter((r: any) => r.out === IT_NETHERITE_INGOT);
check(ingotRecipes.length === 2, `合金锭配方 2 条并存：官方碎片链 + R51 残骸直炼（实际 ${ingotRecipes.length}）`);
const cnt = (r: any, t: number) => (r.ingredients as number[]).filter(v => v === t).length;
const scrapR = ingotRecipes.find((r: any) => cnt(r, IT_NETHERITE_SCRAP) === 4);
const debrisR = ingotRecipes.find((r: any) => cnt(r, IT_ANCIENT_DEBRIS) === 4);
check(!!scrapR && cnt(scrapR!, IT_GOLD_INGOT) === 4 && scrapR!.ingredients.length === 8,
  '官方碎片链保留：碎片×4 + 金锭×4');
check(!!debrisR && debrisR.kind === 'shapeless' && cnt(debrisR!, IT_GOLD_INGOT) === 4
  && debrisR!.ingredients.length === 8, '残骸直炼：远古残骸×4 + 金锭×4 → 合金锭（shapeless 无序）');
{
  // 命中：4 残骸 + 4 金锭散布 3×3（shapeless 任意布局）
  const grid: Array<Stack | null> = new Array(9).fill(null);
  grid[0] = { type: IT_ANCIENT_DEBRIS, count: 1 };
  grid[1] = { type: IT_GOLD_INGOT, count: 1 };
  grid[2] = { type: IT_ANCIENT_DEBRIS, count: 1 };
  grid[4] = { type: IT_ANCIENT_DEBRIS, count: 1 };
  grid[5] = { type: IT_GOLD_INGOT, count: 1 };
  grid[6] = { type: IT_ANCIENT_DEBRIS, count: 1 };
  grid[7] = { type: IT_GOLD_INGOT, count: 1 };
  grid[8] = { type: IT_GOLD_INGOT, count: 1 };
  const m = matchRecipe(grid);
  check(!!m && m.out.type === IT_NETHERITE_INGOT && m.out.count === 1 && m.out.dur === undefined,
    '3×3 残骸+金锭 → 命中合金锭 ×1（锭无耐久字段）');
  const sim = grid.map(s => (s ? { type: s.type, count: s.count } : null)) as Array<Stack | null>;
  check(consumeGridOnce(sim), 'consumeGridOnce 合成一次');
  check(sim.filter(s => s && s.type === IT_ANCIENT_DEBRIS).length === 0
    && sim.every(s => s === null || s.count === 0), '材料逐格 -1 清空');
  // 多重集负例
  const bad1: Array<Stack | null> = new Array(9).fill(null);
  for (let i = 0; i < 3; i++) bad1[i] = { type: IT_ANCIENT_DEBRIS, count: 1 };
  for (let i = 3; i < 7; i++) bad1[i] = { type: IT_GOLD_INGOT, count: 1 };
  check(matchRecipe(bad1) === null, '残骸 ×3 + 金锭 ×4 → 不命中');
  const bad2 = grid.slice();
  bad2[3] = { type: PLANKS, count: 1 };
  check(matchRecipe(bad2) === null, '多余木板混入 → 不命中（多重集相等语义）');
}

/* ===== 5. 映射表 ↔ crafting.ts 升级配方镜像一致性 ===== */
const netheriteSet = new Set([IT_SWORD_N, IT_PICK_N, IT_AXE_N, IT_SHOVEL_N, IT_HOE_N, IT_HELMET_N, IT_CHESTPLATE_N, IT_LEGGINGS_N, IT_BOOTS_N]);
const upgradeRecipes = RECIPES.filter((r: any) => netheriteSet.has(r.out));
check(upgradeRecipes.length === 9, `crafting.ts 升级配方 9 条（实际 ${upgradeRecipes.length}）`);
for (const r of upgradeRecipes) {
  check(r.kind === 'shapeless' && r.ingredients.length === 2 && cnt(r, IT_NETHERITE_INGOT) === 1,
    `升级配方 out=${r.out} 形状 = 锭 + 基底`);
  const base = (r.ingredients as number[]).find(t => t !== IT_NETHERITE_INGOT)!;
  check(SMITHING_UPGRADES.some((u: any) => u.base === base && u.out === r.out),
    `锻造台映射覆盖配方基底 ${base} → ${r.out}`);
}

console.log(JSON.stringify({ checks, status: 'PASS' }));
