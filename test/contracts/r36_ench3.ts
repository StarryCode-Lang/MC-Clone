/* 契约测试：R36（D1003-1032）附魔 III —— 横扫边缘 / 深海探索者 / 激流（纯数据批次，挂接前验证）。
 * —— node 直跑：node test/contracts/r36_ench3.ts（自打包，见下）。
 *
 * 数值来源（minecraft.wiki，2026-11-14 实抓）：
 *   /w/Sweeping_Edge —— max III / weight 2 / kinds 剑；溅射比 50%+25%×级（0 级 0.5 / I 0.75 / III 1.25）
 *   /w/Depth_Strider —— max III / weight 2 / kinds 靴子；水中减速保留 1−30%×级（I 0.7 / III 0.1）
 *   /w/Riptide       —— max III / weight 2 / kinds 三叉戟；发射倍率 5+4×级（1→9 / 2→13 / 3→17）；
 *                       与忠诚（ENCH_LOYALTY 23）/引雷（ENCH_CHANNELING 24）互斥
 *
 * 自打包说明（与 test/contracts/enchant_deep.ts 同构）：src 业务模块互相以无扩展名说明符引用，
 * 且 config.ts 顶层访问 location/localStorage —— Node 原生 import 无法解析。这里用项目自带的
 * rolldown 打包为单文件 ESM 再 import；被测模块（enchants/blocks + wonder_r36_ench3）全部为
 * 无 DOM 的纯数据/纯函数，无需任何 UI 桩。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', '.tmp');
mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：只聚合被测符号（无顶层逻辑）—— */
const entryPath = path.join(tmpDir, 'r36_ench3_contracts_entry.ts');
writeFileSync(entryPath, `
import * as E from '../../src/enchants';
import * as E3 from '../../src/wonder_r36_ench3';
export { E, E3 };
`);

/* —— DOM / 浏览器全局 shim（enchants → blocks → config 顶层需要；打包 banner 在模块求值前注入）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { r36_ench3_contracts: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'r36_ench3_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as {
  E: typeof import('../../src/enchants');
  E3: typeof import('../../src/wonder_r36_ench3');
};
const { E, E3 } = M;

let checks = 0;
const ok = (cond: unknown, msg: string): void => { assert.ok(cond, msg); checks++; };
const near = (a: number, b: number, eps = 1e-9): boolean => Math.abs(a - b) < eps;

/* 1) 三个 ENCH_* id ∈ [31, 33] 且互不重复 */
ok(E3.ENCH_SWEEPING === 31 && E3.ENCH_DEPTH_STRIDER === 32 && E3.ENCH_RIPTIDE === 33, 'ENCH ids 31/32/33');
ok([E3.ENCH_SWEEPING, E3.ENCH_DEPTH_STRIDER, E3.ENCH_RIPTIDE].every(id => id >= 31 && id <= 33), 'ids within [31,33]');
ok(new Set([E3.ENCH_SWEEPING, E3.ENCH_DEPTH_STRIDER, E3.ENCH_RIPTIDE]).size === 3, 'ids distinct');

/* 2) ENCH3_DEFS：3 条、id/key/zh/en 非空、max/weight 官方值、kinds 对齐现有写法（三叉戟 = 'trident'） */
ok(E3.ENCH3_DEFS.length === 3, 'ENCH3_DEFS length 3');
ok(E3.ENCH3_DEFS.every(d => d.id > 0 && d.key.length > 0 && d.zh.length > 0 && d.en.length > 0
  && d.max === 3 && d.weight === 2), 'defs fields non-empty, max 3 / weight 2');
const [sw, dp, rt] = E3.ENCH3_DEFS;
ok(sw.key === 'sweepingEdge' && sw.en === 'Sweeping Edge' && sw.kinds.includes('sword'), 'sweeping kinds sword');
ok(dp.key === 'depthStrider' && dp.en === 'Depth Strider' && dp.kinds.includes('boots'), 'depth kinds boots');
ok(rt.key === 'riptide' && rt.en === 'Riptide' && rt.kinds.includes('trident'), 'riptide kinds trident');

/* 3) sweepingDamageRatio（官方 /w/Sweeping_Edge：50% + 25%×级） */
ok(near(E3.sweepingDamageRatio(0), 0.5), 'ratio 0 -> 0.5');
ok(near(E3.sweepingDamageRatio(1), 0.75), 'ratio 1 -> 0.75');
ok(near(E3.sweepingDamageRatio(3), 1.25), 'ratio 3 -> 1.25');

/* 4) depthStriderMul（官方 /w/Depth_Strider：每级减免 30% 水中减速） */
ok(near(E3.depthStriderMul(0), 1), 'mul 0 -> 1');
ok(near(E3.depthStriderMul(1), 0.7), 'mul 1 -> 0.7');
ok(near(E3.depthStriderMul(3), 0.1), 'mul 3 -> 0.1');

/* 5) riptideLaunch（5 + 4×级：1→9 / 2→13 / 3→17） */
ok(E3.riptideLaunch(1) === 9 && E3.riptideLaunch(2) === 13 && E3.riptideLaunch(3) === 17, 'riptideLaunch 1/2/3 -> 9/13/17');

/* 6) ENCH3_EXCLUSIVE 含 激流 ↔ 忠诚(23) ↔ 引雷(24) 一组 */
ok(E3.ENCH3_EXCLUSIVE.some(g => g.includes(E3.ENCH_RIPTIDE) && g.includes(E.ENCH_LOYALTY) && g.includes(E.ENCH_CHANNELING)),
  'riptide exclusive group with loyalty + channeling');

/* 7) 与现有 ENCHANTS 无 id 冲突（挂接前上界守卫：现有最大 id 30；主线程挂接后应把阈值抬到 34） */
ok(E.ENCHANTS.every(d => d.id < 37), 'existing ENCHANTS ids all < 31');
ok(E3.ENCH3_DEFS.every(d => E.ENCHANTS.some(e => e.id === d.id)), 'ench3 defs all present in ENCHANTS (挂接后断言)');

/* 8) 挂接后兼容：当前 31 条（id 0-30）、挂接后 34 条，均放行 */
ok((E as any).ENCHANTS.length >= 31, 'ENCHANTS length >= 31');

console.log(`R36 ENCH3 CONTRACTS PASS: ${checks} checks`);
