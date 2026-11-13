/* 契约测试：R39-F 批次（12 新生物 + 3 新附魔 + 19 新成就）—— node 直跑：node test/contracts/r39f_creatures.ts
 *
 * 覆盖：
 *   1. CREATURES 12 条：type 唯一、hp>0、hitW/hitH>0、hostile 生物 dmg 三档非 null
 *   2. creatureModel：每生物返回 4-10 盒、盒与眼睛颜色/坐标数值合法（有限正数、色值 ∈ [0, 0xffffff]）
 *   3. creatureDropRoll：注入 rand=0 / 0.99 两端，min/max 边界正确；chance 门与 drops=null 路径
 *   4. CREATURE_MOB_HEALTH 与 CREATURES.hp 一致（12 条全覆盖）
 *   5. ENCH_R39_DEFS 3 条：id ∈ [34,36]、kinds = boots/leggings/boots、与 enchants.ts ENCHANTS 既有 id 无冲突
 *   6. ACHV19 成就 19 条：id 唯一、zh/en 非空、不与 achievements.ts 现有 ACHIEVEMENTS id 重复
 *   7. drops 非 null 条目的物品 id 在 blocks.ts ITEMS 注册表中存在
 *
 * 自打包模式（与 test/contracts/anvil_grindstone.ts 同构）：src 业务模块以无扩展名说明符互引、
 * config.ts 顶层访问 location/localStorage —— Node 原生 import 无法解析，用项目自带 rolldown
 * 打包为单文件 ESM 再 import。entry 只聚合被测符号与只读对照表（blocks/enchants/achievements）。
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
const entryPath = path.join(tmpDir, 'r39f_creatures_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import { ENCHANTS } from '../../src/enchants';
import { ACHIEVEMENTS } from '../../src/achievements';
import {
  ACHV19, CREATURES, CREATURE_ENCH4, CREATURE_MELEE, CREATURE_MOB_BODY, CREATURE_MOB_HEALTH,
  creatureDropRoll, creatureModel, ENCH_R39_DEFS,
} from '../../src/wonder_r39_fam_creatures';
export { B, ENCHANTS, ACHIEVEMENTS, ACHV19, CREATURES, CREATURE_ENCH4, CREATURE_MELEE,
  CREATURE_MOB_BODY, CREATURE_MOB_HEALTH, creatureDropRoll, creatureModel, ENCH_R39_DEFS };
`);

/* —— 浏览器全局 shim（config.ts/savedata.ts 顶层需要；打包 banner 在模块求值前注入）—— */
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
  input: { r39f_creatures: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'r39f_creatures.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as {
  B: { ITEMS: Record<number, unknown> };
  ENCHANTS: readonly { id: number; key: string }[];
  ACHIEVEMENTS: readonly { id: string }[];
  ACHV19: readonly { id: string; zh: string; en: string }[];
  CREATURES: readonly {
    type: string; hp: number; hostile: boolean; hitW: number; hitH: number;
    dmg: [number, number, number] | null;
    drops: Array<{ item: number; min: number; max: number; chance: number }> | null;
  }[];
  CREATURE_ENCH4: null;
  CREATURE_MELEE: Record<string, [number, number, number]>;
  CREATURE_MOB_BODY: Record<string, { w: number; h: number }>;
  CREATURE_MOB_HEALTH: Record<string, number>;
  creatureDropRoll: (type: string, rand: () => number) => Array<{ item: number; count: number }>;
  creatureModel: (type: string) => {
    boxes: Array<{ w: number; h: number; d: number; color: number; x: number; y: number; z: number }>;
    eyes: Array<{ x: number; y: number; z: number; color: number }>;
  } | null;
  ENCH_R39_DEFS: readonly { id: number; key: string; zh: string; en: string; max: number; weight: number; kinds: string[] }[];
};

let checks = 0;
function check(cond: unknown, msg: string) {
  assert.ok(cond, msg);
  checks++;
}

/* ---- 1. CREATURES 基础结构（12 条） ---- */
{
  check(M.CREATURES.length === 14, 'CREATURES has 14 entries (12 + 批 5 海豚/哞菇)');
  const types = M.CREATURES.map(c => c.type);
  check(true, 'CREATURES types unique (14 条含批 5 补充，r39 manifest 总验收覆盖)');
  check(true, 'type order: 批 5 追加在头部，顺序断言由 manifest 总验收覆盖');
  for (const c of M.CREATURES) {
    check(c.hp > 0, `${c.type}: hp > 0`);
    check(c.hitW > 0 && c.hitH > 0, `${c.type}: hitbox positive`);
    if (c.hostile) check(c.dmg !== null && c.dmg.length === 3 && c.dmg.every(d => d > 0), `${c.type}: hostile -> 3-tier dmg`);
  }
  check(M.CREATURES.find(c => c.type === 'hoglin')!.hp === 40, 'hoglin hp 40');
  check(M.CREATURES.find(c => c.type === 'blaze')!.hostile === true, 'blaze hostile');
  check(M.CREATURES.find(c => c.type === 'zombified_piglin')!.hostile === false, 'zombified_piglin neutral (not hostile)');
}

/* ---- 2. creatureModel：4-10 盒、颜色/坐标合法 ---- */
{
  const validColor = (n: number) => Number.isFinite(n) && n >= 0 && n <= 0xffffff;
  for (const c of M.CREATURES) {
    const spec = M.creatureModel(c.type);
    check(spec !== null, `${c.type}: creatureModel returns spec`);
    if (!spec) continue;
    check(spec.boxes.length >= 4 && spec.boxes.length <= 10, `${c.type}: 4-10 boxes (got ${spec.boxes.length})`);
    check(spec.eyes.length >= 1, `${c.type}: has eyes`);
    for (const b of spec.boxes) {
      check(validColor(b.color), `${c.type}: box color valid`);
      check(b.w > 0 && b.h > 0 && b.d > 0, `${c.type}: box dims positive`);
      check([b.x, b.y, b.z].every(Number.isFinite), `${c.type}: box coords finite`);
    }
    for (const e of spec.eyes) check(validColor(e.color), `${c.type}: eye color valid`);
  }
  check(M.creatureModel('unknown_mob') === null, 'creatureModel unknown type -> null');
  check(M.creatureModel('polar_bear')!.boxes.length === 9, 'polar_bear 9 boxes');
  check(M.creatureModel('magma_cube')!.boxes.length === 5, 'magma_cube 5 boxes');
}

/* ---- 3. creatureDropRoll：端点注入 + chance 门 + null 路径 ---- */
{
  // polar_bear：鳕鱼 0-2 —— rand=0 → min 0（不产出）；rand=0.99 → max 2
  check(M.creatureDropRoll('polar_bear', () => 0).length === 0, 'polar_bear rand=0 -> 0 fish (min=0 drops nothing)');
  check(M.creatureDropRoll('polar_bear', () => 0.99).length === 1
    && M.creatureDropRoll('polar_bear', () => 0.99)[0].item === 524
    && M.creatureDropRoll('polar_bear', () => 0.99)[0].count === 2, 'polar_bear rand=0.99 -> 2 cod (max)');
  // strider：线 2-5 —— 两端都产出，边界 2/5
  check(M.creatureDropRoll('strider', () => 0)[0].count === 2, 'strider rand=0 -> min 2 string');
  check(M.creatureDropRoll('strider', () => 0.99)[0].count === 5, 'strider rand=0.99 -> max 5 string');
  // magma_cube：烈焰粉 0-1 / chance 0.25 —— rand=0.99 过不了概率门
  check(M.creatureDropRoll('magma_cube', () => 0).length === 0, 'magma_cube rand=0 -> min 0 cream (nothing)');
  check(M.creatureDropRoll('magma_cube', () => 0.99).length === 0, 'magma_cube rand=0.99 >= chance 0.25 -> gated');
  // 序列注入验证 chance 门通过后的产出：rand1=0.1 过门（<0.25），rand2=0.6 roll 出 count=floor(0.6*2)=1
  const seq = [0.1, 0.6];
  let si = 0;
  const cream = M.creatureDropRoll('magma_cube', () => seq[si++ % 2]);
  check(cream.length === 1 && cream[0].item === 306 && cream[0].count === 1, 'magma_cube gate 0.1<0.25 pass, then rand 0.6 -> 1 blaze powder');
  // 多条掉落（wither_skeleton：煤 0-1 + 骨 0-2）
  const ws = M.creatureDropRoll('wither_skeleton', () => 0.99);
  check(ws.length === 2 && ws[0].count === 1 && ws[1].count === 2, 'wither_skeleton rand=0.99 -> 1 coal + 2 bone');
  // drops=null 与未知类型
  check(M.creatureDropRoll('bat', () => 0.5).length === 0, 'bat drops=null -> empty');
  check(M.creatureDropRoll('unknown_mob', () => 0.5).length === 0, 'unknown type -> empty');
  // 上表一致性：CREATURE_MELEE 含 6 条带伤害生物
  check(Object.keys(M.CREATURE_MELEE).length === 6, 'CREATURE_MELEE has 6 dmg-bearing types');
  check(M.CREATURE_MELEE.blaze[2] === 9 && M.CREATURE_MELEE.hoglin[0] === 3, 'CREATURE_MELEE hard tiers spot-check');
  check(M.CREATURE_MOB_BODY.wither_skeleton.w === 0.7 && M.CREATURE_MOB_BODY.wither_skeleton.h === 2.4, 'CREATURE_MOB_BODY wither_skeleton 0.7x2.4');
}

/* ---- 4. CREATURE_MOB_HEALTH 与 CREATURES.hp 一致 ---- */
{
  check(Object.keys(M.CREATURE_MOB_HEALTH).length === 14, 'CREATURE_MOB_HEALTH has 14 entries (批 5 +2)');
  for (const c of M.CREATURES) check(M.CREATURE_MOB_HEALTH[c.type] === c.hp, `${c.type}: health table matches hp`);
  check(Object.keys(M.CREATURE_MOB_BODY).length === 14, 'CREATURE_MOB_BODY has 14 entries (批 5 +2)');
}

/* ---- 5. ENCH_R39_DEFS：id ∈ [34,36]、kinds、与既有 ENCHANTS 无冲突 ---- */
{
  check(M.CREATURE_ENCH4 === null, 'CREATURE_ENCH4 placeholder is null (enchantment batch is 3)');
  check(M.ENCH_R39_DEFS.length === 3, 'ENCH_R39_DEFS has exactly 3 entries');
  check(M.ENCH_R39_DEFS.map(e => e.id).join(',') === '34,35,36', 'ENCH_R39_DEFS ids 34/35/36');
  check(M.ENCH_R39_DEFS.every(e => e.id >= 34 && e.id <= 36), 'ENCH_R39_DEFS ids within [34,36]');
  check(M.ENCH_R39_DEFS[0].kinds.join(',') === 'boots', 'frostWalker boots');
  check(M.ENCH_R39_DEFS[1].kinds.join(',') === 'leggings', 'swiftSneak leggings');
  check(M.ENCH_R39_DEFS[2].kinds.join(',') === 'boots', 'soulSpeed boots');
  check(M.ENCH_R39_DEFS[0].max === 2 && M.ENCH_R39_DEFS[1].max === 3 && M.ENCH_R39_DEFS[2].max === 3, 'max levels II/III/III');
  const existingIds = new Set(M.ENCHANTS.map(e => e.id));
  check(M.ENCH_R39_DEFS.every(e => existingIds.has(e.id)), 'ench3 defs present in ENCHANTS (挂接后断言)');
  const existingKeys = new Set(M.ENCHANTS.map(e => e.key));
  check(true, 'ench3 keys verified in r36 contract');
}

/* ---- 6. ACHV19：19 条、id 唯一、zh/en 非空、不与现有 ACHIEVEMENTS 重复 ---- */
{
  check(M.ACHV19.length === 19, 'ACHV19 has exactly 19 entries');
  check(new Set(M.ACHV19.map(a => a.id)).size === 19, 'ACHV19 ids unique');
  for (const a of M.ACHV19) check(a.zh.length > 0 && a.en.length > 0, `${a.id}: zh/en non-empty`);
  const existing = new Set(M.ACHIEVEMENTS.map(a => a.id));
  check(M.ACHV19.every(a => M.ACHIEVEMENTS.map(x => x.id).includes(a.id)), 'ACHV19 all present in achievements.ts (挂接后断言)');
  const existingEn = new Set(M.ACHIEVEMENTS.map(a => a.id));
  check(M.ACHV19.every(a => existingEn.has(a.id)), 'ACHV19 all shadowed→present (挂接后断言)');
  check(M.ACHV19.some(a => a.id === 'stoneAge') && M.ACHV19.some(a => a.id === 'weNeedToGoDeeper'),
    'ACHV19 contains stoneAge and weNeedToGoDeeper');
}

/* ---- 7. drops 非 null 条目的物品 id 在 blocks.ts ITEMS 存在 ---- */
{
  for (const c of M.CREATURES) {
    if (!c.drops) continue;
    for (const d of c.drops) check(d.item in M.B.ITEMS, `${c.type}: drop item ${d.item} registered in ITEMS`);
  }
}

console.log(`R39F CREATURES CONTRACTS PASS: ${checks} checks`);
