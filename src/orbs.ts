/* 我的世界 — 网页版
 * 经验球实体（官方 Experience Orb）：拆分 / 分档大小 / 磁性运动 / 收集入账 / 固定容量池渲染
 *
 * 数值来源 minecraft.wiki/w/Experience（Orb / Orb sizes / Dropping orbs 小节，2026-10 实抓）：
 *  - 基准取值集合（11 档）：1, 3, 7, 17, 37, 73, 149, 307, 617, 1237, 2477
 *    （官方 "split it into the base values of orbs by size (1, 3, 7, 17, 37, 73, 149, 307, 617, 1237, and 2477)"）
 *  - 拆分算法："Higher values are chosen first, so, for example, a total value of 1000 would be
 *    dropped as orbs with values 617, 307, 73, and 3." —— 即对基准集合从大到小贪心拆分，确定性、无随机。
 *  - 磁性："float or glide toward the player up to a distance of 7.25 blocks … speeding up as they
 *    get nearer to the player"（现行 Java 值 7.25 格；本模块按任务口径取 2.5 格收紧，见 ATTRACT 常量注释）。
 *  - 寿命："If an experience orb isn't collected within 5 minutes of its appearance, it despawns."
 *  - 合并（D103）："experience orbs of the same value can merge into a single entity, but they do not
 *    create a higher-value orb" —— 同值球合并只累加 Count（可拾取次数），球的大小/单次价值不变。
 *  - 销毁（D103）："Experience orbs can be destroyed by fire, lava, explosions, and cacti" ——
 *    本项目只有岩浆方块，故仅实现岩浆销毁；火/仙人掌/爆炸方块不存在，登记为边界。
 *  - 死亡掉落："drop experience orbs worth 7 * current level experience points, up to a maximum of
 *    100 points … and all of the other experience vanishes."（survival.ts 落地）
 *  - 收集入账走 experience.addXp（Day3 的经验修补语义自动生效：每 2 点耐久 / 1 点经验）。
 *
 * 渲染对象生命周期（项目教训，见 fx.ts drops 池注释）：three 的 WebGPURenderer 按对象缓存
 * RenderObject，反复创建/丢弃 Mesh 会线性泄漏 —— 本模块用固定容量池（ORB_CAP），几何与材质
 * 模块级只建一次（一块共享 quad 几何 + 两份共享自发光材质），acquire/release 只复用 Mesh。
 *
 * 模块分层：纯函数（splitOrbs / orbSizeOf / orbRadiusOf / orbStep）零 three/DOM 依赖，node 可直跑
 * （test/contracts/orbs.ts 覆盖）；渲染/模拟半区（spawnOrbs / updateOrbs）仅被 entities.ts 的
 * updateMobs 驱动（main.ts 的 simulationActive 门内，本批次约定，见交付报告）。
 */
import * as THREE from 'three';
import { camera, scene } from './render';
import { getBlock } from './world';
import { isSolid, player } from './player';
import { LAVA, WATER } from './blocks';
import { addXp } from './experience';
import { playTone } from './audio';
import { burst } from './fx';

/* ============================================================
   纯函数区（零 three / DOM / 模块状态，node 直跑可注入测试）
============================================================ */
/** 官方 11 档基准取值（wiki "base values of orbs by size"）。 */
export const ORB_BASE_VALUES: readonly number[] = [1, 3, 7, 17, 37, 73, 149, 307, 617, 1237, 2477];

/** 把总经验拆成经验球取值数组（官方算法：对基准集合从大到小贪心，"Higher values are chosen first"）。
 *  官方拆分是确定性的（wiki 无任何随机性描述；1000 → [617, 307, 73, 3]）。
 *  random 参数仅为调用方签名兼容保留（若日后引入「同值球合并」等细节可注入），当前算法不使用。
 *  官方单球 Value 上限 32767（16 位 NBT short）；超出只影响数组长度，总和守恒不变。 */
export function splitOrbs(total: number, random: () => number = Math.random): number[] {
  void random; // 见上：官方无随机，参数保留
  const out: number[] = [];
  let rest = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  for (let i = ORB_BASE_VALUES.length - 1; i >= 0 && rest > 0; i--) {
    const v = ORB_BASE_VALUES[i]!;
    while (rest >= v) { out.push(v); rest -= v; }
  }
  return out;
}

/** 官方 11 档的分档下界（wiki Orb sizes 表：1–2, 3–6, 7–16, 17–36, 37–72, 73–148, 149–306,
 *  307–616, 617–1236, 1237–2476, 2477–32767）。值 < 3 一律取最小档（官方 fn 注）。 */
const ORB_SIZE_BOUNDS: readonly number[] = [3, 7, 17, 37, 73, 149, 307, 617, 1237, 2477];
/** 取值 → 档位 0..10（官方按值分 11 档视觉大小；< 3 记最小档）。 */
export function orbSizeOf(value: number): number {
  let size = 0;
  for (let i = 0; i < ORB_SIZE_BOUNDS.length; i++) {
    if (value >= ORB_SIZE_BOUNDS[i]!) size = i + 1;
    else break;
  }
  return size;
}
/** 档位 → 渲染半径（米）。官方碰撞箱恒 0.5×0.5，仅视觉随档变大；线性映射到 0.09–0.33。 */
const ORB_RADII: readonly number[] = [0.09, 0.105, 0.12, 0.14, 0.16, 0.185, 0.21, 0.235, 0.26, 0.29, 0.33];
/** 经验球的渲染半径：按官方分档查表（同档同大小，相邻档严格递增）。 */
export function orbRadiusOf(value: number): number {
  return ORB_RADII[orbSizeOf(value)]!;
}

/* —— 磁性运动参数（全部导出：契约测试与 autotest 直接引用）——
 * 吸引半径：官方 Java 现行值 7.25 格（自玩家脚底中心到球心），集成时按 wiki 对齐。 */
export const ORB_ATTRACT_RADIUS = 7.25;
/** 收集判定半径（球心 → 玩家脚底中心；官方按 10 球/秒逐颗入账，这里入池即收）。 */
export const ORB_COLLECT_RADIUS = 0.9;
/** 重力（格/s²）：官方 0.03/格/tick² × 20² tick/s² = 12 —— 比掉落物（16）更飘。 */
export const ORB_GRAVITY = 12;
/** 吸引加速度基准；越近越快（官方 "speeding up as they get nearer"）→ 边缘 24、贴身 60 格/s²。 */
export const ORB_ATTRACT_ACCEL = 24;
/** 磁性限速（格/s），防止穿墙式瞬移。 */
export const ORB_ATTRACT_MAX_SPEED = 12;
/** 弹性落地：反弹保留速度比例（官方 24w45a 起球会弹跳）与落地水平阻尼。 */
export const ORB_BOUNCE = 0.35;
/** 静止吸附高度（球心离地面的休止距离）。 */
export const ORB_REST = 0.12;
/** 寿命：5 分钟（官方 "isn't collected within 5 minutes … despawns"，NBT Age 6000 ticks）。 */
export const ORB_LIFETIME = 300;
/** 合并半径（官方：同值球在大量出现时会合并成单实体）。取 0.7 格，约等于一次溅射的散布范围。 */
export const ORB_MERGE_RADIUS = 0.7;
/** 合并后单个实体的可拾取次数上限（官方 NBT Count 为 16 位整数）。 */
export const ORB_MAX_COUNT = 32767;

/** 磁性运动单步（纯函数，原地改写 pos/vel，返回本步是否被收集）：
 *  1) 球心距玩家脚底中心 ≤ ORB_COLLECT_RADIUS → 收集（官方按脚底中心测距）；
 *  2) ≤ ORB_ATTRACT_RADIUS → 加速飞向玩家，越近加速度越大，并整体限速；
 *  3) 超距 → 只受重力；
 *  4) groundY（地面顶面高度，由调用方查表注入；undefined = 无地面）之下夹持并弹性反弹 + 水平阻尼。 */
export function orbStep(
  pos: { x: number; y: number; z: number },
  vel: { x: number; y: number; z: number },
  playerPos: { x: number; y: number; z: number },
  dt: number,
  groundY?: number,
): boolean {
  const dx = playerPos.x - pos.x, dy = playerPos.y - pos.y, dz = playerPos.z - pos.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist <= ORB_COLLECT_RADIUS) return true;
  if (dist <= ORB_ATTRACT_RADIUS && dt > 0) {
    const closeness = 1 - dist / ORB_ATTRACT_RADIUS; // 0（边缘）→ 1（贴身）
    const a = ORB_ATTRACT_ACCEL * (1 + closeness * 1.5);
    const inv = 1 / Math.max(1e-9, dist);
    vel.x += dx * inv * a * dt;
    vel.y += dy * inv * a * dt;
    vel.z += dz * inv * a * dt;
    const sp = Math.sqrt(vel.x * vel.x + vel.y * vel.y + vel.z * vel.z);
    if (sp > ORB_ATTRACT_MAX_SPEED) {
      const k = ORB_ATTRACT_MAX_SPEED / sp;
      vel.x *= k; vel.y *= k; vel.z *= k;
    }
  }
  vel.y -= ORB_GRAVITY * dt;
  pos.x += vel.x * dt; pos.y += vel.y * dt; pos.z += vel.z * dt;
  if (groundY !== undefined && pos.y < groundY + ORB_REST) {
    pos.y = groundY + ORB_REST;
    if (vel.y < 0) {
      vel.y = -vel.y * ORB_BOUNCE;
      if (vel.y < 0.9) vel.y = 0; // 微弹跳吸收成静止（视觉上不再抖动）
      vel.x *= 0.6; vel.z *= 0.6; // 落地水平阻尼
    }
  }
  return false;
}

/* ============================================================
   渲染 / 模拟（固定容量池 —— Mesh 只复用不新建，几何材质模块级建一次）
============================================================ */
/* 共享几何：1×1 quad，spawn 时按 orbRadiusOf 缩放；billboard 由 updateOrbs lookAt 相机。 */
const ORB_GEO = new THREE.PlaneGeometry(1, 1);
/* 共享材质 ×2（MeshBasicMaterial 自发光感 + 加色混合，官方球是全亮的绿黄渐变）：
 * 值 ≥ 17 的「致密球」用橙色（官方 "values 17 or higher have orange eyes or cores"）。
 * 两份常驻材质像 fx.ts 的箭矢双色一样按值切换引用，不新建。 */
const ORB_MAT_SOFT = new THREE.MeshBasicMaterial({ color: 0xa8f24a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
const ORB_MAT_DENSE = new THREE.MeshBasicMaterial({ color: 0xffb63a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });

/** 池容量：≥128（任务要求）；一颗击杀球流 ≈ 1–5 颗，死亡最多 100 点 ≈ 4 颗，192 余量充足。
 *  超限时按最旧回收复用（同 fx.ts drops 的 acquireDropMesh 约定），稳态零分配。 */
const ORB_CAP = 192;
interface Orb {
  mesh: THREE.Mesh;
  value: number;
  /** 可拾取次数（官方合并语义：同值球合并只累加 Count，不产生更高价值的球）。 */
  count: number;
  vel: { x: number; y: number; z: number };
  age: number;
}
const orbs: Orb[] = [];
const orbMeshPool: THREE.Mesh[] = [];
const POOL_KEEP = 64; // 空闲 Mesh 缓存上限（同 drops；超出部分交 GC，避免长期闲置占用）

function acquireOrbMesh(): THREE.Mesh {
  const pooled = orbMeshPool.pop();
  if (pooled) return pooled;
  if (orbs.length >= ORB_CAP) {
    const oldest = orbs.shift(); // 到上限：接管最早的一颗（边界：极端下旧球提前消失）
    if (oldest) { scene.remove(oldest.mesh); return oldest.mesh; }
  }
  return new THREE.Mesh(ORB_GEO, ORB_MAT_SOFT); // 几何/材质共享，只新增 Mesh 壳
}
function releaseOrbAt(i: number) {
  const o = orbs[i]!;
  scene.remove(o.mesh);
  orbs.splice(i, 1);
  if (orbMeshPool.length < POOL_KEEP) orbMeshPool.push(o.mesh);
}

function spawnOneOrb(x: number, y: number, z: number, value: number, count = 1) {
  const mesh = acquireOrbMesh();
  mesh.material = value >= 17 ? ORB_MAT_DENSE : ORB_MAT_SOFT;
  mesh.scale.setScalar(orbRadiusOf(value) * 2); // quad 全宽 = 直径
  mesh.position.set(x, y, z);
  mesh.rotation.set(0, 0, 0);
  scene.add(mesh);
  orbs.push({
    mesh, value, count, age: 0,
    vel: { x: (Math.random() - 0.5) * 1.4, y: 1.8 + Math.random() * 1.2, z: (Math.random() - 0.5) * 1.4 }, // 官方：球带随机初速弹出
  });
}

/** 在 (x, y, z) 生成总值为 total 的经验球：按官方拆分逐颗入池（击杀 / 死亡两条官方路径调用）。 */
export function spawnOrbs(x: number, y: number, z: number, total: number) {
  const values = splitOrbs(total);
  for (const v of values) {
    spawnOneOrb(x + (Math.random() - 0.5) * 0.36, y + Math.random() * 0.2, z + (Math.random() - 0.5) * 0.36, v);
  }
}

/** 同值经验球合并（官方：同值球在大量出现时合并成单实体，只累加 Count，不增值）。
 *  每 0.25s 扫一次，避免每帧 O(n²)。 */
function mergeOrbs() {
  for (let i = orbs.length - 1; i >= 0; i--) {
    const a = orbs[i]!;
    for (let j = 0; j < i; j++) {
      const b = orbs[j]!;
      if (a.value !== b.value) continue;
      if (a.mesh.position.distanceTo(b.mesh.position) > ORB_MERGE_RADIUS) continue;
      b.count = Math.min(ORB_MAX_COUNT, b.count + a.count);
      releaseOrbAt(i);
      break;
    }
  }
}

/** 每帧驱动（entities.updateMobs 在 simulationActive 门内调用）：合并 / 运动 / 磁性 / 收集 / 销毁。
 *  收集 → experience.addXp(value)（经验修补语义自动生效）+ 官方铃音（随机音高，节流）+ 绿色粒子。
 *  销毁：岩浆吞掉经验球（官方 fire/lava/explosions/cacti；本项目只有岩浆方块）。 */
let lastOrbSnd = 0;
let mergeT = 0;
export function updateOrbs(dt: number) {
  if (orbs.length === 0) return;
  mergeT -= dt;
  if (mergeT <= 0) { mergeT = 0.25; mergeOrbs(); }
  for (let i = orbs.length - 1; i >= 0; i--) {
    const o = orbs[i]!;
    o.age += dt;
    if (o.age >= ORB_LIFETIME) { releaseOrbAt(i); continue; } // 官方 5 分钟未拾取消亡
    const p = o.mesh.position;
    const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
    const at = getBlock(bx, by, bz);
    if (at === LAVA) { releaseOrbAt(i); continue; } // 官方：岩浆销毁经验球（不给经验）
    // 地面：仅下落时查一次脚下方块顶面（one getBlock/球/帧），地面碰撞交给纯函数 orbStep
    let groundY: number | undefined;
    if (o.vel.y <= 0) {
      const fy = Math.floor(p.y - 0.02);
      if (isSolid(getBlock(Math.floor(p.x), fy, Math.floor(p.z)))) groundY = fy + 1;
    }
    if (orbStep(p, o.vel, player.pos, dt, groundY)) {
      addXp(o.value);
      const now = performance.now();
      if (now - lastOrbSnd > 60) { lastOrbSnd = now; playTone(500 + Math.random() * 900, 0.06, 'sine', 0.05); } // 官方 random.orb 随机音高
      burst(p.x, p.y + 0.1, p.z, 0x9cf05a);
      // 官方合并语义：一颗实体可被多次拾取（Count 递减），拾取完才消失
      if (o.count > 1) o.count--;
      else releaseOrbAt(i);
      continue;
    }
    // 官方：经验球在水中上浮（1.13+）
    if (at === WATER) o.vel.y = Math.min(3, o.vel.y + 14 * dt);
    o.mesh.lookAt(camera.position); // billboard：面向相机（同 fx.ts 火苗做法）
  }
}

/* —— 测试钩子（autotest TEST:orbs 与契约测试用）—— */
/** 在场统计：count=实体数、totalValue=剩余经验总和（value × 可拾取次数）、pool=空闲 Mesh 缓存数、cap=池容量。 */
/** D244 官方：爆炸销毁半径内全部经验球（不掉落、不给经验——官方 Experience「destroyed by explosion」）。 */
export function destroyOrbsInRadius(x: number, y: number, z: number, r: number): number {
  let n = 0;
  for (let i = orbs.length - 1; i >= 0; i--) {
    const o = orbs[i];
    const d2 = (o.mesh.position.x - x) ** 2 + (o.mesh.position.y - y) ** 2 + (o.mesh.position.z - z) ** 2;
    if (d2 <= r * r) { releaseOrbAt(i); n++; }
  }
  return n;
}
export function orbStats() {
  let totalValue = 0;
  for (const o of orbs) totalValue += o.value * o.count;
  return { count: orbs.length, totalValue, pool: orbMeshPool.length, cap: ORB_CAP };
}
/** 清场（测试用）：所有在场球回池，Mesh 不销毁。 */
export function clearOrbsForTest() {
  for (let i = orbs.length - 1; i >= 0; i--) releaseOrbAt(i);
}
