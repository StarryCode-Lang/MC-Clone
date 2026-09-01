// 语法校验 js/ 全部模块与 main.js
const fs = require('fs');
const cp = require('child_process');
let bad = 0;
for (const f of fs.readdirSync('js')) {
  const r = cp.spawnSync('node', ['--check', 'js/' + f], { encoding: 'utf8' });
  if (r.status !== 0) { bad++; console.log('FAIL js/' + f, r.stderr.split('\n')[0]); }
}
const r2 = cp.spawnSync('node', ['--check', 'main.js'], { encoding: 'utf8' });
if (r2.status !== 0) { bad++; console.log('FAIL main.js', r2.stderr.split('\n')[0]); }
console.log(bad === 0 ? 'ALL SYNTAX OK' : bad + ' failed');
