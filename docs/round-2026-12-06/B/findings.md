# B 域 · 启动与流送 — FND-B-010 持有链定位（2026-12-06）

执行域：B（可写：`src/stream.ts` `src/mesh_pool.ts` `src/chunk_group.ts` `src/chunkcodec.ts` `src/frames.ts` `src/cache.ts` `src/far_columns.ts` `src/wasm/*` `tools/gen_cost_probe.mjs`）。
`src/main.ts` 本轮只读。HEAD=`29cbac1`；工作树 21 个上一轮已修改文件原样保留，未 commit/checkout/stash/reset/clean。

## 0. 本轮要回答的问题 + 最小有效样本

**问题**：历史 20 分钟传送诊断第二圈 JS 堆 +559.5 MB（used 475→584 MB；geometries 42→61；stream transferBytes 809 MB→1.17 GB；worker gen 回包 2.2→4.3 GB；wasmBytes 恒 38.8 MiB、textures 恒 18）。本轮定位增长落在哪一类持有链：
- (a) `chunks` Map 内仍持有 `data` 的区块；
- (b) `data` 已释放但 `mesh`/`wmesh` 仍挂着的区块；
- (c) `meshPool` 池内对象；
- (d) worker 回包在途 / 队列积压；
- (e) 纯碎片 / 不可逐块记账的残差。

**最小样本**：16 个大半径圆周传送点（半径 2600 格 ≈ 162 区块，相邻点弦距 ≈ 63 区块，大于 `UNLOAD+8=28` 区块的记录摘除半径），每点固定 4.5 s settle 后采样一次；单探针驱动 + 采样总时长 70–82 s（≤120 s 上限）。dev server + headless Chrome（`?world=natural&fresh=1&rd=16&time=6000&gl2=1&smaa=0`）。只做对象/字节计数，**不做 fps / 帧时间结论**。

## 1. 修前实测（pre-fix，旧闸门；代码 = 上一轮工作树）

样本：`test/artifacts/round-2026-12-06/B/data/holdchain-pre-oldgate.samples.jsonl`（16 条），汇总 `holdchain-pre-oldgate.json`，日志 `logs/pre-oldgate-stdout.log`。

> 闸门偏差（主控 12-06 纠正后保留为已归档样本）：首版探针以 `window.GAME` 为就绪信号，而该标志在 `main.ts:565` 早于 `initWasm/initCache/initSave/loadGame/initStream` 写入；step 1 含启动暖机偏置。step 2–16 为传送后稳态样本，类别计数仍可用。

| 样本点 | heap used | A dataHeld | B freedMesh | C recordOnly | groups | retiredGen | 池 pooled |
|---|---|---|---|---|---|---|---|
| step 1 | 241.2 MB | 389 | 0 | 0 | 22 | 0 | 0 |
| step 8 | 590.0 MB | 460 | 0 | 0 | 276 | 5102 | 257 |
| step 16 | 783.6 MB | 839 | 0 | 0 | **544** | **9561** | 474 |

判读（修前）：
- **(a) `chunks` Map 持 data**：A 类计数随当前视野波动（362–862），data 字节 90.5–215.3 MB，属于当前视野内合法驻留，未观测到 out-of-range 区块 data 未释放。
- **(b) data 已释放但网格仍挂**：16 个采样点 **B=0**。sweep 摘除网格与释放数据的节奏跟得上传送。
- **(c) 网格池**：terrain Mesh 池 0–568（上限 2048，池内只挂空几何）；mesher 几何缓冲池 `acq/hit/rel/drop=0`（worker transferable 路径未走主线程缓冲池）。
- **(d) worker 在途/积压**：`inflightGen ≤ 8`、`meshFlight`/`lightPending`/`meshQueue` 个位数、`meshReplies ≤ 1`；每 worker `_cver ≤ 271`、`_lver ≤ 197`，被 worker 本地 LRU 256 槽封顶。**无队列积压**。
- **两个单调增长结构**：
  1. `chunk_group.groups`：22 → 544（+522），每到访一个 4×4 近景组留一条 Map 条目；
  2. `stream.retiredGen`：0 → 9561（不再返回的区块未回滚的退役代际标记）。
- **未记账残差**（heap − 逐块可累加的 data/light/摘要列/底图/远景点列/网格属性字节）：109.8 → 527.9 MB。

## 2. 修复（一项，最小可释放链）

### 改动文件：`src/chunk_group.ts`（3 个 hunk）

1. **hunk 1（66–85 行）**：`chunkGroupStats()` 增补 `slots / arenaBytes / empty` 三个只读记账字段（探针持有链分类用，不参与调度）。
2. **hunk 2（286–295 行）**：新增 `pruneIfEmpty(g)` —— 地形/水面两态均无槽位、无网格时，从 `groups` Map 摘除条目。旧实现只回收 Mesh 与缓冲，Group 条目和两个空 `slots` Map 永久留在 Map 里；下次该组有区块进入近景时 `getGroup` 按需重建，摘除本身不丢状态。
3. **hunk 3（320 行）**：`syncChunk()` 两个状态分支收尾后调用 `pruneIfEmpty(g)`。

未改动 `stream.ts / mesh_pool.ts / chunkcodec.ts / frames.ts / cache.ts / far_columns.ts / wasm/*`。

### 修后实测（post-fix，修正闸门：`__mcSaveReady === true` 且 `streamReady()`；pool=0 时跳过 worker 等待）

样本：`test/artifacts/round-2026-12-06/B/data/holdchain-post.samples.jsonl`（16 条），汇总 `holdchain-post.json`，日志 `logs/post-stdout.log`。

| 样本点 | heap used | A | B | C | groups | empty | slots | arenaBytes | retiredGen |
|---|---|---|---|---|---|---|---|---|---|
| step 1 | 464.9 MB | 861 | 0 | 0 | 38 | 0 | 596 | 88.9 MB | 861 |
| step 8 | 864.4 MB | 861 | 0 | 0 | 39 | 0 | 427 | 96.0 MB | 6888 |
| step 16 | 1034.4 MB | 861 | 0 | 0 | **39** | **0** | 441 | 73.9 MB | 13188 |

同口径对照判据：
- **组表条目**：修前 22→544（+522，单调）；修后 38→39（+1，跟随当前视野），`empty=0` 全采样点。**空组条目链已闭合**。
- 组缓冲 arenaBytes 73.9–96.0 MB 为当前视野合法驻留（441–596 槽位），不属于泄漏。
- A/B/C 分类结论与修前一致：data 释放与网格摘除无滞后，无孤儿记录。
- **未闭合**：残差 181.4 → 748.1 MB（+566.7 MB）；`retiredGen` 861 → 13188 仍单调。组表摘除没有拉动主残差 → **历史 +559 MB 增长不在近景组条目上**。

## 3. 启动期流送归因（只读 main.ts）

启动链（`main.ts:565–627`）：`installDefaultDebugSurface`（565，`window.GAME`）→ `runDemo`（586）→ `startRenderer`（591，异步 GPU/管线初始化，与存储链并行）→ `initWasm`（593）→ `initCache`（597）→ `initSave`（599）→ `loadGame/applySaveData`（602–618）→ `initStream`（620，`?pool=0` 跳过）→ `runBench`（622）→ `animate`（627）。

`initStream`（`stream.ts:199–225`）：worker 数 `NUM = min(memoryCap, hc-1)`；任一 worker `ready` 即 `stream.ready=true`；全部 `initfail`/超时（3 s 兜底）后 `ready=false`，回退主线程同步 gen/mesh/light；补光兜底计入 `stats.relightFallback`。

本轮实测（dev server，各单次运行，**非 dist 口径**）：
- 默认池：`bootMs=5159`（导航→就绪闸门），`pool.ready=true`、`workers=4`、`relightFallback=1`（step 16 一次），16 次传送审计通过、无未捕获异常。样本 `holdchain-post.json`。
- `?pool=0` 主线程同步路径：`bootMs=7129`、`workers=0`、`ready=false`；4 次传送内主线程生成并网格化（A=392→364，chunk 几何存在），探针审计通过。样本 `holdchain-smoke-pool0.json` / `.samples.jsonl`，日志 `logs/smoke-pool0-stdout.log`。**回退路径本轮实测可用**。

口径限制（交主控决策）：
- `bootMs` 是导航→闸门端到端墙钟，未在 `initStream` 边界打点；dev server 模块编译噪声大，单次运行不能拆分「worker 池启动成本」。`pool0` 的 7129 ms 高于默认池 5159 ms 也不能解读为池化更省——主线程同步生成在启动后段吃墙钟。
- `initfail`/超时回退分支本轮只做代码走查，未注入 worker 失败模拟。
- 启动裁剪决策建议等 dist 口径 `tools/boot_attrib_probe.mjs` 的 milestone（saveReady / renderer_ready / firstFrame）分段数据；本轮不给出裁剪结论，未改 `main.ts`。

## 4. 闸门证据（本轮最小闸门）

- typecheck（独立缓存 `node_modules/.tmp/tsc-B.tsbuildinfo`）：退出码 0，日志 `logs/typecheck-B.log`（空，无错误）。
- 相关契约：`cr02_cache_base` 599 ms PASS、`world_far_read` 244 ms PASS，组 848 ms；日志 `logs/contracts-B.log`。
- 双模式短冒烟：默认池 post 16 步（§2）；`?pool=0` 4 步（§3）。均 `B_HOLDCHAIN:AUDIT:OK`，0 未捕获异常。
- 未跑 `npm run build` / `vite build`；未做 8 h 长测 / 20 min 长跑 / 堆快照 a/b / 30 轮切档 / 24 格矩阵 / 多轮 A/B。

## 5. 仍缺的正式样本（必须进后续 8 h 采集 / 离线计划）

1. **Worker 堆采样（架构性缺口，本轮主线程读不到）**：4 个 worker 各自的 `performance.memory`、本地 LRU cache 条数与缓冲字节、wasm memory 字节，按 N 秒回传主线程聚合。历史回包 2.2→4.3 GB 与 worker 缓存只在 worker 堆内；不采这一层，主残差无法闭合。
2. **主线程其它注册表枚举**（本轮残差 528→748 MB 未记账）：`far_lod.lodFarMemo`、`horizon.hzGroups`/`_silCache`、`fluid.flow`/`waterQ`/`lavaQ`、`geology_registry.chunkBuckets`、`crops`/`farms`、`gossip.records`、`fire_registry.fires`、`chorus.tracked`、`frosted_ice.cells`、`fx.drops`/`arrows`/粒子、`entities.liveMobSet`、`lighting.changedChunks`、`ext_registry.mirrorIdx`、`map.markExplored` 的条数与键/值字节，逐传送点落盘。
3. **堆快照 a/b（仅 8 h 槽位允许）**：N 次传送前后各一份，区分 V8 内部/GC 滞后碎片 vs 仍可达 ArrayBuffer；补 GPUBuffer 字节计数（`renderer.info.memory` 只有 geometries/textures 计数，无 GPU 字节）。
4. **`retiredGen` 清理方案**：先测长跑下单条目字节成本与总量曲线；再评估 TTL/上限回收，并验证退役代际围栏在回收后仍不会让迟到回包复活远景点（`stream.ts:315/578` 的双端删除路径）。本轮未改它。
5. **固定闸门下的 pre-fix 基线**：本轮 pre 样本为旧闸门（`window.GAME`），且纪律禁止 checkout/stash 回退代码；同闸门 pre/post 对照留待下次可从干净提交重跑。

## 6. 逐行审阅记录（B 域可写文件）

| 文件 | 总行数 | 已审阅行段 | 缺口 |
|---|---|---|---|
| `src/stream.ts` | 929 | 1–929 全文：worker 池初始化/派发/gen·mesh·light 回包/版本台账/evict/重试/诊断导出 | worker 堆内部对象不可见（架构性）；Rust/WASM 内核侧未核 |
| `src/mesh_pool.ts` | 64 | 1–64 全文：池上限、acquire/recycle、统计 | — |
| `src/chunk_group.ts` | 339 | 1–339 全文；本轮改动 66–85、286–295、320 | — |
| `src/chunkcodec.ts` | 157 | 1–99 编码；100–157 解码（RLE/palette/v1 兼容/截断校验） | — |
| `src/frames.ts` | 178 | 1–178 全文：帧内容/旋转台账、0.5 s 对账、sprite 池 32 上限、存档钩子 | — |
| `src/cache.ts` | 305 | 1–156 前置；159–305 evict/批写/IDB 清点/解码统计 | — |
| `src/far_columns.ts` | 59 | 1–59 全文：列区间编码与无分配查询 | — |
| `src/wasm/registry.ts` | 13 | 1–13 全文 | — |
| `src/wasm/wasm.ts` | 27 | 1–27 全文：initWasm + JS 回退 | — |
| `src/wasm/worker.ts` | 204 | 1–204 全文：init/gen/mesh/light 协议、LRU 256、evict 回传 | — |
| `src/wasm/kernel.ts` | 164 | 1–60 ABI/校验通读；61–164 视图重建与表初始化段扫读 | 61–164 未逐行 |
| 只读邻接 `src/world.ts` | — | chunks 台账、`chunkEdits`、`dirtyMeshes`、`recentChunkData`（64 上限） | 其余生存逻辑未逐行 |
| 只读邻接 `src/mesher.ts` | — | sweepChunks 873–928、releaseQueue 752、缓冲池 72–118、applyMeshResult 760–830、JS 回退 272–415 | 415–760、929–1165 未逐行 |
| 只读邻接 `src/far_lod.ts` | — | 组摘除 200–290、`lodFarMemo` 45/81 | 组内构建细节未逐行 |
| `src/main.ts` | — | 565–627 启动链只读 | 其余未读 |

未覆盖（非本轮范围）：render.ts / three.js 内部 RenderObject 缓存、GPU GPUBuffer 字节、worker 内部堆、Rust 内核实现。

## 7. 交付清单

1. **改动文件 + 行段**：`src/chunk_group.ts` —— 66–85（统计字段）、286–295（`pruneIfEmpty`）、320（`syncChunk` 调用点）。新增探针：`test/artifacts/round-2026-12-06/B/probes/b_holdchain_probe.mjs`、`probes/compare_holdchain.mjs`。
2. **证据绝对路径**：
   - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\B\data\holdchain-pre-oldgate.samples.jsonl` / `.json`
   - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\B\data\holdchain-post.samples.jsonl` / `.json`
   - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\B\data\holdchain-smoke-pool0.samples.jsonl` / `.json`
   - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\B\logs\pre-oldgate-stdout.log` / `post-stdout.log` / `smoke-pool0-stdout.log` / `typecheck-B.log` / `contracts-B.log`
3. **修前/修后判据**：近景组表条目修前 +522（22→544 单调），修后 +1（38→39，`empty=0`）；A/B/C 分类两轮一致（B=0、C=0）；主残差修后仍 +566.7 MB，未闭合，已登记 §5。
4. **耗时**：pre 驱动 82.1 s；post 驱动 70.4 s；pool=0 冒烟 10.6 s；typecheck 与契约组见 §4 日志；全部探针 ≤120 s。
5. **仍缺正式样本**：见 §5 第 1–5 项（worker 堆、其它注册表枚举、堆快照 a/b + GPU 字节、retiredGen 方案、同闸门 pre 基线）。
6. **共享文件触碰**：无。`main.ts` 只读；`stream.ts` 的 1 行改动为上一轮既有，本轮未编辑；除 `chunk_group.ts` 外无 `src/` 改动。
