// 单类文明近景截图：用 GAME.player 真实传送（不能用新 import 的 player 副本），
// 先预热核心区块，再退到取景距离；输出 test/artifacts/wonder-civ/<kind>-close.png。
import fs from 'node:fs/promises';
import path from 'node:path';
import { withBrowser } from './_browser_harness.mjs';

const kind = process.env.CIV_KIND || 'seraph';
const dist = Number(process.env.CIV_DIST || 140);
const root = path.resolve('.');
const out = path.join(root, 'test/artifacts/wonder-civ');
await fs.mkdir(out, { recursive: true });
const port = 8774, debug = 9454;
await withBrowser({
  root, port, debug,
  profile: path.join(root, 'node_modules/.tmp', `civ-close-${kind}-${Date.now()}`),
  profilePrefix: 'civ-close-',
  extraChromeArgs: ['--window-size=1600,900'],
  untilTimeout: 90000, untilInterval: 250,
}, async ({ send, evaluate, pause, until, errors }) => {
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://localhost:${port}/?world=fantasy&demo=1&fresh=1&rd=16&time=6000&gl2=1&smaa=0&hand=0&fov=90&clouds=0` });
  await until(() => evaluate('!!window.GAME'), 90000, 250);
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
  if (!spot) { console.log('[close] no center'); return; }
  const dirX = Number(process.env.CIV_DIR_X ?? 0.7071), dirZ = Number(process.env.CIV_DIR_Z ?? 0.7071);
  const px = spot.x + dist * dirX, pz = spot.z + dist * dirZ;
  const yaw = Math.atan2(-(spot.x - px), -(spot.z - pz));
  const camY = Number(process.env.CIV_CAMY || 380);
  const targetY = Number(process.env.CIV_TARGETY || 350);
  const pitch = Math.atan2(targetY - camY, dist);
  await evaluate(`(async()=>{
    const g=window.GAME;
    const {_setCreative,_setFlying,_setDead,_setFallDist}=await import('/src/config.ts');
    _setCreative(true);_setFlying(true);_setDead(false);_setFallDist(0);
    g.player.health=20;g.player.pos.set(${px},${camY},${pz});g.player.vel.set(0,0,0);
    g.player.yaw=${yaw};g.player.pitch=${pitch};
    document.getElementById('hud')?.style.setProperty('display','none');
    const inv=await import('/src/inventory.ts'); if(inv.handItemModel) inv.handItemModel.visible=false; inv.heldGroup.visible=false;
    const steve=await import('/src/steve.ts'); if(steve.armR) steve.armR.visible=false;
    return true;
  })()`);
  await pause(Number(process.env.CIV_WARM || 30000));
  await evaluate(`(async()=>{
    const g=window.GAME;
    g.player.pos.set(${px},${camY},${pz});g.player.vel.set(0,0,0);
    g.player.yaw=${yaw};g.player.pitch=${pitch};
    return true;
  })()`);
  await pause(Number(process.env.CIV_SETTLE || 45000));
  // 调试：强制网格化文明中心附近 7×7 区块，避免软件渲染流送预算不足导致主体缺失
  await evaluate(`(async()=>{
    const w=await import('/src/world.ts'); const m=await import('/src/mesher.ts');
    const scx=Math.floor(${spot.x}/16), scz=Math.floor(${spot.z}/16);
    let forced=0;
    for(let dz=-4;dz<=4;dz++) for(let dx=-4;dx<=4;dx++){
      const c=w.chunks.get(w.ckey(scx+dx,scz+dz)); if(!c||!c.data) continue;
      try{ const r=m.buildChunkMesh(c); m.applyMeshResult(c,r); forced++; }catch(e){}
    }
    return forced;
  })()`);
  const info = await evaluate(`(async()=>{
    const {chunks}=await import('/src/world.ts');
    let meshed=0; for(const c of chunks.values()) if(c.mesh||c.wmesh) meshed++;
    const p=window.GAME.player.pos;
    const w=await import('/src/world.ts'); const wc=await import('/src/wonder_civ.ts'); const b={};
    for(const yy of [300,340,380,420,460,500]) b[yy]=w.getBlock(${spot.x},yy,${spot.z});
    const b20=w.getBlock(${spot.x}+20,340,${spot.z});
    const head=w.getBlock(${spot.x},426,${spot.z}+11); const chest=w.getBlock(${spot.x},400,${spot.z}+30);
    return {kind:'${kind}',spot:{x:${spot.x},z:${spot.z},h:${spot.h}},actual:{x:p.x,y:p.y,z:p.z},meshed,chunks:chunks.size,bb:b,b20,head,chest,clear:wc.civAirspaceAt(${spot.x},${spot.z})};
  })()`);
  console.log('[close]', JSON.stringify(info));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  await fs.writeFile(path.join(out, `${kind}-close.png`), Buffer.from(shot.data, 'base64'));
  if (errors.length) console.log('[close] errors', errors.slice(0, 5));
});
