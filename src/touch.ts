/* 我的世界 — 网页版
 * 触屏控制：虚拟摇杆（左半屏）+ 视角拖动（右半屏）+ 挖掘/放置/跳跃按钮
 * 仅在触摸设备（'ontouchstart' in window）启用；桌面指针锁定流程完全不受影响。
 * 通过设置 player.keys / mouseL / mouseR 注入，游戏其余部分无感知。
 */
import { keys, player } from './player';
import { T, touchSens } from './config';
import { CHEST, FURNACE } from './blocks';
import { _setMouseL, _setMouseR } from './input';
import { fireHeldBow, _setPlaceTimer, target } from './interaction';
import { openChest } from './chest';
import { openFurnace } from './furnace';
import { initAudio } from './audio';
import { openCrafting, closeCrafting, isCraftOpen } from './crafting';
import { markGameStarted } from './save';

export const IS_TOUCH = typeof window !== 'undefined' && 'ontouchstart' in window;
export let touchPlaying = false; // 触屏模式下替代 pointer lock 的“游戏中”状态

if (IS_TOUCH) {
  /* —— 样式（就地注入，避免改动全局样式表）—— */
  const css = document.createElement('style');
  css.textContent = `
    #touchUI { position:absolute; inset:0; pointer-events:none; z-index:15; display:none; }
    #joyBase { position:absolute; left:26px; bottom:96px; width:124px; height:124px; border-radius:50%;
      background:rgba(255,255,255,0.10); border:2px solid rgba(255,255,255,0.35); pointer-events:auto; touch-action:none; }
    #joyKnob { position:absolute; left:37px; top:37px; width:50px; height:50px; border-radius:50%;
      background:rgba(255,255,255,0.45); }
    .tbtn { position:absolute; width:64px; height:64px; border-radius:50%; pointer-events:auto; touch-action:none;
      background:rgba(0,0,0,0.35); border:2px solid rgba(255,255,255,0.4); color:#fff; font-size:15px; font-weight:700;
      display:flex; align-items:center; justify-content:center; text-shadow:1px 1px 0 #000; }
    #tBtnMine { right:120px; bottom:150px; }
    #tBtnPlace { right:36px; bottom:104px; }
    #tBtnJump { right:36px; bottom:190px; }
    #tBtnE { right:36px; bottom:270px; width:52px; height:52px; font-size:14px; }
    #tBtnOpen { right:120px; bottom:270px; width:52px; height:52px; font-size:14px; }
  `;
  document.head.appendChild(css);

  const ui = document.createElement('div');
  ui.id = 'touchUI';
  ui.innerHTML = `
    <div id="joyBase"><div id="joyKnob"></div></div>
    <div class="tbtn" id="tBtnMine">挖</div>
    <div class="tbtn" id="tBtnPlace">放</div>
    <div class="tbtn" id="tBtnJump">跳</div>
    <div class="tbtn" id="tBtnE">E</div>
    <div class="tbtn" id="tBtnOpen">${T('tOpen')}</div>
  `;
  document.getElementById('hud').appendChild(ui);

  const joyBase = document.getElementById('joyBase');
  const joyKnob = document.getElementById('joyKnob');
  /* —— 虚拟摇杆 → WASD —— */
  let joyId = -1, joyCx = 0, joyCy = 0;
  const setJoy = (dx, dy) => {
    const R = 50;
    const len = Math.hypot(dx, dy);
    const k = len > R ? R / len : 1;
    joyKnob.style.left = (37 + dx * k) + 'px';
    joyKnob.style.top = (37 + dy * k) + 'px';
    const nx = (dx * k) / R, ny = (dy * k) / R; // -1..1
    keys.KeyW = ny < -0.35; keys.KeyS = ny > 0.35;
    keys.KeyA = nx < -0.35; keys.KeyD = nx > 0.35;
  };
  joyBase.addEventListener('touchstart', (e) => {
    const t = e.changedTouches[0];
    joyId = t.identifier;
    const r = joyBase.getBoundingClientRect();
    joyCx = r.left + r.width / 2; joyCy = r.top + r.height / 2;
    setJoy(t.clientX - joyCx, t.clientY - joyCy);
    e.preventDefault();
  }, { passive: false });
  joyBase.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) if (t.identifier === joyId) setJoy(t.clientX - joyCx, t.clientY - joyCy);
    e.preventDefault();
  }, { passive: false });
  const joyEnd = (e) => {
    for (const t of e.changedTouches) if (t.identifier === joyId) { joyId = -1; setJoy(0, 0); }
  };
  joyBase.addEventListener('touchend', joyEnd);
  joyBase.addEventListener('touchcancel', joyEnd);

  /* —— 右半屏拖动 = 视角 —— */
  let lookId = -1, lx = 0, ly = 0;
  document.addEventListener('touchstart', (e) => {
    if (!touchPlaying) return;
    const t = e.changedTouches[0];
    if (t.clientX < innerWidth * 0.4) return; // 左半屏留给摇杆/按钮
    if ((e.target as HTMLElement).closest('.tbtn') || (e.target as HTMLElement).closest('#joyBase')) return;
    lookId = t.identifier; lx = t.clientX; ly = t.clientY;
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!touchPlaying) return;
    const ts = touchSens(); // 触屏视角灵敏度（设置界面可调，默认 1x 保持原手感）
    for (const t of e.changedTouches) {
      if (t.identifier !== lookId) continue;
      player.yaw -= (t.clientX - lx) * 0.005 * ts;
      player.pitch -= (t.clientY - ly) * 0.005 * ts;
      player.pitch = Math.max(-1.55, Math.min(1.55, player.pitch));
      lx = t.clientX; ly = t.clientY;
    }
  }, { passive: true });
  const lookEnd = (e) => { for (const t of e.changedTouches) if (t.identifier === lookId) lookId = -1; };
  document.addEventListener('touchend', lookEnd);
  document.addEventListener('touchcancel', lookEnd);

  /* —— 按钮：挖掘（按住）/ 放置（点按）/ 跳跃（按住）/ E 物品库或合成 —— */
  const bindHold = (id, down, up) => {
    const el = document.getElementById(id);
    el.addEventListener('touchstart', (e) => { e.preventDefault(); down(); }, { passive: false });
    el.addEventListener('touchend', (e) => { e.preventDefault(); up(); }, { passive: false });
    el.addEventListener('touchcancel', () => up());
  };
  bindHold('tBtnMine', () => _setMouseL(true), () => _setMouseL(false));
  bindHold('tBtnPlace', () => { _setMouseR(true); _setPlaceTimer(0); }, () => { _setMouseR(false); fireHeldBow(); });
  bindHold('tBtnJump', () => { keys.Space = true; }, () => { keys.Space = false; });
  document.getElementById('tBtnE').addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (isCraftOpen) closeCrafting();
    else openCrafting();
  }, { passive: false });
  /* —— 开启按钮：准星指向箱子/熔炉时一键打开容器（无 home 键语境下与右键等价）—— */
  document.getElementById('tBtnOpen').addEventListener('touchstart', (e) => {
    e.preventDefault();
    const t = target;
    if (t && t.b === CHEST) { openChest(t.x, t.y, t.z); _setPlaceTimer(0.35); }
    else if (t && t.b === FURNACE) { openFurnace(t.x, t.y, t.z); _setPlaceTimer(0.35); }
  }, { passive: false });

  /* —— 开始游戏：触屏无指针锁定，直接进入虚拟游玩状态 —— */
  const bp = document.getElementById('btnPlay');
  bp.addEventListener('click', () => {
    if (touchPlaying) return;
    touchPlaying = true;
    initAudio();
    markGameStarted(); // 触屏模式启用自动存档
    ui.style.display = 'block';
    document.getElementById('overlay').style.display = 'none';
  });
}
