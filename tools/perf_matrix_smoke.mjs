// ============================================================================
// E 包 2K@90 性能矩阵 —— 第一批：四类世界冒烟验证（不跑 24 格矩阵）
//
// 口径：每类世界 1 格 × 1 轮 × 10s 采样（--ms 10000 --warm-ms 12000），
//   生存/创造轴取 creative，画质档取 1，运动取 idle（只验证管线接通，不压性能）。
//   每格独立子进程（页面重启），串行执行，机器上同一时刻只有一个 Chrome。
//
// 端口：Vite 8796 / Chrome 调试 9466，独立 profile（探针内部生成）；不占 8765。
// 产物：test/artifacts/perf-matrix/smoke/<world>/results.json + 截图；
//       汇总 test/artifacts/perf-matrix/smoke/_summary.json。
//
// 用法：node tools/perf_matrix_smoke.mjs [--world natural,fantasy] [--keep-running]
// ============================================================================
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const pick = name => {
  const eq = argv.find(v => v.startsWith(name + '='));
  if (eq) return eq.slice(name.length + 1);
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : null;
};

const ALL_WORLDS = ['natural', 'fantasy', 'nether', 'end'];
const worlds = (pick('--world') || ALL_WORLDS.join(',')).split(',').filter(Boolean);

const SMOKE_DIR = path.join(root, 'test', 'artifacts', 'perf-matrix', 'smoke');
const PORT = 8796;
const DEBUG_PORT = 9466;

function runProbe(world) {
  const outDir = path.join(SMOKE_DIR, world);
  const args = [
    'tools/perf_visual_quality.mjs',
    '--world', world,
    '--gamemode', 'creative',
    '--qualities', '1',
    '--modes', 'idle',
    '--ms', '10000', '--warm-ms', '12000',
    '--rd', '16', '--fov', '80', '--seed', '1337',
    '--width', '2560', '--height', '1440',
    '--port', String(PORT), '--debug-port', String(DEBUG_PORT),
    '--out', outDir,
  ];
  return new Promise(resolve => {
    const child = spawn(process.execPath, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '', stderr = '';
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    child.on('exit', code => resolve({ code, stdout, stderr }));
    child.on('error', err => resolve({ code: -1, stdout, stderr: String(err) }));
  });
}

async function summarize(world, outDir, run) {
  const file = path.join(outDir, 'results.json');
  let data = null;
  try { data = JSON.parse(await fs.readFile(file, 'utf8')); } catch { data = { readError: 'results.json 缺失或解析失败' }; }
  const env = data?.scenarios?.['1']?.environment ?? null;
  const mode = data?.scenarios?.['1']?.modes?.idle ?? null;
  const win = mode?.window ?? null;
  const jumps = mode?.speed?.teleportJumps ?? null;
  const gaps = mode?.coreMissing?.perCategoryMax ?? null;
  return {
    world,
    probeExitCode: run.code,
    probeStdoutTail: run.stdout.trim().split('\n').slice(-6),
    probeStderrTail: run.stderr.trim().split('\n').slice(-6),
    url: env?.url ?? null,
    backend: env?.backend ?? null,
    renderer: data?.renderer ?? null,
    viewport: env?.viewport ?? null,
    canvas: env?.canvas ?? null,
    drawingBuffer: env?.drawingBuffer ?? null,
    worldFlags: env?.world ?? null,
    envGamemode: env?.gamemode ?? null,
    appliedGamemode: mode?.gamemode ?? null,
    drs: env?.drs ?? null, drsScale: env?.drsScale ?? null,
    engineFrames: win?.engineFrames ?? null,
    presentedFrames: win?.presentedFrames ?? null,
    frameDelta: win?.frameDelta ?? null,
    jumps: jumps?.count ?? null,
    jumpEvents: jumps?.events ?? [],
    coreMissingPerCategoryMax: gaps,
    errors: data?.errors ?? [],
    fatalError: data?.error ?? null,
    fps: mode?.quantiles?.fps ?? null,
    p50Ms: mode?.p50Ms ?? null,
    p95Ms: mode?.quantiles?.p95Ms ?? null,
    p99Ms: mode?.quantiles?.p99Ms ?? null,
  };
}

await fs.mkdir(SMOKE_DIR, { recursive: true });
const summary = { generatedAt: new Date().toISOString(), port: PORT, debugPort: DEBUG_PORT, worlds: {} };
const rebuild = argv.includes('--rebuild');

for (const world of worlds) {
  const outDir = path.join(SMOKE_DIR, world);
  if (rebuild) {
    const s = await summarize(world, outDir, { code: null, stdout: '', stderr: '' });
    summary.worlds[world] = s;
    console.log(`[rebuild] ${world} engine=${s.engineFrames} presented=${s.presentedFrames} jumps=${s.jumps} errors=${s.errors.length}`);
    continue;
  }
  console.log(`[smoke] ${world} 开始（端口 ${PORT} / 调试 ${DEBUG_PORT}）`);
  const run = await runProbe(world);
  const s = await summarize(world, outDir, run);
  summary.worlds[world] = s;
  console.log(`[smoke] ${world} 退出码=${run.code} backend=${s.backend} engine=${s.engineFrames} presented=${s.presentedFrames} jumps=${s.jumps} errors=${s.errors.length}`);
  // 每格落盘一次，避免中途掉线丢已完成格子。
  await fs.writeFile(path.join(SMOKE_DIR, '_summary.json'), JSON.stringify(summary, null, 2));
}

await fs.writeFile(path.join(SMOKE_DIR, '_summary.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
