// 存档写入性能探针（一次性测量脚本）
//   node tools/save_write_perf_probe.mjs [--json <outfile>]
//
// 目的：在**真实浏览器**里量一次自动存档的耗时构成 ——
//   buildSave() 序列化耗时 / 内容指纹耗时 / IndexedDB put 耗时（同步克隆 + 事务完成）/
//   备份轮转耗时 / 写出记录条数 / 落盘字节数 / 自动存档期间的帧尖峰。
//
// 做法：复用 test/_browser_harness.mjs 的 withBrowser（vite dev server + headless Chrome + CDP），
//   打开真实应用页面（index.html），在页面里动态 import('/src/save.ts') 等模块 ——
//   Vite dev 下 '/src/save.ts' 与 main.ts 图里的 './save' 解析到同一 URL → 同一模块实例，
//   因此探针拿到的是**应用真实在用**的 chunkEdits / saveGame / 存档统计。
//
// 世界规模：400 个区块 × 32 格编辑（= 12800 条方块编辑），保证不是空世界。
// 输出：每轮一行 + 中位数汇总（JSON 便于对比改动前后）。
import fs from 'node:fs';
import path from 'node:path';
import { withBrowser, claimPort, releasePort, provenance, ROOT } from '../test/_browser_harness.mjs';

const root = ROOT;
const argv = process.argv.slice(2);
const jsonOut = argv.includes('--json') ? argv[argv.indexOf('--json') + 1] : null;
const RUNS = 7;                 // 测量轮数（取中位数）
const N_CHUNKS = 400;           // 填充的区块数
const PER_CHUNK = 32;           // 每区块编辑格数

const claim = await claimPort(8790, root);   // 独占登记端口（避开并发审计）
const port = claim.port;
const debug = 9490;

/* —— 页面内探针脚本（字符串）：在应用页面上下文里跑 —— */
const PAGE_PROBE = `(async () => {
  const out = { runs: [] };
  try {
    const s = await import('/src/save.ts');
    const w = await import('/src/world.ts');
    const sd = await import('/src/savedata.ts');
    const seg = await import('/src/save_segments.ts');
    const tx = await import('/src/save_transaction.ts');
    out.buildSaveExported = typeof s.buildSave === 'function';
    // 同一会话里的「旧版单条大记录」对照写入（写到 scratch 键，不影响主档）：
    // 让改动前/改动后的写盘耗时在**同一台机器、同一时刻**可比。
    const db = await new Promise((resolve, reject) => {
      const r = indexedDB.open('mc-saves', 2);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(new Error('open db fail'));
    });

    // —— 填充「有实质编辑量」的世界：N 个区块 × 每块 PER 格 ——
    for (let i = 0; i < ${N_CHUNKS}; i++) {
      const cx = i % 40, cz = Math.floor(i / 40);
      const m = new Map();
      for (let j = 0; j < ${PER_CHUNK}; j++) {
        m.set((i * 7919 + j * 131) % (16 * 16 * 128), ((i + j) % 200) + 1);
      }
      w.chunkEdits.set(w.ckey(cx, cz), m);
    }
    out.editChunks = w.chunkEdits.size;
    out.editCells = (() => { let n = 0; for (const m of w.chunkEdits.values()) n += m.size; return n; })();

    s.markGameStarted();
    // 等 IndexedDB 就绪（saveGame 返回 unavailable 即未就绪）；首次存档 = 全量写（迁移成本）
    let firstSaveMs = 0, firstSaveRecords = 0;
    for (let i = 0; i < 200; i++) {
      const w0 = performance.now();
      const r = await s.saveGame();
      if (r !== 'unavailable') {
        firstSaveMs = performance.now() - w0;
        firstSaveRecords = (globalThis.__mcSaveStats || {}).recordsLast || 0;
        break;
      }
      await new Promise(r2 => setTimeout(r2, 50));
    }
    out.firstSaveMs = firstSaveMs;
    out.firstSaveRecords = firstSaveRecords;
    await new Promise(r2 => setTimeout(r2, 300)); // 让备份轮转的异步写落地

    // —— 帧间隔记录（量自动存档造成的主线程尖峰）——
    const frames = [];
    let running = true;
    const loop = (ts) => { frames.push(ts); if (running) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);

    // —— 对照组：不存档，只量帧间隔（软件渲染下帧本身就不快）——
    const control = [];
    for (let c = 0; c < ${RUNS}; c++) {
      const c0 = frames.length;
      await new Promise(r2 => requestAnimationFrame(() => requestAnimationFrame(r2)));
      const c1 = frames.length;
      let d = 0;
      for (let i = Math.max(1, c0); i < c1; i++) { const dd = frames[i] - frames[i - 1]; if (dd > d) d = dd; }
      control.push(d);
      await new Promise(r2 => setTimeout(r2, 60));
    }
    out.controlSpikes = control;

    for (let r = 0; r < ${RUNS}; r++) {
      // 每轮只改少量方块（模拟真实游玩：一格改动）
      for (let k = 0; k < 3; k++) {
        const cx = 500 + r * 7 + k, cz = 500 + r * 5 + k;
        const key = w.ckey(cx, cz);
        const m = w.chunkEdits.get(key) || new Map();
        m.set((r * 13 + k) % 1000, 3);
        w.chunkEdits.set(key, m);
      }
      sd.markSaveDirty();
      const f0 = frames.length;
      const t0 = performance.now();
      const res = await s.saveGame();
      const t1 = performance.now();
      await new Promise(r2 => requestAnimationFrame(() => requestAnimationFrame(r2)));
      const f1 = frames.length;
      let spike = 0;
      for (let i = Math.max(1, f0 - 1); i < f1; i++) {
        const d = frames[i] - frames[i - 1];
        if (d > spike) spike = d;
      }
      const st = globalThis.__mcSaveStats || {};
      // —— 同会话对照：旧版「整份 SaveData 一条记录」的写盘耗时 ——
      const full = s.buildSave();
      const l0 = performance.now();
      const lPut = tx.writeIndexedRecord(db, 'slots', '__probe_legacy__', full);
      const lSync = performance.now() - l0;
      const lOk = await lPut;
      const l1 = performance.now();
      out.runs.push({
        r, res, wallMs: t1 - t0, frameSpikeMs: spike,
        legacyWallMs: l1 - l0, legacyPutSyncMs: lSync, legacyOk: lOk, legacyBytes: JSON.stringify(full).length,
        buildMs: st.buildMsLast, fpMs: st.fpMsLast,
        putSyncMs: st.putSyncMsLast, putMs: st.putMsLast,
        backupMs: st.backupMsLast, mainThreadMs: st.mainThreadMsLast,
        records: st.recordsLast, segWritten: st.segmentsWrittenLast,
        segSkipped: st.segmentsSkippedLast, written: st.writtenSegments,
        writtenChunks: st.writtenChunks,
        backupRecords: st.backupRecordsLast, format: st.format,
        backupWritten: st.backupWrittenSegments, backupWrittenChunks: st.backupWrittenChunks,
      });
      await new Promise(r2 => setTimeout(r2, 200)); // 等备份写完
    }
    running = false;

    // —— 体积核算（不在计时区内）——
    const data = s.buildSave();
    out.legacyBytes = JSON.stringify(data).length;
    const parts = seg.splitSave(data);
    out.segBytes = {};
    for (const k of Object.keys(parts)) out.segBytes[k] = JSON.stringify(parts[k]).length;
    out.chunkBytes = {};
    if (data.edits) for (const k of Object.keys(data.edits)) out.chunkBytes[k] = JSON.stringify(data.edits[k]).length;

    // —— 读回校验：分段格式读出的存档必须与写前一致 ——
    const ld0 = performance.now();
    const back = await s.loadGame();
    out.loadMs = performance.now() - ld0;
    out.loadOk = !!back;
    // —— 同会话对照：旧版「整份 SaveData 一条记录」的读回耗时 ——
    const rd0 = performance.now();
    const legacyRec = await new Promise((resolve) => {
      const rq = db.transaction('slots', 'readonly').objectStore('slots').get('__probe_legacy__');
      rq.onsuccess = () => resolve(rq.result);
      rq.onerror = () => resolve(undefined);
    });
    out.legacyReadMs = performance.now() - rd0;
    out.legacyReadOk = !!legacyRec;
    if (back) {
      out.loadKeys = Object.keys(back).length;
      out.loadEditsChunks = back.edits ? Object.keys(back.edits).length : 0;
      out.loadVer = back.ver;
      out.loadSeed = back.seed;
    }
  } catch (e) {
    out.error = String((e && e.stack) || e);
  }
  return out;
})()`;

function median(arr) {
  if (!arr.length) return 0;
  const a = [...arr].sort((x, y) => x - y);
  const mid = a.length >> 1;
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}
const fmt = (n, d = 2) => (typeof n === 'number' ? n.toFixed(d) : String(n));

const report = { runs: [], median: {}, legacyBytes: 0, segBytes: {} };

await withBrowser({
  root,
  port,
  debug,
  profile: path.join(root, 'node_modules', '.tmp', 'save-perf-probe-' + Date.now()),
  profilePrefix: 'save-perf-probe-',
  extraChromeArgs: ['--window-size=1280,720'],
  untilTimeout: 150000,   // vite 冷启动可能要预打包依赖（three.js）
  untilInterval: 250,
}, async (ctx) => {
  const { send, evaluate } = ctx;
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: `${ctx.base}/index.html?fresh=1&pool=0` });
  // 等应用模块就绪（save_stats 注册的全局出现即 save.ts 已加载）
  await ctx.until(async () => {
    try { return await evaluate('!!globalThis.__mcSaveStats'); } catch { return false; }
  }, 60000, 200);
  const probe = await evaluate(PAGE_PROBE);
  if (!probe || probe.error) {
    console.error('PROBE FAILED:', probe && probe.error);
    process.exitCode = 1;
    return;
  }
  report.runs = probe.runs;
  report.legacyBytes = probe.legacyBytes;
  report.segBytes = probe.segBytes;
  report.load = { ok: probe.loadOk, keys: probe.loadKeys, editsChunks: probe.loadEditsChunks, ver: probe.loadVer, seed: probe.loadSeed };
  report.editChunks = probe.editChunks;
  report.editCells = probe.editCells;
  report.controlSpikes = probe.controlSpikes || [];
  report.controlSpikeMedian = median(report.controlSpikes);

  const m = (k) => median(probe.runs.map((r) => r[k]));
  report.median = {
    wallMs: m('wallMs'), buildMs: m('buildMs'), fpMs: m('fpMs'),
    putSyncMs: m('putSyncMs'), putMs: m('putMs'), backupMs: m('backupMs'),
    mainThreadMs: m('mainThreadMs'), frameSpikeMs: m('frameSpikeMs'),
    records: m('records'), segWritten: m('segWritten'), segSkipped: m('segSkipped'),
    backupRecords: m('backupRecords'),
    legacyWallMs: m('legacyWallMs'), legacyPutSyncMs: m('legacyPutSyncMs'),
  };
  report.format = probe.runs[0] && probe.runs[0].format;

  console.log('== 每轮明细 ==');
  for (const r of probe.runs) {
    console.log(
      `run${r.r} res=${r.res} wall=${fmt(r.wallMs)}ms build=${fmt(r.buildMs)} fp=${fmt(r.fpMs)} ` +
      `putSync=${fmt(r.putSyncMs)} put=${fmt(r.putMs)} backup=${fmt(r.backupMs)} main=${fmt(r.mainThreadMs)} ` +
      `frameSpike=${fmt(r.frameSpikeMs)}ms records=${r.records} segW=${r.segWritten} segS=${r.segSkipped} ` +
      `backupRecords=${r.backupRecords} written=[${(r.written || []).join(',')}]`);
  }
  console.log('== 中位数 ==');
  for (const [k, v] of Object.entries(report.median)) console.log(`${k}: ${fmt(v)}`);
  console.log(`format: ${report.format}`);
  console.log(`legacyBytes(full record JSON): ${report.legacyBytes}`);
  console.log(`segBytes: ${JSON.stringify(report.segBytes)}`);
  console.log(`loadCheck: ${JSON.stringify(report.load)}`);
  console.log(`loadMs(分段读档耗时): ${fmt(probe.loadMs)}ms  同会话旧版单条记录读回: ${fmt(probe.legacyReadMs)}ms (ok=${probe.legacyReadOk})`);
  console.log(`firstSaveMs(首次全量写): ${fmt(probe.firstSaveMs)}ms records=${probe.firstSaveRecords}`);
  console.log(`controlSpike(无存档基线): ${fmt(report.controlSpikeMedian)}ms  raw=${JSON.stringify(report.controlSpikes)}`);
  // 字节核算：本次实际写出的记录字节（主档 + 备份）
  report.chunkBytes = probe.chunkBytes || {};
  const bytesOf = (ids, chunkIds) => {
    let n = 0;
    for (const id of (ids || [])) n += report.segBytes[id] || (id === 'legacy' ? report.legacyBytes : 0);
    for (const k of (chunkIds || [])) n += report.chunkBytes[k] || 0;
    return n;
  };
  report.bytes = probe.runs.map((r) => ({
    r,
    mainBytes: r.format === 'legacy' ? report.legacyBytes : bytesOf(r.written, r.writtenChunks),
    backupBytes: r.format === 'legacy' ? report.legacyBytes : bytesOf(r.backupWritten, r.backupWrittenChunks),
  }));
  const medMain = median(report.bytes.map((b) => b.mainBytes));
  const medBackup = median(report.bytes.map((b) => b.backupBytes));
  report.medianBytes = { mainBytes: medMain, backupBytes: medBackup, totalBytes: medMain + medBackup };
  console.log(`bytes(median): main=${medMain} backup=${medBackup} total=${medMain + medBackup}`);
  console.log(`同会话旧版对照: 单条大记录写盘 wall=${fmt(report.median.legacyWallMs)}ms putSync=${fmt(report.median.legacyPutSyncMs)}ms bytes=${report.legacyBytes}`);
  const prov = await provenance(root);
  report.provenance = prov;
});

releasePort(claim);
if (jsonOut) {
  fs.mkdirSync(path.dirname(path.resolve(jsonOut)), { recursive: true });
  fs.writeFileSync(path.resolve(jsonOut), JSON.stringify(report, null, 2));
  console.log('wrote ' + path.resolve(jsonOut));
}
