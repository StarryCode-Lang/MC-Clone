/* 我的世界 — 网页版
 * 红石 III（D440）绊线纯规则层（零 world 依赖，node 可直跑）。
 * 官方依据（minecraft.wiki，/w/Tripwire_Hook 2026-11-11 经 r.jina.ai 实抓）：
 *   - 两个绊线钩面对面、中间 1-40 格水平直线绊线（"two tripwire hooks facing each other，
 *     with a straight horizontal line of 1-40 tripwire between them"）；
 *   - 实体命中盒穿过绊线 → 钩输出满强度 15；离开 → 熄灭；
 *   - 无剪刀破坏绊线 → 钩发 0.5s（5 红石刻）脉冲；剪刀剪线 → 无脉冲。
 * 简化（与原版的已知差异，详见 docs/minecraft-alignment.md）：
 *   - 钩只支持侧面挂载（hit.fx/fz），不支持顶/底面；
 *   - 实体判定用「脚部格重合」（与压力板同型），不是官方完整命中盒相交；
 *   - 绊线链接不检查中间格的遮挡细类（空气或绊线即可，其他方块断开）；
 *   - 平行/交叉线取最近的一对面对面钩（每格单轴）。
 */
import {
  AIR, REPEATER_DIRS,
  isTripwireHook, isTripwire, tripwireHookDir, tripwireId,
} from './blocks';

/** 链接扫描上限（官方 1-40 格）。 */
export const TRIPWIRE_LINK_LIMIT = 40;

export type RsGet = (x: number, y: number, z: number) => number;

/** 从 (x,y,z) 沿两轴扫描面对面钩对。返回 { axis, hooks }：
 *  axis 0=x 轴 / 1=z 轴 / -1=未链接；hooks = 两端钩的坐标（面向绊线）。
 *  线长（d1+d2−1，含本格）必须 ≤ 40（官方 "1-40 tripwire between them"）。 */
export function tripwireLinkScan(get: RsGet, x: number, y: number, z: number,
  limit = TRIPWIRE_LINK_LIMIT): { axis: number; hooks: Array<[number, number, number]> } {
  for (const axis of [0, 1]) {
    const [dx, dz] = axis === 0 ? [1, 0] : [0, 1];
    const hooks: Array<[number, number, number]> = [];
    const dists: number[] = [];
    let ok = true;
    for (const sgn of [1, -1]) {
      let found: [number, number, number] | null = null;
      let fd = 0;
      for (let i = 1; i <= limit; i++) {
        const cx = x + dx * i * sgn, cz = z + dz * i * sgn;
        const t = get(cx, y, cz);
        if (isTripwireHook(t)) {
          // 钩必须面向绊线（朝向向量 + 钩位 == 下一格朝线方向）
          const [hdx, hdz] = REPEATER_DIRS[tripwireHookDir(t)];
          if (cx + hdx === x + dx * (i - 1) * sgn && cz + hdz === z + dz * (i - 1) * sgn) {
            found = [cx, y, cz];
            fd = i;
          }
          break; // 无论面向与否，首个钩即停止该方向扫描
        }
        if (!isTripwire(t)) break; // 线必须连续（缺口/其他方块断开，官方电路语义）
      }
      if (!found) { ok = false; break; }
      hooks.push(found);
      dists.push(fd);
    }
    if (ok && hooks.length === 2 && dists[0]! + dists[1]! - 1 <= limit) return { axis, hooks };
  }
  return { axis: -1, hooks: [] };
}

/** 绊线目标 ID（含链接轴向）。axis=-1 → 未链接（按 x 轴 0 显示）。 */
export function tripwireTargetId(axis: number, active: boolean): number {
  return tripwireId(axis >= 0 ? axis : 0, active);
}
