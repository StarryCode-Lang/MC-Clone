// 八文明巨构「飞入 → 绕飞 → 穿行」录像取证（逐帧 CDP 截图 + 离线 ffmpeg 编码）。
//
// 背景：headless swiftshader 下页内 canvas.captureStream + MediaRecorder 严重掉帧，
// 部分站点产出近空 webm。本工具改用已验证稳定的 Page.captureScreenshot 逐帧采图，
// 再由本机 ffmpeg 编码 webm，编码不依赖浏览器内编码器。
//
// 用法（仓库根目录）：
//   node tools/civ_flyframes.mjs --kinds=cloudreef
//   node tools/civ_flyframes.mjs --kinds=aurelian,voidchoir --frames=36 --fps=12
//
// 口径：headless 视口 2560×1440；种子 1337、rd=16、time=6000、gl2=1、smaa=0、
// hand=0、fov=60、clouds=0、drs=0；路线与 civ_design_shots.mjs 录像段一致。
// 只读 / 驱动浏览器与既有模块，不改任何 src 源码。
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { withBrowser, provenance } from '../test/_browser_harness.mjs';

const root = path.resolve('.');
const argv = process.argv.slice(2);
const arg = (n, d) => { const h = argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : d; };
const KINDS = arg('kinds', '').split(',').filter(Boolean);
const FRAMES = Math.max(8, Number(arg('frames', '36')) | 0);
const FPS = Math.max(6, Number(arg('fps', '12')) | 0);
const WIDTH = 2560, HEIGHT = 1440;
const outRoot = path.join(root, 'test/artifacts/civ-design/after');
await fs.mkdir(outRoot, { recursive: true });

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
const port = Number(process.env.CIV_PORT || 8793);
const debug = Number(process.env.CIV_DEBUG || 9462);
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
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
    let materialized=0,meshed=0,skipped=0;
    for(let dz=-${radius};dz<=${radius};dz++) for(let dx=-${radius};dx<=${radius};dx++){
      const cx=scx+dx,cz=scz+dz;
      try{
        const c=w.getChunk(cx,cz); if(!c.data){skipped++;continue;} materialized++;
        c.meshVer=(c.meshVer||0)+1; c.lodFar=false;
        m.buildChunkMesh(c); cg.markChunkGroupDirty(cx,cz);
        if(c.mesh||c.wmesh) meshed++; else skipped++;
      }catch(e){}
    }
    let rebuilt=0,passes=0;
    while(cg.chunkGroupStats().dirty>0 && passes<30){
      const before=cg.chunkGroupStats().dirty;
      rebuilt+=cg.rebuildDirtyGroups(1000,4096); passes++;
      if(cg.chunkGroupStats().dirty>=before) break;
    }
    return {materialized,meshed,skipped,rebuilt,passes};
  })()`);
}

// 路线：f∈[0,1] —— 0..0.33 飞入（远→近，降高），0.33..0.66 绕飞（环绕），0.66..1 穿行（贴近下降）。
function route(spot, preset, dirX, dirZ, f) {
  const d = preset.d, cy = preset.cy;
  let r, y, az;
  if (f < 0.33) { const q = f / 0.33; r = d * 1.75 - d * 0.75 * q; y = cy + 24 - 24 * q; az = 0; }
  else if (f < 0.66) { const q = (f - 0.33) / 0.33; r = d * 1.0; y = cy; az = q * 2.1; }
  else { const q = (f - 0.66) / 0.34; r = d * 1.0 - (d * 1.0 - 26) * q; y = cy - 34 * q; az = 2.1; }
  const a = Math.atan2(dirZ, dirX) + az;
  const px = spot.x + Math.cos(a) * r, pz = spot.z + Math.sin(a) * r;
  const yaw = Math.atan2(-(spot.x - px), -(spot.z - pz));
  const pitch = Math.atan2(cy - y, r);
  return { px, py: y, pz, yaw, pitch };
}

const report = { phase: 'after', mode: 'cdp-frames + offline ffmpeg', seed: 1337, fps: FPS, framesPerClip: FRAMES,
  viewport: { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1 },
  captureMode: 'headless device-metrics viewport (physical screen 2520 wide < 2560; not full-screen native 2K)',
  commitSha, worktreeDirty, wasmSha, videos: [] };

await withBrowser({
  root, port, debug,
  profile: path.join(root, 'node_modules/.tmp', `civ-fly-${Date.now()}`),
  profilePrefix: 'civ-fly-',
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

  const kinds = Object.keys(PRESETS).filter((k) => !KINDS.length || KINDS.includes(k));
  for (const kind of kinds) {
    const preset = PRESETS[kind];
    const spot = await findCenter(evaluate, kind);
    if (!spot) { report.videos.push({ kind, error: 'no center' }); console.log('[fly] no center', kind); continue; }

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
    await forceMesh(evaluate, spot, preset.radius);
    await pause(1500);

    const frameDir = path.join(root, 'node_modules/.tmp', `flyframes-${kind}-${Date.now()}`);
    await fs.mkdir(frameDir, { recursive: true });
    let captured = 0;
    try {
      for (let i = 0; i < FRAMES; i++) {
        const f = i / (FRAMES - 1);
        const p = route(spot, preset, dirX, dirZ, f);
        await evaluate(`(async()=>{
          const g=window.GAME;
          g.player.pos.set(${p.px},${p.py},${p.pz}); g.player.vel.set(0,0,0);
          g.player.yaw=${p.yaw}; g.player.pitch=${p.pitch}; return true;
        })()`);
        await evaluate(`(async()=>{const cg=await import('/src/chunk_group.ts');let q=0;while(cg.chunkGroupStats().dirty>0&&q<8){const b=cg.chunkGroupStats().dirty;cg.rebuildDirtyGroups(1000,4096);q++;if(cg.chunkGroupStats().dirty>=b)break;}return cg.chunkGroupStats();})()`);
        await pause(140);
        await evaluate(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        await fs.writeFile(path.join(frameDir, `f_${String(i).padStart(4, '0')}.png`), Buffer.from(shot.data, 'base64'));
        captured++;
      }

      const webm = path.join(outRoot, `${kind}-flythrough.webm`);
      const res = spawnSync(ffmpeg, [
        '-y', '-framerate', String(FPS), '-i', path.join(frameDir, 'f_%04d.png'),
        '-c:v', 'libvpx', '-b:v', '4M', '-auto-alt-ref', '0', '-pix_fmt', 'yuv420p', webm,
      ], { stdio: 'ignore' });
      const stat = await fs.stat(webm).catch(() => null);
      if (res.status === 0 && stat && stat.size > 4096) {
        report.videos.push({ kind, webm: path.relative(root, webm).replaceAll('\\', '/'), codec: 'vp8',
          frames: captured, fps: FPS, bytes: stat.size, duration: Number((captured / FPS).toFixed(2)) });
        console.log(`[fly] ${kind} frames=${captured} webm=${(stat.size / 1048576).toFixed(2)}MB`);
      } else {
        report.videos.push({ kind, error: `ffmpeg encode failed status=${res.status}`, frames: captured });
        console.log(`[fly] ${kind} encode failed status=${res.status}`);
      }
    } finally {
      await fs.rm(frameDir, { recursive: true, force: true }).catch(() => {});
    }
  }
  if (errors.length) console.log('[fly] browser errors:', JSON.stringify(errors.slice(0, 3)));
  const jsonPath = path.join(outRoot, 'flyframes.json');
  await fs.writeFile(jsonPath, JSON.stringify(report, null, 2));
  console.log(`[fly] wrote ${path.relative(root, jsonPath)}`);
});
