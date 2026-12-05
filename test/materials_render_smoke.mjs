// 冒烟：起独立 vite(8791) + 独立 profile Chrome，确认后端类型与就绪信号。
// 用法: node test/materials_render_smoke.mjs
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT, startViteServer, launchChrome, openPage, killTree, until, pause } from './_browser_harness.mjs';

const PORT = 8791, DEBUG = 9471;
const profile = path.join(ROOT, 'node_modules/.tmp', `mat-render-smoke-${Date.now()}`);

let server, browser, page;
try {
  server = await startViteServer({ root: ROOT, port: PORT, strictPort: true, untilTimeout: 60000 });
  browser = await launchChrome({
    profile, debugPort: DEBUG,
    extraArgs: ['--window-size=1600,900', '--enable-unsafe-webgpu', '--enable-unsafe-swiftshader'],
  });
  page = await openPage({ debugPort: DEBUG, url: 'about:blank' });
  await page.send('Runtime.enable');
  await page.send('Page.enable');
  const gl2 = process.env.GL2 === '1';
  await page.send('Page.navigate', { url: `http://localhost:${PORT}/?fresh=1&seed=1337&rd=10&quality=2&smaa=1&time=6000&profile=1&drs=0${gl2 ? '&gl2=1' : ''}` });
  await until(async () => page.evaluate(`window.GAME && globalThis.__rendererState === 'ready'`), 60000, 250);
  await pause(2500);
  const info = await page.evaluate(`(async()=>{
    const r = await import('/src/render.ts');
    const l = await import('/src/lighting_quality.ts');
    return {
      backend: r.renderer.backend?.isWebGPUBackend ? 'webgpu' : r.renderer.backend?.isWebGLBackend ? 'webgl2' : 'unknown',
      visualQuality: l.visualQuality,
      post: { ready: r.postProcessing.ready, loading: r.postProcessing.loading, error: r.postProcessing.error, quality: r.postProcessing.quality, hasPipeline: !!r.postProcessing.pp },
      memory: { textures: r.renderer.info.memory.textures, geometries: r.renderer.info.memory.geometries },
      render: { drawCalls: r.renderer.info.render.drawCalls, triangles: r.renderer.info.render.triangles },
      viewport: [innerWidth, innerHeight], canvas: [r.canvas.width, r.canvas.height],
      gpu: (()=>{const c=document.createElement('canvas');const gl=c.getContext('webgl2')||c.getContext('webgl');const e=gl&&gl.getExtension('WEBGL_debug_renderer_info');return e?String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)):''})(),
    };
  })()`);
  console.log('SMOKE OK', JSON.stringify(info, null, 2));
} catch (e) {
  console.error('SMOKE FAIL', String(e?.stack || e));
  process.exitCode = 1;
} finally {
  try { page?.close(); } catch {}
  if (browser) killTree(browser.child);
  if (server?.child) killTree(server.child);
  try { await fs.rm(profile, { recursive: true, force: true, maxRetries: 3 }); } catch {}
}
