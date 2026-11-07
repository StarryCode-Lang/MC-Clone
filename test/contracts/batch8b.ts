/* 契约测试：R8-B 命令深化（D229–234）—— node 直跑：node test/contracts/batch8b.ts
 *
 * 覆盖：
 *   1. resolveSelector：@s/@p/@a → self、@e → entities、其他 → null（官方 Target selectors 单人近似）
 *   2. /tp 相对坐标：~/~5/~-3 混用绝对值（经 executeCommand，player 桩可写）
 *   3. /weather thunder 档、/time query daytime|day|gametime、/say 回显
 *   4. /gamerule randomTickSpeed 数值型（0 = 停止生长；上限 4096）
 *   5. /effect @a 剥离选择器后正常生效
 *
 * 运行方式说明（自打包）：commands 链经 batch8a 同款宽桩（world/entities/lighting/…剪断）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', '.tmp');
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'batch8b_entry.ts');
writeFileSync(entryPath, `
import { resolveSelector, executeCommand } from '../../src/commands';
import { gameRules } from '../../src/config';
const player = (globalThis as Record<string, unknown>).__stubPlayer as { pos: { x: number; y: number; z: number; set: (x: number, y: number, z: number) => void }; vel: { set: () => void } };
export { resolveSelector, executeCommand, player, gameRules };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const ctx2d = new Proxy({}, {
  get: (t, p) => (p === 'measureText' ? () => ({ width: 0 }) : () => {}),
  set: () => true,
});
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => ctx2d, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null, body: { appendChild() {} } };
globalThis.performance = globalThis.performance ?? { now: () => 0 };
`;

const STUB_SOURCE: Record<string, string> = {
  inventory: 'export const slots = new Array(9).fill(null); export const selIdx = 0;\n' +
    'export function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}\n' +
    'export function swapSelectedWith() {} export function returnStackToHotbar() { return false; }\nexport function addItem() { return true; }',
  creative: 'export function showToast() {} export function iconFor() { return null; } export function makePixIcon() { return {}; }',
  player: 'export const keys = {};\n' +
    'export const player = { pos: { x: 8.5, y: 64, z: 8.5, set(x,y,z){ this.x=x; this.y=y; this.z=z; } }, vel: { x: 0, y: 0, z: 0, set(){} }, health: 20, hunger: 20, yaw: 0 };\n' +
    '(globalThis).__stubPlayer = player;\n' +
    'export function drainFood() {}\nexport const respawnPos = null;\nexport function setRespawnPos() {}',
  input: 'export function _setMouseL() {} export function _setMouseR() {}\n' +
    'export function lockPointer() {} export function releaseGameInput() {}\n' +
    'export const overlayEl = { style: {} };\nexport const sprintLatch = false;',
  audio: 'export function sndClick() {}\nexport function playNoise() {}\nexport function sndLand() {}\nexport function sndSplash() {}\nexport function sndStep() {}',
  entities: 'export const mobs = [];\nexport function killMob() {}\nexport function spawnMobAt() { return null; }\nexport function disposeMob() {}\nexport function clearHostileMobs() { return 0; }',
  world: 'export const chunks = new Map();\nexport const chunkEdits = new Map();\nexport function getBlock() { return 0; }\nexport function setBlock() {}\nexport function ckey() { return ""; }',
  lighting: 'export function getLightRaw() { return 0xF0; }',
  weather: 'export const weather = "clear";\nexport const wCur = { rain: 0, snow: 0, gray: 0, dim: 1, cloudO: 0.8, fogN: 40, fogF: 200 };\nexport function _setWeather() {}\nexport function _setWeatherT() {}\nexport function updateWeather() {}\nexport let weatherTarget = null;',
  interaction: 'export const target = null;\nexport function camDir() { return { x: 0, y: 0, z: 1 }; }',
  survival: 'export function difficultySurvivalTick() {}\nexport function damage() {}',
  orbs: 'export function spawnOrbs() {}',
  fx: 'export function burst() {} export function emitSmoke() {} export function spawnDrop() {} export function spawnParticles() {} export function spawnOrbs() {}',
  armor: 'export function armorPoints() { return 0; }\nexport const ARMOR_SLOT_COUNT = 4;\nexport const armorSlots = [null, null, null, null];\nexport function unequipArmor() {}\nexport function respirationLevel() { return 0; }\nexport function setArmorSlots() {}',
};
const stubs = {
  name: 'batch8b-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/')) return null;
    const m = /^\.\/(inventory|creative|player|input|audio|entities|world|lighting|weather|interaction|survival|fx|armor|orbs)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { batch8b_contracts: entryPath },
  platform: 'node',
  plugins: [stubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'batch8b_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as {
  resolveSelector: (token: string | undefined) => 'self' | 'entities' | null;
  executeCommand: (line: string) => { ok: boolean; msg: string };
  player: { pos: { x: number; y: number; z: number; set: (x: number, y: number, z: number) => void }; vel: { set: () => void } };
  gameRules: Record<string, unknown>;
};

let n = 0;
const ok = (cond: unknown, msg: string) => { n++; if (!cond) throw new Error('FAIL #' + n + ': ' + msg); };

/* 1. 选择器解析（D229 官方近似） */
ok(M.resolveSelector('@s') === 'self' && M.resolveSelector('@p') === 'self' && M.resolveSelector('@a') === 'self', '@s/@p/@a → self');
ok(M.resolveSelector('@e') === 'entities', '@e → entities');
ok(M.resolveSelector('@x') === null && M.resolveSelector(undefined) === null && M.resolveSelector('steve') === null, '无效选择器 → null');

/* 2. /tp 相对坐标（D230 官方 ~ 语法） */
{
  M.player.pos.set(100, 70, 200);
  const r = M.executeCommand('/tp ~ ~5 ~-10');
  ok(r.ok, '/tp ~ ~5 ~-10 执行成功');
  ok(M.player.pos.x === 100.5 && Math.abs(M.player.pos.y - 75) < 1e-9 && M.player.pos.z === 190.5, '相对分量：x 不变、y+5、z-10（居中偏移）');
  const r2 = M.executeCommand('/tp ~3 ~ 2');
  ok(r2.ok && M.player.pos.x === 103.5 && M.player.pos.z === 2.5, '~3 与绝对值混用');
}

/* 3. /weather thunder、/time query、/say（D231/232/233） */
ok(M.executeCommand('/weather thunder').ok, '/weather thunder 档（官方雷暴）');
ok(!M.executeCommand('/weather storm').ok, '非法天气拒绝');
ok(M.executeCommand('/time query daytime').ok, '/time query daytime');
ok(M.executeCommand('/time query day').ok, '/time query day');
ok(M.executeCommand('/time query gametime').ok, '/time query gametime');
{
  const s = M.executeCommand('/say 你好 世界');
  ok(s.ok && s.msg === '<You> 你好 世界', '/say 回显 <You> 文本');
  ok(!M.executeCommand('/say').ok, '/say 空文本拒绝');
}

/* 4. /gamerule randomTickSpeed（D234 官方） */
ok(M.executeCommand('/gamerule randomTickSpeed 3').ok, 'randomTickSpeed 3 生效');
ok(!M.executeCommand('/gamerule randomTickSpeed 5000').ok, '上限 4096 拒绝 5000');
ok(M.executeCommand('/gamerule randomTickSpeed 0').ok, '0 = 停止生长');
ok(M.executeCommand('/gamerule randomTickSpeed 1').ok, '复位 1');

/* 5. /effect 选择器剥离（D229 单人近似） */
ok(M.executeCommand('/effect @a speed 5').ok, '/effect @a speed 5（选择器剥离后生效）');
ok(M.executeCommand('/effect speed 5').ok, '/effect speed 5（无选择器照常）');
ok(!M.executeCommand('/effect @x speed 5').ok, '无效选择器拒绝');

console.log('batch8b PASS ' + n + ' items');
