/* 我的世界 — 网页版
 * 红石 III（D440）绊线运行时：链接缓存 + 实体触发轮询 + 无剪刀脉冲。
 * 纯规则（链接扫描 / 编码）在 tripwire_rules.ts（零 world 依赖，契约可测）。
 * 钩的供电经 rsSourcePower（激活态 15）进入既有红石网络，无需接入调度器。
 */
import {
  AIR, IT_TRIPWIRE_HOOK, isTripwire, isTripwireHook, tripwireHookDir, tripwireHookId, tripwireHookOn, tripwireActive,
} from './blocks';
import { rsKey, rsUnkey } from './redstone_rules';
import { tripwireLinkScan, tripwireTargetId } from './tripwire_rules';
import { getBlock, setBlock } from './world';
import { player } from './player';
import { mobs } from './entities';
import { spawnDrop } from './fx';

/** 已登记绊线：格键 → { axis, hooks }（axis -1 = 未链接）。 */
interface TripwireInfo { axis: number; hooks: Array<[number, number, number]> }
const tripwireCells = new Map<number, TripwireInfo>();
/** 无剪刀破坏绊线的钩脉冲：钩格键 → 到期时刻（官方 0.5s = 5 红石刻）。 */
const pulseQueue = new Map<number, number>();
let tripwireClock = 0;
/** 诊断计数。 */
export const tripwireStats = { scans: 0, activations: 0, pulses: 0 };
globalThis.__mcTripwire = tripwireStats;

const keyOf = (x: number, y: number, z: number) => rsKey(x, y, z);
const HOOK_BACK: ReadonlyArray<readonly [number, number]> = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/** 重扫一根绊线的链接（放置/破坏钩或线后调用；也扫 6 邻的绊线）。 */
export function notifyTripwire(x: number, y: number, z: number): void {
  for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
    const cx = x + dx, cy = y + dy, cz = z + dz;
    if (!isTripwire(getBlock(cx, cy, cz))) { tripwireCells.delete(keyOf(cx, cy, cz)); continue; }
    tripwireStats.scans++;
    const scan = tripwireLinkScan(getBlock, cx, cy, cz);
    tripwireCells.set(keyOf(cx, cy, cz), { axis: scan.axis, hooks: scan.hooks });
    setBlock(cx, cy, cz, tripwireTargetId(scan.axis, tripwireActive(getBlock(cx, cy, cz))));
  }
}

/** 绊线被破坏（breakBlock 调用，在通用掉落之前）：无剪刀 → 两端钩 0.5s 脉冲；剪刀 → 无脉冲。 */
export function tripwireBroken(x: number, y: number, z: number, shears: boolean): void {
  const info = tripwireCells.get(keyOf(x, y, z));
  tripwireCells.delete(keyOf(x, y, z));
  if (!shears && info) {
    for (const [hx, hy, hz] of info.hooks) {
      const ht = getBlock(hx, hy, hz);
      if (!isTripwireHook(ht) || tripwireHookOn(ht)) continue;
      setBlock(hx, hy, hz, tripwireHookId(tripwireHookDir(ht), true)); // 脉冲 = 输出 15
      pulseQueue.set(keyOf(hx, hy, hz), tripwireClock + 0.5);
      tripwireStats.pulses++;
    }
  }
}

/** 绊线钩失去支撑（依附方块被破坏）：钩掉落（官方 Hook 需附着方块）。 */
export function tripwireHookSupportGone(x: number, y: number, z: number): void {
  const t = getBlock(x, y, z);
  if (!isTripwireHook(t)) return;
  // 支撑 = 钩背后一格（朝向的反方向）
  const [dx, dz] = HOOK_BACK[tripwireHookDir(t)];
  if (getBlock(x + dx, y, z + dz) !== AIR) return; // 支撑仍在（被破坏的不是依附方块）
  setBlock(x, y, z, AIR);
  spawnDrop(x + 0.5, y + 0.4, z + 0.5, IT_TRIPWIRE_HOOK);
}

/** 实体是否占据该格（玩家与任意活体生物；脚部所在格：pos.y 即格底也算占用——
 *  绊线/压力板非固体，实体走格子底面通过）。 */
function entityInCell(x: number, y: number, z: number): boolean {
  const on = (px: number, py: number, pz: number) => Math.floor(px) === x && Math.floor(py) === y && Math.floor(pz) === z;
  if (on(player.pos.x, player.pos.y, player.pos.z)) return true;
  for (const m of mobs) if (m.dying === undefined && on(m.pos.x, m.pos.y, m.pos.z)) return true;
  return false;
}

/** 沿链接轴向扫整条绊线：任一格有实体 → 整条线激活（官方：一个电路、全联动）。 */
function lineActive(x: number, y: number, z: number, axis: number): boolean {
  if (entityInCell(x, y, z)) return true;
  const [dx, dz] = axis === 0 ? [1, 0] : [0, 1];
  for (const sgn of [1, -1]) {
    for (let i = 1; i <= 40; i++) {
      const cx = x + dx * i * sgn, cz = z + dz * i * sgn;
      const t = getBlock(cx, y, cz);
      if (!isTripwire(t)) break;
      if (entityInCell(cx, y, cz)) return true;
    }
  }
  return false;
}

/** 每帧推进：脉冲到期 + 绊线激活轮询（钩状态随激活态切换 → 经 notifyRedstone 进网络）。 */
export function updateTripwire(dt: number): void {
  tripwireClock += dt;
  if (pulseQueue.size) {
    for (const [k, due] of pulseQueue) {
      if (tripwireClock < due) continue;
      pulseQueue.delete(k);
      const [x, y, z] = rsUnkey(k);
      const t = getBlock(x, y, z);
      if (isTripwireHook(t)) setBlock(x, y, z, tripwireHookId(tripwireHookDir(t), false)); // 脉冲结束 → 熄灭（钩保留）
    }
  }
  if (!tripwireCells.size) return;
  for (const [k, info] of tripwireCells) {
    const [x, y, z] = rsUnkey(k);
    const t = getBlock(x, y, z);
    if (!isTripwire(t)) { tripwireCells.delete(k); continue; }
    // 每次轮询全量重扫（自愈：钩/线被破坏 → 自动断链；成本 ≤ 2×40 格读，绊线数量少）
    const scan = tripwireLinkScan(getBlock, x, y, z);
    if (scan.axis !== info.axis || scan.hooks.length !== info.hooks.length
      || scan.hooks.some(([hx, hy, hz], i) => { const o = info.hooks[i]!; return o[0] !== hx || o[1] !== hy || o[2] !== hz; })) {
      tripwireCells.set(k, { axis: scan.axis, hooks: scan.hooks });
      info.axis = scan.axis;
      info.hooks = scan.hooks;
    }
    const linked = info.axis >= 0 && info.hooks.length === 2;
    const active = linked && lineActive(x, y, z, info.axis);
    if (active !== tripwireActive(t)) {
      tripwireStats.activations++;
      setBlock(x, y, z, tripwireTargetId(info.axis, active));
    }
    if (linked) {
      for (const [hx, hy, hz] of info.hooks) {
        const ht = getBlock(hx, hy, hz);
        if (!isTripwireHook(ht)) continue;
        if (pulseQueue.has(keyOf(hx, hy, hz))) continue; // 无剪刀脉冲期间不熄钩（官方 0.5s 脉冲优先）
        if (tripwireHookOn(ht) !== active) setBlock(hx, hy, hz, tripwireHookId(tripwireHookDir(ht), active));
      }
    }
  }
}

/** 清空运行时状态（测试隔离）。 */
export function resetTripwireRuntime(): void {
  tripwireCells.clear();
  pulseQueue.clear();
  tripwireClock = 0;
}
/** 已登记绊线数（诊断）。 */
export const tripwireCount = (): number => tripwireCells.size;
/** 供 autotest 读取链接缓存（轴向）。 */
export function tripwireAxisForTest(x: number, y: number, z: number): number {
  return tripwireCells.get(keyOf(x, y, z))?.axis ?? -1;
}
