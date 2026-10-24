// 堆快照对比：按构造器聚合节点数与 self_size，输出 A→B 的增长 Top。
// 用法：node tools/heap_snapshot_diff.mjs <a.heapsnapshot> <b.heapsnapshot> [topN]
import fs from 'node:fs';

const [fileA, fileB] = process.argv.slice(2);
const topN = Number(process.argv[4] ?? 30);
if (!fileA || !fileB) { console.error('usage: node tools/heap_snapshot_diff.mjs <a> <b> [topN]'); process.exit(1); }

function aggregate(file) {
  const snap = JSON.parse(fs.readFileSync(file, 'utf8'));
  const s = snap.snapshot;
  const fields = s.meta.node_fields; // ["type","name","id","self_size","edge_count","trace_node_id","detachedness"]
  const stride = fields.length;
  const iType = fields.indexOf('type'), iName = fields.indexOf('name'), iSelf = fields.indexOf('self_size');
  const types = s.meta.node_types[0]; // 形如 ["hidden","array","string","object","code","closure","regexp","number","native","synthetic","concatenated string","sliced string","symbol","bigint"]
  const nodes = snap.nodes ?? s.nodes, strings = snap.strings ?? s.strings;
  const agg = new Map(); // name → {count, self}
  for (let i = 0; i < nodes.length; i += stride) {
    const typeIdx = nodes[i + iType];
    if (types[typeIdx] === 'synthetic') continue; // 合成根，无实际占用
    const name = strings[nodes[i + iName]] ?? '(anon)';
    const self = nodes[i + iSelf] || 0;
    let e = agg.get(name);
    if (!e) { e = { count: 0, self: 0 }; agg.set(name, e); }
    e.count++; e.self += self;
  }
  return agg;
}

const a = aggregate(fileA), b = aggregate(fileB);
const names = new Set([...a.keys(), ...b.keys()]);
const rows = [];
for (const name of names) {
  const ea = a.get(name) ?? { count: 0, self: 0 }, eb = b.get(name) ?? { count: 0, self: 0 };
  rows.push({ name, countA: ea.count, countB: eb.count, dCount: eb.count - ea.count, selfA: ea.self, selfB: eb.self, dSelf: eb.self - ea.self });
}
const mb = v => (v / 1048576).toFixed(1) + 'MB';
console.log(`A=${fileA} (${[...a.values()].reduce((s, e) => s + e.count, 0)} nodes, self ${mb([...a.values()].reduce((s, e) => s + e.self, 0))})`);
console.log(`B=${fileB} (${[...b.values()].reduce((s, e) => s + e.count, 0)} nodes, self ${mb([...b.values()].reduce((s, e) => s + e.self, 0))})`);
console.log(`\n== self_size 增长 Top${topN} ==`);
for (const r of rows.sort((x, y) => y.dSelf - x.dSelf).slice(0, topN)) {
  if (r.dSelf === 0 && r.dCount === 0) continue;
  console.log(`${mb(r.dSelf).padStart(9)}  ${String(r.dCount).padStart(8)} 个  ${r.name}  (A:${r.countA}/${mb(r.selfA)} → B:${r.countB}/${mb(r.selfB)})`);
}
console.log(`\n== 节点数增长 Top${topN} ==`);
for (const r of rows.sort((x, y) => y.dCount - x.dCount).slice(0, topN)) {
  if (r.dCount === 0) continue;
  console.log(`${String(r.dCount).padStart(8)} 个  ${mb(r.dSelf).padStart(9)}  ${r.name}  (A:${r.countA} → B:${r.countB})`);
}
