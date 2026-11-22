/* 远景 LOD：保留完整列结构、合并共面矩形、分帧构建与原子交接。 */
import * as THREE from 'three';
import { acquireTerrainMesh, recycleTerrainMesh } from './mesh_pool';
import { RD } from './config';
import { BLOCKS, WATER } from './blocks';
import { chunks, ckey } from './world';
import { scene } from './render';
import { player } from './player';
import { matTerrain, matWater } from './mesher_materials';
import type { Chunk } from './chunktypes';
import { encodeFarColumns, exposedIntervals, mergeSurfaceRects, type SurfaceRect } from './far_columns';
import { ATLAS_COLS, ATLAS_ROWS } from './tileuv';

export const FAR_GROUP = 8;

export interface FarGroup {
  mesh: THREE.Mesh | null;
  wmesh: THREE.Mesh | null;
  tier: number;
  dirty: boolean;
  hasFar: boolean;
  gx: number;
  gz: number;
  coveredChunks?: Set<number>; // 第0波：数值区块键
}

export interface FarLodDeps {
  disposeMeshGeo: (mesh: THREE.Mesh | null) => void;
  registerCullMesh: (mesh: THREE.Mesh, wx: number, wz: number) => void;
  markHorizonDirtyForRegion: (minCx: number, maxCx: number, minCz: number, maxCz: number) => void;
}

export function createFarLod(deps: FarLodDeps) {
const groups = new Map<string, FarGroup>(); // "gx,gz" → { mesh, wmesh, tier, dirty, gx, gz }
const building = new Map<string, Generator<void>>();
function farGroupHasMembers(g: FarGroup) {
  for (let lx = 0; lx < FAR_GROUP; lx++) for (let lz = 0; lz < FAR_GROUP; lz++) {
    const c = chunks.get(ckey(g.gx * FAR_GROUP + lx, g.gz * FAR_GROUP + lz));
    if (c && c.tops && c.lodFar) return true;
  }
  return false;
}
function markFarDirty(cx: number, cz: number) {
  const k = (cx >> 3) + ',' + (cz >> 3);
  let g = groups.get(k);
  const c: Chunk | undefined = chunks.get(ckey(cx, cz));
  // 纯近景区块无需创建远景组；从远景回到近景时已有组仍必须标脏，
  // 从近景跨到远景时 lodFar=true，会按需创建组。
  if (!g && !c?.lodFar) return;
  if (!g) { g = { mesh: null, wmesh: null, tier: -1, dirty: true, hasFar: false, gx: cx >> 3, gz: cz >> 3 }; groups.set(k, g); }
  g.dirty = true;
}
// 全部高度层参与表面构建；简化仅合并共面面片，不再跳过空间采样点。
function* buildFarGroup(g: FarGroup): Generator<void> {
  const originX = g.gx * FAR_GROUP * 16, originZ = g.gz * FAR_GROUP * 16;
  const gcx = g.gx * FAR_GROUP + FAR_GROUP / 2, gcz = g.gz * FAR_GROUP + FAR_GROUP / 2;
  const gd = Math.hypot(gcx - player.pos.x / 16, gcz - player.pos.z / 16);
  const hasFarMember = !!g.hasFar;
  // 组中心已进入近景不代表整个 8×8 组都已由完整网格接管。
  // 只要仍有远景成员，就至少保留 tier 1 替代层。
  const tier = hasFarMember ? (gd > RD + 4 ? 2 : 1) : 0;
  const oldMesh = g.mesh;
  const oldWaterMesh = g.wmesh;
  g.dirty = false; g.tier = tier;
  if (tier === 0) {
    if (oldMesh) recycleTerrainMesh(oldMesh);
    if (oldWaterMesh) recycleTerrainMesh(oldWaterMesh);
    g.mesh = g.wmesh = null;
    g.coveredChunks = new Set<number>();
    return; // 全近景：成员由全精细网格负责
  }
  const pos: number[] = [], shade: number[] = [], skyl: number[] = [], blockl: number[] = [], uv: number[] = [], ind: number[] = [];
  const wpos: number[] = [], wshade: number[] = [], wskyl: number[] = [], wblockl: number[] = [], wuv: number[] = [], wind: number[] = [];
  const nextCoveredChunks = new Set<number>();
  function columns(cx: number, cz: number) {
    const c = chunks.get(ckey(cx, cz));
    if (c?.data && !c.farColumns) c.farColumns = encodeFarColumns(c.data, c.maxY);
    return c?.farColumns;
  }
  const faces = new Map<string, { t: number; face: number; plane: number; light: number; rects: SurfaceRect[] }>();
  function quad(vertices: number[], t: number, face: number, light: number) {
    const axis = face < 2 ? 0 : face < 4 ? 1 : 2;
    const uAxis = axis === 0 ? 2 : 0, vAxis = axis === 1 ? 2 : 1;
    const us = [0,3,6,9].map(i => vertices[i+uAxis]), vs = [0,3,6,9].map(i => vertices[i+vAxis]);
    const plane = vertices[axis], key = t + ',' + face + ',' + plane;
    let bucket = faces.get(key);
    if (!bucket) { bucket = {t,face,plane,light,rects:[]}; faces.set(key,bucket); }
    bucket.rects.push([Math.min(...us),Math.min(...vs),Math.max(...us),Math.max(...vs)]);
  }
  const origins: number[] = [], worigins: number[] = [];
  function emit(vertices: number[], t: number, face: number, light: number) {
    const water = t === WATER;
    const p = water ? wpos : pos, sh = water ? wshade : shade, sl = water ? wskyl : skyl;
    const bl = water ? wblockl : blockl, u = water ? wuv : uv, idx = water ? wind : ind;
    const vi = p.length / 3;
    p.push(...vertices);
    for (let i = 0; i < 4; i++) { sh.push(light); sl.push(1); bl.push(0); }
    const tile = BLOCKS[t].tiles[face], tx = tile % ATLAS_COLS, ty = (ATLAS_ROWS - 1) - Math.floor(tile / ATLAS_COLS);
    const o = water ? worigins : origins;
    for (let i = 0; i < 4; i++) o.push(tx,ty);
    const width = Math.hypot(vertices[3]-vertices[0], vertices[4]-vertices[1], vertices[5]-vertices[2]);
    const height = Math.hypot(vertices[9]-vertices[0], vertices[10]-vertices[1], vertices[11]-vertices[2]);
    u.push(0,0,width,0,width,height,0,height);
    idx.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
  }
  // Every column and every occupied interval contributes. Horizontal point
  // sampling discards thin walls; a single height pair discards lower floors.
  for (let lz = 0; lz < FAR_GROUP; lz++) for (let lx = 0; lx < FAR_GROUP; lx++) {
    const cx = g.gx * FAR_GROUP + lx, cz = g.gz * FAR_GROUP + lz;
    const c = chunks.get(ckey(cx, cz));
    if (!c?.lodFar) continue;
    const col = columns(cx, cz);
    if (!col) continue;
    nextCoveredChunks.add(ckey(cx, cz));
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const i = x + z * 16, wx = cx * 16 + x, wz = cz * 16 + z;
      const X = wx - originX, Z = wz - originZ;
      const jit = 0.97;
      const neighbors = [[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dz]) => ({
        dx, dz, col: columns((wx + dx) >> 4, (wz + dz) >> 4),
        i: ((wx + dx) & 15) + ((wz + dz) & 15) * 16,
      }));
      for (let r = col.offsets[i]; r < col.offsets[i + 1]; r += 4) {
        const lo = col.runs[r], hi = col.runs[r + 1], bt = col.runs[r + 2], t = col.runs[r + 3];
        const topY = t === WATER ? hi - 0.125 : hi;
        const next = r + 4 < col.offsets[i + 1] ? col.runs[r + 4] : -1;
        const prev = r > col.offsets[i] ? col.runs[r - 3] : -1;
        if (next !== hi) quad([X,topY,Z, X,topY,Z+1, X+1,topY,Z+1, X+1,topY,Z], t, 2, jit);
        if (lo > 0 && prev !== lo) quad([X,lo,Z, X+1,lo,Z, X+1,lo,Z+1, X,lo,Z+1], bt, 3, jit * .5);
        for (const n of neighbors) {
          const spans = exposedIntervals(lo, hi, n.col, n.i);
          for (let j = 0; j < spans.length; j += 2) {
            const a = spans[j], b = spans[j+1];
            if (n.dx === 1) quad([X+1,a,Z+1, X+1,a,Z, X+1,b,Z, X+1,b,Z+1],t,0,jit*.6);
            else if (n.dx === -1) quad([X,a,Z, X,a,Z+1, X,b,Z+1, X,b,Z],t,1,jit*.6);
            else if (n.dz === 1) quad([X,a,Z+1, X+1,a,Z+1, X+1,b,Z+1, X,b,Z+1],t,4,jit*.8);
            else quad([X+1,a,Z, X,a,Z, X,b,Z, X+1,b,Z],t,5,jit*.8);
          }
        }
      }
    }
    yield;
  }
  for (const {t,face,plane:p,light,rects} of faces.values()) {
    for (const [a,b,c,d] of mergeSurfaceRects(rects)) {
      if (face===0) emit([p,b,c,p,b,a,p,d,a,p,d,c],t,face,light);
      else if (face===1) emit([p,b,a,p,b,c,p,d,c,p,d,a],t,face,light);
      else if (face===2) emit([a,p,b,a,p,d,c,p,d,c,p,b],t,face,light);
      else if (face===3) emit([a,p,b,c,p,b,c,p,d,a,p,d],t,face,light);
      else if (face===4) emit([a,b,p,c,b,p,c,d,p,a,d,p],t,face,light);
      else emit([c,b,p,a,b,p,a,d,p,c,d,p],t,face,light);
    }
    yield;
  }
  // Membership or edits changed while yielding. Keep the previous visible
  // group and build the new snapshot; never publish mixed near/far coverage.
  if (g.dirty) return;
  // 复用组内已有 Mesh（只换 geometry）：WebGPURenderer 的 RenderObject 按 Object3D 缓存，
  // 每次新建 Mesh 都会多留一条记录，长时间飞行线性吃内存。
  function mkFar(existing: THREE.Mesh | null, p: number[], sh_: number[], sl_: number[], bl_: number[], u_: number[], i_: number[], mat: THREE.Material, order: number): THREE.Mesh | null {
    if (!i_.length) { if (existing) recycleTerrainMesh(existing); return null; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('shade', new THREE.Float32BufferAttribute(sh_, 1));
    geo.setAttribute('skyl', new THREE.Float32BufferAttribute(sl_, 1));
    geo.setAttribute('blockl', new THREE.Float32BufferAttribute(bl_, 1));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(u_, 2));
    geo.setAttribute('tileOrigin', new THREE.Float32BufferAttribute(order === 1 ? worigins : origins, 2));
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
  g.mesh = mkFar(oldMesh, pos, shade, skyl, blockl, uv, ind, matTerrain, 0);
  g.wmesh = mkFar(oldWaterMesh, wpos, wshade, wskyl, wblockl, wuv, wind, matWater, 1);
  g.coveredChunks = nextCoveredChunks;
  if (g.mesh) deps.registerCullMesh(g.mesh, originX + FAR_GROUP * 8, originZ + FAR_GROUP * 8);
  if (g.wmesh) deps.registerCullMesh(g.wmesh, originX + FAR_GROUP * 8, originZ + FAR_GROUP * 8);
  // 远景替代层已经在场景中，至此才释放对应成员的完整网格。
  // 新层先加入、旧层后移除，使每一帧至少存在一份可见几何。
  if (g.mesh || g.wmesh) {
    for (let lx = 0; lx < FAR_GROUP; lx++) for (let lz = 0; lz < FAR_GROUP; lz++) {
      const c = chunks.get(ckey(g.gx * FAR_GROUP + lx, g.gz * FAR_GROUP + lz));
      if (!c || !c.lodFar || !nextCoveredChunks.has(ckey(c.cx, c.cz))) continue;
      deps.disposeMeshGeo(c.mesh); c.mesh = null;
      deps.disposeMeshGeo(c.wmesh); c.wmesh = null;
    }
  }
  // 远景组网格已建成：其覆盖的地平线瓦片才可剔除重复列（重建在预算内进行，避免交接空档）
  deps.markHorizonDirtyForRegion(g.gx * FAR_GROUP, g.gx * FAR_GROUP + FAR_GROUP - 1,
    g.gz * FAR_GROUP, g.gz * FAR_GROUP + FAR_GROUP - 1);
}
const farProbeState = { traverse: 0, sort: 0, build: 0 };
(window as unknown as Record<string, unknown>).__farProbe = farProbeState;
function rebuild(maxN: number, budgetMs: number) {
  const _tA = performance.now();
  for (const key of building.keys()) if (!groups.has(key)) building.delete(key);
  const dirty: Array<[number, string, FarGroup]> = [];
  for (const [k, g] of groups) {
    const gcx = g.gx * FAR_GROUP + FAR_GROUP / 2, gcz = g.gz * FAR_GROUP + FAR_GROUP / 2;
    const d = Math.hypot(gcx - player.pos.x / 16, gcz - player.pos.z / 16);
    if (d > RD + 8) { // 组远超视距：释放
      if (g.mesh) { recycleTerrainMesh(g.mesh); g.mesh = null; }
      if (g.wmesh) { recycleTerrainMesh(g.wmesh); g.wmesh = null; }
      // A released group is outside the requested radius. Clear its members'
      // handoff flag so stale records cannot be reported as uncovered far LOD.
      for (let lx = 0; lx < FAR_GROUP; lx++) for (let lz = 0; lz < FAR_GROUP; lz++) {
        const c = chunks.get(ckey(g.gx * FAR_GROUP + lx, g.gz * FAR_GROUP + lz));
        if (c) c.lodFar = false;
      }
      groups.delete(k);
      building.delete(k);
      continue;
    }
    // 采样档位随距离变化时标记重建
    // 成员归类只在 markFarDirty 触发时变化；非脏组复用缓存，避免每帧
    // 对每个 8×8 组执行 64 次 Map 查询。
    if (g.dirty) g.hasFar = farGroupHasMembers(g);
    const tier = g.hasFar ? (d > RD + 4 ? 2 : 1) : 0;
    if (g.tier !== -1 && g.tier !== tier) g.dirty = true;
    if (g.dirty || building.has(k)) dirty.push([d, k, g]);
  }
  const _tSort0 = performance.now();
  dirty.sort((a, b) => a[0] - b[0]);
  const _w = (window as unknown as Record<string, unknown>).__farProbe as { traverse: number; sort: number } | undefined;
  if (_w) { _w.traverse += _tSort0 - _tA; _w.sort += performance.now() - _tSort0; }
  const t0 = performance.now();
  if (budgetMs <= 0) { farProbeState.traverse += 0; return; }
  for (let i = 0; i < Math.min(maxN, dirty.length); i++) {
    const [, key, group] = dirty[i];
    let job = building.get(key);
    if (!job) { job = buildFarGroup(group); building.set(key, job); }
    do {
      if (job.next().done) { building.delete(key); break; }
    } while (performance.now() - t0 < budgetMs);
    if (performance.now() - t0 >= budgetMs) break;
  }
}



  return { groups, markFarDirty, rebuild };
}
