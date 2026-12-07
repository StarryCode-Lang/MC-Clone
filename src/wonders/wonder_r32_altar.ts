/* R32-A（D943-972）末地祭坛：龙降临仪式的激活结构。
 * 两个世界通用（自然+奇观，极稀有 0.008/区域）；黑曜石圆台 + 石英环 + 中央荧石信标柱。
 * 边界：官方末地传送门框架（END_PORTAL_FRAME 611）为 ext 方块无法进 u8 stamp，
 * 框架环以黑曜石柱近似；激活交互由主线程 interaction 挂接（右键信标柱）。 */
import { makeSet, heightAt, worldSeed, type BlockSetter, type StructureCenter } from '../worldgen';
import { H, SEA } from '../config';
import { hash2 } from '../noise';
import { AIR, OBSIDIAN, QUARTZ, GLOWSTONE, STONE_BRICKS } from '../blocks';

const AS = 0x32aa; // R32 盐基：center 稀有 roll 用 AS，布局细节盐在 0x32a1.. 段加偏移

export interface AltarLayout { base: number; r: number; pillarH: number }

/* 布局直推：r 圆台半径 11-12、pillarH 信标柱高 9-11、base = 地表 + 1（圆台首层贴地）。
 * 与府邸 mansionLayout 同构：hash2 直推（无 RNG 流、无 Math.random），stamp 与剪影共享。 */
export function altarLayout(x: number, z: number, gh: number): AltarLayout {
  const ws = worldSeed();
  const j = (s: number, m: number): number => (hash2(x * 13 + s, z * 17 - s, ws ^ (0x32b0 + s)) * m) | 0;
  return { base: gh + 1, r: 11 + j(1, 2), pillarH: 9 + j(2, 3) };
}

/* 场址：cell 384、roll ≤ 0.008（极稀有）、两个世界通用（无 FANTASY_WORLD 门控——
 * 龙降临仪式不分世界，自然与奇观同样有效）、地表高于海平面。 */
export function altarCenter(rx: number, rz: number): StructureCenter | null {
  const r = hash2(rx * 223 + 77, rz * 223 + 78, worldSeed() ^ AS);
  if (r > 0.008) return null;
  const x = rx * 384 + 120 + ((r * 6151) | 0) % 150;
  const z = rz * 384 + 120 + ((r * 4271) | 0) % 150;
  const h = heightAt(x, z);
  if (h <= SEA) return null;
  return { x, z, h, sd: ((r * 1e9) | 0) ^ ((x * 31 + z) | 0) };
}

/* 盖章：makeSet 绑定本区块 + 逐列裁剪（窗口到本区块），每个涉及区块都跑全量+裁剪 → 跨区块无缝。
 * 黑曜石圆台（底层半径 r 圆盘 2 层 + 第二层收分 0.8）+ 半径 r-2 石英环 1 层（base+2，
 * 环下补一层黑曜石撑实在圆台上、不浮空）+ 半径 r-4 均布 12 根黑曜石柱（2×2 截面、高 4、
 * base+2 起——末地传送门框架环的近似）+ 中央信标柱（3×3 石砖底座 + 1×1 黑曜石柱高 pillarH
 * + 顶荧石 base+2+pillarH）。柱间地面保持全黑曜石（肃穆）。全部 y 过 capY、y<1 跳过；
 * 材质仅白名单（全 u8 ≤255）。 */
export function stampAltar(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void { // 第0波：u16 方块数据
  const set: BlockSetter = makeSet(data, cx, cz);
  const L = altarLayout(s.x, s.z, s.h);
  const base = L.base, r = L.r, ph = L.pillarH;
  const capY = (y: number): number => Math.min(H - 2, y);
  const x0 = cx * 16, x1 = cx * 16 + 15, z0 = cz * 16, z1 = cz * 16 + 15;
  const wx0 = Math.max(s.x - r - 1, x0), wx1 = Math.min(s.x + r + 1, x1);
  const wz0 = Math.max(s.z - r - 1, z0), wz1 = Math.min(s.z + r + 1, z1);
  if (wx0 > wx1 || wz0 > wz1) return; // 本区块与祭坛投影（半径 r+1）无交集

  /* —— 圆台逐列：底层圆盘（base、base+1 两层）+ 第二层收分 0.8 + 外缘石英环 —— */
  const rr = r * r, rr08 = 0.64 * r * r, rrOut = (r - 2) * (r - 2), rrIn = (r - 3) * (r - 3);
  for (let x = wx0; x <= wx1; x++) for (let z = wz0; z <= wz1; z++) {
    const dx = x - s.x, dz = z - s.z, d2 = dx * dx + dz * dz;
    if (d2 > rr) continue;
    set(x, capY(base), z, OBSIDIAN, false); // 底层圆盘（贴地首层）
    if (d2 <= rr08) set(x, capY(base + 1), z, OBSIDIAN, false); // 第二层收分 0.8r
    if (d2 <= rrOut && d2 > rrIn) { // 石英环（半径 r-2，环下黑曜石垫层防浮空）
      set(x, capY(base + 1), z, OBSIDIAN, false);
      set(x, capY(base + 2), z, QUARTZ, false);
    }
  }

  /* —— 12 根黑曜石柱：半径 r-4 均布，2×2 截面、高 4（base+2..base+5），框架环近似 —— */
  const pr = r - 4;
  for (let k = 0; k < 12; k++) {
    const ang = (k / 12) * Math.PI * 2;
    const px = Math.round(s.x + Math.cos(ang) * pr), pz = Math.round(s.z + Math.sin(ang) * pr);
    for (let ix = 0; ix <= 1; ix++) for (let iz = 0; iz <= 1; iz++) {
      const qx = px + ix, qz = pz + iz;
      if (qx < x0 || qx > x1 || qz < z0 || qz > z1) continue; // 2×2 逐格裁剪到本区块
      for (let y = base + 2; y <= base + 5; y++) set(qx, capY(y), qz, OBSIDIAN, false);
    }
  }

  /* —— 中央信标柱：3×3 石砖底座（base+2）+ 1×1 黑曜石柱（高 pillarH）+ 顶荧石 —— */
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++)
    set(s.x + dx, capY(base + 2), s.z + dz, STONE_BRICKS, false);
  for (let y = base + 2; y <= base + 1 + ph; y++) set(s.x, capY(y), s.z, OBSIDIAN, false);
  set(s.x, capY(base + 2 + ph), s.z, GLOWSTONE, false); // 顶荧石（beacon 光源）
}

/* 激活点（供主线程 interaction 判定）：信标柱顶下方格（顶荧石 base+2+pillarH 的下一格）。
 * 主线程右键该坐标触发龙降临仪式。 */
export function altarBeaconPos(s: StructureCenter): { x: number; y: number; z: number } {
  const L = altarLayout(s.x, s.z, s.h);
  return { x: s.x, y: L.base + 2 + L.pillarH - 1, z: s.z };
}

/* 远景剪影（供主线程挂 horizon HZ_STRUCTS，签名与 mansionSilTop 同构可直接 cast）：
 * d ≤ r → [gh+2+pillarH, OBSIDIAN]（d ≤ 1.5 → GLOWSTONE 顶）；d ≤ r+2 → [gh+2, QUARTZ] 外裙；
 * else null。r/pillarH 从 altarLayout(c.x, c.z, c.h) 取（远看形状与飞近实体一致）。 */
export function altarSilTop(c: { x: number; z: number; h: number; sd?: number }, wx: number, wz: number): [number, number] | null {
  const L = altarLayout(c.x, c.z, c.h);
  const d = Math.hypot(wx - c.x, wz - c.z);
  if (d <= L.r) return [c.h + 2 + L.pillarH, d <= 1.5 ? GLOWSTONE : OBSIDIAN];
  if (d <= L.r + 2) return [c.h + 2, QUARTZ];
  return null;
}
