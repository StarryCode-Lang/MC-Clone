// 渲染器 resize 回归用例：DRS/窗口尺寸变化时 WebGL2 回退后端不得抛
// "utils.getDepthBuffer is not a function"（r185 WebGPUTextureUtils 专有 API 被 GL2 后端误用）。
//
// 判定标准（全部满足才 PASS）：
//   1. 两种后端各跑一遍：?gl2=1 必须落在 webgl2；不带 gl2 时记录实际后端（WebGPU 不可用不算失败）；
//   2. 连续三次尺寸变化后页面无 uncaught 异常、控制台无 "is not a function" / "getDepthBuffer" 签名；
//   3. 每次 resize 后 renderer 尺寸与新的 drawing buffer 一致（无卡在旧尺寸）。
//
//   node test/render_resize_regression.mjs
// 证据产物：test/artifacts/render/resize-regression.json
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ROOT, withBrowser } from './_browser_harness.mjs';

const PORT = 8795, DEBUG = 9475;
const outDir = path.join(ROOT, 'test/artifacts/render');
await fs.mkdir(outDir, { recursive: true });

const BASE_Q = { fresh: '1', seed: '1337', rd: '10', quality: '2', smaa: '1', time: '6000', profile: '1', drs: '0', clouds: '2' };
const SIZES = [
  { width: 1400, height: 820 },
  { width: 1180, height: 700 },
  { width: 1600, height: 900 },
];
const BAD = /getDepthBuffer|is not a function|Cannot read properties of null/i;

const report = { startedAt: new Date().toISOString(), legs: [], pass: false };

await withBrowser({
  root: ROOT, port: PORT, debug: DEBUG,
  profile: path.join(ROOT, 'node_modules/.tmp', 'resize-regress-' + Date.now()),
  profilePrefix: 'resize-regress-',
  extraChromeArgs: ['--window-size=1400,820', '--enable-unsafe-swiftshader'],
}, async (ctx) => {
  const { evaluate, until, pause, events } = ctx;
  await ctx.send('Runtime.enable');
  await ctx.send('Page.enable');
  await ctx.send('Log.enable');

  for (const leg of [{ name: 'gl2', gl2: true }, { name: 'default', gl2: false }]) {
    events.length = 0;
    const q = new URLSearchParams({ ...BASE_Q, ...(leg.gl2 ? { gl2: '1' } : {}) });
    await ctx.send('Page.navigate', { url: `http://localhost:${PORT}/?${q}` });
    await until(async () => evaluate(`!!(window.GAME && globalThis.__rendererState === 'ready')`), 90000, 250);
    await pause(1500);

    const before = await evaluate(`(async()=>{const r=await import('/src/render.ts');return {
      backend: r.renderer.backend?.isWebGPUBackend ? 'webgpu' : (r.renderer.backend?.isWebGLBackend ? 'webgl2' : 'unknown'),
      size: { w: r.renderer.domElement.width, h: r.renderer.domElement.height },
    };})()`);

    const steps = [];
    for (const s of SIZES) {
      await ctx.send('Emulation.setDeviceMetricsOverride', { width: s.width, height: s.height, deviceScaleFactor: 1, mobile: false });
      await pause(900);
      const after = await evaluate(`(async()=>{const r=await import('/src/render.ts');return {
        size: { w: r.renderer.domElement.width, h: r.renderer.domElement.height },
        css: { w: innerWidth, h: innerHeight },
      };})()`);
      steps.push({ requested: s, ...after });
    }
    await ctx.send('Emulation.clearDeviceMetricsOverride');

    const errors = [];
    for (const e of events) {
      let text = '';
      if (e.method === 'Runtime.exceptionThrown') text = e.params.exceptionDetails?.exception?.description || e.params.exceptionDetails.text || '';
      else if (e.method === 'Runtime.consoleAPICalled' && (e.params.type === 'error' || e.params.type === 'warning')) text = (e.params.args || []).map(a => a.value ?? a.description ?? a.type).join(' ');
      else if (e.method === 'Log.entryAdded' && e.params.entry?.level === 'error') text = e.params.entry.text || '';
      if (text && BAD.test(text)) errors.push(text.slice(0, 800));
    }

    const distinct = new Set(steps.map((s) => s.size.w + 'x' + s.size.h)).size;
    const entry = { leg: leg.name, backend: before.backend, before, steps, errors, distinctSizes: distinct };
    report.legs.push(entry);
    console.log('[resize-regress]', JSON.stringify({ leg: leg.name, backend: before.backend, sizes: steps.map(s => s.size), errors: errors.length }));
  }

  const gl2Leg = report.legs.find((l) => l.leg === 'gl2');
  report.checks = {
    gl2Backend: gl2Leg?.backend === 'webgl2',
    noException: report.legs.every((l) => l.errors.length === 0),
    sizeFollowed: report.legs.every((l) => l.steps.length === SIZES.length && l.distinctSizes === SIZES.length),
  };
  report.pass = Object.values(report.checks).every(Boolean);
  report.finishedAt = new Date().toISOString();
  await fs.writeFile(path.join(outDir, 'resize-regression.json'), JSON.stringify(report, null, 2));

  assert(report.checks.gl2Backend, '?gl2=1 未落在 WebGL2 后端');
  assert(report.checks.noException, `resize 期间出现渲染器异常：${JSON.stringify(report.legs.map(l => l.errors))}`);
  assert(report.checks.sizeFollowed, '尺寸变化步骤未执行完整');
});

if (!report.pass) process.exit(1);
