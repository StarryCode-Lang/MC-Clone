# MCC 架构

## 启动链路

`index.html` 只加载 `src/main.ts`。`main.ts` 初始化渲染器、WASM、缓存、存档和区块 worker，然后启动固定步长物理与逐帧渲染。运行时没有旧版全局脚本或第二套入口。

## 模块边界

| 范围 | 主要文件 | 职责 |
| --- | --- | --- |
| 配置与注册表 | `config.ts`、`blocks.ts`、`blocktables.ts` | 世界参数、设置、方块与物品定义 |
| 世界生成 | `noise.ts`、`worldgen.ts`、`world.ts` | 地形、群系、结构、区块数据与玩家编辑 |
| 光照与网格 | `lighting.ts`、`mesher.ts`、`mesher_materials.ts`、`far_columns.ts`、`far_lod.ts`、`horizon.ts`、`tileuv.ts` | 方块光、面剔除、AO、近景网格、远景列区间编码与合并 LOD、解析地平线 |
| 流送与缓存 | `stream.ts`、`cache.ts`、`chunkcodec.ts` | worker 调度、IndexedDB 缓存和压缩 |
| 渲染与画面 | `render.ts`、`weather.ts`、`fx.ts`、`wonder_fx.ts` | 天空、天气、材质、粒子与奇观微光 |
| 玩家与交互 | `player.ts`、`input.ts`、`interaction.ts`、`targeting.ts` | 移动、碰撞、飞行、准星和方块交互 |
| 玩法系统 | `inventory.ts`、`crafting.ts`、`mining.ts`、`furnace.ts`、`chest.ts`、`fluid.ts`、`experience.ts` | 物品、合成、采集、熔炼、容器、流体与经验等级 |
| 生物与状态 | `entities.ts`、`survival.ts`、`armor.ts`、`effects.ts`、`save.ts`、`savedata.ts` | 生物、生命饥饿、护甲、状态效果、世界存档和迁移 |
| 界面与设备 | `creative.ts`、`creative_icon_data.ts`、`menus.ts`、`map.ts`、`touch.ts`、`audio.ts` | 物品库 UI/状态、静态像素图标数据、菜单、地图、触屏和声音 |
| 启动与审计入口 | `main.ts`、`renderer_boot.ts`、`debug_boot.ts`、`autotest.ts`、`bench.ts`、`demo.ts` | 启动协调、渲染失败处理、调试面、浏览器回归、基准和演示场景 |
| 角色模型 | `steve.ts` | 第三人称角色与手持模型，不参与地图/背包状态管理 |
| 加速内核 | `src/wasm/`、`rust/mcvoxel/src/` | 地形、光照和网格化的 WASM 路径及 JS 回退 |

## 渲染层级

奇观世界在玩家周围 7 区块使用完整体素网格；自然世界保持 12 区块。更远处以 8×8 区块合并网格绘制，再外层使用解析高度和结构剪影构成连续地平线。玩家周围 9×9 核心区有同步保底，不等待 worker 队列，因此移动和飞行时不会把尚未生成的区块暴露在脚下。

奇观世界会降低大型造物密度，并让结构扫描网格与实际生成网格保持一致，避免多个巨构互相穿插或边缘区块被截断。巨构微光使用一个共享的点粒子批次；火焰候选和动态光源以低频重选，动画仍按显示帧率更新。

## 生成与存档

世界种子决定地形与结构。自然世界和奇观世界拥有独立的缓存命名空间与存档槽。生成算法升级时应更新相应缓存命名空间；玩家修改由存档层单独回放，不能依赖可丢弃的区块缓存。

`tools/parity_baseline.json` 保存当前奇观生成版本的固定采样指纹。任何有意改变地形或结构的提交都必须重新生成并审查该文件；普通重构必须保持指纹不变。

## 测试分层

`test/gameplay_contracts.ts` 覆盖纯规则，`test/run_autotest.mjs` 覆盖真实浏览器交互，`test/far_columns_test.mjs` 覆盖远景列区间编码，`test/render_audit.mjs` 覆盖多渲染后端和面完整性，`test/far_structure_audit.mjs` 覆盖远景结构表面交接，`test/fantasy_audit.mjs` 覆盖固定奇观场景的画面连续性与性能。`tools/` 中的检查负责 WASM 差分、缓存往返、方块表漂移和世界生成指纹。
