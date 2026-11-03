/* 我的世界 — 网页版
 * 统计（D41；官方 Statistics 简版）：挖掘/放置/合成/击杀/死亡/行走距离/游戏时长。
 *  - 计数器随存档持久化（SaveData.stats 可选字段，旧档缺省 = 全零）。
 *  - 入口：/stats 命令（commands.ts）+ F3 调试面（autotest 可读）。
 *  - 纯计数 + bump 函数，副作用只有 markSaveDirty（节流由调用方决定）。
 */
import { markSaveDirty } from './savedata';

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
  if (!obj || typeof obj !== 'object') return;
  const o = obj as Partial<Record<keyof StatBlock, unknown>>;
  for (const k of Object.keys(stats) as Array<keyof StatBlock>) {
    const v = o[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) stats[k] = v;
  }
}
/** 序列化快照（save.ts 全局钩子）。 */
export function snapshotStats(): StatBlock { return { ...stats }; }
/** 测试钩子。 */
export function resetStats(): void {
  for (const k of Object.keys(stats) as Array<keyof StatBlock>) stats[k] = 0;
  lastInit = false;
}
/** /stats 文本（commands.ts）。 */
export function statsText(): string {
  const h = Math.floor(stats.playTime / 3600), m = Math.floor((stats.playTime % 3600) / 60);
  return `挖掘 ${stats.mined} · 放置 ${stats.placed} · 合成 ${stats.crafted} · 击杀 ${stats.kills} · 死亡 ${stats.deaths} · 步行 ${Math.round(stats.distance)} 格 · 时长 ${h}h${m}m`
    + ` · 射箭 ${stats.arrowsShot} · 格挡 ${stats.shieldBlocks} · 钓鱼 ${stats.fishCaught}`;
}

(globalThis as Record<string, unknown>).__statsSerializer = snapshotStats;
(globalThis as Record<string, unknown>).__statsRestorer = restoreStats;
