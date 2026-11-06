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
 * D61：学徒级 + 村民经验/等级（0/10/70/150/250）+ 每日补货 + tradeXp 存档字段。
 * D62：老手/专家/大师三档（每级 ≤2 条）+ 需求驱动的价格浮动（price multiplier 0.05）+ 成交给玩家 3–6 点经验。
 *
 * 简化（文档化，与原版的已知差异）：
 *   - 无工作站方块 → 职业在生成时按确定性种子分配（官方由工作站决定）；
 *   - 需求只按「成交次数 +1、每日补货减半」近似（官方公式含 -2×库存初值与声望项，本项目无声望）；
 *   - 使用次数与需求只在会话内记录，重载后恢复满额（官方每日补货 2 次，本项目按世界日补满一次）；
 *   - 交易表只收录本项目注册表已有的物品（灯笼/地毯/旗帜/画/曲奇/迷之炖菜/墨囊/指南针/时钟等未收录）。
 *
 * 职业与交易表的确定性：村民的 `tradeSeed` 由**出生锚点（home）坐标**推导（home 随存档持久化），
 * 因此同一村民读档后职业与交易表完全一致，不需要新增存档字段。
 */
import {
  BED, BOOKSHELF, CANDLE, GLASS, IT_APPLE, IT_BEETROOT, IT_BOOK, IT_BONE_MEAL, IT_BREAD, IT_CAKE, IT_CARROT, IT_DYE_BLACK,
  IT_DYE_BLUE, IT_DYE_BROWN, IT_DYE_CYAN, IT_DYE_GRAY, IT_DYE_GREEN, IT_DYE_LIGHT_BLUE, IT_DYE_LIGHT_GRAY, IT_DYE_LIME,
  IT_DYE_MAGENTA, IT_DYE_ORANGE, IT_DYE_PINK, IT_DYE_PURPLE, IT_DYE_RED, IT_DYE_YELLOW, IT_EMERALD, IT_ENCH_BOOK,
  IT_GOLDEN_CARROT, IT_EXPLORER_MAP, IT_MELON_SLICE, IT_PAPER, IT_POTATO, IT_PUMPKIN_PIE, IT_RABBIT_RAW, IT_SHEARS, IT_WHEAT, MELON, PUMPKIN, STONE, IT_COMPASS, IT_CLOCK,
  IT_CHICKEN_RAW, IT_COAL, IT_FLESH, IT_GLASS_BOTTLE, IT_PORK_RAW, IT_REDSTONE, STONE_BRICKS, COBBLE,
  WOOL_BLACK, WOOL_BROWN, WOOL_GRAY, WOOL_WHITE, maxStackFor, nameOf,
} from './blocks';
import { T, dayCount } from './config';
import { slots, updateHeld, updateHotbar } from './inventory';
import { _setMouseL, _setMouseR, releaseGameInput } from './input';
import { keys } from './player';
import { markSaveDirty } from './savedata';
import { iconFor, showToast } from './creative';
import { playNoise } from './audio';
import { rollOffers } from './enchants';
import { addXp } from './experience';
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
  /** 解锁该交易所需的村民等级（0 新手 / 1 学徒 / 2 老手 / 3 专家 / 4 大师，官方 Trading） */
  level: number;
  /** 村民经验（官方每个等级表的 Villager experience 列；每成交一次加一次） */
  xp: number;
  /** 附魔书交易：产物带 1 条随机附魔（打开面板时按种子掷定，价格随等级） */
  book?: { enchId: number; level: number };
}

/* ---- 村民等级（官方 Trading：Novice 0 / Apprentice 10 / Journeyman 70 / Expert 150 / Master 250）----
 * 每个等级解锁「最多 2 条」新交易（官方：pool 多于 2 条时随机抽 2 条）。
 * 本项目实现新手级（全部条目直接开放，见边界）与学徒级（从池中确定性抽 2 条）；老手及以上未实现。 */
export const TRADE_LEVELS = [
  { key: 'novice', zh: '新手', xp: 0 },
  { key: 'apprentice', zh: '学徒', xp: 10 },
  { key: 'journeyman', zh: '老手', xp: 70 },
  { key: 'expert', zh: '专家', xp: 150 },
  { key: 'master', zh: '大师', xp: 250 },
] as const;
export const MAX_TRADE_LEVEL = 4; // 已实装的最高等级（大师）；五个等级全部开放

/** 经验 → 村民等级（0..4）。 */
export function levelForXp(xp: number): number {
  let lv = 0;
  for (let i = 0; i < TRADE_LEVELS.length; i++) if (xp >= TRADE_LEVELS[i].xp) lv = i;
  return lv;
}
/** 升到下一级还需要的经验（满级返回 0）。 */
export function xpToNextLevel(xp: number): number {
  const lv = levelForXp(xp);
  if (lv >= TRADE_LEVELS.length - 1) return 0;
  return Math.max(0, TRADE_LEVELS[lv + 1].xp - xp);
}

export const PROFESSIONS = ['farmer', 'librarian', 'shepherd', 'cartographer', 'butcher', 'cleric', 'mason'] as const;
export type Profession = typeof PROFESSIONS[number];
export const PROFESSION_NAMES: Record<Profession, string> = {
  farmer: '农民', librarian: '图书管理员', shepherd: '牧羊人', cartographer: '制图师',
  butcher: '屠夫', cleric: '牧师', mason: '石匠',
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
    { give: { type: IT_WHEAT, count: 20 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_POTATO, count: 26 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_CARROT, count: 22 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_BEETROOT, count: 15 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_BREAD, count: 6 }, maxUses: 16, kind: 'buy', level: 0, xp: 1 },
  ],
  librarian: [
    { give: { type: IT_PAPER, count: 24 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_EMERALD, count: 9 }, want: { type: BOOKSHELF, count: 1 }, maxUses: 12, kind: 'buy', level: 0, xp: 1 },
    // 附魔书：绿宝石价格随附魔等级（2+3L，上限 64）+ 书×1；具体附魔在 pickTrades 里掷定
    { give: { type: IT_EMERALD, count: 5 }, give2: { type: IT_BOOK, count: 1 },
      want: { type: IT_ENCH_BOOK, count: 1 }, maxUses: 12, kind: 'buy', level: 0, xp: 1 },
  ],
  shepherd: [
    { give: { type: WOOL_WHITE, count: 18 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: WOOL_BROWN, count: 18 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: WOOL_BLACK, count: 18 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: WOOL_GRAY, count: 18 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_EMERALD, count: 22 }, want: { type: IT_SHEARS, count: 1 }, maxUses: 12, kind: 'buy', level: 0, xp: 1 },
  ],
  cartographer: [
    { give: { type: IT_PAPER, count: 24 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_EMERALD, count: 9 }, give2: { type: IT_PAPER, count: 4 },
      want: { type: IT_EXPLORER_MAP, count: 1 }, maxUses: 12, kind: 'buy', level: 0, xp: 5 },
  ],
  // —— D137 村民职业补全（官方 Novice 行；本项目物品集近似）——
  butcher: [
    { give: { type: IT_PORK_RAW, count: 14 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_CHICKEN_RAW, count: 14 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_BREAD, count: 4 }, maxUses: 16, kind: 'buy', level: 0, xp: 1 },
  ],
  cleric: [
    { give: { type: IT_FLESH, count: 32 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_REDSTONE, count: 2 }, maxUses: 12, kind: 'buy', level: 0, xp: 1 },
    { give: { type: IT_EMERALD, count: 4 }, want: { type: IT_GLASS_BOTTLE, count: 1 }, maxUses: 12, kind: 'buy', level: 0, xp: 1 },
  ],
  mason: [
    { give: { type: COBBLE, count: 20 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: STONE_BRICKS, count: 4 }, maxUses: 16, kind: 'buy', level: 0, xp: 1 },
  ],
};

/* 学徒级（Apprentice）交易表 —— wiki Farmer / Librarian / Shepherd 词条的 Apprentice 行。
 * 只收录本项目注册表已有的物品：农民 6 南瓜→绿宝石、绿宝石→4 南瓜派、绿宝石→4 苹果；
 * 图书管理员 4 书→绿宝石、绿宝石+书→附魔书（官方另有灯笼，本项目无灯笼物品 → 未收录）；
 * 牧羊人 12 染料（白/灰/黑/淡蓝/黄绿）→绿宝石、绿宝石→任意色羊毛（本项目取白色）。
 * 官方该级的「4 任意色地毯」因无地毯方块未收录。 */
export const APPRENTICE_TRADES: Record<Profession, Trade[]> = {
  cartographer: [],
  // D159 官方 Apprentice 行近似（本项目物品集）：屠夫=兔肉/煤、牧师=金锭→绿宝石、石匠=石头系
  butcher: [
    { give: { type: IT_RABBIT_RAW, count: 4 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 12, kind: 'sell', level: 1, xp: 10 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_COAL, count: 15 }, maxUses: 12, kind: 'buy', level: 1, xp: 5 },
  ],
  cleric: [
    { give: { type: IT_EMERALD, count: 4 }, want: { type: IT_REDSTONE, count: 1 }, maxUses: 12, kind: 'buy', level: 1, xp: 5 },
  ],
  mason: [
    { give: { type: STONE, count: 20 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 12, kind: 'sell', level: 1, xp: 10 },
  ],
  farmer: [
    { give: { type: PUMPKIN, count: 6 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 12, kind: 'sell', level: 1, xp: 10 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_PUMPKIN_PIE, count: 4 }, maxUses: 12, kind: 'buy', level: 1, xp: 5 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_APPLE, count: 4 }, maxUses: 16, kind: 'buy', level: 1, xp: 5 },
  ],
  librarian: [
    { give: { type: IT_BOOK, count: 4 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 12, kind: 'sell', level: 1, xp: 10 },
    { give: { type: IT_EMERALD, count: 5 }, give2: { type: IT_BOOK, count: 1 },
      want: { type: IT_ENCH_BOOK, count: 1 }, maxUses: 12, kind: 'buy', level: 1, xp: 5 },
  ],
  shepherd: [
    { give: { type: IT_BONE_MEAL, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 1, xp: 10 },
    { give: { type: IT_DYE_GRAY, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 1, xp: 10 },
    { give: { type: IT_DYE_BLACK, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 1, xp: 10 },
    { give: { type: IT_DYE_LIGHT_BLUE, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 1, xp: 10 },
    { give: { type: IT_DYE_LIME, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 1, xp: 10 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: WOOL_WHITE, count: 1 }, maxUses: 16, kind: 'buy', level: 1, xp: 5 },
  ],
};

/** 老手级（Journeyman，村民 XP ≥ 70）—— wiki Farmer / Librarian / Shepherd 的 Journeyman 行。
 *  只收录注册表已有物品：农民 4 西瓜→绿宝石、绿宝石→床（牧羊人）；图书管理员 绿宝石→4 玻璃 + 附魔书。
 *  未收录：曲奇（农民）、墨囊（图书管理员）—— 本项目没有对应物品。 */
export const JOURNEYMAN_TRADES: Record<Profession, Trade[]> = {
  cartographer: [],
  butcher: [], cleric: [], mason: [],
  farmer: [
    { give: { type: MELON, count: 4 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 12, kind: 'sell', level: 2, xp: 20 },
  ],
  librarian: [
    { give: { type: IT_EMERALD, count: 1 }, want: { type: GLASS, count: 4 }, maxUses: 12, kind: 'buy', level: 2, xp: 10 },
    { give: { type: IT_EMERALD, count: 5 }, give2: { type: IT_BOOK, count: 1 },
      want: { type: IT_ENCH_BOOK, count: 1 }, maxUses: 12, kind: 'buy', level: 2, xp: 10 },
  ],
  shepherd: [
    { give: { type: IT_DYE_YELLOW, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 2, xp: 20 },
    { give: { type: IT_DYE_LIGHT_GRAY, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 2, xp: 20 },
    { give: { type: IT_DYE_ORANGE, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 2, xp: 20 },
    { give: { type: IT_DYE_RED, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 2, xp: 20 },
    { give: { type: IT_DYE_PINK, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 2, xp: 20 },
    { give: { type: IT_EMERALD, count: 3 }, want: { type: BED, count: 1 }, maxUses: 12, kind: 'buy', level: 2, xp: 10 },
  ],
};

/** 专家级（Expert，村民 XP ≥ 150）。未收录：迷之炖菜（农民）、书与笔/指南针/时钟（图书管理员）、旗帜（牧羊人）。 */
export const EXPERT_TRADES: Record<Profession, Trade[]> = {
  cartographer: [],
  butcher: [], cleric: [], mason: [],
  farmer: [
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_CAKE, count: 1 }, maxUses: 12, kind: 'buy', level: 3, xp: 15 },
  ],
  librarian: [
    { give: { type: IT_EMERALD, count: 5 }, give2: { type: IT_BOOK, count: 1 },
      want: { type: IT_ENCH_BOOK, count: 1 }, maxUses: 12, kind: 'buy', level: 3, xp: 15 },
    // D184 官方 Expert 行（wiki Trading 表）：4 绿宝石 → 指南针、5 绿宝石 → 时钟（12 次/15 XP）
    { give: { type: IT_EMERALD, count: 4 }, want: { type: IT_COMPASS, count: 1 }, maxUses: 12, kind: 'buy', level: 3, xp: 15 },
    { give: { type: IT_EMERALD, count: 5 }, want: { type: IT_CLOCK, count: 1 }, maxUses: 12, kind: 'buy', level: 3, xp: 15 },
  ],
  shepherd: [
    { give: { type: IT_DYE_BROWN, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 3, xp: 30 },
    { give: { type: IT_DYE_PURPLE, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 3, xp: 30 },
    { give: { type: IT_DYE_BLUE, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 3, xp: 30 },
    { give: { type: IT_DYE_GREEN, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 3, xp: 30 },
    { give: { type: IT_DYE_MAGENTA, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 3, xp: 30 },
    { give: { type: IT_DYE_CYAN, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 3, xp: 30 },
  ],
};

/** 大师级（Master，村民 XP ≥ 250）。未收录：闪烁的西瓜片（农民，用西瓜片替代）、红/黄蜡烛（图书管理员，
 *  用普通蜡烛替代）、画（牧羊人，无画物品 → 该职业大师级为空，见 alignment 边界）。 */
export const MASTER_TRADES: Record<Profession, Trade[]> = {
  cartographer: [],
  butcher: [], cleric: [], mason: [],
  farmer: [
    { give: { type: IT_EMERALD, count: 3 }, want: { type: IT_GOLDEN_CARROT, count: 3 }, maxUses: 12, kind: 'buy', level: 4, xp: 30 },
    { give: { type: IT_EMERALD, count: 4 }, want: { type: IT_MELON_SLICE, count: 3 }, maxUses: 12, kind: 'buy', level: 4, xp: 30 },
  ],
  librarian: [
    { give: { type: IT_EMERALD, count: 3 }, want: { type: CANDLE, count: 1 }, maxUses: 12, kind: 'buy', level: 4, xp: 30 },
  ],
  shepherd: [],
};

/** 全部等级的交易表（按等级索引，供 pickTrades 与契约测试遍历）。 */
export const TIERED_TRADES: Record<Profession, Trade[][]> = {
  cartographer: [NOVICE_TRADES.cartographer, [], [], [], []],
  butcher: [NOVICE_TRADES.butcher, [], [], [], []],
  cleric: [NOVICE_TRADES.cleric, [], [], [], []],
  mason: [NOVICE_TRADES.mason, [], [], [], []],
  farmer: [NOVICE_TRADES.farmer, APPRENTICE_TRADES.farmer, JOURNEYMAN_TRADES.farmer, EXPERT_TRADES.farmer, MASTER_TRADES.farmer],
  librarian: [NOVICE_TRADES.librarian, APPRENTICE_TRADES.librarian, JOURNEYMAN_TRADES.librarian, EXPERT_TRADES.librarian, MASTER_TRADES.librarian],
  shepherd: [NOVICE_TRADES.shepherd, APPRENTICE_TRADES.shepherd, JOURNEYMAN_TRADES.shepherd, EXPERT_TRADES.shepherd, MASTER_TRADES.shepherd],
};

/** 价格乘数（官方 Trading：每种交易固定 0.05 或 0.2；本项目统一 0.05）。 */
export const PRICE_MULTIPLIER = 0.05;
/** 需求驱动的价格（官方：只作用于第一件付出物品；价格下限 1、上限堆叠上限）。
 *  简化：需求由成交次数累积、每日补货减半（官方公式含 -2×库存初值，见 alignment 边界）。 */
/* —— D178/D181 村庄英雄折扣：面板打开时由 interaction 注入（raid.currentHeroDiscount）。
 * trading 保持零浏览器依赖（契约 node 直跑），因此用注入而不是 import effects。 —— */
let tradeDiscountValue = 0;
export function setTradeDiscount(d: number): void { tradeDiscountValue = Math.max(0, Math.min(0.9, d)); }
export function tradePrice(base: number, demand: number, discount = tradeDiscountValue): number {
  const d = Math.max(0, Math.min(64, Math.floor(demand)));
  const price = Math.floor(base * (1 + PRICE_MULTIPLIER * d) * (1 - discount));
  return Math.max(1, Math.min(maxStackFor(IT_EMERALD), price));
}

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

/** 种子 → 该村民的交易列表（确定性；官方按概率抽若干条，本项目取前 N 条并保证买卖各一条）。
 *  返回值 = 新手级（≤ max 条）+ 学徒级（≤ 2 条）；等级不足的条目由面板按 `level` 锁定。 */
export function pickTrades(seed: number, max = 4): Trade[] {
  const prof = professionOf(seed);
  const table = NOVICE_TRADES[prof];
  const rng = tradeRng(seed ^ 0x9E3779B9);
  // 确定性洗牌（Fisher-Yates，用同一 PRNG）
  const shuffle = <X>(arr: readonly X[]): X[] => {
    const idx = arr.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = idx[i]; idx[i] = idx[j]; idx[j] = tmp;
    }
    return idx.map(i => arr[i]);
  };
  const picked = shuffle(table).slice(0, Math.min(max, table.length))
    .sort((a, b) => table.indexOf(a) - table.indexOf(b));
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
  // 学徒级：官方「每级最多 2 条，池多于 2 条时随机抽 2 条」
  const appr = shuffle(APPRENTICE_TRADES[prof]).slice(0, 2);
  // 老手 / 专家 / 大师（D62）：同一规则，每级最多 2 条；大师级池为空时该级无新交易
  const jm = shuffle(JOURNEYMAN_TRADES[prof]).slice(0, 2);
  const ex = shuffle(EXPERT_TRADES[prof]).slice(0, 2);
  const ms = shuffle(MASTER_TRADES[prof]).slice(0, 2);
  return [...picked, ...appr, ...jm, ...ex, ...ms].map(t => {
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
  // 产物入包：先叠现有同类可堆叠堆（附魔书产物不合并、附魔堆也不合并），否则找空格
  const maxStack = maxStackFor(trade.want.type);
  let left = trade.want.count;
  for (let i = 0; i < out.length && left > 0; i++) {
    const s = out[i];
    // 旧实现写成「只合并到带附魔的堆」，普通物品永远新占一格 → 背包更快塞满（D62 修正）
    if (trade.book || !s || s.type !== trade.want.type || s.ench) continue;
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

function usesKey(i: number): string { return curSeed + ':' + i; }
function getUses(i: number): number {
  const k = usesKey(i);
  if (!usesLeft.has(k)) usesLeft.set(k, curTrades[i]?.maxUses ?? 0);
  return usesLeft.get(k) ?? 0;
}
/** 当前需求值（0 = 原价）。 */
function getDemand(i: number): number { return demandMap.get(usesKey(i)) ?? 0; }
/** 应用价格浮动的交易副本（官方：只作用于第一件付出物品）。 */
export function pricedTrade(t: Trade, demand: number): Trade {
  const copy: Trade = { ...t, give: { ...t.give, count: tradePrice(t.give.count, demand) } };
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
    const bookTxt = t.book ? ` · 附魔 ${t.book.level} 级` : '';
    const lvTxt = t.level > 0 ? `【${TRADE_LEVELS[t.level].zh}】` : '';
    r.text.textContent = locked
      ? `${lvTxt}${label} · ${stackLabel(t.want)}${bookTxt} · 需${TRADE_LEVELS[t.level].zh}级`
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
    const profName = PROFESSION_NAMES[curProfession];
    const em = countItem(slots, IT_EMERALD);
    const xp = villagerXpOf(curSeed);
    const nextTxt = curLevel >= TRADE_LEVELS.length - 1 ? '' : ` · 升级还需 ${xpToNextLevel(xp)} XP`;
    infoEl.textContent = `${T('tradeVillager')}：${profName} · ${TRADE_LEVELS[curLevel].zh}（${xp} XP）${nextTxt} · 绿宝石 ${em}`;
  }
}

function doTrade(i: number) {
  const t = curTrades[i];
  if (!t) return;
  if (t.level > curLevel) { showToast(`需要村民达到${TRADE_LEVELS[t.level].zh}级`); return; }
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

/** 右键村民打开交易面板。seed 由实体按出生锚点推导（见 entities.villagerTradeSeed）。 */
export function openTrading(seed: number) {
  if (tradingOpen || !panel) return;
  syncRestock();
  curSeed = seed | 0;
  curProfession = professionOf(curSeed);
  curLevel = levelForXp(villagerXpOf(curSeed));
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
    level: curLevel,
    xp: villagerXpOf(curSeed),
    xpToNext: xpToNextLevel(villagerXpOf(curSeed)),
    trades: curTrades.map((t, i) => {
      const pt = pricedAt(i);
      return {
        kind: t.kind,
        level: t.level,
        locked: t.level > curLevel,
        xp: t.xp,
        give: { ...pt.give },
        baseGive: { ...t.give },
        demand: getDemand(i),
        give2: pt.give2 ? { ...pt.give2 } : null,
        want: { ...t.want },
        usesLeft: getUses(i),
        book: t.book ? { ...t.book } : null,
        can: t.level <= curLevel && canTrade(slots, pt, getUses(i)),
      };
    }),
  };
}
/** 测试：直接按种子打开（不依赖世界里真的站着村民）。 */
export function tradingOpenForTest(seed: number) { closeTrading(); openTrading(seed); }
/** 测试：执行第 i 条交易（等价点击）。 */
export function tradingExecute(i: number) { doTrade(i); }
export const tradingClose = closeTrading;
/** 测试：清空会话内的次数与需求记录及补货日（隔离用例；村民经验不在此清理）。 */
export function resetTrading(): void { usesLeft.clear(); demandMap.clear(); restockDay = -1; }
/** 测试：当日补货检查（等价于 draw 内的 syncRestock）。 */
export function tradingRestockCheck(): void { syncRestock(); }
