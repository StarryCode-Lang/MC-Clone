/* Rust→WASM 体素内核主线程包装：加载 + 注册到 registry
 * 加载/视图/表构建逻辑已抽至 kernel.ts（worker 与主线程共用）
 * 依赖 blocks/config——不再依赖 atlas（canvas 不可用于 worker）
 */
import { loadKernel } from './kernel';
import { setW } from './registry';
import { SEED, SEA } from '../config';

export let W: any = null;

export async function initWasm(): Promise<boolean> {
  // ?nowasm=1：强制 JS 路径（回退测试钩子）
  if (new URLSearchParams(location.search).get('nowasm') === '1') return false;
  try {
    W = await loadKernel(SEED, SEA);
    setW(W);
    return true;
  } catch (e) {
    console.warn('[wasm] 初始化失败，回退 JS 实现:', e);
    (globalThis as any).__wasmErr = String((e as any) && (e as any).stack || e);
    W = null;
    setW(null);
    return false;
  }
}
