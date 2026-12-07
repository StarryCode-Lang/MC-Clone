/* R31（D913-942）绿林府邸（Woodland Mansion）：自然世界限定、平原稀有 3 层木府邸。
 * 结构体逐列公式化 + hash2 直推布局（无 RNG 流、无 Math.random）；灾厄驻守由主线程
 * entities 生成（本模块只出建筑）。与 worldgen 双向 import（同 interiors.ts：
 * 顶层只 import 函数不调用，rolldown ESM 处理循环安全）。
 * 布局函数导出：stamp 与 horizon 远影剪影共享同一推导（远看形状与飞近实体一致）。 */
import { makeSet, heightAt, biomeAt, worldSeed, type BlockSetter, type StructureCenter } from '../worldgen';
import { H, SEA, FANTASY_WORLD } from '../config';
import { hash2 } from '../noise';
import { AIR, LOG, PLANKS, COBBLE, STONE_BRICKS, GLOWSTONE, CHEST, GLASS, STONE } from '../blocks';

const MS = 0x31de; // R31 盐基：center 稀有 roll 用 MS，布局细节盐在 0x31a1.. 段加偏移

export interface MansionLayout { base: number; hw: number; hd: number; floors: number; fh: number; wingX: number; wingZ: number }

/* 布局直推：hw 半宽 28-32、hd 半深 26-28、固定 3 层 × 层高 7、侧翼沿 ±x 进深 6-11 / 中心偏移 -3..3。
 * base = 地表 + 4（石基座占 gh+1..gh+3，一楼楼板在 gh+4）；脊线沿长轴 x（hw ≥ hd 恒成立）。 */
export function mansionLayout(x: number, z: number, gh: number): MansionLayout {
  const ws = worldSeed();
  const j = (s: number, m: number): number => (hash2(x * 13 + s, z * 17 - s, ws ^ (0x31d0 + s)) * m) | 0;
  return {
    base: gh + 4,
    hw: 28 + j(1, 5),
    hd: 26 + j(2, 3),
    floors: 3,
    fh: 7,
    wingX: 6 + j(3, 6),
    wingZ: j(4, 7) - 3,
  };
}

/* 场址：cell 384、roll ≤ 0.03（稀有）、自然世界限定（FANTASY_WORLD 与奇观互斥）、
 * 本项目无黑森林群系 → 门控改为平原 biomeAt === 'plains'（边界：无黑森林）。 */
export function mansionCenter(rx: number, rz: number): StructureCenter | null {
  if (FANTASY_WORLD) return null;
  const r = hash2(rx * 211 + 75, rz * 211 + 76, worldSeed() ^ MS);
  if (r > 0.03) return null;
  const x = rx * 384 + 120 + ((r * 6151) | 0) % 160;
  const z = rz * 384 + 120 + ((r * 4271) | 0) % 160;
  if (biomeAt(x, z) !== 'plains') return null;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}

/* 盖章：makeSet 绑定本区块 + 逐列裁剪（bx 窗口到本区块），每个涉及区块都跑全量+裁剪 → 跨区块无缝。
 * 主体（三层木府邸）：石基座 + 四层楼板 + LOG 柱网/PLANKS 墙/GLASS 窗带外墙 + STONE_BRICKS 内隔墙
 * （每层 3-4 间房、1×2 门洞）+ 每层宝箱/角灯 + 顶层平台上人字两坡屋顶（脊线沿长轴）。
 * 地下：基座下 2×2 通道井（顶被一楼楼板掩盖）+ 地下室小室 6×6×4（STONE 包层 + CHEST + 四柱）。
 * 全部 y 过 capY、y<1 跳过；材质仅白名单（全 u8 ≤255）。 */
export function stampMansion(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void { // 第0波：u16 方块数据
  const set: BlockSetter = makeSet(data, cx, cz);
  const L = mansionLayout(s.x, s.z, s.h);
  const gh = s.h, base = L.base, hw = L.hw, hd = L.hd, fh = L.fh;
  const topPlat = base + L.floors * fh; // 顶层平台（屋面起点）
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const mod = (n: number, m: number): number => ((n % m) + m) % m;
  // 强制写盒：逐列裁剪到本区块；y<1 跳过（地下负层不写）、过 capY 封顶
  const box = (xa: number, xb: number, za: number, zb: number, ya: number, yb: number, t: number, oa: boolean): void => {
    const px0 = Math.max(Math.min(xa, xb), x0), px1 = Math.min(Math.max(xa, xb), x1);
    const pz0 = Math.max(Math.min(za, zb), z0), pz1 = Math.min(Math.max(za, zb), z1);
    if (px0 > px1 || pz0 > pz1) return;
    for (let x = px0; x <= px1; x++) for (let z = pz0; z <= pz1; z++)
      for (let y = Math.max(ya, 1); y <= capY(yb); y++) set(x, y, z, t, oa);
  };
  const wx0 = Math.max(s.x - hw - L.wingX - 1, x0), wx1 = Math.min(s.x + hw + L.wingX + 1, x1);
  const wz0 = Math.max(s.z - hd - 1, z0), wz1 = Math.min(s.z + hd + 1, z1);
  if (wx0 > wx1 || wz0 > wz1) return; // 本区块与府邸投影无交集

  /* —— 主体逐列：石基座（贴地支护）+ 楼板 + 外墙（柱网/墙板/窗带）+ 内部清腔；±x 侧翼两层 —— */
  for (let x = wx0; x <= wx1; x++) for (let z = wz0; z <= wz1; z++) {
    const dx = x - s.x, dz = z - s.z, adx = Math.abs(dx), adz = Math.abs(dz);
    const hCol = heightAt(x, z);
    if (adx <= hw && adz <= hd) {
      // 石基座：gh+1..gh+3 三层 COBBLE，地表低洼处向下垫实到地面
      for (let y = Math.max(hCol + 1, 1); y <= gh + 3; y++) set(x, y, z, COBBLE, false);
      for (let f = 0; f <= L.floors; f++) set(x, base + f * fh, z, PLANKS, false); // 楼板 f=0..3（顶层=屋面平台）
      if (adx === hw || adz === hd) {
        // 外墙：周角 + 每 6 格 LOG 柱网，PLANKS 墙填充，每层 slab+3 高 2 窗带（间隔 4）
        const isCol = (adx === hw && adz === hd) || (adz === hd && mod(dx, 6) === 0) || (adx === hw && mod(dz, 6) === 0);
        const winAxis = adz === hd ? dx : dz;
        for (let f = 0; f < L.floors; f++) {
          const slab = base + f * fh;
          for (let y = slab + 1; y <= slab + fh - 1; y++) {
            const row = y - slab;
            const isWin = !isCol && (row === 3 || row === 4) && mod(winAxis, 4) < 2;
            // 门洞 1×2：南面正门（+z 面 dx=0）+ 两翼连通口（±x 面 dz=wingZ）
            const isDoor = f === 0 && row <= 2 && ((adz === hd && dx === 0) || (adx === hw && dz === L.wingZ));
            set(x, y, z, isDoor ? AIR : isCol ? LOG : isWin ? GLASS : PLANKS, false);
          }
        }
      } else {
        // 内部清腔：三层房间净高（楼板与外墙保留；山地场址挖穿凸出地形）
        for (let f = 0; f < L.floors; f++) {
          const slab = base + f * fh;
          for (let y = slab + 1; y <= slab + fh - 1; y++) set(x, y, z, AIR, false);
        }
      }
    } else if (adx > hw && adx <= hw + L.wingX && Math.abs(dz - L.wingZ) <= 4) {
      // 侧翼（±x 对称伸出）：两层 + 平顶，角柱 LOG、外板墙带窗、内腔清空
      const wz2 = dz - L.wingZ;
      for (let y = Math.max(hCol + 1, 1); y <= gh + 3; y++) set(x, y, z, COBBLE, false);
      set(x, base, z, PLANKS, false);
      set(x, base + fh, z, PLANKS, false);
      set(x, base + 2 * fh, z, PLANKS, false); // 平顶
      const edgeX = adx === hw + L.wingX, edgeZ = Math.abs(wz2) === 4;
      for (let f = 0; f < 2; f++) {
        const slab = base + f * fh;
        for (let y = slab + 1; y <= slab + fh - 1; y++) {
          const row = y - slab;
          const isWin = (row === 3 || row === 4) && mod(edgeX ? wz2 : adx - hw, 4) < 2;
          set(x, y, z, edgeX && edgeZ ? LOG : edgeX || edgeZ ? (isWin ? GLASS : PLANKS) : AIR, false);
        }
      }
    }
  }

  /* —— 内部隔墙：每层 3-4 间房（hash 直推隔墙位置），STONE_BRICKS 墙 + 每 8 格 1×2 门洞 —— */
  const ws = worldSeed();
  const chestAt = (f: number, slab: number, dxp: number, dzp: number, hasH: boolean, salt: number): number => {
    // 靠内墙避让隔墙线（|cdx-dxp|、|cdz-dzp| ≥ 2）：放在房间地板上（slab+1，内腔已清空）
    let cdx = ((hash2(s.x * 9 + f, s.z * 13 + salt, ws ^ (0x31b1 + salt)) * (2 * hw - 10)) | 0) - hw + 5;
    if (Math.abs(cdx - dxp) <= 1) cdx = dxp + 4 <= hw - 2 ? dxp + 4 : dxp - 4;
    let cdz = ((hash2(s.x * 11 + salt, s.z * 9 - f, ws ^ (0x31b2 + salt)) * (2 * hd - 10)) | 0) - hd + 5;
    if (hasH && Math.abs(cdz - dzp) <= 1) cdz = dzp + 4 <= hd - 2 ? dzp + 4 : dzp - 4;
    const y = capY(slab + 1);
    if (y < 1) return 0;
    set(s.x + cdx, y, s.z + cdz, CHEST, false);
    return 1;
  };
  let chests = 0;
  for (let f = 0; f < L.floors; f++) {
    const slab = base + f * fh;
    const dxp = ((hash2(s.x * 3 + f, s.z * 5 - f, ws ^ (0x31a1 + f)) * (2 * hw - 12)) | 0) - hw + 6;
    const hasH = hash2(s.x * 5 - f, s.z * 3 + f, ws ^ (0x31c3 + f)) < 0.65;
    const dzp = ((hash2(s.x * 7 + f, s.z * 11 - f, ws ^ (0x31a2 + f)) * (2 * hd - 12)) | 0) - hd + 6;
    // 纵隔墙（沿 z 走向，x = dxp）：dz 全跨度
    box(s.x + dxp, s.x + dxp, s.z - hd + 1, s.z + hd - 1, slab + 1, slab + fh - 1, STONE_BRICKS, false);
    for (let dz = -hd + 1; dz <= hd - 1; dz++) if (mod(dz + f * 3, 8) === 2) box(s.x + dxp, s.x + dxp, s.z + dz, s.z + dz, slab + 1, slab + 2, AIR, false);
    // 横隔墙（沿 x 走向，z = dzp）：0.35 半墙 → 3 间房，否则贯通 → 4 间房
    const dxA = hasH ? -hw + 1 : 1;
    box(s.x + dxA, s.x + hw - 1, s.z + dzp, s.z + dzp, slab + 1, slab + fh - 1, STONE_BRICKS, false);
    for (let dx = dxA; dx <= hw - 1; dx++) if (mod(dx + f * 5, 8) === 2) box(s.x + dx, s.x + dx, s.z + dzp, s.z + dzp, slab + 1, slab + 2, AIR, false);
    // 每层宝箱：0.7 概率 1 个 + 0.35 追加 1 个（循环后兜底，保证全楼 ≥1）
    if (hash2(s.x * 17 + f, s.z * 19 - f, ws ^ 0x31c4) < 0.7) chests += chestAt(f, slab, dxp, dzp, hasH, 0);
    if (hash2(s.x * 19 - f, s.z * 17 + f, ws ^ 0x31c5) < 0.35) chests += chestAt(f, slab, dxp, dzp, hasH, 5);
    // 角灯：四内角近顶 GLOWSTONE
    for (const sx2 of [-1, 1]) for (const sz2 of [-1, 1]) set(s.x + sx2 * (hw - 1), capY(slab + fh - 2), s.z + sz2 * (hd - 1), GLOWSTONE, false);
  }
  if (chests === 0) {
    const dxp = ((hash2(s.x * 3, s.z * 5, ws ^ 0x31a1) * (2 * hw - 12)) | 0) - hw + 6;
    chestAt(0, base, dxp, 0, false, 9); // 兜底：一楼固定盐位补 1 个
  }

  /* —— 屋顶：顶层平台上人字两坡（脊线沿长轴 x），LOG 脊梁/檐口/每 6 格横梁 + PLANKS 板面 + ±x 山墙封板 —— */
  for (let dx2 = -hw - 1; dx2 <= hw + 1; dx2++) {
    const beam = dx2 === -hw - 1 || dx2 === hw + 1 || mod(dx2, 6) === 0;
    for (let dz2 = 0; dz2 <= hd; dz2++) {
      const lvl = capY(topPlat + 1 + ((hd - dz2) >> 1)); // 1:2 坡度收分
      const mat = dz2 === 0 || beam ? LOG : PLANKS;
      for (const sgn of [-1, 1]) {
        if (dz2 === 0 && sgn === 1) continue; // 脊线只写一次
        set(s.x + dx2, lvl, s.z + sgn * dz2, mat, false);
      }
    }
  }
  for (const sx2 of [-1, 1]) for (const sgn of [-1, 1]) for (let dz2 = 0; dz2 <= hd; dz2++) {
    const lvl = capY(topPlat + 1 + ((hd - dz2) >> 1));
    for (let y = topPlat + 1; y < lvl; y++) set(s.x + sx2 * hw, y, s.z + sgn * dz2, PLANKS, false); // 山墙三角封板
  }
  // 门前台阶（只填空气，不浮空）
  box(s.x, s.x, s.z + hd + 1, s.z + hd + 1, gh + 1, gh + 3, COBBLE, true);

  /* —— 地下：基座下 2×2 通道井 + 地下室小室 6×6×4（STONE 包层 + CHEST + 四柱 + 顶灯）—— */
  if (gh - 9 >= 1) {
    box(s.x - 3, s.x + 4, s.z - 3, s.z + 4, gh - 9, gh - 4, STONE, false); // 包层（含底/顶）
    box(s.x - 2, s.x + 3, s.z - 2, s.z + 3, gh - 8, gh - 5, AIR, false);   // 6×6×4 腔
    box(s.x + 2, s.x + 3, s.z + 2, s.z + 3, gh - 4, gh + 3, AIR, false);   // 2×2 通道井贯穿基座（顶被一楼楼板掩盖）
    for (const [px, pz] of [[-2, -2], [3, -2], [-2, 3], [3, 3]])
      for (let y = gh - 8; y <= gh - 5; y++) set(s.x + px, y, s.z + pz, LOG, false); // 四柱
    set(s.x, capY(gh - 8), s.z - 2, CHEST, false); // 地下宝箱
    set(s.x, capY(gh - 5), s.z, GLOWSTONE, false); // 顶灯
  }
}

/* 远景剪影（供主线程挂 horizon HZ_STRUCTS）：dx/dz 在 hw/hd 内 → [gh + 3 + floors*fh + 3, PLANKS]
 * （平顶近似 + 屋脊；horizon 端把 [top, mat] 直接用作高度图覆盖）。 */
export function mansionSilTop(c: { x: number; z: number; h: number; sd?: number }, wx: number, wz: number): [number, number] | null {
  const L = mansionLayout(c.x, c.z, c.h);
  if (Math.abs(wx - c.x) > L.hw || Math.abs(wz - c.z) > L.hd) return null;
  return [c.h + 3 + L.floors * L.fh + 3, PLANKS];
}
