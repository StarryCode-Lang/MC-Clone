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
  IT_HELMET, IT_CHESTPLATE, IT_DIAMOND,
  IT_CHICKEN_RAW, IT_COAL, IT_FLESH, IT_GLASS_BOTTLE, IT_PORK_RAW, IT_REDSTONE, STONE_BRICKS, COBBLE,
  IT_COD, IT_COD_COOKED, IT_SALMON, IT_SALMON_COOKED, IT_ARROW, IT_FLINT, IT_BOW, IT_CROSSBOW, IT_STRING, IT_BEEF_RAW, IT_IRON_INGOT,
  IT_EXP_BOTTLE, IT_PEARL, IT_ROD, IT_SWORD_I, IT_SWORD_D, IT_AXE_I, IT_PICK_I, IT_PICK_D, IT_SHOVEL_I,
  IT_LEATHER, IT_LEATHER_HELMET, IT_LEATHER_CHESTPLATE, IT_LEATHER_LEGGINGS, IT_LEATHER_BOOTS,
  IT_SADDLE, IT_STEAK, IT_CHICKEN_COOKED, IT_PORKCHOP, IT_MUSHROOM_STEW, IT_LAPIS, IT_TIPPED_POISON,
  IT_PICK_S, IT_SHOVEL_S, IT_SWORD_S, SANDSTONE, QUARTZ, IT_MILK_BUCKET, IT_WATER_BOTTLE,
  IT_FERMENTED_SPIDER_EYE, IT_ARMOR_STAND,
  // 第18波 盔甲匠：官方 Novice–Master 的护甲/锁链/钻石附魔件（以及学徒级的钟）
  IT_IRON_LEGGINGS, IT_IRON_BOOTS, IT_CHAINMAIL_HELMET, IT_CHAINMAIL_CHESTPLATE,
  IT_CHAINMAIL_LEGGINGS, IT_CHAINMAIL_BOOTS, IT_DIAMOND_HELMET, IT_DIAMOND_CHESTPLATE,
  IT_DIAMOND_LEGGINGS, IT_DIAMOND_BOOTS, IT_SHIELD, BELL,
  WOOL_BLACK, WOOL_BROWN, WOOL_GRAY, WOOL_WHITE, maxStackFor, nameOf,
} from './blocks';
import { PROFESSIONS, PROFESSION_NAMES, asProfession, type Profession } from './village_rules';
export { PROFESSIONS, PROFESSION_NAMES, asProfession, type Profession };
import { T, dayCount } from './config';
import { slots, updateHeld, updateHotbar } from './inventory';
import { _setMouseL, _setMouseR, releaseGameInput } from './input';
import { keys } from './player';
import { markSaveDirty } from './savedata';
import { EXTRA_TRADES } from './wonder_r30_station';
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
  /** 官方价格乘数（0.05 普通货物 / 0.2 护甲·工具·附魔·地图等 / 1 低价条目；缺省 0.05）。 */
  mult?: number;
  /** 附魔护甲交易：产出的护甲带 1 条随机附魔（与 book 同型，价格区间由 enchGear 决定）。 */
  outEnch?: { id: number; level: number };
  /** 附魔护甲价格区间（官方 13–27 / 19–33 / 21–35 等；pickTrades 掷定附魔与价格）。 */
  enchGear?: { min: number; max: number };
}

/* ---- 村民等级（官方 Trading：Novice 0 / Apprentice 10 / Journeyman 70 / Expert 150 / Master 250）----
 * 每个等级解锁「最多 2 条」新交易（官方：pool 多于 2 条时随机抽 2 条）。
 * 本项目实现新手级（全部条目直接开放，见边界）与学徒级（从池中确定性抽 2 条）；老手及以上未实现。 */
export const TRADE_LEVELS = [
  { key: 'novice', zh: '新手', en: 'Novice', xp: 0 },
  { key: 'apprentice', zh: '学徒', en: 'Apprentice', xp: 10 },
  { key: 'journeyman', zh: '老手', en: 'Journeyman', xp: 70 },
  { key: 'expert', zh: '专家', en: 'Expert', xp: 150 },
  { key: 'master', zh: '大师', en: 'Master', xp: 250 },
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
    { give: { type: IT_EMERALD, count: 22 }, want: { type: IT_SHEARS, count: 1 }, maxUses: 12, kind: 'buy', level: 0, xp: 1, mult: 0.2 },
  ],
  cartographer: [
    { give: { type: IT_PAPER, count: 24 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_EMERALD, count: 9 }, give2: { type: IT_PAPER, count: 4 },
      want: { type: IT_EXPLORER_MAP, count: 1 }, maxUses: 12, kind: 'buy', level: 0, xp: 5, mult: 0.2 },
  ],
  // —— R13-D 新职业新手级（官方 wiki 行近似；仅注册表已有物品）——
  fisherman: [
    { give: { type: IT_COD, count: 6 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_COD_COOKED, count: 6 }, maxUses: 16, kind: 'buy', level: 0, xp: 1 },
  ],
  leatherworker: [
    { give: { type: IT_LEATHER, count: 6 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_EMERALD, count: 3 }, want: { type: IT_LEATHER_CHESTPLATE, count: 1 }, maxUses: 12, kind: 'buy', level: 0, xp: 1, mult: 0.2 },
  ],
  fletcher: [
    { give: { type: IT_STRING, count: 4 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_ARROW, count: 12 }, maxUses: 12, kind: 'buy', level: 0, xp: 1 },
  ],
  toolsmith: [
    { give: { type: IT_COAL, count: 15 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_SHOVEL_S, count: 1 }, maxUses: 12, kind: 'buy', level: 0, xp: 1, mult: 0.2 },
  ],
  weaponsmith: [
    { give: { type: IT_COAL, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_SWORD_S, count: 1 }, maxUses: 12, kind: 'buy', level: 0, xp: 1, mult: 0.2 },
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
  // —— 第18波 盔甲匠（官方 /w/Armorer Novice 全行；护甲价格乘数 0.2）——
  armorer: [
    { give: { type: IT_COAL, count: 15 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 0, xp: 2 },
    { give: { type: IT_EMERALD, count: 5 }, want: { type: IT_HELMET, count: 1 }, maxUses: 12, kind: 'buy', level: 0, xp: 1, mult: 0.2 },
    { give: { type: IT_EMERALD, count: 9 }, want: { type: IT_CHESTPLATE, count: 1 }, maxUses: 12, kind: 'buy', level: 0, xp: 1, mult: 0.2 },
    { give: { type: IT_EMERALD, count: 7 }, want: { type: IT_IRON_LEGGINGS, count: 1 }, maxUses: 12, kind: 'buy', level: 0, xp: 1, mult: 0.2 },
    { give: { type: IT_EMERALD, count: 4 }, want: { type: IT_IRON_BOOTS, count: 1 }, maxUses: 12, kind: 'buy', level: 0, xp: 1, mult: 0.2 },
  ],
};

/* 学徒级（Apprentice）交易表 —— wiki Farmer / Librarian / Shepherd 词条的 Apprentice 行。
 * 只收录本项目注册表已有的物品：农民 6 南瓜→绿宝石、绿宝石→4 南瓜派、绿宝石→4 苹果；
 * 图书管理员 4 书→绿宝石、绿宝石+书→附魔书（官方另有灯笼，本项目无灯笼物品 → 未收录）；
 * 牧羊人 12 染料（白/灰/黑/淡蓝/黄绿）→绿宝石、绿宝石→任意色羊毛（本项目取白色）。
 * 官方该级的「4 任意色地毯」因无地毯方块未收录。 */
export const APPRENTICE_TRADES: Record<Profession, Trade[]> = {
  cartographer: [],
  fisherman: [], leatherworker: [], fletcher: [], toolsmith: [], weaponsmith: [], // R13-D 学徒级为空（官方表未收录——边界）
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
  shepherd: [
    { give: { type: IT_BONE_MEAL, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 1, xp: 10 },
    { give: { type: IT_DYE_GRAY, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 1, xp: 10 },
    { give: { type: IT_DYE_BLACK, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 1, xp: 10 },
    { give: { type: IT_DYE_LIGHT_BLUE, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 1, xp: 10 },
    { give: { type: IT_DYE_LIME, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 1, xp: 10 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: WOOL_WHITE, count: 1 }, maxUses: 16, kind: 'buy', level: 1, xp: 5 },
  ],
  farmer: [
    { give: { type: PUMPKIN, count: 6 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 12, kind: 'sell', level: 1, xp: 10 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_PUMPKIN_PIE, count: 4 }, maxUses: 12, kind: 'buy', level: 1, xp: 5 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_APPLE, count: 4 }, maxUses: 16, kind: 'buy', level: 1, xp: 5 },
  ],
  librarian: [
    { give: { type: IT_BOOK, count: 4 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 12, kind: 'sell', level: 1, xp: 10 },
    { give: { type: IT_EMERALD, count: 5 }, give2: { type: IT_BOOK, count: 1 },
      want: { type: IT_ENCH_BOOK, count: 1 }, maxUses: 12, kind: 'buy', level: 1, xp: 5, mult: 0.2 },
  ],
  // —— 第18波 盔甲匠学徒（官方 /w/Armorer Apprentice；铁锭收购 0.05、护甲 0.2）——
  armorer: [
    { give: { type: IT_IRON_INGOT, count: 4 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 12, kind: 'sell', level: 1, xp: 10 },
    { give: { type: IT_EMERALD, count: 36 }, want: { type: BELL, count: 1 }, maxUses: 1, kind: 'buy', level: 1, xp: 25, mult: 0.2 },
    { give: { type: IT_EMERALD, count: 3 }, want: { type: IT_CHAINMAIL_LEGGINGS, count: 1 }, maxUses: 1, kind: 'buy', level: 1, xp: 25, mult: 0.2 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_CHAINMAIL_BOOTS, count: 1 }, maxUses: 1, kind: 'buy', level: 1, xp: 25, mult: 0.2 },
  ],
  // R13-D 修复：此处原有重复的 shepherd 键（学徒级染料表误入，覆盖了上面的新手羊毛表）——已删除
};

/** 老手级（Journeyman，村民 XP ≥ 70）—— wiki Farmer / Librarian / Shepherd 的 Journeyman 行。
 *  只收录注册表已有物品：农民 4 西瓜→绿宝石、绿宝石→床（牧羊人）；图书管理员 绿宝石→4 玻璃 + 附魔书。
 *  未收录：曲奇（农民）、墨囊（图书管理员）—— 本项目没有对应物品。 */
export const JOURNEYMAN_TRADES: Record<Profession, Trade[]> = {
  cartographer: [],
  butcher: [
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_CHICKEN_COOKED, count: 4 }, maxUses: 12, kind: 'buy', level: 2, xp: 10 },
  ],
  cleric: [
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_LAPIS, count: 2 }, maxUses: 12, kind: 'buy', level: 2, xp: 10 },
  ],
  mason: [
    { give: { type: IT_EMERALD, count: 1 }, want: { type: STONE_BRICKS, count: 6 }, maxUses: 12, kind: 'buy', level: 2, xp: 10 },
  ],
  fisherman: [
    { give: { type: IT_SALMON, count: 6 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 2, xp: 20 },
    { give: { type: IT_EMERALD, count: 3 }, want: { type: IT_ROD, count: 1 }, maxUses: 12, kind: 'buy', level: 2, xp: 10, mult: 0.2 },
  ],
  leatherworker: [
    { give: { type: IT_EMERALD, count: 2 }, want: { type: IT_LEATHER_LEGGINGS, count: 1 }, maxUses: 12, kind: 'buy', level: 2, xp: 10, mult: 0.2 },
  ],
  fletcher: [
    { give: { type: IT_FLINT, count: 8 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 2, xp: 20 },
    { give: { type: IT_EMERALD, count: 2 }, want: { type: IT_BOW, count: 1 }, maxUses: 12, kind: 'buy', level: 2, xp: 10, mult: 0.2 },
  ],
  toolsmith: [
    { give: { type: IT_IRON_INGOT, count: 4 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 2, xp: 20 },
    { give: { type: IT_EMERALD, count: 4 }, want: { type: IT_PICK_I, count: 1 }, maxUses: 12, kind: 'buy', level: 2, xp: 10, mult: 0.2 },
  ],
  weaponsmith: [
    { give: { type: IT_IRON_INGOT, count: 4 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 2, xp: 20 },
    { give: { type: IT_EMERALD, count: 3 }, want: { type: IT_SWORD_I, count: 1 }, maxUses: 12, kind: 'buy', level: 2, xp: 10, mult: 0.2 },
  ],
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
  // —— 第18波 盔甲匠老手（官方 /w/Armorer Journeyman；岩浆桶因本项目无该物品未收录，边界）——
  armorer: [
    { give: { type: IT_DIAMOND, count: 1 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 12, kind: 'sell', level: 2, xp: 20 },
    { give: { type: IT_EMERALD, count: 7 }, want: { type: IT_CHAINMAIL_HELMET, count: 1 }, maxUses: 12, kind: 'buy', level: 2, xp: 10, mult: 0.2 },
    { give: { type: IT_EMERALD, count: 4 }, want: { type: IT_CHAINMAIL_CHESTPLATE, count: 1 }, maxUses: 12, kind: 'buy', level: 2, xp: 10, mult: 0.2 },
    { give: { type: IT_EMERALD, count: 5 }, want: { type: IT_SHIELD, count: 1 }, maxUses: 12, kind: 'buy', level: 2, xp: 10, mult: 0.2 },
  ],
};

/** 专家级（Expert，村民 XP ≥ 150）。未收录：迷之炖菜（农民）、书与笔/指南针/时钟（图书管理员）、旗帜（牧羊人）。 */
export const EXPERT_TRADES: Record<Profession, Trade[]> = {
  cartographer: [],
  butcher: [
    { give: { type: IT_BEEF_RAW, count: 10 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 3, xp: 30 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_PORKCHOP, count: 4 }, maxUses: 12, kind: 'buy', level: 3, xp: 15 },
  ],
  cleric: [
    { give: { type: IT_EMERALD, count: 3 }, want: { type: IT_PEARL, count: 1 }, maxUses: 12, kind: 'buy', level: 3, xp: 15 },
  ],
  mason: [
    { give: { type: SANDSTONE, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 3, xp: 30 },
    { give: { type: IT_EMERALD, count: 1 }, want: { type: QUARTZ, count: 2 }, maxUses: 12, kind: 'buy', level: 3, xp: 15 },
  ],
  fisherman: [
    { give: { type: IT_EMERALD, count: 2 }, want: { type: IT_SALMON_COOKED, count: 4 }, maxUses: 12, kind: 'buy', level: 3, xp: 15 },
  ],
  leatherworker: [
    { give: { type: IT_EMERALD, count: 2 }, want: { type: IT_LEATHER_BOOTS, count: 2 }, maxUses: 12, kind: 'buy', level: 3, xp: 15, mult: 0.2 },
  ],
  fletcher: [
    { give: { type: IT_EMERALD, count: 2 }, want: { type: IT_TIPPED_POISON, count: 4 }, maxUses: 12, kind: 'buy', level: 3, xp: 15 },
  ],
  toolsmith: [
    { give: { type: IT_EMERALD, count: 5 }, want: { type: IT_AXE_I, count: 1 }, maxUses: 12, kind: 'buy', level: 3, xp: 15, mult: 0.2 },
  ],
  weaponsmith: [
    { give: { type: IT_EMERALD, count: 5 }, want: { type: IT_AXE_I, count: 1 }, maxUses: 12, kind: 'buy', level: 3, xp: 15, mult: 0.2 },
  ],
  farmer: [
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_CAKE, count: 1 }, maxUses: 12, kind: 'buy', level: 3, xp: 15 },
  ],
  librarian: [
    { give: { type: IT_EMERALD, count: 5 }, give2: { type: IT_BOOK, count: 1 },
      want: { type: IT_ENCH_BOOK, count: 1 }, maxUses: 12, kind: 'buy', level: 3, xp: 15 },
    // D184 官方 Expert 行（wiki Trading 表）：4 绿宝石 → 指南针、5 绿宝石 → 时钟（12 次/15 XP）
    { give: { type: IT_EMERALD, count: 4 }, want: { type: IT_COMPASS, count: 1 }, maxUses: 12, kind: 'buy', level: 3, xp: 15, mult: 0.2 },
    { give: { type: IT_EMERALD, count: 5 }, want: { type: IT_CLOCK, count: 1 }, maxUses: 12, kind: 'buy', level: 3, xp: 15, mult: 0.2 },
  ],
  shepherd: [
    { give: { type: IT_DYE_BROWN, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 3, xp: 30 },
    { give: { type: IT_DYE_PURPLE, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 3, xp: 30 },
    { give: { type: IT_DYE_BLUE, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 3, xp: 30 },
    { give: { type: IT_DYE_GREEN, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 3, xp: 30 },
    { give: { type: IT_DYE_MAGENTA, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 3, xp: 30 },
    { give: { type: IT_DYE_CYAN, count: 12 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 3, xp: 30 },
  ],
  // —— 第18波 盔甲匠专家（官方附魔钻石护腿 19–33 / 护靴 13–27，3 次库存、15 XP）——
  armorer: [
    { give: { type: IT_EMERALD, count: 19 }, want: { type: IT_DIAMOND_LEGGINGS, count: 1 }, maxUses: 3, kind: 'buy', level: 3, xp: 15, mult: 0.2, enchGear: { min: 19, max: 33 } },
    { give: { type: IT_EMERALD, count: 13 }, want: { type: IT_DIAMOND_BOOTS, count: 1 }, maxUses: 3, kind: 'buy', level: 3, xp: 15, mult: 0.2, enchGear: { min: 13, max: 27 } },
  ],
};

/** 大师级（Master，村民 XP ≥ 250）。未收录：闪烁的西瓜片（农民，用西瓜片替代）、红/黄蜡烛（图书管理员，
 *  用普通蜡烛替代）、画（牧羊人，无画物品 → 该职业大师级为空，见 alignment 边界）。 */
export const MASTER_TRADES: Record<Profession, Trade[]> = {
  cartographer: [],
  butcher: [
    { give: { type: IT_EMERALD, count: 2 }, want: { type: IT_MUSHROOM_STEW, count: 2 }, maxUses: 12, kind: 'buy', level: 4, xp: 30 },
  ],
  cleric: [
    { give: { type: IT_EMERALD, count: 2 }, want: { type: IT_EXP_BOTTLE, count: 2 }, maxUses: 12, kind: 'buy', level: 4, xp: 30 },
  ],
  mason: [
    { give: { type: IT_EMERALD, count: 1 }, want: { type: QUARTZ, count: 4 }, maxUses: 12, kind: 'buy', level: 4, xp: 30 },
  ],
  fisherman: [
    { give: { type: IT_EMERALD, count: 2 }, want: { type: IT_EXP_BOTTLE, count: 1 }, maxUses: 12, kind: 'buy', level: 4, xp: 30 },
  ],
  leatherworker: [
    { give: { type: IT_EMERALD, count: 6 }, want: { type: IT_SADDLE, count: 1 }, maxUses: 12, kind: 'buy', level: 4, xp: 30, mult: 0.2 },
  ],
  fletcher: [],
  toolsmith: [
    { give: { type: IT_EMERALD, count: 12 }, want: { type: IT_PICK_D, count: 1 }, maxUses: 12, kind: 'buy', level: 4, xp: 30, mult: 0.2 },
  ],
  weaponsmith: [
    { give: { type: IT_EMERALD, count: 10 }, want: { type: IT_SWORD_D, count: 1 }, maxUses: 12, kind: 'buy', level: 4, xp: 30, mult: 0.2 },
  ],
  farmer: [
    { give: { type: IT_EMERALD, count: 3 }, want: { type: IT_GOLDEN_CARROT, count: 3 }, maxUses: 12, kind: 'buy', level: 4, xp: 30 },
    { give: { type: IT_EMERALD, count: 4 }, want: { type: IT_MELON_SLICE, count: 3 }, maxUses: 12, kind: 'buy', level: 4, xp: 30 },
  ],
  librarian: [
    { give: { type: IT_EMERALD, count: 3 }, want: { type: CANDLE, count: 1 }, maxUses: 12, kind: 'buy', level: 4, xp: 30 },
  ],
  shepherd: [],
  // —— 第18波 盔甲匠大师（官方附魔钻石头盔 13–27 / 胸甲 21–35，3 次库存、30 XP）——
  armorer: [
    { give: { type: IT_EMERALD, count: 13 }, want: { type: IT_DIAMOND_HELMET, count: 1 }, maxUses: 3, kind: 'buy', level: 4, xp: 30, mult: 0.2, enchGear: { min: 13, max: 27 } },
    { give: { type: IT_EMERALD, count: 21 }, want: { type: IT_DIAMOND_CHESTPLATE, count: 1 }, maxUses: 3, kind: 'buy', level: 4, xp: 30, mult: 0.2, enchGear: { min: 21, max: 35 } },
  ],
};

/** 全部等级的交易表（按等级索引，供 pickTrades 与契约测试遍历）。 */
export const TIERED_TRADES: Record<Profession, Trade[][]> = {
  cartographer: [NOVICE_TRADES.cartographer, [], [], [], []],
  butcher: [NOVICE_TRADES.butcher, APPRENTICE_TRADES.butcher, JOURNEYMAN_TRADES.butcher, EXPERT_TRADES.butcher, MASTER_TRADES.butcher],
  cleric: [NOVICE_TRADES.cleric, APPRENTICE_TRADES.cleric, JOURNEYMAN_TRADES.cleric, EXPERT_TRADES.cleric, MASTER_TRADES.cleric],
  fisherman: [NOVICE_TRADES.fisherman, [], JOURNEYMAN_TRADES.fisherman, EXPERT_TRADES.fisherman, MASTER_TRADES.fisherman],
  leatherworker: [NOVICE_TRADES.leatherworker, [], JOURNEYMAN_TRADES.leatherworker, EXPERT_TRADES.leatherworker, MASTER_TRADES.leatherworker],
  fletcher: [NOVICE_TRADES.fletcher, [], JOURNEYMAN_TRADES.fletcher, EXPERT_TRADES.fletcher, MASTER_TRADES.fletcher],
  toolsmith: [NOVICE_TRADES.toolsmith, [], JOURNEYMAN_TRADES.toolsmith, EXPERT_TRADES.toolsmith, MASTER_TRADES.toolsmith],
  weaponsmith: [NOVICE_TRADES.weaponsmith, [], JOURNEYMAN_TRADES.weaponsmith, EXPERT_TRADES.weaponsmith, MASTER_TRADES.weaponsmith],
  mason: [NOVICE_TRADES.mason, [], [], [], []],
  farmer: [NOVICE_TRADES.farmer, APPRENTICE_TRADES.farmer, JOURNEYMAN_TRADES.farmer, EXPERT_TRADES.farmer, MASTER_TRADES.farmer],
  librarian: [NOVICE_TRADES.librarian, APPRENTICE_TRADES.librarian, JOURNEYMAN_TRADES.librarian, EXPERT_TRADES.librarian, MASTER_TRADES.librarian],
  shepherd: [NOVICE_TRADES.shepherd, APPRENTICE_TRADES.shepherd, JOURNEYMAN_TRADES.shepherd, EXPERT_TRADES.shepherd, MASTER_TRADES.shepherd],
  armorer: [NOVICE_TRADES.armorer, APPRENTICE_TRADES.armorer, JOURNEYMAN_TRADES.armorer, EXPERT_TRADES.armorer, MASTER_TRADES.armorer],
};

/** 价格乘数（官方 Trading：普通货物 0.05 / 护甲·工具·附魔·地图等 0.2 / 低价条目 1；
 *  条目可用 Trade.mult 覆盖，缺省 0.05）。 */
export const PRICE_MULTIPLIER = 0.05;
export const PRICE_MULTIPLIER_GEAR = 0.2;
/** 需求驱动的价格（官方 Java 公式，/w/Trading）：
 *  price = min(max(⌊p·(m·max(0,d)+1)⌋ − ⌊m·r⌋ − sgn(h)·max(1,⌊p·(0.3+0.0625·(h−1))⌋), 1), 堆叠上限)
 *  - p = 初始价格、m = 价格乘数、d = 需求（0..64 钳制）、r = 声望（gossip）、h = 村庄英雄等级；
 *  - 只作用于第一件付出物品；产出价格 = 基础价（本项目沿用既有单槽语义）。
 *  英雄折扣以「每级 30%+6.25%」的分数形式传入（mobrules.heroDiscount）。 */
/* —— D178/D181 村庄英雄折扣：面板打开时由 interaction 注入（raid.currentHeroDiscount）。
 * trading 保持零浏览器依赖（契约 node 直跑），因此用注入而不是 import effects。 —— */
let tradeDiscountValue = 0;
export function setTradeDiscount(d: number): void { tradeDiscountValue = Math.max(0, Math.min(0.55, d)); }
/** 当前注入的英雄折扣分数（调试/契约）。 */
export function tradeDiscount(): number { return tradeDiscountValue; }
export function tradePrice(base: number, demand: number, discount = tradeDiscountValue,
  mult = PRICE_MULTIPLIER, reputation = 0): number {
  const d = Math.max(0, Math.min(64, Math.floor(demand)));
  const m = Number.isFinite(mult) && mult > 0 ? mult : PRICE_MULTIPLIER;
  const r = Number.isFinite(reputation) ? reputation : 0;
  const skillDiscount = discount > 0 ? Math.max(1, Math.floor(base * discount)) : 0;
  const price = Math.floor(base * (1 + m * d)) - Math.floor(m * r) - skillDiscount;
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

/** R14-B D403 流浪商人交易池（官方 Wandering Trader general pool 近似；仅注册表已有物品）。 */
export const WANDER_TRADES: Trade[] = [
  { give: { type: IT_MELON_SLICE, count: 4 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 8, kind: 'sell', level: 0, xp: 1 },
  { give: { type: IT_CARROT, count: 8 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 8, kind: 'sell', level: 0, xp: 1 },
  { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_MILK_BUCKET, count: 1 }, maxUses: 8, kind: 'buy', level: 0, xp: 1 },
  { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_WATER_BOTTLE, count: 1 }, maxUses: 8, kind: 'buy', level: 0, xp: 1 },
  { give: { type: IT_EMERALD, count: 2 }, want: { type: IT_FERMENTED_SPIDER_EYE, count: 1 }, maxUses: 8, kind: 'buy', level: 0, xp: 1 },
  { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_COD, count: 3 }, maxUses: 8, kind: 'buy', level: 0, xp: 1 },
  { give: { type: IT_EMERALD, count: 3 }, want: { type: IT_MUSHROOM_STEW, count: 1 }, maxUses: 8, kind: 'buy', level: 0, xp: 1 },
  { give: { type: IT_EMERALD, count: 2 }, want: { type: IT_ARMOR_STAND, count: 1 }, maxUses: 8, kind: 'buy', level: 0, xp: 1 },
];
/** 流浪商人交易表：按交易种子确定性抽 6 条（官方『随机 6 条』近似）。 */
export function pickWanderTrades(seed: number): Trade[] {
  const rng = tradeRng(seed ^ 0x57AD1);
  const idx = WANDER_TRADES.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = idx[i]; idx[i] = idx[j]; idx[j] = tmp;
  }
  return idx.slice(0, 6).map(i => ({ ...WANDER_TRADES[i], give: { ...WANDER_TRADES[i].give }, want: { ...WANDER_TRADES[i].want } }));
}
/** 种子 → 该村民的交易列表（确定性；官方按概率抽若干条，本项目取前 N 条并保证买卖各一条）。
 *  `prof` 由工作站认领提供（第18波 POI 决定职业）；缺省仍按 tradeSeed 确定性推导（旧档/无工作站）。
 *  返回值 = 新手级（≤ max 条）+ 学徒级（≤ 2 条）+ …；等级不足的条目由面板按 `level` 锁定。 */
export function pickTrades(seed: number, max = 4, prof?: Profession | null): Trade[] {
  const profession = asProfession(prof) ?? professionOf(seed);
  const table = NOVICE_TRADES[profession];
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
  const appr = shuffle(APPRENTICE_TRADES[profession]).slice(0, 2);
  // 老手 / 专家 / 大师（D62）：同一规则，每级最多 2 条；大师级池为空时该级无新交易
  const jm = shuffle(JOURNEYMAN_TRADES[profession]).slice(0, 2);
  const ex = shuffle(EXPERT_TRADES[profession]).slice(0, 2);
  const ms = shuffle(MASTER_TRADES[profession]).slice(0, 2);
  // R30：补位交易（曲奇/墨囊/指南针收购/兔子皮等先前边界条目；自带 level）
  const extra = (EXTRA_TRADES[profession] ?? []).map(t => ({ ...t, give: { ...t.give }, want: { ...t.want } }));
  return [...picked, ...appr, ...jm, ...ex, ...ms, ...extra].map(t => {
    const copy: Trade = { ...t, give: { ...t.give }, want: { ...t.want } };
    if (t.give2) copy.give2 = { ...t.give2 };
    if (profession === 'librarian' && t.want.type === IT_ENCH_BOOK) {
      // 官方：附魔种类与等级随机（普通附魔池，不含宝藏级）；价格随等级
      const offers = rollOffers(IT_BOOK, 15, rng);
      const e = offers[1]?.enchants[0] || offers[0]?.enchants[0];
      if (e) {
        copy.book = { enchId: e.id, level: e.level };
        copy.give = { type: IT_EMERALD, count: enchantedBookPrice(e.level, rng()) };
      }
    }
    if (t.enchGear) {
      // 第18波：盔甲匠附魔护甲（官方 19–33 / 13–27 / 21–35 价格区间；附魔随机、价格随附魔等级）
      const offers = rollOffers(t.want.type, 30, rng);
      const e = offers[1]?.enchants[0] || offers[0]?.enchants[0];
      if (e) copy.outEnch = { id: e.id, level: e.level };
      copy.give = { type: IT_EMERALD, count: t.enchGear.min + Math.floor(rng() * (t.enchGear.max - t.enchGear.min + 1)) };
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
  // 产物入包：先叠现有同类可堆叠堆（附魔书/附魔护甲产物不合并、附魔堆也不合并），否则找空格
  const maxStack = maxStackFor(trade.want.type);
  const outEnch = trade.book ? { id: trade.book.enchId, level: trade.book.level } : trade.outEnch;
  let left = trade.want.count;
  for (let i = 0; i < out.length && left > 0; i++) {
    const s = out[i];
    // 旧实现写成「只合并到带附魔的堆」，普通物品永远新占一格 → 背包更快塞满（D62 修正）
    if (outEnch || !s || s.type !== trade.want.type || s.ench) continue;
    const room = maxStack - s.count;
    if (room <= 0) continue;
    const put = Math.min(room, left);
    s.count += put; left -= put;
  }
  for (let i = 0; i < out.length && left > 0; i++) {
    if (out[i]) continue;
    const put = Math.min(maxStack, left);
    const stack: ItemStack = { type: trade.want.type, count: put };
    if (outEnch) stack.ench = [outEnch.id, outEnch.level];
    out[i] = stack; left -= put;
  }
  if (left > 0) return null; // 物品栏已满：整笔交易作废（不扣材料）
  return { slots: out, removed, added: { type: trade.want.type, count: trade.want.count } };
}

/* ============================================================
   面板（#tradePanel；行样式复用 .craftRow）
============================================================ */
