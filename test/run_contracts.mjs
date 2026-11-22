import { rolldown } from 'rolldown';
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
