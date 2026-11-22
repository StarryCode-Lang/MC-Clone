/* 末地深化（第12波）纯规则层：终末之池 / 龙复活 / 铁笼水晶 / 折跃门 / 末影之眼 /
 * 紫颂花生长 / 末影人行为。全部纯函数（无 world/渲染依赖），契约直接测；
 * 运行时接线在 entities / redstone_ext / fx / chorus。禁 Math.random（hash2 由调用方注入）。
 *
 * 官方依据（minecraft.wiki，2026-11-21 口径）：
 *   /w/Exit_Portal —— 龙死后世界中心出现基岩池 + 3×3 末地传送门；4 个末影水晶放在基岩边
 *     即可复活末影龙（水晶全部消耗）。
 *   /w/End_Crystal —— 柱顶水晶；本批按 Bedrock 版的「铁笼水晶」做两根柱（其余四根裸水晶）。
 *   /w/End_Gateway —— 龙死后岛缘出现折跃门，站入传送到外岛；外岛另有回程门。
 *   /w/Eye_of_Ender —— 投掷后朝最近要塞飞行，落地 20% 破碎（本项目按此口径）。
 *   /w/Chorus_Flower /w/Chorus_Plant —— 紫颂花向上生长、25% 分叉。
 *   /w/Enderman —— 注视头部触发敌对、受击/入水瞬移、可搬起并放下方块。
 */
import { GRASS, DIRT, SAND, GRAVEL, COBBLE, STONE, MOSS_COBBLE, PUMPKIN, MELON, END_STONE } from './blocktables';

/* ============================================================
   1. 终末之池（Exit Portal）
============================================================ */
/** 基岩池半径（5×5 外框；官方出口结构近似）。 */
export const END_POOL_RADIUS = 2;
/** 复活末影龙所需水晶数（官方 4）。 */
export const END_RESPAWN_CRYSTALS = 4;

export type EndPoolKind = 'bedrock' | 'portal';
export interface EndPoolCell { dx: number; dz: number; dy: number; kind: EndPoolKind }

/** 终末之池布局（相对世界中心；cy = 池面高度）。
 *  - cy-1：5×5 基岩底座（池底）；
 *  - cy：外框基岩环（max(|dx|,|dz|)=2）+ 中心 3×3 末地传送门门体；
 *  - cy+1：4 个边心基岩矮墙（水晶座；复活水晶放在其上）。
 *  门体/基岩都是既有方块 ID（END_PORTAL_TILE 为 ext 旁表、BEDROCK 为 u8），运行时 setBlock 落格。 */
export function endPoolLayout(cy: number): EndPoolCell[] {
  const out: EndPoolCell[] = [];
  for (let dz = -END_POOL_RADIUS; dz <= END_POOL_RADIUS; dz++) {
    for (let dx = -END_POOL_RADIUS; dx <= END_POOL_RADIUS; dx++) {
      out.push({ dx, dz, dy: -1, kind: 'bedrock' });
      const ring = Math.max(Math.abs(dx), Math.abs(dz)) === END_POOL_RADIUS;
      if (ring) out.push({ dx, dz, dy: 0, kind: 'bedrock' });
      else out.push({ dx, dz, dy: 0, kind: 'portal' });
    }
  }
  for (const [dx, dz] of END_RESPAWN_CRYSTAL_OFFSETS) out.push({ dx, dz, dy: 1, kind: 'bedrock' });
  return out;
}
/** 4 个复活水晶座（边心基岩矮墙）：相对池面的 (dx, dz)，水晶放在 cy+2。 */
export const END_RESPAWN_CRYSTAL_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, END_POOL_RADIUS], [END_POOL_RADIUS, 0], [0, -END_POOL_RADIUS], [-END_POOL_RADIUS, 0],
];
/** 水晶座世界坐标（cy = 池面高度；座块在 cy+1，水晶本体在 cy+2）。 */
export function endPoolCrystalSpots(cx: number, cy: number, cz: number): Array<{ x: number; y: number; z: number; standY: number }> {
  return END_RESPAWN_CRYSTAL_OFFSETS.map(([dx, dz]) => ({ x: cx + dx, y: cy + 2, z: cz + dz, standY: cy + 1 }));
}
/** 边心水晶座是否命中（target 为矮墙块本身：x/z 在边心、y = 池面+1）。 */
export function isEndRespawnCrystalStand(cx: number, cy: number, cz: number, x: number, y: number, z: number): boolean {
  if (y !== cy + 1) return false;
  const dx = x - cx, dz = z - cz;
  return END_RESPAWN_CRYSTAL_OFFSETS.some(([ox, oz]) => ox === dx && oz === dz);
}
/** 4 个水晶全部就位 → 复活条件成立。 */
export function dragonRespawnReady(placed: number): boolean { return placed >= END_RESPAWN_CRYSTALS; }

/** 两根铁笼柱的序号（Bedrock 版「部分柱顶水晶带铁栏杆笼」的项目口径）。
 *  只依赖 seed 的确定性哈希；两序号互异、落在 0..5。 */
export function cagedPillarIndices(seed: number): readonly number[] {
  const pick = (salt: number): number => {
    let h = (seed ^ (salt * 0x9e3779b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) % 6;
  };
  const a = pick(1);
  let b = pick(2);
  if (b === a) b = (b + 1) % 6;
  return a < b ? [a, b] : [b, a];
}

/* ============================================================
   2. 末地折跃门与外岛
============================================================ */
/** 折跃门到主岛中心的半径（官方岛缘 ~96 格）。 */
export const END_GATEWAY_RADIUS = 96;
/** 站入折跃门的切换时长（与末地门体一致）。 */
export const END_GATEWAY_STAND_SECONDS = 1.5;
/** 折跃门角度（确定性；与黑曜石柱/末地城错开）。返回弧度。 */
export function endGatewayAngle(seed: number): number {
  let h = (seed ^ 0x51d3) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296 * Math.PI * 2;
}
/** 折跃门所在列（世界坐标；高度由调用方取 heightAt）。 */
export function endGatewaySite(seed: number): { x: number; z: number } {
  const ang = endGatewayAngle(seed);
  return { x: Math.round(Math.cos(ang) * END_GATEWAY_RADIUS), z: Math.round(Math.sin(ang) * END_GATEWAY_RADIUS) };
}
/** 外岛回程门相对落点的偏移（回程门放在落点旁 3 格，避免同格循环触发）。 */
export const END_GATEWAY_RETURN_OFFSET = 3;

/* ============================================================
   3. 末影之眼投掷
============================================================ */
/** 投掷物水平飞行速度（格/秒）与悬停时长（秒）——官方「先上浮再朝要塞飞」的近似。 */
export const EYE_SPEED = 9, EYE_HOVER_SECONDS = 1.35;
/** 落地破碎概率（官方 20%）。 */
export const EYE_BREAK_CHANCE = 0.2;
/** 目光方向与「玩家→目标」方向单位点积阈值（≈ 10° 锥角）。 */
export const EYE_SEEK_MAX_DEG = 10;

/* ============================================================
   4. 紫颂花与紫颂植株生长
============================================================ */
/** 单株紫颂植株最大高度（相对花起始位置的格数；官方 10-15 的项目近似）。 */
export const CHORUS_MAX_GROWTH = 12;
/** 分叉概率（官方约 1/4 的分叉口径）。 */
export const CHORUS_BRANCH_CHANCE = 0.25;
/** 每次生长判定间隔（秒）与判据（1/2 概率向上推进一格）。 */
export const CHORUS_TICK_SECONDS = 3;
/** 分叉四方向（+x/-x/+z/-z）。 */
export const CHORUS_BRANCH_DIRS: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export interface ChorusGrowthPlan { grow: boolean; branch: boolean; dx: number; dz: number }
/** 生长计划（纯函数）：roll/dirRoll ∈ [0,1)。高度达到上限或概率未中 → grow=false。 */
export function chorusGrowPlan(grown: number, roll: number, dirRoll: number): ChorusGrowthPlan {
  if (grown >= CHORUS_MAX_GROWTH) return { grow: false, branch: false, dx: 0, dz: 0 };
  if (roll >= 0.5) return { grow: false, branch: false, dx: 0, dz: 0 };
  const branch = dirRoll < CHORUS_BRANCH_CHANCE && grown >= 2;
  const [dx, dz] = branch ? CHORUS_BRANCH_DIRS[Math.min(3, Math.floor(dirRoll / CHORUS_BRANCH_CHANCE * 4)) % 4]! : [0, 0];
  return { grow: true, branch, dx, dz };
}

/* ============================================================
   5. 末影人行为
============================================================ */
/** 注视触发距离（格，官方 64 格的生存实用性近似）与锥角点积（≈ 8°）。 */
export const ENDERMAN_STARE_RANGE = 16;
export const ENDERMAN_STARE_DOT = 0.99;
/** 被激怒持续时间（秒）。 */
export const ENDERMAN_ANGRY_SECONDS = 30;
/** 瞬移距离范围（格）。 */
export const ENDERMAN_TELEPORT_MIN = 8, ENDERMAN_TELEPORT_MAX = 32;
/** 入水/淋雨伤害间隔（秒）与伤害值（官方 1 点/0.5s 的近似）。 */
export const ENDERMAN_WATER_DAMAGE = 1, ENDERMAN_WATER_INTERVAL = 0.5;
/** 注视命中：距离内 + 有视线 + 视线方向与「眼→头」方向足够接近。 */
export function endermanStareHit(dot: number, dist: number, los: boolean): boolean {
  return los && dist <= ENDERMAN_STARE_RANGE && dot >= ENDERMAN_STARE_DOT;
}
/** 瞬移偏移（纯函数）：角度/距离/高度三段随机源由调用方注入。
 *  距离 8..32、高度 -2..+2（落点由调用方做地形合法性校验，失败则原地不动）。 */
export function endermanTeleportOffset(angRoll: number, distRoll: number, yRoll: number): { dx: number; dy: number; dz: number } {
  const ang = angRoll * Math.PI * 2;
  const d = ENDERMAN_TELEPORT_MIN + distRoll * (ENDERMAN_TELEPORT_MAX - ENDERMAN_TELEPORT_MIN);
  return { dx: Math.cos(ang) * d, dy: Math.round((yRoll - 0.5) * 4), dz: Math.sin(ang) * d };
}
/** 末影人可搬起的方块（官方 Enderman 方块白名单的项目子集：地表自然块 + 瓜类）。 */
export const ENDERMAN_CARRY_SET: ReadonlySet<number> = new Set<number>([
  GRASS, DIRT, SAND, GRAVEL, COBBLE, STONE, MOSS_COBBLE, PUMPKIN, MELON, END_STONE,
]);
export const endermanCanCarry = (t: number): boolean => ENDERMAN_CARRY_SET.has(t);
/** 搬起方块的展示色（模型小盒着色；仅视觉近似，不读图集）。 */
export function endermanCarryColor(t: number): number {
  switch (t) {
    case GRASS: return 0x6a9a3a;
    case DIRT: return 0x8a5a34;
    case SAND: return 0xdbcf9e;
    case GRAVEL: return 0x8a8a8e;
    case COBBLE: return 0x7a7a7a;
    case STONE: return 0x8e8e8e;
    case MOSS_COBBLE: return 0x5e7a4a;
    case PUMPKIN: return 0xd88a2a;
    case MELON: return 0x5fae52;
    case END_STONE: return 0xdcdca0;
    default: return 0x8a8a8a;
  }
}

/* ============================================================
   6. 杂项端点（契约直测）
============================================================ */
/** 末地烛亮度（官方 /w/End_Rod 14）与末影箱亮度（官方 /w/Ender_Chest 7）。 */
export const END_ROD_LIGHT = 14, ENDER_CHEST_LIGHT = 7;
/** 末影箱共享槽位数（27 = 单箱；官方末影箱同尺寸）。 */
export const ENDER_CHEST_SLOTS = 27;
/** 末地船战利品：鞘翅必给 1（官方末地船物品展示框内的鞘翅，项目简化为船舱宝箱）。 */
export const END_SHIP_ELYTRA_COUNT = 1;
/** 终末之池池面高度兜底（heightAt(0,0) 不可用时）。 */
export const END_POOL_FALLBACK_Y = 64;
/** 末地折跃门传送落点相对外岛中心的最大偏移（避免落在岛缘虚空）。 */
export const END_GATEWAY_DEST_JITTER = 6;