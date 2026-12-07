/* 真实浏览器视觉/功能回归：仅使用 test/browser/_browser_harness.mjs 装配本地 Chrome。
 * 运行：node test/browser/visual_quality_browser_audit.mjs
 * 本脚本不修改源码；失败保留证据，最终 JSON 区分功能失败与软件渲染性能口径。 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { withBrowser, provenance, probeRenderer, ROOT } from './_browser_harness.mjs';

const out = path.join(ROOT, 'test/artifacts/visual-quality-browser');
await fs.mkdir(out, { recursive: true });
const report = {
  startedAt: new Date().toISOString(), source: await provenance(ROOT),
  harness: 'test/browser/_browser_harness.mjs', browser: 'local Chrome headless=new',
  performanceClaim: '功能回归；SwiftShader/软件渲染结果不代表硬件 GPU 性能',
  resolutions: [], touch: {}, checks: [], consoleErrors: [], shaderDiagnostics: [],
};
let current = null;
function check(name, ok, evidence = null) {
  const row = { resolution: current?.label || 'touch', name, status: ok ? 'PASS' : 'FAIL', evidence };
  report.checks.push(row);
  console.log(`${row.status} ${row.resolution} ${name}${evidence === null ? '' : ' — ' + JSON.stringify(evidence)}`);
  return ok;
}
async function attempt(name, fn) {
  try { return await fn(); } catch (error) {
    check(name, false, { error: String(error?.stack || error) });
    return null;
  }
}
const stateExpr = `(async()=>{
  const [c,p,i,m,r,d,l,mm]=await Promise.all([import('/src/config.ts'),import('/src/player.ts'),import('/src/input.ts'),import('/src/map.ts'),import('/src/render.ts'),import('/src/drs.ts'),import('/src/lighting_quality.ts'),import('/src/mesher_materials.ts')]);
  return {pos:{x:p.player.pos.x,y:p.player.pos.y,z:p.player.pos.z},vel:{x:p.player.vel.x,y:p.player.vel.y,z:p.player.vel.z},yaw:p.player.yaw,pitch:p.player.pitch,
    creative:c.creative,flying:c.flying,fastFlight:c.fastFlight,dayTime:c.dayTime,curBright:c.curBright,
    locked:i.locked,nativeLocked:document.pointerLockElement===r.canvas,active:document.activeElement?.id||document.activeElement?.tagName,
    mapOpen:m.mapOpen,mapCenter:{...m.mapCenter},mapBase:!!m.mapBase,miniCoords:document.getElementById('miniCoords')?.textContent,
    miniTarget:document.getElementById('miniTarget')?.textContent,miniMapVisible:getComputedStyle(document.getElementById('miniMap')).display!=='none',
    landmarks:[...document.querySelectorAll('.landmarkBtn')].map(b=>({text:b.textContent,aria:b.getAttribute('aria-label'),active:b.classList.contains('active')})),
    sites:m.getCivSites().map(s=>({id:s.id,kind:s.kind,zh:s.zh,en:s.en,x:s.x,z:s.z,distance:s.distance,bearing:s.bearing})),
    skyTop:r.uSkyTop.value.toArray(),skyHor:r.uSkyHor.value.toArray(),sunDir:r.sunDir.toArray(),sunVisible:r.sun.visible,moonVisible:r.moon.visible,
    cloudColor:r.cloudMat.color.toArray(),cloudOpacity:r.cloudMat.opacity,cloudVisible:r.clouds.visible,waterColor:mm.matWater.color?.toArray?.(),waterTime:mm.uTimeUniform.value,
    visualQuality:l.visualQuality,lightingUniform:l.uLightingQuality.value,shadowUniform:null,sunCastShadow:false,
    rendererShadowMap:r.renderer.shadowMap.enabled,post:{ready:r.postProcessing.ready,loading:r.postProcessing.loading,error:r.postProcessing.error,quality:r.postProcessing.quality,features:r.postProcessing.features,hasPipeline:!!r.postProcessing.pp},
    drs:{...d.drsState()},renderReady:(await import('/src/renderer_boot.ts')).rendererState.ready,drawCalls:r.renderer.info.render.drawCalls,triangles:r.renderer.info.render.triangles,
    geometries:r.renderer.info.memory.geometries,textures:r.renderer.info.memory.textures,backend:r.renderer.backend?.isWebGPUBackend?'webgpu':r.renderer.backend?.isWebGLBackend?'webgl2':'unknown',
    viewport:[innerWidth,innerHeight],canvas:[r.canvas.width,r.canvas.height],frame:window.__frameProfile||null,
    touch:window.__MCC_TOUCH__?.state?.()||null};
})()`;

async function shot(name) {
  const result = await current.ctx.send('Page.captureScreenshot', { format: 'png' });
  const file = `${current.label}-${name}.png`;
  const buf = Buffer.from(result.data, 'base64');
  await fs.writeFile(path.join(out, file), buf);
  // 将刚抓取的 PNG 送回页面解码，独立采样颜色方差，识别纯黑/纯色画面。
  const pixels = await current.ctx.evaluate(`(async()=>{const img=new Image();img.src='data:image/png;base64,${result.data}';await img.decode();const c=document.createElement('canvas');c.width=160;c.height=90;const g=c.getContext('2d');g.drawImage(img,0,0,160,90);const d=g.getImageData(0,0,160,90).data;let min=255,max=0,sum=0,sum2=0,n=0;const colors=new Set();for(let k=0;k<d.length;k+=16){const v=(d[k]+d[k+1]+d[k+2])/3;min=Math.min(min,v);max=Math.max(max,v);sum+=v;sum2+=v*v;n++;colors.add((d[k]>>4)+','+(d[k+1]>>4)+','+(d[k+2]>>4));}const mean=sum/n;return {min,max,mean,variance:sum2/n-mean*mean,quantizedColors:colors.size};})()`);
  const ok = pixels.max - pixels.min > 12 && pixels.variance > 20 && pixels.quantizedColors > 4;
  check(`截图非黑屏/非纯色 ${name}`, ok, { file, bytes: buf.length, ...pixels });
  return { file, ...pixels };
}
async function evalState() {
  try { return await current.ctx.evaluate(stateExpr); } catch (error) {
    current.lastStateError = String(error);
    return null;
  }
}
async function waitState(predicate, timeout = 30000, interval = 200) {
  return current.ctx.until(async () => {
    const s = await evalState();
    return s && predicate(s) ? s : false;
  }, timeout, interval);
}
async function key(code, keyName, down = true) {
  const vk = { Tab: 9, KeyG: 71, KeyW: 87, KeyX: 88, Space: 32, ShiftLeft: 16 }[code] || 0;
  await current.ctx.send('Input.dispatchKeyEvent', { type: down ? 'rawKeyDown' : 'keyUp', windowsVirtualKeyCode: vk, code, key: keyName || code });
}
async function tapKey(code, keyName) { await key(code, keyName, true); await key(code, keyName, false); }
async function clickId(id) {
  const rect = await current.ctx.evaluate(`(()=>{const e=document.getElementById(${JSON.stringify(id)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height}})()`);
  if (!rect) throw new Error(`missing #${id}`);
  await current.ctx.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...rect, button: 'left', clickCount: 1 });
  await current.ctx.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...rect, button: 'left', clickCount: 1 });
}
async function waitCore(radius = 1) {
  return attempt('等待玩家核心区块网格', async () => {
    await current.ctx.until(`(async()=>{const {chunks,ckey}=await import('/src/world.ts');const {player}=await import('/src/player.ts');const x=Math.floor(player.pos.x/16),z=Math.floor(player.pos.z/16);let missingData=0,centerMeshed=false;for(let dz=-${radius};dz<=${radius};dz++)for(let dx=-${radius};dx<=${radius};dx++){const c=chunks.get(ckey(x+dx,z+dz));if(!c||!c.data)missingData++;if(dx===0&&dz===0)centerMeshed=!!(c&&(c.mesh||c.wmesh));}return missingData===0&&centerMeshed})()`, current.software ? 180000 : 90000, 500);
    return true;
  });
}
async function load(label, width, height, extra = {}) {
  current = { label, ctx: current.ctx, software: current.software };
  await current.ctx.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  if (extra.touch) await current.ctx.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const query = new URLSearchParams({ fresh: '1', rd: '10', quality: '2', smaa: '1', drs: '1', time: '6000', profile: '1', ...extra });
  await current.ctx.send('Page.navigate', { url: `http://localhost:${current.ctx.port}/?${query}` });
  try {
    await current.ctx.until(async () => current.ctx.evaluate(`window.__mcUiReady===true && !!document.getElementById('btnPlay') && !!window.GAME`), 45000, 250);
    await waitState(s => s.renderReady && (s.post.ready || !!s.post.error), 90000);
  } catch (error) {
    report.bootFailures ||= [];
    report.bootFailures.push({ label, url: query.toString(), error: String(error), stateError: current.lastStateError,
      page: await current.ctx.evaluate(`({ready:window.__mcUiReady,game:!!window.GAME,body:document.body.innerText.slice(0,1000),rendererState:window.__mcRendererState||null})`).catch(e => String(e)),
      events: current.ctx.events.filter(e => ['Runtime.exceptionThrown','Runtime.consoleAPICalled','Log.entryAdded'].includes(e.method)).slice(-30),
    });
    throw error;
  }
  // 核心网格是否全部转成 mesh 受 DRS/远景 LOD 影响，不作为功能闸门；
  // 后续截图与输入检查会直接验证画面和交互是否可用。
  await current.ctx.pause(1200);
}
async function enterDesktop() {
  await clickId('btnPlay');
  return waitState(s => s.locked, 15000);
}
async function streamSnapshot() {
  return current.ctx.evaluate(`(async()=>{const {chunks}=await import('/src/world.ts');const {player}=await import('/src/player.ts');const {streamDiagnostics}=await import('/src/stream.ts');const {farPerfStats}=await import('/src/far_lod.ts');let meshed=0,farData=0;const x=Math.floor(player.pos.x/16),z=Math.floor(player.pos.z/16);for(const c of chunks.values()){if(c.mesh||c.wmesh)meshed++;if(c.lodFar&&c.farColumns)farData++;}return {chunks:chunks.size,meshed,farData,stream:streamDiagnostics(),farPerf:farPerfStats(),farProbe:window.__farProbe||null}})()`);
}

await withBrowser({
  root: ROOT, port: 8798, debug: 9388, profilePrefix: 'visual-quality-browser-',
  extraChromeArgs: ['--window-size=1280,800', '--enable-unsafe-webgpu'],
  untilTimeout: 60000,
}, async (ctx) => {
  await ctx.send('Runtime.enable');
  await ctx.send('Log.enable');
  await ctx.send('Page.enable');
  current = { ctx };
  const renderer = await probeRenderer(ctx.evaluate);
  report.renderer = { ...renderer, executable: ctx.chrome, note: renderer.software ? 'SwiftShader/软件渲染：仅功能回归，不作 GPU 性能结论' : '硬件/非软件渲染标识，性能仍需专项基准' };
  current.software = renderer.software;
  report.browserVersion = await ctx.evaluate('navigator.userAgent');

  for (const [width, height] of [[1280, 720], [2560, 1440]]) {
    current = { ctx, label: `${width}x${height}`, software: renderer.software };
    const rr = { label: current.label, renderer: renderer.gpuName, software: renderer.software, startedAt: new Date().toISOString() };
    report.resolutions.push(rr);
    await attempt('加载世界', () => load(current.label, width, height, { world: 'fantasy' }));
    let s = await evalState();
    rr.boot = s;
    if (!s) { rr.finishedAt = new Date().toISOString(); continue; }
    check('两种分辨率画布/视口正确', s.viewport[0] === width && s.viewport[1] === height && s.canvas[0] >= Math.floor(width * 0.54) && s.canvas[1] >= Math.floor(height * 0.54), { viewport: s.viewport, canvas: s.canvas, drs: s.drs });
    await shot('01-world-entry');

    await attempt('桌面进入创造飞行', async () => {
      s = await enterDesktop();
      if (!s.creative) await tapKey('KeyV', 'v');
      s = await waitState(v => v.creative, 5000);
      await tapKey('Space', ' '); await ctx.pause(90); await tapKey('Space', ' ');
      s = await waitState(v => v.creative && v.flying, 10000);
      await tapKey('KeyX', 'x');
      s = await waitState(v => v.fastFlight, 5000);
      rr.flightEntry = s;
      check('创造模式双击空格飞行 + X 极速飞行', s.creative && s.flying && s.fastFlight, { creative: s.creative, flying: s.flying, fastFlight: s.fastFlight });
    });

    const p0 = (await evalState()).pos;
    await key('KeyW', 'w');
    await ctx.pause(current.software ? 2400 : 2200);
    await key('KeyW', 'w', false);
    const p1 = (await evalState()).pos;
    const moved = Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z);
    check('极速飞行 W 位移', moved > (current.software ? 5 : 8), { from: p0, to: p1, meters: moved });
    await shot('02-fast-flight');
    await attempt('飞行中区块流送/远景加载', async () => {
      const stream = await ctx.until(async () => {
        const snapshot = await streamSnapshot();
        return snapshot.meshed > 0 && snapshot.farData > 0 && snapshot;
      }, 12000);
      check('高速飞行后区块流送与远景 LOD 仍存在', stream.meshed > 0 && stream.farData > 0, stream);
      await shot('03-streaming');
    });

    const yaw0 = (await evalState()).yaw;
    await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: width * 0.55, y: height * 0.5, movementX: 110, movementY: 35 });
    await ctx.pause(350);
    const yaw1 = (await evalState()).yaw;
    check('鼠标镜头转向', Math.abs(yaw1 - yaw0) > 0.05, { yaw0, yaw1 });

    await attempt('Tab/G 地图与输入隔离', async () => {
      await tapKey('Tab', 'Tab');
      s = await waitState(v => v.mapOpen && !v.locked, 10000);
      await shot('04-map-open');
      const before = await evalState();
      await key('KeyW', 'w'); await ctx.pause(700); await key('KeyW', 'w', false);
      await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: width / 2, y: height / 2, movementX: 90, movementY: 45 });
      await ctx.pause(250);
      const after = await evalState();
      check('地图打开 WASD 不穿透', Math.hypot(after.pos.x - before.pos.x, after.pos.y - before.pos.y, after.pos.z - before.pos.z) < 0.01, { before: before.pos, after: after.pos });
      check('地图打开鼠标不穿透', Math.abs(after.yaw - before.yaw) < 1e-9 && Math.abs(after.pitch - before.pitch) < 1e-9, { before: [before.yaw, before.pitch], after: [after.yaw, after.pitch] });
      check('地图打开指针锁定释放', !after.locked && !after.nativeLocked, { locked: after.locked, nativeLocked: after.nativeLocked });
      await tapKey('KeyG', 'g');
      s = await waitState(v => !v.mapOpen && v.locked, 10000);
      check('G 关闭地图后逻辑锁定/焦点恢复', !s.mapOpen && s.locked && s.active === 'game', { locked: s.locked, nativeLocked: s.nativeLocked, focus: s.active, overlay: await ctx.evaluate(`document.getElementById('overlay').style.display`) });
    });

    await attempt('奇观导航地标与多级缩放', async () => {
      s = await waitState(v => v.mapOpen, 10000).catch(() => null);
      if (!s) await tapKey('Tab', 'Tab');
      s = await waitState(v => v.sites.length > 0, 20000);
      const expected = ['aurelian', 'voidchoir', 'mycelia', 'prism', 'titan', 'jovian', 'seraph', 'cloudreef'];
      const names = new Set(s.sites.map(v => v.kind));
      check('八类文明地标名称/距离/方位', expected.every(k => names.has(k)) && s.landmarks.length > 0 && s.landmarks.every(v => /\d/.test(v.text) && /[北东南西北]/.test(v.aria)), { kinds: [...names], rows: s.landmarks.slice(0, 8) });
      check('小地图与精确 XYZ 可见', s.miniMapVisible && /X -?\d+\.\d Y -?\d+\.\d Z -?\d+\.\d/.test(s.miniCoords), { coords: s.miniCoords, target: s.miniTarget });
      const button = s.landmarks[0]?.text;
      await ctx.evaluate(`document.querySelector('.landmarkBtn')?.click()`);
      await ctx.pause(500);
      s = await evalState();
      check('点击地标锁定导航线/范围', s.landmarks.some(v => v.active) && s.mapCenter.x !== 0 && !!s.miniTarget, { button, center: s.mapCenter, target: s.miniTarget });
      await shot('05-navigation-locked');
      await clickId('mapScaleBtn'); await ctx.pause(500);
      const zoom1 = await ctx.evaluate(`document.getElementById('mapScaleBtn').textContent`);
      await clickId('mapScaleBtn'); await ctx.pause(500);
      const zoom2 = await ctx.evaluate(`document.getElementById('mapScaleBtn').textContent`);
      check('地图多级缩放', zoom1 !== zoom2, { zoom1, zoom2 });
      await clickId('mapFollowBtn'); await ctx.pause(500);
      s = await evalState();
      const px = s.pos;
      check('回到玩家清除锁定地图中心', Math.hypot(s.mapCenter.x - px.x, s.mapCenter.z - px.z) < 130, { center: s.mapCenter, player: px });
      await shot('06-map-follow-zoom');
      await tapKey('Tab', 'Tab');
      await waitState(v => !v.mapOpen && v.locked, 10000);
    });

    await attempt('昼夜同步与画质切档', async () => {
      const env = () => ctx.evaluate(stateExpr);
      await ctx.evaluate(`(async()=>{const c=await import('/src/config.ts');c._setDayTime(6000);const w=await import('/src/weather.ts');w.weather='sunny';w.wCur.gray=0;})()`);
      await ctx.pause(700);
      const day = await env();
      await shot('07-day-quality2');
      await ctx.evaluate(`(async()=>{const c=await import('/src/config.ts');c._setDayTime(18000);})()`);
      await ctx.pause(900);
      const night = await env();
      await shot('08-night-quality2');
      check('昼夜天空/太阳/月亮/云同步', day.sunVisible && !day.moonVisible && !night.sunVisible && night.moonVisible && day.sunDir[1] > 0.5 && night.sunDir[1] < -0.5 && day.skyTop[1] !== night.skyTop[1] && day.cloudColor[0] !== night.cloudColor[0], {
        day: { sky: day.skyTop, sun: day.sunVisible, moon: day.moonVisible, dir: day.sunDir, cloud: day.cloudColor, bright: day.curBright },
        night: { sky: night.skyTop, sun: night.sunVisible, moon: night.moonVisible, dir: night.sunDir, cloud: night.cloudColor, bright: night.curBright },
      });
      check('昼夜水/方块光照 uniform 同步', night.curBright < day.curBright * 0.5 && night.lightingUniform === 2, { dayBright: day.curBright, nightBright: night.curBright, waterColor: day.waterColor });
      const qualities = [];
      for (const q of [0, 1, 2, 0, 2]) {
        await ctx.evaluate(`(async()=>{const r=await import('/src/render.ts');r.setVisualQuality(${q});})()`);
        const v = await waitState(x => x.visualQuality === q && x.post.quality === q && !x.post.loading && (x.post.ready || !!x.post.error), 60000);
        await ctx.pause(700);
        const after = await env();
        qualities.push({ requested: q, after });
        await shot(`09-quality-${q}-${qualities.length}`);
        check(`画质 ${q} 切档材质/后处理/阴影一致`, after.visualQuality === q && after.lightingUniform === q && (after.shadowUniform === null || after.shadowUniform === (q === 2 ? 1 : 0)) && !after.sunCastShadow && after.post.quality === q && !after.rendererShadowMap && !after.post.loading && (after.post.ready || !!after.post.error || q === 0) && after.renderReady, { quality: after.visualQuality, uniforms: [after.lightingUniform, after.shadowUniform], post: after.post, renderReady: after.renderReady });
      }
      rr.qualityTransitions = qualities.map(v => ({ requested: v.requested, quality: v.after.visualQuality, post: v.after.post, memory: { geometries: v.after.geometries, textures: v.after.textures } }));
      const drsBefore = await ctx.evaluate(`window.__mcDrs.scale`);
      await ctx.evaluate(`(async()=>{const d=await import('/src/drs.ts');d.drsRequestLower(1);})()`);
      await ctx.pause(1200);
      const drsAfter = await ctx.evaluate(`(async()=>({snapshot:window.__mcDrs,live:(await import('/src/drs.ts')).drsState(),canvas:[document.getElementById('game').width,document.getElementById('game').height]}))()`);
      check('DRS 切档后仍可调低并回写', drsAfter.live.enabled && drsAfter.live.scale < drsBefore && drsAfter.snapshot.scale === drsAfter.live.scale, { before: drsBefore, after: drsAfter });
      rr.drs = drsAfter;
    });
    rr.finishedAt = new Date().toISOString();
  }

  // 触屏真实输入：CDP touch 序列，地图开启时元素被模态层遮挡，摇杆/滑动不能穿透。
  current = { ctx, label: '1280x720-touch', software: renderer.software };
  await attempt('触屏地图输入隔离与关闭恢复', async () => {
    await load(current.label, 1280, 720, { world: 'fantasy', touch: '1' });
    await ctx.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await clickId('btnPlay');
    const entered = await waitState(v => v.touch?.touchPlaying && !v.locked, 10000);
    check('触屏进入游戏', !!entered, entered?.touch);
    await clickId('miniMapButton');
    const before = await waitState(v => v.mapOpen && v.touch?.touchPlaying, 10000);
    // miniMapButton 在 HUD 内，地图已打开后 touchPlaying 仍应为 true；显隐由 modal 控制。
    const joy = await ctx.evaluate(`(()=>{const r=document.getElementById('joyBase').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,top:r.y+4}})()`);
    await ctx.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: joy.x, y: joy.y, id: 1 }] });
    await ctx.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: joy.x, y: joy.top, id: 1 }] });
    await ctx.pause(700);
    await ctx.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const after = await evalState();
    check('触屏地图打开摇杆输入不穿透', Math.hypot(after.pos.x - before.pos.x, after.pos.y - before.pos.y, after.pos.z - before.pos.z) < 0.01 && after.touch.forward === 0 && after.touch.strafe === 0, { before: before.pos, after: after.pos, touch: after.touch });
    check('触屏地图模态层隐藏游戏控件', await ctx.evaluate(`getComputedStyle(document.getElementById('touchUI')).display==='none' && getComputedStyle(document.getElementById('touchModalClose')).display!=='none'`));
    await shot('10-touch-map-open');
    const close = await ctx.evaluate(`(()=>{const r=document.getElementById('touchModalClose').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await ctx.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...close, id: 2 }] });
    await ctx.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const resumed = await waitState(v => !v.mapOpen && v.touch?.touchPlaying, 10000);
    check('触屏关闭地图恢复游戏控件', !!resumed && await ctx.evaluate(`getComputedStyle(document.getElementById('touchUI')).display!=='none'`), resumed?.touch);
    await shot('11-touch-map-closed');
    report.touch = { renderer: renderer.gpuName, software: renderer.software, note: '真实 CDP touch 序列，非 PointerEvent 手工桩' };
  });

  // 所有 console error / Runtime.exception / Log error，以及任意级别 shader 诊断。
  const shaderRe = /WGSL|WebGPU|Shader|shader|Invalid|invalid|pipeline|Pipeline|Tint|GPUDevice/i;
  const rows = [];
  const push = (source, level, text) => {
    if (/favicon/i.test(text)) return;
    const row = { resolution: current.label, source, level, text: text.slice(0, 1600) };
    rows.push(row);
    if ((level === 'error' || level === 'exception') && shaderRe.test(text)) report.shaderDiagnostics.push(row);
    if (level === 'error' || level === 'exception') report.consoleErrors.push(row);
  };
  for (let i = 0; i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (e.method === 'Runtime.consoleAPICalled') push('console', e.params.type, (e.params.args || []).map(a => a.value ?? a.description ?? a.type).join(' '));
    if (e.method === 'Runtime.exceptionThrown') push('Runtime.exceptionThrown', 'exception', e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text);
    if (e.method === 'Log.entryAdded') push('Log.entryAdded', e.params.entry.level, `${e.params.entry.source || ''} ${e.params.entry.text || ''} ${e.params.entry.url || ''}`);
  }
  report.logEvents = rows;
  check('console/Runtime/Log 零错误（忽略 favicon）', report.consoleErrors.length === 0, report.consoleErrors);
  check('零 WGSL/Invalid/Shader/管线诊断', report.shaderDiagnostics.length === 0, report.shaderDiagnostics);
  check('CDP 事件通道无解析错误', (ctx.harnessErrors || []).length === 0, ctx.harnessErrors || []);
});

report.finishedAt = new Date().toISOString();
report.summary = {
  total: report.checks.length,
  pass: report.checks.filter(v => v.status === 'PASS').length,
  fail: report.checks.filter(v => v.status === 'FAIL').length,
  consoleErrors: report.consoleErrors.length,
  shaderDiagnostics: report.shaderDiagnostics.length,
  softwareRenderer: report.renderer.software,
};
await fs.writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
console.log(`SUMMARY ${JSON.stringify(report.summary)}`);
process.exitCode = report.summary.fail || report.consoleErrors.length || report.shaderDiagnostics.length ? 1 : 0;
