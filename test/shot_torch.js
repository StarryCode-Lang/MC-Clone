// 火把渲染验证：洞窟内墙式+地面火把（夜景，荧光/焰苗/点光）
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
  '--virtual-time-budget=60000',
  '--screenshot=D:/Desktop/Minecraft Clone/test/torch_cave.png',
  'http://localhost:8765/index.html?demo=1&cave=1&rd=8&time=18500',
], { encoding: 'utf8', timeout: 400000, maxBuffer: 1e8 });
console.log('saved');
