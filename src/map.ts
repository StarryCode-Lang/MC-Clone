/* 我的世界 — 网页版
 * 地图系统与罗盘（探索迷雾 / 地标 / 出生点）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { SEA, T, _setFallDist, dead, lang } from './config';
import { biomeAt, circleCenter, citadelCenter, colossusCenter, continentCenter, crystalCenter, heightAt, pyramidCenter, ringCenter, skyCenter, villageCenter, wizardCenter, wonderCenter, zigguratCenter } from './worldgen';
import { weather } from './weather';
import { SPAWN, keys, player } from './player';
import { invOpen, showToast } from './creative';
import { _setMouseL, _setMouseR, lockPointer, locked, overlayEl, releaseGameInput } from './input';


/* ============================================================
   地图系统（Tab 打开）+ 罗盘 + 世界边界 + 探索迷雾
============================================================ */
type MapIcon = { x: number; z: number; c: string; s: number };
type StructurePoint = { x: number; z: number };
export let mapOpen = false;
export let mapBase: HTMLCanvasElement | null = null;
export let mapCenter = { x: 0, z: 0 };
export let mapIcons: MapIcon[] = [];
const explored = new Map(); // "cx,cz" → 已探索区块（无限世界）
let exploredCenter = '';
let lastMapDrawAt = 0;
export const mapOverlay = document.getElementById('mapOverlay');
export function markExplored() {
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  const center = pcx + ',' + pcz;
  if (center === exploredCenter) return;
  exploredCenter = center;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) explored.set((pcx + dx) + ',' + (pcz + dz), 1);
}
export function ensureMapBase(force = false) {
  // 以玩家为中心绘制 512×512 范围的基图（2 块/像素）；移动超过 80 格才重绘
  if (!force && mapBase && Math.hypot(player.pos.x - mapCenter.x, player.pos.z - mapCenter.z) < 80) return;
  mapCenter = { x: Math.round(player.pos.x / 2) * 2, z: Math.round(player.pos.z / 2) * 2 };
  const base = document.createElement('canvas');
  base.width = 256; base.height = 256;
  mapBase = base;
  const g = base.getContext('2d');
  if (!g) throw new Error('2D canvas context unavailable for map');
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
function gatherMapIcons(): MapIcon[] {
  const list: MapIcon[] = [];
  const scan = (size: number, fn: (x: number, z: number) => StructurePoint | null, c: string, s: number) => {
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
function drawCompassRose(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, northUp: boolean) {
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
  const now = performance.now();
  if (now - lastMapDrawAt < 33) return;
  lastMapDrawAt = now;
  if (Math.hypot(player.pos.x - mapCenter.x, player.pos.z - mapCenter.z) > 48) ensureMapBase(true); // 走远后自动重新取景
  const cv = document.getElementById('mapCanvas') as HTMLCanvasElement | null;
  if (!cv) return;
  const g = cv.getContext('2d');
  if (!g) return;
  if (!mapBase) { ensureMapBase(true); if (!mapBase) return; }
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
  if (mapOverlay) mapOverlay.style.display = mapOpen ? 'flex' : 'none';
  if (mapOpen) {
    releaseGameInput(false);
    for (const k in keys) keys[k] = false;
    _setMouseR(false); _setMouseL(false);
    ensureMapBase();
  } else {
    lockPointer();
    setTimeout(() => { if (!locked && !invOpen && !mapOpen && !dead && overlayEl) overlayEl.style.display = 'flex'; }, 350);
  }
}
function returnToSpawn() {
  player.pos.set(SPAWN.x, SPAWN.y + 0.02, SPAWN.z);
  player.vel.set(0, 0, 0);
  _setFallDist(0);
  showToast(T('toastSpawn'));
}
/* —— HUD 小罗盘（右上角，指向出生点 + 方位）—— */
/* 每帧全量重绘 72×72 画布曾是纯浪费：朝向 / 位置不变时画面逐位相同。
   按「量化朝向 + 量化位置 + 语言」脏检查，静止时零绘制（主菜单背景同样受益）。 */
let _compassKey = '';
export function drawHUDCompass() {
  const cv = document.getElementById('compass') as HTMLCanvasElement;
  if (!cv) return;
  const key = (Math.round(player.yaw * 120)) + '|' + (Math.round(player.pos.x * 2)) + '|' + (Math.round(player.pos.z * 2)) + '|' + lang;
  if (key === _compassKey) return;
  _compassKey = key;
  const g = cv.getContext('2d');
  if (!g) return;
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
document.getElementById('btnSpawn')?.addEventListener('click', () => { returnToSpawn(); });

/* ==== 跨模块可写状态 setter（模块化改造自动生成） ==== */
export function _setMapOpen(v: boolean) { mapOpen = v; }
