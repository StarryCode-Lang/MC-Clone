// 远景视野验证截图：rd=96 默认视距，山顶高点远眺 + 城堡高点远眺
const { execFileSync } = require('child_process');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = 'C:/Users/Administrator/AppData/Local/Temp/mc-prof-' + Date.now();
try { execFileSync('taskkill', ['/F', '/IM', 'chrome.exe'], { stdio: 'ignore' }); } catch (e) { /* 无残留 */ }
const shots = [
  ['http://localhost:8765/index.html?demo=1&rd=96&struct=mountain&seed=15337&time=6000', 'D:/Desktop/Minecraft Clone/test/hz_mountain.png'],
  ['http://localhost:8765/index.html?demo=1&rd=96&struct=citadel&seed=15337&time=6000', 'D:/Desktop/Minecraft Clone/test/hz_citadel.png'],
];
for (const [url, out] of shots) {
  execFileSync(chrome, [
    '--headless=new',
    '--user-data-dir=' + profile + '-' + out.length,
    '--no-first-run',
    '--enable-unsafe-swiftshader',
    '--window-size=1600,900',
    '--virtual-time-budget=180000',
    '--screenshot=' + out,
    url,
  ], { encoding: 'utf8', timeout: 400000, maxBuffer: 1e8 });
  console.log('saved', out);
}
