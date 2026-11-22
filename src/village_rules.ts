/* 我的世界 — 网页版
 * 村民经济与袭击的纯规则（第18波；官方 /w/Breeding、/w/Zombie_Villager、/w/Wandering_Trader、
 * /w/Iron_Golem 实抓口径）。无 DOM / Three / 游戏状态依赖，node 契约可直跑。
 *
 * 覆盖：
 *  - 村民繁殖：营养值（面包 4 / 胡萝卜·马铃薯·甜菜根 1，阈值 12）、5 分钟冷却、20 分钟成年；
 *    本项目以「村庄房屋数」作为人口上限（官方 Java 用未认领床，本项目村庄房屋无床方块，
 *    边界见 alignment），繁殖成功消耗 12 营养。
 *  - 僵尸村民：20 HP、治愈需虚弱 + 金苹果、转化 180–300 秒（每只掷定）；治愈给予永久
 *    major_positive 声望（gossip.ts）。
 *  - 流浪商人：40 分钟（2400 秒）消失、入夜饮隐身药水 / 白天饮牛奶、2 只行商羊驼。
 *  - 村庄人口与铁傀儡：人口 ≥ 5 且 16 格内无傀儡 → 自然生成（官方 Java 村民召唤的简化）。
 */
import { IT_BREAD, IT_BEETROOT, IT_CARROT, IT_POTATO } from './blocks';

/* ---------------- 职业权威表（trading_rules / mob_save 共用，避免镜像漂移） ---------------- */
export const PROFESSIONS = ['farmer', 'librarian', 'shepherd', 'cartographer', 'butcher', 'cleric', 'mason', 'fisherman', 'leatherworker', 'fletcher', 'toolsmith', 'weaponsmith', 'armorer'] as const; // R13-D/E 十二职业 + 第18波盔甲匠
export type Profession = typeof PROFESSIONS[number];
export const PROFESSION_NAMES: Record<Profession, string> = {
  farmer: '农民', librarian: '图书管理员', shepherd: '牧羊人', cartographer: '制图师',
  butcher: '屠夫', cleric: '牧师', mason: '石匠',
  fisherman: '渔夫', leatherworker: '皮匠', fletcher: '制箭师', toolsmith: '工具匠', weaponsmith: '武器匠',
  armorer: '盔甲匠',
};
/** 职业名闸口（工作站/存档来的字符串 → 合法职业；非法返回 null）。 */
export function asProfession(value: string | null | undefined): Profession | null {
  return value && (PROFESSIONS as readonly string[]).includes(value) ? value as Profession : null;
}

/* ---------------- 村民繁殖 ---------------- */
/** 官方营养值：面包 4、胡萝卜/马铃薯/甜菜根各 1（/w/Breeding）。 */
export const VILLAGER_NUTRITION: Readonly<Record<number, number>> = {
  [IT_BREAD]: 4,
  [IT_CARROT]: 1,
  [IT_POTATO]: 1,
  [IT_BEETROOT]: 1,
};
/** 成为「愿意繁殖」所需营养（官方 12）。 */
export const VILLAGER_WILLING_POINTS = 12;
/** 两种可接受的喂食物品列表（interaction 用来判定右键喂食）。 */
export const VILLAGER_FOOD_ITEMS: ReadonlySet<number> = new Set([IT_BREAD, IT_CARROT, IT_POTATO, IT_BEETROOT]);
export function isVillagerFood(item: number): boolean { return VILLAGER_FOOD_ITEMS.has(item); }
export function nutritionOf(item: number): number { return VILLAGER_NUTRITION[item] ?? 0; }
/** 喂食结算：返回新的营养点数 + 是否达到愿意阈值（达到 12 时进入求爱）。
 *  官方在繁殖时扣除 12 点；本项目在喂到 12 点时立即进入求爱、繁殖成功时清零。 */
export function villagerFeed(points: number, item: number): { points: number; willing: boolean } {
  const p = Math.max(0, Math.min(VILLAGER_WILLING_POINTS, Math.floor(points) + nutritionOf(item)));
  return { points: p, willing: p >= VILLAGER_WILLING_POINTS };
}
/** 繁殖后冷却（官方 5 分钟）。 */
export const VILLAGER_BREED_COOLDOWN = 300;
/** 幼年村民成年时间（官方 20 分钟）。 */
export const VILLAGER_BABY_GROW_SECONDS = 1200;
/** 每栋村庄房屋支持的人口（项目口径：村庄生成 6–9 栋房，见 worldgen.villageCenter.n）。 */
export const VILLAGER_POP_PER_HOUSE = 1;
/** 单村庄人口硬上限（防实体数失控；与全局 mobs < 30 上限共同约束）。 */
export const VILLAGE_POPULATION_MAX = 10;
/** 村庄人口上限：房屋数 × 每栋人口，钳到 2..10。 */
export function villagePopulationCap(houses: number): number {
  const h = Number.isFinite(houses) ? Math.max(1, Math.trunc(houses)) : 1;
  return Math.max(2, Math.min(VILLAGE_POPULATION_MAX, h * VILLAGER_POP_PER_HOUSE));
}
/** 是否允许再繁殖一只（人口 < 上限）。 */
export function canVillageBreed(population: number, houses: number): boolean {
  return Math.max(0, Math.trunc(population)) < villagePopulationCap(houses);
}

/* ---------------- 村庄敌对生成表（声明式；每 2.2s 一拍，规则数固定） ----------------
 * 官方 /w/Zombie_Villager：僵尸村民由僵尸自然生成（村庄附近 5% 口径）。本项目只保留村庄夜间
 * 一条规则（cap 2），不新增逐规则 mobs.filter。 */
export interface VillageSpawnRule { type: string; cap: number; chance: number; nightOnly: boolean }
export const VILLAGE_SPAWN_RULES: readonly VillageSpawnRule[] = [
  { type: 'zombie_villager', cap: 2, chance: 0.05, nightOnly: true },
];

/* ---------------- 僵尸村民与治愈 ---------------- */
/** 僵尸村民生命值（官方 20 HP；普通僵尸 12 是本项目口径）。 */
export const ZOMBIE_VILLAGER_HEALTH = 20;
/** 治愈转化时间区间（官方 3600–6000 tick = 180–300 秒）。 */
export const CURE_SECONDS_MIN = 180, CURE_SECONDS_MAX = 300;
/** 掷定转化时间（注入 random 可测端点）。 */
export function cureSeconds(random: () => number = Math.random): number {
  const r = Math.max(0, Math.min(0.999999, random()));
  return CURE_SECONDS_MIN + Math.floor(r * (CURE_SECONDS_MAX - CURE_SECONDS_MIN + 1));
}
/** 虚弱效果判定（僵尸村民必须带 Weakness；本项目以 weakT > 0 表示）。 */
export function canCureZombieVillager(weakT: number): boolean { return weakT > 0; }
/** 治愈后村民职业恢复（官方：治愈后恢复原职业；无原职业时按环境重新认领工作站）。 */
export function curedProfession(prof?: string | null): string | null { return prof ?? null; }

/* ---------------- 流浪商人 ---------------- */
/** 消失时间：官方 Java 48000 tick = 40 分钟 = 2400 秒。 */
export const TRADER_DESPAWN_SECONDS = 2400;
/** 行商羊驼数量（官方 2 只，拴绳牵引）。 */
export const TRADER_LLAMA_COUNT = 2;
/** 夜晚判定（与 mobrules.skyLightFactor 同一白天段 1000–11500）。 */
export function traderShouldTurnInvisible(dayT: number): boolean {
  const t = ((dayT % 24000) + 24000) % 24000;
  return t < 1000 || t > 11500;
}
/** 白天是否应饮牛奶解除隐身。 */
export function traderShouldDrinkMilk(dayT: number): boolean { return !traderShouldTurnInvisible(dayT); }
/** 隐身/解除隐身的检查节拍（秒；低频，不新增每帧逻辑）。 */
export const TRADER_VISIBILITY_TICK = 5;

/* ---------------- 村庄人口与铁傀儡 ---------------- */
/** 铁傀儡自然生成的最低村庄人口（官方 Java：≥5 名村民参与 gossip / ≥3 名 panic）。 */
export const GOLEM_MIN_POPULATION = 5;
/** 生成检测半径（官方 ±16 格盒；本项目用水平半径近似）。 */
export const GOLEM_DETECT_RADIUS = 16;
/** 16 格内已有傀儡时不再生成（官方「未检测到傀儡」）。 */
export function golemSpawnAllowed(population: number, golemNear: boolean): boolean {
  return population >= GOLEM_MIN_POPULATION && !golemNear;
}
/** 生成尝试间隔（秒）：官方检查 10s 一次 → 项目每 10s 一拍。 */
export const GOLEM_CHECK_SECONDS = 10;
/** 每次检查的生成概率（项目口径；官方无公开常数，取 1/700 每 tick 的量级近似）。 */
export const GOLEM_SPAWN_CHANCE = 0.03;

/* ---------------- 村庄人口登记（纯函数） ---------------- */
/** 村庄 key（home 坐标取整；与 tradeSeed 同源的身份键）。 */
export function villageKeyOf(home: { x: number; z: number } | null | undefined): string {
  return home ? Math.round(home.x) + ',' + Math.round(home.z) : '';
}
/** 由村民列表统计某村庄成年人口（纯函数，消费端每 10s 一拍、只在有 home 的村庄上调用）。 */
export function countVillagePopulation(
  villagers: ReadonlyArray<{ type: string; home?: { x: number; z: number } | null; baby?: boolean }>,
  key: string,
): number {
  let n = 0;
  for (const v of villagers) {
    if (v.type !== 'villager' || v.baby) continue;
    if (villageKeyOf(v.home) === key) n++;
  }
  return n;
}