/* 我的世界 — 网页版 · UI 模式单一真源
 *
 * 为什么需要：此前「当前是不是菜单态」散落在 input.ts（overlayEl.style.display）、
 * ui/panels.ts（isAnyPanelOpen）、map.ts（mapOpen）、survival_hud.ts（!creative && !dead）
 * 四处，各自判断。结果是主菜单 / 暂停层面板后面快捷栏、血条、指南针、模式按钮全部透出
 * （实拍 ux-01-menu / ux-08-paused），且 Esc 的处理挂在 #overlay 上 —— 点一下遮罩空白处
 * 焦点落到 body，Esc 就失效了。
 *
 * 现在所有界面状态收敛成一个 html[data-ui-mode]：
 *   boot    启动中（脚本未就绪）
 *   menu    标题主菜单（本次会话尚未进入过游戏）
 *   paused  暂停层（进入过游戏后按 Esc / 失焦）
 *   playing 游玩中（HUD 全显）
 *   panel   面板打开（保留快捷栏 —— 它是玩家唯一的物品栏，合成 / 物品库依赖它；隐藏其余 HUD）
 *   map     地图打开（HUD 全隐）
 *
 * CSS 侧按 data-ui-mode 决定显隐（见 index.html），JS 侧只读 getUiMode()。
 * 本模块零依赖（不 import input / map / panels），避免循环导入。
 */

export type UiMode = 'boot' | 'menu' | 'playing' | 'paused' | 'panel' | 'map';

let mode: UiMode = 'boot';
/** 本次会话是否进入过游戏（区分 menu 与 paused）。 */
let enteredGame = false;
const listeners = new Set<(next: UiMode, prev: UiMode) => void>();

export function getUiMode(): UiMode { return mode; }

/** HUD 外设（血条 / 饥饿 / 经验 / 指南针 / 模式按钮 / 小地图 / 准星）是否应显示：仅游玩态。 */
export function isHudChromeVisible(): boolean { return mode === 'playing'; }

/** 快捷栏是否应显示：游玩态 + 面板态（面板态下它是玩家唯一的物品栏）。 */
export function isHotbarVisible(): boolean { return mode === 'playing' || mode === 'panel'; }

/** 进入过游戏后调用（enterGameInput）：之后的 overlay 归为 paused 而不是 menu。 */
export function markEnteredGame(): void { enteredGame = true; }

/** overlay（主菜单 / 暂停层）应处于的模式。 */
export function overlayMode(): UiMode { return enteredGame ? 'paused' : 'menu'; }

export function setUiMode(next: UiMode): void {
  if (next === mode) return;
  const prev = mode;
  mode = next;
  if (typeof document !== 'undefined') {
    const el = document.documentElement;
    if (el) el.setAttribute('data-ui-mode', next);
  }
  for (const fn of listeners) {
    try { fn(next, prev); } catch { /* 单个监听失败不影响其它 */ }
  }
}

/** 订阅模式变化；返回退订函数。 */
export function onUiMode(fn: (next: UiMode, prev: UiMode) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** 监听 #overlay 的 display，自动推导 menu / paused / playing。
 *  用 MutationObserver 而不是逐处改调用点：overlay 的显隐目前由 input.ts、
 *  ui/panels.ts、touch.ts、crafting.ts、crafter_ui.ts 五处直接写 style.display，
 *  逐处改既容易漏又会与本模块形成新的真源分裂。 */
export function watchOverlayMode(overlay: HTMLElement | null): void {
  if (!overlay || typeof MutationObserver === 'undefined') return;
  const apply = () => {
    // 只认显式 'none'：启动时 overlay 靠 CSS 的 display:flex 显示，style.display 是 ''，
    // 此前判 `=== 'flex'` 会把启动态误判成「已隐藏」→ 直接跳到 playing（实测复现）。
    const shown = overlay.style.display !== 'none';
    // 面板 / 地图由各自模块显式 setUiMode，关闭时经 enterGameInput 回到 playing。
    if (mode === 'panel' || mode === 'map') return;
    if (shown) setUiMode(overlayMode());
    else if (mode === 'menu' || mode === 'paused' || mode === 'boot') setUiMode('playing');
  };
  const mo = new MutationObserver(apply);
  mo.observe(overlay, { attributes: true, attributeFilter: ['style'] });
  apply();
}
