/* 契约测试：苦力怕（Day14）—— node 直跑：node test/contracts/creeper.ts
 *
 * 覆盖（数值来源 2026-10-27 实抓 minecraft.wiki/w/Creeper）：
 *   1. CREEPER 常量：追击 16 / 点燃 3 格 / 引信 1.5s / 取消 7 格 / 威力 3
 *   2. creeperExplosionDamage：无甲点爆端点 简单 22.5 / 普通 43 / 困难 64.5，
 *      随距离到 7 格线性衰减到 0；和平档兜底简单档；越界档收敛；默认档随当前难度
 *   3. 掉落：mobDrops('creeper') 0–2 火药（注入 random 验端点）、抢夺 III 上限 5；
 *      IT_GUNPOWDER 是物品（isItem true / isBlockItem false）
 *   4. 经验：mobXp('creeper') = 5（敌对档），幼崽 0
 *   5. 实体：spawnMobAt('creeper') → hostile、HP 20、碰撞体 {0.6, 1.7}、模型头+四腿
 *
 * 运行方式：同 difficulty.ts —— rolldown 自打包 + 叶子桩（render/world/lighting/fx/audio/
 * input/interaction/inventory/creative/weather/crops/menus 桩，mobrules/entities/experience/blocks 全真实）。
 */
import { bundleContract, makeChecker, BANNER_RAF_CTX_DOC, SHARED_STUBS } from '../contracts_harness.ts';

const STUB_SOURCE: Record<string, string> = {
  render: SHARED_STUBS.render_cam,
  world: SHARED_STUBS.world_getchunk,
  lighting: SHARED_STUBS.lighting,
  fx: SHARED_STUBS.fx_particles,
  audio: SHARED_STUBS.audio_mob,
  input: SHARED_STUBS.input_sprint,
  interaction: SHARED_STUBS.interaction_target,
  inventory: 'export const selIdx = 0;\nexport const slots = [];\nexport function updateHotbar() {}',
  creative: SHARED_STUBS.creative_pix,
  weather: SHARED_STUBS.weather_arr,
  crops: SHARED_STUBS.crops_trample,
  menus: SHARED_STUBS.menus,
};

const M = await bundleContract('creeper', {
  entrySource: `
import * as MR from '../../src/mobrules';
import * as B from '../../src/blocks';
import { mobXp as mobXpFn } from '../../src/experience';
import { spawnMobAt as spawnMobAtFn, mobs as mobsRef } from '../../src/entities';
export const CREEPER = MR.CREEPER;
export const creeperExplosionDamage = MR.creeperExplosionDamage;
export const mobDrops = MR.mobDrops;
export const mobBody = MR.mobBody;
export const lootingProbe = MR.lootingProbe;
export const setDifficulty = MR.setDifficulty;
export const DIFF_EASY = MR.DIFF_EASY;
export const DIFF_NORMAL = MR.DIFF_NORMAL;
export const DIFF_HARD = MR.DIFF_HARD;
export const DIFF_PEACEFUL = MR.DIFF_PEACEFUL;
export const IT_GUNPOWDER = B.IT_GUNPOWDER;
export const isItem = B.isItem;
export const isBlockItem = B.isBlockItem;
export const ITEMS = B.ITEMS;
export const mobXp = mobXpFn;
export const spawnMobAt = spawnMobAtFn;
export const mobs = mobsRef;
`,
  banner: BANNER_RAF_CTX_DOC,
  inputName: 'creeper_contracts',
  transform: { typescript: { onlyRemoveTypeImports: true } },
  stub: { sources: STUB_SOURCE, match: /^(\.\/)?(render|world|lighting|fx|audio|input|interaction|inventory|creative|weather|crops|menus)$/, mode: 'leaf' },
});


const { check, checks } = makeChecker();
const rnd = () => 0; // 掉落数量下限探针

/* —— 1. CREEPER 常量 —— */
check(M.CREEPER.follow === 16 && M.CREEPER.igniteDist === 3 && M.CREEPER.fuse === 1.5
  && M.CREEPER.cancelDist === 7 && M.CREEPER.power === 3,
  'CREEPER constants: follow 16 / ignite 3 / fuse 1.5s / cancel 7 / power 3');

/* —— 2. 伤害曲线（wiki /w/Creeper：Java 无甲点爆 简单 22.5 / 普通 43 / 困难 64.5，7 格线性衰减）—— */
const D = M.creeperExplosionDamage;
check(D(0, M.DIFF_EASY) === 22.5, 'point-blank Easy = 22.5');
check(D(0, M.DIFF_NORMAL) === 43, 'point-blank Normal = 43');
check(D(0, M.DIFF_HARD) === 64.5, 'point-blank Hard = 64.5');
check(D(0, M.DIFF_PEACEFUL) === 22.5, 'Peaceful clamps to Easy endpoint (no creepers exist anyway)');
check(D(0, 9) === 64.5 && D(0, -3) === 22.5, 'out-of-range tiers clamp');
check(D(7, M.DIFF_NORMAL) === 0, 'damage reaches 0 at 7 blocks');
check(Math.abs(D(3.5, M.DIFF_NORMAL) - 21.5) < 1e-9, 'linear falloff midpoint (3.5 blocks = half on Normal)');
check(D(-1, M.DIFF_NORMAL) === 43, 'negative distance clamps to max');
check(Math.abs(D(2, M.DIFF_HARD) - 64.5 * (5 / 7)) < 1e-9, 'Hard at 2 blocks = 64.5 x 5/7');
M.setDifficulty(M.DIFF_HARD);
check(D(0) === 64.5, 'default tier follows current difficulty (Hard)');
M.setDifficulty(M.DIFF_NORMAL);
check(D(0) === 43, 'default tier follows current difficulty (Normal)');

/* —— 3. 掉落（0–2 火药；抢夺每级 +1 上限，III = 0–5）—— */
const G = M.IT_GUNPOWDER;
check(typeof G === 'number' && M.isItem(G) && !M.isBlockItem(G), 'IT_GUNPOWDER is an item, not a block item');
check(M.ITEMS[G] && M.ITEMS[G].name === '火药', 'gunpowder item def (中文名)');
const drops0 = M.mobDrops('creeper', () => 0.999, false, false, 0);
check(drops0.length === 1 && drops0[0]!.type === G && drops0[0]!.count === 2, 'creeper drops 2 gunpowder at random upper bound');
const dropsMin = M.mobDrops('creeper', () => 0, false, false, 0);
check(dropsMin.length === 0, 'creeper drops nothing at random lower bound');
const looted = M.mobDrops('creeper', () => 0.999, false, false, 3);
check(looted.length === 1 && looted[0]!.count === 5, 'Looting III raises gunpowder cap to 5');
const lootedMin = M.mobDrops('creeper', () => 0, false, false, 3);
check(lootedMin.length === 0, 'Looting III keeps 0 lower bound');
check(M.lootingProbe('creeper', 9, () => 0.999)[0]!.count === 5, 'looting clamped to III');

/* —— 4. 经验（敌对档 5 点，幼崽 0）—— */
check(M.mobXp('creeper') === 5, 'creeper kill XP = 5 (hostile tier)');
check(M.mobXp('creeper', true) === 0, 'baby XP = 0');

/* —— 5. 实体（hostile / HP 20 / 碰撞体 / 模型）—— */
M.mobs.length = 0;
const c = M.spawnMobAt(8, 8, 'creeper') as { hostile: boolean; health: number; legs: unknown[]; head: unknown };
check(!!c && c.hostile === true, 'creeper spawns as hostile');
check(c.health === 20, 'creeper HP = 20 (wiki)');
const body = M.mobBody('creeper');
check(body.w === 0.6 && body.h === 1.7, 'creeper body 0.6 x 1.7');
check(c.legs.length === 4 && !!c.head, 'creeper model: 4 legs + head');
M.mobs.length = 0;

console.log(JSON.stringify({ checks, status: 'PASS' }));
