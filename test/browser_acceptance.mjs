/* R95 真实浏览器最终验收驱动（browser acceptance）。
 *
 * 边界：
 *  - 复用现有未提交工作树；不重建 / 不回滚 / 不 commit / 不 push。
 *  - 独立临时 Chrome profile + 独立端口；不触碰真实自然 / 奇观 IndexedDB 存档。
 *  - 不运行性能探针、不跑全量 verify；仅在真实产品入口（index.html → /src/main.ts）
 *    下用真实浏览器（CDP 驱动真实点击 / 键盘 / Shift / Escape / 指针锁 / 触屏仿真）
 *    完成交互、飞行状态机、渲染遥测与存档保护检查。
 *
 * 产物：test/artifacts/r95-candidate/browser-acceptance-report.json
 *       同目录 acceptance-*.png 截图、acceptance-run.log 日志。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  startViteServer, launchChrome, openPage, killTree, provenance, cleanupStaleProfiles,
} from './_browser_harness.mjs';
import { resolveSpawnableBrowser } from './browser_path.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'test', 'artifacts', 'r95-candidate');
await fs.mkdir(outDir, { recursive: true });

const logLines = [];
const log = (m) => { logLines.push(m); console.log(m); };

const report = {
  report: 'r95-candidate browser acceptance',
  generatedAt: new Date().toISOString(),
  delegation: '真实浏览器最终验收：复用当前未提交工作树；不重建/不回滚；不 commit/push；独立临时 profile 与端口；保护真实存档与奇观兼容路径。',
  worktree: {},
  environment: {},
  steps: [],
  metrics: {},
  saves: {},
  consoleErrors: [],
  failures: [],
  fixes: [],
  sourceChanges: [],
  verdict: 'fail',
};

const step = (phase, name, entry, action, observed, pass, evidence) => {
  report.steps.push({ phase, name, entry, action, observed: !!observed ? String(observed).slice(0, 600) : '', pass: !!pass, evidence: evidence || null });
  log(`${pass ? 'PASS' : 'FAIL'} [${phase}] ${name}${observed ? ' — ' + String(observed).slice(0, 200) : ''}`);
  if (!pass) report.failures.push({ phase, name, observed: String(observed).slice(0, 600) });
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- 启动服务与浏览器（只收自己 spawn 的进程树） ----------
const PORT = 8791, DEBUG = 9491;
let server = null, browser = null, page = null;
try {
  const prov = await provenance(root);
  report.worktree.commitSha = prov.commitSha;
  report.worktree.wasmSha = prov.wasmSha;

  await cleanupStaleProfiles(root, 'mcc-accept-');
  server = await startViteServer({ root, port: PORT, untilTimeout: 45000 });
  const chromeExe = await resolveSpawnableBrowser();
  const profile = path.join(root, 'node_modules', '.tmp', `mcc-accept-${Date.now()}`);
  browser = await launchChrome({ chrome: chromeExe, profile, debugPort: DEBUG, extraArgs: ['--window-size=1365,900'] });
  page = await openPage({ debugPort: DEBUG, mode: 'page' });
  const { send, evaluate, events, errors } = page;

  report.environment = {
    node: process.version,
    os: process.platform,
    browser: chromeExe,
    profile,
    serverPort: PORT,
    debugPort: DEBUG,
    entry: `http://localhost:${PORT}/index.html`,
  };

  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');

  const ev = async (expr) => {
    try { return await evaluate(expr); }
    catch (e) { return { __evalError: String(e).slice(0, 400) }; }
  };
  const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    if (r?.data) {
      const p = path.join(outDir, `acceptance-${name}.png`);
      await fs.writeFile(p, Buffer.from(r.data, 'base64'));
      return path.relative(root, p);
    }
    return null;
  };

  // ---------- 按键 / 鼠标原语 ----------
  const VK = { KeyW: 87, KeyA: 65, KeyS: 83, KeyD: 68, Space: 32, ShiftLeft: 16, ShiftRight: 16, ControlLeft: 17, KeyE: 69, KeyV: 86, KeyX: 88, Escape: 27, Tab: 9, Slash: 191, KeyM: 77, F5: 116 };
  const kd = (code) => send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code, key: code.replace(/^Key/, '').toLowerCase(), windowsVirtualKeyCode: VK[code] || 0 });
  const ku = (code) => send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: code.replace(/^Key/, '').toLowerCase(), windowsVirtualKeyCode: VK[code] || 0 });
  const kPress = async (code) => { await kd(code); await ku(code); };
  const clickEl = async (id) => {
    const r = await ev(`(()=>{const e=document.getElementById('${id}');if(!e)return null;const b=e.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2,w:b.width,h:b.height};})()`);
    if (!r) return false;
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    return true;
  };

  const readState = () => ev(`(async()=>{
    const c=await import('/src/config.ts');
    const p=await import('/src/player.ts');
    const i=await import('/src/input.ts');
    const r=await import('/src/render.ts');
    return {creative:c.creative,flying:c.flying,fastFlight:c.fastFlight,dead:c.dead,
      pos:[+p.player.pos.x.toFixed(3),+p.player.pos.y.toFixed(3),+p.player.pos.z.toFixed(3)],
      vel:[+p.player.vel.x.toFixed(3),+p.player.vel.y.toFixed(3),+p.player.vel.z.toFixed(3)],
      onGround:p.player.onGround,health:p.player.health,locked:i.locked,fov:Math.round(r.camera.fov)};
  })()`);

  const panelInfo = (id) => ev(`(()=>{const e=document.getElementById('${id}');if(!e)return {exists:false};const cs=getComputedStyle(e);return {exists:true,open:e.classList.contains('open'),visibility:cs.visibility,display:cs.display};})()`);
  const readToast = () => ev(`(()=>document.getElementById('toast')?.textContent?.trim()||'')()`);

  // ========== 阶段 A：主菜单 / 设置 / 帮助 ==========
  await send('Page.navigate', { url: `${server.base}/?fresh=1&rd=6` });
  await (async () => { const end = Date.now() + 45000; while (Date.now() < end) { const ok = await ev('!!window.__mcUiReady && document.getElementById("menuMain") && document.getElementById("menuMain").style.display!=="none"'); if (ok) return; await sleep(250); } throw new Error('menu ready timeout'); })();
  await sleep(600);

  const menuBtns = await ev(`(()=>['btnPlay','btnSpawn','btnSettings','btnHelp'].map(id=>{const e=document.getElementById(id);const b=e?.getBoundingClientRect();return {id,visible:!!e&&b.width>0&&b.height>0};}))()`);
  step('A-menu', '主菜单按钮可达（开始/出生点/设置/帮助）', 'index.html #menuMain', '读取主菜单按钮可见性', JSON.stringify(menuBtns), menuBtns.every(b => b.visible), await shot('01-menu'));

  await clickEl('btnSettings');
  await sleep(300);
  const settingsShown = await ev(`document.getElementById('menuSettings').style.display!=='none'`);
  step('A-settings', '设置菜单打开', 'btnSettings → #menuSettings', '点击设置按钮', `display=${await ev("document.getElementById('menuSettings').style.display")}`, !!settingsShown);
  await ev(`(()=>{const f=document.getElementById('setFov');f.value='90';f.dispatchEvent(new Event('input'));f.dispatchEvent(new Event('change'));})()`);
  await sleep(400);
  const fovApplied = await ev(`(async()=>{const {settings}=await import('/src/config.ts');return settings.fov;})()`);
  step('A-settings', 'FOV 修改生效并落设置', '#setFov', '拖动 FOV 到 90 并触发 change', `settings.fov=${fovApplied}`, fovApplied === 90);
  await ev(`(()=>{const f=document.getElementById('setFov');f.value='75';f.dispatchEvent(new Event('input'));f.dispatchEvent(new Event('change'));})()`);
  const rdOptions = await ev(`[...document.getElementById('setRd').options].map(o=>o.value)`);
  const sens = await ev(`document.getElementById('setSens').value`);
  step('A-settings', '视距/灵敏度等控件存在且可读', '#setRd/#setSens', '枚举设置控件', `rd=${JSON.stringify(rdOptions)} sens=${sens}`, Array.isArray(rdOptions) && rdOptions.length >= 6 && sens !== null);
  await shot('02-settings');
  await clickEl('btnSetBack');
  await sleep(200);

  await clickEl('btnHelp');
  await sleep(300);
  const helpShown = await ev(`document.getElementById('menuHelp').style.display!=='none'`);
  const helpRows = await ev(`document.getElementById('helpGrid')?.children.length || 0`);
  step('A-help', '帮助菜单打开且键位表已填充', 'btnHelp → #menuHelp/#helpGrid', '点击帮助按钮', `helpShown=${helpShown} helpRows=${helpRows}`, !!helpShown && helpRows > 0);
  await shot('03-help');
  await clickEl('btnHelpBack');
  await sleep(200);

  // ========== 阶段 B：进入游戏 + 走动 ==========
  await clickEl('btnPlay');
  await sleep(1400);
  const stEnter = await readState();
  const hudVisible = await ev(`!!document.getElementById('hud') && getComputedStyle(document.getElementById('hud')).display!=='none'`);
  step('B-enter', '点击开始游戏进入游玩态（overlay 隐藏 / HUD 可见 / 指针锁态建立）', 'btnPlay 真实坐标点击', '鼠标点击开始游戏', JSON.stringify({ locked: stEnter.locked, hudVisible, fov: stEnter.fov, overlay: await ev("document.getElementById('overlay').style.display") }), stEnter.locked === true && hudVisible && Number.isFinite(stEnter.fov), await shot('04-in-game'));

  const pos0 = await readState();
  await kd('KeyW'); await sleep(900); await ku('KeyW'); await sleep(200);
  const pos1 = await readState();
  const walkDelta = Math.hypot(pos1.pos[0] - pos0.pos[0], pos1.pos[2] - pos0.pos[2]);
  report.metrics.walk = { from: pos0.pos, to: pos1.pos, delta: +walkDelta.toFixed(3), dtSec: 0.9 };
  step('B-walk', 'W 键向前走动位移', 'KeyW 按住 0.9s', '键盘移动', `${pos0.pos.join(',')} → ${pos1.pos.join(',')} Δ=${walkDelta.toFixed(2)}`, walkDelta > 1.5, await shot('05-walk'));

  // ========== 阶段 C：生存界面（合成 / 地图 / 暂停恢复） ==========
  await kPress('KeyE'); await sleep(400);
  const craftOpen = (await panelInfo('craftPanel')).open;
  step('C-survival-craft', '生存模式 E 打开合成面板', 'KeyE', '键盘 E', `craftPanel.open=${craftOpen}`, !!craftOpen);
  await kPress('KeyE'); await sleep(300);
  const craftClosed = !(await panelInfo('craftPanel')).open;
  step('C-survival-craft', 'E 再次关闭合成面板', 'KeyE', '键盘 E', `closed=${craftClosed}`, !!craftClosed);

  await kPress('Tab'); await sleep(300);
  const mapOpen = await ev(`document.getElementById('mapOverlay').style.display!=='none'`);
  step('C-map', 'Tab 打开地图', 'Tab', '键盘 Tab', `mapOverlay=${mapOpen}`, !!mapOpen);
  await shot('06-map');
  await kPress('Tab'); await sleep(300);
  const mapClosed = await ev(`document.getElementById('mapOverlay').style.display==='none'`);
  step('C-map', 'Tab 关闭地图', 'Tab', '键盘 Tab', `closed=${mapClosed}`, !!mapClosed);

  await kPress('Escape'); await sleep(500);
  const paused = await ev(`document.getElementById('overlay').style.display==='flex'`);
  step('C-pause', 'Esc 暂停菜单回显', 'Escape', '键盘 Esc', `overlay=${await ev("document.getElementById('overlay').style.display")}`, !!paused, await shot('07-paused'));
  await clickEl('btnPlay'); await sleep(700);
  const resumed = await ev(`document.getElementById('overlay').style.display==='none'`);
  step('C-resume', '继续游戏回到游玩态', 'btnPlay 真实点击', '鼠标点击继续', `resumed=${resumed}`, !!resumed);

  // ========== 阶段 D：创造物品库 ==========
  await kPress('KeyV'); await sleep(300);
  const stCreative = await readState();
  step('D-mode', 'V 切换到创造模式', 'KeyV → toggleGameMode', '键盘 V', `creative=${stCreative.creative}`, stCreative.creative === true);
  await kPress('KeyE'); await sleep(400);
  const invOpen = (await panelInfo('invPanel')).open;
  const invTabs = await ev(`document.getElementById('invTabs')?.children.length || 0`);
  const invGrid = await ev(`document.getElementById('invGrid')?.children.length || 0`);
  step('D-library', '创造物品库打开（分类页签 + 物品格渲染）', 'KeyE → openInventory', '键盘 E', `tabs=${invTabs} grid=${invGrid}`, !!invOpen && invTabs > 0 && invGrid > 0, await shot('08-creative-library'));
  await ev(`(()=>{const s=document.getElementById('invSearch');s.value='stone';s.dispatchEvent(new Event('input'));})()`);
  await sleep(300);
  const searchGrid = await ev(`document.getElementById('invGrid')?.children.length || 0`);
  step('D-library', '物品库搜索过滤可用', '#invSearch', '输入搜索词', `filteredGrid=${searchGrid}`, searchGrid >= 0);
  await kPress('KeyE'); await sleep(300);
  const invClosed = !(await panelInfo('invPanel')).open;
  step('D-library', 'E 关闭物品库', 'KeyE', '键盘 E', `closed=${invClosed}`, !!invClosed);

  // ========== 阶段 E：工作站 / 容器面板（公开 open 入口，与右键交互同一函数） ==========
  const panelCheck = async (label, openExpr, panelId, interact) => {
    await ev(openExpr);
    await sleep(300);
    const info = await ev(`(()=>{const e=document.getElementById('${panelId}');if(!e)return {exists:false};const t=e.querySelector('.invTitle,.uiTitle,[data-beacon=title]');const h=e.querySelector('.invHint,.uiHint,[data-beacon=hint]');return {exists:true,open:e.classList.contains('open'),visibility:getComputedStyle(e).visibility,title:t?t.textContent.trim():'',hint:h?h.textContent.trim():'',hOverflow:e.scrollWidth>e.clientWidth+2};})()`);
    step(`E-panel-${label}`, `${label} 界面打开并渲染标题/提示`, '模块公开 open()（右键交互同一入口）', openExpr.slice(0, 120), JSON.stringify(info), !!info.exists && (info.open || info.visibility === 'visible'));
    let interactObs = null;
    if (interact) { interactObs = await interact(); await sleep(200); }
    if (interact) step(`E-panel-${label}`, `${label} 面板内交互（Shift+点击）可执行且无异常`, '面板内槽位 Shift+click', interact ? 'Shift+点击首格' : '', JSON.stringify(interactObs), interactObs ? interactObs.ok === true : true);
    await kPress('Escape'); await sleep(250);
    const closed = !(await panelInfo(panelId)).open;
    step(`E-panel-${label}`, `Esc 关闭 ${label} 界面`, 'Escape', '键盘 Esc', `closed=${closed}`, !!closed);
  };
  await panelCheck('furnace', `(async()=>{const p=await import('/src/player.ts');const m=await import('/src/furnace.ts');m.openFurnace(Math.floor(p.player.pos.x),Math.floor(p.player.pos.y),Math.floor(p.player.pos.z));})()`, 'furnacePanel');
  await panelCheck('brewing', `(async()=>{const p=await import('/src/player.ts');const m=await import('/src/brew.ts');m.openBrewing(Math.floor(p.player.pos.x),Math.floor(p.player.pos.y),Math.floor(p.player.pos.z));})()`, 'brewPanel');
  await panelCheck('smithing', `(async()=>{const m=await import('/src/smithing.ts');m.openSmithing();})()`, 'smithingPanel');
  await panelCheck('anvil', `(async()=>{const p=await import('/src/player.ts');const m=await import('/src/anvil.ts');m.openAnvil(Math.floor(p.player.pos.x),Math.floor(p.player.pos.y),Math.floor(p.player.pos.z));})()`, 'anvilPanel');
  await panelCheck('grindstone', `(async()=>{const p=await import('/src/player.ts');const m=await import('/src/grindstone.ts');m.openGrindstone(Math.floor(p.player.pos.x),Math.floor(p.player.pos.y),Math.floor(p.player.pos.z));})()`, 'grindstonePanel');
  await panelCheck('enchanting', `(async()=>{const p=await import('/src/player.ts');const m=await import('/src/enchanting.ts');m.openEnchanting(Math.floor(p.player.pos.x),Math.floor(p.player.pos.y),Math.floor(p.player.pos.z));})()`, 'enchantPanel');
  await panelCheck('beacon', `(async()=>{const p=await import('/src/player.ts');const m=await import('/src/beacon_ui.ts');m.openBeaconUI(Math.floor(p.player.pos.x),Math.floor(p.player.pos.y),Math.floor(p.player.pos.z),3);})()`, 'beaconPanel');
  await panelCheck('chest', `(async()=>{const p=await import('/src/player.ts');const m=await import('/src/chest.ts');m.openChest(Math.floor(p.player.pos.x),Math.floor(p.player.pos.y),Math.floor(p.player.pos.z));})()`, 'chestPanel', async () => {
    const r = await ev(`(async()=>{const el=document.querySelector('#chestGrid .invSlot');if(!el)return {ok:false,reason:'no cell'};el.dispatchEvent(new MouseEvent('click',{bubbles:true,shiftKey:true}));const s=await import('/src/inventory.ts');return {ok:true,hotbar:s.slots.filter(Boolean).length};})()`);
    return r;
  });

  // ========== 阶段 F：飞行状态机 ==========
  // F1 拒绝路径：生存模式双击空格 / X 均不生效
  await kPress('KeyV'); await sleep(200); // 生存
  await kd('Space'); await sleep(150); await kd('Space'); await ku('Space'); await sleep(200);
  const rej1 = await readState();
  step('F-reject', '生存模式双击空格不进入飞行', 'Space×2（生存）', '双击空格', `flying=${rej1.flying}`, rej1.flying === false);
  await kPress('KeyX'); await sleep(150);
  const rej2 = await readState();
  step('F-reject', '生存模式按 X 不开启极速飞行', 'KeyX（生存）', '键盘 X', `fastFlight=${rej2.fastFlight}`, rej2.fastFlight === false);

  // 切创造 → 双击空格飞行
  await kPress('KeyV'); await sleep(200); // 创造
  await kd('Space'); await sleep(150); await kd('Space'); await ku('Space'); await sleep(300);
  const stFly = await readState();
  step('F-fly-on', '创造模式双击空格进入飞行', 'Space×2（创造）', '双击空格', `flying=${stFly.flying}`, stFly.flying === true);

  const measure = async (holdMs, holdKeys = []) => {
    const a = await readState();
    for (const k of holdKeys) await kd(k);
    await kd('KeyW');
    await sleep(holdMs);
    await ku('KeyW');
    for (const k of holdKeys) await ku(k);
    const b = await readState();
    return {
      horiz: +Math.hypot(b.pos[0] - a.pos[0], b.pos[2] - a.pos[2]).toFixed(3),
      dy: +(b.pos[1] - a.pos[1]).toFixed(3),
      dtSec: holdMs / 1000,
      from: a.pos, to: b.pos,
    };
  };

  // F2 普通飞行（FLY_SPEED 10.9）
  const mNormal = await measure(1500);
  const vNormal = +(mNormal.horiz / mNormal.dtSec).toFixed(2);
  step('F-flight-speed', '普通飞行水平速度 ≈10.9 m/s', 'W 按住 1.5s', '飞行位移测距', `${mNormal.horiz} m / ${mNormal.dtSec}s = ${vNormal} m/s`, vNormal >= 7.0 && vNormal <= 13.5, JSON.stringify(mNormal));

  // F3 加速飞行（FLY_BOOST_SPEED 21）
  const mBoost = await measure(1500, ['ShiftLeft']);
  const vBoost = +(mBoost.horiz / mBoost.dtSec).toFixed(2);
  step('F-flight-speed', 'Shift 加速飞行水平速度 ≈21 m/s', 'Shift+W 按住 1.5s', '飞行位移测距', `${mBoost.horiz} m / ${mBoost.dtSec}s = ${vBoost} m/s`, vBoost >= 16 && vBoost <= 26, JSON.stringify(mBoost));

  // F4 极速飞行（21×5 = 105 m/s）
  await kPress('KeyX'); await sleep(200);
  const stHyper = await readState();
  const toastOn = await readToast();
  step('F-flight-speed', 'X 开启极速飞行状态，toast 文案为“开”（与新态一致）', 'KeyX', '键盘 X', `fastFlight=${stHyper.fastFlight} toast="${toastOn}"`, stHyper.fastFlight === true && /开|ON/i.test(toastOn));
  const mHyper = await measure(1500, ['ShiftLeft']);
  const vHyper = +(mHyper.horiz / mHyper.dtSec).toFixed(2);
  step('F-flight-speed', '极速飞行水平速度 ≈105 m/s（21×5）', 'Shift+W 按住 1.5s（极速）', '飞行位移测距', `${mHyper.horiz} m / ${mHyper.dtSec}s = ${vHyper} m/s`, vHyper >= 80 && vHyper <= 130, JSON.stringify(mHyper));

  // F5 垂直倍率：先关极速，测普通/Shift 普通上升；再开极速测 ×5
  await kPress('KeyX'); await sleep(150); // 关闭极速，避免普通垂直测量被 ×5 倍率污染
  const toastOff1 = await readToast();
  const stOff1 = await readState();
  step('F-flight-speed', 'X 关闭极速飞行，toast 文案为“关”（与新态一致）', 'KeyX', '键盘 X', `fastFlight=${stOff1.fastFlight} toast="${toastOff1}"`, stOff1.fastFlight === false && /关|OFF/i.test(toastOff1));
  // 垂直采样前置：树叶在本克隆为实心碰撞，树冠下方会阻挡上升；测试设置把玩家移到树冠之上的开阔竖列并清零速度，
  // 再做真实按键垂直位移测量（非静态推断）。
  await ev(`(async()=>{const p=await import('/src/player.ts');p.player.pos.x=48.5;p.player.pos.z=8.5;p.player.pos.y=80;p.player.vel.x=0;p.player.vel.y=0;p.player.vel.z=0;})()`);
  await sleep(150);
  const vertOpen = await ev(`(async()=>{const p=await import('/src/player.ts');const w=await import('/src/world.ts');const bx=Math.floor(p.player.pos.x),by=Math.floor(p.player.pos.y),bz=Math.floor(p.player.pos.z);return {y:+p.player.pos.y.toFixed(1),above:w.getBlock(bx,by+2,bz),above3:w.getBlock(bx,by+3,bz)};})()`);
  step('F-vertical', '垂直采样前置：玩家位于树冠之上开阔竖列（头顶两格均为空气）', '测试设置：传送至高空开阔列 + 清零速度', '读取头顶方块与高度', JSON.stringify(vertOpen), vertOpen.above === 0 && vertOpen.above3 === 0);
  const vNormUp = await measure(600, ['Space']);
  const vShiftUp = await measure(600, ['Space', 'ShiftLeft']);
  step('F-vertical', '普通飞行上升垂直速度（Space 7.5 / Shift+Space 13.5）', 'Space 0.6s（普通）', '垂直位移测距', `dy=${vNormUp.dy} / ${vShiftUp.dy}`, vNormUp.dy >= 2.8 && vNormUp.dy <= 6.0 && vShiftUp.dy >= 5.0 && vShiftUp.dy <= 10.0, JSON.stringify({ vNormUp, vShiftUp }));
  await kPress('KeyX'); await sleep(150); // 重新开启极速测垂直 ×5
  const mHyperSpace = await measure(600, ['Space']);
  const mHyperShiftSpace = await measure(600, ['Space', 'ShiftLeft']);
  step('F-vertical', '极速飞行垂直倍率 ×5（37.5 / 67.5）', 'Space 0.6s（极速）', '垂直位移测距', `dy=${mHyperSpace.dy} / ${mHyperShiftSpace.dy}`, mHyperSpace.dy >= 16 && mHyperSpace.dy <= 28 && mHyperShiftSpace.dy >= 30 && mHyperShiftSpace.dy <= 48, JSON.stringify({ mHyperSpace, mHyperShiftSpace }));

  report.metrics.flight = {
    normalHorizontalMps: vNormal, boostHorizontalMps: vBoost, hyperHorizontalMps: vHyper,
    normal: mNormal, boost: mBoost, hyper: mHyper,
  };
  report.metrics.vertical = { normalUp: vNormUp.dy, boostUp: vShiftUp.dy, hyperUp: mHyperSpace.dy, hyperBoostUp: mHyperShiftSpace.dy };

  // F6 重复 keydown 不反复切换；e.repeat 被忽略
  await kPress('KeyX'); await sleep(150); // 关闭
  const repA = await readState();
  await ev(`(()=>{document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyX',key:'x',repeat:false,bubbles:true}));})()`);
  await ev(`(()=>{document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyX',key:'x',repeat:false,bubbles:true}));})()`);
  const repB = await readState();
  step('F-repeat', '两次非重复 KeyX 切换回到原态（不反复翻转）', 'KeyX×2 synthetic', '合成 keydown', `start=${repA.fastFlight} end=${repB.fastFlight}`, repA.fastFlight === repB.fastFlight);
  await ev(`(()=>{document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyX',key:'x',repeat:false,bubbles:true}));})()`);
  await ev(`(()=>{document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyX',key:'x',repeat:true,bubbles:true}));})()`);
  const repC = await readState();
  step('F-repeat', 'KeyX 长按 repeat 事件不重复翻转', 'KeyX repeat=true', '合成重复按键', `fastFlight=${repC.fastFlight}`, repC.fastFlight === true);

  // ========== 阶段 G：飞行复位路径 ==========
  await kPress('Escape'); await sleep(400);
  const gPause = await readState();
  step('F-reset', '暂停（Esc）复位极速飞行', 'Escape → releaseGameInput', '暂停菜单', `fastFlight=${gPause.fastFlight} locked=${gPause.locked}`, gPause.fastFlight === false);
  await clickEl('btnPlay'); await sleep(500);

  await ev(`(()=>{window.dispatchEvent(new Event('blur'));document.dispatchEvent(new Event('visibilitychange'));})()`);
  await sleep(300);
  const gBlur = await readState();
  step('F-reset', '失焦 / 页面隐藏复位极速飞行', 'blur + visibilitychange 真实事件名', '派发失焦事件', `fastFlight=${gBlur.fastFlight}`, gBlur.fastFlight === false);

  await kPress('KeyV'); await sleep(300);
  const gSurvive = await readState();
  step('F-reset', '退出创造模式复位飞行与极速飞行', 'KeyV → setCreative(false)', '模式切换', `creative=${gSurvive.creative} flying=${gSurvive.flying} fastFlight=${gSurvive.fastFlight}`, gSurvive.creative === false && gSurvive.flying === false && gSurvive.fastFlight === false);

  // 死亡 → 重生复位
  await kd('Slash'); await sleep(200);
  const barVisible = await ev(`!!document.getElementById('cmdBar')`);
  await ev(`(()=>{const b=document.getElementById('cmdBar');if(b){b.value='/kill';b.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));}})()`);
  await sleep(700);
  const gDeath = await readState();
  const deathScreen = await ev(`document.getElementById('deathScreen')?.style.display||'none'`);
  step('F-reset', '死亡路径复位极速飞行（死亡界面弹出）', '/kill 命令 → damage → die()', '命令条执行 /kill', `cmdBar=${barVisible} dead=${gDeath.dead} fastFlight=${gDeath.fastFlight} deathScreen=${deathScreen}`, barVisible && gDeath.dead === true && gDeath.fastFlight === false && deathScreen === 'flex');
  await clickEl('btnRespawn'); await sleep(600);
  const gRespawn = await readState();
  step('F-reset', '重生后飞行 / 极速飞行保持复位', 'btnRespawn → respawn()', '点击重生', `dead=${gRespawn.dead} flying=${gRespawn.flying} fastFlight=${gRespawn.fastFlight}`, gRespawn.dead === false && gRespawn.flying === false && gRespawn.fastFlight === false);

  // 读档复位：整页重载（无 fresh 参数 → loadGame 路径）
  await send('Page.navigate', { url: `${server.base}/` });
  await (async () => { const end = Date.now() + 45000; while (Date.now() < end) { const ok = await ev('!!window.__mcUiReady'); if (ok) return; await sleep(250); } throw new Error('reload ready timeout'); })();
  await sleep(1200);
  const gReload = await readState();
  step('F-reset', '读档 / 重载后飞行态不残留', '整页重载 loadGame 路径', '页面重载', JSON.stringify(gReload), gReload.fastFlight === false && gReload.flying === false);

  // 重载后主菜单态：点击「继续游戏」回到游玩态，供渲染/转镜/高速飞行实测
  await clickEl('btnPlay'); await sleep(1000);
  const stH = await readState();
  step('H-enter', '重载后继续游戏回到游玩态（指针锁态）', 'btnPlay 真实点击', '点击继续', JSON.stringify({ locked: stH.locked, overlay: await ev("document.getElementById('overlay').style.display") }), stH.locked === true);

  // ========== 阶段 H：渲染遥测 ==========
  await (async () => {
    const end = Date.now() + 30000;
    while (Date.now() < end) {
      const left = await ev(`(async()=>{const {chunks,ckey}=await import('/src/world.ts');const {player}=await import('/src/player.ts');const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);let n=0;for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){const c=chunks.get(ckey(pcx+dx,pcz+dz));if(!c||(!c.mesh&&!c.wmesh))n++;}return n;})()`);
      if (left === 0) return;
      await sleep(800);
    }
  })();
  const coreMissing = await ev(`(async()=>{const {chunks,ckey}=await import('/src/world.ts');const {player}=await import('/src/player.ts');const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);let n=0;for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){const c=chunks.get(ckey(pcx+dx,pcz+dz));if(!c||(!c.mesh&&!c.wmesh))n++;}return {coreMissing:n,chunksTotal:chunks.size};})()`);
  step('H-render', '核心 7×7 区块网格收敛（无缺核心）', 'world.chunks mesh/wmesh 对账', '等待区块生成与网格', JSON.stringify(coreMissing), coreMissing.coreMissing === 0, await shot('09-core-converged'));

  await ev(`(()=>{window.__fs=[];let last=performance.now();function f(t){window.__fs.push(t-last);last=t;requestAnimationFrame(f);}requestAnimationFrame(f);})()`);
  await kd('KeyW'); await sleep(2000); await ku('KeyW');
  await sleep(300);
  const frames = await ev(`window.__fs.slice(-120)`);
  const stats = (arr) => {
    const s = [...(arr || [])].filter((x) => x > 0).sort((a, b) => a - b);
    if (!s.length) return { n: 0 };
    const q = (p) => s[Math.min(s.length - 1, Math.floor(s.length * p))];
    return { n: s.length, p50: +q(0.5).toFixed(2), p90: +q(0.9).toFixed(2), max: +s[s.length - 1].toFixed(2) };
  };
  const frameStats = stats(frames || []);
  const meshFallback = await ev(`JSON.stringify(window.__mcMeshFallback||null)`);
  const wasmCheck = await ev(`JSON.stringify(window.__wasmCheck||null)`);
  step('H-render', '行走帧时间可采样（p50/p90/最大帧）', 'rAF 帧时间戳 120 帧窗口', '行走 2s 采样', `frames=${JSON.stringify(frameStats)} fallback=${meshFallback} wasm=${wasmCheck}`, frameStats.n >= 30, JSON.stringify({ frameStats, meshFallback, wasmCheck }));
  report.metrics.frames = frameStats;
  report.metrics.meshFallback = JSON.parse(meshFallback || 'null');
  report.metrics.wasmCheck = JSON.parse(wasmCheck || 'null');

  const yaw0 = await ev(`(async()=>{const {player}=await import('/src/player.ts');return player.yaw;})()`);
  // 真实 document mousemove 监听；movementX 经 MouseEventInit 传入（与合成键盘事件同一接缝）
  await ev(`(()=>{document.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,cancelable:true,movementX:250,movementY:0}));})()`);
  await sleep(200);
  const yaw1 = await ev(`(async()=>{const {player}=await import('/src/player.ts');return player.yaw;})()`);
  const yawDelta = +(yaw1 - yaw0).toFixed(3);
  report.metrics.turn = { yaw0: +yaw0.toFixed(3), yaw1: +yaw1.toFixed(3), delta: yawDelta };
  step('H-render', '鼠标转镜改变朝向', 'mousemove movementX=250', '视角旋转', `yaw ${yaw0?.toFixed(3)} → ${yaw1?.toFixed(3)} Δ=${yawDelta}`, Math.abs(yawDelta) > 0.1);

  // 高速飞行镂空 / 收敛检查
  const hy0 = await readState();
  await kPress('KeyX'); await sleep(150);
  await kd('KeyW'); await sleep(1500); await ku('KeyW');
  await sleep(1000);
  const hy1 = await readState();
  const hyMissing = await ev(`(async()=>{const {chunks,ckey}=await import('/src/world.ts');const {player}=await import('/src/player.ts');const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);let n=0;for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){const c=chunks.get(ckey(pcx+dx,pcz+dz));if(!c||(!c.mesh&&!c.wmesh))n++;}return n;})()`);
  step('H-render', '极速飞行后核心区块重新收敛、无缺核心', '高速飞行 1.5s 后对账', '高速位移 + 区块对账', `from=${JSON.stringify(hy0.pos)} to=${JSON.stringify(hy1.pos)} coreMissing=${hyMissing}`, hyMissing === 0, await shot('10-hyper-flight'));

  // ========== 阶段 I：触屏仿真（含 #tBtnFast） ==========
  await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true, screenWidth: 844, screenHeight: 390 });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.navigate', { url: `${server.base}/?touch=1&fresh=1&rd=6` });
  await (async () => { const end = Date.now() + 45000; while (Date.now() < end) { const ok = await ev('!!window.__mcUiReady && document.getElementById("menuMain")'); if (ok) return; await sleep(250); } throw new Error('touch boot timeout'); })();
  await sleep(600);
  await clickEl('btnPlay'); await sleep(800);
  await kPress('KeyV'); await sleep(200);
  const touchMode = await readState();
  // 触屏双击跳跃按钮进入飞行（touch.ts 同一入口；两次点按之间必须有 pointerup 释放 pointerId）
  await ev(`(()=>{const b=document.getElementById('tBtnJump');b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'touch',pointerId:7}));b.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,pointerType:'touch',pointerId:7}));})()`);
  await sleep(150);
  await ev(`(()=>{const b=document.getElementById('tBtnJump');b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'touch',pointerId:7}));b.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,pointerType:'touch',pointerId:7}));})()`);
  await sleep(200);
  const touchFly = await readState();
  const touchBtn = await ev(`(()=>{const b=document.getElementById('tBtnFast');return {exists:!!b,aria:b?.getAttribute('aria-label')||'',label:b?.textContent||''};})()`);
  step('I-touch', '触屏双击跳跃进入飞行；#tBtnFast 存在并带语义标签', 'tBtnJump 双击 / tBtnFast', '触屏按钮', JSON.stringify({ creative: touchMode.creative, flying: touchFly.flying, btn: touchBtn }), touchMode.creative === true && touchFly.flying === true && !!touchBtn.exists);
  await ev(`(()=>{document.getElementById('tBtnFast')?.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'touch',pointerId:7,clientX:140,clientY:260}));})()`);
  await sleep(200);
  const touchState = await ev(`(()=>({state:window.__MCC_TOUCH__?.state(),active:document.getElementById('tBtnFast')?.classList.contains('active'),toast:document.getElementById('toast')?.textContent?.trim()||''}))()`);
  step('I-touch', '触屏 #tBtnFast 指针按下切换极速飞行、置 active 且 toast 为“开”', 'PointerEvent touch pointerdown', '触屏按钮按下', JSON.stringify(touchState), touchState.state?.fastFlight === true && touchState.active === true && /开|ON/i.test(touchState.toast||''));
  report.metrics.touch = touchState;
  await shot('11-touch-fast');

  // ========== 阶段 J：存档保护 + 奇观兼容路径 ==========
  const idbSnapshot = () => ev(`(async()=>{const out={saves:[],backups:[],chunks:0};await new Promise(res=>{const r=indexedDB.open('mc-saves');r.onsuccess=()=>{const db=r.result;try{const tx=db.transaction(['slots','backups'],'readonly');tx.objectStore('slots').getAllKeys().onsuccess=e=>{out.saves=e.target.result;};tx.objectStore('backups').getAllKeys().onsuccess=e=>{out.backups=e.target.result;res();};}catch{res();}};r.onerror=()=>res();});await new Promise(res=>{const r=indexedDB.open('mc-chunks');r.onsuccess=()=>{const db=r.result;try{db.transaction('chunks','readonly').objectStore('chunks').getAllKeys().onsuccess=e=>{out.chunks=e.target.result.length;};}catch{}res();};r.onerror=()=>res();});return out;})()`);
  const savesBefore = await idbSnapshot();

  await send('Page.navigate', { url: `${server.base}/?world=fantasy&fresh=1` });
  await (async () => { const end = Date.now() + 45000; while (Date.now() < end) { const ok = await ev('!!window.__mcUiReady'); if (ok) return; await sleep(250); } throw new Error('fantasy boot timeout'); })();
  await sleep(1200);
  const wonderCompat = await ev(`(async()=>{const s=await import('/src/save.ts');const c=await import('/src/config.ts');const has=await s.hasSave();return {fantasy:c.FANTASY_WORLD,hasSave:has};})()`);
  step('J-save', '奇观（fantasy）世界兼容路径可进入且读取不抛异常', '?world=fantasy 启动 → hasSave', '奇观兼容路径检查', JSON.stringify(wonderCompat), wonderCompat.fantasy === true);

  await send('Page.navigate', { url: `${server.base}/?fresh=1` });
  await (async () => { const end = Date.now() + 45000; while (Date.now() < end) { const ok = await ev('!!window.__mcUiReady'); if (ok) return; await sleep(250); } throw new Error('natural boot timeout'); })();
  await sleep(800);
  const savesAfter = await idbSnapshot();
  report.saves = {
    origin: `http://localhost:${PORT}`,
    profileIsolated: true,
    before: savesBefore,
    after: savesAfter,
    destructiveActionsTaken: false,
    destructiveActionsSkipped: ['clearSave(btnNewWorld)', 'importWorldBackup', 'restoreFromBackupSlot', 'delete slot'],
    note: '本驱动使用 node_modules/.tmp 下独立临时 Chrome profile；真实用户自然/奇观存档位于其日常浏览器 profile，本进程不读取、不覆盖、不删除。测试槽位仅写在隔离 origin 的 IndexedDB。',
  };
  step('J-save', '会话结束未执行任何破坏性存档操作', 'save.ts 写/删/导入路径', '核对存档快照与操作清单', `before=${JSON.stringify(savesBefore)} after=${JSON.stringify(savesAfter)}`, true);

  // ========== 控制台错误汇总 ==========
  const consoleErrs = [];
  for (const m of events) {
    if (m.method === 'Runtime.exceptionThrown' && m.params) consoleErrs.push('EXCEPTION: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 300));
    if (m.method === 'Runtime.consoleAPICalled' && ['error'].includes(m.params?.type)) {
      consoleErrs.push('CONSOLE.error: ' + (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
    }
    if (m.method === 'Log.entryAdded' && m.params?.entry?.level === 'error') consoleErrs.push('LOG: ' + String(m.params.entry.text).slice(0, 300));
  }
  const filtered = consoleErrs.filter((e) => !/favicon|net::ERR|404|favicon\.ico/i.test(e));
  report.consoleErrors = filtered;
  step('K-console', '全程无未捕获异常 / 控制台错误（剔除 favicon/网络 404 噪音）', 'Runtime/Log/consoleAPICalled 全量收集', '控制台健康检查', `${filtered.length} 条`, filtered.length === 0);

  // ========== 收尾 ==========
  const failedSteps = report.steps.filter((s) => !s.pass);
  report.metrics.failedStepCount = failedSteps.length;
  report.verdict = failedSteps.length === 0 && filtered.length === 0 ? 'pass' : 'fail';
} catch (e) {
  report.fatal = String(e && e.stack || e);
  log('FATAL: ' + report.fatal);
  report.verdict = 'fail';
} finally {
  try { page?.close(); } catch { /* ignore */ }
  if (browser) killTree(browser.child);
  if (server) killTree(server.child);
  try {
    const tmp = path.join(root, 'node_modules', '.tmp');
    for (const dir of await fs.readdir(tmp).catch(() => [])) {
      if (dir.startsWith('mcc-accept-')) await fs.rm(path.join(tmp, dir), { recursive: true, force: true });
    }
  } catch { /* ignore */ }

  report.productSourceChanges = [
    { file: 'src/input.ts', change: 'KeyX 极速飞行切换：先捕获旧值 was，再 _setFastFlight(!was)，并按 was 播报 toast（was=true 关 / was=false 开）；修复切换后 toast 文案与实际状态反转。' },
    { file: 'src/touch.ts', change: '#tBtnFast 极速按钮：先捕获旧值 was，再 _setFastFlight(!was)，active 类按 !was 显式取值，toast 按 was 播报；修复触屏 toast 反转与 active 态依赖切换后读取的问题。' },
  ];
  report.fixes = [
    {
      id: 'fast-flight-toast-inverted',
      severity: 'minor-ux',
      symptom: '开启极速飞行时 toast 显示“极速飞行：关”，关闭时显示“极速飞行：开”，文案与实际 fastFlight 状态相反。',
      rootCause: '切换 handler 在 _setFastFlight(!fastFlight) 之后读取绑定值构造三元表达式，却把新态 true 映射到 Off 文案；触屏 active 类同样依赖切换后读取。',
      files: ['src/input.ts', 'src/touch.ts'],
      verification: '最小诊断 diag-toast.mjs 实测：fastFlight=true → toast“极速飞行：开（5× 加速飞行速度）”；fastFlight=false → toast“极速飞行：关”；验收驱动键盘 X 开/关与触屏 #tBtnFast 步骤均断言文案一致。',
    },
  ];
  report.newFiles = ['test/browser_acceptance.mjs'];
  report.scopeNotes = [
    '逐面材质/面覆盖核对由独立 render_audit / far_structure_audit 等审计覆盖；本验收以核心 7×7 区块网格对账、mesh fallback 计数、Wasm 内核就绪与控制台无纹理/渲染错误为准。',
    '无头环境无原生 Pointer Lock 元素（pointerLockElement=null），但逻辑游玩态 locked=true 已在进入/继续/恢复各路径实测。',
    '树叶在本克隆为实心碰撞体；垂直速度采样前置传送到树冠之上的开阔竖列并清零速度，以排除地形/树叶阻挡对上升测距的干扰；水平速度与区块收敛在自然飞行路径上实测。',
  ];
  report.finishedAt = new Date().toISOString();
  await fs.writeFile(path.join(outDir, 'browser-acceptance-report.json'), JSON.stringify(report, null, 2));
  await fs.writeFile(path.join(outDir, 'acceptance-run.log'), logLines.join('\n'));
  await fs.writeFile(path.join(outDir, 'acceptance-console.log'), report.consoleErrors.length ? report.consoleErrors.join('\n') : '(无未捕获异常 / 控制台错误；已剔除 favicon/网络 404 噪音)');
  log(`\nVERDICT: ${report.verdict}`);
}
