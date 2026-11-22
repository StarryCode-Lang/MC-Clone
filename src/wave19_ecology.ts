/* 我的世界 — 网页版 · 第19波（W19）自然生态世界生成补全
 *
 * 独立后处理通道：在 extworldgen.stampWorldgenExt 末尾（stampBiomeDecor 之后）调用。
 * 全部为**确定性 hash2**（禁 Math.random）的地块装饰/植被盖章，只写区块数据区与 ext 旁表，
 * 不触碰 heightAt / genChunkData —— wasm parity（genChunkData 数据区指纹）零漂移，
 * 可观察世界输出改变 → WORLDGEN_VERSION 38→39 使缓存命名空间整体失效。
 *
 * 内容（官方依据 minecraft.wiki，2026-11-22 抓取；数值为项目近似口径）：
 *   - 树种升级：针叶林/雪原云杉冠用 LEAVES_SPRUCE、热带草原冠用 LEAVES_ACACIA
 *     （在 extworldgen 既有 stampBiomeDecor 分支内切叶型）。
 *   - 新树种：白桦（plains/meadow/taiga 低密度）/ 丛林巨树（jungle/bamboo_jungle 9-13 高）/
 *     深色橡木 2×2（taiga 低密度；本项目无 dark_forest 命名群系）/ 红树（swamp）。
 *   - 蘑菇岛：512 格 cell、~10% 门控 + 水面附近守卫；地表 → MYCELIUM + 巨型蘑菇。
 *   - 灰化土/砂土斑块：taiga/snow 草面 → PODZOL；savanna/badlands 草面 → COARSE_DIRT
 *     （要求 above === AIR，村庄农田不被覆盖）。
 *   - 滴水石洞穴：既有空气腔（地牢/矿井/晶洞腔）中低频石锥 + 地面 3×3 滴水石簇；
 *     只替换空气/石质地面，不挖洞、不改地形高度。
 *   - 自然植被来源：海底海带柱（KELP）/ 丛林原木侧面可可果 / 洞穴顶部发光浆果藤 /
 *     丛林·竹林边缘补竹。
 * 边界：KELP_PLANT 未单独注册（KELP 单 ID 按柱状复用）；气生根用红树原木近似；
 * 蘑菇岛受 heightAt 不可改写限制，落在水面附近的浅滩/海岸列上（不生成新陆地块）。
 */
import {
  AIR, WATER, STONE, COBBLE, DEEPSLATE, CALCITE, DIRT, GRASS, GRASS_JUNGLE, GRASS_SWAMP, SAND, GRAVEL, SNOW,
  PODZOL, COARSE_DIRT, MYCELIUM, MUSHROOM_STEM, MUSHROOM_RED_BLOCK, MUSHROOM_BROWN_BLOCK,
  MUSHROOM_RED, MUSHROOM_BROWN, KELP, BAMBOO, cocoaId,
  LEAVES_BIRCH, LEAVES_JUNGLE, LEAVES_DARK_OAK, LEAVES_MANGROVE,
  GLOW_VINE, GLOW_VINE_BERRIES, DRIPSTONE_BLOCK, dripstonePointId, isExtGridBlock, woodId,
} from './blocks';
import { FANTASY_WORLD, NETHER_WORLD, END_WORLD, SEA, H, SEED } from './config';
import { heightAt, overworldBiomeAt } from './worldgen';
import { hash2 } from './noise';
import type { Chunk } from './chunktypes';

/** 生态后处理盐值域。 */
const ECO_SALT = 0x19e0;

/* ============================================================
   区块读写助手（等价 extworldgen 私有实现；不改既有助手语义）
   ============================================================ */
function ecoGet(c: Chunk, x: number, y: number, z: number): number {
  if ((x >> 4) !== c.cx || (z >> 4) !== c.cz || y < 0 || y >= H || !c.data) return -1;
  return c.data[(x & 15) + (z & 15) * 16 + y * 256];
}
/** 整格/普通方块直写数据区；非整格 ext 状态件走旁表（与 putWorldBlock 同语义）。 */
function ecoPut(c: Chunk, x: number, y: number, z: number, t: number, onlyAir = false): void {
  if ((x >> 4) !== c.cx || (z >> 4) !== c.cz || y < 1 || y >= H || !c.data) return;
  const i = (x & 15) + (z & 15) * 16 + y * 256;
  if (onlyAir && c.data[i] !== AIR) return;
  if (t <= 255 || isExtGridBlock(t)) {
    c.data[i] = t;
    c.ext?.delete(i);
  } else {
    if (!c.ext) c.ext = new Map<number, number>();
    c.ext.set(i, t);
    c.data[i] = AIR;
  }
}
/** 只有空格才放置（植被不覆盖结构/地形）。 */
function ecoPutAir(c: Chunk, x: number, y: number, z: number, t: number): boolean {
  if (ecoGet(c, x, y, z) !== AIR) return false;
  ecoPut(c, x, y, z, t);
  return true;
}
const isSolid = (t: number): boolean => t !== AIR && t !== WATER && t !== -1;

/** 本区块内该列地表格（用于树木落地守卫）。 */
function surfaceAt(c: Chunk, x: number, h: number, z: number): number {
  const t = ecoGet(c, x, h, z);
  return t === -1 ? GRASS : t; // 跨块列按草面近似（与 stampBiomeDecor 同口径）
}
function isGrassy(t: number): boolean {
  return t === GRASS || t === GRASS_JUNGLE || t === GRASS_SWAMP || t === DIRT || t === PODZOL || t === MYCELIUM;
}

/* ============================================================
   1. 树种升级/新增
   ============================================================ */
/** 树冠：只落空气，指定叶型（新叶均为 EXT_GRID 整格 → 数据区主通道）。 */
function canopy(c: Chunk, x: number, y: number, z: number, leaf: number): void {
  if (ecoGet(c, x, y, z) === AIR) ecoPut(c, x, y, z, leaf);
}

/** 白桦：细高树干 + 紧凑冠（plains/meadow/taiga 低密度）。 */
function stampBirch(c: Chunk, x: number, z: number, h: number): void {
  const th = 5 + ((hash2(x, z, ECO_SALT ^ 0x21) * 3) | 0); // 5-7
  const log = woodId(1, 0);
  for (let dy = 1; dy <= th; dy++) ecoPut(c, x, h + dy, z, log, true);
  for (let dy = -2; dy <= 1; dy++) {
    const ly = h + th + dy;
    const r = dy === 0 ? 2 : dy === -1 ? 2 : 1;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (dx === 0 && dz === 0) continue;
      if (dx * dx + dz * dz > r * r + 1) continue;
      canopy(c, x + dx, ly, z + dz, LEAVES_BIRCH);
    }
  }
  canopy(c, x, h + th + 2, z, LEAVES_BIRCH);
}

/** 丛林巨树：高 9-13、半径 3 冠（jungle/bamboo_jungle）。 */
function stampJungleGiant(c: Chunk, x: number, z: number, h: number): void {
  const th = 9 + ((hash2(x, z, ECO_SALT ^ 0x31) * 5) | 0); // 9-13
  const log = woodId(2, 0);
  for (let dy = 1; dy <= th; dy++) ecoPut(c, x, h + dy, z, log, true);
  // 三层宽冠（下层半径 3 / 中层 3 / 顶层 2），只落空
  for (let layer = 0; layer < 3; layer++) {
    const ly = h + th - 2 + layer;
    const r = layer === 2 ? 2 : 3;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (dx === 0 && dz === 0 && layer < 2) continue;
      if (dx * dx + dz * dz > r * r + 1) continue;
      canopy(c, x + dx, ly, z + dz, LEAVES_JUNGLE);
    }
  }
  canopy(c, x, h + th + 1, z, LEAVES_JUNGLE);
}

/** 深色橡木：2×2 树干 + 宽冠（taiga 低密度）。 */
function stampDarkOak(c: Chunk, x: number, z: number, h: number): void {
  const th = 5 + ((hash2(x, z, ECO_SALT ^ 0x41) * 3) | 0); // 5-7
  const log = woodId(4, 0);
  for (let dy = 1; dy <= th; dy++) {
    ecoPut(c, x, h + dy, z, log, true);
    ecoPut(c, x + 1, h + dy, z, log, true);
    ecoPut(c, x, h + dy, z + 1, log, true);
    ecoPut(c, x + 1, h + dy, z + 1, log, true);
  }
  for (let layer = 0; layer < 2; layer++) {
    const ly = h + th + layer - 1;
    const r = 3;
    for (let dx = -r; dx <= r + 1; dx++) for (let dz = -r; dz <= r + 1; dz++) {
      if (dx === 0 && dz === 0) continue;
      if (dx * dx + dz * dz > r * r + 2) continue;
      canopy(c, x + dx, ly, z + dz, LEAVES_DARK_OAK);
    }
  }
  for (let dx = 0; dx <= 1; dx++) for (let dz = 0; dz <= 1; dz++) canopy(c, x + dx, h + th + 1, z + dz, LEAVES_DARK_OAK);
}

/** 红树：矮树干 + 气生根（原木近似）+ 垂冠（swamp）。 */
function stampMangrove(c: Chunk, x: number, z: number, h: number): void {
  const th = 4 + ((hash2(x, z, ECO_SALT ^ 0x51) * 3) | 0); // 4-6
  const log = woodId(5, 0);
  for (let dy = 1; dy <= th; dy++) ecoPut(c, x, h + dy, z, log, true);
  // 气生根：四个水平邻格的地表换成原木柱（贴地 1 格；既有地表被根覆盖为项目近似）
  let roots = 0;
  for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
    if (roots >= 2) break;
    if (hash2(x + dx, z + dz, ECO_SALT ^ 0x52) >= 0.55) continue;
    const s = surfaceAt(c, x + dx, heightAt(x + dx, z + dz), z + dz);
    if (!isGrassy(s)) continue;
    ecoPut(c, x + dx, heightAt(x + dx, z + dz), z + dz, log);
    roots++;
  }
  for (let dy = -1; dy <= 1; dy++) {
    const ly = h + th + dy;
    const r = dy === 0 ? 2 : 1;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (dx === 0 && dz === 0) continue;
      canopy(c, x + dx, ly, z + dz, LEAVES_MANGROVE);
    }
  }
}

/** 树列门控：陆地草面 + 上方空气 + 不在水/建筑上。 */
function treeSite(c: Chunk, x: number, z: number): number {
  const h = heightAt(x, z);
  if (h <= SEA + 2 || h >= H - 24) return -1;
  if (!isGrassy(surfaceAt(c, x, h, z))) return -1;
  const above = ecoGet(c, x, h + 1, z);
  if (above !== AIR) return -1;
  return h;
}

function stampNewTrees(c: Chunk): void {
  const x0 = c.cx * 16 - 4, z0 = c.cz * 16 - 4;
  for (let x = x0; x < x0 + 24; x++) {
    for (let z = z0; z < z0 + 24; z++) {
      const bio = overworldBiomeAt(x, z);
      const roll = hash2(x, z, ECO_SALT ^ 0x61);
      // 先按预算门控（避免对绝大多数列调用 heightAt）
      const wantsBirch = (bio === 'plains' || bio === 'meadow') ? roll < 0.006 : bio === 'taiga' ? roll < 0.004 : false;
      const wantsGiant = (bio === 'jungle' || bio === 'bamboo_jungle') && roll < 0.012;
      const wantsDark = bio === 'taiga' && roll < 0.003;
      const wantsMangrove = bio === 'swamp' && roll < 0.013;
      if (!wantsBirch && !wantsGiant && !wantsDark && !wantsMangrove) continue;
      const h = treeSite(c, x, z);
      if (h < 0) continue;
      if (wantsGiant) stampJungleGiant(c, x, z, h);
      else if (wantsMangrove) stampMangrove(c, x, z, h);
      else if (wantsDark) stampDarkOak(c, x, z, h);
      else stampBirch(c, x, z, h);
    }
  }
}

/* ============================================================
   2. 蘑菇岛
   ============================================================ */
const MUSHROOM_CELL = 512;
/** 蘑菇岛中心（512 格 cell、~10% 门控；仅水面附近浅滩/海岸）。 */
export function mushroomIslandAt(x: number, z: number): { x: number; z: number; r: number } | null {
  const rx = Math.floor(x / MUSHROOM_CELL), rz = Math.floor(z / MUSHROOM_CELL);
  const r0 = hash2(rx * 37 + 11, rz * 37 + 19, SEED ^ ECO_SALT ^ 0x71);
  if (r0 > 0.1) return null;
  const cx = rx * MUSHROOM_CELL + 48 + ((r0 * 7919) | 0) % (MUSHROOM_CELL - 96);
  const cz = rz * MUSHROOM_CELL + 48 + ((hash2(cx, rz, SEED ^ ECO_SALT ^ 0x72) * 7919) | 0) % (MUSHROOM_CELL - 96);
  const h = heightAt(cx, cz);
  // 只在海平面附近的浅滩/海岸（heightAt 不可改写 → 不生成新陆地块，只装饰既有岸线）
  if (h < SEA - 4 || h > SEA + 3) return null;
  const r = 8 + (hash2(cx, cz, SEED ^ ECO_SALT ^ 0x73) % 7); // 8-14
  return { x: cx, z: cz, r };
}
/** 点是否落在蘑菇岛范围内（供后续生物层判定）。 */
export function isMushroomIslandAt(x: number, z: number): boolean {
  const isl = mushroomIslandAt(x, z);
  if (!isl) return false;
  const dx = x - isl.x, dz = z - isl.z;
  return dx * dx + dz * dz <= isl.r * isl.r;
}

/** 巨型蘑菇：4-5 高菌柄 + 两三层红/棕蘑菇块冠。 */
function stampHugeMushroom(c: Chunk, x: number, z: number, h: number, red: boolean): void {
  const stemH = 4 + ((hash2(x, z, ECO_SALT ^ 0x81) * 2) | 0);
  const cap = red ? MUSHROOM_RED_BLOCK : MUSHROOM_BROWN_BLOCK;
  for (let dy = 1; dy <= stemH; dy++) ecoPut(c, x, h + dy, z, MUSHROOM_STEM, true);
  const y0 = h + stemH;
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
    canopy(c, x + dx, y0, z + dz, cap); // 只落空（不覆盖树干）
  }
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    if (dx === 0 && dz === 0) continue;
    canopy(c, x + dx, y0 + 1, z + dz, cap);
  }
  canopy(c, x, y0 + 2, z, cap);
}

function stampMushroomIslands(c: Chunk): void {
  const x0 = c.cx * 16, z0 = c.cz * 16;
  const rx0 = Math.floor((x0 - 16) / MUSHROOM_CELL), rx1 = Math.floor((x0 + 31) / MUSHROOM_CELL);
  const rz0 = Math.floor((z0 - 16) / MUSHROOM_CELL), rz1 = Math.floor((z0 + 31) / MUSHROOM_CELL);
  for (let rx = rx0; rx <= rx1; rx++) {
    for (let rz = rz0; rz <= rz1; rz++) {
      // 用 cell 内任意点取中心（函数按 cell 定位）
      const isl = mushroomIslandAt(rx * MUSHROOM_CELL + 256, rz * MUSHROOM_CELL + 256);
      if (!isl) continue;
      if (isl.x + isl.r < x0 || isl.x - isl.r > x0 + 15 || isl.z + isl.r < z0 || isl.z - isl.r > z0 + 15) continue;
      const r2 = isl.r * isl.r;
      for (let dx = -isl.r; dx <= isl.r; dx++) {
        for (let dz = -isl.r; dz <= isl.r; dz++) {
          if (dx * dx + dz * dz > r2) continue;
          const wx = isl.x + dx, wz = isl.z + dz;
          if ((wx >> 4) !== c.cx || (wz >> 4) !== c.cz) continue;
          const h = heightAt(wx, wz);
          if (h < SEA - 4 || h > SEA + 3) continue;
          const surf = ecoGet(c, wx, h, wz);
          if (!(surf === SAND || surf === DIRT || surf === GRASS || surf === GRAVEL || surf === SNOW)) continue;
          if (ecoGet(c, wx, h + 1, wz) !== AIR) continue;
          ecoPut(c, wx, h, wz, MYCELIUM);
          // 小蘑菇点缀（红/棕）
          if (hash2(wx, wz, ECO_SALT ^ 0x82) < 0.06) {
            ecoPutAir(c, wx, h + 1, wz, hash2(wx, wz, ECO_SALT ^ 0x83) < 0.5 ? MUSHROOM_RED : MUSHROOM_BROWN);
          }
        }
      }
      // 2-4 棵巨型蘑菇（位置由岛心哈希决定，确定性）
      const n = 2 + ((hash2(isl.x, isl.z, ECO_SALT ^ 0x84) * 3) | 0);
      for (let k = 0; k < n; k++) {
        const ang = hash2(isl.x + k * 13, isl.z - k * 7, ECO_SALT ^ 0x85) * Math.PI * 2;
        const dist = 2 + hash2(isl.x - k * 5, isl.z + k * 11, ECO_SALT ^ 0x86) * (isl.r - 4);
        const mx = isl.x + Math.round(Math.cos(ang) * dist);
        const mz = isl.z + Math.round(Math.sin(ang) * dist);
        if ((mx >> 4) !== c.cx || (mz >> 4) !== c.cz) continue;
        const h = heightAt(mx, mz);
        if (ecoGet(c, mx, h, mz) !== MYCELIUM || ecoGet(c, mx, h + 1, mz) !== AIR) continue;
        stampHugeMushroom(c, mx, mz, h, hash2(mx, mz, ECO_SALT ^ 0x87) < 0.5);
      }
    }
  }
}

/* ============================================================
   3. 灰化土 / 砂土斑块
   ============================================================ */
function stampSoilPatches(c: Chunk): void {
  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const x = c.cx * 16 + lx, z = c.cz * 16 + lz;
    const bio = overworldBiomeAt(x, z);
    const podzol = (bio === 'taiga' || bio === 'snow') && hash2(x, z, ECO_SALT ^ 0x91) < 0.06;
    const coarse = (bio === 'savanna' || bio === 'badlands') && hash2(x, z, ECO_SALT ^ 0x92) < 0.07;
    if (!podzol && !coarse) continue;
    const h = heightAt(x, z);
    if (h <= SEA || h >= H - 4) continue;
    const surf = ecoGet(c, x, h, z);
    if (surf !== GRASS) continue;             // 只换草面（雪面/沙面/道路不动）
    if (ecoGet(c, x, h + 1, z) !== AIR) continue; // 作物/建筑/植被上方保留（村庄农田安全）
    ecoPut(c, x, h, z, podzol ? PODZOL : COARSE_DIRT);
  }
}

/* ============================================================
   4. 滴水石洞穴
   ============================================================ */
const CAVE_DRIP_SALT = 0x1a01;
/** 可铺滴水石的地面材料（结构木板/羊毛等不替换）。 */
const FLOOR_OK = new Set<number>([STONE, COBBLE, DEEPSLATE, GRAVEL, DIRT, CALCITE]);
function stampDripstoneCaves(c: Chunk): void {
  for (let y = 8; y <= 40; y++) {
    for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
      const x = c.cx * 16 + lx, z = c.cz * 16 + lz;
      const i = lx + lz * 16 + y * 256;
      if (!c.data || c.data[i] !== AIR) continue;
      const above = y + 1 < H ? c.data[lx + lz * 16 + (y + 1) * 256] : STONE;
      const below = y > 0 ? c.data[lx + lz * 16 + (y - 1) * 256] : STONE;
      const r = hash2(x * 3 + y, z * 5 - y, ECO_SALT ^ CAVE_DRIP_SALT);
      // 下垂石锥（天花板）：上方实心
      if (isSolid(above) && r < 0.02) {
        ecoPut(c, x, y, z, dripstonePointId(0, 0));
        continue;
      }
      // 上指石锥（地面）：下方实心、上方空气
      if (isSolid(below) && r < 0.02) {
        ecoPut(c, x, y, z, dripstonePointId(1, 0));
        continue;
      }
      // 地面 3×3 滴水石簇（低频；只换石质地面，不动结构木板/宝箱）
      if (isSolid(below) && hash2(x, z, ECO_SALT ^ 0x1a02) < 0.0022) {
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
          const px = x + dx, pz = z + dz;
          if ((px >> 4) !== c.cx || (pz >> 4) !== c.cz) continue;
          const pi = (px & 15) + (pz & 15) * 16 + (y - 1) * 256;
          const pAbove = (px & 15) + (pz & 15) * 16 + y * 256;
          if (c.data[pi] === undefined) continue;
          if (!FLOOR_OK.has(c.data[pi])) continue;
          if (c.data[pAbove] !== AIR) continue;
          c.data[pi] = DRIPSTONE_BLOCK;
        }
      }
    }
  }
}

/* ============================================================
   5. 自然植被：海带 / 可可果 / 发光浆果藤 / 竹子
   ============================================================ */
function stampKelp(c: Chunk): void {
  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const x = c.cx * 16 + lx, z = c.cz * 16 + lz;
    const h = heightAt(x, z);
    if (h < 2 || h >= SEA - 1) continue; // 只深海床（浅滩列留给珊瑚/海草口径）
    const surf = ecoGet(c, x, h, z);
    if (!(surf === SAND || surf === GRAVEL || surf === DIRT)) continue;
    if (ecoGet(c, x, h + 1, z) !== WATER) continue;
    if (hash2(x, z, ECO_SALT ^ 0xa1) >= 0.028) continue;
    const len = 2 + ((hash2(x, z, ECO_SALT ^ 0xa2) * 7) | 0); // 2-8
    for (let dy = 1; dy <= len; dy++) {
      if (ecoGet(c, x, h + dy, z) !== WATER) break;
      ecoPut(c, x, h + dy, z, KELP);
    }
  }
}

/** 可可果：丛林原木（woodId(2,0)）四侧挂果（age 0-2）。 */
function stampCocoa(c: Chunk): void {
  const jungleLog = woodId(2, 0);
  const dirs: ReadonlyArray<readonly [number, number]> = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const x = c.cx * 16 + lx, z = c.cz * 16 + lz;
    if (hash2(x, z, ECO_SALT ^ 0xb1) >= 0.07) continue; // 先按列门控（省逐格扫描）
    for (let y = 2; y < H - 2; y++) {
      if (ecoGet(c, x, y, z) !== jungleLog) continue;
      for (let face = 0; face < 4; face++) {
        const [dx, dz] = dirs[face]!;
        if (ecoGet(c, x + dx, y, z + dz) !== AIR) continue;
        if (hash2(x + dx * 7, y * 13 + (z + dz), ECO_SALT ^ 0xb2) >= 0.12) continue;
        const age = (hash2(x + dx, y * 3 + (z + dz), ECO_SALT ^ 0xb3) * 3) | 0;
        ecoPut(c, x + dx, y, z + dz, cocoaId(age, face));
      }
    }
  }
}

/** 发光浆果藤：洞穴顶部（下方空气、上方实心）低频；有果 + 1-2 格无果藤。 */
function stampGlowVines(c: Chunk): void {
  for (let y = 3; y <= 40; y++) {
    for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
      const x = c.cx * 16 + lx, z = c.cz * 16 + lz;
      if (!c.data) continue;
      const i = lx + lz * 16 + y * 256;
      if (c.data[i] !== AIR) continue;
      const above = y + 1 < H ? c.data[lx + lz * 16 + (y + 1) * 256] : STONE;
      if (!isSolid(above)) continue;
      if (hash2(x, z + y * 31, ECO_SALT ^ 0xc1) >= 0.012) continue;
      ecoPut(c, x, y, z, GLOW_VINE_BERRIES);
      const len = 1 + ((hash2(x + 7, z - y, ECO_SALT ^ 0xc2) * 2) | 0);
      for (let k = 1; k <= len; k++) {
        if (!ecoPutAir(c, x, y - k, z, GLOW_VINE)) break;
      }
    }
  }
}

/** 竹林/丛林边缘补竹（群系边界两列内）。 */
function stampJungleBamboo(c: Chunk): void {
  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const x = c.cx * 16 + lx, z = c.cz * 16 + lz;
    const bio = overworldBiomeAt(x, z);
    if (bio !== 'jungle' && bio !== 'bamboo_jungle') continue;
    if (hash2(x, z, ECO_SALT ^ 0xd1) >= 0.03) continue;
    const nb = overworldBiomeAt(x + 5, z) !== bio || overworldBiomeAt(x, z + 5) !== bio;
    if (!nb) continue; // 只在边缘补（内部已有竹林 pass 覆盖）
    const h = heightAt(x, z);
    if (h <= SEA + 1 || h >= H - 8) continue;
    if (ecoGet(c, x, h, z) !== GRASS_JUNGLE) continue;
    if (ecoGet(c, x, h + 1, z) !== AIR) continue;
    const n = 1 + ((hash2(x, z, ECO_SALT ^ 0xd2) * 4) | 0);
    for (let dy = 1; dy <= n; dy++) {
      if (!ecoPutAir(c, x, h + dy, z, BAMBOO)) break;
    }
  }
}

/* ============================================================
   入口
   ============================================================ */
/** 自然生态后处理（仅自然世界；奇观/下界/末地零写入）。 */
export function stampEcology(c: Chunk): void {
  if (FANTASY_WORLD || NETHER_WORLD || END_WORLD || !c.data) return;
  stampNewTrees(c);
  stampMushroomIslands(c);
  stampSoilPatches(c);
  stampDripstoneCaves(c);
  stampKelp(c);
  stampCocoa(c);
  stampGlowVines(c);
  stampJungleBamboo(c);
}
