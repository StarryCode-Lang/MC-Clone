// 前台顺序执行：等 chrome 完整写出 dom 再解析（避免 & 后台竞态）
const { execFileSync } = require('child_process');
const fs = require('fs');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = 'C:/Users/Administrator/AppData/Local/Temp/mc-prof-' + Date.now();
try { execFileSync('taskkill', ['/F', '/IM', 'chrome.exe'], { stdio: 'ignore' }); } catch (e) { /* 无残留进程 */ }
const out = execFileSync(chrome, [
  '--headless=new',
  '--user-data-dir=' + profile,
  '--no-first-run',
  '--enable-unsafe-swiftshader',
  '--virtual-time-budget=120000',
  '--dump-dom',
  'http://localhost:8765/index.html?autotest=1&rd=6' + (process.argv.includes('-rd24') ? '&trd=24' : ''),
], { encoding: 'utf8', timeout: 300000, maxBuffer: 1e8 });
const eIdx = out.indexOf('id="errtrap"');
if (eIdx >= 0) {
  const seg = out.slice(eIdx, out.indexOf('</div>', eIdx)).replace(/<[^>]+>/g, '');
  console.log('ERROR:', seg.slice(0, 500));
}
const i = out.indexOf('testlog');
const seg = i >= 0 ? out.slice(i, out.indexOf('</div>', i)).replace(/<[^>]+>/g, '') : '';
if (process.argv.includes('-v')) console.log(seg);
console.log(seg ? (seg.match(/PASS|FAIL/g) || []).join(' ') + ' ' + (out.includes('TEST:DONE') ? 'DONE' : 'INCOMPLETE') : 'NO testlog');
