/* 我的世界 — 网页版
 * 生存系统（伤害 / 死亡 / 血量饥饿氧气 HUD / 调试）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { SEED, T, _setDead, _setFallDist, _setHurtT, creative, dayTime, dead, fallDist, flying, hurtT, lang } from './config';
import { nameOf } from './blocks';
import { biomeAt } from './worldgen';
import { chunks } from './world';
import { weather } from './weather';
import { SPAWN, keys, player, respawnPos } from './player';
import { makePixIcon } from './creative';
import { heldItem } from './menus';
import { _setMouseL, _setMouseR, lockPointer, mouseL, mouseR } from './input';
import { target } from './interaction';
import { playTone, sndHurt } from './audio';


/* ============================================================
   生存状态：伤害 / 死亡 / 重生
============================================================ */
export function damage(n, cause) {
  if (creative || dead || n <= 0) return;
  const h = heldItem();
  if (h && h.armor) n = Math.max(1, Math.round(n * (1 - h.armor))); // 头盔减伤
  player.health = Math.max(0, player.health - n);
  _setHurtT(0.4);
  const hf = document.getElementById('hurtFlash');
  hf.style.opacity = '0.55';
  setTimeout(() => { hf.style.opacity = '0'; }, 130);
  sndHurt();
  if (player.health <= 0) die(cause);
}
function die(cause) {
  _setDead(true);
  _setMouseL(_setMouseR(false));
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock();
  document.getElementById('deathCause').textContent = T('causeFmt').replace('{0}', T(cause || ''));
  document.getElementById('deathScreen').style.display = 'flex';
  playTone(200, 0.7, 'sawtooth', 0.12, 55);
}
function respawn() {
  const rp = respawnPos; // 睡床设置的重生点优先，否则回出生点
  if (rp) player.pos.set(rp.x, rp.y + 0.02, rp.z);
  else player.pos.set(SPAWN.x, SPAWN.y + 0.02, SPAWN.z);
  player.vel.set(0, 0, 0);
  player.health = 20; player.hunger = 20; player.air = 10;
  _setFallDist(0); _setDead(false);
  document.getElementById('deathScreen').style.display = 'none';
  lockPointer();
}
document.getElementById('btnRespawn').addEventListener('click', respawn);

/* ============================================================
   生存 HUD：血量 / 饥饿 / 氧气（像素图标）
============================================================ */

const HEART_MAP = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];
const FOOD_MAP = ['...MMMM', '..MMMMM', '..MMMM.', '.BMMM..', 'BB.....', 'B......'];
const BUBBLE_MAP = ['.XXX.', 'XWXXX', 'XXXXX', 'XXXXX', '.XXX.'];
const heartFull = makePixIcon(HEART_MAP, { X: '#e83a3a' });
const heartEmpty = makePixIcon(HEART_MAP, { X: '#3f3f3f' });
const heartHalf = (() => {
  const c = document.createElement('canvas');
  c.width = heartFull.width; c.height = heartFull.height;
  const g = c.getContext('2d');
  g.drawImage(heartEmpty, 0, 0);
  g.drawImage(heartFull, 0, 0, Math.ceil(heartFull.width / 2), heartFull.height, 0, 0, Math.ceil(heartFull.width / 2), heartFull.height);
  return c;
})();
const foodFull = makePixIcon(FOOD_MAP, { M: '#c07a2a', B: '#e8e2d0' });
const foodEmpty = makePixIcon(FOOD_MAP, { M: '#3f3f3f', B: '#4a4a4a' });
const bubbleIcon = makePixIcon(BUBBLE_MAP, { X: '#cfe9ff', W: '#ffffff' });
const heartsEl = document.getElementById('hearts'), hungerEl = document.getElementById('hunger'), airRowEl = document.getElementById('airRow');
const statusEl = document.getElementById('status');
function buildRow(el) {
  const arr = [];
  for (let i = 0; i < 10; i++) {
    const cv = document.createElement('canvas');
    cv.width = 16; cv.height = 14;
    el.appendChild(cv);
    arr.push(cv);
  }
  return arr;
}
const heartCvs = buildRow(heartsEl), foodCvs = buildRow(hungerEl), airCvs = buildRow(airRowEl);
function drawStat(cv, icon) {
  const g = cv.getContext('2d');
  g.clearRect(0, 0, cv.width, cv.height);
  if (icon) g.drawImage(icon, 0, 0);
}
let _lastStatus = '';
export function updateStatusUI() {
  const show = !creative && !dead;
  statusEl.style.display = show ? 'block' : 'none';
  if (!show) { _lastStatus = 'hidden'; return; }
  // 按需重绘：状态未变化时跳过 30 次画布绘制（每帧节省可观开销）
  const key = player.health + '|' + player.hunger.toFixed(2) + '|' + Math.ceil(player.air) + '|' + (player.headInWater ? 1 : 0);
  if (key === _lastStatus) return;
  _lastStatus = key;
  for (let i = 0; i < 10; i++) {
    const v = player.health - i * 2;
    drawStat(heartCvs[i], v >= 2 ? heartFull : v === 1 ? heartHalf : heartEmpty);
    const f = player.hunger - i * 2;
    drawStat(foodCvs[i], f >= 1 ? foodFull : foodEmpty);
    const a = Math.ceil(player.air) - i;
    drawStat(airCvs[i], (player.headInWater || player.air < 10) && a > 0 ? bubbleIcon : null);
  }
}

/* ============================================================
   HUD
============================================================ */
export const debugEl = document.getElementById('debug');
export const waterOverlayEl = document.getElementById('waterOverlay');
let fps = 0, fpsAcc = 0, fpsN = 0, lastDbg = 0;
export function updateDebug(dt) {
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
    debugEl.textContent =
      `${lang === 'en' ? 'Minecraft' : '我的世界'} (${lang === 'en' ? 'seed' : '种子'} ${SEED})  ${fps} FPS\n` +
      `${lang === 'en' ? 'XYZ' : '坐标'}: ${p.x.toFixed(1)} / ${p.y.toFixed(1)} / ${p.z.toFixed(1)}\n` +
      `${T('dbgChunks')}: ${meshes} ${T('dbgMeshed')} / ${chunks.size} ${T('dbgCached')}\n` +
      `${T('dbgMode')}: ${creative ? T('mCreat') : T('mSurv')}${flying ? ' · ' + T('flyTag') : ''}   ${T('dbgTime')}: ${String(tH).padStart(2, '0')}:${String(tM).padStart(2, '0')}\n` +
      `${T('biomeL')}: ${bioName}   ${T('facingL')}: ${facing}   ${T('weatherL')}: ${T('w' + weather[0].toUpperCase() + weather.slice(1))}\n` +
      `${T('dbgLook')}: ${look}`;
  }
}
