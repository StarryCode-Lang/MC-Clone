// 单类文明近景终验：先在中心预热，再强制物化/网格化主体邻域并同步组缓冲，
// 最后传送取景相机截图，避免 SwiftShader 流送预算造成主体缺失或旧组缓冲。
import fs from 'node:fs/promises';
import path from 'node:path';
import { withBrowser, probeRenderer } from './_browser_harness.mjs';

const kind = process.env.CIV_KIND || 'seraph';
const presets = {
  aurelian: { dist: 420, camY: 420, targetY: 420, fov: 60 },
  voidchoir: { dist: 380, camY: 420, targetY: 420, fov: 60 },
  mycelia: { dist: 380, camY: 380, targetY: 380, fov: 60 },
  prism: { dist: 380, camY: 390, targetY: 390, fov: 60 },
  titan: { dist: 380, camY: 455, targetY: 455, fov: 60 },
  jovian: { dist: 360, camY: 430, targetY: 430, fov: 60 },
  seraph: { dist: 350, camY: 470, targetY: 470, fov: 60 },
  cloudreef: { dist: 300, camY: 420, targetY: 420, fov: 60 },
};
const preset = presets[kind] || presets.seraph;
const envNumber = (name, fallback) => process.env[name] === undefined ? fallback : Number(process.env[name]);
const dist = envNumber('CIV_DIST', preset.dist);
const root = path.resolve('.');
const out = path.join(root, 'test/artifacts/wonder-civ');
await fs.mkdir(out, { recursive: true });
const port = Number(process.env.CIV_PORT || 8774), debug = Number(process.env.CIV_DEBUG || 9454);
const width = envNumber('CIV_WIDTH', 1600), height = envNumber('CIV_HEIGHT', 900);
await withBrowser({
  root, port, debug,
  profile: path.join(root, 'node_modules/.tmp', `civ-close-${kind}-${Date.now()}`),
  profilePrefix: 'civ-close-',
  extraChromeArgs: [`--window-size=${width},${height}`],
  untilTimeout: 90000, untilInterval: 250,
}, async ({ send, evaluate, pause, until, errors }) => {
  await send('Runtime.enable');
  await send('Page.enable');
  // 验收期间禁用 Vite HMR：其他代理编辑 src 时不得重载页面或清空强制网格。
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*@vite/client*'] });
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://localhost:${port}/?world=fantasy&demo=1&fresh=1&rd=16&time=6000&gl2=1&smaa=0&hand=0&fov=${envNumber('CIV_FOV', preset.fov)}&clouds=0&drs=0` });
  await until(() => evaluate('!!window.GAME && globalThis.__rendererState === "ready"'), 90000, 250);
  const renderer = await probeRenderer(evaluate);
  const spot = await evaluate(`(async()=>{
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
  if (!spot) throw new Error(`[close] no center for ${kind}`);
  let autoDirection = null;
  if (process.env.CIV_DIR_X === undefined && process.env.CIV_DIR_Z === undefined) {
    // worldgen 已在 spot 查询中加载；从模块缓存取所有结构中心，选择前景/背景净空最大的方向。
    autoDirection = await evaluate(`(async()=>{
      const wg=await import('/src/worldgen.ts');
      const centers=[];
      const keep=/^(aurelian|voidchoir|mycelia|prism|titan|jovian|seraph|cloudreef|orbital|megatower|skycastle|airship)Center$/;
      for(const [name,fn] of Object.entries(wg)){
        if(!keep.test(name)||typeof fn!=='function'||fn.length<2) continue;
        for(let rz=-24;rz<=24;rz++)for(let rx=-24;rx<=24;rx++){
          try{const c=fn(rx,rz);if(c&&Number.isFinite(c.x)&&Number.isFinite(c.z)&&Math.hypot(c.x-(${spot.x}),c.z-(${spot.z}))>2)centers.push({x:c.x,z:c.z,name});}catch{}
        }
      }
      let best=null;
      for(let i=0;i<48;i++){
        const a=i/48*Math.PI*2,dx=Math.cos(a),dz=Math.sin(a);
        const camX=(${spot.x})+dx*${dist},camZ=(${spot.z})+dz*${dist};
        const backX=(${spot.x})-dx*${dist},backZ=(${spot.z})-dz*${dist};
        const vx=(${spot.x})-camX,vz=(${spot.z})-camZ,vl=Math.hypot(vx,vz)||1;
        let clearance=1e9, blockers=0;
        for(const c of centers){
          const ax=c.x-camX,az=c.z-camZ,al=Math.hypot(ax,az)||1;
          // 只惩罚真正进入取景锥（约 ±66°）的结构；侧后方结构允许保留环境感。
          const front=(ax*vx+az*vz)/(al*vl);
          if(al<760&&front>0.4){clearance=Math.min(clearance,al);blockers++;}
          clearance=Math.min(clearance,Math.hypot(c.x-backX,c.z-backZ));
        }
        const planetPenalty=Math.max(0,-dz)*60;
        const score=clearance-planetPenalty;
        if(!best||score>best.score)best={dirX:dx,dirZ:dz,clearance,score,blockers,nearby:centers.length};
      }
      return best;
    })()`);
  }
  const dirX = envNumber('CIV_DIR_X', autoDirection?.dirX ?? 0.7071), dirZ = envNumber('CIV_DIR_Z', autoDirection?.dirZ ?? -0.7071);
  const dirLength = Math.hypot(dirX, dirZ) || 1;
  const nx = dirX / dirLength, nz = dirZ / dirLength;
  const px = spot.x + dist * nx, pz = spot.z + dist * nz;
  const yaw = Math.atan2(-(spot.x - px), -(spot.z - pz));
  const camY = envNumber('CIV_CAMY', preset.camY);
  const targetY = envNumber('CIV_TARGETY', preset.targetY);
  const pitch = Math.atan2(targetY - camY, dist);

  // 中心预热：真实 player 先到主体上方，驱动中心区块数据与光照流送。
  await evaluate(`(async()=>{
    const g=window.GAME;
    const {_setCreative,_setFlying,_setDead,_setFallDist}=await import('/src/config.ts');
    _setCreative(true);_setFlying(true);_setDead(false);_setFallDist(0);
    g.player.health=20;g.player.pos.set(${spot.x},${camY},${spot.z});g.player.vel.set(0,0,0);
    g.player.yaw=${yaw};g.player.pitch=${pitch};
    document.getElementById('hud')?.style.setProperty('display','none');
    const inv=await import('/src/inventory.ts'); if(inv.handItemModel) inv.handItemModel.visible=false; inv.heldGroup.visible=false;
    const steve=await import('/src/steve.ts'); if(steve.armR) steve.armR.visible=false;
    return true;
  })()`);
  await pause(Number(process.env.CIV_CENTER_WARM || 18000));

  // 强制物化并建网；显式标记组脏，再在同步循环内完全清空 dirty。
  const forced = await evaluate(`(async()=>{
    const w=await import('/src/world.ts'); const m=await import('/src/mesher.ts'); const cg=await import('/src/chunk_group.ts');
    const scx=Math.floor((${spot.x})/16), scz=Math.floor((${spot.z})/16);
    const radius=${envNumber('CIV_RADIUS', kind === 'aurelian' || kind === 'seraph' ? 12 : 10)};
    let materialized=0,meshed=0,skipped=0; const failures=[];
    for(let dz=-radius;dz<=radius;dz++) for(let dx=-radius;dx<=radius;dx++){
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
    return {radius,materialized,meshed,skipped,failures,rebuilt,passes,groups:cg.chunkGroupStats()};
  })()`);
  if (forced.failures.length || forced.groups.dirty !== 0) {
    throw new Error(`[close] incomplete forced mesh: ${JSON.stringify(forced)}`);
  }

  // 回到最终取景位置，等待真实帧上传组缓冲并稳定画面。
  await evaluate(`(async()=>{
    const g=window.GAME; g.player.pos.set(${px},${camY},${pz});g.player.vel.set(0,0,0);
    g.player.yaw=${yaw};g.player.pitch=${pitch}; return true;
  })()`);
  await pause(Number(process.env.CIV_SETTLE || 6000));
  const finalGroupSync = await evaluate(`(async()=>{
    const cg=await import('/src/chunk_group.ts'); let rebuilt=0,passes=0;
    while(cg.chunkGroupStats().dirty>0 && passes<30){
      const before=cg.chunkGroupStats().dirty; rebuilt+=cg.rebuildDirtyGroups(1000,4096); passes++;
      if(cg.chunkGroupStats().dirty>=before) break;
    }
    return {rebuilt,passes,groups:cg.chunkGroupStats()};
  })()`);
  if (finalGroupSync.groups.dirty !== 0) throw new Error(`[close] final groups dirty: ${JSON.stringify(finalGroupSync)}`);
  await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
  const info = await evaluate(`(async()=>{
    const {chunks}=await import('/src/world.ts'); const cg=await import('/src/chunk_group.ts');
    const {renderer}=await import('/src/render.ts'); const wc=await import('/src/wonders/wonder_civ.ts');
    let meshed=0; for(const c of chunks.values()) if(c.mesh||c.wmesh) meshed++;
    const p=window.GAME.player.pos;
    return {kind:'${kind}',spot:{x:${spot.x},z:${spot.z},h:${spot.h}},actual:{x:p.x,y:p.y,z:p.z},
      meshed,chunks:chunks.size,groups:cg.chunkGroupStats(),triangles:renderer.info.render.triangles,
      drawCalls:renderer.info.render.drawCalls,clear:wc.civAirspaceAt(${spot.x},${spot.z})};
  })()`);
  if (Math.hypot(info.actual.x - px, info.actual.y - camY, info.actual.z - pz) > 1) {
    throw new Error(`[close] camera reset before capture: ${JSON.stringify(info.actual)}`);
  }
  if (errors.length) throw new Error(`[close] browser errors before capture: ${JSON.stringify(errors.slice(0, 2))}`);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const pngPath = path.join(out, `${kind}-close.png`);
  await fs.writeFile(pngPath, Buffer.from(shot.data, 'base64'));
  const report = {
    kind, capturedAt: new Date().toISOString(), png: path.relative(root, pngPath).replaceAll('\\', '/'),
    center: { x: spot.x, z: spot.z, terrainH: spot.h },
    camera: { x: px, y: camY, z: pz, targetY, yaw, pitch, dist, dirX: nx, dirZ: nz },
    renderer, autoDirection, forced, finalGroupSync, ...info, errors: [...errors],
    note: '本地 headless 截图验收；记录实际 renderer，截图只证明视觉完整性，不代表性能结论。',
  };
  const jsonPath = path.join(out, `${kind}-close.json`);
  await fs.writeFile(jsonPath, JSON.stringify(report, null, 2));
  console.log('[close]', JSON.stringify(report));
});
