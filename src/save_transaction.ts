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
    try {
      const tx = database.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value, key);
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

/** savedAt is metadata; it must not turn an unchanged world into a new revision. */
export function saveContentFingerprint<T extends { savedAt?: number }>(value: T): string {
  const { savedAt: _savedAt, ...content } = value;
  return JSON.stringify(content);
}

export function revisionStillCurrent(capturedRevision: number, currentRevision: number): boolean {
  return capturedRevision === currentRevision;
}
