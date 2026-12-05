// C 域：同会话画质档 bundle GPU/CPU 对照（q0 经典 / q1 均衡 / q2 电影）。
// 口径：整帧 GPU ms（?gputimer=1 → __mcGpuMs），非逐 pass；bundle 差值 = 档间增量。
// 用法：WORLD=fantasy node test/c_bundle_bench.mjs
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, startViteServer, launchChrome, openPage, killTree, until, pause, probeRenderer } from './_browser_harness.mjs';

const WORLD = process.env.WORLD || 'fantasy';
const SEED = process.env.SEED || '1337';
const PORT = Number(process.env.PORT || '8821');
const DEBUG = Number(process.env.DEBUG || '9521');
const outRoot = path.join(ROOT, 'test/artifacts/round-2026-12-05/C');
await fs.mkdir(outRoot, { recursive: true });

const report = { world: WORLD, seed: SEED, startedAt: new Date().toISOString(), bundleBench: [] };
let server, browser, page;
try {
  const query = new URLSearchParams({ fresh: '1', seed: SEED, rd: '10', quality: '2', smaa: '1', time: '6000', profile: '1', drs: '0', clouds: '2', gputimer: '1', world: WORLD });
  server = await startViteServer({ root: ROOT, port: PORT, strictPort: true, untilTimeout: 60000 });
  const profile = path.join(ROOT, 'node_modules/.tmp', `c-bundle-${Date.now()}`);
  browser = await launchChrome({ profile, debugPort: DEBUG, extraArgs: ['--window-size=1600,900', '--enable-unsafe-webgpu', '--enable-unsafe-swiftshader'] });
  page = await openPage({ debugPort: DEBUG, url: 'about:blank' });
  await page.send('Runtime.enable'); await page.send('Page.enable');
  await page.send('Page.navigate', { url: `http://localhost:${PORT}/?${query}` });
  await until(async () => page.evaluate(`window.GAME && globalThis.__rendererState === 'ready'`), 60000, 250);
  await pause(2000);
  await page.evaluate(`(()=>{try{document.getElementById('btnPlay')?.click();}catch{}const ov=document.getElementById('overlay');if(ov)ov.style.display='none';const hud=document.getElementById('hud');if(hud)hud.style.display='none';document.documentElement.classList.add('game-input');})()`);
  await pause(1000);
  report.gpu = await probeRenderer(page.evaluate);

  for (const q of [0, 1, 2]) {
    await page.evaluate(`(async()=>{const r=await import('/src/render.ts');r.setVisualQuality(${q});})()`);
    await pause(1400); // 等管线重建 + 暖身
    const sample = await page.evaluate(`(async()=>{
      const gpu=[],cpu=[];
      for(let i=0;i<150;i++){await new Promise(res=>requestAnimationFrame(res));
        if(globalThis.__mcGpuMs!=null)gpu.push(globalThis.__mcGpuMs);
        if(globalThis.__mcFrameCpuMs!=null)cpu.push(globalThis.__mcFrameCpuMs);}
      const med=a=>a.length?[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)]:null;
      const p90=a=>a.length?[...a].sort((x,y)=>x-y)[Math.floor(a.length*0.9)]:null;
      return {gpuP50:med(gpu),gpuP90:p90(gpu),cpuP50:med(cpu),samples:gpu.length};
    })()`);
    report.bundleBench.push({ quality: q, ...sample });
    console.log(`[C-bundle] q${q} gpuP50=${sample.gpuP50} gpuP90=${sample.gpuP90} cpuP50=${sample.cpuP50}`);
  }
  report.finishedAt = new Date().toISOString();
  await fs.writeFile(path.join(outRoot, `c-bundle-${WORLD}.json`), JSON.stringify(report, null, 2));
} catch (e) {
  report.fatal = String(e?.stack || e);
  await fs.writeFile(path.join(outRoot, `c-bundle-${WORLD}.json`), JSON.stringify(report, null, 2));
  console.error('[C-bundle] FAIL', report.fatal);
} finally {
  try { page?.close(); } catch {}
  if (browser) killTree(browser.child);
  if (server?.child) killTree(server.child);
}
