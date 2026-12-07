/* 我的世界 — 网页版
 * 玩家与物理（移动 / 重力 / 碰撞 / 游泳 / 飞行）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { gameRules, EYE, FAST_FLIGHT_MULT, FLY_BOOST_SPEED, FLY_SPEED, GRAVITY, JUMP_V, PH, PW, SPRINT, T, WALK, _setAttackT, _setDayCount, _setDayTime, _setDrownT, _setFallDist, _setFlying, _setFastFlight, _setHurtT, _setPlayerSprinting, _setRegenT, _setShieldBlocking, _setShieldBlockT, _setStarveT, _setStepAcc, _setSwimAcc, attackT, creative, dayCount, dayTime, dead, drownT, fallDist, fastFlight, flying, fovBase, hurtT, regenT, shieldBlockT, shieldBlocking, starveT, stepAcc, swimAcc } from './config';
import { AIR, COBWEB, ICE, LAVA, OPAQUE, SOLID, WATER, POWDER_SNOW, isBed, isFarmland, isHayBlock, HAY_FALL_DAMAGE_FACTOR, EXT_SOLID, EXT_TOP_HEIGHTS, SOUL_SAND, soulSandSpeedFactor, isScaffolding, isLadder, LADDER_CLIMB_SPEED, isStalagmiteTip, dripstoneFallDamage } from './blocks'; // R78 灵魂沙减速（追加既有已导出符号，零新 import 链） // R79 干草块摔伤 // R85 脚手架 // 第15波梯子/石笋
import { freezeWaterAt } from './frosted_ice'; // R92：冰霜行者生成真霜冰
import { SCAFFOLD_CLIMB_SPEED, SCAFFOLD_SLIDE_SPEED } from './rules/agri_rules'; // R85 脚手架攀爬/缓降
import { addEffect, effectAmp, effectRemaining, jumpBoostMultiplier, maxHealth, slownessFactor, webSpeedFactor } from './effects';
import { updateStats } from './stats';
import { SPAWN } from './worldgen';
import { getBlock, setBlock } from './world';
import { showToast } from './creative';
import { heldItem } from './menus';
import { depthStriderLevel, frostWalkerLevel, respirationLevel, soulSpeedLevel, swiftSneakLevel, wearSoulSpeedBoots, turtleShellEquipped } from './armor';
let turtleShellArmed = true; // 第9波：海龟壳 10s 水下呼吸是否已充能（离水重置）
import { frostWalkerRadius, respirationFactor, soulSpeedFactor, SOUL_SPEED_WEAR_CHANCE, swiftSneakFactor } from './enchants';
import { isWaterSource } from './fluid'; // 第5波冰霜行者：只冻结水源（官方 15w43a 起不含流动水）
import { sprintLatch } from './input';
import { touchMove } from './touch_state';
import { playNoise, sndLand, sndSplash, sndStep } from './audio';
import { damage } from './survival';
import { markSaveDirty } from './savedata';
import { trampleFarmland } from './crops';
import { rideSeatOffset } from './mobrules'; // R86：坐骑鞍座高度（马/骆驼/羊驼）
import { BUBBLE_CACHE_SECONDS, BUBBLE_DOWN_SPEED, BUBBLE_UP_SPEED, bubbleColumnAt, type BubbleDirection } from './rules/bubble_rules'; // 第17波：气泡柱
import { EXHAUSTION_PER_FOOD, jumpExhaustion, movementExhaustion, REGEN_EXHAUSTION_PER_HP } from './rules/exhaustion_rules'; // 第17波：疲劳值完整模型

export { SPAWN };


/* ============================================================
   PLAYER
============================================================ */
export const player = { pos: new THREE.Vector3(8.5, 50, 8.5), vel: new THREE.Vector3(), yaw: 0.65, pitch: -0.12, onGround: false, inWater: false, headInWater: false, health: 20, hunger: 20, saturation: 5, exhaustion: 0, eatT: 0, air: 10 };
/* 饥饿消耗：饱和度先于饥饿值被扣（官方 Hunger：foodSaturationLevel 先耗尽，之后才扣 foodLevel）。 */
export function drainFood(n: number) {
  const s = Math.min(player.saturation, n);
  player.saturation -= s;
  player.hunger = Math.max(0, player.hunger - (n - s));
}
/** 第17波官方疲劳值（/w/Hunger#Exhaustion）：累积 exhaustion，每 4 点折算 1 点饥饿值
 *  （经 drainFood 先扣饱和度）。所有消耗源（移动/跳跃/攻击/受伤/挖方块/回复/饥饿效果）
 *  都走这里；creative/dead 不累积。 */
export function addExhaustion(n: number) {
  if (creative || dead || !(n > 0)) return;
  player.exhaustion += n;
  while (player.exhaustion >= EXHAUSTION_PER_FOOD) {
    player.exhaustion -= EXHAUSTION_PER_FOOD;
    drainFood(1);
  }
}
export const keys: Record<string, boolean> = {};
/* —— 第5波移动附魔运行时状态（模块内，非存档）—— */
let frostLastX = 0, frostLastZ = 0, frostFresh = false; // 冰霜行者：上一次结冰扫描点（移动 ≥0.5 格才扫）
let soulSpeedAcc = 0; // 灵魂疾行：踩过灵魂沙的距离累计（每满 1 格判一次磨损）
// 重生点：默认出生点；睡床可改（存档系统持久化）
export let respawnPos: { x: number, y: number, z: number } | null = null;
export function setRespawnPos(v: { x: number; y: number; z: number } | null) { respawnPos = v ? { x: v.x, y: v.y, z: v.z } : null; }
export const KEY_ALIAS: Record<string, string> = { ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD' };
let lavaT = 0; // 熔岩灼烧计时（与 drownT 同类的模块内累计器）
let bubbleDir: BubbleDirection = null; // 第17波：当前气泡柱方向（0.25s 缓存）
let bubbleCacheT = 0;
/**
 * 重生时复位玩家侧瞬时 / 环境累加器（FND-E-001 / FND-E-008）：
 * 避免上一世的受伤红闪、攻击摆臂、举盾态、进食/着地/涉水/熔岩灼烧/步频划水计时残留到复活后。
 * 生命 / 饥饿 / 饱和 / 疲劳 / 氧气 / 速度 / 跌落距离由 survival.respawn 另行重置。
 */
export function resetPlayerTransient(): void {
  player.onGround = false;
  player.inWater = false;
  player.headInWater = false;
  player.eatT = 0;
  lavaT = 0;
  _setStepAcc(0);
  _setSwimAcc(0);
  _setDrownT(0);
  _setRegenT(0);
  _setStarveT(0);
  _setHurtT(0);
  _setAttackT(0);
  _setShieldBlocking(false);
  _setShieldBlockT(0);
}
/** 诊断/测试钩子：读取玩家侧瞬态累加器快照（FND-E-001/008 回归断言用，正常流程不依赖）。 */
export function playerTransientSnapshot() {
  return {
    eatT: player.eatT, onGround: player.onGround, inWater: player.inWater, headInWater: player.headInWater,
    lavaT, stepAcc, swimAcc, drownT, regenT, starveT, hurtT, attackT, shieldBlocking, shieldBlockT,
  };
}
player.pos.set(SPAWN.x, SPAWN.y + 0.02, SPAWN.z);

export function isSolid(b: number) { return b > 255 ? EXT_SOLID.has(b) : SOLID[b] === 1; } // ext 旁表方块（D463）

/* —— 床几何共享表（纯函数、零 DOM；契约测试 node 直跑，网格路径与碰撞共用）——
 * 官方 Bed：碰撞箱 9/16 格高（0.5625）。WASM 内核侧由 rust 按 ID 硬判
 * （rust/mcvoxel/src/mesher.rs is_bed_id），本模块是 JS 侧唯一权威定义。 */
export const BED_TOP_HEIGHT = 0.5625;
/** 落在床上的摔落伤害系数（官方 wiki Bed：fall damage halved）。 */
export const BED_FALL_DAMAGE_FACTOR = 0.5;
/** 方块顶面高度（碰撞用）：非实心 0、床 9/16、其余实心 1。 */
export function blockTopHeight(b: number): number {
  // ext 旁表方块（>255）不在 u8 SOLID 表里，走 EXT_SOLID 判定；否则顶面高度为 0
  // 会让玩家直接穿过粘液块/蜂蜜块/锻造台等所有 ext 实心方块（R40 落地测试捕获）。
  if (b > 255) {
    // R41 部分顶面高度：阳光探测器官方 3/8（渲染盒同高）；其余 ext 实心整格
    const partial = EXT_TOP_HEIGHTS.get(b);
    if (partial !== undefined) return partial;
    return EXT_SOLID.has(b) ? 1 : 0;
  }
  if (SOLID[b] !== 1) return 0;
  return isBed(b) ? BED_TOP_HEIGHT : 1;
}
/** 网格面剔除谓词（JS/WASM 两路径同语义）：邻居不透明且不是床时才剔除本面。
 *  床只占下方 9/16、其上 7/16 是空气——邻居是床时必须照画本面，
 *  否则床侧上方 7/16 空隙会露出「看穿世界」的洞。 */
export function opaqueCullNeighbor(nb: number): boolean {
  return OPAQUE[nb] === 1 && !isBed(nb);
}

/* R90 脚手架顶面单向碰撞：规则在 scaffold_rules.ts（纯函数 scaffoldLanding），经 globalThis
 * 钩子消费——同 sticky_rules 约定，避免给 player.ts 新增 import 打断 test/contracts 的
 * STUB_SOURCE 硬拷贝桩。模块未加载时按非实心处理（脚手架仍可穿过，退化为旧语义）。 */
const SCAFFOLD_LANDING_KEY = '__mcScaffoldLanding';
type ScaffoldLandingFn = (prevFeetY: number, blockY: number, delta: number) => boolean;

// 潜行边缘保护：脚下四角是否有支撑（脚手架顶面可站立，同样提供支撑）
// 四角偏移提为模块常量：原先每次调用都新建嵌套数组（潜行时每物理步 2 次）
const GROUND_OFFSETS: ReadonlyArray<readonly [number, number]> = [[-PW, -PW], [PW, -PW], [-PW, PW], [PW, PW]];
function groundBelow() {
  const p = player.pos;
  const y = Math.floor(p.y - 0.6);
  for (const [ox, oz] of GROUND_OFFSETS) {
    const b = getBlock(Math.floor(p.x + ox), y, Math.floor(p.z + oz));
    if (isSolid(b) || isScaffolding(b)) return true;
  }
  return false;
}

function moveAxis(axis: 'x' | 'y' | 'z', delta: number) {
  if (!delta) return;
  const p = player.pos;
  const prevFeetY = p.y; // 脚手架落点判定：移动前脚底高度
  p[axis] += delta;
  const x0 = Math.floor(p.x - PW), x1 = Math.floor(p.x + PW - 1e-7);
  const y0 = Math.floor(p.y), y1 = Math.floor(p.y + PH - 1e-7);
  const z0 = Math.floor(p.z - PW), z1 = Math.floor(p.z + PW - 1e-7);
  // 脚手架钩子只在「向下移动」时查找（向上的内部攀爬/水平穿行不碰撞）
  const scaffoldLandingFn = axis === 'y' && delta < 0
    ? (globalThis as Record<string, unknown>)[SCAFFOLD_LANDING_KEY] as ScaffoldLandingFn | undefined
    : undefined;
  for (let vy = y0; vy <= y1; vy++) for (let vz = z0; vz <= z1; vz++) for (let vx = x0; vx <= x1; vx++) {
    const b = getBlock(vx, vy, vz);
    if (isScaffolding(b)) {
      // 官方：脚手架只有顶面碰撞，侧面/下方可穿过（内部攀爬由 physicsStep 的 inScaffold 分支处理）。
      // 仅当向下移动、且移动前脚底不低于该格顶面时才落地；否则继续穿越。
      if (scaffoldLandingFn && scaffoldLandingFn(prevFeetY, vy, delta)) {
        p.y = vy + 1; player.onGround = true; player.vel.y = 0;
        return;
      }
      continue;
    }
    if (!isSolid(b)) continue;
    const top = vy + blockTopHeight(b); // 顶面高度：床 9/16、其余实心 1
    if (axis === 'y') {
      if (delta < 0) {
        // 脚部仍高于顶面（床顶 9/16 之上的 7/16 空气层）：本帧尚未落到床面，继续下落
        if (p.y > top) continue;
        p.y = top; player.onGround = true;
      } else { p.y = vy - PH - 0.001; }
      player.vel.y = 0;
    } else {
      // 水平：脚部已不低于格顶时不碰撞（床 9/16 可被走上/跳越；整格块 top=vy+1 行为不变——
      // 站在床面上时脚部格 y0=床格，若按全格碰撞会把站在床上的玩家水平推出）
      if (p.y >= top - 1e-4) continue;
      if (axis === 'x') {
        if (delta > 0) p.x = vx - PW - 0.001; else p.x = vx + 1 + PW + 0.001;
        player.vel.x = 0;
      } else {
        if (delta > 0) p.z = vz - PW - 0.001; else p.z = vz + 1 + PW + 0.001;
        player.vel.z = 0;
      }
    }
    return;
  }
}

/** 高速飞行碰撞子步：单步子位移上限 0.35 格（与既有加速飞行 21 m/s × 1/60 ≈ 0.35 格/步同口径）。
 *  极速飞行 105 m/s 单步位移达 1.75 格，整步只查落点 AABB 会穿透薄墙；
 *  按上限拆子步后逐子步走同一轴碰撞（moveAxis），避免穿墙，也避免单次大位移造成的贴墙抖动。 */
const FLIGHT_SUBSTEP_MAX = 0.35;
function moveAxisSubdivided(axis: 'x' | 'y' | 'z', delta: number): void {
  if (!delta) return;
  const n = Math.max(1, Math.ceil(Math.abs(delta) / FLIGHT_SUBSTEP_MAX));
  const part = delta / n;
  for (let i = 0; i < n; i++) moveAxis(axis, part);
}

/** 第5波冰霜行者结冰（官方 /w/Frost_Walker）：以脚下层为基准、半径 = 等级 + 2 的方形范围内，
 *  把「水源 + 上方空气」的水冻结为冰。只冻结水源（官方 15w43a 起不含流动水，isWaterSource 判定）。
 *  调用频率由移动门控（≥0.5 格才扫一次）——事件驱动，无周期对账。
 *  R92：改为真实霜冰 FROSTED_ICE（独立方块 + 图集 710），由 frosted_ice.updateFrostedIce
 *  在 5s 未再次踩踏后融回 WATER（官方 4-7s 渐融口径的单阶段近似）。 */
function freezeWaterAround(level: number): void {
  const r = frostWalkerRadius(level);
  const y0 = Math.floor(player.pos.y - 0.1); // 与落地判定同层：脚下这一层的水源
  const x0 = Math.floor(player.pos.x), z0 = Math.floor(player.pos.z);
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    const bx = x0 + dx, bz = z0 + dz;
    if (getBlock(bx, y0, bz) !== WATER) continue;
    if (getBlock(bx, y0 + 1, bz) !== AIR) continue; // 官方：水面必须为空气
    if (!isWaterSource(bx, y0, bz)) continue;      // 官方 15w43a：只冻结水源
    freezeWaterAt(bx, y0, bz); // R92：真霜冰（5s 后融回水）
  }
}

export function physicsStep(dt: number) {
  if (gameRules.doDaylightCycle) {
    const nextTime = (dayTime + dt * 20) % 24000;
    if (nextTime < dayTime) _setDayCount(dayCount + 1); // 跨日（村民每日补货）
    _setDayTime(nextTime); // 20 tick / 秒；/gamerule doDaylightCycle 可停
  } else _setDayTime(dayTime);
  // 极速飞行状态自愈：非创造 / 未飞行 / 死亡时一律复位（退出创造、落地退出飞行、死亡、读档等路径兜底）。
  if (!creative || !flying || dead) _setFastFlight(false);
  if (dead) return;
  updateStats(dt, player.pos.x, player.pos.z); // 统计（D41）：时长+步行距离
  // 骑乘（D38/D39）：载具物理接管（entities.updateMobs 驱动），玩家位置跟随鞍座
  const ride = (globalThis as { __mcRiding?: () => { type?: string; pos: { x: number; y: number; z: number }; vel: { x: number; y: number; z: number } } | null }).__mcRiding?.() ?? null;
  if (ride) {
    player.pos.x = ride.pos.x; player.pos.y = ride.pos.y + rideSeatOffset(ride.type ?? ''); player.pos.z = ride.pos.z;
    player.vel.x = ride.vel.x; player.vel.y = ride.vel.y; player.vel.z = ride.vel.z;
    player.onGround = false; player.inWater = false;
    _setFallDist(0); _setDrownT(0); player.air = 10;
    return;
  }
  const keyF = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const keyS = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const f = Math.abs(touchMove.forward) > Math.abs(keyF) ? touchMove.forward : keyF;
  const s = Math.abs(touchMove.strafe) > Math.abs(keyS) ? touchMove.strafe : keyS;
  const len = Math.min(1, Math.hypot(f, s));
  let wx = 0, wz = 0;
  if (len > 0) {
    const sinY = Math.sin(player.yaw), cosY = Math.cos(player.yaw);
    const rawLen = Math.hypot(f, s);
    wx = (f * -sinY + s * cosY) / rawLen * len;
    wz = (f * -cosY + s * -sinY) / rawLen * len;
  }
  const startX = player.pos.x, startZ = player.pos.z; // 第17波：位移 → 疲劳值
  const feetB = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 0.4), Math.floor(player.pos.z));
  const wasWater = player.inWater;
  player.inWater = feetB === WATER;
  // 第17波气泡柱：仅在水中向下找源方块（灵魂沙↑ / 岩浆块↓），0.25s 缓存避免每帧列扫描。
  if (player.inWater) {
    bubbleCacheT -= dt;
    if (bubbleCacheT <= 0) {
      bubbleCacheT = BUBBLE_CACHE_SECONDS;
      bubbleDir = bubbleColumnAt(getBlock, Math.floor(player.pos.x), Math.floor(player.pos.y + 0.4), Math.floor(player.pos.z));
    }
  } else { bubbleDir = null; bubbleCacheT = 0; }
  // R85 脚手架：脚部或身体格为脚手架 → 空格上爬 / 潜行下降 / 默认缓降（官方 Scaffolding 攀爬语义；
  // 顶面站立碰撞为整格近似的边界见 alignment）。
  const inScaffold = isScaffolding(feetB)
    || isScaffolding(getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 1.2), Math.floor(player.pos.z)));
  // 第15波梯子：脚部/身体格为梯子 → 空格上爬 / Shift 下降 / 前进向上 / 静止悬挂（官方 2.35 格/秒）
  const inLadder = isLadder(feetB)
    || isLadder(getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 1.2), Math.floor(player.pos.z)));

  if (creative && flying) {
    // —— 创造飞行：Shift 向前加速，Shift+空格快速上升，Ctrl 保留为下降 ——
    const shift = keys.ShiftLeft || keys.ShiftRight || touchMove.sprint;
    const ctrl = keys.ControlLeft || keys.ControlRight || touchMove.sneak;
    const boosted = shift || ctrl;
    const baseFs = boosted ? FLY_BOOST_SPEED : FLY_SPEED;
    // 极速飞行（X / 触屏按钮切换）：开启后水平目标速度严格取加速飞行 ×5；
    // 未开启时普通飞行 / 加速飞行数值与既有实现完全一致。
    const fs = fastFlight ? FLY_BOOST_SPEED * FAST_FLIGHT_MULT : baseFs;
    player.vel.x += (wx * fs - player.vel.x) * Math.min(1, 8 * dt);
    player.vel.z += (wz * fs - player.vel.z) * Math.min(1, 8 * dt);
    const vyBase = keys.Space ? (shift ? 13.5 : 7.5) : (ctrl && !shift ? -7.5 : 0);
    const vy = fastFlight ? vyBase * FAST_FLIGHT_MULT : vyBase;
    player.vel.y += (vy - player.vel.y) * Math.min(1, 8 * dt);
    moveAxisSubdivided('x', player.vel.x * dt);
    moveAxisSubdivided('z', player.vel.z * dt);
    player.onGround = false;
    const descending = player.vel.y < 0;
    moveAxisSubdivided('y', player.vel.y * dt);
    player.inWater = false;
    // 极速飞行：视场比基准再放大 4°（速度感 + 前方更远），但不进入 90°+ 的鱼眼区。
    targetFov = fs > 11 ? Math.min(88, fovBase + 4) : fovBase;
    if (player.onGround && descending) { _setFlying(false); showToast(T('toastFlyLand')); }
    markSaveDirty();
    return;
  }

  // —— 键位：Shift 向前加速；Ctrl 和双击 W 作为兼容疾跑键 ——
  // 速度效果（官方 Speed I = +20%/级）
  const speedEffectFactor = () => effectRemaining('speed') > 0 ? 1 + 0.2 * (1 + effectAmp('speed')) : 1;
  const sneaking = touchMove.sneak;
  // 官方 Hunger：饥饿值 ≤ 6 时无法疾跑
  // 官方 Shield：举盾时移动降到潜行速度，且不能疾跑
  // 第6波官方 Blindness：失明禁用疾跑（/w/Blindness）
  const sprinting = !sneaking && !shieldBlocking && player.hunger > 6 && effectRemaining('blindness') <= 0 && (keys.ShiftLeft || keys.ShiftRight || keys.ControlLeft || keys.ControlRight || sprintLatch || touchMove.sprint) && f > 0;
  _setPlayerSprinting(sprinting); // 第5波：暴击判定（interaction）要读「本帧是否疾跑」
  // 脚下方块决定摩擦力
  const underB = player.onGround ? getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.1), Math.floor(player.pos.z)) : 0;
  // 进食时移动速度大幅降低（官方 Food：Eating also slows the user significantly，为原速的 20%）；
  // 盾牌格挡中使用减速 50%（D63：官方 Shield 使用中减速，取 50% 近似官方阻挡姿态）
  const useFactor = (player.eatT > 0 ? 0.2 : 1) * (shieldBlocking ? 0.5 : 1) * speedEffectFactor();
  // 蛛网（Day33）：身体任一格处于蛛网 → 强减速（官方：web slows to ~5% 且免摔落伤害）
  const inWeb = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 0.5), Math.floor(player.pos.z)) === COBWEB
    || getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 1.5), Math.floor(player.pos.z)) === COBWEB;
  // 第16波 细雪：身体处于细雪 → 水平移速 ×0.4（官方 /w/Powder_Snow 的减速近似）
  const inPowder = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 0.2), Math.floor(player.pos.z)) === POWDER_SNOW
    || getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 1.0), Math.floor(player.pos.z)) === POWDER_SNOW;
  // D203 官方 Slowness：移速 ×(1 − 15%/级)（IV −60% 下限 0.4）
  const slowK = effectRemaining('slowness') > 0 ? slownessFactor(effectAmp('slowness')) : 1;
  // R36 深海探索者（官方 /w/Depth_Strider：每级减免 30% 水中减速）
  // 水中速度 = 陆地步速 −（陆地步速 − 现状水中速度 3.1）× 保留乘数
  // 保留乘数 = 1 − 30%×级（0 级 = 1 → 水速仍为 3.1；III 级 = 0.1 ≈ 陆地步速）
  // 此前把「等级」直接当乘数：0 级 → 3.1×0 = 0 → 没穿附魔鞋时水下完全无法移动。
  const dsLv = depthStriderLevel();
  const dsMul = 1 - 0.3 * Math.max(0, dsLv);
  const waterSpeed = WALK - (WALK - 3.1) * dsMul;
  // 第5波官方灵魂疾行（/w/Soul_Speed）：灵魂沙上方移速 ×(1.3 + 0.105×等级)，替代灵魂沙减速 ×0.4
  const soulSpeedLv = soulSpeedLevel();
  const soulK = underB === SOUL_SAND && soulSpeedLv > 0 ? soulSpeedFactor(soulSpeedLv) : soulSandSpeedFactor(underB);
  // 第5波官方迅捷潜行（/w/Swift_Sneak）：潜行速度每级 +15% 步行速度比例（举盾的 1.3 不享受——官方只作用于潜行）
  const sneakK = sneaking ? swiftSneakFactor(swiftSneakLevel()) : 1;
  // R40 粘液/蜂蜜块顶部减速（官方 Slime 1.359 m/s ≈ -70%、Honey 2.508 m/s ≈ -60%）。
  // 规则走 globalThis 钩子：契约的 STUB_SOURCE 是硬拷贝，给 player.ts 新增 import 会打断所有桩。
  const SR = (globalThis as Record<string, unknown>).__mcStickyRules as {
    stickyWalkFactor: (t: number) => number; stickyJumpFactor: (t: number) => number;
    stickyFallFactor: (t: number) => number; slimeBounceVelocity: (v: number, sneak: boolean) => number;
    SLIME_BLOCK: number; HONEY_BLOCK: number; HONEY_SLIDE_MAX_FALL: number;
  } | undefined;
  const groundFactor = SR ? SR.stickyWalkFactor(underB) : 1;
  const speed = ((sneaking || shieldBlocking) ? 1.3 * sneakK : player.inWater ? waterSpeed : (sprinting ? SPRINT : WALK)) * (inWeb ? webSpeedFactor(effectRemaining('weaving') > 0) : 1) * useFactor * slowK * groundFactor * soulK * (inPowder ? 0.4 : 1) * (player.inWater && effectRemaining('dolphins_grace') > 0 ? 1.75 : 1); // 第6波盘丝：蛛网减速 -25% // R80 海豚的恩惠：游泳 ×1.75（官方 Dolphin's Grace，effect 由 entities 海豚授予）
  const accel = player.inWater ? 8 : underB === ICE ? 2.2 : (player.onGround ? 22 : 5.5); // 冰面极滑
  player.vel.x += (wx * speed - player.vel.x) * Math.min(1, accel * dt);
  player.vel.z += (wz * speed - player.vel.z) * Math.min(1, accel * dt);

  if (player.inWater) {
    player.vel.y -= 14 * dt;
    if (player.vel.y < -4) player.vel.y = -4;
    if (keys.Space) player.vel.y += (4.6 - player.vel.y) * Math.min(1, 9 * dt);
    // 第17波气泡柱：向上托举 / 向下吸附（目标速度式，避免瞬间弹射）
    if (bubbleDir === 'up') player.vel.y += (BUBBLE_UP_SPEED - player.vel.y) * Math.min(1, 8 * dt);
    else if (bubbleDir === 'down') player.vel.y += (BUBBLE_DOWN_SPEED - player.vel.y) * Math.min(1, 8 * dt);
    if (bubbleDir) _setFallDist(0);
  } else if (inScaffold) {
    _setFallDist(0);
    if (keys.Space) player.vel.y = SCAFFOLD_CLIMB_SPEED;
    else if (keys.ControlLeft || keys.ControlRight || touchMove.sneak) player.vel.y = -SCAFFOLD_CLIMB_SPEED;
    else player.vel.y = Math.max(player.vel.y - GRAVITY * dt, -SCAFFOLD_SLIDE_SPEED);
  } else if (inLadder) {
    // 第15波梯子（官方 /w/Ladder）：空格上爬 / Shift 下降 / 按前进向上 / 无输入悬挂
    _setFallDist(0);
    if (keys.Space) player.vel.y = LADDER_CLIMB_SPEED;
    else if (keys.ControlLeft || keys.ControlRight || touchMove.sneak) player.vel.y = -LADDER_CLIMB_SPEED;
    else if (f > 0) player.vel.y = LADDER_CLIMB_SPEED;
    else player.vel.y = 0;
  } else {
    player.vel.y -= GRAVITY * dt;
    // D199 官方 Slow Falling：下落终端速度大幅降低（官方近似 -3 格/秒），摔落伤害在 damage 处归零
    if (player.vel.y < -70) player.vel.y = -70;
    if (effectRemaining('slowFalling') > 0 && player.vel.y < -3) player.vel.y = -3;
    if (keys.Space && player.onGround) {
      // D200 官方 Jump Boost：跳高 1.25 → 1.83（I），v ∝ √h → ×(1 + 21%/级)
      // R40 蜂蜜块跳跃抑制（官方：1¼ 格 → 3/16 格，v ∝ √h → ×0.387）
      player.vel.y = JUMP_V * (effectRemaining('jumpBoost') > 0 ? jumpBoostMultiplier(effectAmp('jumpBoost')) : 1)
        * (SR ? SR.stickyJumpFactor(underB) : 1);
      player.onGround = false; if (!creative) addExhaustion(jumpExhaustion(sprinting));
    }
  }

  const pvx = player.vel.x, pvz = player.vel.z;
  if (sneaking && player.onGround) {
    // 潜行边缘保护：移动后若脚下无支撑则回退（不会摔下悬崖）
    const ox = player.pos.x, oz = player.pos.z;
    moveAxis('x', player.vel.x * dt);
    if (!groundBelow()) { player.pos.x = ox; player.vel.x = 0; }
    moveAxis('z', player.vel.z * dt);
    if (!groundBelow()) { player.pos.z = oz; player.vel.z = 0; }
  } else {
    moveAxis('x', player.vel.x * dt);
    moveAxis('z', player.vel.z * dt);
  }
  // 自动跳跃：前进被 1 格高的障碍挡住时自动跳上去（2 格以上不触发）
  if (len > 0 && player.onGround && !sneaking && (pvx !== player.vel.x || pvz !== player.vel.z)) {
    const fx2 = Math.floor(player.pos.x + wx * 0.7), fz2 = Math.floor(player.pos.z + wz * 0.7);
    const fy = Math.floor(player.pos.y + 0.1);
    if (isSolid(getBlock(fx2, fy, fz2)) && !isSolid(getBlock(fx2, fy + 1, fz2)) && !isSolid(getBlock(fx2, fy + 2, fz2))) {
      player.vel.y = JUMP_V * 0.9;
    }
  }
  // 游向岸边被挡住时自动跃出水面（可跳上岸）
  if (player.inWater && len > 0 && (pvx !== player.vel.x || pvz !== player.vel.z)) {
    const fx2 = Math.floor(player.pos.x + wx * 0.8), fz2 = Math.floor(player.pos.z + wz * 0.8);
    if (getBlock(fx2, Math.floor(player.pos.y + 1.3), fz2) === AIR) player.vel.y = Math.max(player.vel.y, 6.6);
  }
  const wasGround = player.onGround, fallV = player.vel.y;
  player.onGround = false;
  moveAxis('y', player.vel.y * dt);

  // 脚步声 / 落地声 / 入水出水水花 / 划水声
  const hsp = Math.hypot(player.vel.x, player.vel.z);
  if (player.onGround && hsp > 0.8) {
    _setStepAcc(stepAcc + hsp * dt);
    if (stepAcc > 2.1) {
      _setStepAcc(0);
      sndStep(getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.6), Math.floor(player.pos.z)));
    }
  }
  if (player.inWater && hsp > 1.2) {
    _setSwimAcc(swimAcc + hsp * dt);
    if (swimAcc > 1.8) { _setSwimAcc(0); playNoise(0.16, 'bandpass', 560, 0.06, 0.8, 1300); }
  }
  if (!wasGround && player.onGround && fallV < -9) sndLand(-fallV);
  if (!wasWater && player.inWater) sndSplash(Math.min(1, 0.3 + Math.max(0, -fallV) / 16));
  if (wasWater && !player.inWater) sndSplash(0.45);

  // —— 耕地踩踏：落到耕地上按坠落距离概率退化为泥土（官方：chance = fallDistance - 0.5；潜行免疫；创造模式不累积坠落距离故不触发）——
  if (!wasGround && player.onGround && fallDist > 0.5 && Math.random() < fallDist - 0.5 && !(keys.ControlLeft || keys.ControlRight || touchMove.sneak)) {
    const tx = Math.floor(player.pos.x), ty = Math.floor(player.pos.y - 0.1), tz = Math.floor(player.pos.z);
    if (isFarmland(getBlock(tx, ty, tz))) trampleFarmland(tx, ty, tz);
  }

  // —— 第5波移动附魔（官方 /w/Soul_Speed 靴子磨损 + /w/Frost_Walker 水面结冰）——
  {
    const hspWalk = Math.hypot(player.vel.x, player.vel.z);
    if (!creative && player.onGround && underB === SOUL_SAND && soulSpeedLv > 0 && hspWalk > 0.1) {
      soulSpeedAcc += hspWalk * dt;
      while (soulSpeedAcc >= 1) { soulSpeedAcc -= 1; if (wearSoulSpeedBoots()) markSaveDirty(); } // 每满 1 格判 4% 磨损
    } else soulSpeedAcc = 0;
    const fwLv = frostWalkerLevel();
    if (fwLv <= 0 || !player.onGround || player.inWater) frostFresh = false; // 离地/下水后重置扫描点
    else {
      const moved = Math.hypot(player.pos.x - frostLastX, player.pos.z - frostLastZ);
      if (!frostFresh || moved >= 0.5) { // 移动 ≥0.5 格才扫一次（事件驱动，无周期对账）
        frostLastX = player.pos.x; frostLastZ = player.pos.z; frostFresh = true;
        freezeWaterAround(fwLv);
      }
    }
  }

  // —— 第17波官方疲劳值：按实际水平位移累积（疾跑 0.1/格、游泳/行走 0.01/格）——
  if (!creative) {
    const moved = Math.hypot(player.pos.x - startX, player.pos.z - startZ);
    if (moved > 0) addExhaustion(movementExhaustion(moved, sprinting, player.inWater));
  }
  // —— 生存状态：摔落伤害 / 溺水 / 饥饿 / 回复 ——
  if (!creative) {
    const holdFeather = (h => h && h.kind === 'feather')(heldItem());
    if (!player.onGround && player.vel.y < 0 && !player.inWater) {
      if (holdFeather && player.vel.y < -9) player.vel.y = -9; // 手持羽毛：缓降（滑翔伞式）
      if (getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 0.5), Math.floor(player.pos.z)) === COBWEB) { player.vel.y = Math.max(player.vel.y, -0.4); _setFallDist(0); } // 蛛网缓降（官方 web 限速）
      // 第16波 细雪：下陷减速 + 摔落伤害归零（官方 /w/Powder_Snow "negates fall damage"）
      {
        const fx = Math.floor(player.pos.x), fz = Math.floor(player.pos.z);
        if (getBlock(fx, Math.floor(player.pos.y + 0.2), fz) === POWDER_SNOW
          || getBlock(fx, Math.floor(player.pos.y + 1.0), fz) === POWDER_SNOW) {
          player.vel.y = Math.max(player.vel.y, -2.2);
          _setFallDist(0);
        }
      }
      // R40 蜂蜜块侧面：贴着侧面下滑时限速（官方「slide down at a slow speed and do not take fall damage」）
      let honeySlide = false;
      if (SR && player.vel.y < -SR.HONEY_SLIDE_MAX_FALL) {
        const bx = Math.floor(player.pos.x), by = Math.floor(player.pos.y + 0.9), bz = Math.floor(player.pos.z);
        honeySlide = getBlock(bx + 1, by, bz) === SR.HONEY_BLOCK || getBlock(bx - 1, by, bz) === SR.HONEY_BLOCK
          || getBlock(bx, by, bz + 1) === SR.HONEY_BLOCK || getBlock(bx, by, bz - 1) === SR.HONEY_BLOCK;
        if (honeySlide) player.vel.y = -SR.HONEY_SLIDE_MAX_FALL;
      }
      if (honeySlide) _setFallDist(0); // 贴侧面下滑全程不计坠落距离 → 落地不结算摔伤
      else _setFallDist(fallDist - player.vel.y * dt * (holdFeather ? 0.5 : 1)); // 羽毛再减半摔落累积
    }
    if (player.inWater || flying) _setFallDist(0);
    const landedInWeb = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.1), Math.floor(player.pos.z)) === COBWEB;
    // R40 落地交互（官方 /w/Slime_Block 完全免摔伤并按落下速度反弹、潜行不反弹仍免伤；
    //   /w/Honey_Block 摔落伤害 -80%；两者经 globalThis 钩子取纯规则，避免打断契约桩）。
    const landB = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.1), Math.floor(player.pos.z));
    const srFall = SR ? SR.stickyFallFactor(landB) : 1;
    if (player.onGround && fallDist > 3.5 && !landedInWeb && effectRemaining('slowFalling') <= 0 && srFall > 0) { // D199 官方：缓降摔落伤害归零
      // 官方彩蛋（wiki Bed）：落在床上摔落伤害减半（落点判定与耕地踩踏同式：脚下方块 y-0.1）；
      // R79 官方干草块（/w/Hay_Block）："Falling onto a hay bale reduces the fall damage by 80%"
      // → 摔落伤害 ×0.2（HAY_FALL_DAMAGE_FACTOR，BED 同款落点判定）。
      const base = Math.floor(fallDist - 3);
      const fallBase = isBed(landB) ? base * BED_FALL_DAMAGE_FACTOR : isHayBlock(landB) ? base * HAY_FALL_DAMAGE_FACTOR : base;
      damage(fallBase * srFall, 'causeFall');
    }
    // 第15波：落到上指滴水石锥尖端 → 额外穿刺伤害（官方 /w/Pointed_Dripstone：
    // 总摔落伤害按 floor(2×坠落−1) 口径；本项目作为独立附加伤害，与普通摔落并存——边界见 alignment）。
    if (player.onGround && !wasGround && isStalagmiteTip(landB) && fallDist > 0.1) {
      damage(dripstoneFallDamage(fallDist), 'causeFall');
    }
    // 粘液块反弹：只在「刚落地」那一帧生效，弹起后立刻清坠落距离（否则会重复结算伤害）。
    if (SR && player.onGround && !wasGround && landB === SR.SLIME_BLOCK && !creative) {
      const bounce = SR.slimeBounceVelocity(Math.max(0, -fallV), sneaking || keys.ControlLeft || keys.ControlRight || touchMove.sneak);
      if (bounce > 0) { player.vel.y = bounce; player.onGround = false; }
    }
    if (player.onGround) _setFallDist(0);
    if (player.headInWater) {
      // 第9波：海龟壳（官方 /w/Turtle_Shell）——入水时获得 10s 水下呼吸，离水后重新充能。
      // 简化：一次性触发 10s 效果，水下耗尽后不再循环刷新（官方计时器只在水中递减）。
      if (turtleShellArmed && turtleShellEquipped() && effectRemaining('waterBreathing') < 1) { addEffect('waterBreathing', 10, 0); turtleShellArmed = false; }
      // D197 官方 Water Breathing：「The oxygen bar does not decrease when underwater」
      // 第6波潮涌能量：同样提供水下呼吸（官方 Conduit Power 含 Water Breathing 效果）
      if (bubbleDir) { player.air = 10; _setDrownT(0); } // 第17波：气泡柱补氧（官方 Bubble Column 回氧）
      else if (effectRemaining('waterBreathing') > 0 || effectRemaining('conduitPower') > 0) { player.air = 10; _setDrownT(0); }
      else {
        // 水下呼吸（Respiration）：氧气时长 = 1.5s × (1 + 等级)（官方每级延长 15s）
        player.air = Math.max(0, player.air - dt / (1.5 * respirationFactor(respirationLevel())));
        if (player.air <= 0) { _setDrownT(drownT + dt); if (drownT > 1) { _setDrownT(0); damage(1, 'causeDrown'); } }
      }
    } else { player.air = Math.min(10, player.air + dt * 4); _setDrownT(0); turtleShellArmed = true; }
    // 熔岩灼烧：站入（脚下 0.4 格）或站在熔岩面上（y-0.1 格）时周期性掉血（复用溺水/摔落的计周期伤害模式）
    if (feetB === LAVA || underB === LAVA) {
      lavaT += dt;
      if (lavaT >= 0.5) { lavaT = 0; damage(3, 'causeLava'); playNoise(0.2, 'lowpass', 320, 0.12, 0.7); }
    } else lavaT = 0;
    // 疲劳值已覆盖移动/跳跃/攻击/受伤/挖掘/回复（第17波完整模型）；站立不再凭空掉饥饿。
    if ((player.hunger >= 18) && player.health < maxHealth()) {
      // 官方 Hunger：饥饿值 20 且仍有饱和度时每 0.5s 回 1 点；18–19 时每 4s 回 1 点
      _setRegenT(regenT + dt);
      const regenGap = player.hunger >= 20 && player.saturation > 0 ? 0.5 : 4;
      if (regenT > regenGap) { _setRegenT(0); player.health = Math.min(maxHealth(), player.health + 1); addExhaustion(REGEN_EXHAUSTION_PER_HP); }
    } else if (player.hunger <= 0) {
      _setStarveT(starveT + dt);
      if (starveT > 4) { _setStarveT(0); if (player.health > 2) damage(1, 'causeStarve'); }
    }
  } else { _setFallDist(0); player.air = 10; }

  const eyeB = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + EYE), Math.floor(player.pos.z));
  player.headInWater = eyeB === WATER;
  // 疾跑视场只加 6°（80 → 86）：基准已抬到人眼舒适视野，再叠加旧的 +8 会到 88+，
  // 16:9 下水平超过 120°，边缘拉伸明显、反而降低远处可读性。
  targetFov = sprinting && !player.inWater ? Math.min(88, fovBase + 6) : fovBase;
  // Movement, hunger and air are part of the save snapshot. Mark once per
  // simulation step so autosave cannot clear a snapshot while it is changing.
  markSaveDirty();
}
export let targetFov = fovBase;
