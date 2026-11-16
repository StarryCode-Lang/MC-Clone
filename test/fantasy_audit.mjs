// Repeatable real-browser audit for fantasy landmarks. It records visual output,
// frame pacing, renderer workload and the complete player-core mesh coverage.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolveSpawnableBrowser } from './browser_path.mjs';

const root = path.resolve('.');
const out = path.join(root, 'test/artifacts');
const commitSha = (() => { try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })();
const worktreeDirty = (() => { try { return !!execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim(); } catch { return true; } })();
const wasmSha = await fs.readFile(path.join(root, 'src/wasm/mcvoxel.wasm')).then(b => crypto.createHash('sha256').update(b).digest('hex')).catch(() => 'missing');
// 清理上次运行遗留的同前缀浏览器 profile（运行被中断时不会自删）
const tmpRoot = path.join(root, 'node_modules/.tmp');
await Promise.all((await fs.readdir(tmpRoot).catch(() => [])).filter(n => n.startsWith('fantasy-audit-')).map(n => fs.rm(path.join(tmpRoot, n), { recursive: true, force: true }).catch(() => {})));
const profile = path.join(root, 'node_modules/.tmp', `fantasy-audit-${Date.now()}`);
const chrome = await resolveSpawnableBrowser();
const port = 8768;
const debug = 9448;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], {
  stdio: 'ignore', windowsHide: true,
});
let browser;
let ws;
const errors = [];
const results = [];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, timeout = 60000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { const value = await fn(); if (value) return value; } catch { /* retry */ }
    await pause(250);
  }
  throw new Error('timeout');
}

try {
  await fs.mkdir(out, { recursive: true });
  await until(async () => (await fetch(`http://localhost:${port}`)).ok);
  browser = spawn(chrome, [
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
  await send('Emulation.setDeviceMetricsOverride', { width: 1365, height: 900, deviceScaleFactor: 1, mobile: false });
  // 软件渲染（SwiftShader / llvmpipe，无 GPU 的 CI）帧率与流送都慢一个数量级：
  // 放宽帧率下限并等核心区收敛，但「7×7 核心区完整」的断言不放宽。
  const gpuName = await evaluate(`(()=>{const c=document.createElement('canvas');const gl=c.getContext('webgl2')||c.getContext('webgl');if(!gl)return '';const ext=gl.getExtension('WEBGL_debug_renderer_info');return ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):''})()`).catch(() => '');
  const software = /swiftshader|llvmpipe|software|basic render/i.test(gpuName);
  console.log('[audit] renderer:', gpuName || '(unknown)');
  const waitCore = async () => {
    const end = Date.now() + (software ? 120000 : 25000);
    while (Date.now() < end) {
      const left = await evaluate(`(async()=>{const {chunks,ckey}=await import('/src/world.ts');const {player}=await import('/src/player.ts');const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);let n=0;for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){const c=chunks.get(ckey(pcx+dx,pcz+dz));if(!c||(!c.mesh&&!c.wmesh))n++;}return n})()`);
      if (left === 0) return true;
      await pause(800);
    }
    return false;
  };

  const scenes = [
    ['citadel', 'citadel', -0.12, 0.78],
    ['crystal', 'crystal', -0.08, 0.62],
    ['ring', 'ring', 0.03, 0.78],
  ];
  for (const [label, structure, pitch, yaw] of scenes) {
    const query = new URLSearchParams({
      world: 'fantasy', demo: '1', fresh: '1', rd: '18', time: '6000', profile: '1',
      struct: structure, pitch: String(pitch), yaw: String(yaw), gl2: '1', smaa: '0', pool: '0',
    });
    await send('Page.navigate', { url: `http://localhost:${port}/?${query}` });
    await until(() => evaluate('!!window.GAME'));
    await pause(2000);
    await waitCore();
    await pause(600); // 精简：1.2s→0.6s
    const metrics = await evaluate(`(async () => {
      const {renderer,scene}=await import('/src/render.ts');
      const {chunks,ckey}=await import('/src/world.ts');
      const {player}=await import('/src/player.ts');
      const {streamDiagnostics}=await import('/src/stream.ts');
      const {cacheStats}=await import('/src/cache.ts');
      const {meshPoolStats,meshFallbackStats}=await import('/src/mesher.ts');
      const {getW}=await import('/src/wasm/registry.ts');
      const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);
      let coreMissing=0,meshed=0;
      for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){
        const c=chunks.get(ckey(pcx+dx,pcz+dz));
        if(!c||(!c.mesh&&!c.wmesh))coreMissing++;
      }
      for(const c of chunks.values())if(c.mesh||c.wmesh)meshed++;
      const __sp0 = (await import('/src/mesher.ts')).streamPerfSnapshot(); // 窗口清零
      const frame=await new Promise(resolve=>{
        let count=0;const start=performance.now();let worst=0,last=start;const samples=[];
        const tick=now=>{const dt=now-last;samples.push(dt);worst=Math.max(worst,dt);last=now;count++;
          if(now-start>=2500){const sorted=samples.slice().sort((a,b)=>a-b),q=p=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))]||0;resolve({fps:count*1000/(now-start),p50Ms:q(.50),p95Ms:q(.95),p99Ms:q(.99),longFrames:samples.filter(v=>v>50).length,worstMs:worst});}else requestAnimationFrame(tick);};
        requestAnimationFrame(tick);
      });
      renderer.render(scene,(await import('/src/render.ts')).camera);
      const mem=performance.memory ? {usedJSHeapSize:performance.memory.usedJSHeapSize,totalJSHeapSize:performance.memory.totalJSHeapSize,jsHeapSizeLimit:performance.memory.jsHeapSizeLimit} : null;
      const w=getW();
      const __sp1 = (await import('/src/mesher.ts')).streamPerfSnapshot();
      // __sp1 即窗口增量（snapshot 读取即清零）
      return { ...frame, chunks:chunks.size, meshed, coreMissing,
        calls:renderer.info.render.drawCalls, triangles:renderer.info.render.triangles,
        frameProfile:(window.__frameProfile ?? null),
        streamPerf:__sp1,
        farProbe:JSON.stringify(window.__farProbe ?? null),
        geometries:renderer.info.memory.geometries, textures:renderer.info.memory.textures,
        objects:scene.children.length, memory:mem,
        wasmBytes:w?.data?.buffer?.byteLength || 0,
        stream:streamDiagnostics(), cache:cacheStats(),
        meshPool:{...meshPoolStats}, meshFallback:{...meshFallbackStats} };
    })()`);
    assert.equal(metrics.coreMissing, 0, `${label}: incomplete 7x7 player core`);
    assert.ok(metrics.fps > (software ? 3 : 10), `${label}: browser rendered below ${software ? 3 : 10} FPS`);
    results.push({ label, ...metrics });
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(out, `fantasy-${label}.png`), Buffer.from(shot.data, 'base64'));
  }
  assert.equal(errors.length, 0, JSON.stringify(errors));
  const report = { results, errors, commitSha, worktreeDirty, wasmSha };
  await fs.writeFile(path.join(out, 'fantasy-audit.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  ws?.close();
  browser?.kill();
  server.kill();
  try { await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }); } catch { /* temp only */ }
}
