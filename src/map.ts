/* 我的世界 — 网页版
 * 地图系统与罗盘（探索迷雾 / 地标 / 出生点）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { SEA, T, WALK, _setFallDist, attackT, camMode, curBright, dead, fallDist, fpFallback, hurtT, lang, walkPhase } from './config';
import { biomeAt, circleCenter, citadelCenter, colossusCenter, continentCenter, crystalCenter, heightAt, pyramidCenter, ringCenter, skyCenter, villageCenter, wizardCenter, wonderCenter, zigguratCenter } from './worldgen';
import { scene } from './render';
import { weather } from './weather';
import { SPAWN, keys, player } from './player';
import { handItemModel, heldGroup, heldItemModel } from './inventory';
import { invOpen, showToast } from './creative';
import { _setMouseL, _setMouseR, lockPointer, locked, mouseL, mouseR, overlayEl } from './input';


/* ============================================================
   地图系统（Tab 打开）+ 罗盘 + 世界边界 + 探索迷雾
============================================================ */
export let mapOpen = false, mapBase = null, mapCenter = { x: 0, z: 0 }, mapIcons = [], borderT = 0;
const explored = new Map(); // "cx,cz" → 已探索区块（无限世界）
export const mapOverlay = document.getElementById('mapOverlay');
export function markExplored() {
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) explored.set((pcx + dx) + ',' + (pcz + dz), 1);
}
export function ensureMapBase(force?) {
  // 以玩家为中心绘制 512×512 范围的基图（2 块/像素）；移动超过 80 格才重绘
  if (!force && mapBase && Math.hypot(player.pos.x - mapCenter.x, player.pos.z - mapCenter.z) < 80) return;
  mapCenter = { x: Math.round(player.pos.x / 2) * 2, z: Math.round(player.pos.z / 2) * 2 };
  mapBase = document.createElement('canvas');
  mapBase.width = 256; mapBase.height = 256;
  const g = mapBase.getContext('2d');
  const img = g.createImageData(256, 256);
  const hgrid = new Float32Array(256 * 256);
  for (let py = 0; py < 256; py++) for (let px = 0; px < 256; px++) {
    hgrid[py * 256 + px] = heightAt(mapCenter.x - 256 + px * 2, mapCenter.z - 256 + py * 2);
  }
  for (let py = 0; py < 256; py++) for (let px = 0; px < 256; px++) {
    const wx = mapCenter.x - 256 + px * 2, wz = mapCenter.z - 256 + py * 2;
    const h = hgrid[py * 256 + px];
    let c;
    if (h <= SEA) {
      const d2 = Math.min(1, (SEA - h) / 10);
      c = [Math.round(74 - 42 * d2), Math.round(124 - 54 * d2), Math.round(200 - 62 * d2)];
    } else {
      const bio = biomeAt(wx, wz);
      if (h >= 47) c = [154, 154, 160];
      else if (bio === 'snow') c = [236, 240, 246];
      else if (bio === 'swamp') c = [88, 112, 72];
      else if (bio === 'jungle') c = [80, 142, 54];
      else if (h <= SEA + 2) c = [218, 206, 162];
      else c = [108, 166, 70];
    }
    const hx = hgrid[py * 256 + Math.max(0, px - 1)], hz = hgrid[Math.max(0, py - 1) * 256 + px];
    const shade = Math.max(-26, Math.min(26, (h - (hx + hz) / 2) * 4));
    const k = (py * 256 + px) * 4;
    img.data[k] = Math.max(0, Math.min(255, c[0] + shade));
    img.data[k + 1] = Math.max(0, Math.min(255, c[1] + shade));
    img.data[k + 2] = Math.max(0, Math.min(255, c[2] + shade));
    img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  mapIcons = gatherMapIcons();
}
function gatherMapIcons() {
  const list = [];
  const scan = (size, fn, c, s) => {
    const r0x = Math.floor((player.pos.x - 300) / size), r1x = Math.floor((player.pos.x + 300) / size);
    const r0z = Math.floor((player.pos.z - 300) / size), r1z = Math.floor((player.pos.z + 300) / size);
    for (let rz2 = r0z; rz2 <= r1z; rz2++) for (let rx2 = r0x; rx2 <= r1x; rx2++) {
      const st = fn(rx2, rz2);
      if (st && Math.abs(st.x - player.pos.x) < 300 && Math.abs(st.z - player.pos.z) < 300) list.push({ x: st.x, z: st.z, c, s });
    }
  };
  scan(128, villageCenter, '#ffd75e', 7);
  scan(160, skyCenter, '#e8f4ff', 6);
  scan(144, pyramidCenter, '#e8a33d', 6);
  scan(128, wizardCenter, '#c68af5', 6);
  scan(96, circleCenter, '#c8c8c8', 5);
  scan(192, wonderCenter, '#ff7ad9', 7);
  scan(320, citadelCenter, '#ff8a8a', 8);
  scan(320, colossusCenter, '#9ab8e8', 7);
  scan(400, ringCenter, '#7de8de', 6);
  scan(288, zigguratCenter, '#e8c268', 7);
  scan(448, continentCenter, '#7ac7ff', 7);
  scan(512, crystalCenter, '#d9a5ff', 6);
  return list;
}
function drawCompassRose(g, cx, cy, r, northUp) {
  g.save(); g.translate(cx, cy);
  g.beginPath(); g.arc(0, 0, r, 0, 7);
  g.fillStyle = 'rgba(18,22,32,0.82)'; g.fill();
  g.lineWidth = 2; g.strokeStyle = '#cfd6e4'; g.stroke();
  g.font = `bold ${Math.max(10, Math.round(r * 0.24))}px sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const dirs2 = lang === 'en' ? ['N', 'E', 'S', 'W'] : ['北', '东', '南', '西'];
  for (let i = 0; i < 4; i++) {
    const worldYaw = i * Math.PI / 2;
    const aa = northUp ? (-Math.PI / 2 + i * Math.PI / 2) : -(worldYaw - player.yaw) - Math.PI / 2;
    g.fillStyle = i === 0 ? '#ff6b6b' : '#dfe6f2';
    g.fillText(dirs2[i], Math.cos(aa) * r * 0.72, Math.sin(aa) * r * 0.72);
  }
    const ddx = SPAWN.x - player.pos.x, ddz = SPAWN.z - player.pos.z;
    const ang = northUp ? Math.atan2(ddz, ddx) : -(Math.atan2(-ddx, -ddz) - player.yaw) - Math.PI / 2;
    g.save(); g.rotate(ang);
  g.fillStyle = '#ff4d4d';
  g.beginPath(); g.moveTo(r * 0.62, 0); g.lineTo(-r * 0.16, r * 0.2); g.lineTo(-r * 0.16, -r * 0.2); g.closePath(); g.fill();
  g.beginPath(); g.arc(0, 0, 2.5, 0, 7); g.fillStyle = '#fff'; g.fill();
  g.restore();
}
export function drawMap() {
  if (Math.hypot(player.pos.x - mapCenter.x, player.pos.z - mapCenter.z) > 48) ensureMapBase(true); // 走远后自动重新取景
  const cv = document.getElementById('mapCanvas') as HTMLCanvasElement;
  const g = cv.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(mapBase, 0, 0, 512, 512);
  // 探索迷雾（未走过的区块变暗）
  g.fillStyle = 'rgba(8, 11, 18, 0.93)';
  const c0x = Math.floor((mapCenter.x - 256) / 16), c1x = Math.floor((mapCenter.x + 255) / 16);
  const c0z = Math.floor((mapCenter.z - 256) / 16), c1z = Math.floor((mapCenter.z + 255) / 16);
  for (let cz = c0z; cz <= c1z; cz++) for (let cx = c0x; cx <= c1x; cx++) {
    if (explored.has(cx + ',' + cz)) continue;
    g.fillRect(cx * 16 - mapCenter.x + 256, cz * 16 - mapCenter.z + 256, 16, 16);
  }
  // 地标
  for (const ic of mapIcons) {
    const sx = ic.x - mapCenter.x + 256, sz = ic.z - mapCenter.z + 256;
    if (sx < -8 || sx > 520 || sz < -8 || sz > 520) continue;
    g.fillStyle = ic.c; g.globalAlpha = 0.95;
    g.fillRect(sx - ic.s / 2, sz - ic.s / 2, ic.s, ic.s);
    g.globalAlpha = 1;
  }
  // 出生点
  const sxp = SPAWN.x - mapCenter.x + 256, szp = SPAWN.z - mapCenter.z + 256;
  if (sxp > -10 && sxp < 522 && szp > -10 && szp < 522) {
    g.fillStyle = '#ff4d4d';
    g.beginPath(); g.arc(sxp, szp, 5, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 10px sans-serif'; g.textAlign = 'center';
    g.fillText(lang === 'en' ? 'SPAWN' : '出生点', sxp, szp - 9);
  }
  // 玩家箭头（地图以玩家为中心）
  const ppx = player.pos.x - mapCenter.x + 256, ppz = player.pos.z - mapCenter.z + 256;
  g.save(); g.translate(ppx, ppz); g.rotate(-player.yaw);
  g.fillStyle = '#ffffff'; g.strokeStyle = '#000'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 3.5); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke();
  g.restore();
  drawCompassRose(g, 448, 64, 42, true);
  g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(0, 492, 512, 20);
  g.fillStyle = '#fff'; g.font = '12px monospace'; g.textAlign = 'left';
  const bioName = { plains: T('bPlains'), snow: T('bSnow'), swamp: T('bSwamp'), jungle: T('bJungle') }[biomeAt(Math.floor(player.pos.x), Math.floor(player.pos.z))];
  g.fillText(`X ${player.pos.x.toFixed(0)}   Z ${player.pos.z.toFixed(0)}   ${T('biomeL')}: ${bioName}   ${T('weatherL')}: ${T('w' + weather[0].toUpperCase() + weather.slice(1))}`, 8, 506);
}
export function toggleMap() {
  if (dead) return;
  mapOpen = !mapOpen;
  mapOverlay.style.display = mapOpen ? 'flex' : 'none';
  if (mapOpen) {
    for (const k in keys) keys[k] = false;
    _setMouseL(_setMouseR(false));
    ensureMapBase();
    if (document.pointerLockElement) document.exitPointerLock();
  } else {
    lockPointer();
    setTimeout(() => { if (!locked && !invOpen && !mapOpen && !dead) overlayEl.style.display = 'flex'; }, 350);
  }
}
function returnToSpawn() {
  player.pos.set(SPAWN.x, SPAWN.y + 0.02, SPAWN.z);
  player.vel.set(0, 0, 0);
  _setFallDist(0);
  showToast(T('toastSpawn'));
}
/* —— HUD 小罗盘（右上角，指向出生点 + 方位）—— */
export function drawHUDCompass() {
  const cv = document.getElementById('compass') as HTMLCanvasElement;
  if (!cv) return;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, 72, 72);
  g.save(); g.translate(36, 36);
  g.beginPath(); g.arc(0, 0, 32, 0, 7);
  g.fillStyle = 'rgba(20,24,34,0.6)'; g.fill();
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.7)'; g.stroke();
  g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const dirs = lang === 'en' ? ['N', 'W', 'S', 'E'] : ['北', '西', '南', '东'];
  for (let i = 0; i < 4; i++) {
    // 字母方位：北=0，西=-90°，南=180°，东=+90°（顺时针），随视角反向旋转
    const a = -Math.PI / 2 - i * Math.PI / 2 + player.yaw;
    g.fillStyle = i === 0 ? '#ff6b6b' : '#dfe6f2';
    g.fillText(dirs[i], Math.cos(a) * 22, Math.sin(a) * 22);
  }
  // 红针指向出生点：正前方的出生点 → 针朝正上；西侧的出生点（面向北）→ 针朝左
  const ddx = SPAWN.x - player.pos.x, ddz = SPAWN.z - player.pos.z;
  const dist = Math.hypot(ddx, ddz);
  const b = Math.atan2(ddx, -ddz); // 出生点的罗盘方位（北=0，东=+90°，顺时针）
  const near = dist < 6;
  const a = b + player.yaw;
  g.save(); g.rotate(a);
  g.globalAlpha = near ? 0.35 : 1;
  g.fillStyle = '#ff4d4d';
  g.beginPath(); g.moveTo(0, -22); g.lineTo(4.5, 8); g.lineTo(-4.5, 8); g.closePath(); g.fill();
  g.restore();
  g.globalAlpha = 1;
  g.fillStyle = '#cfe0ff'; g.font = 'bold 9px sans-serif';
  g.fillText(dist < 6 ? ' Spawn' : Math.round(dist) + 'm', 0, 26);
  g.restore();
}
document.getElementById('btnSpawn').addEventListener('click', () => { returnToSpawn(); });
/* —— Steve 角色模型（官方 32px 比例：腿0.75 + 身0.75 + 头0.5 = 2 格，像素贴图）—— */
const steveGroup = new THREE.Group();
const steveMats = [];
const SKIN = '#c8946c', HAIR = '#3b2a1a', SHIRT = '#00a2a2', PANTS = '#3f3fa0', SHOE = '#44446a';
function steveTex(w, h, painter) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  painter(g);
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  return t;
}
function steveBox(parent, w, h, d, color, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color }));
  steveMats.push({ mat: m.material, base: new THREE.Color(color) });
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
// 脸部 8×8 像素贴图（发际 / 眼睛 / 鼻影 / 嘴）
const faceTex = steveTex(8, 8, g => {
  const px = (x, y, c) => { g.fillStyle = c; g.fillRect(x, y, 1, 1); };
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    let c = SKIN;
    if (y < 2 || (y === 2 && (x === 0 || x === 7))) c = HAIR;
    if (y === 4) c = (x === 1 || x === 6) ? '#ffffff' : (x === 2 || x === 5) ? '#4a3fa8' : c;
    if (y === 5 && (x === 3 || x === 4)) c = '#a8785a';
    if (y === 6 && (x === 3 || x === 4)) c = '#8a5a4a';
    px(x, y, c);
  }
});
// 身体正面 8×12（青色上衣 + 领口 + 下摆阴影）
const bodyTex = steveTex(8, 12, g => {
  for (let y = 0; y < 12; y++) for (let x = 0; x < 8; x++) {
    let c = SHIRT;
    if (y === 0 && (x === 3 || x === 4)) c = SKIN; // 领口
    if (y === 1) c = '#008f8f';
    if (y >= 10) c = '#008a8a';
    g.fillStyle = c; g.fillRect(x, y, 1, 1);
  }
});
const legL = new THREE.Group(), legR = new THREE.Group();
legL.position.set(-0.125, 0.75, 0); legR.position.set(0.125, 0.75, 0);
steveBox(legL, 0.25, 0.6, 0.25, PANTS, 0, -0.3, 0);
steveBox(legL, 0.26, 0.16, 0.27, SHOE, 0, -0.67, 0.01);
steveBox(legR, 0.25, 0.6, 0.25, PANTS, 0, -0.3, 0);
steveBox(legR, 0.26, 0.16, 0.27, SHOE, 0, -0.67, 0.01);
steveGroup.add(legL); steveGroup.add(legR);
// 身体：正面贴图 + 侧面纯色
{
  const bodyMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.75, 0.25),
    [
      new THREE.MeshBasicMaterial({ color: SHIRT }), new THREE.MeshBasicMaterial({ color: SHIRT }),
      new THREE.MeshBasicMaterial({ color: SHIRT }), new THREE.MeshBasicMaterial({ color: SHIRT }),
      new THREE.MeshBasicMaterial({ color: SHIRT }),
      new THREE.MeshBasicMaterial({ map: bodyTex, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }),
    ]
  );
  bodyMesh.material.forEach(m => steveMats.push({ mat: m, base: new THREE.Color(m.color ? m.color.getHex() : 0xffffff) }));
  bodyMesh.position.set(0, 1.125, 0);
  steveGroup.add(bodyMesh);
}
export const armL = new THREE.Group(), armR = new THREE.Group();
armL.position.set(-0.375, 1.425, 0); armR.position.set(0.375, 1.425, 0);
steveBox(armL, 0.25, 0.55, 0.25, SKIN, 0, -0.28, 0);
steveBox(armL, 0.26, 0.2, 0.26, SHIRT, 0, -0.06, 0);
steveBox(armL, 0.24, 0.12, 0.24, '#b5845e', 0, -0.62, 0);
steveBox(armR, 0.25, 0.55, 0.25, SKIN, 0, -0.28, 0);
steveBox(armR, 0.26, 0.2, 0.26, SHIRT, 0, -0.06, 0);
steveBox(armR, 0.24, 0.12, 0.24, '#b5845e', 0, -0.62, 0);
steveGroup.add(armL); steveGroup.add(armR);
export const headPivot = new THREE.Group();
headPivot.position.set(0, 1.5, 0);
steveBox(headPivot, 0.5, 0.5, 0.5, SKIN, 0, 0.25, 0);
steveBox(headPivot, 0.52, 0.14, 0.52, HAIR, 0, 0.44, 0);
steveBox(headPivot, 0.52, 0.3, 0.1, HAIR, 0, 0.28, 0.24); // 后脑勺头发
// 脸部贴图（正前方 -Z，8×8 像素放大）
{
  const faceMat = new THREE.MeshBasicMaterial({ map: faceTex, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter });
  steveMats.push({ mat: faceMat, base: new THREE.Color(0xffffff) });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), faceMat);
  face.position.set(0, 0.25, -0.253);
  headPivot.add(face);
}
steveGroup.scale.setScalar(1.12); // 略大于碰撞箱，第三人称存在感更强
steveGroup.visible = false;
scene.add(steveGroup);
export function updateSteve(dt) {
  // 手持贴图亮度跟随昼夜（方块用的是地形 ShaderMaterial，无 color 属性，需跳过）
  const hb = Math.max(0.35, Math.min(1, curBright * 1.15));
  if (heldItemModel && heldItemModel.material.color) heldItemModel.material.color.setScalar(hb);
  if (handItemModel && handItemModel.material.color) handItemModel.material.color.setScalar(hb);
  steveGroup.visible = camMode !== 0 && !fpFallback && !dead;
  heldGroup.visible = camMode === 0 || fpFallback;
  if (!steveGroup.visible) return;
  steveGroup.position.copy(player.pos);
  steveGroup.rotation.y = player.yaw;
  const hsp = Math.hypot(player.vel.x, player.vel.z);
  const swing = (player.onGround && hsp > 0.4 ? Math.sin(walkPhase) : 0) * 0.75 * Math.min(1, hsp / WALK);
  armL.rotation.x = swing;
  armR.rotation.x = -swing - (attackT > 0 ? Math.sin((attackT / 0.3) * Math.PI) * 1.7 : 0);
  legL.rotation.x = -swing;
  legR.rotation.x = swing;
  headPivot.rotation.x = -player.pitch * 0.85;
  const red = new THREE.Color(1, 0.15, 0.15);
  for (const s of steveMats) {
    s.mat.color.copy(s.base).multiplyScalar(Math.max(0.3, curBright));
    if (hurtT > 0) s.mat.color.lerp(red, 0.55);
  }
}

/* ==== 跨模块可写状态 setter（模块化改造自动生成） ==== */
export function _setMapOpen(v: any) { mapOpen = v; }
