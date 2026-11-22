/* 契约测试：R71+R72 红石 VIII + 音效 III + 粒子系统 III —— node 直跑：node test/contracts/r71_r72.ts
 *
 * 覆盖（5 个自打包 bundle，各自独立桩集）：
 *   A. r71_redstone（redstone_rules/redstone/blocks 真实 + world 世界桩 Map 存储 + 消费者桩）
 *      1. 比较器输出强度刻度色调（comparatorOutputColor 纯函数）：0 = 熄灭暗红、15 = 亮绿、
 *         8 = 黄绿过渡、越界钳制、红→绿 hue 单调（图集 352 槽满 → 120 tile 变体改运行时调制的口径）
 *      2. 强度侧表钩子接线：拉杆→红石线→比较器网络重算 → redstone.ts 经 __mcComparatorLevel
 *         写 (7,64,5,15)；拉杆关闭重算 → 归零写 0（渲染层随之移除刻度条）
 *   B. r71_ext（redstone_ext 真实 + 渲染链桩 + world 桩）
 *      3. 强度侧表 + 刻度条渲染对账：写表 → updateRedstoneExt 对账 → comparatorLevelState
 *         快照 + scene.add 刻度网格（MeshBasicMaterial.color = comparatorOutputColor(level)、
 *         位置悬于比较器输出端薄台上方）；强度归 0 → 移除；越界钳 1-15；格子被替换成
 *         非比较器 → 侧表清除（syncSweep 对账语义）
 *   C. r71_audio_nether / r71_audio_end（audio 真实 + config 维度桩 + fake AudioContext，r69 桩模式）
 *      4. 维度环境音：nether 会话 dimensionAmbientKind==='nether' + initAudio 启动低频轰鸣层
 *         （双振荡器 55/56.7Hz + 层增益 0.05 + 深低通 140Hz 噪声垫底 + LFO 起伏，无主世界
 *         风声/鸟鸣路径）；end 会话 ==='end' + 空灵层（392/588.6Hz 纯五度 + 0.018 + 220Hz）
 *      5. 爆炸距离衰减音：explosionGain 端点（0→1 / 16→0.5 / 32→0 / 负→1）+ sndExplosionAt
 *         近场按衰减播放（gain = 0.55 × explosionGain(dist)）+ 32 格外静默不建节点
 *   D. r71_fx（fx 真实 + three/webgpu 真实 + r65_fx 桩集）
 *      6. 粒子重力乘数：burst(g=2) 粒子 vy 积分 = −pool.gravity×2×dt（爆炸碎片更坠）；
 *         乘数 <0 浮力上升（传送门粒子 vy 积分为正）；spawnParticles/burst 默认 1 透传；
 *         probe 视图（vel/gravMul/cursor/poolGravity）与 aScale 生命周期共存
 *      7. 传送门粒子：spawnPortalParticles 发浮力紫色粒子（gravMul=PORTAL_BURST_GRAVITY<0、
 *         col 紫色 r/b 高 g 低，hash2 确定性相位）
 *
 * 运行方式说明（同 r69/r65 自打包模式）：重依赖以桩模块替换；粒子 bundle 用真实 three/webgpu。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

async function bundle(name: string, entrySource: string, stubs: Record<string, string>, stubMatch: RegExp) {
  const entryPath = path.join(tmpDir, name + '_entry.ts');
  writeFileSync(entryPath, entrySource);
  const leafStubs = {
    name: name + '-leaf-stubs',
    resolveId(source: string, importer: string | undefined) {
      if (!importer) return null;
      const imp = importer.replace(/\\/g, '/');
      if (!imp.includes('/src/') && !imp.includes(name + '_entry')) return null;
      const m = stubMatch.exec(source.replace(/^\.\//, ''));
      return m ? 'stub:' + m[2] : null; // 组 1 = 可选 ../.. 前缀，组 2 = 模块名（同 r62 模式）
    },
    load(id: string) {
      return id.startsWith('stub:') ? stubs[id.slice(5)] : null;
    },
  };
  const { rolldown } = await import('rolldown');
  const built = await rolldown({
    input: { [name]: entryPath },
    platform: 'node',
    plugins: [leafStubs as never],
    transform: { typescript: { onlyRemoveTypeImports: true } },
  });
  const gen = await built.generate({ format: 'esm', banner: BANNER });
  await built.close();
  const bundlePath = path.join(tmpDir, name + '.mjs');
  writeFileSync(bundlePath, gen.output[0].code);
  const M = await import(pathToFileURL(bundlePath).href) as Record<string, unknown>;
  try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }
  return M;
}

/* —— 通用 banner：DOM/location 桩 + createElement 记录（r65 同款）——
 * fakeCtx 覆盖 2d 常用方法（fx.ts 模块级 flameTex IIFE 会真画布绘制，no-op 化保模块可加载） */
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
const fakeGradient = () => ({ addColorStop() {} });
const fakeCtx = {
  fillStyle: '', strokeStyle: '', globalAlpha: 1, font: '', textAlign: '', textBaseline: '',
  drawImage() {}, clearRect() {}, fillRect() {}, strokeRect() {}, fillText() {}, strokeText() {},
  beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {}, quadraticCurveTo() {}, arc() {}, ellipse() {}, rect() {}, fill() {}, stroke() {}, clip() {},
  save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, setTransform() {}, setLineDash() {},
  createRadialGradient: fakeGradient, createLinearGradient: fakeGradient, createPattern() { return null; },
  getImageData() { return { data: new Uint8ClampedArray(4) }; }, putImageData() {},
};
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => fakeCtx, width: 0, height: 0, textContent: '', title: '', parentNode: null, innerHTML: '' });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null, body: { appendChild() {} } };
globalThis.performance = globalThis.performance ?? { now: () => Date.now() };
`;

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const approx = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

/* ==================== Bundle A：比较器强度刻度色调 + 强度侧表钩子接线 ==================== */
const A = await bundle('r71_redstone', `
import { notifyRedstone, updateRedstone, resetRedstoneRuntime, redstoneStats, redstonePending } from '../../src/redstone';
import { comparatorOutputColor } from '../../src/redstone_rules';
import { LEVER_ON, RS_WIRE, comparatorId, comparatorDir, isComparator, leverToggled } from '../../src/blocks';
import { getBlock as worldGet, setBlock as worldSet } from './world';
(globalThis as Record<string, unknown>).__notifyRedstone = notifyRedstone;
const levels: Array<[number, number, number, number]> = [];
(globalThis as Record<string, unknown>).__mcComparatorLevel = (x: number, y: number, z: number, lv: number) => { levels.push([x, y, z, lv]); };
export { notifyRedstone, updateRedstone, resetRedstoneRuntime, redstoneStats, comparatorOutputColor, LEVER_ON, RS_WIRE, comparatorId, comparatorDir, isComparator, leverToggled, redstonePending, worldGet, worldSet };
export function levelsArr() { return levels; }
`, {
  world: `const store = new Map();
export const ckey = (cx, cz) => cx + ',' + cz;
export const ckeyDecode = () => [0, 0]; // 第0波：数值区块键反解（桩）
export function getBlock(x, y, z) { return store.get(x + ',' + y + ',' + z) ?? 0; }
export function setBlock(x, y, z, t) {
  const old = store.get(x + ',' + y + ',' + z) ?? 0;
  if (old === t) return;
  store.set(x + ',' + y + ',' + z, t);
  const f = globalThis.__notifyRedstone;
  if (typeof f === 'function') f(x, y, z, old, t);
}`,
  tnt: 'export function igniteTnt() {}',
  notes: 'export function playNoteBlock() {} export function ringBell() {} export function jukeboxIsPlaying() { return false; }',
  achievements: 'export function achvIronDoor() {}',
  player: 'export const player = { pos: { x: 0, y: 64, z: 0 }, vel: { x: 0, y: 0, z: 0 } };',
  entities: 'export const mobs = [];',
  chest: 'export const chestContents = new Map();\nexport function chestPartner() { return null; }',
  frames: 'export const frameContents = new Map(); export function frameRotation() { return 0; }',
  furnace: 'export const furnaceState = new Map();',
  brew: 'export const brewState = new Map();',
  dispenser: 'export function notifyDispenserPower() {}',
  hopper: 'export function notifyHopperPower() {} export function hopperContentsAt() { return []; }',
}, /^(\.\.\/\.\.\/)?\.?\/?(world|tnt|notes|achievements|player|entities|chest|frames|furnace|brew|dispenser|hopper)$/);
{
  const C = A.comparatorOutputColor as (lv: number) => number;
  const ch = (hex: number, i: number) => (hex >> (i * 8)) & 255;

  /* —— 1. 色调端点（红→绿渐变，红石信号语义）—— */
  check(C(0) === 0x3a0a0a, 'comparatorOutputColor(0) = 熄灭暗红 0x3a0a0a');
  check(C(-3) === C(0) && C(99) === C(15), '越界钳制到 0-15 两端');
  const c15 = C(15), c8 = C(8), c1 = C(1);
  check(ch(c15, 1) > ch(c15, 2) && ch(c15, 1) > ch(c15, 0), '15 = 绿主导（g 通道最大）');
  check(ch(c1, 2) > ch(c1, 1) && ch(c1, 0) < 64, '1 = 红主导（r 最大、b 近零）');
  check(ch(c8, 2) > 0 && ch(c8, 1) > 0 && ch(c8, 1) > ch(c8, 0), '8 = 黄绿过渡（r/g 均高、b 低）');
  check(ch(C(15), 1) > ch(c8, 1), 'hue 红→绿单调（15 的 g 高于 8）');
  check(C(7.4) === C(7) && C(7.6) === C(8), '小数强度就近取整');
  check(A.isComparator(A.comparatorId(0, 0, true)) as unknown as boolean, 'comparatorId/isComparator 不回归（135-150 段）');

  /* —— 2. 网络重算 → 强度侧表钩子接线（拉杆→线→比较器）—— */
  const A2 = A as unknown as {
    resetRedstoneRuntime: () => void; updateRedstone: (dt: number) => void;
    notifyRedstone: (x: number, y: number, z: number, o: number, t: number) => void;
    redstoneStats: { changes: number };
    LEVER_ON: number; RS_WIRE: number; comparatorId: (d: number, s: number, on: boolean) => number;
    leverToggled: (t: number) => number;
    worldGet: (x: number, y: number, z: number) => number;
    worldSet: (x: number, y: number, z: number, t: number) => void;
    levelsArr: () => Array<[number, number, number, number]>;
  };
  A2.resetRedstoneRuntime();
  const levels = A2.levelsArr();
  A2.worldSet(5, 64, 5, A2.LEVER_ON);
  A2.worldSet(6, 64, 5, A2.RS_WIRE);
  A2.worldSet(7, 64, 5, A2.comparatorId(0, 0, false)); // dir 0（背面 -x = 线方向）
  A2.notifyRedstone(5, 64, 5, 0, A2.LEVER_ON);
  A2.updateRedstone(0.05);
  check(levels.some(l => l[0] === 7 && l[1] === 64 && l[2] === 5 && l[3] === 15),
    `重算后 __mcComparatorLevel 写比较器强度 15（got ${JSON.stringify(levels.at(-1))}）`);
  const nAfterOn = levels.length;
  // 拉杆关闭 → 重算 → 输出归零写 0（渲染层移除刻度条）
  const off = A2.leverToggled(A2.LEVER_ON);
  A2.worldSet(5, 64, 5, off);
  A2.notifyRedstone(5, 64, 5, A2.LEVER_ON, off);
  A2.updateRedstone(0.05);
  check(levels.length > nAfterOn && levels.at(-1)![3] === 0, '断电重算 → 强度写 0（熄灭语义）');
  check(A2.redstoneStats.changes > 0, '重算管线不回归（changes > 0）');
  A2.resetRedstoneRuntime();
}

/* ==================== Bundle B：redstone_ext 强度侧表 + 刻度条渲染对账 ==================== */
const B = await bundle('r71_ext', `
import { updateRedstoneExt, resetRedstoneExtRuntime, comparatorLevelState, redstoneExtState } from '../../src/redstone_ext';
import { comparatorOutputColor } from '../../src/redstone_rules';
import { comparatorId, STONE } from '../../src/blocks';
import { added, removed } from './render';
import { setBlock } from './world';
export { updateRedstoneExt, resetRedstoneExtRuntime, comparatorLevelState, redstoneExtState, comparatorOutputColor, comparatorId, STONE, added, removed, setBlock };
`, {
  render: 'export const added = [];\nexport const removed = [];\nexport const scene = { add(m) { added.push(m); }, remove(m) { removed.push(m); } };\nexport const camera = { position: { x: 0, y: 0, z: 0 } };',
  atlas: 'export const atlasTex = {};',
  tileuv: 'export function tileUV() { return [0, 0, 1, 1]; }',
  mesher_materials: 'export const matFurniture = {};',
  lighting: 'export function getLightRaw() { return 0; }',
  weather: 'export let weather = "clear";\nexport const wCur = { rain: 0, snow: 0 };',
  savedata: 'export function markSaveDirty() {}',
  worldgen: 'export function heightAt() { return 64; }',
  world: `const store = new Map();
export const ckey = (cx, cz) => cx + ',' + cz;
export const ckeyDecode = () => [0, 0]; // 第0波：数值区块键反解（桩）
export const chunks = new Map();
export function getBlock(x, y, z) { return store.get(x + ',' + y + ',' + z) ?? 0; }
export function setBlock(x, y, z, t) { store.set(x + ',' + y + ',' + z, t); }`,
  crops: 'export function berryStageOf() { return 0; }',
  player: 'export const player = { pos: { x: 8.5, y: 64, z: 8.5 }, vel: { x: 0, y: 0, z: 0 } };',
}, /^(\.\.\/\.\.\/)?\.?\/?(render|atlas|tileuv|mesher_materials|lighting|weather|savedata|worldgen|world|crops|player)$/);
{
  const hook = (globalThis as Record<string, unknown>).__mcComparatorLevel as (x: number, y: number, z: number, lv: number) => void;
  check(typeof hook === 'function', 'redstone_ext 注册 __mcComparatorLevel 钩子（redstone.ts 注入路径）');
  B.resetRedstoneExtRuntime();
  const added = B.added as unknown[];
  const removed = B.removed as unknown[];
  added.length = 0; removed.length = 0;

  // 写强度 12 → 对账 → 侧表快照 + 刻度网格（材质 color = comparatorOutputColor(12)）
  (B.setBlock as (x: number, y: number, z: number, t: number) => void)(3, 64, 3, (B.comparatorId as (d: number, s: number, on: boolean) => number)(0, 0, true));
  hook(3, 64, 3, 12);
  B.updateRedstoneExt(0.3); // sweepT 0.25s 到期 → syncSweep → tickSweep
  const st = B.comparatorLevelState() as Array<{ x: number; y: number; z: number; level: number }>;
  check(st.length === 1 && st[0].x === 3 && st[0].y === 64 && st[0].z === 3 && st[0].level === 12,
    `强度侧表快照 (3,64,3)=12（got ${JSON.stringify(st)}）`);
  const tick = added.at(-1) as { position: { x: number; y: number; z: number }; material: { color: { getHex(): number } } } | undefined;
  check(!!tick && !!tick.material, '对账建出刻度网格（scene.add）');
  check(tick!.material.color.getHex() === (B.comparatorOutputColor as (n: number) => number)(12),
    '刻度材质 color = comparatorOutputColor(12)（红→绿运行时调制，零新贴图）');
  approx(tick!.position.x, 3.8, 1e-9);
  approx(tick!.position.y, 64.138, 1e-9);
  approx(tick!.position.z, 64.5, 1e-9);
  check((B.redstoneExtState() as { comparatorLevels: number }).comparatorLevels === 1, '诊断态含 comparatorLevels 计数');

  // 强度归 0 → 侧表清除 + 网格移除
  added.length = 0; removed.length = 0;
  hook(3, 64, 3, 0);
  B.updateRedstoneExt(0.3);
  check((B.comparatorLevelState() as unknown[]).length === 0 && removed.includes(tick!),
    '熄灭 → 侧表清空且刻度网格出场景（scene.remove）');

  // 越界钳 1-15
  (B.setBlock as (x: number, y: number, z: number, t: number) => void)(4, 64, 4, (B.comparatorId as (d: number, s: number, on: boolean) => number)(1, 1, true));
  hook(4, 64, 4, 99);
  B.updateRedstoneExt(0.3);
  const st2 = B.comparatorLevelState() as Array<{ level: number }>;
  check(st2.length === 1 && st2[0].level === 15, '强度越界钳到 15');

  // 强度改写跟随 + 格子被替换成非比较器 → 对账清除侧表
  hook(4, 64, 4, 5);
  B.updateRedstoneExt(0.3);
  check((B.comparatorLevelState() as Array<{ level: number }>)[0].level === 5, '强度改写跟随（5）');
  (B.setBlock as (x: number, y: number, z: number, t: number) => void)(4, 64, 4, B.STONE as number);
  B.updateRedstoneExt(0.3);
  check((B.comparatorLevelState() as unknown[]).length === 0, '格子被替换成非比较器 → 对账清除侧表');
  B.resetRedstoneExtRuntime();
  check((B.comparatorLevelState() as unknown[]).length === 0, 'resetRedstoneExtRuntime 清侧表（测试隔离）');
}

/* ==================== Bundle C1/C2：维度环境音 + 爆炸距离衰减（fake AC 捕获） ==================== */
/* config 维度桩（NETHER_WORLD/END_WORLD）+ fake AudioContext 捕获节点参数（r69 桩扩展） */
function audioStubs(nether: boolean, end: boolean): { config: string; extra: string } {
  return {
    config: `const __oscs = []; const __gains = []; const __filters = []; const __sources = []; const __paramCalls = [];
const fakeParam = (name) => ({ value: 0, Q: { value: 0 },
  setTargetAtTime(v) { __paramCalls.push([name, 'target', v]); },
  setValueAtTime(v) { __paramCalls.push([name, 'set', v]); },
  linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
globalThis.__r71ac = {
  get oscs() { return __oscs; }, get gains() { return __gains; },
  get filters() { return __filters; }, get sources() { return __sources; }, get paramCalls() { return __paramCalls; },
};
const fakeAC = {
  currentTime: 1, state: 'running', destination: {},
  listener: { positionX: { value: 0 }, positionY: { value: 0 }, positionZ: { value: 0 } },
  resume() { return Promise.resolve(); },
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; },
  createBufferSource() { const s = { buffer: null, loop: false, playbackRate: { value: 1 }, connect() {}, start() {}, stop() {} }; __sources.push(s); return s; },
  createBiquadFilter() { const f = { type: '', frequency: fakeParam('filter'), Q: { value: 0 }, connect() {} }; __filters.push(f); return f; },
  createGain() { const g = { gain: fakeParam('gain'), connect() {} }; __gains.push(g); return g; },
  createOscillator() { const o = { type: '', frequency: fakeParam('osc'), connect() {}, start() {}, stop() {} }; __oscs.push(o); return o; },
};
globalThis.window.AudioContext = function () { return fakeAC; };
export let AC = null;
export const _noiseBuf = null;
export function _setAC(c) { AC = c; }
export function _setSndLPF() {}
export function _setSndMaster(m) { sndMaster = m; }
export function _set_noiseBuf() {}
export const muted = false;
export const settings = { vol: 0.5 };
export let sndMaster = null;
export const NETHER_WORLD = ${nether};
export const END_WORLD = ${end};`,
    extra: '',
  };
}
function runAudioBundle(name: string, nether: boolean, end: boolean) {
  return bundle(name, `
import { initAudio, dimensionAmbientKind, dimensionAmbientVoice, DIMENSION_AMBIENT_VOICES,
  explosionGain, sndExplosionAt, setAudioListener, EXPLOSION_RANGE } from '../../src/audio';
export const au = { initAudio, dimensionAmbientKind, dimensionAmbientVoice, DIMENSION_AMBIENT_VOICES, explosionGain, sndExplosionAt, setAudioListener, EXPLOSION_RANGE };
export const ac = globalThis.__r71ac;
`, {
    config: audioStubs(nether, end).config,
    render: 'export const sunDir = { x: 0.5, y: 1, z: 0.2 };',
    blocks: 'export const BEDROCK = 1, BRICKS = 2, COBBLE = 3, GRAVEL = 4, LOG = 5, PLANKS = 6, SAND = 7, STONE = 8;',
  }, /^(\.\.\/\.\.\/)?\.?\/?(config|render|blocks)$/);
}
{
  /* —— 4a. nether 低频轰鸣层 —— */
  const N = await runAudioBundle('r71_audio_nether', true, false);
  check((N.au.dimensionAmbientKind as () => string)() === 'nether', 'nether 会话 dimensionAmbientKind = nether');
  const vn = (N.au.dimensionAmbientVoice as (k: 'nether') => { freqA: number; freqB: number; oscGain: number; noiseGain: number; noiseLPF: number; lfoHz: number })('nether');
  approx(vn.freqA, 55); approx(vn.freqB, 56.7); approx(vn.oscGain, 0.05); approx(vn.noiseLPF, 140);
  check((N.au.DIMENSION_AMBIENT_VOICES as Record<string, unknown>).nether === vn, 'DIMENSION_AMBIENT_VOICES 表引用一致');
  (N.au.initAudio as () => void)();
  const ac = N.ac as { oscs: Array<{ frequency: { value: number } }>; gains: Array<{ gain: { value: number } }>; filters: Array<{ type: string; frequency: { value: number } }>; sources: unknown[] };
  const freqs = ac.oscs.map(o => o.frequency.value);
  check(ac.oscs.length === 3, `nether 层 3 个振荡器（2 声部 + LFO，got ${ac.oscs.length}）`);
  check(freqs.includes(55) && freqs.includes(56.7), `双低频声部 55/56.7Hz（got ${freqs}）`);
  check(freqs.includes(vn.lfoHz), `LFO ${vn.lfoHz}Hz 起伏调制`);
  check(ac.gains.some(g => Math.abs(g.gain.value - 0.05) < 1e-9), '层增益 0.05');
  check(ac.filters.some(f => f.type === 'lowpass' && f.frequency.value === 140), '噪声垫底深低通 140Hz');
  check(ac.sources.length === 1, `噪声垫底单源（主世界风声路径未走，got ${ac.sources.length}）`);

  /* —— 5. 爆炸距离衰减（纯函数端点 + 位置化播放）—— */
  const eg = N.au.explosionGain as (d: number) => number;
  check(eg(0) === 1 && eg(-5) === 1, '爆炸增益端点：0/负距离 = 1');
  approx(eg(16), 0.5, 1e-9);
  check(eg(32) === 0 && (N.au.EXPLOSION_RANGE as number) === 32, 'EXPLOSION_RANGE 32 格，32 格外 = 0');
  approx(eg(31), 1 / 32, 1e-9);
  (N.au.setAudioListener as (x: number, y: number, z: number) => void)(0, 0, 0);
  const before = ac.gains.length + ac.paramCalls.length;
  (N.au.sndExplosionAt as (x: number, y: number, z: number, v?: number) => void)(4, 0, 0);
  const after = ac.gains.length + ac.paramCalls.length;
  check(after > before, '近场爆炸音播放（4 格，建节点）');
  check((ac.paramCalls as Array<[string, string, number]>).some(c => c[0] === 'gain' && c[1] === 'set' && Math.abs(c[2] - 0.55 * eg(4)) < 1e-9),
    `爆炸音量 = 0.55 × explosionGain(4) = ${0.55 * eg(4)}`);
  const beforeFar = ac.gains.length + ac.paramCalls.length;
  (N.au.sndExplosionAt as (x: number, y: number, z: number, v?: number) => void)(100, 0, 0);
  check(ac.gains.length + ac.paramCalls.length === beforeFar, '32 格外静默不建节点');

  /* —— 4b. end 虚空回响层 —— */
  const E = await runAudioBundle('r71_audio_end', false, true);
  check((E.au.dimensionAmbientKind as () => string)() === 'end', 'end 会话 dimensionAmbientKind = end');
  const ve = (E.au.dimensionAmbientVoice as (k: 'end') => { freqA: number; freqB: number; oscGain: number; noiseLPF: number })('end');
  approx(ve.freqA, 392); approx(ve.freqB, 588.6); approx(ve.oscGain, 0.018); approx(ve.noiseLPF, 220);
  (E.au.initAudio as () => void)();
  const acE = E.ac as { oscs: Array<{ frequency: { value: number } }>; gains: Array<{ gain: { value: number } }>; filters: Array<{ type: string; frequency: { value: number } }> };
  const freqsE = acE.oscs.map(o => o.frequency.value);
  check(freqsE.includes(392) && freqsE.includes(588.6), `end 空灵纯五度声部 392/588.6Hz（got ${freqsE}）`);
  check(acE.gains.some(g => Math.abs(g.gain.value - 0.018) < 1e-9), 'end 层增益 0.018（更轻）');
  check(acE.filters.some(f => f.type === 'lowpass' && f.frequency.value === 220), 'end 垫底低通 220Hz');
}

/* ==================== Bundle D：粒子重力/浮力 + 传送门粒子（three/webgpu 真实） ==================== */
const D = await bundle('r71_fx', `
import { burst, spawnParticles, updateParticles, particleLifeProbe, particlePoolStats,
  spawnPortalParticles, PORTAL_BURST_GRAVITY, PORTAL_PUFF_COLOR, PORTAL_PUFF_INTERVAL } from '../../src/fx';
export { burst, spawnParticles, updateParticles, particleLifeProbe, particlePoolStats,
  spawnPortalParticles, PORTAL_BURST_GRAVITY, PORTAL_PUFF_COLOR, PORTAL_PUFF_INTERVAL };
`, {
  render: 'export const scene = { add() {} };\nexport const camera = { position: { x: 0, y: 0, z: 0 } };',
  world: 'export const chunks = new Map();\nexport function getBlock() { return 0; }\nexport function setBlock() {}\nexport function ckey() { return ""; }\nexport const ckeyDecode = () => [0, 0];',
  player: 'export function isSolid() { return false; }\nexport const player = { pos: { x: 0, y: 64, z: 0 }, vel: { x: 0, y: 0, z: 0 } };',
  atlas: 'export const tileAvg = [];',
  mesher: 'export const matOpaque = {};\nexport const uLightsUniform = {};',
  inventory: 'export function addItem() { return false; }\nexport function blockGeo() { return null; }',
  entities: 'export const mobs = [];\nexport function killMob() {}\nexport function spawnMobAt() { return null; }',
  effects: 'export function addEffect() {}\nexport function effectRemaining() { return 0; }',
  armor: 'export const armorSlots = [null, null, null, null];',
  orbs: 'export function spawnOrbs() {}',
  interaction: 'export function camDir() { return { x: 0, y: 0, z: 1 }; }',
  audio: 'export function playNoise() {}\nexport function playTone() {}\nexport function sndHurt() {}\nexport function sndMobAt() {}\nexport function scheduleThunder() {}',
  survival: 'export function damage() {}',
  achievements: 'export function achvChanneling() {}\nexport function achvLoyaltyReturn() {}\nexport function achvSniper() {}\nexport function achvTippedHit() {}',
  weather: 'export const wCur = { rain: 0, snow: 0 };',
  redstone_ext: 'export function hitTargetBlock() { return false; }',
  creative: 'export function itemSpriteGeometry() { return null; }\nexport function itemSpriteMaterial() { return null; }',
}, /^(\.\.\/\.\.\/)?\.?\/?(render|world|player|atlas|mesher|inventory|entities|effects|armor|orbs|interaction|audio|survival|achievements|weather|redstone_ext|creative)$/);
{
  type Probe = {
    n: number; live: number; cursor: number; poolGravity: number;
    life: Float32Array; maxLife: Float32Array; scale: Float32Array;
    base: Float32Array; col: Float32Array; vel: Float32Array; gravMul: Float32Array;
  };
  const F = D as unknown as {
    burst: (x: number, y: number, z: number, c: number, g?: number) => void;
    spawnParticles: (x: number, y: number, z: number, tile: number, g?: number) => void;
    updateParticles: (dt: number) => void;
    particleLifeProbe: (name: 'burst') => Probe;
    spawnPortalParticles: (x: number, y: number, z: number, n?: number) => void;
    PORTAL_BURST_GRAVITY: number; PORTAL_PUFF_COLOR: number; PORTAL_PUFF_INTERVAL: number;
  };
  const P = F.particleLifeProbe;
  const idxOf = (p: Probe) => { const i = (p.cursor - 1 + p.n) % p.n; return { i, j: i * 3 }; };

  /* —— 6. 重力乘数：burst(g=2) 更坠（vy 积分 = −gravity×mul×dt）—— */
  F.updateParticles(3); // 清池（burst 寿命 ≤0.8s）
  const p0 = P('burst');
  check(p0.live === 0, '清池后 burst 池空（3s > 寿命上限）');
  F.burst(0, 64, 0, 0xff0000, 2);
  const p1 = P('burst');
  check(p1.live === 14 && p1.poolGravity === 18, `burst 发 14 粒、池重力 18（got live=${p1.live}）`);
  const s1 = idxOf(p1);
  check(p1.gravMul[s1.i] === 2, '重力乘数 2 写入发射粒子');
  check(p1.scale[s1.i] === 1 && p1.hasScaleAttr !== false, 'R65 aScale 生命周期共存（出生满大）');
  const vy0 = p1.vel[s1.j + 1];
  F.updateParticles(0.1);
  const vy1 = P('burst').vel[s1.j + 1];
  approx(vy1 - vy0, -18 * 2 * 0.1, 1e-6);
  check(vy1 - vy0 < -3, `g=2 粒子 0.1s 内 vy 降 3.6（爆炸碎片更坠，got ${(vy1 - vy0).toFixed(3)}）`);

  /* —— 默认 1 / spawnParticles 透传 —— */
  F.updateParticles(3);
  F.burst(0, 64, 0, 0xffffff);
  const d1 = P('burst');
  check(idxOf(d1).i >= 0 && d1.gravMul[idxOf(d1).i] === 1, 'burst 缺省重力乘数 = 1（既有调用零改动）');
  F.updateParticles(3);
  F.spawnParticles(0, 64, 0, 999, 0.5); // tileAvg 桩空 → 取色回退 0x888888
  const d2 = P('burst');
  check(d2.gravMul[idxOf(d2).i] === 0.5, 'spawnParticles gravity 透传（0.5 减重）');

  /* —— 7. 传送门浮力粒子（<0 乘数 → vy 上升）—— */
  check(F.PORTAL_BURST_GRAVITY < 0 && F.PORTAL_PUFF_INTERVAL > 0, `浮力乘数 ${F.PORTAL_BURST_GRAVITY}（<0）+ 发射节拍 ${F.PORTAL_PUFF_INTERVAL}s`);
  F.updateParticles(3);
  F.spawnPortalParticles(1, 64, 2, 1);
  const q = P('burst');
  const sq = idxOf(q);
  check(q.gravMul[sq.i] === F.PORTAL_BURST_GRAVITY, '传送门粒子 = 浮力乘数');
  const r0 = q.col[sq.j], g0 = q.col[sq.j + 1], b0 = q.col[sq.j + 2];
  check(r0 > g0 && b0 > g0, '粒子色 = 紫色（r/b 高于 g，官方 portal 紫近似）');
  const pv0 = q.vel[sq.j + 1];
  F.updateParticles(0.1);
  const pv1 = P('burst').vel[sq.j + 1];
  approx(pv1 - pv0, -18 * F.PORTAL_BURST_GRAVITY * 0.1, 1e-6);
  check(pv1 > pv0, `浮力粒子 0.1s 内 vy 上升 ${(-18 * F.PORTAL_BURST_GRAVITY * 0.1).toFixed(2)}（传送门粒子向上）`);
}

console.log(`r71_r72: ${checks} checks PASS`);
