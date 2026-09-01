// 全量验证：自动测试 + 巨构截图（前台同步，避免后台竞态）
const { execFileSync } = require('child_process');
const fs = require('fs');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const prof = () => 'C:/Users/Administrator/AppData/Local/Temp/mc-v35-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);
try { execFileSync('taskkill', ['/F', '/IM', 'chrome.exe'], { stdio: 'ignore' }); } catch (e) { /* 无残留 */ }

// 1. 自动测试
const out = execFileSync(chrome, [
  '--headless=new', '--user-data-dir=' + prof(), '--no-first-run', '--enable-unsafe-swiftshader',
  '--virtual-time-budget=120000', '--dump-dom',
  'http://localhost:8765/index.html?autotest=1&rd=6',
], { encoding: 'utf8', timeout: 300000, maxBuffer: 1e8 });
const eIdx = out.indexOf('id="errtrap"');
if (eIdx >= 0) console.log('ERROR:', out.slice(eIdx, out.indexOf('</div>', eIdx)).replace(/<[^>]+>/g, '').slice(0, 500));
const i = out.indexOf('testlog');
const seg = i >= 0 ? out.slice(i, out.indexOf('</div>', i)) : '';
console.log(seg ? (seg.match(/PASS|FAIL/g) || []).join(' ') + ' ' + (out.includes('TEST:DONE') ? 'DONE' : 'INCOMPLETE') : 'NO testlog');

// 2. 第三人称截图
execFileSync(chrome, [
  '--headless=new', '--user-data-dir=' + prof(), '--no-first-run', '--enable-unsafe-swiftshader',
  '--virtual-time-budget=180000', '--window-size=1600,900',
  '--screenshot=D:/Desktop/Minecraft Clone/shot_steve.png',
  'http://localhost:8765/index.html?demo=1&view=3&time=6000&yaw=3.6&rd=20',
], { encoding: 'utf8', timeout: 400000, maxBuffer: 1e8 });
console.log('shot_steve.png', fs.statSync('D:/Desktop/Minecraft Clone/shot_steve.png').size, 'bytes');

// 3. 奇观远景截图（RD 20 全开 + 视野内巨塔）
execFileSync(chrome, [
  '--headless=new', '--user-data-dir=' + prof(), '--no-first-run', '--enable-unsafe-swiftshader',
  '--virtual-time-budget=180000', '--window-size=1600,900',
  '--screenshot=D:/Desktop/Minecraft Clone/shot_wonder.png',
  'http://localhost:8765/index.html?demo=1&struct=wonder&time=6000&rd=20',
], { encoding: 'utf8', timeout: 400000, maxBuffer: 1e8 });
console.log('shot_wonder.png', fs.statSync('D:/Desktop/Minecraft Clone/shot_wonder.png').size, 'bytes');
