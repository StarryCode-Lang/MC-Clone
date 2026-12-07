/* 我的世界 — 网页版
 * 地图系统与罗盘（探索迷雾 / 地标 / 出生点）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { SEA, T, FANTASY_WORLD, NETHER_WORLD, END_WORLD, _setFallDist, dead, lang } from './config';
import { biomeAt, overworldBiomeAt, overworldBiomeKeyAt, circleCenter, citadelCenter, colossusCenter, continentCenter, crystalCenter, heightAt, pyramidCenter, ringCenter, skyCenter, villageCenter, wizardCenter, wonderCenter, zigguratCenter, netherBiomeNameAt, CIV_DISABLED } from './worldgen';
import { CIV_STRUCTURES } from './wonders/wonder_civ';
import { navCompass, navDistanceText, navEdgePosition, navPoint, type NavPoint } from './nav_math';
import { weather } from './weather';
import { SPAWN, keys, player } from './player';
import { showToast } from './creative';
import { _setMouseL, _setMouseR, releaseGameInput } from './input';
import { markSaveDirty } from './savedata';
import { closePanelAndResume, markPanelOpen } from './ui/panels';
import { setUiMode } from './ui/mode';
// 缺陷 6.5：罗盘角度公式抽到零依赖纯函数模块，生产与 test/checks/compass_check.mjs 共用同一份实现
// （此前测试侧另抄了一份 → 生产公式改了测试仍绿，校验形同虚设）。
import { compassLetterAngle, compassNeedleAngle } from './compass_math';


/* ============================================================
   地图系统（Tab 打开）+ 罗盘 + 世界边界 + 探索迷雾
============================================================ */
type MapIcon = { x: number; z: number; c: string; s: number };
type StructurePoint = { x: number; z: number };
interface CivMeta { zh: string; en: string; color: string; }
interface CivSite extends NavPoint { kind: string; zh: string; en: string; color: string; }
const CIV_META: Record<string, CivMeta> = {
  aurelian: { zh: '极光圣环', en: 'Aurelian Ring', color: '#67e8f9' },
  voidchoir: { zh: '虚空圣咏', en: 'Void Choir', color: '#c4a7ff' },
  mycelia: { zh: '菌丝王朝', en: 'Mycelia', color: '#ff8fb3' },
  prism: { zh: '棱镜档案', en: 'Prism Archive', color: '#7dd3fc' },
  titan: { zh: '泰坦锻炉', en: 'Titan Forge', color: '#fb923c' },
  jovian: { zh: '朱庇特云宫', en: 'Jovian Palace', color: '#fcd34d' },
  seraph: { zh: '炽天使座', en: 'Seraph Throne', color: '#fca5a5' },
  cloudreef: { zh: '云海礁', en: 'Cloud Reef', color: '#a7f3d0' },
};
const NAV_ENABLED = FANTASY_WORLD && !NETHER_WORLD && !END_WORLD && !CIV_DISABLED;
const MAP_STEPS = [2, 8, 32, 128];
const MAP_SPANS = MAP_STEPS.map(step => step * 256);
export let mapOpen = false;
export let mapBase: HTMLCanvasElement | null = null;
interface PendingBase { cx: number; cz: number; step: number; col: number; hgrid: Float32Array; img: ImageData; base: HTMLCanvasElement; g: CanvasRenderingContext2D; }
let pendingBase: PendingBase | null = null;
export let mapCenter = { x: 0, z: 0 };
export let mapIcons: MapIcon[] = [];
let mapScaleIndex = 0;
let mapFocus: StructurePoint | null = null;
let selectedCivId: string | null = null;
let lockedCivSite: CivSite | null = null;
let civSites: CivSite[] = [];
let civScanAt = -1e9, civScanX = NaN, civScanZ = NaN, civScanScheduled = false;
const civCenterCache = new Map<string, StructurePoint | null>();
/**
 * 地图底图按列分片填充预算（FND-E-003）：每帧最多采样的列数，把 256×256 全量扫描
 * 拆到若干帧，避免单次同步 65536 格采样阻塞主线程。设为 0 关闭分片，退回一次性同步
 * 构建（旧行为，A/B 对照用）。64 列 × 256 行 ≈ 1.6 万格/帧，4 帧填满。
 */
const MAP_BASE_COLS_PER_FRAME = 64;
const mapStep = () => NAV_ENABLED ? MAP_STEPS[mapScaleIndex] : 2;
const explored = new Map(); // "cx,cz" → 已探索区块（无限世界）
let exploredCX = NaN, exploredCZ = NaN;
let lastMapDrawAt = 0;
export const mapOverlay = document.getElementById('mapOverlay');
// 地图画布缓存：与罗盘同口径，避免 drawMap 节流帧内重复 getElementById
const mapCanvasEl = typeof document !== 'undefined'
  ? document.getElementById('mapCanvas') as HTMLCanvasElement | null
  : null;
const mapPanelEl = typeof document !== 'undefined' ? document.getElementById('mapPanel') : null;
const mapReadoutEl = typeof document !== 'undefined' ? document.getElementById('mapReadout') : null;
const mapHintEl = typeof document !== 'undefined' ? document.getElementById('mapHintEl') : null;
const mapScaleBtn = typeof document !== 'undefined' ? document.getElementById('mapScaleBtn') as HTMLButtonElement | null : null;
const mapFollowBtn = typeof document !== 'undefined' ? document.getElementById('mapFollowBtn') as HTMLButtonElement | null : null;
/* 关闭按钮与底图重建进度条：此前地图没有任何指针可点的关闭途径（只有 Tab/G），
   且 ensureMapBase 分片重建期间没有任何反馈。 */
const mapCloseBtn = typeof document !== 'undefined' ? document.getElementById('mapCloseBtn') as HTMLButtonElement | null : null;
const mapProgressEl = typeof document !== 'undefined' ? document.getElementById('mapProgress') : null;
const mapProgressBarEl = typeof document !== 'undefined' ? document.getElementById('mapProgressBar') : null;
const landmarkListEl = typeof document !== 'undefined' ? document.getElementById('landmarkList') : null;
const landmarkEmptyEl = typeof document !== 'undefined' ? document.getElementById('landmarkEmpty') : null;
const landmarkHeadingEl = typeof document !== 'undefined' ? document.getElementById('landmarkHeading') : null;
const navWrapEl = typeof document !== 'undefined' ? document.getElementById('navWrap') : null;
const miniMapEl = typeof document !== 'undefined' ? document.getElementById('miniMap') as HTMLCanvasElement | null : null;
const miniCoordsEl = typeof document !== 'undefined' ? document.getElementById('miniCoords') : null;
const miniTargetEl = typeof document !== 'undefined' ? document.getElementById('miniTarget') : null;
const miniMapButton = typeof document !== 'undefined' ? document.getElementById('miniMapButton') as HTMLButtonElement | null : null;
const miniTerrainCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
const MINI_TERRAIN_SIZE = 64;
if (miniTerrainCanvas) { miniTerrainCanvas.width = MINI_TERRAIN_SIZE; miniTerrainCanvas.height = MINI_TERRAIN_SIZE; }
let miniTerrainX = NaN, miniTerrainZ = NaN;
const MINI_TERRAIN_SPAN = 512, MINI_TERRAIN_STEP = MINI_TERRAIN_SPAN / MINI_TERRAIN_SIZE;
function refreshMiniTerrain(): void {
  if (!miniTerrainCanvas || !NAV_ENABLED) return;
  if (Number.isFinite(miniTerrainX) && Math.hypot(player.pos.x - miniTerrainX, player.pos.z - miniTerrainZ) < 64) return;
  miniTerrainX = player.pos.x; miniTerrainZ = player.pos.z;
  const g = miniTerrainCanvas.getContext('2d');
  if (!g) return;
  const img = g.createImageData(MINI_TERRAIN_SIZE, MINI_TERRAIN_SIZE);
  const x0 = player.pos.x - MINI_TERRAIN_SPAN / 2, z0 = player.pos.z - MINI_TERRAIN_SPAN / 2;
  for (let py = 0; py < MINI_TERRAIN_SIZE; py++) for (let px = 0; px < MINI_TERRAIN_SIZE; px++) {
    const wx = x0 + px * MINI_TERRAIN_STEP, wz = z0 + py * MINI_TERRAIN_STEP;
    const h = heightAt(wx, wz);
    let c: number[];
    if (h <= SEA) c = [58, 104, 168];
    else {
      const ob = overworldBiomeAt(wx, wz);
      if (ob === 'snow' || ob === 'taiga') c = [218, 228, 238];
      else if (ob === 'swamp') c = [78, 102, 66];
      else if (ob === 'jungle' || ob === 'bamboo_jungle') c = [66, 126, 48];
      else if (ob === 'desert' || ob === 'badlands') c = [196, 164, 104];
      else if (h >= 47) c = [138, 142, 150];
      else c = [92, 148, 62];
    }
    const k = (py * MINI_TERRAIN_SIZE + px) * 4;
    img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}
if (navWrapEl) navWrapEl.hidden = !NAV_ENABLED;
if (mapPanelEl) mapPanelEl.classList.toggle('nav', NAV_ENABLED);
if (mapReadoutEl) mapReadoutEl.hidden = !NAV_ENABLED;
export function markExplored() {
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  if (pcx === exploredCX && pcz === exploredCZ) return; // 数值比较：免每帧字符串拼接
  exploredCX = pcx; exploredCZ = pcz;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) explored.set((pcx + dx) + ',' + (pcz + dz), 1);
}
function cachedCivCenter(kind: string, rx: number, rz: number): StructurePoint | null {
  const key = `${kind}:${rx}:${rz}`;
  if (civCenterCache.has(key)) return civCenterCache.get(key)!;
  const def = CIV_STRUCTURES.find(d => d.name === kind);
  const p = def ? def.center(rx, rz) : null;
  if (civCenterCache.size > 32768) civCenterCache.clear();
  civCenterCache.set(key, p ? { x: p.x, z: p.z } : null);
  return p;
}

/** 每类从近到远搜索，找到 2 座后停止；结果按玩家真实距离排序，跨类型不会重复。 */
function scanCivSites(): CivSite[] {
  const found: CivSite[] = [];
  const maxRadius = 16384;
  for (const def of CIV_STRUCTURES) {
    const kind = def.name;
    const meta = CIV_META[kind];
    if (!meta) continue;
    const cell = def.cell;
    const nearest: CivSite[] = [];
    const maxRing = Math.ceil(maxRadius / cell);
    const pcx = Math.floor(player.pos.x / cell), pcz = Math.floor(player.pos.z / cell);
    for (let ring = 0; ring <= maxRing; ring++) {
      for (let dz = -ring; dz <= ring; dz++) for (let dx = -ring; dx <= ring; dx++) {
        if (ring > 0 && Math.abs(dx) !== ring && Math.abs(dz) !== ring) continue;
        const rx = pcx + dx, rz = pcz + dz;
        const p = cachedCivCenter(kind, rx, rz);
        if (!p) continue;
        const point = navPoint(`${kind}:${rx}:${rz}`, p.x, p.z, player.pos.x, player.pos.z);
        if (point.distance > maxRadius) continue;
        nearest.push({ ...point, kind, ...meta });
        nearest.sort((a, b) => a.distance - b.distance);
        if (nearest.length > 2) nearest.pop();
      }
      if (nearest.length >= 2 && ring * cell > nearest[nearest.length - 1].distance + cell) break;
    }
    found.push(...nearest);
  }
  found.sort((a, b) => a.distance - b.distance);
  return found.slice(0, 16);
}

function refreshCivSites(force = false): void {
  if (!NAV_ENABLED) return;
  const now = performance.now();
  if (!force && now - civScanAt < 4000 && Math.hypot(player.pos.x - civScanX, player.pos.z - civScanZ) < 1024) return;
  civScanAt = now; civScanX = player.pos.x; civScanZ = player.pos.z;
  civSites = scanCivSites();
  if (lockedCivSite) {
    lockedCivSite = { ...lockedCivSite, ...navPoint(lockedCivSite.id, lockedCivSite.x, lockedCivSite.z, player.pos.x, player.pos.z) };
    if (!civSites.some(site => site.id === lockedCivSite!.id)) civSites.unshift(lockedCivSite);
  }
  updateLandmarkList();
  drawHUDNavigation(now, true);
}

function scheduleCivScan(): void {
  if (!NAV_ENABLED || civScanScheduled) return;
  civScanScheduled = true;
  setTimeout(() => { civScanScheduled = false; refreshCivSites(true); }, 80);
}

export function getCivSites(): readonly CivSite[] { return civSites; }

function selectCivSite(site: CivSite): void {
  selectedCivId = site.id;
  lockedCivSite = site;
  mapFocus = { x: site.x, z: site.z };
  const point = navPoint(site.id, site.x, site.z, player.pos.x, player.pos.z);
  const need = point.distance * 1.35;
  while (mapScaleIndex < MAP_SPANS.length - 1 && MAP_SPANS[mapScaleIndex] < need) mapScaleIndex++;
  ensureMapBase(true);
  updateLandmarkList();
  drawMap();
}

export function ensureMapBase(force = false) {
  const step = mapStep();
  const target = mapFocus || player.pos;
  const cx = Math.round(target.x / step) * step;
  const cz = Math.round(target.z / step) * step;
  const panThreshold = Math.max(80, step * 16);
  if (!force && mapBase && !mapFocus && Math.hypot(player.pos.x - cx, player.pos.z - cz) < panThreshold) return;

  // 分片续作：目标中心 / 缩放档位变化则丢弃旧待建底图
  if (pendingBase && (pendingBase.cx !== cx || pendingBase.cz !== cz || pendingBase.step !== step)) pendingBase = null;
  if (!pendingBase) {
    mapCenter = { x: cx, z: cz };
    const base = document.createElement('canvas');
    base.width = 256; base.height = 256;
    const g = base.getContext('2d');
    if (!g) throw new Error('2D canvas context unavailable for map');
    pendingBase = { cx, cz, step, col: 0, hgrid: new Float32Array(256 * 256), img: g.createImageData(256, 256), base, g };
  }

  const p = pendingBase;
  // 预算 ≤0 时单帧填满 256 列（旧同步行为，A/B 开关）；否则每帧只填预算列数。
  const budget = MAP_BASE_COLS_PER_FRAME > 0 ? MAP_BASE_COLS_PER_FRAME : 256;
  const colEnd = Math.min(256, p.col + budget);
  for (; p.col < colEnd; p.col++) {
    const px = p.col;
    for (let py = 0; py < 256; py++) {
      const wx = p.cx - 128 * step + px * step, wz = p.cz - 128 * step + py * step;
      const h = heightAt(wx, wz);
      p.hgrid[py * 256 + px] = h;
      const fog = dead ? 0.15 : (NETHER_WORLD ? 0.7 : END_WORLD ? 0.7 : NAV_ENABLED ? 0.92 : 1.0);
      let c: number[];
      if (NETHER_WORLD) {
        const nb = netherBiomeNameAt(wx, wz);
        c = nb === 'crimson_forest' ? [115, 29, 42] : nb === 'warped_forest' ? [24, 100, 91] : nb === 'soul_sand_valley' ? [68, 51, 62] : [94, 34, 30];
      } else if (h <= SEA) {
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
      const hx = p.hgrid[py * 256 + Math.max(0, px - 1)], hz = p.hgrid[Math.max(0, py - 1) * 256 + px];
      const shade = Math.max(-26, Math.min(26, (h - (hx + hz) / 2) * 4));
      const contour = NAV_ENABLED && step <= 2 && Math.floor(h / 4) % 3 === 0 ? -6 : 0;
      const k = (py * 256 + px) * 4;
      p.img.data[k] = Math.max(0, Math.min(255, (c[0] + shade + contour) * fog));
      p.img.data[k + 1] = Math.max(0, Math.min(255, (c[1] + shade + contour) * fog));
      p.img.data[k + 2] = Math.max(0, Math.min(255, (c[2] + shade + contour) * fog));
      p.img.data[k + 3] = 255;
    }
  }
  if (p.col < 256) return; // 未填满：保留旧 mapBase，下一帧 drawMap 继续续作
  p.g.putImageData(p.img, 0, 0);
  mapBase = p.base;
  mapIcons = gatherMapIcons({ x: p.cx, z: p.cz });
  pendingBase = null;
  if (NAV_ENABLED) refreshCivSites(true);
}
function gatherMapIcons(center = mapCenter): MapIcon[] {
  const list: MapIcon[] = [];
  const scan = (size: number, fn: (x: number, z: number) => StructurePoint | null, c: string, s: number) => {
    const radius = NAV_ENABLED ? Math.min(300, MAP_SPANS[mapScaleIndex] / 2) : 300;
    const r0x = Math.floor((center.x - radius) / size), r1x = Math.floor((center.x + radius) / size);
    const r0z = Math.floor((center.z - radius) / size), r1z = Math.floor((center.z + radius) / size);
    for (let rz2 = r0z; rz2 <= r1z; rz2++) for (let rx2 = r0x; rx2 <= r1x; rx2++) {
      const st = fn(rx2, rz2);
      if (st && Math.abs(st.x - center.x) < radius && Math.abs(st.z - center.z) < radius) list.push({ x: st.x, z: st.z, c, s });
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
  const cv = mapCanvasEl;
  if (!cv) return;
  const g = cv.getContext('2d');
  if (!g) return;
  const step = mapStep();
  if (!mapBase) ensureMapBase(true);
  else if (!mapFocus && Math.hypot(player.pos.x - mapCenter.x, player.pos.z - mapCenter.z) > Math.max(80, step * 16)) ensureMapBase(true);
  if (!mapBase) return;
  if (NAV_ENABLED) refreshCivSites();
  const unit = 2 / step;
  const sx = (x: number) => (x - mapCenter.x) * unit + 256;
  const sz = (z: number) => (z - mapCenter.z) * unit + 256;
  g.imageSmoothingEnabled = false;
  g.drawImage(mapBase, 0, 0, 512, 512);
  // 探索迷雾（未走过的区块变暗；缩放后按真实世界尺寸换算）
  g.fillStyle = 'rgba(8, 11, 18, 0.9)';
  const half = 128 * step, chunkPx = 16 * unit;
  const c0x = Math.floor((mapCenter.x - half) / 16), c1x = Math.floor((mapCenter.x + half) / 16);
  const c0z = Math.floor((mapCenter.z - half) / 16), c1z = Math.floor((mapCenter.z + half) / 16);
  // 高缩放档按粗格缓存迷雾，避免数万次 subpixel fillRect 卡死主线程；自然世界保持原粒度。
  const fogCellChunks = !NAV_ENABLED || step <= 2 ? 1 : step <= 8 ? 4 : step <= 32 ? 16 : 32;
  for (let cz = c0z; cz <= c1z; cz += fogCellChunks) for (let cx = c0x; cx <= c1x; cx += fogCellChunks) {
    const sampleX = cx + Math.floor(fogCellChunks / 2), sampleZ = cz + Math.floor(fogCellChunks / 2);
    if (explored.has(sampleX + ',' + sampleZ)) continue;
    g.fillRect(sx(cx * 16), sz(cz * 16), chunkPx * fogCellChunks + 0.5, chunkPx * fogCellChunks + 0.5);
  }
  const selected = lockedCivSite || undefined;
  // 导航线：玩家 → 选中巨构；锁定地标时即使玩家在图外也保留方向关系。
  if (selected) {
    g.save(); g.strokeStyle = selected.color; g.lineWidth = 2; g.setLineDash([7, 6]);
    g.beginPath(); g.moveTo(sx(player.pos.x), sz(player.pos.z)); g.lineTo(sx(selected.x), sz(selected.z)); g.stroke(); g.restore();
    const def = CIV_STRUCTURES.find(d => d.name === selected.kind);
    const extent = Math.max(6, Math.min(90, (def?.ext || 256) * unit));
    g.beginPath(); g.arc(sx(selected.x), sz(selected.z), extent, 0, Math.PI * 2);
    g.fillStyle = selected.color + '22'; g.fill(); g.lineWidth = 2; g.strokeStyle = selected.color; g.stroke();
  }
  for (const ic of mapIcons) {
    const px = sx(ic.x), pz = sz(ic.z);
    if (px < -8 || px > 520 || pz < -8 || pz > 520) continue;
    g.fillStyle = ic.c; g.globalAlpha = 0.95;
    g.fillRect(px - ic.s / 2, pz - ic.s / 2, ic.s, ic.s);
    g.globalAlpha = 1;
  }
  // 八类文明巨构：远景也保留地标，不依赖 300 格旧结构扫描半径。
  for (let i = 0; i < civSites.length; i++) {
    const site = civSites[i], px = sx(site.x), pz = sz(site.z);
    if (px < -20 || px > 532 || pz < -20 || pz > 532) continue;
    const isSelected = site.id === selectedCivId;
    g.save(); g.translate(px, pz); g.rotate(Math.PI / 4);
    g.fillStyle = site.color; g.strokeStyle = '#07111f'; g.lineWidth = 2;
    const size = isSelected ? 10 : 6;
    g.fillRect(-size / 2, -size / 2, size, size); g.strokeRect(-size / 2, -size / 2, size, size); g.restore();
    if (isSelected || i < 2 || MAP_SPANS[mapScaleIndex] <= 2048) {
      const name = lang === 'en' ? site.en : site.zh;
      g.font = isSelected ? 'bold 12px sans-serif' : '10px sans-serif'; g.textAlign = 'center';
      g.lineWidth = 3; g.strokeStyle = 'rgba(3,8,15,.95)'; g.strokeText(name, px, pz - 10);
      g.fillStyle = isSelected ? '#fff' : site.color; g.fillText(name, px, pz - 10);
    }
  }
  const sxp = sx(SPAWN.x), szp = sz(SPAWN.z);
  if (sxp > -10 && sxp < 522 && szp > -10 && szp < 522) {
    g.fillStyle = '#ff4d4d';
    g.beginPath(); g.arc(sxp, szp, 5, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 10px sans-serif'; g.textAlign = 'center';
    g.fillText(lang === 'en' ? 'SPAWN' : '出生点', sxp, szp - 9);
  }
  for (const mk of mapMarkerList) {
    const mx = sx(mk.x), mz = sz(mk.z);
    if (mx < -8 || mx > 520 || mz < -8 || mz > 520) continue;
    g.beginPath(); g.arc(mx, mz, 3.5, 0, 7);
    g.fillStyle = '#ff3b30'; g.fill();
    g.lineWidth = 1.5; g.strokeStyle = '#000'; g.stroke();
    if (mk.name) {
      g.font = '8px sans-serif'; g.textAlign = 'center';
      g.lineWidth = 2; g.strokeStyle = '#000';
      g.strokeText(mk.name, mx, mz - 6);
      g.fillStyle = '#fff'; g.fillText(mk.name, mx, mz - 6);
    }
  }
  // 玩家箭头：图内显示真实朝向；锁定巨构而玩家在图外时显示边缘方向箭头。
  const ppx = sx(player.pos.x), ppz = sz(player.pos.z);
  if (ppx >= 0 && ppx <= 512 && ppz >= 0 && ppz <= 512) {
    g.save(); g.translate(ppx, ppz); g.rotate(-player.yaw);
    g.fillStyle = '#ffffff'; g.strokeStyle = '#000'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 3.5); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke();
    g.restore();
  } else {
    const edge = navEdgePosition((ppx - 256) / 236, (ppz - 256) / 236);
    g.save(); g.translate(256 + edge.x * 236, 256 + edge.y * 236); g.rotate(Math.atan2(edge.y, edge.x) + Math.PI / 2);
    g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -10); g.lineTo(7, 7); g.lineTo(-7, 7); g.closePath(); g.fill(); g.stroke(); g.restore();
  }
  drawCompassRose(g, 448, 64, 42, true);
  const _bioX = Math.floor(player.pos.x), _bioZ = Math.floor(player.pos.z), _bio = biomeAt(_bioX, _bioZ);
  const bioName = _bio === 'nether' ? netherBiomeNameAt(_bioX, _bioZ) : T(overworldBiomeKeyAt(_bioX, _bioZ));
  g.fillStyle = '#fff'; g.font = '12px monospace'; g.textAlign = 'left';
  if (NAV_ENABLED) {
    g.fillStyle = 'rgba(0,0,0,0.66)'; g.fillRect(0, 490, 512, 22);
    g.fillStyle = '#fff';
    g.fillText(`X ${player.pos.x.toFixed(1)}  Y ${player.pos.y.toFixed(1)}  Z ${player.pos.z.toFixed(1)}  ${T('biomeL')}: ${bioName}`, 8, 505);
  } else {
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(0, 492, 512, 20);
    g.fillStyle = '#fff';
    g.fillText(`X ${player.pos.x.toFixed(0)}   Z ${player.pos.z.toFixed(0)}   ${T('biomeL')}: ${bioName}   ${T('weatherL')}: ${T('w' + weather[0].toUpperCase() + weather.slice(1))}`, 8, 506);
  }
  updateMapChrome();
}
function updateMapChrome(): void {
  const coords = `X ${player.pos.x.toFixed(1)}   Y ${player.pos.y.toFixed(1)}   Z ${player.pos.z.toFixed(1)}`;
  if (mapReadoutEl) mapReadoutEl.textContent = coords;
  if (mapScaleBtn) mapScaleBtn.textContent = `${lang === 'en' ? 'Zoom' : '缩放'}：${MAP_SPANS[mapScaleIndex]} ${lang === 'en' ? 'm' : '格'}`;
  if (mapFollowBtn) {
    mapFollowBtn.textContent = mapFocus ? (lang === 'en' ? 'Follow player' : '跟随玩家') : (lang === 'en' ? 'Player centered' : '已跟随玩家');
    mapFollowBtn.disabled = !mapFocus;
  }
  if (mapHintEl) mapHintEl.textContent = NAV_ENABLED
    ? (lang === 'en'
      ? 'Esc / Tab close · white arrow = you · diamonds = civilization landmarks · click a landmark to navigate'
      : 'Esc / Tab 关闭 · 白箭头 = 你 · 菱形 = 文明巨构 · 点击地标显示距离与方位')
    : T('mapHint');
  // 底图分片重建进度：ensureMapBase 每帧只填 64 列（4 帧填满），期间显示进度条。
  const prog = mapBaseProgress();
  setMapProgress(prog >= 0 && prog < 1, prog < 0 ? 1 : prog);
  if (mapScaleBtn) mapScaleBtn.disabled = prog >= 0 && prog < 1;
}

const landmarkButtons = new Map<string, { button: HTMLButtonElement; dist: HTMLSpanElement; name: HTMLSpanElement }>();
/** kind → 分组容器（含一个 .landmarkGroupHead 标题行）。 */
const landmarkGroups = new Map<string, { root: HTMLElement; head: HTMLElement }>();
/** 上次渲染的「kind 顺序 + 组内 site id 顺序」签名：不变则只刷距离文本，不重排 DOM。 */
let landmarkOrderSig = '';
function createLandmarkButton(site: CivSite): { button: HTMLButtonElement; dist: HTMLSpanElement; name: HTMLSpanElement } {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.site = site.id;
  const dot = document.createElement('span'); dot.className = 'landmarkDot'; dot.style.background = site.color;
  const name = document.createElement('span'); name.className = 'landmarkName';
  const dist = document.createElement('span'); dist.className = 'landmarkDist';
  button.append(dot, name, dist);
  button.addEventListener('click', () => selectCivSite(site));
  return { button, dist, name };
}
function updateLandmarkList(): void {
  if (!NAV_ENABLED || !landmarkListEl) return;
  if (landmarkEmptyEl) landmarkEmptyEl.hidden = civSites.length > 0;
  if (landmarkHeadingEl) landmarkHeadingEl.textContent = lang === 'en' ? 'Nearby civilization landmarks' : '附近文明巨构';
  // 按 kind 分组：此前 12 类结构平铺，同名重复 6 组（泰坦锻炉 ×2、云海礁 ×2 …），
  // 只有距离能区分。分组后每组一个标题行 + 组内按距离排序。
  const groups = new Map<string, CivSite[]>();
  for (const site of civSites) {
    const list = groups.get(site.kind);
    if (list) list.push(site); else groups.set(site.kind, [site]);
  }
  const sig = [...groups.entries()].map(([k, v]) => `${k}:${v.map(s => s.id).join(',')}`).join('|');
  const live = new Set(civSites.map(site => site.id));
  for (const [id, refs] of landmarkButtons) {
    if (live.has(id)) continue;
    refs.button.remove();
    landmarkButtons.delete(id);
  }
  for (const [kind, g] of landmarkGroups) {
    if (groups.has(kind)) continue;
    g.root.remove();
    landmarkGroups.delete(kind);
  }
  if (sig !== landmarkOrderSig) {
    landmarkOrderSig = sig;
    for (const [kind, sites] of groups) {
      let g = landmarkGroups.get(kind);
      if (!g) {
        const root = document.createElement('div');
        root.className = 'landmarkGroup';
        root.dataset.kind = kind;
        const head = document.createElement('div');
        head.className = 'landmarkGroupHead';
        root.appendChild(head);
        g = { root, head };
        landmarkGroups.set(kind, g);
        landmarkListEl.appendChild(root);
      }
      g.head.textContent = `${lang === 'en' ? sites[0].en : sites[0].zh}${sites.length > 1 ? ' ×' + sites.length : ''}`;
      for (const site of sites) {
        let refs = landmarkButtons.get(site.id);
        if (!refs) { refs = createLandmarkButton(site); landmarkButtons.set(site.id, refs); }
        if (refs.button.parentElement !== g.root) g.root.appendChild(refs.button);
      }
    }
  }
  // 距离 / 方位 / 选中态 / 名称每轮刷新（不触发 DOM 重排）
  for (const site of civSites) {
    const refs = landmarkButtons.get(site.id);
    if (!refs) continue;
    const point = navPoint(site.id, site.x, site.z, player.pos.x, player.pos.z);
    const label = lang === 'en' ? site.en : site.zh;
    refs.name.textContent = `${label} (${Math.round(site.x)}, ${Math.round(site.z)})`;
    refs.button.className = 'landmarkBtn' + (site.id === selectedCivId ? ' active' : '');
    refs.button.setAttribute('aria-label', `${label}, ${navDistanceText(point.distance, lang)}, ${navCompass(point.bearing, lang)}`);
    refs.dist.textContent = `${navDistanceText(point.distance, lang)} ${navCompass(point.bearing, lang)}`;
  }
}

let lastNavDrawAt = 0;
export function drawHUDNavigation(now = performance.now(), force = false): void {
  if (!NAV_ENABLED || !miniMapEl) return;
  if (!force && now - lastNavDrawAt < 100) return;
  lastNavDrawAt = now;
  if (!Number.isFinite(civScanAt) || civScanAt < 0) scheduleCivScan();
  else refreshCivSites();
  const coords = `X ${player.pos.x.toFixed(1)} Y ${player.pos.y.toFixed(1)} Z ${player.pos.z.toFixed(1)}`;
  if (miniCoordsEl) miniCoordsEl.textContent = coords;
  const selected = lockedCivSite || undefined;
  const target = selected || civSites[0];
  if (miniTargetEl) {
    if (!target) miniTargetEl.textContent = lang === 'en' ? 'Scanning civilization landmarks…' : '正在扫描文明地标…';
    else {
      const point = navPoint(target.id, target.x, target.z, player.pos.x, player.pos.z);
      miniTargetEl.textContent = `${lang === 'en' ? target.en : target.zh} · ${navDistanceText(point.distance, lang)} ${navCompass(point.bearing, lang)}`;
    }
  }
  const g = miniMapEl.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, 176, 176);
  g.fillStyle = '#0b1421'; g.fillRect(0, 0, 176, 176);
  refreshMiniTerrain();
  if (miniTerrainCanvas) {
    g.globalAlpha = 0.62;
    g.drawImage(miniTerrainCanvas, 0, 0, 176, 176);
    g.globalAlpha = 1;
  }
  // 768×768 格雷达，正北向上；等高环让距离可读。
  g.strokeStyle = 'rgba(150,190,235,.2)'; g.lineWidth = 1;
  for (const r of [28, 56, 84]) { g.beginPath(); g.arc(88, 88, r, 0, Math.PI * 2); g.stroke(); }
  g.beginPath(); g.moveTo(88, 4); g.lineTo(88, 172); g.moveTo(4, 88); g.lineTo(172, 88); g.stroke();
  g.fillStyle = '#9fc8ff'; g.font = 'bold 10px sans-serif'; g.textAlign = 'center'; g.fillText('N', 88, 12);
  const scale = 80 / 256;
  for (const site of civSites) {
    const dx = (site.x - player.pos.x) * scale, dz = (site.z - player.pos.z) * scale;
    if (Math.hypot(dx, dz) > 80) continue;
    g.save(); g.translate(88 + dx, 88 + dz); g.rotate(Math.PI / 4);
    g.fillStyle = site.color; g.fillRect(-2.5, -2.5, 5, 5); g.restore();
  }
  if (target) {
    const dx = (target.x - player.pos.x) * scale, dz = (target.z - player.pos.z) * scale;
    if (Math.hypot(dx, dz) <= 80) {
      g.strokeStyle = target.color; g.lineWidth = 2;
      g.beginPath(); g.arc(88 + dx, 88 + dz, 6, 0, Math.PI * 2); g.stroke();
    } else {
      const edge = navEdgePosition(dx, dz);
      g.save(); g.translate(88 + edge.x * 73, 88 + edge.y * 73); g.rotate(Math.atan2(edge.y, edge.x) + Math.PI / 2);
      g.fillStyle = target.color; g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(-5, 5); g.closePath(); g.fill(); g.restore();
    }
  }
  g.save(); g.translate(88, 88); g.rotate(-player.yaw);
  g.fillStyle = '#fff'; g.strokeStyle = '#02060b'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, -8); g.lineTo(5, 6); g.lineTo(0, 3); g.lineTo(-5, 6); g.closePath(); g.fill(); g.stroke(); g.restore();
}

if (miniMapButton) miniMapButton.addEventListener('click', () => toggleMap());
if (mapScaleBtn) mapScaleBtn.addEventListener('click', () => {
  mapScaleIndex = (mapScaleIndex + 1) % MAP_STEPS.length;
  ensureMapBase(true); drawMap();
});
if (mapFollowBtn) mapFollowBtn.addEventListener('click', () => {
  mapFocus = null; ensureMapBase(true); drawMap();
});
if (mapCanvasEl) mapCanvasEl.addEventListener('click', (e) => {
  if (!NAV_ENABLED || !mapOpen) return;
  const rect = mapCanvasEl.getBoundingClientRect();
  const px = (e.clientX - rect.left) * 512 / rect.width;
  const pz = (e.clientY - rect.top) * 512 / rect.height;
  let nearest: CivSite | null = null, nearestDistance = 18;
  for (const site of civSites) {
    const sx = (site.x - mapCenter.x) * (2 / mapStep()) + 256;
    const sz = (site.z - mapCenter.z) * (2 / mapStep()) + 256;
    const distance = Math.hypot(sx - px, sz - pz);
    if (distance < nearestDistance) { nearest = site; nearestDistance = distance; }
  }
  if (nearest) selectCivSite(nearest);
});

export function openMap(): void {
  if (dead || mapOpen) return;
  toggleMap();
}
export function closeMap(): void {
  if (!mapOpen) return;
  toggleMap();
}
export function toggleMap() {
  if (dead) return;
  mapOpen = !mapOpen;
  if (mapOverlay) mapOverlay.style.display = mapOpen ? 'flex' : 'none';
  if (mapOpen) {
    releaseGameInput(false);
    for (const k in keys) keys[k] = false;
    _setMouseR(false); _setMouseL(false);
    markPanelOpen('mapOverlay'); // 参与「最后打开的先关」顺序（触屏返回按钮退化为登记序兜底）
    // 地图态：HUD 全隐（此前遮罩下快捷栏 / 右上角小地图仍透出，小地图还被面板遮住一半）。
    setUiMode('map');
    ensureMapBase();
  } else {
    closePanelAndResume();
  }
}
/** 地图底图分片重建的进度（0..1）；未在重建时返回 -1。 */
export function mapBaseProgress(): number {
  return pendingBase ? pendingBase.col / 256 : -1;
}
function setMapProgress(on: boolean, ratio: number): void {
  if (!mapProgressEl) return;
  mapProgressEl.classList.toggle('on', on);
  const bar = mapProgressBarEl?.firstElementChild as HTMLElement | null;
  if (bar) bar.style.width = Math.round(Math.max(0, Math.min(1, ratio)) * 100) + '%';
}
if (mapCloseBtn) mapCloseBtn.addEventListener('click', () => { if (mapOpen) toggleMap(); });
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
    // 字母方位：北=0，西=-90°，南=180°，东=+90°（顺时针），随视角反向旋转（共享纯函数）
    const a = compassLetterAngle(i, player.yaw);
    g.fillStyle = i === 0 ? '#ff6b6b' : '#dfe6f2';
    g.fillText(dirs[i], Math.cos(a) * 22, Math.sin(a) * 22);
  }
  // 红针指向出生点：正前方的出生点 → 针朝正上；西侧的出生点（面向北）→ 针朝左
  const ddx = SPAWN.x - player.pos.x, ddz = SPAWN.z - player.pos.z;
  const dist = Math.hypot(ddx, ddz);
  const near = dist < 6;
  const a = compassNeedleAngle(ddx, ddz, player.yaw);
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
