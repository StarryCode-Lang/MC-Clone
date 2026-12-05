// 本地复刻补丁版 SSRNode 的类型声明。
// 实现见 SSRNode.patched.js（与 three 0.185.1 addon 同源，仅修正步长计数 int/float 混型）。
// 运行时形状：默认导出 SSRNode 类，具名导出 ssr(colorNode, depthNode, normalNode, options)。
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const ssr: (...args: any[]) => any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const _default: any;
export default _default;
