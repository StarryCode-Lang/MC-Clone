/* 我的世界 — 网页版
 * 村民交易（Day13）：三职业新手级（novice）交易表 + 确定性分配 + 交易面板。
 *
 * 官方依据（minecraft.wiki，Day13 抓取）：
 *   /w/Trading —— 交易是「玩家付出槽 → 玩家获得槽」的双槽结构；价格浮动只作用于第一件物品；
 *     每笔交易有最大使用次数（用尽后缺货，村民每天在工作站补货 2 次）；13 种职业（盔甲匠/屠夫/
 *     制图师/牧师/农民/渔夫/制箭师/皮匠/图书管理员/石匠/牧羊人/工具匠/武器匠）。
 *   /w/Farmer —— 新手级：小麦×20 / 马铃薯×26 / 胡萝卜×22 / 甜菜根×15 → 绿宝石×1（各 16 次）；
 *     绿宝石×1 → 面包×6（16 次）。
 *   /w/Librarian —— 新手级：纸×24 → 绿宝石×1（16 次）；绿宝石×9 → 书架×1（12 次）；
 *     绿宝石（5–64，按附魔等级 2+3L…6+13L，上限 64）+ 书×1 → 附魔书×1（12 次）。
 *   /w/Shepherd —— 新手级：白/棕/黑/灰羊毛各×18 → 绿宝石×1（各 16 次）；绿宝石×22 → 剪刀×1（12 次）。
 *
 * 简化（文档化，与原版的已知差异）：
 *   - 无工作站方块 → 职业在生成时按确定性种子分配（官方由工作站决定）；
 *   - 无价格浮动/需求/声望折扣（官方 price multiplier 与 demand 未实现，价格固定）；
 *   - 无村民等级与升级（新手级 5 级体系未实现，只给 novice 表）；
 *   - 无补货计时：使用次数只在会话内记录，重载后恢复满额（官方每日补货 2 次）；
 *   - 交易不给村民经验、玩家经验按官方 3–6 点也不发放（本项目经验系统只覆盖挖掘/击杀/熔炼）。
 *
 * 职业与交易表的确定性：村民的 `tradeSeed` 由**出生锚点（home）坐标**推导（home 随存档持久化），
 * 因此同一村民读档后职业与交易表完全一致，不需要新增存档字段。
 */
import {
  BOOKSHELF, IT_BEETROOT, IT_BOOK, IT_BREAD, IT_CARROT, IT_EMERALD, IT_ENCH_BOOK,
  IT_PAPER, IT_POTATO, IT_SHEARS, IT_WHEAT, WOOL_BLACK, WOOL_BROWN, WOOL_GRAY, WOOL_WHITE,
  maxStackFor, nameOf,
} from './blocks';
import { T } from './config';
import { slots, updateHeld, updateHotbar } from './inventory';
import { _setMouseL, _setMouseR, releaseGameInput } from './input';
import { keys } from './player';
import { markSaveDirty } from './savedata';
import { iconFor, showToast } from './creative';
import { playNoise } from './audio';
import { rollOffers } from './enchants';
import type { ItemStack } from './types';

/* ============================================================
   交易数据模型（纯数据 + 纯函数，node 可直跑）
============================================================ */
export interface TradeStack { type: number; count: number }
export interface Trade {
  /** 玩家付出（官方左侧输入槽；第一件物品受价格浮动影响，本项目固定） */
  give: TradeStack;
  /** 可选第二件付出（官方第二个输入槽；附魔书交易的「书×1」） */
  give2?: TradeStack;
  /** 玩家获得（官方右侧输出槽） */
  want: TradeStack;
  /** 官方 maxUses：用尽后缺货 */
  maxUses: number;
  /** 玩家视角：sell = 玩家卖出换绿宝石；buy = 玩家用绿宝石买入 */
  kind: 'sell' | 'buy';
  /** 附魔书交易：产物带 1 条随机附魔（打开面板时按种子掷定，价格随等级） */
  book?: { enchId: number; level: number };
}

export const PROFESSIONS = ['farmer', 'librarian', 'shepherd'] as const;
export type Profession = typeof PROFESSIONS[number];
export const PROFESSION_NAMES: Record<Profession, string> = {
  farmer: '农民', librarian: '图书管理员', shepherd: '牧羊人',
};

/** 附魔书价格（官方 Librarian：普通附魔 2+3L … 6+13L，价格上限 64；L 钳到 1..5）。
 *  r ∈ [0,1] 在区间内插值（调用方用交易种子掷定，因此同一村民价格稳定）。 */
export function enchantedBookPrice(level: number, r = 0.5): number {
  const L = Math.max(1, Math.min(5, level));
  const lo = 2 + 3 * L;
  const hi = Math.min(64, 6 + 13 * L);
  const t = Math.max(0, Math.min(1, r));
  return Math.round(lo + (hi - lo) * t);
}

/** 新手级交易表（wiki 数值逐条对齐；kind 由玩家视角标注）。导出供契约测试逐条核对。 */
export const NOVICE_TRADES: Record<Profession, Trade[]> = {
  farmer: [
    { give: { type: IT_WHEAT, count: 20 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell' },
    { give: { type: IT_POTATO, count: 26 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell' },
    { give: { type: IT_CARROT, count: 22 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell' },
    { give: { type: IT_BEETROOT, count: 15 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell' },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_BREAD, count: 6 }, maxUses: 16, kind: 'buy' },
  ],
  librarian: [
    { give: { type: IT_PAPER, count: 24 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell' },
    { give: { type: IT_EMERALD, count: 9 }, want: { type: BOOKSHELF, count: 1 }, maxUses: 12, kind: 'buy' },
    // 附魔书：绿宝石价格随附魔等级（2+3L，上限 64）+ 书×1；具体附魔在 pickTrades 里掷定
    { give: { type: IT_EMERALD, count: 5 }, give2: { type: IT_BOOK, count: 1 },
      want: { type: IT_ENCH_BOOK, count: 1 }, maxUses: 12, kind: 'buy' },
  ],
  shepherd: [
    { give: { type: WOOL_WHITE, count: 18 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell' },
    { give: { type: WOOL_BROWN, count: 18 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell' },
    { give: { type: WOOL_BLACK, count: 18 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell' },
    { give: { type: WOOL_GRAY, count: 18 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell' },
    { give: { type: IT_EMERALD, count: 22 }, want: { type: IT_SHEARS, count: 1 }, maxUses: 12, kind: 'buy' },
  ],
};

/** 确定性 PRNG（mulberry32）：同 seed 同序列，node 与浏览器一致。 */
export function tradeRng(seed: number): () => number {
  let a = (seed | 0) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 种子 → 职业（确定性）。 */
export function professionOf(seed: number): Profession {
  return PROFESSIONS[Math.abs(seed | 0) % PROFESSIONS.length];
}

/** 种子 → 该村民的交易列表（确定性；官方按概率抽若干条，本项目取前 N 条并保证买卖各一条）。 */
export function pickTrades(seed: number, max = 4): Trade[] {
  const prof = professionOf(seed);
  const table = NOVICE_TRADES[prof];
  const rng = tradeRng(seed ^ 0x9E3779B9);
  // 确定性洗牌（Fisher-Yates，用同一 PRNG）
  const idx = table.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = idx[i]; idx[i] = idx[j]; idx[j] = tmp;
  }
  const picked = idx.slice(0, Math.min(max, table.length)).sort((a, b) => a - b).map(i => table[i]);
  // 保证至少一条「卖出」与一条「买入」：官方每个村民都同时提供两种方向
  const hasSell = picked.some(t => t.kind === 'sell');
  const hasBuy = picked.some(t => t.kind === 'buy');
  const ensure = (kind: 'sell' | 'buy') => {
    if (picked.some(t => t.kind === kind)) return;
    const cand = table.find(t => t.kind === kind && !picked.includes(t));
    if (cand) picked[picked.length - 1] = cand;
  };
  if (!hasSell) ensure('sell');
  if (!hasBuy) ensure('buy');
  return picked.map(t => {
    const copy: Trade = { ...t, give: { ...t.give }, want: { ...t.want } };
    if (t.give2) copy.give2 = { ...t.give2 };
    if (prof === 'librarian' && t.want.type === IT_ENCH_BOOK) {
      // 官方：附魔种类与等级随机（普通附魔池，不含宝藏级）；价格随等级
      const offers = rollOffers(IT_BOOK, 15, rng);
      const e = offers[1]?.enchants[0] || offers[0]?.enchants[0];
      if (e) {
        copy.book = { enchId: e.id, level: e.level };
        copy.give = { type: IT_EMERALD, count: enchantedBookPrice(e.level, rng()) };
      }
    }
    return copy;
  });
}

/* ============================================================
   物品栏注入式交易（纯函数；不改入参，返回新槽位数组）
============================================================ */
export type Inv = ReadonlyArray<ItemStack | null>;

export function countItem(inv: Inv, type: number): number {
  let n = 0;
  for (const s of inv) if (s && s.type === type) n += s.count;
  return n;
}

/** 该交易在给定物品栏下是否可执行（材料足够；产出会叠加进现有堆或占用空格）。 */
export function canTrade(inv: Inv, trade: Trade, usesLeft = trade.maxUses): boolean {
  if (usesLeft <= 0) return false;
  if (countItem(inv, trade.give.type) < trade.give.count) return false;
  if (trade.give2 && countItem(inv, trade.give2.type) < trade.give2.count) return false;
  return true;
}

export interface TradeResult {
  slots: Array<ItemStack | null>;
  removed: TradeStack[];
  added: TradeStack;
}

/** 执行交易：扣材料、加产物（产物带附魔书时写 ench）。返回新槽位数组与变更清单。 */
export function executeTrade(inv: Inv, trade: Trade): TradeResult | null {
  if (!canTrade(inv, trade)) return null;
  const out: Array<ItemStack | null> = inv.map(s => {
    if (!s) return null;
    const copy: ItemStack = { ...s };
    if (s.ench) copy.ench = s.ench.slice();
    return copy;
  });
  const removed: TradeStack[] = [];
  const take = (type: number, count: number) => {
    let left = count;
    for (let i = 0; i < out.length && left > 0; i++) {
      const s = out[i];
      if (!s || s.type !== type) continue;
      const used = Math.min(left, s.count);
      s.count -= used; left -= used;
      if (s.count <= 0) out[i] = null;
    }
    removed.push({ type, count });
  };
  take(trade.give.type, trade.give.count);
  if (trade.give2) take(trade.give2.type, trade.give2.count);
  // 产物入包：先叠现有同类可堆叠堆（附魔书 maxStack 1，不会叠），否则找空格
  const maxStack = maxStackFor(trade.want.type);
  let left = trade.want.count;
  for (let i = 0; i < out.length && left > 0; i++) {
    const s = out[i];
    if (!s || s.type !== trade.want.type || !s.ench) continue;
    const room = maxStack - s.count;
    if (room <= 0) continue;
    const put = Math.min(room, left);
    s.count += put; left -= put;
  }
  for (let i = 0; i < out.length && left > 0; i++) {
    if (out[i]) continue;
    const put = Math.min(maxStack, left);
    const stack: ItemStack = { type: trade.want.type, count: put };
    if (trade.book) stack.ench = [trade.book.enchId, trade.book.level];
    out[i] = stack; left -= put;
  }
  if (left > 0) return null; // 物品栏已满：整笔交易作废（不扣材料）
  return { slots: out, removed, added: { type: trade.want.type, count: trade.want.count } };
}

/* ============================================================
   面板（#tradePanel；行样式复用 .craftRow）
============================================================ */
const panel = document.getElementById('tradePanel') as HTMLElement | null;
const listEl = document.getElementById('tradeList') as HTMLElement | null;
const titleEl = document.getElementById('tradeTitleEl') as HTMLElement | null;
const infoEl = document.getElementById('tradeVillagerInfo') as HTMLElement | null;
const hintEl = document.getElementById('tradeHintEl') as HTMLElement | null;

export let tradingOpen = false;
let curSeed = 0;
let curProfession: Profession = 'farmer';
let curTrades: Trade[] = [];
/** 会话内剩余次数（key = seed:tradeIndex）。官方每日补货，这里不落档、重载恢复满额。 */
const usesLeft = new Map<string, number>();

function usesKey(i: number): string { return curSeed + ':' + i; }
function getUses(i: number): number {
  const k = usesKey(i);
  if (!usesLeft.has(k)) usesLeft.set(k, curTrades[i]?.maxUses ?? 0);
  return usesLeft.get(k) ?? 0;
}

function stackLabel(s: TradeStack): string {
  return `${s.count} × ${nameOf(s.type)}`;
}

function makeRow(i: number): { row: HTMLElement; icon: HTMLCanvasElement; text: HTMLElement; cost: HTMLElement } {
  const row = document.createElement('div');
  row.className = 'craftRow';
  row.setAttribute('role', 'button');
  row.tabIndex = 0;
  const icon = document.createElement('canvas');
  icon.width = 36; icon.height = 36;
  const text = document.createElement('span');
  text.className = 'cName';
  const cost = document.createElement('span');
  cost.className = 'cCost';
  row.appendChild(icon); row.appendChild(text); row.appendChild(cost);
  row.addEventListener('click', () => doTrade(i));
  row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); doTrade(i); } });
  listEl?.appendChild(row);
  return { row, icon, text, cost };
}
const rowCache: Array<{ row: HTMLElement; icon: HTMLCanvasElement; text: HTMLElement; cost: HTMLElement }> = [];

function draw() {
  if (!listEl) return;
  while (rowCache.length < curTrades.length) rowCache.push(makeRow(rowCache.length));
  for (let i = 0; i < rowCache.length; i++) {
    const r = rowCache[i];
    const t = curTrades[i];
    if (!t) { r.row.style.display = 'none'; continue; }
    r.row.style.display = 'flex';
    const g = r.icon.getContext('2d');
    if (g) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, 36, 36);
      g.imageSmoothingEnabled = false;
      g.drawImage(iconFor(t.want.type), 0, 0); // 图标取产物（一眼看清能换到什么）
    }
    const left = getUses(i);
    const label = t.kind === 'buy' ? T('tradeBuy') : T('tradeSell');
    const bookTxt = t.book ? ` · 附魔 ${t.book.level} 级` : '';
    r.text.textContent = `${label} · ${stackLabel(t.want)}${bookTxt}`;
    r.cost.textContent = `${stackLabel(t.give)}${t.give2 ? ' + ' + stackLabel(t.give2) : ''} · ${T('tradeStock').replace('{0}', String(left))}`;
    const ok = canTrade(slots, t, left);
    r.row.classList.toggle('no', !ok);
  }
  if (titleEl) titleEl.textContent = T('tradeTitle');
  if (hintEl) hintEl.textContent = T('tradeHint');
  if (infoEl) {
    const profName = PROFESSION_NAMES[curProfession];
    const em = countItem(slots, IT_EMERALD);
    infoEl.textContent = `${T('tradeVillager')}：${profName} · 绿宝石 ${em}`;
  }
}

function doTrade(i: number) {
  const t = curTrades[i];
  if (!t) return;
  const left = getUses(i);
  if (left <= 0) { showToast(T('tradeNoItems')); return; }
  if (countItem(slots, t.give.type) < t.give.count
    || (t.give2 && countItem(slots, t.give2.type) < t.give2.count)) {
    showToast(t.give.type === IT_EMERALD || t.give2?.type === IT_EMERALD ? T('tradeNoEmeralds') : T('tradeNoItems'));
    return;
  }
  const res = executeTrade(slots, t);
  if (!res) { showToast(T('tradeNoItems')); return; }
  for (let k = 0; k < res.slots.length; k++) slots[k] = res.slots[k];
  usesLeft.set(usesKey(i), left - 1);
  markSaveDirty();
  updateHotbar(); updateHeld();
  playNoise(0.16, 'bandpass', 760, 0.08, 1.2, 260);
  showToast(T('tradeDone'));
  draw();
}

/** 右键村民打开交易面板。seed 由实体按出生锚点推导（见 entities.villagerTradeSeed）。 */
export function openTrading(seed: number) {
  if (tradingOpen || !panel) return;
  curSeed = seed | 0;
  curProfession = professionOf(curSeed);
  curTrades = pickTrades(curSeed);
  tradingOpen = true;
  panel.classList.add('open');
  releaseGameInput(false);
  _setMouseL(false); _setMouseR(false);
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock();
  draw();
}

export function closeTrading() {
  if (!tradingOpen) return;
  tradingOpen = false;
  panel?.classList.remove('open');
  curTrades = [];
  draw();
}

/* ============================================================
   测试钩子（autotest / 契约共用）
============================================================ */
export function tradingState() {
  return {
    open: tradingOpen,
    seed: curSeed,
    profession: curProfession,
    trades: curTrades.map((t, i) => ({
      kind: t.kind,
      give: { ...t.give },
      give2: t.give2 ? { ...t.give2 } : null,
      want: { ...t.want },
      usesLeft: getUses(i),
      book: t.book ? { ...t.book } : null,
      can: canTrade(slots, t, getUses(i)),
    })),
  };
}
/** 测试：直接按种子打开（不依赖世界里真的站着村民）。 */
export function tradingOpenForTest(seed: number) { closeTrading(); openTrading(seed); }
/** 测试：执行第 i 条交易（等价点击）。 */
export function tradingExecute(i: number) { doTrade(i); }
export const tradingClose = closeTrading;
/** 测试：清空会话内的次数记录（隔离用例）。 */
export function resetTrading(): void { usesLeft.clear(); }
