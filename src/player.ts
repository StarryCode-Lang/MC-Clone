/* 我的世界 — 网页版
 * 玩家与物理（移动 / 重力 / 碰撞 / 游泳 / 飞行）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { gameRules, EYE, GRAVITY, JUMP_V, PH, PW, SPRINT, T, WALK, _setDayCount, _setDayTime, _setDrownT, _setFallDist, _setFlying, _setRegenT, _setStarveT, _setStepAcc, _setSwimAcc, creative, dayCount, dayTime, dead, drownT, fallDist, flying, fovBase, regenT, shieldBlocking, starveT, stepAcc, swimAcc } from './config';
import { AIR, COBWEB, ICE, LAVA, OPAQUE, SOLID, WATER, isBed, isFarmland , EXT_SOLID, EXT_TOP_HEIGHTS, soulSandSpeedFactor } from './blocks'; // R78 灵魂沙减速（追加既有已导出符号，零新 import 链）
import { effectAmp, effectRemaining, jumpBoostMultiplier, slownessFactor } from './effects';
import { updateStats } from './stats';
import { SPAWN } from './worldgen';
import { getBlock } from './world';
import { showToast } from './creative';
import { heldItem } from './menus';
import { depthStriderLevel, respirationLevel } from './armor';
import { respirationFactor } from './enchants';
import { sprintLatch } from './input';
import { touchMove } from './touch_state';
import { playNoise, sndLand, sndSplash, sndStep } from './audio';
import { damage } from './survival';
import { markSaveDirty } from './savedata';
import { trampleFarmland } from './crops';

export { SPAWN };


/* ============================================================
   PLAYER
============================================================ */
export const player = { pos: new THREE.Vector3(8.5, 50, 8.5), vel: new THREE.Vector3(), yaw: 0.65, pitch: -0.12, onGround: false, inWater: false, headInWater: false, health: 20, hunger: 20, saturation: 5, eatT: 0, air: 10 };
/* 饥饿消耗：饱和度先于饥饿值被扣（官方 Hunger：foodSaturationLevel 先耗尽，之后才扣 foodLevel）。
   本项目的消耗率是简化模型（未建模 4 点疲劳值 → 1 点的换算），只保留「先扣饱和度」的次序。 */
export function drainFood(n: number) {
  const s = Math.min(player.saturation, n);
  player.saturation -= s;
  player.hunger = Math.max(0, player.hunger - (n - s));
}
export const keys: Record<string, boolean> = {};
// 重生点：默认出生点；睡床可改（存档系统持久化）
export let respawnPos: { x: number, y: number, z: number } | null = null;
export function setRespawnPos(v: { x: number; y: number; z: number } | null) { respawnPos = v ? { x: v.x, y: v.y, z: v.z } : null; }
export const KEY_ALIAS: Record<string, string> = { ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD' };
let lavaT = 0; // 熔岩灼烧计时（与 drownT 同类的模块内累计器）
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

// 潜行边缘保护：脚下四角是否有支撑
function groundBelow() {
  const p = player.pos;
  const y = Math.floor(p.y - 0.6);
  for (const [ox, oz] of [[-PW, -PW], [PW, -PW], [-PW, PW], [PW, PW]]) {
    if (isSolid(getBlock(Math.floor(p.x + ox), y, Math.floor(p.z + oz)))) return true;
  }
  return false;
}

function moveAxis(axis: 'x' | 'y' | 'z', delta: number) {
  if (!delta) return;
  const p = player.pos;
  p[axis] += delta;
  const x0 = Math.floor(p.x - PW), x1 = Math.floor(p.x + PW - 1e-7);
  const y0 = Math.floor(p.y), y1 = Math.floor(p.y + PH - 1e-7);
  const z0 = Math.floor(p.z - PW), z1 = Math.floor(p.z + PW - 1e-7);
  for (let vy = y0; vy <= y1; vy++) for (let vz = z0; vz <= z1; vz++) for (let vx = x0; vx <= x1; vx++) {
    const b = getBlock(vx, vy, vz);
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

export function physicsStep(dt: number) {
  if (gameRules.doDaylightCycle) {
    const nextTime = (dayTime + dt * 20) % 24000;
    if (nextTime < dayTime) _setDayCount(dayCount + 1); // 跨日（村民每日补货）
    _setDayTime(nextTime); // 20 tick / 秒；/gamerule doDaylightCycle 可停
  } else _setDayTime(dayTime);
  if (dead) return;
  updateStats(dt, player.pos.x, player.pos.z); // 统计（D41）：时长+步行距离
  // 骑乘（D38/D39）：载具物理接管（entities.updateMobs 驱动），玩家位置跟随鞍座
  const ride = (globalThis as { __mcRiding?: () => { pos: { x: number; y: number; z: number }; vel: { x: number; y: number; z: number } } | null }).__mcRiding?.() ?? null;
  if (ride) {
    player.pos.x = ride.pos.x; player.pos.y = ride.pos.y + 0.35; player.pos.z = ride.pos.z;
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
  const feetB = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 0.4), Math.floor(player.pos.z));
  const wasWater = player.inWater;
  player.inWater = feetB === WATER;

  if (creative && flying) {
    // —— 创造飞行：Shift 向前加速，Shift+空格快速上升，Ctrl 保留为下降 ——
    const shift = keys.ShiftLeft || keys.ShiftRight || touchMove.sprint;
    const ctrl = keys.ControlLeft || keys.ControlRight || touchMove.sneak;
    const fs = shift || ctrl ? 21 : 10.9;
    player.vel.x += (wx * fs - player.vel.x) * Math.min(1, 8 * dt);
    player.vel.z += (wz * fs - player.vel.z) * Math.min(1, 8 * dt);
    const vy = keys.Space ? (shift ? 13.5 : 7.5) : (ctrl && !shift ? -7.5 : 0);
    player.vel.y += (vy - player.vel.y) * Math.min(1, 8 * dt);
    moveAxis('x', player.vel.x * dt);
    moveAxis('z', player.vel.z * dt);
    player.onGround = false;
    const descending = player.vel.y < 0;
    moveAxis('y', player.vel.y * dt);
    player.inWater = false;
    targetFov = fs > 11 ? 83 : fovBase;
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
  const sprinting = !sneaking && !shieldBlocking && player.hunger > 6 && (keys.ShiftLeft || keys.ShiftRight || keys.ControlLeft || keys.ControlRight || sprintLatch || touchMove.sprint) && f > 0;
  // 脚下方块决定摩擦力
  const underB = player.onGround ? getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.1), Math.floor(player.pos.z)) : 0;
  // 进食时移动速度大幅降低（官方 Food：Eating also slows the user significantly，为原速的 20%）；
  // 盾牌格挡中使用减速 50%（D63：官方 Shield 使用中减速，取 50% 近似官方阻挡姿态）
  const useFactor = (player.eatT > 0 ? 0.2 : 1) * (shieldBlocking ? 0.5 : 1) * speedEffectFactor();
  // 蛛网（Day33）：身体任一格处于蛛网 → 强减速（官方：web slows to ~5% 且免摔落伤害）
  const inWeb = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 0.5), Math.floor(player.pos.z)) === COBWEB
    || getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 1.5), Math.floor(player.pos.z)) === COBWEB;
  // D203 官方 Slowness：移速 ×(1 − 15%/级)（IV −60% 下限 0.4）
  const slowK = effectRemaining('slowness') > 0 ? slownessFactor(effectAmp('slowness')) : 1;
  const dsMul = depthStriderLevel(); // R36 深海探索者：水下减速保留乘数（0 级 = 现状 3.1）
  // R40 粘液/蜂蜜块顶部减速（官方 Slime 1.359 m/s ≈ -70%、Honey 2.508 m/s ≈ -60%）。
  // 规则走 globalThis 钩子：契约的 STUB_SOURCE 是硬拷贝，给 player.ts 新增 import 会打断所有桩。
  const SR = (globalThis as Record<string, unknown>).__mcStickyRules as {
    stickyWalkFactor: (t: number) => number; stickyJumpFactor: (t: number) => number;
    stickyFallFactor: (t: number) => number; slimeBounceVelocity: (v: number, sneak: boolean) => number;
    SLIME_BLOCK: number; HONEY_BLOCK: number; HONEY_SLIDE_MAX_FALL: number;
  } | undefined;
  const groundFactor = SR ? SR.stickyWalkFactor(underB) : 1;
  const speed = ((sneaking || shieldBlocking) ? 1.3 : player.inWater ? 3.1 * dsMul : (sprinting ? SPRINT : WALK)) * (inWeb ? 0.05 : 1) * useFactor * slowK * groundFactor * soulSandSpeedFactor(underB); // R78 灵魂沙减速 ×0.4
  const accel = player.inWater ? 8 : underB === ICE ? 2.2 : (player.onGround ? 22 : 5.5); // 冰面极滑
  player.vel.x += (wx * speed - player.vel.x) * Math.min(1, accel * dt);
  player.vel.z += (wz * speed - player.vel.z) * Math.min(1, accel * dt);

  if (player.inWater) {
    player.vel.y -= 14 * dt;
    if (player.vel.y < -4) player.vel.y = -4;
    if (keys.Space) player.vel.y += (4.6 - player.vel.y) * Math.min(1, 9 * dt);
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
      player.onGround = false; if (!creative) drainFood(0.04);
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

  // —— 生存状态：摔落伤害 / 溺水 / 饥饿 / 回复 ——
  if (!creative) {
    const holdFeather = (h => h && h.kind === 'feather')(heldItem());
    if (!player.onGround && player.vel.y < 0 && !player.inWater) {
      if (holdFeather && player.vel.y < -9) player.vel.y = -9; // 手持羽毛：缓降（滑翔伞式）
      if (getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 0.5), Math.floor(player.pos.z)) === COBWEB) { player.vel.y = Math.max(player.vel.y, -0.4); _setFallDist(0); } // 蛛网缓降（官方 web 限速）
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
      // 官方彩蛋（wiki Bed）：落在床上摔落伤害减半（落点判定与耕地踩踏同式：脚下方块 y-0.1）
      const base = Math.floor(fallDist - 3);
      damage((isBed(landB) ? base * BED_FALL_DAMAGE_FACTOR : base) * srFall, 'causeFall');
    }
    // 粘液块反弹：只在「刚落地」那一帧生效，弹起后立刻清坠落距离（否则会重复结算伤害）。
    if (SR && player.onGround && !wasGround && landB === SR.SLIME_BLOCK && !creative) {
      const bounce = SR.slimeBounceVelocity(Math.max(0, -fallV), sneaking || keys.ControlLeft || keys.ControlRight || touchMove.sneak);
      if (bounce > 0) { player.vel.y = bounce; player.onGround = false; }
    }
    if (player.onGround) _setFallDist(0);
    if (player.headInWater) {
      // D197 官方 Water Breathing：「The oxygen bar does not decrease when underwater」
      if (effectRemaining('waterBreathing') > 0) { player.air = 10; _setDrownT(0); }
      else {
        // 水下呼吸（Respiration）：氧气时长 = 1.5s × (1 + 等级)（官方每级延长 15s）
        player.air = Math.max(0, player.air - dt / (1.5 * respirationFactor(respirationLevel())));
        if (player.air <= 0) { _setDrownT(drownT + dt); if (drownT > 1) { _setDrownT(0); damage(1, 'causeDrown'); } }
      }
    } else { player.air = Math.min(10, player.air + dt * 4); _setDrownT(0); }
    // 熔岩灼烧：站入（脚下 0.4 格）或站在熔岩面上（y-0.1 格）时周期性掉血（复用溺水/摔落的计周期伤害模式）
    if (feetB === LAVA || underB === LAVA) {
      lavaT += dt;
      if (lavaT >= 0.5) { lavaT = 0; damage(3, 'causeLava'); playNoise(0.2, 'lowpass', 320, 0.12, 0.7); }
    } else lavaT = 0;
    drainFood(dt * (sprinting ? 0.055 : 0.009));
    if ((player.hunger >= 18) && player.health < 20) {
      // 官方 Hunger：饥饿值 20 且仍有饱和度时每 0.5s 回 1 点；18–19 时每 4s 回 1 点
      _setRegenT(regenT + dt);
      const regenGap = player.hunger >= 20 && player.saturation > 0 ? 0.5 : 4;
      if (regenT > regenGap) { _setRegenT(0); player.health = Math.min(20, player.health + 1); drainFood(0.5); }
    } else if (player.hunger <= 0) {
      _setStarveT(starveT + dt);
      if (starveT > 4) { _setStarveT(0); if (player.health > 2) damage(1, 'causeStarve'); }
    }
  } else { _setFallDist(0); player.air = 10; }

  const eyeB = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + EYE), Math.floor(player.pos.z));
  player.headInWater = eyeB === WATER;
  targetFov = sprinting && !player.inWater ? fovBase + 8 : fovBase;
  // Movement, hunger and air are part of the save snapshot. Mark once per
  // simulation step so autosave cannot clear a snapshot while it is changing.
  markSaveDirty();
}
export let targetFov = 75;
