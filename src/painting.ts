/* 我的世界 — 网页版
 * 画（Painting，官方 Painting）：贴在方块垂直面上的平面装饰实体。
 *
 * 与展示框（frames.ts）的区别：画不占方块，而是覆盖官方 9 种画布尺寸
 * （1×1 / 1×2 / 2×1 / 2×2 / 3×3 / 3×4 / 4×2 / 4×3 / 4×4）的墙面区域，
 * 因此没有方块 ID，也没有碰撞（官方画可穿过）。世界数据保持空气，画由独立网格渲染，
 * 数据随存档 `paintings` 字段（ver 3 可选）持久化。
 *
 * 官方放置规则（minecraft.wiki/w/Painting「Placement」）：
 *   「a painting checks for the amount of space it has around its center point.
 *     It then chooses a random canvas of the maximum size allowed in the available space.」
 *   → 本实现：先量出点击格四周的可用空间（宽/高各 ≤4），取能放下的最大官方画布，
 *     同尺寸内随机选一幅图案；偶数尺寸以点击格为中心做上下/左右镜像候选。
 *   「A painting cannot cover an empty gap in a wall. When one of the supporting blocks is
 *     removed, the painting breaks after 20 game ticks (1 second), if no supporting blocks
 *     are replaced during that interval.」
 *   → 背面支撑缺失进入 1 秒宽限（期间补回即取消）；正面被方块占据则立即顶掉。
 *
 * 渲染：每种图案一张 16 px/格的程序化贴图（10 张，模块级建一次），各尺寸的 PlaneGeometry
 * 共享缓存；Mesh 走池化（与 frames/mesh_pool 同型）——反复放置/破坏不会新增 3D 对象，
 * 避免 three 的 RenderObject 缓存线性泄漏（见 MEMORY「渲染对象生命周期」）。
 */
import * as THREE from 'three';
import { AIR, IT_PAINTING } from './blocks';
import { H } from './config';
import { getBlock } from './world';
import { scene } from './render';
import { isSolid, player } from './player';
import { spawnDrop } from './fx';
import { markSaveDirty } from './savedata';
import { sndPaintingBreak } from './audio';
import {
  PAINTING_FACINGS, PAINTING_MAX_SPAN, PAINTING_MOTIF_COUNT, PAINTING_MOTIF_SIZE, PAINTING_SIZES,
  paintingAnchors, paintingBox, paintingCells, paintingFacingOf, paintingMaxSizes, paintingWallCells, rayPainting,
} from './rules/painting_rules';
import type { PaintingSpace } from './rules/painting_rules';

export interface Painting {
  x: number; y: number; z: number;   // 占据体积最小角
  f: number;                        // 0:+X 1:-X 2:+Z 3:-Z
  w: number; h: number;             // 宽度（沿 h 轴）与高度（格）
  motif: number;                    // 图案索引 0..PAINTING_MOTIF_COUNT-1
}

export const paintings: Painting[] = [];

/* ============================================================
   程序化图案（16 px/格，最近邻放大保持像素风）
============================================================ */
const MOTIF_PALETTE = ['#2b2b33', '#f2ead8', '#c94b3b', '#3b6ea5', '#e8c14a', '#6a8f4a', '#8ec5e8', '#1a2340'];

function motifCanvas(motif: number): HTMLCanvasElement {
  const size = PAINTING_MOTIF_SIZE[motif] ?? { w: 1, h: 1 };
  const W = size.w * 16, Hh = size.h * 16;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = Hh;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas context unavailable for painting motif');
  g.imageSmoothingEnabled = false;
  const rect = (x: number, y: number, w: number, h: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  if (motif === 0) {
    // 落日：天空渐变 + 太阳 + 云带 + 远山 + 水面反光
    for (let y = 0; y < 20; y++) {
      const t = y / 19;
      const r = Math.round(242 + (255 - 242) * t), gg = Math.round(150 + (224 - 150) * t), b = Math.round(84 + (160 - 84) * t);
      rect(0, y, W, 1, `rgb(${r},${gg},${b})`);
    }
    rect(8, 15, 6, 1, '#fff4cc'); rect(7, 16, 8, 1, '#fff4cc'); rect(8, 17, 6, 1, '#fff4cc');
    rect(3, 8, 9, 1, '#ffd9a8'); rect(20, 11, 8, 1, '#ffd9a8'); rect(13, 5, 7, 1, '#ffe7bf');
    // 远山（两层）
    for (let x = 0; x < W; x++) {
      const h1 = 6 + Math.round(3 * Math.sin(x * 0.33) + 2 * Math.sin(x * 0.11));
      rect(x, 26 - h1, 1, h1, '#7a5a6a');
      const h2 = 4 + Math.round(2 * Math.sin(x * 0.51 + 2));
      rect(x, 26 - h2, 1, h2, '#4a3a52');
    }
    rect(0, 26, W, 6, '#2f2a44');
    for (let i = 0; i < 9; i++) rect(2 + i * 3, 27 + (i % 3), 2, 1, '#c98a6a');
  } else if (motif === 1) {
    // 几何抽象（蒙德里安风）：黑网格 + 三原色块
    rect(0, 0, W, Hh, MOTIF_PALETTE[1]);
    const blocks: Array<[number, number, number, number, string]> = [
      [1, 1, 13, 13, MOTIF_PALETTE[2]], [16, 1, 15, 8, MOTIF_PALETTE[1]],
      [16, 11, 15, 20, MOTIF_PALETTE[3]], [1, 16, 13, 6, MOTIF_PALETTE[4]],
      [1, 24, 13, 7, MOTIF_PALETTE[1]], [16, 24, 15, 7, MOTIF_PALETTE[1]],
    ];
    for (const [x, y, w, h, c] of blocks) rect(x, y, w, h, c);
    for (let x = 0; x < W; x += 15) rect(x, 0, 1, Hh, MOTIF_PALETTE[0]);
    for (let y = 0; y < Hh; y += 9) rect(0, y, W, 1, MOTIF_PALETTE[0]);
    rect(0, 0, W, 1, MOTIF_PALETTE[0]); rect(0, Hh - 1, W, 1, MOTIF_PALETTE[0]);
    rect(0, 0, 1, Hh, MOTIF_PALETTE[0]); rect(W - 1, 0, 1, Hh, MOTIF_PALETTE[0]);
  } else if (motif === 2) {
    // 宽幅风景：天空 + 云 + 双层山 + 草地 + 小树
    rect(0, 0, W, 11, MOTIF_PALETTE[6]);
    rect(0, 0, W, 3, '#a8d6f0');
    rect(4, 3, 6, 1, '#ffffff'); rect(18, 5, 7, 1, '#ffffff'); rect(24, 2, 5, 1, '#ffffff');
    for (let x = 0; x < W; x++) {
      const h1 = 5 + Math.round(2 * Math.sin(x * 0.4));
      rect(x, 12 - h1, 1, h1, '#6f7f96');
      const h2 = 3 + Math.round(1.5 * Math.sin(x * 0.75 + 1));
      rect(x, 12 - h2, 1, h2, '#4d5c72');
    }
    rect(0, 12, W, 4, MOTIF_PALETTE[5]);
    rect(0, 15, W, 1, '#4d6a35');
    rect(6, 8, 1, 4, '#5a3f28'); rect(4, 6, 5, 3, '#3f6a34'); rect(5, 5, 3, 1, '#4d7a3f');
  } else if (motif === 3) {
    // 竖幅夜景：深色天空 + 月亮 + 星星 + 高树剪影
    rect(0, 0, W, Hh, MOTIF_PALETTE[7]);
    rect(0, 0, W, 10, '#232f52'); rect(0, 10, W, 8, '#1c2747');
    rect(10, 4, 4, 4, '#f2ecc8'); rect(9, 5, 6, 2, '#f2ecc8');
    for (const [x, y] of [[3, 3], [6, 8], [13, 12], [4, 15], [12, 20], [2, 24], [8, 27]]) rect(x, y, 1, 1, '#dfe6f5');
    rect(7, 18, 2, 14, '#2a1f1a');
    for (let y = 12; y < 22; y++) {
      const w = 1 + Math.round((y - 12) * 0.55);
      rect(8 - w, y, w * 2, 1, '#20301f');
    }
    rect(0, 30, W, 2, '#141a12');
  } else if (motif === 4) {
    // 小幅静物：桌面 + 花瓶 + 花
    rect(0, 0, W, Hh, '#d9c9a8');
    rect(0, 0, W, 3, '#c4b28f');
    rect(0, 12, W, 4, '#8a5a34');
    rect(0, 12, W, 1, '#a8703f');
    rect(6, 6, 4, 6, '#5f7f9a'); rect(7, 5, 2, 1, '#7a9ab5');
    rect(7, 2, 1, 4, '#3f6a34'); rect(4, 3, 3, 1, '#4d7a3f'); rect(9, 2, 2, 1, '#4d7a3f');
    rect(6, 3, 1, 1, '#c94b3b'); rect(10, 2, 1, 1, '#e8c14a');
  } else if (motif === 5) {
    // 3×3 森林湖泊：远山 + 树线 + 湖面倒影
    for (let y = 0; y < Hh * 0.45; y++) {
      const t = y / (Hh * 0.45);
      rect(0, y, W, 1, `rgb(${Math.round(168 - 40 * t)},${Math.round(214 - 20 * t)},${Math.round(240 - 10 * t)})`);
    }
    rect(Math.floor(W * 0.6), Math.floor(Hh * 0.1), 8, 8, '#fff4cc');
    for (let x = 0; x < W; x++) {
      const hgt = 8 + Math.round(5 * Math.sin(x * 0.28) + 3 * Math.sin(x * 0.11 + 1));
      rect(x, Hh * 0.45 - hgt, 1, hgt, '#5f7f96');
    }
    rect(0, Hh * 0.45, W, Hh * 0.55, '#4d7a3f');
    for (let i = 0; i < 7; i++) {
      const tx = 3 + i * (W - 6) / 6;
      rect(Math.floor(tx), Hh * 0.45 - 9, 2, 10, '#2f4a26');
      rect(Math.floor(tx) - 3, Hh * 0.45 - 7, 8, 6, '#3f6a34');
    }
    rect(0, Hh * 0.72, W, Hh * 0.28, '#3b6ea5');
    for (let i = 0; i < 5; i++) rect(2 + i * 9, Hh * 0.78 + (i % 3) * 3, 5, 1, '#8ec5e8');
  } else if (motif === 6) {
    // 3×4 灯塔海景（竖幅）：日出 + 海面 + 灯塔与光束
    for (let y = 0; y < Hh * 0.5; y++) {
      const t = y / (Hh * 0.5);
      rect(0, y, W, 1, `rgb(${Math.round(250 - 90 * t)},${Math.round(180 - 70 * t)},${Math.round(120 + 20 * t)})`);
    }
    rect(Math.floor(W * 0.62), Math.floor(Hh * 0.16), 9, 9, '#fff2c8');
    rect(0, Hh * 0.5, W, Hh * 0.5, '#2f5f86');
    for (let y = Math.floor(Hh * 0.5); y < Hh; y += 3) rect(0, y, W, 1, '#3f7aa8');
    const lx = Math.floor(W * 0.18);
    rect(lx, Math.floor(Hh * 0.18), 6, Math.floor(Hh * 0.32), '#e8e2d2');
    rect(lx, Math.floor(Hh * 0.3), 6, 3, '#c94b3b');
    rect(lx + 1, Math.floor(Hh * 0.12), 4, 5, '#f6d97a');
    rect(lx + 5, Math.floor(Hh * 0.13), Math.floor(W * 0.5), 2, '#f6d97a');
    rect(lx - 4, Math.floor(Hh * 0.12), Math.floor(W * 0.45), 2, '#f6d97a');
    rect(lx - 2, Math.floor(Hh * 0.5), 10, 3, '#3b3b46');
  } else if (motif === 7) {
    // 4×2 落日山景（宽幅）：双层山脊 + 湖面 + 飞鸟
    for (let y = 0; y < Hh; y++) {
      const t = y / Hh;
      rect(0, y, W, 1, `rgb(${Math.round(244 - 70 * t)},${Math.round(168 - 40 * t)},${Math.round(96 + 40 * t)})`);
    }
    rect(Math.floor(W * 0.42), Math.floor(Hh * 0.28), 12, 12, '#f4a04c');
    for (let x = 0; x < W; x++) {
      const h1 = 10 + Math.round(6 * Math.sin(x * 0.2) + 2 * Math.sin(x * 0.5));
      rect(x, Hh * 0.62 - h1, 1, h1, '#6b4a63');
      const h2 = 6 + Math.round(3 * Math.sin(x * 0.34 + 2));
      rect(x, Hh * 0.62 - h2, 1, h2, '#463049');
    }
    rect(0, Hh * 0.62, W, Hh * 0.38, '#3b6ea5');
    for (let i = 0; i < 8; i++) rect(3 + i * (W - 6) / 8, Hh * 0.7 + (i % 4) * 3, 6, 1, '#8ec5e8');
    rect(Math.floor(W * 0.14), Math.floor(Hh * 0.16), 3, 1, '#2b2b33');
    rect(Math.floor(W * 0.14) + 4, Math.floor(Hh * 0.14), 3, 1, '#2b2b33');
  } else if (motif === 8) {
    // 4×3 城堡剪影：黄昏 + 塔楼 + 亮灯的窗
    for (let y = 0; y < Hh; y++) {
      const t = y / Hh;
      rect(0, y, W, 1, `rgb(${Math.round(120 - 40 * t)},${Math.round(96 - 30 * t)},${Math.round(160 - 20 * t)})`);
    }
    rect(Math.floor(W * 0.78), Math.floor(Hh * 0.14), 8, 8, '#f2ead8');
    rect(0, Hh * 0.72, W, Hh * 0.28, '#1e2333');
    for (let i = 0; i < 5; i++) {
      const tx = Math.floor(W * (0.08 + i * 0.2));
      const tw = 8, th = Math.floor(Hh * (0.3 + (i % 3) * 0.12));
      rect(tx, Hh * 0.72 - th, tw, th, '#12141f');
      for (let k = 0; k < 3; k++) rect(tx + 2, Hh * 0.72 - th + 4 + k * 7, 2, 3, '#f6d97a');
      rect(tx - 1, Hh * 0.72 - th - 2, tw + 2, 2, '#12141f');
    }
    rect(Math.floor(W * 0.44), Math.floor(Hh * 0.5), 8, Math.floor(Hh * 0.22), '#12141f');
    rect(Math.floor(W * 0.46), Math.floor(Hh * 0.56), 4, 4, '#e8c14a');
  } else {
    // 4×4 夜战：星空 + 月 + 巨龙剪影 + 尖峰
    for (let y = 0; y < Hh; y++) {
      const t = y / Hh;
      rect(0, y, W, 1, `rgb(${Math.round(26 + 30 * t)},${Math.round(30 + 22 * t)},${Math.round(66 + 20 * t)})`);
    }
    for (let i = 0; i < 22; i++) rect((i * 13) % W, (i * 29) % Math.floor(Hh * 0.5), 1, 1, '#dfe6f5');
    rect(Math.floor(W * 0.74), Math.floor(Hh * 0.1), 10, 10, '#f2ecc8');
    rect(Math.floor(W * 0.74) + 2, Math.floor(Hh * 0.1) - 2, 6, 6, '#f2ecc8');
    for (let x = 0; x < W; x++) {
      const hgt = 12 + Math.round(9 * Math.sin(x * 0.14 + 1) + 4 * Math.sin(x * 0.42));
      rect(x, Hh * 0.78 - hgt, 1, hgt, '#161a2e');
    }
    // 龙身（贴地飞过尖峰）
    const dy = Math.floor(Hh * 0.44);
    rect(Math.floor(W * 0.12), dy, Math.floor(W * 0.6), 6, '#0f1224');
    rect(Math.floor(W * 0.12), dy - 6, 7, 7, '#0f1224');
    rect(Math.floor(W * 0.12) + 1, dy - 8, 2, 2, '#f6d97a');
    rect(Math.floor(W * 0.68), dy + 2, Math.floor(W * 0.2), 4, '#0f1224');
    for (let i = 0; i < 5; i++) rect(Math.floor(W * (0.2 + i * 0.1)), dy + 6, 3, 5, '#0f1224');
    rect(0, Hh * 0.78, W, Hh * 0.22, '#0b0e1c');
  }
  return cv;
}

const motifTexCache = new Map<number, THREE.CanvasTexture>();
function motifTexture(motif: number): THREE.CanvasTexture {
  let t = motifTexCache.get(motif);
  if (!t) {
    t = new THREE.CanvasTexture(motifCanvas(motif));
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.colorSpace = THREE.SRGBColorSpace;
    motifTexCache.set(motif, t);
  }
  return t;
}

const motifMatCache = new Map<number, THREE.MeshBasicMaterial>();
function motifMaterial(motif: number): THREE.MeshBasicMaterial {
  let m = motifMatCache.get(motif);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ map: motifTexture(motif) });
    motifMatCache.set(motif, m);
  }
  return m;
}

const geoCache = new Map<string, THREE.PlaneGeometry>();
function planeFor(w: number, h: number): THREE.PlaneGeometry {
  const k = w + 'x' + h;
  let g = geoCache.get(k);
  if (!g) { g = new THREE.PlaneGeometry(w, h); geoCache.set(k, g); }
  return g;
}

/* —— Mesh 池：每个画一个平面；移除时只回收 Mesh，几何/材质共享 —— */
interface PaintingMesh extends THREE.Mesh { __painting?: Painting }
const meshOf = new Map<Painting, PaintingMesh>();
const meshPool: PaintingMesh[] = [];
const MAX_POOL = 64;

function acquireMesh(p: Painting): PaintingMesh {
  const m = (meshPool.pop() ?? new THREE.Mesh(planeFor(p.w, p.h), motifMaterial(p.motif))) as PaintingMesh;
  m.geometry = planeFor(p.w, p.h);
  m.material = motifMaterial(p.motif);
  m.__painting = p;
  scene.add(m);
  meshOf.set(p, m);
  return m;
}

function releaseMesh(p: Painting) {
  const m = meshOf.get(p);
  if (!m) return;
  scene.remove(m);
  meshOf.delete(p);
  m.__painting = undefined;
  if (meshPool.length < MAX_POOL) meshPool.push(m);
}

/** 画中心（世界坐标），并沿法线外移 1/16 避免与墙面 z-fighting。 */
export function paintingCenter(p: Painting): { x: number; y: number; z: number } {
  const F = PAINTING_FACINGS[p.f];
  return {
    x: p.x + 0.5 + F.hx * (p.w - 1) / 2 + F.nx / 16,
    y: p.y + p.h / 2,
    z: p.z + 0.5 + F.hz * (p.w - 1) / 2 + F.nz / 16,
  };
}

function applyTransform(p: Painting) {
  const m = meshOf.get(p);
  if (!m) return;
  const c = paintingCenter(p);
  m.position.set(c.x, c.y, c.z);
  m.rotation.set(0, PAINTING_FACINGS[p.f].rotY, 0);
}

/* ============================================================
   放置 / 破坏
============================================================ */
/** 画占据的格是否全是空气（正面被方块占据 → 官方：画被顶掉）。 */
function frontFree(ax: number, ay: number, az: number, f: number, w: number, h: number): boolean {
  if (ay < 1 || ay + h > H) return false;
  for (const [x, y, z] of paintingCells(ax, ay, az, f, w, h)) {
    if (getBlock(x, y, z) !== AIR) return false;
  }
  return true;
}

/** 画背后的墙格是否全是实心方块（官方：画不能跨过墙上的空洞）。 */
function wallSolid(ax: number, ay: number, az: number, f: number, w: number, h: number): boolean {
  for (const [x, y, z] of paintingWallCells(ax, ay, az, f, w, h)) {
    if (!isSolid(getBlock(x, y, z))) return false;
  }
  return true;
}

/** 占用格 + 墙格全部合法（放得下）。 */
function fits(ax: number, ay: number, az: number, f: number, w: number, h: number): boolean {
  return frontFree(ax, ay, az, f, w, h) && wallSolid(ax, ay, az, f, w, h);
}

/** 画是否与既有画相交（官方：画不能与其它画或展示框相交；跨朝向按占格判）。 */
function overlaps(ax: number, ay: number, az: number, f: number, w: number, h: number): boolean {
  const mine = new Set(paintingCells(ax, ay, az, f, w, h).map(k => k[0] + ',' + k[1] + ',' + k[2]));
  for (const p of paintings) {
    for (const [x, y, z] of paintingCells(p.x, p.y, p.z, p.f, p.w, p.h)) {
      if (mine.has(x + ',' + y + ',' + z)) return true;
    }
  }
  return false;
}

/** 该格是否被某幅画占用（供展示框放置时排重用）。 */
export function paintingOccupies(x: number, y: number, z: number): boolean {
  for (const p of paintings) {
    for (const [px, py, pz] of paintingCells(p.x, p.y, p.z, p.f, p.w, p.h)) {
      if (px === x && py === y && pz === z) return true;
    }
  }
  return false;
}

/**
 * 以点击格为中心量出可用的墙面空间（官方：「画会检查它中心点周围的可用空间」）。
 * 沿宽度轴（h 轴）左右、竖直上下各量到连续可用格为止；
 * 「可用」= 正面是空气且背后是实心方块（官方：画不能跨墙洞）。
 */
function measureSpace(cx: number, cy: number, cz: number, f: number): PaintingSpace {
  const F = PAINTING_FACINGS[f];
  const usable = (x: number, y: number, z: number) =>
    getBlock(x, y, z) === AIR && isSolid(getBlock(x - F.nx, y, z - F.nz));
  let left = 0, right = 0, down = 0, up = 0;
  for (let k = 1; k <= PAINTING_MAX_SPAN; k++) {
    if (!usable(cx - F.hx * k, cy, cz - F.hz * k)) break;
    left++;
  }
  for (let k = 1; k <= PAINTING_MAX_SPAN; k++) {
    if (!usable(cx + F.hx * k, cy, cz + F.hz * k)) break;
    right++;
  }
  for (let k = 1; k <= PAINTING_MAX_SPAN; k++) {
    if (!usable(cx, cy - k, cz)) break;
    down++;
  }
  for (let k = 1; k <= PAINTING_MAX_SPAN; k++) {
    if (!usable(cx, cy + k, cz)) break;
    up++;
  }
  return { left, right, down, up };
}

/** 画作总数上限（与 savedata.validateSaveData 的 256 口径一致）。 */
export const PAINTING_MAX_COUNT = 256;

function addPainting(x: number, y: number, z: number, f: number, w: number, h: number, motif: number): Painting | null {
  // 放置侧闸门：超过上限则不再新增（否则序列化出的画数 >256 → 读档时整档被判损坏）。
  if (paintings.length >= PAINTING_MAX_COUNT) return null;
  const p: Painting = { x, y, z, f, w, h, motif };
  paintings.push(p);
  acquireMesh(p);
  applyTransform(p);
  markSaveDirty();
  return p;
}

/**
 * 右键墙面放置画（hit = 方块的射线命中）。
 * 官方流程：以点击格为中心量出可用空间 → 挑面积最大的官方画布（同面积并列时随机）
 *          → 同尺寸内随机一幅画作 → 偶数尺寸以点击格为中心做左右/上下镜像。
 * 返回是否放置成功（失败不消耗物品）。
 */
export function tryPlacePainting(hit: { x: number; y: number; z: number; fx: number; fy: number; fz: number } | null): boolean {
  if (!hit) return false;
  const f = paintingFacingOf(hit.fx, hit.fy, hit.fz);
  if (f === null) return false;
  const cx = hit.x + hit.fx, cy = hit.y + hit.fy, cz = hit.z + hit.fz;
  if (!frontFree(cx, cy, cz, f, 1, 1) || !wallSolid(cx, cy, cz, f, 1, 1)) return false;
  // 最大可放尺寸（同面积并列 → 随机，官方语义）
  const maxSizes = paintingMaxSizes(measureSpace(cx, cy, cz, f));
  const order = maxSizes.slice();
  for (let i = order.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    const t = order[i]; order[i] = order[j]; order[j] = t;
  }
  // 回退：墙面不规则导致最大尺寸放不下时，退到更小的官方尺寸
  for (const size of PAINTING_SIZES) if (!order.includes(size)) order.push(size);
  for (const size of order) {
    const motif = size.motifs[(Math.random() * size.motifs.length) | 0];
    for (const [ax, ay, az] of paintingAnchors(cx, cy, cz, f, size.w, size.h)) {
      if (!fits(ax, ay, az, f, size.w, size.h)) continue;
      if (overlaps(ax, ay, az, f, size.w, size.h)) continue;
      if (!addPainting(ax, ay, az, f, size.w, size.h, motif)) return false;
      return true;
    }
  }
  return false;
}

/** 移除画并掉落物品（官方画被破坏掉自身）。 */
export function breakPainting(p: Painting, drop = true): void {
  const i = paintings.indexOf(p);
  if (i < 0) return;
  paintings.splice(i, 1);
  releaseMesh(p);
  noSupportT.delete(p);
  if (drop) {
    const c = paintingCenter(p);
    spawnDrop(c.x, c.y, c.z, IT_PAINTING);
    sndPaintingBreak();
  }
  markSaveDirty();
}

/** 射线选取画（优先于方块：画贴在墙前，通常比方块更近）。 */
export function pickPainting(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxD: number): Painting | null {
  let best: Painting | null = null, bestT = maxD;
  for (const p of paintings) {
    const t = rayPainting(ox, oy, oz, dx, dy, dz, paintingBox(p), bestT);
    if (t !== null && t < bestT) { bestT = t; best = p; }
  }
  return best;
}

let checkT = 0;
/** 失去支撑的计时（秒）：官方 20 game ticks = 1 秒宽限，期间补回支撑即取消。 */
const noSupportT = new Map<Painting, number>();
const NO_SUPPORT_GRACE = 1.0;

/** 每帧推进：0.5s 一次校验支撑与占用格；远离玩家（>128 格）时跳过校验并隐藏网格。
 *  官方：失去支撑（墙被挖）后有 1 秒宽限，期间补回支撑则画保留；超过则画掉落。
 *  正面被方块占据 → 立即顶掉（官方：place a block on the front of it）。 */
export function updatePaintings(dt: number): void {
  checkT -= dt;
  if (checkT > 0) return;
  // 本次校验覆盖的真实时间窗（秒）。首次调用时 checkT 从 0 起算会得到 1.0，
  // 会凭空吃掉整整一秒的支撑宽限，因此夹到一个节拍上限。
  const elapsed = Math.min(0.5, 0.5 - checkT);
  checkT = 0.5;
  const px = player.pos.x, pz = player.pos.z;
  for (let i = paintings.length - 1; i >= 0; i--) {
    const p = paintings[i];
    const c = paintingCenter(p);
    const far = (c.x - px) ** 2 + (c.z - pz) ** 2 > 128 * 128;
    const m = meshOf.get(p);
    if (m) m.visible = !far;
    if (far) continue;
    if (!frontFree(p.x, p.y, p.z, p.f, p.w, p.h)) {
      // 正面被方块占据 → 立即掉落（官方：place a block on the front of it）
      noSupportT.delete(p);
      breakPainting(p, true);
      continue;
    }
    if (!wallSolid(p.x, p.y, p.z, p.f, p.w, p.h)) {
      // 墙被挖 → 1 秒宽限（累计真实经过时间，补回支撑即清零）
      const t = (noSupportT.get(p) ?? 0) + elapsed;
      noSupportT.set(p, t);
      if (t >= NO_SUPPORT_GRACE) {
        noSupportT.delete(p);
        breakPainting(p, true);
      }
      continue;
    }
    noSupportT.delete(p);   // 支撑恢复 → 取消宽限
    applyTransform(p);
  }
}

/* ============================================================
   存档（save.ts 全局钩子模式）
============================================================ */
function serializePaintings(): number[][] | undefined {
  if (paintings.length === 0) return undefined;
  // 序列化侧兜底截断：即使内存里超过上限（异常路径），写出的存档也不会被判损坏。
  const list = paintings.length > PAINTING_MAX_COUNT ? paintings.slice(0, PAINTING_MAX_COUNT) : paintings;
  return list.map(p => [p.x, p.y, p.z, p.f, p.w, p.h, p.motif]);
}

export function restorePaintings(obj: unknown): void {
  for (const p of [...paintings]) { paintings.splice(paintings.indexOf(p), 1); releaseMesh(p); }
  noSupportT.clear();
  if (!Array.isArray(obj)) return;
  for (const row of obj) {
    if (!Array.isArray(row) || row.length !== 7) continue;
    const [x, y, z, f, w, h, motif] = row.map(Number);
    if (![x, y, z, f, w, h, motif].every(Number.isFinite)) continue;
    if (f < 0 || f > 3 || w < 1 || w > PAINTING_MAX_SPAN || h < 1 || h > PAINTING_MAX_SPAN) continue;
    if (motif < 0 || motif >= PAINTING_MOTIF_COUNT) continue;
    if (y < 1 || y + h > H) continue;
    if (paintings.length >= PAINTING_MAX_COUNT) break;
    const p: Painting = { x: Math.round(x), y: Math.round(y), z: Math.round(z), f, w, h, motif };
    paintings.push(p);
    acquireMesh(p);
    applyTransform(p);
  }
}
(globalThis as Record<string, unknown>).__paintingSerializer = serializePaintings;
(globalThis as Record<string, unknown>).__paintingRestorer = restorePaintings;

/** 测试钩子：运行时统计（不触碰世界数据）。 */
export function paintingStats() {
  return { count: paintings.length, meshes: meshOf.size, pooled: meshPool.length };
}
