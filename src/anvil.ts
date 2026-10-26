/* 我的世界 — 网页版
 * 铁砧界面（官方 Anvil，机械规则见 minecraft.wiki/w/Anvil_mechanics 与 /w/Repair）：
 *  - 右键铁砧打开；两个输入格（左 = 目标，右 = 牺牲件/材料）+ 1 个结果格。
 *  - 两件同类物品 → 合并耐久（合计 + 12% 最大耐久奖励，封顶）与合并附魔（同 id 同级 → +1、
 *    异级 → 取高、不同 id 共存），目标未满耐久时修理费固定 2 级；
 *    附魔花费 = 每条「结果等级 × 乘数」（锋利/效率/保护 1、耐久 2，Java 规则）。
 *  - 工具 + 对应材料 → 每件材料恢复 25% 最大耐久、耗 1 级，一次消耗补满所需的最少件数。
 *  - Day3：右格放附魔书 → 书上的兼容附魔转移到左格物品（同名取高、同级 +1），书被消耗；
 *    不收 2 级修理费，每条附魔按 from-book 乘数计费（minecraft.wiki/w/Enchanted_Book、
 *    /w/Anvil_mechanics；纯规则 = enchants.anvilEnchantedBookPlan）。只放书不产生结果。
 *  - 总花费 40 级及以上 → 「过于昂贵」不可执行（官方上限 39 级）；创造模式免等级。
 *  - prior work penalty（每次使用累计的指数惩罚）与改名未实现，见 docs/minecraft-alignment.md 边界。
 *
 * 与其它容器的差异：不做鼠标手持堆（避免第二套光标），点击输入格 = 放入当前选中的
 * 快捷栏格子 / 取回到快捷栏（放不下时留在格里，存档经光标序列化钩子保留）；
 * 结果格是派生值，点击后先扣等级再进快捷栏（放不下掉在脚下）。
 * 纯规则计算在 src/enchants.ts（anvilPlan / anvilMaterialPlan），本模块只做界面接线。
 */
import { ANVIL, durabilityFor, IT_ENCH_BOOK, nameOf } from './blocks';
import { creative, T } from './config';
import { drawDurability, selIdx, slots, updateHeld, updateHotbar } from './inventory';
import { _setMouseL, _setMouseR, releaseGameInput } from './input';
import { keys } from './player';
import { markSaveDirty } from './savedata';
import { iconFor, showToast } from './creative';
import { spawnDrop } from './fx';
import { playNoise } from './audio';
import { spendLevels, xpLevel } from './experience';
import {
  anvilEnchantedBookPlan, anvilMaterialPlan, anvilPlan, enchantLabel, enchantsOf, itemEnchantLabel, repairMaterialOf,
} from './enchants';
import { registerMendingSource } from './experience';
import type { ItemStack } from './types';

const panel = document.getElementById('anvilPanel') as HTMLElement;
const slotAEl = document.getElementById('anvilSlotA') as HTMLElement;
const slotBEl = document.getElementById('anvilSlotB') as HTMLElement;
const slotOutEl = document.getElementById('anvilSlotOut') as HTMLElement;
const infoEl = document.getElementById('anvilInfo') as HTMLElement;
const previewEl = document.getElementById('anvilPreview') as HTMLElement;
if (!panel || !slotAEl || !slotBEl || !slotOutEl || !infoEl || !previewEl) throw new Error('Missing anvil UI elements');

export let anvilOpen = false;
let pos: { x: number; y: number; z: number } | null = null;
let slotA: ItemStack | null = null; // 左格 = 目标（保留的物品）
let slotB: ItemStack | null = null; // 右格 = 牺牲件（同类合并）或修复材料

// 存档钩子：两个输入格里的东西不在快捷栏，必须经光标堆序列化一起落档，
// 否则「界面开着时自动存档 / 关页」会把这些物品丢掉（读档时按光标堆规则掉在玩家脚下）。
// 注意 save.ts 只取第一个非空的钩子结果：两格同时有物品时只有左格入档（边界，见交付报告）。
const cursorHooks = globalThis.__containerCursorSerializers || (globalThis.__containerCursorSerializers = []);
cursorHooks.push(() => (slotA ? { type: slotA.type, count: slotA.count, dur: slotA.dur, ench: slotA.ench ? slotA.ench.slice() : undefined } : null));
cursorHooks.push(() => (slotB ? { type: slotB.type, count: slotB.count, dur: slotB.dur, ench: slotB.ench ? slotB.ench.slice() : undefined } : null));

const cvA = document.createElement('canvas');
const cvB = document.createElement('canvas');
const cvOut = document.createElement('canvas');
for (const cv of [cvA, cvB, cvOut]) { cv.width = 48; cv.height = 48; }
slotAEl.appendChild(cvA);
slotBEl.appendChild(cvB);
slotOutEl.appendChild(cvOut);

/* ---- 计算当前方案（同类合并 / 材料修复 / 应用附魔书；纯规则在 enchants.ts）---- */
interface UiPlan {
  kind: 'combine' | 'material' | 'book';
  /** 结果物品；tooExpensive 时为 null（官方结果格为空）。 */
  result: ItemStack | null;
  cost: number;
  tooExpensive: boolean;
  /** 材料修复方案本次消耗的材料件数。 */
  units: number;
}
function computeUiPlan(): UiPlan | null {
  const a = slotA;
  if (!a) return null;
  const maxDur = durabilityFor(a.type);
  const b = slotB;
  // 官方 Anvil mechanics：牺牲格（右格）放附魔书 → 书上的兼容附魔转移到目标（同名取高、同级 +1），
  // 书被消耗；书来源不收 2 级修理费，每条附魔按 from-book 乘数计费（enchants.anvilEnchantedBookPlan）。
  if (b && b.type === IT_ENCH_BOOK && (b.ench?.length ?? 0) > 0) {
    const p = anvilEnchantedBookPlan(a, b);
    if (!p) return null;
    if (p.tooExpensive) return { kind: 'book', result: null, cost: p.cost, tooExpensive: true, units: 0 };
    const result: ItemStack = { type: a.type, count: 1, dur: p.result.dur };
    if (p.result.ench.length > 0) result.ench = p.result.ench.slice();
    return { kind: 'book', result, cost: p.cost, tooExpensive: false, units: 0 };
  }
  if (b && b.type === a.type && maxDur > 0) {
    const p = anvilPlan(a, b, maxDur);
    if (!p) return null;
    if (p.tooExpensive) return { kind: 'combine', result: null, cost: p.cost, tooExpensive: true, units: 0 };
    const result: ItemStack = { type: a.type, count: 1, dur: p.result.dur };
    if (p.result.ench.length > 0) result.ench = p.result.ench.slice();
    return { kind: 'combine', result, cost: p.cost, tooExpensive: false, units: 0 };
  }
  if (b && maxDur > 0) {
    const mat = repairMaterialOf(a.type);
    if (mat === null || b.type !== mat) return null;
    const p = anvilMaterialPlan(a, b.type, b.count, maxDur);
    if (!p) return null;
    if (p.tooExpensive) return { kind: 'material', result: null, cost: p.cost, tooExpensive: true, units: p.units };
    // 材料修复保留目标物品的附魔（官方：与砂轮不同，铁砧修复保留甚至提升附魔）
    const result: ItemStack = { type: a.type, count: 1, dur: p.result.dur };
    if (a.ench) result.ench = a.ench.slice();
    return { kind: 'material', result, cost: p.cost, tooExpensive: false, units: p.units };
  }
  return null;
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

/* ---- 结果格点击：扣等级 → 消耗输入 → 结果进快捷栏 ---- */
function takeResult() {
  const p = computeUiPlan();
  if (!p) return;
  if (p.tooExpensive || !p.result) { showToast(T('anvilTooExpensive')); return; }
  if (!spendLevels(p.cost)) { showToast(T('anvilNeedLevels').replace('{0}', String(p.cost))); return; }
  const target = slotA;
  const resEnch = p.result.ench ?? [];
  const enchChanged = (p.kind === 'combine' || p.kind === 'book') && target !== null &&
    ((target.ench ?? []).length !== resEnch.length || (target.ench ?? []).some((v, i) => v !== resEnch[i]));
  // 消耗输入：合并 / 应用附魔书 → 两格清空（书被消耗）；材料修复 → 左格清空、右格扣件数
  if (p.kind === 'combine' || p.kind === 'book') { slotA = null; slotB = null; }
  else {
    slotA = null;
    if (slotB) { slotB.count -= p.units; if (slotB.count <= 0) slotB = null; }
  }
  if (!givePlayer(p.result)) dropAtFeet(p.result); // 官方结果留在铁砧里；本项目退化为掉在脚下
  playNoise(0.18, 'bandpass', 700, 0.1, 1.4, 300);
  showToast(enchChanged && p.kind !== 'material' ? T('anvilCombined') : T('anvilRepaired'));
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
  g.drawImage(iconFor(s.type), 0, 0);
  const maxDur = durabilityFor(s.type);
  if (s.dur !== undefined && maxDur > 0 && s.dur < maxDur) drawDurability(g, s.dur / maxDur);
  if (s.count > 1) { // 材料堆在格内显示件数（工作格没有独立计数元素）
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
  drawStack(cvOut, p && !p.tooExpensive ? p.result : null);
  const lv = xpLevel();
  let info = `等级：${creative ? '创造' : lv}`;
  let preview = '—';
  if (slotA && !p) preview = `<span class="bad">${T('anvilNeedSame')}</span>`;
  if (p && p.tooExpensive) {
    info += ` · <span class="bad">${T('anvilTooExpensive')}</span>`;
    preview = `<span class="bad">${T('anvilTooExpensive')}</span>`;
  } else if (p && p.result) {
    info += ` · 等级花费：${p.cost}`;
    const r = p.result;
    const maxDur = durabilityFor(r.type);
    const durText = r.dur !== undefined && maxDur > 0 ? `<span>耐久 ${r.dur}/${maxDur}</span>` : '';
    const ench = itemEnchantLabel(r);
    preview = `<b>${nameOf(r.type)}</b>${ench ? `<b>${ench}</b>` : ''}${durText}<span>等级花费：${p.cost}</span>`;
  }
  infoEl.innerHTML = info;
  previewEl.innerHTML = preview;
}

/* ---- 开关 ---- */
/* 经验修补（Day3）的数据源注册：experience.addXp 需要读快捷栏做耐久重定向，但
 * experience.ts 必须保持零 DOM 可直跑（inventory.ts 顶层访问 document），因此这里在
 * 模块加载时把 live 快捷栏注册进去（本模块必然加载：input.ts / interaction.ts / autotest.ts
 * 均引用）。顺序 = 快捷栏选中格 → 其余快捷栏格（官方在受损持用物品中随机选一，
 * 这里取确定性顺序，见 experience.ts 注释）；装备槽由 experience.ts 直接读 armor.armorSlots。 */
registerMendingSource('hotbar', {
  slots: () => {
    const ordered: Array<ItemStack | null> = [];
    if (slots[selIdx]) ordered.push(slots[selIdx]);
    for (let i = 0; i < slots.length; i++) if (i !== selIdx) ordered.push(slots[i]);
    return ordered;
  },
  refresh: updateHotbar,
});

export function openAnvil(x: number, y: number, z: number) {
  if (anvilOpen) return;
  pos = { x, y, z };
  anvilOpen = true;
  panel.classList.add('open');
  releaseGameInput(false);
  _setMouseL(false); _setMouseR(false);
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock();
  draw();
}

export function closeAnvil() {
  if (!anvilOpen) return;
  anvilOpen = false;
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
/** 测试钩子：当前界面状态（两输入格、派生结果、花费、是否过于昂贵、玩家等级）。 */
export function anvilState() {
  const p = computeUiPlan();
  return {
    open: anvilOpen,
    slots: [snap(slotA), snap(slotB)],
    result: p && !p.tooExpensive ? snap(p.result) : null,
    cost: p ? p.cost : 0,
    tooExpensive: !!p && p.tooExpensive,
    /** 附魔文案（结果物品；无结果 = 空串），供自动化断言。 */
    resultLabel: p && p.result ? enchantLabel(enchantsOf(p.result)) : '',
    level: xpLevel(),
  };
}
/** 测试钩子：往输入格放一件物品（等价点击输入格；原格物品先并回快捷栏/掉落）。 */
export function anvilUiPut(slot: 0 | 1, type: number, count = 1, dur?: number, ench?: number[]) {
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
export function anvilUiTake(slot: 0 | 1) { takeBack(slot); draw(); }
/** 测试钩子：点击结果格（扣等级、消耗输入、结果进快捷栏）。 */
export function anvilUiTakeResult() { takeResult(); }
/** 测试钩子：打开 / 关闭铁砧界面。 */
export function anvilUiOpen(x: number, y: number, z: number) { openAnvil(x, y, z); }
export function anvilUiClose() { closeAnvil(); }
/** 铁砧方块判定（供 interaction 接线；与 enchanting.isEnchantingTable 同构）。 */
export const isAnvilBlock = (id: number): boolean => id === ANVIL;
