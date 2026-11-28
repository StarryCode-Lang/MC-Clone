// 走 test/contracts_bundle_cache.mjs 的 rolldown 包装：bundle 输入（契约源码 + 入口 +
// src 内容 + rolldown 版本）完全确定，未改源码时复用上次的 bundle，断言照常执行。
import { rolldown } from './contracts_bundle_cache.mjs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const built = await rolldown({ input: 'test/gameplay_contracts.ts', platform: 'node' });
const result = await built.generate({ format: 'esm', banner: `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.window = globalThis;
` });
const output = path.resolve(`node_modules/.tmp/gameplay-contracts.${process.pid}.mjs`);
await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, result.output[0].code);
await built.close();
try {
  await import(pathToFileURL(output).href);
} finally {
  // 临时 bundle 清理属尽力而为：safe-delete shim 达批量阈值会 fail-closed，不能让整组假失败。
  await rm(output, { force: true }).catch(() => {});
}
