import fs from 'node:fs';
import path from 'node:path';
import { stripWithMap } from './strilib.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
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
        if (/^[A-Za-z_$][\w$]*\s*(?:=[^,;]*)?(?:,\s*[A-Za-z_$][\w$]*\s*(?:=[^,;]*)?)*[;,]?\s*$/.test(rest)) {
          for (const m of rest.matchAll(/([A-Za-z_$][\w$]*)\s*(?:=[^,;]*)?[,;]?/g)) decls.push({ name: m[1], kind: kw[1], lineIdx: li });
        } else {
          const first = rest.match(/([A-Za-z_$][\w$]*)/);
          if (first) decls.push({ name: first[1], kind: kw[1], lineIdx: li, complex: true });
        }
      }
    }
    for (const ch of lines[li]) { if (ch === '{') depth++; else if (ch === '}') depth--; }
  }
  return decls;
}
const src = fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8');
const { text } = stripWithMap(src);
const decls = topDecls(text);
console.log(decls.filter(d => ['lang', 'settings', 'dayTime', 'I18N', 'T', 'saveSettings'].includes(d.name)));
// 看 stripped 第 39 行
const L = text.split('\n');
console.log('line38:', JSON.stringify(L[37]?.slice(0, 90)));
console.log('line39:', JSON.stringify(L[38]?.slice(0, 90)));
console.log('line40:', JSON.stringify(L[39]?.slice(0, 90)));
