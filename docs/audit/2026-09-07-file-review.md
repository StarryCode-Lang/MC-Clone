# 逐文件审查索引

基线：41def8495ab9e765991b572e5107dea46de52971。范围为本轮开始时 87 个 Git 跟踪文件；新增审查文档不计入。

本索引记录每个文件的审查关注点，不表示每个文件都有缺陷，也不表示第三方依赖经过完整审计。它是开始执行时的文件快照；执行后的状态、验证命令和未完成边界以 [执行记录](2026-09-07-execution-record.md) 为准。证据分级、详细步骤、依赖及验收见 [优化执行方案](2026-09-07-optimization-plan.md)。行数与 SHA-256 见 [文件清单](2026-09-07-file-inventory.json)。

| 文件 | 行数 | 批次 | 审查关注点 |
| --- | ---: | --- | --- |
| .gitignore | 7 | B21 | 检查构建与临时产物忽略范围。 |
| .openai/hosting.json | 7 | B21 | 托管配置与生产产物契约；本轮未部署。 |
| README.md | 61 | B21 | 运行版本、启动方式与验证说明需同步。 |
| dev.bat | 5 | B21 | 开发入口与失败退出约定。 |
| docs/architecture.md | 37 | B20/B21 | 模块职责、实际依赖与文档漂移。 |
| docs/minecraft-alignment.md | 79 | C01—C08 | 区分已实现机制与原版对齐候选。 |
| index.html | 274 | B17/B19 | 页面语义、触屏布局、加载失败反馈。 |
| package-lock.json | 1151 | B21 | 锁定依赖、Node 约束与直接依赖完整性。 |
| package.json | 24 | B00/B21 | 测试入口、运行版本与依赖归类。 |
| rust/mcvoxel/Cargo.lock | 8 | B06/B21 | 内核可复现构建与源码二进制对应。 |
| rust/mcvoxel/Cargo.toml | 15 | B06/B21 | 内核构建契约。 |
| rust/mcvoxel/src/lib.rs | 117 | B06 | 光源记录预留 16 字节与实际 20 字节不一致。 |
| rust/mcvoxel/src/lighting.rs | 298 | B06/B10 | 光源步长、区域边界与增量光照契约。 |
| rust/mcvoxel/src/mesher.rs | 565 | B06/B20 | 输出缓冲、材质表及 JS/WASM 语义一致性。 |
| rust/mcvoxel/src/noise.rs | 53 | B05/B15 | 种子与跨后端确定性。 |
| rust/mcvoxel/src/worldgen.rs | 173 | B05/B15 | 生成输入与结构指纹兼容。 |
| src/atlas.ts | 430 | B18/C08 | 保留像素图集契约；图标复用与材质可辨性候选。 |
| src/audio.ts | 119 | B19/C08 | 初始化音量覆盖设置；声音并发与衰减候选。 |
| src/blocks.ts | 191 | B20/C01 | 方块和物品规则集中定义。 |
| src/blocktables.ts | 78 | B20 | 规则表与运行时语义漂移；现已由表漂移检查覆盖 54 个块、41 个生成 ID 和 0..255 ABI 域。 |
| src/cache.ts | 203 | B11 | 数量、LRU、待写最新值与 flush 生命周期。 |
| src/chest.ts | 232 | B01/B04 | 快速移动共享对象清零；容器关闭状态。 |
| src/chunkcodec.ts | 87 | B11 | 未知、截断和非法编码的拒绝路径。 |
| src/chunktypes.ts | 36 | B07/B08 | 区块版本与消息契约显式化。 |
| src/config.ts | 223 | B00/B19 | URL 被设置覆盖；有效配置与解析边界。 |
| src/crafting.ts | 135 | B01/B04 | 合成先扣料、输出失败；关闭与锁定状态。 |
| src/creative.ts | 621 | B14/B18/C07 | 图标资源生命周期、分类搜索候选。 |
| src/device.ts | 9 | B17 | 设备能力与横屏触控布局覆盖。 |
| src/entities.ts | 387 | B03/B14/B16 | 恢复幂等性、私有资源释放、投射物碰撞。 |
| src/fluid.ts | 183 | B13/C03 | 批量改块成本、坐标编码与模拟 tick。 |
| src/furnace.ts | 349 | B01/B04/B18 | 转移守恒、输入释放与每帧 UI 重建。 |
| src/fx.ts | 385 | B14/C08 | 动态对象资源与视觉效果预算。 |
| src/globals.d.ts | 7 | B20 | 测试暴露接口、天空对象、容器钩子和渲染状态的全局类型边界。 |
| src/input.ts | 190 | B04/B17 | 焦点、暂停、锁定和快捷键适用状态。 |
| src/interaction.ts | 331 | B01/B16 | 物品交易与射线、放置、实体交互一致性。 |
| src/inventory.ts | 193 | B01/B18/C01 | 转移、容量规划、游标堆和 UI 更新粒度。 |
| src/lighting.ts | 205 | B06/B10 | 20 字节光源写入；区域扩展保留已有光数据。 |
| src/main.ts | 759 | B04/B13/B19/B20 | 模拟暂停、帧预算、初始化与运行时测试耦合。 |
| src/map.ts | 325 | B17/B18 | 尺寸、探索更新频率与跨职责代码。 |
| src/menus.ts | 217 | B02/B03/B04 | 加载前判断存档；新建世界与状态流转。 |
| src/mesher.ts | 1251 | B07/B09/B13/B14 | 调度预算、LOD、缓冲复用与资源释放。 |
| src/mining.ts | 57 | B20 | 保留集中采集规则，扩展时同步契约测试。 |
| src/noise.ts | 37 | B05/B15 | 种子与生成确定性，避免随意改指纹。 |
| src/player.ts | 207 | B04/B16 | 落地、入水和暂停时运动状态。 |
| src/render.ts | 142 | B19 | 初始化与 SMAA 失败路径；设置有效值。 |
| src/save.ts | 203 | B02/B03 | 事务成功前清 dirty；恢复与脏标记覆盖。 |
| src/savedata.ts | 96 | B03 | 结构、ID、数值边界和旧档迁移。 |
| src/stream.ts | 338 | B08/B09 | 请求身份、漏调度、超时与近区覆盖。 |
| src/survival.ts | 139 | B02/B04/B16 | 暂停中饥饿变化、保存标记与出生安全。 |
| src/targeting.ts | 64 | B16 | 遮挡、射线起点和第三人称一致性。 |
| src/tileuv.ts | 23 | B00/B20 | tileOrigin 契约及 JS/WASM 渲染验证。 |
| src/touch.ts | 450 | B04/B17 | 按压生命周期、菜单关闭与横竖屏切换。 |
| src/touch_state.ts | 21 | B04 | 清除动作与实际触点状态的一致性。 |
| src/wasm/kernel.ts | 130 | B06/B20 | ABI 步长、缓冲范围与方块表。 |
| src/wasm/mcvoxel.wasm | 二进制 | B06/B21 | 已核对实际导出与 offsets；重建后校验来源。 |
| src/wasm/registry.ts | 8 | B20 | 类型注册与内核加载职责。 |
| src/wasm/wasm.ts | 26 | B08/B19 | 内核失败回退与初始化边界。 |
| src/wasm/worker.ts | 162 | B05/B07/B08 | 种子、缓存所有权、版本和错误消息。 |
| src/weather.ts | 120 | B04/C08 | 暂停时间源、天气预算与室内遮挡候选。 |
| src/wonder_fx.ts | 108 | B14/B15/B17 | 结构描述复用、效果资源与减少动态效果。 |
| src/world.ts | 168 | B10/B13/B14 | 高度/顶部类型/光照更新与区块留存。 |
| src/worldgen.ts | 974 | B05/B15 | 种子、村庄间距与水晶随机序列跨区块一致性。 |
| start.bat | 6 | B21 | 构建失败时停止启动旧产物。 |
| test/artifacts/fantasy-audit.json | 44 | B00/B12 | 本轮已刷新；含单独运行的 p50/p95/p99、长帧、drawCalls、提交/WASM SHA。 |
| test/artifacts/fantasy-viewpoints/audit.json | 95 | B00/B12 | 本轮已刷新；五个视点含核心覆盖、proxy 近区与重叠断言。 |
| test/artifacts/render-audit.json | 101 | B00/B12 | 本轮已刷新；WASM/JS/worker/WebGPU 四路径和 LOD 交接使用当前统计口径。 |
| test/compass_check.js | 40 | B17 | 已有罗盘回归通过，保留方向约定。 |
| test/fantasy_audit.mjs | 120 | B00/B12 | 有效配置、单帧统计与重复测量。 |
| test/fantasy_viewpoints_audit.mjs | 107 | B00/B12/B21 | 有效视距、统计与端口隔离。 |
| test/long_exploration_audit.mjs | 新增 | B12/B14/B21 | 20 分钟重复路线检查区块、缓存、JS 堆、GPU 资源平台和核心覆盖。 |
| test/gameplay_contracts.ts | 57 | B01/B16/B20 | 现有 721 检查通过；补真实缺陷契约。 |
| test/render_audit.mjs | 135 | B00/B12 | JS coverage、各后端 LOD 交接断言。 |
| test/run_all.mjs | 34 | B00/B21 | 子进程失败必须向上传播。 |
| test/run_autotest.mjs | 142 | B00/B21 | 用例完整性、CDP 超时与进程复用约定。 |
| test/run_contracts.mjs | 20 | B21 | 运行版本与测试入口可复现性。 |
| test/touch_audit.mjs | 101 | B04/B17/B21 | 合成事件边界、真实多点及端口隔离。 |
| tools/bench_node.mjs | 266 | B12 | 内核微基准不能替代浏览器帧性能。 |
| tools/build_wasm.mjs | 16 | B06/B21 | 源码、工具链与二进制构建追溯。 |
| tools/cache_codec_test.mjs | 77 | B11 | 往返通过；增加损坏输入拒绝检查。 |
| tools/delta_test.mjs | 161 | B00/B10 | 差异发生时未返回失败码；保留差分验证。 |
| tools/mesh_stats.mjs | 124 | B12 | 网格指标与浏览器渲染指标分别解释。 |
| tools/parity_baseline.json | 55 | B05/B15 | 冻结旧指纹，不覆盖以掩盖生成变化。 |
| tools/parity_entry_impl.ts | 47 | B05/B15 | 生成样本入口与后端实际配置。 |
| tools/save_roundtrip_test.mjs | 155 | B02/B03 | 13 组通过但未覆盖事务失败。 |
| tools/structure_parity_check.mjs | 59 | B00/B15 | 检查历史区域遗漏、重复与版本。 |
| tools/table_drift_check.mjs | 168 | B20 | 补齐全部 ID 与完整语义，避免检查假完整。 |
| tsconfig.json | 15 | B20/B21 | 已默认启用全仓 strict；data/worldgen/worker/WASM 另有独立严格边界检查。 |
| src/types.ts | 新增 | B20 | 纯数据、worker 协议、WASM 视图和调试面类型边界。 |
| src/debug_surface.ts | 新增 | B20 | 自动化/诊断全局挂载的唯一注册入口。 |
| vite.config.ts | 11 | B19/B21 | 生产拆包与 worker/WASM 加载约定。 |
