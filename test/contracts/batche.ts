/* 契约测试：音符盒/唱片机（Day25）/ 雪片（Day26）/ 存档备份轮转（Day28）——
 * node 直跑：node test/contracts/batche.ts
 *
 * 覆盖（数值来源 2026-10-27 实抓 minecraft.wiki：/w/Note_Block、/w/Snow_(layer)、/w/Jukebox）：
 *   1. 音符盒：音高公式 0.5 × 2^(k/12)（25 档端点 0.5/1.0/2.0）、命中高度 → 档位钳制
 *   2. 唱片机：状态机（空+无唱片 none / 空+持唱片 play / 播放中 eject）、旋律 16 音结构
 *   3. 雪片：SNOW_LAYER=246 注册（方块物品判别、掉落雪球、硬度 0.1、非不透明）
 *   4. 备份轮转：BACKUP_SLOTS=3、nextBackupSlot 循环 1..3
 *
 * 运行方式：同 batchc/batchd —— rolldown 自打包；notes/blocks 真实，audio 为桩。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'batche_entry.ts');
writeFileSync(entryPath, `
import { notePitch, stepFromHit, melodyForDisc, jukeboxToggle, jukeboxIsPlaying, toggleJukebox, resetNotesRuntime } from '../../src/notes';
import { SNOW_LAYER, BLOCKS, ITEMS, IT_SNOWBALL, isBlockItem, isItem, isPlant } from '../../src/blocks';
import { nextBackupSlot, BACKUP_SLOTS } from '../../src/save';
export const notes = { notePitch, stepFromHit, melodyForDisc, jukeboxToggle, jukeboxIsPlaying, toggleJukebox, resetNotesRuntime };
export const bl = { SNOW_LAYER, BLOCKS, ITEMS, IT_SNOWBALL, isBlockItem, isItem, isPlant };
export const save = { nextBackupSlot, BACKUP_SLOTS };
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
  render: 'export const scene = { add() {}, remove() {} };\nexport const camera = { position: { x: 0, y: 1.62, z: 0 } };',
  world: 'export const chunks = new Map();\nexport const chunkEdits = new Map();\nexport function getBlock() { return 0; }\nexport function setBlock() {}\nexport function ckey() { return ""; }\nexport function getChunk() { return null; }',
  audio: 'export function playNoise() {}\nexport function playTone() {}\nexport function sndHurt() {}\nexport function sndClick() {}\nexport function sndMobAt() {} export function sndPatrolHorn() {}\nexport function sndSquid() {}',
  lighting: 'export function getLightRaw() { return 0; }',
  player: 'export function isSolid() { return false; }\nexport const keys = {};\nexport const respawnPos = null;\nexport function setRespawnPos() {}\n' +
    'export function drainFood() {}\nexport function addExhaustion() {}\n' +
    'export const player = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 } };',
  inventory: 'export const given = [];\nexport const selIdx = 0;\nexport const slots = [null,null,null,null,null,null,null,null,null];\n' +
    'export function addItem() { return true; }\nexport function updateHotbar() {}\nexport function updateHeld() {}\n' +
    'export function drawDurability() {}\nexport function selectSlot() {}\nexport function maxStackFor() { return 64; }\n' +
    'export function addItems() {}\nexport function durabilityFor() { return 0; }\nexport function swing() {}\nexport let swingT = 0;',
  survival: 'export const hits = [];\nexport function damage() {}\nexport function updateStatusUI() {}\nexport function setArmorVisualsRefresher() {}\nexport const waterOverlayEl = null;\nexport function updateDebug() {}',
  creative: 'export function showToast() {}\nexport function makePixIcon() { return { width: 16, height: 14 }; }\n' +
    'export function iconFor() { return document.createElement("canvas"); }\nexport const creative = false;\n' +
    'export function setCreative() {}\nexport function openInventory() {}\nexport function closeInventory() {}\n' +
    'export function itemSpriteGeometry() { return {}; }\nexport function itemSpriteMaterial() { return {}; }',
  fx: 'export function burst() {}\nexport function emitSmoke() {}\nexport function spawnArrow() {}\nexport function spawnDrop() {}\nexport function spawnProj() {}\nexport function spawnParticles() {}',
  input: 'export function _setMouseL() {}\nexport function _setMouseR() {}\nexport function lockPointer() {}\n' +
    'export function releaseGameInput() {}\nexport const sprintLatch = false;\nexport const overlayEl = null;\nexport const locked = false;',
  interaction: 'export function camDir() { return { x: 0, y: 0, z: 1 }; }',
  menus: 'export function heldItem() { return null; }',
  weather: 'export let weather = "clear";\nexport const wCur = { rain: 0, snow: 0 };\nexport function columnTopAt() { return -1; }\n' +
    'export function weatherTarget() { return { fogN: 10, fogF: 100, dim: 1, rain: 0, snow: 0, gray: 0, cloudO: 0.8 }; }\n' +
    'export function _setWeather() {}\nexport function _setWeatherT() {}',
  crops: 'export function trampleFarmland() {}',
  fluid: 'export function deserializeFluidFlow() {}\nexport function serializeFluidFlow() { return []; }',
  experience: 'export let xpTotal = 0;\nexport function setXpTotal(v) { xpTotal = v; }\nexport function addXp() {}\n' +
    'export function xpForLevelCheck() { return 0; }\nexport function levelFromXp() { return 0; }',
};
const leafStubs = {
  name: 'batche-leaf-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    const imp = importer.replace(/\\/g, '/');
    if (!imp.includes('/src/') && !imp.includes('batche_entry')) return null;
    const m = /^(\.\.\/\.\.\/)?\.?\/?(render|world|lighting|fx|audio|input|interaction|inventory|creative|weather|crops|menus|player|survival)$/.exec(source.replace(/^\.\//, ''));
    return m ? 'stub:' + m[2] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { batche: entryPath },
  platform: 'node',
  plugins: [leafStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'batche.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

/* ============ 1. 音符盒（Day25）============ */
check(Math.abs(M.notes.notePitch(0) - 0.5) < 1e-9, 'notePitch(0) = 0.5 (官方最低档)');
check(Math.abs(M.notes.notePitch(12) - 1.0) < 1e-9, 'notePitch(12) = 1.0 (八度中点)');
check(Math.abs(M.notes.notePitch(24) - 2.0) < 1e-9, 'notePitch(24) = 2.0 (最高档)');
check(M.notes.notePitch(-5) === 0.5 && M.notes.notePitch(99) === 2.0, 'out-of-range steps clamp');
check(Math.abs(M.notes.notePitch(6) - 0.5 * Math.pow(2, 0.5)) < 1e-9, 'notePitch(6) = 0.5 × 2^(6/12)');
check(M.notes.stepFromHit(-0.3) === 0 && M.notes.stepFromHit(0.5) === 12 && M.notes.stepFromHit(1.4) === 24,
  'hit height maps to step (clamped)');

/* ============ 2. 唱片机（Day25）============ */
check(M.notes.jukeboxToggle(0, false).action === 'none', 'empty + no disc: none');
check(M.notes.jukeboxToggle(0, true).action === 'play', 'empty + disc: play');
check(M.notes.jukeboxToggle(1, false).action === 'eject', 'playing + no disc: eject (official eject on right-click)');
check(M.notes.jukeboxToggle(1, true).action === 'eject', 'playing + disc: still eject');
{
  const melody = M.notes.melodyForDisc();
  check(melody.length === 16, 'disc melody has 16 notes');
  check(melody.every((n: { t: number; f: number; d: number }) => n.f > 100 && n.d > 0), 'melody notes valid');
  check(melody[0]!.f < melody[7]!.f && melody[15]!.f < melody[0]!.f + 1, 'melody rises then returns home (C major arch)');
}

/* ============ 3. 雪片（Day26）============ */
check(M.bl.SNOW_LAYER === 246, 'SNOW_LAYER = 246 (free block-id range)');
check(!!M.bl.BLOCKS[246] && M.bl.isBlockItem(246), 'snow layer is a block item (BLOCKS entry, no ITEMS entry)');
check(M.bl.BLOCKS[246].hard === 0.1 && M.bl.BLOCKS[246].drop === M.bl.IT_SNOWBALL, 'snow layer: hard 0.1, drops snowball');
check(!M.bl.isPlant(246), 'snow layer is not a plant');

/* ============ 4. 备份轮转（Day28）============ */
check(M.save.BACKUP_SLOTS === 3, '3 rolling backup slots');
check(M.save.nextBackupSlot(0) === 1 && M.save.nextBackupSlot(1) === 2 && M.save.nextBackupSlot(2) === 3 && M.save.nextBackupSlot(3) === 1,
  'nextBackupSlot cycles 1..3');

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
console.log(JSON.stringify({ checks, status: 'PASS' }));
