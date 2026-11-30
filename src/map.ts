/* 我的世界 — 网页版
 * 地图系统与罗盘（探索迷雾 / 地标 / 出生点）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { SEA, T, _setFallDist, dead, lang } from './config';
import { biomeAt, overworldBiomeAt, overworldBiomeKeyAt, circleCenter, citadelCenter, colossusCenter, continentCenter, crystalCenter, heightAt, pyramidCenter, ringCenter, skyCenter, villageCenter, wizardCenter, wonderCenter, zigguratCenter, netherBiomeNameAt } from './worldgen';
import { weather } from './weather';
import { SPAWN, keys, player } from './player';
import { invOpen, showToast } from './creative';
import { _setMouseL, _setMouseR, lockPointer, locked, overlayEl, releaseGameInput } from './input';
import { markSaveDirty } from './savedata';
import { markPanelOpen } from './ui/panels';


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
let exploredCX = NaN, exploredCZ = NaN;
let lastMapDrawAt = 0;
export const mapOverlay = document.getElementById('mapOverlay');
// 地图画布缓存：与罗盘同口径，避免 drawMap 节流帧内重复 getElementById
const mapCanvasEl = typeof document !== 'undefined'
  ? document.getElementById('mapCanvas') as HTMLCanvasElement | null
  : null;
export function markExplored() {
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  if (pcx === exploredCX && pcz === exploredCZ) return; // 数值比较：免每帧字符串拼接
  exploredCX = pcx; exploredCZ = pcz;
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
      // overworldBiomeAt 已含 biomeAt 基群系细分：只用它一次，避免每像素双倍 WASM 群系调用
      const ob = overworldBiomeAt(wx, wz);
      if (h >= 47) c = [154, 154, 160];
      else if (ob === 'snow' || ob === 'taiga') c = [236, 240, 246];
      else if (ob === 'swamp') c = [88, 112, 72];
      else if (ob === 'jungle' || ob === 'bamboo_jungle') c = ob === 'bamboo_jungle' ? [94, 158, 62] : [80, 142, 54];
      else if (h <= SEA + 2) c = [218, 206, 162];
      else if (ob === 'savanna') c = [156, 170, 76];
      else if (ob === 'badlands') c = [184, 112, 70];
      else if (ob === 'desert') c = [226, 208, 152];
      else if (ob === 'meadow') c = [124, 182, 82];
      else if (ob === 'cherry_grove') c = [150, 182, 112];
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
  const cv = mapCanvasEl;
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
  // 地图标记（玩家自标：红点黑描边 + 可选 8px 白字黑描边名字；无编辑 UI，仅经 API/存档维护）
  for (const mk of mapMarkerList) {
    const mx = mk.x - mapCenter.x + 256, mz = mk.z - mapCenter.z + 256;
    if (mx < -8 || mx > 520 || mz < -8 || mz > 520) continue;
    g.beginPath(); g.arc(mx, mz, 3.5, 0, 7);
    g.fillStyle = '#ff3b30'; g.fill();
    g.lineWidth = 1.5; g.strokeStyle = '#000'; g.stroke();
    if (mk.name) {
      g.font = '8px sans-serif'; g.textAlign = 'center';
      g.lineWidth = 2; g.strokeStyle = '#000';
      g.strokeText(mk.name, mx, mz - 6);
      g.fillStyle = '#fff';
      g.fillText(mk.name, mx, mz - 6);
    }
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
  // R78 下界群系名：nether 会话按 netherBiomeNameAt 细分（绯红森林/诡异森林/灵魂沙谷/玄武岩三角洲/下界荒地），
  // 自然世界群系名走既有 bioName 表零破坏。
  const _bioX = Math.floor(player.pos.x), _bioZ = Math.floor(player.pos.z), _bio = biomeAt(_bioX, _bioZ);
  const bioName = _bio === 'nether' ? netherBiomeNameAt(_bioX, _bioZ) : T(overworldBiomeKeyAt(_bioX, _bioZ));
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
    markPanelOpen('mapOverlay'); // 参与「最后打开的先关」顺序（此前从不标记，触屏返回按钮退化为登记序兜底）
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
let _compassYaw = NaN, _compassX = NaN, _compassZ = NaN, _compassLang = '';
// 罗盘画布缓存：原先每帧 getElementById（DOM 树查找）
const compassCanvas = typeof document !== 'undefined'
  ? document.getElementById('compass') as HTMLCanvasElement | null
  : null;
export function drawHUDCompass() {
  const cv = compassCanvas;
  if (!cv) return;
  // 脏检查拆成 4 个数值比较：免每帧 4 次数字转串 + 拼接
  const yawQ = Math.round(player.yaw * 120), xQ = Math.round(player.pos.x * 2), zQ = Math.round(player.pos.z * 2);
  if (yawQ === _compassYaw && xQ === _compassX && zQ === _compassZ && lang === _compassLang) return;
  _compassYaw = yawQ; _compassX = xQ; _compassZ = zQ; _compassLang = lang;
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

/* —— 地图标记（大地图上的自定义标记，红点 + 可选名字标签）——
 * 边界：本模块只提供标记存储 / 地图绘制 / 存档钩子，没有标记编辑 UI
 * （添加、移除、命名的入口由调用方接线；名字为中文字面量，不走 T()）。 */
export type MapMarker = { x: number; z: number; name: string };
const MAX_MAP_MARKERS = 128; // 上限防存档膨胀（本地实现自保值，官方无此限制）
const mapMarkerList: MapMarker[] = []; // 标记存储（模块私有；外部经 mapMarkers() 只读访问）
/** 只读访问当前全部地图标记。 */
export function mapMarkers(): ReadonlyArray<MapMarker> { return mapMarkerList; }
/** 添加标记（世界坐标；name 可为空串）。返回其在标记表中的序号；已达上限返回 -1。 */
export function addMapMarker(x: number, z: number, name = ''): number {
  if (mapMarkerList.length >= MAX_MAP_MARKERS) return -1;
  mapMarkerList.push({ x, z, name });
  markSaveDirty();
  return mapMarkerList.length - 1;
}
/** 按序号移除标记。返回是否移除了有效条目。 */
export function removeMapMarker(index: number): boolean {
  if (!Number.isInteger(index) || index < 0 || index >= mapMarkerList.length) return false;
  mapMarkerList.splice(index, 1);
  markSaveDirty();
  return true;
}
/** 读档恢复（旧档无 markers 字段 / 条目非法 → 清空后忽略非法条目）。 */
export function restoreMapMarkers(obj: unknown): void {
  mapMarkerList.length = 0;
  if (!Array.isArray(obj)) return;
  for (const raw of obj) {
    if (!raw || typeof raw !== 'object') continue;
    const p = raw as Record<string, unknown>;
    if (typeof p.x !== 'number' || !Number.isFinite(p.x) || typeof p.z !== 'number' || !Number.isFinite(p.z)) continue;
    mapMarkerList.push({ x: p.x, z: p.z, name: typeof p.name === 'string' ? p.name : '' });
  }
}
/* 存档钩子（save.ts 全局钩子模式，与 frames.ts 同型）：空表返回 undefined，落档省略该字段 */
(globalThis as Record<string, unknown>).__mapMarkerSerializer = () =>
  mapMarkerList.length ? mapMarkerList.map(m => ({ x: m.x, z: m.z, name: m.name })) : undefined;
(globalThis as Record<string, unknown>).__mapMarkerRestorer = restoreMapMarkers;

/* ==== 跨模块可写状态 setter（模块化改造自动生成） ==== */
export function _setMapOpen(v: boolean) { mapOpen = v; }
