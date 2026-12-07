/* R44 UX 走查探针：启动 → 主菜单 → 开始游戏 → 移动 → 面板开关 → 暂停/继续
 * 全程收集 console error / 未处理异常；每步断言 + 截图。 */
import fs from 'node:fs';
import path from 'node:path';
import { withBrowser } from './_browser_harness.mjs';

const root = process.cwd();
fs.mkdirSync(path.join(root, 'test', 'artifacts'), { recursive: true });
const ok = await withBrowser({ root, port: 8794, debug: 9235, profilePrefix: 'ux-',
  extraChromeArgs: ['--window-size=1280,800'],
}, async ({ base, send, evaluate, events, until }) => {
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
  await send('Page.navigate', { url: `${base}/?fresh=1` });
  await until(() => evaluate("window.__mcUiReady === true && !!window.GAME"));
  const bootMs = Date.now() - t0;
  const menuOk = await evaluate(`(()=>{const b=document.getElementById('btnPlay');const r=b?.getBoundingClientRect();return !!b && r.width > 0 && document.getElementById('menuMain').style.display !== 'none';})()`);
  step('启动到主菜单可点', menuOk, bootMs + 'ms');
  await shot('01-menu');
  await new Promise(r => setTimeout(r, 500));

  // —— 2. 设置菜单开关 + FOV 修改生效 ——
  await evaluate(`document.getElementById('btnSettings').click()`);
  const settingsShown = await evaluate(`document.getElementById('menuSettings').style.display !== 'none'`);
  const setFov = (value) => evaluate(`(()=>{const input=document.getElementById('setFov');input.value='${value}';input.dispatchEvent(new Event('input'));})()`);
  const readFov = () => evaluate(`(async()=>{
    const { camera } = await import('/src/render.ts');
    const { settings } = await import('/src/config.ts');
    return { cam: Math.round(camera.fov), stored: settings.fov };
  })()`);
  const restoredFov = (await readFov()).stored;
  await setFov(95);
  const applied = await until(async () => {
    const fov = await readFov();
    return fov.stored === 95 && Math.abs(fov.cam - 95) <= 1 && fov;
  }, 5000);
  step('设置菜单打开 + FOV 预览更新', settingsShown && !!applied, JSON.stringify(applied));
  await setFov(restoredFov);
  await shot('02-settings');
  await evaluate(`document.getElementById('btnSetBack').click()`);

  // —— 3. 点击开始游戏（真实坐标点击 → pointer lock）——
  const rect = await evaluate(`(()=>{const r=document.getElementById('btnPlay').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  await new Promise(r => setTimeout(r, 1500));
  const locked = await evaluate(`(async()=>{const {locked}=await import('/src/input.ts');const menuHidden=document.getElementById('overlay').style.display==='none';return {locked,menuHidden,hudVisible:!!document.getElementById('hud')};})()`);
  step('开始游戏进入锁定态', locked?.locked === true && locked?.menuHidden === true, JSON.stringify(locked));
  const fovInGame = await until(async () => {
    const fov = await readFov();
    return Math.abs(fov.cam - fov.stored) <= 2 && fov;
  }, 5000);
  step('进游戏后镜头回到设置值', !!fovInGame, JSON.stringify(fovInGame));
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
  const craftOpened = await until(() => evaluate(`(async()=>{const {isCraftOpen}=await import('/src/crafting.ts');return isCraftOpen;})()`), 5000);
  // 断言值必须是 until() 的实际结果（此前写死 true → 该步恒 PASS，失去校验意义）。
  step('E 开合成面板（生存）', craftOpened === true, 'isCraftOpen=' + craftOpened);
  await shot('05-crafting-2x2');
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 69, code: 'KeyE', key: 'e' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 69, code: 'KeyE', key: 'e' });
  await until(() => evaluate(`(async()=>!(await import('/src/crafting.ts')).isCraftOpen)()`), 5000);

  // —— 6. 合成面板（工作台 UI 路径：craftTableOpen 3×3）——
  await evaluate(`(async()=>{const {craftTableOpen}=await import('/src/crafting.ts');const {player}=await import('/src/player.ts');const {getBlock}=await import('/src/world.ts');const bx=Math.floor(player.pos.x)+2,bz=Math.floor(player.pos.z)+2;craftTableOpen(bx,Math.floor(player.pos.y),bz);})()`);
  await new Promise(r => setTimeout(r, 500));
  // 面板显隐由 .open 类控制（见 src/ui/panels.ts），查 style.display 恒为真 → 断言失效。
  // 改为查类名 + 实际可见性（getClientRects 非空），两者都要成立才算面板真的打开。
  const craftShown = await evaluate(`(()=>{const p=document.getElementById('craftPanel');
    if(!p) return false;
    const openByClass = p.classList.contains('open');
    const visible = p.getClientRects().length > 0 && getComputedStyle(p).display !== 'none';
    return openByClass && visible;})()`);
  const craftBook = await evaluate(`(()=>{const b=document.getElementById('recipeBook');return b ? b.children.length : -1;})()`);
  step('合成面板 3×3 + 配方书', craftShown === true && craftBook > 0, 'shown=' + craftShown + ' book=' + craftBook);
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
  const realErrors = events.flatMap(({ method, params }) => {
    if (method === 'Runtime.exceptionThrown') return [JSON.stringify(params.exceptionDetails).slice(0, 260)];
    if (method === 'Runtime.consoleAPICalled' && params.type === 'error') {
      return [params.args.map(arg => arg.value ?? arg.description ?? '').join(' ')];
    }
    if (method === 'Log.entryAdded' && params.entry.level === 'error') return [`${params.entry.text}${params.entry.url ? ' @ ' + params.entry.url : ''}`];
    return [];
    // 只放行 favicon（浏览器固定请求图标，404 属环境噪声）。此前还过滤了 net::ERR / 404，
    // 会把真实的资源加载失败与网络错误一起吞掉 → 错误汇总恒为空，失去校验意义。
  }).filter(error => !error.includes('favicon'));
  console.log(`UX 走查：${pass} PASS / ${fail} FAIL | console 错误 ${realErrors.length} 条`);
  for (const error of realErrors.slice(0, 12)) console.log(error);
  fs.writeFileSync(path.join(root, 'test', 'artifacts', 'ux-walkthrough-report.json'),
    JSON.stringify({ pass, fail, bootMs, consoleErrors: realErrors }, null, 2));
  return fail === 0 && realErrors.length === 0;
});
process.exitCode = ok ? 0 : 1;
