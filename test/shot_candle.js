// 蜡烛特写截图：烛光渲染增强验证
const { execFileSync } = require('child_process');
const fs = require('fs');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const prof = 'C:/Users/Administrator/AppData/Local/Temp/mc-v37-' + Date.now();
try { execFileSync('taskkill', ['/F', '/IM', 'chrome.exe'], { stdio: 'ignore' }); } catch (e) { /* 忽略 */ }
execFileSync(chrome, [
  '--headless=new',
  '--user-data-dir=' + prof,
  '--no-first-run',
  '--enable-unsafe-swiftshader',
  '--virtual-time-budget=180000',
  '--window-size=1600,900',
  '--screenshot=D:/Desktop/Minecraft Clone/shot_candle.png',
  'http://localhost:8765/index.html?demo=1&cave=1&time=18000&rd=12&view=0',
], { encoding: 'utf8', timeout: 500000, maxBuffer: 1e8 });
console.log('shot_candle.png', fs.statSync('D:/Desktop/Minecraft Clone/shot_candle.png').size, 'bytes');
