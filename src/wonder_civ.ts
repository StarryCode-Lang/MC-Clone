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
import { heightAt, makeSet, worldSeed, STRUCTURES, type StructureCenter } from './worldgen';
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
  /** 设计空间里仍能落进世界的最高/最低 y（含 1.28 倍放大）。 */
  topY: number;
  botY: number;
  rnd: () => number;
}

/* R97 最终口径：八类文明巨构统一按最高标准生成。
 * 通过更密的候选网格、更高的中标率、更小的互斥半径提高文明密度；
 * 几何围绕站点中心与地表高度统一放大，保留薄壳/镂空纪律，不把世界改成实心体。 */
const CIV_CELL = 448;
const CIV_CELL_SMALL = 224;
const CIV_GEOMETRY_SCALE = 1.28;
const CIV_MIN_SEP = 320;
const CIV_SPAWN_CLEAR = 720;
/** 巨构允许到达的世界最高 y。世界顶（H=512）再留 26 格：巨构不贴天花板，
 *  否则世界边界雾、远裁剪和 sky dome 会在最高处切出一条平顶。 */
const CIV_TOP_Y = H - 26;
/** 纵向拟合的目标顶（比硬顶再低 16 格）。留给「探测通道与正式通道的少量高度差」：
 *  同一 build 函数在两趟里可能相差几行（裁剪分支/取整边界），若拟合目标正好压在 CIV_TOP_Y，
 *  这几行就会被 clamp 到同一世界行，重新长出小平顶。留 16 格安全余量后不再发生截断，
 *  代价是最高点比硬顶低 16 格（相对 486 只有 3%）。 */
const CIV_FIT_Y = CIV_TOP_Y - 16;
/** 世界最低 y（结构可以挂到 2 格高，不允许负坐标）。 */
const CIV_BOTTOM_Y = 2;

/* 巨构自检计数器：只在真正发生「顶部裁剪」时累加，供 tools/wonder_civ_bbox.mjs 断言
 * 所有文明巨构都完整落在世界高度内（没有平切、没有越界）。零成本：仅整数自增。 */
export const civStats = { topClip: 0, floorClip: 0, capHit: 0, designTop: 0, rawTop: 0, worldTop: 0, shift: 0, kY: 1, mappedBot: 0, botWorld: 0, topWorld: 0 };
/** 清空计数器（探针在每座结构前后调用）。 */
export function resetCivStats(): void {
  civStats.topClip = 0; civStats.floorClip = 0; civStats.capHit = 0;
  civStats.designTop = 0; civStats.rawTop = 0; civStats.worldTop = 0; civStats.shift = 0; civStats.kY = 1;
  civStats.mappedBot = 0; civStats.botWorld = 0; civStats.topWorld = 0;
}

function kitOf(
  data: Uint16Array, cx: number, cz: number, s: StructureCenter,
  scale = CIV_GEOMETRY_SCALE, kY = 1, mappedBot = 0, botWorld = 0,
): Kit {
  const write = makeSet(data, cx, cz);
  const sx = s.x, sz = s.z, sy = s.h;
  /* R98 体素化口径（替代 round()）：
   * 设计格点 d 占据设计区间 [d-0.5, d+0.5)，映射到世界后为
   *   [o + (d-0.5-o)*scale, o + (d+0.5-o)*scale)。
   * 凡是「中心落在该区间」的世界格点都归 d 所有，于是：
   *   - 每个世界格点恰好属于一个设计格点 → 无重叠、无重复写；
   *   - 1.28 倍放大时每个设计格点覆盖 1–2 个世界格点 → 完备铺满，不会像 round() 那样
   *     周期性地跳过 1 格（旧实现把 0,1,2,3… 映射成 0,1,3,4,5,6,8…，薄壳/桥面/环/斜线
   *     因此出现规则漏块）；
   *   - 设计上的「开口」= 空的设计格点，它独占自己的世界格点 → 开口至少保留 1 格宽，
   *     不会被邻格取整挤掉（语义明确：开口在设计空间是几格，世界空间就至少几格）。
   * 例：scale=1 时 lo=d, hi=d，逐格精确复现设计；scale=1.28 时 d=0 覆盖世界 0..1。 */
  /* y 通道不是简单的 1:1 放大：巨构可能比「世界顶预算」还高，此时先按 kY 做整体纵向压缩
   * （≤1，通常只有百分之几），再把底边放到 mappedBot，使顶端正好落在 CIV_TOP_Y。
   * 这样不会用 clamp 把整圈光环压成一排方块（旧实现 capY(H-2) 造成的平切）。 */
  const ymap = (d: number, half: number): number =>
    mappedBot + (sy + (d + half - sy) * scale - botWorld) * kY;
  const lo = (d: number, o: number): number => Math.ceil(o + (d - 0.5 - o) * scale);
  const hi = (d: number, o: number): number => Math.ceil(o + (d + 0.5 - o) * scale) - 1;
  const ylo = (d: number): number => Math.ceil(ymap(d, -0.5));
  const yhi = (d: number): number => Math.ceil(ymap(d, 0.5)) - 1;
  /* 原语仍在“设计坐标”里裁剪；范围按「可能覆盖本区块」反解，外扩 1 格吸收取整边界，
   * 这样每个区块的循环边界与实际覆盖一致，不会出现环断裂、柱身缺段或只在中心区块出现主体。 */
  const x0 = Math.floor(sx + (cx * 16 - 0.5 - sx) / scale) - 1;
  const x1 = Math.ceil(sx + (cx * 16 + 15.5 - sx) / scale) + 1;
  const z0 = Math.floor(sz + (cz * 16 - 0.5 - sz) / scale) - 1;
  const z1 = Math.ceil(sz + (cz * 16 + 15.5 - sz) / scale) + 1;
  /* 设计空间里的上下限：超过它就会被世界顶/底裁掉，所以 capY 与各原语的循环上界都用它。 */
  /* 硬裁剪线用 CIV_TOP_Y（不是拟合目标 CIV_FIT_Y）：拟合把「探测到的顶点」落在 470，
   *  正式通道可能因裁剪分支/取整边界再多出几行，这段余量（≤16 格）必须放行，
   *  否则又会把最后几行折进同一世界行、长出小平顶。 */
  const yTop = sy + (botWorld + (CIV_TOP_Y - mappedBot) / kY - sy) / scale;
  const yBot = sy + (botWorld - sy) / scale;
  return {
    set: (x, y, z, t, onlyAir) => {
      if (x < x0 || x > x1 || z < z0 || z > z1) return;
      const fy0 = ylo(y > yTop ? yTop : (y < yBot ? yBot : y));
      const fy1 = yhi(y > yTop ? yTop : (y < yBot ? yBot : y));
      if (y > yTop || y < yBot) civStats.capHit++;
      if (y > civStats.rawTop) civStats.rawTop = y;
      if (fy1 >= H) civStats.topClip++;
      if (fy0 < 0) civStats.floorClip++;
      if (fy1 > civStats.worldTop) civStats.worldTop = fy1;
      const fx0 = lo(x, sx), fx1 = hi(x, sx);
      const fz0 = lo(z, sz), fz1 = hi(z, sz);
      for (let wy = fy0; wy <= fy1; wy++) {
        for (let wz = fz0; wz <= fz1; wz++) {
          for (let wx = fx0; wx <= fx1; wx++) write(wx, wy, wz, t, onlyAir);
        }
      }
    },
    capY: (y) => {
      if (y > civStats.rawTop) civStats.rawTop = y;
      if (y > yTop || y < yBot) civStats.capHit++;
      return y > yTop ? yTop : (y < yBot ? yBot : y);
    },
    x0, x1, z0, z1,
    /* 作者可见的上下界必须是「与拟合结果无关」的固定设计预算：否则原语用 k.topY 当高度上限时，
     *  拟合下移会让设计空间的上限变高 → 结构在正式通道里比探测通道长得更高（自激循环），
     *  探测与正式生成不一致，顶端又会被压平。固定成 designTopY(s) 后两条通道完全一致。 */
    topY: Math.floor(designTopY(s, scale)),
    botY: Math.ceil(designBotY(s, scale)),
    rnd: mulberry32(s.sd | 0),
  };
}
const inside = (k: Kit, x: number, z: number): boolean => x >= k.x0 && x <= k.x1 && z >= k.z0 && z <= k.z1;

/** 设计空间里「按 1:1 纵向放大」时映射到世界顶预算 CIV_TOP_Y 的那个 y。
 *  作者可以把 k.topY 当循环上界：写到它为止都不会被世界顶裁掉。 */
function designTopY(s: StructureCenter, scale = CIV_GEOMETRY_SCALE): number {
  return s.h + (CIV_FIT_Y - s.h) / scale;
}
/** 设计空间里映射到世界底 CIV_BOTTOM_Y 的那个 y。 */
function designBotY(s: StructureCenter, scale = CIV_GEOMETRY_SCALE): number {
  return s.h + (CIV_BOTTOM_Y - s.h) / scale;
}

/** 竖直跨度探测用的「无裁剪」kit：不做区块裁剪、不写方块、不压顶，只记录设计空间 y 的极值。
 *  这样得到的是结构真实的设计高度，与区块/顺序无关（同一站点所有区块得到同一个位移）。 */
const PROBE_REACH = 460;
function probeExtentY(s: StructureCenter, run: (k: Kit, s: StructureCenter) => void): { top: number; bottom: number } {
  let top = -Infinity, bottom = Infinity;
  const k: Kit = {
    set: (_x, y) => { if (y > top) top = y; if (y < bottom) bottom = y; },
    capY: (y) => y,
    x0: s.x - PROBE_REACH, x1: s.x + PROBE_REACH,
    z0: s.z - PROBE_REACH, z1: s.z + PROBE_REACH,
    topY: designTopY(s), botY: designBotY(s),
    rnd: mulberry32(s.sd | 0),
  };
  run(k, s);
  return { top, bottom };
}

/** 每座巨构只测一次竖直跨度，再解出「纵向压缩 kY + 底边落点」，保证整座建筑落在预算内。 */
const FIT_CACHE = new Map<string, { kY: number; mappedBot: number; botWorld: number; topWorld: number }>();
function structureFit(s: StructureCenter, kind: string, run: (k: Kit, s: StructureCenter) => void) {
  const key = kind + '|' + s.x + ',' + s.z + ',' + s.h + ',' + s.sd;
  let fit = FIT_CACHE.get(key);
  if (!fit) {
    const ext = probeExtentY(s, run);
    let kY = 1, mappedBot = 0, botWorld = 0, topWorld = 0;
    if (Number.isFinite(ext.top) && Number.isFinite(ext.bottom)) {
      botWorld = s.h + (ext.bottom - s.h) * CIV_GEOMETRY_SCALE;
      topWorld = s.h + (ext.top - s.h) * CIV_GEOMETRY_SCALE;
      // 底边最低只允许下沉到地表以上 8 格（原本已埋在地里的结构维持原位，不额外抬高）
      const minBot = Math.max(CIV_BOTTOM_Y, Math.min(botWorld, s.h + 8));
      const span0 = Math.max(1, topWorld - botWorld);
      const avail = Math.max(1, CIV_FIT_Y - minBot);
      if (span0 > avail) kY = avail / span0;
      const span = span0 * kY;
      mappedBot = Math.min(botWorld, CIV_FIT_Y - span);
    }
    fit = { kY, mappedBot, botWorld, topWorld };
    if (FIT_CACHE.size > 50000) FIT_CACHE.clear();
    FIT_CACHE.set(key, fit);
  }
  return fit;
}

function stampFitted(
  data: Uint16Array, cx: number, cz: number, s: StructureCenter,
  kind: string, run: (k: Kit, s: StructureCenter) => void,
): void {
  const fit = structureFit(s, kind, run);
  civStats.kY = fit.kY;
  civStats.shift = Math.round(fit.botWorld - fit.mappedBot);
  civStats.mappedBot = fit.mappedBot;
  civStats.botWorld = fit.botWorld;
  civStats.topWorld = fit.topWorld;
  run(kitOf(data, cx, cz, s, CIV_GEOMETRY_SCALE, fit.kY, fit.mappedBot, fit.botWorld), s);
}

/** 文明巨构只落在低地/海面之上：避免嵌进高山或浮空大陆，保证“云层之上”的观感。
 *  同时在出生点 760 格内留空：不让 8 类巨构挤在默认 RD=48 的加载圈里，
 *  既保留出生地稳定 2K@90 的基线，也让玩家起飞后才有“进入另一个世界”的冲击。 */
let sepDepth = 0;
const CENTER_CACHE = new Map<string, StructureCenter | null>();
function cachedCenter(kind: string, rx: number, rz: number, make: () => StructureCenter | null): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  // 只在顶层查询时缓存；互斥扫描里的嵌套查询不缓存，否则会把“未裁决”的站点写死。
  if (sepDepth > 0) return make();
  const key = worldSeed() + ':' + kind + ':' + rx + ':' + rz;
  if (CENTER_CACHE.has(key)) return CENTER_CACHE.get(key)!;
  const v = make();
  // 无限探索时避免中心缓存无界增长；清空只会触发局部重算，不改变确定性。
  if (CENTER_CACHE.size >= 200000) CENTER_CACHE.clear();
  CENTER_CACHE.set(key, v);
  return v;
}
function cellPriority(cell: number, x: number, z: number, kind: number): number {
  const cx = Math.floor(x / cell) + 4096, cz = Math.floor(z / cell) + 4096;
  return cz * 100000 + cx * 10 + kind;
}
/** 跨文明互斥：每个文明站点先看周围 CIV_MIN_SEP 格内有没有更高优先级的候选；
 *  高优先级先占位，低优先级退让。这样同一片空域只会立起一座巨构，
 *  不会出现两座文明互相穿模、截图里“旁边是谁”的干扰。 */
function civSpot(x: number, z: number, sd: number, self: string, maxH = 96): StructureCenter | null {
  if (Math.hypot(x - 8.5, z - 8.5) < CIV_SPAWN_CLEAR) return null;
  const h = heightAt(x, z);
  if (h > maxH) return null;
  const basic: StructureCenter = { x, z, h, sd };
  if (sepDepth > 0) return basic;
  const selfDesc = CIV_STRUCTURES.find((d) => d.name === self);
  if (!selfDesc) return basic;
  // 也要避开既有 28 类奇观：否则会出现截图里的灰色巨墙 / 米色角状物把主体挡住。
  const civNames = new Set(CIV_STRUCTURES.map((d) => d.name));
  const tallNames = new Set(['elevator', 'airship', 'orbital']);
  for (const d of STRUCTURES) {
    if (civNames.has(d.name)) continue;
    if (d.ext < 160 && !tallNames.has(d.name)) continue; // 小遗迹可共存；高塔/大平台会切断巨构剪影，必须避让
    const lim = tallNames.has(d.name) ? 180 : 80; // 只避开“中心压在巨构里”，块级遮挡交给 civAirspaceAt 净空
    const rad = Math.ceil(lim / d.cell) + 1;
    const mx = Math.floor(x / d.cell), mz = Math.floor(z / d.cell);
    for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
      const c = d.center(mx + dx, mz + dz);
      if (!c) continue;
      if (Math.hypot(c.x - x, c.z - z) < lim) return null;
    }
  }
  const selfKey = cellPriority(selfDesc.cell, x, z, CIV_STRUCTURES.indexOf(selfDesc));
  sepDepth++;
  try {
    for (const d of CIV_STRUCTURES) {
      const rad = Math.ceil(CIV_MIN_SEP / d.cell) + 1;
      const mx = Math.floor(x / d.cell), mz = Math.floor(z / d.cell);
      for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
        const c = d.center(mx + dx, mz + dz);
        if (!c) continue;
        if (d.name === self && c.x === x && c.z === z) continue;
        if (Math.hypot(c.x - x, c.z - z) >= CIV_MIN_SEP) continue;
        const otherKey = cellPriority(d.cell, c.x, c.z, CIV_STRUCTURES.indexOf(d));
        if (otherKey < selfKey) return null;
      }
    }
  } finally {
    sepDepth--;
  }
  return basic;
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
  const dy0 = Math.max(-rr, k.botY - cy), dy1 = Math.min(rr, k.topY - cy);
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
  const dy0 = Math.max(-R - tube, k.botY - cy), dy1 = Math.min(R + tube, k.topY - cy);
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
/** 竖直齿轮（轴 = Z）。 */
function gear(k: Kit, cx: number, cy: number, cz: number, R: number, teeth: number, t: number, band: number): void {
  const dx0 = Math.max(-R - teeth, k.x0 - cx), dx1 = Math.min(R + teeth, k.x1 - cx);
  const dy0 = Math.max(-R - teeth, k.botY - cy), dy1 = Math.min(R + teeth, k.topY - cy);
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
  for (let y = Math.max(k.botY, y1); y <= k.capY(y0); y++) {
    const on = (y - y1) % 6;
    const dx = on < 3 ? 1 : -1;
    k.set(x, y, z, on === 0 ? glow : t, false);
    k.set(x + dx, y, z, on === 0 ? glow : t, false);
  }
}

/* ============================ 精细化原语 ============================ */

/** 3D 直线（含可选节律灯）。 */
function line3(k: Kit, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, t: number, band = 0, every = 0): void {
  if (Math.round(Math.max(x0, x1)) < k.x0 || Math.round(Math.min(x0, x1)) > k.x1
    || Math.round(Math.max(z0, z1)) < k.z0 || Math.round(Math.min(z0, z1)) > k.z1) return;
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
  for (let i = 0; i <= steps; i++) {
    const f = steps === 0 ? 0 : i / steps;
    const px = Math.round(x0 + (x1 - x0) * f);
    const pz = Math.round(z0 + (z1 - z0) * f);
    if (!inside(k, px, pz)) continue;
    k.set(px, k.capY(Math.round(y0 + (y1 - y0) * f)), pz, every > 0 && i % every === 0 ? band : t, false);
  }
}
/** 有垂度的缆索。 */
function cable(k: Kit, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, sag: number, t: number, glow: number): void {
  if (Math.round(Math.max(x0, x1)) < k.x0 || Math.round(Math.min(x0, x1)) > k.x1
    || Math.round(Math.max(z0, z1)) < k.z0 || Math.round(Math.min(z0, z1)) > k.z1) return;
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0));
  for (let i = 0; i <= steps; i++) {
    const f = steps === 0 ? 0 : i / steps;
    const px = Math.round(x0 + (x1 - x0) * f);
    const pz = Math.round(z0 + (z1 - z0) * f);
    if (!inside(k, px, pz)) continue;
    const py = Math.round(y0 + (y1 - y0) * f - Math.sin(f * Math.PI) * sag);
    k.set(px, k.capY(py), pz, i % 6 === 0 ? glow : t, false);
  }
}
/** 实心球（关节、铆钉、配重）。 */
function sphereSolid(k: Kit, cx: number, cy: number, cz: number, r: number, t: number, band = 0): void {
  const dx0 = Math.max(-r, k.x0 - cx), dx1 = Math.min(r, k.x1 - cx);
  const dz0 = Math.max(-r, k.z0 - cz), dz1 = Math.min(r, k.z1 - cz);
  for (let dx = dx0; dx <= dx1; dx++) for (let dz = dz0; dz <= dz1; dz++) {
    const d2 = dx * dx + dz * dz; if (d2 > r * r) continue;
    const hh = Math.sqrt(Math.max(0, r * r - d2));
    for (let dy = -Math.floor(hh); dy <= Math.floor(hh); dy++) {
      const q = Math.sqrt(d2 + dy * dy);
      if (q > r) continue;
      k.set(cx + dx, k.capY(cy + dy), cz + dz, band && q > r - 1.2 ? band : t, false);
    }
  }
}
/** 胶囊体：沿 A→B 以半径 r 连成实体（手臂/腿/管道）。 */
function capsule(k: Kit, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number, t: number, band = 0): void {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
  for (let i = 0; i <= steps; i += Math.max(1, Math.round(r * 0.7))) {
    const f = steps === 0 ? 0 : i / steps;
    sphereSolid(k, Math.round(x0 + (x1 - x0) * f), Math.round(y0 + (y1 - y0) * f), Math.round(z0 + (z1 - z0) * f), r, t, band);
  }
}
/** 布幔/裙摆：上小下大的锥壳，带竖向褶皱。 */
function robe(k: Kit, cx: number, y0: number, cz: number, rTop: number, rBot: number, h: number, t: number, fold: number, trim: number, open = 0): void {
  for (let dy = 0; dy <= h; dy++) {
    const f = dy / h;
    const rr = rTop + (rBot - rTop) * f;
    const y = k.capY(y0 + dy);
    const n = Math.max(18, Math.round(rr * 3));
    for (let a = 0; a < n; a++) {
      const ang = a / n * Math.PI * 2;
      const rib = Math.sin(ang * 14) > 0.65 || Math.cos(ang * 9) > 0.75;
      const px = cx + Math.round(Math.cos(ang) * rr), pz = cz + Math.round(Math.sin(ang) * rr);
      if (!inside(k, px, pz)) continue;
      // 正面开衩：露出双腿，避免整座像变成一条金裙
      if (open > 0 && f > 0.35 && Math.sin(ang) > 0.78 && Math.abs(Math.cos(ang)) < 0.6) continue;
      k.set(px, y, pz, rib ? fold : (dy === h || dy === 0 ? trim : t), false);
    }
  }
}
/** 云海团块：多层不规则云盘 + 边缘垂云，带大量镂空。 */
function cloudBank(k: Kit, cx: number, cz: number, y: number, r: number, seed: number, layers = 3, holes = 0.38): void {
  for (let L = 0; L < layers; L++) {
    const rr = r * (1 - L * 0.16) * (0.86 + hash2(seed + L, 7, 11) * 0.26);
    const yy = y + L * 4;
    const dx0 = Math.max(-Math.ceil(rr), k.x0 - cx), dx1 = Math.min(Math.ceil(rr), k.x1 - cx);
    const dz0 = Math.max(-Math.ceil(rr), k.z0 - cz), dz1 = Math.min(Math.ceil(rr), k.z1 - cz);
    for (let dx = dx0; dx <= dx1; dx++) for (let dz = dz0; dz <= dz1; dz++) {
      const d = Math.hypot(dx, dz);
      if (d > rr) continue;
      if (hash2(cx + dx + L * 13, cz + dz - L * 7, seed) < holes) continue;
      const edge = d > rr - 2.2;
      k.set(cx + dx, k.capY(yy + (hash2(dx, dz, seed + 5) > 0.8 ? 1 : 0)), cz + dz,
        edge ? (L % 2 ? GLASS : ICE) : (L === 0 && hash2(dx, dz, seed + 9) > 0.92 ? QUARTZ : WOOL_WHITE), false);
    }
    // 边缘垂云
    for (let i = 0; i < Math.max(10, Math.round(rr / 7)); i++) {
      const a = hash2(seed + i, L, 3) * Math.PI * 2;
      const px = cx + Math.round(Math.cos(a) * rr), pz = cz + Math.round(Math.sin(a) * rr);
      const len = 4 + (hash2(i, seed, L) * 18 | 0);
      for (let d = 1; d <= len; d++) k.set(px, k.capY(yy - d), pz, d === len ? GLOWSTONE : WOOL_WHITE, false);
    }
  }
}
/** 收分尖塔。 */
function spire(k: Kit, cx: number, cz: number, y0: number, h: number, r: number, t: number, edge: number): void {
  for (let dy = 0; dy <= h; dy++) {
    const rr = Math.max(1, r * (1 - dy / h));
    disc(k, cx, cz, k.capY(y0 + dy), rr, t, edge, 0, 0);
  }
}
/** 厚甲板环：顶面 + 底肋 + 外缘桁架，不是一张薄纸。 */
function ringDeck(k: Kit, cx: number, cz: number, y: number, r0: number, r1: number, t: number, edge: number, ribs: number, depth: number): void {
  annulus(k, cx, cz, y, r0, r1, t, edge, 0, 0);
  annulus(k, cx, cz, y - 1, r0 + 1, r1 - 1, edge, t, 0, 0);
  for (let i = 0; i < ribs; i++) {
    const a = i / ribs * Math.PI * 2;
    const x0 = cx + Math.round(Math.cos(a) * r0), z0 = cz + Math.round(Math.sin(a) * r0);
    const x1 = cx + Math.round(Math.cos(a) * r1), z1 = cz + Math.round(Math.sin(a) * r1);
    line3(k, x0, y - 1, z0, x1, y - 1, z1, edge, GLOWSTONE, 7);
    line3(k, x0, y - depth, z0, x1, y - 1, z1, edge);
  }
}

/** 实心环形步道（可站立/可走）：甲板面 + 内外缘护栏立柱 + 顶部扶手环。 */
function walkDeck(k: Kit, cx: number, cz: number, y: number, r0: number, r1: number, floorT: number, railT: number): void {
  annulus(k, cx, cz, y, r0, r1, floorT, railT, 0, 0);
  const posts = Math.max(16, Math.round(r1 * 1.6));
  for (let i = 0; i < posts; i++) {
    const a = i / posts * Math.PI * 2;
    for (const rr of [r1, r0]) {
      const px = cx + Math.round(Math.cos(a) * rr), pz = cz + Math.round(Math.sin(a) * rr);
      k.set(px, k.capY(y + 1), pz, railT, false);
      k.set(px, k.capY(y + 2), pz, railT, false);
    }
  }
  annulus(k, cx, cz, y + 2, r0, r1, railT, railT, 0, 0);
}

/** 实体直连步道（2w+1 宽），两侧灯柱；A→B 可走可进。 */
function walkway(k: Kit, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, w: number, floorT: number, railT: number, glow: number): void {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0), Math.abs(y1 - y0), 1);
  const nx = -(z1 - z0) / steps, nz = (x1 - x0) / steps;
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const px = Math.round(x0 + (x1 - x0) * f), pz = Math.round(z0 + (z1 - z0) * f);
    const py = Math.round(y0 + (y1 - y0) * f);
    for (let o = -w; o <= w; o++) {
      k.set(px + Math.round(nx * o), k.capY(py), pz + Math.round(nz * o), floorT, false);
    }
    if (i % 6 === 0) {
      k.set(px + Math.round(nx * (w + 1)), k.capY(py + 1), pz + Math.round(nz * (w + 1)), glow, false);
      k.set(px - Math.round(nx * (w + 1)), k.capY(py + 1), pz - Math.round(nz * (w + 1)), glow, false);
    }
  }
}

/** 单侧羽翼：肩点展开的羽状翼。mode: 1 上挑 / 0 平展 / -1 下掠；side: -1/1 镜像。 */
function wingFan(k: Kit, bx: number, by: number, bz: number, side: number, mode: number, span: number, layer: number, t: number, edge: number, glow: number): void {
  const feathers = 11;
  for (let f = 0; f < feathers; f++) {
    const tt = f / (feathers - 1);
    const ang = mode > 0 ? 0.18 + tt * 0.82 : mode < 0 ? Math.PI - 0.18 - tt * 0.82 : 0.4 + tt * 0.5;
    const len = Math.round(span * (0.55 + 0.45 * Math.sin(tt * Math.PI)));
    for (let d = 0; d <= len; d++) {
      const px = bx + side * Math.round(Math.cos(ang) * d);
      const py = by + Math.round(Math.sin(ang) * d * (mode === 0 ? 0.8 : 1));
      const pz = bz - layer * 5 - Math.round(d * 0.12);
      if (!inside(k, px, pz)) continue;
      k.set(px, k.capY(py), pz, d === len || d % 7 === 0 ? edge : t, false);
      if (d % 3 === 0) k.set(px, k.capY(py + 1), pz, glow, false);
    }
  }
}

/** 可见航线：发光缆索 + 航标浮球，可被跟随。 */
function routeLine(k: Kit, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, t: number, buoy: number): void {
  cable(k, x0, y0, z0, x1, y1, z1, 2, t, buoy);
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0), 1);
  for (let i = 0; i <= steps; i += 8) {
    const f = i / steps;
    const px = Math.round(x0 + (x1 - x0) * f), pz = Math.round(z0 + (z1 - z0) * f);
    const py = Math.round(y0 + (y1 - y0) * f);
    sphereSolid(k, px, py, pz, 2, buoy, t);
  }
}

/* ============================ 人类巨像（重写） ============================ */

/** 巨像：脚/膝/髋/袍/胸/肩/臂/手/颈/头/冠，四翼与光环；正面朝 +z。 */
function colossusStatue(k: Kit, cx: number, cz: number, y0: number, h: number, t: number, trim: number, glow: number): void {
  const footY = y0 + 2;
  const hipY = y0 + Math.round(h * 0.42);
  const shoulderY = y0 + Math.round(h * 0.68);
  const headY = y0 + Math.round(h * 0.78);
  const legX = Math.round(h * 0.10);
  // 脚 + 脚趾
  for (const sx of [-1, 1]) {
    const fx = cx + sx * legX;
    for (let dx = -6; dx <= 6; dx++) for (let dz = -9; dz <= 5; dz++) {
      const edge = Math.abs(dx) === 6 || dz === -9 || dz === 5;
      k.set(fx + dx, k.capY(footY + (edge ? 0 : 1)), cz + dz, edge ? trim : t, false);
    }
    for (let i = -2; i <= 2; i++) k.set(fx + i * 2, k.capY(footY), cz + 6, trim, false);
    // 腿（膝部有球关节）
    capsule(k, fx, footY + 2, cz, cx + sx * Math.round(h * 0.075), hipY, cz, 7, t, 0);
    sphereSolid(k, cx + sx * Math.round(h * 0.075), hipY - Math.round(h * 0.02), cz, 8, trim);
  }
  // 袍摆（覆盖双腿，前开衩露出脚）
  robe(k, cx, hipY - Math.round(h * 0.10), cz, Math.round(h * 0.10), Math.round(h * 0.15), Math.round(h * 0.22), t, trim, glow, 1);
  // 腰带
  for (let dx = -Math.round(h * 0.12); dx <= Math.round(h * 0.12); dx++) for (let dz = -Math.round(h * 0.07); dz <= Math.round(h * 0.07); dz++) {
    if (Math.abs(dx) < Math.round(h * 0.08) && Math.abs(dz) < Math.round(h * 0.04)) continue;
    k.set(cx + dx, k.capY(hipY + 4), cz + dz, trim, false);
  }
  // 胸甲：锥台壳 + 胸口中线
  const waist = Math.round(h * 0.12), chest = Math.round(h * 0.16);
  for (let dy = 0; dy <= shoulderY - hipY; dy++) {
    const f = dy / Math.max(1, shoulderY - hipY);
    const w = Math.round(waist + (chest - waist) * f);
    const dpt = Math.round(w * 0.52);
    for (let dx = -w; dx <= w; dx++) for (let dz = -dpt; dz <= dpt; dz++) {
      const shell = Math.abs(dx) >= w - 1 || Math.abs(dz) >= dpt - 1 || (dx === 0 && dz > 0);
      if (!shell) continue;
      k.set(cx + dx, k.capY(hipY + 6 + dy), cz + dz,
        dy % 9 === 0 ? trim : (dx === 0 && dz > 0 ? glow : t), false);
    }
  }
  // 肩甲 + 臂
  for (const sx of [-1, 1]) {
    const sx0 = cx + sx * (chest - 3);
    sphereSolid(k, sx0, shoulderY, cz, 9, trim);
    const elbowX = sx0 + sx * Math.round(h * 0.12), elbowY = shoulderY - Math.round(h * 0.10);
    const handX = sx0 + sx * Math.round(h * 0.16), handY = shoulderY - Math.round(h * 0.24);
    capsule(k, sx0, shoulderY, cz, elbowX, elbowY, cz + 4, 6, t, 0);
    capsule(k, elbowX, elbowY, cz + 4, handX, handY, cz + 8, 5, t, 0);
    sphereSolid(k, elbowX, elbowY, cz + 4, 5, trim);
    // 手掌 + 五指
    for (let dx = -4; dx <= 4; dx++) for (let dz = -3; dz <= 3; dz++) k.set(handX + dx, k.capY(handY), cz + 8 + dz, trim, false);
    for (let i = -2; i <= 2; i++) for (let d = 1; d <= 4; d++) k.set(handX + i, k.capY(handY - d), cz + 10, trim, false);
    // 权杖（右手）+ 下垂左手
    if (sx === 1) {
      line3(k, handX, handY - 6, cz + 9, handX, y0 + Math.round(h * 1.0), cz + 9, GOLD_BLOCK, GLOWSTONE, 9);
      for (let dy = 0; dy <= 18; dy++) disc(k, handX, cz + 9, k.capY(y0 + Math.round(h * 1.0) + dy), Math.max(1, 7 - dy / 3), dy === 18 ? GLOWSTONE : GOLD_BLOCK, GOLD_BLOCK, 0, 0);
    }
  }
  // 颈 + 头（壳 + 面孔）
  const neckY = shoulderY + Math.round(h * 0.06);
  for (let dx = -5; dx <= 5; dx++) for (let dz = -5; dz <= 5; dz++) {
    if (Math.hypot(dx, dz) > 5) continue;
    for (let dy = 0; dy < Math.max(2, headY - shoulderY - 6); dy++) k.set(cx + dx, k.capY(shoulderY + dy), cz + dz, dy % 6 === 0 ? trim : t, false);
  }
  const hr = Math.max(6, Math.round(h * 0.055));
  for (let dx = -hr; dx <= hr; dx++) for (let dz = -hr; dz <= hr; dz++) {
    const d2 = dx * dx + dz * dz; if (d2 > hr * hr) continue;
    const hh = Math.round(Math.sqrt(Math.max(0, hr * hr - d2)));
    for (let dy = -hh; dy <= hh; dy++) {
      const q = Math.sqrt(d2 + dy * dy);
      if (q > hr - 1.2) k.set(cx + dx, k.capY(headY + dy), cz + dz, dy > 0 && dz > 0 ? trim : t, false);
      else if (q < 2 && dz > 0) k.set(cx + dx, k.capY(headY + dy), cz + dz, glow, false);
    }
  }
  // 面部：发光双眼 + 鼻梁 + 唇线
  for (const sx of [-1, 1]) {
    for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 2; dy++) k.set(cx + sx * (hr - 3) + dx, k.capY(headY + 3 + dy), cz + hr, glow, false);
  }
  for (let dy = -3; dy <= 2; dy++) k.set(cx, k.capY(headY + dy), cz + hr, trim, false);
  for (let dx = -3; dx <= 3; dx++) k.set(cx + dx, k.capY(headY - 4), cz + hr - 1, trim, false);
  // 冠：7 根尖刺
  for (let i = -3; i <= 3; i++) {
    const hh = 8 + (3 - Math.abs(i)) * 4;
    for (let dy = 1; dy <= hh; dy++) k.set(cx + i * 2, k.capY(headY + hr + dy), cz - 2, dy === hh ? GLOWSTONE : trim, false);
  }
  // 四翼：两对大型羽翼，从肩胛骨向后上方展开（正面看是两侧的巨大剪影）
  for (const [sx, scale, lift, zoff] of [[-1, 1, 1, -8], [1, 1, 1, -8], [-1, 0.62, 0.55, -3], [1, 0.62, 0.55, -3]] as const) {
    const bx = cx + sx * Math.round(h * 0.11), by = shoulderY + Math.round(h * 0.02), bz = cz + zoff;
    sphereSolid(k, bx, by, bz, 6, trim);
    const feathers = 9;
    for (let f = 0; f < feathers; f++) {
      const fAng = (0.02 + f / (feathers - 1) * 0.66) * Math.PI; // 从外平举到上方，形成两片上扬的翼
      const len = Math.round(h * (0.30 + 0.17 * Math.sin(f / (feathers - 1) * Math.PI)) * scale);
      for (let d = 0; d <= len; d++) {
        const px = bx + Math.round(sx * Math.cos(fAng) * d);
        const py = by + Math.round(Math.sin(fAng) * d * lift + Math.sin(d / len * Math.PI) * 6);
        const pz = bz - Math.round(d * 0.16);
        if (!inside(k, px, pz)) continue;
        for (let w = -1; w <= 1; w++) {
          k.set(px, k.capY(py + w), pz, (w === 0 && (d % 7 === 0 || d === len)) ? trim : (d === len ? trim : t), false);
        }
      }
      // 羽轴
      line3(k, bx, by, bz, bx + Math.round(sx * Math.cos(fAng) * len), by + Math.round(Math.sin(fAng) * len * lift), bz - Math.round(len * 0.16), trim, GLOWSTONE, 9);
    }
    // 翼膜：几根弧形张力索
    for (let f = 1; f < 5; f++) {
      const a = (-0.18 + f / 4 * 0.98) * Math.PI;
      const len = Math.round(h * 0.34 * scale);
      cable(k, bx, by, bz, bx + Math.round(sx * Math.cos(a) * len), by + Math.round(Math.sin(a) * len * lift), bz - Math.round(len * 0.16), 4, GLASS, trim);
    }
  }
  // 光环（竖直圆环，位于头后）+ 12 道光芒
  torusXY(k, cx, headY + 4, cz - hr - 2, Math.round(h * 0.16), 2.2, GOLD_BLOCK, GLOWSTONE);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const rr = h * 0.16 + 2;
    for (let d = 0; d < 8; d++) k.set(cx + Math.round(Math.cos(a) * (rr + d)), k.capY(headY + 4 + Math.round(Math.sin(a) * (rr + d))), cz - hr - 2 - 1, d === 7 ? GLOWSTONE : GOLD_BLOCK, false);
  }
  // 脚下平台与朝圣者
  disc(k, cx, cz, y0 - 1, Math.round(h * 0.2), trim, glow);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const px = cx + Math.round(Math.cos(a) * h * 0.19), pz = cz + Math.round(Math.sin(a) * h * 0.19);
    for (let dy = 0; dy <= 5; dy++) k.set(px, k.capY(y0 + dy), pz, dy === 5 ? glow : trim, false);
    k.set(px, k.capY(y0 + 6), pz, GLOWSTONE, false);
  }
}

/** 扁平蘑菇伞盖：宽檐、浅穹顶、厚边缘与菌褶，不是半球。 */
function mushroomCap(k: Kit, cx: number, cz: number, y: number, R: number, t: number, edge: number, glow: number, seed: number): void {
  const dx0 = Math.max(-R, k.x0 - cx), dx1 = Math.min(R, k.x1 - cx);
  const dz0 = Math.max(-R, k.z0 - cz), dz1 = Math.min(R, k.z1 - cz);
  for (let dx = dx0; dx <= dx1; dx++) for (let dz = dz0; dz <= dz1; dz++) {
    const d = Math.hypot(dx, dz);
    if (d > R) continue;
    const lift = Math.round(Math.sqrt(Math.max(0, R * R - d * d)) * 0.42);
    const top = y + lift;
    const rim = d > R - 3;
    k.set(cx + dx, k.capY(top), cz + dz, rim ? edge : (lift % 7 === 0 && d > 8 ? glow : t), false);
    // 厚檐：边缘向下 3 层
    if (rim) for (let dy = 1; dy <= 3; dy++) k.set(cx + dx, k.capY(top - dy), cz + dz, dy === 3 ? glow : edge, false);
    // 底面孔隙：只留外圈与放射菌褶
    if (d > R * 0.28 && d < R - 4) {
      const aa = Math.atan2(dz, dx);
      if (Math.floor((aa + Math.PI) / (Math.PI * 2) * 48) % 4 === 0 || d > R - 10) {
        k.set(cx + dx, k.capY(y + 1 - (Math.round(d) % 3)), cz + dz, d > R - 10 ? edge : glow, false);
      }
    }
  }
  // 盖面稀疏疣点
  for (let i = 0; i < 22; i++) {
    const a = hash2(i, seed, 6) * Math.PI * 2, rr = 6 + hash2(i, seed, 7) * (R - 8);
    const lift = Math.round(Math.sqrt(Math.max(0, R * R - rr * rr)) * 0.42);
    for (let dy = 1; dy <= 2; dy++) k.set(cx + Math.round(Math.cos(a) * rr), k.capY(y + lift + dy), cz + Math.round(Math.sin(a) * rr), dy === 2 ? glow : QUARTZ, false);
  }
}

/** 六棱晶柱：竖向棱面 + 透明柱体 + 紫晶尖端，不做横向条纹。 */
function crystalColumn(k: Kit, cx: number, cz: number, y0: number, h: number, r0: number, r1: number, t: number, edge: number, glow: number, leanX = 0, leanZ = 0): void {
  for (let dy = 0; dy <= h; dy++) {
    const f = dy / h;
    const rr = r0 + (r1 - r0) * f;
    const ox = Math.round(leanX * f), oz = Math.round(leanZ * f);
    const y = k.capY(y0 + dy);
    const n = Math.max(10, Math.round(rr * 4));
    for (let a = 0; a < n; a++) {
      const ang = a / n * Math.PI * 2;
      const px = cx + ox + Math.round(Math.cos(ang) * rr), pz = cz + oz + Math.round(Math.sin(ang) * rr);
      if (!inside(k, px, pz)) continue;
      // 六个棱角更亮，其余是半透明晶面
      const facet = Math.round((ang + Math.PI) / (Math.PI * 2) * 6) % 6 === 0;
      k.set(px, y, pz, facet ? edge : (dy % 18 === 0 ? glow : t), false);
    }
    // 柱心光带
    if (dy % 6 === 0) for (let d = 1; d < Math.round(rr); d += 2) k.set(cx + ox, y, cz + oz + d, glow, false);
  }
  // 晶簇尖端
  const tx = cx + leanX, tz = cz + leanZ;
  for (let dy = 0; dy <= Math.round(r1 * 2.2); dy++) {
    const rr = Math.max(0.6, r1 * (1 - dy / Math.round(r1 * 2.2)));
    disc(k, tx, tz, k.capY(y0 + h + dy), rr, dy === Math.round(r1 * 2.2) ? GLOWSTONE : edge, edge, 0, 0);
  }
}

/* ============================ 文明布局与 stamp ============================ */

/** 极光圣环：戴森环 + 太阳晶核。 */
function aurelianCenterRaw(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 211 + 71, rz * 211 + 72, worldSeed() ^ 0xa041);
  if (r > 0.20) return null;
  const x = rx * CIV_CELL + 150 + ((r * 6413) | 0) % 160;
  const z = rz * CIV_CELL + 150 + ((r * 5651) | 0) % 160;
  return civSpot(x, z, ((r * 1e9) | 0) ^ (x * 37 + z), 'aurelian');
}
export function stampAurelian(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  stampFitted(data, cx, cz, s, 'aurelian', buildAurelian);
}
function buildAurelian(k: Kit, s: StructureCenter): void {
  const R0 = k.rnd;
  const cy = 300 + ((R0() * 70) | 0);
  const RR = 118 + ((R0() * 28) | 0);
  // 主环 + 两枚正交环（戴森环尺度：半径 118–146）
  torusXZ(k, s.x, cy, s.z, RR, 4.4, IRON_BLOCK, QUARTZ);
  torusXY(k, s.x, cy, s.z, Math.round(RR * 0.72), 3.0, QUARTZ, GLOWSTONE);
  torusYZ(k, s.x, cy, s.z, Math.round(RR * 0.58), 2.6, IRON_BLOCK, GOLD_BLOCK);
  // 连续环上步道：环与 16 座城邦真连通，步道可站立可走
  walkDeck(k, s.x, s.z, cy + 1, RR - 7, RR + 7, QUARTZ, GOLD_BLOCK);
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
  // 环上 16 座城邦：基座 + 径向入口连廊 + 塔 + 穹顶 + 天线
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2 + 0.1;
    const px = s.x + Math.round(Math.cos(a) * RR), pz = s.z + Math.round(Math.sin(a) * RR);
    const nx = Math.round(Math.cos(a)), nz = Math.round(Math.sin(a));
    disc(k, px, pz, cy + 5, 13, QUARTZ, GOLD_BLOCK, 0x77 + i, 0);
    // 街道入口：环上步道径向连通到城邦平台，3 宽可走进去
    walkway(k, s.x + nx * (RR - 7), cy + 2, s.z + nz * (RR - 7), px, cy + 6, pz, 1, QUARTZ, GOLD_BLOCK, GLOWSTONE);
    cylinder(k, px, pz, cy + 6, cy + 44 + (i % 3) * 8, 5, 4, QUARTZ, GLOWSTONE, GLOWSTONE, 7);
    dome(k, px, pz, cy + 45 + (i % 3) * 8, 8, GLASS, GOLD_BLOCK);
    for (let dy = 1; dy <= 18; dy++) k.set(px, k.capY(cy + 54 + (i % 3) * 8 + dy), pz, dy % 5 === 0 ? GLOWSTONE : IRON_BLOCK, false);
  }
  // 32 片太阳帆（薄鳍）
  for (let i = 0; i < 32; i++) {
    const a = i / 32 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (RR + 6));
    const pz = s.z + Math.round(Math.sin(a) * (RR + 6));
    fin(k, px, pz, cy - 10, 30 + (i % 4) * 6, 24, Math.cos(a), Math.sin(a), GLASS, GOLD_BLOCK);
  }
  // 环外碎块：数量收敛，每块带垂挂短根，避免孤立漂浮
  for (let i = 0; i < 26; i++) {
    const a = R0() * Math.PI * 2, rr = RR + 18 + R0() * 40;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const py = cy - 20 + Math.round(R0() * 50);
    const n = 1 + (R0() * 3 | 0);
    for (let d = 0; d < n; d++) k.set(px + d, k.capY(py + (d & 1)), pz + (d >> 1), d === n - 1 ? GLOWSTONE : QUARTZ, false);
    for (let d = 1; d <= 6; d++) k.set(px, k.capY(py - d), pz, d === 6 ? GLOWSTONE : QUARTZ, false);
  }
  // —— 精细化：把“圆环”做成可读的戴森环基础设施 ——
  // 64 根辐条：晶核 → 主环，带节点灯
  for (let i = 0; i < 64; i++) {
    const a = i / 64 * Math.PI * 2;
    const x1 = s.x + Math.round(Math.cos(a) * (RR - 3)), z1 = s.z + Math.round(Math.sin(a) * (RR - 3));
    line3(k, s.x, cy, s.z, x1, cy, z1, IRON_BLOCK, GLOWSTONE, 7);
  }
  // 主环外缘：32 段散热鳍 + 16 座环上城邦的立体街区
  for (let i = 0; i < 32; i++) {
    const a = i / 32 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (RR + 8)), pz = s.z + Math.round(Math.sin(a) * (RR + 8));
    for (let dy = -14; dy <= 14; dy += 2) {
      for (let d = 0; d < 5; d++) k.set(px + Math.round(Math.cos(a) * d), k.capY(cy + dy), pz + Math.round(Math.sin(a) * d), dy === 0 ? GLOWSTONE : QUARTZ, false);
    }
  }
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2 + 0.1;
    const px = s.x + Math.round(Math.cos(a) * RR), pz = s.z + Math.round(Math.sin(a) * RR);
    const nx = Math.round(Math.cos(a)), nz = Math.round(Math.sin(a));
    // 立体街区：沿环切向展开 3 排小楼壳（带楼板与屋顶，不是孤立立柱）
    for (let row = -1; row <= 1; row++) for (let col = -8; col <= 8; col += 3) {
      const bx = px + Math.round(Math.cos(a + Math.PI / 2) * col + nx * row * 4);
      const bz = pz + Math.round(Math.sin(a + Math.PI / 2) * col + nz * row * 4);
      const bh = 8 + ((i * 7 + col + 20) % 18);
      boxShell(k, bx, bz, cy + 6, cy + 6 + bh, 2, 2, QUARTZ, GOLD_BLOCK, GLOWSTONE, 6);
      disc(k, bx, bz, cy + 6, 2.4, QUARTZ, GOLD_BLOCK, 0, 0);
      k.set(bx, k.capY(cy + 7 + bh), bz, GLOWSTONE, false);
    }
    // 城邦穹顶 + 空港环
    dome(k, px, pz, cy + 50 + (i % 3) * 8, 10, GLASS, GOLD_BLOCK);
    torusXZ(k, px, cy + 52 + (i % 3) * 8, pz, 13, 1.4, GOLD_BLOCK, GLOWSTONE);
    // 环上步道：城邦之间的细桥
    const a2 = (i + 1) / 16 * Math.PI * 2 + 0.1;
    const qx = s.x + Math.round(Math.cos(a2) * RR), qz = s.z + Math.round(Math.sin(a2) * RR);
    cable(k, px, cy + 7, pz, qx, cy + 7, qz, 8, QUARTZ, GLOWSTONE);
  }
  // 32 片太阳帆：给薄鳍加金色边框与索具
  for (let i = 0; i < 32; i++) {
    const a = i / 32 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (RR + 6)), pz = s.z + Math.round(Math.sin(a) * (RR + 6));
    const ex = px + Math.round(Math.cos(a) * 24), ez = pz + Math.round(Math.sin(a) * 24);
    line3(k, px, cy + 24, pz, ex, cy + 30, ez, GOLD_BLOCK, GLOWSTONE, 6);
    line3(k, ex, cy + 30, ez, ex, cy - 18, ez, GOLD_BLOCK, GLOWSTONE, 6);
    line3(k, ex, cy - 18, ez, px, cy - 10, pz, GOLD_BLOCK, GLOWSTONE, 6);
  }
  // 太阳晶核：日冕尖刺 + 6 道能量束射向主环
  for (let i = 0; i < 48; i++) {
    const a = i / 48 * Math.PI * 2, el = (i % 5 - 2) * 0.22;
    const rr = 28 + (i % 3) * 4;
    for (let d = 0; d < 26; d++) {
      const px = s.x + Math.round(Math.cos(a) * Math.cos(el) * (rr + d));
      const pz = s.z + Math.round(Math.sin(a) * Math.cos(el) * (rr + d));
      const py = cy + Math.round(Math.sin(el) * (rr + d));
      k.set(px, k.capY(py), pz, d > 20 ? GLOWSTONE : (d % 4 === 0 ? GOLD_BLOCK : QUARTZ), false);
    }
  }
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    line3(k, s.x, cy, s.z, s.x + Math.round(Math.cos(a) * (RR - 6)), cy, s.z + Math.round(Math.sin(a) * (RR - 6)), GLOWSTONE, GOLD_BLOCK, 4);
  }
  // 12 座对接臂 + 停泊的帆船
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2 + 0.3;
    const px = s.x + Math.round(Math.cos(a) * (RR - 20)), pz = s.z + Math.round(Math.sin(a) * (RR - 20));
    const qx = s.x + Math.round(Math.cos(a) * (RR + 18)), qz = s.z + Math.round(Math.sin(a) * (RR + 18));
    line3(k, px, cy, pz, qx, cy, qz, IRON_BLOCK, GLOWSTONE, 5);
    for (let d = 0; d < 10; d++) k.set(qx, k.capY(cy + 2 - d), qz, d === 9 ? GLOWSTONE : QUARTZ, false);
    for (let d = 0; d < 7; d++) k.set(qx + d, k.capY(cy), qz, d === 6 ? GOLD_BLOCK : QUARTZ, false);
  }
  // 木星云海：环与晶核不落在地面上，而是从云层里长出来
  cloudBank(k, s.x, s.z, cy - RR - 55, RR + 78, 0xc10, 4, 0.36);
  cloudBank(k, s.x, s.z, cy - RR - 85, RR + 52, 0xc11, 3, 0.42);
}

/** 虚空圣咏：倒悬黑曜大教堂。 */
function voidchoirCenterRaw(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 223 + 73, rz * 223 + 74, worldSeed() ^ 0xb052);
  if (r > 0.20) return null;
  const x = rx * CIV_CELL + 160 + ((r * 6521) | 0) % 140;
  const z = rz * CIV_CELL + 160 + ((r * 5743) | 0) % 140;
  return civSpot(x, z, ((r * 1e9) | 0) ^ (x * 41 + z), 'voidchoir');
}
export function stampVoidchoir(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  stampFitted(data, cx, cz, s, 'voidchoir', buildVoidchoir);
}
function buildVoidchoir(k: Kit, s: StructureCenter): void {
  const R0 = k.rnd;
  const y0 = 360 + ((R0() * 70) | 0);
  const R = 78 + ((R0() * 14) | 0);
  // 镂空云环（岩盘混合云）
  annulus(k, s.x, s.z, y0, R - 16, R, OBSIDIAN, AMETHYST_BLOCK, 0x91, 0.28);
  annulus(k, s.x, s.z, y0 + 1, R - 13, R - 3, WOOL_WHITE, GLASS, 0x92, 0.34);
  undersideCone(k, s.x, s.z, y0 - 2, R * 0.62, 26, OBSIDIAN, AMETHYST_BLOCK);
  // 中央倒悬大教堂（方壳）
  boxShell(k, s.x, s.z, y0 - 178, y0 - 8, 28, 24, OBSIDIAN, AMETHYST_BLOCK, GLOWSTONE, 12);
  // 教堂内地板：壳内可站立，不是空悬的墙框
  for (let dx = -27; dx <= 27; dx++) for (let dz = -23; dz <= 23; dz++) {
    k.set(s.x + dx, k.capY(y0 - 178), s.z + dz, AMETHYST_BLOCK, false);
  }
  // 十字耳堂：让俯影像一座教堂，而不是一根黑柱
  boxShell(k, s.x, s.z, y0 - 132, y0 - 88, 46, 16, OBSIDIAN, AMETHYST_BLOCK, GLOWSTONE, 10);
  for (const sx of [-1, 1]) {
    // 耳堂端墙的尖拱窗
    for (let dy = 0; dy <= 22; dy++) k.set(s.x + sx * 46, k.capY(y0 - 128 + dy), s.z, dy % 6 === 0 ? GLOWSTONE : AMETHYST_BLOCK, false);
    for (let dz = -10; dz <= 10; dz += 2) k.set(s.x + sx * 44, k.capY(y0 - 120), s.z + dz, AMETHYST_BLOCK, false);
  }
  // 正面五扇尖拱长窗（+z）
  for (let w = 0; w < 5; w++) {
    const wx = s.x - 20 + w * 10;
    for (let dy = 0; dy <= 44; dy++) {
      const half = Math.max(1, Math.round(3.2 * Math.sin((dy + 4) / 48 * Math.PI)));
      for (let dx = -half; dx <= half; dx++) {
        const edge = Math.abs(dx) === half;
        k.set(wx + dx, k.capY(y0 - 150 + dy), s.z + 25, edge ? AMETHYST_BLOCK : (dy % 8 === 0 ? GLOWSTONE : OBSIDIAN), false);
      }
    }
  }
  // 内部横向肋
  for (let y = y0 - 168; y < y0 - 10; y += 14) {
    for (let dx = -28; dx <= 28; dx++) for (let dz = -24; dz <= 24; dz++) {
      if (Math.abs(dx) === 28 || Math.abs(dz) === 24) k.set(s.x + dx, k.capY(y), s.z + dz, AMETHYST_BLOCK, false);
    }
  }
  // 九座倒悬尖塔
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (R - 18));
    const pz = s.z + Math.round(Math.sin(a) * (R - 18));
    const h = 90 + (i % 3) * 24;
    cylinder(k, px, pz, y0 - h, y0 - 6, 2.5, 6, OBSIDIAN, AMETHYST_BLOCK, GLOWSTONE, 9);
    sphereShell(k, px, y0 - h - 2, pz, 5, AMETHYST_BLOCK, GLOWSTONE, 2);
  }
  // 中央钟室 + 拱券框 + 垂链
  sphereShell(k, s.x, y0 - 196, s.z, 18, OBSIDIAN, AMETHYST_BLOCK, 6);
  torusXZ(k, s.x, y0 - 214, s.z, 20, 2, GLOWSTONE, AMETHYST_BLOCK);
  // 拱券钟室：四柱 + 两道正交拱环托住钟室，钟不是裸球飘着
  for (const [ax, az] of [[-18, -14], [18, -14], [-18, 14], [18, 14]]) {
    for (let y = y0 - 178; y <= y0 - 150; y++) k.set(s.x + ax, k.capY(y), s.z + az, AMETHYST_BLOCK, false);
  }
  torusXY(k, s.x, y0 - 176, s.z, 20, 1.6, AMETHYST_BLOCK, GLOWSTONE);
  torusYZ(k, s.x, y0 - 176, s.z, 20, 1.6, AMETHYST_BLOCK, GLOWSTONE);
  // 垂链：顶端锚到云环底面，纵向连续不中断
  for (const [dx, dz] of [[-18, -18], [18, -18], [-18, 18], [18, 18]]) {
    k.set(s.x + dx, k.capY(y0 - 3), s.z + dz, AMETHYST_BLOCK, false);
    chain(k, s.x + dx, s.z + dz, y0 - 4, y0 - 176, IRON_BLOCK, AMETHYST_BLOCK);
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
  // 悬浮黑曜碎块：收敛数量并带短根，避免孤立漂浮
  for (let i = 0; i < 20; i++) {
    const a = R0() * Math.PI * 2, rr = R + 10 + R0() * 44;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const py = y0 - 150 + Math.round(R0() * 130);
    for (let d = 0; d < 3; d++) k.set(px + d, k.capY(py), pz + ((d * 7) % 3), d === 2 ? AMETHYST_BLOCK : OBSIDIAN, false);
    for (let d = 1; d <= 5; d++) k.set(px, k.capY(py - d), pz, d === 5 ? AMETHYST_BLOCK : OBSIDIAN, false);
  }
  // —— 精细化：哥特结构 + 悬挂城市 ——
  // 四角倒悬钟塔：方形塔身 + 尖顶 + 钟
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const px = s.x + sx * 26, pz = s.z + sz * 22;
    for (let dy = 0; dy < 64; dy++) {
      const half = 6 - Math.round(dy / 24);
      for (let dx = -half; dx <= half; dx++) for (let dz = -half; dz <= half; dz++) {
        if (Math.abs(dx) !== half && Math.abs(dz) !== half) continue;
        k.set(px + dx, k.capY(y0 - 10 - dy), pz + dz,
          dy % 12 === 0 ? GLOWSTONE : (Math.abs(dx) === half && Math.abs(dz) === half ? AMETHYST_BLOCK : OBSIDIAN), false);
      }
    }
    // 尖顶
    for (let dy = 0; dy < 20; dy++) {
      const rr = Math.max(1, 6 * (1 - dy / 20));
      disc(k, px, pz, k.capY(y0 - 76 - dy), rr, dy % 6 === 0 ? GLOWSTONE : AMETHYST_BLOCK, OBSIDIAN, 0, 0);
    }
    sphereSolid(k, px, y0 - 82, pz, 4, AMETHYST_BLOCK, GLOWSTONE);
  }
  // 十二道飞扶壁：云环 → 教堂侧墙
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (R - 4)), pz = s.z + Math.round(Math.sin(a) * (R - 4));
    const tx = s.x + Math.round(Math.cos(a) * 28), tz = s.z + Math.round(Math.sin(a) * 24);
    cable(k, px, y0 + 2, pz, tx, y0 - 42, tz, 10, OBSIDIAN, AMETHYST_BLOCK);
    cable(k, px, y0 - 2, pz, tx, y0 - 96, tz, 6, OBSIDIAN, GLOWSTONE);
    // 扶壁墩
    for (let dy = 0; dy < 18; dy += 2) k.set(px, k.capY(y0 - dy), pz, dy % 6 === 0 ? GLOWSTONE : OBSIDIAN, false);
  }
  // 正面玫瑰窗（+z）：三重同心环 + 12 瓣
  const roseY = y0 - 62;
  for (let ring = 0; ring < 3; ring++) {
    const rr = 16 - ring * 4;
    for (let a = 0; a < 72; a++) {
      const ang = a / 72 * Math.PI * 2;
      k.set(s.x + Math.round(Math.cos(ang) * rr), k.capY(roseY + Math.round(Math.sin(ang) * rr)), s.z + 26,
        ring === 1 ? GLOWSTONE : AMETHYST_BLOCK, false);
    }
  }
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2;
    line3(k, s.x, roseY, s.z + 26, s.x + Math.round(Math.cos(a) * 14), roseY + Math.round(Math.sin(a) * 14), s.z + 26, AMETHYST_BLOCK, GLOWSTONE, 4);
  }
  // 三座悬挂钟塔 + 钟
  for (let i = 0; i < 3; i++) {
    const a = (i + 0.5) / 3 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * 44), pz = s.z + Math.round(Math.sin(a) * 44);
    for (let dy = 0; dy < 52; dy++) {
      const rr = 5 - dy / 18;
      if (rr < 1.2) break;
      disc(k, px, pz, k.capY(y0 - 8 - dy), rr, dy % 8 === 0 ? AMETHYST_BLOCK : OBSIDIAN, GLOWSTONE, 0, 0);
    }
    sphereSolid(k, px, y0 - 62, pz, 7, AMETHYST_BLOCK, GLOWSTONE);
    chain(k, px, pz, y0 - 8, y0 - 56, IRON_BLOCK, GLOWSTONE);
  }
  // 管风琴：教堂底部长短不一的黑曜/紫晶管
  for (let i = 0; i < 24; i++) {
    const px = s.x - 24 + i * 2, pz = s.z - 2 + (i % 2) * 3;
    const h = 18 + ((i * 13) % 42);
    for (let dy = 0; dy < h; dy++) k.set(px, k.capY(y0 - 172 + dy), pz, dy === h - 1 ? GLOWSTONE : (i % 3 === 0 ? AMETHYST_BLOCK : OBSIDIAN), false);
  }
  // 垂链灯笼
  for (let i = 0; i < 28; i++) {
    const a = i / 28 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (R - 14)), pz = s.z + Math.round(Math.sin(a) * (R - 14));
    const len = 12 + (i % 5) * 7;
    for (let d = 0; d < len; d++) k.set(px, k.capY(y0 - 4 - d), pz, d === len - 1 ? GLOWSTONE : IRON_BLOCK, false);
    sphereShell(k, px, y0 - 4 - len, pz, 2, GLOWSTONE, AMETHYST_BLOCK, 0);
  }
  // 云海：倒悬教堂悬在木星云层之上
  cloudBank(k, s.x, s.z, y0 - 210, R + 78, 0x95, 4, 0.42);
}

/** 菌丝王朝：巨型菌盖梯田。 */
function myceliaCenterRaw(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 227 + 75, rz * 227 + 76, worldSeed() ^ 0xc063);
  if (r > 0.20) return null;
  const x = rx * CIV_CELL + 170 + ((r * 6673) | 0) % 130;
  const z = rz * CIV_CELL + 170 + ((r * 5861) | 0) % 130;
  return civSpot(x, z, ((r * 1e9) | 0) ^ (x * 43 + z), 'mycelia');
}
export function stampMycelia(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  stampFitted(data, cx, cz, s, 'mycelia', buildMycelia);
}
function buildMycelia(k: Kit, s: StructureCenter): void {
  const R0 = k.rnd;
  const baseY = 180 + ((R0() * 24) | 0);
  const centerH = 190 + ((R0() * 50) | 0);
  // 中央菌柄 + 螺旋梯田
  cylinder(k, s.x, s.z, baseY, baseY + centerH, 14, 17, WOOL_WHITE, SANDSTONE, GLOWSTONE, 10);
  for (let i = 0; i < 14; i++) {
    const y = baseY + 8 + i * 14;
    const rr = 38 - i * 1.7;
    const a0 = i * 0.8;
    for (let a = 0; a < 110; a++) {
      const ang = a0 + a / 110 * Math.PI * 1.4;
      const px = s.x + Math.round(Math.cos(ang) * rr);
      const pz = s.z + Math.round(Math.sin(ang) * rr);
      for (let w = -4; w <= 4; w++) k.set(px + w, k.capY(y), pz, w === 0 ? GLOWSTONE : SANDSTONE, false);
    }
  }
  // 7 个菌盖（中央菌盖半径 64，卫星菌盖 36–48）
  const caps: Array<[number, number, number, number]> = [
    [0, 0, baseY + centerH + 8, 64],
    [58, -34, baseY + 116, 42],
    [-54, -48, baseY + 142, 38],
    [62, 46, baseY + 82, 36],
    [-66, 52, baseY + 104, 40],
    [18, 78, baseY + 128, 34],
    [-84, -4, baseY + 92, 36],
  ];
  caps.forEach(([ox, oz, y, R], ci) => {
    const px = s.x + ox, pz = s.z + oz;
    // 扁平蘑菇伞盖（宽檐）
    mushroomCap(k, px, pz, y, R, WOOL_RED, QUARTZ, GLOWSTONE, 0xa0 + ci);
    annulus(k, px, pz, y - 1, R - 7, R - 1, SANDSTONE, GLOWSTONE, 0xaa + ci, 0.16);
    // 底面菌褶
    for (let r = 5; r < R - 4; r += 4) {
      annulus(k, px, pz, y - 3 - (r % 5), r, r + 1.2, GLOWSTONE, SANDSTONE, 0xbb + ci + r, 0.18);
    }
    // 盖内底板：内圈填实，菌盖不镂空
    disc(k, px, pz, y - 1, Math.round(R * 0.55), SANDSTONE, GLOWSTONE, 0, 0);
    // 菌柄（壳 + 内芯，不是空心笼）
    cylinder(k, px, pz, y - Math.round(R * 2.2), y - 2, 6, 10, WOOL_WHITE, SANDSTONE, GLOWSTONE, 8);
    for (let sy = y - Math.round(R * 2.2); sy <= y - 2; sy++) k.set(px, k.capY(sy), pz, WOOL_WHITE, false);
    // 盖上小村
    for (let h = 0; h < 14; h++) {
      const a = h / 14 * Math.PI * 2 + ci;
      const hx = px + Math.round(Math.cos(a) * (R - 12)), hz = pz + Math.round(Math.sin(a) * (R - 12));
      for (let dy = 0; dy <= 7; dy++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        if (Math.abs(dx) === 2 || Math.abs(dz) === 2) k.set(hx + dx, k.capY(y + 1 + dy), hz + dz, dy === 7 ? GLOWSTONE : SANDSTONE, false);
      }
      k.set(hx, k.capY(y + 9), hz, CHERRY_LEAVES, false);
    }
  });
  // 菌丝桥：中央菌柄 → 四颗卫星菌盖菌柄，端点搭接在菌柄上
  for (const ci of [1, 2, 3, 4]) {
    const [ox, oz, capY] = caps[ci];
    const tx = s.x + ox, tz = s.z + oz, ty = capY - 2;
    const ang = Math.atan2(oz, ox);
    const x1 = s.x + Math.round(Math.cos(ang) * 16), z1 = s.z + Math.round(Math.sin(ang) * 16);
    walkway(k, x1, baseY + centerH - 6, z1, tx, ty, tz, 1, WOOL_WHITE, SANDSTONE, GLOWSTONE);
  }
  // 悬挂孢子灯
  for (let i = 0; i < 48; i++) {
    const a = R0() * Math.PI * 2, rr = 24 + R0() * 60;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const len = 10 + (R0() * 34 | 0);
    for (let d = 0; d < len; d++) k.set(px, k.capY(baseY + 72 - d), pz, d === len - 1 ? GLOWSTONE : CHERRY_LEAVES, false);
  }
  // —— 精细化：菌盖纹理 / 梯田栏杆 / 菌根 / 云海 ——
  caps.forEach(([ox, oz, y, R], ci) => {
    const px = s.x + ox, pz = s.z + oz;
    // 40 条放射菌褶（盖顶） + 6 圈同心环
    for (let i = 0; i < 40; i++) {
      const a = i / 40 * Math.PI * 2;
      for (let r = 6; r <= R - 2; r += 2) {
        const yy = y + Math.round(Math.sqrt(Math.max(0, R * R - r * r)));
        k.set(px + Math.round(Math.cos(a) * r), k.capY(yy), pz + Math.round(Math.sin(a) * r), i % 4 === 0 ? GLOWSTONE : SANDSTONE, false);
      }
    }
    for (let ring = 1; ring <= 6; ring++) {
      const rr = ring / 6 * (R - 3);
      for (let a = 0; a < 96; a++) {
        const ang = a / 96 * Math.PI * 2;
        const yy = y + Math.round(Math.sqrt(Math.max(0, R * R - rr * rr)));
        k.set(px + Math.round(Math.cos(ang) * rr), k.capY(yy), pz + Math.round(Math.sin(ang) * rr), ring % 2 ? SANDSTONE : GLOWSTONE, false);
      }
    }
    // 盖面疣点 / 孢子囊
    for (let i = 0; i < 64; i++) {
      const a = hash2(i, ci, 4) * Math.PI * 2, rr = 4 + hash2(i, ci, 5) * (R - 6);
      const yy = y + Math.round(Math.sqrt(Math.max(0, R * R - rr * rr)));
      const h = 1 + (i % 3);
      for (let d = 0; d < h; d++) k.set(px + Math.round(Math.cos(a) * rr), k.capY(yy + d), pz + Math.round(Math.sin(a) * rr), d === h - 1 ? GLOWSTONE : WOOL_WHITE, false);
    }
    // 盖下放射状菌褶片
    for (let i = 0; i < 32; i++) {
      const a = i / 32 * Math.PI * 2;
      for (let r = 6; r < R - 5; r += 1) {
        const py = y - 3 - (r % 7);
        k.set(px + Math.round(Math.cos(a) * r), k.capY(py), pz + Math.round(Math.sin(a) * r), i % 3 === 0 ? GLOWSTONE : SANDSTONE, false);
      }
    }
    // 菌根：从盖缘垂下的发光菌丝
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2 + ci;
      const qx = px + Math.round(Math.cos(a) * (R - 2)), qz = pz + Math.round(Math.sin(a) * (R - 2));
      const len = 18 + ((i * 11) % 54);
      for (let d = 0; d < len; d++) k.set(qx, k.capY(y - 4 - d), qz, d === len - 1 ? GLOWSTONE : (d % 9 === 0 ? CHERRY_LEAVES : WOOL_WHITE), false);
    }
  });
  // 梯田栏杆与拱撑（每层沿弧线加栏杆，缺口做门）
  for (let i = 0; i < 14; i++) {
    const y = baseY + 8 + i * 14, rr = 38 - i * 1.7, a0 = i * 0.8;
    for (let a = 0; a < 110; a += 2) {
      const ang = a0 + a / 110 * Math.PI * 1.4;
      if (a % 18 === 0) continue;
      const px = s.x + Math.round(Math.cos(ang) * rr), pz = s.z + Math.round(Math.sin(ang) * rr);
      for (let dy = 1; dy <= 4; dy++) k.set(px, k.capY(y + dy), pz, dy === 4 ? GLOWSTONE : SANDSTONE, false);
      // 拱撑
      line3(k, px, y - 1, pz, px, y - 7, pz, SANDSTONE, GLOWSTONE, 3);
    }
  }
  // 云海：菌丝王朝扎根在云层里
  cloudBank(k, s.x, s.z, baseY - 72, 150, 0xc06, 4, 0.42);
}

/** 棱镜档案：晶柱阵列 + 玻璃档案立方。 */
function prismCenterRaw(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 229 + 77, rz * 229 + 78, worldSeed() ^ 0xd074);
  if (r > 0.20) return null;
  const x = rx * CIV_CELL + 160 + ((r * 6737) | 0) % 150;
  const z = rz * CIV_CELL + 160 + ((r * 6733) | 0) % 150;
  return civSpot(x, z, ((r * 1e9) | 0) ^ (x * 47 + z), 'prism');
}
export function stampPrism(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  stampFitted(data, cx, cz, s, 'prism', buildPrism);
}
function buildPrism(k: Kit, s: StructureCenter): void {
  const R0 = k.rnd;
  const baseY = 210 + ((R0() * 30) | 0);
  const R = 72 + ((R0() * 18) | 0);
  annulus(k, s.x, s.z, baseY, R - 10, R, ICE, AMETHYST_BLOCK, 0xc1, 0.25);
  undersideCone(k, s.x, s.z, baseY - 1, R - 8, 30, ICE, AMETHYST_BLOCK);
  // 12 根六棱晶柱（竖向棱面，轻微外倾的生长方向）
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * 46), pz = s.z + Math.round(Math.sin(a) * 46);
    const h = 90 + ((R0() * 110) | 0);
    const r = 6 + (i % 3) * 1.5;
    const lean = Math.round(h * 0.06);
    const lx = Math.round(Math.cos(a) * lean), lz = Math.round(Math.sin(a) * lean);
    crystalColumn(k, px, pz, baseY, h, r, r * 0.72, ICE, AMETHYST_BLOCK, GLOWSTONE, lx, lz);
    sphereShell(k, px + lx, baseY + h + 4, pz + lz, 4, AMETHYST_BLOCK, GLOWSTONE, 1);
  }
  // 中央档案立方：石英框架 + 玻璃窗 + 金色楼层线
  const cy = baseY + 108;
  boxShell(k, s.x, s.z, cy - 24, cy + 24, 22, 22, QUARTZ, GOLD_BLOCK, GLASS, 6);
  for (let y = cy - 18; y <= cy + 18; y += 9) torusXZ(k, s.x, y, s.z, 15, 1.3, AMETHYST_BLOCK, GLOWSTONE);
  sphereShell(k, s.x, cy, s.z, 7, QUARTZ, GLOWSTONE, 3);
  // 底部倒悬晶刺
  for (let i = 0; i < 26; i++) {
    const a = R0() * Math.PI * 2, rr = 10 + R0() * (R - 20);
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const len = 14 + (R0() * 40 | 0);
    for (let d = 0; d < len; d++) k.set(px, k.capY(baseY - 2 - d), pz, d > len - 3 ? GLOWSTONE : ICE, false);
  }
  // 悬浮棱镜
  for (let i = 0; i < 40; i++) {
    const a = R0() * Math.PI * 2, rr = R + 8 + R0() * 40;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const py = baseY + 40 + Math.round(R0() * 120);
    for (let d = 0; d < 4; d++) k.set(px + d, k.capY(py + (d % 2)), pz, d === 3 ? GLOWSTONE : AMETHYST_BLOCK, false);
  }
  // —— 精细化：档案立方 / 数据环 / 棱镜阵列 ——
  // 基座厚甲板 + 外缘刻度
  ringDeck(k, s.x, s.z, baseY, R - 16, R, ICE, AMETHYST_BLOCK, 36, 5);
  for (let i = 0; i < 72; i++) {
    const a = i / 72 * Math.PI * 2;
    k.set(s.x + Math.round(Math.cos(a) * (R + 1)), k.capY(baseY), s.z + Math.round(Math.sin(a) * (R + 1)), i % 6 === 0 ? GLOWSTONE : DIAMOND_BLOCK, false);
  }
  // 档案立方：六层楼板 + 角柱 + 顶部透镜
  for (let fy = cy - 18; fy <= cy + 18; fy += 6) {
    for (let dx = -20; dx <= 20; dx++) for (let dz = -20; dz <= 20; dz++) {
      if (Math.abs(dx) === 20 || Math.abs(dz) === 20) k.set(s.x + dx, k.capY(fy), s.z + dz, fy === cy + 18 ? GLOWSTONE : QUARTZ, false);
    }
  }
  // 档案立方分层楼板：层内可站立
  for (const fy of [cy - 18, cy, cy + 18]) disc(k, s.x, s.z, fy, 20, QUARTZ, GOLD_BLOCK, 0, 0);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    for (let dy = -26; dy <= 26; dy++) k.set(s.x + sx * 23, k.capY(cy + dy), s.z + sz * 23, dy % 8 === 0 ? GLOWSTONE : GOLD_BLOCK, false);
  }
  // 立方外部的四层数据环（不同高度、不同半径）
  for (let i = 0; i < 4; i++) {
    const yy = cy - 36 + i * 24, rr = 34 + i * 3;
    for (let a = 0; a < 120; a++) {
      const ang = a / 120 * Math.PI * 2;
      if (i === 1 && (a / 120) % 0.25 < 0.06) continue;
      const px = s.x + Math.round(Math.cos(ang) * rr), pz = s.z + Math.round(Math.sin(ang) * rr);
      k.set(px, k.capY(yy), pz, a % 8 === 0 ? GLOWSTONE : (i === 0 ? AMETHYST_BLOCK : QUARTZ), false);
      if (a % 6 === 0) k.set(px, k.capY(yy + 1), pz, GLOWSTONE, false);
    }
    for (let a = 0; a < 12; a++) {
      const ang = a / 12 * Math.PI * 2;
      line3(k, s.x, yy, s.z, s.x + Math.round(Math.cos(ang) * rr), yy, s.z + Math.round(Math.sin(ang) * rr), AMETHYST_BLOCK, GLOWSTONE, 5);
    }
  }
  // 两枚正交竖直数据环
  torusXY(k, s.x, cy, s.z, 38, 1.4, GLOWSTONE, AMETHYST_BLOCK);
  torusYZ(k, s.x, cy, s.z, 32, 1.2, QUARTZ, GLOWSTONE);
  // 十二座晶柱之间的光桥
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, b = (i + 1) / 12 * Math.PI * 2;
    const x1 = s.x + Math.round(Math.cos(a) * 46), z1 = s.z + Math.round(Math.sin(a) * 46);
    const x2 = s.x + Math.round(Math.cos(b) * 46), z2 = s.z + Math.round(Math.sin(b) * 46);
    line3(k, x1, baseY + 70, z1, x2, baseY + 70, z2, GLOWSTONE, AMETHYST_BLOCK, 4);
  }
  // 浮空镜面板（把木星条带折射进档案城）
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2 + 0.2;
    const px = s.x + Math.round(Math.cos(a) * (R + 24)), pz = s.z + Math.round(Math.sin(a) * (R + 24));
    for (let dy = -18; dy <= 18; dy++) for (let d = 0; d < 6; d++) {
      k.set(px + Math.round(Math.cos(a + Math.PI / 2) * d), k.capY(baseY + 80 + dy), pz + Math.round(Math.sin(a + Math.PI / 2) * d), d === 5 ? GOLD_BLOCK : GLASS, false);
    }
  }
  // 底部云海
  cloudBank(k, s.x, s.z, baseY - 56, 138, 0xc2b, 4, 0.42);
}

/** 泰坦锻炉：行星发动机。 */
function titanCenterRaw(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 233 + 79, rz * 233 + 80, worldSeed() ^ 0xe085);
  if (r > 0.20) return null;
  const x = rx * CIV_CELL + 160 + ((r * 6841) | 0) % 150;
  const z = rz * CIV_CELL + 160 + ((r * 6791) | 0) % 150;
  return civSpot(x, z, ((r * 1e9) | 0) ^ (x * 53 + z), 'titan');
}
export function stampTitan(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  stampFitted(data, cx, cz, s, 'titan', buildTitan);
}
const TITAN_STACKS = [[-58, -44], [58, -44], [-58, 44], [58, 44], [0, -58], [0, 58]] as const;
function titanLayout(rng: () => number) {
  return { y0: 270 + Math.floor(rng() * 40), R: 100 + Math.floor(rng() * 14) };
}

const titanProfiles = new WeakMap<StructureCenter, ReturnType<typeof titanProfile>>();
function titanProfile(s: StructureCenter) {
  const { R, y0 } = titanLayout(mulberry32(s.sd | 0));
  const fit = structureFit(s, 'titan', buildTitan);
  const y = (offset: number) => fit.mappedBot + (s.h + (y0 + offset - s.h) * CIV_GEOMETRY_SCALE - fit.botWorld) * fit.kY;
  return { R, deck: y(1), upperDeck: y(6), base: y(-40), nozzle: y(-69),
    cap: y(142), stacks: y(140), innerRing: y(82), ringTop: y(86) };
}

export function sampleTitanHorizon(s: StructureCenter, wx: number, wz: number, step: number): Array<[number, number, number, number]> {
  const x = (wx - s.x) / CIV_GEOMETRY_SCALE, z = (wz - s.z) / CIV_GEOMETRY_SCALE;
  const radius = Math.hypot(x, z), half = step * 0.42 / CIV_GEOMETRY_SCALE;
  if (radius > 115 + half) return [];
  let p = titanProfiles.get(s);
  if (!p) { p = titanProfile(s); titanProfiles.set(s, p); }
  const spans: Array<[number, number, number, number]> = [];
  if (radius >= p.R - 21 - half && radius <= p.R + half) spans.push([p.deck, p.upperDeck, COPPER_BLOCK, DEEPSLATE_BRICKS]);
  if (radius < 25 + half) spans.push([p.nozzle, p.cap, IRON_BLOCK, COPPER_BLOCK]);
  if (radius >= 28 - half && radius <= 36 + half && radius >= 25 + half) spans.push([p.innerRing, p.ringTop, IRON_BLOCK, COPPER_BLOCK]);
  for (const [dx, dz] of TITAN_STACKS) {
    if (Math.hypot(x - dx, z - dz) <= 5 + half) {
      spans.push([p.base, p.stacks, COPPER_BLOCK, IRON_BLOCK]);
      break;
    }
  }
  return spans;
}
function buildTitan(k: Kit, s: StructureCenter): void {
  const R0 = k.rnd;
  const { y0, R } = titanLayout(R0);
  annulus(k, s.x, s.z, y0, R - 18, R, IRON_BLOCK, COPPER_BLOCK, 0xd1, 0.22);
  annulus(k, s.x, s.z, y0 - 5, R - 22, R - 8, DEEPSLATE_BRICKS, GLOWSTONE, 0xd2, 0.18);
  undersideCone(k, s.x, s.z, y0 - 1, R - 18, 40, DEEPSLATE_BRICKS, IRON_BLOCK);
  // 中央发动机
  cylinder(k, s.x, s.z, y0 + 4, y0 + 122, 26, 21, IRON_BLOCK, COPPER_BLOCK, GLOWSTONE, 7);
  torusXZ(k, s.x, y0 + 18, s.z, 30, 3, COPPER_BLOCK, GLOWSTONE);
  torusXZ(k, s.x, y0 + 82, s.z, 28, 3, IRON_BLOCK, GLOWSTONE);
  dome(k, s.x, s.z, y0 + 120, 24, IRON_BLOCK, GLOWSTONE);
  // 两侧巨齿轮 + 传动轴（齿轮不是孤立挂着）
  gear(k, s.x - 62, y0 + 52, s.z, 38, 16, IRON_BLOCK, COPPER_BLOCK);
  gear(k, s.x + 62, y0 + 38, s.z, 30, 12, COPPER_BLOCK, IRON_BLOCK);
  line3(k, s.x - 62, y0 + 52, s.z, s.x - 26, y0 + 52, s.z, IRON_BLOCK, GLOWSTONE, 5);
  line3(k, s.x + 62, y0 + 38, s.z, s.x + 26, y0 + 38, s.z, IRON_BLOCK, GLOWSTONE, 5);
  // 六座烟囱
  for (const [ox, oz] of TITAN_STACKS) {
    const px = s.x + ox, pz = s.z + oz;
    cylinder(k, px, pz, y0 + 4, y0 + 132, 6, 4.5, COPPER_BLOCK, IRON_BLOCK, GLOWSTONE, 9);
    for (let dy = 0; dy < 8; dy++) k.set(px, k.capY(y0 + 132 + dy), pz, dy === 0 ? GLOWSTONE : COPPER_BLOCK, false);
    for (let dy = 0; dy < 5; dy++) k.set(px + 1, k.capY(y0 + 136 + dy), pz, dy % 2 === 0 ? IRON_BLOCK : AIR, false);
  }
  // 活塞群
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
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
  // —— 精细化：工业甲板 / 侧引擎 / 管道 / 吊车 / 冷却塔 ——
  // 实心主甲板（可走）+ 底肋 + 外缘栏杆 + 警示灯
  annulus(k, s.x, s.z, y0 + 1, R - 18, R - 2, DEEPSLATE_BRICKS, IRON_BLOCK, 0, 0);
  for (let g = -R; g <= R; g += 12) {
    line3(k, s.x + g, y0, s.z - R + 18, s.x + g, y0, s.z + R - 18, IRON_BLOCK, GLOWSTONE, 8);
    line3(k, s.x - R + 18, y0, s.z + g, s.x + R - 18, y0, s.z + g, IRON_BLOCK, GLOWSTONE, 8);
  }
  // 发动机两层环形维护甲板：齿轮 / 活塞旁可站立检修
  ringDeck(k, s.x, s.z, y0 + 40, 30, 40, IRON_BLOCK, COPPER_BLOCK, 24, 4);
  ringDeck(k, s.x, s.z, y0 + 82, 28, 36, IRON_BLOCK, COPPER_BLOCK, 24, 4);
  // 四座桁架把维护环、主甲板和发动机连成整体，每一级都能看到斜撑和检修走道。
  for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const tx = -dz, tz = dx;
    const px = s.x + dx * 45, pz = s.z + dz * 45;
    for (const side of [-4, 4]) {
      const x = px + tx * side, z = pz + tz * side;
      line3(k, x + dx * 11, y0 + 2, z + dz * 11, x, y0 + 94, z, DEEPSLATE_BRICKS, COPPER_BLOCK, 8);
      line3(k, x - dx * 4, y0 + 12, z - dz * 4, x - dx * 4, y0 + 94, z - dz * 4, IRON_BLOCK, COPPER_BLOCK, 8);
    }
    for (let y = y0 + 14; y <= y0 + 78; y += 16) {
      line3(k, px - tx * 4, y, pz - tz * 4, px + tx * 4, y + 16, pz + tz * 4, COPPER_BLOCK);
      line3(k, px + tx * 4, y, pz + tz * 4, px - tx * 4, y + 16, pz - tz * 4, IRON_BLOCK);
      line3(k, px - tx * 4, y, pz - tz * 4, px + tx * 4, y, pz + tz * 4, IRON_BLOCK, GLOWSTONE, 4);
    }
    walkway(k, px, y0 + 1, pz, s.x + dx * (R - 10), y0 + 1, s.z + dz * (R - 10), 2, DEEPSLATE_BRICKS, IRON_BLOCK, GLOWSTONE);
    walkway(k, s.x + dx * 33, y0 + 40, s.z + dz * 33, px, y0 + 40, pz, 2, IRON_BLOCK, COPPER_BLOCK, GLOWSTONE);
    walkway(k, s.x + dx * 31, y0 + 82, s.z + dz * 31, px, y0 + 82, pz, 2, IRON_BLOCK, COPPER_BLOCK, GLOWSTONE);
  }
  for (let a = 0; a < 96; a++) {
    const ang = a / 96 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(ang) * (R - 2)), pz = s.z + Math.round(Math.sin(ang) * (R - 2));
    for (let dy = 1; dy <= 5; dy++) k.set(px, k.capY(y0 + dy), pz, dy === 5 ? GLOWSTONE : IRON_BLOCK, false);
  }
  // 四台侧挂发动机：喷口朝下
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) / 4 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (R - 34)), pz = s.z + Math.round(Math.sin(a) * (R - 34));
    for (let dy = 0; dy < 42; dy++) {
      const rr = 10 + dy * 0.12;
      for (let da = 0; da < 20; da++) {
        const aa = da / 20 * Math.PI * 2;
        k.set(px + Math.round(Math.cos(aa) * rr), k.capY(y0 - 4 - dy), pz + Math.round(Math.sin(aa) * rr), dy % 8 === 0 ? COPPER_BLOCK : IRON_BLOCK, false);
      }
    }
    for (let dy = 0; dy < 16; dy++) {
      const rr = 8 + dy * 0.7;
      for (let da = 0; da < 16; da++) {
        const aa = da / 16 * Math.PI * 2;
        k.set(px + Math.round(Math.cos(aa) * rr), k.capY(y0 - 48 - dy), pz + Math.round(Math.sin(aa) * rr), dy > 10 ? GLOWSTONE : COPPER_BLOCK, false);
      }
    }
  }
  // 管道网络：发动机 → 烟囱 / 冷却塔
  for (const [ox, oz] of [[-58, -44], [58, -44], [-58, 44], [58, 44]] as const) {
    cable(k, s.x, y0 + 64, s.z, s.x + ox, y0 + 88, s.z + oz, 6, COPPER_BLOCK, GLOWSTONE);
  }
  // 冷却塔：双曲线轮廓 + 顶部蒸汽
  for (const [ox, oz] of [[-78, 0], [0, -78], [0, 78]] as const) {
    const px = s.x + ox, pz = s.z + oz;
    for (let dy = 0; dy < 54; dy++) {
      const rr = 9 + Math.sin(dy / 54 * Math.PI) * 5 - (dy > 40 ? (dy - 40) * 0.25 : 0);
      annulus(k, px, pz, k.capY(y0 + 4 + dy), Math.max(0.5, rr - 1.4), rr, dy % 7 === 0 ? IRON_BLOCK : QUARTZ, COPPER_BLOCK, 0, 0);
    }
    for (let dy = 0; dy < 22; dy++) cloudBank(k, px, pz, y0 + 58 + dy * 2, 10 + dy * 0.5, 0xd1 + dy, 1, 0.45);
  }
  // 四台巨型吊车：桅杆 + 横臂 + 吊钩
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.3;
    const px = s.x + Math.round(Math.cos(a) * (R - 20)), pz = s.z + Math.round(Math.sin(a) * (R - 20));
    for (let dy = 0; dy <= 92; dy += 2) k.set(px, k.capY(y0 + dy), pz, dy % 8 === 0 ? GLOWSTONE : IRON_BLOCK, false);
    for (let d = 0; d <= 52; d++) {
      const qx = px + Math.round(Math.cos(a + 0.4) * d), qz = pz + Math.round(Math.sin(a + 0.4) * d);
      k.set(qx, k.capY(y0 + 92 - Math.round(d * 0.12)), qz, d % 5 === 0 ? GLOWSTONE : COPPER_BLOCK, false);
    }
    cable(k, px + Math.round(Math.cos(a + 0.4) * 48), y0 + 86, pz + Math.round(Math.sin(a + 0.4) * 48), px + Math.round(Math.cos(a + 0.4) * 48), y0 + 28, pz + Math.round(Math.sin(a + 0.4) * 48), 4, IRON_BLOCK, GLOWSTONE);
  }
  // 传送带 + 矿车 + 储料罐
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2 + 0.7;
    const x1 = s.x + Math.round(Math.cos(a) * 26), z1 = s.z + Math.round(Math.sin(a) * 26);
    const x2 = s.x + Math.round(Math.cos(a) * (R - 20)), z2 = s.z + Math.round(Math.sin(a) * (R - 20));
    line3(k, x1, y0 + 8, z1, x2, y0 + 8, z2, COPPER_BLOCK, GLOWSTONE, 6);
    for (let d = 0; d < 4; d++) {
      const f = d / 3;
      const px = Math.round(x1 + (x2 - x1) * f), pz = Math.round(z1 + (z2 - z1) * f);
      for (let dx = 0; dx < 4; dx++) for (let dz = 0; dz < 3; dz++) k.set(px + dx, k.capY(y0 + 10), pz + dz, d === 1 ? GLOWSTONE : IRON_BLOCK, false);
    }
  }
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (R - 26)), pz = s.z + Math.round(Math.sin(a) * (R - 26));
    cylinder(k, px, pz, y0 + 4, y0 + 26, 4, 4, IRON_BLOCK, COPPER_BLOCK, GLOWSTONE, 7);
    dome(k, px, pz, y0 + 26, 4, COPPER_BLOCK, GLOWSTONE);
  }
  // 甲板上的小型运输车（给巨构一个尺度参照）
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2, rr = R - 18;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -2; dz <= 2; dz++) k.set(px + dx, k.capY(y0 + 2), pz + dz, dx === 0 ? GLOWSTONE : IRON_BLOCK, false);
  }
  // 底部脚手架与云海
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (R - 14)), pz = s.z + Math.round(Math.sin(a) * (R - 14));
    cable(k, px, y0 - 12, pz, px, y0 - 76, pz, 4, IRON_BLOCK, GLOWSTONE);
  }
  // 中央行星发动机喷口：铜壳收束 + 蓝色等离子焰
  for (let dy = 0; dy < 64; dy++) {
    const rr = 30 - dy * 0.28;
    for (let a = 0; a < 28; a++) {
      const aa = a / 28 * Math.PI * 2;
      k.set(s.x + Math.round(Math.cos(aa) * rr), k.capY(y0 - 6 - dy), s.z + Math.round(Math.sin(aa) * rr),
        dy % 10 === 0 ? GLOWSTONE : (dy > 50 ? COPPER_BLOCK : DEEPSLATE_BRICKS), false);
    }
  }
  for (let dy = 0; dy < 46; dy++) {
    const rr = 9 + dy * 0.35;
    for (let a = 0; a < 24; a++) {
      const aa = a / 24 * Math.PI * 2;
      k.set(s.x + Math.round(Math.cos(aa) * rr), k.capY(y0 - 72 - dy), s.z + Math.round(Math.sin(aa) * rr),
        dy > 30 ? GLOWSTONE : DIAMOND_BLOCK, false);
    }
  }
  // 八座高炉：砖砌炉体 + 炉顶烟道 + 出铁口
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 + 0.2;
    const px = s.x + Math.round(Math.cos(a) * 62), pz = s.z + Math.round(Math.sin(a) * 62);
    boxShell(k, px, pz, y0 + 4, y0 + 34, 7, 7, DEEPSLATE_BRICKS, COPPER_BLOCK, GLOWSTONE, 6);
    for (let dy = 0; dy < 26; dy++) k.set(px, k.capY(y0 + 36 + dy), pz, dy % 8 === 0 ? GLOWSTONE : COPPER_BLOCK, false);
    for (let d = -4; d <= 4; d++) k.set(px + d, k.capY(y0 + 8), pz + 8, d === 0 ? GLOWSTONE : IRON_BLOCK, false);
  }
  cloudBank(k, s.x, s.z, y0 - 96, 190, 0xd2c, 4, 0.40);
}

/** 朱庇特云宫：三层云环 + 云上宫殿 + 天梯。 */
function jovianCenterRaw(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 239 + 81, rz * 239 + 82, worldSeed() ^ 0xf096);
  if (r > 0.20) return null;
  const x = rx * CIV_CELL + 150 + ((r * 6917) | 0) % 160;
  const z = rz * CIV_CELL + 150 + ((r * 6971) | 0) % 160;
  return civSpot(x, z, ((r * 1e9) | 0) ^ (x * 59 + z), 'jovian');
}
export function stampJovian(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  stampFitted(data, cx, cz, s, 'jovian', buildJovian);
}
function buildJovian(k: Kit, s: StructureCenter): void {
  const R0 = k.rnd;
  const baseY = 230 + ((R0() * 40) | 0);
  const R1 = 92 + ((R0() * 12) | 0);
  // 三层云环（木星条带）
  annulus(k, s.x, s.z, baseY, R1 - 46, R1, WOOL_WHITE, QUARTZ, 0xe1, 0.38);
  annulus(k, s.x, s.z, baseY + 18, R1 - 34, R1 - 14, GLASS, WOOL_WHITE, 0xe2, 0.34);
  annulus(k, s.x, s.z, baseY + 36, R1 - 56, R1 - 32, WOOL_WHITE, ICE, 0xe3, 0.32);
  // 中上两层补成可读环形步道，三层竖向分层不塌成一片
  ringDeck(k, s.x, s.z, baseY + 18, R1 - 34, R1 - 14, QUARTZ, GOLD_BLOCK, 32, 4);
  ringDeck(k, s.x, s.z, baseY + 36, R1 - 56, R1 - 32, QUARTZ, GOLD_BLOCK, 28, 4);
  // 层间斜梯：下环 → 中环 → 上环，径向连通
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2 + 0.4;
    const x0 = s.x + Math.round(Math.cos(a) * (R1 - 20)), z0 = s.z + Math.round(Math.sin(a) * (R1 - 20));
    const x1 = s.x + Math.round(Math.cos(a) * (R1 - 24)), z1 = s.z + Math.round(Math.sin(a) * (R1 - 24));
    const x2 = s.x + Math.round(Math.cos(a) * (R1 - 44)), z2 = s.z + Math.round(Math.sin(a) * (R1 - 44));
    walkway(k, x0, baseY + 1, z0, x1, baseY + 18, z1, 1, QUARTZ, GOLD_BLOCK, GLOWSTONE);
    walkway(k, x1, baseY + 18, z1, x2, baseY + 36, z2, 1, QUARTZ, GOLD_BLOCK, GLOWSTONE);
  }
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
  // 八座塔
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * 28), pz = s.z + Math.round(Math.sin(a) * 28);
    cylinder(k, px, pz, py + 5, py + 46 + (i % 2) * 14, 4, 3, QUARTZ, GLASS, GLOWSTONE, 8);
    dome(k, px, pz, py + 47 + (i % 2) * 14, 6, GLASS, GOLD_BLOCK);
    for (let dy = 0; dy < 12; dy++) k.set(px, k.capY(py + 53 + (i % 2) * 14 + dy), pz, dy === 11 ? GLOWSTONE : IRON_BLOCK, false);
  }
  // 环形柱廊
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * 33), pz = s.z + Math.round(Math.sin(a) * 33);
    for (let dy = 0; dy <= 12; dy++) k.set(px, k.capY(py + dy), pz, dy === 12 ? GOLD_BLOCK : QUARTZ, false);
    k.set(px, k.capY(py + 13), pz, GLOWSTONE, false);
  }
  // 天梯塔：3 宽十字截面，竖向连续；三层环处设平台，不贴天花板被裁平
  for (let y = py + 4; y < k.topY - 8; y++) {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (Math.abs(dx) === 1 && Math.abs(dz) === 1) continue;
      k.set(s.x + dx, k.capY(y), s.z + dz, y % 18 === 0 ? GLOWSTONE : QUARTZ, false);
    }
  }
  for (const ly of [baseY, baseY + 18, baseY + 36, py]) disc(k, s.x, s.z, ly, 5, QUARTZ, GOLD_BLOCK, 0, 0);
  // 天梯环
  for (let y = py + 40; y < k.topY - 18; y += 60) torusXZ(k, s.x, y, s.z, 8, 1.2, QUARTZ, GLOWSTONE);
  // 云海碎岛
  for (let i = 0; i < 30; i++) {
    const a = R0() * Math.PI * 2, rr = R1 + 10 + R0() * 50;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const py2 = baseY + Math.round(R0() * 60);
    disc(k, px, pz, py2, 3 + (R0() * 7 | 0), WOOL_WHITE, GLASS, 0xe7 + i, 0.3);
    for (let d = 0; d < 6; d++) k.set(px, k.capY(py2 - 1 - d), pz, d === 5 ? GLOWSTONE : WOOL_WHITE, false);
  }
  // —— 精细化：真正的云海 + 可读的云上宫殿 ——
  // 巨型云海底座：把草地彻底藏到云下
  cloudBank(k, s.x, s.z, baseY - 46, 180, 0xe8, 5, 0.40);
  // 云环做成厚甲板，边缘有拱廊与灯塔
  ringDeck(k, s.x, s.z, baseY + 2, R1 - 52, R1 - 2, WOOL_WHITE, GLASS, 48, 6);
  for (let i = 0; i < 48; i++) {
    const a = i / 48 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (R1 - 10)), pz = s.z + Math.round(Math.sin(a) * (R1 - 10));
    for (let dy = 1; dy <= 8; dy++) k.set(px, k.capY(baseY + dy), pz, dy === 8 ? GLOWSTONE : QUARTZ, false);
    if (i % 6 === 0) spire(k, px, pz, baseY + 8, 26, 2.2, QUARTZ, GLOWSTONE);
  }
  // 宫殿：外环柱廊 + 三层阳台 + 屋顶脊线
  ringDeck(k, s.x, s.z, py + 2, 34, 42, QUARTZ, GOLD_BLOCK, 36, 3);
  for (let i = 0; i < 36; i++) {
    const a = i / 36 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * 42), pz = s.z + Math.round(Math.sin(a) * 42);
    for (let dy = 0; dy <= 14; dy++) k.set(px, k.capY(py + 3 + dy), pz, dy === 14 ? GOLD_BLOCK : QUARTZ, false);
    if (i % 3 === 0) k.set(px, k.capY(py + 18), pz, GLOWSTONE, false);
  }
  for (let i = 0; i < 3; i++) {
    const rr = 38 - i * 5;
    annulus(k, s.x, s.z, py + 18 + i * 6, rr - 3, rr, GOLD_BLOCK, GLOWSTONE, 0xe9 + i, 0);
  }
  // 16 座塔：洋葱顶 + 尖刺 + 窗带 + 阳台
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2 + 0.1;
    const rr = i % 3 === 0 ? 38 : 27;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const hh = 40 + (i % 4) * 12;
    cylinder(k, px, pz, py + 6, py + hh, 3.2, 2.8, QUARTZ, GLASS, GLOWSTONE, 8);
    sphereSolid(k, px, py + hh + 3, pz, 4, GLASS, GOLD_BLOCK);
    spire(k, px, pz, py + hh + 5, 14 + (i % 3) * 6, 1.8, GOLD_BLOCK, GLOWSTONE);
    for (let b = 0; b < 4; b++) {
      const ba = b / 4 * Math.PI * 2;
      for (let d = 0; d < 4; d++) k.set(px + Math.round(Math.cos(ba) * (d + 4)), k.capY(py + 20), pz + Math.round(Math.sin(ba) * (d + 4)), d === 3 ? GLOWSTONE : QUARTZ, false);
    }
  }
  // 中央穹顶的采光亭
  spire(k, s.x, s.z, py + 24, 24, 3, GOLD_BLOCK, GLOWSTONE);
  // 垂落的花园与云瀑
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * 37), pz = s.z + Math.round(Math.sin(a) * 37);
    const len = 10 + (i % 4) * 8;
    for (let d = 0; d < len; d++) k.set(px, k.capY(py - d), pz, d % 3 === 0 ? CHERRY_LEAVES : WOOL_WHITE, false);
  }
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * 60), pz = s.z + Math.round(Math.sin(a) * 60);
    for (let d = 0; d < 70; d++) k.set(px, k.capY(baseY + 10 - d), pz, d % 12 === 0 ? GLOWSTONE : GLASS, false);
  }
  // 天桥：主殿 → 云海碎岛
  for (let i = 0; i < 2; i++) {
    const a = i * Math.PI + 0.5;
    const x1 = s.x + Math.round(Math.cos(a) * 40), z1 = s.z + Math.round(Math.sin(a) * 40);
    const x2 = s.x + Math.round(Math.cos(a) * 112), z2 = s.z + Math.round(Math.sin(a) * 112);
    for (let t = 0; t <= 40; t++) {
      const px = Math.round(x1 + (x2 - x1) * t / 40), pz = Math.round(z1 + (z2 - z1) * t / 40);
      const yy = py + 10 + Math.round(Math.sin(t / 40 * Math.PI) * 8);
      for (let w = -2; w <= 2; w++) k.set(px, k.capY(yy), pz + w, Math.abs(w) === 2 ? GLOWSTONE : QUARTZ, false);
    }
  }
  // 无底云海：三层巨型云团把草地压到视野之外
  cloudBank(k, s.x, s.z, baseY - 92, 205, 0xea, 5, 0.42);
  cloudBank(k, s.x, s.z, baseY - 54, 180, 0xeb, 4, 0.38);
  cloudBank(k, s.x, s.z, baseY - 22, 160, 0xec, 3, 0.40);
  // 云海边缘的雷暴云塔与闪电
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (R1 + 56)), pz = s.z + Math.round(Math.sin(a) * (R1 + 56));
    cloudBank(k, px, pz, baseY - 40 + (i % 3) * 18, 18 + (i % 4) * 6, 0xed + i, 3, 0.38);
    for (let dy = 0; dy < 60; dy += 2) k.set(px, k.capY(baseY + 10 + dy), pz, dy % 12 === 0 ? GLOWSTONE : GLASS, false);
  }
  // 云海上的浮空岛城：岛体 + 塔群 + 垂云根
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + 0.6;
    const px = s.x + Math.round(Math.cos(a) * (R1 + 74)), pz = s.z + Math.round(Math.sin(a) * (R1 + 74));
    const iy = baseY - 18 + (i % 2) * 22;
    disc(k, px, pz, iy, 20, WOOL_WHITE, GLASS, 0xee + i, 0.20);
    for (let dy = 1; dy < 16; dy++) {
      const rr = Math.max(1, 16 * (1 - dy / 16));
      disc(k, px, pz, k.capY(iy - dy), rr, dy % 4 === 0 ? GLOWSTONE : WOOL_WHITE, QUARTZ, 0, 0);
    }
    for (let t = 0; t < 5; t++) {
      const ta = t / 5 * Math.PI * 2;
      const tx = px + Math.round(Math.cos(ta) * 12), tz = pz + Math.round(Math.sin(ta) * 12);
      const th = 14 + (t % 2) * 10;
      for (let dy = 0; dy <= th; dy++) k.set(tx, k.capY(iy + dy), tz, dy === th ? GLOWSTONE : QUARTZ, false);
      dome(k, tx, tz, iy + th, 4, GLASS, GOLD_BLOCK);
    }
  }
  // 云海瀑布：从云环边缘垂下的白色/玻璃水帘
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (R1 - 8)), pz = s.z + Math.round(Math.sin(a) * (R1 - 8));
    for (let dy = 0; dy < 80; dy++) {
      const w = 1 + (dy / 20 | 0);
      for (let d = -w; d <= w; d++) k.set(px + Math.round(Math.cos(a + Math.PI / 2) * d), k.capY(baseY + 4 - dy), pz + Math.round(Math.sin(a + Math.PI / 2) * d), dy % 10 === 0 ? GLOWSTONE : GLASS, false);
    }
  }
}

/** 炽天使座：巨像、光环与翼。 */
function seraphCenterRaw(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 241 + 83, rz * 241 + 84, worldSeed() ^ 0x10a7);
  if (r > 0.20) return null;
  const x = rx * CIV_CELL + 160 + ((r * 7013) | 0) % 140;
  const z = rz * CIV_CELL + 160 + ((r * 7057) | 0) % 140;
  return civSpot(x, z, ((r * 1e9) | 0) ^ (x * 61 + z), 'seraph');
}
export function stampSeraph(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  stampFitted(data, cx, cz, s, 'seraph', buildSeraph);
}
function buildSeraph(k: Kit, s: StructureCenter): void {
  const R0 = k.rnd;
  const y0 = 264 + ((R0() * 30) | 0);
  const R = 74 + ((R0() * 10) | 0);
  // 浮空圣台：三层厚甲板 + 底肋
  ringDeck(k, s.x, s.z, y0, R - 20, R, QUARTZ, GOLD_BLOCK, 32, 4);
  annulus(k, s.x, s.z, y0 + 1, R - 10, R - 4, GOLD_BLOCK, GLOWSTONE, 0xf2, 0.08);
  undersideCone(k, s.x, s.z, y0 - 2, R, 42, QUARTZ, GOLD_BLOCK);
  // 台阶
  for (let i = 0; i < 5; i++) disc(k, s.x, s.z, y0 + 2 + i, R - 16 - i * 3, QUARTZ, GOLD_BLOCK, 0xf3 + i, 0);
  // 主巨像（200 格，正面朝 +z）
  colossusStatue(k, s.x, s.z, y0 + 6, 200, DEEPSLATE_BRICKS, GOLD_BLOCK, GLOWSTONE);
  // 六翼：上挑 / 平展 / 下掠三对羽状翼，左右镜像对称，翼展与展开角可读
  const wingRootY = y0 + 140;
  for (const sx of [-1, 1]) {
    wingFan(k, s.x + sx * 14, wingRootY, s.z - 12, sx, 1, 78, 0, DEEPSLATE_BRICKS, GOLD_BLOCK, GLOWSTONE);
    wingFan(k, s.x + sx * 14, wingRootY - 6, s.z - 16, sx, 0, 96, 1, DEEPSLATE_BRICKS, GOLD_BLOCK, GLOWSTONE);
    wingFan(k, s.x + sx * 14, wingRootY - 14, s.z - 20, sx, -1, 66, 2, DEEPSLATE_BRICKS, GOLD_BLOCK, GLOWSTONE);
  }
  // 头后金色日轮：36 格半径的发光圆环
  for (let a = 0; a < 360; a += 2) {
    const ra = a * Math.PI / 180;
    k.set(s.x + Math.round(Math.cos(ra) * 38), k.capY(y0 + 196 + Math.round(Math.sin(ra) * 38)), s.z - 18, a % 10 === 0 ? GLOWSTONE : GOLD_BLOCK, false);
  }
  // 环台柱廊（柱头 + 灯）
  for (let i = 0; i < 36; i++) {
    const a = i / 36 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (R - 5)), pz = s.z + Math.round(Math.sin(a) * (R - 5));
    for (let dy = 0; dy <= 12; dy++) k.set(px, k.capY(y0 + 2 + dy), pz, dy === 12 ? GOLD_BLOCK : QUARTZ, false);
    k.set(px, k.capY(y0 + 14), pz, GLOWSTONE, false);
  }
  // 八座小像（衬托 200 格主像）
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) / 8 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (R - 22)), pz = s.z + Math.round(Math.sin(a) * (R - 22));
    colossusStatue(k, px, pz, y0 + 2, 34, DEEPSLATE_BRICKS, GOLD_BLOCK, GLOWSTONE);
  }
  // 云海：圣台漂浮在木星云层里，而不是站在草地上
  cloudBank(k, s.x, s.z, y0 - 90, R + 92, 0xf4, 4, 0.40);
  // 更外圈的云海：把圣台与脚下的绿色地表隔开
  cloudBank(k, s.x, s.z, y0 - 112, R + 280, 0xf5, 3, 0.55);
  // [cloud test off]   cloudBank(k, s.x, s.z, y0 - 58, R + 360, 0xf6, 4, 0.50);
  for (let i = 0; i < 44; i++) {
    const a = R0() * Math.PI * 2, rr = R + 10 + R0() * 70;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    disc(k, px, pz, y0 - 26 + Math.round(R0() * 30), 4 + (R0() * 7 | 0), WOOL_WHITE, GLASS, 0xf4 + i, 0.35);
  }
  // 云上光柱：从圣台向木星打出 4 道探照
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) / 4 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (R - 30)), pz = s.z + Math.round(Math.sin(a) * (R - 30));
    for (let dy = 0; dy < 90; dy += 2) k.set(px, k.capY(y0 - 20 - dy), pz, dy % 10 === 0 ? GLOWSTONE : GLASS, false);
  }
}

/** 云海礁：镂空云层平台（大气层建筑）。 */
function cloudreefCenterRaw(rx: number, rz: number): StructureCenter | null {
  if (!FANTASY_WORLD) return null;
  const r = hash2(rx * 251 + 85, rz * 251 + 86, worldSeed() ^ 0x20b8);
  if (r > 0.34) return null;
  const x = rx * CIV_CELL_SMALL + 60 + ((r * 7121) | 0) % 130;
  const z = rz * CIV_CELL_SMALL + 60 + ((r * 7211) | 0) % 130;
  return civSpot(x, z, ((r * 1e9) | 0) ^ (x * 67 + z), 'cloudreef', 112);
}
export function stampCloudReef(data: Uint16Array, cx: number, cz: number, s: StructureCenter): void {
  stampFitted(data, cx, cz, s, 'cloudreef', buildCloudReef);
}
function buildCloudReef(k: Kit, s: StructureCenter): void {
  const R0 = k.rnd;
  const y0 = 260 + ((R0() * 50) | 0);
  const R = 56 + ((R0() * 30) | 0);
  // 三叠云环，每层都大量镂空
  annulus(k, s.x, s.z, y0, R * 0.35, R, WOOL_WHITE, QUARTZ, 0x11, 0.42);
  annulus(k, s.x, s.z, y0 + 2, R * 0.45, R - 8, GLASS, WOOL_WHITE, 0x12, 0.38);
  annulus(k, s.x, s.z, y0 + 4, R * 0.55, R - 16, WOOL_WHITE, ICE, 0x13, 0.36);
  // 云塔与云柱
  for (let i = 0; i < 20; i++) {
    const a = i / 20 * Math.PI * 2 + R0() * 0.4;
    const rr = R * 0.55 + R0() * R * 0.35;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const h = 8 + (R0() * 26 | 0);
    for (let dy = 0; dy <= h; dy++) {
      const rr2 = 3 + (dy % 4);
      disc(k, px, pz, y0 + 4 + dy, rr2, dy === h ? GLOWSTONE : WOOL_WHITE, GLASS, 0x14 + i, 0.2);
    }
  }
  // 下垂云根
  for (let i = 0; i < 56; i++) {
    const a = R0() * Math.PI * 2, rr = R * 0.4 + R0() * R * 0.55;
    const px = s.x + Math.round(Math.cos(a) * rr), pz = s.z + Math.round(Math.sin(a) * rr);
    const len = 6 + (R0() * 34 | 0);
    for (let d = 0; d < len; d++) k.set(px, k.capY(y0 - 1 - d), pz, d === len - 1 ? GLOWSTONE : WOOL_WHITE, false);
  }
  // 云海上的小灯塔
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * R * 0.7), pz = s.z + Math.round(Math.sin(a) * R * 0.7);
    for (let dy = 0; dy < 10; dy++) k.set(px, k.capY(y0 + 4 + dy), pz, dy === 9 ? GLOWSTONE : QUARTZ, false);
  }
  // —— 精细化：真正三叠的厚云甲板 + 支撑 + 飞艇 ——
  // 第二、第三层云甲板抬高，形成可读的三层空中城市
  ringDeck(k, s.x, s.z, y0 + 24, R * 0.50, R - 12, WOOL_WHITE, GLASS, 40, 4);
  ringDeck(k, s.x, s.z, y0 + 48, R * 0.42, R - 24, WOOL_WHITE, ICE, 32, 4);
  // 六根云柱支撑上层甲板
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + 0.2;
    const px = s.x + Math.round(Math.cos(a) * (R - 20)), pz = s.z + Math.round(Math.sin(a) * (R - 20));
    for (let dy = 4; dy <= 48; dy += 2) k.set(px, k.capY(y0 + dy), pz, dy % 8 === 0 ? GLOWSTONE : QUARTZ, false);
  }
  // 之字形云梯：底层 → 顶层
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    for (let step = 0; step < 46; step++) {
      const px = s.x + Math.round(Math.cos(a) * (R - 10) + Math.cos(a + Math.PI / 2) * ((step % 8) - 4));
      const pz = s.z + Math.round(Math.sin(a) * (R - 10) + Math.sin(a + Math.PI / 2) * ((step % 8) - 4));
      k.set(px, k.capY(y0 + 2 + step), pz, step % 4 === 0 ? GLOWSTONE : QUARTZ, false);
    }
  }
  // 主灯塔：60 格高，带灯室与旋转光臂
  const lx = s.x + Math.round(R - 14), lz = s.z + Math.round(R - 14);
  for (let dy = 0; dy < 60; dy++) {
    const rr = 4 - dy * 0.03;
    disc(k, lx, lz, k.capY(y0 + 2 + dy), Math.max(1.4, rr), dy % 10 === 0 ? GLOWSTONE : QUARTZ, GOLD_BLOCK, 0, 0);
  }
  sphereSolid(k, lx, y0 + 64, lz, 6, GLASS, GOLD_BLOCK);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2;
    line3(k, lx, y0 + 64, lz, lx + Math.round(Math.cos(a) * 18), y0 + 64, lz + Math.round(Math.sin(a) * 18), GLOWSTONE, GLASS, 3);
  }
  // 六座风力机：塔 + 三叶
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) / 6 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * (R * 0.58)), pz = s.z + Math.round(Math.sin(a) * (R * 0.58));
    for (let dy = 0; dy < 34; dy++) k.set(px, k.capY(y0 + 4 + dy), pz, dy % 8 === 0 ? GLOWSTONE : QUARTZ, false);
    for (let b = 0; b < 3; b++) {
      const ba = b / 3 * Math.PI * 2 + i;
      for (let d = 0; d < 14; d++) k.set(px + Math.round(Math.cos(ba) * d), k.capY(y0 + 36 + Math.round(Math.sin(ba) * d)), pz, d === 13 ? GLOWSTONE : QUARTZ, false);
    }
  }
  // 五艘停泊飞艇：气囊 + 吊舱 + 缆
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 + 0.4;
    const px = s.x + Math.round(Math.cos(a) * (R + 4)), pz = s.z + Math.round(Math.sin(a) * (R + 4));
    const py = y0 + 34 + i * 10;
    for (let dx = -10; dx <= 10; dx++) for (let dz = -4; dz <= 4; dz++) {
      if (Math.hypot(dx / 10, dz / 4) > 0.95) continue;
      k.set(px + dx, k.capY(py + Math.round(Math.cos(dx / 10 * Math.PI) * 4)), pz + dz, dx % 6 === 0 ? GLOWSTONE : WOOL_WHITE, false);
    }
    for (let dx = -4; dx <= 4; dx++) k.set(px + dx, k.capY(py - 6), pz, dx % 4 === 0 ? GLOWSTONE : IRON_BLOCK, false);
    cable(k, px, py - 6, pz, s.x + Math.round(Math.cos(a) * (R - 8)), y0 + 2, s.z + Math.round(Math.sin(a) * (R - 8)), 8, IRON_BLOCK, GLOWSTONE);
  }
  // 可见航线：主灯塔 → 七座小灯塔 → 五艘飞艇，发光缆索 + 航标浮球，可被跟随
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2;
    const px = s.x + Math.round(Math.cos(a) * R * 0.7), pz = s.z + Math.round(Math.sin(a) * R * 0.7);
    routeLine(k, lx, y0 + 40, lz, px, y0 + 14, pz, QUARTZ, GLOWSTONE);
  }
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 + 0.4;
    const px = s.x + Math.round(Math.cos(a) * (R + 4)), pz = s.z + Math.round(Math.sin(a) * (R + 4));
    routeLine(k, lx, y0 + 50, lz, px, y0 + 34 + i * 10, pz, QUARTZ, GLOWSTONE);
  }
  // 云海
  cloudBank(k, s.x, s.z, y0 - 62, R + 54, 0x1a, 4, 0.44);
}

/** 该点是否落在某座文明巨构的净空区（给 worldgen 跳过附近小结构用）。 */
export function civAirspaceAt(x: number, z: number): boolean {
  for (const d of CIV_STRUCTURES) {
    const pad = Math.min(900, d.ext + 720);
    const rad = Math.ceil(pad / d.cell) + 1;
    const mx = Math.floor(x / d.cell), mz = Math.floor(z / d.cell);
    for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
      const c = d.center(mx + dx, mz + dz);
      if (c && Math.hypot(c.x - x, c.z - z) < pad) return true;
    }
  }
  return false;
}

/* 中心查询带缓存：跨文明互斥要扫周边 8 类候选，worldgen 会反复问同一格。 */
export const aurelianCenter = (rx: number, rz: number): StructureCenter | null => cachedCenter('aurelian', rx, rz, () => aurelianCenterRaw(rx, rz));
export const voidchoirCenter = (rx: number, rz: number): StructureCenter | null => cachedCenter('voidchoir', rx, rz, () => voidchoirCenterRaw(rx, rz));
export const myceliaCenter = (rx: number, rz: number): StructureCenter | null => cachedCenter('mycelia', rx, rz, () => myceliaCenterRaw(rx, rz));
export const prismCenter = (rx: number, rz: number): StructureCenter | null => cachedCenter('prism', rx, rz, () => prismCenterRaw(rx, rz));
export const titanCenter = (rx: number, rz: number): StructureCenter | null => cachedCenter('titan', rx, rz, () => titanCenterRaw(rx, rz));
export const jovianCenter = (rx: number, rz: number): StructureCenter | null => cachedCenter('jovian', rx, rz, () => jovianCenterRaw(rx, rz));
export const seraphCenter = (rx: number, rz: number): StructureCenter | null => cachedCenter('seraph', rx, rz, () => seraphCenterRaw(rx, rz));
export const cloudreefCenter = (rx: number, rz: number): StructureCenter | null => cachedCenter('cloudreef', rx, rz, () => cloudreefCenterRaw(rx, rz));

/** 审计用：结构目录（worldgen 的 STRUCTURES 会展开这张表）。 */
export interface CivStructureDesc {
  name: string;
  cell: number;
  ext: number;
  margin: [number, number, number, number];
  center: (rx: number, rz: number) => StructureCenter | null;
  stamp: (data: Uint16Array, cx: number, cz: number, s: StructureCenter) => void;
}
function scaledCivDesc(d: CivStructureDesc): CivStructureDesc {
  const s = CIV_GEOMETRY_SCALE;
  return {
    ...d,
    ext: Math.ceil(d.ext * s),
    margin: [
      Math.floor(d.margin[0] * s), Math.ceil(d.margin[1] * s),
      Math.floor(d.margin[2] * s), Math.ceil(d.margin[3] * s),
    ],
  };
}

export const CIV_STRUCTURES: CivStructureDesc[] = ([
  { name: 'aurelian', cell: CIV_CELL, ext: 230, margin: [-234, 250, -234, 250], center: aurelianCenter, stamp: stampAurelian },
  { name: 'voidchoir', cell: CIV_CELL, ext: 190, margin: [-194, 210, -194, 210], center: voidchoirCenter, stamp: stampVoidchoir },
  { name: 'mycelia', cell: CIV_CELL, ext: 150, margin: [-154, 170, -154, 170], center: myceliaCenter, stamp: stampMycelia },
  { name: 'prism', cell: CIV_CELL, ext: 150, margin: [-154, 170, -154, 170], center: prismCenter, stamp: stampPrism },
  { name: 'titan', cell: CIV_CELL, ext: 205, margin: [-210, 225, -210, 225], center: titanCenter, stamp: stampTitan },
  { name: 'jovian', cell: CIV_CELL, ext: 225, margin: [-229, 245, -229, 245], center: jovianCenter, stamp: stampJovian },
  { name: 'seraph', cell: CIV_CELL, ext: 370, margin: [-374, 390, -374, 390], center: seraphCenter, stamp: stampSeraph },
  { name: 'cloudreef', cell: CIV_CELL_SMALL, ext: 145, margin: [-149, 164, -149, 164], center: cloudreefCenter, stamp: stampCloudReef },
] satisfies CivStructureDesc[]).map(scaledCivDesc);
