// 文明巨构近景展示审计：逐个传送到 8 类文明中心附近，等 33×33 区块真正出网格后截图。
// 与 viewpoints 审计的区别：这里相机距离只有 ~260 格，且等待半径覆盖整座巨构，避免看到远景代理。
import fs from 'node:fs/promises';
import path from 'node:path';
import { withBrowser, provenance, cleanupStaleProfiles } from './_browser_harness.mjs';

const root = path.resolve('.');
const out = path.join(root, 'test/artifacts/wonder-civ');
await fs.mkdir(out, { recursive: true });
const { commitSha, worktreeDirty, wasmSha } = await provenance(root);
await cleanupStaleProfiles(root, 'wonder-civ-');
const port = 8770, debug = 9450;

await withBrowser({
  root, port, debug,
  profile: path.join(root, 'node_modules/.tmp', `wonder-civ-${Date.now()}`),
  profilePrefix: 'wonder-civ-',
  extraChromeArgs: ['--window-size=1600,900'],
  untilTimeout: 60000,
  untilInterval: 250,
}, async (ctx) => {
  const { send, evaluate, pause, until, errors } = ctx;
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://localhost:${port}/?world=fantasy&demo=1&fresh=1&rd=32&time=6000&gl2=1&smaa=0&hand=0` });
  await until(() => evaluate('!!window.GAME'));
  await pause(1500);

  const jobs = [
    ['aurelian', 360, -0.03, 250],
    ['voidchoir', 240, 0.16, 215],
    ['mycelia', 360, -0.18, 240],
    ['prism', 380, -0.14, 230],
    ['titan', 380, -0.14, 235],
    ['jovian', 340, -0.10, 240],
    ['seraph', 430, -0.18, 245],
    ['cloudreef', 280, -0.10, 200],
  ].filter(([k]) => !process.env.CIV_ONLY || process.env.CIV_ONLY.split(',').includes(k));
  const results = [];
  for (const [kind, camY, pitch, dist] of jobs) {
    const spot = await evaluate(`(async()=>{
      const wg=await import('/src/worldgen.ts');
      const fn=wg['${kind}Center'];
      if(!fn) return null;
      let best=null,bd=1e9;
      for(let rz=-10;rz<=10;rz++)for(let rx=-10;rx<=10;rx++){
        const c=fn(rx,rz);
        if(c){const d=Math.hypot(c.x,c.z);if(d<bd){bd=d;best={x:c.x,z:c.z,h:c.h};}}
      }
      return best;
    })()`);
    if (!spot) { console.log('[civ] no center', kind); continue; }
    const d = dist;
    const px = spot.x + d * 0.7071, pz = spot.z + d * 0.7071;
    const yaw = Math.atan2(-(spot.x - px), -(spot.z - pz));
    await evaluate(`(async()=>{
      const {player}=await import('/src/player.ts');
      const {_setCreative,_setFlying,_setDead,_setFallDist}=await import('/src/config.ts');
      _setCreative(true);_setFlying(true);_setDead(false);_setFallDist(0);
      player.health=20;player.pos.set(${px},${camY},${pz});player.vel.set(0,0,0);
      player.yaw=${yaw};player.pitch=${pitch};
      document.getElementById('hud')?.style.setProperty('display','none');
      const inv=await import('/src/inventory.ts'); if(inv.handItemModel) inv.handItemModel.visible=false; inv.heldGroup.visible=false;
      const steve=await import('/src/steve.ts'); if(steve.armR) steve.armR.visible=false;
      return true;
    })()`);
    // 等 27×27 区块网格；远景代理不算
    const end = Date.now() + 75000;
    let missing = -1;
    while (Date.now() < end) {
      missing = await evaluate(`(async()=>{
        const {chunks,ckey}=await import('/src/world.ts');
        const {player}=await import('/src/player.ts');
        const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);
        let n=0;
        for(let dz=-13;dz<=13;dz++)for(let dx=-13;dx<=13;dx++){
          const c=chunks.get(ckey(pcx+dx,pcz+dz));
          if(!c||(!c.mesh&&!c.wmesh))n++;
        }
        return n;
      })()`);
      if (missing === 0) break;
      await pause(900);
    }
    await pause(1000);
    const metrics = await evaluate(`(async()=>{
      const {renderer}=await import('/src/render.ts');
      const {chunks}=await import('/src/world.ts');
      const {player}=await import('/src/player.ts');
      const frame=await new Promise(resolve=>{let count=0,last=performance.now(),worst=0;const start=last;
        const tick=now=>{const dt=now-last;worst=Math.max(worst,dt);last=now;count++;if(now-start>=1200){resolve({fps:count*1000/(now-start),worstMs:worst});}else requestAnimationFrame(tick)};requestAnimationFrame(tick)});
      return {...frame, chunks:chunks.size, triangles:renderer.info.render.triangles, calls:renderer.info.render.drawCalls,
        pos:{x:player.pos.x,y:player.pos.y,z:player.pos.z}};
    })()`);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(out, `${kind}.png`), Buffer.from(shot.data, 'base64'));
    console.log('[civ]', kind, 'missing', missing, 'fps', metrics.fps.toFixed(1), 'tri', metrics.triangles);
    results.push({ kind, spot, camY, dist, coreMissing: missing, ...metrics });
  }
  const report = { results, errors, commitSha, worktreeDirty, wasmSha };
  await fs.writeFile(path.join(out, 'audit.json'), JSON.stringify(report, null, 2));
  if (errors.length) throw new Error(JSON.stringify(errors));
});
