/* R44 UX 走查探针：启动 → 主菜单 → 开始游戏 → 移动 → 面板开关 → 暂停/继续
 * 全程收集 console error / 未处理异常；每步断言 + 截图。 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
// 浏览器发现统一走 test/browser_path.mjs：会真跑一次可启动性探测，跳过存在但无法
// spawn 的候选（例如受限环境里系统 chrome.exe 可能 EPERM）。
// 改造前这里硬编码 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'，
// 换机器/换路径就完全跑不起来。
import { browserArgs, resolveSpawnableBrowser } from './browser_path.mjs';
import { killTree } from './_browser_harness.mjs';

const root = process.cwd();
fs.mkdirSync(root + '/test/artifacts', { recursive: true });
const port = 8794, debug = 9235;

async function waitForReady(fn, timeout = 30000, interval = 100) {
  const end = Date.now() + timeout;
  for (;;) {
    try { if (await fn()) return; } catch { /* 还没就绪 */ }
    if (Date.now() >= end) throw new Error('等待服务就绪超时');
    await new Promise(r => setTimeout(r, interval));
  }
}

const vite = spawn('node', [`${root}/node_modules/vite/bin/vite.js`, '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore' });
// 不再固定睡 2.5s：轮询 index.html 就绪，冷启动快/慢都按真实状态放行。
await waitForReady(async () => (await fetch(`http://127.0.0.1:${port}/index.html`, { signal: AbortSignal.timeout(1500) })).ok);
const chromeExe = await resolveSpawnableBrowser();
const chrome = spawn(chromeExe, [
  ...browserArgs(chromeExe),
  '--headless=new', '--disable-gpu-sandbox', '--no-first-run',
  '--window-size=1280,800',
  '--user-data-dir=' + root + '/node_modules/.tmp/ux-' + Date.now(),
  `--remote-debugging-port=${debug}`, 'about:blank',
], { stdio: 'ignore' });
// 轮询 CDP 调试端点就绪，替代固定 1.5s 等待。
await waitForReady(async () => (await fetch(`http://127.0.0.1:${debug}/json/version`, { signal: AbortSignal.timeout(1500) })).ok);
// 退出兜底：任何路径下抛错退出都把自己 spawn 的 vite/chrome 进程树收掉，避免残留。
process.once('exit', () => { try { killTree(chrome); } catch { /* 忽略 */ } try { killTree(vite); } catch { /* 忽略 */ } });
const targets = await new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port: debug, path: '/json/list' }, res => { let d = ''; res.on('data', c => d += c); res.on('end', () => resolve(JSON.parse(d))); }).on('error', reject);
});
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
let rid = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise(resolve => { const id = ++rid; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const errors = [];
ws.addEventListener('message', d => {
  const m = JSON.parse(d.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') errors.push('EXCEPTION: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 260));
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) {
    errors.push('CONSOLE.' + m.params.type + ': ' + (m.params.args ?? []).map(a => a.value ?? a.description ?? '').join(' ').slice(0, 260));
  }
  if (m.method === 'Log.entryAdded' && ['error'].includes(m.params.entry.level)) errors.push('LOG: ' + m.params.entry.text.slice(0, 260));
});
await new Promise(r => ws.addEventListener('open', r, { once: true }));
const evaluate = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');

let pass = 0, fail = 0;
const step = (name, ok, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? ' — ' + note : ''}`); ok ? pass++ : fail++; };
const shot = async name => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  if (r?.data) fs.writeFileSync(root + '/test/artifacts/ux-' + name + '.png', Buffer.from(r.data, 'base64'));
};

// —— 1. 启动（真实玩家流程：fresh 新档）——
const t0 = Date.now();
await send('Page.navigate', { url: `http://localhost:${port}/?fresh=1` });
await evaluate(`(async()=>{while(!((window).__mcUiReady === true && document.getElementById('btnPlay') && document.getElementById('menuMain')?.style.display !== 'none')) await new Promise(r=>setTimeout(r,100));})()`);
const bootMs = Date.now() - t0;
const menuOk = await evaluate(`(()=>{const b=document.getElementById('btnPlay');const r=b?.getBoundingClientRect();return !!b && r.width > 0 && document.getElementById('menuMain').style.display !== 'none';})()`);
step('启动到主菜单可点', menuOk, bootMs + 'ms');
await shot('01-menu');
await new Promise(r => setTimeout(r, 500));

// —— 2. 设置菜单开关 + FOV 修改生效 ——
await evaluate(`document.getElementById('btnSettings').click()`);
const settingsShown = await evaluate(`document.getElementById('menuSettings').style.display !== 'none'`);
await evaluate(`const f=document.getElementById('setFov'); f.value='95'; f.dispatchEvent(new Event('input')); f.dispatchEvent(new Event('change'));`);
await new Promise(r => setTimeout(r, 1200)); // FOV smooth lerp settle
  const fovApplied = await evaluate(`(async()=>{const {camera}=await import('/src/render.ts');return Math.round(camera.fov);})()`);
  const fovStored = await evaluate(`(async()=>{const {settings}=await import('/src/config.ts');return settings.fov;})()`);
  step('设置菜单打开 + FOV 修改生效（渲染存活）', settingsShown && fovStored === 95 && Number.isFinite(fovApplied), 'settings.fov=' + fovStored + ' camera.fov=' + fovApplied);
  // 恢复默认 FOV，避免影响后续步骤
  await evaluate(`const f=document.getElementById('setFov'); f.value='75'; f.dispatchEvent(new Event('input')); f.dispatchEvent(new Event('change'));`);
await shot('02-settings');
await evaluate(`document.getElementById('btnSetBack').click()`);

// —— 3. 点击开始游戏（真实坐标点击 → pointer lock）——
const rect = await evaluate(`(()=>{const r=document.getElementById('btnPlay').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
await new Promise(r => setTimeout(r, 1500));
const locked = await evaluate(`(async()=>{const {locked}=await import('/src/input.ts');const menuHidden=document.getElementById('overlay').style.display==='none';return {locked,menuHidden,hudVisible:!!document.getElementById('hud')};})()`);
step('开始游戏进入锁定态', locked?.locked === true && locked?.menuHidden === true, JSON.stringify(locked));
  await new Promise(r => setTimeout(r, 1300)); // FOV 平滑趋近（进游戏后 physicsStep 驱动 targetFov）
  const fovInGame = await evaluate(`(async()=>{const {camera}=await import('/src/render.ts');const {settings}=await import('/src/config.ts');return {cam:Math.round(camera.fov),set:settings.fov};})()`);
  step('进游戏渲染正常（HUD + 相机就绪）', Math.abs(fovInGame.cam - fovInGame.set) <= 2, 'camera.fov=' + fovInGame.cam + ' settings.fov=' + fovInGame.set);
await shot('03-in-game');

// —— 4. 键盘移动（W 按住 0.9s）——
const pos0 = await evaluate(`(async()=>{const {player}=await import('/src/player.ts');return [Math.round(player.pos.x*10)/10,Math.round(player.pos.z*10)/10];})()`);
await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 87, code: 'KeyW', key: 'w' });
await new Promise(r => setTimeout(r, 900));
await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 87, code: 'KeyW', key: 'w' });
await new Promise(r => setTimeout(r, 200));
const pos1 = await evaluate(`(async()=>{const {player}=await import('/src/player.ts');return [Math.round(player.pos.x*10)/10,Math.round(player.pos.z*10)/10];})()`);
const moved = Math.hypot(pos1[0] - pos0[0], pos1[1] - pos0[1]);
step('W 键移动', moved > 1.5, pos0 + '→' + pos1 + ' Δ' + moved.toFixed(1));
await shot('04-moved');

// —— 5. E 开合成面板（生存模式 E=配方合成）——
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 69, code: 'KeyE', key: 'e' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 69, code: 'KeyE', key: 'e' });
  await new Promise(r => setTimeout(r, 600));
  const invShown = await evaluate(`(async()=>{const {isCraftOpen}=await import('/src/crafting.ts');const p=document.getElementById('craftPanel');return isCraftOpen && !!p && getComputedStyle(p).display!=='none';})()`);
  step('E 开合成面板（生存）', !!invShown);
  await shot('05-crafting-2x2');
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 69, code: 'KeyE', key: 'e' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 69, code: 'KeyE', key: 'e' });
  await new Promise(r => setTimeout(r, 400));
await shot('05-inventory');
await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 69, code: 'KeyE', key: 'e' });
await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 69, code: 'KeyE', key: 'e' });
await new Promise(r => setTimeout(r, 400));

// —— 6. 合成面板（工作台 UI 路径：craftTableOpen 3×3）——
await evaluate(`(async()=>{const {craftTableOpen}=await import('/src/crafting.ts');const {player}=await import('/src/player.ts');const {getBlock}=await import('/src/world.ts');const bx=Math.floor(player.pos.x)+2,bz=Math.floor(player.pos.z)+2;craftTableOpen(bx,Math.floor(player.pos.y),bz);})()`);
await new Promise(r => setTimeout(r, 500));
const craftShown = await evaluate(`(()=>{const p=document.getElementById('craftPanel');return p && p.style.display!=='none';})()`);
const craftBook = await evaluate(`(()=>{const b=document.getElementById('recipeBook');return b ? b.children.length : -1;})()`);
step('合成面板 3×3 + 配方书', !!craftShown && craftBook > 0, 'book=' + craftBook);
await shot('06-crafting');
await evaluate(`(async()=>{const {craftTableClose}=await import('/src/crafting.ts');craftTableClose();})()`);
await new Promise(r => setTimeout(r, 300));

// —— 7. 地图开/关 ——
await evaluate(`(async()=>{const {openMap}=await import('/src/map.ts');openMap();})()`);
await new Promise(r => setTimeout(r, 500));
const mapShown = await evaluate(`document.getElementById('mapOverlay').style.display!=='none'`);
step('地图打开', !!mapShown);
await shot('07-map');
await evaluate(`(async()=>{const {closeMap}=await import('/src/map.ts');closeMap();})()`);
await new Promise(r => setTimeout(r, 300));

// —— 8. Esc 暂停 → 菜单回显 → 继续游戏 ——
await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 27, code: 'Escape', key: 'Escape' });
await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 27, code: 'Escape', key: 'Escape' });
await new Promise(r => setTimeout(r, 600));
const paused = await evaluate(`document.getElementById('overlay').style.display==='flex'`);
step('Esc 暂停菜单回显', !!paused);
await shot('08-paused');
const rect2 = await evaluate(`(()=>{const r=document.getElementById('btnPlay').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect2.x, y: rect2.y, button: 'left', clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect2.x, y: rect2.y, button: 'left', clickCount: 1 });
await new Promise(r => setTimeout(r, 800));
const resumed = await evaluate(`document.getElementById('overlay').style.display==='none'`);
step('继续游戏回游戏态', !!resumed);

// —— 9. 错误汇总 ——
const realErrors = errors.filter(e => !e.includes('favicon') && !e.includes('net::ERR') && !e.includes('404'));
console.log('\n===== UX 走查：' + pass + ' PASS / ' + fail + ' FAIL | console 错误 ' + realErrors.length + ' 条 =====');
for (const e of realErrors.slice(0, 12)) console.log('  ', e);
if (realErrors.length === 0) console.log('   （零控制台错误）');
fs.writeFileSync(root + '/test/artifacts/ux-walkthrough-report.json', JSON.stringify({ pass, fail, bootMs, consoleErrors: realErrors }, null, 2));
try { ws.close(); } catch { /* 忽略 */ }
killTree(chrome); killTree(vite);
process.exit(fail > 0 || realErrors.length > 0 ? 1 : 0);
