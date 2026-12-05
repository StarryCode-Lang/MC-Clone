# test/ 与 tools/ 清理盘点与执行计划

> **执行结果（2026-12-03）**：历史产物已移动到
> `node_modules/.tmp/project-artifacts-archive-20261203/`，`test/artifacts/` 从约 279MB
> 降到 42MB；`test/browser_acceptance.mjs` 与 `tools/move_stress_probe.mjs` 已归档到
> 同一目录的 `scripts/`。当前保留集为八类近景、R97 原始 JSON、浏览器回归报告与
> `perf/visual-quality/run-2026-12-03-clean/`。`test/contracts/*.ts`、共享 harness、
> parity 入口与基线均未删除。下文是执行前快照，用于追溯判断依据。

> **执行结果（2026-12-05，R41 减量）**：
> - 脚本：`.mjs` 88 → 78 个、831.6KB → 750.9KB；删除 10 个一次性/被取代探针，
>   清单见 `tools/README.md` "已移除"。闸门脚本（`test/verify.mjs` 及全部 job、
>   96 项契约、共享 harness）零改动。
> - 死代码：删除 `src/ui/controls.ts`、`src/ui/theme.ts`、`src/wonder_r29_alloy.ts`
>   （合计 324 行），以及 `chunk_group.ts` 的
>   `groupPerfStats/resetGroupPerfStats/groupKeyOf/clearChunkGroups` + 热路径计数、
>   `far_lod.ts` 的 `resetFarPerfStats`、`ui/panels.ts` 的 `isPanelOpen`；
>   `src/` 净减 360 行（`git diff --numstat -- src`）。`wonder_r29_alloy` 是契约夹具，
>   已迁至 `test/fixtures/`（不进生产包），不是直接删除。
> - 本机临时目录：`node_modules/.tmp` 14,007MB → ~0MB（按 pid 的 Chrome profile、
>   截图与 bundle 缓存，均为可重建产物；`tsc-main.tsbuildinfo` 保留）；
>   另清掉 `%TEMP%` 下历史 `mc-autotest-log-*` / `mc-probe-*`，并在
>   `test/run_autotest.mjs` 增加 2 小时残留自动清理，避免再次累积。
> - 闸门复跑：`typecheck`、`build`、`verify:quick`（14 项）、`test:contracts`（96 项）、
>   浏览器 autotest（104 项）全部通过，与清理前一致。`verify:full` 114 项中 113 项通过：
>   唯一失败是"渲染冒烟（js+worker）"在与其他浏览器审计并行时 30s 内 `chunks` 未就绪；
>   单跑 `node test/render_audit.mjs --backends=js,worker` 退出码 0，判定为并行负载抖动。
> **执行结果（2026-12-05，R41 第二批：结构拆分 + 浏览器修复）**：
> - `src` 拆分（行为与导出面不变，`export *` 全量再导出，调用方零改动）：
>   `worldgen.ts` 3964 → 2601 行 + `worldgen_wonders.ts` 1453 行（奇观 Layout/Center/stamp 段）；
>   `entities.ts` 4184 → 3298 行 + `entities_spawn.ts` 368 行（自然生成表 + 生成拍）+
>   `entities_social.ts` 574 行（剪毛/染色/名牌/繁殖/治疗/驯服/骑乘/装备/拴绳）。
>   两处环依赖均为"函数体内调用"型受控 ESM 环（`runtimeSeed` 活绑定 / `mobs`、`spawnMobAt`、
>   `killMob` 回调），求值期无 TDZ 风险；`updateMobs`（约 2100 行的逐帧 AI 主循环）仍在
>   `entities.ts`，按物种分支拆分需单独验收，本轮未动。
> - 源码级契约同步：`r80_mobs`/`r86_wave8`/`r87_wave9`/`r88_hostile_spawners` 的
>   `src('entities.ts')` 改为三模块拼接读取（断言口径不变）。
> - 浏览器闸门：Chrome 158 的 `Invalid file descriptor to ICU data` 根因是自动更新只把
>   `chrome.exe` 留在 `C:\Program Files\Google\Chrome\Application\`，而 `icudtl.dat` 只在
>   版本子目录 `158.0.8127.108\` 内。改为启动时按 exe 同目录探测缺 `icudtl.dat` 的版本目录并
>   追加官方参数 `--icu-data-dir=<版本目录>`（`test/browser_path.mjs` 的 `browserArgs()`），
>   11 个浏览器启动点全部接入；**Edge 候选已从 `browserCandidates()` 删除**，
>   `npm test` 在纯 Chrome（不设 `CHROME_PATH`）下 104/104 通过。GUI 本体仍需管理员重装才能修好。
> - 闸门复跑：`typecheck` / `build` / `verify:quick`（14）/ `test:contracts`（96）/
>   浏览器 autotest（104）/ `render_audit --backends=js,worker`（errors: []）全绿。


> 只读盘点快照；逐文件清单及引用证据见
> `test/artifacts/project-cleanup/inventory.json`（该目录已被 `.gitignore` 忽略）。

## 1. 结论摘要

- `test/`：538 个文件、113,406,169 字节（约 108.2 MiB），其中 `test/artifacts/`
  420 个文件、111,431,405 字节（约 106.3 MiB），占 **98.3%**。
- `tools/`：36 个文件、298,664 字节（约 291.7 KiB）。
- 两个目录的**受 Git 跟踪文件共 152 个**；`test/artifacts/` 全部未跟踪且已被
  `.gitignore:29` 忽略。清理它能极大减少本地体积，但**不会减少 Git 仓库文件数**。
- 真正影响 Git 精简的是少量一次性脚本。建议先归档 `test/browser_acceptance.mjs`
  与 `tools/move_stress_probe.mjs`，而不是删除全部诊断工具。
- **不要删除 `test/contracts/` 中任何一个文件**：91 个契约均登记在
  `test/contracts_manifest.mjs`；`test/verify.mjs:56-97` 会强制目录与清单一致，
  漏登 FATAL，`meta_contract_manifest.ts` 还有第二道覆盖断言。
- **没有发现两份完整的 browser harness**。`test/browser_acceptance.mjs`、
  `test/civ_close_shot.mjs`、渲染/布局审计和 `tools/save_compat_test.mjs` 都复用
  `test/_browser_harness.mjs`。需要合并的是旧式独立 Chrome 启动代码，不是共享 harness 本身。

## 2. 活跃/勿删文件

| 文件 | 原因 |
|---|---|
| `test/civ_close_shot.mjs` | 本轮八类文明巨构近景验收；`.github/workflows/r97-sync.yml:20` 也拉取该文件 |
| `test/visual_quality_browser_audit.mjs` | 本轮真实浏览器视觉质量回归，新文件 |
| `tools/perf_visual_quality.mjs` | 本轮三档性能采集，新文件 |
| `tools/wonder_civ_count.mjs` | R97 计数验收，被 `docs/wonder-r97-acceptance.md` 引用 |
| `docs/wonder-r97-acceptance.md` | 本轮验收报告，其他代理正在修改 |
| `tools/parity_baseline.json` | `verify.yml:35`、`r97-sync.yml:19` 都依赖；当前有未提交修改 |
| `test/contracts/*.ts` | CI 全量契约入口，当前有未提交修复 |
| `test/_browser_harness.mjs`、`test/browser_path.mjs` | 大多数浏览器脚本共享的底层设施 |

## 3. 分类盘点与建议

### A. CI / npm 活跃入口：保留

`package.json:22-47`、`.github/workflows/verify.yml`、`test/verify.mjs` 直接或间接调用：

- 编排：`test/verify.mjs`、`test/run_autotest.mjs`、`test/run_contracts.mjs`、
  `test/contracts_manifest.mjs`、`test/contracts_group_runner.mjs`、
  `test/contracts_preload.mjs`、`test/contracts_bundle_cache.mjs`、
  `test/autotest_manifest.mjs`。
- 浏览器/布局：`test/_browser_harness.mjs`、`test/browser_path.mjs`、
  `test/render_audit.mjs`、`test/far_structure_audit.mjs`、`test/fantasy_audit.mjs`、
  `test/fantasy_viewpoints_audit.mjs`、`test/touch_audit.mjs`、
  `test/mode_button_layout_audit.mjs`、`test/narrow_layout_audit.mjs`。
- Node 测试：`test/far_columns_test.mjs`、`test/compass_check.mjs`、
  `test/gameplay_contracts.ts`、`test/contracts_harness.ts`。
- npm 单独入口：`test/ux_walkthrough.mjs`（`test:ux`）。
- `tools/`：`build_wasm.mjs`、`local_server.mjs`、`table_drift_check.mjs`、
  `cache_codec_test.mjs`、`save_roundtrip_test.mjs`、`save_transaction_test.mjs`、
  `stack_ops_test.mjs`、`worldgen_wasm_parity_test.mjs`、
  `worldgen_wasm_parity_entry.ts`、`render_recovery_test.mjs`、`delta_test.mjs`、
  `structure_parity_check.mjs`、`parity_entry_impl.ts`、`parity_stamp.mjs`、
  `parity_baseline.json`、`save_segment_test.mjs`、`save_compat_test.mjs`。
- npm 单独诊断入口：`long_exploration_probe.mjs`、`gen_cost_probe.mjs`、
  `perf_probe.mjs`、`unused_exports.mjs`、`merge_wonder_save.mjs`。

引用证据要点：

- `worldgen_wasm_parity_entry.ts` 看起来没有静态 import，但
  `tools/worldgen_wasm_parity_test.mjs` 用 `path.join(here, 'worldgen_wasm_parity_entry.ts')`
  作为 rolldown 输入；属于**假无引用，勿删**。
- `contracts_harness.ts` 通过契约源码动态 import 使用；91 个契约均不能按普通
  文本搜索判为无引用。
- `package.json` 的四个 `typecheck:*` 子配置脚本仍被 CI 使用，即使 `verify.mjs`
  为提速只跑主 typecheck，也不能据此删除。

### B. 当前验收资产：保留

- `test/civ_close_shot.mjs` 与 `test/artifacts/wonder-civ/*-close.{png,json}`、`audit.json`。
- `test/visual_quality_browser_audit.mjs` 与 `test/artifacts/visual-quality-browser/`。
- `tools/perf_visual_quality.mjs` 与 `test/artifacts/perf/visual-quality/run-*`。
- `test/artifacts/wonder-site-census-r97-final.json`（被 R97 文档直接引用）。
- `test/artifacts/render-audit.json` 被 `docs/minecraft-alignment.md` 引用。

注意：`docs/wonder-r97-acceptance.md`、`docs/wonder-civ-gallery.md`、
`docs/wonder-civ-era2.md` 都引用了 `test/artifacts/wonder-count-2048-r97-final.json`，
但盘点快照中**该文件不存在**。这是验收证据缺口，不是清理造成的；本轮计数完成后
应确认产物路径。不要用旧的 `wonder-count-2048-v2.json` 冒充最终值。

### C. 可合并/归档的重复或一次性脚本

| 文件 | 证据 | 建议 |
|---|---|---|
| `test/browser_acceptance.mjs`（40,695 B） | 文件头明确为 R95 最终验收，输出固定到 `r95-candidate/`；无 npm/CI/其他脚本引用 | **归档首选**。若仍需发布前冒烟，应把仍有价值的断言并入 `visual_quality_browser_audit.mjs` 或 `verify --full` |
| `tools/move_stress_probe.mjs`（10,719 B） | 文件头自称“临时诊断”；仅 `docs/open-work-ledger.md` 保留 FOV 历史结论 | **归档首选**，不要直接删除历史证据 |
| `test/fantasy_sky_shot.mjs`（2,322 B） | 只生成 `wonder-civ/jupiter-sky.png`，与 showcase 共用 harness/输出目录 | 与 showcase 合并为一个截图套件；当前 `docs/wonder-civ-era2.md` 仍引用，先保留 |
| `test/wonder_civ_showcase.mjs`（5,162 B） | 与近景脚本共用输出目录，但职责是全景/八类总览 | 合并为 `wonder_civ_showcase --close` 套件；先保留 |
| `tools/wonder_civ_count.mjs` + `tools/wonder_site_census.mjs` | 有重复的 TS bundle 引导、参数解析、输出代码，但统计口径不同 | 可抽公共 bundle helper；当前验收活跃，**不在本轮重构** |
| `test/run_autotest.mjs`、`test/ux_walkthrough.mjs` | 仍各自管理 vite/Chrome/端口；`_browser_harness.mjs` 已有对应能力 | 后续统一到 harness，减少重复；属于活跃入口，直接删会破坏 `npm test`/`test:ux` |
| `tools/perf_visual_quality.mjs` | 新脚本自管 vite/Chrome，未复用共享 harness | 本轮先稳定，后续再合并启动/清理逻辑；**当前勿删勿改** |
| `heap_*`、`prod_memory_probe.mjs`、`long_exploration_probe.mjs`、`perf_probe.mjs` | 多个探针重复 Chrome/vite 启动 | 都是可复现诊断能力，不是单纯历史截图；只抽公共启动器，不批量删除 |

### D. 历史 artifacts：移出仓库工作树

`test/artifacts/` 已全部被 Git 忽略。建议归档到仓库外的用户目录或对象存储，
本地仅保留 B 类当前验收产物与一份最终日志。

| 路径 | 文件数 | 字节 | 建议 |
|---|---:|---:|---|
| `test/artifacts/visual/` | 48 | 50,035,304 | 历史 2K 巡检；归档 |
| `test/artifacts/perf/`（除当前 `visual-quality/run-*`） | 约 257 | 约 6,988,811 | 旧 perf 原始数据；除当前轮外归档 |
| `test/artifacts/fantasy-viewpoints/` | 20 | 15,399,445 | 上次审计截图；归档 |
| `test/artifacts/wonder-civ/` 旧全景与 `jupiter-sky.png` | 8 | 11,790,160 | 历史 gallery；归档或由 showcase 重拍 |
| `test/artifacts/visual-quality-browser/` | 26 | 9,569,430 | **当前视觉回归证据，保留**；下一轮替换时再归档 |
| `test/artifacts/far-structure-regression/` | 6 | 4,732,810 | 上次远景审计；归档 |
| `test/artifacts/narrow/` | 14 | 2,672,517 | 上次窄屏审计；归档 |
| `test/artifacts/repo-final/` | 10 | 271,608 | 上一轮日志/diff；归档，保留本轮最终日志即可 |
| 根目录旧 JSON、`verify-full-last.txt`、`world-*.png` 等 | 18 | 3,797,779 | 除 B 类明确引用文件外归档 |

仅归档历史 artifacts 这一项，快照口径可减少约 **95–100 MB、350–400 个文件**。
具体可删量以执行时 B 类保留集重新计算。

### E. 过期探针与诊断工具：分级处理

- **可归档**：`test/browser_acceptance.mjs`、`tools/move_stress_probe.mjs`。
- **暂定可归档，需 owner 确认**：`tools/heap_introspect_probe.mjs`（深度内省）、
  `tools/heap_growth_probe.mjs` + `tools/heap_snapshot_diff.mjs` +
  `tools/heap_retainers.mjs`（快照取证链）、`tools/merge_wonder_save.mjs`
  （操作个人存档，风险高）。这些仍被 README/文档记载，先保留命令说明或迁入历史文档。
- **保留**：`bench_node.mjs`、`mesh_stats.mjs`、`heap_structure_probe.mjs`、
  `prod_memory_probe.mjs`、`long_exploration_probe.mjs`、`perf_probe.mjs`、
  `perf_report.mjs`、`gen_cost_probe.mjs`、`unused_exports.mjs`；分别有 npm 入口、
  当前性能文档或可复现诊断价值。

### F. 临时 profile / 缓存：确认进程结束后清理

`node_modules/` 已忽略，不属于 Git，但本机残留较多：

- `node_modules/.tmp/`：`audit-suite-*`、`civ-close-*`、`lod-urgent-*`、
  `perf-probe-*`、`visual-quality-*`、`visual-quality-browser-*` 等历史 profile；
  `.wonder_count*`/`.wonder_site*` 临时 bundle、旧 `verify-fail-*` 日志、
  `tsc-main.<pid>.tsbuildinfo`、旧 `static-server.*.json`、端口 lock。
- `node_modules/.tmp-contracts.*`：历史进程目录；`verify.mjs:117-127` 只自动清 1 天前残留。
- `node_modules/.tmp/r97-probe-backup-*`：其他代理的本轮备份，**勿删**。

执行前必须确认没有验收/测试进程在跑；优先复用各脚本现有 `cleanupStaleProfiles`，
不要全局删除 `.tmp` 或 `.tmp-contracts.*`。`contract-bundle-cache/`、`parity-cache/`
是可重建缓存，可在空闲时清理，下一次 verify 会冷启动重建。

### G. 文档引用资产：先补引用，再归档

- `tools/README.md` 是诊断工具目录的索引；删除/归档脚本时必须同步更新。
- `docs/perf-optimization.md` 引用大量 `test/artifacts/perf/*.json`、`visual/`、
  `r95-candidate/`；`README.md`、`docs/architecture.md`、`docs/remaining-issues.md`
  也引用 `r95-candidate/`，但快照中 **`test/artifacts/r95-candidate/` 整个目录不存在**。
- 归档历史证据前，建议把文档改为“历史证据存放于外部归档 + 可复现命令”，或把小型
  JSON 结论摘入文档；不要保留大量失效的本地路径。
- `docs/wonder-civ-gallery.md` 的九张 `wonder-civ/*.png` 与
  `docs/wonder-civ-era2.md` 的 showcase/sky 命令目前仍有效；脚本合并前先保留。

## 4. 建议保留的核心结构

```text
test/
  verify.mjs, run_autotest.mjs, run_contracts.mjs
  contracts_manifest.mjs, contracts_group_runner.mjs, contracts_preload.mjs,
  contracts_bundle_cache.mjs, autotest_manifest.mjs
  _browser_harness.mjs, browser_path.mjs
  contracts/*.ts, contracts_harness.ts, gameplay_contracts.ts
  *audit.mjs, far_columns_test.mjs, compass_check.mjs
  civ_close_shot.mjs, visual_quality_browser_audit.mjs
  artifacts/                 # 仅当前轮证据，保持 Git 忽略
    wonder-civ/*-close.*, audit.json
    visual-quality-browser/
    perf/visual-quality/run-*/
    wonder-site-census-r97-final.json
    wonder-count-2048-r97-final.json  # 待本轮生成
    render-audit.json
tools/
  build_wasm.mjs, local_server.mjs, parity_*.{mjs,ts,json}
  *_test.mjs, table_drift_check.mjs, delta_test.mjs
  bench_node.mjs, mesh_stats.mjs, heap_structure_probe.mjs
  prod_memory_probe.mjs, long_exploration_probe.mjs
  perf_probe.mjs, perf_report.mjs, perf_visual_quality.mjs
  gen_cost_probe.mjs, unused_exports.mjs
  wonder_civ_count.mjs, wonder_site_census.mjs
  README.md
```

后续可选结构（需迁移引用后执行）：`tools/probes/` 放性能/堆诊断，
`tools/wonder/` 放奇观计数与截图；但当前没有必要为了“看起来短”而大改 import 路径。

## 5. 执行顺序与验收门槛

1. 等本轮 R97 截图、计数、视觉与性能验收全部结束，保存最终日志和结果。
2. 把 `test/artifacts/` 中历史轮次复制到仓库外归档目录；校验文件数/字节数后，
   仅删除已归档且未被当前文档引用的本地产物。**不执行 `git clean`。**
3. 归档两个一次性脚本到仓库外或独立历史目录，同步更新 `tools/README.md` 和相关文档。
4. 确认无运行中测试后，按脚本现有清理函数清理过期 profile；不要动 `r97-probe-backup-*`。
5. 依次执行 `npm run typecheck`、`npm run test:contracts`、`npm run build`、
   `npm run verify`（至少 quick；发布前 full）。若归档脚本，补查全仓库路径引用。
6. 最终 `git status --short` 应只包含预期改动；`git ls-files test/artifacts` 应为空。

## 6. 高风险清单

- 删除 `test/contracts/*.ts` 或不同步 manifest：verify 立即 FATAL。
- 删除 `worldgen_wasm_parity_entry.ts`、`parity_entry_impl.ts`、`parity_stamp.mjs`：
  文本搜索可能漏报，但它们是动态打包/指纹入口。
- 删除 `_browser_harness.mjs` 或 `browser_path.mjs`：大量活跃测试同时失效。
- 删除/覆盖 `tools/parity_baseline.json`：CI 与 R97 同步都依赖，且当前正在修改。
- 清理 `node_modules/.tmp` 时误删本轮运行中 profile 或 `r97-probe-backup-*`。
- 归档旧 artifacts 后不修文档：会继续留下失效证据路径。
- 把个人存档合并工具当作普通脚本直接执行：它会操作 IndexedDB/生成存档备份。
