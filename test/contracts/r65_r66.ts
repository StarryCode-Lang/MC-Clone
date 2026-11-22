/* 契约测试：R65+R66 命令深化 II / 性能监控 / 音效扩展 / 粒子增强 —— node 直跑：node test/contracts/r65_r66.ts
 *
 * 覆盖（5 个自打包 bundle，各自独立桩集）：
 *   A. r65_cmds（commands 真实 + audio 真实 + entities 桩）
 *      1. /summon <type> [x y z]：4 参三维坐标（y 覆写返回 Mob 的 pos.y）+ 3 参旧 x z 口径 +
 *         2 参 x-only 兼容 + ~ / ~N 相对坐标（共享 relCoord）+ 越界/非法拒绝
 *      2. /title <player> <title> [subtitle]：选择器前缀（@s/@p/@a）进入玩家模式，标题+副标题
 *         分显示（titleOverlayState 实测两个 overlay 文本）；/title @s title|subtitle <text>
 *         官方子命令形态也认；非选择器首参保持 D228 全拼接旧口径（batch8a 依赖）
 *      3. /playsound <sound> [volume]：PLAYSOUND_REGISTRY 注册表（≥18 项全函数）+ 未知名字
 *         拒绝并列出可用名 + 音量钳 0-10 + Tab 补全 + 命令表注册
 *   B. r65_fx（fx 真实，渲染/世界/audio 全桩）
 *      4. 粒子生命周期：aScale 属性存在；life 比例 r = life/maxLife 驱动
 *         scale = 0.35 + 0.65r（收缩）与 col = base × (0.3 + 0.7r)（变暗）；死亡粒子 scale 归零
 *   C. r65_audio（audio 真实 + fake AudioContext 含 createPanner/listener 捕获）
 *      5. /playsound 注册表端到端：音量乘数写入 gain、并发预算（24 声上限丢弃）；
 *         sndChestAt/sndDoorAt PannerNode 空间化（linear/16 格/equalpower + 位置与 listener 写入 +
 *         16 格外静默）；sndDoor/sndHarvest 存在且全部注册项可无异常调用
 *   E. r65_wonder（wonder_fx 真实，r60 同款桩）
 *      6. 每巨构节拍脉冲节奏：R60 十音色全部生效（kind ⊆ 真实巨构）+ 节奏表一一对应 +
 *         形状约束（bpm/拍数/权重）+ 互不相同模式 + pulse 纯函数（值域/周期性/拍头权重/
 *         负时间钳 0/默认回落）
 *   D. r65_bench（bench 真实，config/worldgen/world/lighting/mesher/render/wasm 全桩）
 *      7. 分段热点计时：profileHot 透传结果且 finally 记时；recordHot 聚合 calls/ms；
 *         hotTopN 降序 top-N；NaN/负样本忽略；resetHotProfile 清空；__hotProfileRecord 钩子
 *         同一函数；runBench 端到端输出 hot top-5 + stream + frameProfile 字段
 *
 * 运行方式说明（同 r62/r60 自打包模式）：重依赖（render/world/mesher/worker）以桩模块替换；
 * 粒子 bundle 用真实 three/webgpu（PointsNodeMaterial.sizeNode 才支持逐粒子大小）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* —— 通用 banner：DOM/location 桩 + createElement 记录（runBench 输出断言用）——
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
      return m ? 'stub:' + m[2] : null; // 组 1 = 可选 ../.. 前缀，组 2 = 模块名（同 r62 模式）
    },
    load(id: string) {
      return id.startsWith('stub:') ? stubs[id.slice(5)] : null;
    },
  };
  // `?url` 是 Vite 专有后缀，裸 rolldown 不认——它把 './x.wasm?url' 当字面文件名去打开，
  // Windows 报 ERROR_INVALID_NAME（os error 123）。真实打包链里
  // mesher→stream→`new URL('./wasm/worker.ts', import.meta.url)` 会把 wasm/worker→wasm/kernel
  // 一并拉进来，于是 src/wasm/kernel.ts 的 `import wasmUrl from './mcvoxel.wasm?url'` 必然炸。
  // 契约不测 wasm 内核（wasmUrl 只在运行时 fetch），这里替换成占位 URL。
  const wasmUrlStub = {
    name: name + '-wasm-url-stub',
    resolveId(source: string) {
      return /\.wasm\?url$/.test(source) ? 'stub:wasm-url' : null;
    },
    load(id: string) {
      return id === 'stub:wasm-url' ? "export default 'mcvoxel.wasm';" : null;
    },
  };
  const { rolldown } = await import('rolldown');
  const built = await rolldown({
    input: { [name]: entryPath },
    platform: 'node',
    plugins: [leafStubs as never, wasmUrlStub as never],
    transform: { typescript: { onlyRemoveTypeImports: true } },
  });
  const gen = await built.generate({ format: 'esm', banner: BANNER });
  await built.close();
  // 多分片输出：主入口与 worker 入口（stream 的 new URL('./wasm/worker.ts')）共享 worldgen/three，
  // rolldown 会额外切出共享 chunk，入口 chunk 以相对路径 import 它们。
  // 只落盘入口 chunk 会 ERR_MODULE_NOT_FOUND —— 其余分片必须一并写出（按本 bundle 独立目录，避免并行契约互串）。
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
  try { rmSync(outDir, { recursive: true, force: true }); } catch { /* safe-delete：批量阈值可能 fail-closed */ }
  return M;
}

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const approx = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

/* ==================== Bundle A：/summon 坐标 + /title 副标题 + /playsound ==================== */
const A = await bundle('r65_cmds', `
import { executeCommand, parseCommand, commandCandidates, completeCommand, titleOverlayState, resolveSelector } from '../../src/commands';
import { mobs } from './entities';
import { PLAYSOUND_REGISTRY, playsoundNames } from '../../src/audio';
import { player } from './player';
export const cmd = { executeCommand, parseCommand, commandCandidates, completeCommand, titleOverlayState, resolveSelector };
export const mobPool = { mobs };
export const au = { PLAYSOUND_REGISTRY, playsoundNames };
export const pl = player;
`, {
  render: 'export const added = [];\nexport const scene = { add(m) { added.push(m); }, remove() {} };\n' +
    'export const camera = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0 } };\n' +
    'export const sunDir = { x: 0.5, y: 1, z: 0.2 };',
  world: 'export const chunks = new Map();\nexport function getBlock() { return 0; }\nexport function setBlock() {}\nexport function ckey() { return ""; }',
  player: 'export function isSolid() { return false; }\nexport function drainFood() {}\nexport function addExhaustion() {}\nexport function setRespawnPos() {}\nexport const keys = {};\n' +
    'export const player = { pos: { x: 8.5, y: 64, z: 8.5, set(x,y,z){ this.x=x; this.y=y; this.z=z; } }, vel: { x:0, y:0, z:0, set(){} }, health: 20, hunger: 20, saturation: 5 };',
  fx: 'export function burst() {}\nexport function emitSmoke() {}\nexport function spawnArrow() {}\nexport function spawnDrop() {}\nexport function spawnProj() {}',
  // 实体桩：spawnMobAt 只认 x/z 列（落地生成后由命令层覆写 y）——契约主体是命令层的坐标处理
  entities: 'export const mobs = [];\nexport function killMob() {}\n' +
    'export function spawnMobAt(x, z, type) { const m = { type, pos: { x: x + 0.5, y: 70, z: z + 0.5 } }; mobs.push(m); return m; }',
  survival: 'export const hits = [];\nexport function damage(n, cause) { hits.push([n, cause]); }',
  weather: 'export let weather = "clear";\nexport const wCur = { rain: 0, snow: 0 };\n' +
    'export function __setWeather(v) { weather = v; }\nexport function _setWeather(v) { weather = v; }\nexport function _setWeatherT(v) {}\n' +
    'export function columnTopAt() { return -1; }',
  inventory: 'export const given = [];\nexport const selIdx = 0;\nexport const slots = [];\n' +
    'export function addItem(type) { given.push(type); return true; }\nexport function updateHotbar() {}\nexport function updateHeld() {}\n' +
    'export function drawDurability() {}\nexport function selectSlot() {}\nexport function maxStackFor() { return 64; }\n' +
    'export function addItems() {}\nexport function durabilityFor() { return 0; }\n' +
    // crafting.ts 经命名空间 import * as invGrid 访问这两个（真实 src/inventory.ts:285,294），
    // 桩缺导出时 rolldown 报 IMPORT_IS_UNDEFINED 警告——补齐保持桩与真实模块一致。
    'export function swapSelectedWith() {}\nexport function returnStackToHotbar() { return false; }',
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
}, /^(\.\.\/\.\.\/)?\.?\/?(render|world|lighting|fx|input|interaction|inventory|creative|weather|crops|menus|player|survival|entities)$/);
{
  const X = A.cmd.executeCommand as (line: string) => { ok: boolean; msg: string };
  const C = A.cmd.commandCandidates as (line: string) => string[];

  /* —— 1. /summon <type> [x y z]（结果变量捕获：msg 断言不得重复执行副作用）—— */
  const s1 = X('/summon zombie');
  check(s1.ok && A.mobPool.mobs.length === 1, '/summon zombie（无坐标）在玩家列生成');
  check(A.mobPool.mobs[0].pos.x === 8.5 && A.mobPool.mobs[0].pos.z === 8.5, '无坐标落点 = 玩家列（floor+0.5）');
  check(s1.msg === 'summon zombie @ 8 8', '无坐标回显 x z');
  const s2 = X('/summon zombie ~5 70 ~-3');
  check(s2.ok && A.mobPool.mobs.length === 2, '/summon zombie ~5 70 ~-3（三维 + 相对坐标）执行');
  check(A.mobPool.mobs[1].pos.x === 13.5 && A.mobPool.mobs[1].pos.y === 70 && A.mobPool.mobs[1].pos.z === 5.5,
    '三维坐标：x/z 落点正确且 y 覆写（spawnMobAt 落地 → 命令层置 y）');
  check(s2.msg === 'summon zombie @ 13 70 5', '三维坐标回显 x y z（取整）');
  const s3 = X('/summon zombie ~ ~ ~');
  check(s3.ok && A.mobPool.mobs.at(-1).pos.y === 64, '/summon zombie ~ ~ ~ → y = 玩家 y');
  const s4 = X('/summon zombie 100 200');
  check(s4.ok && A.mobPool.mobs.at(-1).pos.x === 100.5, '旧两参口径（x z）保留');
  check(s4.msg === 'summon zombie @ 100 200', '两参回显 x z');
  const s5 = X('/summon zombie 42');
  check(s5.ok && A.mobPool.mobs.at(-1).pos.x === 42.5, 'x-only 兼容（z 缺省玩家列）');
  check(X('/summon zombie 1 2 3 4').ok === false, '5 参拒绝');
  check(X('/summon zombie 10 abc 20').ok === false, '非法 y 拒绝');
  check(X('/summon zombie 10 0 20').ok === false, 'y < 1 拒绝');
  check(X('/summon zombie 10 600 20').ok === false, 'y > 511 拒绝');
  check(X('/summon dragon').ok === false, '未注册类型拒绝');
  check(C('/summon z').includes('zombie') && !C('/summon z').includes('cow'), 'summon 类型补全不回归');
  A.mobPool.mobs.length = 0;

  /* —— 2. /title <player> <title> [subtitle]（标题+副标题分显示）—— */
  check(X('/title 你好 世界').ok && X('/title 你好 世界').msg === '你好 世界', 'D228 旧口径保留：全参拼接为标题');
  check(A.cmd.titleOverlayState().title === '你好 世界' && A.cmd.titleOverlayState().subtitle === '', '旧口径无副标题');
  check(X('/title @s Attack Wave').ok && X('/title @s Attack Wave').msg === 'Attack | Wave', '/title @s <title> <subtitle> 分显示');
  check(A.cmd.titleOverlayState().title === 'Attack' && A.cmd.titleOverlayState().subtitle === 'Wave', '两个 overlay 文本各自落位');
  check(X('/title @s Solo').ok && A.cmd.titleOverlayState().title === 'Solo' && A.cmd.titleOverlayState().subtitle === '', '单标题（无副标题）隐藏副行');
  check(X('/title @s title Big').ok && A.cmd.titleOverlayState().title === 'Big' && A.cmd.titleOverlayState().subtitle === '', '官方子命令形态 /title @s title <text>');
  check(X('/title @s subtitle Small').ok && A.cmd.titleOverlayState().title === '' && A.cmd.titleOverlayState().subtitle === 'Small', '官方子命令形态 /title @s subtitle <text>');
  check(X('/title @p X').ok && X('/title @a Y Z').ok, '@p/@a 单人语义等同 @s');
  check(X('/title @s title').ok === false, '/title @s title 缺文本拒绝');
  check(X('/title @s').ok === false, '/title @s 缺标题拒绝');
  check(X('/title').ok === false, '/title 空参数拒绝');
  check(A.cmd.resolveSelector('@s') === 'self' && A.cmd.resolveSelector('Steve') === null, 'resolveSelector 不回归（非选择器走旧口径）');
  check(C('/title ').includes('@s'), '/title 首参补全 @s');
  check(C('/rec').includes('recipe') && X('/help').ok, '命令表不回归');

  /* —— 3. /playsound <sound> [volume] —— */
  const REG = A.au.PLAYSOUND_REGISTRY as Record<string, (v: number) => void>;
  const names = A.au.playsoundNames() as string[];
  check(Object.keys(REG).length >= 18, `PLAYSOUND_REGISTRY ≥ 18 项（got ${Object.keys(REG).length}）`);
  check(Object.values(REG).every(f => typeof f === 'function'), '注册表全部为播放函数');
  check(['step', 'dig', 'place', 'click', 'horn', 'harvest', 'chestOpen', 'doorOpen'].every(n => names.includes(n)), '官方名全部注册');
  check(X('/playsound click').ok && X('/playsound click').msg === 'playsound click ×1', '/playsound click（默认音量 1）');
  check(X('/playsound horn 0.5').ok && X('/playsound horn 0.5').msg === 'playsound horn ×0.5', '/playsound horn 0.5 音量乘数');
  check(X('/playsound click 2.5').ok, '小数音量放行');
  check(X('/playsound nope').ok === false && (X('/playsound nope').msg as string).includes('click'), '未知音效拒绝并列出可用名');
  check(X('/playsound click 99').ok === false && X('/playsound click -1').ok === false, '音量越界（>10 / 负数）拒绝');
  check(X('/playsound').ok === false, '/playsound 缺名拒绝');
  check(C('/playsound c').includes('click') && !C('/playsound c').includes('horn'), '音效名前缀补全');
  check(C('/playsound ').length >= 18, '音效名全量补全');
  check(C('/playso').includes('playsound'), '/playsound 进入命令表（Tab 顶层可命中）');
}

/* ==================== Bundle B：粒子生命周期（scale/颜色随 life 比例渐变） ==================== */
const B = await bundle('r65_fx', `
import { spawnEatParticles, burst, updateParticles, particleLifeProbe, particlePoolStats, PARTICLE_SIZE_FLOOR, PARTICLE_FADE_FLOOR } from '../../src/fx';
export const fx = { spawnEatParticles, burst, updateParticles, particleLifeProbe, particlePoolStats, PARTICLE_SIZE_FLOOR, PARTICLE_FADE_FLOOR };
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
  const F = B.fx as {
    spawnEatParticles: (x: number, y: number, z: number, c: number) => void;
    burst: (x: number, y: number, z: number, c: number) => void;
    updateParticles: (dt: number) => void;
    particleLifeProbe: (name: string) => { n: number; live: number; life: Float32Array; maxLife: Float32Array; scale: Float32Array; base: Float32Array; col: Float32Array; sizeFloor: number; fadeFloor: number; hasScaleAttr?: boolean };
    particlePoolStats: () => Record<string, number>;
    PARTICLE_SIZE_FLOOR: number; PARTICLE_FADE_FLOOR: number;
  };
  check(F.PARTICLE_SIZE_FLOOR === 0.35 && F.PARTICLE_FADE_FLOOR === 0.3, '生命周期渐变系数导出（size 0.35 / fade 0.3）');
  const stats0 = F.particlePoolStats();
  check(stats0.allocated === 4 && stats0.eatCap === 32 && stats0.burstCap === 240, '池化结构不回归（4 池 + 容量不变）');

  F.spawnEatParticles(0, 0, 0, 0xff0000); // 4 粒，寿命 0.3..0.5
  F.updateParticles(0.1);
  let p = F.particleLifeProbe('eat');
  check(p.live === 4, '进食粒子 4 颗存活');
  check(p.hasScaleAttr === true, 'geometry 注册 aScale 属性（sizeNode 数据源）');
  let curveOk = true;
  for (let i = 0; i < 4; i++) {
    const r = p.life[i] / p.maxLife[i];
    if (!(r > 0.1 && r < 1)) curveOk = false;
    if (!approx(p.scale[i], p.sizeFloor + (1 - p.sizeFloor) * r)) curveOk = false;
    if (!approx(p.col[i * 3], p.base[i * 3] * (p.fadeFloor + (1 - p.fadeFloor) * r))) curveOk = false;
    if (!(p.scale[i] < 1 && p.scale[i] > p.sizeFloor - 1e-9)) curveOk = false;
    if (!(p.col[i * 3] < p.base[i * 3])) curveOk = false;
  }
  check(curveOk, 'life 比例驱动：scale = 0.35+0.65r（收缩）与 col = base×(0.3+0.7r)（变暗）');
  check(p.maxLife[0] > 0.299 && p.maxLife[0] < 0.501, 'maxLife = 发射时寿命快照');

  F.updateParticles(5); // 全部死亡
  p = F.particleLifeProbe('eat');
  check(p.live === 0, '寿命耗尽全灭');
  check(p.scale[0] === 0, '死亡粒子 scale 归零（不可见）');

  F.burst(0, 0, 0, 0x00ff00); // 14 粒
  F.updateParticles(0.05);
  const q = F.particleLifeProbe('burst');
  check(q.live === 14, '破坏粒子 14 颗存活');
  let burstOk = true;
  for (let i = 0; i < 14; i++) {
    const r = q.life[i] / q.maxLife[i];
    if (!approx(q.scale[i], q.sizeFloor + (1 - q.sizeFloor) * r)) burstOk = false;
  }
  check(burstOk, 'burst 池同样按 life 比例渐变（R60 色彩路径不回归）');
}

/* ==================== Bundle C：/playsound 端到端 + PannerNode 空间化（fake AC 捕获） ==================== */
/* config 桩（同 r60 先例）：fake AudioContext 扩展 createPanner / listener 捕获，node 标签记录连线图 */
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
// R71/R52 维度开关（真实 src/config.ts:23,25：params.get('world') === 'nether' / 'end'）。
// 契约入口 URL 是 ?seed=1337（无 world 参数）→ 真实 config 在该 URL 下算出的值同为 false
// （自然世界），桩按同一语义导出，audio.ts 的 dimensionAmbientKind() 才有可测基线。
export let NETHER_WORLD = false;
export let END_WORLD = false;
export function resetParamCalls() { __paramCalls.length = 0; }
export function resetOps() { __ops.length = 0; }
export { __paramCalls, __ops, __panners };
`;
const C = await bundle('r65_audio', `
import { PLAYSOUND_REGISTRY, playsoundNames, sndChestAt, sndDoorAt, sndDoor, sndHarvest, sndChest, resetVoices, activeVoiceCount, setAudioListener, SND_RANGE } from '../../src/audio';
// 注意：钩子必须与 audio 的 './config' 同一 stub 实例（stub:config 单实例），否则 __ops 记进另一份
import { __paramCalls, resetParamCalls, __ops, resetOps, __panners } from './config';
export const AU = { PLAYSOUND_REGISTRY, playsoundNames, sndChestAt, sndDoorAt, sndDoor, sndHarvest, sndChest, resetVoices, activeVoiceCount, setAudioListener, SND_RANGE };
export { __paramCalls, resetParamCalls, __ops, resetOps, __panners };
`, {
  config: CFG_STUB,
  render: 'export const sunDir = { x: 0.5, y: 1, z: 0.2 };',
  blocks: 'export const BEDROCK = 1, BRICKS = 2, COBBLE = 3, GRAVEL = 4, LOG = 5, PLANKS = 6, SAND = 7, STONE = 8;',
}, /^(\.\.\/\.\.\/)?\.?\/?(config|render|blocks)$/);
{
  const AUo = C as unknown as {
    AU: {
      PLAYSOUND_REGISTRY: Record<string, (v: number) => void>;
      playsoundNames: () => string[];
      sndChestAt: (open: boolean, x: number, y: number, z: number, v?: number) => void;
      sndDoorAt: (open: boolean, x: number, y: number, z: number, v?: number) => void;
      sndDoor: (open: boolean, v?: number) => void;
      sndHarvest: (v?: number) => void;
      sndChest: (open: boolean, v?: number) => void;
      resetVoices: () => void;
      activeVoiceCount: () => number;
      setAudioListener: (x: number, y: number, z: number) => void;
      SND_RANGE: number;
    };
    __paramCalls: Array<[string, number]>;
    __ops: Array<[string, string | null]>;
    __panners: Array<{ positionX: { value: number }; positionY: { value: number }; positionZ: { value: number }; distanceModel: string; maxDistance: number; rolloffFactor: number; panningModel: string }>;
    resetParamCalls: () => void;
    resetOps: () => void;
  };
  const REG = AUo.AU.PLAYSOUND_REGISTRY;
  const gainSets = () => AUo.__paramCalls.filter(c => c[0] === 'gainSet').map(c => c[1]);

  check(Object.keys(REG).length >= 18, '注册表（fake AC 端）≥ 18 项');
  AUo.resetOps();
  AUo.resetParamCalls();
  AUo.AU.resetVoices();
  REG.click(0.5);
  check(AUo.__ops.some(o => o[0] === 'osc→' && o[1] === 'gain'), 'click → 振荡器入图');
  check(approx(gainSets()[0]!, 0.045 * 0.5, 1e-9), 'click(0.5) 音量乘数写入 gain（0.045×0.5）');
  AUo.resetOps();
  AUo.AU.resetVoices();
  REG.step(1);
  check(AUo.__ops.some(o => o[0] === 'src→' && o[1] === 'filter'), 'step → 噪声源入图');
  AUo.AU.resetVoices();
  for (let i = 0; i < 24; i++) REG.step(1);
  check(AUo.AU.activeVoiceCount() === 24, '并发预算 24 声占满');
  REG.step(1);
  check(AUo.AU.activeVoiceCount() === 24, '第 25 声丢弃（不超预算）');
  AUo.AU.resetVoices();
  check(AUo.AU.activeVoiceCount() === 0, 'resetVoices 清零');

  /* —— PannerNode 空间化：sndChestAt / sndDoorAt —— */
  AUo.AU.setAudioListener(0, 64, 0);
  AUo.resetOps();
  AUo.AU.sndChestAt(true, 2, 64, 3);
  check(AUo.__panners.length === 2, '箱子开盖 = 噪声+滑音双路经 PannerNode');
  const p0 = AUo.__panners[0];
  check(p0.distanceModel === 'linear' && p0.maxDistance === AUo.AU.SND_RANGE && p0.panningModel === 'equalpower',
    'PannerNode 线性 16 格衰减 + equalpower 摆位');
  check(p0.positionX.value === 2 && p0.positionY.value === 64 && p0.positionZ.value === 3, 'PannerNode 落在声源位置');
  check(AUo.__ops.some(o => o[0] === 'panner→' && o[1] === 'master'), 'PannerNode 接主总线');
  AUo.AU.sndChestAt(true, 100, 64, 100);
  check(AUo.__panners.length === 2, '16 格外静默（不建 PannerNode）');
  AUo.AU.sndDoorAt(false, 5, 64, 5);
  check(AUo.__panners.length === 4 && AUo.__panners[2].positionX.value === 5, 'sndDoorAt 同口径空间化（噪声+滑音双路）');
  check(typeof AUo.AU.sndDoor === 'function' && typeof AUo.AU.sndHarvest === 'function', 'sndDoor / sndHarvest 导出（接线点就绪）');
  AUo.resetOps();
  AUo.AU.resetVoices();
  AUo.AU.sndHarvest(1);
  check(AUo.__ops.some(o => o[0] === 'osc→'), 'sndHarvest → pop 音入图');
  AUo.resetParamCalls();
  AUo.AU.resetVoices();
  AUo.AU.sndChest(true, 2);
  check(approx(gainSets()[0]!, 0.18, 1e-9), 'sndChest 音量乘数（0.09×2，非空间化路径不回归）');
  let noThrow = true;
  try { for (const [, fn] of Object.entries(REG)) { AUo.AU.resetVoices(); fn(1); } } catch { noThrow = false; }
  check(noThrow, `全部 ${Object.keys(REG).length} 个注册项可无异常调用`);
}

/* ==================== Bundle E：每巨构节拍脉冲节奏（wonder_fx 真实，r60 同款桩） ==================== */
const E = await bundle('r65_wonder', `
import * as WF from '../../src/wonder_fx';
export { WF };
`, {
  config: 'export let AC = null;\nexport const _noiseBuf = null;\nexport function _setAC() {}\nexport function _setSndLPF() {}\nexport function _setSndMaster() {}\nexport function _set_noiseBuf() {}\n' +
    'export let muted = false;\nexport const settings = { vol: 0.8 };\nexport const sndMaster = null;\n' +
    'export const FANTASY_WORLD = true;\nexport function reducedMotion() { return false; }',
  achievements: 'export function achvWonder() {}',
  player: 'export const player = { pos: { x: 0, y: 64, z: 0 } };',
  render: 'export const scene = { add() {} };',
  worldgen: ['airshipCenter', 'aqueductCenter', 'babelCenter', 'bridgeCenter', 'cathedralCenter', 'citadelCenter',
    'colossusCenter', 'colosseumCenter', 'continentCenter', 'crystalCenter', 'elevatorCenter', 'factoryCenter',
    'gardensCenter', 'gizaCenter', 'heliosCenter', 'invertedCenter', 'lighthouseCenter', 'megatowerCenter',
    'obeliskCenter', 'orbitalCenter', 'pantheonCenter', 'parthenonCenter', 'ringCenter', 'skycastleCenter',
    'wallCenter', 'windmillCenter', 'wonderCenter', 'zigguratCenter']
      .map(n => `export function ${n}() { return null; }`).join('\n'),
}, /^(\.\.\/\.\.\/)?\.?\/?(config|achievements|player|render|worldgen)$/);
{
  const WF = (E as { WF: {
    WONDER_DRONE_VOICES: Record<string, [number, number]>;
    WONDER_DRONE_RHYTHMS: Record<string, { bpm: number; pattern: readonly number[] }>;
    WONDER_DRONE_RHYTHM_DEFAULT: { bpm: number; pattern: readonly number[] };
    wonderKinds: () => string[];
    wonderDroneVoice: (k: string | null | undefined) => [number, number];
    wonderDroneRhythm: (k: string | null | undefined) => { bpm: number; pattern: readonly number[] };
    wonderDroneBeatSec: (k: string | null | undefined) => number;
    wonderDroneCycleSec: (k: string | null | undefined) => number;
    wonderDronePulse: (k: string | null | undefined, t: number) => number;
  } }).WF;

  /* —— R60 音色映射全部生效（10 kind 全部是真实巨构 + 音色可查）—— */
  const VOICES = WF.WONDER_DRONE_VOICES;
  const kinds = WF.wonderKinds();
  check(Object.keys(VOICES).length === 10, `R60 专属音色 10 种（got ${Object.keys(VOICES).length}）`);
  check(Object.keys(VOICES).every(k => kinds.includes(k)), '10 个音色 kind 全部对应真实巨构（R60 映射全部生效）');
  check(Object.keys(VOICES).every(k => JSON.stringify(WF.wonderDroneVoice(k)) === JSON.stringify(VOICES[k])), 'wonderDroneVoice 按 kind 命中');

  /* —— R66 节拍脉冲节奏表 —— */
  const RHY = WF.WONDER_DRONE_RHYTHMS;
  check(Object.keys(RHY).length === 10, `每巨构节奏表 10 kind 全覆盖（got ${Object.keys(RHY).length}）`);
  check(Object.keys(RHY).every(k => k in VOICES), '节奏表 kind 与音色表一一对应');
  let shapeOk = true;
  for (const [, r] of Object.entries(RHY)) {
    if (!(r.bpm > 0 && r.bpm <= 200)) shapeOk = false;
    if (!(r.pattern.length >= 2 && r.pattern.length <= 8)) shapeOk = false;
    if (!r.pattern.every(w => w >= 0 && w <= 1)) shapeOk = false;
  }
  check(shapeOk, '节奏形状：bpm ∈ (0,200]、pattern 2-8 拍、权重 ∈ [0,1]');
  check(new Set(Object.values(RHY).map(r => JSON.stringify(r.pattern))).size === 10, '每 kind 节奏模式互不相同');
  const DEF_R = WF.WONDER_DRONE_RHYTHM_DEFAULT;
  check(DEF_R.bpm > 0 && DEF_R.pattern.length >= 2, '默认节奏就绪');
  check(WF.wonderDroneRhythm('nonesuch') === DEF_R && WF.wonderDroneRhythm(null) === DEF_R, '未知 kind / null → 默认节奏');

  /* —— 脉冲包络（纯函数）—— */
  for (const k of Object.keys(RHY)) {
    const beat = WF.wonderDroneBeatSec(k);
    const cycle = WF.wonderDroneCycleSec(k);
    check(approx(beat, 60 / RHY[k].bpm, 1e-9), `拍长 = 60/bpm（${k}）`);
    check(approx(cycle, beat * RHY[k].pattern.length, 1e-9), `周期 = 拍长 × pattern 长度（${k}）`);
    let rangeOk = true;
    for (let t = 0; t <= cycle + 0.001; t += cycle / 200) {
      const p = WF.wonderDronePulse(k, t);
      if (!(p >= 0 && p <= 1 + 1e-9)) rangeOk = false;
    }
    check(rangeOk, `脉冲包络 ∈ [0,1]（${k}）`);
    const t0 = 1.234;
    check(approx(WF.wonderDronePulse(k, t0), WF.wonderDronePulse(k, t0 + cycle), 1e-9), `pulse 周期性 pulse(t) = pulse(t+cycle)（${k}）`);
    const w0 = RHY[k].pattern[0];
    check(approx(WF.wonderDronePulse(k, 0.001), w0 * (1 - 0.001 * RHY[k].bpm / 60), 1e-6) || approx(WF.wonderDronePulse(k, 0.001), w0, 1e-2),
      `拍头取 pattern[0] 权重（${k}）`);
  }
  check(WF.wonderDronePulse('citadel', 0) === 0, 't=0 精确为 0');
  check(WF.wonderDronePulse('citadel', -5) === 0, '负时间钳为 0');
  check(WF.wonderDronePulse('nonesuch', 0.01) <= DEF_R.pattern[0] + 1e-9, '未知 kind 走默认节奏包络');
}

/* ==================== Bundle D：分段热点计时（profileHot / hotTopN / runBench 输出） ==================== */
const D = await bundle('r65_bench', `
import { profileHot, recordHot, hotTopN, resetHotProfile, runBench } from '../../src/bench';
export const bench = { profileHot, recordHot, hotTopN, resetHotProfile, runBench };
`, {
  config: 'export const params = new URLSearchParams("?bench=1");',
  worldgen: 'export function heightAt() { return 1; }',
  world: 'export const chunks = new Map();\nexport function ckey() { return ""; }\nexport function getChunk() { return {}; }',
  lighting: 'export function relightRegion() {}',
  mesher: 'export function buildChunkMesh() {}\nexport function streamPerfSnapshot() { return {}; }',
  render: 'export const renderer = {};',
  'wasm/wasm': 'export const W = {};',
}, /^(\.\.\/\.\.\/)?\.?\/?(config|worldgen|world|lighting|mesher|render|wasm\/wasm)$/);
{
  const B2 = D.bench as {
    profileHot: <T>(seg: string, name: string, fn: () => T) => T;
    recordHot: (seg: string, name: string, ms: number) => void;
    hotTopN: (seg: string, n?: number) => Array<{ name: string; calls: number; ms: number }>;
    resetHotProfile: () => void;
    runBench: () => void;
  };
  check(B2.profileHot('seg', 'f', () => 42) === 42, 'profileHot 透传返回值');
  try { B2.profileHot('seg', 'boom', () => { throw new Error('x'); }); } catch { /* 预期抛出 */ }
  check(B2.hotTopN('seg').some(e => e.name === 'boom'), '抛错路径也记时（finally 语义）');
  B2.recordHot('seg', 'a', 10);
  B2.recordHot('seg', 'a', 5);
  const a = B2.hotTopN('seg').find(e => e.name === 'a')!;
  check(a.calls === 2 && approx(a.ms, 15, 1e-6), 'recordHot 聚合 calls/ms');
  B2.recordHot('seg', 'b', 100);
  // c 用 10ms 而不是 1ms：boom 是真实计时（异常路径通常亚毫秒），1ms 的注入值
  // 在慢机器/GC 抖动时会被 boom 挤到第四名，造成偶发假失败；断言本身不变。
  B2.recordHot('seg', 'c', 10);
  const top = B2.hotTopN('seg');
  // 前三名是手工注入的确定值；f/boom 是亚毫秒真实测量，相对顺序不断言（段内共 5 条）
  check(top[0].name === 'b' && top[1].name === 'a' && top[2].name === 'c' && top.length === 5, 'hotTopN 按累计 ms 降序');
  check(B2.hotTopN('seg', 2).length === 2 && B2.hotTopN('seg', 2)[0].name === 'b', 'hotTopN 截断 top-N');
  check(B2.hotTopN('nonexistent').length === 0, '未知段返回空');
  B2.recordHot('seg2', 'x', NaN);
  B2.recordHot('seg2', 'y', -1);
  check(B2.hotTopN('seg2').length === 0, 'NaN / 负样本忽略');
  check((globalThis as Record<string, unknown>).__hotProfileRecord === B2.recordHot, '__hotProfileRecord 全局钩子同一函数（跨模块接线点就绪）');
  B2.resetHotProfile();
  check(B2.hotTopN('seg').length === 0, 'resetHotProfile 清空');
  // runBench 端到端（?bench=1 由 config 桩提供）：输出 hot top-5 + stream + frameProfile
  B2.runBench();
  const el = ((globalThis as { __created?: Array<{ id: string; textContent: string }> }).__created ?? [])
    .find(e => e.id === 'bench');
  check(el && el.id === 'bench', 'runBench 输出挂 #bench');
  const out = JSON.parse(el.textContent) as Record<string, unknown>;
  const hot = out.hot as Record<string, Array<{ name: string; ms: number }>>;
  check(hot.heightAt[0].name === 'heightAt×200k' && hot.gen.length > 0 && hot.light.length > 0 && hot.mesh.length > 0,
    'runBench 输出各段热点（heightAt/gen/light/mesh）');
  check(hot.heightAt.length <= 5, '每段最多 top-5');
  check('stream' in out && 'frameProfile' in out && (out.frameProfile === null), 'stream 快照 + frameProfile 透传（未开启 profile 时为 null）');
  check(typeof out.backend === 'string' && 'wasm' in out, '既有字段不回归（backend/wasm）');
}

console.log(JSON.stringify({ checks, status: 'PASS' }));
