// 汇总范围一：合并 fantasy / natural 两份实例审计 JSON，产出 58 行 Markdown 表 + 合并 JSON。
// 用法：node tools/structure_report.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const art = path.join(root, 'test', 'artifacts', 'structures-audit');
const fantasy = JSON.parse(fs.readFileSync(path.join(art, 'instance-fantasy-1337.json'), 'utf8'));
const natural = JSON.parse(fs.readFileSync(path.join(art, 'instance-natural-1337.json'), 'utf8'));

const byName = (rows) => Object.fromEntries(rows.map((r) => [r.name, r]));
const F = byName(fantasy.rows);
const N = byName(natural.rows);

// 以 fantasy 表顺序为准（STRUCTURES 枚举序）
const order = fantasy.rows.map((r) => r.name);
const pick = (name) => {
  const f = F[name], n = N[name];
  const fOk = f && f.blocks > 0;
  const nOk = n && n.blocks > 0;
  if (fOk && !nOk) return { row: f, world: 'fantasy', other: n };
  if (nOk && !fOk) return { row: n, world: 'natural', other: f };
  if (fOk && nOk) return { row: f, world: 'both(fantasy 取样)', other: n };
  return { row: f ?? n, world: 'none', other: null };
};

// 封闭箱体为官方同类设计（地牢/海底遗迹靠挖掘或水流进入），封闭空气不计为缺陷。
const DESIGN_ACCEPT = new Set(['dungeon', 'monument']);
// 八文明结构归属 wonder_civ 并行任务；本侧只记录悬空计数，不修改其几何。
const OWNERSHIP_CIV = new Set(['aurelian', 'voidchoir', 'mycelia', 'prism', 'titan', 'jovian', 'seraph', 'cloudreef']);

const rows = order.map((name, i) => {
  const { row, world } = pick(name);
  const fixture = row.fixture;
  const note = [];
  let verdict;
  if (row.error) {
    verdict = '取证失败';
    note.push(row.error.split('\n')[0]);
  } else if (!row.site) {
    verdict = '未取样';
    note.push(row.note || '该世界内无真实站点');
  } else {
    const flags = [];
    if ((row.floatingCols ?? 0) > 0 && !row.skyborne) {
      const samples = (row.floatingSamples || []).map((s) => `(${s.x},${s.z})@y${s.y}`).slice(0, 3).join(' ');
      flags.push(`悬空列 ${row.floatingCols}${samples ? ' ' + samples : ''}`);
    }
    if (typeof row.sealedAir === 'number' && row.sealedAir > 0) flags.push(`封闭空气 ${row.sealedAir}`);
    if (row.entry === 'sealed') flags.push('地面层未见开口');
    // 稀疏列/单层层隙在阶梯台地、柱廊、露天大厅中属设计语义，仅作信息列，不判缺陷。
    if (DESIGN_ACCEPT.has(name)) verdict = '通过';
    else verdict = flags.length ? '需复核' : '通过';
    if (OWNERSHIP_CIV.has(name)) note.push('归属 wonder_civ 并行任务，仅记录不修改');
    if (DESIGN_ACCEPT.has(name) && name === 'dungeon') note.push('封闭箱体为官方地牢设计，挖掘进入，非缺陷');
    note.push(...flags);
  }
  if (fixture) note.unshift('固定夹具站点（绕过深海门控直接重放真实 stamp）');
  const fam = (row.familyTally ?? []).slice(0, 3).map(([k, v]) => `${k}:${v}`).join(' ');
  return {
    idx: i + 1, name, world: fixture ? `${world}(夹具)` : world,
    site: row.site ? `${row.site.x},${row.site.z}${row.site.h != null ? ' h=' + row.site.h : ''}` : '—',
    blocks: row.blocks ?? '—', cols: row.columns ?? '—',
    reach: row.reachX != null ? `${row.reachX}×${row.reachZ}` : '—',
    y: row.yMin != null ? `${row.yMin}..${row.yMax}` : '—',
    float: row.floatingCols ?? '—', sparse: row.sparseCols ?? '—',
    sealed: row.sealedAir ?? '—', entry: row.entry ?? '—',
    families: fam || '—', verdict, note: note.join('；') || '—',
  };
});

const merged = {
  meta: { fantasy: fantasy.meta, natural: natural.meta },
  rows,
};
fs.writeFileSync(path.join(art, 'instance-audit-merged.json'), JSON.stringify(merged, null, 2));

// Markdown 表
const md = [];
md.push('# 范围一：58 类结构实例级审计汇总表');
md.push('');
md.push(`- 种子：1337；取样口径：固定种子真实站点坐标，Node 侧确定性重放真实 stamp 函数，合并站点影响区块后测量。`);
md.push(`- fantasy 元信息：commit ${fantasy.meta.commitSha}；natural 元信息：commit ${natural.meta.commitSha}；生成时间见 instance-*-1337.json 的 meta。`);
md.push(`- 判定：**通过** = 体量/轮廓/连通性符合设计；**需复核** = 探针标出可疑项（详见 note）；**未取样** = 该世界门控限定或概率过低，半径内无站点；**取证失败** = stamp 抛错（问题清单另行标注归属）。`);
md.push('');
md.push('| # | 类型 | 世界 | 站点(x,z,h) | 方块数 | 列数 | 投影半径 | 垂直范围 | 悬空列 | 稀疏列 | 封闭空气 | 入口 | 主要材料族 | 判定 | 备注 |');
md.push('|--:|---|---|---|--:|--:|---|---|--:|--:|--:|---|---|---|---|');
for (const r of rows) {
  md.push(`| ${r.idx} | ${r.name} | ${r.world} | ${r.site} | ${r.blocks} | ${r.cols} | ${r.reach} | ${r.y} | ${r.float} | ${r.sparse} | ${r.sealed} | ${r.entry} | ${r.families} | ${r.verdict} | ${r.note} |`);
}
fs.writeFileSync(path.join(art, '58-structures-audit.md'), md.join('\n'));

const byVerdict = rows.reduce((a, r) => ((a[r.verdict] ??= []).push(r.name), a), {});
console.log(JSON.stringify({ total: rows.length, byVerdict }, null, 2));
console.log('wrote', path.relative(root, path.join(art, '58-structures-audit.md')));
