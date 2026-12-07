/* R33（D973-1002）埋藏宝藏：海岸沙滩下单宝箱（官方 Buried Treasure 简化）。
 * 走 extworldgen 后处理（直接写区块 u8 数据区，与晶洞外壳同通道——CHEST=29 ≤255 可直接进
 * stamp；extworldgen 在区块创建后重放，parity 比对的是 genChunkData 输出，不受影响）；
 * 藏宝图定位由 /locate buriedTreasure 提供（主线程挂 commands，调 buriedLocate）。
 * 官方依据（minecraft.wiki /w/Buried_Treasure 简化）：埋在海滩/沙滩下方、单箱；
 * 本项目 96 格区域 0.6 概率 + 海滩带门控（heightAt ∈ [SEA-1, SEA+2]，与 worldgen 列填充的
 * beach 带 SEA-1..SEA+1 对齐并放宽一格）；宝箱埋地表下 2 格，四周覆沙制造"埋藏"感。
 * 边界：战利品走 chest.ts genLoot 通用结构宝箱池（无专属表；奇观世界落在时代巨构场址内
 * 自动加 wonderLoot）；官方藏宝图（制图师交易获取）未实现，用 /locate 替代定位。 */
import { heightAt } from '../worldgen';
import { SEA } from '../config';
import { hash2 } from '../noise';
import { CHEST, SAND } from '../blocks';
import type { Chunk } from '../chunktypes';

export const BURIED_SALT = 0x33b9;

/** 海滩带门控：与 worldgen 列填充 beach 带（SEA-1..SEA+1）对齐并放宽到 SEA+2。 */
function beachBand(h: number): boolean {
  return h >= SEA - 1 && h <= SEA + 2;
}

/** 该 96 格区域是否有埋藏宝藏（确定性；40% 区域命中 → 海滩带门控过滤）。
 * y 不在此返回（stamp 时按 heightAt 现算——与场址列地形始终一致）。 */
export function buriedCenter(rx: number, rz: number): { x: number; z: number } | null {
  const r0 = hash2(rx * 233 + 81, rz * 233 + 82, BURIED_SALT);
  if (r0 > 0.6) return null;
  const x = rx * 96 + 12 + ((r0 * 5527) | 0) % 73; // 区域内偏移 12..84（不贴区域边）
  const z = rz * 96 + 12 + ((hash2(x, rz, BURIED_SALT ^ 0x15) * 5527) | 0) % 73;
  if (!beachBand(heightAt(x, z))) return null;
  return { x, z };
}

/** 在区块创建后重放本区块覆盖的埋藏宝藏（幂等；u8 直写数据区，与晶洞外壳同通道）。
 * 扫 ±1 邻域 96 格区域（残骸矿脉同款分组）；单宝箱单列不跨区块。 */
export function stampBuriedTreasure(c: Chunk): void {
  if (!c.data) return;
  const rx0 = Math.floor((c.cx * 16) / 96), rz0 = Math.floor((c.cz * 16) / 96);
  for (let rx = rx0 - 1; rx <= rx0 + 1; rx++) {
    for (let rz = rz0 - 1; rz <= rz0 + 1; rz++) {
      const v = buriedCenter(rx, rz);
      if (v) stampBuriedOne(c, v.x, v.z);
    }
  }
}

/** 单箱盖章：(bh-2) 层宝箱列 CHEST + (bh-1) 层本列 SAND（顶部封土）+ 四周 4 邻列 (bh-2)
 * 层 SAND（埋藏覆盖——h-2 可能已是 SAND/STONE，覆盖为 SAND）。邻列逐列裁剪到本区块
 * （跨区块邻列由该区块自己的 stamp 补上，与祭坛逐列裁剪同风格）；全 hash 确定性，无 Math.random。 */
function stampBuriedOne(c: Chunk, bx: number, bz: number): void {
  const data = c.data;
  if (!data) return;
  const bh = heightAt(bx, bz);
  const y = bh - 2;
  if (y < 1 || y >= 256) return;
  const inChunk = (x: number, z: number): boolean => (x >> 4) === c.cx && (z >> 4) === c.cz;
  // 四周 4 邻列埋藏覆盖（先于宝箱列判定：邻列属本区块就覆 SAND，不依赖宝箱列归属）
  const nb: readonly (readonly [number, number])[] = [[bx - 1, bz], [bx + 1, bz], [bx, bz - 1], [bx, bz + 1]];
  for (const [nx, nz] of nb) {
    if (inChunk(nx, nz)) data[(nx & 15) + (nz & 15) * 16 + y * 256] = SAND;
  }
  // 宝箱列：只写本区块覆盖的列（单列不跨区块）
  if (inChunk(bx, bz)) {
    data[(bx & 15) + (bz & 15) * 16 + y * 256] = CHEST;
    data[(bx & 15) + (bz & 15) * 16 + (bh - 1) * 256] = SAND; // 顶部封土
  }
}

/** /locate buriedTreasure：扫 fromX/fromZ 周围 radius 范围折算的 96 格区域网格，
 * 返回最近场址 [x, z]（无命中 null）。全坐标哈希，确定性。 */
export function buriedLocate(fromX: number, fromZ: number, radius = 128): [number, number] | null {
  const r = Math.ceil(radius / 96);
  const rx0 = Math.floor(fromX / 96), rz0 = Math.floor(fromZ / 96);
  let best: [number, number] | null = null;
  let bd = Infinity;
  for (let rx = rx0 - r; rx <= rx0 + r; rx++) {
    for (let rz = rz0 - r; rz <= rz0 + r; rz++) {
      const v = buriedCenter(rx, rz);
      if (!v) continue;
      const d = (v.x - fromX) * (v.x - fromX) + (v.z - fromZ) * (v.z - fromZ);
      if (d < bd) { bd = d; best = [v.x, v.z]; }
    }
  }
  return best;
}
