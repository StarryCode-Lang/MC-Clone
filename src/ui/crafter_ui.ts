/* 我的世界 — 网页版
 * 合成器界面（官方 minecraft.wiki/w/Crafter，2026-11-21 抓取）：
 *  - 右键打开 3×3 库存界面；格子可放/取；红石上升沿按配方合成一次；
 *  - **无输出预览格**（官方 Crafter 直接推出产物，界面里只有 9 格内部库存）。
 * 本项目口径：
 *  - 3×3 = crafter.ts 的 CrafterState.slots（数据层唯一真源，随存档保存）；
 *    界面只读写这 9 格，不另存副本，关闭界面时**不倒出**（官方关闭后内容留在合成器里）；
 *  - 左键格子：有物品 → 整堆取回快捷栏（快捷栏放不下则留在格内）；空格 → 把当前
 *    选中的快捷栏格整堆放入（复用 gui_station.createStationIo，与铁砧/砂轮同语义）；
 *  - 右键格子：取 1 个（可拆分的普通材料堆；工具/附魔/改名等不可拆分物品按整堆处理）；
 *  - 底部一排 9 个快捷栏格只读展示 + 点击切换 selIdx；面板在打开期间每 250ms 轮询
 *    库存签名重绘（红石可能在你开着界面时完成一次合成，需要跟着刷新）；
 *  - 打开时释放游戏输入（同铁砧：清按键、退指针锁、隐藏暂停层），E / Esc 关闭；
 *  - 破坏方块时 interaction 调 closeCrafterAt 关闭（内容仍由 dropCrafterContents 散落）。
 *
 * 与既有快捷投料的兼容：interaction 在「手持物品右键」时仍走 insertIntoCrafter 快投，
 * 空手右键才开这个界面 —— 既有自动化契约与手感不受影响。界面内改动 9 格后照
 * interaction 的做法 notifyRedstone 一次，让比较器读数与触发器网络重算。
 */
import { ensureCrafter, type CrafterState } from '../crafter';
import { drawDurability, selectSlot, selIdx, slots, updateHeld, updateHotbar } from '../inventory';
import { _setMouseL, _setMouseR, releaseGameInput } from '../input';
import { keys } from '../player';
import { markSaveDirty } from '../savedata';
import { iconFor, showToast } from '../creative';
import { bindStackPainters, drawItemStack } from './gui_draw';
import { createStationIo } from './gui_station';
import { maxStackFor } from '../blocks';
import { notifyRedstone } from '../redstone';
import { playNoise } from '../audio';
import type { ItemStack } from '../types';
import { closePanelAndResume, closePanelsInGroup, markPanelOpen, registerPanel } from './panels';

const panel = document.getElementById('crafterPanel') as HTMLElement;
const gridEl = document.getElementById('crafterGrid') as HTMLElement;
const hotbarEl = document.getElementById('crafterHotbar') as HTMLElement;
const closeBtn = document.getElementById('crafterClose') as HTMLElement | null;
if (!panel || !gridEl || !hotbarEl) throw new Error('Missing crafter UI elements');

let open = false;
let anchor: { x: number; y: number; z: number; t: number } | null = null;
/** 当前界面绑定的库存（draw 时刷新；关闭后置 null）。 */
let active: CrafterState | null = null;
let lastSig = '';
let ticker: ReturnType<typeof setInterval> | null = null;

/* ---- 3×3 / 快捷栏 DOM（一次创建，HMR 重入时重建） ---- */
const gridCv: HTMLCanvasElement[] = [];
const hotCells: HTMLElement[] = [];
const hotCv: HTMLCanvasElement[] = [];
gridEl.innerHTML = '';
hotbarEl.innerHTML = '';
for (let i = 0; i < 9; i++) {
  const cell = document.createElement('div');
  cell.className = 'workSlot';
  cell.setAttribute('role', 'button');
  cell.tabIndex = 0;
  const cv = document.createElement('canvas');
  cv.width = 48; cv.height = 48;
  cell.appendChild(cv);
  cell.addEventListener('click', () => clickSlot(i));
  // 右键走 contextmenu：此前同时绑 click 与 mousedown(right)，一次右键会执行
  // 「取 1 个 + 整堆取回」两步。
  cell.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    rightClickSlot(i); // 官方：右键取 1
  });
  cell.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clickSlot(i); }
  });
  gridEl.appendChild(cell);
  gridCv.push(cv);

  const hc = document.createElement('div');
  hc.className = 'hotCell';
  hc.setAttribute('role', 'button');
  hc.tabIndex = 0;
  const hcv = document.createElement('canvas');
  hcv.width = 48; hcv.height = 48;
  hc.appendChild(hcv);
  hc.addEventListener('click', () => selectHotbar(i));
  // 键盘激活（与 3×3 格同模式；tabIndex=0 但此前只有 click）
  hc.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectHotbar(i); } });
  hotbarEl.appendChild(hc);
  hotCells.push(hc); hotCv.push(hcv);
}
closeBtn?.addEventListener('click', () => closeCrafter());

/* ---- 进/出快捷栏（共享工厂；9 格映射到 CrafterState.slots） ----
 * 延迟到首次打开时创建：本模块会被 interaction 拉进红石/装饰类契约的打包图，
 * 顶层读取 inventory.slots（循环依赖 inventory↔creative）会在模块求值期触发 TDZ
 * （ReferenceError: Cannot access 'slots' before initialization）。打开时再取真实对象。 */
let io: ReturnType<typeof createStationIo> | null = null;
function ensureIo(): ReturnType<typeof createStationIo> {
  if (io) return io;
  bindStackPainters({ icon: iconFor, durability: drawDurability });
  io = createStationIo({
    slotCount: 9,
    getSlot: (slot) => (active ? active.slots[slot] ?? null : null),
    setSlot: (slot, v) => { if (active) { active.slots[slot] = v; markSaveDirty(); } },
    getSlots: () => slots,
    getSelIdx: () => selIdx,
    pos: () => (anchor ? { x: anchor.x, y: anchor.y, z: anchor.z } : null),
    updateHotbar, updateHeld, markSaveDirty,
    redraw: () => draw(),
  });
  return io;
}

/** 9 格内容变化后通知红石（比较器读数 / 触发器网络；与 interaction 快投路径一致）。 */
function notifyAt() {
  if (!anchor) return;
  notifyRedstone(anchor.x, anchor.y, anchor.z, anchor.t, anchor.t);
}

/* ---- 点击语义 ---- */
function clickSlot(i: number) {
  if (!open || !active) return;
  ensureIo().slotClick(i);
  notifyAt();
  playNoise(0.04, 'bandpass', 1000, 0.03);
  refreshSig();
}
/** 从物品堆拆出 1 个（保留耐久/附魔/改名/染色 —— 不可拆分的堆只应整堆移动）。 */
function splitOne(s: ItemStack): ItemStack {
  const st: ItemStack = { type: s.type, count: 1 };
  if (s.dur !== undefined) st.dur = s.dur;
  if (s.ench) st.ench = s.ench.slice();
  if (s.name !== undefined) st.name = s.name;
  if (s.pw !== undefined) st.pw = s.pw;
  if (s.tint !== undefined) st.tint = s.tint;
  return st;
}
/** 把 1 个物品放进快捷栏：选中格优先，其次同类未满堆，最后空格。 */
function giveOne(s: ItemStack): boolean {
  const cap = maxStackFor(s.type);
  const putInto = (h: ItemStack): boolean => {
    if (h.type !== s.type || h.count >= cap) return false;
    h.count++;
    return true;
  };
  const sel = slots[selIdx];
  if (!sel) slots[selIdx] = splitOne(s);
  else if (putInto(sel)) { /* 已并入选中格 */ }
  else {
    let done = false;
    for (let i = 0; i < 9 && !done; i++) { const h = slots[i]; if (h && putInto(h)) done = true; }
    if (!done) {
      for (let i = 0; i < 9 && !done; i++) if (!slots[i]) { slots[i] = splitOne(s); done = true; }
    }
    if (!done) return false;
  }
  updateHotbar(); updateHeld(); markSaveDirty();
  return true;
}
function rightClickSlot(i: number) {
  if (!open || !active) return;
  const s = active.slots[i];
  if (!s) { clickSlot(i); return; } // 空格右键等同左键放入，避免无反馈
  // 工具/附魔/改名/染色物品不可拆分（官方一格物品整体移动），按整堆取回
  const indivisible = s.count <= 1 || s.dur !== undefined || (s.ench?.length ?? 0) > 0
    || s.name !== undefined || s.tint !== undefined;
  if (indivisible) { clickSlot(i); return; }
  if (!giveOne(s)) { showToast('快捷栏已满'); return; }
  s.count--;
  if (s.count <= 0) active.slots[i] = null;
  markSaveDirty();
  notifyAt();
  playNoise(0.04, 'bandpass', 1000, 0.03);
  refreshSig();
}
function selectHotbar(i: number) {
  if (!open) return;
  selectSlot(i);
  draw();
}

/* ---- 绘制 ---- */
/* 画笔注册在 ensureIo（首次打开）完成，避免模块求值期访问 creative/inventory 的循环出口。 */
function signature(st: CrafterState): string {
  const one = (s: ItemStack | null) => (s ? s.type + ':' + s.count : '-');
  return st.slots.map(one).join(',') + '|' + slots.map(one).join(',') + '|' + selIdx;
}
function refreshSig() {
  if (active) lastSig = signature(active);
}
function draw() {
  if (!open || !anchor) return;
  active = ensureCrafter(anchor.x, anchor.y, anchor.z, anchor.t);
  for (let i = 0; i < 9; i++) {
    drawItemStack(gridCv[i]!, active.slots[i] ?? null);
    drawItemStack(hotCv[i]!, slots[i] ?? null);
    hotCells[i]!.classList.toggle('sel', i === selIdx);
  }
  lastSig = signature(active);
}
/** 打开期间轮询签名：红石在界面开着时完成合成也要立即反映到 9 格。 */
function ensureTicker() {
  if (ticker !== null) return;
  ticker = setInterval(() => {
    if (!open) { stopTicker(); return; }
    if (!active) return;
    if (signature(active) !== lastSig) draw();
  }, 250) as unknown as ReturnType<typeof setInterval>;
  (ticker as unknown as { unref?: () => void }).unref?.(); // node 契约：不阻止进程退出
}
function stopTicker() {
  if (ticker === null) return;
  clearInterval(ticker as unknown as number);
  ticker = null;
}

/* ---- 开关 ---- */
/** 打开合成器界面（facing 触发的方块 id 一并记下，写回 9 格后重算红石用）。 */
export function openCrafter(x: number, y: number, z: number, t: number): void {
  if (open) return; // 不与箱子/工作台等面板叠加：interaction 只在无面板时右键可达
  closePanelsInGroup('panel', 'crafterPanel'); // 同组面板互斥
  open = true;
  markPanelOpen('crafterPanel');
  anchor = { x, y, z, t };
  active = ensureCrafter(x, y, z, t);
  ensureIo(); // 延迟创建快捷栏工厂 + 画笔注册（避免模块求值期访问 inventory.slots）
  panel.classList.add('open');
  releaseGameInput(false);
  _setMouseL(false); _setMouseR(false);
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock();
  hideOverlay(); // input.ts 的 pointerlockchange 不认识本面板，退回暂停层时压掉
  draw();
  ensureTicker();
}
/** 关闭界面：**不倒出** 9 格（官方关闭后内容留在合成器里，存档随 crafter.ts 落档）。 */
export function closeCrafter(backToPause = false): void {
  if (!open) return;
  open = false;
  panel.classList.remove('open');
  active = null;
  anchor = null;
  lastSig = '';
  stopTicker();
  updateHotbar(); updateHeld(); markSaveDirty();
  closePanelAndResume({ backToPause });
}

/* —— 面板注册表：E / Esc 与触屏「返回游戏」统一关闭 —— */
registerPanel({ id: 'crafterPanel', isOpen: () => open, close: () => closeCrafter(), group: 'panel' });
export function isCrafterOpen(): boolean { return open; }
/** 破坏方块时的定向关闭：仅当界面开在该坐标才关（内容散落仍由 dropCrafterContents 负责）。 */
export function closeCrafterAt(x: number, y: number, z: number): boolean {
  if (!open || !anchor || anchor.x !== x || anchor.y !== y || anchor.z !== z) return false;
  closeCrafter();
  return true;
}

/* ---- 暂停层压制 ----
 * input.ts 的面板清单已改为注册表（见 src/ui/panels.ts），本面板登记后
 * pointerlockchange 会正确隐藏 #overlay，不再需要 setTimeout 补丁；
 * E / Esc 也由 input.ts 的面板栈统一分发。 */
function hideOverlay() {
  const ov = document.getElementById('overlay') as HTMLElement | null;
  if (ov) ov.style.display = 'none';
}

/* ==== 自动化测试钩子（浏览器 autotest / 契约测试共用点击处理） ==== */
const snap = (s: ItemStack | null) => (s
  ? { type: s.type, count: s.count, dur: s.dur, ench: s.ench ? s.ench.slice() : undefined, name: s.name, tint: s.tint }
  : null);
/** 测试钩子：界面状态（开闭、坐标、9 格与快捷栏快照）。 */
export function crafterUiState() {
  const st = active;
  return {
    open,
    anchor: anchor ? { x: anchor.x, y: anchor.y, z: anchor.z, t: anchor.t } : null,
    slots: st ? st.slots.map(snap) : [],
    hotbar: slots.map(snap),
    selIdx,
  };
}
/** 测试钩子：点击 3×3 第 idx 格（button 2 = 右键取 1）。 */
export function crafterUiClick(idx: number, button: 0 | 2 = 0) {
  if (button === 2) rightClickSlot(idx); else clickSlot(idx);
}
/** 测试钩子：点击快捷栏第 i 格（切换 selIdx）。 */
export function crafterUiSelectHotbar(i: number) { selectHotbar(i); }
/** 当前打开坐标（未打开 = null）。 */
export function crafterUiAnchor(): { x: number; y: number; z: number } | null {
  return anchor ? { x: anchor.x, y: anchor.y, z: anchor.z } : null;
}
