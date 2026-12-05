# MCC 架构

## 启动链路

`index.html` 只加载 `src/main.ts`。`main.ts` 初始化渲染器、WASM、缓存、存档和区块 worker，然后启动固定步长物理与逐帧渲染。运行时没有旧版全局脚本或第二套入口。

## 模块边界

| 范围 | 主要文件 | 职责 |
| --- | --- | --- |
| 配置与注册表 | `config.ts`、`blocks.ts`、`blocktables.ts` | 世界参数、设置、方块与物品定义 |
| 生态后处理 | `extworldgen.ts`、`wave19_ecology.ts`、`trial_site.ts` | 确定性树种/蘑菇岛/洞穴装饰与试炼密室盖章（genChunkData 指纹不变） |
| 旁表光照与试炼运行 | `wave19_light.ts`、`frosted_ice.ts`、`trial_chamber.ts`、`llama_inventory.ts` | ext 发光件 BFS 补种、霜冰渐融、试炼波次/宝库、羊驼储物 |
| 世界生成 | `noise.ts`、`worldgen.ts`、`worldgen_wonders.ts`、`world.ts` | 地形、群系、结构、区块数据与玩家编辑；奇观布局/中心/盖章段独立成 `worldgen_wonders.ts`（`worldgen.ts` 再导出，API 不变） |
| 光照与网格 | `lighting.ts`、`mesher.ts`、`mesher_materials.ts`、`mesh_pool.ts`、`far_columns.ts`、`far_lod.ts`、`horizon.ts`、`tileuv.ts` | 方块光、面剔除、AO、近景网格、网格与几何对象池、远景列区间编码与合并 LOD、解析地平线 |
| 流送与缓存 | `stream.ts`、`cache.ts`、`chunkcodec.ts` | worker 调度、IndexedDB 缓存和调色板+RLE 压缩 |
| 渲染与画面 | `render.ts`、`weather.ts`、`fx.ts`、`wonder_fx.ts` | 天空、天气、材质、粒子与奇观微光 |
| 玩家与交互 | `player.ts`、`input.ts`、`interaction.ts`、`targeting.ts`、`mining.ts` | 移动、碰撞、飞行、准星、方块交互与采集规则 |
| 玩法系统 | `inventory.ts`、`crafting.ts`、`furnace.ts`、`chest.ts`、`chest_lid.ts`、`fluid.ts`、`crops.ts`、`experience.ts` | 物品、合成、熔炼、容器与开盖动画、流体、农业与经验等级 |
| 生物与状态 | `entities.ts`、`entities_spawn.ts`、`entities_social.ts`、`mobrules.ts`、`pathfind.ts`、`survival.ts`、`armor.ts`、`effects.ts` | 生物与 AI（`updateMobs` 逐帧循环）、自然生成表与生成拍、互动 API（剪毛/染色/名牌/繁殖/驯服/骑乘/拴绳）、规则常量、A* 寻路、生命饥饿、护甲与状态效果 |
| 存档 | `save.ts`、`savedata.ts`、`save_segments.ts`、`save_transaction.ts`、`save_backup.ts` | 存档槽、编解码与校验、写事务与指纹、跨世界备份 |
| 界面与设备 | `creative.ts`、`creative_icon_data.ts`、`menus.ts`、`map.ts`、`touch.ts`、`touch_state.ts`、`device.ts`、`audio.ts` | 物品库 UI、静态像素图标数据、菜单、地图、触屏、设备判断和声音 |
| 启动与审计入口 | `main.ts`、`renderer_boot.ts`、`async_recovery.ts`、`debug_boot.ts`、`debug_surface.ts`、`autotest.ts`、`bench.ts`、`demo.ts` | 启动协调、渲染失败处理、可选模块重试、调试面、浏览器回归、基准和演示场景 |
| 角色模型 | `steve.ts` | 第三人称角色、手持与护甲外观 |
| 加速内核 | `src/wasm/`、`rust/mcvoxel/src/` | 地形、光照和网格化的 WASM 路径及 JS 回退 |

## 性能与内存策略

热路径共享三条原则：预算制、池化、脏检查。

- **对象池**：地形/远景/地平线网格复用 `mesh_pool.ts` 的 Mesh 池（WebGPURenderer 按 Object3D 缓存 RenderObject，丢弃 Mesh 即泄漏）；顶点缓冲按尺寸分级入池（`mesher.ts`）；粒子、掉落物、投掷物、生物模型全部固定容量池化，稳态零分配。
- **预算制**：区块流送、远景组与地平线重建、编辑网格重建、流体/作物 tick 都在帧预算内分批执行，自适应泵按帧时长 EMA 缩放吞吐。
- **脏检查**：HUD（血量/饥饿/护甲/经验条/罗盘）按状态键跳过重绘；网格只在数据变化时重建；天气插值目标按（天气名、视距）记忆化，不每帧分配目标对象。
- **worker 缓存失步走重派而非主线程兜底**：worker 端 LRU 缓存与主线程版本记录可能失步（缓存驱逐）；收到缓存失步信号时清版本记录后重新派发（带数据），不回退主线程重建。
- **载荷按需裁剪**：区块数据是 16×16×512 的 u16（256 KiB），实际有方块的高度通常更低；派发给 worker 的 3×3 邻域按 `maxY+1` 截断，worker 端把槽位尾部与光照装配区显式清零（不补零会残留上次数据 → 光照错 → 网格缺失）。
- **零分配编码**：`chunkcodec.ts` 的调色板+RLE 编码使用模块级 Int32Array 暂存游程并一次精确分配输出；往返正确性由 `tools/cache_codec_test.mjs` 验证。
- **合并组网格**（`src/chunk_group.ts`）：近景按 4×4 区块合并为组网格（几何拼进一份，索引加顶点基址）。区块自身 Mesh 保留为「已有几何」标记与合并数据源，但**不进场景**（不进场景 = 不产生 draw call，也不上传 GPU 缓冲）。组缓冲采用槽位式增量更新：每个区块占一个槽位，变化时只重写自己那一段，并用 three 的 `updateRanges` 做局部上传。
- **核心区同步但有上限**：玩家周围 9×9 核心区保持主线程同步生成/补光/建网（worker 建网依赖其端 3×3 邻域缓存，缓存与主线程数据可能不同步，主线程路径每次取最新邻因、自愈）。核心区每帧最多处理 1 块，约束单帧尖峰。
- **增量内存清扫**：区块释放/回收走跨帧游标增量扫描，仅在玩家跨区块时重扫。
- **帧内 DOM 脏检查**：HUD 状态条/经验条/名牌/罗盘等「值变化才写」或缓存元素引用，避免每帧 inline style 写入引发样式重算与布局抖动。

## 渲染层级

奇观世界在玩家周围 7 区块使用完整体素网格；自然世界保持 12 区块。更远处以 8×8 区块合并网格绘制，再外层使用解析高度和结构剪影构成连续地平线。玩家周围 9×9 核心区由主线程同步填充（每帧至多 1 块），移动和飞行时不会把尚未生成的区块暴露在脚下。

近景完整网格按 4×4 区块合并为组网格后绘制：组是绘制单位，区块仍保留自己的几何供合并与远景交接使用。

奇观世界降低大型造物密度，并让结构扫描网格与实际生成网格保持一致，避免巨构互相穿插或边缘区块被截断。巨构微光使用一个共享的点粒子批次；火焰候选和动态光源以低频重选，动画仍按显示帧率更新。

## 生成与存档

世界种子决定地形与结构。自然世界和奇观世界拥有独立的缓存命名空间与存档槽。生成算法升级时应更新相应缓存命名空间；玩家修改由存档层单独回放，不能依赖可丢弃的区块缓存。

存档落盘为「固定段 + 每区块分片」两层：固定段（玩家/物品栏/实体/各子系统状态）逐段单独存记录并按段级指纹判断是否重写；区块编辑按分片单独存记录，只写变动分片。读取先找分段清单，清单缺失或任一层指纹不符则回退旧版单条大记录；首次分段写入成功后在同一事务删除旧记录。`restoreBackup` / `importWorldBackup` / `clearSave` 同时覆盖新旧两种格式。

`tools/parity_baseline.json` 保存当前奇观生成版本的固定采样指纹。任何有意改变地形或结构的提交都必须重新生成并审查该文件；普通重构必须保持指纹不变。

## 测试分层

验证分档，档位越深耗时越长：日常改代码用最浅档，收官/提交前用最深档。

| 档位 | 命令 | 内容 |
| --- | --- | --- |
| 契约 | `npm run test:contracts` | 91 个契约按 `test/contracts_manifest.mjs` 分 5 组进程内复用（纯 node、无浏览器依赖；组间并行、组内顺序 + `globalThis` 快照/恢复隔离）。verify 启动时清单与 `test/contracts/*.ts` 目录对账，漏登/多登直接 FATAL；`meta_contract_manifest` 再断言一次。只跑指定契约：`node test/verify.mjs --contracts-only batch6c trading` |
| 快验 | `npm run verify:quick` | 增量 typecheck + 核心契约抽样 + 核心工具检查 + 结构奇偶 5 区域分片（跳过 delta 差分与全量契约） |
| 全量 | `npm run verify` | 主 typecheck + 全部契约/5 组 + node 侧步骤（有界并发 6）+ 结构奇偶 5 区域分片 + 浏览器 autotest 104 例（4 个 Chrome 分片并行，父进程并集校验）；两个 verify 可并行（临时 bundle 按 pid 隔离） |
| 收官 | `npm run verify:full` | 全量 + delta 模糊测试深层档（3000 步）+ 双渲染冒烟 + 远景/奇观/视点/触屏/窄屏/模式按钮响应式审计（GPU 敏感项串行收尾） |

最终 release 轮证据（`test/artifacts/r95-candidate/`）：独立 typecheck 与生产 build PASS；`verify:full` 最终有效轮 120/120、0 FAIL、0 aborted（376.3s）；真实 Chrome 验收 63/63、0 console error。基线轮 `verify:full` 失败短路退出码 1，无同合同成功基线耗时可比。

分层内容：`test/gameplay_contracts.ts` 覆盖纯规则，`test/run_autotest.mjs` 覆盖真实浏览器交互（104 例，4 分片；逐例耗时打在 `TIMING:` 汇总行里），`test/far_columns_test.mjs` 覆盖远景列区间编码，`test/render_audit.mjs` 覆盖多渲染后端和面完整性，`test/far_structure_audit.mjs` 覆盖远景结构表面交接，`test/fantasy_audit.mjs` 覆盖固定奇观场景的画面连续性与性能。契约分组与用例清单分别由 `test/contracts_manifest.mjs`、`test/autotest_manifest.mjs` 维护；`test/contracts_group_runner.mjs` + `test/contracts_preload.mjs` 负责组内复用与全局隔离，`test/contracts_bundle_cache.mjs` 缓存 rolldown bundle。`tools/` 中的检查负责 WASM 差分、缓存往返、方块表漂移和世界生成指纹（清单见 `tools/README.md`）。

### 时间预算与并发

- **有界并发**：契约与 node 侧步骤共用一个 worker pool，默认并发 6（`MCC_TEST_JOBS` 可覆盖）。无界 spawn 会同时拉起大量 rolldown 打包进程，在 Windows 上打满页面文件，表现为大批契约「假失败」而串行单跑全绿。
- **深层档按需**：delta 光照差分模糊测试默认 1000 步、深层档 3000 步。两档跑的是同一条确定性编辑序列的前缀（见 `tools/delta_test.mjs` 注释中的前缀性证明），深层档不丢任何差分覆盖，只是加长。
- **浏览器并行与串行**：`verify` 主池把 autotest 104 例分 4 个 Chrome 页面并行执行（分片数见 `test/autotest_manifest.mjs` 的 `AUTOTEST_SHARDS`），与 node 组同时跑；GPU 敏感的深层审计（双渲染冒烟/远景/奇观/视点/触屏）在 `verify:full` 串行收尾，避免互抢导致假失败。
- **浏览器 autotest 跑生产构建**：`test/run_autotest.mjs` 默认先 `vite build` 再用 `tools/local_server.mjs` 静态服务 `dist/`，测的就是玩家拿到的产物；`--dev` 可强制走 vite dev server，构建失败自动回退。分片参数 `--shard/--shards` 只改变页面分工，父进程按 `autotest_manifest` 的 `ALL_TESTS` 校验并集；单跑不带分片仍是单页全量。
- **契约清单以 manifest 为事实源**：`test/contracts_manifest.mjs` 维护契约的 5 组划分；`verify.mjs` 启动时与 `test/contracts/*.ts` 目录对账，漏登/多登直接 FATAL，`meta_contract_manifest` 再断言一次。
- **契约分组与隔离**：分组按实测耗时 LPT 贪心；组内顺序 import，跨契约的 `globalThis` 污染由 `contracts_group_runner` 快照/恢复隔离；rolldown bundle 按源码/契约/版本缓存，任一变化即失效，断言照常执行。
- **typecheck 去重**：data/worldgen/worker/wasm 子配置只额外开启 `noImplicitAny`/`noImplicitReturns`，这两项已并入主 tsconfig 且主配置 include 覆盖全部 `src+tools`；verify 只跑主配置，单独排障仍可用 `npm run typecheck:*`。
- **失败短路**：任一作业失败即 kill 自己 spawn 的进程树，未启动作业记为 FAIL，输出项数固定；失败日志按作业标签落在 `node_modules/.tmp/verify-fail-*.log`。
