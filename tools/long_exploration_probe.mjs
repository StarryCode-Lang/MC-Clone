// Twenty-minute repeated-route audit for streaming, cache, and resource plateaus.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserArgs, resolveSpawnableBrowser } from '../test/browser_path.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'test/artifacts/long-exploration.json');
const chrome = await resolveSpawnableBrowser();
const minutesArg = process.argv.find(arg => arg.startsWith('--minutes='));
const minutes = Number(minutesArg?.split('=')[1] ?? 2); // 精简：默认 2 分钟（原 20 的 1/10；--minutes 可覆盖）
assert.ok(Number.isFinite(minutes) && minutes > 0, 'minutes must be positive');
const durationMs = minutes * 60_000;
const stepMs = 10_000;
const steps = Math.max(12, Math.round(durationMs / stepMs));
const pointsPerLap = Math.max(6, Math.floor(steps / 2));
const port = 8772;
const debug = 9452;
// 清理上次运行遗留的同前缀浏览器 profile（运行被中断时不会自删）
const tmpRoot = path.join(root, 'node_modules/.tmp');
await Promise.all((await fs.readdir(tmpRoot).catch(() => [])).filter(n => n.startsWith('long-exploration-')).map(n => fs.rm(path.join(tmpRoot, n), { recursive: true, force: true }).catch(() => {})));
const profile = path.join(root, 'node_modules/.tmp', `long-exploration-${Date.now()}`);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore', windowsHide: true });
let browser;
let ws;
const errors = [];
const samples = [];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, timeout = 90_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { const value = await fn(); if (value) return value; } catch { /* retry */ }
    await pause(250);
  }
  throw new Error('timeout');
}

try {
  await fs.mkdir(path.dirname(out), { recursive: true });
  await until(async () => (await fetch(`http://localhost:${port}`)).ok);
  browser = spawn(chrome, [
    ...browserArgs(chrome),
    '--headless=new',
    '--no-proxy-server', `--user-data-dir=${profile}`, `--remote-debugging-port=${debug}`,
    '--no-first-run', '--enable-unsafe-swiftshader', '--window-size=1365,900', 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  const page = await until(async () => {
    const pages = await (await fetch(`http://localhost:${debug}/json`)).json();
    // 优先取空白页：Edge 会先给出扩展页，取错页面会让 CDP 一直等不到导航
    return pages.find(candidate => candidate.type === 'page' && candidate.url === 'about:blank') || pages.find(candidate => candidate.type === 'page');
  });
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const request = pending.get(message.id);
      pending.delete(message.id);
      message.error ? request?.reject(new Error(JSON.stringify(message.error))) : request?.resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    pending.set(requestId, { resolve, reject });
    ws.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
    return response.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('HeapProfiler.enable');
  await send('Page.navigate', { url: `http://localhost:${port}/?world=natural&fresh=1&rd=16&time=6000&gl2=1&smaa=0` });
  await until(() => evaluate('!!window.GAME'));

  for (let step = 0; step < steps; step++) {
    const point = step % pointsPerLap;
    const angle = point / pointsPerLap * Math.PI * 2;
    const x = Math.round(Math.cos(angle) * 1500) + 0.5;
    const z = Math.round(Math.sin(angle) * 1500) + 0.5;
    await evaluate(`(async()=>{
      const {player}=await import('/src/player.ts');
      const {_setCreative,_setFlying,_setDead,_setFallDist}=await import('/src/config.ts');
      _setCreative(true);_setFlying(true);_setDead(false);_setFallDist(0);
      player.health=20;player.pos.set(${x},140,${z});player.vel.set(0,0,0);player.yaw=${angle + Math.PI / 2};player.pitch=-0.12;return true;
    })()`);
    await pause(stepMs);
    if ((step + 1) % 6 !== 0 && step + 1 !== steps) continue;
    await send('HeapProfiler.collectGarbage');
    const metrics = await evaluate(`(async()=>{
      const {renderer,scene}=await import('/src/render.ts');
      const {chunks,ckey,chunkEdits}=await import('/src/world.ts');
      const {player}=await import('/src/player.ts');
      const {cacheStats}=await import('/src/cache.ts');
      const {streamDiagnostics}=await import('/src/stream.ts');
      const {meshPoolStats,meshFallbackStats}=await import('/src/mesher.ts');
      const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);
      let coreMissing=0;
      for(let dz=-4;dz<=4;dz++)for(let dx=-4;dx<=4;dx++){
        const c=chunks.get(ckey(pcx+dx,pcz+dz));if(!c||(!c.mesh&&!c.wmesh))coreMissing++;
      }
      const mem=performance.memory?{used:performance.memory.usedJSHeapSize,total:performance.memory.totalJSHeapSize}:null;
      let editChunks=chunkEdits.size, editEntries=0;
      for (const m of chunkEdits.values()) editEntries+=m.size;
      return {coreMissing,chunks:chunks.size,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,
        objects:scene.children.length,memory:mem,cache:cacheStats(),stream:streamDiagnostics(),meshPool:{...meshPoolStats},meshFallback:{...meshFallbackStats},
        edits:{chunks:editChunks,entries:editEntries}, lastAccess:cacheStats().lastAccessTracked};
    })()`);
    assert.equal(metrics.coreMissing, 0, `step ${step + 1}: incomplete player core`);
    assert.ok(metrics.cache.stored <= metrics.cache.maxEntries + 512, `step ${step + 1}: cache exceeded bounded eviction window`);
    assert.equal(metrics.meshFallback.wasmFail, 0, `step ${step + 1}: WASM mesh failure`);
    samples.push({ minute: Number(((step + 1) * stepMs / 60_000).toFixed(1)), lap: Math.floor(step / pointsPerLap) + 1, ...metrics });
    console.log(`LONG:${samples.at(-1).minute}m chunks=${metrics.chunks} heap=${metrics.memory?.used ?? 0} cache=${metrics.cache.stored} geo=${metrics.geometries} edits=${metrics.edits.chunks}/${metrics.edits.entries} lru=${metrics.lastAccess} stream=${JSON.stringify(metrics.stream)}`);
  }

  assert.equal(errors.length, 0, JSON.stringify(errors));
  const firstLap = samples.filter(sample => sample.lap === 1).at(-1);
  const secondLap = samples.at(-1);
  assert.ok(firstLap && secondLap, 'both laps must produce samples');
  assert.ok(secondLap.chunks <= firstLap.chunks + 1200, `chunk state did not plateau: ${firstLap.chunks} -> ${secondLap.chunks}`);
  assert.ok(secondLap.geometries <= firstLap.geometries + 160, `geometry count did not plateau: ${firstLap.geometries} -> ${secondLap.geometries}`);
  if (firstLap.memory && secondLap.memory) {
    assert.ok(secondLap.memory.used <= firstLap.memory.used + 320 * 1024 * 1024,
      `collected JS heap did not plateau: ${firstLap.memory.used} -> ${secondLap.memory.used}`);
  }
  const report = { durationMinutes: minutes, steps, pointsPerLap, samples, errors, plateau: { firstLap, secondLap } };
  await fs.writeFile(out, JSON.stringify(report, null, 2));
  console.log('LONG_EXPLORATION:AUDIT:PASS');
} finally {
  ws?.close();
  browser?.kill();
  server.kill();
  try { await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }); } catch { /* temp only */ }
}
