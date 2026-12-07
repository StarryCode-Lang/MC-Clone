// 手机/平板触控审计：用 Chrome 设备模拟运行真实 Pointer Events 合同。
//
// 编排装配抽到 test/browser/_browser_harness.mjs（withBrowser）：浏览器发现 / vite dev server
// 起停 / Chrome 启动参数 / CDP 连接 / pause / until / 定向收尾都走共享实现。
// 断言、产物、退出码与改造前完全一致。
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser } from './_browser_harness.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const port = 8770;
const debugPort = 9450;
const base = `http://localhost:${port}`;
const profile = path.join(os.tmpdir(), `mcc-touch-audit-${process.pid}-${Date.now()}`);

// 多标签编排：外部已起好 server / Chrome 时用环境变量传入（本脚本在其中开一个新标签页）。
const sharedServerPort = Number.parseInt(process.env.MCC_AUDIT_SERVER_PORT || '', 10);
const sharedDebugPort = Number.parseInt(process.env.MCC_AUDIT_DEBUG_PORT || '', 10);
const effectiveBase = sharedServerPort ? `http://localhost:${sharedServerPort}` : base;

await withBrowser({
  root,
  port: sharedServerPort || port,
  debug: sharedDebugPort || debugPort,
  profile,
  profilePrefix: 'mcc-touch-audit-',
  untilTimeout: 45000,
  untilInterval: 200,
  server: sharedServerPort ? { child: null, port: sharedServerPort, base: effectiveBase } : undefined,
  browser: sharedDebugPort ? { child: null, debugPort: sharedDebugPort, exe: null, profile: null } : undefined,
}, async (ctx) => {
  const { send, evaluate } = ctx;
  await send('Runtime.enable');
  await send('Page.enable');

  async function audit(label, width, height, scale) {
    await send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: scale, mobile: true,
      screenWidth: width, screenHeight: height,
    });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Page.navigate', { url: `${ctx.base}/?touch=1&touchtest=1&rd=6` });
    const block = await ctx.until(() => evaluate(`document.getElementById('touchtestlog')?.textContent || ''`));
    const lines = String(block).split(/\r?\n/).filter(Boolean);
    for (const line of lines) console.log(`[${label}] ${line}`);
    const failures = lines.filter(line => line.includes(':FAIL'));
    if (!block.includes('TOUCH:DONE') || failures.length) {
      throw new Error(`${label} 触控审计失败: ${failures.join(', ') || '未完成'}`);
    }
  }

  await audit('phone-portrait-gate', 390, 844, 3);
  await audit('phone-landscape', 844, 390, 3);
  await audit('tablet-landscape', 1024, 768, 2);
  console.log('TOUCH:AUDIT:PASS');
});
