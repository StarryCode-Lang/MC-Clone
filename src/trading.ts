/* 我的世界 — 网页版
 * 村民交易——面板 UI。交易规则（交易表/价格/掷骰/成交纯函数）在 trading_rules.ts，
 * 本文件经 re-export 保持既有导入路径（'./trading'）不变（契约与 interaction 均从 './trading' 导入）。
 */
import {
  BED, BOOKSHELF, CANDLE, GLASS, IT_APPLE, IT_BEETROOT, IT_BOOK, IT_BONE_MEAL, IT_BREAD, IT_CAKE, IT_CARROT, IT_DYE_BLACK,
  IT_DYE_BLUE, IT_DYE_BROWN, IT_DYE_CYAN, IT_DYE_GRAY, IT_DYE_GREEN, IT_DYE_LIGHT_BLUE, IT_DYE_LIGHT_GRAY, IT_DYE_LIME,
  IT_DYE_MAGENTA, IT_DYE_ORANGE, IT_DYE_PINK, IT_DYE_PURPLE, IT_DYE_RED, IT_DYE_YELLOW, IT_EMERALD, IT_ENCH_BOOK,
  IT_GOLDEN_CARROT, IT_EXPLORER_MAP, IT_MELON_SLICE, IT_PAPER, IT_POTATO, IT_PUMPKIN_PIE, IT_RABBIT_RAW, IT_SHEARS, IT_WHEAT, MELON, PUMPKIN, STONE, IT_COMPASS, IT_CLOCK,
  IT_CHICKEN_RAW, IT_COAL, IT_FLESH, IT_GLASS_BOTTLE, IT_PORK_RAW, IT_REDSTONE, STONE_BRICKS, COBBLE,
  WOOL_BLACK, WOOL_BROWN, WOOL_GRAY, WOOL_WHITE, maxStackFor, nameOf,
} from './blocks';
import { T, dayCount, lang } from './config';
import { slots, updateHeld, updateHotbar } from './inventory';
import { _setMouseL, _setMouseR, releaseGameInput } from './input';
import { keys } from './player';
import { markSaveDirty } from './savedata';
import { closePanelAndResume, closePanelsInGroup, markPanelOpen, registerPanel } from './ui/panels';
import { iconFor, showToast } from './creative';
import { playNoise } from './audio';
import { rollOffers } from './enchants';
import { addXp } from './experience';
import type { ItemStack } from './types';

// —— 解耦：规则域符号显式导入（面板本地引用）+ 全量 re-export ——
import { tradePrice, tradeRng, professionOf, pickTrades, countItem, canTrade, executeTrade,
  levelForXp, xpToNextLevel, enchantedBookPrice, TRADE_LEVELS, MAX_TRADE_LEVEL, PROFESSIONS, PROFESSION_NAMES, PROFESSION_NAMES_EN, pickWanderTrades,
  NOVICE_TRADES, APPRENTICE_TRADES, JOURNEYMAN_TRADES, EXPERT_TRADES, MASTER_TRADES, TIERED_TRADES, PRICE_MULTIPLIER,
  asProfession, type Trade, type TradeStack, type Profession, type Inv, type TradeResult } from './trading_rules';
export * from './trading_rules';
import { addGossip, reputationOf } from './gossip';

const panel = document.getElementById('tradePanel') as HTMLElement | null;
const listEl = document.getElementById('tradeList') as HTMLElement | null;
const titleEl = document.getElementById('tradeTitleEl') as HTMLElement | null;
const infoEl = document.getElementById('tradeVillagerInfo') as HTMLElement | null;
const hintEl = document.getElementById('tradeHintEl') as HTMLElement | null;

export let tradingOpen = false;
let curSeed = 0;
let curProfession: Profession = 'farmer';
let curTrades: Trade[] = [];
let curWander = false; // R14-B 当前面板是否为流浪商人
let curLevel = 0;
/** 会话内剩余次数（key = seed:tradeIndex）。官方每日补货，这里按世界日补满、不落档。 */
const usesLeft = new Map<string, number>();
/** 村民经验（key = 交易种子；随存档 tradeXp 持久化，等级由经验反解）。 */
const villagerXp = new Map<number, number>();
/** 需求（价格浮动）：key = seed:tradeIndex。成交 +1、每日补货减半（官方公式的简化，边界见 alignment）。 */
const demandMap = new Map<string, number>();
/** 上次补货的世界日（-1 = 尚未同步）。 */
let restockDay = -1;

/** 世界日推进 → 全部交易次数补满（官方每天在工作站补货 2 次，本项目按日一次补满，见边界）。 */
function syncRestock() {
  if (restockDay === dayCount) return;
  restockDay = dayCount;
  usesLeft.clear();
  // 需求衰减：补货后价格回落（官方在补货时按成交次数重算，本项目取「减半」近似）
  for (const [k, d] of demandMap) demandMap.set(k, Math.floor(d * 0.5));
}

export function villagerXpOf(seed: number): number {
  return villagerXp.get(seed | 0) ?? 0;
}
/** 累加村民经验，返回升了几级（0 = 未升级）。 */
export function addVillagerXp(seed: number, xp: number): number {
  const k = seed | 0;
  const before = levelForXp(villagerXpOf(k));
  const next = Math.min(1e6, Math.max(0, villagerXpOf(k) + Math.max(0, Math.floor(xp))));
  villagerXp.set(k, next);
  return levelForXp(next) - before;
}
/** 测试/读档：直接设经验。 */
export function setVillagerXp(seed: number, xp: number): void {
  villagerXp.set(seed | 0, Math.min(1e6, Math.max(0, Math.floor(xp))));
}
export function resetVillagerXp(): void { villagerXp.clear(); }

/** 存档序列化（空表 → undefined，落档省略字段）。 */
export function serializeTradeXp(): [number, number][] | undefined {
  const rows: [number, number][] = [];
  for (const [seed, xp] of villagerXp) if (xp > 0 && rows.length < 256) rows.push([seed, xp]);
  return rows.length ? rows : undefined;
}
/** 存档恢复（容错：只接受 [seed, xp] 二元组，xp 0..1e6）。 */
export function restoreTradeXp(arr: unknown): void {
  villagerXp.clear();
  if (!Array.isArray(arr)) return;
  for (const e of arr) {
    if (!Array.isArray(e) || e.length !== 2) continue;
    const seed = Number(e[0]), xp = Number(e[1]);
    if (!Number.isFinite(seed) || !Number.isFinite(xp) || xp <= 0) continue;
    if (villagerXp.size >= 256) break;
    villagerXp.set(seed | 0, Math.min(1e6, Math.floor(xp)));
  }
}
globalThis.__tradeXpSerializer = serializeTradeXp;
globalThis.__tradeXpRestorer = restoreTradeXp;

/* —— R9-G D269 交易状态落档：uses（当日剩余次数）+ demand（需求浮动）+ 补货日 ——
 * 官方：需求跨存档持久；补货每日 2 次——同日重进也应保留已用次数。
 * 键形 'seed:index'（与 usesKey 一致），旧档无该字段 → 全部按满次数 + 零需求。 */
export interface TradeStateSave { day: number; uses: Array<[string, number]>; demand: Array<[string, number]>; }
export function serializeTradeState(): TradeStateSave | undefined {
  if (usesLeft.size === 0 && demandMap.size === 0 && restockDay < 0) return undefined;
  const uses: Array<[string, number]> = [];
  for (const [k, v] of usesLeft) if (uses.length < 512) uses.push([k, v]);
  const demand: Array<[string, number]> = [];
  for (const [k, v] of demandMap) if (v > 0 && demand.length < 512) demand.push([k, Math.min(64, v)]);
  return { day: restockDay, uses, demand };
}
export function restoreTradeState(obj: unknown): void {
  usesLeft.clear();
  demandMap.clear();
  if (!obj || typeof obj !== 'object') { restockDay = -1; return; }
  const x = obj as { day?: unknown; uses?: unknown; demand?: unknown };
  restockDay = Number.isFinite(x.day) && (x.day as number) >= 0 ? Math.floor(x.day as number) : -1;
  const rowOk = (row: unknown): row is [string, number] => Array.isArray(row) && row.length === 2
    && typeof row[0] === 'string' && /^-?\d+:\d+$/.test(row[0])
    && Number.isInteger(row[1]) && (row[1] as number) >= 0 && (row[1] as number) <= 64;
  for (const row of (Array.isArray(x.uses) ? x.uses : [])) {
    if (!rowOk(row) || usesLeft.size >= 512) break;
    usesLeft.set(row[0], row[1]);
  }
  for (const row of (Array.isArray(x.demand) ? x.demand : [])) {
    if (!rowOk(row) || demandMap.size >= 512) break;
    demandMap.set(row[0], row[1]);
  }
}
globalThis.__tradeStateSerializer = serializeTradeState;
globalThis.__tradeStateRestorer = restoreTradeState;

function usesKey(i: number): string { return curSeed + ':' + i; }
function getUses(i: number): number {
  const k = usesKey(i);
  if (!usesLeft.has(k)) usesLeft.set(k, curTrades[i]?.maxUses ?? 0);
  return usesLeft.get(k) ?? 0;
}
/** 当前需求值（0 = 原价）。 */
function getDemand(i: number): number { return demandMap.get(usesKey(i)) ?? 0; }
/** 应用价格浮动的交易副本（官方：只作用于第一件付出物品；乘数取条目 mult，声望取 gossip）。
 *  `reputation` 缺省 = 当前村民的声望（第18波）。 */
export function pricedTrade(t: Trade, demand: number, reputation = reputationOf(curSeed)): Trade {
  const copy: Trade = { ...t, give: { ...t.give, count: tradePrice(t.give.count, demand, undefined, t.mult ?? PRICE_MULTIPLIER, reputation) } };
  if (t.give2) copy.give2 = { ...t.give2 };
  return copy;
}
function pricedAt(i: number): Trade {
  const t = curTrades[i];
  return pricedTrade(t, getDemand(i));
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
  syncRestock();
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
    const locked = t.level > curLevel;
    const pt = pricedAt(i); // 价格浮动后的付出（只影响第一件）
    const label = t.kind === 'buy' ? T('tradeBuy') : T('tradeSell');
    const bookTxt = t.book ? ' · ' + T('tradeEnchLevel').replace('{0}', String(t.book.level))
      : t.outEnch ? ' · ' + T('tradeEnchLevel').replace('{0}', String(t.outEnch.level)) : '';
    const lvTxt = t.level > 0 ? `【${levelName(t.level)}】` : '';
    r.text.textContent = locked
      ? `${lvTxt}${label} · ${stackLabel(t.want)}${bookTxt} · ${T('tradeNeedLevel').replace('{0}', levelName(t.level))}`
      : `${lvTxt}${label} · ${stackLabel(t.want)}${bookTxt}`;
    const surge = pt.give.count > t.give.count ? ` ↑${pt.give.count - t.give.count}` : '';
    r.cost.textContent = locked ? '—'
      : `${stackLabel(pt.give)}${surge}${pt.give2 ? ' + ' + stackLabel(pt.give2) : ''} · ${T('tradeStock').replace('{0}', String(left))}`;
    const ok = !locked && canTrade(slots, pt, left);
    r.row.classList.toggle('no', !ok);
  }
  if (titleEl) titleEl.textContent = T('tradeTitle');
  if (hintEl) hintEl.textContent = T('tradeHint');
  if (infoEl) {
    // 英文模式走官方英文职业名；旧版这里直接取中文表，会显示「Villager · 农民」的中英混排。
    const profName = curWander ? (lang === 'en' ? 'Wandering Trader' : '流浪商人')
      : (lang === 'en' ? PROFESSION_NAMES_EN[curProfession] : PROFESSION_NAMES[curProfession]); // R14-B
    const em = countItem(slots, IT_EMERALD);
    const xp = villagerXpOf(curSeed);
    const nextTxt = curWander || curLevel >= TRADE_LEVELS.length - 1 ? '' : ' · ' + T('tradeNextLevelXp').replace('{0}', String(xpToNextLevel(xp)));
    infoEl.textContent = `${T('tradeVillager')}：${profName}${curWander ? '' : ` · ${levelName(curLevel)}（${xp} XP）${nextTxt}`} · ${T('tradeEmeraldCount').replace('{0}', String(em))}`;
  }
}

function doTrade(i: number) {
  const t = curTrades[i];
  if (!t) return;
  if (t.level > curLevel) { showToast(T('tradeVillagerNeedLevel').replace('{0}', levelName(t.level))); return; }
  const left = getUses(i);
  if (left <= 0) { showToast(T('tradeNoItems')); return; }
  const pt = pricedAt(i); // 需求驱动的价格：付出数量按 demand 上浮
  if (countItem(slots, pt.give.type) < pt.give.count
    || (pt.give2 && countItem(slots, pt.give2.type) < pt.give2.count)) {
    showToast(pt.give.type === IT_EMERALD || pt.give2?.type === IT_EMERALD ? T('tradeNoEmeralds') : T('tradeNoItems'));
    return;
  }
  const res = executeTrade(slots, pt);
  if (!res) { showToast(T('tradeNoItems')); return; }
  for (let k = 0; k < res.slots.length; k++) slots[k] = res.slots[k];
  usesLeft.set(usesKey(i), left - 1);
  // 需求累积：本次成交让该条交易更贵（补货时减半回落）
  demandMap.set(usesKey(i), Math.min(64, getDemand(i) + 1));
  addGossip(curSeed, 'trading', 1); // 第18波：成交 +4 trading 声望（官方 Gossip）
  const ups = addVillagerXp(curSeed, t.xp);
  curLevel = levelForXp(villagerXpOf(curSeed));
  // 官方 Trading：每次交易给玩家 3–6 点经验，村民升级时额外 +5
  addXp(3 + Math.floor(Math.random() * 4) + (ups > 0 ? 5 : 0));
  markSaveDirty();
  updateHotbar(); updateHeld();
  playNoise(0.16, 'bandpass', 760, 0.08, 1.2, 260);
  if (ups > 0) {
    showToast(`村民升级：${TRADE_LEVELS[curLevel].zh}`);
    playNoise(0.22, 'bandpass', 980, 0.06, 1.6, 420);
  } else {
    showToast(T('tradeDone'));
  }
  draw();
}

/** 右键村民打开交易面板。seed 由实体按出生锚点推导（见 entities.villagerTradeSeed）。
 *  `prof` 由工作站认领提供（第18波 POI 决定职业）；缺省按 tradeSeed 推导。 */
/** 村民等级名（中文 / 英文；此前只写死中文，切英文后仍是中文）。 */
function levelName(i: number): string {
  const lv = TRADE_LEVELS[i];
  if (!lv) return '';
  return lang === 'en' ? lv.en : lv.zh;
}

export function openTrading(seed: number, wander = false, prof?: Profession | null) {
  if (tradingOpen || !panel) return;
  closePanelsInGroup('panel', 'tradePanel'); // 同组面板互斥
  syncRestock();
  curSeed = seed | 0;
  curProfession = asProfession(prof) ?? professionOf(curSeed);
  curLevel = levelForXp(villagerXpOf(curSeed));
  curTrades = wander ? pickWanderTrades(curSeed) : pickTrades(curSeed, 4, curProfession); // R14-B 流浪商人走独立交易池
  curWander = wander;
  tradingOpen = true;
  markPanelOpen('tradePanel');
  panel.classList.add('open');
  releaseGameInput(false);
  _setMouseL(false); _setMouseR(false);
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock();
  draw();
}

export function closeTrading(backToPause = false) {
  if (!tradingOpen) return;
  tradingOpen = false;
  panel?.classList.remove('open');
  curTrades = [];
  draw();
  // 此前关闭交易面板不恢复游戏输入（指针锁没了、面板也没了 → 卡住）
  closePanelAndResume({ backToPause });
}

/* —— 面板注册表：E / Esc 与触屏「返回游戏」统一关闭 —— */
registerPanel({ id: 'tradePanel', isOpen: () => tradingOpen, close: () => closeTrading(), group: 'panel' });

/* ============================================================
   测试钩子（autotest / 契约共用）
============================================================ */
export function tradingState() {
  return {
    open: tradingOpen,
    seed: curSeed,
    profession: curProfession,
    level: curLevel,
    xp: villagerXpOf(curSeed),
    reputation: reputationOf(curSeed),
    xpToNext: xpToNextLevel(villagerXpOf(curSeed)),
    trades: curTrades.map((t, i) => {
      const pt = pricedAt(i);
      return {
        kind: t.kind,
        level: t.level,
        locked: t.level > curLevel,
        xp: t.xp,
        mult: t.mult ?? 0.05,
        give: { ...pt.give },
        baseGive: { ...t.give },
        demand: getDemand(i),
        give2: pt.give2 ? { ...pt.give2 } : null,
        want: { ...t.want },
        usesLeft: getUses(i),
        book: t.book ? { ...t.book } : null,
        outEnch: pt.outEnch ? { ...pt.outEnch } : null,
        can: t.level <= curLevel && canTrade(slots, pt, getUses(i)),
      };
    }),
  };
}
/** 测试：直接按种子打开（不依赖世界里真的站着村民）。 */
export function tradingOpenForTest(seed: number) { closeTrading(); openTrading(seed); }
/** 测试：执行第 i 条交易（等价点击）。 */
export function tradingExecute(i: number) { doTrade(i); }
/** 测试：清空会话内的次数与需求记录及补货日（隔离用例；村民经验不在此清理）。 */
export function resetTrading(): void { usesLeft.clear(); demandMap.clear(); restockDay = -1; }
/** 测试：当日补货检查（等价于 draw 内的 syncRestock）。 */
export function tradingRestockCheck(): void { syncRestock(); }
