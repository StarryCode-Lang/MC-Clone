// tsc 修复批次 1：松散 JS 风格 → 合法 TS（不改运行时语义，仅 underB 为显式 bug 修复）
import fs from 'node:fs';

const fixes = [
  // globals.d.ts 单独写
  ['src/globals.d.ts', null, `interface Window {\n  __syncCamFar?: () => void;\n  __sky?: any;\n  GAME?: any;\n  webkitAudioContext?: any;\n}\n`],

  // audio.ts
  ['src/audio.ts', 'new (window.AudioContext || window.webkitAudioContext)()', 'new ((window as any).AudioContext || (window as any).webkitAudioContext)()'],
  ['src/audio.ts', 'export function playNoise(dur, type, freq, vol, q, slideTo) {', 'export function playNoise(dur, type?, freq?, vol?, q?, slideTo?) {'],
  ['src/audio.ts', 'export function playTone(freq, dur, type, vol, slideTo) {', 'export function playTone(freq, dur, type?, vol?, slideTo?) {'],
  ['src/audio.ts', 'export function sndMob(type, v) {', 'export function sndMob(type, v?) {'],
  ['src/audio.ts', 'export function sndHurt(v) {', 'export function sndHurt(v?) {'],

  // menus.ts
  ['src/menus.ts', "const elRes = document.getElementById('setRes'), elSens = document.getElementById('setSens');", "const elRes = document.getElementById('setRes') as HTMLSelectElement, elSens = document.getElementById('setSens') as HTMLInputElement;"],
  ['src/menus.ts', "const elFov = document.getElementById('setFov'), elBob = document.getElementById('setBob'), elVol = document.getElementById('setVol');", "const elFov = document.getElementById('setFov') as HTMLInputElement, elBob = document.getElementById('setBob') as HTMLInputElement, elVol = document.getElementById('setVol') as HTMLInputElement;"],
  ['src/menus.ts', "const elRd = document.getElementById('setRd'), elLang = document.getElementById('setLang');", "const elRd = document.getElementById('setRd') as HTMLSelectElement, elLang = document.getElementById('setLang') as HTMLSelectElement;"],

  // map.ts
  ['src/map.ts', 'export function ensureMapBase(force) {', 'export function ensureMapBase(force?) {'],
  ['src/map.ts', "const cv = document.getElementById('mapCanvas');\n  const g = cv.getContext('2d');", "const cv = document.getElementById('mapCanvas') as HTMLCanvasElement;\n  const g = cv.getContext('2d');"],

  // survival.ts
  ['src/survival.ts', 'hf.style.opacity = 0.55;', "hf.style.opacity = '0.55';"],
  ['src/survival.ts', 'setTimeout(() => { hf.style.opacity = 0; }, 130);', "setTimeout(() => { hf.style.opacity = '0'; }, 130);"],

  // creative.ts
  ['src/creative.ts', 'toastEl.style.opacity = 1;', "toastEl.style.opacity = '1';"],
  ['src/creative.ts', 'toastTimer = setTimeout(() => { toastEl.style.opacity = 0; }, 2200);', "toastTimer = setTimeout(() => { toastEl.style.opacity = '0'; }, 2200);"],

  // inventory.ts
  ['src/inventory.ts', 'tooltipEl.style.opacity = 1;', "tooltipEl.style.opacity = '1';"],
  ['src/inventory.ts', 'tooltipTimer = setTimeout(() => tooltipEl.style.opacity = 0, 1300);', "tooltipTimer = setTimeout(() => tooltipEl.style.opacity = '0', 1300);"],
  ['src/inventory.ts', 'export function selectSlot(i) {', 'export let selectSlot = (i: any) => {'],
  ['src/inventory.ts', '  }\n}\nupdateHotbar();', '  }\n};\nupdateHotbar();'],

  // entities.ts
  ['src/entities.ts', 'export function spawnMobAt(x, z, type, home) {', 'export function spawnMobAt(x, z, type, home?) {'],
  ['src/entities.ts', '  const m = { type, pos:', '  const m: any = { type, pos:'],

  // input.ts
  ['src/input.ts', 'if (document.activeElement && document.activeElement.blur) document.activeElement.blur();', 'const ae = document.activeElement as HTMLElement; if (ae && ae.blur) ae.blur();'],
  ['src/input.ts', "if (e.target.id === 'btnPlay') lockPointer();", "if ((e.target as HTMLElement).id === 'btnPlay') lockPointer();"],

  // interaction.ts（underB：原代码引用了 player.js 函数内的局部变量——生存模式挖掘必崩的潜伏 bug；按 player.js 同源定义显式计算）
  ['src/interaction.ts', 'if (underB === IRON_BLOCK) spd *= 1.35;', 'const underB = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.1), Math.floor(player.pos.z));\n      if (underB === IRON_BLOCK) spd *= 1.35;'],

  // main.ts
  ['src/main.ts', 'const pump = (n, step) => {', 'const pump = (n: number, step?: number) => {'],
  ['src/main.ts', 'const waitFrames = n => new Promise(r => {', 'const waitFrames = (n: number) => new Promise<void>(r => {'],
  ['src/main.ts', 'const cfg = { sky: [224, skyCenter],', 'const cfg: any = { sky: [224, skyCenter],'],

  // worldgen.ts
  ['src/worldgen.ts', 'const box = (bx, by, bz, w, ht, d, t) => {', 'const box = (bx, by, bz, w, ht, d, t?: any) => {'],

  // world.ts（buildChunkMesh 第二参数从未被 mesher 使用，删除）
  ['src/world.ts', 'buildChunkMesh(c, c.lodFar === true);', 'buildChunkMesh(c);'],
  ['src/world.ts', 'buildChunkMesh(ch, ch.lodFar === true);', 'buildChunkMesh(ch);'],

  // player.ts
  ['src/player.ts', 'export const keys = {};', 'export const keys: Record<string, boolean> = {};'],
];

let applied = 0, failed = [];
for (const [f, from, to] of fixes) {
  if (from === null) { fs.writeFileSync(f, to); applied++; continue; }
  let src = fs.readFileSync(f, 'utf8');
  if (!src.includes(from)) { failed.push(f + ' MISSING: ' + from.slice(0, 60)); continue; }
  src = src.split(from).join(to);
  fs.writeFileSync(f, src);
  applied++;
}
console.log('applied:', applied, 'failed:', failed.length);
if (failed.length) console.log(failed.join('\n'));
