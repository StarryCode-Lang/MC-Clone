/* 我的世界 — 网页版
 * 第16波：考古系统（刷子 + 可疑沙/沙砾）—— 纯规则 + 有界进度登记，零 DOM。
 *
 * 官方依据（minecraft.wiki，2026-11-21 抓取 /w/Archaeology /w/Brush /w/Suspicious_Sand）：
 *  - 刷子对可疑沙/沙砾持续使用约 1 秒（本项目按 3 次右键、每次 +1/3 进度近似）；
 *  - 刷净后方块变为普通沙/沙砾并产出 1 条考古战利品（陶片/绿宝石/铁锭/金锭/钻石/煤炭/种子/骨头）；
 *  - 可疑方块未刷净被破坏时不掉落（BLOCKS.drop=0，见 blocks.ts）。
 *
 * 性能：进度表只登记正在刷的坐标（玩家交互触发，最多几十条），不遍历世界；
 * 本模块不新增周期 tick。
 */
import { hash2 } from './noise';
import {
  IT_BONE, IT_COAL, IT_DIAMOND, IT_EMERALD, IT_GOLD_INGOT, IT_IRON_INGOT, IT_POTTERY_SHERD,
  IT_SEEDS,
} from './blocks';

/** 刷净所需次数（每次右键 +1/3）。 */
export const BRUSH_STEPS = 3;
const brushSalt = 0x16b0;
const progress = new Map<string, number>();
const keyOf = (x: number, y: number, z: number): string => x + ',' + y + ',' + z;

export interface ArchaeologyLoot { type: number; count: number }

/** 单个可疑方块的考古战利品（确定性：同坐标同结果；random 可注入仅用于契约端点）。 */
export function archaeologyLootAt(x: number, y: number, z: number, random: () => number = () => hash2(x * 31 + y, z * 17 - y, brushSalt ^ 0x1a)): ArchaeologyLoot[] {
  const r = random();
  if (r < 0.34) return [{ type: IT_POTTERY_SHERD, count: 1 }];
  if (r < 0.46) return [{ type: IT_EMERALD, count: 1 }];
  if (r < 0.62) return [{ type: IT_IRON_INGOT, count: 1 }];
  if (r < 0.72) return [{ type: IT_GOLD_INGOT, count: 1 }];
  if (r < 0.75) return [{ type: IT_DIAMOND, count: 1 }];
  if (r < 0.85) return [{ type: IT_COAL, count: 1 }];
  if (r < 0.93) return [{ type: IT_SEEDS, count: 1 }];
  return [{ type: IT_BONE, count: 1 }];
}

/** 当前刷子进度 0..1（未登记 = 0）。 */
export function brushProgressAt(x: number, y: number, z: number): number {
  return Math.min(1, (progress.get(keyOf(x, y, z)) ?? 0) / BRUSH_STEPS);
}

/** 刷一次：返回新进度与完成时的战利品（完成即清空进度登记）。 */
export function brushOnce(x: number, y: number, z: number, random?: () => number): {
  progress: number; done: boolean; loot: ArchaeologyLoot[];
} {
  const k = keyOf(x, y, z);
  const n = Math.min(BRUSH_STEPS, (progress.get(k) ?? 0) + 1);
  if (n >= BRUSH_STEPS) {
    progress.delete(k);
    return { progress: 1, done: true, loot: archaeologyLootAt(x, y, z, random) };
  }
  progress.set(k, n);
  return { progress: n / BRUSH_STEPS, done: false, loot: [] };
}

/** 方块被移除/替换时清理残留进度（非必需的正确性守卫，避免坐标复用串进度）。 */
export function clearBrushProgress(x: number, y: number, z: number): void {
  progress.delete(keyOf(x, y, z));
}

/** 测试钩子：清空全部进度。 */
export function resetArchaeology(): void { progress.clear(); }
/** 测试钩子：当前登记数。 */
export function brushProgressCount(): number { return progress.size; }