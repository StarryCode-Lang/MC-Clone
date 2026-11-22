// 模式按钮视口自适应审计（verify:full 的浏览器类串行步骤）
// 自起 vite + 自起 Chrome，只结束自己 spawn 的进程；9 组视口逐一量测按钮 rect。
// 硬约束：不出视口、不压住指南针/状态条/快捷栏/经验条/触屏按钮。
// 软约束：F3 debug 文本仅在极矮窗口（vh<=300）允许重叠。
import { spawn } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { resolveSpawnableBrowser } from './browser_path.mjs';

const root = path.resolve('.');
const PORT = 8769, DEBUG = 9449;
const pause = ms => new Promise(r => setTimeout(r, ms));
const chrome = await resolveSpawnableBrowser();
const profile = path.join(root, 'node_modules/.tmp', 'mode-btn-audit-' + Date.now());
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'],
  { cwd: root, stdio: 'ignore', windowsHide: true });
let browser;
const killOwn = () => { try { browser?.kill(); } catch {} try { server.kill(); } catch {} };
async function until(fn, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { const r = await fn(); if (r) return r; } catch {} await pause(200); }
  throw Error('timeout');
}
try {
  await until(async () => (await fetch(`http://localhost:${PORT}`)).ok);
  browser = spawn(chrome, [
    '--headless=new', '--no-proxy-server', `--user-data-dir=${profile}`,
    `--remote-debugging-port=${DEBUG}`, '--no-first-run', '--enable-unsafe-swiftshader',
    '--use-angle=d3d11', '--window-size=1280,720', 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  const pages = await until(async () => {
    const p = await (await fetch(`http://localhost:${DEBUG}/json`)).json();
    return p.find(x => x.type === 'page' && x.url === 'about:blank') || p.find(x => x.type === 'page');
  });
  const ws = new WebSocket(pages.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise(res => {
    const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params }));
  });
  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails));
    return r.result?.result?.value;
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.navigate', { url: `http://localhost:${PORT}/?fresh=1` });
  await until(async () => await evaluate("typeof globalThis.__mcLayoutModeButton === 'function'"), 30000);
  await pause(500);

  const sizes = [
    [1920, 1080], [1365, 900], [1280, 720], [1024, 600], [800, 600],
    [640, 480], [480, 800], [360, 640], [1024, 360], [320, 240],
  ];
  const rects = [];
  for (const [w, h] of sizes) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await pause(220);                       // 让 resize 事件 + rAF 布局跑完
    await evaluate('globalThis.__mcLayoutModeButton?.()');
    const d = await evaluate(`(()=>{
      const el=document.getElementById('btnMode');
      const r=id=>{const e=document.getElementById(id);if(!e)return null;const b=e.getBoundingClientRect();
        return {l:b.left,t:b.top,r:b.right,b:b.bottom,w:b.width,h:b.height};};
      const ov=(a,b)=>a&&b&&a.l<b.r&&a.r>b.l&&a.t<b.b&&a.b>b.t;
      const m=r('btnMode');
      const hidden=!el||el.offsetParent===null;
      const dbg=globalThis.__mcLayoutDebug;
      return {vw:innerWidth,vh:innerHeight,hidden,mode:m,dbg,
        inView:!!m&&m.l>=0&&m.t>=0&&m.r<=innerWidth&&m.b<=innerHeight,
        compass:ov(m,r('compassWrap')),status:ov(m,r('status')),hotbar:ov(m,r('hotbar')),
        xp:ov(m,r('xpBar')),debug:ov(m,r('debug')),
        tMode:ov(m,r('tBtnMode')),tPause:ov(m,r('tBtnPause')),tInv:ov(m,r('tBtnInventory')),
        text:el?el.textContent:''};
    })()`);
    assert.equal(d.vw, w, `视口宽 ${w}`);
    assert.equal(d.vh, h, `视口高 ${h}`);
    assert.ok(d.dbg && typeof d.dbg.chosen === 'number', `${w}x${h} 布局函数已执行`);
    assert.equal(d.dbg.vw, w, `${w}x${h} resize 触发了重排（非陈旧尺寸）`);
    const touchCapable = d.hidden; // 触屏下 HUD 按钮由 CSS 隐藏，改查触屏按钮
    if (touchCapable) {
      const t = await evaluate(`(()=>{const e=document.getElementById('tBtnMode');if(!e)return null;const b=e.getBoundingClientRect();
        return {l:b.left,t:b.top,r:b.right,b:b.bottom}})()`);
      assert.ok(t && t.l >= 0 && t.t >= 0 && t.r <= w && t.b <= h, `${w}x${h} 触屏按钮在视口内`);
    } else {
      assert.ok(d.inView, `${w}x${h} 按钮完全在视口内 ${JSON.stringify(d.mode)}`);
      assert.ok(!d.compass, `${w}x${h} 不遮挡指南针`);
      assert.ok(!d.status, `${w}x${h} 不遮挡状态条`);
      assert.ok(!d.hotbar, `${w}x${h} 不遮挡快捷栏`);
      assert.ok(!d.xp, `${w}x${h} 不遮挡经验条`);
      assert.ok(!d.tMode && !d.tPause && !d.tInv, `${w}x${h} 不遮挡触屏按钮`);
      if (h > 300) assert.ok(!d.debug, `${w}x${h} 不遮挡 F3 文本`);
      assert.ok(/生存|创造/.test(d.text), `${w}x${h} 按钮文字仍可读`);
    }
    rects.push({ w, h, top: d.mode?.t, left: d.mode?.l, width: d.mode?.w, chosen: d.dbg.chosen });
    console.log(`  ${w}x${h}: anchor=${d.dbg.chosen} pos=(${Math.round(d.mode?.l ?? -1)},${Math.round(d.mode?.t ?? -1)}) size=${Math.round(d.mode?.w ?? 0)}x${Math.round(d.mode?.h ?? 0)} OK`);
  }
  // 布局确实随窗口变化（不是写死一个位置）
  assert.notDeepEqual(
    { top: rects[0].top, left: rects[0].left, width: rects[0].width },
    { top: rects.at(-1).top, left: rects.at(-1).left, width: rects.at(-1).width },
    '最大/最小窗口下按钮位置与尺寸不同（真实自适应）');
  assert.ok(rects.some(r => r.chosen > 0), '至少有一个窗口触发了备选锚点');
  ws.close();
  killOwn();
  console.log(`MODE BUTTON LAYOUT AUDIT: PASS (${sizes.length} viewports)`);
} catch (e) {
  killOwn();
  console.error('MODE BUTTON LAYOUT AUDIT: FAIL', e && e.message || e);
  process.exit(1);
}
