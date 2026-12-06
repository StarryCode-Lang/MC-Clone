# F 域 · 玩法与交互（热段 / 实体生命周期 / 键鼠-触屏等价）— 可验证切片

- 轮次：2026-12-06（round-2026-12-06）
- 基线 HEAD：`008146f`（只读核对；未执行 `commit/checkout/stash/reset/clean`）
- 环境：Windows 11 / Node v22.23.2 / Chrome 158 / 4C8T；本轮**前 30 分钟仅 Node 侧静态审阅 + 探针编写**，未启动浏览器、未跑 autotest、未跑 30 轮切档 / 多轮 A/B / 20 分钟长跑。
- 范围边界：F1 真实热段定位；F2 实体释放链审计；F3 键鼠 vs 触屏分歧清点。本轮**未改任何 `src/**` 源码**，无「修前/修后」对照；候选问题一律不标已修，取不到证的列入 §6 正式采集条目。

## 0. 纪律承接（既有事实，未重新调查）

- autotest 104 用例当前全 PASS（渲染域在 `008146f + 工作树` 上跑过，40.9s / 21 项）；`AUTOTEST_SHARDS` 默认 1 是已定结论，本轮不重新标定分片。
- `src/main.ts:578-584` autotest 为动态 import，本轮产物不触碰该链路，不回到静态引入。
- 就绪判据用 `window.__mcSaveReady === true`；`window.GAME` 写入早于 wasm/存档/流送初始化，不当就绪信号。`window.__mcFrameCpuMs` 仅在 `?profile=1`/autotest 下非零；`window.__mcPlaying` 每帧写，可判帧循环已推进。
- 只读文件：`index.html`、`vite.config.ts`、`src/main.ts`、`test/contracts_manifest.mjs`、`tools/offline_run.mjs`、`test/verify.mjs`；`src/autotest.ts` 归 F 域可改（本轮未改）。
- 端口只用 9480-9489；本轮探针预留：vite 9480/9482/9484，CDP 9481/9483/9485。

## 1. F1 真实热段：sim 链清点（静态，待浏览器采样）

### 1.1 帧循环 prof 分段（`src/main.ts`，只读）

`prof(name, fn)` 分段计时在 `main.ts:153-161`；每 30 帧把均值/峰值 dump 到 `window.__frameProfile`（`main.ts:162-175`）。既有分段：

| prof 段 | main.ts 行段 | 内容 |
|---|---|---|
| physics | `:366` | `physicsStep`（含最多 3 次固定步长补帧） |
| camera | `:367-370` | 相机位姿/FOV/视差 + 命中推进与缩放 |
| sky | `:371-372` | 天空色/日月/雾 + 水幕/水下雾 |
| interaction | `:374` | `updateInteraction(dt)`（挖掘/放置/攻击/弓/弩/容器） |
| streaming | `:377` | `updateChunks`（生成/光照/网格/流送预算） |
| fx | `:379` | 粒子/掉落物/箭/烟雾/火苗/经验球/奇观星尘/水下气泡 |
| hud | `:395-400` | 罗盘/导航/地图绘制 |
| steve | `:401` | `updateSteve` 第一人称手持模型 |
| **sim** | `:404-489` | 生物与全部方块实体/状态 tick（见 1.2） |
| debug | `:490-493` | 调试浮层 / 经验条 / 箱盖动画 |
| sky(云) | `:495-501` | 云层滚动 + 奇观星尘偏移 |
| render | `:503-553` | 合并组可见性裁剪 + `renderer.render` + GPU 时间回读 |

### 1.2 `sim` 段内调用清点（`main.ts:406-487`，均在 `simulationActive` 内）

| # | 调用 | 行段 | 内部节拍 / 预算 | 遍历对象（规模相关） |
|---|---|---|---|---|
| 1 | `updateMobs(dt)` | `:406` | 每帧 | `mobs[]`（生物 AI / 寻路 / 脱销） |
| 2 | `updateTrialSpawners(dt)` | `:407` | 0.5s 拍，≤8 笼/拍 | 试炼刷怪笼登记 |
| 3 | `updateFrostedIce(dt)` | `:408` | 1s 拍 | 霜冰登记 |
| 4 | 信标 tick（内联） | `:409-425` | 1s 拍 | `nearbyLoadedBeacons()` |
| 5 | 潮涌核心 tick（内联） | `:427-455` | 1s 拍；电击 2s 拍 | 核心登记 + `mobs[]` 扫水生敌对 |
| 6 | `updateRaid(dt)` | `:456` | 每帧 | 袭击波次状态 |
| 7 | `updateGossip(dt)` | `:457` | 1200s 衰减；无登记 O(1) | 村民声望表 |
| 8 | `updateFurnaces(dt)` | `:458` | 实时冶炼 | 熔炉登记 |
| 9 | `updateBrews(dt)` | `:459` | 实时酿造 | 酿造台登记 |
| 10 | `refreshBrewPanel()` | `:460` | 10Hz；面板未开直接返回 | 酿造面板 DOM |
| 11 | `updateFluid(dt)` | `:461` | 有界队列；仅玩家改动触发 | 流体流 |
| 12 | `updateCrops(dt)` | `:462` | 登记制有界批处理 | 作物登记 |
| 13 | `updateGeologyGrowth(dt)` | `:463` | 0.25s 拍 + 预算轮转 | 紫水晶/滴水石登记 |
| 14 | `updateScaffolding(dt)` | `:464` | 0.5s 拍，每拍 512 格预算，扫玩家 ±8 | 脚手架登记 |
| 15 | `updateChorus(dt)` | `:465` | 3s 拍 + 64 预算轮转 | 紫颂花登记 |
| 16 | `updateRedstone(dt)` | `:466` | 有界预算 | 红石网络 |
| 17 | `updateTripwire(dt)` | `:467` | 激活轮询 + 钩脉冲到期 | 绊线登记 |
| 18 | `updateHoppers(dt)` | `:468` | 0.4s 传输节拍 | 漏斗登记 |
| 19 | `updateObservers(dt)` | `:469` | 0.1s 扫描 + 脉冲到期 | 观察者登记 |
| 20 | `updateRails(dt)` | `:470` | 0.5s 节拍 | 轨道对账 |
| 21 | `updateRedstoneExt(dt)` | `:471` | 0.25s 节拍 | 探测器/目标方块/活塞/ext 渲染对账 |
| 22 | `updateFrames(dt)` | `:472` | 0.5s 一次 | 展示框对账 |
| 23 | `updatePaintings(dt)` | `:473` | 0.5s 一次；远离隐藏 | `paintings[]` |
| 24 | `updateLightning(dt)` | `:474` | 雷暴随机落雷 | 天气状态 |
| 25 | `updateFires(dt)` | `:475` | 0.5s 拍 + 64 条预算 | 火焰登记 |
| 26 | `updateCampfires(dt)` | `:476` | 0.5s 拍 + 32 条预算 | 营火登记 |
| 27 | `updateTnt(dt)` | `:477` | 引信脉动/爆炸 | 引燃 TNT 列表 |
| 28 | 洞穴氛围音（内联） | `:479-484` | 每帧 1 次 `columnTopAt` + `getLightRaw` | 玩家头顶列 |
| 29 | `bubbleTick(dt)` | `:485` | 每帧 | 水下气泡 |
| 30 | `updateEffects(dt)` | `:486` | 状态效果结算 | 玩家效果表 |
| 31 | `updateStatusUI()` | `:487` | 每帧 | 生存 HUD 状态 |

### 1.3 要回答的问题与最小有效样本（先定后跑）

- **Q1 静止站定**：帧 CPU 主落在哪一段？最小样本：idle 4s（≥240 帧 @60fps），30 帧 prof 窗口出 1 段均值，秒级注册表计数 4 条。
- **Q2 步行推进**：`physics` / `interaction` / `sim` 相对 idle 的增量；样本：walk 4s（按住 W）。
- **Q3 生物聚集**：`sim` 段与 `mobs.length` 的相关性；样本：玩家周围 24 只生物，4s。
- **Q4 规模挂接**：每秒记录 `mobs / drops / arrows / orbs / chunks / sceneChildren`，把段开销挂到对象规模上，不靠估算。

### 1.4 本轮产物与探针（已运行，结果见 §3A.2）

- 探针：`test/artifacts/round-2026-12-06/F/probes/f_hotpath_probe.mjs`（vite 9482 / CDP 9483；idle / walk / mobs 三场景，秒级采样；输出 `data/f-hotpath.json`）。
- 复用既有观测：`?profile=1` 的 `__frameProfile`、`__mcFrameCpuMs`；流送细分走 `streamPerfSnapshot()`（既有 `tools/perf_probe.mjs` 口径）。
- **未决限制**：既有 prof 粒度只到 `sim` 整段，段内 31 个 tick 无法再拆。若采样显示 `sim` 占比异常，段内细分需要在 `main.ts` 增加子段计时——`main.ts` 只读，列为 §6 变更请求，本轮不动。

## 2. F2 实体生命周期：持有链证据（静态审计，待浏览器闸门取证）

### 2.1 注册表与摘除路径对照

| 实体 | 持有数组/池 | 摘除路径 | 场景回收 | 交叉引用 |
|---|---|---|---|---|
| 掉落物 | `drops[]` + `dropMeshPool`（`src/fx.ts:321,329-334`） | `releaseDropMesh` 回池 + `splice`：拾取 `:393`、到期 60s `:397` | 无距离脱销；仅寿命 60s | 无跨实体引用 |
| 箭矢/投掷物 | `arrows[]` + `arrowMeshPool`/`projMeshPool`（`fx.ts:429,448-461`） | 命中/落地/到期回池 + `splice` | 寿命到期；穿透 `hits` 为内部 `Set` | 无跨实体引用 |
| 经验球 | `orbs[]` + `orbMeshPool`（`src/orbs.ts`） | 拾取/到期回池 + `splice`（`:171-177`） | 寿命 5min；`ORB_CAP` 上限 | 无跨实体引用 |
| 生物 | `mobs[]` + 按类型模型池（`src/entities.ts`；`releaseMobModel` 在 `src/mob_models.ts:120-121`，内含 `scene.remove`） | `disposeMob`（`entities_social.ts:253-266`：释放工作站 → 解拴 → 模型回池）+ `mobs.splice` | 死亡动画收口、自爆、和平清场、128m 脱销、32m 随机脱销 | `aggro` / `parent` / `ownerTrader` / `riding` / `perched` |

### 2.2 释放链分层证据（代码事实）

- **死亡**：`killMob`（`entities.ts:708-734`）只置 `dying = 0.9` 倒地动画；真正 `disposeMob + splice` 在动画结束分支（`entities.ts:1108-1109, 1134-1135, 1264-1265`）。动画期间仍在 `mobs[]` 属设计内，非泄漏。
- **远离**：`entities.ts:1229` >128m 直接脱销；`:1230` >32m 按 `dt/13` 概率脱销；两路径均 `disposeMob + splice`。
- **和平难度**：`clearHostileMobs`（`entities.ts:756-766`）倒序遍历 `disposeMob + splice`，由 `mobrules` 难度变更钩子注册（`:767`）。
- **存档重建**：`restoreMobs([])` 先 `disposeMob` 再 `mobs.length = 0`（`src/mob_save.ts:122` 附近）。
- **交叉引用的惰性校验**（dispose 后不主动清空，使用点判活）：
  - `riding`：`getRiding()` 校验 `riding.dying === undefined && mobs.includes(riding)`（`entities.ts:773`）。
  - `aggro`：使用点校验 `!mobs.includes(m.aggro)` 清空（`entities.ts:668, 2265`）。
  - `parent`：繁殖跟随用 `mobSet.has(m.parent)` 校验（`entities.ts:1276`）。
  - `ownerTrader`：商人死亡时遍历羊驼置 `undefined`（`entities.ts:718`）。
  - `perched`：死亡时先脱离肩位（`entities.ts:710`）。
- **切世界 / 重开**：所有入口都走整页导航卸载——维度切换 `redstone_ext.ts:1419` `location.href`；菜单/备份/新档 `src/menus.ts:70,76,104,123`；渲染兜底 `renderer_boot.ts:26`。会话内不存在「不刷新直接换存档」路径，模块级数组由浏览器页面销毁释放。

### 2.3 静态疑点（待浏览器取证，未标缺陷）

- **H1 远区实体保块**：掉落物/箭/经验球每帧物理都调 `getBlock`（`fx.ts:379,382` 等）。`getBlock` 对**从未生成**的区块会同步 `getChunk` 生成（`world.ts:178-179`）；对**数据已释放**且在 `SYNC_REBUILD_RADIUS` 外的区块返回 AIR（`world.ts:180-183`）。远区（>128m 无生物脱销、掉落物/箭/球无距离脱销）实体是否会把未访问区块同步拉回 `chunks` 表，本轮静态不能定论，需采样 `chunks.size` 增量（探针 L4 观测项）。
- **H2 悬挂引用扫描缺自动化闸门**：`aggro/parent/ownerTrader/riding` 目前靠使用点惰性判活，没有一条自动用例断言「dispose 后无悬空引用」。既有 `fx-pool` 用例（`autotest.ts:1071-1101`）只覆盖池往返，不扫交叉引用。
- **H3 场景图计数对账**：`scene.children.length` 与注册表长度是否一一对应，现有用例只在箭矢薄壁用例里比对一次（`autotest.ts:273`），未形成通用闸门。

### 2.4 本轮产物与闸门（已运行，结果见 §3A.1）

- 探针：`test/artifacts/round-2026-12-06/F/probes/f_lifecycle_gate.mjs`（vite 9480 / CDP 9481）。
  - L1 池往返：生成 → 到期/死亡回收后注册表回基线、池容量净增。
  - L2 无悬挂引用：杀牛 + 远区脱销后扫描 `aggro/parent/ownerTrader/riding`，凡引用不在 `mobs[]` 即判 FAIL。
  - L3 远离脱销：200m 外 12 只僵尸直推 60 拍应清场。
  - L4 远区实体保块（观测项，不设硬失败）：200m 外掉落/箭/球直推 30 拍，记录 `chunks.size` 增量。
  - L5 死亡动画收口：本批生物模型回池（`live` 回基线、`pooled` 净增）。
- 判据口径：每条断言给同一探针「修前不成立 / 修后成立」对照；浏览器解锁前不产出通过结论。

## 3. F3 键鼠 vs 触屏：分歧点清点（静态对照，行为等价待采样）

### 3.1 已覆盖的等价路径（两条输入汇入同一状态位）

| 动作 | 键鼠 | 触屏 | 汇入点 | 证据 |
|---|---|---|---|---|
| 挖掘 | 鼠标左键 `mouseL`（`input.ts:136`） | `tBtnMine` 按住 → `_setMouseL(true/false)` | `mouseL` | `input.ts:136`；`touch.ts:279` |
| 使用/放置/拉弓 | 鼠标右键 `mouseR`（`input.ts:138`）；松开放箭 | `tBtnUse` 按住 → `mouseR`；松开 `fireHeldBow()` | `mouseR` + 放置节拍 | `input.ts:138,172`；`touch.ts:280` |
| 跳跃 | `Space`；双击创造飞行 | `tBtnJump`；双击飞行切换 | `keys.Space` | `input.ts:308-315`；`touch.ts:282-288` |
| 疾跑 | 双击 W  latch | `tBtnSprint` latch / 摇杆前推 >0.86 自动疾跑 | `sprintLatch` / `touchMove` | `input.ts:283-287,331`；`touch.ts:295-301` |
| 飞行加速 | `KeyX` | `tBtnFast` | `fastFlight` | `input.ts:318-324`；`touch.ts:303-309` |
| 模式切换 | `KeyV` | `tBtnMode` | `toggleGameMode` | `input.ts:302`；`touch.ts:366-369` |
| 背包/合成 | `KeyE` | `tBtnInventory` | `openInventory/openCrafting` | `input.ts:303-306`；`touch.ts:340` |
| 地图 | `Tab`/`KeyG` | `#miniMapButton` 点击 | `toggleMap` | `input.ts:249`；`map.ts:526` |
| 快捷栏 | 滚轮 / 数字键 1-9 | 槽位 `pointerdown`（touch/pen） | `selectSlot` | `input.ts:217,223,230,300`；`inventory.ts:105-109` |

### 3.2 可复现分歧（桌面有入口、触屏无入口或缺侧效）

| # | 动作 | 桌面入口 | 触屏现状 | 性质 | 证据 |
|---|---|---|---|---|---|
| D1 | 丢弃手中物品 | `KeyQ`（`input.ts:289-298`） | 无丢弃按钮 | **功能缺失**：触屏无法主动抛物品 | `touch.ts` 按钮清单无 drop |
| D2 | 视角循环 | `F5`（`input.ts:275`） | 无视角按钮 | **功能缺失** | 同上 |
| D3 | 静音开关 | `KeyM`（`input.ts:276-281`） | 无音频按钮 | **功能缺失** | 同上 |
| D4 | 命令条 | `Slash`（`input.ts:301`） | 无输入入口 | **功能缺失** | 同上 |
| D5 | 成就面板 | `KeyL`（`input.ts:266`） | 无入口 | **功能缺失** | 同上 |
| D6 | 统计面板 | `KeyJ`（`input.ts:272`） | 无入口 | **功能缺失** | 同上 |
| D7 | 中键拾取方块 | 鼠标中键（`input.ts:137`，`pickQueued`） | 无对应手势 | **功能缺失** | 同上 |
| D8 | 点火下界传送门 | 右键触发 `tryIgnitePortal()`（`input.ts:138,144`） | `tBtnUse` 只置 `mouseR`，**未调** `tryIgnitePortal()` | **侧效缺失**：触屏无法点燃传送门 | `touch.ts:280` vs `input.ts:138` |
| D9 | 末影之眼激活末地框架 | 右键触发 `tryActivateEndPortal()`（`input.ts:138,163`） | `tBtnUse` 未调该函数 | **侧效缺失** | 同上 |
| D10 | 潜行 | 桌面无独立潜行键（`ShiftLeft` 被映射为疾跑，`player.ts:272,304`；`sneaking` 只取 `touchMove.sneak`，`player.ts:300`） | `tBtnSneak` → `touchMove.sneak + ControlLeft`（`touch.ts:293`） | **映射不对称**：桌面潜行入口与触屏潜行语义不对齐，需浏览器实测确认桌面是否真的无法潜行 | `player.ts:300,304,330,379,425` |
| D11 | 视角灵敏度 | 鼠标 `0.0022 × sens`/像素，yaw/pitch 同系数（`input.ts:130-131`） | 触屏 yaw `π·1.65/width`、pitch `π·1.10/height`，分母与常数均不同（`touch.ts:220-221`） | **标定差异**（非缺陷）：两套灵敏度曲线，跨设备手感不可直接对比 | 同上 |
| D12 | 摇杆死区 | 键盘二值输入 | 摇杆 0.13 死区 + 模拟量（`touch.ts:180-181`） | **输入类型差异**（设计内） | 同上 |
| D13 | 右键「Shift 潜行附着」门控 | 大量右键分支门控 `!keys.ShiftLeft && !keys.ShiftRight`（`interaction.ts:1636,2192-2203,2269-2371` 等）；潜行姿态读取 `keys.ShiftLeft/Right`（`:2375,2400`） | 触屏潜行置 `ControlLeft`（`touch.ts:293`），从不置 Shift，门控恒通过 | 语义差异：触屏没有 Shift 附着/拆分姿态，拴绳/ Lectern 等 Shift+右键交互不可达 | 同上 |

### 3.3 本轮产物

- 探针：`test/artifacts/round-2026-12-06/F/probes/f_input_parity.mjs`（vite 9484 / CDP 9485）。在 `touch=1` 页面核对 10 个触屏控件在位情况，并固化 §3.2 注册表为机器可读 JSON（`data/f-input-parity.json`）。
- 既有覆盖：`test/touch_audit.mjs` 已验竖屏门槛 / 摇杆 / 视角同步 / 跳跃按住 / 潜行 / 挖掘按住 / 边界 / 准星 / 桌面隔离 / 背包开合 / 暂停恢复；本轮不重复这些行为用例。

## 3A. 实测结果（浏览器解锁后，2026-12-06 15:55–15:58，本地时间）

运行元信息：渲染器 ANGLE (Intel Iris Xe D3D11)；三个探针 `pageErrors=[]`；端口 9480-9485 跑完全部回收；单 Chrome 顺序执行，未做 fps 矩阵 / 多轮 A/B / 长跑。

| 探针 | 端口 | 退出码 | 耗时 | 数据 | 日志 |
|---|---|---|---|---|---|
| F2 `f_lifecycle_gate.mjs` | 9480 / 9481 | 0 | 12.074s | `data/f-lifecycle-gate.json` | `logs/f-lifecycle-gate.log` + `.meta.txt` |
| F3 `f_input_parity.mjs` | 9484 / 9485 | 0 | 10.952s | `data/f-input-parity.json` | `logs/f-input-parity.log` + `.meta.txt` |
| F1 `f_hotpath_probe.mjs` | 9482 / 9483 | 0 | 26.245s | `data/f-hotpath.json` | `logs/f-hotpath.log` + `.meta.txt` |

### 3A.1 F2 生命周期闸门（判定口径见 §2.4）

- **L2 悬挂引用【实测通过】**：`report.dangling = []`；近处击杀 + 远区脱销后，`aggro / parent / ownerTrader / riding` 无指向已 dispose 对象的悬空引用。
- **L1 池往返【实测通过】**：近处 8 只牛击杀后 `mobs 8→0`；`drops 6→1`（残留 1 为牛死亡掉落，在 +1 容差内）；`arrows 1→0`；`orbs 2→0`；模型回池 `dropPool=32 / arrowPool=1 / orbPool=13`。
- **L3 远离脱销【实测通过】**：200m 外 12 只僵尸直推 60 拍后残留 1（容差 ≤1），`ok.farDespawned = true`。
- **L4 远区保块【部分实测 / 部分推断】**：
  - 实测：L4 窗口内 `chunks 18→19`，新增 1 个区块（key `983053`），距玩家 **13 个区块**（> `RD=12` 流送半径），`hasData=true`（带真实数据，非空壳）。即：流送半径之外确有一个数据区块在远端实体生命周期窗口内进入 `chunks` 表。
  - 归因限制：本轮未把「出生/生成时刻的地面采样（`heightAt`/`getBlock`）」与「帧级 tick 反复 `getBlock` 造成的长期保块/卸载后回填」隔离；**远端实体是否长期拉住区块、卸载后是否被 tick 重新回填，仍为静态推断**，需对照窗口（无远端实体的纯观察）补样。
  - 旁证：僵尸生成阶段 `chunks 12→18`（+6 远端区块），生物出生的地面采样本身就会触达远端区块。
  - 次级观测（**未判定缺陷**）：L4 窗口结束快照 `observations.farEntityCounts`：`drops=10`、`orbs.count=2`、`arrowPool=5`；远区掉落物/经验球在脱销窗口内的留存规则本轮未设断言，列入正式采集核对。
- 跨维度 / 重开走整页导航卸载的结论仍为静态代码事实（§2.2），本轮未重复导航实测。

### 3A.2 F1 热段（只取三场景相对排序；绝对值不比较，本机常驻 13 个 Chrome）

分段均值（ms/帧，30 帧 prof 窗口 × 3 条秒级样本平均）：

| prof 段 | idle | walk | mobs(27) |
|---|---|---|---|
| render | 3.43 | 3.96 | 5.19 |
| streaming | 1.07 | 0.85 | 0.66 |
| sim | 0.46 | 0.40 | 0.92 |
| sky | 0.09 | 0.06 | 0.08 |
| interaction | 0.04 | 0.04 | 0.08 |
| physics | 0.04 | 0.05 | 0.04 |
| fx | 0.03 | 0.02 | 0.04 |
| hud | 0.01 | 0.04 | 0.01 |
| camera / steve / debug | ~0.01 | ~0.01 | ~0.01 |

末条样本计数：idle `mobs=2 / chunks=489 / sceneChildren=340`；walk `mobs=3 / chunks=532 / sceneChildren=493`；mobs `mobs=27 / chunks=532 / sceneChildren=716`。

**相对排序结论【实测】**：
1. `render` 段三场景均为最大 CPU 段，并随场景对象数上升（sceneChildren 340→716）。
2. `sim` 是唯一随生物规模明显上升的 CPU 段：idle/walk ≈0.4ms，27 只时 0.92ms（≈2.2×）；`sim` 单帧峰值 6.5 / 6.1 / 7.5ms。
3. `streaming` 在 idle 初期最高（核心区收敛），mobs 场景趋稳；`physics / interaction / fx` 均值均 <0.1ms，当前不是热段。
4. 帧间隔 avg ≈11.1ms（采集速率口径，不作为性能达标结论）。

### 3A.3 F3 输入对照

- **控件在位【实测】**：10/10 预期控件全部挂载，`runtime.missingControls=[]`（另含 `joyBase / joyKnob`）。
- **静止态标志【实测】**：`ShiftLeft / ShiftRight / ControlLeft / sneak / sprint` 全 false。触屏静止时不置起任何 Shift，D13「触屏恒通过 Shift 门控」的前提成立。
- **潜行按钮按下路径【仍为静态推断】**：合成 `pointerdown` 被 `bindHold` 的 `!touchPlaying` 守卫拦截（`touch.ts:261`），`whileDown` 未置位；需 CDP 真实指针注入（同 `touch_audit.mjs` 口径）补样。
- **D1–D9 注册表【静态比对】**：7 项无入口 + 2 项右键侧效缺失为代码比对结论；D8/D9 未在触屏真实点按 use 按钮复核。

## 4. 本轮改动清单（交付口径）

| 文件 | 类型 | 行段 | 说明 |
|---|---|---|---|
| `docs/round-2026-12-06/F/findings.md` | 新建 | 全文 | 本报告 |
| `test/artifacts/round-2026-12-06/F/probes/f_hotpath_probe.mjs` | 新建 | 全文件 | F1 热段探针，已运行 exit 0（26.245s） |
| `test/artifacts/round-2026-12-06/F/probes/f_lifecycle_gate.mjs` | 新建 | 全文件 | F2 生命周期闸门，已运行 exit 0（12.074s） |
| `test/artifacts/round-2026-12-06/F/probes/f_input_parity.mjs` | 新建 | 全文件 | F3 输入对照探针，已运行 exit 0（10.952s） |

- **触碰共享/只读文件**：无。未改 `src/**`、未改 `index.html`/`vite.config.ts`/`main.ts`/manifest/verify/offline_run；未跑 `npm run build`/`vite build`；未执行任何 git 写操作。
- **typecheck**：本轮无 `.ts` 改动，未跑 `npx tsc --incremental ...`；探针为 `.mjs`，已过 `node --check` 语法校验。
- **浏览器动作**：收口回归解锁后顺序实跑三探针（单 Chrome、跑完即回收端口/进程），端口 9480-9485；未做 fps 矩阵 / 多轮 A/B / 长跑。

## 5. 修前/修后判据与证据路径（已回填实测）

| 条目 | 修前不成立判据 | 修后成立判据 | 实测结果 / 证据路径 |
|---|---|---|---|
| F1 sim 段占比 | 无采样，`sim` 段内部构成未知 | 三场景秒级样本 + `__frameProfile` 分段均值/峰值落盘 | **实测**：sim idle 0.46 / walk 0.40 / mobs 0.92ms；render 最大。`data/f-hotpath.json` |
| F2 L2 悬挂引用 | 无断言；惰性判活无回归闸门 | 杀牛 + 远区脱销后扫描 0 条悬挂引用 | **实测通过**：`dangling=[]`。`data/f-lifecycle-gate.json` |
| F2 L3 脱销 | 200m 外 12 只未清场 | 残留 ≤1 | **实测通过**：残留 1，`ok.farDespawned=true`。同上 |
| F2 L4 远区保块 | 未观测 | `chunks.size` 增量记录（观测项） | **部分实测**：+1 个 dChunks=13、hasData=true 的远端数据区块；归因未隔离。同上 → `observations.farEntityChunkDelta=1` |
| F3 控件在位 | 未运行时核对 | 10 个触屏控件全部在位 | **实测通过**：`runtime.missingControls=[]`。`data/f-input-parity.json` |

## 6. 仍缺的正式样本 / 变更请求（不标已修）

1. ~~F1 浏览器采样~~ **已完成单次 4s×3 场景采样**（见 §3A.2）；相对排序已出，绝对值不下结论。
2. **F1 段内细分（变更请求交主控）**：既有 prof 粒度只到 `sim` 整段，段内 31 个 tick 调用无法再拆；若 `sim` 在 mobs 规模下继续上升，需在 `main.ts:406-487` 增加子段 `prof` 计时（只读文件，F 域不能改）。可复用 `bench.ts` 的 `__hotProfileRecord` 调用计数/毫秒机制作备选。
3. **F2 远区保块归因隔离（待补对照窗口）**：本轮实测到 1 个流送半径外的带数据区块，但未与「生成时刻地面采样」隔离；需补一个无远端实体的纯观察对照窗口，观测 `chunks.size` / 生成计数是否在纯观察期增长，再判定是否给掉落/箭/球加距离脱销或区块加载门禁。
4. **F2 自动闸门落地形式待定**：L2 悬挂引用扫描本轮以独立探针交付；若固化进 `src/autotest.ts`，需同步 `test/autotest_manifest.mjs` 的 `ALL_TESTS`（清单归编排域协调）。
5. **F3 行为级等价补样**：D8/D9（传送门/末影之眼）需 CDP 真实触屏模拟点按 use 按钮复核；D10 桌面潜行、触屏潜行按下路径需真实指针注入复核（`touchPlaying` 守卫挡住合成事件）；D11/D12/D13 为设计内差异，不改。
6. **正式长跑/堆快照**：按本轮纪律不跑；20 分钟长跑、堆快照、多轮 A/B 列入 8h 正式采集条目。

## 7. 固定汇报格式（本轮切片）

- **改了什么文件 + 行段**
  - 新建 `docs/round-2026-12-06/F/findings.md`（全文；§3A/§5/§6/§7 已回填实测段落）。
  - 新建 `test/artifacts/round-2026-12-06/F/probes/f_hotpath_probe.mjs`（全文件，F1 探针，已运行）。
  - 新建 `test/artifacts/round-2026-12-06/F/probes/f_lifecycle_gate.mjs`（全文件，F2 闸门，已运行）。
  - 新建 `test/artifacts/round-2026-12-06/F/probes/f_input_parity.mjs`（全文件，F3 对照，已运行）。
  - 未改任何既有文件；`src/**`、只读清单文件均零改动。
- **证据绝对路径**
  - `C:\Users\Saturn\Desktop\Minecraft Clone\docs\round-2026-12-06\F\findings.md`
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\F\data\f-lifecycle-gate.json`（`dangling=[]`；`farEntityChunkDelta=1`，新区块 dChunks=13 / hasData=true）
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\F\data\f-input-parity.json`（`missingControls=[]`；静止态 Shift/Ctrl/sneak/sprint 全 false）
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\F\data\f-hotpath.json`（三场景分段均值/峰值 + 计数）
  - 日志：`.../F/logs/f-lifecycle-gate.log(.meta.txt)`、`f-input-parity.log(.meta.txt)`、`f-hotpath.log(.meta.txt)`
  - 静态引用源码：`src/main.ts:139-176,366-553`；`src/fx.ts:321,379,382,393,397,429,448-461`；`src/orbs.ts:171-177,196,270-273`；`src/entities.ts:708-734,750,756-767,773,1108-1135,1229-1230,1264-1276`；`src/entities_social.ts:253-266`；`src/mob_models.ts:120-121`；`src/world.ts:173-188`；`src/input.ts:130-138,275-301`；`src/touch.ts:180-181,220-221,257-293`；`src/player.ts:272-273,300,304,330,379,425`；`src/interaction.ts:2375,2400` 等 Shift 门控分支。
- **修前不成立 vs 修后成立判据**：本轮无代码修复，闸门为观测/断言性质。F2 L1/L2/L3、F3 控件在位为「修前无断言 → 修后断言通过」；L4 为观测项，远端数据区块实测出现 1 个，长期保块/回填判据尚未成立；F1 为相对排序采样，无修复对照。
- **耗时**：静态审阅 + 探针编写约 25 分钟；实跑 F2 12.074s、F3 10.952s、F1 26.245s，三探针总耗时约 49.3s（在 10 分钟预算内）。
- **仍缺的正式样本**：见 §6 第 2/3/5/6 条——sim 段内细分、L4 归因隔离对照窗口、F3 真实指针注入复核、长跑/堆快照。
- **是否触碰共享文件**：否。未 commit/checkout/stash/reset/clean，未 `npm run build`/`vite build`，未删他人文件；工作树他人未提交改动保持原样；typecheck 本轮无 `.ts` 改动未跑。
