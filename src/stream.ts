import { FANTASY_WORLD } from './config';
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
import { applyChunkEdits, chunks, ckey, chunkEdits, getChunk, registerChunkExtCells } from './world';
import { stampWorldgenExt } from './extworldgen';
import { terrainMeshPoolStats } from './mesh_pool';
import type { Chunk } from './chunktypes';
import { buildChunkMesh, markFarDirty, NEAR_R, applyMeshResult } from './mesher';
import { relightRegion } from './lighting';
import { player } from './player';
import { computeTops } from './worldgen';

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
  stats: {
    gen: 0, mesh: 0, dropped: 0, stale: 0,
    transferBytes: 0, transferBuffers: 0,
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
  _cver: Map<number, number>; // 数值区块键 → worker 本地缓存版本
  _inflight: number;
  _nextRid: number;
  _pending: Map<number, number>;
  _requests: Map<number, StreamRequest>;
  _dead?: boolean;
}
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
    if (msg.type === 'gen' || msg.type === 'mesh' || msg.type === 'light') stream.stats.dispatches[msg.type]++;
  } catch (e) {
    releaseInflight(w, rid); // postMessage 失败（序列化异常等）：立即回退计数
    throw e;
  }
  return rid;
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

// —— 请求入口（updateChunks 每帧调用；内部限速） ——
export function requestGen(cx: number, cz: number): boolean {
  const key = ckey(cx, cz);
  if (stream.inflightGen.has(key) || chunks.has(key)) return false;
  stream.inflightGen.add(key);
  const w = idleWorker();
  if (w) {
    try { dispatch(w, { type: 'gen', cx, cz }); return true; }
    catch { stream.inflightGen.delete(key); return false; }
  }
  stream.inflightGen.delete(key);
  return false; // 无可用 worker：主线程同步路径兜底
}

// 组装 3×3 派发负载：仅发送目标 worker 缓存版本过期的槽位（数据/光照切片 + transfer）
function buildPayload(c: Chunk, w: StreamWorker) {
  // 原子性：先确认 3×3 数据齐备，再提交版本记录（防止半途失败导致 worker 缓存状态与主线程认知不一致）
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const ch = chunks.get(ckey(c.cx + dx, c.cz + dz));
    if (!ch || !ch.data) return null;
  }
  const vers: number[] = [], data: (ArrayBuffer | null)[] = [], light: (ArrayBuffer | null)[] = [], my: number[] = [];
  const transfer: ArrayBuffer[] = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const ch = chunks.get(ckey(c.cx + dx, c.cz + dz));
    if (!ch?.data) return null;
    const k2 = ckey(c.cx + dx, c.cz + dz);
    const cur = ch.meshVer || 0;
    vers.push(cur); my.push(ch.maxY || 0);
    if ((w._cver.get(k2) ?? -1) !== cur) {
      const d = ch.data.slice().buffer; // 拷贝后 transfer（主线程保留原件）
      data.push(d); transfer.push(d);
      if (ch.light) { const l = ch.light.slice().buffer; light.push(l); transfer.push(l); }
      else light.push(null);
    } else { data.push(null); light.push(null); }
  }
  return { vers, data, light, my, transfer };
}

export function requestMesh(c: Chunk, id: number) {
  const w = idleWorker();
  if (!w) return false;
  const p = buildPayload(c, w); // 3×3 邻域数据必须已在主线程（缺失则本帧跳过，下帧重试）
  if (!p) return false;
  try {
    dispatch(w, { type: 'mesh', id, cx: c.cx, cz: c.cz, ytop: Math.min(512, (c.maxY || 0) + 1),
      vers: p.vers, my: p.my, data: p.data, light: p.light }, p.transfer);
  } catch {
    return false;
  }
  stream.meshVer.set(ckey(c.cx, c.cz), id);
  for (let k = 0; k < p.vers.length; k++) {
    const version = p.vers[k];
    if (version !== undefined) w._cver.set(ckey(c.cx + (k % 3) - 1, c.cz + ((k / 3) | 0) - 1), version);
  }
  return true;
}

// 全量补光派发 worker：'ok' = 已派发；'missing' = 邻域缺失（延后等 worker gen 填充）；
// 'noworker' = 无可用 worker（调用方决定是否同步回退）。
// R42：邻域物化（getChunk 同步生成）是主线程重活——此前每次调用可能同步生成最多 9 个缺失区块
// （单块 2-5ms），流送高峰形成帧尖峰。现限：缺失 > materializeBudget 块 → 'missing' 延后重试。
function requestLight(c: Chunk, w: StreamWorker | null, materializeBudget = 1): 'ok' | 'missing' | 'noworker' {
  // 与 relightRegion 的 gatherRegion 语义一致：缺失的邻域区块先在主线程物化（getChunk 兜底生成）
  let missing = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    if (!chunks.get(ckey(c.cx + dx, c.cz + dz))?.data) missing++;
  }
  if (missing > materializeBudget) return 'missing';
  if (!w) return 'noworker';
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) getChunk(c.cx + dx, c.cz + dz);
  const p = buildPayload(c, w);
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
  }
  return 'ok';
}

// —— 自适应泵预算：按泵调用间隔的帧时长 EMA（≈帧时间）在 [1,6] 间缩放 ——
// 60fps（≈16.7ms）时等于调用方基准值；帧耗时长自动压到 1（护帧预算），宽裕时最多放宽到 6（加速流送）
let _pumpEma = 16.7, _pumpLastT = -1;
const PUMP_REF_MS = 16.7;
function adaptiveLitMax(litMax: number): number {
  return Math.max(1, Math.min(6, Math.round(litMax * PUMP_REF_MS / Math.max(1, _pumpEma))));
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
  const overBudget = () => performance.now() - t0 >= budgetMs;
  const cap = adaptiveLitMax(litMax);
  const done = stream.genDone;
  const items = done.slice(); done.length = 0;
  let lit = 0;
  for (const key of items) {
    const c: Chunk | undefined = chunks.get(key);
    if (!c || !c.data) continue;
    if (c.mesh || c.wmesh) continue; // 核心区可能已由主线程保底完成，避免重复派发
    const d2c = (c.cx - pcx) * (c.cx - pcx) + (c.cz - pcz) * (c.cz - pcz);
    if (d2c > NEAR_R * NEAR_R) continue; // 玩家已离开：放弃（回近景时 pending 扫描重建）
    if (lit >= cap) { done.push(key); continue; } // 每帧 ≤cap 个补光+派发：防止飞近时补光风暴卡帧
    // —— 全量补光：worker 优先（wasm relight 在 worker 内完成）；在途超时或无 worker 时同步回退 ——
    if (!c.light) {
      const pend = stream.lightPending.get(key);
      if (pend) {
        if (Date.now() - pend.t > 1500 || !stream.workers.includes(pend.w)) {
          stream.lightPending.delete(key);
          for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) pend.w._cver.delete(ckey(c.cx + dx, c.cz + dz));
          if (overBudget()) { done.push(key); continue; } // R42：同步回退重（全量 BFS）——超预算延后到宽裕帧
          relightRegion(c.cx, c.cz); // 主线程同步回退
        } else { done.push(key); lit++; continue; } // 光照在途：下帧再试（占预算防消息风暴）
      } else {
        const lr = requestLight(c, idleWorker());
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
    const key = ckey(m.cx, m.cz);
    stream.inflightGen.delete(key);
    if (chunks.has(key)) { stream.stats.dropped++; stream.stats.stale++; return; } // 主线程已同步生成：丢弃过期结果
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
    // 远/近归类：远景区块由合并组网格负责（lodFar 置位），近景进入补光+网格队列
    const pcx = Math.floor(player.pos.x / 16), pcz = Math.floor(player.pos.z / 16);
    const near = Math.max(Math.abs(m.cx - pcx), Math.abs(m.cz - pcz)) <= NEAR_R;
    c.lodFar = !near;
    stream.stats.gen++;
    if (near) stream.genDone.push(key);
    markFarDirty(m.cx, m.cz);
    return;
  }
  if (m.type === 'evict') {
    for (const k of m.keys) w._cver.delete(k); // worker 缓存驱逐：下次派发重发该区块
    return;
  }
  if (m.type === 'light') {
    releaseInflight(w, m.rid); // light 请求已回复；超时后的迟到回复只会被忽略
    const key = ckey(m.cx, m.cz);
    const pend = stream.lightPending.get(key);
    if (!pend) { stream.stats.stale++; return; } // 超时已同步回退：丢弃过期结果
    stream.lightPending.delete(key);
    if (m.fail) { // worker 补光失败：清版本记录 + 主线程同步回退
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) pend.w._cver.delete(ckey(m.cx + dx, m.cz + dz));
      const c0: Chunk | undefined = chunks.get(key);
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
      if (!ch || version === undefined || (ch.meshVer || 0) !== version) { current = false; break; }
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
    // 光照就绪：接续网格派发（补光派发本身受每帧预算约束，消息量不会风暴）
    const c: Chunk | undefined = chunks.get(key);
    if (c && c.data && !requestMesh(c, c.meshVer || 0)) meshQueuePush(key);
    return;
  }
  if (m.type === 'mesh') {
    releaseInflight(w, m.rid); // mesh 请求已回复（成功或失败均算完成）
    const c = chunks.get(ckey(m.cx, m.cz));
    if (!c) return;
    if (m.fail) {
      // worker 容量超限时立即回退，不让区块等待 180 帧才补网格。
      c.meshDispatched = undefined;
      if (c.data) buildChunkMesh(c);
      return;
    }
    const ver = stream.meshVer.get(ckey(m.cx, m.cz)) || 0;
    if ((c.meshVer || 0) !== ver) { stream.stats.dropped++; stream.stats.stale++; return; } // 编辑已使结果过期：丢弃
    applyMeshResult(c, {
      pos: new Float32Array(m.pos), shade: new Float32Array(m.shade), skyl: new Float32Array(m.skyl),
      blockl: new Float32Array(m.blockl), uv: new Float32Array(m.uv), ind: new Uint32Array(m.ind),
      wpos: new Float32Array(m.wpos), wshade: new Float32Array(m.wshade), wskyl: new Float32Array(m.wskyl),
      wblockl: new Float32Array(m.wblockl), wuv: new Float32Array(m.wuv), wind: new Uint32Array(m.wind),
    });
    stream.stats.mesh++;
  }
}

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
  stream.lightPending.delete(key);
  stream.genDone = stream.genDone.filter(k => k !== key);
  stream.meshQueue = stream.meshQueue.filter(k => k !== key);
  stream.meshQueued.delete(key);
  stream.inflightGen.delete(key);
}

// 网格派发失败入重试队列
export function meshQueuePush(key: number) { // 数值区块键
  if (!stream.meshQueued.has(key)) { stream.meshQueued.add(key); stream.meshQueue.push(key); }
}
// 每帧重试网格派发（邻域数据到齐后成功）
export function pumpMeshQueue(maxN: number) {
  let n = 0;
  let scanned = 0;
  const scanMax = Math.max(24, maxN * 6); // 邻域未齐时也限制单帧扫描量，避免队列重试拖慢渲染
  const keep: number[] = [];
  while (stream.meshQueue.length && n < maxN && scanned++ < scanMax) {
    const key = stream.meshQueue.shift() as number;
    stream.meshQueued.delete(key);
    const c = chunks.get(key);
    if (!c || !c.data || c.mesh || c.wmesh) continue; // 已卸载/已建
    if (requestMesh(c, c.meshVer || 0)) n++;
    else keep.push(key);
  }
  for (const k of keep) { if (!stream.meshQueued.has(k)) { stream.meshQueued.add(k); stream.meshQueue.push(k); } }
}
