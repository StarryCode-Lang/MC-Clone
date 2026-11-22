// 世界生成成本探针（docs/remaining-issues.md 2.2）：实测 genChunkData + stampWorldgenExt
// 的自然世界单区块耗时，并单独统计 stampBiomeDecor 的贡献。
//
// 用法：
//   node tools/gen_cost_probe.mjs                 # 默认 --n=64 --seed=1337
//   node tools/gen_cost_probe.mjs --n=64 --seed=1337,42
//   node tools/gen_cost_probe.mjs --regions=3 --n=64
//
// 口径：
//   * Node 内没有 wasm 内核（src/wasm/registry 未注册），genChunkData 走 JS 落格分支；
//     因此 gen 列是「JS 回退路径」成本，比浏览器 worker 的 wasm 地形更慢。ext/stampBiomeDecor
//     完全一致（纯 JS、确定性），是本探针的主要结论口径。
//   * Chunk 对象按真实创建路径的字段构造（world.ts:92 同形），每个区块独立计时；
//     不含 computeTops/光照/网格化（真实路径由调用方另行预算）。
//   * 每个种子先跑一个预热区（不进统计），随后 3 个采样区各 n 个区块。
//
// 输出：p50/p95/max（ms/区块），以及 stampBiomeDecor 的均值与占 ext 比例。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');

/* —— 参数 —— */
const argv = process.argv.slice(2);
function argNum(name, def) {
  const i = argv.findIndex((a) => a.startsWith(`--${name}=`));
  if (i < 0) return def;
  return Number(argv[i].slice(name.length + 3));
}
function argStr(name, def) {
  const i = argv.findIndex((a) => a.startsWith(`--${name}=`));
  if (i < 0) return def;
  return argv[i].slice(name.length + 3);
}
const N = Math.max(1, argNum('n', 64) | 0);
const SEEDS = argStr('seed', '1337').split(',').map((s) => Number(s.trim())).filter((s) => Number.isFinite(s));
const NREGIONS = Math.max(1, argNum('regions', 3) | 0);
if (!SEEDS.length) { console.error('--seed 需要至少一个数字'); process.exit(1); }

/* 采样区（区块坐标原点）：出生区 / 中距离 / 远距离，覆盖不同群系与结构密度。 */
const REGION_ORIGINS = [[0, 0], [96, -80], [-208, 144], [320, 320], [-480, -256]].slice(0, NREGIONS);

const tmpDir = path.join(root, 'node_modules', '.tmp');
fs.mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：只聚合被测符号 —— */
const entryPath = path.join(tmpDir, `.gen_cost_probe_entry.${process.pid}.ts`);
fs.writeFileSync(entryPath, `
import { genChunkData } from '../../src/worldgen';
import { stampWorldgenExt, extProbeState } from '../../src/extworldgen';
import { SEED, WORLDGEN_VERSION, FANTASY_WORLD } from '../../src/config';
export { genChunkData, stampWorldgenExt, extProbeState, SEED, WORLDGEN_VERSION, FANTASY_WORLD };
`);

const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({
  input: { gen_cost_probe: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});

/* 每个种子一份 bundle：config.ts 在模块求值时读 location 查询串，种子必须在 banner 里注入。 */
function bannerFor(seed) {
  return `
globalThis.location = new URL('http://localhost/?seed=${seed}');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
try { globalThis.navigator = globalThis.navigator || { hardwareConcurrency: 4 }; } catch (e) { /* Node 21+ navigator 只读 */ }
`;
}

function pct(sorted, p) {
  if (!sorted.length) return NaN;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i];
}
const f = (x) => (Number.isFinite(x) ? x.toFixed(3) : 'n/a');
function stats(arr) {
  const s = [...arr].sort((a, b) => a - b);
  return { p50: pct(s, 50), p95: pct(s, 95), max: s[s.length - 1] };
}

const grids = (() => {
  const side = Math.max(1, Math.ceil(Math.sqrt(N)));
  const out = [];
  for (let gz = 0; gz < side && out.length < N; gz++) for (let gx = 0; gx < side && out.length < N; gx++) out.push([gx, gz]);
  return out;
})();

const allGen = [], allExt = [], allTotal = [], allDeco = [];
let versionSeen = 0;

for (const seed of SEEDS) {
  const out = await built.generate({ format: 'esm', banner: bannerFor(seed) });
  const bundlePath = path.join(tmpDir, `.gen_cost_probe.${process.pid}.${seed}.mjs`);
  fs.writeFileSync(bundlePath, out.output[0].code);
  const M = await import(pathToFileURL(bundlePath).href);
  const { genChunkData, stampWorldgenExt, extProbeState, SEED, WORLDGEN_VERSION, FANTASY_WORLD } = M;
  versionSeen = WORLDGEN_VERSION;
  if (FANTASY_WORLD) throw new Error('探针只测自然世界（banner 不应带 world=fantasy）');
  if (SEED !== (seed >>> 0)) throw new Error(`seed 注入失败: 期望 ${seed} 实际 ${SEED}`);

  /* 预热（JIT + 模块内懒缓存），不计入统计：64 区块的冷启动样本会被解释器/编译尖峰
   * 污染 p95（实测同一批区块冷启 p95 10ms+、热身后 2ms 级）。真实浏览器进程持续热跑，
   * 这里取稳态口径，冷启动影响在报告里单列说明。 */
  const WARMUP = Math.max(8, Math.min(64, N));
  for (let i = 0; i < WARMUP; i++) {
    const data = genChunkData(9000 + i, 9000);
    stampWorldgenExt({
      cx: 9000 + i, cz: 9000, data, light: null, mesh: null, wmesh: null, maxY: 0,
      tops: null, topType: null, bots: null, botType: null, lodFar: false, dataFreed: false,
    });
  }

  const seedGen = [], seedExt = [], seedTotal = [], seedDeco = [];
  let decoCalls = 0;
  for (const [ox, oz] of REGION_ORIGINS) {
    const gen = [], ext = [], total = [], deco = [];
    for (const [gx, gz] of grids) {
      const cx = ox + gx, cz = oz + gz;
      const t0 = performance.now();
      const data = genChunkData(cx, cz);
      const t1 = performance.now();
      const chunk = {
        cx, cz, data, light: null, mesh: null, wmesh: null, maxY: 0,
        tops: null, topType: null, bots: null, botType: null, lodFar: false, dataFreed: false,
      };
      const d0 = extProbeState.biomeDecorMs, c0 = extProbeState.biomeDecorChunks;
      stampWorldgenExt(chunk);
      const t2 = performance.now();
      const dMs = extProbeState.biomeDecorMs - d0;
      seedDeco.push(dMs);
      decoCalls += extProbeState.biomeDecorChunks - c0;
      gen.push(t1 - t0); ext.push(t2 - t1); total.push(t2 - t0); deco.push(dMs);
    }
    seedGen.push(...gen); seedExt.push(...ext); seedTotal.push(...total);
    const g = stats(gen), e = stats(ext), t = stats(total), dc = stats(deco);
    console.log(`[seed ${seed}] region (${ox},${oz}) × ${gen.length} chunks: ` +
      `gen p50=${f(g.p50)} p95=${f(g.p95)} max=${f(g.max)} | ` +
      `ext p50=${f(e.p50)} p95=${f(e.p95)} max=${f(e.max)} | ` +
      `decor p50=${f(dc.p50)} p95=${f(dc.p95)} max=${f(dc.max)} | ` +
      `total p50=${f(t.p50)} p95=${f(t.p95)} max=${f(t.max)} ms/chunk`);
  }
  const g = stats(seedGen), e = stats(seedExt), t = stats(seedTotal), d = stats(seedDeco);
  const nChunks = seedGen.length;
  const extSum = seedExt.reduce((a, b) => a + b, 0);
  const decoSum = seedDeco.reduce((a, b) => a + b, 0);
  console.log(`[seed ${seed}] ALL ${nChunks} chunks: ` +
    `gen p50=${f(g.p50)} p95=${f(g.p95)} max=${f(g.max)} | ` +
    `ext p50=${f(e.p50)} p95=${f(e.p95)} max=${f(e.max)} | ` +
    `total p50=${f(t.p50)} p95=${f(t.p95)} max=${f(t.max)} ms/chunk`);
  console.log(`[seed ${seed}] stampBiomeDecor: p50=${f(d.p50)} p95=${f(d.p95)} max=${f(d.max)} ms/chunk ` +
    `(${f((decoSum / Math.max(1e-9, extSum)) * 100)}% of ext total, calls ${decoCalls}/${nChunks})`);
  allGen.push(...seedGen); allExt.push(...seedExt); allTotal.push(...seedTotal);
  allDeco.push(...seedDeco);
  try { fs.rmSync(bundlePath, { force: true }); } catch { /* Windows 上刚 import 的 mjs 偶发 EPERM */ }
}

const G = stats(allGen), E = stats(allExt), T = stats(allTotal), D = stats(allDeco);
console.log('');
console.log(`WORLDGEN_VERSION=${versionSeen}  world=natural  chunks=${allTotal.length}  (${SEEDS.length} seed × ${REGION_ORIGINS.length} region × ${N})`);
console.log(`ALL gen   p50=${f(G.p50)} p95=${f(G.p95)} max=${f(G.max)} ms/chunk`);
console.log(`ALL ext   p50=${f(E.p50)} p95=${f(E.p95)} max=${f(E.max)} ms/chunk`);
console.log(`ALL total p50=${f(T.p50)} p95=${f(T.p95)} max=${f(T.max)} ms/chunk`);
console.log(`ALL stampBiomeDecor p50=${f(D.p50)} p95=${f(D.p95)} max=${f(D.max)} ms/chunk`);
console.log(D.p95 > 1.0 ? `stampBiomeDecor p95 ${f(D.p95)}ms > 1.0ms（低于 4ms 条目预算，但占比偏高，需优化）` : `stampBiomeDecor p95 ${f(D.p95)}ms ≤ 1.0ms（远低于 4ms 条目预算）`);

try { fs.rmSync(entryPath, { force: true }); } catch { /* 同上 */ }
await built.close();
