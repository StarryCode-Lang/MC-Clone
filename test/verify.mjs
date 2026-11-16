// 分层快速验证编排：node test/verify.mjs（npm run verify）
// 目标：把波级验证压缩到 ~1 分钟（原全套 ≈ 250s 的 1/5 以内），断言一个不减。
//   verify:quick = 主 typecheck（增量）+ 核心契约抽样 8 + 核心工具 4 —— 日常 ~10s（R43 精简：
//                  此前 quick 注释声称跳过 typecheck 但实现未跳，五路 tsc 全跑 ~15s 是组 A 最长路径）
//   verify       = typecheck×5（并行）+ 全部契约 + 全部 node 步骤（并行）+ 浏览器 autotest
//   verify:full  = verify + js/worker 渲染后端 + far/fantasy/viewpoints 审计 + 触屏审计（天级/提交前）
// 浏览器类必须串行（GPU 互抢会假失败）；node 类全部并行（多核）。
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TSC = process.execPath; // node.exe
const node = (args) => [TSC, args];

let failed = 0;
const results = [];
function record(label, ms, ok, note = '') {
  results.push({ label, ms, ok, note });
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label} (${(ms / 1000).toFixed(1)}s)${note ? ' ' + note : ''}`);
}
function runOnce(label, cmd, args, opts = {}) {
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { cwd: root, stdio: opts.quiet ? 'ignore' : ['ignore', 'pipe', 'pipe'], shell: false, encoding: 'utf8', timeout: opts.timeout ?? 300000 });
  const ok = r.status === 0;
  if (!ok && r.stdout) { try { fs.writeFileSync(path.join(root, 'node_modules/.tmp/verify-fail.log'), r.stdout + (r.stderr || '')); } catch {} }
  record(label, Date.now() - t0, ok, ok ? '' : (r.stderr || r.stdout || '').split('\n').slice(0, 6).join(' | '));
  return ok;
}

const quick = process.argv.includes('--quick'); // --quick：日常快验（编辑器已做类型检查，跳过全量 typecheck/浏览器）
const t0All = Date.now();

/* —— 1. 并行组 A：typecheck + 契约 + node 步骤（全部无浏览器）—— */
{
  const quickJobs = [
    { label: 'typecheck', cmd: process.execPath, args: ['node_modules/typescript/bin/tsc', '--incremental', '--tsBuildInfoFile', 'node_modules/.tmp/tsc-main.tsbuildinfo', '--noEmit'] },
    ...['redstone', 'r41_piston_anim', 'crafting_grid', 'r40_sticky', 'water_chest', 'crops2', 'enchant_combat', 'r39_manifest'].map(c => ({ label: '契约:' + c, cmd: process.execPath, args: [`test/contracts/${c}.ts`] })),
    { label: '表漂移', cmd: process.execPath, args: ['tools/table_drift_check.mjs'] },
    { label: '结构奇偶', cmd: process.execPath, args: ['tools/structure_parity_check.mjs', 'node_modules/.tmp/parity_verify.json', '--baseline', 'tools/parity_baseline.json'] },
    { label: '物品转移', cmd: process.execPath, args: ['tools/stack_ops_test.mjs'] },
    { label: '生成一致性', cmd: process.execPath, args: ['tools/worldgen_wasm_parity_test.mjs'] },
  ];
  const tscConfigs = ['', 'data', 'worldgen', 'worker', 'wasm'];
  const jobs = [];
  if (quick) {
    jobs.push(...quickJobs);
  } else {
    for (const c of tscConfigs) {
      const label = 'typecheck' + (c ? ':' + c : '');
      jobs.push({ label, cmd: process.execPath, args: ['node_modules/typescript/bin/tsc', '--incremental', '--tsBuildInfoFile', `node_modules/.tmp/tsc-${c || 'main'}.tsbuildinfo`, ...(c ? ['-p', `tsconfig.${c}.json`] : ['--noEmit'])] });
    }
    // 契约（自打包 node 直跑）
    for (const c of ['anvil_grindstone', 'lapis', 'enchant_deep', 'crafting_grid', 'orbs', 'bed_geometry', 'water_chest', 'dye_sheep', 'crops2', 'difficulty', 'redstone', 'trading', 'world3', 'r27_interior', 'r28_explore', 'r29_alloy', 'r30_station', 'r31_mansion', 'r32_altar', 'r32_dragon', 'r33_buried', 'r34_wither', 'r35_beacon', 'r36_ench3', 'r37_survey', 'r39a_terracotta', 'r39b_glass_carpet', 'r39c_stone', 'r39d_world', 'r39e_items', 'r39f_creatures', 'r39_manifest']) {
      jobs.push({ label: '契约:' + c, cmd: process.execPath, args: [`test/contracts/${c}.ts`] });
    }
    // run_all 的 node 侧步骤（照搬 run_all.mjs 顺序；浏览器类不在本组）
    jobs.push({ label: '远景列', cmd: process.execPath, args: ['test/far_columns_test.mjs'] });
    jobs.push({ label: '物品转移', cmd: process.execPath, args: ['tools/stack_ops_test.mjs'] });
    jobs.push({ label: '存档事务', cmd: process.execPath, args: ['tools/save_transaction_test.mjs'] });
    jobs.push({ label: '存档编解码', cmd: process.execPath, args: ['tools/save_roundtrip_test.mjs'] });
    jobs.push({ label: '生成一致性', cmd: process.execPath, args: ['tools/worldgen_wasm_parity_test.mjs'] });
    jobs.push({ label: '渲染恢复', cmd: process.execPath, args: ['tools/render_recovery_test.mjs'] });
    jobs.push({ label: 'delta差分', cmd: process.execPath, args: ['tools/delta_test.mjs'] });
    jobs.push({ label: '表漂移', cmd: process.execPath, args: ['tools/table_drift_check.mjs'] });
    jobs.push({ label: '缓存编解码', cmd: process.execPath, args: ['tools/cache_codec_test.mjs'] });
    jobs.push({ label: '罗盘', cmd: process.execPath, args: ['test/compass_check.js'] });
    jobs.push({ label: '结构奇偶', cmd: process.execPath, args: ['tools/structure_parity_check.mjs', 'node_modules/.tmp/parity_verify.json', '--baseline', 'tools/parity_baseline.json'] });
  }

  console.log(`[verify] 并行组 A：${jobs.length} 项（typecheck/契约/node 步骤${quick ? '，quick 抽样' : ''}）`);
  const t0 = Date.now();
  let done = 0;
  for (const j of jobs) {
    const child = spawn(j.cmd, j.args, { cwd: root, stdio: 'ignore', shell: false });
    child.on('exit', (code) => { record(j.label, Date.now() - t0, code === 0); done++; });
    child.on('error', () => { record(j.label, Date.now() - t0, false, 'spawn error'); done++; });
  }
  // 等待组 A 全部完成
  await new Promise((resolve) => {
    const timer = setInterval(() => { if (done >= jobs.length) { clearInterval(timer); resolve(); } }, 100);
  });
  console.log(`[verify] 组 A 完成（${((Date.now() - t0) / 1000).toFixed(1)}s）`);
}

/* —— 2. 串行浏览器组（GPU 独占；quick 跳过）—— */
if (!quick) runOnce('浏览器 autotest（全量测试）', process.execPath, ['test/run_autotest.mjs'], { timeout: 300000 });
if (process.argv.includes('--full')) {
  runOnce('渲染冒烟（wasm+auto 后端，全断言）', process.execPath, ['test/render_audit.mjs', '--backends=wasm,auto'], { timeout: 300000 });
  runOnce('渲染冒烟（js+worker 后端）', process.execPath, ['test/render_audit.mjs', '--backends=js,worker'], { timeout: 300000 });
  runOnce('远景结构审计', process.execPath, ['test/far_structure_audit.mjs'], { timeout: 300000 });
  runOnce('奇观审计', process.execPath, ['test/fantasy_audit.mjs'], { timeout: 300000 });
  runOnce('奇观视角审计', process.execPath, ['test/fantasy_viewpoints_audit.mjs'], { timeout: 300000 });
  runOnce('触屏审计', process.execPath, ['test/touch_audit.mjs'], { timeout: 300000 });
}

const total = ((Date.now() - t0All) / 1000).toFixed(1);
console.log(`\nVERIFY ${failed === 0 ? 'PASS' : `FAILED (${failed})`} — ${total}s（${results.length} 项）`);
process.exit(failed === 0 ? 0 : 1);
