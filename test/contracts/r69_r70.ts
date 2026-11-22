/* 契约测试：R69+R70 生物 IV + 音效空间化 —— node 直跑：node test/contracts/r69_r70.ts
 *
 * 覆盖（2 个自打包 bundle，各自独立桩集）：
 *   A. r69_world（blocks/mobrules/entities/mob_models/mob_save/worldgen/noise/config 真实，
 *      render/player/world(Map 桩)/fx/audio 等桩，同 batch_r58 模式）
 *      1. 掠夺者巡逻队（官方 /w/Pillager#Patrol）：spawnPatrolSquad 一队 5 只（PATROL_SQUAD_SIZE）
 *         全员共享同一条 patrolWaypoints 环线路线（hash2 确定性、6 路点）、起点路点按序错开、
 *         队长 flag 同 k 确定性重放；未索敌（玩家 16 格 follow 范围外）时全员沿路线行走
 *         （一步后向路点推进），到点推进环回（5 → 0）；alignment 边界——只是巡逻行走
 *      2. 狐狸（官方 /w/Fox）：白天蜷睡谓词 foxAsleep（1000–11500 窗口含边界）、生成小概率
 *         叼物（10%，池 4 项，生成位置 hash 确定性；applyFoxCarry 手动开关/清空）
 *      3. 流浪商人（R14-B）：wanderer 在册（12 HP），despawnT 缺省 300s 在走（来去匆匆）
 *      4. 存档兼容：巡逻路线/路点序号/队长/叼物均为运行时状态不落档——快照行全部为
 *         string|number 原语；restore 后巡逻字段缺省、叼物按生成位置 hash 重推一致
 *   B. r69_audio（audio 真实 + fake AudioContext 含 createPanner/listener 捕获，r65 同款桩）
 *      5. sndMobAt 3D 空间化（生物受伤音效走同一闸口）：16 格内经 PannerNode 摆位
 *         （linear/16 格/equalpower + 声源位置写入 + panner→master 接线），16 格外静默不建节点，
 *         无 at 直连路径不回归（不建 panner）；狐狸叫（fox 分支入图）
 *      6. 掠夺者号角 sndPatrolHorn：近场（<16）走 PannerNode（两连音双节点）、中场（16-48）
 *         全局直连按 patrolHornGain 线性衰减、48 格外静默；patrolHornGain 端点（0→1/24→0.5/48→0）
 *
 * 运行方式说明（同 r65/r62 自打包模式）：重依赖以桩模块替换；rolldown 打包为单文件 ESM 再 import。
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

/* —— DOM / 浏览器全局 shim（config.ts 顶层需要；同 batch_r58 banner）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0, innerHTML: '' });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const approx = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

/* ==================== Bundle A：巡逻队 + 狐狸 + 存档兼容（batch_r58 桩模式） ==================== */
const entryA = `
import * as B from '../../src/blocks';
import { hash2 } from '../../src/noise';
import { SEED } from '../../src/config';
import {
  mobs, spawnMobAt, updateMobs, spawnPatrolSquad, killMob, serializeMobs, restoreMobs,
} from '../../src/entities';
import { applyFoxCarry } from '../../src/mob_models';
import {
  PATROL_SQUAD_SIZE, PATROL_ROUTE_POINTS, patrolWaypoints, foxAsleep, FOX_CARRY_CHANCE, FOX_CARRY_POOL, foxCarryPick,
} from '../../src/mobrules';
import { setWorldGenContext } from '../../src/worldgen';
export { B, hash2, SEED, mobs, spawnMobAt, updateMobs, spawnPatrolSquad, killMob, serializeMobs, restoreMobs, applyFoxCarry,
  PATROL_SQUAD_SIZE, PATROL_ROUTE_POINTS, patrolWaypoints, foxAsleep, FOX_CARRY_CHANCE, FOX_CARRY_POOL, foxCarryPick, setWorldGenContext };
`;
const STUBS_A: Record<string, string> = {
  render: 'export const scene = { add() {}, remove() {} };\n' +
    'export const camera = { position: { x: 0, y: 1.62, z: 0, isVector3: true } };',
  player: 'const player = { pos: { x: 0, y: 64, z: 0 }, vel: { x: 0, y: 0, z: 0 } };\n' +
    'export function drainFood() {}\nexport function addExhaustion() {}\n' +
    '(globalThis).__r69StubPlayer = player;\n' +
    'export const keys = {};\nexport function isSolid() { return false; }\nexport { player };',
  world: 'const store = new Map();\n' +
    'const keyOf = (x, y, z) => x + "," + y + "," + z;\n' +
    'export function getBlock(x, y, z) { return store.get(keyOf(x, y, z)) ?? 0; }\n' +
    'export function setBlock(x, y, z, v) { if (v === 0) store.delete(keyOf(x, y, z)); else store.set(keyOf(x, y, z), v); }\n' +
    '(globalThis).__r69world = { getBlock, setBlock };\n' +
    'export const chunks = new Map();',
  fx: 'export function spawnParticles() {} export function burst() {} export function emitSmoke() {}\n' +
    'export function spawnArrow() {} export function spawnProj() {}\n' +
    '(globalThis).__r69drops = [];\n' +
    'export function spawnDrop(x, y, z, t) { (globalThis).__r69drops.push({ x, y, z, t }); }',
  audio: 'export function playTone() {} export function sndMobAt() {}\nexport function sndSquid() {} export function sndClick() {} export function playNoise() {}\n' +
    'export function sndPatrolHorn() {}\nexport function setRainAmbient() {}',
  weather: 'export const weather = ["clear"];\nexport const wCur = { rain: 0, snow: 0 };',
  lighting: 'export function getLightRaw() { return 0; }',
  interaction: 'export function camDir() { return { x: 0, y: 0, z: -1 }; }',
  survival: 'export function damage() {}',
  inventory: 'export const slots = new Array(9).fill(null); export const selIdx = 0;\n' +
    'export function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}\n' +
    'export function returnStackToHotbar() { return false; } export function swapSelectedWith() {}\n' +
    'export function addStackAtomic() { return false; }',
  creative: 'export function showToast() {} export function iconFor() { return null; }',
  input: 'export function _setMouseL() {} export function _setMouseR() {}\n' +
    'export function lockPointer() {} export function releaseGameInput() {}\n' +
    'export const overlayEl = { style: {} };',
  armor: 'export const ARMOR_SLOT_COUNT = 4; export const armorSlots = [null, null, null, null];\n' +
    'export function unequipArmor() {}',
};
const A = await bundle('r69_world', entryA, STUBS_A,
  /^(\.\.\/\.\.\/)?\.?\/?(render|player|world|fx|audio|lighting|interaction|survival|inventory|creative|input|armor|weather)$/);
const {
  B, hash2, SEED, mobs, spawnMobAt, updateMobs, spawnPatrolSquad, killMob, serializeMobs, restoreMobs, applyFoxCarry,
  PATROL_SQUAD_SIZE, PATROL_ROUTE_POINTS, patrolWaypoints, foxAsleep, FOX_CARRY_CHANCE, FOX_CARRY_POOL, foxCarryPick,
  setWorldGenContext,
} = A as {
  B: typeof import('../../src/blocks');
  hash2: typeof import('../../src/noise')['hash2'];
  SEED: number;
  mobs: import('../../src/entities')['mobs'];
  spawnMobAt: typeof import('../../src/entities')['spawnMobAt'];
  updateMobs: typeof import('../../src/entities')['updateMobs'];
  spawnPatrolSquad: typeof import('../../src/entities')['spawnPatrolSquad'];
  killMob: typeof import('../../src/entities')['killMob'];
  serializeMobs: typeof import('../../src/entities')['serializeMobs'];
  restoreMobs: typeof import('../../src/entities')['restoreMobs'];
  applyFoxCarry: typeof import('../../src/mob_models')['applyFoxCarry'];
  PATROL_SQUAD_SIZE: number;
  PATROL_ROUTE_POINTS: number;
  patrolWaypoints: typeof import('../../src/mobrules')['patrolWaypoints'];
  foxAsleep: typeof import('../../src/mobrules')['foxAsleep'];
  FOX_CARRY_CHANCE: number;
  FOX_CARRY_POOL: readonly number[];
  foxCarryPick: typeof import('../../src/mobrules')['foxCarryPick'];
  setWorldGenContext: typeof import('../../src/worldgen')['setWorldGenContext'];
};
const G = globalThis as Record<string, unknown>;
const playerPos = G.__r69StubPlayer as { pos: { x: number; y: number; z: number } };
setWorldGenContext(1337, false);
let carryX = -1, bareX = -1; // 狐狸叼物两类生成点（第 4 段扫描，第 6 段存档往返复用）

/* —— 1. mobrules 纯函数：巡逻路线 / 狐狸昼夜与叼物池 —— */
{
  check(PATROL_SQUAD_SIZE === 5, 'PATROL_SQUAD_SIZE = 5（官方 patrol squad 2-5 只取上限口径）');
  check(PATROL_ROUTE_POINTS === 6, 'PATROL_ROUTE_POINTS = 6（环线路点数）');
  const r1 = patrolWaypoints(30, 30, 0, () => 0.5);
  const r2 = patrolWaypoints(30, 30, 0, () => 0.5);
  check(r1.length === 6 && JSON.stringify(r1) === JSON.stringify(r2), '路线纯函数确定性（同 salt+hash 重放一致）');
  const r3 = patrolWaypoints(30, 30, 0, () => 0.1);
  check(JSON.stringify(r1) !== JSON.stringify(r3), '不同 hash 注入 → 路线不同（确定性但可变）');
  check(r1.every(p => Number.isInteger(p.x) && Number.isInteger(p.z)), '路点为整数格坐标');
  check(r1.every(p => Math.hypot(p.x - 30, p.z - 30) <= 11 && Math.hypot(p.x - 30, p.z - 30) >= 4.5),
    '路点围绕队中心 6-10 格半径（整数舍入容差）');
  const rr = patrolWaypoints(0, 0, 1, () => 0.999);
  check(Math.hypot(rr[0]!.x, rr[0]!.z) > 6, '端点 r=0.999 → 半径抖到上限带（≈10 格）');

  check(foxAsleep(6000) && foxAsleep(1000.5) && foxAsleep(11499.9), 'foxAsleep 白天窗口内（含 1000/11500 内侧）');
  check(!foxAsleep(999.9) && !foxAsleep(1000) && !foxAsleep(11500) && !foxAsleep(11501), 'foxAsleep 边界严格（1000/11500 不睡）');
  check(!foxAsleep(0) && !foxAsleep(23500), '夜晚不睡（0 / 23500）');

  check(FOX_CARRY_CHANCE === 0.1, 'FOX_CARRY_CHANCE = 0.1（官方 Fox held item 10% 近似）');
  check(FOX_CARRY_POOL.length === 4 && FOX_CARRY_POOL.every(t => typeof t === 'number'), '叼物池 4 项全为物品 id');
  check(foxCarryPick(0) === FOX_CARRY_POOL[0] && foxCarryPick(0.999) === FOX_CARRY_POOL[3], 'foxCarryPick 端点（0 → 首项 / 0.999 → 末项）');
  check(foxCarryPick(0.26) === FOX_CARRY_POOL[1] && foxCarryPick(0.5) === FOX_CARRY_POOL[2], 'foxCarryPick 均匀分桶（0.26 → 第 2 项 / 0.5 → 第 3 项）');
  check(foxCarryPick(-3) === FOX_CARRY_POOL[0] && foxCarryPick(9) === FOX_CARRY_POOL[3], 'foxCarryPick 越界钳近端（异常随机源兜底）');
}

/* —— 2. 掠夺者巡逻队：5 只成队 / 共享路线 / 队长确定性 —— */
let cx = 0, cz = 0, spawnedN = 0;
outer: for (let cxx = 20; cxx <= 96; cxx += 6) for (let czz = 20; czz <= 96; czz += 6) {
  mobs.length = 0;
  const n = spawnPatrolSquad(cxx, czz, 0);
  if (n === 5) { cx = cxx; cz = czz; spawnedN = n; break outer; }
}
{
  check(spawnedN === 5, `spawnPatrolSquad 在可用地形生成一整队 5 只（实际 ${spawnedN}，中心 ${cx},${cz}）`);
  const squad = mobs.filter(m => m.type === 'pillager');
  check(squad.length === 5, '场上恰好 5 只掠夺者（一队）');
  check(squad.every(p => Array.isArray(p.patrolPath) && p.patrolPath.length === PATROL_ROUTE_POINTS),
    '全员携带 6 路点巡逻路线');
  check(squad.every(p => p.patrolPath === squad[0]!.patrolPath), '全队共享同一路线引用');
  check(new Set(squad.map(p => p.patrolI)).size === 5, '起点路点按序错开（0..4 各一）');
  const expected = patrolWaypoints(cx, cz, 0, salt => hash2(0, salt, SEED ^ 0x69a7));
  check(JSON.stringify(squad[0]!.patrolPath) === JSON.stringify(expected),
    '路线 = patrolWaypoints 纯函数输出（hash2(k, salt, SEED^0x69a7) 确定性，禁 Math.random）');
  const cap0 = squad[0]!.captain === true;
  mobs.length = 0;
  spawnPatrolSquad(cx, cz, 0);
  const cap1 = (mobs.filter(m => m.type === 'pillager')[0]!).captain === true;
  check(cap0 === cap1, `队长 flag 同 k 确定性重放（${cap0} → ${cap1}，D147 30% 沿用）`);
}

/* —— 3. 巡逻行走：未索敌沿路点推进、到点环回 —— */
{
  mobs.length = 0;
  // 官方 despawn（entities.ts R41 口径：32–128 格按 dt/13 概率随机消失）会清掉队中心 ~96 格处的
  // 个别成员——那是正确的游戏行为、与巡逻逻辑无关，却让本用例约 1/11 的概率随机翻车
  // （被清掉的成员保留生成默认值 moving=false / aiState='idle'，断言「全员沿路线行走」随之失败）。
  // 本段把 Math.random 固定为 0.5（0.5 < dt/13 不成立 → 不触发 despawn），使断言确定；
  // 手法同 batchc.ts 的落雷确定性注入，段末恢复。
  const realRandom = Math.random;
  Math.random = () => 0.5;
  spawnPatrolSquad(cx, cz, 0);
  const squad = mobs.filter(m => m.type === 'pillager');
  const dPlayer = Math.hypot(cx - playerPos.pos.x, cz - playerPos.pos.z);
  check(dPlayer > 16, `队中心距玩家 ${dPlayer.toFixed(1)} > follow 16（未索敌 → 走巡逻分支而非追击）`);
  const d0 = squad.map(p => {
    const wp = p.patrolPath![p.patrolI!]!;
    return Math.hypot(wp.x + 0.5 - p.pos.x, wp.z + 0.5 - p.pos.z);
  });
  updateMobs(0.3);
  check(squad.every(p => p.moving === true && p.aiState === 'wander'), '未索敌全员沿路线行走（moving + wander 态）');
  let advanced = 0;
  squad.forEach((p, i) => {
    const wp = p.patrolPath![p.patrolI!]!;
    const d1 = Math.hypot(wp.x + 0.5 - p.pos.x, wp.z + 0.5 - p.pos.z);
    if (d1 < d0[i]! - 0.05) advanced++;
  });
  check(advanced >= 4, `一步后至少 4/5 只向各自路点推进（实际 ${advanced}/5）`);
  // 到点环回：把 0 号成员放到末路点 → 一步后 patrolI 环回 0
  const p0 = squad[0]!;
  p0.patrolI = 5;
  const wp5 = p0.patrolPath![5]!;
  p0.pos.set(wp5.x + 0.5, p0.pos.y, wp5.z + 0.5);
  updateMobs(0.05);
  check(p0.patrolI === 0, '到点推进环回（末路点 5 → 0，路线循环）');
  Math.random = realRandom; // 恢复真随机源（确定性注入只覆盖本段）
}

/* —— 4. 狐狸：生成叼物（hash 确定性）+ applyFoxCarry 开关 —— */
{
  mobs.length = 0;
  for (let x = 1; x <= 600 && (carryX < 0 || bareX < 0); x++) {
    const r = hash2(x, 30, SEED ^ 0xf0c1);
    if (r < FOX_CARRY_CHANCE && carryX < 0) carryX = x;
    else if (r >= FOX_CARRY_CHANCE && bareX < 0) bareX = x;
  }
  check(carryX > 0 && bareX > 0, `两类生成点都存在（carry@${carryX} / bare@${bareX}）`);
  const f1 = spawnMobAt(carryX, 30, 'fox');
  const f0 = spawnMobAt(bareX, 30, 'fox');
  check(f1.type === 'fox' && f0.type === 'fox', 'fox 生成类型在册（R13-A 已有，本批接叼物）');
  check(f1.carryItem !== undefined && FOX_CARRY_POOL.includes(f1.carryItem!) && f1.carryMesh?.visible === true,
    'hash 命中 → 叼池内物品 + 嘴部盒可见');
  check(f0.carryItem === undefined && f0.carryMesh?.visible === false, '未命中 → 不叼物（嘴部盒隐藏）');
  applyFoxCarry(f0, FOX_CARRY_POOL[2]!);
  check(f0.carryItem === FOX_CARRY_POOL[2] && f0.carryMesh?.visible === true, 'applyFoxCarry 手动戴上（/summon 路径）');
  applyFoxCarry(f0, 0);
  check(f0.carryItem === undefined && f0.carryMesh?.visible === false, 'itemId 0 → 清空叼物');
  const wm = spawnMobAt(4, 4, 'wanderer');
  applyFoxCarry(wm, FOX_CARRY_POOL[0]!);
  check(wm.carryItem === undefined, '非狐狸 applyFoxCarry 无操作（类型闸口）');
  // 白天蜷睡：dayTime 由 config 侧驱动，分支谓词 foxAsleep 已在纯函数段验证（entities 分支消费同一谓词）
}

/* —— 5. 流浪商人（R14-B 确认）：despawnT 缺省 300s 在走 —— */
{
  mobs.length = 0;
  const wm = spawnMobAt(5, 5, 'wanderer');
  check(wm.type === 'wanderer' && wm.health === 12, 'R14-B 流浪商人在册（wanderer / 12 HP）');
  updateMobs(0.1);
  const t = wm.despawnT ?? -1;
  check(t < 2400 && t > 2399, `流浪商人 despawnT 官方 40 分钟（2400s）在走（实际 ${t.toFixed(2)}，第18波对齐）`);
}

/* —— 6. 存档兼容：巡逻路线/队长/叼物均为运行时状态不落档 —— */
{
  mobs.length = 0;
  spawnPatrolSquad(cx, cz, 0);
  const fcar = spawnMobAt(carryX, 30, 'fox');
  const snap = serializeMobs() as unknown as Array<Array<unknown>>;
  check(Array.isArray(snap) && snap.length >= 6, `快照非空（${snap.length} 行）`);
  check(snap.every(row => Array.isArray(row) && row.every(c => typeof c === 'string' || typeof c === 'number')),
    '快照行全部为 string|number 原语（巡逻路线/路点序号/队长/叼物未落档）');
  const nRestored = restoreMobs(snap);
  check(nRestored >= 6, `roundtrip 恢复 ${nRestored} 只`);
  const rp = mobs.filter(m => m.type === 'pillager');
  check(rp.length === 5 && rp.every(p => p.patrolPath === undefined && p.patrolI === undefined && p.captain === undefined),
    '恢复后巡逻路线/序号/队长为运行时缺省（不落档，路线随下次巡逻重建）');
  const rf = mobs.find(m => m.type === 'fox');
  check(!!rf && (rf.carryItem ?? 0) === (fcar.carryItem ?? 0),
    '叼物读档按生成位置 hash 重推一致（运行时状态，非存档字段）');
  killMob(rp[0]!);
  updateMobs(0.05);
  check(mobs.filter(m => m.type === 'pillager' && m.dying === undefined).length === 4, '击杀后队伍余 4（死亡路径不回归）');
}

/* ==================== Bundle B：sndMobAt PannerNode 3D 空间化 + 巡逻号角（fake AC 捕获） ==================== */
/* config 桩（r65_r66 同款）：fake AudioContext 扩展 createPanner / listener 捕获，node 标签记录连线图 */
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
export function resetParamCalls() { __paramCalls.length = 0; }
export function resetOps() { __ops.length = 0; }
// R71 维度环境音：src/audio.ts 导入 NETHER_WORLD / END_WORLD 决定维度音色（dimensionAmbientKind）。
// 契约入口 URL 是 ?seed=1337（无 world 参数），真实 config.ts 算出两者皆 false —— 桩按同口径取值。
export let NETHER_WORLD = false;
export let END_WORLD = false;
export { __paramCalls, __ops, __panners };
`;
const Au = await bundle('r69_audio', `
import { sndMobAt, sndMob, sndPatrolHorn, patrolHornGain, PATROL_HORN_RANGE, resetVoices, setAudioListener, SND_RANGE } from '../../src/audio';
import { __paramCalls, resetParamCalls, __ops, resetOps, __panners } from './config';
export const AU = { sndMobAt, sndMob, sndPatrolHorn, patrolHornGain, PATROL_HORN_RANGE, resetVoices, setAudioListener, SND_RANGE };
export { __paramCalls, resetParamCalls, __ops, resetOps, __panners };
`, {
  config: CFG_STUB,
  render: 'export const sunDir = { x: 0.5, y: 1, z: 0.2 };',
  blocks: 'export const BEDROCK = 1, BRICKS = 2, COBBLE = 3, GRAVEL = 4, LOG = 5, PLANKS = 6, SAND = 7, STONE = 8;',
}, /^(\.\.\/\.\.\/)?\.?\/?(config|render|blocks)$/);
{
  const AUo = Au as unknown as {
    AU: {
      sndMobAt: (type: string, x: number, y: number, z: number, v?: number) => void;
      sndMob: (type: string, v?: number, at?: readonly number[]) => void;
      sndPatrolHorn: (x: number, y: number, z: number, v?: number) => void;
      patrolHornGain: (dist: number) => number;
      PATROL_HORN_RANGE: number;
      resetVoices: () => void;
      setAudioListener: (x: number, y: number, z: number) => void;
      SND_RANGE: number;
    };
    __paramCalls: Array<[string, number]>;
    __ops: Array<[string, string | null]>;
    __panners: Array<{ positionX: { value: number }; positionY: { value: number }; positionZ: { value: number }; distanceModel: string; maxDistance: number; rolloffFactor: number; panningModel: string }>;
    resetParamCalls: () => void;
    resetOps: () => void;
  };
  const gainSets = () => AUo.__paramCalls.filter(c => c[0] === 'gainSet').map(c => c[1]);

  /* —— sndMobAt 3D 空间化（生物受伤音效共用此闸口：interaction/fx 的 sndMobAt(type, pos) 自动升级）—— */
  AUo.AU.setAudioListener(0, 64, 0);
  AUo.resetOps();
  AUo.AU.resetVoices();
  AUo.AU.sndMobAt('pig', 2, 64, 3);
  check(AUo.__panners.length === 1, 'sndMobAt 16 格内 = 单音经 PannerNode 摆位');
  const p0 = AUo.__panners[0]!;
  check(p0.distanceModel === 'linear' && p0.maxDistance === AUo.AU.SND_RANGE && p0.panningModel === 'equalpower',
    'PannerNode 线性 16 格衰减 + equalpower 摆位（sndChestAt 同口径）');
  check(p0.positionX.value === 2 && p0.positionY.value === 64 && p0.positionZ.value === 3, 'PannerNode 落在生物位置');
  check(AUo.__ops.some(o => o[0] === 'panner→' && o[1] === 'master'), 'PannerNode 接主总线');
  AUo.AU.sndMobAt('pig', 100, 64, 100);
  check(AUo.__panners.length === 1, '16 格外静默（不建 PannerNode）');
  AUo.resetOps();
  AUo.AU.resetVoices();
  AUo.AU.sndMob('pig');
  check(AUo.__panners.length === 1 && AUo.__ops.some(o => o[0] === 'osc→' && o[1] === 'gain'),
    '无 at 直连路径不回归（不建新 panner，osc→gain→master）');
  AUo.resetOps();
  AUo.AU.resetVoices();
  AUo.AU.sndMob('fox');
  check(AUo.__ops.some(o => o[0] === 'osc→'), '狐狸叫（fox 分支）入图（上扬 chirp 即时声部）');
  check(AUo.__panners.length === 1, 'sndMob 直连不建 panner（fox 无 at 同口径）');

  /* —— 掠夺者号角 sndPatrolHorn：近场 PannerNode / 中场全局衰减 / 远场静默 —— */
  check(AUo.AU.PATROL_HORN_RANGE === 48, 'PATROL_HORN_RANGE = 48（巡逻队生成于 24-36 格外的口径）');
  check(AUo.AU.patrolHornGain(0) === 1 && approx(AUo.AU.patrolHornGain(24), 0.5) && AUo.AU.patrolHornGain(48) === 0,
    'patrolHornGain 端点（0→1 / 24→0.5 / 48→0，线性）');
  AUo.resetOps();
  AUo.resetParamCalls();
  AUo.AU.resetVoices();
  const panBefore = AUo.__panners.length; // __panners 跨断言累计——号角断言用增量
  AUo.AU.sndPatrolHorn(5, 64, 3);
  check(AUo.__panners.length === panBefore + 2, '近场号角 = 两连音双节点经 PannerNode');
  check(AUo.__panners.slice(panBefore).every(p => p.positionX.value === 5 && p.positionY.value === 64 && p.positionZ.value === 3),
    '两节点都落在号角位置');
  AUo.resetOps();
  AUo.resetParamCalls();
  AUo.AU.resetVoices();
  AUo.AU.sndPatrolHorn(30, 64, 0);
  check(AUo.__panners.length === panBefore + 2, '中场（16-48）不走 panner（maxDistance=16 会截断远场）');
  const mid = gainSets();
  check(mid.length === 2 && mid[0]! < 0.12 && mid[1]! < 0.14, `中场全局直连按距离衰减（gain ${mid.map(v => v.toFixed(3))} < 原始音量）`);
  AUo.resetOps();
  AUo.resetParamCalls();
  AUo.AU.resetVoices();
  AUo.AU.sndPatrolHorn(60, 64, 0);
  check(AUo.__ops.length === 0 && AUo.__panners.length === panBefore + 2 && AUo.__paramCalls.length === 0,
    '48 格外静默（不发声不建节点）');
}

console.log(JSON.stringify({ checks, status: 'PASS' }));
