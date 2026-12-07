// 分层快速验证编排：node test/verify.mjs（npm run verify）
// 目标：把波级验证压到最小墙钟时间，断言一个不减。
//   verify:quick = 主 typecheck（增量）+ 核心契约抽样 8 + 核心工具 4 —— 日常几秒
//   verify       = 主 typecheck（子 tsconfig 的额外严格项已并入主配置）+ 全部契约
//                  （按 test/contracts_manifest.mjs 分 5 组进程内多路复用）+ 全部 node 步骤
//                  （并行）+ 浏览器 autotest（与 node 组并行）
//   verify:full  = verify + 深层 delta（3000 步）+ js/worker 渲染后端 + far/fantasy/viewpoints 审计
//                  + 触屏审计（天级/提交前）
//
// 提速手段（保持每个契约的全部断言与语义）：
//   1. 契约分组合并：79 个契约 → 5 个进程，消除每文件 node 启动 + rolldown 原生模块加载；
//      组内 globalThis 现场由 contracts_group_runner 快照/恢复隔离。
//   2. rolldown 打包内容缓存：src/契约未变时复用上次 bundle（test/contracts_bundle_cache.mjs）；
//      源码/契约/rolldown 版本任一变化即失效，断言照常执行。
//   3. 浏览器 autotest 与 node 组并行（互不依赖）；104 条用例分 2 个 Chrome 页面
//      并行执行（test/autotest_manifest.mjs），父进程校验用例并集 = 全量，不漏跑。
//   4. 结构奇偶按区域 5 路并行分片（tools/checks/structure_parity_check.mjs --region）；
//      世界生成指纹按 src 内容缓存，指纹未变时复用（基线比对仍每次执行）。
//   5. 统一有界并发 + 单项超时 + 首次失败短路（kill 自己 spawn 的进程树）。
//   6. meta 契约 meta_contract_manifest 断言「契约清单完整」；verify 启动时也与目录对账，
//      清单漏登/多登直接 FATAL，杜绝静默漏跑。
//   7. typecheck 去重：data/worldgen/worker/wasm 子配置只多开 noImplicitAny/noImplicitReturns，
//      这两项已并入主 tsconfig，且主配置 include 覆盖全部 src+tools —— 不再重复跑 4 个严格子集。
//   8. 浏览器分片 ABOVE_NORMAL、tsc ABOVE_NORMAL、其余 node 作业默认优先级。
//      曾用 Chrome HIGH + node BELOW_NORMAL，node 被饿 3-5 倍，反而拖长总墙钟。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ALL_CONTRACTS, CONTRACT_GROUPS } from './contracts_manifest.mjs';
import { ALL_TESTS, AUTOTEST_SHARDS } from './autotest_manifest.mjs';
import { computeParityStamp } from '../tools/checks/parity_stamp.mjs';
import { ensureDistBuilt, claimPort, releasePort, startSharedStaticServer, startViteServer, launchChrome, closeOwnedBrowser, killTree } from './browser/_browser_harness.mjs';
import { resolveSpawnableBrowser } from './browser/browser_path.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tmpDir = path.join(root, 'node_modules', '.tmp');
fs.mkdirSync(tmpDir, { recursive: true });

let nodeFailed = 0;
let browserFailed = 0;
const results = [];
const blockedLabels = [];
function record(label, ms, ok, note = '', meta = {}) {
  results.push({ label, ms, ok, note, ...meta });
  const tag = meta.blocked ? 'BLOCKED' : (ok ? 'PASS' : 'FAIL');
  console.log(`${tag} ${label} (${(ms / 1000).toFixed(1)}s)${note ? ' ' + note : ''}`);
  if (meta.blocked) { blockedLabels.push(label); return; }
  if (!ok) {
    if (meta.segment === 'browser') browserFailed++; else nodeFailed++;
  }
}
function tailLines(s, n = 3, w = 200) {
  return s.split('\n').map((x) => x.trim()).filter(Boolean).slice(-n)
    .map((x) => (x.length > w ? x.slice(0, w) + '...' : x)).join(' | ');
}
function safeName(label) { return label.replace(/[^\w.-]+/g, '_'); }

/* 契约清单：manifest 是唯一事实来源；启动时与 test/contracts/*.ts 目录对账。
 * 不一致直接 FATAL —— 宁可停止也不静默少跑/多跑。 */
function discoverContracts() {
  const dir = path.join(root, 'test', 'contracts');
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) {
    throw new Error(`契约目录不可读：${dir}（${e.message}）`);
  }
  const names = entries.filter((d) => d.isFile() && d.name.endsWith('.ts'))
    .map((d) => path.basename(d.name, '.ts')).sort();
  if (!names.length) throw new Error(`契约目录为空：${dir}（未找到任何 *.ts 契约文件）`);
  return names;
}

const quick = process.argv.includes('--quick');
const contractsOnly = process.argv.includes('--contracts-only');
const isFull = process.argv.includes('--full');
const nodeOnly = process.argv.includes('--node-only');
const browserOnly = process.argv.includes('--browser-only');
const showHelp = process.argv.includes('--help') || process.argv.includes('-h');
const onlyContracts = process.argv.slice(2).filter(a => !a.startsWith('--'));

const HELP = [
  '用法: node test/verify.mjs [选项]',
  '',
  '  （无参数）         全量：Node 契约/工具 + 浏览器 autotest 并行',
  '  --quick           抽样快验：typecheck + 8 契约 + 3 工具 + 结构奇偶',
  '  --full            全量 + 深层浏览器审计（渲染/远景/奇观/触屏/布局）',
  '  --contracts-only  仅契约组（纯 Node）',
  '  --node-only       仅 Node 分段：typecheck + 契约 + 结构奇偶 + 纯 Node 工具',
  '  --browser-only    仅浏览器分段：autotest 分片 + 浏览器依赖的存档兼容用例',
  '  --help, -h        显示本帮助',
  '',
  '退出码：0 = 所跑分段全部通过；1 = 所跑分段存在真实失败。',
  '被分段排除的用例记为 BLOCKED，不计入失败；浏览器分段失败不会短路 Node 分段，反之亦然。',
].join('\n');

if (showHelp) { console.log(HELP); process.exit(0); }
const t0All = Date.now();

let diskContracts;
try { diskContracts = discoverContracts(); } catch (e) {
  console.error(`[verify] FATAL: ${e.message}`);
  process.exit(1);
}

if (onlyContracts.length) {
  const unknown = onlyContracts.filter(n => !diskContracts.includes(n));
  if (unknown.length) {
    console.error(`[verify] FATAL: 未知契约名 ${unknown.join(', ')}`);
    process.exit(1);
  }
} else {
  const missing = diskContracts.filter(n => !ALL_CONTRACTS.includes(n));
  const extra = ALL_CONTRACTS.filter(n => !diskContracts.includes(n));
  const dup = ALL_CONTRACTS.length !== new Set(ALL_CONTRACTS).size;
  if (missing.length || extra.length || dup) {
    console.error('[verify] FATAL: 契约清单与目录不一致 —— 更新 test/contracts_manifest.mjs 后重试');
    if (missing.length) console.error('  漏登: ' + missing.join(', '));
    if (extra.length) console.error('  多登/缺失文件: ' + extra.join(', '));
    if (dup) console.error('  清单存在重复项');
    process.exit(1);
  }
}

// 多轮源码改动会产生多套 bundle。只保留最近生成、且总计不超过 128 MiB 的缓存。
function pruneContractCache() {
  const cacheDir = path.join(tmpDir, 'contract-bundle-cache');
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  let budget = 128 * 1024 * 1024;
  try {
    const entries = fs.readdirSync(cacheDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /^[0-9a-f]{40}\.json$/.test(entry.name))
      .flatMap((entry) => {
        const file = path.join(cacheDir, entry.name);
        const stat = fs.statSync(file, { throwIfNoEntry: false });
        return stat ? [{ file, stat }] : [];
      })
      .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);
    for (const { file, stat } of entries) {
      if (stat.mtimeMs >= cutoff && stat.size <= budget) budget -= stat.size;
      else fs.rmSync(file, { force: true });
    }
  } catch { /* 缓存可重建，清理失败不影响验证。 */ }
}
// 清理 7 天未访问的结构奇偶指纹缓存（按 src 内容指纹分文件）。
try {
  const pcDir = path.join(tmpDir, 'parity-cache');
  const now = Date.now();
  for (const name of fs.readdirSync(pcDir)) {
    const p = path.join(pcDir, name);
    try { if (now - fs.statSync(p).mtimeMs > 7 * 24 * 60 * 60 * 1000) fs.rmSync(p, { force: true }); } catch { /* 忽略 */ }
  }
} catch { /* 忽略 */ }
// 清理 1 天前遗留的契约临时目录（node_modules/.tmp-contracts.<pid>）。
// 并发 verify 的目录 mtime 是新的，不会被误删。
try {
  const nm = path.join(root, 'node_modules');
  const now = Date.now();
  for (const name of fs.readdirSync(nm)) {
    if (!/^\.tmp-contracts\.\d+$/.test(name)) continue;
    const p = path.join(nm, name);
    try { if (now - fs.statSync(p).mtimeMs > 24 * 60 * 60 * 1000) fs.rmSync(p, { recursive: true, force: true }); } catch { /* 忽略 */ }
  }
} catch { /* 忽略 */ }

/* ---- 作业定义 ---- */
/* 主 tsconfig 对 src 和 tools 启用 noImplicitAny 与 noImplicitReturns。 */
// 增量 buildinfo 不能两个 verify 进程同时写：启动时复制一份共享缓存到本进程专属
// 文件，tsc 读/写自己的副本；成功后原子回写共享缓存，后续运行仍能命中增量。
// 并发双跑时两个进程各自基于同一份旧缓存重算，互不覆盖。
const sharedTsBuildInfo = path.join(tmpDir, 'tsc-main.tsbuildinfo');
const runTsBuildInfo = path.join(tmpDir, `tsc-main.${process.pid}.tsbuildinfo`);
try { fs.copyFileSync(sharedTsBuildInfo, runTsBuildInfo); } catch { /* 无缓存 → 冷跑 */ }
const tscJobs = [{
  label: 'typecheck',
  cmd: process.execPath,
  args: ['node_modules/typescript/bin/tsc', '--incremental', '--tsBuildInfoFile', runTsBuildInfo, '--noEmit'],
  timeout: 180000,
  promote: [runTsBuildInfo, sharedTsBuildInfo],
  // tsc 只烧 2-5s CPU，但在 6 路并发 + 后台负载下会被拖到 15-20s（大量等待）。
  // 提到 ABOVE_NORMAL 让它尽早完成退出，把核让给浏览器；不再用 HIGH（会反噬其他作业）。
  priority: os.constants.priority.PRIORITY_ABOVE_NORMAL,
}];

const nodeToolJobs = [
  { label: '远景列', args: ['test/checks/far_columns_test.mjs'] },
  { label: 'gameplay主契约', args: ['test/run_contracts.mjs'] },
  { label: '物品转移', args: ['tools/checks/stack_ops_test.mjs'] },
  { label: '存档事务', args: ['tools/checks/save_transaction_test.mjs'] },
  { label: '存档编解码', args: ['tools/checks/save_roundtrip_test.mjs'] },
  { label: '存档分段', args: ['tools/checks/save_segment_test.mjs'] },
  { label: '存档兼容', args: ['tools/checks/save_compat_test.mjs'] },
  { label: '生成一致性', args: ['tools/checks/worldgen_wasm_parity_test.mjs'] },
  { label: '渲染恢复', args: ['tools/checks/render_recovery_test.mjs'] },
  { label: 'delta差分', args: ['tools/checks/delta_test.mjs', ...(isFull ? ['--full'] : [])] },
  { label: '表漂移', args: ['tools/checks/table_drift_check.mjs'] },
  { label: '缓存编解码', args: ['tools/checks/cache_codec_test.mjs'] },
  { label: '罗盘', args: ['test/checks/compass_check.mjs'] },
  { label: 'SW 策略', args: ['test/checks/sw_policy_test.mjs'] },
  { label: 'UX 地图扫点审计', args: ['tools/checks/ux_map_scan_audit.mjs'] },
  { label: 'UX 生命周期静态核查', args: ['tools/checks/ux_lifecycle_audit.mjs'] },
].map((j) => ({ label: j.label, cmd: process.execPath, args: j.args, timeout: 180000 }));

// 浏览器依赖的工具用例：save_compat_test.mjs 在真实浏览器页面里跑 IndexedDB，
// 归入浏览器分段；其余为纯 Node（无浏览器/GPU 依赖）。
const BROWSER_BACKED_LABELS = new Set(['存档兼容']);
const pureNodeToolJobs = nodeToolJobs.filter((j) => !BROWSER_BACKED_LABELS.has(j.label));
const browserBackedToolJobs = nodeToolJobs
  .filter((j) => BROWSER_BACKED_LABELS.has(j.label))
  .map((j) => ({ ...j, browser: true }));

const quickToolJobs = ['表漂移', '物品转移', '生成一致性'].map((label) => {
  const found = nodeToolJobs.find((j) => j.label === label);
  return { ...found };
});
const quickContractNames = ['redstone', 'r41_piston_anim', 'crafting_grid', 'r40_sticky', 'water_chest', 'crops2', 'enchant_combat', 'r39_families'];

/* 结构奇偶：按基线区域 5 路并行分片；整体记 1 项。 */
function makeParityJob() {
  return {
    label: '结构奇偶',
    timeout: 180000,
    async run(ctx) {
      const baselinePath = path.join(root, 'tools', 'checks', 'parity_baseline.json');
      let regions;
      try { regions = JSON.parse(fs.readFileSync(baselinePath, 'utf8')).regions.map((r) => r.name); }
      catch (e) { return { ok: false, note: `baseline 不可读: ${e.message}` }; }
      if (!regions.length) return { ok: false, note: 'baseline 无区域' };
      // 5 个分片共用一次 src 指纹：缓存命中时直接复用上次生成结果（基线比对仍执行）。
      const parityStamp = process.env.PARITY_STAMP || computeParityStamp(root);
      const runs = regions.map((region) => new Promise((resolve) => {
        const child = spawn(process.execPath, [
          'tools/checks/structure_parity_check.mjs', path.join(tmpDir, `parity_verify_${process.pid}_${region}.json`),
          '--baseline', 'tools/checks/parity_baseline.json', '--region', region,
        ], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], shell: false, env: { ...process.env, PARITY_STAMP: parityStamp } });
        ctx.register(child);
        let out = '';
        child.stdout.on('data', (d) => { out += d.toString(); });
        child.stderr.on('data', (d) => { out += d.toString(); });
        const timer = setTimeout(() => { ctx.killTree(child); }, 120000);
        child.on('exit', (code) => {
          clearTimeout(timer);
          ctx.unregister(child);
          resolve({ region, ok: code === 0, out });
        });
        child.on('error', (e) => {
          clearTimeout(timer);
          ctx.unregister(child);
          resolve({ region, ok: false, out: `spawn error: ${e.message}` });
        });
      }));
      const rs = await Promise.all(runs);
      const bad = rs.filter((r) => !r.ok);
      return {
        ok: bad.length === 0,
        note: bad.length ? bad.map((r) => `${r.region}: ${tailLines(r.out, 1, 160)}`).join(' ; ') : `${regions.length} 区域分片`,
      };
    },
  };
}

/* 浏览器 autotest 与 node 组并行；dist 只构建一次，所有分片共用一个静态服务进程。
 * 104 条用例分成 AUTOTEST_SHARDS 个 Chrome 页面并行执行（每页独立世界/端口/临时目录）；
 * 父进程按 autotest_manifest 的 ALL_TESTS 校验并集，确保没有任何用例被漏跑。
 *
 * 静态服务共享化（改造点）：
 *   - 改造前每个分片各自 spawn 一个 tools/local_server.mjs，并且都挑到同一个端口
 *     （pickPort 先探测后监听，两进程之间有竞态），后起的那个拿到 EADDRINUSE 直接崩掉
 *     —— 冷缓存下 npm run verify 会因此整轮失败。
 *   - 现在：父进程先构建一次 dist，再独占登记 N 个端口、起**一个**静态服务进程
 *     （N 个监听端口共用一份 gzip 预压缩缓存），每个分片指向自己的端口。
 *     端口不同 → origin 不同 → IndexedDB/localStorage 仍然互相隔离（不能合并 origin）。 */
function makeBrowserJob() {
  return {
    label: '浏览器 autotest（全量测试）',
    browser: true,
    timeout: 300000,
    async run(_ctx, pool) {
      const shards = AUTOTEST_SHARDS;
      // 分片实测提速（与 node 组并行时）：
      // - AUTOTEST_NO_VT=1：页内等待早已改为 MessageChannel 让出宏任务（不依赖虚拟时钟），
      //   关掉 --virtual-time-budget 后两分片墙钟 9.8s → 9.1s（虚拟时间与真实计时混用会拖慢调度）。
      // - --no-sandbox：无头 Chrome 每次冷启动要拉起数十个子进程，沙箱初始化占可观测份额；
      //   页面是本仓库本地 dist/ 产物（不存在跨源不可信内容），仅测试进程生效。两者合计 9.8s → 8.0s。
      // 环境变量可覆盖（例如排障时 AUTOTEST_NO_VT=0）。
      const browserEnv = {
        AUTOTEST_NO_VT: process.env.AUTOTEST_NO_VT ?? '1',
        AUTOTEST_CHROME_FLAGS: [process.env.AUTOTEST_CHROME_FLAGS, '--no-sandbox'].filter(Boolean).join(' '),
      };
      const claims = [];
      let sharedServer = null;
      try {
        ensureDistBuilt(root);
        for (let i = 0; i < shards; i++) claims.push(await claimPort(8765 + i));
        sharedServer = await startSharedStaticServer({ root, ports: claims.map((c) => c.port) });
      } catch (e) {
        for (const c of claims) releasePort(c);
        if (sharedServer) killTree(sharedServer.child);
        return { ok: false, note: `共享静态服务启动失败: ${e && e.message || e}` };
      }
      const runs = Array.from({ length: shards }, (_, i) => spawnCollected({
        label: `浏览器分片${i + 1}`,
        cmd: process.execPath,
        args: ['test/run_autotest.mjs', '--shard', String(i), '--shards', String(shards),
          '--url', `http://localhost:${claims[i].port}`, '--no-serve'],
        timeout: 300000,
        browser: true,
        env: browserEnv,
      }, pool).then((r) => ({ i, r })));
      const results = await Promise.all(runs);
      const seen = new Set();
      let ok = true;
      const notes = [];
      for (const { i, r } of results) {
        const failed = r.code !== 0 || r.timedOut;
        if (failed) { ok = false; notes.push(`shard${i + 1} exit=${r.code}${r.timedOut ? ' timeout' : ''}`); }
        // 分片身份自证：每个 runner 都会打印自己实际驱动的 shard 编号。
        // 调试端口被复用时分片会读到同一页（并集校验只报「缺用例」，看不出根因），
        // 所以这里直接对编号，编号不对就是编排错，不是用例失败。
        const shardTag = /\[runner\] shard (\d+)\/(\d+)/.exec(r.out);
        if (shards > 1 && (!shardTag || Number(shardTag[1]) !== i || Number(shardTag[2]) !== shards)) {
          ok = false;
          notes.push(`shard${i + 1} 自报 ${shardTag ? `${shardTag[1]}/${shardTag[2]}` : '无 shard 标记'}`);
        }
        // run_autotest 输出协议：TESTS_SEEN:name1,name2,...（页面 TEST: 行被 runner 加了 pass/FAIL 前缀）
        const seenLine = /^TESTS_SEEN:(.*)$/m.exec(r.out);
        if (seenLine) for (const n of seenLine[1].split(',').filter(Boolean)) seen.add(n);
        else { ok = false; notes.push(`shard${i + 1} no TESTS_SEEN`); }
        if (!/TEST:DONE/.test(r.out)) { ok = false; notes.push(`shard${i + 1} no TEST:DONE`); }
        if (failed) {
          try { fs.writeFileSync(path.join(tmpDir, `verify-fail-browser-shard-${i + 1}.${process.pid}.log`), r.out); } catch { /* 忽略 */ }
        }
      }
      const missing = ALL_TESTS.filter((n) => !seen.has(n));
      if (missing.length) {
        ok = false;
        notes.push(`缺少用例 ${missing.length}: ${missing.join(',')}`);
        for (const { i, r } of results) {
          try { fs.writeFileSync(path.join(tmpDir, `verify-fail-browser-shard-${i + 1}.${process.pid}.log`), r.out); } catch { /* 忽略 */ }
        }
      }
      if (sharedServer) killTree(sharedServer.child);
      for (const c of claims) releasePort(c);
      return { ok, note: notes.length ? notes.join(' | ') : `${shards} 分片 / ${seen.size} 用例` };
    },
  };
}

/* 契约组作业：node --import preload group_runner names... */
function contractGroupJob(names, idx) {
  return {
    kind: 'contractGroup',
    label: `契约组${idx + 1}`,
    names,
    timeout: 180000,
    cmd: process.execPath,
    args: [
      '--import', pathToFileURL(path.join(root, 'test', 'contracts_preload.mjs')).href,
      path.join(root, 'test', 'contracts_group_runner.mjs'),
      ...names,
    ],
  };
}

let groups;
if (onlyContracts.length) {
  const want = new Set(onlyContracts);
  groups = CONTRACT_GROUPS.map((g) => g.filter((n) => want.has(n))).filter((g) => g.length);
  if (!groups.length) groups = [[...onlyContracts].sort()];
} else {
  groups = CONTRACT_GROUPS;
}
const contractJobs = groups.map((g, i) => contractGroupJob(g, i));

/* 时序下限契约（组内含 wall-clock 断言）必须独占核：
 *   batchd               100 块 chunk codec 往返 < 3s
 *   r27_r37_families     surveyWorld < 200ms
 * 实测：src 改动后的首次全量（契约包缓存失效、5 组重建并发）这两条在 6 并发下分别
 * 跑出 16.2s / 超 200ms，整组失败并短路掉同组 21 条与后续组 —— 是编排把「慢」判成了
 * 「错」。它们改到主池之后串行跑（此时 Chrome 与其余契约都已退出），
 * 不改任何阈值，绝对秒数仍然可比。 */
const PERF_FLOOR_CONTRACTS = new Set(['batchd', 'r27_r37_families']);
const isPerfFloorGroup = (g) => g.some((n) => PERF_FLOOR_CONTRACTS.has(n));
const lateContractJobs = contractJobs.filter((j) => isPerfFloorGroup(j.names));
const mainContractJobs = contractJobs.filter((j) => !isPerfFloorGroup(j.names));

// 分段归属：browser 标记的作业进浏览器池，其余进 Node 池。
const runNode = !browserOnly;
const runBrowser = !nodeOnly;

let nodePoolJobs = [];
let browserPoolJobs = [];
if (quick) {
  nodePoolJobs = [
    tscJobs[0],
    ...(quickContractNames.length ? [contractGroupJob(quickContractNames, 0)] : []),
    ...quickToolJobs,
    makeParityJob(),
  ];
} else if (contractsOnly) {
  nodePoolJobs = [...contractJobs];
} else if (isFull) {
  // 全量才拆「时序下限组」：只有全量会同时跑 Chrome + 5 组契约，才会把 3s/200ms 的
  // 绝对下限饿穿。纯 Node 档没有浏览器抢核，保持原排布（不额外串行，省 ~5s）。
  nodePoolJobs = [...tscJobs, ...mainContractJobs, makeParityJob(), ...pureNodeToolJobs];
  browserPoolJobs = [makeBrowserJob(), ...browserBackedToolJobs];
} else {
  nodePoolJobs = [...tscJobs, ...contractJobs, makeParityJob(), ...pureNodeToolJobs];
  browserPoolJobs = [makeBrowserJob(), ...browserBackedToolJobs];
}

/* ---- 有界并发 + 分段内失败短路 ---- */
// 默认 6：与 Chrome autotest 并行时实测优于 4（4 组 A/B：6 → 18.0/20.1/21.1s，
// 4 → 22.7/21.1/18.2s）；MCC_TEST_JOBS 可覆盖。
const envJobs = Number.parseInt(process.env.MCC_TEST_JOBS || '', 10);
const concurrency = Math.max(1, Math.min(Math.max(nodePoolJobs.length, browserPoolJobs.length, 1),
  Number.isFinite(envJobs) && envJobs > 0 ? envJobs : 6));

function makePool(segment) {
  return {
    segment,
    aborted: false,
    running: new Set(),
    abort() { this.aborted = true; for (const child of [...this.running]) killTree(child); },
  };
}
const nodePool = makePool('node');
const browserPool = makePool('browser');
const poolOf = (job) => (job.browser ? browserPool : nodePool);
function spawnCollected(job, pool) {
  return new Promise((resolve) => {
    const child = spawn(job.cmd, job.args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], shell: false, env: job.env ? { ...process.env, ...job.env } : undefined });
    pool.running.add(child);
    // 优先级：Chrome 与 node 作业默认保持默认（曾用 Chrome HIGH + node BELOW_NORMAL，
    // 渲染/GPU/raster 线程继承高优先级后把契约/tsc 饿慢 3-5 倍）。仅短作业（tsc）按
    // job.priority 提到 ABOVE_NORMAL，尽早退出让核。
    if (job.priority) { try { os.setPriority(child.pid, job.priority); } catch { /* 忽略 */ } }
    let out = '';
    const cap = (d) => { out += d.toString(); if (out.length > 262144) out = out.slice(-262144); };
    child.stdout.on('data', cap);
    child.stderr.on('data', cap);
    let done = false;
    const settle = (code, timedOut) => {
      if (done) return;
      done = true;
      pool.running.delete(child);
      resolve({ code, out, timedOut: !!timedOut });
    };
    const timer = setTimeout(() => { killTree(child); settle(-1, true); }, job.timeout ?? 180000);
    child.on('exit', (code) => { clearTimeout(timer); settle(code ?? 1, false); });
    child.on('error', (e) => { clearTimeout(timer); settle(-1, false); out += `\nspawn error: ${e.message}`; });
  });
}
async function runSpawnJob(job, pool) {
  const t0 = Date.now();
  const r = await spawnCollected(job, pool);
  const ok = r.code === 0 && !r.timedOut;
  if (job.promote) {
    const [from, to] = job.promote;
    if (ok) {
      try {
        const tmp = to + '.' + process.pid + '.tmp';
        fs.copyFileSync(from, tmp);
        fs.renameSync(tmp, to); // 原子替换共享增量缓存
      } catch { /* 忽略 */ }
    }
    try { fs.rmSync(from, { force: true }); } catch { /* 忽略 */ }
  }
  if (!ok) {
    try { fs.writeFileSync(path.join(tmpDir, `verify-fail-${safeName(job.label)}.log`), r.out); } catch { /* 忽略 */ }
    if (!pool.aborted) pool.abort();
    record(job.label, Date.now() - t0, false, r.timedOut ? 'timeout' : tailLines(r.out), { segment: pool.segment });
  } else {
    record(job.label, Date.now() - t0, true, '', { segment: pool.segment });
  }
  return ok;
}
async function runContractGroup(job, pool) {
  const t0 = Date.now();
  const r = await spawnCollected(job, pool);
  const done = new Map();
  for (const line of r.out.split(/\r?\n/)) {
    const m = /^CONTRACT_DONE (\S+) (\d+) (PASS|FAIL)$/.exec(line.trim());
    if (m) done.set(m[1], { ms: Number(m[2]), ok: m[3] === 'PASS' });
    const o = /^CONTRACT_OUT (\S+) (.*)$/.exec(line);
    if (o) console.log(`  [${o[1]}] ${o[2]}`);
  }
  let allOk = r.code === 0 && !r.timedOut;
  for (const name of job.names) {
    const d = done.get(name);
    if (!d) {
      record(`契约:${name}`, Date.now() - t0, false, pool.aborted ? 'aborted after earlier failure' : tailLines(r.out || 'no output', 2), { segment: pool.segment });
      allOk = false;
    } else {
      record(`契约:${name}`, d.ms, d.ok, d.ok ? '' : tailLines(r.out, 3), { segment: pool.segment });
      if (!d.ok) allOk = false;
    }
  }
  if (!allOk) {
    try { fs.writeFileSync(path.join(tmpDir, `verify-fail-${safeName(job.label)}.log`), r.out); } catch { /* 忽略 */ }
    if (!pool.aborted) pool.abort();
    record(job.label, Date.now() - t0, false, r.timedOut ? 'timeout' : `exit ${r.code}`, { segment: pool.segment });
  } else {
    record(job.label, Date.now() - t0, true, '', { segment: pool.segment });
  }
  return allOk;
}
async function runFunctionJob(job, pool) {
  const t0 = Date.now();
  const local = new Set();
  const ctx = {
    register(child) { local.add(child); pool.running.add(child); },
    unregister(child) { local.delete(child); pool.running.delete(child); },
    killTree,
  };
  let res;
  try { res = await job.run(ctx, pool); } catch (e) { res = { ok: false, note: String(e && e.message || e) }; }
  for (const child of local) { pool.running.delete(child); killTree(child); }
  if (pool.aborted) { record(job.label, Date.now() - t0, false, 'aborted after earlier failure', { segment: pool.segment }); return false; }
  // 分段隔离：本池失败只中止本池排队中的作业，不短路另一分段。
  if (!res.ok) pool.abort();
  record(job.label, Date.now() - t0, res.ok, res.note || '', { segment: pool.segment });
  return res.ok;
}

async function runJob(job, pool) {
  if (pool.aborted) { record(job.label, 0, false, 'aborted after earlier failure', { segment: pool.segment }); return false; }
  if (job.kind === 'contractGroup') return runContractGroup(job, pool);
  if (job.run) return runFunctionJob(job, pool);
  return runSpawnJob(job, pool);
}

async function runPool(pool, list) {
  let cursor = 0;
  let started = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (!pool.aborted && cursor < list.length) {
      const job = list[cursor++];
      started++;
      await runJob(job, pool);
    }
  }));
  // 短路后未启动的作业也记录为 FAIL（明确它没跑），让 N 项固定。
  for (let i = started; i < list.length; i++) {
    const job = list[i];
    if (job.kind === 'contractGroup') {
      for (const name of job.names) record(`契约:${name}`, 0, false, 'aborted after earlier failure', { segment: pool.segment });
      record(job.label, 0, false, 'aborted after earlier failure', { segment: pool.segment });
    } else {
      record(job.label, 0, false, 'aborted after earlier failure', { segment: pool.segment });
    }
  }
}

const nodeList = runNode ? nodePoolJobs : [];
const browserList = runBrowser ? browserPoolJobs : [];
const modeTags = [quick ? 'quick 抽样' : '', contractsOnly ? '仅契约模式' : '', nodeOnly ? '仅 Node' : '', browserOnly ? '仅浏览器' : ''].filter(Boolean).join('｜');
console.log(`[verify] 作业 ${nodeList.length + browserList.length} 项｜并发度 ${concurrency}${modeTags ? '｜' + modeTags : ''}`);
const t0Pool = Date.now();
await Promise.all([runPool(browserPool, browserList), runPool(nodePool, nodeList)]);
console.log(`[verify] 主池完成（${((Date.now() - t0Pool) / 1000).toFixed(1)}s）`);

/* 时序下限契约串行收尾：主池（含 Chrome）全部退出后再跑，机器是安静的，
 * 绝对秒数才有意义。主池已失败短路时 runJob 会一致地记 aborted。 */
if (runNode && isFull && lateContractJobs.length) {
  const tLate = Date.now();
  const abortedBefore = nodePool.aborted;
  // 用独立池：主池若已 abort，不应让这两组「看起来像被同组连坐」——它们的失败要独立可见。
  const latePool = makePool('node');
  latePool.aborted = abortedBefore;
  for (const job of lateContractJobs) await runJob(job, latePool);
  console.log(`[verify] 时序下限契约（串行 ${lateContractJobs.length} 组）完成（${((Date.now() - tLate) / 1000).toFixed(1)}s）`);
}

if (!runNode) record('Node 分段', 0, null, '--browser-only：未运行纯 Node 契约/工具', { blocked: true, segment: 'node' });
if (!runBrowser) record('浏览器分段', 0, null, '--node-only：未运行浏览器 autotest 与存档兼容用例', { blocked: true, segment: 'browser' });

/* —— 深层档：浏览器类串行收尾（GPU 互抢会假失败；quick/contracts-only 跳过）——
 *
 * 编排改造：改造前 7 个审计步骤各自 spawn 一个 vite dev server + 一个 Chrome（7 次
 * 冷启动 + 7 份 vite 模块转换缓存）。现在：**1 个 vite dev server + 1 个 Chrome**，
 * 审计步骤之间**串行**执行标签页（同一 Chrome 实例不并发 —— 多页面共享 GPU/raster
 * 线程会互抢导致假失败，所以只消除冷启动与 server 重复拉起，不并行化）。
 * 每个审计脚本仍是一个独立进程、退出码与产物路径不变，只是浏览器/服务由编排层提供
 * （test/browser/_browser_harness.mjs 的 withBrowser 支持外部 server/Chrome → 在其中开新标签页）。
 */
if (isFull && !quick && !contractsOnly && !nodeOnly) {
  const fullSteps = [
    ['渲染冒烟（wasm+auto 后端，全断言）', ['test/browser/render_audit.mjs', '--backends=wasm,auto']],
    ['渲染冒烟（js+worker 后端）', ['test/browser/render_audit.mjs', '--backends=js,worker']],
    ['远景结构审计', ['test/browser/far_structure_audit.mjs']],
    ['奇观连续体素网格', ['test/browser/continuous_voxels_audit.mjs']],
    ['奇观审计', ['test/browser/fantasy_audit.mjs']],
    ['奇观视角审计', ['test/browser/fantasy_viewpoints_audit.mjs']],
    ['触屏审计', ['test/browser/touch_audit.mjs']],
    ['模式按钮响应式审计', ['test/browser/mode_button_layout_audit.mjs']],
    ['窄屏布局审计', ['test/browser/narrow_layout_audit.mjs']],
  ];
  let auditServer = null;
  let auditBrowser = null;
  let auditEnv = {};
  let portClaim = null;
  let debugClaim = null;
  try {
    portClaim = await claimPort(8767);
    debugClaim = await claimPort(9447);
    auditServer = await startViteServer({ root, port: portClaim.port });
    auditBrowser = await launchChrome({
      chrome: await resolveSpawnableBrowser(),
      profile: path.join(tmpDir, 'audit-suite-' + Date.now()),
      debugPort: debugClaim.port,
    });
    auditEnv = {
      MCC_AUDIT_SERVER_PORT: String(portClaim.port),
    };
    // 默认「1 个 Chrome + 多标签页」；MCC_AUDIT_SEPARATE_CHROME=1 回退为
    // 「保留独立 Chrome，但复用同一个 vite dev server」（共享 Chrome 若出现 GPU 互抢
    // 导致的假失败时使用；两者都只消除冷启动与 server 重复拉起，审计步骤仍串行）。
    if (process.env.MCC_AUDIT_SEPARATE_CHROME !== '1') {
      auditEnv.MCC_AUDIT_DEBUG_PORT = String(debugClaim.port);
    }
  } catch (e) {
    // 启动失败也要把已起的子进程树收掉、释放独占端口，避免残留进程/锁污染下一轮。
    console.log(`FAIL 深层审计编排 (0.0s) ${e && e.message || e}`);
    browserFailed++;
  }
  try {
    for (const [label, args] of fullSteps) {
      if (nodeFailed + browserFailed) break;
      await runSpawnJob({ label, cmd: process.execPath, args, timeout: 300000, env: auditEnv }, browserPool);
    }
  } finally {
    if (auditServer) killTree(auditServer.child);
    releasePort(portClaim);
    await closeOwnedBrowser(auditBrowser);
    releasePort(debugClaim);
  }
}

if (runNode) pruneContractCache();
const totalFailed = nodeFailed + browserFailed;
const total = ((Date.now() - t0All) / 1000).toFixed(1);
console.log(`\nVERIFY ${totalFailed === 0 ? 'PASS' : `FAILED (${totalFailed})`} — ${total}s（${results.length} 项）`);
process.exit(totalFailed === 0 ? 0 : 1);
