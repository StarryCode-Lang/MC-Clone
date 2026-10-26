/* 我的世界 — 网页版
 * 箱子开盖动画（C02）：独立于区块贪心网格的小网格，只为「当前打开的那一个箱子」渲染。
 *
 * 为什么不做成方块状态：区块网格是贪心合并的静态几何，逐帧旋转的盖子无法合并进去；
 * 单独一个 Group（6 面盖 + 1 面内部暗面，共 7 个四边形）比让整块区块反复重建便宜得多。
 * 光照沿用地形材质（shade/skyl/blockl 顶点属性 + 图集），所以昼夜与火把亮度自动一致。
 */
import * as THREE from 'three';
import { atlasTex } from './atlas';
import { tileUV } from './tileuv';
import { LC_T } from './blocks';
import { chestFrontDir } from './blocktables';
import { scene } from './render';
import { getLightRaw } from './lighting';
import { matFurniture } from './mesher_materials';

type V3 = [number, number, number];

/* 盖子局部空间：铰链在原点，盖面沿 +z 伸出，厚度 0..0.12
   小箱子：0.88 见方（比方块小 0.06，避免与相邻方块共面）。
   大箱子（官方 Large chest）：横向跨两格，总宽 2.0 − 0.12 = 1.88，即半宽 0.94。 */
const LID_W = 0.44;        // 小箱子半宽
const LID_W_WIDE = 0.94;   // 大箱子半宽（两格宽）
const LID_H = 0.12;
const LID_D = 0.88;
const HINGE_Y = 0.86; // 盖底相对方块底面
const OPEN_ANGLE = 1.45; // 打开约 83°

function emitQuadUV(
  pos: number[], uv: number[], shade: number[], ind: number[],
  corners: V3[], u0: number, v0: number, u1: number, v1: number, sh: number,
) {
  const vi = pos.length / 3;
  for (const c of corners) pos.push(c[0], c[1], c[2]);
  uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
  for (let k = 0; k < 4; k++) shade.push(sh);
  ind.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
}

function emitQuad(
  pos: number[], uv: number[], shade: number[], ind: number[],
  corners: V3[], tile: number, sh: number,
) {
  const [u0, v0, u1, v1] = tileUV(tile);
  emitQuadUV(pos, uv, shade, ind, corners, u0, v0, u1, v1, sh);
}

function finish(pos: number[], uv: number[], shade: number[], ind: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('shade', new THREE.Float32BufferAttribute(shade, 1));
  const n = pos.length / 3;
  const skyl = new Float32Array(n).fill(1);
  const blockl = new Float32Array(n);
  g.setAttribute('skyl', new THREE.BufferAttribute(skyl, 1));
  g.setAttribute('blockl', new THREE.BufferAttribute(blockl, 1));
  g.setIndex(ind);
  g.computeBoundingSphere();
  return { geo: g, skyl, blockl };
}

/* —— 盖子：顶面 33 / 正面（锁扣）31 / 其余 32 ——
 * 大箱子宽盖（split）：盖面沿接缝分成左右两半 UV，各自取贴图半区——顶面左半取 33 左半、
 * 右半取 33 右半（纹理中央十字带正好落在接缝上，读作官方大箱盖的中缝）；
 * 正面左半用无锁扣图块 103、右半用带锁扣 31 整格（官方双箱正面只有观察者右侧一半带锁扣；
 * 锁扣居中于 31，取半区会把锁扣切成两半，故两半各用整格）。局部 +x = 观察者右侧。 */
function buildLid(halfW: number, split = false) {
  const pos: number[] = [], uv: number[] = [], shade: number[] = [], ind: number[] = [];
  const x0 = -halfW, x1 = halfW, y0 = 0, y1 = LID_H, z0 = 0, z1 = LID_D;
  if (!split) {
    emitQuad(pos, uv, shade, ind, [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], 33, 1.0);   // 顶
    emitQuad(pos, uv, shade, ind, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], 31, 0.8);   // +z（正面锁扣）
  } else {
    const [tu0, tv0, tu1, tv1] = tileUV(33);
    const vm = tv0 + (tv1 - tv0) / 2; // 顶面 UV-v ↔ 局部 x（左半 v∈[v0,vm]、右半 v∈[vm,v1]）
    emitQuadUV(pos, uv, shade, ind, [[x0, y1, z0], [x0, y1, z1], [0, y1, z1], [0, y1, z0]], tu0, tv0, tu1, vm, 1.0); // 顶·左
    emitQuadUV(pos, uv, shade, ind, [[0, y1, z0], [0, y1, z1], [x1, y1, z1], [x1, y1, z0]], tu0, vm, tu1, tv1, 1.0); // 顶·右
    emitQuad(pos, uv, shade, ind, [[x0, y0, z1], [0, y0, z1], [0, y1, z1], [x0, y1, z1]], 103, 0.8); // 正面·左（无锁扣）
    emitQuad(pos, uv, shade, ind, [[0, y0, z1], [x1, y0, z1], [x1, y1, z1], [0, y1, z1]], 31, 0.8);  // 正面·右（锁扣）
  }
  emitQuad(pos, uv, shade, ind, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], 32, 0.5);   // 底
  emitQuad(pos, uv, shade, ind, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], 32, 0.6);   // +x
  emitQuad(pos, uv, shade, ind, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], 32, 0.6);   // -x
  emitQuad(pos, uv, shade, ind, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], 32, 0.8);   // -z（铰链端）
  return finish(pos, uv, shade, ind);
}

/* —— 内部暗面：盖子上抬后遮住方块顶面，读作「箱内」—— */
function buildInner(halfW: number) {
  const pos: number[] = [], uv: number[] = [], shade: number[] = [], ind: number[] = [];
  const iw = halfW - 0.02, y = 1.002 - HINGE_Y, z0 = 0.02, z1 = LID_D - 0.02;
  emitQuad(pos, uv, shade, ind, [[-iw, y, z0], [-iw, y, z1], [iw, y, z1], [iw, y, z0]], 32, 0.42);
  return finish(pos, uv, shade, ind);
}
const lidBuilt = buildLid(LID_W);
const lidBuiltWide = buildLid(LID_W_WIDE, true); // 宽盖：接缝分半 UV + 正面 103/31
const innerBuilt = buildInner(LID_W);
const innerBuiltWide = buildInner(LID_W_WIDE);
const ALL_BUILT = [lidBuilt, lidBuiltWide, innerBuilt, innerBuiltWide];

const root = new THREE.Group();
root.rotation.order = 'YXZ'; // 先按朝向偏航，再绕铰链抬起
root.visible = false;
root.frustumCulled = false;
const lidMesh = new THREE.Mesh(lidBuilt.geo, matFurniture);
lidMesh.renderOrder = 3;
lidMesh.frustumCulled = false;
const innerMesh = new THREE.Mesh(innerBuilt.geo, matFurniture);
innerMesh.renderOrder = 3;
innerMesh.frustumCulled = false;
innerMesh.visible = false;
root.add(lidMesh, innerMesh);
scene.add(root);

let curWide = false; // 当前渲染的是否为宽盖（大箱子）
let target = 0;   // 0 = 关、1 = 开
let cur = 0;      // 当前开合进度（0..1）
let active = false;

/** 让盖子出现在指定箱子上并开始打开（同一时刻只渲染一个箱子）。
 *  partner 非空时用宽盖（大箱子），铰链落在两格接缝的背侧。 */
export function showChestLid(x: number, y: number, z: number, blockId: number, partner?: [number, number, number] | null) {
  const [fx, fz] = chestFrontDir(blockId);
  const wide = !!partner;
  const cx = wide ? (x + partner![0]) / 2 + 0.5 : x + 0.5;
  const cz = wide ? (z + partner![2]) / 2 + 0.5 : z + 0.5;
  curWide = wide;
  lidMesh.geometry = (wide ? lidBuiltWide : lidBuilt).geo;
  innerMesh.geometry = (wide ? innerBuiltWide : innerBuilt).geo;
  root.position.set(cx - fx * LID_W, y + HINGE_Y, cz - fz * LID_W);
  root.rotation.y = Math.atan2(fx, fz);
  // 光照取方块自身的光照值（与地形顶点属性同一条 0.8^(15-l) 曲线）
  const raw = getLightRaw(x, y, z);
  const sky = LC_T[raw >> 4], blk = LC_T[raw & 15];
  for (const built of ALL_BUILT) {
    built.skyl.fill(sky);
    built.blockl.fill(blk);
    const g = built.geo;
    (g.attributes.skyl as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.blockl as THREE.BufferAttribute).needsUpdate = true;
  }
  root.visible = true;
  active = true;
  target = 1;
}

/** 请求合盖；动画结束后自动隐藏。 */
export function hideChestLid() {
  if (!active) return;
  target = 0;
}

/** 每帧推进开合动画（不受暂停影响：容器界面打开时世界暂停，但盖子要动）。 */
export function updateChestLid(dt: number) {
  if (!active) return;
  const k = Math.min(1, dt * 13);
  cur += (target - cur) * k;
  if (target === 1 && cur > 0.995) cur = 1;
  if (target === 0 && cur < 0.01) {
    cur = 0;
    root.visible = false;
    active = false;
    innerMesh.visible = false;
    lidMesh.rotation.x = 0;
    return;
  }
  lidMesh.rotation.x = -cur * OPEN_ANGLE;
  innerMesh.visible = cur > 0.3;
}

/** 当前开盖状态（测试钩子）：visible=是否渲染、open=0..1 开合进度。 */
export function chestLidState() {
  return { visible: root.visible, open: cur, active, wide: curWide };
}
