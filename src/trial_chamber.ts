/* 我的世界 — 网页版 · 第19波（R92）
 * 试炼密室运行时（官方 /w/Trial_Spawner /w/Vault /w/Trial_Key 的项目口径近似）：
 *  - 试炼刷怪笼：玩家水平 16 格内且关态 → 切激活态并立刻开第 1 波；每波 3 只（僵尸/骷髅/蜘蛛
 *    按 (x,y,z,wave) 确定性哈希三选一，禁 Math.random），在周围 3-6 格地面生成（spawnMobAt）；
 *    本波 3 只全灭（或 40s 超时）→ 下一波；3 波结束 → 切回关态 + 必掉试炼钥匙 1 + 绿宝石 1-3，
 *    进入 60s 冷却（冷却期不再激活）。
 *  - 宝库：VAULT + 手持试炼钥匙 → VAULT_OPEN + 喷出战利品；钥匙消耗由调用方扣（本函数只开锁）。
 *    已开状态即方块 ID 本身（VAULT_OPEN），重复调用返回 false。
 *  - 0.5s 拍推进登记表，每拍预算 ≤8 个试炼笼；不扫区块（按坐标惰性读方块，区块卸载无需注销）。
 *  - 掉落走 __mcSpawnDrop 全局钩子（fx.spawnDrop 的接线点——trial_chamber → fx 会成环并拖入
 *    渲染/WebGPU；契约测试直接装计数钩子）。
 */
import {
  AIR, IT_DIAMOND, IT_EMERALD, IT_IRON_INGOT, IT_TRIAL_KEY,
  TRIAL_SPAWNER, TRIAL_SPAWNER_ACTIVE, VAULT, VAULT_OPEN,
} from './blocks';
import { SEED, dead, gameRules } from './config';
import { mobs, spawnMobAt } from './entities';
import type { Mob } from './entities';
import { hash2 } from './noise';
import { isSolid, player } from './player';
import { registerTrialSpawner, trialSpawnerArray, unregisterTrialSpawner } from './spawner_registry';
import { getBlock, setBlock } from './world';

/** 激活距离（水平）/ 波次总数 / 每波只数 / 本波超时秒数 / 结束冷却秒数。 */
export const TRIAL_RANGE = 16;
export const TRIAL_WAVES = 3;
export const TRIAL_WAVE_MOBS = 3;
export const TRIAL_WAVE_TIMEOUT = 40;
export const TRIAL_COOLDOWN = 60;
/** 每拍最多推进的试炼笼数（与既有刷怪笼同型预算，登记表规模有界）。 */
export const TRIAL_CELL_BUDGET = 8;
const TRIAL_TICK = 0.5;
/** 波次生物池（官方试炼刷怪笼普通难度三型；按哈希三选一）。 */
const TRIAL_MOB_POOL: readonly string[] = ['zombie', 'skeleton', 'spider'];

/** 运行时登记表：方块 ID 即开关态，这里只缓存波次推进所需状态（不落档）。 */
interface TrialRuntime {
  x: number;
  y: number;
  z: number;
  /** 当前波次序号（1..TRIAL_WAVES；0 = 已激活尚未开波）。 */
  wave: number;
  active: boolean;
  /** 本波已进行秒数（超时用）。 */
  timer: number;
  /** 距可再次激活的剩余秒数（0 = 可用）。 */
  cd: number;
  /** 本波存活实体引用（与 mobs 求交即为剩余只数）。 */
  alive: Mob[];
}

const cells = new Map<string, TrialRuntime>();
let trialAcc = 0;
let trialCursor = 0;

/** 诊断计数：waves = 已开启波次数，opened = 已开锁宝库数（只增不减，供测试/调试面板）。 */
export const trialStats = { waves: 0, opened: 0 };

const keyOf = (x: number, y: number, z: number): string => x + ',' + y + ',' + z;

/* —— 掉落出口 ————————————————————————————————————————————————
 * 生产接线：fx.ts 在模块初始化时 globalThis.__mcSpawnDrop = spawnDrop（本次不修改 fx，
 * 由集成方在该处一行接入）；未接线时静默丢弃（无 DOM 的契约/无头路径不需要渲染掉落物）。 */
export type TrialDropSink = (x: number, y: number, z: number, type: number, count: number) => void;
let dropSink: TrialDropSink | null = null;
/** 直接注册掉落出口（优先于全局钩子；传 null 撤销）。 */
export function registerTrialDropSink(fn: TrialDropSink | null): void { dropSink = fn; }
function emitDrop(x: number, y: number, z: number, type: number, count: number): void {
  if (dropSink) { dropSink(x, y, z, type, count); return; }
  const hook = (globalThis as Record<string, unknown>).__mcSpawnDrop as TrialDropSink | undefined;
  if (hook) hook(x, y, z, type, count);
}

/** 试炼刷怪笼节拍（由集成方在实体/世界更新处每帧调用；内部 0.5s 门控）。 */
export function updateTrialSpawners(dt: number): void {
  trialAcc += dt;
  if (trialAcc < TRIAL_TICK) return;
  trialAcc = 0;
  const list = trialSpawnerArray();
  if (list.length === 0) return;
  const canSpawn = gameRules.doMobSpawning && !dead;
  const px = player.pos.x, pz = player.pos.z;
  const budget = Math.min(TRIAL_CELL_BUDGET, list.length);
  for (let n = 0; n < budget; n++) {
    const site = list[trialCursor % list.length]!;
    trialCursor = (trialCursor + 1) % Math.max(1, list.length);
    const key = keyOf(site.x, site.y, site.z);
    const block = getBlock(site.x, site.y, site.z);
    if (block !== TRIAL_SPAWNER && block !== TRIAL_SPAWNER_ACTIVE) {
      // 方块被破坏/替换：注销登记 + 丢弃运行时状态（惰性清理，无区块卸载钩子）
      cells.delete(key);
      unregisterTrialSpawner(site.x, site.y, site.z);
      continue;
    }
    let st = cells.get(key);
    if (!st) {
      st = { x: site.x, y: site.y, z: site.z, wave: 0, active: block === TRIAL_SPAWNER_ACTIVE, timer: 0, cd: 0, alive: [] };
      cells.set(key, st);
    }
    if (st.cd > 0) { st.cd = Math.max(0, st.cd - TRIAL_TICK); continue; }
    if (!canSpawn) continue; // 和平难度 / 死亡：不激活也不推进（已激活的笼保持原态）
    if (!st.active) {
      const d = Math.hypot(px - (site.x + 0.5), pz - (site.z + 0.5));
      if (d > TRIAL_RANGE) continue;
      setBlock(site.x, site.y, site.z, TRIAL_SPAWNER_ACTIVE);
      st.active = true;
      st.wave = 0;
      st.timer = 0;
      st.alive = [];
      startWave(st); // 立刻开波
      continue;
    }
    st.timer += TRIAL_TICK;
    st.alive = st.alive.filter((m) => mobs.indexOf(m) >= 0);
    // 全灭（给 1s 落地缓冲，避免「生成失败 → 同拍连锁空波」）或整波 40s 超时 → 下一波
    if ((st.alive.length === 0 && st.timer >= 1) || st.timer >= TRIAL_WAVE_TIMEOUT) {
      if (st.wave >= TRIAL_WAVES) finishTrial(st);
      else startWave(st);
    }
  }
}

/** 开一波：按 (x,y,z,wave) 确定性三选一型，周围 3-6 格地面各生成 1 只。 */
function startWave(st: TrialRuntime): void {
  st.wave++;
  st.timer = 0;
  st.alive = [];
  for (let i = 0; i < TRIAL_WAVE_MOBS; i++) {
    const m = spawnWaveMob(st, i);
    if (m) st.alive.push(m);
  }
  trialStats.waves++;
}

function spawnWaveMob(st: TrialRuntime, i: number): Mob | null {
  const pick = hash2(st.x + st.wave * 131 + i * 17, st.z - st.wave * 97 - i * 23, SEED ^ 0x7e11);
  const type = TRIAL_MOB_POOL[Math.min(TRIAL_MOB_POOL.length - 1, Math.floor(pick * TRIAL_MOB_POOL.length))]!;
  for (let k = 0; k < 6; k++) {
    const ang = hash2(st.x + i * 57 + k * 11, st.z - i * 31 + k * 7, SEED ^ 0x7e12) * Math.PI * 2;
    const rad = 3 + hash2(st.x - i * 13 - k * 5, st.z + i * 29 + k * 3, SEED ^ 0x7e13) * 3; // 3-6 格
    const x = Math.round(st.x + Math.cos(ang) * rad);
    const z = Math.round(st.z + Math.sin(ang) * rad);
    const gy = groundAt(x, z, st.y);
    if (gy === null) continue;
    const m = spawnMobAt(x, z, type, { x: st.x, z: st.z });
    m.pos.set(x + 0.5, gy, z + 0.5); // spawnMobAt 按地表高度落位；试炼密室在地下，改到笼体同层地面
    m.group.position.copy(m.pos);
    return m;
  }
  return null;
}

/** 在笼体同层 ±2 内找可站立格（脚下实心、本格与头顶空气）。 */
function groundAt(x: number, z: number, cy: number): number | null {
  for (const dy of [0, 1, -1, 2, -2]) {
    const y = cy + dy;
    if (getBlock(x, y, z) !== AIR || getBlock(x, y + 1, z) !== AIR) continue;
    if (!isSolid(getBlock(x, y - 1, z))) continue;
    return y;
  }
  return null;
}

/** 3 波完成：切回关态、必掉试炼钥匙 1 + 绿宝石 1-3、进入 60s 冷却。 */
function finishTrial(st: TrialRuntime): void {
  setBlock(st.x, st.y, st.z, TRIAL_SPAWNER);
  st.active = false;
  st.wave = 0;
  st.timer = 0;
  st.alive = [];
  st.cd = TRIAL_COOLDOWN;
  const dx = st.x + 0.5, dy = st.y + 0.6, dz = st.z + 0.5;
  emitDrop(dx, dy, dz, IT_TRIAL_KEY, 1); // 官方：试炼刷怪笼至少 1 把钥匙
  const n = 1 + Math.floor(hash2(st.x, st.z, SEED ^ 0x7e30) * 3); // 1-3 绿宝石
  emitDrop(dx, dy, dz, IT_EMERALD, n);
}

/** 宝库开锁：VAULT + 手持试炼钥匙 → VAULT_OPEN + 战利品。已开（VAULT_OPEN）/ 非钥匙 → false。 */
export function tryOpenVault(x: number, y: number, z: number, heldType: number): boolean {
  if (heldType !== IT_TRIAL_KEY) return false;
  if (getBlock(x, y, z) !== VAULT) return false;
  setBlock(x, y, z, VAULT_OPEN);
  const dx = x + 0.5, dy = y + 0.6, dz = z + 0.5;
  const emerald = 2 + Math.floor(hash2(x + 7, z + 11, SEED ^ 0x7e21) * 3);  // 2-4
  const iron = 2 + Math.floor(hash2(x - 13, z + 29, SEED ^ 0x7e22) * 2);     // 2-3
  emitDrop(dx, dy, dz, IT_EMERALD, emerald);
  emitDrop(dx, dy, dz, IT_DIAMOND, 1);
  emitDrop(dx, dy, dz, IT_IRON_INGOT, iron);
  trialStats.opened++;
  return true;
}

/* 世界生成盖章放在依赖更薄的 trial_site.ts（零 three/DOM，供 extworldgen 安全引入）；
 * 这里保留同名重导出，契约/调用方无需改 import。 */
export { stampTrialSite } from './trial_site';

/** 诊断/契约：查询某坐标试炼笼运行时状态（未登记返回 undefined；副本，调用方不可改内部表）。 */
export function trialSpawnerState(x: number, y: number, z: number):
  { wave: number; active: boolean; timer: number; cd: number; alive: number } | undefined {
  const st = cells.get(keyOf(x, y, z));
  if (!st) return undefined;
  return { wave: st.wave, active: st.active, timer: st.timer, cd: st.cd, alive: st.alive.length };
}

/** 测试隔离：清空运行时登记表与节拍累加器（不动 spawner_registry 的坐标表）。 */
export function resetTrialChamberRuntime(): void {
  cells.clear();
  trialAcc = 0;
  trialCursor = 0;
  trialStats.waves = 0;
  trialStats.opened = 0;
}
