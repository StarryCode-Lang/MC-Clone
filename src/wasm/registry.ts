import type { VoxelKernel } from '../types';

/* wasm 内核实例注册表：主线程与 worker 各自加载内核后注册，
 * worldgen/lighting/mesher/world 经 getW() 取用（worker 里是 worker 自己的实例） */

let w: VoxelKernel | null = null;

export function setW(k: VoxelKernel | null) { w = k; }
export function getW(): VoxelKernel | null { return w; }
export function requireW(): VoxelKernel {
  if (!w) throw new Error('WASM kernel is not ready');
  return w;
}
