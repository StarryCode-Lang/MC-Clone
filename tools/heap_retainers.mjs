// 堆快照 retainer 分析：统计「谁直接持有目标类型对象」，用于定位泄漏引用链。
// 用法：node tools/heap_retainers.mjs <snap.heapsnapshot> <目标构造器名> [topN]
import fs from 'node:fs';

const [file, targetName, topNArg] = process.argv.slice(2);
const topN = Number(topNArg ?? 12);
if (!file || !targetName) { console.error('usage: node tools/heap_retainers.mjs <snap> <Name> [topN]'); process.exit(1); }

const snap = JSON.parse(fs.readFileSync(file, 'utf8'));
const s = snap.snapshot;
const nodes = snap.nodes;
const edges = snap.edges;
const strings = snap.strings;
const nf = s.meta.node_fields;
const ef = s.meta.edge_fields;
const nodeStride = nf.length, edgeStride = ef.length;
const iType = nf.indexOf('type'), iName = nf.indexOf('name'), iSelf = nf.indexOf('self_size'), iEdges = nf.indexOf('edge_count');
const eType = ef.indexOf('type'), eTo = ef.indexOf('to_node');
const nodeTypes = s.meta.node_types[0];
const edgeTypes = s.meta.edge_types[0];
const nodeCount = nodes.length / nodeStride;

const nameOf = (nodeIdx) => strings[nodes[nodeIdx * nodeStride + iName]] ?? '(anon)';
const typeOf = (nodeIdx) => nodeTypes[nodes[nodeIdx * nodeStride + iType]];
const selfOf = (nodeIdx) => nodes[nodeIdx * nodeStride + iSelf] || 0;

// 目标节点
const targets = new Set();
for (let i = 0; i < nodeCount; i++) if (nameOf(i) === targetName) targets.add(i);
if (!targets.size) { console.log('no nodes named', targetName); process.exit(0); }
let targetSelf = 0;
for (const t of targets) targetSelf += selfOf(t);
console.log(`target ${targetName}: ${targets.size} nodes, self ${(targetSelf / 1048576).toFixed(1)}MB`);

// 反查：to_node → 直接持有者（node 索引 + 边名）
const holders = new Map(); // toNode → Array<{from:number, edge:string}>
let edgePos = 0;
for (let i = 0; i < nodeCount; i++) {
  const cnt = nodes[i * nodeStride + iEdges] || 0;
  for (let k = 0; k < cnt; k++) {
    const base = edgePos + k * edgeStride;
    const to = edges[base + eTo] / nodeStride;
    if (targets.has(to)) {
      const et = edgeTypes[edges[base + eType]];
      const raw = edges[base + eType + 1];
      const edgeName = et === 'element' || et === 'hidden' ? `[${raw}]` : (strings[raw] ?? et);
      let arr = holders.get(to);
      if (!arr) { arr = []; holders.set(to, arr); }
      arr.push({ from: i, edge: edgeName });
    }
  }
  edgePos += cnt * edgeStride;
}

// 第一层持有者聚合
const agg = new Map(); // "name (type)" → count
let total = 0;
for (const arr of holders.values()) {
  for (const h of arr) {
    const key = `${nameOf(h.from)} (${typeOf(h.from)})`;
    agg.set(key, (agg.get(key) ?? 0) + 1);
    total++;
  }
}
console.log(`\n== 直接持有者 Top${topN} ==`);
[...agg.entries()].sort((a, b) => b[1] - a[1]).slice(0, topN)
  .forEach(([k, n]) => console.log(String(n).padStart(8), k));

// 抽样 3 个目标，向上打印 6 层引用链
console.log('\n== 抽样引用链 ==');
let shown = 0;
for (const t of targets) {
  if (shown++ >= 3) break;
  console.log(`\n-- target #${t} ${nameOf(t)} self=${selfOf(t)}B`);
  let cur = t;
  const seen = new Set();
  for (let depth = 0; depth < 6; depth++) {
    const arr = holders.get(cur);
    if (!arr || !arr.length) { console.log('   (no holder — root or unreferenced)'); break; }
    const h = arr[0];
    if (seen.has(h.from)) { console.log('   (cycle)'); break; }
    seen.add(h.from);
    console.log(`   <- ${nameOf(h.from)} (${typeOf(h.from)}) .${h.edge}  self=${selfOf(h.from)}B`);
    cur = h.from;
  }
}
