// 收尾标注：4 段限定复核（aurelian a1/a2、jovian j2/j3）自动取证未能闭环。
// 不重跑浏览器；只在 walk-connectivity.json 上给这 4 段补 closureStatus / manualReview / 原因细目，
// 其余 13 段记录原样保留。
import fs from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve('.');
const jsonPath = path.join(root, 'test/artifacts/civ-design', 'walk-connectivity.json');
const report = JSON.parse(await fs.readFile(jsonPath, 'utf8'));

const NOTES = {
  'aurelian/a1': '落地校验通过（onGround、vy≈0）；在环道上向前即被竖向墙面卡住，原地踏步，水平仅推进约 1.8 格；中段 waypoint 链在环道附近徘徊，终点锚点落在塔冠薄壳（y366）。自动 walker 未能进入径向连廊，无法闭环。',
  'aurelian/a2': '落地校验通过；起点附近即被阻挡，未进入径向入口连廊；终点锚点落在塔冠薄壳（y358）。自动 walker 未能闭环。',
  'jovian/j2': '中环道内侧可行进约 6 格，随后迈步坠落到下层（y305），未接上中环→上环斜梯；断口水平仅 1.3 格、竖向 65 格。自动 walker 未能闭环。',
  'jovian/j3': '上环道起点附近原地受阻，未接近中央十字天梯；断口水平 40.44 格、竖向 31 格。自动 walker 未能闭环。',
};

const target = new Set(['aurelian/a1', 'aurelian/a2', 'jovian/j2', 'jovian/j3']);
for (const c of report.civs) {
  for (const s of c.segments) {
    const key = `${c.kind}/${s.id}`;
    if (!target.has(key)) continue;
    s.verdict = '断';
    s.closureStatus = 'auto-unresolved';
    s.manualReview = true;
    s.breakdownReason = NOTES[key];
    // 代码声明了可走连接，但自动物理步行未通过；证据不足以直接确认为真缺陷，挂人工复核。
    s.defectType = '候选线索（代码声明可走，自动步行未通过；断点/跨度/高差/净宽已测，需人工实操复核）';
    s.recommendation = `${NOTES[key]} 建议人工到对应环道/斜梯口放锚实操：若确为缺口/悬挑，再补 ≥3 宽桥面或斜梯踏步；本轮未改 src/。`;
  }
}

await fs.writeFile(jsonPath, JSON.stringify(report, null, 2));

// 重算顶部 summary，与分段记录对齐。
const verdicts = { 通: 0, 通但需跳: 0, 断: 0 };
const candidateDefects = [], unresolvedClues = [], designNotConnected = [];
for (const c of report.civs) for (const s of c.segments) {
  verdicts[s.verdict] = (verdicts[s.verdict] || 0) + 1;
  const rec = { civ: c.kind, seg: s.id, label: s.label, gap: s.gap, screenshots: s.screenshots };
  if (s.defectType && s.defectType.startsWith('候选缺陷')) candidateDefects.push(rec);
  else if (s.closureStatus === 'auto-unresolved') unresolvedClues.push(rec);
  else if (s.defectType && s.defectType.startsWith('设计不连')) designNotConnected.push(rec);
}
report.summary = {
  segments: report.civs.reduce((n, c) => n + c.segments.length, 0),
  verdicts,
  candidateDefects,
  unresolvedClues,
  designNotConnected,
  caveat: '自动 walker 为段内朝 waypoint 物理步行；装饰结构按 stamp 原语判设计不连。walkable 段未走通时：中途受阻列候选缺陷；落点/坠层/原地受阻证据不足者记未闭环候选线索，挂人工实操复核，不据此判设计缺陷。',
};
await fs.writeFile(jsonPath, JSON.stringify(report, null, 2));
console.log('closeout annotated 4 segments; summary refreshed');

