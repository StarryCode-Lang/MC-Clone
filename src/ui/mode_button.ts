/* 我的世界 — 网页版 · R92
 * 生存 / 创造快捷切换按钮（HUD + 触屏共用一份状态与逻辑）+ 视口自适应布局。
 *
 * 为什么需要按钮：此前只有 `V` 键，且 input.ts 的 V 分支要求鼠标已锁定（locked），
 * 在主菜单 / 暂停界面 / 触屏设备上无法切换，玩家也看不到当前模式。
 * 现在：
 *   - HUD 常驻按钮，显示当前模式（生存 · V / 创造 · V），鼠标未锁定时可点；
 *   - 鼠标锁定（游玩中）仍按 V，走 input.ts 既有分支，按钮只作状态显示；
 *   - 未锁定时按 V 也生效（本模块监听，输入框聚焦时跳过，避免误触）；
 *   - 触屏按钮 #tBtnMode 由 touch.ts 调用 toggleGameMode()（触屏时 HUD 按钮由 CSS 隐藏）；
 *   - 所有改模式的路径（V / 按钮 / /gamemode / 读档 / demo）都经 config._setCreative
 *     触发 __syncModeButton，按钮文字与配色始终一致。
 *
 * 自适应（layoutModeButton）：不写死像素位置，按视口实测动态选锚点——
 *   ① 指南针 / debug 文本下方右侧（默认）→ ② 左上角 → ③ 快捷栏上方左侧 → ④ 右下角。
 *   字号 / 内边距 / 最小宽度按 min(vw,vh) 缩放；硬约束是不出视口、不压住指南针、
 *   状态条、快捷栏、经验条与触屏按钮；debug 是 F3 文本（soft），极小窗口允许压在其上。
 *   resize / orientationchange / ResizeObserver(debug 等 HUD 元素) 都会触发重排。
 *
 * 零 DOM 副作用：所有 DOM 访问都在 initModeButton()/layoutModeButton() 里，契约可单独测纯逻辑。
 */
import { creative, T } from '../config';
import { setCreative } from '../creative';

let hudBtn: HTMLButtonElement | null = null;
let touchBtn: HTMLButtonElement | null = null;
let layoutScheduled = false;
const observers: Array<{ disconnect(): void }> = [];

/** 当前模式的短标签（供按钮与契约读取）。 */
export function modeLabel(): string {
  return creative ? T('modeCreative') : T('modeSurvival');
}

/** 同步 HUD / 触屏按钮文字与样式；config._setCreative 会经全局钩子自动调用。 */
export function syncModeButton(): void {
  const label = modeLabel();
  const aria = T('modeToggleAria').replace('{0}', label);
  if (hudBtn) {
    hudBtn.textContent = `${label} · V`;
    hudBtn.classList.toggle('creative', creative);
    hudBtn.setAttribute('aria-label', aria);
  }
  if (touchBtn) {
    touchBtn.textContent = label;
    touchBtn.classList.toggle('active', creative);
    touchBtn.setAttribute('aria-label', aria);
  }
}

/** 切换模式（按钮、触屏、命令都可用；内部复用 creative.setCreative 的 toast / 音效 / 飞行复位）。 */
export function toggleGameMode(): void {
  setCreative(!creative);
  syncModeButton();
}

type Rect = { left: number; top: number; right: number; bottom: number };

const rectOf = (id: string): Rect | null => {
  const el = document.getElementById(id);
  if (!el || el.getBoundingClientRect().width === 0) return null;
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
};
const overlap = (a: Rect, b: Rect): boolean =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** 视口自适应布局（导出供审计脚本显式调用；内部也会自动触发）。
 *  状态条/快捷栏是 bottom 定位：窗口变矮时它们「位置变、尺寸不变」，
 *  ResizeObserver 不会触发，因此这里按视口几何直接算硬约束区，不依赖瞬时测量时序。 */
export function layoutModeButton(): void {
  if (!hudBtn || typeof window === 'undefined') return;
  if (hudBtn.offsetParent === null) return; // 触屏下被 CSS 隐藏
  const vw = window.innerWidth, vh = window.innerHeight;
  if (!(vw > 0 && vh > 0)) return; // 无头契约里 window.innerWidth 可能缺失

  // 尺寸随视口缩放（CSS clamp 是 JS 未就绪时的兜底）
  const font = Math.round(Math.max(11, Math.min(14, Math.min(vw, vh) / 48)));
  const padY = Math.round(Math.max(5, Math.min(9, vh / 100)));
  const padX = Math.round(Math.max(7, Math.min(13, vw / 100)));
  hudBtn.style.fontSize = `${font}px`;
  hudBtn.style.padding = `${padY}px ${padX}px`;
  hudBtn.style.minWidth = `${Math.round(Math.max(72, Math.min(116, vw * 0.09)))}px`;

  const compass = rectOf('compassWrap');
  const debug = rectOf('debug'); // 软约束：默认锚点主动放到它下方（F3 文本可切换）
  const hotbar = rectOf('hotbar');
  const hotbarH = hotbar ? hotbar.bottom - hotbar.top : 62;
  const hotbarTop = hotbar ? hotbar.top : vh - 10 - hotbarH;
  // 状态条 / 经验条：实测优先（CSS 一改不再错位），无实测时回退旧常量。
  const status = rectOf('status');
  const statusH = status ? status.bottom - status.top : 44;
  const statusTop = status ? status.top : vh - 94 - 44; // #status: bottom:94px; height:44px
  const xpBar = rectOf('xpBar');

  const blockers: Rect[] = [];
  if (compass) blockers.push(compass);
  const nav = rectOf('navWrap');
  if (nav) blockers.push(nav);
  if (status) blockers.push(status);
  else blockers.push({ left: (vw - 384) / 2, top: statusTop, right: (vw + 384) / 2, bottom: statusTop + statusH });
  if (xpBar) blockers.push(xpBar);
  if (hotbar) blockers.push(hotbar);
  else blockers.push({ left: (vw - 494) / 2, top: hotbarTop, right: (vw + 494) / 2, bottom: hotbarTop + hotbarH });
  for (const id of ['tBtnMode', 'tBtnPause', 'tBtnInventory']) {
    const r = rectOf(id);
    if (r) blockers.push(r);
  }

  const gap = Math.max(6, Math.min(12, Math.round(vh * 0.012)));
  const edge = Math.max(8, Math.min(14, Math.round(vw * 0.01)));
  const below = Math.round(Math.max(compass?.bottom ?? 86, debug?.bottom ?? 0) + gap);

  type Anchor = { top?: number; right?: number; left?: number; bottom?: number };
  const anchors: Anchor[] = [
    { top: below, right: edge },                                   // ① 默认：指南针/debug 下方右侧
    { top: Math.round(edge), left: Math.round(edge) },              // ② 左上角（矮窗口退路）
    { bottom: Math.round(hotbarH + 16), left: Math.round(edge) },   // ③ 快捷栏上方左侧
    { bottom: Math.round(hotbarH + 16), right: edge },               // ④ 快捷栏上方右侧
  ];

  let chosen = -1;
  for (let ai = 0; ai < anchors.length; ai++) {
    const a = anchors[ai]!;
    // 未使用的方向必须显式写 auto：只清空内联样式会让 CSS 的 right/top 兜底继续生效，
    // 左右同时约束会把按钮拉成整行宽，所有备选锚点都会被误判为冲突。
    hudBtn.style.top = a.top === undefined ? 'auto' : `${a.top}px`;
    hudBtn.style.right = a.right === undefined ? 'auto' : `${a.right}px`;
    hudBtn.style.left = a.left === undefined ? 'auto' : `${a.left}px`;
    hudBtn.style.bottom = a.bottom === undefined ? 'auto' : `${a.bottom}px`;
    const r = rectOf('btnMode');
    if (!r) continue;
    const inView = r.left >= 0 && r.top >= 0 && r.right <= vw && r.bottom <= vh;
    if (inView && !blockers.some(b => overlap(r, b))) { chosen = ai; break; }
  }
  (globalThis as Record<string, unknown>).__mcLayoutDebug = { vw, vh, statusTop, hotbarTop, below, chosen, blockers: blockers.length };
  if (chosen >= 0) return;
  // 所有锚点都冲突（极端小窗）：退回第一个，保证仍在视口内可见。
  const first = anchors[0]!;
  hudBtn.style.top = `${first.top}px`;
  hudBtn.style.right = `${first.right}px`;
  hudBtn.style.left = 'auto';
  hudBtn.style.bottom = 'auto';
}

/** rAF 节流，避免 resize/ResizeObserver 连续触发时重复测量。 */
function scheduleLayout(): void {
  if (layoutScheduled) return;
  layoutScheduled = true;
  const run = () => { layoutScheduled = false; layoutModeButton(); };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
  else setTimeout(run, 16);
}

/** 由 main.ts 在渲染器启动前调用一次；幂等。 */
export function initModeButton(): void {
  hudBtn = document.getElementById('btnMode') as HTMLButtonElement | null;
  touchBtn = document.getElementById('tBtnMode') as HTMLButtonElement | null;
  if (hudBtn) {
    hudBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation(); // 不触发画布点击（避免顺手放置/破坏方块）
      toggleGameMode();
    });
  }
  // 未锁定时的 V：input.ts 的 V 分支只在 locked 生效，这里补齐主菜单/暂停界面。
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyV' || e.repeat) return;
    if (document.pointerLockElement) return; // 锁定态交给 input.ts
    // 逻辑游玩态（内嵌浏览器拿不到原生指针锁，但 locked=true）也交给 input.ts，
    // 否则两处监听同时翻转 → 按 V 没反应。
    const docEl = document.documentElement as HTMLElement | null;
    if (docEl && docEl.classList && docEl.classList.contains('game-input')) return;
    const ae = document.activeElement;
    if (ae instanceof HTMLInputElement || ae instanceof HTMLTextAreaElement || ae instanceof HTMLSelectElement) return;
    e.preventDefault();
    toggleGameMode();
  });
  (globalThis as Record<string, unknown>).__syncModeButton = syncModeButton;
  (globalThis as Record<string, unknown>).__mcLayoutModeButton = layoutModeButton; // 审计脚本可显式触发
  syncModeButton();

  if (typeof window !== 'undefined') {
    window.addEventListener('resize', scheduleLayout, { passive: true });
    window.addEventListener('orientationchange', scheduleLayout, { passive: true });
    // debug 文本换行数随窗口/内容变化，状态条与快捷栏也会缩放：尺寸一变就重排。
    if (typeof ResizeObserver !== 'undefined') {
      for (const id of ['debug', 'compassWrap', 'status', 'hotbar', 'xpBar']) {
        const el = document.getElementById(id);
        if (!el) continue;
        const ro = new ResizeObserver(scheduleLayout);
        ro.observe(el);
        observers.push(ro);
      }
    }
    scheduleLayout();
  }
}
