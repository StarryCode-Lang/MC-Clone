/* 契约测试：蜜脾自然获取（蜂巢剪取）+ 堆肥桶漏斗自动化 —— node 直跑：node test/contracts/honey_compost.ts
 *
 * 官方依据（minecraft.wiki，2026-11-22）：
 *   /w/Beehive —— 蜜 level 5 的蜂巢/蜂箱用剪刀：获得 3 蜜脾、蜜位归 0、剪刀 −1 耐久；未满不可剪。
 *   /w/Composter —— 7 层堆肥；每件物品按成功率推进一层；满 7 层可被下方漏斗抽出 1 骨粉并清零；
 *     漏斗向堆肥桶输入可堆肥物（满层/不可堆肥拒收）。
 *
 * 运行方式（自打包，同 anvil_grindstone.ts / r71_r72.ts）：
 *   分两段——A 段真实打包 hopper.ts（世界/箱子/熔炉/发射器/fx/存档以桩替换，blocks+agri_rules
 *   真实），运行时断言堆肥桶的漏斗输入/抽出行为；B 段对 interaction.ts 做源码结构断言——该模块
 *   依赖 85 个 DOM/UI 模块，无既有运行时桩集，故用「分支文本 + 关键调用」守卫剪蜜脾接线
 *   （数量 3 / 耐久 −1 / 未满不动），成本远低于构造完整 interaction 运行时。
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* —— 浏览器全局 shim（config.ts 顶层需要；blocks.ts 经 config 间接求值）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {},
  classList: { add() {}, remove() {}, toggle() {} }, style: {}, dataset: {}, setAttribute() {},
  getContext: () => null, width: 0, height: 0, textContent: '', title: '', parentNode: null, innerHTML: '' });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null, body: { appendChild() {} } };
`;

async function bundle(name: string, entrySource: string, stubs: Record<string, string>, stubMatch: RegExp) {
  const entryPath = path.join(tmpDir, name + '_entry.ts');
  writeFileSync(entryPath, entrySource);
  const leafStubs = {
    name: name + '-leaf-stubs',
    resolveId(source: string, importer: string | undefined) {
      if (!importer) return null;
      const imp = importer.replace(/\\/g, '/');
      if (!imp.includes('/src/') && !imp.includes(name + '_entry')) return null;
      const m = stubMatch.exec(source.replace(/^\.\//, ''));
      return m ? 'stub:' + m[2] : null;
    },
    load(id: string) {
      return id.startsWith('stub:') ? stubs[id.slice(5)] : null;
    },
  };
  const { rolldown } = await import('rolldown');
  const built = await rolldown({
    input: { [name]: entryPath },
    platform: 'node',
    plugins: [leafStubs as never],
    transform: { typescript: { onlyRemoveTypeImports: true } },
  });
  const gen = await built.generate({ format: 'esm', banner: BANNER });
  await built.close();
  const bundlePath = path.join(tmpDir, name + '.mjs');
  writeFileSync(bundlePath, gen.output[0].code);
  const M = await import(pathToFileURL(bundlePath).href) as Record<string, unknown>;
  try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }
  return M;
}

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

/* ==================== A 段：堆肥桶 ⇄ 漏斗（真实 hopper.ts） ==================== */
const A = await bundle('honey_compost_hopper', `
import { registerHopper, deleteHopperRecord, updateHoppers, hopperSlotsForTest } from '../../src/hopper';
import { HOPPER, STATION_COMPOSTER, IT_WHEAT, IT_STICK, IT_BONE_MEAL, composterOfLevel, composterLevelOf, isComposter } from '../../src/blocks';
import { getBlock, setBlock } from './world';
import { COMPOST_LEVELS, compostChanceOf } from '../../src/agri_rules';
const realRandom = Math.random;
export function setRandom(v: number | null) { Math.random = v === null ? realRandom : () => v; }
export function resetHoppers() { }
export { registerHopper, deleteHopperRecord, updateHoppers, hopperSlotsForTest,
  HOPPER, STATION_COMPOSTER, IT_WHEAT, IT_STICK, IT_BONE_MEAL,
  composterOfLevel, composterLevelOf, isComposter, getBlock, setBlock, COMPOST_LEVELS, compostChanceOf };
`, {
  world: `const store = new Map();
const k = (x, y, z) => x + ',' + y + ',' + z;
export function getBlock(x, y, z) { return store.get(k(x, y, z)) ?? 0; }
export function setBlock(x, y, z, t) { store.set(k(x, y, z), t); }
export function worldReset() { store.clear(); }`,
  savedata: `export function serializeHoppers() { return []; }
export function deserializeHoppers() { return new Map(); }
export function markSaveDirty() {}`,
  chest: `export const chestContents = new Map();
export function getChest() { return []; }`,
  furnace: `export const furnaceState = new Map();
export function isSmeltable() { return false; }
export function isFuel() { return false; }`,
  dispenser: `export const dispenserState = new Map();`,
  fx: `export function consumeDropsInCell() { return []; }
export function spawnDrop() {}`,
}, /^(\.\.\/\.\.\/)?\.?\/?(world|savedata|chest|furnace|dispenser|fx)$/);

const H = A as unknown as {
  registerHopper: (x: number, y: number, z: number, hitFy: number, lookX: number, lookZ: number) => void;
  updateHoppers: (dt: number) => void;
  hopperSlotsForTest: (x: number, y: number, z: number) => Array<{ type: number; count: number } | null>;
  setRandom: (v: number | null) => void;
  HOPPER: number; STATION_COMPOSTER: number; IT_WHEAT: number; IT_STICK: number; IT_BONE_MEAL: number;
  composterOfLevel: (lv: number) => number; composterLevelOf: (t: number) => number; isComposter: (t: number) => boolean;
  getBlock: (x: number, y: number, z: number) => number;
  setBlock: (x: number, y: number, z: number, t: number) => void;
  COMPOST_LEVELS: number; compostChanceOf: (t: number) => number | undefined;
};

/* —— 口径常量（与 interaction.ts 右键同表）—— */
check(H.COMPOST_LEVELS === 7, '堆肥层数 7（官方 Composter）');
check(H.compostChanceOf(H.IT_WHEAT) === 0.5, '小麦堆肥成功率 50%（agri_rules 表口径）');
check(H.isComposter(H.STATION_COMPOSTER) && H.composterLevelOf(H.composterOfLevel(7)) === 7,
  '堆肥桶等级编码 0-7 可读写（isComposter/composterLevelOf/composterOfLevel）');

const air = 0;
const HX = 5, HY = 64, HZ = 5;

/* 场景 1：上方满层堆肥桶 → 漏斗抽出 1 骨粉，桶回到 0 层 */
H.setBlock(HX, HY + 1, HZ, H.composterOfLevel(7));
H.setBlock(HX, HY, HZ, H.HOPPER);
H.registerHopper(HX, HY, HZ, 0, 1, 0); // 朝向 +x（不指向堆肥桶，避免同 tick 推回）
H.updateHoppers(0.4);
{
  const slots = H.hopperSlotsForTest(HX, HY, HZ);
  check(slots.some(s => s?.type === H.IT_BONE_MEAL && s.count === 1), '满层堆肥桶被漏斗抽出 1 骨粉');
  check(H.composterLevelOf(H.getBlock(HX, HY + 1, HZ)) === 0, '抽骨粉后堆肥桶清零（回到 0 层）');
}

/* 场景 2：上方未满堆肥桶 → 不产出骨粉、等级不变 */
H.setBlock(HX, HY + 1, HZ, H.composterOfLevel(3));
const before = H.hopperSlotsForTest(HX, HY, HZ).reduce((a, s) => a + (s?.count ?? 0), 0);
H.updateHoppers(0.4);
{
  const after = H.hopperSlotsForTest(HX, HY, HZ).reduce((a, s) => a + (s?.count ?? 0), 0);
  check(after === before, '未满层堆肥桶不被抽出（骨粉数量不变）');
  check(H.composterLevelOf(H.getBlock(HX, HY + 1, HZ)) === 3, '未满层堆肥桶等级不被动');
}

/* 场景 3：漏斗 → 朝向上方堆肥桶投料，消耗 1 件并按成功率升层（random=0 恒成功） */
H.setBlock(HX, HY, HZ, air);
H.setBlock(HX, HY + 1, HZ, air);
H.setBlock(HX, HY - 1, HZ, air);
H.setBlock(6, HY, HZ, H.HOPPER); // 6,64,5 朝 +x 指向 7,64,5 的堆肥桶
H.registerHopper(6, HY, HZ, 0, 1, 0);
{
  const slots = H.hopperSlotsForTest(6, HY, HZ);
  slots[0] = { type: H.IT_WHEAT, count: 2 };
}
H.setBlock(7, HY, HZ, H.composterOfLevel(0));
H.setRandom(0); // chance 0.5 → random 0 < 0.5 → 必升层（确定性口径）
H.updateHoppers(0.4);
H.setRandom(null);
{
  const slots = H.hopperSlotsForTest(6, HY, HZ);
  check(slots[0]?.count === 1, '漏斗向堆肥桶输入消耗 1 件（2 → 1）');
  check(H.composterLevelOf(H.getBlock(7, HY, HZ)) === 1, '成功判定下堆肥桶 0 → 1 层');
}

/* 场景 4：不可堆肥物品 → 拒收，物品留在漏斗、等级不变 */
{
  const slots = H.hopperSlotsForTest(6, HY, HZ);
  slots[0] = { type: H.IT_STICK, count: 1 };
}
H.setRandom(0);
H.updateHoppers(0.4);
H.setRandom(null);
{
  const slots = H.hopperSlotsForTest(6, HY, HZ);
  check(slots[0]?.type === H.IT_STICK && slots[0].count === 1, '不可堆肥物品不被漏斗插入（原样留在漏斗）');
  check(H.composterLevelOf(H.getBlock(7, HY, HZ)) === 1, '拒收不改堆肥桶等级');
}

/* 场景 5：满层堆肥桶 → 漏斗投料被拒（等下方/其他漏斗抽取） */
H.setBlock(7, HY, HZ, H.composterOfLevel(7));
{
  const slots = H.hopperSlotsForTest(6, HY, HZ);
  slots[0] = { type: H.IT_WHEAT, count: 1 };
}
H.setRandom(0);
H.updateHoppers(0.4);
H.setRandom(null);
{
  const slots = H.hopperSlotsForTest(6, HY, HZ);
  check(slots[0]?.type === H.IT_WHEAT && slots[0].count === 1, '满层堆肥桶不再接收投料');
  check(H.composterLevelOf(H.getBlock(7, HY, HZ)) === 7, '满层堆肥桶等级保持 7');
}

/* ==================== B 段：interaction.ts 剪蜜脾分支结构守卫 ==================== */
const interactionSrc = readFileSync(path.join(root, 'src', 'interaction.ts'), 'utf8');
const anchor = interactionSrc.indexOf("isBeehive(target.b) && it?.kind === 'shears'");
check(anchor >= 0, 'interaction.ts 存在蜂巢剪刀分支（it.kind === shears && isBeehive）');
const branch = anchor >= 0 ? interactionSrc.slice(anchor, anchor + 1400) : '';
check(/hiveHoneyLevel\(/.test(branch) && /lv >= 5/.test(branch) && /harvestHiveHoney\(/.test(branch),
  '剪取前置：蜜 level ≥ 5 才 harvestHiveHoney（未满不剪）');
check(/for \(let i = 0; i < 3; i\+\+\)/.test(branch) && /addItem\(IT_HONEYCOMB\)/.test(branch),
  '产出 3 个蜜脾（IT_HONEYCOMB ×3，放不下走 spawnDrop 掉脚下）');
check(/damageTool\(\)/.test(branch), '剪取消耗剪刀 1 点耐久（damageTool，创造模式内部不损耗）');
check(/蜂蜜 \$\{lv\}\/5/.test(branch), '未满 5 层沿用「蜂蜜 lv/5」提示文案');

console.log(JSON.stringify({ checks, status: 'PASS' }));
console.log('CONTRACT_DONE honey_compost');
