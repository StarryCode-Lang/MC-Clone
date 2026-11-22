/* 契约测试：第19波 完成度补全 —— 酿造完成反馈 + 漏斗↔熔炉自动化 —— node 直跑：
 *   node test/contracts/wave19_polish.ts
 *
 * 覆盖（3 个自打包 bundle，各自独立桩集，rolldown 头沿用 r65_r66 模式）：
 *   A. w19_audio（audio 真实 + fake AudioContext 含 createPanner/listener 捕获）
 *      1. sndBrewDone() 无坐标 → 至少 2 个振荡器 × 增益入图（短促上扬双音）
 *      2. sndBrewDone({x,y,z}) 16 格内 → 每路经 PannerNode 摆位（linear/16 格/equalpower
 *         + 位置 = 酿造台坐标）；16 格外静默（不建 PannerNode、不入图）
 *      3. sndBeaconActivate 存在且可无异常调用（只加函数、不接线）
 *   B. w19_fx（fx 真实 + 渲染/世界/audio 全桩，r65_fx 同款）
 *      4. spawnBrewParticles(x,y,z) → burstPool 产生 6-10 颗（默认 8）紫色/品红粒子，
 *         发射位置落在给定台顶坐标附近、短寿命（<1s）、重力乘数 > 0（下坠参与），
 *         updateParticles 后 vy 按 gravity × gravMul × dt 递减
 *   C. w19_hopper（hopper 真实 + 假世界/假 furnaceState/假 blocks）
 *      5. 熔炉三条路径各搬运 1 件：上方漏斗 → 输入槽（只收可熔炼物）；
 *         侧面漏斗 → 燃料槽（只收 isFuel）；下方漏斗 → 从产物格抽 1 件（xp 不动）
 *      6. 错位投料拒收（上方塞燃料 / 侧面塞可熔炼物 / 下方顶产物槽）
 *      7. 供能锁定：三条路径在 locked 下全部停转；解锁后恢复
 *      8. 0.4s 节拍：同一漏斗连续两 tick 只搬 1 件（冷却未到不搬）
 *      9. 源码守卫：hopper.ts 用 furnace 导出的 isFuel/isSmeltable，不自建燃料表
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* —— 通用 banner（r65_r66 同款）：DOM/location 桩 + createElement 记录 ——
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
  style: {}, dataset: {}, setAttribute() {}, getContext: () => fakeCtx, width: 0, height: 0, textContent: '', title: '', parentNode: null });
const __created = [];
globalThis.__created = __created;
globalThis.document = { getElementById: () => fakeEl(), createElement: () => { const el = fakeEl(); __created.push(el); return el; }, addEventListener() {}, pointerLockElement: null, body: { appendChild() {} } };
globalThis.performance = globalThis.performance ?? { now: () => Date.now() };
`;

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
      return m ? 'stub:' + m[2] : null; // 组 1 = 可选 ../.. 前缀，组 2 = 模块名（同 r62/r65 模式）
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
  const outDir = path.join(tmpDir, name + '_out');
  mkdirSync(outDir, { recursive: true });
  const entryChunk = gen.output.find(c => c.isEntry) ?? gen.output[0];
  for (const c of gen.output) {
    if (c === entryChunk) continue;
    writeFileSync(path.join(outDir, c.fileName), c.code);
  }
  const bundlePath = path.join(outDir, name + '.mjs');
  writeFileSync(bundlePath, entryChunk.code);
  const M = await import(pathToFileURL(bundlePath).href) as Record<string, unknown>;
  try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }
  try { rmSync(outDir, { recursive: true, force: true }); } catch { /* safe-delete */ }
  return M;
}

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const approx = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

/* ==================== Bundle A：sndBrewDone / sndBeaconActivate（fake AC 捕获） ==================== */
/* config 桩同 r65：fake AudioContext 扩展 createPanner / listener 捕获，__ops 记录连线图 */
const CFG_STUB = `
const __paramCalls = [];
const __ops = [];
const __panners = [];
const fakeParam = (name) => ({ value: 0, Q: { value: 0 },
  setTargetAtTime(v) { __paramCalls.push([name, v]); },
  setValueAtTime(v) { __paramCalls.push([name + 'Set', v]); },
  linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
const fakeAC = {
  currentTime: 0, state: 'running', destination: {},
  listener: { positionX: { value: 0 }, positionY: { value: 0 }, positionZ: { value: 0 } },
  resume() { return Promise.resolve(); },
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; },
  createBufferSource() { return { buffer: null, loop: false, playbackRate: { value: 1 }, __tag: 'src', connect(n) { __ops.push(['src→', n && n.__tag]); }, start() {}, stop() {} }; },
  createBiquadFilter() { return { type: '', frequency: fakeParam('filter'), Q: { value: 0 }, __tag: 'filter', connect(n) { __ops.push(['filter→', n && n.__tag]); } }; },
  createGain() { return { gain: fakeParam('gain'), __tag: 'gain', connect(n) { __ops.push(['gain→', n && n.__tag]); } }; },
  createOscillator() { return { type: '', frequency: fakeParam('osc'), __tag: 'osc', connect(n) { __ops.push(['osc→', n && n.__tag]); }, start() {}, stop() {} }; },
  createPanner() {
    const p = { panningModel: '', distanceModel: '', refDistance: 0, maxDistance: 0, rolloffFactor: 0,
      positionX: { value: 0 }, positionY: { value: 0 }, positionZ: { value: 0 }, __tag: 'panner',
      connect(n) { __ops.push(['panner→', n && n.__tag]); } };
    __panners.push(p);
    return p;
  },
};
export let AC = fakeAC;
export const _noiseBuf = null;
export function _setAC() {}
export function _setSndLPF() {}
export function _setSndMaster() {}
export function _set_noiseBuf() {}
export let muted = false;
export const settings = { vol: 0.8 };
export const sndMaster = { gain: fakeParam('masterGain'), __tag: 'master', connect() {} };
export let NETHER_WORLD = false;
export let END_WORLD = false;
export function resetParamCalls() { __paramCalls.length = 0; }
export function resetOps() { __ops.length = 0; }
export { __paramCalls, __ops, __panners };
`;
const A = await bundle('w19_audio', `
import { sndBrewDone, sndBeaconActivate, setAudioListener, resetVoices, activeVoiceCount, SND_RANGE } from '../../src/audio';
// 钩子必须与 audio 的 './config' 同一 stub 实例（stub:config 单实例），否则 __ops 记进另一份
import { __paramCalls, resetParamCalls, __ops, resetOps, __panners } from './config';
export const AU = { sndBrewDone, sndBeaconActivate, setAudioListener, resetVoices, activeVoiceCount, SND_RANGE };
export { __paramCalls, resetParamCalls, __ops, resetOps, __panners };
`, {
  config: CFG_STUB,
  render: 'export const sunDir = { x: 0.5, y: 1, z: 0.2 };',
  blocks: 'export const BEDROCK = 1, BRICKS = 2, COBBLE = 3, GRAVEL = 4, LOG = 5, PLANKS = 6, SAND = 7, STONE = 8;',
}, /^(\.\.\/\.\.\/)?\.?\/?(config|render|blocks)$/);
{
  const AUo = A as unknown as {
    AU: {
      sndBrewDone: (at?: { x: number; y: number; z: number }) => void;
      sndBeaconActivate: (v?: number, at?: { x: number; y: number; z: number }) => void;
      setAudioListener: (x: number, y: number, z: number) => void;
      resetVoices: () => void;
      activeVoiceCount: () => number;
      SND_RANGE: number;
    };
    __ops: Array<[string, string | null]>;
    __panners: Array<{ positionX: { value: number }; positionY: { value: number }; positionZ: { value: number }; distanceModel: string; maxDistance: number; rolloffFactor: number; panningModel: string }>;
    resetOps: () => void;
  };
  const oscGains = () => AUo.__ops.filter(o => o[0] === 'osc→' && o[1] === 'gain').length;

  /* —— 1. 无坐标：短促上扬双音（≥2 振荡器 × 增益） —— */
  AUo.resetOps();
  AUo.AU.resetVoices();
  AUo.AU.sndBrewDone();
  check(oscGains() >= 2, `sndBrewDone() 至少 2 个振荡器经增益入图（got ${oscGains()}）`);
  check(AUo.__ops.some(o => o[0] === 'gain→' && o[1] === 'master'), '无坐标时增益直连主总线');

  /* —— 2. 坐标化：16 格内每路经 PannerNode（位置 = 酿造台坐标） —— */
  AUo.AU.setAudioListener(0, 64, 0);
  AUo.resetOps();
  AUo.AU.resetVoices();
  AUo.__panners.length = 0;
  AUo.AU.sndBrewDone({ x: 2, y: 64, z: 3 });
  check(AUo.__panners.length >= 2, `sndBrewDone 坐标化每路建 PannerNode（got ${AUo.__panners.length}）`);
  const p0 = AUo.__panners[0];
  check(p0.distanceModel === 'linear' && p0.maxDistance === AUo.AU.SND_RANGE && p0.panningModel === 'equalpower',
    'PannerNode 线性 16 格衰减 + equalpower 摆位（sndChestAt 同口径）');
  check(p0.positionX.value === 2 && p0.positionY.value === 64 && p0.positionZ.value === 3, 'PannerNode 落在酿造台坐标');
  check(AUo.__ops.some(o => o[0] === 'panner→' && o[1] === 'master'), 'PannerNode 接主总线');
  check(oscGains() >= 2, '坐标化路径仍发双音');

  /* —— 16 格外静默：不建 PannerNode、不入图 —— */
  AUo.resetOps();
  AUo.__panners.length = 0;
  AUo.AU.sndBrewDone({ x: 100, y: 64, z: 100 });
  check(AUo.__panners.length === 0 && AUo.__ops.length === 0, '16 格外静默（不建 PannerNode、不入图）');

  /* —— 3. 信标激活（只加函数、不接线） —— */
  AUo.resetOps();
  AUo.AU.resetVoices();
  let beaconNoThrow = true;
  try { AUo.AU.sndBeaconActivate(1); } catch { beaconNoThrow = false; }
  check(beaconNoThrow, 'sndBeaconActivate 可无异常调用');
  check(oscGains() >= 2, 'sndBeaconActivate → 双振荡器入图（供信标集成方接线）');
}

/* ==================== Bundle B：spawnBrewParticles（真实 burstPool） ==================== */
const B = await bundle('w19_fx', `
import { spawnBrewParticles, particleLifeProbe, updateParticles, BREW_PARTICLE_COUNT, BREW_PARTICLE_COLORS, BREW_PARTICLE_GRAVITY } from '../../src/fx';
export const FX = { spawnBrewParticles, particleLifeProbe, updateParticles, BREW_PARTICLE_COUNT, BREW_PARTICLE_COLORS, BREW_PARTICLE_GRAVITY };
`, {
  render: 'export const scene = { add() {} };\nexport const camera = { position: { x: 0, y: 0, z: 0 } };',
  world: 'export const chunks = new Map();\nexport function getBlock() { return 0; }\nexport function setBlock() {}\nexport function ckey() { return ""; }',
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
  redstone_ext: 'export function hitTargetBlock() {}',
  creative: 'export function itemSpriteGeometry() { return {}; }\nexport function itemSpriteMaterial() { return null; }',
}, /^(\.\.\/\.\.\/)?\.?\/?(render|world|player|atlas|mesher|inventory|entities|effects|armor|orbs|interaction|audio|survival|achievements|weather|redstone_ext|creative)$/);
{
  const FXo = B.FX as {
    spawnBrewParticles: (x: number, y: number, z: number) => void;
    particleLifeProbe: (name: 'burst' | 'eat' | 'bubble' | 'flame') => {
      live: number; life: Float32Array; maxLife: Float32Array; vel: Float32Array; gravMul: Float32Array;
      pos: Float32Array; base: Float32Array; poolGravity: number;
    };
    updateParticles: (dt: number) => void;
    BREW_PARTICLE_COUNT: number;
    BREW_PARTICLE_COLORS: readonly number[];
    BREW_PARTICLE_GRAVITY: number;
  };
  const CX = 10.5, CY = 65, CZ = 20.5; // 台顶中心（方块坐标 + 0.5 / +0.9 的取整示意值）
  FXo.spawnBrewParticles(CX, CY, CZ);
  const p = FXo.particleLifeProbe('burst');
  check(p.live >= 6 && p.live <= 10 && p.live === FXo.BREW_PARTICLE_COUNT,
    `spawnBrewParticles 发射 6-10 颗（got ${p.live} / 常量 ${FXo.BREW_PARTICLE_COUNT}）`);
  check(FXo.BREW_PARTICLE_COUNT === 8, '默认 8 颗（6-10 区间内）');
  let posOk = true, lifeOk = true, gravOk = true, hueOk = true;
  const vel0 = new Float32Array(FXo.BREW_PARTICLE_COUNT);
  for (let i = 0; i < p.live; i++) {
    const j = i * 3;
    if (!(Math.abs(p.pos[j] - CX) <= 0.6 && Math.abs(p.pos[j + 1] - CY) <= 0.45 && Math.abs(p.pos[j + 2] - CZ) <= 0.6)) posOk = false;
    if (!(p.maxLife[i] > 0.4 && p.maxLife[i] < 1)) lifeOk = false;
    if (!(p.gravMul[i] > 0)) gravOk = false;
    // 紫色/品红：蓝、红分量明显高于绿分量
    if (!(p.base[j + 2] > p.base[j + 1] && p.base[j] > p.base[j + 1] && p.base[j] > 0.2)) hueOk = false;
    vel0[i] = p.vel[j + 1];
  }
  check(posOk, '发射位置落在台顶坐标附近（±0.6 格内）');
  check(lifeOk, '短寿命（0.4-1.0s）');
  check(gravOk, '逐粒子重力乘数 > 0（下坠参与）');
  check(p.poolGravity > 0 && FXo.BREW_PARTICLE_GRAVITY > 0, 'burstPool 重力为正（18）× 乘数 0.45');
  check(hueOk, '配色为紫色/品红（b、r 分量高于 g）');
  check(FXo.BREW_PARTICLE_COLORS.length >= 2, '至少两种紫/品红色交替');
  FXo.updateParticles(0.1);
  let fallOk = true;
  for (let i = 0; i < FXo.BREW_PARTICLE_COUNT; i++) {
    const dv = p.poolGravity * FXo.BREW_PARTICLE_GRAVITY * 0.1;
    if (!approx(vel0[i] - p.vel[i * 3 + 1], dv, 1e-4)) fallOk = false;
  }
  check(fallOk, 'updateParticles 后 vy 按 gravity×gravMul×dt 递减（重力积分生效）');
}

/* ==================== Bundle C：漏斗 ⇄ 熔炉三条路径（真实 hopper.ts） ==================== */
const C = await bundle('w19_hopper', `
import { registerHopper, notifyHopperPower, updateHoppers, hopperSlotsForTest, hopperState } from '../../src/hopper';
import { getBlock, setBlock, worldReset } from './world';
import { furnaceState, SMELT_ID, FUEL_ID } from './furnace';
export const H = { registerHopper, notifyHopperPower, updateHoppers, hopperSlotsForTest };
// 测试用登记：真实世界里放置漏斗会由 interaction 写入方块；这里补写方块 ID（stub blocks.HOPPER=7002），
// 否则 updateHoppers 首行的「getBlock !== HOPPER」守卫会直接注销登记表。
export function registerHopperForTest(x, y, z, hitFy, lookX, lookZ) {
  registerHopper(x, y, z, hitFy, lookX, lookZ);
  setBlock(x, y, z, 7002);
}
export { hopperState, getBlock, setBlock, worldReset, furnaceState, SMELT_ID, FUEL_ID };
export function resetAll() { hopperState.clear(); furnaceState.clear(); worldReset(); }
export function furnaceFor(x: number, y: number, z: number, init?: { i?: any; f?: any; o?: any; xp?: number }) {
  const st = { i: null, f: null, o: null, prog: 0, burn: 0, burnMax: 1, xp: 0, ...(init ?? {}) };
  furnaceState.set(x + ',' + y + ',' + z, st);
  setBlock(x, y, z, 7001); // FURNACE（stub blocks 的假 ID，isFurnace 认它）
  return st;
}
export function putSlots(x: number, y: number, z: number, slots: Array<{ type: number; count: number } | null>) {
  const st = hopperState.get(x + ',' + y + ',' + z)!;
  for (let i = 0; i < st.slots.length; i++) st.slots[i] = slots[i] ?? null;
}
`, {
  world: `const store = new Map();
const k = (x, y, z) => x + ',' + y + ',' + z;
export function getBlock(x, y, z) { return store.get(k(x, y, z)) ?? 0; }
export function setBlock(x, y, z, t) { store.set(k(x, y, z), t); }
export function worldReset() { store.clear(); }`,
  // 假 blocks：只保留 hopper.ts 用到的谓词/常量（FURNACE 7001 / HOPPER 7002 为假 ID）
  blocks: `export const HOPPER = 7002, IT_BONE_MEAL = 900;
export function isChest() { return false; }
export function isDispenser() { return false; }
export function isDropper() { return false; }
export function isFurnace(t) { return t === 7001; }
export function isHopper(t) { return t === HOPPER; }
export function isComposter() { return false; }
export function composterLevelOf() { return 0; }
export function composterOfLevel(v) { return v; }`,
  // 假 furnaceState + 假判定表（生产代码用的是真实 furnace.isSmeltable / isFuel，见源码守卫）
  furnace: `export const furnaceState = new Map();
export const SMELT_ID = 1000, FUEL_ID = 1001;
export function isSmeltable(t) { return t === SMELT_ID; }
export function isFuel(t) { return t === FUEL_ID; }`,
  // 假 agri_rules：避免真实 agri_rules 反向 import 完整 blocks 注册表导致桩缺导出
  agri_rules: `export const COMPOST_LEVELS = 7;
export function compostChanceOf() { return 1; }
export function compostUse() { return 0; }`,
  savedata: `export function serializeHoppers() { return []; }
export function deserializeHoppers() { return new Map(); }
export function markSaveDirty() {}`,
  chest: `export const chestContents = new Map();
export function getChest() { return []; }`,
  dispenser: `export const dispenserState = new Map();`,
  fx: `export function consumeDropsInCell() { return []; }
export function spawnDrop() {}`,
}, /^(\.\.\/\.\.\/)?\.?\/?(world|blocks|furnace|agri_rules|savedata|chest|dispenser|fx)$/);
{
  const Ho = C as unknown as {
    registerHopperForTest: (x: number, y: number, z: number, hitFy: number, lookX: number, lookZ: number) => void;
    H: {
      registerHopper: (x: number, y: number, z: number, hitFy: number, lookX: number, lookZ: number) => void;
      notifyHopperPower: (x: number, y: number, z: number, powered: boolean) => void;
      updateHoppers: (dt: number) => void;
      hopperSlotsForTest: (x: number, y: number, z: number) => Array<{ type: number; count: number } | null>;
    };
    furnaceState: Map<string, { i: { type: number; count: number } | null; f: { type: number; count: number } | null; o: { type: number; count: number } | null; xp?: number }>;
    SMELT_ID: number; FUEL_ID: number;
    resetAll: () => void;
    furnaceFor: (x: number, y: number, z: number, init?: { i?: unknown; f?: unknown; o?: unknown; xp?: number }) => { i: { type: number; count: number } | null; f: { type: number; count: number } | null; o: { type: number; count: number } | null; xp?: number };
    putSlots: (x: number, y: number, z: number, slots: Array<{ type: number; count: number } | null>) => void;
  };
  const total = (s: Array<{ type: number; count: number } | null>) => s.reduce((a, v) => a + (v?.count ?? 0), 0);
  const FX = 10, FY = 64, FZ = 10; // 熔炉
  const fkey = FX + ',' + FY + ',' + FZ;

  /* —— 5a. 上方漏斗 → 输入槽（可熔炼物） —— */
  Ho.resetAll();
  {
    const fs = Ho.furnaceFor(FX, FY, FZ);
    Ho.registerHopperForTest(FX, FY + 1, FZ, 1, 0, 0); // 顶面放置 → 朝下，正对熔炉
    Ho.putSlots(FX, FY + 1, FZ, [{ type: Ho.SMELT_ID, count: 2 }]);
    Ho.H.updateHoppers(0.4);
    check(fs.i?.type === Ho.SMELT_ID && fs.i.count === 1, '上方漏斗 → 输入槽（可熔炼物进 1 件）');
    check(Ho.H.hopperSlotsForTest(FX, FY + 1, FZ)[0]?.count === 1, '漏斗自身只减少 1 件（2 → 1）');
  }

  /* —— 5b. 侧面漏斗 → 燃料槽（isFuel 判定） —— */
  Ho.resetAll();
  {
    const fs = Ho.furnaceFor(FX, FY, FZ);
    Ho.registerHopperForTest(FX - 1, FY, FZ, 0, 1, 0); // 侧面放置，朝 +x → 熔炉侧面
    Ho.putSlots(FX - 1, FY, FZ, [{ type: Ho.FUEL_ID, count: 1 }]);
    Ho.H.updateHoppers(0.4);
    check(fs.f?.type === Ho.FUEL_ID && fs.f.count === 1, '侧面漏斗 → 燃料槽（燃料进 1 件）');
    check(total(Ho.H.hopperSlotsForTest(FX - 1, FY, FZ)) === 0, '燃料整件搬出（漏斗清空）');
  }

  /* —— 5c. 下方漏斗 ← 产物槽（只抽物品，经验留存） —— */
  Ho.resetAll();
  {
    const OUT = 777;
    const fs = Ho.furnaceFor(FX, FY, FZ, { o: { type: OUT, count: 2 }, xp: 5 });
    Ho.registerHopperForTest(FX, FY - 1, FZ, 1, 0, 0); // 朝下（指向空气），只拉上方熔炉产物
    Ho.H.updateHoppers(0.4);
    check(Ho.H.hopperSlotsForTest(FX, FY - 1, FZ)[0]?.type === OUT, '下方漏斗 ← 熔炉产物格（抽出 1 件）');
    check(fs.o?.count === 1, '产物格减 1 件（2 → 1）');
    check(fs.xp === 5, '经验不随漏斗抽取（官方经验需玩家取，本路径不碰 st.xp）');
  }

  /* —— 6. 错位投料拒收 —— */
  Ho.resetAll();
  {
    const fs = Ho.furnaceFor(FX, FY, FZ);
    Ho.registerHopperForTest(FX, FY + 1, FZ, 1, 0, 0); // 上方
    Ho.putSlots(FX, FY + 1, FZ, [{ type: Ho.FUEL_ID, count: 1 }]);
    Ho.H.updateHoppers(0.4);
    check(fs.i === null && fs.f === null, '上方塞燃料拒收（燃料必须从侧面进）');
    check(total(Ho.H.hopperSlotsForTest(FX, FY + 1, FZ)) === 1, '拒收后燃料留在上方漏斗');

    Ho.resetAll();
    const fs2 = Ho.furnaceFor(FX, FY, FZ);
    Ho.registerHopperForTest(FX - 1, FY, FZ, 0, 1, 0); // 侧面
    Ho.putSlots(FX - 1, FY, FZ, [{ type: Ho.SMELT_ID, count: 1 }]);
    Ho.H.updateHoppers(0.4);
    check(fs2.i === null && fs2.f === null, '侧面塞可熔炼物拒收（侧面只喂燃料槽）');
    check(total(Ho.H.hopperSlotsForTest(FX - 1, FY, FZ)) === 1, '拒收后可熔炼物留在侧面漏斗');

    Ho.resetAll();
    const fs3 = Ho.furnaceFor(FX, FY, FZ);
    Ho.registerHopperForTest(FX, FY - 1, FZ, 0, 0, -1); // 下方，朝 -z（不指向熔炉）→ 另测朝上
    Ho.registerHopperForTest(FX, FY - 1, FZ + 1, 0, 0, -1); // 下方，朝 -z 指向 (FX,FY-1,FZ) 的漏斗，非熔炉
    Ho.registerHopperForTest(FX, FY - 1, FZ, 2, 0, 0); // 底面放置：hitFy=2 非法值也归侧面。改用真朝上：
    Ho.registerHopperForTest(FX, FY - 1, FZ, 1, 0, 0);
    Ho.putSlots(FX, FY - 1, FZ, [{ type: Ho.SMELT_ID, count: 1 }]);
    Ho.putSlots(FX, FY - 1, FZ + 1, [null, null, null, null, null]);
    // 下方漏斗「朝上」推 → 产物槽只取不放 → 拒收
    Ho.H.updateHoppers(0.4);
    check(fs3.i === null && fs3.f === null && fs3.o === null, '下方漏斗向产物槽投料被拒收（只取不放）');
    check(total(Ho.H.hopperSlotsForTest(FX, FY - 1, FZ)) === 1, '拒收后可熔炼物留在下方漏斗');
  }

  /* —— 7. 供能锁定：三条路径全部停转，解锁后恢复 —— */
  Ho.resetAll();
  {
    const OUT = 888;
    const fs = Ho.furnaceFor(FX, FY, FZ, { o: { type: OUT, count: 2 }, xp: 3 });
    Ho.registerHopperForTest(FX, FY + 1, FZ, 1, 0, 0);    // 上方 → 输入
    Ho.registerHopperForTest(FX - 1, FY, FZ, 0, 1, 0);   // 侧面 → 燃料
    Ho.registerHopperForTest(FX, FY - 1, FZ, 1, 0, 0);   // 下方 → 产物
    Ho.putSlots(FX, FY + 1, FZ, [{ type: Ho.SMELT_ID, count: 1 }]);
    Ho.putSlots(FX - 1, FY, FZ, [{ type: Ho.FUEL_ID, count: 1 }]);
    Ho.H.notifyHopperPower(FX, FY + 1, FZ, true);
    Ho.H.notifyHopperPower(FX - 1, FY, FZ, true);
    Ho.H.notifyHopperPower(FX, FY - 1, FZ, true);
    Ho.H.updateHoppers(0.4);
    check(fs.i === null && fs.f === null && fs.o?.count === 2, '供能锁定：输入/燃料/产物三条路径全停转');
    check(total(Ho.H.hopperSlotsForTest(FX, FY + 1, FZ)) === 1
      && total(Ho.H.hopperSlotsForTest(FX - 1, FY, FZ)) === 1
      && total(Ho.H.hopperSlotsForTest(FX, FY - 1, FZ)) === 0, '锁定期间漏斗内容物不变');
    Ho.H.notifyHopperPower(FX, FY + 1, FZ, false);
    Ho.H.notifyHopperPower(FX - 1, FY, FZ, false);
    Ho.H.notifyHopperPower(FX, FY - 1, FZ, false);
    Ho.H.updateHoppers(0.4);
    check(fs.i?.type === Ho.SMELT_ID && fs.f?.type === Ho.FUEL_ID && fs.o?.count === 1,
      '解锁后三条路径恢复（输入/燃料各 1 件，产物抽出 1 件）');
    check(fs.xp === 3, '锁定/解锁全程经验不被漏斗结算');
  }

  /* —— 8. 0.4s 节拍：冷却未到不搬第二件 —— */
  Ho.resetAll();
  {
    const fs = Ho.furnaceFor(FX, FY, FZ);
    Ho.registerHopperForTest(FX, FY + 1, FZ, 1, 0, 0);
    Ho.putSlots(FX, FY + 1, FZ, [{ type: Ho.SMELT_ID, count: 3 }]);
    Ho.H.updateHoppers(0.4); // 第一次：搬 1 件
    Ho.H.updateHoppers(0.1); // 冷却 0.3s：跳过
    check(fs.i?.count === 1, '0.1s 内第二 tick 不搬（0.4s 冷却生效）');
    Ho.H.updateHoppers(0.3); // 冷却归零：再搬 1 件
    check(fs.i?.count === 2, '冷却走完后再搬 1 件（0.4s/件节拍）');
    check(total(Ho.H.hopperSlotsForTest(FX, FY + 1, FZ)) === 1, '累计搬 2 件（3 → 1）');
  }

  /* —— 9. 源码守卫：用 furnace 导出的判定函数，不自建燃料表 —— */
  const hopperSrc = readFileSync(path.join(root, 'src', 'hopper.ts'), 'utf8');
  const furnaceSrc = readFileSync(path.join(root, 'src', 'furnace.ts'), 'utf8');
  check(/import \{[^}]*isSmeltable[^}]*isFuel[^}]*\} from '\.\/furnace'/.test(hopperSrc)
    || (/from '\.\/furnace'/.test(hopperSrc) && /isFuel\(/.test(hopperSrc) && /isSmeltable\(/.test(hopperSrc)),
    'hopper.ts 从 furnace 导入 isSmeltable / isFuel');
  check(!/FUELS|SMELTS/.test(hopperSrc), 'hopper.ts 不自建熔炼/燃料表');
  check(/export function isFuel\(/.test(furnaceSrc) && /export function isSmeltable\(/.test(furnaceSrc),
    'furnace.ts 继续导出 isFuel / isSmeltable（判定表唯一来源）');
}

console.log(JSON.stringify({ checks, status: 'PASS' }));
