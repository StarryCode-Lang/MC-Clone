# M（主控）· 启动裁剪与跨域接线 · 2026-12-06

本轮主控只认领两类工作：**共享入口（index.html / vite.config.ts / src/main.ts）的启动裁剪**，和
**跨域固定契约（perf 探针 ↔ 离线编排）**。其余 5 个域按 A/B/C/D/E/F 各自落地。

---

## 1. 首屏 2.09 MB 的真实构成与拉入根因（实测，不是估算）

生产构建 `dist/index.html` 的 modulepreload 恰好 4 条 + 入口 1 条，`tools/boot_attrib_probe.mjs`
在真实 dist（`vite preview`，1600×900，Chrome 158 / Iris Xe / WebGPU 可用）下量到：

| 文件 | decodedBodySize | 实测 transfer（静态服务 gzip） | 拉入根因 |
|---|---:|---:|---|
| `three.tsl-*.js` | 861 393 | 235 950 | `src/render.ts` 静态 `import 'three/webgpu'` → TSL 节点材质运行时 |
| `renderer_boot-*.js` | 858 516 | 291 319 | 同上（render.ts + three/webgpu 的渲染器子图打包成一个 chunk） |
| `worldgen-*.js` | 289 733 | 89 462 | `src/world.ts`（`genChunkData/computeTops`）、`src/mesher.ts`、`src/player.ts`（`SPAWN`）、`src/stream.ts` 都是静态引用 |
| `index-*.js` | 50 130 | —（入口） | 入口 |
| `config-*.js` | 28 715 | — | 入口 |
| **合计** | **2 088 487 B ≈ 2.09 MB** | 约 0.63–0.70 MB | — |
| `worker-*.js` | 269 850 | 80 555（首个） | gen/mesh worker，被 4 个 worker 各加载一次（不是首屏包，但会重复计入 `performance` 的 JS 总和 → 探针里 `js=3.1MB` 是重复计数，别当首屏体积引用） |

结论（根因判定）：
- **渲染块（1.72 MB，占 82%）不是被「误引入」的**，而是 `src/main.ts` 第 12 行静态 import `./render`，
  而 `./render` 静态 import `three/webgpu`。入口模块要建渲染器，就必然整块求值。
- **worldgen（290 KB）也不是误引入**：`world.ts` 的区块生成、`player.ts` 的出生点、`stream.ts` 的列顶
  在模块求值期就要用。`main.ts:606` 那处 `await import('./worldgen')`（奇观出生锚点）已经是动态的。
- 因此「删一条 import 就少 2 MB」不存在。真正的体积杠杆只有一个：**把整段 3D 启动推到菜单之后**
  （首屏先给菜单，3D 背景延后淡入）。这是产品/UX 决策，不是纯工程优化 —— 见第 4 节决策项，
  本轮不动。

---

## 2. 本轮实际落地的一项：把渲染器初始化从关键路径上叠加掉

### 改了什么
`src/main.ts`（唯一改动的生产文件）：
- `runDemo()` 之后新增 `startRenderer()`（第 587-591 行），让 GPU 设备/管线初始化与
  `initWasm → initCache → initSave → loadGame → initStream` 这条存储链**并行**；
- 删除原来在 `animate()` 之前的那次 `startRenderer()`（第 618-620 行区间），注释同步说明前移原因。
- 帧循环的准入条件没变（仍是 `rendererState.ready` 把关），所以「就绪前不渲染、rAF 不断环」的行为保持不变。

### 怎么量的（口径先说清）
`tools/boot_attrib_probe.mjs`（新增，可复用）：只用 `vite preview` 打开**真实 dist**，注入脚本在
document 载入前开始轮询，里程碑全部是「相对注入时刻的毫秒」：
`game`（入口模块求值完成）/ `saveReady`（initSave 结束）/ `renderer_ready` / `firstFrame`（`__mcPlaying` 首次出现）。

- **为什么用 `__mcPlaying` 而不是 `__mcFrameCpuMs`**：后者只在 `?profile=1`/autotest 下非零，
  纯首屏用它永远测不到首帧 —— 这是本探针第一版踩的坑，已写进注释。
- **为什么必须带 `--enable-unsafe-webgpu`**：不给 WebGPU 开关时 `renderer.init` 长期 pending，
  探针测到的不是启动而是死等（第一版在 harness 路径上就这么超时了两次）。

### 修前 / 修后判据（同一分钟、同一台机器、交替跑 pre 与 post 构建）
被测对象：`node_modules/.tmp/dist-pre`（改动前构建快照）vs `dist-m`（改动后构建）。

| 构建 | 轮次 | game | saveReady | renderer_ready | **renderer_ready − saveReady** | firstFrame |
|---|---|---:|---:|---:|---:|---:|
| pre | cold-plain | 1930 | 2150 | 2516 | **+365** | 2820 |
| pre | warm-plain | 844 | 844 | 2410 | **+1567** | 2659 |
| pre | warm-rd16-probe | 902 | 958 | 1939 | **+981** | 2434 |
| post | cold-plain | 2561 | 2789 | 2789 | **0** | 3648 |
| post | warm-plain | 2901 | 3140 | 3220 | **+80** | 3888 |
| post | warm-rd16-probe | 2159 | 2308 | 2308 | **0** | 2675 |

- **判据（结构性、抗负载漂移）**：`renderer_ready − saveReady` 从 **+365…+1567 ms** 变为 **0…+80 ms**，
  即渲染器初始化不再串在存储链之后。这一项与机器负载无关（是同一轮内的差值）。
- **绝对 firstFrame 不能用这一组数据下结论**：post 的三轮整体比 pre 更慢（game 从 1930/844/902 漂到
  2561/2901/2159），说明测量窗口内机器负载在上升（本机同时跑着 3 个子域 + 2 个 Chrome + MCP 进程）。
  **端到端收益必须进正式离线采集**（静默窗口、5 轮、取中位），本轮不记作已证明的秒数。
- 两套构建的 `errtrap` 均为 false、`rendererState=ready`、`webgpu=true`，说明改动后启动链没有运行时异常。

### 没做到的
- **按需 autotest（`?autotest=1` → 动态 import autotest.ts）与后端回退（WebGL2）的回归**：需要在
  **新 dist** 上跑浏览器分段，而重建 dist 会打断正在并发跑浏览器用例的其它域。安排在合并点做一次，
  证据落到本轮收口段落。当前只有「启动无异常 + 首帧到达」这一层冒烟。

---

## 3. 跨域固定契约：perf 探针（本轮由主控代管）

工具：`tools/perf_visual_quality.mjs`。修了三处「假证据」缺陷：

1. `--query "k=v,k=v"`：拼进页面 URL，同名 key 覆盖内置默认（含 `?drs=0`）；`--mn N` 是等价糖，
   显式 `--query mn=…` 优先。
2. 每次导航就绪后打印 `PAGE_URL <location.href>`（并在 `results.pageUrls` 留痕），编排器据此断言旋钮真生效。
3. `--out` 按文档口径当**目录**：`mkdir -p` + 写 `result.json`（同时保留 `results.json`，因为
   `perf_matrix_run.mjs` / `perf_matrix_smoke.mjs` 仍按旧名读）。末行输出稳定标记
   `PERF_RESULT out=<abs> ok=0|1 scenarios=… errors=N`。

额外修的第 4 处（本轮 A 域撞上的真实阻塞）：
`frameNo` 上一轮已从 `main.ts` 拆到叶子模块 `src/frame_clock.ts`，但探针的
- rAF 活性自检（`main.frameNo`）、
- `PAGE_COLLECT` 里的 `engineFrame` 字段
仍读 `main.ts`，于是任何 perf 跑都会在「主循环 rAF 未推进（frameNo undefined→undefined）」处判死，
`engineFrame` 恒 undefined 还会让引擎帧/呈现帧交叉核对失真。两处均改指 `frame_clock.ts`。

证据：`test/artifacts/round-2026-12-06/A/ab-mn1/console.log` 里 A 域首次跑出的
`PAGE_URL …&drs=0&mn=1`（说明 --query 已生效）与随后的 frameNo 报错（说明第 4 处缺陷）。

---

## 4. 决策项（本轮不做，需要用户一句话确认）

**把 3D 启动推到菜单之后**：首屏先渲染菜单（可先给静态/渐变背景），`开始游戏`/首帧前再动态引入
3D 主体。潜在收益：首屏 JS 从 2.09 MB（decoded）降到约 320 KB（entry+config+worldgen 之外的壳），
按本轮实测的 `game`（模块求值）占比，粗估能砍掉首屏关键路径上最大的一段。
代价：菜单背后的动态世界背景会延后出现（现在是「加载即景」），并且需要处理 `?autotest=1`、
深链参数（`?world/?demo/?portal`）的等价启动语义。**这不是纯工程改动，故列为决策项。**

---

## 5. 逐行审阅（主控份额，真实行数）

| 文件 | 总行 | 已审阅行段 | 缺口 |
|---|---:|---|---|
| `src/main.ts` | 621 | **全文已读**（1-200 / 201-329 / 330-450 / 450-521 / 520-621） | — |
| `tools/perf_visual_quality.mjs` | 约 760 | 1-200（参数与 URL 装配）、560-760（CDP/导航/落盘） | 200-560（页面采集脚本主体） |
| `tools/boot_attrib_probe.mjs` | 约 210（新增） | 全文 | — |
| `src/renderer_boot.ts` / `src/async_recovery.ts` | 38 / 41 | 全文（只读，归 C 域） | — |

全仓分母：`src/` 189 个文件、68 762 行；`tools/` + `test/` 另计（由 A 域给出真实分母）。

---

## 7. 工作树基线的中途变化（必须记录，否则本轮所有「修前」对照都失去锚点）

开工时 HEAD=`29cbac1`；**本轮进行中 HEAD 已变为 `008146f`**（`chore(cleanup): 删除历史轮次文档、存量探针与已归档产物；重建精简计划`），
`29cbac1` 仍是 `008146f` 的祖先（`git merge-base --is-ancestor 29cbac1 HEAD` 为真），因此上一轮清理成果全部在库，没有丢失。

由此带来的两条纪律：
1. 本轮所有「修前」基线一律指 **`008146f` + 当时工作树**，不是 29cbac1。汇报里不再写「HEAD=29cbac1」。
2. 期间观察到仓库被**外部并发改动**：`test/old_sky_capture.mjs` 被删除（工作树 `D` 状态），
   `tools/perf_matrix_smoke.mjs` 先被移除后又被恢复（当前 untracked）。这些都不是本轮的 6 个子域所为，
   本轮一律不 revert、不恢复、不清理，按现状继续。

## 8. 主控对其他域源码改动的审阅结论

- **`src/chunk_group.ts`（B 域，3 hunk）— 接受**。逐行核对：
  `pruneIfEmpty(g)` 只在「地形+水面两态均 `slots.size===0` 且无 `mesh`」时 `groups.delete`；
  调用点在 `syncChunk` 末尾，而 `rebuildDirtyGroups` 的循环体是「`dirty.delete(key)` → `getGroup()` → `syncChunk()`」，
  下一轮迭代重新 `getGroup`，**不存在跨迭代的悬垂 `Group` 引用**；
  `groups` 是模块私有 Map，唯一外部读者是 `chunkGroupStats`（统计）与 `chunkGroupDiagnostics`（对缺失组返回 `groupKnown:false`）。
  兼容性核对：`tools/perf_visual_quality.mjs:310` 的 ready 判定为 `g.groupKnown && (!ch.mesh || !!g.terrain?.meshExists)`，
  区块有几何时其组必有槽位 → 不会被摘除，判定语义不变；其余 8 处调用只读 `dirty` 与统计字段。
- **`tools/offline_run.mjs` / `perf_matrix_run.mjs` / `perf_matrix_smoke.mjs`（A 域）— 接受**，
  判据链（退出码 → 产物 → marker → `PAGE_URL` 旋钮）与"仅上轮 PASS 且身份一致才复用"的方向正确，
  与我在 §3 定义的契约一致。

## 9. 收口回归（新 dist + 最终工作树）

`npx vite build` 重建 `dist`：**851ms（进程 2.44s），exit 0**，modulepreload 仍 4 条 + 入口 1 条，
`autotest-W-ot4gQj.js`（67 436 B）作为独立 chunk 存在但**不在 preload 清单里**。

| 闸门 | 命令 | 结果 |
|---|---|---|
| 1 浏览器分段全量 | `node test/verify.mjs --browser-only` | **exit 0，22.2s，104 PASS / 0 FAIL**；真实 IndexedDB 存档兼容计入并通过；无新增失败/跳过（22.2s 与基线 37.9s 不可直接比——基线是与 Node 契约组并发记录的） |
| 2 生产构建按需 autotest | `vite preview --outDir dist --host 127.0.0.1` + `?autotest=1&world=natural&fresh=1&seed=1337` | **exit 0，11.97s，104 PASS / 0 FAIL**；preload 4+1 条且无 autotest chunk；CDP 抓到运行时 `GET /assets/autotest-W-ot4gQj.js` → 200（证明是 `import()` 拉起）；`rendererState=ready`、`webgpu=true`、无 `#errtrap` |

闸门 2 首次探测 BLOCKED：`vite preview` 默认只绑 `localhost(::1)`，探针连 `127.0.0.1` 被拒；驱动侧显式
`--host 127.0.0.1` 后通过 —— 是探针口径问题，不是产品缺陷，记录备查。

结论：**新 dist + 当前工作树可以进合并点**。纯 Node 契约/工具分段未在本轮收口回归内覆盖（沿用既有基线）。

## 10. 交给正式离线采集的样本

1. 端到端首帧：静默窗口、pre/post 各 5 轮、取中位与 p90（`tools/boot_attrib_probe.mjs --dist <dir> --rounds 5`）。
2. 若采纳第 4 节决策：延迟引入后的「菜单可见时间」与「点开始到可玩」两段分别计时。
3. 其余（内存残差、未命名 RT、奇观物理回放、存档失败注入）见 `docs/round-2026-12-06/A/offline-plan.md` §7 —— 已按域汇总。

