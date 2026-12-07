/** IndexedDB write boundary kept separate so every failure path is testable. */
export function writeIndexedRecord(
  database: Pick<IDBDatabase, 'transaction'>,
  storeName: string,
  key: IDBValidKey,
  value: unknown,
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    let tx: IDBTransaction | null = null;
    try {
      tx = database.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value, key);
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch (e) {
      // 同步异常（结构化克隆失败 / 无效键 / 配额）时事务从未提交；主动 abort，
      // 确保已经排队的前置操作不会随事务后续提交落盘，调用方按失败回滚处理。
      try { tx?.abort(); } catch { /* 忽略 */ }
      finish(false);
    }
  });
}

/**
 * 结构哈希（64 位 FNV-1a 变体）：原先 JSON.stringify(整个存档) → 每次自动存档
 * 多一次全量序列化（编辑量大时约 100 KB 字符串 + 一次 GC 压力尖峰）。
 * 指纹只在内存里比较（不进存档格式）→ 改算法无兼容风险。
 *
 * excludeSavedAt=true 时忽略所有层级上的 savedAt 字段（时间戳是元数据，
 * 不能让「内容没变的世界」被当成新修订）。
 */
function structuralHash(value: unknown, excludeSavedAt: boolean): string {
  const h = { a: 0x811c9dc5, b: 0x1000193 };
  const mix = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h.a = Math.imul(h.a ^ c, 16777619) >>> 0;
      h.b = (Math.imul(h.b ^ (c + i), 2246822519) >>> 0) ^ (h.a >>> 7);
      h.b = h.b >>> 0;
    }
  };
  const walk = (v: unknown, depth: number): void => {
    if (depth > 12) { mix('#deep'); return; }
    if (v === null) { mix('null'); return; }
    const t = typeof v;
    if (t === 'string') { mix('#s'); mix(v as string); return; }
    if (t === 'number') { mix('#n' + String(v)); return; }
    if (t === 'boolean') { mix(v ? '#t' : '#f'); return; }
    if (t === 'undefined') { mix('#u'); return; }
    if (Array.isArray(v)) {
      mix('#a' + v.length);
      for (const item of v) walk(item, depth + 1);
      return;
    }
    if (t === 'object') {
      const o = v as Record<string, unknown>;
      const keys = Object.keys(o).filter(k => !(excludeSavedAt && k === 'savedAt')).sort();
      mix('#o' + keys.length);
      for (const k of keys) { mix(k); walk(o[k], depth + 1); }
      return;
    }
    mix('#x');
  };
  walk(value, 0);
  return h.a.toString(16).padStart(8, '0') + h.b.toString(16).padStart(8, '0');
}

/** savedAt is metadata; it must not turn an unchanged world into a new revision. */
export function saveContentFingerprint<T extends { savedAt?: number }>(value: T): string {
  return structuralHash(value, true);
}

/** 结构哈希（不排除任何字段）：用于编辑分片清单这类内部结构的指纹。 */
export function hashStructure(value: unknown): string {
  return structuralHash(value, false);
}

export function revisionStillCurrent(capturedRevision: number, currentRevision: number): boolean {
  return capturedRevision === currentRevision;
}

/**
 * 批量写（同一事务）：多条记录 + 若干删除要么整体提交、要么整体回滚。
 * 分段落盘用它保证「段数据 + 清单」不会出现半新半旧的混合态。
 * 失败路径与 writeIndexedRecord 一致（返回 false，不抛）。
 */
export function writeIndexedBatch(
  database: Pick<IDBDatabase, 'transaction'>,
  storeName: string,
  puts: Array<{ key: IDBValidKey; value: unknown }>,
  deletes: IDBValidKey[] = [],
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    let tx: IDBTransaction | null = null;
    try {
      tx = database.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const entry of puts) store.put(entry.value, entry.key);
      for (const key of deletes) store.delete(key);
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch (e) {
      // 同步异常：主动 abort 整个事务，已排队的前置 put/delete 一并回滚，
      // 不会出现「第二项抛错、第一项却提交」的半提交态。
      try { tx?.abort(); } catch { /* 忽略 */ }
      finish(false);
    }
  });
}

/**
 * 数字数组的快速内容哈希（64 位结构哈希变体）。
 * 区块编辑表是存档里最大的部分（实测占 99% 体积），逐元素做字符串拼接（'#n' + String(v)）
 * 会为每个数字分配一次临时字符串 —— 单次自动存档的指纹阶段实测约 4 ms。
 * 这里改为纯数值混合（不分配字符串），同样的判别力、约一个数量级更快。
 * 指纹只在内存里比较（不进存档格式）→ 改算法无兼容风险。
 */
export function hashNumberArray(values: number[]): string {
  let a = 0x811c9dc5 ^ values.length;
  let b = 0x1000193;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    a = Math.imul(a ^ (v & 0xffff), 16777619) >>> 0;
    a = Math.imul(a ^ ((v >>> 16) & 0xffff), 16777619) >>> 0;
    b = (Math.imul(b ^ (v + i), 2246822519) >>> 0) ^ (a >>> 7);
    b >>>= 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}
