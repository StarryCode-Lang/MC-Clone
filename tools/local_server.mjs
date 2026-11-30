import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const portArg = process.argv.indexOf('--port');
const port = portArg >= 0 ? Number(process.argv[portArg + 1]) : 8765;
const host = '127.0.0.1';
const mime = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'], ['.json', 'application/json; charset=utf-8'],
  ['.wasm', 'application/wasm'], ['.png', 'image/png'], ['.svg', 'image/svg+xml'],
  ['.ico', 'image/x-icon'], ['.webmanifest', 'application/manifest+json; charset=utf-8'],
]);

function openBrowser(url) {
  const command = process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

// gzip 预压缩缓存：dist/ 只有约 1.3MB 静态文件，启动时一次性压缩并常驻内存，
// 请求路径零压缩开销。浏览器带 Accept-Encoding: gzip 时直接宣读编码体
// （传输量约为原始的 1/3，首次加载与弱网环境收益最明显）。
const gzCache = new Map();
function gzipOf(file, body) {
  let g = gzCache.get(file);
  if (g === undefined) {
    try { g = gzipSync(body, { level: 9 }); } catch { g = null; }
    gzCache.set(file, g);
  }
  return g;
}

const server = createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  try {
    const pathname = decodeURIComponent(new URL(req.url ?? '/', `http://${host}`).pathname);
    const relative = normalize(pathname).replace(/^([/\\])+/, '') || 'index.html';
    let file = resolve(join(root, relative));
    if (file !== root && !file.startsWith(root + '\\') && !file.startsWith(root + '/')) { res.writeHead(403).end(); return; }
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    const body = await readFile(file);
    const headers = {
      'Content-Type': mime.get(extname(file).toLowerCase()) ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    };
    const accept = String(req.headers['accept-encoding'] ?? '');
    if (accept.includes('gzip')) {
      const gz = gzipOf(file, body);
      if (gz) {
        headers['Content-Encoding'] = 'gzip';
        headers['Vary'] = 'Accept-Encoding';
        res.writeHead(200, headers);
        res.end(req.method === 'HEAD' ? undefined : gz);
        return;
      }
    }
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
});

server.listen(port, host, () => {
  const url = `http://${host}:${port}/`;
  console.log(`MCC local game: ${url}`);
  if (process.argv.includes('--open')) openBrowser(url);
});
