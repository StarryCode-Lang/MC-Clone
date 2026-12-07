/* 罗盘角度数学 —— 纯函数、零依赖（无 DOM / 无 three / 无运行时模块）。
 *
 * 背景（缺陷 6.5）：此前 test/checks/compass_check.mjs 把这套公式**重实现**了一份（全文无 import），
 * 却仍被 verify.mjs 计入「有效 PASS」→ 生产公式改了、测试照旧绿，校验形同虚设。
 * 修法：把公式抽到本模块，生产（src/map.ts 的 drawHUDCompass）与测试引用同一份实现。
 *
 * 屏幕坐标：x 右为正，y 下为正。canvas rotate(a) 后，原本朝上的针尖 (0,-22) 变为 (22·sin a, -22·cos a)。
 */

/** 字母方位角：北=0（屏幕上方），西=-90°，南=180°，东=+90°（顺时针），随视角反向旋转。 */
export function compassLetterAngle(i: number, yaw: number): number {
  return -Math.PI / 2 - i * Math.PI / 2 + yaw;
}

/** 字母在罗盘盘面上的坐标（半径 22px）。 */
export function compassLetterPos(i: number, yaw: number): { x: number; y: number } {
  const a = compassLetterAngle(i, yaw);
  return { x: Math.cos(a) * 22, y: Math.sin(a) * 22 };
}

/** 出生点相对玩家的方位角（北=0，东=+90°，顺时针）。 */
export function compassBearing(ddx: number, ddz: number): number {
  return Math.atan2(ddx, -ddz);
}

/** 红针旋转角：出生点方位 + 玩家偏航。 */
export function compassNeedleAngle(ddx: number, ddz: number, yaw: number): number {
  return compassBearing(ddx, ddz) + yaw;
}

/** 红针尖坐标（针长 22px，朝上为 (0,-22)）。 */
export function compassNeedleTip(angle: number): { x: number; y: number } {
  return { x: 22 * Math.sin(angle), y: -22 * Math.cos(angle) };
}
