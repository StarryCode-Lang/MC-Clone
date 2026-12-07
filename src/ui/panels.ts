/* 我的世界 — 网页版 · 面板注册表与共享 UI 基建（零渲染依赖）
 *
 * 为什么需要：此前「当前开着哪些面板」在 input.ts / touch.ts / 各面板模块里各写一份
 * 清单，彼此不同步 —— 结果是触屏摇杆叠在交易/锻造面板上、主菜单与面板同时显示、
 * 点画布把面板顶掉。现在所有面板在这里登记一份唯一真源：
 *   - registerPanel({ id, isOpen, close, group })：面板模块自己登记自己；
 *   - isAnyPanelOpen() / openPanelIds()：input.ts、touch.ts 统一查询；
 *   - topOpenPanel() / closeTopPanel()：E / Esc 与触屏「返回游戏」按钮统一关闭；
 *   - closePanelsInGroup()：同组面板互斥（开新面板前先关旧的）。
 *
 * 依赖：无（不 import three / 不在模块级访问 DOM），可安全进 node 契约。
 */

/* ============================================================
   面板注册表
============================================================ */
import { setUiMode } from './mode';

export interface PanelRegistration {
  /** 面板 id（与 DOM id 对应，便于调试与契约断言）。 */
  id: string;
  /** 当前是否打开（读模块状态，不读 DOM，避免两套真源）。 */
  isOpen: () => boolean;
  /** 关闭回调（可选；缺省表示该面板不参与统一关闭）。 */
  close?: () => void;
  /** 互斥分组：同组面板一次只开一个（开新的先关旧的）。 */
  group?: string;
  /** 是否参与 E / Esc 统一分发（默认 true）。地图等自带键语义的面板设 false。 */
  hotkeys?: boolean;
}

const registry = new Map<string, PanelRegistration>();
const openSerial = new Map<string, number>();
let serial = 0;

/** 登记一个面板；返回注销函数。 */
export function registerPanel(reg: PanelRegistration): () => void {
  registry.set(reg.id, reg);
  return () => {
    registry.delete(reg.id);
    openSerial.delete(reg.id);
  };
}

/** 面板打开时调用：记录打开顺序（E / Esc 与触屏关闭按钮按「最后打开的先关」）。 */
export function markPanelOpen(id: string): void {
  openSerial.set(id, ++serial);
  // 地图有自己的模式（data-ui-mode="map"），由 map.ts 显式设置。
  if (id !== 'mapOverlay') setUiMode('panel');
}

/** 是否有任何面板打开（主菜单显隐 / 画布点击是否恢复游戏输入的唯一判据）。 */
export function isAnyPanelOpen(): boolean {
  for (const r of registry.values()) {
    let open = false;
    try { open = r.isOpen(); } catch (e) { open = false; }
    if (open) return true;
  }
  return false;
}

/** 当前打开的面板 id 列表（调试 / 契约断言用）。 */
export function openPanelIds(): string[] {
  const out: string[] = [];
  for (const r of registry.values()) {
    let open = false;
    try { open = r.isOpen(); } catch (e) { open = false; }
    if (open) out.push(r.id);
  }
  return out;
}

/** 最近打开的面板（没有标记顺序时退化为最后登记的）。 */
export function topOpenPanel(): PanelRegistration | null {
  let best: PanelRegistration | null = null;
  let bestSerial = -1;
  let fallback: PanelRegistration | null = null;
  for (const r of registry.values()) {
    let open = false;
    try { open = r.isOpen(); } catch (e) { open = false; }
    if (!open) continue;
    fallback = r;
    const s = openSerial.get(r.id) ?? 0;
    if (s > bestSerial) { bestSerial = s; best = r; }
  }
  return best ?? fallback;
}

/** 最近打开且参与 E / Esc 分发的面板（地图等自带键语义的面板被排除）。 */
export function topHotkeyPanel(): PanelRegistration | null {
  let best: PanelRegistration | null = null;
  let bestSerial = -1;
  let fallback: PanelRegistration | null = null;
  for (const r of registry.values()) {
    let open = false;
    try { open = r.isOpen(); } catch (e) { open = false; }
    if (!open || r.hotkeys === false) continue;
    fallback = r;
    const s = openSerial.get(r.id) ?? 0;
    if (s > bestSerial) { bestSerial = s; best = r; }
  }
  return best ?? fallback;
}

/** 关闭最近打开的面板（统一 E / Esc / 触屏「返回游戏」）。 */
export function closeTopPanel(): boolean {
  const p = topOpenPanel();
  if (!p || !p.close) return false;
  p.close();
  return true;
}

/** 同组互斥：关掉同组里除 exceptId 外的所有已打开面板。 */
export function closePanelsInGroup(group: string, exceptId?: string): void {
  for (const r of Array.from(registry.values())) {
    if (r.group !== group) continue;
    if (exceptId && r.id === exceptId) continue;
    let open = false;
    try { open = r.isOpen(); } catch (e) { open = false; }
    if (!open) continue;
    try { r.close?.(); } catch (e) { /* 单个面板关闭失败不影响其它 */ }
  }
}

/* ============================================================
   面板关闭后的收尾（关面板 → 恢复游戏输入 / 退回暂停层）
============================================================ */
export interface ResumeHooks {
  /** 恢复游戏输入（重新锁定指针 + 隐藏暂停层）。 */
  lock: () => void;
  /** 退回暂停层（主菜单）。 */
  showPause: () => void;
  /** 是否允许 350ms 兜底回主菜单（指针锁定被浏览器拒绝时）。 */
  canFallback: () => boolean;
}

const noop = (): void => { /* 默认钩子：契约/无 DOM 环境不做事 */ };
let hooks: ResumeHooks = { lock: noop, showPause: noop, canFallback: () => false };

/** 由 input.ts 注入真实实现（保持本模块零依赖，避免与 input.ts 形成循环导入）。 */
export function setResumeHooks(h: Partial<ResumeHooks>): void {
  hooks = { ...hooks, ...h };
}

/** 关闭面板后的统一收尾：退回暂停层，或恢复游戏输入（+ 350ms 兜底）。 */
export function closePanelAndResume(opts: { backToPause?: boolean; fallbackMs?: number } = {}): void {
  const backToPause = opts.backToPause === true;
  const fallbackMs = opts.fallbackMs === undefined ? 350 : opts.fallbackMs;
  if (backToPause) { hooks.showPause(); return; }
  hooks.lock();
  if (fallbackMs > 0) {
    setTimeout(() => {
      if (hooks.canFallback()) hooks.showPause();
    }, fallbackMs);
  }
}

/* ============================================================
   DOM 工具：统一面板外观 / 动态浮层面板 / 共用手持堆光标
============================================================ */

/** 切换 .open 类（不依赖 classList，node 契约的迷你 DOM 也能跑）。 */
export function setPanelOpen(el: HTMLElement | null | undefined, open: boolean): void {
  if (!el) return;
  const cls = String(el.className || '').split(/\s+/).filter(Boolean);
  const i = cls.indexOf('open');
  if (open && i < 0) cls.push('open');
  if (!open && i >= 0) cls.splice(i, 1);
  el.className = cls.join(' ');
}

export interface OverlayPanelOptions {
  /** DOM id（面板注册表用同一个 id）。 */
  id: string;
  /** 标题文本（省略则不建标题元素）。 */
  title?: string;
  /** 追加的 class（默认 'uiPanel'）。 */
  className?: string;
  /** 关闭按钮文案（省略则不建关闭按钮）。 */
  closeLabel?: string;
  /** 关闭回调。 */
  onClose?: () => void;
  /** 宿主元素（默认 document.body）。 */
  parent?: HTMLElement;
}

export interface OverlayPanel {
  el: HTMLElement;
  titleEl: HTMLElement | null;
  bodyEl: HTMLElement;
  closeBtn: HTMLButtonElement | null;
}

/** 创建「居中浮层面板」：5 处重复的建面板逻辑收敛到一处。 */
export function createOverlayPanel(o: OverlayPanelOptions): OverlayPanel {
  const el = document.createElement('div');
  el.id = o.id;
  el.className = o.className ? 'uiPanel ' + o.className : 'uiPanel';
  let titleEl: HTMLElement | null = null;
  const bodyEl = document.createElement('div');
  bodyEl.className = 'uiPanelBody';
  bodyEl.style.display = 'contents';
  if (o.title !== undefined) {
    titleEl = document.createElement('div');
    titleEl.className = 'invTitle uiTitle';
    titleEl.textContent = o.title;
    el.appendChild(titleEl);
  }
  el.appendChild(bodyEl);
  let closeBtn: HTMLButtonElement | null = null;
  if (o.closeLabel) {
    closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'uiBtn primary uiPanelClose';
    closeBtn.textContent = o.closeLabel;
    closeBtn.addEventListener('click', () => o.onClose?.());
    el.appendChild(closeBtn);
  }
  const host = o.parent || (typeof document !== 'undefined' ? (document.body || document.documentElement) : null);
  if (host && typeof host.appendChild === 'function') host.appendChild(el);
  return { el, titleEl, bodyEl, closeBtn };
}

let sharedCursor: HTMLCanvasElement | null = null;

/** 全局唯一的手持堆光标（箱子 / 熔炉 / 酿造台共用一个 canvas）。 */
export function getSharedStackCursor(): HTMLCanvasElement {
  if (sharedCursor) return sharedCursor;
  const cv = document.createElement('canvas');
  cv.id = 'stackCursor';
  cv.width = 40; cv.height = 40;
  cv.className = 'uiCursor';
  const host = typeof document !== 'undefined' ? (document.body || document.documentElement) : null;
  if (host && typeof host.appendChild === 'function') host.appendChild(cv);
  sharedCursor = cv;
  return cv;
}
