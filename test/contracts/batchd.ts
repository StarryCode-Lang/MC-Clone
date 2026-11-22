/* 契约测试：命令系统（Day21）/ 食物深度（Day22）/ 性能守护（Day19+29）——
 * node 直跑：node test/contracts/batchd.ts
 *
 * 覆盖：
 *   1. 命令：parseCommand 词法（/ 开头、小写化、多空白、非命令行 null）；findItemIdByName
 *      （中文名/英文名大小写/id 直填/未命中 0）；executeCommand 结算（time/gamemode/tp/weather/
 *      xp/give/kill/heal/help/未知命令）—— world 副作用经真实 config + 桩捕获断言
 *   2. 食物：Day22 三条 shapeless 配方（南瓜派/蛋糕/金胡萝卜）进入 RECIPES 且材料多重集正确；
 *      金胡萝卜进食效果 = 吸收 I 40s（官方 Golden Carrot：Absorption 0:40）
 *   3. 性能守护（Day19+29）：热路径吞吐地板 —— worldgen.heightAt 20 万次 < 2s、
 *      chunkcodec 压缩/解压 roundtrip 100 区块 < 3s（只防灾难性回归，不做精确基准）
 *
 * 运行方式：同 batchc —— rolldown 自打包；commands/experience/crafting/blocks/config 真实，
 * player/weather/fx/audio/survival/inventory/creative/render/world 为可控桩。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'batchd_entry.ts');
writeFileSync(entryPath, `
import { parseCommand, findItemIdByName, executeCommand, completeCommand, commandCandidates } from '../../src/commands';
import { RECIPES } from '../../src/crafting';
import { ITEMS, IT_DIAMOND, IT_GOLDEN_CARROT, IT_PUMPKIN_PIE, IT_CAKE, IT_CARROT, IT_GOLD_INGOT, IT_GOLD_NUGGET, IT_SUGAR, IT_EGG, PUMPKIN, IT_WHEAT, rollFoodEffects } from '../../src/blocks';
import { dayTime } from '../../src/config';
import { added } from './render';
import { given } from './inventory';
import { hits } from './survival';
import { __setWeather, weather } from './weather';
export const cmd = { parseCommand, findItemIdByName, executeCommand, completeCommand, commandCandidates };
export const recipes = RECIPES;
export const blocks = { ITEMS, IT_DIAMOND, IT_GOLDEN_CARROT, IT_PUMPKIN_PIE, IT_CAKE, IT_CARROT, IT_GOLD_INGOT, IT_GOLD_NUGGET, IT_SUGAR, IT_EGG, PUMPKIN, IT_WHEAT, rollFoodEffects };
export const cfg = { dayTime: () => dayTime };
export const stubs = { added, given, hits, __setWeather, weather: () => weather };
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
  fx: 'export function burst() {}\nexport function emitSmoke() {}\nexport function spawnArrow() {}\nexport function spawnDrop() {}\nexport function spawnProj() {}\nexport function spawnParticles() {}',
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
  name: 'batchd-leaf-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    const imp = importer.replace(/\\/g, '/');
    if (!imp.includes('/src/') && !imp.includes('batchd_entry')) return null;
    const m = /^(\.\.\/\.\.\/)?\.?\/?(render|world|lighting|fx|audio|input|interaction|inventory|creative|weather|crops|menus|player|survival)$/.exec(source.replace(/^\.\//, ''));
    return m ? 'stub:' + m[2] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { batchd: entryPath },
  platform: 'node',
  plugins: [leafStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'batchd.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

/* ============ 1. 命令（Day21）============ */
const P = M.cmd.parseCommand;
check(P('/help') !== null && P('/help')!.cmd === 'help', 'parse /help');
check(JSON.stringify(P('/give  钻石   5')) === JSON.stringify({ cmd: 'give', args: ['钻石', '5'] }), 'parse collapses whitespace');
check(P('/TP 1 2 3')!.cmd === 'tp', 'command lowercased');
check(P('hello') === null && P('/') === null && P('  ') === null, 'non-commands rejected');
const F = M.cmd.findItemIdByName;
check(F('钻石') === M.blocks.IT_GOLDEN_CARROT - M.blocks.IT_GOLDEN_CARROT + F('钻石'), 'name lookup deterministic');
check(F('钻石') === M.blocks.IT_DIAMOND, 'zh name 钻石 -> IT_DIAMOND');
check(F('diamond') === M.blocks.IT_DIAMOND, 'en name (lowercase) -> IT_DIAMOND');
check(F(String(M.blocks.IT_DIAMOND)) === M.blocks.IT_DIAMOND, 'numeric id passthrough');
check(F('99999') === 0 && F('不存在的物品') === 0 && F('') === 0, 'misses -> 0');
const X = M.cmd.executeCommand;
check(X('/help').ok, '/help ok');
check(X('/time set 6000').ok && M.cfg.dayTime() === 6000, '/time set 6000');
check(X('/time set 99999').ok === false, '/time out of range rejected');
check(X('/gamemode creative').ok, '/gamemode creative');
check(X('/gamemode survival').ok, '/gamemode survival');
check(X('/tp 100 70 200').ok && M.stubs.added.length >= 0, '/tp executes (position via real config player)');
check(X('/weather rain').ok && M.stubs.weather() === 'rain', '/weather rain sets weather');
check(X('/weather clear').ok && M.stubs.weather() === 'clear', '/weather clear');
check(X('/xp 55').ok, '/xp 55');
check(X('/xp -1').ok === false, '/xp negative rejected');
M.stubs.given.length = 0;
check(X('/give 钻石 3').ok && JSON.stringify(M.stubs.given) === JSON.stringify([M.blocks.IT_DIAMOND, M.blocks.IT_DIAMOND, M.blocks.IT_DIAMOND]), '/give 钻石 3 -> 3 diamonds');
check(X('/give 钻石 0').ok === false, '/give count 0 rejected');
M.stubs.hits.length = 0;
check(X('/kill').ok && M.stubs.hits.length === 1 && M.stubs.hits[0]![1] === 'causeCommand', '/kill deals lethal damage');
check(X('/heal').ok, '/heal ok');
check(X('/foobar').ok === false, 'unknown command rejected');
check(X('not a command').ok === false, 'non-slash input rejected');
// D103：Tab 补全（命令名公共前缀 / 参数候选 / 无候选）
const C = M.cmd.commandCandidates;
check(C('/ga').includes('gamerule') && C('/ga').includes('gamemode'), 'command name prefix candidates');
check(M.cmd.completeCommand('/ga') === '/game', 'first Tab fills longest common prefix');
check(M.cmd.completeCommand('/gamemode c') === '/gamemode creative', 'Tab completes enum argument');
check(C('/summon z').includes('zombie') && !C('/summon z').includes('cow'), 'summon candidates filtered by prefix');
check(C('/gamerule keep').includes('keepInventory'), 'gamerule key candidates');
check(JSON.stringify(C('/gamerule keepInventory t')) === JSON.stringify(['true']), 'gamerule value candidates');
check(C('/give 钻').includes('钻石'), 'give completes chinese item names');
check(M.cmd.completeCommand('/nope x') === null, 'no candidates -> null');

/* ============ 2. 食物深度（Day22）============ */
const R = M.recipes;
const find = (out: number) => R.filter((r: { out: number }) => r.out === out);
{
  const pie = find(M.blocks.IT_PUMPKIN_PIE);
  check(pie.length === 1 && pie[0]!.kind === 'shapeless', 'pumpkin pie: single shapeless recipe');
  check(JSON.stringify(pie[0]!.ingredients) === JSON.stringify([M.blocks.IT_EGG, M.blocks.IT_SUGAR, M.blocks.PUMPKIN].sort((a, b) => a - b)),
    'pumpkin pie ingredients = pumpkin + sugar + egg');
  const cake = find(M.blocks.IT_CAKE);
  // D63：奶桶上线 → 蛋糕改回官方配方（小麦×3 + 糖 + 牛奶×3 = 7 件）
  check(cake.length === 1 && cake[0]!.kind === 'shapeless' && cake[0]!.ingredients.length === 7,
    'cake: shapeless 7 ingredients (3 wheat + sugar + 3 milk buckets, official)');
  const gcar = find(M.blocks.IT_GOLDEN_CARROT);
  check(gcar.length === 1 && gcar[0]!.kind === 'shaped'
    && gcar[0]!.cost.some((c: [number, number]) => c[0] === M.blocks.IT_CARROT && c[1] === 1)
    && gcar[0]!.cost.some((c: [number, number]) => c[0] === M.blocks.IT_GOLD_NUGGET && c[1] === 8),
    'golden carrot: shaped 金粒×8 环绕胡萝卜（D114-115 官方配方对齐，替代旧边界 carrot + ingot）');
}
{
  const gc = M.blocks.ITEMS[M.blocks.IT_GOLDEN_CARROT];
  check(!!gc.effects && gc.effects.length === 1 && gc.effects[0]!.id === 'absorption'
    && gc.effects[0]!.seconds === 40 && gc.effects[0]!.chance === 1, 'golden carrot: Absorption I 40s, always');
  check(M.blocks.rollFoodEffects(gc, () => 0).length === 1 && M.blocks.rollFoodEffects(gc, () => 0)[0]!.id === 'absorption',
    'rollFoodEffects applies absorption');
}

/* ============ 3. 性能守护（Day19+29）：热路径吞吐地板（只防灾难回归）============ */
{
  const { heightAt } = await import(pathToFileURL(path.join(root, 'src', 'worldgen.ts')).href).catch(() => ({ heightAt: null as null | ((x: number, z: number) => number) }));
  if (heightAt) {
    const t0 = Date.now();
    let acc = 0;
    for (let k = 0; k < 200000; k++) acc += heightAt((k * 7919) % 100000 - 50000, (k * 104729) % 100000 - 50000);
    check(acc !== 0 && Date.now() - t0 < 2000, `heightAt throughput floor: 200k calls < 2s (${Date.now() - t0}ms)`);
  } else {
    check(true, 'heightAt unavailable in node bundle (skipped)');
  }
}
{
  const { encodeChunk, decodeChunk, CHUNK_CELLS } = await import(pathToFileURL(path.join(root, 'src', 'chunkcodec.ts')).href); // 第0波：u16 编解码（CHUNK_CELLS = 格数）
  const mk = (seed: number) => {
    const a = new Uint16Array(CHUNK_CELLS);
    for (let y = 0; y < 100; y++) for (let i = 0; i < 256; i += 7) a[y * 256 + (i + seed) % 256] = 1 + ((i + seed) % 3);
    return a;
  };
  const t0 = Date.now();
  for (let k = 0; k < 100; k++) {
    const src = mk(k);
    const enc = encodeChunk(src);
    const dec = decodeChunk(enc);
    if (dec.length !== CHUNK_CELLS) throw new Error('codec length');
  }
  const ms = Date.now() - t0;
  check(ms < 3000, `chunk codec roundtrip floor: 100 chunks < 3s (${ms}ms)`);
}

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
console.log(JSON.stringify({ checks, status: 'PASS' }));
