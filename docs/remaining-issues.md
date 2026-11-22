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
