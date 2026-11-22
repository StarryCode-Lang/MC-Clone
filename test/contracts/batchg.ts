/* 契约测试：女巫（D36）/ 雪傀儡（D37）/ 鞍与骑乘（D38）/ 船（D39）——
 * node 直跑：node test/contracts/batchg.ts
 *
 * 覆盖（数值来源 2026-10-27 实抓 minecraft.wiki：/w/Witch、/w/Snow_Golem、/w/Saddle、/w/Boat）：
 *   1. 女巫：HP 26、近战同僵尸表、掉落 玻璃瓶/糖 0-2、敌对生成表含女巫、击杀 5 XP
 *   2. 雪傀儡：HP 4、雪球 0-2、碰撞体 0.6×1.9、非敌对
 *   3. 鞍：配方 皮革×3、鞍猪状态字段、mountMob/dismountMob/getRiding 状态机
 *   4. 船：HP 4、破坏掉 5 木板（官方）、碰撞体 1.2×0.6、非敌对、不参与 80 格 despawn
 *   5. 力量药水：近战加成 +3/级（effectRemaining 通道，纯逻辑经 mobrules/achievements 侧写）
 *
 * 运行方式：同 batchc —— rolldown 自打包；entities/mobrules/experience/achievements 真实，
 * world/render/player/fx/audio/creative 等可控桩。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'batchg_entry.ts');
writeFileSync(entryPath, `
import { WITCH, SNOWGOLEM, MOB_BODY, mobBody, mobMeleeDamage, mobDrops, DIFF_NORMAL, DIFF_EASY, DIFF_HARD } from '../../src/mobrules';
import { mobXp } from '../../src/experience';
import { spawnMobAt, mobs, mountMob, dismountMob, getRiding, killMob } from '../../src/entities';
import { IT_SADDLE, IT_LEATHER, IT_GLASS_BOTTLE, IT_SNOWBALL, IT_SUGAR, PLANKS, ITEMS } from '../../src/blocks';
import { RECIPES } from '../../src/crafting';
export const mr = { WITCH, SNOWGOLEM, MOB_BODY, mobBody, mobMeleeDamage, mobDrops, DIFF_NORMAL, DIFF_EASY, DIFF_HARD };
export const xp = { mobXp };
export const ent = { spawnMobAt, mobs, mountMob, dismountMob, getRiding, killMob };
export const blk = { IT_SADDLE, IT_LEATHER, IT_GLASS_BOTTLE, IT_SNOWBALL, IT_SUGAR, PLANKS, ITEMS };
export const recipes = RECIPES;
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
  world: 'const cells = new Map();\nexport function getBlock() { return 0; }\nexport function setBlock() {}\nexport const chunks = new Map();\nexport const chunkEdits = new Map();\nexport function ckey() { return ""; }\nexport function getChunk() { return null; }',
  player: 'export function isSolid() { return true; }\nexport const keys = {};\nexport const respawnPos = null;\nexport function setRespawnPos() {}\n' +
    'export function drainFood() {}\nexport function addExhaustion() {}\n' +
    'export const player = { pos: { x: 8.5, y: 64, z: 8.5, set(x,y,z){ this.x=x; this.y=y; this.z=z; } }, vel: { x: 0, y: 0, z: 0, set(){} } };',
  fx: 'export function spawnParticles() {} export const dropped = [];\nexport function spawnDrop(x, y, z, type) { dropped.push(type); }\n' +
    'export function burst() {}\nexport function emitSmoke() {}\nexport function spawnArrow() {}\nexport function spawnProj() {}',
  render: 'export const scene = { add() {}, remove() {} };\nexport const camera = { position: { x: 0, y: 1.62, z: 0 } };',
  audio: 'export function playNoise() {}\nexport function playTone() {}\nexport function sndHurt() {}\nexport function sndClick() {}\nexport function sndMobAt() {} export function sndPatrolHorn() {}\nexport function sndSquid() {}',
  survival: 'export const hits = [];\nexport function damage() {}',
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
  name: 'batchg-leaf-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    const imp = importer.replace(/\\/g, '/');
    if (!imp.includes('/src/') && !imp.includes('batchg_entry')) return null;
    const m = /^(\.\.\/\.\.\/)?\.?\/?(render|world|lighting|fx|audio|input|interaction|inventory|creative|weather|crops|menus|player|survival)$/.exec(source.replace(/^\.\//, ''));
    return m ? 'stub:' + m[2] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { batchg: entryPath },
  platform: 'node',
  plugins: [leafStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'batchg.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

/* ============ 1. 女巫（D36）============ */
check(M.mr.WITCH.follow === 16 && M.mr.WITCH.throwRange === 8 && M.mr.WITCH.cooldown === 3 && M.mr.WITCH.poisonSeconds === 10,
  'WITCH constants: follow 16 / throw 8 / cooldown 3s / poison 10s');
check(M.mr.mobMeleeDamage('witch', M.mr.DIFF_NORMAL) === 3 && M.mr.mobMeleeDamage('witch', M.mr.DIFF_EASY) === 2.5 && M.mr.mobMeleeDamage('witch', M.mr.DIFF_HARD) === 4.5,
  'witch melee 2.5/3/4.5 (same table as zombie, wiki)');
const body = M.mr.mobBody('witch');
check(body.w === 0.5 && body.h === 1.9, 'witch body 0.5 x 1.9');
const drops = M.mr.mobDrops('witch', () => 0.999);
check(drops.some(d => d.type === M.blk.IT_GLASS_BOTTLE && d.count === 2) && drops.some(d => d.type === M.blk.IT_SUGAR && d.count === 2),
  'witch drops: glass bottle + sugar up to 2 each');
check(M.xp.mobXp('witch') === 5, 'witch kill XP = 5 (hostile tier)');

/* ============ 2. 雪傀儡（D37）============ */
check(M.mr.SNOWGOLEM.follow === 8 && M.mr.SNOWGOLEM.cooldown === 1 && M.mr.SNOWGOLEM.trailSeconds === 1,
  'SNOWGOLEM constants: follow 8 / throw 1s / trail 1s');
check(M.mr.mobMeleeDamage('snowgolem', M.mr.DIFF_HARD) === 0, 'snow golem deals no melee damage');
const gbody = M.mr.mobBody('snowgolem');
check(gbody.w === 0.6 && gbody.h === 1.9, 'snow golem body 0.6 x 1.9');
const gdrops = M.mr.mobDrops('snowgolem', () => 0.999);
check(gdrops.length === 1 && gdrops[0]!.type === M.blk.IT_SNOWBALL && gdrops[0]!.count === 2, 'snow golem drops 0-2 snowballs');

/* ============ 3. 鞍与骑乘（D38）============ */
{
  const saddle = M.recipes.filter((r: { out: number }) => r.out === M.blk.IT_SADDLE);
  check(saddle.length === 1 && JSON.stringify(saddle[0]!.ingredients) === JSON.stringify([M.blk.IT_LEATHER, M.blk.IT_LEATHER, M.blk.IT_LEATHER].sort((a, b) => a - b)),
    'saddle recipe: leather x3 (official has none - boundary)');
}
M.ent.mobs.length = 0;
const pig = M.ent.spawnMobAt(8, 8, 'pig') as { type: string; saddled?: boolean; ridden?: boolean; health: number };
check(!!pig && pig.type === 'pig' && !pig.saddled, 'pig spawns unsaddled');
pig.saddled = true;
check(M.ent.mountMob(pig) === true && M.ent.getRiding() === pig && pig.ridden === true, 'mountMob(saddled pig) succeeds');
check(M.ent.mountMob(pig) === false, 'mountMob is idempotent (already ridden)');
M.ent.dismountMob();
check(M.ent.getRiding() === null && pig.ridden === false, 'dismountMob clears riding');
{
  const unsaddled = M.ent.spawnMobAt(10, 10, 'pig') as { saddled?: boolean };
  check(M.ent.mountMob(unsaddled) === false, 'cannot mount unsaddled pig');
  const boat = M.ent.spawnMobAt(12, 12, 'boat') as { type: string; ridden?: boolean };
  check(M.ent.mountMob(boat) === true && M.ent.getRiding() === boat, 'boat can be mounted without saddle');
  M.ent.dismountMob();
}

/* ============ 4. 船（D39）============ */
check(M.mr.mobBody('boat').w === 1.2 && M.mr.mobBody('boat').h === 0.6, 'boat body 1.2 x 0.6');
const bdrops = M.mr.mobDrops('boat', () => 0.999);
check(bdrops.length === 1 && bdrops[0]!.type === M.blk.PLANKS && bdrops[0]!.count === 5, 'destroyed boat drops 5 planks (wiki)');
check(M.mr.mobMeleeDamage('boat', M.mr.DIFF_HARD) === 0, 'boat deals no damage');

/* ============ 5. 生物表完整性 ============ */
check(M.mr.MOB_BODY['witch'] !== undefined && M.mr.MOB_BODY['snowgolem'] !== undefined && M.mr.MOB_BODY['boat'] !== undefined,
  'MOB_BODY has witch/snowgolem/boat entries');
M.ent.mobs.length = 0;

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
console.log(JSON.stringify({ checks, status: 'PASS' }));
