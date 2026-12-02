/* R96 多文明宇宙巨构 —— 奇观世界第二纪元
 *
 * 目标：在既有 28 类奇观之外，再建 7 支文明 + 1 层云海礁，全部悬空/半悬空，
 * 让世界读起来像「建在木星大气层里的文明博物馆」：
 *   aurora    极光圣环 —— 戴森环 + 太阳晶核 + 环上城邦
 *   voidchoir 虚空圣咏 —— 倒悬黑曜大教堂、垂链与钟
 *   mycelia   菌丝王朝 —— 巨型菌盖梯田与孢子灯
 *   prism     棱镜档案 —— 晶柱阵列 + 玻璃档案立方
 *   titan     泰坦锻炉 —— 行星发动机、齿轮与烟囱
 *   jovian    朱庇特云宫 —— 三层云环 + 云上宫殿 + 天梯
 *   seraph    炽天使座 —— 巨像、光环与翼
 *   cloudreef 云海礁 —— 镂空云层平台（大气层本身的建筑）
 *
 * 设计纪律：
 *   - 纯函数、零 Math.random；同 seed 同结构。
 *   - 所有几何先按当前区块 x/z 裁剪，避免每个候选区块重放整座巨构。
 *   - 不主动清空地形；只在空中写块，避免破坏既有奇观与地表。
 *   - 每个结构尽量用「壳 + 环 + 窗 + 鳍 + 雕像」而非实心体，控制三角面。
 */
import { FANTASY_WORLD, H } from './config';
import { heightAt, makeSet, worldSeed, type StructureCenter } from './worldgen';
import { hash2, mulberry32 } from './noise';
import {
  AIR, QUARTZ, STONE_BRICKS, SANDSTONE, OBSIDIAN, GLOWSTONE, GOLD_BLOCK,
  DIAMOND_BLOCK, IRON_BLOCK, COPPER_BLOCK, GLASS, ICE, AMETHYST_BLOCK,
  WOOL_WHITE, WOOL_RED, CHERRY_LEAVES, DEEPSLATE_BRICKS,
} from './blocks';

interface Kit {
  set: (x: number, y: number, z: number, t: number, onlyAir: boolean) => void;
  capY: (y: number) => number;
  x0: number; x1: number; z0: number; z1: number;
  rnd: () => number;
}
function kitOf(data: Uint16Array, cx: number, cz: number, s: StructureCenter): Kit {
  return {
    set: makeSet(data, cx, cz),
    capY: (y) => Math.max(0, Math.min(H - 2, y)),
    x0: cx * 16, x1: cx * 16 + 15, z0: cz * 16, z1: cz * 16 + 15,
    rnd: mulberry32(s.sd | 0),
  };
}
const inside = (k: Kit, x: number, z: number): boolean => x >= k.x0 && x <= k.x1 && z >= k.z0 && z <= k.z1;

/** 文明巨构只落在低地/海面之上：避免嵌进高山或浮空大陆，保证“云层之上”的观感。
 *  同时在出生点 760 格内留空：不让 8 类巨构挤在默认 RD=48 的加载圈里，
 *  既保留出生地稳定 2K@90 的基线，也让玩家起飞后才有“进入另一个世界”的冲击。 */
function civSpot(x: number, z: number, sd: number, maxH = 96): StructureCenter | null {
  if (Math.hypot(x - 8.5, z - 8.5) < 760) return null;
  const h = heightAt(x, z);
  if (h > maxH) return null;
  return { x, z, h, sd };
}

/* ============================ 通用几何原语 ============================ */

/** 单层圆盘（可挖镂空孔）。 */
function disc(k: Kit, cx: number, cz: number, y: number, r: number, t: number, edge: number, holeSeed = 0, holePct = 0): void {
  const dx0 = Math.max(-r, k.x0 - cx), dx1 = Math.min(r, k.x1 - cx);
  const dz0 = Math.max(-r, k.z0 - cz), dz1 = Math.min(r, k.z1 - cz);
  for (let dx = dx0; dx <= dx1; dx++) for (let dz = dz0; dz <= dz1; dz++) {
    const d2 = dx * dx + dz * dz;
    if (d2 > r * r) continue;
    if (holePct > 0 && d2 > (r * 0.34) * (r * 0.34) && hash2(cx + dx, cz + dz, holeSeed) < holePct) continue;
    const rim = d2 >= (r - 1.6) * (r - 1.6);
    k.set(cx + dx, k.capY(y), cz + dz, rim ? edge : t, false);
  }
}
/** 圆环带（r0..r1），带外缘色。 */
function annulus(k: Kit, cx: number, cz: number, y: number, r0: number, r1: number, t: number, edge: number, holeSeed = 0, holePct = 0): void {
  const dx0 = Math.max(-r1, k.x0 - cx), dx1 = Math.min(r1, k.x1 - cx);
  const dz0 = Math.max(-r1, k.z0 - cz), dz1 = Math.min(r1, k.z1 - cz);
  for (let dx = dx0; dx <= dx1; dx++) for (let dz = dz0; dz <= dz1; dz++) {
    const d2 = dx * dx + dz * dz;
    if (d2 > r1 * r1 || d2 < r0 * r0) continue;
    if (holePct > 0 && hash2(cx + dx, cz + dz, holeSeed) < holePct) continue;
    const rim = d2 >= (r1 - 1.4) * (r1 - 1.4) || d2 <= (r0 + 1.2) * (r0 + 1.2);
    k.set(cx + dx, k.capY(y), cz + dz, rim ? edge : t, false);
  }
}
/** 倒锥底：从 y 向下 depth 层收分。 */
function undersideCone(k: Kit, cx: number, cz: number, y: number, r: number, depth: number, t: number, tip: number): void {
  for (let dy = 1; dy <= depth; dy++) {
    const rr = Math.max(0.6, r * (1 - dy / depth));
    const yy = k.capY(y - dy);
    const dx0 = Math.max(-Math.ceil(rr), k.x0 - cx), dx1 = Math.min(Math.ceil(rr), k.x1 - cx);
    const dz0 = Math.max(-Math.ceil(rr), k.z0 - cz), dz1 = Math.min(Math.ceil(rr), k.z1 - cz);
    for (let dx = dx0; dx <= dx1; dx++) for (let dz = dz0; dz <= dz1; dz++) {
      const d2 = dx * dx + dz * dz;
      if (d2 > rr * rr) continue;
      k.set(cx + dx, yy, cz + dz, dy === depth ? tip : t, false);
    }
  }
}
/** 方壳：四面墙 + 分层梁 + 窗带。 */
function boxShell(k: Kit, cx: number, cz: number, y0: number, y1: number, hx: number, hz: number, t: number, band: number, winT: number, winStep: number): void {
  const dx0 = Math.max(-hx, k.x0 - cx), dx1 = Math.min(hx, k.x1 - cx);
  const dz0 = Math.max(-hz, k.z0 - cz), dz1 = Math.min(hz, k.z1 - cz);
  for (let dx = dx0; dx <= dx1; dx++) for (let dz = dz0; dz <= dz1; dz++) {
    if (Math.abs(dx) !== hx && Math.abs(dz) !== hz) continue;
    for (let y = y0; y <= k.capY(y1); y++) {
      const dy = y - y0;
      let id = t;
      if (dy % 9 === 0) id = band;
      else if (winStep > 0 && dy % winStep === 0 && (dx + dz + dy) % 7 === 0) id = winT;
      k.set(cx + dx, y, cz + dz, id, false);
    }
  }
}
/** 圆柱壳（可收分），带窗带。 */
function cylinder(k: Kit, cx: number, cz: number, y0: number, y1: number, r0: number, r1: number, t: number, band: number, winT: number, winStep: number): void {
  const maxR = Math.ceil(Math.max(r0, r1)) + 1;
  const dx0 = Math.max(-maxR, k.x0 - cx), dx1 = Math.min(maxR, k.x1 - cx);
  const dz0 = Math.max(-maxR, k.z0 - cz), dz1 = Math.min(maxR, k.z1 - cz);
  for (let dx = dx0; dx <= dx1; dx++) for (let dz = dz0; dz <= dz1; dz++) {
    if (dx === 0 && dz === 0) continue;
    const d = Math.hypot(dx, dz);
    const ang = Math.atan2(dz, dx);
    for (let y = y0; y <= k.capY(y1); y++) {
      const f = (y - y0) / Math.max(1, y1 - y0);
      const rr = r0 + (r1 - r0) * f;
      if (Math.abs(d - rr) > 1.05) continue;
      const dy = y - y0;
      let id = t;
      if (dy % 8 === 0) id = band;
      else if (winStep > 0 && dy % winStep === 0 && Math.sin(ang * 8) > 0.55) id = winT;
      k.set(cx + dx, y, cz + dz, id, false);
    }
  }
}
/** 半球壳。 */
function dome(k: Kit, cx: number, cz: number, y0: number, r: number, t: number, band: number): void {
  const dx0 = Math.max(-r, k.x0 - cx), dx1 = Math.min(r, k.x1 - cx);
  const dz0 = Math.max(-r, k.z0 - cz), dz1 = Math.min(r, k.z1 - cz);
  for (let dx = dx0; dx <= dx1; dx++) for (let dz = dz0; dz <= dz1; dz++) {
    const d2 = dx * dx + dz * dz;
    if (d2 > r * r) continue;
    const dy = Math.round(Math.sqrt(Math.max(0, r * r - d2)));
    for (let t2 = 0; t2 <= 1; t2++) {
      const y = k.capY(y0 + dy - t2);
      k.set(cx + dx, y, cz + dz, t2 === 0 && dy % 7 === 0 ? band : t, false);
    }
  }
}
/** 水平圆环管（torus，环轴 = Y）。 */
function torusXZ(k: Kit, cx: number, cy: number, cz: number, R: number, tube: number, t: number, band: number): void {
  const rr = R + tube + 1;
  const dx0 = Math.max(-rr, k.x0 - cx), dx1 = Math.min(rr, k.x1 - cx);
  const dz0 = Math.max(-rr, k.z0 - cz), dz1 = Math.min(rr, k.z1 - cz);
  for (let dx = dx0; dx <= dx1; dx++) for (let dz = dz0; dz <= dz1; dz++) {
    const d = Math.hypot(dx, dz);
    if (Math.abs(d - R) > tube + 0.7) continue;
    for (let dy = -tube; dy <= tube; dy++) {
      const q = Math.hypot(d - R, dy);
      if (q > tube) continue;
      const ang = Math.atan2(dz, dx);
      k.set(cx + dx, k.capY(Math.round(cy + dy)), cz + dz,
        Math.floor((ang + Math.PI) / (Math.PI * 2) * 48) % 6 === 0 ? band : t, false);
    }
  }
}
/** 竖直圆环管（环轴 = Z）。 */
function torusXY(k: Kit, cx: number, cy: number, cz: number, R: number, tube: number, t: number, band: number): void {
  const rr = R + tube + 1;
  const dx0 = Math.max(-rr, k.x0 - cx), dx1 = Math.min(rr, k.x1 - cx);
  const dy0 = Math.max(-rr, k.capY(0) - cy), dy1 = Math.min(rr, k.capY(H - 2) - cy);
  for (let dx = dx0; dx <= dx1; dx++) for (let dy = dy0; dy <= dy1; dy++) {
    const d = Math.hypot(dx, dy);
    if (Math.abs(d - R) > tube + 0.7) continue;
    for (let dz = -tube; dz <= tube; dz++) {
      if (Math.hypot(d - R, dz) > tube) continue;
      k.set(cx + dx, k.capY(cy + dy), cz + dz,
        Math.floor((Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2) * 48) % 6 === 0 ? band : t, false);
    }
  }
}
/** 竖直圆环管（环轴 = X）。 */
function torusYZ(k: Kit, cx: number, cy: number, cz: number, R: number, tube: number, t: number, band: number): void {
  const dx0 = Math.max(-tube, k.x0 - cx), dx1 = Math.min(tube, k.x1 - cx);
  const dz0 = Math.max(-R - tube, k.z0 - cz), dz1 = Math.min(R + tube, k.z1 - cz);
  const dy0 = Math.max(-R - tube, 0 - cy), dy1 = Math.min(R + tube, k.capY(H - 2) - cy);
  for (let dz = dz0; dz <= dz1; dz++) for (let dy = dy0; dy <= dy1; dy++) {
    const d = Math.hypot(dz, dy);
    if (Math.abs(d - R) > tube + 0.7) continue;
    for (let dx = dx0; dx <= dx1; dx++) {
      if (Math.hypot(d - R, dx) > tube) continue;
      k.set(cx + dx, k.capY(cy + dy), cz + dz,
        Math.floor((Math.atan2(dy, dz) + Math.PI) / (Math.PI * 2) * 48) % 6 === 0 ? band : t, false);
    }
  }
}
/** 球壳（发光核心）。 */
function sphereShell(k: Kit, cx: number, cy: number, cz: number, r: number, t: number, core: number, coreR: number): void {
  const dx0 = Math.max(-r, k.x0 - cx), dx1 = Math.min(r, k.x1 - cx);
  const dz0 = Math.max(-r, k.z0 - cz), dz1 = Math.min(r, k.z1 - cz);
  for (let dx = dx0; dx <= dx1; dx++) for (let dz = dz0; dz <= dz1; dz++) {
    const d2 = dx * dx + dz * dz;
    if (d2 > r * r) continue;
    const hh = Math.sqrt(Math.max(0, r * r - d2));
    for (let dy = -Math.floor(hh); dy <= Math.floor(hh); dy++) {
      const q = Math.sqrt(d2 + dy * dy);
      if (q > r - 1.3 || q < r - 2.3) {
        k.set(cx + dx, k.capY(cy + dy), cz + dz, q > r - 1.3 ? t : core, false);
      } else if (q < coreR) {
        k.set(cx + dx, k.capY(cy + dy), cz + dz, core, false);
      }
    }
  }
}
/** 竖直薄鳍/帆。 */
function fin(k: Kit, x: number, z: number, y0: number, h: number, len: number, dx: number, dz: number, t: number, edge: number): void {
  for (let l = 0; l <= len; l++) {
    const px = Math.round(x + dx * l), pz = Math.round(z + dz * l);
    if (!inside(k, px, pz)) continue;
    for (let dy = 0; dy <= h; dy++) {
      if (dy === h || l === 0 || l === len) k.set(px, k.capY(y0 + dy), pz, edge, false);
      else if (dy % 6 === 0) k.set(px, k.capY(y0 + dy), pz, t, false);
    }
  }
}
/** 巨像：腿/躯干/肩/头/冠，全部壳式。 */
function colossusStatue(k: Kit, cx: number, cz: number, y0: number, h: number, t: number, trim: number, glow: number): void {
  const legH = Math.round(h * 0.4), torH = Math.round(h * 0.3), headY = y0 + legH + torH + 4;
  for (const sx of [-1, 1]) {
    const lx = cx + sx * Math.round(h * 0.09);
    for (let dy = 0; dy <= legH; dy++) {
      const rr = 4.2 - dy / legH * 1.2;
      for (let dx = -5; dx <= 5; dx++) for (let dz = -5; dz <= 5; dz++) {
        if (dx * dx + dz * dz > rr * rr) continue;
        if (dx * dx + dz * dz < (rr - 1.5) * (rr - 1.5)) continue;
        k.set(lx + dx, k.capY(y0 + dy), cz + dz, dy % 10 === 0 ? trim : t, false);
      }
    }
  }
  const tw = Math.round(h * 0.1);
  for (let dy = 0; dy <= torH; dy++) {
    const shrink = dy / torH * 3;
    for (let dx = -tw; dx <= tw; dx++) for (let dz = -Math.round(tw * 0.55); dz <= Math.round(tw * 0.55); dz++) {
      if (Math.abs(dx) > tw - shrink) continue;
      if (Math.abs(dx) < tw - shrink - 2 && Math.abs(dz) < tw * 0.55 - 2) continue;
      k.set(cx + dx, k.capY(y0 + legH + dy), cz + dz, dy % 11 === 0 ? trim : t, false);
    }
  }
  // 双臂
  for (const sx of [-1, 1]) {
    for (let dy = 0; dy <= Math.round(h * 0.26); dy++) {
      const ax = cx + sx * Math.round(tw * 0.85 + dy * 0.16);
      for (let dz = -3; dz <= 3; dz++) for (let d2 = -3; d2 <= 3; d2++) {
        if (dz * dz + d2 * d2 > 10) continue;
        k.set(ax, k.capY(y0 + legH + Math.round(h * 0.18) + dy), cz + dz + d2, dy % 8 === 0 ? trim : t, false);
      }
    }
  }
  // 头 + 冠
  const hr = Math.max(4, Math.round(h * 0.05));
  for (let dx = -hr; dx <= hr; dx++) for (let dz = -hr; dz <= hr; dz++) for (let dy = 0; dy <= hr * 2; dy++) {
    const q = dx * dx + dz * dz + (dy - hr) * (dy - hr);
    if (q > hr * hr || q < (hr - 1.4) * (hr - 1.4)) continue;
    k.set(cx + dx, k.capY(headY + dy), cz + dz, q < (hr - 2.2) * (hr - 2.2) ? glow : t, false);
  }
  for (let i = -3; i <= 3; i++) {
    const hx2 = cx + i * 3, hz2 = cz - hr + 1;
    for (let dy = 1; dy <= 8 + (3 - Math.abs(i)) * 3; dy++) k.set(hx2, k.capY(headY + hr * 2 + dy), hz2, dy === 1 ? trim : glow, false);
  }
  // 脚前平台
  disc(k, cx, cz, y0 - 1, Math.round(h * 0.16), trim, glow);
}
/** 竖直齿轮（轴 = Z）。 */
function gear(k: Kit, cx: number, cy: number, cz: number, R: number, teeth: number, t: number, band: number): void {
  const dx0 = Math.max(-R - teeth, k.x0 - cx), dx1 = Math.min(R + teeth, k.x1 - cx);
  const dy0 = Math.max(-R - teeth, 0 - cy), dy1 = Math.min(R + teeth, k.capY(H - 2) - cy);
  for (let dx = dx0; dx <= dx1; dx++) for (let dy = dy0; dy <= dy1; dy++) {
    const d = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    const tooth = Math.cos(ang * teeth) > 0.25 ? 2 : 0;
    if (Math.abs(d - R) > 2 + tooth || d < R * 0.18) continue;
    for (let dz = -2; dz <= 2; dz++) {
      k.set(cx + dx, k.capY(cy + dy), cz + dz, Math.abs(dz) === 2 ? band : (Math.abs(d - R) > 1.4 ? band : t), false);
    }
  }
  for (let a = 0; a < 8; a++) {
    const aa = a / 8 * Math.PI * 2;
    for (let r = 2; r < R - 2; r += 2) {
      k.set(cx + Math.round(Math.cos(aa) * r), k.capY(cy + Math.round(Math.sin(aa) * r)), cz, t, false);
    }
  }
}
/** 垂链（2×2 交替节）。 */
function chain(k: Kit, x: number, z: number, y0: number, y1: number, t: number, glow: number): void {
  for (let y = Math.max(1, y1); y <= k.capY(y0); y++) {
    const on = (y - y1) % 6;
    const dx = on < 3 ? 1 : -1;
    k.set(x, y, z, on === 0 ? glow : t, false);
    k.set(x + dx, y, z, on === 0 ? glow : t, false);
  }
}

/* ============================ 文明布局与 stamp ============================ */

/** 极光圣环：戴森环 + 太阳晶核。 */
export function aurelianCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 211 + 71, rz * 211 + 72, worldSeed() ^ 0xa041);
  if (r > 0.10) return null;
  const x = rx * 512 + 150 + ((r * 6413) | 0) % 160;
  const z = rz * 512 + 150 + ((r * 5651) | 0) % 160;
  return civSpot(x, z, ((r * 1e9) | 0) ^ (x * 37 + z));
}
export function stampAurelian(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const k = kitOf(data, cx, cz, s);
  const R0 = k.rnd;
  const cy = 300 + ((R0() * 70) | 0);
  const RR = 118 + ((R0() * 28) | 0);
  // 主环 + 两枚正交环（戴森环尺度：半径 118–146）
  torusXZ(k, s.x, cy, s.z, RR, 4.4, IRON_BLOCK, QUARTZ);
  torusXY(k, s.x, cy, s.z, Math.round(RR * 0.72), 3.0, QUARTZ, GLOWSTONE);
  torusYZ(k, s.x, cy, s.z, Math.round(RR * 0.58), 2.6, IRON_BLOCK, GOLD_BLOCK);
  // 太阳晶核：三层壳 + 晶簇
  sphereShell(k, s.x, cy, s.z, 24, GLASS, GLOWSTONE, 11);
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2;
    const rr = 30 + (i % 3) * 4;
    for (let d = 0; d < 14; d++) {
      const px = s.x + Math.round(Math.cos(a) * (rr + d));
      const pz = s.z + Math.round(Math.sin(a) * (rr + d));
      k.set(px, k.capY(cy + (d % 4) - 2), pz, d > 10 ? GOLD_BLOCK : QUARTZ, false);
    }
  }
  // 环上 12 座城邦：基座 + 塔 + 穹顶 + 天线
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2 + 0.1;
    const px = s.x + Math.round(Math.cos(a) * RR), pz = s.z + Math.round(Math.sin(a) * RR);
    disc(k, px, pz, cy + 5, 12, QUARTZ, GOLD_BLOCK, 0x77 + i, 0);
    cylinder(k, px, pz, cy + 6, cy + 44 + (i % 3) * 8, 5, 4, QUARTZ, GLOWSTONE, GLOWSTONE, 7);
    dome(k, px, pz, cy + 45 + (i % 3) * 8, 8, GLASS, GOLD_BLOCK);
    for (let dy = 1; dy <= 18; dy++) k.set(px, k.capY(cy + 54 + (i % 3) * 8 + dy), pz, dy % 5 === 0 ? GLOWSTONE : IRON_BLOCK, false);
  }
  // 24 片太阳帆（薄鳍）
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (RR + 6));
    const pz = s.z + Math.round(Math.sin(a) * (RR + 6));
    fin(k, px, pz, cy - 10, 30 + (i % 4) * 6, 24, Math.cos(a), Math.sin(a), GLASS, GOLD_BLOCK);
  }
  // 环外悬浮碎块
  for (let i = 0; i < 48; i++) {
    const a = R0() * Math.PI * 2, rr = RR + 18 + R0() * 54;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const py = cy - 40 + Math.round(R0() * 80);
    const n = 1 + (R0() * 4 | 0);
    for (let d = 0; d < n; d++) k.set(px + d, k.capY(py + (d & 1)), pz + (d >> 1), d === n - 1 ? GLOWSTONE : QUARTZ, false);
  }
}

/** 虚空圣咏：倒悬黑曜大教堂。 */
export function voidchoirCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 223 + 73, rz * 223 + 74, worldSeed() ^ 0xb052);
  if (r > 0.09) return null;
  const x = rx * 512 + 160 + ((r * 6521) | 0) % 140;
  const z = rz * 512 + 160 + ((r * 5743) | 0) % 140;
  return civSpot(x, z, ((r * 1e9) | 0) ^ (x * 41 + z));
}
export function stampVoidchoir(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const k = kitOf(data, cx, cz, s);
  const R0 = k.rnd;
  const y0 = 360 + ((R0() * 70) | 0);
  const R = 78 + ((R0() * 14) | 0);
  // 镂空云环（岩盘混合云）
  annulus(k, s.x, s.z, y0, R - 16, R, OBSIDIAN, AMETHYST_BLOCK, 0x91, 0.28);
  annulus(k, s.x, s.z, y0 + 1, R - 13, R - 3, WOOL_WHITE, GLASS, 0x92, 0.34);
  undersideCone(k, s.x, s.z, y0 - 2, R * 0.62, 26, OBSIDIAN, AMETHYST_BLOCK);
  // 中央倒悬大教堂（方壳）
  boxShell(k, s.x, s.z, y0 - 178, y0 - 8, 28, 24, OBSIDIAN, AMETHYST_BLOCK, GLOWSTONE, 12);
  // 内部横向肋
  for (let y = y0 - 168; y < y0 - 10; y += 14) {
    for (let dx = -28; dx <= 28; dx++) for (let dz = -24; dz <= 24; dz++) {
      if (Math.abs(dx) === 28 || Math.abs(dz) === 24) k.set(s.x + dx, k.capY(y), s.z + dz, AMETHYST_BLOCK, false);
    }
  }
  // 七座倒悬尖塔
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (R - 18));
    const pz = s.z + Math.round(Math.sin(a) * (R - 18));
    const h = 90 + (i % 3) * 24;
    cylinder(k, px, pz, y0 - h, y0 - 6, 2.5, 6, OBSIDIAN, AMETHYST_BLOCK, GLOWSTONE, 9);
    sphereShell(k, px, y0 - h - 2, pz, 5, AMETHYST_BLOCK, GLOWSTONE, 2);
  }
  // 中央钟室 + 垂链
  sphereShell(k, s.x, y0 - 196, s.z, 18, OBSIDIAN, AMETHYST_BLOCK, 6);
  torusXZ(k, s.x, y0 - 214, s.z, 20, 2, GLOWSTONE, AMETHYST_BLOCK);
  for (const [dx, dz] of [[-18, -18], [18, -18], [-18, 18], [18, 18]]) {
    chain(k, s.x + dx, s.z + dz, y0 - 30, y0 - 176, IRON_BLOCK, AMETHYST_BLOCK);
  }
  // 教堂正门（朝 +z）与玫瑰窗
  for (let dx = -10; dx <= 10; dx++) for (let dy = 0; dy <= 26; dy++) {
    const x = s.x + dx, y = k.capY(y0 - 60 + dy);
    if (x % 4 === 0 || dy % 4 === 0) k.set(x, y, s.z + 25, GLOWSTONE, false);
  }
  for (let a = 0; a < 12; a++) {
    const aa = a / 12 * Math.PI * 2;
    k.set(s.x + Math.round(Math.cos(aa) * 8), k.capY(y0 - 40 + Math.round(Math.sin(aa) * 8)), s.z + 25, AMETHYST_BLOCK, false);
  }
  // 悬浮黑曜碎块
  for (let i = 0; i < 36; i++) {
    const a = R0() * Math.PI * 2, rr = R + 10 + R0() * 50;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const py = y0 - 160 + Math.round(R0() * 150);
    for (let d = 0; d < 3; d++) k.set(px + d, k.capY(py), pz + ((d * 7) % 3), d === 2 ? AMETHYST_BLOCK : OBSIDIAN, false);
  }
}

/** 菌丝王朝：巨型菌盖梯田。 */
export function myceliaCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 227 + 75, rz * 227 + 76, worldSeed() ^ 0xc063);
  if (r > 0.10) return null;
  const x = rx * 512 + 170 + ((r * 6673) | 0) % 130;
  const z = rz * 512 + 170 + ((r * 5861) | 0) % 130;
  return civSpot(x, z, ((r * 1e9) | 0) ^ (x * 43 + z));
}
export function stampMycelia(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const k = kitOf(data, cx, cz, s);
  const R0 = k.rnd;
  const baseY = 180 + ((R0() * 24) | 0);
  const centerH = 190 + ((R0() * 50) | 0);
  // 中央菌柄 + 螺旋梯田
  cylinder(k, s.x, s.z, baseY, baseY + centerH, 14, 17, WOOL_WHITE, SANDSTONE, GLOWSTONE, 10);
  for (let i = 0; i < 11; i++) {
    const y = baseY + 10 + i * 17;
    const rr = 38 - i * 2.2;
    const a0 = i * 0.8;
    for (let a = 0; a < 110; a++) {
      const ang = a0 + a / 110 * Math.PI * 1.4;
      const px = s.x + Math.round(Math.cos(ang) * rr);
      const pz = s.z + Math.round(Math.sin(ang) * rr);
      for (let w = -4; w <= 4; w++) k.set(px + w, k.capY(y), pz, w === 0 ? GLOWSTONE : SANDSTONE, false);
    }
  }
  // 5 个菌盖（中央菌盖半径 64，卫星菌盖 38–48）
  const caps: Array<[number, number, number, number]> = [
    [0, 0, baseY + centerH + 8, 64],
    [58, -34, baseY + 116, 42],
    [-54, -48, baseY + 142, 38],
    [62, 46, baseY + 82, 36],
    [-66, 52, baseY + 104, 40],
  ];
  caps.forEach(([ox, oz, y, R], ci) => {
    const px = s.x + ox, pz = s.z + oz;
    // 菌盖穹顶
    dome(k, px, pz, y, R, WOOL_RED, GLOWSTONE);
    annulus(k, px, pz, y - 1, R - 7, R - 1, SANDSTONE, GLOWSTONE, 0xaa + ci, 0.16);
    // 底面菌褶
    for (let r = 5; r < R - 4; r += 4) {
      annulus(k, px, pz, y - 3 - (r % 5), r, r + 1.2, GLOWSTONE, SANDSTONE, 0xbb + ci + r, 0.18);
    }
    // 菌柄
    cylinder(k, px, pz, y - Math.round(R * 2.2), y - 2, 6, 10, WOOL_WHITE, SANDSTONE, GLOWSTONE, 8);
    // 盖上小村
    for (let h = 0; h < 10; h++) {
      const a = h / 10 * Math.PI * 2 + ci;
      const hx = px + Math.round(Math.cos(a) * (R - 12)), hz = pz + Math.round(Math.sin(a) * (R - 12));
      for (let dy = 0; dy <= 7; dy++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        if (Math.abs(dx) === 2 || Math.abs(dz) === 2) k.set(hx + dx, k.capY(y + 1 + dy), hz + dz, dy === 7 ? GLOWSTONE : SANDSTONE, false);
      }
      k.set(hx, k.capY(y + 9), hz, CHERRY_LEAVES, false);
    }
  });
  // 菌丝桥
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    const x1 = s.x + Math.round(Math.cos(a) * 46), z1 = s.z + Math.round(Math.sin(a) * 46);
    const x2 = s.x + Math.round(Math.cos(a + 2.1) * 46), z2 = s.z + Math.round(Math.sin(a + 2.1) * 46);
    const steps = 24;
    for (let t = 0; t <= steps; t++) {
      const px = Math.round(x1 + (x2 - x1) * t / steps);
      const pz = Math.round(z1 + (z2 - z1) * t / steps);
      const y = baseY + 96 + Math.round(Math.sin(t / steps * Math.PI) * 20);
      k.set(px, k.capY(y), pz, t % 4 === 0 ? GLOWSTONE : WOOL_WHITE, false);
    }
  }
  // 悬挂孢子灯
  for (let i = 0; i < 34; i++) {
    const a = R0() * Math.PI * 2, rr = 24 + R0() * 60;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const len = 10 + (R0() * 34 | 0);
    for (let d = 0; d < len; d++) k.set(px, k.capY(baseY + 72 - d), pz, d === len - 1 ? GLOWSTONE : CHERRY_LEAVES, false);
  }
}

/** 棱镜档案：晶柱阵列 + 玻璃档案立方。 */
export function prismCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 229 + 77, rz * 229 + 78, worldSeed() ^ 0xd074);
  if (r > 0.09) return null;
  const x = rx * 512 + 160 + ((r * 6737) | 0) % 150;
  const z = rz * 512 + 160 + ((r * 6733) | 0) % 150;
  return civSpot(x, z, ((r * 1e9) | 0) ^ (x * 47 + z));
}
export function stampPrism(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const k = kitOf(data, cx, cz, s);
  const R0 = k.rnd;
  const baseY = 210 + ((R0() * 30) | 0);
  const R = 72 + ((R0() * 18) | 0);
  annulus(k, s.x, s.z, baseY, R - 10, R, ICE, AMETHYST_BLOCK, 0xc1, 0.25);
  undersideCone(k, s.x, s.z, baseY - 1, R - 8, 30, ICE, AMETHYST_BLOCK);
  // 9 根六棱晶柱
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * 46), pz = s.z + Math.round(Math.sin(a) * 46);
    const h = 80 + ((R0() * 120) | 0);
    const r = 5 + (i % 3);
    cylinder(k, px, pz, baseY, baseY + h, r, r * 0.7, ICE, DIAMOND_BLOCK, GLOWSTONE, 12);
    // 晶面棱线
    for (let d = 0; d < 6; d++) {
      const aa = d / 6 * Math.PI * 2;
      for (let dy = 0; dy <= h; dy += 2) {
        const rr = r + (r * 0.7 - r) * (dy / h);
        k.set(px + Math.round(Math.cos(aa) * (rr + 0.8)), k.capY(baseY + dy), pz + Math.round(Math.sin(aa) * (rr + 0.8)), dy % 14 === 0 ? GLOWSTONE : AMETHYST_BLOCK, false);
      }
    }
    sphereShell(k, px, baseY + h, pz, 4, AMETHYST_BLOCK, GLOWSTONE, 1);
  }
  // 中央档案立方（玻璃壳 + 内部环）
  const cy = baseY + 108;
  boxShell(k, s.x, s.z, cy - 24, cy + 24, 22, 22, GLASS, QUARTZ, GLOWSTONE, 8);
  for (let y = cy - 18; y <= cy + 18; y += 9) torusXZ(k, s.x, y, s.z, 15, 1.3, AMETHYST_BLOCK, GLOWSTONE);
  sphereShell(k, s.x, cy, s.z, 7, QUARTZ, GLOWSTONE, 3);
  // 底部倒悬晶刺
  for (let i = 0; i < 18; i++) {
    const a = R0() * Math.PI * 2, rr = 10 + R0() * (R - 20);
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const len = 14 + (R0() * 40 | 0);
    for (let d = 0; d < len; d++) k.set(px, k.capY(baseY - 2 - d), pz, d > len - 3 ? GLOWSTONE : ICE, false);
  }
  // 悬浮棱镜
  for (let i = 0; i < 26; i++) {
    const a = R0() * Math.PI * 2, rr = R + 8 + R0() * 40;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const py = baseY + 40 + Math.round(R0() * 120);
    for (let d = 0; d < 4; d++) k.set(px + d, k.capY(py + (d % 2)), pz, d === 3 ? GLOWSTONE : AMETHYST_BLOCK, false);
  }
}

/** 泰坦锻炉：行星发动机。 */
export function titanCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 233 + 79, rz * 233 + 80, worldSeed() ^ 0xe085);
  if (r > 0.09) return null;
  const x = rx * 512 + 160 + ((r * 6841) | 0) % 150;
  const z = rz * 512 + 160 + ((r * 6791) | 0) % 150;
  return civSpot(x, z, ((r * 1e9) | 0) ^ (x * 53 + z));
}
export function stampTitan(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const k = kitOf(data, cx, cz, s);
  const R0 = k.rnd;
  const y0 = 270 + ((R0() * 40) | 0);
  const R = 88 + ((R0() * 14) | 0);
  annulus(k, s.x, s.z, y0, R - 18, R, IRON_BLOCK, COPPER_BLOCK, 0xd1, 0.22);
  annulus(k, s.x, s.z, y0 - 5, R - 22, R - 8, DEEPSLATE_BRICKS, GLOWSTONE, 0xd2, 0.18);
  undersideCone(k, s.x, s.z, y0 - 1, R - 18, 40, DEEPSLATE_BRICKS, IRON_BLOCK);
  // 中央发动机
  cylinder(k, s.x, s.z, y0 + 4, y0 + 80, 22, 18, IRON_BLOCK, COPPER_BLOCK, GLOWSTONE, 7);
  torusXZ(k, s.x, y0 + 16, s.z, 26, 2.5, COPPER_BLOCK, GLOWSTONE);
  torusXZ(k, s.x, y0 + 54, s.z, 24, 2.5, IRON_BLOCK, GLOWSTONE);
  dome(k, s.x, s.z, y0 + 78, 20, IRON_BLOCK, GLOWSTONE);
  // 两侧巨齿轮
  gear(k, s.x - 62, y0 + 52, s.z, 38, 16, IRON_BLOCK, COPPER_BLOCK);
  gear(k, s.x + 62, y0 + 38, s.z, 30, 12, COPPER_BLOCK, IRON_BLOCK);
  // 四座烟囱
  for (const [ox, oz] of [[-58, -44], [58, -44], [-58, 44], [58, 44]]) {
    const px = s.x + ox, pz = s.z + oz;
    cylinder(k, px, pz, y0 + 4, y0 + 96, 5, 4, COPPER_BLOCK, IRON_BLOCK, GLOWSTONE, 9);
    for (let dy = 0; dy < 8; dy++) k.set(px, k.capY(y0 + 96 + dy), pz, dy === 0 ? GLOWSTONE : COPPER_BLOCK, false);
    for (let dy = 0; dy < 5; dy++) k.set(px + 1, k.capY(y0 + 100 + dy), pz, dy % 2 === 0 ? IRON_BLOCK : AIR, false);
  }
  // 活塞群
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (R - 32)), pz = s.z + Math.round(Math.sin(a) * (R - 32));
    cylinder(k, px, pz, y0 + 4, y0 + 34 + (i % 3) * 10, 3, 2.5, IRON_BLOCK, COPPER_BLOCK, GLOWSTONE, 6);
    sphereShell(k, px, y0 + 38 + (i % 3) * 10, pz, 4, COPPER_BLOCK, GLOWSTONE, 1);
  }
  // 吊臂
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + 0.4;
    const px = s.x + Math.round(Math.cos(a) * (R - 8)), pz = s.z + Math.round(Math.sin(a) * (R - 8));
    for (let d = 0; d < 26; d++) {
      const qx = px + Math.round(Math.cos(a + 0.5) * d), qz = pz + Math.round(Math.sin(a + 0.5) * d);
      k.set(qx, k.capY(y0 + 60 + (d > 18 ? (d - 18) : 0)), qz, d % 6 === 0 ? GLOWSTONE : IRON_BLOCK, false);
    }
  }
  // 熔炉光
  for (let i = 0; i < 30; i++) {
    const a = R0() * Math.PI * 2, rr = 10 + R0() * (R - 20);
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    for (let dy = 0; dy < 3; dy++) k.set(px, k.capY(y0 + 1 + dy), pz, GLOWSTONE, false);
  }
}

/** 朱庇特云宫：三层云环 + 云上宫殿 + 天梯。 */
export function jovianCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 239 + 81, rz * 239 + 82, worldSeed() ^ 0xf096);
  if (r > 0.10) return null;
  const x = rx * 512 + 150 + ((r * 6917) | 0) % 160;
  const z = rz * 512 + 150 + ((r * 6971) | 0) % 160;
  return civSpot(x, z, ((r * 1e9) | 0) ^ (x * 59 + z));
}
export function stampJovian(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const k = kitOf(data, cx, cz, s);
  const R0 = k.rnd;
  const baseY = 230 + ((R0() * 40) | 0);
  const R1 = 92 + ((R0() * 12) | 0);
  // 三层云环（木星条带）
  annulus(k, s.x, s.z, baseY, R1 - 46, R1, WOOL_WHITE, QUARTZ, 0xe1, 0.38);
  annulus(k, s.x, s.z, baseY + 18, R1 - 34, R1 - 14, GLASS, WOOL_WHITE, 0xe2, 0.34);
  annulus(k, s.x, s.z, baseY + 36, R1 - 56, R1 - 32, WOOL_WHITE, ICE, 0xe3, 0.32);
  // 云环边缘的垂云
  for (let i = 0; i < 80; i++) {
    const a = i / 80 * Math.PI * 2;
    const rr = R1 - 6 + (i % 3) * 4;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const len = 8 + (i % 7) * 5;
    for (let d = 0; d < len; d++) k.set(px, k.capY(baseY - 1 - d), pz, d === len - 1 ? GLOWSTONE : WOOL_WHITE, false);
  }
  // 中央云眼
  for (let r = 4; r < 22; r += 4) annulus(k, s.x, s.z, baseY + 38, r, r + 1.2, GLOWSTONE, QUARTZ, 0xe4 + r, 0.25);
  // 云上宫殿（三层台）
  const py = baseY + 38;
  disc(k, s.x, s.z, py, 34, QUARTZ, GOLD_BLOCK, 0xe5, 0.12);
  disc(k, s.x, s.z, py + 4, 26, GLASS, QUARTZ, 0xe6, 0.15);
  dome(k, s.x, s.z, py + 5, 20, QUARTZ, GLOWSTONE);
  // 六座塔
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * 28), pz = s.z + Math.round(Math.sin(a) * 28);
    cylinder(k, px, pz, py + 5, py + 46 + (i % 2) * 14, 4, 3, QUARTZ, GLASS, GLOWSTONE, 8);
    dome(k, px, pz, py + 47 + (i % 2) * 14, 6, GLASS, GOLD_BLOCK);
    for (let dy = 0; dy < 12; dy++) k.set(px, k.capY(py + 53 + (i % 2) * 14 + dy), pz, dy === 11 ? GLOWSTONE : IRON_BLOCK, false);
  }
  // 环形柱廊
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * 33), pz = s.z + Math.round(Math.sin(a) * 33);
    for (let dy = 0; dy <= 12; dy++) k.set(px, k.capY(py + dy), pz, dy === 12 ? GOLD_BLOCK : QUARTZ, false);
    k.set(px, k.capY(py + 13), pz, GLOWSTONE, false);
  }
  // 天梯主缆
  for (let y = py + 4; y < H - 8; y++) {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (dx !== 0 && dz !== 0) continue;
      k.set(s.x + dx, k.capY(y), s.z + dz, y % 18 === 0 ? GLOWSTONE : IRON_BLOCK, false);
    }
  }
  // 天梯环
  for (let y = py + 40; y < H - 20; y += 60) torusXZ(k, s.x, y, s.z, 8, 1.2, QUARTZ, GLOWSTONE);
  // 云海碎岛
  for (let i = 0; i < 30; i++) {
    const a = R0() * Math.PI * 2, rr = R1 + 10 + R0() * 50;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const py2 = baseY + Math.round(R0() * 60);
    disc(k, px, pz, py2, 3 + (R0() * 7 | 0), WOOL_WHITE, GLASS, 0xe7 + i, 0.3);
    for (let d = 0; d < 6; d++) k.set(px, k.capY(py2 - 1 - d), pz, d === 5 ? GLOWSTONE : WOOL_WHITE, false);
  }
}

/** 炽天使座：巨像、光环与翼。 */
export function seraphCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 241 + 83, rz * 241 + 84, worldSeed() ^ 0x10a7);
  if (r > 0.09) return null;
  const x = rx * 512 + 160 + ((r * 7013) | 0) % 140;
  const z = rz * 512 + 160 + ((r * 7057) | 0) % 140;
  return civSpot(x, z, ((r * 1e9) | 0) ^ (x * 61 + z));
}
export function stampSeraph(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const k = kitOf(data, cx, cz, s);
  const R0 = k.rnd;
  const y0 = 250 + ((R0() * 40) | 0);
  const R = 64 + ((R0() * 12) | 0);
  // 浮空圣台
  disc(k, s.x, s.z, y0, R, QUARTZ, GOLD_BLOCK, 0xf1, 0.10);
  annulus(k, s.x, s.z, y0 + 1, R - 8, R - 2, GOLD_BLOCK, GLOWSTONE, 0xf2, 0.08);
  undersideCone(k, s.x, s.z, y0 - 1, R, 36, QUARTZ, GOLD_BLOCK);
  // 台阶
  for (let i = 0; i < 4; i++) disc(k, s.x, s.z, y0 + 2 + i, R - 14 - i * 3, QUARTZ, GOLD_BLOCK, 0xf3 + i, 0);
  // 巨像
  colossusStatue(k, s.x, s.z, y0 + 6, 172, QUARTZ, GOLD_BLOCK, GLOWSTONE);
  // 光环（竖直圆环，位于头后）
  torusXY(k, s.x, y0 + 6 + 172 * 0.86, s.z - 12, 36, 2.2, GOLD_BLOCK, GLOWSTONE);
  // 四翼
  for (const [sx, sz, len] of [[-1, 0, 46], [1, 0, 46], [-0.7, 1, 34], [0.7, 1, 34]] as const) {
    fin(k, s.x + sx * 14, s.z + sz * 8, y0 + 70, 54, len, sx * 0.8, sz * 0.4, GLASS, GOLD_BLOCK);
  }
  // 环台柱廊
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (R - 5)), pz = s.z + Math.round(Math.sin(a) * (R - 5));
    for (let dy = 0; dy <= 10; dy++) k.set(px, k.capY(y0 + 2 + dy), pz, dy === 10 ? GOLD_BLOCK : QUARTZ, false);
    k.set(px, k.capY(y0 + 13), pz, GLOWSTONE, false);
  }
  // 六座小像
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (R - 20)), pz = s.z + Math.round(Math.sin(a) * (R - 20));
    colossusStatue(k, px, pz, y0 + 2, 34, QUARTZ, GOLD_BLOCK, GLOWSTONE);
  }
  // 云海
  for (let i = 0; i < 24; i++) {
    const a = R0() * Math.PI * 2, rr = R + 8 + R0() * 40;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    disc(k, px, pz, y0 - 12 + Math.round(R0() * 20), 4 + (R0() * 6 | 0), WOOL_WHITE, GLASS, 0xf4 + i, 0.35);
  }
}

/** 云海礁：镂空云层平台（大气层建筑）。 */
export function cloudreefCenter(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 251 + 85, rz * 251 + 86, worldSeed() ^ 0x20b8);
  if (r > 0.22) return null;
  const x = rx * 256 + 60 + ((r * 7121) | 0) % 130;
  const z = rz * 256 + 60 + ((r * 7211) | 0) % 130;
  return civSpot(x, z, ((r * 1e9) | 0) ^ (x * 67 + z), 112);
}
export function stampCloudReef(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  const k = kitOf(data, cx, cz, s);
  const R0 = k.rnd;
  const y0 = 160 + ((R0() * 70) | 0);
  const R = 56 + ((R0() * 30) | 0);
  // 三叠云环，每层都大量镂空
  annulus(k, s.x, s.z, y0, R * 0.35, R, WOOL_WHITE, QUARTZ, 0x11, 0.42);
  annulus(k, s.x, s.z, y0 + 2, R * 0.45, R - 8, GLASS, WOOL_WHITE, 0x12, 0.38);
  annulus(k, s.x, s.z, y0 + 4, R * 0.55, R - 16, WOOL_WHITE, ICE, 0x13, 0.36);
  // 云塔与云柱
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2 + R0() * 0.4;
    const rr = R * 0.55 + R0() * R * 0.35;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const h = 8 + (R0() * 26 | 0);
    for (let dy = 0; dy <= h; dy++) {
      const rr2 = 3 + (dy % 4);
      disc(k, px, pz, y0 + 4 + dy, rr2, dy === h ? GLOWSTONE : WOOL_WHITE, GLASS, 0x14 + i, 0.2);
    }
  }
  // 下垂云根
  for (let i = 0; i < 40; i++) {
    const a = R0() * Math.PI * 2, rr = R * 0.4 + R0() * R * 0.55;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const len = 6 + (R0() * 34 | 0);
    for (let d = 0; d < len; d++) k.set(px, k.capY(y0 - 1 - d), pz, d === len - 1 ? GLOWSTONE : WOOL_WHITE, false);
  }
  // 云海上的小灯塔
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * R * 0.7), pz = s.z + Math.round(Math.sin(a) * R * 0.7);
    for (let dy = 0; dy < 10; dy++) k.set(px, k.capY(y0 + 4 + dy), pz, dy === 9 ? GLOWSTONE : QUARTZ, false);
  }
}

/** 审计用：结构目录（worldgen 的 STRUCTURES 会展开这张表）。 */
export interface CivStructureDesc {
  name: string;
  cell: number;
  ext: number;
  margin: [number, number, number, number];
  center: (rx: number, rz: number) => StructureCenter | null;
  stamp: (data: Uint16Array, cx: number, cz: number, s: StructureCenter) => void;
}
export const CIV_STRUCTURES: CivStructureDesc[] = [
  { name: 'aurelian', cell: 512, ext: 230, margin: [-234, 250, -234, 250], center: aurelianCenter, stamp: stampAurelian },
  { name: 'voidchoir', cell: 512, ext: 190, margin: [-194, 210, -194, 210], center: voidchoirCenter, stamp: stampVoidchoir },
  { name: 'mycelia', cell: 512, ext: 150, margin: [-154, 170, -154, 170], center: myceliaCenter, stamp: stampMycelia },
  { name: 'prism', cell: 512, ext: 150, margin: [-154, 170, -154, 170], center: prismCenter, stamp: stampPrism },
  { name: 'titan', cell: 512, ext: 150, margin: [-154, 170, -154, 170], center: titanCenter, stamp: stampTitan },
  { name: 'jovian', cell: 512, ext: 150, margin: [-154, 170, -154, 170], center: jovianCenter, stamp: stampJovian },
  { name: 'seraph', cell: 512, ext: 140, margin: [-144, 160, -144, 160], center: seraphCenter, stamp: stampSeraph },
  { name: 'cloudreef', cell: 256, ext: 100, margin: [-104, 120, -104, 120], center: cloudreefCenter, stamp: stampCloudReef },
];
