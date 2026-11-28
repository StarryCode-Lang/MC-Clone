/* 第15波（交互方块与生长系）：切石机
 *
 * 官方 /w/Stonecutter（2026-11-21 实抓）：1 铁锭 + 3 石头；界面 = 1 材料格 + 配方列表；
 * 1 材料 → 1 楼梯 / 2 台阶 / 1 墙（石匠同类石材）。项目口径：
 *   - 输入 = 打开界面时手持的母块（无材料格拖放；材料不足时提示）；
 *   - 输出按钮点击即消耗 1 个母块并产出（原子预检背包容量）；
 *   - 只收录项目已有三形/母块的材质（R59/R77/R81/R83 表驱动）。
 */
import { T } from './config';
import {
  STAIRS_STONE_BRICKS, SLAB_STONE_BRICKS, WALL_STONE_BRICKS,
  STAIRS_SANDSTONE, SLAB_SANDSTONE, WALL_SANDSTONE,
  STAIRS_BRICKS, SLAB_BRICKS, WALL_BRICKS,
  STAIRS_QUARTZ, SLAB_QUARTZ, WALL_QUARTZ,
  NETHER_BRICK_STAIRS, NETHER_BRICK_SLAB,
  GEO_TRIAD_MATERIALS, geoTriadId,
  STONE_BRICKS, SANDSTONE, BRICKS, QUARTZ, NETHER_BRICKS, nameOf,
} from './blocks';
import { slots, selIdx, updateHotbar, updateHeld } from './inventory';
import { iconFor, showToast } from './creative';
import { markSaveDirty } from './savedata';
import { capacityFor, takeOneOf } from './stack_ops';
import { _setMouseL, _setMouseR, releaseGameInput } from './input';
import { closePanelAndResume, closePanelsInGroup, markPanelOpen, registerPanel, setPanelOpen } from './ui/panels';
import { keys } from './player';

export interface StonecutRecipe { input: number; out: number; count: number }

/** 表驱动：母块 → 三形（无墙的石材 wall 省略）。 */
const TABLE: ReadonlyArray<readonly [number, number, number, number]> = [
  [STONE_BRICKS, STAIRS_STONE_BRICKS, SLAB_STONE_BRICKS, WALL_STONE_BRICKS],
  [SANDSTONE, STAIRS_SANDSTONE, SLAB_SANDSTONE, WALL_SANDSTONE],
  [BRICKS, STAIRS_BRICKS, SLAB_BRICKS, WALL_BRICKS],
  [QUARTZ, STAIRS_QUARTZ, SLAB_QUARTZ, WALL_QUARTZ],
  // 海晶石砖/暗海晶石在 R81 三形段（GEO_TRIAD_MATERIALS）内，表驱动覆盖，避免重复键。
  ...GEO_TRIAD_MATERIALS.map((m, i) => [m, geoTriadId(i, 0), geoTriadId(i, 1), geoTriadId(i, 2)] as const),
  [NETHER_BRICKS, NETHER_BRICK_STAIRS, NETHER_BRICK_SLAB, 0],
];
const BY_INPUT = new Map<number, readonly [number, number, number, number]>(TABLE.map(r => [r[0], r] as const));

/** 母块 → 切石配方（1 楼梯 / 2 台阶 / 1 墙；无该形则省略）。 */
export function stonecutRecipesFor(input: number): StonecutRecipe[] {
  const row = BY_INPUT.get(input);
  if (!row) return [];
  const out: StonecutRecipe[] = [{ input, out: row[1], count: 1 }, { input, out: row[2], count: 2 }];
  if (row[3]) out.push({ input, out: row[3], count: 1 });
  return out;
}
export function isStonecutMaterial(t: number): boolean { return BY_INPUT.has(t); }

/* —— 面板（动态 DOM，复用箱子/熔炉面板风格）—— */
const panel = document.createElement('div');
panel.id = 'stonecutterPanel';
panel.className = 'uiPanel'; // 统一面板外观（index.html 的 .uiPanel token）
const titleEl = document.createElement('div');
titleEl.className = 'invTitle uiTitle';
titleEl.textContent = T('stonecutterTitle');
panel.appendChild(titleEl);
const hintEl = document.createElement('div');
hintEl.className = 'invHint uiHint';
hintEl.style.maxWidth = '360px';
hintEl.style.textAlign = 'center';
panel.appendChild(hintEl);
const rowEl = document.createElement('div');
rowEl.style.cssText = 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:center;';
panel.appendChild(rowEl);
/* 统一关闭按钮：此前切石机面板只认 Esc / E，触屏下根本关不掉 */
const closeBtn = document.createElement('button');
closeBtn.type = 'button';
closeBtn.className = 'uiBtn primary';
closeBtn.textContent = T('uiClose');
closeBtn.addEventListener('click', () => closeStonecutter());
panel.appendChild(closeBtn);
document.body.appendChild(panel);

let open = false;
let material = 0;
let anchor: { x: number; y: number; z: number } | null = null;

function currentHeld(): number {
  const s = slots[selIdx];
  return s && isStonecutMaterial(s.type) ? s.type : 0;
}
function rebuild(): void {
  rowEl.innerHTML = '';
  const recs = stonecutRecipesFor(material);
  if (!material || recs.length === 0) {
    hintEl.textContent = T('stonecutterNeedMaterial');
    return;
  }
  hintEl.textContent = `${nameOf(material)} → ${T('stonecutterHint')}`;
  for (const r of recs) {
    const btn = document.createElement('button');
    btn.setAttribute('role', 'button');
    btn.className = 'uiBtn uiRecipe'; // 统一按钮外观（此前是第 5 套手写样式）
    const cv = iconFor(r.out);
    btn.appendChild(cv);
    const label = document.createElement('span');
    label.textContent = `${nameOf(r.out)}${r.count > 1 ? ' ×' + r.count : ''}`;
    btn.appendChild(label);
    btn.addEventListener('click', () => cut(r));
    rowEl.appendChild(btn);
  }
}
/** 从快捷栏扣 1 件母块（共享实现见 stack_ops.takeOneOf）。 */
const takeMaterial = (type: number): boolean =>
  takeOneOf(slots, type, () => { updateHotbar(); updateHeld(); });
function cut(r: StonecutRecipe): void {
  if (!open) return;
  // 两个失败分支都给提示（此前静默 → 按钮看起来「坏了」）
  if (capacityFor(slots, r.out) < r.count) { showToast('快捷栏放不下产物'); return; } // 背包放不下：不消耗
  if (!takeMaterial(r.input)) { showToast('没有可用的母块'); rebuild(); return; }
  // 原子产出：直接分堆（capacityFor 已预检）。
  let left = r.count;
  for (let i = 0; i < 9 && left > 0; i++) {
    const s = slots[i];
    if (!s && left > 0) { slots[i] = { type: r.out, count: 1 }; left--; }
    else if (s && s.type === r.out && s.count < 64) { s.count++; left--; }
  }
  updateHotbar(); updateHeld(); markSaveDirty();
  const heldNow = currentHeld();
  if (heldNow !== material) material = heldNow;
  rebuild();
}
export function openStonecutter(x: number, y: number, z: number): void {
  if (open) return;
  closePanelsInGroup('panel', 'stonecutterPanel'); // 同组面板互斥
  anchor = { x, y, z };
  material = currentHeld();
  open = true;
  (globalThis as Record<string, unknown>).__stonecutterOpen = true;
  setPanelOpen(panel, true);
  markPanelOpen('stonecutterPanel');
  releaseGameInput(false);
  _setMouseR(false); _setMouseL(false);
  for (const k in keys) keys[k] = false;
  rebuild();
}
export function closeStonecutter(backToPause = false): void {
  if (!open) return;
  open = false;
  anchor = null;
  (globalThis as Record<string, unknown>).__stonecutterOpen = false;
  setPanelOpen(panel, false);
  closePanelAndResume({ backToPause });
}

/* —— 面板注册表：E / Esc 由 input.ts 的面板栈统一分发 —— */
registerPanel({ id: 'stonecutterPanel', isOpen: () => open, close: () => closeStonecutter(), group: 'panel' });
