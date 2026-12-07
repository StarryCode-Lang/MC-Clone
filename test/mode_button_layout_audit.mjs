// 模式按钮视口自适应审计（verify:full 的浏览器类串行步骤）
// 硬约束：不出视口、不压住指南针/状态条/快捷栏/经验条/触屏按钮。
// 软约束：F3 debug 文本仅在极矮窗口（vh<=300）允许重叠。
//
// 编排装配抽到 test/_browser_harness.mjs（withBrowser）：浏览器发现 / vite dev server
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
    await send('Page.navigate', { url: `${ctx.base}/?fresh=1` });
    await ctx.until(async () => await evaluate("typeof globalThis.__mcLayoutModeButton === 'function'"), 30000);
    await pause(500);

    const sizes = [
      [1920, 1080], [1365, 900], [1280, 720], [1024, 600], [800, 600],
      [640, 480], [480, 800], [360, 640], [1024, 360], [320, 240],
      // 真机宽度：iPhone SE/8 一代（375×667）、iPhone 14（390×844）、常见 Android（412×915）
      [375, 667], [390, 844], [412, 915],
    ];
    const rects = [];
    let touchBranchRuns = 0; // 触屏分支实际执行次数（此前 13 视口全 mobile:false → 该分支一次都没跑过）
    for (const [w, h] of sizes) {
      // 触屏视口必须真的模拟触屏：mobile:true + 触摸事件开启，CSS 的 (pointer: coarse) 才会命中，
      // 触屏按钮组才会显示 —— 否则下面的 touchCapable 分支永远走不到。
      const touch = h <= 480 || w <= 480;
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: touch });
      await send('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: touch ? 5 : 0 });
      await send('Emulation.setEmitTouchEventsForMouse', { enabled: touch, configuration: touch ? 'mobile' : 'desktop' });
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
        touchBranchRuns++;
        const t = await evaluate(`(()=>{const e=document.getElementById('tBtnMode');if(!e)return null;const b=e.getBoundingClientRect();
          return {l:b.left,t:b.top,r:b.right,b:b.bottom}})()`);
        // 触屏按钮必须存在（此前 !null 恒真 → 元素缺失也算通过）
        assert.ok(t, `${w}x${h} 触屏模式按钮存在`);
        assert.ok(t.l >= 0 && t.t >= 0 && t.r <= w && t.b <= h, `${w}x${h} 触屏按钮在视口内`);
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
    // 触屏分支必须真的被执行过（否则触屏布局等于零覆盖）
    assert.ok(touchBranchRuns > 0, `触屏视口分支至少执行一次（实际 ${touchBranchRuns} 次）`);
    // 布局确实随窗口变化（不是写死一个位置）
    assert.notDeepEqual(
      { top: rects[0].top, left: rects[0].left, width: rects[0].width },
      { top: rects.at(-1).top, left: rects.at(-1).left, width: rects.at(-1).width },
      '最大/最小窗口下按钮位置与尺寸不同（真实自适应）');
    assert.ok(rects.some(r => r.chosen > 0), '至少有一个窗口触发了备选锚点');
    console.log(`MODE BUTTON LAYOUT AUDIT: PASS (${sizes.length} viewports)`);
  });
} catch (e) {
  console.error('MODE BUTTON LAYOUT AUDIT: FAIL', e && e.message || e);
  process.exit(1);
}
