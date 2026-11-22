/* 我的世界 — 网页版 · R92
 * 生存 / 创造快捷切换按钮（HUD + 触屏共用一份状态与逻辑）。
 *
 * 为什么需要按钮：此前只有 `V` 键，且 input.ts 的 V 分支要求鼠标已锁定（locked），
 * 在主菜单 / 暂停界面 / 触屏设备上无法切换，玩家也看不到当前模式。
 * 现在：
 *   - HUD 右上角常驻按钮，显示当前模式（生存 · V / 创造 · V），鼠标未锁定时可点；
 *   - 鼠标锁定（游玩中）仍按 V，走 input.ts 既有分支，按钮只作状态显示；
 *   - 未锁定时按 V 也生效（本模块监听，输入框聚焦时跳过，避免误触）；
 *   - 触屏按钮 #tBtnMode 由 touch.ts 调用 toggleGameMode()；
 *   - 所有改模式的路径（V / 按钮 / /gamemode / 读档 / demo）都经 config._setCreative
 *     触发 __syncModeButton，按钮文字与配色始终一致。
 *
 * 零 DOM 副作用：所有 DOM 访问都在 initModeButton() 里，契约可按需单独测纯逻辑。
 */
import { creative, T } from './config';
import { setCreative } from './creative';

let hudBtn: HTMLButtonElement | null = null;
let touchBtn: HTMLButtonElement | null = null;

/** 当前模式的短标签（供按钮与契约读取）。 */
export function modeLabel(): string {
  return creative ? T('modeCreative') : T('modeSurvival');
}

/** 同步 HUD / 触屏按钮文字与样式；config._setCreative 会经全局钩子自动调用。 */
export function syncModeButton(): void {
  const label = modeLabel();
  if (hudBtn) {
    hudBtn.textContent = `${label} · V`;
    hudBtn.classList.toggle('creative', creative);
    hudBtn.setAttribute('aria-label', `切换生存 / 创造模式（当前${label}）`);
  }
  if (touchBtn) {
    touchBtn.textContent = label;
    touchBtn.classList.toggle('active', creative);
    touchBtn.setAttribute('aria-label', `切换生存 / 创造模式（当前${label}）`);
  }
}

/** 切换模式（按钮、触屏、命令都可用；内部复用 creative.setCreative 的 toast / 音效 / 飞行复位）。 */
export function toggleGameMode(): void {
  setCreative(!creative);
  syncModeButton();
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
    const ae = document.activeElement;
    if (ae instanceof HTMLInputElement || ae instanceof HTMLTextAreaElement || ae instanceof HTMLSelectElement) return;
    e.preventDefault();
    toggleGameMode();
  });
  (globalThis as Record<string, unknown>).__syncModeButton = syncModeButton;
  syncModeButton();
}
