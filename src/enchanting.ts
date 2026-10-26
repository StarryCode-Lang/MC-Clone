/* 我的世界 — 网页版
 * 附魔台界面（官方 Enchanting Table）：
 *  - 右键附魔台打开；物品格放一件可附魔物品，界面给出 3 个选项。
 *  - 每个选项消耗 1 / 2 / 3 级经验（官方同时消耗 1/2/3 个青金石；本项目未生成青金石矿石，
 *    因此只消耗等级，边界见 docs/minecraft-alignment.md）。
 *  - 选项的等级基数由附近书架数量决定（官方：±2 格水平、0..+1 层，上限 15）。
 *  - 附魔后重新掷骰（官方行为），已附魔的物品只会升级、不会降级（enchants.setEnchant）。
 *
 * 与其它容器的差异：这里只有 1 个物品格，因此不做鼠标手持堆（避免第二套光标），
 * 点击物品格 = 放入当前选中的快捷栏格子 / 取回到快捷栏（无空位时掉在脚下）。
 */
import { BOOKSHELF, ENCHANTING_TABLE, nameOf } from './blocks';
import { getBlock } from './world';
import { creative, T } from './config';
import { selIdx, slots, updateHeld, updateHotbar } from './inventory';
import { _setMouseL, _setMouseR, releaseGameInput } from './input';
import { keys } from './player';
import { markSaveDirty } from './savedata';
import { iconFor, showToast } from './creative';
import { spawnDrop } from './fx';
import { playNoise } from './audio';
import { xpLevel, spendLevels } from './experience';
import {
  bookshelfPower, enchantLabel, isEnchantable, itemEnchantLabel,
  rollOffers, setEnchant, type EnchantOffer,
} from './enchants';
import type { ItemStack } from './types';

const panel = document.getElementById('enchantPanel') as HTMLElement;
const slotEl = document.getElementById('enchantSlot') as HTMLElement;
const infoEl = document.getElementById('enchantInfo') as HTMLElement;
const offersEl = document.getElementById('enchantOffers') as HTMLElement;
if (!panel || !slotEl || !infoEl || !offersEl) throw new Error('Missing enchanting UI elements');

export let enchantingOpen = false;
let tablePos: { x: number; y: number; z: number } | null = null;
let item: ItemStack | null = null;
let offers: EnchantOffer[] = [];
let power = 0;

// 存档钩子：附魔台物品格里的东西不在快捷栏，必须经光标堆序列化一起落档，
// 否则「界面开着时自动存档 / 关页」会把这件物品丢掉（读档时按光标堆规则掉在玩家脚下）。
const cursorHooks = globalThis.__containerCursorSerializers || (globalThis.__containerCursorSerializers = []);
cursorHooks.push(() => (item ? { type: item.type, count: item.count, dur: item.dur, ench: item.ench } : null));

const slotCv = document.createElement('canvas');
slotCv.width = 48; slotCv.height = 48;
slotEl.appendChild(slotCv);

type OfferRow = { el: HTMLElement; name: HTMLElement; cost: HTMLElement };
const rows: OfferRow[] = [];
for (let i = 0; i < 3; i++) {
  const el = document.createElement('div');
  el.className = 'enchantRow no';
  el.setAttribute('role', 'button'); el.tabIndex = 0;
  const name = document.createElement('span');
  name.className = 'eName';
  const cost = document.createElement('span');
  cost.className = 'eCost';
  el.appendChild(name); el.appendChild(cost);
  const activate = () => takeOffer(i);
  el.addEventListener('click', activate);
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); } });
  offersEl.appendChild(el);
  rows.push({ el, name, cost });
}

/** 书架提供的附魔之力（官方上限 15）。水平 ±2 格、垂直 0..+1 层；
 *  官方还要求书架与附魔台之间是空气，这里只按方块类型计数（简化，见文档边界）。 */
export function bookshelfCount(x: number, y: number, z: number, get = getBlock): number {
  let n = 0;
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    if (dx === 0 && dz === 0) continue;
    for (let dy = 0; dy <= 1; dy++) if (get(x + dx, y + dy, z + dz) === BOOKSHELF) n++;
  }
  return bookshelfPower(n);
}

function refreshOffers() {
  offers = item && isEnchantable(item.type) ? rollOffers(item.type, power) : [];
  if (!item || !isEnchantable(item.type)) {
    offers = [
      { slot: 0, cost: 1, lapis: 1, power: 0, enchants: [] },
      { slot: 1, cost: 2, lapis: 2, power: 0, enchants: [] },
      { slot: 2, cost: 3, lapis: 3, power: 0, enchants: [] },
    ];
  }
}

function draw() {
  const g = slotCv.getContext('2d');
  if (g) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, 48, 48);
    if (item) { g.imageSmoothingEnabled = false; g.drawImage(iconFor(item.type), 0, 0); }
  }
  const lv = xpLevel();
  const ench = item ? itemEnchantLabel(item) : '';
  infoEl.innerHTML = item
    ? `${nameOf(item.type)}${ench ? `<br><b>${ench}</b>` : ''}<br>书架：${power} / 15 · 等级：${creative ? '创造' : lv}`
    : `把物品放进左侧格子<br>书架：${power} / 15 · 等级：${creative ? '创造' : lv}`;
  for (let i = 0; i < 3; i++) {
    const off = offers[i];
    const row = rows[i];
    const label = off && off.enchants.length ? enchantLabel(off.enchants) : (item && !isEnchantable(item.type) ? '不可附魔' : '—');
    row.name.textContent = label;
    row.cost.textContent = off ? `等级 ${off.cost}` : '';
    const usable = !!off && off.enchants.length > 0 && (creative || lv >= off.cost);
    row.el.classList.toggle('no', !usable);
  }
}

function returnItem() {
  if (!item) return;
  // 先尝试并回快捷栏（保留耐久与附魔），放不下就掉在脚下
  const cur = slots[selIdx];
  if (!cur) { slots[selIdx] = item; item = null; }
  else {
    for (let i = 0; i < 9; i++) if (!slots[i]) { slots[i] = item; item = null; break; }
  }
  if (item) {
    const p = tablePos;
    spawnDrop(p ? p.x + 0.5 : 0, p ? p.y + 1 : 0, p ? p.z + 0.5 : 0, item.type, 0, 0, 0.5);
    item = null;
  }
  updateHotbar(); updateHeld(); markSaveDirty();
}

function takeOffer(i: number) {
  const off = offers[i];
  if (!item || !off || off.enchants.length === 0) return;
  if (!creative && xpLevel() < off.cost) { showToast(T('enchantNeedLevels')); return; }
  if (!spendLevels(off.cost)) { showToast(T('enchantNeedLevels')); return; }
  for (const e of off.enchants) setEnchant(item, e.id, e.level);
  playNoise(0.22, 'bandpass', 900, 0.1, 1.6, 320);
  markSaveDirty();
  refreshOffers(); // 官方：每次附魔后重新掷骰
  draw();
}

function slotClick() {
  if (item) { returnItem(); }
  else {
    const s = slots[selIdx];
    if (!s) return;
    item = s;
    slots[selIdx] = null;
    updateHotbar(); updateHeld(); markSaveDirty();
  }
  refreshOffers();
  draw();
}
slotEl.addEventListener('click', slotClick);
slotEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); slotClick(); } });

export function openEnchanting(x: number, y: number, z: number) {
  if (enchantingOpen) return;
  tablePos = { x, y, z };
  power = bookshelfCount(x, y, z);
  enchantingOpen = true;
  refreshOffers();
  panel.classList.add('open');
  releaseGameInput(false);
  _setMouseL(false); _setMouseR(false);
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock();
  draw();
}

export function closeEnchanting() {
  if (!enchantingOpen) return;
  enchantingOpen = false;
  panel.classList.remove('open');
  returnItem();
  offers = [];
  tablePos = null;
  draw();
}

/** 附魔台被破坏时：界面关闭并交还物品。 */
export function isEnchantingTable(id: number): boolean { return id === ENCHANTING_TABLE; }

/** 测试钩子：当前界面状态（选项、物品、书架之力）。 */
export function enchantState() {
  return {
    open: enchantingOpen,
    power,
    level: xpLevel(),
    item: item ? { type: item.type, ench: item.ench ? item.ench.slice() : [] } : null,
    offers: offers.map(o => ({ cost: o.cost, lapis: o.lapis, enchants: o.enchants.map(e => ({ id: e.id, level: e.level })) })),
  };
}
/** 测试钩子：直接点某个选项（等价界面点击）。 */
export function enchantChoose(i: number) { takeOffer(i); }
/** 测试钩子：往物品格放一件物品（等价点击物品格）。 */
export function enchantPut(type: number, count = 1, dur?: number, ench?: number[]) {
  if (item) returnItem();
  item = { type, count };
  if (dur !== undefined) item.dur = dur;
  if (ench) item.ench = ench.slice();
  refreshOffers(); draw();
}
/** 测试钩子：取回物品格里的物品。 */
export function enchantTake() { returnItem(); refreshOffers(); draw(); }
