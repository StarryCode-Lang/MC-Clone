// 把多轮 perf_probe 产物聚合成一张可复算的表（文档与结论只引用这里的数字）。
//
// 用法：
//   node tools/perf_report.mjs --glob "test/artifacts/perf/2kcf-r*.json" \
//                              --out test/artifacts/perf/2k-final-summary.json
//
// 每个场景输出：轮数、fps 中位/最小、1% low（= 1000/p99）、p50/p95/p99/max 中位、
// over16 帧数与占比、coreMissing 合计。场景按文件名末尾标签分组（-114 / -105 / -turn）。
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const arg = (name, fallback = null) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};

const pattern = arg('--glob', 'test/artifacts/perf/2kcf-r*.json');
const outFile = arg('--out', 'test/artifacts/perf/summary.json');

// 极简 glob：只支持前缀目录 + 文件名前缀/后缀通配（够这个仓库用，不引依赖）
const dir = path.dirname(pattern);
const base = path.basename(pattern);
const re = new RegExp('^' + base.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
const files = fs.readdirSync(dir).filter(f => re.test(f)).sort();

const median = xs => {
  const s = xs.slice().sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : +((s[m - 1] + s[m]) / 2).toFixed(2);
};
const labelOf = f => {
  const m = f.match(/-(114|105|turn)\.json$/);
  return m ? m[1] : 'other';
};

const groups = new Map();
for (const f of files) {
  const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  if (j.error) continue;
  const key = labelOf(f);
  if (!groups.has(key)) groups.set(key, { fly: [], idle: [] });
  const g = groups.get(key);
  if (j.scenarios.fly) g.fly.push(j.scenarios.fly);
  if (j.scenarios.idle) g.idle.push(j.scenarios.idle);
}

const summarize = list => {
  if (!list.length) return null;
  const frames = list.reduce((a, s) => a + (s.frames || 0), 0);
  const over16 = list.reduce((a, s) => a + (s.over16 || 0), 0);
  return {
    runs: list.length,
    fpsMedian: median(list.map(s => s.fps)),
    fpsMin: Math.min(...list.map(s => s.fps)),
    onePercentLow: median(list.map(s => +(1000 / s.p99Ms).toFixed(2))),
    p50: median(list.map(s => s.p50Ms)),
    p95: median(list.map(s => s.p95Ms)),
    p99: median(list.map(s => s.p99Ms)),
    max: Math.max(...list.map(s => s.maxMs)),
    over16Total: over16,
    framesTotal: frames,
    over16Pct: +(over16 * 100 / Math.max(1, frames)).toFixed(2),
    coreMissingMax: Math.max(...list.map(s => s.coreMissing || 0)),
    trianglesMedian: median(list.map(s => s.triangles || 0)),
    drawCallsMedian: median(list.map(s => s.drawCalls || 0)),
  };
};

const summary = { generatedAt: new Date().toISOString(), files, scenarios: {} };
for (const [k, g] of groups) summary.scenarios[k] = { fly: summarize(g.fly), idle: summarize(g.idle) };

fs.writeFileSync(outFile, JSON.stringify(summary, null, 2));
const pad = (v, n = 6) => String(v).padEnd(n);
for (const [k, v] of Object.entries(summary.scenarios)) {
  for (const [kind, s] of Object.entries(v)) {
    if (!s) continue;
    console.log(`${pad(k)} ${pad(kind)} n=${s.runs} fps=${s.fpsMedian} (min ${s.fpsMin}) 1%low=${s.onePercentLow}` +
      ` p50/p95/p99=${s.p50}/${s.p95}/${s.p99} max=${s.max} over16=${s.over16Total}/${s.framesTotal} (${s.over16Pct}%) core=${s.coreMissingMax}`);
  }
}
console.log(`\n→ ${outFile}`);
