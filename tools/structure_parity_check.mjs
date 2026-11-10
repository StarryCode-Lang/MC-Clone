// 结构生成奇偶校验：对 worldgen.ts 的 genChunkData 在多个采样区计算块 ID 指纹。
// 用法：node tools/structure_parity_check.mjs <out.json|baseline.json> [--baseline <file>]
//   写模式：把指纹写入指定 JSON 文件（重构前先跑一次留底）
//   比对模式：--baseline <file> 与留底逐区比对，任何差异以非零码退出
// 指纹 = 对每个采样柱（世界坐标 x%7==0 且 z%7==0）整列 512 层块 ID 的 FNV-1a 32 位哈希 + 采样柱计数
// 实现说明：源码是无扩展名 TS 导入，Node 直连不可行 —— 用项目自带的 rolldown 打包为单文件 ESM 再 import。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const baselineIdx = argv.indexOf('--baseline');
let outFile = 'tools/parity_baseline.json';
if (argv[0] && !argv[0].startsWith('--')) outFile = argv[0];

// ---- Node 环境 shim（config.ts 顶层访问 location / localStorage），打包 banner 在模块求值前注入 ----
const SEED_Q = process.env.PARITY_SEED || '1337';
const BANNER = `
globalThis.location = new URL('http://localhost/?world=fantasy&seed=${SEED_Q}');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
try { globalThis.navigator = globalThis.navigator || { hardwareConcurrency: 4 }; } catch (e) { /* Node 21+ navigator 只读，已有默认值 */ }
`;
const rolldownPath = path.join(here, '..', 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({
  input: { parity_entry: path.join(here, 'parity_entry_impl.ts') },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const out = await built.generate({ format: 'esm', banner: BANNER });
// Use a process-specific bundle so two audits can run concurrently without
// deleting each other's temporary module. Keep cleanup in finally so a failed
// import does not leave a misleading stale bundle in the tools directory.
const bundlePath = path.join(here, `.parity_bundle.${process.pid}.mjs`);
fs.writeFileSync(bundlePath, out.output[0].code);
try {
  await import(pathToFileURL(bundlePath).href);
} finally {
  try { fs.rmSync(bundlePath, { force: true }); } catch { /* 回收站 shim 批量阈值 fail-closed，不影响结论 */ }
}
const results = globalThis.__PARITY_RESULT;
if (!results) { console.error('parity entry did not produce results'); process.exit(1); }
console.log(JSON.stringify(results, null, 2));

if (baselineIdx >= 0) {
  const base = JSON.parse(fs.readFileSync(argv[baselineIdx + 1], 'utf8'));
  let bad = 0;
  if (base.seed !== results.seed) { console.error('SEED mismatch'); process.exit(1); }
  if (base.worldgenVersion !== results.worldgenVersion) {
    console.error(`WORLDGEN_VERSION mismatch baseline(${base.worldgenVersion}) vs now(${results.worldgenVersion})`);
    process.exit(1);
  }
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
  console.log(bad === 0 ? 'ALL REGIONS PARITY OK' : `FAILED: ${bad} region(s) differ`);
  process.exit(bad === 0 ? 0 : 1);
} else {
  fs.writeFileSync(outFile, JSON.stringify(results, null, 2));
  console.log(`baseline written: ${outFile}`);
}
