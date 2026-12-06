# A 域 · 8 小时离线采集计划（2026-12-06 修订版）

> 编排器：`tools/offline_run.mjs`；基线 HEAD `008146f`（工作树有未提交改动，身份指纹含 src 快照与锁文件）。
> 机器：Windows 11，PowerShell 7.6.4，Node v22.23.2，4C8T，Chrome 由 `test/browser_path.mjs` 真跑探测解析。
> 本计划相对 `docs/round-2026-12-06/REPORT.md` 第 5/6 节修订；**所有 GPU 正式数字仍需独占窗口重测**，本轮只做接线、最小复现与秒/分钟级诊断。

## 1. 相对 REPORT §5/§6 的变化

| 维度 | REPORT 旧口径 | 本轮修订 |
|---|---|---|
| A/B 旋钮传参 | ab-mn 用 `--mn 1`；apply 靠 `--extra-query ?apply=` | 两侧统一走探针契约 `--query "k=v"`：`--query mn=1` / `--query apply=1`（同名 key 覆盖内置默认，含 `?drs=0`） |
| A/B 产物路径 | `--out` 写成 `ab-mn1.json` 文件路径；日志混在 `test/artifacts/perf/` | `--out` 视为**目录**，两侧各自独立子目录：`A/ab-mn1`、`A/ab-apply1`，不与矩阵/堆快照/证据互覆 |
| A/B 成功判据 | 旧 marker `'PERF'`（探针从不输出该串，永不命中） | 三件套：**退出码 0 + `result.json` 可解析 + 日志存在含目标旋钮的 `PAGE_URL` 行**；末行标记改用 `PERF_RESULT` |
| 步骤覆盖 | §5 只有 `ab-mn`；apply 写在备注 | 新增独立步骤 `ab-apply`（`--query apply=1`，独立目录 `A/ab-apply1`） |
| 矩阵收尾 | 缺格/失败只记 `progress.failed`，进程仍 exit 0 | `perf_matrix_run.mjs` 收尾闸门：任一计划格缺产物/失败 → **非零退出**，并逐格列出「失败 / 缺产物」 |
| 复用身份 | HEAD + src + 锁 + 脚本 + 参数 + 产物完整性 | 指纹另纳入**产物清单**与**编排器自身内容**；上轮 `FAIL/UNKNOWN/BLOCKED/NOT_RUN` 一律不复用，即使产物看起来在 |
| 中断回收 | 信号只置标志位，在途子进程不主动收 | SIGINT/SIGTERM 立即 `taskkill /PID /T /F` 收掉在途进程树；在途 Promise 收口；日志与追加式 `steps.jsonl` 保留，不删半成品 |
| 端口避让 | 探针默认 8792（本轮禁用段） | ab-mn `8781 / 9441`，ab-apply `8782 / 9442`；不占 8765 / 8791 / 8792；矩阵沿用 8796 / 9466 |
| 预计合计 | §5 表内 est 合计 159 min | 注册表 est 合计 **171 min**（含新增 ab-apply 12 min；口径修正后以 `plan` 输出为准） |

## 2. 步骤清单（与 `node tools/offline_run.mjs plan` 输出一致）

| # | 步骤 | CLI 与关键参数 | est | 超时 | 依赖 | 成功判据 | 产物路径 | 中断恢复 |
|---|---|---|---:|---:|---|---|---|---|
| 1 | build | `node node_modules/vite/bin/vite.js build` | 1 | 10 | - | 退出 0 + `dist/index.html` 存在 + 日志 `built in` | `dist/` | 整步重跑 |
| 2 | verify-node | `node test/verify.mjs --node-only` | 2 | 25 | - | `VERIFY PASS`（115 项：typecheck + 契约 + 结构奇偶 + 纯 Node 工具） | verify 日志 | 整步重跑 |
| 3 | browser-preflight | `browser_path.resolveSpawnableBrowser()` | 1 | 5 | - | 日志 `BROWSER:`；失败则所有浏览器步 BLOCKED | 预检日志 | 整步重跑 |
| 4 | verify-browser | `node test/verify.mjs --browser-only` | 4 | 40 | browser | `VERIFY PASS`；104 用例并集完整 | verify 浏览器日志 | 整步重跑 |
| 5 | idb-save-compat | `node tools/save_compat_test.mjs` | 4 | 40 | browser | `SAVE COMPAT ALL PASS` | 兼容探针日志 | 整步重跑 |
| 6 | render-resources | `node test/c_render_evidence.mjs` | 5 | 30 | browser+gpu | `[C] evidence done`；cycleGrowth 计数 | 证据目录 | 整步重跑 |
| 7 | matrix | `node tools/perf_matrix_run.mjs --rounds=3` | 78 | 110 | browser+gpu | `[matrix] 本轮结束`；缺格/失败由运行器非零退出并列名 | `test/artifacts/perf-matrix/runs/<runId>/` | 按格续跑（轮次级复用校验） |
| 8 | ab-mn | `node tools/perf_visual_quality.mjs --world natural --gamemode creative --qualities 0 --modes fly --query mn=1 --ms 30000 --warm-ms 12000 --width 2560 --height 1440 --port 8781 --debug-port 9441 --out test/artifacts/round-2026-12-06/A/ab-mn1` | 12 | 25 | browser+gpu | 退出 0 + `result.json` 可解析 + `PAGE_URL` 行含 `mn=1` + `PERF_RESULT ok=1` | `A/ab-mn1/result.json`、`results.json`、截图 | 整步重跑 |
| 9 | ab-apply | 同上，`--query apply=1`，`--port 8782 --debug-port 9442 --out …/A/ab-apply1` | 12 | 25 | browser+gpu | 退出 0 + `result.json` 可解析 + `PAGE_URL` 行含 `apply=1` + `PERF_RESULT ok=1` | `A/ab-apply1/result.json`、`results.json`、截图 | 整步重跑 |
| 10 | long-20m | `node tools/long_exploration_probe.mjs --minutes=20` | 22 | 32 | browser+gpu | `LONG_EXPLORATION:AUDIT:PASS`；两圈平台期阈值 | `long-exploration.json` + `.samples.jsonl`；半成品 `.partial.json` | 样本可续读，不可续跑 |
| 11 | heap-snapshot | `node tools/heap_growth_probe.mjs --minutes 20 --out test/artifacts/perf/heap` | 25 | 40 | browser+gpu | 两份快照可 diff，构造器计数不单调增长 | `perf/heap/heap-a|b.heapsnapshot` | 重跑（快照不可续） |
| 12 | wonder-census | `node tools/wonder_site_census.mjs` | 2 | 15 | - | 退出 0 + 普查 JSON 可解析 + 日志 `wrote` | `test/artifacts/wonder-site-census.json` | 整步重跑 |
| 13 | structure-audit | `node tools/structure_instance_audit.mjs --world natural --seed 1337 --out test/artifacts/structures-audit/instance-natural-1337.json` | 3 | 20 | - | 退出 0 + 审计 JSON 可解析 + 日志 `audit` | `structures-audit/…json` | 整步重跑 |

> 步骤 8/9 是**单变量接线证明**：只证明 `--query` 旋钮真的落到页面 URL（`PAGE_URL` 可核），不是性能结论；位移速度、外圈追平、2K@90 达标口径属于正式离线独占窗口的 A/B 采集。

## 3. 启动与恢复

### 待用户启动（正式 8h 采集）

```powershell
cd "C:\Users\Saturn\Desktop\Minecraft Clone"
node tools/offline_run.mjs run --hours=8
```

### 中断 / 退出后续跑

续跑最近一次运行；已 PASS 且身份一致的步骤记 `REUSED`，未跑完的按预算与前置条件重估：

```powershell
cd "C:\Users\Saturn\Desktop\Minecraft Clone"
node tools/offline_run.mjs run --resume --hours=8
```

指定历史目录续跑：

```powershell
node tools/offline_run.mjs run --resume="test\artifacts\offline-runs\<stamp>-<head7>-<pid>" --hours=8
```

### 查看最近一次状态

```powershell
node tools/offline_run.mjs status
```

### 中断语义

- 收到 `Ctrl+C` / `SIGTERM`：在步子进程树立即被收（Windows `taskkill /T /F`）；后续未启动步骤记 `NOT_RUN`，不强行拉起。
- 已落盘的每步 `.out.log/.err.log`、追加式 `steps.jsonl`、`steps.csv`、`summary.md/json` 全部保留；探针半成品（如 `.partial.json`、部分 `results.jsonl`）不删除。
- 端口登记锁由 harness 60s 陈旧回收规则兜底；编排器自身不持跨步锁。

## 4. 调度次序（沿用 REPORT §6，按本轮闸门微调）

| 序 | 内容 | 预算 | 理由 |
|---|---|---:|---|
| 1 | build + verify-node + browser-preflight + 浏览器回归 + IndexedDB | 15 min | 先立门，失败立刻停 |
| 2 | 双路线长跑 20 min | 25 min | 最贵的平台期证据，越早跑越能暴露问题 |
| 3 | 堆快照 a/b | 25 min | 与长跑同路线，串行不抢 GPU |
| 4 | 切档资源 + 奇观浏览器回放 | 15 min | 都要 GPU + 浏览器，同一窗口串行 |
| 5 | `mn` A/B 两侧（正式采集口径） | 25 min | 同机位对照，必须独占 |
| 6 | `apply` A/B 两侧（正式采集口径） | 25 min | 同上 |
| 7 | 24 格 × 3 轮矩阵 | 80 min | 最长最可切分，放最后；预算不足保留第 1 轮原始样本 |
| 8 | 普查 / 结构审计 / 文档汇总 | 20 min | 纯 CPU，矩阵后补 |

预算不足时的保留优先级：**长跑样本 > 堆快照 a > 矩阵第 1 轮 > A/B 单侧 > 切档截图**。

## 5. 本轮（2026-12-06 短跑轮）明确未执行

- 8 小时长测、20 分钟长跑、堆快照 a/b 对、30 轮切档、24 格完整矩阵、多轮 A/B：**均未跑**。
- ab-mn1 / ab-apply1 的 3s 极小样本仅用于接线证明；其中 fps/p50Ms 是压缩口径，不得外推为性能结论。
- 4C8T 分片结论不外推到 8 核以上机器；正式 GPU 数字须在独占窗口重测。

## 6. 计划可解析 / 恢复验证证据

| 验证项 | 命令 | 结果 | 落盘证据 |
|---|---|---|---|
| 计划解析 | `node tools/offline_run.mjs plan` | exit 0；13 步，est 合计 171 min | `test/artifacts/round-2026-12-06/A/plan/plan.json` |
| 最近状态读取 | `node tools/offline_run.mjs status` | exit 0；正确读出历史 REUSED / NOT_RUN | `test/artifacts/round-2026-12-06/A/plan/status-latest.json` |
| 自测四路径 + 复用/产物/PAGE_URL 断言 | `node tools/offline_run.mjs self-test` | exit 0；18 项全 PASS | `test/artifacts/perf/offline-selftest.json` |
| 最小验证闸门 | `node test/verify.mjs --quick` | exit 0；`VERIFY PASS` 14 项 | `test/artifacts/round-2026-12-06/A/verify-gate/quick.log`、`exit.txt` |

---

## 7. 各域本轮新登记的正式采集条目（主控合并，2026-12-06 收口时追加）

本节的条目是本轮 5 个域「查到了但取不到证」的悬空项，**必须在 8h 独占窗口跑**，
不要在本轮或下一轮开发期用短样本替代。

### 7.1 已在收口回归中关闭（无需进 8h 计划）

| 项 | 结论 | 证据 |
|---|---|---|
| 新 dist 上 `?autotest=1` 按需加载 | **关闭**：preload 4+1 条、清单无 autotest chunk、运行时 `GET /assets/autotest-W-ot4gQj.js` 200、104 PASS / 0 FAIL | `A/verify-final/dist-autotest.json` |
| 新 dist 上浏览器分段全量回归 | **关闭**：exit 0、104 PASS / 0 FAIL、渐 22.2s（单分段无契约抢核，不与 37.9s 直接比） | `A/verify-final/browser-only.log` |
| WebGL2 后端回退 | **关闭**（功能性）：默认 WebGPU / `?gl2=1` / 移除 `navigator.gpu` 三例均 ready、callsDelta=54、无错误面板 | `C/c-backend.json` + 三张首帧 PNG |

### 7.2 内存与流送（B 域）

| 条目 | 为什么本轮做不了 | 最小有效样本 |
|---|---|---|
| worker 堆采样 | 主线程读不到 worker 的 `performance.memory` / wasm 内存 | 每 worker 的 heap、LRU 条数/缓冲、wasm 内存回传聚合 |
| 主线程其它注册表枚举 | 只测了近景组表；`far_lod lodFarMemo`、`horizon hzGroups/_silCache`、`fluid 队列`、`geology chunkBuckets`、`crops/farms`、`gossip`、`fire_registry`、`chorus`、`frosted_ice`、`fx drops/arrows`、`entities`、`lighting changedChunks`、`ext_registry`、`map 标记` 未枚举 | 每条目的条数 + 字节 |
| 主残差 +566.7 MB 归因 | 近景组表修后仍 181.4→748.1 MB 增长、`retiredGen` 861→13188 单调 | 堆快照 a/b 对 + GPUBuffer 字节 |
| `retiredGen` 清理方案 | 需先测条目字节成本，再评估 TTL/上限，并验证迟到回包围栏 | 单条目成本 + TTL/上限候选的回归 |

### 7.3 渲染资源（C 域）

| 条目 | 为什么本轮做不了 | 最小有效样本 |
|---|---|---|
| +4 对未命名 1600×900 颜色 RT + DepthTexture 的所有权 | 最小样本内身份不足以钉死到具体节点（PassNode 闭包私有） | 30 轮切档 + 四世界 + 探针侧对象引用 hook |
| 真实 GPU adapter 运行中丢失 | headless 只有 SwiftShader，无法制造真实丢失 | 真机拔卡/驱动重置一次 |
| 单项画质改进 A/B | 需同机位、独占 GPU、前后各一轮 | aniso / 曝光 / Bloom / 云层 overdraw 逐项，帧时间 + 同机位图 |

### 7.4 奇观与世界生成（D 域）

| 条目 | 为什么本轮做不了 | 最小有效样本 |
|---|---|---|
| j2 / j3 / m2 / a1 / a2 物理三态回放 | 需要计时窗口下的物理回放，本轮硬约束禁长跑 | 每段一次完整回放 + 落点/垂直缺口 |
| 家族隔离与 stamp 大范围 parity 指纹 | 本轮 5×5 样本窗内 fantasy/natural 25/25 哈希相同（0 差异），覆盖面不足 | 多窗口 + 多 seed 的指纹对 |
| 浏览器 segments 路径 waypoint 复验 | `CHANNELS` 半径/yHint 是前瞻修正，只在离线 A* 验过 | 浏览器实跑一轮 segments |
| O8 站点近景定性截图 | 本轮未复跑 | 十二点逐点截图 |

### 7.5 存档与离线（E 域）

| 条目 | 为什么本轮做不了 | 最小有效样本 |
|---|---|---|
| 备份批次失败注入与旧槽可用性 | 需制造写入中途失败 | 注入失败 → 旧备份可读 |
| 导入半失败回滚（null 快照空态复原） | 同上 | 半失败一次 + 空态复原 |
| 旧版回退后增量存档残留序列 | 需跨版本 | 旧版写入 → 新版读 → 残留序列 |
| dist + SW 离线重载 | 本轮只验了 CDP 断网下的读写 | Service Worker 注册后的离线重载 |
| 真实 profile 存量孤儿只读普查 | 需真实使用过的 profile | 只读普查报告 |
| 轮转指针冷启动代际顺序 | 需冷启动多次 | 代际顺序核验 |

### 7.6 启动与首帧（主控域）

| 条目 | 为什么本轮做不了 | 最小有效样本 |
|---|---|---|
| 启动并行化的端到端首帧收益（秒数） | 本轮窗口内负载持续上升（3 子域 + 2 Chrome + MCP），绝对值不可比；只证明了结构性重叠 | 静默窗口，pre/post 各 5 轮取中位与 p90 |
| 「3D 推到菜单之后」的收益与代价 | 属产品/UX 决策，未动 | 菜单可见时间 + 点开始到可玩时间，两段分别计 |

### 7.7 新增的可复用闸门（建议并入 8h 计划的 #4 之后）

| 闸门 | 命令 | 本轮实测 | 说明 |
|---|---|---|---|
| 存档 Node 纯函数闸门 | `node test/artifacts/round-2026-12-06/E/probes/e_node_gates.mjs` | 28 checks 全 PASS | 秒级，改存档代码后即可跑 |
| 存档浏览器功能探针 | `node test/artifacts/round-2026-12-06/E/probes/e_browser_probe.mjs` | 16 步 + 离线写读全 PASS，端口 9470/9471 | 四槽隔离 / 备份三槽 / 孤儿清理 / 断网读写 |
| 奇观离线 A* 干跑 | `node tools/civ_walk.mjs --dry --kinds <族>` | 全量 1483ms；分族 616–1277ms | 修后不再依赖已被清理的浏览器 JSON |
| 启动归因 | `node tools/boot_attrib_probe.mjs --dist <dir> --rounds 5` | 单轮秒级 | 用作 §7.6 的采样器 |

> 注：以上三个探针目前落在 `test/artifacts/` 下（该目录被 `.gitignore` 忽略），若要长期保留需由主控决定是否移进 `tools/` 并登记进 `verify.mjs`。
