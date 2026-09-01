// 跨文件符号分析 v3：库 + CLI
// 用法: node tools/analyze.mjs   |   import { strip, scanRefs } from './analyze.mjs'
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

export const ORDER = ['js/config.js','js/blocks.js','js/noise.js','js/atlas.js','js/worldgen.js','js/world.js','js/lighting.js','js/mesher.js','js/render.js','js/targeting.js','js/fx.js','js/weather.js','js/player.js','js/inventory.js','js/creative.js','js/menus.js','js/map.js','js/entities.js','js/input.js','js/interaction.js','js/audio.js','js/survival.js','main.js'];
export const ROOT = path.resolve(import.meta.dirname, '..');

// 去注释/字符串，保留模板插值 ${} 内的真实代码。
// 本代码库无正则字面量：除号按除号处理，仅特定关键字/符号后的 / 按正则起点处理。
export function strip(src) {
  let out = '', i = 0;
  const n = src.length;
  let prev = '';
  const tplStack = [];
  while (i < n) {
    const c = src[i], c2 = src[i + 1];
    const inTpl = tplStack.length > 0;
    const inTplCode = inTpl && tplStack[tplStack.length - 1] >= 0;
    if (inTpl && !inTplCode) {
      if (c === '\\') { out += '  '; i += 2; continue; }
      if (c === '`') { tplStack.pop(); out += ' '; i++; continue; }
      if (c === '$' && c2 === '{') { tplStack.push(0); out += '  '; i += 2; continue; }
      out += c === '\n' ? '\n' : ' '; i++; continue;
    }
    if (c === '/' && c2 === '/') { let j = src.indexOf('\n', i); if (j < 0) j = n; out += ' '.repeat(j - i); i = j; continue; }
    if (c === '/' && c2 === '*') { let j = src.indexOf('*/', i); j = j < 0 ? n : j + 2; for (let k = i; k < j; k++) out += src[k] === '\n' ? '\n' : ' '; i = j; continue; }
    if (c === "'" || c === '"') {
      const q = c; out += ' '; i++;
      while (i < n && src[i] !== q) { if (src[i] === '\\') i++; if (src[i] === '\n') out += '\n'; i++; }
      i++; out += ' '; continue;
    }
    if (c === '`') { tplStack.push(-1); out += ' '; i++; continue; }
    if (inTplCode && c === '{') { tplStack[tplStack.length - 1]++; out += c; i++; continue; }
    if (inTplCode && c === '}') {
      const top = tplStack[tplStack.length - 1];
      if (top === 0) { tplStack.pop(); out += '  '; i++; continue; }
      tplStack[tplStack.length - 1]--; out += c; i++; continue;
    }
    if (c === '/') {
      const afterKw = /(?:return|typeof|case|in|of|delete|void|new|do|else)$/.test(out.slice(-12).trimEnd());
      if (prev === '' || '(!&|?:[,'.includes(prev) || afterKw) {
        out += ' '; i++; let j = i; while (j < n && src[j] !== '/') { if (src[j] === '\\') j++; j++; } i = j + 1;
        while (i < n && /[a-z]/i.test(src[i])) i++;
        continue;
      }
      out += c; prev = c; i++; continue;
    }
    out += c; if (!/\s/.test(c)) prev = c;
    i++;
  }
  return out;
}

export function declarations(stripped) {
  const decls = new Set(); const topLevelStatements = [];
  const multiFlags = [];
  let depth = 0;
  for (const raw of stripped.split('\n')) {
    const line = raw.trim();
    if (depth === 0 && line && !/^(?:const|let|var|function|class|async function|\*|\/|\})/.test(line) && !/^[)}];?$/.test(line)) {
      topLevelStatements.push(line.slice(0, 100));
    }
    if (depth === 0) {
      const kw = line.match(/^(?:const|let|var)\s+/);
      if (kw) {
        const rest = line.slice(kw[0].length);
        if (/^[A-Za-z_$][\w$]*\s*(?:=[^,;]*)?(?:,\s*[A-Za-z_$][\w$]*\s*(?:=[^,;]*)?)*[;,]?\s*$/.test(rest)) {
          for (const m of rest.matchAll(/([A-Za-z_$][\w$]*)\s*(?:=[^,;]*)?[,;]?/g)) decls.add(m[1]);
        } else {
          // 解构/复杂声明：只取首名并标记人工复核
          const first = rest.match(/([A-Za-z_$][\w$]*)/);
          if (first) decls.add(first[1]);
          multiFlags.push(line.slice(0, 100));
        }
      } else {
        const f = line.match(/^(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/) || line.match(/^class\s+([A-Za-z_$][\w$]*)/);
        if (f) decls.add(f[1]);
      }
    }
    for (const ch of raw) { if (ch === '{') depth++; else if (ch === '}') depth--; }
  }
  return { decls, topLevelStatements, multiFlags };
}

// 词法级引用扫描：跳过属性访问/对象键；isWrite 涵盖 = += ++ 等
export function scanRefs(stripped, name) {
  const refs = [];
  const re = new RegExp('(?<![.\\w$\'`"])' + name + '(?![\\w$])', 'g');
  let mm;
  while ((mm = re.exec(stripped))) {
    let j = mm.index + mm[0].length;
    while (j < stripped.length && /\s/.test(stripped[j])) j++;
    let k = mm.index - 1;
    while (k >= 0 && /\s/.test(stripped[k])) k--;
    const prevCh = k >= 0 ? stripped[k] : '';
    if (stripped[j] === ':' && (prevCh === '{' || prevCh === ',')) continue; // 对象键
    if (prevCh === '.') continue;                                            // 属性访问
    const s = stripped.slice(j, j + 4);
    let isWrite = false;
    if (/^=(?!=)/.test(s)) isWrite = true;
    else if (/^[+\-*/%&|^]=/.test(s) && s[1] !== '=') isWrite = true;
    else if (/^\+\+/.test(s) || /^--/.test(s)) isWrite = true;
    else if (/^(<<=|>>>?=|&&=|\|\|=|\?\?=)/.test(s)) isWrite = true;
    refs.push({ idx: mm.index, isWrite });
  }
  return refs;
}

function main() {
  const files = ORDER.map(f => ({ f, src: fs.readFileSync(path.join(ROOT, f), 'utf8') }));
  const strippedFiles = files.map(x => ({ ...x, st: strip(x.src) }));
  const declMap = strippedFiles.map(x => ({ ...x, ...declarations(x.st) }));

  const owner = new Map(); const collisions = [];
  for (const d of declMap) for (const name of d.decls) {
    if (owner.has(name)) collisions.push(`${name}: ${owner.get(name)} + ${d.f}`);
    else owner.set(name, d.f);
  }
  // 内层作用域遮蔽检测：文件内任何位置出现 const/let/var/function/class + 名字 → 该文件内的引用视为局部
  const shadows = new Map(); // file → Set(names)
  for (const d of declMap) {
    const sh = new Set();
    for (const [name, prov] of owner) {
      if (prov === d.f) continue;
      const re = new RegExp('(?:const|let|var|function|class)\\s+' + name + '(?![\\w$])');
      if (re.test(d.st)) sh.add(name);
    }
    shadows.set(d.f, sh);
  }

  for (const d of declMap) {
    const imports = new Map(); const extWrites = new Set(); const shadowed = [];
    for (const [name, prov] of owner) {
      if (prov === d.f) continue;
      if (shadows.get(d.f).has(name)) { shadowed.push(name); continue; }
      const refs = scanRefs(d.st, name);
      if (!refs.length) continue;
      imports.set(name, prov);
      if (refs.some(r => r.isWrite)) extWrites.add(name);
    }
    console.log(`\n=== ${d.f} ===  (top-level exec lines: ${d.topLevelStatements.length})`);
    console.log('imports:', imports.size ? [...imports.keys()].join(' ') : '(none)');
    console.log('EXT-WRITES:', extWrites.size ? [...extWrites].join(' ') : '(none)');
    if (shadowed.length) console.log('SHADOWED (local, no import):', shadowed.join(' '));
    if (d.multiFlags.length) console.log('COMPLEX DECLS (review):', d.multiFlags.join(' || '));
  }
  console.log('\n=== COLLISIONS ===');
  console.log(collisions.length ? collisions.join('\n') : '(none)');
  console.log('\n=== ALL EXT-WRITES (union) ===');
  const allW = new Set();
  for (const d of declMap) for (const [name, prov] of owner) {
    if (prov === d.f || shadows.get(d.f).has(name)) continue;
    if (scanRefs(d.st, name).some(r => r.isWrite)) allW.add(name);
  }
  console.log([...allW].sort().join(' '));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
