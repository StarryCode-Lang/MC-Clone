/* 我的世界 — 网页版
 * 避雷针（第13波；官方 /w/Lightning_Rod）：闪电在 128 格内命中时改落避雷针顶，
 * 命中后输出 15 级红石信号 8 游戏刻（0.4s），随后回到关态。
 *
 * 本模块只做登记表 + 计时（零 THREE / 零 world import，node 契约可直跑）：
 *   - 放置/破坏 → redstone.ts notifyRedstone 调 noteLightningRod（世界编辑主路径）；
 *   - 区块加载 → redstone_ext.syncSweep 遍历 ext 登记表时补登记（世界生成/读档路径）；
 *   - lightning.ts 每帧调 updateLightningRods(dt, getBlock, setBlock) 到期关断；
 *   - lightningStrikeAt 调 nearestLightningRod / strikeLightningRod 改落点。
 * 性能：rodCells 只在闪电/Rod 事件时线性遍历（稀疏集合），无周期全表对账。 */
import { isLightningRod, lightningRodLit, LIGHTNING_ROD, LIGHTNING_ROD_ON } from './blocks';

/** 官方避雷针引雷半径（128 格，/w/Lightning_Rod）。 */
export const LIGHTNING_ROD_REDIRECT_RADIUS = 128;
/** 命中后红石信号时长（官方 8 游戏刻 = 0.4s）。 */
export const LIGHTNING_ROD_SIGNAL_SECONDS = 0.4;

const rodCells = new Set<string>();
/** 点亮中的避雷针 → 到期时刻（模块时钟，秒）。 */
const litUntil = new Map<string, number>();
let clock = 0;

const keyOf = (x: number, y: number, z: number): string => x + ',' + y + ',' + z;
const parseKey = (k: string): [number, number, number] => {
  const [x, y, z] = k.split(',').map(Number);
  return [x | 0, y | 0, z | 0];
};

/** 放置/破坏/状态更新钩子（幂等）：非避雷针 → 注销；ON 态且无计时（读档/区块重建）→ 补 0.4s 到期。 */
export function noteLightningRod(x: number, y: number, z: number, t: number): void {
  const k = keyOf(x, y, z);
  if (!isLightningRod(t)) {
    rodCells.delete(k);
    litUntil.delete(k);
    return;
  }
  rodCells.add(k);
  if (lightningRodLit(t) && !litUntil.has(k)) litUntil.set(k, clock + LIGHTNING_ROD_SIGNAL_SECONDS);
}

/** 区块数据释放/卸载时批量注销（mesher.updateChunks 调用；重载后由 syncSweep 补登记）。
 *  避免远距离卸载格永久留在 rodCells，使集合随探索无界增长。 */
export function lightningRodUnregisterChunk(cx: number, cz: number): void {
  for (const k of rodCells) {
    const [x, , z] = parseKey(k);
    if ((x >> 4) === cx && (z >> 4) === cz) {
      rodCells.delete(k);
      litUntil.delete(k);
    }
  }
}

/** 最近避雷针（水平距离；get 用于剔除已卸载/已破坏的陈旧登记）。 */
export function nearestLightningRod(
  sx: number, sz: number,
  get: (x: number, y: number, z: number) => number,
  radius = LIGHTNING_ROD_REDIRECT_RADIUS,
): { x: number; y: number; z: number } | null {
  let best: { x: number; y: number; z: number } | null = null;
  let bestD = radius * radius + 1;
  for (const k of rodCells) {
    const [x, y, z] = parseKey(k);
    const dx = x - sx, dz = z - sz;
    const d = dx * dx + dz * dz;
    // 先按距离过滤（远处陈旧登记不做 getBlock——getBlock 会按需生成区块）
    if (d > radius * radius || d >= bestD) continue;
    if (!isLightningRod(get(x, y, z))) { rodCells.delete(k); litUntil.delete(k); continue; }
    best = { x, y, z }; bestD = d;
  }
  return best;
}

/** 闪电命中避雷针：登记点亮（由 lightning.ts 同步 setBlock(LIGHTNING_ROD_ON)）。 */
export function strikeLightningRod(x: number, y: number, z: number): void {
  const k = keyOf(x, y, z);
  rodCells.add(k);
  litUntil.set(k, clock + LIGHTNING_ROD_SIGNAL_SECONDS);
}

/** 每帧推进：到期点亮态 → 关态（只遍历点亮表，稀疏）。 */
export function updateLightningRods(
  dt: number,
  get: (x: number, y: number, z: number) => number,
  set: (x: number, y: number, z: number, t: number) => void,
): void {
  clock += dt;
  for (const [k, due] of litUntil) {
    if (clock < due) continue;
    litUntil.delete(k);
    const [x, y, z] = parseKey(k);
    if (get(x, y, z) === LIGHTNING_ROD_ON) set(x, y, z, LIGHTNING_ROD);
  }
}

/** 诊断/测试：已登记避雷针数。 */
export const lightningRodCount = (): number => rodCells.size;
/** 诊断/测试：当前点亮中的避雷针数。 */
export const lightningRodLitCount = (): number => litUntil.size;
/** 测试隔离：清空登记与计时（不影响世界数据）。 */
export function resetLightningRodRuntime(): void {
  rodCells.clear();
  litUntil.clear();
  clock = 0;
}