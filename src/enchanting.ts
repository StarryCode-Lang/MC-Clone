/* 我的世界 — 网页版
 * 附魔台界面（官方 Enchanting Table）：
 *  - 右键附魔台打开；物品格放一件可附魔物品，界面给出 3 个选项。
 *  - 每个选项消耗 1 / 2 / 3 级经验与对应数量的青金石（官方：槽位 0/1/2 → 1/2/3 颗，
 *    minecraft.wiki/w/Enchanting；创造模式免消耗）。
 *  - 选项的等级基数由附近书架数量决定（官方：±2 格水平、0..+1 层，上限 15）。
 *  - 附魔后重新掷骰（官方行为），已附魔的物品只会升级、不会降级（enchants.setEnchant）。
 *  - Day3：书（IT_BOOK，附魔能力 1）可入附魔台，附魔产物变为附魔书（官方 Enchanted Book：
 *    单条附魔、书消失于产物转换 —— minecraft.wiki/w/Enchanted_Book）。
 *
 * 与其它容器的差异：这里只有 1 个物品格，因此不做鼠标手持堆（避免第二套光标），
 * 点击物品格 = 放入当前选中的快捷栏格子 / 取回到快捷栏（无空位时掉在脚下）。
 */
import { BOOKSHELF, ENCHANTING_TABLE, IT_LAPIS, nameOf } from './blocks';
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
import { achvEnchant } from './achievements';
import {
  bookshelfPower, enchantLabel, isEnchantable, itemEnchantLabel,
  materializeEnchantedBook, rollOffers, setEnchant, type EnchantOffer,
} from './enchants';
import type { ItemStack } from './types';
import { closePanelAndResume, closePanelsInGroup, markPanelOpen, registerPanel } from './ui/panels';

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
// 测试钩子：autotest 的附魔用例把掷骰固定成常量，避免选项费用随机波动导致
// “费用递增”断言偶发失败（默认仍是 Math.random，不影响玩家路径）。
let offerRandom: () => number = Math.random;
export function _setEnchantRandomForTest(fn: () => number): void { offerRandom = fn; }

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

/** 书架提供的附魔之力（官方上限 15）。
 *  官方 /w/Enchanting_Table 口径：书架必须位于附魔台水平 2 格的 5×5 外环（每层 16 位、上下两层共 32 位），
 *  且书架与附魔台之间（外环内侧的间隙格，同书架高度）必须是空气——否则该书架不计入。
 *  R92 修正：此前按 5×5 全 24 位（含紧贴附魔台的 dx/dz=±1 内圈）计数且不查间隙，会高估附魔之力。 */
export function bookshelfCount(x: number, y: number, z: number, get = getBlock): number {
  let n = 0;
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    if (Math.abs(dx) !== 2 && Math.abs(dz) !== 2) continue; // 仅 5×5 外环（内圈贴台位官方不计）
    for (let dy = 0; dy <= 1; dy++) {
      if (get(x + dx, y + dy, z + dz) !== BOOKSHELF) continue;
      const gx = Math.abs(dx) === 2 ? Math.sign(dx) : 0;
      const gz = Math.abs(dz) === 2 ? Math.sign(dz) : 0;
      if (get(x + gx, y + dy, z + gz) !== 0) continue; // 间隙格必须是空气（官方 one block of air）
      n++;
    }
  }
  return bookshelfPower(n);
}

/* —— 青金石库存（官方：每次附魔消耗槽位对应数量的青金石）——
 * 物品栏范围 = 快捷栏 9 格（inventory.ts 的 slots 即全部随身物品，本项目没有独立背包）；
 * 附魔台物品格里的东西不是青金石来源（官方也只从玩家背包扣）。 */
function lapisCount(): number {
  let n = 0;
  for (const s of slots) if (s && s.type === IT_LAPIS) n += s.count;
  return n;
}
/** 从物品栏扣除 n 个青金石（数量必须足够，由调用方先校验）。 */
function consumeLapis(n: number): void {
  let left = n;
  for (let i = 0; i < slots.length && left > 0; i++) {
    const s = slots[i];
    if (!s || s.type !== IT_LAPIS) continue;
    const used = Math.min(left, s.count);
    s.count -= used;
    left -= used;
    if (s.count <= 0) slots[i] = null; // 扣空即清格（空格 = null 的 slots 语义）
  }
  updateHotbar();
}

function refreshOffers() {
  offers = item && isEnchantable(item.type) ? rollOffers(item.type, power, offerRandom) : [];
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
    if (item) { g.imageSmoothingEnabled = false; g.drawImage(iconFor(item.type, item.tint), 0, 0); } // R86 染色皮革
  }
  const lv = xpLevel();
  const lapis = lapisCount();
  const ench = item ? itemEnchantLabel(item) : '';
  const shelfTxt = T('enchShelf').replace('{0}', String(power));
  const lvTxt = T('enchLevel').replace('{0}', creative ? T('enchCreativeLv') : String(lv));
  const lapisTxt = T('enchLapis').replace('{0}', creative ? '∞' : String(lapis));
  infoEl.innerHTML = item
    ? `${nameOf(item.type)}${ench ? `<br><b>${ench}</b>` : ''}<br>${shelfTxt} · ${lvTxt} · ${lapisTxt}`
    : `${T('enchEmptySlot')}<br>${shelfTxt} · ${lvTxt} · ${lapisTxt}`;
  for (let i = 0; i < 3; i++) {
    const off = offers[i];
    const row = rows[i];
    const label = off && off.enchants.length ? enchantLabel(off.enchants) : (item && !isEnchantable(item.type) ? T('enchNotEnchantable') : '—');
    row.name.textContent = label;
    row.cost.textContent = off ? `等级 ${off.cost} · ${T('enchantLapisCost').replace('{0}', String(off.lapis))}` : '';
    const usable = !!off && off.enchants.length > 0
      && (creative || (lv >= off.cost && lapis >= off.lapis));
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
  // 空槽 / 占位 offer：给明确提示（此前静默返回 → 「点了没反应」）
  if (!item) { showToast('先把物品放入附魔台'); return; }
  if (!off || off.enchants.length === 0) { showToast('该选项暂不可用'); return; }
  // 官方语义：消耗「等级 + 槽位对应数量的青金石」，两者都够才能附魔；创造模式免消耗。
  if (!creative && xpLevel() < off.cost) { showToast(T('enchantNeedLevels')); return; }
  if (!creative && lapisCount() < off.lapis) {
    showToast(T('enchantNeedLapis').replace('{0}', String(off.lapis)));
    return;
  }
  if (!spendLevels(off.cost)) { showToast(T('enchantNeedLevels')); return; }
  if (!creative) consumeLapis(off.lapis);
  for (const e of off.enchants) setEnchant(item, e.id, e.level);
  achvEnchant(); // 成就（Day17）：Enchanter
  // 官方 Enchanted Book：对书附魔的产物是附魔书（IT_ENCH_BOOK，maxStack 1，ench 随物品落档）；
  // rollOffers 对书只给 1 条附魔（enchants.ts 的 cap 1）。普通书仍可正常进出界面。
  materializeEnchantedBook(item);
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
  closePanelsInGroup('panel', 'enchantPanel'); // 同组面板互斥
  tablePos = { x, y, z };
  power = bookshelfCount(x, y, z);
  enchantingOpen = true;
  markPanelOpen('enchantPanel');
  refreshOffers();
  panel.classList.add('open');
  releaseGameInput(false);
  _setMouseL(false); _setMouseR(false);
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock();
  draw();
}

export function closeEnchanting(backToPause = false) {
  if (!enchantingOpen) return;
  enchantingOpen = false;
  panel.classList.remove('open');
  returnItem();
  offers = [];
  tablePos = null;
  draw();
  closePanelAndResume({ backToPause });
}

/* —— 面板注册表：E / Esc 与触屏「返回游戏」统一关闭 —— */
registerPanel({ id: 'enchantPanel', isOpen: () => enchantingOpen, close: () => closeEnchanting(), group: 'panel' });

/** 测试钩子：当前界面状态（选项、物品、书架之力、青金石库存）。 */
export function enchantState() {
  return {
    open: enchantingOpen,
    power,
    level: xpLevel(),
    lapis: lapisCount(),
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
