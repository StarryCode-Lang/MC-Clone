// 分片数标定：同一套 104 条用例，用 N 个 Chrome 分片跑，量整轮墙钟与并集完整性。
//
//   node tools/perf/autotest_shard_bench.mjs --shards=1,2,4 --repeat=2
//
// 为什么要这个工具：
//   AUTOTEST_SHARDS 的默认值不能只按「单分片页内耗时」推断。本机是 4C8T，
//   N 个 Chrome 同时跑时的墙钟取决于核数、内存带宽和后台负载，必须先实测再定。
//   每轮都校验「各分片用例并集 = ALL_TESTS」，分片数变化不会掩盖漏跑。
//
// 计时口径：只算分片进程的 spawn→exit 墙钟（不含 dist 构建与静态服务启动），
//   另外单列 buildMs / serveMs，便于和 verify 的分解表对齐。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_TESTS } from '../../test/autotest_manifest.mjs';
import { ensureDistBuilt, claimPort, releasePort, startSharedStaticServer, killTree } from '../../test/browser/_browser_harness.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const argOf = (n, d) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const shardCounts = (argOf('--shards', '1,2,4')).split(',').map((x) => Number.parseInt(x, 10)).filter((x) => x >= 1 && x <= 4);
const repeat = Math.max(1, Number.parseInt(argOf('--repeat', '2'), 10) || 2);
const outFile = argOf('--out', path.join(root, 'test', 'artifacts', 'perf', 'autotest-shards.json'));

function spawnShard(port, shard, shards) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(process.execPath, ['test/run_autotest.mjs', '--shard', String(shard), '--shards', String(shards),
      '--url', `http://localhost:${port}`, '--no-serve'], {
      cwd: root, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
      env: { ...process.env, AUTOTEST_NO_VT: process.env.AUTOTEST_NO_VT ?? '1', AUTOTEST_CHROME_FLAGS: process.env.AUTOTEST_CHROME_FLAGS ?? '--no-sandbox' },
    });
    let out = '';
    const cap = (d) => { out += d.toString(); if (out.length > 262144) out = out.slice(-262144); };
    child.stdout.on('data', cap);
    child.stderr.on('data', cap);
    child.on('exit', (code) => {
      const seen = (/^TESTS_SEEN:(.*)$/m.exec(out)?.[1] || '').split(',').filter(Boolean);
      const pageRun = Number(/pageRun=(\d+)ms/.exec(out)?.[1] || 0);
      const cases = Number(/TIMING: total=\d+ms cases=(\d+)/.exec(out)?.[1] || 0);
      resolve({ shard, code, wallMs: Date.now() - t0, pageRunMs: pageRun, cases, seen });
    });
  });
}

const tBuild = Date.now();
const built = ensureDistBuilt(root);
const buildMs = Date.now() - tBuild;
if (!built) { console.error('dist 构建失败'); process.exit(1); }

const runs = [];
for (const shards of shardCounts) {
  for (let r = 1; r <= repeat; r++) {
    const claims = [];
    let server = null;
    const tServe = Date.now();
    try {
      for (let i = 0; i < shards; i++) claims.push(await claimPort(8765 + i, root));
      server = await startSharedStaticServer({ root, ports: claims.map((c) => c.port) });
    } catch (e) {
      if (server) killTree(server.child);
      for (const c of claims) releasePort(c);
      console.error(`serve 失败 shards=${shards}: ${e.message}`);
      continue;
    }
    const serveMs = Date.now() - tServe;
    const t0 = Date.now();
    const parts = await Promise.all(claims.map((c, i) => spawnShard(c.port, i, shards)));
    const wallMs = Date.now() - t0;
    if (server) killTree(server.child);
    for (const c of claims) releasePort(c);

    const union = new Set(parts.flatMap((p) => p.seen));
    const missing = ALL_TESTS.filter((n) => !union.has(n));
    const failed = parts.filter((p) => p.code !== 0);
    const row = {
      shards, round: r, wallMs, serveMs, maxPageRunMs: Math.max(...parts.map((p) => p.pageRunMs)),
      sumCaseMs: parts.reduce((s, p) => s + p.cases, 0), union: union.size, missing: missing.length,
      failedShards: failed.length, perShard: parts.map(({ shard, code, wallMs: w, pageRunMs, cases }) => ({ shard, code, wallMs: w, pageRunMs, cases })),
      ok: failed.length === 0 && missing.length === 0,
    };
    runs.push(row);
    console.log(`shards=${shards} r${r} wall=${wallMs}ms maxPageRun=${row.maxPageRunMs}ms union=${row.union}/${ALL_TESTS.length} ok=${row.ok}`);
  }
}

// 每组取中位数（单轮时就是该轮值），并核对覆盖：所有轮次都必须 union=ALL。
const byShards = {};
for (const row of runs) (byShards[row.shards] ||= []).push(row);
const summary = Object.entries(byShards).map(([shards, list]) => {
  const walls = list.map((x) => x.wallMs).sort((a, b) => a - b);
  const mid = walls.length % 2 ? walls[(walls.length - 1) / 2] : Math.round((walls[walls.length / 2 - 1] + walls[walls.length / 2]) / 2);
  return { shards: Number(shards), samples: list.length, medianWallMs: mid, allRoundsCovered: list.every((x) => x.missing === 0 && x.failedShards === 0), walls };
});
const best = [...summary].sort((a, b) => a.medianWallMs - b.medianWallMs)[0];
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify({ at: new Date().toISOString(), head: process.env.MCC_HEAD || '', buildMs, repeat, runs, summary, bestShards: best?.shards }, null, 2));
console.log(`\nbest shards=${best?.shards} median=${best?.medianWallMs}ms  → ${path.relative(root, outFile)}`);
process.exit(summary.every((s) => s.allRoundsCovered) ? 0 : 1);
