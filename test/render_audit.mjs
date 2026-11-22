// Real browser/GPU coverage, continuous LOD/rotation stability, screenshots,
// and complete registry icon coverage.
// Only the server and browser spawned here are stopped.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolveSpawnableBrowser } from './browser_path.mjs';
const root=path.resolve('.'), out=path.join(root,'test/artifacts');
const commitSha=(()=>{try{return execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();}catch{return 'unknown';}})();
const worktreeDirty=(()=>{try{return !!execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim();}catch{return true;}})();
const wasmSha=await fs.readFile(path.join(root,'src/wasm/mcvoxel.wasm')).then(b=>crypto.createHash('sha256').update(b).digest('hex')).catch(()=> 'missing');
await fs.mkdir(out,{recursive:true});
// 清理上次运行遗留的同前缀浏览器 profile（运行被中断时不会自删）
const tmpRoot=path.join(root,'node_modules/.tmp');
await Promise.all((await fs.readdir(tmpRoot).catch(()=>[])).filter(n=>n.startsWith('render-audit-')).map(n=>fs.rm(path.join(tmpRoot,n),{recursive:true,force:true}).catch(()=>{}))); // 回收站 shim 批量阈值会让清理失败，不阻塞审计
const profile=path.join(root,'node_modules/.tmp','render-audit-'+Date.now());
const chrome = await resolveSpawnableBrowser();
const port=8767, debug=9447;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--port',String(port),'--strictPort'],{stdio:'ignore',windowsHide:true});
let browser,ws; const errors=[]; const results=[];
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,ms=45000) { const end=Date.now()+ms; while(Date.now()<end){try{const r=await fn();if(r)return r;}catch{} await pause(250);}throw Error('timeout'); }
try {
  await until(async()=> (await fetch(`http://localhost:${port}`)).ok);
  browser=spawn(chrome,['--headless=new',
    '--no-proxy-server',`--user-data-dir=${profile}`,`--remote-debugging-port=${debug}`,'--no-first-run','--enable-unsafe-swiftshader','--window-size=1365,900','about:blank'],{stdio:'ignore',windowsHide:true});
  const pages=await until(async()=>{const p=await (await fetch(`http://localhost:${debug}/json`)).json(); return p.find(x=>x.type==='page'&&x.url==='about:blank')||p.find(x=>x.type==='page');});
  ws=new WebSocket(pages.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  let id=0; const pending=new Map();
  ws.onmessage=event=>{const m=JSON.parse(event.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(Error(JSON.stringify(m.error))):p?.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);};
  const send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));});
  const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
  await send('Runtime.enable');await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1365,height:900,deviceScaleFactor:1,mobile:false});
  // 软件渲染（SwiftShader / llvmpipe，无 GPU 的 CI）下流送慢一个数量级：
  // 给核心区更长的收敛时间，但「7×7 核心区必须完整」的断言不放宽。
  const gpuName=await evaluate(`(()=>{const c=document.createElement('canvas');const gl=c.getContext('webgl2')||c.getContext('webgl');if(!gl)return '';const ext=gl.getExtension('WEBGL_debug_renderer_info');return ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):''})()`).catch(()=> '');
  const software=/swiftshader|llvmpipe|software|basic render/i.test(gpuName);
  console.log('[audit] renderer:',gpuName||'(unknown)');
  const waitCore=async()=>{
    const end=Date.now()+(software?120000:25000);
    while(Date.now()<end){
      const left=await evaluate(`(async()=>{const {chunks,ckey}=await import('/src/world.ts');const {player}=await import('/src/player.ts');const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);let n=0;for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){const c=chunks.get(ckey(pcx+dx,pcz+dz));if(!c||(!c.mesh&&!c.wmesh))n++;}return n})()`);
      if(left===0)return true;
      await pause(800);
    }
    return false;
  };
  // --backends=wasm,auto 快速冒烟（verify 用）：减少浏览器轮次；断言不变，js/worker 由 verify:full 覆盖
  const BACKEND_FILTER=(process.argv.find(a=>a.startsWith('--backends='))||'').split('=')[1];
  const ALL_BACKENDS=[['wasm','pool=0'],['js','nowasm=1&pool=0'],['worker','pool=1'],['auto','pool=0']];
  const BACKENDS=BACKEND_FILTER?ALL_BACKENDS.filter(([l])=>BACKEND_FILTER.split(',').includes(l)):ALL_BACKENDS;
  for (const [label,query] of BACKENDS) {
    await send('Page.navigate',{url:`http://localhost:${port}/?demo=1&fresh=1&rd=6&time=6000&gl2=${label==='auto'?0:1}&smaa=0&${query}`});
    await until(()=>evaluate('!!window.GAME'),60000);await pause(1500); // 精简：4s→1.5s
    await waitCore();
    console.log(`[audit] ${label}: core converged`);
    const runtime=await evaluate(`(async()=>{const c=await import('/src/config.ts');const s=await import('/src/stream.ts');const w=await import('/src/wasm/wasm.ts');return {requestedRd:new URLSearchParams(location.search).get('rd'),effectiveRd:c.RD,seed:c.SEED,fantasy:c.FANTASY_WORLD,wasm:!!w.W,workerReady:!!s.stream?.workers?.length};})()`);
    const coverage=label==='js'?{skipped:true,backend:'js'}:await evaluate(`(async()=>{
      const {loadKernel}=await import('/src/wasm/kernel.ts');const K=await loadKernel(1337,34);
      const n=16*16*512;K.data.fill(0);K.light.fill(255);const a=K.data.subarray(4*n,5*n);
      let expected=0,actual=0;
      for(let z=0;z<16;z++)for(let x=0;x<16;x++)for(let y=1;y<=2+(x*13+z*7)%31+(x===4&&z===12?55:0);y++)a[x+z*16+y*256]=3;
      const at=(x,y,z)=>x<0||x>15||z<0||z>15||y<0||y>=512?0:a[x+z*16+y*256];
      for(let z=0;z<16;z++)for(let x=0;x<16;x++)for(let y=1;y<100;y++)if(at(x,y,z))for(const [dx,dy,dz]of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]])if(!at(x+dx,y+dy,z+dz))expected++;
      const rc=K.meshChunk(0,0,100,Array(9).fill(100),Array(9).fill(n));if(rc)throw Error('kernel mesh '+rc);
      for(let q=0;q<K.counts[0]*3;q+=12){const p=K.oPos;const ax=p[q+3]-p[q],ay=p[q+4]-p[q+1],az=p[q+5]-p[q+2],bx=p[q+9]-p[q],by=p[q+10]-p[q+1],bz=p[q+11]-p[q+2];actual+=Math.hypot(ay*bz-az*by,az*bx-ax*bz,ax*by-ay*bx);}
      if(actual!==expected)throw Error('missing voxel faces '+actual+' / '+expected);
      return {expected,actual};
    })()`);
    console.log(`[audit] ${label}: coverage done`);
    const details=await evaluate(`(async()=>{
      const {renderer,scene,camera}=await import('/src/render.ts');
      const {BLOCKS,ITEMS}=await import('/src/blocks.ts');
      const {iconFor,itemSpriteGeometry}=await import('/src/creative.ts');
      const {player}=await import('/src/player.ts');
      const {ckey}=await import('/src/world.ts');
      let covered=0;
      for(const id of [...Object.keys(BLOCKS),...Object.keys(ITEMS)]){
        const cv=iconFor(+id),px=cv.getContext('2d').getImageData(0,0,48,48).data;
        if(!px.some((v,i)=>i%4===3&&v>0))throw Error('blank icon '+id);
        if(ITEMS[id] && !itemSpriteGeometry(+id).attributes.position.count)throw Error('empty model '+id);
        covered++;
      }
      const {chunks}=await import('/src/world.ts');
      const {ATLAS_COLS,ATLAS_ROWS,tileUV}=await import('/src/tileuv.ts');
      const cellSkip=${label === 'js'};
      const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);
      let coreMissing=0;
      for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){
        const c=chunks.get(ckey(pcx+dx,pcz+dz));
        if(!c||(!c.mesh&&!c.wmesh))coreMissing++;
      }
      let faces=0;const bad=[];const badUv=[];
      for(const c of chunks.values()) {
        const g=c.mesh?.geometry;if(!g?.attributes.tileOrigin)continue;
        const p=g.attributes.position.array,tiles=g.attributes.tileOrigin.array;
        for(let q=0;q<p.length;q+=12){
          const ax=p[q+3]-p[q],ay=p[q+4]-p[q+1],az=p[q+5]-p[q+2],bx=p[q+6]-p[q],by=p[q+7]-p[q+1],bz=p[q+8]-p[q+2];
          const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;
          const f=Math.abs(nx)>0.001&&Math.abs(ny)<0.001&&Math.abs(nz)<0.001?(nx>0?0:1):Math.abs(ny)>0.001&&Math.abs(nx)<0.001&&Math.abs(nz)<0.001?(ny>0?2:3):Math.abs(nz)>0.001&&Math.abs(nx)<0.001&&Math.abs(ny)<0.001?(nz>0?4:5):-1;
          if(f<0)continue;
          const x=Math.floor((p[q]+p[q+3]+p[q+6]+p[q+9])/4-Math.sign(nx)*0.001),y=Math.floor((p[q+1]+p[q+4]+p[q+7]+p[q+10])/4-Math.sign(ny)*0.001),z=Math.floor((p[q+2]+p[q+5]+p[q+8]+p[q+11])/4-Math.sign(nz)*0.001);
          if(x<0||x>15||z<0||z>15||y<0||y>=512)continue;
          const b=c.data[x+z*16+y*256];if(!BLOCKS[b]||[20,21,22,23,28,41,42,43,44,45].includes(b))continue;
          // tileOrigin 是"图集单元格"坐标：列 = u，行 = (ROWS-1) - v（图集 8 列 × 16 行）
          const t=tiles[q/3*2]+((ATLAS_ROWS-1)-tiles[q/3*2+1])*ATLAS_COLS;faces++;
          if(t!==BLOCKS[b].tiles[f]&&bad.length<10)bad.push({b,f,t,want:BLOCKS[b].tiles[f],x,y,z});
          // 单元格 → 真实图集 UV 必须落在该图块的贴图矩形内（材质公式 (origin+0.25+fract*0.5)/(COLS,ROWS)）。
          // 只对 WASM/worker 单元格路径成立；JS 回退直接用 tileUV，跳过。
          if(!cellSkip){
            const au=(tiles[q/3*2]+0.25)/ATLAS_COLS,av=(tiles[q/3*2+1]+0.25)/ATLAS_ROWS;
            const [tu0,tv0,tu1,tv1]=tileUV(BLOCKS[b].tiles[f]);
            if((au<tu0-0.001||au>tu1+0.001||av<tv0-0.001||av>tv1+0.001)&&badUv.length<10)badUv.push({b,f,au,av,want:[tu0,tv0,tu1,tv1],x,y,z});
          }
        }
      }
      if(bad.length)throw Error('face tile mismatch '+JSON.stringify(bad));
      if(badUv.length)throw Error('atlas uv mismatch '+JSON.stringify(badUv));
      renderer.render(scene,camera);
      return {covered,faces,coreMissing,backend:renderer.backend.isWebGPUBackend?'webgpu':'webgl2',chunks:GAME.chunkCount(),fallback:globalThis.__mcMeshFallback};
    })()`);
    assert.ok(details.chunks>0);
    assert.equal(details.coreMissing,0,`${label}: missing ${details.coreMissing}/49 meshes in 7x7 player core`);
    console.log(`[audit] ${label}: details done (faces=${details.faces}, covered=${details.covered})`);
    const stability=await evaluate(`(async()=>{
      const {scene}=await import('/src/render.ts');
      const {player}=await import('/src/player.ts');
      const {_setFlying}=await import('/src/config.ts');
      const {chunks}=await import('/src/world.ts');
      const {terrainCoverageState}=await import('/src/mesher.ts');
      const tracked=[];
      for(const c of chunks.values())if(c.mesh||c.wmesh)tracked.push([c.cx,c.cz]);
      let forcedHidden=0,handoffGaps=0,transitioned=0;const gapSamples=[];
      GAME.setCreative(true);_setFlying(true);player.pos.y=180;
      for(let frame=0;frame<120;frame++){
        player.pos.x+=0.75;
        player.yaw=(frame/120)*Math.PI*4;
        await new Promise(requestAnimationFrame);
        for(const o of scene.children)if(o.userData?.terrainManaged&&o.visible===false)forcedHidden++;
        for(const [cx,cz] of tracked){
          const s=terrainCoverageState(cx,cz);
          if(!s.lodFar)continue;
          transitioned++;
          if(!s.local&&!s.far&&!s.horizon){handoffGaps++;if(gapSamples.length<12)gapSamples.push({frame,cx,cz,px:player.pos.x,pz:player.pos.z,...s});}
        }
      }
      return {frames:120,forcedHidden,handoffGaps,transitioned,gapSamples};
    })()`);
    assert.equal(stability.forcedHidden,0,`${label}: terrain was forcibly hidden during camera rotation`);
    assert.equal(stability.handoffGaps,0,`${label}: ${stability.handoffGaps} uncovered LOD handoff frames ${JSON.stringify(stability.gapSamples)}`);
    results.push({label,requested:Object.fromEntries(new URLSearchParams(`rd=6&time=6000&gl2=${label==='auto'?0:1}&smaa=0&${query}`)),runtime,coverage,...details,stability,commitSha,worktreeDirty,wasmSha});
    console.log(`[audit] ${label}: stability done`);
    const shot=await send('Page.captureScreenshot',{format:'png'});
    await fs.writeFile(path.join(out,`world-${label}.png`),Buffer.from(shot.data,'base64'));
    if(label==='wasm' && process.argv.includes('--sheets')) {
      // 注册表总图是人工排查用的产物：1700+ 图标拼成 ~960×20000 画布再经 CDP 回传 base64，
      // 在集显/无头 Chrome 上可能卡住数分钟。图标覆盖率已由 details 段逐项断言，
      // 因此默认不生成；需要看图时显式加 --sheets。
      console.log(`[audit] ${label}: registry sheet start`);
      const sheet=await evaluate(`(async()=>{
        const {BLOCKS,ITEMS,nameOf}=await import('/src/blocks.ts');const {iconFor}=await import('/src/creative.ts');
        const ids=[...Object.keys(BLOCKS),...Object.keys(ITEMS)];const cv=document.createElement('canvas');cv.width=960;cv.height=Math.ceil(ids.length/10)*96;
        const g=cv.getContext('2d');g.fillStyle='#20272c';g.fillRect(0,0,cv.width,cv.height);g.imageSmoothingEnabled=false;g.textAlign='center';g.font='12px sans-serif';
        ids.forEach((id,i)=>{const x=i%10*96,y=Math.floor(i/10)*96;g.drawImage(iconFor(+id),x+24,y+6);g.fillStyle='#eeeeee';g.fillText(nameOf(+id),x+48,y+72,94);g.fillStyle='#87979e';g.fillText(id,x+48,y+88);});return cv.toDataURL('image/png').split(',')[1];
      })()`);
      await fs.writeFile(path.join(out,'registry-icons.png'),Buffer.from(sheet,'base64'));
      console.log(`[audit] ${label}: registry sheet done`);
    }
  }
  assert.ok(results.some(result=>result.stability.transitioned>0),'LOD handoff was not exercised by any renderer path');
  assert.equal(errors.length,0,JSON.stringify(errors));
  await fs.writeFile(path.join(out,'render-audit.json'),JSON.stringify({results,errors,softwareRenderer:software,gpuName},null,2));
  console.log(JSON.stringify({results,errors,softwareRenderer:software,gpuName},null,2));
} finally {
  ws?.close();browser?.kill();server.kill();
  // Chrome may release Crashpad files a moment after kill; cleanup failure must
  // not turn a successful rendering audit into a false negative.
  try { await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:120}); } catch { /* diagnostic temp only */ }
}
