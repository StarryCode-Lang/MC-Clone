/* 我的世界 — 网页版
 * 网格构建（渲染着色器 / AO / 区块流送）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { H, RD, SEA, SEED, UNLOAD, _setLastPC, _setPending, _setPendingIdx, lastPC, pending, pendingIdx } from './config';
import { AIR, BEDROCK, BLOCKS, CANDLE, COBBLE, DIAMOND_BLOCK, GLASS, GLOWSTONE, GRASS, GRASS_JUNGLE, GRASS_SWAMP, LC_T, OPAQUE, PLANKS, QUARTZ, SAND, SANDSTONE, SNOW, STONE, STONE_BRICKS, TORCH, TORCH_NX, TORCH_PX, TORCH_PZ, WATER, isPlant, isTorch, lightBlocks } from './blocks';
import { hash2 } from './noise';
import { atlasTex, tileUV } from './atlas';
import { biomeAt, circleCenter, citadelCenter, colossusCenter, continentCenter, crystalCenter, heightAt, pyramidCenter, ringCenter, ruinCenter, skyCenter, villageCenter, wizardCenter, wonderCenter, zigguratCenter } from './worldgen';
import { chunkEdits, chunks, ckey, getBlock, getChunk } from './world';
import { getLightRaw, relightRegion } from './lighting';
import { scene } from './render';
import { SPAWN, player } from './player';
import { getW } from './wasm/registry';
import { stream, streamReady, requestGen, requestMesh, inflightGenCount, drainGenDone, meshQueuePush, pumpMeshQueue } from './stream';
import { cacheGet, cachePut } from './cache';
import { computeTops } from './worldgen';
import { frameNo } from './main';


/* ============================================================
   MESHING (culled faces + baked vertex AO + directional shade)
============================================================ */
export const FACES = [
  { n: [1, 0, 0],  axis: 0, s: 0.6, c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], u: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { n: [-1, 0, 0], axis: 0, s: 0.6, c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], u: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { n: [0, 1, 0],  axis: 1, s: 1.00, c: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], u: [[0, 0], [0, 1], [1, 1], [1, 0]] },
  { n: [0, -1, 0], axis: 1, s: 0.5, c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], u: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { n: [0, 0, 1],  axis: 2, s: 0.8, c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], u: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { n: [0, 0, -1], axis: 2, s: 0.8, c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], u: [[0, 0], [1, 0], [1, 1], [0, 1]] },
];
const AO_CURVE = [0.45, 0.66, 0.84, 1.0];
/* —— 地形材质（TSL 节点，WebGPU/WebGL2 双后端）：逐顶点 天空光/方块光/明暗，昼夜只调天空分量 —— */
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, clamp, cos, float, max, min, positionLocal, positionWorld, sin, texture, uniform, uniformArray, uv as uvAttr, vec2, vec3 } from 'three/tsl';

export const uDayUniform = uniform(new THREE.Color(1, 1, 1));
const _lightArr = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0));
export const uLightsUniform = { value: _lightArr, node: uniformArray(_lightArr, 'vec4') }; // value 数组即节点数据源，updateLightUniforms 原地修改
export const uTimeUniform = uniform(0);

const shadeA = attribute('shade');
const skylA = attribute('skyl');
const blocklA = attribute('blockl');

// 动态点光（蜡烛 / 荧石的光晕照亮周围方块）：8 光源展开求和，L.w<=0 时贡献为 0
function terrainLight(skyv, blockv) {
  let torch = vec3(1.0, 0.84, 0.58).mul(blockv);
  for (let i = 0; i < 8; i++) {
    const L = uLightsUniform.node.element(i);
    const d = positionWorld.sub(L.xyz).length();
    const a = clamp(float(1.0).sub(d.div(L.w.max(1e-4))), 0.0, 1.0);
    torch = torch.add(vec3(1.0, 0.62, 0.30).mul(a.mul(a)));
  }
  let light = max(skyv, torch);
  light = max(light, vec3(0.045));
  light = min(light, vec3(1.22));
  return light;
}

function makeTerrainMat(opacity, transparent, side, isWater) {
  const mat = new MeshBasicNodeMaterial();
  mat.transparent = transparent;
  mat.side = side;
  mat.depthWrite = !transparent;
  mat.fog = true; // 内置线性雾：smoothstep(fogNear, fogFar, -mv.z)，与旧手写 GLSL 逐项一致
  const uvN = uvAttr();
  const uv2 = isWater
    ? uvN.add(vec2(
      sin(uTimeUniform.mul(1.3).add(positionWorld.x)).mul(0.0012),
      cos(uTimeUniform.mul(1.1).add(positionWorld.z)).mul(0.0012)))
    : uvN;
  const texN = texture(atlasTex, uv2);
  let light = terrainLight(skylA.mul(uDayUniform), blocklA);
  if (isWater) {
    light = light.mul(float(1.0).add(
      sin(uTimeUniform.mul(2.2).add(positionWorld.x.mul(2.5)).add(positionWorld.z.mul(1.9))).mul(0.06)));
    const wave = sin(positionWorld.x.mul(1.8).add(uTimeUniform.mul(2.4))).mul(0.035)
      .add(cos(positionWorld.z.mul(1.5).add(uTimeUniform.mul(1.8))).mul(0.035));
    mat.positionNode = positionLocal.add(vec3(0.0, wave, 0.0)); // 仅 y 向波动（网格无旋转缩放，本地=世界）
  }
  mat.colorNode = texN.rgb.mul(shadeA).mul(light);
  mat.opacityNode = texN.a.mul(opacity);
  mat.alphaTestNode = 0.5; // 等价旧 GLSL：tex.a < 0.5 discard（植物/火把镂空）
  return mat;
}
export const matOpaque = makeTerrainMat(1, false, THREE.FrontSide, false);
const matWater = makeTerrainMat(0.72, true, THREE.DoubleSide, true);

// —— wasm 网格化路径：3×3 数据/光照拷入 wasm 内存，结果切片拷回 ——
// 与 JS 路径逐步等价；容量超限或异常时返回 null 回退 JS
function meshWasm(c) {
  const W = getW();
  if (!W) return null;
  W.ensureViews();
  const DSZ = 16 * 16 * 512;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) getChunk(c.cx + dx, c.cz + dz);
  const my = [0, 0, 0, 0, 0, 0, 0, 0, 0], ll = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const ch = chunks.get(ckey(c.cx + dx, c.cz + dz));
    const k = (dx + 1) + (dz + 1) * 3;
    if (!ch || !ch.data) return null;
    W.data.set(ch.data, k * DSZ);
    const lo = k * DSZ;
    if (ch.light) W.light.set(ch.light, lo); else W.light.fill(0, lo, lo + DSZ);
    my[k] = ch.maxY || 0; ll[k] = ch.light ? ch.light.length : 0;
  }
  const yTop = Math.min(H, (c.maxY || 0) + 1);
  if (W.meshChunk(c.cx, c.cz, yTop, my, ll) !== 0) return null;
  const ov = W.counts[0], ofc = W.counts[1], wv = W.counts[2], wfc = W.counts[3];
  if (ov < 0 || wv < 0) return null;
  return {
    pos: W.oPos.slice(0, ov * 3), shade: W.oShade.slice(0, ov), skyl: W.oSkyl.slice(0, ov),
    blockl: W.oBlockl.slice(0, ov), uv: W.oUv.slice(0, ov * 2), ind: W.oInd.slice(0, ofc * 6),
    wpos: W.wPos.slice(0, wv * 3), wshade: W.wShade.slice(0, wv), wskyl: W.wSkyl.slice(0, wv),
    wblockl: W.wBlockl.slice(0, wv), wuv: W.wUv.slice(0, wv * 2), wind: W.wInd.slice(0, wfc * 6),
  };
}

// 网格创建尾段（wasm 主线程路径与 worker 结果共用）：dispose 旧网格 + 建新网格
export function applyMeshResult(c, r) {
  const wx0 = c.cx * 16, wz0 = c.cz * 16;
  if (c.mesh) { scene.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; }
  if (c.wmesh) { scene.remove(c.wmesh); c.wmesh.geometry.dispose(); c.wmesh = null; }
  function makeMesh(p, sh_, sl_, bl_, u_, i_, mat, order) {
    if (!i_.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('shade', new THREE.Float32BufferAttribute(sh_, 1));
    g.setAttribute('skyl', new THREE.Float32BufferAttribute(sl_, 1));
    g.setAttribute('blockl', new THREE.Float32BufferAttribute(bl_, 1));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u_, 2));
    // wasm 路径 i_ 是 Uint32Array：three 的 setIndex 对 TypedArray 只存不包，渲染端 attribute.array 会是 undefined
    g.setIndex(Array.isArray(i_) ? new (THREE as any).Uint32BufferAttribute(i_, 1) : new THREE.BufferAttribute(i_ as unknown as Uint32Array, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.position.set(wx0, 0, wz0);
    m.matrixAutoUpdate = false; m.updateMatrix();
    m.renderOrder = order;
    scene.add(m);
    return m;
  }
  c.mesh = makeMesh(r.pos, r.shade, r.skyl, r.blockl, r.uv, r.ind, matOpaque, 0);
  c.wmesh = makeMesh(r.wpos, r.wshade, r.wskyl, r.wblockl, r.wuv, r.wind, matWater, 1);
}

export function buildChunkMesh(c) {
  const W = getW();
  const r = W ? meshWasm(c) : null;
  if (!r) { buildChunkMeshJS(c); return; }
  applyMeshResult(c, r);
}

function buildChunkMeshJS(c) {
  const wx0 = c.cx * 16, wz0 = c.cz * 16;
  // 缓存 3x3 邻域的方块与光照数据（含各自 maxY：稀疏光照数组直取时做同样守卫）
  const nb = [], nbL = [], nbMY = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const ch = getChunk(c.cx + dx, c.cz + dz);
    nb.push(ch.data); nbL.push(ch.light); nbMY.push(ch.maxY || 0);
  }
  const getB = (wx, wy, wz) => {
    if (wy < 0) return BEDROCK;
    if (wy >= H) return AIR;
    const ccx = (wx >> 4) - c.cx + 1, ccz = (wz >> 4) - c.cz + 1;
    if (ccx < 0 || ccx > 2 || ccz < 0 || ccz > 2) return getBlock(wx, wy, wz);
    return nb[ccx + ccz * 3][((wx & 15)) + ((wz & 15)) * 16 + wy * 256];
  };
  const getL = (wx, wy, wz) => {
    // 热路径：直接索引 3×3 邻域光照数组（语义与 getLightRaw 完全一致，省去每样本的
    // 字符串键拼接 + Map 查找 —— 网格化时光照采样上万次，此项为最大单点开销）
    if (wy >= H) return 0xF0;
    if (wy < 0) return 0;
    const ccx = (wx >> 4) - c.cx + 1, ccz = (wz >> 4) - c.cz + 1;
    if (ccx < 0 || ccx > 2 || ccz < 0 || ccz > 2) return getLightRaw(wx, wy, wz);
    const k2 = ccx + ccz * 3;
    const L = nbL[k2];
    if (!L || wy > nbMY[k2] + 1) return 0xF0;
    const idx = (wx & 15) + (wz & 15) * 16 + wy * 256;
    if (idx >= L.length) return 0xF0;
    return L[idx];
  };
  // 顶点平滑光照：取面外侧 4 格（与 AO 采样同型）中透光格子的平均亮度
  const _sl = [0, 0];
  function vertLight(bx2, by2, bz2, o1, o2, o3) {
    let s = 0, b = 0, n = 0;
    for (let k = 0; k < 4; k++) {
      const ox = k === 0 ? 0 : k === 1 ? o1[0] : k === 2 ? o2[0] : o3[0];
      const oy = k === 0 ? 0 : k === 1 ? o1[1] : k === 2 ? o2[1] : o3[1];
      const oz = k === 0 ? 0 : k === 1 ? o1[2] : k === 2 ? o2[2] : o3[2];
      const tx = bx2 + ox, ty = by2 + oy, tz = bz2 + oz;
      if (lightBlocks(getB(tx, ty, tz))) continue;
      const lv = getL(tx, ty, tz);
      s += lv >> 4; b += lv & 15; n++;
    }
    if (n === 0) { const lv = getL(bx2, by2, bz2); s = lv >> 4; b = lv & 15; n = 1; }
    _sl[0] = LC_T[Math.min(15, (s / n) | 0)];
    _sl[1] = LC_T[Math.min(15, (b / n) | 0)];
    return _sl;
  }

  const pos = [], shade = [], skyl = [], blockl = [], uv = [], ind = [];
  const wpos = [], wshade = [], wskyl = [], wblockl = [], wuv = [], wind = [];
  const data = c.data;
  const yTop = Math.min(H, (c.maxY || 0) + 1); // 只遍历到区块最高方块（H=512 时性能 ~10×）

  for (let y = 0; y < yTop; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const t = data[x + z * 16 + y * 256];
    if (!t) continue;
    const B = BLOCKS[t];
    const isWater = t === WATER;
    const wx = wx0 + x, wz = wz0 + z;
    const jit = 0.94 + hash2(wx * 3 + y * 17, wz * 7 + y * 29, SEED) * 0.06; // 每块微明暗差，打破平板感

    if (isPlant(t)) {
      // —— 交叉草叶 / 花朵（双面）——
      const [u0, v0, u1, v1] = tileUV(B.tiles[0]);
      const lv = getL(wx, y, wz);
      const sl = LC_T[lv >> 4], bl = LC_T[lv & 15];
      const quads = [[[0.15, 0.15], [0.85, 0.85]], [[0.85, 0.15], [0.15, 0.85]]];
      for (const [a, b2] of quads) {
        const vi = pos.length / 3;
        pos.push(x + a[0], y, z + a[1], x + b2[0], y, z + b2[1], x + b2[0], y + 0.85, z + b2[1], x + a[0], y + 0.85, z + a[1]);
        for (let k = 0; k < 4; k++) { shade.push(1); skyl.push(sl); blockl.push(bl); }
        uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
        ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3, vi + 1, vi, vi + 2, vi, vi + 3, vi + 2);
      }
      continue;
    }

    if (t === CANDLE) {
      // —— 蜡烛模型：双层蜡身 + 蜡泪顶面（火苗为动态精灵）——
      const lv = getL(wx, y, wz);
      const sl = LC_T[lv >> 4], bl = LC_T[lv & 15];
      const boxF = (bx0, bx1, by0, by1, bz0, bz1, tile, sh) => {
        const emitBoxFace = fi => {
          const F = FACES[fi];
          const [u0, v0, u1, v1] = tileUV(tile);
          const vi = pos.length / 3;
          for (let k = 0; k < 4; k++) {
            const cc = F.c[k];
            pos.push(x + (cc[0] ? bx1 : bx0), y + by0 + cc[1] * (by1 - by0), z + (cc[2] ? bz1 : bz0));
            shade.push(sh); skyl.push(sl); blockl.push(bl);
            uv.push(F.u[k][0] ? u1 : u0, F.u[k][1] ? v1 : v0);
          }
          ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
        };
        for (const fi of [0, 1, 4, 5]) emitBoxFace(fi);
        emitBoxFace(2); // 顶面
      };
      boxF(0.32, 0.68, 0, 0.42, 0.32, 0.68, B.tiles[0], 0.75);        // 底层蜡身
      boxF(0.38, 0.62, 0.42, 0.62, 0.38, 0.62, B.tiles[0], 0.85);     // 上层细蜡
      boxF(0.38, 0.62, 0.62, 0.62, 0.38, 0.62, B.tiles[2], 1);        // 顶面
      continue;
    }

    if (isTorch(t)) {
      // —— 火把（官方模型：2/16 见方木棍、高 10/16、顶端炭火；墙式以 ~40° 倾斜依附墙面）——
      const lv = getL(wx, y, wz);
      const sl2 = LC_T[lv >> 4], bl2 = LC_T[lv & 15];
      const [tu0, tv0, tu1, tv1] = tileUV(B.tiles[0]);
      const U = p => tu0 + (tu1 - tu0) * p / 16;  // 纹理列（0..16）
      const V = p => tv1 - (tv1 - tv0) * p / 16;  // 纹理行（自图顶 0..16）
      const su0 = U(7), su1 = U(9), svLo = V(16), svHi = V(6);   // 棍身+炭火 侧面区域
      const cu0 = U(7), cu1 = U(9), cv0 = V(8), cv1 = V(6);      // 顶面炭火区域
      const th = 0.7, sn = Math.sin(th), cs = Math.cos(th);      // 墙式倾角
      let P, D, Av, Bv; // P=基点，D=长度方向，Av/Bv=截面正交轴（半宽 1/16）
      if (t === TORCH) { P = [0.4375, 0, 0.4375]; D = [0, 1, 0]; Av = [1, 0, 0]; Bv = [0, 0, 1]; }
      else if (t === TORCH_PX) { P = [0.125, 0.0625, 0.5]; D = [sn, cs, 0]; Av = [0, 0, 1]; Bv = [cs, -sn, 0]; }
      else if (t === TORCH_NX) { P = [0.875, 0.0625, 0.5]; D = [-sn, cs, 0]; Av = [0, 0, 1]; Bv = [cs, sn, 0]; }
      else if (t === TORCH_PZ) { P = [0.5, 0.0625, 0.125]; D = [0, cs, sn]; Av = [1, 0, 0]; Bv = [0, -sn, cs]; }
      else { P = [0.5, 0.0625, 0.875]; D = [0, cs, -sn]; Av = [1, 0, 0]; Bv = [0, sn, cs]; }
      const len = 0.625, w2 = 0.0625;
      const corner = (bp, sA, sB) => [
        x + P[0] + D[0] * bp * len + Av[0] * sA * w2 + Bv[0] * sB * w2,
        y + P[1] + D[1] * bp * len + Av[1] * sA * w2 + Bv[1] * sB * w2,
        z + P[2] + D[2] * bp * len + Av[2] * sA * w2 + Bv[2] * sB * w2,
      ];
      const quadT = (c0, c1, c2, c3, u0, v0, u1, v1, sh) => {
        const vi = pos.length / 3;
        for (const cc of [c0, c1, c2, c3]) pos.push(cc[0], cc[1], cc[2]);
        for (let k2 = 0; k2 < 4; k2++) { shade.push(sh); skyl.push(sl2); blockl.push(bl2); }
        uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
        ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3, vi + 2, vi + 1, vi, vi + 3, vi + 2, vi); // 双面索引
      };
      const b1 = corner(0, -1, -1), b2 = corner(0, 1, -1), b3 = corner(0, 1, 1), b4 = corner(0, -1, 1);
      const q1 = corner(1, -1, -1), q2 = corner(1, 1, -1), q3 = corner(1, 1, 1), q4 = corner(1, -1, 1);
      quadT(b1, b2, q2, q1, su0, svLo, su1, svHi, 0.8);
      quadT(b2, b3, q3, q2, su0, svLo, su1, svHi, 0.8);
      quadT(b3, b4, q4, q3, su0, svLo, su1, svHi, 0.8);
      quadT(b4, b1, q1, q4, su0, svLo, su1, svHi, 0.8);
      quadT(q1, q2, q3, q4, cu0, cv0, cu1, cv1, 1.0); // 顶端炭火
      continue;
    }

    const waterTop = isWater && getB(wx, y + 1, wz) !== WATER;
    for (let f = 0; f < 6; f++) {
      const F = FACES[f];
      const nbid = getB(wx + F.n[0], y + F.n[1], wz + F.n[2]);
      if (isWater) { if (nbid !== AIR) continue; }
      else if (OPAQUE[nbid]) continue;
      else if (t === GLASS && nbid === GLASS) continue; // 玻璃相邻面剔除

      const P = isWater ? wpos : pos, S = isWater ? wshade : shade, SL = isWater ? wskyl : skyl, BL = isWater ? wblockl : blockl, U = isWater ? wuv : uv, I = isWater ? wind : ind;
      const [u0, v0, u1, v1] = tileUV(B.tiles[f]);
      const vi = P.length / 3;
      const ao = [1, 1, 1, 1], aol = [3, 3, 3, 3];
      const t1 = (F.axis + 1) % 3, t2 = (F.axis + 2) % 3;
      const bn = [wx + F.n[0], y + F.n[1], wz + F.n[2]];
      for (let k = 0; k < 4; k++) {
        const cc = F.c[k];
        let vy = y + cc[1];
        if (isWater && cc[1] === 1 && waterTop) vy = y + 0.875;
        P.push(x + cc[0], vy, z + cc[2]);
        let slv, blv;
        if (isWater) {
          const lv = getL(bn[0], bn[1], bn[2]);
          slv = LC_T[lv >> 4]; blv = LC_T[lv & 15];
        } else {
          const o1 = [bn[0], bn[1], bn[2]], o2 = o1.slice(), o3 = o1.slice();
          const d1 = cc[t1] ? 1 : -1, d2 = cc[t2] ? 1 : -1;
          o1[t1] += d1; o2[t2] += d2; o3[t1] += d1; o3[t2] += d2;
          const s1 = OPAQUE[getB(o1[0], o1[1], o1[2])];
          const s2 = OPAQUE[getB(o2[0], o2[1], o2[2])];
          const s3 = OPAQUE[getB(o3[0], o3[1], o3[2])];
          const l = (s1 && s2) ? 0 : 3 - (s1 + s2 + s3);
          aol[k] = l; ao[k] = AO_CURVE[l];
          const lv = vertLight(bn[0], bn[1], bn[2], o1, o2, o3);
          slv = lv[0]; blv = lv[1];
        }
        const sh = (t === GLOWSTONE) ? 1.0 : F.s * ao[k] * jit; // 荧石自发光
        S.push(sh); SL.push(slv); BL.push(blv);
        U.push(F.u[k][0] ? u1 : u0, F.u[k][1] ? v1 : v0);
      }
      if (aol[0] + aol[2] > aol[1] + aol[3]) I.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
      else I.push(vi + 1, vi + 2, vi + 3, vi + 1, vi + 3, vi);
    }
  }

  if (c.mesh) { scene.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; }
  if (c.wmesh) { scene.remove(c.wmesh); c.wmesh.geometry.dispose(); c.wmesh = null; }
  function makeMesh(p, sh_, sl_, bl_, u_, i_, mat, order) {
    if (!i_.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('shade', new THREE.Float32BufferAttribute(sh_, 1));
    g.setAttribute('skyl', new THREE.Float32BufferAttribute(sl_, 1));
    g.setAttribute('blockl', new THREE.Float32BufferAttribute(bl_, 1));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u_, 2));
    g.setIndex(i_);
    g.computeBoundingSphere(); // 包围球按实际顶点计算——固定球心在 H=512 世界会错误剔除地形（低头时地表消失）
    const m = new THREE.Mesh(g, mat);
    m.position.set(wx0, 0, wz0);
    m.matrixAutoUpdate = false; m.updateMatrix();
    m.renderOrder = order;
    scene.add(m);
    return m;
  }
  c.mesh = makeMesh(pos, shade, skyl, blockl, uv, ind, matOpaque, 0);
  c.wmesh = makeMesh(wpos, wshade, wskyl, wblockl, wuv, wind, matWater, 1);
}

/* ============================================================
   CHUNK STREAMING
============================================================ */
function refreshPending(pcx, pcz) {
  _setPending([]);
  for (let dz = -RD; dz <= RD; dz++) for (let dx = -RD; dx <= RD; dx++) {
    if (dx * dx + dz * dz > (RD + 0.5) * (RD + 0.5)) continue;
    pending.push([pcx + dx, pcz + dz, dx * dx + dz * dz]);
  }
  pending.sort((a, b) => a[2] - b[2]);
  _setPendingIdx(0); // 玩家跨区块后队列重排，游标归零
}
export const NEAR_R = 16; // 全精细渲染半径（区块）；更远处使用远景组网格
const FAR_GROUP = 8; // 远景组：8×8 区块（128×128 格）合并为 1 个 draw call
const farGroups = new Map(); // "gx,gz" → { mesh, wmesh, tier, dirty, gx, gz }
export function markFarDirty(cx, cz) {
  if (Math.hypot(cx - player.pos.x / 16, cz - player.pos.z / 16) <= NEAR_R + 2) return;
  const k = (cx >> 3) + ',' + (cz >> 3);
  let g = farGroups.get(k);
  if (!g) { g = { mesh: null, wmesh: null, tier: -1, dirty: true, gx: cx >> 3, gz: cz >> 3 }; farGroups.set(k, g); }
  g.dirty = true;
}
export function updateChunks(budgetMs, maxN) {
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  const pcKey = pcx + ',' + pcz;
  if (!pending || pcKey !== lastPC) { refreshPending(pcx, pcz); _setLastPC(pcKey); }
  const t0 = performance.now();
  let n = 0;
  // —— worker 结果泵：gen 完成的近景区块补光 + 网格派发 ——
  const sReady = streamReady();
  if (sReady) {
    const done = drainGenDone();
    for (const key of done) {
      const c = chunks.get(key);
      if (!c || !c.data) continue;
      const d2c = (c.cx - pcx) * (c.cx - pcx) + (c.cz - pcz) * (c.cz - pcz);
      if (d2c > NEAR_R * NEAR_R) continue;
      if (!c.light) relightRegion(c.cx, c.cz);
      if (!requestMesh(c, c.meshVer || 0)) meshQueuePush(key); // 邻域未就绪：排队重试
    }
    pumpMeshQueue(maxN);
  }
  // 游标扫描：已完成的条目永久跳过（而非每帧从头重扫数万条目），预算中断处续扫
  for (let pi = pendingIdx; pi < pending.length; pi++) {
    if (n >= maxN || performance.now() - t0 > budgetMs) break;
    const [cx, cz, d2] = pending[pi];
    const wantFar = d2 > NEAR_R * NEAR_R;
    const c = chunks.get(ckey(cx, cz));
    if (c && c.lodFar === wantFar) {
      if (wantFar) { _setPendingIdx(pi + 1); continue; } // 远景：由合并组网格负责
      if (c.mesh !== null || c.wmesh !== null) { _setPendingIdx(pi + 1); continue; } // 近景已建
    }
    // 无数据区块：缓存命中直接构建，否则 worker 异步生成（主线程同步生成仅作回退——物理到达时 getChunk 兜底）
    if (!c && sReady) {
      const key0 = ckey(cx, cz);
      if (inflightGenCount() < 16) {
        cacheGet(cx, cz).then((hit) => {
          if (chunks.has(key0) || !streamReady()) return;
          if (!hit) { if (inflightGenCount() < 16) requestGen(cx, cz); return; } // 未命中 → worker 生成
          const c2: any = { cx, cz, data: hit, light: null, mesh: null, wmesh: null,
            maxY: 0, tops: null, topType: null, bots: null, botType: null,
            lodFar: false, dataFreed: false, meshVer: 0, emitters: [] };
          const em = chunkEdits.get(key0);
          if (em) for (const [i2, t2] of em) c2.data[i2] = t2;
          computeTops(c2);
          chunks.set(key0, c2);
          const pcx2 = Math.floor(player.pos.x / 16), pcz2 = Math.floor(player.pos.z / 16);
          if (Math.max(Math.abs(cx - pcx2), Math.abs(cz - pcz2)) <= NEAR_R) stream.genDone.push(key0);
          markFarDirty(cx, cz);
        });
      }
      _setPendingIdx(pi + 1); n++; continue;
    }
    const cc = getChunk(cx, cz);
    if (wantFar) {
      // 进入远景：释放全网格与数据，标记所在组需要重建
      cc.lodFar = true;
      if (cc.mesh) { scene.remove(cc.mesh); cc.mesh.geometry.dispose(); cc.mesh = null; }
      if (cc.wmesh) { scene.remove(cc.wmesh); cc.wmesh.geometry.dispose(); cc.wmesh = null; }
      if (Math.sqrt(d2) > NEAR_R + 2 && cc.data !== null) cc.data = null;
      markFarDirty(cx, cz);
    } else {
      if (!cc.light) relightRegion(cx, cz); // 光照先行（近景需要）
      if (sReady) {
        // 网格派发 worker；邻域缺失时排队重试；派发后 180 帧仍未建网则同步兜底
        if (!requestMesh(cc, cc.meshVer || 0)) meshQueuePush(ckey(cx, cz));
        else if (cc.meshDispatched === undefined) cc.meshDispatched = frameNo;
        if ((!cc.mesh && !cc.wmesh) && cc.meshDispatched !== undefined && frameNo - cc.meshDispatched > 180) buildChunkMesh(cc);
      } else buildChunkMesh(cc);
      cc.lodFar = false;
      markFarDirty(cx, cz); // 该列从远景组中移除
      const ht = hzGroups.get((cx >> 4) + ',' + (cz >> 4));
      if (ht) ht.dirty = true; // 真实近景网格已建成：地平线瓦片才能剔除该列（防止交接空档）
    }
    _setPendingIdx(pi + 1);
    n++;
  }
  // 内存管理（每 8 帧批量执行一次，而非每帧全表扫描）：远于全精细半径 +2 的区块
  // 释放方块数据与光照数组（组网格/顶点高度/玩家编辑均保留；数据入 IndexedDB 缓存供重访）
  if ((frameNo & 7) === 0) {
    const nr2 = (NEAR_R + 2) * (NEAR_R + 2);
    for (const [cx, cz, d2] of pending) {
      if (d2 <= nr2) continue;
      const c = chunks.get(ckey(cx, cz));
      if (c && c.data !== null) { cachePut(cx, cz, c.data); c.data = null; }
      if (c && c.light) { c.light = null; c._lit = false; } // 光照数组较大：远景不保留，回到近景时由 relightRegion 重建
    }
  }
  // 远景组重建（预算内，按距离排序，优先近的）
  rebuildFarGroups(maxN);
  rebuildHorizonTiles(); // 地平线层：超出区块流送范围的解析高度壳（不生成区块数据）
  if ((frameNo & 63) === 0) {
    for (const c of chunks.values()) {
      const d = Math.max(Math.abs(c.cx - pcx), Math.abs(c.cz - pcz));
      if (d > UNLOAD) {
        if (c.mesh) { scene.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; }
        if (c.wmesh) { scene.remove(c.wmesh); c.wmesh.geometry.dispose(); c.wmesh = null; }
        if (c.data !== null) c.data = null; // 数据一并释放（编辑已记录，可重建）
        if (c.light) { c.light = null; c._lit = false; }
      }
    }
    // 组网格超视距释放
    for (const [k, g] of farGroups) {
      const gcx = g.gx * FAR_GROUP + FAR_GROUP / 2, gcz = g.gz * FAR_GROUP + FAR_GROUP / 2;
      const d = Math.max(Math.abs(gcx - pcx), Math.abs(gcz - pcz));
      if (d > UNLOAD + 8) {
        if (g.mesh) { scene.remove(g.mesh); g.mesh.geometry.dispose(); g.mesh = null; }
        if (g.wmesh) { scene.remove(g.wmesh); g.wmesh.geometry.dispose(); g.wmesh = null; }
        farGroups.delete(k);
      }
    }
  }
}
// 远景组构建：高度图壳（顶面 + ≤16 格高差侧壁 + 水面），中距离全采样 / 远距离 4 格采样
function buildFarGroup(g) {
  const originX = g.gx * FAR_GROUP * 16, originZ = g.gz * FAR_GROUP * 16;
  const gcx = g.gx * FAR_GROUP + FAR_GROUP / 2, gcz = g.gz * FAR_GROUP + FAR_GROUP / 2;
  const gd = Math.hypot(gcx - player.pos.x / 16, gcz - player.pos.z / 16);
  const tier = gd > RD + 4 ? 2 : (gd > NEAR_R + 2 ? 1 : 0);
  if (g.mesh) { scene.remove(g.mesh); g.mesh.geometry.dispose(); g.mesh = null; }
  if (g.wmesh) { scene.remove(g.wmesh); g.wmesh.geometry.dispose(); g.wmesh = null; }
  g.dirty = false; g.tier = tier;
  if (tier === 0) return; // 全近景：成员由全精细网格负责
  const step = tier === 1 ? 2 : 4;
  const pos = [], shade = [], skyl = [], blockl = [], uv = [], ind = [];
  const wpos = [], wshade = [], wskyl = [], wblockl = [], wuv = [], wind = [];
  for (let lx = 0; lx < FAR_GROUP; lx++) for (let lz = 0; lz < FAR_GROUP; lz++) {
    const cx = g.gx * FAR_GROUP + lx, cz = g.gz * FAR_GROUP + lz;
    const c = chunks.get(ckey(cx, cz));
    if (!c || !c.tops || !c.lodFar) continue; // 近景成员由全精细网格负责
    for (let x = 0; x < 16; x += step) for (let z = 0; z < 16; z += step) {
      const ti = x + z * 16;
      const top = c.tops[ti]; if (top <= 0) continue;
      const t = c.topType[ti]; if (!t) continue;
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
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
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
        const BB = BLOCKS[c.botType[ti]] || B;
        const [bu0, bv0, bu1, bv1] = tileUV(BB.tiles[3] !== undefined ? BB.tiles[3] : BB.tiles[2]);
        const vi3 = pos.length / 3;
        pos.push(lxg, bot, lzg, lxg, bot, lzg + step, lxg + step, bot, lzg + step, lxg + step, bot, lzg);
        for (let k2 = 0; k2 < 4; k2++) { shade.push(0.5 * jit); skyl.push(1); blockl.push(0); }
        uv.push(bu0, bv0, bu1, bv0, bu1, bv1, bu0, bv1);
        ind.push(vi3, vi3 + 1, vi3 + 2, vi3, vi3 + 2, vi3 + 3);
      }
    }
  }
  function mkFar(p, sh_, sl_, bl_, u_, i_, mat, order) {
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
  g.mesh = mkFar(pos, shade, skyl, blockl, uv, ind, matHorizon, 0);
  g.wmesh = mkFar(wpos, wshade, wskyl, wblockl, wuv, wind, matWater, 1);
  // 远景组网格已建成：其覆盖的地平线瓦片才可剔除重复列（重建在预算内进行，避免交接空档）
  for (let hx = (g.gx * FAR_GROUP) >> 4, hxEnd = (g.gx * FAR_GROUP + FAR_GROUP - 1) >> 4; hx <= hxEnd; hx++)
    for (let hz = (g.gz * FAR_GROUP) >> 4, hzEnd = (g.gz * FAR_GROUP + FAR_GROUP - 1) >> 4; hz <= hzEnd; hz++) {
      const ht = hzGroups.get(hx + ',' + hz);
      if (ht) ht.dirty = true;
    }
}
function rebuildFarGroups(maxN) {
  const dirty = [];
  for (const [k, g] of farGroups) {
    const gcx = g.gx * FAR_GROUP + FAR_GROUP / 2, gcz = g.gz * FAR_GROUP + FAR_GROUP / 2;
    const d = Math.hypot(gcx - player.pos.x / 16, gcz - player.pos.z / 16);
    if (d > RD + 8) { // 组远超视距：释放
      if (g.mesh) { scene.remove(g.mesh); g.mesh.geometry.dispose(); g.mesh = null; }
      if (g.wmesh) { scene.remove(g.wmesh); g.wmesh.geometry.dispose(); g.wmesh = null; }
      farGroups.delete(k);
      continue;
    }
    // 采样档位随距离变化时标记重建
    const tier = d > RD + 4 ? 2 : (d > NEAR_R + 2 ? 1 : 0);
    if (g.tier !== -1 && g.tier !== tier) g.dirty = true;
    if (g.dirty) dirty.push([d, k, g]);
  }
  dirty.sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < Math.min(maxN, dirty.length); i++) buildFarGroup(dirty[i][2]);
}

/* ============================================================
   地平线层（HORIZON LOD）
   覆盖 RD .. 1.5×RD 的远景：完全不生成区块数据，直接按步长采样
   heightAt / biomeAt（纯解析函数，结果与真实地形一致），再把各大
   巨构以简化剪影叠加（与真实生成器共用同一批 Center 定位函数，并
   同步跳过出生点 220 格保护区），因此 2-3km 外依然能看到山脉与
   建筑的全貌，而开销只有每瓦片几百次噪声求值。
============================================================ */
const HZ_CELL = 16; // 地平线瓦片：16×16 区块（256×256 格）合并为 1 个 draw call
const hzGroups = new Map(); // "hx,hz" → { mesh, wmesh, hx, hz }
const matHorizon = makeTerrainMat(1, false, THREE.DoubleSide, false); // 双面：剪影侧壁无论朝向都可见
// 地面巨构剪影：g = 区域网格尺寸（与 worldgen 一致），stamp 返回 [顶部y, 材质] 或 null
const HZ_STRUCTS = [
  { g: 160, fn: villageCenter, stamp: (c, wx, wz) => Math.hypot(wx - c.x, wz - c.z) < 26 ? [c.h + 9, PLANKS] : null },
  { g: 96, fn: ruinCenter, stamp: (c, wx, wz) => Math.hypot(wx - c.x, wz - c.z) < 12 ? [c.h + 7, COBBLE] : null },
  { g: 144, fn: pyramidCenter, stamp: (c, wx, wz) => { const d = Math.hypot(wx - c.x, wz - c.z); return d < 29 ? [c.h + 30 * (1 - d / 29) + 2, SANDSTONE] : null; } },
  { g: 96, fn: circleCenter, stamp: (c, wx, wz) => Math.hypot(wx - c.x, wz - c.z) < 17 ? [c.h + 10, STONE_BRICKS] : null },
  { g: 128, fn: wizardCenter, stamp: (c, wx, wz) => Math.hypot(wx - c.x, wz - c.z) < 7 ? [c.h + 50, COBBLE] : null },
  { g: 320, fn: citadelCenter, stamp: (c, wx, wz) => {
      const dx = Math.abs(wx - c.x), dz = Math.abs(wz - c.z), md = Math.max(dx, dz), d = Math.hypot(dx, dz);
      if (d < 22) return [c.h + 70, STONE_BRICKS];          // 国王塔
      if (md >= 86 && md <= 96) return [c.h + 18, STONE_BRICKS]; // 城墙环
      return null;
    } },
  { g: 320, fn: colossusCenter, stamp: (c, wx, wz) => Math.hypot(wx - c.x, wz - c.z) < 24 ? [c.h + 147, STONE] : null },
  { g: 288, fn: zigguratCenter, stamp: (c, wx, wz) => { const d = Math.hypot(wx - c.x, wz - c.z); return d < 200 ? [c.h + (Math.min(7, ((200 - d) / 25) | 0) + 1) * 12, SANDSTONE] : null; } },
  { g: 192, fn: wonderCenter, stamp: (c, wx, wz) => {
      const d = Math.hypot(wx - c.x, wz - c.z);
      const rv = hash2(c.x, c.z, SEED ^ 0x77a1);
      if (d < 12) return [c.h + 200 + rv * 140, QUARTZ]; // 中央巨塔（高度随种子变化）
      for (const [ox, oz] of [[80, 0], [-80, 0], [0, 80], [0, -80]]) {
        if (Math.hypot(wx - c.x - ox, wz - c.z - oz) < 9) return [c.h + 130 + rv * 90, QUARTZ];
      }
      return d < 48 ? [c.h + 24, QUARTZ] : null; // 悬浮圆盘
    } },
  { g: 512, fn: crystalCenter, stamp: (c, wx, wz) => {
      const d = Math.hypot(wx - c.x, wz - c.z);
      if (d >= 200) return null;
      const r = hash2((wx / 16) | 0, (wz / 16) | 0, SEED ^ 0xc9f1);
      return (d < 200 && r < 0.28) ? [c.h + 80 + r * 320, DIAMOND_BLOCK] : null;
    } },
];
// 悬浮巨构：以独立盒体附加（高度图壳无法表达悬空结构）；真实区块生成后自动消失
const HZ_FLOAT = [
  { g: 200, fn: skyCenter, boxes: c => [[c.x - 22, c.iy - 10, c.z - 22, c.x + 22, c.iy + 2, c.z + 22, QUARTZ, QUARTZ]] },
  { g: 448, fn: continentCenter, boxes: c => [[c.x - c.R, c.topY - 24, c.z - c.R, c.x + c.R, c.topY, c.z + c.R, GRASS, STONE]] },
  { g: 400, fn: ringCenter, boxes: c => {
      const out = [];
      for (let k = 0; k < 12; k++) {
        const a = k / 12 * Math.PI * 2, cx0 = c.x + Math.cos(a) * 110, cz0 = c.z + Math.sin(a) * 110;
        out.push([cx0 - 28, c.y - 5, cz0 - 28, cx0 + 28, c.y + 5, cz0 + 28, QUARTZ, QUARTZ]);
      }
      return out;
    } },
];
function hzBox(x0, y0, z0, x1, y1, z1, topTile, sideTile, buf) {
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
function buildHorizonTile(t) {
  // 自适应步长：中距离带（最显眼、真实网格尚未流送到）用 8 格细采样，更远用 16 格
  const gd = Math.hypot(t.hx * HZ_CELL + HZ_CELL / 2 - player.pos.x / 16, t.hz * HZ_CELL + HZ_CELL / 2 - player.pos.z / 16);
  const step = (gd > NEAR_R + 4 && gd < RD + 4) ? 8 : 16;
  const N = 256 / step;
  const originX = t.hx * HZ_CELL * 16, originZ = t.hz * HZ_CELL * 16;
  const NP = N + 1;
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
  // 覆盖图：该采样列是否已由真实网格（近景网格 / 已建成的远景组）渲染。
  // 仅当真实网格确实存在时才让位，杜绝"数据已生成、网格未建"的交接空档（中间空白带）。
  const cov = new Uint8Array(NP * NP);
  for (let iz = 0; iz < NP; iz++) for (let ix = 0; ix < NP; ix++) {
    const ccx = t.hx * HZ_CELL + ((ix * step) >> 4), ccz = t.hz * HZ_CELL + ((iz * step) >> 4);
    const cc = chunks.get(ckey(ccx, ccz));
    if (!cc || !cc.tops) continue;
    let covered = false;
    if (!cc.lodFar) covered = !!(cc.mesh || cc.wmesh);
    else {
      const g2 = farGroups.get((ccx >> 3) + ',' + (ccz >> 3));
      covered = !!(g2 && !g2.dirty && (g2.mesh || g2.wmesh));
    }
    if (covered) cov[ix + iz * NP] = 1;
  }
  const pos = [], shade = [], skyl = [], blockl = [], uv = [], ind = [];
  const wpos = [], wshade = [], wskyl = [], wblockl = [], wuv = [], wind = [];
  const buf = { pos, shade, skyl, blockl, uv, ind };
  for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) {
    const i = ix + iz * NP;
    const top = gh[i], t2 = gt[i];
    const wx = originX + ix * step, wz = originZ + iz * step;
    const lxg = wx - originX, lzg = wz - originZ;
    if (!cov[i]) {
      // 水面（未被剪影抬升的纯地形水域）：比真实水面低 0.375，真实网格覆盖后不闪面
      if (top < SEA && top === base[i] && gh[i + 1] < SEA && gh[i + NP] < SEA && gh[i + NP + 1] < SEA) {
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
    for (const [dx, dz] of [[1, 0], [0, 1]]) {
      const ni = (ix + dx) + (iz + dz) * NP;
      const nTop = gh[ni];
      if (nTop >= top) continue;
      if (cov[i] && cov[ni]) continue; // 两列都是真实网格：边界由真实网格负责
      const B = BLOCKS[t2] || BLOCKS[GRASS];
      const jit = 0.94 + hash2(wx * 3, wz * 7, SEED) * 0.06;
      const [su0, sv0, su1, sv1] = tileUV(B.tiles[0]);
      const vi2 = pos.length / 3;
      const yLo = nTop + 0.5, yHi = top + 0.5;
      if (dx === 1) {
        pos.push(lxg + step, yLo, lzg, lxg + step, yLo, lzg + step, lxg + step, yHi, lzg + step, lxg + step, yHi, lzg);
      } else {
        pos.push(lxg + step, yLo, lzg + step, lxg, yLo, lzg + step, lxg, yHi, lzg + step, lxg + step, yHi, lzg + step);
      }
      for (let k = 0; k < 4; k++) { shade.push(0.72 * jit); skyl.push(1); blockl.push(0); }
      uv.push(su0, sv0, su1, sv0, su1, sv1, su0, sv1);
      ind.push(vi2, vi2 + 1, vi2 + 2, vi2, vi2 + 2, vi2 + 3);
    }
  }
  // 悬浮巨构盒体（天空之城 / 浮空大陆 / 巨环）：下方已有真实区块数据时跳过（真实网格接管）
  for (const ft of HZ_FLOAT) {
    const r0x = Math.floor((originX - 420) / ft.g), r1x = Math.floor((originX + 256 + 420) / ft.g);
    const r0z = Math.floor((originZ - 420) / ft.g), r1z = Math.floor((originZ + 256 + 420) / ft.g);
    for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
      const c = ft.fn(rx, rz);
      if (!c || Math.hypot(c.x - SPAWN.x, c.z - SPAWN.z) <= 220) continue;
      const cc2 = chunks.get(ckey(c.x >> 4, c.z >> 4));
      if (cc2 && cc2.tops) continue;
      for (const b of ft.boxes(c)) {
        hzBox(b[0] - originX, b[1], b[2] - originZ, b[3] - originX, b[4], b[5] - originZ, b[6], b[7], buf);
      }
    }
  }
  if (t.mesh) { scene.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh = null; }
  if (t.wmesh) { scene.remove(t.wmesh); t.wmesh.geometry.dispose(); t.wmesh = null; }
  function mkHz(p, sh_, sl_, bl_, u_, i_, mat, order) {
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
  t.mesh = mkHz(pos, shade, skyl, blockl, uv, ind, matHorizon, 0);
  t.wmesh = mkHz(wpos, wshade, wskyl, wblockl, wuv, wind, matWater, 1);
}
function rebuildHorizonTiles() {
  const hr = RD * 2; // 地平线覆盖 2×RD（解析层无区块生成成本，铺满整个远景）
  const pcx = player.pos.x / 16, pcz = player.pos.z / 16;
  const hx0 = Math.floor((pcx - hr) / HZ_CELL), hx1 = Math.floor((pcx + hr) / HZ_CELL);
  const hz0 = Math.floor((pcz - hr) / HZ_CELL), hz1 = Math.floor((pcz + hr) / HZ_CELL);
  const want = new Set();
  const todo = []; // [距离, hx, hz, 已建瓦片或 null]
  for (let hz = hz0; hz <= hz1; hz++) for (let hx = hx0; hx <= hx1; hx++) {
    const d = Math.hypot(hx * HZ_CELL + HZ_CELL / 2 - pcx, hz * HZ_CELL + HZ_CELL / 2 - pcz);
    if (d > hr + HZ_CELL / 2) continue;
    want.add(hx + ',' + hz);
    const ex = hzGroups.get(hx + ',' + hz);
    if (!ex || ex.dirty) todo.push([d, hx, hz, ex || null]);
  }
  for (const [k, t] of hzGroups) { // 移出范围的瓦片释放
    if (want.has(k)) continue;
    if (t.mesh) { scene.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh = null; }
    if (t.wmesh) { scene.remove(t.wmesh); t.wmesh.geometry.dispose(); t.wmesh = null; }
    hzGroups.delete(k);
  }
  if (!todo.length) return;
  todo.sort((a, b) => a[0] - b[0]); // 纯距离优先：玩家身边的脏瓦片必须立即重建（新瓦片在远处，晚几帧无碍）
  const t0 = performance.now();
  let nNew = 0, nDirty = 0;
  for (const [, hx, hz, ex] of todo) { // 新瓦片 ≤4/帧；脏瓦片（剔除已覆盖列）≤3/帧；总预算封顶
    if (ex ? nDirty >= 3 : nNew >= 4) continue;
    if (performance.now() - t0 > 7) break;
    const t = ex || { hx, hz, mesh: null, wmesh: null };
    buildHorizonTile(t);
    t.dirty = false;
    hzGroups.set(hx + ',' + hz, t);
    if (ex) nDirty++; else nNew++;
  }
}
