// 场景截图套件：高山俯瞰 + 出生点第三人称（固定参数；运行前请先在命令行 taskkill chrome 清理残留）
const { execFileSync } = require('child_process');
const fs = require('fs');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
let seq = 0;
const prof = () => 'C:/Users/Administrator/AppData/Local/Temp/mc-v36-' + (++seq);
function shot(url, file, budget) {
  execFileSync(chrome, [
    '--headless=new',
    '--user-data-dir=' + prof(),
    '--no-first-run',
    '--enable-unsafe-swiftshader',
    '--virtual-time-budget=' + budget,
    '--window-size=1600,900',
    '--screenshot=D:/Desktop/Minecraft Clone/' + file,
    'http://localhost:8765/index.html?' + url,
  ], { encoding: 'utf8', timeout: 500000, maxBuffer: 1e8 });
  console.log(file, fs.statSync('D:/Desktop/Minecraft Clone/' + file).size, 'bytes');
}
// 高山俯瞰（出生点望向雪山，rd20）
shot('demo=1&view=3&time=6000&rd=20&pitch=0.35&yaw=0.8', 'shot_peaks.png', 180000);
// 出生点第三人称（新 Steve + 圣所）
shot('demo=1&view=3&time=6000&yaw=3.6&rd=8&pitch=-0.15', 'shot_steve.png', 180000);
