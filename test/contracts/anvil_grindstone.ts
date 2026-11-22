/* 契约测试：铁砧 / 砂轮（Day1 批次，附魔闭环）—— node 直跑：node test/contracts/anvil_grindstone.ts
 *
 * 覆盖（数值来源 minecraft.wiki/w/Anvil、/w/Anvil_mechanics、/w/Repair、/w/Grindstone）：
 *   1. 铁砧合并耐久：合计 + 12% 最大耐久（向下取整）、封顶最大耐久；修理费 2 级
 *   2. 附魔合并：同 id 同级 → +1、异级 → 取高、不同 id 共存、同级已满 → 不升但照计费；
 *      花费 = 结果等级 × 乘数（锋利/效率/保护 1、耐久 2）；对物品 kind 不可用的附魔忽略
 *   3. 过于昂贵：总花费 40 级及以上拒绝（官方上限 39；prior work penalty 经参数注入测阈值）
 *   4. 材料修复：每件材料恢复 ⌊25%×最大耐久⌋、每件 1 级、一次消耗补满所需最少件数；
 *      弓 / 剪刀无材料修复
 *   5. 砂轮祛魔：清空全部附魔、耐久不变，返还经验 = Σ「最小修正附魔等级」× 50%–100%（向上取整），
 *      注入 random 覆盖两端点（锋利 V → 23 / 45；多附魔 66 → 33 / 66）
 *   6. 砂轮合并：合计 + 5% 最大耐久（封顶）、结果永远无附魔、无附魔输入不给经验；
 *      单件无附魔 → 官方红叉（null）
 *   7. 等级不足的判定路径：plan 暴露精确 cost（UI 用 xpLevel() >= cost 决定是否执行；
 *      砂轮免费只暴露 xp）
 *
 * 运行方式说明（为什么自打包，与 test/contracts/lapis.ts 同构）：src 的业务模块互相以
 * 无扩展名说明符引用，且 config.ts 顶层访问 location/localStorage —— Node 原生 import 无法
 * 解析。这里用项目自带的 rolldown 打包为单文件 ESM 再 import；被测模块只有 blocks.ts 与
 * enchants.ts（两者纯数据、零 DOM），无需任何 UI 桩。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：只聚合被测符号（无顶层逻辑）—— */
const entryPath = path.join(tmpDir, 'anvil_grindstone_contracts_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import {
  ANVIL_COST_MULTIPLIER, ANVIL_MAX_COST, ANVIL_RENAME_LEVELS, ANVIL_REPAIR_LEVELS,
  anvilEnchantCost, anvilMaterialPlan, anvilPlan,
  ENCH_EFFICIENCY, ENCH_PROTECTION, ENCH_SHARPNESS, ENCH_UNBREAKING,
  grindstonePlan, grindstoneXp, minModifiedEnchantLevel, repairMaterialOf,
} from '../../src/enchants';
export { B, ANVIL_COST_MULTIPLIER, ANVIL_MAX_COST, ANVIL_RENAME_LEVELS, ANVIL_REPAIR_LEVELS,
  anvilEnchantCost, anvilMaterialPlan, anvilPlan, ENCH_EFFICIENCY, ENCH_PROTECTION,
  ENCH_SHARPNESS, ENCH_UNBREAKING, grindstonePlan, grindstoneXp, minModifiedEnchantLevel,
  repairMaterialOf };
`);

/* —— 浏览器全局 shim（config.ts 顶层需要；打包 banner 在模块求值前注入）—— */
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
  input: { anvil_grindstone_contracts: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'anvil_grindstone_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);
const {
  B, ANVIL_COST_MULTIPLIER, ANVIL_MAX_COST, ANVIL_RENAME_LEVELS, ANVIL_REPAIR_LEVELS,
  anvilEnchantCost, anvilMaterialPlan, anvilPlan, ENCH_EFFICIENCY, ENCH_PROTECTION,
  ENCH_SHARPNESS, ENCH_UNBREAKING, grindstonePlan, grindstoneXp, minModifiedEnchantLevel,
  repairMaterialOf,
} = M as {
  B: typeof import('../../src/blocks');
  ANVIL_COST_MULTIPLIER: ReadonlyMap<number, number>;
  ANVIL_MAX_COST: number;
  ANVIL_RENAME_LEVELS: number;
  ANVIL_REPAIR_LEVELS: number;
  anvilEnchantCost: typeof import('../../src/enchants')['anvilEnchantCost'];
  anvilMaterialPlan: typeof import('../../src/enchants')['anvilMaterialPlan'];
  anvilPlan: typeof import('../../src/enchants')['anvilPlan'];
  ENCH_EFFICIENCY: number; ENCH_PROTECTION: number; ENCH_SHARPNESS: number; ENCH_UNBREAKING: number;
  grindstonePlan: typeof import('../../src/enchants')['grindstonePlan'];
  grindstoneXp: typeof import('../../src/enchants')['grindstoneXp'];
  minModifiedEnchantLevel: typeof import('../../src/enchants')['minModifiedEnchantLevel'];
  repairMaterialOf: typeof import('../../src/enchants')['repairMaterialOf'];
};

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

/** 造一个物品堆（dur/ench 可选，与 ItemStack 形状一致）。 */
const stack = (type: number, dur?: number, ench?: number[], count = 1) =>
  ({ type, count, ...(dur !== undefined ? { dur } : {}), ...(ench ? { ench } : {}) });

/* ---- 常量表（官方 Anvil mechanics / Repair）---- */
check(ANVIL_MAX_COST === 39, 'anvil limit is 39 levels: cost 40+ is refused (Too Expensive!)');
check(ANVIL_REPAIR_LEVELS === 2, 'anvil combine repair costs 2 levels');
check(ANVIL_RENAME_LEVELS === 1, 'rename costs 1 level (第5波已接线：anvilRenamePlan + 改名输入条)');
check(ANVIL_COST_MULTIPLIER.get(ENCH_SHARPNESS) === 1 && ANVIL_COST_MULTIPLIER.get(ENCH_EFFICIENCY) === 1
  && ANVIL_COST_MULTIPLIER.get(ENCH_PROTECTION) === 1 && ANVIL_COST_MULTIPLIER.get(ENCH_UNBREAKING) === 2,
  'anvil cost multipliers: sharpness/efficiency/protection 1, unbreaking 2');
check(anvilEnchantCost(ENCH_SHARPNESS, 3) === 3 && anvilEnchantCost(ENCH_UNBREAKING, 2) === 4,
  'anvil enchant cost = final level x multiplier');

/* ---- 砂轮经验公式的基数：最小修正附魔等级（附魔台花费区间的下限）---- */
check(minModifiedEnchantLevel(ENCH_SHARPNESS, 1) === 1 && minModifiedEnchantLevel(ENCH_SHARPNESS, 5) === 45,
  'min modified enchant level: sharpness 1/45');
check(minModifiedEnchantLevel(ENCH_EFFICIENCY, 5) === 41 && minModifiedEnchantLevel(ENCH_PROTECTION, 4) === 29
  && minModifiedEnchantLevel(ENCH_UNBREAKING, 3) === 21,
  'min modified enchant level: efficiency 41 / protection 29 / unbreaking 21');

/* ---- 铁砧：合并耐久 12% 奖励与封顶 ---- */
{
  const max = B.durabilityFor(B.IT_SWORD_I); // 250
  const p = anvilPlan(stack(B.IT_SWORD_I, 10), stack(B.IT_SWORD_I, 10), max);
  check(!!p && !p.tooExpensive && p.result.dur === 50 && p.result.ench.length === 0,
    'anvil combine durability: 10 + 10 + 12%x250(30) = 50, no enchants');
  check(!!p && !p.tooExpensive && p.cost === ANVIL_REPAIR_LEVELS, 'damaged target pays the 2-level repair');
  const cap = anvilPlan(stack(B.IT_SWORD_I, 200), stack(B.IT_SWORD_I, 200), max);
  check(!!cap && !cap.tooExpensive && cap.result.dur === 250, 'anvil combine durability capped at max durability');
  const wood = B.durabilityFor(B.IT_PICK_W); // 59
  const w = anvilPlan(stack(B.IT_PICK_W, 10), stack(B.IT_PICK_W, 10), wood);
  check(!!w && !w.tooExpensive && w.result.dur === 27, '12% bonus rounds down (59 -> +7): 10+10+7 = 27');
}

/* ---- 铁砧：附魔合并（同级 +1 / 异级取高 / 不同 id 共存 / 满级不升） ---- */
{
  const max = B.durabilityFor(B.IT_SWORD_I); // 250
  const up = anvilPlan(stack(B.IT_SWORD_I, 100, [ENCH_SHARPNESS, 3]), stack(B.IT_SWORD_I, 10, [ENCH_SHARPNESS, 3]), max);
  check(!!up && !up.tooExpensive && up.result.ench[0] === ENCH_SHARPNESS && up.result.ench[1] === 4,
    'same enchant same level -> level +1');
  check(!!up && !up.tooExpensive && up.cost === 2 + 4, 'cost = repair 2 + final level 4 x multiplier 1');
  const high = anvilPlan(stack(B.IT_SWORD_I, 100, [ENCH_SHARPNESS, 3]), stack(B.IT_SWORD_I, 10, [ENCH_SHARPNESS, 1]), max);
  check(!!high && !high.tooExpensive && high.result.ench[1] === 3, 'same enchant different levels -> keep the higher');
  check(!!high && !high.tooExpensive && high.cost === 2 + 3, 'Java charges the final level even when it does not change');
  const keep = anvilPlan(stack(B.IT_SWORD_I, 100, [ENCH_SHARPNESS, 5]), stack(B.IT_SWORD_I, 10, [ENCH_SHARPNESS, 3]), max);
  check(!!keep && !keep.tooExpensive && keep.result.ench[1] === 5 && keep.cost === 2 + 5,
    'target higher level kept, still charged at final level');
  const mix = anvilPlan(stack(B.IT_SWORD_I, 100, [ENCH_SHARPNESS, 3]), stack(B.IT_SWORD_I, 10, [ENCH_UNBREAKING, 2]), max);
  check(!!mix && !mix.tooExpensive && mix.result.ench.length === 4 && mix.result.ench[2] === ENCH_UNBREAKING && mix.result.ench[3] === 2,
    'different enchant ids coexist in the result');
  check(!!mix && !mix.tooExpensive && mix.cost === 2 + 2 * 2, 'unbreaking multiplier 2 -> enchant cost 4');
  const maxed = anvilPlan(stack(B.IT_SWORD_I, 250, [ENCH_SHARPNESS, 5]), stack(B.IT_SWORD_I, 250, [ENCH_SHARPNESS, 5]), max);
  check(!!maxed && !maxed.tooExpensive && maxed.result.ench[1] === 5, 'same level at max stays at max');
  check(!!maxed && maxed.cost === 5, 'full durability: no repair cost, enchant cost still charged');
  const mismatch = anvilPlan(stack(B.IT_SWORD_I, 100), stack(B.IT_SWORD_I, 10, [ENCH_EFFICIENCY, 3]), max);
  check(!!mismatch && !mismatch.tooExpensive && mismatch.result.ench.length === 0 && mismatch.cost === 2,
    'enchants not applicable to the item kind are ignored (efficiency on a sword)');
  check(anvilPlan(stack(B.IT_SWORD_I, 250), stack(B.IT_SWORD_I, 250), max) === null,
    'full durability + no enchantments -> refused (official red cross)');
  check(anvilPlan(stack(B.IT_SWORD_I, 10), stack(B.IT_PICK_I, 10), max) === null, 'different item types -> null');
  check(anvilPlan(stack(B.IT_APPLE), stack(B.IT_APPLE), B.durabilityFor(B.IT_APPLE)) === null,
    'items without durability -> null (anvil combining only applies to damageable items)');
}

/* ---- 铁砧：过于昂贵（总花费 40 级及以上拒绝；prior work penalty 经参数注入） ---- */
{
  const max = B.durabilityFor(B.IT_SWORD_I);
  const allowed = anvilPlan(stack(B.IT_SWORD_I, 10), stack(B.IT_SWORD_I, 10), max, 37);
  check(!!allowed && !allowed.tooExpensive && allowed.cost === 39, 'total cost 39 is still allowed (official limit)');
  const refused = anvilPlan(stack(B.IT_SWORD_I, 10), stack(B.IT_SWORD_I, 10), max, 38);
  check(!!refused && refused.tooExpensive === true && refused.cost === 40, 'total cost 40 -> Too Expensive! (refused)');
  // 不带 prior work：本项目四种附魔在合法物品上的最大可能花费（锋利 V 5 + 耐久 III 6 + 修理 2 = 13）
  // 远低于 40 —— 与官方一致：40+ 只会由累计惩罚触发（本项目未实现该字段，边界见交付报告）。
  const plain = anvilPlan(stack(B.IT_SWORD_I, 10, [ENCH_SHARPNESS, 5, ENCH_UNBREAKING, 3]),
    stack(B.IT_SWORD_I, 10, [ENCH_SHARPNESS, 5, ENCH_UNBREAKING, 3]), max);
  check(!!plain && !plain.tooExpensive && plain.cost === 5 + 6 + 2,
    'max achievable cost without prior work is 13 (< 40)');
}

/* ---- 铁砧：等级不足的判定路径（plan 给出准确 cost，UI 用 xpLevel() >= cost 决定是否执行） ---- */
{
  const p = anvilPlan(stack(B.IT_SWORD_I, 100), stack(B.IT_SWORD_I, 10, [ENCH_UNBREAKING, 2]), B.durabilityFor(B.IT_SWORD_I));
  check(!!p && !p.tooExpensive && p.cost === 2 + 2 * 2, 'plan exposes the exact cost the level gate compares against');
  check(!!p && !p.tooExpensive && p.result.dur === 140, 'the same operation also repairs: 100 + 10 + 30');
  const zero = anvilPlan(stack(B.IT_SWORD_I, 250, [ENCH_UNBREAKING, 1]), stack(B.IT_SWORD_I, 250, [ENCH_UNBREAKING, 1]), B.durabilityFor(B.IT_SWORD_I));
  check(!!zero && !zero.tooExpensive && zero.cost > 0, 'every executable anvil operation costs at least 1 level (gate always applies)');
}

/* ---- 铁砧：材料修复（每件 +25% 最大耐久向下取整、每件 1 级） ---- */
{
  check(repairMaterialOf(B.IT_PICK_I) === B.IT_IRON_INGOT && repairMaterialOf(B.IT_HELMET) === B.IT_IRON_INGOT
    && repairMaterialOf(B.IT_SWORD_G) === B.IT_GOLD_INGOT && repairMaterialOf(B.IT_SWORD_D) === B.IT_DIAMOND
    && repairMaterialOf(B.IT_LEATHER_HELMET) === B.IT_LEATHER && repairMaterialOf(B.IT_PICK_W) === B.PLANKS
    && repairMaterialOf(B.IT_PICK_S) === B.COBBLE, 'repair material table matches tool/armor families');
  check(repairMaterialOf(B.IT_SHEARS) === null && repairMaterialOf(B.IT_BOW) === null,
    'shears and bow have no unit repair (official)');
  const max = B.durabilityFor(B.IT_PICK_I); // 250 -> perUnit floor(62.5) = 62
  const full = anvilMaterialPlan(stack(B.IT_PICK_I, 0), B.IT_IRON_INGOT, 64, max);
  check(!!full && !full.tooExpensive && full.units === 5 && full.result.dur === 250,
    'unit repair consumes ceil(250/62) = 5 ingots to fully repair');
  check(!!full && full.cost === 5, 'unit repair costs 1 level per material unit');
  const partial = anvilMaterialPlan(stack(B.IT_PICK_I, 0), B.IT_IRON_INGOT, 2, max);
  check(!!partial && !partial.tooExpensive && partial.units === 2 && partial.result.dur === 124,
    'partial repair consumes all available units (2 x 62 = 124)');
  check(anvilMaterialPlan(stack(B.IT_PICK_I, 0), B.IT_GOLD_INGOT, 64, max) === null, 'wrong material -> null');
  check(anvilMaterialPlan(stack(B.IT_PICK_I, 250), B.IT_IRON_INGOT, 64, max) === null, 'full durability -> null');
  const exp = anvilMaterialPlan(stack(B.IT_PICK_I, 0), B.IT_IRON_INGOT, 64, max, 35);
  check(!!exp && exp.tooExpensive === true && exp.cost === 40, 'unit repair respects the 39-level cap too');
}

/* ---- 砂轮：祛魔清附魔 + 返还经验公式的两个端点 ---- */
{
  const low = grindstonePlan(stack(B.IT_SWORD_I, 100, [ENCH_SHARPNESS, 5]), null, () => 0);
  check(!!low && low.xp === 23 && low.result.dur === 100 && !('ench' in low.result),
    'disenchant sharpness V: 50% endpoint -> ceil(45/2) = 23 XP, same durability, clean result');
  const high = grindstonePlan(stack(B.IT_SWORD_I, 100, [ENCH_SHARPNESS, 5]), null, () => 1);
  check(!!high && high.xp === 45, 'disenchant sharpness V: 100% endpoint -> 45 XP');
  const ench = [ENCH_SHARPNESS, 5, ENCH_UNBREAKING, 3];
  check(grindstonePlan(stack(B.IT_SWORD_I, 100, ench), null, () => 0)?.xp === 33
    && grindstonePlan(stack(B.IT_SWORD_I, 100, ench), null, () => 1)?.xp === 66,
    'multi-enchant sum 45+21 = 66 -> endpoints 33 / 66');
  check(grindstoneXp([ENCH_EFFICIENCY, 5], () => 1) === 41 && grindstoneXp([ENCH_PROTECTION, 4], () => 1) === 29,
    'grindstone XP uses min modified levels: efficiency V 41, protection IV 29');
}

/* ---- 砂轮：合并耐久（5% 奖励、封顶、不给经验） ---- */
{
  const max = B.durabilityFor(B.IT_PICK_I); // 250 -> floor(12.5) = 12
  const merged = grindstonePlan(stack(B.IT_PICK_I, 10), stack(B.IT_PICK_I, 10), () => 1);
  check(!!merged && merged.result.dur === 32 && merged.xp === 0 && !('ench' in merged.result),
    'grindstone merge: 10 + 10 + 5%x250(12) = 32, no XP for clean inputs');
  const cap = grindstonePlan(stack(B.IT_PICK_I, 200), stack(B.IT_PICK_I, 200), () => 1);
  check(!!cap && cap.result.dur === 250, 'grindstone merge capped at max durability');
  const wood = grindstonePlan(stack(B.IT_PICK_W, 10), stack(B.IT_PICK_W, 10), () => 1);
  check(!!wood && wood.result.dur === 22, '5% bonus rounds down (59 -> +2): 10+10+2 = 22');
  const withEnch = grindstonePlan(stack(B.IT_SWORD_I, 10, [ENCH_SHARPNESS, 3]), stack(B.IT_SWORD_I, 20), () => 1);
  check(!!withEnch && withEnch.result.dur === 42 && withEnch.xp === 23,
    'merge with an enchanted input: 10+20+12 = 42 durability and XP for the sacrificed enchant, result clean');
  check(grindstonePlan(stack(B.IT_PICK_I, 10), null) === null, 'single unenchanted item -> refused (official red cross)');
  check(grindstonePlan(stack(B.IT_PICK_I, 10), stack(B.IT_SWORD_I, 10)) === null, 'mismatched pair -> null');
  check(grindstonePlan(null, null) === null, 'empty slots -> null');
}

console.log(`anvil_grindstone contracts: ${checks} checks passed`);
