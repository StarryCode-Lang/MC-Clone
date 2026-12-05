// 共享引导：把 `src/worldgen` 打包成能在纯 Node 里 import 的 ESM。
// wonder_civ_count / wonder_site_census / civ_walk_* 原本各抄一份 rolldown 引导，
// 现在统一走这里；临时 entry 与产物在 import 完成后立即删除，不再堆在 node_modules/.tmp。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * 通用版：按调用方给的 entry 源码打包并 import（临时文件用完即删）。
 * @param {{ root: string, seed?: number, name: string, source: string }} opts
 */
export async function loadModule({ root, seed = 1337, name, source }) {
  const tmpDir = path.join(root, 'node_modules', '.tmp');
  fs.mkdirSync(tmpDir, { recursive: true });
  const stamp = `${name}.${process.pid}.${Date.now()}`;
  const entry = path.join(tmpDir, `.${stamp}.entry.ts`);
  const bundlePath = path.join(tmpDir, `.${stamp}.bundle.mjs`);
  fs.writeFileSync(entry, source);

  const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
  const rolldown = await import(pathToFileURL(rolldownPath).href);
  const built = await rolldown.rolldown({
    input: { [name]: entry },
    platform: 'node',
    transform: { typescript: { onlyRemoveTypeImports: true } },
  });
  const banner = `
globalThis.location = new URL('http://localhost/?world=fantasy&seed=${seed}');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
try { globalThis.navigator = globalThis.navigator || { hardwareConcurrency: 4 }; } catch (e) { /* Node 21+ */ }
`;
  const out = await built.generate({ format: 'esm', banner });
  fs.writeFileSync(bundlePath, out.output[0].code);
  try {
    return await import(pathToFileURL(bundlePath).href);
  } finally {
    // ESM 已解析进内存，临时文件可以立刻删；失败也不留垃圾。
    for (const p of [entry, bundlePath]) {
      try { fs.rmSync(p, { force: true }); } catch { /* 忽略 */ }
    }
  }
}

/**
 * @param {{ root: string, seed?: number, name: string, exports?: string[] }} opts
 *   name   —— bundle 的逻辑名（仅用于临时文件名，避免多脚本并发互撞）
 *   seed   —— 写进 banner 的 URL seed，决定 worldgen 的随机序列
 *   exports—— 需要从 src/worldgen 取出的导出（默认 STRUCTURES / wonderSpawnAnchor）
 * @returns {Promise<any>} 打包后的模块命名空间
 */
export async function loadWorldgen({ root, seed = 1337, name, exports }) {
  const names = exports ?? ['STRUCTURES', 'wonderSpawnAnchor'];
  return loadModule({
    root, seed, name,
    source: `export { ${names.join(', ')} } from '../../src/worldgen';\n`,
  });
}
