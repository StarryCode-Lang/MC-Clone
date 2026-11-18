/* 我的世界 — 网页版
 * 角色模型与生物（Steve / 猪羊牛鸡 / 村民）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { H, SEA, SEED, NETHER_WORLD, END_WORLD, curBright, dead, dayCount, dayTime, restT, _setRestT } from './config';
import { hash2 } from './noise';
import { gameRules } from './config';
import { weather, wCur } from './weather';
import { IT_TRIDENT, DIRT, GOLD_BLOCK, GRASS, GRASS_JUNGLE, GRASS_SWAMP, IRON_BLOCK, IT_EGG, IT_EMERALD, IT_LEAD, IT_SPLASH_POISON, IT_SPLASH_WEAKNESS, IT_SPLASH_HARMING, IT_SPLASH_SLOWNESS, IT_TIPPED_SLOWNESS, IT_TIPPED_SLOWNESS_EXT, IT_TIPPED_SLOWNESS_IV, ITEMS, AIR, DOOR_WOOD, PUMPKIN, WATER, LAVA, BLOCKS, SNOW_LAYER, SNOW, SAND , IT_PEARL, IT_DRAGON_EGG, IT_NETHER_STAR, IT_COD, IT_INK_SAC, IT_BONE, IT_COAL, IT_BLAZE_POWDER, IT_GOLD_NUGGET, IT_FLESH, IT_STRING, IT_ELYTRA, END_CRYSTAL,
  BEEHIVE, isBeehive, LOG, DANDELION, POPPY, ALLIUM, CORNFLOWER, AZURE_BLUET, OXEYE_DAISY } from './blocks'; // R54 蜂巢/采花
import { biomeAt, citadelCenter, dungeonNear, heightAt, monumentCenter, outpostCenter, villageNear, witchHutCenter, locateStructure, endCitySites, endObsidianPillars, netherBiomeAt, type NetherBiome } from './worldgen';
import { chunks, getBlock, setBlock } from './world';
import { claimWorkstation } from './wonder_r30_station';
import { DRAGON_STATS, DRAGON_REGEN_DIST, dragonNextPhase, dragonRegen, dragonSteer } from './wonder_r32_dragon';
import { WITHER_STATS, witherNextPhase, witherSteer } from './wonder_r34_wither';

// R30 工作站认领状态（模块级；stationClaims 存工作站坐标 key，claimedVillagers 存已认领村民）
const stationClaims = new Set<string>();
const claimedVillagers = new Set<unknown>();
let mobFrameN = 0;
import { getLightRaw } from './lighting';
import { camera, scene } from './render';
import { burst, emitSmoke, spawnArrow, spawnDrop, spawnProj } from './fx';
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
  PATROL_SQUAD_SIZE, patrolWaypoints, type PatrolWaypoint, foxAsleep, FOX_CARRY_CHANCE, foxCarryPick, GHAST } from './mobrules';
import { mobBody as mobBodyBase } from './mobrules';
/** R53 潜影贝碰撞体旁表（mobrules.MOB_BODY 无条目——默认 0.6×1.2 与官方 1×1 壳体不符；
 *  mobrules 不在本批白名单，entities 侧包一层旁查，调用方语义不变）。 */
const MOB_BODY_OVERRIDE: Record<string, { w: number; h: number }> = { shulker: { w: 1, h: 1 } };
function mobBody(type: string) { return MOB_BODY_OVERRIDE[type] ?? mobBodyBase(type); }
import { acquireMobModel, releaseMobModel, applyShearedLook, applyCatVariant, applyHelmet, applyWolfVariant, applyFoxCarry, modelPoolStats, sheepWoolHex } from './mob_models';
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
  trident?: boolean;            // R12-C D349 溺尸持三叉戟（5% 生成；死亡 8.5%+抢夺掉落；无视觉与投掷 AI——边界）
  detourYaw?: number;           // 绕障方向
  path?: Vec3i[];               // A* 路径（被挡时计算，走到尽头或超时清空）
  pathI?: number;               // 当前路径点索引
  tradeSeed?: number;           // 村民：职业与交易表的确定性种子（由出生锚点 home 推导，随存档一致）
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
  collar?: THREE.Mesh;          // 狼：红色项圈小盒（驯服时显示；模型池复位为隐藏）
  collarColor?: number;         // R41 狼项圈染色（undefined = 默认红；官方染料右键换色）
  leashed?: boolean;            // 拴绳：被拴住（拴在玩家手上或拴绳桩上）
  leashKnot?: { x: number; y: number; z: number }; // 拴绳桩坐标（undefined = 拴在玩家手上）
  angryT?: number;              // 蜘蛛：被激怒后的剩余敌对秒数（白天中立，被打后 15s 内继续敌对）
  aggro?: Mob;                  // 驯服狼/铁傀儡：当前攻击目标（目标死亡即清除）
  diving?: boolean;             // 幻翼：俯冲中（true = 直线俯冲；false = 高空盘旋）
  dragonPhase?: 'orbit' | 'charge' | 'rest'; // R32 末影龙阶段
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
}
export const mobs: Mob[] = [];
let mobSpawnT = 2;
let netherSpawnAttempt = 0; // R48-D1274 下界生成尝试序号（hash2 确定性决策的熵源，无 Math.random）
let breedTick = 0;
let patrolT = 60; // D134 掠夺者巡逻队计时（秒）
let patrolAttempt = 0; // R69 巡逻队生成序号（hash2 熵源，禁 Math.random）
/** 各类生物的成年生命值（幼崽为其一半，官方幼崽血量减半）。
 *  D68–73 新增：狼 野生 8（驯服 20，见 applyTameWolf）、猫 10、蜘蛛 16、幻翼 20、
 *  掠夺者 24、铁傀儡 100（官方各页信息框）。 */
const MOB_HEALTH: Record<string, number> = { villager: 12, cow: 10, chicken: 4, zombie: 12, skeleton: 8, creeper: 20, witch: 26, snowgolem: 4, boat: 4,
  wolf: 8, cat: 10, spider: 16, phantom: 20, pillager: 24, irongolem: 100, rabbit: 3, squid: 10, // R7-C 官方 Squid 10 HP
  husk: 12, stray: 8, drowned: 12, guardian: 18, fox: 10, bee: 10, slime: 16, horse: 16, donkey: 14, vindicator: 24, polarbear: 18, armorstand: 10, wanderer: 12, evoker: 35, vex: 14, cod: 3, salmon: 3, pufferfish: 3, tropicalfish: 3, dragon: 200, wither: 300,
  polar_bear: 30, sea_turtle: 30, glow_squid: 10, magma_cube: 16, bat: 6, skeleton_horse: 15,
  wither_skeleton: 20, blaze: 20, strider: 20, llama: 20, hoglin: 40, zombified_piglin: 20, enderman: 40, shulker: 30, ghast: 10 }; // R39-F 生物族（wonder_r39_fam_creatures.CREATURE_MOB_HEALTH） // R32 末影龙 HP 200（官方） // D493/D497 唤魔者 35/恼鬼 14（官方）；D509 鱼类 3 HP（官方） // R14 盔甲架（官方 20×0.5）/流浪商人（20×0.6） // R13-A 马/驴（官方 15-30 区间 → 项目口径） // R9-F D267 变体与基础同血（项目口径：僵尸 12 / 骷髅 8；官方均为 20——边界）；R10-B Guardian 18（官方 30×0.6 项目口径） // R52 末影人 40（官方 /w/Enderman 信息框） // R53 潜影贝 30（官方 /w/Shulker 信息框） // R77 恶魂 10（官方 /w/Ghast 信息框）
function baseHealth(type: string) { return MOB_HEALTH[type] ?? 8; }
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
  crimson_forest: [['hoglin', 1]],
  warped_forest: [['zombified_piglin', 1]],
  soul_sand_valley: [['ghast', 1]],
  basalt_deltas: [['blaze', 1]],
  nether_wasteland: [['blaze', 0.36], ['zombified_piglin', 0.37], ['ghast', 0.27]],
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
      || type === 'enderman' || type === 'shulker' || type === 'ghast', // R52：末影人走敌对 AI（官方为「注视触发」中立——简化为主动敌对，边界） // R53：潜影贝敌对（官方 lying-in-wait 主动射击玩家近似） // R77：恶魂敌对（官方 /w/Ghast 主动攻击）
    group: model.group, head: model.head, woolMesh: model.woolMesh, woolMat: model.woolMat, collar: model.collar, helmetMesh: model.helmetMesh, carryMesh: model.carryMesh, aiState: 'idle', losT: 99 };
  if (type === 'sheep') {
    m.color = sheepSpawnColor(Math.random); // 官方生成概率表（白 81.836% … 粉 0.164%）
    applyShearedLook(m);                    // 模型池默认白 → 立即按随机色着色
  }
  if (type === 'wolf') {
    m.color = wolfSpawnColor(Math.random); // D517 官方 9 变体均匀随机
    applyWolfVariant(m);
  }
  if (type === 'cat') applyCatVariant(m); // D166 花色由 home 确定性推导（与羊着色同型，读档一致）
  if (type === 'villager') m.tradeSeed = villagerTradeSeed(m); // Day13：职业/交易表种子（home 推导，读档不变）
  if (type === 'fox' && hash2(x, z, SEED ^ 0xf0c1) < FOX_CARRY_CHANCE) { // R70 官方 Fox：小概率叼物生成（生成位置 hash 确定性；运行时状态不落档）
    applyFoxCarry(m, foxCarryPick(hash2(x, z, SEED ^ 0xf0c2)));
  }
  if (baby) {
    m.baby = true;
    m.health = Math.max(1, Math.round(m.health / 2));
    // D168 官方 Baby Zombie：幼年僵尸永不长大；被动幼崽按官方 20 分钟成年
    if (type !== 'zombie') m.growT = BABY_GROW_SECONDS;
  }
  model.group.position.set(m.pos.x, m.pos.y, m.pos.z);
  model.group.rotation.y = m.yaw;
  model.group.scale.setScalar(baby ? BABY_SCALE : 1);
  if (type === 'armorstand') applyArmorStandPose(m); // R55：池化模型可能带着上一只的姿势——重置回张臂默认
  scene.add(model.group);
  mobs.push(m);
  return m;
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
  if (!isBreedFood(m.type, item) || !canEnterLove(m.type, m.breedCd ?? 0, m.hostile)) return 'refuse';
  if ((m.loveT ?? 0) > 0) return 'waiting';
  m.loveT = LOVE_SECONDS;
  return 'love';
}
/** 测试钩子：求爱 / 冷却 / 幼崽状态。 */
export function mobBreedState(m: Mob) {
  return { loveT: m.loveT ?? 0, breedCd: m.breedCd ?? 0, baby: m.baby === true, growT: m.growT ?? 0 };
}
/** 繁殖配对（每 0.5s 扫描一次）：两只同类都在求爱期且相距 8 格内 → 生一只幼崽，双方进入 5 分钟冷却。 */
function tryBreed() {
  for (let i = 0; i < mobs.length; i++) {
    const a = mobs[i];
    if (a.dying !== undefined || a.baby || !((a.loveT ?? 0) > 0)) continue;
    for (let j = i + 1; j < mobs.length; j++) {
      const b = mobs[j];
      if (b.dying !== undefined || b.baby) continue;
      const dist = Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z);
      if (!canPair({ type: a.type, loveT: a.loveT ?? 0 }, { type: b.type, loveT: b.loveT ?? 0 }, dist)) continue;
      a.loveT = 0; b.loveT = 0;
      a.breedCd = BREED_COOLDOWN; b.breedCd = BREED_COOLDOWN;
      const mx = (a.pos.x + b.pos.x) / 2, mz = (a.pos.z + b.pos.z) / 2;
      const baby = spawnMobAt(Math.floor(mx), Math.floor(mz), a.type, undefined, true);
      baby.parent = a; // R58 幼崽跟随父母（运行时引用，不落档；官方 FollowParentGoal）
      baby.pos.set(mx, a.pos.y, mz);
      baby.group.position.copy(baby.pos);
      if (a.type === 'sheep') {
        // 官方繁殖遗传（Sheep#Breeding）：同色→同色；可调和→混合色；否则随机取一亲本色
        baby.color = babySheepColor(a.color ?? 0, b.color ?? 0, Math.random);
        applyShearedLook(baby); // spawnMobAt 已按生成随机色着色 → 覆盖为遗传色
      }
      burst(mx, baby.pos.y + 0.4, mz, 0xff6aa8); // 求爱成功（用粉色粒子近似官方心形粒子）
      achvBreed(); // D121 成就：繁殖（官方 The Parrots and the Bats）
      return; // 每次扫描最多生一只，避免一帧内连生
    }
  }
}
export function disposeMob(m: Mob) {
  if (!m) return;
  // 回收而不是销毁：同类型模型复用，避免反复生成/卸载把 RenderObject 堆在 LightsNode 上
  releaseMobModel(m.type, {
    group: m.group, mats: m.mats, legs: m.legs,
    head: m.head, woolMesh: m.woolMesh, woolMat: m.woolMat, collar: m.collar,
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
/** 右键切换坐下（官方：驯服狼/猫再次右键切换 sit）。返回是否切换成功。 */
export function togglePetSit(m: Mob): boolean {
  if (!m || !m.tame || m.dying !== undefined || (m.type !== 'wolf' && m.type !== 'cat')) return false;
  m.sitting = !m.sitting;
  m.moving = false;
  markSaveDirty();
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
  m.leashed = undefined;
  m.leashKnot = undefined;
  markSaveDirty();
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
/** 拴桩坐标上是否有结（测试钩子 / 调试）。 */
export function leashKnotAt(x: number, y: number, z: number): boolean {
  return leashKnots.has(knotKeyOf(x, y, z));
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

/* —— 苦力怕逃离驯服猫（官方 Cat："Creepers run away from cats"，半径 6 格）—— */
function nearestTamedCat(x: number, z: number, maxD: number): Mob | null {
  let best: Mob | null = null;
  let bd2 = maxD * maxD;
  for (const o of mobs) {
    if (o.type !== 'cat' || !o.tame || o.dying !== undefined) continue;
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
const GOLEM_PREY: ReadonlySet<string> = new Set(['zombie', 'skeleton', 'creeper', 'spider', 'witch', 'pillager', 'phantom', 'husk', 'stray', 'drowned', 'vindicator', 'evoker', 'vex']); // R9-F 变体 + R13-B 卫道士入猎物表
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
  m.dying = 0.9; // 倒地死亡动画
  m.deathDir = Math.random() < 0.5 ? 1 : -1;
  achvKill(m.type); // 成就（Day17）：Monster Hunter（敌对击杀）
  if (m.type === 'phantom') achvPhantomKilled(); // 成就（D72）：击杀幻翼
          if (m.type === 'dragon') achvDragonKilled(); // R32：解放末地
          if (m.type === 'wither') achvWitherKilled(); // R34：开端
  if (m.leashed) breakLeash(m, true); // 官方 Lead：被拴生物死亡掉落拴绳
  bumpStat('kills'); // 统计（D41）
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
/** 上载具：鞍猪或船。 */
export function mountMob(m: Mob): boolean {
  if (m.dying !== undefined || m.ridden) return false;
  if ((m.type === 'pig' || m.type === 'horse' || m.type === 'donkey') ? !m.saddled : (m.type !== 'boat' && m.type !== 'minecart')) return false; // R13-A 马鞍骑（免驯化——边界）；矿车可直接骑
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
export function updateMobs(dt: number) {
  mobFrameN++;
  mobClock += dt;
  _setRestT(restT + dt); // 幻翼失眠计时（官方 timeSinceRest）：只在模拟运行时累加，睡觉清零
  updateOrbs(dt); // 经验球：运动 / 磁性 / 收集（与生物同门驱动 —— main.ts 的 simulationActive 门内）
  for (let i = mobs.length - 1; i >= 0; i--) {
    const m = mobs[i];
    // 死亡动画：侧倒 + 变红 + 沉入，结束后烟雾消散
    if (m.dying !== undefined) {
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
          const xp = mobXp(m.type, m.baby === true);
          if (xp > 0) spawnOrbs(m.pos.x, m.pos.y + 0.4, m.pos.z, xp);
        }
        // 官方默认掉落：烧死掉熟肉、剪过毛的羊不掉羊毛；幼崽不掉落任何物品（官方行为）。
        // 抢夺（Day3）：按玩家当前手持剑的抢夺等级加成（简化：不区分致死来源，边界见日志）。
        // Day9：羊掉对应色羊毛（官方 "Color of dropped wool corresponds to color of sheep"）。
        const held = slots[selIdx];
        const looting = held && ITEMS[held.type]?.kind === 'sword' ? enchListLevel(held.ench, ENCH_LOOTING) : 0;
        if (!m.baby && gameRules.doMobLoot) for (const drop of mobDrops(m.type, Math.random, m.burned === true, m.sheared === true, looting, m.color ?? 0)) { // R9-E D265：/gamerule doMobLoot 门禁（经验保留——边界）
          for (let k = 0; k < drop.count; k++) spawnDrop(m.pos.x + 0.5, m.pos.y + 0.4, m.pos.z + 0.5, drop.type);
          if (m.type === 'pillager' && m.captain) spawnDrop(m.pos.x + 0.5, m.pos.y + 0.4, m.pos.z + 0.5, IT_EMERALD); // D147 队长掉 1 颗绿宝石（官方灾厄旗帜替代）
          if (m.type === 'dragon') spawnDrop(m.pos.x + 0.5, m.pos.y + 1, m.pos.z + 0.5, IT_DRAGON_EGG); // R32：龙蛋必掉
          if (m.type === 'wither') spawnDrop(m.pos.x + 0.5, m.pos.y + 1, m.pos.z + 0.5, IT_NETHER_STAR); // R34：下界之星必掉
          // R39-F 生物族掉落（drops 表 wonder_r39_fam_creatures.CREATURES；近似口径见模块注释）
        }
        // R12-A 官方 Slime：死亡分裂（大→2 中→小；小不再分；分裂体不继承掉落——官方只结算直接击杀档）
          if (m.type === 'dragon') spawnDrop(m.pos.x, m.pos.y + 1, m.pos.z, 633, 0, 0, 0.6); // R32：龙蛋必掉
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
    // 被骑乘（D38/D39）：玩家输入驱动载具，跳过常规 AI
    if (m.ridden) {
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
      const sp2 = m.type === 'boat' ? (inW2 ? 6 : 1.5) : m.type === 'horse' ? 3.6 : m.type === 'donkey' ? 2.6 : 1.8; // 船 6/1.5；猪 1.8；马 3.6；驴 2.6（R13-A 官方马速≈猪的 2 倍近似）
      m.vel.x += (wx2 * sp2 - m.vel.x) * Math.min(1, 10 * dt);
      m.vel.z += (wz2 * sp2 - m.vel.z) * Math.min(1, 10 * dt);
      if (keys.Space) {
        const grounded2 = isSolid(getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y - 0.2), Math.floor(m.pos.z)));
        if (m.type === 'boat' ? inW2 : grounded2) m.vel.y = m.type === 'boat' ? 3 : m.type === 'horse' ? 9.5 : m.type === 'donkey' ? 8 : 7; // R13-A 马跳更高（官方 1.2-5.5 格近似）
      }
      m.moving = len2 > 0;
      if (keys.ShiftLeft || keys.ShiftRight || touchMove.sneak) dismountMob(); // 潜行下马
      continue;
    }
    const d2p = (m.pos.x - player.pos.x) ** 2 + (m.pos.z - player.pos.z) ** 2;
      // R41 官方 despawn（/w/Mob 语义）：>128 格立即消失；32–128 格按随机概率消失（官方
      // random despawn 600-800 ticks ≈ 13s 期望）；驯服/骑乘/拴绳/村民等持久实体豁免。
      // 此前 80 格直接销毁（比官方更激进且无随机段）。BOSS 与结构实体豁免。
      if (!m.ridden && !m.tame && !m.leashed && m.type !== 'villager' && m.type !== 'dragon' && m.type !== 'wither' && m.type !== 'armor_stand' && m.type !== 'boat') {
        if (d2p > 128 * 128) { disposeMob(m); mobs.splice(i, 1); continue; }
        if (d2p > 32 * 32 && Math.random() < dt / 13) { disposeMob(m); mobs.splice(i, 1); continue; }
      }
    m.timer -= dt;
    m.hurtT = Math.max(0, m.hurtT - dt);
    // 繁殖计时：求爱期 / 冷却 / 幼崽成长（官方 20 分钟，喂食可加速 10%）
    if (m.loveT !== undefined && m.loveT > 0) m.loveT = Math.max(0, m.loveT - dt);
    if (m.breedCd !== undefined && m.breedCd > 0) m.breedCd = Math.max(0, m.breedCd - dt);
    if (m.baby) {
      m.growT = (m.growT ?? BABY_GROW_SECONDS) - dt;
      if (m.growT <= 0) {
        m.baby = false; m.growT = undefined;
        m.parent = undefined; // R58 成年后不再跟随父母
        m.group.scale.setScalar(1);
        m.health = baseHealth(m.type);
      }
      if (m.parent && (m.parent.dying !== undefined || !mobs.includes(m.parent))) m.parent = undefined; // R58 父母死亡/离场 → 清引用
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
    if (m.type === 'squid') {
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
          burst(m.pos.x, m.pos.y + 0.5, m.pos.z, 0x1a2438);
          burst(m.pos.x + 0.3, m.pos.y + 0.2, m.pos.z, 0x1a2438);
        }
      }
    }
    // 雪傀儡雨天消融（官方 Snow Golem：露天雨中每秒 1 伤）
    const bioSG = biomeAt(Math.floor(m.pos.x), Math.floor(m.pos.z));
    if (m.type === 'snowgolem' && (bioSG !== 'snow' || (weather === 'rain' && wCur.rain > 0))) { // D245 官方：非雪原 + 雨天消融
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
        || m.type === 'husk') && !m.helmetTier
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
      // 苦力怕逃离驯服猫（官方 Cat："Creepers run away from cats"，6 格内直接逃）
      const scaredCat = m.type === 'creeper' ? nearestTamedCat(m.pos.x, m.pos.z, CAT.scareDist) : null;
      const range = m.type === 'zombie' || m.type === 'husk' || m.type === 'drowned' || m.type === 'slime' || m.type === 'guardian' || m.type === 'vindicator' ? ZOMBIE.follow
        : m.type === 'ghast' ? GHAST.follow // R77 恶魂：官方 Follow range 64
        : SKELETON.follow; // 近战系索敌随僵尸
      // 视线采样（35 格 ≈ 117 次查表）按 0.1s 节流：8 只敌对生物从每帧 900+ 次
      // 降到每秒约 80 次，视觉上仍跟得上转身与掩体变化。
      m.losTick = (m.losTick ?? 0) - dt;
      if (m.losTick <= 0) {
        m.losTick = 0.1;
        m.losCache = !dead && dist <= range + 4
          && hasLOS(m.pos.x, m.pos.y + 1.5, m.pos.z, player.pos.x, player.pos.y + 0.9, player.pos.z);
      }
      const los = m.losCache === true;
      if (los) { m.losT = 0; m.seenX = player.pos.x; m.seenZ = player.pos.z; }
      else m.losT += dt;
      const memory = m.type === 'zombie' ? ZOMBIE.memory : 2;
      // D201 官方 Invisibility：隐身玩家的索敌距离降到 1.5 格（穿戴装备缩短效果的边界简化为恒 1.5）
      const stealthed = effectRemaining('invisibility') > 0 && dist > 1.5;
      const hunting = !stealthed && !spiderPassive && !dead && m.dying === undefined && dist <= range
        && (los || (m.losT < memory && m.seenX !== undefined));
      if (scaredCat) {
        // 苦力怕见猫：直接逃跑（复用 flee 通道；引信复位——官方被猫吓退的苦力怕不会原地爆炸）
        m.aiState = 'flee';
        m.moving = true;
        m.fuseT = undefined;
        if (!m.detourT) m.yaw = Math.atan2(m.pos.x - scaredCat.pos.x, m.pos.z - scaredCat.pos.z);
      } else if (hunting) {
        const tx = los ? player.pos.x : m.seenX!, tz = los ? player.pos.z : m.seenZ!;
        const tdx = tx - m.pos.x, tdz = tz - m.pos.z;
        if (m.type === 'zombie' || m.type === 'husk' || m.type === 'drowned' || m.type === 'slime' || m.type === 'guardian' || m.type === 'vindicator') { // 近战系复用 AI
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
            if (m.type === 'husk' && difficulty >= 1) addEffect('hunger', [0, 7, 13, 21][Math.min(3, difficulty)], 0); // R9-F 官方 Husk：命中附加饥饿（7/13/21s 按档）
            // R10-E D293 官方 Thorns：被近战命中时护甲荆棘反伤（15%×(级+1) 概率反弹 1–4 点；取四件最高级）
            {
              const thorns = armorSlots.reduce((a, sl) => Math.max(a, sl ? enchListLevel(sl.ench, ENCH_THORNS) : 0), 0);
              if (thorns > 0 && Math.random() < 0.15 * (thorns + 1)) {
                m.health -= 1 + Math.floor(Math.random() * 4);
                if (m.health <= 0 && m.dying === undefined) killMob(m);
              }
            }
            const dl = Math.max(0.001, Math.hypot(dxp, dzp));
            player.vel.x += dxp / dl * 4; player.vel.z += dzp / dl * 4; player.vel.y = Math.max(player.vel.y, 3);
            sndMobAt(m.type === 'slime' ? 'slime' : m.type === 'guardian' ? 'guardian' : 'zombie', m.pos.x, m.pos.y + 1, m.pos.z, 0.9); // R12 音色按类型（守卫者=激光下扫）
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
            spawnProj('snowball', m.pos.x + dxp / dl3 * 2.2, gy, m.pos.z + dzp / dl3 * 2.2,
              dxp / dl3 * 30, dy3 / dl3 * 30 + dl3 * SKELETON.lead, dzp / dl3 * 30, true, undefined, GHAST.fireballDmg);
            sndMobAt('ghast', m.pos.x, gy, m.pos.z, 0.9); // 音色未入图（audio 不在白名单）→ sndMob 未知类型静默
          }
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
    } else if ((m.type === 'wolf' || m.type === 'cat') && m.tame) {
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
    } else if (m.type === 'cod' || m.type === 'salmon' || m.type === 'tropicalfish' || m.type === 'pufferfish') {
      // 鱼类（D509，官方 /w/Cod 等）：水中巡游（随机转向）+ 受伤逃离；离水扑腾（重力照常，不掉血——窒息边界）
      const inW = mobWaterAt(m.pos.x, m.pos.y + 0.2, m.pos.z); // R48 nether 无水语义
      m.timer = (m.timer ?? 0) - dt;
      if (m.hurtT > 0.4) { m.yaw = Math.atan2(m.pos.x - player.pos.x, m.pos.z - player.pos.z); m.moving = inW; } // 逃离玩家
      else if (m.timer <= 0) { m.timer = 1.2 + Math.random() * 1.8; m.yaw = Math.random() * Math.PI * 2; m.moving = inW && Math.random() < 0.7; }
      if (inW) {
        m.vel.y = 0; // 浮力由 AI 直接控制（无重力分支，见下）
        m.pos.y += Math.sin((dayTime % 3000) * 0.02 + m.pos.z * 2.7) * 0.4 * dt; // 缓慢升降
        const fx2 = -Math.sin(m.yaw) * 1.1 * dt, fz2 = -Math.cos(m.yaw) * 1.1 * dt;
        if (getBlock(Math.floor(m.pos.x + fx2), Math.floor(m.pos.y), Math.floor(m.pos.z + fz2)) === WATER) { m.pos.x += fx2; m.pos.z += fz2; }
        else m.yaw += 1.8; // 撞墙转向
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
    } else if (m.type === 'wanderer') {
      // 流浪商人（R14-B）：随缘游走 + 300s 寿命到点消失（dying 路径；无掉落、白给 1-3 经验——边界）
      m.despawnT = (m.despawnT ?? 300) - dt;
      if (m.despawnT <= 0) killMob(m);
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
    else if (m.timer <= 0) {
      m.aiState = Math.random() < 0.45 ? 'idle' : 'wander';
      if (m.aiState === 'idle') { m.moving = false; m.timer = 1.5 + Math.random() * 2.5; }
      else { m.moving = true; m.yaw = Math.random() * Math.PI * 2; m.timer = 1 + Math.random() * 2.5; }
    }
    let grounded = false;
    // 水中判定（脚部格）：被动生物上浮、敌对生物下沉（官方近似：动物漂浮，僵尸/骷髅在水底行走）
    const inWaterMob = mobWaterAt(m.pos.x, m.pos.y + 0.1, m.pos.z); // R48 nether 无水语义：下界恒 false
    if (m.type === 'phantom') {
      // 幻翼（D72）：飞行——垂直速度由俯冲/盘旋 AI 直接写入 vel.y，不受重力/浮力影响。
      // 蛛网不困任何生物（mob 物理只判 isSolid，COBWEB 非实心），蜘蛛免疫蛛网因此天然成立。
    } else if (m.type === 'vex' || m.type === 'cod' || m.type === 'salmon' || m.type === 'tropicalfish' || m.type === 'pufferfish') {
      // 恼鬼（D497）飞行 / 鱼类（D509）水中浮沉：AI 直接操纵 pos，跳过重力
      m.vel.y = 0;
    } else if (m.type === 'ghast') {
      // 恶魂（R77）：飞行——vel.y 由 AI 段写入（悬停缓动），重力/浮力跳过（幻翼同款）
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
        : m.type === 'villager' ? 1.0 : m.flee > 0 ? 3.4 : m.hostile ? 1.45 : 1.25)
        * (m.baby && m.type === 'zombie' ? BABY_ZOMBIE.speed : 1) // D168 官方 Baby Zombie：移速明显更快
        * (inWaterMob ? 0.55 : 1)
        * (m.type === 'slime' && grounded ? 0 : 1); // 落地静置（位移只发生在空中）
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
        else if (m.type === 'spider' && m.aiState === 'chase'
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
      m.phase += dt * sp * 4.5;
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
    m.group.position.set(m.pos.x, m.pos.y, m.pos.z);
    m.group.rotation.y = m.yaw;
    const swing = m.moving ? Math.sin(m.phase) * 0.55 : 0;
    for (let li = 0; li < m.legs.length; li++) m.legs[li].rotation.x = swing * (li % 2 === 0 ? 1 : -1);
    for (const pm of m.mats) {
      pm.mat.color.copy(pm.base).multiplyScalar(Math.max(0.3, curBright));
      if (m.hurtT > 0) pm.mat.color.lerp(MOB_RED, 0.5);
    }
  }
  separateMobs();
  // 繁殖配对（0.5s 一次）：同类 + 双方求爱 + 距离 8 格内 → 幼崽
  breedTick -= dt;
  if (breedTick <= 0) { breedTick = 0.5; tryBreed(); }
  // 拴绳视觉（D69）：单条持久 LineSegments，按在场拴绳数更新端点（对象池纪律）
  updateLeashVisual();
  // 定期生成：草地上的动物 + 村庄/城堡里的村民
  mobSpawnT -= dt;
  if (mobSpawnT <= 0) {
    mobSpawnT = 2.2;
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
    if (home && !mobs.some(m => m.type === 'villager') && mobs.length < 12) {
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
    // D158 官方 Village：有村无铁傀儡时低概率补 1 只守卫（上限 2，防刷爆）
    if (home && mobs.filter(m => m.type === 'irongolem').length < 2 && Math.random() < 0.1) {
      const gx = home.x + ((Math.random() * 9) | 0) - 4, gz = home.z + ((Math.random() * 9) | 0) - 4;
      const gh = heightAt(gx, gz);
      if (gh > SEA + 1 && !isSolid(getBlock(gx, gh + 1, gz)) && !isSolid(getBlock(gx, gh + 2, gz))) spawnMobAt(gx, gz, 'irongolem');
    }
    // 村庄猫补充：有村无猫时低概率补 1 只（上限 2，防刷爆）
    if (home && mobs.filter(m => m.type === 'cat').length < 2 && Math.random() < 0.12) {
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
    if (gameRules.doMobSpawning && Math.random() < 0.18 && mobs.filter(m => m.type === 'squid' || m.type === 'cod' || m.type === 'salmon' || m.type === 'pufferfish' || m.type === 'tropicalfish').length < 6) { // BISECT-DISABLED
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
    if (gameRules.doMobSpawning && hostileSpawnAllowed() && Math.random() < 0.3 && mobs.filter(m => m.type === 'drowned').length < 4) {
      const a = Math.random() * Math.PI * 2, d = 18 + Math.random() * 18;
      const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
      if (getBlock(x, SEA, z) === WATER && getBlock(x, SEA - 1, z) === WATER && getBlock(x, SEA - 2, z) === WATER) {
        const dm = spawnMobAt(x, z, 'drowned');
        if (Math.random() < 0.05) dm.trident = true; // R12-C 官方 Drowned：3.7%（Java 河流）持三叉戟近似 5%
        dm.pos.y = SEA - 0.6; // 水面下悬浮；上浮/寻岸复用既有游泳逻辑
        dm.group.position.set(dm.pos.x, dm.pos.y, dm.pos.z);
      }
    }
    // R10-F/G 狐狸与蜜蜂：狐狸夜行平原（上限 2，官方 Fox 为中立野兽——本项目被动近似）；
    // 蜜蜂白天草地（上限 3，官方 Bee 平原花田）。
    // R13-C 官方 Polar Bear：雪原白天生成（上限 2；护崽激怒未实现——边界，被动近似）
    if (gameRules.doMobSpawning && dayTime > 1000 && dayTime < 11000 && Math.random() < 0.12 && mobs.filter(m => m.type === 'polarbear').length < 2) {
      const a = Math.random() * Math.PI * 2, d = 18 + Math.random() * 14;
      const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
      const h = heightAt(x, z);
      if (h > SEA + 1 && getBlock(x, h, z) === SNOW && biomeAt(x, z) === 'snow') spawnMobAt(x, z, 'polarbear');
    }
    if (gameRules.doMobSpawning && (dayTime <= 1000 || dayTime >= 11500) && Math.random() < 0.12 && mobs.filter(m => m.type === 'fox').length < 2) {
      const a = Math.random() * Math.PI * 2, d = 16 + Math.random() * 14;
      const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
      const h = heightAt(x, z);
      if (h > SEA + 1 && getBlock(x, h, z) === GRASS && biomeAt(x, z) !== 'snow') spawnMobAt(x, z, 'fox');
    }
    // R13-A 官方 Horse/Donkey：平原白天小群生成（马 5% 1-2 匹 / 驴 3% 单只，各上限 4；官方 horse spawn chunk 群近似）
    if (gameRules.doMobSpawning && dayTime > 1000 && dayTime < 11000 && biomeAt(Math.floor(player.pos.x), Math.floor(player.pos.z)) === 'plains') {
      if (Math.random() < 0.05 && mobs.filter(m => m.type === 'horse').length < 4) {
        const a = Math.random() * Math.PI * 2, d = 20 + Math.random() * 14;
        const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
        const h = heightAt(x, z);
        if (h > SEA + 1 && getBlock(x, h, z) === GRASS) {
          spawnMobAt(x, z, 'horse');
          if (Math.random() < 0.5) spawnMobAt(x + 2, z + 1, 'horse');
        }
      } else if (Math.random() < 0.03 && mobs.filter(m => m.type === 'donkey').length < 4) {
        const a = Math.random() * Math.PI * 2, d = 20 + Math.random() * 14;
        const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
        const h = heightAt(x, z);
        if (h > SEA + 1 && getBlock(x, h, z) === GRASS) spawnMobAt(x, z, 'donkey');
      }
    }
    if (gameRules.doMobSpawning && dayTime > 1000 && dayTime < 11000 && Math.random() < 0.2 && mobs.filter(m => m.type === 'bee').length < 3) {
      const a = Math.random() * Math.PI * 2, d = 12 + Math.random() * 14;
      const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
      const h = heightAt(x, z);
      if (h > SEA + 1 && getBlock(x, h, z) === GRASS) {
        const bm = spawnMobAt(x, z, 'bee');
        bm.pos.y = h + 2.2; bm.homeY = h + 2.2;
        bm.group.position.set(bm.pos.x, bm.pos.y, bm.pos.z);
      }
    }
    // R14-B 官方 Wandering Trader：白天极低概率出现（上限 1；寿命 300s；官方『随机到访+消失』近似）
    if (gameRules.doMobSpawning && dayTime > 1000 && dayTime < 11000 && Math.random() < 0.015 && mobs.filter(m => m.type === 'wanderer').length < 1) {
      const a = Math.random() * Math.PI * 2, d = 16 + Math.random() * 10;
      const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
      const h = heightAt(x, z);
      if (h > SEA + 1 && getBlock(x, h, z) === GRASS) {
        const wm = spawnMobAt(x, z, 'wanderer', { x, z });
        wm.despawnT = 300;
        wm.tradeSeed = ((x * 73856093) ^ (z * 19349663)) >>> 0; // 交易表种子（随出生固定，存档往返一致）
      }
    }
    // R12-A 官方 Slime：slime chunk（种子哈希 10%）地下生成（y<30、上限 3；大小 4/2/1 加权；官方 y<40 近似）
    if (gameRules.doMobSpawning && hostileSpawnAllowed() && Math.random() < 0.3 && mobs.filter(m => m.type === 'slime').length < 3) {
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
    if (gameRules.doMobSpawning && hostileSpawnAllowed() && Math.random() < 0.25 && mobs.filter(m => m.type === 'witch').length < 2) {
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
    // R10-B 官方 Guardian：海底神殿守卫——玩家在神殿 48 格内时在神殿区水域生成（上限 3）
    if (gameRules.doMobSpawning && hostileSpawnAllowed() && mobs.filter(m => m.type === 'guardian').length < 3 && Math.random() < 0.35) {
      const r0mx = Math.floor(player.pos.x / 160), r0mz = Math.floor(player.pos.z / 160);
      let mc: { x: number; z: number; [k: string]: number } | null = null;
      for (let dz = -1; dz <= 1 && !mc; dz++) for (let dx = -1; dx <= 1 && !mc; dx++) {
        const c = monumentCenter(r0mx + dx, r0mz + dz);
        if (c && Math.hypot(player.pos.x - c.x, player.pos.z - c.z) < 48) mc = c;
      }
      if (mc) {
        const gx = mc.x + ((Math.random() * 17) | 0) - 8, gz = mc.z + ((Math.random() * 17) | 0) - 8;
        const gy = SEA - 2 - ((Math.random() * 4) | 0);
        if (getBlock(gx, gy, gz) === WATER && getBlock(gx, gy + 1, gz) === WATER) {
          const gm = spawnMobAt(gx, gz, 'guardian');
          gm.pos.y = gy + 0.5;
          gm.group.position.set(gm.pos.x, gm.pos.y, gm.pos.z);
        }
      }
    }
    const animalCount = mobs.filter(m => m.type !== 'villager' && !m.hostile).length;
    if (animalCount < 8 && gameRules.doMobSpawning && !NETHER_WORLD) { // R48 世界过滤：下界不用主世界被动兽表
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
    if (NETHER_WORLD && gameRules.doMobSpawning && !dead) {
      const k = netherSpawnAttempt++;
      const ang = hash2(k, 0x1e81, SEED ^ 0x6e65) * Math.PI * 2;
      const dist = 20 + hash2(k, 0x1e82, SEED ^ 0x6e65) * 20;
      const x = Math.floor(player.pos.x + Math.cos(ang) * dist), z = Math.floor(player.pos.z + Math.sin(ang) * dist);
      // R78 群系分流：先按落点群系取表，roll < 0.12 直取 strider（岩浆海语义不变），其余归一抽取
      const roll = hash2(k, 0x1e83, SEED ^ 0x6e65);
      const pick = roll < NETHER_STRIDER_WEIGHT ? 'strider'
        : netherBiomeSpawnPick(netherBiomeAt(x, z), (roll - NETHER_STRIDER_WEIGHT) / (1 - NETHER_STRIDER_WEIGHT));
      const hostile = pick === 'blaze' || pick === 'hoglin' || pick === 'ghast'; // R77 恶魂敌对（和平不生成）
      if ((!hostile || hostileSpawnAllowed()) && mobs.filter(m => m.type === pick).length < (pick === 'strider' ? 3 : pick === 'ghast' ? 2 : 4)) {
        const h = heightAt(x, z);
        if (h > 2 && h < H - 3 && !isSolid(getBlock(x, h + 1, z)) && !isSolid(getBlock(x, h + 2, z))) {
          const gm = spawnMobAt(x, z, pick);
          if (pick === 'ghast') { gm.pos.y = h + 10; gm.group.position.set(gm.pos.x, gm.pos.y, gm.pos.z); } // R77 恶魂空中生成（4×4 大体不落地）
        }
      }
    }
    // —— R52-D1432 末地生成：末影人权重 1.0 + 群体 2-3 只/次（角度/距离/落点/群体数全 hash2 确定性）——
    // 落点限定岛面（heightAt > 2 = 非虚空）；总量上限 10（官方 End 末影人高密度语义的防刷爆口径）。
    if (END_WORLD && gameRules.doMobSpawning && !dead && hostileSpawnAllowed()) {
      const k = endSpawnAttempt++;
      const ang = hash2(k, 0xe3e1, SEED ^ 0x6e65) * Math.PI * 2;
      const dist = 20 + hash2(k, 0xe3e2, SEED ^ 0x6e65) * 20;
      const pick = endSpawnPick(hash2(k, 0xe3e3, SEED ^ 0x6e65));
      if (mobs.filter(m => m.type === pick).length < 10) {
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
      for (const pl of endObsidianPillars()) {
        if (pl.topY + 1 < H && getBlock(pl.x, pl.topY + 1, pl.z) === AIR) setBlock(pl.x, pl.topY + 1, pl.z, END_CRYSTAL);
      }
    }
    if (END_WORLD && !dead && mobClock > 2 && hostileSpawnAllowed() && !endDragonSpawned) {
      endDragonSpawned = true;
      const dm = spawnMobAt(0, 0, 'dragon', { x: 0, z: 0 });
      dm.pos.y = heightAt(0, 0) + 20;
      dm.group.position.set(dm.pos.x, dm.pos.y, dm.pos.z);
    }
    // —— R53 末地城守卫：玩家距任一城址 ≤48 格 → 塔顶补 1 只潜影贝（总量上限 4；hash2 确定性落点）——
    if (END_WORLD && gameRules.doMobSpawning && !dead && hostileSpawnAllowed()
      && mobs.filter(m => m.type === 'shulker').length < 4) {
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
      if (gameRules.doMobSpawning && hostileSpawnAllowed() && mobs.filter(m => m.hostile).length < 6 && !dead) {
        const k = patrolAttempt++;
        const a2 = hash2(k, 0x6901, SEED ^ 0x69a7) * Math.PI * 2, d2 = 24 + hash2(k, 0x6902, SEED ^ 0x69a7) * 12;
        spawnPatrolSquad(Math.floor(player.pos.x + Math.cos(a2) * d2), Math.floor(player.pos.z + Math.sin(a2) * d2), k);
        // D152 官方 Pillager Outpost：前哨站 128 格内周期补充驻守掠夺者（上限 4，30% 每轮；与 D73 夜间生成互补，白天随巡逻计时）
        const op = locateStructure('outpost', Math.floor(player.pos.x), Math.floor(player.pos.z), 1);
        if (op && Math.random() < 0.3 && mobs.filter(m => m.type === 'pillager').length < 4) {
          const ox2 = op[0] + ((Math.random() * 9) | 0) - 4, oz2 = op[1] + ((Math.random() * 9) | 0) - 4;
          const oh2 = heightAt(ox2, oz2);
          if (oh2 > SEA + 1 && !isSolid(getBlock(ox2, oh2 + 1, oz2))) spawnMobAt(ox2, oz2, 'pillager');
        }
      }
    }
    // —— 敌对生物生成：夜晚（或黑暗处）+ 距玩家 20-40 格 + 上限 8 只 + 难度门禁（Day10：和平不生成，官方 /w/Spawn）——
    const daylight = dayTime > 1000 && dayTime < 11500;
    const hostileCount = mobs.filter(m => m.hostile).length;
    if (!dead && !daylight && hostileSpawnAllowed() && hostileCount < 8 && gameRules.doMobSpawning && !NETHER_WORLD) { // R48 世界过滤：下界夜间不用主世界敌对表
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
    // —— 幻翼（官方 Phantom）：连续 3 游戏日（3×24000 tick = 3600s）未睡 + 夜晚 →
    //    玩家上方 20–32 格生成，上限 4 只；睡眠清零计时（config.restT，随存档 rest 持久化）。 ——
    if (!dead && phantomSpawnAllowed(restT, dayTime, hostileSpawnAllowed())) {
      const phCount = mobs.filter(m => m.type === 'phantom').length;
      if (phCount < 4 && Math.random() < 0.3) {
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
      const pilCount = mobs.filter(m => m.type === 'pillager').length;
      if (oc && pilCount < 4 && Math.random() < 0.4) {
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
/** 最近的蜂巢格（扫描已加载区块的 ext 旁表，与 rails/redstone_ext 同模式；稀疏表代价可忽略）。 */
function nearestHive(x: number, y: number, z: number, maxR: number): { x: number; y: number; z: number } | undefined {
  let best: { x: number; y: number; z: number } | undefined;
  let bd = maxR * maxR;
  for (const c of chunks.values()) {
    const ex = c.ext;
    if (!ex) continue;
    for (const [i, t] of ex) {
      if (!isBeehive(t)) continue;
      const wy = (i / 256) | 0, rest = i - wy * 256, wz0 = (rest / 16) | 0, wx0 = rest - wz0 * 16;
      const wx = c.cx * 16 + wx0, wz = c.cz * 16 + wz0;
      const d = (wx - x) * (wx - x) + (wy - y) * (wy - y) + (wz - z) * (wz - z);
      if (d < bd) { bd = d; best = { x: wx, y: wy, z: wz }; }
    }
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
