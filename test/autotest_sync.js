// 前台顺序执行：等 chrome 完整写出 dom 再解析（避免 & 后台竞态）
// 安全约定：execFileSync 的程序与参数数组全部为字面量（外部输入不参与构造命令行）；
// 高视距诊断需要时直接把下方 URL 字面量改为 ...&rd=6&trd=24
const { execFileSync } = require('child_process');
const fs = require('fs');
const profile = 'C:/Users/Administrator/AppData/Local/Temp/mc-prof-sync';
try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* 首次运行无残留 */ }
try { execFileSync('taskkill', ['/F', '/IM', 'chrome.exe'], { stdio: 'ignore' }); } catch (e) { /* 无残留进程 */ }
const out = execFileSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
  '--headless=new',
  '--user-data-dir=C:\\Users\\Administrator\\AppData\\Local\\Temp\\mc-prof-sync',
  '--no-first-run',
  '--enable-unsafe-swiftshader',
  '--virtual-time-budget=120000',
  '--dump-dom',
  '--',
  'http://localhost:8765/index.html?autotest=1&rd=6',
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
