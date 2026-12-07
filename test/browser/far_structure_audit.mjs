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
const out = path.join(root, 'test/artifacts/far-structure-regression');
await fs.mkdir(out, { recursive: true }); // 产物目录可能被清理过，缺失时自动重建
const { commitSha, worktreeDirty, wasmSha } = await provenance(root);
// 清理上次运行遗留的同前缀浏览器 profile（运行被中断时不会自删）
await cleanupStaleProfiles(root, 'fantasy-viewpoints-');
// 多标签编排：外部已起好 server / Chrome 时用环境变量传入。
const sharedServerPort = Number.parseInt(process.env.MCC_AUDIT_SERVER_PORT || '', 10);
const sharedDebugPort = Number.parseInt(process.env.MCC_AUDIT_DEBUG_PORT || '', 10);
const port = sharedServerPort || 8771, debug = sharedDebugPort || 9451;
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
  await send('Page.navigate', { url: `http://localhost:${port}/?world=fantasy&lod=1&seed=3569415677&demo=1&fresh=1&rd=48&time=6000&gl2=1&smaa=0` });
  await until(() => evaluate('!!window.GAME'));
  // 软件渲染（SwiftShader / llvmpipe，常见于无 GPU 的 CI）帧率极低，流送也慢得多：
  // 此时放宽帧率下限并给核心区更长的收敛时间，但「9×9 核心区必须完整」的断言不放宽。
  // 用独立 canvas 取 GL 厂商串：不依赖游戏 renderer 的内部封装，WebGPU 后端下同样可用。
  const { gpuName, software } = await probeRenderer(evaluate);
  console.log('[audit] renderer:', gpuName);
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
      await pause(250);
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
    assert.equal(metrics.proxy.total, 0, `${label}: fantasy horizon drew a structure without voxel data`);
    assert.equal(metrics.proxy.near, 0, `${label}: visual-only proxy leaked into interaction range`);
    assert.equal(metrics.proxy.overlapsNear, 0, `${label}: far proxy overlaps real geometry in interaction range`);
    assert.ok(metrics.fps > (software ? 3 : 10), `${label}: browser rendered below ${software ? 3 : 10} FPS`);
    results.push({ label, x, y, z, ...metrics });
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(out, `${label}.png`), Buffer.from(shot.data, 'base64'));
  }
  // 在真实锻炉中找一块高于地形、面向相机露出的实体方块，核对远近网格交接。
  const titan = await evaluate(`(async()=>{
    const { H } = await import('/src/config.ts');
    const { SPAWN } = await import('/src/player.ts');
    const { genChunkData, heightAt, titanCenter, STRUCTURES } = await import('/src/worldgen.ts');
    const { COPPER_BLOCK, IRON_BLOCK } = await import('/src/blocks.ts');
    let site = null;
    let nearest = Infinity;
    for (let rz=-12; rz<=12; rz++) for (let rx=-12; rx<=12; rx++) {
      const c = titanCenter(rx, rz);
      if (!c) continue;
      const distance = Math.hypot(c.x-SPAWN.x, c.z-SPAWN.z);
      if (distance >= 220 && distance < nearest) { nearest = distance; site = c; }
    }
    if (!site) throw Error('No Titan site for this seed');
    const stamp = STRUCTURES.find(d => d.name === 'titan').stamp;
    const cz = site.z >> 4;
    // Choose the east-facing edge and verify the generated world's neighbour is air.
    for (let cx=(site.x >> 4)+7; cx>=(site.x >> 4); cx--) {
      const stamped = new Uint16Array(H*256);
      stamp(stamped, cx, cz, site);
      const data = genChunkData(cx, cz);
      const east = genChunkData(cx+1, cz);
      const z = site.z & 15;
      for (let lx=15; lx>=0; lx--) {
        const x = cx*16+lx;
        for (let y=H-2; y>=heightAt(x,site.z)+12; y--) {
          const i = lx + z*16 + y*256, t = data[i];
          if ((t === COPPER_BLOCK || t === IRON_BLOCK) && t === stamped[i]
              && (lx === 15 ? east[z*16+y*256] : data[i+1]) === 0) {
            return { cx, cz, x, y, z: site.z, t };
          }
        }
      }
    }
    throw Error('Titan stamp produced no matching exposed block');
  })()`);
  const approach = [];
  const target = JSON.stringify(titan);
  let flight;
  for (const [label, offset] of [['titan-voxel-lod', 192], ['titan-voxel-near', 32]]) {
    const trace = await evaluate(`(async()=>{
      const { player } = await import('/src/player.ts');
      const { terrainCoverageState } = await import('/src/mesher.ts');
      const p = ${target};
      function place(distance) {
        player.pos.set(p.x+distance,p.y+5,p.z+.5);
        player.vel.set(0,0,0); player.yaw=Math.PI/2; player.pitch=-Math.atan2(5,distance);
      }
      if (${offset} === 192) { place(192); return null; }
      return await new Promise(resolve => {
        const start = performance.now(), trace = { frames: 0, uncovered: 0 };
        const frame = now => {
          const t = Math.min(1,(now-start)/3000), coverage = terrainCoverageState(p.cx,p.cz);
          trace.frames++;
          if (!coverage.local && !coverage.far) trace.uncovered++;
          place(192+(32-192)*t);
          if (t === 1) resolve(trace);
          else requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      });
    })()`);
    if (trace) {
      flight = trace;
      assert.ok(flight.frames > 1, 'Titan approach did not sample a continuous flight');
      assert.equal(flight.uncovered, 0, 'Titan lost both voxel meshes during approach');
    }
    const readState = () => evaluate(`(async()=>{
      const { chunks, ckey, getBlock } = await import('/src/world.ts');
      const { terrainCoverageState } = await import('/src/mesher.ts');
      const p = ${target};
      const c = chunks.get(ckey(p.cx,p.cz)), coverage = terrainCoverageState(p.cx,p.cz);
      const i = (p.x&15)+(p.z&15)*16;
      const columns = c?.farColumns;
      let farId = 0;
      if (columns) for (let r=columns.offsets[i]; r<columns.offsets[i+1]; r+=4) {
        if (columns.runs[r]<=p.y && p.y<columns.runs[r+1]) { farId=columns.runs[r+2]; break; }
      }
      return { coverage, farId, nearId: coverage.local && c?.data ? getBlock(p.x,p.y,p.z) : 0 };
    })()`);
    const far = offset === 192;
    await until(async () => {
      const s = await readState();
      return far ? s.coverage.far && s.farId === titan.t : s.coverage.local && s.nearId === titan.t;
    }, software ? 120000 : 35000);
    const state = await readState();
    approach.push({ label, offset, ...state });
    console.log(label, JSON.stringify({ block: titan, ...state }));
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(out, `${label}.png`), Buffer.from(shot.data, 'base64'));
  }
  const surface = await evaluate(`(async()=>{
    const {createFarLod}=await import('/src/far_lod.ts');
    const {encodeFarColumns}=await import('/src/far_columns.ts');
    const {chunks,ckey}=await import('/src/world.ts');
    const {scene}=await import('/src/render.ts');
    const {player}=await import('/src/player.ts');
    const gx=Math.floor(player.pos.x/128), gz=Math.floor(player.pos.z/128);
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
        const cx=gx*8+x,cz=gz*8+z,key=ckey(cx,cz);saved.set(key,chunks.get(key));
        const d=x===0&&z===0?data:new Uint8Array(256*512);
        chunks.set(key,{cx,cz,data:null,farColumns:encodeFarColumns(d,29),maxY:29,
          tops:new Int16Array(256),topType:new Uint8Array(256),bots:null,botType:null,light:null,
          lodFar:x===0&&z===0,mesh:null,wmesh:null,dataFreed:true});
      }
      const areas=[];
      for(let pass=0;pass<2;pass++){
        lod.markFarDirty(gx*8,gz*8);lod.rebuild(1,10000);
        const group=lod.groups.get(gx+','+gz);const geo=group?.mesh?.geometry;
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
  const report = { surface, results, titan, approach, flight, errors, softwareRenderer: software, commitSha, worktreeDirty, wasmSha };
  await fs.writeFile(path.join(out, 'audit.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
});
