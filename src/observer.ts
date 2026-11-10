/* 我的世界 — 网页版
 * 红石 III（D453）观察者运行时：背面方块更新检测 → 正面 0.1s 脉冲（开态 = 电源 15 进网络）。
 * 官方依据（minecraft.wiki，/w/Observer 2026-11-11 经 r.jina.ai 实抓）：
 *   - 观察背面方块：放置/破坏/状态变化（方块 ID 变化）→ 输出 2 游戏刻（0.1s）脉冲；
 *   - 脉冲从正面（输出面）发出，背面即观察面；
 *   - 配方 6 圆石 + 2 红石粉 + 下界石英。
 * 简化（与原版的已知差异，详见 docs/minecraft-alignment.md）：
 *   - 朝向走运行时侧表（存档 observers [[x,y,z,face]]），贴图六面对称（无方向箭头，边界）；
 *   - 只检测方块 ID 变化（官方含 tile/entity 变化与更细的 block state，边界）；
 *   - 实体移动不触发（官方通过方块更新间接覆盖，边界）。
 */
import { OBSERVER, OBSERVER_ON, isObserver } from './blocks';
import { getBlock, setBlock } from './world';
import { markSaveDirty } from './savedata';

export interface ObserverState { face: number; last: number; pulseT: number }
/** 观察者注册表："x,y,z" → { face（输出方向 0-5）, last（背面方块 ID）, pulseT（脉冲剩余秒）}。 */
export const observerState = new Map<string, ObserverState>();
const okeyOf = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
const DIRS6: ReadonlyArray<readonly [number, number, number]> =
  [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/** 放置登记：输出面朝玩家视线方向（官方：箭头/观察面朝玩家，输出面在后）。 */
export function registerObserver(x: number, y: number, z: number, lookX: number, lookZ: number): void {
  const face = Math.abs(lookX) >= Math.abs(lookZ) ? (lookX > 0 ? 0 : 1) : (lookZ > 0 ? 4 : 5);
  observerState.set(okeyOf(x, y, z), { face, last: -1, pulseT: 0 });
  markSaveDirty();
}
export function deleteObserverRecord(x: number, y: number, z: number): void {
  if (observerState.delete(okeyOf(x, y, z))) markSaveDirty();
}
/** 破坏时确保脉冲态复原（blockLoot 走 B.drop 通用路径；ON 态掉自身同 ID）。 */
export function breakObserver(x: number, y: number, z: number): void {
  deleteObserverRecord(x, y, z);
}
/** 每 0.1s 扫描：背面方块 ID 变化 → 脉冲；脉冲到期 → 熄灭。 */
let scanT = 0;
export function updateObservers(dt: number): void {
  if (!observerState.size) return;
  scanT -= dt;
  if (scanT > 0) return;
  scanT = 0.1;
  for (const [k, st] of observerState) {
    const [x, y, z] = k.split(',').map(Number);
    const t = getBlock(x, y, z);
    if (!isObserver(t)) { observerState.delete(k); continue; }
    // 脉冲到期 → 熄灭（官方 2 游戏刻 = 0.1s）
    if (st.pulseT > 0) {
      st.pulseT -= 0.1; // 到期检查按扫描节拍（官方 2gt = 0.1s；含扫描粒度的有效窗口 0.1-0.2s，边界）
      if (st.pulseT <= 0 && t === OBSERVER_ON) setBlock(x, y, z, OBSERVER);
    }
    // 背面方块更新检测（face = 输出方向，观察面 = 反方向）
    const [dx, dy, dz] = DIRS6[st.face];
    const watched = getBlock(x - dx, y - dy, z - dz);
    if (st.last !== -1 && watched !== st.last && t === OBSERVER) {
      setBlock(x, y, z, OBSERVER_ON); // 开态 = 电源 15，经 notifyRedstone 进网络
      st.pulseT = 0.2; // 两个扫描周期（官方 2 游戏刻 + 扫描粒度余量）
    }
    st.last = watched;
  }
}
/** 存档钩子注册（朝向随存档；last/pulseT 运行时恢复）。 */
globalThis.__observerSerializer = () => {
  const out: number[][] = [];
  for (const [k, st] of observerState) {
    const [x, y, z] = k.split(',').map(Number);
    out.push([x, y, z, st.face]);
  }
  return out;
};
function restoreObservers(obj: unknown): void {
  observerState.clear();
  if (!Array.isArray(obj)) return;
  for (const o of obj as unknown[]) {
    if (!Array.isArray(o) || o.length !== 4) continue;
    observerState.set(o[0] + ',' + o[1] + ',' + o[2], { face: o[3] as number, last: -1, pulseT: 0 });
  }
}
globalThis.__observerRestorer = restoreObservers;
/** 供 autotest 读取状态。 */
export function observerDebugForTest(x: number, y: number, z: number): { face: number; pulse: boolean } {
  const st = observerState.get(okeyOf(x, y, z));
  return { face: st?.face ?? -1, pulse: st !== undefined && st.pulseT > 0 };
}
