/* 我的世界 — 网页版
 * 村民声望与八卦（Gossip / Reputation，第18波；官方 /w/Gossip、/w/Trading 实抓口径）：
 *  - 每个村民（本项目的身份键 = 确定性 tradeSeed）对玩家记录 5 类八卦；
 *  - 每类有 gain / decay（每 20 分钟）/ share cost / max / multiplier，声望 = Σ value × multiplier；
 *  - 交易价格：p = ⌊base × (1 + mult × max(0, demand))⌋ − ⌊mult × reputation⌋ − 英雄折扣；
 *    Java 口径允许负声望抬高价格（Bedrock 才把声望下限压到 0）——本项目取 Java 口径。
 *  - 治愈僵尸村民 = major_positive（永久、不可传播）；村民被杀 = 附近目击村民
 *    major_negative；攻击村民 = minor_negative；成交 = trading。
 *
 * 纯数据 + 纯函数 + 模块级登记表（node 契约可直跑，无 DOM/Three 依赖）。
 * 落档经 save.ts 全局钩子（__gossipSerializer/__gossipRestorer）。
 */

import { markSaveDirty } from './savedata';

export type GossipType = 'trading' | 'major_positive' | 'minor_positive' | 'minor_negative' | 'major_negative';
export interface GossipDef {
  /** 每次来源事件的增量 */
  gain: number;
  /** 每 20 分钟衰减量（0 = 永不衰减） */
  decay: number;
  /** 传播给其他村民时扣减的量（大于 max 时永远不可传播，官方 major_positive） */
  share: number;
  /** 单类上限 */
  max: number;
  /** 声望权重（负值 = 负面） */
  mult: number;
}
/** 顺序固定（落档数组按下标解码）：trading / major_positive / minor_positive / minor_negative / major_negative。 */
export const GOSSIP_TYPES: readonly GossipType[] = ['trading', 'major_positive', 'minor_positive', 'minor_negative', 'major_negative'];
export const GOSSIP: Readonly<Record<GossipType, GossipDef>> = {
  trading:         { gain: 4,  decay: 2,  share: 20,  max: 25,  mult: 1 },
  major_positive:  { gain: 20, decay: 0,  share: 100, max: 20,  mult: 5 },
  minor_positive:  { gain: 25, decay: 1,  share: 5,   max: 25,  mult: 1 },
  minor_negative:  { gain: 25, decay: 20, share: 20,  max: 200, mult: -1 },
  major_negative:  { gain: 25, decay: 10, share: 10,  max: 100, mult: -5 },
};
/** 八卦衰减周期（秒）：官方每 20 分钟（24000 tick）。 */
export const GOSSIP_DECAY_SECONDS = 1200;
/** 村民交谈/目击传播半径（格）：杀村民时 16 格内目击者获得 major_negative（官方 16 格盒）。 */
export const GOSSIP_WITNESS_RADIUS = 16;
/** 治愈传播：治愈者本人 major_positive，附近村民 minor_positive（官方 Java 治愈 → 附近获得小额折扣）。 */
export const GOSSIP_CURE_SPREAD_RADIUS = 16;

const TYPE_INDEX: ReadonlyMap<GossipType, number> = new Map(GOSSIP_TYPES.map((t, i) => [t, i] as const));

/** 单村民的八卦向量（长度 5，下标见 GOSSIP_TYPES）。 */
type GossipRow = [number, number, number, number, number];
const records = new Map<number, GossipRow>();
let decayAcc = 0;

function rowOf(seed: number): GossipRow {
  const k = seed | 0;
  let r = records.get(k);
  if (!r) { r = [0, 0, 0, 0, 0]; records.set(k, r); }
  return r;
}
function clampValue(type: GossipType, v: number): number {
  return Math.max(0, Math.min(GOSSIP[type].max, Math.round(v)));
}
/** 登记一次八卦来源（n = 事件次数；值按 gain × n 累加并钳到单类上限）。 */
export function addGossip(seed: number, type: GossipType, n = 1): number {
  const i = TYPE_INDEX.get(type);
  if (i === undefined) return 0;
  const row = rowOf(seed);
  row[i] = clampValue(type, row[i] + GOSSIP[type].gain * Math.max(0, Math.floor(n)));
  markSaveDirty();
  return row[i];
}
/** 直接设置单类值（读档/测试用；0..max 钳制）。 */
export function setGossip(seed: number, type: GossipType, value: number): void {
  const i = TYPE_INDEX.get(type);
  if (i !== undefined) { rowOf(seed)[i] = clampValue(type, value); markSaveDirty(); }
}
/** 单类当前值。 */
export function gossipValue(seed: number, type: GossipType): number {
  const i = TYPE_INDEX.get(type);
  return i === undefined ? 0 : (records.get(seed | 0)?.[i] ?? 0);
}
/** 声望总值 = Σ value × multiplier（正 = 好声望，负 = 坏声望）。 */
export function reputationOf(seed: number): number {
  const row = records.get(seed | 0);
  if (!row) return 0;
  let sum = 0;
  for (let i = 0; i < GOSSIP_TYPES.length; i++) {
    if (row[i] > 0) sum += row[i] * GOSSIP[GOSSIP_TYPES[i]].mult;
  }
  return sum;
}
/** 价格修正量（官方 ⌊m × reputation⌋；正声望为降价，负声望为涨价）。 */
export function reputationPriceDelta(base: number, multiplier: number, reputation: number): number {
  if (!Number.isFinite(base) || !Number.isFinite(multiplier) || !Number.isFinite(reputation)) return 0;
  return Math.floor(multiplier * reputation);
}
/** 村民 B 从 A 传播八卦（每类按 share cost 扣减；major_positive 的 share > max → 永不传播）。 */
export function shareGossip(fromSeed: number, toSeed: number): void {
  if ((fromSeed | 0) === (toSeed | 0)) return;
  const from = records.get(fromSeed | 0);
  if (!from) return;
  const to = rowOf(toSeed);
  for (let i = 0; i < GOSSIP_TYPES.length; i++) {
    const type = GOSSIP_TYPES[i];
    const def = GOSSIP[type];
    if (from[i] <= 0 || def.share > def.max) continue;
    const shared = from[i] - def.share;
    if (shared > 0) to[i] = clampValue(type, to[i] + shared);
  }
  markSaveDirty();
}
/** 一次衰减（纯函数端点）：每类减去 decay，重大正面永不衰减；返回被清空的记录数。 */
export function decayGossip(): number {
  let cleared = 0, changed = false;
  for (const [seed, row] of records) {
    for (let i = 0; i < GOSSIP_TYPES.length; i++) {
      const def = GOSSIP[GOSSIP_TYPES[i]];
      if (def.decay > 0 && row[i] > 0) { row[i] = Math.max(0, row[i] - def.decay); changed = true; }
    }
    if (row.every(v => v === 0)) { records.delete(seed); cleared++; }
  }
  if (changed) markSaveDirty();
  return cleared;
}
/** 每帧/每拍推进（累计 1200s 触发一次衰减；节拍由 main 的仿真循环驱动，成本 O(登记数)）。 */
export function updateGossip(dt: number): void {
  if (!(dt > 0)) return;
  decayAcc += dt;
  if (decayAcc < GOSSIP_DECAY_SECONDS) return;
  decayAcc -= GOSSIP_DECAY_SECONDS;
  decayGossip();
}
/** 测试/读档：清空全部记录与衰减计时。 */
export function resetGossip(): void { records.clear(); decayAcc = 0; }
/** 当前登记村民数（调试/契约用）。 */
export function gossipSize(): number { return records.size; }

/** 落档：[[seed, [trading, major+, minor+, minor-, major-]], ...]（空表 → undefined）。 */
export function serializeGossip(): Array<[number, number[]]> | undefined {
  const out: Array<[number, number[]]> = [];
  for (const [seed, row] of records) {
    if (out.length >= 256) break;
    if (row.every(v => v === 0)) continue;
    out.push([seed, row.slice()]);
  }
  return out.length ? out : undefined;
}
/** 读档：只接受长度 5 的数值行，逐类钳制；旧档无该字段 → 全空。 */
export function restoreGossip(obj: unknown): void {
  records.clear();
  decayAcc = 0;
  if (!Array.isArray(obj)) return;
  for (const e of obj) {
    if (!Array.isArray(e) || e.length !== 2 || !Array.isArray(e[1]) || e[1].length !== GOSSIP_TYPES.length) continue;
    const seed = Number(e[0]);
    if (!Number.isFinite(seed)) continue;
    if (records.size >= 256) break;
    const row: GossipRow = [0, 0, 0, 0, 0];
    for (let i = 0; i < GOSSIP_TYPES.length; i++) {
      const v = Number(e[1][i]);
      if (Number.isFinite(v) && v > 0) row[i] = clampValue(GOSSIP_TYPES[i], v);
    }
    records.set(seed | 0, row);
  }
}

(globalThis as Record<string, unknown>).__gossipSerializer = serializeGossip;
(globalThis as Record<string, unknown>).__gossipRestorer = restoreGossip;