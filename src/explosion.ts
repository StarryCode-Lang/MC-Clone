/* 我的世界 — 网页版
 * 通用爆炸（D31）：苦力怕（Day14）与 TNT（Day31）共用的球体破坏与伤害结算。
 *  - 方块破坏：跳过空气/水/熔岩/hard=∞；掉落概率由调用方给（官方：苦力怕 1/power、TNT 100%
 *    "as if mined by a player"，minecraft.wiki/w/TNT 2026-10-27 实抓）。
 *  - 链式引爆：波及格若为 TNT → 经 tntIgniter 钩子转交短引信（官方 0.5-1.5s 随机；
 *    钩子由 tnt.ts 注册，避免 explosion↔tnt 循环导入）。
 *  - 伤害：端点 [简单, 普通, 困难] × 随距离到 falloff 线性衰减到 0；击退沿径向。
 */
import { AIR, BLOCKS, LAVA, TNT, WATER } from './blocks';
import { getBlock, setBlock } from './world';
import { burst, spawnDrop } from './fx';
import { player } from './player';
import { damage } from './survival';
import { playNoise, playTone } from './audio';
import { difficulty, GHAST_FIREBALL } from './mobrules';
import { blockLoot } from './mining';
import { killMob, mobs, type Mob } from './entities';
import { destroyOrbsInRadius } from './orbs';
import { runBlockDestroyHooks } from './block_destroy_hooks';

export interface ExplosionSpec {
  /** 破坏半径（官方 TNT 威力 4、苦力怕 3）。 */
  power: number;
  /** 伤害端点 [简单, 普通, 困难]（无甲点爆最大值）。 */
  maxDamage: readonly [number, number, number];
  /** 方块掉落概率（苦力怕 1/3、TNT 1）。 */
  dropChance: number;
  /** 距离衰减半径（默认 power × 2 + 1；超过后伤害为 0）。 */
  falloff?: number;
  /** 玩家伤害死因（默认 causeExplosion）。 */
  cause?: string;
  /** 免伤实体（苦力怕本体）。 */
  exclude?: Mob;
}

let tntIgniter: ((x: number, y: number, z: number, fuse: number) => void) | null = null;
/** tnt.ts 注册链式引爆入口。 */
export function setTntIgniter(fn: (x: number, y: number, z: number, fuse: number) => void): void { tntIgniter = fn; }

/* —— 第10波 恶魂火球落地/命中爆炸（fx.ts 经全局钩子调用，避免 fx↔explosion 循环导入）——
 * 官方 Fireball：威力 1 的爆炸；方块掉落 1/3（同苦力怕口径）；伤害分档 3/5/7。 */
(globalThis as Record<string, unknown>).__mcFireballExplode = (x: number, y: number, z: number): void => {
  explodeAt(x, y, z, {
    power: GHAST_FIREBALL.power,
    maxDamage: GHAST_FIREBALL.explosionDamage,
    dropChance: GHAST_FIREBALL.dropChance,
    falloff: GHAST_FIREBALL.explosionFalloff,
  });
};

/** 爆炸结算。块循环 |damage 循环 | 音画特效全部在这里。 */
export function explodeAt(cx: number, cy: number, cz: number, spec: ExplosionSpec): void {
  const R = spec.power;
  const falloff = spec.falloff ?? R * 2 + 1;
  const [dEasy, dNormal, dHard] = spec.maxDamage;
  const maxDamage = difficulty <= 1 ? dEasy : difficulty === 2 ? dNormal : dHard; // 和平无敌对，钳简单档
  const ci = Math.floor(cx), cj = Math.floor(cy), ck = Math.floor(cz);
  for (let dy = -R; dy <= R; dy++) for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
    if (dx * dx + dy * dy + dz * dz > R * R + 1) continue;
    const bx = ci + dx, by = cj + dy, bz = ck + dz;
    const b = getBlock(bx, by, bz);
    if (b === AIR || b === WATER || b === LAVA) continue;
    if (b === TNT) { setBlock(bx, by, bz, AIR); tntIgniter?.(bx, by, bz, 0.5 + Math.random()); continue; } // 链式：先移除本体再转引爆
    const def = BLOCKS[b];
    if (!def || def.hard === Infinity) continue;
    /* 容器侧表清理（D2.3）：爆炸直接 setBlock(AIR)，绕过 interaction.breakBlock 的清理路径
     * → 箱子/熔炉/漏斗等侧表只增不减（随存档序列化），且内容物凭空消失。
     * 在移除方块前触发钩子，让各容器模块自行清记录并散落内容物。 */
    runBlockDestroyHooks(bx, by, bz, b);
    if (Math.random() < spec.dropChance) {
      for (const d of blockLoot(b, { kind: 'pick', tier: 9 })) {
        for (let k = 0; k < d.count; k++) spawnDrop(bx + 0.5, by + 0.5, bz + 0.5, d.type);
      }
    }
    setBlock(bx, by, bz, AIR);
    ((globalThis as Record<string, unknown>).__mcReleaseStationAt as ((x: number, y: number, z: number) => void) | undefined)?.(bx, by, bz);
  }
  const falloffDamage = (px: number, py: number, pz: number): number =>
    Math.max(0, maxDamage * (1 - Math.hypot(px - cx, py - cy, pz - cz) / falloff));
  for (const o of mobs) {
    if (o === spec.exclude || o.dying !== undefined) continue;
    const dmg = falloffDamage(o.pos.x, o.pos.y + 0.6, o.pos.z);
    if (dmg <= 0) continue;
    o.health -= dmg; o.hurtT = 0.35; o.flee = 3.5; o.moving = true;
    const dl = Math.max(0.001, Math.hypot(o.pos.x - cx, o.pos.z - cz));
    o.kbx = (o.pos.x - cx) / dl * 8; o.kbz = (o.pos.z - cz) / dl * 8; o.kbT = 0.5;
    o.vel.y = Math.max(o.vel.y, 5);
    if (o.health <= 0 && o.dying === undefined) killMob(o);
  }
  {
    // 玩家伤害（击退略强于生物，官方爆炸击退显著）
    const pd = falloffDamage(player.pos.x, player.pos.y + 0.9, player.pos.z);
    if (pd > 0) {
      damage(pd, spec.cause ?? 'causeExplosion');
      const dl = Math.max(0.001, Math.hypot(player.pos.x - cx, player.pos.z - cz));
      player.vel.x += (player.pos.x - cx) / dl * 9; player.vel.z += (player.pos.z - cz) / dl * 9;
      player.vel.y = Math.max(player.vel.y, 6);
    }
  }
  burst(cx, cy, cz, 0x9a9a9a); burst(cx, cy + 0.5, cz, 0xff8a2a);
  playNoise(0.5, 'lowpass', 380, 0.55, 0.8, 60);
  playTone(90, 0.6, 'square', 0.5, 40);
}
