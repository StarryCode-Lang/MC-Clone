// 八文明巨构「改前/改后」固定镜头取证脚本。
//
// 用法（在仓库根目录执行）：
//   node tools/civ_design_shots.mjs --phase=before
//   node tools/civ_design_shots.mjs --phase=after --kinds=aurelian,seraph
//   VIDEO=1 node tools/civ_design_shots.mjs --phase=after
//
// 口径：
//   * headless 视口 2560×1440（物理屏宽仅 2520，无法前台原生 2K；此处用 headless
//     device metrics 视口达到 2560×1440，报告中必须写明这一点）。
//   * 种子 1337、rd=16、time=6000、gl2=1、smaa=0、clouds=0、drs=0、hand=0、fov=60，
//     before/after 两轮逐项一致。
//   * 每类四镜头：far 远景全貌 / mid 中景结构 / close 近景细部 / inside 可探索近距视角。
//   * VIDEO=1 时另录一段「飞入 → 绕飞 → 穿行」webm（页内 canvas.captureStream + MediaRecorder）。
//
// 只读取 / 驱动浏览器与既有模块，不改任何 src 源码。
import fs from 'node:fs/promises';
import path from 'node:path';
import { withBrowser, provenance } from '../test/_browser_harness.mjs';

const root = path.resolve('.');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const PHASE = arg('phase', 'before');
const KINDS = arg('kinds', '').split(',').filter(Boolean);
const WIDTH = Number(arg('width', '2560'));
const HEIGHT = Number(arg('height', '1440'));
const VIDEO = process.env.VIDEO === '1';
// STILL=0 时跳过四镜头静态截图，只跑 VIDEO=1 录像，减少单页驻留与内存占用（分批防 headless 崩溃）。
const STILL = process.env.STILL !== '0';
const outRoot = path.join(root, 'test/artifacts/civ-design', PHASE);
await fs.mkdir(outRoot, { recursive: true });

// 每类名义结构中心高度（cy）与基准环绕半径（d），沿用既有近景脚本口径。
const PRESETS = {
  aurelian:   { cy: 420, d: 420, radius: 12 },
  voidchoir: { cy: 420, d: 380, radius: 10 },
  mycelia:    { cy: 380, d: 380, radius: 10 },
  prism:      { cy: 390, d: 380, radius: 10 },
  titan:      { cy: 455, d: 380, radius: 10 },
  jovian:     { cy: 430, d: 360, radius: 10 },
  seraph:     { cy: 470, d: 350, radius: 12 },
  cloudreef:  { cy: 420, d: 300, radius: 10 },
};
// 四镜头：距离倍率 / 相机高度偏移 / 目标高度偏移 / fov
const VIEWS = {
  far:    { mul: 1.45, camDY: 0,   tgtDY: 0,  fov: 60 },
  mid:    { mul: 1.0,  camDY: 0,   tgtDY: 0,  fov: 60 },
  close:  { mul: 0.34, camDY: 0,   tgtDY: 0,  fov: 55 },
  inside: { mul: 0.08, camDY: -34, tgtDY: -6, fov: 62 },
};

const port = Number(process.env.CIV_PORT || 8793);
const debug = Number(process.env.CIV_DEBUG || 9462);
const { commitSha, worktreeDirty, wasmSha } = await provenance(root);

async function findCenter(evaluate, kind) {
  return evaluate(`(async()=>{
    const wg=await import('/src/worldgen.ts');
    const fn=wg['${kind}Center'];
    if(!fn) return null;
    let best=null,bd=1e9;
    for(let rz=-40;rz<=40;rz++)for(let rx=-40;rx<=40;rx++){
      const c=fn(rx,rz);
      if(c){const d=Math.hypot(c.x,c.z);if(d<bd){bd=d;best={x:c.x,z:c.z,h:c.h};}}
    }
    return best;
  })()`);
}

async function forceMesh(evaluate, spot, radius) {
  return evaluate(`(async()=>{
    const w=await import('/src/world.ts'); const m=await import('/src/mesher.ts'); const cg=await import('/src/chunk_group.ts');
    const scx=Math.floor((${spot.x})/16), scz=Math.floor((${spot.z})/16);
    let materialized=0,meshed=0,skipped=0; const failures=[];
    for(let dz=-${radius};dz<=${radius};dz++) for(let dx=-${radius};dx<=${radius};dx++){
      const cx=scx+dx,cz=scz+dz;
      try{
        const c=w.getChunk(cx,cz); if(!c.data){skipped++;continue;} materialized++;
        c.meshVer=(c.meshVer||0)+1; c.lodFar=false;
        m.buildChunkMesh(c);
        cg.markChunkGroupDirty(cx,cz);
        if(c.mesh||c.wmesh) meshed++; else skipped++;
      }catch(e){failures.push({cx,cz,error:String(e)});}
    }
    let rebuilt=0,passes=0;
    while(cg.chunkGroupStats().dirty>0 && passes<30){
      const before=cg.chunkGroupStats().dirty;
      rebuilt+=cg.rebuildDirtyGroups(1000,4096); passes++;
      if(cg.chunkGroupStats().dirty>=before) break;
    }
    return {radius:${radius},materialized,meshed,skipped,failures,rebuilt,passes,groups:cg.chunkGroupStats()};
  })()`);
}

await withBrowser({
  root, port, debug,
  profile: path.join(root, 'node_modules/.tmp', `civ-design-${PHASE}-${Date.now()}`),
  profilePrefix: `civ-design-${PHASE}-`,
  extraChromeArgs: [`--window-size=${WIDTH},${HEIGHT}`],
  untilTimeout: 90000, untilInterval: 250,
}, async (ctx) => {
  const { send, evaluate, pause, until, errors } = ctx;
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*@vite/client*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
  const url = `http://localhost:${port}/?world=fantasy&demo=1&fresh=1&seed=1337&rd=16&time=6000&gl2=1&smaa=0&hand=0&fov=60&clouds=0&drs=0`;
  await send('Page.navigate', { url });
  await until(() => evaluate('!!window.GAME && globalThis.__rendererState === "ready"'), 90000, 250);
  const renderer = await evaluate(`(()=>{const c=document.createElement('canvas');const gl=c.getContext('webgl2')||c.getContext('webgl');if(!gl)return '';const e=gl.getExtension('WEBGL_debug_renderer_info');return e?String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)):''})()`).catch(() => '');

  const kinds = Object.keys(PRESETS).filter((k) => !KINDS.length || KINDS.includes(k));
  const report = { phase: PHASE, seed: 1337, viewport: { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1 },
    captureMode: 'headless device-metrics viewport (physical screen 2520 wide < 2560; not a full-screen native 2K capture)',
    url, renderer, commitSha, worktreeDirty, wasmSha, views: VIEWS, presets: PRESETS, shots: [], video: [] };

  for (const kind of kinds) {
    const preset = PRESETS[kind];
    const spot = await findCenter(evaluate, kind);
    if (!spot) { report.shots.push({ kind, error: 'no center' }); console.log('[design] no center', kind); continue; }

    // 自动选择净空最大的方位，避免前景被其他高塔/平台奇观挡住（沿用近景脚本口径）。
    const autoDir = await evaluate(`(async()=>{
      const wg=await import('/src/worldgen.ts');
      const centers=[];
      const keep=/^(aurelian|voidchoir|mycelia|prism|titan|jovian|seraph|cloudreef|orbital|megatower|skycastle|airship)Center$/;
      for(const [name,fn] of Object.entries(wg)){
        if(!keep.test(name)||typeof fn!=='function'||fn.length<2) continue;
        for(let rz=-24;rz<=24;rz++)for(let rx=-24;rx<=24;rx++){
          try{const c=fn(rx,rz);if(c&&Number.isFinite(c.x)&&Number.isFinite(c.z)&&Math.hypot(c.x-(${spot.x}),c.z-(${spot.z}))>2)centers.push({x:c.x,z:c.z});}catch{}
        }
      }
      let best=null;
      for(let i=0;i<48;i++){
        const a=i/48*Math.PI*2,dx=Math.cos(a),dz=Math.sin(a);
        const camX=(${spot.x})+dx*${preset.d},camZ=(${spot.z})+dz*${preset.d};
        const vx=(${spot.x})-camX,vz=(${spot.z})-camZ,vl=Math.hypot(vx,vz)||1;
        let clearance=1e9;
        for(const c of centers){
          const ax=c.x-camX,az=c.z-camZ,al=Math.hypot(ax,az)||1;
          const front=(ax*vx+az*vz)/(al*vl);
          if(al<760&&front>0.4) clearance=Math.min(clearance,al);
        }
        if(!best||clearance>best.clearance)best={dirX:dx,dirZ:dz,clearance};
      }
      return best;
    })()`);
    const dirX = autoDir?.dirX ?? 0.7071, dirZ = autoDir?.dirZ ?? -0.7071;

    await evaluate(`(async()=>{
      const g=window.GAME;
      const {_setCreative,_setFlying,_setDead,_setFallDist}=await import('/src/config.ts');
      _setCreative(true);_setFlying(true);_setDead(false);_setFallDist(0);
      g.player.health=20; g.player.pos.set(${spot.x},${preset.cy},${spot.z}); g.player.vel.set(0,0,0);
      document.getElementById('hud')?.style.setProperty('display','none');
      const inv=await import('/src/inventory.ts'); if(inv.handItemModel) inv.handItemModel.visible=false; inv.heldGroup.visible=false;
      const steve=await import('/src/steve.ts'); if(steve.armR) steve.armR.visible=false;
      return true;
    })()`);
    await pause(16000);
    const forced = await forceMesh(evaluate, spot, preset.radius);

    if (STILL) {
    const shots = [];
    for (const [view, v] of Object.entries(VIEWS)) {
      const dist = Math.max(14, preset.d * v.mul);
      const camX = spot.x + dist * dirX, camZ = spot.z + dist * dirZ;
      const camY = preset.cy + v.camDY, targetY = preset.cy + v.tgtDY;
      const yaw = Math.atan2(-(spot.x - camX), -(spot.z - camZ));
      const pitch = Math.atan2(targetY - camY, Math.hypot(spot.x - camX, spot.z - camZ) || 1);
      await evaluate(`(async()=>{
        const g=window.GAME;
        g.player.pos.set(${camX},${camY},${camZ}); g.player.vel.set(0,0,0);
        g.player.yaw=${yaw}; g.player.pitch=${pitch}; return true;
      })()`);
      await pause(view === 'far' ? 5000 : 3500);
      await evaluate(`(async()=>{const cg=await import('/src/chunk_group.ts');let p=0;while(cg.chunkGroupStats().dirty>0&&p<30){const b=cg.chunkGroupStats().dirty;cg.rebuildDirtyGroups(1000,4096);p++;if(cg.chunkGroupStats().dirty>=b)break;}return cg.chunkGroupStats();})()`);
      await evaluate(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      const png = path.join(outRoot, `${kind}-${view}.png`);
      await fs.writeFile(png, Buffer.from(shot.data, 'base64'));
      const info = await evaluate(`(async()=>{
        const {chunks}=await import('/src/world.ts'); const cg=await import('/src/chunk_group.ts');
        const {renderer}=await import('/src/render.ts');
        let meshed=0; for(const c of chunks.values()) if(c.mesh||c.wmesh) meshed++;
        const p=window.GAME.player.pos;
        return {meshed, chunks:chunks.size, triangles:renderer.info.render.triangles, drawCalls:renderer.info.render.drawCalls,
          pos:{x:p.x,y:p.y,z:p.z}, groups:cg.chunkGroupStats()};
      })()`);
      shots.push({ kind, view, png: path.relative(root, png).replaceAll('\\', '/'),
        center: { x: spot.x, z: spot.z, h: spot.h },
        camera: { x: camX, y: camY, z: camZ, targetY, yaw, pitch, dist, fov: v.fov }, forced, ...info });
      console.log(`[design] ${kind}/${view} tri=${info.triangles} calls=${info.drawCalls}`);
    }
    report.shots.push(...shots);
    }

    if (VIDEO) {
      const videoRes = await evaluate(`(async()=>{
        const cg=await import('/src/chunk_group.ts');
        const drain=()=>{let p=0;while(cg.chunkGroupStats().dirty>0&&p<30){const b=cg.chunkGroupStats().dirty;cg.rebuildDirtyGroups(1000,4096);p++;if(cg.chunkGroupStats().dirty>=b)break;}};
        const raf=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        const canvas=document.getElementById('game');
        const stream=canvas.captureStream(30);
        const cx=${spot.x}, cz=${spot.z}, cy=${preset.cy}, d=${preset.d};
        const dir=${dirX}, dirz=${dirZ};
        const lerp=(a,b,f)=>a+(b-a)*f;
        const codes=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'];
        let last=null;
        for(const mime of codes){
          if(!MediaRecorder.isTypeSupported(mime)) continue;
          drain(); await raf(); drain(); await raf();
          const rec=new MediaRecorder(stream,{mime,videoBitsPerSecond:5_000_000});
          const chunks=[]; rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data);};
          const done=new Promise(res=>{rec.onstop=res;});
          const t0=performance.now(),D=14000;
          const tick=()=>{
            const f=Math.min(1,(performance.now()-t0)/D);
            let r,y,az;
            if(f<0.33){const q=f/0.33;r=lerp(d*1.75,d*1.0,q);y=lerp(cy+24,cy,q);az=0;}
            else if(f<0.66){const q=(f-0.33)/0.33;r=d*1.0;y=cy;az=q*2.1;}
            else{const q=(f-0.66)/0.34;r=lerp(d*1.0,26,q);y=lerp(cy,cy-34,q);az=2.1;}
            const a=Math.atan2(dirz,dir)+az;
            const px=cx+Math.cos(a)*r,pz=cz+Math.sin(a)*r;
            const g=window.GAME; g.player.pos.set(px,y,pz); g.player.vel.set(0,0,0);
            g.player.yaw=Math.atan2(-(cx-px),-(cz-pz)); g.player.pitch=Math.atan2((cy-y),r);
            if(f<1) requestAnimationFrame(tick);
          };
          rec.start(300);
          requestAnimationFrame(tick);
          await new Promise(r=>setTimeout(r,D+300));
          try{rec.stop();}catch(e){}
          await done;
          const blob=new Blob(chunks,{type:mime});
          const ab=await blob.arrayBuffer();
          if(ab.byteLength>=4096){
            const bytes=new Uint8Array(ab); let bin=''; const CH=0x8000;
            for(let i=0;i<bytes.length;i+=CH){bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+CH));}
            return {mime,size:bytes.length,b64:btoa(bin)};
          }
          last={mime,size:ab.byteLength};
          await new Promise(r=>setTimeout(r,1000));
        }
        return last||{error:'no supported recorder'};
      })()`).catch((e) => ({ error: String(e) }));
      if (videoRes && !videoRes.error && videoRes.b64) {
        const webm = path.join(outRoot, `${kind}-flythrough.webm`);
        await fs.writeFile(webm, Buffer.from(videoRes.b64, 'base64'));
        report.video.push({ kind, webm: path.relative(root, webm).replaceAll('\\', '/'), mime: videoRes.mime, bytes: videoRes.size });
        console.log(`[design] ${kind} webm=${(videoRes.size/1048576).toFixed(2)}MB`);
      } else {
        report.video.push({ kind, error: videoRes?.error || 'recorder failed' });
        console.log(`[design] ${kind} video failed:`, videoRes?.error);
      }
    }
  }

  if (errors.length) console.log('[design] browser errors:', JSON.stringify(errors.slice(0, 3)));
  const jsonPath = path.join(outRoot, 'shots.json');
  // 合并已有结果：同 kind+view 覆盖，其余保留，便于分批采集。
  let prev = { shots: [], video: [] };
  try { prev = JSON.parse(await fs.readFile(jsonPath, 'utf8')); } catch { /* first run */ }
  const seen = new Set(report.shots.map((s) => `${s.kind}/${s.view}`));
  report.shots = [...prev.shots.filter((s) => !seen.has(`${s.kind}/${s.view}`)), ...report.shots];
  const vseen = new Set(report.video.map((v) => v.kind));
  report.video = [...prev.video.filter((v) => !vseen.has(v.kind)), ...report.video];
  await fs.writeFile(jsonPath, JSON.stringify(report, null, 2));
  console.log(`[design] wrote ${path.relative(root, jsonPath)}`);
});
