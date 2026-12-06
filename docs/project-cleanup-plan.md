# 项目结构与文件精简计划（2026-12-06 重建）

> 本文件在上一轮被删除，本次按用户新任务重建。所有数字来自本机实测，测量命令与结果写在每节末尾。
> 结论先说：**「精简到 1/100」不可达**（470 个受跟踪文件 → 4.7 个，连 `index.html` + `main.ts` + `worldgen` 都不够）；
> 可测的下限约 **350 个受跟踪文件**，工作树文件数已从 **1095 降到 627**（−43%）。

## 1. 真实分母（不是感觉，是计数）

| 口径 | 文件数 | 说明 |
| --- | ---: | --- |
| 工作树全部文件（含 node_modules/.git） | 4763 | 依赖占大头 |
| 工作树（排除 node_modules/.git） | **1095 → 627** | 本轮已减 468 |
| `test/artifacts/` | 607（320.6 MB）→ **139（25.8 MB）** | 生成物，`.gitignore` 已忽略 |
| Git 受跟踪文件 | **470** | 真正影响仓库结构的分母 |
| ├ `src/` | 191 | 190 个 ts/mjs + 1 个 d.ts |
| ├ `test/` | 131 | 91 契约 + 40 驱动/探针 |
| ├ `docs/` | 63 | 其中 34 个是 12-05/12-06 轮次记录 |
| ├ `tools/` | 60 | 56 个 .mjs |
| ├ `rust/` | 7 | wasm 内核 |
| └ 根/配置/CI | 18 | index.html、package.json、5 个 tsconfig、vite.config 等 |

测量：`git ls-files | Measure-Object`；`Get-ChildItem -Recurse -File` 按首层目录分组。

## 2. 已确认「不可删」的部分（有闸门强制）

- **`src/` 没有死文件**：从 `index.html` 入口做 ESM 可达性分析，190 个文件里 **188 个可达**，
  剩下 2 个是 `src/globals.d.ts` 与 `src/tsl/SSRNode.patched.d.ts`（环境/类型声明，本来就不该被 import）。
  → src 的 191 个文件里，**可删 0 个**；想减只能合并模块，那是重构不是清理。
- **`test/contracts/` 91 个契约一个都不能删**：`test/verify.mjs:56-97` 强制目录与
  `test/contracts_manifest.mjs` 一致，漏登即 FATAL；`meta_contract_manifest.ts` 还有第二道覆盖断言。
- **`tools/` 只有 5 个疑似孤儿**：`anim_series_probe`、`civ_connectivity`、`perf_matrix_smoke`、
  `structure_report`、`ux_lifecycle_browser`。复核后它们并非死文件——`docs/round-2026-12-05/ledger/`
  以文件路径登记了它们，属于可手工复跑的历史探针。删除收益 5 个文件，代价是账本对不上，**暂不动**。

## 3. 本轮已执行（可回滚）

- 13 个历史产物目录（`civ-design`、`perf-matrix`、`structures-audit`、`perf-probe`、`materials-render`、
  `visual-quality-browser`、`wonder-civ`、`census`、`regression`、`seams`、`render`、`parity`、
  `round-2026-12-05`）打成单个包：`node_modules/.tmp/artifacts-archive-20261206.tgz`
  （468 条目 / 261 MB，`tar -tzf` 计数校验 = 468 后）才删除原目录。
- 保留：`test/artifacts/perf`（离线步骤写入）、`test/artifacts/round-2026-12-06`（本轮证据）、
  `test/artifacts/offline-runs`（编排器状态与 `latest.txt`）。
- 回滚：`tar -xzf node_modules/.tmp/artifacts-archive-20261206.tgz -C test/artifacts`。

## 4. 可达下限与三档方案

**下限 ~350**＝190 src + 91 契约 + 30 测试基础设施（verify / 两个 manifest / harness / run_autotest /
browser_path 等）+ 20 常用工具 + 6 核心文档 + 7 rust + 18 根配置。即最多减 **约 25%**。

| 档 | 动作 | 文件数 | 风险 | 前置 |
| --- | --- | ---: | --- | --- |
| 0 | 历史产物归档（已做） | 1095 → 627 | 无（可解包） | — |
| 1 | 12-05 轮 28 个分域 MD 合成 1 份 REPORT + 1 份 ledger；删 5 个存量探针 | 470 → 约 440 | 低，需零引用证明 | 逐文件 `git grep` 证零引用 |
| 2 | 契约 91 → 约 12 个批次文件（机械合并 + 重写 manifest）；docs 核心 11 → 5；test 40 → 12 | 470 → 约 355 | 中高，动闸门 | 契约全绿 + 浏览器 104 例全绿 |

**档 2 不建议在六域并行期做**：`test/verify.mjs`、`contracts_manifest.mjs` 正在被验证编排域独占，
合并契约会与它撞车。等六域合并且常规回归绿了，再单独开一轮。

## 5. 「结构杂」的真正解法（不牺牲覆盖）

文件数是表象，真正的成本是**入口太多**。把 470 个文件收敛到 8 个人工入口，比删 100 个文件有用：

1. `npm run verify` / `verify:full` / `verify:quick` —— 唯一回归入口（已有）
2. `node tools/offline_run.mjs plan|run|status|self-test` —— 唯一长测入口（已有）
3. `docs/README.md` —— 文档索引，只指 6 份核心文档，历史轮次一律进 `docs/archive/`
4. `docs/project-structure.md` —— 目录职责表，标注哪些是闸门、哪些是探针、哪些是历史
5. `tools/README.md` —— 已移除/保留清单（已有，需与档 1 同步）
6. `test/artifacts` 只保留 `latest` 语义的软链说明，历史一律打包

## 6. 验收判据

- 档 0：`tar -tzf` 条目数 = 删除前文件数；`test/artifacts` 剩余目录只含 perf / round-2026-12-06 / offline-runs。
- 档 1：每个被删文件有 `git grep` 零引用输出；`npm run verify` 全绿。
- 档 2：契约数与合并前一致（91 项断言不减少）；`contracts_manifest` 目录一致性检查通过；浏览器 104 例并集完整。
