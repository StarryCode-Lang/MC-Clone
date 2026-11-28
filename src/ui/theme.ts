/* 我的世界 — 网页版 · 界面设计 token 读取层（零依赖）
 *
 * 唯一真源是 index.html 顶部的 `:root` token 块（面板 / 按钮 / 输入 / 格子 /
 * 字体 / 语义色 / 动效时长 / 层级）。本模块只提供：
 *   1. token 名的常量（避免各处硬编码字符串写错）；
 *   2. 在 JS 里读回 token 计算值的 helper（JS 自建 UI 时与 CSS 保持同一套值）；
 *   3. 少量共享色值（JS 画布绘制用的语义色）。
 *
 * 依赖：无（不 import three / 不访问 DOM 模块级状态），可安全进 node 契约。
 */

/** CSS 自定义属性名（与 index.html 的 :root 一一对应）。 */
export const UI_VAR = {
  panelBg: '--ui-panel-bg',
  panelBorder: '--ui-panel-border',
  panelRadius: '--ui-panel-radius',
  panelPad: '--ui-panel-pad',
  panelGap: '--ui-panel-gap',
  btnBg: '--ui-btn-bg',
  btnBgHover: '--ui-btn-bg-hover',
  btnGhostBg: '--ui-btn-ghost-bg',
  btnGhostBorder: '--ui-btn-ghost-border',
  btnPrimaryBg: '--ui-btn-primary-bg',
  btnPrimaryBorder: '--ui-btn-primary-border',
  inputBg: '--ui-input-bg',
  inputBorder: '--ui-input-border',
  inputText: '--ui-input-text',
  inputPlaceholder: '--ui-input-placeholder',
  slot: '--ui-slot',
  slotBg: '--ui-slot-bg',
  slotBorder: '--ui-slot-border',
  slotHoverBg: '--ui-slot-hover-bg',
  text: '--ui-text',
  textDim: '--ui-text-dim',
  textMute: '--ui-text-mute',
  textAccent: '--ui-text-accent',
  textGold: '--ui-text-gold',
  textDanger: '--ui-text-danger',
  fontUi: '--font-ui',
  fontMono: '--font-mono',
  durFast: '--dur-fast',
  durBase: '--dur-base',
  durSlow: '--dur-slow',
  zHud: '--z-hud',
  zPanel: '--z-panel',
  zMenu: '--z-menu',
  zOverlay: '--z-overlay',
  zCursor: '--z-cursor',
  zModal: '--z-modal',
  zToast: '--z-toast',
  focusRing: '--focus-ring',
} as const;

export type UiVarName = keyof typeof UI_VAR;

/** 读取 :root 上某个 token 的计算值（无 DOM / 无该 token 时返回 fallback）。 */
export function token(name: UiVarName, fallback = ''): string {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return fallback;
  try {
    const root = document.documentElement;
    if (!root) return fallback;
    const v = getComputedStyle(root).getPropertyValue(UI_VAR[name]).trim();
    return v || fallback;
  } catch (e) {
    return fallback;
  }
}

/** 读取 token 里的像素数（'54px' → 54）；解析失败返回 fallback。 */
export function tokenPx(name: UiVarName, fallback: number): number {
  const n = parseFloat(token(name, ''));
  return Number.isFinite(n) ? n : fallback;
}

/** JS 侧常用语义色（与 index.html 的 token 取值一致；canvas 绘制无法用 var()）。 */
export const UI_COLOR = {
  text: '#fff',
  textDim: '#cfcfd8',
  textMute: '#9a9aa8',
  accent: '#8fe0ff',
  gold: '#ffe37a',
  danger: '#ff8f8f',
  panelBg: 'rgba(16,18,26,0.93)',
  panelBorder: '#565a6e',
  slotBorder: '#5a5a5a',
  slotHover: '#ffffff',
} as const;

/** 统一字体栈（JS 设置 style.font 时用；等价于 CSS 的 var(--font-ui) / var(--font-mono)）。 */
export const UI_FONT = {
  ui: '"Microsoft YaHei","Segoe UI",Arial,sans-serif',
  mono: 'Consolas,"Courier New",monospace',
} as const;
