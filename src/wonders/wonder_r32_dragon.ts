/* R32-B（D943-972）末影龙 Boss：属性表 / 盒体模型 / 阶段状态机 / 仪式进度——全部纯逻辑。
 * 实体注册与 AI 挂接由主线程完成（entities/mob_models/interaction）。
 * 官方依据（minecraft.wiki/w/Ender_Dragon）：HP 200、冲撞 10（平静 5）伤害、掉落 12000 经验（项目近似 500）、龙蛋。 */
import * as THREE from 'three';
import { hash2 } from '../noise';

/* —— 属性表：官方 HP 200 / 冲撞普通档 10 点（简单档 5）；官方击杀经验 12000 按项目
 *  经验球量级近似为 500；龙蛋为 Boss 战利品（ID 633：主线程在 blocks.ts 定义 IT_DRAGON_EGG，
 *  位于工作站 629-632 之后的空闲 ext 物品段）。speed 为盘旋巡航速度（格/秒），
 *  orbitR 为祭坛轨道半径；hitW/hitH 供主线程 MOB_BODY 挂接（官方龙碰撞体极大，近似 7×4）。 */
export const DRAGON_STATS = { hp: 200, dmg: 10, exp: 500, eggItem: 633, speed: 3.2, orbitR: 24, hitW: 7, hitH: 4 } as const;

/* —— 阶段状态机：orbit 盘旋 →（12s 后按 rand）charge 冲撞 / rest 恢复，后两者结束回 orbit；
 *  hp < 50 且 rand < 0.3 时盘旋提前切 charge（狂暴加速，官方低血量更激进的项目近似）。
 *  rand 由调用方注入（禁 Math.random：主线程传伪随机、契约传固定值）。 —— */
export const PHASES = ['orbit', 'charge', 'rest'] as const;
export type DragonPhase = (typeof PHASES)[number];

const ORBIT_SECONDS = 12, CHARGE_SECONDS = 4, REST_SECONDS = 3;
const BERSERK_HP = 50, BERSERK_RAND = 0.3;

export function dragonNextPhase(phase: DragonPhase, phaseT: number, hp: number, rand: number): DragonPhase {
  if (phase === 'orbit') {
    if (hp < BERSERK_HP && rand < BERSERK_RAND) return 'charge'; // 狂暴：残血盘旋提前转入冲撞
    if (phaseT > ORBIT_SECONDS) return rand < 0.6 ? 'charge' : 'rest';
    return 'orbit';
  }
  if (phase === 'charge') return phaseT > CHARGE_SECONDS ? 'orbit' : 'charge';
  return phaseT > REST_SECONDS ? 'orbit' : 'rest'; // rest
}

/* —— 期望朝向点（纯函数）：返回主线程 AI 解算 yaw/位移用的参考点；不修改入参、不访问游戏状态。
 *  orbit：祭坛上空半径 orbitR 的圆周点（角速度 0.4 rad/s，相位按祭坛坐标 hash 确定——
 *  同一祭坛恒定、多龙错开轨道）；高度 altar.y+18 上叠加 sin(t*0.7)*3 浮沉。
 *  charge：pos + 归一化(altar-pos) 方向参考点（真实冲撞目标由调用方传入玩家位置后覆盖，
 *  本函数只出祭坛侧兜底朝向——简化口径）。phaseT 当前只作签名占位（阶段内插值留主线程）。
 *  rest：祭坛顶部悬停点。 —— */
const ORBIT_ANGULAR = 0.4, ORBIT_HOVER = 18, ORBIT_BOB = 3;
const CHARGE_LOOKAHEAD = 10, REST_HOVER = 10;

export function dragonSteer(pos: { x: number; y: number; z: number }, altar: { x: number; y: number; z: number }, phase: DragonPhase, phaseT: number, t: number): { x: number; y: number; z: number } {
  if (phase === 'charge') {
    const dx = altar.x - pos.x, dy = altar.y - pos.y, dz = altar.z - pos.z;
    const dl = Math.max(0.001, Math.hypot(dx, dy, dz));
    return { x: pos.x + dx / dl * CHARGE_LOOKAHEAD, y: pos.y + dy / dl * CHARGE_LOOKAHEAD, z: pos.z + dz / dl * CHARGE_LOOKAHEAD };
  }
  if (phase === 'rest') {
    return { x: altar.x, y: altar.y + REST_HOVER, z: altar.z };
  }
  const off = hash2(Math.floor(altar.x), Math.floor(altar.z), 0x32d1) * Math.PI * 2;
  const ang = t * ORBIT_ANGULAR + off;
  return {
    x: altar.x + Math.cos(ang) * DRAGON_STATS.orbitR,
    y: altar.y + ORBIT_HOVER + Math.sin(t * 0.7) * ORBIT_BOB,
    z: altar.z + Math.sin(ang) * DRAGON_STATS.orbitR,
  };
}

/* —— 盒体模型（mob_models.ts 风格独立构建，不走模型池——Boss 单实例）：
 *  身体 4×2.5×7 黑紫、头 2.5×2.5×3（前上方）、双翼 6×0.3×3.5（两侧半透明）、
 *  尾 3 节渐小、双眼 0.4 洋红自发光感（MeshBasicMaterial 免光照）。朝向 -z（与 mob_models
 *  头部摆在 -z 的口径一致）。顶点色明暗省略（保持简单）；不 add 到任何 scene。 —— */
export function buildDragonMesh(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0x1a1420 });
  const wingMat = new THREE.MeshLambertMaterial({ color: 0x2a2036, transparent: true, opacity: 0.85 });
  const tailMat = new THREE.MeshLambertMaterial({ color: 0x201828 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xd06ad0 });
  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  box(4, 2.5, 7, bodyMat, 0, 2.6, 0);          // 身体
  box(2.5, 2.5, 3, bodyMat, 0, 3.6, -4.6);     // 头（前上方，身前缘 -3.5 之外）
  box(6, 0.3, 3.5, wingMat, -5, 3.6, 0.4);     // 左翼（内缘贴身侧 x=-2）
  box(6, 0.3, 3.5, wingMat, 5, 3.6, 0.4);      // 右翼
  box(1.2, 1.2, 2.5, tailMat, 0, 2.6, 4.7);    // 尾 1
  box(0.9, 0.9, 2.5, tailMat, 0, 2.5, 7.0);    // 尾 2（渐小）
  box(0.65, 0.65, 2.5, tailMat, 0, 2.4, 9.2);  // 尾 3
  box(0.4, 0.4, 0.4, eyeMat, -0.7, 4.1, -6.2); // 左眼（头前缘 -6.1 外）
  box(0.4, 0.4, 0.4, eyeMat, 0.7, 4.1, -6.2);  // 右眼
  return g;
}

/* —— 仪式进度：祭坛充能 30s（调用方每帧累加 dt；charged ∈ [0,1]，到 1 即 done）。 —— */
export const RITUAL_SECONDS = 30;
export function ritualProgress(dt: number, charged: number): { charged: number; done: boolean } {
  const c = charged + dt / RITUAL_SECONDS;
  return { charged: Math.min(1, Math.max(0, c)), done: c >= 1 };
}

/* —— R53 末影水晶回血（官方 /w/Ender_Dragon "Crystal heals the dragon"：黑曜石柱顶的
 *  末影水晶存活时龙持续回血；水晶全碎 → 停止）——
 *  纯函数：crystalNear 由调用方（entities.ts dragon 分支）枚举 worldgen.endObsidianPillars()
 *  柱顶 ext 848 水晶 + 距离 < DRAGON_REGEN_DIST 判定；每秒 +2 HP、封顶满血。 —— */
export const DRAGON_REGEN_RATE = 2;
export const DRAGON_REGEN_DIST = 64;
export function dragonRegen(hp: number, crystalNear: boolean, dt: number): number {
  if (!crystalNear) return hp;
  return Math.min(DRAGON_STATS.hp, hp + DRAGON_REGEN_RATE * dt);
}

/* —— 成就：官方 /w/Free_the_End「解放末地」（击杀末影龙）。主线程在 killMob 挂接 unlock。 —— */
export const DRAGON_ACHIEVEMENT = { id: 'freeTheEnd', zh: '解放末地', en: 'Free the End' } as const;
