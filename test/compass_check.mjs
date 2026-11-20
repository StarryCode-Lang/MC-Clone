// 验证 drawHUDCompass 角度公式（纯计算，无副作用）
// 屏幕坐标：x 右为正，y 下为正。canvas rotate(a) 后，原本朝上的针尖 (0,-22) 变为 (22·sin a, -22·cos a)。
function needleTip(a) { return { x: 22 * Math.sin(a), y: -22 * Math.cos(a) }; }

// —— 字母方位（位置直接用 cos/sin）——
const yawN = 0; // 面朝北
function letterPos(i, yaw) { const a = -Math.PI / 2 - i * Math.PI / 2 + yaw; return { x: Math.cos(a), y: Math.sin(a) }; }
const dirs = ['北', '西', '南', '东'];
let ok = true;
const expectN = [{ x: 0, y: -1 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 0 }];
dirs.forEach((d, i) => {
  const p = letterPos(i, yawN);
  const good = Math.abs(p.x - expectN[i].x) < 0.01 && Math.abs(p.y - expectN[i].y) < 0.01;
  if (!good) ok = false;
  console.log(`面朝北·${d}:`, good ? 'OK' : 'WRONG ' + JSON.stringify(p));
});
// 面朝东（yaw=-π/2）时 东 应在上方
{
  const p = letterPos(3, -Math.PI / 2);
  const good = Math.abs(p.x) < 0.01 && p.y < 0;
  if (!good) ok = false;
  console.log('面朝东·东在上:', good ? 'OK' : 'WRONG ' + JSON.stringify(p));
}
// —— 红针：出生点方位 b = atan2(ddx, -ddz)，针角度 a = b + yaw ——
function check(name, ddx, ddz, yaw, expect) {
  const a = Math.atan2(ddx, -ddz) + yaw;
  const tip = needleTip(a);
  const good = Math.abs(tip.x - expect.x) < 0.01 && Math.abs(tip.y - expect.y) < 0.01;
  if (!good) ok = false;
  console.log(name + ':', good ? 'OK' : 'WRONG tip=' + JSON.stringify(tip));
}
check('面朝北·出生点在东 → 针指右', 100, 0, 0, { x: 22, y: 0 });
check('面朝北·出生点在正前 → 针指上', 0, -100, 0, { x: 0, y: -22 });
check('面朝东·出生点在东(正前) → 针指上', 100, 0, -Math.PI / 2, { x: 0, y: -22 });
check('面朝北·出生点在西 → 针指左', -100, 0, 0, { x: -22, y: 0 });
check('面朝北·出生点在南(身后) → 针指下', 0, 100, 0, { x: 0, y: 22 });
check('面朝南·出生点在东(左侧) → 针指左', 100, 0, Math.PI, { x: -22, y: 0 });
check('面朝南·出生点在南(正前) → 针指上', 0, 100, Math.PI, { x: 0, y: -22 });
console.log(ok ? 'ALL PASS' : 'SOME FAILED');
// 失败必须以非零码退出——否则这一项在 verify / run_all 里恒为绿（假绿测试）。
process.exit(ok ? 0 : 1);
