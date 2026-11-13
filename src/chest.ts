import { IT_STRING } from './blocks';
import { biomeAt } from './worldgen';
import { FANTASY_WORLD } from './config';
import { wonderLoot } from './wonder_r28_loot';
/* 我的世界 — 网页版
 * 箱子容器：27 格内容物 + 点击取放 / Shift 快速移动 / 世界生成箱子战利品填充
 * 内容物按方块坐标存储（Map "x,y,z" → 27 格数组），由存档系统持久化。
 * 世界生成（巨构/村庄）的宝箱首次打开时按原有战利品表填充。
 */
import { IT_APPLE, IT_COD, IT_INK_SAC, IT_MELON_SLICE, IT_FEATHER, IT_SNOWBALL, IT_BREAD, IT_BUCKET, IT_CHESTPLATE, IT_EXP_BOTTLE, IT_GAPPLE, IT_GOLD_NUGGET, IT_HELMET, IT_PEARL, IT_PICK_D, IT_PICK_G, IT_ROD, IT_SALMON, IT_SHEARS, IT_SWORD_D, IT_SWORD_G, CHEST, chestFrontDir, isBed, isChest, maxStackFor, OPAQUE } from './blocks';
import { sameItem } from './enchants';
import { getBlock } from './world';
import { T } from './config';
import { hideChestLid, showChestLid } from './chest_lid';
import { slots, updateHeld, updateHotbar } from './inventory';
import { iconFor, showToast } from './creative';
import { keys, player } from './player';
import { _setMouseL, _setMouseR, lockPointer, overlayEl, releaseGameInput } from './input';
import { deserializeSlots, markSaveDirty, serializeSlots } from './savedata';
import { sndChest, sndClick } from './audio';
import { spawnDrop } from './fx';
import type { SerializedSlot } from './types';
import { transferStack } from './stack_ops';


/* ============================================================
   箱子内容物存储
   每个箱子各自持有 27 格；相邻且同朝向的两个箱子在界面上合成 54 格大箱子（官方 Large chest）。
   存两个 27 格数组而不是一个 54 格数组，是为了破坏一半时「只掉该半内容、另一半继续当小箱子」。
============================================================ */
type Stack = { type: number; count: number; dur?: number };
export const chestContents = new Map<string, Array<Stack | null>>(); // "x,y,z" → Array(27)（元素 {type,count}|null）
const ckeyOf = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
/* —— 潜行放置不合并（官方 Chest：按住潜行放置的箱子不与相邻箱子合成大箱；
 * 官方没有解除方式——标记保持到箱子被破坏）—— */
const noMerge = new Set<string>(); // 带标记的箱子坐标（永不并入大箱，另一方也不与它合并）
export function markChestNoMerge(x: number, y: number, z: number) {
  noMerge.add(ckeyOf(x, y, z));
  markSaveDirty();
}
export function clearChestNoMerge(x: number, y: number, z: number) {
  if (noMerge.delete(ckeyOf(x, y, z))) markSaveDirty();
}
export function isChestNoMerge(x: number, y: number, z: number): boolean {
  return noMerge.has(ckeyOf(x, y, z));
}
export function getChest(x: number, y: number, z: number): Array<Stack | null> {
  const k = ckeyOf(x, y, z);
  let arr = chestContents.get(k);
  if (!arr) {
    arr = new Array(27).fill(null);
    chestContents.set(k, arr);
    genLoot(arr, x, z); // 世界生成宝箱：首次访问按战利品表填充（玩家放置的箱子在 tryPlace 已建空格）
    markSaveDirty();
  }
  return arr;
}
/** 大箱子的另一半（官方：相邻 + 同朝向才合并；任一侧已有第三个箱子则不合并，避免三连箱）。
 *  潜行放置的不合并标记（noMerge）：任一侧带标记即不合并（官方 Sneak-place 规则）。 */
export function chestPartner(x: number, y: number, z: number, blockId: number): [number, number, number] | null {
  if (!isChest(blockId)) return null;
  const selfMarked = noMerge.has(ckeyOf(x, y, z));
  const [fx, fz] = chestFrontDir(blockId);
  const px = fz, pz = -fx; // 面朝箱子时玩家的左手方向
  for (const sgn of [1, -1]) {
    const nx = x + px * sgn, nz = z + pz * sgn;
    if (selfMarked || noMerge.has(ckeyOf(nx, y, nz))) continue; // 带标记的箱子永不并入（另一方也不与它合并）
    const nb = getBlock(nx, y, nz);
    if (!isChest(nb)) continue;
    const [nfx, nfz] = chestFrontDir(nb);
    if (nfx !== fx || nfz !== fz) continue; // 朝向不同不合并
    if (isChest(getBlock(x - px * sgn, y, z - pz * sgn))) continue; // 对面也有箱子：试另一侧
    return [nx, y, nz];
  }
  return null;
}

/* —— 双箱正面左右半贴图（权威纯函数；mesher.ts / rust mesher.rs 同型实现）——
 * 官方 Chest 双箱正面只有一半带锁扣：锁扣在面朝观察者的右半，左半为无锁扣正面。
 * 返回正面图块：单箱/右半 = 31（带锁扣），双箱左半 = 103（无锁扣，atlas.ts chestBase）。 */
export const CHEST_FRONT_TILE = 31;
export const CHEST_FRONT_LEFT_TILE = 103;
export function chestFrontTile(
  getBlockFn: (x: number, y: number, z: number) => number,
  x: number, y: number, z: number, blockId: number,
): number {
  const [fx, fz] = chestFrontDir(blockId);
  const rx = fz, rz = -fx; // 面朝箱子时观察者的右手方向
  const sameFacing = (bx: number, bz: number): boolean => {
    const b = getBlockFn(bx, y, bz);
    if (!isChest(b)) return false;
    const [nfx, nfz] = chestFrontDir(b);
    return nfx === fx && nfz === fz;
  };
  // 观察者右侧邻是同朝向箱、反侧不是 → 本格是双箱的左半（接缝在左侧）→ 无锁扣
  return sameFacing(x + rx, z + rz) && !sameFacing(x - rx, z - rz) ? CHEST_FRONT_LEFT_TILE : CHEST_FRONT_TILE;
}
/* —— 世界生成宝箱战利品表（与旧破坏掉落逻辑同池）—— */
function genLoot(arr: Array<Stack | null>, bx = 0, bz = 0) {
  const put = (type: number, count = 1) => {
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
  // D118 战利品池扩展：金粒 / 经验瓶（官方结构战利品常见小件，各 1/3 概率）
  if (Math.random() < 1 / 3) put(IT_GOLD_NUGGET, 1 + (Math.random() * 3 | 0));
  if (Math.random() < 1 / 3) put(IT_EXP_BOTTLE, 1 + (Math.random() * 2 | 0));
  // R7-C D208 官方 Shipwreck loot：鳕鱼/鲑鱼/墨囊（官方沉船大量产鱼；共享结构宝箱小件池近似）
  if (Math.random() < 1 / 3) put(Math.random() < 0.6 ? IT_COD : IT_SALMON, 2 + (Math.random() * 3 | 0));
  if (Math.random() < 1 / 4) put(IT_INK_SAC, 1 + (Math.random() * 2 | 0));
  // D146 官方结构战利品群系差异：雪原=雪球、丛林=西瓜片（官方雪屋/丛林神庙小件近似）
  const bio = biomeAt(bx, bz);
  if (bio === 'snow') put(IT_SNOWBALL, 2 + (Math.random() * 3 | 0));
  else if (bio === 'jungle') put(IT_MELON_SLICE, 2 + (Math.random() * 3 | 0));
  // R28-A 奇观宝藏表：宝箱落在时代巨构场址内时加料专属战利品（hash 确定性）
  if (FANTASY_WORLD) wonderLoot(arr, bx, bz);
}
/* —— 破坏箱子：内容物全部散落（spawnDrop 一次一个），删除记录（不合并标记一并清除）—— */
export function dropChestContents(x: number, y: number, z: number) {
  const arr = getChest(x, y, z);
  for (const s of arr) if (s) for (let i = 0; i < s.count; i++) spawnDrop(x + 0.5, y + 0.4, z + 0.5, s.type, 0, 0, 0.6);
  chestContents.delete(ckeyOf(x, y, z));
  noMerge.delete(ckeyOf(x, y, z));
  markSaveDirty();
}
/* —— 存档序列化 / 恢复（save.ts 经全局钩子调用，避免循环导入）——
 * schema（Day7 扩展）：值 = 27 个槽位（旧档形状）| 27 个槽位 + 第 28 元素 1
 * （1 = 潜行放置不合并标记；旧档无该元素 → 无标记。save.ts 只透传 JSON，
 * restoreChests 兼容两种形状。） */
const NO_MERGE_MARK = 1;
export function serializeChests(): Record<string, SerializedSlot[]> {
  const out: Record<string, SerializedSlot[]> = {};
  // 走 savedata 的统一槽位编码：箱子里的工具/盔甲要保留耐久与附魔（旧实现只存 type/count，读档即丢）
  for (const [k, arr] of chestContents) {
    const slots = serializeSlots(arr);
    if (noMerge.has(k)) slots.push(NO_MERGE_MARK as unknown as SerializedSlot);
    out[k] = slots;
  }
  return out;
}
export function restoreChests(obj: unknown) {
  chestContents.clear();
  noMerge.clear();
  if (!obj || typeof obj !== 'object') return;
  for (const [k, arr] of Object.entries(obj)) {
    if (!Array.isArray(arr)) continue;
    // 第 28 元素 = 不合并标记（严格判 1，避免与未来扩展混淆）；其余形状照旧
    if (arr.length === 28 && arr[27] === NO_MERGE_MARK) {
      const [x, y, z] = k.split(',').map(Number);
      if (Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z)) noMerge.add(k);
      chestContents.set(k, deserializeSlots(arr.slice(0, 27), 27));
    } else {
      chestContents.set(k, deserializeSlots(arr, arr.length));
    }
  }
}
globalThis.__chestSerializer = serializeChests;
globalThis.__chestRestorer = restoreChests;


/* ============================================================
   箱子界面
============================================================ */
const panel = document.getElementById('chestPanel') as HTMLElement;
const gridEl = document.getElementById('chestGrid') as HTMLElement;
const invRowEl = document.getElementById('chestInvRow') as HTMLElement;
const cursorCv = document.getElementById('chestCursor') as HTMLCanvasElement;
if (!panel || !gridEl || !invRowEl || !cursorCv) throw new Error('Missing chest UI elements');
export let chestOpen = false;
const SINGLE_SLOTS = 27, LARGE_SLOTS = 54;
let viewSize = SINGLE_SLOTS; // 当前界面格数：小箱子 27、大箱子 54
let curChest: Array<{ type: number, count: number } | null> | null = null; // 当前界面视图（27 或 54 格）
let chestHalves: Array<Array<Stack | null>> = []; // 视图对应的实际存储（1 或 2 个 27 格数组）
let cursorStack: { type: number, count: number } | null = null; // 鼠标手持堆
const cursorHooks = globalThis.__containerCursorSerializers || (globalThis.__containerCursorSerializers = []);
cursorHooks.push(() => cursorStack ? { type: cursorStack.type, count: cursorStack.count } : null);
const cellEls: Array<{ el: HTMLElement, cv: HTMLCanvasElement, cnt: HTMLElement }> = [];

function makeCell(parent: HTMLElement) {
  const d = document.createElement('div');
  d.className = 'invSlot';
  d.setAttribute('role', 'gridcell'); d.tabIndex = 0;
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
// 54 格（大箱子用满 6 行，小箱子隐藏后三行）+ 9 格快捷栏
type ActivationEvent = Event & { shiftKey?: boolean };
const chestCells: ReturnType<typeof makeCell>[] = [], hotCells: ReturnType<typeof makeCell>[] = [];
for (let i = 0; i < LARGE_SLOTS; i++) { const c = makeCell(gridEl); chestCells.push(c); cellEls.push(c); }
for (let i = 0; i < 9; i++) { const c = makeCell(invRowEl); hotCells.push(c); }

/** 视图 → 实际存储：容器界面所有改动都经这里落回各自的 27 格数组。 */
function commitChestView() {
  if (!curChest || chestHalves.length === 0) return;
  for (let h = 0; h < chestHalves.length; h++) {
    const arr = chestHalves[h];
    for (let i = 0; i < SINGLE_SLOTS; i++) arr[i] = curChest[h * SINGLE_SLOTS + i];
  }
  markSaveDirty();
}

function drawStack(cv: HTMLCanvasElement, cnt: HTMLElement, s: Stack | null) {
  const g = cv.getContext('2d');
  if (!g) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, 48, 48);
  if (s) {
    g.imageSmoothingEnabled = false;
    g.drawImage(iconFor(s.type), 0, 0);
    cnt.textContent = String(s.count);
  } else cnt.textContent = '';
}
function redraw() {
  if (!curChest) return;
  for (let i = 0; i < LARGE_SLOTS; i++) {
    if (i < viewSize) { chestCells[i].el.style.display = ''; drawStack(chestCells[i].cv, chestCells[i].cnt, curChest[i]); }
    else { chestCells[i].el.style.display = 'none'; drawStack(chestCells[i].cv, chestCells[i].cnt, null); }
  }
  for (let i = 0; i < 9; i++) drawStack(hotCells[i].cv, hotCells[i].cnt, slots[i]);
  drawCursor();
}
function drawCursor() {
  const g = cursorCv.getContext('2d');
  if (!g) return;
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
function mergeInto(dst: Stack | null, s: Stack): Stack | null {
  if (!dst) return s;
  // 同类才合并；上限按注册表（工具/盔甲 maxStack=1，不能叠成 2）；附魔不同的同种物品也不合并
  const limit = maxStackFor(s.type);
  if (sameItem(dst, s) && limit > 1 && dst.count < limit) {
    const move = Math.min(limit - dst.count, s.count);
    dst.count += move; s.count -= move;
  }
  return s.count > 0 ? s : null;
}
function slotClick(arr: Array<Stack | null>, i: number, inChest: boolean) {
  const cur = arr[i];
  if (cur && cursorStack && cur.type === cursorStack.type) {
    // 同类合并：目标格保留合并后的堆，鼠标只留剩余
    const rest = mergeInto(cur, cursorStack);
    arr[i] = cur;
    cursorStack = rest;
  } else {
    arr[i] = cursorStack; cursorStack = cur || null;
  }
  if (inChest) commitChestView();
  sndClick();
  markSaveDirty();
  updateHotbar(); updateHeld(); redraw();
}
function quickMove(arr: Array<Stack | null>, i: number, isHotbar: boolean) {
  // Shift+点击：箱子 ⇄ 快捷栏 快速搬运（大箱子按 54 格目标寻找空位/并堆）
  if (!arr[i]) return;
  const target = isHotbar ? curChest! : slots;
  transferStack(arr, i, target);
  commitChestView(); // 两个方向都可能改到视图（大箱子视图是副本），统一落回存储
  sndClick();
  markSaveDirty();
  updateHotbar(); updateHeld(); redraw();
}
for (let i = 0; i < LARGE_SLOTS; i++) {
  const activate = (e: ActivationEvent) => {
    if (!curChest || i >= viewSize) return;
    if (e.shiftKey) quickMove(curChest, i, false); else slotClick(curChest, i, true);
  };
  chestCells[i].el.addEventListener('click', activate);
  chestCells[i].el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(e); } });
}
for (let i = 0; i < 9; i++) {
  const activate = (e: ActivationEvent) => {
    if (!curChest) return;
    if (e.shiftKey) quickMove(slots, i, true); else slotClick(slots, i, false);
  };
  hotCells[i].el.addEventListener('click', activate);
  hotCells[i].el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(e); } });
}

/* —— 打开 / 关闭 —— */
/** 官方 Chest：箱子上方有完整不透明方块时无法打开（空气/玻璃/植物/床不算）。
 *  官方 Cat：坐着的猫同样阻止开盖（D72）——经 globalThis 钩子取 entities.catBlockingChest
 *  （不直接 import entities：避免把全套实体依赖拉进 water_chest 契约的极简桩）。
 *  大箱两半由 openChest 各查一遍。 */
export function chestBlockedAbove(x: number, y: number, z: number): boolean {
  const above = getBlock(x, y + 1, z);
  if (OPAQUE[above] === 1 && !isBed(above)) return true;
  const catBlock = (globalThis as Record<string, unknown>).__catBlockingChest as ((x: number, y: number, z: number) => boolean) | undefined;
  return catBlock ? catBlock(x, y, z) : false;
}
export function openChest(x: number, y: number, z: number, blockId = CHEST) {
  if (chestOpen) return;
  const partner = chestPartner(x, y, z, blockId);
  if (chestBlockedAbove(x, y, z) || (partner && chestBlockedAbove(partner[0], partner[1], partner[2]))) {
    showToast('箱子上方有方块，打不开'); // 官方同样拒绝开盖（无 UI）
    sndClick();
    return;
  }
  const own = getChest(x, y, z);
  if (partner) {
    const other = getChest(partner[0], partner[1], partner[2]);
    // 官方 Java 版：上三行 = 面朝箱子时左半，下三行 = 右半。左手方向 = (fz, -fx)。
    const [fx, fz] = chestFrontDir(blockId);
    const plusSide = (partner[0] - x) * fz + (partner[2] - z) * -fx > 0;
    chestHalves = plusSide ? [own, other] : [other, own];
    curChest = chestHalves[0].concat(chestHalves[1]);
    viewSize = LARGE_SLOTS;
  } else {
    chestHalves = [own];
    curChest = own;
    viewSize = SINGLE_SLOTS;
  }
  chestOpen = true;
  sndChest(true); // 开盖闩锁声（替代通用点击声）
  const titleEl = document.getElementById('chestTitleEl');
  if (titleEl) titleEl.textContent = T(partner ? 'largeChestTitle' : 'chestTitle');
  showChestLid(x, y, z, blockId, partner); // 开盖动画（独立小网格，与容器状态同步；大箱子用宽盖）
  releaseGameInput(false);
  panel.classList.add('open');
  _setMouseR(false); _setMouseL(false);
  for (const k in keys) keys[k] = false;
  redraw();
}
/** 容器视图状态（测试钩子）：界面格数、拼接的半数、已打开坐标 */
export function chestViewState() {
  return { open: chestOpen, size: viewSize, halves: chestHalves.length, large: viewSize === LARGE_SLOTS };
}
export function closeChest(backToPause = false) {
  if (!chestOpen) return;
  chestOpen = false;
  sndChest(false);
  hideChestLid();
  // 手里没放回去的堆：先尝试放回箱子/快捷栏，否则就地掉落
  if (cursorStack) {
    let s: Stack | null = cursorStack;
    if (curChest) for (let i = 0; i < viewSize && s.count > 0; i++) if (!curChest[i]) { curChest[i] = s; s = null; break; }
    if (s && s.count > 0) {
      for (let i = 0; i < 9 && s && s.count > 0; i++) if (!slots[i]) { slots[i] = s; s = null; }
    }
    if (s && s.count > 0) for (let i = 0; i < s.count; i++) spawnDrop(player.pos.x, player.pos.y + 0.5, player.pos.z, s.type, 0, 0, 0.5);
    cursorStack = null;
  }
  commitChestView(); // 关界面前把视图落回两半存储
  curChest = null;
  chestHalves = [];
  panel.classList.remove('open');
  drawCursor();
  markSaveDirty();
  if (backToPause) overlayEl.style.display = 'flex';
  else lockPointer();
}
