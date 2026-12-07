import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT, withBrowser } from './_browser_harness.mjs';

const out = path.resolve(process.env.MCC_CONTINUOUS_VOXELS_OUT || path.join(ROOT, 'test/artifacts/continuous-voxels'));
const sharedPort = Number(process.env.MCC_AUDIT_SERVER_PORT) || 0;
const sharedDebug = Number(process.env.MCC_AUDIT_DEBUG_PORT) || 0;
const port = sharedPort || 8799;
const debug = sharedDebug || 9463;
const forceGL2 = process.argv.includes('--gl2') || !!sharedDebug;
await fs.mkdir(out, { recursive: true });

await withBrowser({
  port,
  debug,
  profilePrefix: 'continuous-voxels-',
  server: sharedPort ? { child: null, port, base: `http://localhost:${port}` } : undefined,
  browser: sharedDebug ? { child: null, debugPort: debug, exe: null, profile: null } : undefined,
}, async ({ base, send, evaluate, until, errors }) => {
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 2560, height: 1440, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `${base}/?world=fantasy&seed=3569415677&demo=1&fresh=1&rd=16&time=6000&smaa=0&hand=0&drs=0${forceGL2 ? '&gl2=1' : ''}` });
  await until(() => evaluate(`(async()=>{
    if (!window.GAME) return false;
    const { scene } = await import('/src/render.ts');
    return scene.fog.far >= 32;
  })()`), 60000);

  // 同一座泰坦锻炉的已确认外露方块，航线跨过旧的 7 区块细节分界。
  const target = { x: -929, y: 343, z: 739, type: 31 };
  await evaluate(`(async()=>{
    const config = await import('/src/config.ts');
    const { player } = await import('/src/player.ts');
    const { scene, camera, renderer } = await import('/src/render.ts');
    const { readyVoxelDistance, terrainCoverageState } = await import('/src/mesher.ts');
    const { chunks, ckey, getBlock } = await import('/src/world.ts');
    const { x,y,z,type } = ${JSON.stringify(target)};
    const cx=x>>4,cz=z>>4;
    config._setCreative(true); config._setFlying(true); config._setDead(false);
    function place(distance) {
      player.pos.set(x+distance,y+5,z+.5); player.vel.set(0,0,0);
      player.yaw=Math.PI/2; player.pitch=-Math.atan2(5,distance);
    }
    place(160);
    window.__continuousAudit = {
      ready() {
        return config.CONTINUOUS_VOXELS && terrainCoverageState(cx,cz).local &&
          scene.fog.far >= config.voxelViewLimit() - 16 && getBlock(x,y,z) === type;
      },
      fly() {
        const chunk = chunks.get(ckey(cx,cz)), geometry = chunk?.mesh?.geometry;
        if (!geometry) throw Error('Titan voxel geometry did not exist before flight');
        const start = performance.now();
        const report = { frames: 0, coverageGaps: 0, replacements: 0, farFrames: 0, visibleMissing: 0, targetFoggedFrames: 0,
          minFogFar: Infinity, backend: renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2' };
        return new Promise(resolve => {
          const frame = now => {
            const state = terrainCoverageState(cx,cz);
            report.frames++;
            if (!state.local) report.coverageGaps++;
            if (chunks.get(ckey(cx,cz))?.mesh?.geometry !== geometry) report.replacements++;
            if (state.far || state.horizon) report.farFrames++;
            const ready = readyVoxelDistance(camera.position.x,camera.position.z);
            if (scene.fog.far > Math.max(ready, 0.05) + 1e-3) report.visibleMissing++;
            if (Math.hypot(camera.position.x-x,camera.position.z-z) >= scene.fog.far) report.targetFoggedFrames++;
            report.minFogFar = Math.min(report.minFogFar, scene.fog.far);
            const distance = Math.max(24,160-(now-start)*0.105);
            place(distance);
            if (distance === 24) resolve(report);
            else requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        });
      }
    };
  })()`);
  await until(() => evaluate('window.__continuousAudit?.ready()'), 120000, 200);
  const shot = async (name) => {
    const result = await send('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(out, name), Buffer.from(result.data, 'base64'));
  };
  await shot('before-flight.png');
  const flight = await evaluate('window.__continuousAudit.fly()');
  await shot('near-titan.png');
  await fs.writeFile(path.join(out, 'audit.json'), JSON.stringify({ target, flight, errors }, null, 2));
  console.log(JSON.stringify(flight));
  assert.ok(flight.frames > 10);
  assert.equal(flight.coverageGaps, 0);
  assert.equal(flight.replacements, 0);
  assert.equal(flight.farFrames, 0);
  assert.equal(flight.visibleMissing, 0);
  assert.equal(flight.targetFoggedFrames, 0);
  assert.equal(errors.length, 0, JSON.stringify(errors));
});
