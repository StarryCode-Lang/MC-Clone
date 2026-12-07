/* 我的世界 — 网页版
 * 生物自然生成表与生成拍（自 entities.ts 拆出，R41 减量）
 * 表驱动：每行声明 type/cap/chance/group/世界/时段/群系/地形/距离门，生成拍统一执行
 * 「逐类型上限 + NATURAL_MOB_CAP 总量门」。与 entities.ts 构成受控 ESM 环：
 * 本模块只在函数体内用 mobs / spawnMobAt，求值期仅构造静态表（无 TDZ 风险）。 */
import { GRASS, GRASS_JUNGLE, GRASS_SWAMP, SAND, SNOW, WATER } from './blocks';
import { END_WORLD, H, NETHER_WORLD, SEA, SEED, dayTime, dead, gameRules } from './config';
import { getLightRaw } from './lighting';
import { applyLlamaCarpet } from './mob_models';
import { R86_SPAWN_RULES, SKELETON_TRAP, W9_SPAWN_RULES, WOOL_OF_COLOR, hostileSpawnAllowed } from './mobrules';
import { hash2 } from './noise';
import { isSolid, player } from './player';
import { GOLEM_SPAWN_CHANCE, TRADER_DESPAWN_SECONDS, TRADER_LLAMA_COUNT, VILLAGE_SPAWN_RULES, countVillagePopulation, golemSpawnAllowed, villageKeyOf } from './rules/village_rules';
import { wCur, weather } from './weather';
import { AXOLOTL_SPAWN_CAP } from './wonders/wonder_r87_wave9.ts';
import { getBlock } from './world';
import { bastionCenter, biomeAt, heightAt, monumentCenter, villageNear, type NetherBiome } from './worldgen';
import { mobs, spawnMobAt } from './entities';
import type { Mob } from './entities';

let netherSpawnAttempt = 0; // R48-D1274 下界生成尝试序号（hash2 确定性决策的熵源，无 Math.random）
/** 下界生成拍的熵源推进（updateMobs 每 2.2s 一拍调用；主表 naturalSpawnRand 同拍读同一计数）。 */
export function nextNetherSpawnAttempt(): number { return netherSpawnAttempt++; }

export const NATURAL_MOB_CAP = 30;

/* —— 统一自然生成表（R80/R83/R86/W9/第18波）——
 * 新生物的自然生成一律走本表：行内声明 type / per-type cap / chance / group / 世界 / 时段 /
 * 群系 / 地面 / 水域 / 村庄 / 遗迹条件；驱动循环统一执行「逐类型上限 + NATURAL_MOB_CAP 总量门」。
 * R86_SPAWN_RULES / W9_SPAWN_RULES / VILLAGE_SPAWN_RULES 仍在各自模块保持单一事实源，
 * 这里展开为表行消费；不再为单个生物新开独立 if 生成分支。
 * 复合体（行商 + 行商羊驼、骷髅马陷阱 + 4 骑士）按一行登记，伙伴生成同样走总量门。
 * 注：劫掠兽没有自然生成 if 分支，只由 raid.ts 消费 mobrules.raidWaveComposition 的波次表生成，
 * 不在本表重复登记（避免双源）。袭击是事件驱动通道（不受 2.2s 生成拍限制），但 raid.spawnWave
 * 同样在每只生成前读 NATURAL_MOB_CAP 统一总量门（2.4），因此袭击无法绕过总量上限。 */
type NaturalSpawnSiteKind = 'surface' | 'dolphin_water' | 'glow_water' | 'axolotl_water' | 'cave'
  | 'village' | 'village_golem' | 'monument' | 'nether' | 'bastion';
type NaturalSpawnGround = 'grass' | 'grass_any' | 'sand' | 'snow';
type NaturalSpawnTag = 'polar_bear' | 'wanderer' | 'skeleton_trap';
export interface NaturalSpawnRule {
  type: string;
  /** 单类型上限（读生成拍开始时的计数快照）。 */
  cap: number;
  /** 每 2.2s 生成拍的单次概率。 */
  chance: number;
  /** 一次生成的数量（群组）。 */
  group: number;
  site: NaturalSpawnSiteKind;
  /** 缺省 = 不限制世界（与原分支语义一致）；overworld = 排除下界/末地。 */
  world?: 'overworld' | 'nether';
  phase?: 'day' | 'night';
  /** 需 hostileSpawnAllowed()（和平难度不生成敌对生物）。 */
  hostile?: boolean;
  /** 需玩家存活（原下界分支的 !dead 门）。 */
  aliveOnly?: boolean;
  /** 需雷暴（原始骷髅马陷阱分支口径）。 */
  weather?: boolean;
  biome?: string;
  avoidBiome?: string;
  ground?: NaturalSpawnGround;
  /** 4×2 邻域需有水（海龟/青蛙原始口径）。 */
  nearWater?: boolean;
  /** h+1 / h+2 需为非实心（0 = 不检查，与各原分支保持一致）。 */
  air?: 0 | 1 | 2;
  distMin: number;
  distMax: number;
  /** 铁傀儡原分支不受 doMobSpawning 门禁（保留既有语义）。 */
  ignoreMobSpawning?: boolean;
  /** 远古守卫者替换（普通守卫者行内的 25% 变体）。 */
  variant?: { type: string; cap: number; chance: number };
  /** 下界辅助生成沿用 hash2 确定性通道（同一拍与主表共用 netherSpawnAttempt）。 */
  hashSalt?: number;
  /** 生成后状态标记/复合体伙伴。 */
  tag?: NaturalSpawnTag;
  /** 复合体随行生物（行商羊驼）：数量与类型在表行声明，伙伴逐只走全局总量门。 */
  companion?: { type: string; count: number };
}
interface NaturalSpawnSite { x: number; z: number; y?: number; type?: string; home?: { x: number; z: number } }
interface NaturalSpawnTickContext {
  home: { x: number; z: number } | null;
  homeVillage: ReturnType<typeof villageNear>;
  spawnCount: (type: string) => number;
}

const R86_SPAWN_ROWS: NaturalSpawnRule[] = R86_SPAWN_RULES.map(rule => ({
  type: rule.type, cap: rule.cap, chance: rule.chance, group: rule.group, site: 'surface',
  phase: rule.dayOnly ? 'day' : undefined, biome: rule.biome,
  ground: rule.ground === 'sand' ? 'sand' : 'grass_any', air: 1, distMin: 18, distMax: 32,
}));
const W9_SPAWN_ROWS: NaturalSpawnRule[] = W9_SPAWN_RULES.map(rule => ({
  type: rule.type, cap: rule.cap, chance: rule.chance, group: rule.group, site: 'surface', world: 'overworld',
  phase: rule.dayOnly ? 'day' : undefined, biome: rule.biome,
  ground: rule.ground === 'sand' ? 'sand' : rule.ground === 'snow' ? 'snow' : 'grass_any',
  nearWater: rule.nearWater, air: 1, distMin: 18, distMax: 32,
}));
const VILLAGE_SPAWN_ROWS: NaturalSpawnRule[] = VILLAGE_SPAWN_RULES.map(rule => ({
  type: rule.type, cap: rule.cap, chance: rule.chance, group: 1, site: 'village',
  phase: rule.nightOnly ? 'night' : undefined, hostile: true, air: 2, distMin: 4, distMax: 14,
}));
export const NATURAL_SPAWN_RULES: readonly NaturalSpawnRule[] = [
  /* 第18波 村庄敌对（VILLAGE_SPAWN_RULES：僵尸村民）与铁傀儡 */
  ...VILLAGE_SPAWN_ROWS,
  { type: 'irongolem', cap: 2, chance: GOLEM_SPAWN_CHANCE, group: 1, site: 'village_golem', air: 2, distMin: 4, distMax: 4, ignoreMobSpawning: true },
  /* R80 生物点亮（官方口径）：海豚深水面 4 格水深 / 发光鱿鱼 SEA-6 以下暗水 / 北极熊雪原白天 +
   * 40% 幼崽 / 蝙蝠地下黑暗洞穴 / 哞菇草面极低概率 / 狐狸夜间平原（非雪原）。 */
  { type: 'dolphin', cap: 2, chance: 0.10, group: 1, site: 'dolphin_water', world: 'overworld', distMin: 18, distMax: 36 }, // 旧分支：spawnMobAt(x, z, 'dolphin')
  { type: 'glow_squid', cap: 2, chance: 0.12, group: 1, site: 'glow_water', world: 'overworld', distMin: 18, distMax: 36 }, // 旧分支：spawnMobAt(x, z, 'glow_squid')
  { type: 'polar_bear', cap: 3, chance: 0.12, group: 1, site: 'surface', phase: 'day', biome: 'snow', ground: 'snow', distMin: 18, distMax: 32, tag: 'polar_bear' },
  { type: 'bat', cap: 2, chance: 0.25, group: 1, site: 'cave', world: 'overworld', distMin: 6, distMax: 16 }, // 旧分支：spawnMobAt(x, z, 'bat')
  { type: 'mooshroom', cap: 2, chance: 0.03, group: 1, site: 'surface', world: 'overworld', phase: 'day', ground: 'grass', air: 2, distMin: 22, distMax: 38 }, // 旧分支：spawnMobAt(x, z, 'mooshroom')
  { type: 'fox', cap: 2, chance: 0.12, group: 1, site: 'surface', phase: 'night', ground: 'grass', avoidBiome: 'snow', distMin: 16, distMax: 30 },
  /* R86 骑乘扩展（R86_SPAWN_RULES）：羊驼/骆驼/鹦鹉/豹猫（平原/沙地/丛林，白天口径随源表） */
  ...R86_SPAWN_ROWS,
  /* 第9波 水陆生物（W9_SPAWN_RULES）：山羊雪原/熊猫丛林/青蛙沼泽水边/犰狳沙地/海龟沙滩 +
   * 美西螈深水特例（AXOLOTL_SPAWN_CAP，4 格以上水柱）。 */
  ...W9_SPAWN_ROWS,
  { type: 'axolotl', cap: AXOLOTL_SPAWN_CAP, chance: 0.08, group: 1, site: 'axolotl_water', world: 'overworld', distMin: 18, distMax: 36 },
  /* R14-B/第18波 流浪商人 + 行商羊驼复合体（行商羊驼只随商人成组生成） */
  { type: 'wanderer', cap: 1, chance: 0.015, group: 1, site: 'surface', phase: 'day', ground: 'grass', distMin: 16, distMax: 26,
    tag: 'wanderer', companion: { type: 'llama', count: TRADER_LLAMA_COUNT } },
  /* 第10波 海底神殿：普通守卫者，25% 替换为远古守卫者（各自独立上限） */
  { type: 'guardian', cap: 3, chance: 0.35, group: 1, site: 'monument', hostile: true, distMin: 0, distMax: 0,
    variant: { type: 'elder_guardian', cap: 3, chance: 0.25 } },
  /* 第10波 下界辅助生成：凋灵骷髅 / 堡垒遗迹猪灵蛮兵（hash2 确定性） */
  { type: 'wither_skeleton', cap: 2, chance: 0.08, group: 1, site: 'nether', world: 'nether', hostile: true, aliveOnly: true, hashSalt: 0x1e84, distMin: 20, distMax: 40 },
  { type: 'piglin_brute', cap: 2, chance: 0.18, group: 1, site: 'bastion', world: 'nether', hostile: true, aliveOnly: true, hashSalt: 0x83b5, distMin: 0, distMax: 0 },
  /* 第10波 骷髅马陷阱：雷暴低概率生成陷阱马（触发后 4 骑士复合体走同一总量门） */
  { type: 'skeleton_horse', cap: 1, chance: SKELETON_TRAP.spawnChance, group: 1, site: 'surface', hostile: true, weather: true,
    distMin: SKELETON_TRAP.spawnMin, distMax: SKELETON_TRAP.spawnMax, air: 2, tag: 'skeleton_trap' },
];

/** 下界辅助行沿用 hash2 确定性随机流；其余行走 Math.random（与原分支一致）。 */
function naturalSpawnRand(rule: NaturalSpawnRule): () => number {
  if (rule.hashSalt === undefined) return Math.random;
  const attempt = netherSpawnAttempt;
  let n = 0;
  return () => hash2(attempt, rule.hashSalt! + n++, SEED ^ 0x6e65);
}

function resolveNaturalSpawnSite(rule: NaturalSpawnRule, ctx: NaturalSpawnTickContext, rand: () => number): NaturalSpawnSite | null {
  if (rule.site === 'surface') {
    const a = rand() * Math.PI * 2, d = rule.distMin + rand() * (rule.distMax - rule.distMin);
    const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
    const h = heightAt(x, z);
    if (h <= SEA + 1) return null;
    if (rule.biome && biomeAt(x, z) !== rule.biome) return null;
    if (rule.avoidBiome && biomeAt(x, z) === rule.avoidBiome) return null;
    const top = getBlock(x, h, z);
    if (rule.ground === 'grass' && top !== GRASS) return null;
    if (rule.ground === 'grass_any' && top !== GRASS && top !== GRASS_SWAMP && top !== GRASS_JUNGLE) return null;
    if (rule.ground === 'sand' && top !== SAND) return null;
    if (rule.ground === 'snow' && top !== SNOW) return null;
    if (rule.air && isSolid(getBlock(x, h + 1, z))) return null;
    if (rule.air === 2 && isSolid(getBlock(x, h + 2, z))) return null;
    if (rule.nearWater) {
      let water = false;
      for (const [dxw, dzw] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 1], [-2, -1], [1, 2], [-1, -2]]) {
        if (getBlock(x + dxw, h - 1, z + dzw) === WATER) { water = true; break; }
      }
      if (!water) return null;
    }
    return { x, z, home: rule.tag === 'wanderer' ? { x, z } : undefined };
  }
  if (rule.site === 'dolphin_water' || rule.site === 'glow_water' || rule.site === 'axolotl_water') {
    const a = rand() * Math.PI * 2, d = rule.distMin + rand() * (rule.distMax - rule.distMin);
    const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
    if (rule.site === 'dolphin_water') {
      if (getBlock(x, SEA, z) === WATER && getBlock(x, SEA - 1, z) === WATER
        && getBlock(x, SEA - 3, z) === WATER && getBlock(x, SEA - 4, z) === WATER) {
        return { x, z, y: SEA - 0.8 };
      }
      return null;
    }
    if (rule.site === 'glow_water') {
      if (getBlock(x, SEA - 6, z) === WATER && getBlock(x, SEA - 7, z) === WATER
        && getBlock(x, SEA - 8, z) === WATER && (getLightRaw(x, SEA - 6, z) & 15) < 4) {
        return { x, z, y: SEA - 6.4 };
      }
      return null;
    }
    if (getBlock(x, SEA, z) === WATER && getBlock(x, SEA - 2, z) === WATER
      && getBlock(x, SEA - 3, z) === WATER && getBlock(x, SEA - 4, z) === WATER) {
      return { x, z, y: SEA - 2.2 };
    }
    return null;
  }
  if (rule.site === 'cave') {
    if (player.pos.y >= SEA - 6) return null;
    const a = rand() * Math.PI * 2, d = rule.distMin + rand() * (rule.distMax - rule.distMin);
    const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
    const y = Math.max(2, Math.floor(player.pos.y) + ((rand() * 9) | 0) - 4);
    const rawB = getLightRaw(x, y, z);
    if ((rawB & 15) < 4 && (rawB >> 4) < 8 && getBlock(x, y, z) === 0 && getBlock(x, y + 1, z) === 0
      && isSolid(getBlock(x, y - 1, z))) {
      return { x, z, y: y + 0.05 };
    }
    return null;
  }
  if (rule.site === 'village') {
    if (!ctx.home) return null;
    const za = rand() * Math.PI * 2, zd = rule.distMin + rand() * (rule.distMax - rule.distMin);
    const zx = ctx.home.x + Math.round(Math.cos(za) * zd), zz = ctx.home.z + Math.round(Math.sin(za) * zd);
    const zh = heightAt(zx, zz);
    if (zh <= SEA + 1 || isSolid(getBlock(zx, zh + 1, zz)) || isSolid(getBlock(zx, zh + 2, zz))) return null;
    return { x: zx, z: zz, home: ctx.home };
  }
  if (rule.site === 'village_golem') {
    if (!ctx.home || !ctx.homeVillage) return null;
    const villagePop = countVillagePopulation(mobs, villageKeyOf(ctx.home));
    if (!golemSpawnAllowed(villagePop, ctx.spawnCount('irongolem') > 0)) return null;
    const gx = ctx.home.x + ((rand() * 9) | 0) - 4, gz = ctx.home.z + ((rand() * 9) | 0) - 4;
    const gh = heightAt(gx, gz);
    if (gh <= SEA + 1 || isSolid(getBlock(gx, gh + 1, gz)) || isSolid(getBlock(gx, gh + 2, gz))) return null;
    return { x: gx, z: gz };
  }
  if (rule.site === 'monument') {
    const r0mx = Math.floor(player.pos.x / 160), r0mz = Math.floor(player.pos.z / 160);
    let mc: { x: number; z: number } | null = null;
    for (let dz = -1; dz <= 1 && !mc; dz++) for (let dx = -1; dx <= 1 && !mc; dx++) {
      const c = monumentCenter(r0mx + dx, r0mz + dz);
      if (c && Math.hypot(player.pos.x - c.x, player.pos.z - c.z) < 48) mc = c;
    }
    if (!mc) return null;
    const gx = mc.x + ((rand() * 17) | 0) - 8, gz = mc.z + ((rand() * 17) | 0) - 8;
    const gy = SEA - 2 - ((rand() * 4) | 0);
    if (getBlock(gx, gy, gz) !== WATER || getBlock(gx, gy + 1, gz) !== WATER) return null;
    const elder = rule.variant !== undefined && ctx.spawnCount(rule.variant.type) < rule.variant.cap && rand() < rule.variant.chance;
    return { x: gx, z: gz, y: gy + (elder ? 1 : 0.5), type: elder ? rule.variant!.type : rule.type };
  }
  if (rule.site === 'nether') {
    const a = rand() * Math.PI * 2, d = rule.distMin + rand() * (rule.distMax - rule.distMin);
    const x = Math.floor(player.pos.x + Math.cos(a) * d), z = Math.floor(player.pos.z + Math.sin(a) * d);
    const h = heightAt(x, z);
    if (h > 2 && h < H - 3 && !isSolid(getBlock(x, h + 1, z)) && !isSolid(getBlock(x, h + 2, z))) return { x, z };
    return null;
  }
  if (rule.site === 'bastion') {
    const bx = Math.floor(player.pos.x / 192), bz = Math.floor(player.pos.z / 192);
    outer: for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const s = bastionCenter(bx + dx, bz + dz);
      if (!s || Math.hypot(player.pos.x - s.x, player.pos.z - s.z) > 48) continue;
      const sx = s.x + ((rand() * 9) | 0) - 4, sz = s.z + ((rand() * 9) | 0) - 4;
      const sh = heightAt(sx, sz);
      if (!(sh > 2 && sh < H - 3) || isSolid(getBlock(sx, sh + 1, sz)) || isSolid(getBlock(sx, sh + 2, sz))) continue outer;
      return { x: sx, z: sz, home: { x: s.x, z: s.z } };
    }
    return null;
  }
  return null;
}

function applyNaturalSpawnTag(rule: NaturalSpawnRule, m: Mob, site: NaturalSpawnSite, rand: () => number): void {
  switch (rule.tag) {
    case 'polar_bear':
      if (rand() < 0.4 && mobs.length < NATURAL_MOB_CAP) spawnMobAt(site.x + 1, site.z + 1, 'polar_bear', undefined, true);
      break;
    case 'wanderer': {
      m.despawnT = TRADER_DESPAWN_SECONDS;
      m.tradeSeed = ((site.x * 73856093) ^ (site.z * 19349663)) >>> 0;
      const comp = rule.companion;
      if (comp) {
        for (let k = 0; k < comp.count; k++) {
          if (mobs.length >= NATURAL_MOB_CAP) break;
          const la = (k / comp.count) * Math.PI * 2 + Math.random() * 0.4;
          const lx = Math.floor(site.x + Math.cos(la) * 2), lz = Math.floor(site.z + Math.sin(la) * 2);
          const lh = heightAt(lx, lz);
          if (lh <= SEA + 1 || isSolid(getBlock(lx, lh + 1, lz)) || isSolid(getBlock(lx, lh + 2, lz))) continue;
          const lm = spawnMobAt(lx, lz, comp.type);
          lm.traderLlama = true;
          lm.ownerTrader = m;
          lm.carpet = WOOL_OF_COLOR[11];
          applyLlamaCarpet(lm, lm.carpet);
        }
      }
      break;
    }
    case 'skeleton_trap':
      m.trap = true;
      m.hostile = false;
      m.name = '骷髅马陷阱';
      break;
  }
}

/** 统一生成表驱动：每 2.2s 一拍，逐行判门 → per-type 上限 → 概率 → 站点解析 → 生成。
 *  总量门读 NATURAL_MOB_CAP（不再出现硬编码 30）；复合体伙伴生成同样逐只检查。 */
export function runNaturalSpawnTable(ctx: NaturalSpawnTickContext): void {
  const isDay = dayTime > 1000 && dayTime < 11000;
  const isNight = dayTime <= 1000 || dayTime >= 11500;
  for (const rule of NATURAL_SPAWN_RULES) {
    if (mobs.length >= NATURAL_MOB_CAP) break;
    if (rule.world === 'overworld' && (NETHER_WORLD || END_WORLD)) continue;
    if (rule.world === 'nether' && !NETHER_WORLD) continue;
    if (!rule.ignoreMobSpawning && !gameRules.doMobSpawning) continue;
    if (rule.aliveOnly && dead) continue;
    if (rule.hostile && !hostileSpawnAllowed()) continue;
    if (rule.phase === 'day' && !isDay) continue;
    if (rule.phase === 'night' && !isNight) continue;
    if (rule.weather && !((weather === 'rain' || weather === 'thunder') && wCur.rain > 0.6)) continue;
    if (ctx.spawnCount(rule.type) >= rule.cap) continue;
    const rand = naturalSpawnRand(rule);
    if (rand() >= rule.chance) continue;
    const site = resolveNaturalSpawnSite(rule, ctx, rand);
    if (!site) continue;
    const type = site.type ?? rule.type;
    for (let k = 0; k < rule.group; k++) {
      if (mobs.length >= NATURAL_MOB_CAP) break;
      if (ctx.spawnCount(rule.type) + k >= rule.cap) break;
      const m = spawnMobAt(site.x + k * 2, site.z, type, site.home);
      if (site.y !== undefined) {
        m.pos.y = site.y;
        m.group.position.set(m.pos.x, m.pos.y, m.pos.z);
      }
      applyNaturalSpawnTag(rule, m, site, rand);
    }
  }
}

/* —— R48-D1274 下界生成表（官方 Nether 生成权重近似，和为 1）：
 * blaze 0.24 / hoglin 0.21 / zombified_piglin 0.25 / strider 0.12 / ghast 0.18。
 * R77 扩：恶魂（官方 /w/The_Nether 生成含 ghast——原四类权重按比例压缩腾出 0.18）。
 * 世界过滤：本表是这五种的唯一自然来源，仅在 NETHER_WORLD 分支被消费——
 * natural/fantasy 的被动与夜间敌对池均不含这五种（非下界世界不生成）。
 * netherSpawnPick 为纯函数（r ∈ [0,1) → 类型），hash2 确定性驱动（禁 Math.random），
 * autotest 冒烟函数级复用。R78 群系分流落地：生成决策改为按落点群系走 NETHER_BIOME_SPAWN_TABLES
 * 归一抽取（见下），本表保留为全域权重参考与 legacy 端点。 */
export const NETHER_SPAWN_TABLE: ReadonlyArray<readonly [string, number]> = [
  ['blaze', 0.24], ['hoglin', 0.21], ['zombified_piglin', 0.25], ['strider', 0.12], ['ghast', 0.18],
];
export function netherSpawnPick(r: number): string {
  let acc = 0;
  for (const [type, w] of NETHER_SPAWN_TABLE) { acc += w; if (r < acc) return type; }
  return NETHER_SPAWN_TABLE[NETHER_SPAWN_TABLE.length - 1]![0];
}
/* —— R78 下界群系生成分流（官方 /w/The_Nether 各群系生成语义近似，项目自设口径——参考先例）：
 *   绯红森林 → hoglin（官方 hoglin 主生成群系）；诡异森林 → zombified_piglin（官方主群系）；
 *   灵魂沙谷 → ghast；玄武岩三角洲 → blaze；荒地 → blaze/zombified_piglin/ghast
 *   （按 R48 全域表三项权重 0.24/0.25/0.18 归一为 0.36/0.37/0.27，和为 1）。
 * strider 不分流（岩浆海语义不变）：NETHER_STRIDER_WEIGHT 12% 全域直取——原表 strider 权重平移，
 * 生成决策先掷 roll < 0.12 → strider，其余 (roll−0.12)/0.88 进群系表（hash2 均匀 → 概率不变）。
 * 各群系生物集互不相同（契约断言「每群系唯一生物集」）；netherBiomeSpawnPick 为纯函数
 *（群系 + r ∈ [0,1) → 类型），生成决策 hash2 确定性驱动（禁 Math.random），契约端点。 */
export const NETHER_STRIDER_WEIGHT = 0.12;
export const NETHER_BIOME_SPAWN_TABLES: Record<NetherBiome, ReadonlyArray<readonly [string, number]>> = {
  // R83：绯红森林补猪灵（官方 Piglin 绯红森林主生成）；玄武岩三角洲补岩浆怪；
  // 荒地补猪灵/猪灵蛮兵（蛮兵主来源为堡垒遗迹邻近补生，见 entities bastion 段）。
  crimson_forest: [['hoglin', 0.70], ['piglin', 0.30]],
  warped_forest: [['zombified_piglin', 1]],
  soul_sand_valley: [['ghast', 1]],
  basalt_deltas: [['blaze', 0.60], ['magma_cube', 0.40]],
  nether_wasteland: [['blaze', 0.28], ['zombified_piglin', 0.30], ['ghast', 0.20], ['piglin', 0.15], ['piglin_brute', 0.07]],
};
export function netherBiomeSpawnPick(biome: NetherBiome, r: number): string {
  const table = NETHER_BIOME_SPAWN_TABLES[biome] ?? NETHER_BIOME_SPAWN_TABLES.nether_wasteland;
  let acc = 0;
  for (const [type, w] of table) { acc += w; if (r < acc) return type; }
  return table[table.length - 1]![0];
}
/* —— R52-D1432 末地生成表：末地唯一自然生物 = 末影人（官方 /w/The_End 生成语义）——
 * 「权重提高」口径：主世界夜间敌对池不含末影人（权重 0，且 NETHER/END 会话整体跳过主世界表），
 * 末地专属池权重 1.0；群体生成 2-3 只/次（官方 End 末影人成群近似）。
 * endSpawnPick 为纯函数（r ∈ [0,1) → 类型），生成决策 hash2 确定性驱动（禁 Math.random）。 */
export const END_SPAWN_TABLE: ReadonlyArray<readonly [string, number]> = [['enderman', 1]];
export function endSpawnPick(r: number): string {
  let acc = 0;
  for (const [type, w] of END_SPAWN_TABLE) { acc += w; if (r < acc) return type; }
  return END_SPAWN_TABLE[END_SPAWN_TABLE.length - 1]![0];
}
