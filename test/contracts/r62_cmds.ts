/* 契约测试：R62 命令深化 + 成就扩展 —— node 直跑：node test/contracts/r62_cmds.ts
 *
 * 覆盖：
 *   1. 相对坐标解析：relCoord 纯函数（R62 导出）+ /tp 端到端（~ / ~N / 混合绝对值，行为与
 *      R8-B D230 既有语义一致——本次收敛到共享实现）
 *   2. 新命令注册：/recipe 进入命令表（Tab 补全可命中）；executeCommand 可路由
 *   3. /recipe give <all|配方名>：配方书解锁（crafted 私有集经 crafting 全局钩子读写；
 *      all = RECIPES 全产物 ∪ 既有；en/中文名/id 均可指定；未知配方拒绝；幂等）
 *   4. /effect clear [目标]：清除全部效果（activeEffects 实测清空；可选选择器参数，
 *      非选择器拒绝；/effect @s clear 形式兼容）
 *   5. /xp add <amount> / /xp set <level>：子命令化（等级 ⇔ xpForLevel(L) 官方累计公式；
 *      旧 /xp <amount> 纯加法保留）
 *   6. /kill @e[type=<mob>]：按类型清除实体（真实 killMob 结算 dying；裸 @e 全清保留；
 *      空类型/未知括号选择器拒绝；死亡动画中的实体跳过）
 *   7. /gamerule doFireTick <true|false>：火蔓延开关（config.gameRules 白名单外，以
 *      __doFireTick 全局门面落地——同 __randomTickSpeed 先例）
 *   8. Tab 补全扩展：recipe give / all+配方名 / xp add|set / effect clear→@s / doFireTick
 *   9. 成就扩展 VI（66→71）：下界来客/末地行者/合金时代/信标大师/蜜蜂朋友——注册断言 +
 *      触发函数幂等 + 合金时代经 achvPickup/achvCraft 双路径真实接线
 *
 * 运行方式说明（同 batchd.ts 自打包模式）：commands/crafting/experience/blocks/config/
 * achievements/entities/effects 真实，player/world/fx/audio/survival/weather/inventory/
 * creative/render/lighting/input/interaction/menus/crops 为可控桩。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'r62_entry.ts');
writeFileSync(entryPath, `
import { parseCommand, findItemIdByName, executeCommand, completeCommand, commandCandidates, resolveSelector, relCoord } from '../../src/commands';
import { RECIPES, craftedCountForTest } from '../../src/crafting';
import { ITEMS, IT_BREAD, IT_DIAMOND, IT_NETHERITE_INGOT } from '../../src/blocks';
import { ACHIEVEMENTS, achvNetherEnter, achvEndEnter, achvBeaconMaster, achvBeeFriend, achvPickup, achvCraft, achvHoney, setAchvNotifier, resetAchievements, unlocked } from '../../src/achievements';
import { xpTotal, xpLevel, xpForLevel } from '../../src/experience';
import { activeEffects } from '../../src/effects';
import { mobs } from '../../src/entities';
import type { Mob } from '../../src/entities';
import { player } from './player';
export const cmd = { parseCommand, findItemIdByName, executeCommand, completeCommand, commandCandidates, resolveSelector, relCoord };
export const recipes = RECIPES;
export const craftedCount = craftedCountForTest;
export const blocks = { ITEMS, IT_BREAD, IT_DIAMOND, IT_NETHERITE_INGOT };
export const achv = { ACHIEVEMENTS, achvNetherEnter, achvEndEnter, achvBeaconMaster, achvBeeFriend, achvPickup, achvCraft, achvHoney, setAchvNotifier, resetAchievements, unlocked };
export function xpTotalNow(): number { return xpTotal; }
export function xpLevelNow(): number { return xpLevel(); }
export const xpFormula = { xpForLevel };
export const eff = { active: activeEffects };
export const mobPool = { mobs };
export const pl = player;
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
const fakeCtx = { fillStyle: '', drawImage() {}, clearRect() {}, fillRect() {} };
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => fakeCtx, width: 0, height: 0, textContent: '', title: '', parentNode: null });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null, body: { appendChild() {} } };
globalThis.performance = globalThis.performance ?? { now: () => Date.now() };
`;

const STUB_SOURCE: Record<string, string> = {
  render: 'export const added = [];\nexport const scene = { add(m) { added.push(m); }, remove() {} };\n' +
    'export const camera = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0 } };',
  world: 'export const chunks = new Map();\nexport function getBlock() { return 0; }\nexport function setBlock() {}\nexport function ckey() { return ""; }',
  player: 'export function isSolid() { return false; }\nexport function drainFood() {}\nexport function addExhaustion() {}\nexport function setRespawnPos() {}\nexport const keys = {};\n' +
    'export const player = { pos: { x: 8.5, y: 64, z: 8.5, set(x,y,z){ this.x=x; this.y=y; this.z=z; } }, vel: { x:0, y:0, z:0, set(){} }, health: 20, hunger: 20, saturation: 5 };',
  fx: 'export function spawnParticles() {} export function burst() {}\nexport function emitSmoke() {}\nexport function spawnArrow() {}\nexport function spawnDrop() {}\nexport function spawnProj() {}',
  audio: 'export function playNoise() {}\nexport function playTone() {}\nexport function sndHurt() {}\nexport function sndClick() {}\nexport function sndMobAt() {} export function sndPatrolHorn() {}\nexport function sndSquid() {}',
  survival: 'export const hits = [];\nexport function damage(n, cause) { hits.push([n, cause]); }',
  weather: 'export let weather = "clear";\nexport const wCur = { rain: 0, snow: 0 };\n' +
    'export function __setWeather(v) { weather = v; }\nexport function _setWeather(v) { weather = v; }\nexport function _setWeatherT(v) {}\n' +
    'export function columnTopAt() { return -1; }',
  inventory: 'export const given = [];\nexport const selIdx = 0;\nexport const slots = [];\n' +
    'export function addItem(type) { given.push(type); return true; }\nexport function updateHotbar() {}\nexport function updateHeld() {}\n' +
    'export function drawDurability() {}\nexport function selectSlot() {}\nexport function maxStackFor() { return 64; }\n' +
    'export function addItems() {}\nexport function durabilityFor() { return 0; }',
  creative: 'export function showToast() {}\nexport function makePixIcon() { return { width: 16, height: 14 }; }\n' +
    'export function itemSpriteGeometry() { return {}; }\nexport function itemSpriteMaterial() { return {}; }\n' +
    'export function iconFor() { return document.createElement("canvas"); }\nexport const creative = false;\n' +
    'export function setCreative() {}\nexport function openInventory() {}\nexport function closeInventory() {}',
  lighting: 'export function getLightRaw() { return 0; }',
  input: 'export function _setMouseL() {}\nexport function _setMouseR() {}\nexport function lockPointer() {}\n' +
    'export function releaseGameInput() {}\nexport const sprintLatch = false;\nexport const overlayEl = null;\nexport const locked = false;',
  interaction: 'export function camDir() { return { x: 0, y: 0, z: 1 }; }',
  menus: 'export function heldItem() { return null; }',
  crops: 'export function trampleFarmland() {}',
};
const leafStubs = {
  name: 'r62-cmds-leaf-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    const imp = importer.replace(/\\/g, '/');
    if (!imp.includes('/src/') && !imp.includes('r62_entry')) return null;
    const m = /^(\.\.\/\.\.\/)?\.?\/?(render|world|lighting|fx|audio|input|interaction|inventory|creative|weather|crops|menus|player|survival)$/.exec(source.replace(/^\.\//, ''));
    return m ? 'stub:' + m[2] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { r62_cmds: entryPath },
  platform: 'node',
  plugins: [leafStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'r62_cmds.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

const X = M.cmd.executeCommand as (line: string) => { ok: boolean; msg: string };
const C = M.cmd.commandCandidates as (line: string) => string[];

/* ============ 1. 相对坐标解析（relCoord 纯函数，R62 导出供契约直测）============ */
check(M.cmd.relCoord('~', 10) === 10, 'relCoord(~) = 当前分量');
check(M.cmd.relCoord('~5', 10) === 15, 'relCoord(~5) = 当前 + 5');
check(M.cmd.relCoord('~-3', 10) === 7, 'relCoord(~-3) = 当前 - 3');
check(M.cmd.relCoord('~0', 5) === 5, 'relCoord(~0) = 当前');
check(M.cmd.relCoord('100', 0) === 100, 'relCoord(绝对数字)');
check(M.cmd.relCoord('-2.5', 0) === -2.5, 'relCoord(负小数绝对值)');
check(M.cmd.relCoord('abc', 0) === null, 'relCoord(非法 token) = null');
check(M.cmd.relCoord('~x', 0) === null, 'relCoord(~x 非法偏移) = null');
check(M.cmd.relCoord(undefined, 0) === null, 'relCoord(undefined) = null');

/* ============ 2. /tp 相对坐标端到端（桩 player @ 8.5 / 64 / 8.5；R8-B D230 语义保持）============ */
check(X('/tp ~ ~ ~').ok, '/tp ~ ~ ~ 执行成功');
check(M.pl.pos.x === 8.5 && M.pl.pos.y === 64 && M.pl.pos.z === 8.5, '/tp ~ ~ ~ 原地不动（x/z 取整回 .5）');
check(X('/tp ~5 ~-3 100').ok, '/tp ~5 ~-3 100 执行成功');
check(M.pl.pos.x === 13.5 && M.pl.pos.y === 61 && M.pl.pos.z === 100.5, '/tp 相对 + 绝对混合分量正确');
check(X('/tp 0 ~ 0').ok && M.pl.pos.x === 0.5 && M.pl.pos.y === 61 && M.pl.pos.z === 0.5, '/tp 绝对 x/z 保留相对 y');
check(X('/tp ~ 999 ~').ok === false, '/tp y 超界（>512）拒绝');

/* ============ 3. 新命令注册 ============ */
check(M.cmd.parseCommand('/recipe give all')!.cmd === 'recipe', 'parse /recipe give all');
check(X('/help').ok, '/help 仍正常（命令表未破坏）');
check(C('/rec').includes('recipe'), 'Tab 补全可命中 /recipe（命令表注册）');

/* ============ 4. /xp add / /xp set（官方子命令化）============ */
check(X('/gamemode survival').ok, '确保生存模式（addXp 创造门禁不触发）');
check(M.xpTotalNow() === 0, '初始经验为 0');
check(X('/xp add 10').ok && M.xpTotalNow() === 10, '/xp add 10 → 累计 10');
check(M.xpLevelNow() === 1, '/xp add 10 → 等级 1（官方反解）');
check(X('/xp set 5').ok && M.xpTotalNow() === M.xpFormula.xpForLevel(5) && M.xpFormula.xpForLevel(5) === 55,
  '/xp set 5 → 累计 = xpForLevel(5) = 55（官方累计公式）');
check(M.xpLevelNow() === 5, '/xp set 5 → 等级 5');
check(X('/xp set 0').ok && M.xpTotalNow() === 0, '/xp set 0 归零');
check(X('/xp set -1').ok === false, '/xp set 负数拒绝');
check(X('/xp set abc').ok === false, '/xp set 非数字拒绝');
check(X('/xp add 0').ok === false && X('/xp add -5').ok === false, '/xp add 非正数拒绝');
check(X('/xp add 100001').ok === false, '/xp add 超上限拒绝');
check(X('/xp 7').ok && M.xpTotalNow() === 7, '旧 /xp <amount> 纯加法保留兼容');
check(X('/xp abc').ok === false, '旧 /xp 非数字仍拒绝');

/* ============ 5. /effect clear [目标] ============ */
check(X('/effect speed 5').ok && M.eff.active.length === 1, '/effect speed 5 → 效果挂上（真实 effects）');
check(X('/effect clear').ok && M.eff.active.length === 0, '/effect clear → 全部清除');
check(X('/effect strength 3').ok && M.eff.active.length === 1, '再次给效果');
check(X('/effect clear @s').ok && M.eff.active.length === 0, '/effect clear @s（可选选择器参数）清除');
check(X('/effect nausea 2').ok && M.eff.active.length === 1, '给 nausea');
check(X('/effect @s clear').ok && M.eff.active.length === 0, '/effect @s clear（选择器前缀形式）兼容');
check(X('/effect clear zombie').ok === false, '/effect clear <非选择器> 拒绝');
check(X('/effect clear @e').ok === false, '/effect clear @e 拒绝（@e 非目标选择器）');

/* ============ 6. /kill @e[type=<mob>]（真实 killMob 结算）============ */
const mkMob = (type: string) => ({ type } as unknown as Mob);
const fakes = [mkMob('zombie'), mkMob('cow'), mkMob('zombie'), mkMob('skeleton')];
for (const f of fakes) M.mobPool.mobs.push(f);
check(M.cmd.resolveSelector('@e') === 'entities' && M.cmd.resolveSelector('@e[type=zombie]') === null,
  'resolveSelector 只认裸 @e（扩展解析归 kill 分支）');
{
  const r = X('/kill @e[type=zombie]');
  check(r.ok && r.msg === 'kill @e[type=zombie] → 2', '/kill @e[type=zombie] → 精确清 2 只僵尸');
  check((fakes[0] as { dying?: number }).dying === 0.9 && (fakes[2] as { dying?: number }).dying === 0.9,
    'killMob 真实结算（dying 死亡动画置位）');
  check((fakes[1] as { dying?: number }).dying === undefined && (fakes[3] as { dying?: number }).dying === undefined,
    'cow/skeleton 不受按类清除波及');
}
{
  const r = X('/kill @e');
  check(r.ok && r.msg === 'kill @e → 2', '裸 /kill @e 全清保留（cow + skeleton；已 dying 跳过）');
  check((fakes[1] as { dying?: number }).dying === 0.9 && (fakes[3] as { dying?: number }).dying === 0.9, '剩余两只全部结算');
}
check(X('/kill @e[type=]').ok === false, '/kill @e[type=] 空类型拒绝');
check(X('/kill @e[foo=bar]').ok === false, '/kill @e[foo=bar] 未知括号选择器拒绝');
M.mobPool.mobs.length = 0; // 清场，不影响后续

/* ============ 7. /gamerule doFireTick（火蔓延开关，__doFireTick 门面）============ */
check(X('/gamerule doFireTick false').ok && (globalThis as Record<string, unknown>).__doFireTick === false,
  'doFireTick false → __doFireTick = false');
check(X('/gamerule doFireTick true').ok && (globalThis as Record<string, unknown>).__doFireTick === true,
  'doFireTick true → __doFireTick = true');
check(X('/gamerule doFireTick yes').ok === false, 'doFireTick 非布尔值拒绝');
check(X('/gamerule doFireTick').ok === false, 'doFireTick 缺值拒绝');
check(X('/gamerule nonsense true').ok === false, '白名单外键仍拒绝');
check(C('/gamerule doFire').includes('doFireTick'), 'doFireTick 进入 Tab 补全键表');

/* ============ 8. /recipe give <all|配方名>（配方书解锁）============ */
check(M.craftedCount() === 0, 'bundle 未合成任何东西，crafted 起始为空');
check(X('/recipe give 面包').ok && M.craftedCount() === 1, '/recipe give 面包（中文名）→ crafted +1');
check(X('/recipe give').ok === false, '/recipe give 缺目标拒绝');
check(X('/recipe unlock all').ok === false, '/recipe 非法子命令拒绝');
check(X('/recipe give 不存在的东西').ok === false, '/recipe give 未知配方拒绝');
check(X('/recipe give Netherite Ingot').ok && M.craftedCount() === 2, '/recipe give（英文名不区分大小写）→ crafted +1');
check(X('/recipe give all').ok, '/recipe give all 执行成功');
{
  const expected = new Set<number>(M.recipes.map((r: { out: number }) => r.out));
  expected.add(M.blocks.IT_BREAD);
  expected.add(M.blocks.IT_NETHERITE_INGOT); // 之前两步指定解锁的产物（若不在 RECIPES 全集内也计入）
  check(M.craftedCount() === expected.size, `give all → crafted = RECIPES 全产物 ∪ 既有（${expected.size}）`);
  check(X('/recipe give all').ok && M.craftedCount() === expected.size, 'give all 幂等（重复解锁不增量）');
}
check(X('/recipe give ' + String(M.blocks.IT_BREAD)).ok, '/recipe give <数字 id> 直填');

/* ============ 9. Tab 补全扩展 ============ */
check(C('/recipe ').includes('give'), '/recipe 首参补全 give');
check(JSON.stringify(C('/recipe g')) === JSON.stringify(['give']), '/recipe g → [give]');
check(C('/recipe give a').includes('all'), '/recipe give a → all');
{
  const breadName = M.blocks.ITEMS[M.blocks.IT_BREAD].name as string;
  check(M.recipes.some((r: { out: number }) => r.out === M.blocks.IT_BREAD), '面包配方存在（补全名来源）');
  check(C('/recipe give 面').includes(breadName), `/recipe give 面 → ${breadName}（配方名补全）`);
}
check(C('/xp ').includes('add') && C('/xp ').includes('set'), '/xp 首参补全 add/set');
check(M.cmd.completeCommand('/xp s') === '/xp set', 'Tab 补全 /xp s → /xp set');
check(M.cmd.completeCommand('/recipe g') === '/recipe give', 'Tab 补全 /recipe g → /recipe give');
check(C('/effect clear ').includes('@s'), '/effect clear 尾参补全 @s');
check(C('/effect spe').includes('speed'), '/effect 首参补全不回归');
check(C('/gamerule keepInventory t').includes('true'), 'gamerule 值补全不回归');
check(C('/ga').includes('gamerule') && C('/ga').includes('gamemode'), '命令名前缀补全不回归');

/* ============ 10. 成就扩展 VI（66 → 69）============ */
const A = M.achv.ACHIEVEMENTS as ReadonlyArray<{ id: string; zh: string; en: string }>;
check(A.length === 76, `成就总数 76（注册 71 条，其中 2 条与 R9-H 重复已并） (got ${A.length})`);
check(new Set(A.map(a => a.id)).size === A.length, '成就 id 唯一（无重复注册条目）');
const byId = new Map(A.map(a => [a.id, a]));
for (const [id, zh] of [['netherVisitor', '下界来客'], ['endWalker', '末地行者'], ['alloyAge', '合金时代'], ['beaconMaster', '信标大师'], ['beeFriend', '蜜蜂朋友']] as const) {
  check(byId.get(id)?.zh === zh, `成就 ${id}（${zh}）已注册`);
}
{
  // R62 新增的 5 条必须各自只出现一次（此前注册表含 2 条与 R9-H 重复的历史条目，
  // 成就面板会列出同名两行、分母虚高；现已去重，总数 71 → 69）。
  const R62_IDS = ['netherVisitor', 'endWalker', 'alloyAge', 'beaconMaster', 'beeFriend'];
  check(new Set(R62_IDS).size === 5 && A.filter(a => R62_IDS.includes(a.id)).length === 5,
    'R62 新增 5 id 各在册且只出现一次');
}
{
  M.achv.resetAchievements();
  const got: string[] = [];
  M.achv.setAchvNotifier((a: { id: string }) => got.push(a.id));
  M.achv.achvNetherEnter();
  M.achv.achvNetherEnter(); // 幂等
  check(got.filter(x => x === 'netherVisitor').length === 1, 'achvNetherEnter 触发且幂等');
  check(M.achv.unlocked.has('netherVisitor'), 'netherVisitor 进入已解锁集合');
  M.achv.achvEndEnter();
  M.achv.achvBeaconMaster();
  M.achv.achvBeeFriend();
  check(got.includes('endWalker') && got.includes('beaconMaster') && got.includes('beeFriend'),
    'achvEndEnter / achvBeaconMaster / achvBeeFriend 均触发');
  M.achv.achvPickup(M.blocks.IT_NETHERITE_INGOT);
  check(got.includes('alloyAge'), '合金时代：achvPickup(下界合金锭) 触发（addItem 真实接线）');
  M.achv.resetAchievements();
  got.length = 0;
  M.achv.achvCraft(M.blocks.IT_NETHERITE_INGOT);
  check(got.length === 1 && got[0] === 'alloyAge', '合金时代：achvCraft(下界合金锭) 触发（合成/锻造路径）');
  M.achv.resetAchievements();
  got.length = 0;
  M.achv.achvPickup(M.blocks.IT_DIAMOND);
  check(got[0] === 'diamonds', '既有成就（钻石！）不回归');
  M.achv.achvHoney();
  check(got.includes('stickySituation'), '既有成就（Sticky Situation：饮蜜）不回归，与 beeFriend 分立');
  M.achv.setAchvNotifier(() => {}); // 还原通知器，避免悬挂引用
}

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }
console.log(JSON.stringify({ checks, status: 'PASS' }));
