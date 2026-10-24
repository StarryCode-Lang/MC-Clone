// 手机/平板触控审计：用 Chrome 设备模拟运行真实 Pointer Events 合同。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveSpawnableBrowser } from './browser_path.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const port = 8770;
const debugPort = 9450;
const base = `http://localhost:${port}`;
const profile = path.join(os.tmpdir(), `mcc-touch-audit-${process.pid}-${Date.now()}`);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function until(fn, timeout = 45000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { const value = await fn(); if (value) return value; } catch { /* retry */ }
    await pause(200);
  }
  throw new Error('触控审计等待超时');
}

const chrome = await resolveSpawnableBrowser();
const server = spawn(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(port), '--strictPort'], {
  cwd: root, stdio: 'ignore', windowsHide: true,
});
let browser;
let socket;

try {
  await until(async () => (await fetch(base)).ok);
  browser = spawn(chrome, ['--headless=new',
    '--no-proxy-server', '--no-first-run', '--enable-unsafe-swiftshader',
    `--user-data-dir=${profile}`, `--remote-debugging-port=${debugPort}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
  const page = await until(async () => {
    const pages = await (await fetch(`http://localhost:${debugPort}/json`)).json();
    // 优先取空白页：Edge 会先给出扩展页，取错页面会让 CDP 一直等不到导航
    return pages.find(item => item.type === 'page' && item.url === 'about:blank') || pages.find(item => item.type === 'page');
  });
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  const pending = new Map();
  socket.onmessage = event => {
    const msg = JSON.parse(event.data);
    if (!msg.id) return;
    const waiter = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? waiter?.reject(new Error(JSON.stringify(msg.error))) : waiter?.resolve(msg.result);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const callId = ++id;
    pending.set(callId, { resolve, reject });
    socket.send(JSON.stringify({ id: callId, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');

  async function audit(label, width, height, scale) {
    await send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: scale, mobile: true,
      screenWidth: width, screenHeight: height,
    });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Page.navigate', { url: `${base}/?touch=1&touchtest=1&rd=6` });
    const block = await until(() => evaluate(`document.getElementById('touchtestlog')?.textContent || ''`));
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
} finally {
  try { socket?.close(); } catch { /* ignore */ }
  try { browser?.kill(); } catch { /* ignore */ }
  try { server.kill(); } catch { /* ignore */ }
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}
