/* 我的世界 — 网页版
 * 钓鱼纯规则（无 DOM / 无运行时状态）：等待时长与战利品三档掷骰。
 *
 * 官方依据（minecraft.wiki/w/Fishing，2026-10-31 经 https://r.jina.ai 实抓）：
 * - 等待：基础 5–30 秒随机；**饵钓（Lure）每级 −5 秒**，下限 0.25 秒。
 * - 战利品三档：**宝藏 5%**（海之眷顾每级 +2.1%）、**垃圾 10%**（每级 −1.95%）、其余为鱼。
 * - 本项目只有鳕鱼（无鲑鱼/河豚/热带鱼），宝藏与垃圾池取官方表里已有物品的近似子集。
 *
 * 与 brew_rules / redstone_rules / mobrules 同层：interaction 只负责抛竿计时与掉落，
 * 数值与掷骰在这里，node 契约测试可直接加载。
 */
import { IT_BONE, IT_BOOK, IT_BOW, IT_COD, IT_DISC, IT_ENCH_BOOK, IT_FLESH, IT_LEATHER, IT_PUFFERFISH, IT_ROD, IT_SADDLE, IT_SALMON, IT_STICK, IT_STRING, IT_TRIDENT, IT_TROPICAL_FISH } from './blocks';

/** 基础等待下限 / 上限（秒）。 */
export const FISH_WAIT_MIN = 5, FISH_WAIT_MAX = 30;
/** 饵钓每级减少的等待秒数。 */
export const LURE_SECONDS = 5;
/** 等待下限（秒）：饵钓堆到 III 时不会低于此值。 */
export const WAIT_FLOOR = 0.25;
/** 宝藏基础概率 / 每级海之眷顾加成；垃圾基础概率 / 每级衰减。 */
export const TREASURE_BASE = 0.05, TREASURE_PER_LUCK = 0.021;
export const JUNK_BASE = 0.10, JUNK_PER_LUCK = 0.0195;

/** 宝藏池（官方 Treasure 表的已有物品近似：弓/附魔书/钓鱼竿/鞍/唱片/书；D104 加入三叉戟——
 *  官方三叉戟只能由溺水尸掉落，本项目无溺水尸，以宝藏池替代来源，边界见 alignment）。 */
export const FISHING_TREASURE: readonly number[] = [IT_BOW, IT_ENCH_BOOK, IT_ROD, IT_SADDLE, IT_DISC, IT_BOOK, IT_TRIDENT];
/** 垃圾池（官方 Junk 表的已有物品近似：皮革/骨头/线/木棍/腐肉；无皮革帽靴与墨囊，边界）。 */
export const FISHING_JUNK: readonly number[] = [IT_LEATHER, IT_BONE, IT_STRING, IT_STICK, IT_FLESH];

/** 本次抛竿的等待秒数（lure = 饵钓等级；random 可注入便于测试端点）。 */
export function fishingWaitSeconds(lure: number, random: () => number = Math.random): number {
  const lv = Math.max(0, Math.floor(lure));
  return Math.max(WAIT_FLOOR, FISH_WAIT_MIN + random() * (FISH_WAIT_MAX - FISH_WAIT_MIN) - LURE_SECONDS * lv);
}

export type FishingTier = 'treasure' | 'junk' | 'fish';

/** 战利品档位：先判宝藏，再判垃圾，其余为鱼（区间端点与官方百分比一致）。 */
export function fishingTier(luck: number, random: () => number = Math.random): FishingTier {
  const lv = Math.max(0, Math.floor(luck));
  const treasure = TREASURE_BASE + TREASURE_PER_LUCK * lv;
  const junk = Math.max(0, JUNK_BASE - JUNK_PER_LUCK * lv);
  const r = random();
  if (r < treasure) return 'treasure';
  if (r < treasure + junk) return 'junk';
  return 'fish';
}

/** D144 官方宝藏权重近似（/w/Fishing Java loot：弓/附魔书/钓竿各 1/6，其余更低）：
 *  弓 5 / 附魔书 5 / 钓竿 5 / 鞍 2 / 唱片 2 / 三叉戟 2 / 书 1（名牌/鹦鹉螺壳不在注册表，边界）。 */
export const FISHING_TREASURE_WEIGHTS: ReadonlyArray<readonly [number, number]> = [
  [IT_BOW, 5], [IT_ENCH_BOOK, 5], [IT_ROD, 5],
  [IT_SADDLE, 2], [IT_DISC, 2], [IT_TRIDENT, 2], [IT_BOOK, 1],
];

/** D193-195 官方 Fish 档内部分布（/w/Fishing Java loot）：鳕鱼 60% / 鲑鱼 25% / 河豚 13% / 热带鱼 2%。 */
export const FISH_WEIGHTS: ReadonlyArray<readonly [number, number]> = [
  [IT_COD, 60], [IT_SALMON, 25], [IT_PUFFERFISH, 13], [IT_TROPICAL_FISH, 2],
];

/** 按档位从池里取一件（random 与档位判定分开调用，便于测试注入序列）。 */
export function fishingItem(tier: FishingTier, random: () => number = Math.random): number {
  if (tier === 'treasure') {
    let r = random() * FISHING_TREASURE_WEIGHTS.reduce((a, x) => a + x[1], 0);
    for (const [t, w] of FISHING_TREASURE_WEIGHTS) if ((r -= w) < 0) return t;
    return IT_BOOK;
  }
  if (tier === 'junk') return FISHING_JUNK[Math.floor(random() * FISHING_JUNK.length) % FISHING_JUNK.length];
  // R7-A：四鱼加权（官方 Fish 档内部分布，见 FISH_WEIGHTS）
  let r = random() * FISH_WEIGHTS.reduce((a, x) => a + x[1], 0);
  for (const [t, w] of FISH_WEIGHTS) if ((r -= w) < 0) return t;
  return IT_COD;
}
