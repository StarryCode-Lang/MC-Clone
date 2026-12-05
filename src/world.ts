/* 我的世界 — 网页版
 * 世界存储与访问（区块 / getBlock / setBlock / 编辑持久化 / 按需数据释放）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 * 第0波架构重构：
 *  - 区块数据 u8 → u16（BLOCK 数据区 16 位 ID 全域；整格 ext 方块与 u8 方块同语义落格，
 *    见 blocktables.EXT_GRID_IDS）；旁表只承载非整格状态件。
 *  - 区块键 ckey：字符串拼接 → 数值键（cx,cz 低 16 位打包），getBlock 热路径消除
 *    字符串拼接 + Map<string> 哈希（mesher.getL 内联自证的最大单点开销同因）。
 *  - ext 旁表写入走 ext_registry 增量登记（周期对账不再全扫 chunks.values()）。
 */
import { H, SEED } from './config';
import { AIR, BEDROCK, TORCH, TORCH_NX, TORCH_PX, TORCH_PZ, TORCH_NZ, PORTAL_GATE, SOUL_FIRE, isFarmland, isPlant, isRedstoneDetail, isExtGridBlock,
  isWave7AttachedPlant, attachedPlantSupportOk, isGlowVine, isW15Attached, w15SupportOk, isAnySign, isEndRod, lightBlocks, EMISSION } from './blocks';
import { collectPortalGates, isPortalFrameBlock } from './portal_rules';
import { computeTops, genChunkData } from './worldgen';
import { relightRegion, relightBlockDelta } from './lighting';
import { buildChunkMesh, markFarDirty } from './mesher';
import { getW } from './wasm/registry';
import { markSaveDirty } from './savedata'; // 存档脏标记（零依赖模块，避免与 save.ts 循环导入）
import { notifyFluid } from './fluid'; // 简化流体调度（仅玩家 setBlock 路径触发；世界生成/存档回放不走此处）
import { notifyCrops, registerChunkCrops } from './crops'; // 耕地湿度/作物生长登记（同流体模式：世界生成与回放走扫描登记）
import { notifySpawnerBlock, notifySpawnerEdit } from './spawner_registry'; // 第10波：刷怪笼登记（登记制，零扫描）
import { notifyRedstone } from './redstone'; // 红石网络重算登记（同流体模式）
import { notifyRails } from './rails'; // 轨道形状重排（红石 IV；扩展方块）
import { stampWorldgenExt } from './extworldgen'; // R18 扩展方块世界生成（紫水晶晶洞）
import { extCellRegister, extCellUnregister } from './ext_registry';
import { notifyGeology } from './geology_registry';
import type { Chunk } from './chunktypes';


/* ============================================================
   WORLD STORAGE + ACCESS
============================================================ */
export const chunks = new Map<number, Chunk>();
/** 区块键（第0波）：数值键。cx,cz 各取低 16 位打包：(cx & 0xffff) << 16 | (cz & 0xffff)。
 *  ±32768 区块（±524288 格）内唯一；热路径免字符串拼接与字符串哈希。
 *  存档边界（savedata serializeEdits/deserializeEdits）经 decodeCkey/打包还原为 "cx,cz"。 */
export const ckey = (cx: number, cz: number): number => ((cx & 0xffff) << 16) | (cz & 0xffff);
/** 数值区块键 → [cx, cz]（存档/调试输出等键字符串展示路径的反解）。 */
export const ckeyDecode = (k: number): [number, number] => {
  const lo = k & 0xffff;
  return [k >> 16, lo >= 0x8000 ? lo - 0x10000 : lo];
};
export type ChunkEdits = Map<number, number>;
export const chunkEdits = new Map<number, ChunkEdits>(); // 数值区块键 → Map(索引 → 方块ID)：玩家编辑记录（数据释放后重建时回放）

/** 区块旁表 → 增量登记表同步（幂等）：stampWorldgenExt / applyChunkEdits 写旁表后调用。 */
export function registerChunkExtCells(c: Chunk): void {
  const ex = c.ext;
  if (!ex) return;
  for (const [i, t] of ex) {
    const y = (i / 256) | 0, rest = i - y * 256, lz = (rest / 16) | 0, lx = rest - lz * 16;
    extCellRegister(c.cx * 16 + lx, y, c.cz * 16 + lz, t);
  }
}

/* —— 同步回退侧缓存（recently-evicted snapshot）——
 * getChunk 是同步的而 IndexedDB 是异步的：区块数据被流送层释放（mesher 内存管理）后，
 * 异步路径走 cacheGet 命中缓存，但同步物理/交互回退只会从噪声重生成。
 * 若玩家曾在该区块编辑过，这里保留带编辑的数据快照（有界 LRU，64 区块约 16MB），
 * getChunk 重建时优先采用快照（再幂等回放 chunkEdits），编辑永不丢失。快照直接复用
 * 当前区块数组；这样连续编辑不会为每次 setBlock 再复制一份 256 KiB，区块卸载后仍由
 * snap.slice() 生成新的可写数组。
 */
const RECENT_MAX = 64;
const recentChunkData = new Map<string, Uint16Array>(); // "seed:cx:cz" → Uint16Array 快照
const snapKey = (cx: number, cz: number): string => SEED + ':' + cx + ':' + cz;
function snapshotChunkData(cx: number, cz: number, data: Uint16Array): void {
  const k = snapKey(cx, cz);
  if (recentChunkData.has(k)) recentChunkData.delete(k);
  recentChunkData.set(k, data);
  while (recentChunkData.size > RECENT_MAX) {
    const oldest = recentChunkData.keys().next().value;
    if (oldest === undefined) break;
    recentChunkData.delete(oldest);
  }
}

function requireChunkData(c: Chunk): Uint16Array {
  if (!c.data) throw new Error(`chunk data unavailable: ${c.cx},${c.cz}`);
  return c.data;
}

export function getChunk(cx: number, cz: number): Chunk {
  const k = ckey(cx, cz);
  let c = chunks.get(k);
  const wasFreed = c && c.data === null;
  const isNewChunk = !c;
  if (!c) {
    const snap = recentChunkData.get(snapKey(cx, cz));
    const data = snap ? snap.slice() : genChunkData(cx, cz); // 优先快照（可能含上一次释放前的编辑），否则噪声重生成
    c = { cx, cz, data, light: null, mesh: null, wmesh: null, maxY: 0, tops: null, topType: null, bots: null, botType: null, lodFar: false, dataFreed: false };
    chunks.set(k, c);
    stampWorldgenExt(c); // R18：晶洞等扩展结构（确定性重放，两路径同语义）
    registerChunkExtCells(c); // 第0波：旁表增量登记（世界生成盖章直写旁表，不经 setBlock）
    applyChunkEdits(c); // 编辑记录幂等回放（同步路径与异步 cacheGet 路径同语义）
    computeTops(c);
    registerChunkCrops(c.cx, c.cz, data, c.maxY); // 农业登记（世界生成/回放不走 setBlock）
  } else if (wasFreed) {
    // 数据曾被释放（远景内存管理）：优先快照，否则重新生成；再回放玩家编辑
    // 版本号 +1：让 worker 端缓存的旧数据失效（否则 worker 会用陈旧邻域算网格）
    c.meshVer = (c.meshVer || 0) + 1;
    const snap = recentChunkData.get(snapKey(cx, cz));
    c.data = snap ? snap.slice() : genChunkData(cx, cz);
    stampWorldgenExt(c);
    registerChunkExtCells(c);
    applyChunkEdits(c);
    computeTops(c);
    registerChunkCrops(c.cx, c.cz, c.data, c.maxY); // 重新登记（卸载期间被 tick 清除）
    c.dataFreed = false;
    c.baseData = undefined; // CR-02：重建后底图待下次实时编辑前重新快照
  }
  // 新生成/重建的区块若在远景带，标记其所在组需要重建（markFarDirty 自带近景过滤）
  if ((isNewChunk || wasFreed) && typeof markFarDirty === 'function') markFarDirty(cx, cz);
  return c;
}
/** 编辑回放（ext 感知）：整格 ext 方块（EXT_GRID）落 u16 数据区；非整格状态件进旁表、
 *  数据区写 AIR。流送/缓存重建路径共用。 */
export function applyChunkEdits(c: Chunk): void {
  const em = chunkEdits.get(ckey(c.cx, c.cz));
  if (!em) return;
  const data = requireChunkData(c);
  for (const [i, t] of em) {
    const ey = (i / 256) | 0, erest = i - ey * 256, elz = (erest / 16) | 0, elx = erest - elz * 16;
    notifySpawnerEdit(c.cx * 16 + elx, ey, c.cz * 16 + elz, t); // 第10波：编辑回放登记/注销
    notifyGeology(c.cx * 16 + elx, ey, c.cz * 16 + elz, AIR, t); // 第15波：生长件读档回放登记
    if (t > 255 && !isExtGridBlock(t)) {
      // 非整格 ext 状态件（楼梯/活塞/轨道等）：旁表记录（D463 既有语义收窄后的保留段）
      if (!c.ext) c.ext = new Map<number, number>();
      c.ext.set(i, t);
      data[i] = 0;
      const y = (i / 256) | 0, rest = i - y * 256, lz = (rest / 16) | 0, lx = rest - lz * 16;
      extCellRegister(c.cx * 16 + lx, y, c.cz * 16 + lz, t);
    } else {
      // u8 方块与整格 ext 方块（EXT_GRID）：直接落数据区（第0波主通道）
      if (c.ext) {
        if (c.ext.delete(i)) {
          const y = (i / 256) | 0, rest = i - y * 256, lz = (rest / 16) | 0, lx = rest - lz * 16;
          extCellUnregister(c.cx * 16 + lx, y, c.cz * 16 + lz);
        }
      }
      data[i] = t;
    }
  }
}
/** 已加载区块的每列最高方块表；未加载返回 null（不触发按需生成）。
 *  降水遮挡等只读查询用这个入口，避免为远处列提前生成区块。 */
export function columnTops(cx: number, cz: number): Int16Array | null {
  const c = chunks.get(ckey(cx, cz));
  return c && c.tops ? c.tops : null;
}
/** 区块数据是否已加载（不触发按需生成）。周期轮询（红石比较器容器读数、信标增益）在
 *  调用 getBlock 之前用它门控：getBlock 对 data=null 的区块仍会同步重建（数毫秒/次），
 *  远处残留登记每拍读一次即可击穿帧预算。 */
export function isChunkDataLoaded(cx: number, cz: number): boolean {
  return !!chunks.get(ckey(cx, cz))?.data;
}
/* 供「不能新增 world 命名导入」的模块（redstone.ts：node 契约以桩替换 world，缺导出会让
 * 整批契约打包失败）经 globalThis 取用，模式同 __mcSignRemoved / __mcNotifyPistonPower。 */
(globalThis as Record<string, unknown>).__mcChunkDataLoaded = isChunkDataLoaded;
/* —— getBlock 的同步重建边界 ——
 * getBlock 是纯读接口，但过去每次未命中都会走 getChunk：数据已被远景内存管理释放的区块
 * 会被读操作重新生成（噪声 + 结构盖章 + computeTops + 作物扫描，单块数毫秒），远处实体/登记
 * 表的一次查询即可在渲染帧里触发链式重建。这里保留「从未生成过的坐标按需生成」的既有语义
 * （自动测试与交互依赖任意坐标可读），只对「曾经存在、数据已释放」且远离玩家的区块返回 AIR：
 * 玩家回到附近时由 updateChunks 的正常流送路径重建（core 区同步兜底不变）。 */
let syncGenCx = 0, syncGenCz = 0, syncGenAnchored = false;
const SYNC_REBUILD_RADIUS = 8; // 区块（128 格）
/** 流送层每帧以玩家所在区块更新锚点；未设置时保持旧的全量按需生成语义。 */
export function setSyncGenAnchor(cx: number, cz: number): void {
  syncGenCx = cx; syncGenCz = cz; syncGenAnchored = true;
}
export function getBlock(x: number, y: number, z: number): number {
  if (y < 0) return BEDROCK;
  if (y >= H) return AIR;
  const cx = x >> 4, cz = z >> 4;
  let c = chunks.get(ckey(cx, cz));
  if (!c) {
    c = getChunk(cx, cz); // 从未生成：保持按需生成（物理到达/自动测试同语义）
  } else if (!c.data) {
    if (syncGenAnchored && Math.max(Math.abs(cx - syncGenCx), Math.abs(cz - syncGenCz)) > SYNC_REBUILD_RADIUS) return AIR;
    c = getChunk(cx, cz); // 数据已释放但玩家在附近：同步重建（物理兜底）
  }
  const i = ((x & 15)) + ((z & 15)) * 16 + y * 256;
  const ex = c.ext;
  if (ex) { const e = ex.get(i); if (e !== undefined) return e; } // 非整格 ext 状态件（旁表，D463）
  return requireChunkData(c)[i];
}
/* —— R9：批量建造会话（/fill、/clone）——
 * 逐格 setBlock 的两笔重复开销是「整列列顶/列底重算」与「3×3 区域光照重算」：
 * 前者每次编辑都要从格位向下扫到列底，后者每次编辑要装配 9 个区块的数据。
 * 批量期间把这两项推迟到收尾：每个被碰区块只算一次列摘要，只有「非光照中性」的区块才重算光照
 * （光照中性 = 旧格与新格都是整格不透明、且都不发光 → 天空光/方块光分布逐位不变）。
 * 其余语义逐格保留：ext 旁表、依附级联、chunkEdits 回放、存档脏标记、刷怪笼/地质/告示牌/楼梯/轨道/流体/作物/红石登记。 */
let batchDepth = 0;
const batchChunks = new Set<Chunk>();
const batchLightChunks = new Set<number>();
const lightNeutralEdit = (a: number, b: number): boolean => lightBlocks(a) && lightBlocks(b) && EMISSION[a] === 0 && EMISSION[b] === 0;

export function beginBlockBatch(): void {
  if (batchDepth++ === 0) { batchChunks.clear(); batchLightChunks.clear(); }
}
export function endBlockBatch(): void {
  if (batchDepth === 0) return;
  if (--batchDepth > 0) return;
  // 1) 每个被碰区块的列顶/列底一次性重算（原先每格扫全列）
  for (const ch of batchChunks) computeTops(ch);
  // 2) 非光照中性区块：整区重算一次（relightRegion 自身覆盖 3×3，跨区块边界一并修正）
  for (const k of batchLightChunks) {
    const [cx, cz] = ckeyDecode(k);
    const changed = relightRegion(cx, cz);
    for (const ch of changed) {
      ch.meshVer = (ch.meshVer || 0) + 1;
      if (!batchChunks.has(ch)) markChunkDirty(ch.cx, ch.cz, false);
    }
  }
  // 3) 被碰区块统一标脏（强制：即使尚未建网格也要在下次建网格时带上新数据）
  for (const ch of batchChunks) markChunkDirty(ch.cx, ch.cz, true);
  batchChunks.clear();
  batchLightChunks.clear();
}

export function setBlock(x: number, y: number, z: number, t: number): void {
  if (y < 1 || y >= H) return;
  const cx = x >> 4, cz = z >> 4;
  const k = ckey(cx, cz);
  const c = getChunk(cx, cz);
  const i = ((x & 15)) + ((z & 15)) * 16 + y * 256;
  const data = requireChunkData(c);
  const oldExt = c.ext ? c.ext.get(i) : undefined;
  const old = oldExt !== undefined ? oldExt : data[i];
  if (old === t) return;
  // CR-02：首次实时编辑前留一份纯生成底图（含存档层回放、不含本次改动）；释放入缓存只缓存这份底图。
  if (c.baseData === undefined) c.baseData = data.slice();
  if (t > 255 && !isExtGridBlock(t)) {
    // 非整格 ext 状态件：旁表记录；数据区写 AIR（不进区块网格/光照/wasm，边界见日志）
    if (!c.ext) c.ext = new Map<number, number>();
    c.ext.set(i, t);
    data[i] = 0;
    extCellRegister(x, y, z, t); // 第0波：增量登记（周期对账不再全扫 chunks.values()）
  } else {
    // u8 方块与整格 ext 方块（EXT_GRID）：直接落 u16 数据区（网格/光照/AO 主通道）
    if (c.ext && c.ext.delete(i) && oldExt !== undefined) extCellUnregister(x, y, z);
    data[i] = t;
  }
  c.farColumns = undefined;
  notifySpawnerBlock(x, y, z, old, t); // 第10波：刷怪笼登记/注销（登记制，零周期扫描）
  notifyGeology(x, y, z, old, t); // 第15波：紫水晶母岩/滴水石锥生长登记
  // 第15波：告示牌被替换/移除时清理文字记录（signs.ts 注册的全局钩子，避免 world ↔ signs 循环导入）
  if (isAnySign(old) && t !== old) {
    const onSignRemoved = (globalThis as Record<string, unknown>).__mcSignRemoved as ((x: number, y: number, z: number) => void) | undefined;
    if (onSignRemoved) onSignRemoved(x, y, z);
  }
  // 楼梯被替换/移除时清理朝向侧表（redstone_ext 注册的全局钩子；对非楼梯格是 delete-miss，无害）
  if (t !== old) {
    const onStairDrop = (globalThis as Record<string, unknown>).__mcStairFacingDrop as ((x: number, y: number, z: number) => void) | undefined;
    if (onStairDrop) onStairDrop(x, y, z);
  }
  // 记录玩家编辑：区块数据被远景内存管理释放后，重建时会回放这些修改
  let em = chunkEdits.get(k);
  if (!em) { em = new Map<number, number>(); chunkEdits.set(k, em); }
  em.set(i, t);
  markSaveDirty(); // 玩家编辑：置存档脏标记（30s 定时器/页面隐藏时统一序列化）
  snapshotChunkData(cx, cz, data); // 同步回退侧缓存同步更新（有界，见 recentChunkData 注释）
  // 维护每列最高方块（远景 LOD 依赖）
  const ti = (x & 15) + (z & 15) * 16;
  if (batchDepth > 0) {
    // 批量：列摘要推迟到 endBlockBatch 统一重算（逐格扫全列是 O(列高)，占 fill 的主要成本）
    batchChunks.add(c);
  } else {
    if (!c.tops || !c.topType || !c.bots || !c.botType) computeTops(c);
    const tops = c.tops;
    const topType = c.topType;
    const bots = c.bots;
    const botType = c.botType;
    if (!tops || !topType || !bots || !botType) throw new Error('chunk summary unavailable');
    if (t !== AIR && y >= tops[ti]) {
      // Replacing a block at the current top must update topType as well; the
      // old strict comparison left the far LOD showing the removed material.
      tops[ti] = y; topType[ti] = t;
      if (y > c.maxY) c.maxY = y;
    }
    else if (t === AIR && y === tops[ti]) {
      let yy = y - 1;
      while (yy > 0 && data[(x & 15) + (z & 15) * 16 + yy * 256] === AIR) yy--;
      tops[ti] = yy; topType[ti] = data[(x & 15) + (z & 15) * 16 + yy * 256];
      c.maxY = 0;
      for (let q = 0; q < tops.length; q++) if (tops[q] > c.maxY) c.maxY = tops[q];
    }
    // 维护列底（远景悬浮巨构侧壁/底面依赖）
    if (tops[ti] > 0) {
      let yb = tops[ti] - 1;
      while (yb > 0 && data[(x & 15) + (z & 15) * 16 + yb * 256] !== 0) yb--;
      bots[ti] = (yb > 0 && data[(x & 15) + (z & 15) * 16 + yb * 256] === 0) ? yb + 1 : 0;
      botType[ti] = bots[ti] > 0 ? (data[(x & 15) + (z & 15) * 16 + bots[ti] * 256] || topType[ti]) : 0;
    } else { bots[ti] = 0; botType[ti] = 0; }
  }
  // 放置方块抬高区块最高点时，扩容稀疏光照数组（保留旧内容——增量光照需要编辑前解）
  if (t !== AIR && y >= c.maxY) {
    const need = 256 * Math.min(H, c.maxY + 2);
    if (!c.light || c.light.length < need) {
      const nl = new Uint8Array(need);
      if (c.light) nl.set(c.light);
      c.light = nl;
    }
  }
  // 挖掉方块时，依附物失去支撑一并破坏（植物 / 顶置火把 / 墙式火把 / 红石元件）
  if (t === AIR) {
    // R83：传送门框架被破坏 → 相邻门体级联熄灭（6 邻找门体后按连通面收集）。
    if (isPortalFrameBlock(old)) {
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
        const nx = x + dx, ny = y + dy, nz = z + dz;
        if (getBlock(nx, ny, nz) !== PORTAL_GATE) continue;
        for (const [gx, gy, gz] of collectPortalGates(getBlock, nx, ny, nz)) setBlock(gx, gy, gz, AIR);
      }
    }
    if (y + 1 < H) {
      const above = data[(x & 15) + (z & 15) * 16 + (y + 1) * 256];
      if (isPlant(above) || above === TORCH || isRedstoneDetail(above)) setBlock(x, y + 1, z, AIR);
    }
    if (getBlock(x + 1, y, z) === TORCH_PX) setBlock(x + 1, y, z, AIR);
    if (getBlock(x - 1, y, z) === TORCH_NX) setBlock(x - 1, y, z, AIR);
    if (getBlock(x, y, z + 1) === TORCH_PZ) setBlock(x, y, z + 1, AIR);
    if (getBlock(x, y, z - 1) === TORCH_NZ) setBlock(x, y, z - 1, AIR);
    // R85：依附型 ext 植物（蘑菇/海带/可可果/竹/洞穴藤蔓）支撑消失 → 级联移除。
    // ext 方块位于旁表，上面的 u8 data 判定看不到它们，必须经 getBlock 读取；
    // 只在方块被移除时检查 6 邻（非热路径），每格至多 6 次 Map 查询，与既有火把判定同阶。
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      const nt = getBlock(nx, ny, nz);
      if (isWave7AttachedPlant(nt) && !attachedPlantSupportOk(getBlock, nx, ny, nz, nt)) setBlock(nx, ny, nz, AIR);
      // 第15波：梯子/墙面告示牌/悬挂牌/滴水石锥失去依附 → 同通道级联移除
      if (isW15Attached(nt) && !w15SupportOk(getBlock, nx, ny, nz, nt)) setBlock(nx, ny, nz, AIR);
    }
  }
  // 纯植物变动不影响光照；耕地湿度变化（同为不透明块）也不影响；其余情况更新 3x3 区域光照
  // 增量路径（wasm + 区块已有光照解）：局部 delta BFS；否则全量重算
  const lx = x & 15, lz = z & 15;
  c.meshVer = (c.meshVer || 0) + 1; // worker 网格结果版本号：编辑使在途结果过期（亦是 worker 数据缓存版本）
  if (batchDepth > 0) {
    // 批量：光照推迟到 endBlockBatch（按区块重算一次）。只有非光照中性的编辑才需要重算。
    batchChunks.add(c);
    if (!lightNeutralEdit(old, t)) batchLightChunks.add(k);
  } else {
    // 纯植物变动不影响光照；耕地湿度变化（同为不透明块）也不影响；其余情况更新 3x3 区域光照
    // 增量路径（wasm + 区块已有光照解）：局部 delta BFS；否则全量重算
    const lightInert = ((isPlant(t) && (old === AIR || isPlant(old))) || (t === AIR && isPlant(old)) || (isFarmland(t) && isFarmland(old)))
      && !isGlowVine(t) && !isGlowVine(old) && t !== SOUL_FIRE && old !== SOUL_FIRE
      && !isEndRod(t) && !isEndRod(old); // R85 洞穴藤蔓 14 / R83 灵魂火 10 / 第12波末地烛 14——发光植物例外，必须重算光照
    let changed: Set<Chunk> | null = null;
    if (!lightInert || !c.light) {
      const W = getW();
      if (W && c._lit === true) changed = relightBlockDelta(cx, cz, x, y, z);
      else changed = relightRegion(cx, cz);
    }
    // —— 重建批处理：标记脏区块，帧末（updateChunks 开头）统一 flush ——
    // 同帧多次编辑（挖放连击/依附物连锁/爆炸）每个受影响区块只重建一次
    markChunkDirty(cx, cz, true);
    if (changed) {
      for (const ch of changed) {
        ch.meshVer = (ch.meshVer || 0) + 1; // 光照被增量更新波及：worker 缓存同步失效
        if (ch !== c && (ch.mesh || ch.wmesh)) markChunkDirty(ch.cx, ch.cz, false);
      }
    } else {
      if (lx === 0) markChunkDirty(cx - 1, cz, false); if (lx === 15) markChunkDirty(cx + 1, cz, false);
      if (lz === 0) markChunkDirty(cx, cz - 1, false); if (lz === 15) markChunkDirty(cx, cz + 1, false);
    }
  }
  notifyRails(x, y, z, old, t); // 轨道形状重排（D466：自身与四邻按新连接重排；早退防级联）
  // 简化流体调度：玩家改动波及液体时入队（帧末 updateFluid 按预算处理，仍走本函数的脏网格批处理）
  notifyFluid(x, y, z, old, t);
  // 耕地/作物登记（湿度变化与生长阶段推进都走 setBlock，tick 集合持续有效）
  notifyCrops(x, y, z, old, t);
  // 红石网络登记（元件增删/依附方块变化 → 帧内按预算重算供电与元件状态）
  notifyRedstone(x, y, z, old, t);
}
// —— 脏区块集合：true=强制重建（编辑中心区块，即使尚无网格）；false=仅已建网格时重建 ——
export const dirtyMeshes = new Map<number, boolean>();
function markChunkDirty(cx: number, cz: number, force: boolean): void {
  const k = ckey(cx, cz);
  if (force || !dirtyMeshes.has(k)) dirtyMeshes.set(k, force);
}
// 帧末统一重建（mesher.updateChunks 每帧调用；保持在 delta_light 即时更新之后，光照始终正确）
export function flushDirtyMeshes(maxMs = Infinity): void {
  if (!dirtyMeshes.size) return;
  const started = performance.now();
  for (const [k, force] of dirtyMeshes) {
    if (performance.now() - started >= maxMs) break;
    dirtyMeshes.delete(k);
    const c = chunks.get(k);
    if (!c || !c.data) continue; // 已卸载/数据已释放
    if (!force && !c.mesh && !c.wmesh) continue;
    buildChunkMesh(c);
  }
}
