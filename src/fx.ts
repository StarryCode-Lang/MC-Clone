import { itemSpriteGeometry, itemSpriteMaterial } from './creative';
import { isPlant } from './blocks';
/* 我的世界 — 网页版
 * 特效（粒子 / 燃烧烟雾 / 掉落物 / 火苗 / 气泡 / 动态点光）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { EYE, PH, PW, curBright, reducedMotion } from './config';
import { CANDLE, TORCH, isItem, isTorch } from './blocks';
import { tileAvg } from './atlas';
import { chunks, ckey, getBlock } from './world';
import { matOpaque, uLightsUniform } from './mesher';
import { camera, scene } from './render';
import { isSolid, player } from './player';
import { addItem, blockGeo } from './inventory';
import { killMob, mobs, spawnMobAt } from './entities';
import { camDir } from './interaction';
import { playTone, sndHurt, sndMob } from './audio';
import { damage } from './survival';


/* ============================================================
   PARTICLES
============================================================ */
interface ParticleBurst { pts: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>; vel: THREE.Vector3[]; life: number }
const particles: ParticleBurst[] = [];
export function spawnParticles(bx: number, by: number, bz: number, tile: number) { burst(bx, by, bz, tileAvg[tile] ?? 0x888888); }
/** 进食粒子：嘴部附近少量食物碎屑（官方 Food：食物粒子从玩家嘴部生成） */
export function spawnEatParticles(x: number, y: number, z: number, colorHex: number) {
  const n = 4;
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(n * 3);
  const vel: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    p[i * 3] = x + (Math.random() - 0.5) * 0.26;
    p[i * 3 + 1] = y + (Math.random() - 0.5) * 0.18;
    p[i * 3 + 2] = z + (Math.random() - 0.5) * 0.26;
    vel.push(new THREE.Vector3((Math.random() - 0.5) * 0.9, Math.random() * 0.6 - 0.15, (Math.random() - 0.5) * 0.9));
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const mat = new THREE.PointsMaterial({ color: new THREE.Color(colorHex).multiplyScalar(Math.max(0.3, curBright)), size: 0.08 });
  const pts = new THREE.Points(g, mat);
  scene.add(pts);
  particles.push({ pts, vel, life: 0.3 + Math.random() * 0.2 });
}
export function burst(x: number, y: number, z: number, colorHex: number) {
  const n = 14;
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(n * 3);
  const vel: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    p[i * 3] = x + 0.15 + Math.random() * 0.7;
    p[i * 3 + 1] = y + 0.15 + Math.random() * 0.7;
    p[i * 3 + 2] = z + 0.15 + Math.random() * 0.7;
    vel.push(new THREE.Vector3((Math.random() - 0.5) * 3.5, Math.random() * 4 + 1, (Math.random() - 0.5) * 3.5));
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const mat = new THREE.PointsMaterial({ color: new THREE.Color(colorHex).multiplyScalar(Math.max(0.3, curBright)), size: 0.14 });
  const pts = new THREE.Points(g, mat);
  scene.add(pts);
  particles.push({ pts, vel, life: 0.55 + Math.random() * 0.25 });
}
export function updateParticles(dt: number) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= dt;
    const position = pt.pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = position.array as Float32Array;
    for (let j = 0; j < pt.vel.length; j++) {
      pt.vel[j].y -= 18 * dt;
      arr[j * 3] += pt.vel[j].x * dt;
      arr[j * 3 + 1] += pt.vel[j].y * dt;
      arr[j * 3 + 2] += pt.vel[j].z * dt;
    }
    position.needsUpdate = true;
    if (pt.life <= 0) { scene.remove(pt.pts); pt.pts.geometry.dispose(); pt.pts.material.dispose(); particles.splice(i, 1); }
  }
}

/* —— 燃烧烟雾（僵尸日光燃烧等）：定点池化粒子（固定 THREE.Points + 环形覆盖，零稳态分配）——
 * 灰色、缓慢上升，约 1 缕/秒由 entities.ts 的燃烧分支调用；死亡粒子沉到视野外回收。 */
const SMOKE_N = 96;
const smokeGeo = new THREE.BufferGeometry();
const smokePos = new Float32Array(SMOKE_N * 3);
const smokeVel = new Float32Array(SMOKE_N * 3);
const smokeCol = new Float32Array(SMOKE_N * 3);
const smokeLife = new Float32Array(SMOKE_N);
for (let i = 0; i < SMOKE_N; i++) smokePos[i * 3 + 1] = -9999; // 初始沉入视野外
smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
smokeGeo.setAttribute('color', new THREE.BufferAttribute(smokeCol, 3));
const smokePts = new THREE.Points(smokeGeo, new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false }));
smokePts.frustumCulled = false; // 粒子散布全场且动态回收，关闭包围球剔除
scene.add(smokePts);
let smokeCursor = 0;
export function emitSmoke(x: number, y: number, z: number) {
  const i = smokeCursor; smokeCursor = (smokeCursor + 1) % SMOKE_N; // 环形覆盖最旧粒子（不分配）
  smokePos[i * 3] = x + (Math.random() - 0.5) * 0.3;
  smokePos[i * 3 + 1] = y + Math.random() * 0.2;
  smokePos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.3;
  smokeVel[i * 3] = (Math.random() - 0.5) * 0.25;
  smokeVel[i * 3 + 1] = 0.8 + Math.random() * 0.6; // 上升
  smokeVel[i * 3 + 2] = (Math.random() - 0.5) * 0.25;
  const g = 0.35 + Math.random() * 0.22; // 灰色深浅
  smokeCol[i * 3] = g; smokeCol[i * 3 + 1] = g; smokeCol[i * 3 + 2] = g;
  smokeLife[i] = 1.2 + Math.random() * 0.5;
}
export function updateSmoke(dt: number) {
  let any = false;
  for (let i = 0; i < SMOKE_N; i++) {
    if (smokeLife[i] <= 0) continue;
    any = true;
    smokeLife[i] -= dt;
    if (smokeLife[i] <= 0) { smokePos[i * 3 + 1] = -9999; continue; } // 到寿回收
    smokePos[i * 3] += smokeVel[i * 3] * dt;
    smokePos[i * 3 + 1] += smokeVel[i * 3 + 1] * dt;
    smokePos[i * 3 + 2] += smokeVel[i * 3 + 2] * dt;
  }
  if (any) { smokeGeo.attributes.position.needsUpdate = true; smokeGeo.attributes.color.needsUpdate = true; }
}

/* —— 掉落物实体：小方块/模型旋转落地，再吸附飞向玩家拾取 —— */
interface DropEntity { mesh: THREE.Mesh; type: number; vy: number; vx: number; vz: number; hold: number; age: number }
const drops: DropEntity[] = [];
function disposePrivateMesh(mesh: THREE.Mesh) {
  if (!mesh) return;
  if (mesh.geometry) mesh.geometry.dispose();
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const mat of mats) if (mat) mat.dispose();
}
function removeDropMesh(mesh: THREE.Mesh, type: number) {
  scene.remove(mesh);
  // Item and block drops use shared cached geometry/materials.
  if (!isItem(type) && !isPlant(type) && !isTorch(type)) return;
  // sprite geometry/material are also shared, so nothing to dispose here.
}
export function spawnDrop(x: number, y: number, z: number, type: number, vx = 0, vz = 0, hold = 0.4) {
  let mesh: THREE.Mesh;
  if (isItem(type) || isPlant(type) || isTorch(type)) { mesh = new THREE.Mesh(itemSpriteGeometry(type), itemSpriteMaterial(type)); mesh.scale.setScalar(0.35); }
  else { mesh = new THREE.Mesh(blockGeo(type), matOpaque); mesh.scale.setScalar(0.16); }
  mesh.position.set(x, y, z);
  scene.add(mesh);
  drops.push({ mesh, type, vy: 3.2, vx, vz, hold, age: 0 });
}
export function updateDrops(dt: number, now: number) {
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    d.age += dt;
    d.mesh.rotation.y = now * 2.2;
    const p = d.mesh.position;
    if (d.age < d.hold) { // 掉落弹跳落地（Q 丢弃可带投掷初速）
      d.vy -= 16 * dt;
      p.y += d.vy * dt;
      if (d.vx || d.vz) {
        const nx = p.x + d.vx * dt, nz = p.z + d.vz * dt;
        if (!isSolid(getBlock(Math.floor(nx), Math.floor(p.y), Math.floor(nz)))) { p.x = nx; p.z = nz; }
        d.vx *= Math.max(0, 1 - 2.5 * dt); d.vz *= Math.max(0, 1 - 2.5 * dt);
      }
      if (d.vy < 0 && isSolid(getBlock(Math.floor(p.x), Math.floor(p.y - 0.08), Math.floor(p.z)))) { p.y = Math.floor(p.y - 0.08) + 1.12; d.vy = 0; }
    } else { // 吸向玩家拾取
      const tx = player.pos.x, ty = player.pos.y + 0.9, tz = player.pos.z;
      const dx = tx - p.x, dy = ty - p.y, dz = tz - p.z;
      const dl = Math.max(0.001, Math.hypot(dx, dy, dz));
      const sp = Math.min(15, 3 + d.age * 8);
      p.x += dx / dl * sp * dt; p.y += dy / dl * sp * dt; p.z += dz / dl * sp * dt;
      if (dl < 0.55) {
        addItem(d.type);
        playTone(760, 0.06, 'square', 0.05, 980);
        removeDropMesh(d.mesh, d.type);
        drops.splice(i, 1);
        continue;
      }
    }
    if (d.age > 60) { removeDropMesh(d.mesh, d.type); drops.splice(i, 1); }
  }
}

/* —— 箭矢/投掷物实体：抛物线飞行；箭造成伤害，雪球/鸡蛋/珍珠带专属效果 —— */
type ProjectileKind = 'snowball' | 'egg' | 'pearl';
interface Projectile { mesh: THREE.Mesh; vx: number; vy: number; vz: number; dmg: number; life: number; hostile?: boolean; kind?: ProjectileKind }
const arrows: Projectile[] = [];
export function projectileCount() { return arrows.length; }
function canStandAt(x: number, y: number, z: number) {
  const x0 = Math.floor(x - PW), x1 = Math.floor(x + PW - 1e-6);
  const z0 = Math.floor(z - PW), z1 = Math.floor(z + PW - 1e-6);
  const y0 = Math.floor(y), y1 = Math.floor(y + PH - 1e-6);
  for (let yy = y0; yy <= y1; yy++) for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) {
    if (isSolid(getBlock(xx, yy, zz))) return false;
  }
  return true;
}
function safeTeleport(x: number, y: number, z: number) {
  const candidates: Array<[number, number, number]> = [[x, y, z], [x, y + 1, z], [x, y + 2, z], [x + 1, y, z], [x - 1, y, z], [x, y, z + 1], [x, y, z - 1]];
  for (const [cx, cy, cz] of candidates) if (canStandAt(cx, cy, cz)) { player.pos.set(cx, cy, cz); return true; }
  return false;
}
export function spawnArrow(x: number, y: number, z: number, vx: number, vy: number, vz: number, dmg: number, hostile = false) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.55), new THREE.MeshBasicMaterial({ color: hostile ? 0x9a8a6a : 0x8a6b47 }));
  m.position.set(x, y, z);
  scene.add(m);
  arrows.push({ mesh: m, vx, vy, vz, dmg, life: 12, hostile }); // hostile=true：骷髅射出，会伤害玩家
}
/* 投掷物：雪球=击退、鸡蛋=1/8 孵小鸡、末影珍珠=落点传送 */
export function throwProj(kind: ProjectileKind) {
  const d = camDir();
  const col = kind === 'snowball' ? 0xeef3fa : kind === 'egg' ? 0xe8dcc8 : 0x2a8a7a;
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), new THREE.MeshBasicMaterial({ color: col }));
  m.position.set(player.pos.x + d.x * 0.7, player.pos.y + EYE - 0.05, player.pos.z + d.z * 0.7);
  scene.add(m);
  arrows.push({ mesh: m, vx: d.x * 16, vy: d.y * 16 + 2.5, vz: d.z * 16, dmg: 0, life: 8, kind });
  playTone(300, 0.1, 'square', 0.06, 120);
}
export function updateArrows(dt: number) {
  for (let i = arrows.length - 1; i >= 0; i--) {
    const a = arrows[i];
    const kind = a.kind || 'arrow';
    a.life -= dt;
    a.vy -= 20 * dt;
    const p = a.mesh.position;
    const nx = p.x + a.vx * dt, ny = p.y + a.vy * dt, nz = p.z + a.vz * dt;
    // Substep fast projectiles so a 20-block/s arrow cannot skip through a
    // thin wall between two render frames.
    const travel = Math.hypot(nx - p.x, ny - p.y, nz - p.z);
    let blockHit = false;
    const steps = Math.max(1, Math.ceil(travel / 0.35));
    for (let si = 1; si <= steps; si++) {
      const f = si / steps;
      if (isSolid(getBlock(Math.floor(p.x + (nx - p.x) * f), Math.floor(p.y + (ny - p.y) * f), Math.floor(p.z + (nz - p.z) * f)))) {
        p.set(p.x + (nx - p.x) * f, p.y + (ny - p.y) * f, p.z + (nz - p.z) * f);
        blockHit = true;
        break;
      }
    }
    if (blockHit) {
      if (kind === 'pearl') { // 末影珍珠：落点传送
        safeTeleport(p.x - a.vx * 0.02, p.y + 0.2, p.z - a.vz * 0.02);
        player.vel.set(0, 0, 0);
        burst(p.x, p.y, p.z, 0x2a8a7a);
        sndHurt(0.35);
        damage(2, 'causeFall');
      } else if (kind === 'egg') { // 鸡蛋：1/8 孵出小鸡
        burst(p.x, p.y, p.z, 0xe8dcc8);
        if (Math.random() < 0.125) spawnMobAt(Math.floor(p.x), Math.floor(p.z), 'chicken');
      } else if (kind === 'snowball') {
        burst(p.x, p.y, p.z, 0xeef3fa);
      }
      scene.remove(a.mesh); disposePrivateMesh(a.mesh); arrows.splice(i, 1); continue;
    }
    p.set(nx, ny, nz);
    a.mesh.lookAt(p.x + a.vx, p.y + a.vy, p.z + a.vz);
    // 敌方箭矢命中玩家（骷髅射击；出手 0.2s 后才判定，避免自伤）
    if (a.hostile && a.life < 11.8) {
      const dxp = player.pos.x - p.x, dyp = player.pos.y + 0.9 - p.y, dzp = player.pos.z - p.z;
      if (dxp * dxp + dyp * dyp + dzp * dzp < 0.7) {
        damage(Math.round(a.dmg), 'causeArrow');
        const dl = Math.max(0.001, Math.hypot(a.vx, a.vz));
        player.vel.x += a.vx / dl * 3; player.vel.z += a.vz / dl * 3;
        scene.remove(a.mesh); disposePrivateMesh(a.mesh); arrows.splice(i, 1); continue;
      }
    }
    let hit = false;
    for (const m of mobs) {
      if (m.dying !== undefined) continue;
      const dx = m.pos.x - p.x, dy = m.pos.y + 0.6 - p.y, dz = m.pos.z - p.z;
      if (dx * dx + dy * dy + dz * dz < 1.2) {
        if (kind === 'arrow') {
          m.health -= a.dmg; m.hurtT = 0.35; m.flee = 3.5; m.moving = true;
          const dl = Math.max(0.001, Math.hypot(a.vx, a.vz));
          m.kbx = a.vx / dl * 6; m.kbz = a.vz / dl * 6; m.kbT = 0.4;
          m.vel.y = Math.max(m.vel.y, 3);
          sndHurt(0.5); sndMob(m.type, 0.7);
          if (m.health <= 0 && m.dying === undefined) killMob(m);
        } else { // 投掷物：仅击退（雪球重击退，珍珠附带传送）
          const kb = kind === 'snowball' ? 5 : 3;
          const dl = Math.max(0.001, Math.hypot(a.vx, a.vz));
          m.kbx = a.vx / dl * kb; m.kbz = a.vz / dl * kb; m.kbT = 0.4;
          m.vel.y = Math.max(m.vel.y, 2.4);
          m.hurtT = 0.3; m.flee = 2.5; m.moving = true;
          sndMob(m.type, 0.5);
          if (kind === 'pearl') {
            safeTeleport(p.x, p.y + 0.2, p.z);
            player.vel.set(0, 0, 0);
            burst(p.x, p.y, p.z, 0x2a8a7a);
            sndHurt(0.35);
            damage(2, 'causeFall');
          }
        }
        hit = true; break;
      }
    }
    if (hit) { scene.remove(a.mesh); disposePrivateMesh(a.mesh); arrows.splice(i, 1); continue; }
    if (a.life <= 0 || p.y < -10) { scene.remove(a.mesh); disposePrivateMesh(a.mesh); arrows.splice(i, 1); }
  }
}

/* —— 蜡烛火苗（公告牌精灵 + 加色混合光晕 + 摇曳动画）—— */
/* —— 蜡烛火苗（泪滴形火焰 + 加色混合光晕 + 摇曳动画）—— */
const flameTex = (() => {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 128;
  const g2 = cv.getContext('2d');
  if (!g2) throw new Error('2D canvas is required for the flame texture');
  // 外圈暖光晕
  const halo = g2.createRadialGradient(64, 58, 4, 64, 58, 60);
  halo.addColorStop(0, 'rgba(255,180,90,0.5)');
  halo.addColorStop(0.4, 'rgba(255,140,55,0.2)');
  halo.addColorStop(1, 'rgba(255,120,40,0)');
  g2.fillStyle = halo; g2.fillRect(0, 0, 128, 128);
  // 泪滴形火苗（贝塞尔：尖端朝上，鼓腹在下）
  const grad = g2.createRadialGradient(64, 66, 3, 64, 60, 30);
  grad.addColorStop(0, 'rgba(255,252,220,1)');
  grad.addColorStop(0.45, 'rgba(255,196,90,0.95)');
  grad.addColorStop(0.8, 'rgba(255,128,36,0.55)');
  grad.addColorStop(1, 'rgba(255,90,20,0)');
  g2.fillStyle = grad;
  g2.beginPath();
  g2.moveTo(64, 8);
  g2.bezierCurveTo(78, 34, 92, 52, 92, 72);
  g2.bezierCurveTo(92, 92, 80, 102, 64, 102);
  g2.bezierCurveTo(48, 102, 36, 92, 36, 72);
  g2.bezierCurveTo(36, 52, 50, 34, 64, 8);
  g2.fill();
  // 蓝色焰心底部（官方细节）
  const blue = g2.createRadialGradient(64, 94, 1, 64, 94, 14);
  blue.addColorStop(0, 'rgba(120,160,255,0.5)');
  blue.addColorStop(1, 'rgba(120,160,255,0)');
  g2.fillStyle = blue; g2.fillRect(48, 80, 32, 28);
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  return t;
})();
const flameGeo = new THREE.PlaneGeometry(2.6, 2.6);
const flameMat = new THREE.MeshBasicMaterial({ map: flameTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
type LightEmitter = { x: number; y: number; z: number; t: number };
const flamePool = new Map<string, THREE.Mesh>();
let flameScanFrame = 0;
let flameScanChunk = '';
let flameWant = new Map<string, LightEmitter>();
export function updateFlames(now: number) {
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  const chunkKey = pcx + ',' + pcz;
  // 光源集合变化远低于火焰动画帧率。每 12 帧或跨区块时重建一次候选集，
  // 其余帧只更新最多 30 个精灵，避免奇观中的大量荧石反复进入 JS 扫描。
  if (chunkKey !== flameScanChunk || (flameScanFrame++ % 12) === 0) {
    flameScanChunk = chunkKey;
    const next = new Map<string, LightEmitter>();
    let count = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const ch = chunks.get(ckey(pcx + dx, pcz + dz));
      if (!ch || !ch.emitters) continue;
      for (const e of ch.emitters) {
        const tor = isTorch(e.t);
        if (e.t !== CANDLE && !tor) continue;
        const d2 = (e.x - player.pos.x) ** 2 + (e.y - player.pos.y) ** 2 + (e.z - player.pos.z) ** 2;
        if (d2 > 48 * 48 || count >= 30) continue;
        count++;
        next.set(e.x + ',' + e.y + ',' + e.z, e);
      }
    }
    flameWant = next;
  }
  for (const [k, m] of flamePool) if (!flameWant.has(k)) { scene.remove(m); flamePool.delete(k); }
  for (const [k, e] of flameWant) {
    let m = flamePool.get(k);
    if (!m) {
      m = new THREE.Mesh(flameGeo, flameMat);
      m.renderOrder = 5;
      scene.add(m);
      flamePool.set(k, m);
    }
    // 减弱动效（无障碍）：摇曳/闪烁幅度归零，火苗保持静止（光照与光晕不受影响）
    const rm = reducedMotion();
    const sway = rm ? 0 : Math.sin(now * 9 + e.x * 3.1 + e.z) * 0.025;
    if (isTorch(e.t)) {
      // 火把焰：贴在木棍顶端的小火苗（顶置略高，墙式略低）
      m.position.set(e.x + sway * 0.6, e.y + (e.t === TORCH ? 0.22 : 0.12), e.z + sway * 0.4);
      const fs = 0.52 + (rm ? 0 : Math.sin(now * 13 + e.z * 5.3) * 0.05 + Math.sin(now * 29 + e.x) * 0.03);
      m.scale.set(fs, fs * 1.15, 1);
    } else {
      m.position.set(e.x + sway * 0.2, e.y + 0.03, e.z + sway * 0.2);
      const fs = 0.14 + (rm ? 0 : Math.sin(now * 13 + e.z * 5.3) * 0.008);
      m.scale.set(fs, fs * (1.05 + (rm ? 0 : Math.sin(now * 17 + e.x * 2) * 0.08)), 1);
    }
    m.lookAt(camera.position);
  }
}
/* —— 动态点光 uniforms：取最近的 8 个光源（光晕照亮周围方块）——
 * 零分配：预定长数组 + 有序插入（等距时保持遍历顺序，与原 Array.sort 稳定排序行为一致） */
const _topD = new Float64Array(8);
const _topE: Array<LightEmitter | undefined> = new Array(8);
let lightScanFrame = 0;
export function updateLightUniforms() {
  // 点光位置无需以显示帧率重选；15 Hz 足以跟随玩家，扫描开销降至约四分之一。
  if ((lightScanFrame++ & 3) !== 0) return;
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  let topN = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const ch = chunks.get(ckey(pcx + dx, pcz + dz));
    if (!ch || !ch.emitters) continue;
    for (const e of ch.emitters) {
      const d2 = (e.x - player.pos.x) ** 2 + (e.y - player.pos.y) ** 2 + (e.z - player.pos.z) ** 2;
      if (d2 >= 36 * 36) continue;
      if (topN === 8 && d2 >= _topD[7]) continue;
      let i = topN < 8 ? topN++ : 7;
      while (i > 0 && _topD[i - 1] > d2) { _topD[i] = _topD[i - 1]; _topE[i] = _topE[i - 1]; i--; }
      _topD[i] = d2; _topE[i] = e;
    }
  }
  const u = uLightsUniform.value;
  for (let i = 0; i < 8; i++) {
    if (i < topN) {
      const e = _topE[i];
      const light = u[i];
      if (e && light) light.set(e.x, e.y + 0.1, e.z, e.t === CANDLE ? 9 : isTorch(e.t) ? 12 : 14);
    } else u[i]?.set(0, 0, 0, 0);
  }
}

/* —— 水下气泡 —— */
interface BubbleBurst { pts: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>; vel: number[]; life: number }
const bubbles: BubbleBurst[] = [];
export function spawnBubbles() {
  const n = 3;
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(n * 3);
  const vel: number[] = [];
  for (let i = 0; i < n; i++) {
    p[i * 3] = player.pos.x + (Math.random() - 0.5) * 0.5;
    p[i * 3 + 1] = player.pos.y + 0.5 + Math.random() * 0.9;
    p[i * 3 + 2] = player.pos.z + (Math.random() - 0.5) * 0.5;
    vel.push(0.8 + Math.random() * 0.9);
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const mat = new THREE.PointsMaterial({ color: 0xcfe6ff, size: 0.09, transparent: true, opacity: 0.85 });
  const pts = new THREE.Points(g, mat);
  scene.add(pts);
  bubbles.push({ pts, vel, life: 1.4 });
}
export function updateBubbles(dt: number, now: number) {
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i];
    b.life -= dt;
    const position = b.pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = position.array as Float32Array;
    for (let j = 0; j < b.vel.length; j++) {
      arr[j * 3 + 1] += b.vel[j] * dt;
      arr[j * 3] += Math.sin(now * 7 + j * 2.1) * 0.16 * dt;
    }
    position.needsUpdate = true;
    if (b.life <= 0) { scene.remove(b.pts); b.pts.geometry.dispose(); b.pts.material.dispose(); bubbles.splice(i, 1); }
  }
}
