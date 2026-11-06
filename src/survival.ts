/* 我的世界 — 网页版
 * 生存系统（伤害 / 死亡 / 血量饥饿氧气 HUD / 调试）
 * Day10：难度分级 —— 官方各档饥饿地板与和平档回满（difficultySurvivalTick，见下方注释）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { EYE, SEED, T, _setDead, _setFallDist, _setHurtT, creative, dayCount, dayTime, dead, flying, lang, shieldBlockT, shieldBlocking } from './config';
import { nameOf } from './blocks';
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
import { absorbDamage, effectAmp, effectRemaining, effectSummary, activeEffects } from './effects';
import { armorApplies, armorPoints, armorSlots, damageAfterArmor, enchantProtectionMultiplier, wearArmor } from './armor';
import { ENCH_UNBREAKING, enchLevelOf, unbreakingSave } from './enchants';
import { levelFromXp, resetXp, xpDeathDrop, xpTotal } from './experience';
import { bumpStat } from './stats';
import { achvShieldBlock } from './achievements';
import { spawnOrbs } from './orbs';
import { DIFF_HARD, DIFF_PEACEFUL, difficulty } from './mobrules';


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
  if (player.health <= 0) die(cause);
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
    for (let i = 0; i < 9; i++) {
      const st = slots[i];
      if (st) { for (let k = 0; k < st.count; k++) spawnDrop(player.pos.x, player.pos.y + 0.8, player.pos.z, st.type); slots[i] = null; }
    }
    for (let si = 0; si < armorSlots.length; si++) {
      const as = armorSlots[si];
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

const HEART_MAP = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];
const FOOD_MAP = ['...MMMM', '..MMMMM', '..MMMM.', '.BMMM..', 'BB.....', 'B......'];
const BUBBLE_MAP = ['.XXX.', 'XWXXX', 'XXXXX', 'XXXXX', '.XXX.'];
/* 护甲条图标（官方 HUD：盔甲胸形，10 个图标 = 20 点，每图标 2 点）。 */
const ARMOR_MAP = ['.XX..XX.', 'XXXXXXXX', 'XXXXXXXX', 'XXXXXXXX', '.XXXXXX.', '..XXXX..'];
/* 状态效果图标（D86：官方 HUD 效果图标简化——6×6 像素符 + 剩余秒数；绘制在效果条，见 updateStatusUI）。 */
const EFFECT_SPRITES: Record<string, { map: string[]; col: string }> = {
  poison: { map: ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..'], col: '#4e9331' },
  regeneration: { map: ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'], col: '#cd5cab' },
  speed: { map: ['...XX..', '..XXX..', '.XXXX..', 'XXXXXX.', '..XXX..', '...X...'], col: '#7cafc6' },
  strength: { map: ['XXXXXX.', 'XXXXXXX', 'XX..XXX', 'XX..XXX', 'XXXXXXX', '.XXXXX.'], col: '#932423' },
  absorption: { map: ['.XXXXX.', 'XX..XXX', 'XX..XXX', '.XXXXX.', '..XXX..', '...X...'], col: '#f2c53d' },
  hunger: { map: ['....XX.', '...XXX.', '..XXX..', '.XXX...', 'BXX....', 'BB.....'], col: '#c07a2a' },
  weakness: { map: ['XXXXXX.', 'XXXXXXX', 'XXX..XX', 'XXX..XX', 'XXXXXXX', '.XXXXX.'], col: '#7a828c' },
  badOmen: { map: ['XX..XX.', '.X..X..', '..XX...', '.X..X..', 'XX..XX.', '......X'], col: '#b0a030' },   // D175 不祥之兆（双角）
  heroVillage: { map: ['.XXXX.', 'XXXXXX', 'XX.XXX', 'XXXXXX', '.XXXX.', '..XX..'], col: '#f2c53d' },  // D178 村庄英雄（金盾）
  nausea: { map: ['.XXXX.', 'XX..XX', 'X.XX.X', 'X.XX.X', 'XX..XX', '.XXXX.'], col: '#3a7d44' },      // D196 反胃（螺旋）
  waterBreathing: { map: ['..XXX..', '.XXXXX.', 'XX.X.XX', 'XX...XX', '.XXXXX.', '..XXX..'], col: '#2a5ac8' }, // D197 水肺（气泡）
  nightVision: { map: ['XX..XX.', 'XXXXXX.', 'XXX..XX', 'XXX..XX', 'XXXXXX.', 'XX..XX.'], col: '#1a1a8a' },   // D198 夜视（眼）
};
const heartFull = makePixIcon(HEART_MAP, { X: '#e83a3a' });
const heartEmpty = makePixIcon(HEART_MAP, { X: '#3f3f3f' });
const heartHalf = (() => {
  const c = document.createElement('canvas');
  c.width = heartFull.width; c.height = heartFull.height;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas context unavailable for half-heart icon');
  g.drawImage(heartEmpty, 0, 0);
  g.drawImage(heartFull, 0, 0, Math.ceil(heartFull.width / 2), heartFull.height, 0, 0, Math.ceil(heartFull.width / 2), heartFull.height);
  return c;
})();
const foodFull = makePixIcon(FOOD_MAP, { M: '#c07a2a', B: '#e8e2d0' });
const foodEmpty = makePixIcon(FOOD_MAP, { M: '#3f3f3f', B: '#4a4a4a' });
const armorFull = makePixIcon(ARMOR_MAP, { X: '#d8d8d8' });
const armorEmpty = makePixIcon(ARMOR_MAP, { X: '#3f3f3f' });
const armorHalf = (() => {
  const c = document.createElement('canvas');
  c.width = armorFull.width; c.height = armorFull.height;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas context unavailable for half-armor icon');
  g.drawImage(armorEmpty, 0, 0);
  g.drawImage(armorFull, 0, 0, Math.ceil(armorFull.width / 2), armorFull.height, 0, 0, Math.ceil(armorFull.width / 2), armorFull.height);
  return c;
})();
const bubbleIcon = makePixIcon(BUBBLE_MAP, { X: '#cfe9ff', W: '#ffffff' });
const heartsEl = document.getElementById('hearts') as HTMLElement;
const armorRowEl = document.getElementById('armorRow') as HTMLElement;
const hungerEl = document.getElementById('hunger') as HTMLElement;
const airRowEl = document.getElementById('airRow') as HTMLElement;
const effectRowEl = document.getElementById('effectRow') as HTMLElement | null;
const statusEl = document.getElementById('status') as HTMLElement;
if (!heartsEl || !hungerEl || !airRowEl || !statusEl || !armorRowEl) throw new Error('Missing survival HUD elements');
function buildRow(el: HTMLElement): HTMLCanvasElement[] {
  const arr: HTMLCanvasElement[] = [];
  for (let i = 0; i < 10; i++) {
    const cv = document.createElement('canvas');
    cv.width = 16; cv.height = 14;
    el.appendChild(cv);
    arr.push(cv);
  }
  return arr;
}
const heartCvs = buildRow(heartsEl), foodCvs = buildRow(hungerEl), airCvs = buildRow(airRowEl), armorCvs = buildRow(armorRowEl);
function drawStat(cv: HTMLCanvasElement, icon: CanvasImageSource | null) {
  const g = cv.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, cv.width, cv.height);
  if (icon) g.drawImage(icon, 0, 0);
}
/** 效果条：canvas 池（每效果一个 26×16 画布，像素符 + 剩余秒数），随效果集变化增删。 */
const effectCvs: HTMLCanvasElement[] = [];
function drawEffectIcon(cv: HTMLCanvasElement, id: string, seconds: number) {
  const g = cv.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, cv.width, cv.height);
  const sp = EFFECT_SPRITES[id];
  if (!sp) return;
  const s = 2; // 6×6 符 → 12×12
  g.fillStyle = sp.col;
  for (let y = 0; y < sp.map.length; y++) for (let x = 0; x < sp.map[y].length; x++) {
    if (sp.map[y][x] === 'X') g.fillRect(1 + x * s, 1 + y * s, s, s);
  }
  g.fillStyle = '#fff';
  g.font = '7px monospace';
  g.fillText(String(Math.ceil(seconds)), 14, 14);
}
/** 效果条状态键（时长取整秒粒度，避免每帧重绘）。 */
function effectRowKey() {
  return activeEffects.map(e => `${e.id}:${e.amp}:${Math.ceil(e.t)}`).join(',');
}
function updateEffectRow() {
  if (!effectRowEl) return;
  const list = activeEffects;
  while (effectCvs.length < list.length) {
    const cv = document.createElement('canvas');
    cv.width = 26; cv.height = 16;
    effectRowEl.appendChild(cv);
    effectCvs.push(cv);
  }
  for (let i = 0; i < effectCvs.length; i++) {
    const cv = effectCvs[i];
    if (i < list.length) {
      cv.style.display = 'block';
      drawEffectIcon(cv, list[i].id, list[i].t);
    } else cv.style.display = 'none';
  }
}
let _lastStatus = '';
let _lastEffectKey = '';
let _tickLast = 0; // 难度生存 tick 的帧间 dt 测量（updateStatusUI 无 dt 入参，主循环每帧调用一次）
export function updateStatusUI() {
  const show = !creative && !dead;
  statusEl.style.display = show ? 'block' : 'none';
  if (!show) { _lastStatus = 'hidden'; _tickLast = 0; return; }
  // 难度生存 tick（Day10）：饥饿地板 / 和平回满。dt 自测（上限 0.1s，与主循环节流一致）
  const now = performance.now();
  const tickDt = _tickLast > 0 ? Math.min(0.1, (now - _tickLast) / 1000) : 0;
  _tickLast = now;
  difficultySurvivalTick(tickDt);
  // 按需重绘：状态未变化时跳过 40 次画布绘制（每帧节省可观开销）
  const ap = armorPoints();
  const key = player.health + '|' + player.hunger.toFixed(2) + '|' + Math.ceil(player.air) + '|' + (player.headInWater ? 1 : 0) + '|' + ap;
  // 效果条（D86）：时长按整秒粒度刷新；无效果且上帧也无 → 跳过
  const ek = effectRowKey();
  if (ek !== _lastEffectKey) { _lastEffectKey = ek; updateEffectRow(); }
  if (key === _lastStatus) return;
  _lastStatus = key;
  // 官方 HUD：没有护甲时不显示护甲条
  armorRowEl.style.display = ap > 0 ? 'flex' : 'none';
  for (let i = 0; i < 10; i++) {
    const v = player.health - i * 2;
    drawStat(heartCvs[i], v >= 2 ? heartFull : v === 1 ? heartHalf : heartEmpty);
    const f = player.hunger - i * 2;
    drawStat(foodCvs[i], f >= 1 ? foodFull : foodEmpty);
    const a = Math.ceil(player.air) - i;
    drawStat(airCvs[i], (player.headInWater || player.air < 10) && a > 0 ? bubbleIcon : null);
    if (ap > 0) {
      const av = ap - i * 2;
      drawStat(armorCvs[i], av >= 2 ? armorFull : av === 1 ? armorHalf : armorEmpty);
    }
  }
}

/* ============================================================
   HUD
============================================================ */
export const debugEl = document.getElementById('debug') as HTMLElement | null;
export const waterOverlayEl = document.getElementById('waterOverlay') as HTMLElement | null;
let fps = 0, fpsAcc = 0, fpsN = 0, lastDbg = 0;
export function updateDebug(dt: number) {
  fpsAcc += dt; fpsN++;
  const now = performance.now();
  if (now - lastDbg > 300) {
    fps = Math.round(fpsN / fpsAcc);
    fpsAcc = 0; fpsN = 0; lastDbg = now;
    const p = player.pos;
    let meshes = 0; for (const c of chunks.values()) if (c.mesh) meshes++;
    const look = target ? nameOf(target.b) : '—';
    const tH = Math.floor((dayTime / 1000 + 6) % 24);
    const tM = Math.floor((dayTime % 1000) / 1000 * 60);
    const bioName = { plains: T('bPlains'), snow: T('bSnow'), swamp: T('bSwamp'), jungle: T('bJungle') }[biomeAt(Math.floor(p.x), Math.floor(p.z))];
    const facing = ['北 N', '西 W', '南 S', '东 E'][((Math.round(player.yaw / (Math.PI / 2)) % 4) + 4) % 4];
    if (!debugEl) return;
    debugEl.textContent =
      `${lang === 'en' ? 'Minecraft' : '我的世界'} (${lang === 'en' ? 'seed' : '种子'} ${SEED})  ${fps} FPS\n` +
      `${lang === 'en' ? 'XYZ' : '坐标'}: ${p.x.toFixed(1)} / ${p.y.toFixed(1)} / ${p.z.toFixed(1)}\n` +
      `${T('dbgChunks')}: ${meshes} ${T('dbgMeshed')} / ${chunks.size} ${T('dbgCached')}\n` +
      `${T('dbgMode')}: ${creative ? T('mCreat') : T('mSurv')}${flying ? ' · ' + T('flyTag') : ''}   ${T('dbgTime')}: ${String(tH).padStart(2, '0')}:${String(tM).padStart(2, '0')}\n` +
      `${T('biomeL')}: ${bioName}   ${T('facingL')}: ${facing}   ${T('weatherL')}: ${T('w' + weather[0].toUpperCase() + weather.slice(1))}\n` +
      `${T('dbgLook')}: ${look}` + (effectSummary() ? `\n${T('dbgLook')}: ${effectSummary()}` : '')
      + `\n${lang === 'en' ? 'day' : '游戏日'}: ${dayCount + 1}   ${lang === 'en' ? 'light' : '光照'}: ${getLightRaw(Math.floor(p.x), Math.floor(p.y + 1), Math.floor(p.z)) >> 4}`;
  }
}
