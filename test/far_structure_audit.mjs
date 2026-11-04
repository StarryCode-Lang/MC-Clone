// Supplied seed/viewpoints, far-and-return travel, and an actual far-mesh surface oracle.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolveSpawnableBrowser } from './browser_path.mjs';

const root = path.resolve('.');
const out = path.join(root, 'test/artifacts/far-structure-regression');
const commitSha = (() => { try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })();
const worktreeDirty = (() => { try { return !!execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim(); } catch { return true; } })();
const wasmSha = await fs.readFile(path.join(root, 'src/wasm/mcvoxel.wasm')).then(b => crypto.createHash('sha256').update(b).digest('hex')).catch(() => 'missing');
// 清理上次运行遗留的同前缀浏览器 profile（运行被中断时不会自删）
const tmpRoot = path.join(root, 'node_modules/.tmp');
await Promise.all((await fs.readdir(tmpRoot).catch(() => [])).filter(n => n.startsWith('fantasy-viewpoints-')).map(n => fs.rm(path.join(tmpRoot, n), { recursive: true, force: true }).catch(() => {})));
const profile = path.join(root, 'node_modules/.tmp', `fantasy-viewpoints-${Date.now()}`);
const chrome = await resolveSpawnableBrowser();
const port = 8771, debug = 9451;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { stdio: 'ignore', windowsHide: true });
let browser, ws;
const errors = [], results = [];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, timeout = 90000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { const value = await fn(); if (value) return value; } catch { /* retry */ }
    await pause(250);
  }
  throw new Error('timeout');
}

try {
  await fs.mkdir(out, { recursive: true });
  await until(async () => (await fetch(`http://localhost:${port}`)).ok);
  browser = spawn(chrome, [
    '--headless=new',
    '--no-proxy-server', `--user-data-dir=${profile}`, `--remote-debugging-port=${debug}`,
    '--no-first-run', '--enable-unsafe-swiftshader', '--window-size=1365,900', 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  const page = await until(async () => {
    const pages = await (await fetch(`http://localhost:${debug}/json`)).json();
    // 优先取空白页：Edge 会先给出扩展页，取错页面会让 CDP 一直等不到导航
    return pages.find(candidate => candidate.type === 'page' && candidate.url === 'about:blank') || pages.find(candidate => candidate.type === 'page');
  });
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const request = pending.get(message.id); pending.delete(message.id);
      message.error ? request?.reject(new Error(JSON.stringify(message.error))) : request?.resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id; pending.set(requestId, { resolve, reject });
    ws.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
    return response.result.value;
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1365, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://localhost:${port}/?world=fantasy&seed=3569415677&demo=1&fresh=1&rd=48&time=6000&gl2=1&smaa=0` });
  await until(() => evaluate('!!window.GAME'));
  // 软件渲染（SwiftShader / llvmpipe，常见于无 GPU 的 CI）帧率极低，流送也慢得多：
  // 此时放宽帧率下限并给核心区更长的收敛时间，但「9×9 核心区必须完整」的断言不放宽。
  // 用独立 canvas 取 GL 厂商串：不依赖游戏 renderer 的内部封装，WebGPU 后端下同样可用。
  const gpuName = await evaluate(`(()=>{const c=document.createElement('canvas');const gl=c.getContext('webgl2')||c.getContext('webgl');if(!gl)return '';const ext=gl.getExtension('WEBGL_debug_renderer_info');return ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):''})()`).catch(() => '');
  const software = /swiftshader|llvmpipe|software|basic render/i.test(gpuName);
  console.log('[audit] renderer:', gpuName || '(unknown)');
  if (software) console.log('[audit] software renderer detected: relaxed fps floor, longer settle window');

  const points = [
    ['reported-pyramid',142.9,108.5,267.7,-Math.PI/2],
    ['reported-towers',47.5,122.4,623.7,Math.PI/2],
    ['look-back',47.5,122.4,623.7,-Math.PI/2],
    ['far-away',400,150,623.7,Math.PI/2],
    ['return',47.5,122.4,623.7,-Math.PI/2],
  ];
  for (const [label, x, y, z, yaw] of points) {
    await evaluate(`(async()=>{
      const {player}=await import('/src/player.ts');
      const {_setCreative,_setFlying,_setDead,_setFallDist}=await import('/src/config.ts');
      _setCreative(true);_setFlying(true);_setDead(false);_setFallDist(0);
      player.health=20;player.pos.set(${x},${y},${z});player.vel.set(0,0,0);player.yaw=${yaw};player.pitch=-0.16;return true
    })()`);
    await pause(800); // 精简：2s→0.8s
    // 等 9×9 核心区收敛（软件渲染下每帧 200ms，固定等待不够用）
    const settleDeadline = Date.now() + (software ? 120000 : 30000);
    let coreLeft = 81;
    while (Date.now() < settleDeadline) {
      coreLeft = await evaluate(`(async()=>{const {chunks,ckey}=await import('/src/world.ts');const {player}=await import('/src/player.ts');const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);let n=0;for(let dz=-4;dz<=4;dz++)for(let dx=-4;dx<=4;dx++){const c=chunks.get(ckey(pcx+dx,pcz+dz));if(!c||(!c.mesh&&!c.wmesh))n++;}return n})()`);
      if (coreLeft === 0) break;
      await pause(1000);
    }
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
    console.log(label, JSON.stringify(metrics));
    assert.equal(metrics.coreMissing, 0, `${label}: incomplete 9x9 player core`);
    assert.equal(metrics.proxy.near, 0, `${label}: visual-only proxy leaked into interaction range`);
    assert.equal(metrics.proxy.overlapsNear, 0, `${label}: far proxy overlaps real geometry in interaction range`);
    assert.ok(metrics.fps > (software ? 3 : 10), `${label}: browser rendered below ${software ? 3 : 10} FPS`);
    results.push({ label, x, y, z, ...metrics });
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(out, `${label}.png`), Buffer.from(shot.data, 'base64'));
  }
  const surface = await evaluate(`(async()=>{
    const {createFarLod}=await import('/src/far_lod.ts');
    const {encodeFarColumns}=await import('/src/far_columns.ts');
    const {chunks,ckey}=await import('/src/world.ts');
    const {scene}=await import('/src/render.ts');
    const data=new Uint8Array(256*512);
    for(let z=0;z<16;z++)for(let x=0;x<16;x++)for(let y=10;y<30;y++)
      if(y===10||y===20||y===29||x===7)data[x+z*16+y*256]=3;
    const at=(x,y,z)=>x<0||x>=16||z<0||z>=16||y<0||y>=512?0:data[x+z*16+y*256];
    let expected=0;
    for(let z=0;z<16;z++)for(let x=0;x<16;x++)for(let y=10;y<30;y++)if(at(x,y,z))
      for(const [dx,dy,dz]of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]])if(!at(x+dx,y+dy,z+dz))expected++;
    const saved=new Map();
    const lod=createFarLod({disposeMeshGeo:m=>{if(m){scene.remove(m);m.geometry.dispose();}},registerCullMesh:()=>{},markHorizonDirtyForRegion:()=>{}});
    try{
      for(let z=-1;z<=8;z++)for(let x=-1;x<=8;x++){
        const key=ckey(x,z);saved.set(key,chunks.get(key));
        const d=x===0&&z===0?data:new Uint8Array(256*512);
        chunks.set(key,{cx:x,cz:z,data:null,farColumns:encodeFarColumns(d,29),maxY:29,
          tops:new Int16Array(256),topType:new Uint8Array(256),bots:null,botType:null,light:null,
          lodFar:x===0&&z===0,mesh:null,wmesh:null,dataFreed:true});
      }
      const areas=[];
      for(let pass=0;pass<2;pass++){
        lod.markFarDirty(0,0);lod.rebuild(1,10000);
        const group=lod.groups.get('0,0');const geo=group?.mesh?.geometry;
        if(!geo)throw Error('far group never completed');
        const p=geo.attributes.position.array,idx=geo.index.array;let area=0;
        for(let i=0;i<idx.length;i+=3){const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3;
          const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2];
          area+=Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)/2;
        }
        if(area!==expected)throw Error('far geometry missing faces '+area+'/'+expected);
        areas.push(area);
      }
      return {expected,areas,dataReleased:true};
    }finally{
      for(const g of lod.groups.values())for(const m of [g.mesh,g.wmesh])if(m){scene.remove(m);m.geometry.dispose();}
      for(const [key,c]of saved)c?chunks.set(key,c):chunks.delete(key);
    }
  })()`);
  assert.equal(errors.length, 0, JSON.stringify(errors));
  const report = { surface, results, errors, softwareRenderer: software, commitSha, worktreeDirty, wasmSha };
  await fs.writeFile(path.join(out, 'audit.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  ws?.close(); browser?.kill(); server.kill();
  try { await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }); } catch { /* temp only */ }
}
