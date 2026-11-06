/* 我的世界 — 网页版
 * 角色模型与生物（Steve / 猪羊牛鸡 / 村民）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { H, SEA, curBright, dead, dayCount, dayTime, restT, _setRestT } from './config';
import { gameRules } from './config';
import { weather, wCur } from './weather';
import { DIRT, GOLD_BLOCK, GRASS, GRASS_JUNGLE, GRASS_SWAMP, IRON_BLOCK, IT_EGG, IT_EMERALD, IT_LEAD, IT_SPLASH_POISON, IT_SPLASH_WEAKNESS, ITEMS, AIR, PUMPKIN, WATER, LAVA, BLOCKS, SNOW_LAYER } from './blocks';
import { biomeAt, citadelCenter, heightAt, outpostCenter, villageNear, locateStructure } from './worldgen';
import { getBlock, setBlock } from './world';
import { getLightRaw } from './lighting';
import { camera, scene } from './render';
import { burst, emitSmoke, spawnArrow, spawnDrop, spawnProj } from './fx';
import { touchMove } from './touch_state';
import { isSolid, player, keys } from './player';
import { camDir } from './interaction';
import { damage } from './survival';
import { deserializeEntities, serializeEntities, markSaveDirty } from './savedata';
import { playNoise, playTone, sndMobAt } from './audio';
import { CAT, CREEPER, IRONGOLEM, LEASH, PHANTOM, PILLAGER, SKELETON, SNOWGOLEM, WITCH, WOLF, ZOMBIE, BABY_FEED_SPEEDUP, BABY_GROW_SECONDS, BABY_SCALE, BREED_COOLDOWN, DIFF_PEACEFUL, LOVE_SECONDS,
  WOOL_OF_COLOR, arrowDamage, babySheepColor, canEnterLove, canPair, canShoot, difficulty, golemAttackDamage, grazeDelay, hostileSpawnAllowed,
  isBreedFood, meleeHitAllowed, mobBody, mobDrops, mobMeleeDamage, onDifficultyChanged, phantomSpawnAllowed, sheepColorIndex, sheepColorOfDye,
  shadeSeek, SHADE_SCAN_DISTANCES, SHADE_SCAN_INTERVAL, SHADE_SCAN_RADIUS, sheepSpawnColor, shearWool, spiderNeutralLight,
  strafeFlipSeconds, strafeYaw, BABY_ZOMBIE, CAT_VARIANTS, catVariantIndex, knockbackResist,
  regionalDifficulty, rollHelmetTier, HELMET_ITEM_OF_TIER, HELMET_COLOR_OF_TIER } from './mobrules';
import { blockLoot } from './mining';
import { achvBreed, achvKill, achvGolemBuilt, achvPhantomKilled, achvTameWolf } from './achievements';
import { explodeAt } from './explosion';
import { bumpStat } from './stats';
import { achvRide } from './achievements';
import { ENCH_LOOTING, enchListLevel } from './enchants';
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
  eggT?: number;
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
  giftedDay?: number;           // 猫：最近送礼的游戏日（D156 每天一份）
  drinkT?: number;              // 女巫：饮药冷却剩余秒数（低血自疗；D111）
  saddled?: boolean;            // 猪：已装鞍（可骑乘；D38）
  ridden?: boolean;             // 正被骑乘（AI 挂起，由玩家输入驱动）
  meltAcc?: number;             // 雪傀儡：雨天消融累计
  fireAcc?: number;             // 燃烧伤害累计（每 0.5s 1 点）
  detourT?: number;             // 侧向绕障剩余时间（秒）；>0 时不按目标朝向行走
  detourYaw?: number;           // 绕障方向
  path?: Vec3i[];               // A* 路径（被挡时计算，走到尽头或超时清空）
  pathI?: number;               // 当前路径点索引
  tradeSeed?: number;           // 村民：职业与交易表的确定性种子（由出生锚点 home 推导，随存档一致）
  pathT?: number;               // 下次允许重算路径的冷却
  loveT?: number;               // 求爱剩余秒数（>0 时与其他同类求爱个体配对繁殖）
  breedCd?: number;             // 繁殖冷却剩余秒数（官方 5 分钟）
  baby?: boolean;               // 幼崽（体型 0.5 倍、不掉落、不会繁殖）
  growT?: number;               // 幼崽成年倒计时（秒，官方 20 分钟）
  fuseT?: number;               // 苦力怕：引信剩余秒数（undefined = 未点燃）
  swimYaw?: number;             // 水中：朝最近岸边的方向（D62；undefined = 8 格内没有岸）
  swimT?: number;               // 下次重新寻找岸边的冷却（秒）
  /* —— D68–73 新生物状态 —— */
  tame?: boolean;               // 狼/猫：已驯服（跟随主人、可坐下）
  sitting?: boolean;            // 狼/猫：坐下（原地不动；坐箱子上的猫阻止开盖）
  collar?: THREE.Mesh;          // 狼：红色项圈小盒（驯服时显示；模型池复位为隐藏）
  leashed?: boolean;            // 拴绳：被拴住（拴在玩家手上或拴绳桩上）
  leashKnot?: { x: number; y: number; z: number }; // 拴绳桩坐标（undefined = 拴在玩家手上）
  angryT?: number;              // 蜘蛛：被激怒后的剩余敌对秒数（白天中立，被打后 15s 内继续敌对）
  aggro?: Mob;                  // 驯服狼/铁傀儡：当前攻击目标（目标死亡即清除）
  diving?: boolean;             // 幻翼：俯冲中（true = 直线俯冲；false = 高空盘旋）
  diveT?: number;               // 幻翼：当前状态剩余秒数（俯冲时长 / 距下次俯冲）
  diveVX?: number;              // 幻翼：俯冲速度矢量（锁定俯冲瞬间的玩家方位）
  diveVY?: number;
  diveVZ?: number;
  crackStage?: number;          // 铁傀儡：当前受损档位（0..3；undefined = 未计算）
  /* —— R6-A（D163–168）—— */
  shadeX?: number;              // D163 找荫：当前遮荫目标点 x（undefined = 无目标）
  shadeZ?: number;              // D163 找荫：当前遮荫目标点 z
  shadeT?: number;              // D163 找荫：下次扫描倒计时（秒）
  strafeT?: number;             // D164 骷髅走位：下次换向倒计时（秒）
  strafeDir?: number;           // D164 骷髅走位：当前横移方向（±1）
  strafeYaw?: number;           // D164 骷髅走位：横移方向角（movement 用；模型朝向不变）
  variant?: number;             // D166 猫：花色序号（由 home 推导，不落档）
  raider?: boolean;             // D175 袭击者（袭击波次生成；进度统计与村民近战压力）
  helmetTier?: number;          // D173/D174 官方装备生成：头盔档位 0..3（0=无 1=铁 2=金 3=钻石；快照 flags bit5-6）
  helmetMesh?: THREE.Mesh;      // 头盔盒（模型池共享，applyHelmet 按档位显示/染色）
  helmetMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color }; // 头盔盒材质条目
}
export const mobs: Mob[] = [];
let mobSpawnT = 2;
let breedTick = 0;
let patrolT = 60; // D134 掠夺者巡逻队计时（秒）
/** 各类生物的成年生命值（幼崽为其一半，官方幼崽血量减半）。
 *  D68–73 新增：狼 野生 8（驯服 20，见 applyTameWolf）、猫 10、蜘蛛 16、幻翼 20、
 *  掠夺者 24、铁傀儡 100（官方各页信息框）。 */
const MOB_HEALTH: Record<string, number> = { villager: 12, cow: 10, chicken: 4, zombie: 12, skeleton: 8, creeper: 20, witch: 26, snowgolem: 4, boat: 4,
  wolf: 8, cat: 10, spider: 16, phantom: 20, pillager: 24, irongolem: 100, rabbit: 3 };
function baseHealth(type: string) { return MOB_HEALTH[type] ?? 8; }
const MOB_RED = new THREE.Color(1, 0.2, 0.2);      // 受伤/死亡染色（模块级复用，避免每帧每只新建）
const MOB_RED_DEATH = new THREE.Color(1, 0.25, 0.25);
/* 生物盒子的面明暗：顶面最亮、侧面略暗、底面最暗。
   用顶点色实现，不增加 draw call、不需要额外灯光，比纯色盒子更容易看出体积。 */
const FACE_TOP = 1, FACE_SIDE = 0.84, FACE_BOTTOM = 0.66;
/* 羊的羊毛 / 剪毛后外观：官方 sheared 羊保留一层贴身的浅色羊皮，体积比羊毛小一圈。
   这里用「缩小羊毛盒 + 换成羊皮色」近似，不新增网格也不增加 draw call。 */
const WOOL_BODY_COLOR = 0xe6e6e6, SHEARED_BODY_COLOR = 0xd9b7a5;
const WOOL_SCALE = [1, 1, 1] as const, SHEARED_SCALE = [0.84, 0.86, 0.92] as const;
/* 官方 16 色羊毛显示色（Dye/Wool 词条的 Color code，即 Java 羊着色的同一组基色；
 * 0 白 = 既有 WOOL_BODY_COLOR #E6E6E6，白色羊视觉零回归）。
 * 渲染路径与护甲 setArmorVisual 同思路：只改 woolMat.base 一个颜色值，
 * 不新增网格 / 材质 / draw call（受击变红与昼夜亮度仍走既有的逐帧 base 复制路径）。 */
const SHEEP_WOOL_HEX: readonly number[] = [
  0xe6e6e6, // 0 white
  0xf9801d, // 1 orange
  0xc74ebd, // 2 magenta
  0x3ab3da, // 3 light_blue
  0xfed83d, // 4 yellow
  0x80c71f, // 5 lime
  0xf38baa, // 6 pink
  0x474f52, // 7 gray
  0x9d9d97, // 8 light_gray
  0x169c9c, // 9 cyan
  0x8932b8, // 10 purple
  0x3c44aa, // 11 blue
  0x835432, // 12 brown
  0x5e7c16, // 13 green
  0xb02e26, // 14 red
  0x1d1d21, // 15 black
];
/** 羊毛显示色：颜色序号 → 十六进制（越界收敛到白）。渲染与契约测试共用。 */
export function sheepWoolHex(color: number): number {
  return SHEEP_WOOL_HEX[sheepColorIndex(color)] ?? WOOL_BODY_COLOR;
}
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
/* 生物模型池：结构按类型固定，回收后复位变换即可再次使用（见 buildMobModel 注释） */
interface MobModel {
  group: THREE.Group;
  mats: Array<{ mat: THREE.MeshBasicMaterial; base: THREE.Color }>;
  legs: THREE.Group[];
  head?: THREE.Group;
  woolMesh?: THREE.Mesh;
  woolMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color };
  collar?: THREE.Mesh; // 狼：红色项圈（驯服状态显示，池化复位为隐藏）
  helmetMesh?: THREE.Mesh; // D173/D174 僵尸/骷髅：头盔盒（默认隐藏，applyHelmet 按档位显示）
  helmetMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color }; // 头盔盒材质条目（按档位染色）
}
const mobModelPool = new Map<string, MobModel[]>();
const MOB_POOL_MAX = 8; // 每类型最多缓存 8 个（一个视野里的同类型上限）
function resetMobModel(model: MobModel) {
  model.group.position.set(0, 0, 0);
  model.group.rotation.set(0, 0, 0);
  model.group.scale.setScalar(1);
  for (const leg of model.legs) leg.rotation.x = 0;
  model.head?.rotation.set(0, 0, 0);
  for (const pm of model.mats) { pm.mat.opacity = 1; pm.mat.color.copy(pm.base); }
  if (model.woolMesh) model.woolMesh.scale.set(WOOL_SCALE[0], WOOL_SCALE[1], WOOL_SCALE[2]);
  if (model.woolMat) model.woolMat.base.setHex(WOOL_BODY_COLOR);
  if (model.collar) model.collar.visible = false; // 狼项圈：默认隐藏（驯服时由 applyTameWolf 打开）
  if (model.helmetMesh) model.helmetMesh.visible = false; // D173/D174 头盔：默认隐藏（生成时按概率打开）
}
function acquireMobModel(type: string): MobModel {
  const pool = mobModelPool.get(type);
  const pooled = pool && pool.length > 0 ? pool.pop() : undefined;
  if (pooled) { resetMobModel(pooled); return pooled; }
  return buildMobModel(type);
}
function releaseMobModel(type: string, model: MobModel) {
  scene.remove(model.group);
  let pool = mobModelPool.get(type);
  if (!pool) { pool = []; mobModelPool.set(type, pool); }
  if (pool.length < MOB_POOL_MAX) pool.push(model);
}
/** 模型池状态（测试钩子）：已缓存模型数 / 场景中模型对象数 */
export function mobModelStats() {
  let pooled = 0;
  for (const list of mobModelPool.values()) pooled += list.length;
  return { pooled, live: mobs.length, types: mobModelPool.size };
}
function mobBox(mm: MobModel, parent: THREE.Group, w: number, h: number, d: number, color: number, x: number, y: number, z: number) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const nrm = geo.attributes.normal;
  const shade = new Float32Array(geo.attributes.position.count * 3);
  for (let i = 0; i < geo.attributes.position.count; i++) {
    const ny = nrm.getY(i);
    const s = ny > 0.5 ? FACE_TOP : ny < -0.5 ? FACE_BOTTOM : FACE_SIDE;
    shade[i * 3] = s; shade[i * 3 + 1] = s; shade[i * 3 + 2] = s;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, vertexColors: true }));
  mm.mats.push({ mat: mesh.material as THREE.MeshBasicMaterial, base: new THREE.Color(color) });
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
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
export function spawnMobAt(x: number, z: number, type: string, home?: { x: number; z: number }, baby = false): Mob {
  const h = heightAt(x, z);
  const model = acquireMobModel(type);
  const m: Mob = { type, pos: new THREE.Vector3(x + 0.5, h + 1.02, z + 0.5), vel: new THREE.Vector3(), yaw: Math.random() * Math.PI * 2, timer: 1, moving: false, flee: 0, hurtT: 0, health: baseHealth(type), phase: 0, legs: model.legs, mats: model.mats, home: home || null, kbT: 0, kbx: 0, kbz: 0,
    // 敌对生物（D68–73 扩）：蜘蛛/幻翼/掠夺者夜间敌对；野生狼以敌对态（愤怒）生成，驯服后转友好
    hostile: type === 'zombie' || type === 'skeleton' || type === 'creeper' || type === 'witch'
      || type === 'spider' || type === 'phantom' || type === 'pillager' || type === 'wolf',
    group: model.group, head: model.head, woolMesh: model.woolMesh, woolMat: model.woolMat, collar: model.collar, helmetMesh: model.helmetMesh, aiState: 'idle', losT: 99 };
  if (type === 'sheep') {
    m.color = sheepSpawnColor(Math.random); // 官方生成概率表（白 81.836% … 粉 0.164%）
    applyShearedLook(m);                    // 模型池默认白 → 立即按随机色着色
  }
  if (type === 'cat') applyCatVariant(m); // D166 花色由 home 确定性推导（与羊着色同型，读档一致）
  if (type === 'villager') m.tradeSeed = villagerTradeSeed(m); // Day13：职业/交易表种子（home 推导，读档不变）
  if (baby) {
    m.baby = true;
    m.health = Math.max(1, Math.round(m.health / 2));
    // D168 官方 Baby Zombie：幼年僵尸永不长大；被动幼崽按官方 20 分钟成年
    if (type !== 'zombie') m.growT = BABY_GROW_SECONDS;
  }
  model.group.position.set(m.pos.x, m.pos.y, m.pos.z);
  model.group.rotation.y = m.yaw;
  model.group.scale.setScalar(baby ? BABY_SCALE : 1);
  scene.add(model.group);
  mobs.push(m);
  return m;
}
/* —— 生物模型：按类型构建一次，回收进池复用 ——
 * 每次生成都 new Group + 6~9 个 Mesh 会让 three 的 RenderObject 挂在 LightsNode 上累积
 * （dispose 只释放 GPU 资源，JS 对象仍可达），玩家来回探索时堆会单调增长。
 * 同类型的模型结构完全一致，因此按类型池化：回收只 scene.remove + 复位变换，不销毁。 */
function buildMobModel(type: string): MobModel {
  const mm: MobModel = { group: new THREE.Group(), mats: [], legs: [] };
  const g = mm.group;
  if (type === 'pig') {
    mobBox(mm, g, 0.62, 0.5, 0.95, 0xeb9c9c, 0, 0.62, 0.05);
    mobBox(mm, g, 0.5, 0.5, 0.42, 0xf0a8a8, 0, 0.72, -0.62);
    mobBox(mm, g, 0.24, 0.16, 0.1, 0xd88181, 0, 0.66, -0.88);
    for (const [lx, lz] of [[-0.2, -0.32], [0.2, -0.32], [-0.2, 0.34], [0.2, 0.34]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.38, lz);
      mobBox(mm, piv, 0.17, 0.38, 0.17, 0xdf8f8f, 0, -0.19, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'sheep') {
    mm.woolMesh = mobBox(mm, g, 0.75, 0.7, 1.05, WOOL_BODY_COLOR, 0, 0.72, 0.05);
    mm.woolMat = mm.mats[mm.mats.length - 1];
    mobBox(mm, g, 0.36, 0.4, 0.4, 0xcdbdb0, 0, 0.95, -0.62);
    for (const [lx, lz] of [[-0.22, -0.32], [0.22, -0.32], [-0.22, 0.34], [0.22, 0.34]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.42, lz);
      mobBox(mm, piv, 0.16, 0.42, 0.16, 0xcfcfcf, 0, -0.21, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'cow') {
    mobBox(mm, g, 0.72, 0.62, 1.0, 0x6b4a33, 0, 0.78, 0.05);
    mobBox(mm, g, 0.3, 0.2, 0.3, 0xe8e4dc, 0, 0.85, 0.35);
    mobBox(mm, g, 0.44, 0.44, 0.4, 0x5e4230, 0, 0.92, -0.66);
    mobBox(mm, g, 0.46, 0.14, 0.1, 0xd8cfc4, 0, 0.84, -0.88);
    for (const [lx, lz] of [[-0.2, -0.32], [0.2, -0.32], [-0.2, 0.34], [0.2, 0.34]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.48, lz);
      mobBox(mm, piv, 0.16, 0.48, 0.16, 0x543a28, 0, -0.24, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'chicken') {
    mobBox(mm, g, 0.38, 0.38, 0.5, 0xececec, 0, 0.42, 0);
    mobBox(mm, g, 0.22, 0.26, 0.2, 0xf4f4f4, 0, 0.66, -0.24);
    mobBox(mm, g, 0.12, 0.07, 0.12, 0xe8b83a, 0, 0.62, -0.38);
    mobBox(mm, g, 0.08, 0.1, 0.06, 0xd04040, 0, 0.5, -0.36);
    for (const lx of [-0.07, 0.07]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.2, 0);
      mobBox(mm, piv, 0.05, 0.2, 0.05, 0xe8b83a, 0, -0.1, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'rabbit') {
    // D135 官方 Rabbit：矮胖小体 + 双长耳 + 短尾（毛色 25% 白 / 75% 棕近似官方毛色变体）
    const fur = Math.random() < 0.25 ? 0xe8e2d8 : 0x9a7a58;
    mobBox(mm, g, 0.36, 0.3, 0.5, fur, 0, 0.34, 0.02);        // 身体
    const head = new THREE.Group();
    head.position.set(0, 0.5, -0.26);
    mobBox(mm, head, 0.28, 0.24, 0.24, fur, 0, 0.12, 0);      // 头
    mobBox(mm, head, 0.07, 0.3, 0.09, fur, -0.08, 0.4, 0.02); // 左耳
    mobBox(mm, head, 0.07, 0.3, 0.09, fur, 0.08, 0.4, 0.02);  // 右耳
    g.add(head); mm.head = head;
    mobBox(mm, g, 0.1, 0.1, 0.08, 0xf4f4f4, 0, 0.42, 0.3);    // 短尾
    for (const lx of [-0.09, 0.09]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.2, 0.14);
      mobBox(mm, piv, 0.07, 0.2, 0.07, fur, 0, -0.1, 0);
      g.add(piv); mm.legs.push(piv);
    }
} else if (type === 'zombie') {
    // 僵尸：绿色人形（双臂前伸）
    mobBox(mm, g, 0.5, 0.72, 0.28, 0x3a7d44, 0, 0.84, 0); // 躯干
    const head = new THREE.Group();
    head.position.set(0, 1.32, 0);
    mobBox(mm, head, 0.42, 0.42, 0.42, 0x5a9e4a, 0, 0.2, 0);
    mobBox(mm, head, 0.1, 0.08, 0.02, 0x1c2e18, -0.1, 0.24, -0.215); // 眼
    mobBox(mm, head, 0.1, 0.08, 0.02, 0x1c2e18, 0.1, 0.24, -0.215);
    mm.helmetMesh = mobBox(mm, head, 0.5, 0.18, 0.5, 0xd8d8d8, 0, 0.42, 0); // D173 头盔盒（默认隐藏）
    mm.helmetMesh.visible = false;
    mm.helmetMat = mm.mats[mm.mats.length - 1];
    g.add(head);
    mm.head = head;
    for (const lx of [-0.33, 0.33]) { // 前伸手臂
      const arm = new THREE.Group();
      arm.position.set(lx, 1.14, -0.1);
      mobBox(mm, arm, 0.18, 0.18, 0.62, 0x356e3c, 0, -0.02, -0.28);
      g.add(arm);
    }
    for (const lx of [-0.13, 0.13]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.48, 0);
      mobBox(mm, piv, 0.2, 0.48, 0.2, 0x2a4a8a, 0, -0.24, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'skeleton') {
    // 骷髅：灰白瘦削人形
    mobBox(mm, g, 0.36, 0.7, 0.2, 0xd8d8d0, 0, 0.86, 0); // 躯干
    mobBox(mm, g, 0.34, 0.08, 0.2, 0xbdbdb4, 0, 0.56, 0); // 骨盆
    const head = new THREE.Group();
    head.position.set(0, 1.34, 0);
    mobBox(mm, head, 0.4, 0.4, 0.4, 0xe4e4dc, 0, 0.2, 0);
    mobBox(mm, head, 0.09, 0.09, 0.02, 0x222222, -0.1, 0.24, -0.205); // 眼窝
    mobBox(mm, head, 0.09, 0.09, 0.02, 0x222222, 0.1, 0.24, -0.205);
    mm.helmetMesh = mobBox(mm, head, 0.48, 0.18, 0.48, 0xd8d8d8, 0, 0.42, 0); // D174 头盔盒（默认隐藏）
    mm.helmetMesh.visible = false;
    mm.helmetMat = mm.mats[mm.mats.length - 1];
    g.add(head);
    mm.head = head;
    for (const lx of [-0.28, 0.28]) {
      const arm = new THREE.Group();
      arm.position.set(lx, 1.16, 0);
      mobBox(mm, arm, 0.13, 0.5, 0.13, 0xd0d0c8, 0, -0.22, -0.12);
      g.add(arm);
    }
    for (const lx of [-0.11, 0.11]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.5, 0);
      mobBox(mm, piv, 0.13, 0.5, 0.13, 0xd0d0c8, 0, -0.25, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'creeper') {
    // 苦力怕：绿色四足（直立躯干 + 大头 + 四条短腿；官方比例近似）
    mobBox(mm, g, 0.5, 0.9, 0.3, 0x4fa848, 0, 0.85, 0); // 躯干
    const head = new THREE.Group();
    head.position.set(0, 1.3, 0);
    mobBox(mm, head, 0.46, 0.46, 0.46, 0x58b452, 0, 0.23, 0);
    mobBox(mm, head, 0.1, 0.1, 0.02, 0x101410, -0.11, 0.27, -0.235); // 眼
    mobBox(mm, head, 0.1, 0.1, 0.02, 0x101410, 0.11, 0.27, -0.235);
    mobBox(mm, head, 0.14, 0.18, 0.02, 0x0c100c, 0, 0.06, -0.235);   // 嘴
    g.add(head);
    mm.head = head;
    for (const [lx, lz] of [[-0.14, -0.15], [0.14, -0.15], [-0.14, 0.15], [0.14, 0.15]] as const) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.4, lz);
      mobBox(mm, piv, 0.22, 0.4, 0.22, 0x3d8a3c, 0, -0.2, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'witch') {
    // 女巫（D36）：村民体型改紫袍 + 尖帽
    mobBox(mm, g, 0.5, 0.85, 0.34, 0x5a3a6a, 0, 0.85, 0);
    const head = new THREE.Group();
    head.position.set(0, 1.34, 0);
    mobBox(mm, head, 0.4, 0.4, 0.4, 0xc8a878, 0, 0.2, 0);
    mobBox(mm, head, 0.46, 0.1, 0.46, 0x2a1a34, 0, 0.44, 0);   // 帽檐
    mobBox(mm, head, 0.26, 0.36, 0.26, 0x2a1a34, 0, 0.66, 0);  // 帽尖
    g.add(head);
    mm.head = head;
    for (const lx of [-0.11, 0.11]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.5, 0);
      mobBox(mm, piv, 0.13, 0.5, 0.13, 0x4a2e58, 0, -0.25, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'snowgolem') {
    // 雪傀儡（D37）：两段雪球身 + 南瓜头
    mobBox(mm, g, 0.6, 0.6, 0.6, 0xf0f6f8, 0, 0.42, 0);
    mobBox(mm, g, 0.42, 0.42, 0.42, 0xf8fbfc, 0, 0.95, 0);
    const head = new THREE.Group();
    head.position.set(0, 1.28, 0);
    mobBox(mm, head, 0.4, 0.4, 0.4, 0xd88a2a, 0, 0.2, 0);
    g.add(head);
    mm.head = head;
  } else if (type === 'boat') {
    // 船（D39）：敞口船体（三段盒近似）
    mobBox(mm, g, 1.25, 0.32, 0.65, 0x8a5a2a, 0, 0.16, 0);
    mobBox(mm, g, 1.25, 0.18, 0.1, 0x6a4a20, 0, 0.4, 0.3);
    mobBox(mm, g, 1.25, 0.18, 0.1, 0x6a4a20, 0, 0.4, -0.3);
  } else if (type === 'wolf') {
    // 狼（D68）：灰色四足 + 尾巴；红色项圈小盒常驻模型（驯服时可见——官方 Collar 为红色染色，
    // 与羊毛盒同思路合并进模型组，不新增运行时对象；池化复位为隐藏）
    mobBox(mm, g, 0.4, 0.42, 0.78, 0xb4b4b4, 0, 0.6, 0.05);   // 躯干
    const head = new THREE.Group();
    head.position.set(0, 0.78, -0.52);
    mobBox(mm, head, 0.34, 0.32, 0.34, 0xc2c2c2, 0, 0.12, 0);  // 头
    mobBox(mm, head, 0.09, 0.13, 0.06, 0x8e8e8e, -0.1, 0.32, 0.04); // 耳
    mobBox(mm, head, 0.09, 0.13, 0.06, 0x8e8e8e, 0.1, 0.32, 0.04);
    mobBox(mm, head, 0.1, 0.1, 0.12, 0x3a3a3a, 0, 0.1, -0.22); // 吻部
    g.add(head);
    mm.head = head;
    mm.collar = mobBox(mm, g, 0.38, 0.12, 0.36, 0xb02e26, 0, 0.7, -0.42); // 红色项圈（官方 Collar）
    mm.collar.visible = false;
    mobBox(mm, g, 0.12, 0.12, 0.42, 0x9e9e9e, 0, 0.66, 0.52);  // 尾
    for (const [lx, lz] of [[-0.14, -0.26], [0.14, -0.26], [-0.14, 0.3], [0.14, 0.3]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.42, lz);
      mobBox(mm, piv, 0.14, 0.42, 0.14, 0xa8a8a8, 0, -0.21, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'cat') {
    // 猫（D72）：小四足（虎斑棕近似）；驯服判定走状态而非外观（官方 11 种花色本项目不做，边界）
    mobBox(mm, g, 0.34, 0.3, 0.58, 0x8a5a2a, 0, 0.36, 0.04);   // 躯干
    const head = new THREE.Group();
    head.position.set(0, 0.5, -0.38);
    mobBox(mm, head, 0.26, 0.24, 0.26, 0x96662e, 0, 0.1, 0);   // 头
    mobBox(mm, head, 0.07, 0.09, 0.05, 0x7a4c20, -0.08, 0.26, 0); // 耳
    mobBox(mm, head, 0.07, 0.09, 0.05, 0x7a4c20, 0.08, 0.26, 0);
    mobBox(mm, head, 0.06, 0.04, 0.02, 0x4ac14a, -0.06, 0.12, -0.14); // 绿眼
    mobBox(mm, head, 0.06, 0.04, 0.02, 0x4ac14a, 0.06, 0.12, -0.14);
    g.add(head);
    mm.head = head;
    mobBox(mm, g, 0.08, 0.08, 0.34, 0x7a4c20, 0, 0.44, 0.42);  // 尾
    for (const [lx, lz] of [[-0.11, -0.2], [0.11, -0.2], [-0.11, 0.22], [0.11, 0.22]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.24, lz);
      mobBox(mm, piv, 0.1, 0.24, 0.1, 0x7f5224, 0, -0.12, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'spider') {
    // 蜘蛛（D71）：深色大腹 + 头胸部 + 红眼；八足以 4 组盒近似（官方比例）
    mobBox(mm, g, 0.85, 0.5, 0.85, 0x2c2428, 0, 0.5, 0.28);    // 腹部
    mobBox(mm, g, 0.55, 0.42, 0.5, 0x3a3038, 0, 0.5, -0.42);   // 头胸部
    mobBox(mm, g, 0.1, 0.1, 0.02, 0xc02020, -0.12, 0.58, -0.68); // 红眼
    mobBox(mm, g, 0.1, 0.1, 0.02, 0xc02020, 0.12, 0.58, -0.68);
    mobBox(mm, g, 0.07, 0.07, 0.02, 0x901818, -0.05, 0.44, -0.68);
    mobBox(mm, g, 0.07, 0.07, 0.02, 0x901818, 0.05, 0.44, -0.68);
    for (const [lx, lz] of [[-0.5, -0.42], [0.5, -0.42], [-0.5, 0.28], [0.5, 0.28]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.5, lz);
      mobBox(mm, piv, 0.55, 0.1, 0.1, 0x241c20, lx < 0 ? -0.24 : 0.24, -0.06, 0); // 侧伸节肢
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'phantom') {
    // 幻翼（D72）：蓝灰飞行体 + 双翼 + 尾（官方 Phantom 比例近似；无腿）
    mobBox(mm, g, 0.5, 0.28, 0.9, 0x4a5a6a, 0, 0.3, 0.1);      // 身体
    const head = new THREE.Group();
    head.position.set(0, 0.34, -0.58);
    mobBox(mm, head, 0.4, 0.26, 0.4, 0x556a7a, 0, 0, 0);
    mobBox(mm, head, 0.12, 0.08, 0.02, 0x3ac14a, -0.11, 0.03, -0.21); // 绿眼
    mobBox(mm, head, 0.12, 0.08, 0.02, 0x3ac14a, 0.11, 0.03, -0.21);
    g.add(head);
    mm.head = head;
    mobBox(mm, g, 0.24, 0.18, 0.55, 0x40505e, 0, 0.3, 0.78);   // 尾
    mobBox(mm, g, 0.7, 0.06, 0.5, 0x45566a, -0.56, 0.34, 0.1); // 左翼
    mobBox(mm, g, 0.7, 0.06, 0.5, 0x45566a, 0.56, 0.34, 0.1);  // 右翼
  } else if (type === 'pillager') {
    // 掠夺者（D73）：灰袍人形 + 交叉持弩（复用骷髅人形体型）
    mobBox(mm, g, 0.5, 0.72, 0.28, 0x5a5a52, 0, 0.84, 0);      // 躯干（灰袍）
    const head = new THREE.Group();
    head.position.set(0, 1.32, 0);
    mobBox(mm, head, 0.4, 0.4, 0.4, 0xb0a090, 0, 0.2, 0);
    mobBox(mm, head, 0.09, 0.09, 0.02, 0x222222, -0.1, 0.24, -0.205); // 眼
    mobBox(mm, head, 0.09, 0.09, 0.02, 0x222222, 0.1, 0.24, -0.205);
    mobBox(mm, head, 0.3, 0.06, 0.02, 0x4a3a2e, 0, 0.32, -0.205);     // 连眉（官方 unibrow）
    g.add(head);
    mm.head = head;
    mobBox(mm, g, 0.13, 0.5, 0.13, 0x514f48, -0.28, 1.06, -0.1); // 左臂（持弩前伸）
    mobBox(mm, g, 0.13, 0.5, 0.13, 0x514f48, 0.28, 1.06, -0.1);  // 右臂
    mobBox(mm, g, 0.09, 0.09, 0.5, 0x6a4a2a, 0, 1.0, -0.38);     // 弩身
    mobBox(mm, g, 0.36, 0.06, 0.08, 0x4a4a44, 0, 1.0, -0.6);     // 弩臂
    for (const lx of [-0.12, 0.12]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.48, 0);
      mobBox(mm, piv, 0.16, 0.48, 0.16, 0x454440, 0, -0.24, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else if (type === 'irongolem') {
    // 铁傀儡（D70）：大盒身 + 长臂 + 短腿 + 鼻（官方 Iron Golem 比例近似）
    mobBox(mm, g, 0.9, 0.85, 0.5, 0xb8b8b4, 0, 1.32, 0);       // 躯干
    const head = new THREE.Group();
    head.position.set(0, 2.0, 0);
    mobBox(mm, head, 0.5, 0.5, 0.5, 0xc6c6c2, 0, 0.22, 0);
    mobBox(mm, head, 0.1, 0.08, 0.02, 0x3a2a1a, -0.11, 0.3, -0.26); // 眼
    mobBox(mm, head, 0.1, 0.08, 0.02, 0x3a2a1a, 0.11, 0.3, -0.26);
    mobBox(mm, head, 0.12, 0.28, 0.06, 0x9a8a6a, 0, 0.14, -0.27);   // 鼻
    g.add(head);
    mm.head = head;
    mobBox(mm, g, 0.26, 1.15, 0.26, 0xa8a8a4, -0.6, 1.05, 0);  // 长臂（左）
    mobBox(mm, g, 0.26, 1.15, 0.26, 0xa8a8a4, 0.6, 1.05, 0);   // 长臂（右）
    mobBox(mm, g, 0.3, 0.24, 0.3, 0x9a9a96, -0.6, 0.42, 0);    // 手
    mobBox(mm, g, 0.3, 0.24, 0.3, 0x9a9a96, 0.6, 0.42, 0);
    for (const lx of [-0.2, 0.2]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.9, 0);
      mobBox(mm, piv, 0.32, 0.9, 0.32, 0x9e9e9a, 0, -0.45, 0);
      g.add(piv); mm.legs.push(piv);
    }
  } else { // villager 村民
    mobBox(mm, g, 0.5, 0.85, 0.34, 0x7a5b3a, 0, 0.85, 0);
    mobBox(mm, g, 0.56, 0.18, 0.4, 0x6a4f34, 0, 1.12, 0);
    mobBox(mm, g, 0.4, 0.12, 0.12, 0x6a4f34, 0, 1.0, -0.2);
    const head = new THREE.Group();
    head.position.set(0, 1.32, 0);
    mobBox(mm, head, 0.42, 0.42, 0.42, 0xc8a080, 0, 0.2, 0);
    mobBox(mm, head, 0.1, 0.26, 0.1, 0xb08860, 0, 0.1, -0.24);
    mobBox(mm, head, 0.36, 0.05, 0.02, 0x4a3a2a, 0, 0.3, -0.215);
    g.add(head);
    mm.head = head;
  }
  return mm;
}
/* —— 剪羊毛 —— 官方：剪刀剪未剪毛的羊得 1–3 羊毛，羊变无毛；吃草或用发射器恢复。
   本项目简化：剪毛后 60–120 秒自行长回（不要求吃草），且 sheared 状态不写入存档。
   Day9：羊毛外观按 m.color 着色（白色 = 既有常量，视觉零回归）；sheared 是贴身羊皮色，与 color 无关。
   剪过毛的羊染色 → 长回的羊毛就是新色（官方 dyed→sheared→regrow 保留新色）。 */
export function applyShearedLook(m: Mob) {
  if (!m.woolMesh || !m.woolMat) return;
  const s = m.sheared ? SHEARED_SCALE : WOOL_SCALE;
  m.woolMesh.scale.set(s[0], s[1], s[2]);
  m.woolMat.base.setHex(m.sheared ? SHEARED_BODY_COLOR : sheepWoolHex(m.color ?? 0));
}
/* —— D166 猫毛色变体：花色序号由出生锚点 home 推导（catVariantIndex），每次生成重染
 * （模型池按类型共享，与羊 applyShearedLook 同一模式）。模型盒注册序（buildMobModel 的
 * cat 分支）：0 躯干、1 头、2/3 耳、4/5 眼、6 尾、7–10 四腿 —— 只染 body/head/ear/leg，
 * 眼睛保持绿色。 —— */
function applyCatVariant(m: Mob) {
  const hx = m.home ? m.home.x : Math.round(m.pos.x);
  const hz = m.home ? m.home.z : Math.round(m.pos.z);
  const v = catVariantIndex(hx, hz);
  m.variant = v;
  const c = CAT_VARIANTS[v];
  const setBase = (i: number, hex: number) => {
    const e = m.mats[i];
    if (e) { e.base.setHex(hex); e.mat.color.setHex(hex); }
  };
  setBase(0, c.body); setBase(1, c.head); setBase(2, c.ear); setBase(3, c.ear);
  setBase(6, c.leg); // 尾
  for (let i = 7; i <= 10; i++) setBase(i, c.leg);
}
/* —— D173/D174 官方装备生成：僵尸/骷髅戴盔（区域难度概率）。头盔盒常驻模型（默认隐藏），
 * applyHelmet 按档位显示并染色；日光燃烧跳过（官方：戴盔生物不在日光下燃烧），
 * 死亡按官方装备掉落概率掉落对应头盔（killMob）。 —— */
function applyHelmet(m: Mob, tier: number) {
  if (tier <= 0 || tier >= HELMET_ITEM_OF_TIER.length) { m.helmetTier = undefined; return; }
  m.helmetTier = tier;
  const mat = (m as unknown as { helmetMat?: { mat: THREE.MeshBasicMaterial; base: THREE.Color } }).helmetMat;
  if (m.helmetMesh) m.helmetMesh.visible = true;
  if (mat) { const hex = HELMET_COLOR_OF_TIER[tier] ?? 0xd8d8d8; mat.base.setHex(hex); mat.mat.color.setHex(hex); }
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
function disposeMob(m: Mob) {
  if (!m) return;
  // 回收而不是销毁：同类型模型复用，避免反复生成/卸载把 RenderObject 堆在 LightsNode 上
  releaseMobModel(m.type, {
    group: m.group, mats: m.mats, legs: m.legs,
    head: m.head, woolMesh: m.woolMesh, woolMat: m.woolMat, collar: m.collar,
  });
}
/* —— 实体存档快照（save.ts 经全局钩子调用，避免循环导入）：类型/位置/朝向/血量，上限 64 只取最近 ——
 * Day9：羊颜色持久化。形状规则「长度 10 = 基础(6) + home(2) + flags(1) + color(1)」：
 *   [type, x, y, z, yaw, health, homeX, homeZ, flags, color]
 * 仅 color ≠ 0（非白）的羊升级为长度 10；白羊与所有非羊实体保持既有 6/7/8/9 形状不变
 * （缺省色 = 白，旧档语义完全不变）。savedata.serializeEntities 不感知 color，这里按同一套
 * 排序口径（过滤濒死 → 按距玩家距离升序 → 截前 64）把 color 对齐回快照行；restore 侧的
 * 长度 10 解析见 restoreMobs（types.ts 的长度 10 类型与 savedata/roundtrip 校验由集成方补充）。
 * D68–73 追加：flags 扩位 bit2=tame（狼/猫驯服）、bit3=sitting（坐下）、bit4=leashed（拴绳）。
 * 携带新位的实体升级为长度 10；带拴绳桩的再升级为长度 13：
 *   [type, x, y, z, yaw, health, homeX, homeZ, flags, color, knotX, knotY, knotZ]
 * （color 槽非羊恒为 0；无 home 时 homeX/homeZ 补 0，与羊的既有约定一致）。
 * 旧形状（6/7/8/9、无新位羊的 10）输出字节不变，旧档照常读取。 */
export function serializeMobs() {
  const snap = serializeEntities(mobs, player.pos, 64);
  const needsExt = mobs.some(m => m.dying === undefined
    && (m.tame || m.sitting || m.leashed || m.leashKnot || m.helmetTier || (m.type === 'sheep' && (m.color ?? 0) !== 0)));
  if (snap.length === 0 || !needsExt) return snap;
  const ref = player.pos;
  const ordered = mobs.filter(m => m.dying === undefined)
    .map(m => ({ m, d2: (m.pos.x - ref.x) ** 2 + (m.pos.y - ref.y) ** 2 + (m.pos.z - ref.z) ** 2 }))
    .sort((a, b) => a.d2 - b.d2) // 与 savedata.serializeEntities 相同的「近者优先」排序
    .slice(0, snap.length);      // 同一个 64 上限
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const rows: Array<Array<string | number>> = snap.map((e, i) => {
    const m = ordered[i]?.m;
    if (!m || m.dying !== undefined) return [...e];
    const color = m.type === 'sheep' ? sheepColorIndex(m.color ?? 0) : 0;
    // flags bit5-6 = 头盔档位 0..3（D173/D174；extBits 含头盔位 → 自动升级为长度 10 快照）
    const flags = (m.sheared ? 1 : 0) | (m.baby ? 2 : 0) | (m.tame ? 4 : 0) | (m.sitting ? 8 : 0) | (m.leashed ? 16 : 0) | ((m.helmetTier ?? 0) << 5);
    const extBits = flags & ~3; // bit2+（tame/sitting/leashed）才升级形状——sheared/baby 保持旧档形状
    const head = [
      m.type,
      r2(m.pos.x), r2(m.pos.y), r2(m.pos.z),
      Math.round(m.yaw * 1000) / 1000, Math.max(1, Math.round(m.health)),
      m.home ? r2(m.home.x) : 0,
      m.home ? r2(m.home.z) : 0,
      flags, color,
    ];
    if (m.leashKnot) return [...head, Math.round(m.leashKnot.x), Math.round(m.leashKnot.y), Math.round(m.leashKnot.z)]; // 长度 13
    if (extBits || (m.type === 'sheep' && color !== 0)) return head; // 长度 10
    return [...e]; // 无新状态：旧形状 6/7/8/9 原样透传（savedata 的舍入口径）
  });
  return rows as unknown as ReturnType<typeof serializeEntities>; // 长度 10/13 形状待集成方扩入 SerializedEntity
}
export function restoreMobs(arr: unknown) {
  // Applying a save twice must replace the prior snapshot, not append a second
  // copy of every mob.  Mob geometry/materials are private to each instance.
  for (const m of mobs) disposeMob(m);
  mobs.length = 0;
  // Day9：长度 10（+color）由 entities 自行解析，其余形状原样交回 savedata（旧档 6/7/8/9 语义不动）。
  // flags 位与 savedata.deserializeEntities 一致：bit0 = sheared、bit1 = baby；
  // D68–73 扩位：bit2 = tame、bit3 = sitting、bit4 = leashed。长度 13 追加拴绳桩坐标（3 个整数）。
  const raw = Array.isArray(arr) ? arr as unknown[] : [];
  const legacy: unknown[] = [];
  const colored: Array<{ type: string; x: number; y: number; z: number; yaw: number; health: number;
    home?: { x: number; z: number }; sheared: boolean; baby: boolean; tame: boolean; sitting: boolean;
    leashed: boolean; knot?: { x: number; y: number; z: number }; color: number; helmet?: number }> = [];
  for (const e of raw) {
    if (!Array.isArray(e) || (e.length !== 10 && e.length !== 13)) { legacy.push(e); continue; }
    const [type, x, y, z, yaw, health, hx, hz, flags, color] = e as unknown[];
    const tail = e.length === 13 ? [e[10], e[11], e[12]] as unknown[] : [];
    const nums = [x, y, z, yaw, health, hx, hz, flags, color, ...tail].map(Number);
    if (typeof type !== 'string' || type.length === 0 || !nums.every(Number.isFinite)) continue; // 与 savedata 容错一致
    const f = Math.trunc(nums[7]);
    colored.push({
      type, x: nums[0], y: nums[1], z: nums[2], yaw: nums[3], health: Math.max(1, nums[4]),
      home: nums[5] !== 0 || nums[6] !== 0 ? { x: nums[5], z: nums[6] } : undefined,
      sheared: (f & 1) !== 0, baby: (f & 2) !== 0,
      tame: (f & 4) !== 0, sitting: (f & 8) !== 0, leashed: (f & 16) !== 0,
      helmet: (f >> 5) & 3,
      knot: e.length === 13 ? { x: Math.round(nums[9]), y: Math.round(nums[10]), z: Math.round(nums[11]) } : undefined,
      color: sheepColorIndex(nums[8]),
    });
  }
  const list = deserializeEntities(legacy);
  // 合并保持原数组相对顺序：长度 10/13 行用本地解析，其余依序取 savedata 解析结果
  const merged: Array<ReturnType<typeof deserializeEntities>[number] & { color?: number; tame?: boolean; sitting?: boolean; leashed?: boolean; knot?: { x: number; y: number; z: number } }> = [];
  let li = 0, ci = 0;
  for (const e of raw) {
    if (Array.isArray(e) && (e.length === 10 || e.length === 13)) { if (ci < colored.length) merged.push(colored[ci++]); }
    else if (li < list.length) merged.push(list[li++]);
  }
  for (const e of merged) {
    // 先按类型重建模型，再回填存档坐标/朝向/血量（跳过生成时的地表吸附）；村民随档恢复 home（恋家 AI 依赖）
    const m = spawnMobAt(Math.floor(e.x), Math.floor(e.z), e.type, e.home);
    m.pos.set(e.x, e.y, e.z);
    m.group.position.set(m.pos.x, m.pos.y, m.pos.z);
    m.yaw = e.yaw;
    m.health = e.health;
    if (e.sheared) m.sheared = true;
    if (m.type === 'sheep') {
      // 缺省色 = 白：旧档 6/7/8/9 无 color 字段（也覆盖 spawnMobAt 的随机生成色），长度 10 才带色
      m.color = e.color !== undefined ? e.color : 0;
      applyShearedLook(m);
    }
    // D68–73 新状态恢复：驯服（敌对清除 + 项圈）/ 坐下 / 拴绳（桩登记回 leashKnots Map）
    if ((e as { tame?: boolean }).tame) {
      m.tame = true;
      m.hostile = false;
      if (m.type === 'wolf' && m.collar) m.collar.visible = true;
    }
    if ((e as { sitting?: boolean }).sitting) m.sitting = true;
    if ((e as { leashed?: boolean }).leashed) {
      m.leashed = true;
      const k = (e as { knot?: { x: number; y: number; z: number } }).knot;
      if (k) { m.leashKnot = k; leashKnots.set(knotKeyOf(k.x, k.y, k.z), k); }
    }
    if (e.baby) { m.baby = true; if (m.type !== 'zombie') m.growT = BABY_GROW_SECONDS; m.group.scale.setScalar(BABY_SCALE); } // D168 幼年僵尸不长大
    if ((e as unknown as { helmet?: number }).helmet) applyHelmet(m, (e as unknown as { helmet?: number }).helmet!); // D173/D174 头盔恢复
  }
  return merged.length;
}
/* —— 拴绳桩 Map 序列化（savedata 钩子模式，参照 __mapMarkerSerializer/__tradeXpSerializer）——
 * mob 快照行（长度 13）已自带桩坐标，restoreMobs 会重建本 Map；此钩子供 save.ts 可选地
 * 持久化「空桩」（拴绳桩尚无生物拴着的边缘态），未接线时数据完整性不受影响。 */
function serializeLeashKnots(): Array<[number, number, number]> | undefined {
  if (leashKnots.size === 0) return undefined;
  return Array.from(leashKnots.values(), k => [k.x, k.y, k.z]);
}
function restoreLeashKnots(obj: unknown): void {
  leashKnots.clear();
  if (!Array.isArray(obj)) return;
  for (const e of obj) {
    if (!Array.isArray(e) || e.length !== 3) continue;
    const [x, y, z] = e.map(Number);
    if (![x, y, z].every(Number.isFinite)) continue;
    leashKnots.set(knotKeyOf(Math.round(x), Math.round(y), Math.round(z)), { x: Math.round(x), y: Math.round(y), z: Math.round(z) });
  }
}
(globalThis as Record<string, unknown>).__leashSerializer = serializeLeashKnots;
(globalThis as Record<string, unknown>).__leashRestorer = restoreLeashKnots;
globalThis.__mobSerializer = serializeMobs;
globalThis.__mobRestorer = restoreMobs;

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
const leashKnots = new Map<string, { x: number; y: number; z: number }>(); // "x,y,z" → 桩坐标（entities 模块级，随存档序列化）
const knotKeyOf = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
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
const GOLEM_PREY: ReadonlySet<string> = new Set(['zombie', 'skeleton', 'creeper', 'spider', 'witch', 'pillager', 'phantom']);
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
  if (m.type === 'pig' ? !m.saddled : m.type !== 'boat') return false;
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
export function updateMobs(dt: number) {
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
        if (!m.baby) for (const drop of mobDrops(m.type, Math.random, m.burned === true, m.sheared === true, looting, m.color ?? 0)) {
          for (let k = 0; k < drop.count; k++) spawnDrop(m.pos.x + 0.5, m.pos.y + 0.4, m.pos.z + 0.5, drop.type);
          if (m.type === 'pillager' && m.captain) spawnDrop(m.pos.x + 0.5, m.pos.y + 0.4, m.pos.z + 0.5, IT_EMERALD); // D147 队长掉 1 颗绿宝石（官方灾厄旗帜替代）
        }
        // D173/D174 官方装备掉落：戴盔的僵尸/骷髅按 8.5% + 抢夺每级 +1% 掉落头盔（幼崽不掉，官方）
        if (m.helmetTier && !m.baby && Math.random() < 0.085 + 0.01 * looting) {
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
      const inW2 = getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y + 0.2), Math.floor(m.pos.z)) === WATER;
      const sp2 = m.type === 'boat' ? (inW2 ? 6 : 1.5) : 1.8; // 船：水上 6 / 陆上 1.5；猪 1.8
      m.vel.x += (wx2 * sp2 - m.vel.x) * Math.min(1, 10 * dt);
      m.vel.z += (wz2 * sp2 - m.vel.z) * Math.min(1, 10 * dt);
      if (keys.Space) {
        const grounded2 = isSolid(getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y - 0.2), Math.floor(m.pos.z)));
        if (m.type === 'boat' ? inW2 : grounded2) m.vel.y = m.type === 'boat' ? 3 : 7;
      }
      m.moving = len2 > 0;
      if (keys.ShiftLeft || keys.ShiftRight || touchMove.sneak) dismountMob(); // 潜行下马
      continue;
    }
    const d2p = (m.pos.x - player.pos.x) ** 2 + (m.pos.z - player.pos.z) ** 2;
      if (d2p > 80 * 80 && !m.ridden && m.type !== 'boat') { disposeMob(m); mobs.splice(i, 1); continue; }
    m.timer -= dt;
    m.hurtT = Math.max(0, m.hurtT - dt);
    // 繁殖计时：求爱期 / 冷却 / 幼崽成长（官方 20 分钟，喂食可加速 10%）
    if (m.loveT !== undefined && m.loveT > 0) m.loveT = Math.max(0, m.loveT - dt);
    if (m.breedCd !== undefined && m.breedCd > 0) m.breedCd = Math.max(0, m.breedCd - dt);
    if (m.baby) {
      m.growT = (m.growT ?? BABY_GROW_SECONDS) - dt;
      if (m.growT <= 0) {
        m.baby = false; m.growT = undefined;
        m.group.scale.setScalar(1);
        m.health = baseHealth(m.type);
      }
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
          applyShearedLook(m);
          burst(m.pos.x, m.pos.y + 0.4, m.pos.z, 0x6ab04a);
        }
      }
    }
    // 母鸡下蛋（2-4 分钟一枚，掉落物可投掷）
    if (m.type === 'chicken' && m.dying === undefined) {
      m.eggT = (m.eggT ?? 60 + Math.random() * 120) - dt;
      if (m.eggT <= 0) {
        m.eggT = 120 + Math.random() * 120;
        spawnDrop(m.pos.x + 0.5, m.pos.y + 0.3, m.pos.z + 0.5, IT_EGG);
        playTone(900, 0.07, 'square', 0.05);
      }
    }
    // 附近随机叫声
    m.sndT = (m.sndT ?? 4 + Math.random() * 8) - dt;
    if (m.sndT <= 0) { m.sndT = 6 + Math.random() * 10; if (d2p < 14 * 14 && m.flee <= 0) sndMobAt(m.type, m.pos.x, m.pos.y + 1, m.pos.z, 0.6); }
    // 中毒（D35 喷溅药水/女巫）：每 1.25s 1 点，不致死（官方 Poison：最低留 1 点）
    if ((m.poisonT ?? 0) > 0) {
      m.poisonT = Math.max(0, (m.poisonT ?? 0) - dt);
      m.fireAcc = (m.fireAcc || 0) + dt;
      if (m.fireAcc > 1.25) {
        m.fireAcc = 0;
        if (m.health > 1) m.health -= 1;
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
    // 雪傀儡雨天消融（官方 Snow Golem：露天雨中每秒 1 伤）
    if (m.type === 'snowgolem' && weather === 'rain' && wCur.rain > 0) {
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
      const burnsInSun = ((m.type === 'zombie' && !m.baby) || m.type === 'skeleton') && !m.helmetTier
        || m.type === 'witch' || m.type === 'phantom';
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
        if (m.type === 'zombie' || m.type === 'skeleton') {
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
      const range = m.type === 'zombie' ? ZOMBIE.follow : SKELETON.follow;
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
      const hunting = !spiderPassive && !dead && m.dying === undefined && dist <= range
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
        if (m.type === 'zombie') {
          m.aiState = 'chase';
          m.moving = true;
          if (!m.detourT) m.yaw = Math.atan2(-tdx, -tdz); // 面向目标（绕行中保持绕行朝向）
          // D163 燃烧找荫：非贴身时改朝遮荫格走（官方 Zombie seek shade；近战命中保留）
          if (burning && m.shadeX !== undefined && dist > ZOMBIE.reach + 0.5 && !m.detourT) {
            m.yaw = Math.atan2(-(m.shadeX - m.pos.x), -(m.shadeZ! - m.pos.z));
          }
          m.atkCd = Math.max(0, (m.atkCd || 0) - dt);
          // 近战：必须贴身在命中距离内、有视线、且高度差 < 2 格
          if (meleeHitAllowed(dist, player.pos.y - m.pos.y, los) && m.atkCd <= 0) {
            m.atkCd = ZOMBIE.cooldown;
            m.aiState = 'attack';
            // Day10：近战伤害按官方难度取值（/w/Zombie：简单 2.5 / 普通 3 / 困难 4.5；和平无僵尸）
            damage(mobMeleeDamage('zombie', difficulty), 'causeZombie');
            const dl = Math.max(0.001, Math.hypot(dxp, dzp));
            player.vel.x += dxp / dl * 4; player.vel.z += dzp / dl * 4; player.vel.y = Math.max(player.vel.y, 3);
            sndMobAt('zombie', m.pos.x, m.pos.y + 1, m.pos.z, 0.9);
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
              // D133 官方 Witch：投掷伤害/迟缓/剧毒药水（本项目效果集 → 剧毒 70% / 虚弱 30% 替代迟缓，边界）
              const wPayload = Math.random() < 0.7 ? IT_SPLASH_POISON : IT_SPLASH_WEAKNESS;
              spawnProj('potionSplash', sx + dx3 / dl3 * 0.5, sy2, sz + dz3 / dl3 * 0.5,
                dx3 / dl3 * sp3, dy3 / dl3 * sp3 + 3, dz3 / dl3 * sp3, true, wPayload); // D93：携带物品 id（落地统一按表结算）
              sndMobAt('witch', m.pos.x, m.pos.y + 1, m.pos.z, 0.8);
            }
          } else {
            m.aiState = 'chase';
            m.moving = true;
            if (!m.detourT) m.yaw = Math.atan2(-tdx, -tdz);
          }
        } else {
          // 骷髅：有视线且进入 15 格才停下开火；>16 靠近；<9 后退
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
              spawnArrow(sx + dx3 / dl * 0.7, sy, sz + dz3 / dl * 0.7,
                dx3 / dl * sp + spread * sp, dy3 / dl * sp + dl * SKELETON.lead, dz3 / dl * sp - spread * sp, arrowDmg, true);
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
      } else if (m.timer <= 0) {
        m.aiState = Math.random() < 0.45 ? 'idle' : 'wander';
        if (m.aiState === 'idle') { m.moving = false; m.timer = 1.5 + Math.random() * 2.5; }
        else { m.moving = true; m.yaw = Math.random() * Math.PI * 2; m.timer = 1 + Math.random() * 2.5; }
      }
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
    } else if (m.flee > 0) { m.flee -= dt; m.moving = true; m.aiState = 'flee'; }
    else if (m.timer <= 0) {
      m.aiState = Math.random() < 0.45 ? 'idle' : 'wander';
      if (m.aiState === 'idle') { m.moving = false; m.timer = 1.5 + Math.random() * 2.5; }
      else { m.moving = true; m.yaw = Math.random() * Math.PI * 2; m.timer = 1 + Math.random() * 2.5; }
    }
    let grounded = false;
    // 水中判定（脚部格）：被动生物上浮、敌对生物下沉（官方近似：动物漂浮，僵尸/骷髅在水底行走）
    const inWaterMob = getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y + 0.1), Math.floor(m.pos.z)) === WATER;
    if (m.type === 'phantom') {
      // 幻翼（D72）：飞行——垂直速度由俯冲/盘旋 AI 直接写入 vel.y，不受重力/浮力影响。
      // 蛛网不困任何生物（mob 物理只判 isSolid，COBWEB 非实心），蜘蛛免疫蛛网因此天然成立。
    } else if (m.type === 'boat') {
      // 船（D39）：水面浮力（官方 Boat 漂浮）；离水正常重力
      const inW3 = getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y + 0.1), Math.floor(m.pos.z)) === WATER;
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
      const sp = (m.type === 'villager' ? 1.0 : m.flee > 0 ? 3.4 : m.hostile ? 1.45 : 1.25)
        * (m.baby && m.type === 'zombie' ? BABY_ZOMBIE.speed : 1) // D168 官方 Baby Zombie：移速明显更快
        * (inWaterMob ? 0.55 : 1);
      // 村民恋家：离村太远就往回走
      if (m.type === 'villager' && m.home && m.flee <= 0) {
        const dh = Math.hypot(m.pos.x - m.home.x, m.pos.z - m.home.z);
        if (dh > 14 && !m.detourT) m.yaw = Math.atan2(-(m.home.x - m.pos.x), -(m.home.z - m.pos.z));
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
    const animalCount = mobs.filter(m => m.type !== 'villager' && !m.hostile).length;
    if (animalCount < 8 && gameRules.doMobSpawning) {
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
    // —— D134 掠夺者巡逻队（官方 Pillager Patrol 近似）：全天可生成，每 90-150s 一队 2-3 只，距玩家 24-36 格 ——
    patrolT -= dt;
    if (patrolT <= 0) {
      patrolT = 90 + Math.random() * 60;
      if (gameRules.doMobSpawning && hostileSpawnAllowed() && mobs.filter(m => m.hostile).length < 6 && !dead) {
        const n2 = 2 + (Math.random() * 2 | 0);
        const a2 = Math.random() * Math.PI * 2, d2 = 24 + Math.random() * 12;
        const cx2 = Math.floor(player.pos.x + Math.cos(a2) * d2), cz2 = Math.floor(player.pos.z + Math.sin(a2) * d2);
        for (let k = 0; k < n2; k++) {
          const x2 = cx2 + ((Math.random() * 5) | 0) - 2, z2 = cz2 + ((Math.random() * 5) | 0) - 2;
          const h2 = heightAt(x2, z2);
          if (h2 > SEA + 1 && !isSolid(getBlock(x2, h2 + 1, z2))) {
            const p = spawnMobAt(x2, z2, 'pillager');
            if (k === 0 && Math.random() < 0.3) p.captain = true; // D147：30% 概率队长
          }
        }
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
    if (!dead && !daylight && hostileSpawnAllowed() && hostileCount < 8 && gameRules.doMobSpawning) {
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
          // D168 官方 Baby Zombie：僵尸生成 5% 概率为幼年（更快、不烧日光、不长大）
          const nm = spawnMobAt(x, z, kind, undefined, kind === 'zombie' && Math.random() < BABY_ZOMBIE.chance);
          // D173/D174 官方装备生成（区域难度）：僵尸/骷髅概率戴盔（日光不烧、死亡小概率掉落）
          if (kind === 'zombie' || kind === 'skeleton') {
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
