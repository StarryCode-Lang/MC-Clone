/* IndexedDB 区块缓存：远景卸载的区块数据持久化，重访免重算
 * 键 = "seed:cx:cz"；只存方块数据（tops 等由 computeTops 廉价重算），编辑已包含在数据内
 *
 * 写入合批：cachePut 先入 pending 队列，每 ~500ms 或满 32 条用一个事务刷盘；
 * visibilitychange/pagehide/beforeunload 时立即 flush，防止关闭标签页丢编辑。
 * 压缩：存入前经 src/storage/chunkcodec.ts 调色板+RLE 压缩，读取时解压，cacheGet 语义不变。
 * LRU/配额：记录最近访问时间；配额错误或条目超上限时按最久未访问分批剔除，
 * 首次失败 console.warn 一次（不刷屏），统计经 cacheStats() 暴露。
 */
import { encodeChunk, decodeChunk, CHUNK_BYTES } from './storage/chunkcodec.ts';
import { WORLDGEN_VERSION, worldFamily, type WorldFamily } from './config.ts';

let db: IDBDatabase | null = null;
let seedV = 0;
let worldNamespace = '';

/**
 * 家族参数解析。新调用传 WorldFamily；旧布尔签名（true=自然系 / false=奇观）保留为 shim，
 * 由主控在 main.ts 接线改为 WORLD_FAMILY 后移除。缺省读会话世界家族。
 */
function resolveFamily(arg?: WorldFamily | boolean): WorldFamily {
  if (typeof arg === 'string') return arg;
  if (arg === true) return 'natural';
  if (arg === false) return 'fantasy';
  return worldFamily();
}

/** 安全失效：删除不属于当前命名空间的旧代 / 跨世界混用记录（不迁移混用数据）。 */
function sweepStale(database: IDBDatabase, currentNs: string): Promise<void> {
  return new Promise((resolve) => {
    let keys: IDBValidKey[] = [];
    let ro: IDBObjectStore;
    try { ro = database.transaction('chunks', 'readonly').objectStore('chunks'); } catch { return resolve(); }
    const req = ro.getAllKeys();
    req.onsuccess = () => {
      keys = (req.result || []) as IDBValidKey[];
      const stale = keys.filter(k => typeof k === 'string' && !k.startsWith(currentNs));
      if (stale.length === 0) return resolve();
      try {
        const tx = database.transaction('chunks', 'readwrite');
        const store = tx.objectStore('chunks');
        for (const k of stale) store.delete(k);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch { resolve(); }
    };
    req.onerror = () => resolve();
  });
}

const MAX_ENTRIES = 20000;      // 条目上限（约 20000 × 16KB ≈ 320MB 原始）
const FLUSH_INTERVAL = 500;     // ms
const FLUSH_BATCH = 32;         // pending 上限
const EVICT_BATCH = 512;
/** 缓存键格式代际：S4 起家族 + 种子入键；旧 shared 命名空间（自然/下界/末地混用）记录整体失效，不迁移。 */
const CACHE_FORMAT = 2;

// ---- LRU 记账 ----
const lastAccess = new Map<string, number>();
let storedCount = 0;            // 估算的库存条目数
let evictions = 0;
let quotaWarned = false;
let bytesStored = 0;            // 压缩后字节估算
const storedSizes = new Map<string, number>();  // committed compressed size by key
const knownKeys = new Set<string>();             // keys observed in this session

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
        commitBatch(batch);
        if (pending.size) scheduleFlush();
        // 主动淘汰：正常写入路径此前从不调用 maybeEvictProactive()，
        // MAX_ENTRIES=20000 只在撞配额（handleQuota）时才被动生效。
        maybeEvictProactive();
        resolve();
      };
      let failed = false;
      const fail = () => {
        if (failed) return;
        failed = true;
        flushing = false;
        restoreBatch(batch);
        handleQuota(batch);
        resolve();
      };
      tx.onerror = fail;
      tx.onabort = fail;
    } catch (e) { flushing = false; restoreBatch(batch); handleQuota(batch); resolve(); }
  });
}

function commitBatch(batch: Array<[string, Uint8Array]>) {
  for (const [key, data] of batch) {
    const prev = storedSizes.get(key) || 0;
    storedSizes.set(key, data.length);
    knownKeys.add(key);
    bytesStored += data.length - prev;
  }
  storedCount = knownKeys.size || storedCount;
}

function restoreBatch(batch: Array<[string, Uint8Array]>) {
  for (const [key, data] of batch) if (!pending.has(key)) pending.set(key, data);
  if (pending.size) scheduleFlush();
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
      tx.oncomplete = () => { commitBatch(batch); if (pending.size) scheduleFlush(); maybeEvictProactive(); };
      tx.onerror = () => restoreBatch(batch);
      tx.onabort = () => restoreBatch(batch);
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
        for (const k of keys) {
          knownKeys.delete(k);
          const n = storedSizes.get(k);
          if (n !== undefined) bytesStored = Math.max(0, bytesStored - n);
          storedSizes.delete(k);
          // LRU 记账同步收缩：否则 lastAccess 只增不减，已淘汰的键下次仍排在最前，
          // 真正该淘汰的活记录反而排不上，evictions 也会虚高。
          lastAccess.delete(k);
        }
        storedCount = knownKeys.size || Math.max(0, storedCount - keys.length);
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

export function initCache(seed: number, familyArg?: WorldFamily | boolean): Promise<boolean> {
  seedV = seed >>> 0;
  const family = resolveFamily(familyArg);
  // 命名空间 = 家族 + 生成版本 + 种子：自然 / 奇观 / 下界 / 末地同种子同坐标互不串档；
  // 生成器升级递增 WORLDGEN_VERSION 后旧版本记录整体失效重建。
  worldNamespace = `mc${CACHE_FORMAT}:${family}-v${WORLDGEN_VERSION}:${seedV}:`;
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
        // 先安全失效旧代 / 跨世界混用记录，再清点当前命名空间库存。
        sweepStale(db, worldNamespace).then(() => estimateCount().then((n) => {
          storedCount = n; maybeEvictProactive(); resolve(true);
        }));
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
      const store = db.transaction('chunks').objectStore('chunks');
      const req = store.openCursor();
      let count = 0;
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) { resolve(count); return; }
        count++;
        knownKeys.add(String(cur.key));
        const raw = cur.value instanceof Uint8Array ? cur.value : new Uint8Array(cur.value);
        storedSizes.set(String(cur.key), raw.length);
        bytesStored += raw.length;
        cur.continue();
      };
      req.onerror = () => resolve(0);
    } catch (e) { resolve(0); }
  });
}

export function cacheKey(cx: number, cz: number) { return worldNamespace + cx + ':' + cz; }

/** 入队一条压缩写入；~500ms 或 32 条时合批落盘（后写覆盖先写）。
 *  maxY 可选：由区块摘要直接给出最高方块高度，免去编码器的全列扫描。 */
export function cachePut(cx: number, cz: number, data: Uint16Array, maxY?: number) {
  if (!db) return;
  const key = cacheKey(cx, cz);
  lastAccess.set(key, Date.now()); // 写也算访问（刚编辑的区块最不该被淘汰）
  const packed = encodeChunk(data, maxY);
  pending.set(key, packed);
  if (pending.size >= FLUSH_BATCH) flushPending();
  else scheduleFlush();
}

/* 缓存解码耗时统计（性能审计用）：主线程每次命中缓存都要 RLE 解码 ~131072 格。 */
export const cacheDecodeStats = { n: 0, ms: 0 };
export function cacheGet(cx: number, cz: number): Promise<Uint16Array | null> {
  return new Promise((resolve) => {
    if (!db) { resolve(null); return; }
    const key = cacheKey(cx, cz);
    lastAccess.set(key, Date.now());
    const queued = pending.get(key);
    if (queued) {
      try { resolve(decodeChunk(queued)); } catch { pending.delete(key); resolve(null); }
      return;
    }
    try {
      const req = db.transaction('chunks').objectStore('chunks').get(key);
      req.onsuccess = () => {
        if (!req.result) { resolve(null); return; }
        const raw = req.result instanceof Uint8Array ? req.result : new Uint8Array(req.result);
        try {
          const _td = performance.now();
          const out = decodeChunk(raw);
          cacheDecodeStats.n++; cacheDecodeStats.ms += performance.now() - _td;
          knownKeys.add(key);
          resolve(out);
        } catch {
          // Remove a corrupt row so repeated visits do not replay the same
          // invalid payload forever; generation remains the safe fallback.
          try { db!.transaction('chunks', 'readwrite').objectStore('chunks').delete(key); } catch { /* ignore */ }
          knownKeys.delete(key);
          storedSizes.delete(key);
          storedCount = knownKeys.size || Math.max(0, storedCount - 1);
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  });
}

export { CHUNK_BYTES };
