import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '../..');
const wasmBase64 = fs.readFileSync(path.join(root, 'src', 'wasm', 'mcvoxel.wasm')).toString('base64');
const banner = `
globalThis.location = new URL('http://localhost/?world=fantasy&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.__WASM_BYTES = Uint8Array.from(Buffer.from('${wasmBase64}', 'base64'));
try { globalThis.navigator = globalThis.navigator || { hardwareConcurrency: 4 }; } catch {}
`;
// 走 test/contracts_bundle_cache.mjs 的 rolldown 包装（bundle 内容缓存）：
// 输入（入口 + src 内容 + wasm banner + rolldown 版本）不变时复用上次 bundle，断言照常执行。
const rolldown = await import(pathToFileURL(path.join(root, 'test', 'contracts_bundle_cache.mjs')).href);
const built = await rolldown.rolldown({
  input: { worldgen_wasm_parity: path.join(here, 'worldgen_wasm_parity_entry.ts') },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const out = await built.generate({ format: 'esm', banner });
/* 临时 bundle 落 node_modules/.tmp（gitignore）：Windows 上删除刚 import 的 .mjs 偶发 EPERM /
 * 回收站 shim 批量阈值 fail-closed，不能把 `.worldgen_wasm_parity.<pid>.mjs` 泄进仓库
 * （并发 verify 时曾在 tools/ 留下 7 个残件）。 */
const tmpDir = path.join(root, 'node_modules', '.tmp');
fs.mkdirSync(tmpDir, { recursive: true });
const bundlePath = path.join(tmpDir, `.worldgen_wasm_parity.${process.pid}.mjs`);
fs.writeFileSync(bundlePath, out.output[0].code);
try { await import(pathToFileURL(bundlePath).href); }
finally { try { fs.rmSync(bundlePath, { force: true }); } catch { /* 回收站 shim 批量阈值 fail-closed，不影响结论 */ } }
const result = globalThis.__WORLDGEN_WASM_PARITY;
if (!result) throw new Error('worldgen parity result missing');
console.log(`WORLDGEN WASM PARITY PASS: ${result.seeds} seeds, ${result.chunks} chunks, ${result.bytes} bytes`);
