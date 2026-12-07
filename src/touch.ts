/*
 * 移动端触控：左侧静态模拟摇杆 + 右侧滑动视角 + 独立动作按钮。
 * 布局参考 Minecraft Bedrock 的 Joystick & aim crosshair 操作模型。
 */
import { keys, player } from './player';
import { T, _setFastFlight, _setFlying, creative, fastFlight, flying, touchSens } from './config';
import { IS_TOUCH_DEVICE } from './device';
import { resetTouchMove, setTouchMove, touchMove } from './touch_state';
import { _setMouseL, _setMouseR, locked, overlayEl, releaseGameInput } from './input';
import { setUiMode } from './ui/mode';
import { fireHeldBow, _setPlaceTimer } from './interaction';
import { initAudio } from './audio';
import { closeCrafting, isCraftOpen, openCrafting } from './crafting';
import { closeInventory, invOpen, openInventory, showToast } from './creative';
import { toggleGameMode, modeLabel } from './ui/mode_button'; // R92：生存/创造快捷按钮
import { chestOpen, closeChest } from './chest';
import { closeTrading, tradingOpen } from './trading';
import { closeFurnace, furnaceOpen } from './furnace';
import { mapOpen, toggleMap } from './map';
import { markGameStarted } from './save';
import { closeTopPanel, isAnyPanelOpen } from './ui/panels';

export const IS_TOUCH = IS_TOUCH_DEVICE;
export let touchPlaying = false;

if (IS_TOUCH) {
  const css = document.createElement('style');
  css.textContent = `
    html.touch-capable, html.touch-capable body { overscroll-behavior:none; touch-action:none; }
    html.touch-capable #game, html.touch-capable #hud { touch-action:none; }
    html.touch-input #crosshair { display:block; }
    #touchUI { position:fixed; inset:0; z-index:var(--z-touch); display:none; pointer-events:none;
      padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
    #touchUI button { appearance:none; -webkit-tap-highlight-color:transparent; font-family:inherit; }
    #joyBase { position:absolute; left:max(18px, env(safe-area-inset-left));
      bottom:max(94px, calc(env(safe-area-inset-bottom) + 76px)); width:clamp(116px, 25vw, 148px);
      aspect-ratio:1; border-radius:50%; border:2px solid rgba(255,255,255,.5);
      background:radial-gradient(circle, rgba(255,255,255,.08) 0 42%, rgba(0,0,0,.38) 43% 100%);
      box-shadow:0 2px 10px rgba(0,0,0,.4); pointer-events:auto; touch-action:none; }
    #joyBase.active { border-color:rgba(255,255,255,.85);
      background:radial-gradient(circle, rgba(255,255,255,.16) 0 42%, rgba(0,0,0,.5) 43% 100%);
      box-shadow:0 2px 14px rgba(0,0,0,.55); }
    #joyKnob { position:absolute; left:50%; top:50%; width:42%; aspect-ratio:1; border-radius:50%;
      transform:translate(-50%,-50%); background:rgba(232,238,242,.7); border:2px solid rgba(255,255,255,.8);
      box-shadow:0 2px 8px rgba(0,0,0,.45); pointer-events:none; }
    .tbtn { position:absolute; min-width:58px; height:58px; padding:0 9px; border-radius:16px;
      pointer-events:auto; touch-action:none; background:rgba(20,24,28,.58); border:2px solid rgba(255,255,255,.55);
      color:var(--ui-text); font-family:var(--font-ui); font-size:13px; font-weight:800;
      display:flex; align-items:center; justify-content:center;
      text-shadow:1px 2px 0 #000; box-shadow:0 2px 7px rgba(0,0,0,.42);
      transition:background var(--dur-fast) var(--ease-ui), transform var(--dur-fast) var(--ease-ui); }
    .tbtn.active, .tbtn:active { background:rgba(205,218,225,.58); transform:scale(.94); }
    #tBtnMine { right:max(96px, calc(env(safe-area-inset-right) + 96px)); bottom:max(116px, calc(env(safe-area-inset-bottom) + 98px)); }
    #tBtnUse { right:max(20px, env(safe-area-inset-right)); bottom:max(92px, calc(env(safe-area-inset-bottom) + 74px)); }
    #tBtnJump { right:max(22px, env(safe-area-inset-right)); bottom:max(166px, calc(env(safe-area-inset-bottom) + 148px)); }
    #tBtnSneak { right:max(96px, calc(env(safe-area-inset-right) + 96px)); bottom:max(190px, calc(env(safe-area-inset-bottom) + 172px)); }
    #tBtnSprint { left:max(42px, calc(env(safe-area-inset-left) + 42px)); bottom:max(246px, calc(env(safe-area-inset-bottom) + 228px)); min-width:62px; height:46px; }
    #tBtnFast { left:max(112px, calc(env(safe-area-inset-left) + 112px)); bottom:max(246px, calc(env(safe-area-inset-bottom) + 228px)); min-width:62px; height:46px; }
    /* 右上角按钮组：排在指南针（#compassWrap：right 10u + 72u 见方）左侧。指南针左边缘
       距右 = max(14px,env) + 82u，所以暂停键的右边缘还要再让 8px 间距；物品键再让出
       暂停键自身 48px + 8px。此前写成 +82u（漏了暂停键宽度）导致暂停键仍压在指南针上。 */
    #tBtnInventory { right:calc(max(14px, env(safe-area-inset-right)) + 82 * var(--u) + 64px); top:max(14px, env(safe-area-inset-top)); }
    #tBtnPause { right:calc(max(14px, env(safe-area-inset-right)) + 82 * var(--u) + 8px); top:max(14px, env(safe-area-inset-top)); min-width:48px; width:48px; }
    #tBtnMode { left:max(14px, env(safe-area-inset-left)); top:max(14px, env(safe-area-inset-top));
      min-width:clamp(64px, 9vw, 88px); height:clamp(40px, 6vh, 50px); font-size:clamp(11px, 1.4vw, 13px); }
    #touchModalClose { position:fixed; right:max(14px, env(safe-area-inset-right)); top:max(14px, env(safe-area-inset-top));
      z-index:var(--z-modal); display:none; min-height:46px; padding:0 16px; border-radius:8px; border:2px solid #aaa;
      background:rgba(20,24,28,.92); color:white; font-weight:700; font-size:14px; font-family:var(--font-ui);
      touch-action:manipulation; }
    #touchRotate { position:fixed; inset:0; z-index:var(--z-block); display:none; pointer-events:auto; align-items:center;
      justify-content:center; flex-direction:column; gap:14px; padding:28px; text-align:center;
      background:radial-gradient(circle at 50% 42%, #263442 0, #101820 45%, #05080b 100%); color:#fff; }
    #touchRotate .rotateIcon { width:78px; height:46px; border:4px solid #dce6ec; border-radius:10px;
      transform:rotate(-8deg); box-shadow:0 0 20px rgba(185,220,242,.2); }
    #touchRotate strong { font-size:clamp(23px, 7vw, 34px); letter-spacing:3px; }
    #touchRotate span { color:#c3ced5; font-size:14px; }
    @media (max-width:560px) {
      #hotbar { transform:translateX(-50%) scale(.70); transform-origin:bottom center; bottom:max(4px, env(safe-area-inset-bottom)); }
      #tooltip { bottom:118px; }
      /* 经验条与状态行跟随缩小的快捷栏一起上移（触屏竖排 HUD 空间更紧） */
      #xpBar { transform:translateX(-50%) scale(.70); transform-origin:bottom center;
        bottom:max(46px, calc(env(safe-area-inset-bottom) + 44px)); }
      #status { transform:translateX(-50%) scale(.82); transform-origin:bottom center;
        bottom:max(70px, calc(env(safe-area-inset-bottom) + 66px)); }
      :is(#invPanel, #chestPanel, #craftPanel, #furnacePanel, #brewPanel, #enchantPanel, #anvilPanel,
          #grindstonePanel, #smithingPanel, #tradePanel, #crafterPanel, #stonecutterPanel) {
        width:calc(100vw - 12px); max-width:calc(100vw - 12px);
        max-height:calc(100vh - 12px); box-sizing:border-box; padding:56px 8px 12px; overflow:auto; }
      #invGrid { grid-template-columns:repeat(6, 42px); gap:3px; }
      #invGrid .invSlot { width:40px; height:40px; }
      #invGrid .invSlot canvas { width:36px; height:36px; }
      #chestGrid, #chestInvRow, #furnaceInvRow, #brewInvRow {
        grid-template-columns:repeat(9, 36px) !important; gap:2px !important; }
      #chestGrid .invSlot, #chestInvRow .invSlot, #furnacePanel .invSlot, #brewPanel .invSlot { width:34px; height:34px; }
      #chestGrid .invSlot canvas, #chestInvRow .invSlot canvas, #furnacePanel .invSlot canvas, #brewPanel .invSlot canvas { width:30px; height:30px; }
      #craftList { min-width:0; width:100%; }
      .tbtn { min-width:54px; height:54px; font-size:12px; }
      #joyBase { bottom:max(80px, calc(env(safe-area-inset-bottom) + 62px)); }
      #tBtnMine { right:86px; bottom:105px; }
      #tBtnUse { right:16px; bottom:82px; }
      #tBtnJump { right:18px; bottom:149px; }
      #tBtnSneak { right:86px; bottom:172px; }
      #tBtnSprint { bottom:210px; }
      #tBtnFast { bottom:210px; }
    }
    @media (orientation:portrait) and (max-width:560px) {
      #joyBase { width:116px; left:14px; }
      #tBtnSprint { left:40px; }
      #tBtnFast { left:104px; }
    }
    @media (max-height:500px) {
      #joyBase { width:112px; bottom:58px; }
      #xpBar { bottom:max(38px, calc(env(safe-area-inset-bottom) + 36px)); }
      #status { bottom:max(60px, calc(env(safe-area-inset-bottom) + 56px)); }
      #tBtnSprint { left:40px; bottom:176px; }
      #tBtnFast { left:104px; bottom:176px; }
      #tBtnMine { right:84px; bottom:78px; }
      #tBtnUse { right:14px; bottom:58px; }
      #tBtnJump { right:14px; bottom:126px; }
      #tBtnSneak { right:84px; bottom:146px; }
    }
  `;
  document.head.appendChild(css);
  document.documentElement.classList.add('touch-capable');

  const ui = document.createElement('div');
  ui.id = 'touchUI';
  ui.setAttribute('aria-label', 'Touch controls');
  ui.innerHTML = `
    <div id="joyBase" role="application" aria-label="${T('hMoveD')}"><div id="joyKnob"></div></div>
    <button class="tbtn" id="tBtnSprint" aria-label="${T('tSprint')}">» ${T('tSprint')}</button>
    <button class="tbtn" id="tBtnFast" aria-label="${T('tFastD')}">${T('tFast')}</button>
    <button class="tbtn" id="tBtnMine" aria-label="${T('tMine')}">${T('tMine')}</button>
    <button class="tbtn" id="tBtnUse" aria-label="${T('tUse')}">${T('tUse')}</button>
    <button class="tbtn" id="tBtnJump" aria-label="${T('tJump')}">▲ ${T('tJump')}</button>
    <button class="tbtn" id="tBtnSneak" aria-label="${T('tSneak')}">▼ ${T('tSneak')}</button>
    <button class="tbtn" id="tBtnInventory" aria-label="${T('tInventory')}">${T('tInventory')}</button>
    <button class="tbtn" id="tBtnPause" aria-label="${T('tPause')}">Ⅱ</button>
    <button class="tbtn" id="tBtnMode" aria-label="${T('tModeAria')}">${modeLabel()}</button>
  `;
  document.getElementById('hud')!.appendChild(ui);

  const modalClose = document.createElement('button');
  modalClose.id = 'touchModalClose';
  modalClose.textContent = T('tClose');
  document.body.appendChild(modalClose);

  const rotateGate = document.createElement('div');
  rotateGate.id = 'touchRotate';
  rotateGate.innerHTML = `<div class="rotateIcon" aria-hidden="true"></div><strong>${T('tRotateTitle')}</strong><span>${T('tRotateHint')}</span>`;
  rotateGate.setAttribute('role', 'status');
  document.body.appendChild(rotateGate);

  function refreshTouchLabels() {
    button('tBtnSprint').textContent = `» ${T('tSprint')}`;
    button('tBtnFast').textContent = T('tFast');
    button('tBtnFast').setAttribute('aria-label', T('tFastD'));
    button('tBtnMine').textContent = T('tMine');
    button('tBtnUse').textContent = T('tUse');
    button('tBtnJump').textContent = `▲ ${T('tJump')}`;
    button('tBtnSneak').textContent = `▼ ${T('tSneak')}`;
    button('tBtnInventory').textContent = T('tInventory');
    button('tBtnMode').textContent = modeLabel();
    modalClose.textContent = T('tClose');
    rotateGate.querySelector('strong')!.textContent = T('tRotateTitle');
    rotateGate.querySelector('span')!.textContent = T('tRotateHint');
  }

  const joyBase = document.getElementById('joyBase') as HTMLElement;
  const joyKnob = document.getElementById('joyKnob') as HTMLElement;
  let joyId = -1;
  let joyCx = 0;
  let joyCy = 0;
  let joyRadius = 1;
  let sprintLatched = false;

  function applyJoystick(clientX: number, clientY: number) {
    const dx = clientX - joyCx;
    const dy = clientY - joyCy;
    const raw = Math.hypot(dx, dy);
    const scale = raw > joyRadius ? joyRadius / raw : 1;
    const nx = dx * scale / joyRadius;
    const ny = dy * scale / joyRadius;
    const dead = 0.13;
    const remap = (v: number) => Math.abs(v) <= dead ? 0 : Math.sign(v) * (Math.abs(v) - dead) / (1 - dead);
    const strafe = remap(nx);
    const forward = remap(-ny);
    const autoSprint = forward > .86 && raw >= joyRadius * .92;
    setTouchMove(strafe, forward, sprintLatched || autoSprint);
    joyKnob.style.transform = `translate(calc(-50% + ${nx * joyRadius}px), calc(-50% + ${ny * joyRadius}px))`;
    joyBase.classList.toggle('active', raw > joyRadius * .15);
  }

  joyBase.addEventListener('pointerdown', (e) => {
    if (!touchPlaying || joyId !== -1) return;
    joyId = e.pointerId;
    const r = joyBase.getBoundingClientRect();
    joyCx = r.left + r.width / 2;
    joyCy = r.top + r.height / 2;
    joyRadius = r.width * .36;
    try { joyBase.setPointerCapture(e.pointerId); } catch { /* 合成事件或旧浏览器 */ }
    applyJoystick(e.clientX, e.clientY);
    e.preventDefault();
  });
  joyBase.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyId) return;
    applyJoystick(e.clientX, e.clientY);
    e.preventDefault();
  });
  const endJoystick = (e: PointerEvent) => {
    if (e.pointerId !== joyId) return;
    joyId = -1;
    setTouchMove(0, 0, sprintLatched);
    joyKnob.style.transform = 'translate(-50%,-50%)';
    joyBase.classList.remove('active');
  };
  joyBase.addEventListener('pointerup', endJoystick);
  joyBase.addEventListener('pointercancel', endJoystick);

  let lookId = -1;
  let lookX = 0;
  let lookY = 0;
  let lookCapture: Element | null = null;
  const lookYawPerPixel = () => Math.PI * 1.65 / Math.max(360, innerWidth) * touchSens();
  const lookPitchPerPixel = () => Math.PI * 1.10 / Math.max(240, innerHeight) * touchSens();
  function applyLook(clientX: number, clientY: number) {
    player.yaw -= (clientX - lookX) * lookYawPerPixel();
    player.pitch -= (clientY - lookY) * lookPitchPerPixel();
    player.pitch = Math.max(-1.55, Math.min(1.55, player.pitch));
    lookX = clientX;
    lookY = clientY;
  }
  document.addEventListener('pointerdown', (e) => {
    if (!touchPlaying || anyModalOpen() || lookId !== -1 || e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement;
    if (target.closest('#joyBase, .tbtn, #touchModalClose, #miniMapButton, #mapOverlay, button, input, select, textarea') || e.clientX < innerWidth * .34) return;
    lookId = e.pointerId;
    lookX = e.clientX;
    lookY = e.clientY;
    lookCapture = target;
    try { (lookCapture as HTMLElement).setPointerCapture?.(e.pointerId); } catch { /* Safari / 合成事件 */ }
    e.preventDefault();
  }, { passive: false });
  document.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookId || !touchPlaying) return;
    const coalesced = e.getCoalescedEvents?.();
    const samples = coalesced && coalesced.length ? coalesced : [e];
    for (const sample of samples) applyLook(sample.clientX, sample.clientY);
    e.preventDefault();
  }, { passive: false });
  const endLook = (e: PointerEvent) => {
    if (e.pointerId !== lookId) return;
    try { (lookCapture as HTMLElement | null)?.releasePointerCapture?.(e.pointerId); } catch { /* ignore */ }
    lookId = -1;
    lookCapture = null;
  };
  document.addEventListener('pointerup', endLook);
  document.addEventListener('pointercancel', endLook);

  function button(id: string) { return document.getElementById(id) as HTMLButtonElement; }
  function bindHold(id: string, down: () => void, up: () => void) {
    const el = button(id);
    let activePointer = -1;
    el.addEventListener('pointerdown', (e) => {
      if (!touchPlaying || activePointer !== -1) return;
      activePointer = e.pointerId;
      el.classList.add('active');
      try { el.setPointerCapture(e.pointerId); } catch { /* 合成事件或旧浏览器 */ }
      down();
      e.preventDefault();
    });
    const finish = (e: PointerEvent) => {
      if (e.pointerId !== activePointer) return;
      activePointer = -1;
      el.classList.remove('active');
      up();
      e.preventDefault();
    };
    el.addEventListener('pointerup', finish);
    el.addEventListener('pointercancel', finish);
  }

  bindHold('tBtnMine', () => _setMouseL(true), () => _setMouseL(false));
  bindHold('tBtnUse', () => { _setMouseR(true); _setPlaceTimer(0); }, () => { _setMouseR(false); fireHeldBow(); });
  let lastJumpTap = 0;
  bindHold('tBtnJump', () => {
    const now = performance.now();
    if (creative && now - lastJumpTap < 280) {
      _setFlying(!flying);
      player.vel.y = 0;
      showToast(flying ? T('toastFlyOn') : T('toastFlyOff'));
      lastJumpTap = 0;
      button('tBtnFast').classList.toggle('active', flying && fastFlight);
    } else lastJumpTap = now;
    keys.Space = true;
  }, () => { keys.Space = false; });
  bindHold('tBtnSneak', () => { touchMove.sneak = true; keys.ControlLeft = true; }, () => { touchMove.sneak = false; keys.ControlLeft = false; });

  button('tBtnSprint').addEventListener('pointerdown', (e) => {
    sprintLatched = !sprintLatched;
    touchMove.sprint = sprintLatched || touchMove.forward > .86;
    button('tBtnSprint').classList.toggle('active', sprintLatched);
    e.preventDefault();
  });

  // 极速飞行触屏开关：与键盘 X 同一状态；仅创造且已飞行时可切换。
  button('tBtnFast').addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!touchPlaying) return;
    if (!creative || !flying) return;
    const was = fastFlight;
    _setFastFlight(!was);
    button('tBtnFast').classList.toggle('active', !was);
    showToast(was ? T('toastFastFlyOff') : T('toastFastFlyOn'));
  });

  function clearActions() {
    _setMouseL(false);
    _setMouseR(false);
    keys.Space = false;
    keys.ControlLeft = false;
    resetTouchMove();
    sprintLatched = false;
    _setFastFlight(false); // 暂停 / 面板 / 失焦 / 页面隐藏统一复位极速飞行
    joyId = lookId = -1;
    joyKnob.style.transform = 'translate(-50%,-50%)';
    for (const el of ui.querySelectorAll('.active')) el.classList.remove('active');
  }

  // 面板清单统一走注册表（此前手写清单漏了交易/锻造/合成器等，触屏打开这些面板时
  // 摇杆仍叠在面板上、关闭按钮不出现）。
  function anyModalOpen() { return isAnyPanelOpen(); }
  function isLandscape() { return innerWidth > innerHeight; }
  function refreshTouchUI() {
    const modal = anyModalOpen();
    const landscape = isLandscape();
    rotateGate.style.display = landscape ? 'none' : 'flex';
    ui.style.display = touchPlaying && !modal && landscape ? 'block' : 'none';
    modalClose.style.display = touchPlaying && modal && landscape ? 'block' : 'none';
    document.documentElement.classList.toggle('touch-input', touchPlaying && !modal && landscape);
    button('tBtnFast').classList.toggle('active', fastFlight);
  }

  button('tBtnInventory').addEventListener('pointerdown', (e) => {
    clearActions();
    releaseGameInput(false);
    if (creative) openInventory(); else openCrafting();
    refreshTouchUI();
    e.preventDefault();
  });

  modalClose.addEventListener('click', () => {
    closeTopPanel(); // 统一关闭最近打开的面板（注册表）
    refreshTouchUI();
  });

  function pauseTouch() {
    clearActions();
    touchPlaying = false;
    releaseGameInput(false);
    overlayEl.style.display = 'flex';
    setUiMode('paused'); // 与入口同因：不依赖异步 MutationObserver
    const play = document.getElementById('btnPlay') as HTMLButtonElement;
    play.dataset.started = '1';
    play.textContent = T('continueGame');
    refreshTouchUI();
  }
  button('tBtnPause').addEventListener('pointerdown', (e) => { pauseTouch(); e.preventDefault(); });
  // R92：触屏模式切换（点击即切，不进入 hold 逻辑，避免与视角滑动冲突）
  button('tBtnMode').addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    toggleGameMode();
    button('tBtnFast').classList.toggle('active', fastFlight);
  });

  const modalObserver = new MutationObserver(() => {
    if (anyModalOpen()) clearActions();
    refreshTouchUI();
  });
  // 面板显隐全部走 .open 类 / display 变化：逐个登记，避免漏掉新面板
  for (const id of ['invPanel', 'craftPanel', 'chestPanel', 'furnacePanel', 'brewPanel', 'enchantPanel',
    'anvilPanel', 'grindstonePanel', 'smithingPanel', 'tradePanel', 'crafterPanel', 'stonecutterPanel',
    'mapOverlay']) {
    const el = document.getElementById(id);
    if (el) modalObserver.observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
  }
  // 动态创建的浮层（信标等）挂在 body 上：监听 body 的直接子节点增删
  if (document.body) modalObserver.observe(document.body, { childList: true });

  document.getElementById('btnPlay')!.addEventListener('click', () => {
    if (touchPlaying) return;
    touchPlaying = true;
    initAudio();
    markGameStarted();
    overlayEl.style.display = 'none';
    // 同步切到 playing：overlay 的 MutationObserver 是异步回调，而触屏自检 / 玩家在
    // 同一帧内就会去取 #joyBase 的 rect。此前这里只写 inline display，data-ui-mode
    // 仍是 boot/menu → `html[data-ui-mode="menu"] #touchUI{display:none!important}`
    // 让 #touchUI 计算宽度为 0，摇杆半径 0 → forward 变 NaN（TOUCH:analog-joystick:FAIL）。
    setUiMode('playing');
    const orientation = screen.orientation as ScreenOrientation & { lock?: (mode: 'landscape') => Promise<void> };
    try { orientation.lock?.('landscape').catch(() => {}); } catch { /* 浏览器不支持时由旋转提示兜底 */ }
    refreshTouchUI();
  });

  if (new URLSearchParams(location.search).get('touchpreview') === '1') {
    window.setTimeout(() => (document.getElementById('btnPlay') as HTMLButtonElement).click(), 500);
  }

  window.addEventListener('blur', clearActions);
  window.addEventListener('resize', refreshTouchUI);
  screen.orientation?.addEventListener?.('change', refreshTouchUI);
  window.addEventListener('pagehide', clearActions);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearActions(); });
  document.addEventListener('mcc-languagechange', refreshTouchLabels);

  window.__MCC_TOUCH__ = {
    state: () => ({ ...touchMove, touchPlaying, locked, flying, fastFlight }),
    pause: pauseTouch,
    refresh: refreshTouchUI,
  };

  if (new URLSearchParams(location.search).get('touchtest') === '1') {
    window.setTimeout(() => runEmbeddedTouchAudit(), 600);
  }

  function runEmbeddedTouchAudit() {
    const results: string[] = [];
    const check = (name: string, ok: boolean, detail = '') => results.push(`TOUCH:${name}:${ok ? 'PASS' : 'FAIL'}${detail ? ':' + detail : ''}`);
    const pe = (type: string, target: Element, id: number, x: number, y: number) => target.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y,
    }));

    const finish = () => {
      const out = document.createElement('pre');
      out.id = 'touchtestlog';
      out.textContent = results.join('\n') + '\nTOUCH:DONE';
      document.body.appendChild(out);
    };
    refreshTouchUI();
    if (!isLandscape()) {
      check('portrait-rotate-gate', rotateGate.style.display === 'flex' && ui.style.display === 'none');
      finish();
      return;
    }

    (document.getElementById('btnPlay') as HTMLButtonElement).click();
    check('entry', touchPlaying && !locked && ui.style.display === 'block');
    const jr = joyBase.getBoundingClientRect();
    pe('pointerdown', joyBase, 11, jr.left + jr.width / 2, jr.top + jr.height / 2);
    pe('pointermove', joyBase, 11, jr.left + jr.width / 2, jr.top + 1);
    check('analog-joystick', touchMove.forward > .8 && touchMove.sprint, `f=${touchMove.forward.toFixed(2)}`);
    pe('pointerup', joyBase, 11, jr.left + jr.width / 2, jr.top + 1);
    check('joystick-release', touchMove.forward === 0 && !touchMove.sprint);

    const yaw = player.yaw;
    const canvas = document.getElementById('game')!;
    const lookStartX = innerWidth * .55;
    const lookEndX = innerWidth * .80;
    pe('pointerdown', canvas, 12, lookStartX, innerHeight * .42);
    for (let i = 1; i <= 5; i++) pe('pointermove', canvas, 12, lookStartX + (lookEndX - lookStartX) * i / 5, innerHeight * .42);
    pe('pointerup', canvas, 12, lookEndX, innerHeight * .42);
    const expectedYaw = (lookEndX - lookStartX) * lookYawPerPixel();
    const actualYaw = Math.abs(player.yaw - yaw);
    check('swipe-look-sync', Math.abs(actualYaw - expectedYaw) < .02 && actualYaw > .8, `actual=${actualYaw.toFixed(2)},expected=${expectedYaw.toFixed(2)}`);

    const jump = button('tBtnJump');
    pe('pointerdown', jump, 13, 0, 0);
    check('jump-hold', keys.Space === true);
    pe('pointerup', jump, 13, 0, 0);
    check('jump-release', keys.Space === false);

    const sneak = button('tBtnSneak');
    pe('pointerdown', sneak, 14, 0, 0);
    check('sneak-descend', touchMove.sneak && keys.ControlLeft);
    pe('pointerup', sneak, 14, 0, 0);

    const mine = button('tBtnMine');
    pe('pointerdown', mine, 15, 0, 0);
    check('attack-hold', mine.classList.contains('active'));
    pe('pointerup', mine, 15, 0, 0);

    const controls = [...ui.querySelectorAll<HTMLElement>('.tbtn, #joyBase')];
    const within = controls.every((el) => {
      const r = el.getBoundingClientRect();
      return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
    });
    const actionRects = ['tBtnPause', 'tBtnInventory', 'tBtnMode', 'tBtnUse', 'tBtnJump'].map(id => {
      const r = button(id).getBoundingClientRect();
      return `${id}=${Math.round(r.left)},${Math.round(r.right)}`;
    }).join(';');
    check('responsive-bounds', within, `${innerWidth}x${innerHeight};${actionRects}`);
    // 右上角：暂停 / 物品键必须在指南针左侧且彼此不重叠（此前只查「在屏内」，重叠也能过）
    {
      const rect = (id: string) => document.getElementById(id)!.getBoundingClientRect();
      const overlap = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const cp = document.getElementById('compassWrap');
      const pauseR = rect('tBtnPause');
      const invR = rect('tBtnInventory');
      const clear = (!cp || !overlap(pauseR, cp.getBoundingClientRect())) && !overlap(pauseR, invR);
      check('topright-no-overlap', clear, `pause=${Math.round(pauseR.left)},${Math.round(pauseR.right)} inv=${Math.round(invR.left)},${Math.round(invR.right)}`);
    }
    check('crosshair', document.documentElement.classList.contains('touch-input') && getComputedStyle(document.getElementById('crosshair')!).display !== 'none');
    check('desktop-isolation', !locked && document.pointerLockElement == null);

    const inventory = button('tBtnInventory');
    pe('pointerdown', inventory, 16, 0, 0);
    check('mobile-inventory', anyModalOpen() && ui.style.display === 'none' && modalClose.style.display === 'block');
    modalClose.click();
    check('mobile-inventory-close', !anyModalOpen() && ui.style.display === 'block');

    const pause = button('tBtnPause');
    pe('pointerdown', pause, 18, 0, 0);
    check('pause', !touchPlaying && overlayEl.style.display === 'flex' && ui.style.display === 'none');
    (document.getElementById('btnPlay') as HTMLButtonElement).click();
    check('resume', touchPlaying && overlayEl.style.display === 'none' && ui.style.display === 'block');

    clearActions();
    finish();
  }
}
