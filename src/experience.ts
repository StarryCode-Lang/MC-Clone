/* 我的世界 — 网页版
 * 经验系统（官方 Experience）：等级公式 / 矿石与生物与熔炼经验 / HUD 经验条 / 死亡结算
 *
 * 数值来源见 docs/minecraft-alignment.md 的「经验与等级」行与参考链接（Experience / Smelting）：
 *  - 升到下一级：0–15 级 2L+7、16–30 级 5L−38、31+ 级 9L−158
 *  - 累计到 L 级：0–16 级 L²+6L、17–31 级 2.5L²−40.5L+360、32+ 级 4.5L²−162.5L+2220
 *  - 挖矿：煤矿 0–2、钻石矿 3–7、绿宝石矿 3–7、青金石矿 2–5；铁/金/铜矿挖矿不给经验（改为熔炼时给）
 *  - 击杀：敌对 5、被动 1–3、幼崽 0
 *  - 熔炼：矿物→锭 0.7/1.0、食物 0.35、其它 0.1（小数部分按概率进 1 点，这里用累加器等价实现）
 *  - 死亡：掉落 7×等级（上限 100 点），其余全部消失
 *  - 经验修补（Day3）：addXp 入账前每点经验先修 2 点耐久（minecraft.wiki/w/Mending），
 *    只修「带经验修补附魔」的一件受损持用/装备物品，溢出经验才给玩家；
 *    快捷栏数据经 registerMendingSource 晚绑定。
 *
 * 本模块只做纯数值 + 玩家经验状态 + HUD；不参与世界生成，也不写存档结构（由 save.ts 负责）。
 * 不 import DOM/world 模块（armor.ts 为纯模块可直接引用；inventory.ts 经注册钩子接入，见上）。
 */
import { COAL_ORE, DIAMOND_ORE, EMERALD_ORE, GOLD_ORE, IRON_ORE, COPPER_ORE, LAPIS_ORE, REDSTONE_ORE, SAND, COBBLE,
  NETHER_QUARTZ_ORE, NETHER_GOLD_ORE, GILDED_BLACKSTONE, NETHERRACK, NETHER_BRICKS, BASALT,
  IT_RAW_IRON, IT_RAW_GOLD, IT_RAW_COPPER, IT_PORK_RAW, IT_BEEF_RAW, IT_COD,
  IT_MUTTON_RAW, IT_CHICKEN_RAW, IT_POTATO, durabilityFor } from './blocks';
import { ENCH_MENDING, enchLevelOf } from './enchants';
import { armorSlots } from './armor';
import { creative, dead } from './config';
import { markSaveDirty } from './savedata';
import type { ItemStack } from './types';

/* ============================================================
   等级公式（官方 Experience）
============================================================ */
/** 从 level 升到 level+1 需要的经验点。 */
export function xpToNext(level: number): number {
  if (level <= 15) return 2 * level + 7;
  if (level <= 30) return 5 * level - 38;
  return 9 * level - 158;
}
/** 达到 level 级所需的累计经验点（level 0 = 0）。 */
export function xpForLevel(level: number): number {
  if (level <= 0) return 0;
  if (level <= 16) return level * level + 6 * level;
  if (level <= 31) return 2.5 * level * level - 40.5 * level + 360;
  return 4.5 * level * level - 162.5 * level + 2220;
}
/** 由累计经验反解等级：先用官方反解公式取近似，再用累计公式校正浮点边界。 */
export function levelFromXp(total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  let lvl: number;
  if (total <= 352) lvl = Math.floor(Math.sqrt(total + 9) - 3);
  else if (total <= 1507) lvl = Math.floor(8.1 + Math.sqrt(0.4 * (total - 7839 / 40)));
  else lvl = Math.floor(325 / 18 + Math.sqrt((2 / 9) * (total - 54215 / 72)));
  lvl = Math.max(0, lvl);
  while (xpForLevel(lvl + 1) <= total) lvl++;
  while (lvl > 0 && xpForLevel(lvl) > total) lvl--;
  return lvl;
}
/** 当前等级的进度条数据：level / 已获得 into / 本级需要 need。 */
export function levelProgress(total: number) {
  const level = levelFromXp(total);
  const base = xpForLevel(level);
  const need = Math.max(1, xpToNext(level));
  return { level, into: Math.max(0, total - base), need };
}
/** 死亡掉落：7×等级，上限 100 点（官方 Experience）。 */
export function xpDeathDrop(level: number): number {
  return Math.min(100, 7 * Math.max(0, level | 0));
}

/* ============================================================
   经验来源
============================================================ */
/** 挖矿经验（官方 Experience 的矿石表）。铁/金/铜矿返回 0：它们的经验在熔炼时给。
 *  青金石矿石 2-5（官方 Lapis Lazuli Ore 词条）。 */
export function blockXp(id: number, random: () => number = Math.random): number {
  if (id === COAL_ORE) return Math.floor(random() * 3);
  if (id === DIAMOND_ORE || id === EMERALD_ORE) return 3 + Math.floor(random() * 5);
  if (id === LAPIS_ORE) return 2 + Math.floor(random() * 4);
  if (id === REDSTONE_ORE) return 1 + Math.floor(random() * 5); // 官方 Experience：红石矿石 1–5
  // R83 下界矿石（官方 /w/Nether_Quartz_Ore 2–5、/w/Nether_Gold_Ore 2–4；鎏金黑石无经验）
  if (id === NETHER_QUARTZ_ORE) return 2 + Math.floor(random() * 4);
  if (id === NETHER_GOLD_ORE) return 2 + Math.floor(random() * 3);
  if (id === GILDED_BLACKSTONE) return 0;
  return 0;
}
export const MOB_XP_HOSTILE = 5;
/** 击杀经验：敌对生物 5 点；被动生物 1–3 点；幼崽 0（官方：幼年动物不掉经验）；
 *  村民 0（官方 Experience：村民与幼崽同列不掉经验——2026-10-26 修正，此前落入被动分支）。 */
export function mobXp(type: string, baby = false, random: () => number = Math.random): number {
  if (baby) return 0;
  if (type === 'dragon') return 500; // R32 末影龙（官方 12000 XP → 项目近似 500，与 Boss 体量对齐）
  if (type === 'wither') return 50; // R34 凋灵（官方 12000 XP → 项目近似 50）
  if (type === 'blaze') return 10;    // R39-F 官方 Blaze 10 XP
  if (type === 'magma_cube') return 4; // R39-F 官方大岩浆怪 4
  if (type === 'bat' || type === 'skeleton_horse') return 0; // R39-F 官方不掉
  // 第10波：远古守卫者 10 XP（官方）；洞穴蜘蛛/蠹虫/末影螨/幻术师/骷髅骑士 5；巨人 0（官方无经验）
  if (type === 'elder_guardian') return 10;
  if (type === 'ravager') return 20; // 第18波 官方 /w/Ravager：20 XP
  if (type === 'zombie_villager') return 5; // 官方僵尸村民 5 XP
  if (type === 'giant') return 0;
  if (type === 'cave_spider' || type === 'silverfish' || type === 'endermite' || type === 'illusioner'
    || type === 'skeleton_horseman') return MOB_XP_HOSTILE;
  if (type === 'zombie' || type === 'skeleton' || type === 'creeper' || type === 'witch'
    || type === 'spider' || type === 'phantom' || type === 'pillager') return MOB_XP_HOSTILE; // D155 官方：全部敌对生物 5 XP
  if (type === 'villager') return 0;
  return 1 + Math.floor(random() * 3);
}
/** 熔炼经验（官方 Smelting 表，按输入物品计）。 */
export const SMELT_XP = new Map<number, number>([
  [IT_RAW_IRON, 0.7], [IRON_ORE, 0.7],
  [IT_RAW_GOLD, 1.0], [GOLD_ORE, 1.0],
  [IT_RAW_COPPER, 0.7], [COPPER_ORE, 0.7],
  [SAND, 0.1], [COBBLE, 0.1],
  [IT_PORK_RAW, 0.35], [IT_BEEF_RAW, 0.35], [IT_COD, 0.35],
  [IT_MUTTON_RAW, 0.35], [IT_CHICKEN_RAW, 0.35], [IT_POTATO, 0.35],
  [NETHERRACK, 0.1], [NETHER_BRICKS, 0.1], [BASALT, 0.1], // R83 下界炉方经验
]);
export function smeltXp(inputType: number): number {
  return SMELT_XP.get(inputType) ?? 0;
}

/* ============================================================
   玩家经验状态（累计点数 + 小数累加器）
============================================================ */
export let xpTotal = 0;
let xpFrac = 0; // 熔炼等小数经验的累加器：满 1 点进整数（官方「小数部分 = 额外 1 点的概率」的等价实现）

export function xpLevel(): number { return levelFromXp(xpTotal); }

/* ============================================================
   经验修补（Day3；官方 Mending —— minecraft.wiki/w/Mending）
   每点经验修 2 点耐久；每次入账只修「一件」受损的持用/装备物品，溢出经验继续给玩家
   （官方："one is randomly selected for each experience orb"；物品未修满前经验不入玩家条）。
============================================================ */
/** 经验修补的物品格数据源。inventory.ts 是 DOM UI 模块（顶层访问 document，node 无法打包），
 *  而 experience.ts 必须保持零 DOM 可直跑 —— 因此快捷栏数据经「晚绑定注册」接入：
 *  浏览器端由本批次的 anvil.ts 顶层注册 live 快捷栏（代码路径上必然加载：input.ts/interaction.ts
 *  均引用 anvil）；armor.ts 为纯模块，直接 import（见下）。注册方持 live 数组引用，
 *  修复直接改其中的 ItemStack.dur（与 import 同一份数据，无拷贝）。 */
export interface MendingSource {
  /** 返回按修复优先序排列的物品格（live 引用；快捷栏来源应把选中格排在最前）。 */
  slots: () => ReadonlyArray<ItemStack | null>;
  /** 可选：耐久变化后的界面刷新（浏览器端传 updateHotbar）。 */
  refresh?: () => void;
}
const mendingSources = new Map<string, MendingSource>();
/** 注册/覆盖一个经验修补数据源（同 key 覆盖）。node 契约测试用它注入桩数据。 */
export function registerMendingSource(key: string, src: MendingSource): void {
  mendingSources.set(key, src);
}

/** 一件物品是否是「经验修补的目标」：带经验修补附魔、有耐久且受损（dur < max）。
 *  官方 Mending 只修复带该附魔的物品 —— 普通受损工具不消耗经验。 */
const isMendable = (s: ItemStack | null | undefined): boolean => {
  if (!s) return false;
  const max = durabilityFor(s.type);
  return max > 0 && enchLevelOf(s, ENCH_MENDING) > 0 && (s.dur ?? max) < max;
};

/** 经验修补的目标物品。扫描顺序：注册源（快捷栏：选中格 → 其余格）→ 装备槽（头→脚）。
 *  官方在所有受损持用/装备物品中随机选一件；本项目取确定性顺序的第一件 —— 契约测试与
 *  自动化可稳定复现，且「选中格优先」符合玩家直觉（简化理由，见交付报告）。 */
function findMendingTarget(): ItemStack | null {
  for (const src of mendingSources.values()) {
    const arr = src.slots() ?? [];
    for (let i = 0; i < arr.length; i++) if (isMendable(arr[i])) return arr[i]!;
  }
  for (const s of armorSlots) if (isMendable(s)) return s;
  return null;
}

/** 加经验。points 可以是小数（熔炼）；创造模式不获得经验。返回实际进账的整数点数。
 *  经验修补（官方 Mending）：入账前先修一件受损物品 —— 每 1 点经验修 2 点耐久
 *  （耐久取整数，最多修 ⌊经验×2⌋ 点，剩余半点以内的小数照旧进累加器），
 *  溢出经验继续给玩家；物品未修满前经验不进玩家条（官方语义）。
 *  Day5：经验球（orbs.ts）收集入账复用本函数 —— 官方 "one is randomly selected for each
 *  experience orb" 的逐球修补语义因此天然成立，无需单独入口。 */
export function addXp(points: number): number {
  if (!Number.isFinite(points) || points <= 0 || creative) return 0;
  let rest = points;
  const target = findMendingTarget();
  if (target) {
    const max = durabilityFor(target.type);
    const missing = max - (target.dur ?? max);
    const repair = Math.min(missing, Math.floor(rest * 2));
    if (repair > 0) {
      target.dur = (target.dur ?? max) + repair;
      rest -= repair / 2;
      markSaveDirty();
      for (const src of mendingSources.values()) src.refresh?.();
    }
    // 官方：修补中的物品未修满前，经验不给玩家。剩余 <1 点的小数仍进累加器
    //（熔炼小数经验的既有机制），凑满 1 点才入账 —— 亚点级精度的简化，见交付报告。
  }
  const before = xpTotal;
  xpFrac += rest;
  // +1e-9：0.1 累加十次是 0.9999999999999999，需要按 1 点结算
  const whole = Math.floor(xpFrac + 1e-9);
  if (whole > 0) { xpFrac -= whole; xpTotal += whole; }
  const gained = xpTotal - before;
  if (gained > 0) {
    markSaveDirty();
    refreshXpUI();
  }
  return gained;
}
/** 读档用：直接设置累计经验（会夹到非负整数）。 */
export function setXpTotal(total: unknown) {
  const v = typeof total === 'number' && Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  xpTotal = v;
  xpFrac = 0;
  refreshXpUI();
}
/** 死亡结算：官方掉落 7×等级（上限 100）的经验球，其余全部消失。
 *  Day5：survival.ts 的 die() 先按该规则 spawnOrbs（位置=死亡点），再调用本函数清空；
 *  经验球为内存态，不入存档。 */
export function resetXp() {
  xpTotal = 0;
  xpFrac = 0;
  refreshXpUI();
}
/** 消耗等级（附魔台）：官方只扣等级、保留当前等级内的进度。
 *  等级不足时不做任何改动并返回 false；创造模式不扣（返回 true）。 */
export function spendLevels(n: number): boolean {
  const cost = Math.max(0, Math.floor(n));
  if (cost === 0) return true;
  if (creative) return true;
  const level = levelFromXp(xpTotal);
  if (level < cost) return false;
  const into = xpTotal - xpForLevel(level);
  const target = level - cost;
  const span = Math.max(1, xpToNext(target));
  xpTotal = xpForLevel(target) + Math.min(into, span - 1);
  xpFrac = 0;
  markSaveDirty();
  refreshXpUI();
  return true;
}

/* ============================================================
   HUD：经验条 + 等级数字（单画布，官方位置在快捷栏正上方）
============================================================ */
const XP_W = 384, XP_H = 20;
/* 无头契约测试（node 直跑）没有 DOM：取不到元素时 HUD 部分整体跳过。 */
const xpCanvas = typeof document !== 'undefined'
  ? document.getElementById('xpBar') as HTMLCanvasElement | null
  : null;
let lastXpKey = '';
/** 上次写入的 display 值（模块级记忆）。
 *  原实现每帧读 xpCanvas.style.display 再比较 —— 这是「读-改-写」混合，
 *  读 inline style 会强制浏览器重算样式（每帧一次 layout thrash 诱因）。 */
let lastXpDisplay = '';
function refreshXpUI() { lastXpKey = ''; }
/** 每帧调用；按「等级 + 进度百分比」脏检查，未变化时零绘制。 */
export function updateXpUI() {
  if (!xpCanvas) return;
  const show = !creative && !dead;
  const want = show ? 'block' : 'none';
  if (lastXpDisplay !== want) { lastXpDisplay = want; xpCanvas.style.display = want; }
  if (!show) { lastXpKey = 'hidden'; return; }
  const { level, into, need } = levelProgress(xpTotal);
  const pct = Math.round((into / need) * 200); // 半像素粒度
  const key = level + '|' + pct;
  if (key === lastXpKey) return;
  lastXpKey = key;
  const g = xpCanvas.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, XP_W, XP_H);
  // 等级数字（居中，带描边保证任何背景可读）
  g.font = 'bold 12px Consolas,monospace';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(0,0,0,0.85)';
  g.strokeText(String(level), XP_W / 2, 11);
  g.fillStyle = '#7ef23a';
  g.fillText(String(level), XP_W / 2, 11);
  // 经验条：外框 + 绿色填充（官方 #80FF20 系）
  const y0 = 13, h = 6;
  g.fillStyle = 'rgba(0,0,0,0.62)';
  g.fillRect(0, y0, XP_W, h);
  g.fillStyle = '#2b2b2b';
  g.fillRect(1, y0 + 1, XP_W - 2, h - 2);
  const w = Math.round((XP_W - 2) * Math.min(1, into / need));
  if (w > 0) {
    g.fillStyle = '#7ef23a';
    g.fillRect(1, y0 + 1, w, h - 2);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(1, y0 + 1, w, 1);
  }
}
