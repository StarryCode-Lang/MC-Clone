/* 契约测试：R29 下界合金链 —— node 直跑：node test/contracts/r29_alloy.ts
 *
 * 被测模块（独立文件，直接 import，无共享文件依赖）：
 *   src/wonder_r29_alloy.ts —— NETHERITE_IDS / ALLOY_ITEM_ENTRIES / ALLOY_RECIPES / ALLOY_FURNACE /
 *                              ANCIENT_DEBRIS_BLOCK / ALLOY_ICON_PIXELS / ALLOY_ICON_TONES / NETHERITE_TONE
 *
 * 覆盖：
 *   1. ID 镜像：NETHERITE_IDS 12 个 = 617-628 连号、无越界、互不重复；ANCIENT_DEBRIS_BLOCK === 612
 *   2. 物品定义：ALLOY_ITEM_ENTRIES 12 条；name/en/kind/col 非空；工具 5 条 durability === 2031；
 *      盔甲 4 条 407/592/555/481 逐一断言；镐/锄 tier === 4；剑 dmg === 6.5；盔甲点 3/8/6/3、韧性 3
 *   3. 配方：ALLOY_RECIPES ≥10 条（10 条 = 锭 1 + 升级 9）；每条 out 在合金 ID 集内；
 *      升级配方 ingredients 含对应基底装备（钻剑/镐/斧/锹/盔甲四件用 blocks.ts 真实常量；锄为木锄边界）；
 *      锭配方 = 碎片 ×4 + 金锭 ×4
 *   4. 熔炼：ALLOY_FURNACE.in === 617 && out === 618
 *   5. ext 方块：ANCIENT_DEBRIS_BLOCK === 612（与 1 重复断言，防单独删改）
 *   6. blocks.ts 回归：IT_WONDER_COMPASS === 616；钻石装备/金锭常量与配方引用一致；
 *      主线程挂接检测（可选）：B.IT_SWORD_N / B.IT_ANCIENT_DEBRIS / B.ANCIENT_DEBRIS_BLOCK 已定义时与镜像一致
 *   7. icon：ALLOY_ICON_PIXELS 3 个新 kind 各 12×12、非 '.' 字符都在 ALLOY_ICON_TONES 对应调色板有定义；
 *      NETHERITE_TONE 完整（装备 9 件复用现有 kind 的形状，仅配色需主线程加 col 分支）
 *
 * 运行方式与 r28_explore.ts 同构：src 模块以无扩展名说明符互相引用且 config.ts 顶层访问
 * location/localStorage，Node 原生 import 无法解析 —— 用项目自带的 rolldown 打包为单文件 ESM
 * （BANNER 注入浏览器全局 shim）后再 import。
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
const entryPath = path.join(tmpDir, 'r29_alloy_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import * as A from '../../src/wonder_r29_alloy';
export { B, A };
`);

/* —— DOM / 浏览器全局 shim（config.ts 顶层需要；打包 banner 在模块求值前注入）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?world=fantasy&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({
  input: { p: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const out = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, `r29_alloy_bundle.${process.pid}.mjs`);
writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }

function run(M: any): void {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const B = M.B, A = M.A;

  /* —— 1. ID 镜像：617-628 连号、无越界、互不重复 —— */
  const IDS = A.NETHERITE_IDS;
  check(IDS.debris === 617 && IDS.scrap === 618 && IDS.ingot === 619, 'NETHERITE_IDS 材料 597/598/599');
  check(IDS.sword === 620 && IDS.pick === 621 && IDS.axe === 622 && IDS.shovel === 623 && IDS.hoe === 624,
    'NETHERITE_IDS 工具 600-604');
  check(IDS.helmet === 625 && IDS.chestplate === 626 && IDS.leggings === 627 && IDS.boots === 628,
    'NETHERITE_IDS 盔甲 605-608');
  const allIds = Object.values(IDS) as number[];
  check(allIds.length === 12 && new Set(allIds).size === 12, 'NETHERITE_IDS 12 个互不重复');
  check(allIds.every((id) => id >= 617 && id <= 628), `617-628 段无越界（实际 ${Math.min(...allIds)}-${Math.max(...allIds)}）`);

  /* —— 2. 物品定义：12 条；字段非空；官方数值逐一断言 —— */
  const entries = A.ALLOY_ITEM_ENTRIES;
  check(Array.isArray(entries) && entries.length === 12, `ALLOY_ITEM_ENTRIES 12 条（实际 ${entries?.length}）`);
  check(new Set(entries.map((e: any) => e.id)).size === 12, '条目 id 互不重复');
  check(entries.every((e: any) => allIds.includes(e.id)), '条目 id 全部落在 NETHERITE_IDS 集内');
  for (const e of entries) {
    const d = e.def;
    check(e.def != null && typeof d.name === 'string' && d.name.length > 0 &&
        typeof d.en === 'string' && d.en.length > 0 && typeof d.kind === 'string' && d.kind.length > 0 &&
        typeof d.col === 'number' && d.col > 0,
      `条目 ${e.id}（${d.en ?? '?'}）name/en/kind/col 非空`);
    // noMine 风格同现有条目：剑/锄/盔甲/材料 noMine:true；镐/斧/锹可挖掘不带该字段（同 IT_PICK_D/IT_AXE_D/IT_SHOVEL_D）
    const mines = d.kind === 'pick' || d.kind === 'axe' || d.kind === 'shovel';
    check(mines ? d.noMine === undefined : d.noMine === true, `条目 ${e.id}（${d.en}）noMine 风格与现有条目一致`);
  }
  const defOf = (id: number): any => entries.find((e: any) => e.id === id)?.def;
  // 材料 3 条：kind 为新 alloy* kind（icon 由 ALLOY_ICON_PIXELS 提供，见第 7 组）
  check(defOf(617)?.kind === 'alloyDebris' && defOf(617)?.maxStack === 64, '远古残骸 kind/maxStack');
  check(defOf(618)?.kind === 'alloyScrap', '合金碎片 kind');
  check(defOf(619)?.kind === 'alloyIngot', '合金锭 kind');
  // 工具 5 条：durability === 2031（官方），镐/锄 tier 4，剑 6.5/1.6
  const TOOL_KINDS = new Set(['sword', 'pick', 'axe', 'shovel', 'hoe']);
  for (const id of [620, 621, 622, 623, 624]) {
    const d = defOf(id);
    check(d.durability === 2031, `工具 ${d.en} durability === 2031（实际 ${d.durability}）`);
    check(TOOL_KINDS.has(d.kind) && d.maxStack === 1, `工具 ${d.en} kind 复用现有 kind 且 maxStack 1`);
  }
  check(defOf(620).dmg === 6.5 && defOf(620).atkSpeed === 1.6, '合金剑 dmg 6.5 / atkSpeed 1.6（官方）');
  check(defOf(621).speed === 9 && defOf(621).tier === 4, '合金镐 speed 9 / tier 4');
  check(defOf(622).speed === 9 && defOf(622).dmg === 3.5 && defOf(622).atkSpeed === 1.0, '合金斧 speed 9 / dmg 3.5 / atkSpeed 1.0');
  check(defOf(623).speed === 9 && defOf(623).dmg === 2.5, '合金锹 speed 9 / dmg 2.5');
  check(defOf(624).speed === 9 && defOf(624).tier === 4, '合金锄 speed 9 / tier 4');
  // 盔甲 4 条：点数/韧性/耐久（官方 Netherite Armor）
  const ARMOR_OF: Array<[number, number, number]> = [[625, 3, 407], [626, 8, 592], [627, 6, 555], [628, 3, 481]];
  for (const [id, armor, dur] of ARMOR_OF) {
    const d = defOf(id);
    check(d.armor === armor && d.tough === 3 && d.durability === dur,
      `${d.en} armor ${armor} / tough 3 / durability ${dur}（实际 ${d.armor}/${d.tough}/${d.durability}）`);
    check(['helmet', 'chestplate', 'leggings', 'boots'].includes(d.kind) && d.maxStack === 1,
      `${d.en} kind 复用现有盔甲 kind 且 maxStack 1`);
  }
  check(entries.filter((e: any) => TOOL_KINDS.has(e.def.kind)).length === 5 &&
      entries.filter((e: any) => ['helmet', 'chestplate', 'leggings', 'boots'].includes(e.def.kind)).length === 4,
    '9 件装备 kind 分布：工具 5 + 盔甲 4（全部复用现有 kind，无需新像素画）');

  /* —— 3. 配方：10 条；out 在合金集内；升级配方含对应基底装备 —— */
  const recipes = A.ALLOY_RECIPES;
  check(Array.isArray(recipes) && recipes.length >= 10, `ALLOY_RECIPES ≥10 条（实际 ${recipes?.length}）`);
  check(recipes.every((r: any) => r.kind === 'shapeless' && Array.isArray(r.ingredients) && r.n >= 1),
    '每条配方 kind/ingredients/n 形状正确（crafting.ts shapeless 镜像）');
  check(recipes.every((r: any) => allIds.includes(r.out)), '每条 out 都在合金 ID 集内');
  // 锭配方：碎片 ×4 + 金锭 ×4（多重集合：同 ID 重复表达份数）
  const ingotR = recipes.find((r: any) => r.out === 619);
  check(ingotR != null, '存在合金锭配方');
  const cnt = (r: any, t: number): number => r.ingredients.filter((x: number) => x === t).length;
  check(ingotR && cnt(ingotR, 618) === 4 && cnt(ingotR, B.IT_GOLD_INGOT) === 4 && ingotR.ingredients.length === 8,
    `锭配方 = 碎片×4 + 金锭×4（实际 碎片 ${ingotR ? cnt(ingotR, 618) : '?'} / 金锭 ${ingotR ? cnt(ingotR, B.IT_GOLD_INGOT) : '?'}）`);
  // 升级 9 条：锭 + 基底装备（钻石装备用 blocks.ts 真实常量；锄边界 = 木锄 IT_HOE_W）
  const UPGRADES: Array<[number, number, number, string]> = [
    [620, 619, B.IT_SWORD_D, '钻石剑'], [621, 619, B.IT_PICK_D, '钻石镐'], [622, 619, B.IT_AXE_D, '钻石斧'],
    [623, 619, B.IT_SHOVEL_D, '钻石锹'], [624, 619, B.IT_HOE_W, '木锄（边界：无钻石锄）'],
    [625, 619, B.IT_DIAMOND_HELMET, '钻石头盔'], [626, 619, B.IT_DIAMOND_CHESTPLATE, '钻石胸甲'],
    [627, 619, B.IT_DIAMOND_LEGGINGS, '钻石护腿'], [628, 619, B.IT_DIAMOND_BOOTS, '钻石靴子'],
  ];
  check(recipes.filter((r: any) => r.out !== 619).length === 9, '升级配方 9 条');
  for (const [out, ingot, base, baseName] of UPGRADES) {
    const r = recipes.find((x: any) => x.out === out);
    check(r != null, `存在 out === ${out} 的升级配方`);
    check(r && cnt(r, ingot) === 1 && cnt(r, base) === 1 && r.ingredients.length === 2,
      `升级配方（out ${out}）= 合金锭 + ${baseName}（ingredients 含 ${base}）`);
  }

  /* —— 4. 熔炼：远古残骸 → 合金碎片 —— */
  check(A.ALLOY_FURNACE && A.ALLOY_FURNACE.in === 617 && A.ALLOY_FURNACE.out === 618,
    `ALLOY_FURNACE in 597 → out 598（实际 ${A.ALLOY_FURNACE?.in} → ${A.ALLOY_FURNACE?.out}）`);

  /* —— 5. ext 方块：远古残骸方块 = 612（ext 段 610/611 之后的第一个空号）—— */
  check(A.ANCIENT_DEBRIS_BLOCK === 612, 'ANCIENT_DEBRIS_BLOCK === 612');

  /* —— 6. blocks.ts 回归 + 主线程挂接可选检测（集成前后都能过）—— */
  check(B.IT_WONDER_COMPASS === 616, 'B.IT_WONDER_COMPASS === 616（blocks.ts 回归）');
  check(B.IT_GOLD_INGOT === 541 && B.IT_SWORD_D === 502 && B.IT_PICK_D === 505 && B.IT_AXE_D === 514 &&
      B.IT_SHOVEL_D === 516 && B.IT_HOE_W === 558 && B.IT_DIAMOND_HELMET === 578 &&
      B.IT_DIAMOND_CHESTPLATE === 579 && B.IT_DIAMOND_LEGGINGS === 580 && B.IT_DIAMOND_BOOTS === 581,
    'blocks.ts 配方基底常量与引用一致（金锭 541 / 钻装 502-581 / 木锄 558）');
  const swordN = (B as any).IT_SWORD_N;
  check(swordN === undefined || swordN === 620, `挂接检测：B.IT_SWORD_N 未定义或 === 620（实际 ${JSON.stringify(swordN)}）`);
  const debrisN = (B as any).IT_ANCIENT_DEBRIS;
  check(debrisN === undefined || debrisN === 617, `挂接检测：B.IT_ANCIENT_DEBRIS 未定义或 === 617（实际 ${JSON.stringify(debrisN)}）`);
  const blkN = (B as any).ANCIENT_DEBRIS_BLOCK;
  check(blkN === undefined || blkN === 612, `挂接检测：B.ANCIENT_DEBRIS_BLOCK 未定义或 === 612（实际 ${JSON.stringify(blkN)}）`);

  /* —— 7. icon：3 个新 kind 像素画 + 调色板；装备配色 NETHERITE_TONE —— */
  const pix = A.ALLOY_ICON_PIXELS as Record<string, string[]>;
  const tones = A.ALLOY_ICON_TONES as Record<string, Record<string, string>>;
  check(new Set(Object.keys(pix)).size === 3 && pix.alloyDebris && pix.alloyScrap && pix.alloyIngot,
    `ALLOY_ICON_PIXELS 含 3 个新 kind（实际 ${Object.keys(pix).join(',')}）`);
  for (const kind of Object.keys(pix)) {
    const rows = pix[kind];
    check(rows.length === 12 && rows.every((row) => row.length === 12), `像素画 ${kind} 12 行 × 每行 12 字符`);
    const pal = tones[kind];
    check(pal != null && typeof pal === 'object', `调色板 ${kind} 存在（ITEM_TONES 键）`);
    const badChar = rows.find((row) => [...row].some((ch) => ch !== '.' && pal[ch] == null)); // '.' = 透明（makePixIcon 规则）
    check(badChar === undefined, `像素画 ${kind} 每个字符都在调色板有定义（. 为透明除外）`);
  }
  check(A.NETHERITE_TONE && typeof A.NETHERITE_TONE.X === 'string' && Object.keys(A.NETHERITE_TONE).length >= 4,
    'NETHERITE_TONE 完整（X 描边色 + 柄部公共色；供 itemTone col 0x4a3f3a 分支使用）');

  console.log(`R29 ALLOY CONTRACTS PASS: ${checks} checks`);
}

run(M);
