/* 我的世界 — 网页版
 * 雷暴闪电（Day18；官方 Thunderstorm）：暴雨中随机落雷。
 *  - 调度：weather === 'rain' 时按平均间隔 THUNDER_MEAN 秒的指数分布掷骰
 *    （lightningRoll(dt, current, random) 纯函数，注入 random 可测端点）。
 *  - 落点：玩家周围 ±20 格随机水平偏移，高度取天气模块登记的列顶（topsSource）。
 *  - 表现：白色柱状 mesh 闪现 0.25s + 低频轰鸣；命中玩家 2 格内 5 点伤害
 *    （causeLightning，generic 类别 —— 官方闪电伤害可被护甲与保护附魔减免）。
 *  - 边界：不着火、不改变降雨状态（见 docs/minecraft-alignment.md）。
 */
import * as THREE from 'three';
import { weather, wCur, columnTopAt } from './weather';
import { player } from './player';
import { scene } from './render';
import { playNoise } from './audio';
import { damage } from './survival';
import { villagerLightningCheck, creeperLightningCharge } from './entities';

/** 平均落雷间隔（秒）。官方雷暴密度无公开常数，取体验校准值。 */
export const THUNDER_MEAN = 20;
/** 命中玩家的判定半径与伤害（官方 Lightning：5 点）。 */
export const LIGHTNING_RADIUS = 2, LIGHTNING_DAMAGE = 5;
/** 落点水平散布半径。 */
export const STRIKE_SPREAD = 20;

/** 调度核心（纯函数）：返回本帧是否落雷。期望频率 = dt / MEAN（指数分布无记忆性逐帧掷骰）。 */
export function lightningRoll(dt: number, raining: boolean, current: number, random: () => number = Math.random): boolean {
  if (!raining || current <= 0) return false;
  return random() < dt / THUNDER_MEAN;
}

/* —— 闪现柱：单个 Mesh 复用（最多同时 1 道闪电，零稳态分配）—— */
const boltGeo = new THREE.BoxGeometry(0.24, 48, 0.24);
const boltMat = new THREE.MeshBasicMaterial({ color: 0xf4f8ff, transparent: true, opacity: 0.9 });
let bolt: THREE.Mesh | null = null;
let boltT = 0;

/** 本帧调度状态（跨帧累计的掷骰独立，无需保存）。 */
/** 一次落雷（R7-C D209 自 updateLightning 抽取，供引雷附魔复用）：闪现柱 + 雷鸣 +
 *  村民变女巫 / 苦力怕充能 + 玩家命中判定（官方闪电对实体 5 点伤害）。 */
export function lightningStrikeAt(sx: number, sz: number): void {
  const sy = columnTopAt(sx, sz);
  if (sy < 0) return; // 列顶未知（区块未加载/超出缓存范围）：本轮落雷跳过
  if (!bolt) { bolt = new THREE.Mesh(boltGeo, boltMat); scene.add(bolt); }
  bolt.position.set(sx + 0.5, sy + 24, sz + 0.5);
  boltT = 0.25;
  playNoise(0.4, 'lowpass', 240, 0.7, 0.9, 50); // 雷鸣
  villagerLightningCheck(sx, sz);
  creeperLightningCharge(sx, sz); // D109 官方 Charged Creeper：闪电充能（爆炸伤害 ×2）
  // 命中判定：落点距玩家水平与垂直都近时结算（官方：闪电对实体 5 点伤害）
  const dx = player.pos.x - (sx + 0.5), dy = player.pos.y - sy, dz = player.pos.z - (sz + 0.5);
  if (dx * dx + dz * dz <= LIGHTNING_RADIUS * LIGHTNING_RADIUS && dy > -2 && dy < 3) {
    damage(LIGHTNING_DAMAGE, 'causeLightning');
  }
}
export function updateLightning(dt: number): void {
  // 闪现柱淡出
  if (bolt) {
    boltT -= dt;
    if (boltT <= 0) { scene.remove(bolt); bolt = null; }
    else if (bolt.material === boltMat) boltMat.opacity = Math.max(0, 0.9 * boltT / 0.25);
  }
  if (!lightningRoll(dt, weather === 'rain', wCur.rain)) return;
  const ang = Math.random() * Math.PI * 2;
  const r = Math.random() * STRIKE_SPREAD; // 0..20 均匀：0 = 玩家头顶正中（官方闪电可贴身命中）
  lightningStrikeAt(Math.floor(player.pos.x + Math.cos(ang) * r), Math.floor(player.pos.z + Math.sin(ang) * r));
}
(globalThis as Record<string, unknown>).__lightningStrikeAt = lightningStrikeAt; // fx 引雷（避免 fx↔lightning 循环）

/** 测试钩子：移除闪现柱。 */
export function resetLightningRuntime(): void {
  if (bolt) { scene.remove(bolt); bolt = null; }
  boltT = 0;
}
