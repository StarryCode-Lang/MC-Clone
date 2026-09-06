import { IT_STRING } from './blocks';
/* 我的世界 — 网页版
 * 箱子容器：27 格内容物 + 点击取放 / Shift 快速移动 / 世界生成箱子战利品填充
 * 内容物按方块坐标存储（Map "x,y,z" → 27 格数组），由存档系统持久化。
 * 世界生成（巨构/村庄）的宝箱首次打开时按原有战利品表填充。
 */
import { T } from './config';
import { BLOCKS, CHEST, IT_APPLE, IT_BREAD, IT_BUCKET, IT_CHESTPLATE, IT_GAPPLE, IT_HELMET, IT_PEARL, IT_PICK_D, IT_PICK_G, IT_ROD, IT_SHEARS, IT_SWORD_D, IT_SWORD_G, ITEMS } from './blocks';
import { getBlock, setBlock } from './world';
import { AIR } from './blocks';
import { slots, updateHeld, updateHotbar } from './inventory';
import { iconFor } from './creative';
import { showToast } from './creative';
import { keys, player } from './player';
import { _setMouseL, _setMouseR, lockPointer, locked, overlayEl } from './input';
import { markSaveDirty } from './savedata';
import { sndClick } from './audio';
import { spawnDrop } from './fx';


/* ============================================================
   箱子内容物存储
============================================================ */
export const chestContents = new Map(); // "x,y,z" → Array(27)（元素 {type,count}|null）
const ckeyOf = (x, y, z) => x + ',' + y + ',' + z;
export function getChest(x, y, z) {
  const k = ckeyOf(x, y, z);
  let arr = chestContents.get(k);
  if (!arr) {
    arr = new Array(27).fill(null);
    chestContents.set(k, arr);
    genLoot(arr); // 世界生成宝箱：首次访问按战利品表填充（玩家放置的箱子在 tryPlace 已建空格）
    markSaveDirty();
  }
  return arr;
}
/* —— 世界生成宝箱战利品表（与旧破坏掉落逻辑同池）—— */
function genLoot(arr) {
  const put = (type, count = 1) => {
    for (let i = 0; i < 27; i++) if (!arr[i]) { arr[i] = { type, count }; return; }
  };
  const n = 2 + (Math.random() * 2 | 0);
  for (let i = 0; i < n; i++) put(IT_APPLE);
  put(IT_STRING, 1 + (Math.random() * 4 | 0));
  const roll = Math.random();
  if (roll < 0.20) put(IT_SWORD_D);
  else if (roll < 0.38) put(IT_PICK_D);
  else if (roll < 0.50) put(IT_HELMET);
  else if (roll < 0.60) put(IT_SWORD_G);
  else if (roll < 0.68) put(IT_PICK_G);
  else if (roll < 0.76) put(IT_CHESTPLATE);
  else if (roll < 0.83) { put(IT_PEARL); put(IT_PEARL); }
  else if (roll < 0.90) put(IT_GAPPLE);
  else if (roll < 0.95) { put(IT_BUCKET); put(IT_ROD); }
  else { put(IT_SHEARS); put(IT_BREAD); }
}
/* —— 破坏箱子：内容物全部散落（spawnDrop 一次一个），删除记录 —— */
export function dropChestContents(x, y, z) {
  const arr = getChest(x, y, z);
  for (const s of arr) if (s) for (let i = 0; i < s.count; i++) spawnDrop(x + 0.5, y + 0.4, z + 0.5, s.type, 0, 0, 0.6);
  chestContents.delete(ckeyOf(x, y, z));
  markSaveDirty();
}
/* —— 存档序列化 / 恢复（save.ts 经全局钩子调用，避免循环导入）—— */
export function serializeChests() {
  const out = {};
  for (const [k, arr] of chestContents) out[k] = arr.map(s => (s ? [s.type, s.count] : 0));
  return out;
}
export function restoreChests(obj) {
  chestContents.clear();
  if (!obj || typeof obj !== 'object') return;
  for (const k in obj) {
    const arr = obj[k];
    if (!Array.isArray(arr)) continue;
    chestContents.set(k, arr.map(e => (e && e.length === 2 ? { type: e[0], count: e[1] } : null)));
  }
}
(globalThis as any).__chestSerializer = serializeChests;
(globalThis as any).__chestRestorer = restoreChests;


/* ============================================================
   箱子界面
============================================================ */
const panel = document.getElementById('chestPanel');
const gridEl = document.getElementById('chestGrid');
const invRowEl = document.getElementById('chestInvRow');
const cursorCv = document.getElementById('chestCursor') as HTMLCanvasElement;
export let chestOpen = false;
let curChest: Array<{ type: number, count: number } | null> | null = null; // 当前打开箱子的 27 格
let cursorStack: { type: number, count: number } | null = null; // 鼠标手持堆
const cellEls: Array<{ el: HTMLElement, cv: HTMLCanvasElement, cnt: HTMLElement }> = [];

function makeCell(parent) {
  const d = document.createElement('div');
  d.className = 'invSlot';
  const cv = document.createElement('canvas');
  cv.width = 48; cv.height = 48;
  const cnt = document.createElement('span');
  cnt.className = 'count';
  cnt.style.cssText = 'position:absolute;right:3px;bottom:1px;font-size:13px;font-weight:700;color:#fff;text-shadow:1px 1px 0 #000;';
  d.style.position = 'relative';
  d.appendChild(cv); d.appendChild(cnt);
  parent.appendChild(d);
  return { el: d, cv, cnt };
}
export { makeCell, drawStack, mergeInto }; // 熔炉面板复用（furnace.ts）
// 27 格箱子 + 9 格快捷栏
const chestCells: any[] = [], hotCells: any[] = [];
for (let i = 0; i < 27; i++) { const c = makeCell(gridEl); chestCells.push(c); cellEls.push(c); }
for (let i = 0; i < 9; i++) { const c = makeCell(invRowEl); hotCells.push(c); }

function drawStack(cv, cnt, s) {
  const g = cv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, 48, 48);
  if (s) {
    g.imageSmoothingEnabled = false;
    g.drawImage(iconFor(s.type), 0, 0);
    cnt.textContent = s.count;
  } else cnt.textContent = '';
}
function redraw() {
  if (!curChest) return;
  for (let i = 0; i < 27; i++) drawStack(chestCells[i].cv, chestCells[i].cnt, curChest[i]);
  for (let i = 0; i < 9; i++) drawStack(hotCells[i].cv, hotCells[i].cnt, slots[i]);
  drawCursor();
}
function drawCursor() {
  const g = cursorCv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, 40, 40);
  if (cursorStack) {
    g.imageSmoothingEnabled = false;
    g.drawImage(iconFor(cursorStack.type), -4, -4, 48, 48);
    g.fillStyle = '#fff';
    g.font = 'bold 13px sans-serif';
    g.fillText(String(cursorStack.count), 22, 38);
    cursorCv.style.display = 'block';
  } else cursorCv.style.display = 'none';
}
document.addEventListener('mousemove', (e) => {
  if (!chestOpen) return;
  cursorCv.style.left = (e.clientX - 16) + 'px';
  cursorCv.style.top = (e.clientY - 16) + 'px';
});

/* —— 堆叠工具：同类型可合并（上限 64）—— */
function mergeInto(dst, s) {
  if (!dst) return s;
  if (dst.type === s.type && dst.count < 64) {
    const move = Math.min(64 - dst.count, s.count);
    dst.count += move; s.count -= move;
  }
  return s.count > 0 ? s : null;
}
function slotClick(arr, i, isHotbar) {
  const cur = arr[i];
  if (cur && cursorStack && cur.type === cursorStack.type) {
    // 同类合并：目标格保留合并后的堆，鼠标只留剩余
    const rest = mergeInto(cur, cursorStack);
    arr[i] = cur;
    cursorStack = rest;
  } else {
    arr[i] = cursorStack; cursorStack = cur || null;
  }
  sndClick();
  markSaveDirty();
  updateHotbar(); updateHeld(); redraw();
}
function quickMove(arr, i, isHotbar) {
  // Shift+点击：箱子 ⇄ 快捷栏 快速搬运
  const s = arr[i];
  if (!s) return;
  const target = isHotbar ? curChest! : slots;
  // 先找同类堆叠，再找空位
  for (let j = 0; j < target.length && s.count > 0; j++) {
    const t = target[j];
    if (t && t.type === s.type && t.count < 64) { const keep = mergeInto(t, s); if (!keep) break; }
  }
  if (s.count > 0) for (let j = 0; j < target.length; j++) if (!target[j]) { target[j] = s; s.count = 0; break; }
  arr[i] = s.count > 0 ? s : null;
  sndClick();
  markSaveDirty();
  updateHotbar(); updateHeld(); redraw();
}
for (let i = 0; i < 27; i++) {
  chestCells[i].el.addEventListener('click', (e) => {
    if (!curChest) return;
    if (e.shiftKey) quickMove(curChest, i, false); else slotClick(curChest, i, false);
  });
}
for (let i = 0; i < 9; i++) {
  hotCells[i].el.addEventListener('click', (e) => {
    if (!curChest) return;
    if (e.shiftKey) quickMove(slots, i, true); else slotClick(slots, i, true);
  });
}

/* —— 打开 / 关闭 —— */
export function openChest(x, y, z) {
  if (chestOpen) return;
  curChest = getChest(x, y, z);
  chestOpen = true;
  panel.classList.add('open');
  _setMouseL(_setMouseR(false));
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock();
  redraw();
}
export function closeChest(backToPause = false) {
  if (!chestOpen) return;
  chestOpen = false;
  // 手里没放回去的堆：先尝试放回箱子/快捷栏，否则就地掉落
  if (cursorStack) {
    let s = cursorStack;
    if (curChest) for (let i = 0; i < 27 && s.count > 0; i++) if (!curChest[i]) { curChest[i] = s; s = null; break; }
    if (s && s.count > 0) {
      for (let i = 0; i < 9 && s && s.count > 0; i++) if (!slots[i]) { slots[i] = s; s = null; }
    }
    if (s && s.count > 0) for (let i = 0; i < s.count; i++) spawnDrop(player.pos.x, player.pos.y + 0.5, player.pos.z, s.type, 0, 0, 0.5);
    cursorStack = null;
  }
  curChest = null;
  panel.classList.remove('open');
  drawCursor();
  markSaveDirty();
  if (backToPause) overlayEl.style.display = 'flex';
  else lockPointer();
}
