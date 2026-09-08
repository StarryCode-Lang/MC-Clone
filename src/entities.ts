import { IT_ARROW } from './blocks';
/* 我的世界 — 网页版
 * 角色模型与生物（Steve / 猪羊牛鸡 / 村民）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { SEA, curBright, dead, dayTime } from './config';
import { GOLD_BLOCK, GRASS, GRASS_JUNGLE, GRASS_SWAMP, IT_BEEF_RAW, IT_BONE, IT_EGG, IT_FEATHER, IT_FLESH, IT_PORK_RAW, WOOL_WHITE } from './blocks';
import { citadelCenter, heightAt, villageNear } from './worldgen';
import { getBlock } from './world';
import { getLightRaw } from './lighting';
import { camera, scene } from './render';
import { burst, emitSmoke, spawnArrow, spawnDrop } from './fx';
import { isSolid, player } from './player';
import { camDir } from './interaction';
import { damage } from './survival';
import { deserializeEntities, serializeEntities } from './savedata';
import { playNoise, playTone, sndMob } from './audio';


/* ============================================================
   动物：猪 / 羊（游走 AI，被打会逃跑）
============================================================ */
interface Mob {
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
}
export const mobs: Mob[] = [];
let mobSpawnT = 2;
const MOB_RED = new THREE.Color(1, 0.2, 0.2);      // 受伤/死亡染色（模块级复用，避免每帧每只新建）
const MOB_RED_DEATH = new THREE.Color(1, 0.25, 0.25);
function mobBox(m: Mob, parent: THREE.Group, w: number, h: number, d: number, color: number, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color, transparent: true }));
  m.mats.push({ mat: mesh.material, base: new THREE.Color(color) });
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
export function spawnMobAt(x: number, z: number, type: string, home?: { x: number; z: number }): Mob {
  const h = heightAt(x, z);
  const m: Mob = { type, pos: new THREE.Vector3(x + 0.5, h + 1.02, z + 0.5), vel: new THREE.Vector3(), yaw: Math.random() * Math.PI * 2, timer: 1, moving: false, flee: 0, hurtT: 0, health: type === 'villager' ? 12 : type === 'cow' ? 10 : type === 'chicken' ? 4 : type === 'zombie' ? 12 : type === 'skeleton' ? 8 : 8, phase: 0, legs: [], mats: [], home: home || null, kbT: 0, kbx: 0, kbz: 0, hostile: type === 'zombie' || type === 'skeleton', group: new THREE.Group() };
  const g = m.group;
  if (type === 'pig') {
    mobBox(m, g, 0.62, 0.5, 0.95, 0xeb9c9c, 0, 0.62, 0.05);
    mobBox(m, g, 0.5, 0.5, 0.42, 0xf0a8a8, 0, 0.72, -0.62);
    mobBox(m, g, 0.24, 0.16, 0.1, 0xd88181, 0, 0.66, -0.88);
    for (const [lx, lz] of [[-0.2, -0.32], [0.2, -0.32], [-0.2, 0.34], [0.2, 0.34]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.38, lz);
      mobBox(m, piv, 0.17, 0.38, 0.17, 0xdf8f8f, 0, -0.19, 0);
      g.add(piv); m.legs.push(piv);
    }
  } else if (type === 'sheep') {
    mobBox(m, g, 0.75, 0.7, 1.05, 0xe6e6e6, 0, 0.72, 0.05);
    mobBox(m, g, 0.36, 0.4, 0.4, 0xcdbdb0, 0, 0.95, -0.62);
    for (const [lx, lz] of [[-0.22, -0.32], [0.22, -0.32], [-0.22, 0.34], [0.22, 0.34]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.42, lz);
      mobBox(m, piv, 0.16, 0.42, 0.16, 0xcfcfcf, 0, -0.21, 0);
      g.add(piv); m.legs.push(piv);
    }
  } else if (type === 'cow') {
    mobBox(m, g, 0.72, 0.62, 1.0, 0x6b4a33, 0, 0.78, 0.05);
    mobBox(m, g, 0.3, 0.2, 0.3, 0xe8e4dc, 0, 0.85, 0.35);
    mobBox(m, g, 0.44, 0.44, 0.4, 0x5e4230, 0, 0.92, -0.66);
    mobBox(m, g, 0.46, 0.14, 0.1, 0xd8cfc4, 0, 0.84, -0.88);
    for (const [lx, lz] of [[-0.2, -0.32], [0.2, -0.32], [-0.2, 0.34], [0.2, 0.34]]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.48, lz);
      mobBox(m, piv, 0.16, 0.48, 0.16, 0x543a28, 0, -0.24, 0);
      g.add(piv); m.legs.push(piv);
    }
  } else if (type === 'chicken') {
    mobBox(m, g, 0.38, 0.38, 0.5, 0xececec, 0, 0.42, 0);
    mobBox(m, g, 0.22, 0.26, 0.2, 0xf4f4f4, 0, 0.66, -0.24);
    mobBox(m, g, 0.12, 0.07, 0.12, 0xe8b83a, 0, 0.62, -0.38);
    mobBox(m, g, 0.08, 0.1, 0.06, 0xd04040, 0, 0.5, -0.36);
    for (const lx of [-0.07, 0.07]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.2, 0);
      mobBox(m, piv, 0.05, 0.2, 0.05, 0xe8b83a, 0, -0.1, 0);
      g.add(piv); m.legs.push(piv);
    }
  } else if (type === 'zombie') {
    // 僵尸：绿色人形（双臂前伸）
    mobBox(m, g, 0.5, 0.72, 0.28, 0x3a7d44, 0, 0.84, 0); // 躯干
    const head = new THREE.Group();
    head.position.set(0, 1.32, 0);
    mobBox(m, head, 0.42, 0.42, 0.42, 0x5a9e4a, 0, 0.2, 0);
    mobBox(m, head, 0.1, 0.08, 0.02, 0x1c2e18, -0.1, 0.24, -0.215); // 眼
    mobBox(m, head, 0.1, 0.08, 0.02, 0x1c2e18, 0.1, 0.24, -0.215);
    g.add(head);
    m.head = head;
    for (const lx of [-0.33, 0.33]) { // 前伸手臂
      const arm = new THREE.Group();
      arm.position.set(lx, 1.14, -0.1);
      mobBox(m, arm, 0.18, 0.18, 0.62, 0x356e3c, 0, -0.02, -0.28);
      g.add(arm);
    }
    for (const lx of [-0.13, 0.13]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.48, 0);
      mobBox(m, piv, 0.2, 0.48, 0.2, 0x2a4a8a, 0, -0.24, 0);
      g.add(piv); m.legs.push(piv);
    }
  } else if (type === 'skeleton') {
    // 骷髅：灰白瘦削人形
    mobBox(m, g, 0.36, 0.7, 0.2, 0xd8d8d0, 0, 0.86, 0); // 躯干
    mobBox(m, g, 0.34, 0.08, 0.2, 0xbdbdb4, 0, 0.56, 0); // 骨盆
    const head = new THREE.Group();
    head.position.set(0, 1.34, 0);
    mobBox(m, head, 0.4, 0.4, 0.4, 0xe4e4dc, 0, 0.2, 0);
    mobBox(m, head, 0.09, 0.09, 0.02, 0x222222, -0.1, 0.24, -0.205); // 眼窝
    mobBox(m, head, 0.09, 0.09, 0.02, 0x222222, 0.1, 0.24, -0.205);
    g.add(head);
    m.head = head;
    for (const lx of [-0.28, 0.28]) {
      const arm = new THREE.Group();
      arm.position.set(lx, 1.16, 0);
      mobBox(m, arm, 0.13, 0.5, 0.13, 0xd0d0c8, 0, -0.22, -0.12);
      g.add(arm);
    }
    for (const lx of [-0.11, 0.11]) {
      const piv = new THREE.Group();
      piv.position.set(lx, 0.5, 0);
      mobBox(m, piv, 0.13, 0.5, 0.13, 0xd0d0c8, 0, -0.25, 0);
      g.add(piv); m.legs.push(piv);
    }
  } else { // villager 村民
    mobBox(m, g, 0.5, 0.85, 0.34, 0x7a5b3a, 0, 0.85, 0);
    mobBox(m, g, 0.56, 0.18, 0.4, 0x6a4f34, 0, 1.12, 0);
    mobBox(m, g, 0.4, 0.12, 0.12, 0x6a4f34, 0, 1.0, -0.2);
    const head = new THREE.Group();
    head.position.set(0, 1.32, 0);
    mobBox(m, head, 0.42, 0.42, 0.42, 0xc8a080, 0, 0.2, 0);
    mobBox(m, head, 0.1, 0.26, 0.1, 0xb08860, 0, 0.1, -0.24);
    mobBox(m, head, 0.36, 0.05, 0.02, 0x4a3a2a, 0, 0.3, -0.215);
    g.add(head);
    m.head = head;
  }
  mobs.push(m);
  scene.add(g);
  return m;
}
function disposeMob(m: Mob) {
  if (!m) return;
  scene.remove(m.group);
  m.group?.traverse((o: THREE.Object3D) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mat of mats) mat.dispose();
    }
  });
}
/* —— 实体存档快照（save.ts 经全局钩子调用，避免循环导入）：类型/位置/朝向/血量，上限 64 只取最近 —— */
export function serializeMobs() { return serializeEntities(mobs, player.pos, 64); }
export function restoreMobs(arr: unknown) {
  // Applying a save twice must replace the prior snapshot, not append a second
  // copy of every mob.  Mob geometry/materials are private to each instance.
  for (const m of mobs) disposeMob(m);
  mobs.length = 0;
  const list = deserializeEntities(arr);
  for (const e of list) {
    // 先按类型重建模型，再回填存档坐标/朝向/血量（跳过生成时的地表吸附）；村民随档恢复 home（恋家 AI 依赖）
    const m = spawnMobAt(Math.floor(e.x), Math.floor(e.z), e.type, e.home);
    m.pos.set(e.x, e.y, e.z);
    m.group.position.set(m.pos.x, m.pos.y, m.pos.z);
    m.yaw = e.yaw;
    m.health = e.health;
  }
  return list.length;
}
globalThis.__mobSerializer = serializeMobs;
globalThis.__mobRestorer = restoreMobs;

export function killMob(m: Mob) {
  m.dying = 0.9; // 倒地死亡动画
  m.deathDir = Math.random() < 0.5 ? 1 : -1;
  playTone(320, 0.22, 'square', 0.1, 90);
}
export function updateMobs(dt: number) {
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
        const dp = (t: number, n: number) => { for (let k = 0; k < n; k++) spawnDrop(m.pos.x + 0.5, m.pos.y + 0.4, m.pos.z + 0.5, t); };
        if (m.type === 'cow') dp(IT_BEEF_RAW, 1 + (Math.random() * 2 | 0));         // 牛→生牛肉（熔炉可烤成牛排）
        else if (m.type === 'pig') dp(IT_PORK_RAW, 1 + (Math.random() * 2 | 0));    // 猪→生猪排（熔炉可烤成熟猪排）
        else if (m.type === 'chicken') dp(IT_FEATHER, 1 + (Math.random() * 2 | 0)); // 鸡→羽毛
        else if (m.type === 'sheep') dp(WOOL_WHITE, 1);                            // 羊→羊毛
        else if (m.type === 'zombie') dp(IT_FLESH, 1 + (Math.random() * 2 | 0));   // 僵尸→腐肉
        else if (m.type === 'skeleton') { dp(IT_BONE, Math.random() * 3 | 0); dp(IT_ARROW, Math.random() * 3 | 0); } // 骷髅→骨头
          disposeMob(m);
          mobs.splice(i, 1);
      }
      continue;
    }
    const d2p = (m.pos.x - player.pos.x) ** 2 + (m.pos.z - player.pos.z) ** 2;
      if (d2p > 80 * 80) { disposeMob(m); mobs.splice(i, 1); continue; }
    m.timer -= dt;
    m.hurtT = Math.max(0, m.hurtT - dt);
    // 金块磁石：附近动物被吸引（每 2 秒扫描一次）
    if (m.type !== 'villager') {
      m.magT = (m.magT ?? Math.random() * 2) - dt;
      if (m.magT <= 0) {
        m.magT = 2;
        m.magnet = null;
        const mx = Math.floor(m.pos.x), my = Math.floor(m.pos.y), mz = Math.floor(m.pos.z);
        outer: for (let dy = -1; dy <= 1; dy++) for (let dx = -12; dx <= 12; dx++) for (let dz = -12; dz <= 12; dz++) {
          if (getBlock(mx + dx, my + dy, mz + dz) === GOLD_BLOCK) { m.magnet = { x: mx + dx + 0.5, z: mz + dz + 0.5 }; break outer; }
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
    if (m.sndT <= 0) { m.sndT = 6 + Math.random() * 10; if (d2p < 14 * 14 && m.flee <= 0) sndMob(m.type, 0.6); }
    // —— 敌对生物 AI（僵尸追击近战 / 骷髅保持距离射箭；白天日光燃烧）——
    if (m.hostile) {
      m.flee = 0; // 敌对生物被打不逃跑，继续追击
      const dist = Math.sqrt(d2p);
      const dxp = player.pos.x - m.pos.x, dzp = player.pos.z - m.pos.z;
      // 日光燃烧：白天 + 头顶天空光满级时周期性掉血并冒烟
      const daylight = dayTime > 1000 && dayTime < 11500;
      const raw = getLightRaw(Math.floor(m.pos.x), Math.floor(m.pos.y + 1.5), Math.floor(m.pos.z));
      if (daylight && (raw >> 4) >= 15) {
        m.burnAcc = (m.burnAcc || 0) + dt;
        m.hurtT = 0.25;
        // 燃烧烟雾：约 1 缕/秒（池化粒子，零稳态分配）
        m.smokeT = (m.smokeT ?? 0) - dt;
        if (m.smokeT <= 0) { m.smokeT = 1; emitSmoke(m.pos.x, m.pos.y + 1.35, m.pos.z); }
        if (m.burnAcc > 0.5) {
          m.burnAcc = 0;
          m.health -= 2;
          burst(m.pos.x, m.pos.y + 1.3, m.pos.z, 0xff8a2a);
          if (m.health <= 0 && m.dying === undefined) killMob(m);
        }
      }
      if (!dead && dist < 24 && m.dying === undefined) {
        m.moving = true;
        m.yaw = Math.atan2(-dxp, -dzp); // 面向玩家
        if (m.type === 'zombie') {
          // 近战：贴身接触造成伤害（带冷却），并给玩家一点击退
          m.atkCd = Math.max(0, (m.atkCd || 0) - dt);
          if (dist < 1.6 && Math.abs(player.pos.y - m.pos.y) < 2 && m.atkCd <= 0) {
            m.atkCd = 1.2;
            damage(3, 'causeZombie');
            const dl = Math.max(0.001, Math.hypot(dxp, dzp));
            player.vel.x += dxp / dl * 4; player.vel.z += dzp / dl * 4; player.vel.y = Math.max(player.vel.y, 3);
            sndMob('zombie', 0.9);
          }
        } else {
          // 骷髅：>16 靠近，<9 后撤，10-16 间定点射箭（复用投掷物系统）
          if (dist > 16) { /* 面向玩家前进 */ }
          else if (dist < 9) m.yaw = Math.atan2(dxp, dzp); // 掉头后撤
          else m.moving = false;
          m.shootT = (m.shootT ?? 1.2 + Math.random()) - dt;
          if (m.shootT <= 0 && dist < 17 && dist > 4) {
            m.shootT = 2 + Math.random() * 1.6;
            const sx = m.pos.x, sy = m.pos.y + 1.4, sz = m.pos.z;
            const dx3 = player.pos.x - sx, dy3 = player.pos.y + 1.0 - sy, dz3 = player.pos.z - sz;
            const dl = Math.max(0.001, Math.hypot(dx3, dy3, dz3));
            const sp = 20;
            spawnArrow(sx + dx3 / dl * 0.7, sy, sz + dz3 / dl * 0.7, dx3 / dl * sp, dy3 / dl * sp + dl * 0.28, dz3 / dl * sp, 3, true);
            playTone(500, 0.1, 'square', 0.07, 200);
          }
        }
      } else if (m.timer <= 0) {
        if (Math.random() < 0.45) { m.moving = false; m.timer = 1.5 + Math.random() * 2.5; }
        else { m.moving = true; m.yaw = Math.random() * Math.PI * 2; m.timer = 1 + Math.random() * 2.5; }
      }
    } else if (m.flee > 0) { m.flee -= dt; m.moving = true; }
    else if (m.timer <= 0) {
      if (Math.random() < 0.45) { m.moving = false; m.timer = 1.5 + Math.random() * 2.5; }
      else { m.moving = true; m.yaw = Math.random() * Math.PI * 2; m.timer = 1 + Math.random() * 2.5; }
    }
    let grounded = false;
    m.vel.y -= 24 * dt;
    let ny = m.pos.y + m.vel.y * dt;
    if (isSolid(getBlock(Math.floor(m.pos.x), Math.floor(ny), Math.floor(m.pos.z)))) {
      if (m.vel.y < 0) { ny = Math.floor(ny) + 1; grounded = true; }
      m.vel.y = 0;
    }
    m.pos.y = ny;
    if (m.moving) {
      const sp = m.type === 'villager' ? 1.0 : m.flee > 0 ? 3.4 : 1.25;
      // 村民恋家：离村太远就往回走
      if (m.type === 'villager' && m.home && m.flee <= 0) {
        const dh = Math.hypot(m.pos.x - m.home.x, m.pos.z - m.home.z);
        if (dh > 14) m.yaw = Math.atan2(-(m.home.x - m.pos.x), -(m.home.z - m.pos.z));
      }
      // 金块吸引：朝金块走
      if (m.magnet && m.flee <= 0) {
        const dh = Math.hypot(m.magnet.x - m.pos.x, m.magnet.z - m.pos.z);
        if (dh > 1.6 && dh < 26) m.yaw = Math.atan2(-(m.magnet.x - m.pos.x), -(m.magnet.z - m.pos.z));
        else m.moving = dh > 1.6;
      }
      const dx = -Math.sin(m.yaw) * sp * dt, dz = -Math.cos(m.yaw) * sp * dt;
      const nx = m.pos.x + dx, nz = m.pos.z + dz;
      if (isSolid(getBlock(Math.floor(nx), Math.floor(m.pos.y + 0.2), Math.floor(nz)))) {
        if (grounded && !isSolid(getBlock(Math.floor(nx), Math.floor(m.pos.y + 1.2), Math.floor(nz)))) m.vel.y = 6.4;
        else m.yaw += Math.PI * (0.5 + Math.random() * 0.5);
      } else { m.pos.x = nx; m.pos.z = nz; }
      m.phase += dt * sp * 4.5;
    }
    if (m.type === 'villager' && m.head) m.head.rotation.x = Math.sin(m.phase * 0.5) * 0.08;
    // 击退位移（衰减）
    if (m.kbT > 0) {
      m.kbT -= dt;
      const nx2 = m.pos.x + m.kbx * dt, nz2 = m.pos.z + m.kbz * dt;
      if (!isSolid(getBlock(Math.floor(nx2), Math.floor(m.pos.y + 0.2), Math.floor(nz2)))) { m.pos.x = nx2; m.pos.z = nz2; }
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
      if (!isSolid(getBlock(x, h + 1, z)) && !isSolid(getBlock(x, h + 2, z))) spawnMobAt(x, z, 'villager', home);
    }
    const animalCount = mobs.filter(m => m.type !== 'villager' && !m.hostile).length;
    if (animalCount < 8) {
      const a = Math.random() * Math.PI * 2, d = 22 + Math.random() * 16;
      const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
      const h = heightAt(x, z);
      const surf = getBlock(x, h, z);
      const grassy = surf === GRASS || surf === GRASS_SWAMP || surf === GRASS_JUNGLE;
      if (h > SEA + 1 && grassy && !isSolid(getBlock(x, h + 1, z)) && !isSolid(getBlock(x, h + 2, z))) {
        const r = Math.random();
        const type = r < 0.28 ? 'pig' : r < 0.56 ? 'sheep' : r < 0.8 ? 'cow' : 'chicken';
        spawnMobAt(x, z, type);
      }
    }
    // —— 敌对生物生成：夜晚（或黑暗处）+ 距玩家 20-40 格 + 上限 8 只 ——
    const daylight = dayTime > 1000 && dayTime < 11500;
    const hostileCount = mobs.filter(m => m.hostile).length;
    if (!dead && !daylight && hostileCount < 8) {
      const a = Math.random() * Math.PI * 2, d = 20 + Math.random() * 20;
      const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
      const h = heightAt(x, z);
      if (h > SEA + 1 && !isSolid(getBlock(x, h + 1, z)) && !isSolid(getBlock(x, h + 2, z)) && getBlock(x, h + 1, z) === 0) {
        const raw = getLightRaw(x, h + 1, z);
        const dark = (raw & 15) < 8 && (!daylight || (raw >> 4) < 8); // 方块光低，且非白天日光直射
        if (dark) spawnMobAt(x, z, Math.random() < 0.6 ? 'zombie' : 'skeleton');
      }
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
