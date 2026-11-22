/* 契约测试：R58 繁殖深化 + 动物 AI 深化 —— node 直跑：node test/contracts/batch_r58.ts
 *
 * 覆盖（官方口径 minecraft.wiki/w/Breeding、/w/Sheep、/w/Chicken、/w/Cow、/w/Pig，2026-11）：
 *   1. 繁殖冷却（官方 BreedCooldown 6000 tick = 300s）：配对后双亲进入冷却、冷却内喂食拒绝
 *      （不可再求爱）、冷却清零后恢复；幼崽喂食仍走加速成长
 *   2. 求爱汇合（官方 LoveMode 汇合近似）：双方求爱时互相靠近（>8 格也能汇合），进入 8 格
 *      由 tryBreed 配对产崽，幼崽带运行时 parent 引用
 *   3. 幼崽跟随父母（官方 FollowParentGoal）：8 格内跟随、超距停走、父母死亡清引用
 *   4. 羊吃草（官方 SheepEatGrass）：全体羊 60–120s 低头吃脚下草方块（GRASS→DIRT），
 *      剪过的羊吃草恢复羊毛（长回当前 color）、吃草不掉羊毛；脚下无草空转
 *   5. 鸡下蛋（官方 Chicken）：6000–12000 tick = 300–600s 一枚（R58 对齐官方口径），
 *      下蛋后重掷间隔；eggTimer 运行时字段不落档
 *   6. panic（官方 PanicGoal）：牛/羊/猪/鸡受伤 → 3s 随机方向快逃（hash2 掷一次并保持，
 *      flee 归零自动清除、再受伤重掷）；非名单生物（村民）与敌对生物不掷 panic；
 *      panicYaw 纯函数端点与环绕
 *   7. mob_save 兼容：breedCd/eggTimer/parent 均为运行时字段不落档——快照保持紧凑数组
 *      （baby flag 走既有 bit1），roundtrip 全恢复且运行时字段为缺省
 *
 * 运行方式（自打包，同 dye_sheep.ts/nether.ts）：src 业务模块以无扩展名说明符互相引用，
 * config.ts 顶层访问 location/localStorage，Node 原生 import 无法解析；用项目自带的 rolldown
 * 打包为单文件 ESM 再 import。render/player/audio/lighting/interaction/survival/inventory/
 * creative/input/armor/weather 以桩模块替换；world 用 Map 存根（可写入草方块驱动吃草判定）、
 * fx 桩记录 spawnDrop 观察鸡蛋；blocks/mobrules/entities/mob_models/worldgen 全走真实代码。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：只聚合被测符号（无顶层逻辑）—— */
const entryPath = path.join(tmpDir, 'batch_r58_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import {
  mobs, spawnMobAt, updateMobs, feedMob, shearMob, applyShearedLook, killMob, serializeMobs, restoreMobs, sheepWoolHex,
} from '../../src/entities';
import {
  BREED_COOLDOWN, LOVE_SECONDS, PANIC_SECONDS, PANIC_TYPES, panicYaw, EAT_GRASS_MIN, EAT_GRASS_MAX,
  EGG_DELAY_MIN, EGG_DELAY_MAX, BABY_FOLLOW_RANGE, BABY_FOLLOW_STOP, LOVE_SEEK_RANGE, canPair, eatGrassDelay, eggDelay,
} from '../../src/mobrules';
import { setWorldGenContext } from '../../src/worldgen';
export { B, mobs, spawnMobAt, updateMobs, feedMob, shearMob, applyShearedLook, killMob, serializeMobs, restoreMobs, sheepWoolHex,
  BREED_COOLDOWN, LOVE_SECONDS, PANIC_SECONDS, PANIC_TYPES, panicYaw, EAT_GRASS_MIN, EAT_GRASS_MAX,
  EGG_DELAY_MIN, EGG_DELAY_MAX, BABY_FOLLOW_RANGE, BABY_FOLLOW_STOP, LOVE_SEEK_RANGE, canPair, eatGrassDelay, eggDelay, setWorldGenContext };
`);

/* —— DOM / 浏览器全局 shim（config.ts 顶层需要；打包 banner 在模块求值前注入）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0, innerHTML: '' });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/* —— 渲染 / UI 依赖桩（同 dye_sheep 契约；world 换成 Map 存根、fx 记录 spawnDrop）—— */
const STUB_SOURCE: Record<string, string> = {
  render: 'export const scene = { add() {}, remove() {} };\n' +
    'export const camera = { position: { x: 0, y: 1.62, z: 0, isVector3: true } };',
  player: 'const player = { pos: { x: 0, y: 64, z: 0 }, vel: { x: 0, y: 0, z: 0 } };\n' +
    'export function drainFood() {}\nexport function addExhaustion() {}\n' +
    '(globalThis).__r58StubPlayer = player;\n' +
    'export const keys = {};\nexport function isSolid() { return false; }\nexport { player };',
  world: 'const store = new Map();\n' +
    'const keyOf = (x, y, z) => x + "," + y + "," + z;\n' +
    'export function getBlock(x, y, z) { return store.get(keyOf(x, y, z)) ?? 0; }\n' +
    'export function setBlock(x, y, z, v) { if (v === 0) store.delete(keyOf(x, y, z)); else store.set(keyOf(x, y, z), v); }\n' +
    '(globalThis).__r58world = { getBlock, setBlock };\n' +
    'export const chunks = new Map();',
  fx: 'export function spawnParticles() {} export function burst() {} export function emitSmoke() {}\n' +
    'export function spawnArrow() {} export function spawnProj() {}\n' +
    '(globalThis).__r58drops = [];\n' +
    'export function spawnDrop(x, y, z, t) { (globalThis).__r58drops.push({ x, y, z, t }); }',
  audio: 'export function playTone() {} export function sndMobAt() {} export function sndPatrolHorn() {}\nexport function sndSquid() {} export function sndClick() {} export function playNoise() {}\nexport function setRainAmbient() {}',
  weather: 'export const weather = ["clear"];\nexport const wCur = { rain: 0, snow: 0 };',
  lighting: 'export function getLightRaw() { return 0; }',
  interaction: 'export function camDir() { return { x: 0, y: 0, z: -1 }; }',
  survival: 'export function damage() {}',
  inventory: 'export const slots = new Array(9).fill(null); export const selIdx = 0;\n' +
    'export function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}\n' +
    'export function returnStackToHotbar() { return false; } export function swapSelectedWith() {}\n' +
    'export function addStackAtomic() { return false; }',
  creative: 'export function showToast() {} export function iconFor() { return null; }',
  input: 'export function _setMouseL() {} export function _setMouseR() {}\n' +
    'export function lockPointer() {} export function releaseGameInput() {}\n' +
    'export const overlayEl = { style: {} };',
  armor: 'export const ARMOR_SLOT_COUNT = 4; export const armorSlots = [null, null, null, null];\n' +
    'export function unequipArmor() {}',
};
const stubs = {
  name: 'batch-r58-contracts-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/')) return null;
    const m = /^\.\/(render|player|world|fx|audio|lighting|interaction|survival|inventory|creative|input|armor)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { batch_r58_contracts: entryPath },
  platform: 'node',
  plugins: [stubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'batch_r58_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);
const {
  B, mobs, spawnMobAt, updateMobs, feedMob, shearMob, applyShearedLook, killMob, serializeMobs, restoreMobs, sheepWoolHex,
  BREED_COOLDOWN, LOVE_SECONDS, PANIC_SECONDS, PANIC_TYPES, panicYaw, EAT_GRASS_MIN, EAT_GRASS_MAX,
  EGG_DELAY_MIN, EGG_DELAY_MAX, BABY_FOLLOW_RANGE, BABY_FOLLOW_STOP, LOVE_SEEK_RANGE, canPair, eatGrassDelay, eggDelay,
  setWorldGenContext,
} = M as {
  B: typeof import('../../src/blocks');
  mobs: import('../../src/entities')['mobs'];
  spawnMobAt: typeof import('../../src/entities')['spawnMobAt'];
  updateMobs: typeof import('../../src/entities')['updateMobs'];
  feedMob: typeof import('../../src/entities')['feedMob'];
  shearMob: typeof import('../../src/entities')['shearMob'];
  applyShearedLook: typeof import('../../src/entities')['applyShearedLook'];
  killMob: typeof import('../../src/entities')['killMob'];
  serializeMobs: typeof import('../../src/entities')['serializeMobs'];
  restoreMobs: typeof import('../../src/entities')['restoreMobs'];
  sheepWoolHex: typeof import('../../src/entities')['sheepWoolHex'];
  BREED_COOLDOWN: number;
  LOVE_SECONDS: number;
  PANIC_SECONDS: number;
  PANIC_TYPES: readonly string[];
  panicYaw: (r: number) => number;
  EAT_GRASS_MIN: number; EAT_GRASS_MAX: number;
  EGG_DELAY_MIN: number; EGG_DELAY_MAX: number;
  BABY_FOLLOW_RANGE: number; BABY_FOLLOW_STOP: number;
  LOVE_SEEK_RANGE: number;
  canPair: typeof import('../../src/mobrules')['canPair'];
  eatGrassDelay: (random?: () => number) => number;
  eggDelay: (random?: () => number) => number;
  setWorldGenContext: typeof import('../../src/worldgen')['setWorldGenContext'];
};

let checks = 0;
const check = (ok: boolean, msg: string) => { checks++; assert.ok(ok, msg); };

setWorldGenContext(1337, false);
const W = (globalThis as Record<string, unknown>).__r58world as {
  getBlock: (x: number, y: number, z: number) => number;
  setBlock: (x: number, y: number, z: number, v: number) => void;
};
const drops = (globalThis as Record<string, unknown>).__r58drops as Array<{ x: number; y: number; z: number; t: number }>;
const dist2d = (a: { pos: { x: number; z: number } }, b: { pos: { x: number; z: number } }) =>
  Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
const TAU = Math.PI * 2;

/* ===== 1. 繁殖冷却（官方 BreedCooldown 6000 tick = 300s） ===== */
{
  mobs.length = 0;
  check(BREED_COOLDOWN === 300, `BREED_COOLDOWN = 300s = official 6000 ticks (got ${BREED_COOLDOWN})`);
  check(LOVE_SECONDS === 30, 'LOVE_SECONDS = 30s (official 600 tick in-love)');
  const a = spawnMobAt(4, 4, 'cow');
  const b = spawnMobAt(5, 4, 'cow');
  check(feedMob(a, B.IT_WHEAT) === 'love' && feedMob(b, B.IT_WHEAT) === 'love', 'both fed cows enter love');
  updateMobs(0.1); // breedTick 初始 0 → 首帧内 tryBreed 配对
  const baby = mobs.find(m => m.baby === true);
  check(!!baby && a.breedCd === BREED_COOLDOWN && b.breedCd === BREED_COOLDOWN && (a.loveT ?? 0) === 0,
    'pairing -> baby + both parents enter the 5-minute cooldown');
  check(feedMob(a, B.IT_WHEAT) === 'refuse' && (a.loveT ?? 0) === 0,
    'feeding during cooldown is refused (cannot re-enter love)');
  a.breedCd = 0;
  check(feedMob(a, B.IT_WHEAT) === 'love', 'cooldown expired -> the animal can enter love again');
  check(feedMob(baby!, B.IT_WHEAT) === 'baby' && (baby!.growT ?? 0) < 1200,
    'feeding the baby still speeds up growth (love path untouched)');
}

/* ===== 2. 求爱汇合（官方 LoveMode：双方求爱时互相靠近 → 8 格内配对） ===== */
{
  mobs.length = 0;
  const a = spawnMobAt(4, 4, 'sheep');
  const b = spawnMobAt(10, 10, 'sheep');
  const d0 = dist2d(a, b);
  check(d0 > 8 && d0 <= LOVE_SEEK_RANGE, `pair starts beyond the 8-block pairing range but within seek range (${d0.toFixed(2)})`);
  check(feedMob(a, B.IT_WHEAT) === 'love' && feedMob(b, B.IT_WHEAT) === 'love', 'both sheep in love');
  updateMobs(0.4); // breedTick 尚未到点（上节后剩 0.4）→ 本帧只走汇合移动
  const d1 = dist2d(a, b);
  check(d1 < d0 - 0.3 && a.moving === true && b.moving === true,
    `in-love sheep close in on each other (${d0.toFixed(2)} -> ${d1.toFixed(2)})`);
  updateMobs(0.4); // breedTick 到点 → 8 格内 tryBreed 配对
  const baby = mobs.find(m => m.baby === true);
  check(!!baby, 'seeking pair breeds once within 8 blocks (tryBreed)');
  check(baby!.parent === a || baby!.parent === b, 'baby holds a runtime parent reference');
  check(a.breedCd === BREED_COOLDOWN && b.breedCd === BREED_COOLDOWN, 'both parents cooldown after seek-pairing');
  check(canPair({ type: 'sheep', loveT: 1 }, { type: 'sheep', loveT: 1 }, 8) && !canPair({ type: 'sheep', loveT: 1 }, { type: 'sheep', loveT: 1 }, 8.5),
    'canPair boundary stays at 8 blocks');
}

/* ===== 3. 幼崽跟随父母（官方 FollowParentGoal：8 格内跟随、贴身停、父母死亡清引用） ===== */
{
  const baby = mobs.find(m => m.baby === true)!;
  const p = baby.parent!;
  check(BABY_FOLLOW_RANGE === 8 && BABY_FOLLOW_STOP === 2.2, 'BABY_FOLLOW constants = 8 / 2.2');
  p.timer = 5; p.moving = false; // 冻结父本游走，只考察幼崽位移
  baby.timer = 5; // 冻结常规游走，只考察跟随分支
  baby.pos.set(p.pos.x + 5, p.pos.y, p.pos.z);
  const d0 = dist2d(baby, p);
  updateMobs(0.3);
  const d1 = dist2d(baby, p);
  check(d1 < d0 - 0.2 && baby.moving === true, `baby follows its parent within 8 blocks (${d0.toFixed(2)} -> ${d1.toFixed(2)})`);
  baby.timer = 5;
  baby.vel.set(0, 0, 0);
  baby.moving = false; // 跟随目标刚停（goal 停止语义）；超距后 timer 到点前不再推进
  baby.pos.set(p.pos.x + 10, p.pos.y, p.pos.z);
  p.timer = 5; p.moving = false;
  updateMobs(0.3);
  check(Math.abs(dist2d(baby, p) - 10) < 0.01 && baby.moving === false,
    'baby beyond 8 blocks does not chase the parent (falls back to wander-idle)');
  killMob(p);
  updateMobs(0.05);
  check(baby.parent === undefined, 'parent reference cleared once the parent dies (runtime-only)');
}

/* ===== 4. 羊吃草（官方 SheepEatGrass：全体羊 60–120s，GRASS→DIRT，剪过的恢复羊毛） ===== */
{
  mobs.length = 0;
  const sh = spawnMobAt(4, 4, 'sheep');
  sh.timer = 5;
  sh.color = 0; applyShearedLook(sh);
  const underBy = () => Math.floor(sh.pos.y - 0.5);
  W.setBlock(4, underBy(), 4, B.GRASS);
  sh.eatT = 0.01;
  updateMobs(0.05);
  check(W.getBlock(4, underBy(), 4) === B.DIRT, 'woolly sheep eats the grass block underfoot -> dirt (SheepEatGrass)');
  check(sh.sheared !== true && sh.eatT! >= EAT_GRASS_MIN && sh.eatT! <= EAT_GRASS_MAX,
    `wool kept, no wool dropped; next eat delay re-rolled into 60..120s (${sh.eatT!.toFixed(0)})`);
  check(shearMob(sh, () => 0.5) === 2 && sh.sheared === true, 'sheared for the regrow case');
  W.setBlock(4, underBy(), 4, B.GRASS);
  sh.eatT = 0.01; sh.grazeT = 999; // 既有快速恢复通道不参与，考察 R58 统一吃草通道
  updateMobs(0.05);
  check(W.getBlock(4, underBy(), 4) === B.DIRT && sh.sheared === false, 'sheared sheep regrows its wool by eating grass');
  check(sh.woolMat!.base.getHex() === sheepWoolHex(sh.color ?? 0), 'regrown wool keeps the sheep color');
  sh.eatT = 0.01;
  updateMobs(0.05);
  check(sh.sheared === false && W.getBlock(4, underBy(), 4) !== B.GRASS,
    'no grass underfoot -> nothing eaten (woolly sheep unchanged)');
  check(EAT_GRASS_MIN === 60 && EAT_GRASS_MAX === 120, 'EAT_GRASS range = 60..120s');
  check(eatGrassDelay(() => 0) === 60 && eatGrassDelay(() => 1) === 120, 'eatGrassDelay endpoints');
}

/* ===== 5. 鸡下蛋（官方 Chicken：6000–12000 tick = 300–600s 一枚） ===== */
{
  mobs.length = 0;
  drops.length = 0;
  const ch = spawnMobAt(2, 2, 'chicken');
  ch.timer = 5;
  ch.eggTimer = 0.01;
  updateMobs(0.05);
  check(drops.some(d => d.t === B.IT_EGG), 'chicken lays an egg when eggTimer expires');
  check(ch.eggTimer! >= EGG_DELAY_MIN && ch.eggTimer! <= EGG_DELAY_MAX,
    `next egg re-rolled into official 300..600s (${ch.eggTimer!.toFixed(0)})`);
  check(EGG_DELAY_MIN === 300 && EGG_DELAY_MAX === 600, 'EGG_DELAY range = 6000..12000 ticks');
  check(eggDelay(() => 0) === 300 && eggDelay(() => 1) === 600, 'eggDelay endpoints');
}

/* ===== 6. panic（官方 PanicGoal：牛/羊/猪/鸡受伤 → 3s 随机方向快逃） ===== */
{
  mobs.length = 0;
  check(PANIC_SECONDS === 3, 'PANIC_SECONDS = 3s');
  check(JSON.stringify(PANIC_TYPES) === JSON.stringify(['cow', 'sheep', 'pig', 'chicken']),
    'PANIC_TYPES = cow/sheep/pig/chicken');
  const cow = spawnMobAt(3, 3, 'cow');
  cow.timer = 5;
  cow.flee = 3.5; cow.hurtT = 0.35; // 模拟 interaction 命中（既有 flee 已落、方向背向玩家）
  updateMobs(0.02);
  check(cow.panicDir !== undefined && Math.abs(cow.yaw - cow.panicDir!) < 1e-9,
    'hurt cow rolls a panic direction once and keeps it');
  check(cow.flee! >= PANIC_SECONDS && cow.moving === true && cow.aiState === 'flee',
    'panic lasts at least 3s in the flee state');
  cow.flee = 0; cow.hurtT = 0;
  updateMobs(0.02);
  check(cow.panicDir === undefined, 'panic direction auto-clears once flee expires');
  cow.flee = 3.5; cow.hurtT = 0.35;
  updateMobs(0.02);
  check(cow.panicDir !== undefined, 'a new hurt re-rolls the panic direction');
  const vil = spawnMobAt(8, 8, 'villager');
  vil.flee = 3.5; vil.hurtT = 0.35;
  const zom = spawnMobAt(9, 9, 'zombie');
  zom.hurtT = 0.35;
  updateMobs(0.02);
  check(vil.panicDir === undefined, 'villager keeps its legacy flee semantics (no panic reroll)');
  check(zom.flee === 0 && zom.panicDir === undefined, 'hostile mobs never panic');
  check(panicYaw(0) === 0 && Math.abs(panicYaw(0.25) - Math.PI / 2) < 1e-9
    && Math.abs(panicYaw(0.5) - Math.PI) < 1e-9 && Math.abs(panicYaw(0.75) - Math.PI * 1.5) < 1e-9,
    'panicYaw maps r ∈ [0,1) to yaw quadrants');
  check(panicYaw(1) === 0 && Math.abs(panicYaw(-0.25) - Math.PI * 1.5) < 1e-9 && Math.abs(panicYaw(2.5) - Math.PI) < 1e-9,
    'panicYaw wraps r into [0,1)');
}

/* ===== 7. mob_save 兼容：breedCd / eggTimer / parent 运行时不落档 ===== */
{
  mobs.length = 0;
  const sh = spawnMobAt(2, 2, 'sheep');
  sh.color = 0; applyShearedLook(sh);
  sh.breedCd = 123;        // 运行时字段（约定不落档）
  const baby = spawnMobAt(3, 2, 'chicken', undefined, true);
  baby.parent = sh;        // 运行时引用（不可序列化）
  const ch = spawnMobAt(4, 2, 'chicken');
  ch.eggTimer = 42;        // 运行时字段（约定不落档）
  const snap = serializeMobs() as unknown as Array<Array<string | number>>;
  check(snap.length === 3, 'snapshot includes all three mobs');
  check(snap.every(row => Array.isArray(row) && row.length <= 10
    && row.every(v => typeof v === 'string' || typeof v === 'number')),
    'snapshot rows stay compact arrays (no runtime-only fields leaked)');
  const restored = restoreMobs(JSON.parse(JSON.stringify(snap)));
  check(restored === 3, 'roundtrip restores all three mobs');
  const rSh = mobs.find(m => m.type === 'sheep')!;
  const rBaby = mobs.find(m => m.baby === true)!;
  const rCh = mobs.find(m => m.type === 'chicken' && !m.baby)!;
  check(!!rSh && !!rBaby && !!rCh, 'sheep / baby chicken / chicken all restored');
  check(rSh.breedCd === undefined, 'breedCd is runtime-only (not persisted)');
  check(rCh.eggTimer === undefined, 'eggTimer is runtime-only (not persisted)');
  check(rBaby.parent === undefined && rBaby.baby === true && (rBaby.growT ?? 0) > 0,
    'parent reference is runtime-only; baby flag persists via the existing flags bit');
}

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }
console.log(JSON.stringify({ checks, status: 'PASS' }));
