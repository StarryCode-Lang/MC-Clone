// 视觉证据采集：奇观世界八类巨构 远/中/近 三档机位 + 自然世界锁定机位的光影分档。
// 用法：node tools/perf/visual_evidence.mjs --out=<证据目录> [--only=wonder|light] [--width=1600 --height=900]
// 口径：seed=1337、time=6000、weather=clear（光影组除外）、rd=16、fov=80、hand=0；
//       机位坐标来自 tools/world/wonder_civ_bbox.mjs 的结构中心（真实 stamp 包围盒），不是手填。
// 输出：<out>/wonder-<kind>-<far|mid|near>.png、light-<..>.png、shots.json（每张的坐标/耗时/coreMissing）。
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { browserArgs, resolveSpawnableBrowser } from '../../test/browser/browser_path.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '../..');
const argv = process.argv.slice(2);
const arg = (name, def) => {
  const hit = argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : def;
};
const OUT = path.resolve(root, arg('out', 'test/artifacts/visual-evidence'));
const WIDTH = Number(arg('width', '1600')) | 0;
const HEIGHT = Number(arg('height', '900')) | 0;
const ONLY = arg('only', 'all');
const port = 8793, debug = 9463;
const pause = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, timeout = 90_000, label = 'condition') {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; } catch (e) { last = e; }
    await pause(200);
  }
  throw new Error(`timeout(${label}) ${last ? String(last.message || last) : ''}`);
}
await fs.mkdir(OUT, { recursive: true });
const profile = path.join(root, 'node_modules/.tmp', `visual-evidence-${Date.now()}`);
await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore', windowsHide: true });
const chrome = await resolveSpawnableBrowser();
let browser, ws;
const shots = [];
try {
  await until(async () => (await fetch(`http://localhost:${port}`)).ok, 60_000, 'vite');
  browser = spawn(chrome, [
    ...browserArgs(chrome),
    '--headless=new', '--no-proxy-server', `--user-data-dir=${profile}`, `--remote-debugging-port=${debug}`,
    '--no-first-run', '--enable-gpu', '--enable-unsafe-webgpu', '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    `--window-size=${WIDTH},${HEIGHT}`, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  const page = await until(async () => {
    const pages = await (await fetch(`http://localhost:${debug}/json`)).json();
    return pages.find(p => p.type === 'page' && p.url === 'about:blank') || pages.find(p => p.type === 'page');
  }, 30_000, 'devtools');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  const errors = [];
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p?.reject(new Error(JSON.stringify(m.error))) : p?.resolve(m.result); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description ?? 'exception');
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params }));
  });
  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
    return r.result.value;
  };
  await send('Page.enable'); await send('Runtime.enable');

  const load = async (url) => {
    await send('Page.navigate', { url });
    await until(() => evaluate('!!window.GAME'), 120_000, 'game');
    // 截图证据需要“游玩态”画面：菜单/暂停 overlay 仍在 DOM 里，直接隐藏让 watchOverlayMode 推到 playing。
    await evaluate(`(()=>{const o=document.getElementById('overlay');if(o){o.style.display='none';}return true})()`);
    await pause(1500);
  };
  const worldUrl = (world, extra = '') => `http://localhost:${port}/?world=${world}&fresh=1&seed=1337&rd=16&fov=80&time=6000&weather=clear&playing=1&probe=1&hand=0${extra}`;
  const waitCore = async (radius = 3, timeout = 45_000) => {
    try {
      await until(() => evaluate(`(async()=>{
        const {chunks,ckey}=await import('/src/world.ts');
        const {player}=await import('/src/player.ts');
        const x=Math.floor(player.pos.x/16),z=Math.floor(player.pos.z/16);
        let miss=0;
        for(let dz=-${radius};dz<=${radius};dz++)for(let dx=-${radius};dx<=${radius};dx++){
          const c=chunks.get(ckey(x+dx,z+dz)); if(!c||(!c.mesh&&!c.wmesh)) miss++;
        }
        return miss===0;
      })()`), timeout, 'core');
      return { coreMissing: 0, waited: timeout };
    } catch {
      const miss = await evaluate(`(async()=>{
        const {chunks,ckey}=await import('/src/world.ts');
        const {player}=await import('/src/player.ts');
        const x=Math.floor(player.pos.x/16),z=Math.floor(player.pos.z/16);
        let miss=0;
        for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){
          const c=chunks.get(ckey(x+dx,z+dz)); if(!c||(!c.mesh&&!c.wmesh)) miss++;
        }
        return miss;
      })()`).catch(() => -1);
      return { coreMissing: miss, waited: timeout };
    }
  };
  const teleport = async (x, y, z, yaw, pitch, flying = true) => {
    await evaluate(`(async()=>{
      const {player}=await import('/src/player.ts');
      const {_setCreative,_setFlying,_setDead,_setFallDist}=await import('/src/config.ts');
      _setCreative(true); _setFlying(${flying}); _setDead(false); _setFallDist(0);
      player.health=20; player.pos.set(${x},${y},${z}); player.vel.set(0,0,0);
      player.yaw=${yaw}; player.pitch=${pitch}; return true;
    })()`);
  };
  const shot = async (name) => {
    const started = Date.now();
    const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const file = path.join(OUT, `${name}.png`);
    await fs.writeFile(file, Buffer.from(data, 'base64'));
    shots.push({ name, file, at: new Date().toISOString(), costMs: Date.now() - started });
    console.log('[shot]', name);
  };
  const state = () => evaluate(`(async()=>{
    const {renderer}=await import('/src/render.ts');
    const {player}=await import('/src/player.ts');
    const {RD,horizonDistanceChunks}=await import('/src/config.ts');
    return { pos:{x:player.pos.x,y:player.pos.y,z:player.pos.z}, rd:RD, horizonChunks:horizonDistanceChunks(),
      calls:renderer.info.render.calls, tris:renderer.info.render.triangles,
      textures:renderer.info.memory.textures, geometries:renderer.info.memory.geometries };
  })()`);

  if (ONLY === 'all' || ONLY === 'wonder') {
    await load(worldUrl('fantasy'));
    // 结构中心来自 tools/world/wonder_civ_bbox.mjs（seed=1337，真实 stamp 包围盒）。
    const sites = [
      { kind: 'aurelian', x: -702, z: 1066, h: 416 },
      { kind: 'voidchoir', x: 1065, z: -157, h: 299 },
      { kind: 'mycelia', x: 1161, z: 736, h: 423 },
      { kind: 'prism', x: 738, z: 738, h: 352 },
      { kind: 'titan', x: 730, z: 280, h: 335 },
      { kind: 'jovian', x: -1059, z: 741, h: 330 },
      { kind: 'seraph', x: -1137, z: -1137, h: 428 },
      { kind: 'cloudreef', x: 128, z: -738, h: 206 },
    ];
    for (let i = 0; i < sites.length; i++) {
      const s = sites[i];
      const ang = 0.55 + i * 0.77;
      const views = [
        { tag: 'far', dist: 640, dy: 90, pitch: 0.04 },
        { tag: 'mid', dist: 250, dy: 55, pitch: 0.02 },
        { tag: 'near', dist: 58, dy: null, pitch: 0.12 },
      ];
      for (const v of views) {
        const px = s.x + Math.cos(ang) * v.dist, pz = s.z + Math.sin(ang) * v.dist;
        const ground = await evaluate(`(async()=>{const {heightAt}=await import('/src/worldgen.ts');return heightAt(${px},${pz})})()`);
        const py = v.dy == null ? ground + 1.62 : Math.max(ground + 12, 70) + v.dy;
        // 朝向结构：MC yaw 0 = -Z，前向 (-sin yaw, -cos yaw)。
        const dx = s.x - px, dz = s.z - pz;
        const yaw = Math.atan2(-dx, -dz);
        await teleport(px, py, pz, yaw, v.pitch);
        const wait = await waitCore(2, v.tag === 'far' ? 50_000 : 30_000);
        await pause(1400);
        const st = await state();
        await shot(`wonder-${s.kind}-${v.tag}`);
        shots[shots.length - 1] = { ...shots.at(-1), ...st, view: { ...v, px, py, pz, yaw }, wait, site: s };
      }
    }
  }

  if (ONLY === 'all' || ONLY === 'light') {
    await load(worldUrl('natural'));
    const px = 48.5, pz = 8.5;
    const ground = await evaluate(`(async()=>{const {heightAt}=await import('/src/worldgen.ts');return heightAt(${px},${pz})})()`);
    const py = ground + 60;
    await teleport(px, py, pz, Math.PI * 0.78, 0.16);
    await waitCore(2, 60_000);
    const lightCases = [
      { tag: 'noon-clear', time: 6000, weather: 'sunny' },
      { tag: 'noon-overcast', time: 6000, weather: 'overcast' },
      { tag: 'noon-fog', time: 6000, weather: 'fog' },
      { tag: 'noon-rain', time: 6000, weather: 'rain' },
      { tag: 'sunset-clear', time: 12000, weather: 'sunny' },
      { tag: 'midnight-clear', time: 18000, weather: 'sunny' },
      { tag: 'midnight-fog', time: 18000, weather: 'fog' },
    ];
    for (const c of lightCases) {
      await evaluate(`(async()=>{
        const {_setDayTime}=await import('/src/config.ts');
        const {_setWeather,_setWeatherT,wCur,weatherTarget}=await import('/src/weather.ts');
        _setDayTime(${c.time}); _setWeather('${c.weather}'); _setWeatherT(9999);
        const tg=weatherTarget('${c.weather}'); if(tg) Object.assign(wCur,tg);
        return true;
      })()`);
      await pause(1800);
      const st = await state();
      await shot(`light-${c.tag}`);
      shots[shots.length - 1] = { ...shots.at(-1), ...st, light: c, pose: { px, py, pz } };
    }
  }

  await fs.writeFile(path.join(OUT, 'shots.json'), JSON.stringify({ meta: { seed: 1337, rd: 16, fov: 80, size: [WIDTH, HEIGHT], headless: true, errors }, shots }, null, 2));
  console.log(`VISUAL_EVIDENCE ok=1 shots=${shots.length} errors=${errors.length} out=${OUT}`);
} finally {
  ws?.close(); browser?.kill(); server.kill();
  await fs.rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
}
