/* IndexedDB 区块缓存：远景卸载的区块数据持久化，重访免重算
 * 键 = "seed:cx:cz"；只存方块数据（tops 等由 computeTops 廉价重算），编辑已包含在数据内
 */
let db: IDBDatabase | null = null;
let seedV = 0;

export function initCache(seed: number): Promise<boolean> {
  seedV = seed;
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') { resolve(false); return; }
    try {
      const req = indexedDB.open('mc-chunks', 1);
      req.onupgradeneeded = () => { req.result.createObjectStore('chunks'); };
      req.onsuccess = () => { db = req.result; resolve(true); };
      req.onerror = () => resolve(false);
      setTimeout(() => resolve(!!db), 2000); // 兜底
    } catch (e) { resolve(false); }
  });
}

export function cacheKey(cx: number, cz: number) { return seedV + ':' + cx + ':' + cz; }

export function cachePut(cx: number, cz: number, data: Uint8Array) {
  if (!db) return;
  try {
    const tx = db.transaction('chunks', 'readwrite');
    tx.objectStore('chunks').put(data, cacheKey(cx, cz));
  } catch (e) { /* 配额满等：静默放弃 */ }
}

export function cacheGet(cx: number, cz: number): Promise<Uint8Array | null> {
  return new Promise((resolve) => {
    if (!db) { resolve(null); return; }
    try {
      const req = db.transaction('chunks').objectStore('chunks').get(cacheKey(cx, cz));
      req.onsuccess = () => resolve(req.result ? new Uint8Array(req.result) : null);
      req.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  });
}
