/* 我的世界 — 网页版
 * TNT（D31；官方 /w/TNT 2026-10-27 实抓）：
 *  - 右键点燃（无打火石边界）：引信 4s（80 tick），闪烁白闪近似官方膨胀白化；
 *  - 红石点火：邻近电源/带电线触发（redstone.ts 经 setTntIgniter 注册的钩子走同一条路）；
 *  - 爆炸：威力 4、伤害端点 简单 14.5 / 普通 28 / 困难 42.25、破坏方块 100% 掉落；
 *  - 链式引爆：爆炸波及的 TNT 由 explosion.ts 钩子转来，随机 0.5-1.5s 引信。
 */
import * as THREE from 'three';
import { getBlock, setBlock } from './world';
import { AIR, TNT } from './blocks';
import { scene } from './render';
import { explodeAt, setTntIgniter } from './explosion';

(globalThis as Record<string, unknown>).__igniteTnt = igniteTnt; // D139：fx 火矢点燃 TNT 经全局钩子（避免 tnt→explosion→fx 循环导入）
import { sndMobAt } from './audio';

export const TNT_FUSE = 4; // 官方 80 tick
/** 伤害端点（/w/TNT 信息框：Java 无甲点爆）。 */
export const TNT_MAX_DAMAGE = [14.5, 28, 42.25] as const;
/** 爆炸威力（官方 Explosion power 4）。 */
export const TNT_POWER = 4;

interface PrimedTnt { x: number; y: number; z: number; t: number; flash: THREE.Mesh }
const primed: PrimedTnt[] = [];
const flashGeo = new THREE.BoxGeometry(1.04, 1.04, 1.04);
const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 });

/** 点燃 TNT（方块必须在场）。fuse 秒后爆炸。 */
export function igniteTnt(x: number, y: number, z: number, fuse = TNT_FUSE): void {
  if (getBlock(x, y, z) !== TNT) return;
  if (primed.some(p => p.x === x && p.y === y && p.z === z)) return; // 已点燃
  const flash = new THREE.Mesh(flashGeo, flashMat.clone());
  flash.position.set(x + 0.5, y + 0.5, z + 0.5);
  scene.add(flash);
  primed.push({ x, y, z, t: fuse, flash });
  sndMobAt('creeper', x + 0.5, y + 1, z + 0.5, 0.7); // 复用嘶嘶声（引信音）
}

/** 每帧推进：引信计时 + 白闪脉动 + 到时爆炸。 */
export function updateTnt(dt: number): void {
  for (let i = primed.length - 1; i >= 0; i--) {
    const p = primed[i]!;
    p.t -= dt;
    const mat = p.flash.material as THREE.MeshBasicMaterial;
    mat.opacity = 0.35 + 0.3 * Math.sin(p.t * 16);
    if (p.t <= 0) {
      scene.remove(p.flash);
      (p.flash.material as THREE.MeshBasicMaterial).dispose();
      primed.splice(i, 1);
      if (getBlock(p.x, p.y, p.z) === TNT) setBlock(p.x, p.y, p.z, AIR);
      explodeAt(p.x + 0.5, p.y + 0.5, p.z + 0.5, {
        power: TNT_POWER,
        maxDamage: TNT_MAX_DAMAGE,
        dropChance: 1, // 官方：TNT 破坏的方块按玩家挖掘语义 100% 掉落
        falloff: TNT_POWER * 2 + 1,
        cause: 'causeExplosion',
      });
    }
  }
}

/** 测试钩子：清空引信列表。 */
export function resetTntRuntime(): void {
  for (const p of primed) { scene.remove(p.flash); (p.flash.material as THREE.MeshBasicMaterial).dispose(); }
  primed.length = 0;
}
/** 引信中数量（诊断/契约）。 */
export const primedCount = (): number => primed.length;

setTntIgniter(igniteTnt); // 链式引爆入口（explosion.ts 钩子）
