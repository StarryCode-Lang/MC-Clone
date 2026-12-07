const { revisionStillCurrent, saveContentFingerprint, writeIndexedRecord, writeIndexedBatch } = await import('../../src/storage/save_transaction.ts');

let checks = 0;
const assert = (condition, message) => {
  checks++;
  if (!condition) throw new Error(message);
};

function fakeDatabase(outcome, { putThrows = false, throwOnPutIndex = -1 } = {}) {
  const state = { aborts: 0, committed: [] };
  const db = {
    state,
    transaction() {
      if (outcome === 'throw') throw new Error('database unavailable');
      let putsSeen = 0;
      const tx = {
        oncomplete: null,
        onerror: null,
        onabort: null,
        abort() { state.aborts++; state.committed = []; }, // 模拟 IDB abort：已排队操作回滚丢弃
        objectStore() {
          return { put(value, key) {
            const idx = putsSeen++;
            if (putThrows || idx === throwOnPutIndex) throw new Error('quota/clone failure');
            state.committed.push({ key, value });
          }, delete() {} };
        },
      };
      queueMicrotask(() => {
        if (outcome === 'complete') tx.oncomplete?.();
        if (outcome === 'error') tx.onerror?.();
        if (outcome === 'abort') tx.onabort?.();
        if (outcome === 'error-abort') { tx.onerror?.(); tx.onabort?.(); }
      });
      return tx;
    },
  };
  return db;
}

assert(await writeIndexedRecord(fakeDatabase('complete'), 'slots', 'default', { ver: 2 }), 'complete must commit');
assert(!await writeIndexedRecord(fakeDatabase('error'), 'slots', 'default', {}), 'onerror must fail');
assert(!await writeIndexedRecord(fakeDatabase('abort'), 'slots', 'default', {}), 'onabort must fail');
assert(!await writeIndexedRecord(fakeDatabase('error-abort'), 'slots', 'default', {}), 'duplicate failure events must settle once');
assert(!await writeIndexedRecord(fakeDatabase('throw'), 'slots', 'default', {}), 'transaction throw must fail');
{
  const db = fakeDatabase('complete', { putThrows: true });
  assert(!await writeIndexedRecord(db, 'slots', 'default', {}), 'put throw must fail');
  assert(db.state.aborts === 1, 'sync put throw must abort the transaction');
  assert(db.state.committed.length === 0, 'no queued op may commit after sync throw');
}

// S2 回归：批量事务第二项同步抛错 → 事务 abort，第一项与清单都不得落盘
{
  const db = fakeDatabase('complete', { throwOnPutIndex: 1 });
  const ok = await writeIndexedBatch(db, 'slots', [
    { key: 'mc2:x:manifest', value: { v: 1 } },
    { key: 'mc2:x:ec:0:1,2', value: { data: [1, 2] } },
  ], ['legacy-slot']);
  assert(ok === false, 'batch must report failure when second put throws');
  assert(db.state.aborts === 1, 'batch sync throw must abort the whole transaction');
  assert(db.state.committed.length === 0, 'first queued put must roll back with the transaction');
}

const snapshot = { ver: 2, seed: 7, savedAt: 100, edits: {}, inv: [] };
assert(saveContentFingerprint(snapshot) === saveContentFingerprint({ ...snapshot, savedAt: 200 }), 'timestamp must not dirty unchanged content');
assert(saveContentFingerprint(snapshot) !== saveContentFingerprint({ ...snapshot, seed: 8 }), 'content change must alter fingerprint');

let revision = 4;
const capturedRevision = revision;
const pending = writeIndexedRecord(fakeDatabase('complete'), 'slots', 'default', snapshot);
revision++;
assert(await pending, 'concurrent write must still commit its snapshot');
assert(!revisionStillCurrent(capturedRevision, revision), 'new dirty revision must remain dirty after an older snapshot commits');
assert(revisionStillCurrent(revision, revision), 'matching committed revision may clear the dirty marker');

console.log(`SAVE TRANSACTION PASS: ${checks} checks`);
