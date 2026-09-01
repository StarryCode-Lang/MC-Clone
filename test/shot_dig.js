// 挖掘后渲染空洞验证：与 autotest_sync 相同流程，但截图（确定性状态）
const { execFileSync } = require('child_process');
const fs = require('fs');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = 'C:/Users/Administrator/AppData/Local/Temp/mc-prof-' + Date.now();
try { execFileSync('taskkill', ['/F', '/IM', 'chrome.exe'], { stdio: 'ignore' }); } catch (e) { /* 无残留 */ }
const out = execFileSync(chrome, [
  '--headless=new',
  '--user-data-dir=' + profile,
  '--no-first-run',
  '--enable-unsafe-swiftshader',
  '--window-size=1600,900',
  '--virtual-time-budget=120000',
  '--screenshot=D:/Desktop/Minecraft Clone/test/dig_void.png',
  'http://localhost:8765/index.html?autotest=1&rd=6&trd=24',
], { encoding: 'utf8', timeout: 500000, maxBuffer: 1e8 });
console.log('saved');
