// 汇总对比：把 perf_probe / stream_attrib 的多轮 JSON 聚合成中位数对比表。
// 用法：node tools/stream_report.mjs --a test/artifacts/perf/stream_a1.json,... --b test/artifacts/perf/stream_b1.json,...
import fs from 'node:fs/promises';
import path from 'node:path';

const argv = process.argv.slice(2);
const arg = (n, d = null) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const list = n => (arg(n, '') || '').split(',').filter(Boolean);

const median = arr => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = n => Math.round(n * 10) / 10;
const mb = n => r1(n / 1048576);

async function loadProbe(files) {
  const rows = [];
  for (const f of files) {
    const j = JSON.parse(await fs.readFile(path.resolve(f), 'utf8'));
    const fly = j.scenarios?.fly;
    if (!fly) { rows.push({ file: f, error: j.error || 'no fly scenario' }); continue; }
    const s = fly.stream?.stats || {};
    rows.push({
      file: f,
      fps: fly.fps, p95: fly.p95Ms, p99: fly.p99Ms, over33: fly.over33, over50: fly.over50,
      streamingMs: fly.frameProfile?.streaming, renderMs: fly.frameProfile?.render,
      coreMissing: fly.coreMissing,
      cumTransferMB: mb(s.transferBytes || 0),
      cumDispatches: s.dispatches,
      cumBytesByType: s.transferBytesByType,
      cumStaleSlots: s.staleDataSlotsByType,
      cumReplyMB: s.replyBytesByType ? { gen: mb(s.replyBytesByType.gen), light: mb(s.replyBytesByType.light), mesh: mb(s.replyBytesByType.mesh) } : null,
      cumMeshRedundant: s.meshRedundant, cumRelightFallback: s.relightFallback,
      raw: j,
    });
  }
  return rows;
}

async function loadAttrib(files) {
  const rows = [];
  for (const f of files) {
    const j = JSON.parse(await fs.readFile(path.resolve(f), 'utf8'));
    if (!j.delta) { rows.push({ file: f, error: j.error || 'no delta' }); continue; }
    rows.push({ file: f, ...j.delta, fps: j.fly?.fps, over33: j.fly?.over33, over50: j.fly?.over50, p95: j.fly?.p95Ms });
  }
  return rows;
}

const A = list('--a'), B = list('--b');
const AA = list('--aa'), BB = list('--bb');
const out = {};

if (A.length) {
  const a = await loadProbe(A), b = B.length ? await loadProbe(B) : [];
  const med = (rows, f) => median(rows.map(f).filter(v => typeof v === 'number' && !Number.isNaN(v)));
  out.probe = {
    before: a.map(r => ({ file: r.file, fps: r.fps, over33: r.over33, over50: r.over50, streamingMs: r.streamingMs, coreMissing: r.coreMissing, cumTransferMB: r.cumTransferMB, meshRedundant: r.cumMeshRedundant })),
    after: b.map(r => ({ file: r.file, fps: r.fps, over33: r.over33, over50: r.over50, streamingMs: r.streamingMs, coreMissing: r.coreMissing, cumTransferMB: r.cumTransferMB, meshRedundant: r.cumMeshRedundant })),
    median: {
      fps: [med(a, r => r.fps), med(b, r => r.fps)],
      p95: [med(a, r => r.p95), med(b, r => r.p95)],
      p99: [med(a, r => r.p99), med(b, r => r.p99)],
      over33: [med(a, r => r.over33), med(b, r => r.over33)],
      over50: [med(a, r => r.over50), med(b, r => r.over50)],
      streamingMs: [med(a, r => r.streamingMs), med(b, r => r.streamingMs)],
      renderMs: [med(a, r => r.renderMs), med(b, r => r.renderMs)],
      cumTransferMB: [med(a, r => r.cumTransferMB), med(b, r => r.cumTransferMB)],
      cumMeshRedundant: [med(a, r => r.cumMeshRedundant), med(b, r => r.cumMeshRedundant)],
      coreMissing: [med(a, r => r.coreMissing), med(b, r => r.coreMissing)],
    },
  };
}

if (AA.length) {
  const a = await loadAttrib(AA), b = BB.length ? await loadAttrib(BB) : [];
  const med = (rows, f) => median(rows.map(f).filter(v => typeof v === 'number' && !Number.isNaN(v)));
  const keys = ['gen', 'light', 'mesh'];
  out.attrib = {
    before: a.map(r => ({ file: r.file, fps: r.fps, over33: r.over33 })),
    after: b.map(r => ({ file: r.file, fps: r.fps, over33: r.over33 })),
    median: {},
  };
  const m = out.attrib.median;
  for (const k of keys) {
    m['dispatches_' + k] = [med(a, r => r.dispatches[k]), med(b, r => r.dispatches[k])];
    m['transferMB_' + k] = [mb(med(a, r => r.transferBytesByType[k])), mb(med(b, r => r.transferBytesByType[k]))];
    m['replyMB_' + k] = [mb(med(a, r => r.replyBytesByType[k])), mb(med(b, r => r.replyBytesByType[k]))];
    m['staleDataSlots_' + k] = [med(a, r => r.staleDataSlotsByType[k]), med(b, r => r.staleDataSlotsByType[k])];
  }
  m['transferMB_total'] = [mb(med(a, r => r.transferBytesTotal)), mb(med(b, r => r.transferBytesTotal))];
  m['replyMB_total'] = [mb(med(a, r => r.replyBytesTotal)), mb(med(b, r => r.replyBytesTotal))];
  m['meshRedundant'] = [med(a, r => r.misc?.meshRedundant), med(b, r => r.misc?.meshRedundant)];
  m['meshApplied'] = [med(a, r => r.misc?.meshApplied), med(b, r => r.misc?.meshApplied)];
  m['genApplied'] = [med(a, r => r.misc?.genApplied), med(b, r => r.misc?.genApplied)];
  m['relightFallback'] = [med(a, r => r.misc?.relightFallback), med(b, r => r.misc?.relightFallback)];
  m['fps'] = [med(a, r => r.fps), med(b, r => r.fps)];
  m['over33'] = [med(a, r => r.over33), med(b, r => r.over33)];
}

console.log(JSON.stringify(out, null, 2));
