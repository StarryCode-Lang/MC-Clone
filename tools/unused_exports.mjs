#!/usr/bin/env node
/* 零引用导出扫描（docs/remaining-issues.md 2.3「零引用导出 95 个」的可复核实现）
 *
 * 用法：
 *   node tools/unused_exports.mjs             # 全部导出，按 file:line 排序（含外部引用数）
 *   node tools/unused_exports.mjs --json      # 机器可读
 *   node tools/unused_exports.mjs --md docs/dead-exports.md   # 生成分组报告
 *   node tools/unused_exports.mjs --quiet     # 只打印统计摘要
 *
 * 口径：
 *   - 声明：src/**\/*.ts 的 `export function|const|let|var|class|type|interface|enum`
 *     以及 `export { a, b as c }` 再导出块（kind = re-export）。
 *   - 引用：在 src + test + tools（.ts/.mjs/.js）全量文本里按「标识符 token」计数。
 *     token 化按 /[^A-Za-z0-9_$]+/ 切分，因此 `import * as ns` 后的 `ns.name` 属性访问
 *     与 `typeof import('./x')['name']`、模板字符串里的名字都会命中（保守口径，宁可少报死代码）。
 *   - 声明处自身不计入：声明所在文件先剔除声明的那些行再 token 化。
 *   - 外部引用 = 其他 src 文件 + test + tools；self 列 = 声明文件内的其他引用（含上方注释）。
 *   - 分类：
 *       used          其他 src 用到
 *       contract-only 仅 test/tools 用到（契约/工具专用）
 *       dynamic-hook  仅被 `globalThis.X = name` 形式的动态钩子引用
 *       self-only     只有声明文件自己用（可降级为内部符号）
 *       dead          零引用（疑似死代码；本轮不删，见 docs/dead-exports.md）
 *
 * 已知局限（写进报告，不静默）：
 *   - 同名导出分属不同模块时无法区分（同一名字互相「洗白」），列出时按名字聚合到各自模块。
 *   - 注释/文档中的提及计为引用 → 可能把真死代码误判为 used。
 *   - index.html 内联脚本、浏览器 autotest 字符串里的动态调用未纳入语料（src/autotest.ts
 *     是具名 import，已覆盖）。
 */
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const asJson = argv.includes('--json');
const quiet = argv.includes('--quiet');
const mdIdx = argv.indexOf('--md');
const mdPath = mdIdx >= 0 ? argv[mdIdx + 1] : null;

const CODE_EXT = new Set(['.ts', '.mjs', '.js']);
const artifactsDir = path.join(root, 'test', 'artifacts');

function walk(dir, out = []) {
  let entries;
  try { entries = readdirSync(dir); } catch { return out; }
  for (const name of entries) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const full = path.join(dir, name);
    if (full === artifactsDir) continue;
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (CODE_EXT.has(path.extname(name))) out.push(full);
  }
  return out;
}

const rel = (p) => path.relative(root, p).replace(/\\/g, '/');
const srcFiles = walk(path.join(root, 'src'));
const testFiles = walk(path.join(root, 'test'));
const toolFiles = walk(path.join(root, 'tools'));

/* ===== 1. 声明提取 ===== */
const DECL_PATTERNS = [
  [/^export\s+(?:declare\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm, 'function'],
  [/^export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/gm, 'const'],
  [/^export\s+(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/gm, 'class'],
  [/^export\s+(?:type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm, 'type'],
];

const declarations = []; // { file, line, name, kind }
for (const file of srcFiles) {
  const text = readFileSync(file, 'utf8');
  const fileRel = rel(file);
  const seen = new Set();
  for (const [re, kind] of DECL_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      const name = m[1];
      const line = text.slice(0, m.index).split('\n').length;
      const key = `${name}:${line}`;
      if (seen.has(key)) continue;
      seen.add(key);
      declarations.push({ file: fileRel, line, name, kind });
    }
  }
  // export { a, b as c }（含 `export type { ... }` / `export { ... } from './x'`）
  const reExport = /^export\s+(?:type\s+)?\{([^}]*)\}/gm;
  let m;
  while ((m = reExport.exec(text))) {
    const line = text.slice(0, m.index).split('\n').length;
    for (const raw of m[1].split(',')) {
      const spec = raw.trim().replace(/^type\s+/, '');
      if (!spec) continue;
      const parts = spec.split(/\s+as\s+/);
      const name = (parts[1] ?? parts[0]).trim();
      if (!/^[A-Za-z_$][\w$]*$/.test(name)) continue;
      declarations.push({ file: fileRel, line, name, kind: 're-export' });
    }
  }
}
declarations.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.name.localeCompare(b.name));

/* ===== 2. 语料 token 化（每文件一次）===== */
/** 逐文件词频表（含声明行）。声明自身的出现次数在统计阶段按「声明记录条数」扣除，
 *  否则「仅在另一条声明行里被引用的类型」（如 `createStationIo(o: StationIoOptions)`）
 *  会被误算成零引用。 */
const counts = new Map(); // fileRel -> Map<word, n>
function indexFile(file) {
  const text = readFileSync(file, 'utf8');
  const map = new Map();
  for (const word of text.split(/[^A-Za-z0-9_$]+/)) {
    if (!word) continue;
    map.set(word, (map.get(word) ?? 0) + 1);
  }
  counts.set(rel(file), map);
}
for (const f of srcFiles) indexFile(f);
for (const f of testFiles) indexFile(f);
for (const f of toolFiles) indexFile(f);

/** 声明记录条数（file + name）：用于从声明文件的词频里扣除声明自身。 */
const declOccurrences = new Map(); // `${file}\u0000${name}` -> n
for (const d of declarations) {
  const key = `${d.file}\u0000${d.name}`;
  declOccurrences.set(key, (declOccurrences.get(key) ?? 0) + 1);
}

const groupOf = (fileRel) => fileRel.startsWith('src/') ? 'src' : fileRel.startsWith('test/') ? 'test' : 'tools';

/* ===== 3. 动态钩子表：globalThis.X = ident ===== */
const hookByExport = new Map(); // ident -> [hookName]
for (const file of srcFiles) {
  const text = readFileSync(file, 'utf8');
  const re = /globalThis(?:\.([A-Za-z_$][\w$]*)|\[\s*['"]([A-Za-z_$][\w$]*)['"]\s*\])\s*=\s*([A-Za-z_$][\w$]*)/g;
  let m;
  while ((m = re.exec(text))) {
    const hook = m[1] ?? m[2];
    const ident = m[3];
    if (!hookByExport.has(ident)) hookByExport.set(ident, []);
    hookByExport.get(ident).push(`globalThis.${hook}`);
  }
}

/* ===== 4. 统计 ===== */
const rows = [];
for (const d of declarations) {
  const selfRaw = counts.get(d.file)?.get(d.name) ?? 0;
  const self = Math.max(0, selfRaw - (declOccurrences.get(`${d.file}\u0000${d.name}`) ?? 1));
  let srcOther = 0, testRefs = 0, toolsRefs = 0;
  for (const [fileRel, map] of counts) {
    const n = map.get(d.name) ?? 0;
    if (n === 0) continue;
    const g = groupOf(fileRel);
    if (g === 'src') { if (fileRel !== d.file) srcOther += n; }
    else if (g === 'test') testRefs += n;
    else toolsRefs += n;
  }
  const external = srcOther + testRefs + toolsRefs;
  const hooks = hookByExport.get(d.name) ?? [];
  let category;
  if (external > 0) category = (srcOther === 0 && (testRefs > 0 || toolsRefs > 0)) ? 'contract-only' : 'used';
  else if (hooks.length > 0) category = 'dynamic-hook';
  else if (self > 0) category = 'self-only';
  else category = 'dead';
  rows.push({ file: d.file, line: d.line, name: d.name, kind: d.kind, self, srcOther, testRefs, toolsRefs, external, category, hooks });
}

/* ===== 5. 输出 ===== */
const CATEGORY_LABEL = {
  used: '其他 src 使用',
  'contract-only': '仅契约/工具使用',
  'dynamic-hook': '动态钩子（globalThis）',
  'self-only': '仅声明文件自用',
  dead: '零引用（疑似死代码）',
};
const byCategory = {};
for (const r of rows) (byCategory[r.category] ??= []).push(r);

if (asJson) {
  process.stdout.write(JSON.stringify({
    totalExports: rows.length,
    files: new Set(rows.map(r => r.file)).size,
    summary: Object.fromEntries(Object.keys(CATEGORY_LABEL).map(k => [k, (byCategory[k] ?? []).length])),
    rows,
  }, null, 2) + '\n');
} else {
  if (!quiet) {
    for (const r of rows) {
      const refs = `ext=${String(r.external).padStart(3)} (src=${r.srcOther} test=${r.testRefs} tools=${r.toolsRefs} self=${r.self})`;
      process.stdout.write(`${r.file}:${r.line}  ${r.name.padEnd(34)} ${refs}  [${r.category}]\n`);
    }
  }
  const summary = Object.keys(CATEGORY_LABEL).map(k => `${CATEGORY_LABEL[k]}=${(byCategory[k] ?? []).length}`).join('  ');
  process.stdout.write(`\n导出总数 ${rows.length}（${new Set(rows.map(r => r.file)).size} 个文件）  ${summary}\n`);
}

if (mdPath) {
  const out = [];
  const zeroExternal = rows.filter(r => r.external === 0);
  out.push('# 零引用导出清单（自动生成）', '');
  out.push('> 生成命令：`node tools/unused_exports.mjs --md docs/dead-exports.md`。');
  out.push('> 口径与局限见文件末尾「扫描口径」，或 `node tools/unused_exports.mjs --json`。', '');
  out.push('## 一、总数', '');
  out.push(`- 扫描范围：src / test / tools 全部 .ts/.mjs/.js；声明来源：\`src/**/*.ts\`。`);
  out.push(`- 导出总数：**${rows.length}**（${new Set(rows.map(r => r.file)).size} 个文件）。`);
  out.push(`- 外部引用为 0 的导出：**${zeroExternal.length}**（动态钩子 ${(byCategory['dynamic-hook'] ?? []).length} + 仅自用 ${(byCategory['self-only'] ?? []).length} + 待核查 ${(byCategory.dead ?? []).length}）。`);
  out.push(`- 另有 **${(byCategory['contract-only'] ?? []).length}** 个导出只有 test/tools 引用（src 内无引用，external > 0）。`);
  out.push(`- 清单 2.3 记「零引用导出 95 个」，其扫描口径未留记录，本工具无法复现该数字（本口径得 ${zeroExternal.length}）；`);
  out.push(`  分类明细见下，如需对账请以本文件为准并说明口径差异。`, '');
  out.push('| 分类 | 数量 | 含义 |', '|---|---:|---|');
  for (const k of Object.keys(CATEGORY_LABEL)) out.push(`| ${CATEGORY_LABEL[k]} | ${(byCategory[k] ?? []).length} | \`${k}\` |`);
  out.push('');
  const groups = [
    ['dead', '二、疑似未使用导出（外部 0 + 自身文件 0）', '删除前核查动态调用、脚本入口和模块初始化副作用。'],
    ['self-only', '三、仅声明文件自用（外部 0，自身文件有引用）', '不是死代码，但可降级为非导出符号（`export` 可去掉），降低公开面。'],
    ['dynamic-hook', '四、动态钩子（外部 0，但被 `globalThis.X = name` 赋值）', '保留：由字符串钩子/存档往返等动态路径使用，静态扫描不可见调用点。'],
    ['contract-only', '五、仅契约 / 工具使用（其他 src 无引用）', '保留：`test/contracts/*` 与 `tools/*` 依赖；删前需同步契约。'],
  ];
  for (const [cat, title, note] of groups) {
    const list = byCategory[cat] ?? [];
    out.push(`## ${title}`, '');
    out.push(`共 ${list.length} 项。${note}`, '');
    if (list.length === 0) { out.push('（无）', ''); continue; }
    const files = [...new Set(list.map(r => r.file))];
    for (const file of files) {
      out.push(`### \`${file}\``, '');
      out.push('| file:line | 名称 | 类型 | 外部引用 | self | 备注 |', '|---|---|---|---:|---:|---|');
      for (const r of list.filter(x => x.file === file)) {
        const remark = r.hooks.length ? r.hooks.join(', ') : (cat === 'dead' ? '无任何引用' : '');
        out.push(`| \`${r.file}:${r.line}\` | \`${r.name}\` | ${r.kind} | ${r.external} | ${r.self} | ${remark} |`);
      }
      out.push('');
    }
  }
  out.push('## 六、扫描口径与已知局限', '');
  out.push('1. 引用计数按标识符 token 统计（`/[^A-Za-z0-9_$]+/` 切分），因此 `import * as ns` 后的 `ns.name`、');
  out.push('   `typeof import(\'./x\')[\'name\']`、模板字符串里的名字都能命中；反过来，**注释与文档里的提及也计入**，');
  out.push('   所以 token 命中或缺失都需要结合实际调用路径核查。');
  out.push('2. 声明自身不计入引用：按 `(file, name)` 统计声明记录条数，从该文件词频里等量扣除');
  out.push('   （不是整行剔除——否则「只在另一条声明行里被引用的类型」，如 `createStationIo(o: StationIoOptions)`，会被误判零引用）。');
  out.push('3. 同名导出分属多个模块时无法区分（同一名字互相「洗白」），故 dead 清单里若出现与热点同名的条目，');
  out.push('   需要按 file:line 人工复核。');
  out.push('4. `export { a, b as c }` 这类再导出按 exported 名（c）计入，kind = `re-export`。');
  out.push('5. 未纳入语料：`index.html` 内联脚本、`docs/*` 中的示例代码。');
  out.push('');
  mkdirSync(path.dirname(path.join(root, mdPath)), { recursive: true });
  writeFileSync(path.join(root, mdPath), out.join('\n'), 'utf8');
  process.stdout.write(`\n报告已写入 ${mdPath}\n`);
}
