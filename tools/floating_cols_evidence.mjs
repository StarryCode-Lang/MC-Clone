// 九处「需复核」悬空列视觉佐证探针。
//
// 口径：固定种子 1337，natural 会话采 trailRuins 站点全貌 + 2 个悬空块近景；
//       fantasy 会话采其余 8 站，每站逐悬空块读邻接（下方 / 四侧方块 ID 与是否实心），
//       并在块体附近取近景截图，佐证其读作结构自身的装饰性悬挑、而非脱支撑浮空碎段。
// 不改任何 src 源码；端口 8792（占用则 8794），调试 9456；避让 8793/8796、9461/9465。
// 输出：test/artifacts/structures-audit/natural-trail/floating-evidence.json + shots/*.png
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser, pause, provenance } from '../test/_browser_harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const art = path.join(root, 'test', 'artifacts', 'structures-audit', 'natural-trail');
const shots = path.join(art, 'shots');
fs.mkdirSync(shots, { recursive: true });

const SEED = 1337;

function portFree(p) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.listen(p, '127.0.0.1', () => srv.close(() => resolve(true)));
  });
}
async function pickPort() {
  if (await portFree(8792)) return 8792;
  if (await portFree(8794)) return 8794;
  throw new Error('8792/8794 均被占用');
}

// [站点 id, 世界, 站点(x,z,h), 悬空块 [x,z,y] ...]
const SITES = [
  ['trailRuins', 'natural', { x: -213, z: -2001, h: 55 }, [[-207, -1996, 55], [-206, -1995, 56]]],
  ['circle', 'fantasy', { x: -1954, z: -2051, h: 42 }, [[-1967, -2056, 43], [-1968, -2051, 43], [-1941, -2056, 43]]],
  ['citadel', 'fantasy', { x: -584, z: -519, h: 41 }, [[-608, -543, 70], [-602, -543, 70], [-596, -543, 70]]],
  ['colossus', 'fantasy', { x: 1857, z: -2031, h: 44 }, [[1849, -2050, 56], [1877, -2022, 56]]],
  ['giza', 'fantasy', { x: 1543, z: -924, h: 40 }, [[1517, -983, 126], [1550, -989, 126], [1581, -977, 126]]],
  ['obelisk', 'fantasy', { x: -1068, z: -1896, h: 47 }, [[-1138, -1896, 110], [-1074, -1896, 77], [-1068, -1902, 77]]],
  ['parthenon', 'fantasy', { x: 1661, z: -1684, h: 45 }, [[1651, -1725, 101], [1677, -1723, 101], [1645, -1645, 101]]],
  ['cathedral', 'fantasy', { x: -1376, z: -994, h: 36 }, [[-1413, -1016, 140], [-1338, -1015, 140], [-1419, -995, 140]]],
  ['windmills', 'fantasy', { x: 2125, z: -1046, h: 119 }, [[2151, -1111, 187], [2075, -1088, 109], [2075, -1001, 97]]],
];

const evidence = { meta: {}, sites: [], errors: [] };

async function runWorld(world, sites, port) {
  await withBrowser({
    root, port,
    chrome: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    debug: 9456,
    profile: path.join(root, 'node_modules', '.tmp', `float-col-${world}-${Date.now()}`),
    profilePrefix: `float-col-${world}-`,
    extraChromeArgs: ['--window-size=1365,900'],
    untilTimeout: 90000,
  }, async (ctx) => {
    const { evaluate, send, until, errors } = ctx;
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1365, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `http://localhost:${port}/?world=${world}&seed=${SEED}&demo=1&fresh=1&rd=48&time=6000&gl2=1&smaa=0&probe=1` });
    await until(() => evaluate('!!window.GAME'), 60000, 250);
    await pause(1500);
    await evaluate(`(async()=>{
      const C=await import('/src/config.ts'); const P=await import('/src/player.ts'); const E=await import('/src/entities.ts');
      if(C._setCreative){C._setCreative(true);C._setFlying(true);C._setDead(false);C._setFallDist(0);}
      P.player.health=20;
      for(let i=E.mobs.length-1;i>=0;i--){ if(E.mobs[i].hostile) E.mobs.splice(i,1); }
      return true;
    })()`);

    const settle = async (spot) => {
      await evaluate(`(async()=>{
        const w=await import('/src/world.ts'); const {player}=await import('/src/player.ts');
        const pcx=Math.floor(player.pos.x/16), pcz=Math.floor(player.pos.z/16); let n=0;
        for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){const c=w.chunks.get(w.ckey(pcx+dx,pcz+dz)); if(!c||(!c.mesh&&!c.wmesh))n++;}
        return n;
      })()`);
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        const left = await evaluate(`(async()=>{
          const w=await import('/src/world.ts'); const {player}=await import('/src/player.ts');
          const pcx=Math.floor(player.pos.x/16), pcz=Math.floor(player.pos.z/16); let n=0;
          for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){const c=w.chunks.get(w.ckey(pcx+dx,pcz+dz)); if(!c||(!c.mesh&&!c.wmesh))n++;}
          return n;
        })()`);
        if (left === 0) break;
        await pause(250);
      }
      await pause(400);
    };

    for (const [id, , site, blocks] of sites) {
      const siteRec = { id, world, site, overview: null, blocks: [] };

      // 站点全貌镜头（沿用 natural_trail_audit 环绕口径：站在站点斜上方俯瞰）
      const ox = site.x + 30, oz = site.z + 30, oy = site.h + 20;
      const yaw0 = Math.atan2(-(site.x - ox), -(site.z - oz));
      await evaluate(`(async()=>{const P=await import('/src/player.ts');P.player.pos.set(${ox},${oy},${oz});P.player.vel.set(0,0,0);P.player.yaw=${yaw0};P.player.pitch=-0.28;return true;})()`);
      await settle(site);
      const ov = await send('Page.captureScreenshot', { format: 'png' });
      const ovFile = path.join(shots, `${id}-overview.png`);
      fs.writeFileSync(ovFile, Buffer.from(ov.data, 'base64'));
      siteRec.overview = path.relative(root, ovFile);

      for (const [bx, bz, by] of blocks) {
        // 近景镜头：斜上方 4.5 格看向悬空块；先传送落块并等区块就绪，再读邻接（未加载区块 getBlock 返回 AIR）
        const cx = bx + 3.2, cz = bz + 3.2, cy = by + 1.2;
        const yaw = Math.atan2(-(bx - cx), -(bz - cz));
        const pitch = Math.atan2(by + 0.5 - cy, Math.hypot(bx - cx, bz - cz));
        await evaluate(`(async()=>{const P=await import('/src/player.ts');P.player.pos.set(${cx},${cy},${cz});P.player.vel.set(0,0,0);P.player.yaw=${yaw};P.player.pitch=${pitch};return true;})()`);
        await settle({ x: bx, z: bz });
        // 读目标块 + 邻接：下方 / 四侧 / 上方方块 ID 与实心判定
        const read = await evaluate(`(async()=>{
          const g=window.GAME; const w=await import('/src/world.ts'); const {isSolid}=await import('/src/player.ts'); const {nameOf}=await import('/src/blocks.ts');
          const at=(x,y,z)=>{const id=g.getBlock(x,y,z); return {id, name:nameOf(id), solid:!!isSolid(id)};};
          const cx=${bx}>>4, cz=${bz}>>4; const c=w.chunks.get(w.ckey(cx,cz));
          // 邻域扫描 x±4 / z±4 / y-2..y+2：统计非空气块并记录最近一块
          let near=[], solid=0;
          for(let dz=-4;dz<=4;dz++)for(let dx=-4;dx<=4;dx++)for(let dy=-2;dy<=2;dy++){
            const id=g.getBlock(${bx}+dx,${by}+dy,${bz}+dz);
            if(id!==0){solid++; if(near.length<6)near.push({dx,dy,dz,id,name:nameOf(id)});}
          }
          return { chunkLoaded:!!(c&&c.data), target:at(${bx},${by},${bz}), below:at(${bx},${by}-1,${bz}), north:at(${bx},${by},${bz}-1), south:at(${bx},${by},${bz}+1), east:at(${bx}+1,${by},${bz}), west:at(${bx}-1,${by},${bz}), above:at(${bx},${by}+1,${bz}), neighborhood:{solidCount:solid, near} };
        })()`);
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        const shotFile = path.join(shots, `${id}-${bx}-${bz}-y${by}.png`);
        fs.writeFileSync(shotFile, Buffer.from(shot.data, 'base64'));
        siteRec.blocks.push({ coord: { x: bx, y: by, z: bz }, chunkLoaded: read.chunkLoaded, target: read.target, neighbors: { below: read.below, north: read.north, south: read.south, east: read.east, west: read.west, above: read.above }, neighborhood: read.neighborhood, shot: path.relative(root, shotFile) });
      }
      evidence.sites.push(siteRec);
      console.log(`[float] ${world}/${id}: ${blocks.length} blocks, overview=${siteRec.overview}`);
    }

    evidence.errors = errors.map((e) => {
      const ex = e?.exceptionDetails ?? e;
      return String(ex?.exception?.description || ex?.text || JSON.stringify(ex)).slice(0, 300);
    });
  });
}

const prov = await provenance(root);
const PORT = await pickPort();
evidence.meta = { seed: SEED, port: PORT, debug: 9456, ...prov, capturedAt: new Date().toISOString(), viewport: '1365x900' };

const natural = SITES.filter((s) => s[1] === 'natural');
const fantasy = SITES.filter((s) => s[1] === 'fantasy');
await runWorld('natural', natural, PORT);
const PORT2 = await pickPort();
await runWorld('fantasy', fantasy, PORT2);

fs.writeFileSync(path.join(art, 'floating-evidence.json'), JSON.stringify(evidence, null, 2));
console.log(JSON.stringify({ sites: evidence.sites.length, blocks: evidence.sites.reduce((a, s) => a + s.blocks.length, 0), errors: evidence.errors.length }, null, 2));
