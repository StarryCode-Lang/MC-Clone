/* wasm 内核实例注册表：主线程与 worker 各自加载内核后注册，
 * worldgen/lighting/mesher/world 经 getW() 取用（worker 里是 worker 自己的实例） */

let w: any = null;

export function setW(k: any) { w = k; }
export function getW(): any { return w; }
