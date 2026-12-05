/* 我的世界 — 网页版
 * 角色模型与生物（Steve / 猪羊牛鸡 / 村民）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import type { ItemStack } from './types'; // 第19波：羊驼储物格元素类型（仅类型，编译期擦除）
import { H, SEA, SEED, NETHER_WORLD, END_WORLD, curBright, dead, dayCount, dayTime, restT, _setRestT, _setShieldDisabledT } from './config';
import { hash2 } from './noise';
import { gameRules } from './config';
import { weather, wCur } from './weather';
import { IT_TRIDENT, DIRT, GOLD_BLOCK, GRASS, GRASS_JUNGLE, GRASS_SWAMP, IRON_BLOCK, IT_EGG, IT_EMERALD, IT_LEAD, IT_SPLASH_POISON, IT_SPLASH_WEAKNESS, IT_SPLASH_HARMING, IT_SPLASH_SLOWNESS, IT_TIPPED_SLOWNESS, IT_TIPPED_SLOWNESS_EXT, IT_TIPPED_SLOWNESS_IV, ITEMS, AIR, DOOR_WOOD, PUMPKIN, WATER, LAVA, BLOCKS, SNOW_LAYER, SNOW, SAND , IT_PEARL, IT_DRAGON_EGG, IT_NETHER_STAR, IT_COD, IT_INK_SAC, IT_BONE, IT_COAL, IT_BLAZE_POWDER, IT_GOLD_NUGGET, IT_FLESH, IT_STRING, IT_ELYTRA, END_CRYSTAL, IT_DRAGON_BREATH, IT_OMINOUS_BANNER,
  BEEHIVE, isBeehive, LOG, DANDELION, POPPY, ALLIUM, CORNFLOWER, AZURE_BLUET, OXEYE_DAISY, IT_SADDLE,
  IT_TURTLE_SCUTE, IT_GOAT_HORN, IT_ARMADILLO_SCUTE, IT_WOLF_ARMOR,
  IT_SLIME_BALL, FROGLIGHT_OCHRE, FROGLIGHT_VERDANT, FROGLIGHT_PEARLESCENT,
  BEDROCK, END_PORTAL_TILE, END_GATEWAY, CHORUS_FLOWER, CHORUS_PLANT, TALL_GRASS } from './blocks'; // 第9波产物/蛙明灯 + 第12波末地深化方块
import { biomeAt, overworldBiomeAt, citadelCenter, dungeonNear, heightAt, monumentCenter, outpostCenter, villageNear, witchHutCenter, locateStructure, endCitySites, endObsidianPillars, netherBiomeAt, bastionCenter, type NetherBiome } from './worldgen';
import { endPoolLayout, endPoolCrystalSpots, isEndRespawnCrystalStand, dragonRespawnReady, cagedPillarIndices, endGatewaySite,
  endermanStareHit, endermanTeleportOffset, endermanCanCarry, ENDERMAN_ANGRY_SECONDS, ENDERMAN_WATER_DAMAGE, ENDERMAN_WATER_INTERVAL } from './end_rules'; // 第12波末地深化纯规则
import { getBlock, setBlock } from './world';
import { extCells } from './ext_registry'; // 第0波：蜂巢查询走增量登记表（此前每只蜂全扫 chunks.values() × ext）
import { claimWorkstation } from './wonder_r30_station';
import { DRAGON_STATS, DRAGON_REGEN_DIST, dragonNextPhase, dragonRegen, dragonSteer } from './wonder_r32_dragon';
import { WITHER_STATS, witherNextPhase, witherSteer } from './wonder_r34_wither';

// R30 工作站认领状态（模块级；stationClaims 存工作站坐标 key，claimedVillagers 存已认领村民）
const stationClaims = new Set<string>();
const claimedVillagers = new Set<unknown>();
let mobFrameN = 0;
/** 主循环成员判定集合：模块级复用（clear + 重填），避免每帧 new Set 分配内部哈希表。 */
const liveMobSet = new Set<Mob>();
let lastPlayerHealth = 20; // 玩家受伤检测（停肩鹦鹉受惊飞离；运行时镜像，不落档）
let gossipShareT = 20; // 第18波：村民交谈传播八卦（20s 一拍，只扫在场村民，O(v²) 小集）
/* 第18波 工作站 POI 注销（登记制）：村民死亡/工作站被拆除时按坐标释放，不做周期全表扫描。 */
const stationKeyOf = (x: number, y: number, z: number): string => `${x},${y},${z}`;
/** 释放某村民占用的工作站（无占用静默）。 */
export function releaseVillagerStation(m: Mob | null | undefined): void {
  if (!m || !m.station) return;
  stationClaims.delete(stationKeyOf(m.station.x, m.station.y, m.station.z));
  claimedVillagers.delete(m);
  m.station = undefined;
  m.prof = undefined;
}
/** 方块被拆除时释放该坐标的工作站占用（interaction.setBlock(AIR) 后调用；O(1)）。 */
export function releaseStationAt(x: number, y: number, z: number): void {
  const key = stationKeyOf(x, y, z);
  if (!stationClaims.has(key)) return;
  stationClaims.delete(key);
  for (const v of claimedVillagers) {
    const vm = v as { station?: { x: number; y: number; z: number }; prof?: string };
    if (vm.station && stationKeyOf(vm.station.x, vm.station.y, vm.station.z) === key) {
      vm.station = undefined;
      vm.prof = undefined;
      claimedVillagers.delete(v);
      break;
    }
  }
  markSaveDirty();
}
/** 存档整体重建前清空工作站认领登记：旧 Mob 对象随 restoreMobs 一并废弃，
 *  不清空会在集合里留下已释放对象的悬挂引用与过期坐标占用。 */
export function resetStationClaims(): void {
  stationClaims.clear();
  claimedVillagers.clear();
}
(globalThis as Record<string, unknown>).__mcReleaseStationAt = releaseStationAt; // explosion/piston 等非玩家拆除路径
import { getLightRaw } from './lighting';
import { camera, scene } from './render';
import { burst, emitSmoke, spawnArrow, spawnDrop, spawnProj, spawnParticles } from './fx';
import { touchMove } from './touch_state';
import { isSolid, player, keys } from './player';
import { camDir } from './interaction';
import { damage } from './survival';
import { deserializeEntities, serializeEntities, markSaveDirty } from './savedata';
import { addEffect, effectRemaining } from './effects';
import { playNoise, playTone, sndMobAt, sndPatrolHorn, sndSquid } from './audio';
import { CAT, CREEPER, IRONGOLEM, LEASH, PHANTOM, PILLAGER, SKELETON, SNOWGOLEM, WITCH, WOLF, ZOMBIE, BABY_FEED_SPEEDUP, BABY_GROW_SECONDS, BABY_SCALE, BREED_COOLDOWN, DIFF_PEACEFUL, LOVE_SECONDS,
  WOOL_OF_COLOR, arrowDamage, babySheepColor, canEnterLove, canPair, canShoot, difficulty, golemAttackDamage, grazeDelay, hostileSpawnAllowed,
  isBreedFood, meleeHitAllowed, mobDrops, mobMeleeDamage, onDifficultyChanged, phantomSpawnAllowed, sheepColorIndex, sheepColorOfDye, wolfSpawnColor,
  shadeSeek, SHADE_SCAN_DISTANCES, SHADE_SCAN_INTERVAL, SHADE_SCAN_RADIUS, sheepSpawnColor, shearWool, spiderNeutralLight,
  strafeFlipSeconds, strafeYaw, BABY_ZOMBIE, CAT_VARIANTS, catVariantIndex, knockbackResist,
  SLIME, slimeHopDelay, slimeHopIndex,
  regionalDifficulty, rollHelmetTier, HELMET_ITEM_OF_TIER, HELMET_COLOR_OF_TIER,
  PANIC_SECONDS, PANIC_TYPES, panicYaw, eatGrassDelay, eggDelay, BABY_FOLLOW_RANGE, BABY_FOLLOW_STOP, LOVE_SEEK_RANGE,
  PATROL_SQUAD_SIZE, patrolWaypoints, type PatrolWaypoint, foxAsleep, FOX_CARRY_CHANCE, foxCarryPick, GHAST,
  BREED_FOOD, breedXp, isTemptingItem, temptShouldMove, TEMPT_RANGE, // R80 繁殖经验 / 手持食物诱惑
  POLAR_CUB_PROTECT_RANGE, POLAR_AGGRO_RANGE,
  HORSE_ATTR, rollHorseStats, breedHorseStats, horseTameAttempt, horseTameThreshold, horseJumpVelocity, // R86 马属性/驯化/遗传
  damageAfterHorseArmor, horseArmorPointsOf, isRideTameType, rideSpeedOf, llamaStrengthRoll, llamaBreedStrength, llamaChestSlots, CAMEL_DASH, // R86 骑乘/羊驼/骆驼
  R86_SPAWN_RULES, W9_SPAWN_RULES, type HorseStats,
  SKELETON_TRAP, skeletonTrapTriggers, ILLUSIONER, barterLoot, BARTER_SECONDS, RAVAGER, ZOMBIE_VILLAGER } from './mobrules'; // 第10波：骷髅马陷阱/幻术师 // R83 猪灵以物易物
import { updateSpawners } from './spawner'; // 第10波：刷怪笼运行时（登记制节拍）
import { W9_MOB_HEALTH, W9_AI, goatColorByte, goatScreamingOf, goatHornsOf, goatRamDamage, goatScreamingRoll, goatBreedScreaming,
  armadilloRolledDamage, armadilloScuteDelay, axolotlPlayDeadRoll, axolotlBreedVariant, axolotlVariantRoll, pandaVariantRoll, frogVariantOfBiome,
  froglightOfVariant, snifferDigLoot, snifferDigDelay, frogTadpoleCount, wolfArmorAbsorb, wolfArmorRepair, WOLF_ARMOR_MAX_DURABILITY,
  AXOLOTL_SPAWN_CAP } from './wonder_r87_wave9.ts';
import { mobBody as mobBodyBase, villagerVariantOfBiome } from './mobrules';
/** R53 潜影贝碰撞体旁表（mobrules.MOB_BODY 无条目——默认 0.6×1.2 与官方 1×1 壳体不符；
 *  mobrules 不在本批白名单，entities 侧包一层旁查，调用方语义不变）。 */
const MOB_BODY_OVERRIDE: Record<string, { w: number; h: number }> = { shulker: { w: 1, h: 1 } };
function mobBody(type: string) { return MOB_BODY_OVERRIDE[type] ?? mobBodyBase(type); }
import { acquireMobModel, releaseMobModel, applyShearedLook, applyCatVariant, applyHelmet, applyWolfVariant, applyFoxCarry, applyHorseArmor, applyLlamaCarpet, applyW9Variant, applyWolfArmor, applyVillagerVariant, modelPoolStats, sheepWoolHex, applyEndermanCarry } from './mob_models';
import { serializeMobs, restoreMobs } from './mob_save';

/** 模型池状态（测试钩子）：已缓存模型数 / 场景中模型对象数。 */
export function mobModelStats() {
  const p = modelPoolStats();
  return { pooled: p.pooled, live: mobs.length, types: p.types };
}
// —— 解耦 re-export：既有导入路径（'./entities'）保持不变 ——
export { sheepWoolHex, applyShearedLook, serializeMobs, restoreMobs };
import { blockLoot } from './mining';
import { achvBreed, achvDungeonFound, achvKill, achvGolemBuilt, achvPhantomKilled, achvTameWolf, achvDragonKilled, achvWitherKilled } from './achievements';
import { explodeAt } from './explosion';
import { bumpStat } from './stats';
import { achvRide } from './achievements';
import { armorSlots } from './armor';
import { ENCH_LOOTING, ENCH_THORNS, enchListLevel } from './enchants';
import { selIdx, slots } from './inventory';
import { findPath } from './pathfind';
import type { Vec3i } from './pathfind';
import { mobXp } from './experience';
import { spawnOrbs, updateOrbs } from './orbs';
import { VILLAGER_BREED_COOLDOWN, VILLAGER_BABY_GROW_SECONDS, isVillagerFood, villagerFeed, canVillageBreed,
  villagePopulationCap, villageKeyOf, countVillagePopulation, cureSeconds, TRADER_DESPAWN_SECONDS,
  TRADER_LLAMA_COUNT, traderShouldTurnInvisible, TRADER_VISIBILITY_TICK, golemSpawnAllowed, GOLEM_SPAWN_CHANCE,
  VILLAGE_SPAWN_RULES, ZOMBIE_VILLAGER_HEALTH } from './village_rules';
import { addGossip, shareGossip, GOSSIP_WITNESS_RADIUS, GOSSIP_CURE_SPREAD_RADIUS } from './gossip';


/* ============================================================
   动物：猪 / 羊（游走 AI，被打会逃跑）
============================================================ */
type AiState = 'idle' | 'wander' | 'chase' | 'attack' | 'flee';
export interface Mob {
  type: string;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  timer: number;
  moving: boolean;
  flee: number;
  hurtT: number;
  health: number;
  phase: number;
  legs: THREE.Group[];
  mats: Array<{ mat: THREE.MeshBasicMaterial; base: THREE.Color }>;
  home: { x: number; z: number } | null;
  kbT: number;
  kbx: number;
  kbz: number;
  hostile: boolean;
  group: THREE.Group;
  head?: THREE.Group;
  arms?: THREE.Group[];      // 人形手臂枢轴（攻击挥臂 / 行走摆臂；由模型池注入）
  wings?: THREE.Group[];      // 飞行体翅膀枢轴（扇翅动画）
  tail?: THREE.Group;         // 水生/长尾生物尾部枢轴（摆尾划鳍）
  atkAnimT?: number;         // 攻击挥臂动画剩余秒数（>0 时播放下劈挥臂）
  runGait?: boolean;          // 本帧为奔跑步态（步频/摆幅高于行走；速度阈值见姿态段）
  probeHold?: boolean;        // R3 取证冻结（探针专用，缺省关闭）：AI 链后还原探针设定的 moving/flee
  probeMoving?: boolean;      // 取证冻结目标 moving
  probeFlee?: number;         // 取证冻结目标 flee
  dying?: number;
  deathDir?: number;
  magT?: number;
  magnet?: { x: number; z: number } | null;
  sndT?: number;
  burnAcc?: number;
  smokeT?: number;
  atkCd?: number;
  shootT?: number;
  aiState: AiState;
  losT: number;                 // 距上次看见目标的秒数（用于丢失视线后的短暂记忆）
  losCache?: boolean;           // 视线判定结果（0.1s 刷新一次，避免每帧沿线采样）
  losTick?: number;
  seenX?: number;               // 最后已知目标位置
  seenZ?: number;
  sheared?: boolean;            // 羊：已剪毛（无毛外观、不再掉羊毛）
  grazeT?: number;              // 羊：距下次吃草判定的秒数
  woolMesh?: THREE.Mesh;        // 羊：羊毛身体盒（剪毛时缩身换色）
  woolMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color }; // 羊毛身体盒的材质条目
  color?: number;               // 羊：羊毛颜色序号 0..15（官方 Color byte；缺省 0 = 白，见 mobrules.SHEEP_COLORS）
  burned?: boolean;             // 死于火焰 → 掉熟肉
  fireT?: number;               // 燃烧剩余秒数（火附加/火矢点燃；Day15+24）
  poisonT?: number;             // 中毒剩余秒数（喷溅药水；D35，不致死）
  charged?: boolean;            // 苦力怕：被闪电充能（爆炸伤害 ×2 + 蓝环粒子；D109）
  captain?: boolean;            // 掠夺者：巡逻队队长（D147，掉绿宝石 1-3，官方灾厄旗帜替代）
  cartDir?: [number, number];   // 矿车（D472）：轨道运动方向
  cartSpd?: number;             // 矿车：当前速度（格/s）
  castT?: number;               // 唤魔者（D493）：施法节拍倒计时
  castNext?: 'fangs' | 'vex';   // 唤魔者：下一次施法类型
  fangT?: number;               // 唤魔者：尖牙前摇剩余秒
  fangX?: number; fangZ?: number; // 尖牙落点
  giftedDay?: number;           // 猫：最近送礼的游戏日（D156 每天一份）
  drinkT?: number;              // 女巫：饮药冷却剩余秒数（低血自疗；D111）
  saddled?: boolean;            // 猪：已装鞍（可骑乘；D38）
  ridden?: boolean;             // 正被骑乘（AI 挂起，由玩家输入驱动）
  meltAcc?: number;             // 雪傀儡：雨天消融累计
  fireAcc?: number;             // 燃烧伤害累计（每 0.5s 1 点）
  detourT?: number;             // 侧向绕障剩余时间（秒）；>0 时不按目标朝向行走
  doorT?: number;               // R9-I D275 困难难度破门进度（秒；官方 Zombie 破门 3s）
  pollT?: number;               // R10-G 蜜蜂授粉计时
  homeY?: number;               // R10-G 蜜蜂悬飞基准高度
  slimeSize?: number;           // R12-A 史莱姆档位（4 大 / 2 中 / 1 小；官方 16/4/1 → 本项目 16/8/4）
  hopT?: number;                // R63 史莱姆跳跃步态：距下次起跳秒数（mobrules.SLIME / slimeHopDelay）
  despawnT?: number;            // R14-B 流浪商人寿命（秒；300s 后消失——官方『来去匆匆』近似）
  /* —— 第10波「敌对生物生成与刷怪系统」运行时状态 —— */
  trap?: boolean;               // 骷髅马陷阱：待触发（玩家 10 格内 → 闪电 + 4 骷髅骑士；不落档，边界）
  decoy?: boolean;              // 幻术师镜像分身：1 HP、无掉落/经验、10s 消散（不落档）
  trident?: boolean;            // R12-C D349 溺尸持三叉戟（5% 生成；死亡 8.5%+抢夺掉落；无视觉与投掷 AI——边界）
  detourYaw?: number;           // 绕障方向
  path?: Vec3i[];               // A* 路径（被挡时计算，走到尽头或超时清空）
  pathI?: number;               // 当前路径点索引
  tradeSeed?: number;           // 村民：职业与交易表的确定性种子（由出生锚点 home 推导，随存档一致）
  /* —— 第18波 村民经济/袭击 —— */
  prof?: string;                // 村民职业（工作站认领结果；缺省按 tradeSeed 推导）
  station?: { x: number; y: number; z: number }; // 已认领工作站坐标（运行时；拆除后转职）
  foodPoints?: number;          // 村民繁殖意愿营养点数（0..12，官方 /w/Breeding）
  weakT?: number;               // 僵尸村民：虚弱剩余秒数（喷溅虚弱药水施加，治愈前置）
  cureT?: number;               // 僵尸村民：治愈转化剩余秒数（180–300s 掷定）
  cured?: boolean;              // 已被治愈（恢复为村民后保留职业）
  invisible?: boolean;          // 流浪商人：隐身药水状态（夜晚 true / 白天牛奶解除）
  visT?: number;                // 流浪商人：隐身/牛奶检查节拍
  traderLlama?: boolean;        // 行商羊驼标记（随流浪商人生成，蓝地毯）
  ownerTrader?: Mob;            // 行商羊驼：所属流浪商人（运行时引用，不落档）
  pathT?: number;               // 下次允许重算路径的冷却
  loveT?: number;               // 求爱剩余秒数（>0 时与其他同类求爱个体配对繁殖）
  breedCd?: number;             // 繁殖冷却剩余秒数（官方 5 分钟）
  baby?: boolean;               // 幼崽（体型 0.5 倍、不掉落、不会繁殖）
  growT?: number;               // 幼崽成年倒计时（秒，官方 20 分钟）
  parent?: Mob;                 // 幼崽：父母运行时引用（不落档；8 格内跟随，R58 FollowParentGoal）
  eggTimer?: number;            // 母鸡：下次下蛋倒计时（官方 Chicken 6000–12000 tick = 300–600s，R58）
  eggN?: number;                // 母鸡：下蛋间隔滚动计数（hash2 熵源，禁 Math.random）
  eatT?: number;                // 羊：距下次吃草判定的秒数（官方 SheepEatGrass 60–120s，R58）
  eatN?: number;                // 羊：吃草间隔滚动计数（hash2 熵源）
  eatAnimT?: number;            // 羊：低头吃草动画剩余秒数（视觉；空闲回正）
  panicDir?: number;            // panic 快逃方向角（受伤时 hash2 掷一次并保持；flee 归零清除，R58）
  fuseT?: number;               // 苦力怕：引信剩余秒数（undefined = 未点燃）
  swimYaw?: number;             // 水中：朝最近岸边的方向（D62；undefined = 8 格内没有岸）
  swimT?: number;               // 下次重新寻找岸边的冷却（秒）
  /* —— D68–73 新生物状态 —— */
  tame?: boolean;               // 狼/猫：已驯服（跟随主人、可坐下）
  sitting?: boolean;            // 狼/猫：坐下（原地不动；坐箱子上的猫阻止开盖）
  perched?: boolean;            // 鹦鹉：停在玩家肩上（运行时状态，不落档；读档默认 false）
  perchSide?: number;           // 鹦鹉停肩侧（+1 右肩 / -1 左肩；仅 perched 时有效）
  collar?: THREE.Mesh;          // 狼：红色项圈小盒（驯服时显示；模型池复位为隐藏）
  collarColor?: number;         // R41 狼项圈染色（undefined = 默认红；官方染料右键换色）
  leashed?: boolean;            // 拴绳：被拴住（拴在玩家手上或拴绳桩上）
  leashKnot?: { x: number; y: number; z: number }; // 拴绳桩坐标（undefined = 拴在玩家手上）
  angryT?: number;              // 蜘蛛：被激怒后的剩余敌对秒数（白天中立，被打后 15s 内继续敌对）
  aggro?: Mob;                  // 驯服狼/铁傀儡：当前攻击目标（目标死亡即清除）
  diving?: boolean;             // 幻翼：俯冲中（true = 直线俯冲；false = 高空盘旋）
  dragonPhase?: 'orbit' | 'charge' | 'rest'; // R32 末影龙阶段
  /* —— 第12波 末影人行为 —— */
  stareT?: number;              // 注视检测节流（秒）
  teleT?: number;               // 瞬移冷却（秒；受击/入水/随机瞬移共用）
  carryBlock?: number;          // 搬起的方块 ID（undefined = 未搬；运行时状态不落档）
  carryT?: number;              // 搬起/放下判定节拍（秒）
  witherPhase?: 'orbit' | 'charge' | 'rest'; // R34 凋灵阶段
  diveT?: number;               // 幻翼：当前状态剩余秒数（俯冲时长 / 距下次俯冲）
  diveVX?: number;              // 幻翼：俯冲速度矢量（锁定俯冲瞬间的玩家方位）
  diveVY?: number;
  diveVZ?: number;
  crackStage?: number;          // 铁傀儡：当前受损档位（0..3；undefined = 未计算）
  cracks?: unknown[];           // R46 铁傀儡裂纹层（mob_models 注入的 Group[3]，按档位显隐）
  /* —— R6-A（D163–168）—— */
  shadeX?: number;              // D163 找荫：当前遮荫目标点 x（undefined = 无目标）
  shadeZ?: number;              // D163 找荫：当前遮荫目标点 z
  shadeT?: number;              // D163 找荫：下次扫描倒计时（秒）
  strafeT?: number;             // D164 骷髅走位：下次换向倒计时（秒）
  strafeDir?: number;           // D164 骷髅走位：当前横移方向（±1）
  strafeYaw?: number;           // D164 骷髅走位：横移方向角（movement 用；模型朝向不变）
  variant?: number;             // D166 猫：花色序号（由 home 推导，不落档）
  raider?: boolean;             // D175 袭击者（袭击波次生成；进度统计与村民近战压力）
  ravagerChargeT?: number;      // 第18波 劫掠兽：冲撞/咆哮节拍（运行时）
  suffAcc?: number;             // R7-C 鱿鱼：离水窒息累计
  inkT?: number;                // R7-C 鱿鱼：喷墨冷却（受伤触发）
  helmetTier?: number;          // D173/D174 官方装备生成：头盔档位 0..3（0=无 1=铁 2=金 3=钻石；快照 flags bit5-6）
  helmetMesh?: THREE.Mesh;      // 头盔盒（模型池共享，applyHelmet 按档位显示/染色）
  helmetMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color }; // 头盔盒材质条目
  /* —— R54/R55 —— */
  pose?: number;                // 盔甲架姿势 0/1/2（张臂/垂臂/敬礼；applyArmorStandPose 切换）
  beeState?: 'wander' | 'toFlower' | 'drink' | 'toHive'; // 蜜蜂采蜜状态机（R54）
  beeTarget?: { x: number; y: number; z: number };       // 采花/回巢目标格
  beeNectar?: boolean;          // 已携蜜（采花完成 → 回巢前 true）
  beeScanT?: number;            // 花丛/蜂巢扫描节流（秒）
  beeNestT?: number;            // 自然筑巢尝试节流（秒）
  /* —— R69/R70 —— */
  patrolPath?: PatrolWaypoint[]; // 掠夺者巡逻队：固定环线巡逻路线（运行时状态不落档；全队共享同一数组，R69）
  patrolI?: number;              // 巡逻路线当前路点序号（到点推进，环线循环）
  carryItem?: number;            // 狐狸：叼着的物品 id（undefined = 未叼；运行时状态不落档，R70）
  carryMesh?: THREE.Mesh;        // 狐狸：嘴部叼物盒（模型池共享 mesh，applyFoxCarry 开关可见性）
  horseArmorMesh?: THREE.Mesh;   // R86 马铠外观盒（模型池共享；applyHorseArmor 开关/染色）
  horseArmorMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color };
  wolfArmorMesh?: THREE.Mesh;   // 第9波：狼铠外观盒（模型池共享；applyWolfArmor 开关）
  wolfArmorMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color };
  carpetMesh?: THREE.Mesh;       // R86 羊驼地毯外观盒（羊毛块近似）
  carpetMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color };
  /* —— R80 生物点亮与繁殖接线 —— */
  name?: string;                 // 命名牌：生物名字（>0 时免 despawn；随存档持久化——flags bit13 + 行尾 name）
  trust?: boolean;               // 狐狸：信任玩家（玩家喂食繁殖的幼崽；不逃离玩家——运行时状态不落档）
  cubT?: number;                 // 北极熊护崽判定节流（秒；复用 mobT 专用槽，不与 losTick/magT 冲突）
  /* —— R86 第8波「驯服、骑乘与装备扩展」 —— */
  horseStats?: HorseStats;       // 马/驴/骡：生命/速度/跳跃属性（生成滚动、繁殖遗传；随存档 15/18 扩展行）
  temper?: number;               // 马/驴/骡/羊驼：骑乘驯化进度 0..100（每次骑乘 +5）
  tameThreshold?: number;        // 首次骑乘掷出的 0..99 驯化阈值（temper 超过即驯服）
  horseArmor?: number;           // 马铠物品 id（0/undefined = 未装备；仅成年马）
  strength?: number;             // 羊驼强度 1..5（决定储物格数与攻击力；随存档 flags2）
  carpet?: number;               // 羊驼地毯：羊毛方块 id（官方 carpet 的项目近似；骑乘前置）
  dashCd?: number;               // 骆驼疾冲冷却剩余秒数（官方 2.75s）
  dashT?: number;                // 骆驼疾冲剩余秒数（疾冲期间按固定速度推进）
  dashYaw?: number;              // 骆驼疾冲方向角（按下瞬间锁定）
  chestSlots?: number;           // 羊驼储物格数缓存（strength×3；UI 未接线时的数据边界）
  /* —— 第19波 羊驼储物（官方 /w/Llama：装箱后 strength×3 格，右键打开）—— */
  llamaInv?: Array<ItemStack | null>; // 已装箱羊驼的储物格（长度 3..15 = max(3, strength×3)；惰性创建、随存档扩展行尾部）
  /* —— 第9波：水陆生物运行时状态 —— */
  scuteT?: number;             // 犰狳：距下次自然蜕甲的秒数（5-10 分钟；官方 6000-12000 tick）
  scuteN?: number;             // 犰狳：蜕甲间隔滚动计数（hash2 熵源）
  rollT?: number;              // 犰狳：缩壳剩余秒数（>0 时减伤 (dmg-1)/2）
  digT?: number;               // 嗅探兽：距下次刨地的秒数
  digN?: number;               // 嗅探兽：刨地间隔滚动计数
  playDeadT?: number;          // 美西螈：装死剩余秒数（10s，期间再生 I）
  playDeadCd?: number;         // 美西螈：装死判定冷却（避免连续触发）
  ramT?: number;               // 山羊：距下次冲撞计时
  ramming?: boolean;           // 山羊：冲撞中（直线推进 + 命中判定）
  ramN?: number;               // 山羊：冲撞计时滚动计数
  tongueT?: number;            // 青蛙：舌击冷却（吃小型史莱姆/岩浆怪）
  wolfArmor?: number;          // 狼：已装备狼铠的物品 id（0/undefined = 无）
  wolfArmorDur?: number;       // 狼铠耐久 0..64
  /* —— R83 下界深化 —— */
  barterT?: number;            // 猪灵以物易物：距抛出回礼的剩余秒数（6s，官方）
  barterN?: number;            // 猪灵易物滚动计数（hash2 熵源）
}
export const mobs: Mob[] = [];
/* 步态/挥臂动画常量（R3 姿态修复；纯数值，与 mobrules 口径一致） */
const MOB_WALK_FREQ = 4.5;      // 行走步频（rad/s 相位推进系数）
const MOB_RUN_FREQ = 6.2;       // 奔跑步频（×1.38）
const MOB_RUN_SPEED = 2.2;      // 跑/走速度阈值（格/s）：常规步行 ≤1.9，逃跑/冲撞 ≥3.4
const MOB_WALK_SWING = 0.55;    // 行走腿摆幅（rad）
const MOB_RUN_SWING = 0.78;     // 奔跑腿摆幅（rad）
const ATK_ANIM_SECONDS = 0.32;  // 攻击挥臂单次时长（s）
const ATK_ARM_LIFT = 1.9;       // 攻击挥臂抬臂幅度（rad）

/* —— R3 动画取证诊断面（临时调试开关；enabled=false 时每帧仅一次布尔判定，零业务影响）——
 * 浏览器探针置 globalThis.__mcAnimDiag.enabled=true 后逐帧记录 dt 序列 / 帧号 / 分支命中；
 * 开关缺省关闭，业务路径不依赖它。 */
interface AnimDiagState {
  enabled: boolean;
  frames: number;
  dtSeq: number[];
  dtZero: number;
  branchHits: Record<string, number>;
  lastDt: number;
  mobClock: number;
  mobCount: number;
}
function animDiag(): AnimDiagState {
  const g = globalThis as Record<string, unknown>;
  let d = g.__mcAnimDiag as AnimDiagState | undefined;
  if (!d) {
    d = { enabled: false, frames: 0, dtSeq: [], dtZero: 0, branchHits: {}, lastDt: 0, mobClock: 0, mobCount: 0 };
    g.__mcAnimDiag = d;
  }
  return d;
}
function diagBranch(m: Mob, key: string): void {
  const d = animDiag();
  if (!d.enabled) return; // 开关缺省关闭：关闭路径不写 mob 字段、不计数
  (m as unknown as Record<string, unknown>).__diagBranch = key;
  d.branchHits[key] = (d.branchHits[key] ?? 0) + 1;
}
let mobSpawnT = 2;
let netherSpawnAttempt = 0; // R48-D1274 下界生成尝试序号（hash2 确定性决策的熵源，无 Math.random）
let breedTick = 0;
let patrolT = 60; // D134 掠夺者巡逻队计时（秒）
let patrolAttempt = 0; // R69 巡逻队生成序号（hash2 熵源，禁 Math.random）
/** 各类生物的成年生命值（幼崽为其一半，官方幼崽血量减半）。
 *  D68–73 新增：狼 野生 8（驯服 20，见 applyTameWolf）、猫 10、蜘蛛 16、幻翼 20、
 *  掠夺者 24、铁傀儡 100（官方各页信息框）。
 *  R80 口径统一：北极熊只保留官方 30 HP 的 'polar_bear' 键（旧 'polarbear' 18 HP 键删除，
 *  与 MOB_BODY / MELEE_DAMAGE / mobDrops / R39 CREATURES 同键；旧档读取在 mob_save 迁移）； */
const MOB_HEALTH: Record<string, number> = { villager: 12, cow: 10, chicken: 4, zombie: 12, skeleton: 8, creeper: 20, witch: 26, snowgolem: 4, boat: 4,
  wolf: 8, cat: 10, spider: 16, phantom: 20, pillager: 24, irongolem: 100, rabbit: 3, squid: 10,
  ravager: 100, zombie_villager: 20, // 第18波 官方 /w/Ravager 100 / /w/Zombie_Villager 20 // R7-C 官方 Squid 10 HP
  husk: 12, stray: 8, drowned: 12, guardian: 18, fox: 10, bee: 10, slime: 16, horse: 16, donkey: 14, vindicator: 24, armorstand: 10, wanderer: 12, evoker: 35, vex: 14, cod: 3, salmon: 3, pufferfish: 3, tropicalfish: 3, dragon: 200, wither: 300,
  polar_bear: 30, sea_turtle: 30, glow_squid: 10, magma_cube: 16, bat: 6, skeleton_horse: 15,
  dolphin: 10, mooshroom: 10, // R80：R39 批 5 数据对齐（wonder_r39_fam_creatures.CREATURES.hp——此前缺项落到默认 8，边界修正）
  wither_skeleton: 20, blaze: 20, strider: 20, llama: 20, hoglin: 40, zombified_piglin: 20, enderman: 40, shulker: 30, ghast: 10,
  piglin: 16, piglin_brute: 50, // R83 官方 /w/Piglin 16 HP / /w/Piglin_Brute 50 HP
  elder_guardian: 80, cave_spider: 12, silverfish: 8, endermite: 8, illusioner: 32, giant: 100, skeleton_horseman: 15, // 第10波（官方信息框）
  camel: 32, parrot: 6, ocelot: 10, mule: 15,
  ...W9_MOB_HEALTH, // 第9波：山羊/美西螈/熊猫/青蛙/蝌蚪/嗅探兽/犰狳
}; // R86 官方 /w/Camel 32 / /w/Parrot 6 / /w/Ocelot 10；骡 15-30 取下限（属性生成时覆盖） // R39-F 生物族（wonder_r39_fam_creatures.CREATURE_MOB_HEALTH） // R32 末影龙 HP 200（官方） // D493/D497 唤魔者 35/恼鬼 14（官方）；D509 鱼类 3 HP（官方） // R14 盔甲架（官方 20×0.5）/流浪商人（20×0.6） // R13-A 马/驴（官方 15-30 区间 → 项目口径） // R9-F D267 变体与基础同血（项目口径：僵尸 12 / 骷髅 8；官方均为 20——边界）；R10-B Guardian 18（官方 30×0.6 项目口径） // R52 末影人 40（官方 /w/Enderman 信息框） // R53 潜影贝 30（官方 /w/Shulker 信息框） // R77 恶魂 10（官方 /w/Ghast 信息框）
function baseHealth(type: string) { return MOB_HEALTH[type] ?? 8; }
/** 成年生命值端点（第10波契约直测；未知类型沿用默认 8）。 */
export function mobBaseHealth(type: string): number { return baseHealth(type); }
const MOB_RED = new THREE.Color(1, 0.2, 0.2);      // 受伤/死亡染色（模块级复用，避免每帧每只新建）
const MOB_RED_DEATH = new THREE.Color(1, 0.25, 0.25);
/* 绕障候选角度（相对当前朝向）：先试直角侧移，再试斜向。0 不参与（0 表示「没有可行方向」）。 */
const DETOUR_ANGLES = [Math.PI / 2, -Math.PI / 2, Math.PI / 4, -Math.PI / 4] as const;
/* 游泳寻岸（D62）：8 个水平方向 × 最多 8 格环扫，取最近的「脚下非水、头顶可站」列。
 * 返回该方向的 yaw（本项目的 yaw 约定：dx = -sin(yaw)、dz = -cos(yaw)）；8 格内无岸返回 undefined。 */
const SHORE_DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1],
];
export function findShoreYaw(x: number, y: number, z: number): number | undefined {
  const bx = Math.floor(x), by = Math.floor(y + 0.1), bz = Math.floor(z);
  if (getBlock(bx, by, bz) !== WATER) return undefined; // 只在水中寻岸
  let best: number | undefined;
  let bestD = Infinity;
  for (const [dx, dz] of SHORE_DIRS) {
    for (let d = 1; d <= 8; d++) {
      const here = getBlock(bx + dx * d, by, bz + dz * d);
      if (here === WATER) continue;
      const above = getBlock(bx + dx * d, by + 1, bz + dz * d);
      if (!isSolid(here) && !isSolid(above)) {
        const dist = d * (dx && dz ? 1.4143 : 1);
        if (dist < bestD) { bestD = dist; best = Math.atan2(-dx, -dz); }
      }
      break; // 非水列到此为止（实心岸壁不可穿过）
    }
  }
  return best;
}
/* —— R48-D1274 nether 无水语义：下界维度（biomeAt==='nether'）没有水——
 * 生物侧水中判定直接 false（熔岩海按岩浆语义处理，不参与水交互），
 * 游泳寻岸 / 浮力 / 入水灭火 / 船只漂浮等分支在 nether 整体跳过。
 * 开关走 NETHER_WORLD（biomeAt 仅在 NETHER_WORLD 时返回 'nether'；逐帧逐生物调 biomeAt 太贵）。 */
function mobWaterAt(x: number, y: number, z: number): boolean {
  if (NETHER_WORLD) return false;
  return getBlock(Math.floor(x), Math.floor(y), Math.floor(z)) === WATER;
}
/* —— 视线判定：沿线段按 0.3 格步长采样，遇到实心方块即遮挡 ——
   官方：僵尸不能穿墙造成伤害，骷髅需要清晰视线才射箭。 */
export function hasLOS(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return true;
  const steps = Math.ceil(len / 0.3);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (isSolid(getBlock(Math.floor(ax + dx * t), Math.floor(ay + dy * t), Math.floor(az + dz * t)))) return false;
  }
  return true;
}
/* 生物体积的水平碰撞：按身体宽高取四角，分别在脚部与胸部两层判定。
   单点判定会让 0.7 格宽的生物贴着墙角穿进去。 */
function mobBlockedAt(m: Mob, nx: number, nz: number) {
  const b = mobBody(m.type);
  const hw = b.w / 2 * (m.baby ? BABY_SCALE : 1);
  const y0 = Math.floor(m.pos.y + 0.2);
  const y1 = Math.floor(m.pos.y + Math.max(0.4, (b.h * (m.baby ? BABY_SCALE : 1)) - 0.4));
  for (let i = 0; i < 4; i++) {
    const ox = (i & 1) ? hw : -hw, oz = (i & 2) ? hw : -hw;
    const bx = Math.floor(nx + ox), bz = Math.floor(nz + oz);
    if (isSolid(getBlock(bx, y0, bz))) return true;
    if (y1 !== y0 && isSolid(getBlock(bx, y1, bz))) return true;
  }
  return false;
}
/** 自然生成全局实体总量上限（性能守则第5条）：所有 2.2s 自然生成块共享；
 *  刷怪蛋/命令/繁殖/刷怪笼走各自通道，不受此门禁。 */
export const NATURAL_MOB_CAP = 30;

/* —— 统一自然生成表（R80/R83/R86/W9/第18波）——
 * 新生物的自然生成一律走本表：行内声明 type / per-type cap / chance / group / 世界 / 时段 /
 * 群系 / 地面 / 水域 / 村庄 / 遗迹条件；驱动循环统一执行「逐类型上限 + NATURAL_MOB_CAP 总量门」。
 * R86_SPAWN_RULES / W9_SPAWN_RULES / VILLAGE_SPAWN_RULES 仍在各自模块保持单一事实源，
 * 这里展开为表行消费；不再为单个生物新开独立 if 生成分支。
 * 复合体（行商 + 行商羊驼、骷髅马陷阱 + 4 骑士）按一行登记，伙伴生成同样走总量门。
 * 注：劫掠兽没有自然生成 if 分支，只由 raid.ts 消费 mobrules.raidWaveComposition 的波次表生成，
 * 不在本表重复登记（避免双源）。袭击是事件驱动通道（不受 2.2s 生成拍限制），但 raid.spawnWave
 * 同样在每只生成前读 NATURAL_MOB_CAP 统一总量门（2.4），因此袭击无法绕过总量上限。 */
type NaturalSpawnSiteKind = 'surface' | 'dolphin_water' | 'glow_water' | 'axolotl_water' | 'cave'
  | 'village' | 'village_golem' | 'monument' | 'nether' | 'bastion';
type NaturalSpawnGround = 'grass' | 'grass_any' | 'sand' | 'snow';
type NaturalSpawnTag = 'polar_bear' | 'wanderer' | 'skeleton_trap';
export interface NaturalSpawnRule {
  type: string;
  /** 单类型上限（读生成拍开始时的计数快照）。 */
  cap: number;
  /** 每 2.2s 生成拍的单次概率。 */
  chance: number;
  /** 一次生成的数量（群组）。 */
  group: number;
  site: NaturalSpawnSiteKind;
  /** 缺省 = 不限制世界（与原分支语义一致）；overworld = 排除下界/末地。 */
  world?: 'overworld' | 'nether';
  phase?: 'day' | 'night';
  /** 需 hostileSpawnAllowed()（和平难度不生成敌对生物）。 */
  hostile?: boolean;
  /** 需玩家存活（原下界分支的 !dead 门）。 */
  aliveOnly?: boolean;
  /** 需雷暴（原始骷髅马陷阱分支口径）。 */
  weather?: boolean;
  biome?: string;
  avoidBiome?: string;
  ground?: NaturalSpawnGround;
  /** 4×2 邻域需有水（海龟/青蛙原始口径）。 */
  nearWater?: boolean;
  /** h+1 / h+2 需为非实心（0 = 不检查，与各原分支保持一致）。 */
  air?: 0 | 1 | 2;
  distMin: number;
  distMax: number;
  /** 铁傀儡原分支不受 doMobSpawning 门禁（保留既有语义）。 */
  ignoreMobSpawning?: boolean;
  /** 远古守卫者替换（普通守卫者行内的 25% 变体）。 */
  variant?: { type: string; cap: number; chance: number };
  /** 下界辅助生成沿用 hash2 确定性通道（同一拍与主表共用 netherSpawnAttempt）。 */
  hashSalt?: number;
  /** 生成后状态标记/复合体伙伴。 */
  tag?: NaturalSpawnTag;
  /** 复合体随行生物（行商羊驼）：数量与类型在表行声明，伙伴逐只走全局总量门。 */
  companion?: { type: string; count: number };
}
interface NaturalSpawnSite { x: number; z: number; y?: number; type?: string; home?: { x: number; z: number } }
interface NaturalSpawnTickContext {
  home: { x: number; z: number } | null;
  homeVillage: ReturnType<typeof villageNear>;
  spawnCount: (type: string) => number;
}

const R86_SPAWN_ROWS: NaturalSpawnRule[] = R86_SPAWN_RULES.map(rule => ({
  type: rule.type, cap: rule.cap, chance: rule.chance, group: rule.group, site: 'surface',
  phase: rule.dayOnly ? 'day' : undefined, biome: rule.biome,
  ground: rule.ground === 'sand' ? 'sand' : 'grass_any', air: 1, distMin: 18, distMax: 32,
}));
const W9_SPAWN_ROWS: NaturalSpawnRule[] = W9_SPAWN_RULES.map(rule => ({
  type: rule.type, cap: rule.cap, chance: rule.chance, group: rule.group, site: 'surface', world: 'overworld',
  phase: rule.dayOnly ? 'day' : undefined, biome: rule.biome,
  ground: rule.ground === 'sand' ? 'sand' : rule.ground === 'snow' ? 'snow' : 'grass_any',
  nearWater: rule.nearWater, air: 1, distMin: 18, distMax: 32,
}));
const VILLAGE_SPAWN_ROWS: NaturalSpawnRule[] = VILLAGE_SPAWN_RULES.map(rule => ({
  type: rule.type, cap: rule.cap, chance: rule.chance, group: 1, site: 'village',
  phase: rule.nightOnly ? 'night' : undefined, hostile: true, air: 2, distMin: 4, distMax: 14,
}));
export const NATURAL_SPAWN_RULES: readonly NaturalSpawnRule[] = [
  /* 第18波 村庄敌对（VILLAGE_SPAWN_RULES：僵尸村民）与铁傀儡 */
  ...VILLAGE_SPAWN_ROWS,
  { type: 'irongolem', cap: 2, chance: GOLEM_SPAWN_CHANCE, group: 1, site: 'village_golem', air: 2, distMin: 4, distMax: 4, ignoreMobSpawning: true },
  /* R80 生物点亮（官方口径）：海豚深水面 4 格水深 / 发光鱿鱼 SEA-6 以下暗水 / 北极熊雪原白天 +
   * 40% 幼崽 / 蝙蝠地下黑暗洞穴 / 哞菇草面极低概率 / 狐狸夜间平原（非雪原）。 */
  { type: 'dolphin', cap: 2, chance: 0.10, group: 1, site: 'dolphin_water', world: 'overworld', distMin: 18, distMax: 36 }, // 旧分支：spawnMobAt(x, z, 'dolphin')
  { type: 'glow_squid', cap: 2, chance: 0.12, group: 1, site: 'glow_water', world: 'overworld', distMin: 18, distMax: 36 }, // 旧分支：spawnMobAt(x, z, 'glow_squid')
  { type: 'polar_bear', cap: 3, chance: 0.12, group: 1, site: 'surface', phase: 'day', biome: 'snow', ground: 'snow', distMin: 18, distMax: 32, tag: 'polar_bear' },
  { type: 'bat', cap: 2, chance: 0.25, group: 1, site: 'cave', world: 'overworld', distMin: 6, distMax: 16 }, // 旧分支：spawnMobAt(x, z, 'bat')
  { type: 'mooshroom', cap: 2, chance: 0.03, group: 1, site: 'surface', world: 'overworld', phase: 'day', ground: 'grass', air: 2, distMin: 22, distMax: 38 }, // 旧分支：spawnMobAt(x, z, 'mooshroom')
  { type: 'fox', cap: 2, chance: 0.12, group: 1, site: 'surface', phase: 'night', ground: 'grass', avoidBiome: 'snow', distMin: 16, distMax: 30 },
  /* R86 骑乘扩展（R86_SPAWN_RULES）：羊驼/骆驼/鹦鹉/豹猫（平原/沙地/丛林，白天口径随源表） */
  ...R86_SPAWN_ROWS,
  /* 第9波 水陆生物（W9_SPAWN_RULES）：山羊雪原/熊猫丛林/青蛙沼泽水边/犰狳沙地/海龟沙滩 +
   * 美西螈深水特例（AXOLOTL_SPAWN_CAP，4 格以上水柱）。 */
  ...W9_SPAWN_ROWS,
  { type: 'axolotl', cap: AXOLOTL_SPAWN_CAP, chance: 0.08, group: 1, site: 'axolotl_water', world: 'overworld', distMin: 18, distMax: 36 },
  /* R14-B/第18波 流浪商人 + 行商羊驼复合体（行商羊驼只随商人成组生成） */
  { type: 'wanderer', cap: 1, chance: 0.015, group: 1, site: 'surface', phase: 'day', ground: 'grass', distMin: 16, distMax: 26,
    tag: 'wanderer', companion: { type: 'llama', count: TRADER_LLAMA_COUNT } },
  /* 第10波 海底神殿：普通守卫者，25% 替换为远古守卫者（各自独立上限） */
  { type: 'guardian', cap: 3, chance: 0.35, group: 1, site: 'monument', hostile: true, distMin: 0, distMax: 0,
    variant: { type: 'elder_guardian', cap: 3, chance: 0.25 } },
  /* 第10波 下界辅助生成：凋灵骷髅 / 堡垒遗迹猪灵蛮兵（hash2 确定性） */
  { type: 'wither_skeleton', cap: 2, chance: 0.08, group: 1, site: 'nether', world: 'nether', hostile: true, aliveOnly: true, hashSalt: 0x1e84, distMin: 20, distMax: 40 },
  { type: 'piglin_brute', cap: 2, chance: 0.18, group: 1, site: 'bastion', world: 'nether', hostile: true, aliveOnly: true, hashSalt: 0x83b5, distMin: 0, distMax: 0 },
  /* 第10波 骷髅马陷阱：雷暴低概率生成陷阱马（触发后 4 骑士复合体走同一总量门） */
  { type: 'skeleton_horse', cap: 1, chance: SKELETON_TRAP.spawnChance, group: 1, site: 'surface', hostile: true, weather: true,
    distMin: SKELETON_TRAP.spawnMin, distMax: SKELETON_TRAP.spawnMax, air: 2, tag: 'skeleton_trap' },
];

/** 下界辅助行沿用 hash2 确定性随机流；其余行走 Math.random（与原分支一致）。 */
function naturalSpawnRand(rule: NaturalSpawnRule): () => number {
  if (rule.hashSalt === undefined) return Math.random;
  const attempt = netherSpawnAttempt;
  let n = 0;
  return () => hash2(attempt, rule.hashSalt! + n++, SEED ^ 0x6e65);
}

function resolveNaturalSpawnSite(rule: NaturalSpawnRule, ctx: NaturalSpawnTickContext, rand: () => number): NaturalSpawnSite | null {
  if (rule.site === 'surface') {
    const a = rand() * Math.PI * 2, d = rule.distMin + rand() * (rule.distMax - rule.distMin);
    const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
    const h = heightAt(x, z);
    if (h <= SEA + 1) return null;
    if (rule.biome && biomeAt(x, z) !== rule.biome) return null;
    if (rule.avoidBiome && biomeAt(x, z) === rule.avoidBiome) return null;
    const top = getBlock(x, h, z);
    if (rule.ground === 'grass' && top !== GRASS) return null;
    if (rule.ground === 'grass_any' && top !== GRASS && top !== GRASS_SWAMP && top !== GRASS_JUNGLE) return null;
    if (rule.ground === 'sand' && top !== SAND) return null;
    if (rule.ground === 'snow' && top !== SNOW) return null;
    if (rule.air && isSolid(getBlock(x, h + 1, z))) return null;
    if (rule.air === 2 && isSolid(getBlock(x, h + 2, z))) return null;
    if (rule.nearWater) {
      let water = false;
      for (const [dxw, dzw] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 1], [-2, -1], [1, 2], [-1, -2]]) {
        if (getBlock(x + dxw, h - 1, z + dzw) === WATER) { water = true; break; }
      }
      if (!water) return null;
    }
    return { x, z, home: rule.tag === 'wanderer' ? { x, z } : undefined };
  }
  if (rule.site === 'dolphin_water' || rule.site === 'glow_water' || rule.site === 'axolotl_water') {
    const a = rand() * Math.PI * 2, d = rule.distMin + rand() * (rule.distMax - rule.distMin);
    const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
    if (rule.site === 'dolphin_water') {
      if (getBlock(x, SEA, z) === WATER && getBlock(x, SEA - 1, z) === WATER
        && getBlock(x, SEA - 3, z) === WATER && getBlock(x, SEA - 4, z) === WATER) {
        return { x, z, y: SEA - 0.8 };
      }
      return null;
    }
    if (rule.site === 'glow_water') {
      if (getBlock(x, SEA - 6, z) === WATER && getBlock(x, SEA - 7, z) === WATER
        && getBlock(x, SEA - 8, z) === WATER && (getLightRaw(x, SEA - 6, z) & 15) < 4) {
        return { x, z, y: SEA - 6.4 };
      }
      return null;
    }
    if (getBlock(x, SEA, z) === WATER && getBlock(x, SEA - 2, z) === WATER
      && getBlock(x, SEA - 3, z) === WATER && getBlock(x, SEA - 4, z) === WATER) {
      return { x, z, y: SEA - 2.2 };
    }
    return null;
  }
  if (rule.site === 'cave') {
    if (player.pos.y >= SEA - 6) return null;
    const a = rand() * Math.PI * 2, d = rule.distMin + rand() * (rule.distMax - rule.distMin);
    const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
    const y = Math.max(2, Math.floor(player.pos.y) + ((rand() * 9) | 0) - 4);
    const rawB = getLightRaw(x, y, z);
    if ((rawB & 15) < 4 && (rawB >> 4) < 8 && getBlock(x, y, z) === 0 && getBlock(x, y + 1, z) === 0
      && isSolid(getBlock(x, y - 1, z))) {
      return { x, z, y: y + 0.05 };
    }
    return null;
  }
  if (rule.site === 'village') {
    if (!ctx.home) return null;
    const za = rand() * Math.PI * 2, zd = rule.distMin + rand() * (rule.distMax - rule.distMin);
    const zx = ctx.home.x + Math.round(Math.cos(za) * zd), zz = ctx.home.z + Math.round(Math.sin(za) * zd);
    const zh = heightAt(zx, zz);
    if (zh <= SEA + 1 || isSolid(getBlock(zx, zh + 1, zz)) || isSolid(getBlock(zx, zh + 2, zz))) return null;
    return { x: zx, z: zz, home: ctx.home };
  }
  if (rule.site === 'village_golem') {
    if (!ctx.home || !ctx.homeVillage) return null;
    const villagePop = countVillagePopulation(mobs, villageKeyOf(ctx.home));
    if (!golemSpawnAllowed(villagePop, ctx.spawnCount('irongolem') > 0)) return null;
    const gx = ctx.home.x + ((rand() * 9) | 0) - 4, gz = ctx.home.z + ((rand() * 9) | 0) - 4;
    const gh = heightAt(gx, gz);
    if (gh <= SEA + 1 || isSolid(getBlock(gx, gh + 1, gz)) || isSolid(getBlock(gx, gh + 2, gz))) return null;
    return { x: gx, z: gz };
  }
  if (rule.site === 'monument') {
    const r0mx = Math.floor(player.pos.x / 160), r0mz = Math.floor(player.pos.z / 160);
    let mc: { x: number; z: number } | null = null;
    for (let dz = -1; dz <= 1 && !mc; dz++) for (let dx = -1; dx <= 1 && !mc; dx++) {
      const c = monumentCenter(r0mx + dx, r0mz + dz);
      if (c && Math.hypot(player.pos.x - c.x, player.pos.z - c.z) < 48) mc = c;
    }
    if (!mc) return null;
    const gx = mc.x + ((rand() * 17) | 0) - 8, gz = mc.z + ((rand() * 17) | 0) - 8;
    const gy = SEA - 2 - ((rand() * 4) | 0);
    if (getBlock(gx, gy, gz) !== WATER || getBlock(gx, gy + 1, gz) !== WATER) return null;
    const elder = rule.variant !== undefined && ctx.spawnCount(rule.variant.type) < rule.variant.cap && rand() < rule.variant.chance;
    return { x: gx, z: gz, y: gy + (elder ? 1 : 0.5), type: elder ? rule.variant!.type : rule.type };
  }
  if (rule.site === 'nether') {
    const a = rand() * Math.PI * 2, d = rule.distMin + rand() * (rule.distMax - rule.distMin);
    const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
    const h = heightAt(x, z);
    if (h > 2 && h < H - 3 && !isSolid(getBlock(x, h + 1, z)) && !isSolid(getBlock(x, h + 2, z))) return { x, z };
    return null;
  }
  if (rule.site === 'bastion') {
    const bx = Math.floor(player.pos.x / 192), bz = Math.floor(player.pos.z / 192);
    outer: for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const s = bastionCenter(bx + dx, bz + dz);
      if (!s || Math.hypot(player.pos.x - s.x, player.pos.z - s.z) > 48) continue;
      const sx = s.x + ((rand() * 9) | 0) - 4, sz = s.z + ((rand() * 9) | 0) - 4;
      const sh = heightAt(sx, sz);
      if (!(sh > 2 && sh < H - 3) || isSolid(getBlock(sx, sh + 1, sz)) || isSolid(getBlock(sx, sh + 2, sz))) continue outer;
      return { x: sx, z: sz, home: { x: s.x, z: s.z } };
    }
    return null;
  }
  return null;
}

function applyNaturalSpawnTag(rule: NaturalSpawnRule, m: Mob, site: NaturalSpawnSite, rand: () => number): void {
  switch (rule.tag) {
    case 'polar_bear':
      if (rand() < 0.4 && mobs.length < NATURAL_MOB_CAP) spawnMobAt(site.x + 1, site.z + 1, 'polar_bear', undefined, true);
      break;
    case 'wanderer': {
      m.despawnT = TRADER_DESPAWN_SECONDS;
      m.tradeSeed = ((site.x * 73856093) ^ (site.z * 19349663)) >>> 0;
      const comp = rule.companion;
      if (comp) {
        for (let k = 0; k < comp.count; k++) {
          if (mobs.length >= NATURAL_MOB_CAP) break;
          const la = (k / comp.count) * Math.PI * 2 + Math.random() * 0.4;
          const lx = Math.floor(site.x + Math.cos(la) * 2), lz = Math.floor(site.z + Math.sin(la) * 2);
          const lh = heightAt(lx, lz);
          if (lh <= SEA + 1 || isSolid(getBlock(lx, lh + 1, lz)) || isSolid(getBlock(lx, lh + 2, lz))) continue;
          const lm = spawnMobAt(lx, lz, comp.type);
          lm.traderLlama = true;
          lm.ownerTrader = m;
          lm.carpet = WOOL_OF_COLOR[11];
          applyLlamaCarpet(lm, lm.carpet);
        }
      }
      break;
    }
    case 'skeleton_trap':
      m.trap = true;
      m.hostile = false;
      m.name = '骷髅马陷阱';
      break;
  }
}

/** 统一生成表驱动：每 2.2s 一拍，逐行判门 → per-type 上限 → 概率 → 站点解析 → 生成。
 *  总量门读 NATURAL_MOB_CAP（不再出现硬编码 30）；复合体伙伴生成同样逐只检查。 */
function runNaturalSpawnTable(ctx: NaturalSpawnTickContext): void {
  const isDay = dayTime > 1000 && dayTime < 11000;
  const isNight = dayTime <= 1000 || dayTime >= 11500;
  for (const rule of NATURAL_SPAWN_RULES) {
    if (mobs.length >= NATURAL_MOB_CAP) break;
    if (rule.world === 'overworld' && (NETHER_WORLD || END_WORLD)) continue;
    if (rule.world === 'nether' && !NETHER_WORLD) continue;
    if (!rule.ignoreMobSpawning && !gameRules.doMobSpawning) continue;
    if (rule.aliveOnly && dead) continue;
    if (rule.hostile && !hostileSpawnAllowed()) continue;
    if (rule.phase === 'day' && !isDay) continue;
    if (rule.phase === 'night' && !isNight) continue;
    if (rule.weather && !((weather === 'rain' || weather === 'thunder') && wCur.rain > 0.6)) continue;
    if (ctx.spawnCount(rule.type) >= rule.cap) continue;
    const rand = naturalSpawnRand(rule);
    if (rand() >= rule.chance) continue;
    const site = resolveNaturalSpawnSite(rule, ctx, rand);
    if (!site) continue;
    const type = site.type ?? rule.type;
    for (let k = 0; k < rule.group; k++) {
      if (mobs.length >= NATURAL_MOB_CAP) break;
      if (ctx.spawnCount(rule.type) + k >= rule.cap) break;
      const m = spawnMobAt(site.x + k * 2, site.z, type, site.home);
      if (site.y !== undefined) {
        m.pos.y = site.y;
        m.group.position.set(m.pos.x, m.pos.y, m.pos.z);
      }
      applyNaturalSpawnTag(rule, m, site, rand);
    }
  }
}

/* —— R48-D1274 下界生成表（官方 Nether 生成权重近似，和为 1）：
 * blaze 0.24 / hoglin 0.21 / zombified_piglin 0.25 / strider 0.12 / ghast 0.18。
 * R77 扩：恶魂（官方 /w/The_Nether 生成含 ghast——原四类权重按比例压缩腾出 0.18）。
 * 世界过滤：本表是这五种的唯一自然来源，仅在 NETHER_WORLD 分支被消费——
 * natural/fantasy 的被动与夜间敌对池均不含这五种（非下界世界不生成）。
 * netherSpawnPick 为纯函数（r ∈ [0,1) → 类型），hash2 确定性驱动（禁 Math.random），
 * autotest 冒烟函数级复用。R78 群系分流落地：生成决策改为按落点群系走 NETHER_BIOME_SPAWN_TABLES
 * 归一抽取（见下），本表保留为全域权重参考与 legacy 端点。 */
export const NETHER_SPAWN_TABLE: ReadonlyArray<readonly [string, number]> = [
  ['blaze', 0.24], ['hoglin', 0.21], ['zombified_piglin', 0.25], ['strider', 0.12], ['ghast', 0.18],
];
export function netherSpawnPick(r: number): string {
  let acc = 0;
  for (const [type, w] of NETHER_SPAWN_TABLE) { acc += w; if (r < acc) return type; }
  return NETHER_SPAWN_TABLE[NETHER_SPAWN_TABLE.length - 1]![0];
}
/* —— R78 下界群系生成分流（官方 /w/The_Nether 各群系生成语义近似，项目自设口径——参考先例）：
 *   绯红森林 → hoglin（官方 hoglin 主生成群系）；诡异森林 → zombified_piglin（官方主群系）；
 *   灵魂沙谷 → ghast；玄武岩三角洲 → blaze；荒地 → blaze/zombified_piglin/ghast
 *   （按 R48 全域表三项权重 0.24/0.25/0.18 归一为 0.36/0.37/0.27，和为 1）。
 * strider 不分流（岩浆海语义不变）：NETHER_STRIDER_WEIGHT 12% 全域直取——原表 strider 权重平移，
 * 生成决策先掷 roll < 0.12 → strider，其余 (roll−0.12)/0.88 进群系表（hash2 均匀 → 概率不变）。
 * 各群系生物集互不相同（契约断言「每群系唯一生物集」）；netherBiomeSpawnPick 为纯函数
 *（群系 + r ∈ [0,1) → 类型），生成决策 hash2 确定性驱动（禁 Math.random），契约端点。 */
export const NETHER_STRIDER_WEIGHT = 0.12;
export const NETHER_BIOME_SPAWN_TABLES: Record<NetherBiome, ReadonlyArray<readonly [string, number]>> = {
  // R83：绯红森林补猪灵（官方 Piglin 绯红森林主生成）；玄武岩三角洲补岩浆怪；
  // 荒地补猪灵/猪灵蛮兵（蛮兵主来源为堡垒遗迹邻近补生，见 entities bastion 段）。
  crimson_forest: [['hoglin', 0.70], ['piglin', 0.30]],
  warped_forest: [['zombified_piglin', 1]],
  soul_sand_valley: [['ghast', 1]],
  basalt_deltas: [['blaze', 0.60], ['magma_cube', 0.40]],
  nether_wasteland: [['blaze', 0.28], ['zombified_piglin', 0.30], ['ghast', 0.20], ['piglin', 0.15], ['piglin_brute', 0.07]],
};
export function netherBiomeSpawnPick(biome: NetherBiome, r: number): string {
  const table = NETHER_BIOME_SPAWN_TABLES[biome] ?? NETHER_BIOME_SPAWN_TABLES.nether_wasteland;
  let acc = 0;
  for (const [type, w] of table) { acc += w; if (r < acc) return type; }
  return table[table.length - 1]![0];
}
/* —— R52-D1432 末地生成表：末地唯一自然生物 = 末影人（官方 /w/The_End 生成语义）——
 * 「权重提高」口径：主世界夜间敌对池不含末影人（权重 0，且 NETHER/END 会话整体跳过主世界表），
 * 末地专属池权重 1.0；群体生成 2-3 只/次（官方 End 末影人成群近似）。
 * endSpawnPick 为纯函数（r ∈ [0,1) → 类型），生成决策 hash2 确定性驱动（禁 Math.random）。 */
export const END_SPAWN_TABLE: ReadonlyArray<readonly [string, number]> = [['enderman', 1]];
export function endSpawnPick(r: number): string {
  let acc = 0;
  for (const [type, w] of END_SPAWN_TABLE) { acc += w; if (r < acc) return type; }
  return END_SPAWN_TABLE[END_SPAWN_TABLE.length - 1]![0];
}
let endSpawnAttempt = 0; // R52 末地生成尝试序号（hash2 确定性决策的熵源）
let citySpawnAttempt = 0; // R53 末地城潜影贝生成尝试序号（同上，hash2 熵源）
let endCrystalsPlaced = false; // R53 柱顶水晶运行时放置一次性标记（被打碎不重生——官方水晶一次性）
let endDragonSpawned = false; // R53 END 会话龙降临一次性标记（每会话一次；官方进入末地即有龙）
/* —— 第12波 末地龙战与出口语义（终末之池 / 龙复活 / 铁笼水晶 / 折跃门）——
 * 运行时状态不落档（末地无实体存档）：读档后龙按会话规则重新降临，池/水晶/门体等方块编辑
 * 经 chunkEdits 持久化——池重复构建幂等（buildEndExitPool 先清后建）。 */
let endDragonAlive = false;      // 当前会话龙是否存活（复活后置真）
let endDragonDefeated = false;   // 龙已被击败（终末之池已建 → 允许水晶复活）
let endPoolBuilt = false;        // 终末之池已构建
let endPoolY = 0;                // 池面高度（构建时定值）
let endRespawnCrystals = 0;      // 已放置的复活水晶数 0..4
let endGatewayBuilt = false;     // 折跃门已生成
let endChorusSeeded = false;     // 紫颂花初始株已撒点（会话一次性）
export function spawnMobAt(x: number, z: number, type: string, home?: { x: number; z: number }, baby = false): Mob {
  const h = heightAt(x, z);
  const model = acquireMobModel(type);
  const m: Mob = { type, pos: new THREE.Vector3(x + 0.5, h + 1.02, z + 0.5), vel: new THREE.Vector3(), yaw: Math.random() * Math.PI * 2, timer: 1, moving: false, flee: 0, hurtT: 0, health: baseHealth(type), phase: 0, legs: model.legs, mats: model.mats, home: home || null, kbT: 0, kbx: 0, kbz: 0,
    // 敌对生物（D68–73 扩）：蜘蛛/幻翼/掠夺者夜间敌对；野生狼以敌对态（愤怒）生成，驯服后转友好
    hostile: type === 'zombie' || type === 'skeleton' || type === 'creeper' || type === 'witch'
      || type === 'spider' || type === 'phantom' || type === 'pillager' || type === 'wolf'
      || type === 'husk' || type === 'stray' || type === 'drowned' || type === 'guardian' || type === 'slime' || type === 'vindicator'
      || type === 'dragon' || type === 'wither'
      || type === 'magma_cube' || type === 'wither_skeleton' || type === 'blaze' || type === 'hoglin'
      || type === 'enderman' || type === 'shulker' || type === 'ghast'
      || type === 'elder_guardian' || type === 'cave_spider' || type === 'silverfish' || type === 'endermite'
      || type === 'illusioner' || type === 'giant' || type === 'skeleton_horseman'
      || type === 'ravager' || type === 'zombie_villager' // 第18波：劫掠兽 / 僵尸村民
      || type === 'piglin_brute', // R83：猪灵蛮兵敌对（猪灵中立——以物易物交互见 interaction；边界记录） // 第10波：六种未实现敌对生物补全 + 骷髅骑士（巨人官方无 AI，但属敌对） // R52：末影人走敌对 AI（官方为「注视触发」中立——简化为主动敌对，边界） // R53：潜影贝敌对（官方 lying-in-wait 主动射击玩家近似） // R77：恶魂敌对（官方 /w/Ghast 主动攻击）
    group: model.group, head: model.head, arms: model.arms, wings: model.wings, tail: model.tail, woolMesh: model.woolMesh, woolMat: model.woolMat, collar: model.collar, helmetMesh: model.helmetMesh, carryMesh: model.carryMesh,
    horseArmorMesh: model.horseArmorMesh, horseArmorMat: model.horseArmorMat, carpetMesh: model.carpetMesh, carpetMat: model.carpetMat,
    wolfArmorMesh: model.wolfArmorMesh, wolfArmorMat: model.wolfArmorMat, aiState: 'idle', losT: 99 };
  if (type === 'sheep') {
    m.color = sheepSpawnColor(Math.random); // 官方生成概率表（白 81.836% … 粉 0.164%）
    applyShearedLook(m);                    // 模型池默认白 → 立即按随机色着色
  }
  if (type === 'wolf') {
    m.color = wolfSpawnColor(Math.random); // D517 官方 9 变体均匀随机
    applyWolfVariant(m);
  }
  if (type === 'cat') applyCatVariant(m); // D166 花色由 home 确定性推导（与羊着色同型，读档一致）
  if (type === 'villager' || type === 'zombie_villager') m.tradeSeed = villagerTradeSeed(m); // Day13：职业/交易表种子（home 推导，读档不变）
  // 第16波：村民群系皮肤变体（按出生点群系确定性推导；僵尸村民沿用原肤色，不染袍）
  if (type === 'villager') { m.variant = villagerVariantOfBiome(overworldBiomeAt(x, z)); applyVillagerVariant(m); }
  if (type === 'villager') { m.foodPoints = 0; m.breedCd = 0; } // 第18波：繁殖意愿营养点数
  if (type === 'wanderer') m.group.visible = true; // 池化模型可能保留上次隐身态，生成时复位
  if (type === 'zombie_villager') m.health = ZOMBIE_VILLAGER_HEALTH;
  if (type === 'fox' && hash2(x, z, SEED ^ 0xf0c1) < FOX_CARRY_CHANCE) { // R70 官方 Fox：小概率叼物生成（生成位置 hash 确定性；运行时状态不落档）
    applyFoxCarry(m, foxCarryPick(hash2(x, z, SEED ^ 0xf0c2)));
  }
  /* —— R86 第8波：坐骑属性 / 驯化阈值 / 羊驼强度（官方 /w/Horse /w/Llama /w/Camel）——
   * 马/驴/骡生成时滚动生命 15–30、速度 4.86–14.57、跳跃 1.153–5.9197；
   * 羊驼强度 32.8% 各 1–3、0.8% 各 4/5，HP 与强度正相关（15 + 3×strength，官方 15–30 区间）；
   * 骆驼天然已驯服（官方 "tamed when spawned"），仅需鞍。 */
  if (type === 'horse' || type === 'donkey' || type === 'mule') {
    m.horseStats = rollHorseStats(Math.random);
    m.health = Math.round(m.horseStats.hp);
    m.temper = 0;
    m.tameThreshold = horseTameThreshold(Math.random);
  } else if (type === 'llama') {
    m.strength = llamaStrengthRoll(Math.random());
    m.health = Math.min(HORSE_ATTR.hpMax, 15 + m.strength * 3);
    m.chestSlots = llamaChestSlots(m.strength);
    m.temper = 0;
    m.tameThreshold = horseTameThreshold(Math.random);
  } else if (type === 'camel') {
    m.tame = true; // 官方：骆驼生成即已驯服
  }
  /* —— 第9波：变体/山羊角/嗅探兽刨地/犰狳蜕甲（官方概率见 wonder_r87_wave9）—— */
  if (type === 'goat') {
    m.color = goatColorByte(goatScreamingRoll(Math.random()), 2);
    applyW9Variant(m);
  } else if (type === 'panda') {
    m.color = pandaVariantRoll(Math.random());
    if (m.color === 5) m.health = 10; // 虚弱变体 10 HP（官方）
    applyW9Variant(m);
  } else if (type === 'axolotl') {
    m.color = axolotlVariantRoll(Math.random());
    applyW9Variant(m);
  } else if (type === 'frog') {
    m.color = frogVariantOfBiome(biomeAt(x, z));
    applyW9Variant(m);
  } else if (type === 'tadpole') {
    m.growT = W9_AI.tadpoleGrowSeconds;
  } else if (type === 'sniffer') {
    m.digT = undefined;
  } else if (type === 'armadillo') {
    m.rollT = 0;
  }
  if (baby) {
    m.baby = true;
    m.health = Math.max(1, Math.round(m.health / 2));
    // D168 官方 Baby Zombie：幼年僵尸永不长大；被动幼崽按官方 20 分钟成年
    if (type !== 'zombie') m.growT = BABY_GROW_SECONDS;
    if (type === 'sniffer') m.growT = W9_AI.snifferGrowSeconds; // 第9波：嗅探兽幼崽 40 分钟（官方）
    if (type === 'tadpole') m.growT = W9_AI.tadpoleGrowSeconds; // 第9波：蝌蚪 20 分钟
  }
  model.group.position.set(m.pos.x, m.pos.y, m.pos.z);
  model.group.rotation.y = m.yaw;
  model.group.scale.setScalar((baby ? BABY_SCALE : 1) * (type === 'cave_spider' ? 0.65 : 1)); // 第10波：洞穴蜘蛛体型 0.65×
  if (type === 'armorstand') applyArmorStandPose(m); // R55：池化模型可能带着上一只的姿势——重置回张臂默认
  scene.add(model.group);
  mobs.push(m);
  return m;
}
/** R83 猪灵以物易物：开始 6 秒回礼计时（已在计时/非猪灵返回 false，不吞金锭）。 */
export function startPiglinBarter(m: Mob): boolean {
  if (!m || m.type !== 'piglin' || m.dying !== undefined || m.barterT !== undefined) return false;
  m.barterT = BARTER_SECONDS;
  m.barterN = (m.barterN ?? 0) + 1;
  return true;
}
/** 剪羊毛：只有未剪毛的羊有效。返回剪下的羊毛数量（0 = 剪不到）。 */
export function shearMob(m: Mob, random: () => number = Math.random): number {
  if (!m || m.type !== 'sheep' || m.sheared || m.dying !== undefined) return 0;
  m.sheared = true;
  m.grazeT = grazeDelay(random); // 剪毛后隔几秒才开始找草吃
  applyShearedLook(m);
  return shearWool(random);
}
/** 剪毛掉落物类型（官方：剪对应色羊毛 1–3 个；interaction 剪毛路径与测试共用）。 */
export function shearDropType(m: Mob): number {
  return m && m.type === 'sheep' ? WOOL_OF_COLOR[sheepColorIndex(m.color ?? 0)] : 0;
}
/** R80 命名牌（官方 Name Tag）：给生物命名（>0 时免 despawn，见 updateMobs despawn 豁免）。
 *  名字收敛为非空 ≤50 字符（官方铁砧/命名牌上限 50）；随存档持久化。 */
export function applyNameTag(m: Mob | null | undefined, rawName: string): string | null {
  if (!m || m.dying !== undefined) return null;
  const name = rawName.trim().slice(0, 50);
  if (!name) return null;
  m.name = name;
  markSaveDirty();
  return name;
}
/** R80 哞菇剪菇（官方 /w/Mooshroom：shears → 5 mushrooms + 变回牛）：原位替换为牛（幼崽不可剪）。
 *  本项目无菌类物品——掉 5 蘑菇不实现（R79 蘑菇煲同类边界），核心语义「剪后变牛」保留。 */
export function shearMooshroom(m: Mob): boolean {
  if (!m || m.type !== 'mooshroom' || m.dying !== undefined || m.baby) return false;
  const i = mobs.indexOf(m);
  if (i < 0) return false;
  const cow = spawnMobAt(Math.floor(m.pos.x), Math.floor(m.pos.z), 'cow');
  cow.pos.set(m.pos.x, m.pos.y, m.pos.z);
  cow.yaw = m.yaw;
  cow.group.position.copy(cow.pos);
  disposeMob(m);
  mobs.splice(i, 1);
  return true;
}

/* —— 染色（官方 Dye#Sheep / Sheep#Dye）——
 * 手持染料右键羊 → 变色；同色无效不消耗；剪过毛的羊官方不可染色（"A sheared sheep cannot be
 * dyed until its wool grows back"）。白 = 骨粉（官方 Bedrock 同一物品）。
 * 判定为纯函数（sheepDyeDecision，只读不写）；applySheepDye 负责落状态与外观。
 * 返回值供 interaction 决定是否消耗手持物：'dyed' = 变色成功（消耗 1 染料）；
 * 'same' = 同色（不消耗）；'sheared' = 已剪毛不可染（不消耗）；'refuse' = 非羊/濒死/非染料（不消耗）。 */
export type SheepDyeResult = 'dyed' | 'same' | 'sheared' | 'refuse';
export function sheepDyeDecision(m: Mob | null | undefined, dyeItem: number): SheepDyeResult {
  if (!m || m.type !== 'sheep' || m.dying !== undefined) return 'refuse';
  const color = sheepColorOfDye(dyeItem);
  if (color < 0) return 'refuse';
  if (m.sheared) return 'sheared'; // 官方：剪过毛的羊长回羊毛前不可染色
  if (color === (m.color ?? 0)) return 'same'; // 同色无效不消耗
  return 'dyed';
}
/** 应用染色：只更新 color 与外观，不改 sheared 状态（官方 dyed→sheared→regrow 长出新色）。 */
export function applySheepDye(m: Mob | null | undefined, dyeItem: number): SheepDyeResult {
  const r = sheepDyeDecision(m, dyeItem);
  if (r !== 'dyed' || !m) return r;
  m.color = sheepColorOfDye(dyeItem);
  applyShearedLook(m);
  return r;
}
/** 右键喂食（官方 Breeding）：成年动物进入求爱期；幼崽每次缩短 10% 剩余成长时间。
 *  返回 'love'（进入求爱）/ 'baby'（加速成长）/ 'waiting'（已在求爱期）/ 'refuse'（不接受）。 */
export function feedMob(m: Mob, item: number): 'love' | 'baby' | 'waiting' | 'refuse' {
  if (!m || m.dying !== undefined) return 'refuse';
  if (m.baby) {
    if (!isBreedFood(m.type, item)) return 'refuse';
    const left = m.growT ?? BABY_GROW_SECONDS;
    // 官方：每次喂食缩短剩余时间 10%，剩余不足 9 秒时不再生效
    if (left > 9) m.growT = left * (1 - BABY_FEED_SPEEDUP);
    return 'baby';
  }
  // 第18波 村民繁殖（官方 /w/Breeding）：营养点数累计到 12 才进入求爱（面包 4 / 其余 1）。
  if (m.type === 'villager') {
    if (!isVillagerFood(item)) return 'refuse';
    if ((m.loveT ?? 0) > 0) return 'waiting';
    if (!canEnterLove('villager', m.breedCd ?? 0, false, true)) return 'refuse';
    const r = villagerFeed(m.foodPoints ?? 0, item);
    m.foodPoints = r.points;
    if (!r.willing) return 'waiting';
    m.foodPoints = 0; // 达到 12：消耗全部意愿营养并进入求爱
    m.loveT = LOVE_SECONDS;
    return 'love';
  }
  if (!isBreedFood(m.type, item) || !canEnterLove(m.type, m.breedCd ?? 0, m.hostile, m.tame === true)) return 'refuse';
  if ((m.loveT ?? 0) > 0) return 'waiting';
  m.loveT = LOVE_SECONDS;
  return 'love';
}
/* ============================================================
   第18波 僵尸村民治愈（官方 /w/Zombie_Villager）
   ============================================================ */
/** 右键金苹果：虚弱 + 金苹果 → 开始转化（180–300s 掷定）。返回 'started' / 'noweakness' / 'refuse'。 */
export function applyCureGoldenApple(m: Mob | null | undefined): 'started' | 'noweakness' | 'refuse' {
  if (!m || m.type !== 'zombie_villager' || m.dying !== undefined) return 'refuse';
  if (m.cureT !== undefined) return 'refuse';
  if (!(m.weakT !== undefined && m.weakT > 0)) return 'noweakness';
  m.weakT = 0;
  m.cureT = cureSeconds();
  markSaveDirty();
  return 'started';
}
/** 转化完成：僵尸村民 → 村民（保留职业/交易种子；永久 major_positive 声望 + 附近 minor_positive）。 */
function completeCure(m: Mob): void {
  const i = mobs.indexOf(m);
  if (i < 0) return;
  const v = spawnMobAt(Math.floor(m.pos.x), Math.floor(m.pos.z), 'villager', m.home ?? undefined);
  v.pos.set(m.pos.x, m.pos.y, m.pos.z);
  v.group.position.copy(v.pos);
  v.yaw = m.yaw;
  v.health = baseHealth('villager');
  v.tradeSeed = m.tradeSeed ?? villagerTradeSeed(v);
  v.prof = m.prof;
  v.station = m.station;
  v.cured = true;
  // 声望：治愈者本人 major_positive（永久、不可传播）；附近村民 minor_positive（官方 Java 传播近似）
  addGossip(v.tradeSeed, 'major_positive', 1);
  for (const o of mobs) {
    if (o.type !== 'villager' || o.dying !== undefined) continue;
    if (o === v) continue;
    if (Math.hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z) > GOSSIP_CURE_SPREAD_RADIUS) continue;
    addGossip(o.tradeSeed ?? villagerTradeSeed(o), 'minor_positive', 1);
  }
  burst(v.pos.x, v.pos.y + 1, v.pos.z, 0xff6aa8);
  disposeMob(m);
  mobs.splice(i, 1);
  markSaveDirty();
}
/** 测试钩子：求爱 / 冷却 / 幼崽状态。 */
export function mobBreedState(m: Mob) {
  return { loveT: m.loveT ?? 0, breedCd: m.breedCd ?? 0, baby: m.baby === true, growT: m.growT ?? 0 };
}
/** 繁殖配对（每 0.5s 扫描一次）：两只同类都在求爱期且相距 8 格内 → 生一只幼崽，双方进入 5 分钟冷却。
 *  R80：官方 Breeding 掉落 1-7 经验（经验球）；玩家喂食繁殖的狐狸幼崽获得信任（官方 trusted fox）；
 *  狼幼崽随机继承一亲本的毛色变体（官方 variant inheritance 近似）。 */
function tryBreed() {
  for (let i = 0; i < mobs.length; i++) {
    const a = mobs[i];
    if (a.dying !== undefined || a.baby || !((a.loveT ?? 0) > 0)) continue;
    for (let j = i + 1; j < mobs.length; j++) {
      const b = mobs[j];
      if (b.dying !== undefined || b.baby) continue;
      const dist = Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z);
      if (!canPair({ type: a.type, loveT: a.loveT ?? 0 }, { type: b.type, loveT: b.loveT ?? 0 }, dist)) continue;
      // 第18波 村民繁殖人口上限：以村庄房屋数（villageCenter.n）为上限（官方 Java 用未认领床；
      // 本项目村庄房屋无床方块，边界见 alignment）。超限时不产生幼崽、双方退愿。
      if (a.type === 'villager') {
        const key = villageKeyOf(a.home);
        const houses = a.home ? (villageNear(a.home.x, a.home.z)?.n ?? 3) : 3;
        const pop = countVillagePopulation(mobs, key);
        if (!canVillageBreed(pop, houses)) { a.loveT = 0; b.loveT = 0; a.foodPoints = 0; b.foodPoints = 0; continue; }
      }
      a.loveT = 0; b.loveT = 0;
      a.breedCd = BREED_COOLDOWN; b.breedCd = BREED_COOLDOWN;
      const mx = (a.pos.x + b.pos.x) / 2, mz = (a.pos.z + b.pos.z) / 2;
      // R86：马 × 驴 → 骡（官方唯一跨种配对；骡不可繁殖、不可穿马铠、可装鞍骑乘）
      const crossEquine = (a.type === 'horse' && b.type === 'donkey') || (a.type === 'donkey' && b.type === 'horse');
      const babyType = crossEquine ? 'mule' : a.type === 'frog' ? 'tadpole' : a.type; // 第9波：青蛙繁殖产蝌蚪
      const baby = spawnMobAt(Math.floor(mx), Math.floor(mz), babyType, undefined, true);
      baby.parent = a; // R58 幼崽跟随父母（运行时引用，不落档；官方 FollowParentGoal）
      baby.pos.set(mx, a.pos.y, mz);
      baby.group.position.copy(baby.pos);
      if (a.type === 'villager') { baby.home = a.home; baby.tradeSeed = villagerTradeSeed(baby); baby.growT = VILLAGER_BABY_GROW_SECONDS; baby.foodPoints = 0; }
      if (a.type === 'horse' || a.type === 'donkey' || babyType === 'mule') {
        // R86 官方属性遗传：两亲本均值 ± (差 + 30% 区间宽) 抖动，越界反射；幼驹生命减半。
        const sa = a.horseStats ?? { hp: baseHealth(a.type), speed: 9.7, jump: 3.5 };
        const sb = b.horseStats ?? { hp: baseHealth(b.type), speed: 9.7, jump: 3.5 };
        const st = breedHorseStats(sa, sb);
        baby.horseStats = st;
        baby.health = Math.max(1, Math.round(st.hp / 2));
        baby.temper = 0;
        baby.tameThreshold = horseTameThreshold();
      }
      if (a.type === 'llama') {
        // R86 羊驼强度遗传（官方幼驼强度取父母平均附近）；HP 随强度。
        baby.strength = llamaBreedStrength(a.strength ?? 1, b.strength ?? 1);
        baby.chestSlots = llamaChestSlots(baby.strength);
        baby.health = Math.max(1, Math.round(Math.min(HORSE_ATTR.hpMax, 15 + baby.strength * 3) / 2));
      }
      if (a.type === 'sheep') {
        // 官方繁殖遗传（Sheep#Breeding）：同色→同色；可调和→混合色；否则随机取一亲本色
        baby.color = babySheepColor(a.color ?? 0, b.color ?? 0, Math.random);
        applyShearedLook(baby); // spawnMobAt 已按生成随机色着色 → 覆盖为遗传色
      }
      if (a.type === 'wolf') {
        // R80 官方 Wolf variant inheritance：幼崽等概率取一亲本变体（color 槽随存档持久化）
        baby.color = Math.random() < 0.5 ? (a.color ?? 0) : (b.color ?? 0);
        applyWolfVariant(baby);
      }
      if (a.type === 'fox') {
        // R80 官方 trusted fox：玩家喂食繁殖的幼崽信任玩家（本项目喂食是繁殖唯一来源，
        // 因此所有繁殖狐狸幼崽都带信任；运行时状态不落档——读档丢失，边界见 alignment）
        baby.trust = true;
      }
      /* —— 第9波繁殖遗传/产卵 —— */
      if (a.type === 'axolotl') {
        baby.color = axolotlBreedVariant(a.color ?? 0, b.color ?? 0, Math.random()); // 蓝色 1/1200，否则亲本各半
        applyW9Variant(baby);
      }
      if (a.type === 'panda') {
        baby.color = pandaVariantRoll(Math.random());
        if (baby.color === 5) baby.health = Math.max(1, Math.round(5)); // 虚弱幼崽 5 HP（成年 10）
        applyW9Variant(baby);
      }
      if (a.type === 'goat') {
        const scream = goatBreedScreaming(goatScreamingOf(a.color ?? 0), goatScreamingOf(b.color ?? 0), Math.random());
        baby.color = goatColorByte(scream, 2); // 双角（官方幼崽出生即有两角雏形）
        applyW9Variant(baby);
      }
      if (a.type === 'frog') {
        // 官方：青蛙产 2-5 只蝌蚪（本项目在首只之外补齐到 2-5 只；上限受 mobs 总量防刷爆约束）
        const n = frogTadpoleCount(Math.random());
        for (let k = 1; k < n; k++) {
          const tad = spawnMobAt(Math.floor(mx + (k % 2 ? 0.8 : -0.8)), Math.floor(mz + (k > 2 ? 0.8 : -0.4)), 'tadpole', undefined, true);
          tad.parent = a;
          tad.pos.set(mx + (k % 2 ? 0.8 : -0.8), a.pos.y, mz + (k > 2 ? 0.8 : -0.4));
          tad.group.position.copy(tad.pos);
        }
      }
      burst(mx, baby.pos.y + 0.4, mz, 0xff6aa8); // 求爱成功（用粉色粒子近似官方心形粒子）
      spawnOrbs(mx, baby.pos.y + 0.3, mz, breedXp()); // R80 官方 Breeding：1-7 经验球
      achvBreed(); // D121 成就：繁殖（官方 The Parrots and the Bats）
      return; // 每次扫描最多生一只，避免一帧内连生
    }
  }
}
export function disposeMob(m: Mob) {
  if (!m) return;
  // 退出路径统一收口：释放工作站认领（幂等；死亡/转换/捕获/存档重建等都走这里），
  // 解拴并清理残留桩登记。死亡路径此前已经 breakLeash 掉落拴绳，这里不再重复掉落。
  releaseVillagerStation(m);
  if (m.leashed) untieLeash(m);
  // 回收而不是销毁：同类型模型复用，避免反复生成/卸载把 RenderObject 堆在 LightsNode 上
  releaseMobModel(m.type, {
    group: m.group, mats: m.mats, legs: m.legs,
    head: m.head, woolMesh: m.woolMesh, woolMat: m.woolMat, collar: m.collar,
    horseArmorMesh: m.horseArmorMesh, horseArmorMat: m.horseArmorMat, carpetMesh: m.carpetMesh, carpetMat: m.carpetMat,
    wolfArmorMesh: m.wolfArmorMesh, wolfArmorMat: m.wolfArmorMat,
  });
}
/** 官方：闪电击中村民 → 变女巫（4 格内取最近；原村民移除，原位生成女巫）。 */
export function villagerLightningCheck(sx: number, sz: number): void {
  let best: Mob | null = null;
  let bd2 = 16;
  for (const o of mobs) {
    if (o.type !== 'villager' || o.dying !== undefined) continue;
    const d2 = (o.pos.x - sx) ** 2 + (o.pos.z - sz) ** 2;
    if (d2 < bd2) { best = o; bd2 = d2; }
  }
  if (!best) return;
  const i = mobs.indexOf(best);
  const px = best.pos.x, py = best.pos.y, pz = best.pos.z;
  disposeMob(best);
  mobs.splice(i, 1);
  spawnMobAt(Math.floor(px), Math.floor(pz), 'witch');
  burst(px, py + 1.2, pz, 0x5a3a6a);
}
/** D109 充能苦力怕（官方 Charged Creeper）：落雷 2 格内（水平）且垂直接近 → charged 状态。
 *  爆炸伤害 ×2、威力 +2（官方 charged 爆炸更大，数值近似，见 alignment）；蓝色粒子示充电。 */
export function creeperLightningCharge(sx: number, sz: number): void {
  for (const o of mobs) {
    if (o.type !== 'creeper' || o.dying !== undefined || o.charged) continue;
    if ((o.pos.x - sx) ** 2 + (o.pos.z - sz) ** 2 <= 4) {
      o.charged = true;
      burst(o.pos.x, o.pos.y + 1.0, o.pos.z, 0x58a8f0);
      burst(o.pos.x, o.pos.y + 1.4, o.pos.z, 0x58a8f0);
    }
  }
}
/* ============================================================
   D68–73：驯服（狼/猫）· 拴绳 · 铁傀儡构造 · 坐箱猫
============================================================ */
/* —— 驯服判定（官方 Wolf/Cat：喂食对应物品 1/3 概率驯服）——
 * 判定为纯函数（tameDecision，只读不写）；applyTame* 负责落状态与外观。
 * 返回值供 interaction 决定是否消耗手持物：'tamed' = 驯服成功（消耗 1 食物）；
 * 'failed' = 未驯服（官方同样消耗）；'refuse' = 非目标/已驯服/濒死（不消耗）。 */
export type TameResult = 'tamed' | 'failed' | 'refuse';
function tameDecision(m: Mob | null | undefined, wantType: string, random: () => number): TameResult {
  if (!m || m.type !== wantType || m.tame || m.dying !== undefined) return 'refuse';
  return random() < 1 / 3 ? 'tamed' : 'failed';
}
/** 驯服狼（官方 Tame：1/3 概率；驯服后 HP 升至 40、敌对清除、显示红色项圈）。 */
export function applyTameWolf(m: Mob | null | undefined, random: () => number = Math.random): TameResult {
  const r = tameDecision(m, 'wolf', random);
  if (r !== 'tamed' || !m) return r;
  m.tame = true;
  m.hostile = false;          // 官方：驯服后转友好，不再攻击主人
  m.health = WOLF.tameHp;     // 官方 Tame：生命值升至 40（野生 8）
  m.aiState = 'idle';
  if (m.collar) m.collar.visible = true;
  achvTameWolf();
  return r;
}
/** 驯服猫（官方 Cat：手持鳕鱼 1/3 概率）。 */
export function applyTameCat(m: Mob | null | undefined, random: () => number = Math.random): TameResult {
  const r = tameDecision(m, 'cat', random);
  if (r !== 'tamed' || !m) return r;
  m.tame = true;
  m.aiState = 'idle';
  achvTameWolf(); // 官方同属驯服成就（The Parrots and the Bats 系简化——本项目只有 tameWolf 一档）
  return r;
}
/* —— R86 骑乘驯化（官方 /w/Horse：反复骑乘，temper 每次 +5，超过首次骑乘掷出的 0–99 阈值即驯服；
 *  Donkey/Mule/Llama 同型。骆驼生成即已驯服，不在本函数范围）。 —— */
export type RideTameResult = 'tamed' | 'failed' | 'refuse';
export function applyRideTame(m: Mob | null | undefined, random: () => number = Math.random): RideTameResult {
  if (!m || m.dying !== undefined || !isRideTameType(m.type)) return 'refuse';
  if (m.tame) return 'refuse';
  if (m.tameThreshold === undefined) m.tameThreshold = horseTameThreshold(random);
  const r = horseTameAttempt(m.temper ?? 0, m.tameThreshold);
  m.temper = r.temper;
  m.flee = 0; m.moving = false; m.aiState = 'idle';
  if (r.result === 'tamed') {
    m.tame = true;
    achvTameWolf(); // 项目驯服成就统一入口（官方 The Parrots and the Bats 系简化）
    markSaveDirty();
  }
  return r.result;
}
/** R86 马铠装备（官方 /w/Horse_Armor：仅成年马可装备；换装返还旧件；无耐久）。
 *  返回 { ok, prev }：prev = 被替换下来的旧马铠物品 id（0 = 无）。 */
export function equipHorseArmor(m: Mob | null | undefined, item: number): { ok: boolean; prev: number } {
  if (!m || m.dying !== undefined || m.type !== 'horse' || m.baby) return { ok: false, prev: 0 };
  if (horseArmorPointsOf(item) <= 0) return { ok: false, prev: 0 };
  const prev = m.horseArmor ?? 0;
  m.horseArmor = item;
  applyHorseArmor(m, item);
  markSaveDirty();
  return { ok: true, prev };
}
/** R86 羊驼地毯装备（官方 /w/Llama：任意地毯；项目以 16 色羊毛块近似）。返回旧地毯方块 id。 */
export function equipLlamaCarpet(m: Mob | null | undefined, woolBlock: number): number {
  if (!m || m.dying !== undefined || m.type !== 'llama' || m.baby) return -1;
  const prev = m.carpet ?? 0;
  m.carpet = woolBlock;
  applyLlamaCarpet(m, woolBlock);
  markSaveDirty();
  return prev;
}
/** R86 坐骑受伤结算：马铠按官方护甲公式减免（仅成年马；其余生物原样承伤）。
 *  返回实际扣除的伤害。调用方负责击杀判定与红闪。 */
export function damageMob(m: Mob, damage: number, breachLevel = 0): number {
  if (!m || damage <= 0) return 0;
  // 第9波：犰狳缩壳减伤（官方 (original damage-1)/2；受击即缩壳，本次伤害即减半）
  let incoming = damage;
  if (m.type === 'armadillo') { m.rollT = Math.max(m.rollT ?? 0, W9_AI.armadilloRollSeconds); incoming = armadilloRolledDamage(damage); }
  // 第9波：狼铠吸收（官方 /w/Wolf_Armor：吸收一切可挡伤害，每点伤害扣 1 耐久，
  // 耐久不足时仍全额吸收并碎裂——玩家近战走本通道）
  if (m.type === 'wolf' && m.tame && m.wolfArmor && (m.wolfArmorDur ?? 0) > 0) {
    const r = wolfArmorAbsorb(m.wolfArmorDur ?? 0, incoming);
    m.wolfArmorDur = r.dur;
    if (r.broke) { m.wolfArmor = undefined; m.wolfArmorDur = 0; applyWolfArmor(m, false); markSaveDirty(); }
    return 0;
  }
  const dealt = m.type === 'horse' && m.horseArmor ? damageAfterHorseArmor(m.horseArmor, incoming, breachLevel) : incoming;
  m.health -= dealt;
  return dealt;
}
/* —— 第9波：狼铠装备 / 修复 / 卸下（interaction 右键狼调用；官方仅成年驯服狼可穿）——
 * 返回 ok=false 表示目标不是成年驯服狼；prev = 换下的旧狼铠（交互侧返还快捷栏）。 */
export function equipWolfArmor(m: Mob | null | undefined, item: number): { ok: boolean; prev?: number } {
  if (!m || m.type !== 'wolf' || !m.tame || m.baby || m.dying !== undefined || item !== IT_WOLF_ARMOR) return { ok: false };
  const prev = m.wolfArmor;
  m.wolfArmor = item;
  m.wolfArmorDur = WOLF_ARMOR_MAX_DURABILITY;
  applyWolfArmor(m, true);
  markSaveDirty();
  return { ok: true, prev };
}
/** 鳞甲直接修复狼铠：每片 +8 耐久（上限 64）。返回是否实际修复（满耐久不消耗）。 */
export function repairWolfArmor(m: Mob | null | undefined, amount = 8): boolean {
  if (!m || m.type !== 'wolf' || !m.wolfArmor || (m.wolfArmorDur ?? 0) >= WOLF_ARMOR_MAX_DURABILITY) return false;
  m.wolfArmorDur = wolfArmorRepair(m.wolfArmorDur ?? 0, amount);
  markSaveDirty();
  return true;
}
/** 卸下狼铠（剪刀右键）：返回狼铠物品 id（无装备返回 0），并隐藏外观。 */
export function removeWolfArmor(m: Mob | null | undefined): number {
  if (!m || m.type !== 'wolf' || !m.wolfArmor) return 0;
  const item = m.wolfArmor;
  m.wolfArmor = undefined;
  m.wolfArmorDur = 0;
  applyWolfArmor(m, false);
  markSaveDirty();
  return item;
}
/** 右键切换坐下（官方：驯服狼/猫再次右键切换 sit）。返回是否切换成功。 */
export function togglePetSit(m: Mob): boolean {
  if (!m || !m.tame || m.dying !== undefined || (m.type !== 'wolf' && m.type !== 'cat')) return false;
  m.sitting = !m.sitting;
  m.moving = false;
  markSaveDirty();
  return true;
}
/* —— 鹦鹉停肩 + 曲奇致死（官方 /w/Parrot）——
 * 停肩：驯服鹦鹉右键 → 站到玩家右肩（右肩已占则左肩）；再右键 / 玩家受伤 / 潜行跳跃 → 离肩。
 * perched / perchSide 是运行时状态，不进快照（读档后默认未停肩，官方一致）；
 * 停肩期间 updateMobs 跳过该个体的常规 AI/物理/碰撞，位置直接取玩家肩点（不额外渲染第二只）。
 * 曲奇：官方 Cookie 对鹦鹉致命（喂食即死），无掉落变化——沿用 killMob 常态结算。 */
/** 玩家肩点（右手偏移按 yaw 的右向量；右向量 = (cos yaw, -sin yaw)，见 player.physicsStep 输入分解）。 */
function parrotShoulderPos(side: number): { x: number; y: number; z: number } {
  const s = Math.sin(player.yaw), c = Math.cos(player.yaw);
  return {
    x: player.pos.x + c * 0.32 * side,
    y: player.pos.y + 1.28, // 肩高（眼高 1.62 下方，鹦鹉模型脚底贴肩）
    z: player.pos.z - s * 0.32 * side,
  };
}
/** 已停肩鹦鹉落到玩家脚边（离肩/受惊共用；之后交回常规 AI 与物理）。 */
function dropPerch(m: Mob): void {
  m.perched = false;
  m.perchSide = undefined;
  const s = Math.sin(player.yaw), c = Math.cos(player.yaw);
  m.pos.set(player.pos.x + c * 0.6, player.pos.y + 0.2, player.pos.z - s * 0.6);
  m.vel.set(0, 0, 0);
  m.group.position.copy(m.pos);
  m.flee = 1.5;
  m.moving = true;
  m.aiState = 'flee';
}
/** 右键驯服鹦鹉：停肩 ⇄ 离肩。返回 true = 状态切换成功。 */
export function toggleParrotPerch(m: Mob | null | undefined): boolean {
  if (!m || m.type !== 'parrot' || m.dying !== undefined) return false;
  if (m.perched) { dropPerch(m); return true; }
  if (!m.tame) return false; // 官方：只有驯服鹦鹉会停肩
  let rightBusy = false, leftBusy = false;
  for (const o of mobs) {
    if (o === m || !o.perched || o.dying !== undefined) continue;
    if ((o.perchSide ?? 1) > 0) rightBusy = true; else leftBusy = true;
  }
  if (rightBusy && leftBusy) return false; // 两肩已满
  m.perched = true;
  m.perchSide = rightBusy ? -1 : 1;
  m.moving = false;
  m.vel.set(0, 0, 0);
  m.flee = 0;
  m.aiState = 'idle';
  m.ridden = false;
  const sp = parrotShoulderPos(m.perchSide);
  m.pos.set(sp.x, sp.y, sp.z);
  m.group.position.copy(m.pos);
  return true;
}
/** 喂曲奇（官方 /w/Parrot：Cookie 对鹦鹉有毒 → 立即死亡）。返回 true = 已生效（调用方负责扣物品）。 */
export function parrotEatsCookie(m: Mob | null | undefined): boolean {
  if (!m || m.type !== 'parrot' || m.dying !== undefined) return false;
  if (m.perched) dropPerch(m);
  m.health = 0;
  burst(m.pos.x, m.pos.y + 0.6, m.pos.z, 0x8ad04a); // 死亡粒子（官方 POOF 的绿色近似；项目粒子池 21/23 语义不同，用 burst）
  sndMobAt('parrot', m.pos.x, m.pos.y + 0.8, m.pos.z, 0.7);
  killMob(m);
  return true;
}
/** 主人攻击的目标 → 已驯服狼跟随攻击（官方 Wolf：Tamed wolf 协助攻击；interaction 近战结算调用）。 */
export function setOwnerTarget(prey: Mob): void {
  if (!prey || prey.dying !== undefined) return;
  for (const m of mobs) {
    if (m.type !== 'wolf' || !m.tame || m.sitting || m.dying !== undefined) continue;
    if (Math.hypot(m.pos.x - player.pos.x, m.pos.z - player.pos.z) > 16) continue;
    m.aggro = prey;
  }
}

/* —— 拴绳（官方 Lead 简化：无栅栏方块限定，拴到任意实心方块坐标）——
 * 流程：手持拴绳右键生物 → leashed（拴在玩家手上，消耗 1 拴绳）→ 手持拴绳右键实心方块
 * → 全部手上拴住的生物拴到该坐标（leashKnot）；>8 格拉向锚点、>12 格断绳掉落拴绳；
 * 拴桩方块被破坏 / 生物死亡 → 断绳掉落。右键已拴生物（手持拴绳）→ 解开并返还拴绳。 */
export const leashKnots = new Map<string, { x: number; y: number; z: number }>(); // "x,y,z" → 桩坐标（entities 模块级，随存档序列化）
export const knotKeyOf = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
/** 拴上生物（interaction 右键拴绳生物调用）。返回是否成功。 */
export function leashMob(m: Mob): boolean {
  if (!m || m.dying !== undefined || m.leashed) return false;
  m.leashed = true;
  m.leashKnot = undefined; // 先拴在玩家手上
  markSaveDirty();
  return true;
}
/** 解开拴绳（interaction 右键已拴生物调用；返还拴绳由调用方处理）。 */
export function unleashMob(m: Mob): void {
  breakLeash(m, false);
}
/** 解开拴绳（不消耗/不返还——返还由调用方处理）。 */
function untieLeash(m: Mob): void {
  if (!m.leashed) return;
  const knot = m.leashKnot;
  m.leashed = undefined;
  m.leashKnot = undefined;
  if (knot) pruneLeashKnot(knot); // 没有其他生物仍拴在该桩上时，清掉 Map 里的空桩登记
  markSaveDirty();
}
/** 桩坐标已无任何拴绳生物引用时，删除 leashKnots 中的残留登记（避免死桩落档/占用）。 */
function pruneLeashKnot(k: { x: number; y: number; z: number }): void {
  for (const o of mobs) {
    const ok = o.leashKnot;
    if (o.leashed && ok && ok.x === k.x && ok.y === k.y && ok.z === k.z) return;
  }
  leashKnots.delete(knotKeyOf(k.x, k.y, k.z));
}
/** 把玩家手上全部拴住的生物拴到方块坐标（interaction 右键实心方块调用）。返回拴上的数量。 */
export function tieLeash(x: number, y: number, z: number): number {
  let n = 0;
  for (const m of mobs) {
    if (!m.leashed || m.leashKnot || m.dying !== undefined) continue;
    m.leashKnot = { x, y, z };
    n++;
  }
  if (n > 0) leashKnots.set(knotKeyOf(x, y, z), { x, y, z });
  if (n > 0) markSaveDirty();
  return n;
}
/** 是否有拴在玩家手上的生物（interaction 判断右键方块是否尝试打桩）。 */
export function hasUnfixedLeash(): boolean {
  return mobs.some(m => m.leashed && !m.leashKnot && m.dying === undefined);
}
/** 断绳：可选掉落拴绳（官方 Lead：绳断/生物死亡掉落物）。 */
function breakLeash(m: Mob, drop: boolean): void {
  if (!m.leashed) return;
  untieLeash(m);
  if (drop) spawnDrop(m.pos.x + 0.5, m.pos.y + 0.5, m.pos.z + 0.5, IT_LEAD);
}
/** 拴桩方块被破坏：拴在桩上的全部生物断绳掉落（interaction.breakBlock 调用）。 */
export function breakLeashKnot(x: number, y: number, z: number): void {
  if (!leashKnots.delete(knotKeyOf(x, y, z))) return;
  for (const m of mobs) {
    const k = m.leashKnot;
    if (m.leashed && k && k.x === x && k.y === y && k.z === z) breakLeash(m, true);
  }
}
/** 每帧拴绳物理：>8 格拉向锚点（强制位移 + 朝向），>12 格断绳掉落。 */
function updateLeash(m: Mob, dt: number) {
  if (!m.leashed || m.dying !== undefined) return;
  const k = m.leashKnot;
  const ax = k ? k.x + 0.5 : player.pos.x;
  const ay = k ? k.y + 1 : player.pos.y + 1;
  const az = k ? k.z + 0.5 : player.pos.z;
  const dx = m.pos.x - ax, dy = m.pos.y - ay, dz = m.pos.z - az;
  const d = Math.hypot(dx, dy, dz);
  if (d > LEASH.breakDist) { breakLeash(m, true); return; } // 官方 Lead：距离过远绳断掉落
  if (d > LEASH.pullDist) {
    // 官方 Lead：超出 8 格被拉向锚点（强制位移，最多约 6 格/秒）
    const pull = Math.min(d - LEASH.pullDist, 6 * dt);
    const nx = m.pos.x - dx / d * pull, nz = m.pos.z - dz / d * pull;
    if (!mobBlockedAt(m, nx, m.pos.z)) m.pos.x = nx;
    if (!mobBlockedAt(m, m.pos.x, nz)) m.pos.z = nz;
    m.yaw = Math.atan2(dx, dz); // 面向锚点（本项目 yaw 约定 dx = -sin(yaw)）
    m.group.position.set(m.pos.x, m.pos.y, m.pos.z);
  }
}
/* 拴绳视觉：单条持久 LineSegments（对象池纪律——绝不逐帧/逐生物新建 Line）。
 * 容量按 32 段预分配，按在场拴绳数量 setDrawRange；无拴绳时隐藏。 */
const LEASH_SEG_MAX = 32;
const leashGeo = new THREE.BufferGeometry();
const leashPos = new Float32Array(LEASH_SEG_MAX * 2 * 3);
leashGeo.setAttribute('position', new THREE.BufferAttribute(leashPos, 3));
const leashLine = new THREE.LineSegments(leashGeo, new THREE.LineBasicMaterial({ color: 0xd8d8e8, transparent: true, opacity: 0.85 }));
leashLine.frustumCulled = false;
leashLine.visible = false;
scene.add(leashLine);
function updateLeashVisual() {
  let n = 0;
  for (const m of mobs) {
    if (!m.leashed || m.dying !== undefined || n >= LEASH_SEG_MAX) continue;
    const k = m.leashKnot;
    const j = n * 6;
    leashPos[j] = m.pos.x; leashPos[j + 1] = m.pos.y + 0.7; leashPos[j + 2] = m.pos.z;
    leashPos[j + 3] = k ? k.x + 0.5 : player.pos.x;
    leashPos[j + 4] = k ? k.y + 0.9 : player.pos.y + 1.4;
    leashPos[j + 5] = k ? k.z + 0.5 : player.pos.z;
    n++;
  }
  if (n > 0) {
    leashGeo.setDrawRange(0, n * 2);
    (leashGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    leashLine.visible = true;
  } else leashLine.visible = false;
}

/* —— 苦力怕逃离「猫科」（官方 /w/Creeper："Creepers flee from cats and ocelots"，半径 6 格）——
 * 猫以驯服个体为准（沿用既有口径），豹猫不分信任与否（官方 Creepers run away from ocelots）。 */
function nearestScaryFeline(x: number, z: number, maxD: number): Mob | null {
  let best: Mob | null = null;
  let bd2 = maxD * maxD;
  for (const o of mobs) {
    if (o.dying !== undefined) continue;
    const feline = o.type === 'cat' ? o.tame === true : o.type === 'ocelot';
    if (!feline) continue;
    const d2 = (o.pos.x - x) ** 2 + (o.pos.z - z) ** 2;
    if (d2 < bd2) { best = o; bd2 = d2; }
  }
  return best;
}
/** 官方 Cat：坐着的猫阻止打开其所在的箱子（chest.chestBlockedAbove 接线；大箱两半各自会查）。
 *  chest 侧经 globalThis 钩子调用（避免 chest→entities 直接依赖破坏 water_chest 契约的极简桩）。 */
export function catBlockingChest(x: number, y: number, z: number): boolean {
  for (const m of mobs) {
    if (m.type !== 'cat' || !m.tame || !m.sitting || m.dying !== undefined) continue;
    if (Math.floor(m.pos.x) === x && Math.floor(m.pos.z) === z && Math.floor(m.pos.y - 0.01) === y + 1) return true;
  }
  return false;
}
(globalThis as Record<string, unknown>).__catBlockingChest = catBlockingChest;

/* —— 铁傀儡构造（官方 Iron Golem 构造：铁块 4 块 T 型 + 顶部南瓜；放最后一块时生成）——
 * 结构（y = 南瓜层）：(x,y,z) 南瓜；(x,y-1,z)/(x,y-2,z) 竖躯干两块；
 * (x±1,y-1,z) 或 (x,z±1) 横臂两块。放置 IRON_BLOCK 或 PUMPKIN 时都会尝试检测。 */
export function trySpawnGolem(x: number, y: number, z: number): boolean {
  // 从放置点向上找南瓜顶（放的是铁块时南瓜可能在上一格）
  const py = getBlock(x, y, z) === PUMPKIN ? y : getBlock(x, y + 1, z) === PUMPKIN ? y + 1 : -1;
  if (py < 0 || getBlock(x, py - 1, z) !== IRON_BLOCK || getBlock(x, py - 2, z) !== IRON_BLOCK) return false;
  const armX = getBlock(x - 1, py - 1, z) === IRON_BLOCK && getBlock(x + 1, py - 1, z) === IRON_BLOCK;
  const armZ = getBlock(x, py - 1, z - 1) === IRON_BLOCK && getBlock(x, py - 1, z + 1) === IRON_BLOCK;
  if (!armX && !armZ) return false;
  // 官方：傀儡在结构旁生成——四邻（含对角）找身体两格可容纳的位（不要求脚下实心：傀儡落地走重力）
  const base = py - 2; // 结构底层铁块的 y
  const spots: Array<[number, number]> = [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1], [x + 1, z + 1], [x - 1, z - 1], [x + 1, z - 1], [x - 1, z + 1]];
  for (const [sx, sz] of spots) {
    const mid = getBlock(sx, base + 1, sz), top = getBlock(sx, base + 2, sz);
    if (!isSolid(mid) && !isSolid(top)) {
      const m = spawnMobAt(sx, sz, 'irongolem');
      m.pos.set(sx + 0.5, base + 1.02, sz + 0.5); // 覆盖生成时的地表吸附（结构可能在半空/平台）
      m.group.position.copy(m.pos);
      // 官方：构造完成后 4 个铁块与南瓜被消耗（结构消失，傀儡取而代之）
      setBlock(x, py, z, AIR);
      setBlock(x, py - 1, z, AIR);
      setBlock(x, py - 2, z, AIR);
      setBlock(x - 1, py - 1, z, AIR);
      setBlock(x + 1, py - 1, z, AIR);
      setBlock(x, py - 1, z - 1, AIR);
      setBlock(x, py - 1, z + 1, AIR);
      achvGolemBuilt();
      burst(m.pos.x, m.pos.y + 1.5, m.pos.z, 0xd8d8d8);
      return true;
    }
  }
  return false;
}
/* —— 铁傀儡索敌：16 格内敌对生物（官方 Iron Golem 攻击列表近似；0.5s 节流，复用 losTick 槽——
 *  铁傀儡永远不进敌对分支，该槽空闲）—— */
const GOLEM_PREY: ReadonlySet<string> = new Set(['zombie', 'skeleton', 'creeper', 'spider', 'witch', 'pillager', 'phantom', 'husk', 'stray', 'drowned', 'vindicator', 'evoker', 'vex', 'ravager']); // 第18波：铁傀儡攻击劫掠兽 // R9-F 变体 + R13-B 卫道士入猎物表
function golemScan(m: Mob, dt: number): Mob | null {
  m.losTick = (m.losTick ?? 0) - dt;
  if (m.losTick > 0) return m.aggro ?? null;
  m.losTick = 0.5;
  if (m.aggro && (m.aggro.dying !== undefined || !mobs.includes(m.aggro))) m.aggro = undefined;
  if (m.aggro) return m.aggro;
  let best: Mob | null = null;
  let bd2 = IRONGOLEM.follow * IRONGOLEM.follow;
  for (const o of mobs) {
    if (o.dying !== undefined || !GOLEM_PREY.has(o.type)) continue;
    const d2 = (o.pos.x - m.pos.x) ** 2 + (o.pos.y - m.pos.y) ** 2 + (o.pos.z - m.pos.z) ** 2;
    if (d2 < bd2) { best = o; bd2 = d2; }
  }
  m.aggro = best ?? undefined;
  return best;
}

/** 铁傀儡受损外观（官方 crackiness）：血量 75%/50%/25% 三档，整体压暗表现裂纹加深。
 *  只在跨档时改材质，避免每帧写颜色。 */
export function applyGolemCracks(m: Mob): void {
  if (m.type !== 'irongolem') return;
  const f = Math.max(0, Math.min(1, m.health / baseHealth('irongolem')));
  const stage = f > 0.75 ? 0 : f > 0.5 ? 1 : f > 0.25 ? 2 : 3;
  if (m.crackStage === stage) return;
  m.crackStage = stage;
  const tint = [1, 0.9, 0.8, 0.68][stage];
  for (const pm of m.mats) pm.mat.color.copy(pm.base).multiplyScalar(tint);
  // R46-D1231：真裂纹层显隐（stage 0 全隐 / 1-3 逐层叠加；压暗 tint 保留——裂纹+压暗双重表现）
  const cracks = m.cracks as Array<{ visible: boolean }> | undefined;
  if (cracks) for (let i = 0; i < cracks.length; i++) cracks[i].visible = i < stage;
}

/** 铁锭修复铁傀儡（官方 Iron Golem：每个铁锭 +25 HP；已满血不消耗）。 */
export function repairGolem(m: Mob | null | undefined): boolean {
  if (!m || m.type !== 'irongolem' || m.dying !== undefined) return false;
  const max = baseHealth('irongolem');
  if (m.health >= max) return false;
  m.health = Math.min(max, m.health + IRONGOLEM.repair);
  m.hurtT = 0.25;
  m.crackStage = undefined;
  applyGolemCracks(m);
  return true;
}

export function killMob(m: Mob) {
  if (m.type === 'villager') releaseVillagerStation(m); // 第18波：释放工作站（转职/释放占用）
  if (m.perched) { m.perched = false; m.perchSide = undefined; } // 停肩鹦鹉死亡：先脱离肩位（死亡动画落在原地）
  m.dying = 0.9; // 倒地死亡动画
  m.deathDir = Math.random() < 0.5 ? 1 : -1;
  if (!m.decoy) achvKill(m.type); // 成就（Day17）：Monster Hunter（敌对击杀；第10波镜像分身不计）
  if (m.type === 'phantom') achvPhantomKilled(); // 成就（D72）：击杀幻翼
          if (m.type === 'dragon') achvDragonKilled(); // R32：解放末地
          if (m.type === 'wither') achvWitherKilled(); // R34：开端
  if (m.leashed) breakLeash(m, true); // 官方 Lead：被拴生物死亡掉落拴绳
  if (m.type === 'wanderer') for (const o of mobs) if (o.traderLlama && o.ownerTrader === m) o.ownerTrader = undefined; // 第18波：商人消失后羊驼留下（官方断绳）
  if (!m.decoy) { bumpStat('kills'); ((globalThis as Record<string, unknown>).__mcStatsKill as ((t: string) => void) | undefined)?.(m.type); } // 统计（D41 + 第18波分类；第10波镜像分身不计）
  // 第12波：末影龙死亡 → 终末之池 + 岛缘折跃门（官方 Exit Portal / End Gateway 生成时机）
  if (m.type === 'dragon' && END_WORLD) {
    endDragonAlive = false;
    endDragonDefeated = true;
    buildEndExitPool();
    ensureEndGateway();
  }
  // 第12波：末影人搬着的方块随死亡掉落（官方 carried block 掉落）
  if (m.type === 'enderman' && m.carryBlock) {
    spawnDrop(m.pos.x + 0.5, m.pos.y + 0.4, m.pos.z + 0.5, m.carryBlock);
    m.carryBlock = undefined;
    applyEndermanCarry(m, 0);
  }
  playTone(320, 0.22, 'square', 0.1, 90);
}
/* —— 苦力怕自爆（Day14，官方 /w/Creeper）：通用爆炸（explosion.ts）的威力 3 规格 ——
 *  - 球体破坏约 1/3 掉落（官方 1/power）、伤害端点 简单 22.5 / 普通 43 / 困难 64.5；
 *  - 苦力怕本体移除：无掉落、无经验（非玩家击杀）。调用方在倒序索引循环内，splice 安全。 —— */
function explodeCreeper(m: Mob) {
  const cx = m.pos.x, cy = m.pos.y + 0.85, cz = m.pos.z;
  // D109 官方 Charged Creeper：爆炸伤害 ×2、威力 +2（数值近似官方更大爆炸，见 alignment）
  const charged = m.charged === true;
  explodeAt(cx, cy, cz, {
    power: charged ? CREEPER.power + 2 : CREEPER.power,
    maxDamage: charged ? [45, 86, 129] : [22.5, 43, 64.5],
    dropChance: 1 / 3, // 官方 1/power
    falloff: 7,
    exclude: m,
  });
  const i = mobs.indexOf(m);
  if (i >= 0) { disposeMob(m); mobs.splice(i, 1); }
}
/* —— 和平难度清场（Day10）：官方 Peaceful —— 敌对生物 "despawn instantaneously, with no
 *  visible spawning"（minecraft.wiki/w/Difficulty），不掉落物品也不给经验。已在死亡动画中的
 *  敌对生物放行动画自然结束（它们死于切换前，掉落已按既有规则结算）。由 mobrules 的
 *  onDifficultyChanged 钩子在 setDifficulty(和平) 时触发（模块加载即注册）。 —— */
export function clearHostileMobs(): number {
  let n = 0;
  for (let i = mobs.length - 1; i >= 0; i--) {
    const m = mobs[i];
    if (!m.hostile || m.dying !== undefined) continue;
    disposeMob(m);
    mobs.splice(i, 1);
    n++;
  }
  return n;
}
onDifficultyChanged((d) => { if (d === DIFF_PEACEFUL) clearHostileMobs(); });

/* —— 骑乘（D38/D39）：鞍猪与船。载具物理在 updateMobs 驱动，玩家 physicsStep 跟随鞍座。 —— */
let riding: Mob | null = null;
/** 当前骑乘的载具（死亡/丢失自动清空）。 */
export function getRiding(): Mob | null {
  if (riding && riding.dying === undefined && mobs.includes(riding)) return riding;
  riding = null;
  return null;
}
/** 上载具：鞍猪/马驴骡/骆驼、铺地毯的羊驼、船/矿车。
 *  R86：马/驴/骡/羊驼须先骑乘驯化（interaction 每次右键先走 applyRideTame）；骆驼天然已驯服。 */
export function mountMob(m: Mob): boolean {
  if (m.dying !== undefined || m.ridden) return false;
  if (isRideTameType(m.type)) {
    if (!m.tame) return false;
    if (m.type === 'llama' ? !(m.carpet && m.carpet > 0) : !m.saddled) return false;
  } else if (m.type === 'pig' || m.type === 'camel') {
    if (!m.saddled) return false;
  } else if (m.type !== 'boat' && m.type !== 'minecart') return false;
  if (getRiding()) return false;
  riding = m;
  m.ridden = true;
  m.flee = 0;
  m.moving = false;
  m.aiState = 'idle';
  sndMobAt(m.type, m.pos.x, m.pos.y + 1, m.pos.z, 0.8);
  achvRide(m.type); // 成就（D47）：骑乘
  return true;
}
/** 下载具：玩家挪到载具侧旁并给一点弹出速度。 */
export function dismountMob(): void {
  if (!riding) return;
  const m = riding;
  m.ridden = false;
  riding = null;
  player.pos.x = m.pos.x + 1.1;
  player.pos.z = m.pos.z;
  player.vel.set(0, 2, 0);
  markSaveDirty();
}
(globalThis as Record<string, unknown>).__mcRiding = () => getRiding();
/* 金块磁石扫描缓存：按 8 格单元格、以格中心为锚点扫描，结果 2 秒有效。
   同一格的生物共享一次扫描；这是本项目自定义规则（非原版机制）。 */
let mobClock = 0;
const goldScans = new Map<string, { t: number; found: { x: number; z: number } | null }>();
function nearestGold(x: number, y: number, z: number) {
  const cx = Math.floor(x / 8), cy = Math.floor(y / 8), cz = Math.floor(z / 8);
  const key = `${cx},${cy},${cz}`;
  const hit = goldScans.get(key);
  if (hit && mobClock - hit.t < 2) return hit.found;
  const mx = cx * 8 + 4, my = cy * 8 + 4, mz = cz * 8 + 4;
  let found: { x: number; z: number } | null = null;
  outer: for (let dy = -1; dy <= 1; dy++) for (let dx = -12; dx <= 12; dx++) for (let dz = -12; dz <= 12; dz++) {
    if (getBlock(mx + dx, my + dy, mz + dz) === GOLD_BLOCK) { found = { x: mx + dx + 0.5, z: mz + dz + 0.5 }; break outer; }
  }
  if (goldScans.size > 96) goldScans.clear(); // 有界：2 秒内会重建
  goldScans.set(key, { t: mobClock, found });
  return found;
}
/* —— R58 确定性实体随机（禁 Math.random）：按事件计数 + 实体格坐标 hash2 滚动 r ∈ [0,1) ——
 * 与 R48/R52/R53 生成决策同一口径（坐标 + 序号确定性）。salt 区分用途（吃草/下蛋/panic）。 */
function mobRoll(m: Mob, n: number, salt: number): number {
  return hash2(n | 0, ((Math.floor(m.pos.x * 8) * 131) ^ (Math.floor(m.pos.z * 8) * 1313)) | 0, SEED ^ salt);
}
/* —— R69 掠夺者巡逻队生成（官方 /w/Pillager#Patrol 近似）：一队 5 只、全员共享同一条固定环线路线
 * （patrolWaypoints 纯函数 + hash2 确定性决策，禁 Math.random），起点路点按序错开成松散队列；
 * 队长 30%（D147 沿用），生成时吹号角（sndPatrolHorn，48 格内可闻）。
 * 独立导出：updateMobs 的巡逻计时块以 hash2 决定的中心点调用，契约测试直测（不依赖地形随机）。
 * 成员是普通掠夺者（索敌照常战斗、128 格 despawn 照常），只是未索敌时沿路线行走。 —— */
export function spawnPatrolSquad(cx: number, cz: number, k: number): number {
  const route = patrolWaypoints(cx, cz, k, (salt) => hash2(k, salt, SEED ^ 0x69a7));
  let spawned = 0;
  for (let s = 0; s < PATROL_SQUAD_SIZE; s++) {
    const x = cx + (Math.floor(hash2(k, 0x6940 + s, SEED ^ 0x69a7) * 5) - 2);
    const z = cz + (Math.floor(hash2(k, 0x6945 + s, SEED ^ 0x69a7) * 5) - 2);
    const h = heightAt(x, z);
    if (h > SEA + 1 && !isSolid(getBlock(x, h + 1, z))) {
      const p = spawnMobAt(x, z, 'pillager');
      p.patrolPath = route;
      p.patrolI = s % route.length;
      if (s === 0 && hash2(k, 0x6950, SEED ^ 0x69a7) < 0.3) p.captain = true; // D147 队长（30%）
      spawned++;
    }
  }
  if (spawned > 0) sndPatrolHorn(cx + 0.5, heightAt(cx, cz) + 1.5, cz + 0.5);
  return spawned;
}
/** R58 官方 FollowParentGoal 近似：父母存活且水平距离在 (BABY_FOLLOW_STOP, BABY_FOLLOW_RANGE)
 *  内时返回跟随 yaw，否则 undefined（贴身/超距/父母消失 → 回常规游走）。 */
function babyFollowYaw(m: Mob): number | undefined {
  const p = m.parent;
  if (!p || p.dying !== undefined || !mobs.includes(p)) return undefined;
  const dx = p.pos.x - m.pos.x, dz = p.pos.z - m.pos.z;
  const dp = Math.hypot(dx, dz);
  if (dp >= BABY_FOLLOW_RANGE || dp <= BABY_FOLLOW_STOP) return undefined;
  return Math.atan2(-dx, -dz);
}
/** R58 官方 LoveMode 汇合近似：LOVE_SEEK_RANGE 内最近的同类求爱个体（双方 loveT > 0、成年），
 *  无则 undefined（配对本身由 tryBreed 在 8 格内完成）。 */
function nearestLovePartner(m: Mob): Mob | undefined {
  if ((m.loveT ?? 0) <= 0 || m.baby || m.dying !== undefined) return undefined;
  let best: Mob | undefined, bd = Infinity;
  for (const o of mobs) {
    if (o === m || o.dying !== undefined || o.baby || o.type !== m.type || (o.loveT ?? 0) <= 0) continue;
    const d = Math.hypot(o.pos.x - m.pos.x, o.pos.z - m.pos.z);
    if (d < bd) { bd = d; best = o; }
  }
  return bd <= LOVE_SEEK_RANGE ? best : undefined;
}
/* ============================================================
   第12波 末地深化运行时
   终末之池 / 龙复活 / 铁笼水晶 / 折跃门 / 末影人行为（纯规则在 end_rules.ts）
============================================================ */
/** 构建终末之池（龙死亡时调用；幂等——先清场再按布局落格）。
 *  池面高度 = 世界中心地表 h；5×5 基岩池 + 3×3 末地传送门 + 4 个边心水晶座。 */
export function buildEndExitPool(): void {
  if (!END_WORLD) return;
  const cy = Math.max(4, Math.min(H - 4, heightAt(0, 0)));
  endPoolY = cy;
  // 清出 11×11×7（池体 + 池周空地）；旧 R52 出口门体/玩家建筑在此格一律让位（官方出口结构取代）
  for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) {
    for (let dy = 0; dy <= 4; dy++) setBlock(dx, cy + dy, dz, AIR);
  }
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) setBlock(dx, cy - 1, dz, AIR);
  for (const c of endPoolLayout(cy)) {
    setBlock(c.dx, cy + c.dy, c.dz, c.kind === 'portal' ? END_PORTAL_TILE : BEDROCK);
  }
  endPoolBuilt = true;
  endRespawnCrystals = 0;
  for (let k = 0; k < 10; k++) burst((Math.random() - 0.5) * 5, cy + 1 + Math.random() * 2, (Math.random() - 0.5) * 5, 0xd8a0ff);
  playTone(120, 1.4, 'sine', 0.2, 60);
}
/** 龙死后岛缘生成折跃门（A：主岛边缘 → 外岛）；外岛落点再放回程门（B：外岛 → 主岛中心旁）。
 *  两门均为 END_GATEWAY（ext 旁表），传送判定在 redstone_ext.updatePortalStanding。 */
export function ensureEndGateway(): void {
  if (!END_WORLD || endGatewayBuilt) return;
  const site = endGatewaySite(SEED);
  (globalThis as Record<string, unknown>).__mcEndGatewaySite = site; // redstone_ext 传送判定取同一站点
  let gx = site.x, gz = site.z, h = heightAt(gx, gz);
  // 边缘溶蚀列：沿同角度回退（确定性），最多退 8 步
  for (let k = 1; k <= 8 && h <= 2; k++) {
    gx = Math.round(site.x * (1 - k * 0.06));
    gz = Math.round(site.z * (1 - k * 0.06));
    h = heightAt(gx, gz);
  }
  if (h > 2) setBlock(gx, h + 1, gz, END_GATEWAY); // 覆盖可能挡路的紫颂植物（末地无树）
  // 目的地计算在 worldgen（外岛 cell）；经钩子取（契约桩环境无钩子 → 退化为主岛外 5.4× 方向点）
  const destFn = (globalThis as Record<string, unknown>).__mcEndGatewayDestination as
    ((x: number, z: number) => { x: number; z: number }) | undefined;
  const dest = destFn ? destFn(site.x, site.z) : { x: Math.round(site.x * 5.4), z: Math.round(site.z * 5.4) };
  const dh = heightAt(dest.x, dest.z);
  if (dh > 2) setBlock(dest.x, dh + 1, dest.z, END_GATEWAY);
  endGatewayBuilt = true;
}
/** 末影水晶右键终末之池基岩座 → 放水晶；4 个就位 → 消耗并复活末影龙（官方 /w/Exit_Portal）。
 *  返回是否消费了这次右键（interaction 据此扣物品）。 */
export function tryPlaceEndRespawnCrystal(x: number, y: number, z: number): boolean {
  if (!END_WORLD || !endDragonDefeated) return false;
  if (endPoolY <= 0) endPoolY = Math.max(4, Math.min(H - 4, heightAt(0, 0)));
  if (!isEndRespawnCrystalStand(0, endPoolY, 0, x, y, z)) return false;
  if (getBlock(x, y, z) !== BEDROCK || getBlock(x, y + 1, z) !== AIR) return false;
  setBlock(x, y + 1, z, END_CRYSTAL);
  // 按 4 个座位现存水晶实数计数（挖掉一颗后不会误判；官方 4 颗全在才触发）
  let placed = 0;
  for (const s of endPoolCrystalSpots(0, endPoolY, 0)) if (getBlock(s.x, s.y, s.z) === END_CRYSTAL) placed++;
  endRespawnCrystals = placed;
  burst(x + 0.5, y + 1.5, z + 0.5, 0xd8a0ff);
  playTone(720, 0.22, 'square', 0.1, 220);
  if (dragonRespawnReady(placed)) {
    // 4 颗水晶全部消耗（官方：复活仪式吞噬水晶）
    for (const s of endPoolCrystalSpots(0, endPoolY, 0)) setBlock(s.x, s.y, s.z, AIR);
    endRespawnCrystals = 0;
    const dm = spawnMobAt(0, 0, 'dragon', { x: 0, z: 0 });
    dm.pos.y = endPoolY + 20;
    dm.group.position.set(dm.pos.x, dm.pos.y, dm.pos.z);
    dm.health = baseHealth('dragon');
    dm.dragonPhase = 'orbit';
    dm.diveT = 0;
    endDragonAlive = true;
    endDragonDefeated = false;
    burst(0.5, endPoolY + 4, 0.5, 0xd8a0ff);
    playTone(80, 1.2, 'sawtooth', 0.3, 40);
  }
  return true;
}
/** 末影人瞬移（受击 / 入水 / 随机 / 注视激怒）：优先玩家附近 8..32 格，落点做地表合法性校验。 */
function teleportEnderman(m: Mob, nearX: number, nearZ: number): boolean {
  for (let i = 0; i < 12; i++) {
    const near = i < 6; // 前 6 次落在目标附近，后 6 次原地随机（官方两端行为）
    const off = endermanTeleportOffset(Math.random(), Math.random(), Math.random());
    const bx = Math.floor((near ? nearX : m.pos.x) + off.dx);
    const bz = Math.floor((near ? nearZ : m.pos.z) + off.dz);
    const h = heightAt(bx, bz);
    if (h <= 2 || h >= H - 3) continue; // 虚空/越界
    if (isSolid(getBlock(bx, h + 1, bz)) || isSolid(getBlock(bx, h + 2, bz))) continue;
    m.pos.set(bx + 0.5, h + 1.02, bz + 0.5);
    m.group.position.copy(m.pos);
    m.path = undefined; m.pathI = 0; m.vel.set(0, 0, 0);
    burst(m.pos.x, m.pos.y + 1.4, m.pos.z, 0xc84ad8);
    playTone(880, 0.12, 'sine', 0.06, 180);
    return true;
  }
  return false;
}
/** 末影人空闲行为：搬方块（地表白名单）/ 放下随身方块 / 低频随机瞬移。
 *  搬起状态为运行时字段（不落档），死亡掉落（killMob）。 */
function endermanIdle(m: Mob, dt: number): void {
  m.carryT = (m.carryT ?? 4) - dt;
  if (m.carryT <= 0) {
    m.carryT = 6 + Math.random() * 6;
    if (m.carryBlock) {
      if (Math.random() < 0.4) {
        for (let i = 0; i < 8; i++) {
          const x = Math.floor(m.pos.x) + Math.round((Math.random() - 0.5) * 5);
          const z = Math.floor(m.pos.z) + Math.round((Math.random() - 0.5) * 5);
          const y = Math.floor(m.pos.y);
          if (getBlock(x, y, z) !== AIR || !isSolid(getBlock(x, y - 1, z))) continue;
          setBlock(x, y, z, m.carryBlock);
          burst(x + 0.5, y + 0.5, z + 0.5, 0x2a2a34);
          m.carryBlock = undefined;
          applyEndermanCarry(m, 0);
          break;
        }
      }
    } else if (Math.random() < 0.15) {
      const bx = Math.floor(m.pos.x), by = Math.floor(m.pos.y) - 1, bz = Math.floor(m.pos.z);
      const t = getBlock(bx, by, bz);
      if (endermanCanCarry(t)) {
        setBlock(bx, by, bz, AIR);
        m.carryBlock = t;
        applyEndermanCarry(m, t);
        burst(bx + 0.5, by + 0.5, bz + 0.5, 0x2a2a34);
      }
    }
  }
  m.teleT = (m.teleT ?? 6) - dt;
  if (m.teleT <= 0) {
    m.teleT = 9 + Math.random() * 9;
    if (Math.random() < 0.2) teleportEnderman(m, m.pos.x, m.pos.z);
  }
}
export function updateMobs(dt: number) {
  mobFrameN++;
  const D = animDiag();
  if (D.enabled) {
    D.frames++;
    D.lastDt = dt;
    D.mobClock = mobClock;
    D.mobCount = mobs.length;
    if (dt === 0) D.dtZero++;
    if (D.dtSeq.length < 600) D.dtSeq.push(+dt.toFixed(5));
  }
  liveMobSet.clear(); // 第0波：O(1) 成员判定（主循环内 mobs.includes 是 O(n²)）；集合模块级复用，零逐帧分配
  for (const o of mobs) liveMobSet.add(o);
  const mobSet = liveMobSet;
  mobClock += dt;
  _setRestT(restT + dt); // 幻翼失眠计时（官方 timeSinceRest）：只在模拟运行时累加，睡觉清零
  updateOrbs(dt); // 经验球：运动 / 磁性 / 收集（与生物同门驱动 —— main.ts 的 simulationActive 门内）
  updateSpawners(dt); // 第10波：刷怪笼 0.5s 节拍（登记集合 + 每拍预算，不扫区块）
  // 停肩鹦鹉的离肩条件（官方：玩家受伤 / 潜行跳跃）：全局每拍判定一次，供逐个体分支复用。
  const playerHp = Number.isFinite(player.health) ? player.health : lastPlayerHealth;
  const playerHurt = playerHp < lastPlayerHealth;
  lastPlayerHealth = playerHp;
  const sneakJump = (keys.ShiftLeft === true || keys.ShiftRight === true || touchMove.sneak === true) && keys.Space === true;
  for (let i = mobs.length - 1; i >= 0; i--) {
    const m = mobs[i];
    diagBranch(m, 'ai');
    // 死亡动画：侧倒 + 变红 + 沉入，结束后烟雾消散
    if (m.dying !== undefined) {
      diagBranch(m, 'dying');
      m.dying -= dt;
      const k = 1 - Math.max(0, m.dying) / 1.2;
      m.group.rotation.z = k * 1.5 * (m.deathDir || 1);
      m.group.position.y = m.pos.y - k * 0.22;
      for (const pm of m.mats) {
        pm.mat.opacity = 1 - k * 0.9;
        pm.mat.color.copy(pm.base).multiplyScalar(Math.max(0.3, curBright)).lerp(MOB_RED_DEATH, 0.4 + k * 0.3);
      }
      if (m.dying <= 0) {
        burst(m.pos.x, m.pos.y + 0.4, m.pos.z, 0xdddddd);
        // 击杀经验（官方 Experience）：敌对生物 5 点、被动生物 1–3 点、幼崽 0 点。
        // Day5：官方以经验球掉落（不再直接入账）——收集入账走 orbs 的 addXp，经验修补语义不变。
        {
          const xp = m.decoy ? 0 : mobXp(m.type, m.baby === true); // 第10波：镜像分身无经验
          if (xp > 0) spawnOrbs(m.pos.x, m.pos.y + 0.4, m.pos.z, xp);
        }
        // 官方默认掉落：烧死掉熟肉、剪过毛的羊不掉羊毛；幼崽不掉落任何物品（官方行为）。
        // 抢夺（Day3）：按玩家当前手持剑的抢夺等级加成（简化：不区分致死来源，边界见日志）。
        // Day9：羊掉对应色羊毛（官方 "Color of dropped wool corresponds to color of sheep"）。
        const held = slots[selIdx];
        const looting = held && ITEMS[held.type]?.kind === 'sword' ? enchListLevel(held.ench, ENCH_LOOTING) : 0;
        if (!m.baby && !m.decoy && gameRules.doMobLoot) for (const drop of mobDrops(m.type, Math.random, m.burned === true, m.sheared === true, looting, m.color ?? 0)) { // R9-E D265：/gamerule doMobLoot 门禁（经验保留——边界）
          for (let k = 0; k < drop.count; k++) spawnDrop(m.pos.x + 0.5, m.pos.y + 0.4, m.pos.z + 0.5, drop.type);
          if (m.type === 'dragon') spawnDrop(m.pos.x + 0.5, m.pos.y + 1, m.pos.z + 0.5, IT_DRAGON_EGG); // R32：龙蛋必掉
          if (m.type === 'wither') spawnDrop(m.pos.x + 0.5, m.pos.y + 1, m.pos.z + 0.5, IT_NETHER_STAR); // R34：下界之星必掉
          // R39-F 生物族掉落（drops 表 wonder_r39_fam_creatures.CREATURES；近似口径见模块注释）
        }
        // 第18波 不祥旗帜：袭击队长 100% 掉落（官方 Ominous Banner；放在战利品循环外保证必掉）
        if (!m.baby && !m.decoy && gameRules.doMobLoot && m.type === 'pillager' && m.captain) spawnDrop(m.pos.x + 0.5, m.pos.y + 0.4, m.pos.z + 0.5, IT_OMINOUS_BANNER);
        // R86 装备掉落（官方：马铠/鞍/地毯随生物死亡掉落；幼崽不掉落）
        if (!m.baby && !m.decoy && gameRules.doMobLoot) {
          if (m.horseArmor) spawnDrop(m.pos.x + 0.5, m.pos.y + 0.4, m.pos.z + 0.5, m.horseArmor);
          if (m.saddled) spawnDrop(m.pos.x + 0.5, m.pos.y + 0.4, m.pos.z + 0.5, IT_SADDLE);
          if (m.carpet) spawnDrop(m.pos.x + 0.5, m.pos.y + 0.4, m.pos.z + 0.5, m.carpet);
          if (m.wolfArmor) spawnDrop(m.pos.x + 0.5, m.pos.y + 0.4, m.pos.z + 0.5, m.wolfArmor); // 第9波：狼铠随死亡掉落（耐久不落实体——既有装备掉落边界）
        }
        // R12-A 官方 Slime：死亡分裂（大→2 中→小；小不再分；分裂体不继承掉落——官方只结算直接击杀档）
          if (m.type === 'dragon') { // R32：龙蛋必掉；第6波：龙息 2-4 瓶（官方以玻璃瓶收集龙息云，项目无云实体 → 击杀奖励，边界见 alignment）
          spawnDrop(m.pos.x, m.pos.y + 1, m.pos.z, 633, 0, 0, 0.6);
          const breath = 2 + ((Math.random() * 3) | 0);
          for (let k = 0; k < breath; k++) spawnDrop(m.pos.x, m.pos.y + 1, m.pos.z, IT_DRAGON_BREATH, 0, 0, 0.6);
        }
        // R53 官方 Shulker：50% 掉壳（壳→潜影盒配方在 crafting.ts，白名单外）——鞘翅材料链简化为
        // 潜影贝直接掉落 IT_ELYTRA（官方鞘翅出自末地城飞船，此处收拢为末地城战利品，边界记录）。
        if (m.type === 'shulker' && Math.random() < 0.5 && gameRules.doMobLoot) spawnDrop(m.pos.x + 0.5, m.pos.y + 0.4, m.pos.z + 0.5, IT_ELYTRA);
        if (m.type === 'slime') {
          const sz = m.slimeSize ?? 4;
          if (sz > 1) for (let k = 0; k < 2; k++) {
            const sm = spawnMobAt(Math.floor(m.pos.x) + k - 0.5, Math.floor(m.pos.z), 'slime');
            sm.slimeSize = sz / 2;
            sm.health = sz === 4 ? 8 : 4;
            sm.pos.y = m.pos.y + 0.1;
            sm.group.position.set(sm.pos.x, sm.pos.y, sm.pos.z);
            sm.group.scale.setScalar(sz === 4 ? 0.55 : 0.32);
          }
        }
        // D173/D174 官方装备掉落：戴盔的僵尸/骷髅按 8.5% + 抢夺每级 +1% 掉落头盔（幼崽不掉，官方）
        // R12-C 官方 Drowned：持三叉戟者死亡 8.5% + 抢夺每级 +1% 掉落三叉戟（近似官方 Trident drop）
        if (m.type === 'drowned' && m.trident && gameRules.doMobLoot && Math.random() < 0.085 + 0.01 * looting) {
          spawnDrop(m.pos.x + 0.5, m.pos.y + 0.4, m.pos.z + 0.5, IT_TRIDENT);
        }
        if (m.helmetTier && !m.baby && gameRules.doMobLoot && Math.random() < 0.085 + 0.01 * looting) {
          const hi = HELMET_ITEM_OF_TIER[m.helmetTier] ?? 0;
          if (hi) spawnDrop(m.pos.x + 0.5, m.pos.y + 0.4, m.pos.z + 0.5, hi);
        }
        // D175 官方 Bad Omen：击杀掠夺者巡逻队长获得不祥之兆（raid.ts 经全局钩子注册，避免循环导入）
        if (m.type === 'pillager' && m.captain) {
          const cb = (globalThis as Record<string, unknown>).__raidOnCaptainKilled as (() => void) | undefined; // D175 杀队长 → 不祥之兆
          if (cb) cb();
        }
          disposeMob(m);
          mobs.splice(i, 1);
      }
      continue;
    }
    /* —— 第10波 骷髅马陷阱触发（官方 /w/Skeleton_Horse#Skeleton_trap）——
     * 玩家进入 10 格：落雷（视觉/伤害复用全局闪电钩子）、陷阱马消失、生成 4 名骷髅骑士
     * （skeleton_horseman 复合体；一半戴铁盔——官方附魔弓/铁盔口径的近似）。 */
    if (m.trap && m.dying === undefined) {
      diagBranch(m, 'trap');
      const td = Math.hypot(player.pos.x - m.pos.x, player.pos.z - m.pos.z);
      // 复合体总量门：陷阱马移除后需一次容纳 4 名骑士，避免绕过 NATURAL_MOB_CAP（否则保留陷阱马待下次触发）。
      if (!dead && skeletonTrapTriggers(td) && mobs.length - 1 + SKELETON_TRAP.horsemen <= NATURAL_MOB_CAP) {
        const lx = Math.floor(m.pos.x), lz = Math.floor(m.pos.z);
        const strike = (globalThis as Record<string, unknown>).__lightningStrikeAt as ((x: number, z: number) => void) | undefined;
        strike?.(lx, lz);
        for (let k = 0; k < SKELETON_TRAP.horsemen; k++) {
          const a = k / SKELETON_TRAP.horsemen * Math.PI * 2;
          const sx = Math.floor(m.pos.x + Math.cos(a) * 2.2), sz = Math.floor(m.pos.z + Math.sin(a) * 2.2);
          const rider = spawnMobAt(sx, sz, 'skeleton_horseman');
          rider.pos.set(m.pos.x + Math.cos(a) * 2.2, m.pos.y, m.pos.z + Math.sin(a) * 2.2);
          rider.group.position.copy(rider.pos);
          if (Math.random() < SKELETON_TRAP.riderHelmetChance) applyHelmet(rider, 1); // 铁盔（官方 4 骑士装备铁盔/附魔弓）
        }
        sndMobAt('skeleton_horse', m.pos.x, m.pos.y + 1, m.pos.z, 1);
        burst(m.pos.x, m.pos.y + 1, m.pos.z, 0xd8e8ff);
        disposeMob(m);
        mobs.splice(i, 1);
        continue;
      }
    }
    // 被骑乘（D38/D39）：玩家输入驱动载具，跳过常规 AI
    if (m.ridden) {
      diagBranch(m, 'ridden');
      const f2 = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
      const st2 = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
      const len2 = Math.min(1, Math.hypot(f2, st2));
      let wx2 = 0, wz2 = 0;
      if (len2 > 0) {
        const sinY = Math.sin(player.yaw), cosY = Math.cos(player.yaw);
        const raw = Math.hypot(f2, st2);
        wx2 = (f2 * -sinY + st2 * cosY) / raw * len2;
        wz2 = (f2 * -cosY + st2 * -sinY) / raw * len2;
      }
      const inW2 = mobWaterAt(m.pos.x, m.pos.y + 0.2, m.pos.z); // R48 nether 无水语义
      // R86：坐骑速度取个体属性（官方 4.86–14.57 格/秒 → 项目 ×0.5 折算，保留个体差异）；
      // 骆驼 2.6 + 疾冲；船 6/1.5；猪 1.8。
      const statsSpeed = m.horseStats?.speed ?? 10;
      const sp2 = m.type === 'boat' ? (inW2 ? 6 : 1.5) : m.type === 'pig' ? 1.8 : rideSpeedOf(m.type, statsSpeed);
      m.dashCd = Math.max(0, (m.dashCd ?? 0) - dt);
      if ((m.dashT ?? 0) > 0) {
        // 骆驼疾冲：0.55s 内沿锁定方向推进 12 格（官方每 2.75s 一次、最长 12 格前 + 1 格上）
        m.dashT = (m.dashT ?? 0) - dt;
        const dy = m.dashYaw ?? player.yaw;
        m.vel.x = -Math.sin(dy) * (CAMEL_DASH.distance / 0.55);
        m.vel.z = -Math.cos(dy) * (CAMEL_DASH.distance / 0.55);
      } else {
        m.vel.x += (wx2 * sp2 - m.vel.x) * Math.min(1, 10 * dt);
        m.vel.z += (wz2 * sp2 - m.vel.z) * Math.min(1, 10 * dt);
      }
      const grounded2 = isSolid(getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y - 0.2), Math.floor(m.pos.z)));
      if (keys.Space && grounded2) {
        if (m.type === 'camel') {
          if (m.dashCd <= 0 && (m.dashT ?? 0) <= 0 && !inW2) {
            m.dashT = 0.55; m.dashYaw = player.yaw; m.dashCd = CAMEL_DASH.cooldown;
            m.vel.y = Math.sqrt(2 * 24 * CAMEL_DASH.up); // +1 格上
            sndMobAt('camel', m.pos.x, m.pos.y + 1, m.pos.z, 0.8);
          }
        } else if (m.type === 'boat') m.vel.y = 3;
        else if (m.horseStats) m.vel.y = horseJumpVelocity(m.horseStats.jump);
        else m.vel.y = 7;
      }
      // 载具实际位移（D38/D39 此前只写 vel 未推进 pos——R86 修复；水平分轴碰撞、垂直重力/落地）
      const nxr = m.pos.x + m.vel.x * dt, nzr = m.pos.z + m.vel.z * dt;
      if (!mobBlockedAt(m, nxr, m.pos.z)) m.pos.x = nxr; else m.vel.x = 0;
      if (!mobBlockedAt(m, m.pos.x, nzr)) m.pos.z = nzr; else m.vel.z = 0;
      const nyr = m.pos.y + m.vel.y * dt;
      if (isSolid(getBlock(Math.floor(m.pos.x), Math.floor(nyr), Math.floor(m.pos.z)))) {
        if (m.vel.y < 0) m.pos.y = Math.floor(nyr) + 1;
        else m.pos.y = nyr;
        m.vel.y = 0;
      } else {
        m.pos.y = nyr;
        if (!grounded2) m.vel.y -= 24 * dt;
        else m.vel.y = Math.max(0, m.vel.y);
      }
      m.yaw = player.yaw;
      m.moving = len2 > 0 || (m.dashT ?? 0) > 0;
      m.group.position.set(m.pos.x, m.pos.y, m.pos.z);
      m.group.rotation.y = m.yaw;
      if (keys.ShiftLeft || keys.ShiftRight || touchMove.sneak) dismountMob(); // 潜行下马
      continue;
    }
    /* 鹦鹉停肩（官方 /w/Parrot）：跳过常规 AI / 物理 / 碰撞，位置直接取玩家肩点。
     * 离肩条件：玩家受伤 / 潜行跳跃 / 玩家死亡（dead）。离肩后交回常规 AI（下一拍起受重力落地）。 */
    if (m.perched) {
      diagBranch(m, 'perched');
      if (m.type !== 'parrot') { m.perched = false; m.perchSide = undefined; }
      else if (playerHurt || sneakJump || dead) {
        dropPerch(m);
        continue;
      } else {
        const sp = parrotShoulderPos(m.perchSide ?? 1);
        m.pos.set(sp.x, sp.y, sp.z);
        m.group.position.copy(m.pos);
        m.yaw = player.yaw; // 与玩家同向（模型前向 = -sin/-cos，与 player.yaw 同约定）
        m.group.rotation.y = m.yaw;
        m.vel.set(0, 0, 0);
        m.moving = false;
        m.aiState = 'idle';
        m.flee = 0;
        m.fuseT = undefined;
        continue;
      }
    }
    const d2p = (m.pos.x - player.pos.x) ** 2 + (m.pos.z - player.pos.z) ** 2;
      // R41 官方 despawn（/w/Mob 语义）：>128 格立即消失；32–128 格按随机概率消失（官方
      // random despawn 600-800 ticks ≈ 13s 期望）；驯服/骑乘/拴绳/村民等持久实体豁免。
      // 此前 80 格直接销毁（比官方更激进且无随机段）。BOSS 与结构实体豁免。
      // R80：命名牌命名的生物免 despawn（官方 Named mobs do not despawn）。
      if (!m.ridden && !m.tame && !m.leashed && !m.name && m.type !== 'villager' && m.type !== 'dragon' && m.type !== 'wither' && m.type !== 'armor_stand' && m.type !== 'boat') {
        if (d2p > 128 * 128) { diagBranch(m, 'despawn'); disposeMob(m); mobs.splice(i, 1); continue; }
        if (d2p > 32 * 32 && Math.random() < dt / 13) { diagBranch(m, 'despawn'); disposeMob(m); mobs.splice(i, 1); continue; }
      }
    m.timer -= dt;
    m.hurtT = Math.max(0, m.hurtT - dt);
    // R83 猪灵以物易物回礼（官方 6 秒；barterN 仅作确定性熵源）
    if (m.barterT !== undefined && m.barterT > 0) {
      m.barterT -= dt;
      if (m.barterT <= 0) {
        m.barterT = undefined;
        const got = barterLoot(Math.random);
        for (let n = 0; n < got.count; n++) spawnDrop(m.pos.x + 0.5, m.pos.y + 1.0, m.pos.z + 0.5, got.type);
        spawnParticles(m.pos.x + 0.5, m.pos.y + 1.0, m.pos.z + 0.5, 21);
      }
    }
    // 第18波 僵尸村民：虚弱/治愈计时（治愈完成 → 原地替换为村民）
    if (m.weakT !== undefined && m.weakT > 0) m.weakT = Math.max(0, m.weakT - dt);
    if (m.cureT !== undefined) {
      m.cureT -= dt;
      if (m.cureT <= 0) { diagBranch(m, 'cure'); completeCure(m); continue; }
    }
    // 繁殖计时：求爱期 / 冷却 / 幼崽成长（官方 20 分钟，喂食可加速 10%）
    if (m.loveT !== undefined && m.loveT > 0) m.loveT = Math.max(0, m.loveT - dt);
    if (m.breedCd !== undefined && m.breedCd > 0) m.breedCd = Math.max(0, m.breedCd - dt);
    if (m.baby) {
      m.growT = (m.growT ?? BABY_GROW_SECONDS) - dt;
      if (m.growT <= 0) {
        // 第9波：蝌蚪成熟 → 原位替换为青蛙（变体按成熟所在群系；官方与亲本无关）
        if (m.type === 'tadpole') {
          const frog = spawnMobAt(Math.floor(m.pos.x), Math.floor(m.pos.z), 'frog');
          frog.color = frogVariantOfBiome(biomeAt(Math.floor(m.pos.x), Math.floor(m.pos.z)));
          applyW9Variant(frog);
          frog.pos.set(m.pos.x, m.pos.y, m.pos.z);
          frog.group.position.copy(frog.pos);
          frog.yaw = m.yaw;
          disposeMob(m);
          mobs.splice(i, 1);
          continue;
        }
        diagBranch(m, 'babygrow');
        m.baby = false; m.growT = undefined;
        m.parent = undefined; // R58 成年后不再跟随父母
        m.group.scale.setScalar(1);
        m.health = m.horseStats ? Math.round(m.horseStats.hp) : m.type === 'llama' && m.strength ? Math.min(HORSE_ATTR.hpMax, 15 + m.strength * 3) : baseHealth(m.type); // R86 成年恢复属性血量
        // 第9波：海龟幼崽成年 → 掉 1 鳞甲（官方 /w/Turtle：baby grows into adult → 1 scute）
        if (m.type === 'sea_turtle') spawnDrop(m.pos.x + 0.5, m.pos.y + 0.4, m.pos.z + 0.5, IT_TURTLE_SCUTE);
      }
      if (m.parent && (m.parent.dying !== undefined || !mobSet.has(m.parent))) m.parent = undefined; // R58 父母死亡/离场 → 清引用（第0波 O(1)）
    }
    // 金块磁石：附近动物被吸引。扫描是 25×3×25 = 1875 次查表，按 8 格单元格
    // 缓存结果（同一格的生物共享一次扫描，2 秒过期），避免每只怪各自全扫。
    if (m.type !== 'villager') {
      m.magT = (m.magT ?? Math.random() * 2) - dt;
      if (m.magT <= 0) {
        m.magT = 2;
        m.magnet = nearestGold(m.pos.x, m.pos.y, m.pos.z);
      }
    }
    // 无毛羊吃草长回羊毛（官方：sheared 的羊会吃掉脚下方块上的草，把草方块变成泥土并恢复羊毛；
    // 长回的是羊当前 color —— 官方 dyed→sheared→regrow 保留新染色，见 applyShearedLook）
    if (m.type === 'sheep' && m.sheared) {
      m.grazeT = (m.grazeT ?? 5 + Math.random() * 6) - dt;
      if (m.grazeT <= 0) {
        m.grazeT = grazeDelay();
        const bx = Math.floor(m.pos.x), bz = Math.floor(m.pos.z), by = Math.floor(m.pos.y - 0.5);
        const under = getBlock(bx, by, bz);
        if (under === GRASS || under === GRASS_SWAMP || under === GRASS_JUNGLE) {
          setBlock(bx, by, bz, DIRT); // 官方：吃草后草方块变泥土
          m.sheared = false;
          m.grazeT = undefined;
          m.eatAnimT = 1.2; // 低头吃草动画（视觉）
          applyShearedLook(m);
          burst(m.pos.x, m.pos.y + 0.4, m.pos.z, 0x6ab04a);
        }
      }
    }
    // R58 官方 SheepEatGrass（全体羊，不只剪过毛的）：60–120s 随机低头吃一次脚下的草方块
    // —— 草方块变泥土；剪过毛的羊吃草恢复羊毛（长回当前 color，见 applyShearedLook）；
    // 吃草不掉羊毛（官方）。间隔滚动走 hash2 确定性序列（计数 + 坐标，禁 Math.random）。
    if (m.type === 'sheep' && m.dying === undefined) {
      if (m.eatT === undefined) { m.eatN = (m.eatN ?? 0) + 1; m.eatT = eatGrassDelay(() => mobRoll(m, m.eatN!, 0x67a5)); }
      m.eatT -= dt;
      if (m.eatT <= 0) {
        m.eatN = (m.eatN ?? 0) + 1;
        m.eatT = eatGrassDelay(() => mobRoll(m, m.eatN!, 0x67a5));
        const bx = Math.floor(m.pos.x), bz = Math.floor(m.pos.z), by = Math.floor(m.pos.y - 0.5);
        const under = getBlock(bx, by, bz);
        if (under === GRASS || under === GRASS_SWAMP || under === GRASS_JUNGLE) {
          setBlock(bx, by, bz, DIRT); // 官方：吃草后草方块变泥土
          m.eatAnimT = 1.2; // 低头吃草动画（视觉）
          if (m.sheared) { m.sheared = false; m.grazeT = undefined; applyShearedLook(m); } // 官方：吃草长回羊毛
          burst(m.pos.x, m.pos.y + 0.4, m.pos.z, 0x6ab04a);
        }
      }
    }
    // 母鸡下蛋（官方 Chicken：6000–12000 tick = 300–600s 一枚，R58 对齐官方口径；
    // 间隔滚动走 hash2 确定性序列 —— 计数 + 坐标，禁 Math.random；掉落物可投掷）
    if (m.type === 'chicken' && m.dying === undefined) {
      if (m.eggTimer === undefined) { m.eggN = (m.eggN ?? 0) + 1; m.eggTimer = eggDelay(() => mobRoll(m, m.eggN!, 0x39e9)); }
      m.eggTimer -= dt;
      if (m.eggTimer <= 0) {
        m.eggN = (m.eggN ?? 0) + 1;
        m.eggTimer = eggDelay(() => mobRoll(m, m.eggN!, 0x39e9));
        spawnDrop(m.pos.x + 0.5, m.pos.y + 0.3, m.pos.z + 0.5, IT_EGG);
        playTone(900, 0.07, 'square', 0.05);
      }
    }
    // R58 官方 PanicGoal：牛/羊/猪/鸡受伤 → 3s 随机方向快逃（复用 flee 通道；方向在受伤瞬间
    // hash2 掷一次并保持到本次逃逸结束 —— 覆盖 interaction/fx 落下的「背向攻击者」朝向，
    // 官方 panic 路径目标是周边随机点；flee 归零后清除，下次受伤重掷）。
    if ((m.flee ?? 0) > 0 && m.hurtT > 0.2 && m.dying === undefined && PANIC_TYPES.includes(m.type)) {
      if (m.panicDir === undefined) m.panicDir = panicYaw(mobRoll(m, i, 0x70e2));
      m.flee = Math.max(m.flee!, PANIC_SECONDS);
      if (!m.detourT) m.yaw = m.panicDir;
      m.moving = true;
      m.aiState = 'flee';
    } else if (!(m.flee > 0) && m.panicDir !== undefined) {
      m.panicDir = undefined;
    }
    // R80 官方 trusted fox："Trusted foxes will not flee from players"——信任狐狸不逃离玩家
    // （逃跑通道钳零，提前于通用 flee 分支；受伤红闪照常；trust 为运行时状态不落档——边界）。
    if (m.type === 'fox' && m.trust && (m.flee ?? 0) > 0) { m.flee = 0; m.panicDir = undefined; }
    /* R86 官方 /w/Ocelot："ocelots flee from players"——未建立信任的豹猫在玩家 8 格内逃跑；
     * 信任（tame 标记）后不再躲避，可喂生鱼繁殖。苦力怕避让由苦力怕侧统一处理
     * （nearestScaryFeline：猫 + 豹猫 6 格内 → flee 通道），豹猫自身逻辑不变。 */
    if (m.type === 'ocelot' && !m.tame && d2p < 64) {
      m.flee = Math.max(m.flee ?? 0, 1.5);
      if (!m.detourT) m.yaw = Math.atan2(m.pos.x - player.pos.x, m.pos.z - player.pos.z);
      m.moving = true; m.aiState = 'flee';
    }
    // 附近随机叫声
    m.sndT = (m.sndT ?? 4 + Math.random() * 8) - dt;
    if (m.sndT <= 0) { m.sndT = 6 + Math.random() * 10; if (d2p < 14 * 14 && m.flee <= 0) sndMobAt(m.type, m.pos.x, m.pos.y + 1, m.pos.z, 0.6); }
    // 中毒（D35 喷溅药水/女巫）：每 1.25s 1 点，不致死（官方 Poison：最低留 1 点）
    if ((m.poisonT ?? 0) > 0) {
      m.poisonT = Math.max(0, (m.poisonT ?? 0) - dt);
      m.fireAcc = (m.fireAcc || 0) + dt;
      if (m.fireAcc > (m.type === 'witch' ? 2.5 : 1.25)) { // D243 官方 Witch：毒/火减半
        m.fireAcc = 0;
        if (m.health > 1) m.health -= (m.type === 'witch' ? 0.5 : 1);
        m.hurtT = 0.25;
        if (m.health <= 1 && m.dying === undefined) { /* 不致死 */ }
      }
    }
    // 附魔点燃（火附加/火矢）：对一切生物生效，与日光无关；每 0.5s 1 点伤害（官方 Fire tick 节奏）
    if ((m.fireT ?? 0) > 0) {
      m.fireT = Math.max(0, (m.fireT ?? 0) - dt);
      m.fireAcc = (m.fireAcc || 0) + dt;
      m.smokeT = (m.smokeT ?? 0) - dt;
      if (m.smokeT <= 0) { m.smokeT = 1; emitSmoke(m.pos.x, m.pos.y + 1.35, m.pos.z); }
      if (m.fireAcc > 0.5) {
        m.fireAcc = 0;
        m.health -= 1;
        m.hurtT = 0.25;
        burst(m.pos.x, m.pos.y + 1.3, m.pos.z, 0xff8a2a);
        if (m.health <= 0 && m.dying === undefined) { m.burned = true; killMob(m); }
      }
    }
    // 村民避敌（Day20 AI 深化）：8 格内出现敌对生物 → 逃离（共用 flee 通道，0.5s 节流扫描）
    if (m.type === 'villager') {
      m.losTick = (m.losTick ?? 0) - dt;
      if (m.losTick <= 0) {
        m.losTick = 0.5;
        for (const o of mobs) {
          if (!o.hostile || o.dying !== undefined) continue;
          // D186 官方 Raid：袭击期间村民警觉半径加大（8 → 12 格；raid.ts 经全局钩子注入判定）
          const raidNear = (globalThis as Record<string, unknown>).__raidNearVillage as ((x: number, z: number) => boolean) | undefined;
          const fleeR2 = raidNear && raidNear(m.pos.x, m.pos.z) ? 144 : 64;
          const d2 = (o.pos.x - m.pos.x) ** 2 + (o.pos.y - m.pos.y) ** 2 + (o.pos.z - m.pos.z) ** 2;
          if (d2 < fleeR2) {
            m.flee = 2.5;
            if (!m.detourT) m.yaw = Math.atan2(m.pos.x - o.pos.x, m.pos.z - o.pos.z); // 背向敌对生物
            break;
          }
        }
      }
    }
    // R7-C D205/D207 官方 Squid：离水窒息（每秒 1 点）+ 受伤喷墨（0.8s 冷却墨云粒子）
    // R80 发光鱿鱼（官方 /w/Glow_Squid）并入同一窒息/喷墨通路：墨色青绿 + 低频荧光闪烁。
    if (m.type === 'squid' || m.type === 'glow_squid') {
      const headB = getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y + 0.4), Math.floor(m.pos.z));
      if (headB !== WATER) {
        m.suffAcc = (m.suffAcc ?? 0) + dt;
        if (m.suffAcc > 1) {
          m.suffAcc = 0; m.health -= 1; m.hurtT = 0.25;
          if (m.health <= 0 && m.dying === undefined) killMob(m);
        }
      }
      if (m.hurtT > 0.3) {
        m.inkT = (m.inkT ?? 0) - dt;
        if (m.inkT <= 0) {
          m.inkT = 0.8;
          sndSquid(); // D240 鱿鱼喷墨音
          const inkCol = m.type === 'glow_squid' ? 0x5fd7e8 : 0x1a2438; // R80 发光鱿鱼青绿墨
          burst(m.pos.x, m.pos.y + 0.5, m.pos.z, inkCol);
          burst(m.pos.x + 0.3, m.pos.y + 0.2, m.pos.z, inkCol);
        }
      }
      if (m.type === 'glow_squid' && Math.random() < 0.01) {
        burst(m.pos.x, m.pos.y + 0.9, m.pos.z, 0x5fd7e8); // R80 荧光点（官方 glow twinkle 近似，低频省帧）
      }
    }
    // R80 北极熊护崽（官方 /w/Polar_Bear：cubs present → adults hostile to nearby players）：
    // 成年北极熊 12 格内有幼崽且玩家 16 格内 → 激怒（hostile 置真，落回近战 AI）；幼崽不在或
    // 玩家远离 → 复原被动。0.5s 节流（cubT 专用槽）；幼崽自身不参与激怒判定。
    if (m.type === 'polar_bear' && !m.baby) {
      m.cubT = (m.cubT ?? 0) - dt;
      if (m.cubT <= 0) {
        m.cubT = 0.5;
        let cubNear = false;
        for (const o of mobs) {
          if (o === m || o.dying !== undefined || o.type !== 'polar_bear' || !o.baby) continue;
          const dc2 = (o.pos.x - m.pos.x) ** 2 + (o.pos.z - m.pos.z) ** 2;
          if (dc2 < POLAR_CUB_PROTECT_RANGE * POLAR_CUB_PROTECT_RANGE) { cubNear = true; break; }
        }
        const pd2b = (m.pos.x - player.pos.x) ** 2 + (m.pos.z - player.pos.z) ** 2;
        m.hostile = cubNear && pd2b < POLAR_AGGRO_RANGE * POLAR_AGGRO_RANGE;
      }
    }
    // 雪傀儡雨天消融（官方 Snow Golem：露天雨中每秒 1 伤）
    const bioSG = biomeAt(Math.floor(m.pos.x), Math.floor(m.pos.z));
    if (m.type === 'snowgolem' && (bioSG !== 'snow' || ((weather === 'rain' || weather === 'thunder') && wCur.rain > 0))) { // D245 官方：非雪原 + 雨天消融（第16波：雷暴同雨）
      const rawL = getLightRaw(Math.floor(m.pos.x), Math.floor(m.pos.y + 1.5), Math.floor(m.pos.z));
      if ((rawL >> 4) >= 15 || (rawL & 15) >= 15) {
        m.meltAcc = (m.meltAcc || 0) + dt;
        if (m.meltAcc > 1) { m.meltAcc = 0; m.health -= 1; m.hurtT = 0.25; emitSmoke(m.pos.x, m.pos.y + 1.4, m.pos.z); if (m.health <= 0 && m.dying === undefined) killMob(m); }
      }
    }
    // 苦力怕入水复位引信（官方水中爆炸不破坏方块——取更强语义，边界见 alignment）
    if (m.type === 'creeper' && m.fuseT !== undefined && getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y + 0.8), Math.floor(m.pos.z)) === WATER) m.fuseT = undefined;
    // 船（D39）：无自主 AI（漂浮由浮力承担；被骑乘时由玩家驱动）
    if (m.type === 'boat' && !m.ridden) { m.moving = false; m.timer = 1; }
    // 雪傀儡（D37）：8 格内敌对生物 → 每 1s 投雪球（0 伤害+击退）；每 1s 在脚下留雪片
    if (m.type === 'snowgolem') {
      m.shootT = (m.shootT ?? 1) - dt;
      if (m.shootT <= 0) {
        m.shootT = SNOWGOLEM.cooldown;
        let best: Mob | null = null;
        let bd2 = SNOWGOLEM.follow * SNOWGOLEM.follow;
        for (const o of mobs) {
          if (!o.hostile || o.dying !== undefined) continue;
          const d2 = (o.pos.x - m.pos.x) ** 2 + (o.pos.z - m.pos.z) ** 2;
          if (d2 < bd2) { best = o; bd2 = d2; }
        }
        if (best) {
          const dx3 = best.pos.x - m.pos.x, dy3 = (best.pos.y + 0.8) - (m.pos.y + 1.5), dz3 = best.pos.z - m.pos.z;
          const dl3 = Math.max(0.001, Math.hypot(dx3, dy3, dz3));
          spawnProj('snowball', m.pos.x, m.pos.y + 1.5, m.pos.z, dx3 / dl3 * 12, dy3 / dl3 * 12 + 2, dz3 / dl3 * 12, false);
          if (!m.detourT) m.yaw = Math.atan2(-dx3, -dz3);
        }
        const fx2 = Math.floor(m.pos.x), fz2 = Math.floor(m.pos.z);
        const below = getBlock(fx2, Math.floor(m.pos.y) - 1, fz2);
        if (below !== AIR && below !== WATER && getBlock(fx2, Math.floor(m.pos.y), fz2) === AIR) {
          setBlock(fx2, Math.floor(m.pos.y), fz2, SNOW_LAYER); // 官方 Snow Golem 留雪迹
        }
      }
    }
    /* —— 第9波：水陆生物行为（山羊冲撞 / 犰狳缩壳蜕甲 / 嗅探兽刨地 / 美西螈装死捕鱼 /
     * 青蛙舌击吃小型史莱姆·岩浆怪 / 熊猫好斗变体反击）。全部走计时器 + 小范围扫描，
     * 无每帧全量 mobs.filter；与既有 R80/R86 生物行为同一节拍。 —— */
    if (m.type === 'goat') {
      m.ramT = (m.ramT ?? W9_AI.goatRamMin) - dt;
      if (m.ramming) {
        m.moving = true; m.timer = 1;
        const gdx = player.pos.x - m.pos.x, gdz = player.pos.z - m.pos.z;
        const gd = Math.hypot(gdx, gdz);
        if (!dead && gd < 1.9 && Math.abs(player.pos.y - m.pos.y) < 2) {
          const dmg = goatRamDamage(difficulty);
          if (dmg > 0) damage(dmg, 'causeGoat');
          const dl = Math.max(0.001, gd);
          player.vel.x += gdx / dl * 5; player.vel.z += gdz / dl * 5; player.vel.y = Math.max(player.vel.y, 2.6);
          m.ramming = false;
          m.ramT = W9_AI.goatRamMin + Math.random() * (W9_AI.goatRamMax - W9_AI.goatRamMin);
          sndMobAt('goat', m.pos.x, m.pos.y + 1, m.pos.z, 0.9);
        } else {
          // 撞到实心方块：掉一根角（官方山羊撞石/原木等掉角；项目不细分方块表，任意实心即触发）
          const ax = Math.floor(m.pos.x - Math.sin(m.yaw) * 0.8), az = Math.floor(m.pos.z - Math.cos(m.yaw) * 0.8);
          if (isSolid(getBlock(ax, Math.floor(m.pos.y + 0.6), az))) {
            const horns = goatHornsOf(m.color ?? 0);
            if (horns > 0) {
              spawnDrop(m.pos.x + 0.5, m.pos.y + 0.8, m.pos.z + 0.5, IT_GOAT_HORN);
              m.color = goatColorByte(goatScreamingOf(m.color ?? 0), horns - 1);
              markSaveDirty();
              burst(m.pos.x, m.pos.y + 1, m.pos.z, 0xd8c8a8);
            }
            m.ramming = false;
            m.ramT = W9_AI.goatRamMin + Math.random() * (W9_AI.goatRamMax - W9_AI.goatRamMin);
          }
        }
      } else if (m.ramT <= 0) {
        const gd = Math.hypot(player.pos.x - m.pos.x, player.pos.z - m.pos.z);
        if (!dead && gd >= W9_AI.goatRamRangeMin && gd <= W9_AI.goatRamRangeMax) {
          m.ramming = true;
          m.yaw = Math.atan2(-(player.pos.x - m.pos.x), -(player.pos.z - m.pos.z));
          m.moving = true; m.timer = 1;
          sndMobAt('goat', m.pos.x, m.pos.y + 1, m.pos.z, 0.7);
        } else m.ramT = 8;
      }
    }
    if (m.type === 'armadillo') {
      m.rollT = Math.max(0, (m.rollT ?? 0) - dt);
      if (m.rollT > 0) { m.moving = false; m.timer = 1; }
      m.scuteT = (m.scuteT ?? armadilloScuteDelay(Math.random())) - dt;
      if (m.scuteT <= 0) {
        m.scuteT = armadilloScuteDelay(Math.random());
        spawnDrop(m.pos.x + 0.5, m.pos.y + 0.3, m.pos.z + 0.5, IT_ARMADILLO_SCUTE); // 官方自然蜕甲 5-10 分钟
      }
    }
    if (m.type === 'sniffer' && !m.baby) {
      m.digT = (m.digT ?? snifferDigDelay(Math.random())) - dt;
      if (m.digT <= 0) {
        m.digT = snifferDigDelay(Math.random());
        const under = getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y - 0.3), Math.floor(m.pos.z));
        const soil = under === GRASS || under === DIRT || under === SAND;
        if (soil) {
          const hx = m.pos.x - Math.sin(m.yaw) * 1.6, hz = m.pos.z - Math.cos(m.yaw) * 1.6;
          spawnDrop(hx, m.pos.y + 0.2, hz, snifferDigLoot(Math.random())); // 火把花种子 / 瓶子草荚果各 50%
          burst(hx, m.pos.y + 0.2, hz, 0x8a6a4a);
          sndMobAt('sniffer', m.pos.x, m.pos.y + 1.2, m.pos.z, 0.6);
        }
      }
    }
    if (m.type === 'axolotl') {
      const inWA = mobWaterAt(m.pos.x, m.pos.y + 0.2, m.pos.z);
      m.playDeadCd = Math.max(0, (m.playDeadCd ?? 0) - dt);
      if ((m.playDeadT ?? 0) > 0) {
        m.playDeadT = Math.max(0, (m.playDeadT ?? 0) - dt);
        m.moving = false; m.timer = 1;
        m.health = Math.min(baseHealth('axolotl'), m.health + dt * 0.8); // 官方装死期间再生 I
      } else if (inWA && m.hurtT > 0.25 && m.playDeadCd <= 0 && axolotlPlayDeadRoll(Math.random())) {
        m.playDeadT = W9_AI.axolotlPlayDeadSeconds;
        m.playDeadCd = 20; // 判定冷却：避免每次受击都装死
        burst(m.pos.x, m.pos.y + 0.3, m.pos.z, 0xf0c0d0);
      }
      m.tongueT = (m.tongueT ?? 0) - dt;
      if (m.tongueT <= 0 && inWA && (m.playDeadT ?? 0) <= 0) {
        m.tongueT = 1;
        for (let j = mobs.length - 1; j >= 0; j--) {
          const o = mobs[j];
          if (o === m || o.dying !== undefined) continue;
          if (o.type !== 'cod' && o.type !== 'salmon' && o.type !== 'tropicalfish' && o.type !== 'pufferfish'
            && o.type !== 'squid' && o.type !== 'glow_squid' && o.type !== 'tadpole') continue;
          const d2o = (o.pos.x - m.pos.x) ** 2 + (o.pos.y - m.pos.y) ** 2 + (o.pos.z - m.pos.z) ** 2;
          if (d2o > 4 * 4) continue;
          o.health -= 2;
          o.hurtT = 0.3;
          burst(o.pos.x, o.pos.y + 0.3, o.pos.z, 0xe86a96);
          if (o.health <= 0 && o.dying === undefined) killMob(o);
          break;
        }
      }
    }
    if (m.type === 'frog') {
      m.tongueT = (m.tongueT ?? 0) - dt;
      if (m.tongueT <= 0) {
        m.tongueT = 0.5;
        for (let j = mobs.length - 1; j >= 0; j--) {
          const o = mobs[j];
          if (o === m || o.dying !== undefined) continue;
          // 官方只吃 size=1；项目岩浆怪无自然尺寸分档（仅刷怪蛋/召唤），按「任意岩浆怪」收口
          const small = o.type === 'magma_cube' || (o.type === 'slime' && (o.slimeSize ?? 4) === 1);
          if (!small) continue;
          const d2o = (o.pos.x - m.pos.x) ** 2 + (o.pos.y - m.pos.y) ** 2 + (o.pos.z - m.pos.z) ** 2;
          if (d2o > W9_AI.frogTongueRange * W9_AI.frogTongueRange) continue;
          const px2 = o.pos.x, py2 = o.pos.y, pz2 = o.pos.z;
          disposeMob(o);
          mobs.splice(j, 1);
          // 官方：小型岩浆怪 → 按青蛙变体掉对应蛙明灯；小型史莱姆 → 粘液球
          if (o.type === 'magma_cube') spawnDrop(px2, py2 + 0.3, pz2, froglightOfVariant(m.color ?? 0));
          else spawnDrop(px2, py2 + 0.3, pz2, IT_SLIME_BALL);
          burst(px2, py2 + 0.3, pz2, 0x8ac86a);
          sndMobAt('frog', m.pos.x, m.pos.y + 0.4, m.pos.z, 0.6);
          break;
        }
      }
    }
    if (m.type === 'panda' && (m.color ?? 0) === 1 && !m.baby && m.hurtT > 0.2) {
      // 好斗变体：受击后不逃跑，持续反击（官方 Aggressive panda）
      m.flee = 0; m.panicDir = undefined;
      const pdx = player.pos.x - m.pos.x, pdz = player.pos.z - m.pos.z;
      const pdist = Math.hypot(pdx, pdz);
      if (pdist > 1.8) { m.moving = true; m.yaw = Math.atan2(-pdx, -pdz); m.timer = 1; }
      else {
        m.moving = false; m.timer = 1;
        m.atkCd = Math.max(0, (m.atkCd ?? 0) - dt);
        if (m.atkCd <= 0) { m.atkCd = 1.2; damage(mobMeleeDamage('panda', difficulty), 'causePanda'); }
      }
    }
    // —— 敌对生物 AI（僵尸追击近战 / 骷髅保持距离射箭；白天日光燃烧）——
    // 状态：idle / wander / chase / attack。追击与攻击都要求视线（hasLOS）：
    // 官方僵尸不能穿墙造成伤害，骷髅必须看到目标才射箭。
    if (m.hostile) {
      m.flee = 0; // 敌对生物被打不逃跑，继续追击
      const dist = Math.sqrt(d2p);
      const dxp = player.pos.x - m.pos.x, dzp = player.pos.z - m.pos.z;
      // 日光燃烧：白天 + 头顶天空光满级时周期性掉血并冒烟。
      // 官方日光燃烧名单：僵尸/骷髅/女巫/幻翼；蜘蛛/狼/掠夺者不烧（/w/Spider、/w/Wolf、/w/Pillager）。
      const daylight = dayTime > 1000 && dayTime < 11500;
      // D168 官方 Baby Zombie：幼年僵尸不会在日光下燃烧；D173/D174：戴盔的僵尸/骷髅不烧（官方）
      const burnsInSun = ((m.type === 'zombie' && !m.baby) || m.type === 'skeleton' || m.type === 'stray'
        || m.type === 'husk' || m.type === 'zombie_villager') && !m.helmetTier
        || m.type === 'witch' || m.type === 'phantom';
      // R9-F D267：尸壳/流浪者随基础类型燃烧（官方）；溺尸不燃烧（官方 /w/Drowned，边界近似）
      const raw = getLightRaw(Math.floor(m.pos.x), Math.floor(m.pos.y + 1.5), Math.floor(m.pos.z));
      const burning = burnsInSun && daylight && (raw >> 4) >= 15; // R6-A D163：燃烧态供 AI 找荫共用
      if (burning) {
        m.burnAcc = (m.burnAcc || 0) + dt;
        m.hurtT = 0.25;
        // 燃烧烟雾：约 1 缕/秒（池化粒子，零稳态分配）
        m.smokeT = (m.smokeT ?? 0) - dt;
        if (m.smokeT <= 0) { m.smokeT = 1; emitSmoke(m.pos.x, m.pos.y + 1.35, m.pos.z); }
        if (m.burnAcc > 0.5) {
          m.burnAcc = 0;
          m.health -= 2;
          burst(m.pos.x, m.pos.y + 1.3, m.pos.z, 0xff8a2a);
          if (m.health <= 0 && m.dying === undefined) { m.burned = true; killMob(m); }
        }
        // D163 日光找荫（官方 Zombie/Skeleton seek shade）：燃烧中每 1.2s 扫描 8 格内
        // 天空光 < 15 的最近格（天空 nibble < 15 即有遮蔽）；小僵尸不烧、女巫/幻翼不找荫。
        if (m.type === 'zombie' || m.type === 'skeleton' || m.type === 'stray' || m.type === 'husk') {
          m.shadeT = (m.shadeT ?? 0) - dt;
          if (m.shadeT <= 0) {
            m.shadeT = SHADE_SCAN_INTERVAL;
            const sy = Math.floor(m.pos.y + 1.2);
            const samples: Array<readonly [number, number, number]> = [];
            const bx0 = Math.floor(m.pos.x), bz0 = Math.floor(m.pos.z);
            for (const dd of SHADE_SCAN_DISTANCES) {
              for (let k = 0; k < 8; k++) {
                const ang = k / 8 * Math.PI * 2;
                const dxs = Math.round(Math.cos(ang) * dd), dzs = Math.round(Math.sin(ang) * dd);
                if (dxs === 0 && dzs === 0) continue;
                samples.push([dxs, dzs, getLightRaw(bx0 + dxs, sy, bz0 + dzs) >> 4]);
              }
            }
            const shade = shadeSeek(samples);
            if (!shade) { m.shadeX = undefined; m.shadeZ = undefined; }
            else { m.shadeX = m.pos.x + shade.dx; m.shadeZ = m.pos.z + shade.dz; }
          }
        }
      }
      // 蜘蛛（官方 Spider）：光照等级 ≥ 12 时中立（用有效光照，不再用「白天」布尔），
      // 被打激怒 15s 内恢复敌对。激怒判定用 hurtT（interaction 近战 / 箭矢命中都置 0.35s）。
      if (m.type === 'spider') {
        m.angryT = Math.max(0, (m.angryT ?? 0) - dt);
        if (m.hurtT > 0) m.angryT = 15;
      }
      const spiderPassive = m.type === 'spider' && (m.angryT ?? 0) <= 0
        && spiderNeutralLight(raw >> 4, raw & 15, dayTime);
      // —— 第12波 末影人：注视头部激怒 / 入水·淋雨受伤 / 受击瞬移；未激怒时中立（hunting 条件见下）——
      let endermanAngry = false;
      if (m.type === 'enderman') {
        m.angryT = Math.max(0, (m.angryT ?? 0) - dt);
        m.teleT = Math.max(0, (m.teleT ?? 0) - dt);
        const feet = getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y + 0.2), Math.floor(m.pos.z));
        const rainSky = (raw >> 4) >= 15 && wCur.rain > 0.3;
        if (feet === WATER || rainSky) {
          m.burnAcc = (m.burnAcc ?? 0) + dt;
          if (m.burnAcc >= ENDERMAN_WATER_INTERVAL) {
            m.burnAcc = 0;
            m.health -= ENDERMAN_WATER_DAMAGE;
            m.hurtT = 0.2;
            burst(m.pos.x, m.pos.y + 1.4, m.pos.z, 0x6a4a9a);
            if (m.health <= 0 && m.dying === undefined) { killMob(m); continue; }
            if ((m.teleT ?? 0) <= 0) { m.teleT = 1.5; teleportEnderman(m, m.pos.x, m.pos.z); }
          }
        }
        m.stareT = (m.stareT ?? 0) - dt;
        if (m.stareT <= 0) {
          m.stareT = 0.2; // 注视判定 5Hz 节流
          const look = camDir();
          const hx = m.pos.x - player.pos.x, hy = (m.pos.y + 2.35) - (player.pos.y + 1.62), hz = m.pos.z - player.pos.z;
          const hl = Math.max(0.001, Math.hypot(hx, hy, hz));
          const dot = (look.x * hx + look.y * hy + look.z * hz) / hl;
          const headLos = hasLOS(player.pos.x, player.pos.y + 1.62, player.pos.z, m.pos.x, m.pos.y + 2.35, m.pos.z);
          if (endermanStareHit(dot, dist, headLos) && (m.angryT ?? 0) <= 0) {
            m.angryT = ENDERMAN_ANGRY_SECONDS;
            m.losT = 0; m.seenX = player.pos.x; m.seenZ = player.pos.z;
            teleportEnderman(m, player.pos.x, player.pos.z); // 官方：被注视后瞬移到玩家附近
            playTone(180, 0.4, 'sawtooth', 0.16, 80);
          }
        }
        // 受击瞬移（近战/箭矢都置 hurtT；1.5s 冷却防连续闪烁）
        if (m.hurtT > 0.2 && (m.teleT ?? 0) <= 0) { m.teleT = 1.5; teleportEnderman(m, player.pos.x, player.pos.z); }
        endermanAngry = (m.angryT ?? 0) > 0;
        if (endermanAngry) { m.losT = 0; m.seenX = player.pos.x; m.seenZ = player.pos.z; }
      }
      // 苦力怕逃离猫科（官方 Creeper："Creepers flee from cats and ocelots"，6 格内直接逃）
      const scaredCat = m.type === 'creeper' ? nearestScaryFeline(m.pos.x, m.pos.z, CAT.scareDist) : null;
      const range = m.type === 'zombie' || m.type === 'husk' || m.type === 'drowned' || m.type === 'slime' || m.type === 'guardian' || m.type === 'vindicator'
        || m.type === 'wither_skeleton' || m.type === 'cave_spider' || m.type === 'silverfish' || m.type === 'endermite' || m.type === 'elder_guardian'
        || m.type === 'zombie_villager' ? ZOMBIE.follow
        : m.type === 'ravager' ? RAVAGER.follow
        : m.type === 'ghast' ? GHAST.follow // R77 恶魂：官方 Follow range 64
        : SKELETON.follow; // 近战系索敌随僵尸
      // 视线采样（35 格 ≈ 117 次查表）按 0.1s 节流：8 只敌对生物从每帧 900+ 次
      // 降到每秒约 80 次，视觉上仍跟得上转身与掩体变化。
      m.losTick = (m.losTick ?? 0) - dt;
      // 第6波官方 Glowing：被发光标记的玩家隔墙可见——光照不足以阻断索敌视线（只影响追踪/记忆，
      // 不改变近战命中所需的真实 LOS：meleeHitAllowed 仍吃 los，避免隔墙攻击）。
      const glowingPlayer = effectRemaining('glowing') > 0;
      if (m.losTick <= 0) {
        m.losTick = 0.1;
        m.losCache = !dead && dist <= range + 4
          && hasLOS(m.pos.x, m.pos.y + 1.5, m.pos.z, player.pos.x, player.pos.y + 0.9, player.pos.z);
      }
      const los = m.losCache === true;
      if (glowingPlayer && !dead && dist <= range) { m.seenX = player.pos.x; m.seenZ = player.pos.z; m.losT = 0; }
      if (los) { m.losT = 0; m.seenX = player.pos.x; m.seenZ = player.pos.z; }
      else m.losT += dt;
      const memory = m.type === 'zombie' ? ZOMBIE.memory : 2;
      // D201 官方 Invisibility：隐身玩家的索敌距离降到 1.5 格（穿戴装备缩短效果的边界简化为恒 1.5）
      // 第6波 Glowing：发光暴露行踪（官方 outline 可隔墙看见）——发光优先于隐身缩减。
      const stealthed = !glowingPlayer && effectRemaining('invisibility') > 0 && dist > 1.5;
      const hunting = !stealthed && !spiderPassive && !dead && m.dying === undefined && dist <= range
        && ((glowingPlayer && dist <= range) || los || (m.losT < memory && m.seenX !== undefined))
        && (m.type !== 'enderman' || endermanAngry); // 第12波：末影人未激怒时中立（不索敌）
      if (scaredCat) {
        // 苦力怕见猫：直接逃跑（复用 flee 通道；引信复位——官方被猫吓退的苦力怕不会原地爆炸）
        m.aiState = 'flee';
        m.moving = true;
        m.fuseT = undefined;
        if (!m.detourT) m.yaw = Math.atan2(m.pos.x - scaredCat.pos.x, m.pos.z - scaredCat.pos.z);
      } else if (hunting) {
        const tx = los ? player.pos.x : m.seenX!, tz = los ? player.pos.z : m.seenZ!;
        const tdx = tx - m.pos.x, tdz = tz - m.pos.z;
        if (m.type === 'zombie' || m.type === 'husk' || m.type === 'drowned' || m.type === 'slime' || m.type === 'guardian' || m.type === 'vindicator' || m.type === 'polar_bear'
          || m.type === 'wither_skeleton' || m.type === 'cave_spider' || m.type === 'silverfish' || m.type === 'endermite' || m.type === 'elder_guardian'
          || m.type === 'ravager' || m.type === 'zombie_villager') { // 第18波：劫掠兽/僵尸村民走近战系 REUSED AI（R80：北极熊护崽激怒走近战通路——官方 /w/Polar_Bear 主动攻击） // 第10波：凋灵骷髅/洞穴蜘蛛/蠹虫/末影螨/远古守卫者
          m.aiState = 'chase';
          m.moving = true;
          if (!m.detourT) m.yaw = Math.atan2(-tdx, -tdz); // 面向目标（绕行中保持绕行朝向）
          // D163 燃烧找荫：非贴身时改朝遮荫格走（官方 Zombie seek shade；近战命中保留）
          if (burning && m.shadeX !== undefined && dist > ZOMBIE.reach + 0.5 && !m.detourT) {
            m.yaw = Math.atan2(-(m.shadeX - m.pos.x), -(m.shadeZ! - m.pos.z));
          }
          // R9-I D275 官方 Zombie：困难难度会击破挡路的木门（约 3s；掉落门本体）
          if (difficulty === 3) {
            const bfx = Math.floor(m.pos.x - Math.sin(m.yaw) * 1.1), bfz = Math.floor(m.pos.z - Math.cos(m.yaw) * 1.1);
            const bfy = Math.floor(m.pos.y);
            if (getBlock(bfx, bfy, bfz) === DOOR_WOOD || getBlock(bfx, bfy + 1, bfz) === DOOR_WOOD) {
              m.doorT = (m.doorT ?? 0) + dt;
              if (m.doorT >= 3) {
                m.doorT = 0;
                setBlock(bfx, bfy, bfz, AIR);
                spawnDrop(bfx + 0.5, bfy + 0.4, bfz + 0.5, DOOR_WOOD);
              }
            } else m.doorT = 0;
          }
          m.atkCd = Math.max(0, (m.atkCd || 0) - dt);
          // 近战：必须贴身在命中距离内、有视线、且高度差 < 2 格
          if (meleeHitAllowed(dist, player.pos.y - m.pos.y, los) && m.atkCd <= 0) {
            m.atkCd = ZOMBIE.cooldown;
            m.aiState = 'attack';
            // Day10：近战伤害按官方难度取值（/w/Zombie：简单 2.5 / 普通 3 / 困难 4.5；和平无僵尸）
            // R9-F：尸壳/溺尸与僵尸同表（mobrules MELEE_DAMAGE）
            damage(mobMeleeDamage(m.type === 'zombie' ? 'zombie' : m.type, difficulty) * ((m.slimeSize ?? 4) >= 4 ? 1 : (m.slimeSize ?? 4) === 2 ? 0.5 : 0), 'causeZombie'); // R12-A 史莱姆按档缩放（小体 0 伤）
            // 第5波官方斧禁盾（/w/Shield：16w35a 起 100% 触发）：持斧近战命中 → 盾禁用 5s。
            // 卫道士是本项目唯一固定持斧近战生物（官方 axe-wielding mob 表内；僵尸仅概率装斧、
            // 凋灵骷髅持石剑——项目不做随机武器生成，不纳入，边界见 alignment）。
            if (m.type === 'vindicator') _setShieldDisabledT(5);
            if (m.type === 'husk' && difficulty >= 1) addEffect('hunger', [0, 7, 13, 21][Math.min(3, difficulty)], 0); // R9-F 官方 Husk：命中附加饥饿（7/13/21s 按档）
            // 第10波：凋灵骷髅命中凋零 I 10s（官方 /w/Wither_Skeleton）；洞穴蜘蛛命中剧毒 7s（官方 /w/Cave_Spider）
            if (m.type === 'wither_skeleton') addEffect('wither', 10, 0);
            if (m.type === 'cave_spider') addEffect('poison', 7, 0);
            // 远古守卫者：近身命中附加挖掘疲劳 III 5 分钟（官方 /w/Elder_Guardian 诅咒的命中口径）
            if (m.type === 'elder_guardian') addEffect('mining_fatigue', 300, 2);
            // R10-E D293 官方 Thorns：被近战命中时护甲荆棘反伤（15%×(级+1) 概率反弹 1–4 点；取四件最高级）
            {
              const thorns = armorSlots.reduce((a, sl) => Math.max(a, sl ? enchListLevel(sl.ench, ENCH_THORNS) : 0), 0);
              if (thorns > 0 && Math.random() < 0.15 * (thorns + 1)) {
                m.health -= 1 + Math.floor(Math.random() * 4);
                if (m.health <= 0 && m.dying === undefined) killMob(m);
              }
            }
            const dl = Math.max(0.001, Math.hypot(dxp, dzp));
            const kb = m.type === 'ravager' ? RAVAGER.chargeKb : 4; // 官方劫掠兽冲撞 5 格击退
            player.vel.x += dxp / dl * kb; player.vel.z += dzp / dl * kb; player.vel.y = Math.max(player.vel.y, 3);
            sndMobAt(m.type === 'slime' ? 'slime' : m.type === 'guardian' ? 'guardian' : m.type === 'polar_bear' ? 'wolf' : 'zombie', m.pos.x, m.pos.y + 1, m.pos.z, 0.9); // R12 音色按类型（守卫者=激光下扫；R80 北极熊走兽类音近似）
          }
          // 第10波 远古守卫者（官方 /w/Elder_Guardian）：50 格内玩家持续蒙受挖掘疲劳 III（5 分钟，
          // 效果在期内不重复施加）；8-12 格有视线时周期激光（2.5s / 8 点，直接结算——光束视觉用粒子近似）。
          if (m.type === 'elder_guardian') {
            m.atkCd = Math.max(0, (m.atkCd ?? 0) - dt);
            if (dist <= 50 && effectRemaining('mining_fatigue') < 1) addEffect('mining_fatigue', 300, 2);
            if (los && dist > 3 && dist <= 12 && m.atkCd <= 0) {
              m.atkCd = 2.5;
              damage(8, 'causeZombie');
              burst(player.pos.x, player.pos.y + 1.2, player.pos.z, 0x8ab8a8);
              burst(player.pos.x, player.pos.y + 0.8, player.pos.z, 0x5a8d7a);
              sndMobAt('guardian', m.pos.x, m.pos.y + 1, m.pos.z, 1.1);
            }
          }
        } else if (m.type === 'enderman') {
          // 第12波 末影人（官方 /w/Enderman）：激怒后追击 + 近战 4.5/7/10.5；受击/贴脸瞬移。
          // 未激怒时不进入本分支（hunting 条件已排除）——注视/入水/受击激怒在敌对块前置处理。
          m.aiState = 'chase';
          m.moving = true;
          if (!m.detourT) m.yaw = Math.atan2(-tdx, -tdz);
          m.atkCd = Math.max(0, (m.atkCd || 0) - dt);
          // 官方式「打带跑」：贴身后短瞬移拉开再冲（1.5s 冷却）
          if (dist < 2.6 && (m.teleT ?? 0) <= 0) { m.teleT = 1.5; teleportEnderman(m, player.pos.x, player.pos.z); }
          if (meleeHitAllowed(dist, player.pos.y - m.pos.y, los) && m.atkCd <= 0) {
            m.atkCd = 1.2;
            m.aiState = 'attack';
            damage(mobMeleeDamage('enderman', difficulty), 'causeZombie');
            const dl = Math.max(0.001, Math.hypot(dxp, dzp));
            player.vel.x += dxp / dl * 4; player.vel.z += dzp / dl * 4; player.vel.y = Math.max(player.vel.y, 3);
            sndMobAt('enderman', m.pos.x, m.pos.y + 1.8, m.pos.z, 0.9);
            if ((m.teleT ?? 0) <= 0) { m.teleT = 1.5; teleportEnderman(m, player.pos.x, player.pos.z); }
          }
        } else if (m.type === 'wolf') {
          // 愤怒狼（D68）：僵尸式追击近战（伤害走 mobMeleeDamage('wolf') 难度表）
          m.aiState = 'chase';
          m.moving = true;
          if (!m.detourT) m.yaw = Math.atan2(-tdx, -tdz);
          m.atkCd = Math.max(0, (m.atkCd || 0) - dt);
          if (meleeHitAllowed(dist, player.pos.y - m.pos.y, los) && m.atkCd <= 0) {
            m.atkCd = ZOMBIE.cooldown;
            m.aiState = 'attack';
            damage(mobMeleeDamage('wolf', difficulty), 'causeWolf');
            const dl = Math.max(0.001, Math.hypot(dxp, dzp));
            player.vel.x += dxp / dl * 4; player.vel.z += dzp / dl * 4; player.vel.y = Math.max(player.vel.y, 3);
            sndMobAt('wolf', m.pos.x, m.pos.y + 1, m.pos.z, 0.9);
          }
        } else if (m.type === 'spider') {
          // 蜘蛛（D71）：僵尸式追击近战（爬墙位移在下方移动段处理）
          m.aiState = 'chase';
          m.moving = true;
          if (!m.detourT) m.yaw = Math.atan2(-tdx, -tdz);
          m.atkCd = Math.max(0, (m.atkCd || 0) - dt);
          if (meleeHitAllowed(dist, player.pos.y - m.pos.y, los) && m.atkCd <= 0) {
            m.atkCd = ZOMBIE.cooldown;
            m.aiState = 'attack';
            damage(mobMeleeDamage('spider', difficulty), 'causeSpider');
            const dl = Math.max(0.001, Math.hypot(dxp, dzp));
            player.vel.x += dxp / dl * 3; player.vel.z += dzp / dl * 3; player.vel.y = Math.max(player.vel.y, 2.5);
            sndMobAt('spider', m.pos.x, m.pos.y + 1, m.pos.z, 0.9);
          }
        } else if (m.type === 'phantom') {
          // 幻翼（D72）：飞行 AI——高空盘旋 → 周期性朝玩家俯冲 → 擦过伤害 → 拉起循环。
          // R63 复核：D72 俯冲循环已实现（盘旋→俯冲→擦过→拉起，PHANTOM 纯数值口径），本批仅确认。
          // 位移由状态机直接驱动（不走地面移动/寻路），垂直速度写入 vel.y（重力分支对幻翼跳过）。
          m.moving = false;
          m.atkCd = Math.max(0, (m.atkCd || 0) - dt);
          if (m.diving) {
            m.diveT = (m.diveT ?? 0) - dt;
            m.vel.y = m.diveVY ?? 0;
            const stepX = (m.diveVX ?? 0) * dt, stepZ = (m.diveVZ ?? 0) * dt;
            if (!mobBlockedAt(m, m.pos.x + stepX, m.pos.z)) m.pos.x += stepX;
            if (!mobBlockedAt(m, m.pos.x, m.pos.z + stepZ)) m.pos.z += stepZ;
            m.yaw = Math.atan2(-(m.diveVX ?? 0), -(m.diveVZ ?? 0));
            const pd = Math.hypot(player.pos.x - m.pos.x, player.pos.y + 0.9 - m.pos.y, player.pos.z - m.pos.z);
            if (pd < 1.6 && m.atkCd <= 0) {
              // 擦过伤害（官方 Phantom：简单 2 / 普通 2 / 困难 3）
              m.atkCd = 1.5;
              damage(mobMeleeDamage('phantom', difficulty), 'causePhantom');
              const dl = Math.max(0.001, Math.hypot(player.pos.x - m.pos.x, player.pos.z - m.pos.z));
              player.vel.x += (player.pos.x - m.pos.x) / dl * 3;
              player.vel.z += (player.pos.z - m.pos.z) / dl * 3;
              player.vel.y = Math.max(player.vel.y, 2.5);
              sndMobAt('phantom', m.pos.x, m.pos.y + 0.5, m.pos.z, 0.9);
            }
            if (m.diveT <= 0 || pd < 1.2) {
              m.diving = false; // 拉起，进入盘旋
              m.diveT = PHANTOM.hoverMin + Math.random() * (PHANTOM.hoverMax - PHANTOM.hoverMin);
            }
          } else {
            m.diveT = (m.diveT ?? PHANTOM.hoverMin + Math.random() * (PHANTOM.hoverMax - PHANTOM.hoverMin)) - dt;
            // 盘旋：绕玩家上空 PHANTOM.hoverGap 格、轨道半径 orbitRadius
            m.phase += dt * 0.8;
            const ang = m.phase;
            const ox = player.pos.x + Math.cos(ang) * PHANTOM.orbitRadius;
            const oz = player.pos.z + Math.sin(ang) * PHANTOM.orbitRadius;
            const dx0 = ox - m.pos.x, dz0 = oz - m.pos.z;
            const dl0 = Math.max(0.001, Math.hypot(dx0, dz0));
            m.yaw = Math.atan2(-dx0, -dz0);
            if (dl0 > 0.5) {
              const step = Math.min(dl0, 3.2 * dt);
              const sx = dx0 / dl0 * step, sz = dz0 / dl0 * step;
              if (!mobBlockedAt(m, m.pos.x + sx, m.pos.z)) m.pos.x += sx;
              if (!mobBlockedAt(m, m.pos.x, m.pos.z + sz)) m.pos.z += sz;
            }
            m.vel.y = Math.max(-3, Math.min(3, (player.pos.y + PHANTOM.hoverGap - m.pos.y) * 1.5));
            if (m.diveT <= 0 && dist < 24) {
              // 开始俯冲：锁定玩家当前位置直线冲过（官方俯冲近似）
              const dx3 = player.pos.x - m.pos.x, dy3 = player.pos.y + 0.8 - m.pos.y, dz3 = player.pos.z - m.pos.z;
              const dl3 = Math.max(0.001, Math.hypot(dx3, dy3, dz3));
              m.diving = true;
              m.diveT = PHANTOM.diveSeconds;
              m.diveVX = dx3 / dl3 * PHANTOM.diveSpeed;
              m.diveVY = dy3 / dl3 * PHANTOM.diveSpeed;
              m.diveVZ = dz3 / dl3 * PHANTOM.diveSpeed;
              sndMobAt('phantom', m.pos.x, m.pos.y + 0.5, m.pos.z, 0.7);
            }
          }
        } else if (m.type === 'dragon' && m.home) {
          // R32 末影龙：绕祭坛（home=祭坛中心）盘旋 + 周期冲撞玩家；阶段状态机注入 wonder_r32_dragon
          m.diveT = (m.diveT ?? 0) + dt;
          m.phase += dt * 0.5; // 盘旋角推进
          // R53 末影水晶回血：任一存活水晶（柱顶 ext 848）距龙 <64 → 每秒 +2 HP（官方 Crystal heals；
          // 水晶全碎 → crystalNear=false → 停止）。END 门控：水晶只在末地岛柱顶存在——非末地世界
          // 跳过整段（R32 祭坛召唤的龙回血恒关，且避免 getBlock 对原点远处列的按需生成）。
          if (END_WORLD) {
            let crystalNear = false;
            for (const pl of endObsidianPillars()) {
              if (getBlock(pl.x, pl.topY + 1, pl.z) !== END_CRYSTAL) continue;
              if (Math.hypot(pl.x + 0.5 - m.pos.x, pl.topY + 1.5 - m.pos.y, pl.z + 0.5 - m.pos.z) < DRAGON_REGEN_DIST) { crystalNear = true; break; }
            }
            m.health = dragonRegen(m.health, crystalNear, dt);
          }
          const phase = dragonNextPhase(m.dragonPhase ?? 'orbit', m.diveT, m.health, Math.random());
          if (phase !== m.dragonPhase) { m.dragonPhase = phase; m.diveT = 0; }
          const tgt = dragonSteer({ x: m.pos.x, y: m.pos.y, z: m.pos.z }, { x: m.home.x, y: m.pos.y, z: m.home.z }, phase, m.diveT, m.phase + mobFrameN * 0.016);
          const dx0 = tgt.x - m.pos.x, dy0 = tgt.y - m.pos.y, dz0 = tgt.z - m.pos.z;
          const dl0 = Math.max(0.001, Math.hypot(dx0, dz0));
          m.yaw = Math.atan2(-dx0, -dz0);
          const step = Math.min(dl0, DRAGON_STATS.speed * dt);
          if (!mobBlockedAt(m, m.pos.x + dx0 / dl0 * step, m.pos.z)) m.pos.x += dx0 / dl0 * step;
          if (!mobBlockedAt(m, m.pos.x, m.pos.z + dz0 / dl0 * step)) m.pos.z += dz0 / dl0 * step;
          m.vel.y = Math.max(-4, Math.min(4, (tgt.y - m.pos.y) * 1.5));
          m.moving = true;
          // 冲撞：任一相位下贴脸玩家即结算（伤害走 mobMeleeDamage 难度分档）
          const pd = Math.hypot(player.pos.x - m.pos.x, player.pos.y + 0.9 - m.pos.y, player.pos.z - m.pos.z);
          if (pd < 3.2 && (m.atkCd ?? 0) <= 0) {
            m.atkCd = 2.0;
            damage(mobMeleeDamage('dragon', difficulty), 'causeDragon');
            const dl = Math.max(0.001, Math.hypot(player.pos.x - m.pos.x, player.pos.z - m.pos.z));
            player.vel.x += (player.pos.x - m.pos.x) / dl * 5;
            player.vel.z += (player.pos.z - m.pos.z) / dl * 5;
            player.vel.y = Math.max(player.vel.y, 3.5);
            sndMobAt('phantom', m.pos.x, m.pos.y + 1, m.pos.z, 1.2); // 龙用幻翼音色放大近似
          }
                } else if (m.type === 'wither' && m.home) {
          // R34 凋灵：绕召唤点盘旋 + 周期冲撞；阶段状态机注入 wonder_r34_wither
          m.diveT = (m.diveT ?? 0) + dt;
          m.phase += dt * 0.5;
          const phase = witherNextPhase(m.witherPhase ?? 'orbit', m.diveT, m.health, Math.random());
          if (phase !== m.witherPhase) { m.witherPhase = phase; m.diveT = 0; }
          const tgt = witherSteer({ x: m.pos.x, y: m.pos.y, z: m.pos.z }, { x: m.home.x, y: m.pos.y, z: m.home.z }, phase, m.diveT, m.phase + mobFrameN * 0.016);
          const dx0 = tgt.x - m.pos.x, dz0 = tgt.z - m.pos.z;
          const dl0 = Math.max(0.001, Math.hypot(dx0, dz0));
          m.yaw = Math.atan2(-dx0, -dz0);
          const step = Math.min(dl0, WITHER_STATS.speed * dt);
          if (!mobBlockedAt(m, m.pos.x + dx0 / dl0 * step, m.pos.z)) m.pos.x += dx0 / dl0 * step;
          if (!mobBlockedAt(m, m.pos.x, m.pos.z + dz0 / dl0 * step)) m.pos.z += dz0 / dl0 * step;
          m.vel.y = Math.max(-3, Math.min(3, (tgt.y - m.pos.y) * 1.5));
          m.moving = true;
          const pd2 = Math.hypot(player.pos.x - m.pos.x, player.pos.y + 0.9 - m.pos.y, player.pos.z - m.pos.z);
          if (pd2 < 3.0 && (m.atkCd ?? 0) <= 0) {
            m.atkCd = 2.0;
            damage(mobMeleeDamage('wither', difficulty), 'causeWither');
            addEffect('wither', 10, 1); // R34：凋灵 II 近似（10s amp1）
            const dl = Math.max(0.001, Math.hypot(player.pos.x - m.pos.x, player.pos.z - m.pos.z));
            player.vel.x += (player.pos.x - m.pos.x) / dl * 4;
            player.vel.z += (player.pos.z - m.pos.z) / dl * 4;
            player.vel.y = Math.max(player.vel.y, 3);
            sndMobAt('phantom', m.pos.x, m.pos.y + 1, m.pos.z, 1.1); // 凋灵用幻翼音色近似
          }
} else if (m.type === 'creeper') {
          // 苦力怕：≤3 格停步点燃（1.5s 引信，嘶嘶声 + 闪烁），>7 格复位继续追；引信走完自爆
          if (m.charged && Math.random() < 0.02) burst(m.pos.x, m.pos.y + 1.2, m.pos.z, 0x58a8f0); // D109 充能蓝环示警
          if (los && dist <= CREEPER.igniteDist) {
            if (m.fuseT === undefined) {
              m.fuseT = CREEPER.fuse;
              sndMobAt('creeper', m.pos.x, m.pos.y + 1, m.pos.z, 0.85);
            }
            m.aiState = 'attack';
            m.moving = false;
            if (!m.detourT) m.yaw = Math.atan2(-tdx, -tdz);
            m.fuseT -= dt;
            m.hurtT = ((m.fuseT * 4) % 2) < 1 ? 0.22 : 0; // 引信闪烁（官方膨胀白闪的近似）
            if (m.fuseT <= 0) { explodeCreeper(m); continue; } // updateMobs 是倒序索引循环， splice 安全
          } else {
            if (m.fuseT !== undefined && (!los || dist > CREEPER.cancelDist)) m.fuseT = undefined;
            m.aiState = 'chase';
            m.moving = true;
            if (!m.detourT) m.yaw = Math.atan2(-tdx, -tdz);
          }
        } else if (m.type === 'witch') {
          // 女巫（D36）：8 格内有视线 → 停步投喷溅剧毒（3s 冷却）；更远则接近
          // D111 官方 Witch 战斗饮药：HP < 15 每 8s 喝一瓶治疗（+8 HP，近似官方 Instant Health）
          // R63 复核：投掷药水已实现——D204 官方投掷池（近身伤害/缓慢、远程剧毒/虚弱/缓慢，随机负面
          // 喷溅经 spawnProj('potionSplash') 落地统一结算），本批仅确认，无需重做。
          m.drinkT = (m.drinkT ?? 0) - dt;
          if (m.health < 15 && m.drinkT <= 0) {
            m.drinkT = 8;
            m.health = Math.min(MOB_HEALTH.witch, m.health + 8);
            burst(m.pos.x, m.pos.y + 1.2, m.pos.z, 0xa040c0); // D165 官方 Witch 饮药视觉：紫色药水粒子
            burst(m.pos.x, m.pos.y + 1.5, m.pos.z, 0x60c060); // 治疗绿点
            sndMobAt('witch', m.pos.x, m.pos.y + 1, m.pos.z, 0.5);
          }
          m.shootT = (m.shootT ?? 1.5 + Math.random()) - dt;
          if (los && dist <= WITCH.throwRange) {
            m.aiState = 'attack';
            m.moving = false;
            if (!m.detourT) m.yaw = Math.atan2(-dxp, -dzp);
            if (m.shootT <= 0) {
              m.shootT = WITCH.cooldown;
              const sx = m.pos.x, sy2 = m.pos.y + 1.5, sz = m.pos.z;
              const dx3 = player.pos.x - sx, dy3 = player.pos.y + 0.8 - sy2, dz3 = player.pos.z - sz;
              const dl3 = Math.max(0.001, Math.hypot(dx3, dy3, dz3));
              const sp3 = 14;
              // D204 官方 Witch AI：近身（≤3 格）且玩家 HP ≥ 8 → 伤害 60% / 缓慢 40%；
              // 远程 → 剧毒 50% / 虚弱 30% / 缓慢 20%（官方投掷池的效果集近似）
              const wNear = dist <= 3 && player.health >= 8;
              const wPayload = wNear
                ? (Math.random() < 0.6 ? IT_SPLASH_HARMING : IT_SPLASH_SLOWNESS)
                : (Math.random() < 0.5 ? IT_SPLASH_POISON : Math.random() < 0.6 ? IT_SPLASH_WEAKNESS : IT_SPLASH_SLOWNESS);
              spawnProj('potionSplash', sx + dx3 / dl3 * 0.5, sy2, sz + dz3 / dl3 * 0.5,
                dx3 / dl3 * sp3, dy3 / dl3 * sp3 + 3, dz3 / dl3 * sp3, true, wPayload); // D93：携带物品 id（落地统一按表结算）
              sndMobAt('witch', m.pos.x, m.pos.y + 1, m.pos.z, 0.8);
            }
          } else {
            m.aiState = 'chase';
            m.moving = true;
            if (!m.detourT) m.yaw = Math.atan2(-tdx, -tdz);
          }
        } else if (m.type === 'shulker') {
          // R53 潜影贝（官方 /w/Shulker）：固着不动（官方 attached 壳体）+ 16 格视线内周期弹幕。
          // 弹幕 = shulkerBullet 追踪弹（fx.ts 生成/归航；命中玩家 → 伤害 4 + 漂浮 10s，官方 Levitation）。
          m.aiState = 'attack';
          m.moving = false;
          m.yaw = Math.atan2(-dxp, -dzp);
          m.atkCd = Math.max(0, (m.atkCd || 0) - dt);
          if (dist <= 16 && los && m.atkCd <= 0) {
            m.atkCd = 3.2;
            const sx = m.pos.x, sy2 = m.pos.y + 0.8, sz = m.pos.z;
            const dx3 = player.pos.x - sx, dy3 = player.pos.y + 0.8 - sy2, dz3 = player.pos.z - sz;
            const dl3 = Math.max(0.001, Math.hypot(dx3, dy3, dz3));
            spawnProj('shulkerBullet', sx + dx3 / dl3 * 0.6, sy2, sz + dz3 / dl3 * 0.6,
              dx3 / dl3 * 7, dy3 / dl3 * 7, dz3 / dl3 * 7, true, undefined, 4);
            sndMobAt('phantom', sx, sy2, sz, 0.5); // 弹幕发射音（幻翼音色近似）
          }
        } else if (m.type === 'ghast') {
          // 恶魂（R77，官方 /w/Ghast）：下界飞行——悬停玩家上方 hoverGap 缓动 + 保持远距缓慢漂移，
          // 视线内周期射火球（hostile 弹通路：抛物线近似官方直线弹——lead 抬高补偿同骷髅，边界见契约）。
          // 位移不走地面移动通道：水平 AI 直推（mobBlockedAt 挡墙即停），垂直写 vel.y（重力分支跳过）。
          m.aiState = 'chase';
          m.moving = true;
          const gdl = Math.max(0.001, dist);
          const drift = dist < 12 ? -GHAST.driftSpeed : dist > 26 ? GHAST.driftSpeed : 0; // 近了漂离、远了靠近（官方漂浮节奏近似）
          m.yaw = Math.atan2(-dxp, -dzp);
          if (drift !== 0) {
            const gsx = dxp / gdl * drift * dt, gsz = dzp / gdl * drift * dt;
            if (!mobBlockedAt(m, m.pos.x + gsx, m.pos.z)) m.pos.x += gsx;
            if (!mobBlockedAt(m, m.pos.x, m.pos.z + gsz)) m.pos.z += gsz;
          }
          m.vel.y = Math.max(-2, Math.min(2, (player.pos.y + GHAST.hoverGap - m.pos.y) * 0.8));
          m.atkCd = Math.max(0, (m.atkCd ?? 0) - dt);
          m.shootT = (m.shootT ?? GHAST.cooldown) - dt;
          if (los && dist <= GHAST.shootRange && m.shootT <= 0) {
            m.shootT = GHAST.cooldown;
            const gy = m.pos.y + 1.6;
            const dy3 = player.pos.y + 0.9 - gy;
            const dl3 = Math.max(0.001, Math.hypot(dxp, dy3, dzp));
            // 出膛点自体前偏 2.2 格（4 格大体身位外）；伤害 = GHAST.fireballDmg（官方弹 6）
            // 第10波：fireball 弹型（直线无重力；着地爆炸 + 可被玩家近战/箭矢反弹，见 fx.ts）
            spawnProj('fireball', m.pos.x + dxp / dl3 * 2.2, gy, m.pos.z + dzp / dl3 * 2.2,
              dxp / dl3 * 30, dy3 / dl3 * 30 + dl3 * SKELETON.lead, dzp / dl3 * 30, true, undefined, GHAST.fireballDmg);
            sndMobAt('ghast', m.pos.x, gy, m.pos.z, 0.9); // 音色未入图（audio 不在白名单）→ sndMob 未知类型静默
          }
        } else if (m.type === 'skeleton_horseman') {
          // 第10波 骷髅骑士（官方骷髅马陷阱的复合体近似）：骑马追击 + 16 格内 3s 一箭（骷髅弓表）。
          m.aiState = 'chase';
          m.moving = true;
          if (!m.detourT) m.yaw = Math.atan2(-tdx, -tdz);
          m.shootT = (m.shootT ?? 1.2 + Math.random()) - dt;
          if (canShoot(dist, los) && dist > 3) {
            m.aiState = 'attack';
            m.moving = false;
            m.yaw = Math.atan2(-dxp, -dzp);
            if (m.shootT <= 0) {
              m.shootT = SKELETON.cooldown;
              const sx = m.pos.x, sy = m.pos.y + 2.1, sz = m.pos.z;
              const dx3 = player.pos.x - sx, dy3 = player.pos.y + 1.0 - sy, dz3 = player.pos.z - sz;
              const dl = Math.max(0.001, Math.hypot(dx3, dy3, dz3));
              spawnArrow(sx + dx3 / dl * 0.7, sy, sz + dz3 / dl * 0.7,
                dx3 / dl * 20, dy3 / dl * 20 + dl * SKELETON.lead, dz3 / dl * 20, arrowDamage(difficulty), true);
              sndMobAt('skeleton', sx, sy, sz, 0.9);
            }
          }
        } else if (m.type === 'illusioner') {
          // 第10波 幻术师（官方 /w/Illusioner）：弓 3s + 失明/镜像分身 10s 节拍；无自然生成（刷怪蛋/命令）。
          m.aiState = 'chase';
          m.moving = true;
          if (!m.detourT) m.yaw = Math.atan2(-tdx, -tdz);
          m.castT = (m.castT ?? 4) - dt;
          m.shootT = (m.shootT ?? 1.2 + Math.random()) - dt;
          if (los && dist <= ILLUSIONER.blindRadius && m.castT <= 0) {
            m.castT = ILLUSIONER.blindCooldown;
            addEffect('blindness', ILLUSIONER.blindSeconds, 0);
            for (let k = 0; k < ILLUSIONER.cloneCount; k++) {
              const a = k / ILLUSIONER.cloneCount * Math.PI * 2 + Math.random();
              const clone = spawnMobAt(Math.floor(m.pos.x + Math.cos(a) * 3), Math.floor(m.pos.z + Math.sin(a) * 3), 'illusioner');
              clone.decoy = true;
              clone.health = 1;
              clone.despawnT = ILLUSIONER.cloneLife;
              clone.pos.set(m.pos.x + Math.cos(a) * 3, m.pos.y, m.pos.z + Math.sin(a) * 3);
              clone.group.position.copy(clone.pos);
            }
            burst(m.pos.x, m.pos.y + 1.6, m.pos.z, 0x8a9ae0);
            sndMobAt('witch', m.pos.x, m.pos.y + 1.4, m.pos.z, 0.8);
          }
          if (canShoot(dist, los) && dist > 3) {
            m.aiState = 'attack';
            m.moving = false;
            m.yaw = Math.atan2(-dxp, -dzp);
            if (m.shootT <= 0) {
              m.shootT = ILLUSIONER.cooldown;
              const sx = m.pos.x, sy = m.pos.y + 1.4, sz = m.pos.z;
              const dx3 = player.pos.x - sx, dy3 = player.pos.y + 1.0 - sy, dz3 = player.pos.z - sz;
              const dl = Math.max(0.001, Math.hypot(dx3, dy3, dz3));
              spawnArrow(sx + dx3 / dl * 0.7, sy, sz + dz3 / dl * 0.7,
                dx3 / dl * 20, dy3 / dl * 20 + dl * SKELETON.lead, dz3 / dl * 20, arrowDamage(difficulty), true);
              sndMobAt('skeleton', sx, sy, sz, 0.85);
            }
          }
        } else if (m.type === 'giant' || m.decoy || m.trap) {
          // 第10波：巨人（官方无 AI）/ 幻术师镜像 / 骷髅马陷阱待触发——原地站立
          m.aiState = 'idle';
          m.moving = false;
        } else {
          // 骷髅：有视线且进入 15 格才停下开火
          // 掠夺者（D73）复用同一套弩箭 AI（官方 Pillager：3s 冷却、需视线；箭伤 4–5）
          const pillager = m.type === 'pillager';
          m.shootT = (m.shootT ?? 1.2 + Math.random()) - dt;
          // D163 燃烧找荫（官方 Skeleton seek shade）：燃烧且有遮荫目标时优先躲藏，期间不射击
          if (burning && m.shadeX !== undefined) {
            m.aiState = 'chase';
            m.moving = true;
            m.strafeYaw = undefined;
            if (!m.detourT) m.yaw = Math.atan2(-(m.shadeX - m.pos.x), -(m.shadeZ! - m.pos.z));
          } else if (canShoot(dist, los) && dist > SKELETON.minRange) {
            m.aiState = 'attack';
            m.moving = false;
            m.yaw = Math.atan2(-dxp, -dzp);
            // D164 官方 Skeleton strafe：射击期间垂直于视线横移（1.5–3s 随机换向）；
            // 位移走 movement 的 strafeYaw 通道，模型朝向仍是 m.yaw = 玩家方向
            m.strafeT = (m.strafeT ?? 0) - dt;
            if (m.strafeT <= 0) { m.strafeT = strafeFlipSeconds(); m.strafeDir = Math.random() < 0.5 ? -1 : 1; }
            m.strafeYaw = strafeYaw(Math.atan2(-dxp, -dzp), m.strafeDir ?? 1);
            if (m.shootT <= 0) {
              m.shootT = pillager ? PILLAGER.cooldown : SKELETON.cooldown;
              const sx = m.pos.x, sy = m.pos.y + 1.4, sz = m.pos.z;
              const dx3 = player.pos.x - sx, dy3 = player.pos.y + 1.0 - sy, dz3 = player.pos.z - sz;
              const dl = Math.max(0.001, Math.hypot(dx3, dy3, dz3));
              // 普通难度命中误差 + 重力补偿（官方：每水平 1 格抬高约 0.2 格）
              const spread = (Math.random() - 0.5) * 2 * SKELETON.aimSpread;
              const sp = 20;
              // Day10：箭伤按官方难度区间滚动（/w/Skeleton：简单 2–4 / 普通 3.5–5（项目口径）/ 困难 4–8）
              // 掠夺者弩箭固定 4–5（官方 Pillager 普通难度近似）
              const arrowDmg = pillager ? PILLAGER.arrowMin + Math.random() * (PILLAGER.arrowMax - PILLAGER.arrowMin) : arrowDamage(difficulty);
              // R9-F D267 官方 Stray：射缓速箭（命中按 ITEMS[payload].effects 走既有药水箭通路）
              const strayPayload = m.type === 'stray' ? (difficulty >= 3 ? IT_TIPPED_SLOWNESS_IV : difficulty === 2 ? IT_TIPPED_SLOWNESS_EXT : IT_TIPPED_SLOWNESS) : undefined;
              spawnArrow(sx + dx3 / dl * 0.7, sy, sz + dz3 / dl * 0.7,
                dx3 / dl * sp + spread * sp, dy3 / dl * sp + dl * SKELETON.lead, dz3 / dl * sp - spread * sp, arrowDmg, true, strayPayload ? { payload: strayPayload } : undefined);
              playTone(500, 0.1, 'square', 0.07, 200);
            }
          } else {
            m.aiState = 'chase';
            m.moving = true;
            m.strafeYaw = undefined;
            if (dist < SKELETON.minRange && los) m.yaw = Math.atan2(dxp, dzp); // 掉头后撤
            else if (!m.detourT) m.yaw = Math.atan2(-tdx, -tdz);
          }
        }
      } else if (m.type === 'shulker') {
        m.aiState = 'idle';
        m.moving = false; // R53 潜影贝：脱战同样固着不动（官方 attached）
      } else if (m.type === 'pillager' && m.patrolPath && m.patrolPath.length > 1) {
        // R69 掠夺者巡逻队（官方 Patrol）：未索敌时沿固定环线路线行走（路点依次推进，走完环回起点）。
        // alignment 边界维持——只是巡逻行走、不袭击村庄（与袭击系统的 raider 通道无关）；
        // 索敌（玩家进入 follow 范围）时落回上方 hunting 分支照常战斗。
        m.aiState = 'wander';
        m.moving = true;
        const wp = m.patrolPath[m.patrolI ?? 0]!;
        const wdx = wp.x + 0.5 - m.pos.x, wdz = wp.z + 0.5 - m.pos.z;
        if (Math.hypot(wdx, wdz) < 1.2) m.patrolI = ((m.patrolI ?? 0) + 1) % m.patrolPath.length; // 到点 → 下一个
        if (!m.detourT) m.yaw = Math.atan2(-wdx, -wdz);
      } else if (m.type === 'enderman') {
        // 第12波：末影人空闲——搬方块/放下/低频瞬移 + 常规游走（未激怒时的中立行为）
        endermanIdle(m, dt);
        if (m.timer <= 0) {
          m.aiState = Math.random() < 0.45 ? 'idle' : 'wander';
          if (m.aiState === 'idle') { m.moving = false; m.timer = 1.5 + Math.random() * 2.5; }
          else { m.moving = true; m.yaw = Math.random() * Math.PI * 2; m.timer = 1 + Math.random() * 2.5; }
        }
      } else if (m.timer <= 0) {
        m.aiState = Math.random() < 0.45 ? 'idle' : 'wander';
        if (m.aiState === 'idle') { m.moving = false; m.timer = 1.5 + Math.random() * 2.5; }
        else { m.moving = true; m.yaw = Math.random() * Math.PI * 2; m.timer = 1 + Math.random() * 2.5; }
      }
    } else if (m.type === 'ghast') {
      // 恶魂非索敌（R77）：原地悬停缓动（水平静止——官方无目标时缓慢漂移取静止近似，边界）
      m.aiState = 'idle';
      m.moving = false;
      m.vel.y = Math.max(-2, Math.min(2, (player.pos.y + GHAST.hoverGap - m.pos.y) * 0.8));
    } else if (m.type === 'irongolem') {
      // 铁傀儡（D70）：巡逻 + 主动攻击 16 格内敌对生物；近战 7.5–21.5 + 强击退（官方 Iron Golem）
      applyGolemCracks(m);
      const prey = golemScan(m, dt);
      if (prey) {
        const dxg = prey.pos.x - m.pos.x, dzg = prey.pos.z - m.pos.z;
        const distG = Math.hypot(dxg, dzg, prey.pos.y - m.pos.y);
        m.aiState = 'chase';
        m.moving = true;
        if (!m.detourT) m.yaw = Math.atan2(-dxg, -dzg);
        m.atkCd = Math.max(0, (m.atkCd || 0) - dt);
        if (distG <= 2.2 && Math.abs(prey.pos.y - m.pos.y) < 3 && m.atkCd <= 0) {
          m.atkCd = IRONGOLEM.cooldown;
          m.aiState = 'attack';
          prey.health -= golemAttackDamage(difficulty, Math.random); // 官方 7.5–21.5（按难度缩放）
          prey.hurtT = 0.35;
          const dl = Math.max(0.001, Math.hypot(dxg, dzg));
          prey.kbx = dxg / dl * IRONGOLEM.kb; prey.kbz = dzg / dl * IRONGOLEM.kb; prey.kbT = 0.6; // 官方强击退
          prey.vel.y = Math.max(prey.vel.y, 5);
          sndMobAt('irongolem', m.pos.x, m.pos.y + 2, m.pos.z, 0.9);
          if (prey.health <= 0 && prey.dying === undefined) killMob(prey);
        }
      } else if (m.timer <= 0) {
        m.aiState = Math.random() < 0.45 ? 'idle' : 'wander';
        if (m.aiState === 'idle') { m.moving = false; m.timer = 1.5 + Math.random() * 2.5; }
        else { m.moving = true; m.yaw = Math.random() * Math.PI * 2; m.timer = 1 + Math.random() * 2.5; }
      }
    } else if ((m.type === 'wolf' || m.type === 'cat' || m.type === 'parrot') && m.tame) {
      // 驯服狼/猫（D68/D72）：坐下 = 原地不动；否则跟随主人（狼优先攻击主人指定的目标）
      // D150 官方 Tamed pet：与主人水平距离 >12 格 → 瞬移到主人身旁（坐下/战斗目标锁定除外）
      if (!m.sitting && !m.aggro) {
        const dp2 = Math.hypot(player.pos.x - m.pos.x, player.pos.z - m.pos.z);
        if (dp2 > 12) {
          m.pos.set(player.pos.x + 0.5, player.pos.y + 0.1, player.pos.z + 0.5);
          m.vel.set(0, 0, 0);
          m.path = undefined; m.detourT = undefined;
          burst(m.pos.x, m.pos.y + 0.5, m.pos.z, 0xd8d8e8);
        }
      }
      if (m.aggro && (m.aggro.dying !== undefined || !mobs.includes(m.aggro))) m.aggro = undefined;
      if (m.sitting) {
        m.aiState = 'idle';
        m.moving = false;
        m.yaw = Math.atan2(m.pos.x - player.pos.x, m.pos.z - player.pos.z); // 坐下时面向主人
      } else if (m.type === 'wolf' && m.aggro) {
        const dxa = m.aggro.pos.x - m.pos.x, dza = m.aggro.pos.z - m.pos.z;
        const distA = Math.hypot(dxa, dza, m.aggro.pos.y - m.pos.y);
        m.aiState = 'chase';
        m.moving = true;
        if (!m.detourT) m.yaw = Math.atan2(-dxa, -dza);
        m.atkCd = Math.max(0, (m.atkCd || 0) - dt);
        if (distA <= 1.7 && Math.abs(m.aggro.pos.y - m.pos.y) < 2 && m.atkCd <= 0) {
          m.atkCd = 1; // 官方驯服狼攻击间隔约 1s
          m.aggro.health -= WOLF.tameDamage; // 官方驯服狼近战 4 点
          m.aggro.hurtT = 0.35;
          const dl = Math.max(0.001, Math.hypot(dxa, dza));
          m.aggro.kbx = dxa / dl * 7; m.aggro.kbz = dza / dl * 7; m.aggro.kbT = 0.5;
          sndMobAt('wolf', m.pos.x, m.pos.y + 1, m.pos.z, 0.8);
          if (m.aggro.health <= 0 && m.aggro.dying === undefined) killMob(m.aggro);
        }
      } else {
        const dpd = Math.sqrt(d2p);
        if (dpd > 3.5) {
          m.aiState = 'chase';
          m.moving = true;
          if (!m.detourT) m.yaw = Math.atan2(-(player.pos.x - m.pos.x), -(player.pos.z - m.pos.z));
        } else {
          m.aiState = 'idle';
          m.moving = false;
          if (dpd > 0.6) m.yaw = Math.atan2(m.pos.x - player.pos.x, m.pos.z - player.pos.z);
        }
      }
    } else if (m.type === 'cod' || m.type === 'salmon' || m.type === 'tropicalfish' || m.type === 'pufferfish' || m.type === 'dolphin'
      || m.type === 'axolotl' || m.type === 'tadpole') {
      // 鱼类（D509，官方 /w/Cod 等）：水中巡游（随机转向）+ 受伤逃离；离水扑腾（重力照常，不掉血——窒息边界）
      // R80 海豚（官方 /w/Dolphin）并入同一巡游通路：游速 ×2.2（官方更快的活跃巡游近似）；
      // 海豚的恩惠（官方 Dolphin's Grace）：玩家 6 格内且头在水中 → 授予游泳加速效果
      // （player.ts 游泳速度消费 ×1.75；effectRemaining 门控避免每拍重复 markSaveDirty）。
      const inW = mobWaterAt(m.pos.x, m.pos.y + 0.2, m.pos.z); // R48 nether 无水语义
      const swimSp = m.type === 'dolphin' ? 2.4 : m.type === 'axolotl' ? 1.8 : m.type === 'tadpole' ? 1.5 : 1.1; // R80 海豚游速 // 第9波：美西螈/蝌蚪
      m.timer = (m.timer ?? 0) - dt;
      const axDead = m.type === 'axolotl' && (m.playDeadT ?? 0) > 0;
      if (axDead) { m.moving = false; m.vel.y = 0; }
      else if (m.hurtT > 0.4) { m.yaw = Math.atan2(m.pos.x - player.pos.x, m.pos.z - player.pos.z); m.moving = inW; } // 逃离玩家
      else if (m.timer <= 0) { m.timer = 1.2 + Math.random() * 1.8; m.yaw = Math.random() * Math.PI * 2; m.moving = inW && Math.random() < 0.7; }
      if (inW && !axDead) {
        m.vel.y = 0; // 浮力由 AI 直接控制（无重力分支，见下）
        m.pos.y += Math.sin((dayTime % 3000) * 0.02 + m.pos.z * 2.7) * 0.4 * dt; // 缓慢升降
        const fx2 = -Math.sin(m.yaw) * swimSp * dt, fz2 = -Math.cos(m.yaw) * swimSp * dt;
        if (getBlock(Math.floor(m.pos.x + fx2), Math.floor(m.pos.y), Math.floor(m.pos.z + fz2)) === WATER) { m.pos.x += fx2; m.pos.z += fz2; }
        else m.yaw += 1.8; // 撞墙转向
      }
      if (m.type === 'dolphin' && !NETHER_WORLD && !END_WORLD && player.headInWater) {
        const gpd = Math.hypot(player.pos.x - m.pos.x, player.pos.y - m.pos.y, player.pos.z - m.pos.z);
        if (gpd < 6 && effectRemaining('dolphins_grace') < 1) addEffect('dolphins_grace', 5, 0); // 官方效果名；玩家侧 ×1.75 游速
      }
      m.aiState = 'idle';
      if (m.type === 'pufferfish') {
        // 河豚（D509 官方 Pufferfish）：触碰中毒（7s，官方 Poison 7s 简单档近似）
        const d2p2 = (player.pos.x - m.pos.x) ** 2 + (player.pos.z - m.pos.z) ** 2 + (player.pos.y - m.pos.y) ** 2;
        if (d2p2 <= 2.5) addEffect('poison', 7, 0); // 官方河豚膨胀毒半径近似（接触级）
      }
    } else if (m.type === 'evoker') {
      // 唤魔者（D493，官方 /w/Evoker 2026-11-11 实抓）：施法节拍——尖牙（对玩家落点 0.7s 前摇 →
      // 6 伤，12 格内）与召唤恼鬼（每 3 次施法一次、场上 ≤4 只）交替；本体站桩不移动
      m.aiState = 'idle'; m.moving = false;
      const dx = player.pos.x - m.pos.x, dz = player.pos.z - m.pos.z;
      m.yaw = Math.atan2(-dx, -dz);
      m.castT = (m.castT ?? 3.5) - dt;
      if ((m.fangT ?? 0) > 0) {
        m.fangT = (m.fangT ?? 0) - dt;
        if ((m.fangT ?? 0) <= 0) {
          const fx = m.fangX ?? 0, fz = m.fangZ ?? 0;
          burst(fx, m.pos.y + 0.4, fz, 0xd8d8e8); // 尖牙破土视觉（池化粒子）
          if (Math.hypot(player.pos.x - fx, player.pos.z - fz) <= 2.5
            && Math.abs(player.pos.y - m.pos.y) <= 3) damage(6, 'causeEvoker');
        }
      } else if ((m.castT ?? 0) <= 0) {
        const aliveVex = mobs.reduce((a, o) => a + (o.type === 'vex' && o.dying === undefined ? 1 : 0), 0);
        if ((m.castNext ?? 'fangs') === 'vex' && aliveVex <= 2) {
          for (let k = 0; k < 2; k++) {
            const v = spawnMobAt(Math.floor(m.pos.x + (Math.random() - 0.5) * 4), Math.floor(m.pos.z + (Math.random() - 0.5) * 4), 'vex');
            v.pos.set(m.pos.x + (Math.random() - 0.5) * 4, m.pos.y + 1.5, m.pos.z + (Math.random() - 0.5) * 4);
          }
          burst(m.pos.x, m.pos.y + 1.6, m.pos.z, 0x8a8ab0);
          m.castNext = 'fangs';
        } else {
          // 尖牙：前摇 0.7s（官方 fangs cast 30 ticks 近似），落点 = 玩家当前位置
          m.fangT = 0.7; m.fangX = player.pos.x; m.fangZ = player.pos.z;
          burst(player.pos.x, player.pos.y + 0.1, player.pos.z, 0xd8d8e8);
          m.castNext = (m.castNext ?? 'fangs') === 'fangs' ? 'vex' : 'fangs';
        }
        m.castT = 3.5;
      }
    } else if (m.type === 'vex') {
      // 恼鬼（D497，官方 /w/Vex）：穿墙飞行——AI 直接操纵 pos（无碰撞）；寿命 60s 自毁；铁剑近战
      m.despawnT = (m.despawnT ?? 60) - dt;
      if (m.despawnT <= 0) { killMob(m); }
      else {
        m.aiState = 'chase'; m.moving = false;
        const dx = player.pos.x - m.pos.x, dy = (player.pos.y + 0.9) - m.pos.y, dz = player.pos.z - m.pos.z;
        const dl = Math.max(0.001, Math.hypot(dx, dy, dz));
        if (dl > 1.1) { const sp = 3.4; m.pos.x += dx / dl * sp * dt; m.pos.y += dy / dl * sp * dt; m.pos.z += dz / dl * sp * dt; }
        m.yaw = Math.atan2(-dx, -dz);
        m.vel.x = 0; m.vel.y = 0; m.vel.z = 0;
        m.atkCd = Math.max(0, (m.atkCd ?? 0) - dt);
        if (dl <= 1.5 && (m.atkCd ?? 0) <= 0) { damage(mobMeleeDamage('vex', difficulty), 'causeVex'); m.atkCd = 1; }
      }
    } else if (m.type === 'minecart') {
      // 矿车（D472）：轨道吸附运动（直接操纵 pos；经 globalThis 钩子调用避免 entities→rails 渲染链进入契约桩）
      (globalThis as { __mcMinecartStep?: (m: unknown, dt: number) => void }).__mcMinecartStep?.(m, dt);
      m.aiState = 'idle'; m.moving = false;
    } else if (m.type === 'armorstand') {
      m.aiState = 'idle'; m.moving = false; // 盔甲架：完全静态（R14-A）
    } else if (m.type === 'giant') {
      m.aiState = 'idle'; m.moving = false; // 第10波：巨人官方无 AI（仅站立/受击，不移动不攻击）
    } else if (m.decoy) {
      m.aiState = 'idle'; m.moving = false; // 第10波：幻术师镜像分身（1 HP、10s 消散）
      m.despawnT = (m.despawnT ?? ILLUSIONER.cloneLife) - dt;
      if (m.despawnT <= 0) killMob(m);
    } else if (m.trap) {
      m.aiState = 'idle'; m.moving = false; // 第10波：骷髅马陷阱待触发（不游走）
    } else if (m.type === 'wanderer') {
      // 流浪商人（R14-B + 第18波行为）：40 分钟（2400s）寿命；入夜饮隐身药水、白天饮牛奶解除；
      // 行商羊驼跟随（ownerTrader 运行时引用）。官方 /w/Wandering_Trader 口径。
      m.despawnT = (m.despawnT ?? TRADER_DESPAWN_SECONDS) - dt;
      if (m.despawnT <= 0) killMob(m);
      m.visT = (m.visT ?? TRADER_VISIBILITY_TICK) - dt;
      if (m.visT <= 0) {
        m.visT = TRADER_VISIBILITY_TICK;
        const wantInvis = traderShouldTurnInvisible(dayTime);
        if (wantInvis !== (m.invisible === true)) {
          m.invisible = wantInvis;
          m.group.visible = !wantInvis; // 隐身 = 隐藏模型（官方 Invisibility 效果的项目近似）
          if (wantInvis) spawnParticles(m.pos.x + 0.5, m.pos.y + 1.2, m.pos.z + 0.5, 21, 0.4);
        }
      }
    } else if (m.type === 'bee') {
      // 蜜蜂（R10-G D299 基础游走 + R54 全链深化）：采花 → 回巢 → 蜜_level 递增的状态机；
      // 白天授粉：经过作物 30% 概率推进一阶段（官方 Bee fertilizes plants，坐标化接口
      // pollinateCropAt 经 globalThis 钩子调用——避免 entities→crops→fx→entities 打包环）。
      m.aiState = 'wander';
      m.beeScanT = (m.beeScanT ?? 0) - dt;
      m.beeNestT = (m.beeNestT ?? 8) - dt;
      const beeDay = dayTime > 0 && dayTime < 12000;
      m.pollT = (m.pollT ?? 2) - dt;
      if (beeDay && m.pollT <= 0) {
        m.pollT = 4;
        // 授粉：脚下/身位格是作物 → 30% 推进（官方概率口径）；无作物 → 全局随机一株（R10-G 回退）
        const bx = Math.floor(m.pos.x), bz = Math.floor(m.pos.z), by = Math.floor(m.pos.y);
        const hook = (globalThis as { __mcPollinateCropAt?: (x: number, y: number, z: number) => boolean }).__mcPollinateCropAt;
        const pollHere = (y: number): boolean => !!hook?.(bx, y, bz) && Math.random() < 0.3;
        if (!(pollHere(by) || pollHere(by - 1) || pollHere(by + 1))) {
          (globalThis as { __pollinateOneCrop?: () => boolean }).__pollinateOneCrop?.();
        }
      }
      if (m.beeNestT <= 0) { m.beeNestT = 8; tryNaturalHive(m); } // 24 格无巢 → 就近树干侧惰性筑巢（R53 setBlock 模式）
      const state = m.beeState ?? 'wander';
      if (state === 'wander') {
        m.timer = (m.timer ?? 0) - dt;
        if (m.timer <= 0) { m.timer = 1 + Math.random() * 1.5; m.yaw = Math.random() * Math.PI * 2; m.moving = Math.random() < 0.7; }
        if (m.beeScanT <= 0) {
          m.beeScanT = 2;
          if (!m.beeNectar) {
            const flower = findFlowerNear(m.pos.x, m.pos.y, m.pos.z);
            if (flower) { m.beeState = 'toFlower'; m.beeTarget = flower; m.moving = true; m.homeY = flower.y - 0.4; } // 悬飞基准随目标（保证垂向可达）
          } else {
            const hive = nearestHive(m.pos.x, m.pos.y, m.pos.z, 24);
            if (hive) { m.beeState = 'toHive'; m.beeTarget = hive; m.moving = true; m.homeY = hive.y - 0.4; }
          }
        }
      } else if (state === 'toFlower' && m.beeTarget) {
        // 朝花飞：目标不再是花（被采/破坏）→ 回游走；近身（水平 <0.8）→ 悬停采蜜 1.2s
        if (!isFlower(getBlock(m.beeTarget.x, m.beeTarget.y, m.beeTarget.z))) { m.beeState = 'wander'; m.beeTarget = undefined; }
        else {
          const dx = m.beeTarget.x + 0.5 - m.pos.x, dz = m.beeTarget.z + 0.5 - m.pos.z;
          if (Math.hypot(dx, dz) < 0.8) { m.beeState = 'drink'; m.timer = 1.2; m.moving = false; }
          else { m.yaw = Math.atan2(-dx, -dz); m.moving = true; }
        }
      } else if (state === 'drink') {
        m.timer = (m.timer ?? 0) - dt;
        m.moving = false;
        if (m.timer <= 0) { m.beeNectar = true; m.beeState = 'wander'; m.beeScanT = 0; } // 携蜜 → 扫描回巢
      } else if (state === 'toHive' && m.beeTarget) {
        // 回巢：巢被破坏 → 重新携蜜游走；到巢（水平 <1.4、垂距 <3）→ 蜜_level +1（上限 5）并清携蜜
        if (!isBeehive(getBlock(m.beeTarget.x, m.beeTarget.y, m.beeTarget.z))) { m.beeState = 'wander'; m.beeTarget = undefined; }
        else {
          const dx = m.beeTarget.x + 0.5 - m.pos.x, dz = m.beeTarget.z + 0.5 - m.pos.z, dy = m.beeTarget.y - m.pos.y;
          if (Math.hypot(dx, dz) < 1.4 && Math.abs(dy) < 3) {
            hiveAddHoney(m.beeTarget.x, m.beeTarget.y, m.beeTarget.z);
            m.beeNectar = false; m.beeState = 'wander'; m.beeTarget = undefined; m.beeScanT = 1;
          } else { m.yaw = Math.atan2(-dx, -dz); m.moving = true; }
        }
      } else { m.beeState = 'wander'; m.beeTarget = undefined; }
    } else if (m.type === 'fox' && foxAsleep(dayTime)) {
      m.aiState = 'idle'; m.moving = false; // 官方 Fox：白天蜷睡（站立不动近似；R70 foxAsleep 谓词提取，夜晚照常游走）
    } else if (m.type === 'bat') {
      // R80 蝙蝠（官方 /w/Bat "flies randomly"）：随机游飞——定时换向 + 悬飞（vel.y 由重力分支写入正弦浮动）；
      // 无目标、无索敌（官方 Bat 不会主动接触玩家；不做倒挂睡眠——边界记录）。
      m.aiState = 'wander';
      m.timer = (m.timer ?? 0) - dt;
      if (m.timer <= 0) { m.timer = 0.6 + Math.random() * 1.2; m.yaw = Math.random() * Math.PI * 2; m.moving = Math.random() < 0.85; }
    } else if (m.flee > 0) { m.flee -= dt; m.moving = true; m.aiState = 'flee'; }
    else if (m.baby && m.parent !== undefined && babyFollowYaw(m) !== undefined) {
      // R58 官方 FollowParentGoal：幼崽在 8 格内跟随父母（贴身 2.2 格内停下、超距/父母消失回常规游走）
      m.aiState = 'chase'; m.moving = true;
      if (!m.detourT) m.yaw = babyFollowYaw(m)!;
    }
    else if ((m.loveT ?? 0) > 0 && nearestLovePartner(m) !== undefined) {
      // R58 官方 LoveMode 汇合：求爱期走向 16 格内最近的同类求爱个体（进入 8 格由 tryBreed 配对）；
      // 无同伴时落回常规游走（不冻结）
      const partner = nearestLovePartner(m)!;
      m.aiState = 'chase'; m.moving = true;
      if (!m.detourT) m.yaw = Math.atan2(-(partner.pos.x - m.pos.x), -(partner.pos.z - m.pos.z));
    }
    else if (!m.sitting && !m.ridden && BREED_FOOD[m.type] !== undefined && (m.flee ?? 0) <= 0
      && slots[selIdx] !== null && slots[selIdx] !== undefined && isTemptingItem(m.type, slots[selIdx]!.type)) {
      // R80 官方 TemptGoal：手持对应繁殖食物吸引（成年幼崽均适用；半径 10 格、贴身 2.5 格停步面向玩家）。
      // 顺序在 flee/baby-follow/love 之后——逃跑与求爱汇合优先；蜜蜂蜜蜂走自身采花状态机（上方分支先行）不受此影响。
      const tpd = Math.hypot(player.pos.x - m.pos.x, player.pos.z - m.pos.z);
      if (tpd <= TEMPT_RANGE) {
        m.aiState = 'chase';
        m.moving = temptShouldMove(tpd);
        if (!m.detourT) m.yaw = Math.atan2(-(player.pos.x - m.pos.x), -(player.pos.z - m.pos.z));
      }
    }
    else if (m.timer <= 0) {
      m.aiState = Math.random() < 0.45 ? 'idle' : 'wander';
      if (m.aiState === 'idle') { m.moving = false; m.timer = 1.5 + Math.random() * 2.5; }
      else { m.moving = true; m.yaw = Math.random() * Math.PI * 2; m.timer = 1 + Math.random() * 2.5; }
    }
    // R3 取证冻结（探针专用，缺省关闭）：AI 状态机跑完后还原探针设定的 moving/flee，物理与姿态段按探针状态计算；
    // 正常游戏流程 probeHold 恒 undefined，此分支为 no-op。
    if (m.probeHold) {
      if (m.probeMoving !== undefined) m.moving = m.probeMoving;
      if (m.probeFlee !== undefined) m.flee = m.probeFlee;
    }
    let grounded = false;
    // 水中判定（脚部格）：被动生物上浮、敌对生物下沉（官方近似：动物漂浮，僵尸/骷髅在水底行走）
    const inWaterMob = mobWaterAt(m.pos.x, m.pos.y + 0.1, m.pos.z); // R48 nether 无水语义：下界恒 false
    if (m.type === 'phantom') {
      // 幻翼（D72）：飞行——垂直速度由俯冲/盘旋 AI 直接写入 vel.y，不受重力/浮力影响。
      // 蛛网不困任何生物（mob 物理只判 isSolid，COBWEB 非实心），蜘蛛免疫蛛网因此天然成立。
    } else if (m.type === 'vex' || m.type === 'cod' || m.type === 'salmon' || m.type === 'tropicalfish' || m.type === 'pufferfish'
      || m.type === 'axolotl' || m.type === 'tadpole') {
      // 恼鬼（D497）飞行 / 鱼类（D509）水中浮沉：AI 直接操纵 pos，跳过重力
      m.vel.y = 0;
    } else if (m.type === 'ghast') {
      // 恶魂（R77）：飞行——vel.y 由 AI 段写入（悬停缓动），重力/浮力跳过（幻翼同款）
    } else if (m.type === 'bat') {
      // R80 蝙蝠（官方 /w/Bat）：悬飞——正弦浮动 + 上下飘移，重力跳过（蜜蜂同款）；
      // 垂向碰撞由下方统一判定（vel.y 归零防穿顶）。
      m.vel.y = Math.sin((dayTime % 2400) * 0.012 + m.pos.x * 2.3 + m.pos.z * 1.7) * 1.4;
    } else if (m.type === 'bee') {
      // 蜜蜂（R10-G）：悬飞——围绕生成高度 ±0.5 正弦浮动，不受重力影响
      if (m.homeY === undefined) m.homeY = m.pos.y;
      m.vel.y = (m.homeY + 0.6 + Math.sin((dayTime % 4000) * 0.02 + m.pos.x * 3.1) * 0.5 - m.pos.y) * 2.2;
    } else if (m.type === 'boat') {
      // 船（D39）：水面浮力（官方 Boat 漂浮）；离水正常重力
      const inW3 = mobWaterAt(m.pos.x, m.pos.y + 0.1, m.pos.z); // R48 nether 无水语义
      if (inW3) { m.vel.y += (1.4 - m.vel.y) * Math.min(1, 6 * dt); m.vel.x *= 0.995; m.vel.z *= 0.995; }
      else m.vel.y -= 24 * dt;
    } else if (inWaterMob) {
      // 头没入水中 → 全速上浮；已到水面 → 只维持轻微上浮（避免出水后又被重力拉回的抖动）
      const headWater = getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y + 1.0), Math.floor(m.pos.z)) === WATER;
      // 游泳寻岸（D62）：每 0.8s 重算最近岸边；找到岸就朝岸游（此时敌对生物也上浮，否则维持下沉）
      m.swimT = (m.swimT ?? 0) - dt;
      if (m.swimT <= 0) {
        m.swimT = 0.8;
        m.swimYaw = findShoreYaw(m.pos.x, m.pos.y, m.pos.z);
      }
      if (m.swimYaw !== undefined && !m.path) { m.yaw = m.swimYaw; m.moving = true; }
      const buoy = m.hostile ? (m.swimYaw !== undefined ? 0.9 : -2.5) : headWater ? 1.1 : 0.15;
      m.vel.y += (buoy - m.vel.y) * Math.min(1, 6 * dt);
      m.vel.x *= 0.97; m.vel.z *= 0.97; // 水中阻力
    } else { m.vel.y -= 24 * dt; m.swimYaw = undefined; m.swimT = 0; }
    let ny = m.pos.y + m.vel.y * dt;
    if (isSolid(getBlock(Math.floor(m.pos.x), Math.floor(ny), Math.floor(m.pos.z)))) {
      if (m.vel.y < 0) { ny = Math.floor(ny) + 1; grounded = true; }
      m.vel.y = 0;
    }
    m.pos.y = ny;
    if (m.moving) {
      // R63 官方 Slime 跳跃步态（/w/Slime：无滑行，周期起跳 + 空中推进；数值口径见 mobrules.SLIME）：
      // 落地静置至 hopT 到点 → 按档起跳（垂直速度写入 vel.y），空中由下方 sp 通道按档推进。
      // 边界：闲置（moving=false）不跳——官方无目标时也随机跳，这里仅在追击/游走时跳。
      if (m.type === 'slime') {
        m.hopT = (m.hopT ?? 0) - dt;
        if (grounded && m.hopT <= 0) {
          m.vel.y = SLIME.hopV[slimeHopIndex(m.slimeSize)];
          m.hopT = slimeHopDelay(m.slimeSize);
          sndMobAt('slime', m.pos.x, m.pos.y + 0.5, m.pos.z, 0.15);
        }
      }
      const sp = (m.type === 'slime' ? SLIME.hopSpeed[slimeHopIndex(m.slimeSize)] // R63 跳跃步态：空中按档推进
        : m.type === 'villager' ? 1.0 : m.type === 'ravager' ? 1.9 : m.flee > 0 ? 3.4 : m.hostile ? 1.45 : 1.25)
        * (m.baby && m.type === 'zombie' ? BABY_ZOMBIE.speed : 1) // D168 官方 Baby Zombie：移速明显更快
        * (inWaterMob ? 0.55 : 1)
        * (m.type === 'slime' && grounded ? 0 : 1) // 落地静置（位移只发生在空中）
        * (m.type === 'goat' && m.ramming ? W9_AI.goatRamSpeed : 1) // 第9波：山羊冲撞加速
        * (m.type === 'panda' && (m.color ?? 0) === 2 ? 0.55 : 1); // 第9波：慵懒熊猫移速 0.55×
      // 第18波 行商羊驼：跟随所属流浪商人（>6 格靠近，<3 格停步）
      if (m.type === 'llama' && m.traderLlama && m.ownerTrader && m.ownerTrader.dying === undefined && m.flee <= 0) {
        const ot = m.ownerTrader;
        const dl = Math.hypot(ot.pos.x - m.pos.x, ot.pos.z - m.pos.z);
        if (dl > 6) { if (!m.detourT) m.yaw = Math.atan2(-(ot.pos.x - m.pos.x), -(ot.pos.z - m.pos.z)); m.moving = true; }
        else if (dl < 3) m.moving = false;
      }
      // 村民恋家：离村太远就往回走
      if (m.type === 'villager' && m.home && m.flee <= 0) {
        const dh = Math.hypot(m.pos.x - m.home.x, m.pos.z - m.home.z);
        if (dh > 14 && !m.detourT) m.yaw = Math.atan2(-(m.home.x - m.pos.x), -(m.home.z - m.pos.z));
      }
      // R30 工作站认领：1s 节流扫描 ±6×±3×±6 未占工作站（挂接 wonder_r30_station 纯函数；
      // stationClaims 存工作站坐标 key（占用判定），claimedVillagers 存村民 key（幂等））
      if (m.type === 'villager' && (mobFrameN % 20) === 0 && !claimedVillagers.has(m)) {
        const claim = claimWorkstation(
          { x: Math.floor(m.pos.x), y: Math.floor(m.pos.y), z: Math.floor(m.pos.z) },
          stationClaims, getBlock);
        if (claim) {
          stationClaims.add(`${claim.pos.x},${claim.pos.y},${claim.pos.z}`);
          claimedVillagers.add(m);
          m.prof = claim.prof;              // 第18波：工作站决定职业（POI）
          m.station = { ...claim.pos };
          markSaveDirty();
        }
      }
      // 金块吸引：朝金块走
      if (m.magnet && m.flee <= 0) {
        const dh = Math.hypot(m.magnet.x - m.pos.x, m.magnet.z - m.pos.z);
        if (dh > 1.6 && dh < 26 && !m.detourT) m.yaw = Math.atan2(-(m.magnet.x - m.pos.x), -(m.magnet.z - m.pos.z));
        else m.moving = dh > 1.6;
      }
      // A* 路径跟随：有路径时朝下一个路点走（每到一个点就推进），路径走完或失效则回退
      let moveYaw = m.strafeYaw ?? m.yaw; // D164 骷髅走位：横移方向角优先（无走位时照常）
      if (m.path && m.pathI !== undefined) {
        const node = m.path[m.pathI];
        if (!node) { m.path = undefined; m.pathI = undefined; }
        else {
          const nx0 = node.x + 0.5 - m.pos.x, nz0 = node.z + 0.5 - m.pos.z;
          if (Math.hypot(nx0, nz0) < 0.55) {
            m.pathI++;
            if (m.pathI >= m.path.length) { m.path = undefined; m.pathI = undefined; }
          }
          if (m.path) { moveYaw = Math.atan2(-nx0, -nz0); m.yaw = moveYaw; }
        }
      }
      const dx = -Math.sin(moveYaw) * sp * dt, dz = -Math.cos(moveYaw) * sp * dt;
      // 分轴推进：贴墙时只被挡住的那一轴停下，不会整只卡死
      let stepped = false;
      if (!mobBlockedAt(m, m.pos.x + dx, m.pos.z)) { m.pos.x += dx; stepped = true; }
      if (!mobBlockedAt(m, m.pos.x, m.pos.z + dz)) { m.pos.z += dz; stepped = true; }
      if (!stepped) {
        // 被挡住：先试 A*（只在追击/逃跑时、附近范围内、有冷却），拿到路径就沿路点走
        m.pathT = (m.pathT ?? 0) - dt;
        const wantPath = (m.hostile || m.flee > 0 || m.aggro !== undefined) && m.pathT <= 0;
        if (wantPath && !m.path) {
          m.pathT = 0.6;
          const tx0 = m.hostile && m.seenX !== undefined ? m.seenX : player.pos.x;
          const tz0 = m.hostile && m.seenZ !== undefined ? m.seenZ : player.pos.z;
          if (Math.hypot(tx0 - m.pos.x, tz0 - m.pos.z) <= 24) {
            const canStand = (x: number, y: number, z: number) => isSolid(getBlock(x, y - 1, z))
              && !isSolid(getBlock(x, y, z)) && !isSolid(getBlock(x, y + 1, z));
            const path = findPath(canStand,
              { x: Math.floor(m.pos.x), y: Math.floor(m.pos.y - 0.1), z: Math.floor(m.pos.z) },
              { x: Math.floor(tx0), y: Math.floor(player.pos.y), z: Math.floor(tz0) }, 150);
            if (path && path.length > 1) { m.path = path; m.pathI = 0; m.detourT = undefined; m.detourYaw = undefined; }
          }
        }
        if (m.path) { m.detourT = undefined; m.detourYaw = undefined; }
        // 蜘蛛爬墙（官方 Spider：贴墙攀爬——追击中撞墙且头顶有空间时匀速上爬，不做跳/绕）
        // R77 侦察确认（D71 既有实现，本批不改动）：分轴推进全被挡（stepped=false）+ 追击态 + 头顶
        // 1.2 格非实心 → vel.y = 3 匀速上爬；契约 r77_r78 行为级断言此通道。
        else if ((m.type === 'spider' || m.type === 'cave_spider') && m.aiState === 'chase'
          && !isSolid(getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y + 1.2), Math.floor(m.pos.z)))) m.vel.y = 3;
        // 撞墙：脚下有支撑且头顶有空间就跳一格（下一帧水平推进即可跨过）
        else if (grounded && !isSolid(getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y + 1.2), Math.floor(m.pos.z)))) m.vel.y = 6.4;
        // 跳不过去（2 格以上或头顶被堵）时侧向绕行：按 ±90° / ±45° 顺序找第一个能走通的方向，
        // 沿它走 0.7-1.2s 再回到目标方向。这是「绕墙角」而不是原地的随机转身 ——
        // 追击中的生物因此能绕过 1 格宽的柱子与墙角，不会一直顶着墙。
        else {
          let picked = 0;
          for (const s of DETOUR_ANGLES) {
            const ty = m.yaw + s;
            const tx = -Math.sin(ty) * sp * 0.35, tz = -Math.cos(ty) * sp * 0.35;
            if (!mobBlockedAt(m, m.pos.x + tx, m.pos.z + tz)) { picked = s; break; }
          }
          if (picked !== 0) { m.detourYaw = m.yaw + picked; m.detourT = 0.7 + Math.random() * 0.5; m.yaw = m.detourYaw; }
          else m.yaw += Math.PI * (0.5 + Math.random() * 0.5); // 四面都堵：掉头
        }
      }
      if (m.detourT !== undefined && m.detourT > 0) {
        m.detourT -= dt;
        if (m.detourT <= 0) { m.detourT = undefined; m.detourYaw = undefined; }
        else m.yaw = m.detourYaw ?? m.yaw; // 绕行期间保持绕行朝向（不被追击朝向覆盖）
      }
      // 跑/走分态（R3 步态修复）：常规步行 sp ∈ [1.0,1.9]，逃跑/冲撞 sp ≥ 3.4；
      // 阈值取 2.2（两段之间），高于阈值按奔跑步态：步频 ×1.38、摆幅 0.78；否则行走 4.5 rad/s、摆幅 0.55。
      const runGait = sp >= MOB_RUN_SPEED;
      m.runGait = runGait;
      m.phase += dt * sp * (runGait ? MOB_RUN_FREQ : MOB_WALK_FREQ);
    } else {
      m.runGait = false;
      // 悬停/待机仍缓慢推进相位：翅膀悬停扇翅、尾部待机轻摆；腿/臂摆幅由 gaitAmp=0 归零，不受影响
      m.phase += dt * 1.2;
    }
    if (m.type === 'villager' && m.head) m.head.rotation.x = Math.sin(m.phase * 0.5) * 0.08;
    if (m.type === 'sheep' && m.head) { // R58 低头吃草动画（SheepEatGrass 视觉；每帧覆写，空闲回正）
      const eatT = m.eatAnimT ?? 0;
      m.head.rotation.x = eatT > 0 ? 0.65 * Math.min(1, eatT * 3) : 0;
      if (eatT > 0) m.eatAnimT = eatT - dt;
    }
    // 拴绳（D69）：>8 格拉向锚点、>12 格断绳（先于渲染位置提交，位移直接生效）
    updateLeash(m, dt);
    // 击退位移（衰减）
    if (m.kbT > 0) {
      m.kbT -= dt;
      const kbk = 1 - knockbackResist(m.type); // D167 官方 Knockback Resistance（铁傀儡 1.0 = 完全免疫击退）
      const nx2 = m.pos.x + m.kbx * kbk * dt, nz2 = m.pos.z + m.kbz * kbk * dt;
      if (!mobBlockedAt(m, nx2, m.pos.z)) m.pos.x = nx2;
      if (!mobBlockedAt(m, m.pos.x, nz2)) m.pos.z = nz2;
      m.kbx *= Math.max(0, 1 - 5 * dt); m.kbz *= Math.max(0, 1 - 5 * dt);
    }
    diagBranch(m, 'pose');
    m.group.position.set(m.pos.x, m.pos.y, m.pos.z);
    m.group.rotation.y = m.yaw;
    const gaitAmp = !m.moving ? 0 : (m.runGait ? MOB_RUN_SWING : MOB_WALK_SWING);
    const swing = Math.sin(m.phase) * gaitAmp;
    for (let li = 0; li < m.legs.length; li++) m.legs[li].rotation.x = swing * (li % 2 === 0 ? 1 : -1);
    // 攻击挥臂（R3 修复①）：进入 attack 状态起播 0.32s 下劈；其余帧手臂随步态反向轻摆
    if (m.aiState === 'attack' && (m.atkAnimT ?? 0) <= 0) m.atkAnimT = ATK_ANIM_SECONDS;
    if ((m.atkAnimT ?? 0) > 0) m.atkAnimT = Math.max(0, (m.atkAnimT ?? 0) - dt);
    const atkP = m.atkAnimT !== undefined && m.atkAnimT > 0 ? 1 - m.atkAnimT / ATK_ANIM_SECONDS : 0;
    const atkWave = Math.sin(Math.PI * atkP);
    if (m.arms) {
      const armSwing = swing * 0.6;
      for (let ai = 0; ai < m.arms.length; ai++) {
        const arm = m.arms[ai];
        const side = ai % 2 === 0 ? 1 : -1; // 构建顺序 0=左臂 1=右臂
        arm.rotation.x = side * armSwing;
        if (ai === m.arms.length - 1) arm.rotation.x -= ATK_ARM_LIFT * atkWave; // 右臂下劈抬臂
      }
    }
    // 扇翅（R3 修复②）：振幅随移动状态；蜜蜂高频小振，幻翼/恼鬼/鹦鹉低频大幅
    if (m.wings) {
      const fastFlap = m.type === 'bee';
      const flapAmp = (m.moving ? 0.5 : 0.26) * (fastFlap ? 0.8 : 1);
      const flap = Math.sin(m.phase * (fastFlap ? 3.0 : 1.6)) * flapAmp;
      m.wings[0].rotation.z = -flap;
      if (m.wings[1]) m.wings[1].rotation.z = flap;
    }
    // 水生摆尾/划鳍（R3 修复③）：尾枢轴左右摇摆，身体轻微俯仰
    if (m.tail) {
      m.tail.rotation.y = Math.sin(m.phase * 2.0) * 0.35 * (m.moving ? 1 : 0.45);
      m.group.rotation.x = Math.sin(m.phase * 2.0) * 0.06;
    }
    for (const pm of m.mats) {
      pm.mat.color.copy(pm.base).multiplyScalar(Math.max(0.3, curBright));
      if (m.hurtT > 0) pm.mat.color.lerp(MOB_RED, 0.5);
    }
  }
  separateMobs();
  // 第18波：村民交谈传播八卦（20s 一拍；官方 "villagers share gossip by talking" 的简化）
  gossipShareT -= dt;
  if (gossipShareT <= 0) {
    gossipShareT = 20;
    const talkers: Mob[] = [];
    for (const v of mobs) {
      if (v.type !== 'villager' || v.dying !== undefined || v.baby) continue;
      talkers.push(v);
      if (talkers.length >= 16) break;
    }
    for (let i = 0; i < talkers.length; i++) for (let j = i + 1; j < talkers.length; j++) {
      const a = talkers[i], b = talkers[j];
      if (Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) > 8) continue;
      shareGossip(a.tradeSeed ?? villagerTradeSeed(a), b.tradeSeed ?? villagerTradeSeed(b));
      shareGossip(b.tradeSeed ?? villagerTradeSeed(b), a.tradeSeed ?? villagerTradeSeed(a));
    }
  }
  // 繁殖配对（0.5s 一次）：同类 + 双方求爱 + 距离 8 格内 → 幼崽
  breedTick -= dt;
  if (breedTick <= 0) { breedTick = 0.5; tryBreed(); }
  // 拴绳视觉（D69）：单条持久 LineSegments，按在场拴绳数更新端点（对象池纪律）
  updateLeashVisual();
  // 定期生成：草地上的动物 + 村庄/城堡里的村民
  mobSpawnT -= dt;
  if (mobSpawnT <= 0) {
    mobSpawnT = 2.2;
    // —— 单遍类型计数快照（第0波架构重构）：生成上限判据统一读快照，替代逐规则 mobs.filter
    // （O(规则×实体) → O(实体)；新生物进声明式生成表时按 type 上限取号，不再新增 filter 分支）。
    // 语义注记：同一拍内先生成的生物不再实时抬高后续判据的计数——概率级差异，节拍 2.2s。
    const spawnTypeCounts = new Map<string, number>();
    let spawnHostile = 0, spawnAnimal = 0, spawnWaterFamily = 0;
    for (const sm of mobs) {
      spawnTypeCounts.set(sm.type, (spawnTypeCounts.get(sm.type) ?? 0) + 1);
      if (sm.hostile) spawnHostile++;
      else if (sm.type !== 'villager') spawnAnimal++;
      if (sm.type === 'squid' || sm.type === 'cod' || sm.type === 'salmon' || sm.type === 'pufferfish' || sm.type === 'tropicalfish') spawnWaterFamily++;
    }
    const spawnCount = (type: string): number => spawnTypeCounts.get(type) ?? 0;
    const village = villageNear(player.pos.x, player.pos.z);
    const dv = village ? Math.hypot(player.pos.x - village.x, player.pos.z - village.z) : 1e9;
    // 巨型城堡也住村民
    let home: { x: number; z: number } | null = null;
    if (village && dv < 70) home = { x: village.x, z: village.z };
    else {
      const r0cx = Math.floor(player.pos.x / 320), r0cz = Math.floor(player.pos.z / 320);
      for (let dz = -1; dz <= 1 && !home; dz++) for (let dx = -1; dx <= 1 && !home; dx++) {
        const c = citadelCenter(r0cx + dx, r0cz + dz);
        if (c && Math.hypot(player.pos.x - c.x, player.pos.z - c.z) < 80) home = { x: c.x, z: c.z };
      }
    }
    // 第18波 村庄人口：按村庄房屋数（villageCenter.n）决定上限，逐步补足（官方村庄多村民）；
    // 原实现每村只生成 1 名村民，导致繁殖/铁傀儡/袭击人口语义无法成立。
    const homeVillage = home ? villageNear(home.x, home.z) : null;
    const villagerCap = homeVillage ? villagePopulationCap(homeVillage.n) : 2;
    const naturalVillagerLimit = Math.min(5, villagerCap); // 自然补足到 5（铁傀儡门槛），其余靠玩家喂食繁殖填满房屋上限
    if (home && spawnCount('villager') < naturalVillagerLimit && mobs.length < 26) {
      const a = Math.random() * Math.PI * 2, d2 = 3 + Math.random() * 8;
      const x = home.x + Math.round(Math.cos(a) * d2), z = home.z + Math.round(Math.sin(a) * d2);
      const h = heightAt(x, z);
      if (!isSolid(getBlock(x, h + 1, z)) && !isSolid(getBlock(x, h + 2, z))) {
        spawnMobAt(x, z, 'villager', home);
        // 村庄猫（官方 Cat：村庄生成时附带；简化为随首批村民附带 1–2 只）
        if (Math.random() < 0.7) {
          const n = 1 + (Math.random() < 0.5 ? 1 : 0);
          for (let k = 0; k < n; k++) {
            const ca = Math.random() * Math.PI * 2, cd = 3 + Math.random() * 6;
            const cx = home.x + Math.round(Math.cos(ca) * cd), cz = home.z + Math.round(Math.sin(ca) * cd);
            const ch = heightAt(cx, cz);
            if (!isSolid(getBlock(cx, ch + 1, cz)) && !isSolid(getBlock(cx, ch + 2, cz))) spawnMobAt(cx, cz, 'cat', home);
          }
        }
      }
    }
    // 第18波 村庄敌对（僵尸村民）与铁傀儡：统一由 NATURAL_SPAWN_RULES 表驱动
    // （VILLAGE_SPAWN_RULES 展开为表行；铁傀儡人口/无傀儡门在 village_golem 站点内判定）。
    runNaturalSpawnTable({ home, homeVillage, spawnCount });
    // 村庄猫补充：有村无猫时低概率补 1 只（上限 2，防刷爆）
    if (home && spawnCount('cat') < 2 && mobs.length < NATURAL_MOB_CAP && Math.random() < 0.12) {
      const a = Math.random() * Math.PI * 2, d2 = 3 + Math.random() * 8;
      const x = home.x + Math.round(Math.cos(a) * d2), z = home.z + Math.round(Math.sin(a) * d2);
      const h = heightAt(x, z);
      if (!isSolid(getBlock(x, h + 1, z)) && !isSolid(getBlock(x, h + 2, z))) spawnMobAt(x, z, 'cat', home);
    }
    // R7-D D216 官方 Dungeon 探索：接近地牢中心（水平 20 格内、垂直 12 格内）解锁成就
    {
      const dgn = dungeonNear(player.pos.x, player.pos.z);
      if (dgn && Math.hypot(player.pos.x - dgn.x, player.pos.z - dgn.z) <= 20
        && Math.abs(player.pos.y - (dgn.y ?? 0)) <= 12) achvDungeonFound();
    }
    // R7-C D205 官方 Squid + D509 鱼类：水中被动生物（海面小概率生成；合计上限 6）
    if (gameRules.doMobSpawning && mobs.length < NATURAL_MOB_CAP && Math.random() < 0.18 && spawnWaterFamily < 6) { // BISECT-DISABLED
      const a = Math.random() * Math.PI * 2, d = 18 + Math.random() * 18;
      const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
      if (getBlock(x, SEA, z) === WATER && getBlock(x, SEA - 1, z) === WATER && getBlock(x, SEA + 1, z) === WATER) {
        const pool = ['squid', 'cod', 'salmon', 'pufferfish', 'tropicalfish'];
        const sq = spawnMobAt(x, z, pool[Math.floor(Math.random() * pool.length)]!);
        sq.pos.y = SEA + 0.4;
        sq.group.position.set(sq.pos.x, sq.pos.y, sq.pos.z);
      }
    }
    // R9-F D267 官方 Drowned：水下生成（含白昼——水下无日光直射；上限 4； hostileSpawnAllowed 门禁）
    if (gameRules.doMobSpawning && hostileSpawnAllowed() && mobs.length < NATURAL_MOB_CAP && Math.random() < 0.3 && spawnCount('drowned') < 4) {
      const a = Math.random() * Math.PI * 2, d = 18 + Math.random() * 18;
      const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
      if (getBlock(x, SEA, z) === WATER && getBlock(x, SEA - 1, z) === WATER && getBlock(x, SEA - 2, z) === WATER) {
        const dm = spawnMobAt(x, z, 'drowned');
        if (Math.random() < 0.05) dm.trident = true; // R12-C 官方 Drowned：3.7%（Java 河流）持三叉戟近似 5%
        dm.pos.y = SEA - 0.6; // 水面下悬浮；上浮/寻岸复用既有游泳逻辑
        dm.group.position.set(dm.pos.x, dm.pos.y, dm.pos.z);
      }
    }
    // R13-A 官方 Horse/Donkey：平原白天小群生成（马 5% 1-2 匹 / 驴 3% 单只，各上限 4；官方 horse spawn chunk 群近似）
    const horseBio = overworldBiomeAt(Math.floor(player.pos.x), Math.floor(player.pos.z));
    if (gameRules.doMobSpawning && mobs.length < NATURAL_MOB_CAP && dayTime > 1000 && dayTime < 11000
      && (horseBio === 'plains' || horseBio === 'meadow' || horseBio === 'savanna')) { // 第16波：马/驴扩展至草甸与热带草原
      if (Math.random() < 0.05 && spawnCount('horse') < 4) {
        const a = Math.random() * Math.PI * 2, d = 20 + Math.random() * 14;
        const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
        const h = heightAt(x, z);
        if (h > SEA + 1 && getBlock(x, h, z) === GRASS) {
          spawnMobAt(x, z, 'horse');
          if (Math.random() < 0.5) spawnMobAt(x + 2, z + 1, 'horse');
        }
      } else if (Math.random() < 0.03 && spawnCount('donkey') < 4) {
        const a = Math.random() * Math.PI * 2, d = 20 + Math.random() * 14;
        const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
        const h = heightAt(x, z);
        if (h > SEA + 1 && getBlock(x, h, z) === GRASS) spawnMobAt(x, z, 'donkey');
      }
    }
    if (gameRules.doMobSpawning && mobs.length < NATURAL_MOB_CAP && dayTime > 1000 && dayTime < 11000 && Math.random() < 0.2 && spawnCount('bee') < 3) {
      const a = Math.random() * Math.PI * 2, d = 12 + Math.random() * 14;
      const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
      const h = heightAt(x, z);
      if (h > SEA + 1 && getBlock(x, h, z) === GRASS) {
        const bm = spawnMobAt(x, z, 'bee');
        bm.pos.y = h + 2.2; bm.homeY = h + 2.2;
        bm.group.position.set(bm.pos.x, bm.pos.y, bm.pos.z);
      }
    }
    // R12-A 官方 Slime：slime chunk（种子哈希 10%）地下生成（y<30、上限 3；大小 4/2/1 加权；官方 y<40 近似）
    if (gameRules.doMobSpawning && hostileSpawnAllowed() && mobs.length < NATURAL_MOB_CAP && Math.random() < 0.3 && spawnCount('slime') < 3) {
      const x = Math.floor(player.pos.x) + ((Math.random() * 40) | 0) - 20;
      const z = Math.floor(player.pos.z) + ((Math.random() * 40) | 0) - 20;
      if (hash2(x >> 4, z >> 4, SEED ^ 0x511e) < 0.10) {
        const y = 6 + ((Math.random() * 22) | 0);
        if (getBlock(x, y, z) === 0 && getBlock(x, y + 1, z) === 0 && getBlock(x, y - 1, z) !== 0) {
          const sm = spawnMobAt(x, z, 'slime');
          sm.slimeSize = Math.random() < 0.2 ? 4 : Math.random() < 0.5 ? 2 : 1;
          sm.health = sm.slimeSize === 4 ? 16 : sm.slimeSize === 2 ? 8 : 4;
          sm.pos.y = y + 0.02;
          sm.group.position.set(sm.pos.x, sm.pos.y, sm.pos.z);
          sm.group.scale.setScalar(sm.slimeSize === 4 ? 1 : sm.slimeSize === 2 ? 0.55 : 0.32);
        }
      }
    }
    // R10-C 女巫小屋栖息：玩家在小屋 32 格内时补充生成女巫（上限 2；官方 Witch Hut 内伊999 生成近似）
    if (gameRules.doMobSpawning && hostileSpawnAllowed() && mobs.length < NATURAL_MOB_CAP && Math.random() < 0.25 && spawnCount('witch') < 2) {
      const r0wx = Math.floor(player.pos.x / 128), r0wz = Math.floor(player.pos.z / 128);
      let wc: { x: number; z: number; [k: string]: number } | null = null;
      for (let dz = -1; dz <= 1 && !wc; dz++) for (let dx = -1; dx <= 1 && !wc; dx++) {
        const c = witchHutCenter(r0wx + dx, r0wz + dz);
        if (c && Math.hypot(player.pos.x - c.x, player.pos.z - c.z) < 32) wc = c;
      }
      if (wc) {
        const wx2 = wc.x + ((Math.random() * 5) | 0) - 2, wz2 = wc.z + ((Math.random() * 5) | 0) - 2;
        const wh2 = heightAt(wx2, wz2);
        if (wh2 > SEA + 1 && !isSolid(getBlock(wx2, wh2 + 1, wz2))) spawnMobAt(wx2, wz2, 'witch');
      }
    }
    const animalCount = spawnAnimal;
    if (animalCount < 8 && mobs.length < NATURAL_MOB_CAP && gameRules.doMobSpawning && !NETHER_WORLD) { // R48 世界过滤：下界不用主世界被动兽表
      const a = Math.random() * Math.PI * 2, d = 22 + Math.random() * 16;
      const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
      const h = heightAt(x, z);
      const surf = getBlock(x, h, z);
      const grassy = surf === GRASS || surf === GRASS_SWAMP || surf === GRASS_JUNGLE;
      if (h > SEA + 1 && grassy && !isSolid(getBlock(x, h + 1, z)) && !isSolid(getBlock(x, h + 2, z))) {
        const r = Math.random();
        // D135：兔子加入被动池 10%（D157 官方：兔子不在沼泽生成 → 沼泽回落为鸡）
        const bio2 = biomeAt(x, z);
        const type = r < 0.25 ? 'pig' : r < 0.5 ? 'sheep' : r < 0.72 ? 'cow' : r < 0.9 || bio2 === 'swamp' ? 'chicken' : 'rabbit';
        spawnMobAt(x, z, type);
      }
    }
    // —— R48-D1274 下界生成表（官方 Nether 生成近似）：blaze 30% / hoglin 25% / 僵尸猪灵 30% / 炽足兽 15% ——
    // 每个生成节奏 tick（mobSpawnT，2.2s）做一次确定性尝试：角度/距离/类型全部 hash2 驱动（禁 Math.random）；
    // 敌对两种（blaze/hoglin）受和平难度门禁，每类上限防刷爆；生成后走既有 despawn（>128 格）与难度清场。
    if (NETHER_WORLD && gameRules.doMobSpawning && !dead && mobs.length < NATURAL_MOB_CAP) {
      const k = netherSpawnAttempt++;
      const ang = hash2(k, 0x1e81, SEED ^ 0x6e65) * Math.PI * 2;
      const dist = 20 + hash2(k, 0x1e82, SEED ^ 0x6e65) * 20;
      const x = Math.floor(player.pos.x + Math.cos(ang) * dist), z = Math.floor(player.pos.z + Math.sin(ang) * dist);
      // R78 群系分流：先按落点群系取表，roll < 0.12 直取 strider（岩浆海语义不变），其余归一抽取
      const roll = hash2(k, 0x1e83, SEED ^ 0x6e65);
      const pick = roll < NETHER_STRIDER_WEIGHT ? 'strider'
        : netherBiomeSpawnPick(netherBiomeAt(x, z), (roll - NETHER_STRIDER_WEIGHT) / (1 - NETHER_STRIDER_WEIGHT));
      const hostile = pick === 'blaze' || pick === 'hoglin' || pick === 'ghast' || pick === 'piglin_brute'; // R83 蛮兵敌对；猪灵中立
      const typeCap = pick === 'strider' ? 3 : pick === 'ghast' ? 2 : pick === 'piglin_brute' ? 2 : pick === 'magma_cube' ? 3 : 4;
      if ((!hostile || hostileSpawnAllowed()) && spawnCount(pick) < typeCap) {
        const h = heightAt(x, z);
        if (h > 2 && h < H - 3 && !isSolid(getBlock(x, h + 1, z)) && !isSolid(getBlock(x, h + 2, z))) {
          const gm = spawnMobAt(x, z, pick);
          if (pick === 'ghast') { gm.pos.y = h + 10; gm.group.position.set(gm.pos.x, gm.pos.y, gm.pos.z); } // R77 恶魂空中生成（4×4 大体不落地）
          if (pick === 'magma_cube') { gm.pos.y = h + 1.02; gm.group.position.set(gm.pos.x, gm.pos.y, gm.pos.z); } // R83 下界岩浆怪（大体 2.4 格）
        }
      }
      // R83 堡垒猪灵蛮兵 / 第10波 凋灵骷髅：统一由 NATURAL_SPAWN_RULES 的 bastion/nether 行生成
      //（同一拍共用 netherSpawnAttempt 的 hash2 确定性通道，逐类型 cap 与全局总量门在表内执行）。
    }
    // —— R52-D1432 末地生成：末影人权重 1.0 + 群体 2-3 只/次（角度/距离/落点/群体数全 hash2 确定性）——
    // 落点限定岛面（heightAt > 2 = 非虚空）；总量上限 10（官方 End 末影人高密度语义的防刷爆口径）。
    if (END_WORLD && gameRules.doMobSpawning && !dead && hostileSpawnAllowed()) {
      const k = endSpawnAttempt++;
      const ang = hash2(k, 0xe3e1, SEED ^ 0x6e65) * Math.PI * 2;
      const dist = 20 + hash2(k, 0xe3e2, SEED ^ 0x6e65) * 20;
      const pick = endSpawnPick(hash2(k, 0xe3e3, SEED ^ 0x6e65));
      if (spawnCount(pick) < 10) {
        const x = Math.floor(player.pos.x + Math.cos(ang) * dist), z = Math.floor(player.pos.z + Math.sin(ang) * dist);
        const h = heightAt(x, z);
        if (h > 2 && h < H - 3 && !isSolid(getBlock(x, h + 1, z)) && !isSolid(getBlock(x, h + 2, z))) {
          const n2 = 2 + ((hash2(k, 0xe3e4, SEED ^ 0x6e65) * 2) | 0); // 群体 2-3 只
          for (let i = 0; i < n2; i++) {
            const sx = x + ((hash2(k * 8 + i, 0xe3e5, SEED ^ 0x6e65) * 5) | 0) - 2;
            const sz = z + ((hash2(k * 8 + i, 0xe3e6, SEED ^ 0x6e65) * 5) | 0) - 2;
            const sh = heightAt(sx, sz);
            if (sh > 2 && sh < H - 3 && !isSolid(getBlock(sx, sh + 1, sz)) && !isSolid(getBlock(sx, sh + 2, sz))) spawnMobAt(sx, sz, pick);
          }
        }
      }
    }
    // —— R53 末地会话初始化：黑曜石柱顶水晶（ext 848）运行时放置 + 龙降临 ——
    // 官方 /w/The_End：进入末地即有末影龙 + 柱顶水晶供其回血。u8 数据区无法承载 ext——
    // 水晶由本模块对柱顶惰性 setBlock（Chunk.ext 旁表；chunkEdits 随存档持久，ensureEndExitGate 同模式）。
    // 水晶被打碎不重生（endCrystalsPlaced 一次性标记，官方水晶一次性）；龙每会话降临一次
    //（末地存档槽无祭坛结构——R32 祭坛仪式在自然/奇观世界，末地的龙入口在此收敛，边界记录）。
    if (END_WORLD && !dead && mobClock > 1 && !endCrystalsPlaced) {
      endCrystalsPlaced = true;
      // 第12波：两根柱顶水晶按 Bedrock 版口径加铁栏杆笼（cagedPillarIndices 确定性选取）；
      // 其余四根裸水晶。水晶/栏杆均 ext 旁表，chunkEdits 随存档持久，打碎不重生。
      const caged = new Set(cagedPillarIndices(SEED));
      endObsidianPillars().forEach((pl, idx) => {
        if (pl.topY + 1 >= H || getBlock(pl.x, pl.topY + 1, pl.z) !== AIR) return;
        setBlock(pl.x, pl.topY + 1, pl.z, END_CRYSTAL);
        if (!caged.has(idx)) return;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const bx = pl.x + dx, bz = pl.z + dz;
          // 铁栏杆（IRON_BARS 608）在项目里是薄片非碰撞（历史边界），不能挡弹射物——
          // 铁笼改用 IRON_BLOCK（整格实心）保证「必须先破笼才能打水晶」的官方语义。
          if (getBlock(bx, pl.topY + 1, bz) === AIR) setBlock(bx, pl.topY + 1, bz, IRON_BLOCK);
        }
      });
    }
    if (END_WORLD && !dead && mobClock > 2 && hostileSpawnAllowed() && !endDragonSpawned) {
      endDragonSpawned = true;
      const dm = spawnMobAt(0, 0, 'dragon', { x: 0, z: 0 });
      dm.pos.y = heightAt(0, 0) + 20;
      dm.group.position.set(dm.pos.x, dm.pos.y, dm.pos.z);
      endDragonAlive = true;
    }
    // —— 第12波 紫颂花初始化：主岛 30..100 格确定性撒 12 株（地表无植被列先补紫颂植株，再顶花）。
    // 世界生成的紫颂植物是 u8 TALL_GRASS 承载（无状态、不可追踪）；花为 ext 旁表方块，
    // 由 chorus.ts 的登记制 tick 生长（3s 节拍 + 预算）。玩家/花掉落的紫颂花同样接入该 tick。 ——
    if (END_WORLD && !dead && mobClock > 1.5 && !endChorusSeeded) {
      endChorusSeeded = true;
      for (let k = 0; k < 12; k++) {
        const ang = hash2(k, 0xc401, SEED ^ 0x6e65) * Math.PI * 2;
        const r = 30 + hash2(k, 0xc402, SEED ^ 0x6e65) * 70;
        const x = Math.floor(Math.cos(ang) * r), z = Math.floor(Math.sin(ang) * r);
        const h = heightAt(x, z);
        if (h <= 2 || h + 2 >= H) continue;
        const above = getBlock(x, h + 1, z);
        if (above === AIR) {
          setBlock(x, h + 1, z, CHORUS_PLANT);
          setBlock(x, h + 2, z, CHORUS_FLOWER);
        } else if (above === TALL_GRASS && getBlock(x, h + 2, z) === AIR) {
          setBlock(x, h + 2, z, CHORUS_FLOWER);
        }
      }
    }
    // —— R53 末地城守卫：玩家距任一城址 ≤48 格 → 塔顶补 1 只潜影贝（总量上限 4；hash2 确定性落点）——
    if (END_WORLD && gameRules.doMobSpawning && !dead && hostileSpawnAllowed()
      && spawnCount('shulker') < 4) {
      const kc = citySpawnAttempt++;
      const sites = endCitySites();
      const s = sites[(hash2(kc, 0x53c1, SEED ^ 0x6e65) * sites.length) | 0] ?? sites[0];
      if (s && s.towerTop + 1 < H && Math.hypot(player.pos.x - s.x, player.pos.z - s.z) <= 48) {
        const sm = spawnMobAt(s.x, s.z, 'shulker');
        sm.pos.y = s.towerTop + 1.02; // 塔顶固着（heightAt 只知地形，城内塔顶用布局值覆盖）
        sm.group.position.set(sm.pos.x, sm.pos.y, sm.pos.z);
      }
    }
    // —— D134/R69 掠夺者巡逻队（官方 Pillager Patrol 近似）：全天可生成，每 90-150s 一队 5 只，
    //    距玩家 24-36 格，沿固定环线路线行走（R69 升级：D134 原为 2-3 只散布游走）——
    patrolT -= dt;
    if (patrolT <= 0) {
      patrolT = 90 + hash2(patrolAttempt, 0x6900, SEED ^ 0x69a7) * 60;
      if (gameRules.doMobSpawning && hostileSpawnAllowed() && spawnHostile < 6 && !dead) {
        const k = patrolAttempt++;
        const a2 = hash2(k, 0x6901, SEED ^ 0x69a7) * Math.PI * 2, d2 = 24 + hash2(k, 0x6902, SEED ^ 0x69a7) * 12;
        spawnPatrolSquad(Math.floor(player.pos.x + Math.cos(a2) * d2), Math.floor(player.pos.z + Math.sin(a2) * d2), k);
        // D152 官方 Pillager Outpost：前哨站 128 格内周期补充驻守掠夺者（上限 4，30% 每轮；与 D73 夜间生成互补，白天随巡逻计时）
        const op = locateStructure('outpost', Math.floor(player.pos.x), Math.floor(player.pos.z), 1);
        if (op && Math.random() < 0.3 && spawnCount('pillager') < 4) {
          const ox2 = op[0] + ((Math.random() * 9) | 0) - 4, oz2 = op[1] + ((Math.random() * 9) | 0) - 4;
          const oh2 = heightAt(ox2, oz2);
          if (oh2 > SEA + 1 && !isSolid(getBlock(ox2, oh2 + 1, oz2))) spawnMobAt(ox2, oz2, 'pillager');
        }
      }
    }
    // —— 敌对生物生成：夜晚（或黑暗处）+ 距玩家 20-40 格 + 上限 8 只 + 难度门禁（Day10：和平不生成，官方 /w/Spawn）——
    const daylight = dayTime > 1000 && dayTime < 11500;
    const hostileCount = spawnHostile; // 第0波：读单遍快照
    if (!dead && !daylight && hostileSpawnAllowed() && hostileCount < 8 && mobs.length < NATURAL_MOB_CAP && gameRules.doMobSpawning && !NETHER_WORLD) { // R48 世界过滤：下界夜间不用主世界敌对表
      const a = Math.random() * Math.PI * 2, d = 20 + Math.random() * 20;
      const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
      const h = heightAt(x, z);
      if (h > SEA + 1 && !isSolid(getBlock(x, h + 1, z)) && !isSolid(getBlock(x, h + 2, z)) && getBlock(x, h + 1, z) === 0) {
        const raw = getLightRaw(x, h + 1, z);
        const dark = (raw & 15) < 8 && (!daylight || (raw >> 4) < 8); // 方块光低，且非白天日光直射
        if (dark) {
          // 夜间敌对生成权重（官方各生物权重近似）：僵尸 32% / 骷髅 23% / 苦力怕 15% / 女巫 13% /
          // 蜘蛛 10%（D71）/ 愤怒狼 7%（D68）。幻翼不在这一池（官方要求连续 3 游戏日未睡），见下方独立块。
          const r = Math.random();
          const kind = r < 0.32 ? 'zombie' : r < 0.55 ? 'skeleton' : r < 0.70 ? 'creeper' : r < 0.83 ? 'witch'
            : r < 0.93 ? 'spider' : 'wolf';
          // R9-F D267 官方变体替代：沙面列上僵尸 80% → 尸壳（官方沙漠刷怪表替代——本项目无沙漠群系，
          // 用「脚下是沙子」近似）；雪原骷髅 → 流浪者（官方雪系生物表替代）。
          let spawnKind = kind;
          if (kind === 'zombie' && getBlock(x, h, z) === SAND && Math.random() < 0.8) spawnKind = 'husk';
          else if (kind === 'skeleton' && biomeAt(x, z) === 'snow') spawnKind = 'stray';
          // D168 官方 Baby Zombie：僵尸生成 5% 概率为幼年（更快、不烧日光、不长大）
          const nm = spawnMobAt(x, z, spawnKind, undefined, spawnKind === 'zombie' && Math.random() < BABY_ZOMBIE.chance);
          // D173/D174 官方装备生成（区域难度）：僵尸/骷髅概率戴盔（日光不烧、死亡小概率掉落）
          if (spawnKind === 'zombie' || spawnKind === 'husk' || spawnKind === 'skeleton' || spawnKind === 'stray') {
            const reg = regionalDifficulty(dayCount, dayCount % 8, Math.max(0, SEA - player.pos.y), difficulty);
            const tier = rollHelmetTier(reg, Math.random);
            if (tier > 0) applyHelmet(nm, tier);
          }
        }
      }
    }
    // 第10波 骷髅马陷阱生成：统一由 NATURAL_SPAWN_RULES 的 skeleton_horse 行（weather + tag）
    // 生成；触发后的 4 骑士复合体在 updateMobs 陷阱块走同一 NATURAL_MOB_CAP 总量门。
    // —— 幻翼（官方 Phantom）：连续 3 游戏日（3×24000 tick = 3600s）未睡 + 夜晚 →
    //    玩家上方 20–32 格生成，上限 4 只；睡眠清零计时（config.restT，随存档 rest 持久化）。 ——
    if (!dead && phantomSpawnAllowed(restT, dayTime, hostileSpawnAllowed())) {
      const phCount = spawnCount('phantom');
      if (phCount < 4 && mobs.length < NATURAL_MOB_CAP && Math.random() < 0.3) {
        const n = phCount === 0 && Math.random() < 0.5 ? 2 : 1;
        for (let k = 0; k < n; k++) {
          const a = Math.random() * Math.PI * 2, d = 12 + Math.random() * 12;
          const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
          const y = Math.floor(player.pos.y) + 20 + ((Math.random() * 12) | 0);
          if (y < 2 || y >= H - 2) continue;
          const m = spawnMobAt(x, z, 'phantom');
          m.pos.y = y;
          m.group.position.y = y;
        }
      }
    }
    // —— 掠夺者生成（D73）：夜间 + 前哨站（worldgen.outpostCenter）在玩家 60 格内取最近时，
    // 在玩家 24–48 格处生成 1–2 只（上限 4 只防刷爆；官方 Pillager 前哨站生成的近似）。 ——
    if (!dead && !daylight && hostileSpawnAllowed()) {
      const r0px = Math.floor(player.pos.x / 320), r0pz = Math.floor(player.pos.z / 320);
      let oc: { x: number; z: number } | null = null;
      for (let dz = -1; dz <= 1 && !oc; dz++) for (let dx = -1; dx <= 1 && !oc; dx++) {
        const c = outpostCenter(r0px + dx, r0pz + dz);
        if (c && Math.hypot(player.pos.x - c.x, player.pos.z - c.z) < 60) oc = c;
      }
      const pilCount = spawnCount('pillager');
      if (oc && pilCount < 4 && mobs.length < NATURAL_MOB_CAP && Math.random() < 0.4) {
        const a = Math.random() * Math.PI * 2, d = 24 + Math.random() * 24;
        const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
        const h = heightAt(x, z);
        if (h > SEA + 1 && !isSolid(getBlock(x, h + 1, z)) && !isSolid(getBlock(x, h + 2, z))) {
          spawnMobAt(x, z, 'pillager');
          if (Math.random() < 0.5) {
            const a2 = a + 0.5 + Math.random() * 0.5, d2 = 24 + Math.random() * 24;
            const x2 = Math.floor(player.pos.x + Math.cos(a2) * d2), z2 = Math.floor(player.pos.z + Math.sin(a2) * d2);
            const h2 = heightAt(x2, z2);
            if (h2 > SEA + 1 && !isSolid(getBlock(x2, h2 + 1, z2)) && !isSolid(getBlock(x2, h2 + 2, z2))) spawnMobAt(x2, z2, 'pillager');
          }
        }
      }
    }
  }
}
/* 生物互相分离：同格重叠时按身体半径各退一半，避免一堆怪叠成一个。
   生物上限约 30，O(n²) 只有数百次比较，比建空间索引更划算。 */
function separateMobs() {
  for (let i = 0; i < mobs.length; i++) {
    const a = mobs[i];
    if (a.dying !== undefined) continue;
    for (let j = i + 1; j < mobs.length; j++) {
      const b = mobs[j];
      if (b.dying !== undefined) continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      const minD = (mobBody(a.type).w + mobBody(b.type).w) * 0.5;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minD * minD) continue;
      if (Math.abs(b.pos.y - a.pos.y) > 1.6) continue; // 上下层不算重叠
      const d = Math.sqrt(d2);
      const push = (minD - d) * 0.5;
      const ux = d > 1e-4 ? dx / d : 1, uz = d > 1e-4 ? dz / d : 0;
      const ax = a.pos.x - ux * push, az = a.pos.z - uz * push;
      const bx = b.pos.x + ux * push, bz = b.pos.z + uz * push;
      if (!mobBlockedAt(a, ax, az)) { a.pos.x = ax; a.pos.z = az; }
      if (!mobBlockedAt(b, bx, bz)) { b.pos.x = bx; b.pos.z = bz; }
      a.group.position.set(a.pos.x, a.pos.y, a.pos.z);
      b.group.position.set(b.pos.x, b.pos.y, b.pos.z);
    }
  }
}
export function pickMob(maxDist: number): Mob | null {
  const o = camera.position, d = camDir();
  let best: Mob | null = null, bt = maxDist;
  for (const m of mobs) {
    if (m.dying !== undefined) continue;
    const cx = m.pos.x - o.x, cy = m.pos.y + 0.55 - o.y, cz = m.pos.z - o.z;
    const t = cx * d.x + cy * d.y + cz * d.z;
    if (t < 0.3 || t > bt) continue;
    let blocked = false;
    for (let q = 0.35; q < t - 0.2; q += 0.35) {
      if (isSolid(getBlock(Math.floor(o.x + d.x * q), Math.floor(o.y + d.y * q), Math.floor(o.z + d.z * q)))) { blocked = true; break; }
    }
    if (blocked) continue;
    const px = cx - d.x * t, py = cy - d.y * t, pz = cz - d.z * t;
    if (px * px + py * py + pz * pz < 0.3) { best = m; bt = t; }
  }
  return best;
}

/* —— Day13 村民交易：职业与交易表由「出生锚点 home」推导 ——
 * home 随实体快照持久化（长度 8/9），因此同一村民读档后职业与交易表完全一致，
 * 不需要新增存档字段。没有 home 的村民（理论上不会出现）退化到当前位置取整。 */
export function villagerTradeSeed(m: { tradeSeed?: number; home?: { x: number; z: number } | null; pos: { x: number; z: number } }): number {
  if (m.tradeSeed !== undefined) return m.tradeSeed;
  const hx = m.home ? m.home.x : Math.round(m.pos.x);
  const hz = m.home ? m.home.z : Math.round(m.pos.z);
  return ((hx * 73856093) ^ (hz * 19349663)) >>> 0;
}

/* ============================================================
   R54 蜂巢蜜_level（运行时侧表）+ 蜜蜂采花/筑巢辅助
============================================================ */
/* 官方 /w/Beehive：honey_level 0-5，满 5 可用玻璃瓶采集（interaction.ts）。
 * 蜜位不落方块 ID（号段仅剩 858-860 三格，装不下 6 个蜜位），也不落存档
 * （save.ts 不在本批白名单）——读档后蜜位归零、蜜蜂重新采蜜（边界注明）。 */
const HIVE_HONEY_MAX = 5;
const hiveHoney = new Map<string, number>();
const hiveKey = (x: number, y: number, z: number): string => x + ',' + y + ',' + z;
/** 蜂巢当前蜜_level（0-5）。 */
export function hiveHoneyLevel(x: number, y: number, z: number): number {
  return Math.min(HIVE_HONEY_MAX, hiveHoney.get(hiveKey(x, y, z)) ?? 0);
}
/** 蜜蜂回巢 +1 蜜位（上限 5；官方每次回巢 honey_level +1）。 */
export function hiveAddHoney(x: number, y: number, z: number, n = 1): void {
  const k = hiveKey(x, y, z);
  hiveHoney.set(k, Math.min(HIVE_HONEY_MAX, (hiveHoney.get(k) ?? 0) + n));
}
/** 玻璃瓶采集：蜜_level = 5 → 清零并返回 true（蜜蜂重新采蜜，官方一致）；未满 → false。 */
export function harvestHiveHoney(x: number, y: number, z: number): boolean {
  const k = hiveKey(x, y, z);
  if ((hiveHoney.get(k) ?? 0) < HIVE_HONEY_MAX) return false;
  hiveHoney.delete(k);
  return true;
}
/** 蜂巢专用索引（redstone_ext.syncSweep 经 __mcNoteHive 钩子登记）：
 *  nearestHive 只遍历蜂巢格，不再线性扫全部 ext 登记（上限 32768）。 */
const hiveCells = new Set<string>();
export function noteHiveCell(x: number, y: number, z: number): void { hiveCells.add(hiveKey(x, y, z)); }
(globalThis as Record<string, unknown>).__mcNoteHive = noteHiveCell;
/** 最近的蜂巢格（蜂巢索引：O(蜂巢数)，不再随 ext 总数线性增长）。 */
function nearestHive(x: number, y: number, z: number, maxR: number): { x: number; y: number; z: number } | undefined {
  let best: { x: number; y: number; z: number } | undefined;
  let bd = maxR * maxR;
  for (const cellKey of hiveCells) {
    // 登记表已无该格（被破坏/区块卸载）→ 摘除索引
    if (extCells.get(cellKey) === undefined) { hiveCells.delete(cellKey); continue; }
    const [wx, wy, wz] = cellKey.split(',').map(Number);
    const d = (wx - x) * (wx - x) + (wy - y) * (wy - y) + (wz - z) * (wz - z);
    if (d < bd) { bd = d; best = { x: wx, y: wy, z: wz }; }
  }
  return best;
}
/** 蜜蜂采花目标（官方 Beeflower：蒲公英/虞美人/染料花；扫描半径 6、垂向 -2..+2，确定性顺序）。 */
const FLOWER_IDS: ReadonlySet<number> = new Set([DANDELION, POPPY, ALLIUM, CORNFLOWER, AZURE_BLUET, OXEYE_DAISY]);
const isFlower = (t: number): boolean => FLOWER_IDS.has(t);
function findFlowerNear(x: number, y: number, z: number): { x: number; y: number; z: number } | undefined {
  const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
  for (let dy = -2; dy <= 2; dy++) for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) {
    if (isFlower(getBlock(bx + dx, by + dy, bz + dz))) return { x: bx + dx, y: by + dy, z: bz + dz };
  }
  return undefined;
}
/** 自然筑巢（官方 Beehive 生成于树的近似；世界生成文件不在白名单——运行时 setBlock，
 *  参照 R53 末影水晶惰性放置模式）：24 格内无巢且附近 6 格有原木 → 原木侧邻空气格落巢。
 *  确定性扫描（无 Math.random），8s 一次节流；下界/末地无树无蜂巢生态，跳过。 */
function tryNaturalHive(m: Mob): void {
  if (NETHER_WORLD || END_WORLD) return;
  const bx = Math.floor(m.pos.x), by = Math.floor(m.pos.y), bz = Math.floor(m.pos.z);
  if (nearestHive(bx, by, bz, 24)) return;
  for (let dy = -2; dy <= 2; dy++) for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) {
    if (getBlock(bx + dx, by + dy, bz + dz) !== LOG) continue;
    for (const [nx, nz] of [[bx + dx + 1, bz + dz], [bx + dx - 1, bz + dz], [bx + dx, bz + dz + 1], [bx + dx, bz + dz - 1]] as const) {
      if (getBlock(nx, by + dy, nz) === AIR && by + dy > 0) {
        setBlock(nx, by + dy, nz, BEEHIVE);
        return;
      }
    }
  }
}

/* ============================================================
   R55 盔甲架姿势（张臂 0 / 垂臂 1 / 敬礼 2）
============================================================ */
/* mob_models.ts 不在本批白名单——在 entities 侧对池化模型组懒挂双臂 pivot：
 * 姿势 0 沿用原横臂盒（mob_models armorstand 第 3 盒，宽 0.62 识别）；姿势 1/2 隐藏横臂、
 * 显示双臂 pivot 并按角度切换。pivot 随模型组进池，spawnMobAt 重置回默认（张臂）。 */
const standArmMat = new THREE.MeshBasicMaterial({ color: 0xc8b898 }); // 同 mob_models 盔甲架木色
interface StandParts { bar: THREE.Mesh; armL: THREE.Group; armR: THREE.Group }
const standParts = new WeakMap<THREE.Object3D, StandParts>();
function armorStandParts(m: Mob): StandParts | undefined {
  const cached = standParts.get(m.group);
  if (cached) return cached;
  let bar: THREE.Mesh | undefined;
  for (const ch of m.group.children) {
    const mesh = ch as THREE.Mesh;
    const prm = (mesh.geometry as THREE.BoxGeometry | undefined)?.parameters as { width?: number } | undefined;
    if (prm?.width !== undefined && Math.abs(prm.width - 0.62) < 0.01) { bar = mesh; break; }
  }
  if (!bar) return undefined;
  const mkArm = (side: number): THREE.Group => {
    const piv = new THREE.Group();
    piv.position.set(side * 0.26, 0.92, 0); // 肩位：横臂两端内侧
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.1), standArmMat);
    arm.position.y = -0.25; // 臂盒垂在 pivot 下方（rotation.z = 0 即垂臂姿态）
    piv.add(arm);
    m.group.add(piv);
    return piv;
  };
  const parts: StandParts = { bar, armL: mkArm(-1), armR: mkArm(1) };
  standParts.set(m.group, parts);
  return parts;
}
/** 右键盔甲架循环姿势（interaction.ts 调用）：臂角度切换——垂臂双臂贴身、敬礼右臂上举至头侧。 */
export function applyArmorStandPose(m: Mob): void {
  const parts = armorStandParts(m);
  if (!parts) return;
  const pose = ((m.pose ?? 0) % 3 + 3) % 3;
  parts.bar.visible = pose === 0;      // 张臂：原横臂盒
  parts.armL.visible = pose !== 0;
  parts.armR.visible = pose !== 0;
  if (pose === 1) {                    // 垂臂：双臂贴身下垂（微外张）
    parts.armL.rotation.z = 0.12;
    parts.armR.rotation.z = -0.12;
  } else if (pose === 2) {             // 敬礼：右臂上举至头部侧，左臂垂下
    parts.armL.rotation.z = 0.12;
    parts.armR.rotation.z = -2.6;
  } else {                             // 张臂：双臂复位（隐藏态角度归零，避免池化残留）
    parts.armL.rotation.z = 0;
    parts.armR.rotation.z = 0;
  }
}
