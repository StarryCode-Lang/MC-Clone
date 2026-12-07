/* 我的世界 — 网页版
 * 背包主区 UI（27 格）+ 快捷栏镜像（9 格），挂在 E 面板（#craftPanel）里。
 *
 * 交互按官方背包模型实现：
 *  - 左键：光标为空 → 整堆拿起；光标有物品 → 放下 / 合并 / 交换
 *  - 右键：光标为空 → 拿一半（向上取整）；光标有物品 → 放 1 个
 *  - 按住拖到另一格松开 = 放下（与「点一下再点一下」等价，光标堆始终跟随指针）
 * 存储本体在 src/inventory.ts 的 backpack / slots；本文件只做视图与交互，
 * 数据变更后统一走 updateHotbar / updateHeld / markSaveDirty。
 */
import { slots, backpack, BACKPACK_SLOTS, updateHotbar, updateHeld, setStorageUIListener, returnStackToHotbar, refreshStorageUI, drawDurability } from '../inventory';
import { maxStackFor, durabilityFor } from '../blocks';
import { iconFor } from '../creative';
import { markSaveDirty } from '../savedata';
import type { ItemStack } from '../types';

type Cell = { el: HTMLDivElement; cv: HTMLCanvasElement; cnt: HTMLSpanElement; arr: Array<ItemStack | null>; idx: number };

const cells: Cell[] = [];
let cursorStack: ItemStack | null = null;
let dragging = false;
let dragOrigin: Cell | null = null;
let floatEl: HTMLDivElement | null = null;
let floatCv: HTMLCanvasElement | null = null;
let floatCnt: HTMLSpanElement | null = null;

const bpGridEl = document.getElementById('bpGrid') as HTMLElement | null;
const hotRowEl = document.getElementById('bpHotRow') as HTMLElement | null;
if (bpGridEl && hotRowEl) mount();

function mount() {
  buildCells(bpGridEl!, backpack, BACKPACK_SLOTS, 'bp');
  buildCells(hotRowEl!, slots, 9, 'hot');
  setStorageUIListener(render);
  ensureFloat();
  document.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('pointerup', onUp);
  document.addEventListener('contextmenu', (e) => {
    if ((e.target as HTMLElement | null)?.closest?.('#bpGrid,#bpHotRow')) e.preventDefault();
  });
  // 面板关闭 / 页面隐藏时把光标堆塞回存储，避免「拿在手上」的物品丢档
  observePanelClose();
  render();
}

function buildCells(parent: HTMLElement, arr: Array<ItemStack | null>, n: number, kind: 'bp' | 'hot') {
  parent.innerHTML = '';
  for (let i = 0; i < n; i++) {
    const d = document.createElement('div');
    d.className = 'slot bpSlot';
    d.dataset.kind = kind;
    d.dataset.idx = String(i);
    d.setAttribute('role', 'button');
    d.tabIndex = 0;
    d.setAttribute('aria-label', (kind === 'bp' ? '背包格 ' : '快捷栏格 ') + (i + 1));
    const cv = document.createElement('canvas'); cv.width = 48; cv.height = 48;
    const cnt = document.createElement('span'); cnt.className = 'count uiCount';
    d.appendChild(cv); d.appendChild(cnt);
    parent.appendChild(d);
    const cell: Cell = { el: d, cv, cnt, arr, idx: i };
    cells.push(cell);
    d.addEventListener('pointerdown', (e) => onDown(e, cell));
    d.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      if (cursorStack) dropInto(cell); else pickUp(cell);
    });
  }
}

function ensureFloat() {
  if (floatEl) return;
  floatEl = document.createElement('div');
  floatEl.id = 'bpFloat';
  floatEl.style.cssText = 'position:fixed;left:0;top:0;width:48px;height:48px;pointer-events:none;'
    + 'z-index:9999;display:none;filter:drop-shadow(2px 3px 0 rgba(0,0,0,.55));';
  floatCv = document.createElement('canvas'); floatCv.width = 48; floatCv.height = 48;
  floatCv.style.cssText = 'position:absolute;left:0;top:0;width:40px;height:40px;image-rendering:pixelated;';
  floatCnt = document.createElement('span');
  floatCnt.style.cssText = 'position:absolute;right:0;bottom:-2px;font:700 14px/1 monospace;color:#fff;'
    + 'text-shadow:2px 2px 0 #000;';
  floatEl.appendChild(floatCv); floatEl.appendChild(floatCnt);
  document.body.appendChild(floatEl);
}

function drawCell(cell: Cell) {
  const s = cell.arr[cell.idx];
  const g = cell.cv.getContext('2d');
  if (!g) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, 48, 48);
  if (!s) { cell.cnt.textContent = ''; cell.el.title = ''; return; }
  g.imageSmoothingEnabled = false;
  g.drawImage(iconFor(s.type, s.tint), 0, 0);
  if (s.dur !== undefined) {
    const maxDur = durabilityFor(s.type);
    if (maxDur > 0 && s.dur < maxDur) drawDurability(g, s.dur / maxDur);
  }
  cell.cnt.textContent = String(s.count);
  cell.el.title = s.name || String(s.type);
}

function render() {
  for (const c of cells) drawCell(c);
  drawFloat();
}

function drawFloat() {
  if (!floatEl || !floatCv || !floatCnt) return;
  const g = floatCv.getContext('2d');
  if (!g) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, 48, 48);
  if (!cursorStack) { floatEl.style.display = 'none'; floatCnt.textContent = ''; return; }
  floatEl.style.display = 'block';
  g.imageSmoothingEnabled = false;
  g.drawImage(iconFor(cursorStack.type, cursorStack.tint), 0, 0);
  floatCnt.textContent = cursorStack.count > 1 ? String(cursorStack.count) : '';
}

/* ---------- 交互 ---------- */

function onDown(e: PointerEvent, cell: Cell) {
  if (e.button !== 0 && e.button !== 2) return;
  e.preventDefault();
  e.stopPropagation();
  if (!cursorStack) {
    if (!cell.arr[cell.idx]) return;
    if (e.button === 2) pickHalf(cell); else pickUp(cell);
    if (e.button === 0) { dragging = true; dragOrigin = cell; }
    return;
  }
  if (e.button === 2) placeOne(cell); else dropInto(cell);
}

function pickUp(cell: Cell) {
  const s = cell.arr[cell.idx];
  if (!s) return;
  cursorStack = s;
  cell.arr[cell.idx] = null;
  commit();
}

function pickHalf(cell: Cell) {
  const s = cell.arr[cell.idx];
  if (!s) return;
  const take = Math.ceil(s.count / 2);
  cursorStack = { ...s, count: take };
  s.count -= take;
  if (s.count <= 0) cell.arr[cell.idx] = null;
  commit();
}

function sameKind(a: ItemStack, b: ItemStack): boolean {
  return a.type === b.type && a.dur === b.dur && a.tint === b.tint && (a.name ?? '') === (b.name ?? '');
}

/** 光标堆放进目标格：空 → 放下；同类 → 合并（溢出留在光标）；异类 → 交换（目标必须放得下光标堆）。 */
function dropInto(cell: Cell) {
  if (!cursorStack) return;
  const cur = cell.arr[cell.idx];
  const limit = maxStackFor(cursorStack.type);
  if (!cur) {
    cell.arr[cell.idx] = cursorStack;
    cursorStack = null;
  } else if (sameKind(cur, cursorStack)) {
    const move = Math.min(limit - cur.count, cursorStack.count);
    if (move > 0) { cur.count += move; cursorStack.count -= move; }
    if (cursorStack.count <= 0) cursorStack = null;
    else if (move === 0 && cur.count < limit) { /* 满堆，光标原样保留 */ }
  } else {
    const tmp = cur;
    cell.arr[cell.idx] = cursorStack;
    cursorStack = tmp;
  }
  commit();
}

/** 右键：光标有物品 → 放 1 个（异类且目标不空则不动作，官方行为）。 */
function placeOne(cell: Cell) {
  if (!cursorStack) return;
  const cur = cell.arr[cell.idx];
  if (!cur) {
    cell.arr[cell.idx] = { ...cursorStack, count: 1 };
    cursorStack.count -= 1;
  } else if (sameKind(cur, cursorStack) && cur.count < maxStackFor(cur.type)) {
    cur.count += 1;
    cursorStack.count -= 1;
  }
  if (cursorStack.count <= 0) cursorStack = null;
  commit();
}

function commit() {
  updateHotbar();
  updateHeld();
  refreshStorageUI();
  markSaveDirty();
}

function onMove(e: PointerEvent) {
  if (!floatEl) return;
  if (cursorStack) {
    floatEl.style.left = (e.clientX - 20) + 'px';
    floatEl.style.top = (e.clientY - 20) + 'px';
  }
}

function onUp(e: PointerEvent) {
  if (!dragging) return;
  dragging = false;
  const target = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
  const slotEl = target?.closest?.('.bpSlot') as HTMLElement | null;
  const originEl = dragOrigin?.el ?? null;
  dragOrigin = null;
  if (!slotEl || slotEl === originEl || !cursorStack) return;
  const cell = cells.find((c) => c.el === slotEl);
  if (cell) dropInto(cell);
}

/* ---------- 关闭面板兜底 ---------- */
function depositCursor() {
  if (!cursorStack) return;
  const st = cursorStack;
  cursorStack = null;
  if (!returnStackToHotbar(st)) {
    // 存储全满：留在光标里比静默删除安全；下次打开仍可见
    cursorStack = st;
  }
  refreshStorageUI();
}

function observePanelClose() {
  const panel = document.getElementById('craftPanel');
  if (!panel) return;
  let wasOpen = panel.classList.contains('open');
  new MutationObserver(() => {
    const open = panel.classList.contains('open');
    if (wasOpen && !open) depositCursor();
    wasOpen = open;
  }).observe(panel, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', () => { if (document.hidden) depositCursor(); });
}

/* ---------- 可复核测试钩子 ---------- */
type Snap = { type: number; count: number } | null;
const snap = (s: ItemStack | null): Snap => (s ? { type: s.type, count: s.count } : null);
(window as unknown as Record<string, unknown>).__MCC_BP__ = {
  cellCount: () => ({ hot: cells.filter(c => c.arr === slots).length, bp: cells.filter(c => c.arr === backpack).length }),
  state: () => ({ hot: slots.map(snap), bp: backpack.map(snap), cursor: snap(cursorStack) }),
  pickBp: (i: number) => { const c = cells.find(x => x.arr === backpack && x.idx === i); if (c) pickUp(c); return snap(cursorStack); },
  pickHot: (i: number) => { const c = cells.find(x => x.arr === slots && x.idx === i); if (c) pickUp(c); return snap(cursorStack); },
  halfBp: (i: number) => { const c = cells.find(x => x.arr === backpack && x.idx === i); if (c) pickHalf(c); return snap(cursorStack); },
  placeBp: (i: number) => { const c = cells.find(x => x.arr === backpack && x.idx === i); if (c) dropInto(c); return snap(cursorStack); },
  placeHot: (i: number) => { const c = cells.find(x => x.arr === slots && x.idx === i); if (c) dropInto(c); return snap(cursorStack); },
  oneBp: (i: number) => { const c = cells.find(x => x.arr === backpack && x.idx === i); if (c) placeOne(c); return snap(cursorStack); },
  clearCursor: () => { depositCursor(); return snap(cursorStack); },
};
