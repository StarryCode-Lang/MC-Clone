/* 契约测试：难度分级（Day10 批次）—— node 直跑：node test/contracts/difficulty.ts
 *
 * 覆盖（数值来源 2026-10 实抓 minecraft.wiki：/w/Difficulty、/w/Zombie、/w/Skeleton、/w/Hunger、/w/Spawn）：
 *   1. 难度状态：默认普通（2）、setDifficulty 收敛（越界钳 0..3、小数截断、NaN 不变）、DIFF_* 常量
 *   2. mobMeleeDamage 四档：僵尸 简单 2.5 / 普通 3 / 困难 4.5（/w/Zombie 信息框 Java 值；
 *      注意 Easy 是 2.5×1.25 —— 简报里写的 2 以页面为准修正为 2.5）、和平档无敌对生物钳到简单档兜底；
 *      骷髅近战 2/2/3（/w/Skeleton，本项目骷髅只射箭，备查）；未知类型 0；默认档 = 当前难度
 *   3. arrowDamage 四档端点（random 注入 0/0.5/1）：简单 2–4 / 普通 3.5–5（项目既有口径保持，
 *      wiki 现行 3–5 的下限差 0.5 见交付报告）/ 困难 4–8；和平占位同简单
 *   4. hostileSpawnAllowed：仅和平 false（官方 /w/Spawn：和平不生成敌对生物）
 *   5. 饥饿地板（真实 player + 真实 survival tick）：HUNGER_FLOOR = [20,10,1,0]；
 *      和平不消耗且恒回满 20（官方 /w/Hunger 原文）+ 饱和度抬回 ≥5（喂给既有 0.5s/HP 快速回血路径）；
 *      简单 ≥10、普通 ≥1、困难可 0；困难饿死补刀（health ≤ 2 段每 4s 扣 1 至死，与 player.ts
 *      的 health > 2 段互斥）；创造模式 tick 直通
 *   6. setDifficulty(和平) 清场钩子：entities 注册的监听清除现存敌对生物（不掉落不进死亡动画，
 *      官方 "despawn instantaneously"）；濒死敌对生物放行动画；clearHostileMobs 返回数量
 *
 * 运行方式说明（为什么自打包）：同 test/contracts/lapis.ts / orbs.ts —— src 业务模块以无扩展名
 * 说明符互相引用、config.ts 顶层访问 location/localStorage，Node 原生 import 无法解析；用项目自带的
 * rolldown 打包为单文件 ESM 再 import。survival/player/entities 全部走真实代码（饥饿地板在真实
 * player 对象上结算、清场钩子在真实 mobs 数组上触发），只把渲染/输入/音频/UI 叶子模块以桩替换
 * （render/world/lighting/fx/audio/input/interaction/inventory/creative/weather/crops/menus）；
 * config/blocks/mobrules/worldgen/pathfind/enchants/armor/experience/savedata/effects/orbs 全真实。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：只聚合被测符号（无顶层逻辑）。难度用 getDifficulty() 闭包读
 *  mobrules 的模块级 let（ESM live binding），不依赖打包器对 namespace 再导出的处理 —— */
const entryPath = path.join(tmpDir, 'difficulty_contracts_entry.ts');
writeFileSync(entryPath, `
import * as MR from '../../src/mobrules';
import { difficultySurvivalTick, HUNGER_FLOOR } from '../../src/survival';
import { player, drainFood } from '../../src/player';
import { spawnMobAt, killMob, clearHostileMobs, mobs } from '../../src/entities';
import { _setCreative, _setDead, dead, creative } from '../../src/config';
export const getDifficulty = () => MR.difficulty;
export const getDead = () => dead;
export const getCreative = () => creative;
export const setDifficulty = MR.setDifficulty;
export const mobMeleeDamage = MR.mobMeleeDamage;
export const arrowDamage = MR.arrowDamage;
export const hostileSpawnAllowed = MR.hostileSpawnAllowed;
export const ARROW_DAMAGE = MR.ARROW_DAMAGE;
export const DIFF_PEACEFUL = MR.DIFF_PEACEFUL;
export const DIFF_EASY = MR.DIFF_EASY;
export const DIFF_NORMAL = MR.DIFF_NORMAL;
export const DIFF_HARD = MR.DIFF_HARD;
export const DIFF_LABELS = MR.DIFF_LABELS;
export const ZOMBIE = MR.ZOMBIE;
export const SKELETON = MR.SKELETON;
export const raidWaveComposition = MR.raidWaveComposition;
export const mobDrops = MR.mobDrops;
const resetPlayer = (health: number, hunger: number, saturation: number) => {
  player.health = health; player.hunger = hunger; player.saturation = saturation;
};
export { difficultySurvivalTick, HUNGER_FLOOR, player, drainFood, spawnMobAt, killMob, clearHostileMobs,
  mobs, _setCreative, _setDead, resetPlayer, raidWaveComposition };
`);

/* —— DOM / 浏览器全局 shim（config.ts 顶层需要；survival 顶层像素图标需要 2D context 桩）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
const fakeCtx = { fillStyle: '', drawImage() {}, clearRect() {}, fillRect() {} };
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => fakeCtx, width: 0, height: 0, textContent: '', title: '', parentNode: null });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null };
`;

/* —— 渲染 / 输入 / 音频 / UI 叶子桩：被测的真实模块（survival/player/entities/orbs/effects/
 *  experience/armor/enchants/worldgen/pathfind/savedata）不感知这些模块的存在细节。 —— */
const STUB_SOURCE: Record<string, string> = {
  render: 'export const scene = { add() {}, remove() {} };\n' +
    'export const camera = { position: { x: 0, y: 1.62, z: 0, isVector3: true } };',
  world: 'export const chunks = new Map();\n' +
    'export function getBlock() { return 0; }\nexport function setBlock() {}\n' +
    'export function ckey() { return ""; }\nexport function getChunk() { return null; }',
  lighting: 'export function getLightRaw() { return 0; }',
  fx: 'export function spawnParticles() {} export function burst() {}\nexport function emitSmoke() {}\nexport function spawnArrow() {}\nexport function spawnDrop() {}\nexport function spawnProj() {}',
  audio: 'export function playNoise() {}\nexport function playTone() {}\nexport function sndHurt() {}\n' +
    'export function sndMobAt() {} export function sndPatrolHorn() {}\nexport function sndSquid() {}\nexport function sndClick() {}\nexport function sndLand() {}\n' +
    'export function sndSplash() {}\nexport function sndStep() {}',
  input: 'export function _setMouseL() {}\nexport function _setMouseR() {}\nexport function lockPointer() {}\n' +
    'export function releaseGameInput() {}\nexport const sprintLatch = false;',
  interaction: 'export let target = null;\nexport function camDir() { return { x: 0, y: 0, z: 1 }; }',
  inventory: 'export const selIdx = 0;\nexport const slots = [];\nexport function updateHotbar() {}\nexport function updateHeld() {}\nexport function addItem() { return true; }',
  creative: 'export function showToast() {}\nexport function makePixIcon() { return { width: 16, height: 14 }; }',
  weather: 'export const weather = ["clear"];\nexport const wCur = { rain: 0, snow: 0 };',
  crops: 'export function trampleFarmland() {}',
  menus: 'export function heldItem() { return null; }',
};
const leafStubs = {
  name: 'difficulty-contracts-leaf-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/')) return null;
    const m = /^\.\/(render|world|lighting|fx|audio|input|interaction|inventory|creative|weather|crops|menus)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { difficulty_contracts: entryPath },
  platform: 'node',
  plugins: [leafStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'difficulty_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);
const { difficultySurvivalTick, HUNGER_FLOOR, player, drainFood, spawnMobAt, killMob, clearHostileMobs,
  mobs, _setCreative, _setDead, getDifficulty, getDead, getCreative, resetPlayer,
  setDifficulty, mobMeleeDamage, arrowDamage, hostileSpawnAllowed, ARROW_DAMAGE,
  DIFF_PEACEFUL, DIFF_EASY, DIFF_NORMAL, DIFF_HARD, DIFF_LABELS, ZOMBIE, SKELETON } = M as {
  difficultySurvivalTick: (dt: number) => void;
  HUNGER_FLOOR: readonly number[];
  player: { health: number; hunger: number; saturation: number };
  drainFood: (n: number) => void;
  spawnMobAt: (x: number, z: number, type: string, home?: { x: number; z: number }, baby?: boolean) => unknown;
  killMob: (m: unknown) => void;
  clearHostileMobs: () => number;
  mobs: Array<{ type: string; hostile: boolean; dying?: number }>;
  _setCreative: (v: boolean) => void;
  _setDead: (v: boolean) => void;
  getDifficulty: () => number;
  getDead: () => boolean;
  getCreative: () => boolean;
  resetPlayer: (health: number, hunger: number, saturation: number) => void;
  setDifficulty: (v: number) => number;
  mobMeleeDamage: (type: string, diff?: number) => number;
  arrowDamage: (diff?: number, random?: () => number) => number;
  hostileSpawnAllowed: (diff?: number) => boolean;
  ARROW_DAMAGE: ReadonlyArray<readonly [number, number]>;
  DIFF_PEACEFUL: number; DIFF_EASY: number; DIFF_NORMAL: number; DIFF_HARD: number;
  DIFF_LABELS: readonly string[];
  ZOMBIE: { damage: number };
  SKELETON: { arrowMin: number; arrowMax: number };
};

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

/* —— 1. 难度状态与收敛 —— */
check(DIFF_PEACEFUL === 0 && DIFF_EASY === 1 && DIFF_NORMAL === 2 && DIFF_HARD === 3, 'DIFF_* constants 0..3');
check(DIFF_LABELS.length === 4 && DIFF_LABELS[2] === 'diffNormal', 'DIFF_LABELS has 4 i18n keys (config.ts T)');
check(getDifficulty() === DIFF_NORMAL, 'default difficulty is Normal (2)');
check(setDifficulty(99) === DIFF_HARD && getDifficulty() === DIFF_HARD, 'setDifficulty clamps above 3 to Hard');
check(setDifficulty(-5) === DIFF_PEACEFUL && getDifficulty() === DIFF_PEACEFUL, 'setDifficulty clamps below 0 to Peaceful');
check(setDifficulty(1.7) === DIFF_EASY && getDifficulty() === DIFF_EASY, 'setDifficulty truncates fractions');
check(setDifficulty(NaN) === DIFF_EASY && getDifficulty() === DIFF_EASY, 'setDifficulty keeps current on NaN');
setDifficulty(DIFF_NORMAL);
check(getDifficulty() === DIFF_NORMAL, 'setDifficulty restores Normal');

/* —— 2. mobMeleeDamage 四档（wiki /w/Zombie 信息框：Easy 2.5 / Normal 3 / Hard 4.5）—— */
check(mobMeleeDamage('zombie', DIFF_EASY) === 2.5, 'zombie melee Easy = 2.5 (wiki infobox; brief said 2, page wins)');
check(mobMeleeDamage('zombie', DIFF_NORMAL) === 3, 'zombie melee Normal = 3 (unchanged from pre-Day10 ZOMBIE.damage)');
check(mobMeleeDamage('zombie', DIFF_HARD) === 4.5, 'zombie melee Hard = 4.5');
check(mobMeleeDamage('zombie', DIFF_PEACEFUL) === 2.5, 'zombie melee Peaceful clamps to Easy tier (no hostiles exist anyway)');
check(mobMeleeDamage('skeleton', DIFF_EASY) === 2 && mobMeleeDamage('skeleton', DIFF_NORMAL) === 2
  && mobMeleeDamage('skeleton', DIFF_HARD) === 3, 'skeleton melee 2/2/3 (wiki; unused - skeletons only shoot)');
check(mobMeleeDamage('villager', DIFF_HARD) === 0, 'unknown/non-hostile type deals 0');
setDifficulty(DIFF_HARD);
check(mobMeleeDamage('zombie') === 4.5, 'default tier follows current difficulty (Hard)');
setDifficulty(DIFF_NORMAL);
check(mobMeleeDamage('zombie') === 3, 'default tier follows current difficulty (Normal)');
check(ZOMBIE.damage === 3 && SKELETON.arrowMin === 3.5 && SKELETON.arrowMax === 5,
  'legacy constants intact for backward compatibility (normal tier)');

/* —— 3. arrowDamage 四档端点（random 注入 0 / 0.5 / 1）—— */
const arrowCases: Array<[number, number, number]> = [
  [DIFF_PEACEFUL, 2, 4], [DIFF_EASY, 2, 4], [DIFF_NORMAL, 3.5, 5], [DIFF_HARD, 4, 8],
];
for (const [diff, lo, hi] of arrowCases) {
  check(arrowDamage(diff, () => 0) === lo, `arrowDamage tier ${diff} lower bound ${lo} (random=0)`);
  check(arrowDamage(diff, () => 0.5) === (lo + hi) / 2, `arrowDamage tier ${diff} midpoint (random=0.5)`);
  check(arrowDamage(diff, () => 1) === hi, `arrowDamage tier ${diff} upper bound ${hi} (random=1)`);
}
check(ARROW_DAMAGE.length === 4, 'ARROW_DAMAGE has 4 tier rows');
setDifficulty(DIFF_EASY);
check(arrowDamage(undefined, () => 1) === 4, 'default difficulty arg follows current tier (Easy upper 4)');
setDifficulty(DIFF_NORMAL);
check(arrowDamage(undefined, () => 0) === 3.5, 'default difficulty arg follows current tier (Normal lower 3.5, project value)');

/* —— 4. hostileSpawnAllowed：仅和平 false（官方 /w/Spawn）—— */
check(hostileSpawnAllowed(DIFF_PEACEFUL) === false, 'no hostile spawns on Peaceful');
check(hostileSpawnAllowed(DIFF_EASY) && hostileSpawnAllowed(DIFF_NORMAL) && hostileSpawnAllowed(DIFF_HARD),
  'hostile spawns allowed on Easy/Normal/Hard');
check(hostileSpawnAllowed(-1) === false && hostileSpawnAllowed(9) === true && hostileSpawnAllowed(1.9) === true,
  'out-of-range tiers clamp (below 0 -> Peaceful, above 3 -> Hard)');
setDifficulty(DIFF_PEACEFUL);
check(hostileSpawnAllowed() === false, 'default arg follows current difficulty (Peaceful blocks)');
setDifficulty(DIFF_NORMAL);
check(hostileSpawnAllowed() === true, 'default arg follows current difficulty (Normal allows)');

/* —— 5. 饥饿地板（官方 /w/Hunger：和平恒满 20；简单/普通/困难饿死止于 10/1/0 HP）—— */
check(JSON.stringify(HUNGER_FLOOR) === JSON.stringify([20, 10, 1, 0]), 'HUNGER_FLOOR = [20, 10, 1, 0]');
{
  // 5a. 和平：不消耗且恒回满 20（"always remains at the maximum value of 20"）+ 饱和度抬回 ≥5
  setDifficulty(DIFF_PEACEFUL);
  resetPlayer(20, 7.5, 0);
  difficultySurvivalTick(0.05);
  check(player.hunger === 20 && player.saturation === 5, 'Peaceful restores hunger to 20 and saturation to 5');
  drainFood(7); // 饱和度先耗尽，饥饿 20 -> 18（官方 drainFood 次序）
  check(player.hunger === 18, 'hunger drains normally mid-frame on Peaceful');
  difficultySurvivalTick(0.05);
  check(player.hunger === 20 && player.saturation === 5, 'Peaceful tick refills hunger every frame (never drains)');
}
{
  // 5b. 简单：饥饿地板 10
  setDifficulty(DIFF_EASY);
  resetPlayer(20, 4, 0);
  difficultySurvivalTick(0.05);
  check(player.hunger === 10, 'Easy floors hunger at 10');
  drainFood(2);
  check(player.hunger === 8, 'drain can pull below the floor mid-frame');
  difficultySurvivalTick(0.05);
  check(player.hunger === 10, 'Easy tick raises hunger back to 10');
}
{
  // 5c. 普通：饥饿地板 1（低于地板被抬回），且不再触发饿死扣血
  setDifficulty(DIFF_NORMAL);
  resetPlayer(20, 3, 0);
  difficultySurvivalTick(0.05);
  check(player.hunger === 3, 'Normal keeps hunger above floor untouched');
  resetPlayer(20, 0, 0);
  difficultySurvivalTick(0.05);
  check(player.hunger === 1, 'Normal floors hunger at 1');
  for (let i = 0; i < 50; i++) difficultySurvivalTick(0.1);
  check(player.hunger === 1 && player.health === 20 && !getDead(),
    'Normal: hunger stays at 1 and no starvation damage occurs');
}
{
  // 5d. 困难：地板 0（可饿死），health ≤ 2 段由本 tick 每 4s 补 1 点至死（player.ts 管 health > 2 段）
  setDifficulty(DIFF_HARD);
  resetPlayer(20, 1, 0);
  drainFood(1);
  check(player.hunger === 0, 'Hard hunger can reach 0 (no clamp)');
  difficultySurvivalTick(0.1);
  check(player.hunger === 0, 'Hard does not raise hunger back up');
  resetPlayer(2, 0, 0);
  difficultySurvivalTick(0.5);
  check(player.health === 2, 'Hard starvation does not tick before the 4s interval');
  difficultySurvivalTick(4.05);
  check(player.health === 1, 'Hard starvation deals 1 damage after 4s at health <= 2');
  difficultySurvivalTick(4.05);
  check(player.health === 0 && getDead(), 'Hard starvation kills (official: floor 0 HP)');
  _setDead(false);
  resetPlayer(20, 20, 5);
}
{
  // 5e. 创造模式 tick 直通（不回饿、不扣血）
  setDifficulty(DIFF_PEACEFUL);
  _setCreative(true);
  resetPlayer(20, 4, 0);
  difficultySurvivalTick(0.1);
  check(player.hunger === 4 && getCreative(), 'creative mode skips the difficulty tick entirely');
  _setCreative(false);
  difficultySurvivalTick(0.1);
  check(player.hunger === 20, 'survival mode resumes the tick (Peaceful refill)');
  setDifficulty(DIFF_NORMAL);
  resetPlayer(20, 20, 5);
}

/* —— 6. setDifficulty(和平) 清场钩子（官方 "despawn instantaneously"）—— */
{
  clearHostileMobs();
  check(mobs.length === 0, 'fresh bundle starts with no mobs');
  spawnMobAt(8, 8, 'zombie');
  spawnMobAt(10, 10, 'skeleton');
  spawnMobAt(12, 12, 'pig');
  check(mobs.length === 3, 'spawned 2 hostiles + 1 passive for the clear test');
  setDifficulty(DIFF_PEACEFUL); // 触发 entities 在模块加载时注册的监听
  check(mobs.length === 1 && mobs[0]!.type === 'pig' && !mobs[0]!.hostile,
    'setDifficulty(Peaceful) instantly removes existing hostiles, keeps passives');
  setDifficulty(DIFF_NORMAL);
  spawnMobAt(14, 14, 'zombie');
  spawnMobAt(16, 16, 'zombie');
  check(clearHostileMobs() === 2, 'clearHostileMobs returns the number removed');
  check(mobs.length === 1 && mobs[0]!.type === 'pig', 'only the passive remains after manual clear');
  const dying = spawnMobAt(18, 18, 'skeleton') as { dying?: number };
  killMob(dying);
  check(dying.dying !== undefined && clearHostileMobs() === 0,
    'dying hostiles finish their death animation instead of vanishing');
  mobs.length = 0; // 清场（测试收尾；桩场景不回收模型也无碍）
}

/* —— 7. autotest 集成面（TEST:difficulty 由集成者在 autotest.ts 接线）—— */
check(typeof difficultySurvivalTick === 'function' && typeof clearHostileMobs === 'function'
  && typeof setDifficulty === 'function' && typeof mobMeleeDamage === 'function'
  && typeof arrowDamage === 'function' && typeof hostileSpawnAllowed === 'function',
  'exported surface ready for TEST:difficulty wiring');
check(getDifficulty() === DIFF_NORMAL, 'difficulty restored to Normal at end of suite');

/* —— R17（D493/D497）：唤魔者/恼鬼 —— 伤害表与袭击波次组成 */
{
  check(mobMeleeDamage('vex', 1) === 2.5 && mobMeleeDamage('vex', 2) === 5 && mobMeleeDamage('vex', 3) === 7.5,
    'vex melee 2.5/5/7.5 (official /w/Vex)');
  check(mobMeleeDamage('evoker', 2) === 0, 'evoker has no melee entry (cast-only)');
  const rc = M.raidWaveComposition as ((lv: number, w: number) => string[]) | undefined;
  if (rc) {
    check(rc(3, 2).includes('evoker'), 'raid wave lv3 w2 includes evoker');
    check(!rc(1, 2).includes('evoker'), 'raid wave lv1 has no evoker');
    check(rc(3, 2).filter(x => x === 'evoker').length === 1, 'one evoker per wave');
  } else check(false, 'raidWaveComposition not exported');
  // D509 鱼类掉落表：鳕鱼/鲑鱼/河豚/热带鱼各掉自身
  {
    const md = M.mobDrops as ((type: string, random: () => number) => Array<{ type: number; count: number }>) | undefined;
    if (md) {
      const rnd = () => 0.5;
      check(md('cod', rnd).some(d => d.type === 524), 'cod drops cod');
      check(md('salmon', rnd).some(d => d.type === 377), 'salmon drops salmon');
      check(md('pufferfish', rnd).some(d => d.type === 379), 'pufferfish drops pufferfish');
      check(md('tropicalfish', rnd).some(d => d.type === 380), 'tropical fish drops tropical fish');
    } else check(false, 'mobDrops not exported');
  }
}

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
console.log(JSON.stringify({ checks, difficulty: getDifficulty(), status: 'PASS' }));
