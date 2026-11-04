/* 契约测试：青金石闭环（Day2 批次）—— node 直跑：node test/contracts/lapis.ts
 *
 * 覆盖（数值来源 minecraft.wiki/w/Lapis_Lazuli_Ore / w/Lapis_Lazuli / w/Enchanting）：
 *   1. 掉落 4-9 端点（random 注入 0 / 0.999），无镐 / 木镐不掉
 *   2. 需石镐（官方 needs_stone_tool）：木镐 ✗ 石镐 ✓ 铁镐 ✓
 *   3. 挖矿经验 2-5 端点
 *   4. 指定种子下 genChunkData 确定性生成且含 LAPIS_ORE，y 全落在映射区间 4..52
 *   5. 配方表双向：9×IT_LAPIS ⇄ LAPIS_BLOCK（官方配方），并用 stack_ops 真跑一次
 *   6. 附魔台青金石消耗曲线 lapisCost(0/1/2) = 1/2/3（官方槽位语义）
 *
 * 运行方式说明（为什么自打包）：src 的业务模块互相以无扩展名说明符引用，且 config.ts
 * 顶层访问 location/localStorage —— Node 原生 import 无法解析。与 test/run_contracts.mjs、
 * tools/structure_parity_check.mjs 同构，这里用项目自带的 rolldown 打包为单文件 ESM 再 import。
 * crafting.ts 的 UI 依赖（inventory/creative/player/input/audio/armor）以桩模块替换，
 * 只为取得 RECIPES 配方表（配方数据的唯一权威所在）；其余被测模块（worldgen/blocks/mining/
 * experience/enchants/config/stack_ops）全部走真实代码。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', '.tmp');
mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：只聚合被测符号（无顶层逻辑）—— */
const entryPath = path.join(tmpDir, 'lapis_contracts_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import { blockLoot, canHarvest } from '../../src/mining';
import { blockXp } from '../../src/experience';
import { lapisCost } from '../../src/enchants';
import { genChunkData, setWorldGenContext } from '../../src/worldgen';
import { WORLDGEN_VERSION } from '../../src/config';
import { RECIPES } from '../../src/crafting';
import { craftStacksAtomic } from '../../src/stack_ops';
export { B, blockLoot, canHarvest, blockXp, lapisCost, genChunkData, setWorldGenContext, WORLDGEN_VERSION, RECIPES, craftStacksAtomic };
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

/* —— UI 桩：crafting.ts 的渲染/输入依赖置空（被测对象只有 RECIPES 数据）—— */
const STUB_SOURCE: Record<string, string> = {
  inventory: 'export const slots = new Array(9).fill(null); export const selIdx = 0;\n' +
    'export function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}',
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
  name: 'lapis-contracts-ui-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/crafting')) return null;
    const m = /^\.\/(inventory|creative|player|input|audio|armor)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { lapis_contracts: entryPath },
  platform: 'node',
  plugins: [uiStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'lapis_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);
const { B, blockLoot, canHarvest, blockXp, lapisCost, genChunkData, setWorldGenContext,
  WORLDGEN_VERSION, RECIPES, craftStacksAtomic } = M as {
  B: typeof import('../../src/blocks');
  blockLoot: typeof import('../../src/mining')['blockLoot'];
  canHarvest: typeof import('../../src/mining')['canHarvest'];
  blockXp: typeof import('../../src/experience')['blockXp'];
  lapisCost: typeof import('../../src/enchants')['lapisCost'];
  genChunkData: typeof import('../../src/worldgen')['genChunkData'];
  setWorldGenContext: typeof import('../../src/worldgen')['setWorldGenContext'];
  WORLDGEN_VERSION: number;
  RECIPES: { out: number; n: number; cost: ReadonlyArray<readonly [number, number]> }[];
  craftStacksAtomic: typeof import('../../src/stack_ops')['craftStacksAtomic'];
};

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }
const tool = (id: number) => B.ITEMS[id];
const stonePick = tool(B.IT_PICK_S), woodPick = tool(B.IT_PICK_W), ironPick = tool(B.IT_PICK_I);

/* —— 1. 掉落：官方 4-9，注入 random 测边界 —— */
const lo = blockLoot(B.LAPIS_ORE, stonePick, () => 0);
check(lo.length === 1 && lo[0].type === B.IT_LAPIS && lo[0].count === 4, 'lapis ore lower bound drops 4 lapis');
const hi = blockLoot(B.LAPIS_ORE, stonePick, () => 0.999);
check(hi.length === 1 && hi[0].type === B.IT_LAPIS && hi[0].count === 9, 'lapis ore upper bound drops 9 lapis');
check(blockLoot(B.LAPIS_ORE, stonePick, () => 0.5)[0].count === 7, 'lapis ore mid roll 4 + floor(0.5*6) = 7');
check(blockLoot(B.LAPIS_ORE, null).length === 0, 'bare hands harvest nothing from lapis ore');

/* —— 2. 采集等级：官方 needs_stone_tool（石镐及以上）—— */
check(!canHarvest(B.LAPIS_ORE, null), 'lapis ore needs a pickaxe');
check(!canHarvest(B.LAPIS_ORE, woodPick), 'wooden pick cannot harvest lapis ore');
check(canHarvest(B.LAPIS_ORE, stonePick), 'stone pick harvests lapis ore');
check(canHarvest(B.LAPIS_ORE, ironPick), 'iron pick harvests lapis ore');
check(canHarvest(B.LAPIS_BLOCK, stonePick) && !canHarvest(B.LAPIS_BLOCK, woodPick), 'lapis block also needs stone pick');

/* —— 3. 挖矿经验：官方 2-5 —— */
check(blockXp(B.LAPIS_ORE, () => 0) === 2, 'lapis ore XP lower bound 2');
check(blockXp(B.LAPIS_ORE, () => 0.999) === 5, 'lapis ore XP upper bound 5');
check(blockXp(B.LAPIS_ORE, () => 0.5) === 4, 'lapis ore XP mid roll 4');
check(blockXp(B.STONE) === 0, 'plain stone gives no XP');

/* —— 4. 世界生成：确定性 + 矿脉存在 + y 区间 —— */
check(WORLDGEN_VERSION === 10, 'WORLDGEN_VERSION at 10 (v10: igloo + outpost + wreck; v9 jungle temple + smithy; veins/renumber from earlier)');
setWorldGenContext(1337, false);
const H = 512, SEA = 34;
let total = 0, minY = Infinity, maxY = -Infinity;
const chunks: Uint8Array[] = [];
for (let cz = -2; cz <= 2; cz++) for (let cx = -2; cx <= 2; cx++) chunks.push(genChunkData(cx, cz));
for (const data of chunks) {
  for (let y = 0; y < H; y++) for (let i = 0; i < 256; i++) {
    if (data[y * 256 + i] === B.LAPIS_ORE) { total++; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
}
check(total >= 25, 'seed 1337 region 5x5 chunks contains lapis ore veins (' + total + ' blocks)');
check(minY >= 4 && maxY <= 52, 'all lapis inside mapped band y 4..52 (got ' + minY + '..' + maxY + ')');
check(maxY < SEA + 24 && minY >= 4, 'lapis stays well below the surface band');
const again = genChunkData(1, 1);
check(again.every((v, i) => v === chunks[(1 + 2) * 5 + (1 + 2)][i]), 'genChunkData is deterministic for the same seed');

/* —— 5. 配方表双向：9×IT_LAPIS ⇄ LAPIS_BLOCK（官方 Lapis Lazuli 配方）—— */
const compact = RECIPES.find(r => r.out === B.LAPIS_BLOCK);
check(!!compact, 'lapis block recipe exists');
if (compact) {
  check(compact.n === 1 && compact.cost.length === 1 && compact.cost[0][0] === B.IT_LAPIS && compact.cost[0][1] === 9,
    '9 lapis -> 1 lapis block');
  const slots: Array<{ type: number; count: number } | null> = [{ type: B.IT_LAPIS, count: 9 }, null, null, null, null, null, null, null, null];
  check(craftStacksAtomic(slots as never, compact.cost, compact.out, compact.n), 'compact crafts atomically');
  check(slots[0]!.type === B.LAPIS_BLOCK && slots[0]!.count === 1, 'compact yields one lapis block');
}
const decompose = RECIPES.find(r => r.out === B.IT_LAPIS && r.n === 9);
check(!!decompose, 'lapis decompose recipe exists');
if (decompose) {
  check(decompose.cost.length === 1 && decompose.cost[0][0] === B.LAPIS_BLOCK && decompose.cost[0][1] === 1,
    '1 lapis block -> 9 lapis');
  const slots: Array<{ type: number; count: number } | null> = [{ type: B.LAPIS_BLOCK, count: 1 }, null, null, null, null, null, null, null, null];
  check(craftStacksAtomic(slots as never, decompose.cost, decompose.out, decompose.n), 'decompose crafts atomically');
  check(slots[0]!.type === B.IT_LAPIS && slots[0]!.count === 9, 'decompose yields nine lapis');
}
check(!!compact && !!decompose && compact.cost[0][1] === decompose.n, 'recipe pair is symmetric (official)');

/* —— 6. 附魔台青金石消耗曲线（官方槽位 0/1/2 → 1/2/3）—— */
check(lapisCost(0) === 1 && lapisCost(1) === 2 && lapisCost(2) === 3, 'enchant slots cost 1/2/3 lapis');

/* —— 7. 方块表健康：不透明表已含青金石（光照/mesher 依赖）—— */
check(B.OPAQUE[B.LAPIS_ORE] === 1 && B.OPAQUE[B.LAPIS_BLOCK] === 1, 'lapis blocks are registered opaque');

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
console.log(JSON.stringify({ checks, totalLapis: total, lapisYRange: [minY, maxY], status: 'PASS' }));
