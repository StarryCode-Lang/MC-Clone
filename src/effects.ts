/* 我的世界 — 网页版
 * 状态效果（官方 Effect 子集：中毒 / 再生 / 伤害吸收 / 饥饿）
 *
 * 数值口径（Java 版，普通难度）：
 * - 中毒 Poison：每 25 tick（1.25s）扣 1 点血，**不会致死**（最低留 1 点）；等级每 +1 间隔减半。
 * - 再生 Regeneration：每 50 tick（2.5s）回 1 点血；等级每 +1 间隔减半。
 * - 伤害吸收 Absorption：吸收点数 = 4 × 等级，受伤时先扣吸收再扣血，到期归零。
 * - 饥饿 Hunger：每 tick 增加 exhaustion 0.005 × 等级 → 每秒 0.1 点 exhaustion，
 *   4 点 exhaustion 折 1 点饥饿值，因此每秒约 0.025 点饥饿（第17波起走 addExhaustion 官方通道）。
 *
 * 边界：没有 HUD 图标与粒子，只在调试行显示；未实现抗性/跳跃提升/速度等其余效果，
 * 也没有牛奶清除与药水来源。效果随存档持久化（[id, amp, 剩余秒]；吸收点数不单独存，重载按等级恢复满额）。
 */
import { creative, dead } from './config';
import { addExhaustion, player } from './player';
import { EXHAUSTION_PER_FOOD } from './rules/exhaustion_rules';
import { deserializeEffects, markSaveDirty, serializeEffects } from './savedata';
import { absorptionFor, hungerDrainPerSecond, poisonInterval, regenInterval, weaknessMeleePenalty, slownessFactor, jumpBoostMultiplier, hasteMiningMultiplier, miningFatigueMultiplier, saturationRestore, healthBoostBonus, effectiveHasteAmp, webSpeedFactor, luckFishingBonus, WEAVING_WEB_SPEED_FACTOR } from './rules/effect_rules';

/* 纯数值规则在 effect_rules.ts（node 契约测试可直接加载，不拉 DOM 链）；此处原样重导出，
   既有 `from './effects'` 的调用方（survival / player / autotest / 契约桩）零改动。 */
export { absorptionFor, hungerDrainPerSecond, poisonInterval, regenInterval, weaknessMeleePenalty, slownessFactor, jumpBoostMultiplier, hasteMiningMultiplier, miningFatigueMultiplier,
  saturationRestore, healthBoostBonus, effectiveHasteAmp, webSpeedFactor, luckFishingBonus, WEAVING_WEB_SPEED_FACTOR };

export interface ActiveEffect { id: string; t: number; amp: number }

export const activeEffects: ActiveEffect[] = [];
/** 伤害吸收剩余点数（受伤先扣这里）。 */
let absorption = 0;
/** 每个效果的下一次结算计时（秒）。 */
const tickT: Record<string, number> = {};


export function addEffect(id: string, seconds: number, amp = 0) {
  // 瞬时效果（官方 Instant Health：I = 4 点，随 amp 每级 +4）不进活动列表
  if (id === 'heal') {
    if (!creative && !dead) player.health = Math.min(maxHealth(), player.health + 4 * (1 + Math.max(0, amp)));
    return;
  }
  // 饱和（第6波官方 Saturation）：瞬时 +1 饥饿 +2 饱和度/级（不进活动列表；饱食上限由 applyFood 同型钳制）
  if (id === 'saturation') {
    if (!creative && !dead) {
      const r = saturationRestore(amp);
      player.hunger = Math.min(20, player.hunger + r.hunger);
      player.saturation = Math.min(player.hunger, player.saturation + r.saturation);
    }
    return;
  }
  // D202 官方 Instant Damage（I = 6 / II = 12）：经 survival 钩子走正常伤害链（护甲/死亡）
  if (id === 'instantDamage') {
    const cb = (globalThis as Record<string, unknown>).__instantDamageApply as ((n: number) => void) | undefined;
    if (cb && !creative && !dead) cb(6 * (1 + Math.max(0, amp)));
    return;
  }
  if (!(seconds > 0)) return;
  const cur = activeEffects.find(e => e.id === id);
  if (cur) {
    // 官方：同效果取更长的剩余时间与更高的等级
    cur.t = Math.max(cur.t, seconds);
    cur.amp = Math.max(cur.amp, amp);
  } else {
    activeEffects.push({ id, t: seconds, amp });
    tickT[id] = 0;
    reindexEffects();
  }
  if (id === 'absorption') absorption = Math.max(absorption, absorptionFor(amp));
  markSaveDirty(); // 效果增删要落档（重载不再清空）
}

/** 移除单个效果（D175 袭击：触发后不祥之兆消失）。不存在时静默。 */
export function removeEffect(id: string) {
  const i = activeEffects.findIndex(e => e.id === id);
  if (i >= 0) { activeEffects.splice(i, 1); reindexEffects(); }
  if (id === 'absorption') absorption = 0; // 吸收效果移除后点数一并归零，避免残留护盾继续挡伤害
  if (id === 'healthBoost') player.health = Math.min(player.health, maxHealth()); // 第6波：生命上限回落
  markSaveDirty();
}

export function clearEffects() {
  activeEffects.length = 0;
  reindexEffects();
  absorption = 0;
  for (const k in tickT) delete tickT[k];
  player.health = Math.min(player.health, maxHealth()); // 生命提升被清除后钳制当前生命
}

/** 第6波生命提升（官方 Health Boost）：最大生命 20 + 4×等级；无该效果时 20。
 *  消费端：heal/再生/提示心数以外的全部回血点统一用本值钳制（HUD 仍绘制 10 颗心 = 20 点，
 *  超出部分不额外显示——边界见 alignment 第6波行）。 */
export function maxHealth(): number {
  const e = activeEffects.find(x => x.id === 'healthBoost');
  return 20 + (e ? healthBoostBonus(e.amp) : 0);
}

/* 效果查询：activeEffects 线性扫描 + 每次调用新建闭包（主循环每帧 5 次 +
   每个物理步 ~10 次 + 每个生物若干次 → 每帧数十个短命闭包）。
   改为模块级 Map 索引 + 直接 get（O(1)、零分配）。 */
const effectIndex = new Map<string, ActiveEffect>();
function reindexEffects(): void {
  effectIndex.clear();
  for (const e of activeEffects) effectIndex.set(e.id, e);
}
export function effectRemaining(id: string) {
  return effectIndex.get(id)?.t ?? 0;
}
export function effectAmp(id: string) {
  return effectIndex.get(id)?.amp ?? 0;
}
export function absorptionPoints() { return absorption; }

/** 受伤前的吸收结算：返回剩余应扣的生命值。 */
export function absorbDamage(n: number) {
  if (absorption <= 0 || n <= 0) return n;
  const used = Math.min(absorption, n);
  absorption -= used;
  if (absorption <= 0) {
    absorption = 0;
    const i = activeEffects.findIndex(e => e.id === 'absorption');
    if (i >= 0) { activeEffects.splice(i, 1); reindexEffects(); }
  }
  return n - used;
}

export function updateEffects(dt: number) {
  if (dt <= 0) return;
  if (creative || dead) return;
  for (let i = activeEffects.length - 1; i >= 0; i--) {
    const e = activeEffects[i];
    e.t -= dt;
    if (e.t <= 0) {
      if (e.id === 'absorption') absorption = 0;
      activeEffects.splice(i, 1);
      reindexEffects();
      delete tickT[e.id];
      if (e.id === 'healthBoost') player.health = Math.min(player.health, maxHealth()); // 上限回落钳制
      markSaveDirty();
      continue;
    }
    if (e.id === 'poison') {
      tickT.poison = (tickT.poison ?? 0) - dt;
      if (tickT.poison <= 0) {
        tickT.poison = poisonInterval(e.amp);
        // 官方：中毒不会致死，最低留 1 点血
        if (player.health > 1) player.health = Math.max(1, player.health - 1);
      }
    } else if (e.id === 'wither') {
      // R34 凋灵 II 近似：每秒扣 0.5+0.5×amp 血、最低留 1（官方凋灵可致死——走保守不死边界）
      tickT.wither = (tickT.wither ?? 0) - dt;
      if (tickT.wither <= 0) {
        tickT.wither = 1;
        if (player.health > 1) player.health = Math.max(1, player.health - (0.5 * e.amp + 0.5));
      }
    } else if (e.id === 'regeneration') {
      tickT.regeneration = (tickT.regeneration ?? 0) - dt;
      if (tickT.regeneration <= 0) {
        tickT.regeneration = regenInterval(e.amp);
        const maxHp = maxHealth();
        if (player.health < maxHp) player.health = Math.min(maxHp, player.health + 1);
      }
    } else if (e.id === 'hunger') {
      // 第17波：饥饿效果走官方 exhaustion 通道（0.005/tick/级 → 每秒 0.1×等级 exhaustion，
      // 4 点折 1 点饥饿；hungerDrainPerSecond 的“食物点/秒”口径经 ×4 转 exhaustion）
      addExhaustion(hungerDrainPerSecond(e.amp) * dt * EXHAUSTION_PER_FOOD);
    }
  }
}

/** 调试/HUD 用的紧凑描述（无效果时返回空串）。 */
export function effectSummary() {
  return activeEffects.map(e => `${e.id}${e.amp > 0 ? ' ' + (e.amp + 1) : ''} ${e.t.toFixed(0)}s`).join(', ');
}

/* —— 存档序列化 / 恢复（save.ts 经全局钩子调用，避免循环导入；与 furnace.ts 同一模式）—— */
globalThis.__effectsSerializer = () => serializeEffects(activeEffects);
globalThis.__effectsRestorer = (arr: unknown) => {
  clearEffects();
  for (const e of deserializeEffects(arr)) addEffect(e.id, e.t, e.amp);
};
