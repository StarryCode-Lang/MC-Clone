# MCC 全项目优化 · 本轮总报告（2026-12-05）

仓库 `C:\Users\Saturn\Desktop\Minecraft Clone`（StarryCode-Lang/MC-Clone），分支 `main`，起点 `9235144`。
全部改动为本地提交，**未 push**。历史证据（`docs/`、`test/artifacts/` 下 JSON/PNG/webm、`perf-matrix/matrix.json`、R97 原件）只增不改。

---

## 0. 一句话结论

本轮把**能确定修好的玩家可感知缺陷全部修掉并留了可重放的证据**（存档族别污染、缓存跨世界串键、死亡状态污染、地图底图卡帧、契约桩缺口、回归门失效），**把不能在本机达成的两个指标（原生 2560×1440、稳定 90fps）落成带根因的差距报告而不是数字**，并诚实地把"逐文件逐行审阅"的完成度报成 **16.3%**，而不是用它来宣布项目达标。

---

## 1. 环境实测：先把"能不能测"钉死

上一轮遗留结论"浏览器全部不可用"被本轮推翻，但也推翻了"能按规格测性能"的假设。

| 项 | 实测 | 影响 |
| --- | --- | --- |
| 系统 Chrome | `C:\Program Files\Google\Chrome\Application\chrome.exe` 158.0.8127.108，**可启动** | 回归与探针可用 |
| `test/browser_path.mjs` | 候选路径错写 `chrome-win`（实际目录 `chrome-win64`） | **FND-F-001**，已修 `dd4413c` |
| node_modules | 无 playwright 包（devDeps 仅 @types/three、rolldown、typescript、vite） | 脚本是**直连 CDP**，不是 Playwright 驱动 |
| 主显示器 | 逻辑分辨率 **1260×840**，另有向日葵虚拟屏 `OrayIddDriver` | **原生 2560×1440 本机不存在** |
| GPU | Intel Iris Xe（30.0.101.1003） | 集显，无法代表独显目标机 |
| CPU / 内存 | i7-11370H（4C8T）/ 15.8 GB | 4 核，24 格矩阵串行代价高 |
| WebGL2 | 可用（ANGLE / Iris Xe / D3D11，maxTextureSize 16384） | 有头渲染真实生效 |
| WebGPU | 可用（adapter 命中，21 个特性） | 可做仿真对比 |
| IndexedDB | 读写往返成功 | 存档/缓存探针可做真实验证 |

**结论**：性能只能给"本机实测 + 仿真对照 + 差距归因"。把 2K 仿真数当原生填写属于造假，本轮明确拒绝。

---

## 2. P0：玩家可感知缺陷与修复

### 2.1 存档跨世界污染（危害最高，不可逆）

- **机制**：`src/savedata.ts` 校验只有 `seed`/`version`，**没有 world/family 字段**；而 `src/blocks.ts:2460-2475` 在加载时按会话覆盖同一批 u8 ID 语义（下界 STONE=下界岩；末地 STONE=末地石、TALL_GRASS=紫颂植物、SANDSTONE=紫珀、GLOWSTONE=末地烛）。跨家族导入被接受，会把整片下界岩读成石头并**写回目标槽**，掉落、硬度、发光全变，不可恢复。
- **修复（A 域 S3 `91913a6`）**：存档/备份/清单加 family；恢复前家族校验；未知家族**拒绝而不默认 natural**；导入写回前预校验 + 快照 + 失败回滚。
- **回滚**：见 `docs/round-2026-12-05/A/migration.md`；旧档无 family 时按"仅当目标槽为空才接受"的保守路径处理，不做静默推断。

### 2.2 缓存跨世界串键

- **机制**：`initCache(SEED, !FANTASY_WORLD)` —— 用一个布尔表示四选一，nether/end 与 natural 共用同一命名空间，且布尔取反后 fantasy 与其他两族混淆。
- **修复**：主控 `ae3fb4d` 引入 `type WorldFamily` / `worldFamily()` / `WORLD_FAMILY`（分支顺序与 `SEED_STORAGE_KEY` 对齐）；A 域 `a1f3a55` 把键改成 `mc2:<family>-v<版本>:<种子>:<cx>:<cz>` 并抬 `CACHE_FORMAT=2`；主控 `f1fef68` 把接线改为 `initCache(SEED, WORLD_FAMILY)`。
- **实测**：键从 `mc2:...:1337:7:9` 变为 `mc2:natural-v41:1337:7:9`，四族互不相同；旧混用缓存整体失效不迁移（宁可冷启动一次，不可读错地形）。

### 2.3 死亡/重生状态污染（E 域 `549becd`）

`respawn()` 未清效果、未复位 14 项累加器，导致重生后残留中毒/缓慢/视野偏移等。修复：`respawn()` 调 `clearEffects()` + `resetPlayerTransient()`，并只读暴露 `playerTransientSnapshot()` 供测试断言。浏览器探针 7/7 通过。

### 2.4 地图底图一次性铺满造成卡帧（E 域 `549becd`）

`ensureMapBase` 原为同步整图填充。改按列分片 `MAP_BASE_COLS_PER_FRAME=64`（约 4 帧续作），常量置 0 可退回旧同步路径。

### 2.5 回归门本身是坏的（F 域，本轮最隐蔽的问题）

- `npm test` 长期 104 pass 的表象下，**成组打包阶段从未跑过完整契约集**：`stub:player` 缺 `resetPlayerTransient` / `playerTransientSnapshot`，`src/survival.ts:12` 具名导入被判 MISSING_EXPORT；单契约 `--only` 自测不触发，只有成组打包暴露。
- 同时 runner 用 `--dump-dom + --virtual-time-budget` 取不到动态分包结果，与真实失败混在一起，导致**上一轮把模块环死锁误判成"分包取不到"**。
- 修复：`d1498a8` runner 改 CDP 事件驱动（`--remote-debugging-port` + `Runtime.consoleAPICalled/exceptionThrown`）；`86a93d9` 补齐 `SHARED_STUBS.player_full` 与 r79 内联桩（含 `stub:effects` 的 `clearEffects`）；新增只读 `test/contract_stub_surface_check.mjs` 作 advisory 报告。
- **复验**：五组逐组全绿（组1 21契约/6890ms、组2 18/5425ms、组3 18/5723ms、组4 18/8575ms、组5 17/8073ms）；`verify --node-only` **VERIFY PASS / 115 项 / 20.1s**。

### 2.6 主控域：模块环死锁（FND-M-001）

按需加载 `autotest.ts` 的构建收益成立，但第一次尝试直接 **0/104 全红**，页面里连 `#testlog` 都不出现。用原子 A/B（备份 main.ts → `git checkout` → build → test → 还原）确认是自身引入的回归，但**第一版归因是错的**——当时判成"`--dump-dom + --virtual-time-budget` 取不到动态分包"。F 把 runner 改成 CDP 驱动后重放仍然 0/104，才逼出真根因：

`mesher.ts:32` 与 `stream.ts:21` 都 `import { frameNo } from './main'`，而 autotest 又 import mesher/stream，形成 **main ↔ mesher/stream 模块环**；main 是带 TLA 的入口模块，动态块等 main 求值、main 又 await 该块 → **互等死锁**。

修复路径：
1. 新建叶子模块 `src/frame_clock.ts`（`8b4da69`），main 的 `frameNo++` 改 `frameNoBump()`，临时保留 `export { frameNo }` 兼容。
2. B 域把两条 import 改指 `frame_clock`，`src/` 下再无 `from './main'` 反向导入。
3. 主控删掉兼容转出，重放实验（`8becc76`）。

**结果（可复现）**：

| 项 | 静态引入（HEAD） | 按需加载 |
| --- | ---: | ---: |
| 首屏（index + renderer_boot） | 944.92 kB | **887.09 kB（−57.83 kB / −6.1%）** |
| autotest | 含在首屏内 | 独立块 65.86 kB，仅 `?autotest=1` 加载 |
| `npm test` | 104 pass | **104 pass / 0 fail / TEST:DONE=true（15.0s）** |
| `verify --node-only` | — | **VERIFY PASS / 115 项 / 25.1s** |

这一条是本轮方法论上最值钱的收获：**同一个"修不动的问题"，换一次观测通道（dump-dom → CDP 事件）就暴露了另一个根因**。上一轮把它记成"浏览器/分包限制"，实际上是自建模块环。

---

### 2.7 存档迁移与回滚

本轮动了三处会碰老数据的结构，逐条给迁移与回滚路径（细节见 `docs/round-2026-12-05/A/migration.md`）：

| 变更 | 老数据行为 | 回滚方式 |
| --- | --- | --- |
| 存档加 `family` 字段（S3） | 无 family 的旧档**不推断、不默认 natural**；只在目标槽为空时接受导入 | 回退 `91913a6`，旧档按无字段语义读回（会丢失族别保护，数据不被改写） |
| 备份前缀改 `mc2b:<family>:<n>` + 按家族轮转指针 | 旧 `mc2b:<n>` 备份保留可读，指针按家族重建 | 回退后指针回落单一家族命名空间，旧备份仍可按序号恢复 |
| 缓存键 `mc2:<family>-v<版本>:<种子>:<cx>:<cz>`，`CACHE_FORMAT=2` | **旧混用缓存整体失效、不迁移**（宁可冷启动一次，不可读错地形） | 回退后旧键重新生效（但会重新引入串档风险） |

原则：**存档是不可再生资源，缓存是可丢弃资源**。所以存档走"校验 + 快照 + 失败回滚"，缓存走"抬代际、整体作废"。

---

## 3. 逐文件逐行覆盖账本（诚实口径）

工具 `tools/review_ledger.mjs`（`--init` / `--merge`），记录为 JSONL，每条形如 `{path, commit, agent, totalLines, ranges, mode, status, findings}`。

- **目标快照**：462 个受控文件（453 文本 / 136,453 行；384 源码 / 116,643 行；9 二进制）
- **账本记录**：126 条，来自 7 个分片（A 13 / B 27 / C 17 / D 22 / E 25 / F 10 / M 12）
- **已覆盖行：21,717 / 136,453 = 15.9%**
- **未认领文件**：344 个，合计 92,976 行（按 0 覆盖计入分母）
- 已认领但仍留缺口的文件：79 个

> 说明：覆盖率的**分母是全部受控文本行**，未认领文件按 0 覆盖计入。早期版本把分母算成"有记录的文件行数"，会得到 52.2% 的虚高值，已修正。
> 未认领行数最大的文件：`docs/assets/wonder-r97/data/visual-quality-browser-report.json`(3549)、`src/autotest.ts`(3085)、`src/blocks.ts`(2735)、`src/interaction.ts`(2633)、`src/blocktables.ts`(2240)、`src/redstone_ext.ts`(1988)。

**这是本轮最重要的诚实项**：六个域 + 主控都没有做到"每个受控文件逐行过一遍"。已读部分是真读的，缺口是真缺口，不做"抽样代表全体"的表述。

---

## 4. 24 格矩阵与长跑

### 4.1 分辨率口径（先说清，否则下面的数字会被误读）

固定口径（`tools/perf_matrix_manifest.mjs` FIXED）：RD=16、FOV=80、seed=1337、DRS 关闭、targetHz=90、帧预算 11.11ms。
**视口 2560×1440 经 CDP `Emulation.setDeviceMetricsOverride` 仿真（DPR=1），不是原生面板**——本机主显示器逻辑分辨率 1260×840，不存在原生 1440p 面板。所以下列"2K@90"是仿真口径：像素填充压力高于本机真实面板，但不等同原生 2K + 独显场景。

### 4.2 实测覆盖（**24 格里只测了 8 格**）

| 世界 | 画质 | 模式 | CPU p50 | GPU p50 | 读数 |
| --- | --- | --- | ---: | ---: | --- |
| natural | q0 | idle / walk / fly | fly 16.2 ms | fly 5.1 ms | **CPU/流送受限** |
| natural | q2 | idle / fly | — | 30.7–32.8 ms | **GPU/后处理受限** |
| fantasy / nether / end | q1 | fly | — | — | 已完成，明细见 `B/matrix-2026-12-05.md` |

全部实测格**核心缺口 max=0**（无未生成方块露出）。creative 轴 12 格与部分世界画质格**未测**，逐格在矩阵文档里标了"实测 / 历史参照 / 未测 + 原因"，不做填充。

**规范要求的"每格 ≥3 有效轮"未达成**：本轮为单轮 30s 采样（预热 12s）。原因是 4C8T 上单格约 1 分钟、24 格 × 3 轮 ≈ 72 分钟连续占机，而锁在本轮被三个域排队竞争。这是实测覆盖的硬缺口，不表述为"已完成矩阵"。

### 4.3 一个有实锤收益的 A/B：每帧落地数

`?mn=` 是现成的受控旋钮。natural / q0 / fly，配对对照（30s 采样 / 12s 预热）：

| 项 | mn=4（默认） | mn=1 |
| --- | ---: | ---: |
| CPU p50 | 15.2 ms | **12.1 ms（−20.4%）** |
| fps | 57.4 | **72.7** |
| >16.7ms 帧占比 | 50.1% | **22.4%** |
| 核心缺口 / meshFail / relightFallback | 0 / 0 / 0 | 0 / 0 / 0 |

**没有改默认源码**：单轮证据、且只在 q0 fly 一档验证。要改默认值需 ≥3 轮 + 长跑复核，这条留作下一轮第一个候选。附带发现：`pumpMeshReplies` 的第二参数注释写"1/帧"、常量实际是 4，属注释漂移（FND-B）。

### 4.4 20 分钟长跑：**部分通过，堆断言没过**

- 通过：块数、几何数、近景核心缺口、WASM 失败守卫。
- **未通过**：堆趋平断言。第二圈 +559.5 MB，阈值 +320 MB；10 分钟 1.73 GB → 20 分钟 2.32 GB。记为 **FND-B-010 待根因候选**（可能是块缓存 LRU 上限、几何池未回收、或 IDB 侧累积）。
- 口径限制：headless + SwiftShader，GPU 趋势不可外推，IDB 未参与。

这条必须直说：**长跑没有证明"无泄漏"**，只证明了"块/几何/流送侧稳定，堆侧有保留"。

### 4.5 流送侧遗留待复测

- FND-B-002：`sweepChunks` 快飞时可能旁路缓存写入。
- FND-B-003：回包排队窗口内重复派发，长跑计数 `meshRedundant` 5212/28393 ≈ **18.4%**（设计上是去重跳过计数，但 18.4% 说明窗口偏大，值得收窄）。
- CR-02 已落地（方向一：首次编辑前快照纯生成底图），否决了改编码格式的方向二——后者要动 `cache.ts`/`chunkcodec.ts` 记录格式并做 schema 迁移，blast radius 会砸到 A 域。新增回归契约 `test/contracts/cr02_cache_base.ts`（16 断言）。

---

## 5. 画质与动画

### 5.1 木星纹理经度接缝（FND-C-001，已修复）

历史记录"首尾列平均 RGB 差约 40.2、512 行中 333 行 >20"。C 域**没有引用这个先验数字**，而是复刻噪声域独立重算作为基线，再在同一探针下做前后对照：

| 指标 | 修复前（复算） | 修复后 |
| --- | ---: | ---: |
| 闭环列平均通道差 | 45.798 | **4.311** |
| 差值 >20 的行数 | 376 / 512 | **14 / 512** |
| 闭环/域内相邻列比 | 11.162 | **0.958** |
| 极点行标准差 | 38.52 / 39.88 | 39.73 / 41.25 |

修复前复算值 45.798 与历史记录的 40.2 同量级但不相等（探针实现与采样口径不同），已注明差异而非直接套用。

手法：`θ=2πu` 环面 sin/cos 映射 + 3 个整数周期波纹 + 色带分数混合（避免调色板在阈值处硬跳变）。残留 14 行的差值经查是**域内调色板量化跳变**，不是 wrap 不连续——闭环/内部比 0.958 已优于域内邻差。极点行标准差上升属等距圆柱投影固有纵向收敛，未引入新纵向接缝。

### 5.2 四世界整帧实测（本机，非原生分辨率）

WebGPU / ANGLE D3D11，Iris Xe（**非软件渲染**），**1574×744**，seed 1337，q2 电影档，200 帧中位数：

| 世界 | GPU p50 | CPU p50 | readyMs |
| --- | ---: | ---: | ---: |
| natural | 9.281 ms | 5.100 | 2309 |
| fantasy | 9.899 ms | 6.400 | 2770 |
| nether | 8.428 ms | 7.500 | 2576 |
| end | 7.077 ms | 5.300 | 2260 |

档位 bundle（150 帧中位）：fantasy q0 1.610 / q1 5.288 / q2 8.981 ms；natural 1.934 / 4.473 / 8.895 ms。

> 口径限定：这是 **1574×744** 的实测，不是 2560×1440。bundle 增量是"整档耦合归因"，管线没有逐 pass 计时器，未拆到单 pass 贡献。

### 5.3 新发现：切档纹理计数净增（FND-C-009，待定性）

10 轮画质切档后纹理计数四世界同型**净增 +24**（逐轮上台阶、未回基线）；几何体增长 natural +29 / fantasy +14 / nether 0 / end +22。
C 域**没有判成泄漏**，理由是缺少长循环（≥30 轮）与资源身份归类。这是正确的：+24 可能是驱动侧纹理池缓存，也可能是真未释放，现有证据不足以定性。

### 5.4 动画

E 域两轮：第一轮只出静态审计（`82b6d96`），主控回派后才落修复（`549becd`）。动画矩阵见 `docs/round-2026-12-05/E/animation-matrix.md`。**rm 肢体动画门控需要改 `config.ts` schema**，属跨域协同项，本轮未动（见 §7）。

---

## 6. 世界与奇观

D 域逐条复现 O1–O8，并**纠正了自己上一轮的结论**：

- parity 5/5 与 v41 基线一致；r2048 计数、四档站点普查、八族 bbox（无顶/底裁剪）、seed 7777 八族均有站点 —— 全部与 v41 记录逐项吻合。
- jovian j2 物理回放坠落 63 格；O8 十二块高空空带在干净源码下仍为空气；mansion 三层无竖向梯；giza 墓室竖井无踏步。
- **aurelian a1/a2 纠偏**：设计契约（`walkDeck` / `walkway` 步行原语 + "真连通/3 宽可走进去"注释 + `civ_walk` 标 `expect: walkable`）表明属地面可走路线；离线 A* 显示 v41 甲板→城邦平台**已连通**，F1 的"不可达"更可能是**锚点落位偏差**（起点落内环壁/晶簇面 y311、终点落塔冠薄壳 y366，都不在步行面）。
- 因未取得"修前不通、修后可达"的物理证据，D **主动不改几何、不递增 `WORLDGEN_VERSION`、不生成 v42 基线**，诊断稿已回退，D 域生成源码相对 HEAD 零改动。这是正确的克制：动几何必须另有基线，不能夹带。

---

## 7. 未决 / 需要拍板

1. **j2/j3/m2/O8 十二空带/mansion 竖向/mansion·giza 可达性是否重修几何**——一旦动几何须递增 `WORLDGEN_VERSION` 41→42、另存 v42 parity 基线并重跑计数/普查/bbox/`wonder_civ_count`。CR-D-04 草案已备。
2. **四世界方块总量的统计口径**（AIR/液体语义、是否去重、走生成路径还是存档路径）未定义，无法给可信总量。
3. **rm 肢体动画门控**需改 `config.ts` schema，属跨域协同项，未动。
4. **原生 2560×1440 + 90fps 的解锁条件**：需要 ≥2K 物理显示器与独显；本轮只能给本机实测与仿真对照。

---

## 8. 提交索引（本地，未 push）

| 域 | 提交 |
| --- | --- |
| 主控 | `dd2205a` 地基 → `ae3fb4d` WORLD_FAMILY → `9f2ec0f` findings → `f1fef68` 缓存接线 → `8b4da69` frame_clock → `e43baf8` 账本 → `8becc76` 按需加载 |
| A 存档/缓存 | `a860cec` `cb54f93` `91913a6` `a1f3a55` `474de56` `ad21649` |
| B 流送/内核 | `17b41e8`（CR-02 + 拆环 + 回归契约）`2c1d2ce`（文档台账） |
| C 画质/GPU | `8948771`（接缝修复）`74dc7ea`（文档订正） |
| D 世界/奇观 | `c912cb7` `2a85aee` `82486c1` |
| E 玩法/动画 | `82b6d96` `549becd` `8bbe8e4` |
| F 工具/发布 | `dd4413c` `d1498a8` `67363f3` `125b39b` `20089be` `1fb5272` `6c4ed95` `86a93d9` |

## 9. 发现清单总览

| 域 | 条目 | 已修 | 代表项 |
| --- | ---: | ---: | --- |
| A 存档/缓存 | 16 | 6 个提交 | 跨世界存档污染、缓存串键、分片整体消失留孤儿 |
| B 流送/内核 | 10 | CR-02 + 拆环 | 脏底图复用、18.4% 重复派发、堆保留（未决） |
| C 画质/GPU | 9 | 1 | 木星接缝、切档纹理净增 +24（待定性） |
| D 世界/奇观 | 12 | 0（主动不改） | a1/a2 锚点落位偏差、j2 坠落、O8 空带 |
| E 玩法/动画 | 8 | 2 | 死亡状态污染、地图底图卡帧 |
| F 工具/发布 | 10 | 7 个提交 | 浏览器路径错、runner 通道、契约桩缺口、SW 缓存策略 |
| M 主控 | 4 | 2 | 模块环死锁、世界身份无统一取值 |

合计 **69 条**。全部条目都带位置/条件/影响/复现/修复/回归/分类/证据路径，分布在 `docs/round-2026-12-05/<域>/findings.md`。

---

## 10. 怎么复现这套结果

```powershell
cd "C:\Users\Saturn\Desktop\Minecraft Clone"
npm run build            # ~1.0s
npm run typecheck        # 0 error
npm test                 # 104 pass / 0 fail（CDP 通道，~15s）
npm run verify -- --node-only      # VERIFY PASS / 115 项 / ~25s
npm run verify -- --browser-only   # 3 项 / ~93s
node tools/review_ledger.mjs --merge   # 重算覆盖率
node tools/dut_lock.mjs status         # 设备锁状态（应为 FREE）
node tools/table_drift_check.mjs       # 方块表漂移基线，exit 0
```

性能测量前必须先 `node tools/dut_lock.mjs acquire --owner <域> --ttl <秒> --purpose "<用途>"`，测完 `release`；被污染的轮次标 `interfered:true`，不进中位数。