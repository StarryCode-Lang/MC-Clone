const { initializeWithRecovery, loadOptionalWithRetry } = await import('../../src/async_recovery.ts');

let checks = 0;
const assert = (value, message) => { checks++; if (!value) throw new Error(message); };

const renderer = { ready: true };
const statuses = [];
let failure = '';
const failed = initializeWithRecovery(renderer, async () => { throw new Error('WebGPU unavailable'); },
  status => statuses.push(status), error => { failure = String(error); });
assert(renderer.ready === false && statuses.join(',') === 'initializing', 'renderer must stop drawing while initialization is pending');
assert(await failed === false && renderer.ready === false && statuses.at(-1) === 'failed' && failure.includes('WebGPU'), 'renderer failure must be visible and remain not-ready');
assert(await initializeWithRecovery(renderer, async () => {}, status => statuses.push(status), () => {}) === true,
  'fallback retry must be able to recover');
assert(renderer.ready && statuses.at(-1) === 'ready', 'successful retry must enable drawing');

const optional = { ready: false };
assert(await loadOptionalWithRetry(optional, true, async () => { throw new Error('SMAA chunk failed'); }) === 'failed'
  && optional.ready === false && optional.loading === false && optional.error.includes('SMAA'), 'optional pipeline must fall back and release loading lock');
assert(await loadOptionalWithRetry(optional, true, async () => {}) === 'loaded' && optional.ready && !optional.error,
  'optional pipeline must retry after failure');
assert(await loadOptionalWithRetry(optional, false, async () => { throw new Error('must not run'); }) === 'skipped',
  'disabled optional pipeline must skip loading');

let release;
const gate = new Promise(resolve => { release = resolve; });
const first = loadOptionalWithRetry(optional, true, async () => { await gate; });
assert(await loadOptionalWithRetry(optional, true, async () => {}) === 'skipped', 'duplicate optional load must be suppressed');
release();
assert(await first === 'loaded', 'in-flight optional load must finish');

console.log(`RENDER RECOVERY PASS: ${checks} checks`);
