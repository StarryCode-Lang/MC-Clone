// 中距离空白带验证：短虚拟时间模拟"飞行途中流送未完成"状态——地平线层应补满中带，无空白鸿沟
const { execFileSync } = require('child_process');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = 'C:/Users/Administrator/AppData/Local/Temp/mc-prof-' + Date.now();
try { execFileSync('taskkill', ['/F', '/IM', 'chrome.exe'], { stdio: 'ignore' }); } catch (e) { /* 无残留 */ }
const shots = [
  // 30s：流送刚起步（最恶劣状态）；90s：流送过半
  ['http://localhost:8765/index.html?demo=1&rd=96&struct=mountain&seed=15337&time=6000', 30000, 'D:/Desktop/Minecraft Clone/test/hz_early.png'],
  ['http://localhost:8765/index.html?demo=1&rd=96&struct=mountain&seed=15337&time=6000', 90000, 'D:/Desktop/Minecraft Clone/test/hz_mid.png'],
];
for (const [url, vt, out] of shots) {
  execFileSync(chrome, [
    '--headless=new',
    '--user-data-dir=' + profile + '-' + vt,
    '--no-first-run',
    '--enable-unsafe-swiftshader',
    '--window-size=1600,900',
    '--virtual-time-budget=' + vt,
    '--screenshot=' + out,
    url,
  ], { encoding: 'utf8', timeout: 400000, maxBuffer: 1e8 });
  console.log('saved', out);
}
