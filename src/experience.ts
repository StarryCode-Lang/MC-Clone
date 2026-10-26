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
 *
 * 本模块只做纯数值 + 玩家经验状态 + HUD；不参与世界生成，也不写存档结构（由 save.ts 负责）。
 */
import { COAL_ORE, DIAMOND_ORE, EMERALD_ORE, GOLD_ORE, IRON_ORE, COPPER_ORE, LAPIS_ORE, SAND, COBBLE,
  IT_RAW_IRON, IT_RAW_GOLD, IT_RAW_COPPER, IT_PORK_RAW, IT_BEEF_RAW, IT_COD,
  IT_MUTTON_RAW, IT_CHICKEN_RAW, IT_POTATO } from './blocks';
import { creative, dead } from './config';
import { markSaveDirty } from './savedata';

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
  return 0;
}
export const MOB_XP_HOSTILE = 5;
/** 击杀经验：敌对生物 5 点；被动生物 1–3 点；幼崽 0（官方：幼年动物不掉经验）。 */
export function mobXp(type: string, baby = false, random: () => number = Math.random): number {
  if (baby) return 0;
  if (type === 'zombie' || type === 'skeleton') return MOB_XP_HOSTILE;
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

/** 加经验。points 可以是小数（熔炼）；创造模式不获得经验。返回实际进账的整数点数。 */
export function addXp(points: number): number {
  if (!Number.isFinite(points) || points <= 0 || creative) return 0;
  const before = xpTotal;
  xpFrac += points;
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
 *  本项目没有经验球实体，因此只清空（边界见 docs/minecraft-alignment.md）。 */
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
function refreshXpUI() { lastXpKey = ''; }
/** 每帧调用；按「等级 + 进度百分比」脏检查，未变化时零绘制。 */
export function updateXpUI() {
  if (!xpCanvas) return;
  const show = !creative && !dead;
  if (xpCanvas.style.display !== (show ? 'block' : 'none')) xpCanvas.style.display = show ? 'block' : 'none';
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
