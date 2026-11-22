/* 契约测试：展示框（Day16）/ 成就（Day17）/ 雷暴闪电（Day18）—— node 直跑：node test/contracts/batchc.ts
 *
 * 覆盖（数值来源 2026-10-27 实抓 minecraft.wiki：/w/Item_Frame、/w/Lightning、/w/Achievement）：
 *   1. 展示框：支撑判定（6 邻至少一实心）、放入/取出/更换内容、支撑消失连框带物掉落、
 *      popFrame 返回内容、存档序列化 roundtrip（save.ts 全局钩子同型）
 *   2. 成就：10 项注册表、拾取/合成/击杀/附魔/开背包触发、幂等（重复触发不重复解锁）、
 *      未知 id 安全、通知回调注入、序列化 roundtrip
 *   3. 雷暴：lightningRoll 调度（仅暴雨、阈值 dt/THUNDER_MEAN、注入 random 端点）、
 *      updateLightning 确定性落雷（Math.random 注入）+ 命中判定 2 格内 5 点伤害
 *      （官方 Lightning 伤害可被护甲减免 → generic 类别）
 *
 * 运行方式：同 difficulty.ts —— rolldown 自打包；frames/achievements/lightning 真实代码，
 * world/player/fx/creative/render/audio/survival/weather 为可控桩（stub 内建可观察状态）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'batchc_entry.ts');
writeFileSync(entryPath, `
import * as FR from '../../src/frames';
import * as AC from '../../src/achievements';
import * as LI from '../../src/lightning';
import * as B from '../../src/blocks';
import { __setCell, __resetCells } from './world';
import { dropped } from './fx';
import { hits } from './survival';
import { added } from './render';
import { __setWeather, wCur } from './weather';
import { player as stubPlayer } from './player';
export const frames = FR;
export const achv = AC;
export const lightning = LI;
export const blocks = B;
export const worldStub = { __setCell, __resetCells };
export const fxStub = { dropped };
export const survStub = { hits };
export const sceneStub = { added };
export const weatherStub = { __setWeather, wCur };
export const playerStub = stubPlayer;
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
const fakeCtx = { fillStyle: '', drawImage() {}, clearRect() {}, fillRect() {} };
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => fakeCtx, width: 0, height: 0, textContent: '', title: '', parentNode: null });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null };
`;

/* 桩自带可观察状态：world 内存方块表 / fx 掉落捕获 / survival 伤害捕获 / render 场景计数 / weather 可写 */
const STUB_SOURCE: Record<string, string> = {
  world: 'const cells = new Map();\n' +
    'export function getBlock(x, y, z) { return cells.get(x + "," + y + "," + z) ?? 0; }\n' +
    'export function setBlock(x, y, z, t) { if (t) cells.set(x + "," + y + "," + z, t); else cells.delete(x + "," + y + "," + z); }\n' +
    'export function __setCell(x, y, z, t) { setBlock(x, y, z, t); }\n' +
    'export function __resetCells() { cells.clear(); }\n' +
    'export const chunks = new Map();\nexport function ckey() { return ""; }',
  player: 'export function isSolid(t) { return t === 1; } // 桩：1 = 实心（石头）\n' +
    'export function drainFood() {}\nexport function addExhaustion() {}\n' +
    'export const keys = {};\n' +
    'export const player = { pos: { x: 8.5, y: 64, z: 8.5 }, vel: { x: 0, y: 0, z: 0 } };',
  fx: 'export const dropped = [];\nexport function spawnDrop(x, y, z, type) { dropped.push(type); }\n' +
    'export function burst() {}\nexport function emitSmoke() {}\nexport function spawnArrow() {}\nexport function spawnProj() {}\nexport function spawnParticles() {}',
  creative: 'export function itemSpriteGeometry(t) { return { t }; }\nexport function itemSpriteMaterial(t) { return { t }; }\n' +
    'export function showToast() {}\nexport function makePixIcon() { return { width: 16, height: 14 }; }',
  render: 'export const added = [];\nexport const scene = { add(m) { added.push(m); }, remove() {} };\n' +
    'export const camera = { position: { x: 0, y: 64, z: 0 } };',
  audio: 'export function playNoise() {}\nexport function playTone() {}\nexport function sndHurt() {}\nexport function sndMobAt() {} export function sndPatrolHorn() {}\nexport function sndSquid() {}',
  survival: 'export const hits = [];\nexport function damage(n, cause) { hits.push([n, cause]); }',
  weather: 'export let weather = "sunny";\nexport const wCur = { rain: 0, snow: 0 };\n' +
    'export function __setWeather(v) { weather = v; }\nexport function columnTopAt() { return 64; }\n' +
    'export const wstat = {};',
  lighting: 'export function getLightRaw() { return 0; }',
  input: 'export function _setMouseL() {}\nexport function _setMouseR() {}\nexport function lockPointer() {}\n' +
    'export function releaseGameInput() {}\nexport const sprintLatch = false;',
  interaction: 'export function camDir() { return { x: 0, y: 0, z: 1 }; }',
  inventory: 'export const selIdx = 0;\nexport const slots = [];',
  menus: 'export function heldItem() { return null; }',
};
const leafStubs = {
  name: 'batchc-leaf-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    const imp = importer.replace(/\\/g, '/');
    // 拦截来自 src/ 与打包入口（node_modules/.tmp/batchc_entry.ts）的叶子模块引用
    if (!imp.includes('/src/') && !imp.includes('batchc_entry')) return null;
    const m = /^(\.\.\/\.\.\/)?\.?\/?(render|world|lighting|fx|audio|input|interaction|inventory|creative|weather|crops|menus|player|survival)$/.exec(source.replace(/^\.\//, ''));
    return m ? 'stub:' + m[2] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { batchc: entryPath },
  platform: 'node',
  plugins: [leafStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'batchc.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);
const FR = M.frames as typeof import('../../src/frames');
const AC = M.achv as typeof import('../../src/achievements');
const LI = M.lightning as typeof import('../../src/lightning');

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

/* ============ 1. 展示框（Day16）============ */
M.worldStub.__resetCells();
FR.resetFramesRuntime();
check(!FR.frameSupportOk(5, 5, 5), 'no support: all six neighbors air');
M.worldStub.__setCell(6, 5, 5, 1); // 石头支撑
check(FR.frameSupportOk(5, 5, 5), 'support: +x neighbor solid');
M.worldStub.__setCell(5, 5, 5, 238); // 放置展示框
check(FR.setFrameItem(5, 5, 5, 280) === true, 'setFrameItem accepts a valid item id');
check(FR.frameItem(5, 5, 5) === 280, 'frameItem returns displayed item');
check(FR.setFrameItem(5, 5, 5, 280) === false, 'same item again: no-op');
check(FR.setFrameItem(5, 5, 5, 5) === false, 'non-item id rejected');
M.fxStub.dropped.length = 0;
M.worldStub.__setCell(6, 5, 5, 0); // 挖掉支撑
FR.frameSupportGone(5, 5, 5);
check(M.fxStub.dropped.includes(238), 'support gone: frame block drops');
check(M.fxStub.dropped.includes(280), 'support gone: displayed item drops too');
check(FR.frameItem(5, 5, 5) === 0, 'frame record cleared after pop');
// popFrame：直接破坏框
M.worldStub.__setCell(10, 5, 5, 238);
FR.setFrameItem(10, 5, 5, 284);
check(FR.popFrame(10, 5, 5) === 284, 'popFrame returns displayed item');
check(FR.popFrame(10, 5, 5) === 0, 'popFrame second time: 0');
// 序列化 roundtrip
FR.setFrameItem(11, 6, 7, M.blocks.IT_REDSTONE);
const snap = (globalThis as Record<string, unknown>).__frameSerializer as () => Record<string, number>;
const saved = snap();
check(saved['11,6,7'] === M.blocks.IT_REDSTONE, 'frame serializer emits key -> item');
FR.resetFramesRuntime();
(FR as unknown as { restoreFrames: (o: unknown) => void }).restoreFrames(saved);
check(FR.frameItem(11, 6, 7) === M.blocks.IT_REDSTONE, 'restoreFrames roundtrip');

/* ============ 2. 成就（Day17）============ */
AC.resetAchievements();
const toast: string[] = [];
AC.setAchvNotifier((a) => toast.push(a.id));
check(AC.ACHIEVEMENTS.length === 76, '76 achievements registered (R9-H … R39 追加后口径)');
check(new Set(AC.ACHIEVEMENTS.map(a => a.id)).size === AC.ACHIEVEMENTS.length,
  'achievement ids unique (no duplicate registry entries — 面板不重复列、分母不为真)');
check(AC.ACHIEVEMENTS.some(a => a.id === 'gettingWood' && a.en === 'Getting Wood'), 'registry keeps official ids/names');
AC.achvPickup(4); // LOG=4（blocktables）
check(AC.unlocked.has('gettingWood') && toast[0] === 'gettingWood', 'picking up log unlocks Getting Wood (notifier fired)');
AC.achvPickup(4);
check(toast.length === 1, 'idempotent: repeat pickup does not re-fire');
AC.achvCraft(239); // CRAFTING_TABLE
AC.achvCraft(M.blocks.IT_PICK_S); // 石镐
AC.achvCraft(47);  // FURNACE
check(AC.unlocked.has('benchmarking') && AC.unlocked.has('timeToMine') && AC.unlocked.has('hotTopic'),
  'crafting table / stone pick / furnace unlock their achievements');
AC.achvKill('creeper');
check(AC.unlocked.has('monsterHunter'), 'killing a creeper unlocks Monster Hunter');
AC.achvKill('pig');
check(!AC.unlocked.has('monsterHunter') || toast.filter(t => t === 'monsterHunter').length === 1, 'passive kill does not re-trigger');
AC.achvEnchant();
AC.achvOpenInventory();
check(AC.unlocked.has('enchanter') && AC.unlocked.has('takingInventory'), 'enchanting + inventory unlock');
AC.achvPickup(3); // 非成就物品（STONE=3）
check(AC.unlocked.size === 7, '7 of 10 unlocked so far (wood/table/pick/furnace/kill/enchant/inv)');
// 序列化 roundtrip
const achvSnap = (globalThis as Record<string, unknown>).__achvSerializer as () => string[];
const achvSaved = achvSnap();
AC.resetAchievements();
(AC as unknown as { restoreAchievements: (o: unknown) => void }).restoreAchievements(achvSaved);
check(AC.unlocked.has('diamonds') === false && AC.unlocked.has('gettingWood') === true, 'restore roundtrip keeps unlocked set');
(AC as unknown as { restoreAchievements: (o: unknown) => void }).restoreAchievements(['bogus', 42, 'diamonds']);
check(AC.unlocked.has('diamonds') && AC.unlocked.size === 1, 'invalid entries filtered on restore');
AC.resetAchievements();
AC.setAchvNotifier(() => {});

/* ============ 3. 雷暴闪电（Day18）============ */
check(LI.THUNDER_MEAN === 20 && LI.LIGHTNING_DAMAGE === 5 && LI.LIGHTNING_RADIUS === 2,
  'constants: mean 20s / 5 damage / 2-block radius');
check(LI.lightningRoll(0.1, false, 1, () => 0) === false, 'no strike when not raining');
check(LI.lightningRoll(0.1, true, 0, () => 0) === false, 'no strike when rain intensity 0');
check(LI.lightningRoll(0.1, true, 1, () => 0) === true, 'strike when random below dt/MEAN threshold');
check(LI.lightningRoll(0.1, true, 1, () => 0.5) === false, 'no strike when random above threshold (0.1/20 = 0.005)');
check(LI.lightningRoll(20, true, 1, () => 0.999) === true, 'full-interval frame strikes almost surely');
// 确定性落雷：Math.random 注入序列 —— 第 1 次取 ang=0，第 2 次取 r=0（贴身落雷）
const realRandom = Math.random;
Math.random = () => 0;
M.survStub.hits.length = 0;
M.weatherStub.__setWeather('rain');
M.weatherStub.wCur.rain = 1;
const addedBefore = M.sceneStub.added.length;
LI.updateLightning(0.1); // 落点 = (floor(12.5)+0.5, 64, floor(8.5)+0.5) = (12.5, 64, 8.5) = 玩家位置
check(M.sceneStub.added.length === addedBefore + 1, 'bolt mesh spawned on strike');
check(M.survStub.hits.length === 1 && M.survStub.hits[0]![0] === 5 && M.survStub.hits[0]![1] === 'causeLightning',
  'direct hit deals 5 damage with causeLightning (generic kind, armor-reducible)');
// 远雷不伤：r 偏移到 20 格外（random 0.5 → ang=π、r=10）
Math.random = () => 0.5;
M.survStub.hits.length = 0;
LI.updateLightning(0.1);
check(M.survStub.hits.length === 0, 'strike 10 blocks away: no damage');
// 不降雨不落雷
M.weatherStub.__setWeather('sunny');
M.weatherStub.wCur.rain = 0;
Math.random = () => 0;
M.survStub.hits.length = 0;
LI.updateLightning(0.1);
check(M.survStub.hits.length === 0, 'sunny: no strike');
Math.random = realRandom;
M.weatherStub.__setWeather('sunny');
LI.resetLightningRuntime();

console.log(JSON.stringify({ checks, status: 'PASS' }));
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
