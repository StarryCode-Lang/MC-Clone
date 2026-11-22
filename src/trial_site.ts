/* 我的世界 — 网页版 · 第19波（R92）
 * 试炼密室的「世界生成盖章」薄层：只依赖 blocks / worldgen / spawner_registry（零 three/DOM），
 * 因此可以被 extworldgen（stream 主线程通道、worldgen worker 的同源代码图）安全引入。
 * 运行时波次/宝库逻辑在 trial_chamber.ts（依赖 entities/player，故意与主生成图隔离）。
 *
 * 官方 /w/Trial_Chamber：大厅中央试炼刷怪笼 + 宝库房间宝库。本项目沿用第16波既有
 * trialChamberCenter(192 格 cell) 结构中心，按空气守卫幂等直写 u16 数据区（世界生成
 * 盖章绝不写 chunkEdits，避免被当成玩家编辑持久化），随后补登记试炼笼坐标表。
 */
import { AIR, TRIAL_SPAWNER, TRIAL_SPAWNER_ACTIVE, VAULT } from './blocks';
import { H } from './config';
import type { Chunk } from './chunktypes';
import { registerTrialSpawner } from './spawner_registry';
import { heightAt, trialChamberCenter, trialChamberVaultAt } from './worldgen';

const CELL = 192;

function dataAt(c: Chunk, x: number, y: number, z: number): number | undefined {
  if ((x >> 4) !== c.cx || (z >> 4) !== c.cz || y < 1 || y >= H || !c.data) return undefined;
  return c.data[(x & 15) + (z & 15) * 16 + y * 256];
}
function writeData(c: Chunk, x: number, y: number, z: number, t: number): boolean {
  if ((x >> 4) !== c.cx || (z >> 4) !== c.cz || y < 1 || y >= H || !c.data) return false;
  c.data[(x & 15) + (z & 15) * 16 + y * 256] = t;
  return true;
}

/** 在本区块覆盖的试炼密室里放 1 个试炼刷怪笼（大厅中央地面）与 1 个宝库（宝库房间）。幂等。 */
export function stampTrialSite(c: Chunk): void {
  if (!c.data) return;
  const x0 = c.cx * 16, z0 = c.cz * 16;
  for (let rx = Math.floor(x0 / CELL) - 1; rx <= Math.floor((x0 + 15) / CELL) + 1; rx++) {
    for (let rz = Math.floor(z0 / CELL) - 1; rz <= Math.floor((z0 + 15) / CELL) + 1; rz++) {
      const s = trialChamberCenter(rx, rz);
      if (!s) continue;
      const y = s.y;
      const cy = Number.isFinite(y) ? y : heightAt(s.x, s.z) + 1; // 结构中心缺 y 时退化为地表高度
      if ((s.x >> 4) === c.cx && (s.z >> 4) === c.cz) {
        const cur = dataAt(c, s.x, cy, s.z);
        if (cur !== undefined && (cur === TRIAL_SPAWNER || cur === TRIAL_SPAWNER_ACTIVE)) {
          registerTrialSpawner(s.x, cy, s.z); // 重复盖章：仅补登记
        } else if (cur === AIR && writeData(c, s.x, cy, s.z, TRIAL_SPAWNER)) {
          registerTrialSpawner(s.x, cy, s.z);
        }
      }
      const vx = s.x + 12, vy = cy, vz = s.z + 1;
      if ((vx >> 4) !== c.cx || (vz >> 4) !== c.cz) continue;
      if (!trialChamberVaultAt(vx, vz)) continue;
      if (dataAt(c, vx, vy, vz) === AIR) writeData(c, vx, vy, vz, VAULT);
    }
  }
}
