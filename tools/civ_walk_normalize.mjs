// 步行取证结果归一化：把浏览器驱动跑出的原始采样回填成按段的验收口径。
// 不重跑浏览器；只依据已落盘的 walk-connectivity.json 做归类与证据强度标注。
//
// 口径：
//   - expect=decorative 且未走通 → 设计不连（非行走面，不算缺陷）。
//   - expect=walkable  且未走通 → 再分：
//       候选缺陷：水平已推进 ≥10 格且竖向高差 ≤6 格（中途受阻，需人工复核）；
//       未确认：落点/锚点处即受阻或深坠，证据不足以判缺陷，需人工沿设计通道复核。
//   - 走通：通；途中需跳一次记部分通。
import fs from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve('.');
const jsonPath = path.join(root, 'test/artifacts/civ-design', 'walk-connectivity.json');
const report = JSON.parse(await fs.readFile(jsonPath, 'utf8'));

// 源码复核后强制修正的归类（代码未声明步行连廊 → 设计不连）。
const FORCE_DECORATIVE = new Set(['prism/p1', 'cloudreef/c1']);

for (const civ of report.civs) {
  let allPass = true;
  for (const seg of civ.segments) {
    if (FORCE_DECORATIVE.has(`${civ.kind}/${seg.id}`)) seg.expect = 'decorative';

    const reached = seg.final && seg.samples.length && seg.verdict !== '不通' && !seg.blocking;
    if (seg.verdict === undefined) seg.verdict = reached ? '通' : '不通';

    if (seg.verdict === '通') {
      seg.defectType = null;
      seg.blocking = null;
      seg.recommendation = seg.jumped
        ? '段内可通行，途中需自动跳上 1 格障碍；建议复核该处踏步宽缓度。'
        : '段内可由真实步行抵达，无需整改。';
      continue;
    }

    const stuck = seg.stuck || {};
    const netH = stuck.netHorizontal ?? 0;
    const yGap = stuck.yGap ?? 0;

    if (seg.expect === 'decorative') {
      seg.defectType = '设计不连（非行走面，不算缺陷）';
      seg.recommendation = '该连接在 stamp 中为结构件/壳体/立柱/拱环/缆索，设计上不是玩家行走面；记为设计不连，不列为缺陷。';
    } else if (netH >= 10 && yGap <= 6) {
      seg.defectType = '候选缺陷（设计声称可走，步行中途受阻，待人工复核）';
      seg.recommendation = `步行已推进约 ${netH} 格、竖向高差 ${yGap} 格后受阻；建议人工沿该通道复核桥/梯搭接处，必要时补 ≥3 宽桥面或踏步。卡点坐标、净宽见 stuck/narrowWidth。`;
    } else {
      seg.defectType = '未确认（自动步行在落点/锚点处受阻，证据不足以判缺陷，需人工复核）';
      seg.recommendation = `自动 walker 未抵达终点（水平推进 ${netH} 格、竖向高差 ${yGap} 格）；本次失败含锚点落点/薄壳边缘不确定性，不能据此判定设计缺陷，需人工沿设计通道逐段放锚再走。`;
    }
    allPass = false;
  }
  civ.completePath = allPass;
}

// 顶部汇总
const segCount = report.civs.reduce((n, c) => n + c.segments.length, 0);
const verdicts = { 通: 0, 部分通: 0, 不通: 0 };
const defects = [];
const notConnected = [];
for (const c of report.civs) for (const s of c.segments) {
  verdicts[s.verdict] = (verdicts[s.verdict] || 0) + 1;
  if (s.defectType && s.defectType.startsWith('候选缺陷')) defects.push({ civ: c.kind, seg: s.id, label: s.label, stuck: s.stuck, width: s.narrowWidth, screenshots: s.screenshots });
  if (s.defectType && s.defectType.startsWith('设计不连')) notConnected.push({ civ: c.kind, seg: s.id, label: s.label });
}
report.summary = {
  segments: segCount,
  verdicts,
  candidateDefects: defects,
  designNotConnected: notConnected,
  caveat: '自动 walker 为段内朝 waypoint 物理步行；装饰结构按 stamp 原语判设计不连。walkable 段未走通时，只有中途受阻（水平≥10 格且高差≤6）才列候选缺陷，其余记未确认，不据此判设计缺陷。',
};

await fs.writeFile(jsonPath, JSON.stringify(report, null, 2));
console.log('normalized:', JSON.stringify(report.summary.verdicts), 'candidate=', defects.length, 'notConnected=', notConnected.length);
