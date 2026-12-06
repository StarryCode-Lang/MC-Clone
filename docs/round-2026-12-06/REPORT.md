# Minecraft Clone · 2026-12-06 短跑轮报告

> 机器：Windows 11 + PowerShell 7.6.4，4C8T，Node v22.23.2，Chrome（`resolveSpawnableBrowser`）。
> 基线：`c3cfa18`（上一轮全部数字的基点）。本轮所有计时都是**同一台机器**，但期间有子 Agent
> 与本机 MCP 进程占用 CPU，样本噪声已在表里用区间/多次样本标出；8 小时正式计时必须在独占窗口重做。

## 0. 一句话结论

验证链路从「跑不过」变成「跑得过且快」：浏览器全量 104 用例 + 真实 IndexedDB 从**失败**恢复到
**绿**，全量回归 93s → **54.0s（中位，−42%）**，冷缓存 87.0s 也绿；断点续跑编排器重写并用四条路径
实测通过；性能探针改成了「边跑边落盘」，`mn` 与 `APPLY_PER_FRAME` 两个旋钮的独立性用短实验证实。
**24 格矩阵、20 分钟长跑、堆快照、切档资源、奇观浏览器回放仍未执行**——它们需要离线独占窗口。

---

## 1. 基线与提交

| 项 | 值 |
|---|---|
| 起点 HEAD | `c3cfa18`（`docs(round): fix section numbering`），工作树干净 |
| 本轮提交 | `e2c177e` 分片调试端口独占 + 分片数按实测降为 1<br>`b9c9c93` 存档探针就绪信号 + 两趟并行；时序下限契约串行收尾<br>`e6cb03c` 离线编排器 + 分片标定工具<br>`227908c` 探针采样流式落盘 + `?apply=N`<br>`e648931` 编排器 `--key=value` 与 census 产物路径 |
| 结束 HEAD | 本报告所在提交（`git log -1`），源码改动仅 `src/save.ts`（就绪信号）、`src/mesher.ts`（`?apply` 覆盖，默认仍 4） |
| 工作树 | 干净 |

每项修复的证据在本报告对应章节给出，原始日志在 `test/artifacts/perf/` 与
`test/artifacts/offline-runs/2026*`。

---

## 2. 验证提速（P0）

### 2.1 修前到底坏在哪：两个真实缺陷

**(a) 浏览器全量分片互相串页。** `run_autotest.mjs` 的 CDP 路径用 `pickPort(9440)`
（探测→关闭→返回），4 个分片并发探测会拿到同一端口。后起的 Chrome 绑不上，但它的 CDP 客户端
仍然连上先起的那个——四个分片读到**同一页输出、同一段用例**。实测四个 shard 日志都报 `seg1`、
`TIMING total=12969ms` 逐毫秒相同，父进程按并集校验只报「缺少用例 76」，根因完全看不见。
修：`claimPort` 独占登记 + 目标页 URL 的 `shard` 身份校验 + verify 侧校验分片自报编号。

**(b) 存档兼容探针在存档层就绪前开库。** 探针等的是 `__mcSaveStats`，那是模块加载时就存在的全局；
`initSave()` 可能还没完成，此时 `db=null`、`loadGame()` 返回 null。与 4 个 autotest 分片并发时
实测 **12 项失败**，单独跑全绿。修：`save.ts` 在 `initSave` 结束时写 `__mcSaveReady`（true/false），
探针等它；探针自己幂等补建 `slots/backups`，消除两个 `open` 抢建库的竞态。

**(c) 顺带暴露的稳定性问题（冷缓存才会撞）。** `batchd` 的「100 块 codec 往返 < 3s」是绝对秒数下限，
与 5 组契约 + 6 路 Chrome 抢核时实测跑到 **16.2s**，整组失败并短路同组 21 条与后续组。
修：全量档把含时序下限的两组（`batchd`、`r27_r37_families`）挪到主池之后**串行**收尾，
阈值一个没动；`--node-only` 档保持原排布（不额外付串行成本）。

### 2.2 分片数：本机结论是「不要分片」

`tools/autotest_shard_bench.mjs`，同一套 104 用例、quiet 机器、各 2 轮：

| 分片数 | 墙钟中位 | 每轮并集 |
|---|---|---|
| 1 | **20.6s** | 104/104 |
| 2 | 26.1s | 104/104 |
| 4 | 28.8s | 104/104 |

4 分片「各自页内 3.7~5.5s」只在独占核时成立；4 个 Chrome 同时跑时每个都被饿到 28s 级。
verify 里还叠加 2 个存档兼容 Chrome 与契约组：4 分片整段实测 43.3s，单分片 28.6s。
因此 `AUTOTEST_SHARDS` 默认 4→1，保留 `MCC_AUTOTEST_SHARDS` 给独占机器复标。

### 2.3 前后对比（本机，同命令）

| 口径 | 命令 | 修前 | 修后 | 样本 |
|---|---|---|---|---|
| 日常快验（14 项） | `node test/verify.mjs --quick` | 7.0s | **5.8 / 7.2s** | 1 / 2 |
| 纯 Node（115 项） | `node test/verify.mjs --node-only` | 16.8s | **15.8s** | 1 / 3 |
| 浏览器分段（104 + 存档） | `node test/verify.mjs --browser-only` | FAIL（autotest 43.3 + 存档 125s）；12-05 记录 93s | **37.9s PASS** | 2 |
| 全量回归（116 项） | `node test/verify.mjs` | FAIL | **52.5 / 55.0 / 54.0s，中位 54.0s** | 3 |
| 冷缓存全量 | 删 `contract-bundle-cache`/`parity-cache`/`tsbuildinfo`/`dist` 后全量 | FAIL（batchd 16.2s 超限） | **87.0s PASS** | 1 |
| 源码改动后全量 | 改 `src/mesher.ts` 后全量 | — | **78.4s PASS** | 1 |

**覆盖率差异**：quick 14 项（变更闭包选例）；node-only 115 项（typecheck + 79 契约 + 结构奇偶 + 纯 Node 工具）；
全量 116 项（node 分段 + 浏览器 autotest 104 条 + 存档兼容 3 组）。
「全量减少 42%」对照的是 12-05 记录的 93s 与今日 54.0s 中位；两者用例集相同（104 条浏览器 + 115 条 Node），
但 12-05 那 93s 是浏览器分段单项、未含契约，因此更保守的读法是：**浏览器分段 93→37.9s（−59%）**，
**全量口径 FAIL→54.0s**。

### 2.4 墙钟分解（实测，非估算）

| 段 | 时间 | 来源 |
|---|---|---|
| 生产构建 | 1.5s（warm）；冷 5-6s | 编排器 `build` 步 |
| typecheck | 14.8s（增量，tsbuildinfo 热） | verify 日志 |
| 契约组（5 组并行） | 各 32.4-36.9s，make-span ≈ 主池 | verify 日志 |
| 时序下限契约（串行收尾） | 7.9s | `[verify] 时序下限契约` |
| 浏览器 autotest 页 | 20.2-23.3s（boot ≈3s + 用例 ≈17s） | verify 日志 |
| 存档兼容 | 27.7s 单独 / 37.9-51.8s 并发（boot 7.3+7.3s，探针 0.8+8.2s） | `[compat]` 日志 |
| 截图/落盘 | verify 不产截图（在深层档 render_audit 里）；产物 < 2 MB | — |

原先的浪费点：重复 `vite build`（每个分片各建一次 dist）、重复 Chrome 冷启、存档兼容两趟串行
（55.0→27.7s）、4 分片在 4 核上互相饿死（−8s）、固定等待（`needsSettle` 只在多分片时触发，单分片没有）。

---

## 3. 断点续跑与离线编排（P0）

### 3.1 上一轮为什么「11 步全失败」

`test/artifacts/offline-runs/20261205-221230-c3cfa18-28688/steps.csv` 里 11 行全是 `failed`、
`exitCode` 为空、`reason` 只有 `exit `；但同目录日志显示 build `✓ built in 609ms`、Node 验证
115 项通过、WASM 重建哈希一致、普查与结构审计都写了产物。**空退出码被当成失败**，浏览器前置判死，
后面的全量、长跑、堆快照、24 格矩阵、A/B 一个都没跑。

### 3.2 新编排器 `tools/offline_run.mjs`

状态语义分开，不再混写：

| 状态 | 判据 |
|---|---|
| PASS | 退出码 0 **且** 产物校验（存在/非空/JSON 可解析）**且** 日志标记 |
| FAIL | 退出码非 0，或退出码 0 但产物/标记不成立 |
| TIMEOUT | 到本步硬超时被收（进程树一起收） |
| BLOCKED | 前置不成立（浏览器预检失败 / `MCC_NO_GPU=1` / 依赖步骤未 PASS） |
| NOT_RUN | 预算装不下或收到中断，没启动 |
| REUSED | 上轮 PASS 且身份（HEAD + src 快照 + 依赖锁 + 脚本内容 + 参数 + 产物完整性）完全一致 |
| UNKNOWN | 退出码为空、非超时非信号——单列，不冒充失败 |

预算规则：`剩余 < 本步预计` 直接 `NOT_RUN`，硬超时同时受剩余预算约束（上一版按「剩 1min 也先起」
把 78 分钟的矩阵拉起来了，已修）。

### 3.3 四条路径实测（Windows PowerShell）

| 路径 | 证据 | 结果 |
|---|---|---|
| 成功 | `offline_run.mjs self-test`：8 类 10 项断言 | 全 PASS（退出码 0 + 产物有效） |
| 非零退出 | self-test 的 `fail.mjs`（exit 3）；真实 `verify-browser` 在修复前 `exit 1` | FAIL，退出码 3/1 被保留，日志落盘 |
| 超时/中断 | self-test 的 `hang.mjs`（2s 超时）；真实探针 50s 被杀 | TIMEOUT / 进程被杀后 JSONL 仍有 4 条样本 |
| 恢复复用 | `run --hours=0.045` → `run --resume --hours=0.045` | 首轮 PASS 4 / NOT_RUN 8；续跑 **REUSED 4** / NOT_RUN 8 |

身份失效三项（self-test 覆盖）：改参数→指纹变；截断 JSON 产物→判无效；改脚本内容→指纹变。
源码失效是实测撞到的：本轮改 `src/save.ts` 后契约包缓存整体重建（`batchd` 从 3s 内变成 16.2s）。

### 3.4 真实步骤耗时（`20261206-060334-227908c-36244`）

| 步骤 | 状态 | 墙钟 |
|---|---|---|
| build | PASS | 1.5s |
| verify-node | PASS | 15.6s |
| browser-preflight | PASS | 0.09s |
| verify-browser | PASS | 38.4s |
| idb-save-compat | PASS | 36.3s |
| render-resources | PASS | 25.2s |

稳定产物目录：`test/artifacts/offline-runs/<stamp>-<head7>-<pid>/`，`latest.txt` 指向最新；
每步 `logs/NN-<step>.out.log|.err.log`，汇总 `steps.csv` + `summary.md|json` + 追加式 `steps.jsonl`。

---

## 4. P1：本轮推进到的游戏问题

### 4.1 FND-B-010 探针持续落盘（已修，已验证）

`long_exploration_probe.mjs` 原来只在内存里攒 `samples`，末尾 assert 失败或超时被收就全丢。
现在每个采样点立刻 append 到 `test/artifacts/long-exploration.samples.jsonl`（同步写），
失败另写 `.partial.json`（含断在第几个样本 + 原始异常）。

分项口径（同位置、同等待、同 GC）：

| 类别 | 字段 | 实测（1 分钟压缩、2.5s/传送） |
|---|---|---|
| JS 堆 | `memory.used` | 475→584 MB |
| WASM/ArrayBuffer | `wasmBytes`（`WebAssembly.Memory.buffer`） | 38.8 MiB 恒定 |
| GPU 资源 | `textures` / `geometries` | 18 恒定 / 42→61 |
| 流送 | `stream.stats.transferBytes`、`replyBytesByType` | 809 MB→1.17 GB；gen 回包 2.2→4.3 GB |

**未被覆盖**：worker 堆主线程读不到（`stream.workerInflight`/`meshPool` 只能间接反映），
需要 worker 侧采样器；GPU 侧只有 three.js 计数，没有 `GPUBuffer` 字节数。
这两项写进了探针注释，长跑阈值仍保留原 +320 MiB。

### 4.2 `mn` 与 `APPLY_PER_FRAME` 独立性（短实验，诊断口径）

`APPLY_PER_FRAME` 原来是硬编码 4，本轮加 `?apply=N` 只供 A/B（默认不变）。压缩跑（1 分钟、
2.5s/传送，**不是真实操作速度**），每项固定另一项：

| 试验 | applyN/窗口 | meshRedundant | 9×9 缺口 | gen dispatches |
|---|---|---|---|---|
| `?apply=1` | 420-546 | 764-1292 | — | 7.3k-11.1k |
| `?apply=12` | 623-907 | 1476-2137 | — | 8.5k-14.0k |
| `?mn=1` | 656-723 | — | 47/30/56 | 7.3k-10.7k |
| `?mn=8` | 1069-1300 | — | 0/0/0/1 | 10.2k-16.4k |

读法：`mn` 改的是一帧派发多少建网任务（缺口闭合、派发量 +40%），`apply` 改的是一帧落地多少回包
（applyN 上升但冗余重建翻倍）；两者经 backlog gate 有耦合（apply 大了会多派发），但旋钮本身独立生效。
**真实位移速度、外圈追平时间、创造极速手操未测**，结论只到「两个旋钮独立可调，且提高落地上限不划算」。

### 4.3 D 域：aurelian 被证伪，j2/j3/O8 稳定复现

子 Agent 纯 Node 复核（无 GPU），详见 `docs/round-2026-12-06/D/`：

- **aurelian a1/a2「不可达」是探针锚点落位偏差**：真实步行层 y=358，甲板→城邦平台 A* 可达
  （6/9/17 节点，0 升降 0 跳）；旧锚点 15552/19000 落在内环壁/塔冠薄壳上，不是步面。
  应从「真缺陷候选」降级为取证口径缺陷，改 `tools/civ_walk.mjs` 的 waypoint，**不改几何**。
- j2 部分复现（A* 83 格与上轮逐项一致，直连线缺 1-2 格过渡平台的前提仍在）；j3 复现（不可达 10800）；
  m2 部分复现（自建探针不可达 28188，stock 脚本白名单不含 m2）；O8 十二点逐点复现。
- `WORLDGEN_VERSION` 41→42 协议核对完成但**未实施**：6 项触发门槛里「物理回放证明修前不通」不成立。

### 4.4 渲染资源与切档（未做）

`render-resources` 步本轮 PASS（25.2s），日志给出 `cycleGrowth={"textures":24,"geometries":12}`，
但 FND-C-009 的纹理增长归因（创建代次/销毁路径）**没有推进**：需要 GPU 独占窗口做单变量开关
+ 同机位画质对照，本轮全部时间给了验证提速。

---

## 5. 长测任务清单（供下一条离线指令直接采用）

统一入口：`node tools/offline_run.mjs run --hours=8`；中断后 `--resume` 复用已 PASS 步骤。
所有步骤的 `est` 合计 **159 分钟**（不含缓冲）。

| 任务 | CLI 与关键参数 | 预计 | 磁盘/内存 | 依赖 | 成功判据 | 结果路径 | 中断恢复 |
|---|---|---|---|---|---|---|---|
| 浏览器回归 | `node test/verify.mjs --browser-only` | 4 min | <10 MB | dist、Chrome | `VERIFY PASS`；104 用例并集完整 | `test/artifacts/perf/verify-browseronly*.log` | 整步重跑（无分片复用） |
| 真实 IndexedDB | `node tools/save_compat_test.mjs` | 4 min（单独 28s，并发 38-52s） | <10 MB | vite dev server、Chrome | `SAVE COMPAT ALL PASS` | 同上日志；`[compat] boot/probe` 行 | 整步重跑 |
| 双路线长跑 | `node tools/long_exploration_probe.mjs --minutes=20` | 22 min | 日志 <5 MB | Chrome + GPU | `LONG_EXPLORATION:AUDIT:PASS`（两圈平台期：chunks +1200、geo +160、堆 +320 MiB） | `test/artifacts/long-exploration.json` + `.samples.jsonl` | 半成品在 `.partial.json`；样本可续读但不能续跑 |
| 堆快照 | `node tools/heap_growth_probe.mjs --minutes 20 --out test/artifacts/perf/heap` | 25 min | 两份 `.heapsnapshot`（大小未归档，需本轮记录） | Chrome + GPU | 两份快照可 diff，构造器计数不单调增长 | `test/artifacts/perf/heap/heap-a|b.heapsnapshot` | 重跑（快照不可续） |
| 切档资源 | `node test/c_render_evidence.mjs` | 5 min | 4 张截图 + JSON | Chrome + GPU | `[C] evidence done`；`cycleGrowth` 与基线对比 | `test/artifacts/round-2026-12-05/C` | 整步重跑 |
| 24 格 × 3 轮矩阵 | `node tools/perf_matrix_run.mjs --rounds=3` | 78 min | 24×(3 轮) JSON + 截图，约 100-300 MB | Chrome + GPU，2560×1440 CDP 仿真 | 每格 3 轮中位 + p99；失败格不静默 | `test/artifacts/perf-matrix/` | 按格续跑（已有 `--resume` 语义需核对） |
| A/B：`mn` | `perf_visual_quality.mjs … --mn 1`（对照无 `--mn`） | 12 min/侧 | 视频 + JSON | Chrome + GPU | 同机位、同用例，只看 mn 一项 | `test/artifacts/perf/ab-mn*.json` | 整步重跑 |
| A/B：`apply` | 同上加 `?apply=1` / `?apply=12`（`--extra-query`） | 12 min/侧 | 同上 | 同上 | 只看 apply 一项；记录 applyN/meshRedundant | `test/artifacts/perf/ab-apply*.json` | 整步重跑 |
| 奇观路线 | `node tools/civ_walk.mjs --mode=segments --kinds=jovian,mycelia` + O8 九站取证 | 8 min | <20 MB | Chrome（物理回放） | j2/j3/m2 物理三态与网格结论一致；O8 定性 | `test/artifacts/round-2026-12-06/D/` | 按族重跑 |

**已有证据可复用**：build、verify-node、普查、结构审计、WASM 哈希（`20261205-221230` 目录，同 HEAD 基线）。
**需离线补跑**：上表全部 9 项；其中浏览器回归 + IndexedDB 本轮已在本机短跑绿，但仍应进 8h 轮做一次正式记录。
**需正式硬件验收**：24 格矩阵、A/B 两侧、切档资源（这三项的数字只在目标显示器/GPU 上才有意义）。

---

## 6. 8 小时调度（建议次序）

| 序 | 内容 | 预算 | 理由 |
|---|---|---|---|
| 1 | build + verify-node + browser-preflight + 浏览器回归 + IndexedDB | 15 min | 先把「门」立住，失败立刻停 |
| 2 | 双路线长跑 20 min | 25 min | 最贵的平台期证据，越早跑越能发现问题 |
| 3 | 堆快照 a/b | 25 min | 与长跑同一路线，串行不抢 GPU |
| 4 | 切档资源 + 奇观浏览器回放 | 15 min | 都要 GPU + 浏览器，放在同一窗口 |
| 5 | `mn` A/B 两侧 | 25 min | 同机位对照，必须独占 |
| 6 | `apply` A/B 两侧 | 25 min | 同上 |
| 7 | 24 格 × 3 轮矩阵 | 80 min | 最长、最可切分，放最后；预算不足时保留 3 轮中的第 1 轮原始样本 |
| 8 | 普查 / 结构审计 / 文档汇总 | 20 min | 纯 CPU，可在矩阵跑完后补 |

合计约 230 min，8h 内有 ~4h 缓冲给重跑与失败定位。预算不足时的保留优先级：
**长跑样本 > 堆快照 a > 矩阵第 1 轮 > A/B 单侧 > 切档截图**。

---

## 7. 没做到的、以及别把它当成结论的部分

1. 24 格矩阵、20 分钟长跑、堆快照、切档资源**一次都没跑**；所有 GPU 数字要么是历史值，要么是压缩口径。
2. `mn` / `apply` 的 A/B 是 **2.5s 传送的压缩跑**，只能说明旋钮独立生效，不能说明「位移速度 / 外圈追平」。
3. 4C8T 上的分片结论不要外推：换到 8 核以上，2/4 分片可能重新划算，用 `autotest_shard_bench.mjs` 复标。
4. 计时样本受同机子 Agent 与 MCP 进程影响，全量 52.5/54.0/55.0 的离散度约 ±5%；正式数字请在独占窗口重测。
5. `FND-C-009` 纹理增长、`mn` 默认值、`APPLY_PER_FRAME` 默认值**都没有改**——等配对实测与长跑支持。
6. 存档兼容两趟并行后，两个 origin 各自一份 IndexedDB；如果以后要测「跨 origin 一致性」，这个并行会掩盖问题。


