/* IndexedDB 区块缓存：远景卸载的区块数据持久化，重访免重算
 * 键 = "seed:cx:cz"；只存方块数据（tops 等由 computeTops 廉价重算），编辑已包含在数据内
 *
 * 写入合批：cachePut 先入 pending 队列，每 ~500ms 或满 32 条用一个事务刷盘；
 * visibilitychange/pagehide/beforeunload 时立即 flush，防止关闭标签页丢编辑。
 * 压缩：存入前经 src/chunkcodec.ts 调色板+RLE 压缩，读取时解压，cacheGet 语义不变。
 * LRU/配额：记录最近访问时间；配额错误或条目超上限时按最久未访问分批剔除，
 * 首次失败 console.warn 一次（不刷屏），统计经 cacheStats() 暴露。
 */
import { encodeChunk, decodeChunk, CHUNK_BYTES } from './chunkcodec.ts';

let db: IDBDatabase | null = null;
let seedV = 0;
let worldNamespace = '';

const MAX_ENTRIES = 20000;      // 条目上限（约 20000 × 16KB ≈ 320MB 原始）
const FLUSH_INTERVAL = 500;     // ms
const FLUSH_BATCH = 32;         // pending 上限
const EVICT_BATCH = 512;

// ---- LRU 记账 ----
const lastAccess = new Map<string, number>();
let storedCount = 0;            // 估算的库存条目数
let evictions = 0;
let quotaWarned = false;
let bytesStored = 0;            // 压缩后字节估算
const pendingSizes = new Map<string, number>(); // key → 本次 pending 压缩字节数（粗略）

export function cacheStats() {
  return {
    stored: storedCount,
    pending: pending.size,
    bytesEst: bytesStored,
    evictions,
    lastAccessTracked: lastAccess.size,
    maxEntries: MAX_ENTRIES,
  };
}

// ---- 合批写入 ----
const pending = new Map<string, Uint8Array>(); // key → 压缩后数据（后写覆盖先写）
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleFlush() {
  if (flushTimer !== null) return;
  flushTimer = setTimeout(() => { flushTimer = null; flushPending(); }, FLUSH_INTERVAL);
  // setTimeout 在后台标签页会被节流到 >=1s，可接受（pagehide 有兜底）
}

let flushing = false;
function flushPending(): Promise<void> {
  if (flushing || !db || pending.size === 0) return Promise.resolve();
  flushing = true;
  const batch = Array.from(pending.entries());
  pending.clear();
  return new Promise<void>((resolve) => {
    try {
      const tx = db!.transaction('chunks', 'readwrite');
      const store = tx.objectStore('chunks');
      for (const [key, data] of batch) {
        try { store.put(data, key); } catch (e) { /* 单条失败：跳过 */ }
      }
      tx.oncomplete = () => {
        flushing = false;
        for (const [key, data] of batch) {
          const prev = pendingSizes.get(key);
          if (prev !== undefined) bytesStored += data.length - prev;
          else bytesStored += data.length;
        }
        resolve();
      };
      tx.onerror = () => { flushing = false; handleQuota(batch); resolve(); };
      tx.onabort = () => { flushing = false; handleQuota(batch); resolve(); };
    } catch (e) { flushing = false; handleQuota(batch); resolve(); }
  });
}

function handleQuota(batch: Array<[string, Uint8Array]>) {
  if (!quotaWarned) {
    quotaWarned = true;
    console.warn('[cache] 写入失败（可能配额已满）：将按 LRU 淘汰旧区块后重试');
  }
  evictOldest(Math.min(EVICT_BATCH, 512)).then(() => {
    // 重试一次该批
    if (!db) return;
    try {
      const tx = db.transaction('chunks', 'readwrite');
      const store = tx.objectStore('chunks');
      for (const [key, data] of batch) {
        try { store.put(data, key); } catch (e) { /* 放弃该条 */ }
      }
    } catch (e) { /* 彻底放弃：静默 */ }
  });
}

function evictOldest(count: number): Promise<void> {
  return new Promise((resolve) => {
    if (!db || count <= 0 || lastAccess.size === 0) { resolve(); return; }
    const entries = Array.from(lastAccess.entries())
      .sort((a, b) => a[1] - b[1])
      .slice(0, count);
    const keys = entries.map(([k]) => k);
    try {
      const tx = db.transaction('chunks', 'readwrite');
      const store = tx.objectStore('chunks');
      for (const k of keys) {
        try { store.delete(k); } catch (e) { /* 跳过 */ }
      }
      tx.oncomplete = () => {
        evictions += keys.length;
        storedCount = Math.max(0, storedCount - keys.length);
        resolve();
      };
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch (e) { resolve(); }
  });
}

function maybeEvictProactive() {
  if (storedCount > MAX_ENTRIES) {
    evictOldest(Math.min(EVICT_BATCH, storedCount - MAX_ENTRIES));
  }
}

function onPageHide() { flushPending(); }

// ---- 对外 API（签名/语义与旧版完全兼容）----

export function initCache(seed: number, natural = false): Promise<boolean> {
  seedV = seed;
  // 奇观世界 v3 修正了远景交接并重新编排巨构密度/支撑；使用新命名空间，
  // 防止旧缓存把已经修复的截断结构重新带回画面。玩家编辑仍由存档层独立回放。
  worldNamespace = natural ? 'natural-v1:' : 'fantasy-v3:';
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') { resolve(false); return; }
    try {
      const req = indexedDB.open('mc-chunks', 1);
      req.onupgradeneeded = () => { req.result.createObjectStore('chunks'); };
      req.onsuccess = () => {
        db = req.result;
        // 生命周期兜底：关闭/隐藏时把 pending 落盘
        if (typeof document !== 'undefined') {
          document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') onPageHide(); });
        }
        if (typeof window !== 'undefined') {
          window.addEventListener('pagehide', onPageHide);
          window.addEventListener('beforeunload', onPageHide);
        }
        estimateCount().then((n) => { storedCount = n; maybeEvictProactive(); resolve(true); });
      };
      req.onerror = () => resolve(false);
      setTimeout(() => { if (!db) resolve(false); else resolve(true); }, 2000); // 兜底
    } catch (e) { resolve(false); }
  });
}

function estimateCount(): Promise<number> {
  return new Promise((resolve) => {
    if (!db) { resolve(0); return; }
    try {
      const req = db.transaction('chunks').objectStore('chunks').count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => resolve(0);
    } catch (e) { resolve(0); }
  });
}

export function cacheKey(cx: number, cz: number) { return worldNamespace + seedV + ':' + cx + ':' + cz; }

/** 入队一条压缩写入；~500ms 或 32 条时合批落盘（后写覆盖先写）。 */
export function cachePut(cx: number, cz: number, data: Uint8Array) {
  if (!db) return;
  const key = cacheKey(cx, cz);
  lastAccess.set(key, Date.now()); // 写也算访问（刚编辑的区块最不该被淘汰）
  if (pendingSizes.has(key)) { /* 覆盖旧 pending：字节数留待 flush 时结算 */ }
  const packed = encodeChunk(data);
  pending.set(key, packed);
  if (pending.size >= FLUSH_BATCH) flushPending();
  else scheduleFlush();
}

export function cacheGet(cx: number, cz: number): Promise<Uint8Array | null> {
  return new Promise((resolve) => {
    if (!db) { resolve(null); return; }
    const key = cacheKey(cx, cz);
    lastAccess.set(key, Date.now());
    try {
      const req = db.transaction('chunks').objectStore('chunks').get(key);
      req.onsuccess = () => {
        if (!req.result) { resolve(null); return; }
        const raw = req.result instanceof Uint8Array ? req.result : new Uint8Array(req.result);
        const out = decodeChunk(raw);
        storedCount++; // 读到即存在（计数是估算，evict/put 会修正）
        resolve(out);
      };
      req.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  });
}

export { CHUNK_BYTES };
