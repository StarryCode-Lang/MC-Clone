// natural 世界独立会话：trailRuins 复核站点截图（避免同会话二次导航 GAME 等待超时）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser, pause, provenance } from '../test/_browser_harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const art = path.join(root, 'test', 'artifacts', 'structures-audit');
const shots = path.join(art, 'screenshots');
fs.mkdirSync(shots, { recursive: true });

const SEED = 1337;
const PORT = 8793;

const SITE = { id: 'trailRuins', world: 'natural', x: -213, z: -2001, h: 55 };
const cx = SITE.x + 34, cz = SITE.z + 34, cy = SITE.h + 22;
const yaw = Math.atan2(-(SITE.x - cx), -(SITE.z - cz));
const vp = { ...SITE, x: cx, y: cy, z: cz, yaw, pitch: -0.28, site: { x: SITE.x, z: SITE.z, h: SITE.h } };

const evidence = { meta: {}, viewpoints: [], errors: [] };

await withBrowser({
  root, port: PORT,
  chrome: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  debug: 9456,
  profile: path.join(root, 'node_modules', '.tmp', `natural-audit-${Date.now()}`),
  profilePrefix: 'natural-audit-',
  extraChromeArgs: ['--window-size=1365,900'],
  untilTimeout: 90000,
}, async (ctx) => {
  const { evaluate, send, until, errors } = ctx;
  const prov = await provenance(root);
  evidence.meta = { seed: SEED, port: PORT, ...prov, capturedAt: new Date().toISOString(), viewport: '1365x900' };

  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1365, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://localhost:${PORT}/?world=natural&seed=${SEED}&demo=1&fresh=1&rd=48&time=6000&gl2=1&smaa=0&probe=1` });
  await until(() => evaluate('!!window.GAME'), 60000, 250);
  await pause(1500);

  await evaluate(`(async()=>{
    const C=await import('/src/config.ts');
    const P=await import('/src/player.ts');
    const E=await import('/src/entities.ts');
    if(C._setCreative){C._setCreative(true);C._setFlying(true);C._setDead(false);C._setFallDist(0);}
    P.player.health=20;
    for(let i=E.mobs.length-1;i>=0;i--){ if(E.mobs[i].hostile) E.mobs.splice(i,1); }
    return true;
  })()`);

  const renderer = await evaluate(`(()=>{const c=document.createElement('canvas');const gl=c.getContext('webgl2')||c.getContext('webgl');if(!gl)return '';const e=gl.getExtension('WEBGL_debug_renderer_info');return e?String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)):''})()`).catch(() => '');
  evidence.meta.renderer = renderer;

  await evaluate(`(async()=>{
    const P=await import('/src/player.ts');
    P.player.pos.set(${vp.x},${vp.y},${vp.z});P.player.vel.set(0,0,0);
    P.player.yaw=${vp.yaw};P.player.pitch=${vp.pitch};
    return true;
  })()`);
  await pause(700);
  const settle = Date.now() + 20000;
  while (Date.now() < settle) {
    const left = await evaluate(`(async()=>{const {chunks,ckey}=await import('/src/world.ts');const {player}=await import('/src/player.ts');const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);let n=0;for(let dz=-4;dz<=4;dz++)for(let dx=-4;dx<=4;dx++){const c=chunks.get(ckey(pcx+dx,pcz+dz));if(!c||(!c.mesh&&!c.wmesh))n++;}return n})()`);
    if (left === 0) break;
    await pause(250);
  }
  await pause(500);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const file = path.join(shots, `${vp.id}-${vp.world}-seed${SEED}.png`);
  fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
  evidence.viewpoints.push({ ...vp, seed: SEED, file: path.relative(root, file), renderer, provenance: prov });

  evidence.errors = errors.map((e) => {
    const ex = e?.exceptionDetails ?? e;
    const msg = ex?.exception?.description || ex?.text || JSON.stringify(ex);
    return String(msg).slice(0, 300);
  });
});

fs.writeFileSync(path.join(art, 'natural-evidence.json'), JSON.stringify(evidence, null, 2));
console.log(JSON.stringify({ viewpoints: evidence.viewpoints.length, errors: evidence.errors.length }, null, 2));
