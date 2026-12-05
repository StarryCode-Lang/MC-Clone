// 旧提交（b1c41e4）对照镜头补拍：worktree 根目录起独立 dev server，独立 Chrome profile。
// 用途：基线探针早期把 pitch 符号拍反，sky-up 拍到地面；这里在旧代码上重拍抬头天空 + 水平远景，
// 与 after/ 下同镜头成对比较（banding / 雾色趋同 / 背景抢主体）。
import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT, startViteServer, launchChrome, openPage, until, pause, probeRenderer } from './_browser_harness.mjs';

const OLD_ROOT = path.join(ROOT, 'node_modules/.tmp/oldtree');
const PORT = 8792, DEBUG = 9472;
const outRoot = path.join(ROOT, 'test/artifacts/materials-render', 'baseline');
await fs.mkdir(outRoot, { recursive: true });

const query = new URLSearchParams({ fresh: '1', seed: '1337', rd: '10', quality: '2', smaa: '1', time: '6000', profile: '1', drs: '0', clouds: '2' });

const report = { startedAt: new Date().toISOString(), note: '旧提交 b1c41e4 worktree 补拍；旧代码无 dither / 无 applyFogAtmosphereTint。', shots: [] };

let server, browser, page;
try {
  server = await startViteServer({ root: OLD_ROOT, port: PORT, strictPort: true, untilTimeout: 60000 });
  const profile = path.join(ROOT, 'node_modules/.tmp', `old-sky-${Date.now()}`);
  browser = await launchChrome({ profile, debugPort: DEBUG, extraArgs: ['--window-size=1600,900', '--enable-unsafe-webgpu', '--enable-unsafe-swiftshader'] });
  page = await openPage({ debugPort: DEBUG, url: 'about:blank' });
  await page.send('Runtime.enable');
  await page.send('Page.enable');
  await page.send('Page.navigate', { url: `http://localhost:${PORT}/?${query}` });
  await until(async () => page.evaluate(`window.GAME && globalThis.__rendererState === 'ready'`), 60000, 250);
  await pause(2500);
  await page.evaluate(`(()=>{try{document.getElementById('btnPlay')?.click();}catch{}const ov=document.getElementById('overlay');if(ov)ov.style.display='none';const hud=document.getElementById('hud');if(hud)hud.style.display='none';document.documentElement.classList.add('game-input');})()`);
  await pause(1200);

  const base = await page.evaluate(`(async()=>{const r=await import('/src/render.ts');return{backend:r.renderer.backend?.isWebGPUBackend?'webgpu':'webgl2',post:{ready:r.postProcessing.ready,quality:r.postProcessing.quality}};})()`);
  report.base = base;
  report.gpu = await probeRenderer(page.evaluate);

  async function shot(name, yaw, pitch) {
    await page.evaluate(`(()=>{const p=window.GAME.player;p.yaw=${yaw};p.pitch=${pitch};p.vel.set(0,0,0);})()`);
    await pause(700);
    const res = await page.send('Page.captureScreenshot', { format: 'png' });
    const buf = Buffer.from(res.data, 'base64');
    const file = `${name}-oldcode.png`;
    await fs.writeFile(path.join(outRoot, file), buf);
    const px = await page.evaluate(`(async()=>{const img=new Image();img.src='data:image/png;base64,${res.data}';await img.decode();const c=document.createElement('canvas');c.width=160;c.height=90;const g=c.getContext('2d');g.drawImage(img,0,0,160,90);const d=g.getImageData(0,0,160,90).data;let min=255,max=0,sum=0,sum2=0,n=0;for(let k=0;k<d.length;k+=16){const v=(d[k]+d[k+1]+d[k+2])/3;min=Math.min(min,v);max=Math.max(max,v);sum+=v;sum2+=v*v;n++;}const mean=sum/n;return{min,max,mean,variance:sum2/n-mean*mean};})()`);
    report.shots.push({ name, file, bytes: buf.length, pixels: px, pose: { yaw, pitch } });
    console.log('SHOT', file, px);
  }

  await shot('sky-up', 0.65, 1.35);
  await shot('horizon', 0.65, 0.05);
  report.finishedAt = new Date().toISOString();
  await fs.writeFile(path.join(outRoot, 'oldcode-capture.json'), JSON.stringify(report, null, 2));
  console.log('OLDCODE CAPTURE DONE', base);
} finally {
  try { page?.close(); } catch {}
  if (browser) { const { killTree } = await import('./_browser_harness.mjs'); killTree(browser.child); }
  if (server) { const { killTree } = await import('./_browser_harness.mjs'); killTree(server.child); }
}
