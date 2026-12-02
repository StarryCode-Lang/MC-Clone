// 奇观天空验收：站在出生点上空，直视木星巨行星，确认条带/大红斑/环带真实进入画面。
import fs from 'node:fs/promises';
import path from 'node:path';
import { withBrowser } from './_browser_harness.mjs';

const out = path.resolve('test/artifacts/wonder-civ');
await fs.mkdir(out, { recursive: true });
const port = 8772, debug = 9452;
await withBrowser({
  root: path.resolve('.'), port, debug,
  profile: path.resolve('node_modules/.tmp', `wonder-sky-${Date.now()}`),
  profilePrefix: 'wonder-sky-', extraChromeArgs: ['--window-size=1600,900'],
  untilTimeout: 60000, untilInterval: 250,
}, async ({ send, evaluate, pause, until, errors }) => {
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://localhost:${port}/?world=fantasy&demo=1&fresh=1&rd=24&time=6000&gl2=1&smaa=1&hand=0` });
  await until(() => evaluate('!!window.GAME'));
  await pause(1200);
  await evaluate(`(async()=>{
    const {player}=await import('/src/player.ts');
    const {_setCreative,_setFlying,_setDead,_setFallDist}=await import('/src/config.ts');
    _setCreative(true);_setFlying(true);_setDead(false);_setFallDist(0);
    player.health=20; player.pos.set(0,140,0); player.vel.set(0,0,0); player.yaw=0; player.pitch=0.22;
    document.getElementById('hud')?.style.setProperty('display','none');
    const inv=await import('/src/inventory.ts'); inv.heldGroup.visible=false; if(inv.handItemModel) inv.handItemModel.visible=false;
    const steve=await import('/src/steve.ts'); steve.armR.visible=false;
  })()`);
  await pause(5000);
  const info = await evaluate(`(async()=>{
    const r=await import('/src/render.ts');
    const p=r.jovianPlanet;
    return { has:!!p, visible:!!p?.visible, map:!!p?.material?.map, w:p?.material?.map?.image?.width, h:p?.material?.map?.image?.height,
      pos:p?{x:p.position.x,y:p.position.y,z:p.position.z}:null };
  })()`);
  console.log('[sky]', JSON.stringify(info));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  await fs.writeFile(path.join(out, 'jupiter-sky.png'), Buffer.from(shot.data, 'base64'));
  if (errors.length) console.log('[sky] errors', errors);
});
