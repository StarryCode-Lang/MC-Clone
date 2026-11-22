/* 契约测试：R60 环境氛围 —— node 直跑：node test/contracts/r60_ambient.ts
 *
 * 覆盖：
 *   1. 巨构专属音色映射表（wonder_fx.WONDER_DRONE_VOICES）：≥5 种专属音色 + 指定锚点
 *      （citadel 低沉号角 43/44、crystal 清脆晶振 880/884、factory 炉火低吼 30/33、
 *      inverted 虚空回响 55/55.5）；未知 kind 回落默认 43.2/44.5；全 28 kind 的
 *      频率对均为正序有限值且拍频 ≤ 8Hz（「心跳」不炸）。
 *   2. 巨构粒子色表（R60 补齐）：28 个巨构全部有 color + shardColor + ≥1 个碎块环，
 *      环参数 [dy, radius, count] 均为有效正数（缺色会让该巨构 mote 退化为无碎块光点）。
 *   3. 雷声距离延迟（纯函数）：thunderDelay = dist/340（负距离钳 0、线性单调）；
 *      thunderEchoGain 远场窗（≤16 格 0 / 48 格峰值 / ≥96 格 0）。
 *   4. 室内雨声：rainIndoorGain(sheltered)=×0.4（gain 降 60%）+ setRainAmbient 端到端
 *      （fake AudioContext 捕获 setTargetAtTime：室内 gain 0.064 / LPF 700，露天 0.16 / 3200）。
 *
 * 运行方式说明（同 r54_r55.ts 自打包模式）：wonder_fx 的渲染依赖（render/player/worldgen/
 * achievements/config）以桩模块替换；audio 的 config/blocks/render 同理——config 桩内含
 * fake AudioContext（记录 setTargetAtTime 参数），noise.ts 纯函数走真实代码。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'r60_ambient_entry.ts');
writeFileSync(entryPath, `
import * as WF from '../../src/wonder_fx';
import * as AU from '../../src/audio';
import { __paramCalls, resetParamCalls } from './r60_stub_config';
export { WF, AU, __paramCalls, resetParamCalls };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/* —— config 桩：wonder_fx 与 audio 共用。内含 fake AudioContext：所有 AudioParam 的
 *  setTargetAtTime 调用记录进 __paramCalls（[node 名, 值]），供雨声端到端断言。—— */
const CONFIG_STUB = `
const __paramCalls = [];
const fakeParam = (name) => ({ value: 0, Q: { value: 0 },
  setTargetAtTime(v, t, tc) { __paramCalls.push([name, v]); },
  setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
const fakeAC = {
  currentTime: 0, state: 'running', destination: {},
  resume() { return Promise.resolve(); },
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; },
  createBufferSource() { return { buffer: null, loop: false, playbackRate: { value: 1 }, connect() {}, start() {}, stop() {} }; },
  createBiquadFilter() { return { type: '', frequency: fakeParam('filter'), Q: { value: 0 }, connect() {} }; },
  createGain() { return { gain: fakeParam('gain'), connect() {} }; },
  createOscillator() { return { type: '', frequency: fakeParam('osc'), connect() {}, start() {}, stop() {} }; },
};
export let AC = fakeAC;
export const _noiseBuf = null;
export function _setAC() {}
export function _setSndLPF() {}
export function _setSndMaster() {}
export function _set_noiseBuf() {}
export let muted = false;
export const settings = { vol: 0.8 };
export const sndMaster = fakeAC.createGain();
export const FANTASY_WORLD = true;
// R71/R52 维度开关：真实 src/config.ts:23,25 为
//   export let NETHER_WORLD = params.get('world') === 'nether';
//   export let END_WORLD   = params.get('world') === 'end';
// 契约入口 URL 是 ?seed=1337（无 world 参数）→ 真实 config 在该 URL 下算出的值同为 false
// （自然世界），故桩里按同一语义导出 false，保持桩与真实 config 一致。
export let NETHER_WORLD = false;
export let END_WORLD = false;
export function reducedMotion() { return false; }
export function resetParamCalls() { __paramCalls.length = 0; }
export { __paramCalls };
`;

const STUB_SOURCE: Record<string, string> = {
  config: CONFIG_STUB,
  achievements: 'export function achvWonder() {}',
  player: 'export const player = { pos: { x: 0, y: 64, z: 0 } };',
  render: 'export const scene = { add() {} }; export const sunDir = { x: 0.5, y: 1, z: 0.2 };',
  // wonder_fx 引用的 28 个巨构中心（桩：无地标 → 契约只测表与纯函数，不走 rebuildMotes 候选）
  worldgen: ['airshipCenter', 'aqueductCenter', 'babelCenter', 'bridgeCenter', 'cathedralCenter', 'citadelCenter',
    'colossusCenter', 'colosseumCenter', 'continentCenter', 'crystalCenter', 'elevatorCenter', 'factoryCenter',
    'gardensCenter', 'gizaCenter', 'heliosCenter', 'invertedCenter', 'lighthouseCenter', 'megatowerCenter',
    'obeliskCenter', 'orbitalCenter', 'pantheonCenter', 'parthenonCenter', 'ringCenter', 'skycastleCenter',
    'wallCenter', 'windmillCenter', 'wonderCenter', 'zigguratCenter']
      .map(n => `export function ${n}() { return null; }`).join('\n'),
  blocks: `export const BEDROCK = 1, BRICKS = 2, COBBLE = 3, GRAVEL = 4, LOG = 5, PLANKS = 6, SAND = 7, STONE = 8;`,
};

const stubPlugin = {
  name: 'r60-ambient-contracts-stubs',
  resolveId(source: string, importer: string | undefined) {
    // `?url` 是 Vite 专有后缀，裸 rolldown 不认（把 './x.wasm?url' 当字面文件名 → Windows os error 123）。
    // 真实打包链里 mesher→stream→`new URL('./wasm/worker.ts')` 会把 wasm/worker→wasm/kernel 拉进来；
    // 契约不测 wasm 内核（wasmUrl 只在运行时 fetch），这里替换成占位 URL。
    if (/\.wasm\?url$/.test(source)) return 'stub:wasm-url';
    if (source.endsWith('r60_stub_config')) return 'stub:config';
    if (!importer) return null;
    const norm = importer.replace(/\\/g, '/');
    const m = /^\.\/(config|achievements|player|render|worldgen|blocks)$/.exec(source);
    if (m && (norm.includes('/src/wonder_fx') || norm.includes('/src/audio'))) return 'stub:' + m[1];
    return null;
  },
  load(id: string) {
    if (id === 'stub:wasm-url') return "export default 'mcvoxel.wasm';";
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { r60_ambient_contracts: entryPath },
  platform: 'node',
  plugins: [stubPlugin as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
// 多分片输出：主入口与 worker 入口（stream 的 new URL('./wasm/worker.ts')）共享 worldgen/three，
// rolldown 会额外切出共享 chunk，入口 chunk 以相对路径 import 它们。
// 只落盘入口 chunk 会 ERR_MODULE_NOT_FOUND —— 其余分片必须一并写出（按本契约独立目录，避免并行契约互串）。
const outDir = path.join(tmpDir, 'r60_ambient_out');
mkdirSync(outDir, { recursive: true });
const entryChunk = gen.output.find(c => c.isEntry) ?? gen.output[0];
for (const c of gen.output) {
  if (c === entryChunk) continue;
  writeFileSync(path.join(outDir, c.fileName), c.code);
}
const bundlePath = path.join(outDir, 'r60_ambient_contracts.mjs');
writeFileSync(bundlePath, entryChunk.code);

const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }
try { rmSync(outDir, { recursive: true, force: true }); } catch { /* safe-delete：批量阈值可能 fail-closed */ }

const { WF, AU, __paramCalls, resetParamCalls } = M;

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

/* ===== 1. 巨构专属音色映射表 ===== */
const VOICES = WF.WONDER_DRONE_VOICES as Record<string, [number, number]>;
const voiceEntries = Object.entries(VOICES);
check(voiceEntries.length >= 5, `至少 5 种专属音色映射（got ${voiceEntries.length}）`);
check(JSON.stringify(VOICES.citadel) === JSON.stringify([43, 44]), 'citadel 低沉号角 43/44Hz');
check(JSON.stringify(VOICES.crystal) === JSON.stringify([880, 884]), 'crystal 清脆晶振 880/884Hz');
check(JSON.stringify(VOICES.factory) === JSON.stringify([30, 33]), 'factory 炉火低吼 30/33Hz');
check(JSON.stringify(VOICES.inverted) === JSON.stringify([55, 55.5]), 'inverted 虚空回响 55/55.5Hz');
check(new Set(voiceEntries.map(([, v]) => JSON.stringify(v))).size >= 5, '至少 5 种互不相同的音色');
const DEFAULT = WF.WONDER_DRONE_DEFAULT as [number, number];
check(JSON.stringify(DEFAULT) === JSON.stringify([43.2, 44.5]), '默认音色保持 R26 原 43.2/44.5');
check(JSON.stringify(WF.wonderDroneVoice('citadel')) === JSON.stringify([43, 44]), 'wonderDroneVoice(citadel)');
check(JSON.stringify(WF.wonderDroneVoice('nonesuch')) === JSON.stringify(DEFAULT), '未知 kind → 默认音色');
check(JSON.stringify(WF.wonderDroneVoice(null)) === JSON.stringify(DEFAULT) && JSON.stringify(WF.wonderDroneVoice(undefined)) === JSON.stringify(DEFAULT), 'null/undefined → 默认音色');
for (const kind of WF.wonderKinds() as string[]) {
  const [a, b] = WF.wonderDroneVoice(kind);
  check(Number.isFinite(a) && Number.isFinite(b) && 0 < a && a < b && b <= 900 && (b - a) <= 8,
    `音色 ${kind} = [${a}, ${b}] 正序有限、拍频 ≤ 8Hz`);
  const v2 = WF.wonderDroneVoice(kind);
  v2[0] = -1; // 返回副本：改写不得污染映射表
  check(VOICES[kind] ? VOICES[kind][0] > 0 : true, `音色副本隔离（${kind}）`);
}

/* ===== 2. 巨构粒子色表（R60 补齐全 28 kind）===== */
const kinds = WF.wonderKinds() as string[];
check(kinds.length === 28, `巨构共 28 座（got ${kinds.length}）`);
for (const kind of kinds) {
  const d = WF.wonderDef(kind);
  check(!!d && d.kind === kind, `wonderDef(${kind}) 存在且 kind 对应`);
  check(!!d && typeof d.color === 'number' && d.color > 0, `粒子色 ${kind} color=0x${(d!.color >>> 0).toString(16)}`);
  check(!!d && typeof d.shardColor === 'number' && d.shardColor > 0, `碎块 mote 色 ${kind} shardColor=0x${(d!.shardColor! >>> 0).toString(16)}`);
  const rings = d!.shards as Array<[number, number, number]>;
  check(!!rings && rings.length >= 1, `碎块环 ${kind} ≥ 1 环`);
  for (const [dy, rr, n] of rings ?? []) {
    check(Number.isFinite(dy) && rr > 0 && n >= 1, `碎块环 ${kind} 参数 [${dy}, ${rr}, ${n}] 有效`);
  }
}
// R46 已有的锚点色 + R60 新补色抽查
check(WF.wonderDef('citadel')!.shardColor === 0xfff2b0, 'citadel 金色碎块 mote（R46 原有）');
check(WF.wonderDef('crystal')!.shardColor === 0x8ce8ff, 'crystal 晶色碎块 mote（R46 原有）');
check(WF.wonderDef('colossus')!.shardColor === 0x79d9ff, 'colossus 青色碎块 mote（R46 原有）');
check(WF.wonderDef('factory')!.shardColor === 0xffc4a8, 'factory 炉火暖色碎块 mote（R60 新补）');
check(WF.wonderDef('lighthouse')!.shardColor === 0xfff8cc, 'lighthouse 灯焰亮色碎块 mote（R60 新补）');
check(WF.wonderDef('orbital')!.shardColor === 0xbcdcff, 'orbital 天环冷色碎块 mote（R60 新补）');
check(WF.wonderDef('inverted')!.shardColor === 0xd4c0ff, 'inverted 虚空紫碎块 mote（R60 新补）');
// R60 新补的 13 色两两不同（每座新增巨构都有专属粒子色；R46 原有 15 色存在同色对，不在此约束内）
const R60_NEW = ['wonder', 'aqueduct', 'greatwall', 'skycastle', 'windmills', 'lighthouse', 'factory',
  'bridge', 'airship', 'megatower', 'elevator', 'orbital', 'inverted'];
check(R60_NEW.every(k => kinds.includes(k)), 'R60 新补清单全部在 28 kind 内');
check(new Set(R60_NEW.map(k => WF.wonderDef(k)!.shardColor)).size === R60_NEW.length, 'R60 新补 13 色 shardColor 两两不同');

/* ===== 3. 雷声距离延迟（纯函数）===== */
check(AU.thunderDelay(0) === 0, 'thunderDelay(0) = 0');
check(AU.thunderDelay(340) === 1, 'thunderDelay(340) = 1 秒（声速 340 格/秒）');
check(AU.thunderDelay(170) === 0.5, 'thunderDelay(170) = 0.5 秒');
check(AU.thunderDelay(1020) === 3, 'thunderDelay(1020) = 3 秒');
check(AU.thunderDelay(-5) === 0, '负距离钳为 0');
let mono = true;
for (let d = 0; d <= 1000; d += 50) if (AU.thunderDelay(d) > AU.thunderDelay(d + 10) + 1e-12) mono = false;
check(mono, 'thunderDelay 单调不减');
check(AU.thunderDelay(1) * AU.SOUND_SPEED === 1, 'SOUND_SPEED = 340 与延迟函数自洽');
check(AU.thunderEchoGain(0) === 0 && AU.thunderEchoGain(16) === 0, '贴身落雷（≤16 格）无回声（即时雷鸣已覆盖）');
check(AU.thunderEchoGain(48) === 0.6, '远场回声峰值（48 格 = 0.6）');
check(AU.thunderEchoGain(96) === 0, '96 格外回声不可闻');
check(AU.thunderEchoGain(60) > 0 && AU.thunderEchoGain(60) < 0.6, '中远场回声介于 (0, 峰值)');
check(AU.thunderEchoGain(-1) === 0, '负距离回声为 0');
for (const d of [8, 48, 96, 200]) AU.scheduleThunder(d); // 各档不抛错（无音频设备时 playNoise no-op）
check(true, 'scheduleThunder 各距离档无异常');

/* ===== 4. 室内雨声（gain 降 60% + 低通闷化，端到端捕获）===== */
check(AU.rainIndoorGain(true) === AU.INDOOR_RAIN_GAIN && AU.INDOOR_RAIN_GAIN === 0.4, '室内雨声系数 ×0.4（降 60%）');
check(AU.rainIndoorGain(false) === 1, '露天雨声系数 ×1');
resetParamCalls();
AU.setRainAmbient(1, true); // 室内（columnTopAt 覆盖）
{
  const gainV = __paramCalls.filter((c: string[]) => c[0] === 'gain').at(-1)?.[1];
  const filterV = __paramCalls.filter((c: string[]) => c[0] === 'filter').at(-1)?.[1];
  check(Math.abs(gainV - 0.16 * 0.4) < 1e-9, `室内目标增益 = 0.064（官方雨在室内变闷，got ${gainV}）`);
  check(filterV === 700, `室内低通 700Hz（got ${filterV}）`);
}
resetParamCalls();
AU.setRainAmbient(1, false); // 露天
{
  const gainV = __paramCalls.filter((c: string[]) => c[0] === 'gain').at(-1)?.[1];
  const filterV = __paramCalls.filter((c: string[]) => c[0] === 'filter').at(-1)?.[1];
  check(Math.abs(gainV - 0.16) < 1e-9, `露天目标增益 = 0.16（got ${gainV}）`);
  check(filterV === 3200, `露天低通 3200Hz（got ${filterV}）`);
}
resetParamCalls();
AU.setRainAmbient(0.5, true);
{
  const gainV = __paramCalls.filter((c: string[]) => c[0] === 'gain').at(-1)?.[1];
  check(Math.abs(gainV - 0.5 * 0.16 * 0.4) < 1e-9, `半强度室内增益线性缩放（got ${gainV}）`);
}

console.log(JSON.stringify({ checks, status: 'PASS' }));
