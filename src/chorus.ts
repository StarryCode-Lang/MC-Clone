/* 第12波 紫颂花生长运行时（登记制 + 预算，模式对齐 crops.ts CROP_TICK_BUDGET / ext_registry）。
 *
 * 为什么需要运行时登记：紫颂花是 ext 旁表方块（CHORUS_FLOWER=1800，非整格十字植物），
 * 世界生成的紫颂植物是 u8 TALL_GRASS 承载（无状态）——花由 entities 会话初始化/玩家放置/
 * 花掉落后经 redstone_ext.syncSweep 补登记（0.25s 内），生长 tick 每 3s 处理至多 64 朵。
 *
 * 生长语义（官方 /w/Chorus_Flower /w/Chorus_Plant 近似）：
 *  - 每次判定 1/2 概率向上推进一格：原花格变紫颂植株，上方生成新花（花始终是株顶）；
 *  - 株高 ≥2 后 25% 概率分叉：侧格植株 + 侧上花（原列停止）；
 *  - 单株最大高度 CHORUS_MAX_GROWTH（12）；每株花计数随位置传递，用于高度与确定性哈希。
 * 全部随机由 hash2(坐标, 计数, SEED) 驱动（禁 Math.random）；区块卸载/读档后花仍由旁表重建，
 * 生长计数归零（同蜂巢蜜位边界）。
 */
import { H, SEED } from './config';
import { hash2 } from './noise';
import { chunks, ckey, getBlock, setBlock } from './world';
import { AIR, CHORUS_PLANT, CHORUS_FLOWER, isChorusFlower } from './blocks';
import { chorusGrowPlan, CHORUS_TICK_SECONDS } from './end_rules';

/** 登记上限（与 crops MAX_TRACKED 同风格；超出丢弃新花——只影响生长，不丢世界数据）。 */
export const CHORUS_MAX_TRACKED = 4096;
/** 单拍处理预算（每 3s 一拍；4096 朵 ≈ 64 拍收敛）。 */
export const CHORUS_TICK_BUDGET = 64;

interface ChorusEntry { x: number; y: number; z: number; n: number }
const tracked = new Map<string, ChorusEntry>();
let mirror: ChorusEntry[] = [];
let mirrorVersion = -1;
let version = 0;
let cursor = 0;
let acc = 0;

const keyOf = (x: number, y: number, z: number): string => x + ',' + y + ',' + z;
function changed(): void { version++; }

/** 登记一朵紫颂花（幂等；n = 该株已生长格数，初始 0）。 */
export function noteChorusFlower(x: number, y: number, z: number, n = 0): void {
  const k = keyOf(x, y, z);
  if (tracked.has(k)) return;
  if (tracked.size >= CHORUS_MAX_TRACKED) return;
  tracked.set(k, { x, y, z, n });
  changed();
}
function mirrorArr(): ChorusEntry[] {
  if (mirrorVersion !== version) { mirror = Array.from(tracked.values()); mirrorVersion = version; }
  return mirror;
}
/** 3s 节拍：预算内轮转处理（区块卸载/被挖掉的花在下一轮自然剔除）。 */
export function updateChorus(dt: number): void {
  acc += dt;
  if (acc < CHORUS_TICK_SECONDS) return;
  acc = 0;
  const arr = mirrorArr();
  const n = arr.length;
  if (n === 0) { cursor = 0; return; }
  const scanned = Math.min(n, CHORUS_TICK_BUDGET);
  for (let i = 0; i < scanned; i++) {
    const e = arr[(cursor + i) % n]!;
    const k = keyOf(e.x, e.y, e.z);
    if (!tracked.has(k)) continue;
    // 区块已卸载 → 注销（避免 getBlock 触发远处区块重新生成；重载后由 sweep 重新登记）
    if (!chunks.get(ckey(e.x >> 4, e.z >> 4))) { tracked.delete(k); changed(); continue; }
    // 花被挖掉/被替换 → 注销
    if (!isChorusFlower(getBlock(e.x, e.y, e.z))) { tracked.delete(k); changed(); continue; }
    if (e.y + 1 >= H) { tracked.delete(k); changed(); continue; }
    const roll = hash2(e.x * 31 + e.n, e.z * 17 - e.n, SEED ^ 0xc401);
    const dirRoll = hash2(e.x * 13 - e.n, e.z * 29 + e.n, SEED ^ 0xc402);
    const plan = chorusGrowPlan(e.n, roll, dirRoll);
    if (!plan.grow) continue;
    const upFree = getBlock(e.x, e.y + 1, e.z) === AIR;
    const bx = e.x + plan.dx, bz = e.z + plan.dz;
    const branchOk = plan.branch && upFree
      && getBlock(bx, e.y, bz) === AIR && getBlock(bx, e.y + 1, bz) === AIR;
    if (!plan.branch && !upFree) continue; // 顶被占：本拍不长（不丢花）
    // 原花格 → 植株
    setBlock(e.x, e.y, e.z, CHORUS_PLANT);
    if (branchOk) {
      setBlock(bx, e.y, bz, CHORUS_PLANT);
      setBlock(bx, e.y + 1, bz, CHORUS_FLOWER);
      noteChorusFlower(bx, e.y + 1, bz, e.n + 1);
    } else {
      setBlock(e.x, e.y + 1, e.z, CHORUS_FLOWER);
      noteChorusFlower(e.x, e.y + 1, e.z, e.n + 1);
    }
    tracked.delete(k);
    changed();
  }
  cursor = (cursor + scanned) % n;
}
/** 诊断/契约端点：登记数与版本。 */
export function chorusState() {
  return { tracked: tracked.size, version, cursor };
}
/** 测试隔离：清空登记（不动世界数据）。 */
export function resetChorusRuntime(): void {
  tracked.clear(); mirror = []; version++; mirrorVersion = -1; cursor = 0; acc = 0;
}
/* redstone_ext.syncSweep 经 globalThis 钩子登记新花（避免 redstone_ext 直接 import 本模块：
 * 那会把 world→mesher→wasm 依赖拉进各轻量契约桩；main.ts 是唯一运行时导入方）。 */
(globalThis as Record<string, unknown>).__mcNoteChorus = noteChorusFlower;