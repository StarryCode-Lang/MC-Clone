// 编排装配抽到 test/_browser_harness.mjs（withBrowser / provenance）：浏览器发现 /
// vite dev server 起停 / Chrome 启动参数 / CDP 连接 / pause / until / 溯源信息 /
// 定向收尾都走共享实现；多标签编排时（verify:full 共用一个 Chrome + 一个 vite）
// 由环境变量传入外部实例，本脚本在其中开一个新标签页。
// 断言、产物路径、退出码与改造前完全一致。
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { withBrowser, provenance } from './_browser_harness.mjs';
const root = path.resolve('.');
const out = path.join(root, 'test/artifacts');
const { commitSha, worktreeDirty, wasmSha } = await provenance(root);
// 清理上次运行遗留的同前缀浏览器 profile（运行被中断时不会自删）
const tmpRoot = path.join(root, 'node_modules/.tmp');
await Promise.all((await fs.readdir(tmpRoot).catch(() => [])).filter(n => n.startsWith('fantasy-audit-')).map(n => fs.rm(path.join(tmpRoot, n), { recursive: true, force: true }).catch(() => {})));
// 多标签编排：外部已起好 server / Chrome 时用环境变量传入。
const sharedServerPort = Number.parseInt(process.env.MCC_AUDIT_SERVER_PORT || '', 10);
const sharedDebugPort = Number.parseInt(process.env.MCC_AUDIT_DEBUG_PORT || '', 10);
const port = sharedServerPort || 8768, debug = sharedDebugPort || 9448;
await withBrowser({
  root,
  port,
  debug,
  profile: path.join(root, 'node_modules/.tmp', `fantasy-audit-${Date.now()}`),
  profilePrefix: 'fantasy-audit-',
  extraChromeArgs: ['--window-size=1365,900'],
  untilTimeout: 60000,
  untilInterval: 250,
  server: sharedServerPort ? { child: null, port: sharedServerPort, base: `http://localhost:${sharedServerPort}` } : undefined,
  browser: sharedDebugPort ? { child: null, debugPort: sharedDebugPort, exe: null, profile: null } : undefined,
}, async (ctx) => {
  const { send, evaluate, pause, until, errors } = ctx;
  const results = [];
    await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1365, height: 900, deviceScaleFactor: 1, mobile: false });
  // 软件渲染（SwiftShader / llvmpipe，无 GPU 的 CI）帧率与流送都慢一个数量级：
  // 放宽帧率下限并等核心区收敛，但「7×7 核心区完整」的断言不放宽。
  const gpuName = await evaluate(`(()=>{const c=document.createElement('canvas');const gl=c.getContext('webgl2')||c.getContext('webgl');if(!gl)return '';const ext=gl.getExtension('WEBGL_debug_renderer_info');return ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):''})()`).catch(() => '');
  const software = /swiftshader|llvmpipe|software|basic render/i.test(gpuName);
  console.log('[audit] renderer:', gpuName || '(unknown)');
  const waitCore = async () => {
    const end = Date.now() + (software ? 120000 : 25000);
    while (Date.now() < end) {
      const left = await evaluate(`(async()=>{const {chunks,ckey}=await import('/src/world.ts');const {player}=await import('/src/player.ts');const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);let n=0;for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){const c=chunks.get(ckey(pcx+dx,pcz+dz));if(!c||(!c.mesh&&!c.wmesh))n++;}return n})()`);
      if (left === 0) return true;
      await pause(800);
    }
    return false;
  };

  const scenes = [
    ['citadel', 'citadel', -0.12, 0.78],
    ['crystal', 'crystal', -0.08, 0.62],
    ['ring', 'ring', 0.03, 0.78],
  ];
  for (const [label, structure, pitch, yaw] of scenes) {
    const query = new URLSearchParams({
      world: 'fantasy', demo: '1', fresh: '1', rd: '18', time: '6000', profile: '1',
      struct: structure, pitch: String(pitch), yaw: String(yaw), gl2: '1', smaa: '0', pool: '0',
    });
    await send('Page.navigate', { url: `http://localhost:${port}/?${query}` });
    await until(() => evaluate('!!window.GAME'));
    await pause(2000);
    await waitCore();
    await pause(600); // 精简：1.2s→0.6s
    const metrics = await evaluate(`(async () => {
      const {renderer,scene}=await import('/src/render.ts');
      const {chunks,ckey}=await import('/src/world.ts');
      const {player}=await import('/src/player.ts');
      const {streamDiagnostics}=await import('/src/stream.ts');
      const {cacheStats}=await import('/src/cache.ts');
      const {meshPoolStats,meshFallbackStats}=await import('/src/mesher.ts');
      const {getW}=await import('/src/wasm/registry.ts');
      const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);
      let coreMissing=0,meshed=0;
      for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){
        const c=chunks.get(ckey(pcx+dx,pcz+dz));
        if(!c||(!c.mesh&&!c.wmesh))coreMissing++;
      }
      for(const c of chunks.values())if(c.mesh||c.wmesh)meshed++;
      const __sp0 = (await import('/src/mesher.ts')).streamPerfSnapshot(); // 窗口清零
      const frame=await new Promise(resolve=>{
        let count=0;const start=performance.now();let worst=0,last=start;const samples=[];
        const tick=now=>{const dt=now-last;samples.push(dt);worst=Math.max(worst,dt);last=now;count++;
          if(now-start>=2500){const sorted=samples.slice().sort((a,b)=>a-b),q=p=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))]||0;resolve({fps:count*1000/(now-start),p50Ms:q(.50),p95Ms:q(.95),p99Ms:q(.99),longFrames:samples.filter(v=>v>50).length,worstMs:worst});}else requestAnimationFrame(tick);};
        requestAnimationFrame(tick);
      });
      renderer.render(scene,(await import('/src/render.ts')).camera);
      const mem=performance.memory ? {usedJSHeapSize:performance.memory.usedJSHeapSize,totalJSHeapSize:performance.memory.totalJSHeapSize,jsHeapSizeLimit:performance.memory.jsHeapSizeLimit} : null;
      const w=getW();
      const __sp1 = (await import('/src/mesher.ts')).streamPerfSnapshot();
      // __sp1 即窗口增量（snapshot 读取即清零）
      return { ...frame, chunks:chunks.size, meshed, coreMissing,
        calls:renderer.info.render.drawCalls, triangles:renderer.info.render.triangles,
        frameProfile:(window.__frameProfile ?? null),
        streamPerf:__sp1,
        farProbe:JSON.stringify(window.__farProbe ?? null),
        geometries:renderer.info.memory.geometries, textures:renderer.info.memory.textures,
        objects:scene.children.length, memory:mem,
        wasmBytes:w?.data?.buffer?.byteLength || 0,
        stream:streamDiagnostics(), cache:cacheStats(),
        meshPool:{...meshPoolStats}, meshFallback:{...meshFallbackStats} };
    })()`);
    assert.equal(metrics.coreMissing, 0, `${label}: incomplete 7x7 player core`);
    assert.ok(metrics.fps > (software ? 3 : 10), `${label}: browser rendered below ${software ? 3 : 10} FPS`);
    results.push({ label, ...metrics });
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(out, `fantasy-${label}.png`), Buffer.from(shot.data, 'base64'));
  }
  assert.equal(errors.length, 0, JSON.stringify(errors));
  const report = { results, errors, commitSha, worktreeDirty, wasmSha };
  await fs.writeFile(path.join(out, 'fantasy-audit.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
});
