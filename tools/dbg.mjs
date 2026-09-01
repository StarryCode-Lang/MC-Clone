import fs from 'node:fs';
const { stripWithMap } = await import('./strilib.mjs');
const { strip: stripA } = await import('./analyze.mjs');
const src = fs.readFileSync(new URL('../main.js', import.meta.url), 'utf8');
const { text: sm, map } = stripWithMap(src);
const norm = t => t.replace(/\s+/g, ' ');
const a = norm(stripA(src)), b = norm(sm);
const n = Math.min(a.length, b.length);
for (let k = 0; k < n; k++) {
  if (a[k] !== b[k]) {
    console.log('normalized divergence at', k);
    console.log('analyze :', JSON.stringify(a.slice(k - 70, k + 70)));
    console.log('strilib :', JSON.stringify(b.slice(k - 70, k + 70)));
    // 定位 src：用 map 找 k 附近的原始位置（近似，按比例偏移不可靠——直接找标记串）
    const mark = b.slice(Math.max(0, k - 40), k + 10).trim().slice(-30);
    const si = src.indexOf(mark);
    console.log('marker:', JSON.stringify(mark), 'at src', si);
    if (si >= 0) console.log('original:', JSON.stringify(src.slice(si - 60, si + 160)));
    break;
  }
}
