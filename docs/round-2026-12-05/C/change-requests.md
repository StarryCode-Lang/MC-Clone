# C 域跨域变更请求

> 规则：C 域不改 src/main.ts、src/config.ts 等主控/他域文件。下列请求列明归属域、现状、期望改动与验收口径；主控排期后回填回归证据。

## CR-C-01 — DRS 判决补 playing 门禁（归属：主控 main.ts / drs.ts）

- 现状: main.ts:189 已计算 `__mcPlaying`，但 190 行 `drsFrame(dt*1000)` 无条件执行；drs.ts 内部无游玩态判定。菜单、首铺、后台停留的帧时间尖峰会进入 DRS 样本窗，暖启动后可能误降分辨率（对应 FND-C-002）。
- 期望改动（二选一）:
  1. main.ts：`if (__mcPlaying) drsFrame(dt*1000)`；非游玩态清空 DRS 滑动样本与升降档计数。
  2. drs.ts：`drsFrame(frameMs, playing)`，playing 假时只复位样本、不触发 DOWN/UP。
- 约束: 不改变现有预算、迟滞（DOWN 连续 2 次 >1.35×、UP 连续 4 次 <0.8×）、暖启动 240 帧、下限 0.55×。
- 验收: 浏览器用例——菜单静置 30s，`__mcDrs.scale` 保持 1.0；进入锁定游玩后，人为尖峰仍能触发降级与恢复。
- 关联: FND-C-002。

## CR-C-02 — 运行期设备 / 上下文丢失监听与恢复（归属：主控启动序列 + C 渲染链路）

- 现状: 仅启动期后端不可用回退 WebGL2；运行期 WebGPU deviceLost / WebGL2 `webglcontextlost` 无登记（对应 FND-C-003）。
- 期望改动:
  1. renderer 就绪后登记 lost 事件 / `webglcontextlost`（preventDefault）+ `webglcontextrestored`。
  2. 丢失后统一进入 async_recovery 失败态：停止提交帧、登记提示；恢复后重建后处理管线（复用 `ensurePostProcessing` 与现有 disposers 回收链路）。
  3. 补资源回收核对：重建前后 textures / geometries / RT 计数不增长。
- 约束: 不新增外部依赖；失败路径不得在帧循环内抛未捕获异常。
- 验收: 浏览器注入上下文丢失 → 页面进入明确失败态且不黑屏静默；触发恢复后管线重建、无 GPU 资源滞留。
- 关联: FND-C-003。

## CR-C-03（备查，未排期）— 材质属性通道（归属：B mesher + C 着色器）

- 现状: SSR 粗糙度 0.55 / 金属度 0.15 为全局常数（FND-C-005）。
- 期望: mesher 按方块族输出材质属性（金属度 / 粗糙度 / 透光），TSL 材质与 SSR 读取；本轮仅登记，不在 C 域擅改 ABI。
- 前置: 与 B 域确认网格属性布局、LOD 通路与 WASM 内核一致性。
