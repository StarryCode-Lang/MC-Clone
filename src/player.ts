/* 我的世界 — 网页版
 * 玩家与物理（移动 / 重力 / 碰撞 / 游泳 / 飞行）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { EYE, GRAVITY, JUMP_V, PH, PW, SEA, SPRINT, T, WALK, _setDayTime, _setDrownT, _setFallDist, _setFlying, _setRegenT, _setStarveT, _setStepAcc, _setSwimAcc, creative, dayTime, dead, drownT, fallDist, flying, fovBase, regenT, starveT, stepAcc, swimAcc } from './config';
import { AIR, DIAMOND_BLOCK, ICE, PUMPKIN, SOLID, WATER, WOOL_BLUE, WOOL_RED, WOOL_WHITE } from './blocks';
import { heightAt, treeAt } from './worldgen';
import { getBlock } from './world';
import { showToast } from './creative';
import { heldItem } from './menus';
import { shiftMode, sprintLatch } from './input';
import { playNoise, sndLand, sndSplash, sndStep } from './audio';
import { damage } from './survival';


/* ============================================================
   PLAYER
============================================================ */
export const player = { pos: new THREE.Vector3(8.5, 50, 8.5), vel: new THREE.Vector3(), yaw: 0.65, pitch: -0.12, onGround: false, inWater: false, headInWater: false, health: 20, hunger: 20, air: 10 };
export const keys: Record<string, boolean> = {};
export const KEY_ALIAS = { ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD' };

function computeSpawn() {
  for (let r = 0; r < 200; r += 4) {
    for (let a = 0; a < 12; a++) {
      const x = Math.floor(Math.cos(a / 12 * 6.283) * r) + 8;
      const z = Math.floor(Math.sin(a / 12 * 6.283) * r) + 8;
      const h = heightAt(x, z);
      if (h > SEA + 2 && !treeAt(x, z)) return { x: x + 0.5, z: z + 0.5, y: h + 1, ix: x, iz: z };
    }
  }
  const h = heightAt(8, 8);
  return { x: 8.5, z: 8.5, y: h + 1, ix: 8, iz: 8 };
}
export const SPAWN = computeSpawn();
player.pos.set(SPAWN.x, SPAWN.y + 0.02, SPAWN.z);

export function isSolid(b) { return SOLID[b] === 1; }

// 潜行边缘保护：脚下四角是否有支撑
function groundBelow() {
  const p = player.pos;
  const y = Math.floor(p.y - 0.6);
  for (const [ox, oz] of [[-PW, -PW], [PW, -PW], [-PW, PW], [PW, PW]]) {
    if (isSolid(getBlock(Math.floor(p.x + ox), y, Math.floor(p.z + oz)))) return true;
  }
  return false;
}

function moveAxis(axis, delta) {
  if (!delta) return;
  const p = player.pos;
  p[axis] += delta;
  const x0 = Math.floor(p.x - PW), x1 = Math.floor(p.x + PW - 1e-7);
  const y0 = Math.floor(p.y), y1 = Math.floor(p.y + PH - 1e-7);
  const z0 = Math.floor(p.z - PW), z1 = Math.floor(p.z + PW - 1e-7);
  for (let vy = y0; vy <= y1; vy++) for (let vz = z0; vz <= z1; vz++) for (let vx = x0; vx <= x1; vx++) {
    if (!isSolid(getBlock(vx, vy, vz))) continue;
    if (axis === 'y') {
      if (delta < 0) { p.y = vy + 1; player.onGround = true; } else { p.y = vy - PH - 0.001; }
      player.vel.y = 0;
    } else if (axis === 'x') {
      if (delta > 0) p.x = vx - PW - 0.001; else p.x = vx + 1 + PW + 0.001;
      player.vel.x = 0;
    } else {
      if (delta > 0) p.z = vz - PW - 0.001; else p.z = vz + 1 + PW + 0.001;
      player.vel.z = 0;
    }
    return;
  }
}

export function physicsStep(dt) {
  _setDayTime((dayTime + dt * 20) % 24000); // 20 tick / 秒
  if (dead) return;
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const len = Math.hypot(f, s);
  let wx = 0, wz = 0;
  if (len > 0) {
    const sinY = Math.sin(player.yaw), cosY = Math.cos(player.yaw);
    wx = (f * -sinY + s * cosY) / len;
    wz = (f * -cosY + s * -sinY) / len;
  }
  const feetB = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + 0.4), Math.floor(player.pos.z));
  player.inWater = feetB === WATER;
  const wasWater = player.inWater;

  if (creative && flying) {
    // —— 创造飞行（官方逻辑）：Shift 只管加速；空格=上升，Ctrl=下降，可任意叠加 ——
    const fs = keys.ShiftLeft ? 21 : 10.9;
    player.vel.x += (wx * fs - player.vel.x) * Math.min(1, 8 * dt);
    player.vel.z += (wz * fs - player.vel.z) * Math.min(1, 8 * dt);
    const vy = (keys.Space ? 7.5 : 0) + (keys.ControlLeft ? -7.5 : 0);
    player.vel.y += (vy - player.vel.y) * Math.min(1, 8 * dt);
    moveAxis('x', player.vel.x * dt);
    moveAxis('z', player.vel.z * dt);
    player.onGround = false;
    moveAxis('y', player.vel.y * dt);
    player.inWater = false;
    targetFov = fs > 11 ? 83 : fovBase;
    if (player.onGround && player.vel.y < 0) { _setFlying(false); showToast(T('toastFlyLand')); }
    return;
  }

  // —— 键位：Shift 按住=加速（默认）/ 切换减速模式后按住=减速潜行；Ctrl 或双击W=疾跑 ——
  const sneaking = keys.ShiftLeft && shiftMode === 'slow' && player.onGround;
  const sprinting = (keys.ControlLeft || sprintLatch || (keys.ShiftLeft && shiftMode === 'sprint')) && f > 0 && !sneaking;
  // 脚下方块（冰面滑 / 钻石块回血 / 铁块锻造 / 羊毛南瓜缓冲）
  const underB = player.onGround ? getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.1), Math.floor(player.pos.z)) : 0;
  const speed = sneaking ? 1.3 : player.inWater ? 3.1 : (sprinting ? SPRINT : WALK);
  const accel = player.inWater ? 8 : underB === ICE ? 2.2 : (player.onGround ? 22 : 5.5); // 冰面极滑
  player.vel.x += (wx * speed - player.vel.x) * Math.min(1, accel * dt);
  player.vel.z += (wz * speed - player.vel.z) * Math.min(1, accel * dt);

  if (player.inWater) {
    player.vel.y -= 14 * dt;
    if (player.vel.y < -4) player.vel.y = -4;
    if (keys.Space) player.vel.y += (4.6 - player.vel.y) * Math.min(1, 9 * dt);
  } else {
    player.vel.y -= GRAVITY * dt;
    if (player.vel.y < -70) player.vel.y = -70;
    if (keys.Space && player.onGround) { player.vel.y = JUMP_V; player.onGround = false; if (!creative) player.hunger = Math.max(0, player.hunger - 0.04); }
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

  // —— 生存状态：摔落伤害 / 溺水 / 饥饿 / 回复 ——
  if (!creative) {
    const holdFeather = (h => h && h.kind === 'feather')(heldItem());
    if (!player.onGround && player.vel.y < 0 && !player.inWater) {
      if (holdFeather && player.vel.y < -9) player.vel.y = -9; // 手持羽毛：缓降（滑翔伞式）
      _setFallDist(fallDist - player.vel.y * dt * (holdFeather ? 0.5 : 1)); // 羽毛再减半摔落累积
    }
    if (player.inWater || flying) _setFallDist(0);
    if (player.onGround && fallDist > 3.5) {
      const landB = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.5), Math.floor(player.pos.z));
      if (landB === WOOL_WHITE || landB === WOOL_RED || landB === WOOL_BLUE || landB === PUMPKIN) _setFallDist(0); // 羊毛/南瓜缓冲
      else { damage(Math.floor(fallDist - 3), 'causeFall'); _setFallDist(0); }
    }
    if (player.onGround) _setFallDist(0);
    if (player.headInWater) {
      player.air = Math.max(0, player.air - dt / 1.5);
      if (player.air <= 0) { _setDrownT(drownT + dt); if (drownT > 1) { _setDrownT(0); damage(1, 'causeDrown'); } }
    } else { player.air = Math.min(10, player.air + dt * 4); _setDrownT(0); }
    player.hunger = Math.max(0, player.hunger - dt * (sprinting ? 0.055 : 0.009));
    const onDiamond = underB === DIAMOND_BLOCK; // 钻石块：回复祭坛
    if ((player.hunger >= 16 || onDiamond) && player.health < 20) {
      _setRegenT(regenT + dt);
      if (regenT > (onDiamond ? 1 : 3)) { _setRegenT(0); player.health = Math.min(20, player.health + 1); player.hunger = Math.max(0, player.hunger - (onDiamond ? 0.1 : 0.5)); }
    } else if (player.hunger <= 0) {
      _setStarveT(starveT + dt);
      if (starveT > 4) { _setStarveT(0); if (player.health > 2) damage(1, 'causeStarve'); }
    }
  } else { _setFallDist(0); player.air = 10; }

  const eyeB = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y + EYE), Math.floor(player.pos.z));
  player.headInWater = eyeB === WATER;
  targetFov = sprinting && !player.inWater ? fovBase + 8 : fovBase;
}
export let targetFov = 75;
