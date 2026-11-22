// 契约组进程预加载：把契约里的 `import('rolldown')` 重定向到带内容缓存的薄包装。
// 仅用于 test/contracts_group_runner.mjs 的组进程；直接 `node test/contracts/x.ts`
// 不走这里，保持原有行为（便于单契约排障）。
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const shim = pathToFileURL(path.resolve(process.cwd(), 'test', 'contracts_bundle_cache.mjs')).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'rolldown') return { url: shim, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});