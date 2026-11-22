/* 信标增益选择界面（官方 minecraft.wiki/w/Beacon#Power_selection）。
 *
 * 设计要点：
 *  - **数据层与 DOM 分离**：选择读写全部委托 wonder_r35_beacon 的
 *    setBeaconPower / getBeaconPower / beaconPowerSlots（纯数据，无 DOM），本文件只负责
 *    浮层渲染与点击事件；契约测试可在无 document 环境直接断言数据层。
 *  - **不依赖 index.html**：浮层在 openBeaconUI 时动态创建（不预置 DOM id），关闭时移除。
 *  - **无 document 安全降级**：模块顶层不访问 document；openBeaconUI 在无 DOM 环境返回
 *    false（node 契约/worker 环境可直接 import 而不抛）。
 *  - 交互：标题「信 标」，按 tier 显示 1-2 列 × 5 个效果按钮（颜色边框 + 中文名），
 *    点击写入对应槽位并关闭；当前选择高亮；E / Esc 关闭。
 *  - 边界：不释放游戏输入（指针锁/按键清理由主线程集成），选择不落档（见 wonder 注释）。
 */
import { BEACON_POWER_LIST, beaconPowerSlots, beaconRange, getBeaconPower, setBeaconPower } from './wonder_r35_beacon';

export interface BeaconUIState {
  open: boolean;
  x: number;
  y: number;
  z: number;
  tier: number;
  selected: string[];
}

let uiOpen = false;
let uiX = 0;
let uiY = 0;
let uiZ = 0;
let uiTier = 0;
let uiSelected: string[] = [];
let rootEl: HTMLDivElement | null = null;
let keyHandler: ((e: KeyboardEvent) => void) | null = null;

/* #rrggbb → rgba(r,g,b,a)（按钮高亮底色；解析失败退回深色）。 */
function hexToRgba(hex: string, alpha: number): string {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (!m) return 'rgba(12,18,24,0.85)';
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/* —— 当前界面状态快照（契约与集成方断言用；无 DOM 时返回 open:false）。 —— */
export function beaconUIState(): BeaconUIState {
  return { open: uiOpen, x: uiX, y: uiY, z: uiZ, tier: uiTier, selected: uiSelected.slice() };
}

/* —— 关闭浮层：移除 DOM 与 keydown 监听，状态归零。未打开时静默。 —— */
export function closeBeaconUI(): void {
  if (typeof document !== 'undefined' && keyHandler) {
    document.removeEventListener('keydown', keyHandler);
  }
  keyHandler = null;
  if (rootEl) {
    rootEl.remove();
    rootEl = null;
  }
  uiOpen = false;
  uiX = 0; uiY = 0; uiZ = 0; uiTier = 0;
  uiSelected = [];
}

/* —— 打开增益选择界面：tier 0（无完整基座）或无 document → false。
 *  onChoose(slot, powerId) 在写入成功后、关闭前回调（集成方可在此刷新 HUD / 播音效）。 —— */
export function openBeaconUI(
  x: number,
  y: number,
  z: number,
  tier: number,
  onChoose?: (slot: number, powerId: string) => void,
): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  const slots = beaconPowerSlots(tier);
  if (slots <= 0) return false;

  if (uiOpen) closeBeaconUI();

  const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
  const selected = getBeaconPower(fx, fy, fz).slice(0, slots);

  const root = document.createElement('div');
  root.dataset.beacon = 'panel';
  root.style.position = 'fixed';
  root.style.left = '50%';
  root.style.top = '50%';
  root.style.transform = 'translate(-50%, -50%)';
  root.style.zIndex = '210';
  root.style.minWidth = slots > 1 ? '360px' : '200px';
  root.style.padding = '14px 16px 16px';
  root.style.background = 'rgba(10, 16, 22, 0.94)';
  root.style.border = '1px solid rgba(122, 216, 232, 0.45)';
  root.style.borderRadius = '10px';
  root.style.boxShadow = '0 12px 40px rgba(0,0,0,0.55)';
  root.style.fontFamily = 'system-ui, "Microsoft YaHei", sans-serif';
  root.style.color = '#dff3f8';
  root.style.textAlign = 'center';
  root.style.userSelect = 'none';

  const title = document.createElement('div');
  title.textContent = '信 标';
  title.dataset.beacon = 'title';
  title.style.fontSize = '18px';
  title.style.fontWeight = '700';
  title.style.letterSpacing = '2px';
  title.style.color = '#bfefff';
  root.appendChild(title);

  const sub = document.createElement('div');
  sub.textContent = `等级 ${tier} · 射程 ${beaconRange(tier)} 格 · ${slots === 2 ? '可设 2 项增益' : '可设 1 项增益'}`;
  sub.dataset.beacon = 'subtitle';
  sub.style.marginTop = '4px';
  sub.style.fontSize = '11px';
  sub.style.color = 'rgba(223, 243, 248, 0.62)';
  root.appendChild(sub);

  const grid = document.createElement('div');
  grid.style.display = 'grid';
  grid.style.gridTemplateColumns = `repeat(${slots}, 1fr)`;
  grid.style.gap = '10px';
  grid.style.marginTop = '12px';
  root.appendChild(grid);

  for (let slot = 0; slot < slots; slot++) {
    const col = document.createElement('div');
    const label = document.createElement('div');
    label.textContent = slot === 0 ? '主效果' : '副效果';
    label.style.fontSize = '11px';
    label.style.marginBottom = '4px';
    label.style.color = 'rgba(191, 239, 255, 0.75)';
    col.appendChild(label);

    for (const p of BEACON_POWER_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.power = p.id;
      btn.dataset.slot = String(slot);
      btn.textContent = p.name;
      btn.style.display = 'block';
      btn.style.width = '100%';
      btn.style.margin = '4px 0';
      btn.style.padding = '8px 10px';
      btn.style.borderRadius = '6px';
      btn.style.cursor = 'pointer';
      btn.style.fontSize = '13px';
      btn.style.fontWeight = '600';
      btn.style.color = p.color;
      btn.style.border = `2px solid ${p.color}`;
      btn.style.background = selected[slot] === p.id ? hexToRgba(p.color, 0.3) : 'rgba(12, 18, 24, 0.85)';
      btn.addEventListener('click', () => {
        if (!setBeaconPower(fx, fy, fz, slot, p.id)) return;
        uiSelected = getBeaconPower(fx, fy, fz).slice(0, slots);
        onChoose?.(slot, p.id);
        closeBeaconUI();
      });
      col.appendChild(btn);
    }
    grid.appendChild(col);
  }

  const hint = document.createElement('div');
  hint.textContent = 'E / Esc 关闭';
  hint.style.marginTop = '10px';
  hint.style.fontSize = '10px';
  hint.style.color = 'rgba(223, 243, 248, 0.5)';
  root.appendChild(hint);

  keyHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'e' || e.key === 'E') {
      e.preventDefault();
      closeBeaconUI();
    }
  };

  document.body.appendChild(root);
  document.addEventListener('keydown', keyHandler);

  rootEl = root;
  uiOpen = true;
  uiX = fx; uiY = fy; uiZ = fz;
  uiTier = tier;
  uiSelected = selected;
  return true;
}
