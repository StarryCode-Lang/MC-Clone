// 定位未闭合花括号所在行
const s = require('fs').readFileSync('main.js', 'utf8');
let depth = 0, line = 1;
const stack = [];
for (let i = 0; i < s.length; i++) {
  const ch = s[i];
  if (ch === '\n') line++;
  if (ch === '{') { depth++; stack.push(line); }
  if (ch === '}') { depth--; stack.pop(); }
}
console.log('final depth', depth);
console.log('unclosed at lines:', stack.join(','));
