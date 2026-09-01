// 巨构美学验证：城堡昼/夜（金环带/红旗/尖塔/荧光）+ 金字塔夜（鎏金塔尖/圣眼）
const { execFileSync } = require('child_process');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = 'C:/Users/Administrator/AppData/Local/Temp/mc-prof-' + Date.now();
try { execFileSync('taskkill', ['/F', '/IM', 'chrome.exe'], { stdio: 'ignore' }); } catch (e) { /* 无残留 */ }
const shots = [
  ['http://localhost:8765/index.html?demo=1&rd=96&struct=citadel&seed=15337&time=6000', 'D:/Desktop/Minecraft Clone/test/ae_citadel_day.png'],
  ['http://localhost:8765/index.html?demo=1&rd=96&struct=citadel&seed=15337&time=18000', 'D:/Desktop/Minecraft Clone/test/ae_citadel_night.png'],
  ['http://localhost:8765/index.html?demo=1&rd=96&struct=pyramid&seed=15337&time=18500', 'D:/Desktop/Minecraft Clone/test/ae_pyramid_night.png'],
];
for (let i = 0; i < shots.length; i++) {
  execFileSync(chrome, [
    '--headless=new',
    '--user-data-dir=' + profile + '-' + i,
    '--no-first-run',
    '--enable-unsafe-swiftshader',
    '--window-size=1600,900',
    '--virtual-time-budget=120000',
    '--screenshot=' + shots[i][1],
    shots[i][0],
  ], { encoding: 'utf8', timeout: 400000, maxBuffer: 1e8 });
  console.log('saved', shots[i][1]);
}
