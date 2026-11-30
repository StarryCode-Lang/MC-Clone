/* 我的世界 — 网页版
 * 第19波：旁表（ext）光源真实光照 + 冰霜行者落点纯函数
 *
 * 背景：区块主通道（u16 data 区）的光照由 wasm BFS / lighting.ts 的 JS 回退统一处理；
 * 但 Chunk.ext 旁表里的「非整格状态件」不参与那条 BFS——world.setBlock 会把它们的
 * data 单元写 AIR，只把真身记进 ext Map。灵魂火把（五向）/ 灵魂灯笼 / 紫水晶芽簇 /
 * 发光浆果一类 ext 件本身发光（EMISSION 表有值），若没人补种，画面里就是「亮方块不亮」。
 *
 * 本模块负责：
 *  - seedExtLights：全量/增量光照在 BFS 完成后、writeBack 之前，把 ext 旁表光源按
 *    区域坐标补种进 rblk，并做一次 6 邻衰减扩散（每步 -1，遇 lightBlocks 停，
 *    lightExtra 额外衰减）——与主通道同一条衰减语义。
 *  - frostWalkerTargets：冰霜行者「哪些水格该结霜」的纯函数（调用方负责实际写块）。
 *  - extLightStats / clearExtLightCache：诊断计数（本模块无缓存，保留接口以稳定调用方）。
 *
 * 索引换算：ext 键 = 局部 (x&15) + (z&15)*16 + y*256；
 *           区域单元 = (bx + x) + (bz + z)*48 + y*48*48（bx/bz = 区块在 3×3 中的 16 格偏移）。
 */
import {
  AIR, WATER, EMISSION, lightBlocks, lightExtra,
  isAmethystBud, amethystBudStageOf, AMETHYST_STAGE_LIGHT,
} from './blocks';
import { frostWalkerRadius } from './enchants';
import type { Chunk } from './chunktypes';

const RW = 48, RC = RW * RW;            // 3×3 区块合并区域（同 lighting.ts）
const EXT_QUEUE_CAP = 1 << 20;
const extQueue = new Int32Array(EXT_QUEUE_CAP);

/** 诊断：seeded = 本次进程累计补种的 ext 光源格数；passes = 累计 BFS 出队次数。 */
export const extLightStats = { seeded: 0, passes: 0 };

/** ext 旁表方块的发光等级。EMISSION 覆盖了绝大多数（灵魂火把 10 / 灵魂灯笼 10 /
 *  铜灯 15 …）；紫水晶芽簇按生长阶段 1/2/4/5 落表（AMETHYST_STAGE_LIGHT），
 *  这里按阶段回查，避免与 blocktables 的亮度常量漂移。 */
function extEmission(t: number): number {
  const e = EMISSION[t];
  if (e) return e;
  if (isAmethystBud(t)) {
    const st = amethystBudStageOf(t);
    return st >= 0 && st < AMETHYST_STAGE_LIGHT.length ? AMETHYST_STAGE_LIGHT[st]! : 0;
  }
  return 0;
}

/** 区域坐标 (x,z,y) → 方块 ID。x/z ∈ [0,48)。ext 有记录时以 ext 为准
 *  （旁表格的 data 单元是 AIR，直接读 data 会把 ext 实心件当空气，光会穿墙）。 */
function blockAt(cls: Chunk[], x: number, z: number, y: number): number {
  const ch = cls[((z >> 4) * 3) + (x >> 4)];
  if (!ch) return AIR;
  const lx = x & 15, lz = z & 15;
  const key = lx + lz * 16 + y * 256;
  const ext = ch.ext;
  if (ext) {
    const e = ext.get(key);
    if (e !== undefined) return e;
  }
  const data = ch.data;
  return data ? data[key] : AIR;
}

/**
 * 把 3×3 区块 ext 旁表里的发光件补种进 rblk，并做 6 邻衰减扩散。
 * 必须在主通道 BFS 完成之后、writeBack 之前调用（结果写在同一块 rblk 上）。
 * ext 缺失或无发光件时零开销（每区块一次 Map 引用检查）。
 */
export function seedExtLights(
  cls: Chunk[], Hmax: number, rblk: Uint8Array, ox: number, oz: number,
): void {
  let qh = 0, qt = 0, seeded = 0;
  for (let ci = 0; ci < 9 && ci < cls.length; ci++) {
    const ch = cls[ci];
    const ext = ch && ch.ext;
    if (!ext || ext.size === 0) continue;
    const bx = (ci % 3) * 16, bz = ((ci / 3) | 0) * 16;
    for (const [cell, t] of ext) {
      const e = extEmission(t);
      if (e <= 0) continue;
      const y = cell >> 8;
      if (y < 0 || y >= Hmax) continue;
      const ri = (bx + (cell & 15)) + (bz + ((cell >> 4) & 15)) * RW + y * RC;
      if (rblk[ri] >= e) continue;
      rblk[ri] = e;
      seeded++;
      if (qt < EXT_QUEUE_CAP) extQueue[qt++] = ri;
    }
  }
  if (seeded === 0) return;
  extLightStats.seeded += seeded;

  let passes = 0;
  while (qh < qt) {
    const i = extQueue[qh++];
    passes++;
    const l = rblk[i];
    if (l <= 1) continue;
    const y = (i / RC) | 0, rem = i - y * RC, x = rem % RW, z = (rem / RW) | 0;
    for (let d = 0; d < 6; d++) {
      let nx = x, ny = y, nz = z;
      if (d === 0) nx++; else if (d === 1) nx--; else if (d === 2) ny++; else if (d === 3) ny--; else if (d === 4) nz++; else nz--;
      if (nx < 0 || nx >= RW || nz < 0 || nz >= RW || ny < 0 || ny >= Hmax) continue;
      const t = blockAt(cls, nx, nz, ny);
      if (lightBlocks(t)) continue;
      const nl = l - 1 - lightExtra(t);
      if (nl <= 0) continue;
      const ni = nx + nz * RW + ny * RC;
      if (nl > rblk[ni]) {
        rblk[ni] = nl;
        if (qt < EXT_QUEUE_CAP) extQueue[qt++] = ni;
      }
    }
  }
  extLightStats.passes += passes;
}

// —— worker 补光回包后的主线程 ext 补种（与 lighting.ts 全量/增量路径同语义）——
let extRegionScratch: Uint8Array = new Uint8Array(RW * RW * 16); // 48×48 区域方块光缓冲，按需增长

/**
 * worker wasm BFS 不装配 ext 旁表光源；light 回包写回各区块 packed light 之后调用本函数：
 * 把方块光低 4 位装入 48×48 区域缓冲，跑 seedExtLights 补种 + 6 邻衰减，再把低 4 位写回
 * （天空光高 4 位保持 worker 解不变）。9 槽均无 ext 记录时早退，零区域拷贝。
 * 衰减语义与 lighting.ts 全量/增量路径共用同一份 seedExtLights（lightBlocks 阻断 / lightExtra 衰减）。
 * cls 槽序与 writeBack 一致：ci = dz*3 + (dx+1)，dz/dx ∈ [-1,1]。
 */
export function applyExtLightPostPass(cls: Chunk[], Hmax: number, ox: number, oz: number): void {
  let anyExt = false;
  for (const ch of cls) { if (ch && ch.ext && ch.ext.size > 0) { anyExt = true; break; } }
  if (!anyExt) return;
  const need = RW * RW * Hmax;
  if (extRegionScratch.length < need) extRegionScratch = new Uint8Array(need);
  const rblk = extRegionScratch;
  rblk.fill(0, 0, need);
  for (let ci = 0; ci < 9 && ci < cls.length; ci++) {
    const ch = cls[ci];
    if (!ch || !ch.data || !ch.light) continue;
    const bx = (ci % 3) * 16, bz = ((ci / 3) | 0) * 16;
    const light = ch.light;
    const chHmax = Math.min(Hmax, (ch.maxY || 0) + 2);
    for (let y = 0; y < chHmax; y++) for (let z = 0; z < 16; z++) {
      const src = bx + (bz + z) * RW + y * RC;
      const dst = z * 16 + y * 256;
      for (let x = 0; x < 16; x++) {
        if (dst + x >= light.length) continue;
        rblk[src + x] = light[dst + x] & 0x0F;
      }
    }
  }
  seedExtLights(cls, Hmax, rblk, ox, oz);
  for (let ci = 0; ci < 9 && ci < cls.length; ci++) {
    const ch = cls[ci];
    if (!ch || !ch.data || !ch.light) continue;
    const bx = (ci % 3) * 16, bz = ((ci / 3) | 0) * 16;
    const light = ch.light;
    const chHmax = Math.min(Hmax, (ch.maxY || 0) + 2);
    for (let y = 0; y < chHmax; y++) for (let z = 0; z < 16; z++) {
      const src = bx + (bz + z) * RW + y * RC;
      const dst = z * 16 + y * 256;
      for (let x = 0; x < 16; x++) {
        if (dst + x >= light.length) continue;
        light[dst + x] = (light[dst + x] & 0xF0) | rblk[src + x];
      }
    }
  }
}

/** 本模块无缓存（seedExtLights 每次都按 ext 现表重算）；保留接口用于清零诊断计数。 */
export function clearExtLightCache(): void {
  extLightStats.seeded = 0;
  extLightStats.passes = 0;
}

/**
 * 冰霜行者落点（纯函数）：镜像官方「以玩家为中心、半径 = 2 + 等级」的方形扫描，
 * 只取「脚下这一层是水 + 上方是空气」的格。水源判定（isWaterSource）仍由调用方负责
 * ——fluid.ts 依赖 world.ts，本模块保持零世界依赖，便于契约直测。
 *
 * 接线点：src/player.ts:163 `freezeWaterAround(level)` 目前 `setBlock(..., ICE)`；
 * 应改为对每个 target 调用 `freezeWaterAt(x,y,z)`（src/frosted_ice.ts），
 * 使生成的是霜冰（5s 未踩踏后融回水）而非永久冰。
 */
export function frostWalkerTargets(
  px: number, py: number, pz: number, level: number,
  scan: (x: number, y: number, z: number) => number,
): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  const lv = Math.floor(level);
  if (!(lv > 0)) return out;
  const r = frostWalkerRadius(lv);
  const y0 = Math.floor(py - 0.1); // 与落地判定同层
  const x0 = Math.floor(px), z0 = Math.floor(pz);
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    const bx = x0 + dx, bz = z0 + dz;
    if (scan(bx, y0, bz) !== WATER) continue;
    if (scan(bx, y0 + 1, bz) !== AIR) continue;
    out.push([bx, y0, bz]);
  }
  return out;
}
