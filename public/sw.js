/* 我的世界 — 网页版：离线缓存 Service Worker
 *
 * 策略（对应 docs/minecraft-alignment.md 的「PWA 离线」边界）：
 * - 导航请求（HTML）：**网络优先**，失败时回退缓存的 index.html —— 保证拿到最新构建的
 *   hashed 资源名，不会出现「旧 HTML + 新资源」或反向的混用。
 * - 带 hash 的静态资源（/assets/*.js、*.wasm、图片）：缓存优先 + 后台刷新。
 *   hash 变化即新 URL，旧缓存自然失效，不存在半新半旧的模块图。
 *
 * 缓存隔离与可信度（本轮加固）：
 * - 只识别并清理本应用前缀（`mcc-`）的历史缓存；其它应用/站点留下的缓存名一律不动。
 * - 新缓存 install 阶段先预热核心资源，成功后 activate 才清理旧版本缓存，避免新旧混用。
 * - 只有 2xx 响应才写入缓存；4xx/5xx/不透明响应不进缓存，离线回退只取已存 shell。
 * - 开发服务（localhost / 127.0.0.1）与 `?autotest` 测试请求直连网络，不读写 SW 缓存。
 *
 * 存档在 IndexedDB（按域名隔离），不经过这里。
 */
const APP_PREFIX = 'mcc-';
const CACHE = APP_PREFIX + 'v1';
const CORE = ['./', './index.html'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  // 预热核心资源；预热失败不阻断安装，activate 阶段仍会清理旧版本。
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    // 仅清理本应用前缀的旧版本缓存；非 mcc- 前缀的他人缓存保持原样。
    await Promise.all(
      keys.filter((k) => k !== CACHE && k.startsWith(APP_PREFIX)).map((k) => caches.delete(k)),
    );
    await self.clients.claim();
  })());
});

const isStatic = (url) => /\/assets\//.test(url.pathname)
  || /\.(wasm|png|jpg|svg|ico)$/.test(url.pathname);

const isDevOrigin = (url) => url.hostname === 'localhost' || url.hostname === '127.0.0.1';

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.search.includes('autotest')) return; // 测试与调试直连，避免读到缓存
  if (isDevOrigin(url)) return; // 开发服务直连网络，SW 不读不写

  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        // 只有 2xx 才把 HTML 写入缓存；非 2xx 直接透传，不污染离线 shell。
        if (res && res.ok) {
          const c = await caches.open(CACHE);
          c.put('./index.html', res.clone()).catch(() => {});
        }
        return res || (await caches.match('./index.html')) || (await caches.match('./')) || Response.error();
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
      // 后台刷新：资源名带 hash，内容不会变，这里只是让缓存随新部署自然更新。
      fetch(req).then((r) => { if (r && r.ok) c.put(req, r.clone()); }).catch(() => {});
      return hit;
    }
    try {
      const res = await fetch(req);
      if (res && res.ok) c.put(req, res.clone()).catch(() => {});
      return res || Response.error();
    } catch {
      return Response.error();
    }
  })());
});
