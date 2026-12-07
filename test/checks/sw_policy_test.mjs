// SW 策略静态测试（F 域）：在伪造的 SW 全局环境里加载 public/sw.js，
// 断言缓存隔离、2xx 才入缓存、开发/测试/跨源直连等判定。不启动真实浏览器。
//
// 用法：node test/checks/sw_policy_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const src = fs.readFileSync(path.join(root, 'public', 'sw.js'), 'utf8');

const listeners = {};
const swSelf = {
  addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); },
  skipWaiting() {},
  clients: { claim: async () => {} },
};

const cacheStore = new Map();
const fakeCaches = {
  async open(name) {
    return {
      put: async (key, res) => { cacheStore.set(`${name}|${key}`, res); },
      match: async (key) => cacheStore.get(`${name}|${key}`),
    };
  },
  async keys() {
    return [...new Set([...cacheStore.keys()].map((k) => k.split('|')[0]))];
  },
  async delete(name) {
    for (const k of [...cacheStore.keys()]) if (k.startsWith(`${name}|`)) cacheStore.delete(k);
  },
  async match(key) {
    for (const [k, v] of cacheStore) if (k.endsWith(`|${key}`)) return v;
    return undefined;
  },
};

const sandbox = {
  self: swSelf,
  caches: fakeCaches,
  location: { origin: 'http://mc.local' },
  URL,
  Response,
  console,
  fetch: (...a) => globalThis.__fetchImpl(...a),
};
const fn = new Function(...Object.keys(sandbox), `${src}\n;`);
fn(...Object.values(sandbox));
// 当前版本缓存名由 sw.js 注入（构建哈希 / dev），测试读取真实值，不再写死 'mcc-v1'。
const CACHE_NAME = swSelf.__MCC_CACHE;
if (!CACHE_NAME) { console.error('sw.js 未暴露 __MCC_CACHE'); process.exit(1); }

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) console.log(`PASS ${name}`);
  else { failures++; console.log(`FAIL ${name} ${detail}`); }
}

function makeReq({ method = 'GET', mode = 'cors', url }) {
  return { method, mode, url };
}
function runFetch(req) {
  const responded = [];
  const e = { request: req, respondWith: (p) => responded.push(p) };
  for (const h of listeners.fetch ?? []) h(e);
  return responded[0];
}

// 1. activate：只清本应用前缀旧缓存，他人缓存保留。
(async () => {
  cacheStore.clear();
  cacheStore.set('mcc-old|./index.html', {});
  cacheStore.set('other-app|./shell.html', {});
  cacheStore.set(CACHE_NAME + '|./index.html', {});
  for (const h of listeners.activate ?? []) await h({ waitUntil: (p) => p });
  const keys = await fakeCaches.keys();
  check('activate 清理 mcc- 旧版本', !keys.includes('mcc-old'), `keys=${keys.join(',')}`);
  check('activate 保留他人缓存', keys.includes('other-app'), `keys=${keys.join(',')}`);
  check('activate 保留当前版本', keys.includes(CACHE_NAME), `keys=${keys.join(',')}`);

  // 2. 导航 2xx：写入离线 shell。
  cacheStore.delete(CACHE_NAME + '|./index.html');
  globalThis.__fetchImpl = async () => ({ ok: true, status: 200, clone() { return this; } });
  let p = runFetch(makeReq({ mode: 'navigate', url: 'http://mc.local/' }));
  await p;
  check('导航 2xx 写入 index.html', cacheStore.has(CACHE_NAME + '|./index.html'));

  // 3. 导航 500：不写缓存，直接透传响应。
  cacheStore.delete(CACHE_NAME + '|./index.html');
  globalThis.__fetchImpl = async () => ({ ok: false, status: 500, clone() { return this; } });
  p = runFetch(makeReq({ mode: 'navigate', url: 'http://mc.local/' }));
  const res500 = await p;
  check('导航非 2xx 不污染 shell', !cacheStore.has(CACHE_NAME + '|./index.html'));
  check('导航非 2xx 透传响应', res500 && res500.status === 500);

  // 4. 导航离线：回退已存 shell。
  cacheStore.set(CACHE_NAME + '|./index.html', { offline: true });
  globalThis.__fetchImpl = async () => { throw new Error('network down'); };
  p = runFetch(makeReq({ mode: 'navigate', url: 'http://mc.local/' }));
  const fallback = await p;
  check('离线导航回退缓存 shell', fallback && fallback.offline === true);

  // 5. 静态资源命中：后台刷新仅在 2xx 时写回。
  cacheStore.set(CACHE_NAME + '|/assets/app.js', { cached: true });
  globalThis.__fetchImpl = async () => ({ ok: true, status: 200, clone() { return this; } });
  p = runFetch(makeReq({ url: 'http://mc.local/assets/app.js' }));
  await p;
  check('静态命中返回缓存', cacheStore.get(CACHE_NAME + '|/assets/app.js')?.cached === true);

  // 6. 开发 origin 直连：SW 不拦截。
  p = runFetch(makeReq({ mode: 'navigate', url: 'http://localhost:5173/' }));
  check('localhost 开发服务直连绕过', p === undefined);

  // 7. autotest 查询直连绕过。
  p = runFetch(makeReq({ mode: 'navigate', url: 'http://mc.local/?autotest=1' }));
  check('autotest 请求直连绕过', p === undefined);

  // 8. 跨源直连绕过。
  p = runFetch(makeReq({ url: 'https://cdn.example.com/x.png' }));
  check('跨源请求直连绕过', p === undefined);

  console.log(failures === 0 ? 'SW_POLICY PASS' : `SW_POLICY FAILED (${failures})`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
