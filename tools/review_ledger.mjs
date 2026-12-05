#!/usr/bin/env node
// 全文件逐行审阅账本：初始化目标清单、合并各域分片、核算覆盖缺口。
//
// 用法：
//   node tools/review_ledger.mjs --init                # 生成 ledger/targets.json（受控文件全集 + 行数）
//   node tools/review_ledger.mjs --merge               # 合并 docs/round-2026-12-05/ledger/*.jsonl
//   node tools/review_ledger.mjs --merge --check       # 额外按 domains.json 检查归属域是否有未认领文件
//
// 产物：
//   docs/round-2026-12-05/ledger/targets.json   受控文件全集
//   docs/round-2026-12-05/ledger/merged.json    合并后的每文件覆盖并集
//   docs/round-2026-12-05/ledger/coverage.md    人读的覆盖报告（含缺口行段）
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = process.cwd();
const ROUND = path.join(ROOT, 'docs', 'round-2026-12-05');
const LEDGER = path.join(ROUND, 'ledger');

function sh(cmd) {
  return execSync(cmd, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

function lineCount(p) {
  const abs = path.join(ROOT, p);
  try {
    const buf = fs.readFileSync(abs);
    if (buf.length === 0) return 0;
    const s = buf.toString('utf8');
    if (s.indexOf('\u0000') >= 0) return 0; // 二进制（png/wasm）
    let n = 0;
    for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 10) n++;
    if (s.length && s[s.length - 1] !== '\n') n++;
    return n;
  } catch { return -1; }
}

function gitFiles() {
  const out = sh('git ls-files --cached --others --exclude-standard');
  return out.split('\n').map((s) => s.trim()).filter(Boolean);
}

function normalize(ranges, total) {
  const out = [];
  for (const r of ranges || []) {
    const a = Math.max(1, Math.min(Number(r[0]), total || Number(r[1])));
    const b = Math.min(Number(r[1]), total || Number(r[1]));
    if (a <= b) out.push([a, b]);
  }
  out.sort((x, y) => x[0] - y[0]);
  const merged = [];
  for (const r of out) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1] + 1) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  return merged;
}

function gaps(ranges, total) {
  if (!total || total <= 0) return [];
  const out = [];
  let cur = 1;
  for (const [a, b] of ranges) {
    if (a > cur) out.push([cur, a - 1]);
    cur = Math.max(cur, b + 1);
  }
  if (cur <= total) out.push([cur, total]);
  return out;
}

const mode = process.argv.includes('--init') ? 'init' : 'merge';
fs.mkdirSync(LEDGER, { recursive: true });

if (mode === 'init') {
  const files = gitFiles();
  const rows = files.map((p) => {
    const n = lineCount(p);
    return { path: p, lines: n, binary: n === 0 && /\.(png|wasm|webm|jpg|lock)$/i.test(p) };
  });
  const text = rows.filter((r) => r.lines > 0);
  const commit = sh('git rev-parse --short HEAD').trim();
  const summary = {
    commit,
    totalFiles: rows.length,
    textFiles: text.length,
    textLines: text.reduce((s, r) => s + r.lines, 0),
    sourceFiles: text.filter((r) => /\.(ts|tsx|js|mjs|cjs|rs)$/.test(r.path)).length,
    sourceLines: text.filter((r) => /\.(ts|tsx|js|mjs|cjs|rs)$/.test(r.path)).reduce((s, r) => s + r.lines, 0),
    binaryFiles: rows.filter((r) => r.binary).length,
  };
  fs.writeFileSync(path.join(LEDGER, 'targets.json'), JSON.stringify({ summary, files: rows }, null, 1));
  console.log(JSON.stringify(summary, null, 2));
  process.exit(0);
}

// ---- merge ----
const targetsPath = path.join(LEDGER, 'targets.json');
const targets = fs.existsSync(targetsPath) ? JSON.parse(fs.readFileSync(targetsPath, 'utf8')) : { files: gitFiles().map((p) => ({ path: p, lines: lineCount(p) })) };
const lineOf = new Map(targets.files.map((f) => [f.path, f.lines]));

const shards = fs.existsSync(LEDGER) ? fs.readdirSync(LEDGER).filter((f) => f.endsWith('.jsonl')) : [];
const byPath = new Map();
let records = 0;
const bad = [];
for (const f of shards) {
  const lines = fs.readFileSync(path.join(LEDGER, f), 'utf8').split('\n');
  for (const ln of lines) {
    if (!ln.trim()) continue;
    let rec;
    try { rec = JSON.parse(ln); } catch { bad.push(`${f}: 非法 JSON`); continue; }
    if (!rec.path) { bad.push(`${f}: 缺 path`); continue; }
    records++;
    const cur = byPath.get(rec.path) || { path: rec.path, agents: new Set(), ranges: [], findings: new Set(), modes: new Set(), notes: [] };
    cur.agents.add(rec.agent || '?');
    cur.ranges.push(...(rec.ranges || []));
    (rec.findings || []).forEach((x) => cur.findings.add(x));
    if (rec.mode) cur.modes.add(rec.mode);
    if (rec.note) cur.notes.push(rec.note);
    byPath.set(rec.path, cur);
  }
}

const merged = [];
for (const [p, v] of byPath) {
  const total = lineOf.has(p) ? lineOf.get(p) : lineCount(p);
  const r = normalize(v.ranges, total);
  const covered = r.reduce((s, [a, b]) => s + (b - a + 1), 0);
  merged.push({
    path: p, totalLines: total, agents: [...v.agents], modes: [...v.modes],
    ranges: r, covered: Math.min(covered, Math.max(total, 0)),
    pct: total > 0 ? Math.round((Math.min(covered, total) / total) * 1000) / 10 : (total === 0 ? 100 : 0),
    gaps: gaps(r, total), findings: [...v.findings], notes: v.notes,
  });
}
merged.sort((a, b) => a.pct - b.pct || a.path.localeCompare(b.path));

const unclaimed = targets.files.filter((f) => f.lines > 0 && !byPath.has(f.path)).map((f) => f.path);
// 分母必须是「全部受控文本行」，而不是「有账本记录的文件行数」——否则没被任何域读过的文件
// 根本不进分母，覆盖率会虚高。未认领文件的行数按 0 覆盖计入。
const totalTextLines = targets.files.reduce((s, f) => s + Math.max(f.lines, 0), 0);
const unclaimedLines = targets.files.filter((f) => f.lines > 0 && !byPath.has(f.path)).reduce((s, f) => s + f.lines, 0);
const covered = merged.reduce((s, m) => s + m.covered, 0);
const totals = totalTextLines;

const md = [];
md.push('# 全文件逐行覆盖报告');
md.push('');
md.push(`- 生成时间：${new Date().toISOString()}`);
md.push(`- 目标快照：${lineOf.size} 个受控文件`);
md.push(`- 账本记录：${records} 条，来自 ${shards.length} 个分片`);
md.push(`- 已覆盖行：${covered} / ${totals}（${totals ? ((covered / totals) * 100).toFixed(1) : '0'}%）`);
md.push(`- 未认领文件（无人写账本）：${unclaimed.length} 个，合计 ${unclaimedLines} 行（按 0 覆盖计入分母）`);
md.push(`- 已认领但仍有缺口的文件：${merged.filter((m) => m.gaps.length).length} 个`);
md.push('');
if (bad.length) { md.push('## 账本格式错误'); bad.forEach((b) => md.push(`- ${b}`)); md.push(''); }
md.push('## 覆盖最低的 40 个文件');
md.push('');
md.push('| 文件 | 行数 | 覆盖 | 域 | 缺口行段 |');
md.push('| --- | ---: | ---: | --- | --- |');
for (const m of merged.slice(0, 40)) {
  const g = m.gaps.length ? m.gaps.slice(0, 6).map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ') + (m.gaps.length > 6 ? ` …共${m.gaps.length}段` : '') : '—';
  md.push(`| ${m.path} | ${m.totalLines} | ${m.pct}% | ${m.agents.join('/')} | ${g} |`);
}
md.push('');
md.push('## 未被认领的文件（按行数排序，取前 60）');
md.push('');
const un = unclaimed.map((p) => ({ p, n: lineOf.get(p) || 0 })).sort((a, b) => b.n - a.n).slice(0, 60);
for (const u of un) md.push(`- ${u.p}（${u.n} 行）`);

fs.writeFileSync(path.join(LEDGER, 'merged.json'), JSON.stringify({ generatedAt: new Date().toISOString(), totals, covered, unclaimed, files: merged }, null, 1));
fs.writeFileSync(path.join(LEDGER, 'coverage.md'), md.join('\n') + '\n', 'utf8');
console.log(`[ledger] files=${merged.length} covered=${covered}/${totals} unclaimed=${unclaimed.length}`);
console.log(`[ledger] wrote ledger/merged.json, ledger/coverage.md`);