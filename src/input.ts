/* 我的世界 — 网页版
 * 键鼠输入与指针锁定
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { T, _setCamMode, _setFlying, _setHinted, _setLastSpaceTap, _setMuted, camMode, creative, dead, flying, hinted, lastSpaceTap, muted, settings, sndMaster } from './config';
import { camera, canvas, renderer } from './render';
import { spawnDrop } from './fx';
import { KEY_ALIAS, keys, player } from './player';
import { selIdx, selectSlot, slots, updateHeld, updateHotbar } from './inventory';
import { closeInventory, invOpen, openInventory, setCreative, showToast } from './creative';
import { mapOpen, toggleMap } from './map';
import { _setPlaceTimer, camDir, fireHeldBow, placeTimer } from './interaction';
import { initAudio } from './audio';
import { debugEl } from './survival';


/* ============================================================
   INPUT
============================================================ */
export let locked = false, mouseL = false, mouseR = false;
export let lastWTap = 0, sprintLatch = false; // 双击 W 疾跑
export let shiftMode = 'sprint', lastShiftTap = 0; // Shift 模式：sprint(按住=加速) / slow(按住=减速潜行)
export const overlayEl = document.getElementById('overlay');
export function lockPointer() {
  // Chrome 在 Esc 退出后约 1.25 秒内会拒绝锁定，静默处理该 Promise
  try {
    const ae = document.activeElement as HTMLElement; if (ae && ae.blur) ae.blur();
    const p = canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  } catch (e) { /* 忽略 */ }
}
overlayEl.addEventListener('click', e => {
  // 只有点击主菜单的“开始游戏”按钮才进入游戏；点设置/帮助/滑条不锁定指针
  if ((e.target as HTMLElement).id === 'btnPlay') lockPointer();
});
canvas.addEventListener('click', () => { if (!locked) lockPointer(); });
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  overlayEl.style.display = (locked || invOpen || dead || mapOpen) ? 'none' : 'flex';
  if (locked) {
    initAudio();
    if (!hinted) { _setHinted(true); showToast(T('toastHint')); }
  } else {
    mouseL = mouseR = false;
    for (const k in keys) keys[k] = false;
    if (!invOpen) {
      const bp = document.getElementById('btnPlay');
      bp.dataset.started = '1';
      bp.textContent = T('continueGame');
    }
  }
});
document.addEventListener('mousemove', e => {
  if (!locked) return;
  player.yaw -= e.movementX * 0.0022 * settings.sens;
  player.pitch -= e.movementY * 0.0022 * settings.sens;
  player.pitch = Math.max(-1.55, Math.min(1.55, player.pitch));
});
document.addEventListener('mousedown', e => {
  if (!locked) return;
  if (e.button === 0) { mouseL = true; }
  if (e.button === 2) { mouseR = true; _setPlaceTimer(0); }
});
document.addEventListener('mouseup', e => {
  if (e.button === 0) mouseL = false;
  if (e.button === 2) { mouseR = false; if (typeof fireHeldBow === 'function') fireHeldBow(); }
});
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('wheel', e => {
  if (!locked) return;
  selectSlot((selIdx + (e.deltaY > 0 ? 1 : 8)) % 9);
}, { passive: true });
document.addEventListener('keydown', e => {
  const code = KEY_ALIAS[e.code] || e.code;
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ControlLeft'].includes(code)) e.preventDefault();
  if (code === 'F3') { e.preventDefault(); debugEl.style.display = debugEl.style.display === 'none' ? 'block' : 'none'; return; }
  // 物品库打开时：只响应 关闭 / 切格子
  if (invOpen) {
    // 物品库内：E / Esc 都直接关闭并继续游戏（不回主页）
    if (code === 'KeyE' || code === 'Escape') closeInventory(false);
    else if (/^Digit[1-9]$/.test(code)) selectSlot(parseInt(code[5]) - 1);
    return;
  }
  if (code === 'Tab' || code === 'KeyG') { e.preventDefault(); toggleMap(); return; }
  if (!locked) return; // 主菜单 / 暂停界面打开时不接受游戏按键
  if (dead) return;
  if (code === 'F5') { e.preventDefault(); _setCamMode((camMode + 1) % 3); showToast(T('view' + camMode)); return; }
  if (code === 'KeyM') {
    _setMuted(!muted);
    if (sndMaster) sndMaster.gain.value = muted ? 0 : settings.vol;
    showToast(muted ? T('toastSoundOff') : T('toastSoundOn'));
    return;
  }
  // 官方键位：双击 W 疾跑
  if (code === 'KeyW' && !e.repeat) {
    const now = performance.now();
    if (now - lastWTap < 260) sprintLatch = true;
    lastWTap = now;
  }
  // Shift 模式：双击切换 加速 ⇄ 减速（按住生效）
  if (code === 'ShiftLeft' && !e.repeat) {
    const now = performance.now();
    if (now - lastShiftTap < 280) {
      shiftMode = shiftMode === 'sprint' ? 'slow' : 'sprint';
      showToast(shiftMode === 'sprint' ? T('toastShiftSprint') : T('toastShiftSlow'));
      lastShiftTap = 0;
    } else lastShiftTap = now;
  }
  // 官方键位：Q 丢弃手中物品
  if (code === 'KeyQ' && !e.repeat) {
    const s = slots[selIdx];
    if (s && s.count > 0) {
      const d = camDir();
      spawnDrop(camera.position.x + d.x * 0.8, camera.position.y - 0.2, camera.position.z + d.z * 0.8,
        s.type, d.x * 7 + player.vel.x, d.z * 7 + player.vel.z, 1.1);
      if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; }
      updateHotbar(); updateHeld();
    }
  }
  if (/^Digit[1-9]$/.test(code)) { selectSlot(parseInt(code[5]) - 1); return; }
  if (code === 'KeyV' && locked) { setCreative(!creative); return; }
  if (code === 'KeyE' && locked) {
    if (creative) openInventory();
    else showToast(T('toastInv'));
    return;
  }
  if (code === 'Space' && creative && locked && !e.repeat) {
    const now = performance.now();
    if (now - lastSpaceTap < 280) {
      _setFlying(!flying);
      player.vel.y = 0;
      showToast(flying ? T('toastFlyOn') : T('toastFlyOff'));
      _setLastSpaceTap(0);
    } else _setLastSpaceTap(now);
  }
  keys[code] = true;
});
document.addEventListener('keyup', e => {
  const code = KEY_ALIAS[e.code] || e.code;
  keys[code] = false;
  if (code === 'KeyW') sprintLatch = false; // 松开 W 结束双击疾跑
});
window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

/* ==== 跨模块可写状态 setter（模块化改造自动生成） ==== */
export function _setMouseL(v: any) { mouseL = v; }
export function _setMouseR(v: any) { mouseR = v; }
