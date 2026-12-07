/* 五类奇观内部结构。主体生成后继续盖章，所有写入按当前区块裁剪。 */
import { makeSet, worldSeed, heightAt, type BlockSetter, type StructureCenter } from '../worldgen';
import { H } from '../config';
import { hash2 } from '../noise';
import { AIR, SANDSTONE, STONE_BRICKS, QUARTZ, COBBLE, GLOWSTONE, GOLD_BLOCK, CANDLE, CHEST, IRON_BLOCK, MOSS_COBBLE, WATER, BRICKS, SAND, LOG } from '../blocks';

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

/* —— 竞技场地下斗兽通道：十字主通道 + 方形环道 + 8 间兽笼 + 4 口升降井 —— */
export function stampColosseumHypogeum(set: BlockSetter, cx: number, cz: number, s: StructureCenter): void {
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const bx0 = Math.max(s.x - 49, x0), bx1 = Math.min(s.x + 49, x1);
  const bz0 = Math.max(s.z - 49, z0), bz1 = Math.min(s.z + 49, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  const Y0 = s.h - 14, Y1 = s.h - 10; // 通道层（高 5），埋于沙地下 10 格
  // 8 间兽笼：均角度分布，笼室内缘恰贴环道外缘（与环道自然连通）
  const cages: { px: number; pz: number }[] = [];
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4;
    const m = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    const tc = 32 / m + 3; // 笼心径向距：内缘落在环道外缘 32 上
    cages.push({ px: Math.round(Math.cos(a) * tc), pz: Math.round(Math.sin(a) * tc) });
  }
  const inRing = (dx: number, dz: number): boolean => {
    const mx = Math.max(Math.abs(dx), Math.abs(dz));
    return mx >= 30 && mx <= 32; // 方形环道：[-32,32] 边框带宽 3
  };
  const inCross = (dx: number, dz: number): boolean => // 十字主通道：x 臂 ±48、z 臂 ±34（场地椭圆 50/36 内收）
    (Math.abs(dz) <= 1 && Math.abs(dx) <= 48) || (Math.abs(dx) <= 1 && Math.abs(dz) <= 34);
  const inCage = (dx: number, dz: number): boolean => {
    for (const c of cages) if (dx >= c.px - 3 && dx <= c.px + 2 && dz >= c.pz - 3 && dz <= c.pz + 2) return true;
    return false;
  };
  const cav = (x: number, y: number, z: number): boolean => {
    const dx = x - s.x, dz = z - s.z;
    if (y >= Y0 && y <= Y1 && (inCross(dx, dz) || inRing(dx, dz) || inCage(dx, dz))) return true;
    if (y >= s.h - 9 && y <= capY(s.h + 1)) { // 升降井：十字四端内侧 2×2，上通沙地场表面
      if ((Math.abs(dx) >= 19 && Math.abs(dx) <= 20 && dz >= -1 && dz <= 0) ||
          (Math.abs(dz) >= 13 && Math.abs(dz) <= 14 && dx >= -1 && dx <= 0)) return true;
    }
    return false;
  };
  const yLo = Math.max(1, s.h - 16), yHi = capY(s.h + 1);
  // 先挖空腔，再沿边界外一圈强制砂岩包层（防悬空土）
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    for (let y = yLo; y <= yHi; y++) if (cav(x, y, z)) set(x, y, z, AIR, false);
  }
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    for (let y = yLo; y <= Math.min(yHi, s.h); y++) { // 包层不越过井口顶，保持竖井开通
      if (cav(x, y, z)) continue;
      if (cav(x + 1, y, z) || cav(x - 1, y, z) || cav(x, y + 1, z) || cav(x, y - 1, z) ||
          cav(x, y, z + 1) || cav(x, y, z - 1)) set(x, y, z, SANDSTONE, false);
    }
  }
  // 通道底砂岩地面上撒沙点缀
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    const dx = x - s.x, dz = z - s.z;
    if (!cav(x, Y0, z) || inCage(dx, dz)) continue;
    if (hash2(x, z, worldSeed() ^ 0x27b1) < 0.1) set(x, Y0 - 1, z, SAND, false);
  }
  // 十字通道顶灯（每 6 格，嵌于包顶层）
  for (let d = -48; d <= 48; d += 6) set(s.x + d, s.h - 9, s.z, GLOWSTONE, false);
  for (let d = -30; d <= 30; d += 6) set(s.x, s.h - 9, s.z + d, GLOWSTONE, false);
  // 兽笼三面铁栏杆（跳过环道/主通道保持通行）+ 笼内一角宝箱与顶灯
  for (const c of cages) {
    const x0c = c.px - 3, x1c = c.px + 2, z0c = c.pz - 3, z1c = c.pz + 2;
    const wall = (x: number, z: number): void => {
      const dx = x - s.x, dz = z - s.z;
      if (inRing(dx, dz) || inCross(dx, dz)) return;
      for (let y = Y0; y <= Y1; y++) set(x, y, z, IRON_BLOCK, false);
    };
    if (Math.abs(c.px) >= Math.abs(c.pz)) { // 开口朝 x 向：远心面 + 两 z 侧栏
      const wx = c.px >= 0 ? x1c + 1 : x0c - 1;
      for (let z = z0c - 1; z <= z1c + 1; z++) wall(s.x + wx, s.z + z);
      for (let x = x0c - 1; x <= x1c + 1; x++) { wall(s.x + x, s.z + z0c - 1); wall(s.x + x, s.z + z1c + 1); }
    } else { // 开口朝 z 向
      const wz = c.pz >= 0 ? z1c + 1 : z0c - 1;
      for (let x = x0c - 1; x <= x1c + 1; x++) wall(s.x + x, s.z + wz);
      for (let z = z0c - 1; z <= z1c + 1; z++) { wall(s.x + x0c - 1, s.z + z); wall(s.x + x1c + 1, s.z + z); }
    }
    const fx = c.px >= 0 ? x1c : x0c, fz = c.pz >= 0 ? z1c : z0c; // 远开口角
    set(s.x + fx, Y0, s.z + fz, CHEST, false);
    set(s.x + fx, Y1, s.z + fz, GLOWSTONE, false);
  }
  // 4 口升降井：井口场地面（SAND 层）一圈石英框
  const rings: number[][] = [[18, 21, -2, 1], [-21, -18, -2, 1], [-2, 1, 12, 15], [-2, 1, -15, -12]];
  for (const [rx0, rx1, rz0, rz1] of rings) {
    for (let dx = rx0; dx <= rx1; dx++) for (let dz = rz0; dz <= rz1; dz++) {
      if (dx > rx0 && dx < rx1 && dz > rz0 && dz < rz1) continue; // 内口留空
      set(s.x + dx, s.h, s.z + dz, QUARTZ, false);
    }
  }
}

/* —— 教堂地下墓穴：中殿正下方中央走道 + 两侧壁龛墓室 + 尽头圣骨堂 + 入口井 —— */
export function stampCathedralCrypt(set: BlockSetter, cx: number, cz: number, s: StructureCenter): void {
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const bx0 = Math.max(s.x - 8, x0), bx1 = Math.min(s.x + 8, x1);
  const bz0 = Math.max(s.z - 46, z0), bz1 = Math.min(s.z + 37, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  const W0 = s.h - 22, W1 = s.h - 18; // 走道层（高 5），埋深 18 格
  const inNiche = (dz: number): boolean => { // 壁龛槽位：每 9 格一对
    const m9 = ((dz % 9) + 9) % 9;
    return m9 <= 3 && dz >= -27 && dz <= 30;
  };
  const cav = (x: number, y: number, z: number): boolean => {
    const dx = x - s.x, dz = z - s.z;
    if (y >= W0 && y <= W1 && dx >= -2 && dx <= 1 && dz >= -35 && dz <= 35) return true; // 中央走道（宽 4）
    if (y >= s.h - 21 && y <= s.h - 18 && inNiche(dz) && ((dx >= -6 && dx <= -3) || (dx >= 2 && dx <= 5))) return true; // 两侧壁龛（含龛口）
    if (y >= s.h - 22 && y <= s.h - 17 && dx * dx + (dz + 39) * (dz + 39) <= 25) return true; // 尽头圣骨堂圆腔 r5
    if (Math.abs(dx) <= 1 && dz >= 28 && dz <= 30 && y >= s.h - 17) // 入口井：上通教堂室内地面
      return y <= capY(Math.max(s.h, heightAt(x, z)));
    return false;
  };
  const yLo = Math.max(1, s.h - 24), yHi = capY(s.h + 16);
  // 先挖后填：全腔石砖包层
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    for (let y = yLo; y <= yHi; y++) if (cav(x, y, z)) set(x, y, z, AIR, false);
  }
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    for (let y = yLo; y <= Math.min(yHi, s.h); y++) { // 包层不越过井口顶
      if (cav(x, y, z)) continue;
      if (cav(x + 1, y, z) || cav(x - 1, y, z) || cav(x, y + 1, z) || cav(x, y - 1, z) ||
          cav(x, y, z + 1) || cav(x, y, z - 1)) set(x, y, z, STONE_BRICKS, false);
    }
  }
  // 走道底苔化点缀
  for (let dz = -35; dz <= 35; dz++) for (let dx = -2; dx <= 1; dx++) {
    if (hash2(s.x + dx, s.z + dz, worldSeed() ^ 0x27c2) < 0.12) set(s.x + dx, W0 - 1, s.z + dz, MOSS_COBBLE, false);
  }
  // 走道侧壁壁龛灯（每 8 格，凹入侧壁 1 格；避让壁龛槽位）
  for (let dz = -35; dz <= 35; dz++) {
    if (((dz % 8) + 8) % 8 !== 4 || inNiche(dz)) continue;
    set(s.x - 3, s.h - 20, s.z + dz, GLOWSTONE, false);
    set(s.x + 2, s.h - 20, s.z + dz, GLOWSTONE, false);
  }
  // 两侧壁龛石棺（石砖棺台 3×1×2 + 石英棺盖）+ 蜡烛
  for (let k = -27; k <= 27; k += 9) {
    for (let dx = -6; dx <= -4; dx++) for (let dz = 1; dz <= 2; dz++) {
      set(s.x + dx, s.h - 21, s.z + k + dz, STONE_BRICKS, false);
      set(s.x + dx, s.h - 20, s.z + k + dz, QUARTZ, false);
    }
    set(s.x - 5, s.h - 21, s.z + k, CANDLE, false);
    for (let dx = 3; dx <= 5; dx++) for (let dz = 1; dz <= 2; dz++) {
      set(s.x + dx, s.h - 21, s.z + k + dz, STONE_BRICKS, false);
      set(s.x + dx, s.h - 20, s.z + k + dz, QUARTZ, false);
    }
    set(s.x + 4, s.h - 21, s.z + k, CANDLE, false);
  }
  // 尽头圣骨堂：金祭坛 3×1 + 四根原木柱 + 顶心荧石
  for (let dx = -1; dx <= 1; dx++) set(s.x + dx, s.h - 22, s.z - 39, GOLD_BLOCK, false);
  for (const [px, pz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
    for (let y = s.h - 21; y <= s.h - 17; y++) set(s.x + px, y, s.z - 39 + pz, LOG, false);
  }
  set(s.x, s.h - 16, s.z - 39, GLOWSTONE, false);
  // 入口井口石砖框（随地形取井心地表高）
  const yf = capY(Math.max(s.h, heightAt(s.x, s.z + 29)));
  for (let dx = -2; dx <= 2; dx++) for (let dz = 27; dz <= 31; dz++) {
    if (Math.abs(dx) <= 1 && dz >= 28 && dz <= 30) continue;
    set(s.x + dx, yf, s.z + dz, STONE_BRICKS, false);
  }
}

/* —— 万神殿地下圣所：圆厅正下方倒穹顶腔 + 石英铺装 + 金祭坛 + 四方位柱 + 入口竖井 —— */
export function stampPantheonSanctum(set: BlockSetter, cx: number, cz: number, s: StructureCenter): void {
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const bx0 = Math.max(s.x - 17, x0), bx1 = Math.min(s.x + 17, x1);
  const bz0 = Math.max(s.z - 17, z0), bz1 = Math.min(s.z + 17, z1);
  if (bx0 > bx1 || bz0 > bz1) return;
  const cy = s.h - 18; // 倒穹顶球心高度
  const cav = (x: number, y: number, z: number): boolean => {
    const dx = x - s.x, dz = z - s.z, dy = y - cy, d2 = dx * dx + dz * dz;
    if (dy <= 0 && dy >= -15 && d2 + dy * dy <= 225) return true; // 下半球腔（半径 15）
    if (dy > 0 && y <= s.h - 4) { const rr = (s.h - 4 - y) * 15 / 14; if (d2 <= rr * rr) return true; } // 收分倒喇叭段（至 s.h-4 平滑收拢）
    if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1 && y >= s.h - 4 && y <= s.h) return true; // 入口竖井 3×3
    return false;
  };
  const yLo = Math.max(1, s.h - 35), yHi = capY(s.h);
  // 先挖后填：全腔罗马砖包层
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    for (let y = yLo; y <= yHi; y++) if (cav(x, y, z)) set(x, y, z, AIR, false);
  }
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    for (let y = yLo; y <= Math.min(yHi, s.h); y++) { // 包层不越过井口顶，保持竖井开通
      if (cav(x, y, z)) continue;
      if (cav(x + 1, y, z) || cav(x - 1, y, z) || cav(x, y + 1, z) || cav(x, y - 1, z) ||
          cav(x, y, z + 1) || cav(x, y, z - 1)) set(x, y, z, BRICKS, false);
    }
  }
  // 腔底石英铺装（半径 12，贴碗底曲线）
  for (let x = bx0; x <= bx1; x++) for (let z = bz0; z <= bz1; z++) {
    const dx = x - s.x, dz = z - s.z;
    if (dx * dx + dz * dz > 144) continue;
    for (let y = yLo; y <= cy; y++) {
      if (!cav(x, y, z) && cav(x, y + 1, z)) set(x, y, z, QUARTZ, false);
    }
  }
  // 中央祭坛：金台 5×5×1 + 中心荧石柱 1×3
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) set(s.x + dx, s.h - 32, s.z + dz, GOLD_BLOCK, false);
  for (let dy = 1; dy <= 3; dy++) set(s.x, s.h - 32 + dy, s.z, GLOWSTONE, false);
  // 四方位石英柱（2×2，高 6..10 随种子浮动）
  const pillars: number[][] = [[9, 10, -1, 0], [-10, -9, -1, 0], [-1, 0, 9, 10], [-1, 0, -10, -9]];
  for (const [qx0, qx1, qz0, qz1] of pillars) {
    const hgt = 6 + ((hash2(s.x + qx0, s.z + qz0, worldSeed() ^ 0x27d3) * 5) | 0);
    for (let x = qx0; x <= qx1; x++) for (let z = qz0; z <= qz1; z++)
      for (let y = s.h - 30; y < s.h - 30 + hgt; y++) set(s.x + x, y, s.z + z, QUARTZ, false);
  }
  // 入口竖井口石英框（盖在大理石拼花上）；移除主殿原有中心蜡烛避免悬空
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) continue;
    set(s.x + dx, s.h, s.z + dz, QUARTZ, false);
  }
  set(s.x, capY(s.h + 1), s.z, AIR, false);
}
