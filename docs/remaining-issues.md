# 剩余问题总清单（2026-11-22 · R92 收口）

> 本文档是 R91「遗留问题总清单」的收口版。R91 关闭了 **P1 6 条、P2 4 条、工程遗留 5 条**并落地 9 项内容边界；
> **本轮（R92）把第五节列出的「需新系统/新资产的扩展项」全部实现**，并补齐若干「已实现但不够充分」的 wiki 语义。
> 仅保留真正属于设计取舍的简化项（第四节），不再作为缺陷跟踪。
>
> **当前基线（本机 i7-11370H / Intel Iris Xe，2026-11-22 实测）**
> - `npm run test:contracts` → **VERIFY PASS，96 项 / 22.2s**（91 契约 / 5 组）
> - `npm run verify` → **VERIFY PASS，110 项（本机 42.5s；高负载 132.5s 亦 PASS）**（主 typecheck + 91 契约 + 11 node 步骤 + parity 5 分片 + 浏览器 autotest 104 项）
> - `npm run verify:quick` → **VERIFY PASS，14 项**（日常验收）
> - `npm run verify:full` → **VERIFY PASS，117 项**（delta 3000 步 + 双渲染冒烟 + 远景/奇观/11 视点/触屏/模式按钮 10 视口全绿）
> - `npm run test:all` → **TEST:ALL PASS**（104 用例逐进程兼容入口）
> - `node tools/table_drift_check.mjs` → **TABLE DRIFT CHECK: OK**（2048 项 flags/LB/LE/EM 全一致）
> - `node tools/save_roundtrip_test.mjs` → 全 PASS（含 R92 新行形状）
> - 配方 **488**、附魔 **42**、成就 **76**、浏览器 autotest **104 项**、契约 **91**、图集 **16×45 = 720 槽**、`WORLDGEN_VERSION 39`、世界普查 **52 类**
>
> 对照来源：minecraft.wiki 的 `/w/Leaves`、`/w/Frosted_Ice`、`/w/Trial_Spawner`、`/w/Vault`、`/w/Trial_Key`、
> `/w/Monster_Spawner`、`/w/Llama`、`/w/Beacon`、`/w/Enchanting_Table`、`/w/Brewing_Stand`、`/w/Hopper` 等条目，
> 以及本项目 `docs/minecraft-alignment.md` 里逐系统记录的「仍简化」段。

---

## 一、R91 第五节扩展项：全部关闭

| 扩展项 | R92 实现 | 证据 |
|---|---|---|
| 自然群系 / 树种 / 巨型菌 / 滴水石自然生成 | 新树叶 6 树种（云杉/白桦/丛林/金合欢/深色橡木/红树，ext 1000-1005，EXT_GRID 主通道）；新增白桦林、丛林巨树、深色橡木 2×2、红树气生根，并把既有针叶林/热带草原冠层升级为真实叶型；512 格 cell 蘑菇岛（菌丝体 + 巨型蘑菇）、灰化土/砂土斑块、既有空气腔里的滴水石锥/滴水石块、自然海带柱、丛林原木挂可可果、洞穴顶部发光浆果藤、竹林边缘补竹。全部 `hash2` 确定性，只在 ext 后处理通道写格，`genChunkData` 指纹零污染；`WORLDGEN_VERSION 38→39` 使缓存命名空间失效（parity 基线仅更新版本字段）。 | `src/wave19_ecology.ts`、`src/extworldgen.ts`、`src/config.ts`、`tools/parity_baseline.json`、`test/contracts/wave19_ecology.ts`（23 checks） |
| 旁表光源真实 BFS / 真霜冰 | 灵魂火把、灵魂灯笼、紫水晶芽簇、信标等 ext 旁表发光件由 `seedExtLights` 在 wasm/JS BFS 之后按 `EMISSION[id]` 补种并 6 邻衰减扩散（`lightBlocks` 阻断 / `lightExtra` 额外衰减），全量与增量光照两条路径都接线；冰霜行者不再生成永久 ICE，而是 FROSTED_ICE（ext 1006 / tile 710），5s 未再次踩踏融回 WATER（1s 节拍、≤64 格/拍）。 | `src/wave19_light.ts`、`src/frosted_ice.ts`、`src/lighting.ts`、`src/player.ts`、`test/contracts/wave19_light.ts`（43 checks） |
| 羊驼储物 UI | 手持箱子右键装箱（仅成年羊驼），格数 = max(3, strength×3)；已装箱空手/潜行右键打开 27 格通用容器面板（复用 chest.openChest 的外部 storage + 标题）；地毯让位既有骑乘分支。存档扩展行尾部追加序列化槽位 JSON（长度 16/18/19/21），`savedata.validateSaveData` 同步白名单 + JSON 上界校验，旧档 6/7/8/9/15/17/18/20 行完全兼容。 | `src/llama_inventory.ts`、`src/mob_save.ts`、`src/savedata.ts`、`src/interaction.ts`、`test/contracts/wave19_llama.ts`（32 checks） |
| 试炼波次与宝库钥匙 | 试炼密室大厅中央盖章 TRIAL_SPAWNER（ext 1007/1008，幂等 u16 直写 + 坐标表登记），玩家 16 格内激活开 3 波 × 3 只（确定性哈希三选一，40s 超时保护，60s 冷却），通关必掉试炼钥匙 1 + 绿宝石 1-3；宝库（1009/1010）+ IT_TRIAL_KEY(1845) 开锁一次性切换状态并喷出绿宝石/钻石/铁锭。0.5s 节拍、≤8 笼/拍；掉落出口经 `registerTrialDropSink` 接 fx.spawnDrop，避免生成图引入 three。 | `src/trial_chamber.ts`、`src/trial_site.ts`、`src/spawner_registry.ts`、`src/extworldgen.ts`、`src/main.ts`、`src/interaction.ts`、`test/contracts/wave19_trial.ts`（30 checks） |
| 刷怪笼第 7 型（凋灵骷髅） | 旧边界「KERNEL_ID_COUNT=2048 已满」解除：BLOCKS+ITEMS 双表实测空闲段 1000-1023，取 1011 注册 SPAWNER_WITHER，`SPAWNER_IDS` 7 型全链（EXT_GRID / OPAQUE / EXT_SOLID / spawnerMobOf / spawnerIdOfMob / 刷怪蛋配置）同步，无需扩内核位宽。 | `src/blocktables.ts`、`src/spawner.ts`、`test/contracts/r88_hostile_spawners.ts`、`wave19_trial.ts` |

## 二、完成得不够充分、本轮补齐的 wiki 语义

| 系统 | 此前简化 | R92 补齐 |
|---|---|---|
| 附魔台书架 | 5×5 全 24 位按方块类型计数，不查间隙（贴着附魔台的书架也算） | 只认 5×5 外环 16 位 × 两层（上限 32/15），且书架与附魔台之间的间隙格必须是空气（官方 one-block air gap）；浏览器 autotest 同步改成官方布局 |
| 信标 | 增益按等级固定、无光束、方块光注释称 637 超界未实现 | 官方 5 选 1（速度/急迫/抗性提升/跳跃提升/力量），等级 3+ 双选、等级 2/4 附赠生命恢复 I/II；右键信标开动态 UI（数据层与 DOM 分离）；additive 圆柱光束按所选效果取色；`EMISSION[637]=15` 经旁表光源通道真实参与光照 |
| 酿造反馈 | 完成无音/无粒子 | `sndBrewDone`（上扬双音，支持 PannerNode 摆位）+ `spawnBrewParticles`（8 颗紫/品红短寿命粒子、重力参与）在酿造结算点接线；另提供 `sndBeaconActivate` 备用音色 |
| 漏斗 ↔ 熔炉 | 三条相对位置路径语义不完整 | 上方漏斗→输入槽（只收可熔炼物）、侧面漏斗→燃料槽（只收 `furnace.isFuel`）、下方漏斗→产物格（只抽物品不动经验）；判定表唯一来源仍是 furnace.ts；顺手修 0.4-0.1-0.3 浮点残差吞拍 |
| 图集容量 | 8×88=704 槽用满，新增内容只能复用他族槽 | `ATLAS_ROWS 88→90 / ATLAS_COLS 8→16`（720 槽），6 处同步点一次改完（tileuv / atlas 画布 / mesher_materials / far_lod / mesher.rs / render_audit 反解）并重建 `src/wasm/mcvoxel.wasm`；新占 [704, 714] 11 张，账本基线抬到 715，余 5 槽 |

## 三、工程收口

> **R92 热修复（WebGPU 黑屏）**：初版把图集扩成 8×90（画布 1024×11520），超过 WebGPU
> `maxTextureDimension2D = 8192`，`CreateSharedTextureMemoryFromD3D12Resource` 失败 →
> `WebGPU Device is Lost` → 3D 画面全黑（DOM HUD 仍正常）。改为 **16 列 × 45 行 = 720 槽**
> （画布 2048×5760，tile 索引 0-719 不变），六处同步点全部按 `ATLAS_COLS/ATLAS_ROWS` 推导；
> `atlas_capacity` 新增宽高 ≤8192 回归断言，重建 wasm。真实 Chrome 截图确认地形/树木/天空正常渲染。


1. **注册表**：本轮 12 个新方块 ID 1000-1011（双表空闲段实测，避开 256-267 的染料物品号段），全部整格 EXT_GRID；新物品 IT_TRIAL_KEY=1845 + 程序化像素图标。方块/物品撞号由 `redstone_ext` 契约守护。
2. **内核表一致性**：`LEAVES_FAMILY` / `isLeavesBlock` 把「树叶透光衰减 1」从单一 LEAVES 扩到 7 种树叶；`LIGHT_BLOCK_IDS`、`LE`、`blocks.lightBlocks/lightExtra`、`tools/delta_test.mjs` 硬拷贝、`tools/table_drift_check.mjs` 的 2048 项断言同步（TABLE DRIFT CHECK: OK）。
3. **存档**：新增 16/18/19/21 行形状，超长纯数字行仍被拒（旧回归守卫保留）；`save_roundtrip_test.mjs` 全 PASS。
4. **快捷模式按钮 + 视口自适应**：HUD 常驻「生存 · V / 创造 · V」按钮（鼠标未锁定/暂停/主菜单可点、游玩中按 V），触屏独立 `#tBtnMode`；`config._setCreative` 经 `__syncModeButton` 让 V / 按钮 / `/gamemode` / 读档 / demo 全部同步按钮文字与配色；未锁定时的 V 由 `mode_button.ts` 补齐（输入框聚焦跳过）。按钮不写死像素：`layoutModeButton()` 按视口实测在「指南针/debug 下方右侧 → 左上角 → 快捷栏上方左/右」四个锚点中选第一个不冲突的，字号/内边距/最小宽度随 `min(vw,vh)` 缩放；硬约束是不出视口、不压住指南针/状态条/快捷栏/经验条/触屏按钮（状态条与快捷栏是 bottom 定位，按视口几何直接算，避免 ResizeObserver 只观察尺寸不观察位置的时序问题）；`resize` / `orientationchange` / `ResizeObserver(debug 等)` 触发重排；触屏下 HUD 按钮由 CSS 隐藏、只留 `#tBtnMode`。`test/mode_button_layout_audit.mjs` 在 10 组视口（1920×1080 → 320×240）逐一断言，已纳入 `verify:full`。
5. **契约**：新增 7 个契约（wave19_beacon 76 / wave19_light 43 / wave19_polish 42 / wave19_ecology 23 / wave19_llama 32 / wave19_trial 30 / wave19_mode_button 17 checks），`test/contracts_manifest.mjs` 91 契约 / 5 组；所有旧契约的过期断言（图集 88/704、WG 38、刷怪笼 6 型、存档白名单、桩导出）逐项同步，无断言削弱。
6. **浏览器用例**：`TEST:enchant` 改官方书架布局；`TEST:amethyst` 的「无晶洞区块 ext 恒空」断言升级为「连续两次 stampWorldgenExt 旁表快照一致」（生态后处理会写旁表，旧断言已过期）。
7. **缓存/parity**：`WORLDGEN_VERSION 39` 使 ext 后处理改动对旧缓存失效；`genChunkData` 输出不变，parity 5 区域指纹全 PASS（基线仅改版本字段）。

## 四、仍保持的刻意简化（by design，不是缺陷）

- **信标选择不落档**：会话内 Map，重载回落默认速度（避免为 UI 状态扩存档 schema）。
- **霜冰单阶段融化**：官方 4-7s 分档渐融，本项目统一 5s 一次融回水（无 4 个年龄状态与裂纹贴图）。
- **试炼波次口径**：3 波 × 3 只、40s 超时、60s 冷却、战利品表为项目近似；不含不祥试炼钥匙/不祥宝库、宝库开锁逐帧动画（用 ID 切换 + 掉落喷出近似）。
- **世界生成**：`heightAt` 不可改写（parity 约束），蘑菇岛落在既有浅滩/海岸列而非生成新陆地；巨型菌沿用固定 5×5 冠、玄武岩柱固定高度；红树气生根用原木近似；KELP 单 ID 柱状复用，无独立 KELP_PLANT。
- **光照**：旁表光源通道是 JS 侧二次 BFS，不是内核旁表光源 ABI（不改 wasm 光源表结构）；树叶六树种共用整格立方几何，无 fancy/快速 graphics 双面渲染差异。
- **既有历史边界**：床侧面不分床架/被面、箱子大箱接缝贴图、配方书无解锁进度、雪屋地下室/前哨站笼子/沉船多船型等结构细节仍为项目简化（详见 `docs/minecraft-alignment.md`「未宣称完成的部分」）。

## 五、复验命令

```bash
npm run typecheck                        # 主 tsc（五路已合一）
npm run test:contracts                   # 91 契约 / 5 组 / 95 项
npm run verify                           # 收官门 109 项（可并行）
npm run verify:full                      # 深档（delta 3000 步 + 双渲染冒烟 + 远景/奇观/11 视点/触屏）
npm run verify:quick                     # 日常 14 项
node tools/table_drift_check.mjs         # 内核表一致性
node tools/save_roundtrip_test.mjs       # 存档编解码
node tools/structure_parity_check.mjs --baseline tools/parity_baseline.json
node tools/build_wasm.mjs                # 改 mesher.rs 后重建 wasm
```

## 提交

- 上一检查点：`2b00d6e`（R91 收口 + 忽略本地记忆目录）
- 本轮实跑：`verify` 110 项（本机 42.5s；高负载 132.5s 亦 PASS）、`verify:full` 117 项、`test:contracts` 96 项 / 22.2s、`verify:quick` 14 项，全部 PASS。
- 本轮提交：见 `git log -1`（R92 全边界收口；91 契约 / 109 项 verify / 图集 16×45 = 720 槽 / WG 39）。
# R93：性能 / 交互 / 全文件审计（本轮）

> R94（2026-11-29，v12.4.0，推送 GitHub 前收官）已在本清单之上完成：音频节点泄漏修复（onended 断链）、
> STAIR_FACING 只增不减修复（setBlock 覆盖路径挂 `__mcStairFacingDrop`）、test:ux 就绪竞态修复（10/10）、
> UI 交互批 27 项（P0：创造库搜索 e 关库 / 告示牌编辑器不释放输入）、流送与网格化每帧分配清扫
> （待加载队列 Int32Array 化，fly p95 22.2→11.3ms、帧率 83.4→87.0）、契约桩库二阶瘦身（contracts 再 −845 行）、
> 大清洗与 GitHub 正规化；量化见 docs/perf-optimization.md「R94 收尾轮」。

> 量化报告见 docs/perf-optimization.md；本节只记录**本轮修掉的真实缺陷**。

## 一、修掉的玩法/交互缺陷（审计发现，均为用户可见）

| 问题 | 位置 | 影响 | 修复 |
|---|---|---|---|
| **深海探索者等级被当乘数用** | src/player.ts | 官方公式应为「水中速度 = 陆地步速 −（陆地步速 − 3.1）×(1−0.3×级)」；原实现直接用等级当乘数 → **没穿附魔鞋时水下移速 = 3.1×0 = 0（完全无法游泳）** | 按官方公式重算（0 级仍为 3.1，III 级 ≈ 陆地步速） |
| **铁砧/砂轮关闭后不恢复游戏输入** | src/anvil.ts / src/grindstone.ts | 关闭后指针锁丢失、暂停层不显示 → 「画面像卡死」，只能点画布恢复 | 统一走 closePanelAndResume() + markPanelOpen + 同组互斥 |
| **配方书搜索框只能输入 1 个字符** | src/crafting.ts | 每次输入都整块清空 bookEl → 搜索框被销毁重建 → 焦点丢失 | 搜索框与行容器常驻，只重建行；搜索框改用 .uiInput token |
| **十余处「点了没反应」静默路径** | 铁砧/砂轮/附魔/锻造/切石机/熔炉/酿造 | 无效输入直接 return，无提示无音效 → 按钮像坏了 | 统一补 toast 提示 |
| **一次合成触发两次全量配方重建**（约 30–70 ms） | src/crafting.ts craft() | 点击合成掉 2–4 帧 | 复用排序时已算好的 max 值，去掉重复计算 |
| **结果格无禁用态** | 铁砧/砂轮/锻造/熔炉 | 空结果与有效结果外观一致 | 统一 .no 禁用态 |
| /wonders 把世界普查跑两遍 + 52×52 字符串比较 | src/commands.ts | 单次命令 1–3 ms | 普查结果复用 + Set 判定 |

## 二、性能（本轮主要成果）

- 近景改为 **4×4 区块合并网格**（src/chunk_group.ts）：场景绘制对象 582/919 → **124/135**（idle/fly），**render 段 10.60 → 2.18 ms（4.9×）**，飞行场景帧率 **50 → 81.5 FPS**，>50 ms 长帧清零、>33 ms 帧 20 → 3。
- 核心区改走 worker；**主线程建网次数 88 → 0**；worker 缓存失步改为「重派」而非主线程重建（消除 1.3–8 ms 单帧尖峰）。
- 待加载队列排序改计数排序（逐位等价，快 4 倍）；区块释放扫描改跨帧游标增量；载荷按 maxY+1 截断并分别跟踪数据/光照版本。
- 热路径去分配：效果查询改 Map 索引（原先每次调用新建闭包）、地面四角偏移提为常量、成就解锁改查表、信标/巨构每帧的 Set/数组改为复用。
- **worker 传输字节 1.09 GB → 162 MB（−86%，6.7×）**（fly 4s）：载荷按 maxY+1 截断、数据/光照版本分开记账、邻域数据在 worker 间复用。
- **流送邻域亲和路由（收官补做）**：按「已缓存邻域槽位 − 2×在途」打分选 worker + mesh 在途守卫 + lightOwner 扩 3×3，交错 A/B 实测传输再降 **−55%**（93.4→41.8 MB/4s）、mesh 重建 −19%，帧率/p95 持平；远景 5 场景与渲染审计 wasm+worker 全绿。
- **长帧归因**（新增逐帧 CPU 计量 `__mcFrameCpuMs` + 探针 `cpuAttr`）：fly 帧内 JS 均值 6.9 ms、>25 ms 帧仅 3 个且其帧内 CPU（7.56 ms）与普通帧同水平 → **剩余长帧不在主循环 JS 内**（落在 GPU/合成侧），继续压主循环 CPU 的边际收益已很低。
- npm run verify **42.5 s → 18~19 s（−56%，时间减半；连续 4 次全绿）**；契约目录 **−2,492 行**。
- 红石热路径去分配（洪泛扁平栈 + 线指向位掩码，对外 Set 版保留契约行为）；存档指纹改 64 位结构哈希（去掉每次自动存档多余的百 KB 全量 JSON 序列化）。
- 画质自适应（弱机兜底）：帧时间 p90 持续超垂直同步预算时关闭 SMAA。实测本机端到端帧率不变（AA 省的是 CPU 提交而非瓶颈），保留作弱机兜底。

## 三、仍未做（下一轮）

- stampWorldgenExt（含生态盖章，每区块约 576 次噪声采样）仍在主线程 → 下沉到 worker（需拆分主线程登记表）。
- 红石热路径（redstone_rules.ts）每次调用分配集合/三元组数组 → **已改**：洪泛用扁平栈、线指向用位掩码（对外 Set 版保留，契约不变）。
- 存档「一格改动 = 全量重写」：指纹已改为 64 位结构哈希（去掉每次自动存档的多余全量 JSON 序列化）；**分块增量落盘** → **已做**：固定段 + 每区块分片两层结构 + 段级指纹，写入量 242,656 B → **72 B**，主线程同步占用 7.8 ms → **1.7~5.2 ms**；旧格式存档可读（读档先读分段清单，缺失/指纹不符则回退旧记录），新增 `tools/save_segment_test.mjs`（11 项）与 `tools/save_compat_test.mjs`（19 项）。
- npm run test:ux 的「设置菜单开关」失败根因已查明并修复：走查的就绪判定只查**静态 DOM**（btnPlay 天生在 index.html 里），而 UI 监听器要等 dev server transform 完 `src/menus.ts` 才挂上 → ~670ms 的点击落在未绑定的按钮上（菜单从未打开、FOV 输入停在 75；旧记录「显示 95 期望 75」方向写反，95 在测试输入侧）。修复：`menus.ts` 末尾置 `window.__mcUiReady`，走查轮询该信号后才点击；FOV 断言改为验证真实数值链（设 95 → settings.fov===95 → camera 趋近）。
- worker「补光+建网」合并为一次消息：**邻域亲和路由已落地**（见 docs/perf-optimization.md「流送载荷」节，传输 −55%），合并消息的剩余收益降级为省一次轻量回包，风险收益比不成立 → 暂缓。
- 下一轮候选（R94 审计发现、未本轮处理）：`redstone_ext.ts` 每格字符串坐标解析 8 处（建议「写时缓存坐标」而非全量数字键迁移——cellKey 是 ext_registry/meshes/syncSweep 的共享 ABI）；`stampWorldgenExt` 下沉 worker（见上）；自动 DRS（见下）；天空 renderOrder 后移 + 云层缩幅（GPU overdraw 2-3 屏，需截图验证）；wonder_fx drone 音频节流（会改可感音色）；流送 light 切片缓冲池化（协议改动）。
- **GPU 侧收尾（下一轮首选）**：fly 帧尾已不来自主循环 JS（>33 ms 帧 0、帧内 CPU 6.07 ms），瓶颈在 GPU/合成侧。
  ① `src/render.ts` 加 `trackTimestamp: true` → `renderer.resolveTimestampsAsync('render')` 可直接测**真实 GPU 帧时间**（three r185 已支持，缺能力时返回 undefined 需判空）；
  ② 判决实验：让 `effRes()`（`src/config.ts:88`）临时支持 <1× 像素比，跑 `pr=1 / 0.7 / 0.5` —— 若 fly p95 从 22.2 掉到 11.1 即确认**填充率受限** → 做「帧率优先」的动态分辨率缩放（自动降/升分辨率，宽裕时回到原生）；
  ③ 若非填充率：查天空+双层云的 2 屏冗余 overdraw、地形 16× aniso 单价、组网格 `writeBuffer` 上传量（`src/chunk_group.ts`）。
- 动态分辨率自动缩放（DRS）：判决实验已做（见 docs/perf-optimization.md「DRS 判决性实验」节）——RD=48 下 `?pr=0.5` 手动档 +4 FPS / >33ms 帧 5→1 / p99 33→22ms，`pr` 参数已保留；**自动 DRS**（帧时间驱动、RD≥32 启用、SMAA 联动）留作下一轮。
