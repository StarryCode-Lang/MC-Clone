// 契约桩导出面漂移检查（F 域，test/ 工具链）—— 只读诊断报告（advisory，不阻断退出）。
//
// 背景：契约打包时会把浏览器/世界重依赖替换成桩模块（stub:player 等）。当真实 src 模块
// 给 ./player 新增具名导出，而某个契约闭包会拉到真实 survival.ts 时，若对应桩没补这个导出，
// 成组打包阶段 rolldown 报 MISSING_EXPORT；单契约自测不一定触发（只有成组打包才暴露）。
// 本轮第二次被同一机制卡住：src/player.ts 新增 resetPlayerTransient / playerTransientSnapshot，
// r59_deco / r61_deco2 的 stub:player 缺这两个导出。
//
// 本脚本做闭包最佳-effort 静态遍历：从契约入口沿真实 src import 下钻，命中桩键即视为叶子；
// 收集闭包内真实模块从 ./player 实际导入的名字，与桩导出集合做差。
//
// 注意：部分契约用 importer 模式自定义插件（resolveId 按 importer 匹配、二级正则、wasm 桩），
// 静态重建无法 100% 复刻打包重定向，故本报告**仅作面差参考，不作为硬门禁**；
// 真正的硬门禁仍是成组打包时 rolldown 的 MISSING_EXPORT 校验。
//
// 用法：node test/contract_stub_surface_check.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'src');

/** 解析 TS 源码里的具名导出名（export function/const/let/class/interface/type + export { a, b }）。 */
function parseExports(src) {
  const names = new Set();
  const re = /^export\s+(?:async\s+)?(?:function|const|let|class|interface|type)\s+(\w+)/gm;
  let m;
  while ((m = re.exec(src))) names.add(m[1]);
  const reExport = /^export\s*\{([^}]*)\}/gm;
  while ((m = reExport.exec(src))) {
    for (const part of m[1].split(',')) {
      const n = part.trim().split(/\s+as\s+/)[0].trim();
      if (n) names.add(n);
    }
  }
  return names;
}

/** 从 harness 文本里抽取 SHARED_STUBS 各共享桩的源码串（反转义 \r\n / \n / \\）。 */
function parseSharedStubs(harnessText) {
  const map = {};
  const block = harnessText.slice(harnessText.indexOf('SHARED_STUBS'), harnessText.lastIndexOf('};'));
  const re = /^\s*(\w+)\s*:\s*(?:'([^']*)'|`([^`]*)`)/gm;
  let m;
  while ((m = re.exec(block))) {
    const raw = m[2] ?? m[3] ?? '';
    map[m[1]] = raw.replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n').replace(/\\\\/g, '\\');
  }
  return map;
}

/** 解析一段 TS 文本里所有 import/re-export 的具名绑定与模块说明符。 */
function parseImports(text) {
  const out = [];
  const re = /(?:import|export)\s+(?:type\s+)?(?:\{([^}]*)\}|\*\s+as\s+\w+|\w+\s*,?\s*(?:\{[^}]*\})?)?\s*from\s+'([^']+)'/g;
  let m;
  while ((m = re.exec(text))) {
    const clause = m[1] ?? '';
    const names = clause.split(',').map((s) => s.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean);
    out.push({ names, spec: m[2] });
  }
  return out;
}

/** 把 src 内模块说明符规范化为模块名（src/ 目录平铺，去掉 ./ 与 ../../src/ 前缀）。 */
function resolveMod(spec) {
  return spec.replace(/^(\.\/|\.\.\/src\/|\.\.\/)/, '');
}

/** 闭包遍历：返回 { reached: Set, playerImports: Set }，桩键作为叶子不下钻。 */
function walkClosure(entrySource, stubKeys) {
  const reached = new Set();
  const playerImports = new Set();
  const queue = [];
  const seed = parseImports(entrySource);
  for (const imp of seed) {
    const mod = resolveMod(imp.spec);
    if (!stubKeys.has(mod)) queue.push(mod);
  }
  while (queue.length) {
    const mod = queue.shift();
    if (reached.has(mod)) continue;
    const file = path.join(srcDir, mod + '.ts');
    if (!fs.existsSync(file)) continue;
    reached.add(mod);
    const text = fs.readFileSync(file, 'utf8');
    for (const imp of parseImports(text)) {
      const next = resolveMod(imp.spec);
      if (next === 'player') for (const n of imp.names) playerImports.add(n);
      if (stubKeys.has(next)) continue;
      if (!reached.has(next)) queue.push(next);
    }
  }
  return { reached, playerImports };
}

/** 提取单个契约的桩键集合、player 桩源码与入口源码。 */
function extractContract(source) {
  const stubKeys = new Set();
  // 方式一：bundleContract 的 stub.match 正则，取含 | 的分组枚举被换桩模块名。
  const matchLine = /match:\s*\/[^\n]*/.exec(source);
  if (matchLine) {
    for (const g of matchLine[0].matchAll(/\(([^)]*)\)/g)) {
      if (g[1].includes('|')) for (const alt of g[1].split('|')) stubKeys.add(alt.trim());
    }
  }
  // 方式二：自定义插件 resolveId 里的 /^\.\/(a|b|c)$/ 正则。
  const resolveRe = /\/\^\\\.\/\(([^)]*)\)\$/.exec(source);
  if (resolveRe) for (const alt of resolveRe[1].split('|')) stubKeys.add(alt.trim());

  let playerSource = null;
  const ref = /player:\s*SHARED_STUBS\.(\w+)/.exec(source);
  if (ref) playerSource = SHARED[ref[1]] ?? '';
  else {
    const tpl = /player:\s*`([\s\S]*?)`/.exec(source);
    const str = /player:\s*'([^']*)'/.exec(source);
    playerSource = tpl ? tpl[1] : (str ? str[1] : null);
  }

  const entry = /entrySource:\s*`([\s\S]*?)`,/.exec(source);
  return { stubKeys, playerSource, entrySource: entry ? entry[1] : '' };
}

const harnessText = fs.readFileSync(path.join(root, 'test', 'contracts_harness.ts'), 'utf8');
const SHARED = parseSharedStubs(harnessText);
const { ALL_CONTRACTS } = await import('./contracts_manifest.mjs');
const realPlayerExports = parseExports(fs.readFileSync(path.join(srcDir, 'player.ts'), 'utf8'));

const failures = [];

for (const name of ALL_CONTRACTS) {
  const file = path.join(root, 'test', 'contracts', name + '.ts');
  if (!fs.existsSync(file)) { failures.push({ contract: name, missing: ['<契约文件不存在>'] }); continue; }
  const source = fs.readFileSync(file, 'utf8');
  const { stubKeys, playerSource, entrySource } = extractContract(source);
  if (playerSource == null) { console.log(`[stub] ${name}: 无 player 桩（闭包用真实 player）`); continue; }

  const { playerImports } = walkClosure(entrySource, stubKeys);
  const stubExports = parseExports(playerSource);
  const missing = [...playerImports].filter((n) => !stubExports.has(n));
  console.log(`[stub] ${name}: 闭包导入 player=[${[...playerImports].sort().join(', ')}]，桩导出=[${[...stubExports].sort().join(', ')}]`);
  if (missing.length) failures.push({ contract: name, missing });
}

console.log(`\n[surface-check] 真实 player 导出 ${realPlayerExports.size} 项；契约 ${ALL_CONTRACTS.length} 个。`);

if (failures.length) {
  console.warn(`\n[surface-check] 面差提示 ${failures.length} 个契约（advisory，未阻断；硬门禁以成组打包 rolldown 为准）：`);
  for (const f of failures) console.warn(`  - ${f.contract}: stub:player 缺 ${f.missing.join(', ')}`);
} else {
  console.log('[surface-check] PASS：桩 player 导出面覆盖其闭包必需导入。');
}

