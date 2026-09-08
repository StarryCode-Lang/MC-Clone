import { IT_ARROW, SOLID, LAVA } from './blocks';
import { blockLoot, miningSeconds } from './mining';
/* 我的世界 — 网页版
 * 挖掘 / 放置 / 攻击交互
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { EYE, H, PH, PW, REACH, T, _setAttackCd, _setDayTime, _setLastCreativeBreak, attackCd, creative, dayTime, lastCreativeBreak } from './config';
import { AIR, BED, BLOCKS, CANDLE, CHEST, COAL_ORE, COPPER_ORE, DIAMOND_ORE, DIRT, EMERALD_ORE, FURNACE, GOLD_ORE, GRASS, GRASS_JUNGLE, GRASS_SWAMP, GRAVEL, IRON_BLOCK, ITEMS, IT_APPLE, IT_BREAD, IT_BUCKET, IT_BUCKET_W, IT_CARROT, IT_CHESTPLATE, IT_COAL, IT_COD, IT_DIAMOND, IT_EMERALD, IT_GAPPLE, IT_HELMET, IT_PEARL, IT_PICK_D, IT_PICK_G, IT_ROD, IT_SEEDS, IT_SHEARS, IT_SNOWBALL, IT_SWORD_D, IT_SWORD_G, LEAVES, OBSIDIAN, SAND, SNOW, TALL_GRASS, TORCH, TORCH_NX, TORCH_NZ, TORCH_PX, TORCH_PZ, WATER, WHEAT, isItem, isPlant, isTorch } from './blocks';
import { getBlock, setBlock } from './world';
import { crack, crackMat, crackTexs, outline, raycast } from './targeting';
import { spawnArrow, spawnDrop, spawnParticles, throwProj } from './fx';
import { player, keys } from './player';
import { selIdx, slots, swing, swingT, updateHeld, updateHotbar } from './inventory';
import { showToast } from './creative';
import { SHEARY, SOFTY, STONY, WOODY, heldItem } from './menus';
import { killMob, pickMob } from './entities';
import { mouseL, mouseR } from './input';
import { chestContents, chestOpen, closeChest, dropChestContents, openChest } from './chest';
import { deleteFurnaceRecord, dropFurnaceContents, furnaceOpen, closeFurnace, openFurnace } from './furnace';
import { setRespawnPos } from './player';
import { markSaveDirty } from './savedata';
import { playNoise, playTone, sndBreak, sndDig, sndHurt, sndMob, sndPlace } from './audio';
import type { ItemStack } from './types';


/* ============================================================
   MINING + PLACING
============================================================ */
interface BlockHit { x: number; y: number; z: number; b: number; fx: number; fy: number; fz: number; }
type BreakHit = Pick<BlockHit, 'x' | 'y' | 'z' | 'b'>;
type PlaceHit = Pick<BlockHit, 'x' | 'y' | 'z' | 'b' | 'fx' | 'fy' | 'fz'>;
export let target: BlockHit | null = null;
export let mineProgress = 0, placeTimer = 0;
export let rodCast: { t: number } | null = null;
function consumeSlot(s: ItemStack) {
  if (!creative) { s.count--; if (s.count <= 0) slots[selIdx] = null; markSaveDirty(); }
}
// 沿视线扫描水面（raycast 跳过水，桶/鱼竿需要专门的探测）
function scanWater() {
  const d = camDir();
  const hit = raycast(player.pos.x, player.pos.y + EYE, player.pos.z, d.x, d.y, d.z, 4.5, true);
  return hit?.b === WATER ? hit : null;
}
export function camDir() {
  return new THREE.Vector3(
    -Math.sin(player.yaw) * Math.cos(player.pitch),
    Math.sin(player.pitch),
    -Math.cos(player.yaw) * Math.cos(player.pitch)
  );
}
export function breakBlock(hit: BreakHit) {
  const B = BLOCKS[hit.b];
  if (!B || (!creative && !Number.isFinite(B.hard))) return;
  setBlock(hit.x, hit.y, hit.z, AIR);
  if (creative) { // 创造模式无掉落
    if (hit.b === CHEST) { // 箱子仍需清掉容器记录（避免孤儿数据）
      chestContents.delete(hit.x + ',' + hit.y + ',' + hit.z);
      markSaveDirty();
      if (chestOpen) closeChest(true);
    }
    if (hit.b === FURNACE) { // 熔炉同样只清容器记录（不掉落）
      deleteFurnaceRecord(hit.x, hit.y, hit.z);
      if (furnaceOpen) closeFurnace(true);
    }
    spawnParticles(hit.x, hit.y, hit.z, B.tiles[0]);
    sndBreak(hit.b);
    settleGravity(hit.x, hit.y, hit.z);
    return;
  }
  if (hit.b === CHEST) {
    // 箱子 = 真实容器：内容物散落（世界生成宝箱首次访问按战利品表填充）
    dropChestContents(hit.x, hit.y, hit.z);
    showToast(T('chestLoot'));
    if (chestOpen) closeChest(true); // 正在查看的箱子被破坏：关界面
  }
  if (hit.b === FURNACE) {
    // 熔炉 = 容器：内容物散落（方块本体走 B.drop 通用路径）
    dropFurnaceContents(hit.x, hit.y, hit.z);
    if (furnaceOpen) closeFurnace(true); // 正在查看的熔炉被破坏：关界面
  }
  for (const drop of blockLoot(hit.b, heldItem())) {
    for (let i = 0; i < drop.count; i++) spawnDrop(hit.x + 0.5, hit.y + 0.3, hit.z + 0.5, drop.type);
  }
  spawnParticles(hit.x, hit.y, hit.z, B.tiles[0]);
  sndBreak(hit.b);
  // 沙砾重力：上方沙/砾随之下落
  settleGravity(hit.x, hit.y, hit.z);
}
/* —— 沙子/沙砾重力沉降（破坏支撑后整列下落）—— */
function settleGravity(x: number, y: number, z: number) {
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
export function tryPlace(hit: PlaceHit | null) {
  const s = slots[selIdx];
  if (!s || s.count <= 0) return;
  const px = hit ? hit.x + hit.fx : 0, py = hit ? hit.y + hit.fy : 0, pz = hit ? hit.z + hit.fz : 0;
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
    if (it.plant && hit?.fy === 1) {
      const below = getBlock(hit.x, hit.y, hit.z);
      if ((below === DIRT || below === GRASS || below === GRASS_SWAMP || below === GRASS_JUNGLE) && getBlock(hit.x, hit.y + 1, hit.z) === AIR) {
        setBlock(hit.x, hit.y + 1, hit.z, WHEAT);
        consumeSlot(s);
        playNoise(0.08, 'lowpass', 800, 0.08);
        updateHotbar(); updateHeld();
      }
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
        if (!creative) s.type = IT_BUCKET_W;
        playNoise(0.12, 'lowpass', 600, 0.12);
        updateHotbar(); updateHeld();
      }
    }
    // —— 水桶：右键地面放水 ——
    if (it.kind === 'bucketW' && hit && py >= 1 && py < H && (getBlock(px, py, pz) === AIR || isPlant(getBlock(px, py, pz)))) {
      setBlock(px, py, pz, WATER);
      if (!creative) s.type = IT_BUCKET;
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
  if (!hit || py < 1 || py >= H) return;
  const cur = getBlock(px, py, pz);
  if (cur !== AIR && cur !== WATER && cur !== LAVA && !isPlant(cur)) return;
  const p = player.pos;
  if (SOLID[s.type] && px < p.x + PW && px + 1 > p.x - PW && py < p.y + PH && py + 1 > p.y && pz < p.z + PW && pz + 1 > p.z - PW) return;
  let tid = s.type;
  if ((isTorch(tid) || tid === CANDLE || isPlant(tid)) && !SOLID[hit.b]) return;
  if ((tid === CANDLE || isPlant(tid)) && hit.fy !== 1) return;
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
  // 玩家放置的箱子：登记空容器（与世界生成宝箱区分，防止被误填战利品）
  if (tid === CHEST) { chestContents.set(px + ',' + py + ',' + pz, new Array(27).fill(null)); markSaveDirty(); }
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
export function updateInteraction(dt: number) {
  // Gameplay raycasts originate at the player's eye in every camera mode;
  // third-person camera placement is presentation only.
  const o = { x: player.pos.x, y: player.pos.y + EYE, z: player.pos.z };
  const d = camDir();
  target = raycast(o.x, o.y, o.z, d.x, d.y, d.z, REACH);
  if (target) {
    outline.visible = true;
    outline.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
  } else outline.visible = false;

  _setAttackCd(attackCd - dt);
  const mobT = pickMob(3.4);
  const it = heldItem();
  const canMine = !(creative && it?.kind === 'sword'); // 生存中任意手持物均能挖掘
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
    // 创造模式手持剑不破坏方块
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
      const seconds = miningSeconds(target.b, it, !player.onGround, player.headInWater);
      mineProgress += seconds === 0 ? 1 : dt / seconds;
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
    if (placeTimer <= 0) {
      if (!keys.ShiftLeft && !keys.ShiftRight && target && target.b === CHEST) { openChest(target.x, target.y, target.z); placeTimer = 0.35; } // 右键箱子：开容器
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && target.b === FURNACE) { openFurnace(target.x, target.y, target.z); placeTimer = 0.35; } // 右键熔炉：开冶炼界面
      else if (!keys.ShiftLeft && !keys.ShiftRight && target && target.b === BED) { useBed(target.x, target.y, target.z); placeTimer = 0.5; }   // 右键床：入睡/设重生点
      else { tryPlace(target); placeTimer = 0.24; }
    }
  }
}

/* —— 床：夜晚入睡跳到清晨 + 设置重生点；白天提示 —— */
function useBed(x: number, y: number, z: number) {
  const t = dayTime;
  const night = t >= 12500 || t < 950; // 日落~日出（12000=日落，0=日出）
  if (!night) { showToast(T('sleepDay')); return; }
  setRespawnPos({ x: x + 0.5, y: y + 1.02, z: z + 0.5 });
  showToast(T('respawnSet'));
  const fade = document.getElementById('sleepFade');
  if (fade) {
    fade.classList.add('on');
    setTimeout(() => {
      _setDayTime(0); // 一觉到天亮（0 = 日出）
      showToast(T('sleepOk'));
      fade.classList.remove('on');
    }, 1400);
  } else _setDayTime(0);
}
let mineTarget: BlockHit | null = null;
let bowCharge = -1; // -1 = 未在拉弓；0-1 = 蓄力进度
export function fireHeldBow() {
  if (bowCharge < 0) return;
  const charge = bowCharge;
  bowCharge = -1;
  const it = heldItem();
  if (!it || it.kind !== 'bow' || charge < 0.1) return;
  if (!creative) {
    const ammo = slots.findIndex(s => s?.type === IT_ARROW && s.count > 0);
    if (ammo < 0) return;
    const ammoStack = slots[ammo];
    if (!ammoStack) return;
    if (--ammoStack.count === 0) slots[ammo] = null;
    updateHotbar(); markSaveDirty();
  }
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
export function _setPlaceTimer(v: number) { placeTimer = v; }
