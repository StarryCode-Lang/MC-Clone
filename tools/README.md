# tools/ —— 构建、校验与诊断工具

本目录是**手工按需运行**的脚本集合（不是 npm 脚本入口）。自动化闸门走
`npm run verify`（编排器在 `test/verify.mjs`）；这里放的是构建步骤和排障探针。

## 构建

| 脚本 | 用途 | 用法 |
| --- | --- | --- |
| `build_wasm.mjs` | 编译 Rust WASM 内核并拷到 `src/wasm/mcvoxel.wasm`（vite 经 `?url` 引入）。改 `rust/mcvoxel/src/` 后必须重跑 | `node tools/build_wasm.mjs`（需 `rustup target add wasm32-unknown-unknown`） |
| `local_server.mjs` | 静态服务 `dist/`，供生产版试玩 | `npm run local`（= `node tools/local_server.mjs --open --port 8765`） |

## 校验（这些已接入 `npm run verify`，此处仅列语义）
| 脚本 | 校验什么 |
| --- | --- |
| `table_drift_check.mjs` | `src/blocktables.ts` 权威表与 `src/blocks.ts` 的漂移 |
| `cache_codec_test.mjs` | 区块调色板+RLE 编解码往返 |
| `save_roundtrip_test.mjs` | 存档序列化 → 反序列化 → Map 往返 |
| `save_transaction_test.mjs` | 存档写事务的并发修订与指纹 |
| `save_segment_test.mjs` | R94 分段存档：段切分/拼回/分片/哈希口径（11 项） |
| `save_compat_test.mjs` | R94 分段存档浏览器内兼容：旧档回退迁移/备份恢复/清档（19 项，自起 headless Chrome） |
| `stack_ops_test.mjs` | 物品转移与合成事务 |
| `worldgen_wasm_parity_test.mjs` | 多种子下 JS / WASM / Worker 世界生成一致性 |
| `structure_parity_check.mjs` | 结构生成指纹与 `parity_baseline.json` 逐区比对（`parity_entry_impl.ts` 是其打包入口） |
| `delta_test.mjs` | `delta_light` 增量光照 vs 全量 `relight` 差分模糊测试。**分档**：默认 1000 步（~8s），`--full` 3000 步（~26s），`--steps=N` 自定义；位置参数是随机种子 | `node tools/delta_test.mjs [--full] [--steps=N] [seed]` |
| `render_recovery_test.mjs` | 渲染初始化失败时的降级恢复 |

## 写实光影与 R97 验收

| 脚本 | 用途 | 用法 |
| --- | --- | --- |
| `perf_visual_quality.mjs` | 2K 三档画质性能：静止/步行/高速飞行、切档尖峰、地图缩放，输出原始帧时间与 DRS | `npm run perf:visual-quality -- --headless --width=2560 --height=1440 --rd=16 --ms=5000 --warm-ms=15000` |
| `wonder_civ_count.mjs` | 指定半径的结构方块计数与分项，输出原始 JSON | `node tools/wonder_civ_count.mjs --radius=2048 --min=100000 --seed=1337 --out=test/artifacts/wonder-count-2048-r97-final.json` |
| `wonder_site_census.mjs` | 多半径 58 类结构站点普查与八类文明分项 | `node tools/wonder_site_census.mjs --radii=2048,4096,8192,16384 --seed=1337 --out=test/artifacts/wonder-site-census-r97-final.json` |

## 诊断探针（排障用，不参与任何闸门）

| 脚本 | 用途 | 用法 |
| --- | --- | --- |
| `bench_node.mjs` | 真实时钟基准：JS 实现 vs wasm 内核 | `node tools/bench_node.mjs` |
| `mesh_stats.mjs` | 5 个结构区域 9 区块样本的顶点/四边形数与耗时、光照 BFS 队列峰值 | `node tools/mesh_stats.mjs` |
| `prod_memory_probe.mjs` | 生产构建下的 JS 堆/帧率平台值探针 | `node tools/prod_memory_probe.mjs` |
| `heap_structure_probe.mjs` | 轻量堆增长诊断（直接统计内部结构与渲染资源，避免整堆快照开销） | `node tools/heap_structure_probe.mjs` |
| `heap_growth_probe.mjs` | 堆增长取证，产出两个 `.heapsnapshot` | `node tools/heap_growth_probe.mjs` |
| `heap_snapshot_diff.mjs` | 两个堆快照按构造器聚合对比 | `node tools/heap_snapshot_diff.mjs <a.heapsnapshot> <b.heapsnapshot> [topN]` |
| `heap_retainers.mjs` | 堆快照 retainer 分析（谁直接持有目标类型对象） | `node tools/heap_retainers.mjs <snap.heapsnapshot> <构造器名> [topN]` |
| `heap_introspect_probe.mjs` | 深度内省：定位 three.js WebGPU 后端内部 Map 与 stream 账本的持有结构 | `node tools/heap_introspect_probe.mjs --port 8797 --minutes 3` |
| `gen_cost_probe.mjs` | 世界生成单区块耗时基准：`genChunkData + stampWorldgenExt` 的 p50/p95/max，并单列 stampBiomeDecor 贡献（自然世界 3 区域 × 64 区块） | `node tools/gen_cost_probe.mjs [--n=64 --seed=1337]` |
| `perf_probe.mjs` | 帧率/帧分段/长帧归因探针（idle/fly 两场景 + bench + cpuAttr + 流送分账；真实 GPU，R93/R94 性能报告的测量工具） | `npm run perf:probe`（=`node tools/perf_probe.mjs --out test/artifacts/perf/probe.json`；`--pr/--rd` 可选） |
| `unused_exports.mjs` | 零引用导出扫描：按 used / contract-only / dynamic-hook / self-only / dead 分类，产出 `docs/dead-exports.md` | `node tools/unused_exports.mjs --md docs/dead-exports.md` |

## 存档工具

| 脚本 | 用途 | 用法 |
| --- | --- | --- |
| `merge_wonder_save.mjs` | 融合存档构建器：奇观世界存档 + 本地全部存档合并 | `npm run merge:save` |

## 已移除

- `fastcheck.mjs`（旧的「快速检查通道」）：已被 `node test/verify.mjs --contracts-only`
  取代。后者有界并发（默认 6，`MCC_TEST_JOBS` 可调）、按目录发现契约、失败日志按标签分文件落盘；
  旧脚本是无界 spawn，在 Windows 上会打满页面文件导致大批契约假失败。
  只跑指定契约：`node test/verify.mjs --contracts-only batch6c trading`。
- `long_exploration_audit.mjs`（重复探索长测）：属性能探针而非测试，R94 迁至
  `tools/long_exploration_probe.mjs`（`npm run test:long` 指向新路径）。
- R94 清洗移除的一次性探针：`tools/save_write_perf_probe.mjs`（存档分段写入测量，结论已沉淀
  进 docs/perf-optimization.md）、`tools/stream_attrib.mjs` + `tools/stream_report.mjs`（流送
  分账归因对，同上）、`test/_narrow_probe.mjs`（被闸门内的 `test/narrow_layout_audit.mjs` 取代）。
- R97 收尾归档的一次性脚本：`test/browser_acceptance.mjs`（R95 固定输出）与
  `tools/move_stress_probe.mjs`（临时 FOV 探针）。原件保存在
  `node_modules/.tmp/project-artifacts-archive-20261203/scripts/`，不属于当前闸门。
- R41 减量清理（2026-12-05）：删除已被取代、且结论/证据已入档的一次性脚本 ——
  `civ_walk_refine.mjs` / `civ_walk_normalize.mjs` / `civ_walk_refine_closeout.mjs`
  （中间迭代算法；最终连通性判定统一到 `tools/civ_walk.mjs`）、
  `civ_walk_connectivity.mjs`（浏览器物理步走查，结论已被 A* 取代）、
  `civ_walk_astar.mjs` / `civ_walk_segments.mjs`（已合并为单入口 `tools/civ_walk.mjs`：
  `--mode=segments|astar|all`，默认先走段再补 A*）、
  `anim_rootcause_probe.mjs` / `anim_piston_probe.mjs` / `anim_browser_audit.mjs`
  （一次性动画取证；正式读数由 `anim_series_probe.mjs` 复现）、
  `floating_cols_annotate.mjs`（标注图已入档）、`natural_trail_audit.mjs`（一次性密度审计）、
  `test/shadow_repro.mjs`（方向性阴影前提已证否）。闸门脚本与共享 harness 未动。
- 契约清单的唯一事实来源是 `test/contracts_manifest.mjs`；`test/contracts/*.ts` 与清单不一致时
  `verify` 启动即 FATAL（新增契约必须同时登记，`meta_contract_manifest` 再断一次）。
  临时 bundle 按进程号落在 `node_modules/.tmp-contracts.<pid>`，因此并行跑多个 `verify`
  不会互相踩文件；浏览器分片与 parity 缓存也各自使用带 pid 的临时名。
