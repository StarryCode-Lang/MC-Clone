// 窄屏布局审计（375 / 390 / 412 CSS px）
//
// 目的：补上 docs/perf-optimization.md 末节记录的缺口 —— 「375px 真机未实测」。
// 既有 mode_button_layout_audit.mjs 只检查「模式按钮」一个元素在 10 组视口下不出界；
// 本脚本把窄屏的完整界面契约固化成可重复执行的断言：
//
//   ① 页面无横向滚动（documentElement/body 的 scrollWidth 不超过视口宽）
//   ② 所有面板（设置 / 帮助 / 创造库 / 配方书 / 交易 / 锻造 / 地图 / 箱子 / 熔炉 / 合成器 …）
//      打开时整体在视口内，且面板内部没有横向滚动（内容宽度不超过面板宽度）
//   ③ HUD 元素（#status / #xpBar / #hotbar / #compassWrap / #debug / 模式钮）
//      互不重叠、不出界
//   ④ 触控热区 ≥ 44px（触屏模式下的 .tbtn / 面板按钮）
//
// 编排复用 test/_browser_harness.mjs（withBrowser：vite dev server + Chrome + CDP）。
// 断言失败时逐条打印（元素 / 视口 / 现象），最后统一退出码 1。
import path from 'node:path';
import fs from 'node:fs';
import { withBrowser } from './_browser_harness.mjs';

const root = path.resolve('.');
const PORT = 8771, DEBUG = 9451;
const OUT_DIR = path.join(root, 'test', 'artifacts', 'narrow');

// 多标签编排：外部已起好 server / Chrome 时用环境变量传入（本脚本在其中开一个新标签页）。
const sharedServerPort = Number.parseInt(process.env.MCC_AUDIT_SERVER_PORT || '', 10);
const sharedDebugPort = Number.parseInt(process.env.MCC_AUDIT_DEBUG_PORT || '', 10);
const effectiveBase = sharedServerPort ? `http://localhost:${sharedServerPort}` : `http://localhost:${PORT}`;

/* ---------- 视口表 ---------- */
// 375×667：iPhone SE / 8 一代（最窄的常见真机宽度）
// 390×844：iPhone 14
// 412×915：常见 Android（Pixel 系）
const PHONE_PORTRAIT = [
  { w: 375, h: 667, name: 'iphone-se' },
  { w: 390, h: 844, name: 'iphone-14' },
  { w: 412, h: 915, name: 'android-412' },
];
// 触屏模式游戏强制横屏（竖屏显示旋转提示门），因此触控热区在横屏下核对。
const PHONE_LANDSCAPE = [
  { w: 667, h: 375, name: 'iphone-se-ls' },
  { w: 844, h: 390, name: 'iphone-14-ls' },
];

/* ---------- 页面内探针 ---------- */
const INSTALL_PROBE = `(() => {
  const vis = (el) => {
    if (!el || !(el instanceof Element)) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const b = el.getBoundingClientRect();
    return b.width > 0.5 && b.height > 0.5;
  };
  const sig = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const cn = (el.getAttribute && el.getAttribute('class')) || '';
    if (cn) s += '.' + cn.trim().split(/\\s+/).join('.');
    return s;
  };
  const rect = (el) => {
    const b = el.getBoundingClientRect();
    return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
  };
  const ownText = (el) => {
    let s = '';
    for (const n of el.childNodes) if (n.nodeType === 3) s += n.textContent;
    return s.trim();
  };
  window.__narrow = {
    vis, sig, rect,
    scroll: () => ({
      vw: innerWidth, vh: innerHeight,
      docSW: document.documentElement.scrollWidth, bodySW: document.body.scrollWidth,
      docCW: document.documentElement.clientWidth, bodyCW: document.body.clientWidth,
    }),
    // 面板：整体矩形 + 内部横向溢出 + 越界子元素 + 文字截断
    panel: (id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const cs = getComputedStyle(el);
      // 只看 display/visibility：opacity 是 .uiPanel 淡入过渡的中间值，
      // 早测一帧会把「已打开」误判成「未显示」。
      const shown = cs.display !== 'none' && cs.visibility !== 'hidden';
      const out = { id, shown, rect: rect(el), scrollW: el.scrollWidth, clientW: el.clientWidth, over: [], clipped: [] };
      if (!shown) return out;
      for (const c of el.querySelectorAll('*')) {
        if (!vis(c)) continue;
        const cr = rect(c);
        if (cr.l < -0.5 || cr.r > innerWidth + 0.5) {
          out.over.push({ sel: sig(c), l: Math.round(cr.l), r: Math.round(cr.r), w: Math.round(cr.w) });
          if (out.over.length > 14) break;
        }
      }
      // 文字被截断：内容宽度 > 可见宽度且不换行（nowrap/pre）
      for (const c of el.querySelectorAll('*')) {
        if (!vis(c)) continue;
        if (!ownText(c)) continue;
        const cs2 = getComputedStyle(c);
        const nowrap = cs2.whiteSpace === 'nowrap' || cs2.whiteSpace === 'pre';
        const clipped = cs2.overflowX === 'hidden' || cs2.overflowX === 'clip';
        if ((nowrap || clipped) && c.scrollWidth > c.clientWidth + 1) {
          out.clipped.push({ sel: sig(c), text: ownText(c).slice(0, 28), sw: c.scrollWidth, cw: c.clientWidth });
          if (out.clipped.length > 8) break;
        }
      }
      return out;
    },
    // HUD 元素矩形
    hud: () => {
      const ids = ['status', 'xpBar', 'hotbar', 'compassWrap', 'debug', 'btnMode', 'tooltip'];
      const out = {};
      for (const id of ids) {
        const el = document.getElementById(id);
        out[id] = (el && vis(el)) ? rect(el) : null;
      }
      const hb = document.getElementById('hotbar');
      out.hotbarSlots = hb ? hb.children.length : 0;
      out.hotbarSlot = hb && hb.firstElementChild && vis(hb.firstElementChild) ? rect(hb.firstElementChild) : null;
      return out;
    },
    // 触控热区：.tbtn / #touchModalClose / 面板内 .uiBtn
    // reach：垂直方向是否「可达」—— 元素在首屏之外但存在可纵向滚动的祖先时算可达
    //（面板内容比视口高时面板自带 overflow:auto，按钮在滚动区下方是正常形态）；
    // 水平方向永远必须在视口内（横向滚动无法用竖向滚动替代，属布局缺陷）。
    touchZones: () => {
      const out = [];
      const scrollParent = (el) => {
        let p = el.parentElement;
        while (p && p !== document.body && p !== document.documentElement) {
          const cs = getComputedStyle(p);
          if (/auto|scroll/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 1) return p;
          p = p.parentElement;
        }
        return null;
      };
      const push = (el, kind) => {
        const r = rect(el);
        const sp = scrollParent(el);
        out.push({ kind, id: el.id || '', cls: (el.getAttribute('class') || ''), sel: sig(el),
          w: Math.round(r.w * 10) / 10, h: Math.round(r.h * 10) / 10,
          l: Math.round(r.l), t: Math.round(r.t), r: Math.round(r.r), b: Math.round(r.b),
          vScroll: !!sp });
      };
      for (const el of document.querySelectorAll('.tbtn')) if (vis(el)) push(el, 'tbtn');
      const mc = document.getElementById('touchModalClose');
      if (mc && vis(mc)) push(mc, 'modalClose');
      for (const el of document.querySelectorAll('.uiPanel.open .uiBtn, .uiPanel.open .mcbtn')) if (vis(el)) push(el, 'uiBtn');
      const joy = document.getElementById('joyBase');
      if (joy && vis(joy)) push(joy, 'joystick');
      return out;
    },
    coarse: () => ({
      pointerCoarse: matchMedia('(pointer: coarse)').matches,
      anyPointerCoarse: matchMedia('(any-pointer: coarse)').matches,
      touchPoints: navigator.maxTouchPoints,
    }),
    touchState: () => {
      const gate = document.getElementById('touchRotate');
      const ui = document.getElementById('touchUI');
      return {
        gate: gate ? getComputedStyle(gate).display : null,
        ui: ui ? getComputedStyle(ui).display : null,
        modalClose: (() => { const m = document.getElementById('touchModalClose'); return m ? getComputedStyle(m).display : null; })(),
      };
    },
  };
  return true;
})()`;

/* ---------- 面板场景表 ---------- */
// 打开动作在页面里 await import(...) 直接调用游戏自己的开面板函数（走真实代码路径）。
// 需要世界坐标的面板一律用「玩家所在区块」的坐标：getBlock() 对未加载区块会同步生成
// 地形（几百 ms ~ 数秒），面板会晚于审计的等待窗口才打开（看起来像「没打开」）。
// 玩家坐标从 window.GAME（src/debug_surface.ts 挂的调试面）读：
// 直接 import('/src/player.ts') 会在 main.ts 尚未跑完时二次求值 player 模块图，
// 触发 player/debug_boot 的循环导入 TDZ（player 还在初始化就被 installDefaultDebugSurface 访问）。
const at = (mod, call) => `(async()=>{const p=window.GAME.player.pos;` +
  `const x=Math.floor(p.x),y=Math.floor(p.y),z=Math.floor(p.z);` +
  `const m=await import('${mod}');${call};})()`;

const SCENARIOS = [
  { id: 'invPanel', name: '创造模式物品库', open: `(async()=>{const m=await import('/src/creative.ts');m.openInventory();})()` },
  { id: 'craftPanel', name: '合成（2×2）', open: `(async()=>{const m=await import('/src/crafting.ts');m.openCrafting();})()` },
  { id: 'craftPanel', name: '工作台（3×3 + 配方书）', open: at('/src/crafting.ts', 'm.openCraftTable(x,y,z)') },
  { id: 'chestPanel', name: '箱子容器', open: at('/src/chest.ts', "m.openChest(x,y,z,undefined,undefined,'测试箱')") },
  { id: 'tradePanel', name: '村民交易', open: `(async()=>{const m=await import('/src/trading.ts');m.openTrading(12345);})()` },
  { id: 'smithingPanel', name: '锻造台', open: `(async()=>{const m=await import('/src/smithing.ts');m.openSmithing();})()` },
  { id: 'enchantPanel', name: '附魔台', open: at('/src/enchanting.ts', 'm.openEnchanting(x,y,z)') },
  { id: 'anvilPanel', name: '铁砧', open: at('/src/anvil.ts', 'm.openAnvil(x,y,z)') },
  { id: 'grindstonePanel', name: '砂轮', open: at('/src/grindstone.ts', 'm.openGrindstone(x,y,z)') },
  { id: 'furnacePanel', name: '熔炉', open: at('/src/furnace.ts', 'm.openFurnace(x,y,z)') },
  { id: 'brewPanel', name: '酿造台', open: at('/src/brew.ts', 'm.openBrewing(x,y,z)') },
  { id: 'stonecutterPanel', name: '切石机', open: at('/src/stonecutter.ts', 'm.openStonecutter(x,y,z)') },
  { id: 'crafterPanel', name: '合成器', open: at('/src/crafter_ui.ts', 'm.openCrafter(x,y,z,0)') },
  { id: 'mapOverlay', name: '地图', open: `(async()=>{const m=await import('/src/map.ts');m.toggleMap();})()` },
  { id: 'achvPanel', name: '成就面板', open: `(async()=>{const m=await import('/src/menus.ts');m.openAchvPanel();})()` },
];

const CLOSE_TOP = `(async()=>{const m=await import('/src/ui/panels.ts');m.closeTopPanel();})()`;

// F3 调试行（真实文本格式见 src/survival_hud.ts updateDebug）
const DEBUG_TEXT = ['我的世界 (种子 123456789)  60 FPS',
  '坐标: 12.3 / 64.0 / -8.2',
  '区块: 120 已建 / 200 缓存',
  '模式: 生存   时间: 08:30',
  '生物群系: 平原   朝向: 北 N   天气: 晴',
  '注视: 草方块',
  '游戏日: 1   光照: 15   月相: 满月   区域难度: 1.00'].join('\n');
const DEBUG_ON = `(()=>{const d=document.getElementById('debug');d.textContent=${JSON.stringify(DEBUG_TEXT)};d.classList.add('on');globalThis.__mcLayoutModeButton?.();})()`;
const DEBUG_OFF = `(()=>{const d=document.getElementById('debug');d.classList.remove('on');globalThis.__mcLayoutModeButton?.();})()`;

// 预热：把审计要用的模块全部 import 一遍。
// vite dev 首次遇到新依赖会「重新优化依赖 → 整页 reload」，把 reload 挡在测量阶段之前。
const PRELOAD = `(async()=>{const mods=['/src/creative.ts','/src/crafting.ts','/src/chest.ts','/src/trading.ts',` +
  `'/src/smithing.ts','/src/enchanting.ts','/src/anvil.ts','/src/grindstone.ts','/src/furnace.ts','/src/brew.ts',` +
  `'/src/stonecutter.ts','/src/crafter_ui.ts','/src/map.ts','/src/menus.ts','/src/ui/panels.ts'];` +
  `for(const p of mods){try{await import(p);}catch(e){}}return mods.length;})()`;

// 调试用：MCC_NARROW_ONLY=390x844,iphone-se-ls 只跑指定视口（默认全跑）
const ONLY = (process.env.MCC_NARROW_ONLY || '').split(',').map(s => s.trim()).filter(Boolean);
const wantVp = (vp) => !ONLY.length || ONLY.some(t => t === vp.name || t === `${vp.w}x${vp.h}`);

/* ---------- 断言工具 ---------- */
const failures = [];
const notes = [];
const fail = (where, msg) => failures.push(`[${where}] ${msg}`);
const note = (msg) => notes.push(msg);

const inView = (r, vw, vh) => !!r && r.l >= -0.5 && r.t >= -0.5 && r.r <= vw + 0.5 && r.b <= vh + 0.5;
const overlap = (a, b) => !!a && !!b && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
const fmt = (r) => r ? `(${Math.round(r.l)},${Math.round(r.t)}) ${Math.round(r.w)}×${Math.round(r.h)}` : 'null';

/** HUD 元素两两不重叠 + 不出界（debug 为软约束：极矮窗口允许重叠，与既有审计口径一致）。 */
function checkHud(where, hud, vw, vh) {
  const ids = ['status', 'xpBar', 'hotbar', 'compassWrap', 'btnMode'];
  for (const id of ids) {
    const r = hud[id];
    if (!r) continue;
    if (!inView(r, vw, vh)) fail(where, `HUD #${id} 出界 ${fmt(r)} 视口 ${vw}×${vh}`);
  }
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = hud[ids[i]], b = hud[ids[j]];
      if (!a || !b) continue;
      if (overlap(a, b)) fail(where, `HUD #${ids[i]} 与 #${ids[j]} 重叠 ${fmt(a)} / ${fmt(b)}`);
    }
  }
  // debug（F3 文本）：软约束 —— vh<=300 允许与其它 HUD 重叠，与 mode_button 审计口径一致
  if (hud.debug) {
    if (!inView(hud.debug, vw, vh)) fail(where, `F3 调试行出界 ${fmt(hud.debug)} 视口 ${vw}×${vh}`);
    if (vh > 300) {
      for (const id of ids) {
        if (hud[id] && overlap(hud.debug, hud[id])) {
          fail(where, `F3 调试行与 #${id} 重叠 ${fmt(hud.debug)} / ${fmt(hud[id])}`);
        }
      }
    } else {
      note(`${where}: vh=${vh} ≤300，F3 调试行允许与 HUD 重叠（软约束，与既有审计口径一致）`);
    }
  }
}

/** 面板：整体在视口内 + 内部无横向滚动 + 无越界子元素 + 无文字截断。 */
function checkPanel(where, p, vw, vh) {
  if (!p) { fail(where, '面板节点不存在'); return; }
  if (!p.shown) { fail(where, `面板 #${p.id} 未显示（open 动作没生效）`); return; }
  if (!inView(p.rect, vw, vh)) {
    fail(where, `面板 #${p.id} 出界 ${fmt(p.rect)} 视口 ${vw}×${vh}`);
  }
  if (p.scrollW > p.clientW + 1) {
    fail(where, `面板 #${p.id} 内部横向溢出 scrollW=${p.scrollW} > clientW=${p.clientW}`);
  }
  for (const o of p.over) {
    fail(where, `面板 #${p.id} 内元素越界 ${o.sel} x=${o.l}..${o.r} (w=${o.w})`);
  }
  for (const c of p.clipped) {
    fail(where, `面板 #${p.id} 内文字被截断 ${c.sel} 「${c.text}」 sw=${c.sw} cw=${c.cw}`);
  }
}

/** 触控热区：≥44×44；水平必须在视口内；垂直在首屏外时必须存在可纵向滚动的祖先
 *  （面板内容高于视口 → 面板自身 overflow:auto，按钮在滚动区下方属正常形态，可滚动到）。 */
function checkTouchZones(where, zones, vw, vh, kinds = ['tbtn', 'modalClose', 'uiBtn']) {
  for (const z of zones) {
    if (!kinds.includes(z.kind)) continue;
    if (z.w < 44 || z.h < 44) {
      fail(where, `触控热区过小 ${z.kind} ${z.sel || z.cls} ${z.w}×${z.h}（需 ≥44×44）`);
    }
    if (z.l < -0.5 || z.r > vw + 0.5) {
      fail(where, `触控热区左右出界 ${z.kind} ${z.sel || z.cls} ${fmt(z)} 视口 ${vw}×${vh}`);
    }
    const vOut = z.t < -0.5 || z.b > vh + 0.5;
    if (vOut && !z.vScroll) {
      fail(where, `触控热区上下出界且无可滚动祖先 ${z.kind} ${z.sel || z.cls} ${fmt(z)} 视口 ${vw}×${vh}`);
    } else if (vOut) {
      note(`${where}: 触控热区 ${z.sel || z.cls} 在首屏之外（面板可纵向滚动，可滚动到）`);
    }
  }
}

try {
  await withBrowser({
    root,
    port: sharedServerPort || PORT,
    debug: sharedDebugPort || DEBUG,
    profile: path.join(root, 'node_modules/.tmp', 'narrow-audit-' + Date.now()),
    profilePrefix: 'narrow-audit-',
    extraChromeArgs: ['--use-angle=d3d11', '--window-size=1280,720'],
    untilTimeout: 60000,
    untilInterval: 250,
    server: sharedServerPort ? { child: null, port: sharedServerPort, base: effectiveBase } : undefined,
    browser: sharedDebugPort ? { child: null, debugPort: sharedDebugPort, exe: null, profile: null } : undefined,
  }, async (ctx) => {
    const { send, evaluate, pause } = ctx;
    fs.mkdirSync(OUT_DIR, { recursive: true });
    await send('Runtime.enable'); await send('Page.enable');

    const shot = async (name) => {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      if (r?.data) fs.writeFileSync(path.join(OUT_DIR, name + '.png'), Buffer.from(r.data, 'base64'));
    };

    /** 页面被 reload（vite 依赖重优化 / 崩溃）时探针会丢：重新装上并记账。 */
    const ensureProbe = async (where) => {
      const ok = await evaluate("typeof window.__narrow === 'object' && window.__narrow !== null");
      if (!ok) {
        await evaluate(INSTALL_PROBE);
        note(`${where}: 检测到页面 reload（探针丢失），已重新注入`);
        return false;
      }
      return true;
    };

    /** 打开页面 → 等启动 → 装探针。
     *  首轮额外做一次「预热 import + 重新导航」：vite dev 首次遇到新依赖会
     *  「重新优化依赖 → 整页 reload」，把 reload 挡在测量阶段之前。 */
    let preloaded = false;
    const boot = async (where, url) => {
      // window.GAME 由 main.ts 末尾 installDefaultDebugSurface() 挂上：
      // 等到它出现，说明 main.ts 的模块体已跑完（此时再 import 任何模块都不会踩循环导入 TDZ）。
      const ready = "typeof window.GAME === 'object' && typeof globalThis.__mcLayoutModeButton === 'function'";
      if (!preloaded) {
        await send('Page.navigate', { url });
        await ctx.until(async () => await evaluate(ready), 90000);
        await evaluate(PRELOAD);
        await pause(1500);
        preloaded = true;
      }
      await send('Page.navigate', { url });
      await ctx.until(async () => await evaluate(ready), 90000);
      await evaluate(INSTALL_PROBE);
      await pause(300);
    };

    /* ================= A. 桌面窄屏（无触控）：375 / 390 / 412 竖屏窗口 ================= */
    for (const vp of PHONE_PORTRAIT) {
      if (!wantVp(vp)) continue;
      const where = `桌面 ${vp.w}×${vp.h}`;
      await send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: 1, mobile: false });
      await boot(where, `${ctx.base}/?fresh=1`);

      // —— 主菜单：设置 / 帮助 ——
      for (const view of [
        { name: '设置', show: "document.getElementById('btnSettings').click()", id: 'menuSettings', back: "document.getElementById('btnSetBack').click()" },
        { name: '帮助', show: "document.getElementById('btnHelp').click()", id: 'menuHelp', back: "document.getElementById('btnHelpBack').click()" },
      ]) {
        await evaluate(view.show);
        await pause(300);
        await ensureProbe(where);
        const p = await evaluate(`window.__narrow.panel('${view.id}')`);
        checkPanel(`${where} · ${view.name}`, p, vp.w, vp.h);
        console.log(`    · ${view.name} (#${view.id}): ${p && p.shown ? `rect=${fmt(p.rect)} sw=${p.scrollW}/${p.clientW}` : '未显示'}`);
        await evaluate(view.back);
        await pause(200);
      }

      // —— 进入游戏，检查 HUD ——
      await evaluate("document.getElementById('btnPlay').click()");
      await pause(900);
      await evaluate("globalThis.__mcLayoutModeButton?.()");
      await pause(150);

      // —— F3 调试行打开时的 HUD（debug 文本是窄屏最容易越界的元素）——
      await evaluate(DEBUG_ON);
      await pause(300);
      const hudDbg = await evaluate('window.__narrow.hud()');
      checkHud(`${where} · F3调试行`, hudDbg, vp.w, vp.h);
      if (hudDbg.debug && hudDbg.debug.w > vp.w + 0.5) {
        fail(`${where} · F3调试行`, `F3 调试行宽 ${Math.round(hudDbg.debug.w)} > 视口 ${vp.w}`);
      }
      console.log(`    · F3 调试行：${fmt(hudDbg.debug)}`);
      await evaluate(DEBUG_OFF);
      await pause(200);

      const scroll = await evaluate('window.__narrow.scroll()');
      if (scroll.docSW > scroll.vw + 1) fail(where, `页面横向滚动 documentElement.scrollWidth=${scroll.docSW} > innerWidth=${scroll.vw}`);
      if (scroll.bodySW > scroll.vw + 1) fail(where, `页面横向滚动 body.scrollWidth=${scroll.bodySW} > innerWidth=${scroll.vw}`);

      const hud = await evaluate('window.__narrow.hud()');
      checkHud(where, hud, vp.w, vp.h);
      if (hud.hotbar && hud.hotbar.w > vp.w + 0.5) {
        fail(where, `快捷栏宽度 ${Math.round(hud.hotbar.w)} > 视口 ${vp.w}（左右被裁切）`);
      }
      console.log(`  [${vp.name}] ${vp.w}×${vp.h} HUD: hotbar=${fmt(hud.hotbar)} status=${fmt(hud.status)} xp=${fmt(hud.xpBar)} compass=${fmt(hud.compassWrap)} mode=${fmt(hud.btnMode)}`);

      // —— 面板矩阵 ——
      for (const sc of SCENARIOS) {
        const nErr = ctx.errors.length;
        await evaluate(sc.open);
        await pause(450);
        await ensureProbe(where);
        const p = await evaluate(`window.__narrow.panel('${sc.id}')`);
        checkPanel(`${where} · ${sc.name}`, p, vp.w, vp.h);
        console.log(`    · ${sc.name} (#${sc.id}): ${p && p.shown ? `rect=${fmt(p.rect)} sw=${p.scrollW}/${p.clientW}` : '未显示'}`);
        if (ctx.errors.length > nErr) {
          note(`${where} · ${sc.name}: 页面异常 ${ctx.errors.slice(nErr).map(e => String((e.exception && e.exception.description) || e.text).slice(0, 240)).join(' | ')}`);
        }
        await evaluate(CLOSE_TOP);
        await pause(200);
      }

      // —— 截图：主界面 + 至少两个面板 ——
      await shot(`${vp.name}-${vp.w}x${vp.h}-hud`);
      for (const sc of SCENARIOS.filter(s => ['创造模式物品库', '工作台（3×3 + 配方书）', '村民交易'].includes(s.name))) {
        await evaluate(sc.open);
        await pause(500);
        await shot(`${vp.name}-${vp.w}x${vp.h}-${sc.id}`);
        await evaluate(CLOSE_TOP);
        await pause(250);
      }
    }

    /* ================= B. 触屏窄屏（横屏，游戏的实际可用方向） ================= */
    for (const vp of PHONE_LANDSCAPE) {
      if (!wantVp(vp)) continue;
      const where = `触屏 ${vp.w}×${vp.h}`;
      await send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: 2, mobile: true, screenWidth: vp.w, screenHeight: vp.h });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await boot(where, `${ctx.base}/?touch=1&touchpreview=1`);
      await pause(1200);   // touchpreview=1 会在 500ms 后自动点「开始游戏」
      const st = await evaluate('window.__narrow.touchState()');
      if (st.ui !== 'block') fail(where, `触控 UI 未显示（#touchUI display=${st.ui}）`);
      const coarse = await evaluate('window.__narrow.coarse()');
      note(`${where}: pointer:coarse=${coarse.pointerCoarse} any-pointer:coarse=${coarse.anyPointerCoarse} maxTouchPoints=${coarse.touchPoints}`);

      const scroll = await evaluate('window.__narrow.scroll()');
      if (scroll.docSW > scroll.vw + 1) fail(where, `页面横向滚动 documentElement.scrollWidth=${scroll.docSW} > innerWidth=${scroll.vw}`);
      if (scroll.bodySW > scroll.vw + 1) fail(where, `页面横向滚动 body.scrollWidth=${scroll.bodySW} > innerWidth=${scroll.vw}`);

      const hud = await evaluate('window.__narrow.hud()');
      checkHud(where, hud, vp.w, vp.h);

      // 触控热区 ≥44px
      const zones = await evaluate('window.__narrow.touchZones()');
      checkTouchZones(where, zones, vp.w, vp.h);
      console.log(`  [${vp.name}] ${vp.w}×${vp.h} 触控热区 ${zones.length} 个：${zones.map(z => z.id + ':' + z.w + '×' + z.h).join(' ')}`);

      // 面板矩阵（触屏）：面板打开时触控 UI 收起，只剩面板内按钮可点 → 一并核对热区
      for (const sc of SCENARIOS) {
        const nErr = ctx.errors.length;
        await evaluate(sc.open);
        await pause(450);
        await ensureProbe(where);
        const p = await evaluate(`window.__narrow.panel('${sc.id}')`);
        checkPanel(`${where} · ${sc.name}`, p, vp.w, vp.h);
        const z2 = await evaluate('window.__narrow.touchZones()');
        checkTouchZones(`${where} · ${sc.name}`, z2, vp.w, vp.h, ['uiBtn']);
        if (ctx.errors.length > nErr) {
          note(`${where} · ${sc.name}: 页面异常 ${ctx.errors.slice(nErr).map(e => String((e.exception && e.exception.description) || e.text).slice(0, 240)).join(' | ')}`);
        }
        await evaluate(CLOSE_TOP);
        await pause(200);
      }
      await shot(`${vp.name}-${vp.w}x${vp.h}-touch`);
    }

    /* ================= C. 触屏竖屏：旋转门（产品约束，显式断言） ================= */
    for (const vp of PHONE_PORTRAIT) {
      if (!wantVp(vp)) continue;
      const where = `触屏竖屏 ${vp.w}×${vp.h}`;
      await send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: 2, mobile: true, screenWidth: vp.w, screenHeight: vp.h });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await boot(where, `${ctx.base}/?touch=1&touchpreview=1`);
      await pause(1200);
      const st = await evaluate('window.__narrow.touchState()');
      if (st.gate !== 'flex') {
        fail(where, `竖屏未显示旋转提示门（#touchRotate display=${st.gate}）——竖屏下玩家看不到任何可操作控件`);
      }
      if (st.ui !== 'none') {
        fail(where, `竖屏下触控 UI 仍显示（#touchUI display=${st.ui}）`);
      }
      const scroll = await evaluate('window.__narrow.scroll()');
      if (scroll.docSW > scroll.vw + 1) fail(where, `页面横向滚动 documentElement.scrollWidth=${scroll.docSW} > innerWidth=${scroll.vw}`);
      console.log(`  [${vp.name}] 竖屏：旋转门 display=${st.gate}，触控 UI display=${st.ui}`);
    }

    console.log('');
    for (const n of notes) console.log('  注：' + n);
    console.log('');
    if (failures.length) {
      console.error(`NARROW LAYOUT AUDIT: FAIL（${failures.length} 条）`);
      for (const f of failures) console.error('  ✗ ' + f);
      process.exitCode = 1;
    } else {
      console.log('NARROW LAYOUT AUDIT: PASS');
    }
  });
} catch (e) {
  console.error('NARROW LAYOUT AUDIT: FAIL', e && e.message || e);
  process.exit(1);
}
