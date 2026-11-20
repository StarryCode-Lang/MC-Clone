// 分层快速验证编排：node test/verify.mjs（npm run verify）
// 目标：把波级验证压缩到 ~1 分钟（原全套 ≈ 250s 的 1/5 以内），断言一个不减。
//   verify:quick = 主 typecheck（增量）+ 核心契约抽样 8 + 核心工具 4 —— 日常 ~10s（R43 精简：
//                  此前 quick 注释声称跳过 typecheck 但实现未跳，五路 tsc 全跑 ~15s 是组 A 最长路径）
//   verify       = typecheck×5（并行）+ 全部契约（清单扫自 test/contracts/*.ts）+ 全部 node 步骤（并行）+ 浏览器 autotest
//   verify:full  = verify + js/worker 渲染后端 + far/fantasy/viewpoints 审计 + 触屏审计（天级/提交前）
// 浏览器类必须串行（GPU 互抢会假失败）；node 类并行但**有界并发**（照搬 run_all.mjs 口径）。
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

// 失败摘要：取末尾若干行（每行截断），塞进 record() 的 note
function tailLines(s, n = 3, w = 200) {
  return s.split('\n').map((x) => x.trim()).filter(Boolean).slice(-n).map((x) => (x.length > w ? x.slice(0, w) + '...' : x)).join(' | ');
}

/* 契约清单：扫自 test/contracts/*.ts，而不是硬编码列表。
 * 硬编码清单会静默漏跑新契约（README 声称「全部契约」实则只跑其中一部分）。
 * 读不到目录或目录里没有 .ts 一律直接报错退出，绝不静默跑 0 个契约。 */
function discoverContracts() {
  const dir = path.join(root, 'test', 'contracts');
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    throw new Error(`契约目录不可读：${dir}（${e.message}）`);
  }
  const names = entries
    .filter((d) => d.isFile() && d.name.endsWith('.ts'))
    .map((d) => path.basename(d.name, '.ts'))
    .sort(); // 纯字典序（码位序），与机器 locale 无关，输出顺序稳定
  if (!names.length) throw new Error(`契约目录为空：${dir}（未找到任何 *.ts 契约文件）`);
  return names;
}

const quick = process.argv.includes('--quick'); // --quick：日常快验（编辑器已做类型检查，跳过全量 typecheck/浏览器）
const contractsOnly = process.argv.includes('--contracts-only'); // --contracts-only：只跑契约（纯 node，无浏览器）——CI 用
const isFull = process.argv.includes('--full'); // --full：深层档（delta 模糊测试 3000 步 + 浏览器审计全开）
// 位置参数 = 只跑指定契约（如 `node test/verify.mjs --contracts-only batch6c trading`），
// 取代了旧的 tools/fastcheck.mjs（那份是无界 spawn，有 Windows 页面文件耗尽问题）。
const onlyContracts = process.argv.slice(2).filter(a => !a.startsWith('--'));
const t0All = Date.now();

/* —— 1. 并行组 A：typecheck + 契约 + node 步骤（全部无浏览器）—— */
{
  const quickJobs = [
    { label: 'typecheck', cmd: process.execPath, args: ['node_modules/typescript/bin/tsc', '--incremental', '--tsBuildInfoFile', 'node_modules/.tmp/tsc-main.tsbuildinfo', '--noEmit'] },
    ...['redstone', 'r41_piston_anim', 'crafting_grid', 'r40_sticky', 'water_chest', 'crops2', 'enchant_combat', 'r39_families'].map(c => ({ label: '契约:' + c, cmd: process.execPath, args: [`test/contracts/${c}.ts`] })),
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
    if (!contractsOnly) {
      for (const c of tscConfigs) {
        const label = 'typecheck' + (c ? ':' + c : '');
        jobs.push({ label, cmd: process.execPath, args: ['node_modules/typescript/bin/tsc', '--incremental', '--tsBuildInfoFile', `node_modules/.tmp/tsc-${c || 'main'}.tsbuildinfo`, ...(c ? ['-p', `tsconfig.${c}.json`] : ['--noEmit'])] });
      }
    }
    // 契约（自打包 node 直跑）——清单扫自 test/contracts/*.ts，新增契约自动纳入
    let contractNames;
    try {
      contractNames = discoverContracts();
    } catch (e) {
      console.error(`[verify] FATAL: ${e.message}`);
      process.exit(1);
    }
    if (onlyContracts.length) {
      const want = new Set(onlyContracts);
      const unknown = [...want].filter(n => !contractNames.includes(n));
      if (unknown.length) {
        console.error(`[verify] FATAL: 未知契约名 ${unknown.join(', ')}`);
        process.exit(1);
      }
      contractNames = contractNames.filter(n => want.has(n));
    }
    for (const c of contractNames) {
      jobs.push({ label: '契约:' + c, cmd: process.execPath, args: [`test/contracts/${c}.ts`] });
    }
    // 契约专属模式：只跑契约（CI 的 static job 用——纯 node、无浏览器、无 GPU 依赖）
    if (contractsOnly) {
      // 到此为止：不排 typecheck / node 侧步骤
    } else {
    // run_all 的 node 侧步骤（照搬 run_all.mjs 顺序；浏览器类不在本组）
    jobs.push({ label: '远景列', cmd: process.execPath, args: ['test/far_columns_test.mjs'] });
    jobs.push({ label: 'gameplay主契约', cmd: process.execPath, args: ['test/run_contracts.mjs'] });
    jobs.push({ label: '物品转移', cmd: process.execPath, args: ['tools/stack_ops_test.mjs'] });
    jobs.push({ label: '存档事务', cmd: process.execPath, args: ['tools/save_transaction_test.mjs'] });
    jobs.push({ label: '存档编解码', cmd: process.execPath, args: ['tools/save_roundtrip_test.mjs'] });
    jobs.push({ label: '生成一致性', cmd: process.execPath, args: ['tools/worldgen_wasm_parity_test.mjs'] });
    jobs.push({ label: '渲染恢复', cmd: process.execPath, args: ['tools/render_recovery_test.mjs'] });
    // delta 差分模糊测试：默认 1000 步（~8s），--full 深层 3000 步（~26s，原有深度）。
    // 两档跑的是同一条确定性编辑序列的前缀（tools/delta_test.mjs 注释内有前缀性证明）。
    jobs.push({ label: 'delta差分', cmd: process.execPath, args: ['tools/delta_test.mjs', ...(isFull ? ['--full'] : [])] });
    jobs.push({ label: '表漂移', cmd: process.execPath, args: ['tools/table_drift_check.mjs'] });
    jobs.push({ label: '缓存编解码', cmd: process.execPath, args: ['tools/cache_codec_test.mjs'] });
    jobs.push({ label: '罗盘', cmd: process.execPath, args: ['test/compass_check.mjs'] });
    jobs.push({ label: '结构奇偶', cmd: process.execPath, args: ['tools/structure_parity_check.mjs', 'node_modules/.tmp/parity_verify.json', '--baseline', 'tools/parity_baseline.json'] });
    }
  }

  /* 有界并发 worker pool（口径照搬 run_all.mjs）：
   * 无界 spawn（约 92 个进程同时 rolldown 打包）会打满 Windows 页面文件：
   *   rolldown-worker 报 "os error 1455 页面文件太小"、V8 OOM，safe-delete 守卫 spawnSync UNKNOWN，
   *   表现为大批契约「假失败」而串行单跑全绿。限到 6 路后既保留并行提速，又不再抢资源。
   * 可用 MCC_TEST_JOBS 覆盖并发度（缺省 6，钳制到 [1, 作业数]）。 */
  const envJobs = Number.parseInt(process.env.MCC_TEST_JOBS || '', 10);
  const concurrency = Math.max(1, Math.min(jobs.length, Number.isFinite(envJobs) && envJobs > 0 ? envJobs : 6));

  console.log(`[verify] 并行组 A：${jobs.length} 项（typecheck/契约/node 步骤${quick ? '，quick 抽样' : ''}${contractsOnly ? '，仅契约模式' : ''}）｜并发度 ${concurrency}`);
  const t0 = Date.now();
  let cursor = 0;
  // 单个作业：捕获 stdout/stderr；失败时按标签落盘日志（并行下分文件写，避免互相覆盖）
  const runJob = (j) => new Promise((resolve) => {
    const t0Job = Date.now();
    const child = spawn(j.cmd, j.args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], shell: false });
    let out = '';
    const cap = (d) => { if (out.length < 65536) out += d.toString(); };
    child.stdout.on('data', cap);
    child.stderr.on('data', cap);
    const settle = (ok, note) => { record(j.label, Date.now() - t0Job, ok, note); resolve(); };
    child.on('exit', (code) => {
      if (code === 0) return settle(true, '');
      try { fs.writeFileSync(path.join(root, 'node_modules/.tmp', `verify-fail-${j.label.replace(/[^\w.-]+/g, '_')}.log`), out); } catch {}
      settle(false, tailLines(out));
    });
    child.on('error', (e) => settle(false, `spawn error: ${e.message}`));
  });
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (cursor < jobs.length) {
      const i = cursor++;
      await runJob(jobs[i]);
    }
  }));
  console.log(`[verify] 组 A 完成（${((Date.now() - t0) / 1000).toFixed(1)}s）`);
}

/* —— 2. 串行浏览器组（GPU 独占；quick / contracts-only 跳过）—— */
if (!quick && !contractsOnly) runOnce('浏览器 autotest（全量测试）', process.execPath, ['test/run_autotest.mjs'], { timeout: 300000 });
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
