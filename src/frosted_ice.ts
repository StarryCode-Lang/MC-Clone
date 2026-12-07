/* 我的世界 — 网页版
 * 第19波：霜冰（Frosted Ice）—— 冰霜行者冻结水面的真实产物
 *
 * 官方语义（/w/Frosted_Ice）：冰霜行者把水源冻成霜冰；霜冰无掉落、硬度 0.5，
 * 生成后约 4-7 秒内分档融化回水（本项目取确定的 5 秒/格），融化前被踩踏会重置计时。
 * 这里用「登记表 + 1 秒节拍」实现：每格独立计时，融化写回 WATER；区块卸载或被
 * 外部改成别的方块时静默注销（不触发区块按需生成）。
 */
import { H } from './config';
import { FROSTED_ICE, WATER } from './blocks';
import { getBlock, setBlock } from './world';
import { decodeEditCell, registerTimedBlockRehydrator } from './timed_blocks';

/** 每格霜冰的存活时长（秒，确定性——不掷随机骰）。 */
export const FROSTED_ICE_MELT_SECONDS = 5;
/** 计时节拍（秒）。 */
const TICK_SECONDS = 1;
/** 单拍最多执行的融化写块数（其余顺延到下一拍，避免长冻结面一帧写爆）。 */
const MAX_MELTS_PER_TICK = 64;
/** 单次 update 最多结算的拍数（页面挂起后 dt 很大时的上界）。 */
const MAX_TICKS_PER_CALL = 32;

interface FrostCell { x: number; y: number; z: number; age: number }

const cells = new Map<string, FrostCell>();
let acc = 0;

const keyOf = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/* 补登记（D2.6）：霜冰方块随 chunkEdits 落档，但融化计时侧表是纯内存 → 区块重建/读档后
 * 霜冰块还在、计时没了 → 永不融化（永久霜冰）。这里在区块编辑回放时补登记，
 * 计时从 0 重新开始（剩余融化时间不跨档保留是已知近似）。 */
registerTimedBlockRehydrator((cx, cz, edits) => {
  for (const [i, t] of edits) {
    if (t !== FROSTED_ICE) continue;
    const [x, y, z] = decodeEditCell(cx, cz, i);
    const k = keyOf(x, y, z);
    if (!cells.has(k)) cells.set(k, { x, y, z, age: 0 });
  }
});

/**
 * 把 (x,y,z) 的水源冻成霜冰并登记 5 秒计时。返回是否真的冻结。
 * - 非 WATER → false（只冻结静止水；流动水由调用方的 isWaterSource 再筛一层）。
 * - 已在登记表且当前仍是霜冰 → false，**不重置计时**（重复 freeze 幂等）。
 */
export function freezeWaterAt(x: number, y: number, z: number): boolean {
  if (y < 1 || y >= H) return false;
  const k = keyOf(x, y, z);
  const rec = cells.get(k);
  if (rec) {
    if (getBlock(x, y, z) === FROSTED_ICE) return false; // 已冻结：保持原计时
    cells.delete(k); // 被外部改掉：注销后按新水格重新冻结
  }
  if (getBlock(x, y, z) !== WATER) return false;
  setBlock(x, y, z, FROSTED_ICE);
  cells.set(k, { x, y, z, age: 0 });
  return true;
}

/** 一格节拍：全体计时 +1s；到期格写回 WATER（写块预算 ≤ MAX_MELTS_PER_TICK）。 */
function frostTick(): void {
  let budget = MAX_MELTS_PER_TICK;
  for (const [k, c] of cells) {
    // 区块卸载 / 数据被远景内存管理释放时 getBlock 返回 AIR（不触发按需生成）；
    // 外部改块同样在这里静默注销。用 getBlock 单点判定，避免本模块静态依赖 world.chunks/ckey
    // （契约里大量 world 桩只提供 getBlock/setBlock，少两个导出会整体打包失败）。
    if (getBlock(c.x, c.y, c.z) !== FROSTED_ICE) { cells.delete(k); continue; } // 被改/已融/区块已卸载
    c.age += 1;
    if (c.age < FROSTED_ICE_MELT_SECONDS) continue;
    if (budget <= 0) continue; // 本拍预算用尽：下拍再融（计时已满，顺序确定）
    budget--;
    setBlock(c.x, c.y, c.z, WATER);
    cells.delete(k);
  }
}

/** 推进霜冰计时（每帧调用，内部按 1 秒节拍结算）。 */
export function updateFrostedIce(dt: number): void {
  if (!(dt > 0) || cells.size === 0) return;
  acc += dt;
  let ticks = 0;
  while (acc >= TICK_SECONDS && ticks < MAX_TICKS_PER_CALL) {
    acc -= TICK_SECONDS;
    ticks++;
    frostTick();
  }
  if (acc >= TICK_SECONDS) acc = 0; // 超长挂起后丢弃余量，避免补拍风暴
}

/** 当前登记的霜冰格数（测试/调试可读）。 */
export function frostedIceCells(): number {
  return cells.size;
}
