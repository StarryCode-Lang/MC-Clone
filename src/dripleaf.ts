/* 我的世界 — 网页版
 * 第14波：大型垂滴叶（Big Dripleaf）倾斜状态机。
 *
 * 官方（minecraft.wiki /w/Big_Dripleaf，2026-11-21 抓取）：
 *   - 玩家/实体站上叶片后叶片逐渐倾斜：无 → 部分 → 不稳 → 完全倾斜；
 *   - 完全倾斜后叶片成为非碰撞状态，实体下坠；约 1 秒后叶片复位；
 *   - 骨粉可让小型垂滴叶长成大型垂滴叶（本项目在 interaction 骨粉通道接线）。
 * 本项目口径（简化，见 alignment 第14波行）：
 *   - 只检测玩家（其它实体不触发倾覆——同 R40/R41 弹射/随块「只作用于玩家」边界）；
 *   - 倾斜总时长 1.5s（0.5s/档），完全倾斜 1s 后复位（官方 1 秒复位）；
 *   - 状态编码在方块 ID（1990-1993），随 chunkEdits 自动持久化；
 *   - 计时侧表不落档（读档回退无倾斜——同楼梯朝向/蜂巢蜜位边界）。
 *
 * 性能：每帧只查玩家所在 1-2 格 + 侧表里正在倾斜的少量格（登记制），无区块遍历。
 */
import { getBlock, setBlock } from './world';
import { decodeEditCell, registerTimedBlockRehydrator } from './timed_blocks';
import { player } from './player';
import { isBigDripleaf, bigDripleafId, bigDripleafTiltOf } from './blocks';

/** 每档倾斜所需站立时间（秒）。 */
export const DRIPLEAF_TILT_SECONDS = 0.5;
/** 完全倾斜后复位时间（秒）。 */
export const DRIPLEAF_RESET_SECONDS = 1.0;

/** 纯状态推进：返回新的倾斜档与累计计时（供契约直测；不读世界）。
 *  standing = 玩家仍站上；held = 当前格累计站立秒数。 */
export function dripleafStep(tilt: number, standing: boolean, held: number, dt: number): { tilt: number; held: number } {
  const cur = Math.max(0, Math.min(3, tilt | 0));
  if (cur >= 3) return { tilt: 3, held: 0 }; // 完全倾斜由复位计时器单独接管
  if (!standing) return { tilt: 0, held: 0 }; // 离叶即复位（官方：未完全倾斜时离开会缓缓回正）
  const h = held + Math.max(0, dt);
  const want = Math.min(2, Math.floor(h / DRIPLEAF_TILT_SECONDS)); // 0..2（3 由调用方落格）
  const next = Math.max(cur, want);
  if (next >= 2 && h >= DRIPLEAF_TILT_SECONDS * 3) return { tilt: 2, held: h };
  return { tilt: next, held: h };
}

/** 倾斜侧表：格键 → 累计站立秒数；复位表：格键 → 剩余复位秒数。 */
const tiltHeld = new Map<string, number>();
const resetLeft = new Map<string, number>();
const keyOf = (x: number, y: number, z: number): string => x + ',' + y + ',' + z;

/* 补登记（D2.6 / D2.18）：垂滴叶的倾斜档位编码在方块 ID 里（1990-1993，随 chunkEdits 落档），
 * 但「复位倒计时」与「站立累计」是纯内存侧表 → 区块重建/读档后叶片停在完全倾斜档
 * （非碰撞、玩家下坠）且永不复位。这里在区块编辑回放时补登记复位计时。 */
registerTimedBlockRehydrator((cx, cz, edits) => {
  for (const [i, t] of edits) {
    if (!isBigDripleaf(t)) continue;
    const tilt = bigDripleafTiltOf(t);
    if (tilt < 3) continue; // 仅完全倾斜档需要复位计时
    const [x, y, z] = decodeEditCell(cx, cz, i);
    const k = keyOf(x, y, z);
    if (!resetLeft.has(k)) resetLeft.set(k, DRIPLEAF_RESET_SECONDS);
  }
});

/** 玩家脚下的大型垂滴叶格（脚在 y+1 顶面时返回 y；完全倾斜下坠后仍命中同格）。 */
function playerLeafCell(): [number, number, number] | null {
  const px = player.pos.x, py = player.pos.y, pz = player.pos.z;
  const bx = Math.floor(px), bz = Math.floor(pz);
  for (const by of [Math.floor(py) - 1, Math.floor(py)]) {
    const t = getBlock(bx, by, bz);
    if (!isBigDripleaf(t)) continue;
    if (Math.abs(px - (bx + 0.5)) > 0.55 || Math.abs(pz - (bz + 0.5)) > 0.55) continue;
    // 只有脚落在叶片顶面附近才算站立（完全倾斜档不站）
    if (bigDripleafTiltOf(t) >= 3) continue;
    if (py - by > 1.35) continue;
    return [bx, by, bz];
  }
  return null;
}

/** 每帧推进（updateRedstoneExt 调用；O(玩家所在 1-2 格 + 侧表规模)）。 */
export function updateDripleaf(dt: number): void {
  // 1) 已完全倾斜的格：复位倒计时
  if (resetLeft.size) {
    for (const [k, left] of resetLeft) {
      const rem = left - dt;
      if (rem > 0) { resetLeft.set(k, rem); continue; }
      resetLeft.delete(k);
      const [x, y, z] = k.split(',').map(Number);
      if (isBigDripleaf(getBlock(x, y, z)) && bigDripleafTiltOf(getBlock(x, y, z)) >= 3) {
        setBlock(x, y, z, bigDripleafId(0));
      }
    }
  }
  // 2) 玩家站立推进
  const cell = playerLeafCell();
  const curKey = cell ? keyOf(cell[0], cell[1], cell[2]) : null;
  // 离开叶片：其余正在累计的格立即回正（官方未完全倾斜离开会复位）
  for (const [k] of tiltHeld) {
    if (k === curKey) continue;
    tiltHeld.delete(k);
    const [x, y, z] = k.split(',').map(Number);
    const t = getBlock(x, y, z);
    if (isBigDripleaf(t) && bigDripleafTiltOf(t) < 3) setBlock(x, y, z, bigDripleafId(0));
  }
  if (!cell) return;
  const [x, y, z] = cell;
  const t = getBlock(x, y, z);
  const tilt = bigDripleafTiltOf(t);
  if (tilt < 0) return;
  const held = tiltHeld.get(curKey!) ?? 0;
  const next = dripleafStep(tilt, true, held, dt);
  tiltHeld.set(curKey!, next.held);
  if (next.held >= DRIPLEAF_TILT_SECONDS * 3) {
    // 第三档：完全倾斜（非碰撞，玩家下坠）→ 进入复位倒计时
    if (tilt !== 3) setBlock(x, y, z, bigDripleafId(3));
    tiltHeld.delete(curKey!);
    resetLeft.set(curKey!, DRIPLEAF_RESET_SECONDS);
    return;
  }
  if (tilt !== next.tilt) setBlock(x, y, z, bigDripleafId(next.tilt));
}

/** 测试隔离：清空计时侧表（不影响世界方块）。 */
export function resetDripleafRuntime(): void {
  tiltHeld.clear();
  resetLeft.clear();
}
