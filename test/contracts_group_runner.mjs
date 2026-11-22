// 契约组 runner：一个进程内顺序执行多个契约（node --import test/contracts_preload.mjs ...）
//
// 为什么合并：每个契约单进程要付 ~0.3s 的 node 启动 + rolldown 原生模块加载；79 个契约
// 就是 ~24s 的固定成本。按 test/contracts_manifest.mjs 分成 5 组后，固定成本只付 5 次。
//
// 隔离：契约会在 globalThis 上挂钩子（__mcAnalogLevel / __mcWeightedPlateLevels / document
// shim 等）。组内顺序执行时必须恢复现场，否则后跑的契约会看到前一个契约的全局状态
// （实测 r79/r71 会因此假失败）。每个契约前后做 globalThis 属性描述符快照/恢复。
//
// 输出协议（verify.mjs 解析）：
//   CONTRACT_BEGIN <name>
//   CONTRACT_OUT   <name> <一行契约自身输出>   （原样保留，便于失败定位）
//   CONTRACT_DONE  <name> <ms> PASS|FAIL
//   GROUP_DONE     <count> <ms>
// 任一契约抛错 → 打 FAIL + 完整栈，停止本组剩余契约，进程退出码 1（组间由 verify 短路）。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const names = process.argv.slice(2);
const root = process.cwd();
const t0All = Date.now();
// 契约临时 bundle 落在本进程专属目录（node_modules/.tmp-contracts.<pid>，与 .tmp 同层，
// 保证入口文件里 ../../src 的相对深度不变），避免并发 verify 互相覆盖；
// 进程结束统一清理（正常路径各契约已删自己的文件，这里只回收目录）。
const tmpRunDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
process.once('exit', () => { try { fs.rmSync(tmpRunDir, { recursive: true, force: true }); } catch { /* 忽略 */ } });

function snapshotGlobals() {
  const m = new Map();
  for (const k of Object.getOwnPropertyNames(globalThis)) m.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
  return m;
}
function restoreGlobals(snap) {
  for (const k of Object.getOwnPropertyNames(globalThis)) {
    if (!snap.has(k)) { try { delete globalThis[k]; } catch { /* 不可配置属性：尽力而为 */ } }
  }
  for (const [k, d] of snap) {
    const cur = Object.getOwnPropertyDescriptor(globalThis, k);
    if (cur && d && cur.value === d.value && cur.get === d.get && cur.set === d.set
      && cur.writable === d.writable && cur.configurable === d.configurable && cur.enumerable === d.enumerable) continue;
    try { Object.defineProperty(globalThis, k, d); } catch { /* 内置只读属性：忽略 */ }
  }
}

let failed = 0;
for (const name of names) {
  console.log(`CONTRACT_BEGIN ${name}`);
  const t = Date.now();
  const snap = snapshotGlobals();
  globalThis.__MCC_CONTRACT = name;
  const captured = [];
  const origLog = console.log;
  const origError = console.error;
  console.log = (...args) => captured.push(args.map((a) => (typeof a === 'string' ? a : String(a))).join(' '));
  console.error = (...args) => captured.push(args.map((a) => (typeof a === 'string' ? a : String(a))).join(' '));
  try {
    await import(pathToFileURL(path.join(root, 'test', 'contracts', name + '.ts')).href);
  } catch (e) {
    console.log = origLog;
    console.error = origError;
    for (const line of captured) origLog(`CONTRACT_OUT ${name} ${line}`);
    origError(`CONTRACT_DONE ${name} ${Date.now() - t} FAIL`);
    origError(String((e && e.stack) || e));
    failed = 1;
    break;
  } finally {
    console.log = origLog;
    console.error = origError;
    restoreGlobals(snap);
  }
  for (const line of captured) console.log(`CONTRACT_OUT ${name} ${line}`);
  console.log(`CONTRACT_DONE ${name} ${Date.now() - t} PASS`);
}
console.log(`GROUP_DONE ${names.length} ${Date.now() - t0All}`);
process.exitCode = failed;