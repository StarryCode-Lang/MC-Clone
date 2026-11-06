// 快速检查通道（开发期批次验证）：node tools/fastcheck.mjs [契约名...]
// 目标：把「每批次全绿」从 ~60s 压到 ~15s ——
//   - 主 tsconfig 增量 typecheck（--tsBuildInfoFile 缓存；其余 4 个子配置留给收官 verify）
//   - 契约全部并行（node 直跑，互不依赖；浏览器 autotest 不在本通道，收官时跑）
//   - 传契约名 = 只跑指定契约（如 node tools/fastcheck.mjs batch6c trading）
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const onlyContracts = args.filter(a => !a.startsWith('-'));

const jobs = [];
if (!args.includes('--no-tsc')) {
  jobs.push({ label: 'tsc', cmd: process.execPath, args: ['node_modules/typescript/bin/tsc', '--incremental', '--tsBuildInfoFile', 'node_modules/.tmp/tsc-fast.tsbuildinfo', '--noEmit'] });
}
let names = onlyContracts;
if (names.length === 0) {
  const dir = path.join(root, 'test', 'contracts');
  names = fs.readdirSync(dir).filter(f => f.endsWith('.ts')).map(f => f.slice(0, -3));
}
for (const c of names) {
  jobs.push({ label: '契约:' + c, cmd: process.execPath, args: [path.join('test', 'contracts', c + '.ts')] });
}

let failed = 0, done = 0;
const t0 = Date.now();
for (const j of jobs) {
  const child = spawn(j.cmd, j.args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], shell: false });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { out += d; });
  child.on('exit', code => {
    done++;
    if (code !== 0) { failed++; console.log(`FAIL ${j.label}\n${out.split('\n').slice(-12).join('\n')}`); }
    else console.log(`PASS ${j.label}`);
    if (done === jobs.length) {
      console.log(`\nFASTCHECK ${failed === 0 ? 'PASS' : `FAILED (${failed})`} — ${((Date.now() - t0) / 1000).toFixed(1)}s（${jobs.length} 项）`);
      process.exit(failed === 0 ? 0 : 1);
    }
  });
  child.on('error', () => { done++; failed++; console.log(`FAIL ${j.label} (spawn error)`); });
}
