/* 我的世界 — 网页版 · GUI 缩放的像素艺术吸附
 *
 * 背景：图标源画布是 48×48 = 图集 16×16 逻辑像素 × 3（见 inventory.makeIcon 的
 * `setTransform(24 / 16, …)`）。CSS 把槽内 canvas 拉到 `--ui-slot - 4u`，
 * 在 1920×1080（u≈1.53）与 2560×1440（u≈2.04）下是 1.531 / 2.041 这种非整数倍率，
 * `image-rendering: pixelated` 的最近邻缩放会产出粗细不均的像素列（图标发虚）。
 * 改造前更糟：槽位有 54 / 52 / 44 三套，图标被拉到 50 / 48 / 38 / 36px。
 *
 * 做法：按实际 devicePixelRatio 把图标尺寸吸附到图集逻辑像素网格（16）的整数倍
 * （设备像素），保证每个图集像素占整数个设备像素；用 floor 保证不超出槽内区。
 * 只写 `--ui-icon` 这一个自定义属性，窄屏媒体查询里的显式 px 仍按特异性覆盖它。
 */

/** 图集逻辑像素网格。 */
const GRID = 16;
/** 与 index.html 的 `--u` / `--ui-slot` 保持同一组常量。 */
const REF_W = 1254, REF_H = 700, U_MIN = 1, U_MAX = 2.2, SLOT_U = 52, SLOT_PAD_U = 4;

/** 把期望的 CSS 尺寸吸附到 GRID 的整数倍（按设备像素），返回 CSS 尺寸。 */
export function snapToGrid(desiredCssPx: number, dpr: number): number {
  const device = desiredCssPx * dpr;
  const snapped = Math.max(GRID, Math.floor(device / GRID) * GRID);
  return snapped / dpr;
}

/** 当前视口下的 --u（与 CSS clamp(min(100vw/1254, 100vh/700), 1px, 2.2px) 同式）。 */
export function guiUnit(): number {
  if (typeof window === 'undefined') return 1;
  const vw = window.innerWidth, vh = window.innerHeight;
  if (!(vw > 0 && vh > 0)) return 1;
  return Math.max(U_MIN, Math.min(U_MAX, Math.min(vw / REF_W, vh / REF_H)));
}

export function applyIconScale(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  // node 契约的迷你 DOM 只有 className，没有 style.setProperty：守卫掉，别在模块求值期炸。
  const el = document.documentElement as
    (Element & { style?: { setProperty?: (k: string, v: string) => void } }) | null;
  const setProperty = el && el.style && el.style.setProperty;
  if (typeof setProperty !== 'function') return;
  const u = guiUnit();
  const dpr = window.devicePixelRatio || 1;
  const icon = snapToGrid(SLOT_U * u - SLOT_PAD_U * u, dpr);
  setProperty.call(el!.style, '--ui-icon', `${icon}px`);
}

/** 幂等：resize / orientationchange / DPR 变化都重新吸附。 */
export function initGuiScale(): void {
  if (typeof window === 'undefined') return;
  applyIconScale();
  if (typeof window.addEventListener !== 'function') return;
  window.addEventListener('resize', applyIconScale, { passive: true });
  window.addEventListener('orientationchange', applyIconScale, { passive: true });
  // DPR 变化（浏览器缩放 / 跨显示器移动）不触发 resize：单独监听。
  if (typeof matchMedia !== 'function' || typeof devicePixelRatio === 'undefined') return;
  let mql: MediaQueryList | null = null;
  const onChange = () => {
    if (mql) {
      if (mql.removeEventListener) mql.removeEventListener('change', onChange);
      else if (mql.removeListener) mql.removeListener(onChange);
      mql = null;
    }
    applyIconScale();
    arm();
  };
  const arm = () => {
    mql = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    if (mql.addEventListener) mql.addEventListener('change', onChange);
    else if (mql.addListener) mql.addListener(onChange);
  };
  arm();
}
