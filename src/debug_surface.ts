import type { GameDebugSurface } from './types';

/** 注册自动化/诊断入口，集中保留唯一的全局调试挂载点。 */
export function installGameDebugSurface(surface: GameDebugSurface) {
  window.GAME = surface;
}
