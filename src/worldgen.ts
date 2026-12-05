/* 我的世界 — 网页版
 * 世界生成：地形 / 群系 / 全部遗迹与奇观结构
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { CHUNK, H, SEA, SEED as CONFIG_SEED, WORLDGEN_VERSION, FANTASY_WORLD, NETHER_WORLD, END_WORLD, _setFantasyWorld, params } from './config';
import { AIR, AMETHYST_BLOCK, CHERRY_LEAVES, BEDROCK, BOOKSHELF, BREWING_STAND, BRICKS, CANDLE, CHEST, COAL_ORE, COBBLE, COBWEB, COPPER_BLOCK, COPPER_ORE, DANDELION, DIAMOND_BLOCK, DIAMOND_ORE, DIRT, EMERALD_ORE, FURNACE, GLASS, GLOWSTONE, GOLD_BLOCK, GOLD_ORE, GRASS, GRASS_JUNGLE, GRASS_SWAMP, ICE, IRON_BLOCK, IRON_ORE, LAPIS_BLOCK, LAPIS_ORE, LAVA, LEAVES, LOG, MELON, MOSS_COBBLE, OBSIDIAN, PLANKS, POPPY, CARROT_S7, POTATO_S7, PUMPKIN, QUARTZ, REDSTONE_ORE, SAND, SANDSTONE, SNOW, STONE, STONE_BRICKS, SUGAR_CANE, TALL_GRASS, TORCH, WATER, WHEAT, WOOL_RED, WOOL_BLUE, WOOL_ORANGE, TNT, ALLIUM, CORNFLOWER, AZURE_BLUET, OXEYE_DAISY } from './blocks';
// 第16波：新结构材料（废弃营地 / 海底废墟 / 古迹废墟 / 试炼密室）
import {
  COARSE_DIRT, FIRE_BLOCK, SUSPICIOUS_SAND, SUSPICIOUS_GRAVEL, PRISMARINE_BRICKS, DARK_PRISMARINE,
  DEEPSLATE_BRICKS, POLISHED_DEEPSLATE, TUFF, COPPER_GRATE_BASE, copperBulbId, GRAVEL, WOOL_WHITE,
  CUT_COPPER_BASE, CRAFTING_TABLE,
} from './blocks';
import { stampGizaCrypt, stampBabelChambers } from './wonder_r27_a';
import { CIV_STRUCTURES, civAirspaceAt } from './wonder_civ'; // R96 多文明宇宙巨构
export { aurelianCenter, voidchoirCenter, myceliaCenter, prismCenter, titanCenter, jovianCenter, seraphCenter, cloudreefCenter } from './wonder_civ';
import { stampColosseumHypogeum, stampCathedralCrypt, stampPantheonSanctum } from './wonder_r27_b';
import { mansionCenter, stampMansion } from './wonder_r31_mansion';
import { altarCenter, stampAltar } from './wonder_r32_altar';
import { GEN_IDS, woodId } from './blocktables';
import { fbm, hash2, mulberry32, vnoise } from './noise';
import { getW } from './wasm/registry';
import type { TopSummary, WorldContext } from './types';
import { GLAZED_BASE } from './wonder_r39_fam_terracotta';
import type { StyleCtx } from './wonder_style';
import { STYLES, lampBand, bannerRun, cornice, pinnacles, windowCol, buttress, colonnade, floatShards, corniceRound, mosaicBandRound, spire, crystalSpikes, icicles, archRow, mosaicBand } from './wonder_style';

// The worker receives its world context after this module is evaluated. Keep
// the generation helpers mutable so seed/structure decisions use the same
// context as the WASM terrain kernel.
let SEED = CONFIG_SEED;
let WORLD_CONTEXT: WorldContext = {
  seed: CONFIG_SEED,
  fantasy: FANTASY_WORLD,
  generationVersion: WORLDGEN_VERSION,
  sea: SEA,
  height: H,
};

type Biome = 'snow' | 'swamp' | 'jungle' | 'plains' | 'nether' | 'end';
interface SpawnPoint { x: number; y: number; z: number; ix: number; iz: number; }
export interface StructureCenter { x: number; z: number; [field: string]: number; }
/** 第16波：村庄群系变体（平原/热带草原/针叶林/雪原/草甸；材料族见 stampVillage）。 */
export type VillageVariant = 'plains' | 'savanna' | 'taiga' | 'snowy' | 'meadow';
/** variant = 材料族序号（0 平原 / 1 热带草原 / 2 针叶林 / 3 雪原 / 4 草甸；见 VILLAGE_PALETTES 表序）。 */
export interface VillageCenter extends StructureCenter { n: number; variant: number; }
export type BlockSetter = (wx: number, wy: number, wz: number, t: number, onlyAir: boolean) => void;

/* —— 青金石矿石生成表（GEN_IDS 索引 41）——
 * 2026-10-26 起由 blocktables.ts 收编（GEN_IDS.push(..., LAPIS_ORE)）；这里的 includes
 * 守卫保留为对旧引用顺序的防重兜底（重复追加会错位内核 ID 表，必须防）。 */
if (!GEN_IDS.includes(LAPIS_ORE)) GEN_IDS.push(LAPIS_ORE);

/* R48 下界：stream worker 的 WorkerLocation 无页面查询串 → worker 侧 NETHER_WORLD 恒 false，
 * worker 生成的是自然地形，会污染下界远景（近景下界/远景自然混搭）。主线程 worldgen 模块
 * 求值先于 main.ts 的 initStream 判定（world.ts 静态导入 worldgen），此处在下界会话把
 * pool 置 0 → 整个世界走主线程同步生成/网格化，保证一致为下界。下界地形无结构盖章、
 * 列公式简单，同步路径可承受（worker 关闭是既有受支持的回退路径）。显式传 pool 参数时
 * 尊重用户选择（此时远景混合为已知边界）。
 * 同时置 FANTASY_WORLD：initCache 的命名空间只有 natural/fantasy 二值（cache.ts 的
 * natural 参数来自 main.ts 的 !FANTASY_WORLD），下界若落 natural-v1 会与同 seed 的
 * 自然世界缓存串世界（默认 seed 都是 1337）；复用 fantasy-v29 命名空间 + 下界独立 seed
 * 存储（mc_seed_nether），把残余撞号面缩到「下界与奇观世界同 seed」这一情形。
 * 副作用面（cosmetic）：雾色/天顶色/微粒取奇观值、NEAR_R 7（奇观值）、世界切换按钮文案；
 * wonderSpawnAnchor 已加 NETHER 守卫（下界出生不走奇观锚点）。 */
if (NETHER_WORLD && !params.has('pool')) params.set('pool', '0');
if (NETHER_WORLD && !FANTASY_WORLD) _setFantasyWorld(true);
/* R52-D1432 末地：同 R48 下界的 worker 侧隔离与缓存命名空间处理（pool=0 主线程同步生成 +
 * 借 FANTASY 标志位走 fantasy-v29 缓存命名空间，seed 走独立存储 mc_seed_end）。
 * 副作用面（cosmetic）同下界：雾色/天顶色取奇观值；wonderSpawnAnchor 已加 END 守卫（末地出生不走奇观锚点）。 */
if (END_WORLD && !params.has('pool')) params.set('pool', '0');
if (END_WORLD && !FANTASY_WORLD) _setFantasyWorld(true);

/* ============================================================
   WORLD GENERATION
============================================================ */
/* —— 生物群系：平原 / 雪原 / 沼泽 / 丛林（温度+湿度噪声）—— */
export function biomeAt(x: number, z: number): Biome {
  const W = getW();
  // 下界不走 wasm 内核群系（rust 无下界语义；worker 侧 NETHER_WORLD 恒 false 不受影响），
  // 主线程下界必须落到 JS 分支返回 'nether'（mobWaterAt / 生物生成 / 地图群系名都依赖它）。
  if (W && !NETHER_WORLD && !END_WORLD) { const b = W.biomeAt(x | 0, z | 0); return b === 1 ? 'snow' : b === 2 ? 'swamp' : b === 3 ? 'jungle' : 'plains'; }
  if (NETHER_WORLD) return 'nether';
  // R52 末地群系：全域 'end'（地图/HUD 群系名映射在 map/survival_hud 的 bioName 表加 end 键；
  // 生物生成/mobWaterAt 等消费方按 NETHER_WORLD/END_WORLD 会话开关分流，不逐列采样群系）。
  if (END_WORLD) return 'end';
  const t = fbm(x * 0.0011 + 3000, z * 0.0011, 2, SEED ^ 0x1eaf);
  const m = fbm(x * 0.0014 - 3000, z * 0.0014, 2, SEED ^ 0x30a5);
  if (t < -0.26) return 'snow';
  if (t > 0.2 && m > 0.02) return 'jungle';
  if (m > 0.24 && t >= -0.26 && t <= 0.2) return 'swamp';
  return 'plains';
}

/* —— 第16波：主世界群系体系扩展（在既有 4 基础群系之上叠加 7 个命名子群系）——
 * 基础 4 群系（biomeAt，wasm 内核语义）保持不动——地形高度/地表/树密度仍由它决定，
 * 因此 JS/WASM parity 与既有存档零影响；本层只提供「更细的群系身份」，供：
 *    - 村庄群系变体（villageCenter 的 variant）
 *    - 生物生成门控 / 地图与 HUD 群系名
 *    - 群系探索成就
 *    - extworldgen 植被装饰（针叶林云杉 / 草原金合欢 / 竹林竹 / 草甸花带）
 * 判定：64 格 hash cell（同 R78 netherBiomeAt / extworldgen.cherryZone 风格，确定性、禁 Math.random）。
 * 樱花树林沿用既有 cherryZone（96 格 20% 带；本函数与其同源，见下方 CHERRY_SALT）。 */
export type OverworldBiome =
  | 'plains' | 'snow' | 'swamp' | 'jungle'
  | 'meadow' | 'taiga' | 'savanna' | 'badlands' | 'cherry_grove' | 'bamboo_jungle' | 'desert'
  | 'nether' | 'end';
const OVERWORLD_BIOME_CELL = 64;
/** 樱花树林带（extworldgen 的樱花树盖章与群系判定共用；96 格 cell、20% 带）。 */
const CHERRY_SALT = 0x7ee0 ^ 0xc401;
export function cherryZone(x: number, z: number): boolean {
  const cx = Math.floor(x / 96), cz = Math.floor(z / 96);
  return hash2(cx * 13 + 3, cz * 13 + 7, CHERRY_SALT) < 0.2;
}
export function overworldBiomeAt(x: number, z: number): OverworldBiome {
  const base = biomeAt(x, z);
  if (base === 'nether' || base === 'end') return base;
  const h = hash2(Math.floor(x / OVERWORLD_BIOME_CELL) * 17 + 5, Math.floor(z / OVERWORLD_BIOME_CELL) * 17 + 9, SEED ^ 0xb10e);
  if (base === 'snow') return h < 0.62 ? 'taiga' : 'snow';
  if (base === 'jungle') return h < 0.3 ? 'bamboo_jungle' : 'jungle';
  if (base === 'swamp') return 'swamp';
  if (cherryZone(x, z)) return 'cherry_grove';
  if (h < 0.2) return 'meadow';
  if (h < 0.42) return 'savanna';
  if (h < 0.52) return 'badlands';
  if (h < 0.6) return 'desert';
  return 'plains';
}
/** 群系名（中文；地图/HUD 用 T 键走 config 的 b* 表，worker 侧不依赖 UI）。 */
const OVERWORLD_BIOME_NAMES: Record<OverworldBiome, string> = {
  plains: '平原', snow: '雪原', swamp: '沼泽', jungle: '丛林', meadow: '草甸', taiga: '针叶林',
  savanna: '热带草原', badlands: '恶地', cherry_grove: '樱花树林', bamboo_jungle: '竹林', desert: '沙漠',
  nether: '下界', end: '末地',
};
/** 群系名 T 键（map/survival_hud 走 T()，中英双语）。 */
const OVERWORLD_BIOME_KEYS: Record<OverworldBiome, string> = {
  plains: 'bPlains', snow: 'bSnow', swamp: 'bSwamp', jungle: 'bJungle', meadow: 'bMeadow', taiga: 'bTaiga',
  savanna: 'bSavanna', badlands: 'bBadlands', cherry_grove: 'bCherryGrove', bamboo_jungle: 'bBambooJungle', desert: 'bDesert',
  nether: 'bNether', end: 'bEnd',
};
export function overworldBiomeNameAt(x: number, z: number): string { return OVERWORLD_BIOME_NAMES[overworldBiomeAt(x, z)]; }
export function overworldBiomeKeyAt(x: number, z: number): string { return OVERWORLD_BIOME_KEYS[overworldBiomeAt(x, z)]; }
/** 村庄变体：只有 5 种可建村庄的群体（其余返回 null）。 */
export function villageVariantOf(b: OverworldBiome): VillageVariant | null {
  if (b === 'savanna') return 'savanna';
  if (b === 'taiga') return 'taiga';
  if (b === 'snow') return 'snowy';
  if (b === 'meadow') return 'meadow';
  if (b === 'plains' || b === 'badlands' || b === 'desert' || b === 'cherry_grove') return 'plains';
  return null;
}
/** 村庄材料族序号（与下方 VILLAGE_PALETTES 表序一致；numeric 便于 StructureCenter 索引签名）。 */
export const VILLAGE_VARIANT_INDEX: Record<VillageVariant, number> = {
  plains: 0, savanna: 1, taiga: 2, snowy: 3, meadow: 4,
};

/* —— R78 下界群系（4+1）：绯红森林 / 诡异森林 / 灵魂沙谷 / 玄武岩三角洲 + 默认下界荒地 ——
 * hash2 网格 cell 门控（96 格 cell，extworldgen.cherryZone 同风格；禁 Math.random；与 wasm
 * 内核群系完全解耦——只在 NETHER 分支消费，自然世界 parity 不受影响）。
 * 面积配比（官方 /w/The_Nether 各群系规模近似，项目自设口径）：荒地 52% 为基底，
 * 绯红森林 12% / 诡异森林 12% / 灵魂沙谷 14% / 玄武岩三角洲 10%。
 * 边界：方形 cell 斑块（有机 blob 边界留后续轮次）；绯红/诡异巨型菌植被减配跳过
 *（号段与图集经济口径，alignment 记录）。biomeAt 在下界会话仍返回 'nether' 常量
 *（mobWaterAt / 消费方依赖不破坏），细分只经本函数出口。 */
export type NetherBiome = 'nether_wasteland' | 'crimson_forest' | 'warped_forest' | 'soul_sand_valley' | 'basalt_deltas';
const NETHER_BIOME_CELL = 96;
export function netherBiomeAt(x: number, z: number): NetherBiome {
  const r = hash2(Math.floor(x / NETHER_BIOME_CELL) * 13 + 3, Math.floor(z / NETHER_BIOME_CELL) * 13 + 7, SEED ^ 0x1e85);
  if (r < 0.12) return 'crimson_forest';
  if (r < 0.24) return 'warped_forest';
  if (r < 0.38) return 'soul_sand_valley';
  if (r < 0.48) return 'basalt_deltas';
  return 'nether_wasteland';
}
/** 下界群系显示名（地图/HUD 消费；自然世界群系名走 map/hud 既有 bioName 表不变）。 */
const NETHER_BIOME_NAMES: Record<NetherBiome, string> = {
  crimson_forest: '绯红森林', warped_forest: '诡异森林', soul_sand_valley: '灵魂沙谷',
  basalt_deltas: '玄武岩三角洲', nether_wasteland: '下界荒地',
};
export function netherBiomeNameAt(x: number, z: number): string { return NETHER_BIOME_NAMES[netherBiomeAt(x, z)]; }

/* 第12波：外岛 cell 尺寸必须在 heightAt 首次求值（模块级 SPAWN=computeSpawn()）之前初始化，
 * 否则末地会话的早调用会命中 TDZ（heightAt ≥200 分支读 END_OUTER_CELL）。 */
const END_OUTER_CELL = 192;
export function heightAt(x: number, z: number): number {
  const W = getW();
  // 下界不走 wasm 内核高度（rust 无下界语义；worker 侧 NETHER_WORLD 恒 false 不受影响）。
  // 主线程（核心区同步生成 / 物理 fallback / 出生点 / 结构锚点）必须取下界高度。
  if (W && !NETHER_WORLD && !END_WORLD) return W.heightAt(x | 0, z | 0);
  // R48-D1273 下界地形：地狱岩高地（低频大起伏 + 熔岩海平线 SEA-2 之下为岩浆海语义）
  // 体素高度图架构的合理近似——无洞窟层（边界记录 alignment）。NETHERRACK 地表 + 顶基岩。
  if (NETHER_WORLD) {
    const e = fbm(x * 0.006 + 8888, z * 0.006 - 8888, 3, SEED ^ 0x1e77);
    const d = fbm(x * 0.03 + 4242, z * 0.03, 2, SEED ^ 0x1e78);
    let h = 30 + Math.sign(e) * Math.pow(Math.abs(e), 1.3) * 10 + d * 2;
    const spike = fbm(x * 0.014 + 1717, z * 0.014, 2, SEED ^ 0x1e79);
    if (spike > 0.4) h += (spike - 0.4) * 90; // 地狱岩尖塔群
    return Math.floor(Math.max(12, Math.min(200, h)));
  }
  // R52-D1432 末地地形：虚空世界——中心末地石主岛（半径 120 格内）。
  // r ≤ 70 平台（h≈64，微噪声），70..120 渐降边缘（二次缓降 + 噪声收窄），r ≥ 120 返回 0 = 虚空。
  // 无顶底基岩（官方末地浮岛语义）；genChunkData 落格 STONE 承载（END 会话换装末地石，见 genEndTerrain）。
  // 边界：掉出岛外坠入虚空无死亡平面（void kill 不在白名单文件）——出口 PORTAL_GATE 竖在中心。
  if (END_WORLD) {
    const d = Math.hypot(x, z);
    // 第12波：主岛 120 内维持 R52 口径；120..200 为虚空隔离带；≥200 走外岛 cell 高度
    // （endOuterIslandHeight；主岛心距 ≥260 + 半径 ≤44 → 外岛边缘 ≥216，与隔离带不重叠）。
    if (d >= 120) return d < 200 ? 0 : endOuterIslandHeight(x, z);
    const edge = d <= 70 ? 0 : (d - 70) / 50; // 70..120 → 0..1 渐降边缘
    const n = fbm(x * 0.02 + 5325, z * 0.02 - 5325, 2, SEED ^ 0xe3d5) * 2.2 * (1 - edge);
    const h = 64 - edge * edge * 60 + n;
    if (h <= 2) return 0; // 边缘碎岛溶蚀为虚空
    return Math.floor(Math.min(200, h));
  }

  const e = fbm(x * 0.004, z * 0.004, 4, SEED);
  const d = fbm(x * 0.022 + 999, z * 0.022, 2, SEED ^ 0x9e37);
  let h = 36 + Math.sign(e) * Math.pow(Math.abs(e), 1.2) * 13 + d * 2.5;
  // 局部大山丘（参考图1：陡峭草坡与露崖）
  const m = fbm(x * 0.0028 + 500, z * 0.0028, 2, SEED ^ 0x5151);
  if (m > 0.16) h += (m - 0.16) * 62;
  // 壮观山脉链：区域面具 × 脊状噪声，山峰可达 260+ 格（雪顶）
  const mMask = fbm(x * 0.0009 + 9100, z * 0.0009, 2, SEED ^ 0x4d63);
  if (mMask > 0.15) {
    const ridge = 1 - Math.abs(fbm(x * 0.006 + 555, z * 0.006, 3, SEED ^ 0x7331));
    h += Math.pow(ridge, 1.7) * (mMask - 0.15) * 520;
  }
  // 河流：噪声零交叉切割河谷（低地成河，山地成峡谷）
  const riv = fbm(x * 0.0013 + 7777, z * 0.0013 - 7777, 2, SEED ^ 0x5177);
  const rf = Math.max(0, Math.min(1, (0.045 - Math.abs(riv)) / 0.045));
  if (rf > 0 && h > SEA - 3) h = h * (1 - rf) + Math.min(h, SEA - 2) * rf;
  // 群系调整：沼泽压平贴海并带水洼，丛林略高
  const bio = biomeAt(x, z);
  if (bio === 'swamp') {
    h = Math.round((h - (SEA + 1)) * 0.22) + SEA + 1;
    if (vnoise(x * 0.07, z * 0.07, SEED ^ 0xb105) < -0.52) h = SEA - 1; // 连片水洼
  } else if (bio === 'jungle') h += 2;
  h = Math.floor(Math.max(2, Math.min(470, h)));
  return h;
}
export function treeAt(x: number, z: number): number {
  const W = getW();
  if (W && !END_WORLD) return W.treeAt(x | 0, z | 0); // R52：末地无树（下界沿用 W 树判定——生成分支不消费，仅出生扫描噪声，边界）
  if (END_WORLD) return 0;
  const r = hash2(x, z, SEED ^ 0x51ab);
  const bio = biomeAt(x, z);
  const density = bio === 'jungle' ? 0.02 : bio === 'swamp' ? 0.013 : bio === 'snow' ? 0.004 : 0.009;
  if (r >= density) return 0; // 密度判断前置：绝大多数列到此为止（性能）
  const th0 = heightAt(x, z);
  if (th0 <= SEA + 2 || th0 > 90) return 0; // 只长在低地草地上（不在沙滩/高山）
  return bio === 'jungle' ? 8 + ((r * 10000) | 0) % 4 : 5 + ((r * 10000) | 0) % 3;
}

/* —— 出生点（worker 安全：worldgen 不再依赖 player 模块）—— */
function computeSpawn(): SpawnPoint {
  // 末地固定主岛出生（外岛扫描无意义，且避免出生点落在远处群岛）
  if (END_WORLD) {
    const h = heightAt(8, 8);
    return { x: 8.5, z: 8.5, y: h + 1, ix: 8, iz: 8 };
  }
  for (let r = 0; r < 200; r += 4) {
    for (let a = 0; a < 12; a++) {
      const x = Math.floor(Math.cos(a / 12 * 6.283) * r) + 8;
      const z = Math.floor(Math.sin(a / 12 * 6.283) * r) + 8;
      const h = heightAt(x, z);
      if (h > SEA + 2 && !treeAt(x, z)) return { x: x + 0.5, z: z + 0.5, y: h + 1, ix: x, iz: z };
    }
  }
  const h = heightAt(8, 8);
  return { x: 8.5, z: 8.5, y: h + 1, ix: 8, iz: 8 };
}
export let SPAWN: SpawnPoint = computeSpawn();
export function worldSeed(): number { return SEED; } // R27：外部结构模块取运行时种子（setWorldGenContext 后有效）
export function setWorldGenContext(seed: number, fantasy: boolean) {
  SEED = (seed >>> 0);
  _setFantasyWorld(!!fantasy);
  WORLD_CONTEXT = { seed: SEED, fantasy: !!fantasy, generationVersion: WORLDGEN_VERSION, sea: SEA, height: H };
  SPAWN = computeSpawn();
}

/* —— computeTops：每列最高方块 / 顶块类型 / 悬浮柱底（worker 安全，主线程与 worker 共用）—— */
export function computeTops(c: TopSummary) {
  const data = c.data;
  if (!data) throw new Error('computeTops requires chunk data');
  c.maxY = 0;
  if (!c.tops || !c.topType || !c.bots || !c.botType) {
    c.tops = new Int16Array(256); c.topType = new Uint16Array(256);
    c.bots = new Int16Array(256); c.botType = new Uint16Array(256);
  } else { c.tops.fill(0); c.topType.fill(0); c.bots.fill(0); c.botType.fill(0); }
  const tops = c.tops;
  const topType = c.topType;
  const bots = c.bots;
  const botType = c.botType;
  if (!tops || !topType || !bots || !botType) throw new Error('computeTops summary allocation failed');
  let remaining = 256;
  // 32 位视图一次跳过两格：高空几乎全空气，逐格读取的循环开销占主导。
  // 仅当数据起始按 4 字节对齐时可建视图（Uint16Array 的 byteOffset 可能是 2）。
  const words = (data.byteOffset & 3) === 0 && (data.length & 1) === 0 ? new Uint32Array(data.buffer, data.byteOffset, data.length >>> 1) : null;
  for (let y = H - 1; y >= 0 && remaining > 0; y--) {
    const base = y * 256, wbase = base >>> 1;
    for (let i = 0; i < 256; i += 2) {
      if (words && !words[wbase + (i >>> 1)]) continue; // 两格皆空气：跳过
      for (let j = i; j <= i + 1; j++) {
        const t = data[base + j];
        if (!t) continue;
        if (tops[j] !== 0 || topType[j] !== 0) continue;
        tops[j] = y; topType[j] = t; remaining--; if (y > c.maxY) c.maxY = y;
        let yb = y - 1;
        while (yb > 0 && data[yb * 256 + j] !== 0) yb--;
        if (yb <= 0 || data[yb * 256 + j] === 0) {
          bots[j] = yb <= 0 ? 0 : yb + 1;
          if (bots[j] > 0) botType[j] = data[bots[j] * 256 + j] || t;
        }
      }
    }
  }
}

/* —— 村庄（随机生成：中央水井 / 木屋 / 农田 / 室内蜡烛与宝箱）—— */
export function villageCenter(rx: number, rz: number): VillageCenter | null {
  const r = hash2(rx, rz, SEED ^ 0x8128);
  if (r > 0.55) return null;
  const spacing = FANTASY_WORLD ? 160 : 128;
  const vx = rx * spacing + 16 + ((r * 9973) | 0) % (spacing - 32);
  const vz = rz * spacing + 16 + ((r * 7919) | 0) % (spacing - 32);
  // 第16波：奇观世界保持旧的「平原限定」逐位行为（parity 基线）；自然世界按子群系变体。
  const variant: VillageVariant | null = FANTASY_WORLD
    ? (biomeAt(vx, vz) === 'plains' ? 'plains' : null)
    : villageVariantOf(overworldBiomeAt(vx, vz));
  if (!variant) return null;
  const h0 = heightAt(vx, vz);
  if (h0 <= SEA + 2) return null;
  for (const [dx, dz] of [[9, 0], [-9, 0], [0, 9], [0, -9], [7, 7], [-7, -7], [8, -8], [-8, 8]]) {
    if (Math.abs(heightAt(vx + dx, vz + dz) - h0) > 3) return null;
  }
  return { x: vx, z: vz, h: h0, n: 6 + ((r * 13131) | 0) % 4, variant: VILLAGE_VARIANT_INDEX[variant] };
}
export function villageNear(x: number, z: number): VillageCenter | null {
  const spacing = FANTASY_WORLD ? 160 : 128;
  const rx = Math.floor(x / spacing), rz = Math.floor(z / spacing);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const v = villageCenter(rx + dx, rz + dz);
    if (v) return v;
  }
  return null;
}
/* —— 村庄铁匠铺选址（官方 Village：铁匠铺是平原村庄的固定组成之一，minecraft.wiki/w/Village）——
 * 纯函数、确定性（哈希定角，无 Math.random）：按候选序取第一个不落水的点；
 * 全部落水（村庄贴水洼）则本村无铁匠铺。stampVillage 与契约测试共用同一选址。 */
export function villageSmithyCenter(v: VillageCenter): { x: number; z: number; h: number } | null {
  const a0 = hash2(v.x + 71, v.z - 23, SEED ^ 0x5117) * Math.PI * 2;
  for (const [da, dist] of [[0, 11], [1.3, 10], [2.6, 12], [4.2, 10]] as const) {
    const x = v.x + Math.round(Math.cos(a0 + da) * dist);
    const z = v.z + Math.round(Math.sin(a0 + da) * dist);
    const h = heightAt(x, z);
    if (h > SEA + 1) return { x, z, h };
  }
  return null;
}
/* —— 第16波：村庄材料族（平原默认 = 旧版逐块行为；变体只换墙/柱/顶/窗材料）—— */
interface VillagePalette { wall: number; post: number; base: number; roof: number; window: number }
const VILLAGE_PALETTES: Record<VillageVariant, VillagePalette> = {
  plains: { wall: PLANKS, post: LOG, base: COBBLE, roof: PLANKS, window: GLASS },
  meadow: { wall: PLANKS, post: LOG, base: COBBLE, roof: PLANKS, window: GLASS },
  savanna: { wall: woodId(3, 2), post: woodId(3, 0), base: COBBLE, roof: woodId(3, 2), window: GLASS }, // 金合欢
  taiga: { wall: woodId(0, 2), post: woodId(0, 0), base: COBBLE, roof: woodId(0, 2), window: GLASS },   // 云杉
  snowy: { wall: woodId(0, 2), post: woodId(0, 0), base: COBBLE, roof: SNOW, window: ICE },             // 雪原（云杉 + 雪顶/冰窗）
};
/** variant 序号 → 材料族（表序 = VILLAGE_VARIANT_INDEX）。 */
const VILLAGE_PALETTE_LIST: readonly VillagePalette[] = [
  VILLAGE_PALETTES.plains, VILLAGE_PALETTES.savanna, VILLAGE_PALETTES.taiga, VILLAGE_PALETTES.snowy, VILLAGE_PALETTES.meadow,
];
function stampHouse(set: BlockSetter, bx: number, bh: number, bz: number, pal: VillagePalette = VILLAGE_PALETTES.plains): void {
  const w = 2;
  for (let dx = -w; dx <= w; dx++) for (let dz = -w; dz <= w; dz++) {
    for (let dy = 1; dy <= 4; dy++) set(bx + dx, bh + dy, bz + dz, AIR, false); // 清空
    set(bx + dx, bh, bz + dz, pal.base, false);                                  // 地板
    for (let dy = 1; dy <= 2; dy++) set(bx + dx, bh - dy, bz + dz, pal.base, false); // 地基
  }
  for (let dy = 1; dy <= 3; dy++) for (let dx = -w; dx <= w; dx++) for (let dz = -w; dz <= w; dz++) {
    if (Math.abs(dx) !== w && Math.abs(dz) !== w) continue;
    set(bx + dx, bh + dy, bz + dz, pal.wall, false);
  }
  for (const [dx, dz] of [[-w, -w], [w, -w], [-w, w], [w, w]]) for (let dy = 1; dy <= 4; dy++) set(bx + dx, bh + dy, bz + dz, pal.post, false);
  set(bx, bh + 1, bz + w, AIR, false); set(bx, bh + 2, bz + w, AIR, false); // 门
  set(bx - w, bh + 2, bz, pal.window, false); set(bx + w, bh + 2, bz, pal.window, false); set(bx, bh + 2, bz - w, pal.window, false); // 窗
  for (let dx = -w; dx <= w; dx++) for (let dz = -w; dz <= w; dz++) set(bx + dx, bh + 4, bz + dz, pal.roof, false);
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) set(bx + dx, bh + 5, bz + dz, pal.roof, false);
  set(bx - 1, bh + 1, bz - 1, CANDLE, false); // 室内蜡烛
  set(bx + 1, bh + 1, bz - 1, CHEST, false);  // 宝箱
  set(bx, bh + 1, bz - 1, BOOKSHELF, false);  // 书架
}
function stampFarm(set: BlockSetter, bx: number, fh: number, bz: number): void {
  // D117 官方 Village 农田多样化：按农田锚点哈希选主作物（小麦 50% / 胡萝卜 25% / 马铃薯 25%）
  const fh2 = Math.abs(((bx * 73856093) ^ (bz * 19349663)) | 0) % 100;
  const crop = fh2 < 50 ? WHEAT : fh2 < 75 ? CARROT_S7 : POTATO_S7;
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    const edge = Math.abs(dx) === 2 || Math.abs(dz) === 2;
    set(bx + dx, fh, bz + dz, edge ? COBBLE : DIRT, false);
    for (let dy = 1; dy <= 3; dy++) set(bx + dx, fh + dy, bz + dz, AIR, false);
    if (!edge) {
      if (dx === 0) set(bx + dx, fh, bz + dz, WATER, false);
      else set(bx + dx, fh + 1, bz + dz, crop, true);
    }
  }
}
/* —— 铁匠铺小屋（官方 Plains Village Smithy 简化：圆石地基 + 木板墙/原木柱 5x5，
 *    室内熔炉 + 战利品宝箱。官方的熔岩坑与铁砧不作：熔岩有静态水流/蔓延风险，铁砧
 *    属交互方块不进世界生成盖章（边界）。宝箱战利品按坐标通用填充（chest.ts
 *    getChest 首次访问走 genLoot），无需按结构类型扩展。 —— */
function stampSmithy(set: BlockSetter, bx: number, bh: number, bz: number, pal: VillagePalette = VILLAGE_PALETTES.plains): void {
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    for (let dy = 1; dy <= 4; dy++) set(bx + dx, bh + dy, bz + dz, AIR, false); // 清空
    set(bx + dx, bh, bz + dz, pal.base, false);                                   // 地板
    for (let dy = 1; dy <= 2; dy++) set(bx + dx, bh - dy, bz + dz, pal.base, false); // 地基
  }
  for (let dy = 1; dy <= 3; dy++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    if (Math.abs(dx) !== 2 && Math.abs(dz) !== 2) continue;
    set(bx + dx, bh + dy, bz + dz, pal.wall, false);
  }
  for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) for (let dy = 1; dy <= 4; dy++) set(bx + dx, bh + dy, bz + dz, pal.post, false);
  set(bx, bh + 1, bz + 2, AIR, false); set(bx, bh + 2, bz + 2, AIR, false); // 门（南侧）
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) set(bx + dx, bh + 4, bz + dz, pal.roof, false); // 平顶
  set(bx - 1, bh + 1, bz - 1, FURNACE, false); // 熔炉
  set(bx + 1, bh + 1, bz - 1, CHEST, false);   // 战利品宝箱
}
function stampVillage(data: Uint16Array, cx: number, cz: number, v: VillageCenter): void {
  // 太远则跳过（建筑/农田最大半径约 20）
  if (v.x < cx * 16 - 24 || v.x > cx * 16 + 40 || v.z < cz * 16 - 24 || v.z > cz * 16 + 40) return;
  const set: BlockSetter = (wx, wy, wz, t, onlyAir) => {
    if (((wx >> 4) !== cx) || ((wz >> 4) !== cz) || wy < 0 || wy >= H) return;
    const i = bidx(wx & 15, wy, wz & 15);
    if (onlyAir && data[i] !== AIR) return;
    data[i] = t;
  };
  const wh = v.h;
  const pal = VILLAGE_PALETTE_LIST[v.variant] ?? VILLAGE_PALETTES.plains;
  // 中央水井
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    set(v.x + dx, wh, v.z + dz, pal.base, false);
    set(v.x + dx, wh - 1, v.z + dz, pal.base, false);
  }
  set(v.x, wh, v.z, WATER, false); set(v.x, wh - 1, v.z, WATER, false);
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    set(v.x + dx, wh + 1, v.z + dz, pal.post, true);
    set(v.x + dx, wh + 2, v.z + dz, pal.post, true);
  }
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) set(v.x + dx, wh + 3, v.z + dz, pal.roof, true);
  // 村庄路灯（木柱 + 荧石）
  for (const [lx, lz] of [[-6, 0], [6, 0], [0, -6], [0, 6]]) {
    for (let dy = 1; dy <= 3; dy++) set(v.x + lx, wh + dy, v.z + lz, LOG, true);
    set(v.x + lx, wh + 4, v.z + lz, GLOWSTONE, true);
  }
  // 建筑
  for (let i = 0; i < v.n; i++) {
    const a = hash2(v.x + i * 31, v.z + i * 17, SEED ^ 0x1234) * Math.PI * 2;
    const dist = 9 + hash2(v.x + i, v.z - i, SEED ^ 0x5678) * 7;
    const bx = Math.round(v.x + Math.cos(a) * dist), bz = Math.round(v.z + Math.sin(a) * dist);
    const bh = heightAt(bx, bz);
    if (bh <= SEA + 1) continue;
    stampHouse(set, bx, bh, bz, pal);
  }
  // 农田
  const fx = v.x + Math.round(Math.cos(1.1) * 13), fz = v.z + Math.round(Math.sin(1.1) * 13);
  stampFarm(set, fx, heightAt(fx, fz), fz);
  // 现代瞭望塔（螺旋台阶 + 玻璃围栏 + 荧石信标）
  const twx = v.x + Math.round(Math.cos(2.6) * 10), twz = v.z + Math.round(Math.sin(2.6) * 10);
  const twb = heightAt(twx, twz);
  const towerH = 9;
  for (let dy = 0; dy <= towerH; dy++) for (let dx = 0; dx <= 1; dx++) for (let dz = 0; dz <= 1; dz++) set(twx + dx, twb + dy, twz + dz, pal.base, false);
  for (let k = 1; k <= towerH; k++) {
    const a = k * 0.9;
    set(twx + Math.round(Math.cos(a) * 2.6), twb + k, twz + Math.round(Math.sin(a) * 2.6), pal.base, false);
  }
  for (let dx = -1; dx <= 2; dx++) for (let dz = -1; dz <= 2; dz++) {
    set(twx + dx, twb + towerH + 1, twz + dz, pal.roof, false);
    const edge = dx === -1 || dx === 2 || dz === -1 || dz === 2;
    const corner = (dx === -1 || dx === 2) && (dz === -1 || dz === 2);
    if (edge) set(twx + dx, twb + towerH + 2, twz + dz, corner ? GLOWSTONE : pal.window, false);
  }
  // 铁匠铺（官方村庄固定组成；放在房屋/农田/瞭望塔之后盖章——与既有建筑重叠时小屋后到先赢，
  // 且不会被房屋的清场 AIR 打穿）
  const sm = villageSmithyCenter(v);
  if (sm) stampSmithy(set, sm.x, sm.h, sm.z, pal);
}
/* —— 文明遗迹：荒废遗迹（老）/ 天空之城（未来，含天梯）/ 地下遗迹 —— */
export function ruinCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 3 + 1, rz * 3 + 2, SEED ^ 0x9e01);
  if (r > 0.65) return null;
  const x = rx * 72 + 10 + ((r * 7907) | 0) % 52;
  const z = rz * 72 + 10 + ((r * 6151) | 0) % 52;
  const h = heightAt(x, z);
  if (h <= SEA + 2) return null;
  return { x, z, h };
}
export function skyCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 5 + 3, rz * 5 + 4, SEED ^ 0x7ace);
  if (r > 0.08) return null;
  const x = rx * 160 + 24 + ((r * 5381) | 0) % 112;
  const z = rz * 160 + 24 + ((r * 3313) | 0) % 112;
  const gy = heightAt(x, z);
  if (gy <= SEA + 1) return null;
  return { x, z, gy, iy: Math.min(H - 10, 300 + ((r * 1200) | 0) % 150) }; // 天空之城：300-450 格高空
}
export function dungeonCenter(rx: number, rz: number): StructureCenter | null {
  const r = hash2(rx * 7 + 5, rz * 7 + 6, SEED ^ 0xd06e);
  if (r > 0.72) return null;
  const x = rx * 64 + 8 + ((r * 4271) | 0) % 48;
  const z = rz * 64 + 8 + ((r * 2971) | 0) % 48;
  if (heightAt(x, z) <= SEA + 3) return null;
  return { x, z, y: 10 + ((r * 991) | 0) % 7 };
}
export function makeSet(data: Uint16Array, cx: number, cz: number): BlockSetter {
  return (wx, wy, wz, t, onlyAir) => {
    if (((wx >> 4) !== cx) || ((wz >> 4) !== cz) || wy < 0 || wy >= H) return;
    const i = bidx(wx & 15, wy, wz & 15);
    if (onlyAir && data[i] !== AIR) return;
    data[i] = t;
  };
}
function stampRuins(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  // 断壁残垣 17x17（高度随机 = 风化残破）
  for (let dx = -8; dx <= 8; dx++) for (let dz = -8; dz <= 8; dz++) {
    if (Math.abs(dx) !== 8 && Math.abs(dz) !== 8) continue;
    const wallH = (hash2(s.x + dx, s.z + dz, SEED ^ 0x71) * 10) | 0;
    for (let dy = 1; dy <= wallH; dy++) {
      const t = hash2(s.x + dx * 7, s.z + dz * 3 + dy, SEED ^ 0x72) < 0.3 ? MOSS_COBBLE : STONE_BRICKS;
      set(s.x + dx, s.h + dy, s.z + dz, t, true);
    }
  }
  // 八柱残环
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * 5), pz = s.z + Math.round(Math.sin(a) * 5);
    const ph = 5 + ((hash2(px, pz, SEED ^ 0x76) * 6) | 0);
    for (let dy = 1; dy <= ph; dy++) set(px, s.h + dy, pz, STONE_BRICKS, true);
  }
  // 中央祭坛 + 宝箱（60%）
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) set(s.x + dx, s.h + 1, s.z + dz, STONE_BRICKS, false);
  if (hash2(s.x, s.z, SEED ^ 0x74) < 0.6) set(s.x, s.h + 2, s.z, CHEST, false);
}
function stampSky(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const iy = s.iy;
  // 八角平台：削去方形四角，远看有明确轮廓而不是一张悬空方片。
  for (let dx = -32; dx <= 32; dx++) for (let dz = -32; dz <= 32; dz++) {
    if (Math.abs(dx) + Math.abs(dz) > 52) continue;
    set(s.x + dx, iy, s.z + dz, QUARTZ, false);
  }
  for (let dy = 1; dy <= 4; dy++) for (let dx = -32; dx <= 32; dx++) for (let dz = -32; dz <= 32; dz++) set(s.x + dx, iy + dy, s.z + dz, AIR, false);
  for (let dx = -32; dx <= 32; dx++) for (let dz = -32; dz <= 32; dz++) {
    if (Math.abs(dx) + Math.abs(dz) > 52) continue;
    const edge = Math.abs(dx) === 32 || Math.abs(dz) === 32 || Math.abs(dx) + Math.abs(dz) >= 51;
    if (!edge) continue;
    set(s.x + dx, iy + 1, s.z + dz, QUARTZ, true);
  }
  for (const [dx, dz] of [[-32, -32], [32, -32], [-32, 32], [32, 32]]) set(s.x + dx, iy + 2, s.z + dz, GLOWSTONE, true);
  // 中央小屋 7x7
  for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
    if (Math.abs(dx) !== 3 && Math.abs(dz) !== 3) continue;
    for (let dy = 1; dy <= 2; dy++) set(s.x + dx, iy + dy, s.z + dz, QUARTZ, true);
  }
  set(s.x, iy + 1, s.z + 3, AIR, true); set(s.x, iy + 2, s.z + 3, AIR, true);
  set(s.x - 3, iy + 2, s.z, GLASS, true); set(s.x + 3, iy + 2, s.z, GLASS, true); set(s.x, iy + 2, s.z - 3, GLASS, true);
  for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) set(s.x + dx, iy + 3, s.z + dz, QUARTZ, true);
  set(s.x - 1, iy + 1, s.z - 1, CANDLE, true);
  set(s.x + 1, iy + 1, s.z + 1, CHEST, true); // 小屋宝箱
  // 天梯：5×5 分段塔芯 + 螺旋石砖台阶。粗基座、收分和灯带替代针状单柱。
  for (let dy = s.gy + 1; dy < iy; dy++) {
    const rr = dy < s.gy + 18 ? 3 : dy < iy - 24 ? 2 : 1;
    for (let dx = -rr; dx <= rr; dx++) for (let dz = -rr; dz <= rr; dz++) {
      if (rr > 1 && Math.abs(dx) < rr && Math.abs(dz) < rr) continue;
      set(s.x + dx, dy, s.z + dz, (dy - s.gy) % 40 === 0 ? GLOWSTONE : QUARTZ, false);
    }
  }
  const steps = iy - s.gy - 1;
  for (let k = 1; k <= steps; k++) {
    const a = k * 0.85;
    set(s.x + Math.round(Math.cos(a) * 2.6), s.gy + k, s.z + Math.round(Math.sin(a) * 2.6), STONE_BRICKS, false);
  }
  // 岛缘飞瀑：一道水幕自岛底直落地面（塔底荧石照明）
  const wfx = s.x + 24, wfz = s.z + 12;
  for (let dy = s.gy + 1; dy < iy; dy++) set(wfx, dy, wfz, WATER, false);
  set(wfx, s.gy, wfz, GLOWSTONE, false);
}
function stampDungeon(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const y0 = s.y;
  for (let dx = -6; dx <= 6; dx++) for (let dz = -6; dz <= 6; dz++) for (let dy = 0; dy <= 6; dy++) {
    const shell = Math.abs(dx) === 6 || Math.abs(dz) === 6 || dy === 0 || dy === 6;
    const t = shell ? (hash2(s.x + dx * 5, s.z + dz * 3 + dy, SEED ^ 0xd1) < 0.35 ? MOSS_COBBLE : COBBLE) : AIR;
    set(s.x + dx, y0 + dy, s.z + dz, t, false);
  }
  set(s.x - 4, y0 + 6, s.z - 4, GLOWSTONE, false);
  set(s.x + 4, y0 + 6, s.z + 4, GLOWSTONE, false);
  set(s.x - 4, y0 + 1, s.z + 4, CHEST, true);
  set(s.x + 4, y0 + 1, s.z - 4, CHEST, true);
  set(s.x, y0 + 1, s.z, CANDLE, true);
  // R7-D D211 官方 Dungeon：蛛网点缀（四角 + 随机墙面，官方地牢蜘蛛网风味）
  set(s.x - 5, y0 + 1, s.z - 5, COBWEB, true);
  set(s.x + 5, y0 + 1, s.z + 5, COBWEB, true);
  set(s.x - 5, y0 + 1, s.z + 5, COBWEB, true);
  set(s.x + 5, y0 + 1, s.z - 5, COBWEB, true);
  for (let k = 0; k < 6; k++) {
    const wx = s.x - 5 + ((hash2(s.x + k * 7, s.z - k * 3, SEED ^ 0xd2) * 11) | 0);
    const wz = s.z - 5 + ((hash2(s.x - k * 5, s.z + k * 11, SEED ^ 0xd3) * 11) | 0);
    set(wx, y0 + 1 + ((hash2(wx, wz, SEED ^ 0xd4) * 3) | 0), wz, COBWEB, true);
  }
}
/* —— 废弃矿井（R9-B，官方 Mineshaft）：地下两条正交走廊，木支撑拱 + 蛛网 + 火把 + 尽头宝箱 —— */
export function mineshaftCenter(rx: number, rz: number): StructureCenter | null {
  const r = hash2(rx * 17 + 3, rz * 17 + 5, SEED ^ 0x6d1e);
  if (r > 0.45) return null;
  const x = rx * 96 + 12 + ((r * 4211) | 0) % 72;
  const z = rz * 96 + 12 + ((hash2(x, rz, SEED ^ 0x6d20) * 4409) | 0) % 72;
  const y = 14 + ((hash2(x, z, SEED ^ 0x6d1f) * 10) | 0); // 地下 14–23 层（石层内，与红石矿同带）
  return { x, z, y };
}
function stampMineshaft(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const y0 = s.y;
  for (let d = -22; d <= 22; d++) {
    // 两条正交走廊（半长 22 × 宽 3 × 高 3），底板木板
    for (let w = -1; w <= 1; w++) {
      for (let dy = 0; dy <= 2; dy++) {
        set(s.x + d, y0 + dy, s.z + w, AIR, false);
        set(s.x + w, y0 + dy, s.z + d, AIR, false);
      }
      set(s.x + d, y0 - 1, s.z + w, PLANKS, false);
      set(s.x + w, y0 - 1, s.z + d, PLANKS, false);
    }
    // 每 6 格一对原木支撑柱 + 顶部横梁；每 12 格一根火把
    if (d % 6 === 0) {
      for (const w of [-1, 1]) {
        set(s.x + d, y0, s.z + w, LOG, false);
        set(s.x + d, y0 + 1, s.z + w, LOG, false);
        set(s.x + w, y0, s.z + d, LOG, false);
        set(s.x + w, y0 + 1, s.z + d, LOG, false);
      }
      for (let w = -1; w <= 1; w++) {
        set(s.x + d, y0 + 2, s.z + w, PLANKS, false);
        set(s.x + w, y0 + 2, s.z + d, PLANKS, false);
      }
      if (d % 12 === 0) {
        set(s.x + d, y0 + 2, s.z, TORCH, false); // 顶梁中央嵌火把（覆盖梁木）
        set(s.x, y0 + 2, s.z + d, TORCH, false);
      }
    }
  }
  // 蛛网点缀（官方 Mineshaft 风味：支撑角落与随机墙面）
  for (const [dx, dz] of [[-21, -1], [21, 1], [-1, -21], [1, 21], [-21, 21], [21, -21]] as const) {
    set(s.x + dx, y0, s.z + dz, COBWEB, true);
    set(s.x + dz, y0, s.z + dx, COBWEB, true);
  }
  // 走廊尽头宝箱 ×4 + 中心蜡烛（都在已镂空的走廊内）
  set(s.x - 20, y0, s.z, CHEST, true);
  set(s.x + 20, y0, s.z, CHEST, true);
  set(s.x, y0, s.z - 20, CHEST, true);
  set(s.x, y0, s.z + 20, CHEST, true);
  set(s.x, y0, s.z, CANDLE, true);
}
/* —— 女巫小屋（R10-C，官方 Witch Hut）：沼泽高架木板小屋 + 酿造台 + 宝箱；女巫定点栖息 —— */
export function witchHutCenter(rx: number, rz: number): StructureCenter | null {
  const r = hash2(rx * 23 + 5, rz * 23 + 9, SEED ^ 0x11ce);
  if (r > 0.4) return null;
  const x = rx * 128 + 12 + ((r * 5211) | 0) % 104;
  const z = rz * 128 + 12 + ((hash2(x, rz, SEED ^ 0x11cf) * 5211) | 0) % 104;
  if (biomeAt(x, z) !== 'swamp') return null; // 官方：只在沼泽
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h };
}
function stampWitchHut(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const y0 = s.h + 1; // 架高 1 格（官方沼泽小屋立于木桩上）
  // 四角木桩入地
  for (const [px, pz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]] as const) {
    for (let dy = -2; dy <= 0; dy++) set(s.x + px, y0 + dy, s.z + pz, LOG, false);
  }
  // 5×5 屋体：地板/屋顶木板、四壁带门洞与窗洞、内部酿造台 + 宝箱 + 蜡烛
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    set(s.x + dx, y0 - 1, s.z + dz, PLANKS, false); // 地板
    set(s.x + dx, y0 + 2, s.z + dz, PLANKS, false); // 屋顶
    for (let dy = 0; dy <= 1; dy++) {
      const wall = Math.abs(dx) === 2 || Math.abs(dz) === 2;
      if (!wall) { set(s.x + dx, y0 + dy, s.z + dz, AIR, false); continue; }
      const doorGap = dz === -2 && dx === 0 && dy === 0;                       // 南墙门洞（下）
      const window = (Math.abs(dx) === 2 && dz === 0 && dy === 0) || (Math.abs(dz) === 2 && dx === 0 && dy === 1); // 窗洞
      set(s.x + dx, y0 + dy, s.z + dz, doorGap || window ? AIR : PLANKS, false);
    }
  }
  set(s.x - 1, y0, s.z - 1, BREWING_STAND, true);
  set(s.x + 1, y0, s.z + 1, CHEST, true);
  set(s.x, y0 + 1, s.z, CANDLE, true);
}
/* —— 要塞（R11-A，官方 Stronghold）：地下石砖十字回廊 + 图书馆书架 + 牢房 + 宝箱 ——
 * 官方要塞通往末地（本项目无末地维度）——记为「地下迷宫遗迹」边界，/locate stronghold 可定位。 */
export function strongholdCenter(rx: number, rz: number): StructureCenter | null {
  const r = hash2(rx * 29 + 7, rz * 29 + 3, SEED ^ 0x57e7);
  if (r > 0.42) return null;
  const x = rx * 128 + 12 + ((r * 5171) | 0) % 104;
  const z = rz * 128 + 12 + ((hash2(x, rz, SEED ^ 0x57e9) * 5171) | 0) % 104;
  const y = 16 + ((hash2(x, z, SEED ^ 0x57eb) * 14) | 0); // 地下 16–29 层
  return { x, z, y };
}
function stampStronghold(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const y0 = s.y;
  const stoneBrick = (x: number, y: number, z: number) => set(x, y, z, STONE_BRICKS, false);
  for (let d = -20; d <= 20; d++) {
    for (let w = -1; w <= 1; w++) {
      for (let dy = 0; dy <= 2; dy++) {
        set(s.x + d, y0 + dy, s.z + w, AIR, false);
        set(s.x + w, y0 + dy, s.z + d, AIR, false);
      }
      // 石砖包边（走廊外壳）
      stoneBrick(s.x + d, y0 - 1, s.z + w); stoneBrick(s.x + w, y0 - 1, s.z + d);
      stoneBrick(s.x + d, y0 + 3, s.z + w); stoneBrick(s.x + w, y0 + 3, s.z + d);
    }
    stoneBrick(s.x + d, y0, s.z - 2); stoneBrick(s.x + d, y0 + 1, s.z - 2); stoneBrick(s.x + d, y0 + 2, s.z - 2);
    stoneBrick(s.x + d, y0, s.z + 2); stoneBrick(s.x + d, y0 + 1, s.z + 2); stoneBrick(s.x + d, y0 + 2, s.z + 2);
    stoneBrick(s.x - 2, y0, s.z + d); stoneBrick(s.x - 2, y0 + 1, s.z + d); stoneBrick(s.x - 2, y0 + 2, s.z + d);
    stoneBrick(s.x + 2, y0, s.z + d); stoneBrick(s.x + 2, y0 + 1, s.z + d); stoneBrick(s.x + 2, y0 + 2, s.z + d);
  }
  // 图书馆（东臂 +14）：书架墙 + 荧石灯
  for (let dy = 0; dy <= 2; dy++) for (let dz2 = -2; dz2 <= 2; dz2++) {
    set(s.x + 14, y0 + dy, s.z + dz2, dy === 2 ? AIR : BOOKSHELF, false);
    set(s.x + 15, y0 + dy, s.z + dz2, STONE_BRICKS, false);
  }
  set(s.x + 14, y0 + 2, s.z, GLOWSTONE, false);
  // 牢房（西臂 -14）：铁栏杆位（用铁块近似——边界）+ 蜡烛
  set(s.x - 14, y0, s.z, IRON_BLOCK, false);
  set(s.x - 14, y0 + 2, s.z, CANDLE, true);
  // 交点宝箱 + 中心荧石
  set(s.x, y0, s.z, GLOWSTONE, false);
  set(s.x + 6, y0, s.z, CHEST, true);
  set(s.x - 6, y0, s.z, CHEST, true);
  set(s.x, y0, s.z + 6, CHEST, true);
  set(s.x, y0, s.z - 6, CHEST, true);
}
/* —— 海底神殿（R10-A，官方 Ocean Monument）：深海三层金字塔，石英墙 + 石砖纹 + 荧石海晶灯 + 金块圣物 —— */
export function monumentCenter(rx: number, rz: number): StructureCenter | null {
  const r = hash2(rx * 19 + 11, rz * 19 + 13, SEED ^ 0x0cea);
  if (r > 0.45) return null;
  const x = rx * 160 + 24 + ((r * 6319) | 0) % 112;
  const z = rz * 160 + 24 + ((hash2(x, rz, SEED ^ 0x0ceb) * 6319) | 0) % 112;
  const h = heightAt(x, z);
  if (h > SEA - 6) return null; // 只在深海（海床至少低于海面 6 格）
  if (Math.abs(heightAt(x + 12, z) - h) > 4 || Math.abs(heightAt(x - 12, z) - h) > 4) return null;
  return { x, z, h };
}
function stampMonument(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const y0 = s.h;
  // 三层收分台基：21×21 → 13×13 → 7×7（每层高 4），墙石英/石砖相间、内部镂空
  const tier = (half: number, dy: number, mat: number) => {
    for (let dx = -half; dx <= half; dx++) for (let dz = -half; dz <= half; dz++) {
      for (let dy2 = 0; dy2 <= 3; dy2++) {
        const edge = Math.abs(dx) === half || Math.abs(dz) === half;
        const t = edge ? ((dx + dz + dy2) % 5 === 0 ? STONE_BRICKS : mat) : AIR;
        set(s.x + dx, y0 + dy + dy2, s.z + dz, t, false);
      }
      set(s.x + dx, y0 + dy - 1, s.z + dz, STONE, false); // 每层底板
    }
  };
  tier(10, 0, QUARTZ);
  tier(6, 4, QUARTZ);
  tier(3, 8, QUARTZ);
  // 四角立柱 + 顶层荧光海晶灯（近似海晶灯：荧石）
  for (const [px, pz] of [[-10, -10], [10, -10], [-10, 10], [10, 10]] as const) {
    for (let dy = 0; dy <= 7; dy++) set(s.x + px, y0 + dy, s.z + pz, STONE_BRICKS, false);
    set(s.x + px, y0 + 8, s.z + pz, GLOWSTONE, false);
  }
  // 内部圣物室（一层中心）：金块祭坛 + 双宝箱 + 荧石照明
  set(s.x, y0, s.z, GOLD_BLOCK, false);
  set(s.x - 3, y0, s.z - 3, CHEST, true);
  set(s.x + 3, y0, s.z + 3, CHEST, true);
  set(s.x, y0 + 3, s.z, GLOWSTONE, false);
  set(s.x - 3, y0 + 3, s.z + 3, GLOWSTONE, false);
  set(s.x + 3, y0 + 3, s.z - 3, GLOWSTONE, false);
}
/* —— 废弃传送门（R12-B，官方 Ruined Portal）：风化的黑曜石残框 + 金块 + 蛛网 + 宝箱 ——
 * 本项目无下界维度——传送门只作遗迹装饰（边界），完整框架也不激活。 */
export function ruinedPortalCenter(rx: number, rz: number): StructureCenter | null {
  const r = hash2(rx * 31 + 9, rz * 31 + 5, SEED ^ 0x70a1);
  if (r > 0.45) return null;
  const x = rx * 128 + 12 + ((r * 5527) | 0) % 104;
  const z = rz * 128 + 12 + ((hash2(x, rz, SEED ^ 0x70a3) * 5527) | 0) % 104;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h };
}
function stampRuinedPortal(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const y0 = s.h;
  // 残缺 4×5 黑曜石框（垂直面于 x 轴向）：按哈希保留 55-75% 的框格
  for (let dx = -2; dx <= 2; dx++) {
    for (let dy = 0; dy <= 4; dy++) {
      const frame = Math.abs(dx) === 2 || dy === 0 || dy === 4;
      if (!frame) continue;
      const keep = hash2(s.x + dx, s.z + dy, SEED ^ 0x70a5) < (dy === 0 ? 0.85 : 0.6); // 底梁更完整
      set(s.x + dx, y0 + dy + 1, s.z, keep ? OBSIDIAN : AIR, false);
    }
  }
  // 金块基座装饰 + 蜡烛 + 宝箱 + 蛛网
  set(s.x - 2, y0, s.z - 1, GOLD_BLOCK, false);
  set(s.x + 2, y0, s.z - 1, GOLD_BLOCK, false);
  set(s.x, y0 + 1, s.z, CANDLE, true);
  set(s.x + 1, y0 + 1, s.z + 1, CHEST, true); // 放在地表上方一格（onlyAir 才能落位）
  set(s.x - 1, y0 + 1, s.z - 1, COBWEB, true);
  set(s.x + 2, y0 + 1, s.z + 2, COBWEB, true);
}
/* —— R83 下界要塞 / 堡垒遗迹 / 下界化石布局中心（纯函数；仅 NETHER_WORLD 会话产出）——
 * 与村庄族同构：cell 格距 + hash2 门控 + 平台地形检查，跨区块无缝（规则只依赖世界坐标）。
 * 结构主体由 extworldgen 逐格盖章（主世界 parity 零影响）。 */
export function fortressCenter(rx: number, rz: number): StructureCenter | null {
  if (!NETHER_WORLD) return null;
  const r = hash2(rx * 37 + 13, rz * 37 + 19, SEED ^ 0x83f1);
  if (r > 0.34) return null;
  const x = rx * 160 + 20 + ((r * 7919) | 0) % 120;
  const z = rz * 160 + 20 + ((hash2(x, rz, SEED ^ 0x83f2) * 7919) | 0) % 120;
  const h = heightAt(x, z);
  if (h <= SEA - 2) return null; // 熔岩海不建（桥面会悬在岩浆上方但柱基不可见——项目口径跳过）
  for (const [dx, dz] of [[12, 0], [-12, 0], [0, 12], [0, -12]] as const) {
    if (Math.abs(heightAt(x + dx, z + dz) - h) > 8) return null;
  }
  return { x, z, h };
}
export function bastionCenter(rx: number, rz: number): StructureCenter | null {
  if (!NETHER_WORLD) return null;
  const r = hash2(rx * 41 + 7, rz * 41 + 23, SEED ^ 0x83b1);
  if (r > 0.30) return null;
  const x = rx * 192 + 24 + ((r * 8191) | 0) % 144;
  const z = rz * 192 + 24 + ((hash2(x, rz, SEED ^ 0x83b2) * 8191) | 0) % 144;
  const h = heightAt(x, z);
  if (h <= SEA + 2) return null; // 堡垒遗迹建在较平坦的岩台
  for (const [dx, dz] of [[10, 0], [-10, 0], [0, 10], [0, -10]] as const) {
    if (Math.abs(heightAt(x + dx, z + dz) - h) > 6) return null;
  }
  return { x, z, h };
}
/** 下界化石：埋在灵魂沙谷/荒地地下 4-8 格的骨块肋架（官方 Nether Fossil 的项目近似）。 */
export interface NetherFossilSite extends StructureCenter { rot: number }
export function netherFossilSite(rx: number, rz: number): NetherFossilSite | null {
  if (!NETHER_WORLD) return null;
  const r = hash2(rx * 53 + 29, rz * 53 + 31, SEED ^ 0x83f5);
  if (r > 0.30) return null;
  const x = rx * 96 + 12 + ((r * 5527) | 0) % 72;
  const z = rz * 96 + 12 + ((hash2(x, rz, SEED ^ 0x83f6) * 5527) | 0) % 72;
  const bio = netherBiomeAt(x, z);
  if (bio !== 'soul_sand_valley' && bio !== 'nether_wasteland') return null;
  const h = heightAt(x, z);
  if (h <= SEA || h < 12) return null;
  const rot = hash2(x, z, SEED ^ 0x83f7) < 0.5 ? 0 : 1;
  return { x, z, h, rot };
}
/* —— 金字塔（宏伟古代建筑，内藏隐藏宝室）—— */
export function pyramidCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 11 + 7, rz * 11 + 8, SEED ^ 0x9a9d);
  if (r > 0.6) return null;
  const x = rx * 144 + 16 + ((r * 8191) | 0) % 112;
  const z = rz * 144 + 16 + ((r * 4409) | 0) % 112;
  const h = heightAt(x, z);
  if (h <= SEA + 2) return null;
  if (Math.abs(heightAt(x + 29, z) - h) > 6 || Math.abs(heightAt(x - 29, z) - h) > 6) return null;
  return { x, z, h };
}
function stampPyramid(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  // 逐区块裁剪（输出不变）：清场 59×59×30 与逐层 29 层若全量遍历，每个候选区块都要
  // 数万次 no-op set；裁到本区块范围后巨型结构不再与区块数相乘。
  const x0 = cx * 16, x1 = x0 + 15, z0 = cz * 16, z1 = z0 + 15;
  {
    const xa = Math.max(x0, s.x - 29), xb = Math.min(x1, s.x + 29);
    const za = Math.max(z0, s.z - 29), zb = Math.min(z1, s.z + 29);
    for (let wx = xa; wx <= xb; wx++) for (let wz = za; wz <= zb; wz++) for (let dy = 1; dy <= 30; dy++) set(wx, s.h + dy, wz, AIR, false);
  }
  for (let li = 0; li < 29; li++) {
    const r2 = 29 - li, y = s.h + li + 1, t = (li % 3 === 2) ? STONE_BRICKS : SANDSTONE;
    const xa = Math.max(x0, s.x - r2), xb = Math.min(x1, s.x + r2);
    const za = Math.max(z0, s.z - r2), zb = Math.min(z1, s.z + r2);
    for (let wx = xa; wx <= xb; wx++) for (let wz = za; wz <= zb; wz++) {
      const dx = wx - s.x, dz = wz - s.z;
      if (Math.abs(dx) === r2 && Math.abs(dz) === r2) continue;
      set(wx, y, wz, t, false);
    }
  }
  // 隐藏宝室（地基下方）
  for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
    set(s.x + dx, s.h - 1, s.z + dz, AIR, false);
    set(s.x + dx, s.h - 2, s.z + dz, AIR, false);
    set(s.x + dx, s.h - 3, s.z + dz, COBBLE, false);
  }
  set(s.x, s.h - 2, s.z, GLOWSTONE, false);
  set(s.x - 3, s.h - 1, s.z + 3, CHEST, false);
  set(s.x + 3, s.h - 1, s.z - 3, CHEST, false);
  // 鎏金塔尖 + 正面荧石圣眼（夜间远远可见）
  for (let dy = 0; dy < 5; dy++) set(s.x, s.h + 30 + dy, s.z, GOLD_BLOCK, false);
  set(s.x - 6, s.h + 21, s.z - 9, GLOWSTONE, false);
  set(s.x + 6, s.h + 21, s.z - 9, GLOWSTONE, false);
  set(s.x, s.h - 1, s.z, CANDLE, false);
}
/* —— 巨石阵（神秘石环 + 中央烛台）—— */
export function circleCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 13 + 9, rz * 13 + 10, SEED ^ 0x51c5);
  if (r > 0.65) return null;
  const x = rx * 96 + 12 + ((r * 6271) | 0) % 72;
  const z = rz * 96 + 12 + ((r * 1471) | 0) % 72;
  const h = heightAt(x, z);
  if (h <= SEA + 3) return null;
  return { x, z, h };
}
function stampCircle(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * 14), pz = s.z + Math.round(Math.sin(a) * 14);
    const ph = 6 + ((hash2(px, pz, SEED ^ 0x77) * 6) | 0);
    for (let dy = 1; dy <= ph; dy++) set(px, s.h + dy, pz, dy === ph ? QUARTZ : STONE_BRICKS, true);
  }
  set(s.x, s.h + 1, s.z, STONE_BRICKS, false);
  set(s.x, s.h + 2, s.z, CANDLE, true);
  set(s.x + 2, s.h + 1, s.z + 2, CHEST, true); // 祭坛旁宝箱
  {
    // R43 晶簇点缀：祭坛周地面水晶簇
    const PS = STYLES.prismatic;
    const cctx: StyleCtx = { set, capY: (y) => Math.min(H - 2, y), rng: () => hash2(s.x * 57 + 1, s.z * 59 - 1, SEED ^ 0xa08) };
    crystalSpikes(cctx, s.x + 8, s.h + 1, s.z + 8, 3, 5, AMETHYST_BLOCK, GLOWSTONE, cctx.rng);
    crystalSpikes(cctx, s.x - 8, s.h + 1, s.z - 8, 3, 5, AMETHYST_BLOCK, GLOWSTONE, cctx.rng);
  }
}
/* —— 巫师塔（14 格高塔 + 顶层玻璃房间 + 荧石信标 + 螺旋台阶）—— */
export function wizardCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 17 + 11, rz * 17 + 12, SEED ^ 0x61a5);
  if (r > 0.55) return null;
  const x = rx * 128 + 16 + ((r * 9113) | 0) % 96;
  const z = rz * 128 + 16 + ((r * 3571) | 0) % 96;
  const h = heightAt(x, z);
  if (h <= SEA + 2) return null;
  return { x, z, h };
}
function stampWizard(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const th = 50;
  for (let dy = 1; dy <= th; dy++) for (let dx = 0; dx <= 2; dx++) for (let dz = 0; dz <= 2; dz++) {
    set(s.x + dx, s.h + dy, s.z + dz, dy % 4 === 0 ? STONE_BRICKS : COBBLE, false);
  }
  // 顶层房间 9x9
  for (let dx = -3; dx <= 5; dx++) for (let dz = -3; dz <= 5; dz++) for (let dy = th + 1; dy <= th + 3; dy++) set(s.x + dx, s.h + dy, s.z + dz, AIR, false);
  for (let dx = -4; dx <= 6; dx++) for (let dz = -4; dz <= 6; dz++) {
    const edge = dx === -4 || dx === 6 || dz === -4 || dz === 6;
    if (!edge) continue;
    const corner = (dx === -4 || dx === 6) && (dz === -4 || dz === 6);
    for (let dy = th + 1; dy <= th + 3; dy++) set(s.x + dx, s.h + dy, s.z + dz, corner ? LOG : STONE_BRICKS, false);
  }
  set(s.x + 1, s.h + th + 1, s.z + 4, AIR, false); set(s.x + 1, s.h + th + 2, s.z + 4, AIR, false); // 门
  set(s.x - 4, s.h + th + 2, s.z + 1, GLASS, false); set(s.x + 6, s.h + th + 2, s.z + 1, GLASS, false);
  for (let dx = -4; dx <= 6; dx++) for (let dz = -4; dz <= 6; dz++) set(s.x + dx, s.h + th + 4, s.z + dz, PLANKS, false);
  for (const [dx, dz] of [[-4, -4], [6, -4], [-4, 6], [6, 6]]) set(s.x + dx, s.h + th + 4, s.z + dz, GLOWSTONE, false);
  set(s.x + 2, s.h + th + 1, s.z + 1, CANDLE, false);
  set(s.x + 3, s.h + th + 1, s.z, CHEST, false);   // 塔顶宝箱
  set(s.x + 1, s.h + 1, s.z + 3, CHEST, false);    // 塔底宝箱
  set(s.x + 1, s.h + 2, s.z + 3, CANDLE, false);
  // 外部螺旋台阶（可跳攀至顶层）
  const steps = th + 4;
  for (let k = 1; k <= steps; k++) {
    const a = k * 0.85;
    set(s.x + 1 + Math.round(Math.cos(a) * 3.6), s.h + k, s.z + 1 + Math.round(Math.sin(a) * 3.6), STONE_BRICKS, false);
  }
  {
    // R43 圣辉装饰：塔顶悬浮辉石碎屑环
    const HS = STYLES.hallowed;
    const wctx: StyleCtx = { set, capY: (y) => Math.min(H - 2, y), rng: () => hash2(s.x * 61 + 5, s.z * 67 + 3, SEED ^ 0xa09) };
    floatShards(wctx, s.x, s.h + th + 8, s.z, 14, 8, QUARTZ, HS.lamp, wctx.rng);
  }
}
/* —— 沙漠神殿（D42；官方 Desert Pyramid 简化：砂岩半埋殿体 + 宝箱 + 下方 TNT 陷阱；
 *    自然世界（非奇观）生成。踩中宝箱下压力板语义简化为：挖开宝箱层即暴露 TNT。 —— */
export function desertTempleCenter(rx: number, rz: number): StructureCenter | null {
  if (FANTASY_WORLD) return null;
  const r = hash2(rx * 17 + 11, rz * 17 + 12, SEED ^ 0xde57);
  if (r > 0.75) return null;
  const x = rx * 128 + 12 + ((r * 6151) | 0) % 100;
  const z = rz * 128 + 12 + ((r * 3571) | 0) % 100;
  const h = heightAt(x, z);
  if (h <= SEA + 2) return null;
  if (Math.abs(heightAt(x + 11, z) - h) > 4 || Math.abs(heightAt(x - 11, z) - h) > 4) return null; // 地面平整度
  if (biomeAt(x, z) !== 'plains') return null;
  return { x, z, h };
}
function stampDesertTemple(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  // 清场 + 半埋金字塔殿体（底 21x21，五层收分）
  for (let dx = -10; dx <= 10; dx++) for (let dz = -10; dz <= 10; dz++) for (let dy = 1; dy <= 8; dy++) set(s.x + dx, s.h + dy, s.z + dz, AIR, false);
  for (let li = 0; li < 6; li++) {
    const r2 = 10 - li * 2, y = s.h + li + 1;
    for (let dx = -r2; dx <= r2; dx++) for (let dz = -r2; dz <= r2; dz++) {
      if (li < 5 || Math.abs(dx) === r2 || Math.abs(dz) === r2) set(s.x + dx, y, s.z + dz, li === 0 ? SANDSTONE : li % 2 === 0 ? SANDSTONE : STONE_BRICKS, false);
    }
  }
  // 内殿（空气腔 + 宝箱 + 橙羊毛标识）
  for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) for (let dy = 1; dy <= 3; dy++) set(s.x + dx, s.h + dy, s.z + dz, AIR, false);
  set(s.x, s.h + 1, s.z, CHEST, false);
  set(s.x - 2, s.h + 1, s.z + 2, WOOL_ORANGE, false);
  set(s.x + 2, s.h + 1, s.z - 2, WOOL_ORANGE, false);
  // TNT 陷阱（官方：宝箱下 9 格 TNT；挖到宝箱层即暴露）
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) set(s.x + dx, s.h - 1, s.z + dz, TNT, false);
  set(s.x, s.h - 2, s.z, STONE_BRICKS, false);
}
/* —— 丛林神庙（官方 Jungle Temple 简化：苔石+圆石三层收分小庙 13x13；
 *    自然世界（非奇观）生成于丛林群系，与沙漠神殿同界。官方庙内有拉杆谜题与
 *    绊线+发射器箭矢陷阱，本项目无发射器方块 → 不做陷阱（边界），仅保留
 *    战利品宝箱与蜡烛照明。 —— */
export function jungleTempleCenter(rx: number, rz: number): StructureCenter | null {
  if (FANTASY_WORLD) return null; // 自然世界限定（与沙漠神殿同界，奇观世界不重复出自然遗迹）
  const r = hash2(rx * 61 + 29, rz * 61 + 31, SEED ^ 0x7e17); // 素数 61/31 与盐 0x7e17 均为结构表独占，不与既有结构冲突
  if (r > 0.75) return null;
  const x = rx * 128 + 14 + ((r * 3331) | 0) % 100;
  const z = rz * 128 + 14 + ((r * 2179) | 0) % 100;
  const h = heightAt(x, z);
  if (h <= SEA + 2) return null;
  // 地面平整度：13x13 殿体四向 ±11 高差 ≤4（官方庙基半嵌坡地，这里取平地近似）
  if (Math.abs(heightAt(x + 11, z) - h) > 4 || Math.abs(heightAt(x - 11, z) - h) > 4) return null;
  if (Math.abs(heightAt(x, z + 11) - h) > 4 || Math.abs(heightAt(x, z - 11) - h) > 4) return null;
  if (biomeAt(x, z) !== 'jungle') return null;
  return { x, z, h };
}
function stampJungleTemple(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const stone = (wx: number, wy: number, wz: number): number => hash2(wx * 3 + wy * 7, wz * 5, SEED ^ 0x7e18) < 0.45 ? MOSS_COBBLE : COBBLE; // 苔石风化混铺
  // 清场 + 地板 + 1 层地基（嵌入地表，吸收平整度余差）
  for (let dx = -6; dx <= 6; dx++) for (let dz = -6; dz <= 6; dz++) {
    for (let dy = 1; dy <= 7; dy++) set(s.x + dx, s.h + dy, s.z + dz, AIR, false);
    set(s.x + dx, s.h, s.z + dz, stone(s.x + dx, 0, s.z + dz), false);
    set(s.x + dx, s.h - 1, s.z + dz, stone(s.x + dx, -1, s.z + dz), false);
  }
  // 三层收分殿体：底层环 13x13（dy1-3）、中层环 9x9（dy4-5）、顶层 5x5（dy6 环 + dy7 实心顶）
  const ring = (r2: number, dy: number): void => {
    for (let dx = -r2; dx <= r2; dx++) for (let dz = -r2; dz <= r2; dz++) {
      if (Math.abs(dx) !== r2 && Math.abs(dz) !== r2) continue;
      set(s.x + dx, s.h + dy, s.z + dz, stone(s.x + dx, dy, s.z + dz), false);
    }
  };
  for (let dy = 1; dy <= 3; dy++) ring(6, dy);
  for (let dy = 4; dy <= 5; dy++) ring(4, dy);
  ring(2, 6);
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) set(s.x + dx, s.h + 7, s.z + dz, stone(s.x + dx, 7, s.z + dz), false);
  // 南面正门（门外即丛林树冠，进场自行开路——官方庙宇同样半掩于植被）
  set(s.x, s.h + 1, s.z + 6, AIR, false);
  set(s.x, s.h + 2, s.z + 6, AIR, false);
  // 内部：战利品宝箱 + 双蜡烛照明
  set(s.x, s.h + 1, s.z - 2, CHEST, false);
  set(s.x - 2, s.h + 1, s.z + 2, CANDLE, false);
  set(s.x + 2, s.h + 1, s.z + 2, CANDLE, false);
}

/* —— 雪屋（D80；官方 Igloo 简化：雪块圆顶 9x9 + 冰窗 + 红毯 + 战利品宝箱 + 蜡烛；
 *    自然世界（非奇观）生成于雪原群系。官方地下部分（石室/陷阱/酿造台）不做（边界）。 —— */
export function iglooCenter(rx: number, rz: number): StructureCenter | null {
  if (FANTASY_WORLD) return null;
  const r = hash2(rx * 97 + 13, rz * 97 + 17, SEED ^ 0x10c9); // 素数 97/13/17 与盐 0x10c9 为雪屋独占
  if (r > 0.7) return null;
  const x = rx * 128 + 16 + ((r * 4441) | 0) % 96;
  const z = rz * 128 + 16 + ((r * 3001) | 0) % 96;
  const h = heightAt(x, z);
  if (h <= SEA + 2) return null;
  // 平整度：9x9 圆顶四向 ±6 高差 ≤3（圆顶半嵌雪原，取平地近似）
  if (Math.abs(heightAt(x + 6, z) - h) > 3 || Math.abs(heightAt(x - 6, z) - h) > 3) return null;
  if (Math.abs(heightAt(x, z + 6) - h) > 3 || Math.abs(heightAt(x, z - 6) - h) > 3) return null;
  if (biomeAt(x, z) !== 'snow') return null;
  return { x, z, h };
}
function stampIgloo(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  // 清场
  for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) for (let dy = 1; dy <= 5; dy++) set(s.x + dx, s.h + dy, s.z + dz, AIR, false);
  // 半球壳：dy1/2 半径 4、dy3 半径 3、dy4 半径 2（外圈为壳，内腔空气）；顶帽 dy5 3x3
  const rings: Array<[number, number]> = [[4, 1], [4, 2], [3, 3], [2, 4]];
  for (const [rr, dy] of rings) {
    for (let dx = -rr; dx <= rr; dx++) for (let dz = -rr; dz <= rr; dz++) {
      const d = Math.hypot(dx, dz);
      if (d > rr || d <= rr - 1.2) continue; // 只画壳（厚度约 1.2 格）
      set(s.x + dx, s.h + dy, s.z + dz, SNOW, false);
    }
  }
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) set(s.x + dx, s.h + 5, s.z + dz, SNOW, false);
  // 南向门洞（dz +3..+4 两格高）与东西冰窗
  set(s.x, s.h + 1, s.z + 3, AIR, false); set(s.x, s.h + 2, s.z + 3, AIR, false);
  set(s.x, s.h + 1, s.z + 4, AIR, false); set(s.x, s.h + 2, s.z + 4, AIR, false);
  set(s.x + 4, s.h + 2, s.z, ICE, false); set(s.x - 4, s.h + 2, s.z, ICE, false);
  // 内部：红毯通道 + 战利品宝箱 + 蜡烛
  set(s.x, s.h + 1, s.z + 1, WOOL_RED, false); set(s.x, s.h + 1, s.z + 2, WOOL_RED, false);
  set(s.x, s.h + 1, s.z - 2, CHEST, false);
  set(s.x - 2, s.h + 1, s.z - 2, CANDLE, false);
  set(s.x + 2, s.h + 1, s.z - 2, CANDLE, false);
}

/* —— 掠夺者前哨站（D82；官方 Pillager Outpost 简化：5x5 圆石塔 + 原木角柱 + 悬挑顶台；
 *    自然世界生成于平原群系。官方深色橡木本项目无 → 原木替代（边界）；掠夺者由
 *    entities 按 outpostCenter 选址夜间生成（跨模块接口）。 —— */
export function outpostCenter(rx: number, rz: number): StructureCenter | null {
  if (FANTASY_WORLD) return null;
  const r = hash2(rx * 131 + 41, rz * 131 + 43, SEED ^ 0x0b57); // 素数 131/41/43 与盐 0x0b57 为前哨站独占
  if (r > 0.72) return null;
  const x = rx * 128 + 16 + ((r * 5299) | 0) % 96;
  const z = rz * 128 + 16 + ((r * 2729) | 0) % 96;
  const h = heightAt(x, z);
  if (h <= SEA + 2) return null;
  if (biomeAt(x, z) !== 'plains') return null;
  // 平整度：底座 ±6 高差 ≤3
  if (Math.abs(heightAt(x + 6, z) - h) > 3 || Math.abs(heightAt(x - 6, z) - h) > 3) return null;
  if (Math.abs(heightAt(x, z + 6) - h) > 3 || Math.abs(heightAt(x, z - 6) - h) > 3) return null;
  if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 220) return null; // 不落在出生点保护区（塔高 12，比巨物低但同样遮挡视线）
  return { x, z, h };
}
function stampOutpost(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  // 清场
  for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) for (let dy = 1; dy <= 12; dy++) set(s.x + dx, s.h + dy, s.z + dz, AIR, false);
  // 5x5 塔身（dy1..8）：四角原木柱、四壁圆石、内腔空气
  for (let dy = 1; dy <= 8; dy++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    const corner = Math.abs(dx) === 2 && Math.abs(dz) === 2;
    const wall = Math.abs(dx) === 2 || Math.abs(dz) === 2;
    set(s.x + dx, s.h + dy, s.z + dz, corner ? LOG : wall ? COBBLE : AIR, false);
  }
  // 南向门洞与内部跳攀踏板（每 3 层一块，可跳至顶）
  set(s.x, s.h + 1, s.z + 2, AIR, false); set(s.x, s.h + 2, s.z + 2, AIR, false);
  for (let dy = 3; dy <= 7; dy += 3) set(s.x + 1, s.h + dy, s.z, COBBLE, false);
  // 顶平台（dy9 悬挑 7x7 圆石）+ 四角原木柱（dy10）+ 顶棚（dy11 原木环）
  for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) set(s.x + dx, s.h + 9, s.z + dz, COBBLE, false);
  for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]] as const) {
    set(s.x + dx, s.h + 10, s.z + dz, LOG, false);
  }
  for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
    if (Math.abs(dx) !== 3 && Math.abs(dz) !== 3) continue;
    set(s.x + dx, s.h + 11, s.z + dz, LOG, false);
  }
  // 战利品：塔底与顶台各一箱
  set(s.x - 1, s.h + 1, s.z - 1, CHEST, false);
  set(s.x, s.h + 10, s.z, CHEST, false);
}

/* —— 海底废墟沉船（D84；官方 Shipwreck/Ocean Ruins 简化：木板龙骨 + 风化缺失肋骨 +
 *    断桅 + 战利品宝箱；浅海海底（水下 3–12 格）生成。完整船体/冷凝玄武岩不做（边界）。 —— */
export function wreckCenter(rx: number, rz: number): StructureCenter | null {
  if (FANTASY_WORLD) return null;
  const r = hash2(rx * 149 + 23, rz * 149 + 29, SEED ^ 0x3ea7); // 素数 149/23/29 与盐 0x3ea7 为沉船独占
  if (r > 0.5) return null;
  const x = rx * 96 + 12 + ((r * 3889) | 0) % 72;
  const z = rz * 96 + 12 + ((r * 2557) | 0) % 72;
  const h = heightAt(x, z);
  if (h > SEA - 3 || h < SEA - 12) return null; // 浅海海底：列顶距海面 3–12 格
  if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 220) return null;
  return { x, z, h };
}
function stampWreck(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const weathered = (wx: number, wy: number, wz: number): boolean => hash2(wx * 7 + wy * 13, wz * 11, SEED ^ 0x3ea8) < 0.42; // 42% 缺失 = 风化残破
  // 龙骨（dy0 中轴 9 格）+ 两侧肋骨（dy1，±2 偏移）+ 艏艉收分
  for (let dx = -4; dx <= 4; dx++) {
    if (!weathered(s.x + dx, 0, s.z)) set(s.x + dx, s.h, s.z, PLANKS, false);
    if (!weathered(s.x + dx, 1, s.z - 2)) set(s.x + dx, s.h + 1, s.z - 2, PLANKS, false);
    if (!weathered(s.x + dx, 1, s.z + 2)) set(s.x + dx, s.h + 1, s.z + 2, PLANKS, false);
  }
  set(s.x - 5, s.h + 1, s.z, PLANKS, false);
  set(s.x + 5, s.h + 1, s.z, PLANKS, false);
  // 断桅（1x3 原木）+ 战利品宝箱（船腹）
  for (let dy = 1; dy <= 3; dy++) if (!weathered(s.x, dy, s.z)) set(s.x, s.h + dy, s.z, LOG, false);
  set(s.x + 1, s.h + 1, s.z, CHEST, false);
}

/* ============================================================
   第16波：探索结构四类（废弃营地 / 海底废墟 / 古迹废墟 / 试炼密室）
   —— 全部自然世界限定（!FANTASY_WORLD）；奇观世界返回 null，parity 指纹零漂移。
============================================================ */

/* —— 废弃营地（Abandoned Camp）：小片空地 + 两顶羊毛帐篷 + 篝火 + 工作台/熔炉 + 宝箱 ——
 * 官方无同名结构，本项目按「探险队宿营地」口径新增（任务书条目「废弃营地」）。
 * 生成于平原/草甸/热带草原/针叶林/恶地/樱花树林/沙漠的平坦陆地；cell 112。 */
export function campCenter(rx: number, rz: number): StructureCenter | null {
  if (FANTASY_WORLD) return null;
  const r = hash2(rx * 157 + 61, rz * 157 + 67, SEED ^ 0xca6b);
  if (r > 0.5) return null;
  const x = rx * 112 + 14 + ((r * 5003) | 0) % 84;
  const z = rz * 112 + 14 + ((hash2(x, rz, SEED ^ 0xca6c) * 5003) | 0) % 84;
  const h = heightAt(x, z);
  if (h <= SEA + 2) return null;
  const bio = overworldBiomeAt(x, z);
  if (!(bio === 'plains' || bio === 'meadow' || bio === 'savanna' || bio === 'taiga'
    || bio === 'badlands' || bio === 'cherry_grove' || bio === 'desert')) return null;
  for (const [dx, dz] of [[5, 0], [-5, 0], [0, 5], [0, -5]] as const) {
    if (Math.abs(heightAt(x + dx, z + dz) - h) > 3) return null;
  }
  return { x, z, h };
}
function stampCamp(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const y = s.h;
  // 营地空地：粗泥土 + 散落沙砾
  for (let dx = -6; dx <= 6; dx++) for (let dz = -6; dz <= 6; dz++) {
    if (dx * dx + dz * dz > 40) continue;
    for (let dy = 1; dy <= 4; dy++) set(s.x + dx, y + dy, s.z + dz, AIR, false);
    const pad = hash2(s.x + dx * 3, s.z + dz * 5, SEED ^ 0xca6d);
    set(s.x + dx, y, s.z + dz, pad < 0.2 ? GRAVEL : COARSE_DIRT, false);
  }
  // 两顶帐篷（wool 顶 + 原木角柱 + 开口）
  for (let t = 0; t < 2; t++) {
    const ox = s.x + (t === 0 ? -3 : 3), oz = s.z + (t === 0 ? -2 : 3);
    const wool = t === 0 ? WOOL_RED : WOOL_WHITE;
    for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]] as const) {
      for (let dy = 1; dy <= 2; dy++) set(ox + dx, y + dy, oz + dz, LOG, false);
    }
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) set(ox + dx, y + 3, oz + dz, wool, false);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -2; dz <= 2; dz++) if (Math.abs(dx) === 1 || Math.abs(dz) === 2) set(ox + dx, y + 1, oz + dz, wool, false);
    set(ox, y + 1, oz + 2, AIR, false); // 帐篷开口
  }
  // 篝火：原木基座 + 火焰（火焰走数据区主通道，亮度 15）
  set(s.x, y, s.z, LOG, false);
  set(s.x + 1, y, s.z, LOG, false);
  set(s.x, y, s.z + 1, LOG, false);
  set(s.x, y + 1, s.z, FIRE_BLOCK, false);
  // 营地设施 + 战利品
  set(s.x - 1, y + 1, s.z, CRAFTING_TABLE, false);
  set(s.x + 1, y + 1, s.z + 1, FURNACE, false);
  set(s.x + 2, y + 1, s.z - 2, CHEST, false);
  set(s.x - 4, y + 1, s.z + 2, COBWEB, true);
  set(s.x + 4, y + 1, s.z - 3, COBWEB, true);
}

/* —— 海底废墟（Ocean Ruins）：水下断墙 + 海晶石砖/暗海晶石 + 可疑的沙 + 宝箱 ——
 * 官方 /w/Ocean_Ruins：海底砖石废墟群；本项目取单点 17×17 断壁近似，浅海/深海均可（海床低于海面 3-16 格）。 */
export function oceanRuinCenter(rx: number, rz: number): StructureCenter | null {
  if (FANTASY_WORLD) return null;
  const r = hash2(rx * 163 + 71, rz * 163 + 73, SEED ^ 0x0ce4);
  if (r > 0.62) return null;
  const x = rx * 112 + 12 + ((r * 5417) | 0) % 88;
  const z = rz * 112 + 12 + ((hash2(x, rz, SEED ^ 0x0ce5) * 5417) | 0) % 88;
  const h = heightAt(x, z);
  if (h > SEA - 3 || h < SEA - 16) return null; // 水下 3-16 格
  if (Math.abs(heightAt(x + 7, z) - h) > 5 || Math.abs(heightAt(x, z + 7) - h) > 5) return null;
  return { x, z, h };
}
function stampOceanRuin(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const y = s.h;
  for (let dx = -8; dx <= 8; dx++) for (let dz = -8; dz <= 8; dz++) {
    const d = Math.hypot(dx, dz);
    if (d > 8) continue;
    const edge = d > 6.2;
    const keep = hash2(s.x + dx * 5, s.z + dz * 7, SEED ^ 0x0ce6) < 0.62;
    if (edge && keep) {
      const wallH = 1 + ((hash2(s.x + dx, s.z + dz, SEED ^ 0x0ce7) * 3) | 0);
      for (let dy = 1; dy <= wallH; dy++) set(s.x + dx, y + dy, s.z + dz, (dx + dz + dy) % 5 === 0 ? DARK_PRISMARINE : PRISMARINE_BRICKS, false);
    } else if (d < 5 && hash2(s.x + dx, s.z + dz, SEED ^ 0x0ce8) < 0.18) {
      set(s.x + dx, y, s.z + dz, PRISMARINE_BRICKS, false); // 散落砖石地面
    }
  }
  // 中央断柱 + 可疑的沙（考古入口）+ 宝箱
  set(s.x, y + 1, s.z, DARK_PRISMARINE, false);
  set(s.x, y + 2, s.z, DARK_PRISMARINE, false);
  set(s.x - 2, y, s.z + 1, SUSPICIOUS_SAND, false);
  set(s.x + 2, y, s.z - 2, SUSPICIOUS_SAND, false);
  set(s.x + 3, y + 1, s.z + 3, CHEST, false);
}

/* —— 古迹废墟（Trail Ruins）：半埋的砖石地基 + 地下小室 + 可疑的沙砾（考古主场地）——
 * 官方 /w/Trail_Ruins：多段埋藏塔基；本项目取 15×15 地基 + 7×7 地下宝室。 */
export function trailRuinsCenter(rx: number, rz: number): StructureCenter | null {
  if (FANTASY_WORLD) return null;
  const r = hash2(rx * 167 + 79, rz * 167 + 83, SEED ^ 0x7a11);
  if (r > 0.55) return null;
  const x = rx * 160 + 16 + ((r * 6113) | 0) % 128;
  const z = rz * 160 + 16 + ((hash2(x, rz, SEED ^ 0x7a12) * 6113) | 0) % 128;
  const h = heightAt(x, z);
  if (h <= SEA + 3) return null;
  const bio = overworldBiomeAt(x, z);
  if (bio === 'snow' || bio === 'nether' || bio === 'end') return null;
  for (const [dx, dz] of [[7, 0], [-7, 0], [0, 7], [0, -7]] as const) {
    if (Math.abs(heightAt(x + dx, z + dz) - h) > 4) return null;
  }
  return { x, z, h };
}
function stampTrailRuins(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const y = s.h;
  // 地表：粗泥土/沙砾基底 + 断续矮墙（砖石/圆石），墙内夹可疑沙砾
  for (let dx = -7; dx <= 7; dx++) for (let dz = -7; dz <= 7; dz++) {
    if (Math.abs(dx) > 6 && Math.abs(dz) > 6) continue;
    const r = hash2(s.x + dx * 3, s.z + dz * 5, SEED ^ 0x7a13);
    if (r < 0.35) set(s.x + dx, y, s.z + dz, COARSE_DIRT, false);
    else if (r < 0.5) set(s.x + dx, y, s.z + dz, GRAVEL, false);
    if (r < 0.12) set(s.x + dx, y, s.z + dz, SUSPICIOUS_GRAVEL, false); // 地表考古点
    const wall = (Math.abs(dx) === 6 || Math.abs(dz) === 6) && hash2(dx * 11 + s.x, dz * 13 + s.z, SEED ^ 0x7a14) < 0.55;
    if (wall) {
      const wallH = 1 + ((hash2(s.x + dx, s.z + dz, SEED ^ 0x7a15) * 3) | 0);
      for (let dy = 1; dy <= wallH; dy++) set(s.x + dx, y + dy, s.z + dz, dy === 1 ? BRICKS : COBBLE, false);
      if (hash2(s.x + dx * 7, s.z + dz, SEED ^ 0x7a16) < 0.3) set(s.x + dx, y + 1, s.z + dz, SUSPICIOUS_GRAVEL, false);
    }
  }
  // 地下宝室（h-1..h-3 空气，h-4 底板；四壁砖石，两张宝箱 + 可疑沙砾）
  for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
    for (let dy = -3; dy <= -1; dy++) set(s.x + dx, y + dy, s.z + dz, AIR, false);
    set(s.x + dx, y - 4, s.z + dz, BRICKS, false);
    const edge = Math.abs(dx) === 3 || Math.abs(dz) === 3;
    if (edge) for (let dy = -3; dy <= -1; dy++) set(s.x + dx, y + dy, s.z + dz, COBBLE, false);
  }
  set(s.x - 2, y - 3, s.z - 2, CHEST, false);
  set(s.x + 2, y - 3, s.z + 2, CHEST, false);
  set(s.x, y - 3, s.z - 3, SUSPICIOUS_GRAVEL, false);
  set(s.x - 3, y - 3, s.z + 1, SUSPICIOUS_GRAVEL, false);
  // 入口竖井（从地表挖到宝室北侧；玩家可跳入）
  for (let dy = -3; dy <= -1; dy++) set(s.x, y + dy, s.z + 3, AIR, false);
  set(s.x, y, s.z + 3, AIR, false);
}

/* —— 试炼密室（Trial Chamber）：地下铜饰大厅 + 刷怪笼壁龛 + 宝库（重核来源）——
 * 官方 /w/Trial_Chambers：地下多房间结构，铜饰/试炼刷怪笼/宝库战利品。本项目取单大厅 +
 * 四向壁龛 + 宝库房间；刷怪笼由 extworldgen 把蜡烛标记替换为 SPAWNER（同地牢既有通道）。
 * 宝库宝箱由 chest.genLoot 经 trialChamberVaultAt 追加「重核」（见 chest.ts）。 */
export function trialChamberCenter(rx: number, rz: number): StructureCenter | null {
  if (FANTASY_WORLD) return null;
  const r = hash2(rx * 173 + 89, rz * 173 + 97, SEED ^ 0x7c1a);
  if (r > 0.4) return null;
  const x = rx * 192 + 20 + ((r * 7001) | 0) % 152;
  const z = rz * 192 + 20 + ((hash2(x, rz, SEED ^ 0x7c1b) * 7001) | 0) % 152;
  const h = heightAt(x, z);
  if (h <= SEA + 4) return null;
  const y = 12 + ((hash2(x, z, SEED ^ 0x7c1c) * 12) | 0); // 地下 12-23 层
  return { x, z, y, h };
}
function stampTrialChamber(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const y0 = s.y;
  const bulb = copperBulbId(0, true);
  // 大厅 31×31（内部 29×29），净高 6；地板/顶板与四壁
  for (let dx = -15; dx <= 15; dx++) for (let dz = -15; dz <= 15; dz++) {
    for (let dy = 0; dy <= 5; dy++) set(s.x + dx, y0 + dy, s.z + dz, AIR, false);
    set(s.x + dx, y0 - 1, s.z + dz, (dx + dz) % 4 === 0 ? TUFF : POLISHED_DEEPSLATE, false);
    set(s.x + dx, y0 + 6, s.z + dz, DEEPSLATE_BRICKS, false);
  }
  for (let dy = 0; dy <= 5; dy++) for (let dx = -16; dx <= 16; dx++) for (let dz = -16; dz <= 16; dz++) {
    if (Math.abs(dx) !== 16 && Math.abs(dz) !== 16) continue;
    const door = (Math.abs(dx) <= 1 && Math.abs(dz) === 16) || (Math.abs(dz) <= 1 && Math.abs(dx) === 16);
    if (door && dy <= 2) continue;
    set(s.x + dx, y0 + dy, s.z + dz, (dx + dz + dy) % 7 === 0 ? COPPER_GRATE_BASE : DEEPSLATE_BRICKS, false);
  }
  // 铜柱 + 铜灯
  for (let px = -10; px <= 10; px += 5) for (let pz = -10; pz <= 10; pz += 5) {
    if (px === 0 || pz === 0) continue;
    for (let dy = 0; dy <= 5; dy++) set(s.x + px, y0 + dy, s.z + pz, dy === 0 || dy === 5 ? COPPER_BLOCK : CUT_COPPER_BASE, false);
    set(s.x + px, y0 + 4, s.z + pz, bulb, false);
  }
  // 四向壁龛（3×3×3）+ 刷怪笼标记蜡烛（extworldgen 替换为刷怪笼）
  for (const [ax, az] of [[-10, 0], [10, 0], [0, -10], [0, 10]] as const) {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = 0; dy <= 2; dy++) {
      set(s.x + ax + dx, y0 + dy, s.z + az + dz, AIR, false);
    }
    set(s.x + ax, y0 + 1, s.z + az, CANDLE, false);
    set(s.x + ax, y0 - 1, s.z + az, COPPER_GRATE_BASE, false);
  }
  // 宝库房间（+12 东侧）：5×5，双宝箱 + 铜灯
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    for (let dy = 0; dy <= 4; dy++) set(s.x + 12 + dx, y0 + dy, s.z + dz, AIR, false);
    set(s.x + 12 + dx, y0 - 1, s.z + dz, CUT_COPPER_BASE, false);
    set(s.x + 12 + dx, y0 + 5, s.z + dz, DEEPSLATE_BRICKS, false);
    const edge = Math.abs(dx) === 2 || Math.abs(dz) === 2;
    if (edge) for (let dy = 0; dy <= 4; dy++) set(s.x + 12 + dx, y0 + dy, s.z + dz, dy === 2 ? COPPER_GRATE_BASE : DEEPSLATE_BRICKS, false);
  }
  for (let zo = -4; zo <= -2; zo++) { // 入口：打穿宝库北墙并与大厅连通
    set(s.x + 12, y0 + 1, s.z + zo, AIR, false);
    set(s.x + 12, y0 + 2, s.z + zo, AIR, false);
  }
  set(s.x + 13, y0 + 1, s.z, CHEST, false);
  set(s.x + 11, y0 + 1, s.z, CHEST, false);
  set(s.x + 12, y0 + 4, s.z, bulb, false);
  set(s.x + 12, y0 + 1, s.z + 2, CANDLE, false);
}
/** 试炼密室宝库判定（chest.genLoot 用：宝箱落在宝库房间 5×5 内时追加重核）。 */
export function trialChamberVaultAt(x: number, z: number): boolean {
  const cell = 192;
  const rx = Math.floor(x / cell), rz = Math.floor(z / cell);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const s = trialChamberCenter(rx + dx, rz + dz);
    if (!s) continue;
    if (Math.abs(x - (s.x + 12)) <= 3 && Math.abs(z - s.z) <= 3) return true;
  }
  return false;
}

/** 结构定位（D87 /locate 命令）：kind → 对应选址函数，在 radius 个区域格内取最近命中。 */
/** R7-D D213 地牢就近扫描（村庄 3×3 邻域同型；地牢 cell 64）。 */
export function dungeonNear(x: number, z: number): StructureCenter | null {
  const cell = 64;
  const rx = Math.floor(x / cell), rz = Math.floor(z / cell);
  let best: StructureCenter | null = null;
  let bestD = Infinity;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const s = dungeonCenter(rx + dx, rz + dz);
    if (!s) continue;
    const d = Math.hypot(s.x - x, s.z - z);
    if (d < bestD) { bestD = d; best = s; }
  }
  return best;
}
export function locateStructure(kind: 'village' | 'igloo' | 'outpost' | 'wreck' | 'dungeon' | 'mineshaft' | 'monument' | 'stronghold' | 'ruinedPortal'
  | 'camp' | 'oceanRuin' | 'trailRuins' | 'trialChamber' | 'mansion' | 'fortress', fromX: number, fromZ: number, radius: number): [number, number] | null {
  // R83 下界要塞：NETHER_WORLD 会话会强制置 FANTASY_WORLD（worldgen 顶部 pool 逻辑），
  // 故对 fortress 放行该早退；其他 kind 语义不变（奇观世界一律 null）。自然世界
  // FANTASY_WORLD=false 时继续走扫描，fortressCenter 的 NETHER_WORLD 门控返回 null。
  if (FANTASY_WORLD && !(NETHER_WORLD && kind === 'fortress')) return null;
  const cell = kind === 'wreck' || kind === 'mineshaft' ? 96
    : kind === 'monument' || kind === 'trailRuins' || kind === 'fortress' ? 160
      : kind === 'trialChamber' ? 192
        : kind === 'mansion' ? 384
          : kind === 'dungeon' ? 64
            : kind === 'camp' || kind === 'oceanRuin' ? 112 : 128;
  const centerOf = kind === 'village' ? (r1: number, r2: number) => villageCenter(r1, r2)
    : kind === 'igloo' ? (r1: number, r2: number) => iglooCenter(r1, r2)
    : kind === 'outpost' ? (r1: number, r2: number) => outpostCenter(r1, r2)
    : kind === 'dungeon' ? (r1: number, r2: number) => dungeonCenter(r1, r2)
    : kind === 'mineshaft' ? (r1: number, r2: number) => mineshaftCenter(r1, r2)
    : kind === 'monument' ? (r1: number, r2: number) => monumentCenter(r1, r2)
    : kind === 'stronghold' ? (r1: number, r2: number) => strongholdCenter(r1, r2)
    : kind === 'ruinedPortal' ? (r1: number, r2: number) => ruinedPortalCenter(r1, r2)
    : kind === 'camp' ? (r1: number, r2: number) => campCenter(r1, r2)
    : kind === 'oceanRuin' ? (r1: number, r2: number) => oceanRuinCenter(r1, r2)
    : kind === 'trailRuins' ? (r1: number, r2: number) => trailRuinsCenter(r1, r2)
    : kind === 'trialChamber' ? (r1: number, r2: number) => trialChamberCenter(r1, r2)
    : kind === 'mansion' ? (r1: number, r2: number) => mansionCenter(r1, r2)
    : kind === 'fortress' ? (r1: number, r2: number) => fortressCenter(r1, r2)
    : (r1: number, r2: number) => wreckCenter(r1, r2);
  let best: [number, number] | null = null;
  let bestD = Infinity;
  const r0x = Math.floor((fromX - radius * cell) / cell), r1x = Math.floor((fromX + radius * cell) / cell);
  const r0z = Math.floor((fromZ - radius * cell) / cell), r1z = Math.floor((fromZ + radius * cell) / cell);
  for (let rz2 = r0z; rz2 <= r1z; rz2++) for (let rx2 = r0x; rx2 <= r1x; rx2++) {
    const s = centerOf(rx2, rz2);
    if (!s) continue;
    const d = Math.hypot(s.x - fromX, s.z - fromZ);
    if (d < bestD) { bestD = d; best = [s.x, s.z]; }
  }
  return best;
}

/* —— 结构族描述表：一处声明格距 / 扫描外扩 / 越界余量 / 中心门控 / 盖章函数，
 *    stampStructures 统一扫描。世界输出与旧版逐 scan() 写法逐位一致（确定性：噪声与哈希不动）。
 *    群系/高度等生成门控内嵌于各 *Center 函数（与旧版一致，保证逐种子确定性）。 —— */
type StructDesc = { name: string, cell: number, ext: number, margin: [number, number, number, number], center: (rx: number, rz: number) => StructureCenter | null, stamp: (data: Uint16Array, cx: number, cz: number, s: StructureCenter) => void };
/** 性能 A/B 开关：?civ=0 时跳过 8 类文明巨构，用于隔离“新增结构 / 环境噪声”。 */
export const CIV_DISABLED = typeof location !== 'undefined' && /(?:^|[?&])civ=0(?:&|$)/.test(location.search);
export const STRUCTURES: StructDesc[] = [
  { name: 'ruins',     cell: 72,  ext: 24,  margin: [-26, 42, -26, 42],      center: ruinCenter,      stamp: stampRuins },
  { name: 'sky',       cell: 160, ext: 48,  margin: [-48, 64, -48, 64],      center: skyCenter,       stamp: stampSky },
  { name: 'dungeon',   cell: 64,  ext: 22,  margin: [-24, 40, -24, 40],      center: dungeonCenter,   stamp: stampDungeon },
  { name: 'mineshaft', cell: 96,  ext: 26,  margin: [-28, 42, -28, 42],      center: mineshaftCenter, stamp: stampMineshaft },
  { name: 'monument',  cell: 160, ext: 26,  margin: [-28, 42, -28, 42],      center: monumentCenter,  stamp: stampMonument },
  { name: 'witchHut',  cell: 128, ext: 8,   margin: [-10, 26, -10, 26],      center: witchHutCenter,  stamp: stampWitchHut },
  { name: 'stronghold', cell: 128, ext: 24,  margin: [-26, 42, -26, 42],     center: strongholdCenter, stamp: stampStronghold },
  { name: 'ruinedPortal', cell: 128, ext: 8, margin: [-10, 26, -10, 26],   center: ruinedPortalCenter, stamp: stampRuinedPortal },
  { name: 'pyramid',   cell: 144, ext: 46,  margin: [-46, 62, -46, 62],      center: pyramidCenter,   stamp: stampPyramid },
  { name: 'desertTemple', cell: 128, ext: 14, margin: [-16, 30, -16, 30],    center: desertTempleCenter, stamp: stampDesertTemple },
  { name: 'jungleTemple', cell: 128, ext: 8,  margin: [-10, 26, -10, 26],    center: jungleTempleCenter, stamp: stampJungleTemple },
  { name: 'igloo',     cell: 128, ext: 8,  margin: [-10, 26, -10, 26],       center: iglooCenter,     stamp: stampIgloo },
  { name: 'outpost',   cell: 128, ext: 10, margin: [-12, 28, -12, 28],       center: outpostCenter,   stamp: stampOutpost },
  { name: 'wreck',     cell: 96,  ext: 8,  margin: [-10, 24, -10, 24],       center: wreckCenter,     stamp: stampWreck },
  // 第16波：探索结构四类（自然世界限定；Cell 与 SURVEY_TABLE 一致）
  { name: 'camp',      cell: 112, ext: 10, margin: [-12, 28, -12, 28],       center: campCenter,      stamp: stampCamp },
  { name: 'oceanRuin', cell: 112, ext: 12, margin: [-14, 30, -14, 30],       center: oceanRuinCenter, stamp: stampOceanRuin },
  { name: 'trailRuins', cell: 160, ext: 12, margin: [-14, 30, -14, 30],      center: trailRuinsCenter, stamp: stampTrailRuins },
  { name: 'trialChamber', cell: 192, ext: 30, margin: [-32, 48, -32, 48],    center: trialChamberCenter, stamp: stampTrialChamber },
  { name: 'circle',    cell: 96,  ext: 30,  margin: [-30, 46, -30, 46],      center: circleCenter,    stamp: stampCircle },
  { name: 'wizard',    cell: 128, ext: 22,  margin: [-24, 40, -24, 40],      center: wizardCenter,    stamp: stampWizard },
  { name: 'citadel',   cell: 320, ext: 120, margin: [-122, 138, -122, 138],  center: citadelCenter,   stamp: stampCitadel },
  { name: 'colossus',  cell: 320, ext: 36,  margin: [-38, 54, -38, 54],      center: colossusCenter,  stamp: stampColossus },
  { name: 'ring',      cell: 400, ext: 126, margin: [-126, 142, -126, 142],  center: ringCenter,      stamp: stampRing },
  { name: 'wonder',    cell: 192, ext: 182, margin: [-184, 200, -184, 200],  center: wonderCenter,    stamp: stampWonder },
  { name: 'ziggurat',  cell: 288, ext: 216, margin: [-200, 215, -200, 215],  center: zigguratCenter,  stamp: stampZiggurat },
  { name: 'continent', cell: 448, ext: 400, margin: [-402, 418, -402, 418],  center: continentCenter, stamp: stampContinent },
  { name: 'crystal',   cell: 512, ext: 216, margin: [-216, 232, -216, 232],  center: crystalCenter,   stamp: stampCrystalField },
  { name: 'giza',      cell: 352, ext: 172, margin: [-174, 190, -174, 190],  center: gizaCenter,      stamp: stampGiza },
  { name: 'babel',     cell: 448, ext: 64,  margin: [-66, 82, -66, 82],      center: babelCenter,     stamp: stampBabel },
  { name: 'gardens',   cell: 384, ext: 72,  margin: [-74, 90, -74, 90],      center: gardensCenter,   stamp: stampGardens },
  { name: 'obelisk',   cell: 288, ext: 92,  margin: [-94, 110, -94, 110],    center: obeliskCenter,   stamp: stampObelisk },
  { name: 'parthenon', cell: 384, ext: 70,  margin: [-72, 88, -72, 88],      center: parthenonCenter, stamp: stampParthenon },
  { name: 'pantheon',  cell: 448, ext: 74,  margin: [-76, 92, -76, 92],      center: pantheonCenter,  stamp: stampPantheon },
  { name: 'colosseum', cell: 448, ext: 88,  margin: [-90, 106, -90, 106],    center: colosseumCenter, stamp: stampColosseum },
  { name: 'aqueduct',  cell: 320, ext: 158, margin: [-160, 176, -160, 176],  center: aqueductCenter,  stamp: stampAqueduct },
  { name: 'helios',    cell: 512, ext: 26,  margin: [-28, 44, -28, 44],      center: heliosCenter,    stamp: stampHelios },
  { name: 'cathedral', cell: 400, ext: 62,  margin: [-64, 80, -64, 80],      center: cathedralCenter, stamp: stampCathedral },
  { name: 'greatwall', cell: 448, ext: 250, margin: [-252, 268, -252, 268],  center: wallCenter,      stamp: stampGreatWall },
  { name: 'skycastle', cell: 352, ext: 52,  margin: [-54, 70, -54, 70],      center: skycastleCenter, stamp: stampSkyCastle },
  { name: 'windmills', cell: 288, ext: 66,  margin: [-68, 84, -68, 84],      center: windmillCenter,  stamp: stampWindmills },
  { name: 'lighthouse', cell: 320, ext: 36, margin: [-38, 54, -38, 54],     center: lighthouseCenter, stamp: stampLighthouse },
  { name: 'factory',   cell: 448, ext: 62,  margin: [-64, 80, -64, 80],     center: factoryCenter,   stamp: stampFactory },
  { name: 'bridge',    cell: 448, ext: 200, margin: [-202, 218, -202, 218], center: bridgeCenter,    stamp: stampBridge },
  { name: 'airship',   cell: 448, ext: 70,  margin: [-72, 88, -72, 88],     center: airshipCenter,   stamp: stampAirship },
  { name: 'megatower', cell: 448, ext: 62,  margin: [-64, 80, -64, 80],     center: megatowerCenter, stamp: stampMegaTower },
  { name: 'elevator',  cell: 448, ext: 70,  margin: [-72, 88, -72, 88],     center: elevatorCenter,  stamp: stampElevator },
  { name: 'orbital',   cell: 512, ext: 200, margin: [-202, 218, -202, 218], center: orbitalCenter,   stamp: stampOrbital },
  { name: 'inverted',  cell: 512, ext: 62,  margin: [-64, 80, -64, 80],     center: invertedCenter,  stamp: stampInverted },
  { name: 'mansion',   cell: 384, ext: 44,  margin: [-46, 62, -46, 62],     center: mansionCenter,   stamp: stampMansion }, // R31 自然世界限定
  { name: 'altar',     cell: 384, ext: 14,  margin: [-16, 32, -16, 32],     center: altarCenter,     stamp: stampAltar }, // R32 两世界通用（极稀有 0.008）
  ...(CIV_DISABLED ? [] : CIV_STRUCTURES), // R96 多文明宇宙巨构（8 类；全部奇观世界限定；?civ=0 可关）
]
/* —— R26 体量参照装置：巨型造物脚下的人类尺度小屋 + 灯柱（巨物恐惧的尺度锚点）—— */
const SCALE_CUE_KINDS = new Set([
  'citadel', 'colossus', 'wonder', 'ziggurat', 'continent', 'crystal',
  'giza', 'babel', 'gardens', 'obelisk', 'parthenon', 'pantheon', 'colosseum', 'aqueduct', 'helios',
  'cathedral', 'greatwall', 'skycastle', 'windmills', 'lighthouse', 'factory', 'bridge', 'airship',
  'megatower', 'elevator', 'orbital', 'inverted',
  'aurelian', 'voidchoir', 'mycelia', 'prism', 'titan', 'jovian', 'seraph', // R96 文明巨构尺度锚点
]);
export function stampScaleCue(data: Uint16Array, cx: number, cz: number, s: StructureCenter, ext: number): void {
  const set = makeSet(data, cx, cz);
  const capY = (y: number): number => Math.min(H - 2, y);
  // 参照小屋位置：结构中心朝出生点方向偏移（站在屋前仰望巨构）
  const dxs = SPAWN.x - s.x, dzs = SPAWN.z - s.z;
  const dl = Math.max(1, Math.hypot(dxs, dzs));
  const off = Math.min(ext, 60) + 14;
  const hx = Math.round(s.x + (dxs / dl) * off), hz = Math.round(s.z + (dzs / dl) * off);
  const gh = heightAt(hx, hz);
  if (gh <= SEA + 1) return;
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  if (hx + 2 < x0 || hx - 2 > x1 || hz + 2 < z0 || hz - 2 > z1) return;
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) { // 5×5 小屋（人类尺度）
    const px = hx + dx, pz = hz + dz;
    if (px < x0 || px > x1 || pz < z0 || pz > z1) continue;
    const corner = Math.abs(dx) === 2 && Math.abs(dz) === 2;
    for (let dy = 1; dy <= 3; dy++) {
      if (dy === 1) set(px, gh + dy, pz, PLANKS, false); // 地板
      else if (dx === 0 && dz === 2 && dy <= 2) set(px, gh + dy, pz, AIR, false); // 门口
      else if (corner || Math.abs(dx) === 2 || Math.abs(dz) === 2) set(px, gh + dy, pz, corner ? LOG : PLANKS, false);
      else set(px, gh + dy, pz, AIR, false);
    }
    set(px, capY(gh + 4), pz, Math.abs(dx) === 1 && Math.abs(dz) === 1 ? GLOWSTONE : PLANKS, false); // 屋顶（角窗灯）
    set(px, gh, pz, STONE_BRICKS, false);
  }
  for (const [dx, dz] of [[-5, 0], [5, 0]]) { // 门前灯柱
    const px = hx + dx, pz = hz + dz;
    if (px < x0 || px > x1 || pz < z0 || pz > z1) continue;
    const gh2 = heightAt(px, pz);
    for (let dy = 1; dy <= 6; dy++) set(px, capY(gh2 + dy), pz, QUARTZ, false);
    set(px, capY(gh2 + 7), pz, GLOWSTONE, false);
  }
}
const AIRSPACE_KEEP = new Set(['giza', 'babel', 'cathedral', 'pantheon', 'colosseum']); // 地下墓室/宝室：净空不得抹掉既有契约
function stampStructures(data: Uint16Array, cx: number, cz: number): void {
  const bx0 = cx * 16, bz0 = cz * 16;
  const civClear = !CIV_DISABLED && civAirspaceAt(bx0 + 8, bz0 + 8);
  const civSet = new Set(CIV_STRUCTURES);
  for (const d of STRUCTURES) {
    if (civClear && !civSet.has(d) && !AIRSPACE_KEEP.has(d.name)) continue;
    // 可达半径按轴取 reach：负向 max(ext, -margin[0/2])，正向 max(ext, margin[1/3])。
    // margin 为 ±不等值四元组，x/z 各轴独立，严禁写成对称环；下方 margin 门控不变。
    const rxNeg = Math.max(d.ext, -d.margin[0]), rxPos = Math.max(d.ext, d.margin[1]);
    const rzNeg = Math.max(d.ext, -d.margin[2]), rzPos = Math.max(d.ext, d.margin[3]);
    const r0x = Math.floor((bx0 - rxNeg) / d.cell), r1x = Math.floor((bx0 + 16 + rxPos) / d.cell);
    const r0z = Math.floor((bz0 - rzNeg) / d.cell), r1z = Math.floor((bz0 + 16 + rzPos) / d.cell);
    for (let rz2 = r0z; rz2 <= r1z; rz2++) for (let rx2 = r0x; rx2 <= r1x; rx2++) {
      const s = d.center(rx2, rz2);
      if (!s) continue;
      // 出生地保护区：巨型造物不覆盖出生点周边 220 格
      if (Math.hypot(s.x - SPAWN.x, s.z - SPAWN.z) < 220) continue;
      // 越界余量：结构最大投影半径超出本区块则跳过（与旧 stamp 内首行检查逐位等价）
      if (s.x < bx0 + d.margin[0] || s.x > bx0 + d.margin[1] || s.z < bz0 + d.margin[2] || s.z > bz0 + d.margin[3]) continue;
      d.stamp(data, cx, cz, s);
      if (SCALE_CUE_KINDS.has(d.name)) stampScaleCue(data, cx, cz, s, d.ext); // R26 体量参照装置
    }
  }
}
/* —— 神庙金字塔：400×400 基座、8 层阶梯收分、中央大阶梯与顶端神殿（投影 16 万+）—— */
export function zigguratCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 31 + 19, rz * 31 + 20, SEED ^ 0x217a);
  if (r > 0.06) return null;
  const x = rx * 288 + 48 + ((r * 6961) | 0) % 176;
  const z = rz * 288 + 48 + ((r * 3779) | 0) % 176;
  const h = heightAt(x, z);
  if (h <= SEA + 2) return null;
  return { x, z, h };
}
function stampZiggurat(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const R0 = 200, TIERS = 8, TH = 12; // 基座半径 200（400×400），每层高 12
  const x0 = Math.max(s.x - R0, cx * 16), x1 = Math.min(s.x + R0, cx * 16 + 15);
  const z0 = Math.max(s.z - R0, cz * 16), z1 = Math.min(s.z + R0, cz * 16 + 15);
  if (x0 > x1 || z0 > z1) return;
  // 8 层阶梯：中空（3 格厚外墙）+ 顶层平台，全部沙岩/石砖相间
  for (let ti = 0; ti < TIERS; ti++) {
    const r2 = R0 - ti * 22, yBase = s.h + ti * TH + 1;
    for (let x = Math.max(x0, s.x - r2); x <= Math.min(x1, s.x + r2); x++) for (let z = Math.max(z0, s.z - r2); z <= Math.min(z1, s.z + r2); z++) {
      const dx = x - s.x, dz = z - s.z;
      const wall = Math.abs(dx) >= r2 - 3 || Math.abs(dz) >= r2 - 3;
      const t = ((dx + dz) % 7 === 0) ? STONE_BRICKS : SANDSTONE;
      if (wall) {
        for (let dy = 0; dy < TH; dy++) set(x, yBase + dy, z, t, false);
        if ((dx + dz + 600) % 3 === 0) set(x, yBase + TH, z, GOLD_BLOCK, false); // 层檐鎏金饰带
      } else {
        set(x, yBase + TH - 1, z, t, false); // 每层顶板 = 上一层的地面
      }
    }
  }
  // 中央大阶梯（1:1 可攀爬，宽 9）+ 每层荧石引路灯
  for (let dy = 1; dy <= TIERS * TH; dy++) {
    const zz = s.z + R0 - dy;
    for (let dx = -4; dx <= 4; dx++) set(s.x + dx, s.h + dy, zz, STONE_BRICKS, false);
    if (dy % 12 === 0) { set(s.x - 5, s.h + dy + 1, zz, GLOWSTONE, false); set(s.x + 5, s.h + dy + 1, zz, GLOWSTONE, false); }
  }
  // 顶端神殿：石英柱 + 荧石 + 宝箱 + 蜡烛
  for (const [dx, dz] of [[-12, -12], [12, -12], [-12, 12], [12, 12]]) {
    for (let dy = 1; dy <= 14; dy++) set(s.x + dx, s.h + TIERS * TH + dy, s.z + dz, QUARTZ, false);
    set(s.x + dx, s.h + TIERS * TH + 15, s.z + dz, GLOWSTONE, false);
  }
  for (let dx = -8; dx <= 8; dx++) for (let dz = -8; dz <= 8; dz++) set(s.x + dx, s.h + TIERS * TH + 1, s.z + dz, PLANKS, false);
  // 神殿台缘金砖镶边
  for (let dx = -8; dx <= 8; dx++) for (let dz = -8; dz <= 8; dz++) {
    if (Math.abs(dx) !== 8 && Math.abs(dz) !== 8) continue;
    if ((dx + dz + 16) % 2 === 0) set(s.x + dx, s.h + TIERS * TH + 1, s.z + dz, GOLD_BLOCK, false);
  }
  set(s.x, s.h + TIERS * TH + 2, s.z, CANDLE, false);
  set(s.x + 4, s.h + TIERS * TH + 2, s.z + 4, CHEST, false);
  {
    // R43 赤陶装饰：顶部平台檐口 + 马赛克圆带 + 柱廊 + 空域悬浮焰晶双环
    const TS = STYLES.terracotta;
    const zc: StyleCtx = { set, capY: (y) => Math.min(H - 2, y), rng: () => hash2(s.x * 5 + 3, s.z * 7 - 9, SEED ^ 0xa0a) };
    const zTop = s.h + TIERS * TH;
    corniceRound(zc, s.x, zTop, s.z, 44, TS.trim, TS.secondary);
    mosaicBandRound(zc, s.x, zTop - 1, s.z, 46, TS);
    colonnade(zc, s.x, s.z, zTop + 1, 5, 38, 8, TS);
    floatShards(zc, s.x, zTop + 60, s.z, 90, 14, GLAZED_BASE + 4, GLOWSTONE, zc.rng);
    floatShards(zc, s.x, zTop + 130, s.z, 60, 10, GLAZED_BASE + 1, GLOWSTONE, zc.rng);
  }
}
/* —— 超大型宏伟建筑 —— */
// 巨型城堡：96x96 城墙 + 四角塔楼 + 石英宫殿 + 王座塔（数万方块）
export function citadelCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 19 + 13, rz * 19 + 14, SEED ^ 0xc17a);
  if (r > 0.08) return null;
  const x = rx * 320 + 40 + ((r * 7717) | 0) % 240;
  const z = rz * 320 + 40 + ((r * 5003) | 0) % 240;
  const h = heightAt(x, z);
  if (h <= SEA + 2) return null;
  for (const [dx, dz] of [[60, 0], [-60, 0], [0, 60], [0, -60], [44, 44], [-44, -44]]) {
    if (Math.abs(heightAt(x + dx, z + dz) - h) > 6) return null;
  }
  return { x, z, h };
}
function stampCitadel(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const h = s.h;
  const top = (dy: number): number => Math.min(H - 2, h + dy);
  const W = 96; // 城墙半径（192×192 宏伟巨构）
  /* 逐区块裁剪：makeSet 对越界坐标是 no-op，但巨构的每个候选区块都全量遍历
   * （±96 清场即 193×193×14 ≈ 52 万次调用，乘以数百个区块）是主线程流送的最大单点开销。
   * 先在循环外裁到本区块范围，写入集合与逐位输出不变。 */
  const x0 = cx * 16, x1 = x0 + 15, z0 = cz * 16, z1 = z0 + 15;
  {
    const wx0 = Math.max(x0, s.x - W), wx1 = Math.min(x1, s.x + W);
    const wz0 = Math.max(z0, s.z - W), wz1 = Math.min(z1, s.z + W);
    for (let wx = wx0; wx <= wx1; wx++) for (let wz = wz0; wz <= wz1; wz++) for (let dy = 1; dy <= 14; dy++) set(wx, top(dy), wz, AIR, false);
  }
  for (let t = -W; t <= W; t++) for (const [dx, dz] of [[t, -W], [t, W], [-W, t], [W, t]]) {
    const wx = s.x + dx, wz = s.z + dz;
    if (wx < x0 || wx > x1 || wz < z0 || wz > z1) continue;
    for (let dy = 1; dy <= 18; dy++) set(wx, top(dy), wz, STONE_BRICKS, false);
    if (((t + W) & 1) === 0) set(wx, top(19), wz, STONE_BRICKS, false);
  }
  // 城墙红旗（每 12 格一面，内侧垂挂）
  const flag = (wx: number, wz: number) => {
    if (wx < x0 || wx > x1 || wz < z0 || wz > z1) return;
    for (let dy = 15; dy <= 17; dy++) set(wx, top(dy), wz, WOOL_RED, false);
  };
  for (let t = -W + 6; t <= W - 6; t += 12) {
    flag(s.x + t, s.z + W - 1);
    flag(s.x + t, s.z - W + 1);
    flag(s.x + W - 1, s.z + t);
    flag(s.x - W + 1, s.z + t);
  }
  for (const [tx, tz] of [[-W, -W], [W, -W], [-W, W], [W, W], [-W, W - 18], [W, W - 18]]) {
    const txc = s.x + tx, tzc = s.z + tz;
    if (txc + 6 < x0 || txc - 6 > x1 || tzc + 6 < z0 || tzc - 6 > z1) continue;
    for (let dx = -6; dx <= 6; dx++) {
      const wx = txc + dx;
      if (wx < x0 || wx > x1) continue;
      for (let dz = -6; dz <= 6; dz++) {
        const wz = tzc + dz;
        if (wz < z0 || wz > z1) continue;
        const edge = Math.abs(dx) === 6 || Math.abs(dz) === 6;
        for (let dy = 1; dy <= 70; dy++) if (edge || dy === 70) set(wx, top(dy), wz, edge ? STONE_BRICKS : PLANKS, false);
      }
    }
    if (txc >= x0 && txc <= x1 && tzc >= z0 && tzc <= z1) set(txc, top(71), tzc, GLOWSTONE, false);
  }
  {
    const gz = s.z + W;
    if (gz >= z0 && gz <= z1) {
      const gx0 = Math.max(x0, s.x - 3), gx1 = Math.min(x1, s.x + 3);
      for (let dy = 1; dy <= 8; dy++) for (let wx = gx0; wx <= gx1; wx++) set(wx, top(dy), gz, AIR, false);
      if (s.x >= x0 && s.x <= x1) set(s.x, top(9), gz, GOLD_BLOCK, false); // 城门鎏金拱心石
    }
  }
  const road = (wx: number, wz: number) => { if (wx >= x0 && wx <= x1 && wz >= z0 && wz <= z1) set(wx, h, wz, COBBLE, false); };
  for (let t = -W; t <= W; t++) for (let w2 = -1; w2 <= 1; w2++) {
    road(s.x + t, s.z + w2);
    road(s.x + w2, s.z + t);
  }
  {
    const wx0 = Math.max(x0, s.x - 26), wx1 = Math.min(x1, s.x + 26);
    const wz0 = Math.max(z0, s.z - 26), wz1 = Math.min(z1, s.z + 26);
    for (let wx = wx0; wx <= wx1; wx++) for (let wz = wz0; wz <= wz1; wz++) {
      if (Math.abs(wx - s.x) !== 26 && Math.abs(wz - s.z) !== 26) continue;
      for (let dy = 1; dy <= 40; dy++) set(wx, top(dy), wz, QUARTZ, false);
    }
    for (let dx = -26; dx <= 26; dx += 5) for (let dz = -26; dz <= 26; dz += 5) {
      if (Math.abs(dx) !== 26 && Math.abs(dz) !== 26) continue;
      const wx = s.x + dx, wz = s.z + dz;
      if (wx >= x0 && wx <= x1 && wz >= z0 && wz <= z1) set(wx, top(41), wz, GLOWSTONE, false);
    }
  }
  // 王座塔：300 格高，直插云端（每 50 层一道鎏金环带）
  {
    const wx0 = Math.max(x0, s.x - 10), wx1 = Math.min(x1, s.x + 10);
    const wz0 = Math.max(z0, s.z - 10), wz1 = Math.min(z1, s.z + 10);
    for (let wx = wx0; wx <= wx1; wx++) for (let wz = wz0; wz <= wz1; wz++) {
      if (Math.abs(wx - s.x) !== 10 && Math.abs(wz - s.z) !== 10) continue;
      for (let dy = 1; dy <= 300; dy++) set(wx, top(41 + dy), wz, dy % 50 === 0 ? GOLD_BLOCK : dy % 4 === 0 ? STONE_BRICKS : QUARTZ, false);
    }
    for (let wx = wx0; wx <= wx1; wx++) for (let wz = wz0; wz <= wz1; wz++) set(wx, top(342), wz, GLOWSTONE, false);
  }
  // 塔顶四角石英尖塔（荧石收顶）
  for (const [dx, dz] of [[-10, -10], [10, -10], [-10, 10], [10, 10]]) {
    const wx = s.x + dx, wz = s.z + dz;
    if (wx < x0 || wx > x1 || wz < z0 || wz > z1) continue;
    for (let dy = 1; dy <= 12; dy++) set(wx, top(343 + dy), wz, QUARTZ, false);
    set(wx, top(356), wz, GLOWSTONE, false);
  }
  // 王座厅内部：蜡烛 + 宝座 + 宝箱
  set(s.x, h + 1, s.z + 20, CANDLE, false);
  set(s.x, h + 1, s.z + 21, CANDLE, false);
  set(s.x - 3, h + 1, s.z - 20, CHEST, false);
  for (const [ox, oz] of [[-60, -60], [60, -60], [-60, 60], [60, 60], [0, -70], [-70, 0], [70, 0]]) stampHouse(set, s.x + ox, heightAt(s.x + ox, s.z + oz), s.z + oz);
  // —— R43 圣辉装饰层：垛口强化 / 灯带 / 旗列 / 角楼檐口与尖顶群 / 塔身亮窗与扶壁 / 内城柱廊 / 空域悬浮碎块环 ——
  const HS = STYLES.hallowed;
  const stCtx: StyleCtx = { set, capY: top, rng: () => hash2(s.x, s.z, SEED ^ 0x7c1) };
  for (let t = -W; t <= W; t += 3) {
    for (const [dx, dz] of [[t, -W], [t, W], [-W, t], [W, t]]) {
      set(s.x + dx, top(19), s.z + dz, HS.trim, false);
      set(s.x + dx, top(20), s.z + dz, HS.main, false);
    }
  }
  lampBand(stCtx, s.x, 17, s.z, W, HS.lamp, HS.secondary, 10);
  bannerRun(stCtx, s.x, s.z, 18, W, HS.trim, WOOL_RED, 14);
  for (const [tx, tz] of [[-W, -W], [W, -W], [-W, W], [W, W]]) cornice(stCtx, s.x + tx, 70, s.z + tz, 6, HS.trim, HS.secondary);
  pinnacles(stCtx, s.x, s.z, 71, W, 7, 2, HS, stCtx.rng);
  windowCol(stCtx, s.x, s.z, 60, 330, 10, HS.lamp, 9);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) buttress(stCtx, s.x + dx * 10, s.z + dz * 10, 60, 110, [dx, dz], HS.main, HS.trim);
  cornice(stCtx, s.x, 342, s.z, 11, HS.trim, HS.secondary);
  colonnade(stCtx, s.x, s.z, 30, 6, 24, 6, HS);
  for (const [ry, rr] of [[120, 40], [210, 55], [300, 44]] as const) floatShards(stCtx, s.x, h + ry, s.z, rr, 10, HS.main, HS.lamp, stCtx.rng);
  set(s.x - 2, h + 1, s.z - 2, CHEST, true);
}
// 远古巨像：40 格高的抽象石巨人
export function colossusCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 23 + 15, rz * 23 + 16, SEED ^ 0xc011);
  if (r > 0.10) return null;
  const x = rx * 320 + 60 + ((r * 6871) | 0) % 200;
  const z = rz * 320 + 60 + ((r * 2591) | 0) % 200;
  const h = heightAt(x, z);
  if (h <= SEA + 2 || h > 44) return null; // 低地平原（可站立）
  return { x, z, h };
}
function stampColossus(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const X = s.x, Y = s.h, Z = s.z;
  const sb = (wx: number, wy: number, wz: number): number => hash2(wx * 3, wz * 5 + wy, SEED ^ 0x41) < 0.18 ? MOSS_COBBLE : STONE_BRICKS;
  const box = (bx: number, by: number, bz: number, w: number, ht: number, d: number, t?: number) => {
    for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < ht; dy++) for (let dz = 0; dz < d; dz++) {
      set(bx + dx, by + dy, bz + dz, t !== undefined ? t : sb(bx + dx, by + dy, bz + dz), false);
    }
  };
  box(X - 13, Y + 1, Z - 4, 8, 68, 8);     // 左腿（高68，宽8）
  box(X + 5, Y + 1, Z - 4, 8, 68, 8);      // 右腿
  box(X - 12, Y + 69, Z - 6, 24, 47, 12);  // 躯干（宽24）
  box(X - 20, Y + 70, Z - 4, 7, 52, 7);    // 左臂
  box(X + 13, Y + 70, Z - 4, 7, 52, 7);    // 右臂
  box(X - 8, Y + 116, Z - 6, 16, 23, 12);  // 头
  box(X - 10, Y + 139, Z - 7, 20, 8, 14, QUARTZ); // 头冠
  set(X - 5, Y + 123, Z - 7, GLOWSTONE, false);   // 双眼
  set(X + 4, Y + 123, Z - 7, GLOWSTONE, false);
  for (const [dx, dz] of [[-8, -5], [0, -5], [8, -5], [-8, 5], [0, 5], [8, 5]]) {
    for (let dy = 0; dy < 6; dy++) set(X + dx, Y + 147 + dy, Z + dz, GOLD_BLOCK, false); // 冠顶金刺
  }
  for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== 3) continue;
    set(X + dx, Y + 1, Z + dz, ((dx + dz) & 1) ? STONE_BRICKS : GLOWSTONE, false); // 足下符文环（夜光）
  }
  set(X - 1, Y + 1, Z - 2, CHEST, false);          // 足下宝箱（供品）
  set(X + 1, Y + 1, Z - 2, CANDLE, false);
  {
    // R43 黑曜魔像装饰：环绕巨像的三环悬浮黑曜碎块（魔核灯火）+ 地面水晶簇
    const OS = STYLES.obsidian;
    const oc: StyleCtx = { set, capY: (y) => Math.min(H - 2, y), rng: () => hash2(X * 9 + 1, Z * 11 - 3, SEED ^ 0xa0b) };
    floatShards(oc, X, Y + 20, Z, 26, 10, OS.main, OS.lamp, oc.rng);
    floatShards(oc, X, Y + 34, Z, 40, 12, OBSIDIAN, GLOWSTONE, oc.rng);
    floatShards(oc, X, Y + 46, Z, 30, 8, IRON_BLOCK, GLOWSTONE, oc.rng);
    crystalSpikes(oc, X - 14, Y + 1, Z - 14, 4, 7, OBSIDIAN, GLOWSTONE, oc.rng);
    crystalSpikes(oc, X + 14, Y + 1, Z + 14, 4, 7, OBSIDIAN, GLOWSTONE, oc.rng);
  }
}
// 天空巨环：悬浮石英巨环 + 四根垂柱
export function ringCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 29 + 17, rz * 29 + 18, SEED ^ 0x8bad);
  if (r > 0.08) return null;
  const x = rx * 400 + 80 + ((r * 5117) | 0) % 240;
  const z = rz * 400 + 80 + ((r * 1213) | 0) % 240;
  return { x, z, y: Math.min(H - 16, 380 + ((r * 991) | 0) % 110) }; // 巨环悬浮 380-490 格高空
}
function stampRing(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  for (let dx = -110; dx <= 110; dx++) for (let dz = -110; dz <= 110; dz++) {
    const d2 = dx * dx + dz * dz;
    if (d2 > 12100 || d2 < 10404) continue;
    set(s.x + dx, s.y, s.z + dz, hash2(dx, dz, 71) < 0.08 ? GLOWSTONE : QUARTZ, false);
  }
  // 四座分段桥墩直落地面：5×5 空心塔身、9×9 基座和周期灯带。
  for (const [dx, dz] of [[102, 0], [-102, 0], [0, 102], [0, -102]]) {
    const gy = heightAt(s.x + dx, s.z + dz);
    for (let dy = gy + 1; dy < s.y; dy++) for (let px = -2; px <= 2; px++) for (let pz = -2; pz <= 2; pz++) {
      if (Math.abs(px) !== 2 && Math.abs(pz) !== 2) continue;
      set(s.x + dx + px, dy, s.z + dz + pz, (dy - gy) % 48 === 0 ? GLOWSTONE : QUARTZ, false);
    }
    for (let px = -4; px <= 4; px++) for (let pz = -4; pz <= 4; pz++) for (let by = 1; by <= 3; by++)
      if (Math.max(Math.abs(px), Math.abs(pz)) <= 5 - by) set(s.x + dx + px, gy + by, s.z + dz + pz, STONE_BRICKS, false);
    set(s.x + dx, gy + 4, s.z + dz, GLOWSTONE, false);
  }
  // 环底冰棱垂饰 + 吊灯（远看如巨环悬挂水晶）
  for (let dx = -108; dx <= 108; dx += 8) for (let dz = -108; dz <= 108; dz += 8) {
    const d2 = dx * dx + dz * dz;
    if (d2 > 11800 || d2 < 10600) continue;
    const len = 2 + ((hash2(s.x + dx, s.z + dz, SEED ^ 0x1c) * 5) | 0);
    for (let dy = 1; dy <= len; dy++) set(s.x + dx, s.y - dy, s.z + dz, hash2(dx, dz, 91) < 0.12 ? GLOWSTONE : QUARTZ, false);
  }
  // —— R43 晶簇装饰层：环面马赛克圆带 / 环顶灯环 / 环心悬浮晶块双环 / 桥墩尖顶 ——
  {
    const PS = STYLES.prismatic;
    const rctx: StyleCtx = { set, capY: (y) => Math.min(H - 2, y), rng: () => hash2(s.x * 11, s.z * 17, SEED ^ 0xc7d1) };
    mosaicBandRound(rctx, s.x, s.y - 1, s.z, 104, PS);
    mosaicBandRound(rctx, s.x, s.y + 1, s.z, 104, PS);
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 18) {
      const lx = Math.round(s.x + Math.cos(a) * 107), lz = Math.round(s.z + Math.sin(a) * 107);
      set(lx, s.y, lz, GLOWSTONE, false);
    }
    floatShards(rctx, s.x, s.y + 40, s.z, 62, 14, DIAMOND_BLOCK, GLOWSTONE, rctx.rng);
    floatShards(rctx, s.x, s.y - 30, s.z, 55, 12, AMETHYST_BLOCK, GLOWSTONE, rctx.rng);
    for (const [dx, dz] of [[102, 0], [-102, 0], [0, 102], [0, -102]]) {
      const gy = heightAt(s.x + dx, s.z + dz);
      spire(rctx, s.x + dx, s.z + dz, gy + 5, 10, 3, QUARTZ, AMETHYST_BLOCK, GLOWSTONE);
    }
  }
}
// 出生圣地：庄重的石砖祭坛平台（世界出生点即在此）
function stampSpawnSanctuary(data: Uint16Array, cx: number, cz: number): void {
  if (!FANTASY_WORLD) return;
  const sx = SPAWN.ix, sz = SPAWN.iz;
  if (sx < cx * 16 - 10 || sx > cx * 16 + 26 || sz < cz * 16 - 10 || sz > cz * 16 + 26) return;
  const h = SPAWN.y - 1;
  const set = makeSet(data, cx, cz);
  for (let dx = -6; dx <= 6; dx++) for (let dz = -6; dz <= 6; dz++) {
    for (let dy = 1; dy <= 8; dy++) set(sx + dx, h + dy, sz + dz, AIR, false);
    set(sx + dx, h, sz + dz, hash2(sx + dx, sz + dz, 51) < 0.15 ? MOSS_COBBLE : STONE_BRICKS, false);
  }
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * Math.PI * 2;
    const px = sx + Math.round(Math.cos(a) * 5), pz = sz + Math.round(Math.sin(a) * 5);
    for (let dy = 1; dy <= 4; dy++) set(px, h + dy, pz, STONE_BRICKS, false);
    set(px, h + 5, pz, GLOWSTONE, false);
  }
  set(sx + 2, h + 1, sz + 2, STONE_BRICKS, false);
  set(sx + 2, h + 2, sz + 2, STONE_BRICKS, false);
  set(sx + 2, h + 3, sz + 2, CANDLE, false);
}
/* —— 奇观：程序化随机抽象巨构（每个都独一无二，可达百万方块规模）—— */
export function wonderCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 37 + 21, rz * 37 + 22, SEED ^ 0x66ab);
  if (r > 0.07) return null;
  const x = rx * 192 + 48 + ((r * 9341) | 0) % 96;
  const z = rz * 192 + 48 + ((r * 2237) | 0) % 96;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampWonder(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const R = mulberry32(s.sd);
  const pick = (arr: number[]): number => arr[(R() * arr.length) | 0];
  const MATS = [QUARTZ, STONE_BRICKS, IRON_BLOCK, SANDSTONE, OBSIDIAN, DIAMOND_BLOCK, GOLD_BLOCK, ICE];
  const P = pick(MATS), S2 = pick(MATS), A = GLOWSTONE;
  const capY = (y: number): number => Math.min(H - 2, y);
  /* 逐区块裁剪（输出不变）：奇观候选区块由 192 格格距 + 200 格外扩决定（数百个区块），
   * 每个候选区块若都重放 200+ 格占地 / 400+ 格高度的全部体素循环，主线程会被单个奇观拖垮。
   * 所有几何原语先按本区块 x/z 范围收窄循环，写入集合与逐位输出完全一致。 */
  const x0 = cx * 16, x1 = x0 + 15, z0 = cz * 16, z1 = z0 + 15;
  const disc = (x: number, y: number, z: number, r2: number, t: number): void => {
    const dx0 = Math.max(-r2, x0 - x), dx1 = Math.min(r2, x1 - x);
    const dz0 = Math.max(-r2, z0 - z), dz1 = Math.min(r2, z1 - z);
    for (let dx = dx0; dx <= dx1; dx++) for (let dz = dz0; dz <= dz1; dz++) {
      if (dx * dx + dz * dz <= r2 * r2 + 1) set(x + dx, y, z + dz, t, false);
    }
  };
  const tower = (x: number, z: number, y0: number, hh: number, r2: number, t: number): void => {
    const bx0 = x0 - x, bx1 = x1 - x, bz0 = z0 - z, bz1 = z1 - z;
    for (let dy = 0; dy < hh; dy++) {
      const rr = Math.max(1, Math.round(r2 * (1 - dy / hh)));
      const dx0 = Math.max(-rr, bx0), dx1 = Math.min(rr, bx1);
      const dz0 = Math.max(-rr, bz0), dz1 = Math.min(rr, bz1);
      for (let dx = dx0; dx <= dx1; dx++) for (let dz = dz0; dz <= dz1; dz++) {
        if (dx * dx + dz * dz > rr * rr + 1) continue;
        set(x + dx, capY(y0 + dy), z + dz, dy % 7 === 0 ? S2 : t, false);
      }
    }
    for (const [dx, dz] of [[r2, 0], [-r2, 0], [0, r2], [0, -r2]]) set(x + dx, capY(y0 + hh), z + dz, A, false);
    set(x, capY(y0 + hh + 1), z, A, false);
  };
  const ringAt = (x: number, y: number, z: number, r2: number, t: number): void => {
    const dx0 = Math.max(-r2, x0 - x), dx1 = Math.min(r2, x1 - x);
    const dz0 = Math.max(-r2, z0 - z), dz1 = Math.min(r2, z1 - z);
    for (let dx = dx0; dx <= dx1; dx++) for (let dz = dz0; dz <= dz1; dz++) {
      const d2 = dx * dx + dz * dz;
      if (d2 > r2 * r2 || d2 < (r2 - 1.6) * (r2 - 1.6)) continue;
      set(x + dx, capY(y), z + dz, hash2(dx, dz, 5) < 0.06 ? A : t, false);
    }
  };
  const dome = (x: number, y: number, z: number, r2: number, t: number): void => {
    const dx0 = Math.max(-r2, x0 - x), dx1 = Math.min(r2, x1 - x);
    const dz0 = Math.max(-r2, z0 - z), dz1 = Math.min(r2, z1 - z);
    for (let dx = dx0; dx <= dx1; dx++) for (let dy = 0; dy <= r2; dy++) for (let dz = dz0; dz <= dz1; dz++) {
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2 * r2 || d2 < (r2 - 1.7) * (r2 - 1.7)) continue;
      set(x + dx, y + dy, z + dz, t, false);
    }
    set(x, y, z, A, false);
  };
  const wallRun = (x: number, z: number, y0: number, len: number, t: number): void => {
    for (let t2 = 0; t2 < len; t2++) {
      const wx = x + t2 - (len >> 1), wz = z + Math.round(Math.sin(t2 * 0.35) * 6);
      if (wx + 1 < x0 || wx - 1 > x1 || wz + 1 < z0 || wz - 1 > z1) continue;
      const wh = 5 + (((Math.sin(t2 * 0.5) + 1) * 3) | 0);
      for (let w1 = -1; w1 <= 1; w1++) for (let w2 = -1; w2 <= 1; w2++) {
        for (let dy = 1; dy <= wh; dy++) set(wx + w1, capY(y0 + dy), wz + w2, dy === wh ? A : t, false);
      }
    }
  };
  const monoliths = (x: number, z: number, y0: number): void => {
    for (let k = 0; k < 9; k++) {
      const px = x + ((k % 3) - 1) * 7 + ((R() * 3) | 0) - 1;
      const pz = z + (((k / 3) | 0) - 1) * 7 + ((R() * 3) | 0) - 1;
      const ph = 10 + ((R() * 14) | 0);
      if (px + 1 < x0 || px > x1 || pz + 1 < z0 || pz > z1) continue;
      for (let dy = 1; dy <= ph; dy++) { set(px, capY(y0 + dy), pz, S2, false); set(px + 1, capY(y0 + dy), pz + 1, S2, false); }
      set(px, capY(y0 + ph + 1), pz, A, false);
    }
  };
  // —— 布局（巨物级：占地 200+ 格、高 400+，直插云端）——
  const floaty = R() < 0.55;
  const baseY = floaty ? Math.min(H - 60, 280 + ((R() * 170) | 0)) : s.h + 1;
  if (floaty) {
    disc(s.x, baseY, s.z, 48, P);
    {
      const dxa = Math.max(-48, x0 - s.x), dxb = Math.min(48, x1 - s.x);
      const dza = Math.max(-48, z0 - s.z), dzb = Math.min(48, z1 - s.z);
      for (let dy = 1; dy <= 14; dy++) { // 底部倒锥
        const rr = 48 - dy * 3.4;
        for (let dx = dxa; dx <= dxb; dx++) for (let dz = dza; dz <= dzb; dz++) if (dx * dx + dz * dz <= rr * rr) set(s.x + dx, baseY - dy, s.z + dz, S2, false);
      }
    }
    for (const [dx, dz] of [[-34, 0], [34, 0], [0, -34], [0, 34]]) { // 四座分段落地桥墩
      const bxc = s.x + dx, bzc = s.z + dz;
      if (bxc + 4 < x0 || bxc - 4 > x1 || bzc + 4 < z0 || bzc - 4 > z1) continue; // 桥墩不在本区块
      const gh = heightAt(bxc, bzc);
      const pxa = Math.max(-2, x0 - bxc), pxb = Math.min(2, x1 - bxc);
      const pza = Math.max(-2, z0 - bzc), pzb = Math.min(2, z1 - bzc);
      const qa = Math.max(-4, x0 - bxc), qb = Math.min(4, x1 - bxc);
      const ra = Math.max(-4, z0 - bzc), rb = Math.min(4, z1 - bzc);
      for (let dy = gh + 1; dy < baseY; dy++) for (let px = pxa; px <= pxb; px++) for (let pz = pza; pz <= pzb; pz++) {
        if (Math.abs(px) !== 2 && Math.abs(pz) !== 2) continue;
        set(bxc + px, dy, bzc + pz, (dy - gh) % 42 === 0 ? A : P, false);
      }
      for (let px = qa; px <= qb; px++) for (let pz = ra; pz <= rb; pz++) for (let by = 1; by <= 3; by++)
        if (Math.max(Math.abs(px), Math.abs(pz)) <= 5 - by) set(bxc + px, gh + by, bzc + pz, S2, false);
    }
  } else {
    disc(s.x, s.h, s.z, 48, S2);
  }
  const elCount = 3 + ((R() * 3) | 0);
  for (let e = 0; e < elCount; e++) {
    const ex = s.x + ((R() * 220) | 0) - 110, ez = s.z + ((R() * 220) | 0) - 110;
    const kind = (R() * 5) | 0;
    const hh = 60 + ((R() * 240) | 0);
    if (kind === 0) tower(ex, ez, baseY, hh, 8 + ((R() * 12) | 0), P);
    else if (kind === 1) ringAt(ex, baseY + 30 + ((R() * 120) | 0), ez, 24 + ((R() * 32) | 0), S2);
    else if (kind === 2) dome(ex, baseY + 2, ez, 20 + ((R() * 24) | 0), P);
    else if (kind === 3) wallRun(ex, ez, baseY, 80 + ((R() * 80) | 0), S2);
    else monoliths(ex, ez, baseY);
  }
  // 中央主塔：最高可达 H-14，仰头望不到顶
  tower(s.x, s.z, baseY, Math.min(H - 14 - baseY, 180 + ((R() * 220) | 0)), 12 + ((R() * 12) | 0), P);
  // 塔底宝室（蜡烛 + 宝箱）
  set(s.x - 1, baseY + 1, s.z + 14, CANDLE, false);
  set(s.x + 1, baseY + 1, s.z + 14, CHEST, false);
}
/* —— 浮空大陆：半径 220-350 的巨型浮岛（投影 15 万-38 万），倒锥底部 + 瀑布垂落 + 顶部尖塔群 —— */
export function continentCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 41 + 23, rz * 41 + 24, SEED ^ 0xf10a);
  if (r > 0.05) return null;
  const x = rx * 448 + 64 + ((r * 7691) | 0) % 300;
  const z = rz * 448 + 64 + ((r * 6317) | 0) % 300;
  if (heightAt(x, z) <= SEA) return null;
  return { x, z, topY: Math.min(H - 24, 330 + ((r * 991) | 0) % 100), R: 220 + ((r * 3313) | 0) % 130 };
}
function stampContinent(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const R = s.R, topY = s.topY;
  const x0 = Math.max(s.x - R, cx * 16), x1 = Math.min(s.x + R, cx * 16 + 15);
  const z0 = Math.max(s.z - R, cz * 16), z1 = Math.min(s.z + R, cz * 16 + 15);
  if (x0 > x1 || z0 > z1) return;
  // 顶面（草）+ 表层（土/石），倒锥收分
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const dx = x - s.x, dz = z - s.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > R * R) continue;
    const hashv = hash2(x, z, SEED ^ 0xc0a1);
    set(x, topY, z, GRASS, false);
    for (let dy = 1; dy <= 3; dy++) set(x, topY - dy, z, DIRT, false);
    const depth = 4 + (hashv * 6 | 0) + (d2 / (R * R)) * 34; // 越靠边缘越薄
    for (let dy = 4; dy <= depth; dy++) set(x, topY - dy, z, STONE, false);
  }
  // 顶部尖塔群 + 荧石灯
  const R2 = mulberry32(SEED ^ (s.x * 31 + s.z));
  for (let k = 0; k < 6; k++) {
    const a = R2() * Math.PI * 2, d2 = R2() * R * 0.6;
    const px = Math.round(s.x + Math.cos(a) * d2), pz = Math.round(s.z + Math.sin(a) * d2);
    const ph = 24 + ((R2() * 56) | 0);
    for (let dy = 1; dy <= ph; dy++) { set(px, topY + dy, pz, QUARTZ, false); set(px + 1, topY + dy, pz + 1, QUARTZ, false); }
    set(px, topY + ph + 1, pz, GLOWSTONE, false);
  }
  // 中央石英神殿 + 宝箱
  for (let dx = -5; dx <= 5; dx++) for (let dz = -5; dz <= 5; dz++) {
    if (Math.abs(dx) !== 5 && Math.abs(dz) !== 5) continue;
    for (let dy = 1; dy <= 5; dy++) set(s.x + dx, topY + dy, s.z + dz, QUARTZ, false);
  }
  set(s.x, topY + 1, s.z + 5, AIR, false); set(s.x, topY + 2, s.z + 5, AIR, false);
  for (let dx = -5; dx <= 5; dx++) for (let dz = -5; dz <= 5; dz++) set(s.x + dx, topY + 6, s.z + dz, QUARTZ, false);
  set(s.x - 2, topY + 1, s.z - 2, CANDLE, false);
  set(s.x + 2, topY + 1, s.z + 2, CHEST, false);
  // 四道瀑布垂落地面（静态水柱）
  for (const [dx, dz] of [[R - 8, 0], [-R + 8, 0], [0, R - 8], [0, -R + 8]]) {
    const gy = heightAt(s.x + dx, s.z + dz);
    for (let dy = gy + 1; dy < topY; dy++) set(s.x + dx, dy, s.z + dz, WATER, false);
  }
  {
    // R43 顶部装饰：平台马赛克圆带 + 边缘尖顶群 + 高空悬浮晶块双环
    const PS = STYLES.prismatic;
    const cc2: StyleCtx = { set, capY: (y) => Math.min(H - 2, y), rng: () => hash2(s.x * 13 + 5, s.z * 3 - 7, SEED ^ 0xa0c) };
    mosaicBandRound(cc2, s.x, topY - 1, s.z, R - 2, PS);
    pinnacles(cc2, s.x, s.z, topY, R - 10, 6, 2, PS, cc2.rng);
    floatShards(cc2, s.x, topY + 70, s.z, R * 0.6, 16, DIAMOND_BLOCK, GLOWSTONE, cc2.rng);
    floatShards(cc2, s.x, topY + 140, s.z, R * 0.45, 12, AMETHYST_BLOCK, GLOWSTONE, cc2.rng);
  }
}
/* —— 水晶群阵：400×400 范围内 24-40 根巨型棱柱水晶（黑曜石/钻石/石英/铁随机）—— */
export function crystalCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 53 + 27, rz * 53 + 28, SEED ^ 0xc77a);
  if (r > 0.08) return null;
  const x = rx * 512 + 64 + ((r * 5387) | 0) % 384;
  const z = rz * 512 + 64 + ((r * 4217) | 0) % 384;
  if (heightAt(x, z) <= SEA + 2) return null;
  return { x, z, h: heightAt(x, z), sd: ((r * 1e9) | 0) ^ ((x * 17 + z) | 0) };
}
function stampCrystalField(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const R = mulberry32(s.sd);
  // R43 晶簇主题统一：此前五种材质随机混选（黑曜石柱与钻石柱混杂，审美割裂）——
  // 现统一为钻石主体 + 紫水晶次级 + 冰晶辅体（RNG 消费流不变，仅材质值替换）。
  const MATS = [DIAMOND_BLOCK, AMETHYST_BLOCK, ICE, QUARTZ, AMETHYST_BLOCK];
  const N = 24 + ((R() * 16) | 0);
  for (let k = 0; k < N; k++) {
    const ex = s.x + ((R() * 400) | 0) - 200, ez = s.z + ((R() * 400) | 0) - 200;
    // Consume the complete descriptor stream before the chunk intersection
    // test. Otherwise a chunk that misses an earlier crystal shifts the RNG
    // sequence and gets different later materials/heights.
    const mat = MATS[(R() * MATS.length) | 0];
    const gh = heightAt(ex, ez);
    const ph = 80 + ((R() * 120) | 0);
    const rad = 4 + ((R() * 5) | 0);
    const x0 = Math.max(ex - 10, cx * 16), x1 = Math.min(ex + 10, cx * 16 + 15);
    const z0 = Math.max(ez - 10, cz * 16), z1 = Math.min(ez + 10, cz * 16 + 15);
    if (x0 > x1 || z0 > z1) continue;
    // 收分棱柱（4×4 放大样本的圆截面）
    for (let dy = 0; dy < ph; dy++) {
      const rr = Math.max(1.5, Math.round(rad * (1 - dy / ph)));
      for (let dx = -rr; dx <= rr; dx++) for (let dz = -rr; dz <= rr; dz++) {
        if (dx * dx + dz * dz > rr * rr + 1) continue;
        set(ex + dx, gh + dy, ez + dz, mat, false);
      }
    }
    set(ex, gh + ph + 1, ez, GLOWSTONE, false); // 晶尖发光
    // R43 晶簇装饰：柱顶放射状水晶簇（独立 hash rng，不扰动主 RNG 流）
    const spCtx: StyleCtx = { set, capY: (y) => Math.min(H - 2, y), rng: () => hash2(ex * 7 + k, ez * 13 - k, SEED ^ 0xc7a) };
    crystalSpikes(spCtx, ex, gh + ph, ez, 5, 9, AMETHYST_BLOCK, GLOWSTONE, spCtx.rng);
  }
  // 场地空域：环绕晶柱群的悬浮晶块双环（壮观层次）
  const faCtx: StyleCtx = { set, capY: (y) => Math.min(H - 2, y), rng: () => hash2(s.x * 3 + 7, s.z * 5 - 11, SEED ^ 0xc7b) };
  floatShards(faCtx, s.x, s.h + 150, s.z, 130, 16, DIAMOND_BLOCK, GLOWSTONE, faCtx.rng);
  floatShards(faCtx, s.x, s.h + 240, s.z, 90, 12, AMETHYST_BLOCK, GLOWSTONE, faCtx.rng);
}
const bidx = (x: number, y: number, z: number): number => x + z * 16 + y * 256;

/* —— 青金石矿脉（官方 Lapis Lazuli Ore，minecraft.wiki/w/Lapis_Lazuli_Ore）——
 * 官方 Java 1.18+：每区块 2 次三角分布批次（Y −32..32，峰值 0）+ 4 次均匀批次
 * （Y −64..64，且不露出空气），每次矿脉大小 0-10。映射决策：官方 Y=0 → 本项目 y=28，
 * 官方 128 格高度带线性压缩到本项目矿石带 y 4..52（4 ≈ 基岩层之上、52 = 铜矿上限）——
 *   三角批次 → y 16..39（峰值 ≈28）；均匀批次 → y 4..52。
 * 算法：矿脉起点由哈希锚定在尝试所属区块内，随机游走 size 步（每步先落子再走 ±1），
 * 只替换石头（不覆盖既有矿石，历史煤/铁/钻石/金/铜/绿宝石输出逐位不变）；落子仅写
 * 本区块内的格子。跨区块一致性：扫描 3×3 邻域区块的尝试（游走 ≤10 步，2 区块外够不到），
 * 与树木同构。本函数必须与 worldgen.rs gen_terrain 末尾的青金石矿脉段逐式一致（盐 0x1a51..0x1a57）。 */
const LAPIS_VEIN_ATTEMPTS = 6; // 官方：2（三角批次）+ 4（均匀批次）
const LAPIS_VEIN_MAX_SIZE = 10; // 官方：0-10（floor(h*11) → 0..10，0 = 本次跳过）
function stampLapisVeins(data: Uint16Array, cx: number, cz: number): void {
  for (let acz = cz - 1; acz <= cz + 1; acz++) for (let acx = cx - 1; acx <= cx + 1; acx++) {
    for (let k = 0; k < LAPIS_VEIN_ATTEMPTS; k++) {
      const size = Math.floor(hash2(acx * 6 + k, acz * 6 - k, SEED ^ 0x1a51) * (LAPIS_VEIN_MAX_SIZE + 1));
      if (size === 0) continue;
      const lx = Math.floor(hash2(acx + k * 131, acz + k * 37, SEED ^ 0x1a52) * 16);
      const lz = Math.floor(hash2(acx + k * 53, acz + k * 71, SEED ^ 0x1a53) * 16);
      const yh = hash2(acx * 3 + k, acz * 3 - k, SEED ^ 0x1a54);
      const ly = k < 2
        ? 16 + Math.floor(yh * 12) + Math.floor(hash2(acx * 5 + k, acz * 5 - k, SEED ^ 0x1a55) * 12) // 三角分布（两个均匀 0..11 求和）
        : 4 + Math.floor(yh * 49); // 均匀分布 4..52
      let wx = acx * 16 + lx, wz = acz * 16 + lz, wy = ly;
      for (let s = 0; s < size; s++) {
        if ((wx >> 4) === cx && (wz >> 4) === cz && wy >= 1 && wy < H) {
          const i = bidx(wx & 15, wy, wz & 15);
          if (data[i] === STONE) data[i] = LAPIS_ORE;
        }
        const axis = Math.floor(hash2(s * 7 + acx, s * 13 + acz + k, SEED ^ 0x1a56) * 3);
        const dir = hash2(s * 17 + acz, s * 19 + acx - k, SEED ^ 0x1a57) < 0.5 ? -1 : 1;
        if (axis === 0) wx += dir; else if (axis === 1) wy += dir; else wz += dir;
      }
    }
  }
}

/* ==== R21（D613-642）奇观·远古时代巨构 ====
 * 布局参数全部 hash2 直推（无 RNG 流）：布局函数导出，stamp 与 horizon 远影剪影共享，
 * 远看形状与飞近实体精确一致。 —— */

/* —— 大金字塔群（吉萨式）：三座阶梯金字塔 + 狮身人面巨像，占地约 240×160 —— */
export interface GizaLayout { mx: number; mz: number; hMain: number; sx: number; sz: number; hSecond: number; tx: number; tz: number; hThird: number; spx: number; spz: number; sph: number }
export function gizaLayout(x: number, z: number): GizaLayout {
  const j = (s: number, m: number): number => ((hash2(x * 3 + s, z * 5 - s, SEED ^ 0x91a1) * m) | 0);
  return {
    mx: x, mz: z, hMain: 88 + j(1, 24),
    sx: x + 118 + j(2, 10), sz: z + 18 + j(3, 30), hSecond: 62 + j(4, 14),
    tx: x + 92 + j(5, 8), tz: z + 116 + j(6, 20), hThird: 46 + j(7, 12),
    spx: x - 86 - j(8, 8), spz: z + 6 + j(9, 24), sph: 12 + j(10, 5),
  };
}
export function gizaCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 53 + 25, rz * 53 + 26, SEED ^ 0x1a2b);
  if (r > 0.045) return null;
  const x = rx * 352 + 130 + ((r * 5417) | 0) % 90;
  const z = rz * 352 + 130 + ((r * 2311) | 0) % 90;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampGiza(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = gizaLayout(s.x, s.z);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  // 阶梯金字塔（每层高 2 收 1：top = ph - 2d），逐列裁剪到本区块
  const pyr = (px: number, pz: number, ph: number, tomb: boolean): void => {
    const hw = ph >> 1;
    const bx0 = Math.max(px - hw, x0), bx1 = Math.min(px + hw, x1);
    const bz0 = Math.max(pz - hw, z0), bz1 = Math.min(pz + hw, z1);
    if (bx0 > bx1 || bz0 > bz1) return;
    const gh = heightAt(px, pz);
    for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
      const d = Math.max(Math.abs(x - px), Math.abs(z - pz));
      const top = ph - 2 * d;
      if (top <= 0) continue;
      const fg = Math.min(heightAt(x, z), gh); // 塔基填到周边较低地表
      for (let y = fg + 1; y <= capY(gh + top); y++) {
        let t: number = SANDSTONE;
        if (y % 9 === 0) t = STONE_BRICKS;          // 层理条带
        if (d < 2 && top > ph - 6) t = GOLD_BLOCK;  // 镀金顶石
        set(x, y, z, t, false);
      }
    }
    // 主塔墓室：北面甬道（宽 4 高 6）直达塔心墓室 7×7×5（烛台 + 石棺宝箱）
    if (tomb) {
      for (let dy = 1; dy <= 6; dy++) for (let dz2 = 0; dz2 <= hw - 4; dz2++) for (let dx2 = -1; dx2 <= 2; dx2++)
        set(px + dx2, gh + dy, pz - hw + dz2, AIR, false);
      for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) for (let dy = 1; dy <= 5; dy++)
        set(px + dx, gh + dy, pz + dz, AIR, false);
      for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) set(px + dx, gh, pz + dz, SANDSTONE, false);
      set(px - 2, gh + 1, pz - 3, CANDLE, false); set(px + 2, gh + 1, pz - 3, CANDLE, false);
      set(px, gh + 1, pz, CHEST, false);
    }
  };
  pyr(L.mx, L.mz, L.hMain, true);
  pyr(L.sx, L.sz, L.hSecond, false);
  pyr(L.tx, L.tz, L.hThird, false);
  // 狮身人面巨像：面朝主塔（头在 +x 端），身躯 46×16、头 9×9×14、前爪前伸 18
  const spH = heightAt(L.spx, L.spz);
  for (let x = Math.max(L.spx - 23, x0); x <= Math.min(L.spx + 23, x1); x++) for (let z = Math.max(L.spz - 8, z0); z <= Math.min(L.spz + 8, z1); z++) {
    for (let y = spH + 1; y <= capY(spH + L.sph); y++) set(x, y, z, y > spH + L.sph - 2 ? QUARTZ : SANDSTONE, false);
  }
  const headX = L.spx + 15;
  for (let x = Math.max(headX - 4, x0); x <= Math.min(headX + 4, x1); x++) for (let z = Math.max(L.spz - 4, z0); z <= Math.min(L.spz + 4, z1); z++) {
    for (let y = spH + L.sph + 1; y <= capY(spH + L.sph + 14); y++) set(x, y, z, QUARTZ, false);
  }
  for (const dz of [-6, 6]) for (let x = Math.max(headX - 2, x0); x <= Math.min(headX + 20, x1); x++) {
    const pz2 = L.spz + dz;
    if (pz2 < z0 || pz2 > z1) continue;
    for (let y = spH + 1; y <= capY(spH + 8); y++) set(x, y, pz2, SANDSTONE, false);
  }
  // 神道：主塔 → 斯芬克斯，宽 6 砂岩铺面
  for (let x = Math.max(L.spx, x0); x <= Math.min(L.mx, x1); x++) {
    for (let z = Math.max(s.z - 3, z0); z <= Math.min(s.z + 3, z1); z++) {
      const gh = heightAt(x, z);
      set(x, gh, z, SANDSTONE, false);
    }
  }
  stampGizaCrypt(set, cx, cz, s); // R27-A 地下墓室群
  {
    // R43 赤陶装饰：沙地水晶簇群 + 陵上空域悬浮焰晶
    const TS = STYLES.terracotta;
    const gc: StyleCtx = { set, capY: (y) => Math.min(H - 2, y), rng: () => hash2(s.x * 7 + 9, s.z * 9 + 1, SEED ^ 0xa0d) };
    crystalSpikes(gc, s.x + 20, heightAt(s.x + 20, s.z + 20) + 1, s.z + 20, 5, 8, SANDSTONE, GLOWSTONE, gc.rng);
    crystalSpikes(gc, s.x - 24, heightAt(s.x - 24, s.z - 24) + 1, s.z - 24, 5, 8, SANDSTONE, GLOWSTONE, gc.rng);
    floatShards(gc, s.x, s.h + 90, s.z, 70, 12, GLAZED_BASE + 4, GLOWSTONE, gc.rng);
  }
}

/* —— 巴别塔：8 层阶梯平台 + 螺旋坡道 + 收分塔芯直插云顶（总高可达 H-12）—— */
export interface BabelLayout { base: number; hw0: number; layers: number; lh: number; step: number; coreR: number; coreTop: number }
export function babelLayout(x: number, z: number, gh: number): BabelLayout {
  const j = (s: number, m: number): number => ((hash2(x * 7 + s, z * 11 - s, SEED ^ 0xbabe) * m) | 0);
  const hw0 = 50 + j(1, 8);
  const coreR = 15 + j(2, 4);
  return { base: gh + 1, hw0, layers: 8, lh: 24, step: (hw0 - coreR) / 8, coreR, coreTop: H - 12 - j(3, 40) };
}
export function babelCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 59 + 27, rz * 59 + 28, SEED ^ 0x2b3c);
  if (r > 0.035) return null;
  const x = rx * 448 + 120 + ((r * 6151) | 0) % 200;
  const z = rz * 448 + 120 + ((r * 3833) | 0) % 200;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampBabel(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = babelLayout(s.x, s.z, s.h);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const bx0 = Math.max(s.x - L.hw0 - 4, x0), bx1 = Math.min(s.x + L.hw0 + 4, x1);
  const bz0 = Math.max(s.z - L.hw0 - 4, z0), bz1 = Math.min(s.z + L.hw0 + 4, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  const platTop = L.base + L.layers * L.lh - 1;
  const risePT = (platTop - L.base) / 6; // 螺旋坡道 6 圈，每圈升高
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    const dx = x - s.x, dz = z - s.z;
    const m = Math.max(Math.abs(dx), Math.abs(dz));
    const gh = heightAt(x, z);
    if (m <= L.hw0) { // 阶梯平台：层 i 占半径 [hw0-step(i+1), hw0-step*i]，实心收分
      const solids = Math.min(L.layers, Math.floor((L.hw0 - m) / L.step) + 1);
      const myTop = L.base + solids * L.lh - 1;
      for (let y = Math.min(gh, L.base - 2) + 1; y <= capY(Math.max(myTop, L.base)); y++) {
        const band = (y - L.base) % L.lh;
        let t: number = STONE_BRICKS;
        if (band >= L.lh - 2) t = LAPIS_BLOCK;   // 每层顶蓝釉饰带
        else if (band === 0) t = QUARTZ;         // 层间台面
        set(x, y, z, t, false);
      }
    }
    if (m < L.coreR) { // 塔芯：圆柱收分直插云顶
      const ch = L.coreTop - (L.base + L.layers * L.lh);
      const d = Math.sqrt(dx * dx + dz * dz);
      for (let y = L.base + L.layers * L.lh; y <= capY(L.coreTop); y++) {
        const rr = L.coreR * (1 - (y - L.base - L.layers * L.lh) / ch);
        if (rr < 0) break;
        if (d <= rr) set(x, y, z, d > rr - 1.5 && y % 14 === 0 ? LAPIS_BLOCK : STONE_BRICKS, false);
      }
    }
    // 螺旋坡道：贴外壁悬空石阶（宽 4），6 圈升至平台顶；第 k 圈半径固定，角度→高度连续
    const r = Math.hypot(dx, dz);
    const angN = (Math.atan2(dz, dx) + Math.PI) / (Math.PI * 2); // 0..1
    for (let k = 0; k < 6; k++) {
      const rT = L.hw0 - 1 - k * (L.layers * L.step / 6);
      if (Math.abs(r - rT) < 2.2) {
        const y = Math.floor(L.base + (angN + k) * risePT);
        if (y > gh + 1) set(x, capY(y), z, SANDSTONE, false);
        if ((x + z + y) % 7 === 0) set(x, capY(y + 1), z, GLOWSTONE, false);
        break;
      }
    }
  }
  set(s.x, capY(L.coreTop + 1), s.z, GLOWSTONE, false);
  set(s.x - 1, L.base + 1, s.z + L.hw0 - 2, CANDLE, false);
  set(s.x + 1, L.base + 1, s.z + L.hw0 - 2, CHEST, false);
  stampBabelChambers(set, cx, cz, s); // R27-A 层间宝室
  {
    // R43 通天塔装饰：核心顶檐口 + 空域悬浮焰晶双环（对角错落）
    const BS = STYLES.obsidian;
    const bc: StyleCtx = { set, capY, rng: () => hash2(s.x * 15 + 2, s.z * 13 - 5, SEED ^ 0xa0e) };
    cornice(bc, s.x, L.coreTop, s.z, 10, BS.trim, BS.secondary);
    floatShards(bc, s.x, L.coreTop + 50, s.z, 46, 12, OBSIDIAN, GLOWSTONE, bc.rng);
    floatShards(bc, s.x, L.coreTop + 110, s.z, 30, 10, GLAZED_BASE + 4, GLOWSTONE, bc.rng);
  }
}

/* —— 空中花园：五层梯台悬园（120×88 逐层收分）+ 柱廊 + 水渠瀑布 + 中央取水塔 —— */
export interface GardensLayout { base: number; rx0: number; rz0: number; layers: number; th: number; drx: number; drz: number; towerH: number }
export function gardensLayout(x: number, z: number, gh: number): GardensLayout {
  const j = (s: number, m: number): number => ((hash2(x * 13 + s, z * 17 - s, SEED ^ 0x6a9d) * m) | 0);
  return { base: gh + 1, rx0: 58 + j(1, 6), rz0: 42 + j(2, 5), layers: 5, th: 13, drx: 17 + j(3, 3), drz: 13 + j(4, 3), towerH: 84 + j(5, 18) };
}
export function gardensCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 61 + 29, rz * 61 + 30, SEED ^ 0x3c4d);
  if (r > 0.05) return null;
  const x = rx * 384 + 100 + ((r * 4721) | 0) % 180;
  const z = rz * 384 + 100 + ((r * 2927) | 0) % 180;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampGardens(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = gardensLayout(s.x, s.z, s.h);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const bx0 = Math.max(s.x - L.rx0 - 2, x0), bx1 = Math.min(s.x + L.rx0 + 2, x1);
  const bz0 = Math.max(s.z - L.rz0 - 2, z0), bz1 = Math.min(s.z + L.rz0 + 2, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  const ghTower = heightAt(s.x, s.z);
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    const dx = Math.abs(x - s.x), dz = Math.abs(z - s.z);
    const gh = heightAt(x, z);
    for (let i = 0; i < L.layers; i++) { // 逐层台体（实心）+ 台面
      const rx = L.rx0 - i * L.drx, rz = L.rz0 - i * L.drz;
      if (dx > rx || dz > rz) continue;
      const y0 = L.base + i * L.th, yTop = y0 + L.th - 1;
      if (yTop > capY(yTop)) continue;
      const isEdge = dx > rx - 2 || dz > rz - 2;
      for (let y = Math.min(gh, L.base - 1) + 1; y <= capY(yTop); y++) {
        let t: number = STONE_BRICKS;
        if (y === yTop && !isEdge) t = GRASS;   // 台面草皮
        else if (y === yTop) t = QUARTZ;        // 台缘亮石
        else if (y % 6 === 0) t = QUARTZ;
        set(x, y, z, t, false);
      }
      // 台缘柱廊：间隔 6 的 1×1 石柱高 7 + 顶横梁
      if ((dx === rx - 1 || dz === rz - 1) && (x + z) % 6 === 0 && dx > 2 && dz > 2) {
        for (let dy = 1; dy <= 7; dy++) set(x, capY(yTop + dy), z, QUARTZ, false);
        set(x, capY(yTop + 8), z, SANDSTONE, false);
      }
      // 台面水渠环（距缘 4）与灌木/花簇
      const cxr = rx - 4, czr = rz - 4;
      if ((dx === cxr || dz === czr) && dx <= cxr && dz <= czr) set(x, yTop, z, WATER, false);
      else if (dx < cxr - 2 && dz < czr - 2 && hash2(x, z, SEED ^ 0x67d1) < 0.10) set(x, capY(yTop + 1), z, LEAVES, true);
      else if (dx < cxr - 3 && dz < czr - 3 && hash2(x + 7, z - 3, SEED ^ 0x67d2) < 0.04) set(x, capY(yTop + 1), z, DANDELION, true);
    }
    // 中央取水塔：8×8 石壳 + 玻璃护管水芯，顶灯
    if (dx <= 4 && dz <= 4) {
      for (let y = ghTower + 1; y <= capY(ghTower + L.towerH); y++) {
        if (Math.max(dx, dz) === 4 || y === ghTower + 1) set(x, y, z, QUARTZ, false);
        else if (dx === 0 && dz === 0) set(x, y, z, y % 3 === 0 ? WATER : GLASS, false);
      }
      set(s.x, capY(ghTower + L.towerH + 1), s.z, GLOWSTONE, false);
    }
  }
  // 四边中点瀑布：顶层台缘垂落 + 落水小池
  for (let side = 0; side < 4; side++) {
    const wx = side === 0 ? s.x + L.rx0 - 3 : side === 1 ? s.x - L.rx0 + 3 : s.x;
    const wz = side === 2 ? s.z + L.rz0 - 3 : side === 3 ? s.z - L.rz0 + 3 : s.z;
    if (wx < x0 || wx > x1 || wz < z0 || wz > z1) continue;
    const topY = L.base + L.layers * L.th - 1;
    const gh = heightAt(wx, wz);
    for (let y = gh; y <= topY; y++) set(wx, y, wz, WATER, false);
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
      if (dx * dx + dz * dz > 10) continue;
      const px = wx + dx, pz = wz + dz;
      if (px < x0 || px > x1 || pz < z0 || pz > z1) continue;
      set(px, heightAt(px, pz), pz, WATER, false);
    }
  }
  {
    // R43 铜绿装饰：顶部平台马赛克带 + 樱花冠尖顶群 + 空域樱花碎瓣悬浮
    const VS = STYLES.verdigris;
    const gctx: StyleCtx = { set, capY: (y) => Math.min(H - 2, y), rng: () => hash2(s.x * 17 + 3, s.z * 19 + 7, SEED ^ 0xa0f) };
    const gTop = L.base + L.layers * L.th;
    mosaicBandRound(gctx, s.x, gTop, s.z, 40, VS);
    pinnacles(gctx, s.x, s.z, gTop + 1, 34, 4, 1, VS, gctx.rng);
    floatShards(gctx, s.x, gTop + 40, s.z, 60, 12, CHERRY_LEAVES, GLOWSTONE, gctx.rng);
  }
}

/* —— 方尖碑阵：砂岩神道 + 七对方尖碑 + 双端塔门 + 尽头圣碑 —— */
export interface ObeliskLayout { len: number; pairs: number; pyl: number; pylH: number; shrineH: number }
export interface ObeliskSpec { x: number; z: number; hgt: number }
export function obeliskLayout(x: number, z: number): ObeliskLayout {
  const j = (s: number, m: number): number => ((hash2(x * 19 + s, z * 23 - s, SEED ^ 0x0be1) * m) | 0);
  return { len: 160, pairs: 7, pyl: 70, pylH: 38 + j(1, 8), shrineH: 132 + j(2, 26) };
}
export function obeliskSpec(x: number, z: number, k: number): ObeliskSpec {
  const j = (s: number, m: number): number => ((hash2(x * 29 + k * 7 + s, z * 31 - s, SEED ^ 0x0be2) * m) | 0);
  return { x: x - 60 + k * 20, z: z, hgt: 52 + j(1, 64) };
}
export function obeliskCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 67 + 31, rz * 67 + 32, SEED ^ 0x4d5e);
  if (r > 0.06) return null;
  const x = rx * 288 + 80 + ((r * 5147) | 0) % 130;
  const z = rz * 288 + 80 + ((r * 3319) | 0) % 130;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampObelisk(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = obeliskLayout(s.x, s.z);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  // 神道：沿 x 轴 160×10 砂岩铺地（局部找平）
  for (let x = Math.max(s.x - L.len / 2, x0); x <= Math.min(s.x + L.len / 2, x1); x++) {
    for (let z = Math.max(s.z - 5, z0); z <= Math.min(s.z + 5, z1); z++) {
      const gh = heightAt(x, z);
      for (let y = gh; y <= capY(s.h); y++) set(x, y, z, (x + z) % 9 === 0 ? QUARTZ : SANDSTONE, false);
    }
  }
  // 七对方尖碑（z = ±12）：7×7 底座 + 3×3 碑身 + 金锥顶
  for (let k = 0; k < L.pairs; k++) {
    for (const side of [-12, 12]) {
      const sp = obeliskSpec(s.x, s.z + side, k);
      if (sp.x < x0 - 4 || sp.x > x1 + 4) continue;
      const gh = heightAt(sp.x, sp.z);
      for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++)
        for (let y = gh + 1; y <= gh + 3; y++) set(sp.x + dx, y, sp.z + dz, STONE_BRICKS, false);
      for (let y = gh + 4; y <= capY(gh + sp.hgt); y++) {
        const rem = gh + sp.hgt - y;
        const w2 = rem < 5 ? Math.max(0, (rem >> 1)) : 1;
        for (let dx = -w2; dx <= w2; dx++) for (let dz = -w2; dz <= w2; dz++)
          set(sp.x + dx, y, sp.z + dz, rem < 5 ? GOLD_BLOCK : QUARTZ, false);
      }
    }
  }
  // 双端塔门（pylon）：两塔 9×36 高对立，中门洞 9 宽，横梁 + 门顶灯
  for (const px of [s.x + L.pyl, s.x - L.pyl]) {
    const gh = heightAt(px, s.z);
    for (let dz = -18; dz <= 18; dz++) {
      if (Math.abs(dz) <= 4) continue;
      for (let dy = 1; dy <= L.pylH; dy++) for (let dx = -4; dx <= 4; dx++)
        set(px + dx, capY(gh + dy), s.z + dz, dy > L.pylH - 3 ? LAPIS_BLOCK : SANDSTONE, false);
      for (let dx = -4; dx <= 4; dx++) set(px + dx, capY(gh + L.pylH + 4), s.z + dz, SANDSTONE, false);
    }
    for (let dz = -18; dz <= 18; dz += 6) set(px, capY(gh + L.pylH + 5), s.z + dz, GLOWSTONE, false);
  }
  // 尽头圣碑（+x 端）：9×9 底座 + 5×5 碑身 L.shrineH + 金锥 + 顶灯
  const shx = s.x + 74;
  const ghS = heightAt(shx, s.z);
  for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++)
    for (let y = ghS + 1; y <= ghS + 4; y++) set(shx + dx, y, s.z + dz, STONE_BRICKS, false);
  for (let y = ghS + 5; y <= capY(ghS + L.shrineH); y++) {
    const rem = ghS + L.shrineH - y;
    const w2 = rem < 7 ? Math.max(0, (rem / 2) | 0) : 2;
    for (let dx = -w2; dx <= w2; dx++) for (let dz = -w2; dz <= w2; dz++)
      set(shx + dx, y, s.z + dz, rem < 7 ? GOLD_BLOCK : LAPIS_BLOCK, false);
  }
  set(shx, capY(ghS + L.shrineH + 1), s.z, GLOWSTONE, false);
  {
    // R43 黑曜装饰：碑身亮窗列 + 空域悬浮魔核双环
    const OS = STYLES.obsidian;
    const octx: StyleCtx = { set, capY, rng: () => hash2(s.x * 21 + 1, s.z * 23 - 9, SEED ^ 0xa01) };
    windowCol(octx, s.x, s.z, s.h + 30, s.h + 120, 6, OS.lamp, 9);
    floatShards(octx, s.x, s.h + 150, s.z, 40, 10, OBSIDIAN, GLOWSTONE, octx.rng);
    floatShards(octx, s.x, s.h + 210, s.z, 26, 8, IRON_BLOCK, GLOWSTONE, octx.rng);
  }
}

/* ==== R22（D643-672）奇观·古典时代巨构 ====
 * 布局函数导出共享（剪影=真实轮廓逐列投影）。 —— */

/* —— 帕特农巨神庙：3 层基座 + 8×17 多立克柱廊 + 内殿 + 两端山花，占地 130×70、总高 ~52 —— */
export interface ParthenonLayout { hw: number; hd: number; colH: number; pedH: number }
export function parthenonLayout(x: number, z: number): ParthenonLayout {
  const j = (s: number, m: number): number => ((hash2(x * 37 + s, z * 41 - s, SEED ^ 0x97a1) * m) | 0);
  return { hw: 64 + j(1, 4), hd: 34 + j(2, 3), colH: 22 + j(3, 3), pedH: 16 + j(4, 5) };
}
export function parthenonCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 71 + 33, rz * 71 + 34, SEED ^ 0x5e6f);
  if (r > 0.045) return null;
  const x = rx * 384 + 110 + ((r * 4861) | 0) % 160;
  const z = rz * 384 + 110 + ((r * 3517) | 0) % 160;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampParthenon(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = parthenonLayout(s.x, s.z);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const bx0 = Math.max(s.x - L.hw - 4, x0), bx1 = Math.min(s.x + L.hw + 4, x1);
  const bz0 = Math.max(s.z - L.hd - 4, z0), bz1 = Math.min(s.z + L.hd + 4, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  const gh = heightAt(s.x, s.z);
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    const dx = x - s.x, dz = z - s.z;
    const adx = Math.abs(dx), adz = Math.abs(dz);
    // 3 层基座（每层 2 高，逐层收 2）
    for (let step = 0; step < 3; step++) {
      const rx = L.hw - step * 2, rz = L.hd - step * 2;
      if (adx <= rx && adz <= rz) {
        const y0 = gh + 1 + step * 2;
        for (let y = y0; y < y0 + 2; y++) set(x, y, z, step === 2 ? QUARTZ : (adx > rx - 2 || adz > rz - 2 ? STONE_BRICKS : QUARTZ), false);
      }
    }
    const base = gh + 7; // 台面起算
    const edge = adx > L.hw - 6 || adz > L.hd - 6; // 柱廊带（外圈 6 格）
    const isCol = edge && ((adx % 8) <= 2 && (adz % 8) <= 2); // 柱位（8 格间距、3 格柱径）
    if (edge && isCol) {
      for (let y = base; y <= capY(base + L.colH); y++) set(x, y, z, QUARTZ, false);
      set(x, capY(base + L.colH + 1), z, STONE_BRICKS, false); // 方形柱头板
      set(x, capY(base + L.colH + 2), z, STONE_BRICKS, false);
    } else if (!edge) {
      // 内殿墙（矩形环：半宽/半深 = 柱廊内侧收 16）
      const iw = (L.hw - 16) >> 1, id = (L.hd - 16) >> 1;
      if (adx <= iw && adz <= id && (adx === iw || adz === id))
        for (let y = base; y <= capY(base + L.colH - 2); y++) set(x, y, z, STONE_BRICKS, false);
    }
    // 檐部环梁（全域 3 层）+ 两端山花三角楣（+x/-x 端向中心收分）
    if (adx <= L.hw && adz <= L.hd) {
      const ent = base + L.colH + 3;
      for (let y = base + L.colH + 1; y <= capY(ent); y++) set(x, y, z, QUARTZ, false);
      if (adx > L.hw - 10) {
        for (let y = ent + 1; y <= capY(ent + Math.max(0, L.pedH * (1 - adx / (L.hw + 1)))); y++) set(x, y, z, QUARTZ, false);
      }
    }
  }
  // 内殿雕像（雅典娜巨像：躯干 + 盾）与中央宝箱
  const ghc = heightAt(s.x, s.z);
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = 1; dy <= 12; dy++)
    set(s.x + dx, capY(ghc + 7 + dy), s.z + dz, GOLD_BLOCK, false);
  set(s.x, capY(ghc + 8), s.z + 4, CHEST, false);
  {
    // R43 圣辉装饰：山花檐口 + 柱廊灯带 + 空域悬浮
    const HS = STYLES.hallowed;
    const pctx: StyleCtx = { set, capY, rng: () => hash2(s.x * 25 + 3, s.z * 27 - 1, SEED ^ 0xa02) };
    cornice(pctx, s.x, ghc + 20, s.z, 26, HS.trim, HS.secondary);
    lampBand(pctx, s.x, ghc + 19, s.z, 26, HS.lamp, HS.main, 8);
    floatShards(pctx, s.x, ghc + 60, s.z, 46, 10, QUARTZ, HS.lamp, pctx.rng);
  }
}

/* —— 万神殿：矩形门廊 + 圆形主殿 + 半球穹顶（顶眼 oculus 开口），高 ~84 —— */
export interface PantheonLayout { portH: number; wallR: number; wallH: number; domeR: number }
export function pantheonLayout(x: number, z: number): PantheonLayout {
  const j = (s: number, m: number): number => ((hash2(x * 43 + s, z * 47 - s, SEED ^ 0xa7b2) * m) | 0);
  return { portH: 26 + j(1, 4), wallR: 40 + j(2, 3), wallH: 42 + j(3, 4), domeR: 36 + j(4, 3) };
}
export function pantheonCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 73 + 35, rz * 73 + 36, SEED ^ 0x6f70);
  if (r > 0.04) return null;
  const x = rx * 448 + 120 + ((r * 5927) | 0) % 200;
  const z = rz * 448 + 120 + ((r * 4129) | 0) % 200;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampPantheon(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = pantheonLayout(s.x, s.z);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const bx0 = Math.max(s.x - L.wallR - 30, x0), bx1 = Math.min(s.x + L.wallR + 6, x1);
  const bz0 = Math.max(s.z - L.wallR - 6, z0), bz1 = Math.min(s.z + L.wallR + 6, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  const gh = heightAt(s.x, s.z);
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz);
    // 圆形主殿：外墙厚 6（R..R-6），门廊在 -x 端（dx < -wallR）
    if (d <= L.wallR && d > L.wallR - 6) {
      const door = (dz >= -5 && dz <= 5 && dx < -L.wallR + 8 && dx > -L.wallR - 1);
      for (let y = gh + 1; y <= capY(gh + L.wallH); y++) { if (!door) set(x, y, z, QUARTZ, false); }
    } else if (d <= L.wallR) {
      // 主殿地面（大理石拼花：环带交替）
      set(x, gh, z, ((d | 0) % 6 < 3) ? QUARTZ : STONE_BRICKS, false);
    }
    // 门廊：-x 方向柱排 + 檐部 + 端山花
    if (dx < -L.wallR && dx >= -L.wallR - 26 && Math.abs(dz) <= L.wallR - 4) {
      const col = (Math.abs(dz) % 9) <= 2 && dx >= -L.wallR - 3; // 外缘 4 列柱带 + 纵向 9 格间距
      const ghc = heightAt(x, z);
      if (col) for (let y = ghc + 1; y <= capY(ghc + L.portH); y++) set(x, y, z, QUARTZ, false);
      else if (dx === -L.wallR - 1 || dx === -L.wallR - 13) for (let y = ghc + 1; y <= capY(ghc + L.portH); y++) set(x, y, z, AIR, false); // 廊间净空
      for (let y = ghc + L.portH + 1; y <= capY(ghc + L.portH + 4); y++) set(x, y, z, STONE_BRICKS, false); // 檐部
      if (dx >= -L.wallR - 8) { // 端山花
        const t = 1 - (Math.abs(dz) / (L.wallR - 4));
        for (let y = ghc + L.portH + 5; y <= capY(ghc + L.portH + 5 + t * 14); y++) set(x, y, z, QUARTZ, false);
      }
    }
    // 穹顶：球壳从墙顶起（壳厚 3，顶眼 oculus r=6 开口，内壳半径向下放大到 domeR）
    const topY = gh + L.wallH;
    if (d <= L.domeR) {
      for (let dy = 0; dy <= L.domeR; dy++) {
        const rr = Math.sqrt(Math.max(0, L.domeR * L.domeR - dy * dy)); // 内壳半径逐层收
        const dd = Math.hypot(dx, dz);
        if (dd <= rr && dd > rr - 3.2 && dy > 6) set(x, capY(topY + dy), z, dy > L.domeR - 8 ? BRICKS : QUARTZ, false);
        else if (dd <= rr && dy <= 6) set(x, capY(topY + dy), z, BRICKS, false); // 穹顶根环（实心厚）
      }
    }
  }
  const ghc = heightAt(s.x, s.z);
  set(s.x, capY(ghc + 1), s.z, CANDLE, false); set(s.x + 3, capY(ghc + 1), s.z + 3, CHEST, false);
  stampPantheonSanctum(set, cx, cz, s); // R27-B 地下圣所（含竖井，覆盖大厅中央蜡烛位）
  {
    // R43 圣辉装饰：穹顶鎏金冠 + 空域悬浮
    const HS = STYLES.hallowed;
    const qctx: StyleCtx = { set, capY, rng: () => hash2(s.x * 29 + 7, s.z * 31 + 3, SEED ^ 0xa03) };
    corniceRound(qctx, s.x, ghc + L.wallH, s.z, 16, HS.trim, HS.secondary);
    floatShards(qctx, s.x, ghc + L.wallH + 50, s.z, 40, 10, QUARTZ, HS.lamp, qctx.rng);
  }
}

/* —— 罗马大竞技场：椭圆环廊（160×130、四层拱券）+ 阶梯座位 + 沙地场地 + 地下通道 —— */
export interface ColosseumLayout { a: number; b: number; hgt: number; floorA: number; floorB: number }
export function colosseumLayout(x: number, z: number): ColosseumLayout {
  const j = (s: number, m: number): number => ((hash2(x * 51 + s, z * 53 - s, SEED ^ 0xb7c3) * m) | 0);
  return { a: 80 + j(1, 6), b: 64 + j(2, 5), hgt: 48 + j(3, 6), floorA: 50, floorB: 36 };
}
export function colosseumCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 79 + 37, rz * 79 + 38, SEED ^ 0x7081);
  if (r > 0.04) return null;
  const x = rx * 448 + 110 + ((r * 5987) | 0) % 220;
  const z = rz * 448 + 110 + ((r * 4231) | 0) % 220;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampColosseum(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = colosseumLayout(s.x, s.z);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const bx0 = Math.max(s.x - L.a - 4, x0), bx1 = Math.min(s.x + L.a + 4, x1);
  const bz0 = Math.max(s.z - L.b - 4, z0), bz1 = Math.min(s.z + L.b + 4, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  const gh = heightAt(s.x, s.z);
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    const dx = (x - s.x) / L.a, dz = (z - s.z) / L.b;
    const norm = Math.hypot(dx, dz); // 椭圆归一化半径
    if (norm > 1.06) continue;
    if (norm > 0.92) { // 外环廊（厚 ~12%）：四层拱券 + 层间环梁
      for (let y = gh + 1; y <= capY(gh + L.hgt); y++) {
        const band = (y - gh) % 13;
        const archZone = band >= 3 && band <= 9; // 层内拱洞带
        // 拱洞位置：按角度参数化（跨区块确定）
        const ang = Math.atan2(z - s.z, x - s.x);
        const hole = archZone && Math.abs(((ang / Math.PI + 1) * 42) % 3) < 1.15; // 周向 1/3 为洞
        if (!hole) set(x, y, z, y > gh + L.hgt - 2 ? QUARTZ : SANDSTONE, false);
      }
    } else if (norm > 0.45) { // 阶梯座位环（向场地逐层下降）
      const tier = Math.floor((norm - 0.45) / 0.47 * 14); // 14 排
      const ty = gh + 4 + tier * 3;
      for (let y = gh + 1; y <= capY(ty); y++) set(x, y, z, (y === ty) ? QUARTZ : STONE_BRICKS, false);
    } else { // 沙地场地 + 地下通道（十字沟）
      set(x, gh, z, SAND, false);
      if (Math.abs(x - s.x) <= 2 || Math.abs(z - s.z) <= 2) {
        for (let dy = 1; dy <= 6; dy++) set(x, gh + dy, z, dy === 6 ? QUARTZ : AIR, false); // 顶盖通道
      }
    }
  }
  stampColosseumHypogeum(set, cx, cz, s); // R27-B 地下斗兽通道网
  {
    // R43 铜绿装饰：竞技场顶部周期灯环 + 空域悬浮
    const VS = STYLES.verdigris;
    const lctx: StyleCtx = { set, capY, rng: () => hash2(s.x * 33 + 9, s.z * 37 - 3, SEED ^ 0xa04) };
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 20) {
      const lx = Math.round(s.x + Math.cos(a) * 58), lz = Math.round(s.z + Math.sin(a) * 58);
      set(lx, capY(s.h + L.hgt + 1), lz, VS.lamp, false);
    }
    floatShards(lctx, s.x, s.h + L.hgt + 40, s.z, 42, 12, COPPER_BLOCK, VS.lamp, lctx.rng);
  }
}

/* —— 引水渠：320 格跨、三层拱桥 + 顶部输水槽（恒定水面）—— */
export interface AqueductLayout { len: number; topY: number; pierGap: number }
export function aqueductLayout(x: number, z: number, gh: number): AqueductLayout {
  const j = (s: number, m: number): number => ((hash2(x * 57 + s, z * 59 - s, SEED ^ 0xc8d4) * m) | 0);
  return { len: 300 + j(1, 60), topY: gh + 38 + j(2, 8), pierGap: 24 };
}
export function aqueductCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 83 + 39, rz * 83 + 40, SEED ^ 0x8192);
  if (r > 0.05) return null;
  const x = rx * 320 + 90 + ((r * 5077) | 0) % 140;
  const z = rz * 320 + 90 + ((r * 4327) | 0) % 140;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampAqueduct(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = aqueductLayout(s.x, s.z, s.h);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const half = L.len / 2;
  const bx0 = Math.max(s.x - half, x0), bx1 = Math.min(s.x + half, x1);
  if (bx0 > bx1) return;
  const bz0 = Math.max(s.z - 8, z0), bz1 = Math.min(s.z + 8, z1);
  for (let x = bx0; x <= bx1; x++) {
    const rel = x - s.x;
    const pierPos = Math.abs(rel % L.pierGap) < 5 || Math.abs(rel % L.pierGap) > L.pierGap - 5; // 每 24 一墩（10 宽）
    for (let z = bz0; z <= bz1; z++) {
      const dz = z - s.z, adz = Math.abs(dz);
      if (adz > 5) continue;
      const gh = heightAt(x, z);
      // 桥墩（地面 → 顶）
      if (pierPos && adz <= 4) {
        for (let y = gh + 1; y <= capY(L.topY); y++) set(x, y, z, (y % 12 === 0) ? QUARTZ : STONE_BRICKS, false);
      }
      // 底层大拱（墩间、高 20）：拱腹曲线
      if (!pierPos && adz <= 3) {
        const spanT = Math.abs(rel % L.pierGap - L.pierGap / 2) / (L.pierGap / 2 - 5); // 0 中心 → 1 墩边
        const archTop = L.topY - 18;
        const soffit = archTop - 20 * Math.sqrt(Math.max(0, 1 - spanT * spanT)); // 半圆拱腹
        for (let y = Math.max(gh + 1, Math.floor(soffit)); y <= capY(archTop); y++) set(x, y, z, STONE_BRICKS, false);
      }
      // 上部：中拱带 + 水槽（跨墩连续）
      for (let y = L.topY - 12; y <= capY(L.topY - 7); y++) {
        const spanT = Math.abs(rel % 16 - 8) / 8;
        const mid = Math.abs(rel % 16 - 8) > 5.5; // 小墩
        const archTop = L.topY - 7;
        const soffit = archTop - 8 * Math.sqrt(Math.max(0, 1 - spanT * spanT));
        if (y >= soffit || mid) set(x, y, z, STONE_BRICKS, false);
      }
      // 顶水槽：壁 2 + 水面
      if (adz <= 3) {
        for (let y = L.topY - 6; y <= capY(L.topY - 1); y++) {
          if (adz === 3 || y === L.topY - 6) set(x, y, z, QUARTZ, false);
          else set(x, y, z, WATER, false);
        }
      }
    }
  }
  {
    // R43 铜绿装饰：水道沿线空域悬浮（水声灯影）
    const VS = STYLES.verdigris;
    const actx: StyleCtx = { set, capY, rng: () => hash2(s.x * 39 + 5, s.z * 41 + 9, SEED ^ 0xa05) };
    floatShards(actx, s.x, s.h + 60, s.z, L.len * 0.45, 16, COPPER_BLOCK, VS.lamp, actx.rng);
  }
}

/* —— 赫利俄斯青铜巨像：胯下可通行、举火炬，总高 ~90 —— */
export interface HeliosLayout { baseW: number; legH: number; bodyH: number; headH: number; total: number }
export function heliosLayout(x: number, z: number, gh: number): HeliosLayout {
  const j = (s: number, m: number): number => ((hash2(x * 61 + s, z * 63 - s, SEED ^ 0xd9e5) * m) | 0);
  const legH = 30 + j(1, 6), bodyH = 24 + j(2, 4), headH = 10 + j(3, 3);
  return { baseW: 20, legH, bodyH, headH, total: 4 + legH + bodyH + headH + 4 };
}
export function heliosCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 89 + 41, rz * 89 + 42, SEED ^ 0x92a3);
  if (r > 0.035) return null;
  const x = rx * 512 + 140 + ((r * 6131) | 0) % 230;
  const z = rz * 512 + 140 + ((r * 4519) | 0) % 230;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampHelios(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = heliosLayout(s.x, s.z, s.h);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const gh = heightAt(s.x, s.z);
  const bx0 = Math.max(s.x - L.baseW, x0), bx1 = Math.min(s.x + L.baseW, x1);
  const bz0 = Math.max(s.z - L.baseW, z0), bz1 = Math.min(s.z + L.baseW, z1);
  // 基座平台：白大理石 3 层
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    for (let dy = 1; dy <= 4; dy++) set(x, gh + dy, z, QUARTZ, false);
  }
  const bY = gh + 5;
  // 双腿（8×8、间距 14、胯下可通行）+ 胯梁
  for (const [lx, lz] of [[-7, 0], [7, 0]]) {
    for (let dx = lx - 4; dx <= lx + 4; dx++) for (let dz = lz - 4; dz <= lz + 4; dz++)
      for (let dy = 0; dy < L.legH; dy++) set(s.x + dx, capY(bY + dy), s.z + dz, (dy % 8 === 7) ? IRON_BLOCK : COPPER_BLOCK, false);
  }
  const hipY = bY + L.legH;
  for (let dx = -11; dx <= 11; dx++) for (let dz = -5; dz <= 5; dz++)
    for (let dy = 0; dy < 4; dy++) set(s.x + dx, capY(hipY + dy), s.z + dz, COPPER_BLOCK, false);
  // 躯干（14×10×bodyH）+ 胸甲纹（铁带）
  const bodyY = hipY + 4;
  for (let dx = -7; dx <= 7; dx++) for (let dz = -5; dz <= 5; dz++)
    for (let dy = 0; dy < L.bodyH; dy++) set(s.x + dx, capY(bodyY + dy), s.z + dz, (dy % 7 === 6) ? IRON_BLOCK : COPPER_BLOCK, false);
  // 右臂（+x 侧）上举火炬：臂柱斜向上 + GLOWSTONE 火炬
  const armY = bodyY + L.bodyH - 4;
  for (let dy = 0; dy < 10; dy++) for (let dx = 8; dx <= 11; dx++) {
    set(s.x + dx + (dy >> 2), capY(armY + dy), s.z - 1, COPPER_BLOCK, false);
    set(s.x + dx + (dy >> 2), capY(armY + dy), s.z, COPPER_BLOCK, false);
  }
  const torchY = armY + 10;
  for (let dy = 0; dy < 4; dy++) for (let dx = 12; dx <= 14; dx++) for (let dz = -1; dz <= 1; dz++)
    set(s.x + dx, capY(torchY + dy), s.z + dz, dy === 3 ? GLOWSTONE : IRON_BLOCK, false);
  // 左臂垂持长矛
  for (let dy = 0; dy < 14; dy++) for (let dx = 8; dx <= 10; dx++)
    set(s.x - dx, capY(bodyY + L.bodyH - 16 + dy), s.z, dy === 13 ? IRON_BLOCK : COPPER_BLOCK, false);
  // 头部 + 冠刺
  const headY = bodyY + L.bodyH;
  for (let dx = -5; dx <= 5; dx++) for (let dz = -5; dz <= 5; dz++)
    for (let dy = 0; dy < L.headH; dy++) set(s.x + dx, capY(headY + dy), s.z + dz, COPPER_BLOCK, false);
  for (let dx = -4; dx <= 4; dx += 2) set(s.x + dx, capY(headY + L.headH), s.z, GOLD_BLOCK, false);
  set(s.x, capY(headY + L.headH + 1), s.z, GLOWSTONE, false);
  {
    // R43 圣辉装饰：赫利俄斯冠冕放射金刺 + 空域悬浮
    const HS = STYLES.hallowed;
    const hctx: StyleCtx = { set, capY, rng: () => hash2(s.x * 43 + 7, s.z * 47 + 1, SEED ^ 0xa06) };
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
      const rx = Math.round(Math.cos(a) * 7), rz = Math.round(Math.sin(a) * 7);
      const hy = capY(headY + L.headH + 2 + (Math.sin(a) > 0 ? 0 : 2));
      set(s.x + rx, hy, s.z + rz, GOLD_BLOCK, false);
      set(s.x + rx + (rx > 0 ? 1 : -1), hy, s.z + rz + (rz > 0 ? 1 : -1), GOLD_BLOCK, false);
    }
    floatShards(hctx, s.x, headY + L.headH + 40, s.z, 40, 10, GOLD_BLOCK, GLOWSTONE, hctx.rng);
  }
}

/* ==== R23（D673-702）奇观·中世纪巨构 ==== */

/* —— 哥特大教堂：双塔尖 240+、中殿两坡顶、飞扶壁、彩窗带 —— */
export interface CathedralLayout { naveW: number; naveD: number; wallH: number; towerH: number; spireH: number; mastH: number }
export function cathedralLayout(x: number, z: number): CathedralLayout {
  const j = (s: number, m: number): number => ((hash2(x * 67 + s, z * 71 - s, SEED ^ 0xeaf1) * m) | 0);
  return { naveW: 30 + j(1, 6), naveD: 62 + j(2, 10), wallH: 34 + j(3, 6), towerH: 110 + j(4, 24), spireH: 50 + j(5, 14), mastH: 150 + j(6, 30) };
}
export function cathedralCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 97 + 43, rz * 97 + 44, SEED ^ 0xaf02);
  if (r > 0.04) return null;
  const x = rx * 400 + 110 + ((r * 5419) | 0) % 180;
  const z = rz * 400 + 110 + ((r * 4547) | 0) % 180;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampCathedral(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = cathedralLayout(s.x, s.z);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const hw = (L.naveW >> 1), hd = (L.naveD >> 1);
  const bx0 = Math.max(s.x - hw - 24, x0), bx1 = Math.min(s.x + hw + 24, x1);
  const bz0 = Math.max(s.z - hd - 14, z0), bz1 = Math.min(s.z + hd + 14, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  const gh = heightAt(s.x, s.z);
  const glassRow = (y: number): number | null => y % 8 === 3 ? WOOL_BLUE : y % 8 === 5 ? GLASS : null; // 彩窗带
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    const dx = x - s.x, dz = z - s.z, adx = Math.abs(dx), adz = Math.abs(dz);
    const ghc = heightAt(x, z);
    // 中殿墙（两侧 + 端面，厚 2，含彩窗带）
    if (adx <= hw + 1 && adz <= hd + 1) {
      const isWall = adx >= hw - 1 || adz >= hd - 1;
      if (isWall) {
        for (let y = ghc + 1; y <= capY(gh + L.wallH); y++) {
          const g = glassRow(y);
          set(x, y, z, g !== null && adx < hw && adz < hd ? g : (y % 11 === 0 ? MOSS_COBBLE : STONE_BRICKS), false);
        }
      }
      // 飞扶壁：外斜拱（自墙上部向外渐降）+ 外侧独立支柱
      if (adx > hw && adx <= hw + 10 && adz <= hd) {
        const ay = gh + L.wallH - 2 - (adx - hw) * 1.3;
        if (ay > ghc + 5) set(x, capY(Math.floor(ay)), z, STONE_BRICKS, false);
        if (adx === hw + 10 && (adz % 12) <= 1)
          for (let y = ghc + 1; y <= capY(gh + L.wallH - 12); y++) set(x, y, z, MOSS_COBBLE, false);
      }
      // 两坡屋顶：屋脊沿 z 轴
      if (adx <= hw + 3 && adz <= hd + 3) {
        const ridge = gh + L.wallH + hw * 0.9; // 坡度 ~42°
        const roofY = Math.floor(ridge - adx * 0.9);
        if (roofY > gh + L.wallH) {
          set(x, capY(roofY), z, adx <= 1 ? QUARTZ : STONE_BRICKS, false);
          if (adx === hw + 3) set(x, capY(roofY - 2), z, STONE_BRICKS, false); // 檐口
        }
      }
    }
    // 双塔（前立面 +z 端）：16×16 塔身 + 收分尖顶
    for (const tx of [-(hw + 10), hw + 10]) {
      const tdx = Math.abs(x - (s.x + tx)), tdz = Math.abs(z - (s.z - hd - 8));
      if (tdx <= 8 && tdz <= 8) {
        for (let y = ghc + 1; y <= capY(gh + L.towerH); y++) {
          const g = y > gh + L.towerH - 12 ? glassRow(y) : null; // 塔顶段彩窗
          set(x, y, z, g !== null ? g : (y % 11 === 0 ? MOSS_COBBLE : STONE_BRICKS), false);
        }
        for (let y = gh + L.towerH + 1; y <= capY(gh + L.towerH + L.spireH); y++) { // 尖顶收分锥
          const t = (gh + L.towerH + L.spireH - y) / L.spireH;
          const w = Math.max(0, Math.round(t * 6));
          if (tdx <= w && tdz <= w) set(x, y, z, (y === capY(gh + L.towerH + L.spireH)) ? GOLD_BLOCK : STONE_BRICKS, false);
        }
      }
    }
    // 中央十字主尖塔
    const mdx = Math.abs(dx), mdz = Math.abs(dz);
    if (mdx <= 6 && mdz <= 6) {
      for (let y = gh + L.wallH + 6; y <= capY(gh + L.wallH + 6 + L.mastH); y++) {
        const t = 1 - (y - gh - L.wallH - 6) / L.mastH;
        const w = Math.max(0, Math.round(t * 6));
        if (mdx <= w && mdz <= w) set(x, y, z, y === capY(gh + L.wallH + 6 + L.mastH) ? GOLD_BLOCK : STONE_BRICKS, false);
      }
    }
  }
  // 主入口大门（+z 端拱门）+ 内部宝箱
  const ghDoor = heightAt(s.x, s.z - hd);
  for (let dx = -3; dx <= 3; dx++) for (let dy = 1; dy <= 10; dy++)
    set(s.x + dx, capY(ghDoor + dy), s.z - hd, AIR, false);
  set(s.x, capY(ghDoor + 1), s.z - hd + 6, CHEST, false);
  stampCathedralCrypt(set, cx, cz, s); // R27-B 地下墓穴
  {
    // R43 圣辉装饰：塔尖顶群 + 空域悬浮
    const HS = STYLES.hallowed;
    const dctx: StyleCtx = { set, capY, rng: () => hash2(s.x * 51 + 3, s.z * 53 - 7, SEED ^ 0xa07) };
    pinnacles(dctx, s.x, s.z, s.h + 60, 24, 8, 2, HS, dctx.rng);
    floatShards(dctx, s.x, s.h + 110, s.z, 50, 12, QUARTZ, HS.lamp, dctx.rng);
  }
}

/* —— 长城：500 格蜿蜒巨墙 + 烽火台阵列 —— */
export interface WallLayout { len: number; wallH: number; towerGap: number }
export function wallLayout(x: number, z: number): WallLayout {
  const j = (s: number, m: number): number => ((hash2(x * 73 + s, z * 79 - s, SEED ^ 0xfb03) * m) | 0);
  return { len: 460 + j(1, 80), wallH: 13 + j(2, 4), towerGap: 60 };
}
export function wallCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 101 + 45, rz * 101 + 46, SEED ^ 0xb013);
  if (r > 0.06) return null;
  const x = rx * 448 + 130 + ((r * 5639) | 0) % 180;
  const z = rz * 448 + 130 + ((r * 4637) | 0) % 180;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampGreatWall(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = wallLayout(s.x, s.z);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const half = L.len / 2;
  const wx0 = Math.max(s.x - half, x0), wx1 = Math.min(s.x + half, x1);
  if (wx0 > wx1) return;
  const wallY = (wx: number): number => { // 墙体中心线 z：正弦蜿蜒
    const t = (wx - s.x) / half;
    return s.z + Math.round(Math.sin(t * Math.PI * 1.7) * 40 * Math.cos(t * Math.PI * 0.5 + 0.2));
  };
  for (let x = wx0; x <= wx1; x++) {
    const wz = wallY(x);
    const rel = x - s.x;
    const isTower = Math.abs(rel % L.towerGap) <= 7 || Math.abs(rel % L.towerGap) > L.towerGap - 8;
    for (let z = z0; z <= z1; z++) {
      const dz = Math.abs(z - wz);
      if (dz > (isTower ? 7 : 4)) continue;
      const gh = heightAt(x, z);
      if (isTower) { // 烽火台：14×14×24 + 顶楼灯
        for (let y = gh + 1; y <= capY(gh + 24); y++) {
          if (dz === 7 || y % 9 === 0 || (dz <= 1 && y >= gh + 20)) set(x, y, z, STONE_BRICKS, false);
        }
        for (let y = gh + 25; y <= capY(gh + 27); y++) if (dz <= 6) set(x, y, z, y === capY(gh + 27) ? GLOWSTONE : PLANKS, false);
      } else { // 墙体：宽 8 高 14 + 步道 + 垛口
        for (let y = gh + 1; y <= capY(heightAt(x, wz) + L.wallH); y++) set(x, y, z, y % 9 === 0 ? MOSS_COBBLE : STONE_BRICKS, false);
        const topY = heightAt(x, wz) + L.wallH;
        set(x, capY(topY + 1), z, dz <= 1 ? STONE_BRICKS : (dz === 4 ? ((x % 6 < 3) ? STONE_BRICKS : AIR) : AIR), false); // 步道 + 垛口
      }
    }
  }
}

/* —— 浮空城堡：浮岛要塞 + 垂落石桥（悬浮巨构，走 HZ_FLOAT 剪影）—— */
export interface SkyCastleLayout { R: number; floatY: number; keepH: number }
export function skycastleLayout(x: number, z: number, gh: number): SkyCastleLayout {
  const j = (s: number, m: number): number => ((hash2(x * 83 + s, z * 89 - s, SEED ^ 0x0c14) * m) | 0);
  return { R: 40 + j(1, 8), floatY: gh + 92 + j(2, 50), keepH: 46 + j(3, 10) };
}
export function skycastleCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 103 + 47, rz * 103 + 48, SEED ^ 0xc104);
  if (r > 0.05) return null;
  const x = rx * 352 + 100 + ((r * 5323) | 0) % 150;
  const z = rz * 352 + 100 + ((r * 4721) | 0) % 150;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampSkyCastle(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = skycastleLayout(s.x, s.z, s.h);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const bx0 = Math.max(s.x - L.R - 8, x0), bx1 = Math.min(s.x + L.R + 8, x1);
  const bz0 = Math.max(s.z - L.R - 8, z0), bz1 = Math.min(s.z + L.R + 8, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  // 浮岛：石盘 + 草面 + 倒锥底
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    const d = Math.hypot(x - s.x, z - s.z);
    if (d <= L.R) {
      for (let dy = 1; dy <= 7; dy++) set(x, capY(L.floatY + dy), z, dy === 7 ? GRASS : STONE_BRICKS, false);
      const cone = Math.max(1, (L.R - d) * 0.55);
      for (let dy = 1; dy <= Math.floor(cone); dy++) set(x, capY(L.floatY - dy), z, dy % 3 === 0 ? STONE : STONE_BRICKS, false);
    }
  }
  const keepTop = L.floatY + 7 + L.keepH;
  // 中央主堡（20×20×keepH）+ 城垛
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    const adx = Math.abs(x - s.x), adz = Math.abs(z - s.z);
    if (adx <= 10 && adz <= 10) {
      for (let dy = 8; dy <= 7 + L.keepH; dy++) {
        if (adx === 10 || adz === 10 || dy === 8) set(x, capY(L.floatY + dy), z, (dy % 9 === 0) ? MOSS_COBBLE : STONE_BRICKS, false);
        else if (dy === 7 + L.keepH && (adx === 9 || adz === 9)) set(x, capY(L.floatY + dy), z, (adx + adz + dy) % 4 < 2 ? STONE_BRICKS : AIR, false);
      }
    }
    // 四角塔（10×10×56 + 金顶尖）
    for (const [cx2, cz2] of [[-L.R + 8, -L.R + 8], [L.R - 8, -L.R + 8], [-L.R + 8, L.R - 8], [L.R - 8, L.R - 8]]) {
      const tdx = Math.abs(x - (s.x + cx2)), tdz = Math.abs(z - (s.z + cz2));
      if (tdx <= 5 && tdz <= 5) {
        for (let dy = 8; dy <= 7 + 56; dy++) {
          if (tdx === 5 || tdz === 5 || dy === 8) set(x, capY(L.floatY + dy), z, STONE_BRICKS, false);
        }
        const spire = L.floatY + 63 + (5 - Math.max(tdx, tdz)) * 3;
        set(x, capY(spire), z, Math.max(tdx, tdz) <= 1 ? GOLD_BLOCK : STONE_BRICKS, false);
      }
    }
    // 环形幕墙（R-6 圈，高 10 + 城垛）
    const d = Math.hypot(x - s.x, z - s.z);
    if (d <= L.R - 5 && d >= L.R - 8) {
      for (let dy = 8; dy <= 18; dy++) set(x, capY(L.floatY + dy), z, dy === 18 ? ((x + z) % 4 < 2 ? STONE_BRICKS : AIR) : STONE_BRICKS, false);
    }
  }
  set(s.x, capY(L.floatY + 9), s.z, CHEST, false);
  // 垂落石桥：从浮岛 -z 缘到地面（4 宽悬空石桥，坡度直落）
  for (let dz2 = 0; dz2 <= 130; dz2++) {
    const pz = s.z - L.R - dz2;
    const px = s.x;
    if (px < x0 || px > x1 || pz < z0 || pz > z1) continue;
    const y = Math.round(L.floatY * (1 - dz2 / 130) + heightAt(px, pz) * (dz2 / 130));
    for (let dx = -2; dx <= 2; dx++) {
      if (px + dx < x0 || px + dx > x1) continue;
      set(px + dx, capY(y), pz, (dx === -2 || dx === 2) && dz2 % 3 === 0 ? LOG : STONE_BRICKS, false); // 边梁 + 桥面
      if ((px + dx) % 4 === 0) set(px + dx, capY(y + 1), pz, AIR, false);
    }
    if (dz2 % 9 === 0) for (let dy = 1; dy <= Math.min(9, y - heightAt(px, pz)); dy++) set(px, capY(y - dy), pz, (dy % 3 === 0) ? STONE : STONE_BRICKS, false); // 桥墩
  }
}

/* —— 巨型风车群：5-8 座锥塔 + 十字巨翼 —— */
export interface WindmillLayout { count: number; spread: number }
export function windmillLayout(x: number, z: number): WindmillLayout {
  const j = (s: number, m: number): number => ((hash2(x * 91 + s, z * 97 - s, SEED ^ 0x1d25) * m) | 0);
  return { count: 5 + j(1, 4), spread: 60 + j(2, 40) };
}
export function windmillSpec(x: number, z: number, k: number): { x: number; z: number; hgt: number; blade: number } {
  const L = windmillLayout(x, z);
  const ang = k / L.count * Math.PI * 2;
  const j = (s: number, m: number): number => ((hash2(x * 29 + k * 11 + s, z * 31 - s, SEED ^ 0x1d26) * m) | 0);
  return { x: x + Math.round(Math.cos(ang) * L.spread) + j(3, 10) - 5, z: z + Math.round(Math.sin(ang) * L.spread) + j(4, 10) - 5, hgt: 62 + j(5, 22), blade: 20 + j(6, 8) };
}
export function windmillCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 107 + 49, rz * 107 + 50, SEED ^ 0xd126);
  if (r > 0.06) return null;
  const x = rx * 288 + 90 + ((r * 5147) | 0) % 110;
  const z = rz * 288 + 90 + ((r * 4327) | 0) % 110;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampWindmills(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = windmillLayout(s.x, s.z);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  for (let k = 0; k < L.count; k++) {
    const sp = windmillSpec(s.x, s.z, k);
    const gh = heightAt(sp.x, sp.z);
    const bx0 = Math.max(sp.x - 6, x0), bx1 = Math.min(sp.x + 6, x1);
    const bz0 = Math.max(sp.z - 6, z0), bz1 = Math.min(sp.z + 6, z1);
    if (bx0 > bx1 || bz0 > bz1) continue;
    for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
      const dx = x - sp.x, dz = z - sp.z;
      const d = Math.max(Math.abs(dx), Math.abs(dz));
      if (d <= 5) { // 锥塔：底 10 收分到 4
        for (let y = gh + 1; y <= capY(gh + sp.hgt); y++) {
          const t = 1 - (y - gh) / sp.hgt;
          const w = Math.max(2, Math.round(2 + t * 3));
          if (d <= w) set(x, y, z, y % 10 === 0 ? QUARTZ : STONE_BRICKS, false);
        }
        // 十字巨翼（+x 方向迎风）：4 叶板（长 blade、宽 3）
        const hubY = gh + sp.hgt - 4;
        for (let blade = 0; blade < 4; blade++) {
          const a = blade * Math.PI / 2;
          for (let r2 = 4; r2 < sp.blade; r2++) {
            const px = sp.x + 6 + Math.round(Math.cos(a) * r2 * 0.4);
            const py = Math.round(hubY + Math.sin(a) * r2);
            const pz = sp.z + Math.round(Math.cos(a) * r2 * 0.0);
            if (px < x0 || px > x1 || pz < z0 || pz > z1) continue;
            for (let w2 = -1; w2 <= 1; w2++) set(px, capY(py + w2), pz, r2 % 4 === 0 ? LOG : PLANKS, false);
          }
        }
        set(sp.x + 6, capY(hubY), sp.z, GLOWSTONE, false); // 轴心灯
      }
    }
  }
}

/* ==== R24（D703-732）奇观·近代工业巨构 ==== */

/* —— 巨型灯塔：220 高条纹锥塔 + 顶灯室 + 四向光柱 —— */
export interface LighthouseLayout { hgt: number; rBase: number; rTop: number }
export function lighthouseLayout(x: number, z: number, gh: number): LighthouseLayout {
  const j = (s: number, m: number): number => ((hash2(x * 107 + s, z * 109 - s, SEED ^ 0x2e36) * m) | 0);
  return { hgt: 200 + j(1, 40), rBase: 13 + j(2, 3), rTop: 7 + j(3, 2) };
}
export function lighthouseCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 113 + 51, rz * 113 + 52, SEED ^ 0xe237);
  if (r > 0.045) return null;
  const x = rx * 320 + 90 + ((r * 5381) | 0) % 140;
  const z = rz * 320 + 90 + ((r * 4561) | 0) % 140;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampLighthouse(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = lighthouseLayout(s.x, s.z, s.h);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const gh = heightAt(s.x, s.z);
  const bx0 = Math.max(s.x - L.rBase - 4, x0), bx1 = Math.min(s.x + L.rBase + 4, x1);
  const bz0 = Math.max(s.z - L.rBase - 4, z0), bz1 = Math.min(s.z + L.rBase + 4, z1);
  if (bx0 > bx1 || bz0 > bz1 || gh <= SEA) return;
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    const d = Math.hypot(x - s.x, z - s.z);
    // 收分圆塔：条纹带（12 层白 / 12 层黑）
    for (let y = gh + 1; y <= capY(gh + L.hgt); y++) {
      const t = (y - gh) / L.hgt;
      const rr = L.rBase * (1 - t) + L.rTop * t;
      if (d <= rr) set(x, y, z, ((y - gh) % 24) < 12 ? QUARTZ : COBBLE, false);
    }
    if (d <= L.rBase + 3) for (let y = gh + 1; y <= gh + 5; y++) set(x, y, z, STONE_BRICKS, false); // 岩座基台
  }
  const topY = gh + L.hgt;
  // 灯室：玻璃环 + GLOWSTONE 芯 + 砖顶
  for (let dx = -5; dx <= 5; dx++) for (let dz = -5; dz <= 5; dz++) {
    if (dx * dx + dz * dz > 30) continue;
    set(s.x + dx, capY(topY + 1), s.z + dz, IRON_BLOCK, false);
    for (let dy = 2; dy <= 6; dy++) {
      const edge = Math.max(Math.abs(dx), Math.abs(dz)) >= 4;
      set(s.x + dx, capY(topY + dy), s.z + dz, edge ? GLASS : GLOWSTONE, false);
    }
    set(s.x + dx, capY(topY + 7), s.z + dz, BRICKS, false);
  }
  // 四向光柱（水平伸出 30 格、截面 3×3）
  for (let dir = 0; dir < 4; dir++) {
    const [ux, uz] = dir === 0 ? [1, 0] : dir === 1 ? [-1, 0] : dir === 2 ? [0, 1] : [0, -1];
    for (let t2 = 6; t2 <= 30; t2++) {
      const px = s.x + ux * t2, pz = s.z + uz * t2;
      if (px < x0 || px > x1 || pz < z0 || pz > z1) continue;
      for (let w = -1; w <= 1; w++) set(px + (ux === 0 ? w : 0), capY(topY + 4), pz + (uz === 0 ? w : 0), t2 % 3 === 0 ? IRON_BLOCK : GLOWSTONE, false);
    }
  }
  set(s.x, capY(gh + 1), s.z, CHEST, false);
}

/* —— 工业巨厂：90×60 锯齿顶厂房 + 五烟囱阵 + 钢架带 —— */
export interface FactoryLayout { w: number; d: number; wallH: number; stackH: number }
export function factoryLayout(x: number, z: number): FactoryLayout {
  const j = (s: number, m: number): number => ((hash2(x * 127 + s, z * 131 - s, SEED ^ 0x3f47) * m) | 0);
  return { w: 90 + j(1, 10), d: 58 + j(2, 8), wallH: 28 + j(3, 6), stackH: 84 + j(4, 20) };
}
export function factoryCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 127 + 53, rz * 127 + 54, SEED ^ 0xf348);
  if (r > 0.045) return null;
  const x = rx * 448 + 130 + ((r * 5557) | 0) % 180;
  const z = rz * 448 + 130 + ((r * 4787) | 0) % 180;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampFactory(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = factoryLayout(s.x, s.z);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const hw = L.w >> 1, hd = L.d >> 1;
  const bx0 = Math.max(s.x - hw - 10, x0), bx1 = Math.min(s.x + hw + 10, x1);
  const bz0 = Math.max(s.z - hd - 10, z0), bz1 = Math.min(s.z + hd + 10, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  const gh = heightAt(s.x, s.z);
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    const dx = x - s.x, dz = z - s.z, adx = Math.abs(dx), adz = Math.abs(dz);
    const ghc = heightAt(x, z);
    if (adx <= hw && adz <= hd) { // 厂房：砖墙 + 钢立柱 + 锯齿顶
      const isWall = adx >= hw - 1 || adz >= hd - 1;
      if (isWall) {
        for (let y = ghc + 1; y <= capY(gh + L.wallH); y++) {
          const steel = (adx % 14 < 2) || (adz % 14 < 2);
          set(x, y, z, steel ? IRON_BLOCK : ((y % 10 === 0) ? IRON_BLOCK : BRICKS), false);
          if (y > gh + L.wallH - 8 && y < gh + L.wallH - 2 && !steel) set(x, y, z, GLASS, false); // 高窗带
        }
      } else {
        const sawTooth = Math.floor(((dx + hw) % 18) / 3);
        const roofY = gh + L.wallH + sawTooth * 2;
        for (let y = roofY; y <= capY(roofY + 2); y++) set(x, y, z, IRON_BLOCK, false);
        set(x, capY(gh + L.wallH - 1), z, (dx + dz) % 7 === 0 ? GLOWSTONE : STONE_BRICKS, false); // 厂内顶灯
      }
    }
    for (let k = 0; k < 5; k++) { // 五烟囱阵（-z…+z 侧后方一字排开）
      const sx = s.x - hw + 8 + k * 18, sz = s.z + hd + 6;
      const sdx = Math.abs(x - sx), sdz = Math.abs(z - sz);
      if (sdx <= 5 && sdz <= 5) {
        const gh2 = heightAt(sx, sz);
        for (let y = gh2 + 1; y <= capY(gh2 + L.stackH); y++) {
          const rr = 5 - Math.floor((y - gh2) / L.stackH * 2);
          if (Math.hypot(x - sx, z - sz) <= rr) set(x, y, z, (y % 16 === 0) ? IRON_BLOCK : BRICKS, false);
        }
        set(sx, capY(gh2 + L.stackH + 1), sz, GLOWSTONE, false);
      }
    }
  }
  set(s.x, capY(gh + 1), s.z, CHEST, false);
}

/* —— 悬索大桥：400 跨、双主塔 90 高、抛物主缆 + 吊杆 + 恒定桥面 —— */
export interface BridgeLayout { span: number; towerH: number; deckY: number }
export function bridgeLayout(x: number, z: number, gh: number): BridgeLayout {
  const j = (s: number, m: number): number => ((hash2(x * 137 + s, z * 139 - s, SEED ^ 0x4f58) * m) | 0);
  return { span: 380 + j(1, 60), towerH: 84 + j(2, 12), deckY: gh + 34 + j(3, 8) };
}
export function bridgeCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 131 + 55, rz * 131 + 56, SEED ^ 0x05a9);
  if (r > 0.05) return null;
  const x = rx * 448 + 140 + ((r * 5711) | 0) % 160;
  const z = rz * 448 + 140 + ((r * 4903) | 0) % 160;
  const h = heightAt(x, z);
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) }; // 允许跨海/跨谷（中心可在水边）
}
function stampBridge(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = bridgeLayout(s.x, s.z, s.h);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const half = L.span / 2;
  const bx0 = Math.max(s.x - half, x0), bx1 = Math.min(s.x + half, x1);
  if (bx0 > bx1) return;
  const bz0 = Math.max(s.z - 10, z0), bz1 = Math.min(s.z + 10, z1);
  const towerTop = L.deckY + L.towerH;
  for (let x = bx0; x <= bx1; x++) {
    const rel = x - s.x;
    const t = Math.abs(rel) / half; // 0 中心 → 1 端
    const nearTower = Math.abs(Math.abs(rel) - half * 0.3) < 6;
    for (let z = bz0; z <= bz1; z++) {
      const adz = Math.abs(z - s.z);
      if (adz > 5) continue;
      const gh = heightAt(x, z);
      if (nearTower && adz <= 6) { // 主塔（双柱 + 塔顶横梁带）
        for (let y = gh + 1; y <= capY(towerTop); y++) {
          const pier = (adz >= 4) || (y % 22 > 18 && y > L.deckY);
          if (pier || y <= gh + 6) set(x, y, z, (y % 14 === 0) ? QUARTZ : IRON_BLOCK, false);
        }
        set(x, capY(towerTop + 1), z, IRON_BLOCK, false);
      }
      if (adz <= 5) { // 桥面（恒定 deckY）+ 栏杆柱
        set(x, capY(L.deckY), z, adz >= 4 ? IRON_BLOCK : ((x + z) % 2 === 0 ? STONE_BRICKS : QUARTZ), false);
        if (adz === 5 && x % 5 === 0) set(x, capY(L.deckY + 1), z, IRON_BLOCK, false);
        if (nearTower && adz <= 2) for (let y = gh + 1; y < L.deckY; y++) set(x, y, z, (y % 12 === 0) ? QUARTZ : STONE_BRICKS, false); // 塔位桥墩
      }
      if (adz === 4) { // 主缆（抛物线）+ 每 6 格吊杆
        const cableY = towerTop - (towerTop - L.deckY - 2) * (t * t) * 0.92;
        set(x, capY(Math.round(cableY)), z, IRON_BLOCK, false);
        if (x % 6 === 0 && Math.abs(rel) < half * 0.94)
          for (let y = Math.round(cableY) + 1; y < L.deckY; y++) set(x, capY(y), z, IRON_BLOCK, false);
      }
    }
  }
  for (const ex of [s.x - half + 8, s.x + half - 8]) { // 两岸锚碇块
    const ghE = heightAt(ex, s.z);
    for (let dx = -5; dx <= 5; dx++) for (let dz = -6; dz <= 6; dz++)
      for (let y = ghE + 1; y <= capY(L.deckY); y++) set(ex + dx, y, s.z + dz, STONE_BRICKS, false);
  }
}

/* —— 飞艇坞：铁骨架锚塔 180 高 + 110 格气囊拱棚 —— */
export interface AirshipLayout { mastH: number; hangarL: number; hangarW: number; hangarH: number }
export function airshipLayout(x: number, z: number, gh: number): AirshipLayout {
  const j = (s: number, m: number): number => ((hash2(x * 149 + s, z * 151 - s, SEED ^ 0x16ba) * m) | 0);
  return { mastH: 170 + j(1, 30), hangarL: 110 + j(2, 20), hangarW: 34, hangarH: 36 + j(3, 6) };
}
export function airshipCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 139 + 57, rz * 139 + 58, SEED ^ 0x16cb);
  if (r > 0.045) return null;
  const x = rx * 448 + 140 + ((r * 5449) | 0) % 160;
  const z = rz * 448 + 140 + ((r * 4967) | 0) % 160;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampAirship(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = airshipLayout(s.x, s.z, s.h);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const gh = heightAt(s.x, s.z);
  const bx0 = Math.max(s.x - 14, x0), bx1 = Math.min(s.x + 14, x1);
  const bz0 = Math.max(s.z - 14, z0), bz1 = Math.min(s.z + 14, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    const d = Math.hypot(x - s.x, z - s.z);
    for (let y = gh + 1; y <= capY(gh + L.mastH); y++) { // 锚塔：环带腿 + 平台环 + 中芯灯柱
      const t = (y - gh) / L.mastH;
      const rr = 10 * (1 - t) + 3 * t;
      const leg = Math.abs(d - rr) < 1.6;
      const plat = (y - gh) % 40 < 3;
      if (leg || (plat && d <= rr + 3)) set(x, y, z, plat ? QUARTZ : IRON_BLOCK, false);
      if (d <= 2 && y % 12 === 0) set(x, y, z, GLOWSTONE, false);
    }
  }
  set(s.x, capY(gh + L.mastH + 1), s.z, GLOWSTONE, false);
  // 气囊拱棚：沿 x 轴 110 长、34 宽、36 高（拱顶肋 + 端墙开门洞）
  const hz0 = Math.max(s.z + 24, z0), hz1 = Math.min(s.z + 24 + L.hangarW, z1);
  const hcx = s.z + 24 + L.hangarW / 2;
  for (let x = Math.max(s.x - L.hangarL / 2, x0); x <= Math.min(s.x + L.hangarL / 2, x1); x++) {
    for (let z = hz0; z <= hz1; z++) {
      const dz = z - hcx;
      const ghc = heightAt(x, z);
      const isEnd = Math.abs(x - s.x) >= L.hangarL / 2 - 2;
      const rib = (x % 14 === 0) || isEnd;
      for (let dy = 1; dy <= L.hangarH; dy++) {
        const arch = Math.sqrt(Math.max(0, 1 - (dz / (L.hangarW / 2)) ** 2)) * (L.hangarH - 4);
        const near = Math.abs(dy - arch) < 2.2;
        if (rib && (near || dy === 1)) set(x, capY(ghc + dy), z, dy === 1 ? STONE_BRICKS : IRON_BLOCK, false);
        else if (isEnd && (near || dy <= 10)) set(x, capY(ghc + dy), z, (dy <= 10 && Math.abs(dz) <= 6 && x === s.x - L.hangarL / 2 + 1) ? AIR : QUARTZ, false);
        else if (dy === 1) set(x, capY(ghc + dy), z, STONE_BRICKS, false);
      }
    }
  }
  set(s.x, capY(gh + 1), s.z + 40, CHEST, false);
}

/* ==== R25（D733-762）奇观·现代未来巨构 ==== */

/* —— 超级摩天楼群：中央主塔顶格 480 + 四卫星塔 + 裙楼 —— */
export interface MegaTowerLayout { mainH: number; mainR: number; satH: number }
export function megatowerLayout(x: number, z: number, gh: number): MegaTowerLayout {
  const j = (s: number, m: number): number => ((hash2(x * 157 + s, z * 163 - s, SEED ^ 0x27dc) * m) | 0);
  return { mainH: Math.min(H - 32 - gh, 440 + j(1, 30)), mainR: 16 + j(2, 4), satH: 220 + j(3, 90) };
}
export function megatowerCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 167 + 59, rz * 167 + 60, SEED ^ 0x38ed);
  if (r > 0.04) return null;
  const x = rx * 448 + 140 + ((r * 5849) | 0) % 160;
  const z = rz * 448 + 140 + ((r * 5051) | 0) % 160;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampMegaTower(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = megatowerLayout(s.x, s.z, s.h);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const bx0 = Math.max(s.x - 60, x0), bx1 = Math.min(s.x + 60, x1);
  const bz0 = Math.max(s.z - 60, z0), bz1 = Math.min(s.z + 60, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  const gh = heightAt(s.x, s.z);
  const tower = (tx: number, tz: number, tr: number, th: number): void => {
    for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
      const d = Math.hypot(x - tx, z - tz);
      if (d > tr) continue;
      const ghc = Math.min(heightAt(x, z), gh);
      for (let y = ghc + 1; y <= capY(gh + th); y++) {
        const t = (y - gh) / th;
        const rr = tr * (1 - t * 0.35); // 微收分
        if (d <= rr) {
          const band = (y - gh) % 6;
          set(x, y, z, band === 0 ? QUARTZ : (d > rr - 2.2 ? GLASS : (band === 5 ? QUARTZ : AIR)), false); // 玻璃幕墙+分层梁
        }
      }
      set(tx, capY(gh + th + 1), tz, GLOWSTONE, false);
    }
  };
  tower(s.x, s.z, L.mainR, L.mainH); // 主塔
  for (const [ox, oz] of [[-34, -20], [36, -14], [-28, 32], [30, 34]]) tower(s.x + ox, s.z + oz, 10, L.satH); // 卫星塔
  // 裙楼（ podium 40×30×12 环玻璃）
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    const adx = Math.abs(x - s.x), adz = Math.abs(z - s.z);
    if (adx <= 40 && adz <= 30 && Math.hypot(x - s.x, z - s.z) > L.mainR + 2) {
      const ghc = Math.min(heightAt(x, z), gh);
      for (let y = ghc + 1; y <= capY(gh + 12); y++) {
        const edge = adx > 38 || adz > 28;
        set(x, y, z, edge && y % 6 === 0 ? IRON_BLOCK : (edge ? GLASS : STONE_BRICKS), false);
      }
    }
  }
}

/* —— 太空电梯锚塔：地面锚座到 H-4 + 顶部 360° 配重浮环 —— */
export interface ElevatorLayout { topY: number; ringR: number; ringY: number }
export function elevatorLayout(x: number, z: number, gh: number): ElevatorLayout {
  const j = (s: number, m: number): number => ((hash2(x * 173 + s, z * 179 - s, SEED ^ 0x49ee) * m) | 0);
  return { topY: Math.min(H - 4, gh + 460 + j(1, 40)), ringR: 54 + j(2, 10), ringY: Math.min(H - 14, gh + 440 + j(1, 40)) };
}
export function elevatorCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 173 + 61, rz * 173 + 62, SEED ^ 0x5aef);
  if (r > 0.035) return null;
  const x = rx * 448 + 150 + ((r * 5927) | 0) % 140;
  const z = rz * 448 + 150 + ((r * 5147) | 0) % 140;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampElevator(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = elevatorLayout(s.x, s.z, s.h);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const bx0 = Math.max(s.x - L.ringR - 6, x0), bx1 = Math.min(s.x + L.ringR + 6, x1);
  const bz0 = Math.max(s.z - L.ringR - 6, z0), bz1 = Math.min(s.z + L.ringR + 6, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  const gh = heightAt(s.x, s.z);
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz);
    // 锚座（24×24 基座 + 引桥平台）
    if (Math.max(Math.abs(dx), Math.abs(dz)) <= 12) {
      const ghc = Math.min(heightAt(x, z), gh);
      for (let y = ghc + 1; y <= capY(gh + 16); y++) set(x, y, z, y % 5 === 0 ? IRON_BLOCK : QUARTZ, false);
    }
    // 主缆（芯柱 4×4，贯穿至顶）
    if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) {
      for (let y = gh + 17; y <= capY(L.topY); y++) set(x, y, z, y % 18 === 0 ? GLOWSTONE : IRON_BLOCK, false);
    }
    // 环形配重（顶部水平巨环，管厚 7）+ 4 辐条
    const ringDy = Math.abs(d - L.ringR);
    if (ringDy < 3.5) {
      for (let y = capY(L.ringY - 3); y <= capY(L.ringY + 3); y++) set(x, y, z, (y === capY(L.ringY)) ? GLOWSTONE : IRON_BLOCK, false);
    }
    if ((Math.abs(dz) <= 1 || Math.abs(dx) <= 1) && d < L.ringR - 5) {
      for (let y = capY(L.ringY - 1); y <= capY(L.ringY + 1); y++) set(x, y, z, IRON_BLOCK, false);
    }
  }
  set(s.x, capY(gh + 17), s.z, CHEST, false);
}

/* —— 轨道巨环：浮空倾斜巨环（半径 180、管厚 8、整体沿 x 倾斜）—— */
export interface OrbitalLayout { y0: number; R: number; tilt: number; tube: number }
export function orbitalLayout(x: number, z: number, gh: number): OrbitalLayout {
  const j = (s: number, m: number): number => ((hash2(x * 181 + s, z * 191 - s, SEED ^ 0x6bfa) * m) | 0);
  return { y0: 250 + j(1, 70), R: 170 + j(2, 24), tilt: 0.22, tube: 8 };
}
export function orbitalCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 191 + 63, rz * 191 + 64, SEED ^ 0x7cfa);
  if (r > 0.045) return null;
  const x = rx * 512 + 180 + ((r * 6089) | 0) % 150;
  const z = rz * 512 + 180 + ((r * 5281) | 0) % 150;
  const h = heightAt(x, z);
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampOrbital(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = orbitalLayout(s.x, s.z, s.h);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const bx0 = Math.max(s.x - L.R - 8, x0), bx1 = Math.min(s.x + L.R + 8, x1);
  const bz0 = Math.max(s.z - L.R - 8, z0), bz1 = Math.min(s.z + L.R + 8, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    const dx = x - s.x, dz = z - s.z;
    const d = Math.hypot(dx, dz);
    const ringDy = Math.abs(d - L.R);
    if (ringDy < L.tube / 2 + 1) { // 环管（整体倾斜：环心高度随 dx 线性变化）
      const ringY = L.y0 + dx * L.tilt;
      for (let y = capY(Math.round(ringY - L.tube / 2)); y <= capY(Math.round(ringY + L.tube / 2)); y++) {
        // 管截面：距环心线 ≤ tube/2
        const tubeD = Math.hypot(d - L.R, y - ringY);
        if (tubeD <= L.tube / 2) set(x, y, z, (d | 0) % 11 === 0 ? QUARTZ : IRON_BLOCK, false);
      }
      // 对接舱（6 个等角度：沿径向伸出的玻璃舱体）
      const ang = Math.atan2(dz, dx);
      const seg = Math.round((ang / (Math.PI * 2) + 0.5) * 6);
      const segAng = (seg / 6 - 0.5) * Math.PI * 2;
      if (Math.abs(ang - segAng) < 0.02 && ringDy < 1.5) {
        const cy = Math.round(L.y0 + dx * L.tilt);
        const ux = dx / Math.max(1, d), uz = dz / Math.max(1, d);
        for (let w1 = 0; w1 <= 12; w1++) for (let w2 = -5; w2 <= 5; w2++) for (let dy = -6; dy <= 6; dy++) {
          set(x + Math.round(ux * w1) + Math.round(uz * w2), capY(cy + dy), z + Math.round(uz * w1) - Math.round(ux * w2), dy === 6 ? QUARTZ : GLASS, false);
        }
      }
    }
  }
}

/* —— 倒悬深渊城：高岩盘下垂 4 座倒锥巨塔（悬垂巨构）—— */
export interface InvertedLayout { y0: number; R: number; depths: number[] }
export function invertedLayout(x: number, z: number, gh: number): InvertedLayout {
  const j = (s: number, m: number): number => ((hash2(x * 193 + s, z * 197 - s, SEED ^ 0x8dab) * m) | 0);
  const depths = [150 + j(1, 40), 120 + j(2, 34), 170 + j(3, 30), 100 + j(4, 40)];
  return { y0: Math.min(H - 60, 300 + j(5, 60)), R: 52 + j(6, 8), depths };
}
export function invertedCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 197 + 65, rz * 197 + 66, SEED ^ 0x9dbc);
  if (r > 0.04) return null;
  const x = rx * 512 + 180 + ((r * 6151) | 0) % 150;
  const z = rz * 512 + 180 + ((r * 5407) | 0) % 150;
  const h = heightAt(x, z);
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}
function stampInverted(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const set = makeSet(data, cx, cz);
  const L = invertedLayout(s.x, s.z, s.h);
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const bx0 = Math.max(s.x - L.R - 4, x0), bx1 = Math.min(s.x + L.R + 4, x1);
  const bz0 = Math.max(s.z - L.R - 4, z0), bz1 = Math.min(s.z + L.R + 4, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    const dx = x - s.x, dz = z - s.z;
    const d = Math.hypot(dx, dz);
    // 顶岩盘（草面）+ 上方信标柱
    if (d <= L.R) {
      for (let dy = 1; dy <= 6; dy++) set(x, capY(L.y0 + dy), z, dy === 6 ? GRASS : STONE_BRICKS, false);
      const cone = Math.max(1, (L.R - d) * 0.4);
      for (let dy = 1; dy <= Math.floor(cone); dy++) set(x, capY(L.y0 - dy), z, STONE, false); // 盘底
    }
    // 4 座倒悬锥塔（盘缘内圈、向下收分）
    for (let k = 0; k < 4; k++) {
      const ang = k * Math.PI / 2 + Math.PI / 4;
      const tx = s.x + Math.round(Math.cos(ang) * L.R * 0.5), tz = s.z + Math.round(Math.sin(ang) * L.R * 0.5);
      const tdx = x - tx, tdz = z - tz;
      const td = Math.hypot(tdx, tdz);
      if (td > 15) continue;
      const depth = L.depths[k];
      for (let dy = 1; dy <= depth; dy++) {
        const rr = 15 * (1 - dy / depth);
        if (rr < 0.6) break;
        if (td <= rr) set(x, capY(L.y0 - dy), z, (dy % 9 === 0) ? QUARTZ : (td > rr - 2 ? GLASS : OBSIDIAN), false);
      }
      set(tx, capY(L.y0 - depth - 1), tz, GLOWSTONE, false); // 塔尖倒灯
    }
    // 中央倒立主塔（200 深收分锥）——整座城的核心悬垂体
    if (d <= 12) {
      for (let dy = 1; dy <= 200; dy++) {
        const rr = 12 * (1 - dy / 200);
        if (rr < 0.6) break;
        if (d <= rr) set(x, capY(L.y0 - dy), z, (dy % 16 === 0) ? GLOWSTONE : OBSIDIAN, false);
      }
    }
  }
}

/* —— R48-D1273 下界落格（genChunkData 的 NETHER_WORLD 分支）——
 * u8 数据区承载：区块网格（wasm/JS 双路径）/ 光照 BFS / 碰撞 SOLID 表都只认 u8（0-255 号段已满），
 * NETHERRACK(ext 842) 是注册表/物品身份（创造库放置 → Chunk.ext 旁表 + 池化渲染），
 * 地形落格用 STONE 承载网格语义（不透明、可支撑，与下界岩等价；边界见 docs/minecraft-alignment.md）。
 * 布局：y ≤ heightAt → 下界岩承载块；h < y ≤ SEA-2 → 岩浆海（LAVA 15 级自发光）；
 * 顶部 4 层基岩顶盖（H-4..H-1，官方下界顶基岩近似——天空光被顶盖阻断，下界以岩浆海与
 * 地表辉光岩照明）；地表随机辉光岩点缀（MAGMA_BLOCK 语义近似：发光 + 嵌在地表；
 * 禁 Math.random，用 hash2 确定性撒点）。 */
function genNetherTerrain(data: Uint16Array, cx: number, cz: number): void {
  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const x = cx * 16 + lx, z = cz * 16 + lz;
    const h = heightAt(x, z);
    for (let y = 0; y < H; y++) {
      let t = AIR;
      if (y >= H - 4) t = BEDROCK;
      else if (y <= h) t = STONE; // NETHERRACK(ext 842) 的 u8 承载块（见函数头注释）
      else if (y <= SEA - 2) t = LAVA;
      if (t) data[bidx(lx, y, lz)] = t;
    }
    // MAGMA 点缀：地表辉光岩（下界主要照明来源之一；5% 列密度）
    if (h + 1 < H - 4 && hash2(x, z, SEED ^ 0x1e80) < 0.05) data[bidx(lx, h, lz)] = GLOWSTONE;
  }
}

/* —— R53-D 末地结构布局（纯函数：genEndTerrain 逐列消费 + entities 消费生成点/龙回血）——
 * 官方依据：/w/End_Spike 出口门周围 10 根黑曜石柱（本项目 6 根、半径 40、3×3 截面、高 12-21）、
 * /w/End_city 岛缘紫珀塔楼（本项目 2 座、半径 72-106、5×5 实心塔 + 9×9 紫珀基座 + 顶缘 4 烛）。
 * 布局全部 hash2 直推（无 RNG 流、禁 Math.random），纯函数逐列判定 → 跨区块无缝（altar 同模式）。
 * 水晶（ext 848）不能进 u8 数据区——柱顶由 entities 在会话内运行时 setBlock（ensureEndExitGate 同模式）。 */
export interface EndPillar { x: number; z: number; topY: number }
export function endObsidianPillars(): EndPillar[] {
  const out: EndPillar[] = [];
  for (let k = 0; k < 6; k++) {
    const ang = (k / 6) * Math.PI * 2;
    const px = Math.floor(Math.cos(ang) * 40), pz = Math.floor(Math.sin(ang) * 40);
    const topY = 76 + ((hash2(px * 7 + k, pz * 13 - k, SEED ^ 0x53e1) * 10) | 0); // 柱顶 76..85（官方柱高不一近似）
    out.push({ x: px, z: pz, topY });
  }
  return out;
}
export interface EndCitySite { x: number; z: number; groundY: number; towerTop: number }
export function endCitySites(): EndCitySite[] {
  const out: EndCitySite[] = [];
  for (let k = 0; k < 2; k++) {
    const ang = hash2(k * 3 + 1, k * 7 + 3, SEED ^ 0x53e2) * Math.PI * 2;
    const r = 88 + ((hash2(k * 5 + 2, k * 11 + 5, SEED ^ 0x53e3) * 4) | 0) * 6; // 88..106（岛缘带）
    let x = Math.floor(Math.cos(ang) * r), z = Math.floor(Math.sin(ang) * r);
    let g = heightAt(x, z);
    if (g <= 2) { // 边缘溶蚀落空：沿同角度回退岛内重取（确定性，仍 hash2 驱动）
      const r2 = Math.max(72, r - 14);
      x = Math.floor(Math.cos(ang) * r2); z = Math.floor(Math.sin(ang) * r2);
      g = heightAt(x, z);
    }
    const towerTop = Math.min(H - 4, g + 9 + ((hash2(x, z, SEED ^ 0x53e4) * 5) | 0)); // 塔身高 9..13
    out.push({ x, z, groundY: g, towerTop });
  }
  return out;
}

/* —— 第12波：末地船（End Ship）——官方每座末地城旁一艘飞艇，船舱宝箱是鞘翅唯一来源。
 * 本项目在 1 号城（末地城 #0）外侧 14 格处生成一艘悬浮船，船体与塔顶同高（玩家从塔顶搭桥
 * 即可抵达）；船体用 SANDSTONE 承载紫珀（END 会话换装）、桅杆 OBSIDIAN、船灯 GLOWSTONE
 * 承载末地烛、船尾 CHEST（战利品经 chest.genLoot 的 end-ship 分支给鞘翅）。
 * 纯函数、hash2 确定性、禁 Math.random。 */
export interface EndShipSite { x: number; z: number; y: number; chestX: number; chestY: number; chestZ: number }
export function endShipSites(): EndShipSite[] {
  const city = endCitySites()[0];
  const ang = hash2(city.x * 3 + 7, city.z * 5 - 3, SEED ^ 0x5e11) * Math.PI * 2;
  const x = city.x + Math.round(Math.cos(ang) * 14), z = city.z + Math.round(Math.sin(ang) * 14);
  const y = Math.min(H - 8, city.towerTop); // 悬浮高度 = 塔顶（可搭桥）
  // 船尾宝箱（船体长轴沿 z：船头 +6 / 船尾 -6；宝箱在船尾内侧）
  return [{ x, z, y, chestX: x, chestY: y + 1, chestZ: z - 4 }];
}
/** 末地船宝箱判定（chest.genLoot 的 end-ship 战利品分支；距离 ≤3 视为同船）。 */
export function endShipChestAt(x: number, z: number): boolean {
  return endShipSites().some(s => Math.hypot(s.chestX - x, s.chestZ - z) <= 3);
}

/* —— 第12波：末地外岛（主岛半径 120 外的虚空群岛）——
 * 与主岛同一 heightAt 纯函数：cell 192 格、55% 概率成岛、半径 22..44、岛心距原点 ≥260
 * （与主岛 120 边缘留 ≥100 格虚空带）；岛面 50..70、边缘二次缓降。genEndTerrain 逐列消费
 * （h>0 列填末地石承载 + 5% 紫颂），因此外岛自动获得地形/植被，无需额外 stamp。
 * 折跃门目的地由 nearestOuterIsland 在门方向 320..900 格射线上选取（确定性）。 */
export interface EndOuterIsland { cx: number; cz: number; x: number; z: number; r: number; top: number }
export function endOuterIslandAt(cellX: number, cellZ: number): EndOuterIsland | null {
  const r0 = hash2(cellX * 97 + 13, cellZ * 89 + 7, SEED ^ 0xe0a1);
  if (r0 > 0.55) return null;
  const x = cellX * END_OUTER_CELL + 24 + ((hash2(cellX * 31 + 5, cellZ * 17 + 9, SEED ^ 0xe0a2) * (END_OUTER_CELL - 48)) | 0);
  const z = cellZ * END_OUTER_CELL + 24 + ((hash2(cellX * 23 + 11, cellZ * 37 + 3, SEED ^ 0xe0a3) * (END_OUTER_CELL - 48)) | 0);
  if (Math.hypot(x, z) < 260) return null; // 主岛虚空带保护
  const r = 22 + ((hash2(cellX * 41 + 7, cellZ * 43 + 13, SEED ^ 0xe0a4) * 22) | 0);
  const top = 50 + ((hash2(cellX * 53 + 17, cellZ * 59 + 19, SEED ^ 0xe0a5) * 20) | 0);
  return { cx: cellX, cz: cellZ, x, z, r, top };
}
export function endOuterIslandHeight(x: number, z: number): number {
  const gx = Math.floor(x / END_OUTER_CELL), gz = Math.floor(z / END_OUTER_CELL);
  let best = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const s = endOuterIslandAt(gx + dx, gz + dz);
    if (!s) continue;
    const d = Math.hypot(x - s.x, z - s.z);
    if (d >= s.r) continue;
    const edge = d / s.r;
    const n = fbm(x * 0.03 + 777, z * 0.03 - 777, 2, SEED ^ 0xe0a6) * 2.5 * (1 - edge);
    const h = s.top - edge * edge * 24 + n;
    if (h > 2 && h > best) best = h;
  }
  return best > 0 ? Math.floor(Math.min(200, best)) : 0;
}
/** 距 (tx,tz) 最近的外岛（范围为 ±cells 个 cell）；无岛返回 null。 */
export function nearestOuterIsland(tx: number, tz: number, cells = 3): EndOuterIsland | null {
  const gx = Math.floor(tx / END_OUTER_CELL), gz = Math.floor(tz / END_OUTER_CELL);
  let best: EndOuterIsland | null = null, bd = Infinity;
  for (let dz = -cells; dz <= cells; dz++) for (let dx = -cells; dx <= cells; dx++) {
    const s = endOuterIslandAt(gx + dx, gz + dz);
    if (!s) continue;
    const d = Math.hypot(s.x - tx, s.z - tz);
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}
/** 折跃门目的地：沿门方向 520 格取最近外岛中心，返回落点（岛心；高度由 heightAt 计算）。
 *  兜底：全方向搜不到（理论不可达，7×7 cell 内至少 20 岛）→ 返回主岛中心旁 8 格。 */
export function endGatewayDestination(siteX: number, siteZ: number): { x: number; z: number } {
  const ang = Math.atan2(siteZ, siteX);
  const tx = Math.round(Math.cos(ang) * 520), tz = Math.round(Math.sin(ang) * 520);
  const s = nearestOuterIsland(tx, tz, 3);
  if (s) return { x: s.x, z: s.z };
  return { x: Math.round(Math.cos(ang) * 8), z: Math.round(Math.sin(ang) * 8) };
}
/* 第12波：跨模块钩子（entities/redstone_ext/chest 经 globalThis 取，避免把外岛/船站点的
 * worldgen 依赖塞进全部契约的 worldgen 桩；本模块在游戏内先于三者求值）。
 * 契约环境若桩掉 worldgen，钩子缺失 → 调用方走无副作用兜底分支。 */
(globalThis as Record<string, unknown>).__mcEndGatewayDestination = endGatewayDestination;
(globalThis as Record<string, unknown>).__mcEndShipChestAt = endShipChestAt;

/* —— R52-D1432 末地落格（genChunkData 的 END_WORLD 分支）——
 * u8 数据区承载：END_STONE(ext 845) 是注册表/物品身份（同 NETHERRACK 842 模式），地形落格用
 * STONE 承载网格语义（不透明、可支撑），末地会话把承载块换装为末地石外观/掉落（见 blocks.ts）。
 * 布局：heightAt > 0 的列 y=0..h 实心（末地石承载），其余全 AIR（虚空，无顶底基岩——
 * 官方末地浮岛语义）；岛面 5% 列随机紫颂植物（TALL_GRASS 承载十字植物语义 + 末地会话换装，
 * 禁 Math.random，hash2 确定性撒点）；末地出口门体（PORTAL_GATE ext 844）不能进 u8 数据区，
 * 由 redstone_ext.ensureEndExitGate 在会话内惰性放置于世界中心。
 * R53 追加 stamp（同逐列口径）：黑曜石柱（OBSIDIAN u8）+ 末地城（SANDSTONE 承载紫珀 /
 * GLOWSTONE 承载末地烛——END 会话换装见 blocks.ts；水晶为 ext 848 运行时放置，不进数据区）。 */
function genEndTerrain(data: Uint16Array, cx: number, cz: number): void {
  const pillars = endObsidianPillars();
  const cities = endCitySites();
  const ships = endShipSites();
  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const x = cx * 16 + lx, z = cz * 16 + lz;
    const h = heightAt(x, z);
    if (h <= 0) continue; // 虚空列：整列 AIR（含 y=0——无底基岩）
    for (let y = 0; y <= h; y++) data[bidx(lx, y, lz)] = STONE; // END_STONE(ext 845) 的 u8 承载块
    // R53 黑曜石柱：3×3 截面从岛面到柱顶全 OBSIDIAN（柱底嵌入岛面；水晶由 entities 运行时放置柱顶）
    for (const p of pillars) {
      if (Math.abs(x - p.x) <= 1 && Math.abs(z - p.z) <= 1) {
        for (let y = h; y <= p.topY && y < H; y++) data[bidx(lx, y, lz)] = OBSIDIAN;
        break;
      }
    }
    // —— 第12波 末地城深化（同逐列 stamp 口径）——
    // 9×9 紫珀基座 + 7×7 一层大厅（空心，门/窗洞，内部宝箱）+ 5×5 二层塔（空心，窗洞，
    // 顶层平台 + 4 角末地烛 + 顶层宝箱）。全部 SANDSTONE 承载（END 会话换装紫珀/掉落 ext 849），
    // GLOWSTONE 承载末地烛（换装灯笼贴图，光照随 u8 保留）。
    for (const s of cities) {
      const ddx = x - s.x, ddz = z - s.z;
      const adx = Math.abs(ddx), adz = Math.abs(ddz);
      if (adx <= 4 && adz <= 4) {
        if (s.groundY < H) data[bidx(lx, s.groundY, lz)] = SANDSTONE; // 基座（紫珀承载）
        // 一层大厅 7×7：外墙环（max==3）+ 内部 5×5 空心 + 一层顶板（5×5）
        if (adx <= 3 && adz <= 3) {
          const ring = Math.max(adx, adz) === 3;
          if (ring) {
            const door = adz === 3 && adx === 0;
            const win = adx === 3 && adz === 1 || adz === 3 && adx === 1;
            for (let y = s.groundY + 1; y <= s.groundY + 3 && y < H; y++) {
              const hole = (door && y <= s.groundY + 2) || (win && y === s.groundY + 2);
              data[bidx(lx, y, lz)] = hole ? AIR : SANDSTONE;
            }
          } else {
            for (let y = s.groundY + 1; y <= s.groundY + 3 && y < H; y++) data[bidx(lx, y, lz)] = AIR; // 内部空腔
            if (s.groundY + 4 < H) data[bidx(lx, s.groundY + 4, lz)] = SANDSTONE; // 一层顶板
          }
        }
        // 二层塔 5×5：外墙环（max==2）+ 内部 3×3 空心 + 顶层平台 + 4 角烛
        if (adx <= 2 && adz <= 2) {
          const ring2 = Math.max(adx, adz) === 2;
          const top = Math.min(H - 2, s.towerTop);
          if (ring2) {
            const win2 = (adx === 2 && adz === 0) || (adz === 2 && adx === 0);
            for (let y = s.groundY + 5; y < top; y++) {
              if (y >= H) break;
              data[bidx(lx, y, lz)] = win2 && y === s.groundY + 7 ? AIR : SANDSTONE;
            }
          } else {
            for (let y = s.groundY + 5; y < top; y++) {
              if (y >= H) break;
              data[bidx(lx, y, lz)] = AIR;
            }
          }
          if (top < H) data[bidx(lx, top, lz)] = SANDSTONE; // 顶层平台
          if (adx === 2 && adz === 2 && top + 1 < H) data[bidx(lx, top + 1, lz)] = GLOWSTONE; // 4 角末地烛承载
        }
        // 一层大厅宝箱（塔心地面）/ 顶层宝箱（顶面中心旁 1 格）——CHEST 由 chest.ts 首次打开时填战利品
        if (ddx === 0 && ddz === 0 && s.groundY + 1 < H) data[bidx(lx, s.groundY + 1, lz)] = CHEST;
        if (ddx === 1 && ddz === 1 && s.towerTop + 1 < H) data[bidx(lx, s.towerTop + 1, lz)] = CHEST;
      }
    }
    // —— 第12波 末地船：悬浮船体（长轴 z，±6；半宽 ±2）+ 桅杆 + 帆 + 船灯 + 船尾宝箱 ——
    for (const s of ships) {
      const dxs = x - s.x, dzs = z - s.z;
      if (Math.abs(dxs) > 2 || Math.abs(dzs) > 6) continue;
      const sy = s.y;
      if (sy >= H) continue;
      data[bidx(lx, sy, lz)] = SANDSTONE; // 甲板/船底（紫珀承载）
      const endTaper = Math.abs(dzs) === 6 && Math.abs(dxs) > 0; // 首尾收窄
      if (endTaper) continue;
      const rim = Math.abs(dxs) === 2 || Math.abs(dzs) === 6;
      for (let y = sy + 1; y <= sy + 2 && y < H; y++) {
        data[bidx(lx, y, lz)] = rim ? SANDSTONE : AIR; // 船帮；内部空腔
      }
      if (dxs === 0 && dzs === 0) { // 桅杆 + 帆
        for (let y = sy + 1; y <= sy + 6 && y < H; y++) data[bidx(lx, y, lz)] = OBSIDIAN;
        for (let y = sy + 4; y <= sy + 5 && y < H; y++) for (const sx of [-1, 1]) {
          // 帆面留在桅杆两侧（不覆盖桅杆中心，保持 OBSIDIAN 竖杆结构）
          const px = lx + sx;
          if (px >= 0 && px < 16) data[bidx(px, y, lz)] = QUARTZ;
        }
      }
      if (Math.abs(dzs) === 6 && dxs === 0 && sy + 1 < H) data[bidx(lx, sy + 1, lz)] = GLOWSTONE; // 首尾船灯（末地烛承载）
      if (dzs === -4 && dxs === 0 && sy + 1 < H) data[bidx(lx, sy + 1, lz)] = CHEST; // 船尾宝箱（与 endShipSites.chestZ 同源）
    }
    if (h + 1 < H && data[bidx(lx, h + 1, lz)] === AIR && hash2(x, z, SEED ^ 0xe40c) < 0.05) data[bidx(lx, h + 1, lz)] = TALL_GRASS; // 紫颂植物承载（柱/城占位列不再撒）
  }
}

export function genChunkData(cx: number, cz: number): Uint16Array {
  const W = getW();
  const data = new Uint16Array(CHUNK * CHUNK * H); // 第0波：u16 方块 ID 全域
  if (W && !NETHER_WORLD && !END_WORLD) {
    data.set(W.genTerrain(cx, cz));
  } else if (NETHER_WORLD) {
    // R48 下界：wasm 内核无下界语义（rust height_at/gen_terrain 是自然世界公式）→ JS 落格。
    // worker 侧 NETHER_WORLD 恒 false（WorkerLocation 无页面查询串）不受影响；
    // 主线程核心区同步生成走本分支。下界不盖村庄/遗迹/出生圣地（overworld 结构语义）。
    genNetherTerrain(data, cx, cz);
    return data;
  } else if (END_WORLD) {
    // R52 末地：wasm 内核无末地语义 → JS 落格（worker 侧恒 false 同下界）；不盖 overworld 结构。
    genEndTerrain(data, cx, cz);
    return data;
  } else {
  // 高度缓存：预计算 18x18（含 ±1 边缘）列高，坡度判断不再重复采样噪声（性能 ×5）
  const hg = new Int16Array(18 * 18);
  for (let dz = -1; dz <= 16; dz++) for (let dx = -1; dx <= 16; dx++) {
    hg[(dx + 1) + (dz + 1) * 18] = heightAt(cx * 16 + dx, cz * 16 + dz);
  }
  const H2 = (x: number, z: number): number => hg[(x + 1) + (z + 1) * 18]; // 本地坐标 -1..16
  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const x = cx * 16 + lx, z = cz * 16 + lz;
    const h = H2(lx, lz);
    const bio = biomeAt(x, z);
    const beach = h >= SEA - 1 && h <= SEA + 1 && bio !== 'swamp';
    // 陡坡露崖（参考图1）：坡度大处露出泥土/石头
    const slope = Math.max(
      Math.abs(H2(lx + 1, lz) - h), Math.abs(H2(lx - 1, lz) - h),
      Math.abs(H2(lx, lz + 1) - h), Math.abs(H2(lx, lz - 1) - h)
    );
    for (let y = 0; y < H; y++) {
      let t = AIR;
      if (y === 0) t = BEDROCK;
      else if (y < h - 2) {
        t = STONE;
        // 矿石分布（越深越稀有）
        if (y > 3 && y < h - 4) {
          if (hash2(x + y * 57, z + y * 131, SEED ^ 0xa11) < 0.012) t = COAL_ORE;
          else if (y < 30 && hash2(x + y * 91, z + y * 47, SEED ^ 0xfe7) < 0.009) t = IRON_ORE;
          else if (y < 14 && hash2(x + y * 23, z + y * 69, SEED ^ 0xd1a) < 0.004) t = DIAMOND_ORE;
          // 新增矿石（else-if 链固定顺序：前三条历史分支不动 → 煤/铁/钻石逐格输出与旧版完全一致；
          // 新矿只把原本的石头换成矿，纯增量、确定性同种子）
          else if (y < 20 && hash2(x + y * 37, z + y * 89, SEED ^ 0x60d7) < 0.0035) t = GOLD_ORE;                    // 金矿：深层（y<20）稀有
          else if (y < 52 && hash2(x + y * 73, z + y * 29, SEED ^ 0xc0de) < 0.011) t = COPPER_ORE;                   // 铜矿：中浅层（y<52）常见
          else if (h >= 96 && y > h - 40 && hash2(x + y * 19, z + y * 53, SEED ^ 0x3e3d) < 0.002) t = EMERALD_ORE;   // 绿宝石：高山（地表 h≥96）单块极稀有
          // R9-A 红石矿石：官方 y<16 的深层矿（每区块 8 个矿脉的折算密度），追加在链尾 → 既有矿石逐格输出不变
          else if (y < 16 && hash2(x + y * 43, z + y * 71, SEED ^ 0x7ed5) < 0.012) t = REDSTONE_ORE;
        }
      }
      else if (y < h) t = beach ? SAND : DIRT;
      else if (y === h) {
        if (h >= 140) t = SNOW; // 高山雪顶
        else if (h >= 96) t = STONE; // 高山岩壁
        else if (h < SEA || beach) t = SAND;
        else if (bio === 'snow') t = SNOW;
        else if (bio === 'swamp') t = slope >= 3 ? DIRT : GRASS_SWAMP;
        else if (bio === 'jungle') t = slope >= 5 ? STONE : slope >= 3 ? DIRT : GRASS_JUNGLE;
        else t = slope >= 5 ? STONE : slope >= 3 ? DIRT : GRASS;
      }
      else if (y <= SEA) t = (bio === 'snow' && y === SEA) ? ICE : WATER;
      if (t) data[bidx(lx, y, lz)] = t;
    }
    // 植被（按群系）：矮草 / 蒲公英 / 玫瑰 + Day8 染料花
    const surface = data[bidx(lx, h, lz)];
    if (bio !== 'snow' && (surface === GRASS || surface === GRASS_SWAMP || surface === GRASS_JUNGLE) && !treeAt(x, z)) {
      const dense = bio === 'jungle' ? 0.2 : bio === 'swamp' ? 0.15 : 0.09;
      const r = hash2(x, z, SEED ^ 0x77aa);
      if (r < dense) data[bidx(lx, h + 1, lz)] = TALL_GRASS;
      else if (r < dense + 0.009) {
        // 花带（仍占草地列 0.9%，与旧版同带不扩密）：非丛林按新盐值把 6 种花切分。
        // 官方（wiki/w/Flower）：平原随机抽取「蒲公英（更多）/虞美人/蓝色花美草/滨菊/矢车菊」，
        // 绛紫花属花森林——本项目无花森林群系，按任务口径并入草地花带；丛林沿用既有「只出蒲公英」。
        if (bio === 'jungle') data[bidx(lx, h + 1, lz)] = DANDELION;
        else {
          const fr = hash2(x, z, SEED ^ 0xf70a);
          data[bidx(lx, h + 1, lz)] =
            fr < 0.32 ? DANDELION : fr < 0.56 ? POPPY : fr < 0.68 ? ALLIUM :
            fr < 0.80 ? CORNFLOWER : fr < 0.90 ? AZURE_BLUET : OXEYE_DAISY;
        }
      }
    }
    // 甘蔗（官方 Sugar Cane 生成：支撑块为沙/草类，且「水平 4 邻与支撑块同层」有水；
    // patch 高度 2(11/18)/3(5/18)/4(2/18)，主群系 1/6 区块一 patch → 折算 eligible 列概率 0.12）。
    // 与 worldgen.rs gen_terrain 甘蔗段逐式一致（盐 0xca1e/0xca1f）。
    if ((surface === SAND || surface === GRASS || surface === GRASS_SWAMP || surface === GRASS_JUNGLE)
      && data[bidx(lx, h + 1, lz)] === AIR && h <= SEA && h + 5 < H && hash2(x, z, SEED ^ 0xca1e) < 0.12) {
      const adjWater = H2(lx + 1, lz) < h || H2(lx - 1, lz) < h || H2(lx, lz + 1) < h || H2(lx, lz - 1) < h;
      if (adjWater) {
        const hh = hash2(x, z, SEED ^ 0xca1f);
        const hgt = hh < 11 / 18 ? 2 : hh < 16 / 18 ? 3 : 4; // 官方 2/3/4 高分布（11/18, 5/18, 2/18）
        for (let i = 1; i <= hgt; i++) data[bidx(lx, h + i, lz)] = SUGAR_CANE;
      }
    }
    // 野生南瓜（官方 Pumpkin：草方块上随机 patch，每区块 1/300 概率 → 折算列概率 0.00015；
    // 仅无植被的草面（官方 "grass blocks with air above, clear of any plants"）。
    if (hash2(x, z, SEED ^ 0xc0f1) < 0.00015
      && (surface === GRASS || surface === GRASS_SWAMP || surface === GRASS_JUNGLE)
      && data[bidx(lx, h + 1, lz)] === AIR && h + 1 < H) {
      data[bidx(lx, h + 1, lz)] = PUMPKIN;
    }
    // 野生西瓜（官方 Melon 仅 jungle 以 patch 生成——丛林草地低频单块近似；其余群系不生成 = 官方边界）。
    if (bio === 'jungle' && surface === GRASS_JUNGLE
      && data[bidx(lx, h + 1, lz)] === AIR && h + 1 < H && hash2(x, z, SEED ^ 0xc0f2) < 0.0005) {
      data[bidx(lx, h + 1, lz)] = MELON;
    }
  }
  // trees (scan with margin so canopies cross chunk borders deterministically)
  for (let tz = cz * 16 - 3; tz < cz * 16 + 19; tz++) for (let tx = cx * 16 - 3; tx < cx * 16 + 19; tx++) {
    const th = treeAt(tx, tz);
    if (!th) continue;
    const hh = heightAt(tx, tz);
    const set: BlockSetter = (wx, wy, wz, t, onlyAir) => {
      if (((wx >> 4) !== cx) || ((wz >> 4) !== cz) || wy < 0 || wy >= H) return;
      const i = bidx(wx & 15, wy, wz & 15);
      if (onlyAir && data[i] !== AIR) return;
      data[i] = t;
    };
    set(tx, hh, tz, DIRT, false);
    for (let i = 1; i <= th; i++) set(tx, hh + i, tz, LOG, false);
    for (let dy = th - 3; dy <= th + 1; dy++) {
      const r = dy <= th - 1 ? 2 : 1;
      for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
        if (dx === 0 && dz === 0 && dy <= th) continue;
        if (dy === th + 1 && Math.abs(dx) + Math.abs(dz) > 1) continue;
        if (Math.abs(dx) === r && Math.abs(dz) === r && r === 2 && hash2(tx + dx, tz + dz + dy * 31, SEED) < 0.5) continue;
        set(tx + dx, hh + dy, tz + dz, LEAVES, true);
      }
    }
  }
  // 青金石矿脉（在树木之后、结构之前：只替换石头，与 WASM 内核逐式一致）
  stampLapisVeins(data, cx, cz);
  }
  const villageSpacing = FANTASY_WORLD ? 160 : 128;
  // 村庄（在树木之后生成，可覆盖树木）
  for (let rz2 = Math.floor((cz * 16 - 24) / villageSpacing); rz2 <= Math.floor((cz * 16 + 40) / villageSpacing); rz2++)
    for (let rx2 = Math.floor((cx * 16 - 24) / villageSpacing); rx2 <= Math.floor((cx * 16 + 40) / villageSpacing); rx2++) {
      const v = villageCenter(rx2, rz2);
      if (v) stampVillage(data, cx, cz, v);
    }
  // 文明遗迹：荒废遗迹 / 天空之城（天梯）/ 地下遗迹 / 金字塔 / 巨石阵 / 巫师塔 / 巨型城堡 / 远古巨像 / 天空巨环
  stampStructures(data, cx, cz);
  // 出生圣地（庄重的石砖祭坛平台）
  stampSpawnSanctuary(data, cx, cz);
  return data;
}

/* —— 奇观世界新档出生锚点 ——
 * 奇观世界地标稀疏（cell 192-512），默认出生 (8.5, 50, 8.5) 第一眼往往只有普通地形。
 * 这里扫描附近的奇观地标（含小型：金字塔/巨石阵/巫师塔/遗迹等），取最近的，
 * 出生在其边缘外 min(ext+24, 160) 格的地表上、面朝地标 —— 只影响没有存档的新世界；
 * 扫描不到（理论上不会）返回 null，保持默认出生。 */
export function wonderSpawnAnchor(px = 8.5, pz = 8.5): { x: number; y: number; z: number; yaw: number } | null {
  if (!FANTASY_WORLD || NETHER_WORLD || END_WORLD) return null; // R48：下界/R52：末地缓存命名空间借 FANTASY 标志位（见模块头），出生锚点仍按非奇观语义走
  let best = { x: 0, z: 0, d2: Infinity, ext: 0 }; // 哨兵 d2 = Infinity：避免闭包赋值导致的 TS 收窄问题
  const scan = (cell: number, ext: number, fn: (rx: number, rz: number) => StructureCenter | null) => {
    const r0x = Math.floor((px - 2 * cell) / cell), r1x = Math.floor((px + 2 * cell) / cell);
    const r0z = Math.floor((pz - 2 * cell) / cell), r1z = Math.floor((pz + 2 * cell) / cell);
    for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
      const s = fn(rx, rz);
      if (!s) continue;
      const d2 = (s.x - px) ** 2 + (s.z - pz) ** 2;
      if (d2 < best.d2) best = { x: s.x, z: s.z, d2, ext };
    }
  };
  scan(72, 24, ruinCenter); scan(160, 48, skyCenter); scan(64, 22, dungeonCenter);
  scan(144, 46, pyramidCenter); scan(96, 30, circleCenter); scan(128, 22, wizardCenter);
  scan(320, 120, citadelCenter); scan(320, 36, colossusCenter); scan(400, 126, ringCenter);
  scan(192, 182, wonderCenter); scan(288, 216, zigguratCenter); scan(448, 400, continentCenter); scan(512, 216, crystalCenter);
  scan(352, 172, gizaCenter); scan(448, 64, babelCenter); scan(384, 72, gardensCenter); scan(288, 92, obeliskCenter);
  scan(384, 70, parthenonCenter); scan(448, 74, pantheonCenter); scan(448, 88, colosseumCenter); scan(320, 158, aqueductCenter); scan(512, 26, heliosCenter);
  scan(400, 62, cathedralCenter); scan(448, 250, wallCenter); scan(352, 52, skycastleCenter); scan(288, 66, windmillCenter);
  scan(320, 36, lighthouseCenter); scan(448, 62, factoryCenter); scan(448, 200, bridgeCenter); scan(448, 70, airshipCenter);
  scan(448, 62, megatowerCenter); scan(448, 70, elevatorCenter); scan(512, 200, orbitalCenter); scan(512, 62, invertedCenter);
  scan(384, 44, mansionCenter);
  scan(384, 14, altarCenter);
  for (const d of CIV_STRUCTURES) scan(d.cell, d.ext, d.center); // R96：出生点优先锚定最近的文明巨构
  if (!Number.isFinite(best.d2)) return null;
  const off = Math.min(best.ext + 24, 160); // 巨型结构（神庙/巨陆/水晶群）也最多站到 160 格外，保证在地标近旁
  // 东西南北四个候选站位：取第一个不在水里的（地表高于海面 +1）
  for (const [dx, dz] of [[0, off], [off, 0], [-off, 0], [0, -off]]) {
    const sx = best.x + dx, sz = best.z + dz;
    const h = heightAt(sx, sz);
    if (h <= SEA + 1) continue;
    const yaw = Math.atan2(-(best.x - sx), -(best.z - sz)); // 面朝地标（camDir 语义：yaw = atan2(-dx, -dz)）
    return { x: sx + 0.5, y: h + 1.02, z: sz + 0.5, yaw };
  }
  return null;
}
