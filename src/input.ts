/* 我的世界 — 网页版
 * 键鼠输入与指针锁定
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { T, _setCamMode, _setFastFlight, _setFlying, _setHinted, _setLastSpaceTap, _setMuted, camMode, creative, dead, effectivePixelRatio, fastFlight, flying, hinted, lastSpaceTap, muted, settings, sndMaster } from './config';
import { camera, canvas, renderer } from './render';
import { spawnDrop } from './fx';
import { KEY_ALIAS, keys, player } from './player';
import { selIdx, selectSlot, slots, updateHeld, updateHotbar } from './inventory';
import { closeInventory, invOpen, openInventory, setCreative, showToast } from './creative';
import { achvOpen, closeAchvPanel, toggleAchvPanel, statsOpen, closeStatsPanel, toggleStatsPanel, heldItem } from './menus';
import { openCmdBar } from './commands';
import { mapOpen, toggleMap, addMapMarker, removeMapMarker, mapMarkers } from './map';
import { _setPlaceTimer, camDir, fireHeldBow, target } from './interaction';
import { chestOpen, closeChest } from './chest';
import { closeEnchanting, enchantingOpen } from './enchanting';
import { closeTrading, tradingOpen } from './trading';
import { anvilOpen, closeAnvil } from './anvil';
import { closeGrindstone, grindstoneOpen } from './grindstone';
import { closeSmithing, smithingOpen } from './smithing';
import { closeCrafting, isCraftOpen, openCrafting } from './crafting';
import { markGameStarted } from './save';
import { initAudio } from './audio';
import { debugEl } from './survival';
import { IS_TOUCH_DEVICE } from './device';
import { markSaveDirty } from './savedata';
import { OBSIDIAN_PORTAL_FRAME, END_PORTAL_FRAME, SOUL_SAND, SOUL_SOIL, SOUL_FIRE } from './blocks';
import { ignitePortal, activateEndPortal } from './redstone_ext';
import { getBlock, setBlock } from './world';
import { isAnyPanelOpen, registerPanel, setResumeHooks, topHotkeyPanel } from './ui/panels';
import { markEnteredGame, overlayMode, setUiMode } from './ui/mode';
import { toggleGameMode } from './ui/mode_button';


/* ============================================================
   INPUT
============================================================ */
export let locked = false, mouseL = false, mouseR = false;
export let pickQueued = false; // 中键选取方块：mousedown 置位，updateInteraction 消费（_consumePick）
export function _consumePick() { pickQueued = false; }
export let lastWTap = 0, sprintLatch = false; // 双击 W 疾跑
export const overlayEl = document.getElementById('overlay') as HTMLElement;
const crosshairEl = document.getElementById('crosshair') as HTMLElement;
if (!overlayEl || !crosshairEl) throw new Error('Missing input overlay elements');
function setGameCursor(active: boolean) {
  document.documentElement.classList.toggle('game-input', active);
  canvas.style.cursor = active ? 'none' : 'default';
  crosshairEl.style.display = active ? 'block' : 'none';
}
function enterGameInput() {
  // 逻辑游玩状态不能依赖 Pointer Lock：内嵌浏览器可能因 iframe 权限拒绝锁定。
  // 即使锁定失败，一次点击也必须关闭菜单并启用键盘/普通鼠标移动。
  locked = true;
  overlayEl.style.display = 'none';
  markEnteredGame();
  setUiMode('playing');
  setGameCursor(true);
  canvas.tabIndex = 0;
  canvas.focus({ preventScroll: true });
  initAudio();
  markGameStarted();
  if (!hinted) { _setHinted(true); showToast(T('toastHint')); }
}
export function releaseGameInput(showPause = false) {
  locked = false;
  setGameCursor(false);
  mouseL = mouseR = false;
  pickQueued = false;
  lastWTap = 0;
  sprintLatch = false;
  _setFastFlight(false); // 暂停 / 退出锁定 / 面板与死亡路径统一复位极速飞行
  _setPlaceTimer(0);
  for (const k in keys) keys[k] = false;
  if (showPause) {
    overlayEl.style.display = 'flex';
    setUiMode(overlayMode());
  }
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}
function requestNativePointerLock() {
  try {
    const ae = document.activeElement as HTMLElement; if (ae && ae !== canvas && ae.blur) ae.blur();
    const p = canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  } catch (e) { /* 忽略 */ }
}
export function lockPointer() {
  if (IS_TOUCH_DEVICE) {
    overlayEl.style.display = 'none';
    setUiMode('playing');
    return;
  }
  enterGameInput();
  requestNativePointerLock();
}
/** 暂停层 Esc 继续游戏：只进逻辑游玩态，**不**请求原生指针锁。
 *  Chrome 会把同一个 Esc 键当成「退出指针锁」：先 requestPointerLock() 拿到锁，
 *  紧接着 pointerlockchange 又把它退掉，回到暂停层（实测复现：mode 卡在 paused、
 *  overlay 回到 flex，而 canvas 已拿到焦点）。用户点一下画布即可重新拿到原生锁。 */
export function resumeGameInput() {
  if (IS_TOUCH_DEVICE) {
    overlayEl.style.display = 'none';
    setUiMode('playing');
    return;
  }
  enterGameInput();
}

/* ============================================================
   面板注册表接线
   —— 本文件管不到的模块（合成台 / 铁砧 / 砂轮 / 地图）在此登记；
      箱子 / 熔炉 / 酿造台 / 附魔 / 锻造 / 交易 / 创造库 / 合成器 / 切石机 /
      信标 / 成就 / 统计 由各自模块登记自己（见 src/ui/panels.ts）。
============================================================ */
registerPanel({ id: 'craftPanel', isOpen: () => isCraftOpen, close: () => closeCrafting(), group: 'panel' });
registerPanel({ id: 'anvilPanel', isOpen: () => anvilOpen, close: () => closeAnvil(), group: 'panel' });
registerPanel({ id: 'grindstonePanel', isOpen: () => grindstoneOpen, close: () => closeGrindstone(), group: 'panel' });
// 地图有自己的 Tab / P 键语义，不参与 E / Esc 面板栈
registerPanel({ id: 'mapOverlay', isOpen: () => mapOpen, close: () => toggleMap(), hotkeys: false });

// 关闭面板后的统一收尾（恢复游戏输入 / 退回暂停层）
setResumeHooks({
  lock: () => lockPointer(),
  showPause: () => { overlayEl.style.display = 'flex'; setUiMode(overlayMode()); },
  canFallback: () => !IS_TOUCH_DEVICE && !locked && !isAnyPanelOpen() && !dead,
});
canvas.addEventListener('click', () => {
  if (IS_TOUCH_DEVICE) return;
  // 面板开着时点画布不再抢输入：此前无条件 lockPointer() 会把面板顶掉还关不掉。
  if (isAnyPanelOpen()) return;
  if (!locked) lockPointer();
  else if (document.pointerLockElement !== canvas) requestNativePointerLock();
});
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) {
    enterGameInput();
  } else {
    releaseGameInput(false);
    // 面板清单统一走注册表（此前手写清单漏了交易/成就/统计/合成器/信标，
    // 退出指针锁时主菜单会盖在面板上）。
    const showOverlay = !(isAnyPanelOpen() || dead);
    overlayEl.style.display = showOverlay ? 'flex' : 'none';
    // 面板 / 地图 / 死亡态保持当前模式；否则退回暂停层（或标题菜单）。
    if (showOverlay) setUiMode(overlayMode());
    if (!invOpen) {
      const bp = document.getElementById('btnPlay');
      if (bp) {
        bp.dataset.started = '1';
        bp.textContent = T('continueGame');
      }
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
  else if (e.button === 1) { e.preventDefault(); pickQueued = true; } // 官方创造键位：中键选取方块（阻止中键自动滚动）
  if (e.button === 2) { mouseR = true; _setPlaceTimer(0); tryIgnitePortal(); tryActivateEndPortal(); }
});

/* —— R48 下界传送门点火（打火石右键框架顶部 → 单格门体，简化见 redstone_ext.ignitePortal）——
 * 接线在 input 层：interaction 的 use 流程对非方块物品不落格，这里独立判定，
 * 不改 interaction/main。target 为上一帧准星命中（与 interaction 同源）；点火不消耗耐久（创造向简化）。 */
function tryIgnitePortal(): void {
  const it = heldItem();
  if (!it || it.kind !== 'flintSteel') return;
  const tg = target;
  if (!tg) return;
  // R83 灵魂火：打火石右键灵魂沙/灵魂土顶面 → 上方生成灵魂火（官方 Soul Fire 生成语义）
  if ((tg.b === SOUL_SAND || tg.b === SOUL_SOIL) && getBlock(tg.x, tg.y + 1, tg.z) === 0) {
    setBlock(tg.x, tg.y + 1, tg.z, SOUL_FIRE);
    showToast('灵魂火已点燃');
    return;
  }
  if (tg.b !== OBSIDIAN_PORTAL_FRAME) return;
  // R83：多格门体——从任一框架格洪水填充 2×3..21×21 内口（见 redstone_ext.ignitePortal）
  if (ignitePortal(tg.x, tg.y, tg.z)) showToast('传送门已激活');
}

/* —— R52 末地传送门激活（末影之眼右键框架 → 框架簇填充 + 单格 END_PORTAL_TILE）——
 * 与打火石点火同型接线（interaction 的 use 流程对 enderEye 只处理祭坛荧石，这里独立判定）。
 * 激活语义见 redstone_ext.activateEndPortal（简化：任一框架右键即整座门填充）。 */
function tryActivateEndPortal(): void {
  const it = heldItem();
  if (!it || it.kind !== 'enderEye') return;
  const tg = target;
  if (!tg || tg.b !== END_PORTAL_FRAME) return;
  if (activateEndPortal(tg.x, tg.y, tg.z)) showToast('末地传送门已激活');
}
document.addEventListener('mouseup', e => {
  if (e.button === 0) mouseL = false;
  if (e.button === 2) {
    const shouldFire = locked && mouseR;
    mouseR = false;
    if (shouldFire && typeof fireHeldBow === 'function') fireHeldBow();
  }
});
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('wheel', e => {
  if (!locked) return;
  selectSlot((selIdx + (e.deltaY > 0 ? 1 : 8)) % 9);
}, { passive: true });
document.addEventListener('keydown', e => {
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) return;
  const code = KEY_ALIAS[e.code] || e.code;
  if (locked && (code !== 'Space' || !(target instanceof HTMLButtonElement))
    && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ControlLeft'].includes(code)) e.preventDefault();
  if (code === 'F3') { e.preventDefault(); if (debugEl) debugEl.classList.toggle('on'); return; }
  // 交易界面打开时：E / Esc 关闭（Day13）
  if (tradingOpen) {
    if (code === 'KeyE' || code === 'Escape') closeTrading();
    return;
  }
  // 附魔台界面打开时：E / Esc 关闭
  if (enchantingOpen) {
    if (code === 'KeyE' || code === 'Escape') closeEnchanting();
    return;
  }
  // 铁砧界面打开时：E / Esc 关闭
  if (anvilOpen) {
    if (code === 'KeyE' || code === 'Escape') closeAnvil();
    return;
  }
  // 砂轮界面打开时：E / Esc 关闭
  if (grindstoneOpen) {
    if (code === 'KeyE' || code === 'Escape') closeGrindstone();
    return;
  }
  // 锻造台界面打开时：E / Esc 关闭
  if (smithingOpen) {
    if (code === 'KeyE' || code === 'Escape') closeSmithing();
    return;
  }
  // 箱子界面打开时：E / Esc 关闭
  if (chestOpen) {
    if (code === 'KeyE' || code === 'Escape') closeChest();
    else if (/^Digit[1-9]$/.test(code)) selectSlot(parseInt(code[5]) - 1);
    return;
  }
  // 合成界面打开时：E / Esc 关闭
  if (isCraftOpen) {
    if (code === 'KeyE' || code === 'Escape') closeCrafting();
    else if (/^Digit[1-9]$/.test(code)) selectSlot(parseInt(code[5]) - 1);
    return;
  }
  // 物品库打开时：只响应 关闭 / 切格子
  if (invOpen) {
    // 物品库内：E / Esc 都直接关闭并继续游戏（不回主页）
    if (code === 'KeyE' || code === 'Escape') closeInventory(false);
    else if (/^Digit[1-9]$/.test(code)) selectSlot(parseInt(code[5]) - 1);
    return;
  }
  // 面板栈统一分发：熔炉 / 酿造台 / 合成器 / 切石机 / 信标等由面板注册表登记，
  // 不再各自注册 document 级 keydown（此前 5 处监听分散、触屏无法关闭）。
  const stackPanel = topHotkeyPanel();
  if (stackPanel) {
    if (code === 'KeyE' || code === 'Escape') { e.preventDefault(); stackPanel.close?.(); }
    // 数字键切快捷栏：与箱子 / 合成 / 物品库分支对齐（此前熔炉 / 酿造台 / 合成器 /
    // 切石机 / 信标开着时 1-9 被吞）。
    else if (/^Digit[1-9]$/.test(code)) selectSlot(parseInt(code[5]) - 1);
    return;
  }
  // 地图：Esc 关闭（mapOverlay 以 hotkeys:false 登记，不参与上面的面板栈；
  // 此前地图只有 Tab/G 能关，鼠标用户无任何关闭途径）。
  if (mapOpen && code === 'Escape') { e.preventDefault(); toggleMap(); return; }
  // 无原生 Pointer Lock 的内嵌浏览器用 Escape 退出逻辑游玩状态。
  // 必须尊重 defaultPrevented：menus.ts ↔ input.ts 是循环导入，menus.ts 的 document
  // keydown 监听器可能先于本监听器注册并先执行 —— 暂停层按 Esc 时它会 preventDefault()
  // 并把 locked 置 true（继续游戏），本分支若不看 defaultPrevented 就会把刚恢复的
  // 游玩态立刻又退回暂停层（实测复现：同一 keydown 内 resume → pause 往返）。
  if (code === 'Escape' && locked && document.pointerLockElement !== canvas && !e.defaultPrevented) {
    e.preventDefault();
    releaseGameInput(true);
    return;
  }
  if (!e.repeat && (code === 'Tab' || code === 'KeyG') && (locked || mapOpen)) { e.preventDefault(); toggleMap(); return; }
  // 地图标记（D50）：地图打开时 P 在玩家位置加标记 / Shift+P 撤销最后一个
  if (!e.repeat && mapOpen && code === 'KeyP') {
    if (e.shiftKey) {
      const n = mapMarkers().length;
      if (n > 0) { removeMapMarker(n - 1); showToast('已撤销最后一个标记'); }
      return;
    }
    const mk = addMapMarker(player.pos.x, player.pos.z);
    if (mk >= 0) showToast(mk === 0 ? '已放置第 1 个标记' : '已放置第 ' + (mk + 1) + ' 个标记');
    return;
  }
  // 成就页（D98）：L 键开关（面板打开时 E / Esc 关闭）
  if (achvOpen) {
    if (code === 'KeyE' || code === 'Escape') closeAchvPanel();
    return;
  }
  if (code === 'KeyL' && locked) { e.preventDefault(); toggleAchvPanel(); return; }
  // 统计页（R14-C）：J 键开关（与成就页同型）
  if (statsOpen) {
    if (code === 'KeyE' || code === 'Escape') closeStatsPanel();
    return;
  }
  if (code === 'KeyJ' && locked) { e.preventDefault(); toggleStatsPanel(); return; }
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
  // 官方键位：Q 丢弃手中物品
  if (code === 'KeyQ' && !e.repeat) {
    const s = slots[selIdx];
    if (s && s.count > 0) {
      const d = camDir();
      spawnDrop(camera.position.x + d.x * 0.8, camera.position.y - 0.2, camera.position.z + d.z * 0.8,
        s.type, d.x * 7 + player.vel.x, d.z * 7 + player.vel.z, 1.1);
      if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; }
      markSaveDirty();
      updateHotbar(); updateHeld();
    }
  }
  if (/^Digit[1-9]$/.test(code)) { selectSlot(parseInt(code[5]) - 1); return; }
  if (code === 'Slash' && locked && !e.repeat) { e.preventDefault(); openCmdBar(); return; } // 命令条（Day21）
  if (code === 'KeyV' && locked) { toggleGameMode(); return; }
  if (code === 'KeyE' && locked) {
    if (creative) openInventory();
    else openCrafting(); // 生存模式：E 打开合成（配方列表）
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
  // 极速飞行：仅创造且已飞行时按 X 切换；e.repeat 防护长按重复翻转，其余状态忽略不消费。
  if (code === 'KeyX' && !e.repeat) {
    if (creative && flying) {
      const was = fastFlight;
      _setFastFlight(!was);
      showToast(was ? T('toastFastFlyOff') : T('toastFastFlyOn'));
    }
    return;
  }
  keys[code] = true;
});
document.addEventListener('keyup', e => {
  const code = KEY_ALIAS[e.code] || e.code;
  keys[code] = false;
  if (code === 'KeyW') sprintLatch = false; // 松开 W 结束双击疾跑
});
/* —— resize / DPR 变化都要重算像素比 ——
 * 此前 resize 只调 setSize：页面以 DPR=2 初始化后若 DPR 变 1（浏览器缩放 / 跨显示器移动），
 * 画布后备缓冲会停留在 2× 尺寸（1080p 下 14.7M 像素），帧时间从 13ms 恶化到 44ms。
 * setPixelRatio 会按当前逻辑尺寸重算后备缓冲，故必须先于 setSize 调用。 */
function applyRendererSize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(effectivePixelRatio());
  renderer.setSize(innerWidth, innerHeight);
}
window.addEventListener('resize', applyRendererSize);
/* DPR 变化不触发 resize：单独用 matchMedia('(resolution: Xdppx)') 的 change 事件监听。
 * 该查询只匹配一个具体值，故每次变化后按新 DPR 重新挂载。 */
let dprMql: MediaQueryList | null = null;
function onDprChange() {
  if (dprMql) {
    if (dprMql.removeEventListener) dprMql.removeEventListener('change', onDprChange);
    else if (dprMql.removeListener) dprMql.removeListener(onDprChange);
    dprMql = null;
  }
  applyRendererSize();
  armDprWatch();
}
function armDprWatch() {
  if (typeof matchMedia !== 'function' || typeof devicePixelRatio === 'undefined') return;
  dprMql = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
  if (dprMql.addEventListener) dprMql.addEventListener('change', onDprChange);
  else if (dprMql.addListener) dprMql.addListener(onDprChange);
}
armDprWatch();
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseGameInput(false); });

/* ==== 跨模块可写状态 setter（模块化改造自动生成） ==== */
export function _setMouseL(v: boolean) { mouseL = v; }
export function _setMouseR(v: boolean) { mouseR = v; }
