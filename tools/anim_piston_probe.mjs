// 范围三：活塞动画规则层 Node 确定性取证（src/piston_anim.ts 零 world/DOM 依赖）。
//
// 取证项：
//   ① beginAnim 空 cells 返回 null；非空返回 job，dur 截断下限 1e-6。
//   ② animProgress：start 前=0、中点=0.5、结束后=1（截断）。
//   ③ animCellPosition：线性匀速插值，t=0.5 时坐标恰为 from/to 中点。
//   ④ headAnimCell：伸出 体格→头格；收回 头格→体格。
//   ⑤ animDone 边界；animCellKeys 同时含源格与目标格。
//
// 输出：test/artifacts/structures-audit/anim-piston.json
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const art = path.join(root, 'test', 'artifacts', 'structures-audit');

const tmpDir = path.join(root, 'node_modules', '.tmp');
fs.mkdirSync(tmpDir, { recursive: true });
const entry = path.join(tmpDir, `.piston_probe_entry.${process.pid}.ts`);
fs.writeFileSync(entry, `
import { beginAnim, animProgress, animDone, animCellPosition, headAnimCell, animCellKeys, PISTON_ANIM_SECONDS } from '../../src/piston_anim';
export { beginAnim, animProgress, animDone, animCellPosition, headAnimCell, animCellKeys, PISTON_ANIM_SECONDS };
`);
const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({
  input: { piston_probe: entry },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const banner = `
globalThis.location = new URL('http://localhost/');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
`;
const out = await built.generate({ format: 'esm', banner });
const bundlePath = path.join(tmpDir, `.piston_probe.${process.pid}.mjs`);
fs.writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);

const results = [];
const check = (name, pass, detail) => results.push({ name, pass: !!pass, detail });

// ① 空 cells
check('beginAnim 空 cells 返回 null', M.beginAnim([], 0) === null);

// ②③ 单格 job：from [0,0,0] → to [3,0,0]，dur 0.1
const job = M.beginAnim([{ from: [0, 0, 0], to: [3, 0, 0], t: 0 }], 10, M.PISTON_ANIM_SECONDS);
check('beginAnim 非空返回 job', !!job && job.dur === M.PISTON_ANIM_SECONDS);
check('progress start 前=0', M.animProgress(job, 9.9) === 0);
const mid = M.animProgress(job, 10.05);
check('progress 中点≈0.5', Math.abs(mid - 0.5) < 1e-9, { mid });
check('progress 结束后=1', M.animProgress(job, 10.2) === 1);
const pos = M.animCellPosition(job, 10.05, 0);
check('插值位置为线性中点', Math.abs(pos[0] - 1.5) < 1e-9 && pos[1] === 0 && pos[2] === 0, { pos });
check('animDone 结束边界', M.animDone(job, 10.1) === true && M.animDone(job, 10.05) === false);

// ④ 活塞头：dir +x（PISTON_DIRS[0]）
const ext = M.headAnimCell([2, 1, 0], 0, 123, false);
const ret = M.headAnimCell([2, 1, 0], 0, 123, true);
check('伸出：体格→头格', ext.from[0] === 2 && ext.to[0] === 3, { ext });
check('收回：头格→体格', ret.from[0] === 3 && ret.to[0] === 2, { ret });

// ⑤ keys
const keys = M.animCellKeys(job);
check('cellKeys 含源格与目标格', keys.includes('0,0,0') && keys.includes('3,0,0'), { keys });

// ⑥ 活塞头格位置时间序列：伸出/收回在 0.1s 内逐 1/4 帧的插值坐标（线性匀速）
const bodyCell = [2, 1, 0];
const extCell = M.headAnimCell(bodyCell, 0, 123, false);
const retCell = M.headAnimCell(bodyCell, 0, 123, true);
const extJob = M.beginAnim([extCell], 0, M.PISTON_ANIM_SECONDS);
const retJob = M.beginAnim([retCell], 0, M.PISTON_ANIM_SECONDS);
const headCellSeries = [];
for (const f of [0, 0.25, 0.5, 0.75, 1]) {
  const now = f * M.PISTON_ANIM_SECONDS;
  headCellSeries.push({
    fraction: f,
    t: +now.toFixed(3),
    extendHead: M.animCellPosition(extJob, now, 0).map((v) => +v.toFixed(4)),
    retractHead: M.animCellPosition(retJob, now, 0).map((v) => +v.toFixed(4)),
  });
}

const report = {
  meta: {
    generatedAt: new Date().toISOString(),
    node: process.version,
    pistonAnimSeconds: M.PISTON_ANIM_SECONDS,
    commitSha: (() => { try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })(),
  },
  checks: results,
  headCellSeries,
  allPass: results.every((r) => r.pass),
};
fs.mkdirSync(art, { recursive: true });
fs.writeFileSync(path.join(art, 'anim-piston.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ allPass: report.allPass, checks: results.map((r) => `${r.name}:${r.pass}`) }, null, 2));
if (!report.allPass) process.exit(1);
