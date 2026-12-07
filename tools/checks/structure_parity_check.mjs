// 结构生成奇偶校验：对 worldgen.ts 的 genChunkData 在多个采样区计算块 ID 指纹。
// 用法：node tools/checks/structure_parity_check.mjs <out.json|baseline.json> [--baseline <file>] [--region <name>]
//   写模式：把指纹写入指定 JSON 文件（重构前先跑一次留底）
//   比对模式：--baseline <file> 与留底逐区比对，任何差异以非零码退出
//   --region：只计算/比对指定区域（verify 用 5 路并行分片；不带则全量，语义不变）
// 指纹 = 对每个采样柱（世界坐标 x%7==0 且 z%7==0）整列 512 层块 ID 的 FNV-1a 32 位哈希 + 采样柱计数
// 实现说明：源码是无扩展名 TS 导入，Node 直连不可行 —— 用项目自带的 rolldown 打包为单文件 ESM 再 import。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { computeParityStamp } from './parity_stamp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '../..');
const argv = process.argv.slice(2);
const baselineIdx = argv.indexOf('--baseline');
const regionIdx = argv.indexOf('--region');
const onlyRegion = regionIdx >= 0 ? argv[regionIdx + 1] : '';
if (regionIdx >= 0 && !onlyRegion) { console.error('--region 需要区域名'); process.exit(1); }
let outFile = 'tools/checks/parity_baseline.json';
if (argv[0] && !argv[0].startsWith('--')) outFile = argv[0];

/* —— 指纹缓存（纯函数记忆化）——
 * 世界生成是指纹输入（src/** + parity_entry_impl.ts + seed）的确定性函数。
 * 指纹未变时复用上次生成结果；**基线比对仍然每次执行**，缓存里存的不是 PASS/FAIL。
 * verify 会通过 PARITY_STAMP 传入一次算好的全局指纹，5 个分片进程不重复扫 src。 */
const STAMP = process.env.PARITY_STAMP || computeParityStamp(root);
const cacheDir = path.join(root, 'node_modules', '.tmp', 'parity-cache');
const scope = onlyRegion || 'all';
const cachePath = path.join(cacheDir, `${STAMP}.${scope}.json`);
function loadCache() {
  try {
    const x = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    return x && x.stamp === STAMP && Array.isArray(x.regions) ? x : null;
  } catch { return null; }
}
function saveCache(data) {
  const payload = { ...data, stamp: STAMP };
  try {
    fs.mkdirSync(cacheDir, { recursive: true });
    const tmp = cachePath + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(payload));
    fs.renameSync(tmp, cachePath);
  } catch { /* 缓存写失败不影响本次结果 */ }
}

// ---- Node 环境 shim（config.ts 顶层访问 location / localStorage），打包 banner 在模块求值前注入 ----
const SEED_Q = process.env.PARITY_SEED || '1337';
const BANNER = `
globalThis.location = new URL('http://localhost/?world=fantasy&seed=${SEED_Q}');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
try { globalThis.navigator = globalThis.navigator || { hardwareConcurrency: 4 }; } catch (e) { /* Node 21+ navigator 只读，已有默认值 */ }
`;
/* bundle 单飞：5 个区域分片共用同一份 bundle —— bundle 内容与区域无关
 * （区域在 import 时按 PARITY_REGION 过滤，见下方 PARITY_REGION 赋值）。
 * 改造前 5 个分片各自 rolldown 打包一次：5 份原生打包在 4 核上互相抢 CPU，
 * 整项「结构奇偶」实测 12.7s。现在先到者打包并原子发布，其余进程等文件出现后直接
 * import —— 只打 1 次包，其余 4 个进程立刻开始算指纹。
 * 打包本身走 test/contracts_bundle_cache.mjs（bundle 内容缓存），跨轮次也能复用。 */
async function ensureBundle() {
  const bundlePath = path.join(cacheDir, `${STAMP}.bundle.mjs`);
  const lockPath = bundlePath + '.lock';
  const deadline = Date.now() + 120000;
  fs.mkdirSync(cacheDir, { recursive: true });
  while (Date.now() < deadline) {
    if (fs.existsSync(bundlePath)) return bundlePath;
    let held = false;
    try { fs.writeFileSync(lockPath, String(process.pid), { flag: 'wx' }); held = true; }
    catch {
      // 持有者崩溃留下的旧锁（>120s）直接回收
      try { if (Date.now() - fs.statSync(lockPath).mtimeMs > 120000) fs.rmSync(lockPath, { force: true }); } catch { /* 忽略 */ }
    }
    if (!held) { await new Promise((res) => setTimeout(res, 100)); continue; }
    try {
      const cacheMod = await import(pathToFileURL(path.join(root, 'test', 'contracts_bundle_cache.mjs')).href);
      const built = await cacheMod.rolldown({
        input: { parity_entry: path.join(here, 'parity_entry_impl.ts') },
        platform: 'node',
        transform: { typescript: { onlyRemoveTypeImports: true } },
      });
      const out = await built.generate({ format: 'esm', banner: BANNER });
      const tmp = bundlePath + '.' + process.pid + '.tmp';
      fs.writeFileSync(tmp, out.output[0].code);
      fs.renameSync(tmp, bundlePath); // 原子发布，等待方只会看到完整文件
      return bundlePath;
    } finally {
      try { fs.rmSync(lockPath, { force: true }); } catch { /* 忽略 */ }
    }
  }
  throw new Error('parity bundle 等待超时（120s）');
}

let results = loadCache();
if (results) {
  console.log(`[parity] cache hit ${scope} (${STAMP.slice(0, 12)})`);
} else {
  const bundlePath = await ensureBundle();
  try {
    // 分片模式：入口模块按 PARITY_REGION 只生成一个区域的指纹（verify 5 路并行）。
    if (onlyRegion) process.env.PARITY_REGION = onlyRegion;
    await import(pathToFileURL(bundlePath).href);
  } finally {
    // 共享 bundle 留在 node_modules/.tmp/parity-cache（gitignore），按 STAMP 失效，不删除。
  }
  results = globalThis.__PARITY_RESULT;
  if (!results) { console.error('parity entry did not produce results'); process.exit(1); }
  saveCache(results);
}
console.log(JSON.stringify(results, null, 2));

if (baselineIdx >= 0) {
  const base = JSON.parse(fs.readFileSync(argv[baselineIdx + 1], 'utf8'));
  let bad = 0;
  if (base.seed !== results.seed) { console.error('SEED mismatch'); process.exit(1); }
  if (base.worldgenVersion !== results.worldgenVersion) {
    console.error(`WORLDGEN_VERSION mismatch baseline(${base.worldgenVersion}) vs now(${results.worldgenVersion})`);
    process.exit(1);
  }
  if (onlyRegion) {
    // 分片：只对指定区域做完整比对；缺失两种方向都算失败。
    const r = results.regions.find(x => x.name === onlyRegion);
    const b = base.regions.find(x => x.name === onlyRegion);
    if (!b) { console.error(`region ${onlyRegion}: missing in baseline`); bad++; }
    else if (!r) { console.error(`region ${onlyRegion}: missing from current result`); bad++; }
    else if (b.hash !== r.hash || b.cols !== r.cols) {
      console.error(`region ${onlyRegion}: MISMATCH baseline(${b.cols},${b.hash}) vs now(${r.cols},${r.hash})`);
      bad++;
    } else console.log(`region ${onlyRegion}: PARITY OK (${r.cols} cols, ${r.hash})`);
  } else {
  for (const r of results.regions) {
    const b = base.regions.find(x => x.name === r.name);
    if (!b) { console.error(`region ${r.name}: missing in baseline`); bad++; continue; }
    if (b.hash !== r.hash || b.cols !== r.cols) {
      console.error(`region ${r.name}: MISMATCH baseline(${b.cols},${b.hash}) vs now(${r.cols},${r.hash})`);
      bad++;
    } else console.log(`region ${r.name}: PARITY OK (${r.cols} cols, ${r.hash})`);
  }
  const currentNames = new Set(results.regions.map(r => r.name));
  for (const b of base.regions) {
    if (!currentNames.has(b.name)) { console.error(`region ${b.name}: missing from current result`); bad++; }
  }
  }
  console.log(bad === 0 ? 'ALL REGIONS PARITY OK' : `FAILED: ${bad} region(s) differ`);
  process.exit(bad === 0 ? 0 : 1);
} else {
  fs.writeFileSync(outFile, JSON.stringify(results, null, 2));
  console.log(`baseline written: ${outFile}`);
}
