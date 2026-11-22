/* 我的世界 — 网页版
 * R18（D532）扩展方块世界生成：紫水晶晶洞（JS 确定性后处理）。
 * wasm 世界生成只写 u8 数据区；>255 的方块走 Chunk.ext——本模块在区块创建后
 * （getChunk 同步路径 / stream gen 异步路径）以**确定性哈希**重放扩展结构，两路径
 * 结果一致 → worldgen parity 不受影响（比对的是 genChunkData 数据区）。
 * 官方依据（minecraft.wiki，/w/Amethyst_Geode 2026-11-11 经 r.jina.ai 实抓）：
 *   - 晶洞 = 球体：外层平滑玄武岩 / 中层方解石 / 内层紫水晶块 + 紫水晶芽/簇（本项目：
 *     R81 起外层真玄武岩 923 / 中层真方解石 977 / 内层紫水晶块——此前黑曜石/石英近似
 *     已随真方块注册升级；紫水晶芽/簇未实现，开裂/未开裂母岩未实现，边界见日志）；
 *   - 尺寸 3.4-9.1 格（项目取 3.5-4.5 半径近似）；生成于 y=6 以下……本项目生成于
 *     地下浅层 y 8-24（官方深板岩区间的项目近似——R81 深板岩层 ≤8 见 stampDeepslateLayer）；
 *     1/24 区块率近似（官方 1/33 chunk）。
 * R81 新增：深板岩层（y≤8 STONE→DEEPSLATE + 矿石变体）与凝灰岩混入带（y 9-14 hash 门控
 * → TUFF）——同走本模块确定性重放通道，WORLDGEN_VERSION 32。
 */
import { NETHER_WORLD, END_WORLD, FANTASY_WORLD, SEA, SEED, H } from './config';
import {
  AIR, AMETHYST_BLOCK, ANCIENT_DEBRIS_BLOCK, BASALT, CHERRY_LEAVES, CHERRY_LOG, COAL_ORE, COPPER_ORE, CRIMSON_NYLIUM,
  DEEPSLATE, DEEPSLATE_BRICKS, DEEPSLATE_COAL_ORE, DEEPSLATE_COPPER_ORE, DEEPSLATE_DIAMOND_ORE, DEEPSLATE_EMERALD_ORE,
  DEEPSLATE_GOLD_ORE, DEEPSLATE_IRON_ORE, DEEPSLATE_LAPIS_ORE, DEEPSLATE_REDSTONE_ORE, DEEPSLATE_TILES,
  COBBLED_DEEPSLATE, POLISHED_DEEPSLATE, DIAMOND_ORE, EMERALD_ORE, GOLD_ORE, IRON_ORE, LAPIS_ORE, OBSIDIAN, QUARTZ,
  CALCITE, TUFF, REDSTONE_ORE, SOUL_SAND, STONE, WARPED_NYLIUM, WATER, coralId, // R82 珊瑚系（coralId 珊瑚礁铺设）
  CANDLE, STONE_BRICKS, SPAWNER_CAVE_SPIDER, SPAWNER_SILVERFISH, dungeonSpawnerId, isSpawnerBlock, // 第10波刷怪笼自然放置
  NETHER_BRICKS, RED_NETHER_BRICKS, CRACKED_NETHER_BRICKS, CHISELED_NETHER_BRICKS,
  NETHER_BRICK_STAIRS, NETHER_BRICK_SLAB, NETHER_QUARTZ_ORE, NETHER_GOLD_ORE,
  SOUL_SOIL, CRYING_OBSIDIAN, GILDED_BLACKSTONE, RESPAWN_ANCHOR_BASE,
  SOUL_TORCH, SOUL_LANTERN, SOUL_FIRE, CRIMSON_STEM, WARPED_STEM, CRIMSON_FUNGUS, WARPED_FUNGUS,
  TWISTING_VINES, WEEPING_VINES, NETHER_SPROUTS, CRIMSON_ROOTS, WARPED_ROOTS,
  NETHER_WART_PLANT_BASE, NETHER_WART_MAX_STAGE, POLISHED_BASALT, SMOOTH_BASALT, MAGMA_BLOCK,
  BUDDING_AMETHYST, amethystBudId, AMETHYST_FACE_DIRS, // 第15波：紫水晶母岩/芽簇晶洞内层
  SPAWNER_BLAZE, NETHER_BRICK_FENCE, BLACKSTONE, POLISHED_BLACKSTONE, BLACKSTONE_BRICKS,
  BONE_BLOCK, CHEST, GOLD_BLOCK, COBWEB, LAVA, NETHER_WART_BLOCK, WARPED_WART_BLOCK, SHROOMLIGHT, // R83 下界深化
  // 第16波：群系装饰 / 细雪 / 试炼刷怪笼
  BAMBOO, TALL_GRASS, DANDELION, POPPY, ALLIUM, CORNFLOWER, AZURE_BLUET, OXEYE_DAISY,
  GRASS, GRASS_JUNGLE, DIRT, SNOW, SAND, RED_SAND, LEAVES, POWDER_SNOW, SPAWNER, SPAWNER_SKELETON, SPAWNER_SPIDER, isExtGridBlock,
  LEAVES_SPRUCE, LEAVES_ACACIA, // W19 树种升级：针叶林云杉冠 / 热带草原金合欢冠
} from './blocks';
import { stampEcology } from './wave19_ecology';
import { stampTrialSite } from './trial_site';
import { woodId } from './blocktables';
import { heightAt, netherBiomeAt, dungeonCenter, mineshaftCenter, strongholdCenter, fortressCenter, bastionCenter, netherFossilSite, ruinedPortalCenter,
  cherryZone, overworldBiomeAt, trialChamberCenter } from './worldgen';
import { registerSpawner } from './spawner_registry';
import { registerBuddingAmethyst } from './geology_registry';
import { stampBuriedTreasure } from './wonder_r33_buried';
import { hash2 } from './noise';
import type { Chunk } from './chunktypes';

const GEODE_SALT = 0x7ee0;
/** 晶洞半径（官方 3.4-9.1 → 项目 3.5-4.5 近似）。 */
const GEODE_R_MIN = 3.5, GEODE_R_MAX = 4.5;
/** 生成深度范围（项目无深板岩层：地下浅层近似）。 */
const GEODE_Y_MIN = 8, GEODE_Y_MAX = 24;

/** 该 128×128 区域是否有晶洞（确定性；与 xxxCenter 族同风格）。 */
export function geodeCenter(rx: number, rz: number): { x: number; y: number; z: number; r: number } | null {
  const r0 = hash2(rx * 31 + 17, rz * 31 + 23, GEODE_SALT);
  if (r0 > 0.3) return null; // ≈30% 的 128 格区域（结合半径占用 ≈ 官方 1/33 chunk 量级近似）
  const x = rx * 128 + 20 + ((r0 * 5527) | 0) % 88;
  const z = rz * 128 + 20 + ((hash2(x, rz, GEODE_SALT ^ 0x11) * 5527) | 0) % 88;
  const h = heightAt(x, z);
  if (h <= 30) return null; // 只在陆地地下（避免与海/湖体相交）
  const y = GEODE_Y_MIN + ((hash2(x, z, GEODE_SALT ^ 0x22) * (GEODE_Y_MAX - GEODE_Y_MIN)) | 0);
  const r = GEODE_R_MIN + (hash2(x, z, GEODE_SALT ^ 0x33) % (GEODE_R_MAX - GEODE_R_MIN));
  return { x, y, z, r };
}


/** 樱花树林带（D537）：定义已上移到 worldgen（第16波群系判定与盖章共用同一函数；
 *  本模块 re-export 保持既有导入路径兼容）。 */
export { cherryZone };
/** 樱花树列判定：树带内 + 稀疏哈希（与 treeAt 解耦，JS 侧专有——wasm 不生成樱花）。 */
function cherryTreeAt(x: number, z: number): boolean {
  if (!cherryZone(x, z)) return false;
  const h = heightAt(x, z);
  if (h <= 30 + 2 || h > 90) return false;
  return hash2(x, z, GEODE_SALT ^ 0xc402) < 0.014;
}

/* —— R29 残骸矿脉（官方 Ancient Debris：深层罕见，y 8-16、96 格区域 1 条 3-5 块）—— */
const DEBRIS_SALT = 0x5dee;
function debrisVein(rx: number, rz: number): { x: number; y: number; z: number; n: number } | null {
  const r0 = hash2(rx * 43 + 11, rz * 43 + 29, DEBRIS_SALT);
  if (r0 > 0.5) return null; // 96 格区域 50% 门控（含 3-5 块 → ≈官方深层稀有度近似）
  const x = rx * 96 + 12 + ((r0 * 6719) | 0) % 72;
  const z = rz * 96 + 12 + ((hash2(x, rz, DEBRIS_SALT ^ 0x15) * 6719) | 0) % 72;
  const y = 8 + ((hash2(x, z, DEBRIS_SALT ^ 0x25) * 9) | 0); // y 8-16
  const n = 3 + ((hash2(x, z, DEBRIS_SALT ^ 0x35) * 3) | 0); // 3-5 块
  return { x, y, z, n };
}
function stampDebrisVein(c: Chunk, v: { x: number; y: number; z: number; n: number }): void {
  for (let k = 0; k < v.n; k++) {
    // 矿脉蛇形游走（与 parity 走法同风格：哈希轴+方向）
    const ax = (hash2(k * 7 + v.x, k * 13 + v.z, DEBRIS_SALT ^ 0x45) * 3) | 0;
    const dir = hash2(k * 17 + v.z, k * 19 + v.x, DEBRIS_SALT ^ 0x55) < 0.5 ? -1 : 1;
    if (k > 0) {
      if (ax === 0) v.x += dir; else if (ax === 1) v.y += dir; else v.z += dir;
    }
    if (v.y < 2 || v.y >= 255) continue;
    const lx = v.x & 15, lz = v.z & 15;
    if ((v.x >> 4) !== c.cx || (v.z >> 4) !== c.cz) continue;
    const i = lx + lz * 16 + v.y * 256;
    if (!c.data) continue;
    const cur = c.data[i];
    // R81：守卫放宽为 STONE/DEEPSLATE——官方 Ancient Debris 生成于深板岩区间（y 8-22），
    // 本项目深板岩层 ≤8（stampDeepslateLayer 先行），残骸可落在深板岩或石头/凝灰岩带上。
    if (cur !== STONE && cur !== DEEPSLATE) continue;
    c.data[i] = ANCIENT_DEBRIS_BLOCK; // 第0波：整格 ext 方块直接落数据区（EXT_GRID 主通道；守卫幂等）
  }
}

/* —— R78 下界群系地表：灵魂沙谷/绯红森林/诡异森林/玄武岩三角洲地表逐格落格 ——
 * 第0波架构重构：区块存储 u16 后，群系地表四块（SOUL_SAND/CRIMSON_NYLIUM/WARPED_NYLIUM/BASALT
 * ——EXT_GRID 整格成员）直接写进数据区主通道，不再走 Chunk.ext 旁表（此前的密集旁表——
 * 每区块 ~256 条——是 ext 渲染对账的最大开销源）。网格/光照/AO/远景 LOD 由此原生生效。
 * genNetherTerrain 仍落 STONE 承载块 + 5% GLOWSTONE 点缀；本 pass 在区块创建后把暴露地表
 * （h > SEA-2——岩浆海床不换装，熔岩海语义保留，边界记录）的承载块置换为群系地表。
 * 荒地与辉光岩点缀列不换装（保持下界岩承载外观）。非下界会话零影响（parity 只扫自然世界；
 * worker 侧 NETHER_WORLD 恒 false 不受影响）。幂等：重放时表面格已是群系地表（≠STONE）→
 * STONE 守卫天然跳过。巨型菌植被减配跳过（号段/图集经济口径）。 */
function stampNetherSurface(c: Chunk): void {
  if (!NETHER_WORLD || !c.data) return;
  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const x = c.cx * 16 + lx, z = c.cz * 16 + lz;
    const h = heightAt(x, z);
    if (h <= SEA - 2) continue; // 岩浆海床保持下界岩承载（熔岩海语义不变）
    const i = lx + lz * 16 + h * 256;
    if (c.data[i] !== STONE) continue; // 辉光岩点缀列 / 非承载格 / 已置换格跳过
    const bio = netherBiomeAt(x, z);
    const t = bio === 'soul_sand_valley' ? SOUL_SAND
      : bio === 'crimson_forest' ? CRIMSON_NYLIUM
        : bio === 'warped_forest' ? WARPED_NYLIUM
          : bio === 'basalt_deltas' ? BASALT : 0;
    if (!t) continue; // 荒地保持承载块（下界岩外观）
    c.data[i] = t; // 第0波：整格 ext 方块直接落数据区（EXT_GRID 主通道）
  }
}

/* —— R81 深板岩层 + 凝灰岩混入带（官方 1.17 /w/Deepslate：y≤8 层；tuff 在其上方 band 混入）——
 * JS 确定性后处理（wasm parity 不受影响——parity 比对 genChunkData 的 u8/u16 数据区，
 * 本 pass 走 stampWorldgenExt 区块创建后通道；WORLDGEN_VERSION 32 使全部缓存命名空间失效重建）：
 *   自然世界（非下界/末地——下界/末地的 STONE 为承载块，不换装）：
 *     y ≤ 8 的 STONE → DEEPSLATE（963，EXT_GRID 数据区主通道）；
 *     y ≤ 8 的既有矿石 → 对应深板岩矿变体（官方 Deepslate Ore 族：深板岩层内矿石一律变体）；
 *     y 9-14 的 STONE 按 hash 门控（≈1/6）→ TUFF（官方凝灰岩混入带项目近似）。
 * 幂等：重放时该格已是 DEEPSLATE/TUFF/深板岩矿（≠STONE/母矿）→ 守卫天然跳过。 */
const DEEPSLATE_TOP = 8;   // 深板岩层顶（官方 y=8 以下全深板岩的项目近似）
const TUFF_BAND_TOP = 14;  // 凝灰岩混入带顶
/** 母矿 → 深板岩矿变体（O(1) Map；8 种深层矿石变体，963-995 段内）。 */
const DEEP_ORE_OF: ReadonlyMap<number, number> = new Map([
  [COAL_ORE, DEEPSLATE_COAL_ORE], [IRON_ORE, DEEPSLATE_IRON_ORE], [COPPER_ORE, DEEPSLATE_COPPER_ORE],
  [GOLD_ORE, DEEPSLATE_GOLD_ORE], [REDSTONE_ORE, DEEPSLATE_REDSTONE_ORE], [LAPIS_ORE, DEEPSLATE_LAPIS_ORE],
  [DIAMOND_ORE, DEEPSLATE_DIAMOND_ORE], [EMERALD_ORE, DEEPSLATE_EMERALD_ORE],
]);
const TUFF_SALT = 0x81f7;
function stampDeepslateLayer(c: Chunk): void {
  if (NETHER_WORLD || END_WORLD || !c.data) return; // 下界/末地 STONE 为承载块（换装通道），不动
  for (let y = 1; y <= TUFF_BAND_TOP; y++) {
    for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
      const i = lx + lz * 16 + y * 256;
      const cur = c.data[i];
      if (cur === STONE) {
        if (y <= DEEPSLATE_TOP) { c.data[i] = DEEPSLATE; continue; }
        // 凝灰岩混入带（y 9-14）：hash 门控 ≈1/6 格（与 wasm 同款 hash2 确定性）
        if (hash2(c.cx * 16 + lx, y * 131 + (c.cz * 16 + lz), TUFF_SALT) < 1 / 6) c.data[i] = TUFF;
        continue;
      }
      if (y <= DEEPSLATE_TOP) {
        const deep = DEEP_ORE_OF.get(cur);
        if (deep !== undefined) c.data[i] = deep; // 深板岩层内矿石一律变体（官方 Deepslate Ore 族）
      }
    }
  }
}

/* —— R82（第4波）珊瑚礁（官方 /w/Coral_Reef：暖水海洋海底的珊瑚群落）——
 * JS 确定性后处理。内容注册纪律（同 ID 单几何路径）：珊瑚「块」5 型是 EXT_GRID 整格成员，
 * 自然生成与玩家放置统一落 u16 数据区主通道（网格/光照/AO 原生生效）；只有珊瑚株/扇
 * （非整格十字/半高件）走 setExt 旁表 + blockGeoFor 出盒。此前自然珊瑚块写旁表、玩家
 * 放置写数据区的双路径已合并——同一 ID 不再有两条几何/存储通道。
 * genChunkData 数据区不变，wasm parity 指纹零漂移；方块位置与可见输出不变（仅存储通道
 * 迁移，旧缓存/存档中的旁表珊瑚块仍按同 ID 渲染），故 WORLDGEN_VERSION 保持 38。
 * 群落结构：96 格单元格 18% 门控出礁心；礁 = 圆形 blob（半径 7-12）内海底珊瑚块单层铺设
 * （hash 门控 ≈30%）+ 块顶珊瑚株/扇（≈30%/15%），型别按 hash 挑 5 型。
 * 生成条件：heightAt < SEA-4 的深水海底（官方珊瑚礁生于水下；浅滩/陆地不生成）。
 * 幂等：只替换 WATER 格（重放同 hash 同结果）；玩家建筑覆盖后重放会重写同值
 * （stampWorldgenExt 只在区块创建时调用一次，无热路径回归）。 */
const REEF_SALT = 0xc04a1;
export function coralReefCenter(rx: number, rz: number): { x: number; z: number; r: number } | null {
  const r0 = hash2(rx * 29 + 5, rz * 29 + 11, REEF_SALT);
  if (r0 > 0.18) return null; // ≈18% 的 96 格区域
  const x = rx * 96 + 12 + ((r0 * 4451) | 0) % 72;
  const z = rz * 96 + 12 + ((hash2(x, rz, REEF_SALT ^ 0x17) * 4451) | 0) % 72;
  if (heightAt(x, z) >= SEA - 4) return null; // 只在深水海底（浅滩/陆地不生成）
  const r = 7 + (hash2(x, z, REEF_SALT ^ 0x27) % 6); // 半径 7-12
  return { x, z, r };
}
function stampCoralReefs(c: Chunk): void {
  if (NETHER_WORLD || END_WORLD || !c.data) return; // 下界/末地无海洋（珊瑚礁主世界口径）
  const cx0 = Math.floor((c.cx * 16) / 96), cz0 = Math.floor((c.cz * 16) / 96);
  for (let rx = cx0 - 1; rx <= cx0 + 1; rx++) {
    for (let rz = cz0 - 1; rz <= cz0 + 1; rz++) {
      const g = coralReefCenter(rx, rz);
      if (!g) continue;
      for (let dx = -g.r; dx <= g.r; dx++) {
        for (let dz = -g.r; dz <= g.r; dz++) {
          const d2 = dx * dx + dz * dz;
          if (d2 > g.r * g.r) continue;
          const wx = g.x + dx, wz = g.z + dz;
          if ((wx >> 4) !== c.cx || (wz >> 4) !== c.cz) continue;
          const h = heightAt(wx, wz);
          if (h < 2 || h + 2 >= 256) continue;
          const iFloor = (wx & 15) + (wz & 15) * 16 + h * 256;
          const iWater = iFloor + 256;
          // 珊瑚块：海底上方一格为水体、海底非水非空（实心底）→ hash 门控铺设
          if (c.data[iWater] !== WATER || c.data[iFloor] === WATER || c.data[iFloor] === AIR) continue;
          const pick = hash2(wx, wz, REEF_SALT ^ 0x37);
          if (pick >= 0.3) continue;
          const type = (hash2(wx, wz, REEF_SALT ^ 0x47) * 5) | 0;
          // 珊瑚块（活）：EXT_GRID 整格成员 → 数据区主通道（与玩家放置单实现）
          const block = coralId(type, 0);
          if (isExtGridBlock(block)) {
            c.data[iWater] = block;
            c.ext?.delete(iWater);
          } else setExt(c, wx, h + 1, wz, block); // 注册纪律兜底（非整格 ID 才走旁表）
          // 块顶珊瑚株/扇（同样要求水体；hash 分流）
          const above = pick < 0.3 ? hash2(wx, wz, REEF_SALT ^ 0x57) : 1;
          if (above < 0.3) setExt(c, wx, h + 2, wz, coralId(type, 1)); // 珊瑚株（活）
          else if (above < 0.45) setExt(c, wx, h + 2, wz, coralId(type, 2)); // 珊瑚扇（活）
        }
      }
    }
  }
}

/* ============================================================
   R83 下界深化（2026-11-21）：矿石 / 要塞 / 堡垒遗迹 / 化石 / 废弃传送门 / 植被 / 玄武岩三角洲
   —— 全部 JS 确定性后处理（genChunkData 指纹不变；WORLDGEN_VERSION 35 使缓存失效重建）。
   数据区直写整格 ext 方块（EXT_GRID 主通道）；灵魂火把等非整格件走 setExt 旁表。
   ============================================================ */
const R83_SALT = 0x83d0;
type NetherWriteMode = 'air' | 'stone' | null;

/** 下界区块数据格写入（幂等；越界/非本区块返回 false）。 */
function putNether(c: Chunk, x: number, y: number, z: number, t: number, mode: NetherWriteMode = null): boolean {
  if ((x >> 4) !== c.cx || (z >> 4) !== c.cz || y < 1 || y >= H || !c.data) return false;
  const i = (x & 15) + (z & 15) * 16 + y * 256;
  const cur = c.data[i];
  if (mode === 'air' && cur !== AIR) return false;
  if (mode === 'stone' && cur !== STONE && cur !== DEEPSLATE) return false;
  if (c.ext && c.ext.delete(i) && cur !== AIR) { /* 旧旁表被整格覆盖：登记表在区块创建后统一重建 */ }
  c.data[i] = t;
  return true;
}
/** 下界旁表写入（非整格：灵魂火把/下界砖栅栏）。 */
function putNetherExt(c: Chunk, x: number, y: number, z: number, t: number): void {
  setExt(c, x, y, z, t);
}
function netherBrickPick(x: number, y: number, z: number): number {
  const r = hash2(x * 7 + y * 131, z * 11 + y * 17, SEED ^ R83_SALT);
  return r < 0.08 ? CRACKED_NETHER_BRICKS : r < 0.14 ? RED_NETHER_BRICKS : NETHER_BRICKS;
}

/* —— 下界矿石：石英（常见 6 脉/区块）与下界金矿（3 脉/区块），蛇形游走 2-8 块，只替换 STONE —— */
function stampNetherOres(c: Chunk): void {
  if (!NETHER_WORLD || !c.data) return;
  const vein = (kind: 'quartz' | 'gold', count: number, min: number, max: number): void => {
    const salt = kind === 'quartz' ? 0x83a1 : 0x83a2;
    for (let k = 0; k < count; k++) {
      const a = hash2(c.cx * 97 + k * 13, c.cz * 89 + k * 7, SEED ^ (salt + k));
      const b = hash2(c.cx * 31 + k * 17, c.cz * 43 + k * 11, SEED ^ (salt ^ 0x55));
      let x = c.cx * 16 + ((a * 16) | 0), z = c.cz * 16 + ((b * 16) | 0);
      const h = heightAt(x, z);
      if (h <= 6) continue;
      let y = 4 + ((hash2(x, z, SEED ^ (salt ^ 0x66)) * (h - 5)) | 0);
      const n = min + ((hash2(x, z, SEED ^ (salt ^ 0x77)) * (max - min + 1)) | 0);
      for (let s = 0; s < n; s++) {
        if (s > 0) {
          const axis = hash2(s * 7 + x, s * 11 + z, SEED ^ (salt ^ 0x88));
          const dir = hash2(s * 17 + z, s * 19 + x, SEED ^ (salt ^ 0x99)) < 0.5 ? -1 : 1;
          if (axis < 0.34) x += dir; else if (axis < 0.67) y += dir; else z += dir;
        }
        if (y < 2 || y >= h) continue;
        putNether(c, x, y, z, kind === 'quartz' ? NETHER_QUARTZ_ORE : NETHER_GOLD_ORE, 'stone');
      }
    }
  };
  vein('quartz', 6, 3, 8);
  vein('gold', 3, 2, 5);
}

/* —— 下界化石：地下 4-8 格骨块肋架（灵魂沙谷/荒地；rot 0 = 沿 x，1 = 沿 z）—— */
function stampNetherFossils(c: Chunk): void {
  if (!NETHER_WORLD || !c.data) return;
  const cx0 = Math.floor((c.cx * 16) / 96), cz0 = Math.floor((c.cz * 16) / 96);
  for (let rx = cx0 - 1; rx <= cx0 + 1; rx++) {
    for (let rz = cz0 - 1; rz <= cz0 + 1; rz++) {
      const s = netherFossilSite(rx, rz);
      if (!s) continue;
      if (s.x < c.cx * 16 - 8 || s.x > c.cx * 16 + 23 || s.z < c.cz * 16 - 8 || s.z > c.cz * 16 + 23) continue;
      const y = s.h - 4 - ((hash2(s.x, s.z, SEED ^ 0x83fa) * 4) | 0);
      for (let i = -3; i <= 3; i++) {
        const x = s.rot === 0 ? s.x + i : s.x;
        const z = s.rot === 0 ? s.z : s.z + i;
        putNether(c, x, y, z, BONE_BLOCK, 'stone'); // 脊柱
        if (i % 2 === 0 && Math.abs(i) <= 2) {
          for (let j = 1; j <= 3; j++) {
            const rx2 = s.rot === 0 ? x : x + j;
            const rz2 = s.rot === 0 ? z + j : z;
            putNether(c, rx2, y, rz2, BONE_BLOCK, 'stone'); // 肋
            putNether(c, s.rot === 0 ? x : x - j, y, s.rot === 0 ? z - j : z, BONE_BLOCK, 'stone');
          }
        }
      }
    }
  }
}

/* —— 下界要塞：跨桥 + 中央堡垒 + 双塔 + 烈焰人刷怪笼 + 宝箱 + 下界疣园 —— */
function stampNetherFortresses(c: Chunk): void {
  if (!NETHER_WORLD || !c.data) return;
  const cx0 = Math.floor((c.cx * 16) / 160), cz0 = Math.floor((c.cz * 16) / 160);
  for (let rx = cx0 - 1; rx <= cx0 + 1; rx++) {
    for (let rz = cz0 - 1; rz <= cz0 + 1; rz++) {
      const s = fortressCenter(rx, rz);
      if (!s) continue;
      const x0 = Math.max(c.cx * 16, s.x - 27), x1 = Math.min(c.cx * 16 + 15, s.x + 27);
      const z0 = Math.max(c.cz * 16, s.z - 27), z1 = Math.min(c.cz * 16 + 15, s.z + 27);
      if (x0 > x1 || z0 > z1) continue;
      const base = s.h + 4;
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const dx = x - s.x, dz = z - s.z;
        const inX = Math.abs(dz) <= 2 && Math.abs(dx) <= 26;
        const inZ = Math.abs(dx) <= 2 && Math.abs(dz) <= 26;
        const keep = Math.abs(dx) <= 7 && Math.abs(dz) <= 7;
        const tower = Math.abs(Math.abs(dx) - 8) <= 1 && Math.abs(Math.abs(dz) - 8) <= 1;
        if (!(inX || inZ || keep || tower)) continue;
        // 只写地形之上（上坡列保留原地表——既有 R78 地表契约零影响）
        const lh = heightAt(x, z);
        const putA = (y: number, t: number, mode: NetherWriteMode = null): boolean =>
          y > lh ? putNether(c, x, y, z, t, mode) : false;
        const putExtA = (y: number, t: number): void => { if (y > lh) putNetherExt(c, x, y, z, t); };
        // 桥墩：每 6 格一根，从地表到桥面
        if ((inX || inZ) && !keep && (Math.abs(dx) % 6 === 0 || Math.abs(dz) % 6 === 0)) {
          for (let y = s.h + 1; y < base; y++) putA(y, NETHER_BRICKS);
        }
        // 桥面/地台
        putA(base, netherBrickPick(x, base, z));
        // 桥下/堡垒内部清空 4 格净高
        for (let dy = 1; dy <= 4; dy++) putA(base + dy, AIR);
        // 桥栏（走廊两侧每格 70%），堡垒外墙（避开四向门洞）
        if ((inX && Math.abs(dz) === 2) || (inZ && Math.abs(dx) === 2)) {
          if (hash2(x, z, SEED ^ 0x83c1) < 0.7) putExtA(base + 1, NETHER_BRICK_FENCE);
        }
        if (keep && (Math.abs(dx) === 7 || Math.abs(dz) === 7)) {
          const doorway = (inX && Math.abs(dx) <= 2) || (inZ && Math.abs(dz) <= 2);
          if (!doorway || (!inX && !inZ)) {
            for (let dy = 1; dy <= 4; dy++) putA(base + dy, netherBrickPick(x, base + dy, z));
          }
        }
        // 角塔 3×3 实心 + 顶部灵魂灯笼
        if (tower) {
          for (let dy = 1; dy <= 7; dy++) putA(base + dy, netherBrickPick(x, base + dy, z));
          if (Math.abs(dx) === 8 && Math.abs(dz) === 8) putA(base + 8, SOUL_LANTERN);
        }
      }
      // 中央设施：跨区块结构在 3×3 邻域内各写各的格（putNether 自带区块过滤）
      if (Math.abs((s.x >> 4) - c.cx) <= 1 && Math.abs((s.z >> 4) - c.cz) <= 1) {
        putNether(c, s.x, base + 1, s.z, SPAWNER_BLAZE);
        if ((s.x >> 4) === c.cx && (s.z >> 4) === c.cz) registerSpawner(s.x, base + 1, s.z, SPAWNER_BLAZE);
        putNether(c, s.x + 4, base + 1, s.z + 4, CHEST);
        putNether(c, s.x - 4, base + 1, s.z - 4, CHEST);
        // 下界疣园放在西南角（避开 -4,-4 与 +4,+4 两只宝箱与中央刷怪笼）
        for (let dx = -5; dx <= -3; dx++) for (let dz = 3; dz <= 5; dz++) {
          putNether(c, s.x + dx, base, s.z + dz, SOUL_SAND);
          putNether(c, s.x + dx, base + 1, s.z + dz, NETHER_WART_PLANT_BASE + NETHER_WART_MAX_STAGE);
        }
        putNetherExt(c, s.x + 6, base + 1, s.z, SOUL_TORCH);
        putNetherExt(c, s.x - 6, base + 1, s.z, SOUL_TORCH);
      }
    }
  }
}

/* —— 堡垒遗迹：黑石平台 + 鎏金黑石/金块 + 岩浆池 + 宝箱（猪灵蛮兵由 entities 邻近补生）—— */
function stampBastions(c: Chunk): void {
  if (!NETHER_WORLD || !c.data) return;
  const cx0 = Math.floor((c.cx * 16) / 192), cz0 = Math.floor((c.cz * 16) / 192);
  for (let rx = cx0 - 1; rx <= cx0 + 1; rx++) {
    for (let rz = cz0 - 1; rz <= cz0 + 1; rz++) {
      const s = bastionCenter(rx, rz);
      if (!s) continue;
      const x0 = Math.max(c.cx * 16, s.x - 11), x1 = Math.min(c.cx * 16 + 15, s.x + 11);
      const z0 = Math.max(c.cz * 16, s.z - 11), z1 = Math.min(c.cz * 16 + 15, s.z + 11);
      if (x0 > x1 || z0 > z1) continue;
      const base = s.h + 1;
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const dx = x - s.x, dz = z - s.z;
        if (Math.abs(dx) > 10 || Math.abs(dz) > 10) continue;
        const lh = heightAt(x, z);
        const putA = (y: number, t: number): boolean => y > lh ? putNether(c, x, y, z, t) : false;
        const edge = Math.abs(dx) === 10 || Math.abs(dz) === 10;
        const door = (Math.abs(dx) <= 1 && Math.abs(dz) === 10) || (Math.abs(dz) <= 1 && Math.abs(dx) === 10);
        // 平台（黑石/磨制黑石/黑石砖）
        const pick = hash2(x, z, SEED ^ 0x83b3);
        putA(base, pick < 0.2 ? POLISHED_BLACKSTONE : pick < 0.35 ? BLACKSTONE_BRICKS : BLACKSTONE);
        for (let dy = 1; dy <= 4; dy++) putA(base + dy, AIR);
        if (edge && !door) {
          for (let dy = 1; dy <= 5; dy++) {
            const wall = hash2(x * 3 + dy, z * 5 - dy, SEED ^ 0x83b4);
            putA(base + dy, wall < 0.12 ? GILDED_BLACKSTONE : BLACKSTONE_BRICKS);
          }
        }
        // 四角塔
        if (Math.abs(dx) >= 9 && Math.abs(dz) >= 9) {
          for (let dy = 1; dy <= 7; dy++) putA(base + dy, BLACKSTONE_BRICKS);
          if (Math.abs(dx) === 9 && Math.abs(dz) === 9) putA(base + 8, GOLD_BLOCK);
        }
        // 中央岩浆池（3×3，边缘岩浆块）
        if (Math.abs(dx) <= 2 && Math.abs(dz) <= 2) {
          const rim = Math.abs(dx) === 2 || Math.abs(dz) === 2;
          putA(base, rim ? MAGMA_BLOCK : LAVA);
        }
      }
      if (Math.abs((s.x >> 4) - c.cx) <= 1 && Math.abs((s.z >> 4) - c.cz) <= 1) {
        putNether(c, s.x, base, s.z, GOLD_BLOCK);
        putNether(c, s.x + 5, base + 1, s.z + 5, CHEST);
        putNether(c, s.x - 5, base + 1, s.z - 5, CHEST);
        putNether(c, s.x + 5, base, s.z - 5, GILDED_BLACKSTONE);
        putNether(c, s.x - 5, base, s.z + 5, GILDED_BLACKSTONE);
        putNetherExt(c, s.x + 6, base + 1, s.z, SOUL_TORCH);
      }
    }
  }
}

/* —— 下界废弃传送门：残缺黑曜石/哭泣黑曜石框 + 金块 + 灵魂火把 + 宝箱 —— */
function stampNetherRuins(c: Chunk): void {
  if (!NETHER_WORLD || !c.data) return;
  const cx0 = Math.floor((c.cx * 16) / 128), cz0 = Math.floor((c.cz * 16) / 128);
  for (let rx = cx0 - 1; rx <= cx0 + 1; rx++) {
    for (let rz = cz0 - 1; rz <= cz0 + 1; rz++) {
      const s = ruinedPortalCenter(rx, rz);
      if (!s || s.h <= SEA - 2) continue; // 熔岩海床不建
      if (s.x < c.cx * 16 - 4 || s.x > c.cx * 16 + 19 || s.z < c.cz * 16 - 4 || s.z > c.cz * 16 + 19) continue;
      const base = s.h + 1;
      const putA = (x: number, y: number, z: number, t: number): boolean =>
        y > heightAt(x, z) ? putNether(c, x, y, z, t) : false;
      for (let dx = -2; dx <= 2; dx++) {
        const lh = heightAt(s.x + dx, s.z);
        for (let dy = 0; dy <= 4; dy++) {
          const frame = Math.abs(dx) === 2 || dy === 0 || dy === 4;
          if (!frame || base + dy <= lh) continue;
          const keep = hash2(s.x + dx, s.z + dy, SEED ^ 0x70a5) < (dy === 0 ? 0.85 : 0.55);
          if (keep) putNether(c, s.x + dx, base + dy, s.z, hash2(s.x + dx, dy, SEED ^ 0x83e1) < 0.22 ? CRYING_OBSIDIAN : OBSIDIAN);
        }
      }
      putA(s.x - 2, base, s.z - 1, GOLD_BLOCK);
      putA(s.x + 2, base, s.z - 1, GOLD_BLOCK);
      if (base + 1 > heightAt(s.x, s.z)) putNetherExt(c, s.x, base + 1, s.z, SOUL_TORCH);
      putA(s.x + 1, base + 1, s.z + 1, CHEST);
      putA(s.x - 1, base + 1, s.z - 1, COBWEB);
      putA(s.x + 2, base + 1, s.z + 2, COBWEB);
    }
  }
}

/* —— 巨型菌（绯红/诡异）+ 地表植被 + 灵魂火 + 玄武岩柱 —— */
function growHugeFungus(c: Chunk, x: number, z: number, h: number, crimson: boolean): void {
  const tall = 4 + ((hash2(x, z, SEED ^ 0x83c2) * 4) | 0);
  // 空间检查：树干+冠层范围必须全空气
  for (let dy = 1; dy <= tall + 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      if (Math.abs(dx) + Math.abs(dz) > 3 && dy < tall - 1) continue;
      if ((x + dx >> 4) !== c.cx || (z + dz >> 4) !== c.cz) continue;
      const i = ((x + dx) & 15) + ((z + dz) & 15) * 16 + (h + dy) * 256;
      if (c.data && c.data[i] !== AIR) return;
    }
  }
  const stem = crimson ? CRIMSON_STEM : WARPED_STEM;
  const cap = crimson ? NETHER_WART_BLOCK : WARPED_WART_BLOCK;
  for (let dy = 1; dy <= tall; dy++) putNether(c, x, h + dy, z, stem);
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
    putNether(c, x + dx, h + tall - 1, z + dz, (Math.abs(dx) === 2 || Math.abs(dz) === 2) ? cap : SHROOMLIGHT);
  }
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    if (dx === 0 && dz === 0) continue;
    putNether(c, x + dx, h + tall, z + dz, cap);
  }
  if (!crimson) {
    for (const [dx, dz] of [[-2, 0], [2, 0], [0, -2], [0, 2]] as const) {
      const len = 1 + ((hash2(x + dx, z + dz, SEED ^ 0x83c3) * 2) | 0);
      for (let k = 1; k <= len; k++) putNether(c, x + dx, h + tall - 1 - k, z + dz, WEEPING_VINES, 'air');
    }
  } else {
    for (const [dx, dz] of [[-2, 0], [2, 0], [0, -2], [0, 2]] as const) {
      const len = 1 + ((hash2(x + dx, z + dz, SEED ^ 0x83c4) * 2) | 0);
      for (let k = 1; k <= len; k++) putNether(c, x + dx, h + tall + k, z + dz, TWISTING_VINES, 'air');
    }
  }
}

function stampNetherVegetation(c: Chunk): void {
  if (!NETHER_WORLD || !c.data) return;
  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const x = c.cx * 16 + lx, z = c.cz * 16 + lz;
    const h = heightAt(x, z);
    if (h <= SEA - 2 || h >= H - 16) continue;
    const bio = netherBiomeAt(x, z);
    const r = hash2(x, z, SEED ^ 0x83d1);
    if (bio === 'crimson_forest' || bio === 'warped_forest') {
      const crimson = bio === 'crimson_forest';
      if (r < 0.012) { growHugeFungus(c, x, z, h, crimson); continue; }
      if (r < 0.05) {
        const t = crimson ? CRIMSON_FUNGUS : WARPED_FUNGUS;
        putNether(c, x, h + 1, z, t, 'air');
      } else if (r < 0.075) putNether(c, x, h + 1, z, crimson ? CRIMSON_ROOTS : WARPED_ROOTS, 'air');
      else if (r < 0.09) putNether(c, x, h + 1, z, NETHER_SPROUTS, 'air');
      else if (r < 0.10) putNether(c, x, h + 1, z, crimson ? TWISTING_VINES : WEEPING_VINES, 'air');
      // 下界疣自然生成：绯红森林菌岩表面稀疏成熟株（官方主要来源仍是要塞，项目口径）
      if (crimson && r >= 0.10 && r < 0.108) putNether(c, x, h + 1, z, NETHER_WART_PLANT_BASE + NETHER_WART_MAX_STAGE, 'air');
    } else if (bio === 'soul_sand_valley') {
      if (r < 0.022) putNether(c, x, h + 1, z, SOUL_FIRE, 'air');
      else if (r < 0.03) putNether(c, x, h + 1, z, SOUL_SOIL, 'air'); // 灵魂土团块（地表装饰，不替换 h）
    } else if (bio === 'basalt_deltas') {
      // 玄武岩柱（石柱林）：3-8 高，顶部磨制玄武岩
      if (r < 0.055) {
        const tall = 3 + ((hash2(x, z, SEED ^ 0x83d2) * 6) | 0);
        for (let dy = 1; dy <= tall; dy++) putNether(c, x, h + dy, z, BASALT, 'air');
        putNether(c, x, h + tall + 1, z, POLISHED_BASALT, 'air');
      } else if (r < 0.065) putNether(c, x, h + 1, z, MAGMA_BLOCK, 'air');
      // 三角洲岩台：岩浆海面上的玄武岩/平滑玄武岩平台（高于海床但不改写 heightAt）
      const shelf = hash2(x, z, SEED ^ 0x83d3);
      if (h <= SEA - 2 && shelf < 0.035) {
        const py = SEA - 1;
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
          putNether(c, x + dx, py, z + dz, BASALT);
          if (shelf < 0.012 && dx === 0 && dz === 0) putNether(c, x, py + 1, z, SMOOTH_BASALT);
        }
      }
    }
  }
}

/* —— 群系过渡带：边界列上方稀疏邻群系装饰（不替换地表 h，既有 R78 地表契约零影响）—— */
function stampNetherTransition(c: Chunk): void {
  if (!NETHER_WORLD || !c.data) return;
  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const x = c.cx * 16 + lx, z = c.cz * 16 + lz;
    const h = heightAt(x, z);
    if (h <= SEA - 2 || h >= H - 8) continue;
    const b = netherBiomeAt(x, z);
    const nb = netherBiomeAt(x + 4, z) !== b ? netherBiomeAt(x + 4, z) : netherBiomeAt(x, z + 4);
    if (nb === b) continue;
    if (hash2(x, z, SEED ^ 0x83d4) >= 0.22) continue;
    const t = nb === 'soul_sand_valley' ? SOUL_SAND
      : nb === 'crimson_forest' ? CRIMSON_NYLIUM
        : nb === 'warped_forest' ? WARPED_NYLIUM
          : nb === 'basalt_deltas' ? BASALT : 0;
    if (t) putNether(c, x, h + 1, z, t, 'air');
  }
}

/* —— 第10波 结构刷怪笼自然放置（官方 /w/Monster_Spawner#Natural_generation）——
 * 地牢中心 → 僵尸/骷髅/蜘蛛（位置哈希）；废弃矿井中心 → 洞穴蜘蛛；要塞东臂壁龛 → 蠹虫。
 * 只在目标格仍是结构印章产物（蜡烛/石砖）时替换，避免覆盖地形或玩家编辑；
 * 刷怪笼是 >255 的整格 ext 方块（SPAWNER_IDS），走 u16 数据区主通道，直接写 c.data 并同步登记表。
 * 本 pass 在 genChunkData 之后运行：parity 指纹（genChunkData 数据区）不变，
 * 但可观察世界输出改变 → WORLDGEN_VERSION 34 使缓存命名空间整体失效。 */
function setSpawnerData(c: Chunk, x: number, y: number, z: number, t: number): boolean {
  if ((x >> 4) !== c.cx || (z >> 4) !== c.cz || y < 1 || y >= 512) return false;
  if (!c.data) return false;
  const i = (x & 15) + (z & 15) * 16 + y * 256;
  c.data[i] = t;
  registerSpawner(x, y, z, t);
  return true;
}
function stampStructureSpawners(c: Chunk): void {
  if (!c.data) return;
  const x0 = c.cx * 16, z0 = c.cz * 16;
  const rx0 = Math.floor(x0 / 64) - 1, rx1 = Math.floor((x0 + 15) / 64) + 1;
  const rz0 = Math.floor(z0 / 64) - 1, rz1 = Math.floor((z0 + 15) / 64) + 1;
  // 地牢（64 格结构区）：中心蜡烛 → 刷怪笼（类型哈希）
  for (let rx = rx0; rx <= rx1; rx++) for (let rz = rz0; rz <= rz1; rz++) {
    const s = dungeonCenter(rx, rz);
    if (!s || (s.x >> 4) !== c.cx || (s.z >> 4) !== c.cz) continue;
    const y = s.y! + 1;
    const i = (s.x & 15) + (s.z & 15) * 16 + y * 256;
    const cur = c.data[i]!;
    if (cur === CANDLE) setSpawnerData(c, s.x, y, s.z, dungeonSpawnerId(s.x, s.z, hash2(s.x, s.z, SEED ^ 0x5b01)));
    else if (isSpawnerBlock(cur)) registerSpawner(s.x, y, s.z, cur); // 缓存区块已含刷怪笼：重建登记表
  }
  // 废弃矿井（96 格结构区）：中心蜡烛 → 洞穴蜘蛛刷怪笼
  for (let rx = Math.floor(x0 / 96) - 1; rx <= Math.floor((x0 + 15) / 96) + 1; rx++) {
    for (let rz = Math.floor(z0 / 96) - 1; rz <= Math.floor((z0 + 15) / 96) + 1; rz++) {
      const s = mineshaftCenter(rx, rz);
      if (!s || (s.x >> 4) !== c.cx || (s.z >> 4) !== c.cz) continue;
      const y = s.y!;
      const i = (s.x & 15) + (s.z & 15) * 16 + y * 256;
      const cur = c.data[i]!;
      if (cur === CANDLE) setSpawnerData(c, s.x, y, s.z, SPAWNER_CAVE_SPIDER);
      else if (isSpawnerBlock(cur)) registerSpawner(s.x, y, s.z, cur);
    }
  }
  // 要塞（128 格结构区）：东臂壁龛石砖 → 蠹虫刷怪笼（官方要塞蠹虫刷怪笼的项目位置近似）
  for (let rx = Math.floor(x0 / 128) - 1; rx <= Math.floor((x0 + 15) / 128) + 1; rx++) {
    for (let rz = Math.floor(z0 / 128) - 1; rz <= Math.floor((z0 + 15) / 128) + 1; rz++) {
      const s = strongholdCenter(rx, rz);
      if (!s) continue;
      const sx = s.x + 10, sy = s.y!, sz = s.z + 2;
      if ((sx >> 4) !== c.cx || (sz >> 4) !== c.cz) continue;
      const i = (sx & 15) + (sz & 15) * 16 + sy * 256;
      const cur = c.data[i]!;
      if (cur === STONE_BRICKS) setSpawnerData(c, sx, sy, sz, SPAWNER_SILVERFISH);
      else if (isSpawnerBlock(cur)) registerSpawner(sx, sy, sz, cur);
    }
  }
  // 第16波 试炼密室（192 格结构区）：四向壁龛蜡烛 → 僵尸/骷髅/蜘蛛刷怪笼（按坐标哈希三选一）
  for (let rx = Math.floor(x0 / 192) - 1; rx <= Math.floor((x0 + 15) / 192) + 1; rx++) {
    for (let rz = Math.floor(z0 / 192) - 1; rz <= Math.floor((z0 + 15) / 192) + 1; rz++) {
      const s = trialChamberCenter(rx, rz);
      if (!s) continue;
      const y = s.y! + 1;
      for (const [ax, az] of [[-10, 0], [10, 0], [0, -10], [0, 10]] as const) {
        const sx = s.x + ax, sz = s.z + az;
        if ((sx >> 4) !== c.cx || (sz >> 4) !== c.cz) continue;
        const i = (sx & 15) + (sz & 15) * 16 + y * 256;
        const cur = c.data[i]!;
        if (cur === CANDLE) {
          const pick = hash2(sx, sz, SEED ^ 0x7c2a);
          setSpawnerData(c, sx, y, sz, pick < 0.45 ? SPAWNER : pick < 0.75 ? SPAWNER_SKELETON : SPAWNER_SPIDER);
        } else if (isSpawnerBlock(cur)) registerSpawner(sx, y, sz, cur);
      }
    }
  }
}

/** 在区块创建后重放本区块覆盖的晶洞（幂等；ext 旁表写入）。 */
export function stampWorldgenExt(c: Chunk): void {
  stampDeepslateLayer(c); // R81：深板岩层/凝灰岩带（先于晶洞——晶洞 cur 守卫换装石质层）
  stampNetherSurface(c); // R78：下界群系地表（先于晶洞/樱花/残骸——STONE 守卫互斥，后写方不会覆盖已置换格）
  stampNetherOres(c); // R83：下界石英/金矿脉（只替换 STONE，不动地表）
  stampNetherFossils(c); // R83：下界化石（地下骨块肋架）
  stampNetherFortresses(c); // R83：下界要塞（跨桥 + 堡垒 + 烈焰刷怪笼）
  stampBastions(c); // R83：堡垒遗迹（黑石平台 + 鎏金黑石 + 岩浆池）
  stampNetherRuins(c); // R83：下界废弃传送门
  stampStructureSpawners(c); // 第10波：地牢/废弃矿井/要塞刷怪笼（u16 数据区直写，先于樱花——结构已有方块守卫）
  stampNetherVegetation(c); // R83：巨型菌/菌类/灵魂火/玄武岩柱（结构之后，空气守卫避免穿模）
  stampNetherTransition(c); // R83：群系边界过渡装饰（地表 h 之上）
  stampCoralReefs(c); // R82：珊瑚礁（WATER 守卫；珊瑚块走 EXT_GRID 数据区、株/扇走 setExt 旁表）
  const cx = c.cx, cz = c.cz;
  // 检查 3×3 邻域的 128 格区域（晶洞半径 ≤ 4.5，128 格区域间隔足够）
  for (let rx = (cx >> 3) - 1; rx <= (cx >> 3) + 1; rx++) {
    for (let rz = (cz >> 3) - 1; rz <= (cz >> 3) + 1; rz++) {
      const g = geodeCenter(rx, rz);
      if (!g) continue;
      stampGeode(c, g);
    }
  }
  // 樱花树（D537）：列扫描（树冠跨块 → ±3 列裕量；树干占 1 列）
  stampCherryTrees(c);
  stampBiomeDecor(c); // 第16波：子群系植被/细雪/恶地红沙（自然世界限定）
  stampEcology(c); // 第19波：自然生态补全（树种升级/蘑菇岛/灰化土/滴水石/海带·可可·发光藤）
  stampTrialSite(c); // 第19波：试炼密室大厅中央试炼刷怪笼 + 宝库房间宝库（u16 数据区幂等直写）
  // R29 残骸矿脉：96 格区域分组（6 区块/组），±1 邻域（矿脉蛇形 ≤5 块，间隔足够）
  for (let rx = Math.floor((cx * 16) / 96) - 1; rx <= Math.floor((cx * 16) / 96) + 1; rx++) {
    for (let rz = Math.floor((cz * 16) / 96) - 1; rz <= Math.floor((cz * 16) / 96) + 1; rz++) {
      const v = debrisVein(rx, rz);
      if (v) stampDebrisVein(c, v);
    }
  }
  // R33 埋藏宝藏：海岸沙滩下单宝箱（u8 直写，同晶洞外壳通道）
  stampBuriedTreasure(c);
}

/* —— 第16波：子群系植被装饰（自然世界限定）——
 * 在既有 4 基础群系地形之上，按 overworldBiomeAt 叠加：
 *   热带草原 → 金合欢平顶树（acacia 原木/木板 + 橡树叶冠）
 *   针叶林/雪原 → 云杉塔形树（spruce 原木 + 橡树叶分层）
 *   竹林 → 2-4 格竹子
 *   草甸 → 多花带
 *   恶地 → 红沙斑块；雪原/针叶林 → 稀疏细雪片
 * 全部确定性 hash（禁 Math.random），只替换空气/草面，跨区块 ±3 列裕量。
 * 奇观世界跳过（保持既有美术与性能口径）；下界/末地跳过（各自有专属 pass）。 */
function chunkBlockAt(c: Chunk, x: number, y: number, z: number): number {
  if ((x >> 4) !== c.cx || (z >> 4) !== c.cz || y < 0 || y >= 256 || !c.data) return -1;
  return c.data[(x & 15) + (z & 15) * 16 + y * 256];
}
function putWorldBlock(c: Chunk, x: number, y: number, z: number, t: number, onlyAir = false): void {
  if ((x >> 4) !== c.cx || (z >> 4) !== c.cz || y < 1 || y >= 256 || !c.data) return;
  const i = (x & 15) + (z & 15) * 16 + y * 256;
  if (onlyAir && c.data[i] !== AIR) return;
  if (t <= 255 || isExtGridBlock(t)) {
    c.data[i] = t;
    c.ext?.delete(i);
  } else setExt(c, x, y, z, t);
}
/** 树冠只落空气（不覆盖已盖章结构/玩家方块）。 */
function putLeaf(c: Chunk, x: number, y: number, z: number): void {
  if (chunkBlockAt(c, x, y, z) === AIR) putWorldBlock(c, x, y, z, LEAVES);
}
/** W19：指定叶型的树冠（只落空气；新树叶均为 EXT_GRID 整格 → 数据区主通道）。 */
function putLeafOf(c: Chunk, x: number, y: number, z: number, leaf: number): void {
  if (chunkBlockAt(c, x, y, z) === AIR) putWorldBlock(c, x, y, z, leaf);
}
/** 探针统计（tools/gen_cost_probe.mjs）：stampBiomeDecor 的累计耗时与调用数。
 *  仅计时，不参与生成决策 —— 生成输出与此前逐块一致。 */
export const extProbeState = { biomeDecorMs: 0, biomeDecorChunks: 0 };
function stampBiomeDecor(c: Chunk): void {
  if (!c.data || FANTASY_WORLD || NETHER_WORLD || END_WORLD) return;
  const _tDeco = performance.now();
  const x0 = c.cx * 16 - 3, z0 = c.cz * 16 - 3;
  for (let x = x0; x < x0 + 22; x++) {
    for (let z = z0; z < z0 + 22; z++) {
      const bio = overworldBiomeAt(x, z);
      if (bio === 'nether' || bio === 'end') continue;
      // 预算前置：先用一列 hash 判断本列是否可能产出装饰，避免对绝大多数列调用 heightAt。
      // 树木 0.6%-5%，草甸花 3%，恶地红沙 35%，细雪仅 3×3 锚点（x/z%3==0）。
      const roll = hash2(x, z, SEED ^ 0xb1ac);
      const wantsTree = (bio === 'savanna' && roll < 0.006)
        || ((bio === 'taiga' || bio === 'snow') && roll < 0.008)
        || (bio === 'bamboo_jungle' && roll < 0.05)
        || ((bio === 'plains' || bio === 'cherry_grove') && roll < 0.006);
      const wantsPowder = (bio === 'taiga' || bio === 'snow') && roll < 0.0016 && x % 3 === 0 && z % 3 === 0;
      const wantsFloor = (bio === 'badlands' && roll < 0.35) || (bio === 'desert' && roll < 0.9) || (bio === 'meadow' && roll < 0.03);
      if (!wantsTree && !wantsPowder && !wantsFloor) continue;
      const h = heightAt(x, z);
      if (h <= SEA + 2 || h > 120) continue;
      // 跨区块树木：本区块外列按「陆地草面」近似，树干写入会被 putWorldBlock 过滤，
      // 但树冠可正确落进本区块（与邻区块自身的扫描结果一致）。
      const inside = (x >> 4) === c.cx && (z >> 4) === c.cz;
      const surf = inside ? chunkBlockAt(c, x, h, z) : GRASS;
      const above = inside ? chunkBlockAt(c, x, h + 1, z) : AIR;
      // 沙漠：草面 → 沙面（群系身份成立；90% 列转换，保留少量草斑为项目口径）
      if (bio === 'desert' && above === AIR && (surf === GRASS || surf === DIRT)) {
        putWorldBlock(c, x, h, z, SAND);
        continue;
      }
      // 恶地：草面 → 红沙斑块（低频，避免整片换色；有植被/作物时跳过，保住村庄农田）
      if (bio === 'badlands' && above === AIR && (surf === GRASS || surf === DIRT)) {
        putWorldBlock(c, x, h, z, RED_SAND);
        continue;
      }
      // 细雪片：3×3 低频（雪原/针叶林）
      if (wantsPowder && (surf === SNOW || surf === GRASS) && above === AIR) {
        for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) {
          const px = x + dx, pz = z + dz;
          if (heightAt(px, pz) !== h) continue;
          if (chunkBlockAt(c, px, h + 1, pz) !== AIR) continue; // 作物/建筑上方不覆盖
          const ps = chunkBlockAt(c, px, h, pz);
          if (ps === SNOW || ps === GRASS || ps === DIRT) putWorldBlock(c, px, h, pz, POWDER_SNOW);
        }
        continue;
      }
      if (above !== AIR) continue;
      if (bio === 'savanna' && surf === GRASS) {
        const th = 4 + (hash2(x, z, SEED ^ 0xb1a4) * 3 | 0);
        const log = woodId(3, 0);
        for (let dy = 1; dy <= th; dy++) putWorldBlock(c, x, h + dy, z, log);
        // W19：冠层改用金合欢叶（此前橡木 LEAVES + 木板芯的近似已退役）
        for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
          if (Math.abs(dx) + Math.abs(dz) > 3) continue;
          putLeafOf(c, x + dx, h + th, z + dz, LEAVES_ACACIA);
          if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) putLeafOf(c, x + dx, h + th, z + dz, LEAVES_ACACIA);
        }
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) putLeafOf(c, x + dx, h + th + 1, z + dz, LEAVES_ACACIA);
      } else if ((bio === 'taiga' || bio === 'snow') && (surf === GRASS || surf === SNOW)) {
        const th = 6 + (hash2(x, z, SEED ^ 0xb1a6) * 4 | 0);
        const log = woodId(0, 0);
        for (let dy = 1; dy <= th; dy++) putWorldBlock(c, x, h + dy, z, log);
        for (let layer = 0; layer < 4; layer++) {
          const rad = layer === 0 ? 1 : layer === 1 ? 2 : 2;
          const ly = h + th - 4 + layer;
          for (let dx = -rad; dx <= rad; dx++) for (let dz = -rad; dz <= rad; dz++) {
            if (Math.abs(dx) + Math.abs(dz) > rad + 1) continue;
            if (dx === 0 && dz === 0) continue;
            putLeafOf(c, x + dx, ly, z + dz, LEAVES_SPRUCE);
          }
        }
        putLeafOf(c, x, h + th + 1, z, LEAVES_SPRUCE);
      } else if (bio === 'bamboo_jungle' && surf === GRASS_JUNGLE) {
        const n = 2 + (hash2(x, z, SEED ^ 0xb1a8) * 3 | 0);
        for (let dy = 1; dy <= n; dy++) putWorldBlock(c, x, h + dy, z, BAMBOO);
      } else if (bio === 'meadow' && surf === GRASS) {
        const r = hash2(x, z, SEED ^ 0xb1aa);
        const flower = r < 0.3 ? DANDELION : r < 0.5 ? POPPY : r < 0.65 ? ALLIUM : r < 0.78 ? CORNFLOWER : r < 0.9 ? AZURE_BLUET : OXEYE_DAISY;
        putWorldBlock(c, x, h + 1, z, flower);
      } else if ((bio === 'plains' || bio === 'cherry_grove') && surf === GRASS) {
        putWorldBlock(c, x, h + 1, z, TALL_GRASS);
      }
    }
  }
  extProbeState.biomeDecorMs += performance.now() - _tDeco;
  extProbeState.biomeDecorChunks++;
}

/** 樱花树重放：树干 4-5 格 CHERRY_LOG + 冠层 CHERRY_LEAVES（球状 3 层）。 */
function stampCherryTrees(c: Chunk): void {
  if (!c.data) return;
  for (let x = c.cx * 16 - 3; x < c.cx * 16 + 19; x++) {
    for (let z = c.cz * 16 - 3; z < c.cz * 16 + 19; z++) {
      if (!cherryTreeAt(x, z)) continue;
      const h = heightAt(x, z);
      const trunk = 4 + (hash2(x, z, GEODE_SALT ^ 0xc403) % 2);
      // 树干（只落位在原为草/泥/空气的列——覆盖既有植被可以接受，简化）
      for (let dy = 1; dy <= trunk; dy++) setExt(c, x, h + dy, z, CHERRY_LOG);
      // 冠层：3 层球状粉叶
      for (let dy = 0; dy <= 2; dy++) {
        const ly = h + trunk + dy - 1;
        const rad = dy === 1 ? 3 : 2;
        for (let dx = -rad; dx <= rad; dx++) {
          for (let dz = -rad; dz <= rad; dz++) {
            if (dx * dx + dz * dz > rad * rad + 1) continue;
            if (dx === 0 && dz === 0 && dy < 2) continue; // 树干穿冠
            setExtLeaf(c, x + dx, ly, z + dz);
          }
        }
      }
    }
  }
}
function setExt(c: Chunk, x: number, y: number, z: number, t: number): void {
  if ((x >> 4) !== c.cx || (z >> 4) !== c.cz || y < 1 || y >= 256) return;
  const i = (x & 15) + (z & 15) * 16 + y * 256;
  if (!c.data) return;
  if (!c.ext) c.ext = new Map<number, number>();
  c.ext.set(i, t);
  c.data[i] = AIR;
}
function setExtLeaf(c: Chunk, x: number, y: number, z: number): void {
  if ((x >> 4) !== c.cx || (z >> 4) !== c.cz || y < 1 || y >= 256) return;
  const i = (x & 15) + (z & 15) * 16 + y * 256;
  if (!c.data) return;
  const cur = c.data[i];
  if (cur !== AIR) return; // 树叶只落空格
  if (!c.ext) c.ext = new Map<number, number>();
  if (c.ext.has(i)) return;
  c.ext.set(i, CHERRY_LEAVES);
  c.data[i] = AIR;
}
function stampGeode(c: Chunk, g: { x: number; y: number; z: number; r: number }): void {
  const r = Math.ceil(g.r);
  const r2 = g.r * g.r;
  // 第15波：晶洞内层改为「紫水晶块壳 + 空心腔」，母岩点缀内表面并从空气侧长芽/簇。
  // 官方 /w/Amethyst_Geode：外层平滑玄武岩 / 中层方解石 / 内层紫水晶块 + 空心晶洞；
  // 母岩（Budding Amethyst）沿内壁分布，芽/簇贴壁生长。r 3.5-4.5 → 腔半径 1.1-2.1。
  const hollowR = Math.max(1.0, g.r - 2.4);
  const budding: Array<[number, number, number]> = [];
  for (let dx = -r; dx <= r; dx++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dz = -r; dz <= r; dz++) {
        const wx = g.x + dx, wy = g.y + dy, wz = g.z + dz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > r2) continue;
        const lx = wx & 15, lz = wz & 15;
        if ((wx >> 4) !== c.cx || (wz >> 4) !== c.cz) continue;
        const i = lx + lz * 16 + wy * 256;
        if (wy < 1 || wy >= 256) continue;
        if (!c.data) continue;
        // 只替换石质/土层（不切入洞穴空气与水体——官方晶洞嵌入岩层）
        const cur = c.data[i];
        if (cur === AIR || cur === WATER) continue;
        const shell = Math.sqrt(d2);
        if (shell > g.r - 0.6) { c.data[i] = BASALT; continue; } // 外层真玄武岩 923
        else if (shell > g.r - 1.4) { c.data[i] = CALCITE; continue; } // 中层真方解石 977
        else if (shell <= hollowR) { c.data[i] = AIR; continue; } // 空心腔（晶洞中心）
        // 内层紫水晶块（604）/ 母岩（1666，hash 门控点缀内壁）
        const hv = hash2(wx * 7 + wy * 13, wz * 11 - wy * 5, GEODE_SALT ^ 0xa3e1);
        if (hv < 0.18) {
          c.data[i] = BUDDING_AMETHYST;
          budding.push([wx, wy, wz]);
          registerBuddingAmethyst(wx, wy, wz); // 生长登记（区块卸载时注销）
        } else c.data[i] = AMETHYST_BLOCK;
      }
    }
  }
  // 第二遍：母岩的每个空面按 hash 长芽/簇（确定性；跨区块面留给相邻区块自己的盖章/生长）。
  for (const [bx, by, bz] of budding) {
    for (let face = 0; face < AMETHYST_FACE_DIRS.length; face++) {
      const [dx, dy, dz] = AMETHYST_FACE_DIRS[face]!;
      const tx = bx + dx, ty = by + dy, tz = bz + dz;
      if ((tx >> 4) !== c.cx || (tz >> 4) !== c.cz || ty < 1 || ty >= 256) continue;
      const i = (tx & 15) + (tz & 15) * 16 + ty * 256;
      if (!c.data || c.data[i] !== AIR) continue;
      if (c.ext?.has(i)) continue;
      const hv = hash2(tx * 17 + ty * 3, tz * 19 - ty * 7, GEODE_SALT ^ 0xb7e5);
      if (hv >= 0.55) continue;
      const stage = hv < 0.28 ? 0 : hv < 0.4 ? 1 : hv < 0.5 ? 2 : 3;
      setExt(c, tx, ty, tz, amethystBudId(face, stage));
    }
  }
}
/** 契约测试入口：晶洞盖章纯函数（不经过 stampWorldgenExt 的其它结构）。 */
export const stampGeodeForTest = stampGeode;
void AIR; void STONE;
