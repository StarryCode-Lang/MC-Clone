# MCC 架构

## 启动链路

`index.html` 只加载 `src/main.ts`。`main.ts` 初始化渲染器、WASM、缓存、存档和区块 worker，然后启动固定步长物理与逐帧渲染。运行时没有旧版全局脚本或第二套入口。

## 模块边界

| 范围 | 主要文件 | 职责 |
| --- | --- | --- |
| 配置与注册表 | `config.ts`、`blocks.ts`、`blocktables.ts` | 世界参数、设置、方块与物品定义 |
| 世界生成 | `noise.ts`、`worldgen.ts`、`world.ts` | 地形、群系、结构、区块数据与玩家编辑 |
| 光照与网格 | `lighting.ts`、`mesher.ts`、`mesher_materials.ts`、`mesh_pool.ts`、`far_columns.ts`、`far_lod.ts`、`horizon.ts`、`tileuv.ts` | 方块光、面剔除、AO、近景网格、网格与几何对象池、远景列区间编码与合并 LOD、解析地平线 |
| 流送与缓存 | `stream.ts`、`cache.ts`、`chunkcodec.ts` | worker 调度、IndexedDB 缓存和调色板+RLE 压缩 |
| 渲染与画面 | `render.ts`、`weather.ts`、`fx.ts`、`wonder_fx.ts` | 天空、天气、材质、粒子与奇观微光 |
| 玩家与交互 | `player.ts`、`input.ts`、`interaction.ts`、`targeting.ts`、`mining.ts` | 移动、碰撞、飞行、准星、方块交互与采集规则 |
| 玩法系统 | `inventory.ts`、`crafting.ts`、`furnace.ts`、`chest.ts`、`chest_lid.ts`、`fluid.ts`、`crops.ts`、`experience.ts` | 物品、合成、熔炼、容器与开盖动画、流体、农业与经验等级 |
| 生物与状态 | `entities.ts`、`mobrules.ts`、`pathfind.ts`、`survival.ts`、`armor.ts`、`effects.ts` | 生物与 AI、规则常量、A* 寻路、生命饥饿、护甲与状态效果 |
| 存档 | `save.ts`、`savedata.ts`、`save_transaction.ts`、`save_backup.ts` | 存档槽、编解码与校验、写事务与指纹、跨世界备份 |
| 界面与设备 | `creative.ts`、`creative_icon_data.ts`、`menus.ts`、`map.ts`、`touch.ts`、`touch_state.ts`、`device.ts`、`audio.ts` | 物品库 UI、静态像素图标数据、菜单、地图、触屏、设备判断和声音 |
| 启动与审计入口 | `main.ts`、`renderer_boot.ts`、`async_recovery.ts`、`debug_boot.ts`、`debug_surface.ts`、`autotest.ts`、`bench.ts`、`demo.ts` | 启动协调、渲染失败处理、可选模块重试、调试面、浏览器回归、基准和演示场景 |
| 角色模型 | `steve.ts` | 第三人称角色、手持与护甲外观 |
| 加速内核 | `src/wasm/`、`rust/mcvoxel/src/` | 地形、光照和网格化的 WASM 路径及 JS 回退 |

## 性能与内存策略

所有热路径共享三条原则：预算制、池化、脏检查。

- **对象池**：地形/远景/地平线网格复用 `mesh_pool.ts` 的 Mesh 池（WebGPURenderer 按 Object3D 缓存 RenderObject，丢弃 Mesh 即泄漏）；顶点缓冲按尺寸分级入池（`mesher.ts`）；粒子、掉落物、投掷物、生物模型全部固定容量池化，稳态零分配。
- **预算制**：区块流送、远景组与地平线重建、编辑网格重建、流体/作物 tick 都在帧预算内分批执行，自适应泵按帧时长 EMA 缩放吞吐。
- **脏检查**：HUD（血量/饥饿/护甲/经验条/罗盘）按状态键跳过重绘；网格只在数据变化时重建；天气插值目标按（天气名、视距）记忆化，不再每帧分配目标对象。
- **零分配编码**：`chunkcodec.ts` 的调色板+RLE 编码使用模块级 Int32Array 暂存游程并一次精确分配输出，消除了快速飞行时区块落盘路径上的 number[] 分配垃圾；输出字节与旧实现逐位一致（`tools/cache_codec_test.mjs` 往返验证）。

## 渲染层级

奇观世界在玩家周围 7 区块使用完整体素网格；自然世界保持 12 区块。更远处以 8×8 区块合并网格绘制，再外层使用解析高度和结构剪影构成连续地平线。玩家周围 9×9 核心区有同步保底，不等待 worker 队列，因此移动和飞行时不会把尚未生成的区块暴露在脚下。

奇观世界会降低大型造物密度，并让结构扫描网格与实际生成网格保持一致，避免多个巨构互相穿插或边缘区块被截断。巨构微光使用一个共享的点粒子批次；火焰候选和动态光源以低频重选，动画仍按显示帧率更新。

## 生成与存档

世界种子决定地形与结构。自然世界和奇观世界拥有独立的缓存命名空间与存档槽。生成算法升级时应更新相应缓存命名空间；玩家修改由存档层单独回放，不能依赖可丢弃的区块缓存。

`tools/parity_baseline.json` 保存当前奇观生成版本的固定采样指纹。任何有意改变地形或结构的提交都必须重新生成并审查该文件；普通重构必须保持指纹不变。

## 测试分层

`test/gameplay_contracts.ts` 覆盖纯规则，`test/run_autotest.mjs` 覆盖真实浏览器交互，`test/far_columns_test.mjs` 覆盖远景列区间编码，`test/render_audit.mjs` 覆盖多渲染后端和面完整性，`test/far_structure_audit.mjs` 覆盖远景结构表面交接，`test/fantasy_audit.mjs` 覆盖固定奇观场景的画面连续性与性能。`tools/` 中的检查负责 WASM 差分、缓存往返、方块表漂移和世界生成指纹。
