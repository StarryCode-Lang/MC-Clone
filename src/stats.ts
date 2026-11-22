/* 我的世界 — 网页版
 * 统计（D41；官方 Statistics 简版）：挖掘/放置/合成/击杀/死亡/行走距离/游戏时长。
 *  - 计数器随存档持久化（SaveData.stats 可选字段，旧档缺省 = 全零）。
 *  - 入口：/stats 命令（commands.ts）+ F3 调试面（autotest 可读）。
 *  - 纯计数 + bump 函数，副作用只有 markSaveDirty（节流由调用方决定）。
 *
 * 第18波：分类统计（官方 Statistics 的 Blocks / Items / Mobs 三类分项）。
 *  - 与总计共用同一批调用点：bumpMinedStat(type) 等同时累加总计与分项；
 *  - 分项落档为同对象的扁平键 `b:方块id` / `p:方块id` / `c:物品id` / `k:生物类型`，
 *    沿用 SaveData.stats（Record<string, number>）无需新存档字段，旧档缺省 = 空分项；
 *  - 各分项表有上限（256/128 条），超出后新键不再登记、老键继续累加，防存档膨胀。
 */
import { markSaveDirty } from './savedata';
import { nameOf } from './blocks';

export interface StatBlock {
  mined: number;
  placed: number;
  crafted: number;
  kills: number;
  deaths: number;
  distance: number;   // 米（格）
  playTime: number;   // 秒
  // 第三轮 D63+ 追加（序列化走 Object.keys，旧档缺省自动补零）
  arrowsShot: number;   // 玩家射出箭矢
  shieldBlocks: number; // 盾牌格挡次数
  fishCaught: number;   // 钓鱼收竿次数
}

export const stats: StatBlock = { mined: 0, placed: 0, crafted: 0, kills: 0, deaths: 0, distance: 0, playTime: 0, arrowsShot: 0, shieldBlocks: 0, fishCaught: 0 };

let dirtyT = 0;
/** 增量计数（writeThrough=false 时由每秒 playTime tick 统一落档）。 */
export function bumpStat(key: keyof StatBlock, n = 1): void {
  stats[key] += n;
  if (++dirtyT >= 16) { dirtyT = 0; markSaveDirty(); } // 每 16 次变更落一次档
}

/* ---------------- 第18波：分类统计（Blocks / Items / Mobs） ---------------- */
const MAX_BLOCKENTRIES = 256, MAX_ITEM_ENTRIES = 256, MAX_MOB_ENTRIES = 128;
const minedByType = new Map<number, number>();
const placedByType = new Map<number, number>();
const craftedByType = new Map<number, number>();
const killedByType = new Map<string, number>();

function addTyped<K>(map: Map<K, number>, key: K, n: number, cap: number): void {
  const cur = map.get(key);
  if (cur === undefined && map.size >= cap) return;
  map.set(key, (cur ?? 0) + Math.max(0, Math.floor(n)));
}
/** 挖掘一个方块（同时累加 mined 总计）。 */
export function bumpMinedStat(type: number, n = 1): void { bumpStat('mined', n); addTyped(minedByType, type, n, MAX_BLOCKENTRIES); }
/** 放置一个方块（同时累加 placed 总计）。 */
export function bumpPlacedStat(type: number, n = 1): void { bumpStat('placed', n); addTyped(placedByType, type, n, MAX_BLOCKENTRIES); }
/** 合成产物（同时累加 crafted 总计；times = 合成次数）。 */
export function bumpCraftedStat(type: number, times = 1): void { bumpStat('crafted', times); addTyped(craftedByType, type, times, MAX_ITEM_ENTRIES); }
/** 击杀生物（同时累加 kills 总计；镜像分身等由调用方决定不调用）。 */
export function bumpKillStat(type: string, n = 1): void { bumpStat('kills', n); addTyped(killedByType, type, n, MAX_MOB_ENTRIES); }

export interface StatCategoryEntry { key: string | number; count: number }
export interface StatCategories {
  mined: StatCategoryEntry[];
  placed: StatCategoryEntry[];
  crafted: StatCategoryEntry[];
  kills: StatCategoryEntry[];
}
function topEntries<V>(map: Map<V, number>, limit: number): Array<{ key: V; count: number }> {
  return Array.from(map, ([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count).slice(0, limit);
}
/** 分项统计快照（按次数降序；调试面/契约/UI 共用）。 */
export function statsCategories(limit = 8): StatCategories {
  return {
    mined: topEntries(minedByType, limit),
    placed: topEntries(placedByType, limit),
    crafted: topEntries(craftedByType, limit),
    kills: topEntries(killedByType, limit),
  };
}

/** 每秒推进：游戏时长 + 玩家位移（physicsStep 调用，dt 累计到 1s 结算一次）。 */
let acc = 0;
let lastX = 0, lastZ = 0, lastInit = false;
export function updateStats(dt: number, px: number, pz: number): void {
  acc += dt;
  if (!lastInit) { lastX = px; lastZ = pz; lastInit = true; }
  const dx = px - lastX, dz = pz - lastZ;
  const d = Math.hypot(dx, dz);
  if (d < 2) stats.distance += d; // 传送/骑乘跳变不计入步行距离（简化）
  lastX = px; lastZ = pz;
  if (acc >= 1) {
    stats.playTime += Math.floor(acc);
    acc -= Math.floor(acc);
    markSaveDirty();
  }
}

/** 重置（读档/测试）。 */
export function restoreStats(obj: unknown): void {
  minedByType.clear(); placedByType.clear(); craftedByType.clear(); killedByType.clear();
  if (!obj || typeof obj !== 'object') return;
  const o = obj as Record<string, unknown>;
  for (const k of Object.keys(stats) as Array<keyof StatBlock>) {
    const v = o[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) stats[k] = v;
  }
  // 分项：b:方块id / p:方块id / c:物品id / k:生物类型（非法键/值静默跳过）
  const take = (map: Map<number, number>, prefix: string, cap: number) => {
    for (const key in o) {
      if (!key.startsWith(prefix) || map.size >= cap) continue;
      const id = Number(key.slice(prefix.length));
      const v = Number(o[key]);
      if (Number.isInteger(id) && id >= 0 && id <= 2047 && Number.isFinite(v) && v >= 0) map.set(id, Math.min(1e9, Math.floor(v)));
    }
  };
  take(minedByType, 'b:', MAX_BLOCKENTRIES);
  take(placedByType, 'p:', MAX_BLOCKENTRIES);
  take(craftedByType, 'c:', MAX_ITEM_ENTRIES);
  for (const key in o) {
    if (!key.startsWith('k:') || killedByType.size >= MAX_MOB_ENTRIES) continue;
    const type = key.slice(2);
    const v = Number(o[key]);
    if (type && Number.isFinite(v) && v >= 0) killedByType.set(type, Math.min(1e9, Math.floor(v)));
  }
}
/** 序列化快照（save.ts 全局钩子）：总计 + 扁平分项键。 */
export function snapshotStats(): Record<string, number> {
  const out: Record<string, number> = { ...stats };
  for (const [id, n] of minedByType) out['b:' + id] = n;
  for (const [id, n] of placedByType) out['p:' + id] = n;
  for (const [id, n] of craftedByType) out['c:' + id] = n;
  for (const [type, n] of killedByType) out['k:' + type] = n;
  return out;
}
/** 测试钩子。 */
export function resetStats(): void {
  for (const k of Object.keys(stats) as Array<keyof StatBlock>) stats[k] = 0;
  minedByType.clear(); placedByType.clear(); craftedByType.clear(); killedByType.clear();
  lastInit = false;
}
/** /stats 文本（commands.ts）：总计 + 分类前 3。 */
export function statsText(): string {
  const h = Math.floor(stats.playTime / 3600), m = Math.floor((stats.playTime % 3600) / 60);
  const fmt = (rows: StatCategoryEntry[], name: (k: string | number) => string) =>
    rows.slice(0, 3).map(r => `${name(r.key)}×${r.count}`).join('/') || '—';
  const cat = statsCategories(3);
  return `挖掘 ${stats.mined}（${fmt(cat.mined, k => nameOf(k as number))}） · 放置 ${stats.placed}（${fmt(cat.placed, k => nameOf(k as number))}）`
    + ` · 合成 ${stats.crafted}（${fmt(cat.crafted, k => nameOf(k as number))}） · 击杀 ${stats.kills}（${fmt(cat.kills, k => String(k))}）`
    + ` · 死亡 ${stats.deaths} · 步行 ${Math.round(stats.distance)} 格 · 时长 ${h}h${m}m`
    + ` · 射箭 ${stats.arrowsShot} · 格挡 ${stats.shieldBlocks} · 钓鱼 ${stats.fishCaught}`;
}

/* —— 分类统计钩子（globalThis 注册，调用方只 import bumpStat，不破坏既有契约桩）—— */
(globalThis as Record<string, unknown>).__mcStatsMined = (type: number, n = 1): void => addTyped(minedByType, type, n, MAX_BLOCKENTRIES);
(globalThis as Record<string, unknown>).__mcStatsPlaced = (type: number, n = 1): void => addTyped(placedByType, type, n, MAX_BLOCKENTRIES);
(globalThis as Record<string, unknown>).__mcStatsCrafted = (type: number, times = 1): void => addTyped(craftedByType, type, times, MAX_ITEM_ENTRIES);
(globalThis as Record<string, unknown>).__mcStatsKill = (type: string, n = 1): void => addTyped(killedByType, type, n, MAX_MOB_ENTRIES);

(globalThis as Record<string, unknown>).__statsSerializer = snapshotStats;
(globalThis as Record<string, unknown>).__statsRestorer = restoreStats;