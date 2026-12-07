/* 存档分段（增量落盘）——落盘格式与切分规则
 *
 * 背景：原先每次自动存档把整份 SaveData 作为**单条 IndexedDB 记录**写进 slots 槽，
 *      备份轮转又把同一份完整数据写进 backups 的 3 个滚动槽之一 → 每次存档 2 次全量写。
 *      实测（400 区块 × 32 格编辑的世界）：单份 JSON 121 KB，其中区块编辑表占 120.6 KB（99.4%），
 *      一次自动存档实际写入 ≈ 242 KB（主档 + 备份）。
 *
 * 本模块只描述**格式与纯函数**（零副作用、可被 node 单测直接加载）：
 *   固定段（meta / player / blocks / world）+ 区块编辑表按「分片」再拆一层。
 *
 * 为什么编辑表要再分片：编辑表是唯一的大块（>99% 体积），若只按「整份 edits 一个段」落盘，
 *   改一格仍要重写 120 KB —— 等于没分块。因此 edits 按 chunkKey 哈希到 32 个分片，
 *   每个分片一条清单记录（列出本片各区块的指纹）+ 每个区块一条记录：
 *   改一格 → 只重写 1 条区块记录 + 1 条分片清单 + 1 条总清单。
 *
 * 落盘布局（沿用既有 IndexedDB 库 mc-saves 与既有 store，不升库版本）：
 *   store 'slots'（prefix = mc2:<slot>）：
 *     <slot>                     ← 旧版「单条大记录」（ver 1..4 完整 SaveData），保留读兼容
 *     <prefix>:manifest          ← 总清单（ver/seed/worldStyle/savedAt + 固定段指纹 + 分片清单指纹）
 *     <prefix>:seg:<segId>       ← 固定段记录 { v, seg, fp, data }
 *     <prefix>:em:<shard>        ← 编辑分片清单 { v, shard, segs: {chunkKey: fp} }
 *     <prefix>:ec:<shard>:<key>  ← 区块编辑记录 { v, shard, key, fp, data: number[] }
 *   store 'backups'（prefix = mc2b:<n>）：同上，n = 1..3 滚动备份槽。
 *
 * 原子性：同一次存档的**所有 put + 清单写在同一个 IndexedDB 事务**里 ——
 *   事务要么整体提交、要么整体回滚，因此「段数据 + 清单」不会出现半新半旧的混合态。
 *   读档同样在一个只读事务里取总清单 + 全部记录，保证读到的是同一时刻的快照。
 *
 * 兼容策略：
 *   - 读到 <prefix>:manifest → 走分段路径；读不到 → 回退旧的单条大记录（loadGame 行为不变）。
 *   - 首次分段写入成功后删除旧的单条大记录（完成迁移）；旧备份记录在被同槽分段备份覆盖时删除。
 *   - 读档结果与旧版逐字段一致（分段只是落盘粒度，assembleSave 拼回同一个 SaveData 结构）。
 */

import type { SaveData } from '../types';

/** 分段清单 / 记录记录的格式版本（与 SaveData.ver 无关：这是落盘布局版本）。 */
export const SAVE_SEGMENT_FORMAT = 1 as const;

/** 编辑分片数量（2 的幂：按 chunkKey 哈希取模）。32 片 → 世界变大时分片清单也不会爆大。 */
export const EDIT_SHARD_COUNT = 32;

/** 段定义：id 为落盘键名的一部分，keys 为该段承载的 SaveData 字段。 */
export interface SegmentDef {
  id: string;
  keys: readonly (keyof SaveData)[];
}

/* 固定段划分（4 段）：
 *   meta   —— 世界元信息 + 规则 + 统计/成就/交易等小字段（每次存档基本都会变，但体积很小）
 *   player —— 玩家状态 + 物品栏/装备/光标堆（随身物品，改动频繁但体积小）
 *   blocks —— 方块实体集合（箱子/熔炉/酿造/发射器/漏斗/合成器/观察者/展示框/告示牌/画/拴绳桩）
 *   world  —— 实体快照 + 流体流动层级 + 状态效果
 * 注意：edits（区块编辑表）**不在**固定段里 —— 它按区块分片单独落盘（见 EDIT_SHARD_COUNT）。 */
export const SAVE_SEGMENTS: readonly SegmentDef[] = [
  {
    id: 'meta',
    keys: [
      'ver', 'seed', 'worldStyle', 'savedAt', 'sel', 'creative', 'difficulty', 'dayTime', 'weather',
      'respawn', 'rest', 'markers', 'home', 'rules', 'crossbow', 'crafted', 'stats', 'tradeXp',
      'tradeState', 'raidState', 'gossip', 'achv',
    ],
  },
  { id: 'player', keys: ['player', 'inv', 'bp', 'armor', 'cursorStack', 'heldOverflow'] },
  {
    id: 'blocks',
    keys: [
      'chests', 'furnaces', 'campfires', 'brews', 'dispensers', 'hoppers', 'crafters', 'observers',
      'frames', 'frameRot', 'signs', 'paintings', 'leashKnots',
    ],
  },
  { id: 'world', keys: ['entities', 'fluid', 'effects'] },
];

/** 单段载荷：该段拥有的 SaveData 字段子集。 */
export type SegmentPayload = Partial<SaveData>;

/** 固定段记录。fp = 该段内容指纹（结构哈希，64 位十六进制）。 */
export interface SegmentRecord {
  v: typeof SAVE_SEGMENT_FORMAT;
  seg: string;
  fp: string;
  data: SegmentPayload;
}

/** 编辑分片清单：分片内各区块键 → 该区块内容指纹。fp = 本清单自身的指纹（总清单里记录它）。 */
export interface EditShardManifest {
  v: typeof SAVE_SEGMENT_FORMAT;
  shard: number;
  fp: string;
  segs: Record<string, string>;
}

/** 区块编辑记录：单个区块的扁平编辑数组 [i0,t0,i1,t1,...]。 */
export interface EditChunkRecord {
  v: typeof SAVE_SEGMENT_FORMAT;
  shard: number;
  key: string;
  fp: string;
  data: number[];
}

/** 总清单：固定段指纹 + 编辑分片清单指纹。 */
export interface SaveManifest {
  v: typeof SAVE_SEGMENT_FORMAT;
  ver: SaveData['ver'];
  seed: number;
  worldStyle?: string;
  /** 世界家族（natural/fantasy/nether/end）；旧分段清单缺省 → 读档按槽位推断。 */
  family?: string;
  savedAt: number;
  segs: Record<string, string>;
  shards: Record<string, string>;
}

/* —— 键名（带版本前缀，避开旧版单条大记录的键） —— */
export const slotPrefix = (slot: string): string => `mc2:${slot}`;
/** 备份前缀按世界家族隔离：自然 / 奇观 / 下界 / 末地的滚动备份互不覆盖。 */
export const backupPrefix = (family: string, n: number): string => `mc2b:${family}:${n}`;
export const manifestKey = (prefix: string): string => `${prefix}:manifest`;
export const segKey = (prefix: string, segId: string): string => `${prefix}:seg:${segId}`;
export const editShardKey = (prefix: string, shard: number): string => `${prefix}:em:${shard}`;
export const editChunkKey = (prefix: string, shard: number, chunkKey: string): string => `${prefix}:ec:${shard}:${chunkKey}`;

/* —— 纯函数：切分 / 拼回 / 分片 —— */

/** chunkKey（形如 "12,-34"）→ 分片号（FNV-1a 变体取模；只做分布，不做安全）。 */
export function shardOf(chunkKey: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < chunkKey.length; i++) {
    h = Math.imul(h ^ chunkKey.charCodeAt(i), 16777619) >>> 0;
  }
  return h % EDIT_SHARD_COUNT;
}

/** 把整份 SaveData 切成「固定段载荷 + 编辑表」。 */
export function splitSave(data: SaveData): { segs: Record<string, SegmentPayload>; edits: Record<string, number[]> } {
  const segs: Record<string, SegmentPayload> = {};
  for (const def of SAVE_SEGMENTS) {
    const payload: Record<string, unknown> = {};
    let has = false;
    for (const key of def.keys) {
      if (!Object.prototype.hasOwnProperty.call(data, key)) continue;
      payload[key as string] = (data as unknown as Record<string, unknown>)[key as string];
      has = true;
    }
    if (has) segs[def.id] = payload as SegmentPayload;
  }
  const edits: Record<string, number[]> = {};
  const raw = data.edits;
  if (raw && typeof raw === 'object') {
    for (const key of Object.keys(raw)) {
      const arr = (raw as Record<string, number[]>)[key];
      if (Array.isArray(arr)) edits[key] = arr;
    }
  }
  return { segs, edits };
}

/** 编辑表按键分片：分片号 → { chunkKey: 编辑数组 }。 */
export function groupEditsByShard(edits: Record<string, number[]>): Map<number, Record<string, number[]>> {
  const out = new Map<number, Record<string, number[]>>();
  for (const key of Object.keys(edits)) {
    const shard = shardOf(key);
    let bucket = out.get(shard);
    if (!bucket) { bucket = {}; out.set(shard, bucket); }
    bucket[key] = edits[key];
  }
  return out;
}

/**
 * 把固定段载荷 + 编辑分片拼回完整 SaveData。
 * savedAt 以总清单为准（meta 段里的 savedAt 可能因「指纹忽略时间戳」而过期）。
 */
export function assembleSave(
  manifest: Pick<SaveManifest, 'ver' | 'seed' | 'worldStyle' | 'savedAt'>,
  segs: Record<string, SegmentPayload>,
  edits: Record<string, number[]>,
): SaveData {
  const out: Record<string, unknown> = {};
  for (const def of SAVE_SEGMENTS) {
    const payload = segs[def.id];
    if (!payload) continue;
    for (const key of def.keys) {
      if (!Object.prototype.hasOwnProperty.call(payload, key)) continue;
      out[key as string] = (payload as unknown as Record<string, unknown>)[key as string];
    }
  }
  out['edits'] = edits;
  out['ver'] = manifest.ver;
  out['seed'] = manifest.seed;
  if (manifest.worldStyle !== undefined) out['worldStyle'] = manifest.worldStyle;
  out['savedAt'] = manifest.savedAt;
  return out as unknown as SaveData;
}

/** 段 id 列表（顺序稳定）。 */
export const segmentIds = (): string[] => SAVE_SEGMENTS.map((s) => s.id);
