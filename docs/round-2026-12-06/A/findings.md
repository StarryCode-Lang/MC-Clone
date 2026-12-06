# A 域 findings · 验证与编排（2026-12-06）

> 基线 HEAD `008146f`；Node v22.23.2；PowerShell 7.6.4；Windows 11 / 4C8T。
> 本轮范围：把「发现问题→改代码→拿到有效证据」的墙钟压下来，靠去掉重复执行、空等、假通过与资源互抢，不降覆盖。
> 记录口径：每个结论给绝对路径；每项改动给修前/修后最小判据；耗时只记关键数字；审阅按真实行数。

## 1. 改动文件与行段

### 1.1 `tools/offline_run.mjs`（473 行，全量审阅 1–473）

| 位置 | 改动 |
|---|---|
| L112–115 | `matrix` 步标记由 `'MATRIX'`（探针从不输出）改为 `'[matrix] 本轮结束'`；备注注明缺格/失败由矩阵运行器非零退出 |
| L119–128 | `ab-mn` 改走探针契约：`--query mn=1`；`--out` 指向独立目录 `test/artifacts/round-2026-12-06/A/ab-mn1`；声明 `outputs: […/result.json]`；标记 `PERF_RESULT`；新增 `pageUrlQuery: 'mn=1'`；端口 8781 / 9441 |
| L129–139 | 新增 `ab-apply` 步：`--query apply=1`；独立目录 `A/ab-apply1`；`result.json` + `PERF_RESULT` + `pageUrlQuery: 'apply=1'`；端口 8782 / 9442 |
| L182–189 | 新增 `killTree(child)`：Windows `taskkill /PID /T /F` 连子进程树收掉，兜底 `child.kill()` |
| L192–199 | 新增纯函数 `checkPageUrlQuery(step, text)`：无 `PAGE_URL` 行 → 失败；行内无目标旋钮 → 失败；命中 → `''`。可直接单测 |
| L201–232 | `runStep` 接入 `childHolder`：spawn 后登记在途子进程，`close` 时清空；PASS 判据链改为 退出码 → 产物校验 → marker → PAGE_URL 旋钮 |
| L263–275 | `stepFingerprint` 纳入产物清单 `outputs` 与编排器自身 `import.meta.url` 哈希；脚本内容哈希保留 |
| L277–279 | 抽出 `isReusable(step, prior, fp)`：仅上轮 `PASS` + 指纹一致 + 产物完好才复用；`FAIL/UNKNOWN/BLOCKED/NOT_RUN` 一律不复用 |
| L309–314 | 信号处理：`childHolder` 跟踪在途进程；SIGINT/SIGTERM 立即 `killTree`，未启动步骤记 `NOT_RUN`，日志与追加 JSONL 保留 |
| L366 | 主循环 `runStep` 传入 `childHolder` |
| L437–493 | self-test 断言由 10 项扩到 **18 项**：缺失产物、空产物、截断 JSON、exit 0 缺产物端到端 FAIL、参数变更失效、脚本变更失效、上轮 FAIL 不复用、PAGE_URL 缺行/无旋钮/命中三态 |

### 1.2 `tools/perf_matrix_run.mjs`（474 行，全量审阅 1–510）

| 位置 | 改动 |
|---|---|
| L470–482 | 收尾闸门：按 `plannedKeys` 逐格核对产物文件可解析且 `rounds.length > 0`；`progress.failed` 计入失败格 |
| L483–491 | 有失败/缺格时 `console.error` 逐格列出「失败: <key> — 原因」「缺产物: <key>」 |
| L497–498 | manifest 写入 `completed` 计数与 `incomplete: badKeys` |
| L509–510 | `process.exit(badKeys.length ? 1 : 0)`：部分完成不再静默 exit 0 |

### 1.3 `tools/perf_matrix_smoke.mjs`（119 行，含本轮改动）

| 位置 | 改动 |
|---|---|
| L90 后 | `summarize` 返回补 `readError: data?.readError ?? null`，透传产物不可解析原因 |
| L119–129 | 收尾闸门：探针非零退出 / `readError` / `fatalError` 任一命中 → 收集 `badWorlds`，stderr 逐世界列名，`process.exit(1)`；`--rebuild` 模式不跑探针、不参与闸门 |

### 1.4 未改文件（本域审阅，不在本轮改动范围）

- `test/verify.mjs`（604 行）、`test/browser_path.mjs`（260 行）、`tools/autotest_shard_bench.mjs`（94 行）：只读审阅，无代码改动。
- 备注：`perf_matrix_smoke.mjs` 本轮中途一度被并发清理移除（tracked-deleted），随后又被恢复到磁盘（untracked）；闸门改动以上述落盘版本为准。

## 2. 修前 / 修后最小判据

### 2.1 REUSED 覆盖 PASS，身份不一致必须重跑

- **修前不成立**：指纹只覆盖 HEAD/src/锁/脚本/参数；self-test 未钉「脚本变更→指纹变」「上轮 FAIL 但产物在→不复用」；产物清单与编排器判据口径不入指纹，口径改了仍可能复用旧 PASS。
- **修后成立**：
  - 改参数 → 指纹变（self-test `参数变化 → 指纹失效` PASS）；
  - 改脚本内容 → 指纹变（`脚本内容变化 → 指纹失效` PASS）；
  - 截断 / 缺失 / 0 字节产物 → 判无效（三条断言 PASS）；
  - 上轮 `FAIL` 记录即便产物在 → `isReusable=false`（`上轮 FAIL → 不复用` PASS）；
  - 同身份 + 产物完好 → 可复用（`同身份已完成 → 可复用` PASS）。

### 2.2 缺产物 / 空产物 / JSON 不可解析不得假通过

- **修前不成立**：`checkOutputs` 已写存在/非空/JSON 解析三检，但 self-test 只断言了截断 JSON；缺文件、0 字节、「退出码 0 但产物缺失」的端到端路径没有断言钉住。
- **修后成立**：
  - 缺失产物 → `产物缺失 <rel>`（断言 PASS）；
  - 空产物 → `产物为空 <rel>`（断言 PASS）；
  - 截断 JSON → `产物 JSON 不可解析 <rel>`（断言 PASS）；
  - `runStep` 端到端：noop 脚本 exit 0、产物缺失 → 状态 `FAIL`，reason 为产物缺失（`退出码 0 但缺产物 → FAIL` PASS）。

### 2.3 矩阵部分完成不得正常退出

- **修前不成立**：`runCell` 异常进 `progress.failed`，主循环结束只 `console.log('本轮结束…')`，进程恒 exit 0；缺格被当成成功。
- **修后成立**：任一计划格失败或缺可解析产物 → 收集进 `badKeys`，stderr 逐格列名，`process.exit(1)`；manifest `incomplete` 记录缺格清单。

### 2.4 中断回收（进程树 / 端口 / 锁 / 在途 Promise）

- **修前不成立**：`onSig` 只置 `interrupted=true`；在步子进程不主动收，可能残留 Chrome/vite 子树。
- **修后成立**：`childHolder` 持有在条子进程引用；信号到达即 `killTree`（`taskkill /T /F`）；`close` 回调清空 holder；后续步骤 `NOT_RUN`；每步 `.out/.err.log` 与追加式 `steps.jsonl` 保留。端口登记锁由 harness 60s 陈旧回收兜底；编排器不持跨步锁。

### 2.5 ab-mn / ab-apply 假证据 → 真接线

- **修前不成立**：旧 `ab-mn` marker `'PERF'` 在探针输出中不存在，永不命中；`--out` 被当文件路径写；没有 apply 步骤；没有「旋钮真落到 URL」的断言。
- **修后成立**：判据三件套 = 退出码 0 + `result.json` 可解析 + 日志存在含目标旋钮的 `PAGE_URL` 行；末行标记 `PERF_RESULT`；两侧各自独立产物目录，互不覆盖。

## 3. 证据绝对路径

### 3.1 自测与计划解析

| 证据 | 绝对路径 | 结果 |
|---|---|---|
| self-test 18 项断言记录 | `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\perf\offline-selftest.json` | 18/18 PASS，进程 exit 0 |
| `plan` 解析落盘 | `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\A\plan\plan.json` | exit 0；13 步，est 合计 171 min |
| `status` 历史读取 | `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\A\plan\status-latest.json` | exit 0；正确读出 REUSED / NOT_RUN |
| 最小验证闸门日志 | `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\A\verify-gate\quick.log` | `VERIFY PASS — 28.7s（14 项）` |
| 闸门退出码 | `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\A\verify-gate\exit.txt` | `EXIT=0` |

### 3.2 ab-mn1 接线证明（极小样本：3s 采样 / 2s 预热，非性能结论）

目录：`C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\A\ab-mn1\`

- `exit.txt`：`EXIT=0`
- `console.log`：两条 `PAGE_URL`，均含 `&mn=1`；末行 `PERF_RESULT out=…\ab-mn1\result.json ok=1 scenarios=0 errors=0`
- `result.json`（896,462 B）/ `results.json`（同尺寸）：可解析；`scenarios['0'].modes.fly` 有完整 quantiles
- `q0-fly-end.png`（1,845,779 B）
- 压缩口径读数（**不外推**）：fly p50Ms 22.3，fps 31.99

### 3.3 ab-apply1 接线证明（同口径极小样本）

目录：`C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\A\ab-apply1\`

- `exit.txt`：`EXIT=0`
- `console.log`：两条 `PAGE_URL`，均含 `&apply=1`；末行 `PERF_RESULT … ok=1 scenarios=0 errors=0`
- `result.json`（1,069,737 B）/ `results.json`（同尺寸）：可解析
- `q0-fly-end.png`（1,714,816 B）
- 压缩口径读数（**不外推**）：fly p50Ms 22.2，fps 37.9

### 3.4 接线核对要点（取自 console.log 原文）

```
PAGE_URL http://localhost:8781/?world=natural&fresh=1&seed=1337&rd=16&fov=80&quality=1&time=6000&playing=1&probe=1&profile=1&gputimer=1&hand=0&drs=0&mn=1
PAGE_URL http://localhost:8782/?world=natural&fresh=1&seed=1337&rd=16&fov=80&quality=0&time=6000&playing=1&probe=1&profile=1&gputimer=1&hand=0&drs=0&apply=1
PERF_RESULT out=…\A\ab-mn1\result.json ok=1 scenarios=0 errors=0
PERF_RESULT out=…\A\ab-apply1\result.json ok=1 scenarios=0 errors=0
```

## 4. 审阅覆盖记录（按真实行数）

| 文件 | 总行数 | 已审阅行段 | 未覆盖 / 缺口 |
|---|---:|---|---|
| `tools/offline_run.mjs` | 473 | 1–473 全量：参数解析 L31–43；源码快照 L52–67；注册表 L74–150；运行目录 L153–165；单步执行 L167–235；指纹/复用 L227–279；plan L252–255；主循环/预算/前置 L258–378；汇总 L381–395；self-test L397–493 | `data/` 子目录创建后未被写入（历史预留，不影响判据）；未在真实 8h 中断场景下实测信号回收（代码路径已审，TIMEOUT 路径由 self-test 覆盖） |
| `test/verify.mjs` | 604 | L1–53 记录/计数；L62–123 契约目录对账 FATAL；L166–207 作业定义；L211–252 结构奇偶分片；L265–339 浏览器 job / 端口独占 / 并集校验；L342–355 契约组；L374–402 分段排布；L411–469 有界池 / spawn / 短路；L470–516 契约与函数作业；L525–545 池收尾；L557–565 时序下限串行；L579–628 深层审计编排与回收；L630–633 退出码 | 深层 8 个审计脚本（render/far/fantasy/touch/layout 等）内部断言不在本域文件内；verify 静态服务仍沿用 8765+i 旧端口段（历史既成，本轮未挪） |
| `test/browser_path.mjs` | 260 | L1–100 候选枚举/ICU 参数；L109–209 探测真跑、分类（ok/missing-exe/spawn-eperm/spawn-error/icu-data/crashpad/nonzero-exit/timeout）、stdout/stderr 收集；L215–260 批量探测/resolve/7 天磁盘缓存 | Playwright 自带 chromium 候选在本机目录不存在，未实测；stderr 尾部截断 400 字符是设计口径，超长原始 stderr 不落记录（除非调用方传 jsonPath） |
| `tools/perf_matrix_run.mjs` | 474 | L1–67 清单/端口/口径；L75–118 身份与 runId；L121–143 原子写/聚合指纹；L146–166 存量格复用校验；L171–205 进度与单轮子进程；L208–274 抽取与健康检查；L277–314 聚合；L318–428 单格执行/重跑；L433–510 主流程/阶段 JSON/收尾闸门 | 24 格真实采样本轮未跑；worker 堆、GPU `GPUBuffer` 字节口径继承探针既有缺口；重跑轮次（round 4/5）的干扰判定未在真实负载下复核 |
| `tools/autotest_shard_bench.mjs` | 94 | L1–24 参数/输出；L26–45 分片 spawn 与用例回收；L47–86 构建/服务/并集/失败统计；L89–101 中位汇总与退出闸门 | 本轮未复标分片数（REPORT 结论：默认 1，4 分片在 4C8T 更慢）；端口基准 8765+i 与新端口段约定不一致，属历史既成，未在本轮挪动 |
| `tools/perf_matrix_smoke.mjs` | 119 | L1–33 清单/端口；L35–57 探针 spawn；L59–96 summary 抽取；L98–117 串行循环与逐世界落盘；L119–129 收尾闸门（本轮新增） | 冒烟四世界真实采样本轮未跑；`--rebuild` 仅重建汇总、不复核探针退出码 |

## 5. 耗时记录（关键数字，非全量复测）

- self-test：旧版 10 项 → 新版 18 项，全部 PASS；进程级秒回（hang 步 2s 超时为主要等待）。
- `plan` / `status`：秒级，exit 0。
- `verify --quick`：**28.7s，14 项 PASS**（本轮并发 + 冷契约包缓存口径；REPORT 热缓存基线 5.8–7.2s，不作为提速对比）。
- ab-mn1 / ab-apply1 极小样本：各一次 Chrome 导航 + 2s 预热 + 3s 采样；两侧退出码均 0；跑完后 8781/8782/9441/9442 端口均 free，无残留 node/vite/chrome 探针进程（已核查）。
- 复用省掉的重复运行：同身份 PASS 步骤续跑记 `REUSED`，不重跑；本轮**未重复**全量 verify（54.0s 中位基线不重测）、未跑浏览器分段与存档兼容正式记录。

## 6. 仍缺的正式样本

1. 24 格 × 3 轮矩阵正式量测（含 p50/p99/离散度/干扰标记），需 GPU 独占窗口。
2. 20 分钟双路线长跑平台期样本（堆 / chunks / geo 趋平断言）。
3. 堆快照 a/b 对与差分；切档资源 4 张截图 + JSON。
4. 正式 A/B 两侧 12 min/侧同机位对照（位移速度、外圈追平口径）；本轮 3s 样本仅接线证明。
5. 奇观路线物理回放与 O8 定性取证（D 域衔接）。
6. 独占窗口重测的 GPU 数字；本机并发 Agent/MCP 负载下的样本噪声已在 REPORT §7 标注。

## 7. 共享文件触碰自查

- **未触碰**：`index.html`、`vite.config.ts`、`src/main.ts`、`test/contracts_manifest.mjs`，以及任何 `src/*` 源码。
- 本轮改动仅落在：`tools/offline_run.mjs`、`tools/perf_matrix_run.mjs`、`tools/perf_matrix_smoke.mjs`（本域独占文件）。
- 未执行 `git commit/checkout/stash/reset/clean`；工作树既有改动原样保留。

## 8. 同类缺陷自查（frameNo 引用）

- 按主控提醒复核：本域 6 个文件内 **无** `main.frameNo` / `mainMod.frameNo` / `frame_clock` 引用；`frameNo` 已迁到叶子模块 `src/frame_clock.ts`，探针侧活性自检与 engineFrame 字段由主控改指该模块（`tools/perf_visual_quality.mjs` L207–209、L269、L703）。
