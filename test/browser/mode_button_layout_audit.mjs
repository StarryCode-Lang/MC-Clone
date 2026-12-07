// 模式按钮视口自适应审计（verify:full 的浏览器类串行步骤）
// 硬约束：不出视口、不压住指南针/状态条/快捷栏/经验条/触屏按钮。
// 软约束：F3 debug 文本仅在极矮窗口（vh<=300）允许重叠。
//
// 编排装配抽到 test/browser/_browser_harness.mjs（withBrowser）：浏览器发现 / vite dev server
// 起停 / Chrome 启动参数 / CDP 连接 / pause / until / 定向收尾都走共享实现；
// 多标签编排时（verify:full 共用一个 Chrome + 一个 vite）由环境变量传入外部实例。
// 断言、产物、退出码与改造前完全一致。
import path from 'node:path';
import assert from 'node:assert/strict';
import { withBrowser } from './_browser_harness.mjs';

const root = path.resolve('.');
const PORT = 8769, DEBUG = 9449;

// 多标签编排：外部已起好 server / Chrome 时用环境变量传入（本脚本在其中开一个新标签页）。
const sharedServerPort = Number.parseInt(process.env.MCC_AUDIT_SERVER_PORT || '', 10);
const sharedDebugPort = Number.parseInt(process.env.MCC_AUDIT_DEBUG_PORT || '', 10);
const effectiveBase = sharedServerPort ? `http://localhost:${sharedServerPort}` : `http://localhost:${PORT}`;

try {
  await withBrowser({
    root,
    port: sharedServerPort || PORT,
    debug: sharedDebugPort || DEBUG,
    profile: path.join(root, 'node_modules/.tmp', 'mode-btn-audit-' + Date.now()),
    profilePrefix: 'mode-btn-audit-',
    extraChromeArgs: ['--use-angle=d3d11', '--window-size=1280,720'],
    untilTimeout: 30000,
    untilInterval: 200,
    server: sharedServerPort ? { child: null, port: sharedServerPort, base: effectiveBase } : undefined,
    browser: sharedDebugPort ? { child: null, debugPort: sharedDebugPort, exe: null, profile: null } : undefined,
  }, async (ctx) => {
    const { send, evaluate, pause } = ctx;
    await send('Runtime.enable'); await send('Page.enable');

    const sizes = [
      [1920, 1080], [1365, 900], [1280, 720], [1024, 600], [800, 600],
      [640, 480], [480, 800], [360, 640], [1024, 360], [320, 240],
      // 真机宽度：iPhone SE/8 一代（375×667）、iPhone 14（390×844）、常见 Android（412×915）
      [375, 667], [390, 844], [412, 915],
    ];
    const rects = [];
    let touchBranchRuns = 0;
    let pageTouch;
    for (const [w, h] of sizes) {
      // 触屏视口必须真的模拟触屏：mobile:true + 触摸事件开启，CSS 的 (pointer: coarse) 才会命中，
      // 触屏按钮组才会显示 —— 否则下面的 touchCapable 分支永远走不到。
      const touch = h <= 480 || w <= 480;
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: touch });
      await send('Emulation.setTouchEmulationEnabled', touch
        ? { enabled: true, maxTouchPoints: 5 }
        : { enabled: false });
      await send('Emulation.setEmitTouchEventsForMouse', { enabled: touch, configuration: touch ? 'mobile' : 'desktop' });
      // 输入设备能力在页面启动时检测，布局则应响应同一模式下的窗口调整。
      if (pageTouch !== touch) {
        await send('Page.navigate', { url: `${ctx.base}/?fresh=1&touchpreview=${touch ? 1 : 0}` });
        await ctx.until(() => evaluate("typeof window.GAME === 'object' && typeof globalThis.__mcLayoutModeButton === 'function'"));
        await evaluate("document.getElementById('btnPlay').click()");
        await ctx.until(() => evaluate("document.documentElement.dataset.uiMode === 'playing'"));
        pageTouch = touch;
      }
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
      assert.equal(d.hidden, touch, `${w}x${h} 模式按钮对应当前输入设备`);
      if (touch && h > w) {
        const state = await evaluate(`(() => {
          const visible = id => document.getElementById(id)?.getClientRects().length > 0;
          return { rotate: visible('touchRotate'), button: visible('tBtnMode') };
        })()`);
        assert.deepEqual(state, { rotate: true, button: false }, `${w}x${h} 竖屏显示横屏提示`);
      } else if (touch) {
        touchBranchRuns++;
        const t = await evaluate(`(()=>{const e=document.getElementById('tBtnMode');if(!e)return null;const b=e.getBoundingClientRect();
          return {l:b.left,t:b.top,r:b.right,b:b.bottom,w:b.width,h:b.height}})()`);
        // 触屏按钮必须存在（此前 !null 恒真 → 元素缺失也算通过）
        assert.ok(t && t.w > 0 && t.h > 0, `${w}x${h} 触屏模式按钮可见`);
        assert.ok(t.l >= 0 && t.t >= 0 && t.r <= w && t.b <= h, `${w}x${h} 触屏按钮在视口内`);
      } else {
        assert.ok(d.dbg && typeof d.dbg.chosen === 'number', `${w}x${h} 布局函数已执行`);
        assert.equal(d.dbg.vw, w, `${w}x${h} resize 触发了重排（非陈旧尺寸）`);
        assert.ok(d.inView, `${w}x${h} 按钮完全在视口内 ${JSON.stringify(d.mode)}`);
        assert.ok(!d.compass, `${w}x${h} 不遮挡指南针`);
        assert.ok(!d.status, `${w}x${h} 不遮挡状态条`);
        assert.ok(!d.hotbar, `${w}x${h} 不遮挡快捷栏`);
        assert.ok(!d.xp, `${w}x${h} 不遮挡经验条`);
        assert.ok(!d.tMode && !d.tPause && !d.tInv, `${w}x${h} 不遮挡触屏按钮`);
        if (h > 300) assert.ok(!d.debug, `${w}x${h} 不遮挡 F3 文本`);
        assert.ok(/生存|创造/.test(d.text), `${w}x${h} 按钮文字仍可读`);
        rects.push({ top: d.mode.t, left: d.mode.l, width: d.mode.w });
      }
      console.log(`  ${w}x${h}: ${touch ? (h > w ? '横屏提示' : '触屏按钮') : `桌面按钮 anchor=${d.dbg.chosen}`} OK`);
    }
    // 触屏分支必须真的被执行过（否则触屏布局等于零覆盖）
    assert.ok(touchBranchRuns > 0, `触屏视口分支至少执行一次（实际 ${touchBranchRuns} 次）`);
    // 布局确实随窗口变化（不是写死一个位置）
    assert.notDeepEqual(rects[0], rects.at(-1), '桌面窗口缩放后按钮位置或尺寸应变化');
    console.log(`MODE BUTTON LAYOUT AUDIT: PASS (${sizes.length} viewports)`);
  });
} catch (e) {
  console.error('MODE BUTTON LAYOUT AUDIT: FAIL', e && e.message || e);
  process.exit(1);
}
