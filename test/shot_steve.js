// 第三人称截图验证（前台同步）
const { execFileSync } = require('child_process');
const fs = require('fs');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = 'C:/Users/Administrator/AppData/Local/Temp/mc-shot-' + Date.now();
try { execFileSync('taskkill', ['/F', '/IM', 'chrome.exe'], { stdio: 'ignore' }); } catch (e) { /* 无残留进程 */ }
execFileSync(chrome, [
  '--headless=new',
  '--user-data-dir=' + profile,
  '--no-first-run',
  '--enable-unsafe-swiftshader',
  '--virtual-time-budget=180000',
  '--window-size=1600,900',
  '--screenshot=' + require('path').join('D:', 'Desktop', 'Minecraft Clone', 'shot_steve.png'),
  'http://localhost:8765/index.html?demo=1&view=3&time=6000&yaw=3.6&rd=6',
], { encoding: 'utf8', timeout: 400000, maxBuffer: 1e8, cwd: 'D:/Desktop/Minecraft Clone' });
console.log('shot_steve.png', fs.statSync('shot_steve.png').size, 'bytes');
