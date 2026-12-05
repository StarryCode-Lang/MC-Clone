/* 帧号叶子模块（本轮新增）。
 *
 * 为什么单独拆出来：`frameNo` 原本定义在 src/main.ts 里并被 mesher.ts:32 / stream.ts:21
 * 反向 import，于是形成 main → mesher/stream → main 的模块环。main 是带顶层 await 的入口
 * 模块，任何把 main 的依赖改成动态 import 的尝试（例如把 3084 行的 autotest 挪出首屏包）
 * 都会撞上「动态块等待 main 求值完成、main 又在 await 这个动态块」的环，直接死锁——
 * 实测结果是整个 autotest 静默不执行（0/104，页面里连 #testlog 都不出现）。
 *
 * 这里只放帧号这一项，不含任何依赖，因此它处在环外最底层：谁都能读，谁也不回头引用 main。
 * 语义保持不变：main.ts 的 animate() 每帧 bumpFrameNo()，读方拿到的仍是同一个自增值
 * （ESM 的 let 导出是活绑定）。
 */

let frameNo = 0;

/** 供读取方使用（mesher/stream 的缓存与陈旧判定按帧号节流）。 */
export { frameNo };

/** 主循环每帧调用一次。 */
export function bumpFrameNo(): void { frameNo++; }

/** 测试与探针用：把帧号归零或指到指定值，避免跨用例残留。 */
export function setFrameNo(n: number): void { frameNo = n; }