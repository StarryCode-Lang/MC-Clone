/* 我的世界 — 网页版
 * 挖掘 / 放置 / 攻击交互
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { EYE, H, PH, PW, REACH, T, _setAttackCd, _setLastCreativeBreak, attackCd, creative, lastCreativeBreak } from './config';
import { AIR, BLOCKS, CANDLE, CHEST, COAL_ORE, DIAMOND_BLOCK, DIAMOND_ORE, DIRT, GRASS, GRASS_JUNGLE, GRASS_SWAMP, GRAVEL, IRON_BLOCK, IRON_ORE, ITEMS, IT_APPLE, IT_BREAD, IT_BUCKET, IT_BUCKET_W, IT_CARROT, IT_CHESTPLATE, IT_COAL, IT_COD, IT_GAPPLE, IT_HELMET, IT_PEARL, IT_PICK_D, IT_PICK_G, IT_ROD, IT_SEEDS, IT_SHEARS, IT_SNOWBALL, IT_SWORD_D, IT_SWORD_G, LEAVES, OBSIDIAN, SAND, SNOW, TALL_GRASS, TORCH, TORCH_NX, TORCH_NZ, TORCH_PX, TORCH_PZ, WATER, WHEAT, isItem, isPlant, isTorch } from './blocks';
import { getBlock, setBlock } from './world';
import { camera } from './render';
import { crack, crackMat, crackTexs, outline, raycast } from './targeting';
import { spawnArrow, spawnDrop, spawnParticles, throwProj } from './fx';
import { player } from './player';
import { selIdx, slots, swing, swingT, updateHeld, updateHotbar } from './inventory';
import { showToast } from './creative';
import { SHEARY, SOFTY, STONY, WOODY, heldItem } from './menus';
import { killMob, pickMob } from './entities';
import { mouseL, mouseR } from './input';
import { playNoise, playTone, sndBreak, sndDig, sndHurt, sndMob, sndPlace } from './audio';


/* ============================================================
   MINING + PLACING
============================================================ */
export let target = null, mineProgress = 0, placeTimer = 0, rodCast = null;
function consumeSlot(s) {
  if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; }
}
// 沿视线扫描水面（raycast 跳过水，桶/鱼竿需要专门的探测）
function scanWater() {
  const d = camDir();
  for (let t = 0.8; t <= 4.5; t += 0.4) {
    const wx = Math.floor(player.pos.x + d.x * t), wy = Math.floor(player.pos.y + EYE + d.y * t), wz = Math.floor(player.pos.z + d.z * t);
    if (getBlock(wx, wy, wz) === WATER) return { x: wx, y: wy, z: wz };
  }
  return null;
}
export function camDir() {
  return new THREE.Vector3(
    -Math.sin(player.yaw) * Math.cos(player.pitch),
    Math.sin(player.pitch),
    -Math.cos(player.yaw) * Math.cos(player.pitch)
  );
}
export function breakBlock(hit) {
  const B = BLOCKS[hit.b];
  setBlock(hit.x, hit.y, hit.z, AIR);
  if (creative) { // 创造模式无掉落
    spawnParticles(hit.x, hit.y, hit.z, B.tiles[0]);
    sndBreak(hit.b);
    return;
  }
  if (hit.b === CHEST) {
    // 宝箱战利品以掉落物形式散落（官方物品池：装备 / 食物 / 珍宝 / 工具）
    const n = 2 + (Math.random() * 2 | 0);
    for (let i = 0; i < n; i++) spawnDrop(hit.x + 0.5, hit.y + 0.4, hit.z + 0.5, IT_APPLE);
    const roll = Math.random();
    if (roll < 0.20) spawnDrop(hit.x + 0.5, hit.y + 0.6, hit.z + 0.5, IT_SWORD_D);
    else if (roll < 0.38) spawnDrop(hit.x + 0.5, hit.y + 0.6, hit.z + 0.5, IT_PICK_D);
    else if (roll < 0.50) spawnDrop(hit.x + 0.5, hit.y + 0.6, hit.z + 0.5, IT_HELMET);
    else if (roll < 0.60) spawnDrop(hit.x + 0.5, hit.y + 0.6, hit.z + 0.5, IT_SWORD_G);
    else if (roll < 0.68) spawnDrop(hit.x + 0.5, hit.y + 0.6, hit.z + 0.5, IT_PICK_G);
    else if (roll < 0.76) spawnDrop(hit.x + 0.5, hit.y + 0.6, hit.z + 0.5, IT_CHESTPLATE);
    else if (roll < 0.83) { spawnDrop(hit.x + 0.5, hit.y + 0.6, hit.z + 0.5, IT_PEARL); spawnDrop(hit.x + 0.5, hit.y + 0.7, hit.z + 0.5, IT_PEARL); }
    else if (roll < 0.90) spawnDrop(hit.x + 0.5, hit.y + 0.6, hit.z + 0.5, IT_GAPPLE);
    else if (roll < 0.95) { spawnDrop(hit.x + 0.5, hit.y + 0.6, hit.z + 0.5, IT_BUCKET); spawnDrop(hit.x + 0.5, hit.y + 0.7, hit.z + 0.5, IT_ROD); }
    else { spawnDrop(hit.x + 0.5, hit.y + 0.6, hit.z + 0.5, IT_SHEARS); spawnDrop(hit.x + 0.5, hit.y + 0.7, hit.z + 0.5, IT_BREAD); }
    showToast(T('chestLoot'));
  }
  if (hit.b === SNOW) { for (let i = 0; i < 4; i++) spawnDrop(hit.x + 0.5, hit.y + 0.4, hit.z + 0.5, IT_SNOWBALL); } // 雪块→雪球×4
  else if (hit.b === COAL_ORE) { spawnDrop(hit.x + 0.5, hit.y + 0.4, hit.z + 0.5, IT_COAL); spawnDrop(hit.x + 0.5, hit.y + 0.55, hit.z + 0.5, TORCH); spawnDrop(hit.x + 0.5, hit.y + 0.7, hit.z + 0.5, CANDLE); } // 煤矿→煤炭+火把+蜡烛
  else if (hit.b === IRON_ORE) spawnDrop(hit.x + 0.5, hit.y + 0.4, hit.z + 0.5, IRON_BLOCK);   // 铁→铁块
  else if (hit.b === DIAMOND_ORE) spawnDrop(hit.x + 0.5, hit.y + 0.4, hit.z + 0.5, DIAMOND_BLOCK); // 钻石→钻石块
  else if (hit.b === WHEAT) { spawnDrop(hit.x + 0.5, hit.y + 0.3, hit.z + 0.5, IT_BREAD); spawnDrop(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, IT_SEEDS); if (Math.random() < 0.15) spawnDrop(hit.x + 0.5, hit.y + 0.6, hit.z + 0.5, IT_CARROT); } // 麦→面包+种子(+胡萝卜)
  else if (hit.b === TALL_GRASS) { if (heldItem() && heldItem().kind === 'shears') spawnDrop(hit.x + 0.5, hit.y + 0.3, hit.z + 0.5, TALL_GRASS); else if (Math.random() < 0.5) spawnDrop(hit.x + 0.5, hit.y + 0.3, hit.z + 0.5, IT_SEEDS); } // 剪刀剪草可回收
  else if (hit.b === LEAVES) { if (Math.random() < 0.08) spawnDrop(hit.x + 0.5, hit.y + 0.3, hit.z + 0.5, IT_APPLE); } // 树叶偶落苹果
  else if (B.drop) spawnDrop(hit.x + 0.5, hit.y + 0.3, hit.z + 0.5, B.drop);
  spawnParticles(hit.x, hit.y, hit.z, B.tiles[0]);
  sndBreak(hit.b);
  // 沙砾重力：上方沙/砾随之下落
  settleGravity(hit.x, hit.y, hit.z);
}
/* —— 沙子/沙砾重力沉降（破坏支撑后整列下落）—— */
function settleGravity(x, y, z) {
  let gap = y;
  for (let yy = y + 1; yy < H; yy++) {
    const t = getBlock(x, yy, z);
    if (t === SAND || t === GRAVEL) {
      if (yy !== gap) { setBlock(x, gap, z, t); setBlock(x, yy, z, AIR); }
      gap++;
    } else if (t === AIR || isPlant(t)) continue;
    else break;
  }
}
export function tryPlace(hit) {
  if (!hit) return;
  const px = hit.x + hit.fx, py = hit.y + hit.fy, pz = hit.z + hit.fz;
  const cur = getBlock(px, py, pz);
  if (cur !== AIR && cur !== WATER && !isPlant(cur)) return;
  const p = player.pos;
  if (px < p.x + PW && px + 1 > p.x - PW && py < p.y + PH && py + 1 > p.y && pz < p.z + PW && pz + 1 > p.z - PW) return;
  const s = slots[selIdx];
  if (!s || s.count <= 0) return;
  if (isItem(s.type)) {
    const it = ITEMS[s.type];
    // —— 通用进食：所有 food 物品（金苹果额外回满血）——
    if (it.food && (player.hunger < 20 || it.heal)) {
      player.hunger = Math.min(20, player.hunger + it.food);
      if (it.heal) player.health = 20;
      consumeSlot(s);
      playNoise(0.09, 'lowpass', 900, 0.1);
      setTimeout(() => playNoise(0.09, 'lowpass', 700, 0.09), 140);
      swing(); updateHotbar(); updateHeld();
    }
    // —— 种子：右键泥土/草地顶部播种 ——
    if (it.plant && hit.fy === 1) {
      const below = getBlock(hit.x, hit.y, hit.z);
      if ((below === DIRT || below === GRASS || below === GRASS_SWAMP || below === GRASS_JUNGLE) && getBlock(hit.x, hit.y + 1, hit.z) === AIR) {
        setBlock(hit.x, hit.y + 1, hit.z, WHEAT);
        consumeSlot(s);
        playNoise(0.08, 'lowpass', 800, 0.08);
        updateHotbar(); updateHeld();
      }
    }
    // —— 煤炭：右键地面 = 就地插一支火把 ——
    if (it.kind === 'coal' && hit.fy === 1 && getBlock(hit.x, hit.y + 1, hit.z) === AIR) {
      setBlock(hit.x, hit.y + 1, hit.z, TORCH);
      consumeSlot(s);
      updateHotbar(); updateHeld(); sndPlace();
    }
    // —— 投掷物：雪球 / 鸡蛋 / 末影珍珠 ——
    if (it.kind === 'snowball' || it.kind === 'egg' || it.kind === 'pearl') {
      throwProj(it.kind);
      consumeSlot(s);
      updateHotbar(); updateHeld(); swing();
    }
    // —— 铁桶：对准水面收水 ——
    if (it.kind === 'bucket') {
      const w = scanWater();
      if (w) {
        setBlock(w.x, w.y, w.z, AIR);
        s.type = IT_BUCKET_W;
        playNoise(0.12, 'lowpass', 600, 0.12);
        updateHotbar(); updateHeld();
      }
    }
    // —— 水桶：右键地面放水 ——
    if (it.kind === 'bucketW' && hit.fy === 1 && getBlock(hit.x, hit.y + 1, hit.z) === AIR) {
      setBlock(hit.x, hit.y + 1, hit.z, WATER);
      s.type = IT_BUCKET;
      sndPlace();
      updateHotbar(); updateHeld();
    }
    // —— 钓鱼竿：对准水面抛竿，片刻后钓上鳕鱼 ——
    if (it.kind === 'rod') {
      const w = scanWater();
      if (w && !rodCast) {
        rodCast = { t: 2.5 + Math.random() * 2.5 };
        playNoise(0.1, 'lowpass', 500, 0.12);
      }
    }
    return; // 武器 / 工具不可放置
  }
  let tid = s.type;
  if (isTorch(tid)) {
    // 官方放置规则：只能放方块顶面或侧面，不能挂天花板
    if (hit.fy === -1) return;
    if (hit.fy === 1) tid = TORCH;
    else if (hit.fx === 1) tid = TORCH_PX;
    else if (hit.fx === -1) tid = TORCH_NX;
    else if (hit.fz === 1) tid = TORCH_PZ;
    else tid = TORCH_NZ;
  }
  setBlock(px, py, pz, tid);
  // 沙子/沙砾放置在空中会下落
  if (tid === SAND || tid === GRAVEL) {
    let fy = py;
    while (fy > 1 && getBlock(px, fy - 1, pz) === AIR) fy--;
    if (fy !== py) { setBlock(px, py, pz, AIR); setBlock(px, fy, pz, tid); }
  }
  if (!creative) {               // 创造模式不消耗物品
    s.count--;
    if (s.count <= 0) slots[selIdx] = null;
  }
  updateHotbar(); updateHeld(); swing(); sndPlace();
}
export function updateInteraction(dt) {
  const o = camera.position;
  const d = camDir();
  target = raycast(o.x, o.y, o.z, d.x, d.y, d.z, REACH);
  if (target) {
    outline.visible = true;
    outline.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
  } else outline.visible = false;

  _setAttackCd(attackCd - dt);
  const mobT = pickMob(3.4);
  const it = heldItem();
  const canMine = !it || !it.noMine; // 剑/头盔/苹果/种子只能挥舞，不能挖方块
  if (mouseL && mobT && attackCd <= 0) {
    // —— 攻击动物 ——
    _setAttackCd(0.35);
    swing();
    mobT.health -= creative ? 10 : Math.max(it?.dmg || 1, it?.kind === 'axe' ? 2.5 : 0, it?.kind === 'shovel' ? 1.5 : 0); // 斧锹也有攻击加成
    mobT.hurtT = 0.35;
    mobT.flee = 3.5;
    mobT.moving = true;
    const ddx = mobT.pos.x - player.pos.x, ddz = mobT.pos.z - player.pos.z;
    const dl = Math.max(0.001, Math.hypot(ddx, ddz));
    mobT.kbx = ddx / dl * 9; mobT.kbz = ddz / dl * 9; mobT.kbT = 0.5; // 击退
    mobT.vel.y = Math.max(mobT.vel.y, 4.2);
    mobT.yaw = Math.atan2(-ddx, -ddz); // 背向玩家逃跑
    sndHurt(0.55); sndMob(mobT.type);
    if (mobT.health <= 0 && mobT.dying === undefined) killMob(mobT);
    mineProgress = 0; mineTarget = null; crack.visible = false;
  } else if (mouseL && target && !mobT && !canMine) {
    // 手持武器/食物/种子：只能挥舞，无法击碎方块
    if (swingT <= 0) swing();
    crack.visible = false;
    mineProgress = 0; mineTarget = null;
  } else if (mouseL && target && !mobT && canMine) {
    if (creative) {
      // —— 创造模式：即点即破，按住连续破坏 ——
      crack.visible = false;
      _setLastCreativeBreak(lastCreativeBreak - dt);
      if (lastCreativeBreak <= 0) { breakBlock(target); _setLastCreativeBreak(0.22); }
      mineProgress = 0; mineTarget = null;
    } else {
      const B = BLOCKS[target.b];
      if (target.b !== (mineTarget?.b) || target.x !== mineTarget?.x || target.y !== mineTarget?.y || target.z !== mineTarget?.z) {
        mineProgress = 0; mineTarget = { ...target };
      }
      if (B.hard === Infinity) { mineProgress = 0; crack.visible = false; }
      else {
      if (swingT <= 0) swing();
      const prevStage = Math.min(3, (mineProgress * 4) | 0);
      const it = heldItem();
      const toolSet = it ? (it.kind === 'pick' ? STONY : it.kind === 'axe' ? WOODY : it.kind === 'shovel' ? SOFTY : it.kind === 'shears' ? SHEARY : null) : null;
      let spd = it && it.speed && toolSet && toolSet.has(target.b) ? it.speed : 1; // 工具加速对应材质
      if (target.b === OBSIDIAN && (!it || it.kind !== 'pick' || (it.tier || 0) < 3)) spd = Math.min(spd, 0.35); // 黑曜石需铁镐以上
      const underB = getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.1), Math.floor(player.pos.z));
      if (underB === IRON_BLOCK) spd *= 1.35; // 铁块锻造台：挖掘加速
      mineProgress += dt * spd / B.hard;
        const nowStage = Math.min(3, (mineProgress * 4) | 0);
        if (nowStage !== prevStage) sndDig(target.b); // 挖掘进行声
        if (mineProgress >= 1) { breakBlock(target); mineProgress = 0; mineTarget = null; crack.visible = false; }
        else {
          crack.visible = true;
          crack.position.copy(outline.position);
          crackMat.map = crackTexs[nowStage];
        }
      }
    }
  } else { mineProgress = 0; mineTarget = null; crack.visible = false; }
  // 挥空（未瞄准任何方块/生物时也挥动手臂）
  if (mouseL && !mobT && !target && attackCd <= 0) { swing(); _setAttackCd(0.3); }

  // —— 弓：按住右键拉弓蓄力，松开放箭（与 input.js 的 mouseup 协作）——
  const heldIsBow = it && it.kind === 'bow';
  if (mouseR && heldIsBow) {
    if (bowCharge < 0) { bowCharge = 0; swing(); }
    bowCharge = Math.min(1, bowCharge + dt * 1.4);
  }
  if (!mouseR && bowCharge >= 0) fireHeldBow();

  // —— 钓鱼竿收竿计时 ——
  if (rodCast) {
    const it2 = heldItem();
    if (!it2 || it2.kind !== 'rod') rodCast = null;
    else {
      rodCast.t -= dt;
      if (rodCast.t <= 0) {
        rodCast = null;
        const d = camDir();
        spawnDrop(player.pos.x + d.x * 1.5, player.pos.y + 1.2, player.pos.z + d.z * 1.5, IT_COD);
        playNoise(0.12, 'lowpass', 600, 0.14);
      }
    }
  }

  if (mouseR && !heldIsBow) {
    placeTimer -= dt;
    if (placeTimer <= 0) { tryPlace(target); placeTimer = 0.24; }
  }
}
let mineTarget = null;
let bowCharge = -1; // -1 = 未在拉弓；0-1 = 蓄力进度
export function fireHeldBow() {
  if (bowCharge < 0) return;
  const charge = bowCharge;
  bowCharge = -1;
  const it = heldItem();
  if (!it || it.kind !== 'bow') return;
  const d = camDir();
  const sp = 18 + 36 * charge;
  spawnArrow(
    player.pos.x + d.x * 0.7, player.pos.y + EYE - 0.05, player.pos.z + d.z * 0.7,
    d.x * sp + player.vel.x * 0.4, d.y * sp + 2.0, d.z * sp + player.vel.z * 0.4,
    2 + 4.5 * charge
  );
  playTone(420 + 380 * charge, 0.14, 'square', 0.09, 150);
}

/* ==== 跨模块可写状态 setter（模块化改造自动生成） ==== */
export function _setPlaceTimer(v: any) { placeTimer = v; }
