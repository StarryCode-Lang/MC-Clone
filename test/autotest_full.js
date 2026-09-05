// 只跑自动测试并输出完整 testlog（含 info）
// 安全约定：execFileSync 的程序与参数数组全部为字面量（外部输入不参与构造命令行）
const { execFileSync } = require('child_process');
const fs = require('fs');
const profile = 'C:/Users/Administrator/AppData/Local/Temp/mc-autotest-prof';
try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* 首次运行无残留 */ }
try { execFileSync('taskkill', ['/F', '/IM', 'chrome.exe'], { stdio: 'ignore' }); } catch (e) { /* 无残留 */ }
const out = execFileSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
  '--headless=new',
  '--user-data-dir=C:\\Users\\Administrator\\AppData\\Local\\Temp\\mc-autotest-prof',
  '--no-first-run',
  '--enable-unsafe-swiftshader',
  '--virtual-time-budget=120000',
  '--dump-dom',
  '--',
  'http://localhost:8765/index.html?autotest=1&rd=6',
], { encoding: 'utf8', timeout: 300000, maxBuffer: 1e8 });
const eIdx = out.indexOf('id="errtrap"');
if (eIdx >= 0) console.log('ERROR:', out.slice(eIdx, out.indexOf('</div>', eIdx)).replace(/<[^>]+>/g, '').slice(0, 400));
const i = out.indexOf('testlog');
const seg = i >= 0 ? out.slice(i, out.indexOf('</div>', i)).replace(/<[^>]+>/g, '') : 'NO testlog';
console.log(seg);
