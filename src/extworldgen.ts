/* 我的世界 — 网页版
 * R18（D532）扩展方块世界生成：紫水晶晶洞（JS 确定性后处理）。
 * wasm 世界生成只写 u8 数据区；>255 的方块走 Chunk.ext——本模块在区块创建后
 * （getChunk 同步路径 / stream gen 异步路径）以**确定性哈希**重放扩展结构，两路径
 * 结果一致 → worldgen parity 不受影响（比对的是 u8 数据区）。
 * 官方依据（minecraft.wiki，/w/Amethyst_Geode 2026-11-11 经 r.jina.ai 实抓）：
 *   - 晶洞 = 球体：外层平滑玄武岩 / 中层方解石 / 内层紫水晶块 + 紫水晶芽/簇（本项目：
 *     外层黑曜石近似玄武岩 / 中层石英块近似方解石 / 内层紫水晶块——物品段与渲染边界见日志）；
 *   - 尺寸 3.4-9.1 格（项目取 3.5-4.5 半径近似）；生成于 y=6 以下……本项目生成于
 *     地下浅层 y 8-24（无深板岩层，边界）；1/24 区块率近似（官方 1/33 chunk）。
 * 简化：紫水晶簇/芽未实现（只做块）；开裂/未开裂母岩未实现；外层以黑曜石近似玄武岩。
 */
import { NETHER_WORLD, SEA } from './config';
import {
  AIR, AMETHYST_BLOCK, ANCIENT_DEBRIS_BLOCK, BASALT, CHERRY_LEAVES, CHERRY_LOG, CRIMSON_NYLIUM, OBSIDIAN, QUARTZ,
  SOUL_SAND, STONE, WARPED_NYLIUM, WATER,
} from './blocks';
import { heightAt, netherBiomeAt } from './worldgen';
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


/** 樱花树林带（D537）：独立 96 格单元格噪声带（与 biomeAt 解耦——wasm parity 不受影响）。 */
export function cherryZone(x: number, z: number): boolean {
  const cx = Math.floor(x / 96), cz = Math.floor(z / 96);
  return hash2(cx * 13 + 3, cz * 13 + 7, GEODE_SALT ^ 0xc401) < 0.2;
}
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
    if (!c.data || c.data[i] !== STONE) continue;
    c.data[i] = AIR;
    if (!c.ext) c.ext = new Map<number, number>();
    c.ext.set(i, ANCIENT_DEBRIS_BLOCK);
  }
}

/* —— R78 下界群系地表：灵魂沙谷/绯红森林/诡异森林/玄武岩三角洲地表逐格 ext 登记 ——
 * u8 数据区承载不变（genNetherTerrain 落格 STONE 承载块 + 5% GLOWSTONE 点缀）；本 pass 在区块
 * 创建后把暴露地表（h > SEA-2——岩浆海床不换装，熔岩海语义保留，边界记录）的承载块置换为群系
 * 地表 ext：灵魂沙谷 → SOUL_SAND(946) / 绯红森林 → CRIMSON_NYLIUM(947) / 诡异森林 →
 * WARPED_NYLIUM(948) / 玄武岩三角洲 → BASALT(923，R67 已注册全通——不加新 ID)。
 * 荒地与辉光岩点缀列不换装（保持下界岩承载外观）。非下界会话零影响（parity 只扫自然世界；
 * worker 侧 NETHER_WORLD 恒 false 不受影响）。幂等：重放时表面格已是 AIR（ext 置换写 AIR）→
 * STONE 守卫天然跳过。渲染走 redstone_ext 对账器（BASALT 923 既有路径，isNether2Cube 946-948
 * 同款）；巨型菌植被减配跳过（号段/图集经济口径）。 */
function stampNetherSurface(c: Chunk): void {
  if (!NETHER_WORLD || !c.data) return;
  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const x = c.cx * 16 + lx, z = c.cz * 16 + lz;
    const h = heightAt(x, z);
    if (h <= SEA - 2) continue; // 岩浆海床保持下界岩承载（熔岩海语义不变）
    const i = lx + lz * 16 + h * 256;
    if (c.data[i] !== STONE) continue; // 辉光岩点缀列 / 非承载格跳过
    const bio = netherBiomeAt(x, z);
    const t = bio === 'soul_sand_valley' ? SOUL_SAND
      : bio === 'crimson_forest' ? CRIMSON_NYLIUM
        : bio === 'warped_forest' ? WARPED_NYLIUM
          : bio === 'basalt_deltas' ? BASALT : 0;
    if (!t) continue; // 荒地保持承载块（下界岩外观）
    if (!c.ext) c.ext = new Map<number, number>();
    c.ext.set(i, t);
    c.data[i] = AIR; // ext 旁表标准通道（D463）：>255 方块 u8 区写 AIR（下方承载块仍实心可支撑）
  }
}

/** 在区块创建后重放本区块覆盖的晶洞（幂等；ext 旁表写入）。 */
export function stampWorldgenExt(c: Chunk): void {
  stampNetherSurface(c); // R78：下界群系地表（先于晶洞/樱花/残骸——STONE 守卫互斥，后写方不会覆盖已置换格）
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
        if (shell > g.r - 0.6) { c.data[i] = OBSIDIAN; continue; } // 外层（玄武岩近似；u8 直写）
        else if (shell > g.r - 1.4) { c.data[i] = QUARTZ; continue; } // 中层（方解石近似；u8 直写）
        // 内层紫水晶块（343 > 255）：ext 旁表 + u8 数据区写 AIR（不进 wasm/光照，边界见日志）
        c.data[i] = AIR;
        if (!c.ext) c.ext = new Map<number, number>();
        c.ext.set(i, AMETHYST_BLOCK);
      }
    }
  }
}
void AIR; void STONE;
