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
import { chunks, ckey, chunkEdits, getChunk } from './world';
import type { Chunk } from './chunktypes';
import { buildChunkMesh, markFarDirty, NEAR_R, applyMeshResult } from './mesher';
import { relightRegion } from './lighting';
import { player } from './player';

const NUM = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 4) - 1));

export const stream = {
  ready: false,
  workers: [] as any[],
  inflightGen: new Set<string>(),
  meshVer: new Map<string, number>(), // key → 派发时的版本
  genDone: [] as string[],            // gen 完成、待补光+网格的近景区块
  meshQueue: [] as string[],          // 网格派发失败（邻域未就绪）的重试队列
  meshQueued: new Set<string>(),
  lightPending: new Map<string, { w: any, t: number }>(), // key → 在途 worker 补光请求（超时回退）
  stats: { gen: 0, mesh: 0, dropped: 0, stale: 0 }, // stale = 过期结果丢弃数（getter staleDiscards()）
};

let rr = 0; // 平局轮询指针（在途计数相同时保持轮询公平性）

// —— 在途请求计账：派发 +1，回复 -1（worker 按消息序处理、请求回复严格 FIFO，释放按先进先出对齐）——
// 泄漏防护：worker 出错清零；悬挂请求（回复永远不到，如 worker 卡死/消息反序列化失败）由
// pruneStale 按 5s 时限剪除 —— 计数只可能短暂虚高，永不无界增长。
const INFLIGHT_STALE_MS = 5000;
function pruneStale(w: any) {
  const q = w._inflightQ as number[] | undefined;
  if (!q || !q.length) return;
  const now = Date.now();
  while (q.length && now - q[0] > INFLIGHT_STALE_MS) { q.shift(); if (w._inflight > 0) w._inflight--; }
}
function dispatch(w: any, msg: any, transfer?: ArrayBuffer[]) {
  w._inflight = (w._inflight | 0) + 1;
  (w._inflightQ || (w._inflightQ = [] as number[])).push(Date.now());
  try {
    if (transfer) w.postMessage(msg, transfer); else w.postMessage(msg);
  } catch (e) {
    releaseInflight(w); // postMessage 失败（序列化异常等）：立即回退计数，防止虚增占用
    throw e;
  }
}
function releaseInflight(w: any) {
  const q = w._inflightQ;
  if (q && q.length) q.shift();
  if (w._inflight > 0) w._inflight--; // 下限钳制：超时剪除后的迟到回复不会把计数打成负数
}
function resetInflight(w: any) { w._inflight = 0; if (w._inflightQ) w._inflightQ.length = 0; }

export function initStream(seed: number, sea: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof Worker === 'undefined') { resolve(false); return; }
    let readyN = 0, failN = 0, finished = false;
    const done = () => { if (finished) return; finished = true; stream.ready = readyN > 0; resolve(stream.ready); };
    for (let i = 0; i < NUM; i++) {
      const w: any = new Worker(new URL('./wasm/worker.ts', import.meta.url), { type: 'module' });
      w._cver = new Map<string, number>(); // 该 worker 本地缓存已持有的区块版本（key → meshVer）
      w._inflight = 0; w._inflightQ = [] as number[]; // 在途请求计账（占用跟踪用，见 dispatch/releaseInflight）
      w.onerror = () => { resetInflight(w); failN++; if (readyN + failN === NUM) done(); }; // worker 出错即视为不可用：清零计数防泄漏
      w.onmessage = (e: MessageEvent) => onWorkerMessage(w, e.data);
      w.onmessageerror = () => { resetInflight(w); failN++; }; // 回复反序列化失败：请求结果丢失，清零交由后续派发重平衡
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

function idleWorker(): any {
  // 最少在途请求优先（占用跟踪）：挑当前未回复请求数最小的 worker，长任务不再砸向同一下一个轮询目标；
  // 计数相同时按 rr 游标取轮询序首个，保持原有公平性。选取前先剪除悬挂请求（见 pruneStale）。
  const n = stream.workers.length;
  if (!n) return null;
  let best: any = null, bestN = Infinity;
  for (let i = 0; i < n; i++) {
    const w = stream.workers[(rr + i) % n];
    pruneStale(w);
    const infl = w._inflight | 0;
    if (infl < bestN) { bestN = infl; best = w; }
  }
  rr++;
  return best;
}

// —— 请求入口（updateChunks 每帧调用；内部限速） ——
export function requestGen(cx: number, cz: number) {
  const key = ckey(cx, cz);
  if (stream.inflightGen.has(key) || chunks.has(key)) return;
  stream.inflightGen.add(key);
  const w = idleWorker();
  if (w) dispatch(w, { type: 'gen', cx, cz });
  else { stream.inflightGen.delete(key); } // 无可用 worker：主线程同步路径兜底
}

// 组装 3×3 派发负载：仅发送目标 worker 缓存版本过期的槽位（数据/光照切片 + transfer）
function buildPayload(c: any, w: any) {
  // 原子性：先确认 3×3 数据齐备，再提交版本记录（防止半途失败导致 worker 缓存状态与主线程认知不一致）
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const ch = chunks.get(ckey(c.cx + dx, c.cz + dz));
    if (!ch || !ch.data) return null;
  }
  const vers: number[] = [], data: (ArrayBuffer | null)[] = [], light: (ArrayBuffer | null)[] = [], my: number[] = [];
  const transfer: ArrayBuffer[] = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const ch = chunks.get(ckey(c.cx + dx, c.cz + dz));
    const k2 = ckey(c.cx + dx, c.cz + dz);
    const cur = ch.meshVer || 0;
    vers.push(cur); my.push(ch.maxY || 0);
    if ((w._cver.get(k2) ?? -1) !== cur) {
      const d = ch.data.slice().buffer; // 拷贝后 transfer（主线程保留原件）
      data.push(d); transfer.push(d);
      if (ch.light) { const l = ch.light.slice().buffer; light.push(l); transfer.push(l); }
      else light.push(null);
      w._cver.set(k2, cur);
    } else { data.push(null); light.push(null); }
  }
  return { vers, data, light, my, transfer };
}

export function requestMesh(c: any, id: number) {
  const w = idleWorker();
  if (!w) return false;
  const p = buildPayload(c, w); // 3×3 邻域数据必须已在主线程（缺失则本帧跳过，下帧重试）
  if (!p) return false;
  stream.meshVer.set(ckey(c.cx, c.cz), id);
  dispatch(w, { type: 'mesh', id, cx: c.cx, cz: c.cz, ytop: Math.min(512, (c.maxY || 0) + 1),
    vers: p.vers, my: p.my, data: p.data, light: p.light }, p.transfer);
  return true;
}

// 全量补光派发 worker：成功返回 true（结果经 light 消息回传，之后接续网格派发）
function requestLight(c: any, w: any): boolean {
  // 与 relightRegion 的 gatherRegion 语义一致：缺失的邻域区块先在主线程物化（getChunk 兜底生成）
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) getChunk(c.cx + dx, c.cz + dz);
  const p = buildPayload(c, w);
  if (!p) return false;
  stream.lightPending.set(ckey(c.cx, c.cz), { w, t: Date.now() });
  dispatch(w, { type: 'light', id: 0, cx: c.cx, cz: c.cz, vers: p.vers, my: p.my, data: p.data, light: p.light }, p.transfer);
  return true;
}

// —— 自适应泵预算：按泵调用间隔的帧时长 EMA（≈帧时间）在 [1,6] 间缩放 ——
// 60fps（≈16.7ms）时等于调用方基准值；帧耗时长自动压到 1（护帧预算），宽裕时最多放宽到 6（加速流送）
let _pumpEma = 16.7, _pumpLastT = -1;
const PUMP_REF_MS = 16.7;
function adaptiveLitMax(litMax: number): number {
  return Math.max(1, Math.min(6, Math.round(litMax * PUMP_REF_MS / Math.max(1, _pumpEma))));
}

// gen 完成队列泵：补光（worker 优先 / 同步回退）→ 网格派发，每帧 ≤ 自适应上限（基准 litMax，1..6）
export function pumpGenDone(pcx: number, pcz: number, litMax: number) {
  const nowT = performance.now();
  if (_pumpLastT >= 0) _pumpEma = _pumpEma * 0.9 + Math.min(100, nowT - _pumpLastT) * 0.1; // 间隔夹紧：暂停/休眠不冲击 EMA
  _pumpLastT = nowT;
  const cap = adaptiveLitMax(litMax);
  const done = stream.genDone;
  const items = done.slice(); done.length = 0;
  let lit = 0;
  for (const key of items) {
    const c: any = chunks.get(key);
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
          relightRegion(c.cx, c.cz); // 主线程同步回退
        } else { done.push(key); lit++; continue; } // 光照在途：下帧再试（占预算防消息风暴）
      } else {
        const w = idleWorker();
        if (w && requestLight(c, w)) { done.push(key); lit++; continue; }
        relightRegion(c.cx, c.cz); // 无 worker：同步回退（原路径）
      }
    }
    if (!c.light) { done.push(key); lit++; continue; } // 双重保险：光照仍未就绪
    if (!requestMesh(c, c.meshVer || 0)) meshQueuePush(key); // 邻域未就绪：排队重试
    lit++;
  }
}

// —— 结果处理 ——
function onWorkerMessage(w: any, m: any) {
  if (m.type === 'gen') {
    releaseInflight(w); // gen 请求已回复：释放占用（先于一切早退分支）
    const key = ckey(m.cx, m.cz);
    stream.inflightGen.delete(key);
    if (chunks.has(key)) { stream.stats.dropped++; stream.stats.stale++; return; } // 主线程已同步生成：丢弃过期结果
    const c: Chunk = { cx: m.cx, cz: m.cz,
      data: new Uint8Array(m.data), light: null, mesh: null, wmesh: null,
      maxY: m.maxY, tops: new Int16Array(m.tops), topType: new Uint8Array(m.topType),
      bots: new Int16Array(m.bots), botType: new Uint8Array(m.botType),
      lodFar: false, dataFreed: false, meshVer: 0, emitters: [] };
    // 玩家编辑回放（数据释放重建同路径）
    const em = chunkEdits.get(key);
    if (em) for (const [i, t] of em) c.data[i] = t;
    chunks.set(key, c);
    // worker 缓存记录：gen 数据为编辑前原始数据 —— 存在玩家编辑时标记为未持有（首次派发重发全量）
    if (!em) w._cver.set(key, 0);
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
    releaseInflight(w); // light 请求已回复：释放占用（超时回退后的迟到回复也在此对齐，防计数泄漏）
    const key = ckey(m.cx, m.cz);
    const pend = stream.lightPending.get(key);
    if (!pend) { stream.stats.stale++; return; } // 超时已同步回退：丢弃过期结果
    stream.lightPending.delete(key);
    if (m.fail) { // worker 补光失败：清版本记录 + 主线程同步回退
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) pend.w._cver.delete(ckey(m.cx + dx, m.cz + dz));
      const c0: any = chunks.get(key);
      if (c0 && !c0.light) relightRegion(m.cx, m.cz);
      if (c0 && c0.light && !requestMesh(c0, c0.meshVer || 0)) meshQueuePush(key);
      return;
    }
    // 写回 9 份光照（与 lighting.ts writeBack 语义一致：数组不足则扩容，_lit 置位）
    let ci = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++, ci++) {
      const ch: any = chunks.get(ckey(m.cx + dx, m.cz + dz));
      if (!ch || !ch.data) continue;
      const need = 256 * m.hmax;
      if (!ch.light || ch.light.length < need) {
        const nl = new Uint8Array(need);
        if (ch.light) nl.set(ch.light);
        ch.light = nl;
      }
      ch.light.set(new Uint8Array(m.light[ci]), 0);
      ch._lit = true;
      // 该 worker 现持有此区块的当前版数据+光照
      pend.w._cver.set(ckey(m.cx + dx, m.cz + dz), ch.meshVer || 0);
    }
    // 光源列表解析（与 lighting.ts wasm 路径相同布局：ci u32, t u32, x/y/z f32）
    const emit = new Uint8Array(m.emit);
    const emitF32 = new Float32Array(m.emit);
    const ems: any[][] = [[], [], [], [], [], [], [], [], []];
    for (let b = 0; b < emit.length; b += 20) {
      const ciE = emit[b] | (emit[b + 1] << 8) | (emit[b + 2] << 16) | (emit[b + 3] << 24);
      const t = emit[b + 4] | (emit[b + 5] << 8);
      const x = emitF32[b / 4 + 2], y = emitF32[b / 4 + 3], z = emitF32[b / 4 + 4];
      if (ciE >= 0 && ciE < 9) ems[ciE].push({ x, y, z, t });
    }
    for (let k = 0; k < 9; k++) {
      const ch: any = chunks.get(ckey(m.cx + (k % 3) - 1, m.cz + ((k / 3) | 0) - 1));
      if (ch) ch.emitters = ems[k];
    }
    // 光照就绪：接续网格派发（补光派发本身受每帧预算约束，消息量不会风暴）
    const c: any = chunks.get(key);
    if (c && c.data && !requestMesh(c, c.meshVer || 0)) meshQueuePush(key);
    return;
  }
  if (m.type === 'mesh') {
    releaseInflight(w); // mesh 请求已回复（成功或失败均算完成）：释放占用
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

// gen 完成队列取空（保留兼容导出：泵已内置于 pumpGenDone）
export function drainGenDone(): string[] {
  const d = stream.genDone.slice();
  stream.genDone.length = 0;
  return d;
}
// 网格派发失败入重试队列
export function meshQueuePush(key: string) {
  if (!stream.meshQueued.has(key)) { stream.meshQueued.add(key); stream.meshQueue.push(key); }
}
// 每帧重试网格派发（邻域数据到齐后成功）
export function pumpMeshQueue(maxN: number) {
  let n = 0;
  let scanned = 0;
  const scanMax = Math.max(24, maxN * 6); // 邻域未齐时也限制单帧扫描量，避免队列重试拖慢渲染
  const keep: string[] = [];
  while (stream.meshQueue.length && n < maxN && scanned++ < scanMax) {
    const key = stream.meshQueue.shift() as string;
    stream.meshQueued.delete(key);
    const c = chunks.get(key);
    if (!c || !c.data || c.mesh || c.wmesh) continue; // 已卸载/已建
    if (requestMesh(c, c.meshVer || 0)) n++;
    else keep.push(key);
  }
  for (const k of keep) { if (!stream.meshQueued.has(k)) { stream.meshQueued.add(k); stream.meshQueue.push(k); } }
}
