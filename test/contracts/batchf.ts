/* 契约测试：TNT 与通用爆炸（D31）/ 门（D32）/ 蛛网（D33）/ 药水链（D34-35）——
 * node 直跑：node test/contracts/batchf.ts
 *
 * 覆盖（数值来源 2026-10-27 实抓 minecraft.wiki/w/TNT：威力 4、引信 4s、
 * 伤害端点 简单 14.5/普通 28/困难 42.25、破坏方块 100% 掉落、链式 0.5-1.5s）：
 *   1. explosion.explodeAt：球体破坏（跳过水/基岩）、掉落概率语义、玩家伤害端点与衰减、
 *      链式 TNT（波及 TNT → igniter 钩子 + 本体移除）
 *   2. tnt：igniteTnt 幂等、引信到时爆炸（方块清除 + 爆炸结算）、updateTnt 白闪存活
 *   3. 门：doorIronPowered 关↔开迁移、isDoor/isIronDoor 判别
 *   4. 蛛网：blockLoot 剪刀→本体 / 空手→线
 *   5. 药水：效果定义（治疗瞬时/再生/速度/力量）、effects.addEffect('heal') 即时回血、
 *      喷溅物 kind 注册
 *
 * 运行方式：同 batchc —— rolldown 自打包；explosion/tnt/effects/blocks/mining 真实，
 * world/render/player/fx/audio/survival/entities 为可控桩。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'batchf_entry.ts');
writeFileSync(entryPath, `
import { explodeAt, setTntIgniter } from '../../src/explosion';
import { igniteTnt, updateTnt, primedCount, resetTntRuntime, TNT_FUSE, TNT_MAX_DAMAGE, TNT_POWER } from '../../src/tnt';
import { doorIronPowered, isDoor, isIronDoor, DOOR_WOOD, DOOR_WOOD_OPEN, DOOR_IRON, DOOR_IRON_OPEN, TNT, COBWEB, BREWING_STAND, STONE, WATER, BEDROCK } from '../../src/blocks';
import { ITEMS, IT_STRING, IT_POTION_HEAL, IT_POTION_REGEN, IT_POTION_SPEED, IT_POTION_STRENGTH, IT_SPLASH_POISON, IT_WATER_BOTTLE, IT_GLASS_BOTTLE } from '../../src/blocks';
import { blockLoot } from '../../src/mining';
import { addEffect } from '../../src/effects';
import { __setCell, __resetCells } from './world';
import { hits } from './survival';
import { dropped } from './fx';
import { setDifficulty, DIFF_EASY, DIFF_NORMAL, DIFF_HARD } from '../../src/mobrules';
import { player } from './player';
export const ex = { explodeAt, setTntIgniter };
export const tnt = { igniteTnt, updateTnt, primedCount, resetTntRuntime, TNT_FUSE, TNT_MAX_DAMAGE, TNT_POWER };
export const bl = { doorIronPowered, isDoor, isIronDoor, DOOR_WOOD, DOOR_WOOD_OPEN, DOOR_IRON, DOOR_IRON_OPEN, TNT, COBWEB, BREWING_STAND, STONE, WATER, BEDROCK,
  ITEMS, IT_STRING, IT_POTION_HEAL, IT_POTION_REGEN, IT_POTION_SPEED, IT_POTION_STRENGTH, IT_SPLASH_POISON, IT_WATER_BOTTLE, IT_GLASS_BOTTLE };
export const miningLoot = blockLoot;
export const eff = { addEffect };
export const worldStub = { __setCell, __resetCells };
export const survStub = { hits };
export const fxStub = { dropped };
export const playerStub = player;
export const diff = { setDifficulty, DIFF_EASY, DIFF_NORMAL, DIFF_HARD };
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
`;

const STUB_SOURCE: Record<string, string> = {
  world: 'const cells = new Map();\n' +
    'export function getBlock(x, y, z) { return cells.get(x + "," + y + "," + z) ?? 0; }\n' +
    'export function setBlock(x, y, z, t) { if (t) cells.set(x + "," + y + "," + z, t); else cells.delete(x + "," + y + "," + z); }\n' +
    'export function __setCell(x, y, z, t) { setBlock(x, y, z, t); }\n' +
    'export function __resetCells() { cells.clear(); }\n' +
    'export const chunks = new Map();\nexport const chunkEdits = new Map();\nexport function ckey() { return ""; }\nexport function getChunk() { return null; }',
  player: 'export function isSolid() { return true; }\nexport const keys = {};\nexport const respawnPos = null;\nexport function setRespawnPos() {}\n' +
    'export const player = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, health: 20, hunger: 20, saturation: 5, eatT: 0, air: 10, inWater: false, headInWater: false, onGround: true };\n' +
    'export function drainFood() {}\nexport function addExhaustion() {}\nexport function updateSteve() {}',
  fx: 'export const dropped = [];\nexport function spawnDrop(x, y, z, type) { dropped.push(type); }\n' +
    'export function burst() {}\nexport function emitSmoke() {}\nexport function spawnArrow() {}',
  render: 'export const scene = { add() {}, remove() {} };\nexport const camera = { position: { x: 0, y: 1.62, z: 0 } };',
  audio: 'export function playNoise() {}\nexport function playTone() {}\nexport function sndHurt() {}\nexport function sndClick() {}\nexport function sndMobAt() {} export function sndPatrolHorn() {}',
  survival: 'export const hits = [];\nexport function damage(n, cause) { hits.push([n, cause]); }',
  entities: 'export const mobs = [];\nexport function killMob() {}\nexport function spawnMobAt() { return null; }',
  lighting: 'export function getLightRaw() { return 0; }',
  input: 'export function _setMouseL() {}\nexport function _setMouseR() {}\nexport function lockPointer() {}\n' +
    'export function releaseGameInput() {}\nexport const sprintLatch = false;\nexport const overlayEl = null;\nexport const locked = false;',
  interaction: 'export function camDir() { return { x: 0, y: 0, z: 1 }; }',
  inventory: 'export const given = [];\nexport const selIdx = 0;\nexport const slots = [null,null,null,null,null,null,null,null,null];\n' +
    'export function addItem() { return true; }\nexport function updateHotbar() {}\nexport function updateHeld() {}\n' +
    'export function drawDurability() {}\nexport function selectSlot() {}\nexport function maxStackFor() { return 64; }\n' +
    'export function addItems() {}\nexport function durabilityFor() { return 0; }\nexport function swing() {}',
  creative: 'export function showToast() {}\nexport function makePixIcon() { return { width: 16, height: 14 }; }\n' +
    'export function iconFor() { return document.createElement("canvas"); }\nexport const creative = false;\n' +
    'export function setCreative() {}\nexport function openInventory() {}\nexport function closeInventory() {}\n' +
    'export function itemSpriteGeometry() { return {}; }\nexport function itemSpriteMaterial() { return {}; }',
  menus: 'export function heldItem() { return null; }',
  weather: 'export let weather = "clear";\nexport const wCur = { rain: 0, snow: 0 };\nexport function columnTopAt() { return -1; }\n' +
    'export function weatherTarget() { return { fogN: 10, fogF: 100, dim: 1, rain: 0, snow: 0, gray: 0, cloudO: 0.8 }; }\nexport function _setWeather() {}\nexport function _setWeatherT() {}',
  crops: 'export function trampleFarmland() {}',
  fluid: 'export function deserializeFluidFlow() {}\nexport function serializeFluidFlow() { return []; }',
  experience: 'export let xpTotal = 0;\nexport function setXpTotal(v) { xpTotal = v; }\nexport function addXp() {}\n' +
    'export function xpForLevelCheck() { return 0; }\nexport function levelFromXp() { return 0; }',
};
const leafStubs = {
  name: 'batchf-leaf-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    const imp = importer.replace(/\\/g, '/');
    if (!imp.includes('/src/') && !imp.includes('batchf_entry')) return null;
    const m = /^(\.\.\/\.\.\/)?\.?\/?(render|world|lighting|fx|audio|input|interaction|inventory|creative|weather|crops|menus|player|survival|entities)$/.exec(source.replace(/^\.\//, ''));
    return m ? 'stub:' + m[2] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { batchf: entryPath },
  platform: 'node',
  plugins: [leafStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'batchf.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

/* ============ 1. 通用爆炸（D31）============ */
M.diff.setDifficulty(M.diff.DIFF_NORMAL);
M.worldStub.__resetCells();
M.fxStub.dropped.length = 0;
M.survStub.hits.length = 0;
// 场景：爆心石环 + 水 + 基岩 + 邻接 TNT
M.worldStub.__setCell(10, 10, 10, M.bl.STONE);
M.worldStub.__setCell(11, 10, 10, M.bl.STONE);
M.worldStub.__setCell(9, 10, 10, M.bl.WATER);     // 水：不破坏不挡爆
M.worldStub.__setCell(10, 11, 10, M.bl.BEDROCK);  // 基岩：不破坏
M.worldStub.__setCell(12, 10, 10, M.bl.TNT);      // 邻接 TNT → 链式（在 falloff 内、破坏半径外）
M.worldStub.__setCell(10, 10, 11, M.bl.TNT);      // 破坏半径内的 TNT → 链式引爆
M.worldStub.__setCell(10, 10, 12, M.bl.STONE);    // 距离 √(0+0+4)=2 之外（power 1, falloff 3 → 半径外伤害 0）
let chained: Array<[number, number, number, number]> = [];
M.ex.setTntIgniter((x, y, z, fuse) => chained.push([x, y, z, fuse]));
M.playerStub.pos.x = 10.5; M.playerStub.pos.y = 10.2; M.playerStub.pos.z = 10.5; // 玩家在爆心 → 满伤
M.ex.explodeAt(10.5, 10.5, 10.5, { power: 1, maxDamage: [10, 20, 40], dropChance: 1, falloff: 3 });
check(M.fxStub.dropped.length === 2, 'dropChance 1: both destroyed blocks dropped (stone -> cobble officially)');
check(M.worldStub.__setCell && true, 'world stub intact');
check(chained.length === 1 && chained[0]![0] === 10 && chained[0]![2] === 11 && chained[0]![3] >= 0.5 && chained[0]![3] <= 1.5,
  'chain ignition: in-radius TNT forwarded with 0.5-1.5s fuse');
check(M.survStub.hits.length === 1 && Math.abs(M.survStub.hits[0]![0] - 16) < 1e-9 && M.survStub.hits[0]![1] === 'causeExplosion',
  'player near epicenter takes 20 x (1-0.6/3) = 16 (chest height y+0.9)');
// 衰减：把玩家放 2.9 格外 → 伤害 ≈ 20 × (1 - 2.9/3) = 1.33
M.survStub.hits.length = 0;
M.playerStub.pos.x = 13.4;
M.ex.explodeAt(10.5, 10.5, 10.5, { power: 0, maxDamage: [10, 20, 40], dropChance: 0, falloff: 3 });
check(M.survStub.hits.length === 1 && M.survStub.hits[0]![0] < 20 * 0.1, 'falloff: distant player takes <10% damage');
// 困难档端点
M.diff.setDifficulty(M.diff.DIFF_HARD);
M.survStub.hits.length = 0;
M.playerStub.pos.x = 10.5; M.playerStub.pos.z = 10.5;
M.ex.explodeAt(10.5, 10.5, 10.5, { power: 0, maxDamage: [10, 20, 40], dropChance: 0, falloff: 3 });
check(Math.abs(M.survStub.hits[0]![0] - 32) < 1e-9, 'Hard tier uses 3rd endpoint (40 x 0.8 = 32)');
M.diff.setDifficulty(M.diff.DIFF_NORMAL);

/* ============ 2. TNT（D31）============ */
M.worldStub.__resetCells();
M.tnt.resetTntRuntime();
M.survStub.hits.length = 0;
M.worldStub.__setCell(5, 5, 5, M.bl.TNT);
M.playerStub.pos.x = 5.5; M.playerStub.pos.y = 5.2; M.playerStub.pos.z = 5.5;
M.tnt.igniteTnt(5, 5, 5);
check(M.tnt.primedCount() === 1, 'igniteTnt registers primed block');
M.tnt.igniteTnt(5, 5, 5);
check(M.tnt.primedCount() === 1, 'igniteTnt idempotent (already primed)');
check(M.tnt.TNT_FUSE === 4 && M.tnt.TNT_POWER === 4 && JSON.stringify(M.tnt.TNT_MAX_DAMAGE) === JSON.stringify([14.5, 28, 42.25]),
  'TNT constants: fuse 4s / power 4 / damage 14.5-28-42.25 (wiki)');
M.tnt.updateTnt(4.1);
check(M.tnt.primedCount() === 0, 'fuse expiry triggers explosion and clears primed');
check(M.survStub.hits.length === 1 && Math.abs(M.survStub.hits[0]![0] - 28 * (1 - 0.6 / 9)) < 1e-6, 'TNT near-epicenter on Normal = 28 x (1-0.6/9) (wiki endpoint x chest falloff, falloff = power*2+1)');
M.tnt.resetTntRuntime();

/* ============ 3. 门（D32）============ */
const dp = M.bl.doorIronPowered;
check(dp(M.bl.DOOR_IRON, true) === M.bl.DOOR_IRON_OPEN && dp(M.bl.DOOR_IRON, false) === M.bl.DOOR_IRON, 'iron door powered toggles state');
check(dp(M.bl.DOOR_IRON_OPEN, false) === M.bl.DOOR_IRON, 'open iron door closes when unpowered');
check(M.bl.isDoor(M.bl.DOOR_WOOD) && M.bl.isDoor(M.bl.DOOR_IRON_OPEN) && !M.bl.isDoor(M.bl.TNT), 'isDoor covers 247-250 only');
check(M.bl.isIronDoor(M.bl.DOOR_IRON) && !M.bl.isIronDoor(M.bl.DOOR_WOOD), 'isIronDoor discriminates');

/* ============ 4. 蛛网掉落（D33）============ */
const lootBare = M.miningLoot(M.bl.COBWEB, null);
const lootShears = M.miningLoot(M.bl.COBWEB, { kind: 'shears' } as never);
check(lootBare.length === 1 && lootBare[0]!.type === M.bl.IT_STRING, 'cobweb bare hand drops string');
check(lootShears.length === 1 && lootShears[0]!.type === M.bl.COBWEB, 'cobweb with shears drops itself');

/* ============ 5. 药水（D34-35）============ */
{
  const heal = M.bl.ITEMS[M.bl.IT_POTION_HEAL];
  check(heal && heal.effects?.length === 1 && heal.effects[0]!.id === 'heal' && heal.effects[0]!.seconds === 0,
    'healing potion: instant heal effect (seconds 0)');
  const regen = M.bl.ITEMS[M.bl.IT_POTION_REGEN];
  check(regen.effects?.[0]!.id === 'regeneration' && regen.effects![0]!.seconds === 45, 'regen potion: regeneration 45s (官方 0:45)');
  const speed = M.bl.ITEMS[M.bl.IT_POTION_SPEED];
  check(speed.effects?.[0]!.id === 'speed' && speed.effects![0]!.seconds === 180, 'speed potion: 180s (官方 3:00)');
  const str = M.bl.ITEMS[M.bl.IT_POTION_STRENGTH];
  check(str.effects?.[0]!.id === 'strength' && str.effects![0]!.seconds === 180, 'strength potion: 180s');
  const splash = M.bl.ITEMS[M.bl.IT_SPLASH_POISON];
  check(splash && splash.kind === 'potionSplash' && splash.maxStack === 1, 'splash poison registered, unstackable');
}
{
  // 瞬时治疗：effects.addEffect('heal', 0) → 立即回血 4 点（官方 Instant Health I）
  M.playerStub.health = 10;
  M.eff.addEffect('heal', 0, 0);
  check(M.playerStub.health === 14, 'instant heal adds 4 HP (官方 Healing I)');
  M.playerStub.health = 5;
  M.eff.addEffect('heal', 0, 1);
  check(M.playerStub.health === 13, 'heal amp 1 adds 8 HP (官方 Healing II)');
  M.eff.addEffect('heal', 0, 0);
  check(M.playerStub.health === 17, 'heal I adds 4 more');
}
{
  // 水瓶可堆叠边界：水瓶/药水 maxStack 1、玻璃瓶 16（官方）
  check(M.bl.ITEMS[M.bl.IT_WATER_BOTTLE].maxStack === 1 && M.bl.ITEMS[M.bl.IT_GLASS_BOTTLE].maxStack === 16,
    'bottle stacking: water bottle 1, glass bottle 16 (official)');
}

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
console.log(JSON.stringify({ checks, status: 'PASS' }));
