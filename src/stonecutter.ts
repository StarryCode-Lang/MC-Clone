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
import { iconFor } from './creative';
import { markSaveDirty } from './savedata';
import { capacityFor } from './stack_ops';
import { _setMouseL, _setMouseR, lockPointer, releaseGameInput } from './input';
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
panel.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:none;flex-direction:column;align-items:center;gap:10px;' +
  'padding:16px 20px;background:rgba(16,18,26,0.93);border:2px solid #565a6e;border-radius:8px;pointer-events:auto;z-index:21;';
const titleEl = document.createElement('div');
titleEl.className = 'invTitle';
titleEl.style.cssText = 'color:#fff;font-size:15px;font-weight:700;letter-spacing:3px;';
titleEl.textContent = T('stonecutterTitle');
panel.appendChild(titleEl);
const hintEl = document.createElement('div');
hintEl.className = 'invHint';
hintEl.style.cssText = 'color:#9a9aa8;font-size:12px;max-width:360px;text-align:center;';
panel.appendChild(hintEl);
const rowEl = document.createElement('div');
rowEl.style.cssText = 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:center;';
panel.appendChild(rowEl);
document.body.appendChild(panel);

let open = false;
let material = 0;
let anchor: { x: number; y: number; z: number } | null = null;
export function stonecutterOpen(): boolean { return open; }
export function stonecutterMaterial(): number { return material; }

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
    btn.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 8px;background:#2a2d3a;border:1px solid #565a6e;color:#ddd;cursor:pointer;font:12px monospace;';
    const cv = iconFor(r.out);
    btn.appendChild(cv);
    const label = document.createElement('span');
    label.textContent = `${nameOf(r.out)}${r.count > 1 ? ' ×' + r.count : ''}`;
    btn.appendChild(label);
    btn.addEventListener('click', () => cut(r));
    rowEl.appendChild(btn);
  }
}
function takeMaterial(type: number): boolean {
  for (let i = 0; i < 9; i++) {
    const s = slots[i];
    if (!s || s.type !== type || s.count <= 0) continue;
    s.count--;
    if (s.count <= 0) slots[i] = null;
    updateHotbar(); updateHeld();
    return true;
  }
  return false;
}
function cut(r: StonecutRecipe): void {
  if (!open) return;
  if (capacityFor(slots, r.out) < r.count) return; // 背包放不下：不消耗
  if (!takeMaterial(r.input)) { rebuild(); return; }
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
  anchor = { x, y, z };
  material = currentHeld();
  open = true;
  (globalThis as Record<string, unknown>).__stonecutterOpen = true;
  panel.style.display = 'flex';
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
  panel.style.display = 'none';
  if (backToPause) {
    const ov = document.getElementById('overlay');
    if (ov) ov.style.display = 'flex';
  } else lockPointer();
}
document.addEventListener('keydown', (e) => {
  if (!open) return;
  if (e.key === 'Escape' || e.code === 'KeyE') { e.preventDefault(); closeStonecutter(); }
});
/** 测试钩子。 */
export function stonecutterState(): { open: boolean; material: number; anchor: { x: number; y: number; z: number } | null } {
  return { open, material, anchor };
}
export function resetStonecutter(): void {
  open = false; anchor = null; material = 0; panel.style.display = 'none';
  (globalThis as Record<string, unknown>).__stonecutterOpen = false;
}