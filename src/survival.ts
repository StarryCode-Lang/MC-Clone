/* 我的世界 — 网页版
 * 生存系统（伤害 / 死亡 / 血量饥饿氧气 HUD / 调试）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { SEED, T, _setDead, _setFallDist, _setHurtT, creative, dayTime, dead, flying, lang } from './config';
import { nameOf } from './blocks';
import { biomeAt } from './worldgen';
import { chunks } from './world';
import { weather } from './weather';
import { SPAWN, keys, player, respawnPos } from './player';
import { makePixIcon } from './creative';
import { _setMouseL, _setMouseR, lockPointer, releaseGameInput } from './input';
import { target } from './interaction';
import { playNoise, playTone, sndHurt } from './audio';
import { markSaveDirty } from './savedata';
import { absorbDamage, effectSummary } from './effects';
import { armorApplies, armorPoints, damageAfterArmor, enchantProtectionMultiplier, wearArmor } from './armor';
import { levelFromXp, resetXp, xpDeathDrop, xpTotal } from './experience';
import { spawnOrbs } from './orbs';


/* ============================================================
   生存状态：伤害 / 死亡 / 重生
============================================================ */
export function damage(n: number, cause: string) {
  if (creative || dead || n <= 0) return;
  // 护甲（官方 Armor）：按「受到的伤害」先扣耐久（每 4 点 1 点，最低 1），再按护甲点数与韧性减免。
  // 溺水与饥饿不被护甲减免，也不消耗耐久。
  if (armorApplies(cause) && armorPoints() > 0) {
    const broken = wearArmor(n);
    // 护甲点数减伤 × 保护附魔减伤（官方两套独立计算，结果相乘）
    n = Math.max(0.5, Math.round(damageAfterArmor(n) * enchantProtectionMultiplier() * 2) / 2); // 半颗心（1 点）粒度
    if (broken.length) {
      updateHeldArmorVisuals();
      playNoise(0.12, 'highpass', 1800, 0.1);
    }
    markSaveDirty();
  }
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
  // 官方 Experience：死亡掉落 7×等级（上限 100）的经验球，其余全部消失。
  // Day5：先在死亡位置按官方拆分生成经验球，再清空累计经验（球为内存态，不写存档）。
  const drop = xpDeathDrop(levelFromXp(xpTotal));
  if (drop > 0) spawnOrbs(player.pos.x, player.pos.y + 0.5, player.pos.z, drop);
  resetXp();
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
   生存 HUD：血量 / 饥饿 / 氧气（像素图标）
============================================================ */

const HEART_MAP = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];
const FOOD_MAP = ['...MMMM', '..MMMMM', '..MMMM.', '.BMMM..', 'BB.....', 'B......'];
const BUBBLE_MAP = ['.XXX.', 'XWXXX', 'XXXXX', 'XXXXX', '.XXX.'];
/* 护甲条图标（官方 HUD：盔甲胸形，10 个图标 = 20 点，每图标 2 点）。 */
const ARMOR_MAP = ['.XX..XX.', 'XXXXXXXX', 'XXXXXXXX', 'XXXXXXXX', '.XXXXXX.', '..XXXX..'];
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
let _lastStatus = '';
export function updateStatusUI() {
  const show = !creative && !dead;
  statusEl.style.display = show ? 'block' : 'none';
  if (!show) { _lastStatus = 'hidden'; return; }
  // 按需重绘：状态未变化时跳过 40 次画布绘制（每帧节省可观开销）
  const ap = armorPoints();
  const key = player.health + '|' + player.hunger.toFixed(2) + '|' + Math.ceil(player.air) + '|' + (player.headInWater ? 1 : 0) + '|' + ap;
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
      `${T('dbgLook')}: ${look}` + (effectSummary() ? `\n${T('dbgLook')}: ${effectSummary()}` : '');
  }
}
