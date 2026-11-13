/* R27-A（D793-822）巨构内部活化：大金字塔墓室群 + 巴别塔层间宝室
 * 附属结构：由主 stamp（stampGiza/stampBabel）在其主体填充后调用，
 * set 已绑定当前区块，逐列裁剪跨区块无缝。 */
import { worldSeed, type BlockSetter, type StructureCenter } from './worldgen';
import { H } from './config';
import { hash2 } from './noise';
import { AIR, SANDSTONE, STONE_BRICKS, QUARTZ, COBBLE, GLOWSTONE, GOLD_BLOCK, CANDLE, CHEST, IRON_BLOCK, MOSS_COBBLE, WATER } from './blocks';

const capY = (y: number): number => Math.min(H - 2, y);

/* 强制 3D 盒写入：逐列裁剪到本区块；y<1 跳过（地下负层不写），顶部 capY 封顶 */
function fillBox(set: BlockSetter, cx: number, cz: number, bx0: number, bx1: number, bz0: number, bz1: number, by0: number, by1: number, t: number, onlyAir: boolean): void {
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const px0 = Math.max(bx0, x0), px1 = Math.min(bx1, x1);
  const pz0 = Math.max(bz0, z0), pz1 = Math.min(bz1, z1);
  if (px0 > px1 || pz0 > pz1) return;
  for (let x = px0; x <= px1; x++) for (let z = pz0; z <= pz1; z++)
    for (let y = by0; y <= capY(by1); y++) {
      if (y < 1) continue;
      set(x, y, z, t, onlyAir);
    }
}

/* —— 大金字塔地下墓室群：主塔正下方 16×16 中央大厅（s.h-40..s.h-33）+ 四向甬道
 * 接 9×9×6 侧墓室 + 地表 2×2 竖井。包层做法：先填空腔外扩一圈砂岩（含底/顶），
 * 再强制 AIR 挖腔，甬道最后挖以穿透大厅环与墓室环的衔接处 —— */
export function stampGizaCrypt(set: BlockSetter, cx: number, cz: number, s: StructureCenter): void {
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const bx0 = Math.max(s.x - 39, x0), bx1 = Math.min(s.x + 39, x1);
  const bz0 = Math.max(s.z - 39, z0), bz1 = Math.min(s.z + 39, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  const box = (xa: number, xb: number, za: number, zb: number, ya: number, yb: number, t: number, oa: boolean): void =>
    fillBox(set, cx, cz, xa, xb, za, zb, ya, yb, t, oa);
  // 中央大厅：外扩一圈砂岩包层 → 16×16×8 AIR 空腔（挖穿地形，墙体保留砂岩包层）
  box(s.x - 9, s.x + 8, s.z - 9, s.z + 8, s.h - 41, s.h - 32, SANDSTONE, false);
  box(s.x - 8, s.x + 7, s.z - 8, s.z + 7, s.h - 40, s.h - 33, AIR, false);
  // 四向甬道 + 侧墓室
  const wing = (alongX: boolean, dir: number): void => {
    const A = alongX ? s.x : s.z, B = alongX ? s.z : s.x;
    const box2 = (a0: number, a1: number, b0: number, b1: number, ya: number, yb: number, t: number, oa: boolean): void => {
      if (alongX) box(a0, a1, b0, b1, ya, yb, t, oa); else box(b0, b1, a0, a1, ya, yb, t, oa);
    };
    box2(A + dir * 29, A + dir * 39, B - 5, B + 5, s.h - 41, s.h - 34, SANDSTONE, false); // 墓室包层（外扩一圈含底/顶）
    box2(A + dir * 30, A + dir * 38, B - 4, B + 4, s.h - 40, s.h - 35, AIR, false);       // 侧墓室 9×9×6 空腔
    box2(A + dir * 8, A + dir * 29, B - 1, B, s.h - 40, s.h - 38, AIR, false);            // 甬道 宽2 高3 长22
    box2(A + dir * 8, A + dir * 29, B - 1, B, s.h - 41, s.h - 41, COBBLE, false);         // 甬道圆石铺地
    box2(A + dir * 30, A + dir * 38, B - 4, B + 4, s.h - 41, s.h - 41, MOSS_COBBLE, false); // 墓室苔石铺地
    box2(A + dir * 8, A + dir * 8, B - 1, B, s.h - 37, s.h - 37, IRON_BLOCK, false);      // 大厅壁甬道口门楣
    const mid = A + dir * 34; // 中央石棺：QUARTZ 4×2×2 台 + 顶面 GOLD_BLOCK 2×1（长轴顺甬道）
    box2(mid - 2, mid + 1, B - 1, B, s.h - 40, s.h - 39, QUARTZ, false);
    box2(mid - 1, mid, B, B, s.h - 38, s.h - 38, GOLD_BLOCK, false);
    box2(A + dir * 30, A + dir * 30, B - 4, B - 4, s.h - 40, s.h - 40, CANDLE, false);    // 两角烛台
    box2(A + dir * 38, A + dir * 38, B + 4, B + 4, s.h - 40, s.h - 40, CANDLE, false);
    box2(A + dir * 38, A + dir * 38, B - 4, B - 4, s.h - 40, s.h - 40, CHEST, false);     // 一角宝箱
  };
  wing(true, 1); wing(true, -1); wing(false, 1); wing(false, -1);
  // 大厅铺装：石砖地面 + 中央 3×3 水盆 + 顶下中央 GLOWSTONE 吊灯（单块）
  box(s.x - 8, s.x + 7, s.z - 8, s.z + 7, s.h - 41, s.h - 41, STONE_BRICKS, false);
  box(s.x + 3, s.x + 5, s.z + 3, s.z + 5, s.h - 41, s.h - 41, WATER, false);
  box(s.x, s.x, s.z, s.z, s.h - 34, s.h - 34, GLOWSTONE, false);
  // 地表竖井：井壁砂岩环 → 2×2 AIR 井（s.h-1 直通大厅顶 s.h-33，穿大厅顶包层）
  box(s.x - 2, s.x + 1, s.z - 2, s.z + 1, s.h - 32, s.h - 1, SANDSTONE, false);
  box(s.x - 1, s.x, s.z - 1, s.z, s.h - 33, s.h - 1, AIR, false);
  // 井口 5×5 QUARTZ 铺装（s.h 层），井口本体开洞
  box(s.x - 2, s.x + 2, s.z - 2, s.z + 2, s.h, s.h, QUARTZ, false);
  box(s.x - 1, s.x, s.z - 1, s.z, s.h, s.h, AIR, false);
}

/* —— 巴别塔层间宝室：8 层阶梯平台实心体内、四象限各 1 间 7×7×5 宝室（共 32 间）。
 * 层底 fy = s.h+1+i*24 与主 stamp 的 babelLayout base 同起点（层间台面 band 0
 * 石英即宝室地板）；门洞朝塔芯宽 2 高 3，挖到塔芯足印（沿轴 m=5 处 d≈14.9<15 必达）—— */
export function stampBabelChambers(set: BlockSetter, cx: number, cz: number, s: StructureCenter): void {
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const bx0 = Math.max(s.x - 18, x0), bx1 = Math.min(s.x + 18, x1);
  const bz0 = Math.max(s.z - 18, z0), bz1 = Math.min(s.z + 18, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  const box = (xa: number, xb: number, za: number, zb: number, ya: number, yb: number, t: number, oa: boolean): void =>
    fillBox(set, cx, cz, xa, xb, za, zb, ya, yb, t, oa);
  for (let i = 0; i < 8; i++) {
    const fy = s.h + 1 + i * 24; // 层底
    if (fy + 1 > H - 2) break;   // 超出世界顶的层整体跳过
    for (let qx = -1; qx <= 1; qx += 2) for (let qz = -1; qz <= 1; qz += 2) {
      const mx = s.x + qx * 14, mz = s.z + qz * 14; // 房心（±14 象限）
      box(mx - 3, mx + 3, mz - 3, mz + 3, fy + 1, fy + 5, AIR, false); // 7×7×5 空腔
      const dza = s.z + Math.min(qz * 14 - 1, qz * 14), dzb = s.z + Math.max(qz * 14 - 1, qz * 14);
      const dxa = s.x + Math.min(qx * 5, qx * 10), dxb = s.x + Math.max(qx * 5, qx * 10);
      box(dxa, dxb, dza, dzb, fy + 1, fy + 3, AIR, false);                              // 门洞 宽2 高3 →塔芯
      box(s.x + qx * 10, s.x + qx * 10, dza, dzb, fy + 4, fy + 4, IRON_BLOCK, false);   // 门楣
      box(s.x + qx * 18, s.x + qx * 18, mz - 3, mz + 3, fy + 1, fy + 5, QUARTZ, false); // 外壁内侧整面石英饰墙
      box(mx, mx, mz, mz, fy + 1, fy + 1, CHEST, false);                                // 中央宝箱（层底+1）
      box(mx + qx * 3, mx + qx * 3, mz + qz * 3, mz + qz * 3, fy + 5, fy + 5, GLOWSTONE, false); // 顶角照明
      if (hash2(s.x * 7 + i * 11 + qx, s.z * 13 - i * 7 + qz, worldSeed() ^ 0x27c1) < 0.5)
        box(mx - qx * 3, mx - qx * 3, mz - qz * 3, mz - qz * 3, fy + 1, fy + 1, CANDLE, false);  // 内角烛台（哈希变体）
    }
  }
}
