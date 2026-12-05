/* 我的世界 — 网页版
 * 世界生成·奇观布局段（自 worldgen.ts 拆出，R41 减量）
 * 纯函数：仅 Layout / Center / stamp* 定义，模块求值期不执行任何生成逻辑。
 * 与 worldgen.ts 构成受控 ESM 环——本模块只在函数体内读 runtimeSeed(heightAt/makeSet)，
 * worldgen 求值期组装 STRUCTURES 时本模块已定义完毕，故无 TDZ 风险。 */
import { H, SEA, FANTASY_WORLD } from './config';
import { AIR, CHERRY_LEAVES, BRICKS, CANDLE, CHEST, COBBLE, COPPER_BLOCK, DANDELION, GLASS, GLOWSTONE, GOLD_BLOCK, GRASS, IRON_BLOCK, LAPIS_BLOCK, LEAVES, LOG, MOSS_COBBLE, OBSIDIAN, PLANKS, QUARTZ, SAND, SANDSTONE, STONE, STONE_BRICKS, WATER, WOOL_BLUE } from './blocks';
// 第16波：新结构材料（废弃营地 / 海底废墟 / 古迹废墟 / 试炼密室）

import { stampGizaCrypt, stampBabelChambers } from './wonder_r27_a';
 // R96 多文明宇宙巨构
export { aurelianCenter, voidchoirCenter, myceliaCenter, prismCenter, titanCenter, jovianCenter, seraphCenter, cloudreefCenter } from './wonder_civ';
import { stampColosseumHypogeum, stampCathedralCrypt, stampPantheonSanctum } from './wonder_r27_b';



import { hash2 } from './noise';


import { GLAZED_BASE } from './wonder_r39_fam_terracotta';
import type { StyleCtx } from './wonder_style';
import { STYLES, lampBand, cornice, pinnacles, windowCol, floatShards, corniceRound, mosaicBandRound, spire, crystalSpikes } from './wonder_style';
import { heightAt, makeSet, runtimeSeed as SEED } from './worldgen';
import type { StructureCenter } from './worldgen';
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
export function stampGiza(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampBabel(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampGardens(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampObelisk(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampParthenon(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampPantheon(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampColosseum(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampAqueduct(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampHelios(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampCathedral(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampGreatWall(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampSkyCastle(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampWindmills(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampLighthouse(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampFactory(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampBridge(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampAirship(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampMegaTower(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampElevator(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampOrbital(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
export function stampInverted(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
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
