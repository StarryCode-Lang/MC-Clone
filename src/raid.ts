/* 我的世界 — 网页版
 * 袭击系统（R6-C，D175–180；官方 /w/Raid 近似）：
 * - 不祥之兆（Bad Omen）：击杀掠夺者巡逻队长获得（等级 I–V，entities 经
 *   globalThis.__raidOnCaptainKilled 钩子回调本模块，避免 entities→raid 循环导入）；
 * - 带不祥之兆进入村庄半径（RAID.triggerRadius）触发袭击；
 * - 波次：raidWaveComposition 组成，波间休整 RAID.interWaveSeconds；全部波次清空 → 胜利；
 * - 胜利：获得村庄英雄（等级 = 不祥之兆等级、时长 40 分钟）+ 成就；失败：村庄失守（无村民）；
 * - 袭击者对 3 格内村民近战（简化压力源；官方掠夺者主要以弩攻击）；铁傀儡参战走既有
 *   GOLEM_PREY（pillager/witch/ravager 已在 prey 集合内）。
 * 第18波：袭击状态落档（SaveData.raidState；官方袭击跨存档持久化），袭击者 raider 标记
 * 随实体快照 flags bit12 持久化；村庄英雄折扣按官方 30% + 6.25%/级公式（见 mobrules.heroDiscount）。
 * 2.4：袭击是事件驱动通道（不受 2.2s 自然生成拍限制），但波次生成必须过 entities.NATURAL_MOB_CAP
 * 统一总量门，否则反复袭击可把实体数无限堆高；容量不足时本波只生成可容纳数量，容量为 0 时
 * 不推进波次（保持 'between' 重试，绝不把空波判成已清空）。
 */
import { player, isSolid } from './player';
import { dead } from './config';
import { heightAt, villageNear } from './worldgen';
import { getBlock } from './world';
import { mobs, killMob, spawnMobAt, NATURAL_MOB_CAP } from './entities';
import { addEffect, effectAmp, effectRemaining, removeEffect } from './effects';
import { showToast } from './creative';
import { sndHorn } from './audio';
import { achvRaidWin } from './achievements';
import { markSaveDirty } from './savedata';
import { RAID, heroDiscount, inRaidArea, raidWaveComposition, raidWaveCount, romanLevel } from './mobrules';

/** 袭击进行中的状态（null = 无袭击）。 */
interface RaidState {
  cx: number;                 // 村庄中心
  cz: number;
  level: number;              // 不祥之兆等级 1..5（决定波次数与强度）
  wave: number;               // 已开始的波次（0 = 尚未开始第一波）
  phase: 'fighting' | 'between';
  t: number;                  // between 阶段倒计时（秒）
}
let raid: RaidState | null = null;

/** 测试/审计钩子：当前袭击状态快照。 */
export function raidState(): RaidState | null { return raid ? { ...raid } : null; }

/** 当前村庄英雄等级（无效果 = 0；效果 amp 0 = I 级）。 */
export function currentHeroLevel(): number {
  return effectRemaining('heroVillage') > 0 ? effectAmp('heroVillage') + 1 : 0;
}
/** 当前村庄英雄交易折扣（trading 面板打开时取值；无效果 = 0）。 */
export function currentHeroDiscount(): number {
  return heroDiscount(currentHeroLevel());
}

/* —— 第18波 袭击状态落档（全局钩子；旧档无该字段 → 无袭击）—— */
export interface RaidSave { cx: number; cz: number; level: number; wave: number; phase: 'fighting' | 'between'; t: number }
export function serializeRaidState(): RaidSave | undefined {
  if (!raid) return undefined;
  return { cx: Math.round(raid.cx), cz: Math.round(raid.cz), level: raid.level, wave: raid.wave, phase: raid.phase, t: Math.round(raid.t * 100) / 100 };
}
export function restoreRaidState(obj: unknown): void {
  raid = null;
  if (!obj || typeof obj !== 'object') return;
  const o = obj as Partial<Record<keyof RaidSave, unknown>>;
  if (!Number.isFinite(o.cx) || !Number.isFinite(o.cz)) return;
  const level = Math.max(1, Math.min(RAID.maxLevel, Math.trunc(Number(o.level) || 1)));
  const wave = Math.max(0, Math.trunc(Number(o.wave) || 0));
  const phase = o.phase === 'fighting' ? 'fighting' : 'between';
  const t = Math.max(0, Math.min(3600, Number(o.t) || 0));
  raid = { cx: Math.round(Number(o.cx)), cz: Math.round(Number(o.cz)), level, wave, phase, t };
}
(globalThis as Record<string, unknown>).__raidStateSerializer = serializeRaidState;
(globalThis as Record<string, unknown>).__raidStateRestorer = restoreRaidState;

/** 击杀巡逻队长 → 不祥之兆 +1（官方 Bad Omen；已有等级则叠加，封顶 V）。 */
export function addBadOmen(): void {
  const has = effectRemaining('badOmen') > 0;
  const cur = has ? effectAmp('badOmen') : -1; // -1 = 尚无不祥之兆（amp = 等级 - 1）
  const next = Math.min(RAID.maxLevel - 1, cur + 1);
  if (next < 0) return;
  if (has) removeEffect('badOmen');
  addEffect('badOmen', RAID.badOmenSeconds, Math.max(0, next));
  showToast(`不祥之兆 ${romanLevel(Math.max(0, next) + 1)}`);
}

/** 在村庄中心环带上找一个可站立格（袭击者落点）。 */
function findSpawnSpot(cx: number, cz: number): { x: number; z: number } | null {
  for (let k = 0; k < 12; k++) {
    const a = Math.random() * Math.PI * 2, d = 8 + Math.random() * 12;
    const x = Math.round(cx + Math.cos(a) * d), z = Math.round(cz + Math.sin(a) * d);
    const h = heightAt(x, z);
    if (h > 1 && !isSolid(getBlock(x, h + 1, z)) && !isSolid(getBlock(x, h + 2, z))) return { x, z };
  }
  return null;
}

function spawnWave(): void {
  if (!raid) return;
  /* 2.4 统一总量门：袭击不经过 runNaturalSpawnTable，但同样受 NATURAL_MOB_CAP 约束。
   * 取舍（最小改动，不改状态机形状）：
   *  - 容量 0 → 不推进 wave、不进入 'fighting'，而是停在 'between' 并重置休整倒计时，
   *    下一拍重试。这样 updateRaid 的「alive === 0 → 推进/胜利」判定不会被空波误触发。
   *  - 容量不足 → wave 照常推进，只生成能容纳的数量（截断 composition 尾部：卫道士/劫掠兽
   *    等后段条目先被舍弃，保证本波仍有进攻压力，且不会因等待容量而卡死波次）。 */
  const room = NATURAL_MOB_CAP - mobs.length;
  if (room <= 0) {
    raid.phase = 'between';
    raid.t = RAID.interWaveSeconds; // 复用波间休整作为重试间隔（不新增 mobrules 常量）
    return;
  }
  raid.wave++;
  const comp = raidWaveComposition(raid.level, raid.wave);
  let roomLeft = room;
  for (const kind of comp) {
    if (roomLeft <= 0) break;
    const spot = findSpawnSpot(raid.cx, raid.cz);
    if (!spot) continue;
    const m = spawnMobAt(spot.x, spot.z, kind);
    m.raider = true; // 袭击者标记（进度统计 / 村庄失守压力）
    roomLeft--;
  }
  raid.phase = 'fighting';
  showToast(`袭击第 ${raid.wave}/${raidWaveCount(raid.level)} 波（${romanLevel(raid.level)}）`);
}

function endRaid(msg: string): void {
  raid = null;
  showToast(msg);
}

function victory(): void {
  if (!raid) return;
  // 官方 Hero of the Village：等级 = 触发袭击的不祥之兆等级，时长 40 分钟
  addEffect('heroVillage', RAID.heroSeconds, raid.level - 1);
  achvRaidWin(); // 成就（D180）：袭击胜利
  const lv = raid.level;
  endRaid(`袭击胜利！获得村庄英雄 ${romanLevel(lv)}（交易折扣）`);
}

/** 袭击者对贴身村民的近战（简化压力源；官方掠夺者用弩）。 */
function raiderVsVillager(dt: number): void {
  if (!raid) return;
  for (const m of mobs) {
    if (!m.raider || m.dying !== undefined) continue;
    m.atkCd = Math.max(0, (m.atkCd ?? 0) - dt);
    if (m.atkCd > 0) continue;
    for (const v of mobs) {
      if (v.type !== 'villager' || v.dying !== undefined) continue;
      if (Math.hypot(v.pos.x - m.pos.x, v.pos.y - m.pos.y, v.pos.z - m.pos.z) > 2.6) continue;
      m.atkCd = RAID.raiderMeleeCooldown;
      v.health -= RAID.raiderMelee;
      v.hurtT = 0.25;
      if (v.health <= 0) killMob(v);
      break;
    }
  }
}

/** 袭击主循环（main.ts 在 simulationActive 门内驱动；无袭击时仅做触发判定）。 */
export function updateRaid(dt: number): void {
  if (!raid) {
    // 触发：带不祥之兆进入村庄半径（官方：进村即触发，不祥之兆消失）
    if (effectRemaining('badOmen') > 0 && !dead) {
      const v = villageNear(player.pos.x, player.pos.z);
      if (v && Math.hypot(player.pos.x - v.x, player.pos.z - v.z) <= RAID.triggerRadius) {
        const level = effectAmp('badOmen') + 1;
        raid = { cx: v.x, cz: v.z, level, wave: 0, phase: 'between', t: 3 };
        removeEffect('badOmen'); // 官方：触发后不祥之兆消失
        markSaveDirty();
        sndHorn(); // D238 袭击号角
        showToast(`袭击开始！村庄 ${romanLevel(level)}（共 ${raidWaveCount(level)} 波）`);
      }
    }
    return;
  }
  // 失败判定：村庄失守（半径内无存活村民 → 袭击结束、无英雄；官方 Village falls）
  let villagers = 0;
  for (const m of mobs) {
    if (m.type === 'villager' && m.dying === undefined && inRaidArea(m.pos.x, m.pos.z, raid.cx, raid.cz, RAID.failRadius)) villagers++;
  }
  if (villagers === 0) { endRaid('村庄失守……袭击结束'); return; }
  // 进度：区域内存活袭击者清空 → 下一波或胜利
  let alive = 0;
  for (const m of mobs) {
    if (m.raider && m.dying === undefined && inRaidArea(m.pos.x, m.pos.z, raid.cx, raid.cz)) alive++;
  }
  if (raid.phase === 'fighting') {
    if (alive === 0) {
      if (raid.wave >= raidWaveCount(raid.level)) { victory(); return; }
      raid.phase = 'between';
      raid.t = RAID.interWaveSeconds;
    }
  } else {
    raid.t -= dt;
    if (raid.t <= 0) spawnWave();
  }
  raiderVsVillager(dt);
}

// entities.killMob（巡逻队长死亡）→ 不祥之兆（全局钩子，避免循环导入）
(globalThis as Record<string, unknown>).__raidOnCaptainKilled = addBadOmen;
// entities 村民避敌（D186）：袭击进行中且村民在村庄半径内 → 逃散警觉半径 12 格
(globalThis as Record<string, unknown>).__raidNearVillage = (x: number, z: number): boolean =>
  raid !== null && inRaidArea(x, z, raid.cx, raid.cz, RAID.triggerRadius);
