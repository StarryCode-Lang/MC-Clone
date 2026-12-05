// GL2 回退后处理回归用例（一条命令可跑）：
//   node test/gl2_post_regression.mjs
//
// 判定标准（全部满足才 PASS）：
//   1. 强制 WebGL2 启动，后端确认为 webgl2；
//   2. 电影档后处理管线就绪（postProcessing.ready && hasPipeline）；
//   3. 控制台/日志中不出现 SSR 步长混型及其连锁失效签名
//      （no matching overloaded / cannot convert / program not valid /
//       program not linked / Shader Error / GL_INVALID_OPERATION / uniform buffer too small）；
//   4. 一帧后渲染内存非空（纹理/几何体已建），证明后处理链实际生效。
//
// 证据产物：test/artifacts/materials-render/gl2-fix/regression.json
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ROOT, withBrowser, probeRenderer } from './_browser_harness.mjs';

const PORT = 8793, DEBUG = 9473;
const outDir = path.join(ROOT, 'test/artifacts/materials-render/gl2-fix');
await fs.mkdir(outDir, { recursive: true });

const query = new URLSearchParams({
  fresh: '1', seed: '1337', rd: '10', quality: '2', smaa: '1', time: '6000',
  profile: '1', drs: '0', clouds: '2', gl2: '1',
});

const report = { startedAt: new Date().toISOString(), url: `/?${query}`, checks: {}, diagnostics: [] };

await withBrowser({
  root: ROOT, port: PORT, debug: DEBUG,
  profile: path.join(ROOT, 'node_modules/.tmp', 'gl2-regress-' + Date.now()),
  profilePrefix: 'gl2-regress-',
  extraChromeArgs: ['--window-size=1600,900', '--enable-unsafe-swiftshader'],
}, async (ctx) => {
  const { evaluate, until, pause, events } = ctx;
  await ctx.send('Runtime.enable');
  await ctx.send('Page.enable');
  await ctx.send('Log.enable');
  await ctx.send('Page.navigate', { url: `http://localhost:${PORT}/?${query}` });

  await until(async () => evaluate(`window.GAME && globalThis.__rendererState === 'ready'`), 60000, 250);
  await pause(2000);
  await evaluate(`(()=>{try{document.getElementById('btnPlay')?.click();}catch{}const ov=document.getElementById('overlay');if(ov)ov.style.display='none';const hud=document.getElementById('hud');if(hud)hud.style.display='none';document.documentElement.classList.add('game-input');})()`);
  await pause(1200);

  const state = await evaluate(`(async()=>{
    const r = await import('/src/render.ts');
    return {
      backend: r.renderer.backend?.isWebGPUBackend ? 'webgpu' : (r.renderer.backend?.isWebGLBackend ? 'webgl2' : 'unknown'),
      post: { ready: r.postProcessing.ready, quality: r.postProcessing.quality, hasPipeline: !!r.postProcessing.pp },
      memory: { textures: r.renderer.info.memory.textures, geometries: r.renderer.info.memory.geometries },
    };
  })()`);
  report.state = state;
  report.gpu = await probeRenderer(evaluate);

  // 采集控制台 / 异常 / 日志消息
  const failRe = /no matching overloaded|cannot convert|program not valid|program not linked|Shader Error|GL_INVALID_OPERATION|uniform buffer that is too small|useProgram/i;
  for (const e of events) {
    let text = '';
    if (e.method === 'Runtime.consoleAPICalled') text = (e.params.args || []).map(a => a.value ?? a.description ?? a.type).join(' ');
    else if (e.method === 'Runtime.exceptionThrown') text = e.params.exceptionDetails?.exception?.description || e.params.exceptionDetails.text || '';
    else if (e.method === 'Log.entryAdded') text = `${e.params.entry?.source || ''} ${e.params.entry?.text || ''}`;
    if (text && failRe.test(text)) report.diagnostics.push(text.slice(0, 1200));
  }

  // 断言
  report.checks.backendIsGL2 = state.backend === 'webgl2';
  report.checks.postReady = state.post.ready === true && state.post.hasPipeline === true;
  report.checks.noShaderFailure = report.diagnostics.length === 0;
  report.checks.memoryPopulated = state.memory.textures > 0 && state.memory.geometries > 0;

  const pass = Object.values(report.checks).every(Boolean);
  report.pass = pass;
  report.finishedAt = new Date().toISOString();
  await fs.writeFile(path.join(outDir, 'regression.json'), JSON.stringify(report, null, 2));

  console.log('[gl2-regress]', JSON.stringify({ backend: state.backend, checks: report.checks, diagnostics: report.diagnostics.length, pass }));
  assert(report.checks.backendIsGL2, '后端不是 WebGL2');
  assert(report.checks.postReady, '后处理管线未就绪');
  assert(report.checks.noShaderFailure, '存在后处理着色器编译/链接失败签名');
  assert(report.checks.memoryPopulated, '渲染内存为空，后处理链未生效');
});

if (!report.pass) process.exit(1);
