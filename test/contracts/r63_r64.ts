/* 契约测试：R63+R64 生物 III / 药水与附魔扩展 —— node 直跑：node test/contracts/r63_r64.ts
 *
 * 覆盖（侦察驱动的「确认 + 补缺」口径）：
 *   1. 史莱姆跳跃 AI（R63 新实现，官方 /w/Slime 跳跃步态）：mobrules.SLIME 纯数值
 *      （按档间隔/起跳速度/推进速度 + slimeHopIndex/slimeHopDelay 注入随机测端点）；
 *      行为级：落地静置 → 到点起跳（vel.y 按档 6.4/5.2）→ 空中按档推进 → 下一跳循环
 *   2. 女巫投掷药水（确认 D36/D111/D204 已实现，不重做）：8 格内视线停步投喷溅——
 *      远程池（剧毒/虚弱/缓慢）与近身池（伤害/缓慢）随机负面、hostile 标记、3s 冷却；
 *      低血自疗（HP<15 每 8s +8）
 *   3. 骷髅走位（确认 D164 已实现）：射击期间 m.strafeYaw = 朝向 ±90°（mobrules.strafeYaw
 *      纯函数等值断言）、1.5–3s 随机换向（strafeFlipSeconds 端点）
 *   4. 幻翼俯冲（确认 D72 已实现）：盘旋→周期俯冲（俯冲矢量锁定玩家方向）→拉起循环；
 *      PHANTOM 纯数值口径
 *   5. 药水强效/长效链（确认 D89/R7-A/R7-B 已实现）：迅捷/力量/再生/剧毒（任务口径「产量 II」
 *      为剧毒 II）/治疗/跳跃/伤害 II + 缓慢 IV 全在；夜视（D198）/水肺（D197）长效；互斥边界；
 *      喷溅一一对应
 *   6. 抗火 fireres（确认 + 白名单边界）：效果与消费端已存在（附魔金苹果 rollFoodEffects 授予
 *      5:00 + 不死图腾 40s + survival 岩浆免疫）——酿造物品需 blocks.ts 注册，白名单外不加；
 *      边界不变式：BREW_RECIPES 全产物都是注册物品（无孤儿 id）
 *   7. 附魔注册（确认 R39-F 已实现）：ENCH_SOUL_SPEED（灵魂疾行 max III/靴子）/ENCH_SWIFT_SNEAK
 *      （疾行 max III/护腿）+ COST_RANGES 三档费用（enchantLevelForCost 端点）——消费端在
 *      player 移动链（白名单外），保持注册边界
 *
 * 运行方式说明（同 r62_cmds.ts 自打包模式）：entities/effects/enchants/brew_rules/mobrules/
 * blocks/config 真实，render/world/player/fx/audio/survival/weather/inventory/creative/
 * lighting/input/interaction/menus/crops 为可控桩（world 桩支持 setGround 控制地面高度）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'r63_entry.ts');
writeFileSync(entryPath, `
import { updateMobs, mobs, spawnMobAt } from '../../src/entities';
import type { Mob } from '../../src/entities';
import { gameRules, dayTime, dead } from '../../src/config';
import { SLIME, slimeHopDelay, slimeHopIndex, strafeYaw, strafeFlipSeconds, SKELETON_STRAFE_FLIP_MIN, SKELETON_STRAFE_FLIP_MAX, PHANTOM, WITCH } from '../../src/mobrules';
import { brewModifierResult, brewResultOf, SPLASH_OF, POTION_MODIFIERS, BOTTLE_ITEMS, BREW_RECIPES, potionModifierOf } from '../../src/brew_rules';
import { ITEMS, rollFoodEffects, IT_SPLASH_POISON, IT_SPLASH_WEAKNESS, IT_SPLASH_SLOWNESS, IT_SPLASH_HARMING,
  IT_POTION_SPEED, IT_POTION_SPEED_II, IT_POTION_STRENGTH, IT_POTION_STRENGTH_II, IT_POTION_REGEN, IT_POTION_REGEN_II,
  IT_POTION_POISON, IT_POTION_POISON_II, IT_POTION_HEAL, IT_POTION_HEAL_II, IT_POTION_LEAPING, IT_POTION_LEAPING_II,
  IT_POTION_HARMING, IT_POTION_HARMING_II, IT_POTION_SLOWNESS, IT_POTION_SLOWNESS_IV, IT_POTION_WEAKNESS, IT_POTION_WEAKNESS_EXT,
  IT_POTION_NIGHT_VISION, IT_POTION_NIGHT_VISION_EXT, IT_POTION_WATER_BREATHING, IT_POTION_WATER_BREATHING_EXT,
  IT_POTION_SLOW_FALLING, IT_POTION_SLOW_FALLING_EXT, IT_POTION_INVIS, IT_POTION_INVIS_EXT,
  IT_SPLASH_SPEED_II, IT_SPLASH_STRENGTH_II, IT_SPLASH_REGEN_II, IT_SPLASH_POISON_II, IT_SPLASH_NIGHT_VISION,
  IT_SPLASH_WATER_BREATHING, IT_REDSTONE, IT_GLOWSTONE_DUST, IT_ENCH_GOLDEN_APPLE, IT_SUGAR, IT_POTION_AWKWARD } from '../../src/blocks';
import { addEffect, activeEffects, effectRemaining, clearEffects } from '../../src/effects';
import { ENCH_SOUL_SPEED, ENCH_SWIFT_SNEAK, ENCHANTS, enchantDef, enchantLevelForCost } from '../../src/enchants';
import { player } from './player';
import { proj, bursts } from './fx';
import { hits } from './survival';
import { setGround } from './world';
export const ent = { updateMobs, mobs, spawnMobAt, gameRules, dayTime, dead, player };
export type MobT = Mob;
export const mr = { SLIME, slimeHopDelay, slimeHopIndex, strafeYaw, strafeFlipSeconds, SKELETON_STRAFE_FLIP_MIN, SKELETON_STRAFE_FLIP_MAX, PHANTOM, WITCH };
export const brew = { brewModifierResult, brewResultOf, SPLASH_OF, POTION_MODIFIERS, BOTTLE_ITEMS, BREW_RECIPES, potionModifierOf };
export const bl = { ITEMS, rollFoodEffects, IT_SPLASH_POISON, IT_SPLASH_WEAKNESS, IT_SPLASH_SLOWNESS, IT_SPLASH_HARMING,
  IT_POTION_SPEED, IT_POTION_SPEED_II, IT_POTION_STRENGTH, IT_POTION_STRENGTH_II, IT_POTION_REGEN, IT_POTION_REGEN_II,
  IT_POTION_POISON, IT_POTION_POISON_II, IT_POTION_HEAL, IT_POTION_HEAL_II, IT_POTION_LEAPING, IT_POTION_LEAPING_II,
  IT_POTION_HARMING, IT_POTION_HARMING_II, IT_POTION_SLOWNESS, IT_POTION_SLOWNESS_IV, IT_POTION_WEAKNESS, IT_POTION_WEAKNESS_EXT,
  IT_POTION_NIGHT_VISION, IT_POTION_NIGHT_VISION_EXT, IT_POTION_WATER_BREATHING, IT_POTION_WATER_BREATHING_EXT,
  IT_POTION_SLOW_FALLING, IT_POTION_SLOW_FALLING_EXT, IT_POTION_INVIS, IT_POTION_INVIS_EXT,
  IT_SPLASH_SPEED_II, IT_SPLASH_STRENGTH_II, IT_SPLASH_REGEN_II, IT_SPLASH_POISON_II, IT_SPLASH_NIGHT_VISION,
  IT_SPLASH_WATER_BREATHING, IT_REDSTONE, IT_GLOWSTONE_DUST, IT_ENCH_GOLDEN_APPLE, IT_SUGAR, IT_POTION_AWKWARD };
export const eff = { addEffect, activeEffects, effectRemaining, clearEffects };
export const ench = { ENCH_SOUL_SPEED, ENCH_SWIFT_SNEAK, ENCHANTS, enchantDef, enchantLevelForCost };
export const stubs = { proj, bursts, hits, setGround };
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
  // world 桩：setGround(y) 控制「y ≤ ground 全实心」的平坦地面（默认 -999 = 全空气）
  world: 'let groundY = -999;\nexport function setGround(y) { groundY = y; }\n' +
    'export function getBlock(x, y, z) { return y <= groundY ? 1 : 0; }\n' +
    'export function setBlock() {}\nexport function ckey() { return ""; }\nexport const chunks = new Map();',
  // player 桩：isSolid 非平凡（非 0 = 实心），供 mob 重力/碰撞判定
  player: 'export function isSolid(t) { return t !== 0; }\nexport function drainFood() {}\nexport function addExhaustion() {}\nexport function setRespawnPos() {}\nexport const keys = {};\n' +
    'export const player = { pos: { x: 8.5, y: 64, z: 8.5 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, health: 20, hunger: 20, saturation: 5, air: 10, onGround: true };',
  // fx 桩：录制弹射物/粒子（女巫投药断言数据源）
  fx: 'export function spawnParticles() {} export const proj = [];\nexport const bursts = [];\n' +
    'export function burst(x, y, z, col) { bursts.push([x, y, z, col]); }\nexport function emitSmoke() {}\n' +
    'export function spawnArrow() {}\nexport function spawnDrop() {}\n' +
    'export function spawnProj(kind, x, y, z, vx, vy, vz, hostile, payload, tier) { proj.push({ kind, payload, hostile }); }',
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
  name: 'r63-leaf-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    const imp = importer.replace(/\\/g, '/');
    if (!imp.includes('/src/') && !imp.includes('r63_entry')) return null;
    const m = /^(\.\.\/\.\.\/)?\.?\/?(render|world|lighting|fx|audio|input|interaction|inventory|creative|weather|crops|menus|player|survival)$/.exec(source.replace(/^\.\//, ''));
    return m ? 'stub:' + m[2] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { r63_r64: entryPath },
  platform: 'node',
  plugins: [leafStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'r63_r64.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

/* 行为级模拟工具：关掉自然生成（防桩世界里随机刷怪污染断言），按 dt 步进 updateMobs。 */
const ENT = M.ent as {
  updateMobs: (dt: number) => void;
  mobs: Array<Record<string, any>>;
  spawnMobAt: (x: number, z: number, type: string) => Record<string, any>;
  gameRules: Record<string, boolean>;
  player: { pos: { x: number; y: number; z: number }; vel: { x: number; y: number; z: number }; health: number };
};
const ST = M.stubs as { proj: Array<{ kind: string; payload?: number; hostile?: boolean }>; bursts: unknown[]; hits: Array<[number, string]>; setGround: (y: number) => void };
function sim(seconds: number, dt = 0.1) { for (let i = 0, n = Math.round(seconds / dt); i < n; i++) ENT.updateMobs(dt); }
function clearMobs() { ENT.mobs.length = 0; }
const angleDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/* ============ 1. 史莱姆跳跃 AI（R63 新实现；纯数值 mobrules.SLIME）============ */
const MR = M.mr as {
  SLIME: { hopMin: number[]; hopMax: number[]; hopV: number[]; hopSpeed: number[] };
  slimeHopDelay: (size: number | undefined, random?: () => number) => number;
  slimeHopIndex: (size: number | undefined) => 0 | 1 | 2;
};
check(MR.SLIME.hopV[0] === 6.4 && MR.SLIME.hopV[1] === 5.2 && MR.SLIME.hopV[2] === 4.2, 'SLIME.hopV 按档 6.4/5.2/4.2（大体 ≈1 格）');
check(MR.SLIME.hopSpeed[0] > MR.SLIME.hopSpeed[1] && MR.SLIME.hopSpeed[1] > MR.SLIME.hopSpeed[2], 'SLIME.hopSpeed 大体 > 中体 > 小体');
check(MR.SLIME.hopMin[0] < MR.SLIME.hopMin[1] && MR.SLIME.hopMin[1] < MR.SLIME.hopMin[2], 'SLIME 跳间隔下界大体更密');
check(MR.slimeHopIndex(4) === 0 && MR.slimeHopIndex(2) === 1 && MR.slimeHopIndex(1) === 2, 'slimeHopIndex 档位 4/2/1 → 0/1/2');
check(MR.slimeHopIndex(undefined) === 0 && MR.slimeHopIndex(99) === 0 && MR.slimeHopIndex(0) === 2, 'slimeHopIndex 未设按大体/非法钳到近端');
check(MR.slimeHopDelay(4, () => 0) === MR.SLIME.hopMin[0] && MR.slimeHopDelay(2, () => 0) === MR.SLIME.hopMin[1], 'slimeHopDelay r=0 → 按档下界');
check(Math.abs(MR.slimeHopDelay(1, () => 0.999999) - MR.SLIME.hopMax[2]) < 0.001, 'slimeHopDelay r→1 → 按档上界');

{
  // 行为级：地面桩 y≤63 实心，史莱姆落到 y=64；玩家 8 格外触发追击
  ST.setGround(63);
  ENT.gameRules.doMobSpawning = false;
  clearMobs();
  ENT.player.pos.x = 8.5; ENT.player.pos.y = 64; ENT.player.pos.z = 8.5;
  ENT.player.health = 20;
  const s = ENT.spawnMobAt(10, 0, 'slime');
  s.pos.y = 66; // 从地面上方落下（spawnMobAt 的 heightAt 初值不依赖）
  s.slimeSize = 4;
  // 落地前不跳
  ENT.updateMobs(0.1);
  check(s.vel.y < 0, '史莱姆落地前：仅重力，不跳');
  let hopped1 = 0, hopped2 = 0;
  let maxV1 = 0, maxV2 = 0;
  const hopPos = { x: 0, z: 0 };
  let airborneMoved = false;
  let stoodStill = false;
  let phase: 'wait1' | 'air1' | 'stand' | 'wait2' = 'wait1';
  let standRef: { x: number; z: number } | null = null;
  let standFrames = 0;
  for (let i = 0; i < 400 && !(phase === 'wait2' && hopped2 > 0); i++) {
    ENT.updateMobs(0.1);
    const groundedNow = s.vel.y === 0;
    if (phase === 'wait1') {
      if (s.vel.y > 0) { hopped1++; maxV1 = Math.max(maxV1, s.vel.y); hopPos.x = s.pos.x; hopPos.z = s.pos.z; phase = 'air1'; }
    } else if (phase === 'air1') {
      if (s.vel.y > 0) maxV1 = Math.max(maxV1, s.vel.y);
      if (Math.hypot(s.pos.x - hopPos.x, s.pos.z - hopPos.z) > 0.05) airborneMoved = true;
      if (groundedNow) { phase = 'stand'; standRef = { x: s.pos.x, z: s.pos.z }; standFrames = 0; }
    } else if (phase === 'stand') {
      if (standRef && s.pos.x === standRef.x && s.pos.z === standRef.z) standFrames++;
      if (s.vel.y > 0) { phase = 'wait2'; hopped2++; maxV2 = Math.max(maxV2, s.vel.y); }
      else if (standFrames >= 4) { stoodStill = true; s.slimeSize = 2; phase = 'wait2'; } // 静置 0.4s 后换中体档
    } else if (phase === 'wait2') {
      if (s.vel.y > 0) { hopped2++; maxV2 = Math.max(maxV2, s.vel.y); }
    }
  }
  check(hopped1 > 0, '史莱姆落地后到点起跳（第一跳发生）');
  check(Math.abs(maxV1 - 6.4) < 0.01, `大体起跳 vel.y = 6.4（got ${maxV1}）`);
  check(airborneMoved, '空中按档推进（hopSpeed 1.8 通道位移）');
  check(stoodStill, '落地静置至下一跳（跳跃步态：无滑行）');
  check(Math.abs(maxV2 - 5.2) < 0.01, `中体（slimeSize=2）起跳 vel.y = 5.2（got ${maxV2}）`);
  // 位移方向朝玩家（追击跳跃）：跳后到玩家距离比出生点更近
  const dSpawn = Math.hypot(10.5 - ENT.player.pos.x, 0.5 - ENT.player.pos.z);
  const dNow = Math.hypot(s.pos.x - ENT.player.pos.x, s.pos.z - ENT.player.pos.z);
  check(dNow < dSpawn, `跳跃推进朝向玩家（出生距 ${dSpawn.toFixed(2)} → 现距 ${dNow.toFixed(2)}）`);
  clearMobs();
  ST.setGround(-999);
}

/* ============ 2. 女巫投掷药水（确认 D36/D111/D204，不重做）============ */
{
  ST.setGround(63);
  ENT.gameRules.doMobSpawning = false;
  clearMobs();
  ENT.player.pos.x = 8.5; ENT.player.pos.y = 64; ENT.player.pos.z = 8.5;
  ENT.player.health = 20;
  const W = M.mr.WITCH as { throwRange: number; cooldown: number };
  check(W.throwRange === 8 && W.cooldown === 3, 'WITCH 纯数值：8 格投程 / 3s 冷却（mobrules.WITCH）');

  // 远程池：dist ∈ (3, 8] → 剧毒/虚弱/缓慢
  const w = ENT.spawnMobAt(6, 1, 'witch');
  w.pos.y = 66;
  const dxp0 = ENT.player.pos.x - w.pos.x, dzp0 = ENT.player.pos.z - w.pos.z;
  const dist0 = Math.hypot(dxp0, dzp0);
  check(dist0 > 3 && dist0 <= W.throwRange, `远程测位：dist=${dist0.toFixed(2)} ∈ (3, 8]`);
  let threw = false;
  for (let i = 0; i < 45 && !threw; i++) {
    ENT.updateMobs(0.1);
    threw = ST.proj.some(p => p.kind === 'potionSplash');
  }
  check(threw, '女巫 8 格内有视线 → 停步投喷溅（spawnProj potionSplash）');
  check(w.aiState === 'attack' && !w.moving, '投掷期间停步（aiState attack / moving false）');
  const remote = ST.proj.filter(p => p.kind === 'potionSplash');
  check(remote.length === 1 && remote[0].hostile === true, '弹射物 hostile 标记（对玩家）');
  const remotePool = [M.bl.IT_SPLASH_POISON, M.bl.IT_SPLASH_WEAKNESS, M.bl.IT_SPLASH_SLOWNESS];
  check(remotePool.includes(remote[0].payload!), `远程池 payload ∈ {剧毒, 虚弱, 缓慢}（got ${remote[0].payload}）`);
  // 3s 冷却：投后 2.5s 不再投，3.1s 后恰好再投一发
  const atThrow = ST.proj.length;
  sim(2.5);
  check(ST.proj.length === atThrow, '投掷冷却 3s：2.5s 内不连投');
  sim(0.7);
  check(ST.proj.length === atThrow + 1, '冷却到点后再投（3s 间隔成立）');

  // 近身池：dist ≤ 3 且玩家 HP ≥ 8 → 伤害/缓慢（D204 官方 Witch AI）
  clearMobs();
  ST.proj.length = 0;
  const w2 = ENT.spawnMobAt(8, 9, 'witch');
  w2.pos.y = 66;
  let nearPoolHit = false;
  for (let i = 0; i < 45 && !nearPoolHit; i++) {
    ENT.updateMobs(0.1);
    nearPoolHit = ST.proj.some(p => p.kind === 'potionSplash');
  }
  const near = ST.proj.filter(p => p.kind === 'potionSplash');
  check(near.length === 1, '近身投掷发生（dist ≤ 3）');
  const nearPool = [M.bl.IT_SPLASH_HARMING, M.bl.IT_SPLASH_SLOWNESS];
  check(nearPool.includes(near[0].payload!), `近身池 payload ∈ {伤害, 缓慢}（got ${near[0].payload}）`);

  // D111 低血自疗：HP < 15 且 drinkT 到点 → +8（26 上限）
  clearMobs();
  const w3 = ENT.spawnMobAt(6, 1, 'witch');
  w3.pos.y = 66;
  w3.health = 10;
  w3.drinkT = 0.05;
  ENT.updateMobs(0.1);
  check(w3.health === 18, `女巫饮药自疗 +8（10 → 18，got ${w3.health}）`);
  check(w3.drinkT > 7 && w3.drinkT <= 8, '自疗后进入 8s 冷却');
  clearMobs();
  ST.setGround(-999);
}

/* ============ 3. 骷髅走位（确认 D164，不重做）============ */
{
  check(MR.strafeYaw(1, 1) === 1 + Math.PI / 2 && MR.strafeYaw(1, -1) === 1 - Math.PI / 2, 'strafeYaw 纯函数：朝向 ±90°');
  check(MR.strafeYaw(2, 0) === 2 + Math.PI / 2, 'strafeYaw dir=0 按 +1 处理');
  const lo = MR.strafeFlipSeconds(() => 0), hi = MR.strafeFlipSeconds(() => 0.999999);
  check(lo === MR.SKELETON_STRAFE_FLIP_MIN && Math.abs(hi - MR.SKELETON_STRAFE_FLIP_MAX) < 0.001, 'strafeFlipSeconds 端点 1.5–3.0s');

  ST.setGround(63);
  ENT.gameRules.doMobSpawning = false;
  clearMobs();
  const sk = ENT.spawnMobAt(6, 1, 'skeleton');
  sk.pos.y = 66;
  ENT.updateMobs(0.1);
  const dxp = ENT.player.pos.x - sk.pos.x, dzp = ENT.player.pos.z - sk.pos.z;
  const facing = Math.atan2(-dxp, -dzp);
  check(sk.aiState === 'attack', '骷髅 15 格内有视线 → 射击分支');
  check(sk.strafeYaw !== undefined, 'D164 走位：射击期间写入 strafeYaw 横移通道');
  check(angleDiff(sk.strafeYaw!, MR.strafeYaw(facing, sk.strafeDir ?? 1)) < 1e-9, 'strafeYaw = 朝向玩家方向 ±90°（mobrules.strafeYaw 等值）');
  check(angleDiff(sk.yaw, facing) < 1e-9, '模型朝向保持对准玩家（走位不影响朝向）');
  // 换向周期：strafeT 到点重置为 1.5–3.0s（strafeDir 重掷 ±1——官方随机翻转，可能同向重掷）；
  // 期间横移方向角始终 = 朝向 ±90°（mobrules.strafeYaw 等值）
  let resetSeen = false;
  let prev = sk.strafeT!;
  for (let i = 0; i < 45 && !resetSeen; i++) {
    ENT.updateMobs(0.1);
    const t = sk.strafeT ?? 0;
    check(angleDiff(sk.strafeYaw!, MR.strafeYaw(facing, sk.strafeDir ?? 1)) < 1e-9, `第 ${i} 拍横移方向角仍垂直于视线`);
    if (prev <= 0.11 && t >= 1.5) resetSeen = true; // 归零 → 重置为新周期
    prev = t;
  }
  check(resetSeen, '1.5–3s 换向周期成立（strafeT 到点重置）');
  clearMobs();
  ST.setGround(-999);
}

/* ============ 4. 幻翼俯冲（确认 D72，不重做）============ */
{
  const P = M.mr.PHANTOM as { hoverGap: number; orbitRadius: number; diveSpeed: number; diveSeconds: number; hoverMin: number; hoverMax: number };
  check(P.diveSpeed === 13 && P.diveSeconds === 1.2 && P.hoverGap === 9, 'PHANTOM 纯数值：俯冲 13 速/1.2s/悬飞 9 格');
  ST.setGround(63);
  ENT.gameRules.doMobSpawning = false;
  clearMobs();
  const ph = ENT.spawnMobAt(12, 0, 'phantom');
  ph.pos.y = 70;
  let diveStart = -1;
  for (let i = 0; i < 90 && diveStart < 0; i++) {
    ENT.updateMobs(0.1);
    if (ph.diving === true) diveStart = i;
  }
  check(diveStart >= 0, '盘旋期结束 → 周期俯冲触发（D72 状态机）');
  check(Math.abs(ph.diveT - P.diveSeconds) < 0.11, `俯冲时长 = diveSeconds 1.2s（got ${ph.diveT?.toFixed(2)}）`);
  // 俯冲矢量锁定玩家方位（俯冲起点 → 玩家胸口）
  {
    const vx = ph.diveVX!, vy = ph.diveVY!, vz = ph.diveVZ!;
    const vl = Math.hypot(vx, vy, vz);
    const tx = ENT.player.pos.x - ph.pos.x, ty = ENT.player.pos.y + 0.8 - ph.pos.y, tz = ENT.player.pos.z - ph.pos.z;
    const tl = Math.hypot(tx, ty, tz);
    check(Math.abs(vl - P.diveSpeed) < 1.2, `俯冲速度 = diveSpeed 13（got ${vl.toFixed(2)}）`);
    check((vx / vl) * (tx / tl) + (vy / vl) * (ty / tl) + (vz / vl) * (tz / tl) > 0.95, '俯冲矢量指向玩家（锁定俯冲瞬间的方位）');
  }
  // 俯冲结束后拉起回盘旋
  let pulledUp = false;
  for (let i = 0; i < 20 && !pulledUp; i++) { ENT.updateMobs(0.1); if (ph.diving === false) pulledUp = true; }
  check(pulledUp, '俯冲结束 → 拉起回盘旋（循环成立）');
  check(ph.diveT > P.hoverMin - 0.11 && ph.diveT <= P.hoverMax, '拉起后进入盘旋计时（hoverMin–hoverMax）');
  clearMobs();
  ST.setGround(-999);
}

/* ============ 5. 药水强效/长效链（确认 D89/R7-A/R7-B，不重做）============ */
const BR = M.brew as {
  brewModifierResult: (from: number, ing: number) => number | null;
  brewResultOf: (from: number, ing: number) => number | null;
  SPLASH_OF: Map<number, number>;
  POTION_MODIFIERS: Array<{ base: number; extended?: number; enhanced?: number }>;
  BOTTLE_ITEMS: Set<number>;
  BREW_RECIPES: Array<{ from: number; ing: number; to: number }>;
  potionModifierOf: (t: number) => 'extended' | 'enhanced' | null;
};
const bl = M.bl as Record<string, number | ((it: { effects?: unknown[] }, r?: () => number) => unknown[])>;
{
  const { brewModifierResult: mod } = BR;
  const G = bl.IT_GLOWSTONE_DUST as number, R = bl.IT_REDSTONE as number;
  // 强效 II（荧石）：迅捷/力量/再生/剧毒（任务口径「产量 II」= 剧毒 II）/治疗/跳跃/伤害 + 缓慢 IV
  check(mod(bl.IT_POTION_SPEED, G) === bl.IT_POTION_SPEED_II, '迅捷 + 荧石 → 迅捷 II');
  check(mod(bl.IT_POTION_STRENGTH, G) === bl.IT_POTION_STRENGTH_II, '力量 + 荧石 → 力量 II');
  check(mod(bl.IT_POTION_REGEN, G) === bl.IT_POTION_REGEN_II, '再生 + 荧石 → 再生 II');
  check(mod(bl.IT_POTION_POISON, G) === bl.IT_POTION_POISON_II, '剧毒 + 荧石 → 剧毒 II');
  check(mod(bl.IT_POTION_HEAL, G) === bl.IT_POTION_HEAL_II, '治疗 + 荧石 → 治疗 II');
  check(mod(bl.IT_POTION_LEAPING, G) === bl.IT_POTION_LEAPING_II, '跳跃 + 荧石 → 跳跃 II');
  check(mod(bl.IT_POTION_HARMING, G) === bl.IT_POTION_HARMING_II, '伤害 + 荧石 → 伤害 II');
  check(mod(bl.IT_POTION_SLOWNESS, G) === bl.IT_POTION_SLOWNESS_IV, '缓慢 + 荧石 → 缓慢 IV');
  // 长效（红石）：夜视 D198 / 水肺 D197 / 缓降 / 隐身 / 虚弱
  check(mod(bl.IT_POTION_NIGHT_VISION, R) === bl.IT_POTION_NIGHT_VISION_EXT, '夜视 + 红石 → 长效夜视（D198）');
  check(mod(bl.IT_POTION_WATER_BREATHING, R) === bl.IT_POTION_WATER_BREATHING_EXT, '水肺 + 红石 → 长效水肺（D197）');
  check(mod(bl.IT_POTION_SLOW_FALLING, R) === bl.IT_POTION_SLOW_FALLING_EXT, '缓降 + 红石 → 长效缓降');
  check(mod(bl.IT_POTION_INVIS, R) === bl.IT_POTION_INVIS_EXT, '隐身 + 红石 → 长效隐身');
  check(mod(bl.IT_POTION_WEAKNESS, R) === bl.IT_POTION_WEAKNESS_EXT, '虚弱 + 红石 → 长效虚弱');
  // 官方互斥边界
  check(mod(bl.IT_POTION_WEAKNESS, G) === null, '官方边界：虚弱不可增强');
  check(mod(bl.IT_POTION_HEAL, R) === null, '官方边界：治疗（瞬间）不可延长');
  check(mod(bl.IT_POTION_SPEED_II, R) === null && mod(bl.IT_POTION_SPEED_II, G) === null, '强效不可再修饰');
  check(mod(bl.IT_POTION_NIGHT_VISION_EXT, G) === null, '长效不可增强（互斥）');
  // 喷溅一一对应（含修饰版）
  check(BR.SPLASH_OF.get(bl.IT_POTION_SPEED_II) === bl.IT_SPLASH_SPEED_II, '喷溅：迅捷 II ↔ 喷溅迅捷 II');
  check(BR.SPLASH_OF.get(bl.IT_POTION_STRENGTH_II) === bl.IT_SPLASH_STRENGTH_II && BR.SPLASH_OF.get(bl.IT_POTION_REGEN_II) === bl.IT_SPLASH_REGEN_II, '喷溅：力量/再生 II 对应');
  check(BR.SPLASH_OF.get(bl.IT_POTION_POISON_II) === bl.IT_SPLASH_POISON_II, '喷溅：剧毒 II 对应');
  check(BR.SPLASH_OF.get(bl.IT_POTION_NIGHT_VISION) === bl.IT_SPLASH_NIGHT_VISION, '喷溅：夜视 ↔ 喷溅夜视');
  check(BR.SPLASH_OF.get(bl.IT_POTION_WATER_BREATHING) === bl.IT_SPLASH_WATER_BREATHING, '喷溅：水肺 ↔ 喷溅水肺');
  check(BR.BOTTLE_ITEMS.has(bl.IT_POTION_SPEED_II) && BR.BOTTLE_ITEMS.has(bl.IT_SPLASH_SPEED_II), '修饰产物与喷溅型均可回瓶继续酿造');
  // 酿造树入口（官方材料：糖→迅捷、烈焰粉→力量）
  check(BR.brewResultOf(bl.IT_POTION_AWKWARD, bl.IT_SUGAR) === bl.IT_POTION_SPEED, '粗制 + 糖 → 迅捷（官方酿造树）');
  check(BR.potionModifierOf(bl.IT_POTION_SPEED_II) === 'enhanced' && BR.potionModifierOf(bl.IT_POTION_NIGHT_VISION_EXT) === 'extended', '修饰种类标注 enhanced/extended');
}

/* ============ 6. 抗火 fireres（确认已有链路 + 白名单边界）============ */
{
  // 附魔金苹果（D107，官方 /w/Golden_Apple Enchanted：抗火 5:00）→ rollFoodEffects 授予 fireres
  const apple = (bl.ITEMS as Record<number, { effects?: Array<{ id: string; seconds: number; amp: number }> }>)[bl.IT_ENCH_GOLDEN_APPLE as number];
  const got = (bl.rollFoodEffects as (it: { effects?: Array<{ id: string; seconds: number; amp: number }> }) => Array<{ id: string; seconds: number; amp: number }>)(apple, () => 0);
  const fr = got.find(e => e.id === 'fireres');
  check(!!fr && fr.seconds === 300 && fr.amp === 0, '附魔金苹果 → 抗火 5:00（fireres 300s，官方口径）');
  check(got.some(e => e.id === 'absorption' && e.amp === 3) && got.some(e => e.id === 'regeneration' && e.amp === 1), '附魔金苹果同时给 吸收 IV / 再生 II（官方全表）');
  // 效果系统真实注册（addEffect → activeEffects，survival 消费端岩浆免疫）
  const EF = M.eff as { addEffect: (id: string, s: number, amp?: number) => void; activeEffects: Array<{ id: string; t: number; amp: number }>; effectRemaining: (id: string) => number; clearEffects: () => void };
  EF.clearEffects();
  EF.addEffect('fireres', 300, 0);
  check(EF.effectRemaining('fireres') === 300, "效果系统注册 fireres（id 与 survival 伤害链消费端一致）");
  EF.clearEffects();
  // 白名单边界不变式：酿造树全产物都是注册物品（本批未在 blocks.ts 外制造孤儿药水 id）
  const ITEMS = bl.ITEMS as Record<number, unknown>;
  const orphans = BR.BREW_RECIPES.filter(r => !ITEMS[r.to]);
  check(orphans.length === 0, `BREW_RECIPES 全产物已注册（无孤儿物品 id，${BR.BREW_RECIPES.length} 条配方）`);
}

/* ============ 7. 附魔注册（确认 R39-F：Soul Speed / Swift Sneak）============ */
{
  const EC = M.ench as {
    ENCH_SOUL_SPEED: number; ENCH_SWIFT_SNEAK: number;
    ENCHANTS: Array<{ id: number; key: string; zh: string; en: string; max: number; weight: number; kinds: string[] }>;
    enchantDef: (id: number) => { key: string; zh: string; en: string; max: number; weight: number; kinds: string[] } | undefined;
    enchantLevelForCost: (id: number, cost: number) => number;
  };
  const soul = EC.enchantDef(EC.ENCH_SOUL_SPEED);
  check(!!soul && soul.key === 'soulSpeed' && soul.zh === '灵魂疾行' && soul.en === 'Soul Speed', 'ENCH_SOUL_SPEED 注册：灵魂疾行 Soul Speed');
  check(!!soul && soul.max === 3 && soul.weight === 1 && JSON.stringify(soul.kinds) === '["boots"]', '灵魂疾行：max III / weight 1 / 仅靴子');
  const swift = EC.enchantDef(EC.ENCH_SWIFT_SNEAK);
  check(!!swift && swift.key === 'swiftSneak' && swift.zh === '迅捷潜行' && swift.en === 'Swift Sneak', 'ENCH_SWIFT_SNEAK 注册：迅捷潜行（第5波官方译名校准）Swift Sneak');
  check(!!swift && swift.max === 3 && swift.weight === 1 && JSON.stringify(swift.kinds) === '["leggings"]', '疾行：max III / weight 1 / 仅护腿');
  check(EC.enchantLevelForCost(EC.ENCH_SOUL_SPEED, 9) === 1 && EC.enchantLevelForCost(EC.ENCH_SWIFT_SNEAK, 9) === 1, '费用 9 → I（COST_RANGES 三档）');
  check(EC.enchantLevelForCost(EC.ENCH_SOUL_SPEED, 18) === 2 && EC.enchantLevelForCost(EC.ENCH_SOUL_SPEED, 27) === 3, '费用 18 → II / 27 → III');
  check(EC.enchantLevelForCost(EC.ENCH_SWIFT_SNEAK, 54) === 3, '费用 54 → III（区间上界）');
  check(EC.enchantLevelForCost(EC.ENCH_SOUL_SPEED, 5) === 0, '费用不足 → 不提供（0）');
  check(new Set(EC.ENCHANTS.map(e => e.id)).size === EC.ENCHANTS.length, 'ENCHANTS 全表 id 唯一（35/36 段无撞号）');
}

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }
console.log(JSON.stringify({ checks, status: 'PASS' }));
