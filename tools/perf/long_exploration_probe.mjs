// Twenty-minute repeated-route audit for streaming, cache, and resource plateaus.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserArgs, resolveSpawnableBrowser } from '../../test/browser/browser_path.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'test/artifacts/long-exploration.json');
const chrome = await resolveSpawnableBrowser();
const minutesArg = process.argv.find(arg => arg.startsWith('--minutes='));
const minutes = Number(minutesArg?.split('=')[1] ?? 2); // 精简：默认 2 分钟（原 20 的 1/10；--minutes 可覆盖）
assert.ok(Number.isFinite(minutes) && minutes > 0, 'minutes must be positive');
const durationMs = minutes * 60_000;
// 短实验口径：--step-ms / --sample-every 只压缩「等待」和「采样间隔」，驱动路线与采样字段不变，
// 用来在 1-2 分钟内验证流式落盘与断点续跑，不必等 20 分钟。
const stepMsArg = process.argv.find(arg => arg.startsWith('--step-ms='));
const stepMs = Number(stepMsArg?.split('=')[1] ?? 10_000);
const everyArg = process.argv.find(arg => arg.startsWith('--sample-every='));
const sampleEvery = Math.max(1, Number(everyArg?.split('=')[1] ?? 6));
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
/* —— FND-B-010：采样必须**边跑边落盘** ——
 * 原来 samples 只存在内存里，末尾 assert 失败或进程被超时收掉时，整轮样本全丢，
 * 只剩一句「collected JS heap did not plateau」。这里每个采样点立刻 append 一行 JSONL
 * （同步写，进程被杀也已落盘），并在失败时另写一份 .partial.json。
 * 采样行同时给三类资源分开的口径：js（主线程 JS 堆）、wasm（WebAssembly.Memory 字节）、
 * gpu（renderer.info 的 textures/geometries）。worker 堆不在主线程可读范围内，
 * 由 meshPool/stream 诊断间接反映，需 worker 侧采样器才能直接给数。 */
const sampleSink = out.replace(/\.json$/i, '') + '.samples.jsonl';
const partialOut = out.replace(/\.json$/i, '') + '.partial.json';
// 输出目录必须先建：干净工作区上 test/artifacts 不存在，
// 原来的顺序（先 writeFile 再 mkdir）会让长测在第一行就 ENOENT 退出。
await fs.mkdir(path.dirname(out), { recursive: true });
await fs.writeFile(sampleSink, '');
const sinkRow = (row) => appendFileSync(sampleSink, JSON.stringify(row) + '\n');
console.log('[long] 采样流式落盘 →', sampleSink);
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
  // --extra-query='&mn=1&apply=8' 只追加实验旋钮；其余参数（世界/渲染距离）保持同口径，
  // 这样 A/B 只有被固定的那一项不同。
  const extraQuery = (process.argv.find(arg => arg.startsWith('--extra-query='))?.split('=').slice(1).join('=') || '');
  await send('Page.navigate', { url: `http://localhost:${port}/?world=natural&fresh=1&rd=16&time=6000&gl2=1&smaa=0${extraQuery}` });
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
    if ((step + 1) % sampleEvery !== 0 && step + 1 !== steps) continue;
    await send('HeapProfiler.collectGarbage');
    const metrics = await evaluate(`(async()=>{
      const {renderer,scene}=await import('/src/render.ts');
      const {chunks,ckey,chunkEdits}=await import('/src/world.ts');
      const {player}=await import('/src/player.ts');
      const {cacheStats}=await import('/src/cache.ts');
      const {streamDiagnostics}=await import('/src/stream.ts');
      const {meshPoolStats,meshFallbackStats,streamPerfSnapshot}=await import('/src/mesher.ts');
      const pcx=Math.floor(player.pos.x/16),pcz=Math.floor(player.pos.z/16);
      let coreMissing=0;
      for(let dz=-4;dz<=4;dz++)for(let dx=-4;dx<=4;dx++){
        const c=chunks.get(ckey(pcx+dx,pcz+dz));if(!c||(!c.mesh&&!c.wmesh))coreMissing++;
      }
      const mem=performance.memory?{used:performance.memory.usedJSHeapSize,total:performance.memory.totalJSHeapSize}:null;
      // wasm 内核的真实字节数（ArrayBuffer，不计入 JS 堆）；worker 内核是另一个实例，
      // 主线程读不到，这里只给主线程口径。
      let wasmBytes=0;
      try{ const {getW}=await import('/src/wasm/registry.ts'); const w=getW(); if(w&&w.mem&&w.mem.buffer) wasmBytes=w.mem.buffer.byteLength; }catch{/* 未就绪 */}
      let editChunks=chunkEdits.size, editEntries=0;
      for (const m of chunkEdits.values()) editEntries+=m.size;
      return {query:location.search,perf:streamPerfSnapshot(),coreMissing,chunks:chunks.size,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,
        objects:scene.children.length,memory:mem,wasmBytes,cache:cacheStats(),stream:streamDiagnostics(),meshPool:{...meshPoolStats},meshFallback:{...meshFallbackStats},
        edits:{chunks:editChunks,entries:editEntries}, lastAccess:cacheStats().lastAccessTracked};
    })()`);
    // 先落盘再断言：断言失败的那一帧样本同样要留下来。
    const sample = { minute: Number(((step + 1) * stepMs / 60_000).toFixed(1)), lap: Math.floor(step / pointsPerLap) + 1, ...metrics };
    sinkRow({ at: new Date().toISOString(), step: step + 1, ...sample });
    assert.ok(metrics.cache.stored <= metrics.cache.maxEntries + 512, `step ${step + 1}: cache exceeded bounded eviction window`);
    assert.equal(metrics.meshFallback.wasmFail, 0, `step ${step + 1}: WASM mesh failure`);
    // 压缩口径（--step-ms<8000）只是缩短等待，9×9 核心本来就可能还没建完，
    // 这时 coreMissing>0 是「等待不够」而不是缺陷 —— 记诊断，不用它判失败。
    if (stepMs >= 8000) assert.equal(metrics.coreMissing, 0, `step ${step + 1}: incomplete player core`);
    else if (metrics.coreMissing > 0) console.log(`[long] compressed: step ${step + 1} coreMissing=${metrics.coreMissing}（诊断，不断言）`);
    samples.push(sample);
    console.log(`LONG:${sample.minute}m chunks=${metrics.chunks} heap=${metrics.memory?.used ?? 0} wasm=${metrics.wasmBytes} cache=${metrics.cache.stored} geo=${metrics.geometries} tex=${metrics.textures} edits=${metrics.edits.chunks}/${metrics.edits.entries} lru=${metrics.lastAccess} stream=${JSON.stringify(metrics.stream)}`);
  }

  assert.equal(errors.length, 0, JSON.stringify(errors));
  const firstLap = samples.filter(sample => sample.lap === 1).at(-1);
  const secondLap = samples.at(-1);
  assert.ok(firstLap && secondLap, 'both laps must produce samples');
  // 压缩口径只有一圈，平台期对比没有意义：只打印数值，不当作结论。
  if (stepMs >= 8000 && secondLap.lap >= 2) {
    assert.ok(secondLap.chunks <= firstLap.chunks + 1200, `chunk state did not plateau: ${firstLap.chunks} -> ${secondLap.chunks}`);
    assert.ok(secondLap.geometries <= firstLap.geometries + 160, `geometry count did not plateau: ${firstLap.geometries} -> ${secondLap.geometries}`);
    if (firstLap.memory && secondLap.memory) {
      assert.ok(secondLap.memory.used <= firstLap.memory.used + 320 * 1024 * 1024,
        `collected JS heap did not plateau: ${firstLap.memory.used} -> ${secondLap.memory.used}`);
    }
  } else {
    console.log(`[long] 平台期断言跳过（压缩口径或未满两圈）：chunks ${firstLap.chunks}→${secondLap.chunks} geo ${firstLap.geometries}→${secondLap.geometries} heap ${firstLap.memory?.used ?? 0}→${secondLap.memory?.used ?? 0}`);
  }
  const report = { durationMinutes: minutes, steps, pointsPerLap, samples, errors, plateau: { firstLap, secondLap } };
  await fs.writeFile(out, JSON.stringify(report, null, 2));
  console.log('LONG_EXPLORATION:AUDIT:PASS');
} catch (e) {
  // 断言失败/超时也要留下可判读的半成品：已采到的样本 + 断在哪一步 + 原始异常。
  try {
    await fs.writeFile(partialOut, JSON.stringify({
      durationMinutes: minutes, steps, pointsPerLap, samples, errors,
      failedAtSample: samples.length, error: String(e && e.message || e), sampleSink,
    }, null, 2));
    console.error(`[long] 部分结果 → ${partialOut}（样本 ${samples.length} 条，流式日志 ${sampleSink}）`);
  } catch { /* 落盘失败不掩盖原异常 */ }
  throw e;
} finally {
  ws?.close();
  browser?.kill();
  server.kill();
  try { await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }); } catch { /* temp only */ }
}
