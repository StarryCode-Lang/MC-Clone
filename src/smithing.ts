/* 我的世界 — 网页版
 * 锻造台界面（官方 Smithing Table，minecraft.wiki/w/Smithing_Table）：
 *  - 三输入槽：升级模板（template）+ 装备（base）+ 材料（material）→ 结果格（派生值）。
 *  - 升级规则（官方 Netherite Upgrade）：钻石工具/护甲 + 下界合金锭 → 对应下界合金装备，
 *    结果继承 base 的耐久与附魔（官方 "the resulting item keeps the durability and
 *    enchantments of the input"；SMITHING_UPGRADES 映射表与 crafting.ts 升级配方镜像）。
 *  - 边界：官方 1.20+ 要求下界合金升级模板（Smithing Template）占模板槽且被消耗；
 *    本项目无模板物品，模板槽保留（放入不参与判定、不消耗），升级免模板（见 alignment）。
 *  - 锄的基底沿用 R29 既有边界：本项目无钻石锄，木锄 + 合金锭 → 下界合金锄。
 *  - 残骸直炼：远古残骸 ×4 + 金锭 ×4 → 下界合金锭 走 3×3 合成（crafting.ts shapeless，
 *    与官方碎片 ×4 + 金锭 ×4 链并存，锻造台不做该配方——官方也只在合成台出锭）。
 *  - 无经验消耗（官方锻造台升级免费）；结果点击取出、Shift 连续（上限 64，受
 *    材料/快捷栏空间约束；放不下整体不消耗——crafting.takeResult 同语义）。
 *
 * 与铁砧同构：不做鼠标手持堆，点击输入格 = 放入当前选中快捷栏格 / 取回；
 * 关闭界面时三格退回快捷栏（放不下的留在格内，经光标序列化钩子落档，不丢）。
 */
import {
  IT_AXE_D, IT_AXE_N, IT_BOOTS_N, IT_CHESTPLATE_N, IT_DIAMOND_BOOTS, IT_DIAMOND_CHESTPLATE,
  IT_DIAMOND_HELMET, IT_DIAMOND_LEGGINGS, IT_HELMET_N, IT_HOE_D, IT_HOE_N, IT_LEGGINGS_N,
  IT_NETHERITE_INGOT, IT_PICK_D, IT_PICK_N, IT_SHOVEL_D, IT_SHOVEL_N, IT_SPEAR_D, IT_SPEAR_N, IT_SWORD_D, IT_SWORD_N,
  SMITHING_TABLE, durabilityFor, nameOf,
} from './blocks';
import { drawDurability, selIdx, slots, updateHeld, updateHotbar } from './inventory';
import { _setMouseL, _setMouseR, releaseGameInput } from './input';
import { keys } from './player';
import { markSaveDirty } from './savedata';
import { iconFor, showToast } from './creative';
import type { ItemStack } from './types';

const panel = document.getElementById('smithingPanel') as HTMLElement;
const slotTEl = document.getElementById('smithingSlotT') as HTMLElement;
const slotBEl = document.getElementById('smithingSlotB') as HTMLElement;
const slotMEl = document.getElementById('smithingSlotM') as HTMLElement;
const slotOutEl = document.getElementById('smithingSlotOut') as HTMLElement;
const infoEl = document.getElementById('smithingInfo') as HTMLElement;
if (!panel || !slotTEl || !slotBEl || !slotMEl || !slotOutEl || !infoEl) throw new Error('Missing smithing UI elements');

export let smithingOpen = false;
let pos: { x: number; y: number; z: number } | null = null;
let slotT: ItemStack | null = null; // 模板槽（本项目无模板物品：不参与判定、不消耗）
let slotB: ItemStack | null = null; // 装备槽 = 被升级的钻石工具/护甲（耐久/附魔来源）
let slotM: ItemStack | null = null; // 材料槽 = 下界合金锭

// 存档钩子：三个输入格里的东西不在快捷栏，经光标堆序列化落档（首格进 cursor 槽、
// 其余进 heldOverflow，上限 8 足够——save.ts 逐钩子收集，铁砧/合成同一机制）。
const cursorHooks = globalThis.__containerCursorSerializers || (globalThis.__containerCursorSerializers = []);
for (const get of [() => slotT, () => slotB, () => slotM]) {
  cursorHooks.push(() => {
    const s = get();
    return s ? { type: s.type, count: s.count, dur: s.dur, ench: s.ench ? s.ench.slice() : undefined, name: s.name, pw: s.pw } : null;
  });
}

/* ============================================================
   升级规则（纯函数，node 可直跑；契约测试直接断言）
============================================================ */
export interface SmithingUpgrade { base: number; material: number; out: number }
/** 升级映射表（与 crafting.ts 的「锭 + 钻石装备 → 合金装备」9 条 shapeless 镜像，同源维护）。 */
export const SMITHING_UPGRADES: readonly SmithingUpgrade[] = [
  { base: IT_SWORD_D, material: IT_NETHERITE_INGOT, out: IT_SWORD_N },
  { base: IT_PICK_D, material: IT_NETHERITE_INGOT, out: IT_PICK_N },
  { base: IT_AXE_D, material: IT_NETHERITE_INGOT, out: IT_AXE_N },
  { base: IT_SHOVEL_D, material: IT_NETHERITE_INGOT, out: IT_SHOVEL_N },
  { base: IT_HOE_D, material: IT_NETHERITE_INGOT, out: IT_HOE_N }, // 第5波：钻石锄已补齐 → 基底对齐官方（原木锄）
  { base: IT_SPEAR_D, material: IT_NETHERITE_INGOT, out: IT_SPEAR_N }, // 第5波官方矛（/w/Spear）：Netherite Upgrade 模板 + 钻石矛 + 合金锭
  { base: IT_DIAMOND_HELMET, material: IT_NETHERITE_INGOT, out: IT_HELMET_N },
  { base: IT_DIAMOND_CHESTPLATE, material: IT_NETHERITE_INGOT, out: IT_CHESTPLATE_N },
  { base: IT_DIAMOND_LEGGINGS, material: IT_NETHERITE_INGOT, out: IT_LEGGINGS_N },
  { base: IT_DIAMOND_BOOTS, material: IT_NETHERITE_INGOT, out: IT_BOOTS_N },
];
/** Shift 连续升级的产物总量上限（与 crafting SHIFT_CRAFT_LIMIT 同口径）。 */
const SMITHING_SHIFT_LIMIT = 64;

export interface SmithingPlan { result: ItemStack; materialUsed: number }
/** 纯函数：三槽 → 升级方案。无装备/材料不对/装备不可升级 → null；模板槽忽略（本项目免模板）。
 *  结果继承 base 的 dur / ench（base 无 dur = 新品 → 按产物满耐久）；ench 拷贝防串改。 */
export function smithingPlan(
  _template: ItemStack | null,
  base: ItemStack | null,
  material: ItemStack | null,
): SmithingPlan | null {
  if (!base || !material || material.type !== IT_NETHERITE_INGOT) return null;
  const up = SMITHING_UPGRADES.find(u => u.base === base.type);
  if (!up) return null;
  const result: ItemStack = { type: up.out, count: 1, dur: base.dur !== undefined ? base.dur : durabilityFor(up.out) };
  if (base.ench && base.ench.length > 0) result.ench = base.ench.slice();
  return { result, materialUsed: 1 };
}

/* ---- 界面派生与物品进出 ---- */
function computePlan(): SmithingPlan | null {
  return smithingPlan(slotT, slotB, slotM);
}
function givePlayer(st: ItemStack): boolean {
  if (!slots[selIdx]) { slots[selIdx] = st; return true; }
  for (let i = 0; i < slots.length; i++) if (!slots[i]) { slots[i] = st; return true; }
  return false;
}
function slotRef(slot: 0 | 1 | 2): ItemStack | null {
  return slot === 0 ? slotT : slot === 1 ? slotB : slotM;
}
function slotSet(slot: 0 | 1 | 2, v: ItemStack | null): void {
  if (slot === 0) slotT = v; else if (slot === 1) slotB = v; else slotM = v;
}
/** 点击输入格取回：进快捷栏；放不下留在格内（光标序列化钩子保证不丢）。 */
function takeBack(slot: 0 | 1 | 2) {
  const cur = slotRef(slot);
  if (!cur) return;
  if (givePlayer(cur)) slotSet(slot, null);
  updateHotbar(); updateHeld(); markSaveDirty();
}
/** 关闭/清空时的强制回收：放不下留在格内（crafting.returnGridToHotbar 同语义）。 */
function clearSlotToHotbar(slot: 0 | 1 | 2) {
  const cur = slotRef(slot);
  if (!cur) return;
  if (givePlayer(cur)) slotSet(slot, null);
}
/** 点击输入格放入：把当前选中的快捷栏格子整堆放进输入格。 */
function putSelected(slot: 0 | 1 | 2) {
  const s = slots[selIdx];
  if (!s) return;
  slotSet(slot, s);
  slots[selIdx] = null;
  updateHotbar(); updateHeld(); markSaveDirty();
}
function slotClick(slot: 0 | 1 | 2) {
  if (slotRef(slot)) takeBack(slot);
  else putSelected(slot);
  draw();
}

/* ---- 结果格取出：预检空间 → 消耗 1 装备 + 1 锭 → 产物进快捷栏 ---- */
function takeResult(shift = false) {
  if (!smithingOpen) return;
  const p = computePlan();
  if (!p) {
    if (slotB || slotM) showToast('无法升级：放入对应钻石装备 + 下界合金锭');
    return;
  }
  const base = slotB!, mat = slotM!;
  const freeSlots = slots.reduce((a, s) => a + (s ? 0 : 1), 0);
  const maxTimes = Math.min(base.count, mat.count, SMITHING_SHIFT_LIMIT);
  let times = 1;
  if (shift) {
    times = Math.min(maxTimes, freeSlots);
    if (times <= 0) { showToast('快捷栏已满'); return; }
  } else if (freeSlots < 1) {
    showToast('快捷栏已满'); return; // 放不下整体不消耗（crafting.takeResult 同语义）
  }
  // 消耗：装备 1 件 + 合金锭 1 件/次（模板槽不消耗——本项目无模板物品，边界见文件头）
  base.count -= times; if (base.count <= 0) slotB = null;
  mat.count -= times; if (mat.count <= 0) slotM = null;
  for (let k = 0; k < times; k++) {
    const st: ItemStack = { type: p.result.type, count: 1, dur: p.result.dur };
    if (p.result.ench) st.ench = p.result.ench.slice();
    if (!givePlayer(st)) break; // 空间已预检，防御性兜底
  }
  showToast('已升级为 ' + nameOf(p.result.type) + (times > 1 ? ' ×' + times : ''));
  updateHotbar(); updateHeld(); markSaveDirty();
  draw();
}

/* ---- 绘制（与铁砧工作格同一套：图标 + 耐久条 + 右上角数量）---- */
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
  drawStack(cvT, slotT);
  drawStack(cvB, slotB);
  drawStack(cvM, slotM);
  const p = computePlan();
  drawStack(cvOut, p ? p.result : null);
  if (p) {
    const maxDur = durabilityFor(p.result.type);
    const durTxt = p.result.dur !== undefined && maxDur > 0 ? ` · 耐久 ${p.result.dur}/${maxDur}` : '';
    infoEl.innerHTML = `<b>${nameOf(slotB!.type)}</b> → <b>${nameOf(p.result.type)}</b>${durTxt} · 消耗下界合金锭 ×1`;
  } else if (slotB || slotM) {
    infoEl.innerHTML = '<span class="bad">无法升级：需对应钻石装备 + 下界合金锭</span>';
  } else {
    infoEl.innerHTML = '放入钻石装备 + 下界合金锭 → 升级为下界合金装备';
  }
}

const cvT = document.createElement('canvas');
const cvB = document.createElement('canvas');
const cvM = document.createElement('canvas');
const cvOut = document.createElement('canvas');
for (const cv of [cvT, cvB, cvM, cvOut]) { cv.width = 48; cv.height = 48; }
slotTEl.appendChild(cvT);
slotBEl.appendChild(cvB);
slotMEl.appendChild(cvM);
slotOutEl.appendChild(cvOut);
slotTEl.title = '升级模板（本项目可留空）';
slotBEl.title = '装备（钻石工具/护甲）';
slotMEl.title = '材料（下界合金锭）';
slotOutEl.title = '结果';

slotTEl.addEventListener('click', () => slotClick(0));
slotBEl.addEventListener('click', () => slotClick(1));
slotMEl.addEventListener('click', () => slotClick(2));
slotOutEl.addEventListener('click', () => takeResult(false));
for (const [el, activate] of [
  [slotTEl, () => slotClick(0)], [slotBEl, () => slotClick(1)], [slotMEl, () => slotClick(2)],
  [slotOutEl, () => takeResult(false)],
] as const) {
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); } });
}

/* ============================================================
   开关（参照 crafting.openPanel / enchanting.openEnchanting）
   E / Esc 关闭由 input.ts 既有接线调用 closeSmithing → 三格退回快捷栏。
============================================================ */
export function openSmithing(x?: number, y?: number, z?: number) {
  if (smithingOpen) return;
  pos = x !== undefined && y !== undefined && z !== undefined ? { x, y, z } : null;
  smithingOpen = true;
  panel.classList.add('open');
  releaseGameInput(false);
  _setMouseL(false); _setMouseR(false);
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock();
  draw();
}
export function closeSmithing() {
  if (!smithingOpen) return;
  smithingOpen = false;
  panel.classList.remove('open');
  clearSlotToHotbar(0); clearSlotToHotbar(1); clearSlotToHotbar(2);
  pos = null;
  updateHotbar(); updateHeld(); markSaveDirty();
  draw();
}

/* ============================================================
   自动化测试钩子（浏览器 autotest 与契约测试共用点击处理）
============================================================ */
const snap = (s: ItemStack | null) => (s
  ? { type: s.type, count: s.count, dur: s.dur, ench: s.ench ? s.ench.slice() : undefined }
  : null);
/** 测试钩子：锻造台界面状态（三输入槽 + 派生结果；与 craftTableState/anvilState 同风格）。 */
export function smithingState() {
  const p = computePlan();
  return {
    open: smithingOpen,
    slots: [snap(slotT), snap(slotB), snap(slotM)],
    result: p ? snap(p.result) : null,
  };
}
/** 测试钩子：往输入格放一堆（等价点击输入格；原格物品先并回快捷栏，放不下则放弃放置）。 */
export function smithingUiPut(idx: 0 | 1 | 2, type: number, count = 1, dur?: number, ench?: number[]) {
  const cur = slotRef(idx);
  if (cur && !givePlayer(cur)) return;
  const st: ItemStack = { type, count };
  if (dur !== undefined) st.dur = dur;
  if (ench) st.ench = ench.slice();
  slotSet(idx, st);
  markSaveDirty();
  draw();
}
/** 测试钩子：点击结果格（shift = Shift+点击 连续升级）。 */
export function smithingUiTakeResult(shift = false) { takeResult(shift); }
/** 测试钩子：清空三输入格（全部退回快捷栏）。 */
export function smithingUiClear() { if (smithingOpen) { clearSlotToHotbar(0); clearSlotToHotbar(1); clearSlotToHotbar(2); draw(); } }
/** 测试钩子：打开 / 关闭锻造台界面（未来 interaction 接线等价右键）。 */
export function smithingUiOpen(x?: number, y?: number, z?: number) { openSmithing(x, y, z); }
export function smithingUiClose() { closeSmithing(); }
/** 锻造台方块判定（供 interaction 接线；与 anvil.isAnvilBlock 同构）。 */
export const isSmithingBlock = (id: number): boolean => id === SMITHING_TABLE;
/** 当前打开的锻造台锚点（interaction 接线预留；未打开为 null）。 */
export function smithingAnchor(): { x: number; y: number; z: number } | null {
  return pos;
}
