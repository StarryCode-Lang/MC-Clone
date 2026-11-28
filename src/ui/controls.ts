/* 我的世界 — 网页版 · 统一控件工厂（零依赖）
 *
 * 按钮 / 格子此前有 4~6 套手写样式（index.html、touch.ts、stonecutter.ts…），
 * 这里收敛成两个工厂：外观全部交给 index.html 的 .uiBtn / .uiSlot token，
 * JS 只负责结构与事件，因此新增面板不会再长出第五套外观。
 *
 * 依赖：无（不 import three），可安全进 node 契约。
 */

export interface UiButtonOptions {
  /** 按钮文字。 */
  label?: string;
  /** 语义变体：primary = 强调（青色语义色），ghost = 扁平深色（默认）。 */
  variant?: 'primary' | 'ghost';
  /** 追加 class。 */
  className?: string;
  /** title / aria-label。 */
  title?: string;
  /** 点击回调。 */
  onClick?: (ev: Event) => void;
}

/** 创建统一按钮（.uiBtn）。 */
export function createUiButton(o: UiButtonOptions = {}): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  const variant = o.variant === 'primary' ? ' primary' : o.variant === 'ghost' ? ' ghost' : '';
  b.className = 'uiBtn' + variant + (o.className ? ' ' + o.className : '');
  if (o.label !== undefined) b.textContent = o.label;
  if (o.title !== undefined) b.setAttribute('title', o.title);
  if (o.onClick) b.addEventListener('click', o.onClick);
  return b;
}

export interface UiSlotOptions {
  /** 格子内容（canvas / 文本）。 */
  children?: Array<Node | string>;
  /** 小尺寸修饰（44px）。 */
  small?: boolean;
  /** 无障碍名。 */
  label?: string;
  /** class 追加。 */
  className?: string;
  /** 点击回调。 */
  onClick?: (ev: Event) => void;
}

/** 创建统一格子（.uiSlot）。 */
export function createUiSlot(o: UiSlotOptions = {}): HTMLDivElement {
  const d = document.createElement('div');
  d.className = 'uiSlot' + (o.small ? ' sm' : '') + (o.className ? ' ' + o.className : '');
  d.setAttribute('role', 'button');
  d.tabIndex = 0;
  if (o.label !== undefined) d.setAttribute('aria-label', o.label);
  if (o.children) for (const c of o.children) d.appendChild(c as Node);
  if (o.onClick) {
    d.addEventListener('click', o.onClick);
    d.addEventListener('keydown', (e) => {
      const k = (e as KeyboardEvent).key;
      if (k === 'Enter' || k === ' ') { e.preventDefault(); o.onClick?.(e); }
    });
  }
  return d;
}
