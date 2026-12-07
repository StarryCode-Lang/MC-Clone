// 验证罗盘角度公式（纯计算，无副作用）
//
// 缺陷 6.5 修复：此前本文件把生产公式**重实现**了一份（全文无 import），
// 却仍被 verify.mjs 计入「有效 PASS」→ 生产公式改了、测试照旧绿。
// 现在直接 import 生产用的纯函数模块 src/compass_math.ts（node 原生剥离类型即可加载 .ts），
// 测试与生产共用同一份实现，公式改动必然同时反映到两侧。
//
// 屏幕坐标：x 右为正，y 下为正。canvas rotate(a) 后，原本朝上的针尖 (0,-22) 变为 (22·sin a, -22·cos a)。
import {
  compassLetterAngle, compassLetterPos, compassBearing,
  compassNeedleAngle, compassNeedleTip,
} from '../../src/compass_math.ts';

let ok = true;
const fail = (msg) => { ok = false; console.log('WRONG ' + msg); };

// —— 字母方位（北=0 朝上，西=-90°，南=180°，东=+90°，随视角反向旋转）——
const dirs = ['北', '西', '南', '东'];
const expectN = [{ x: 0, y: -22 }, { x: -22, y: 0 }, { x: 0, y: 22 }, { x: 22, y: 0 }];
dirs.forEach((d, i) => {
  const p = compassLetterPos(i, 0);
  const good = Math.abs(p.x - expectN[i].x) < 0.01 && Math.abs(p.y - expectN[i].y) < 0.01;
  if (!good) fail(`面朝北·${d}: ${JSON.stringify(p)}`);
  else console.log(`面朝北·${d}: OK`);
});

// 面朝东（yaw=-π/2）：东在前方 → 字母「东」在正上，北在左。
// （与下面第 53 行「面朝东·出生点在东(正前) → 针指上」同一朝向约定：盘面随视角旋转，
//   朝向正前的方位永远在正上方；此前这里写成「东在右」与针的断言自相矛盾。）
{
  const p = compassLetterPos(3, -Math.PI / 2);
  const n = compassLetterPos(0, -Math.PI / 2);
  const good = Math.abs(p.x) < 0.01 && Math.abs(p.y + 22) < 0.01
    && Math.abs(n.x + 22) < 0.01 && Math.abs(n.y) < 0.01;
  if (!good) fail(`面朝东·东在上/北在左: 东=${JSON.stringify(p)} 北=${JSON.stringify(n)}`);
  else console.log('面朝东·东在上/北在左: OK');
}

// —— 字母方位角：与生产同源的 compassLetterAngle ——
{
  const a = compassLetterAngle(0, 0);
  const good = Math.abs(a + Math.PI / 2) < 1e-9;
  if (!good) fail(`compassLetterAngle(0,0) = ${a}`);
  else console.log('compassLetterAngle(0,0): OK');
}

// —— 红针：出生点方位 b = atan2(ddx, -ddz)，针角度 a = b + yaw ——
function check(name, ddx, ddz, yaw, expect) {
  const a = compassNeedleAngle(ddx, ddz, yaw);
  const tip = compassNeedleTip(a);
  const good = Math.abs(tip.x - expect.x) < 0.01 && Math.abs(tip.y - expect.y) < 0.01;
  if (!good) fail(`${name}: tip=${JSON.stringify(tip)}`);
  else console.log(`${name}: OK`);
}
check('面朝北·出生点在东 → 针指右', 100, 0, 0, { x: 22, y: 0 });
check('面朝北·出生点在正前 → 针指上', 0, -100, 0, { x: 0, y: -22 });
check('面朝东·出生点在东(正前) → 针指上', 100, 0, -Math.PI / 2, { x: 0, y: -22 });
check('面朝北·出生点在西 → 针指左', -100, 0, 0, { x: -22, y: 0 });
check('面朝北·出生点在南(身后) → 针指下', 0, 100, 0, { x: 0, y: 22 });
check('面朝南·出生点在东(左侧) → 针指左', 100, 0, Math.PI, { x: -22, y: 0 });
check('面朝南·出生点在南(正前) → 针指上', 0, 100, Math.PI, { x: 0, y: -22 });

// —— 出生点方位角（北=0，东=+90° 顺时针）——
{
  const b = compassBearing(100, 0);
  const good = Math.abs(b - Math.PI / 2) < 1e-9;
  if (!good) fail(`compassBearing(100,0) = ${b}`);
  else console.log('compassBearing(100,0): OK');
}

console.log(ok ? 'ALL PASS' : 'SOME FAILED');
// 失败必须以非零码退出——否则这一项在 verify / run_all 里恒为绿（假绿测试）。
process.exit(ok ? 0 : 1);
