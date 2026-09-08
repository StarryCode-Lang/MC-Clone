/* 远景 LOD：8×8 区块合并网格、采样档位和可恢复调度。 */
import * as THREE from 'three';
import { RD, SEED } from './config';
import { BLOCKS, WATER } from './blocks';
import { hash2 } from './noise';
import { tileUV } from './atlas';
import { chunks, ckey } from './world';
import { scene } from './render';
import { player } from './player';
import { matFarTerrain, matWaterFar } from './mesher_materials';
import type { Chunk } from './chunktypes';

export const FAR_GROUP = 8;

export interface FarGroup {
  mesh: THREE.Mesh | null;
  wmesh: THREE.Mesh | null;
  tier: number;
  dirty: boolean;
  hasFar: boolean;
  gx: number;
  gz: number;
  coveredChunks?: Set<string>;
}

export interface FarLodDeps {
  disposeMeshGeo: (mesh: THREE.Mesh | null) => void;
  registerCullMesh: (mesh: THREE.Mesh, wx: number, wz: number) => void;
  markHorizonDirtyForRegion: (minCx: number, maxCx: number, minCz: number, maxCz: number) => void;
}

export function createFarLod(deps: FarLodDeps) {
const groups = new Map<string, FarGroup>(); // "gx,gz" → { mesh, wmesh, tier, dirty, gx, gz }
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
// 远景组构建：高度图壳（顶面 + ≤16 格高差侧壁 + 水面），中距离全采样 / 远距离 4 格采样
function buildFarGroup(g: FarGroup) {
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
    if (oldMesh) { scene.remove(oldMesh); oldMesh.geometry.dispose(); }
    if (oldWaterMesh) { scene.remove(oldWaterMesh); oldWaterMesh.geometry.dispose(); }
    g.mesh = g.wmesh = null;
    g.coveredChunks = new Set<string>();
    return; // 全近景：成员由全精细网格负责
  }
  const step = tier === 1 ? 2 : 4;
  const pos: number[] = [], shade: number[] = [], skyl: number[] = [], blockl: number[] = [], uv: number[] = [], ind: number[] = [];
  const wpos: number[] = [], wshade: number[] = [], wskyl: number[] = [], wblockl: number[] = [], wuv: number[] = [], wind: number[] = [];
  const nextCoveredChunks = new Set<string>();
  for (let lx = 0; lx < FAR_GROUP; lx++) for (let lz = 0; lz < FAR_GROUP; lz++) {
    const cx = g.gx * FAR_GROUP + lx, cz = g.gz * FAR_GROUP + lz;
    const c = chunks.get(ckey(cx, cz));
    if (!c || !c.tops || !c.topType || !c.lodFar) continue; // 近景成员由全精细网格负责
    const tops = c.tops, topTypes = c.topType;
    const botTypes = c.botType;
    nextCoveredChunks.add(ckey(cx, cz));
    for (let x = 0; x < 16; x += step) for (let z = 0; z < 16; z += step) {
      const ti = x + z * 16;
      const top = tops[ti]; if (top <= 0) continue;
      const t = topTypes[ti]; if (!t) continue;
      const B = BLOCKS[t];
      const bot = c.bots ? c.bots[ti] : 0; // 列底（悬浮巨构的厚度）
      const wx = cx * 16 + x, wz = cz * 16 + z;
      const lxg = wx - originX, lzg = wz - originZ;
      const jit = 0.94 + hash2(wx * 3, wz * 7, SEED) * 0.06;
      if (t === WATER) { // 水面
        const [u0, v0, u1, v1] = tileUV(8);
        const vi = wpos.length / 3;
        wpos.push(lxg, top + 0.875, lzg, lxg + step, top + 0.875, lzg, lxg + step, top + 0.875, lzg + step, lxg, top + 0.875, lzg + step);
        for (let k2 = 0; k2 < 4; k2++) { wshade.push(1); wskyl.push(1); wblockl.push(0); }
        wuv.push(u0, v0, u1, v0, u1, v1, u0, v1);
        wind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
        continue;
      }
      const [u0, v0, u1, v1] = tileUV(B.tiles[2]);
      const vi = pos.length / 3;
      pos.push(lxg, top + 1, lzg, lxg + step, top + 1, lzg, lxg + step, top + 1, lzg + step, lxg, top + 1, lzg + step);
      for (let k2 = 0; k2 < 4; k2++) { shade.push(jit); skyl.push(1); blockl.push(0); }
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
      // 高差侧壁（悬崖 / 悬浮巨构立面）：悬浮列从列底起画，不与地面相连（避免幻影墙）
      const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dx, dz] of dirs) {
        const nc = chunks.get(ckey((wx + dx) >> 4, (wz + dz) >> 4));
        const nTop = (nc && nc.tops) ? nc.tops[((wx + dx) & 15) + ((wz + dz) & 15) * 16] : -1;
        if (nTop < 0 || nTop >= top) continue;
        const yLo = Math.max(nTop + 1, bot);
        if (yLo >= top + 1) continue;
        const [su0, sv0, su1, sv1] = tileUV(B.tiles[0]);
        const vi2 = pos.length / 3;
        const yHi = top + 1;
        if (dx === 1) {
          pos.push(lxg + step, yLo, lzg, lxg + step, yLo, lzg + step, lxg + step, yHi, lzg + step, lxg + step, yHi, lzg);
        } else if (dx === -1) {
          pos.push(lxg, yLo, lzg + step, lxg, yLo, lzg, lxg, yHi, lzg, lxg, yHi, lzg + step);
        } else if (dz === 1) {
          pos.push(lxg + step, yLo, lzg + step, lxg, yLo, lzg + step, lxg, yHi, lzg + step, lxg + step, yHi, lzg + step);
        } else {
          pos.push(lxg, yLo, lzg, lxg + step, yLo, lzg, lxg + step, yHi, lzg, lxg, yHi, lzg);
        }
        for (let k2 = 0; k2 < 4; k2++) { shade.push(0.72 * jit); skyl.push(1); blockl.push(0); }
        uv.push(su0, sv0, su1, sv0, su1, sv1, su0, sv1);
        ind.push(vi2, vi2 + 1, vi2 + 2, vi2, vi2 + 2, vi2 + 3);
      }
      // 悬浮列底面（浮空大陆 / 天空之城的底盘，远景从下方看不再穿透）
      if (bot > 1) {
        const BB = BLOCKS[botTypes ? botTypes[ti] : 0] || B;
        const [bu0, bv0, bu1, bv1] = tileUV(BB.tiles[3] !== undefined ? BB.tiles[3] : BB.tiles[2]);
        const vi3 = pos.length / 3;
        pos.push(lxg, bot, lzg, lxg, bot, lzg + step, lxg + step, bot, lzg + step, lxg + step, bot, lzg);
        for (let k2 = 0; k2 < 4; k2++) { shade.push(0.5 * jit); skyl.push(1); blockl.push(0); }
        uv.push(bu0, bv0, bu1, bv0, bu1, bv1, bu0, bv1);
        ind.push(vi3, vi3 + 1, vi3 + 2, vi3, vi3 + 2, vi3 + 3);
      }
    }
  }
  function mkFar(p: number[], sh_: number[], sl_: number[], bl_: number[], u_: number[], i_: number[], mat: THREE.Material, order: number): THREE.Mesh | null {
    if (!i_.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('shade', new THREE.Float32BufferAttribute(sh_, 1));
    geo.setAttribute('skyl', new THREE.Float32BufferAttribute(sl_, 1));
    geo.setAttribute('blockl', new THREE.Float32BufferAttribute(bl_, 1));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(u_, 2));
    geo.setIndex(i_);
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat);
    m.position.set(originX, 0, originZ);
    m.matrixAutoUpdate = false; m.updateMatrix();
    m.renderOrder = order;
    scene.add(m);
    return m;
  }
  g.mesh = mkFar(pos, shade, skyl, blockl, uv, ind, matFarTerrain, 0);
  g.wmesh = mkFar(wpos, wshade, wskyl, wblockl, wuv, wind, matWaterFar, 1);
  g.coveredChunks = nextCoveredChunks;
  if (oldMesh) { scene.remove(oldMesh); oldMesh.geometry.dispose(); }
  if (oldWaterMesh) { scene.remove(oldWaterMesh); oldWaterMesh.geometry.dispose(); }
  if (g.mesh) deps.registerCullMesh(g.mesh, originX + FAR_GROUP * 8, originZ + FAR_GROUP * 8);
  if (g.wmesh) deps.registerCullMesh(g.wmesh, originX + FAR_GROUP * 8, originZ + FAR_GROUP * 8);
  // 远景替代层已经在场景中，至此才释放对应成员的完整网格。
  // 新层先加入、旧层后移除，使每一帧至少存在一份可见几何。
  if (g.mesh || g.wmesh) {
    for (let lx = 0; lx < FAR_GROUP; lx++) for (let lz = 0; lz < FAR_GROUP; lz++) {
      const c = chunks.get(ckey(g.gx * FAR_GROUP + lx, g.gz * FAR_GROUP + lz));
      if (!c || !c.lodFar) continue;
      deps.disposeMeshGeo(c.mesh); c.mesh = null;
      deps.disposeMeshGeo(c.wmesh); c.wmesh = null;
    }
  }
  // 远景组网格已建成：其覆盖的地平线瓦片才可剔除重复列（重建在预算内进行，避免交接空档）
  deps.markHorizonDirtyForRegion(g.gx * FAR_GROUP, g.gx * FAR_GROUP + FAR_GROUP - 1,
    g.gz * FAR_GROUP, g.gz * FAR_GROUP + FAR_GROUP - 1);
}
function rebuild(maxN: number, budgetMs: number) {
  const dirty: Array<[number, string, FarGroup]> = [];
  for (const [k, g] of groups) {
    const gcx = g.gx * FAR_GROUP + FAR_GROUP / 2, gcz = g.gz * FAR_GROUP + FAR_GROUP / 2;
    const d = Math.hypot(gcx - player.pos.x / 16, gcz - player.pos.z / 16);
    if (d > RD + 8) { // 组远超视距：释放
      if (g.mesh) { scene.remove(g.mesh); g.mesh.geometry.dispose(); g.mesh = null; }
      if (g.wmesh) { scene.remove(g.wmesh); g.wmesh.geometry.dispose(); g.wmesh = null; }
      // A released group is outside the requested radius. Clear its members'
      // handoff flag so stale records cannot be reported as uncovered far LOD.
      for (let lx = 0; lx < FAR_GROUP; lx++) for (let lz = 0; lz < FAR_GROUP; lz++) {
        const c = chunks.get(ckey(g.gx * FAR_GROUP + lx, g.gz * FAR_GROUP + lz));
        if (c) c.lodFar = false;
      }
      groups.delete(k);
      continue;
    }
    // 采样档位随距离变化时标记重建
    // 成员归类只在 markFarDirty 触发时变化；非脏组复用缓存，避免每帧
    // 对每个 8×8 组执行 64 次 Map 查询。
    if (g.dirty) g.hasFar = farGroupHasMembers(g);
    const tier = g.hasFar ? (d > RD + 4 ? 2 : 1) : 0;
    if (g.tier !== -1 && g.tier !== tier) g.dirty = true;
    if (g.dirty) dirty.push([d, k, g]);
  }
  dirty.sort((a, b) => a[0] - b[0]);
  const t0 = performance.now();
  for (let i = 0; i < Math.min(maxN, dirty.length); i++) {
    if (i > 0 && performance.now() - t0 > budgetMs) break;
    buildFarGroup(dirty[i][2]);
  }
}



  return { groups, markFarDirty, rebuild };
}
