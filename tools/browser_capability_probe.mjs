// 浏览器能力探针（F 域）：在系统 Chrome 与 Playwright Chromium 上分别以 headless / headed
// 模式检测 WebGL2、WebGPU、IndexedDB 可用性，输出结构化 JSON 供 browser-report.md 引用。
//
// 用法：
//   node tools/browser_capability_probe.mjs [--out DIR] [--modes headless,headed]
//
// 口径说明：
//   - 页面落在本机 http origin（127.0.0.1 临时服务），避免 about:blank 不透明 origin 把
//     IndexedDB 判成 SecurityError（那是上下文限制，不是浏览器能力缺失）。
//   - WebGPU 先按默认启动参数探测；不可用时再带 --enable-unsafe-webgpu 复测一轮，
//     以区分「接口被启动开关关闭」与「适配器不可用/硬件不支持」。
//   - 不做 CUDA / Vulkan 探测（本轮口径明确不试）。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserArgs, probeAllBrowsers } from '../test/browser_path.mjs';
import { killTree } from '../test/_browser_harness.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const argOf = (name, def) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
};
const outDir = argOf('--out', path.join(root, 'test', 'artifacts', 'round-2026-12-05', 'F'));
const modes = (argOf('--modes', 'headless,headed')).split(',').filter(Boolean);

function pickPort(preferred) {
  return new Promise((resolve, reject) => {
    const tryPort = (p) => {
      if (p > preferred + 50) return reject(new Error('端口段被占满'));
      const srv = net.createServer();
      srv.once('error', () => tryPort(p + 1));
      srv.listen(p, '127.0.0.1', () => srv.close(() => resolve(p)));
    };
    tryPort(preferred);
  });
}

const CAPABILITY_EXPR = `(async () => {
  const out = { webgl2: null, webgpu: null, indexeddb: null };
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) {
      out.webgl2 = { available: false, reason: "getContext('webgl2') 返回 null" };
    } else {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      out.webgl2 = {
        available: true,
        version: gl.getParameter(gl.VERSION),
        shadingLanguage: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
        vendor: gl.getParameter(gl.VENDOR),
        renderer: dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '(debug 扩展不可用)',
        maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
        maxVertexAttribs: gl.getParameter(gl.MAX_VERTEX_ATTRIBS),
        maxDrawBuffers: gl.getParameter(gl.MAX_DRAW_BUFFERS),
      };
    }
  } catch (e) { out.webgl2 = { available: false, reason: String(e && e.stack || e) }; }

  try {
    if (!navigator.gpu) {
      out.webgpu = { available: false, reason: 'navigator.gpu 不存在（浏览器未暴露 WebGPU 接口）' };
    } else {
      const adapter = await Promise.race([
        navigator.gpu.requestAdapter(),
        new Promise((r) => setTimeout(() => r('__timeout__'), 3000)),
      ]);
      if (adapter === '__timeout__') {
        out.webgpu = { available: false, reason: 'requestAdapter() 3s 未返回（超时）' };
      } else if (!adapter) {
        out.webgpu = { available: false, reason: 'requestAdapter() 返回 null（无可用 GPU 适配器）' };
      } else {
        const info = adapter.info || null;
        out.webgpu = {
          available: true,
          info,
          features: [...(adapter.features || [])].slice(0, 30),
          limits: adapter.limits ? { maxTextureDimension2D: adapter.limits.maxTextureDimension2D } : null,
        };
      }
    }
  } catch (e) { out.webgpu = { available: false, reason: String(e && e.stack || e) }; }

  try {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('mcc-capability-probe', 1);
      req.onupgradeneeded = () => { req.result.createObjectStore('probe'); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('open 失败'));
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('probe', 'readwrite');
      tx.objectStore('probe').put({ t: Date.now(), probe: 'write-read-roundtrip' }, 'cap-probe');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error('write 失败'));
    });
    const got = await new Promise((resolve, reject) => {
      const r = db.transaction('probe').objectStore('probe').get('cap-probe');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error || new Error('read 失败'));
    });
    db.close();
    out.indexeddb = { available: !!(got && got.probe === 'write-read-roundtrip'), record: got || null };
  } catch (e) { out.indexeddb = { available: false, reason: String(e && e.stack || e) }; }
  return out;
})()`;

const WEBGPU_ONLY_EXPR = `(async () => {
  try {
    if (!navigator.gpu) return { available: false, reason: 'navigator.gpu 仍不存在（带 --enable-unsafe-webgpu 后接口未暴露）' };
    const adapter = await Promise.race([
      navigator.gpu.requestAdapter(),
      new Promise((r) => setTimeout(() => r('__timeout__'), 3000)),
    ]);
    if (adapter === '__timeout__') return { available: false, reason: 'requestAdapter() 3s 未返回（超时）' };
    if (!adapter) return { available: false, reason: 'requestAdapter() 返回 null（无可用 GPU 适配器）' };
    return { available: true, info: adapter.info || null, features: [...(adapter.features || [])].slice(0, 30) };
  } catch (e) { return { available: false, reason: String(e && e.stack || e) }; }
})()`;

function startOriginServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><meta charset="utf-8"><title>capability probe</title>');
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

async function evaluateOnChrome(browser, mode, originUrl, extraFlags, expression) {
  const debugPort = await pickPort(9450);
  const profile = path.join(os.tmpdir(), `mc-cap-${process.pid}-${Date.now()}-${mode}-${Math.random().toString(36).slice(2, 6)}`);
  fs.rmSync(profile, { recursive: true, force: true });
  const args = [
    ...browserArgs(browser),
    '--no-proxy-server', `--user-data-dir=${profile}`, '--no-first-run',
    '--enable-unsafe-swiftshader', `--remote-debugging-port=${debugPort}`,
    ...extraFlags,
  ];
  if (mode === 'headless') args.push('--headless=new');
  else args.push('--window-size=1024,768');
  args.push(originUrl);

  const child = spawn(browser, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let spawnErr = null;
  child.on('error', (e) => { spawnErr = e; });
  try {
    const target = await new Promise((resolve, reject) => {
      const t = Date.now();
      const poll = setInterval(async () => {
        if (spawnErr) { clearInterval(poll); reject(spawnErr); return; }
        try {
          const list = await (await fetch(`http://localhost:${debugPort}/json`)).json();
          const page = list.find((x) => x.type === 'page');
          if (page) { clearInterval(poll); resolve(page); return; }
        } catch { /* 未就绪 */ }
        if (Date.now() - t > 15000) { clearInterval(poll); reject(new Error('页面 target 15s 内未出现')); }
      }, 150);
    });
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('CDP WebSocket 连接失败')); });
    let id = 0;
    const pending = new Map();
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.method === 'Page.loadEventFired') loadedResolve?.();
      if (m.id) { pending.get(m.id)?.resolve(m.result); pending.delete(m.id); }
    };
    const send = (method, params = {}) => new Promise((resolve) => {
      const n = ++id; pending.set(n, { resolve });
      ws.send(JSON.stringify({ id: n, method, params }));
    });
    let loadedResolve = null;
    const loaded = new Promise((r) => { loadedResolve = r; });
    await send('Runtime.enable');
    await send('Page.enable');
    // headless 下 target 条目先出现、默认帧仍是 about:blank，旧帧不随启动导航切换；
    // 显式 navigate 到目标 origin，并等 load 事件，避免在空 origin 上误判 IDB/WebGPU。
    await send('Page.navigate', { url: originUrl });
    await Promise.race([
      loaded,
      new Promise((_r, rej) => setTimeout(() => rej(new Error('页面 10s 内未加载到目标 origin')), 10000)),
    ]);
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 500));
    return r.result?.value ?? null;
  } finally {
    killTree(child);
    await new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      const t = setTimeout(resolve, 3000);
      child.once('exit', () => { clearTimeout(t); resolve(); });
    });
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* 句柄未释放，忽略 */ }
  }
}

async function probeOne(browser, label, mode, originUrl) {
  const t0 = Date.now();
  const rec = { label, browser, mode, startedAt: new Date().toISOString(), ok: false, capabilities: null, error: null, durationMs: 0 };
  try {
    rec.capabilities = await evaluateOnChrome(browser, mode, originUrl, [], CAPABILITY_EXPR);
    // 默认参数下 WebGPU 不可用：带 --enable-unsafe-webgpu 复测一轮，区分开关关闭与硬件不支持。
    if (!rec.capabilities?.webgpu?.available) {
      rec.capabilities.webgpuWithFlag = await evaluateOnChrome(browser, mode, originUrl, ['--enable-unsafe-webgpu'], WEBGPU_ONLY_EXPR);
    }
    rec.ok = true;
  } catch (e) {
    rec.error = String(e && e.message || e);
  } finally {
    rec.durationMs = Date.now() - t0;
  }
  return rec;
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  // 任务 1 证据：全候选探测分类日志。
  const records = await probeAllBrowsers({
    logPath: path.join(outDir, 'browser-probe.log'),
    jsonPath: path.join(outDir, 'browser-probe.json'),
  });

  const cands = records.filter((r) => r.exists).map((r) => r.exe);
  const systemChrome = cands.find((p) => /Google[\\/]Chrome/i.test(p));
  const pwChromium = cands.find((p) => /ms-playwright[\\/]chromium-\d/i.test(p));

  const targets = [];
  if (systemChrome) targets.push({ label: 'system-chrome', browser: systemChrome });
  if (pwChromium) targets.push({ label: 'playwright-chromium', browser: pwChromium });

  const originServer = await startOriginServer();
  const originUrl = `http://127.0.0.1:${originServer.address().port}/`;
  const results = { generatedAt: new Date().toISOString(), node: process.version, origin: originUrl, results: [] };
  try {
    for (const t of targets) {
      for (const mode of modes) {
        process.stdout.write(`[cap] ${t.label} / ${mode} ... `);
        const rec = await probeOne(t.browser, t.label, mode, originUrl);
        results.results.push(rec);
        console.log(rec.ok ? 'ok' : 'fail: ' + rec.error);
      }
    }
  } finally {
    originServer.close();
  }
  fs.writeFileSync(path.join(outDir, 'capability-results.json'), JSON.stringify(results, null, 2));
  console.log(`[cap] 写入 ${path.join(outDir, 'capability-results.json')}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
