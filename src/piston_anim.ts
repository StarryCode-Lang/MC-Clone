/* R41（2026-11-15）活塞移动动画 —— 纯规则层（零 world/DOM 依赖，node 契约可直测）。
 *
 * 官方依据（2026-11-15 实抓 https://r.jina.ai/https://minecraft.wiki/w/Piston）：
 *  - 活塞伸出/收回时，活塞头与被移动方块作为「移动方块实体」在 2 游戏刻（0.1s）内
 *    从源格匀速滑动到目标格，动画结束后才成为普通方块。
 *  - 伸出：头从活塞体格滑到头格；被推方块从原格滑到新格。
 *  - 收回：头从头格滑回体格后消失；粘性活塞拉回的方块随头一起缩回体格。
 *
 * 本项目模型（边界写入 docs/minecraft-alignment.md）：
 *  - 数据瞬时写入（红石链下一拍语义与 R40 前一致），动画只作用于渲染层：
 *    源格/目标格/活塞体格在动画期间由临时网格按线性插值显示，结束后交还正式对账。
 *  - 线性匀速插值（官方移动方块实体即匀速 lerp）。
 */

import { PISTON_DIRS } from './blocktables';

/** 官方 2 游戏刻 = 0.1s。 */
export const PISTON_ANIM_SECONDS = 0.1;

export type Cell = readonly [number, number, number];
/** 一个被动画的格子：从 from 匀速滑动到 to（t 仅供渲染层取几何）。 */
export interface PistonAnimCell { from: Cell; to: Cell; t: number }
export interface PistonAnimJob {
  cells: PistonAnimCell[];
  /** 开始时刻（redstone_ext 的 clock，秒）。 */
  start: number;
  dur: number;
}

/** 登记一次移动动画（cells 为空时返回 null —— 无可动画内容）。 */
export function beginAnim(cells: PistonAnimCell[], start: number, dur: number = PISTON_ANIM_SECONDS): PistonAnimJob | null {
  if (!cells.length) return null;
  return { cells: cells.slice(), start, dur: Math.max(1e-6, dur) };
}

/** 动画进度 0..1（超出区间按 0/1 截断；结束后恒为 1）。 */
export function animProgress(job: PistonAnimJob, now: number): number {
  if (now <= job.start) return 0;
  if (now >= job.start + job.dur) return 1;
  return (now - job.start) / job.dur;
}

export function animDone(job: PistonAnimJob, now: number): boolean {
  return now >= job.start + job.dur;
}

/** 第 i 个格子的插值位置（浮点「格左下角」坐标；渲染层 mesh.position = (x+0.5, y, z+0.5)）。 */
export function animCellPosition(job: PistonAnimJob, now: number, i: number): [number, number, number] {
  const c = job.cells[i];
  const p = animProgress(job, now);
  return [
    c.from[0] + (c.to[0] - c.from[0]) * p,
    c.from[1] + (c.to[1] - c.from[1]) * p,
    c.from[2] + (c.to[2] - c.from[2]) * p,
  ];
}

/** 该 job 涉及的所有格子键（渲染对账需跳过：源格/目标格都在动画接管期）。 */
export function animCellKeys(job: PistonAnimJob): string[] {
  const keys: string[] = [];
  for (const c of job.cells) {
    keys.push(c.from[0] + ',' + c.from[1] + ',' + c.from[2]);
    keys.push(c.to[0] + ',' + c.to[1] + ',' + c.to[2]);
  }
  return keys;
}

/** 活塞头动画格：伸出 = 体格→头格、收回 = 头格→体格（头在动画结束时消失）。 */
export function headAnimCell(bodyCell: Cell, dir: number, headBlockId: number, retract: boolean): PistonAnimCell {
  const [dx, dy, dz] = PISTON_DIRS[dir & 7] ?? PISTON_DIRS[0];
  const headCell: Cell = [bodyCell[0] + dx, bodyCell[1] + dy, bodyCell[2] + dz];
  return retract ? { from: headCell, to: bodyCell, t: headBlockId } : { from: bodyCell, to: headCell, t: headBlockId };
}
