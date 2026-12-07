import { FANTASY_WORLD, detailedMeshRadius } from './config';
/* Worker 池与流送调度：gen（地形+结构+tops）与 mesh（网格属性）移出主线程
 * - 主线程保留同步回退（getChunk / buildChunkMesh）：worker 未就绪或结果未及时到达时照旧工作
 * - 网格结果带版本号：编辑使版本变化时丢弃过期结果
 * - mesh/light 派发按 per-worker 缓存版本（w._cver）只传过期的 3×3 槽位数据，
 *   未过期的由 worker 本地缓存补齐 —— 消除每次派发克隆 9×区块数据+光照（≈1.2-2.4MB）的拷贝风暴
 * - 全量补光（relightRegion）同样移入 worker（light 消息）；在途超时或无 worker 时主线程同步回退
 * - 派发按 per-worker 在途请求数选最空闲 worker（占用跟踪；计数相同回退轮询），失败/超时路径均不泄漏计数
 * - genDone 泵的补光+网格上限自适应：按泵调用间隔的帧时长 EMA 在 [1,6] 间缩放（60fps ≈ 基准值）
 * - 传输全部走 transferable（零拷贝移交）
 */
import { applyChunkEdits, chunks, ckey, getChunk, registerChunkExtCells } from './world';
import { stampWorldgenExt } from './extworldgen';
import { terrainMeshPoolStats } from './mesh_pool';
import type { Chunk } from './chunktypes';
import { buildChunkMesh, markFarDirty, applyMeshResult } from './mesher';
import { relightRegion } from './lighting';
import { applyExtLightPostPass } from './wave19_light';
import { player } from './player';
import { computeTops } from './worldgen';
import { frameNo } from './frame_clock';

const hc = navigator.hardwareConcurrency || 4;
const deviceMemory = Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) || 0;
const memoryCap = deviceMemory > 0 && deviceMemory <= 2 ? 1 : deviceMemory > 0 && deviceMemory <= 4 ? 2 : 4;
const NUM = Math.min(memoryCap, Math.max(1, hc - 1));

export const stream = {
  ready: false,
  workers: [] as StreamWorker[],
  inflightGen: new Set<number>(),
  meshVer: new Map<number, number>(), // 数值区块键 → 派发时的版本
  genDone: [] as number[],            // gen 完成、待补光+网格的近景区块（数值区块键）
  meshQueue: [] as number[],          // 网格派发失败（邻域未就绪）的重试队列
  meshQueued: new Set<number>(),
  lightPending: new Map<number, { w: StreamWorker, t: number, vers: number[] }>(), // 数值区块键 → 在途 worker 补光请求
  lightOwner: new Map<number, StreamWorker>(), // 数值区块键 → 已持有该区块 3×3 邻域的 worker（网格请求优先复用，避免重发数据）
  meshFlight: new Map<number, MeshFlightEntry>(), // 数值区块键 → 在途网格请求（版本 + 派发时 9 槽邻域版本快照）
  retiredGen: new Set<number>(), // 已被 sweep 注销成员资格的区块键：迟到 gen 回包不得复活
  stats: {
    gen: 0, mesh: 0, dropped: 0, stale: 0,
    transferBytes: 0, transferBuffers: 0,
    // —— 按消息类型分账（归因：流送段到底是谁在搬字节）——
    // transferBytes*：主线程 → worker 的 transferable 负载（gen 不带负载，恒为 0）
    // replyBytes*：worker → 主线程 的回包负载（gen 的地形数据是大头）
    // stale*Slots：3×3 邻域 9 槽里「必须重发」的槽位数（data=区块数据, light=光照）
    // fullPayload：9 个数据槽全部重发的派发次数（= 完全没命中 worker 缓存）
    transferBytesByType: { gen: 0, light: 0, mesh: 0 },
    transferBuffersByType: { gen: 0, light: 0, mesh: 0 },
    replyBytesByType: { gen: 0, light: 0, mesh: 0 },
    replyBuffersByType: { gen: 0, light: 0, mesh: 0 },
    staleDataSlotsByType: { gen: 0, light: 0, mesh: 0 },
    staleLightSlotsByType: { gen: 0, light: 0, mesh: 0 },
    fullPayloadByType: { gen: 0, light: 0, mesh: 0 },
    // 邻域亲和路由：选中 worker 在派发时已持有的邻域槽位数（合计）/ 命中全部 9 槽的次数
    affinityHeld: { gen: 0, light: 0, mesh: 0 },   // 选中 worker 已持有的邻域槽位数（合计）
    affinityPicks: { gen: 0, light: 0, mesh: 0 },   // 亲和选择次数（分母：affinityHeld / affinityPicks = 平均命中槽位）
    affinityFull: { gen: 0, light: 0, mesh: 0 },    // 命中全部 9 槽（= 本次零重发）的次数
    meshRedundant: 0,  // 同一版本的网格请求已在途时仍被再次派发的次数（= 被跳过的重复派发）
    relightFallback: 0,  // 主线程同步补光兜底次数（worker 不可用 / 在途超时）
    meshFail: 0,   // worker 建网失败（wasm 容量超限）→ 主线程兜底次数
    meshEmpty: 0,  // worker 返回零面网格 → 主线程用最新邻域重建次数
    meshRetry: 0,  // worker 缓存失步 → 重派次数
    lightRetry: 0, // worker 缓存失步（补光）→ 重派次数
    dispatches: { gen: 0, mesh: 0, light: 0 },
  }, // stale = 过期结果丢弃数（getter staleDiscards()）
};

let rr = 0; // 平局轮询指针（在途计数相同时保持轮询公平性）

interface StreamRequest {
  type: 'gen' | 'mesh' | 'light';
  cx: number;
  cz: number;
}
type DispatchMessage = StreamRequest & Record<string, unknown>;
interface StreamWorker extends Worker {
  _cver: Map<number, number>; // 数值区块键 → worker 本地缓存的数据版本
  _lver: Map<number, number>; // 数值区块键 → worker 本地缓存的光照版本（与数据版本分开跟踪）
  _inflight: number;
  _nextRid: number;
  _pending: Map<number, number>;
  _requests: Map<number, StreamRequest>;
  _dead?: boolean;
}
/** 在途网格请求记账：ver = 派发时目标区块 meshVer；vers = 派发时 3×3 邻域各槽版本快照。
 *  回包时除目标版本外再校验邻域版本，丢弃邻域已变化的陈旧网格（与 light 回包同语义）。 */
interface MeshFlightEntry { ver: number; vers: number[]; }

/* —— 网格回包排队：几何写入按帧时间预算消化 ——
 * 回包在 worker 消息回调里同步应用时，一帧内涌入多个回包就会把主线程顶穿
 * （2K 实测同帧 2 个以上回包 → 这一帧 22.2ms，正好丢一次 vsync）。
 * 改成：回调里只做记账（释放在途、删在途表、字节归因）并入队；
 * 邻域版本校验 + applyMeshResult 由 pumpMeshReplies 在流送预算内逐条消化。
 * 这样派发可以放开（飞行时不再整片近景缺网格），而单帧成本仍有上界。 */
type MeshOkMessage = Extract<WorkerMessage, { type: 'mesh'; fail?: false }>;
const meshReplies: Array<{ w: StreamWorker; m: MeshOkMessage; vers?: number[] }> = [];
const MESH_REPLY_MAX = 48;
type WorkerMessage =
  | { type: 'ready' }
  | { type: 'initfail'; err?: string }
  | { type: 'evict'; keys: number[] }
  | { type: 'gen'; rid: number; cx: number; cz: number; maxY: number; data: ArrayBuffer; tops: ArrayBuffer; topType: ArrayBuffer; bots: ArrayBuffer; botType: ArrayBuffer }
  | { type: 'mesh'; rid: number; cx: number; cz: number; fail: true; err?: string }
  | { type: 'mesh'; rid: number; cx: number; cz: number; fail?: false; pos: ArrayBuffer; shade: ArrayBuffer; skyl: ArrayBuffer; blockl: ArrayBuffer; uv: ArrayBuffer; ind: ArrayBuffer; wpos: ArrayBuffer; wshade: ArrayBuffer; wskyl: ArrayBuffer; wblockl: ArrayBuffer; wuv: ArrayBuffer; wind: ArrayBuffer }
  | { type: 'light'; rid: number; cx: number; cz: number; fail: true; err?: string }
  | { type: 'light'; rid: number; cx: number; cz: number; fail?: false; hmax: number; light: ArrayBuffer[]; emit: ArrayBuffer };

// —— 在途请求计账：每个消息带独立 rid，迟到回复不会错误释放新请求 ——
// 泄漏防护：worker 出错清零；悬挂请求由 pruneStale 按 5s 时限剪除。
const INFLIGHT_STALE_MS = 5000;
function requeueRequest(w: StreamWorker, rid: number) {
  const req = w._requests?.get(rid);
  if (!req) return;
  if (req.type === 'gen') {
    stream.inflightGen.delete(ckey(req.cx, req.cz));
  } else if (req.type === 'mesh') {
    const key = ckey(req.cx, req.cz);
    stream.meshFlight.delete(key);
    const c: Chunk | undefined = chunks.get(key);
    if (c) { c.meshDispatched = undefined; meshQueuePush(key); }
  } else if (req.type === 'light') {
    const key = ckey(req.cx, req.cz);
    const pend = stream.lightPending.get(key);
    if (pend?.w === w) {
      stream.lightPending.delete(key);
      const c: Chunk | undefined = chunks.get(key);
      if (c && !c.light && !stream.genDone.includes(key)) stream.genDone.push(key);
    }
  }
}
function expireRequest(w: StreamWorker, rid: number) {
  if (!w._pending?.delete(rid)) return;
  requeueRequest(w, rid);
  w._requests?.delete(rid);
  if (w._inflight > 0) w._inflight--;
}
function pruneStale(w: StreamWorker) {
  const now = Date.now();
  const p = w._pending as Map<number, number> | undefined;
  if (!p) return;
  for (const [rid, started] of p) if (now - started > INFLIGHT_STALE_MS) expireRequest(w, rid);
}
/** 每帧泵入口剪除所有 worker 的悬挂请求：pruneStale 此前只在选 worker 时触发，
 *  worker 静默丢消息后，inflightGen/meshFlight/lightPending 记账会滞留到下一次派发选工。 */
function pruneAllStale(): void {
  for (const w of stream.workers) pruneStale(w);
}
function dispatch(w: StreamWorker, msg: DispatchMessage, transfer?: ArrayBuffer[]) {
  const rid = w._nextRid++;
  w._inflight = (w._inflight | 0) + 1;
  (w._pending || (w._pending = new Map<number, number>())).set(rid, Date.now());
  w._requests.set(rid, msg);
  const transferBytes = transfer ? transfer.reduce((sum, buffer) => sum + buffer.byteLength, 0) : 0;
  try {
    const payload = { ...msg, rid };
    if (transfer) w.postMessage(payload, transfer); else w.postMessage(payload);
    stream.stats.transferBytes += transferBytes;
    stream.stats.transferBuffers += transfer?.length || 0;
    if (msg.type === 'gen' || msg.type === 'mesh' || msg.type === 'light') {
      stream.stats.dispatches[msg.type]++;
      // 按类型分账：主线程 → worker 的负载体积（归因 light/mesh 各自占比）
      stream.stats.transferBytesByType[msg.type] += transferBytes;
      stream.stats.transferBuffersByType[msg.type] += transfer?.length || 0;
    }
  } catch (e) {
    releaseInflight(w, rid); // postMessage 失败（序列化异常等）：立即回退计数
    throw e;
  }
  return rid;
}
// 回包字节记账（worker → 主线程）：按类型累加 transferable 体积（gen 的地形数据是大头）
function countReplyBytes(type: 'gen' | 'light' | 'mesh', bufs: ArrayBuffer[]) {
  let bytes = 0;
  for (const b of bufs) bytes += b.byteLength;
  stream.stats.replyBytesByType[type] += bytes;
  stream.stats.replyBuffersByType[type] += bufs.length;
}
function releaseInflight(w: StreamWorker, rid: number) {
  const p = w._pending as Map<number, number> | undefined;
  if (!p || !p.delete(rid)) return; // late/duplicate reply
  w._requests?.delete(rid);
  if (w._inflight > 0) w._inflight--;
}
function resetInflight(w: StreamWorker) { w._inflight = 0; w._pending.clear(); w._requests.clear(); }
function retireWorker(w: StreamWorker) {
  if (w._dead) return;
  w._dead = true;
  if (w._pending) for (const rid of Array.from(w._pending.keys())) {
    requeueRequest(w, rid as number);
  }
  resetInflight(w);
  for (const key of w._cver?.keys?.() || []) w._cver.delete(key);
  const i = stream.workers.indexOf(w);
  if (i >= 0) stream.workers.splice(i, 1);
  stream.ready = stream.workers.length > 0;
}

export function initStream(seed: number, sea: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof Worker === 'undefined') { resolve(false); return; }
    let readyN = 0, failN = 0, finished = false;
    const done = () => { if (finished) return; finished = true; stream.ready = readyN > 0; resolve(stream.ready); };
    for (let i = 0; i < NUM; i++) {
      const w = new Worker(new URL('./wasm/worker.ts', import.meta.url), { type: 'module' }) as StreamWorker;
      w._cver = new Map<number, number>(); // 该 worker 本地缓存已持有的区块版本（数值区块键 → meshVer）
      w._lver = new Map<number, number>(); // 该 worker 本地缓存已持有的光照版本（与数据版本分开）
      w._inflight = 0; w._nextRid = 1; w._pending = new Map<number, number>(); w._requests = new Map<number, StreamRequest>();
      w.onerror = () => { const wasReady = stream.workers.includes(w); retireWorker(w); if (!wasReady) failN++; if (readyN + failN === NUM) done(); }; // worker 出错即视为不可用：清零计数防泄漏
      w.onmessage = (e: MessageEvent<WorkerMessage>) => onWorkerMessage(w, e.data);
      w.onmessageerror = () => { const wasReady = stream.workers.includes(w); retireWorker(w); if (!wasReady) failN++; }; // 回复反序列化失败：请求结果丢失，清零交由后续派发重平衡
      w.postMessage({ type: 'init', seed, sea, fantasy: FANTASY_WORLD });
      // ready 信号异步到达
      const waitReady = (ev: MessageEvent) => {
        if (ev.data.type === 'ready') { readyN++; stream.workers.push(w); w.removeEventListener('message', waitReady); if (readyN + failN === NUM) done(); }
        else if (ev.data.type === 'initfail') { failN++; w.removeEventListener('message', waitReady); if (readyN + failN === NUM) done(); }
      };
      w.addEventListener('message', waitReady);
    }
    // 兜底：worker 迟迟不响应（虚拟时间/环境异常）时无条件放行——readyN>0 则用 worker，否则走同步回退
    // （超时路径本身不派发任何请求：未就绪 worker 不在 stream.workers 中、计数为 0，无需释放）
    setTimeout(() => done(), 3000);
  });
}

function idleWorker(): StreamWorker | null {
  // 最少在途请求优先（占用跟踪）：挑当前未回复请求数最小的 worker，长任务不再砸向同一下一个轮询目标；
  // 计数相同时按 rr 游标取轮询序首个，保持原有公平性。选取前先剪除悬挂请求（见 pruneStale）。
  const n = stream.workers.length;
  if (!n) return null;
  let best: StreamWorker | null = null, bestN = Infinity;
  for (let i = 0; i < n; i++) {
    const w = stream.workers[(rr + i) % n];
    if (!w) continue;
    pruneStale(w);
    const infl = w._inflight | 0;
    if (infl < bestN) { bestN = infl; best = w; }
  }
  rr++;
  return best;
}

// —— 邻域亲和路由（减少邻域数据重发）——
// 归因实测（fly 4s 窗口净增量）：main→worker 负载 light 14.7MB / mesh 40.0MB，
// mesh 每派发平均重发 2.2 个数据槽 + 2.0 个光照槽。根因不是「light 被随机打散」，
// 而是「mesh 请求被派给不持有该邻域的 worker」：lightOwner 只在该 worker 空闲时才
// 会被选中，否则退回 idleWorker() 随机轮询 → 刚算完补光的 worker 手握邻域数据，
// 网格却发给别人 → 整片 3×3 邻域重发（数据 ~36KB/块 + 光照 ~18KB/块）。
// 现按「已持有且版本一致的邻域槽位数」选 worker：命中越多 → 本次需要重发的越少。
const AFFINY_WEIGHT = 2; // 每个在途请求折算成多少个「已缓存槽位」：缓存命中优先，但不让单个 worker 排长队

interface NbEntry { key: number; ver: number; hasData: boolean; }

/** 3×3 邻域快照（键 + 当前版本 + 是否有数据）：亲和评分用。
 *  复用 9 槽 scratch（主循环单线程；评分消费完即失效，不跨帧持有）。 */
const _nbScratch: NbEntry[] = Array.from({ length: 9 }, () => ({ key: 0, ver: 0, hasData: false }));
function neighborhoodSnapshot(cx: number, cz: number): NbEntry[] {
  let i = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const key = ckey(cx + dx, cz + dz);
    const ch = chunks.get(key);
    const e = _nbScratch[i++];
    e.key = key; e.ver = ch?.meshVer || 0; e.hasData = !!ch?.data;
  }
  return _nbScratch;
}

/** worker 在该邻域里「已持有且版本一致」的槽位数（= 本次无需重发的槽位） */
function heldSlots(w: StreamWorker, nb: NbEntry[]): number {
  let n = 0;
  for (const e of nb) {
    if (!e.hasData) continue;
    if ((w._cver.get(e.key) ?? -1) === e.ver) n++;
  }
  return n;
}

/** 邻域亲和选择：按「已缓存槽位数 − 队列深度折算」打分选 worker。
 *  - 缓存命中越多 → 本次需要重发的邻域数据越少（省主线程 memcpy + 传输）
 *  - 在途请求越多 → 该 worker 排队越久（会拖慢区块上线）→ 按 AFFINY_WEIGHT 折价
 *  prefer（如 lightOwner：刚做完该区块补光的 worker）同分时优先。 */
function pickAffinityWorker(c: Chunk, type: 'mesh' | 'light', prefer?: StreamWorker | null): StreamWorker | null {
  const ws = stream.workers;
  const n = ws.length;
  if (!n) return null;
  for (const w of ws) pruneStale(w); // 剪除悬挂请求（在途计数失真会让打分失真）
  const nb = neighborhoodSnapshot(c.cx, c.cz);
  let best: StreamWorker | null = null, bestScore = -Infinity, bestSlots = -1, bestInfl = Infinity;
  for (let i = 0; i < n; i++) {
    const w = ws[(rr + i) % n];
    if (!w) continue;
    const infl = w._inflight | 0;
    const slots = heldSlots(w, nb);
    const score = slots - AFFINY_WEIGHT * infl;
    let win: boolean;
    if (best === null) win = true;
    else if (score !== bestScore) win = score > bestScore;
    else if (w === prefer && best !== prefer) win = true;
    else if (w !== prefer && best !== prefer) win = slots > bestSlots || (slots === bestSlots && infl < bestInfl);
    else win = false;
    if (win) { best = w; bestScore = score; bestSlots = slots; bestInfl = infl; }
  }
  rr++;
  if (!best) return idleWorker();
  stream.stats.affinityHeld[type] += bestSlots;
  stream.stats.affinityPicks[type]++;
  if (bestSlots >= 9) stream.stats.affinityFull[type]++;
  return best;
}

// —— 请求入口（updateChunks 每帧调用；内部限速） ——
export function requestGen(cx: number, cz: number): boolean {
  const key = ckey(cx, cz);
  if (stream.inflightGen.has(key) || chunks.has(key)) return false;
  stream.retiredGen.delete(key); // 重新纳入活跃成员资格：旧代际迟到回包不再受注销标记拦截
  stream.inflightGen.add(key);
  const w = idleWorker();
  if (w) {
    try { dispatch(w, { type: 'gen', cx, cz }); return true; }
    catch { stream.inflightGen.delete(key); return false; }
  }
  stream.inflightGen.delete(key);
  return false; // 无可用 worker：主线程同步路径兜底
}

/* —— 邻域物化预算（每帧）——
   区块数据会被内存回收释放（记录仍在、data === null）。区块网格化需要完整 3×3 邻域，
   缺失时必须在主线程把邻域「复活」（getChunk 会按种子确定性重建 + 回放编辑）。
   旧实现里这一步由主线程建网路径顺带完成（meshWasm 内部 getChunk）；
   近景改走 worker 后若不同步补上，被释放过的邻域会让建网请求永远失败（卡在 mesh 队列）。
   每帧只物化有限块数，避免单帧尖峰。 */
let materializeBudget = 1;
let _speedEma = 0; // 水平速度 EMA（格/秒；只读 player.vel，不写 player/config）
/** 当前水平速度档位因子：1 = 静止/步行，1.25 = 快速移动，1.5 = 极速飞行。 */
function speedFactor(): number {
  return _speedEma > 14 ? 1.5 : _speedEma > 7 ? 1.25 : 1;
}
/** 每帧重置物化预算（主循环每帧调用一次）。
 *  预算按实测水平速度自适应：静止/步行 1 块/帧；快速移动放宽到 2；极速飞行放宽到 3（硬上限）。
 *  邻域物化仍是主线程同步重建，单帧上限封顶防尖峰；墙钟预算由调用方 deadline 另行约束。 */
export function resetStreamBudget(): void {
  const inst = Math.hypot(player.vel.x, player.vel.z);
  _speedEma = _speedEma * 0.85 + inst * 0.15;
  materializeBudget = _speedEma > 14 ? 3 : _speedEma > 7 ? 2 : 1;
}

/** 邻域物化：确保 c 的 3×3 邻域数据都在主线程（记录在但数据已释放的区块在此复活）。
 *  每帧预算受限（materializeBudget）：预算不足 → false → 调用方下帧重试。 */
function materializeNeighborhood(c: Chunk): boolean {
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const ch = chunks.get(ckey(c.cx + dx, c.cz + dz));
    if (ch && ch.data) continue;
    if (materializeBudget <= 0) return false;
    materializeBudget--;
    getChunk(c.cx + dx, c.cz + dz); // 同步重建（数据释放过的区块在此复活）
    if (!chunks.get(ckey(c.cx + dx, c.cz + dz))?.data) return false;
  }
  return true;
}

// 组装 3×3 派发负载：仅发送目标 worker 缓存版本过旧的槽位（数据/光照切片 + transfer）
// type：消息类型（仅用于按类型统计重发槽位数，不影响负载内容）
function buildPayload(c: Chunk, w: StreamWorker, type: 'mesh' | 'light') {
  // 邻域数据齐备（含「记录在但数据已释放」的复活）；预算不足时返回 null → 调用方下帧重试
  if (!materializeNeighborhood(c)) return null;
  const vers: number[] = [], data: (ArrayBuffer | null)[] = [], light: (ArrayBuffer | null)[] = [], my: number[] = [];
  const lightSent: boolean[] = [], lightOk: boolean[] = [];
  const transfer: ArrayBuffer[] = [];
  let staleData = 0, staleLight = 0; // 归因：本次派发里有多少邻域槽位必须重发
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const ch = chunks.get(ckey(c.cx + dx, c.cz + dz));
    if (!ch?.data) return null;
    const k2 = ckey(c.cx + dx, c.cz + dz);
    const cur = ch.meshVer || 0;
    vers.push(cur); my.push(ch.maxY || 0);
    // 数据：版本不一致才重发（体积大：256KB/块）。
    // 光照：**每次都发**（体积小：256×Hmax 字节）——worker 端的缓存条目可能
    // 「有数据但无光照」（主线程当时还没补光），若按版本跳过，光照会永远停在
    // 旧值/空值，worker 用空光照算出「零面」网格 → 区块永远建不出网格。
    // 数据与光照**分开按版本跟踪**（w._cver / w._lver）：
    //   数据 256KB/块 → 版本不一致才重发；
    //   光照 256×Hmax 字节 → 版本不一致才重发（worker 算完光照后本地就有，
    //     随后的建网请求无需再带一遍 → 每次建网省 9×18KB 的拷贝）。
    const dataStale = (w._cver.get(k2) ?? -1) !== cur;
    const lightStale = (w._lver.get(k2) ?? -1) !== cur;
    let lBuf: ArrayBuffer | null = null;
    if (lightStale && ch.light) { lBuf = ch.light.slice().buffer; lightSent.push(true); staleLight++; }
    else lightSent.push(false);
    if (dataStale) staleData++;
    // 派发后 worker 是否持有该槽位的光照：本次发了，或本来就有（版本一致）
    lightOk.push(!lightStale || (lightStale && !!lBuf));
    if (dataStale) {
      // 只发送「用得到的高度」：区块数据是 16×16×512 的 u16（256 KiB），而实际
      // 有方块的高度只有 maxY+1（典型 ~70 层 ≈ 35 KiB）——整块拷贝有 ~7 倍浪费。
      // 每次补光请求要发 3×3 共 9 块，浪费被放大 9 倍（实测占流送段约 2ms/帧）。
      const usedY = Math.min(512, (ch.maxY || 0) + 1);
      const dLen = 256 * usedY;
      const d = (dLen > 0 && dLen < ch.data.length ? ch.data.slice(0, dLen) : ch.data.slice()).buffer;
      data.push(d); transfer.push(d);
      if (lBuf) { light.push(lBuf); transfer.push(lBuf); }
      else light.push(null);
    } else {
      data.push(null);
      if (lBuf) { light.push(lBuf); transfer.push(lBuf); }
      else light.push(null);
    }
  }
  // 归因记账：本次派发的重发槽位数（按类型）
  stream.stats.staleDataSlotsByType[type] += staleData;
  stream.stats.staleLightSlotsByType[type] += staleLight;
  if (staleData >= 9) stream.stats.fullPayloadByType[type]++;
  return { vers, data, light, my, transfer, lightSent, lightOk };
}

export function requestMesh(c: Chunk, id: number) {
  const key0 = ckey(c.cx, c.cz);
  // 同一版本的网格请求已在途 → 跳过重复派发（省一次 worker 建网 + 一次回包 + 一次主线程几何重建）。
  // 编辑会把 meshVer 递增 → 版本不同 → 不会误跳过新版本的请求。
  // 放在最前：跳过路径只花一次 Map 查找 —— 扫描路径每帧会调用本函数很多次。
  const flight0 = stream.meshFlight.get(key0);
  if (flight0 && flight0.ver === (c.meshVer || 0)) {
    stream.stats.meshRedundant = (stream.stats.meshRedundant ?? 0) + 1;
    return true; // 已有在途请求在处理它：视为已受理（不入重试队列）
  }
  // 邻域物化先做：邻域不齐就不必付「亲和评分」的代价（评分要扫 9 槽 × 每个 worker）。
  if (!materializeNeighborhood(c)) return false;
  // 邻域亲和路由：优先复用「已持有该区块 3×3 邻域数据+光照」的 worker（刚做完补光的那个）。
  // 否则网格请求会被派给没有缓存的 worker → 重发 9 块邻域数据（截断后仍 ~315KB/次）
  // + 9 份光照（~165KB/次）—— 实测这是流送段最大的一笔传输开销。
  const owner = stream.lightOwner.get(key0);
  const w = pickAffinityWorker(c, 'mesh', owner && stream.workers.includes(owner) ? owner : null);
  if (!w) return false;
  const p = buildPayload(c, w, 'mesh'); // 3×3 邻域数据必须已在主线程（缺失则本帧跳过，下帧重试）
  if (!p) return false;
  try {
    dispatch(w, { type: 'mesh', id, cx: c.cx, cz: c.cz, ytop: Math.min(512, (c.maxY || 0) + 1),
      vers: p.vers, my: p.my, data: p.data, light: p.light }, p.transfer);
  } catch {
    return false;
  }
  stream.meshFlight.set(key0, { ver: c.meshVer || 0, vers: p.vers.slice() });
  stream.meshVer.set(ckey(c.cx, c.cz), id);
  // 统一登记派发帧号：扫描 / pumpGenDone / 补光回包 / mesh 重试四条派发路径都经本函数，
  // 180 帧主线程兜底与 5s prune 各自独立计时；重派/失败/注销时在对应路径清掉该标记。
  c.meshDispatched = frameNo;
  for (let k = 0; k < p.vers.length; k++) {
    const version = p.vers[k];
    if (version !== undefined) w._cver.set(ckey(c.cx + (k % 3) - 1, c.cz + ((k / 3) | 0) - 1), version);
    // 光照版本单独跟踪：本次带了光照（或 worker 本来就有）→ 记录，后续建网无需再带
    if (p.lightOk[k]) w._lver.set(ckey(c.cx + (k % 3) - 1, c.cz + ((k / 3) | 0) - 1), version);
  }
  return true;
}

// 全量补光派发 worker：'ok' = 已派发；'missing' = 邻域缺失（延后等 worker gen 填充）；
// 'noworker' = 无可用 worker（调用方决定是否同步回退）。
// R42：邻域物化（getChunk 同步生成）是主线程重活——此前每次调用可能同步生成最多 9 个缺失区块
// （单块 2-5ms），流送高峰形成帧尖峰。现限：缺失 > materializeBudget 块 → 'missing' 延后重试。
function requestLight(c: Chunk): 'ok' | 'missing' | 'noworker' {
  if (!stream.workers.length) return 'noworker';
  // 邻域物化先做（每帧有预算；不足 → 'missing' → 下帧重试），再付「亲和评分」的代价
  if (!materializeNeighborhood(c)) return 'missing';
  const w = pickAffinityWorker(c, 'light');
  if (!w) return 'noworker';
  const p = buildPayload(c, w, 'light');
  if (!p) return 'missing';
  try {
    dispatch(w, { type: 'light', id: 0, cx: c.cx, cz: c.cz, vers: p.vers, my: p.my, data: p.data, light: p.light }, p.transfer);
  } catch {
    return 'noworker';
  }
  stream.lightPending.set(ckey(c.cx, c.cz), { w, t: Date.now(), vers: p.vers.slice() });
  for (let k = 0; k < p.vers.length; k++) {
    const version = p.vers[k];
    if (version !== undefined) w._cver.set(ckey(c.cx + (k % 3) - 1, c.cz + ((k / 3) | 0) - 1), version);
    if (p.lightOk[k]) w._lver.set(ckey(c.cx + (k % 3) - 1, c.cz + ((k / 3) | 0) - 1), version);
  }
  return 'ok';
}

/** 近景区块补光（对外入口）：优先 worker；'missing' 时自动为缺失的 3×3 邻域派发生成。
 *  调用方（mesher.ts 的核心区路径）据此决定「派发 / 延后 / 同步回退」。 */
export function requestLightFor(c: Chunk): 'ok' | 'missing' | 'noworker' {
  const r = requestLight(c);
  if (r === 'missing') {
    // 邻域不齐 → 把缺失的邻域排进 gen 队列（worker 填充后本区块下帧可重试）
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const nx = c.cx + dx, nz = c.cz + dz;
      if (!chunks.get(ckey(nx, nz))?.data) requestGen(nx, nz);
    }
  }
  return r;
}

/** 把「已就绪但未补光」的近景区块接入 worker 补光+建网管线（genDone 队列）。 */
export function enqueueGenDone(key: number): void {
  stream.genDone.push(key);
}

// —— 自适应泵预算：按泵调用间隔的帧时长 EMA（≈帧时间）在 [1,6] 间缩放 ——
// 60fps（≈16.7ms）时等于调用方基准值；帧耗时长自动压到 1（护帧预算），宽裕时最多放宽到 6（加速流送）
let _pumpEma = 16.7, _pumpLastT = -1;
const PUMP_REF_MS = 16.7;
function adaptiveLitMax(litMax: number): number {
  // 帧时长 EMA 压预算（护帧）；实测速度档位在封顶内放宽并发（高速飞行待处理区块积压更多）。
  // 墙钟预算仍由 overBudget() 在每个条目之间兜底，本上限只约束泵内条目数。
  const byFrame = litMax * PUMP_REF_MS / Math.max(1, _pumpEma);
  return Math.max(1, Math.min(6, Math.round(byFrame * speedFactor())));
}

// gen 完成队列泵：补光（worker 优先 / 同步回退）→ 网格派发，每帧 ≤ 自适应上限（基准 litMax，1..6）
// R42 性能：同步回退（relightRegion 全量光照 BFS）与 requestLight 的 3×3 邻域物化（getChunk
// 同步生成）都是主线程重活，且此前不受帧预算控制——fresh 流送高峰单帧可烧 10ms+。
// 现以 budgetMs 硬预算约束：超预算一律延后（key 保留回队列，下帧重试），宁慢不卡帧。
export function pumpGenDone(pcx: number, pcz: number, litMax: number, budgetMs: number = 4) {
  const nowT = performance.now();
  if (_pumpLastT >= 0) _pumpEma = _pumpEma * 0.9 + Math.min(100, nowT - _pumpLastT) * 0.1; // 间隔夹紧：暂停/休眠不冲击 EMA
  _pumpLastT = nowT;
  const t0 = nowT;
  pruneAllStale(); // 泵入口先剪除悬挂在途请求，避免陈旧记账挡住后续派发
  const overBudget = () => performance.now() - t0 >= budgetMs;
  const cap = adaptiveLitMax(litMax);
  const done = stream.genDone;
  if (!done.length) return; // 空队列早退：EMA 已更新，省一次空数组分配
  const items = done.slice(); done.length = 0;
  const detailedRadiusSq = detailedMeshRadius() ** 2;
  let lit = 0;
  for (const key of items) {
    const c: Chunk | undefined = chunks.get(key);
    if (!c) continue;
    const d2c = (c.cx - pcx) * (c.cx - pcx) + (c.cz - pcz) * (c.cz - pcz);
    if (d2c > detailedRadiusSq) continue; // 玩家已离开：回到范围时由 pending 扫描重建。
    if (c.mesh || c.wmesh) continue; // 核心区可能已由主线程保底完成，避免重复派发
    if (!c.data) { done.push(key); continue; } // 数据被内存回收释放 → 保留重试（游标 getChunk 会复活）
    if (lit >= cap) { done.push(key); continue; } // 每帧 ≤cap 个补光+派发：防止飞近时补光风暴卡帧
    // —— 全量补光：worker 优先（wasm relight 在 worker 内完成）；在途超时或无 worker 时同步回退 ——
    if (!c.light) {
      const pend = stream.lightPending.get(key);
      if (pend) {
        if (Date.now() - pend.t > 1500 || !stream.workers.includes(pend.w)) {
          stream.lightPending.delete(key);
          for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) pend.w._cver.delete(ckey(c.cx + dx, c.cz + dz));
          if (overBudget()) { done.push(key); continue; } // R42：同步回退重（全量 BFS）——超预算延后到宽裕帧
          stream.stats.relightFallback++; // 归因：主线程同步补光兜底（worker 路径失败）
          relightRegion(c.cx, c.cz); // 主线程同步回退
        } else { done.push(key); lit++; continue; } // 光照在途：下帧再试（占预算防消息风暴）
      } else {
        const lr = requestLight(c);
        if (lr === 'ok') { done.push(key); lit++; continue; }
        if (lr === 'missing') {
          // R42：邻域缺失 → 把缺失的邻域排进 gen 队列（worker 填充后本 key 下帧重试），
          // 消除「干等永不存在的邻域」死锁；requestGen 幂等（inflight/已存在检查）。
          for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
            const nx = c.cx + dx, nz = c.cz + dz;
            if (!chunks.get(ckey(nx, nz))?.data) requestGen(nx, nz);
          }
          done.push(key); continue;
        }
        if (overBudget()) { done.push(key); continue; } // 'noworker'：同步回退受预算
        stream.stats.relightFallback++; // 归因：主线程同步补光兜底（无可用 worker）
        relightRegion(c.cx, c.cz); // 无 worker：同步回退（原路径）
      }
    }
    if (!c.light) { done.push(key); lit++; continue; } // 双重保险：光照仍未就绪
    if (!requestMesh(c, c.meshVer || 0)) meshQueuePush(key); // 邻域未就绪：排队重试
    lit++;
  }
}

// —— 结果处理 ——
function onWorkerMessage(w: StreamWorker, m: WorkerMessage) {
  if (m.type === 'gen') {
    releaseInflight(w, m.rid); // gen 请求已回复：按 rid 释放占用
    countReplyBytes('gen', [m.data, m.tops, m.topType, m.bots, m.botType]); // 回包字节归因
    const key = ckey(m.cx, m.cz);
    stream.inflightGen.delete(key);
    if (chunks.has(key)) { stream.stats.dropped++; stream.stats.stale++; return; } // 主线程已同步生成：丢弃过期结果
    if (stream.retiredGen.has(key)) { // 记录已被 sweep 注销：本回包属被放弃代际，不得复活远景点阵
      stream.retiredGen.delete(key);
      stream.stats.dropped++; stream.stats.stale++;
      return;
    }
    const chunkData = new Uint16Array(m.data); // 第0波：u16 方块数据
    const c: Chunk = { cx: m.cx, cz: m.cz,
      data: chunkData, light: null, mesh: null, wmesh: null,
      maxY: m.maxY, tops: new Int16Array(m.tops), topType: new Uint16Array(m.topType),
      bots: new Int16Array(m.bots), botType: new Uint16Array(m.botType),
      lodFar: false, dataFreed: false, meshVer: 0, emitters: [] };
    // 玩家编辑回放（数据释放重建同路径；ext 感知——非整格状态件进旁表，整格 ext 落数据区）
    stampWorldgenExt(c); // R18：晶洞等扩展结构
    registerChunkExtCells(c); // 第0波：旁表增量登记
    applyChunkEdits(c);
    computeTops(c);
    chunks.set(key, c);
    // gen 的 transferable 已移交主线程，worker 缓存并没有这份数据。
    // 首次 mesh/light 必须通过 payload 重新发送，因此不要标记 _cver。
    w._cver.delete(key);
    // 远/近归类：远景区块由合并组网格负责（lodFar 置位），近景进入补光+网格队列。
    // 度量必须与 processGenDone（stream.ts:530 的欧氏平方）和 mesher.finishNearHandoff 一致：
    // 原先用切比雪夫，会把 (NEAR_R, NEAR_R) 这类「切比雪夫近、欧氏远」的对角区块归为近景并
    // 推进 genDone，随后在 processGenDone 里被欧氏判定 continue 掉 —— 永久丢弃。
    const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
    const near = (m.cx - pcx) ** 2 + (m.cz - pcz) ** 2 <= detailedMeshRadius() ** 2;
    c.lodFar = !near;
    stream.stats.gen++;
    if (near) stream.genDone.push(key);
    markFarDirty(m.cx, m.cz);
    return;
  }
  if (m.type === 'evict') {
    for (const k of m.keys) { w._cver.delete(k); w._lver.delete(k); } // worker 缓存驱逐：下次派发重发该区块
    return;
  }
  if (m.type === 'light') {
    releaseInflight(w, m.rid); // light 请求已回复；超时后的迟到回复只会被忽略
    if (!m.fail) countReplyBytes('light', [...m.light, m.emit]); // 回包字节归因
    const key = ckey(m.cx, m.cz);
    const pend = stream.lightPending.get(key);
    if (!pend) { stream.stats.stale++; return; } // 超时已同步回退：丢弃过期结果
    stream.lightPending.delete(key);
    if (m.fail) { // worker 补光失败：清版本记录 + 重派（缓存失步）或主线程同步回退
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { pend.w._cver.delete(ckey(m.cx + dx, m.cz + dz)); pend.w._lver.delete(ckey(m.cx + dx, m.cz + dz)); }
      const c0: Chunk | undefined = chunks.get(key);
      // worker 端缓存被 LRU 驱逐 → 本地版本记录失步：重新入队重派（带数据），
      // 而不是走主线程同步补光（3-8ms 尖峰）。
      if (m.err && /cache miss/.test(String(m.err))) {
        stream.stats.lightRetry = (stream.stats.lightRetry ?? 0) + 1;
        stream.genDone.push(key);
        return;
      }
      if (c0 && !c0.light) relightRegion(m.cx, m.cz);
      if (c0 && c0.light && !requestMesh(c0, c0.meshVer || 0)) meshQueuePush(key);
      return;
    }
    // An edit may have changed one of the nine chunks while the worker was
    // relighting. Never apply a result computed from an older neighbourhood.
    let current = true;
    for (let k = 0; k < 9; k++) {
      const ch: Chunk | undefined = chunks.get(ckey(m.cx + (k % 3) - 1, m.cz + ((k / 3) | 0) - 1));
      const version = pend.vers[k];
      if (!ch || !ch.data || version === undefined || (ch.meshVer || 0) !== version) { current = false; break; }
    }
    if (!current) {
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) pend.w._cver.delete(ckey(m.cx + dx, m.cz + dz));
      stream.stats.stale++;
      const staleChunk: Chunk | undefined = chunks.get(key);
      if (staleChunk && !staleChunk.light) meshQueuePush(key);
      return;
    }
    // 写回 9 份光照（与 lighting.ts writeBack 语义一致：数组不足则扩容，_lit 置位）
    let ci = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++, ci++) {
      const ch: Chunk | undefined = chunks.get(ckey(m.cx + dx, m.cz + dz));
      if (!ch || !ch.data) continue;
      const need = 256 * m.hmax;
      if (!ch.light || ch.light.length < need) {
        const nl = new Uint8Array(need);
        if (ch.light) nl.set(ch.light);
        ch.light = nl;
      }
      const lightBuffer = m.light[ci];
      const version = pend.vers[ci];
      if (!lightBuffer || version === undefined) continue;
      ch.light.set(new Uint8Array(lightBuffer), 0);
      ch._lit = true;
      // 该 worker 现持有此区块的当前版数据+光照
      pend.w._cver.set(ckey(m.cx + dx, m.cz + dz), version);
      pend.w._lver.set(ckey(m.cx + dx, m.cz + dz), version);
    }
    // 光源列表解析（与 lighting.ts wasm 路径相同布局：ci u32, t u32, x/y/z f32）
    const emit = new Uint8Array(m.emit);
    const emitF32 = new Float32Array(m.emit);
    const ems: Array<Array<{ x: number; y: number; z: number; t: number }>> = [[], [], [], [], [], [], [], [], []];
    for (let b = 0; b < emit.length; b += 20) {
      const ciE = emit[b] | (emit[b + 1] << 8) | (emit[b + 2] << 16) | (emit[b + 3] << 24);
      const t = emit[b + 4] | (emit[b + 5] << 8);
      const x = emitF32[b / 4 + 2], y = emitF32[b / 4 + 3], z = emitF32[b / 4 + 4];
      const bucket = ems[ciE];
      if (bucket) bucket.push({ x, y, z, t });
    }
    for (let k = 0; k < 9; k++) {
      const ch: Chunk | undefined = chunks.get(ckey(m.cx + (k % 3) - 1, m.cz + ((k / 3) | 0) - 1));
      if (ch) ch.emitters = ems[k] ?? [];
    }
    // ext 旁表光源补种：worker wasm BFS 不含旁表件，主线程在回包解之上按与 relightRegion
    // 同一份 seedExtLights 语义补种 + 衰减；无 ext 记录时 post-pass 早退，零额外拷贝。
    const clsPost: Chunk[] = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      clsPost.push(chunks.get(ckey(m.cx + dx, m.cz + dz)) as Chunk);
    }
    applyExtLightPostPass(clsPost, m.hmax, m.cx * 16 - 16, m.cz * 16 - 16);
    // 主线程补种改变了方块光：worker 缓存里的光照解已落后 → 清 _lver，下次网格派发重发光照，
    // 保证 worker 网格顶点明暗与主线程回退路径同解（否则 ext 光源邻面仍偏暗）。
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      pend.w._lver.delete(ckey(m.cx + dx, m.cz + dz));
    }
    // 光照就绪：接续网格派发（补光派发本身受每帧预算约束，消息量不会风暴）
    // 记录该区块邻域的持有者 → 随后的网格请求直接复用这个 worker（省一次 3×3 数据重发）
    stream.lightOwner.set(key, w);
    // 同一次补光覆盖到的另外 8 个区块，数据+光照也都在这个 worker 手里
    // → 它们随后的网格请求同样优先发给它（否则退回随机 worker → 重发整片邻域数据）。
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      stream.lightOwner.set(ckey(m.cx + dx, m.cz + dz), w);
    }
    const c: Chunk | undefined = chunks.get(key);
    if (c && c.data && !requestMesh(c, c.meshVer || 0)) meshQueuePush(key);
    return;
  }
  if (m.type === 'mesh') {
    releaseInflight(w, m.rid); // mesh 请求已回复（成功或失败均算完成）
    const flight = stream.meshFlight.get(ckey(m.cx, m.cz));
    stream.meshFlight.delete(ckey(m.cx, m.cz)); // 该区块不再有在途网格请求
    if (!m.fail) countReplyBytes('mesh', [m.pos, m.shade, m.skyl, m.blockl, m.uv, m.ind, m.wpos, m.wshade, m.wskyl, m.wblockl, m.wuv, m.wind]); // 回包字节归因
    const c = chunks.get(ckey(m.cx, m.cz));
    if (!c) return;
    if (m.fail) {
      // worker 容量超限时立即回退，不让区块等待 180 帧才补网格。
      c.meshDispatched = undefined;
      // 缓存失步（worker LRU 驱逐）→ 清本地版本记录并重派（带数据）：
      // 比重建代价低一个数量级（重发 ~300KB vs 主线程建网 1.3ms）。
      if (m.err && /cache miss/.test(String(m.err))) {
        stream.stats.meshRetry = (stream.stats.meshRetry ?? 0) + 1;
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { w._cver.delete(ckey(m.cx + dx, m.cz + dz)); w._lver.delete(ckey(m.cx + dx, m.cz + dz)); }
        meshQueuePush(ckey(m.cx, m.cz));
        return;
      }
      stream.stats.meshFail = (stream.stats.meshFail ?? 0) + 1;
      if (c.data) buildChunkMesh(c);
      return;
    }
    // 成功回包：入队，由 pumpMeshReplies 在帧预算内应用（见文件头注释）。
    meshReplies.push({ w, m, vers: flight && Array.isArray(flight.vers) ? flight.vers.slice() : undefined });
    if (meshReplies.length > MESH_REPLY_MAX) applyMeshReply(meshReplies.shift()!); // 队列溢出：立即消化最旧一条，保持有界
    return;
  }
}

/** 应用一条已排队的网格成功回包（版本校验 + 几何写入）。调用方保证帧预算。 */
function applyMeshReply(item: { w: StreamWorker; m: MeshOkMessage; vers?: number[] }): void {
  const { w, m, vers } = item;
  const key = ckey(m.cx, m.cz);
  const c = chunks.get(key);
  if (!c) return;
  const ver = stream.meshVer.get(key) || 0;
  if ((c.meshVer || 0) !== ver) { // 编辑已使结果过期：丢弃
    stream.stats.dropped++; stream.stats.stale++;
    // 丢弃不等于放弃：派发之后版本被抬高（编辑/补光重建）却没再派发时，这个区块会
    // 永远停在“有数据、无网格”的悬空态（奇观视角审计偶发抓到过）。清掉该 worker 的
    // 邻域版本记录（worker 缓存已陈旧）并按当前版本重派，让它重新收敛。
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      w._cver.delete(ckey(m.cx + dx, m.cz + dz));
      w._lver.delete(ckey(m.cx + dx, m.cz + dz));
    }
    stream.stats.meshRetry = (stream.stats.meshRetry ?? 0) + 1;
    if (!requestMesh(c, c.meshVer || 0)) meshQueuePush(key);
    return;
  }
  // 邻域版本校验（与 light 回包同语义）：派发后任一邻域区块被编辑/重建/补光，
  // worker 基于陈旧邻域算出的边界面不可采用 → 丢弃并清该 worker 邻域版本记录后重派。
  if (Array.isArray(vers)) {
    let current = true;
    for (let k = 0; k < 9; k++) {
      const ch: Chunk | undefined = chunks.get(ckey(m.cx + (k % 3) - 1, m.cz + ((k / 3) | 0) - 1));
      const version = vers[k];
      if (!ch || !ch.data || version === undefined || (ch.meshVer || 0) !== version) { current = false; break; }
    }
    if (!current) {
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        w._cver.delete(ckey(m.cx + dx, m.cz + dz));
        w._lver.delete(ckey(m.cx + dx, m.cz + dz));
      }
      stream.stats.stale++;
      meshQueuePush(key);
      return;
    }
  }
  applyMeshResult(c, {
    pos: new Float32Array(m.pos), shade: new Float32Array(m.shade), skyl: new Float32Array(m.skyl),
    blockl: new Float32Array(m.blockl), uv: new Float32Array(m.uv), ind: new Uint32Array(m.ind),
    wpos: new Float32Array(m.wpos), wshade: new Float32Array(m.wshade), wskyl: new Float32Array(m.wskyl),
    wblockl: new Float32Array(m.wblockl), wuv: new Float32Array(m.wuv), wind: new Uint32Array(m.wind),
  });
  // 兜底：worker 给出「零面网格」但该区块确有地形（maxY > 0）→ 说明 worker 端
  // 邻域缓存陈旧算出空网格。此时用主线程（数据永远新鲜）重建一次，
  // 否则该区块会永远没有网格（远景审计曾抓到这种区块）。
  if (!c.mesh && !c.wmesh && (c.maxY || 0) > 0) {
    stream.stats.meshEmpty = (stream.stats.meshEmpty ?? 0) + 1;
    buildChunkMesh(c);
  }
  stream.stats.mesh++;
}

/** 按帧预算消化已排队的网格回包（在 updateChunks 的流送预算内调用）。
 *  返回本帧应用的条数；队列非空说明 worker 产出快于消化能力，调用方应减少派发。 */
export function pumpMeshReplies(budgetMs: number, maxN: number): number {
  if (!meshReplies.length) return 0;
  const t0 = performance.now();
  let done = 0;
  while (meshReplies.length && done < maxN && performance.now() - t0 <= budgetMs) {
    applyMeshReply(meshReplies.shift()!);
    done++;
  }
  return done;
}
export function meshReplyBacklog(): number { return meshReplies.length; }

// 供 updateChunks 的派发决策
export function streamReady() { return stream.ready; }
export function inflightGenCount() { return stream.inflightGen.size; }
// 过期结果丢弃计数（gen 主线程已生成 / mesh 版本过期 / light 超时回退后的迟到回复）
export function staleDiscards() { return stream.stats.stale; }

// 只读流送诊断：用于性能报告，不参与调度决策。
export function streamDiagnostics() {
  return {
    workers: stream.workers.length,
    workerInflight: stream.workers.map((w) => w._inflight | 0),
    queues: { gen: stream.genDone.length, mesh: stream.meshQueue.length, light: stream.lightPending.size },
    // 长测排查用：这几个 Map/Set 若随区块数增长而不清理，就是稳定的泄漏源
    maps: {
      meshVer: stream.meshVer.size,
      inflightGen: stream.inflightGen.size,
      meshQueued: stream.meshQueued.size,
      retiredGen: stream.retiredGen.size,
      cver: stream.workers.map((w) => w._cver?.size ?? 0),
      requests: stream.workers.map((w) => w._requests?.size ?? 0),
      pending: stream.workers.map((w) => w._pending?.size ?? 0),
    },
    stats: {
      ...stream.stats,
      dispatches: { ...stream.stats.dispatches },
    },
    // 地形网格池：creates 不随探索增长才说明 Mesh 真的被复用了（RenderObject 不再累积）
    terrainMeshes: terrainMeshPoolStats(),
  };
}

export interface StreamFaultProbeResult {
  duplicateSafe: boolean;
  timeoutRecovered: boolean;
  postFailureRecovered: boolean;
  crashRecovered: boolean;
  lateReplySafe: boolean;
}

/** Explicit autotest probe for request-ledger failure paths; never called during normal play. */
export function runStreamFaultProbe(): StreamFaultProbeResult {
  const makeWorker = (throws = false): StreamWorker => ({
    _cver: new Map(), _inflight: 0, _nextRid: 1, _pending: new Map(), _requests: new Map(),
    postMessage() { if (throws) throw new Error('injected post failure'); },
  } as unknown as StreamWorker);
  const timeoutKey = ckey(2147483001, -2147483001);
  const crashKey = ckey(2147483002, -2147483002);
  const originalReady = stream.ready;
  const originalWorkers = stream.workers.slice();
  let duplicateSafe = false, timeoutRecovered = false, postFailureRecovered = false, crashRecovered = false, lateReplySafe = false;
  try {
    const duplicateWorker = makeWorker();
    const duplicateRid = dispatch(duplicateWorker, { type: 'gen', cx: 1, cz: -1 });
    releaseInflight(duplicateWorker, duplicateRid);
    releaseInflight(duplicateWorker, duplicateRid);
    duplicateSafe = duplicateWorker._inflight === 0 && duplicateWorker._pending.size === 0 && duplicateWorker._requests.size === 0;

    const timeoutWorker = makeWorker();
    stream.inflightGen.add(timeoutKey);
    const timeoutRid = dispatch(timeoutWorker, { type: 'gen', cx: 2147483001, cz: -2147483001 });
    timeoutWorker._pending.set(timeoutRid, Date.now() - INFLIGHT_STALE_MS - 1);
    pruneStale(timeoutWorker);
    timeoutRecovered = timeoutWorker._inflight === 0 && !stream.inflightGen.has(timeoutKey)
      && timeoutWorker._pending.size === 0 && timeoutWorker._requests.size === 0;

    const throwWorker = makeWorker(true);
    try { dispatch(throwWorker, { type: 'gen', cx: 2, cz: -2 }); } catch { /* expected */ }
    postFailureRecovered = throwWorker._inflight === 0 && throwWorker._pending.size === 0 && throwWorker._requests.size === 0;

    const crashWorker = makeWorker();
    stream.workers.push(crashWorker);
    stream.ready = true;
    stream.inflightGen.add(crashKey);
    const crashRid = dispatch(crashWorker, { type: 'gen', cx: 2147483002, cz: -2147483002 });
    retireWorker(crashWorker);
    crashRecovered = crashWorker._inflight === 0 && crashWorker._pending.size === 0 && crashWorker._requests.size === 0
      && !stream.inflightGen.has(crashKey) && !stream.workers.includes(crashWorker);
    releaseInflight(crashWorker, crashRid);
    lateReplySafe = crashWorker._inflight === 0;
  } finally {
    stream.inflightGen.delete(timeoutKey);
    stream.inflightGen.delete(crashKey);
    stream.workers.length = 0;
    stream.workers.push(...originalWorkers);
    stream.ready = originalReady;
  }
  return { duplicateSafe, timeoutRecovered, postFailureRecovered, crashRecovered, lateReplySafe };
}

// Remove all main-thread bookkeeping for a chunk that was fully unloaded.
// In-flight replies remain harmless because their request IDs are settled by
// the worker message or timeout path.
export function dropChunkState(key: number) { // 数值区块键
  stream.meshVer.delete(key);
  stream.meshFlight.delete(key);
  stream.lightPending.delete(key);
  stream.lightOwner.delete(key);
  stream.genDone = stream.genDone.filter(k => k !== key);
  stream.meshQueue = stream.meshQueue.filter(k => k !== key);
  stream.meshQueued.delete(key);
  stream.inflightGen.delete(key);
  stream.retiredGen.add(key); // sweep 注销成员资格：迟到 gen 回包不得复活远景点阵
}

// 网格派发失败入重试队列
export function meshQueuePush(key: number) { // 数值区块键
  if (!stream.meshQueued.has(key)) { stream.meshQueued.add(key); stream.meshQueue.push(key); }
}
// 每帧重试网格派发（邻域数据到齐后成功）
/** 本帧未受理的 mesh key 复用数组（模块级：主循环单线程，无重入） */
const _meshKeep: number[] = [];
export function pumpMeshQueue(maxN: number) {
  pruneAllStale();
  let n = 0;
  let scanned = 0;
  const scanMax = Math.max(24, maxN * 6); // 邻域未齐时也限制单帧扫描量，避免队列重试拖慢渲染
  _meshKeep.length = 0;
  while (stream.meshQueue.length && n < maxN && scanned++ < scanMax) {
    const key = stream.meshQueue.shift() as number;
    stream.meshQueued.delete(key);
    const c = chunks.get(key);
    if (!c || !c.data || c.mesh || c.wmesh) continue; // 已卸载/已建
    if (requestMesh(c, c.meshVer || 0)) n++;
    else _meshKeep.push(key);
  }
  for (const k of _meshKeep) { if (!stream.meshQueued.has(k)) { stream.meshQueued.add(k); stream.meshQueue.push(k); } }
}
