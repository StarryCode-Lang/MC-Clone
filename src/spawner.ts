/* 我的世界 — 网页版 · 第10波
 * 刷怪笼运行时（官方 /w/Monster_Spawner 的项目口径近似）：
 *  - 玩家 16 格内激活；每 0.5s 节拍遍历登记表（预算 16 格/拍，cursor 轮转——不扫区块）。
 *  - 生成判定：同类全局上限 6（官方 6×6×6 近域上限的全局近似）、全局生物总量 < 36、
 *    和平难度不生成；在笼体 ±3 水平 / ±2 垂直内找空气格（脚下实心）。
 *  - 冷却 10-20s/次（官方 200-800 tick 的项目中位近似）。
 *  - 登记/注销由 world.setBlock、world.applyChunkEdits、extworldgen 自然盖章三条路径维护。
 */
import { AIR } from './blocks';
import { dead, gameRules } from './config';
import { mobs, spawnMobAt } from './entities';
import { hostileSpawnAllowed } from './mobrules';
import { player, isSolid } from './player';
import { spawnerCellsArray, unregisterSpawner } from './spawner_registry';
import { getBlock } from './world';

export const SPAWNER_RANGE = 16;
export const SPAWNER_GLOBAL_CAP = 36;
export const SPAWNER_TYPE_CAP = 6;
export const SPAWNER_COOLDOWN_MIN = 10, SPAWNER_COOLDOWN_MAX = 20;
/* 第7型（R92 试炼密室）：凋灵骷髅笼 1011 走 SPAWNER_IDS 的既有 6+1 型通道——类型由
 * blocktables.spawnerMobOf(1011) === 'wither_skeleton' 推导，MOB_HEALTH 20 / 近战 8 / 模型已就位。
 * spawnMobAt 本身无维度门槛（位置由 heightAt 决定，不判下界），因此刷怪笼路径无需绕过；
 * 原生下界要塞仍由 extworldgen 直接写 1011（见 stampNetherFortresses）。此处仅把第 7 型
 * 纳入同类全局计数上限，既有 6 型语义不变。 */
const SPAWNER_MOB_TYPES: ReadonlySet<string> = new Set(['zombie', 'skeleton', 'spider', 'cave_spider', 'silverfish', 'blaze', 'wither_skeleton']);
let spawnerAcc = 0;
let spawnerCursor = 0;

/** 刷怪笼节拍（entities.updateMobs 每帧调用；内部 0.5s 门控 + 每拍预算）。 */
export function updateSpawners(dt: number): void {
  if (!gameRules.doMobSpawning || dead) return;
  spawnerAcc += dt;
  if (spawnerAcc < 0.5) return;
  spawnerAcc = 0;
  const list = spawnerCellsArray();
  if (list.length === 0) return;
  // 同类计数（0.5s 一次单遍扫描；登记制守则允许——不是逐规则 mobs.filter）。
  const counts = new Map<string, number>();
  for (const m of mobs) if (SPAWNER_MOB_TYPES.has(m.type)) counts.set(m.type, (counts.get(m.type) ?? 0) + 1);
  const px = player.pos.x, py = player.pos.y, pz = player.pos.z;
  const budget = Math.min(16, list.length);
  for (let n = 0; n < budget; n++) {
    const cell = list[spawnerCursor % list.length]!;
    spawnerCursor = (spawnerCursor + 1) % Math.max(1, list.length);
    if (getBlock(cell.x, cell.y, cell.z) === AIR) { unregisterSpawner(cell.x, cell.y, cell.z); continue; }
    if (cell.cd > 0) { cell.cd = Math.max(0, cell.cd - 0.5); continue; }
    if (!hostileSpawnAllowed()) continue;
    if (mobs.length >= SPAWNER_GLOBAL_CAP) continue;
    if ((counts.get(cell.type) ?? 0) >= SPAWNER_TYPE_CAP) continue;
    const d = Math.hypot(px - (cell.x + 0.5), py - cell.y, pz - (cell.z + 0.5));
    if (d > SPAWNER_RANGE) continue;
    if (spawnAround(cell.x, cell.y, cell.z, cell.type)) {
      counts.set(cell.type, (counts.get(cell.type) ?? 0) + 1);
      cell.cd = SPAWNER_COOLDOWN_MIN + Math.random() * (SPAWNER_COOLDOWN_MAX - SPAWNER_COOLDOWN_MIN);
    }
  }
}
function spawnAround(cx: number, cy: number, cz: number, type: string): boolean {
  for (let k = 0; k < 8; k++) {
    const x = cx + ((Math.random() * 7) | 0) - 3;
    const z = cz + ((Math.random() * 7) | 0) - 3;
    const y = cy + ((Math.random() * 5) | 0) - 2;
    if (getBlock(x, y, z) !== AIR || getBlock(x, y + 1, z) !== AIR) continue;
    if (!isSolid(getBlock(x, y - 1, z))) continue;
    const m = spawnMobAt(x, z, type);
    m.pos.set(x + 0.5, y, z + 0.5);
    m.group.position.copy(m.pos);
    m.home = { x: cx, z: cz };
    return true;
  }
  return false;
}
