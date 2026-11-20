// 全量测试编排：node test/run_all.mjs（npm run test:all）
// 顺序：Node 侧快测（wasm 差分 / 表漂移 / 结构奇偶 / 缓存编解码）→ 无头浏览器 autotest。
// R11-B 提速：独立契约文件全部并行（fastcheck 同款编排，≈串行 1/4 时长）；
//   首两个重步骤（远景列 / gameplay 主契约）与其余 node 工具测试并行组 A，浏览器类保持串行收尾。
// 并行组任一失败 → 收集全部结果后统一报错（不再「首个失败即停」，方便一次看全）。
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const parityOutDir = path.join(root, 'node_modules', '.tmp');
fs.mkdirSync(parityOutDir, { recursive: true });

/* —— 串行前置：无（全部可并行）—— */
/* 契约清单：扫自 test/contracts/*.ts（不再硬编码——新增契约文件若忘了登记，旧版会静默漏跑）。
 * 标签用文件名（文件名已含轮次/族信息，如 r73_r74 / batch6c）。 */
const contractDir = path.join(root, 'test', 'contracts');
const contractSteps = fs.readdirSync(contractDir)
  .filter(f => f.endsWith('.ts'))
  .sort()
  .map(f => ['契约:' + f.replace(/\.ts$/, ''), 'node', [path.join('test', 'contracts', f)]]);

const parallelSteps = [
  ['远景多层结构与表面合并', 'node', ['test/far_columns_test.mjs']],
  ['采集、材质坐标、自然世界规则', 'node', ['test/run_contracts.mjs']],
  ...contractSteps,
  ['物品转移与合成事务', 'node', ['tools/stack_ops_test.mjs']],
  ['存档事务与并发修订', 'node', ['tools/save_transaction_test.mjs']],
  ['存档编解码与校验', 'node', ['tools/save_roundtrip_test.mjs']],
  ['多种子 JS/WASM/Worker 世界生成一致性', 'node', ['tools/worldgen_wasm_parity_test.mjs']],
  ['渲染初始化与可选管线故障恢复', 'node', ['tools/render_recovery_test.mjs']],
  ['delta_light 差分测试 (wasm)', 'node', ['tools/delta_test.mjs', '--full']],
  ['方块表漂移检查', 'node', ['tools/table_drift_check.mjs']],
  ['区块缓存编解码 round-trip', 'node', ['tools/cache_codec_test.mjs']],
  ['罗盘方向公式', 'node', ['test/compass_check.mjs']],
  ['结构生成奇偶校验 (vs baseline)', 'node', ['tools/structure_parity_check.mjs',
    path.join(parityOutDir, 'parity_last.json'), '--baseline', 'tools/parity_baseline.json']],
];
/* —— 浏览器类必须串行收尾（GPU 互抢会假失败）——
 * R43 精简：触屏审计移至 npm run test:touch（独立按需跑，平时不重复消耗 ~10s）—— */
const serialSteps = [
  ['无头浏览器 autotest (101 项)', 'node', ['test/run_autotest.mjs']],
];

/* —— 并行组：有界并发 worker pool ——
 * 无界 spawn（约 66 个进程同时 rolldown 打包）会打满 Windows 页面文件：
 *   rolldown-worker 报 "os error 1455 页面文件太小"、V8 OOM、safe-delete 守卫 spawnSync UNKNOWN，
 *   表现为大批契约「假失败」而串行单跑全绿。限到 6 路后既保留并行提速，又不再抢资源。
 * 可用 MCC_TEST_JOBS 覆盖并发度。 */
const CONCURRENCY = Math.max(1, Math.min(parallelSteps.length,
  Number.parseInt(process.env.MCC_TEST_JOBS || '', 10) || 6));
let failed = 0;
const failures = [];
const node = process.execPath;
let cursor = 0;
const runOne = ([label, cmd, args]) => new Promise((resolve) => {
  const child = spawn(cmd === 'node' ? node : cmd, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], shell: false });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { out += d; });
  child.on('exit', code => {
    const ok = code === 0;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
    if (!ok) { failed = code || 1; failures.push([label, out]); }
    resolve();
  });
  child.on('error', (e) => {
    console.log(`FAIL ${label} (spawn error)`);
    failed = 1; failures.push([label, String(e)]);
    resolve();
  });
});
const t0 = Date.now();
console.log(`[run_all] 并行组 ${parallelSteps.length} 项 / 并发度 ${CONCURRENCY}`);
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (cursor < parallelSteps.length) {
    const i = cursor++;
    await runOne(parallelSteps[i]);
  }
}));
if (failures.length) {
  for (const [label, out] of failures) {
    console.error(`\n===== ${label} 失败详情（末 12 行）=====`);
    console.error(out.split('\n').slice(-12).join('\n'));
  }
}
if (failed === 0) console.log(`\n[run_all] 并行组全绿（${parallelSteps.length} 项 / ${((Date.now() - t0) / 1000).toFixed(1)}s）`);

/* —— 串行收尾：浏览器审计（任一失败即停）—— */
for (const [label, cmd, args] of serialSteps) {
  console.log(`\n===== ${label} =====`);
  const r = spawnSync(cmd === 'node' ? node : cmd, args, { cwd: root, stdio: 'inherit', shell: false });
  if (r.error) { console.error(`[${label}] 启动失败: ${r.error.message}`); failed = 1; break; }
  if (r.status !== 0) { console.error(`[${label}] FAILED (exit ${r.status})`); failed = r.status || 1; break; }
}
console.log(failed === 0 ? '\nTEST:ALL PASS' : `\nTEST:ALL FAILED (exit ${failed})`);
process.exit(failed);
