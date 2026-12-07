/* 地平线层（HORIZON LOD）：解析高度壳、结构剪影与交接状态。 */
import * as THREE from 'three';
import { acquireTerrainMesh, recycleTerrainMesh } from './mesh_pool';
import { H, RD, SEA, SEED, horizonDistanceChunks } from './config';
import { BLOCKS, BRICKS, COBBLE, COPPER_BLOCK, DIAMOND_BLOCK, GLASS, GLOWSTONE, GOLD_BLOCK, GRASS, GRASS_JUNGLE, GRASS_SWAMP, ICE, IRON_BLOCK, LAPIS_BLOCK, MOSS_COBBLE, OBSIDIAN, PLANKS, QUARTZ, SAND, SANDSTONE, SNOW, STONE, STONE_BRICKS } from './blocks';
import { hash2, mulberry32 } from './noise';
import { tileUV } from './atlas';
import { mansionCenter as mansionCenterDirect, mansionSilTop } from './wonder_r31_mansion';
import { altarCenter as altarCenterDirect, altarSilTop } from './wonder_r32_altar';
import { airshipCenter, airshipLayout, aqueductCenter, aqueductLayout, babelCenter, babelLayout, biomeAt, bridgeCenter, bridgeLayout, cathedralCenter, cathedralLayout, circleCenter, citadelCenter, colossusCenter, colosseumCenter, colosseumLayout, continentCenter, crystalCenter, elevatorCenter, elevatorLayout, factoryCenter, factoryLayout, gardensCenter, gardensLayout, gizaCenter, gizaLayout, heightAt, heliosCenter, heliosLayout, invertedCenter, invertedLayout, lighthouseCenter, lighthouseLayout, megatowerCenter, megatowerLayout, obeliskCenter, obeliskLayout, obeliskSpec, orbitalCenter, orbitalLayout, pantheonCenter, pantheonLayout, parthenonCenter, parthenonLayout, pyramidCenter, ringCenter, ruinCenter, skycastleCenter, skycastleLayout, skyCenter, villageCenter, wallCenter, wallLayout, windmillCenter, windmillLayout, windmillSpec, wizardCenter, wonderCenter, zigguratCenter } from './worldgen';
import { scene } from './render';
import { SPAWN, player } from './player';
import { matHorizon, matWaterDirect } from './mesher_materials';
import { sampleTitanHorizon, titanCenter } from './wonder_civ';
import type { StructureCenter } from './worldgen';

type SilhouetteCenter = StructureCenter;
type HorizonSegment = [number, number, number, number];
type HorizonStamp = [number, number] | null;
interface HorizonBuffers { pos: number[]; shade: number[]; skyl: number[]; blockl: number[]; uv: number[]; ind: number[]; }
interface HorizonStructure { g: number; fn: (rx: number, rz: number) => SilhouetteCenter | null; stamp: (c: SilhouetteCenter, wx: number, wz: number) => HorizonStamp; }
interface HorizonFloatingStructure {
  g: number; ext: number;
  fn: (rx: number, rz: number) => SilhouetteCenter | null;
  sample: (c: SilhouetteCenter, wx: number, wz: number, step: number) => HorizonSegment[];
  outsideStream?: boolean;
}
const HORIZON_EDGES = [[1, 0], [0, 1]] as const;
interface CrystalSilhouette { x: number; z: number; mat: number; ph: number; rad: number; base: number; }
type WonderElement = { t: 'col' | 'tower' | 'dome' | 'wall' | 'mono'; x: number; z: number; mat: number; y0?: number; hh?: number; r2?: number; len?: number; };
interface WonderSilhouette { floaty: boolean; baseY: number; P: number; els: WonderElement[]; }
interface HorizonSurface { step: number; gh: Float64Array; base: Float64Array; gt: Uint8Array; }
interface HorizonGroup { surface?: HorizonSurface; mesh: THREE.Mesh | null; wmesh: THREE.Mesh | null; hx: number; hz: number; dirty?: boolean; dirtyAt?: number; urgent?: boolean; builtAt?: number; proxyChunks?: Set<string>; focusCx?: number; focusCz?: number; }

export interface HorizonDeps {
  nearRadius: () => number;
  coreRadius: number;
  chunkHasRenderedCoverage: (cx: number, cz: number) => boolean;
  registerCullMesh: (mesh: THREE.Mesh, wx: number, wz: number) => void;
  getTerrainCoverage: (cx: number, cz: number) => { loaded: boolean; lodFar: boolean; local: boolean; far: boolean };
}

export interface HorizonCoverageState {
  loaded: boolean;
  lodFar: boolean;
  local: boolean;
  far: boolean;
  horizon: boolean;
}

export function createHorizon(deps: HorizonDeps) {
  const nearRadius = deps.nearRadius();
  const coreRadius = deps.coreRadius;
const HZ_CELL = 16; // 地平线瓦片：16×16 区块（256×256 格）合并为 1 个 draw call
/* 地平线瓦片重建诊断：一瓦片是 16×16 区块的整块解析几何（实测可达 5000+ 三角形），
 * 整块重建 = 一次数 MB 的 GPU 缓冲上传。高速飞行时近景列不断「长出真网格」，
 * 每列都会给它所在的瓦片标脏 —— 若不合并，就变成每秒上百次整块重建（远处地形一闪一闪）。 */
const hzPerf = { builds: 0, verts: 0 };
function hzPerfStats() { return { ...hzPerf }; }
function resetHzPerfStats() { hzPerf.builds = 0; hzPerf.verts = 0; }
(window as unknown as Record<string, unknown>).__mcHzPerf = { stats: hzPerfStats, reset: resetHzPerfStats };
const hzGroups = new Map<string, HorizonGroup>(); // "hx,hz" → { mesh, wmesh, hx, hz }
/* —— RNG 重放：远景剪影与真实生成器（stampCrystalField / stampWonder）消耗同一随机序列，
   逐元素重放得到精确的位置/材质/高度/半径，因此地平线剪影与飞近后的真实巨构形状一致，
   不再出现"远看是柱子、飞近变成别的东西"。剪影按场址坐标记忆化（每个场址只算一次）。—— */
// 收分棱柱剪影高度：与生成器的 rr = max(1, r·(1-dy/h)) 半径公式互逆
function taperTop(t: number, y0: number, hgt: number, rad: number) {
  if (t <= 1.5) return y0 + hgt; // 芯柱全程保持半径 ≥1（生成器 max(1, …)）
  if (t > rad) return -1;
  return y0 + Math.max(2, hgt * (1 - t / rad));
}
// Center 函数每次调用返回新对象，剪影按场址坐标记忆化（Map 有上限，防止长航程积累）
const _silCache = new Map<string, unknown>();
function silMemo<T>(c: SilhouetteCenter, build: (c: SilhouetteCenter) => T): T {
  const k = c.x + ',' + c.z;
  let v = _silCache.get(k);
  if (v === undefined) {
    if (_silCache.size > 96) _silCache.clear();
    v = build(c);
    _silCache.set(k, v);
  }
  return v as T;
}
// 水晶田：重放 24-40 根巨型棱柱水晶（黑曜石/钻石/石英/铁/石砖，高 80-200，半径 4-9 收分）
function crystalSil(c: SilhouetteCenter): CrystalSilhouette[] {
  return silMemo(c, (c) => {
    const R = mulberry32(c.sd);
    const MATS = [OBSIDIAN, DIAMOND_BLOCK, QUARTZ, IRON_BLOCK, STONE_BRICKS];
    const N = 24 + ((R() * 16) | 0);
    const list: CrystalSilhouette[] = [];
    for (let k = 0; k < N; k++) {
      const ex = c.x + ((R() * 400) | 0) - 200, ez = c.z + ((R() * 400) | 0) - 200;
      const mat = MATS[(R() * MATS.length) | 0];
      const ph = 80 + ((R() * 120) | 0), rad = 4 + ((R() * 5) | 0);
      list.push({ x: ex, z: ez, mat, ph, rad, base: heightAt(ex, ez) });
    }
    return list;
  });
}
// 奇观：重放 floaty/元素序列 → 塔/穹顶/蛇形墙/巨碑/落地柱（浮环细环无法用高度图表达，只消耗随机数）
function wonderSil(c: SilhouetteCenter): WonderSilhouette {
  return silMemo(c, (c) => {
    const R = mulberry32(c.sd);
    const MATS = [QUARTZ, STONE_BRICKS, IRON_BLOCK, SANDSTONE, OBSIDIAN, DIAMOND_BLOCK, GOLD_BLOCK, ICE];
    const P = MATS[(R() * MATS.length) | 0], S2 = MATS[(R() * MATS.length) | 0];
    const floaty = R() < 0.55;
    const baseY = floaty ? Math.min(H - 60, 280 + ((R() * 170) | 0)) : c.h + 1;
    const els: WonderElement[] = [];
    if (floaty) for (const [dx, dz] of [[-34, 0], [34, 0], [0, -34], [0, 34]]) els.push({ t: 'col', x: c.x + dx, z: c.z + dz, mat: P }); // 落地巨柱
    const elCount = 3 + ((R() * 3) | 0);
    for (let e = 0; e < elCount; e++) {
      const ex = c.x + ((R() * 220) | 0) - 110, ez = c.z + ((R() * 220) | 0) - 110;
      const kind = (R() * 5) | 0;
      const hh = 60 + ((R() * 240) | 0);
      if (kind === 0) els.push({ t: 'tower', x: ex, z: ez, y0: baseY, hh, r2: 8 + ((R() * 12) | 0), mat: P });
      else if (kind === 1) { R(); R(); }
      else if (kind === 2) els.push({ t: 'dome', x: ex, z: ez, y0: baseY + 2, r2: 20 + ((R() * 24) | 0), mat: P });
      else if (kind === 3) els.push({ t: 'wall', x: ex, z: ez, len: 80 + ((R() * 80) | 0), mat: S2 });
      else for (let k = 0; k < 9; k++) {
        const px = ex + ((k % 3) - 1) * 7 + ((R() * 3) | 0) - 1;
        const pz = ez + (((k / 3) | 0) - 1) * 7 + ((R() * 3) | 0) - 1;
        els.push({ t: 'mono', x: px, z: pz, hh: 10 + ((R() * 14) | 0), mat: S2 });
      }
    }
    els.push({ t: 'tower', x: c.x, z: c.z, y0: baseY, hh: Math.min(H - 14 - baseY, 180 + ((R() * 220) | 0)), r2: 12 + ((R() * 12) | 0), mat: P });
    return { floaty, baseY, els, P };
  });
}
function wonderStamp(c: SilhouetteCenter, wx: number, wz: number): HorizonStamp {
  const sil = wonderSil(c);
  if (sil.floaty) return null; // 悬浮奇观由 HZ_FLOAT 盒体负责（高度图无法表达悬空）
  let best = -1, mat = 0;
  for (const el of sil.els) {
    const dx = wx - el.x, dz = wz - el.z, d2 = dx * dx + dz * dz;
    let top = -1;
    if (el.t === 'tower') top = taperTop(Math.sqrt(d2), el.y0 ?? sil.baseY, el.hh ?? 0, el.r2 ?? 0);
    else if (el.t === 'dome') { const r2 = el.r2 ?? 0; if (d2 <= r2 * r2) top = (el.y0 ?? sil.baseY) + Math.sqrt(r2 * r2 - d2); }
    else if (el.t === 'mono') { if (wx >= el.x && wx <= el.x + 1 && wz >= el.z && wz <= el.z + 1) top = sil.baseY + (el.hh ?? 0); }
    else if (el.t === 'col') { if (wx === el.x && wz === el.z) top = sil.baseY; }
    else if (el.t === 'wall') {
      const len = el.len ?? 0;
      const tt = wx - (el.x - (len >> 1));
      if (tt >= 0 && tt < len && Math.abs(wz - (el.z + Math.round(Math.sin(tt * 0.35) * 6))) <= 1)
        top = sil.baseY + 5 + (((Math.sin(tt * 0.5) + 1) * 3) | 0) + 1;
    }
    if (top > best) { best = top; mat = el.mat; }
  }
  return best > 0 ? [best, mat] : null;
}
// 地面巨构剪影：g = 区域网格尺寸（与 worldgen 一致），stamp 返回 [顶部y, 材质] 或 null
const HZ_STRUCTS: HorizonStructure[] = [
  { g: 160, fn: villageCenter, stamp: (c, wx, wz) => Math.hypot(wx - c.x, wz - c.z) < 26 ? [c.h + 9, PLANKS] : null },
  { g: 96, fn: ruinCenter, stamp: (c, wx, wz) => Math.hypot(wx - c.x, wz - c.z) < 12 ? [c.h + 7, COBBLE] : null },
  { g: 144, fn: pyramidCenter, stamp: (c, wx, wz) => { const d = Math.hypot(wx - c.x, wz - c.z); return d < 29 ? [c.h + 30 * (1 - d / 29) + 2, SANDSTONE] : null; } },
  { g: 96, fn: circleCenter, stamp: (c, wx, wz) => Math.hypot(wx - c.x, wz - c.z) < 17 ? [c.h + 10, STONE_BRICKS] : null },
  { g: 128, fn: wizardCenter, stamp: (c, wx, wz) => Math.hypot(wx - c.x, wz - c.z) < 7 ? [c.h + 50, COBBLE] : null },
  { g: 320, fn: citadelCenter, stamp: (c, wx, wz) => {
      const dx = Math.abs(wx - c.x), dz = Math.abs(wz - c.z), md = Math.max(dx, dz);
      let top = -1, mat = STONE_BRICKS;
      if (md <= 10) { top = c.h + 342; mat = QUARTZ; }                       // 王座塔（真实 300 格塔身 + 41 层基座）
      else if (md >= 25 && md <= 26.5) { top = c.h + 41; mat = QUARTZ; }     // 石英宫殿环廊
      else if (md >= 86 && md <= 96) top = c.h + 19;                          // 城墙环
      for (const [tx, tz] of [[-96, -96], [96, -96], [-96, 96], [96, 96], [-96, 78], [96, 78]]) {
        if (Math.abs(wx - c.x - tx) <= 6 && Math.abs(wz - c.z - tz) <= 6 && c.h + 70 > top) { top = c.h + 70; mat = STONE_BRICKS; } // 角塔
      }
      return top > 0 ? [top, mat] : null;
    } },
  { g: 320, fn: colossusCenter, stamp: (c, wx, wz) => {
      const dx = wx - c.x, dz = wz - c.z;
      let top = -1, mat = STONE_BRICKS;
      const box = (x0: number, z0: number, x1: number, z1: number, y1: number, m: number) => { if (dx >= x0 && dx <= x1 && dz >= z0 && dz <= z1 && y1 > top) { top = y1; mat = m; } };
      box(-13, -4, -6, 3, 68, STONE_BRICKS);   // 左腿（真实尺寸）
      box(5, -4, 12, 3, 68, STONE_BRICKS);     // 右腿
      box(-12, -6, 11, 5, 116, STONE_BRICKS);  // 躯干
      box(-20, -4, -14, 3, 122, STONE_BRICKS); // 左臂
      box(13, -4, 19, 3, 122, STONE_BRICKS);   // 右臂
      box(-8, -6, 7, 5, 139, STONE_BRICKS);    // 头
      box(-10, -7, 9, 6, 147, QUARTZ);         // 头冠
      return top > 0 ? [c.h + top, mat] : null;
    } },
  { g: 288, fn: zigguratCenter, stamp: (c, wx, wz) => {
      const d = Math.hypot(wx - c.x, wz - c.z);
      if (d >= 200) return null;
      let top = c.h + Math.min(8, (((200 - d) / 22) | 0) + 1) * 12; // 8 层阶梯（每层 12，真实收分 22/层）
      if (d < 12) top = Math.max(top, c.h + 96 + 15);               // 顶端神殿
      return [top, SANDSTONE];
    } },
  { g: 512, fn: crystalCenter, stamp: (c, wx, wz) => {
      let best = -1, mat = 0;
      for (const cr of crystalSil(c)) {
        const dx = wx - cr.x, dz = wz - cr.z, t2 = dx * dx + dz * dz;
        if (t2 > cr.rad * cr.rad) continue;
        const top = taperTop(Math.sqrt(t2), cr.base, cr.ph, cr.rad);
        if (top > best) { best = top; mat = cr.mat; }
      }
      return best > 0 ? [best, mat] : null;
    } },
  { g: 192, fn: wonderCenter, stamp: wonderStamp }, // 地面奇观（悬浮奇观见 HZ_FLOAT）
  // R21 远古时代巨构（布局函数与 worldgen stamp 共享，剪影即真实轮廓的逐列投影）
  { g: 352, fn: gizaCenter, stamp: (c, wx, wz) => {
      const L = gizaLayout(c.x, c.z);
      let top = -1, mat = SANDSTONE;
      const pyr = (px: number, pz: number, ph: number): void => {
        const d = Math.max(Math.abs(wx - px), Math.abs(wz - pz));
        const t = ph - 2 * d;
        if (t > top) { top = t; }
      };
      pyr(L.mx, L.mz, L.hMain);
      pyr(L.sx, L.sz, L.hSecond);
      pyr(L.tx, L.tz, L.hThird);
      const dsx = Math.abs(wx - (L.spx + 15)), dsz = Math.abs(wz - L.spz); // 狮身人面像头部块（低矮）
      if (dsx <= 4 && dsz <= 4 && c.h + L.sph + 14 > top) top = c.h + L.sph + 14;
      if (top > 0) return [c.h + Math.max(1, top), top > L.hMain - 6 ? GOLD_BLOCK : SANDSTONE];
      return null;
    } },
  { g: 448, fn: babelCenter, stamp: (c, wx, wz) => {
      const L = babelLayout(c.x, c.z, c.h);
      const m = Math.max(Math.abs(wx - c.x), Math.abs(wz - c.z));
      let top = -1, mat = STONE_BRICKS;
      if (m <= L.hw0) { // 阶梯平台（与 stamp 同公式）
        const solids = Math.min(L.layers, Math.floor((L.hw0 - m) / L.step) + 1);
        top = c.h + 1 + solids * L.lh - 1;
      }
      const d = Math.hypot(wx - c.x, wz - c.z);
      if (d < L.coreR) { top = L.coreTop; mat = LAPIS_BLOCK; } // 塔芯直插云顶
      return top > 0 ? [top, mat] : null;
    } },
  { g: 384, fn: gardensCenter, stamp: (c, wx, wz) => {
      const L = gardensLayout(c.x, c.z, c.h);
      const nx = Math.abs(wx - c.x) / (L.rx0 + 2), nz = Math.abs(wz - c.z) / (L.rz0 + 2);
      const norm = Math.max(nx, nz);
      if (norm >= 1) return null;
      const top = c.h + 1 + Math.ceil((1 - norm) * L.layers * L.th) + 7; // 台体收分 + 柱廊高
      return [top, norm > 0.92 ? QUARTZ : STONE_BRICKS];
    } },
  { g: 288, fn: obeliskCenter, stamp: (c, wx, wz) => {
      const L = obeliskLayout(c.x, c.z);
      let best = -1, mat = QUARTZ;
      for (let k = 0; k < L.pairs; k++) { // 七对方尖碑（锥顶收分略过，远景柱状即可）
        for (const side of [-12, 12]) {
          const sp = obeliskSpec(c.x, c.z + side, k);
          if (Math.abs(wx - sp.x) <= 1.5 && Math.abs(wz - sp.z) <= 1.5)
            best = Math.max(best, c.h + sp.hgt);
        }
      }
      const dz = Math.abs(wz - c.z);
      for (const px of [c.x + L.pyl, c.x - L.pyl]) { // 双端塔门
        if (Math.abs(wx - px) <= 4 && dz <= 18 && best < c.h + L.pylH) { best = c.h + L.pylH; mat = LAPIS_BLOCK; }
      }
      if (Math.abs(wx - (c.x + 74)) <= 2.5 && dz <= 2.5 && best < c.h + L.shrineH) best = c.h + L.shrineH; // 尽头圣碑
      return best > 0 ? [best, mat] : null;
    } },
  // R22 古典时代巨构
  { g: 384, fn: parthenonCenter, stamp: (c, wx, wz) => {
      const L = parthenonLayout(c.x, c.z);
      const adx = Math.abs(wx - c.x), adz = Math.abs(wz - c.z);
      if (adx > L.hw || adz > L.hd) return null;
      const top = c.h + 7 + L.colH + 3 + (adx > L.hw - 10 ? Math.max(0, L.pedH * (1 - adx / (L.hw + 1))) : 0);
      return [top, adx > L.hw - 10 ? QUARTZ : STONE_BRICKS]; // 端部山花略亮
    } },
  { g: 448, fn: pantheonCenter, stamp: (c, wx, wz) => {
      const L = pantheonLayout(c.x, c.z);
      const dx = wx - c.x, dz = wz - c.z, d = Math.hypot(dx, dz);
      if (d <= L.domeR) { // 穹顶半球剪影
        const dy = Math.sqrt(Math.max(0, L.domeR * L.domeR - d * d));
        return [c.h + L.wallH + dy, dy > L.domeR - 10 ? BRICKS : QUARTZ];
      }
      if (d <= L.wallR) return [c.h + L.wallH, QUARTZ];
      if (dx < -L.wallR && dx >= -L.wallR - 26 && Math.abs(dz) <= L.wallR - 4) // 门廊 + 端山花
        return [c.h + L.portH + 4 + (dx >= -L.wallR - 8 ? (1 - Math.abs(dz) / (L.wallR - 4)) * 14 : 0), STONE_BRICKS];
      return null;
    } },
  { g: 448, fn: colosseumCenter, stamp: (c, wx, wz) => {
      const L = colosseumLayout(c.x, c.z);
      const norm = Math.hypot((wx - c.x) / L.a, (wz - c.z) / L.b);
      if (norm > 1.06 || norm <= 0.45) return null; // 场地内部与外部不剪影（凹陷/地形）
      const top = norm > 0.92 ? c.h + L.hgt : c.h + 4 + Math.floor((norm - 0.45) / 0.47 * 14) * 3 + 1;
      return [top, norm > 0.92 ? SANDSTONE : STONE_BRICKS];
    } },
  { g: 320, fn: aqueductCenter, stamp: (c, wx, wz) => {
      const L = aqueductLayout(c.x, c.z, c.h);
      const half = L.len / 2;
      if (Math.abs(wx - c.x) > half || Math.abs(wz - c.z) > 5) return null;
      return [L.topY, QUARTZ]; // 恒定水槽顶剪影（连续桥带）
    } },
  { g: 512, fn: heliosCenter, stamp: (c, wx, wz) => {
      const L = heliosLayout(c.x, c.z, c.h);
      const adx = Math.abs(wx - c.x), adz = Math.abs(wz - c.z);
      if (adx <= 20 && adz <= 20) return [c.h + 4, QUARTZ]; // 大理石基座
      if (adx <= 14 && adz <= 10) return [c.h + L.total, COPPER_BLOCK]; // 巨像主体（臂炬远景并入）
      return null;
    } },
  // R23 中世纪巨构
  { g: 400, fn: cathedralCenter, stamp: (c, wx, wz) => {
      const L = cathedralLayout(c.x, c.z);
      const dx = wx - c.x, dz = wz - c.z, adx = Math.abs(dx), adz = Math.abs(dz);
      const hw = L.naveW >> 1, hd = L.naveD >> 1;
      let top = -1;
      if (adx <= hw + 3 && adz <= hd + 3) top = c.h + L.wallH + hw * 0.9 - adx * 0.9; // 两坡屋顶
      for (const tx of [-(hw + 10), hw + 10]) { // 双塔尖
        if (Math.abs(wx - (c.x + tx)) <= 8 && Math.abs(wz - (c.z - hd - 8)) <= 8)
          top = Math.max(top, c.h + L.towerH + (L.spireH * (1 - Math.max(Math.abs(wx - (c.x + tx)), Math.abs(wz - (c.z - hd - 8))) / 6 / 6)));
      }
      if (adx <= 6 && adz <= 6) top = Math.max(top, c.h + L.wallH + 6 + L.mastH * (1 - Math.max(adx, adz) / 6)); // 主尖塔
      return top > 0 ? [top, STONE_BRICKS] : null;
    } },
  { g: 448, fn: wallCenter, stamp: (c, wx, wz) => {
      const L = wallLayout(c.x, c.z);
      const half = L.len / 2;
      if (Math.abs(wx - c.x) > half) return null;
      const t = (wx - c.x) / half;
      const wzLine = c.z + Math.round(Math.sin(t * Math.PI * 1.7) * 40 * Math.cos(t * Math.PI * 0.5 + 0.2)); // 与 stamp 同式
      const dz = Math.abs(wz - wzLine);
      const rel = wx - c.x;
      const isTower = Math.abs(rel % L.towerGap) <= 7 || Math.abs(rel % L.towerGap) > L.towerGap - 8;
      if (isTower) return dz <= 7 ? [c.h + 27, PLANKS] : null;
      return dz <= 4 ? [c.h + L.wallH + 1, dz <= 1 ? STONE_BRICKS : MOSS_COBBLE] : null;
    } },
  { g: 288, fn: windmillCenter, stamp: (c, wx, wz) => {
      const L = windmillLayout(c.x, c.z);
      let best = -1;
      for (let k = 0; k < L.count; k++) {
        const sp = windmillSpec(c.x, c.z, k);
        const d = Math.max(Math.abs(wx - sp.x), Math.abs(wz - sp.z));
        const gh = heightAt(sp.x, sp.z);
        if (d <= 5) best = Math.max(best, gh + sp.hgt);
      }
      return best > 0 ? [best, STONE_BRICKS] : null;
    } },
  // R24 近代工业巨构
  { g: 320, fn: lighthouseCenter, stamp: (c, wx, wz) => {
      const L = lighthouseLayout(c.x, c.z, c.h);
      const d = Math.hypot(wx - c.x, wz - c.z);
      if (d <= L.rBase) return [c.h + L.hgt * (1 - Math.max(0, d - L.rTop) / Math.max(1, L.rBase - L.rTop)), (d > L.rTop) ? COBBLE : GLOWSTONE];
      if (d <= L.rBase + 3) return [c.h + 5, STONE_BRICKS];
      return null;
    } },
  { g: 448, fn: factoryCenter, stamp: (c, wx, wz) => {
      const L = factoryLayout(c.x, c.z);
      const adx = Math.abs(wx - c.x), adz = Math.abs(wz - c.z);
      const hw = L.w >> 1, hd = L.d >> 1;
      let top = -1, mat = BRICKS;
      if (adx <= hw && adz <= hd) top = c.h + L.wallH + 8; // 锯齿顶近似高
      for (let k = 0; k < 5; k++) { // 烟囱阵
        const sx = c.x - hw + 8 + k * 18, sz = c.z + hd + 6;
        if (Math.abs(wx - sx) <= 5 && Math.abs(wz - sz) <= 5) { top = Math.max(top, c.h + L.stackH); mat = IRON_BLOCK; }
      }
      return top > 0 ? [top, mat] : null;
    } },
  { g: 448, fn: bridgeCenter, stamp: (c, wx, wz) => {
      const L = bridgeLayout(c.x, c.z, c.h);
      const half = L.span / 2;
      const rel = wx - c.x;
      if (Math.abs(rel) > half || Math.abs(wz - c.z) > 5) return null;
      const t = Math.abs(rel) / half;
      if (Math.abs(wz - c.z) <= 6 && Math.abs(Math.abs(rel) - half * 0.3) < 6) return [L.deckY + L.towerH, IRON_BLOCK]; // 主塔
      return [L.deckY, Math.abs(wz - c.z) >= 4 ? IRON_BLOCK : QUARTZ]; // 桥面横带
    } },
  { g: 448, fn: airshipCenter, stamp: (c, wx, wz) => {
      const L = airshipLayout(c.x, c.z, c.h);
      const dz = wz - (c.z + 24 + L.hangarW / 2);
      const adz = Math.abs(dz);
      const arch = Math.sqrt(Math.max(0, 1 - (adz / (L.hangarW / 2)) ** 2)) * (L.hangarH - 4);
      if (Math.abs(wx - c.x) <= L.hangarL / 2 && adz <= L.hangarW / 2) return [c.h + arch, adz > L.hangarW / 2 - 3 ? IRON_BLOCK : QUARTZ]; // 拱棚
      const d = Math.hypot(wx - c.x, wz - c.z);
      if (d <= 10) return [c.h + L.mastH, IRON_BLOCK]; // 锚塔
      return null;
    } },
  { g: 384, fn: mansionCenterDirect, stamp: mansionSilTop as (c: SilhouetteCenter, wx: number, wz: number) => HorizonStamp }, // R31 自然世界府邸剪影
  { g: 384, fn: altarCenterDirect, stamp: altarSilTop as (c: SilhouetteCenter, wx: number, wz: number) => HorizonStamp }, // R32 末地祭坛剪影（两世界通用）
  // R25 现代未来巨构
  { g: 448, fn: megatowerCenter, stamp: (c, wx, wz) => {
      const L = megatowerLayout(c.x, c.z, c.h);
      const d = Math.hypot(wx - c.x, wz - c.z);
      if (d <= L.mainR) return [c.h + L.mainH, QUARTZ]; // 主塔顶格
      for (const [ox, oz] of [[-34, -20], [36, -14], [-28, 32], [30, 34]]) {
        if (Math.hypot(wx - (c.x + ox), wz - (c.z + oz)) <= 10) return [c.h + L.satH, GLASS];
      }
      if (Math.abs(wx - c.x) <= 40 && Math.abs(wz - c.z) <= 30 && d > L.mainR + 2) return [c.h + 12, IRON_BLOCK]; // 裙楼
      return null;
    } },
  { g: 448, fn: elevatorCenter, stamp: (c, wx, wz) => {
      const L = elevatorLayout(c.x, c.z, c.h);
      const d = Math.hypot(wx - c.x, wz - c.z);
      if (Math.max(Math.abs(wx - c.x), Math.abs(wz - c.z)) <= 12) return [c.h + 16, QUARTZ]; // 锚座
      if (d <= L.ringR && (Math.abs(wz - c.z) <= 1 || Math.abs(wx - c.x) <= 1)) return [L.ringY, IRON_BLOCK]; // 辐条带（缆链剪影并入环高）
      if (Math.abs(d - L.ringR) < 3.5) return [L.ringY + 3, GLOWSTONE]; // 配重环
      return null;
    } },
];
// 悬浮巨构：按地平线采样单元重放真实轮廓。每个单元独立让位给真实网格，
// 避免以结构中心区块为开关造成整座巨构同时消失，也禁止巨大包围盒冒充圆形结构。
const HZ_FLOAT: HorizonFloatingStructure[] = [
  { g: 448, ext: 154, fn: titanCenter, sample: sampleTitanHorizon, outsideStream: true },
  { g: 512, ext: 202, fn: orbitalCenter, sample: (c, wx, wz, step) => { // R25 轨道巨环（倾斜浮空巨环）
      const L = orbitalLayout(c.x, c.z, c.h);
      const dx = wx - c.x, dz = wz - c.z;
      const d = Math.hypot(dx, dz);
      if (Math.abs(d - L.R) > L.tube / 2 + step * 0.5) return [];
      const ringY = L.y0 + dx * L.tilt;
      return [[ringY - L.tube / 2 - step * 0.2, ringY + L.tube / 2 + step * 0.2, IRON_BLOCK, QUARTZ]];
    } },
  { g: 512, ext: 64, fn: invertedCenter, sample: (c, wx, wz, step) => { // R25 倒悬深渊城（浮岩盘 + 倒锥塔群）
      const L = invertedLayout(c.x, c.z, c.h);
      const dx = wx - c.x, dz = wz - c.z;
      const d = Math.hypot(dx, dz);
      if (d > L.R + step * 0.5) return [];
      const segs: HorizonSegment[] = [];
      if (d <= L.R + step * 0.4) segs.push([L.y0 - Math.max(1, (L.R - d) * 0.4), L.y0 + 7, STONE, GRASS]); // 岩盘
      if (d <= 12 + step * 0.3) segs.push([L.y0 - 200, L.y0 - 6, OBSIDIAN, OBSIDIAN]); // 中央倒塔
      for (let k = 0; k < 4; k++) { // 四塔剪影（径向 15 格窗口）
        const ang = k * Math.PI / 2 + Math.PI / 4;
        const tx = c.x + Math.round(Math.cos(ang) * L.R * 0.5), tz = c.z + Math.round(Math.sin(ang) * L.R * 0.5);
        if (Math.abs(wx - tx) <= 15 + step * 0.3 && Math.abs(wz - tz) <= 15 + step * 0.3)
          segs.push([L.y0 - L.depths[k], L.y0 - 6, OBSIDIAN, GLASS]);
      }
      return segs;
    } },
  { g: 352, ext: 54, fn: skycastleCenter, sample: (c, wx, wz, step) => { // R23 浮空城堡：浮盘 + 主堡 + 四角塔
      const L = skycastleLayout(c.x, c.z, c.h);
      const dx = wx - c.x, dz = wz - c.z;
      const d = Math.hypot(dx, dz);
      if (d > L.R + step * 0.5) return [];
      const segs: HorizonSegment[] = [];
      if (d <= L.R + step * 0.4) segs.push([L.floatY - Math.max(1, (L.R - d) * 0.55), L.floatY + 8, STONE_BRICKS, GRASS]); // 浮盘+倒锥
      const adx = Math.abs(dx), adz = Math.abs(dz);
      if (adx <= 10 + step * 0.3 && adz <= 10 + step * 0.3) segs.push([L.floatY + 8, L.floatY + 8 + L.keepH, STONE_BRICKS, STONE_BRICKS]); // 主堡
      for (const [cx2, cz2] of [[-L.R + 8, -L.R + 8], [L.R - 8, -L.R + 8], [-L.R + 8, L.R - 8], [L.R - 8, L.R - 8]]) {
        if (Math.abs(wx - (c.x + cx2)) <= 5 + step * 0.3 && Math.abs(wz - (c.z + cz2)) <= 5 + step * 0.3)
          segs.push([L.floatY + 8, L.floatY + 63, STONE_BRICKS, STONE_BRICKS]); // 角塔
      }
      return segs;
    } },
  { g: 160, ext: 48, fn: skyCenter, sample: (c, wx, wz, step) => {
      const dx = wx - c.x, dz = wz - c.z;
      if (Math.abs(dx) > 32 + step / 2 || Math.abs(dz) > 32 + step / 2
        || Math.abs(dx) + Math.abs(dz) > 52 + step * 0.72) return [];
      const segs: HorizonSegment[] = [[c.iy - 1, c.iy + 0.5, QUARTZ, QUARTZ]];
      if (Math.abs(dx) <= step / 2 + 1 && Math.abs(dz) <= step / 2 + 1)
        segs.push([c.gy, c.iy, QUARTZ, QUARTZ]);
      return segs;
    } },
  { g: 448, ext: 400, fn: continentCenter, sample: (c, wx, wz, step) => {
      const dx = wx - c.x, dz = wz - c.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > (c.R + step * 0.55) * (c.R + step * 0.55)) return [];
      const edge = Math.min(1, d2 / (c.R * c.R));
      const depth = 4 + ((hash2(Math.round(wx), Math.round(wz), SEED ^ 0xc0a1) * 6) | 0) + edge * 34;
      return [[c.topY - depth, c.topY + 0.5, GRASS, STONE]];
    } },
  { g: 400, ext: 142, fn: ringCenter, sample: (c, wx, wz, step) => {
      const dx = wx - c.x, dz = wz - c.z;
      const half = step * 0.72;
      const d = Math.hypot(dx, dz);
      const segs: HorizonSegment[] = [];
      if (d + half >= 102 && d - half <= 110) segs.push([c.y - 0.5, c.y + 0.5, QUARTZ, QUARTZ]);
      const cardinal = (Math.abs(Math.abs(dx) - 102) <= half && Math.abs(dz) <= half)
        || (Math.abs(Math.abs(dz) - 102) <= half && Math.abs(dx) <= half);
      if (cardinal) segs.push([heightAt(Math.round(wx), Math.round(wz)), c.y, QUARTZ, QUARTZ]);
      return segs;
    } },
  { g: 192, ext: 184, fn: wonderCenter, sample: (c, wx, wz, step) => { // 悬浮奇观：圆盘、倒锥、主塔和支柱
      const sil = wonderSil(c);
      if (!sil.floaty) return [];
      const out: HorizonSegment[] = [];
      const dc = Math.hypot(wx - c.x, wz - c.z);
      if (dc <= 48 + step * 0.55) {
        const depth = Math.max(1, Math.min(14, Math.floor((48 - Math.min(48, dc)) / 3.4) + 1));
        out.push([sil.baseY - depth, sil.baseY + 0.5, sil.P, sil.P]);
      }
      for (const el of sil.els) {
        if (el.t === 'tower') {
          const d = Math.hypot(wx - el.x, wz - el.z);
          const r2 = el.r2 ?? 0, y0 = el.y0 ?? sil.baseY, hh = el.hh ?? 0;
          if (d <= r2 + step * 0.55) out.push([y0, taperTop(Math.max(0, d - step * 0.4), y0, hh, r2), el.mat, el.mat]);
        } else if (el.t === 'col') {
          if (Math.abs(wx - el.x) <= step * 0.55 && Math.abs(wz - el.z) <= step * 0.55)
            out.push([heightAt(el.x, el.z), sil.baseY, el.mat, el.mat]);
        }
      }
      return out;
    } },
];
function hzBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, topTile: number, sideTile: number, buf: HorizonBuffers) {
  const { pos, shade, skyl, blockl, uv, ind } = buf;
  const quads = [
    [x0, y1, z0, x1, y1, z0, x1, y1, z1, x0, y1, z1, 1.0],   // 顶
    [x1, y0, z0, x1, y0, z1, x1, y1, z1, x1, y1, z0, 0.6],
    [x0, y0, z1, x0, y0, z0, x0, y1, z0, x0, y1, z1, 0.6],
    [x1, y0, z1, x0, y0, z1, x0, y1, z1, x1, y1, z1, 0.8],
    [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, 0.8],
    [x0, y0, z1, x1, y0, z1, x1, y0, z0, x0, y0, z0, 0.5],   // 底
  ];
  for (const q of quads) {
    const [u0, v0, u1, v1] = tileUV(q[12] === 1.0 ? topTile : sideTile);
    const vi = pos.length / 3;
    for (let k = 0; k < 4; k++) { pos.push(q[k * 3], q[k * 3 + 1], q[k * 3 + 2]); shade.push(q[12] * (0.94 + hash2(q[0] | 0, q[2] | 0, SEED) * 0.06)); skyl.push(1); blockl.push(0); }
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
  }
}

function sampleHorizonSurface(originX: number, originZ: number, step: number, NP: number): HorizonSurface {
  const gh = new Float64Array(NP * NP);   // 最终高度（含剪影）
  const base = new Float64Array(NP * NP); // 纯地形高度
  const gt = new Uint8Array(NP * NP);     // 表面材质
  for (let iz = 0; iz < NP; iz++) for (let ix = 0; ix < NP; ix++) {
    const wx = originX + ix * step, wz = originZ + iz * step;
    const h = heightAt(wx, wz);
    const i = ix + iz * NP;
    base[i] = h; gh[i] = h;
    if (h < SEA + 1) gt[i] = SAND;
    else if (h >= 140) gt[i] = SNOW;
    else if (h >= 96) gt[i] = STONE;
    else {
      const b = biomeAt(wx, wz);
      gt[i] = b === 'snow' ? SNOW : b === 'swamp' ? GRASS_SWAMP : b === 'jungle' ? GRASS_JUNGLE : GRASS;
    }
  }
  // 巨构剪影（地面型）：与真实生成器同源定位，同步 220 格出生点保护区
  for (const st of HZ_STRUCTS) {
    const r0x = Math.floor((originX - 420) / st.g), r1x = Math.floor((originX + 256 + 420) / st.g);
    const r0z = Math.floor((originZ - 420) / st.g), r1z = Math.floor((originZ + 256 + 420) / st.g);
    for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
      const c = st.fn(rx, rz);
      if (!c || Math.hypot(c.x - SPAWN.x, c.z - SPAWN.z) <= 220) continue;
      for (let iz = 0; iz < NP; iz++) for (let ix = 0; ix < NP; ix++) {
        const r = st.stamp(c, originX + ix * step, originZ + iz * step);
        if (!r) continue;
        const i = ix + iz * NP;
        if (r[0] > gh[i]) { gh[i] = r[0]; gt[i] = r[1]; }
      }
    }
  }
  return { step, gh, base, gt };
}

function buildHorizonTile(t: HorizonGroup) {
  // 自适应步长：中远距离带（最显眼、真实网格尚未流送的 1.0–1.5×RD）用 8 格细采样，更远才降到 16 格。
  // 细采样带从 RD+4 扩到 RD+8：人眼视野抬到 80° 后中景占比更大，粗采样在这个距离上已经能看出棱角。
  const gd = Math.hypot(t.hx * HZ_CELL + HZ_CELL / 2 - player.pos.x / 16, t.hz * HZ_CELL + HZ_CELL / 2 - player.pos.z / 16);
  const step = (gd > nearRadius + 4 && gd < RD + 8) ? 8 : 16;
  const N = 256 / step;
  const originX = t.hx * HZ_CELL * 16, originZ = t.hz * HZ_CELL * 16;
  const NP = N + 1;
  if (t.surface?.step !== step) t.surface = sampleHorizonSurface(originX, originZ, step, NP);
  const { gh, base, gt } = t.surface;
  // 覆盖图：该采样列是否已由真实网格（近景网格 / 已建成的远景组）渲染。
  // 仅当真实网格确实存在时才让位，杜绝"数据已生成、网格未建"的交接空档（中间空白带）。
  const coverageStride = HZ_CELL + 1;
  const coverage = new Uint8Array(coverageStride * coverageStride);
  for (let z = 0; z <= HZ_CELL; z++) for (let x = 0; x <= HZ_CELL; x++) {
    coverage[x + z * coverageStride] = +deps.chunkHasRenderedCoverage(t.hx * HZ_CELL + x, t.hz * HZ_CELL + z);
  }
  const coverageAt = (ix: number, iz: number) => coverage[((ix * step) >> 4) + ((iz * step) >> 4) * coverageStride];
  // 邻居高度读取：瓦片边缘（ix/iz = N-1）的右/下邻列越出 gh 数组边界。
  // 越界列按「高于本列」处理 → 水面条件不成立、侧壁不生成，避免 undefined 比较带来的误判与幻影墙。
  const hAt = (ix: number, iz: number): number =>
    (ix >= 0 && ix < NP && iz >= 0 && iz < NP) ? gh[ix + iz * NP] : Infinity;
  const pos: number[] = [], shade: number[] = [], skyl: number[] = [], blockl: number[] = [], uv: number[] = [], ind: number[] = [];
  const wpos: number[] = [], wshade: number[] = [], wskyl: number[] = [], wblockl: number[] = [], wuv: number[] = [], wind: number[] = [];
  const buf = { pos, shade, skyl, blockl, uv, ind };
  const proxyChunks = new Set<string>();
  for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) {
    const i = ix + iz * NP;
    const top = gh[i], t2 = gt[i];
    const wx = originX + ix * step, wz = originZ + iz * step;
    const lxg = wx - originX, lzg = wz - originZ;
    if (!coverageAt(ix, iz)) {
      // 水面（未被剪影抬升的纯地形水域）：比真实水面低 0.375，真实网格覆盖后不闪面
      if (top < SEA && top === base[i] && hAt(ix + 1, iz) < SEA && hAt(ix, iz + 1) < SEA && hAt(ix + 1, iz + 1) < SEA) {
        const [u0, v0, u1, v1] = tileUV(8);
        const vi = wpos.length / 3;
        wpos.push(lxg, SEA + 0.5, lzg, lxg + step, SEA + 0.5, lzg, lxg + step, SEA + 0.5, lzg + step, lxg, SEA + 0.5, lzg + step);
        for (let k = 0; k < 4; k++) { wshade.push(1); wskyl.push(1); wblockl.push(0); }
        wuv.push(u0, v0, u1, v0, u1, v1, u0, v1);
        wind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
        continue;
      }
      const B = BLOCKS[t2] || BLOCKS[GRASS];
      const jit = 0.94 + hash2(wx * 3, wz * 7, SEED) * 0.06;
      const [u0, v0, u1, v1] = tileUV(B.tiles[2]);
      const vi = pos.length / 3;
      pos.push(lxg, top + 0.5, lzg, lxg + step, top + 0.5, lzg, lxg + step, top + 0.5, lzg + step, lxg, top + 0.5, lzg + step);
      for (let k = 0; k < 4; k++) { shade.push(jit); skyl.push(1); blockl.push(0); }
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
    }
    // 侧壁：纯解析采样两侧高度一致，可跨全高差（山崖 / 巨构立面完整呈现）。
    // 只要本列或邻列任一侧仍由地平线层渲染就画墙——真实网格接管一侧时接缝依然闭合。
    for (const [dx, dz] of HORIZON_EDGES) {
      const nix = ix + dx, niz = iz + dz;
      const nTop = hAt(nix, niz);
      if (nTop === top) continue;
      if (coverageAt(ix, iz) && coverageAt(nix, niz)) continue; // 两列都是真实网格：边界由真实网格负责
      const neighborHigher = nTop > top;
      const B = BLOCKS[neighborHigher ? gt[nix + niz * NP] : t2] || BLOCKS[GRASS];
      const jit = 0.94 + hash2(wx * 3, wz * 7, SEED) * 0.06;
      const [su0, sv0, su1, sv1] = tileUV(B.tiles[0]);
      const vi2 = pos.length / 3;
      const yLo = Math.min(nTop, top) + 0.5, yHi = Math.max(nTop, top) + 0.5;
      if (dx === 1) {
        pos.push(lxg + step, yLo, lzg, lxg + step, yLo, lzg + step, lxg + step, yHi, lzg + step, lxg + step, yHi, lzg);
      } else {
        pos.push(lxg + step, yLo, lzg + step, lxg, yLo, lzg + step, lxg, yHi, lzg + step, lxg + step, yHi, lzg + step);
      }
      for (let k = 0; k < 4; k++) { shade.push(0.72 * jit); skyl.push(1); blockl.push(0); }
      uv.push(su0, sv0, su1, sv0, su1, sv1, su0, sv1);
      if (neighborHigher) ind.push(vi2, vi2 + 2, vi2 + 1, vi2, vi2 + 3, vi2 + 2);
      else ind.push(vi2, vi2 + 1, vi2 + 2, vi2, vi2 + 2, vi2 + 3);
    }
  }
  // 悬浮巨构远景壳：逐采样单元裁切。一个真实区块就绪时只接管自己的 16×16 区域，
  // 不再以中心区块为开关，也不会让不可碰撞的远景壳覆盖玩家附近的真实网格。
  // 玩家区块坐标在整次瓦片构建内不变，提到采样循环外，避免每个采样格重复取整。
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  for (const ft of HZ_FLOAT) {
    const r0x = Math.floor((originX - ft.ext) / ft.g), r1x = Math.floor((originX + 256 + ft.ext) / ft.g);
    const r0z = Math.floor((originZ - ft.ext) / ft.g), r1z = Math.floor((originZ + 256 + ft.ext) / ft.g);
    for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
      const c = ft.fn(rx, rz);
      if (!c || Math.hypot(c.x - SPAWN.x, c.z - SPAWN.z) <= 220) continue;
      // 整座锻炉进入区块流送范围后，由真实区块与远景组接管。
      // 避免解析模型的整面铜墙在邻列遮住已经出现的检修架和齿轮。
      if (ft.outsideStream && Math.hypot(c.x - player.pos.x, c.z - player.pos.z) <= (RD + 4) * 16 + ft.ext) continue;
      for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) {
        const x = originX + ix * step, z = originZ + iz * step;
        const ccx = x >> 4, ccz = z >> 4;
        // coreRadius 内的区块由同步优先队列保证真实网格完整；这里绝不允许无碰撞替身进入。
        if (Math.max(Math.abs(ccx - pcx), Math.abs(ccz - pcz)) <= coreRadius || coverageAt(ix, iz)) continue;
        const segs = ft.sample(c, x + step / 2, z + step / 2, step);
        for (const s of segs) {
          if (s[1] <= s[0]) continue;
          proxyChunks.add((x >> 4) + ',' + (z >> 4));
          hzBox(x - originX, s[0], z - originZ, x + step - originX, s[1], z + step - originZ, s[2], s[3], buf);
        }
      }
    }
  }
  // 重建时复用已有 Mesh（只换 geometry）：WebGPURenderer 的 RenderObject 按 Object3D 缓存，
  // 每次新建 Mesh 都会在 LightsNode 上多留一条记录，长时间飞行会线性吃内存。
  function mkHz(existing: THREE.Mesh | null, p: number[], sh_: number[], sl_: number[], bl_: number[], u_: number[], i_: number[], mat: THREE.Material, order: number) {
    if (!i_.length) { if (existing) recycleTerrainMesh(existing); return null; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('shade', new THREE.Float32BufferAttribute(sh_, 1));
    geo.setAttribute('skyl', new THREE.Float32BufferAttribute(sl_, 1));
    geo.setAttribute('blockl', new THREE.Float32BufferAttribute(bl_, 1));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(u_, 2));
    geo.setIndex(i_);
    geo.computeBoundingSphere();
    if (existing) {
      const old = existing.geometry as THREE.BufferGeometry;
      existing.geometry = geo;
      existing.position.set(originX, 0, originZ);
      existing.renderOrder = order;
      existing.updateMatrix();
      old.dispose();
      return existing;
    }
    const m = acquireTerrainMesh(geo, mat, order);
    m.position.set(originX, 0, originZ);
    m.matrixAutoUpdate = false; m.updateMatrix();
    return m;
  }
  const oldMesh = t.mesh, oldWater = t.wmesh;
  hzPerf.verts += pos.length / 3 + wpos.length / 3;
  t.mesh = mkHz(oldMesh, pos, shade, skyl, blockl, uv, ind, matHorizon, 0);
  t.wmesh = mkHz(oldWater, wpos, wshade, wskyl, wblockl, wuv, wind, matWaterDirect, 1);
  t.proxyChunks = proxyChunks;
  t.focusCx = Math.floor(player.pos.x / 16);
  t.focusCz = Math.floor(player.pos.z / 16);
  if (t.mesh) deps.registerCullMesh(t.mesh, originX + 128, originZ + 128);
  if (t.wmesh) deps.registerCullMesh(t.wmesh, originX + 128, originZ + 128);
}
/* want 集合只随「玩家所在区块 / 视距」变化（约每走 16 格一次）。
   之前每帧重建 ~700 个字符串键 + Set，是稳定的分配垃圾来源；
   现在键不变时复用平行数组（键 / hx / hz），逐帧循环只做已有键的 Map 读取。 */
const wantKeys: string[] = [], wantHx: number[] = [], wantHz: number[] = [];
let wantSet: Set<string> | null = null;
let wantKeyCache = '';
/* 待重建瓦片队列：模块级复用数组 + 四元组对象池。
 * 原实现每帧 `const todo = []`，并对每个待建/待重瓦片 `todo.push([d, hx, hz, ex])`：
 * 首次铺满视距时 ~700 个四元组同时分配，是渲染侧最稳定的每帧分配源。 */
const _todo: Array<[number, number, number, HorizonGroup | null]> = [];
const _todoPool: Array<[number, number, number, HorizonGroup | null]> = [];
function pushTodo(d: number, hx: number, hz: number, ex: HorizonGroup | null) {
  const t = _todoPool.pop() ?? [0, 0, 0, null];
  t[0] = d; t[1] = hx; t[2] = hz; t[3] = ex;
  _todo.push(t);
}
function recycleTodo() {
  for (let i = 0; i < _todo.length; i++) _todoPool.push(_todo[i]!);
  _todo.length = 0;
}
function rebuildHorizonTiles(budgetMs = 7) {
  const hr = horizonDistanceChunks();
  const pcx = player.pos.x / 16, pcz = player.pos.z / 16;
  const pcxI = Math.floor(pcx), pczI = Math.floor(pcz);
  const wantKey = pcxI + ',' + pczI + ',' + RD;
  const wantChanged = wantKey !== wantKeyCache;
  if (wantChanged) {
    wantKeyCache = wantKey;
    wantKeys.length = 0; wantHx.length = 0; wantHz.length = 0;
    const hx0 = Math.floor((pcx - hr) / HZ_CELL), hx1 = Math.floor((pcx + hr) / HZ_CELL);
    const hz0 = Math.floor((pcz - hr) / HZ_CELL), hz1 = Math.floor((pcz + hr) / HZ_CELL);
    for (let hz = hz0; hz <= hz1; hz++) for (let hx = hx0; hx <= hx1; hx++) {
      const d = Math.hypot(hx * HZ_CELL + HZ_CELL / 2 - pcx, hz * HZ_CELL + HZ_CELL / 2 - pcz);
      if (d > hr + HZ_CELL / 2) continue;
      wantKeys.push(hx + ',' + hz); wantHx.push(hx); wantHz.push(hz);
    }
    wantSet = new Set(wantKeys);
  }
  const todo = _todo; // [距离, hx, hz, 已建瓦片或 null]；模块级复用，见上方对象池
  todo.length = 0;
  const nowH = performance.now();
  /* 已有瓦片的脏标记去抖：近景网格每建成一块都会标脏其 16×16 区块瓦片，流送高峰
   * 同一瓦片会被反复整块重建（解析高度 + 结构剪影采样）。旧瓦片在重建前始终可见，
   * 延迟 250ms 合并多次标脏即可，新瓦片仍然立即构建。
   * 例外（urgent）：公开 markDirtyForChunk / markDirtyForRegion 表示真实网格覆盖面变化
   * （结构变化），必须立即重建；玩家跨区块导致的内部 focus 标脏仍走去抖。 */
  const HZ_DIRTY_DEBOUNCE_MS = 250;
  for (let i = 0; i < wantKeys.length; i++) {
    const k = wantKeys[i], hx = wantHx[i], hz = wantHz[i];
    const d = Math.hypot(hx * HZ_CELL + HZ_CELL / 2 - pcx, hz * HZ_CELL + HZ_CELL / 2 - pcz);
    const ex = hzGroups.get(k);
    // 玩家跨区块移动后，核心范围内的旧替身遮罩必须重算；只标记与 9×9 核心相交的瓦片。
    if (ex && (ex.focusCx !== pcxI || ex.focusCz !== pczI)) {
      const minCx = hx * HZ_CELL, minCz = hz * HZ_CELL;
      const maxCx = minCx + HZ_CELL - 1, maxCz = minCz + HZ_CELL - 1;
      if (maxCx >= pcxI - coreRadius && minCx <= pcxI + coreRadius
        && maxCz >= pczI - coreRadius && minCz <= pczI + coreRadius) {
        if (!ex.dirty) ex.dirtyAt = nowH;
        ex.dirty = true;
      }
    }
    if (!ex) { pushTodo(d, hx, hz, null); continue; }
    /* 近景列长出真网格 → urgent，必须立即剔除该列的代理几何：留着就等于同一列同时画
     * 「地平线代理 + 近景真网格」，两层高度不同会互相穿插闪烁。
     * 曾试过给 urgent 加 150ms 合并间隔（瓦片重建 70 → 32 次/秒），代价正是上述重叠，
     * 且 test/contracts/lod_urgent.ts 要求 urgent 绕过去抖，故保留原语义。 */
    if (ex.dirty && (ex.urgent || nowH - (ex.dirtyAt ?? 0) >= HZ_DIRTY_DEBOUNCE_MS)) pushTodo(d, hx, hz, ex);
  }
  if (wantChanged && wantSet) {
    for (const [k, t] of hzGroups) { // 移出范围的瓦片释放
      if (wantSet.has(k)) continue;
      if (t.mesh) { recycleTerrainMesh(t.mesh); t.mesh = null; }
      if (t.wmesh) { recycleTerrainMesh(t.wmesh); t.wmesh = null; }
      hzGroups.delete(k);
    }
  }
  if (!todo.length) return;
  todo.sort((a, b) => a[0] - b[0]); // 纯距离优先：玩家身边的脏瓦片必须立即重建（新瓦片在远处，晚几帧无碍）
  const t0 = performance.now();
  let nNew = 0, nDirty = 0;
  for (const [, hx, hz, ex] of todo) { // 新瓦片 ≤4/帧；脏瓦片（剔除已覆盖列）≤3/帧；总预算封顶
    if (ex ? nDirty >= 3 : nNew >= 4) continue;
    if (performance.now() - t0 > budgetMs) break;
    const t = ex || { hx, hz, mesh: null, wmesh: null };
    hzPerf.builds++;
    buildHorizonTile(t);
    t.dirty = false; t.dirtyAt = undefined; t.urgent = false;
    hzGroups.set(hx + ',' + hz, t);
    if (ex) nDirty++; else nNew++;
  }
  recycleTodo();
}



  function markDirtyForChunk(cx: number, cz: number) {
    const t = hzGroups.get((cx >> 4) + ',' + (cz >> 4));
    if (t) { if (!t.dirty) { t.dirty = true; t.dirtyAt = performance.now(); } t.urgent = true; }
  }

  function markDirtyForRegion(minCx: number, maxCx: number, minCz: number, maxCz: number) {
    const hx0 = Math.floor(minCx / HZ_CELL), hx1 = Math.floor(maxCx / HZ_CELL);
    const hz0 = Math.floor(minCz / HZ_CELL), hz1 = Math.floor(maxCz / HZ_CELL);
    const nowM = performance.now();
    for (let hz = hz0; hz <= hz1; hz++) for (let hx = hx0; hx <= hx1; hx++) {
      const t = hzGroups.get(hx + ',' + hz);
      if (t) { if (!t.dirty) { t.dirty = true; t.dirtyAt = nowM; } t.urgent = true; }
    }
  }

  function terrainCoverageState(cx: number, cz: number): HorizonCoverageState {
    const base = deps.getTerrainCoverage(cx, cz);
    const h = hzGroups.get((cx >> 4) + ',' + (cz >> 4));
    return { ...base, horizon: !!(h && (h.mesh || h.wmesh)) };
  }

  function horizonProxyState(radius = coreRadius) {
    const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
    let total = 0, near = 0, overlaps = 0, overlapsNear = 0;
    const seen = new Set<string>();
    for (const h of hzGroups.values()) for (const key of h.proxyChunks || []) {
      if (seen.has(key)) continue;
      seen.add(key); total++;
      const [cx, cz] = key.split(',').map(Number);
      const isNear = Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) <= radius;
      if (isNear) near++;
      if (deps.chunkHasRenderedCoverage(cx, cz)) { overlaps++; if (isNear) overlapsNear++; }
    }
    return { total, near, overlaps, overlapsNear };
  }

  return { rebuild: rebuildHorizonTiles, markDirtyForChunk, markDirtyForRegion, terrainCoverageState, horizonProxyState };
}
