/* 我的世界 — 网页版
 * 生存系统（伤害 / 死亡 / 血量饥饿氧气 HUD / 调试）
 * Day10：难度分级 —— 官方各档饥饿地板与和平档回满（difficultySurvivalTick，见下方注释）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { EYE, SEED, T, _setDead, _setFallDist, _setHurtT, creative, dayCount, dayTime, dead, flying, lang, shieldBlockT, shieldBlocking } from './config';
import { IT_TOTEM, nameOf } from './blocks';
import { biomeAt } from './worldgen';
import { chunks } from './world';
import { weather } from './weather';
import { SPAWN, keys, player, respawnPos } from './player';
import { gameRules } from './config';
import { getLightRaw } from './lighting'; // D122 F3 光照显示（lighting 不依赖 survival，无环）
import { makePixIcon, showToast } from './creative';
import { selIdx, slots, updateHotbar } from './inventory';
import { burst, spawnDrop } from './fx';
import { _setMouseL, _setMouseR, lockPointer, releaseGameInput } from './input';
import { target } from './interaction';
import { playNoise, playTone, sndHurt } from './audio';
import { markSaveDirty } from './savedata';
import { absorbDamage, addEffect, effectAmp, effectRemaining, effectSummary, activeEffects } from './effects';
import { armorApplies, armorPoints, armorSlots, damageAfterArmor, enchantProtectionMultiplier, wearArmor } from './armor';
import { ENCH_UNBREAKING, ENCH_VANISHING, enchLevelOf, unbreakingSave } from './enchants';
import { levelFromXp, resetXp, xpDeathDrop, xpTotal } from './experience';
import { bumpStat } from './stats';
import { achvShieldBlock } from './achievements';
import { spawnOrbs } from './orbs';
import { DIFF_HARD, DIFF_PEACEFUL, difficulty } from './mobrules';

// R7-B D202：Instant Damage 经钩子走正常伤害链（护甲减伤 / 死亡结算），避免 effects→survival 循环导入
(globalThis as Record<string, unknown>).__instantDamageApply = (n: number) => damage(n, 'causeMagic');


let bubbleT = 1; // D145 水下呼出气泡计时

/* ============================================================
   生存状态：伤害 / 死亡 / 重生
============================================================ */
export function bubbleTick(dt: number): void {
  bubbleT -= dt;
  if (bubbleT > 0) return;
  bubbleT = 1.6 + Math.random() * 1.2;
  if (!player.headInWater || creative || dead) return;
  burst(player.pos.x + (Math.random() - 0.5) * 0.3, player.pos.y + EYE + 0.15, player.pos.z + (Math.random() - 0.5) * 0.3, 0xbfe8f8);
}
export function damage(n: number, cause: string) {
  if (creative || dead || n <= 0) return;
  // —— 盾牌格挡（D63：官方 Shield）——近战与弹射物全额格挡（伤害与击退都不生效）；
  // 举盾 0.25s 起手延迟内不生效；只有 ≥3 点伤害才磨耐久，消耗 = 攻击力向上取整（ceil），
  // 受耐久附魔 1/(等级+1) 概率保护。火焰/爆炸/摔落/溺水/饥饿/闪电不格挡（官方 Java 可挡爆炸，
  // 本项目不区分，边界见 alignment）。
  if (shieldBlocking && shieldBlockT >= 0.25 && (cause === 'causeZombie' || cause === 'causeArrow')) {
    const s = slots[selIdx];
    if (s && s.dur !== undefined) {
      if (n >= 3 && !unbreakingSave(enchLevelOf(s, ENCH_UNBREAKING))) s.dur -= Math.ceil(n);
      if (s.dur <= 0) {
        slots[selIdx] = null;
        updateHotbar();
        playNoise(0.12, 'highpass', 2000, 0.12);
      }
      markSaveDirty();
    }
    playNoise(0.08, 'bandpass', 1500, 0.1); // 格挡木响
    bumpStat('shieldBlocks');
    achvShieldBlock();
    return;
  }
  // 护甲（官方 Armor）：按「受到的伤害」先扣耐久（每 4 点 1 点，最低 1），再按护甲点数与韧性减免。
  // 溺水与饥饿不被护甲减免，也不消耗耐久。
  if (armorApplies(cause) && armorPoints() > 0) {
    const broken = wearArmor(n);
    // 护甲点数减伤 × 保护附魔减伤（官方两套独立计算，结果相乘）
    n = Math.max(0.5, Math.round(damageAfterArmor(n) * enchantProtectionMultiplier(cause) * 2) / 2); // 半颗心（1 点）粒度
    if (broken.length) {
      updateHeldArmorVisuals();
      playNoise(0.12, 'highpass', 1800, 0.1);
    }
    markSaveDirty();
  }
  // 抗火（官方 Fire Resistance：火焰类伤害免疫；D107 附魔金苹果。本项目火焰类 = 岩浆）
  if (effectRemaining('fireres') > 0 && cause === 'causeLava') return;
  // 抗性（官方 Resistance：每级 −20% 伤害；D107 附魔金苹果）
  if (effectRemaining('resistance') > 0) n *= 1 - 0.2 * (effectAmp('resistance') + 1);
  n = absorbDamage(n); // 伤害吸收（官方：先扣吸收点数，再扣生命值）
  if (n <= 0) return;
  player.health = Math.max(0, player.health - n);
  markSaveDirty();
  _setHurtT(0.4);
  const hf = document.getElementById('hurtFlash');
  if (hf) {
    hf.style.opacity = '0.55';
    setTimeout(() => { hf.style.opacity = '0'; }, 130);
  }
  sndHurt();
  if (player.health <= 0) {
    // R19（D558）不死图腾：致命伤害时优先消耗图腾，只有没有图腾才真正死亡
    if (!tryTotem()) die(cause);
  }
}

/** 不死图腾（官方 Totem of Undying）：致命伤害时消耗 1 枚 → 生命恢复到 1 点（半颗心），
 *  并获得 再生 II 45s / 伤害吸收 II 5s / 抗火 40s；粒子 + 音效。
 *  官方要求手持（主手或副手）；本项目无副手槽，放宽为「快捷栏任意格持有」（边界见 alignment）。
 *  返回是否触发。 */
function tryTotem(): boolean {
  let idx = -1;
  for (let i = 0; i < 9; i++) {
    const st = slots[i];
    if (st && st.type === IT_TOTEM) { idx = i; break; }
  }
  if (idx < 0) return false;
  const st = slots[idx]!;
  if (st.count > 1) st.count--;
  else slots[idx] = null;
  player.health = 1;
  addEffect('regeneration', 45, 1);
  addEffect('absorption', 5, 1);
  addEffect('fireres', 40, 0);
  for (let i = 0; i < 3; i++) {
    burst(player.pos.x + (Math.random() - 0.5) * 0.8, player.pos.y + 0.6 + Math.random() * 0.8,
      player.pos.z + (Math.random() - 0.5) * 0.8, 0xf2c53d);
    burst(player.pos.x + (Math.random() - 0.5) * 0.8, player.pos.y + 0.4 + Math.random() * 0.8,
      player.pos.z + (Math.random() - 0.5) * 0.8, 0x3fd8a0);
  }
  playTone(880, 0.35, 'triangle', 0.12, 240);
  playTone(1320, 0.3, 'triangle', 0.09, 200);
  updateHotbar();
  markSaveDirty();
  showToast(T('totemSaved'));
  return true;
}
/* 护甲碎掉后要刷新第三人称外观与 HUD（避免 survival → inventory 的顶层循环依赖，
   由 main.ts 在装配阶段注入实现）。 */
let updateHeldArmorVisuals: () => void = () => { };
export function setArmorVisualsRefresher(fn: () => void) { updateHeldArmorVisuals = fn; }
function die(cause: string) {
  _setDead(true);
  bumpStat('deaths'); // 统计（D41）
  // 官方 Experience：死亡掉落 7×等级（上限 100）的经验球，其余全部消失。
  // Day5：先在死亡位置按官方拆分生成经验球，再清空累计经验（球为内存态，不写存档）。
  const drop = xpDeathDrop(levelFromXp(xpTotal));
  if (drop > 0) spawnOrbs(player.pos.x, player.pos.y + 0.5, player.pos.z, drop);
  resetXp();
  // 官方 keepInventory 默认 false = 死亡掉落全部物品（本项目默认 true 保持既有零回归；/gamerule 切换）
  if (!gameRules.keepInventory) {
    // R12-E 官方 Curse of Vanishing：死亡时该物品直接销毁（不掉落；keepInventory 下不触发——物品未被移出）
    for (let i = 0; i < 9; i++) {
      const st = slots[i];
      if (st && enchLevelOf(st, ENCH_VANISHING) > 0) { slots[i] = null; continue; } // 消失：不掉落
      if (st) { for (let k = 0; k < st.count; k++) spawnDrop(player.pos.x, player.pos.y + 0.8, player.pos.z, st.type); slots[i] = null; }
    }
    for (let si = 0; si < armorSlots.length; si++) {
      const as = armorSlots[si];
      if (as && enchLevelOf(as, ENCH_VANISHING) > 0) { armorSlots[si] = null; continue; }
      if (as) { spawnDrop(player.pos.x, player.pos.y + 0.8, player.pos.z, as.type); armorSlots[si] = null; }
    }
    updateHotbar();
    updateHeldArmorVisuals();
    showToast(T('deathDropped'));
  }
  releaseGameInput(false);
  _setMouseR(false); _setMouseL(false);
  for (const k in keys) keys[k] = false;
  const deathCause = document.getElementById('deathCause');
  const deathScreen = document.getElementById('deathScreen');
  if (deathCause) deathCause.textContent = T('causeFmt').replace('{0}', T(cause || ''));
  if (deathScreen) deathScreen.style.display = 'flex';
  playTone(200, 0.7, 'sawtooth', 0.12, 55);
}
function respawn() {
  const rp = respawnPos; // 睡床设置的重生点优先，否则回出生点
  if (rp) player.pos.set(rp.x, rp.y + 0.02, rp.z);
  else player.pos.set(SPAWN.x, SPAWN.y + 0.02, SPAWN.z);
  player.vel.set(0, 0, 0);
  player.health = 20; player.hunger = 20; player.saturation = 5; player.air = 10; // 官方 Hunger：重生后饥饿 20 / 饱和度 5
  markSaveDirty();
  _setFallDist(0); _setDead(false);
  const deathScreen = document.getElementById('deathScreen');
  if (deathScreen) deathScreen.style.display = 'none';
  lockPointer();
}
document.getElementById('btnRespawn')?.addEventListener('click', respawn);

/* ============================================================
   难度分级（Day10）：官方各档饥饿地板与和平档回血
   minecraft.wiki/w/Hunger（2026-10 实抓）："The hunger value does not drain on Peaceful
   difficulty, and always remains at the maximum value of 20"；饿死止于 10/1/0 HP
   （简单/普通/困难，/w/Difficulty 同表）。地板实现为「饥饿值下限」：消耗（player.drainFood）
   照旧每帧发生，本 tick 再把饥饿值抬回地板 —— 简单/普通因此永不进入 player.ts 的饿死分支；
   困难可降到 0，且在生命 ≤ 2 后由本 tick 补上官方「饿死可致死」的行为
   （player.ts 的饿死只在 health > 2 时扣血，两段区间互斥，计时不会叠加）。
============================================================ */
/** 官方各档饥饿地板：和平恒满 20 / 简单 10 / 普通 1 / 困难 0（可饿死）。 */
export const HUNGER_FLOOR: readonly number[] = [20, 10, 1, 0];
let hardStarveT = 0; // 困难档饿死补刀计时（player.ts 的饿死在 health > 2 时驱动，≤ 2 段归这里）
/** 难度生存 tick：每帧由 updateStatusUI 驱动（dt 由调用方测量；契约测试直接注入精确 dt）。
 *  和平档：饥饿值立刻回满 20、饱和度抬回 ≥ 5（官方 "always remains at the maximum"）——
 *  既有回复路径（饥饿 20 且饱和度 > 0 → 每 0.5s 回 1 HP）由此获得官方和平档的快速回血，
 *  不另起计时器，避免与 player.ts 双重回血。 */
export function difficultySurvivalTick(dt: number) {
  if (creative || dead) return;
  const floor = HUNGER_FLOOR[difficulty] ?? 1;
  if (player.hunger < floor) {
    player.hunger = floor;
    if (difficulty === DIFF_PEACEFUL) player.saturation = Math.max(player.saturation, 5);
    markSaveDirty();
  }
  if (difficulty === DIFF_HARD && player.hunger <= 0 && player.health > 0 && player.health <= 2) {
    hardStarveT += dt;
    if (hardStarveT > 4) { hardStarveT = 0; damage(1, 'causeStarve'); }
  } else hardStarveT = 0;
}

/* ============================================================
   生存 HUD：血量 / 饥饿 / 氧气（像素图标）
============================================================ */

// —— 解耦 re-export：既有导入路径（'./survival'）保持不变 ——
export { updateStatusUI, updateDebug, debugEl, waterOverlayEl } from './survival_hud';
