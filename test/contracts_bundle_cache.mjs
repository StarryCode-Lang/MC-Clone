// 契约 rolldown 打包缓存（只被 test/contracts_preload.mjs 注入，正常 node 直跑契约不启用）
//
// 背景：78 个契约里约一半时间花在 rolldown 把 src 打成一个 ESM bundle。bundle 的输入
// 完全确定（契约文件源码 + 入口文本 + banner + src 内容 + rolldown 版本），因此按内容
// 哈希缓存生成结果，未改源码时直接复用，断言仍原样执行。
//
// 失效策略（保守）：
//   - src/**/* 内容哈希（含 .wasm）变化 → 全部失效；
//   - 契约文件内容变化（插件/桩/入口文本都在里面）→ 该契约失效；
//   - rolldown 版本 / cache format / platform / transform / banner / 入口文件名变化 → 失效。
// 组内多个 bundle 用不同桩但入口文本相同的场景（如 r71 的 nether/end 会话）由
// inputName 区分；同契约内 bundle 名唯一（已静态核对，无重复）。
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const CACHE_VERSION = 2;
const cacheDir = path.join(root, 'node_modules', '.tmp', 'contract-bundle-cache');
const realRolldownUrl = pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href;
const { rolldown: realRolldown } = await import(realRolldownUrl);

let rolldownVersion = 'unknown';
try { rolldownVersion = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'rolldown', 'package.json'), 'utf8')).version; } catch { /* 忽略 */ }

let srcStampCache = null;
function walk(dir, out) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
}
function srcStamp() {
  if (srcStampCache) return srcStampCache;
  const files = [];
  walk(path.join(root, 'src'), files);
  files.sort();
  const h = createHash('sha1');
  for (const f of files) {
    h.update(path.relative(root, f));
    try { h.update(fs.readFileSync(f)); } catch { /* 文件在扫描期间消失：按名字参与哈希 */ }
  }
  srcStampCache = h.digest('hex');
  return srcStampCache;
}
function contractName() {
  if (globalThis.__MCC_CONTRACT) return String(globalThis.__MCC_CONTRACT);
  const argv = process.argv[1] || '';
  return path.basename(argv, path.extname(argv));
}
function contractSource(name) {
  try { return fs.readFileSync(path.join(root, 'test', 'contracts', name + '.ts')); } catch { return Buffer.from(''); }
}

function cacheKey(entry, banner, inputName, options) {
  const h = createHash('sha1');
  h.update('v' + CACHE_VERSION);
  h.update(rolldownVersion);
  h.update(srcStamp());
  h.update(contractName());
  h.update(contractSource(contractName()));
  h.update(String(inputName || ''));
  h.update(banner || '');
  h.update(JSON.stringify({ platform: options.platform || '', transform: options.transform || null }));
  h.update(JSON.stringify((options.plugins || []).map((p) => (p && p.name) || 'unnamed')));
  h.update(fs.readFileSync(entry));
  return h.digest('hex');
}

function loadCached(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(parsed.output)) return null;
    return parsed.output;
  } catch { return null; }
}
function saveCached(file, output) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const slim = output.map((c) => ({ code: c.code, fileName: c.fileName, isEntry: !!c.isEntry, type: c.type, name: c.name }));
  const tmp = file + '.' + process.pid + '.tmp';
  try { fs.writeFileSync(tmp, JSON.stringify({ output: slim })); fs.renameSync(tmp, file); }
  catch { try { fs.rmSync(tmp, { force: true }); } catch { /* 忽略 */ } }
}

export async function rolldown(options) {
  let entry = options.input;
  let inputName = '';
  if (entry && typeof entry === 'object') {
    inputName = Object.keys(entry)[0] || '';
    entry = Object.values(entry)[0];
  }
  entry = path.resolve(entry);
  return {
    async generate({ format = 'esm', banner = '' } = {}) {
      const finalKey = cacheKey(entry, banner, inputName, options);
      const file = path.join(cacheDir, finalKey + '.json');
      const cached = loadCached(file);
      if (cached) return { output: cached };
      const built = await realRolldown(options);
      try {
        const out = await built.generate({ format, banner });
        saveCached(file, out.output);
        return out;
      } finally {
        try { await built.close(); } catch { /* 忽略 */ }
      }
    },
    async close() { /* 缓存层不持有真实 builder；generate 内已关闭 */ },
  };
}

export default { rolldown };