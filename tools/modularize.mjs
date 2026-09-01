// 模块化 codemod：js/*.js + main.js → src/*.ts
// - 自动生成 import/export（依赖顺序 = index.html 经典脚本顺序）
// - 跨模块可变 let → owner 模块生成 _setXxx setter，写入点改写为 setter 调用
// - 用法: node tools/modularize.mjs [--dry]
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DRY = process.argv.includes('--dry');
import { stripWithMap } from './strilib.mjs';
export const ORDER = ['js/config.js','js/blocks.js','js/noise.js','js/atlas.js','js/worldgen.js','js/world.js','js/lighting.js','js/mesher.js','js/render.js','js/targeting.js','js/fx.js','js/weather.js','js/player.js','js/inventory.js','js/creative.js','js/menus.js','js/map.js','js/entities.js','js/input.js','js/interaction.js','js/audio.js','js/survival.js','main.js'];

const setName = n => '_set' + n[0].toUpperCase() + n.slice(1);

// 顶层声明：返回 [{name, kind, lineIdx}]
function topDecls(stripped) {
  const decls = [];
  let depth = 0;
  const lines = stripped.split('\n');
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li].trim();
    if (depth === 0) {
      const kw = line.match(/^(const|let|var)\s+/);
      if (kw) {
        const rest = line.slice(kw[0].length);
        // 简单多声明符：逗号分隔的 name(=expr)?
        let ok = /^[A-Za-z_$][\w$]*\s*(?:=[^,;]*)?(?:,\s*[A-Za-z_$][\w$]*\s*(?:=[^,;]*)?)*[;,]?\s*$/.test(rest);
        if (ok) {
          for (const m of rest.matchAll(/([A-Za-z_$][\w$]*)\s*(?:=[^,;]*)?[,;]?/g)) decls.push({ name: m[1], kind: kw[1], lineIdx: li });
        } else {
          const first = rest.match(/([A-Za-z_$][\w$]*)/);
          if (first) decls.push({ name: first[1], kind: kw[1], lineIdx: li, complex: true });
        }
      } else {
        const f = line.match(/^(async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/);
        if (f) decls.push({ name: f[2], kind: 'function', lineIdx: li });
        else {
          const cl = line.match(/^class\s+([A-Za-z_$][\w$]*)/);
          if (cl) decls.push({ name: cl[1], kind: 'class', lineIdx: li });
        }
      }
    }
    for (const ch of lines[li]) { if (ch === '{') depth++; else if (ch === '}') depth--; }
  }
  return decls;
}

// 校验后的引用扫描（同 analyze.mjs）
function scanRefs(text, name) {
  const refs = [];
  const re = new RegExp('(?<![.\\w$\'`"])' + name + '(?![\\w$])', 'g');
  let mm;
  while ((mm = re.exec(text))) {
    let j = mm.index + mm[0].length;
    while (j < text.length && /\s/.test(text[j])) j++;
    let k = mm.index - 1;
    while (k >= 0 && /\s/.test(text[k])) k--;
    const prevCh = k >= 0 ? text[k] : '';
    if (text[j] === ':' && (prevCh === '{' || prevCh === ',')) continue;
    if (prevCh === '.') continue;
    const s = text.slice(j, j + 4);
    let isWrite = false;
    if (/^=(?!=)/.test(s)) isWrite = true;
    else if (/^[+\-*/%&|^]=/.test(s)) isWrite = true;
    else if (/^\+\+/.test(s) || /^--/.test(s)) isWrite = true;
    else if (/^(<<=|>>>?=|&&=|\|\|=|\?\?=)/.test(s)) isWrite = true;
    refs.push({ idx: mm.index, end: mm.index + mm[0].length, after: j, isWrite });
  }
  return refs;
}

// 提取赋值 RHS 终点（深度归零的 ; 或 , 或行尾）
function rhsEnd(text, from) {
  let depth = 0, i = from;
  while (i < text.length) {
    const c = text[i];
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) { if (depth === 0) return i; depth--; }
    else if ((c === ';' || c === ',') && depth === 0) return i;
    i++;
  }
  return i;
}

// ============ 主流程（仅 CLI 直接运行时执行） ============
export function runModularize() {
const files = ORDER.map(f => {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const { text, map } = stripWithMap(src);
  return { f, src, st: text, map, decls: topDecls(text) };
});

const owner = new Map();
for (const d of files) for (const dec of d.decls) owner.set(dec.name, d.f);

// 遮蔽检测
const shadows = new Map();
for (const d of files) {
  const sh = new Set();
  for (const name of owner.keys()) {
    if (owner.get(name) === d.f) continue;
    if (new RegExp('(?:const|let|var|function|class)\\s+' + name + '(?![\\w$])').test(d.st)) sh.add(name);
  }
  shadows.set(d.f, sh);
}

// 每文件：外部引用 / 外部写入
const info = new Map();
for (const d of files) {
  const imports = new Map(); const extWrites = new Set();
  for (const [name, prov] of owner) {
    if (prov === d.f || shadows.get(d.f).has(name)) continue;
    const refs = scanRefs(d.st, name);
    if (!refs.length) continue;
    imports.set(name, prov);
    if (refs.some(r => r.isWrite)) extWrites.add(name);
  }
  info.set(d.f, { imports, extWrites });
}
// 全局跨模块可写集合
const MUT = new Set();
for (const [, v] of info) for (const n of v.extWrites) MUT.add(n);

// THREE 引用检测
const needsThree = files.filter(d => /\bTHREE\b/.test(d.st)).map(d => d.f);

// 递归构造写入改写（处理链式赋值 a = b = c → _setA(_setB(c))）
// start 必须指向标识符起点；writes 为本文件跨模块可写集合
function buildWrite(st, writes, start) {
  const m = st.slice(start).match(/^([A-Za-z_$][\w$]*)/);
  const name = m[1];
  let j = start + m[0].length;
  while (/\s/.test(st[j])) j++;
  const s4 = st.slice(j, j + 4);
  if (/^\+\+/.test(s4)) return { lo: start, hi: j + 2, repl: `${setName(name)}(${name} + 1)`, name };
  if (/^--/.test(s4)) return { lo: start, hi: j + 2, repl: `${setName(name)}(${name} - 1)`, name };
  const end = rhsEnd(st, j + 1);
  const rhs = st.slice(j + 1, end).trim();
  const opm = s4.match(/^([+\-*/%&|^]|<<|>>>?|&&|\|\||\?\?)=/);
  if (opm) {
    const eq = j + opm[1].length;
    const rhs2 = st.slice(eq + 1, end).trim();
    return { lo: start, hi: end, repl: `${setName(name)}(${name} ${opm[1]} ${rhs2})`, name };
  }
  // 链式：RHS 以另一个可写名开头
  let k = j + 1; while (/\s/.test(st[k])) k++;
  const cm = st.slice(k).match(/^([A-Za-z_$][\w$]*)/);
  if (cm && writes.has(cm[1])) {
    let k2 = k + cm[0].length; while (/\s/.test(st[k2])) k2++;
    if (st[k2] === '=' && st[k2 + 1] !== '=') {
      const inner = buildWrite(st, writes, k);
      return { lo: start, hi: inner.hi, repl: `${setName(name)}(${inner.repl})`, name };
    }
  }
  return { lo: start, hi: end, repl: `${setName(name)}(${rhs})`, name };
}

const log = [];
const outDir = path.join(ROOT, 'src');
if (!DRY) fs.mkdirSync(outDir, { recursive: true });

for (const d of files) {
  const { imports, extWrites } = info.get(d.f);
  // ---- 1. setter 改写（链式赋值递归合并 + 剔除被包含编辑，从后往前应用）----
  const edits = [];
  for (const name of extWrites) {
    for (const ref of scanRefs(d.st, name)) {
      if (!ref.isWrite) continue;
      edits.push(buildWrite(d.st, extWrites, ref.idx));
    }
  }
  edits.sort((a, b) => a.lo - b.lo);
  const keptEdits = [];
  for (const e of edits) {
    if (!keptEdits.some(k => e.lo >= k.lo && e.hi <= k.hi)) keptEdits.push(e);
  }
  // ---- 2. export 前缀（被外部引用的声明行）----
  const exported = new Set(); // lineIdx
  for (const dec of d.decls) {
    const usedExt = [...info.entries()].some(([f, v]) => f !== d.f && v.imports.has(dec.name));
    if (usedExt) exported.add(dec.lineIdx);
  }
  // ---- 3. import 块 ----
  if (d.f === 'js/config.js' && DRY) {
    console.log('DBG exported lineIdx:', [...exported].join(','));
    console.log('DBG lang in blocks imports:', info.get('js/blocks.js').imports.has('lang'));
    console.log('DBG lang decl:', JSON.stringify(d.decls.filter(x => x.name === 'lang')));
  }
  const byProv = new Map();
  for (const [name, prov] of imports) {
    const mod = prov === 'main.js' ? './main' : './' + path.basename(prov, '.js');
    if (!byProv.has(mod)) byProv.set(mod, []);
    byProv.get(mod).push(name);
    if (extWrites.has(name)) byProv.get(mod).push(setName(name));
  }
  if (needsThree.includes(d.f)) byProv.set('three', ['* as THREE']);
  const importLines = [];
  const mods = [...byProv.keys()].sort((a, b) => {
    const pa = a === 'three' ? -1 : ORDER.findIndex(o => './' + path.basename(o, '.js') === a || (o === 'main.js' && a === './main'));
    const pb = b === 'three' ? -1 : ORDER.findIndex(o => './' + path.basename(o, '.js') === b || (o === 'main.js' && b === './main'));
    return pa - pb;
  });
  for (const mod of mods) {
    const names = [...new Set(byProv.get(mod))].sort();
    if (mod === 'three') importLines.push(`import * as THREE from 'three';`);
    else importLines.push(`import { ${names.join(', ')} } from '${mod}';`);
  }
  // ---- 4. 应用编辑 ----
  let out = d.src;
  const applied = keptEdits.slice().sort((a, b) => b.lo - a.lo);
  for (const e of applied) {
    const slo = d.map[e.lo], shi = d.map[e.hi - 1] + 1;
    out = out.slice(0, slo) + e.repl + out.slice(shi);
    log.push(`${d.f}: ${e.name} → ${e.repl.slice(0, 80)}`);
  }
  // export 前缀（行级，从后往前）
  const lines = out.split('\n');
  for (const li of [...exported].sort((a, b) => b - a)) {
    lines[li] = lines[li].replace(/^(\s*)(const|let|var|function|async function|class)/, '$1export $2');
  }
  out = lines.join('\n');
  // import 块插入：跳过文件头注释
  const olines = out.split('\n');
  let ins = 0;
  if (olines[0]?.startsWith('/*')) {
    while (ins < olines.length && !olines[ins].includes('*/')) ins++;
    ins++;
  } else {
    while (ins < olines.length && (olines[ins].startsWith('//') || olines[ins].trim() === '')) ins++;
  }
  if (importLines.length) olines.splice(ins, 0, importLines.join('\n'), '');
  out = olines.join('\n');

  // setter 生成（owner 模块追加到文件末尾）
  const mySetters = [...MUT].filter(n => owner.get(n) === d.f).sort();
  if (mySetters.length) {
    out += `\n/* ==== 跨模块可写状态 setter（模块化改造自动生成） ==== */\n`;
    for (const n of mySetters) out += `export function ${setName(n)}(v: any) { ${n} = v; }\n`;
  }
  const base = d.f === 'main.js' ? 'main' : path.basename(d.f, '.js');
  log.push(`${d.f} → src/${base}.ts  (imports ${importLines.length} 行, export ${exported.size} 处, setter 改写 ${applied.length} 处)`);
  if (!DRY) fs.writeFileSync(path.join(outDir, base + '.ts'), out);
}
console.log(log.join('\n'));
console.log('\nMUTABLE CROSS-MODULE:', [...MUT].sort().join(' '));
if (DRY) console.log('\n(dry run, no files written)');
else console.log('\nDone → src/');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runModularize();
