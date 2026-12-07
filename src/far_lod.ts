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
import { encodeFarColumns, exposedIntervalsInto, mergeSurfaceRects, type FarColumns, type SurfaceRect } from './far_columns';
import { ATLAS_COLS, ATLAS_ROWS } from './tileuv';

export const FAR_GROUP = 8;

/* 远景组重建诊断（性能审计用，不参与调度）：每组重建 = 一整块新几何 + GPU 全量上传，
 * 是飞行期「一次掉两三拍」的候选来源（JS 侧耗时很小，上传发生在首次绘制）。 */
const farPerf = { rebuilds: 0, verts: 0 };
export function farPerfStats() { return { ...farPerf }; }

export interface FarGroup {
  mesh: THREE.Mesh | null;
  wmesh: THREE.Mesh | null;
  tier: number;
  dirty: boolean;
  urgent?: boolean; // 成员真正进入/离开远景组（结构变化）：绕过去抖立即重建
  dirtyAt?: number; // 首次标脏时间：已有网格的组去抖重建，避免每个成员到达都整组重算
  builtAt?: number; // 上次发布完成时间（诊断用）
  hasFar: boolean;
  gx: number;
  gz: number;
  coveredChunks?: Set<number>; // 第0波：数值区块键
}

export interface FarLodDeps {
  disposeMeshGeo: (mesh: THREE.Mesh | null) => void;
  registerCullMesh: (mesh: THREE.Mesh, wx: number, wz: number) => void;
  markHorizonDirtyForRegion: (minCx: number, maxCx: number, minCz: number, maxCz: number) => void;
  /** 区块近景网格被远景组接管 → 所在「合并组网格」需移除该区块的几何（否则残留旧几何）。
   *  可选：独立审计脚本会用自建桩调用 createFarLod，缺省时不做组标记。 */
  markGroupRemoved?: (cx: number, cz: number) => void;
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
  const nowFar = !!c?.lodFar;
  /* 成员状态记忆（数值键）：只有「真正进入/离开」远景组（lodFar 翻转）才是结构变化，
   * 必须绕过 300ms 去抖；单纯的位置抖动/重复标脏仍走去抖。
   * 首次见到的远景键（prevFar === undefined 且 nowFar）：stream.ts 新生成的远景区块
   * 直接 set lodFar 后 markFarDirty，若所在组已有已发布网格，必须立即把它纳入。
   * 首次见到的近景键不制造 urgent（首次流入的近景块不改变组的远景成员集合）。
   * 组不存在或 tier===0（未发布网格）时下方 g.tier > 0 会挡掉 urgent，仍走新建/立即路径。
   * 上限只在超长航程下兜底，溢出后最坏退化为「首次见到」即旧行为（仅延迟，不失真）。 */
  const ck = ckey(cx, cz);
  const prevFar = lodFarMemo.get(ck);
  const flipped = prevFar === undefined ? nowFar : prevFar !== nowFar; // 首次见到只有「远景」才算结构变化（近景块首次流入不重建已建组）
  if (lodFarMemo.size > 1 << 17) {
    // 逐出最旧的一半，而不是整体 clear()：Map 保持插入序，整体清空会让所有键都变成
    // 「首次见到」→ 全部置 urgent → 绕开 300ms 去抖 → 一串整组 8×8 重建 + 全量上传的帧尖峰。
    let drop = lodFarMemo.size >> 1;
    for (const k of lodFarMemo.keys()) { lodFarMemo.delete(k); if (--drop <= 0) break; }
  }
  lodFarMemo.set(ck, nowFar);
  // 纯近景区块无需创建远景组；从远景回到近景时已有组仍必须标脏，
  // 从近景跨到远景时 lodFar=true，会按需创建组。
  if (!g && !nowFar) return;
  if (!g) { g = { mesh: null, wmesh: null, tier: -1, dirty: true, dirtyAt: performance.now(), hasFar: false, gx: cx >> 3, gz: cz >> 3 }; groups.set(k, g); }
  if (!g.dirty) g.dirtyAt = performance.now();
  g.dirty = true;
  // 已发布网格（tier>0）的组才需要立即重建；新建组/空组本来就立即执行。
  if (flipped && g.tier > 0) g.urgent = true;
}
/* lodFar 状态记忆：数值区块键（与 chunks 的 ckey 同式）→ 上次是否远景成员。 */
const lodFarMemo = new Map<number, boolean>();
/* 已有网格的远景组去抖：区块流送期间每个成员到达都会整组重算（8×8 列 + 共面合并），
 * 而旧网格在重建完成前始终可见，重复重建只会白烧主线程。首次建组仍然立即执行。 */
const FAR_REBUILD_DEBOUNCE_MS = 300;

// 全部高度层参与表面构建；简化仅合并共面面片，不再跳过空间采样点。
function* buildFarGroup(g: FarGroup): Generator<void> {
  const originX = g.gx * FAR_GROUP * 16, originZ = g.gz * FAR_GROUP * 16;
  const gcx = g.gx * FAR_GROUP + FAR_GROUP / 2, gcz = g.gz * FAR_GROUP + FAR_GROUP / 2;
  const gdx = gcx - player.pos.x / 16, gdz = gcz - player.pos.z / 16;
  const gd2 = gdx * gdx + gdz * gdz;
  const hasFarMember = !!g.hasFar;
  // 组中心已进入近景不代表整个 8×8 组都已由完整网格接管。
  // 只要仍有远景成员，就保留替代层。
  // tier 只有 0/1 两态：1 与 2 的几何构建完全相同（见本函数上方注释「全部高度层参与表面构建」），
  // 原来的 1/2 之分只会在组跨过 RD+4 边界时触发一次整组 8×8 重建 + 全量上传，换来零几何收益。
  const tier = hasFarMember ? 1 : 0;
  void gd2; // 保留变量以免误删：tier 不再依赖距离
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
  // 数值键：每个面片原先是字符串拼接（t,face,plane），单组构建数千次分配 + 字符串哈希。
  const faces = new Map<number, { t: number; face: number; plane: number; light: number; rects: SurfaceRect[] }>();
  function quad(vertices: number[], t: number, face: number, light: number) {
    const axis = face < 2 ? 0 : face < 4 ? 1 : 2;
    const uAxis = axis === 0 ? 2 : 0, vAxis = axis === 1 ? 2 : 1;
    const u0 = vertices[uAxis], u1 = vertices[3 + uAxis], u2 = vertices[6 + uAxis], u3 = vertices[9 + uAxis];
    const v0 = vertices[vAxis], v1 = vertices[3 + vAxis], v2 = vertices[6 + vAxis], v3 = vertices[9 + vAxis];
    const plane = vertices[axis], key = (t * 6 + face) * 512 + plane;
    let bucket = faces.get(key);
    if (!bucket) { bucket = {t,face,plane,light,rects:[]}; faces.set(key,bucket); }
    bucket.rects.push([Math.min(u0,u1,u2,u3), Math.min(v0,v1,v2,v3), Math.max(u0,u1,u2,u3), Math.max(v0,v1,v2,v3)]);
  }
  const origins: number[] = [], worigins: number[] = [];
  function emit(vertices: number[], t: number, face: number, light: number) {
    const water = t === WATER;
    const p = water ? wpos : pos, sh = water ? wshade : shade, sl = water ? wskyl : skyl;
    const bl = water ? wblockl : blockl, u = water ? wuv : uv, idx = water ? wind : ind;
    const vi = p.length / 3;
    p.push(...vertices);
    /* 画质：侧壁接触阴影（接近近景网格的逐顶点 AO）。远景组侧壁此前是全高恒定
     * shade，巨型崖壁/城墙看起来像一块平色板；按顶点高度给 0.82→1.0 的柔和渐变，
     * 谷底与墙脚有体积感，且不改变贴图/光照语义（仍乘同一 sky/torch 光照项）。 */
    if (!water && (face === 0 || face === 1 || face === 4 || face === 5)) {
      const y0 = vertices[1], y1 = vertices[4], y2 = vertices[7], y3 = vertices[10];
      const yMin = Math.min(y0, y1, y2, y3), yMax = Math.max(y0, y1, y2, y3);
      const inv = yMax > yMin ? 1 / (yMax - yMin) : 0;
      sh.push(light * (0.82 + 0.18 * (y0 - yMin) * inv), light * (0.82 + 0.18 * (y1 - yMin) * inv),
        light * (0.82 + 0.18 * (y2 - yMin) * inv), light * (0.82 + 0.18 * (y3 - yMin) * inv));
    } else for (let i = 0; i < 4; i++) sh.push(light);
    for (let i = 0; i < 4; i++) { sl.push(1); bl.push(0); }
    const tile = BLOCKS[t].tiles[face], tx = tile % ATLAS_COLS, ty = (ATLAS_ROWS - 1) - Math.floor(tile / ATLAS_COLS);
    const o = water ? worigins : origins;
    for (let i = 0; i < 4; i++) o.push(tx,ty);
    const dwx = vertices[3] - vertices[0], dwy = vertices[4] - vertices[1], dwz = vertices[5] - vertices[2];
    const dhx = vertices[9] - vertices[0], dhy = vertices[10] - vertices[1], dhz = vertices[11] - vertices[2];
    const width = Math.sqrt(dwx * dwx + dwy * dwy + dwz * dwz);
    const height = Math.sqrt(dhx * dhx + dhy * dhy + dhz * dhz);
    u.push(0,0,width,0,width,height,0,height);
    idx.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
  }
  // Every column and every occupied interval contributes. Horizontal point
  // sampling discards thin walls; a single height pair discards lower floors.
  // 复用四邻查询缓冲：此前每列都新建 array + 4 个对象（单组构建上万次分配）。
  const NB_DX = [1, -1, 0, 0], NB_DZ = [0, 0, 1, -1];
  const nbCol: Array<FarColumns | undefined> = [undefined, undefined, undefined, undefined];
  const nbIdx = [0, 0, 0, 0];
  const spanScratch: number[] = [];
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
      for (let n = 0; n < 4; n++) {
        const nx = wx + NB_DX[n], nz = wz + NB_DZ[n];
        nbCol[n] = columns(nx >> 4, nz >> 4);
        nbIdx[n] = ((nx & 15) + ((nz & 15) << 4));
      }
      for (let r = col.offsets[i]; r < col.offsets[i + 1]; r += 4) {
        const lo = col.runs[r], hi = col.runs[r + 1], bt = col.runs[r + 2], t = col.runs[r + 3];
        const topY = t === WATER ? hi - 0.125 : hi;
        const next = r + 4 < col.offsets[i + 1] ? col.runs[r + 4] : -1;
        const prev = r > col.offsets[i] ? col.runs[r - 3] : -1;
        if (next !== hi) quad([X,topY,Z, X,topY,Z+1, X+1,topY,Z+1, X+1,topY,Z], t, 2, jit);
        if (lo > 0 && prev !== lo) quad([X,lo,Z, X+1,lo,Z, X+1,lo,Z+1, X,lo,Z+1], bt, 3, jit * .5);
        for (let n = 0; n < 4; n++) {
          const cnt = exposedIntervalsInto(lo, hi, nbCol[n], nbIdx[n], spanScratch);
          for (let j = 0; j < cnt; j += 2) {
            const a = spanScratch[j], b = spanScratch[j+1];
            if (NB_DX[n] === 1) quad([X+1,a,Z+1, X+1,a,Z, X+1,b,Z, X+1,b,Z+1],t,0,jit*.6);
            else if (NB_DX[n] === -1) quad([X,a,Z, X,a,Z+1, X,b,Z+1, X,b,Z],t,1,jit*.6);
            else if (NB_DZ[n] === 1) quad([X,a,Z+1, X+1,a,Z+1, X+1,b,Z+1, X,b,Z+1],t,4,jit*.8);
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
  // 构建期间成员变动：直接发布本次快照，不再整轮丢弃。构建是按成员逐个 yield 的，
  // 新成员若在本次快照之外仍保留自己的近景网格（下方只释放 coveredChunks 内的网格），
  // 由紧随其后的下一次重建补齐——不会出现「旧层已删、新层未就绪」的空档。
  // dirty 保持为 true，rebuild() 会按去抖窗口再次排队。
  // 复用组内已有 Mesh（只换 geometry）：WebGPURenderer 的 RenderObject 按 Object3D 缓存，
  // 每次新建 Mesh 都会多留一条记录，长时间飞行线性吃内存。
  function mkFar(existing: THREE.Mesh | null, p: number[], sh_: number[], sl_: number[], bl_: number[], u_: number[], i_: number[], mat: THREE.Material, order: number): THREE.Mesh | null {
    if (!i_.length) { if (existing) recycleTerrainMesh(existing); return null; }
    farPerf.rebuilds++; farPerf.verts += p.length / 3;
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
  g.builtAt = performance.now();
  // 新层先加入、旧层后移除，使每一帧至少存在一份可见几何。
  if (g.mesh || g.wmesh) {
    for (let lx = 0; lx < FAR_GROUP; lx++) for (let lz = 0; lz < FAR_GROUP; lz++) {
      const c = chunks.get(ckey(g.gx * FAR_GROUP + lx, g.gz * FAR_GROUP + lz));
      if (!c || !c.lodFar || !nextCoveredChunks.has(ckey(c.cx, c.cz))) continue;
      deps.disposeMeshGeo(c.mesh); c.mesh = null;
      deps.disposeMeshGeo(c.wmesh); c.wmesh = null;
      deps.markGroupRemoved?.(c.cx, c.cz); // 组网格需剔除该区块的几何
    }
  }
  // 远景组网格已建成：其覆盖的地平线瓦片才可剔除重复列（重建在预算内进行，避免交接空档）
  deps.markHorizonDirtyForRegion(g.gx * FAR_GROUP, g.gx * FAR_GROUP + FAR_GROUP - 1,
    g.gz * FAR_GROUP, g.gz * FAR_GROUP + FAR_GROUP - 1);
}
const farProbeState = { traverse: 0, sort: 0, build: 0 };
(window as unknown as Record<string, unknown>).__farProbe = farProbeState;
/** rebuild 的脏组收集复用数组（每帧 [d2, key, group]，免分配）。 */
const _farDirty: Array<[number, string, FarGroup]> = [];
/** 脏组四元组对象池：原来每次 `dirty.push([d2, k, g])` 都新建一个三元组。 */
const _dirtyTuplePool: Array<[number, string, FarGroup]> = [];
function rebuild(maxN: number, budgetMs: number) {
  const _tA = performance.now();
  const nowT = _tA;
  for (const key of building.keys()) if (!groups.has(key)) building.delete(key);
  _farDirty.length = 0;
  const dirty = _farDirty;
  const far8sq = (RD + 8) * (RD + 8);
  for (const [k, g] of groups) {
    const gcx = g.gx * FAR_GROUP + FAR_GROUP / 2, gcz = g.gz * FAR_GROUP + FAR_GROUP / 2;
    const ddx = gcx - player.pos.x / 16, ddz = gcz - player.pos.z / 16;
    const d2 = ddx * ddx + ddz * ddz; // 距离平方：与 hypot 同序（排序/阈值全用平方）
    if (d2 > far8sq) { // 组远超视距：释放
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
    // 与 buildFarGroup 一致：tier 只有 0（无远景成员）/1（有）两态。
    // 去掉原来的「跨 RD+4 边界即 1→2」重建触发 —— 两档几何相同，重建是纯浪费
    // （离线审计 fly 30s 实测 rebuilds 528→761、verts +907k）。
    const tier = g.hasFar ? 1 : 0;
    if (g.tier !== -1 && g.tier !== tier) g.dirty = true;
    if (g.dirty || building.has(k)) {
      // 已建过（tier>0 表示上一次构建已发布）且仍在去抖窗口内：本帧不排入
      // （旧层继续渲染，无交接空档）。
      // 成员真实进出（urgent）必须立即重建：把它留在旧组里等于同一列同时存在远景代理
      // 和近景真网格，两者高度不同会互相穿插闪烁 —— 比「晚 0.1 秒补细节」难看不只一点。
      // 曾试过给 urgent 加 120ms 合并间隔（远景组重建 12.9 → 11 次/秒），代价正是上述重叠，
      // 且 test/contracts/lod_urgent.ts 明确要求 urgent 绕过去抖，故保留原语义。
      const built = g.tier > 0;
      if (building.has(k) || !built || g.urgent || nowT - (g.dirtyAt ?? 0) >= FAR_REBUILD_DEBOUNCE_MS) {
        const t = _dirtyTuplePool.pop() ?? [0, '', null as unknown as FarGroup];
        t[0] = d2; t[1] = k; t[2] = g;
        dirty.push(t);
      }
    }
  }
  const _tSort0 = performance.now();
  dirty.sort((a, b) => a[0] - b[0]);
  const _w = (window as unknown as Record<string, unknown>).__farProbe as { traverse: number; sort: number } | undefined;
  if (_w) { _w.traverse += _tSort0 - _tA; _w.sort += performance.now() - _tSort0; }
  const t0 = performance.now();
  /* 预算为 0 时不能整帧零进展：这与 chunk_group.rebuildDirtyGroups 修掉的是同一型缺陷
   * —— 组已标脏却永远不排入重建，远景代理会长期停在旧成员集合上。
   * 与近景同理，改为「至少推进 1 组」（generator 的一步，代价有界）。 */
  const limit = Math.min(maxN, dirty.length);
  for (let i = 0; i < limit; i++) {
    if (i > 0 && budgetMs <= 0) break;
    const [, key, group] = dirty[i];
    let job = building.get(key);
    if (!job) { job = buildFarGroup(group); building.set(key, job); group.urgent = false; } // 构建开始：清 urgent
    do {
      if (job.next().done) { building.delete(key); break; }
    } while (performance.now() - t0 < budgetMs);
    if (performance.now() - t0 >= budgetMs) break;
  }
  for (let i = 0; i < dirty.length; i++) _dirtyTuplePool.push(dirty[i]!);
}



  return { groups, markFarDirty, rebuild };
}
