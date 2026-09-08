/* 无 DOM 依赖的触控输入状态。玩家物理直接读取，不与触控 UI 形成循环依赖。 */
export const touchMove = {
  strafe: 0,
  forward: 0,
  sprint: false,
  sneak: false,
};

export function setTouchMove(strafe: number, forward: number, sprint = false): void {
  touchMove.strafe = Math.max(-1, Math.min(1, strafe));
  touchMove.forward = Math.max(-1, Math.min(1, forward));
  touchMove.sprint = sprint;
}

export function resetTouchMove(): void {
  touchMove.strafe = 0;
  touchMove.forward = 0;
  touchMove.sprint = false;
  touchMove.sneak = false;
}
