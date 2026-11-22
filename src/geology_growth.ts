/* 第15波（交互方块与生长系）：紫水晶母岩 / 滴水石锥生长
 *
 * 性能守则对齐 crops.ts：
 *   - 登记制（geology_registry.ts），周期 tick 只遍历登记集合；
 *   - 0.25s 处理拍 + 每拍预算（BUDDING_BUDGET / DRIPSTONE_BUDGET），轮转游标；
 *   - 不新建世界网格（芽/石锥几何在 redstone_ext 按 ID 缓存共享）。
 *
 * 官方口径（minecraft.wiki，2026-11-21 实抓）：
 *   - 紫水晶母岩：每个随机刻 20% 概率随机选一面长小芽；芽经小/中/大/簇 4 阶段；
 *     随机刻 3/4096/刻 → 本项目每 0.25s（5 刻）概率 BUDDING_GROWTH_CHANCE=0.0007。
 *   - 滴水石锥：悬于滴水石下方且上方有水才生长；单次 1.138%/随机刻，最长 8 格；
 *     项目按 0.25s 拍率换算并再放缓 20×（官方宏观约 100 分钟/格，项目约 7 分钟/格）。
 */

import {
  AIR, WATER, BUDDING_AMETHYST, isBuddingAmethyst, AMETHYST_FACE_DIRS, AMETHYST_STAGES,
  amethystBudId, amethystBudFaceOf, amethystBudStageOf, isAmethystBud,
  BUDDING_GROWTH_CHANCE,
  DRIPSTONE_BLOCK, DRIPSTONE_MAX_LENGTH, DRIPSTONE_GROWTH_CHANCE,
  dripstonePointId, isPointedDripstone, dripstoneOrientOf, dripstoneThicknessOf,
} from './blocks';
import { getBlock, setBlock } from './world';
import { player } from './player';
import { spawnParticles } from './fx';
import {
  buddingArray, dripstoneArray, geologyUnpack,
  unregisterBuddingAmethyst, unregisterPointedDripstone,
} from './geology_registry';

const STEP_SECONDS = 0.25;
const BUDDING_BUDGET = 64;
const DRIPSTONE_BUDGET = 64;
let acc = 0, buddingCursor = 0, dripCursor = 0;

/** 母岩一次生长尝试（random 可注入契约）：成功返回 'spawn' / 'advance'，否则 null。
 *  官方：随机选一面；目标必须是空气（项目同样允许水源格——官方 water source 可长芽，
 *  但项目把水格视作不可占用，避免芽把水替换掉）。已有芽 → 阶段 +1（≤ 簇）。 */
export function buddingGrowOnce(x: number, y: number, z: number, random: () => number = Math.random): 'spawn' | 'advance' | null {
  if (getBlock(x, y, z) !== BUDDING_AMETHYST) return null;
  const face = Math.min(AMETHYST_FACE_DIRS.length - 1, Math.floor(random() * AMETHYST_FACE_DIRS.length));
  const [dx, dy, dz] = AMETHYST_FACE_DIRS[face]!;
  const tx = x + dx, ty = y + dy, tz = z + dz;
  const cur = getBlock(tx, ty, tz);
  if (cur === AIR) {
    setBlock(tx, ty, tz, amethystBudId(face, 0));
    return 'spawn';
  }
  if (isAmethystBud(cur)) {
    const f = amethystBudFaceOf(cur), st = amethystBudStageOf(cur);
    if (st >= AMETHYST_STAGES - 1) return null;
    setBlock(tx, ty, tz, amethystBudId(f, st + 1));
    return 'advance';
  }
  return null;
}

/** 石锥列信息（纯函数）：该格若是下垂石锥的尖端，返回列顶/长度/是否湿润。
 *  wet = 列顶上方为滴水石且滴水石上方为水（官方「悬挂在滴水石下方且上方有水」）。 */
export function stalactiteColumn(
  get: (x: number, y: number, z: number) => number, x: number, y: number, z: number,
): { topY: number; length: number; wet: boolean } | null {
  const t = get(x, y, z);
  if (!isPointedDripstone(t) || dripstoneOrientOf(t) !== 0 || dripstoneThicknessOf(t) !== 0) return null;
  let topY = y;
  let guard = 0;
  while (guard++ < 16) {
    const above = get(x, topY + 1, z);
    if (isPointedDripstone(above) && dripstoneOrientOf(above) === 0) { topY++; continue; }
    break;
  }
  const attached = get(x, topY + 1, z);
  const wet = attached === DRIPSTONE_BLOCK && get(x, topY + 2, z) === WATER;
  return { topY, length: topY - y + 1, wet };
}

/** 石锥一次生长（random 可注入契约）：湿润、未达 8 格、下方空气 → 尖端变锥部 + 下方新尖端。
 *  返回是否生长。 */
export function dripstoneGrowOnce(x: number, y: number, z: number, random: () => number = Math.random): boolean {
  const col = stalactiteColumn(getBlock, x, y, z);
  if (!col || !col.wet || col.length >= DRIPSTONE_MAX_LENGTH) return false;
  if (random() >= DRIPSTONE_GROWTH_CHANCE * 0.05) return false;
  if (getBlock(x, y - 1, z) !== AIR || y - 1 < 1) return false;
  setBlock(x, y, z, dripstonePointId(0, 1));
  setBlock(x, y - 1, z, dripstonePointId(0, 0));
  return true;
}

/** 滴落粒子（仅玩家 24 格内，低频）：湿润石锥尖端偶尔落一滴水。 */
function dripParticlesAt(x: number, y: number, z: number): void {
  const dx = x + 0.5 - player.pos.x, dz = z + 0.5 - player.pos.z;
  if (Math.abs(dx) > 24 || Math.abs(dz) > 24) return;
  if (Math.random() >= 0.02) return;
  spawnParticles(x, y, z, 8, 1);
}

/** 主循环 0.25s 拍（main.ts 在 updateCrops 同层调用）。 */
export function updateGeologyGrowth(dt: number): void {
  acc += dt;
  if (acc < STEP_SECONDS) return;
  let steps = Math.min(4, Math.floor(acc / STEP_SECONDS));
  acc -= steps * STEP_SECONDS;
  while (steps-- > 0) {
    // —— 母岩 ——
    const buds = buddingArray();
    if (buds.length) {
      const n = Math.min(BUDDING_BUDGET, buds.length);
      for (let i = 0; i < n; i++) {
        const p = buds[(buddingCursor + i) % buds.length]!;
        const [x, y, z] = geologyUnpack(p);
        if (!isBuddingAmethyst(getBlock(x, y, z))) { unregisterBuddingAmethyst(x, y, z); continue; }
        if (Math.random() < BUDDING_GROWTH_CHANCE) buddingGrowOnce(x, y, z);
      }
      buddingCursor = (buddingCursor + n) % buds.length;
    }
    // —— 滴水石锥 ——
    const points = dripstoneArray();
    if (points.length) {
      const n = Math.min(DRIPSTONE_BUDGET, points.length);
      for (let i = 0; i < n; i++) {
        const p = points[(dripCursor + i) % points.length]!;
        const [x, y, z] = geologyUnpack(p);
        const t = getBlock(x, y, z);
        if (!isPointedDripstone(t)) { unregisterPointedDripstone(x, y, z); continue; }
        if (dripstoneOrientOf(t) !== 0 || dripstoneThicknessOf(t) !== 0) continue;
        const col = stalactiteColumn(getBlock, x, y, z);
        if (!col) continue;
        if (col.wet) {
          dripParticlesAt(x, y, z);
          dripstoneGrowOnce(x, y, z);
        }
      }
      dripCursor = (dripCursor + n) % points.length;
    }
  }
}

/** 测试钩子：已登记数量（geology_registry 转出）。 */
export { geologyTrackedCount } from './geology_registry';
/** 测试钩子：重置轮转游标/累加器（契约隔离）。 */
export function resetGeologyGrowthRuntime(): void {
  acc = 0; buddingCursor = 0; dripCursor = 0;
}