// 创造物品库图标验证（含 16 种新物品）
const { execFileSync } = require('child_process');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = 'C:/Users/Administrator/AppData/Local/Temp/mc-prof-' + Date.now();
try { execFileSync('taskkill', ['/F', '/IM', 'chrome.exe'], { stdio: 'ignore' }); } catch (e) { /* 无残留 */ }
execFileSync(chrome, [
  '--headless=new',
  '--user-data-dir=' + profile,
  '--no-first-run',
  '--enable-unsafe-swiftshader',
  '--window-size=1600,900',
  '--virtual-time-budget=40000',
  '--screenshot=D:/Desktop/Minecraft Clone/test/inv_icons.png',
  'http://localhost:8765/index.html?demo=1&inv=1&rd=6',
], { encoding: 'utf8', timeout: 300000, maxBuffer: 1e8 });
console.log('saved');
