import { itemSpriteGeometry, itemSpriteMaterial } from './creative';
import { isPlant } from './blocks';
/* 我的世界 — 网页版
 * 特效（粒子 / 燃烧烟雾 / 掉落物 / 火苗 / 气泡 / 动态点光）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import * as THREE from 'three';
import { PointsNodeMaterial } from 'three/webgpu'; // R65 粒子生命周期：PointsNodeMaterial.sizeNode 才支持逐粒子大小（WebGPU/WebGL2 双后端）
import { attribute } from 'three/tsl';
import { EYE, PH, PW, curBright, reducedMotion, creative, flying, END_WORLD, _setFallDist } from './config';
import { AIR, CANDLE, TORCH, TNT, IT_DISC, IT_DISC_CAT, IT_TRIDENT, IT_ARROW, IT_FIREWORK_2, IT_FIREWORK_3, IT_ELYTRA, END_CRYSTAL, ITEMS, isBlockItem, isItem, isTorch, PORTAL_GATE, END_PORTAL_TILE, COBWEB, IT_ENDER_EYE } from './blocks';
import { EYE_SPEED, EYE_HOVER_SECONDS, EYE_BREAK_CHANCE } from './rules/end_rules'; // 第12波：末影之眼飞行/破碎端点
import { tileAvg } from './atlas';
import { hash2 } from './noise'; // R71 传送门粒子确定性相位（禁 Math.random 口径）
import { chunks, ckey, getBlock, setBlock } from './world';
import { matOpaque, uLightsUniform } from './mesher';
import { camera, scene } from './render';
import { isSolid, player } from './player';
import { addItem, addItemsPartial, blockGeo, freeCapacityFor } from './inventory';
import { killMob, mobs, spawnMobAt } from './entities';
import { addEffect, effectRemaining } from './effects';
import { armorSlots } from './armor';
import { critArrowBonus } from './enchants'; // 第5波官方暴击箭额外伤害公式（纯函数）
import { spawnOrbs } from './orbs'; // D113 经验瓶落地（与 entities 同模式：entities→orbs→fx 循环已存在，运行期调用安全）
import { camDir } from './interaction';
import { playNoise, playTone, sndHurt, sndMobAt, scheduleThunder } from './audio';
import { damage } from './survival';
import { achvChanneling, achvLoyaltyReturn, achvSniper, achvTippedHit } from './achievements';
/** R12-D 穿刺适用名单（官方 Aquatic：鱿鱼/守卫者/溺尸；本项目水生名单近似）。 */
const AQUATIC_MOBS = new Set(['squid', 'guardian', 'drowned']);
import { wCur } from './weather';
import { hitTargetBlock } from './redstone_ext'; // D613 目标方块命中脉冲
import { GHAST, GHAST_FIREBALL } from './mobrules'; // 第10波：恶魂火球爆炸/反弹口径


/* ============================================================
   PARTICLES（固定容量池）
   为什么不每次 burst 都 new Points：three 的 WebGPURenderer 会为每个
   Points/Mesh 建一条 RenderObject 并挂在 LightsNode 上，dispose 几何只释放
   GPU 资源，JS 对象仍然可达 —— 反复破坏方块会让堆单调增长（2026-10-22 长测定位）。
   这里改成三个固定容量的顶点色 Points 池，粒子在数组里轮转，稳态零分配。
============================================================ */
interface ParticlePool {
  readonly n: number;
  readonly geo: THREE.BufferGeometry;
  readonly pos: Float32Array;
  readonly col: Float32Array;
  readonly vel: Float32Array;
  readonly life: Float32Array;
  readonly maxLife: Float32Array; // R65 发射时寿命快照（life 比例 = life/maxLife 驱动渐变）
  readonly base: Float32Array;    // R65 发射时颜色快照（每帧按衰减系数回写 col）
  readonly scale: Float32Array;   // R65 逐粒子大小（geometry 'aScale' 属性，sizeNode 读取）
  readonly gravMul: Float32Array; // R71 逐粒子重力乘数（1 = 池默认，<0 = 浮力上升）
  readonly gravity: number;
  cursor: number;
  live: number;
}
const PARTICLE_FAR = -4096; // 死亡粒子停放到远平面外（与燃烧烟雾同一约定）
/* —— R65 粒子生命周期渐变（life 比例 r = life/maxLife 驱动）——
 * 大小：scale = SIZE_FLOOR + (1-SIZE_FLOOR)·r（出生满大，随寿命线性缩到地板）；
 * 颜色：col = base × (FADE_FLOOR + (1-FADE_FLOOR)·r)（临终变暗，与缩小叠加成消散感）。
 * 逐粒子大小走 PointsNodeMaterial.sizeNode = attribute('aScale')（WebGPU 点元语只有 1px，
 * three 在 NodeMaterial 内做四边形展开——sizeNode 语义是「替换」material.size，
 * 所以 aScale 直接以与 material.size 相同的单位写入）。 */
export const PARTICLE_SIZE_FLOOR = 0.35;
export const PARTICLE_FADE_FLOOR = 0.3;
function makeParticlePool(n: number, size: number, gravity: number, opacity = 1): ParticlePool {
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const scale = new Float32Array(n); // 0 = 未发射/已死（停放在远平面外，不可见）
  for (let i = 0; i < n; i++) pos[i * 3 + 1] = PARTICLE_FAR;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aScale', new THREE.BufferAttribute(scale, 1));
  const mat = new PointsNodeMaterial({
    size, vertexColors: true, transparent: opacity < 1, opacity, depthWrite: opacity >= 1,
  });
  mat.sizeNode = attribute('aScale');
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false; // 粒子散布全场且动态回收，包围球无意义
  scene.add(pts);
  return { n, geo, pos, col, vel: new Float32Array(n * 3), life: new Float32Array(n), maxLife: new Float32Array(n), base: new Float32Array(n * 3), scale, gravMul: new Float32Array(n), gravity, cursor: 0, live: 0 };
}
const burstPool = makeParticlePool(240, 0.14, 18);
const eatPool = makeParticlePool(32, 0.08, 18);
const bubblePool = makeParticlePool(48, 0.09, 0);
const flameFxPool = makeParticlePool(64, 0.11, -1.8); // 负重力 = 上升（熔炉火苗）
const _pc = new THREE.Color();
function emitParticle(
  pool: ParticlePool, x: number, y: number, z: number,
  vx: number, vy: number, vz: number, life: number, colorHex: number,
  /** R71 重力乘数：1 = 池默认重力，0 = 失重漂浮，<0 = 浮力（持续上升）。 */
  gravityMul = 1,
) {
  const i = pool.cursor;
  pool.cursor = (i + 1) % pool.n;
  if (pool.life[i] <= 0) pool.live++; // 覆盖仍在飞的粒子时存活数不变
  const j = i * 3;
  pool.pos[j] = x; pool.pos[j + 1] = y; pool.pos[j + 2] = z;
  pool.vel[j] = vx; pool.vel[j + 1] = vy; pool.vel[j + 2] = vz;
  _pc.setHex(colorHex).multiplyScalar(Math.max(0.3, curBright));
  pool.col[j] = _pc.r; pool.col[j + 1] = _pc.g; pool.col[j + 2] = _pc.b;
  pool.base[j] = _pc.r; pool.base[j + 1] = _pc.g; pool.base[j + 2] = _pc.b;
  pool.life[i] = life;
  pool.maxLife[i] = life;
  pool.gravMul[i] = gravityMul;
  pool.scale[i] = 1; // 出生满大，之后由 updatePool 按 life 比例渐变
  (pool.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
}
function updatePool(pool: ParticlePool, dt: number) {
  if (pool.live <= 0) return;
  const { pos, vel, life, maxLife, scale, base, col, n } = pool;
  let live = 0;
  let faded = false;
  for (let i = 0; i < n; i++) {
    if (life[i] <= 0) continue;
    life[i] -= dt;
    const j = i * 3;
    if (life[i] <= 0) { pos[j + 1] = PARTICLE_FAR; scale[i] = 0; continue; }
    vel[j + 1] -= pool.gravity * pool.gravMul[i] * dt; // R71：逐粒子重力乘数（<0 = 浮力上升）
    pos[j] += vel[j] * dt;
    pos[j + 1] += vel[j + 1] * dt;
    pos[j + 2] += vel[j + 2] * dt;
    // R65 生命周期渐变：r = 剩余寿命比例（1 → 0），大小收缩 + 颜色变暗
    const r = maxLife[i] > 0 ? life[i] / maxLife[i] : 0;
    scale[i] = PARTICLE_SIZE_FLOOR + (1 - PARTICLE_SIZE_FLOOR) * r;
    const f = PARTICLE_FADE_FLOOR + (1 - PARTICLE_FADE_FLOOR) * r;
    col[j] = base[j] * f; col[j + 1] = base[j + 1] * f; col[j + 2] = base[j + 2] * f;
    faded = true;
    live++;
  }
  pool.live = live;
  (pool.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  if (faded) (pool.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  (pool.geo.attributes.aScale as THREE.BufferAttribute).needsUpdate = true;
}
export function spawnParticles(bx: number, by: number, bz: number, tile: number, gravity = 1) { burst(bx, by, bz, tileAvg[tile] ?? 0x888888, gravity); }
/** 进食粒子：嘴部附近少量食物碎屑（官方 Food：食物粒子从玩家嘴部生成） */
export function spawnEatParticles(x: number, y: number, z: number, colorHex: number) {
  for (let i = 0; i < 4; i++) {
    emitParticle(eatPool,
      x + (Math.random() - 0.5) * 0.26, y + (Math.random() - 0.5) * 0.18, z + (Math.random() - 0.5) * 0.26,
      (Math.random() - 0.5) * 0.9, Math.random() * 0.6 - 0.15, (Math.random() - 0.5) * 0.9,
      0.3 + Math.random() * 0.2, colorHex);
  }
}
/** 爆破粒子 burst：gravity = 逐粒子重力乘数（1 = 池默认 18 下坠——爆炸碎片抛物线；<0 = 浮力）。
 *  R71 起 spawnParticles/burst 均带此参数（默认 1，既有调用零改动）。 */
export function burst(x: number, y: number, z: number, colorHex: number, gravity = 1) {
  for (let i = 0; i < 14; i++) {
    emitParticle(burstPool,
      x + 0.15 + Math.random() * 0.7, y + 0.15 + Math.random() * 0.7, z + 0.15 + Math.random() * 0.7,
      (Math.random() - 0.5) * 3.5, Math.random() * 4 + 1, (Math.random() - 0.5) * 3.5,
      0.55 + Math.random() * 0.25, colorHex, gravity);
  }
}
/* —— R60 雷声距离延迟：把 __lightningStrikeAt（lightning.ts 注册）包装一层，
 *  每次落雷按落点到玩家的水平距离排一记远场回声（delay = dist/340 秒，audio.scheduleThunder）。
 *  惰性安装：lightning.ts 在模块求值时才写入全局钩子，fx 的加载顺序不保证在其后，
 *  所以挂在每帧 updateParticles 首次调用时安装（幂等，包装器带 __thunderEcho 标记防重复）。 —— */
let thunderHookInstalled = false;
function installThunderEchoHook(): void {
  if (thunderHookInstalled) return;
  const g = globalThis as Record<string, unknown>;
  const strike = g.__lightningStrikeAt as ((x: number, z: number) => void) | undefined;
  if (typeof strike !== 'function' || (strike as unknown as Record<string, unknown>).__thunderEcho) return;
  const wrapped = (x: number, z: number) => {
    strike(x, z);
    scheduleThunder(Math.hypot(x + 0.5 - player.pos.x, z + 0.5 - player.pos.z));
  };
  (wrapped as unknown as Record<string, unknown>).__thunderEcho = true;
  g.__lightningStrikeAt = wrapped;
  thunderHookInstalled = true;
}
export function updateParticles(dt: number) {
  installThunderEchoHook();
  updatePool(burstPool, dt);
  updatePool(eatPool, dt);
  updatePool(bubblePool, dt);
  updatePool(flameFxPool, dt);
  updatePortalPuffs(dt);
}

/* —— R71 传送门粒子（官方 Portal：紫色微粒在门体格内持续上浮）——
 * 浮力粒子（burstPool gravity 18 × 乘数 -0.25 → 净 -4.5 持续上升），相位/散布用 hash2
 * 确定性（禁 Math.random 口径）。玩家所在格为门体时由 updateParticles 节拍自动发射；
 * spawnPortalParticles 同时导出供 autotest / 契约直调。 —— */
export const PORTAL_PUFF_INTERVAL = 0.18;
/** 传送门粒子重力乘数（burstPool 18 × -0.25 = 净浮力 4.5 格/秒²，轻快上飘）。 */
export const PORTAL_BURST_GRAVITY = -0.25;
export const PORTAL_PUFF_COLOR = 0xb070d8; // 官方传送门粒子紫色近似
let portalPuffT = 0;
export function spawnPortalParticles(x: number, y: number, z: number, n = 2): void {
  for (let i = 0; i < n; i++) {
    const s = hash2((x + i * 7) | 0, (z - i * 13) | 0, 0x7a1e);
    const s2 = hash2((y * 31 + i * 3) | 0, (x - i * 5) | 0, 0x3d77);
    const s3 = hash2((z + i * 11) | 0, (y + i * 17) | 0, 0x91c3);
    emitParticle(burstPool,
      x + 0.5 + (s - 0.5) * 0.7, y + 0.15 + s2 * 0.65, z + 0.5 + (s3 - 0.5) * 0.7,
      (s - 0.5) * 0.4, 0.3 + s2 * 0.5, (s3 - 0.5) * 0.4,
      0.7 + s * 0.5, PORTAL_PUFF_COLOR, PORTAL_BURST_GRAVITY);
  }
}
function updatePortalPuffs(dt: number): void {
  portalPuffT -= dt;
  if (portalPuffT > 0) return;
  portalPuffT = PORTAL_PUFF_INTERVAL;
  const bx = Math.floor(player.pos.x), bz = Math.floor(player.pos.z);
  const by = Math.floor(player.pos.y + 0.4);
  const cell = getBlock(bx, by, bz);
  if (cell === PORTAL_GATE || cell === END_PORTAL_TILE) spawnPortalParticles(bx, by, bz, 2);
}
/** 熔炉火苗：官方燃烧中的熔炉有 smoke 与 flame 粒子（light 13）。
 *  从炉口正前方冒出、缓慢上升、短寿命，池化零分配。 */
export function emitFlame(x: number, y: number, z: number) {
  for (let i = 0; i < 2; i++) {
    emitParticle(flameFxPool,
      x + (Math.random() - 0.5) * 0.24, y + (Math.random() - 0.5) * 0.12, z + (Math.random() - 0.5) * 0.24,
      (Math.random() - 0.5) * 0.12, 0.22 + Math.random() * 0.26, (Math.random() - 0.5) * 0.12,
      0.26 + Math.random() * 0.2, i === 0 ? 0xffb44a : 0xffe0a0);
  }
}
/* —— R19 酿造完成粒子（官方 /w/Brewing_Stand：完成瞬间从台顶冒紫色/品红色微粒）——
 * 复用 burstPool（容量 240，稳态零分配，不新增池 → particlePoolStats().allocated 保持 4）；
 * 8 颗沿台顶一圈向外小幅抛散，重力乘数 0.45（burstPool 18 × 0.45 ≈ 8 格/秒²，下坠参与），
 * 寿命 0.45~0.65s 短促消散。x/y/z = 台顶中心（调用方传方块坐标 + 0.5 / +0.9）。 */
export const BREW_PARTICLE_COUNT = 8;
/** 紫色 / 品红（官方外观近似；交替取色，契约断言色相） */
export const BREW_PARTICLE_COLORS: readonly number[] = [0xb061d9, 0xd24fd2, 0x8e44c8];
/** 重力乘数（>0 = 下坠；burstPool.gravity = 18） */
export const BREW_PARTICLE_GRAVITY = 0.45;
export function spawnBrewParticles(x: number, y: number, z: number): void {
  for (let i = 0; i < BREW_PARTICLE_COUNT; i++) {
    const a = (i / BREW_PARTICLE_COUNT) * Math.PI * 2;
    const r = 0.12 + Math.random() * 0.28;
    const sp = 0.35 + Math.random() * 0.45;
    emitParticle(burstPool,
      x + Math.cos(a) * r, y + Math.random() * 0.32, z + Math.sin(a) * r,
      Math.cos(a) * sp, 0.9 + Math.random() * 0.7, Math.sin(a) * sp,
      0.45 + Math.random() * 0.2, BREW_PARTICLE_COLORS[i % BREW_PARTICLE_COLORS.length], BREW_PARTICLE_GRAVITY);
  }
}
/** 特效池总览（测试钩子）：粒子存活/容量、掉落物与箭矢的在场数及池内缓存数 */
export function fxPoolStats() {
  return {
    particles: particlePoolStats(),
    drops: drops.length, dropPool: dropMeshPool.length,
    arrows: arrows.length, arrowPool: arrowMeshPool.length, projPool: projMeshPool.length,
  };
}
/** 粒子池状态（测试钩子）：存活数 / 容量 / 已分配对象数（恒定 3 个 Points） */
export function particlePoolStats() {
  return {
    burst: burstPool.live, eat: eatPool.live, bubble: bubblePool.live, flame: flameFxPool.live,
    burstCap: burstPool.n, eatCap: eatPool.n, bubbleCap: bubblePool.n, flameCap: flameFxPool.n,
    allocated: 4,
  };
}
/** R65 粒子生命周期只读视图（测试钩子）：契约断言 scale/颜色随 life 比例渐变。
 *  返回内部数组引用（只读约定，调用方不得改写）。 */
export function particleLifeProbe(name: 'burst' | 'eat' | 'bubble' | 'flame') {
  const pool = name === 'burst' ? burstPool : name === 'eat' ? eatPool : name === 'bubble' ? bubblePool : flameFxPool;
  return {
    n: pool.n, live: pool.live,
    life: pool.life, maxLife: pool.maxLife,
    scale: pool.scale, base: pool.base, col: pool.col,
    vel: pool.vel, gravMul: pool.gravMul, // R71：速度与重力乘数视图（重力积分契约用）
    pos: pool.pos, // R19：发射位置视图（酿造完成粒子等定点喷射契约用）
    cursor: pool.cursor, poolGravity: pool.gravity,
    hasScaleAttr: !!pool.geo.attributes.aScale,
    sizeFloor: PARTICLE_SIZE_FLOOR, fadeFloor: PARTICLE_FADE_FLOOR,
  };
}

/* —— 燃烧烟雾（僵尸日光燃烧等）：定点池化粒子（固定 THREE.Points + 环形覆盖，零稳态分配）——
 * 灰色、缓慢上升，约 1 缕/秒由 entities.ts 的燃烧分支调用；死亡粒子沉到视野外回收。 */
const SMOKE_N = 96;
const smokeGeo = new THREE.BufferGeometry();
const smokePos = new Float32Array(SMOKE_N * 3);
const smokeVel = new Float32Array(SMOKE_N * 3);
const smokeCol = new Float32Array(SMOKE_N * 3);
const smokeLife = new Float32Array(SMOKE_N);
for (let i = 0; i < SMOKE_N; i++) smokePos[i * 3 + 1] = -9999; // 初始沉入视野外
smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
smokeGeo.setAttribute('color', new THREE.BufferAttribute(smokeCol, 3));
const smokePts = new THREE.Points(smokeGeo, new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false }));
smokePts.frustumCulled = false; // 粒子散布全场且动态回收，关闭包围球剔除
scene.add(smokePts);
let smokeCursor = 0;
export function emitSmoke(x: number, y: number, z: number) {
  const i = smokeCursor; smokeCursor = (smokeCursor + 1) % SMOKE_N; // 环形覆盖最旧粒子（不分配）
  smokePos[i * 3] = x + (Math.random() - 0.5) * 0.3;
  smokePos[i * 3 + 1] = y + Math.random() * 0.2;
  smokePos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.3;
  smokeVel[i * 3] = (Math.random() - 0.5) * 0.25;
  smokeVel[i * 3 + 1] = 0.8 + Math.random() * 0.6; // 上升
  smokeVel[i * 3 + 2] = (Math.random() - 0.5) * 0.25;
  const g = 0.35 + Math.random() * 0.22; // 灰色深浅
  smokeCol[i * 3] = g; smokeCol[i * 3 + 1] = g; smokeCol[i * 3 + 2] = g;
  smokeLife[i] = 1.2 + Math.random() * 0.5;
}
export function updateSmoke(dt: number) {
  let any = false;
  for (let i = 0; i < SMOKE_N; i++) {
    if (smokeLife[i] <= 0) continue;
    any = true;
    smokeLife[i] -= dt;
    if (smokeLife[i] <= 0) { smokePos[i * 3 + 1] = -9999; continue; } // 到寿回收
    smokePos[i * 3] += smokeVel[i * 3] * dt;
    smokePos[i * 3 + 1] += smokeVel[i * 3 + 1] * dt;
    smokePos[i * 3 + 2] += smokeVel[i * 3 + 2] * dt;
  }
  if (any) { smokeGeo.attributes.position.needsUpdate = true; smokeGeo.attributes.color.needsUpdate = true; }
}

/* —— 掉落物实体：小方块/模型旋转落地，再吸附飞向玩家拾取 ——
 * Mesh 池化：几何与材质都是共享缓存（blockGeo / itemSprite*），所以只需要复用 Mesh 本身。
 * 上限 MAX_DROPS，超出的回收最旧的一条，避免一次拆双箱（54 件）把场景对象撑爆。 */
interface DropEntity { mesh: THREE.Mesh; type: number; count?: number; vy: number; vx: number; vz: number; hold: number; age: number }
const drops: DropEntity[] = [];
const MAX_DROPS = 96;
const dropMeshPool: THREE.Mesh[] = [];
function acquireDropMesh(): THREE.Mesh {
  const pooled = dropMeshPool.pop();
  if (pooled) return pooled;
  if (drops.length >= MAX_DROPS) {
    const oldest = drops.shift(); // 场上已到上限：直接接管最旧掉落物的 Mesh
    if (oldest) { scene.remove(oldest.mesh); return oldest.mesh; }
  }
  return new THREE.Mesh(new THREE.BufferGeometry(), matOpaque); // 占位几何，调用方立刻换成目标共享几何
}
function releaseDropMesh(mesh: THREE.Mesh) {
  scene.remove(mesh);
  if (dropMeshPool.length < 64) dropMeshPool.push(mesh); // 几何/材质共享，只回收 Mesh
}
/**
 * 生成一个掉落物实体。
 * count：堆叠数量（缺陷 2.9：合并后的堆要按整堆拾取，默认 1 保持既有调用方行为不变）。
 */
export function spawnDrop(x: number, y: number, z: number, type: number, vx = 0, vz = 0, hold = 0.4, count = 1) {
  const mesh = acquireDropMesh();
  if ((isItem(type) && !isBlockItem(type)) || isPlant(type) || isTorch(type)) {
    mesh.geometry = itemSpriteGeometry(type)!;
    mesh.material = itemSpriteMaterial(type)!;
    mesh.scale.setScalar(0.35);
  } else {
    mesh.geometry = blockGeo(type)!;
    mesh.material = matOpaque;
    mesh.scale.setScalar(0.16);
  }
  mesh.rotation.set(0, 0, 0);
  mesh.position.set(x, y, z);
  scene.add(mesh);
  drops.push({ mesh, type, count, vy: 3.2, vx, vz, hold, age: 0 });
}
let dropMergeT = 0;
export function updateDrops(dt: number, now: number) {
  // 掉落物合并：每秒最多一次，同类型且距离 <1 的两堆合一（官方近期行为近似；摊销 O(n)）
  dropMergeT -= dt;
  if (dropMergeT <= 0) {
    dropMergeT = 1;
    for (let i = 0; i + 1 < drops.length; i++) {
      const a = drops[i]!;
      const b = drops[i + 1]!;
      if (a.type === b.type && Math.hypot(a.mesh.position.x - b.mesh.position.x, a.mesh.position.y - b.mesh.position.y, a.mesh.position.z - b.mesh.position.z) < 1) {
        a.count = (a.count ?? 1) + (b.count ?? 1);
        releaseDropMesh(b.mesh); drops.splice(i + 1, 1);
        break;
      }
    }
  }
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    d.age += dt;
    d.mesh.rotation.y = now * 2.2;
    const p = d.mesh.position;
    if (d.age < d.hold) { // 掉落弹跳落地（Q 丢弃可带投掷初速）
      d.vy -= 16 * dt;
      p.y += d.vy * dt;
      if (d.vx || d.vz) {
        const nx = p.x + d.vx * dt, nz = p.z + d.vz * dt;
        if (!isSolid(getBlock(Math.floor(nx), Math.floor(p.y), Math.floor(nz)))) { p.x = nx; p.z = nz; }
        d.vx *= Math.max(0, 1 - 2.5 * dt); d.vz *= Math.max(0, 1 - 2.5 * dt);
      }
      if (d.vy < 0 && isSolid(getBlock(Math.floor(p.x), Math.floor(p.y - 0.08), Math.floor(p.z)))) { p.y = Math.floor(p.y - 0.08) + 1.12; d.vy = 0; }
    } else { // 吸向玩家拾取
      const tx = player.pos.x, ty = player.pos.y + 0.9, tz = player.pos.z;
      const dx = tx - p.x, dy = ty - p.y, dz = tz - p.z;
      const dl = Math.max(0.001, Math.hypot(dx, dy, dz));
      const sp = Math.min(15, 3 + d.age * 8);
      p.x += dx / dl * sp * dt; p.y += dy / dl * sp * dt; p.z += dz / dl * sp * dt;
      if (dl < 0.55) {
        // 缺陷 2.9：按整堆拾取。旧实现走 addItem(d.type)（每次只 +1），
        // 合并后的堆（N 件）只进 1 件，实体随即被 remove → N-1 件静默丢失。
        const total = d.count ?? 1;
        // 快捷栏完全装不下时不吸收：官方行为是物品留在地上（不消失）。
        // 也避免「吸收失败 → 放回 → 下一帧再吸收」的无尽循环。
        if (freeCapacityFor(d.type) <= 0) continue;
        const left = addItemsPartial(d.type, total);
        if (left > 0) {
          // 装不下的部分放回地上（官方行为：物品不会凭空消失）。
          spawnDrop(p.x, p.y, p.z, d.type, 0, 0, 0.3, left);
        }
        playTone(760, 0.06, 'square', 0.05, 980);
        releaseDropMesh(d.mesh);
        drops.splice(i, 1);
        continue;
      }
    }
    if (d.age > 60) { releaseDropMesh(d.mesh); drops.splice(i, 1); }
  }
}

/* —— 箭矢/投掷物实体：抛物线飞行；箭造成伤害，雪球/鸡蛋/珍珠带专属效果 ——
 * 几何与材质共享，Mesh 池化（箭与投掷物形状不同，各自一套池）。 */
type ProjectileKind = 'snowball' | 'egg' | 'pearl' | 'potionSplash' | 'lingering' | 'firework' | 'trident' | 'expBottle' | 'shulkerBullet' | 'fireball' | 'enderEye';
interface Projectile { mesh: THREE.Mesh; vx: number; vy: number; vz: number; dmg: number; life: number; hostile?: boolean; kind?: ProjectileKind; kb?: number; fire?: number;
  /** 第12波 末影之眼：目标要塞坐标（undefined = 无可定位要塞，只上浮后坠落）。 */
  tx?: number; tz?: number;
  /** 第5波官方暴击箭（/w/Arrow crit NBT）：满蓄力弓箭与一切弩箭——命中额外 0 到 ⌊伤害÷2⌋+2 随机伤害。 */
  crit?: boolean;
  /** 暴击箭粒子尾迹计时（官方 crit 粒子轨迹）。 */
  critTrailT?: number;
  /** D89 穿透：剩余可额外穿过的实体数（官方 Piercing：等级 + 1 个实体，命中一个扣 1）。 */
  pierce?: number;
  /** D89：本次射击已命中的生物集合（穿透与多重射击共享；官方：同一支穿透箭不能打同一生物两次，
   *  同一次多重射击对同一生物也只结算一次伤害 —— Java 伤害免疫）。 */
  hits?: Set<unknown>;
  impaling?: number;            // R12-D 三叉戟穿刺等级（命中水生 +2.5×级）
  cloudT?: number;              // R10-D 滞留云剩余秒数（undefined = 未落地）
  cloudTick?: number;           // R10-D 云效果重申计时
  /** D93：喷溅药水携带的物品 id（落地效果按 ITEMS[payload].effects 结算）；烟花无关。
   *  D106：药水箭复用同字段 —— 命中生物按 ITEMS[payload].effects 结算（剧毒落 poisonT，其余视觉爆散）。 */
  payload?: number;
  /** D93 烟花尾迹计时。 */
  trailT?: number;
  /** D104 忠诚：>0 时命中/落方块后自动飞回玩家（官方 Loyalty，速度 12 + 2×等级）。 */
  loyalty?: number;
  channeling?: number; // R7-C D209 引雷等级（0/1）
  returning?: boolean;
}
const arrows: Projectile[] = [];
export function projectileCount() { return arrows.length; }
const ARROW_GEO = new THREE.BoxGeometry(0.05, 0.05, 0.55);
const ARROW_MAT_PLAYER = new THREE.MeshBasicMaterial({ color: 0x8a6b47 });
const ARROW_MAT_HOSTILE = new THREE.MeshBasicMaterial({ color: 0x9a8a6a });
const PROJ_GEO = new THREE.BoxGeometry(0.18, 0.18, 0.18);
const PROJ_MATS: Record<ProjectileKind, THREE.MeshBasicMaterial> = {
  snowball: new THREE.MeshBasicMaterial({ color: 0xeef3fa }),
  egg: new THREE.MeshBasicMaterial({ color: 0xe8dcc8 }),
  pearl: new THREE.MeshBasicMaterial({ color: 0x2a8a7a }),
  potionSplash: new THREE.MeshBasicMaterial({ color: 0x4e9331 }),
  lingering: new THREE.MeshBasicMaterial({ color: 0x58a86a, transparent: true, opacity: 0.92, depthWrite: false }), // R10-D 滞留：半透明云标不写深度，避免遮挡其后的透明特效（与烟雾/火苗同型）
  firework: new THREE.MeshBasicMaterial({ color: 0xe8e8f0 }),
  trident: new THREE.MeshBasicMaterial({ color: 0x3e7c56 }),
  expBottle: new THREE.MeshBasicMaterial({ color: 0x8fd44f }),
  shulkerBullet: new THREE.MeshBasicMaterial({ color: 0xc070e8 }), // R53 潜影贝追踪弹（官方紫弹近似）
  fireball: new THREE.MeshBasicMaterial({ color: 0xff8a2a }), // 第10波 恶魂火球（橙黄；mesh scale 2×）
  enderEye: new THREE.MeshBasicMaterial({ color: 0x58d0a0 }), // 第12波 末影之眼（青绿）
};
const arrowMeshPool: THREE.Mesh[] = [];
const projMeshPool: THREE.Mesh[] = [];
const MAX_PROJECTILES = 32;
function acquireProjMesh(pool: THREE.Mesh[], geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const pooled = pool.pop();
  if (pooled) { pooled.geometry = geo; pooled.material = mat; pooled.scale.setScalar(1); return pooled; }
  if (arrows.length >= MAX_PROJECTILES) {
    const oldest = arrows.shift(); // 到上限：接管最早的一发
    if (oldest) { scene.remove(oldest.mesh); oldest.mesh.geometry = geo; oldest.mesh.material = mat; return oldest.mesh; }
  }
  return new THREE.Mesh(geo, mat);
}
function releaseProjMesh(mesh: THREE.Mesh) {
  scene.remove(mesh);
  const pool = (mesh.geometry === ARROW_GEO) ? arrowMeshPool : projMeshPool;
  if (pool.length < 16) pool.push(mesh);
}
function canStandAt(x: number, y: number, z: number) {
  const x0 = Math.floor(x - PW), x1 = Math.floor(x + PW - 1e-6);
  const z0 = Math.floor(z - PW), z1 = Math.floor(z + PW - 1e-6);
  const y0 = Math.floor(y), y1 = Math.floor(y + PH - 1e-6);
  for (let yy = y0; yy <= y1; yy++) for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) {
    if (isSolid(getBlock(xx, yy, zz))) return false;
  }
  return true;
}
function safeTeleport(x: number, y: number, z: number) {
  const candidates: Array<[number, number, number]> = [[x, y, z], [x, y + 1, z], [x, y + 2, z], [x + 1, y, z], [x - 1, y, z], [x, y, z + 1], [x, y, z - 1]];
  for (const [cx, cy, cz] of candidates) if (canStandAt(cx, cy, cz)) { player.pos.set(cx, cy, cz); return true; }
  return false;
}
export function spawnArrow(x: number, y: number, z: number, vx: number, vy: number, vz: number, dmg: number, hostile = false,
  opts?: { kb?: number; fire?: number; pierce?: number; hits?: Set<unknown>; payload?: number; crit?: boolean }) {
  const m = acquireProjMesh(arrowMeshPool, ARROW_GEO, hostile ? ARROW_MAT_HOSTILE : ARROW_MAT_PLAYER);
  m.position.set(x, y, z);
  m.rotation.set(0, 0, 0);
  scene.add(m);
  // kb = 命中击退强度（冲击附魔）；fire = 命中点燃秒数（火矢）。骷髅箭不带。
  // pierce = 穿透余量（D89 官方 Piercing）；hits = 本次射击共享的已命中集合（穿透 / 多重射击去重）。
  // payload = 药水箭携带的药水物品 id（D106，命中按 ITEMS[payload].effects 结算）。
  // crit = 官方暴击箭（/w/Arrow：满蓄力弓箭 + 一切弩箭——命中额外 0 到 ⌊伤害÷2⌋+2 随机伤害）。
  const p: Projectile = { mesh: m, vx, vy, vz, dmg, life: 12, hostile, kb: opts?.kb, fire: opts?.fire };
  if (opts?.pierce !== undefined && opts.pierce > 0) p.pierce = opts.pierce;
  if (opts?.hits) p.hits = opts.hits;
  if (opts?.payload !== undefined) p.payload = opts.payload;
  if (opts?.crit) p.crit = true;
  arrows.push(p);
}
/** 通用投掷物（D36/D37）：女巫喷溅药水 / 雪傀儡雪球，从任意位置以速度发射。 */
export function spawnProj(kind: ProjectileKind, x: number, y: number, z: number, vx: number, vy: number, vz: number, hostile = false, payload?: number, dmg = 0) {
  const m = acquireProjMesh(projMeshPool, PROJ_GEO, PROJ_MATS[kind]);
  m.position.set(x, y, z);
  m.rotation.set(0, 0, 0);
  if (kind === 'fireball') m.scale.setScalar(2); // 官方火球视觉体积（弹道碰撞仍按点判定）
  scene.add(m);
  arrows.push({ mesh: m, vx, vy, vz, dmg, life: kind === 'firework' ? fireworkFlight(payload) : kind === 'fireball' ? GHAST_FIREBALL.life : 8, hostile, kind, payload });
}
/** 第10波：末影珍珠落点 5% 生成末影螨（官方 /w/Endermite：ender pearl 使用后 5% 概率）。 */
function spawnEndermiteAt(x: number, y: number, z: number): void {
  if (Math.random() >= 0.05) return;
  const em = spawnMobAt(Math.floor(x), Math.floor(z), 'endermite');
  em.pos.set(x, y + 0.02, z);
  em.group.position.copy(em.pos);
  burst(x, y + 0.2, z, 0xc84ad8);
}
/** 第10波：玩家近战反打火球（官方 /w/Ghast：火球可被击中反弹）。
 *  在玩家视线前方 radius 内找敌方火球，改写为玩家阵营并朝瞄准方向飞出；返回反弹数量。 */
export function deflectFireballsNear(px: number, py: number, pz: number, dx: number, dy: number, dz: number, radius = 3.6): number {
  let n = 0;
  for (const a of arrows) {
    if (a.kind !== 'fireball' || !a.hostile) continue;
    const p = a.mesh.position;
    if (Math.hypot(p.x - px, p.y - py, p.z - pz) > radius) continue;
    const d = Math.max(0.001, Math.hypot(dx, dy, dz));
    a.vx = dx / d * GHAST_FIREBALL.deflectSpeed;
    a.vy = dy / d * GHAST_FIREBALL.deflectSpeed;
    a.vz = dz / d * GHAST_FIREBALL.deflectSpeed;
    a.hostile = false;
    a.dmg = GHAST.fireballDmg;
    a.life = 8;
    n++;
    burst(p.x, p.y, p.z, 0xffe08a);
    playTone(520, 0.08, 'square', 0.08, 220);
  }
  return n;
}
/** D126 官方烟花飞行时长：火药 1-3 → 1.6/2.4/3.2s（手持与弩弹共用）。 */
export function fireworkFlight(payload?: number): number {
  return payload === IT_FIREWORK_3 ? 3.2 : payload === IT_FIREWORK_2 ? 2.4 : 1.6;
}
/* 投掷物：雪球=击退、鸡蛋=1/8 孵小鸡、末影珍珠=落点传送、喷溅=按 payload 落效果、烟花=垂直升空爆裂、
 * 三叉戟（D104）=8 伤害投掷，loyalty >0 时命中后自动飞回玩家（官方 Loyalty）。 */
export function throwProj(kind: ProjectileKind, payload?: number, loyalty?: number, channeling?: number, impaling?: number) {
  const d = camDir();
  const m = acquireProjMesh(projMeshPool, PROJ_GEO, PROJ_MATS[kind]);
  m.position.set(player.pos.x + d.x * 0.7, player.pos.y + EYE - 0.05, player.pos.z + d.z * 0.7);
  m.rotation.set(0, 0, 0);
  scene.add(m);
  if (kind === 'firework') {
    // 官方 Firework Rocket：地面/手持发射 = 竖直升空（带轻微水平散布），约 1.6s 后空中爆裂
    arrows.push({ mesh: m, vx: (Math.random() - 0.5) * 0.6, vy: 13, vz: (Math.random() - 0.5) * 0.6,
      dmg: 0, life: fireworkFlight(payload), kind, payload, trailT: 0 });
  } else if (kind === 'trident') {
    // 官方 Trident：投掷初速略快于满蓄力弓（本项目 22）；伤害固定 8（近战同值）
    arrows.push({ mesh: m, vx: d.x * 22, vy: d.y * 22 + 2.5, vz: d.z * 22, dmg: 8, life: 5, kind, loyalty, channeling, impaling }); // R12-D 穿刺随弹
  } else {
    arrows.push({ mesh: m, vx: d.x * 16, vy: d.y * 16 + 2.5, vz: d.z * 16, dmg: 0, life: 8, kind, payload });
  }
  playTone(300, 0.1, 'square', 0.06, 120);
}
/** 第12波 末影之眼投掷（官方 /w/Eye_of_Ender）：先上浮，再朝最近要塞水平飞行，
 *  约 EYE_HOVER_SECONDS + 1.1s 后受重力坠落；落地 80% 掉回物品 / 20% 破碎。
 *  tx/tz = 要塞坐标（null = 无可定位要塞，只上浮后坠落——末地/奇观世界口径）。 */
export function throwEnderEye(tx: number | null, tz: number | null) {
  const d = camDir();
  const m = acquireProjMesh(projMeshPool, PROJ_GEO, PROJ_MATS.enderEye);
  m.position.set(player.pos.x + d.x * 0.7, player.pos.y + EYE - 0.05, player.pos.z + d.z * 0.7);
  m.scale.setScalar(0.75);
  scene.add(m);
  const p: Projectile = { mesh: m, vx: d.x * 3, vy: 5.5, vz: d.z * 3, dmg: 0, life: EYE_HOVER_SECONDS + 1.1, kind: 'enderEye' };
  if (tx !== null && tz !== null) { p.tx = tx; p.tz = tz; }
  arrows.push(p);
  playTone(620, 0.14, 'sine', 0.07, 320);
  burst(m.position.x, m.position.y, m.position.z, 0x58d0a0);
}
/** 测试钩子：绕过 camDir 直接种一枚三叉戟弹射物（autotest 用；正常路径走 throwProj）。 */
export function spawnTridentForTest(x: number, y: number, z: number, vx: number, vy: number, vz: number, loyalty: number) {
  const m = acquireProjMesh(projMeshPool, PROJ_GEO, PROJ_MATS.trident);
  m.position.set(x, y, z);
  scene.add(m);
  arrows.push({ mesh: m, vx, vy, vz, dmg: 8, life: 5, kind: 'trident', loyalty });
}
/** 第6波 1.21 药水的死亡效果（官方 /w/Effect：盘丝铺蛛网 / 渗浆生 2 只史莱姆 / 蓄风风爆击退 /
 *  虫蚀生 1-2 只蠹虫——第10波蠹虫实装后补全）。survival.die 经 globalThis.__mcDeathEffect 调用
 *  （避免 survival→entities/fx 的循环导入）。 */
export function applyDeathEffect(id: string, x: number, y: number, z: number): void {
  if (id === 'weaving') {
    // 官方 "causes cobwebs to be spread upon death"：死亡点与四邻的空气格铺 3 张蛛网（确定性位置）
    const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
    const spots: ReadonlyArray<readonly [number, number]> = [[0, 0], [1, 0], [0, 1]];
    for (const [dx, dz] of spots) {
      if (getBlock(bx + dx, by, bz + dz) === AIR) setBlock(bx + dx, by, bz + dz, COBWEB);
    }
    burst(bx + 0.5, by + 0.5, bz + 0.5, 0xe8e8f0);
    return;
  }
  if (id === 'infested') {
    // 官方 "causes 1–2 silverfish to spawn upon death"（第10波蠹虫实装后补全）
    const n = 1 + (Math.random() < 0.5 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const m = spawnMobAt(Math.floor(x) + k, Math.floor(z), 'silverfish');
      m.pos.set(x + (k - 0.5), y + 0.1, z);
      m.group.position.copy(m.pos);
    }
    burst(x, y + 0.5, z, 0x8a8a50);
    return;
  }
  if (id === 'oozing') {
    // 官方 "spawns 2 slimes upon death"
    for (let k = 0; k < 2; k++) {
      const m = spawnMobAt(Math.floor(x) + k, Math.floor(z), 'slime');
      m.slimeSize = 2; m.health = 4;
      m.pos.y = y + 0.1;
      m.group.position.set(m.pos.x, m.pos.y, m.pos.z);
      m.group.scale.setScalar(0.4);
    }
    burst(x, y + 0.5, z, 0x7ac86a);
    return;
  }
  if (id === 'windCharged') {
    // 官方 "emit a burst of wind upon death"：4 格内生物击退（无伤害——风爆以位移为主）
    for (const m of mobs) {
      if (m.dying !== undefined) continue;
      const dx = m.pos.x - x, dz = m.pos.z - z;
      const d = Math.hypot(dx, dz);
      if (d > 4 || d < 0.01) continue;
      m.kbx = (dx / d) * 9; m.kbz = (dz / d) * 9; m.kbT = 0.45;
      m.vel.y = Math.max(m.vel.y, 3.5);
      m.hurtT = 0.2;
    }
    for (let k = 0; k < 5; k++) burst(x + (Math.random() - 0.5) * 2, y + 0.5 + Math.random(), z + (Math.random() - 0.5) * 2, 0xb8e8f0);
    playTone(880, 0.25, 'sine', 0.09, 440);
  }
}
(globalThis as Record<string, unknown>).__mcDeathEffect = applyDeathEffect;

export function updateArrows(dt: number) {
  // —— R53 玩家运动语义（鞘翅滑翔 / 潜影贝漂浮）：main.ts 不在本批白名单，
  // 借 updateArrows 的每模拟帧节拍挂接；速度写入由 player.ts 下一帧物理积分消费。——
  // 漂浮（官方 Levitation I ≈ 0.9 格/秒上浮，取 1.5 项目口径）：弹命中 addEffect('levitation')，
  // effects.updateEffects 的通用到期路径负责 10s 计时结束。
  if (effectRemaining('levitation') > 0 && !creative) {
    player.vel.y += (1.5 - player.vel.y) * Math.min(1, 5 * dt);
  }
  // 滑翔：胸槽装备 IT_ELYTRA（armor.ts 既有装备 UI，kind 'chestplate' + armor 0）+ 空中下落
  // + 非创造飞行 + 非水中 → 终端缓降 + 视线俯冲前推（官方 Elytra glide 近似：俯角越大水平
  // 加速越大）；滑翔全程不计摔落距离。input.ts 无每帧节拍（事件驱动），滑翔语义落在本文件。
  if (armorSlots[1]?.type === IT_ELYTRA && !flying && !player.onGround && !player.inWater && player.vel.y < -0.5) {
    player.vel.y = Math.max(player.vel.y, -1.4); // 官方滑翔终端垂速近似
    const d = camDir();
    const dive = Math.max(0, -d.y);
    if (Math.hypot(player.vel.x, player.vel.z) < 16) {
      player.vel.x += d.x * (2 + dive * 16) * dt;
      player.vel.z += d.z * (2 + dive * 16) * dt;
    }
    _setFallDist(0); // 滑翔触地不结算摔落伤害（官方 glide touchdown）
  }
  for (let i = arrows.length - 1; i >= 0; i--) {
    const a = arrows[i];
    const kind = a.kind || 'arrow';
    a.life -= dt;
    if (kind === 'lingering' && a.cloudT !== undefined) {
      // 滞留云（R10-D D289）：8s 内每 1s 对半径 2.5 内实体重申效果（官方 Lingering Potion 云近似）
      a.cloudT -= dt;
      a.cloudTick = (a.cloudTick ?? 1) - dt;
      const cp = a.mesh.position;
      if (a.cloudTick <= 0) {
        a.cloudTick = 1;
        const defs = a.payload !== undefined ? (ITEMS[a.payload]?.effects ?? []) : [];
        for (const e of defs) {
          if (e.id === 'poison') {
            for (const o of mobs) {
              if (o.dying !== undefined) continue;
              const d2 = (o.pos.x - cp.x) ** 2 + (o.pos.y + 0.6 - cp.y) ** 2 + (o.pos.z - cp.z) ** 2;
              if (d2 < 6.25) o.poisonT = Math.max(o.poisonT ?? 0, Math.min(12, e.seconds));
            }
          } else {
            const d2p = (player.pos.x - cp.x) ** 2 + (player.pos.y + 0.9 - cp.y) ** 2 + (player.pos.z - cp.z) ** 2;
            if (d2p < 6.25) addEffect(e.id, e.seconds, e.amp ?? 0);
          }
        }
        burst(cp.x, cp.y + 0.25, cp.z, a.payload !== undefined ? (ITEMS[a.payload]?.col ?? 0x4e9331) : 0x4e9331);
      }
      if (a.cloudT <= 0) { releaseProjMesh(a.mesh); arrows.splice(i, 1); }
      continue; // 云不参与物理与命中
    }
    if (kind === 'firework') {
      // 烟花火箭（D93）：无重力推进上升 + 尾迹；life 尽 → 多色爆裂
      const fp = a.mesh.position;
      a.trailT = (a.trailT ?? 0) - dt;
      if (a.trailT <= 0) { a.trailT = 0.07; burst(fp.x, fp.y, fp.z, 0xf0d060); }
      if (a.life <= 0) {
        // 官方 Firework Rocket：寿命尽在空中爆裂（多色粒子 + 爆竹声）
        const colors = [0xf05a5a, 0xf0c040, 0x58c858, 0x58a8f0, 0xd070e8];
        for (let k = 0; k < 3; k++) burst(fp.x + (Math.random() - 0.5) * 1.6, fp.y + (Math.random() - 0.5) * 1.6, fp.z + (Math.random() - 0.5) * 1.6, colors[(Math.random() * colors.length) | 0]);
        // D94 弩射烟花弹：爆裂 = AoE 伤害（官方烟花弹伤害随火药数；本项目固定 5 点、半径 3 格）
        if (a.dmg > 0) {
          for (const o of mobs) {
            if (o.dying !== undefined) continue;
            const d2 = (o.pos.x - fp.x) ** 2 + (o.pos.y + 0.6 - fp.y) ** 2 + (o.pos.z - fp.z) ** 2;
            if (d2 < 9) {
              o.health -= a.dmg; o.hurtT = 0.35; o.flee = 3; o.moving = true;
              const dl = Math.max(0.001, Math.hypot(o.pos.x - fp.x, o.pos.z - fp.z));
              o.kbx = (o.pos.x - fp.x) / dl * 5; o.kbz = (o.pos.z - fp.z) / dl * 5; o.kbT = 0.4;
              sndMobAt(o.type, o.pos.x, o.pos.y + 0.6, o.pos.z, 0.6);
              if (o.health <= 0 && o.dying === undefined) killMob(o);
            }
          }
        }
        playNoise(0.16, 'lowpass', 500, 0.14);
        playTone(90, 0.28, 'sawtooth', 0.09, 60);
        releaseProjMesh(a.mesh); arrows.splice(i, 1); continue;
      }
    } else if (kind === 'shulkerBullet') {
      // R53 潜影贝追踪弹：无重力 + 每帧向玩家转向（限转向速率，官方 homing 近似）
      const bp = a.mesh.position;
      const dx2 = player.pos.x - bp.x, dy2 = player.pos.y + 0.9 - bp.y, dz2 = player.pos.z - bp.z;
      const dl2 = Math.max(0.001, Math.hypot(dx2, dy2, dz2));
      const k2 = Math.min(1, 3.5 * dt), sp2 = 7;
      a.vx += (dx2 / dl2 * sp2 - a.vx) * k2;
      a.vy += (dy2 / dl2 * sp2 - a.vy) * k2;
      a.vz += (dz2 / dl2 * sp2 - a.vz) * k2;
    } else if (kind === 'enderEye') {
      // 第12波：悬停段朝要塞水平转向（限速转向，官方「先上浮再飞向要塞」近似）；
      // 悬停结束进入重力段自然坠落。
      const ep = a.mesh.position;
      if (a.life > 1.1 && a.tx !== undefined && a.tz !== undefined) {
        const edx = a.tx - ep.x, edz = a.tz - ep.z;
        const edl = Math.max(0.001, Math.hypot(edx, edz));
        const k = Math.min(1, 2.5 * dt);
        a.vx += (edx / edl * EYE_SPEED - a.vx) * k;
        a.vz += (edz / edl * EYE_SPEED - a.vz) * k;
        a.vy += (1.2 - a.vy) * k;
      } else a.vy -= 20 * dt;
    } else if (!a.returning && kind !== 'fireball') {
      // 忠诚回飞中不受重力（官方 Loyalty 归位航向）；正常投掷/箭矢保持抛物线
      // 第10波：火球直线飞行（官方 Fireball 无重力）
      a.vy -= 20 * dt;
    }
    const p = a.mesh.position;
    if (a.returning) {
      // 忠诚（D104）：每帧把速度改写为指向玩家（速度 12 + 2×等级）；抵达 1.4 格内 → 物品回手
      const dx2 = player.pos.x - p.x, dy2 = player.pos.y + 1 - p.y, dz2 = player.pos.z - p.z;
      const dl2 = Math.max(0.001, Math.hypot(dx2, dy2, dz2));
      if (dl2 < 1.4) {
        addItem(IT_TRIDENT); // 回到物品栏（官方 "returns to the owner"；耐久损耗在投掷时已结算）
        achvLoyaltyReturn(); // D121 成就：忠诚回手
        releaseProjMesh(a.mesh); arrows.splice(i, 1); continue;
      }
      const sp2 = 12 + 2 * (a.loyalty ?? 1);
      a.vx = dx2 / dl2 * sp2; a.vy = dy2 / dl2 * sp2; a.vz = dz2 / dl2 * sp2;
    }
    const nx = p.x + a.vx * dt, ny = p.y + a.vy * dt, nz = p.z + a.vz * dt;
    // Substep fast projectiles so a 20-block/s arrow cannot skip through a
    // thin wall between two render frames.
    const travel = Math.hypot(nx - p.x, ny - p.y, nz - p.z);
    let blockHit = false;
    let hitBx = 0, hitBy = 0, hitBz = 0;
    const steps = Math.max(1, Math.ceil(travel / 0.35));
    for (let si = 1; si <= steps; si++) {
      const f = si / steps;
      const bx = Math.floor(p.x + (nx - p.x) * f), by = Math.floor(p.y + (ny - p.y) * f), bz = Math.floor(p.z + (nz - p.z) * f);
      if (isSolid(getBlock(bx, by, bz))) {
        p.set(p.x + (nx - p.x) * f, p.y + (ny - p.y) * f, p.z + (nz - p.z) * f);
        blockHit = true;
        hitBx = bx; hitBy = by; hitBz = bz;
        break;
      }
    }
    if (blockHit) {
      // 目标方块（D613）：弹射物命中 → 1-15 强度脉冲 1s（官方 Target）
      // R47：目标方块弹射物种类全表（官方 Target 被任意弹射物触发——含烟花/经验瓶/喷溅/滞留药水）
      if (kind === 'arrow' || kind === 'trident' || kind === 'pearl' || kind === 'snowball' || kind === 'egg' || kind === 'firework' || kind === 'expBottle' || kind === 'potionSplash' || kind === 'lingering' || kind === 'shulkerBullet' || kind === 'fireball') {
        hitTargetBlock(hitBx, hitBy, hitBz, p.x - (hitBx + 0.5), p.y - (hitBy + 0.5), p.z - (hitBz + 0.5));
      }
      // R53 末影水晶：弹射物命中 → 碎裂 + 紫晶粒子（官方 End Crystal 被投射物摧毁；
      // END 会话门控——水晶只存在于末地岛柱顶）。碎裂后龙回血随之停止（entities 每帧重查柱顶）。
      if (END_WORLD && getBlock(hitBx, hitBy, hitBz) === END_CRYSTAL) {
        setBlock(hitBx, hitBy, hitBz, AIR);
        burst(p.x, p.y, p.z, 0xd8a0ff);
        playTone(720, 0.22, 'square', 0.12, 240);
      }
      if (kind === 'pearl') { // 末影珍珠：落点传送
        safeTeleport(p.x - a.vx * 0.02, p.y + 0.2, p.z - a.vz * 0.02);
        player.vel.set(0, 0, 0);
        burst(p.x, p.y, p.z, 0x2a8a7a);
        sndHurt(0.35);
        damage(2, 'causeFall');
        spawnEndermiteAt(p.x, p.y, p.z); // 第10波：5% 末影螨
      } else if (kind === 'egg') { // 鸡蛋：1/8 孵出小鸡
        burst(p.x, p.y, p.z, 0xe8dcc8);
        if (Math.random() < 0.125) spawnMobAt(Math.floor(p.x), Math.floor(p.z), 'chicken');
      } else if (kind === 'expBottle') { // D113 经验瓶：官方 Bottle o' Enchanting 3-11 经验
        burst(p.x, p.y, p.z, 0x8fd44f);
        spawnOrbs(p.x, p.y + 0.3, p.z, 3 + Math.floor(Math.random() * 9));
        playTone(900, 0.1, 'triangle', 0.06, 300);
      } else if (kind === 'snowball') {
        burst(p.x, p.y, p.z, 0xeef3fa);
      } else if (kind === 'enderEye') {
        // 第12波：落地 80% 掉回末影之眼 / 20% 破碎（官方 /w/Eye_of_Ender 20%）
        if (Math.random() < EYE_BREAK_CHANCE) burst(p.x, p.y + 0.2, p.z, 0x58d0a0);
        else { spawnDrop(p.x, p.y + 0.25, p.z, IT_ENDER_EYE); burst(p.x, p.y + 0.2, p.z, 0x9ad8b8); }
      } else if (kind === 'firework') {
        // D94 弩射烟花弹：撞方块提前爆裂（视觉 + AoE，与燃尽同语义）
        const colors = [0xf05a5a, 0xf0c040, 0x58c858, 0x58a8f0, 0xd070e8];
        for (let k = 0; k < 3; k++) burst(p.x + (Math.random() - 0.5) * 1.6, p.y + (Math.random() - 0.5) * 1.6, p.z + (Math.random() - 0.5) * 1.6, colors[(Math.random() * colors.length) | 0]);
        if (a.dmg > 0) {
          for (const o of mobs) {
            if (o.dying !== undefined) continue;
            const d2 = (o.pos.x - p.x) ** 2 + (o.pos.y + 0.6 - p.y) ** 2 + (o.pos.z - p.z) ** 2;
            if (d2 < 9) {
              o.health -= a.dmg; o.hurtT = 0.35; o.flee = 3; o.moving = true;
              const dl = Math.max(0.001, Math.hypot(o.pos.x - p.x, o.pos.z - p.z));
              o.kbx = (o.pos.x - p.x) / dl * 5; o.kbz = (o.pos.z - p.z) / dl * 5; o.kbT = 0.4;
              sndMobAt(o.type, o.pos.x, o.pos.y + 0.6, o.pos.z, 0.6);
              if (o.health <= 0 && o.dying === undefined) killMob(o);
            }
          }
        }
        playNoise(0.16, 'lowpass', 500, 0.14);
      } else if (kind === 'lingering') {
        a.cloudT = 8; a.cloudTick = 0.5; a.vx = 0; a.vy = 0; a.vz = 0; a.life = 99; // 落地成云（R10-D）
      } else if (kind === 'shulkerBullet') {
        burst(p.x, p.y, p.z, 0xc070e8); // R53 追踪弹撞方块：紫弹散裂（无方块效果——官方落地即散）
      } else if (kind === 'fireball') {
        // 第10波：火球撞方块/落地 → 爆炸（explosion.ts 经全局钩子注册，避免 fx↔explosion 循环导入）
        burst(p.x, p.y, p.z, 0xff8a2a);
        burst(p.x, p.y + 0.3, p.z, 0xffe08a);
        const boom = (globalThis as Record<string, unknown>).__mcFireballExplode as ((x: number, y: number, z: number) => void) | undefined;
        boom?.(p.x, p.y, p.z);
      } else if (kind === 'trident') {
        burst(p.x, p.y, p.z, 0x3e7c56);
        if ((a.loyalty ?? 0) > 0) {
          a.returning = true; // 忠诚：撞方块后转为归位航向（官方绕过障碍飞回，本项目直接改写速度向量）
        } else {
          spawnDrop(p.x, p.y + 0.2, p.z, IT_TRIDENT); // 无忠诚：落点掉落（官方插在地上可拔取，本项目近似）
        }
      }
      if (kind === 'trident' && a.returning) continue; // 忠诚撞墙不消耗三叉戟
      if (kind === 'lingering' && a.cloudT !== undefined) continue; // 滞留撞墙成云，不消耗
      if (kind === 'arrow' && !a.hostile && Math.random() < 1 / 3) {
        spawnDrop(p.x, p.y + 0.2, p.z, a.payload ?? IT_ARROW); // D125 官方箭矢可回收 1/3；D153 药水箭回收保真
      }
      if (kind === 'arrow' && a.fire && getBlock(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) === TNT) {
        (globalThis as { __igniteTnt?: (x: number, y: number, z: number) => void }).__igniteTnt?.(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)); // D139 官方火矢点燃 TNT
      }
      releaseProjMesh(a.mesh); arrows.splice(i, 1); continue;
    }
    p.set(nx, ny, nz);
    a.mesh.lookAt(p.x + a.vx, p.y + a.vy, p.z + a.vz);
    if (a.crit && kind === 'arrow') { // 第5波官方暴击箭粒子尾迹（/w/Arrow "trail of crit particles"）
      a.critTrailT = (a.critTrailT ?? 0) - dt;
      if (a.critTrailT <= 0) { a.critTrailT = 0.1; burst(p.x, p.y, p.z, 0xe8e8e8); }
    }
    if (kind === 'fireball') { // 第10波：火球尾迹（橙黄粒子）
      a.trailT = (a.trailT ?? 0) - dt;
      if (a.trailT <= 0) { a.trailT = GHAST_FIREBALL.trailInterval; burst(p.x, p.y, p.z, a.hostile ? 0xff8a2a : 0x8ad8ff); }
    }
    // 第10波：玩家箭矢/投掷物命中火球 → 反弹（官方火球可被击中转向）
    if (!a.hostile && kind !== 'fireball' && deflectFireballsNear(p.x, p.y, p.z, a.vx, a.vy, a.vz, 1.2) > 0) {
      releaseProjMesh(a.mesh); arrows.splice(i, 1); continue;
    }
    // 敌方箭矢命中玩家（骷髅射击；出手 0.2s 后才判定，避免自伤）
    if (a.hostile && a.life < 11.8) {
      const dxp = player.pos.x - p.x, dyp = player.pos.y + 0.9 - p.y, dzp = player.pos.z - p.z;
      if (dxp * dxp + dyp * dyp + dzp * dzp < 0.7) {
        damage(Math.round(a.dmg), kind === 'fireball' ? 'causeFireball' : 'causeArrow');
        if (kind === 'fireball') {
          const boom = (globalThis as Record<string, unknown>).__mcFireballExplode as ((x: number, y: number, z: number) => void) | undefined;
          boom?.(p.x, p.y, p.z);
        }
        if (kind === 'shulkerBullet') addEffect('levitation', 10, 0); // R53 官方 Shulker Bullet：命中漂浮 10s（Levitation I）
        const dl = Math.max(0.001, Math.hypot(a.vx, a.vz));
        player.vel.x += a.vx / dl * 3; player.vel.z += a.vz / dl * 3;
        releaseProjMesh(a.mesh); arrows.splice(i, 1); continue;
      }
    }
    let hit = false;
    for (const m of mobs) {
      if (m.dying !== undefined) continue;
      const dx = m.pos.x - p.x, dy = m.pos.y + 0.6 - p.y, dz = m.pos.z - p.z;
      if (dx * dx + dy * dy + dz * dz < 1.2) {
        if (kind === 'arrow' || kind === 'trident') {
          // D89 穿透 / 多重射击去重：同一支箭不重复打同一生物；同一次射击对同一生物只结算一次伤害
          if (a.hits && a.hits.has(m)) continue;
          {
            // 第5波官方暴击箭（/w/Arrow crit）：命中额外 0 到 ⌊伤害÷2⌋+2 的均匀随机伤害
            const hitDmg = a.crit ? a.dmg + critArrowBonus(a.dmg) : a.dmg;
            m.health -= hitDmg; m.hurtT = 0.35; m.flee = 3.5; m.moving = true;
            const dl = Math.max(0.001, Math.hypot(a.vx, a.vz));
            const kb = a.kb ?? 6;
            m.kbx = a.vx / dl * kb; m.kbz = a.vz / dl * kb; m.kbT = 0.4;
            m.vel.y = Math.max(m.vel.y, 3);
            if (a.fire) m.fireT = Math.max(m.fireT ?? 0, a.fire); // 火矢点燃
            sndHurt(0.5); sndMobAt(m.type, m.pos.x, m.pos.y + 0.6, m.pos.z, 0.7);
            if (!a.hostile) playTone(660, 0.06, 'triangle', 0.07, 200); // D149 官方箭命中音（玩家箭清脆叮声）
            if (a.payload !== undefined) {
              // D106 药水箭：命中按 ITEMS[payload].effects 结算 —— 剧毒落 poisonT（与喷溅同 12s 上限，
              // 不致死留 1 点的语义一致）；其余效果对生物无状态位，只做视觉爆散（边界见 alignment）。
              for (const e of (ITEMS[a.payload]?.effects ?? [])) {
                if (e.id === 'poison') m.poisonT = Math.max(m.poisonT ?? 0, Math.min(12, e.seconds));
                achvTippedHit(); // D121 成就：药水箭命中
                burst(p.x, p.y, p.z, ITEMS[a.payload]?.col ?? 0x4e9331);
              }
            }
            if (m.health <= 0 && m.dying === undefined) {
              // R9-H D273 官方 Sniper Duel：玩家箭 50 格外击杀骷髅
              if (!a.hostile && m.type === 'skeleton'
                && Math.hypot(player.pos.x - m.pos.x, player.pos.z - m.pos.z) >= 50) achvSniper();
              // 官方：被骷髅箭击杀的苦力怕掉落音乐唱片
              const disc = m.type === 'creeper' && a.hostile === true;
              killMob(m);
              if (disc) {
                spawnDrop(m.pos.x + 0.5, m.pos.y + 0.5, m.pos.z + 0.5, Math.random() < 0.5 ? IT_DISC : IT_DISC_CAT); // R13-F 两张唱片随机（官方 13/Cat）
                if (m.charged) spawnDrop(m.pos.x + 0.5, m.pos.y + 0.3, m.pos.z + 0.5, IT_DISC); // D127：充能苦力怕双唱片（官方掉头颅的替代）
              }
            }
            // D209 官方 Channeling：雷暴（降雨中）三叉戟命中实体 → 闪电劈中 + 额外 5 点（官方 Lightning 伤害）
            if (kind === 'trident' && (a.channeling ?? 0) > 0 && wCur.rain > 0.3) {
              const strike = (globalThis as Record<string, unknown>).__lightningStrikeAt as ((x: number, z: number) => void) | undefined;
              if (strike) {
                strike(Math.floor(m.pos.x), Math.floor(m.pos.z));
                m.health -= 5;
                achvChanneling(); // D210 成就
                if (m.health <= 0 && m.dying === undefined) killMob(m);
              }
            }
            if (kind === 'trident' && (a.impaling ?? 0) > 0 && AQUATIC_MOBS.has(m.type)) {
              m.health -= 2.5 * (a.impaling ?? 0); // R12-D 官方 Impaling：水生 +2.5×级（投掷同生效）
              if (m.health <= 0 && m.dying === undefined) killMob(m);
            }
            if (kind === 'trident' && !(a.loyalty ?? 0)) {
              spawnDrop(m.pos.x + 0.5, m.pos.y + 0.5, m.pos.z + 0.5, IT_TRIDENT); // 无忠诚：命中后掉落
            }
            if (a.hits) a.hits.add(m);
          }
          // 官方 Piercing：命中后箭继续飞行，直到穿透余量用尽才被消耗
          if (a.pierce !== undefined && a.pierce > 0) { a.pierce--; continue; }
        } else if (kind === 'lingering') {
          a.cloudT = 8; a.cloudTick = 0.5; a.vx = 0; a.vy = 0; a.vz = 0; a.life = 99; // 命中生物成云（R10-D）
          hit = false; break;
        } else if (kind === 'potionSplash' && a.hostile) {
          // 女巫喷溅（D36/D133）：命中玩家按 ITEMS[payload].effects 结算（剧毒/虚弱；官方投伤害/迟缓/剧毒，效果集替代）
          const dxp2 = player.pos.x - p.x, dyp2 = player.pos.y + 0.9 - p.y, dzp2 = player.pos.z - p.z;
          if (dxp2 * dxp2 + dyp2 * dyp2 + dzp2 * dzp2 < 2.25) {
            for (const e of (a.payload !== undefined ? (ITEMS[a.payload]?.effects ?? []) : [{ id: 'poison', chance: 1, seconds: 10, amp: 0 }])) {
              if (e.id === 'poison') addEffect('poison', Math.min(12, e.seconds), e.amp ?? 0);
              else addEffect(e.id, e.seconds, e.amp ?? 0);
            }
            sndHurt(0.4);
            burst(p.x, p.y, p.z, a.payload !== undefined ? (ITEMS[a.payload]?.col ?? 0x4e9331) : 0x4e9331);
            releaseProjMesh(a.mesh); arrows.splice(i, 1); continue;
          }
        } else if (kind === 'potionSplash') {
          // 喷溅药水（D35-36 / D93 全链）：落地效果按 ITEMS[payload].effects 结算 ——
          // 剧毒对生物（poisonT + 逃离，上限 12s 不致死，官方 Poison：最低留 1 点）；
          // 其余效果对玩家 AoE（单人语义；官方喷溅对一切实体）。
          const defs = a.payload !== undefined ? (ITEMS[a.payload]?.effects ?? []) : [{ id: 'poison', chance: 1, seconds: 45, amp: 0 }];
          for (const e of defs) {
            if (e.id === 'poison') {
              for (const o of mobs) {
                if (o.dying !== undefined) continue;
                const d2 = (o.pos.x - p.x) ** 2 + (o.pos.y + 0.6 - p.y) ** 2 + (o.pos.z - p.z) ** 2;
                if (d2 < 6.25) { o.poisonT = Math.max(o.poisonT ?? 0, 12); o.flee = 2.5; o.moving = true; }
              }
            } else {
              // 第18波：虚弱喷溅也作用于生物（僵尸村民治愈前置；其余生物只记录 weakT，无行为影响）
              if (e.id === 'weakness') {
                for (const o of mobs) {
                  if (o.dying !== undefined) continue;
                  const d2m = (o.pos.x - p.x) ** 2 + (o.pos.y + 0.6 - p.y) ** 2 + (o.pos.z - p.z) ** 2;
                  if (d2m < 6.25) o.weakT = Math.max(o.weakT ?? 0, e.seconds);
                }
              }
              const d2p = (player.pos.x - p.x) ** 2 + (player.pos.y + 0.9 - p.y) ** 2 + (player.pos.z - p.z) ** 2;
              if (d2p < 6.25) addEffect(e.id, e.seconds, e.amp ?? 0);
            }
          }
          burst(p.x, p.y, p.z, a.payload !== undefined ? (ITEMS[a.payload]?.col ?? 0x4e9331) : 0x4e9331);
          sndHurt(0.4);
        } else if (kind === 'shulkerBullet') {
          continue; // R53 追踪弹穿过生物（官方仅追踪目标实体；玩家命中判定在下方 hostile 分支）
        } else if (kind === 'fireball') {
          // 第10波：火球命中实体 → 直接 6 点 + 爆炸（官方 Fireball）；反弹火球可伤害恶魂/其他生物
          if (!a.hostile) {
            m.health -= a.dmg; m.hurtT = 0.35; m.flee = 3; m.moving = true;
            if (m.health <= 0 && m.dying === undefined) killMob(m);
          }
          burst(p.x, p.y, p.z, 0xff8a2a);
          const boom = (globalThis as Record<string, unknown>).__mcFireballExplode as ((x: number, y: number, z: number) => void) | undefined;
          boom?.(p.x, p.y, p.z);
          hit = true; break;
        } else if (kind === 'enderEye') {
          continue; // 第12波：末影之眼穿过生物（官方无实体碰撞）
        } else { // 投掷物：仅击退（雪球重击退，珍珠附带传送）
          const kb = kind === 'snowball' ? 5 : 3;
          const dl = Math.max(0.001, Math.hypot(a.vx, a.vz));
          m.kbx = a.vx / dl * kb; m.kbz = a.vz / dl * kb; m.kbT = 0.4;
          m.vel.y = Math.max(m.vel.y, 2.4);
          m.hurtT = 0.3; m.flee = 2.5; m.moving = true;
          sndMobAt(m.type, m.pos.x, m.pos.y + 0.6, m.pos.z, 0.5);
          if (kind === 'pearl') {
            safeTeleport(p.x, p.y + 0.2, p.z);
            player.vel.set(0, 0, 0);
            burst(p.x, p.y, p.z, 0x2a8a7a);
            sndHurt(0.35);
            damage(2, 'causeFall');
            spawnEndermiteAt(p.x, p.y, p.z); // 第10波：5% 末影螨
          }
        }
        hit = true; break;
      }
    }
    if (hit) { releaseProjMesh(a.mesh); arrows.splice(i, 1); continue; }
    if (kind === 'enderEye' && (a.life <= 0 || p.y < -10)) {
      // 第12波：未撞方块的寿命尽/坠空 → 同样 80% 掉落 / 20% 破碎（官方落地语义）
      if (Math.random() < EYE_BREAK_CHANCE) burst(p.x, p.y + 0.2, p.z, 0x58d0a0);
      else spawnDrop(p.x, p.y + 0.25, p.z, IT_ENDER_EYE);
    }
    if ((a.life <= 0 && !(kind === 'trident' && a.returning)) || p.y < -10) { releaseProjMesh(a.mesh); arrows.splice(i, 1); }
  }
}

/* —— 蜡烛火苗（公告牌精灵 + 加色混合光晕 + 摇曳动画）—— */
/* —— 蜡烛火苗（泪滴形火焰 + 加色混合光晕 + 摇曳动画）—— */
const flameTex = (() => {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 128;
  const g2 = cv.getContext('2d');
  if (!g2) throw new Error('2D canvas is required for the flame texture');
  // 外圈暖光晕
  const halo = g2.createRadialGradient(64, 58, 4, 64, 58, 60);
  halo.addColorStop(0, 'rgba(255,180,90,0.5)');
  halo.addColorStop(0.4, 'rgba(255,140,55,0.2)');
  halo.addColorStop(1, 'rgba(255,120,40,0)');
  g2.fillStyle = halo; g2.fillRect(0, 0, 128, 128);
  // 泪滴形火苗（贝塞尔：尖端朝上，鼓腹在下）
  const grad = g2.createRadialGradient(64, 66, 3, 64, 60, 30);
  grad.addColorStop(0, 'rgba(255,252,220,1)');
  grad.addColorStop(0.45, 'rgba(255,196,90,0.95)');
  grad.addColorStop(0.8, 'rgba(255,128,36,0.55)');
  grad.addColorStop(1, 'rgba(255,90,20,0)');
  g2.fillStyle = grad;
  g2.beginPath();
  g2.moveTo(64, 8);
  g2.bezierCurveTo(78, 34, 92, 52, 92, 72);
  g2.bezierCurveTo(92, 92, 80, 102, 64, 102);
  g2.bezierCurveTo(48, 102, 36, 92, 36, 72);
  g2.bezierCurveTo(36, 52, 50, 34, 64, 8);
  g2.fill();
  // 蓝色焰心底部（官方细节）
  const blue = g2.createRadialGradient(64, 94, 1, 64, 94, 14);
  blue.addColorStop(0, 'rgba(120,160,255,0.5)');
  blue.addColorStop(1, 'rgba(120,160,255,0)');
  g2.fillStyle = blue; g2.fillRect(48, 80, 32, 28);
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  return t;
})();
const flameGeo = new THREE.PlaneGeometry(2.6, 2.6);
const flameMat = new THREE.MeshBasicMaterial({ map: flameTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
type LightEmitter = { x: number; y: number; z: number; t: number };
const flamePool = new Map<string, THREE.Mesh>();
let flameScanFrame = 0;
let flameScanChunk = '';
let flameWant = new Map<string, LightEmitter>();
export function updateFlames(now: number) {
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  const chunkKey = pcx + ',' + pcz;
  // 光源集合变化远低于火焰动画帧率。每 12 帧或跨区块时重建一次候选集，
  // 其余帧只更新最多 30 个精灵，避免奇观中的大量荧石反复进入 JS 扫描。
  if (chunkKey !== flameScanChunk || (flameScanFrame++ % 12) === 0) {
    flameScanChunk = chunkKey;
    const next = new Map<string, LightEmitter>();
    let count = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const ch = chunks.get(ckey(pcx + dx, pcz + dz));
      if (!ch || !ch.emitters) continue;
      for (const e of ch.emitters) {
        const tor = isTorch(e.t);
        if (e.t !== CANDLE && !tor) continue;
        const d2 = (e.x - player.pos.x) ** 2 + (e.y - player.pos.y) ** 2 + (e.z - player.pos.z) ** 2;
        if (d2 > 48 * 48 || count >= 30) continue;
        count++;
        next.set(e.x + ',' + e.y + ',' + e.z, e);
      }
    }
    flameWant = next;
  }
  for (const [k, m] of flamePool) if (!flameWant.has(k)) { scene.remove(m); flamePool.delete(k); }
  for (const [k, e] of flameWant) {
    let m = flamePool.get(k);
    if (!m) {
      m = new THREE.Mesh(flameGeo, flameMat);
      m.renderOrder = 5;
      scene.add(m);
      flamePool.set(k, m);
    }
    // 减弱动效（无障碍）：摇曳/闪烁幅度归零，火苗保持静止（光照与光晕不受影响）
    const rm = reducedMotion();
    const sway = rm ? 0 : Math.sin(now * 9 + e.x * 3.1 + e.z) * 0.025;
    if (isTorch(e.t)) {
      // 火把焰：贴在木棍顶端的小火苗（顶置略高，墙式略低）
      m.position.set(e.x + sway * 0.6, e.y + (e.t === TORCH ? 0.22 : 0.12), e.z + sway * 0.4);
      const fs = 0.52 + (rm ? 0 : Math.sin(now * 13 + e.z * 5.3) * 0.05 + Math.sin(now * 29 + e.x) * 0.03);
      m.scale.set(fs, fs * 1.15, 1);
    } else {
      m.position.set(e.x + sway * 0.2, e.y + 0.03, e.z + sway * 0.2);
      const fs = 0.14 + (rm ? 0 : Math.sin(now * 13 + e.z * 5.3) * 0.008);
      m.scale.set(fs, fs * (1.05 + (rm ? 0 : Math.sin(now * 17 + e.x * 2) * 0.08)), 1);
    }
    m.lookAt(camera.position);
  }
}
/* —— 动态点光 uniforms：取最近的 8 个光源（光晕照亮周围方块）——
 * 零分配：预定长数组 + 有序插入（等距时保持遍历顺序，与原 Array.sort 稳定排序行为一致） */
const _topD = new Float64Array(8);
const _topE: Array<LightEmitter | undefined> = new Array(8);
let lightScanFrame = 0;
export function updateLightUniforms() {
  // 点光位置无需以显示帧率重选；15 Hz 足以跟随玩家，扫描开销降至约四分之一。
  if ((lightScanFrame++ & 3) !== 0) return;
  const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
  let topN = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const ch = chunks.get(ckey(pcx + dx, pcz + dz));
    if (!ch || !ch.emitters) continue;
    for (const e of ch.emitters) {
      const d2 = (e.x - player.pos.x) ** 2 + (e.y - player.pos.y) ** 2 + (e.z - player.pos.z) ** 2;
      if (d2 >= 36 * 36) continue;
      if (topN === 8 && d2 >= _topD[7]) continue;
      let i = topN < 8 ? topN++ : 7;
      while (i > 0 && _topD[i - 1] > d2) { _topD[i] = _topD[i - 1]; _topE[i] = _topE[i - 1]; i--; }
      _topD[i] = d2; _topE[i] = e;
    }
  }
  const u = uLightsUniform.value;
  for (let i = 0; i < 8; i++) {
    if (i < topN) {
      const e = _topE[i];
      const light = u[i];
      if (e && light) light.set(e.x, e.y + 0.1, e.z, e.t === CANDLE ? 9 : isTorch(e.t) ? 12 : 14);
    } else u[i]?.set(0, 0, 0, 0);
  }
}

/* —— 水下气泡：写入 bubblePool（与破坏粒子同一套池，稳态零分配）—— */
export function spawnBubbles() {
  for (let i = 0; i < 3; i++) {
    emitParticle(bubblePool,
      player.pos.x + (Math.random() - 0.5) * 0.5, player.pos.y + 0.5 + Math.random() * 0.9,
      player.pos.z + (Math.random() - 0.5) * 0.5,
      0, 0.8 + Math.random() * 0.9, 0, 1.4, 0xcfe6ff);
  }
}
/** 漏斗吸取（D448）：移除并返回某格内的掉落物（与 updateDrops 的回收路径同型）。 */
export function consumeDropsInCell(x: number, y: number, z: number): Array<{ type: number; count: number }> {
  const out: Array<{ type: number; count: number }> = [];
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i]!;
    const p = d.mesh.position;
    if (Math.floor(p.x) === x && Math.floor(p.y) === y && Math.floor(p.z) === z) {
      out.push({ type: d.type, count: d.count ?? 1 });
      releaseDropMesh(d.mesh);
      drops.splice(i, 1);
    }
  }
  return out;
}
