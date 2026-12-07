// 编排装配抽到 test/browser/_browser_harness.mjs（withBrowser / provenance）：浏览器发现 /
// vite dev server 起停 / Chrome 启动参数 / CDP 连接 / pause / until / 溯源信息 /
// 定向收尾都走共享实现；多标签编排时（verify:full 共用一个 Chrome + 一个 vite）
// 由环境变量传入外部实例，本脚本在其中开一个新标签页。
// 断言、产物路径、退出码与改造前完全一致。
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { withBrowser, provenance, probeRenderer, cleanupStaleProfiles } from './_browser_harness.mjs';
const root = path.resolve('.');
const out = path.join(root, 'test/artifacts/fantasy-viewpoints');
await fs.mkdir(out, { recursive: true }); // 产物目录可能被清理过，缺失时自动重建
const { commitSha, worktreeDirty, wasmSha } = await provenance(root);
// 清理上次运行遗留的同前缀浏览器 profile（运行被中断时不会自删）
await cleanupStaleProfiles(root, 'fantasy-viewpoints-');
// 多标签编排：外部已起好 server / Chrome 时用环境变量传入。
const sharedServerPort = Number.parseInt(process.env.MCC_AUDIT_SERVER_PORT || '', 10);
const sharedDebugPort = Number.parseInt(process.env.MCC_AUDIT_DEBUG_PORT || '', 10);
const port = sharedServerPort || 8769, debug = sharedDebugPort || 9449;
await withBrowser({
  root,
  port,
  debug,
  profile: path.join(root, 'node_modules/.tmp', `fantasy-viewpoints-${Date.now()}`),
  profilePrefix: 'fantasy-viewpoints-',
  extraChromeArgs: ['--window-size=1365,900'],
  untilTimeout: 90000,
  untilInterval: 250,
  server: sharedServerPort ? { child: null, port: sharedServerPort, base: `http://localhost:${sharedServerPort}` } : undefined,
  browser: sharedDebugPort ? { child: null, debugPort: sharedDebugPort, exe: null, profile: null } : undefined,
}, async (ctx) => {
  const { send, evaluate, pause, until, errors } = ctx;
  const results = [];
    await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1365, height: 900, deviceScaleFactor: 1, mobile: false });
  // 软件渲染（SwiftShader / llvmpipe）下帧率与流送都慢一个数量级：放宽帧率下限、
  // 等 9×9 核心区收敛，但「核心区完整 / 远景代理不侵入交互距离」的断言不放宽。
  const { gpuName, software } = await probeRenderer(evaluate);
  console.log('[audit] renderer:', gpuName);
  // 返回 { converged, left }：超时未收敛也要记账，失败信息里能区分「等待超时」与「仍缺区块」。
  const waitCore = async () => {
    const end = Date.now() + (software ? 150000 : 30000);
    while (Date.now() < end) {
      const left = await evaluate(`(async()=>{const {chunks,ckey}=await import('/src/world.ts');const {player}=await import('/src/player.ts');const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);let n=0;for(let dz=-4;dz<=4;dz++)for(let dx=-4;dx<=4;dx++){const c=chunks.get(ckey(pcx+dx,pcz+dz));if(!c||(!c.mesh&&!c.wmesh))n++;}return n})()`);
      if (left === 0) return { converged: true, left: 0 };
      await pause(250);
    }
    return { converged: false, left: -1 };
  };
  await send('Page.navigate', { url: `http://localhost:${port}/?world=fantasy&lod=1&demo=1&fresh=1&rd=48&time=6000&gl2=1&smaa=0` });
  await until(() => evaluate('!!window.GAME'));

  const points = [
    ['p1', 183.2, 345.0, 542.5, 0.55],
    ['p2', -183.2, 345.0, 542.5, -0.55],
    ['p3', -372.2, 440.7, 710.7, 0.65],
    ['p4', -372.2, 233.2, 710.7, -0.65],
    ['p5', 69.2, 152.3, 736.5, 0.15],
  ];
  // R26：动态扫描六类时代巨构场址，各加一个「巨构远眺」视点（角落 17×17 格扫描必中）
  const dynPoints = await evaluate(`(async()=>{
    const wg=await import('/src/worldgen.ts');
    const found=[];
    const scan=(cell,ext,fn,label)=>{
      for(let rz=-8;rz<=8;rz++)for(let rx=-8;rx<=8;rx++){
        const c=fn(rx,rz);
        if(c){found.push([label,c.x+ext*0.9+20,c.h+140,c.z+ext*0.9+20,Math.atan2(-((c.x)-(c.x+ext*0.9+20)),-((c.z)-(c.z+ext*0.9+20)))]);return;}
      }
    };
    scan(352,172,wg.gizaCenter,'giza');scan(448,64,wg.babelCenter,'babel');scan(384,70,wg.parthenonCenter,'parthenon');
    scan(448,88,wg.colosseumCenter,'colosseum');scan(400,62,wg.cathedralCenter,'cathedral');scan(448,62,wg.megatowerCenter,'megatower');
    // R96 多文明巨构：8 类各取一个场址，镜头抬到 400 左右俯瞰
    const civScan=(cell,ext,fn,label,camY,pitch=-0.24)=>{
      for(let rz=-8;rz<=8;rz++)for(let rx=-8;rx<=8;rx++){
        const c=fn(rx,rz);
        if(c){const d=ext*1.9+80;const px=c.x+d*0.7071,pz=c.z+d*0.7071;
          found.push([label,px,camY,pz,Math.atan2(-(c.x-px),-(c.z-pz)),pitch]);return;}
      }
    };
    civScan(512,190,wg.aurelianCenter,'aurelian',355,-0.02);
    civScan(512,190,wg.voidchoirCenter,'voidchoir',205,0.18);
    civScan(512,150,wg.myceliaCenter,'mycelia',430,-0.20);
    civScan(512,150,wg.prismCenter,'prism',390,-0.15);
    civScan(512,150,wg.titanCenter,'titan',400,-0.15);
    civScan(512,150,wg.jovianCenter,'jovian',365,-0.10);
    civScan(512,140,wg.seraphCenter,'seraph',455,-0.18);
    civScan(256,100,wg.cloudreefCenter,'cloudreef',300,-0.12);
    return found;
  })()`).catch(() => []);
  for (const p of (dynPoints || [])) points.push(p);
  console.log('[audit] dynamic wonder viewpoints:', (dynPoints || []).map(p => p[0]).join(',') || '(none)');
  for (const [label, x, y, z, yaw, pitchIn] of points) {
    const pitch = typeof pitchIn === 'number' ? pitchIn : -0.16;
    await evaluate(`(async()=>{
      const {player}=await import('/src/player.ts');
      const {_setCreative,_setFlying,_setDead,_setFallDist}=await import('/src/config.ts');
      _setCreative(true);_setFlying(true);_setDead(false);_setFallDist(0);
      player.health=20;player.pos.set(${x},${y},${z});player.vel.set(0,0,0);player.yaw=${yaw};player.pitch=${pitch};return true
    })()`);
    await pause(800); // 精简：2s→0.8s
    const waited = await waitCore();
    await pause(600); // 精简：1.5s→0.6s
    const metrics = await evaluate(`(async()=>{
      const {renderer,scene,camera}=await import('/src/render.ts');
      const {chunks,ckey}=await import('/src/world.ts');
      const {player}=await import('/src/player.ts');
      const {horizonProxyState}=await import('/src/mesher.ts');
      const {streamDiagnostics}=await import('/src/stream.ts');
      const {cacheStats}=await import('/src/cache.ts');
      const {meshPoolStats,meshFallbackStats}=await import('/src/mesher.ts');
      const {getW}=await import('/src/wasm/registry.ts');
      const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);
      let coreMissing=0; const missing=[];
      for(let dz=-4;dz<=4;dz++)for(let dx=-4;dx<=4;dx++){
        const c=chunks.get(ckey(pcx+dx,pcz+dz)); if(!c||(!c.mesh&&!c.wmesh)){coreMissing++;missing.push({cx:pcx+dx,cz:pcz+dz,maxY:c?.maxY,lodFar:c?.lodFar});}
      }
      const frame=await new Promise(resolve=>{let count=0,last=performance.now(),worst=0;const start=last,samples=[];
        const tick=now=>{const dt=now-last;samples.push(dt);worst=Math.max(worst,dt);last=now;count++;if(now-start>=2000){const sorted=samples.slice().sort((a,b)=>a-b),q=p=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))]||0;resolve({fps:count*1000/(now-start),p50Ms:q(.50),p95Ms:q(.95),p99Ms:q(.99),longFrames:samples.filter(v=>v>50).length,worstMs:worst});}else requestAnimationFrame(tick)};requestAnimationFrame(tick)});
      renderer.render(scene,camera);
      const mem=performance.memory ? {usedJSHeapSize:performance.memory.usedJSHeapSize,totalJSHeapSize:performance.memory.totalJSHeapSize,jsHeapSizeLimit:performance.memory.jsHeapSizeLimit} : null;
      const w=getW();
      return {...frame,coreMissing,missing,chunks:chunks.size,proxy:horizonProxyState(4),calls:renderer.info.render.drawCalls,triangles:renderer.info.render.triangles,
        geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,objects:scene.children.length,
        memory:mem,wasmBytes:w?.data?.buffer?.byteLength || 0,stream:streamDiagnostics(),cache:cacheStats(),
        meshPool:{...meshPoolStats},meshFallback:{...meshFallbackStats}};
    })()`);
    assert.equal(metrics.coreMissing, 0, `${label}: incomplete 9x9 player core${waited.converged ? '' : ' [core wait timed out]'} missing=${JSON.stringify(metrics.missing)}`);
    assert.equal(metrics.proxy.near, 0, `${label}: visual-only proxy leaked into interaction range`);
    assert.equal(metrics.proxy.overlapsNear, 0, `${label}: far proxy overlaps real geometry in interaction range`);
    // 软件渲染下 rd=48 的远景视点可能低到 2 FPS 左右：只要求渲染没有停摆
    assert.ok(metrics.fps > (software ? 1 : 10), `${label}: browser rendered below ${software ? 1 : 10} FPS`);
    results.push({ label, x, y, z, coreWait: waited.converged ? 'converged' : 'timeout', ...metrics });
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(out, `${label}.png`), Buffer.from(shot.data, 'base64'));
  }
  assert.equal(errors.length, 0, JSON.stringify(errors));
  const report = { results, errors, commitSha, worktreeDirty, wasmSha };
  await fs.writeFile(path.join(out, 'audit.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
});
