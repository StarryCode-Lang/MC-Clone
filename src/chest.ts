import { IT_STRING } from './blocks';
import { registerBlockDestroyHook } from './block_destroy_hooks';
import { biomeAt, heightAt, trialChamberVaultAt } from './worldgen';
import { FANTASY_WORLD, SEA } from './config';
import { wonderLoot } from './wonders/wonder_r28_loot';
/* 我的世界 — 网页版
 * 箱子容器：27 格内容物 + 点击取放 / Shift 快速移动 / 世界生成箱子战利品填充
 * 内容物按方块坐标存储（Map "x,y,z" → 27 格数组），由存档系统持久化。
 * 世界生成（巨构/村庄）的宝箱首次打开时按原有战利品表填充。
 */
import { IT_APPLE, IT_COD, IT_INK_SAC, IT_MELON_SLICE, IT_FEATHER, IT_SNOWBALL, IT_BREAD, IT_BUCKET, IT_CHESTPLATE, IT_EXP_BOTTLE, IT_GAPPLE, IT_GOLD_NUGGET, IT_HEART_OF_THE_SEA, IT_HELMET, IT_PEARL, IT_PICK_D, IT_PICK_G, IT_ROD, IT_SALMON, IT_SHEARS, IT_SWORD_D, IT_SWORD_G, CHEST, chestFrontDir, isBed, isChest, isTrappedChest, trappedChestToggle, trappedChestOn, maxStackFor, nameOf, OPAQUE, isBarrel } from './blocks';
import { IT_QUARTZ, IT_NETHER_WART, OBSIDIAN, CRYING_OBSIDIAN, IT_BLAZE_POWDER } from './blocks'; // R83 下界战利品
import { ENDER_CHEST, isEnderChest, IT_CHORUS_FRUIT, IT_ELYTRA, IT_DRAGON_BREATH } from './blocks'; // 第12波：末影箱 / 末地战利品
import { IT_HEAVY_CORE, IT_POTTERY_SHERD, IT_DIAMOND } from './blocks'; // 第16波：试炼密室宝库 / 考古陶片
import { sameItem } from './enchants';
import { getBlock, setBlock } from './world';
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
import { closePanelAndResume, closePanelsInGroup, getSharedStackCursor, markPanelOpen, registerPanel, setPanelOpen } from './ui/panels';


/* ============================================================
   箱子内容物存储
   每个箱子各自持有 27 格；相邻且同朝向的两个箱子在界面上合成 54 格大箱子（官方 Large chest）。
   存两个 27 格数组而不是一个 54 格数组，是为了破坏一半时「只掉该半内容、另一半继续当小箱子」。
============================================================ */
type Stack = { type: number; count: number; dur?: number; tint?: number }; // R86：染色皮革在容器内保留 tint
export const chestContents = new Map<string, Array<Stack | null>>(); // "x,y,z" → Array(27)（元素 {type,count}|null）
const ckeyOf = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
/* —— 第12波 末影箱：全图共享 27 格（官方 /w/Ender_Chest 的「所有末影箱同一容器」语义）——
 * 存储挂在 chestContents 的保留键 '@ender' 上：serializeChests/restoreChests 自动持久化，
 * 破坏方块不掉内容（interaction 只对 isChest 走 dropChestContents，末影箱不是 isChest）。 */
const ENDER_STORAGE_KEY = '@ender';
export function getEnderChest(): Array<Stack | null> {
  let arr = chestContents.get(ENDER_STORAGE_KEY);
  if (!arr) { arr = new Array(27).fill(null); chestContents.set(ENDER_STORAGE_KEY, arr); markSaveDirty(); }
  return arr;
}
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
 *  潜行放置的不合并标记（noMerge）：任一侧带标记即不合并（官方 Sneak-place 规则）。
 *  R79：同族判定——普通箱只与普通箱、陷阱箱只与陷阱箱合并（官方两种箱子方块类型不同，
 *  不可互组成大箱）。 */
export function chestPartner(x: number, y: number, z: number, blockId: number): [number, number, number] | null {
  if (!isChest(blockId)) return null;
  const familyTrapped = isTrappedChest(blockId);
  const selfMarked = noMerge.has(ckeyOf(x, y, z));
  const [fx, fz] = chestFrontDir(blockId);
  const px = fz, pz = -fx; // 面朝箱子时玩家的左手方向
  for (const sgn of [1, -1]) {
    const nx = x + px * sgn, nz = z + pz * sgn;
    if (selfMarked || noMerge.has(ckeyOf(nx, y, nz))) continue; // 带标记的箱子永不并入（另一方也不与它合并）
    const nb = getBlock(nx, y, nz);
    if (!isChest(nb) || isTrappedChest(nb) !== familyTrapped) continue; // 同族才合并（R79）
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
  // 第6波 海洋之心：官方仅埋藏宝藏（海滩带）；项目结构宝箱共用池——海滩带 25% 近似，
  // 潮涌核心合成材料（鹦鹉螺壳走钓鱼宝藏池，见 fishing.FISHING_TREASURE_WEIGHTS）。
  {
    const bh = heightAt(bx, bz);
    if (bh >= SEA - 1 && bh <= SEA + 2 && Math.random() < 0.25) put(IT_HEART_OF_THE_SEA);
  }
  // D146 官方结构战利品群系差异：雪原=雪球、丛林=西瓜片（官方雪屋/丛林神庙小件近似）
  const bio = biomeAt(bx, bz);
  if (bio === 'snow') put(IT_SNOWBALL, 2 + (Math.random() * 3 | 0));
  else if (bio === 'jungle') put(IT_MELON_SLICE, 2 + (Math.random() * 3 | 0));
  else if (bio === 'nether') {
    // R83：下界要塞/堡垒遗迹/废弃传送门宝箱池（官方 Nether loot 的项目子集）
    put(IT_QUARTZ, 1 + (Math.random() * 4 | 0));
    put(IT_NETHER_WART, 1 + (Math.random() * 3 | 0));
    put(IT_GOLD_NUGGET, 2 + (Math.random() * 5 | 0));
    if (Math.random() < 0.35) put(OBSIDIAN, 1 + (Math.random() * 3 | 0));
    if (Math.random() < 0.20) put(CRYING_OBSIDIAN, 1 + (Math.random() * 2 | 0));
    if (Math.random() < 0.20) put(IT_BLAZE_POWDER, 1 + (Math.random() * 2 | 0));
  }
  // 第12波 末地战利品（末地城宝箱 + 末地船宝箱）：珍珠/紫颂果常驻；末地船宝箱必给鞘翅
  //（官方鞘翅在末地船物品展示框内，本项目简化为船舱宝箱直接给）与龙息小件。
  else if (bio === 'end') {
    put(IT_PEARL, 1 + (Math.random() * 3 | 0));
    put(IT_CHORUS_FRUIT, 2 + (Math.random() * 4 | 0));
    // 末地船宝箱判定在 worldgen（依赖末地城站点）；经钩子取，契约桩环境无钩子 → 只给基础末地战利品
    const shipChest = (globalThis as Record<string, unknown>).__mcEndShipChestAt as ((x: number, z: number) => boolean) | undefined;
    if (shipChest && shipChest(bx, bz)) {
      put(IT_ELYTRA);
      put(IT_DRAGON_BREATH, 1 + (Math.random() * 2 | 0));
    }
  }
  // 第16波：试炼密室宝库（trialChamberVaultAt）必给重核（重锤合成材料）+ 陶片/钻石小件。
  if (trialChamberVaultAt(bx, bz)) {
    put(IT_HEAVY_CORE);
    if (Math.random() < 0.5) put(IT_POTTERY_SHERD, 1 + (Math.random() * 2 | 0));
    if (Math.random() < 0.35) put(IT_DIAMOND, 1 + (Math.random() * 2 | 0));
  }
  // R28-A 奇观宝藏表：宝箱落在时代巨构场址内时加料专属战利品（hash 确定性）
  // 末地会话借 FANTASY 标志位走 fantasy 缓存命名空间（worldgen 模块头），但群系是 'end'——
  // 必须排除，否则末地城/末地船宝箱会混入奇观宝藏。
  if (FANTASY_WORLD && bio !== 'end') wonderLoot(arr, bx, bz);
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
/* 方块销毁钩子（D2.3）：爆炸路径绕过 breakBlock → 箱子侧表只增不减（随存档序列化），
 * 且内容物凭空消失。这里在被摧毁时散落内容物并清掉侧表。 */
registerBlockDestroyHook((x, y, z, id) => {
  if (!isChest(id) && !isBarrel(id)) return;
  if (isEnderChest(id)) return; // 末影箱共享存储：不散落、不清侧表
  dropChestContents(x, y, z);
});


/* ============================================================
   箱子界面
============================================================ */
const panel = document.getElementById('chestPanel') as HTMLElement;
const gridEl = document.getElementById('chestGrid') as HTMLElement;
const invRowEl = document.getElementById('chestInvRow') as HTMLElement;
// 手持堆光标：全局唯一（箱子 / 熔炉 / 酿造台共用，见 src/ui/panels.ts）
const cursorCv = getSharedStackCursor();
if (!panel || !gridEl || !invRowEl) throw new Error('Missing chest UI elements');
export let chestOpen = false;
const SINGLE_SLOTS = 27, LARGE_SLOTS = 54;
let viewSize = SINGLE_SLOTS; // 当前界面格数：小箱子 27、大箱子 54
let curChest: Array<Stack | null> | null = null; // 当前界面视图（27 或 54 格）
let chestHalves: Array<Array<Stack | null>> = []; // 视图对应的实际存储（1 或 2 个 27 格数组）
let cursorStack: Stack | null = null; // 鼠标手持堆（R86：保留 tint/dur）
const cursorHooks = globalThis.__containerCursorSerializers || (globalThis.__containerCursorSerializers = []);
cursorHooks.push(() => cursorStack ? { type: cursorStack.type, count: cursorStack.count, dur: cursorStack.dur, tint: cursorStack.tint } : null);
const cellEls: Array<{ el: HTMLElement, cv: HTMLCanvasElement, cnt: HTMLElement }> = [];

function makeCell(parent: HTMLElement) {
  const d = document.createElement('div');
  d.className = 'invSlot uiSlot';
  d.setAttribute('role', 'gridcell'); d.tabIndex = 0;
  const cv = document.createElement('canvas');
  cv.width = 48; cv.height = 48;
  const cnt = document.createElement('span');
  cnt.className = 'count uiCount';
  d.style.position = 'relative';
  d.appendChild(cv); d.appendChild(cnt);
  parent.appendChild(d);
  return { el: d, cv, cnt };
}
export { makeCell, drawStack, mergeInto }; // 熔炉面板复用（furnace.ts）

/* —— 手持堆光标的共享绘制 / 跟随（箱子 / 熔炉 / 酿造台三份逐字重复收敛到一处；
 *    光标画布本体经 ui/panels.getSharedStackCursor 全局唯一）—— */
/** 绘制鼠标手持堆到光标画布（空堆隐藏光标；2D 上下文缺失时静默——契约桩 canvas 无 ctx）。 */
export function drawSharedStackCursor(cv: HTMLCanvasElement, s: { type: number; count: number; tint?: number } | null): void {
  const g = cv.getContext('2d');
  if (!g) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, 40, 40);
  if (s) {
    g.imageSmoothingEnabled = false;
    g.drawImage(iconFor(s.type, s.tint), -4, -4, 48, 48); // R86 染色皮革
    g.fillStyle = '#fff';
    g.font = 'bold 13px sans-serif';
    g.fillText(String(s.count), 22, 38);
    cv.style.display = 'block';
  } else cv.style.display = 'none';
}
/** mousemove 跟随：面板打开时光标贴住鼠标（此前三处监听逐字重复）。 */
export function trackStackCursor(cv: HTMLCanvasElement, open: boolean, e: MouseEvent): void {
  if (!open) return;
  cv.style.left = (e.clientX - 16) + 'px';
  cv.style.top = (e.clientY - 16) + 'px';
}
// 54 格（大箱子用满 6 行，小箱子隐藏后三行）+ 9 格快捷栏
type ActivationEvent = Event & { shiftKey?: boolean };
const chestCells: ReturnType<typeof makeCell>[] = [], hotCells: ReturnType<typeof makeCell>[] = [];
for (let i = 0; i < LARGE_SLOTS; i++) { const c = makeCell(gridEl); chestCells.push(c); cellEls.push(c); }
for (let i = 0; i < 9; i++) { const c = makeCell(invRowEl); hotCells.push(c); }

/** 视图 → 实际存储：容器界面所有改动都经这里落回各自的 27 格数组。
 *  外部容器可能短于 27 格（羊驼 3..15），按存储自身长度提交，绝不把数组撑长。 */
function commitChestView() {
  if (!curChest || chestHalves.length === 0) return;
  for (let h = 0; h < chestHalves.length; h++) {
    const arr = chestHalves[h];
    const n = Math.min(SINGLE_SLOTS, arr.length);
    for (let i = 0; i < n; i++) arr[i] = curChest[h * SINGLE_SLOTS + i];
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
    g.drawImage(iconFor(s.type, s.tint), 0, 0); // R86 染色皮革
    cnt.textContent = String(s.count);
  } else cnt.textContent = '';
  // 格子 tooltip：物品名跟随堆内容（与 crafting.renderGrid 同口径；熔炉/酿造台复用同一实现）
  const cell = cv.parentElement as HTMLElement | null;
  if (cell) cell.title = s ? nameOf(s.type) + (s.count > 1 ? ' ×' + s.count : '') : '';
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
  drawSharedStackCursor(cursorCv, cursorStack);
}
document.addEventListener('mousemove', (e) => {
  trackStackCursor(cursorCv, chestOpen, e);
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
/** R79 陷阱箱子：打开中的陷阱箱格（openChest 记录 → closeChest 切回 off 态）。
 *  官方 /w/Trapped_Chest：打开容器时输出 15 并强充能下方不透明方块——开态直接编码进
 *  方块 ID（on 占 bit0，trappedChestToggle 同族翻转），setBlock → notifyRedstone 天然
 *  触发网络重算，无需运行时侧表/模拟强度通道。 */
const openTrapCells: Array<[number, number, number]> = [];
function setTrapChestState(x: number, y: number, z: number, open: boolean): void {
  const t = getBlock(x, y, z);
  if (!isTrappedChest(t) || trappedChestOn(t) === open) return;
  setBlock(x, y, z, trappedChestToggle(t)); // 开态落 ID → 红石网络重算（供能 15 + 强充能下方）
}
export function openChest(x: number, y: number, z: number, blockId = CHEST, storage?: Array<Stack | null>, title?: string): boolean {
  if (chestOpen) return false;
  closePanelsInGroup('panel', 'chestPanel'); // 同组面板互斥：开新面板前先关旧的
  /* 外部容器（末影箱 / 羊驼）：坐标只是界面锚点，不查上方遮挡、不切陷阱箱方块状态、
   * 绝不回写世界方块（第19波：羊驼储物复用本面板，标题由调用方给出）。 */
  const external = title !== undefined;
  const barrel = isBarrel(blockId); // 第15波：木桶单格 27 容器（不合并大箱 / 无开盖动画 / 上方遮挡不阻止）
  const partner = storage || barrel ? null : chestPartner(x, y, z, blockId);
  if (!external && !barrel && (chestBlockedAbove(x, y, z) || (partner && chestBlockedAbove(partner[0], partner[1], partner[2])))) {
    showToast('箱子上方有方块，打不开'); // 官方同样拒绝开盖（无 UI）
    sndClick();
    return false;
  }
  if (barrel && !chestContents.has(ckeyOf(x, y, z))) chestContents.set(ckeyOf(x, y, z), new Array(27).fill(null));
  const own = storage ?? getChest(x, y, z);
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
    // 外部容器按实际格数开面板（羊驼 3..15 格；末影箱仍 27）
    viewSize = external ? Math.max(1, Math.min(SINGLE_SLOTS, own.length)) : SINGLE_SLOTS;
  }
  chestOpen = true;
  markPanelOpen('chestPanel');
  // R79 陷阱箱子开态：本体与 partner 各切 on（官方激活时 power = 访问玩家数，单人 = 15）
  openTrapCells.length = 0;
  if (!external) {
    openTrapCells.push([x, y, z]);
    if (partner && isTrappedChest(getBlock(partner[0], partner[1], partner[2]))) openTrapCells.push([partner[0], partner[1], partner[2]]);
    for (const [cx2, cy2, cz2] of openTrapCells) setTrapChestState(cx2, cy2, cz2, true);
  }
  sndChest(true); // 开盖闩锁声（替代通用点击声）
  const titleEl = document.getElementById('chestTitleEl');
  if (titleEl) titleEl.textContent = title ?? T(storage ? 'enderChestTitle' : barrel ? 'barrelTitle' : partner ? 'largeChestTitle' : 'chestTitle');
  if (!storage && !barrel) showChestLid(x, y, z, blockId, partner); // 开盖动画（末影箱/木桶无盖——跳过，避免借用普通箱网格）
  releaseGameInput(false);
  panel.classList.add('open');
  _setMouseR(false); _setMouseL(false);
  for (const k in keys) keys[k] = false;
  redraw();
  return true;
}
/** 第12波：打开末影箱（共享 27 格；无大箱合并 / 无开盖动画 / 破坏不掉内容）。 */
export function openEnderChest(x: number, y: number, z: number) {
  openChest(x, y, z, ENDER_CHEST, getEnderChest());
}
/** 容器视图状态（测试钩子）：界面格数、拼接的半数、已打开坐标 */
export function chestViewState() {
  return { open: chestOpen, size: viewSize, halves: chestHalves.length, large: viewSize === LARGE_SLOTS };
}
export function closeChest(backToPause = false) {
  if (!chestOpen) return;
  chestOpen = false;
  // R79 陷阱箱子关态：开着的陷阱箱全部切回 off（官方 "inactive while not being accessed"）。
  // 先切态再落容器数据（切态走 setBlock → notifyRedstone，不触碰 chestContents）。
  for (const [cx2, cy2, cz2] of openTrapCells) setTrapChestState(cx2, cy2, cz2, false);
  openTrapCells.length = 0;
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
  closePanelAndResume({ backToPause });
}

/* —— 面板注册表：统一「当前开着哪些面板」的唯一真源 —— */
registerPanel({ id: 'chestPanel', isOpen: () => chestOpen, close: () => closeChest(), group: 'panel' });
