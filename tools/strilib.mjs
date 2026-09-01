// 共享词法 strip：去注释/字符串、保留模板插值代码，并输出 out→src 的位置映射
// map[outIdx] = srcIdx（代码字符 1:1；空白化字符映射到其源位置）
import { pathToFileURL } from 'node:url';

export function stripWithMap(src) {
  let out = '', i = 0;
  const n = src.length, map = [];
  let prev = '';
  const tplStack = [];
  const emit = (s, srcIdx) => { for (const ch of s) { out += ch; map.push(srcIdx); } };
  while (i < n) {
    const c = src[i], c2 = src[i + 1];
    const inTpl = tplStack.length > 0;
    const inTplCode = inTpl && tplStack[tplStack.length - 1] >= 0;
    if (inTpl && !inTplCode) {
      if (c === '\\') { emit(' ', i); i += 2; continue; }
      if (c === '`') { tplStack.pop(); emit(' ', i); i++; continue; }
      if (c === '$' && c2 === '{') { tplStack.push(0); emit('  ', i); i += 2; continue; }
      if (c === '\n') { emit('\n', i); i++; } else { emit(' ', i); i++; }
      continue;
    }
    if (c === '/' && c2 === '/') {
      let j = src.indexOf('\n', i); if (j < 0) j = n;
      for (let k = i; k < j; k++) emit(' ', k);
      i = j; continue;
    }
    if (c === '/' && c2 === '*') {
      let j = src.indexOf('*/', i); j = j < 0 ? n : j + 2;
      for (let k = i; k < j; k++) emit(src[k] === '\n' ? '\n' : ' ', k);
      i = j; continue;
    }
    if (c === "'" || c === '"') {
      const q = c; emit(' ', i); i++;
      while (i < n && src[i] !== q) { if (src[i] === '\\') { emit(' ', i); i += 2; continue; } emit(src[i] === '\n' ? '\n' : ' ', i); i++; }
      emit(' ', i); i++; continue;
    }
    if (c === '`') { tplStack.push(-1); emit(' ', i); i++; continue; }
    if (inTplCode && c === '{') { tplStack[tplStack.length - 1]++; out += '{'; map.push(i); i++; continue; }
    if (inTplCode && c === '}') {
      const top = tplStack[tplStack.length - 1];
      if (top === 0) { tplStack.pop(); emit(' ', i); i++; continue; }
      tplStack[tplStack.length - 1]--; out += '}'; map.push(i); i++; continue;
    }
    if (c === '/') {
      const afterKw = /(?:return|typeof|case|in|of|delete|void|new|do|else)$/.test(out.slice(-12).trimEnd());
      if (prev === '' || '(!&|?:[,'.includes(prev) || afterKw) {
        emit(' ', i);
        const start = i;
        i++;
        let j = i; while (j < n && src[j] !== '/') { if (src[j] === '\\') j++; j++; }
        i = j + 1;
        while (i < n && /[a-z]/i.test(src[i])) i++;
        for (let k = start + 1; k < i; k++) emit(' ', k);
        continue;
      }
      out += '/'; map.push(i); prev = '/'; i++; continue;
    }
    out += c; map.push(i); if (!/\s/.test(c)) prev = c;
    i++;
  }
  return { text: out, map };
}

// 无映射版本（分析用，等价逻辑）
export function strip(src) { return stripWithMap(src).text; }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fs = await import('node:fs');
  const src = fs.readFileSync(process.argv[2], 'utf8');
  const { text, map } = stripWithMap(src);
  console.log('src len', src.length, 'out len', text.length, 'map len', map.length);
}
