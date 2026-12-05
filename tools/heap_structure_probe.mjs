// 轻量堆增长诊断：dev server 下驱动长测同款路线，每分钟通过页面内模块导入
// 直接统计游戏内部结构与渲染器资源（避免整堆快照的数百 MB 流式开销）。
// 判定矩阵：若 programs/geometries/DOM/chunks 均稳定而 performance.memory 增长
// → 增长在 V8/浏览器内部（环境漂移特征）；若某项内部结构增长 → 即泄漏点。
//   node tools/heap_structure_probe.mjs --port 8796 --minutes 6
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserArgs, resolveSpawnableBrowser } from '../test/browser_path.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const argOf = (name, def) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : def; };
const port = Number(argOf('--port', '8796'));
const debug = Number(argOf('--debug', '9472'));
const minutes = Number(argOf('--minutes', '6'));
const drive = argOf('--drive', '1') === '1'; // --drive=0：只采样不驱玩，区分「模块导入假象」与「流送真实增长」
const chrome = await resolveSpawnableBrowser();
const pause = ms => new Promise(r => setTimeout(r, ms));

// 清理上次运行遗留的同前缀浏览器 profile（运行被中断时不会自删）
const tmpRoot = path.join(root, 'node_modules/.tmp');
await Promise.all((await fs.readdir(tmpRoot).catch(() => [])).filter(n => n.startsWith('heap-struct-')).map(n => fs.rm(path.join(tmpRoot, n), { recursive: true, force: true })));
const profile = path.join(root, 'node_modules/.tmp', `heap-struct-${Date.now()}`);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore', windowsHide: true });
const browser = spawn(chrome, [
  ...browserArgs(chrome),
  '--headless=new', '--no-proxy-server', `--user-data-dir=${profile}`,
  `--remote-debugging-port=${debug}`, '--no-first-run', '--enable-unsafe-swiftshader',
  '--window-size=1365,900', 'about:blank',
], { stdio: 'ignore', windowsHide: true });

const SAMPLE = `(async () => {
  const { chunks, chunkEdits, dirtyMeshes } = await import('/src/world.ts');
  const { renderer, scene } = await import('/src/render.ts');
  const { player } = await import('/src/player.ts');
  let meshed = 0, withData = 0, withLight = 0, lodFar = 0;
  for (const c of chunks.values()) { if (c.mesh || c.wmesh) meshed++; if (c.data) withData++; if (c.light) withLight++; if (c.lodFar) lodFar++; }
  const dom = document.getElementsByTagName('*').length;
  const canvas = document.getElementsByTagName('canvas').length;
  return {
    heapUsed: performance.memory ? performance.memory.usedJSHeapSize : 0,
    chunks: chunks.size, meshed, withData, withLight, lodFar,
    edits: chunkEdits.size, dirty: dirtyMeshes.size,
    geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
    programs: renderer.info.programs ? renderer.info.programs.length : -1,
    sceneChildren: scene.children.length,
    dom, canvas,
  };
})()`;

let ws;
try {
  const end0 = Date.now() + 60000;
  while (Date.now() < end0) { try { if ((await fetch(`http://localhost:${port}`)).ok) break; } catch { /* retry */ } await pause(300); }
  const pages = await (async () => {
    const end = Date.now() + 60000;
    while (Date.now() < end) {
      try {
        const p = await (await fetch(`http://localhost:${debug}/json`)).json();
        const page = p.find(x => x.type === 'page');
        if (page) return page;
      } catch { /* retry */ }
      await pause(250);
    }
    throw new Error('browser debug timeout');
  })();
  ws = new WebSocket(pages.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0; const pending = new Map();
  ws.onmessage = event => {
    const m = JSON.parse(event.data);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p?.reject(new Error(JSON.stringify(m.error))) : p?.resolve(m.result); }
  };
  const send = (method, params = {}, timeout = 20000) => new Promise((resolve, reject) => {
    const n = ++id;
    const timer = setTimeout(() => { pending.delete(n); reject(new Error('cdp timeout ' + method)); }, timeout);
    pending.set(n, { resolve: v => { clearTimeout(timer); resolve(v); }, reject: e => { clearTimeout(timer); reject(e); } });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression, timeout = 30000) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, timeout);
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300));
    return r.result.value;
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.navigate', { url: `http://localhost:${port}/?world=natural&fresh=1&rd=16&time=6000&gl2=1&smaa=0` });
  const end = Date.now() + 90000;
  while (Date.now() < end) { try { if (await evaluate('!!window.GAME', 8000)) break; } catch { /* retry */ } await pause(500); }

  const steps = minutes * 6;
  const pointsPerLap = Math.max(6, Math.floor(steps / 2));
  for (let step = 0; step < steps; step++) {
    if (drive) {
      const point = step % pointsPerLap;
      const angle = point / pointsPerLap * Math.PI * 2;
      const x = Math.round(Math.cos(angle) * 1500) + 0.5;
      const z = Math.round(Math.sin(angle) * 1500) + 0.5;
      await evaluate(`(async()=>{
        const {player}=await import('/src/player.ts');
        const {_setCreative,_setFlying,_setDead,_setFallDist}=await import('/src/config.ts');
        _setCreative(true);_setFlying(true);_setDead(false);_setFallDist(0);
        player.health=20;player.pos.set(${x},140,${z});player.vel.set(0,0,0);player.yaw=${angle + Math.PI / 2};player.pitch=-0.12;return true;
      })()`).catch(() => { /* 驱动失败不中断 */ });
    } else {
      // 不驱玩：只做与采样同样频次的模块导入，暴露 dev/CDP import 路径的堆行为
      await evaluate(`(async()=>{await import('/src/player.ts');await import('/src/config.ts');await import('/src/world.ts');return true;})()`).catch(() => { /* ignore */ });
    }
    await pause(10000);
    if ((step + 1) % 6 !== 0 && step + 1 !== steps) continue;
    const s = await evaluate(SAMPLE).catch(e => ({ error: String(e).slice(0, 120) }));
    const mb = v => (v / 1048576).toFixed(0) + 'MB';
    console.log(`[struct] m${step + 1 === 1 ? 1 : (step + 1) / 6} heap=${mb(s.heapUsed)} chunks=${s.chunks} meshed=${s.meshed} data=${s.withData} light=${s.withLight} far=${s.lodFar} edits=${s.edits} dirty=${s.dirty} geo=${s.geometries} tex=${s.textures} programs=${s.programs} scene=${s.sceneChildren} dom=${s.dom} canvas=${s.canvas}`);
  }
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  browser?.kill(); server?.kill();
  try { await (await import('node:fs/promises')).rm(profile, { recursive: true, force: true, maxRetries: 3 }); } catch { /* temp only */ }
}
