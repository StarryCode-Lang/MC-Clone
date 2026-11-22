/* 我的世界 — 网页版
 * 方块选区（高亮框 / 裂纹贴图 / 射线检测）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { AIR, WATER, LAVA } from './blocks';
import { mulberry32 } from './noise';
import { getBlock } from './world';
import { scene } from './render';


/* ============================================================
   TARGETING: outline, crack overlay, raycast
============================================================ */
export const outline = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
  new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55 })
);
outline.visible = false; scene.add(outline);

export const crackTexs: THREE.Texture[] = [];
{
  for (let s = 0; s < 4; s++) {
    const cv = document.createElement('canvas'); cv.width = 16; cv.height = 16;
    const g = cv.getContext('2d');
    if (!g) throw new Error('2D canvas context unavailable for crack texture');
    const rng = mulberry32(500 + s);
    g.strokeStyle = 'rgba(0,0,0,0.85)'; g.lineWidth = 1;
    const cracks = 3 + s * 3;
    for (let i = 0; i < cracks; i++) {
      g.beginPath();
      let x = 8 + (rng() - 0.5) * 6, y = 8 + (rng() - 0.5) * 6;
      g.moveTo(x, y);
      for (let j = 0; j < 3 + s; j++) { x += (rng() - 0.5) * 9; y += (rng() - 0.5) * 9; g.lineTo(x, y); }
      g.stroke();
    }
    const t = new THREE.CanvasTexture(cv);
    t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    crackTexs.push(t);
  }
}
export const crackMat = new THREE.MeshBasicMaterial({ map: crackTexs[0], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
export const crack = new THREE.Mesh(new THREE.BoxGeometry(1.002, 1.002, 1.002), crackMat);
crack.visible = false; scene.add(crack);

export function raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxD: number, includeFluids = false, skipStartFluid = false) {
  let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
  const stx = dx > 0 ? 1 : -1, sty = dy > 0 ? 1 : -1, stz = dz > 0 ? 1 : -1;
  const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  const tdz = dz !== 0 ? Math.abs(1 / dz) : Infinity;
  let tmx = dx !== 0 ? (dx > 0 ? (x + 1 - ox) : (ox - x)) * tdx : Infinity;
  let tmy = dy !== 0 ? (dy > 0 ? (y + 1 - oy) : (oy - y)) * tdy : Infinity;
  let tmz = dz !== 0 ? (dz > 0 ? (z + 1 - oz) : (oz - z)) * tdz : Infinity;
  let fx = 0, fy = 0, fz = 0;
  for (let i = 0; i < 200; i++) {
    const b = getBlock(x, y, z);
    // skipStartFluid：潮涌核心放置用——玩家在水中时起点格必为 WATER，跳过它才能选中前方水体格
    const skipThis = skipStartFluid && i === 0 && b === WATER;
    if (!skipThis && b !== AIR && (includeFluids || (b !== WATER && b !== LAVA))) return { x, y, z, b, fx, fy, fz };
    if (tmx < tmy && tmx < tmz) { if (tmx > maxD) return null; x += stx; fx = -stx; fy = 0; fz = 0; tmx += tdx; }
    else if (tmy < tmz) { if (tmy > maxD) return null; y += sty; fx = 0; fy = -sty; fz = 0; tmy += tdy; }
    else { if (tmz > maxD) return null; z += stz; fx = 0; fy = 0; fz = -stz; tmz += tdz; }
  }
  return null;
}
