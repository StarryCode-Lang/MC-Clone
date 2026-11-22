/* 契约测试：苦力怕（Day14）—— node 直跑：node test/contracts/creeper.ts
 *
 * 覆盖（数值来源 2026-10-27 实抓 minecraft.wiki/w/Creeper）：
 *   1. CREEPER 常量：追击 16 / 点燃 3 格 / 引信 1.5s / 取消 7 格 / 威力 3
 *   2. creeperExplosionDamage：无甲点爆端点 简单 22.5 / 普通 43 / 困难 64.5，
 *      随距离到 7 格线性衰减到 0；和平档兜底简单档；越界档收敛；默认档随当前难度
 *   3. 掉落：mobDrops('creeper') 0–2 火药（注入 random 验端点）、抢夺 III 上限 5；
 *      IT_GUNPOWDER 是物品（isItem true / isBlockItem false）
 *   4. 经验：mobXp('creeper') = 5（敌对档），幼崽 0
 *   5. 实体：spawnMobAt('creeper') → hostile、HP 20、碰撞体 {0.6, 1.7}、模型头+四腿
 *
 * 运行方式：同 difficulty.ts —— rolldown 自打包 + 叶子桩（render/world/lighting/fx/audio/
 * input/interaction/inventory/creative/weather/crops/menus 桩，mobrules/entities/experience/blocks 全真实）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'creeper_entry.ts');
writeFileSync(entryPath, `
import * as MR from '../../src/mobrules';
import * as B from '../../src/blocks';
import { mobXp as mobXpFn } from '../../src/experience';
import { spawnMobAt as spawnMobAtFn, mobs as mobsRef } from '../../src/entities';
export const CREEPER = MR.CREEPER;
export const creeperExplosionDamage = MR.creeperExplosionDamage;
export const mobDrops = MR.mobDrops;
export const mobBody = MR.mobBody;
export const lootingProbe = MR.lootingProbe;
export const setDifficulty = MR.setDifficulty;
export const DIFF_EASY = MR.DIFF_EASY;
export const DIFF_NORMAL = MR.DIFF_NORMAL;
export const DIFF_HARD = MR.DIFF_HARD;
export const DIFF_PEACEFUL = MR.DIFF_PEACEFUL;
export const IT_GUNPOWDER = B.IT_GUNPOWDER;
export const isItem = B.isItem;
export const isBlockItem = B.isBlockItem;
export const ITEMS = B.ITEMS;
export const mobXp = mobXpFn;
export const spawnMobAt = spawnMobAtFn;
export const mobs = mobsRef;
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

const STUB_SOURCE: Record<string, string> = {
  render: 'export const scene = { add() {}, remove() {} };\n' +
    'export const camera = { position: { x: 0, y: 1.62, z: 0, isVector3: true } };',
  world: 'export const chunks = new Map();\n' +
    'export function getBlock() { return 0; }\nexport function setBlock() {}\n' +
    'export function ckey() { return ""; }\nexport function getChunk() { return null; }',
  lighting: 'export function getLightRaw() { return 0; }',
  fx: 'export function spawnParticles() {} export function burst() {}\nexport function emitSmoke() {}\nexport function spawnArrow() {}\nexport function spawnDrop() {}\nexport function spawnProj() {}',
  audio: 'export function playNoise() {}\nexport function playTone() {}\nexport function sndHurt() {}\n' +
    'export function sndMobAt() {} export function sndPatrolHorn() {}\nexport function sndSquid() {}\nexport function sndClick() {}\nexport function sndLand() {}\n' +
    'export function sndSplash() {}\nexport function sndStep() {}',
  input: 'export function _setMouseL() {}\nexport function _setMouseR() {}\nexport function lockPointer() {}\n' +
    'export function releaseGameInput() {}\nexport const sprintLatch = false;',
  interaction: 'export let target = null;\nexport function camDir() { return { x: 0, y: 0, z: 1 }; }',
  inventory: 'export const selIdx = 0;\nexport const slots = [];\nexport function updateHotbar() {}',
  creative: 'export function showToast() {}\nexport function makePixIcon() { return { width: 16, height: 14 }; }',
  weather: 'export const weather = ["clear"];\nexport const wCur = { rain: 0, snow: 0 };',
  crops: 'export function trampleFarmland() {}',
  menus: 'export function heldItem() { return null; }',
};
const leafStubs = {
  name: 'creeper-contracts-leaf-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/')) return null;
    const m = /^\.\/(render|world|lighting|fx|audio|input|interaction|inventory|creative|weather|crops|menus)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { creeper_contracts: entryPath },
  platform: 'node',
  plugins: [leafStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'creeper_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }
const rnd = () => 0; // 掉落数量下限探针

/* —— 1. CREEPER 常量 —— */
check(M.CREEPER.follow === 16 && M.CREEPER.igniteDist === 3 && M.CREEPER.fuse === 1.5
  && M.CREEPER.cancelDist === 7 && M.CREEPER.power === 3,
  'CREEPER constants: follow 16 / ignite 3 / fuse 1.5s / cancel 7 / power 3');

/* —— 2. 伤害曲线（wiki /w/Creeper：Java 无甲点爆 简单 22.5 / 普通 43 / 困难 64.5，7 格线性衰减）—— */
const D = M.creeperExplosionDamage;
check(D(0, M.DIFF_EASY) === 22.5, 'point-blank Easy = 22.5');
check(D(0, M.DIFF_NORMAL) === 43, 'point-blank Normal = 43');
check(D(0, M.DIFF_HARD) === 64.5, 'point-blank Hard = 64.5');
check(D(0, M.DIFF_PEACEFUL) === 22.5, 'Peaceful clamps to Easy endpoint (no creepers exist anyway)');
check(D(0, 9) === 64.5 && D(0, -3) === 22.5, 'out-of-range tiers clamp');
check(D(7, M.DIFF_NORMAL) === 0, 'damage reaches 0 at 7 blocks');
check(Math.abs(D(3.5, M.DIFF_NORMAL) - 21.5) < 1e-9, 'linear falloff midpoint (3.5 blocks = half on Normal)');
check(D(-1, M.DIFF_NORMAL) === 43, 'negative distance clamps to max');
check(Math.abs(D(2, M.DIFF_HARD) - 64.5 * (5 / 7)) < 1e-9, 'Hard at 2 blocks = 64.5 x 5/7');
M.setDifficulty(M.DIFF_HARD);
check(D(0) === 64.5, 'default tier follows current difficulty (Hard)');
M.setDifficulty(M.DIFF_NORMAL);
check(D(0) === 43, 'default tier follows current difficulty (Normal)');

/* —— 3. 掉落（0–2 火药；抢夺每级 +1 上限，III = 0–5）—— */
const G = M.IT_GUNPOWDER;
check(typeof G === 'number' && M.isItem(G) && !M.isBlockItem(G), 'IT_GUNPOWDER is an item, not a block item');
check(M.ITEMS[G] && M.ITEMS[G].name === '火药', 'gunpowder item def (中文名)');
const drops0 = M.mobDrops('creeper', () => 0.999, false, false, 0);
check(drops0.length === 1 && drops0[0]!.type === G && drops0[0]!.count === 2, 'creeper drops 2 gunpowder at random upper bound');
const dropsMin = M.mobDrops('creeper', () => 0, false, false, 0);
check(dropsMin.length === 0, 'creeper drops nothing at random lower bound');
const looted = M.mobDrops('creeper', () => 0.999, false, false, 3);
check(looted.length === 1 && looted[0]!.count === 5, 'Looting III raises gunpowder cap to 5');
const lootedMin = M.mobDrops('creeper', () => 0, false, false, 3);
check(lootedMin.length === 0, 'Looting III keeps 0 lower bound');
check(M.lootingProbe('creeper', 9, () => 0.999)[0]!.count === 5, 'looting clamped to III');

/* —— 4. 经验（敌对档 5 点，幼崽 0）—— */
check(M.mobXp('creeper') === 5, 'creeper kill XP = 5 (hostile tier)');
check(M.mobXp('creeper', true) === 0, 'baby XP = 0');

/* —— 5. 实体（hostile / HP 20 / 碰撞体 / 模型）—— */
M.mobs.length = 0;
const c = M.spawnMobAt(8, 8, 'creeper') as { hostile: boolean; health: number; legs: unknown[]; head: unknown };
check(!!c && c.hostile === true, 'creeper spawns as hostile');
check(c.health === 20, 'creeper HP = 20 (wiki)');
const body = M.mobBody('creeper');
check(body.w === 0.6 && body.h === 1.7, 'creeper body 0.6 x 1.7');
check(c.legs.length === 4 && !!c.head, 'creeper model: 4 legs + head');
M.mobs.length = 0;

console.log(JSON.stringify({ checks, status: 'PASS' }));
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
