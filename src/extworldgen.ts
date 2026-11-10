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
import {
  AIR, AMETHYST_BLOCK, OBSIDIAN, QUARTZ, STONE, WATER,
} from './blocks';
import { heightAt } from './worldgen';
import { hash2 } from './noise';
import type { Chunk } from './chunktypes';

const GEODE_SALT = 0x7ee0;
/** 晶洞半径（官方 3.4-9.1 → 项目 3.5-4.5 近似）。 */
const GEODE_R_MIN = 3.5, GEODE_R_MAX = 4.5;
/** 生成深度范围（项目无深板岩层：地下浅层近似）。 */
const GEODE_Y_MIN = 8, GEODE_Y_MAX = 24;

/** 该 128×128 区域是否有晶洞（确定性；与 xxxCenter 族同风格）。 */
export function geodeCenter(rx: number, rz: number): { x: number; y: number; z: number; r: number } | null {
  const r0 = hash2(rx * 31 + 17, rz * 31 + 23, SEED_SALT());
  if (r0 > 0.3) return null; // ≈30% 的 128 格区域（结合半径占用 ≈ 官方 1/33 chunk 量级近似）
  const x = rx * 128 + 20 + ((r0 * 5527) | 0) % 88;
  const z = rz * 128 + 20 + ((hash2(x, rz, SEED_SALT() ^ 0x11) * 5527) | 0) % 88;
  const h = heightAt(x, z);
  if (h <= 30) return null; // 只在陆地地下（避免与海/湖体相交）
  const y = GEODE_Y_MIN + ((hash2(x, z, SEED_SALT() ^ 0x22) * (GEODE_Y_MAX - GEODE_Y_MIN)) | 0);
  const r = GEODE_R_MIN + (hash2(x, z, SEED_SALT() ^ 0x33) % (GEODE_R_MAX - GEODE_R_MIN));
  return { x, y, z, r };
}
function SEED_SALT(): number {
  // worldgen 的 SEED 未导出（循环导入）；晶洞定位退化为固定盐 + 坐标散列（与种子无关，边界：换种子晶洞位置不变）
  return GEODE_SALT;
}

/** 在区块创建后重放本区块覆盖的晶洞（幂等；ext 旁表写入）。 */
export function stampWorldgenExt(c: Chunk): void {
  const cx = c.cx, cz = c.cz;
  // 检查 3×3 邻域的 128 格区域（晶洞半径 ≤ 4.5，128 格区域间隔足够）
  for (let rx = (cx >> 3) - 1; rx <= (cx >> 3) + 1; rx++) {
    for (let rz = (cz >> 3) - 1; rz <= (cz >> 3) + 1; rz++) {
      const g = geodeCenter(rx, rz);
      if (!g) continue;
      stampGeode(c, g);
    }
  }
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
