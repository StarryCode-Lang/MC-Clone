/* 我的世界 — 网页版
 * 生物与战斗规则（纯函数与常量，供 entities / interaction / 契约测试共用）
 *
 * 数值口径（普通难度）：
 * - 僵尸：索敌 35 格、近战命中 3 点、约 1.2s 一次；不能隔墙攻击（官方：僵尸无法穿墙造成伤害）。
 * - 骷髅：有视线且 15 格内才射箭、16 格内追击、普通难度 3s 一箭、箭伤 3.5–5。
 * - 武器：官方 attack speed 决定冷却（剑 1.6、斧 0.8–1.0、镐 1.2、锹/锄 1.0、空手 4.0），
 *   伤害按蓄力缩放 0.2 + 0.8×charge²（官方 Attack cooldown）。
 *
 * Day3 追加：mobDrops 增加可选 looting 形参（抢夺，官方 +1/级、基础上限 +3 封顶、羊毛不受影响）。
 * Day9 追加：羊的 16 色 —— mobDrops 增加可选 color 形参（官方：羊毛掉对应色）；
 *   sheepSpawnColor（官方生成概率表：白 81.836%…粉 0.164%）与 babySheepColor（官方繁殖遗传：
 *   同色→同色、可调和→混合色、否则随机取一亲本）。
 * Day10 追加：难度分级 —— 模块级 difficulty 状态（0 和平 / 1 简单 / 2 普通 / 3 困难，默认普通）+
 *   setDifficulty（含变更监听，entities 用它做和平清场）+ mobMeleeDamage / arrowDamage /
 *   hostileSpawnAllowed 按档取值（既有调用不传档位 = 普通档，行为零回归）。
 * 官方依据：minecraft.wiki/w/Looting 与 /w/Zombie、/w/Skeleton、/w/Cow、/w/Pig、/w/Chicken、
 * /w/Sheep 的掉落表（抢夺 I/II/III 行值）；羊色数值口径 minecraft.wiki/w/Sheep、/w/Dye、/w/Wool；
 * 难度数值口径 minecraft.wiki/w/Difficulty、/w/Zombie、/w/Skeleton、/w/Hunger、/w/Spawn（2026-10 实抓）。
 */
import {
  DYE_MIXES, IT_ARROW, IT_BEEF_RAW, IT_BONE, IT_BONE_MEAL, IT_CARROT, IT_BREAD, IT_BEETROOT, IT_CHICKEN_COOKED, IT_CHICKEN_RAW,
  IT_DYE_BLACK, IT_DYE_BLUE, IT_DYE_BROWN, IT_DYE_CYAN, IT_DYE_GRAY, IT_DYE_GREEN, IT_DYE_LIGHT_BLUE,
  IT_DYE_LIGHT_GRAY, IT_DYE_LIME, IT_DYE_MAGENTA, IT_DYE_ORANGE, IT_DYE_PINK, IT_DYE_PURPLE, IT_DYE_RED,
  IT_DYE_YELLOW, IT_FEATHER, IT_FLESH, IT_FERMENTED_SPIDER_EYE, IT_GLOWSTONE_DUST, IT_GUNPOWDER,
  IT_AXE_I, IT_IRON_INGOT, IT_LEATHER, IT_MUTTON_COOKED, IT_MUTTON_RAW, IT_PORK_RAW, IT_POTATO,
  IT_REDSTONE, IT_SEEDS, IT_SPIDER_EYE, IT_STEAK, IT_PORKCHOP, IT_STRING, IT_WHEAT,
  IT_RABBIT_RAW, IT_RABBIT_HIDE, IT_RABBIT_FOOT, IT_PHANTOM_MEMBRANE,
  IT_GLASS_BOTTLE, IT_SNOWBALL, IT_SUGAR, PLANKS,
  IT_CROSSBOW, IT_HELMET, IT_GOLD_HELMET, IT_DIAMOND_HELMET, IT_INK_SAC, IT_MINECART, IT_TOTEM, IT_EMERALD, IT_SWORD_I, IT_BOW, IT_SKULL_WITHER, IT_SADDLE,
  IT_COD, IT_SALMON, IT_PUFFERFISH, IT_TROPICAL_FISH, IT_PEARL,
  IT_NETHER_WART, IT_BLAZE_POWDER, IT_COPPER_INGOT, IT_HONEY_BOTTLE, IT_SLIME_BALL, IT_ARMOR_STAND, IT_COAL, IT_GOLD_NUGGET,
  IT_SWEET_BERRIES, IT_CRIMSON_FUNGUS, IT_WARPED_FUNGUS, // R80 繁殖食材：甜浆果（狐）/ 绯红·诡异菌（疣猪兽/炽足兽）
  IT_POTION_HEAL, IT_POTION_FIRE_RES, IT_POTION_SPEED, IT_POTION_WATER_BREATHING, IT_STICK, // 第6波女巫药水掉落池（官方 8.5%）
  DANDELION, POPPY, ALLIUM, CORNFLOWER, AZURE_BLUET, OXEYE_DAISY, // R80 蜜蜂繁殖：花（项目已有 6 种染料花，官方 any flower 的项目口径）
  WOOL_BLACK, WOOL_BLUE, WOOL_BROWN, WOOL_CYAN, WOOL_GRAY, WOOL_GREEN, WOOL_LIGHT_BLUE, WOOL_LIGHT_GRAY,
  WOOL_LIME, WOOL_MAGENTA, WOOL_ORANGE, WOOL_PINK, WOOL_PURPLE, WOOL_RED, WOOL_WHITE, WOOL_YELLOW,
  IT_GAPPLE, IT_GOLDEN_CARROT, HAY_BLOCK, CACTUS, WET_SPONGE, // R86 繁殖食材；第10波远古守卫者掉湿海绵
  IT_CHAINMAIL_HELMET, // R86 锁链盔甲来源（官方不可合成；溺尸装备掉落近似）
  IT_HORSE_ARMOR_LEATHER, IT_HORSE_ARMOR_COPPER, IT_HORSE_ARMOR_IRON, IT_HORSE_ARMOR_GOLD, IT_HORSE_ARMOR_DIAMOND, // R86 马铠
  IT_BEETROOT_SEEDS, IT_MELON_SEEDS, IT_PUMPKIN_SEEDS, // R86 鹦鹉驯化：任意种子
  IT_KELP, IT_BAMBOO, // 第9波掉落：海龟海草近似 / 熊猫竹子
  IT_QUARTZ, IT_MAGMA_CREAM, IT_AXE_G, OBSIDIAN, CRYING_OBSIDIAN, // R83 猪灵以物易物/蛮兵掉落
} from './blocks';
// 官方以物易物全表补全（2026-11 数据包 19 项 / 总权重 469）
import { IT_ENCH_BOOK, IT_IRON_BOOTS, IT_SPLASH_FIRE_RES, IT_WATER_BOTTLE,
  IT_IRON_NUGGET, IT_FIRE_CHARGE, IT_DRIED_GHAST, IT_NETHER_BRICK,
  SOUL_SAND, GRAVEL, BLACKSTONE } from './blocks';
import { W9_MOB_BODY, W9_MELEE, W9_BREED_FOOD } from './wonders/wonder_r87_wave9.ts'; // 第9波水陆生物数据
export { W9_SPAWN_RULES } from './wonders/wonder_r87_wave9.ts'; // 第9波声明式生成表（entities 消费；契约直测）
import type { ItemDefinition } from './blocks';

export interface Drop { type: number; count: number }

/* ---------------- 生物数值 ---------------- */
export const ZOMBIE = {
  follow: 35,        // 官方索敌/追踪范围
  reach: 1.6,        // 近战命中距离（玩家半宽 0.3 + 生物半宽，近似官方 3 格中心距）
  damage: 3,         // 普通难度（各档伤害经 mobMeleeDamage('zombie', difficulty) 取官方值）
  cooldown: 1.2,     // 攻击间隔（秒）
  memory: 5,         // 丢失视线后仍朝最后已知位置移动的时间（秒）
} as const;

export const SKELETON = {
  follow: 16,        // 追击侦测
  shootRange: 15,    // 有视线才射击
  minRange: 4,       // 太近不再射（本项目保留后退行为）
  cooldown: 3,       // 普通难度 3s 一箭
  arrowMin: 3.5,     // 普通档箭伤下限（各档区间经 arrowDamage(difficulty) 取值）
  arrowMax: 5,       // 普通档箭伤上限
  aimSpread: 0.06,   // 普通难度命中误差（弧度）
  lead: 0.28,        // 每水平 1 格抬高 0.2 格的重力补偿
} as const;

/** 生物碰撞体（宽 / 高，格）。用于水平移动的 AABB 判定与互相分离。 */
export const MOB_BODY: Record<string, { w: number; h: number }> = {
  pig: { w: 0.62, h: 0.9 },
  sheep: { w: 0.75, h: 1.3 },
  cow: { w: 0.72, h: 1.4 },
  chicken: { w: 0.38, h: 0.7 },
  rabbit: { w: 0.42, h: 0.6 }, // D135 官方 Rabbit：0.4 宽 / 0.5 高近似
  villager: { w: 0.5, h: 1.9 },
  zombie: { w: 0.5, h: 1.9 },
  skeleton: { w: 0.5, h: 1.9 },
  creeper: { w: 0.6, h: 1.7 },
  witch: { w: 0.5, h: 1.9 },
  snowgolem: { w: 0.6, h: 1.9 },
  boat: { w: 1.2, h: 0.6 },
  wolf: { w: 0.6, h: 0.85 },    // 官方 Wolf 0.6×0.85
  cat: { w: 0.45, h: 0.7 },     // 官方 Cat 0.6×0.7（本项目模型略窄，取 0.45 防卡缝）
  spider: { w: 1.4, h: 0.9 },   // 官方 Spider 1.4×0.9
  phantom: { w: 0.9, h: 0.5 },  // 官方 Phantom 0.9×0.5
  dragon: { w: 7, h: 4 },       // R32 末影龙（Boss 大 hitbox）
  wither: { w: 2.5, h: 3.5 },   // R34 凋灵（Boss）
  polar_bear: { w: 1.4, h: 1.4 }, sea_turtle: { w: 1.2, h: 0.4 }, glow_squid: { w: 0.8, h: 0.8 },
  magma_cube: { w: 2.4, h: 2.4 }, bat: { w: 0.5, h: 0.9 }, skeleton_horse: { w: 1.2, h: 1.35 },
  wither_skeleton: { w: 0.7, h: 2.4 }, blaze: { w: 0.5, h: 1.8 }, strider: { w: 0.9, h: 1.7 },
  llama: { w: 0.9, h: 1.87 }, hoglin: { w: 1.396, h: 1.4 }, zombified_piglin: { w: 0.6, h: 1.95 },
  dolphin: { w: 0.9, h: 0.6 }, mooshroom: { w: 0.9, h: 1.4 }, // R39 批 5 补 2
  pillager: { w: 0.6, h: 1.95 },
  ravager: { w: 1.95, h: 2.2 }, // 第18波 官方 /w/Ravager：1.95×2.2
  zombie_villager: { w: 0.5, h: 1.9 }, // 第18波 官方 Zombie Villager：与村民同 hitbox
  ghast: { w: 4, h: 4 },         // R77 官方 Ghast 4×4（大 hitbox 飞行体，同 dragon 大体先例）
  piglin: { w: 0.6, h: 1.95 }, piglin_brute: { w: 0.6, h: 1.95 }, // R83 官方 /w/Piglin、/w/Piglin_Brute
  irongolem: { w: 1.4, h: 2.7 }, // 官方 Iron Golem 1.4×2.7
  squid: { w: 0.8, h: 0.8 },     // R7-C 官方 Squid 0.8×0.8
  cod: { w: 0.5, h: 0.4 }, salmon: { w: 0.55, h: 0.4 }, pufferfish: { w: 0.7, h: 0.7 }, tropicalfish: { w: 0.45, h: 0.35 }, // D509 官方鱼类 hitbox
  /* —— R86 第8波「驯服、骑乘与装备扩展」（官方 /w/Camel、/w/Parrot、/w/Ocelot、/w/Mule 信息框）——
   * 骆驼 1.7×2.375（官方），鹦鹉 0.5×0.9，豹猫 0.6×0.7，骡 1.4×1.6（官方 Hittable 近似）。 */
  camel: { w: 1.7, h: 2.375 }, parrot: { w: 0.5, h: 0.9 }, ocelot: { w: 0.6, h: 0.7 }, mule: { w: 1.2, h: 1.6 },
  /* —— 第10波「敌对生物生成与刷怪系统」（官方 /w/Elder_Guardian、/w/Cave_Spider、/w/Silverfish、
   * /w/Endermite、/w/Illusioner、/w/Giant 信息框）——
   * 远古守卫者 2×2 / 洞穴蜘蛛 0.7×0.5 / 蠹虫 0.4×0.3 / 末影螨 0.4×0.3 /
   * 幻术师 0.6×1.95 / 巨人 3.6×12（官方 12 格高）/ 骷髅骑士（骷髅马 + 骑手）1.2×2.4。 */
  elder_guardian: { w: 2, h: 2 }, cave_spider: { w: 0.7, h: 0.5 },
  silverfish: { w: 0.4, h: 0.3 }, endermite: { w: 0.4, h: 0.3 },
  illusioner: { w: 0.6, h: 1.95 }, giant: { w: 3.6, h: 12 },
  skeleton_horseman: { w: 1.2, h: 2.4 },
  ...W9_MOB_BODY, // 第9波：山羊/美西螈/熊猫/青蛙/蝌蚪/嗅探兽/犰狳
};

export function mobBody(type: string) {
  return MOB_BODY[type] ?? { w: 0.6, h: 1.2 };
}

/* ---------------- 武器攻击 ---------------- */
/** 官方 attack speed（次/秒）。未标注的武器按 kind 取默认值。 */
const KIND_SPEED: Record<string, number> = {
  sword: 1.6,
  axe: 0.9,
  pick: 1.2,
  shovel: 1.0,
  hoe: 1.0,
  shears: 1.0,
  mace: 0.6, // 第16波：官方 /w/Mace 攻击速度 0.6
};
/** 空手 / 非武器：官方 4.0 次/秒。 */
export const HAND_SPEED = 4.0;

export interface AttackStats { damage: number; cooldown: number; speed: number }

/** 由手持物推导攻击伤害与冷却。空手 1 点伤害、0.25s 冷却。 */
export function attackStats(it?: ItemDefinition | null): AttackStats {
  const speed = it?.atkSpeed ?? (it ? KIND_SPEED[it.kind] : undefined) ?? HAND_SPEED;
  return { damage: it?.dmg ?? 1, cooldown: 1 / speed, speed };
}

/** 官方蓄力曲线：伤害 × (0.2 + 0.8 × charge²)，charge ∈ [0,1]。 */
export function chargeScale(charge: number) {
  const c = Math.max(0, Math.min(1, charge));
  return 0.2 + 0.8 * c * c;
}

/** 蓄力进度：距上次攻击已过 seconds 秒，冷却 cooldown 秒（+0.5 tick 的官方偏移已折算）。 */
export function chargeProgress(seconds: number, cooldown: number) {
  if (cooldown <= 0) return 1;
  return Math.max(0, Math.min(1, (seconds + 0.025) / cooldown));
}

/* ---------------- 视线与近战 ---------------- */
/** 僵尸近战是否可以命中：必须有视线、在命中距离内、且高度差不超过 2 格。 */
export function meleeHitAllowed(dist: number, dy: number, los: boolean) {
  return los && dist <= ZOMBIE.reach && Math.abs(dy) < 2;
}

/** 骷髅是否可以开火：必须有视线且在射程内。 */
export function canShoot(dist: number, los: boolean) {
  return los && dist <= SKELETON.shootRange;
}

/* ---------------- 难度分级（Day10） ----------------
 * 官方四档语义与数值（minecraft.wiki 各页 2026-10 实抓）：
 * - 和平：不自然生成敌对生物（/w/Spawn、/w/Difficulty），现存敌对生物立即消失；
 *   饥饿值不消耗且恒为满值 20（/w/Hunger："The hunger value does not drain on Peaceful
 *   difficulty, and always remains at the maximum value of 20"）；生命经既有回复路径快速回复。
 * - 饿死地板（/w/Hunger、/w/Difficulty 一致）：简单止于 10 HP、普通止于 1 HP、困难可饿死（0）。
 *   本项目把地板实现为「饥饿值下限」（见 survival.HUNGER_FLOOR），简单/普通因此不触发饿死。
 * - 僵尸近战（/w/Zombie 信息框，Java）：Easy 2.5×1.25 / Normal 3 / Hard 4.5×2.25。
 * - 骷髅箭伤（/w/Skeleton，Java）：Easy 2–4 / Normal 3–5 / Hard 4–8；
 *   本项目普通档自始按 3.5–5 实现（见 SKELETON.arrowMin/Max 注释），为普通档零回归保持 3.5–5，
 *   简单/困难按 wiki 页面取值（下限差 0.5 仅普通档，见交付报告）。
 * 难度是会话内状态：SaveData.difficulty 与 localStorage 持久化由集成者后续接线（本批不做）。 */
export const DIFF_PEACEFUL = 0, DIFF_EASY = 1, DIFF_NORMAL = 2, DIFF_HARD = 3;
export const DIFF_LABELS: readonly string[] = ['diffPeaceful', 'diffEasy', 'diffNormal', 'diffHard'];
/** 当前难度（0 和平 / 1 简单 / 2 普通 / 3 困难，默认普通）。ESM live binding：读它总取最新档。 */
export let difficulty = DIFF_NORMAL;
type DifficultyListener = (d: number) => void;
const difficultyListeners: DifficultyListener[] = [];
/** 注册难度变更监听（entities 用它做和平清场；只在档位真正变化时触发）。 */
export function onDifficultyChanged(fn: DifficultyListener) { difficultyListeners.push(fn); }
/** 设置难度：收敛到 0..3（非法 / NaN 保持不变），变更时触发监听；返回收敛后的档位。 */
export function setDifficulty(v: number): number {
  if (!Number.isFinite(v)) return difficulty;
  const d = Math.max(DIFF_PEACEFUL, Math.min(DIFF_HARD, Math.trunc(v)));
  if (d === difficulty) return difficulty;
  difficulty = d;
  for (const fn of difficultyListeners) fn(d);
  return difficulty;
}
/** 难度入参统一闸口：截断并收敛到 0..3（NaN / 非法值 → 普通档）。 */
function clampDifficulty(v: number): number {
  const d = Math.trunc(v);
  return Number.isFinite(d) ? Math.max(DIFF_PEACEFUL, Math.min(DIFF_HARD, d)) : DIFF_NORMAL;
}
/** 近战伤害表（[简单, 普通, 困难]，Java 各档 HP）：
 *  僵尸 /w/Zombie 信息框；骷髅 /w/Skeleton（本项目骷髅只射箭不近战，数值备查）。 */
const MELEE_DAMAGE: Record<string, readonly [number, number, number]> = {
  zombie: [2.5, 3, 4.5],
  husk: [2.5, 3, 4.5],    // R9-F 官方 Husk：近战与僵尸同表（/w/Husk 信息框）
  drowned: [2.5, 3, 4.5], // R9-F 官方 Drowned：近战与僵尸同表（/w/Drowned 信息框）
  stray: [2, 2, 3],       // R9-F 官方 Stray：近战与骷髅同表（本体以射箭为主）
  guardian: [3, 4, 6],    // R10-B 官方 Guardian：激光/近战 4/6/9 的项目口径近似（Official /w/Guardian）
  slime: [2, 3, 4],       // R12-A 官方 Slime 大体近战（中体减半、小体 0——entities 分档钳制）
  vindicator: [5, 8, 12], // R13-B 官方 Vindicator 8/13/19.5 ×0.6 项目口径
  vex: [2.5, 5, 7.5],     // D497 官方 Vex：铁剑 2.5/5/7.5（/w/Vex 信息框）
  enderman: [4, 7, 10.5], // D583 官方 Enderman：攻击 4.5/7/10.5（/w/Enderman 信息框）
  skeleton: [2, 2, 3],
  witch: [2.5, 3, 4.5], // 官方女巫近战与僵尸同表（/w/Witch 信息框）
  wolf: [3, 4, 6],      // 野生狼对玩家（/w/Wolf：简单 3 / 普通 4 / 困难 6；驯服狼固定 4 点见 entities）
  spider: [2, 2, 3],    // 官方 Spider：简单 2 / 普通 2 / 困难 3（/w/Spider 信息框）
  phantom: [2, 2, 3],   // 官方 Phantom 俯冲擦过伤害（/w/Phantom 信息框）
  dragon: [5, 10, 15],  // R32 末影龙冲撞（官方 Ender Dragon：简单5/普通10/困难15）
  wither: [7, 12, 17],  // R34 凋灵（官方凋灵头颅 5/8/12 → 冲撞近似分档）
  polar_bear: [4, 6, 9], magma_cube: [2.4, 3, 4.5], wither_skeleton: [5, 8, 12],
  blaze: [4, 6, 9], hoglin: [3, 5, 8], zombified_piglin: [5, 8, 12], // R39-F 生物族（wonder_r39_fam_creatures.CREATURE_MELEE）
  piglin: [5, 8, 12], piglin_brute: [7, 13, 19], // R83 官方猪灵金剑 8 / 蛮兵金斧 13（普通档）
  ravager: [7, 12, 18], // 第18波 官方 /w/Ravager：简单 7 / 普通 12 / 困难 18
  zombie_villager: [2.5, 3, 4.5], // 第18波 官方 Zombie Villager：与僵尸同表
  ...W9_MELEE, // 第9波：山羊冲撞 1/2/3 + 熊猫 4/6/9
  /* 第10波（官方信息框）：远古守卫者 5/8/12（激光近战项目口径）、洞穴蜘蛛 2/2/3、
   * 蠹虫 1/1/1、末影螨 2/2/3、幻术师 4/5/6（弓为主）、巨人 26/50/75（官方无 AI，数值备查）。
   * 骷髅骑士以骷髅弓为主，近战 2/2/3 备查。 */
  elder_guardian: [5, 8, 12], cave_spider: [2, 2, 3], silverfish: [1, 1, 1],
  endermite: [2, 2, 3], illusioner: [4, 5, 6], giant: [26, 50, 75],
  skeleton_horseman: [2, 2, 3],
};
/** 生物近战伤害按难度取值（未知类型 0；和平档无敌对生物，钳到简单档兜底）。
 *  不传 diff = 当前难度（既有调用零回归：默认档普通，zombie 仍为 3）。 */
export function mobMeleeDamage(type: string, diff: number = difficulty): number {
  const row = MELEE_DAMAGE[type];
  if (!row) return 0;
  return row[Math.max(DIFF_EASY, clampDifficulty(diff)) - DIFF_EASY] ?? 0;
}
/** 骷髅箭伤区间（[min, max] 按档）：和平占位同简单（和平无骷髅）/ 简单 2–4 /
 *  普通 3.5–5（项目既有口径，保持）/ 困难 4–8（/w/Skeleton）。 */
export const ARROW_DAMAGE: ReadonlyArray<readonly [number, number]> = [
  [2, 4], [2, 4], [3.5, 5], [4, 8],
];
/** 骷髅箭伤按难度滚动（注入 random 可测端点；不传 diff = 当前难度，random 默认 Math.random）。 */
export function arrowDamage(diff: number = difficulty, random: () => number = Math.random): number {
  const [lo, hi] = ARROW_DAMAGE[clampDifficulty(diff)];
  return lo + random() * (hi - lo);
}

/* ---------------- 苦力怕（Day14） ----------------
 * 官方数值（minecraft.wiki/w/Creeper，2026-10-27 实抓）：HP 20；索敌 Follow range 16 格；
 * 与玩家水平距离 ≤3 格时停步点燃（嘶嘶 + 膨胀白闪），1.5s（30 tick）引信后爆炸；
 * 玩家离开爆炸判定范围（约 7 格）则引信复位继续追击；爆炸威力 3；
 * 最大伤害（Java，无甲点爆）：简单 22.5 / 普通 43 / 困难 64.5，随距离线性衰减；
 * 掉落 0–2 火药（抢夺每级 +1 上限）；被骷髅箭击杀掉落音乐唱片（本项目用 IT_DISC）；
 * 自爆不给击杀者经验（非玩家击杀）。 */
/* —— 女巫 / 雪傀儡（D36/D37；/w/Witch、/w/Snow_Golem 实抓）——
 * 女巫：HP 26、投掷喷溅剧毒（8 格、约 3s 冷却、中毒 10s 近似官方 11s）。
 * 雪傀儡：友好，对 8 格内敌对生物投雪球（0 伤害+击退，官方雪球对非烈焰生物 0 伤）；留雪迹。 */
export const WITCH = { follow: 16, throwRange: 8, cooldown: 3, poisonSeconds: 10 } as const;
export const SNOWGOLEM = { follow: 8, cooldown: 1, trailSeconds: 1 } as const;
/* —— 第三轮 30 天新增生物（D68–73；/w/Wolf、/w/Cat、/w/Spider、/w/Phantom、/w/Pillager、
 * /w/Iron_Golem 实抓）—— 数值口径：狼 HP 野生 8 / 驯服 20、猫 HP 10、蜘蛛 HP 16、
 * 幻翼 HP 20、掠夺者 HP 24、铁傀儡 HP 100。 */
export const WOLF = { follow: 16, tameHp: 40, tameDamage: 4 } as const;   // /w/Wolf：驯服后 40 HP、攻击固定 4 点
export const CAT = { follow: 12, scareDist: 6 } as const;                 // 苦力怕逃离半径 6 格（/w/Cat）
export const PHANTOM = { hoverGap: 9, orbitRadius: 6, diveSpeed: 13, diveSeconds: 1.2, hoverMin: 3.5, hoverMax: 6.5,
  insomniaSeconds: 3600 } as const; // 官方：连续 3 游戏日（3×24000 tick = 3600s）未睡才开始生成
export const PILLAGER = { follow: 16, cooldown: 3, arrowMin: 4, arrowMax: 5 } as const; // 弩箭 4–5、3s 冷却
export const IRONGOLEM = { follow: 16, damage: 15, cooldown: 1.2, kb: 14, repair: 25 } as const; // 近战 7.5–21.5 + 强击退；铁锭修复 +25 HP
/* —— 第18波 劫掠兽（官方 /w/Ravager 实抓口径）：HP 100、近战 7/12/18、击退抗性 0.7、
 *    索敌 32 格、冲撞击退 5 格；死亡 100% 掉鞍；袭击第 3 波起加入。 —— */
export const RAVAGER = {
  health: 100, follow: 32, cooldown: 1.5, kbResist: 0.7, chargeKb: 5,
} as const;
/* —— 第18波 僵尸村民（官方 /w/Zombie_Villager）：HP 20、护甲 2、近战同僵尸；
 *    治愈 = 虚弱 + 金苹果 → 180–300s 转化（village_rules.cureSeconds）。 —— */
export const ZOMBIE_VILLAGER = { health: 20, armor: 2, follow: 35, cooldown: 1.2 } as const;
/* —— R77 恶魂（官方 /w/Ghast 实抓口径近似）：下界飞行敌对——HP 10、索敌 64 格（官方 Follow range
 *    64）、火球射程 60（官方攻击检测 64 取项目 LOS 采样口径）、射击间隔 3.5s（官方 ~2s 取项目
 *    防刷爆口径）、火球伤害 6（官方 Fireball 弹 6 直接命中；爆炸溅射不实现——边界）。
 *    悬停高度玩家上方 8 格、漂移速度 1.2 格/秒（官方缓慢漂浮近似）。弹射物复用 hostile
 *    投掷物通路（抛物线近似官方直线——fx 通路不新增弹型，边界见契约）。 */
export const GHAST = { follow: 64, shootRange: 60, cooldown: 3.5, fireballDmg: 6, hoverGap: 8, driftSpeed: 1.2 } as const;
/* —— 第10波 恶魂火球着地爆炸与反弹（官方 /w/Ghast、/w/Fireball 口径的项目近似）——
 * 火球直线飞行（无重力）、撞方块/实体爆炸（威力 1）；玩家近战或箭矢命中可反弹，
 * 反弹后归玩家阵营、可伤害恶魂与其他生物（官方 "can be deflected by hitting it"）。
 * 爆炸方块掉落 1/3（同苦力怕口径）；直接命中 6、爆炸分档 3/5/7（官方弹体 6 + 溅射近似）。 */
export const GHAST_FIREBALL = {
  speed: 30, life: 8, trailInterval: 0.06,
  power: 1, explosionDamage: [3, 5, 7] as const, explosionFalloff: 4, dropChance: 1 / 3,
  deflectSpeed: 32, deflectRadius: 3.6, // 近战反打半径（玩家攻击距离 3.4 + 弹体半径近似）
} as const;
/** 反弹后的火球速度向量（纯函数端点：输入瞄准方向 → 单位化 × deflectSpeed）。 */
export function ghastFireballDeflectVelocity(dx: number, dy: number, dz: number):
  { vx: number; vy: number; vz: number } {
  const d = Math.max(0.001, Math.hypot(dx, dy, dz));
  return { vx: dx / d * GHAST_FIREBALL.deflectSpeed, vy: dy / d * GHAST_FIREBALL.deflectSpeed, vz: dz / d * GHAST_FIREBALL.deflectSpeed };
}
/* —— 第10波 骷髅马陷阱（官方 /w/Skeleton_Horse#Skeleton_trap）——
 * 雷暴中骷髅马以「陷阱」形态生成；玩家进入 10 格触发闪电，陷阱马消失并生成 4 名骷髅骑士
 * （骷髅骑骷髅马；项目以单实体 skeleton_horseman 近似复合体，边界见 alignment）。
 * 生成概率按每次 2.2s 生成拍 1.5% 的项目口径（官方无公开常数）。 */
export const SKELETON_TRAP = {
  triggerDist: 10, horsemen: 4, spawnChance: 0.015, spawnMin: 18, spawnMax: 32,
  riderHelmetChance: 0.5, // 官方 4 名骑士装备附魔弓/铁盔；项目给一半戴铁盔
} as const;
/** 玩家是否触发骷髅马陷阱（纯函数端点）。 */
export function skeletonTrapTriggers(dist: number): boolean {
  return Number.isFinite(dist) && dist <= SKELETON_TRAP.triggerDist;
}
/* —— 第10波 幻术师（官方 /w/Illusioner：不自然生成，仅创造/命令）——
 * 弓 3s 冷却（箭伤同骷髅分档）；每 10s 施放失明 5s + 2 个镜像分身（镜像 1 HP、10s 消散、
 * 无掉落/经验；单实体类型 illusioner + decoy 运行时标记的项目近似）。 */
export const ILLUSIONER = {
  follow: 18, shootRange: 16, cooldown: 3, blindRadius: 12, blindSeconds: 5, blindCooldown: 10,
  cloneCount: 2, cloneLife: 10,
} as const;
/* —— R77 僵尸增援（官方 /w/Zombie#Reinforcements 简化口径）：被玩家伤害的僵尸 30% 概率
 *    召唤 1 只增援（官方按难度与区域难度滚动，项目取单值口径）；增援生成在受击僵尸
 *    周边带内。触发点在 interaction 近战结算（同官方「受玩家攻击的僵尸」触发面）。 */
export const ZOMBIE_REINFORCE_CHANCE = 0.3;
/** 增援是否触发（注入 random 可测；不传 = Math.random）。 */
export function zombieReinforceRoll(random: () => number = Math.random): boolean {
  return random() < ZOMBIE_REINFORCE_CHANCE;
}
/** 增援生成落点：受击僵尸周边 ±7 格随机整数格（官方在僵尸周边搜索有效位近似）。 */
export function zombieReinforceSpot(cx: number, cz: number, random: () => number = Math.random): { x: number; z: number } {
  return { x: Math.floor(cx) + ((random() * 15) | 0) - 7, z: Math.floor(cz) + ((random() * 15) | 0) - 7 };
}
/* —— R63 史莱姆跳跃步态（官方 /w/Slime：「Slimes continuously move and hop」——无滑行步态，
 *    靠周期性起跳移动，追击时朝目标方向跳；大体跳得更高更快、间隔更短）——
 *    本项目三档近似（R12-A 档位 4 大 / 2 中 / 1 小）：
 *    跳间隔 1.1–2.1 / 1.4–2.4 / 1.7–2.7 s（大体更密），起跳垂直速度 6.4 / 5.2 / 4.2
 *    （大体 ≈ 1 格高，与通用撞墙跳 vel.y=6.4 同口径），空中推进速度 1.8 / 1.4 / 1.0 格/秒。
 *    消费端：entities movement 的 slime 分支（落地静置、到点起跳 + 空中推进）。 */
export const SLIME = {
  hopMin: [1.1, 1.4, 1.7],   // 按档 [大4, 中2, 小1] 跳间隔下界（秒）
  hopMax: [2.1, 2.4, 2.7],   // 按档跳间隔上界（秒）
  hopV: [6.4, 5.2, 4.2],     // 按档起跳垂直速度（格/秒）
  hopSpeed: [1.8, 1.4, 1.0], // 按档空中水平推进速度（格/秒）
} as const;
/** 史莱姆档位 → 表序号（4→0 大 / 2→1 中 / 1→2 小；未设按大体，非法值钳到近端）。 */
export function slimeHopIndex(size: number | undefined): 0 | 1 | 2 {
  const s = Math.trunc(size ?? 4);
  return s >= 4 ? 0 : s === 2 ? 1 : 2;
}
/** 距下次起跳的间隔（秒）：按档在 [hopMin, hopMax] 均匀滚动；注入 random 可测端点。 */
export function slimeHopDelay(size: number | undefined, random: () => number = Math.random): number {
  const i = slimeHopIndex(size);
  return SLIME.hopMin[i] + random() * (SLIME.hopMax[i] - SLIME.hopMin[i]);
}
/* —— 铁傀儡伤害区间（官方 /w/Iron_Golem 信息框）：简单 4.75–11.75、普通 7.5–21.5、
 *    困难 11.25–32.25。和平档不生成，占位同普通。 —— */
export const GOLEM_DAMAGE: ReadonlyArray<readonly [number, number]> = [
  [7.5, 21.5], [4.75, 11.75], [7.5, 21.5], [11.25, 32.25],
];
/** 铁傀儡近战伤害按难度滚动（注入 random 可测端点；不传 diff = 当前难度）。 */
export function golemAttackDamage(diff: number = difficulty, random: () => number = Math.random): number {
  const [lo, hi] = GOLEM_DAMAGE[clampDifficulty(diff)];
  return lo + random() * (hi - lo);
}
/* —— 有效光照（官方 Spider：光照等级 ≥ 12 时白天中立，而不是简单的「白天」布尔）——
 * 天空光按 timeSinceRest 无关的昼夜曲线缩放：白天 1.0、夜晚 0.2，日出/日落线性过渡
 * （官方 getSkyDarken 的近似）。方块光直接取原值。 */
export function skyLightFactor(t: number): number {
  const tt = ((t % 24000) + 24000) % 24000;
  if (tt >= 1000 && tt <= 11500) return 1;
  if (tt >= 13000 && tt <= 23000) return 0.2;
  if (tt > 11500 && tt < 13000) return 1 - 0.8 * (tt - 11500) / 1500;
  const x = tt > 23000 ? tt - 23000 : tt + 1000; // 23000..24000 与 0..1000 连续
  return 0.2 + 0.8 * (x / 2000);
}
/** 有效光照 = max(方块光, 天空光 × 昼夜系数)，四舍五入到 0..15。 */
export function effectiveLight(sky: number, block: number, t: number): number {
  return Math.max(0, Math.min(15, Math.max(block, Math.round(sky * skyLightFactor(t)))));
}
/** 蜘蛛中立门禁：有效光照 ≥ 12（官方 Spider「光照等级 12 及以上时中立」）。 */
export function spiderNeutralLight(sky: number, block: number, t: number): boolean {
  return effectiveLight(sky, block, t) >= 12;
}
/** 幻翼生成门禁（官方 Phantom）：夜晚 + 连续 3 游戏日（3600s）未睡 + 难度允许。 */
export function phantomSpawnAllowed(rest: number, t: number, hostileAllowed: boolean): boolean {
  const day = t > 1000 && t < 11500;
  return hostileAllowed && !day && rest >= PHANTOM.insomniaSeconds;
}
/** 拴绳（官方 Lead 简化——无栅栏方块，拴到任意实心方块）：>8 格拉拽、>12 格断绳。 */
export const LEASH = { pullDist: 8, breakDist: 12 } as const;
export const CREEPER = {
  follow: 16,      // 追击侦测半径（官方 Follow range）
  igniteDist: 3,   // 进入点燃的判定距离
  fuse: 1.5,       // 引信时长（秒）
  cancelDist: 7,   // 玩家离开该距离引信复位
  power: 3,        // 爆炸威力（破坏球体半径，格）
} as const;
/** 苦力怕爆炸伤害曲线：点爆最大值按难度（简单 22.5 / 普通 43 / 困难 64.5），
 *  随距离到 7 格线性衰减到 0（和平档无敌对生物，取简单档端点兜底）。 */
export function creeperExplosionDamage(dist: number, diff: number = difficulty): number {
  const max = [22.5, 43, 64.5][Math.max(DIFF_EASY, clampDifficulty(diff)) - DIFF_EASY] ?? 43;
  return Math.max(0, max * (1 - Math.max(0, dist) / 7));
}
/** 敌对生物是否允许自然生成（官方：和平档不生成僵尸/骷髅等敌对生物，其余档允许）。 */
export function hostileSpawnAllowed(diff: number = difficulty): boolean {
  return clampDifficulty(diff) !== DIFF_PEACEFUL;
}

/* ---------------- 掉落表 ---------------- */
/** 抢夺探针：等价 mobDrops(type, random, false, false, level)，供 autotest/契约测试注入端点。 */
export const lootingProbe = (type: string, level: number, random: () => number = Math.random): Drop[] =>
  mobDrops(type, random, false, false, Math.max(0, Math.floor(level)));

/** 生物掉落（官方默认掉落）。返回空数组表示不掉落。
 *  `burned` = 死于火焰（官方：被烧死的牛/羊/鸡掉熟肉而不是生肉）。
 *  羊的羊毛只在未剪毛时掉 1 个（官方：sheared 状态不掉羊毛）。
 *  `looting` = 抢夺附魔等级（官方 Looting：常见掉落上限每级 +1，条目各自有封顶；
 *  minecraft.wiki/w/Looting 及各生物页面掉落表 —— 腐肉/骨头/箭 0-2→0-5、牛肉/生猪排 1-3→1-6、
 *  生鸡肉 1→1-4、羽毛/皮革 0-2→0-5、生羊肉 1-2→1-5，全部 = 基础上限 +3 封顶；
 *  羊毛不受抢夺影响）。参数默认 0，既有 4 参调用完全兼容。
 *  `color` = 羊的颜色序号 0..15（Day9；官方 Sheep#Dye：羊毛掉落对应颜色，
 *  "Color of dropped wool corresponds to color of sheep"）。缺省 0 = 白（向后兼容）。 */
export function mobDrops(type: string, random: () => number = Math.random, burned = false, sheared = false,
  looting = 0, color = 0): Drop[] {
  const lvl = Math.max(0, Math.min(3, Math.floor(looting))); // 官方上限 III（更高级按 III 计）
  const out: Drop[] = [];
  // 掉落数量：min..(max + 抢夺等级) 均匀判定（与官方各掉落表逐级行值一致）。
  // 固定数量且无加成时不消耗随机数（保持既有调用序列）；boostable = false 的条目不受抢夺影响。
  const add = (t: number, min: number, max: number, boostable = true) => {
    const hi = max + (boostable ? lvl : 0);
    const n = hi > min ? min + Math.floor(random() * (hi - min + 1)) : min;
    if (t && n > 0) out.push({ type: t, count: n });
  };
  switch (type) {
    case 'cow':                                                    // 官方 1–3 生牛肉 + 0–2 皮革（抢夺各 +3 封顶）
      add(burned ? IT_STEAK : IT_BEEF_RAW, 1, 3);
      add(IT_LEATHER, 0, 2);
      break;
    case 'mooshroom':                                              // R80 官方 Mooshroom：与牛同表（生牛肉 1-3 + 皮革 0-2）
      add(burned ? IT_STEAK : IT_BEEF_RAW, 1, 3);
      add(IT_LEATHER, 0, 2);
      break;
    case 'pig': add(burned ? IT_PORKCHOP : IT_PORK_RAW, 1, 3); break; // 官方 1–3 生猪排
    case 'chicken':                                                // 官方 1 生鸡肉 + 0–2 羽毛
      add(burned ? IT_CHICKEN_COOKED : IT_CHICKEN_RAW, 1, 1);
      add(IT_FEATHER, 0, 2);
      break;
    case 'sheep': {                                                // 官方 1–2 生羊肉 + 未剪毛时 1 羊毛（羊毛无抢夺加成）
      add(burned ? IT_MUTTON_COOKED : IT_MUTTON_RAW, 1, 2);
      if (!sheared) add(WOOL_OF_COLOR[sheepColorIndex(color)], 1, 1, false); // 官方：掉对应色羊毛
      break;
    }
    case 'zombie': add(IT_FLESH, 0, 2); break;                     // 官方 0–2 腐肉
    case 'zombie_villager':                                        // 第18波 官方 /w/Zombie_Villager
      add(IT_FLESH, 0, 2);
      if (random() < 0.0083) add(IT_IRON_INGOT, 0, 1, false);
      if (random() < 0.0083) add(IT_CARROT, 0, 1, false);
      if (random() < 0.0083) add(IT_POTATO, 0, 1, false);
      break;
    case 'ravager': add(IT_SADDLE, 1, 1, false); break;            // 第18波 官方 Ravager：100% 掉鞍
    case 'creeper': add(IT_GUNPOWDER, 0, 2); break;                // 官方 0–2 火药（被骷髅射杀的唱片由 fx 结算）
    case 'witch':                                                  // 官方掉落池（/w/Witch：玻璃瓶/糖/红石粉/蜘蛛眼/荧石粉/火药/木棍 各 0-2 + 8.5% 药水）
      add(IT_GLASS_BOTTLE, 0, 2);
      add(IT_SUGAR, 0, 2);
      add(IT_SPIDER_EYE, 0, 2);                                    // D110：官方掉落池补全
      add(IT_GUNPOWDER, 0, 2);                                     // D110：官方掉落池补全
      // D62 边界：本项目无下界维度，酿造材料（下界疣/烈焰粉）只能由女巫提供
      add(IT_NETHER_WART, 0, 1);
      add(IT_BLAZE_POWDER, 0, 2);
      // D73 掉落池扩展（红石/荧石粉 0–2、发酵蛛眼 0–1）
      add(IT_REDSTONE, 0, 2);
      add(IT_GLOWSTONE_DUST, 0, 2);
      add(IT_FERMENTED_SPIDER_EYE, 0, 1);
      add(IT_STICK, 0, 2);                                         // 第6波：官方木棍 0-2
      // 第6波官方 Witch 额外掉落：8.5% 概率 1 瓶（治疗/抗火/迅捷/水肺之一，等概率；不受抢夺影响）
      if (random() < 0.085) {
        const pool = [IT_POTION_HEAL, IT_POTION_FIRE_RES, IT_POTION_SPEED, IT_POTION_WATER_BREATHING];
        out.push({ type: pool[Math.floor(random() * pool.length) % pool.length], count: 1 });
      }
      break;
    case 'squid':                                                  // R7-C D205 官方 /w/Squid：墨囊 1–3
      add(IT_INK_SAC, 1, 3);
      break;
    case 'rabbit': // D135 官方 /w/Rabbit：生兔肉 0–1、兔子皮 0–1、兔子脚 10%
      add(IT_RABBIT_RAW, 0, 1);
      add(IT_RABBIT_HIDE, 0, 1);
      if (random() < 0.1) add(IT_RABBIT_FOOT, 1, 1, false);
      break;
    case 'snowgolem': add(IT_SNOWBALL, 0, 2); break;               // 官方 0–2 雪球
    case 'boat': add(PLANKS, 5, 5, false); break;                  // 船被破坏掉 5 木板（官方）
    case 'evoker': add(IT_EMERALD, 0, 1, false); add(IT_TOTEM, 1, 1, false); break; // D493 官方 Evoker：绿宝石 0-1 + 不死图腾必掉
    case 'enderman': add(IT_PEARL, 0, 1, false); break; // D583 官方 Enderman：0-1 末影珍珠
    case 'vex': add(IT_SWORD_I, 1, 1, false); break;               // D497 官方 Vex：玩家击杀掉铁剑（本项目不区分来源，边界）
    case 'cod': add(IT_COD, 1, 1, false); break;                   // D509 官方 Cod：1 鳕鱼（无受伤掉落边界）
    case 'salmon': add(IT_SALMON, 1, 1, false); break;             // D509 官方 Salmon：1 鲑鱼
    case 'pufferfish': add(IT_PUFFERFISH, 1, 1, false); break;     // D509 官方 Pufferfish：1 河豚
    case 'tropicalfish': add(IT_TROPICAL_FISH, 1, 1, false); break; // D509 官方 Tropical Fish：1（颜色不变异，边界）
    case 'minecart': add(IT_MINECART, 1, 1, false); break;         // 矿车掉自身（官方）
    case 'skeleton':
      add(IT_BONE, 0, 2);                                          // 官方 0–2 骨头
      add(IT_ARROW, 0, 2);                                         // 官方 0–2 箭
      break;
    case 'husk': add(IT_FLESH, 0, 2); break;                       // R9-F 官方 Husk：0–2 腐肉（同僵尸）
    case 'stray':                                                  // R9-F 官方 Stray：箭/骨各 0–2（同骷髅）
      add(IT_BONE, 0, 2);
      add(IT_ARROW, 0, 2);
      break;
    case 'fox': break;                                             // R10-F 官方 Fox：无常规掉落（叼物未实现——边界）
    case 'bee': add(IT_HONEY_BOTTLE, 0, 1); break;                 // R10-G 蜂蜜瓶 0-1（官方来自蜂巢——边界近似）
    case 'slime': add(IT_SLIME_BALL, 0, 2); break;                 // R12-A 官方 Slime：0-2 粘液球（分档分裂另行生成小体）
    case 'vindicator':                                             // R13-B 官方 Vindicator：铁斧 8.5%+10%/级
      if (random() < 0.085 + 0.1 * lvl) add(IT_AXE_I, 1, 1, false);
      break;
    case 'armorstand': add(IT_ARMOR_STAND, 1, 1, false); break;   // R14-A 破坏掉本体
    case 'horse': add(IT_LEATHER, 0, 2); break;                    // R13-A 官方 Horse：0-2 皮革
    case 'donkey': add(IT_LEATHER, 0, 2); break;                   // R13-A 官方 Donkey：0-2 皮革
    /* —— R86 官方掉落表：骡/羊驼/骆驼 0-2 皮革；鹦鹉 0-2 羽毛；豹猫 0-2 线 —— */
    case 'mule': add(IT_LEATHER, 0, 2); break;
    case 'llama': add(IT_LEATHER, 0, 2); break;                    // 旧注释「无掉落」按官方 /w/Llama 修正
    case 'camel': add(IT_LEATHER, 0, 2); break;
    case 'parrot': add(IT_FEATHER, 0, 2); break;
    case 'ocelot': add(IT_STRING, 0, 2); break;
    case 'guardian':                                               // R10-B 官方 Guardian：海晶碎片/晶体 → 铜锭 0-2 + 红石粉 0-1（边界近似）
      add(IT_COPPER_INGOT, 0, 2);
      add(IT_REDSTONE, 0, 1);
      break;
    case 'drowned':                                                // R9-F 官方 Drowned：0–2 腐肉 + 11%（+2%/级）铜锭
      add(IT_FLESH, 0, 2);
      if (random() < 0.11 + 0.02 * lvl) add(IT_COPPER_INGOT, 1, 1, false);
      // R86 锁链盔甲唯一来源（官方锁链盔甲不可合成，来自生物装备/战利品；项目取溺尸 2% 近似）
      if (random() < 0.02) add(IT_CHAINMAIL_HELMET, 1, 1, false);
      break;
    case 'spider':                                                 // 官方 0–2 线（抢夺每级 +1）+ 1/3 概率 1 蜘蛛眼（抢夺每级 +1 上限）
      add(IT_STRING, 0, 2);
      if (random() < 1 / 3) add(IT_SPIDER_EYE, 1, 1);
      break;
    case 'phantom': add(IT_PHANTOM_MEMBRANE, 0, 1); break;         // D143 官方 Phantom：膜 0–1
    // —— R39-F 生物族掉落（wonder_r39_fam_creatures.CREATURES drops；近似口径见模块）——
    case 'polar_bear': add(IT_COD, 0, 2); break;                       // 官方生鳕鱼 0-2
    case 'glow_squid': add(IT_INK_SAC, 1, 3); break;                   // 官方发光墨囊 1-3 → 墨囊近似
    case 'magma_cube': if (random() < 0.25) add(IT_BLAZE_POWDER, 0, 1, false); break; // 岩浆膏未实现近似（大档）
    case 'skeleton_horse': add(IT_BONE, 0, 2); break;                  // 官方骨头 0-2
    case 'wither_skeleton':                                            // 官方煤 0-1 + 骨 0-2 + 凋灵骷髅头 2.5%（抢夺每级 +1%）
      add(IT_COAL, 0, 1); add(IT_BONE, 0, 2);
      if (random() < 0.025 + 0.01 * lvl) add(IT_SKULL_WITHER, 1, 1, false);
      break;
    // —— 第10波敌对生物掉落（官方 /w/Elder_Guardian、/w/Cave_Spider、/w/Silverfish 等）——
    case 'elder_guardian':                                             // 海晶碎片/晶体 → 铜锭 0-2 + 红石 0-1；湿海绵必掉 1
      add(IT_COPPER_INGOT, 0, 2); add(IT_REDSTONE, 0, 1); add(WET_SPONGE, 1, 1, false);
      break;
    case 'cave_spider':                                                // 官方线 0-2 + 蜘蛛眼 1/3
      add(IT_STRING, 0, 2);
      if (random() < 1 / 3) add(IT_SPIDER_EYE, 1, 1);
      break;
    case 'illusioner': if (random() < 0.085 + 0.1 * lvl) add(IT_BOW, 1, 1, false); break; // 官方弓 8.5% + 抢夺
    case 'skeleton_horseman':                                          // 复合体：骷髅骨/箭 + 骷髅马骨（近似合并）
      add(IT_BONE, 0, 4); add(IT_ARROW, 0, 2);
      break;
    // 蠹虫 / 末影螨 / 巨人：官方无掉落（巨人 drop nothing）
    case 'blaze': add(IT_BLAZE_POWDER, 0, 1); break;                   // 官方烈焰粉 0-1
    case 'strider': add(IT_STRING, 2, 5); break;                       // 官方线 2-5
    case 'hoglin': add(burned ? IT_PORKCHOP : IT_PORK_RAW, 2, 4); break; // 官方生猪排 2-4（烧死转熟）
    case 'zombified_piglin': add(IT_GOLD_NUGGET, 0, 1); add(IT_FLESH, 0, 1); break; // 官方金粒 + 腐肉各 0-1
    case 'ghast': add(IT_GUNPOWDER, 0, 2); break; // R77 官方 Ghast：火药 0–2（恶魂泪未实现——边界）
    case 'piglin': add(IT_GOLD_NUGGET, 0, 1); break; // R83：猪灵金粒 0-1（官方金锭概率掉落项目近似）
    case 'piglin_brute': if (random() < 0.085 + 0.01 * lvl) add(IT_AXE_G, 1, 1, false); break; // R83 官方金斧 8.5% + 抢夺
    // 第9波：海龟海草 0-2 → 项目海带近似；熊猫 1 竹子（官方向，抢夺不加成）
    case 'sea_turtle': add(IT_KELP, 0, 2); break;
    case 'panda': add(IT_BAMBOO, 1, 1, false); break;
    // 山羊/美西螈/青蛙/蝌蚪/嗅探兽/犰狳：无死亡掉落（山羊角为撞墙掉落、犰狳鳞甲为自然蜕甲）
    case 'pillager':                                               // 官方 Pillager 0–2 箭（近似掉落）
      add(IT_ARROW, 0, 2);
      // D169 官方 Pillager 掉落表：弩 8.5%、抢夺每级 +10%（近似官方 +10.9%/级）
      if (random() < 0.085 + 0.1 * lvl) add(IT_CROSSBOW, 1, 1, false);
      break;
    case 'irongolem': add(IT_IRON_INGOT, 3, 5); break;             // 官方 3–5 铁锭（不受抢夺影响，近似）
    default: break;                                                // 村民/狼/猫/幻翼：无掉落（幻翼膜未实现，边界）
  }
  return out;
}

/* ---------------- R83 猪灵以物易物 ----------------
 * 官方 /w/Bartering + 数据包 gameplay/piglin_bartering 全表（2026-11 实抓 mcmeta）：19 项、
 * 总权重 469。此前文档「22 项」为误记——官方 JSON 只有 19 个 entry；本表逐条落地：
 *   附魔书（灵魂疾行，项目用通用附魔书）/ 铁靴子（灵魂疾行，项目无随机附魔载荷）/
 *   抗火药水 / 喷溅抗火药水 / 水瓶 / 干燥恶魂 / 铁粒 / 末影珍珠 / 线 / 下界石英 /
 *   黑曜石 / 哭泣黑曜石 / 火焰弹 / 皮革 / 灵魂沙 / 下界砖 / 箭（Java 光谱箭，项目按
 *   Bedrock 口径用普通箭）/ 砂砾 / 黑石。
 * 权重按 /469 归一化（barterLoot 契约断言和为 1）；数量区间逐项对齐官方。
 * barterLoot 纯函数（random 注入）供 entities 回礼与契约直测。 */
export const BARTER_SECONDS = 6;
export interface BarterEntry { type: number; min: number; max: number; weight: number }
export const BARTER_TABLE: readonly BarterEntry[] = [
  { type: IT_ENCH_BOOK, min: 1, max: 1, weight: 5 / 469 },
  { type: IT_IRON_BOOTS, min: 1, max: 1, weight: 8 / 469 },
  { type: IT_POTION_FIRE_RES, min: 1, max: 1, weight: 8 / 469 },
  { type: IT_SPLASH_FIRE_RES, min: 1, max: 1, weight: 8 / 469 },
  { type: IT_WATER_BOTTLE, min: 1, max: 1, weight: 10 / 469 },
  { type: IT_IRON_NUGGET, min: 10, max: 36, weight: 10 / 469 },
  { type: IT_PEARL, min: 2, max: 4, weight: 10 / 469 },
  { type: IT_DRIED_GHAST, min: 1, max: 1, weight: 10 / 469 },
  { type: IT_STRING, min: 3, max: 9, weight: 20 / 469 },
  { type: IT_QUARTZ, min: 5, max: 12, weight: 20 / 469 },
  { type: OBSIDIAN, min: 1, max: 1, weight: 40 / 469 },
  { type: CRYING_OBSIDIAN, min: 1, max: 3, weight: 40 / 469 },
  { type: IT_FIRE_CHARGE, min: 1, max: 1, weight: 40 / 469 },
  { type: IT_LEATHER, min: 2, max: 4, weight: 40 / 469 },
  { type: SOUL_SAND, min: 2, max: 8, weight: 40 / 469 },
  { type: IT_NETHER_BRICK, min: 2, max: 8, weight: 40 / 469 },
  { type: IT_ARROW, min: 6, max: 12, weight: 40 / 469 },
  { type: GRAVEL, min: 8, max: 16, weight: 40 / 469 },
  { type: BLACKSTONE, min: 8, max: 16, weight: 40 / 469 },
];
/** 掷一次以物易物结果（返回物品与数量；random 注入可测端点）。 */
export function barterLoot(random: () => number = Math.random): { type: number; count: number } {
  const r = random();
  let acc = 0;
  for (const e of BARTER_TABLE) {
    acc += e.weight;
    if (r < acc) return { type: e.type, count: e.min + Math.floor(random() * (e.max - e.min + 1)) };
  }
  const last = BARTER_TABLE[BARTER_TABLE.length - 1]!;
  return { type: last.type, count: last.min };
}

/* ---------------- 剪羊毛 ---------------- */
/** 官方：用剪刀剪羊毛得 1–3 个羊毛；羊进入 sheared 状态（无毛外观），
 *  之后吃草方块恢复（草方块变泥土）。本项目按此实现，没有定时自动长回。 */
export const SHEAR_MIN = 1, SHEAR_MAX = 3;
export function shearWool(random: () => number = Math.random) {
  return SHEAR_MIN + Math.floor(random() * (SHEAR_MAX - SHEAR_MIN + 1));
}
/** 无毛羊两次吃草判定之间的间隔（秒）。 */
export const GRAZE_MIN = 6, GRAZE_MAX = 16;
export function grazeDelay(random: () => number = Math.random) {
  return GRAZE_MIN + random() * (GRAZE_MAX - GRAZE_MIN);
}

/* ---------------- 繁殖 ---------------- */
/** 可繁殖动物的喂食物品（官方 Breeding）：牛 / 羊 吃小麦，猪吃胡萝卜或马铃薯，鸡吃种子。
 *  R80 扩（官方 /w/Breeding 各生物页 2026-11 实抓口径的项目近似）：
 *  - wolf：任意生肉/生鱼（官方 any raw meat——项目现有 5 种生肉 + 鳕鱼/鲑鱼）；
 *  - cat：生鳕鱼/生鲑鱼（官方 raw cod or raw salmon）；
 *  - fox：甜浆果（官方 sweet berries）；
 *  - bee：任意花（官方 any flower——项目 6 种染料花，方块形态手持）；
 *  - mooshroom：小麦（官方同牛）；
 *  - hoglin：绯红菌（官方 crimson fungus——项目菌类只有物品，创造获取，边界）；
 *  - strider：诡异菌（官方 warped fungus，同上边界）。 */
export const BREED_FOOD: Record<string, readonly number[]> = {
  cow: [IT_WHEAT],
  sheep: [IT_WHEAT],
  pig: [IT_CARROT, IT_POTATO],
  chicken: [IT_SEEDS],
  rabbit: [IT_CARROT], // D135 官方 Rabbit：胡萝卜/金胡萝卜/蒲公英繁殖（本项目胡萝卜）
  wolf: [IT_BEEF_RAW, IT_PORK_RAW, IT_CHICKEN_RAW, IT_MUTTON_RAW, IT_RABBIT_RAW, IT_COD, IT_SALMON], // R80 官方 any raw meat
  cat: [IT_COD, IT_SALMON], // R80 官方 Cat：生鳕鱼/生鲑鱼
  fox: [IT_SWEET_BERRIES], // R80 官方 Fox：甜浆果
  bee: [DANDELION, POPPY, ALLIUM, CORNFLOWER, AZURE_BLUET, OXEYE_DAISY], // R80 官方 Bee：任意花（项目 6 花）
  mooshroom: [IT_WHEAT], // R80 官方 Mooshroom：小麦（同牛）
  hoglin: [IT_CRIMSON_FUNGUS], // R80 官方 Hoglin：绯红菌
  strider: [IT_WARPED_FUNGUS], // R80 官方 Strider：诡异菌
  /* —— R86 官方 /w/Breeding：马/驴 = 金苹果或金胡萝卜；羊驼 = 干草块；骆驼 = 仙人掌；
   *    豹猫 = 生鳕鱼/生鲑鱼；骡/鹦鹉不可繁殖（不入表）。 —— */
  horse: [IT_GAPPLE, IT_GOLDEN_CARROT],
  donkey: [IT_GAPPLE, IT_GOLDEN_CARROT],
  llama: [HAY_BLOCK],
  camel: [CACTUS],
  ocelot: [IT_COD, IT_SALMON],
  ...W9_BREED_FOOD, // 第9波：海龟/山羊/美西螈/熊猫/青蛙/嗅探兽/犰狳
};
/** 繁殖需要先驯服的生物（官方 Wolf/Cat：野生个体不可繁殖，驯服后喂食才进入求爱）。
 *  R86：马/驴/羊驼/豹猫同口径（官方 Horse/Llama「Taming is needed to breed it」、
 *  Ocelot「trusting ocelots can breed」）。 */
export const BREED_NEEDS_TAME: ReadonlySet<string> = new Set(['wolf', 'cat', 'horse', 'donkey', 'llama', 'ocelot']);
/** 敌对但官方可繁殖的生物（官方 Hoglin：敌对同时可用绯红菌繁殖——canEnterLove 的敌对门禁豁免）。 */
export const BREED_HOSTILE_OK: ReadonlySet<string> = new Set(['hoglin']);
/** 官方：进入求爱状态持续 30 秒（Java 版 in love 计时 600 tick）。 */
export const LOVE_SECONDS = 30;
/** 官方：繁殖后 5 分钟冷却（6000 tick）。 */
export const BREED_COOLDOWN = 300;
/** 官方：幼崽 20 分钟成年（24000 tick）。 */
export const BABY_GROW_SECONDS = 1200;
/** 幼崽体型（官方成年体的 0.5 倍）。 */
export const BABY_SCALE = 0.5;
/** 每次喂食幼崽缩短的成长时间比例（官方：每次 10% 剩余时间）。 */
export const BABY_FEED_SPEEDUP = 0.1;
/** 官方：繁殖成功掉落 1-7 点经验（/w/Breeding "1-7"）。 */
export const BREED_XP_MIN = 1, BREED_XP_MAX = 7;
/** 繁殖经验滚动（纯函数，注入 random 可测端点）。 */
export function breedXp(random: () => number = Math.random): number {
  return BREED_XP_MIN + Math.floor(random() * (BREED_XP_MAX - BREED_XP_MIN + 1));
}
/** 官方 TemptGoal（手持繁殖食物吸引）：吸引半径 10 格（官方 follow range 10 的项目口径），
 *  贴身 2.5 格内停步（只面向玩家）。 */
export const TEMPT_RANGE = 10;
export const TEMPT_STOP_DIST = 2.5;
/** 手持物品是否对该生物构成「诱惑」（官方 TemptGoal：手持对应繁殖食物即吸引；成年幼崽均适用，
 *  敌对生物不在消费端处理）。纯函数——消费端 entities.updateMobs 走既有 AI 链。 */
export function isTemptingItem(type: string, item: number): boolean {
  return isBreedFood(type, item);
}
/** 诱惑是否继续移动（纯函数）：贴身 2.5 格内停步（官方 TemptGoal 到达后仅面向玩家）。 */
export function temptShouldMove(dist: number): boolean {
  return dist > TEMPT_STOP_DIST;
}
/** 北极熊护崽（官方 /w/Polar_Bear：幼崽附近（16 格内）的成年北极熊对玩家主动攻击——
 *  项目口径：成年熊 12 格内有幼崽且玩家 16 格内 → 激怒）。 */
export const POLAR_CUB_PROTECT_RANGE = 12;
export const POLAR_AGGRO_RANGE = 16;

export function isBreedFood(type: string, item: number): boolean {
  return (BREED_FOOD[type] ?? []).includes(item);
}
/** 是否可以进入求爱状态（成年 + 冷却结束 + 不是敌对生物；R80 扩：wolf/cat 需先驯服、
 *  hoglin 敌对可繁殖豁免）。 */
export function canEnterLove(type: string, breedCd: number, hostile: boolean, tame = true): boolean {
  if (BREED_NEEDS_TAME.has(type) && !tame) return false;
  return (!hostile || BREED_HOSTILE_OK.has(type)) && BREED_FOOD[type] !== undefined && breedCd <= 0;
}
/** 两只同类动物是否配对成功（都在求爱期、距离够近）。R86：马×驴为唯一跨种配对（→ 骡）。 */
export function canPair(a: { type: string; loveT: number }, b: { type: string; loveT: number }, dist: number): boolean {
  const crossEquine = (a.type === 'horse' && b.type === 'donkey') || (a.type === 'donkey' && b.type === 'horse');
  return (a.type === b.type || crossEquine) && a.loveT > 0 && b.loveT > 0 && dist <= 8;
}

/* ============================================================
   R86 第8波：马属性 / 驯化 / 繁殖遗传 / 骑乘参数 / 羊驼 / 骆驼 / 鹦鹉 / 豹猫
   官方口径（minecraft.wiki 2026-11 实抓）：
   - Horse：生命 15–30、移动速度 4.86–14.57 格/秒、跳跃高度 1.153–5.9197 格；
     驯化 = 反复骑乘，temper 0-100、每次 +5，超过首次骑乘掷出的 0-99 阈值即成功；
     繁殖 = 两亲本 + 一只「随机第三马」三值平均（每项属性独立、越界反射回区间内）。
   - Mule：马 × 驴杂交，不可繁殖、不可穿马铠；可装鞍骑乘。
   - Llama：反复骑乘驯化、干草块繁殖；强度 1-5 → 3-15 格储物、骑乘需地毯（项目以羊毛块近似）。
   - Camel：天然已驯服、需鞍控制、疾冲每 2.75s 一次（最长 12 格前 +1 格上）、仙人掌繁殖。
   - Parrot：种子 1/10 驯化、6 HP、不可繁殖、可停肩。
   - Ocelot：生鱼 1/3 建立信任（非驯化）、生鳕鱼/鲑鱼繁殖、苦力怕 6 格避让。
   ============================================================ */

/** 马/驴/骡属性区间（官方 /w/Horse：生命 15–30、速度 4.86–14.57 格/秒、跳跃 1.153–5.9197 格）。 */
export const HORSE_ATTR = {
  hpMin: 15, hpMax: 30,
  speedMin: 4.86, speedMax: 14.57,
  jumpMin: 1.153, jumpMax: 5.9197,
  temperPerMount: 5, temperMax: 100,
} as const;
export interface HorseStats { hp: number; speed: number; jump: number }
/** 生成时属性滚动（均匀分布的项目口径；官方为偏态分布，均值 22.5/9.7/3.5 近似）。 */
export function rollHorseStats(random: () => number = Math.random): HorseStats {
  const u = (lo: number, hi: number) => lo + random() * (hi - lo);
  return {
    hp: Math.round(u(HORSE_ATTR.hpMin, HORSE_ATTR.hpMax) * 10) / 10,
    speed: Math.round(u(HORSE_ATTR.speedMin, HORSE_ATTR.speedMax) * 100) / 100,
    jump: Math.round(u(HORSE_ATTR.jumpMin, HORSE_ATTR.jumpMax) * 1000) / 1000,
  };
}
/** 官方单属性遗传：|a-b| + 30% 区间宽 → × random(-0.5..0.5) + 两亲本均值 → 越界反射。 */
export function breedHorseStat(a: number, b: number, min: number, max: number, random: () => number = Math.random): number {
  const spread = Math.abs(a - b) + (max - min) * 0.3;
  let v = (a + b) / 2 + spread * (random() - 0.5);
  if (v > max) v = 2 * max - v;
  if (v < min) v = 2 * min - v;
  return Math.max(min, Math.min(max, v));
}
/** 幼驹三属性遗传（每项独立掷随机数——消费顺序 hp → speed → jump，契约可测端点）。 */
export function breedHorseStats(a: HorseStats, b: HorseStats, random: () => number = Math.random): HorseStats {
  return {
    hp: Math.round(breedHorseStat(a.hp, b.hp, HORSE_ATTR.hpMin, HORSE_ATTR.hpMax, random) * 10) / 10,
    speed: Math.round(breedHorseStat(a.speed, b.speed, HORSE_ATTR.speedMin, HORSE_ATTR.speedMax, random) * 100) / 100,
    jump: Math.round(breedHorseStat(a.jump, b.jump, HORSE_ATTR.jumpMin, HORSE_ATTR.jumpMax, random) * 1000) / 1000,
  };
}
/** 跳跃高度（格）→ 起跳垂直速度（项目重力 24 格/秒²；v = sqrt(2gh)）。 */
export function horseJumpVelocity(jumpHeight: number): number {
  return Math.sqrt(2 * 24 * Math.max(0.1, jumpHeight));
}
/** 马驯化阈值（官方首次骑乘掷 0–99；temper 每次 +5，超过阈值即驯化）。 */
export function horseTameThreshold(random: () => number = Math.random): number {
  return Math.floor(random() * 100);
}
/** 一次骑乘尝试：temper 先 +5，超过阈值 → 'tamed'，否则 'failed'（官方口径）。 */
export function horseTameAttempt(temper: number, threshold: number): { result: 'tamed' | 'failed'; temper: number } {
  const t = Math.min(HORSE_ATTR.temperMax, Math.max(0, Math.trunc(temper)) + HORSE_ATTR.temperPerMount);
  return { result: t > threshold ? 'tamed' : 'failed', temper: t };
}
/** 马铠护甲点（官方 /w/Horse_Armor：皮革 3 / 铜 4 / 铁 5 / 金 7 / 钻石 11；无耐久）。 */
export const HORSE_ARMOR_POINTS = { leather: 3, copper: 4, iron: 5, gold: 7, diamond: 11 } as const;
/** 马铠减伤（官方护甲公式的同一口径；马铠无韧性。伤害被马铠减免）。 */
export function horseArmorReduction(points: number, damage: number): number {
  if (points <= 0 || damage <= 0) return 0;
  const reduced = Math.min(20, Math.max(points / 5, points - (4 * damage) / 8));
  return Math.max(0, Math.min(0.8, reduced / 25));
}
/** 马铠物品 → 护甲点（非马铠返回 0）。官方 /w/Horse_Armor：皮革 3 / 铜 4 / 铁 5 / 金 7 / 钻石 11。 */
const HORSE_ARMOR_POINTS_OF_ITEM: ReadonlyMap<number, number> = new Map<number, number>([
  [IT_HORSE_ARMOR_LEATHER, HORSE_ARMOR_POINTS.leather],
  [IT_HORSE_ARMOR_COPPER, HORSE_ARMOR_POINTS.copper],
  [IT_HORSE_ARMOR_IRON, HORSE_ARMOR_POINTS.iron],
  [IT_HORSE_ARMOR_GOLD, HORSE_ARMOR_POINTS.gold],
  [IT_HORSE_ARMOR_DIAMOND, HORSE_ARMOR_POINTS.diamond],
]);
export function horseArmorPointsOf(item: number): number {
  return HORSE_ARMOR_POINTS_OF_ITEM.get(item) ?? 0;
}
/** 马铠减伤后的伤害（马铠无耐久；仅成年马可装备）。 */
export function damageAfterHorseArmor(item: number, damage: number, breachLevel = 0): number {
  const rawPoints = horseArmorPointsOf(item);
  if (rawPoints <= 0 || damage <= 0) return damage;
  // 第16波：重锤破甲每级降低 15% 护甲有效性（官方 /w/Breach）。
  const points = rawPoints * maceBreachArmorFactor(breachLevel);
  return Math.max(0, Math.round(damage * (1 - horseArmorReduction(points, damage)) * 10) / 10);
}
/** 破甲对护甲点数的保留系数（与 mace_rules.maceBreachArmorFactor 同式；此处在 mobrules 内联
 *  以避免 mobrules → mace_rules → enchants → blocks 的额外依赖链）。 */
function maceBreachArmorFactor(breachLevel: number): number {
  return Math.max(0.4, 1 - 0.15 * Math.max(0, Math.floor(breachLevel)));
}
/** R86：可「反复骑乘驯化」的坐骑（官方 Horse/Donkey/Mule/Llama；骆驼天然已驯服）。 */
export const RIDE_TAME_TYPES: ReadonlySet<string> = new Set(['horse', 'donkey', 'mule', 'llama']);
export function isRideTameType(type: string): boolean {
  return RIDE_TAME_TYPES.has(type);
}
/** 官方骑乘速度口径：马/驴/骡/骆驼用属性速度（4.86–14.57 格/秒）。
 *  项目把官方值折到玩家移动尺度（×0.5，和旧马 3.6 同量级），仍保留个体差异。 */
export function rideSpeedOf(type: string, speed: number): number {
  if (type === 'camel') return 2.6;
  if (type === 'pig') return 1.8;
  return Math.max(2.2, Math.min(9, speed * 0.5));
}
/** 羊驼繁殖强度遗传（官方幼驼强度取父母平均附近；项目口径 ±1 抖动、收敛 1..5）。 */
export function llamaBreedStrength(a: number, b: number, random: () => number = Math.random): number {
  const base = (Math.max(1, Math.min(5, Math.trunc(a))) + Math.max(1, Math.min(5, Math.trunc(b)))) / 2;
  const v = Math.round(base + (random() - 0.5) * 2);
  return Math.max(1, Math.min(5, v));
}
/** 鹦鹉驯化食材（官方 /w/Parrot：任意种子；项目内四种种子）。 */
export const PARROT_TAME_ITEMS: ReadonlySet<number> = new Set([IT_SEEDS, IT_BEETROOT_SEEDS, IT_MELON_SEEDS, IT_PUMPKIN_SEEDS]);
export function isParrotTameItem(item: number): boolean {
  return PARROT_TAME_ITEMS.has(item);
}
/** 豹猫信任食材（官方 /w/Ocelot：生鳕鱼/生鲑鱼）。 */
export const OCELOT_TRUST_ITEMS: ReadonlySet<number> = new Set([IT_COD, IT_SALMON]);
export function isOcelotTrustItem(item: number): boolean {
  return OCELOT_TRUST_ITEMS.has(item);
}
/** 羊驼强度滚动（官方 32.8% 各 1–3，0.8% 各 4/5）；注入 r ∈ [0,1) 可测端点。 */
export function llamaStrengthRoll(r: number): number {
  if (r < 0.328) return 1;
  if (r < 0.656) return 2;
  if (r < 0.984) return 3;
  if (r < 0.992) return 4;
  return 5;
}
/** 羊驼储物格数（官方 strength × 3 → 3..15）。 */
export function llamaChestSlots(strength: number): number {
  return Math.max(1, Math.min(5, Math.trunc(strength))) * 3;
}
/** 骆驼疾冲（官方每 2.75s 一次、最长 12 格前 + 1 格上）。 */
export const CAMEL_DASH = { cooldown: 2.75, distance: 12, up: 1 } as const;
/** 鹦鹉驯化概率（官方 /w/Parrot：每次喂种子 1/10）。 */
export const PARROT_TAME_CHANCE = 0.1;
/** 豹猫信任概率（官方 /w/Ocelot：每次喂生鱼 1/3）。 */
export const OCELOT_TRUST_CHANCE = 1 / 3;
/** 鹦鹉驯化掷骰（纯函数，注入 random 可测端点）。 */
export function parrotTameRoll(random: () => number = Math.random): boolean {
  return random() < PARROT_TAME_CHANCE;
}
/** 豹猫信任掷骰（纯函数，注入 random 可测端点）。 */
export function ocelotTrustRoll(random: () => number = Math.random): boolean {
  return random() < OCELOT_TRUST_CHANCE;
}
/** 骑乘座位高度（相对坐骑脚部原点；玩家相机再 +1.62）。旧猪 0.35 保持——其余按模型高度取近似。 */
export const RIDE_SEAT_OFFSET: Readonly<Record<string, number>> = {
  pig: 0.55, horse: 1.55, donkey: 1.35, mule: 1.45, camel: 1.95, llama: 1.5, boat: 0.3, minecart: 0.5,
};
export function rideSeatOffset(type: string): number {
  return RIDE_SEAT_OFFSET[type] ?? 0.35;
}
/** R86 声明式主世界生成表（项目口径：新生物统一走表；生成判定每 2.2s 一拍，规则数固定）。 */
export interface SpawnRule {
  type: string;
  cap: number;
  chance: number;
  group: number;
  biome?: 'jungle' | 'plains';
  ground: 'grass' | 'sand';
  dayOnly: boolean;
}
export const R86_SPAWN_RULES: readonly SpawnRule[] = [
  { type: 'llama', cap: 3, chance: 0.05, group: 2, biome: 'plains', ground: 'grass', dayOnly: true },
  { type: 'camel', cap: 2, chance: 0.04, group: 2, ground: 'sand', dayOnly: true },
  { type: 'parrot', cap: 4, chance: 0.12, group: 2, biome: 'jungle', ground: 'grass', dayOnly: true },
  { type: 'ocelot', cap: 3, chance: 0.08, group: 1, biome: 'jungle', ground: 'grass', dayOnly: false },
];

/* ---------------- 繁殖深化与动物 AI 深化（R58） ----------------
 * 官方口径（minecraft.wiki/w/Breeding、/w/Sheep、/w/Chicken、/w/Cow、/w/Pig，2026-11）：
 * - PanicGoal：被动动物（牛/羊/猪/鸡）受伤后随机方向快逃约 3 秒（路径目标为周边随机点，
 *   不是固定背向攻击者）。
 * - SheepEatGrass：所有羊随机低头吃脚下的草方块（草方块变泥土）；剪过毛的羊吃草恢复羊毛；
 *   吃草不掉羊毛。间隔 60–120s 一次。
 * - Chicken：每 6000–12000 tick（300–600 秒）下一枚蛋。
 * - FollowParentGoal：幼崽跟随 8 格内的父母（贴身后停下）；parent 为运行时引用，不落档。
 * - LoveMode 汇合：双方都在求爱期时互相靠近（进入 8 格由 canPair/tryBreed 配对）。 */

/** panic 快逃时长（秒，官方 PanicGoal 约 3s）。 */
export const PANIC_SECONDS = 3;
/** panic 适用的被动动物（官方 Cow/Sheep/Pig/Chicken 的 PanicGoal；其余生物保持既有逃离语义）。 */
export const PANIC_TYPES: readonly string[] = ['cow', 'sheep', 'pig', 'chicken'];
/** panic 方向（纯函数，契约注入 r 测端点）：r ∈ [0,1) → yaw（与实体 yaw 同约定）。 */
export function panicYaw(r: number): number {
  return (((r % 1) + 1) % 1) * Math.PI * 2;
}
/** 官方 SheepEatGrass 判定间隔区间（秒）：60–120s 一次。 */
export const EAT_GRASS_MIN = 60, EAT_GRASS_MAX = 120;
export function eatGrassDelay(random: () => number = Math.random) {
  return EAT_GRASS_MIN + random() * (EAT_GRASS_MAX - EAT_GRASS_MIN);
}
/** 官方 Chicken 下蛋间隔区间（秒）：6000–12000 tick = 300–600s。 */
export const EGG_DELAY_MIN = 300, EGG_DELAY_MAX = 600;
export function eggDelay(random: () => number = Math.random) {
  return EGG_DELAY_MIN + random() * (EGG_DELAY_MAX - EGG_DELAY_MIN);
}
/** 幼崽跟随父母（官方 FollowParentGoal）：8 格内跟随、贴身 2.2 格内停下。 */
export const BABY_FOLLOW_RANGE = 8, BABY_FOLLOW_STOP = 2.2;
/** 求爱汇合扫描半径（双方求爱时互相靠近；进入 8 格由 canPair 配对）。 */
export const LOVE_SEEK_RANGE = 16;

/* ---------------- 羊的 16 色（Day9） ----------------
 * 颜色序号 0..15 = 官方 Java 存档的 Color byte / 染料顺序（minecraft.wiki/w/Sheep 的 ID 表），
 * entities（状态/染色/渲染/快照）、crafting（调和与染羊毛配方）与契约测试共用本表，不得改动：
 *   0=white 1=orange 2=magenta 3=light_blue 4=yellow 5=lime 6=pink 7=gray
 *   8=light_gray 9=cyan 10=purple 11=blue 12=brown 13=green 14=red 15=black
 */
/* —— D517 狼毛色变体（官方 9 变体 /w/Wolf#Variants：pale/woods/snowy/ashen/black/chestnut/rusty/spotted/snowy；
 * 本项目以模型着色近似——生成均匀随机、随实体快照 color 槽持久化（复用羊的 length-10 槽）。 */
export const WOLF_VARIANTS: ReadonlyArray<readonly [number, number, number]> = [
  [0xb4, 0xb4, 0xb4], // pale 淡灰（默认）
  [0x5a, 0x46, 0x32], // woods 深棕
  [0xe8, 0xe8, 0xec], // snowy 雪白
  [0x52, 0x52, 0x5a], // ashen 暗灰
  [0x2e, 0x2e, 0x33], // black 黑
  [0x8a, 0x5a, 0x3a], // chestnut 栗
  [0xc0, 0x7a, 0x4a], // rusty 锈橙
  [0x9a, 0x8a, 0x6a], // spotted 斑驳（单色近似）
  [0xd8, 0xdc, 0xe4], // snowy 浅蓝白（官方另一雪地变体）
];
export function wolfSpawnColor(random: () => number = Math.random): number {
  return Math.floor(random() * WOLF_VARIANTS.length) % WOLF_VARIANTS.length;
}
export const SHEEP_COLORS: readonly string[] = [
  'white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray',
  'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black',
];
/** 颜色序号 → 对应色羊毛方块（16 色羊毛均已在 blocks.ts 注册进 BLOCKS/OPAQUE）。 */
export const WOOL_OF_COLOR: readonly number[] = [
  WOOL_WHITE, WOOL_ORANGE, WOOL_MAGENTA, WOOL_LIGHT_BLUE, WOOL_YELLOW, WOOL_LIME, WOOL_PINK, WOOL_GRAY,
  WOOL_LIGHT_GRAY, WOOL_CYAN, WOOL_PURPLE, WOOL_BLUE, WOOL_BROWN, WOOL_GREEN, WOOL_RED, WOOL_BLACK,
];
/** 颜色序号 → 对应染料物品（白 = 骨粉 IT_BONE_MEAL，官方 Bedrock 同一物品充当白色染料）。 */
export const DYE_OF_COLOR: readonly number[] = [
  IT_BONE_MEAL, IT_DYE_ORANGE, IT_DYE_MAGENTA, IT_DYE_LIGHT_BLUE, IT_DYE_YELLOW, IT_DYE_LIME, IT_DYE_PINK,
  IT_DYE_GRAY, IT_DYE_LIGHT_GRAY, IT_DYE_CYAN, IT_DYE_PURPLE, IT_DYE_BLUE, IT_DYE_BROWN, IT_DYE_GREEN,
  IT_DYE_RED, IT_DYE_BLACK,
];
/** 把任意输入收敛到合法颜色序号 0..15（非整数 / 越界 / NaN → 0 白）。存档与测试入参的统一闸口。 */
export function sheepColorIndex(value: number): number {
  const v = Math.trunc(value);
  return v >= 0 && v <= 15 ? v : 0;
}
/** 染料物品 → 颜色序号（DYE_OF_COLOR 的逆映射；不是染料物品返回 -1）。 */
export function sheepColorOfDye(item: number): number {
  return DYE_OF_COLOR.indexOf(item);
}

/** 官方自然生成颜色概率（minecraft.wiki/w/Sheep 的 Spawn 颜色表，累计区间实现；
 *  白 81.836%、浅灰 5%、灰 5%、黑 5%、棕 3%、粉 0.164%，合计 100%。
 *  其余 10 色自然生成概率为 0，只能通过染色获得）。 */
const SPAWN_COLOR_BANDS: ReadonlyArray<readonly [number, number]> = [ // [区间上界(不含), 颜色序号]
  [0.81836, 0],   // white
  [0.86836, 8],   // light_gray
  [0.91836, 7],   // gray
  [0.96836, 15],  // black
  [0.99836, 12],  // brown
  [1.0, 6],       // pink
];
/** 生成时随机羊色：注入 random 可测端点（0 → 白、0.999 → 粉、区间边界严格小于）。 */
export function sheepSpawnColor(random: () => number = Math.random): number {
  const r = random();
  for (const [hi, color] of SPAWN_COLOR_BANDS) if (r < hi) return color;
  return 0; // r ≥ 1（异常随机源）兜底为白
}

/** 颜色序号域的官方调和表（minecraft.wiki/w/Sheep#Breeding 的 "Color mixing" 9 组，与
 *  blocks.DYE_MIXES 同源 —— 由它 + SHEEP_COLORS/DYE_OF_COLOR 推导；键 = 两色名按字典序排序）。 */
const MIX_OF_COLOR_PAIR: ReadonlyMap<string, number> = (() => {
  const colorOfDye = new Map<number, number>();
  DYE_OF_COLOR.forEach((dye, c) => colorOfDye.set(dye, c));
  const map = new Map<string, number>();
  for (const [pair, dye] of Object.entries(DYE_MIXES)) {
    const names = pair.split(',').sort();
    const a = SHEEP_COLORS.indexOf(names[0]), b = SHEEP_COLORS.indexOf(names[1]);
    const mixed = colorOfDye.get(dye);
    if (a >= 0 && b >= 0 && mixed !== undefined) map.set([SHEEP_COLORS[a], SHEEP_COLORS[b]].sort().join(','), mixed);
  }
  return map;
})();
/** 幼羊颜色（官方 Sheep#Breeding）：两亲本同色 → 同色；异色但「对应染料可调和出第三色」
 *  → 幼羊取混合色（如 blue+white → light_blue）；不可调和 → 等概率随机取一亲本。
 *  注入 random 只在「不可调和」分支被消耗，同色 / 混合两条路径确定。 */
export function babySheepColor(a: number, b: number, random: () => number = Math.random): number {
  const pa = sheepColorIndex(a), pb = sheepColorIndex(b);
  if (pa === pb) return pa; // 同色亲本 → 同色幼羊
  const mix = MIX_OF_COLOR_PAIR.get([SHEEP_COLORS[pa], SHEEP_COLORS[pb]].sort().join(','));
  if (mix !== undefined) return mix; // 可调和 → 官方混合色
  return random() < 0.5 ? pa : pb;   // 不可调和 → 随机取一亲本
}

/* ---------------- 第六轮 R6-A（D163–168） ---------------- */

/* —— D163 日光找荫（官方 /w/Skeleton、/w/Zombie 的 seek shade：日光燃烧的敌对生物
 *    会寻找阴影躲避）—— 扫描半径与间隔；方向选择是纯函数（契约注入 skyLight 测端点）。 */
export const SHADE_SCAN_RADIUS = 8;      // 找荫扫描半径（格）
export const SHADE_SCAN_DISTANCES = [2, 4, 6, 8] as const; // 采样距离环
export const SHADE_SCAN_INTERVAL = 1.2;  // 扫描间隔（秒）

/** 找荫方向（纯函数）：samples = 周边采样 [dx, dz, skyLight]（dx/dz 相对生物格坐标、
 *  skyLight 0..15）。返回 skyLight < 15 的最近样本（yaw = atan2(-dx, -dz)，与实体
 *  yaw 同语义；dx/dz 为相对目标点偏移），全部被照亮（或空表）返回 null（继续既有 AI）。 */
export interface ShadeTarget { yaw: number; dx: number; dz: number }
export function shadeSeek(samples: ReadonlyArray<readonly [number, number, number]>): ShadeTarget | null {
  let best: { d2: number; dx: number; dz: number } | null = null;
  for (const [dx, dz, sky] of samples) {
    if (sky >= 15) continue;
    const d2 = dx * dx + dz * dz;
    if (best === null || d2 < best.d2) best = { d2, dx, dz };
  }
  if (!best) return null;
  return { yaw: Math.atan2(-best.dx, -best.dz), dx: best.dx, dz: best.dz };
}

/* —— D164 骷髅走位（官方 Skeleton strafe：射击期间垂直于视线方向横移）——
 * 换向间隔随机 1.5–3s；方向角 = 朝向目标的 yaw ± 90°。
 * R63 复核：D164 已实现——entities 射击分支写 m.strafeYaw（movement 的横移通道，
 * 模型朝向保持对准玩家），1.5–3s 随机换向；本批仅确认，无需重做。 */
export const SKELETON_STRAFE_FLIP_MIN = 1.5, SKELETON_STRAFE_FLIP_MAX = 3.0;
export function strafeFlipSeconds(random: () => number = Math.random): number {
  return SKELETON_STRAFE_FLIP_MIN + random() * (SKELETON_STRAFE_FLIP_MAX - SKELETON_STRAFE_FLIP_MIN);
}
/** 走位方向角：朝向目标的 facingYaw + dir×90°（dir = ±1，0 按 +1 处理）。 */
export function strafeYaw(facingYaw: number, dir: number): number {
  return facingYaw + (dir >= 0 ? 1 : -1) * Math.PI / 2;
}

/* —— D167 击退抗性（官方 Knockback Resistance 0..1）：铁傀儡 1.0（/w/Iron_Golem 信息框，
 *    「 immune to knockback」）。其他生物 0（零回归）。 —— */
export const KB_RESIST: Record<string, number> = { irongolem: 1.0, ravager: 0.7 };
export function knockbackResist(type: string): number {
  return KB_RESIST[type] ?? 0;
}

/* —— D168 小僵尸（官方 /w/Zombie 的 Baby Zombie）：夜间生成 5% 概率、移速约 ×2
 *    （官方幼年僵尸明显更快）、日光不燃烧（官方：幼年僵尸不会在日光下燃烧）、
 *    永远保持幼年（官方 Baby Zombie 不成长）。 —— */
export const BABY_ZOMBIE = { chance: 0.05, speed: 2.0 } as const;

/* —— D166 猫毛色变体（官方 Cat 11 花色 → 本项目 6 色子集）：花色序号由出生锚点 home
 *    确定性推导（与村民职业 tradeSeed 同型的坐标 hash），读档一致、无需新增存档字段。
 *    颜色为程序化模型盒的近似色（不是官方贴图）。 —— */
export interface CatVariant { key: string; body: number; head: number; ear: number; leg: number }
export const CAT_VARIANTS: readonly CatVariant[] = [
  { key: 'tabby',   body: 0x8a5a2a, head: 0x96662e, ear: 0x7a4c20, leg: 0x7f5224 }, // 虎斑棕（默认观感不变）
  { key: 'black',   body: 0x1c1c20, head: 0x24242a, ear: 0x141418, leg: 0x202026 },
  { key: 'red',     body: 0xc46a2a, head: 0xd27634, ear: 0xa85a22, leg: 0xb86228 },
  { key: 'white',   body: 0xe8e8e8, head: 0xf0f0f0, ear: 0xd8d8d8, leg: 0xdcdcda },
  { key: 'siamese', body: 0xd8c8a8, head: 0xe0d2b4, ear: 0x6a4a34, leg: 0x8a6a4a }, // 暹罗：奶油体 + 深棕点
  { key: 'gray',    body: 0x9a9aa0, head: 0xa4a4aa, ear: 0x84848a, leg: 0x909096 },
];
/** 猫花色序号：home 坐标确定性 hash（与 villagerTradeSeed 同型）→ 6 变体均匀分布。 */
export function catVariantIndex(homeX: number, homeZ: number): number {
  return (((homeX * 73856093) ^ (homeZ * 19349663)) >>> 0) % CAT_VARIANTS.length;
}

/* ---------------- 第六轮 R6-B（D169–174） ---------------- */

/* —— D169 掠夺者掉弩（官方 /w/Pillager 掉落表）：弩 8.5%，抢夺每级 +10%（近似官方
 *    +10.9%）。加入 mobDrops 的 pillager 分支（见下方函数内）。 —— */

/* —— D172 区域难度（官方 /w/Difficulty 的 Regional Difficulty 近似）——
 * 官方成分：全局难度档 ×（游戏时间因子 0..1（前 3 天线性爬升）+ 月相因子（满月 1.0 →
 * 新月 0.5）+ 深度因子（海平面以下越深越高）），结果 0..3 连续值。本实现三因子加权
 * time 1.2 + moon 0.8 + depth 1.0，乘全局档系数（简单 0.6 / 普通 1.0 / 困难 1.5，
 * 和平恒 0），封顶 3。月相 = dayCount % 8（0 = 满月，官方 8 相月循环）。 */
export function regionalDifficulty(gameDays: number, moonPhase: number, depthBelowSea: number, diff: number): number {
  if (diff <= 0) return 0;
  const timeF = Math.max(0, Math.min(1, gameDays / 3));
  const moonF = 1 - ((Math.trunc(moonPhase) % 8 + 8) % 8) / 8 * 0.5; // 满月 1.0 → 新月 0.5
  const depthF = Math.max(0, Math.min(1, depthBelowSea / 4));
  const d = Math.trunc(diff);
  const base = [0, 0.6, 1.0, 1.5][Math.max(0, Math.min(3, d))];
  return Math.min(3, (timeF * 1.2 + moonF * 0.8 + depthF * 1.0) * base);
}
/** D173/D174 官方装备生成（/w/Zombie、/w/Skeleton 的装备池近似）：区域难度高时概率戴盔。
 *  返回 0 = 不戴、1 = 铁、2 = 金、3 = 钻石。概率 = 区域难度 × 10%（封顶 30%，
 *  官方区域难度满值时约 0.15×装甲概率的近似）；档位铁 55% / 金 30% / 钻石 15%。 */
export function rollHelmetTier(regional: number, random: () => number): number {
  if (random() >= Math.min(0.3, Math.max(0, regional) * 0.1)) return 0;
  const r = random();
  return r < 0.55 ? 1 : r < 0.85 ? 2 : 3;
}
/** 装备档位 → 头盔物品 id（0 = 无）。戴盔的生物不在日光下燃烧（官方），死亡按官方
 *  装备掉落概率 8.5% + 抢夺每级 +1% 掉落（见 entities.killMob）。 */
export const HELMET_ITEM_OF_TIER: readonly number[] = [0, IT_HELMET, IT_GOLD_HELMET, IT_DIAMOND_HELMET];
/** 头盔盒的程序化配色（铁/金/钻石）。 */
export const HELMET_COLOR_OF_TIER: readonly number[] = [0, 0xd8d8d8, 0xf2c53d, 0x4aedd9];

/* ---------------- 第六轮 R6-C（D175–180）袭击系统 ---------------- */
/* 官方口径（minecraft.wiki/w/Raid、/w/Bad_Omen、/w/Hero_of_the_Village，2026-11 对拍近似）：
 * - 不祥之兆（Bad Omen）：击杀巡逻队长获得；等级 I–V（每杀一位在队内的队长 +1）；
 *   带着不祥之兆进入村庄即触发袭击（本项目：村庄中心 48 格半径）。
 * - 波次：数量随不祥之兆等级与难度增长；本项目每波 3+level（第 2 波起 +1）、
 *   level ≥ 2 的第 2 波起混入女巫；总波数 = 1 + level。
 * - 村庄英雄（Hero of the Village）：袭击胜利后获得，等级 = 不祥之兆等级，时长 40 分钟；
 *   交易折扣官方 Java：等级 I 30%，每多一级 +6.25%（V 级 55%），按初始价格向下取整且至少减 1
 *   （/w/Hero_of_the_Village、/w/Trading 实抓公式）。 */
export const RAID = {
  triggerRadius: 48,        // 带不祥之兆进村触发的半径（村庄中心）
  interWaveSeconds: 10,     // 波间休整（秒）
  waveBase: 3,              // 每波基础掠夺者数
  witchFromLevel: 2,        // 不祥之兆 ≥2 且第 2 波起加女巫
  heroSeconds: 2400,        // 村庄英雄时长（官方 40 分钟）
  heroBaseDiscount: 0.3,    // 等级 I 折扣 30%
  heroDiscountStep: 0.0625, // 每多一级 +6.25%
  heroMaxDiscount: 0.55,    // 等级 V 封顶 55%
  heroDiscountPerLevel: 0.05, // 兼容旧契约字段（等价展示值不再使用；见 heroDiscount）
  maxLevel: 5,              // 不祥之兆 / 村庄英雄上限（官方 I–V）
  badOmenSeconds: 6000,     // 不祥之兆时长（官方 100 分钟近似）
  raiderMelee: 2,           // 袭击者对村民的近战伤害（官方掠夺者不近战，本项目简化压力源）
  raiderMeleeCooldown: 1.2, // 袭击者近战间隔（秒）
  failRadius: 64,           // 村庄失守判定半径（该半径内无村民 → 袭击失败）
} as const;

/** 波次构成（纯函数）：第 wave 波（1 起）的袭击者类型序列。 */
export function raidWaveComposition(level: number, wave: number): string[] {
  const lv = Math.max(1, Math.min(RAID.maxLevel, Math.trunc(level)));
  const w = Math.max(1, Math.trunc(wave));
  const n = RAID.waveBase + (lv - 1) + (w > 1 ? 1 : 0);
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push('pillager');
  if (lv >= RAID.witchFromLevel && w >= 2) out.push('witch');
  if (w >= 3) out.push('vindicator');           // R13-B 官方：第 3 波起有卫道士
  if (w >= 4) out.push('vindicator');           // 第 4 波起两名
  if (w >= 3) out.push('ravager');              // 第18波 官方：第 3 波起 1 只未骑乘劫掠兽
  if (w >= 5) out.push('ravager');              // 官方普通难度第 5/6 波追加（项目以第二只近似）
  if (lv >= 3 && w >= 2) out.push('evoker');    // D493 官方：等级 3+ 的第 2 波起有唤魔者
  return out;
}
/** 袭击总波数 = 1 + 不祥之兆等级（官方波次随等级/难度增长，这里取线性近似）。 */
export function raidWaveCount(level: number): number {
  return 1 + Math.max(1, Math.min(RAID.maxLevel, Math.trunc(level)));
}
/** 点位是否在袭击区域内（进度与失败判定共用）。 */
export function inRaidArea(px: number, pz: number, cx: number, cz: number, r: number = RAID.triggerRadius): boolean {
  return Math.hypot(px - cx, pz - cz) <= r;
}
/** 村庄英雄交易折扣（D181 + 第18波公式对齐）：等级 0 → 0；1 → 30%；每多一级 +6.25%，
 *  封顶 55%（官方 /w/Hero_of_the_Village）。返回「初始价格的比例」，价格结算见
 *  trading_rules.tradePrice（⌊p×折扣⌋，至少减 1）。 */
export function heroDiscount(level: number): number {
  const lv = Number.isFinite(level) ? Math.max(0, Math.trunc(level)) : 0;
  if (lv <= 0) return 0;
  return Math.min(RAID.heroMaxDiscount, RAID.heroBaseDiscount + RAID.heroDiscountStep * (lv - 1));
}
/** 罗马数字等级文案（I–V；越界钳到 V）。 */
export function romanLevel(level: number): string {
  return ['I', 'II', 'III', 'IV', 'V'][Math.max(0, Math.min(4, Math.trunc(level) - 1))];
}

/* ---------------- R69+R70：掠夺者巡逻队路线 + 狐狸昼夜/叼物 ---------------- */

/* —— R69 掠夺者巡逻队（官方 /w/Pillager#Patrol）：5 只成队、沿固定环线路线行走（不袭击村庄——
 *    alignment 边界维持，与袭击系统的 raider 通道无关）。路线为纯函数生成：角度均分 +
 *    相位/半径抖动（hash 注入可测端点），不查地形——行走由实体重力/绕障兜底；
 *    消费端 entities.spawnPatrolSquad（全队共享同一路线、按序错开起点路点）。 —— */
export const PATROL_SQUAD_SIZE = 5;     // 每队 5 只（官方 patrol squad 2–5 只取上限口径）
export const PATROL_ROUTE_POINTS = 6;   // 环线路点数
export interface PatrolWaypoint { x: number; z: number }
/** 巡逻环线路线（纯函数）：围绕队中心的 6 个路点，路点为整数格坐标。 */
export function patrolWaypoints(cx: number, cz: number, salt: number,
  hash: (n: number) => number): PatrolWaypoint[] {
  const pts: PatrolWaypoint[] = [];
  for (let i = 0; i < PATROL_ROUTE_POINTS; i++) {
    const ang = i / PATROL_ROUTE_POINTS * Math.PI * 2 + hash(0x69c1 + i) * 0.6;
    const r = 6 + hash(0x69d1 + i) * 4; // 6–10 格半径抖动
    pts.push({ x: cx + Math.round(Math.cos(ang) * r), z: cz + Math.round(Math.sin(ang) * r) });
  }
  return pts;
}

/* —— R70 狐狸昼夜/叼物（官方 /w/Fox）：白天蜷睡（1000–11500 与 spiderNeutralLight 的白天段
 *    同一口径）、夜晚活动；生成小概率叼着小物件（官方 Fox held item 近似 10%——项目近似口径，
 *    池取本项目已有物品）。两者均为运行时状态：睡觉由 dayTime 每帧推导、叼物不落档
 *    （读档后不重推——叼物丢失，边界注释见 mob_save）。 —— */
export function foxAsleep(dayT: number): boolean {
  return dayT > 1000 && dayT < 11500;
}
export const FOX_CARRY_CHANCE = 0.1;
export const FOX_CARRY_POOL: readonly number[] = [IT_EMERALD, IT_RABBIT_FOOT, IT_FEATHER, IT_LEATHER];
/** 叼物池取值（纯函数，契约注入 r 测端点）：r ∈ [0,1) 均匀取池内物品。 */
export function foxCarryPick(r: number): number {
  return FOX_CARRY_POOL[Math.max(0, Math.min(FOX_CARRY_POOL.length - 1, Math.floor(r * FOX_CARRY_POOL.length)))];
}

/* —— 第16波：村民群系皮肤变体（官方 /w/Villager 七群系外观的项目子集）——
 * 变体序号与 mob_models.applyVillagerVariant 的配色表一一对应：
 *   0 平原 / 1 针叶林 / 2 雪原 / 3 热带草原 / 4 草甸 / 5 丛林。
 * 皮肤由出生点群系确定性推导（overworldBiomeAt），不落新存档字段（读档按当前位置重推）。 */
export function villagerVariantOfBiome(b: string): number {
  if (b === 'snow') return 2;
  if (b === 'taiga') return 1;
  if (b === 'savanna' || b === 'badlands' || b === 'desert') return 3;
  if (b === 'meadow') return 4;
  if (b === 'jungle' || b === 'bamboo_jungle' || b === 'swamp') return 5;
  return 0; // 平原 / 樱花树林 / 未知
}
