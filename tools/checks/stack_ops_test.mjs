// 物品转移与合成事务：先用 rolldown 打包 src/stack_ops.ts（含运行时 ./blocks 依赖，
// 且 blocks→config 顶层引用浏览器全局），再在 shim 环境下执行断言。
// 走 test/contracts_bundle_cache.mjs 的 rolldown 包装（bundle 内容缓存）：
// 输入（src/stack_ops.ts + src 内容 + rolldown 版本）不变时复用上次 bundle，断言照常执行。
import { rolldown } from '../../test/contracts_bundle_cache.mjs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const built = await rolldown({ input: 'src/stack_ops.ts', platform: 'node' });
const result = await built.generate({ format: 'esm', banner: `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.window = globalThis;
` });
const output = path.resolve(`node_modules/.tmp/stack-ops.${process.pid}.mjs`);
await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, result.output[0].code);
await built.close();
let mod;
try {
  mod = await import(pathToFileURL(output).href);
} finally {
  // 临时 bundle 清理属尽力而为：safe-delete shim 有每轮 50 项的批量阈值，
  // 达阈值时 rm 会 fail-closed 而让整组测试假失败（临时文件留着无副作用）。
  await rm(output, { force: true }).catch(() => {});
}
const { craftStacksAtomic, stackTotal, transferStack } = mod;

let checks = 0;
const check = (condition, message) => { checks++; assert.ok(condition, message); };
const clone = slots => slots.map(stack => stack ? { ...stack } : null);

for (const count of [1, 32, 64]) {
  for (const reverse of [false, true]) {
    const a = [{ type: 7, count }, null];
    const b = [null, null, null];
    const source = reverse ? b : a;
    const target = reverse ? a : b;
    if (reverse) { source[0] = { type: 7, count }; target[0] = null; }
    const before = stackTotal(source) + stackTotal(target);
    check(transferStack(source, 0, target) === count, `${count} items move in ${reverse ? 'reverse' : 'forward'} direction`);
    check(stackTotal(source) + stackTotal(target) === before, `${count} items conserved`);
    check(source[0] === null, `${count} source cleared`);
  }
}

{
  const source = [{ type: 9, count: 32 }];
  const target = [{ type: 9, count: 50 }, null];
  const original = source[0];
  check(transferStack(source, 0, target) === 32, 'partial merge plus empty slot moves all');
  check(target[0]?.count === 64 && target[1]?.count === 18, 'partial merge distribution is exact');
  check(target[1] !== original, 'destination never aliases cleared source object');
}

{
  const source = [{ type: 9, count: 32 }];
  const target = new Array(9).fill(null).map((_, i) => ({ type: i === 0 ? 9 : 40 + i, count: 64 }));
  target[0].count = 60;
  check(transferStack(source, 0, target) === 4, 'full target only accepts merge capacity');
  check(source[0]?.count === 28 && target[0].count === 64, 'unmoved remainder stays in source');
}

for (const outputCount of [4, 9]) {
  const slots = [{ type: 1, count: 3 }, { type: 2, count: 2 }, null, null, null, null, null, null, null];
  check(craftStacksAtomic(slots, [[1, 2], [2, 1]], 90, outputCount), `craft ${outputCount} output succeeds`);
  check(slots.some(stack => stack?.type === 90 && stack.count === outputCount), `craft ${outputCount} output committed`);
  check(stackTotal(slots) === 2 + outputCount, `craft ${outputCount} has exact material/output balance`);
}

{
  const full = new Array(9).fill(null).map((_, i) => ({ type: i === 0 ? 1 : 20 + i, count: 64 }));
  const before = clone(full);
  check(!craftStacksAtomic(full, [[1, 1]], 99, 9), 'full inventory rejects multi-item output');
  check(JSON.stringify(full) === JSON.stringify(before), 'failed craft leaves all inputs unchanged');
}

console.log(`STACK OPS PASS: ${checks} checks`);
