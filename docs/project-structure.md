# 项目结构导航

## 顶层

| 路径 | 职责 |
|---|---|
| `src/` | 浏览器端 TypeScript 模块：世界生成、渲染、输入、UI、存档、玩法 |
| `rust/mcvoxel/` | WebAssembly 体素内核；改动后运行 `node tools/build_wasm.mjs` |
| `test/` | 契约、浏览器审计、验收脚本；`test/artifacts/` 为 Git 忽略的本地产物 |
| `tools/` | 构建、校验、性能与一次性诊断工具 |
| `docs/` | 架构、验收、性能与历史决策；`docs/assets/` 存放已入库截图 |
| `dist/` | Vite 构建输出（Git 忽略） |
| `.github/workflows/` | CI 与 R97 同步工作流 |

## src 关键入口

- `main.ts`：帧循环、启动、输入/模拟/渲染编排。
- `render.ts`：WebGPURenderer、相机、天空、后处理链（SMAA/GTAO/Bloom/SSR/ACES）。
- `lighting_quality.ts`：三档画质唯一来源，地形材质与后处理共享 `uLightingQuality`。
- `mesher_materials.ts`：地形/水/家具 TSL 材质与写实方向光、表面细节、高光。
- `drs.ts`：动态分辨率与 90fps 帧时间保护；切档时重置自适应窗口。
- `map.ts` / `nav_math.ts`：小地图、全屏地图、八类文明地标、导航与缩放。
- `wonder_civ.ts` / `worldgen.ts` / `worldgen_wonders.ts`：八类文明巨构中心、互斥与 stamp；奇观（吉萨/巴别/空中花园/方尖碑/帕特农/万神殿/斗兽场/高架渠/太阳神像/大教堂/长城/天城/风车/灯塔/工厂/大桥/飞艇/巨塔/升降机/轨道环/倒悬城）的 Layout + Center + stamp 在 `worldgen_wonders.ts`，由 `worldgen.ts` 全量再导出。
- `entities.ts` / `entities_spawn.ts` / `entities_social.ts`：生物逐帧 AI（`updateMobs`）与模型侧留在 `entities.ts`；自然生成表与 2.2s 生成拍在 `entities_spawn.ts`；剪毛/染色/名牌/喂食/繁殖/治疗/驯服/骑乘/装备/拴绳等互动 API 在 `entities_social.ts`，两者均由 `entities.ts` 全量再导出。
- `world.ts` / `stream.ts` / `chunk_group.ts` / `far_lod.ts`：区块数据、流送、组网格与远景 LOD。

## test 活跃入口

| 文件 | 用途 |
|---|---|
| `test/verify.mjs` | 总闸门；`npm run verify` / `verify:quick` / `verify:full` |
| `test/run_autotest.mjs` | `npm test` 自动测试 |
| `test/run_contracts.mjs` + `contracts_manifest.mjs` | 契约分组执行与唯一清单 |
| `test/contracts/*.ts` | 91 个契约；新增必须同步 manifest，不能单独删 |
| `test/contracts_harness.ts` | 契约打包、假 DOM 与共享桩 |
| `test/_browser_harness.mjs` / `browser_path.mjs` | 浏览器启动、CDP、截图与清理的共享底座 |
| `test/visual_quality_browser_audit.mjs` | 1K/2K/触屏真实浏览器功能与画质回归 |
| `test/civ_close_shot.mjs` | 八类文明巨构强制网格近景 |
| `test/render_audit.mjs`、`far_structure_audit.mjs`、`fantasy_audit.mjs` | 渲染、远景与奇观场景审计 |
| `test/touch_audit.mjs`、`ux_walkthrough.mjs` | 触屏与交互走查 |

## tools 活跃入口

| 文件 | 用途 |
|---|---|
| `build_wasm.mjs`、`local_server.mjs` | WASM 构建、生产静态服务 |
| `table_drift_check.mjs`、`delta_test.mjs` | 方块表漂移、增量光照差分 |
| `save_*_test.mjs`、`cache_codec_test.mjs`、`stack_ops_test.mjs` | 存档、缓存与物品事务校验 |
| `worldgen_wasm_parity_test.mjs`、`parity_*` | JS/WASM/Worker 生成一致性与指纹 |
| `perf_probe.mjs`、`perf_report.mjs`、`perf_visual_quality.mjs` | 长时性能基线与三档写实光影 2K 回归 |
| `wonder_civ_count.mjs`、`wonder_site_census.mjs` | R97 方块计数与多半径站点普查 |
| `merge_wonder_save.mjs` | 个人存档合并；高风险，按需手动运行 |

## 产物目录

- `test/artifacts/wonder-civ/*-close.{png,json}`：八类近景与相机/网格元数据。
- `test/artifacts/wonder-count-2048-r97-final.json`、`wonder-site-census-r97-final.json`：R97 原始计数。
- `test/artifacts/visual-quality-browser/report.json`：浏览器功能回归最终报告。
- `test/artifacts/perf/visual-quality/run-2026-12-03-clean/results.json`：2K 三档性能原始数据。
- `docs/assets/wonder-r97/`：报告引用的八张已入库近景。
- 历史产物已归档到 `node_modules/.tmp/project-artifacts-archive-20261203/`，不属于仓库。

## 常用命令

```powershell
npm run typecheck
npm run test:contracts
npm run build
npm run verify:quick
npm run test:visual-quality
npm run test:wonder-close
npm run perf:visual-quality -- --headless --width=2560 --height=1440 --rd=16
```

## 不要随意删除

- `test/contracts/*.ts`、`contracts_manifest.mjs`、`contracts_harness.ts`
- `test/_browser_harness.mjs`、`browser_path.mjs`
- `tools/parity_entry_impl.ts`、`worldgen_wasm_parity_entry.ts`、`parity_stamp.mjs`、`parity_baseline.json`
- `docs/assets/wonder-r97/` 与 R97 原始 JSON
- `.workbuddy/` 项目记忆目录
