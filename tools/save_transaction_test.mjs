const { revisionStillCurrent, saveContentFingerprint, writeIndexedRecord } = await import('../src/save_transaction.ts');

let checks = 0;
const assert = (condition, message) => {
  checks++;
  if (!condition) throw new Error(message);
};

function fakeDatabase(outcome, { putThrows = false } = {}) {
  return {
    transaction() {
      if (outcome === 'throw') throw new Error('database unavailable');
      const tx = {
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore() {
          return { put() { if (putThrows) throw new Error('quota'); } };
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
}

assert(await writeIndexedRecord(fakeDatabase('complete'), 'slots', 'default', { ver: 2 }), 'complete must commit');
assert(!await writeIndexedRecord(fakeDatabase('error'), 'slots', 'default', {}), 'onerror must fail');
assert(!await writeIndexedRecord(fakeDatabase('abort'), 'slots', 'default', {}), 'onabort must fail');
assert(!await writeIndexedRecord(fakeDatabase('error-abort'), 'slots', 'default', {}), 'duplicate failure events must settle once');
assert(!await writeIndexedRecord(fakeDatabase('throw'), 'slots', 'default', {}), 'transaction throw must fail');
assert(!await writeIndexedRecord(fakeDatabase('complete', { putThrows: true }), 'slots', 'default', {}), 'put throw must fail');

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
