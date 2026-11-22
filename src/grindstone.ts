/* 我的世界 — 网页版
 * 砂轮界面（官方 Grindstone，规则见 minecraft.wiki/w/Grindstone）：
 *  - 右键砂轮打开；两个输入格 + 1 个结果格；全程免费（官方不耗等级，且重置 prior work penalty）。
 *  - 单件带附魔物品 → 祛魔：结果为无附魔副本、耐久不变，返还经验 =
 *    Σ各附魔「最小修正附魔等级」的 50%–100%（向上取整，均匀随机）。
 *  - 两件同类物品 → 合并耐久（合计 + 5% 最大耐久奖励，封顶），结果永远无附魔；
 *    任一输入带附魔时按同一公式返还经验（两件一起计），都无附魔 → 只修理、不给经验。
 *  - 单件无附魔物品无可执行操作（官方显示红叉）。
 *  - 经验返还走 experience.addXp（创造模式内部不进账）。
 *
 * 与其它容器的差异：不做鼠标手持堆（避免第二套光标），点击输入格 = 放入当前选中的
 * 快捷栏格子 / 取回到快捷栏（放不下时留在格里，存档经光标序列化钩子保留）；
 * 结果格是派生值，点击后直接进快捷栏（放不下掉在脚下）。
 * 纯规则计算在 src/enchants.ts（grindstonePlan），本模块只做界面接线。
 */
import { GRINDSTONE, durabilityFor, nameOf } from './blocks';
import { creative, T } from './config';
import { drawDurability, selIdx, slots, updateHeld, updateHotbar } from './inventory';
import { _setMouseL, _setMouseR, releaseGameInput } from './input';
import { keys } from './player';
import { markSaveDirty } from './savedata';
import { iconFor, showToast } from './creative';
import { spawnDrop } from './fx';
import { playNoise } from './audio';
import { addXp, xpLevel } from './experience';
import { grindstonePlan } from './enchants';
import type { ItemStack } from './types';

const panel = document.getElementById('grindstonePanel') as HTMLElement;
const slotAEl = document.getElementById('grindstoneSlotA') as HTMLElement;
const slotBEl = document.getElementById('grindstoneSlotB') as HTMLElement;
const slotOutEl = document.getElementById('grindstoneSlotOut') as HTMLElement;
const infoEl = document.getElementById('grindstoneInfo') as HTMLElement;
const previewEl = document.getElementById('grindstonePreview') as HTMLElement;
if (!panel || !slotAEl || !slotBEl || !slotOutEl || !infoEl || !previewEl) throw new Error('Missing grindstone UI elements');

export let grindstoneOpen = false;
let pos: { x: number; y: number; z: number } | null = null;
let slotA: ItemStack | null = null; // 左格 = 待祛魔 / 目标
let slotB: ItemStack | null = null; // 右格 = 合并用牺牲件

// 存档钩子：两个输入格里的东西不在快捷栏，必须经光标堆序列化一起落档。
// 注意 save.ts 只取第一个非空的钩子结果：两格同时有物品时只有左格入档（边界，见交付报告）。
const cursorHooks = globalThis.__containerCursorSerializers || (globalThis.__containerCursorSerializers = []);
cursorHooks.push(() => (slotA
  ? { type: slotA.type, count: slotA.count, dur: slotA.dur, ench: slotA.ench ? slotA.ench.slice() : undefined, name: slotA.name, pw: slotA.pw }
  : null));
cursorHooks.push(() => (slotB
  ? { type: slotB.type, count: slotB.count, dur: slotB.dur, ench: slotB.ench ? slotB.ench.slice() : undefined, name: slotB.name, pw: slotB.pw }
  : null));

const cvA = document.createElement('canvas');
const cvB = document.createElement('canvas');
const cvOut = document.createElement('canvas');
for (const cv of [cvA, cvB, cvOut]) { cv.width = 48; cv.height = 48; }
slotAEl.appendChild(cvA);
slotBEl.appendChild(cvB);
slotOutEl.appendChild(cvOut);

/** 当前方案（纯规则在 enchants.grindstonePlan）：null = 结果格为空。
 *  第5波：结果保留诅咒附魔与自定义名（官方砂轮 "removes all enchantments, except for
 *  curses, from items" + "does not remove ... an item's custom name"），并重置累积惩罚。 */
function computeUiPlan(): { result: ItemStack; xp: number } | null {
  const p = grindstonePlan(slotA, slotB);
  if (!p) return null;
  const result: ItemStack = { type: p.result.type, count: 1 };
  if (p.result.dur !== undefined) result.dur = p.result.dur;
  if (p.result.ench) result.ench = p.result.ench.slice(); // 诅咒保留（非诅咒已在 plan 中剔除）
  if (p.result.name) result.name = p.result.name; // 自定义名保留
  if (slotA?.tint !== undefined) result.tint = slotA.tint; // R86 染色皮革保留 tint
  return { result, xp: p.xp };
}

/* ---- 物品进/出快捷栏 ---- */
function givePlayer(st: ItemStack): boolean {
  if (!slots[selIdx]) { slots[selIdx] = st; return true; }
  for (let i = 0; i < 9; i++) if (!slots[i]) { slots[i] = st; return true; }
  return false;
}
/** 快捷栏放不下时掉在脚下（掉落实体不保留耐久/附魔 —— 与附魔台 returnItem 的既有边界一致）。 */
function dropAtFeet(st: ItemStack) {
  const p = pos;
  const x = p ? p.x + 0.5 : 0, y = p ? p.y + 1 : 0, z = p ? p.z + 0.5 : 0;
  for (let i = 0; i < st.count; i++) spawnDrop(x, y, z, st.type, 0, 0, 0.5);
}
/** 点击输入格取回：进快捷栏；放不下时留在格里（光标序列化钩子保证不丢）。 */
function takeBack(slot: 0 | 1) {
  const cur = slot === 0 ? slotA : slotB;
  if (!cur) return;
  if (givePlayer(cur)) {
    if (slot === 0) slotA = null; else slotB = null;
  }
  updateHotbar(); updateHeld(); markSaveDirty();
}
/** 关闭界面时的强制回收：放不下就掉在脚下（参考 enchanting.ts 的关闭语义）。 */
function clearSlotToHotbar(slot: 0 | 1) {
  const cur = slot === 0 ? slotA : slotB;
  if (!cur) return;
  if (!givePlayer(cur)) dropAtFeet(cur);
  if (slot === 0) slotA = null; else slotB = null;
}
/** 点击输入格放入：把当前选中的快捷栏格子整堆放进输入格。 */
function putSelected(slot: 0 | 1) {
  const s = slots[selIdx];
  if (!s) return;
  if (slot === 0) { slotA = s; slots[selIdx] = null; }
  else { slotB = s; slots[selIdx] = null; }
  updateHotbar(); updateHeld(); markSaveDirty();
}
function slotClick(slot: 0 | 1) {
  if (slot === 0 ? slotA : slotB) takeBack(slot);
  else putSelected(slot);
  draw();
}

/* ---- 结果格点击：祛魔返经验 → 结果进快捷栏（官方全程免费，不耗等级） ---- */
function takeResult() {
  const p = computeUiPlan();
  if (!p) return;
  slotA = null; slotB = null;
  // 创造模式 addXp 内部不进账（官方创造取砂轮结果不掉经验）
  const gained = addXp(p.xp);
  if (gained > 0) showToast(T('grindstoneDone').replace('{0}', String(gained)));
  else if (p.xp > 0) showToast(T('grindstoneDone').replace('{0}', '0'));
  if (!givePlayer(p.result)) dropAtFeet(p.result); // 官方结果留在砂轮里；本项目退化为掉在脚下
  playNoise(0.14, 'bandpass', 500, 0.1, 1.2, 260);
  updateHotbar(); updateHeld(); markSaveDirty();
  draw();
}

/* ---- 绘制 ---- */
function drawStack(cv: HTMLCanvasElement, s: ItemStack | null) {
  const g = cv.getContext('2d');
  if (!g) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, 48, 48);
  if (!s) return;
  g.imageSmoothingEnabled = false;
  g.drawImage(iconFor(s.type, s.tint), 0, 0); // R86 染色皮革
  const maxDur = durabilityFor(s.type);
  if (s.dur !== undefined && maxDur > 0 && s.dur < maxDur) drawDurability(g, s.dur / maxDur);
  if (s.count > 1) {
    g.font = 'bold 13px Consolas,monospace';
    g.textAlign = 'right'; g.textBaseline = 'alphabetic';
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.85)';
    g.strokeText(String(s.count), 44, 14);
    g.fillStyle = '#fff';
    g.fillText(String(s.count), 44, 14);
  }
}
function draw() {
  drawStack(cvA, slotA);
  drawStack(cvB, slotB);
  const p = computeUiPlan();
  drawStack(cvOut, p ? p.result : null);
  let info = `等级：${creative ? '创造' : xpLevel()}`;
  let preview = '—';
  if (p) {
    const maxDur = durabilityFor(p.result.type);
    const durText = p.result.dur !== undefined && maxDur > 0 ? `<span>耐久 ${p.result.dur}/${maxDur}</span>` : '';
    const xpText = p.xp > 0 ? `<span>返还经验：${p.xp}</span>` : '';
    const label = p.result.name ? `<b style="color:#8fe0ff;font-style:italic">${p.result.name}</b>` : `<b>${nameOf(p.result.type)}</b>`;
    preview = `${label}${durText}${xpText}`;
  } else if (slotA) {
    // 单件无附魔/纯诅咒且无第二件：官方显示红叉（无可执行操作）
    info += ` · ${T('grindstoneNoEnchant')}`;
  }
  infoEl.innerHTML = info;
  previewEl.innerHTML = preview;
}

/* ---- 开关 ---- */
export function openGrindstone(x: number, y: number, z: number) {
  if (grindstoneOpen) return;
  pos = { x, y, z };
  grindstoneOpen = true;
  panel.classList.add('open');
  releaseGameInput(false);
  _setMouseL(false); _setMouseR(false);
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock();
  draw();
}

export function closeGrindstone() {
  if (!grindstoneOpen) return;
  grindstoneOpen = false;
  panel.classList.remove('open');
  clearSlotToHotbar(0);
  clearSlotToHotbar(1);
  pos = null;
  updateHotbar(); updateHeld(); markSaveDirty();
  draw();
}

slotAEl.addEventListener('click', () => slotClick(0));
slotBEl.addEventListener('click', () => slotClick(1));
slotOutEl.addEventListener('click', takeResult);
for (const [el, activate] of [[slotAEl, () => slotClick(0)], [slotBEl, () => slotClick(1)], [slotOutEl, takeResult]] as const) {
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); } });
}

/* ==== 自动化测试钩子（浏览器 autotest 与契约测试共用点击处理） ==== */
const snap = (s: ItemStack | null) => (s
  ? { type: s.type, count: s.count, dur: s.dur, ench: s.ench ? s.ench.slice() : undefined }
  : null);
/** 测试钩子：当前界面状态（两输入格、派生结果、将返还的经验、玩家等级）。 */
export function grindstoneState() {
  const p = computeUiPlan();
  return {
    open: grindstoneOpen,
    slots: [snap(slotA), snap(slotB)],
    result: p ? snap(p.result) : null,
    xp: p ? p.xp : 0,
    level: xpLevel(),
  };
}
/** 测试钩子：往输入格放一件物品（等价点击输入格；原格物品先并回快捷栏/掉落）。 */
export function grindstoneUiPut(slot: 0 | 1, type: number, count = 1, dur?: number, ench?: number[]) {
  const cur = slot === 0 ? slotA : slotB;
  if (cur) { if (!givePlayer(cur)) dropAtFeet(cur); }
  const st: ItemStack = { type, count };
  if (dur !== undefined) st.dur = dur;
  if (ench) st.ench = ench.slice();
  if (slot === 0) slotA = st; else slotB = st;
  updateHotbar(); updateHeld(); markSaveDirty();
  draw();
}
/** 测试钩子：取回输入格里的物品（等价点击输入格）。 */
export function grindstoneUiTake(slot: 0 | 1) { takeBack(slot); draw(); }
/** 测试钩子：点击结果格（祛魔返经验、结果进快捷栏）。 */
export function grindstoneUiTakeResult() { takeResult(); }
/** 测试钩子：打开 / 关闭砂轮界面。 */
export function grindstoneUiOpen(x: number, y: number, z: number) { openGrindstone(x, y, z); }
export function grindstoneUiClose() { closeGrindstone(); }
/** 砂轮方块判定（供 interaction 接线）。 */
export const isGrindstoneBlock = (id: number): boolean => id === GRINDSTONE;
