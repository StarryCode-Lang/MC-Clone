/* 我的世界 — 网页版
 * 快捷栏与手持物品（图标 / 选中 / 3D 手持模型）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { _setAttackT, lang } from './config';
import { BLOCKS, CANDLE, ITEMS, isBlockItem, isItem, isPlant, isTorch, maxStackFor, durabilityFor, nameOf } from './blocks';
import { itemEnchantLabel } from './enchants';
import { atlasCanvas, tileUV } from './atlas';
import { ATLAS_COLS } from './tileuv'; // R92：图集列数单点常量（16 列布局）
import { FACES, matOpaque } from './mesher';
import { camera } from './render';
import { iconFor, itemSpriteMaterial, itemSpriteGeometry } from './creative';
import { armR } from './steve';
import { setArmorVisual } from './steve';
import { ARMOR_SLOT_COUNT, armorSlots } from './armor';
import { markSaveDirty } from './savedata';
import type { ItemStack } from './types';
import { addStackAtomic, capacityFor } from './stack_ops';
import { achvPickup } from './achievements';


/* ============================================================
   INVENTORY + HOTBAR UI
============================================================ */
export const slots: Array<ItemStack | null> = new Array<ItemStack | null>(9).fill(null);
/** 背包主区（官方 27 格）：下标 0..26 与快捷栏 0..8 分离，快捷栏语义完全不变。
 *  落档字段 `bp`（可选，旧档缺省为空）；UI 见 src/ui/backpack_ui.ts。 */
export const BACKPACK_SLOTS = 27;
export const backpack: Array<ItemStack | null> = new Array<ItemStack | null>(BACKPACK_SLOTS).fill(null);
export let selIdx = 0;
export function addItem(type: number) {
  const limit = maxStackFor(type);
  achvPickup(type); // 成就（Day17）：木头/铁锭/钻石/皮革
  for (const s of slots) if (s && s.type === type && s.count < limit) { s.count++; updateHotbar(); markSaveDirty(); return true; }
  for (const s of backpack) if (s && s.type === type && s.count < limit) { s.count++; refreshStorageUI(); markSaveDirty(); return true; }
  for (let i = 0; i < 9; i++) if (!slots[i]) {
    const dur = durabilityFor(type);
    slots[i] = dur > 0 ? { type, count: 1, dur } : { type, count: 1 };
    updateHotbar(); markSaveDirty(); return true;
  }
  for (let i = 0; i < BACKPACK_SLOTS; i++) if (!backpack[i]) {
    const dur = durabilityFor(type);
    backpack[i] = dur > 0 ? { type, count: 1, dur } : { type, count: 1 };
    refreshStorageUI(); markSaveDirty(); return true;
  }
  return false;
}
/**
 * Add a whole stack atomically.  Crafting and container transfers must not
 * deduct their inputs until the complete output fits in the hotbar.
 */
export function addItems(type: number, count: number) {
  if (capacityFor(slots, type) + capacityFor(backpack, type) < count) return false;
  const first = Math.min(count, capacityFor(slots, type));
  if (first > 0 && !addStackAtomic(slots, type, first)) return false;
  if (count - first > 0 && !addStackAtomic(backpack, type, count - first)) return false;
  updateHotbar();
  refreshStorageUI();
  markSaveDirty();
  return true;
}
/**
 * 整堆入库，但只放入「快捷栏当前装得下」的那部分，返回**未放入的数量**（0 = 全部放入）。
 *
 * 缺陷 2.9（掉落物合并后拾取只 +1）：
 *   src/fx.ts 的掉落物合并会把同种两堆并成 count=N 的一堆，但吸收时走的是
 *   addItem(type)（每次只 +1）→ 实体被 remove，N-1 个物品静默消失。
 *   本函数按整堆处理：能装多少装多少，装不下的由调用方作为掉落物留在地上
 *   （官方行为：物品不会凭空消失）。
 *
 * 为什么复用 addStackAtomic 而不是逐个累加：
 *   addStackAtomic 是原子的（要么整批写入成功、要么完全不写），容量算式与
 *   capacityFor 完全一致 → 先算容量再整批写入不会留半截堆；
 *   逐个累加的循环在快捷栏中途满时会写一半就停，剩余数量还得额外回滚。
 */
export function addItemsPartial(type: number, count: number): number {
  if (count <= 0) return 0;
  achvPickup(type); // 成就语义与 addItem 一致：拾取即触发（unlock 幂等，重复调用无副作用）
  const fit = Math.min(count, capacityFor(slots, type));
  if (fit > 0 && !addStackAtomic(slots, type, fit)) return count; // 防御：容量算式与写入不一致时整批不写
  let left = count - fit;
  const fitBp = Math.min(left, capacityFor(backpack, type)); // 快捷栏满 → 溢出进 27 格背包（官方行为）
  if (fitBp > 0 && !addStackAtomic(backpack, type, fitBp)) left = count - fit;
  else left -= fitBp;
  updateHotbar();
  refreshStorageUI();
  markSaveDirty();
  return left;
}
/** 快捷栏还能再装多少个该类型的物品（0 = 装不下）。掉落物磁吸据此判断是否值得吸过来。 */
export function freeCapacityFor(type: number): number {
  return capacityFor(slots, type) + capacityFor(backpack, type);
}
export function totalItems() { return slots.reduce((a, s) => a + (s ? s.count : 0), 0) + backpack.reduce((a, s) => a + (s ? s.count : 0), 0); }

/* 背包 UI 刷新钩子：UI 模块（backpack_ui.ts）注册监听，storage 数据模块不反向 import 它（避免循环依赖）。 */
type StorageUIListener = () => void;
let storageUIListener: StorageUIListener | null = null;
export function setStorageUIListener(fn: StorageUIListener | null) { storageUIListener = fn; }
export function refreshStorageUI() { storageUIListener?.(); }

const hotbarEl = document.getElementById('hotbar') as HTMLElement;
const tooltipEl = document.getElementById('tooltip') as HTMLElement;
if (!hotbarEl || !tooltipEl) throw new Error('Missing inventory UI elements');
type SlotElement = { el: HTMLDivElement; cv: HTMLCanvasElement; cnt: HTMLSpanElement };
const slotEls: SlotElement[] = [];
const iconCache = new Map<string, HTMLCanvasElement>(); // R86：键 = 类型（染色皮革再拼 tint）
export function makeIcon(type: number) {
  const c = document.createElement('canvas'); c.width = 48; c.height = 48;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas context unavailable for item icon');
  g.imageSmoothingEnabled = false;
  const B = BLOCKS[type];
  const src = (t: number): [number, number] => [(t % ATLAS_COLS) * 128 + 32, ((t / ATLAS_COLS) | 0) * 128 + 32]; // 128px 单元格中的 64px 贴图（R92：随列数推导）
  if (isTorch(type)) { // 火把：竖直棍身 + 顶部焰芯（贴图仅中央 2px，放大关键区域）
    const [sx, sy] = src(46);
    g.drawImage(atlasCanvas, sx + 28, sy + 24, 8, 40, 21, 8, 7, 36); // 2×10 棍身（含炭火顶）
    g.fillStyle = '#e07818'; g.fillRect(20, 3, 9, 6);
    g.fillStyle = '#ff9a2a'; g.fillRect(22, 1, 5, 6);
    g.fillStyle = '#ffdf70'; g.fillRect(23, 3, 3, 4);
    return c;
  }
  if (type === CANDLE) {
    g.fillStyle = '#aeaa95'; g.fillRect(20, 15, 9, 29);
    g.fillStyle = '#eee5ca'; g.fillRect(20, 15, 6, 27);
    g.fillStyle = '#fff2db'; g.fillRect(21, 13, 6, 3);
    g.fillStyle = '#40382e'; g.fillRect(23, 8, 2, 7);
    return c;
  }
  if (isPlant(type)) { // 草 / 花 / 蜡烛用平面图标
    const [sx, sy] = src(B.tiles[0]);
    g.drawImage(atlasCanvas, sx, sy, 64, 64, 4, 4, 40, 40);
    return c;
  }
  let [sx, sy] = src(B.tiles[2]); // top
  g.setTransform(24 / 16, 12 / 16, -24 / 16, 12 / 16, 24, 1);
  g.drawImage(atlasCanvas, sx, sy, 64, 64, 0, 0, 16, 16);
  [sx, sy] = src(B.tiles[4]); // left (-z side)
  g.setTransform(24 / 16, 12 / 16, 0, 24 / 16, 0, 13);
  g.drawImage(atlasCanvas, sx, sy, 64, 64, 0, 0, 16, 16);
  g.globalAlpha = 0.25; g.fillStyle = '#000'; g.fillRect(0, 0, 16, 16); g.globalAlpha = 1;
  [sx, sy] = src(B.tiles[0]); // right (+x side)
  g.setTransform(24 / 16, -12 / 16, 0, 24 / 16, 24, 25);
  g.drawImage(atlasCanvas, sx, sy, 64, 64, 0, 0, 16, 16);
  g.globalAlpha = 0.42; g.fillStyle = '#000'; g.fillRect(0, 0, 16, 16); g.globalAlpha = 1;
  g.setTransform(1, 0, 0, 1, 0, 0);
  return c;
}
for (let i = 0; i < 9; i++) {
  const d = document.createElement('div');
  d.className = 'slot';
  const cv = document.createElement('canvas'); cv.width = 48; cv.height = 48;
  const cnt = document.createElement('span'); cnt.className = 'count uiCount';
  d.appendChild(cv); d.appendChild(cnt);
  hotbarEl.appendChild(d);
  d.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    e.preventDefault();
    selectSlot(i);
  });
  slotEls.push({ el: d, cv, cnt });
}
let tooltipTimer = 0;
/** 耐久条（官方 HUD：只在受损时显示，颜色由绿到红）。快捷栏与装备槽共用。 */
export function drawDurability(g: CanvasRenderingContext2D, ratio: number) {
  const p = Math.max(0, Math.min(1, ratio));
  const x = 4, y = 42, w = 40;
  g.fillStyle = 'rgba(0,0,0,0.75)';
  g.fillRect(x, y, w, 4);
  const fw = Math.max(1, Math.round(w * p));
  g.fillStyle = `hsl(${Math.round(120 * p)},95%,42%)`;
  g.fillRect(x, y + 1, fw, 2);
}
export function updateHotbar() {
  for (let i = 0; i < 9; i++) {
    const s = slots[i], e = slotEls[i];
    const g = e.cv.getContext('2d');
    if (!g) continue;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, 48, 48);
    if (s) {
      const key = s.tint !== undefined ? `${s.type}:${s.tint & 0xffffff}` : String(s.type);
      let icon = iconCache.get(key);
      if (!icon) {
        icon = iconFor(s.type, s.tint);
        iconCache.set(key, icon);
      }
      g.imageSmoothingEnabled = false;
      g.drawImage(icon, 0, 0);
      // 耐久条：只在「有耐久且已受损」时显示
      if (s.dur !== undefined) {
        const maxDur = durabilityFor(s.type);
        if (maxDur > 0 && s.dur < maxDur) drawDurability(g, s.dur / maxDur);
      }
      e.cnt.textContent = String(s.count);
    } else e.cnt.textContent = '';
    e.el.classList.toggle('sel', i === selIdx);
  }
}
/** 选中物品的提示文字：受损的工具有官方 F3+H 风格的 剩余/最大 耐久。
 *  第5波：铁砧改名的自定义名优先显示（官方 tooltip 显示斜体青色自定义名）。 */
export function stackLabel(s: ItemStack | null): string {
  if (!s) return '';
  // 附魔后缀（官方 tooltip 把附魔列在物品名下方；这里拼在同一行，保持气泡单行）
  const ench = itemEnchantLabel(s, lang === 'en');
  const suffix = ench ? ` · ${ench}` : '';
  const label = s.name || nameOf(s.type);
  const maxDur = durabilityFor(s.type);
  if (maxDur > 0 && s.dur !== undefined && s.dur < maxDur) return `${label} ${s.dur}/${maxDur}${suffix}`;
  return label + suffix;
}
export let selectSlot = (i: number) => {
  if (i === selIdx) return;
  selIdx = i;
  updateHotbar();
  const s = slots[i];
  if (s) {
    tooltipEl.textContent = stackLabel(s);
    tooltipEl.style.opacity = '1';
    clearTimeout(tooltipTimer);
    tooltipTimer = setTimeout(() => tooltipEl.style.opacity = '0', 1300);
  }
};
updateHotbar();

/* ============================================================
   HELD ITEM (view model)
============================================================ */
export const heldGroup = new THREE.Group();
camera.add(heldGroup);
heldGroup.position.set(0.55, -0.55, -0.85);
heldGroup.rotation.set(0, -0.35, 0);
export let heldMesh: THREE.Mesh | null = null, swingT = 0;
const heldGeoCache = new Map<number, THREE.BufferGeometry>();
export function blockGeo(type: number) {
  if (heldGeoCache.has(type)) return heldGeoCache.get(type);
  const B = BLOCKS[type];
  const pos: number[] = [], sh_: number[] = [], sl_: number[] = [], bl_: number[] = [], uv: number[] = [], ind: number[] = [];
  for (let f = 0; f < 6; f++) {
    const F = FACES[f];
    const [u0, v0, u1, v1] = tileUV(B.tiles[f]);
    const vi = pos.length / 3;
    for (let k = 0; k < 4; k++) {
      const cc = F.c[k];
      pos.push(cc[0] - 0.5, cc[1] - 0.5, cc[2] - 0.5);
      sh_.push(F.s); sl_.push(1); bl_.push(0); // 手持物品跟随昼夜亮度
      uv.push(F.u[k][0] ? u1 : u0, F.u[k][1] ? v1 : v0);
    }
    ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('shade', new THREE.Float32BufferAttribute(sh_, 1));
  g.setAttribute('skyl', new THREE.Float32BufferAttribute(sl_, 1));
  g.setAttribute('blockl', new THREE.Float32BufferAttribute(bl_, 1));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ind);
  heldGeoCache.set(type, g);
  return g;
}
export let heldItemModel: THREE.Object3D | null = null;
export let handItemModel: THREE.Object3D | null = null;
/** 已装备护甲在第三人称模型上的外观（盒子只建一次，见 steve.setArmorVisual）。 */
export function refreshArmorVisuals() {
  for (let i = 0; i < ARMOR_SLOT_COUNT; i++) {
    const s = armorSlots[i];
    setArmorVisual(i, s ? (s.tint ?? ITEMS[s.type]?.col ?? 0xffffff) : null); // R86 染色皮革按 tint 显示
  }
}
/* 手持模型只建一次，之后只换 geometry / material。
 * 每次切换快捷栏都 new Mesh 会让 three 的 RenderObject 缓存累积（切 100 次 = 100 条），
 * 与地形网格同一个问题，见 mesh_pool.ts 的说明。 */
function ensureHeldModels() {
  if (!heldItemModel) {
    heldItemModel = new THREE.Mesh(new THREE.BufferGeometry());
    heldGroup.add(heldItemModel);
  }
  if (!heldMesh) {
    heldMesh = new THREE.Mesh(new THREE.BufferGeometry(), matOpaque);
    heldGroup.add(heldMesh);
  }
  if (!handItemModel) {
    handItemModel = new THREE.Mesh(new THREE.BufferGeometry());
    armR.add(handItemModel);
  }
}
export function updateHeld() {
  ensureHeldModels();
  const heldSprite = heldItemModel as THREE.Mesh;
  const handMesh = handItemModel as THREE.Mesh;
  refreshArmorVisuals();
  const s = slots[selIdx];
  if (!s) {
    heldSprite.visible = false; heldMesh!.visible = false; handMesh.visible = false;
    return;
  }
  if ((isItem(s.type) && !isBlockItem(s.type)) || isTorch(s.type) || isPlant(s.type) || s.type === CANDLE) {
    // 手持物品/火把 = 物品栏同款像素贴图，竖直握持（微微内倾，官方持握姿势）
    const geo = itemSpriteGeometry(s.type)!, mat = itemSpriteMaterial(s.type, s.tint)!; // R86 染色皮革手持
    heldSprite.geometry = geo; heldSprite.material = mat;
    heldSprite.position.set(0, 0, 0); heldSprite.scale.setScalar(1);
    heldSprite.rotation.set(-0.12, -0.55, -0.1);
    heldSprite.visible = true;
    heldMesh!.visible = false;
    handMesh.geometry = geo; handMesh.material = mat;
    handMesh.scale.setScalar(0.6);
    handMesh.position.set(0, -0.58, -0.12);
    handMesh.rotation.set(0.2, 0, 0.05);
    handMesh.visible = true;
  } else {
    const geo = blockGeo(s.type)!, mesh = heldMesh!;
    mesh.geometry = geo; mesh.material = matOpaque;
    mesh.scale.setScalar(0.5);
    mesh.position.set(0, 0, 0);
    mesh.rotation.set(0, 0, 0);
    mesh.visible = true;
    heldSprite.visible = false;
    handMesh.geometry = geo; handMesh.material = matOpaque;
    handMesh.scale.setScalar(0.42);
    handMesh.position.set(0, -0.68, -0.14);
    handMesh.rotation.set(0.2, 0.6, 0);
    handMesh.visible = true;
  }
}
const _origSelect = selectSlot;
selectSlot = function (i) { _origSelect(i); updateHeld(); };
/* 首次 updateHeld 由 main 的 bootstrap 调用：本模块在循环依赖里可能早于 mesher 求值，
 * 这里直接调用会读到尚在 TDZ 的 matOpaque。 */
export function swing() { swingT = 1; _setAttackT(0.3); }

/* ==== 跨模块可写状态 setter（模块化改造自动生成） ==== */
export function _setSwingT(v: number) { swingT = v; }

/* ============================================================
   3×3 工作台格 ↔ 快捷栏 交互辅助（Day4 追加；只新增，不改上方既有函数行为）
   工作台 3×3 格里的物品不在快捷栏（存档经 __containerCursorSerializers 落档），
   这里提供格子交互的两件公共辅助，crafting.ts（经命名空间导入）与后续触屏接线共用。
============================================================ */
/** 左键交互（最简方案）：把当前选中的快捷栏格与目标格【整堆】交换，随后刷新 HUD 与存档标记。 */
export function swapSelectedWith(target: Array<ItemStack | null>, idx: number): void {
  const tmp = slots[selIdx];
  slots[selIdx] = target[idx];
  target[idx] = tmp;
  updateHotbar();
  updateHeld();
  markSaveDirty();
}
/** 把一格物品并回快捷栏：可堆叠先原子合并（省空格），否则整件进空格（原对象入栏，耐久/附魔不丢）；放不下返回 false。 */
export function returnStackToHotbar(stack: ItemStack): boolean {
  const limit = maxStackFor(stack.type);
  if (limit > 1 && addStackAtomic(slots, stack.type, stack.count)) {
    updateHotbar(); updateHeld(); markSaveDirty();
    return true;
  }
  const empty = slots.indexOf(null);
  if (empty >= 0) {
    slots[empty] = stack;
    updateHotbar(); updateHeld(); markSaveDirty();
    return true;
  }
  // 27 格背包兜底：快捷栏满时先合并、再进背包空格（官方物品栏行为）
  if (limit > 1 && addStackAtomic(backpack, stack.type, stack.count)) {
    updateHotbar(); updateHeld(); refreshStorageUI(); markSaveDirty();
    return true;
  }
  const bpEmpty = backpack.indexOf(null);
  if (bpEmpty >= 0) {
    backpack[bpEmpty] = stack;
    updateHotbar(); updateHeld(); refreshStorageUI(); markSaveDirty();
    return true;
  }
  return false;
}
