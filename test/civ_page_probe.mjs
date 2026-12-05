// 轻量页面诊断：加载奇观世界 URL，轮询 __rendererState，失败提前退出并回传错误面板文本。
// 用法：node test/civ_page_probe.mjs [--kinds=...]（不截图、不录屏）
import path from 'node:path';
import { withBrowser } from '../test/_browser_harness.mjs';

const root = path.resolve('.');
const port = Number(process.env.CIV_PORT || 8793);
const debug = Number(process.env.CIV_DEBUG || 9462);
const url = 'http://localhost:' + port + '/?world=fantasy&demo=1&fresh=1&seed=1337&rd=16&time=6000&gl2=1&smaa=0&hand=0&fov=60&clouds=0&drs=0';

await withBrowser({
  root, port, debug,
  profile: path.join(root, 'node_modules/.tmp', `civ-probe-${Date.now()}`),
  profilePrefix: 'civ-probe-',
  extraChromeArgs: ['--window-size=2560,1440'],
  untilTimeout: 60000, untilInterval: 250,
}, async (ctx) => {
  const { send, evaluate, errors, pause } = ctx;
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*@vite/client*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 2560, height: 1440, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < 45000) {
    await pause(1000);
    last = await evaluate(`(async()=>({
      state: globalThis.__rendererState || null,
      hasGAME: !!window.GAME,
      err: document.getElementById('rendererError')?.textContent || '',
      body: document.body ? document.body.innerText.slice(0,160) : ''
    }))()`).catch((e) => ({ evalError: String(e) }));
    console.log(`[probe] ${((Date.now()-t0)/1000).toFixed(0)}s`, JSON.stringify(last));
    if (last && (last.state === 'ready' || last.state === 'failed')) break;
  }
  if (errors.length) console.log('[probe] page errors:', JSON.stringify(errors.slice(0, 5), null, 1));
  console.log('[probe] final:', JSON.stringify(last));
});
