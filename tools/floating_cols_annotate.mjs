// 悬空项证据后置标注：按运行时实测给每个标记块补 status / 邻域类别，汇总站点计数。
// 只读 floating-evidence.json 并回写标注字段；不改动源码。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const file = path.join(root, 'test', 'artifacts', 'structures-audit', 'natural-trail', 'floating-evidence.json');
const d = JSON.parse(fs.readFileSync(file, 'utf8'));

let present = 0, absentTerrain = 0, absentEmpty = 0;
for (const s of d.sites) {
  let sp = 0, sa = 0;
  for (const b of s.blocks) {
    const solid = b.target.id !== 0;
    if (solid) { b.status = 'present-at-coord'; present++; sp++; }
    else if ((b.neighborhood?.solidCount ?? 0) > 0) { b.status = 'absent-nearby-terrain'; absentTerrain++; sa++; }
    else { b.status = 'absent-empty-air-band'; absentEmpty++; sa++; }
  }
  s.summary = { blocks: s.blocks.length, present: sp, absent: sa };
}
d.classification = {
  presentAtCoord: present,
  absentNearbyTerrain: absentTerrain,
  absentEmptyAirBand: absentEmpty,
  note: 'present-at-coord：离线审计标记列在运行时同坐标复现，邻接读数可用；absent-*：运行时该坐标为空气，未复现离线重放标记列（离线审计基于提交 b1c41e4 的空白缓冲重放，工作区 worldgen 存在未提交改动，坐标/层位可能漂移）；neighborhood 为目标 ±4 格、y±2 扫描带内非空气块计数。',
};
fs.writeFileSync(file, JSON.stringify(d, null, 2));
console.log(JSON.stringify(d.classification, null, 2));
