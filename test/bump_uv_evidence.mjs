// 凹凸跨 tile 串味的 UV 级推导证据（纯数值，无需浏览器）。
// 图集布局：COLS=16, ROWS=45；tile 内可见区 local ∈ [0.25,0.75]（见 mesher_materials.terrainUV）。
// 旧方案：高度采样在图集空间按整格 (1/COLS, 1/ROWS) 偏移；新方案：tile 内归一化偏移并 clamp 回 tile。
import fs from 'node:fs/promises';
import path from 'node:path';

const COLS = 16, ROWS = 45, D = 0.08;
const tileOf = (u, v) => [Math.floor(u * COLS), Math.floor(v * ROWS)];

const samples = [];
function caseRow(name, c, r, lu, lv) {
  // 旧方案（atlas 空间整格偏移）
  const oldL = { u: (c + lu) / COLS - 1 / COLS, v: (r + lv) / ROWS };
  const oldR = { u: (c + lu) / COLS + 1 / COLS, v: (r + lv) / ROWS };
  const oldD = { u: (c + lu) / COLS, v: (r + lv) / ROWS - 1 / ROWS };
  const oldU = { u: (c + lu) / COLS, v: (r + lv) / ROWS + 1 / ROWS };
  // 新方案（tile 内归一化，clamp）
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const mk = (lcx, lcy) => ({ u: (c + lcx) / COLS, v: (r + lcy) / ROWS });
  const newL = mk(clamp01(lu - D), lv), newR = mk(clamp01(lu + D), lv);
  const newD = mk(lu, clamp01(lv - D)), newU = mk(lu, clamp01(lv + D));

  const ownTile = [c, r];
  const inTile = (p) => tileOf(p.u, p.v)[0] === ownTile[0] && tileOf(p.u, p.v)[1] === ownTile[1];
  samples.push({
    name, tile: ownTile, local: [lu, lv],
    old: {
      hL: { uv: [+oldL.u.toFixed(5), +oldL.v.toFixed(5)], tile: tileOf(oldL.u, oldL.v), sameTile: inTile(oldL) },
      hR: { uv: [+oldR.u.toFixed(5), +oldR.v.toFixed(5)], tile: tileOf(oldR.u, oldR.v), sameTile: inTile(oldR) },
      hD: { uv: [+oldD.u.toFixed(5), +oldD.v.toFixed(5)], tile: tileOf(oldD.u, oldD.v), sameTile: inTile(oldD) },
      hU: { uv: [+oldU.u.toFixed(5), +oldU.v.toFixed(5)], tile: tileOf(oldU.u, oldU.v), sameTile: inTile(oldU) },
    },
    new: {
      hL: { uv: [+newL.u.toFixed(5), +newL.v.toFixed(5)], tile: tileOf(newL.u, newL.v), sameTile: inTile(newL) },
      hR: { uv: [+newR.u.toFixed(5), +newR.v.toFixed(5)], tile: tileOf(newR.u, newR.v), sameTile: inTile(newR) },
      hD: { uv: [+newD.u.toFixed(5), +newD.v.toFixed(5)], tile: tileOf(newD.u, newD.v), sameTile: inTile(newD) },
      hU: { uv: [+newU.u.toFixed(5), +newU.v.toFixed(5)], tile: tileOf(newU.u, newU.v), sameTile: inTile(newU) },
    },
  });
}

caseRow('left-edge', 5, 7, 0.25, 0.5);
caseRow('right-edge', 5, 7, 0.75, 0.5);
caseRow('bottom-edge', 5, 7, 0.5, 0.25);
caseRow('top-edge', 5, 7, 0.5, 0.75);

const report = {
  layout: { COLS, ROWS, localPad: [0.25, 0.75], newOffsetTileFraction: D },
  note: 'old.sameTile=false 表示该高度采样落到相邻 tile（跨图块串味）；new 全部 sameTile=true。',
  samples,
};
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'test/artifacts/materials-render');
await fs.mkdir(outDir, { recursive: true });
await fs.writeFile(path.join(outDir, 'bump-uv.json'), JSON.stringify(report, null, 2));
console.log('BUMP UV EVIDENCE WRITTEN', samples.length, 'cases');
