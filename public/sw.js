/* 我的世界 — 网页版：离线缓存 Service Worker
 *
 * 策略（对应 docs/minecraft-alignment.md 的「PWA 离线」边界）：
 * - 导航请求（HTML）：**网络优先**，失败时回退缓存的 index.html —— 保证拿到最新构建的
 *   hashed 资源名，不会出现「旧 HTML + 新资源」或反向的混用。
 * - 带 hash 的静态资源（/assets/*.js、*.wasm、图片）：缓存优先 + 后台刷新。
 *   hash 变化即新 URL，旧缓存自然失效，不存在半新半旧的模块图。
 * - 版本号变更时 activate 删除所有旧缓存。
 * - 存档在 IndexedDB（按域名隔离），不经过这里；`?autotest` 请求一律直连网络。
 */
const CACHE = 'mcc-v1';
const CORE = ['./', './index.html'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

const isStatic = (url) => /\/assets\//.test(url.pathname)
  || /\.(wasm|png|jpg|svg|ico)$/.test(url.pathname);

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.search.includes('autotest')) return; // 测试与调试直连，避免读到缓存

  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        const c = await caches.open(CACHE);
        c.put('./index.html', res.clone()).catch(() => {});
        return res;
      } catch {
        return (await caches.match('./index.html')) || (await caches.match('./')) || Response.error();
      }
    })());
    return;
  }

  if (!isStatic(url)) return;

  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req);
    if (hit) {
      // 后台刷新：资源名带 hash，内容不会变，这里只是让缓存随新部署自然更新
      fetch(req).then((r) => { if (r && r.ok) c.put(req, r.clone()); }).catch(() => {});
      return hit;
    }
    try {
      const res = await fetch(req);
      if (res && res.ok) c.put(req, res.clone()).catch(() => {});
      return res;
    } catch {
      return Response.error();
    }
  })());
});
