/* 我的世界 — 网页版
 * 特效（粒子 / 掉落物 / 火苗 / 气泡 / 动态点光）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { EYE, curBright } from './config';
import { CANDLE, TORCH, isItem, isTorch } from './blocks';
import { tileAvg } from './atlas';
import { chunks, ckey, getBlock } from './world';
import { matOpaque, uLightsUniform } from './mesher';
import { camera, scene } from './render';
import { isSolid, player } from './player';
import { addItem, blockGeo } from './inventory';
import { buildItemModel } from './menus';
import { killMob, mobs, spawnMobAt } from './entities';
import { camDir } from './interaction';
import { playNoise, playTone, sndHurt, sndMob } from './audio';
import { damage } from './survival';


/* ============================================================
   PARTICLES
============================================================ */
const particles = [];
export function spawnParticles(bx, by, bz, tile) { burst(bx, by, bz, tileAvg[tile] ?? 0x888888); }
export function burst(x, y, z, colorHex) {
  const n = 14;
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(n * 3);
  const vel = [];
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
export function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= dt;
    const arr = pt.pts.geometry.attributes.position.array;
    for (let j = 0; j < pt.vel.length; j++) {
      pt.vel[j].y -= 18 * dt;
      arr[j * 3] += pt.vel[j].x * dt;
      arr[j * 3 + 1] += pt.vel[j].y * dt;
      arr[j * 3 + 2] += pt.vel[j].z * dt;
    }
    pt.pts.geometry.attributes.position.needsUpdate = true;
    if (pt.life <= 0) { scene.remove(pt.pts); pt.pts.geometry.dispose(); pt.pts.material.dispose(); particles.splice(i, 1); }
  }
}

/* —— 掉落物实体：小方块/模型旋转落地，再吸附飞向玩家拾取 —— */
const drops = [];
export function spawnDrop(x, y, z, type, vx = 0, vz = 0, hold = 0.4) {
  let mesh;
  if (isItem(type)) { mesh = buildItemModel(type); mesh.scale.setScalar(0.45); }
  else { mesh = new THREE.Mesh(blockGeo(type), matOpaque); mesh.scale.setScalar(0.16); }
  mesh.position.set(x, y, z);
  scene.add(mesh);
  drops.push({ mesh, type, vy: 3.2, vx, vz, hold, age: 0 });
}
export function updateDrops(dt, now) {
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
        playNoise(0.06, 'square', 760, 0.05, 0, 980);
        scene.remove(d.mesh);
        drops.splice(i, 1);
        continue;
      }
    }
    if (d.age > 60) { scene.remove(d.mesh); drops.splice(i, 1); }
  }
}

/* —— 箭矢/投掷物实体：抛物线飞行；箭造成伤害，雪球/鸡蛋/珍珠带专属效果 —— */
const arrows = [];
export function spawnArrow(x, y, z, vx, vy, vz, dmg) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.55), new THREE.MeshBasicMaterial({ color: 0x8a6b47 }));
  m.position.set(x, y, z);
  scene.add(m);
  arrows.push({ mesh: m, vx, vy, vz, dmg, life: 12 });
}
/* 投掷物：雪球=击退、鸡蛋=1/8 孵小鸡、末影珍珠=落点传送 */
export function throwProj(kind) {
  const d = camDir();
  const col = kind === 'snowball' ? 0xeef3fa : kind === 'egg' ? 0xe8dcc8 : 0x2a8a7a;
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), new THREE.MeshBasicMaterial({ color: col }));
  m.position.set(player.pos.x + d.x * 0.7, player.pos.y + EYE - 0.05, player.pos.z + d.z * 0.7);
  scene.add(m);
  arrows.push({ mesh: m, vx: d.x * 16, vy: d.y * 16 + 2.5, vz: d.z * 16, dmg: 0, life: 8, kind });
  playTone(300, 0.1, 'square', 0.06, 120);
}
export function updateArrows(dt) {
  for (let i = arrows.length - 1; i >= 0; i--) {
    const a = arrows[i];
    const kind = a.kind || 'arrow';
    a.life -= dt;
    a.vy -= 20 * dt;
    const p = a.mesh.position;
    const nx = p.x + a.vx * dt, ny = p.y + a.vy * dt, nz = p.z + a.vz * dt;
    if (isSolid(getBlock(Math.floor(nx), Math.floor(ny), Math.floor(nz)))) {
      if (kind === 'pearl') { // 末影珍珠：落点传送
        player.pos.set(p.x - a.vx * 0.02, p.y + 0.2, p.z - a.vz * 0.02);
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
      scene.remove(a.mesh); arrows.splice(i, 1); continue;
    }
    p.set(nx, ny, nz);
    a.mesh.lookAt(p.x + a.vx, p.y + a.vy, p.z + a.vz);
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
            player.pos.set(p.x, p.y + 0.2, p.z);
            player.vel.set(0, 0, 0);
            burst(p.x, p.y, p.z, 0x2a8a7a);
            sndHurt(0.35);
            damage(2, 'causeFall');
          }
        }
        hit = true; break;
      }
    }
    if (hit) { scene.remove(a.mesh); arrows.splice(i, 1); continue; }
    if (a.life <= 0 || p.y < -10) { scene.remove(a.mesh); arrows.splice(i, 1); }
  }
}

/* —— 蜡烛火苗（公告牌精灵 + 加色混合光晕 + 摇曳动画）—— */
/* —— 蜡烛火苗（泪滴形火焰 + 加色混合光晕 + 摇曳动画）—— */
const flameTex = (() => {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 128;
  const g2 = cv.getContext('2d');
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
const flamePool = new Map();
export function updateFlames(now) {
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  const want = new Map();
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
      want.set(e.x + ',' + e.y + ',' + e.z, e);
    }
  }
  for (const [k, m] of flamePool) if (!want.has(k)) { scene.remove(m); flamePool.delete(k); }
  for (const [k, e] of want) {
    let m = flamePool.get(k);
    if (!m) {
      m = new THREE.Mesh(flameGeo, flameMat);
      m.renderOrder = 5;
      scene.add(m);
      flamePool.set(k, m);
    }
    const sway = Math.sin(now * 9 + e.x * 3.1 + e.z) * 0.025;
    if (isTorch(e.t)) {
      // 火把焰：贴在木棍顶端的小火苗（顶置略高，墙式略低）
      m.position.set(e.x + sway * 0.6, e.y + (e.t === TORCH ? 0.22 : 0.12), e.z + sway * 0.4);
      const fs = 0.52 + Math.sin(now * 13 + e.z * 5.3) * 0.05 + Math.sin(now * 29 + e.x) * 0.03;
      m.scale.set(fs, fs * 1.15, 1);
    } else {
      m.position.set(e.x + sway, e.y + 0.5, e.z + sway * 0.6);
      const fs = 1 + Math.sin(now * 13 + e.z * 5.3) * 0.1 + Math.sin(now * 29 + e.x) * 0.05;
      m.scale.set(fs, fs * (1.05 + Math.sin(now * 17 + e.x * 2) * 0.08), 1);
    }
    m.lookAt(camera.position);
  }
}
/* —— 动态点光 uniforms：取最近的 8 个光源（光晕照亮周围方块）—— */
export function updateLightUniforms() {
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  const list = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const ch = chunks.get(ckey(pcx + dx, pcz + dz));
    if (!ch || !ch.emitters) continue;
    for (const e of ch.emitters) {
      const d2 = (e.x - player.pos.x) ** 2 + (e.y - player.pos.y) ** 2 + (e.z - player.pos.z) ** 2;
      if (d2 < 36 * 36) list.push({ e, d2 });
    }
  }
  list.sort((a, b) => a.d2 - b.d2);
  const u = uLightsUniform.value;
  for (let i = 0; i < 8; i++) {
    if (i < list.length) {
      const e = list[i].e;
      u[i].set(e.x, e.y + 0.1, e.z, e.t === CANDLE ? 9 : isTorch(e.t) ? 12 : 14);
    } else u[i].set(0, 0, 0, 0);
  }
}

/* —— 水下气泡 —— */
const bubbles = [];
export function spawnBubbles() {
  const n = 3;
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(n * 3);
  const vel = [];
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
export function updateBubbles(dt, now) {
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i];
    b.life -= dt;
    const arr = b.pts.geometry.attributes.position.array;
    for (let j = 0; j < b.vel.length; j++) {
      arr[j * 3 + 1] += b.vel[j] * dt;
      arr[j * 3] += Math.sin(now * 7 + j * 2.1) * 0.16 * dt;
    }
    b.pts.geometry.attributes.position.needsUpdate = true;
    if (b.life <= 0) { scene.remove(b.pts); b.pts.geometry.dispose(); b.pts.material.dispose(); bubbles.splice(i, 1); }
  }
}
