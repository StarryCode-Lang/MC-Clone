/* 契约测试：R6-C 袭击系统（D175–180）—— node 直跑：node test/contracts/batch6c.ts
 *
 * 覆盖（官方口径 minecraft.wiki/w/Raid、/w/Bad_Omen、/w/Hero_of_the_Village，2026-11 对拍近似）：
 *   1. 波次构成 raidWaveComposition：level 1 第 1 波 = 3 掠夺者、无女巫；level 2 第 2 波 =
 *      4 掠夺者 + 1 女巫；level 5 第 3 波 = 7+1；女巫门禁（level < 2 永无女巫、第 1 波无女巫）
 *   2. 总波数 raidWaveCount = 1 + level（钳 1..5；越界入参收敛）
 *   3. inRaidArea 半径边界（triggerRadius 48 / failRadius 64 传入）
 *   4. 村庄英雄折扣 heroDiscount：I 级 30%、每多一级 +6.25%、封顶 55%、负值 0；romanLevel I–V 与钳制
 *   5. D181 tradePrice 折扣：显式参数 0.2 → 8 折；setTradeDiscount 注入 → pricedTrade
 *      连带生效；无折扣时零回归（旧两参调用语义不变）；价格下限 1
 *   6. RAID 常量哨兵（heroSeconds 2400 / badOmenSeconds 6000 / maxLevel 5）
 *
 * 运行方式说明（自打包）：mobrules 只依赖 blocks；trading 走既有契约同款叶子桩
 * （inventory/input/player/savedata/creative/audio），config 真实加载。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'batch6c_entry.ts');
writeFileSync(entryPath, `
import { RAID, raidWaveComposition, raidWaveCount, inRaidArea, heroDiscount, romanLevel } from '../../src/mobrules';
import { tradePrice, setTradeDiscount, pricedTrade } from '../../src/trading';
export { RAID, raidWaveComposition, raidWaveCount, inRaidArea, heroDiscount, romanLevel, tradePrice, setTradeDiscount, pricedTrade };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

const STUB_SOURCE: Record<string, string> = {
  inventory: 'export const slots = [];\nexport function updateHotbar() {}\nexport function updateHeld() {}\n',
  input: 'export function _setMouseL() {}\nexport function _setMouseR() {}\nexport function releaseGameInput() {}\n',
  player: 'export const keys = {};\n',
  savedata: 'export function markSaveDirty() {}\n',
  creative: 'export function iconFor() { return { width: 16, height: 16 }; }\nexport function showToast() {}\n',
  audio: 'export function playNoise() {}\n',
};
const leafStubs = {
  name: 'batch6c-leaf-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/')) return null;
    const m = /^\.\/(inventory|input|player|savedata|creative|audio)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { batch6c_contracts: entryPath },
  platform: 'node',
  plugins: [leafStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'batch6c_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as {
  RAID: { triggerRadius: number; interWaveSeconds: number; waveBase: number; witchFromLevel: number;
    heroSeconds: number; heroDiscountPerLevel: number; maxLevel: number; badOmenSeconds: number };
  raidWaveComposition: (level: number, wave: number) => string[];
  raidWaveCount: (level: number) => number;
  inRaidArea: (px: number, pz: number, cx: number, cz: number, r?: number) => boolean;
  heroDiscount: (level: number) => number;
  romanLevel: (level: number) => string;
  tradePrice: (base: number, demand: number, discount?: number) => number;
  setTradeDiscount: (d: number) => void;
  pricedTrade: (t: { give: { count: number }; give2?: unknown }, demand: number) => { give: { count: number } };
};

let n = 0;
const ok = (cond: unknown, msg: string) => { n++; if (!cond) throw new Error('FAIL #' + n + ': ' + msg); };
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

/* 1. 波次构成 */
{
  const w11 = M.raidWaveComposition(1, 1);
  ok(w11.length === 3 && w11.every(k => k === 'pillager'), 'level 1 第 1 波 = 3 掠夺者、无女巫');
  const w12 = M.raidWaveComposition(1, 2);
  ok(w12.length === 4 && w12.every(k => k === 'pillager'), 'level 1 第 2 波 = 4 掠夺者（level < 2 无女巫）');
  const w22 = M.raidWaveComposition(2, 2);
  ok(w22.filter(k => k === 'pillager').length === 5 && w22.filter(k => k === 'witch').length === 1, 'level 2 第 2 波 = 5 掠夺者 + 1 女巫');
  ok(M.raidWaveComposition(2, 1).every(k => k === 'pillager'), '第 1 波无女巫（官方女巫自第 2 波起）');
  const w53 = M.raidWaveComposition(5, 3);
  ok(w53.filter(k => k === 'pillager').length === 8 && w53.filter(k => k === 'witch').length === 1, 'level 5 第 3 波 = 8 掠夺者 + 1 女巫');
  ok(M.raidWaveComposition(9, 1).length === 7, 'level 越界钳到 5（9 第 1 波 → 3+4 = 7 掠夺者）');
}

/* 2. 总波数 */
ok(M.raidWaveCount(1) === 2, 'level 1 → 2 波');
ok(M.raidWaveCount(5) === 6, 'level 5 → 6 波');
ok(M.raidWaveCount(9) === 6, 'level 越界钳到 5 → 6 波');
ok(M.raidWaveCount(0) === 2, 'level 0 收敛到 1 → 2 波');

/* 3. inRaidArea */
ok(M.inRaidArea(48, 0, 0, 0), '半径边界内（48 = triggerRadius）');
ok(!M.inRaidArea(49, 0, 0, 0), '半径边界外');
ok(M.inRaidArea(64, 0, 0, 0, 64) && !M.inRaidArea(65, 0, 0, 0, 64), 'failRadius 64 传入生效');

/* 4. 折扣与罗马数字 */
ok(M.heroDiscount(0) === 0, '等级 0 → 无折扣');
ok(near(M.heroDiscount(1), 0.3), '等级 1 → 30%（官方）');
ok(near(M.heroDiscount(3), 0.425), '等级 3 → 42.5%');
ok(near(M.heroDiscount(4), 0.4875), '等级 4 → 48.75%');
ok(near(M.heroDiscount(5), 0.55), '等级 5 → 55%（封顶）');
ok(near(M.heroDiscount(9), 0.55), '等级越界封顶 55%');
ok(M.heroDiscount(-1) === 0, '负等级 → 0');
ok(M.romanLevel(1) === 'I' && M.romanLevel(5) === 'V', 'romanLevel I..V');
ok(M.romanLevel(9) === 'V' && M.romanLevel(0) === 'I', 'romanLevel 越界钳制');

/* 5. tradePrice 折扣（D181） */
ok(M.tradePrice(50, 0, 0) === 50, '无折扣零回归（50 → 50；上界 = 绿宝石堆叠 64，旧口径不变）');
ok(M.tradePrice(50, 0, 0.2) === 40, '折扣 20%（50 → 40）');
ok(M.tradePrice(3, 0, 0.9) === 1, '价格下限 1（3 × 0.1 → 1）');
ok(M.tradePrice(20, 2) === 22, '需求浮动保持（20 demand 2 → 22，官方 0.05 乘数）');
ok(M.tradePrice(20, 2, 0.2) === 18, '需求 + 折扣叠加（floor(20 × 1.1) − floor(20 × 0.2) = 18，官方加法口径）');
{
  M.setTradeDiscount(0.2);
  ok(M.tradePrice(50, 0) === 40, 'setTradeDiscount 注入生效');
  const t = { give: { count: 50 } };
  ok(M.pricedTrade(t as never, 0).give.count === 40, 'pricedTrade 连带折扣（50 → 40）');
  M.setTradeDiscount(0);
  ok(M.tradePrice(50, 0) === 50, '复位后零回归');
}

/* 6. RAID 常量哨兵 */
ok(M.RAID.heroSeconds === 2400, '村庄英雄 40 分钟（官方）');
ok(M.RAID.badOmenSeconds === 6000, '不祥之兆 100 分钟（官方近似）');
ok(M.RAID.maxLevel === 5, '等级上限 V（官方 I–V）');
ok(M.RAID.triggerRadius === 48 && M.RAID.failRadius === 64, '触发/失败半径');
ok(M.RAID.waveBase === 3 && M.RAID.witchFromLevel === 2, '波次规模常量');

console.log('batch6c PASS ' + n + ' items');
