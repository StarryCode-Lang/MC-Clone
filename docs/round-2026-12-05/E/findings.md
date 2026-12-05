# E 域（玩法 / 动画 / 体验）发现清单 · round-2026-12-05

- 域：E — 玩法、动画、输入与体验
- 本轮基线 commit：`9f2ec0f7a9ca1f731f6bfc3b8fcd3e3b423aa088`（任务书起点 `9235144` 为历史参照；并行 A/F 域已有未提交改动，本清单未引用其改动结论）
- 基线命令：`npm test`（= `node test/run_autotest.mjs`，跑生产 dist）
- 基线结果：**104 pass / 0 fail / TEST:DONE=true**，退出码 0；本轮日志 `test/artifacts/round-2026-12-05/E/baseline-npm-test.log`
- 测量边界：本轮未持 DUT 锁、未跑帧率/GPU 性能矩阵（归 B/C 锁定窗口）；下列涉耗时结论仅做源码静态核查，实测帧耗时留给锁定窗口用 `window.__mcFrameCpuMs` / `__frameProfile` 读取。
- 分类口径：本轮复现 | 静态可核实 | 待复核 | 优化实验 | 设计约定 | 边界缺口

## 覆盖基线核对（104 例归属）

autotest 清单 104 例中，与 E 域直接相关或经 E 模块落地的用例：

- 输入/指针/菜单：`start`、`single-click-entry`、`escape-cursor-release`、`overlay-clickable`
- 玩家物理/碰撞：`spawn-grounded`、`jump`、`walk`、`collision`、`swim`、`creative-fly-place`
- 交互：`mine-collect`、`place`、`pick-block`、`minecart`、`rail`
- 生物/社交：`mobs`、`mob-los`、`mob-save`、`shear`、`breed`、`armor`、`effects`、`wolfcollar`、`mobs3`、`mobs-slime`、`mobs-horse`、`mobs-variants`、`golem-repair`、`insomnia`、`evoker`、`combat4`、`mobs4`、`nether2`、`painting`、`frame-rotate`
- 容器/工作台：`large-chest`、`chest-facing`、`chest-blocked`、`craft-status`、`craft3`、`craftcontainers`、`enchant`、`anvil`、`grindstone`、`lapis`、`enchbook`
- 生存/状态：`eating`、`crops`、`crops2`、`fluid-flow`、`fluid-persist`、`furnace-smelt`、`furnace-facing`、`furnace-lit`、`bed`、`trade-trading`、`trading-level`、`trade-tiers`、`brew`、`shield`、`effecthud`、`milk`、`totem`、`difficulty`、`crossbow`、`aqua`、`amethyst`
- 红石/机械（交互落地经 E 入口）：`redstone`、`redstone2`、`redstone3`、`tripwire`、`dispenser`、`hopper`、`observer`、`sticky`、`pistonanim`、`pistonpush`、`platepower`、`redstoneext`
- 反馈/音视：`fx-pool`、`audio-spatial`、`precip-shelter`、`daynight-clock`
- 资源池回归：`mob-lifecycle-100`、`equipment-replace-100`、`projectile-thin-wall-100`

归属其他域、不计入 E 覆盖：`worker-fault-recovery`、`wasm-kernel`、`terrain`、`lighting`、`lighting-delta`、`torch`、`underground`、`dig-down`、`spawn-underground`、`deep-dig`、`roundtrip`、`mesh-pool`、`nether`、`command2`（命令系统本体，E 仅消费其结果）。

未被 104 例覆盖、且本轮代码走查识别出的关键路径见 FND-E-004。

---

## FND-E-001
- 位置: src/survival.ts:173-239（`die()` / `respawn()`）；src/effects.ts:79-84（`clearEffects()`）
- 条件: 携带持续状态效果（中毒/再生/吸收/抗火等）死亡 → 点击「重生」。`die()` 与 `respawn()` 均未调用 `clearEffects()`；`activeEffects` 在跨死亡过程中保留。
- 影响: 复活后残留上一世的持续效果：毒/凋零类仍可能继续结算扣血；吸收点数残留；与官方「死亡清除效果（特定增益除外）」口径不一致。低-中危，属状态隔离缺口。
- 复现: 静态可核实调用缺失；运行时复现入口（待 B/C 装配窗口补跑）：`/effect poison 30` → 致命伤害触发死亡屏 → 点 `#btnRespawn` → 读 `effectRemaining('poison')` 应 >0（复现残留）。增量脚本骨架见 `tools/ux_lifecycle_audit.mjs`（LIFE-001/002）。
- 最小修复: 在 `respawn()` 开头（或 `die()` 末尾）调用 `clearEffects()`；注意保留重生后 health/hunger/saturation 的既有重置口径，吸收点数随 `clearEffects` 一并归零。
- 回归: 新增浏览器用例：带效果死亡 → 重生 → 断言 `activeEffects` 为空；现有 104 例无此路径。
- 分类: 待复核（静态可核实：两个函数体均无 `clearEffects(` 调用）
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\E\lifecycle-audit.json`（LIFE-001、LIFE-002、clearEffects.callers.survival=false）

## FND-E-002
- 位置: src/main.ts:217-222（walkPhase 推进与注释口径）；src/steve.ts:120-178（玩家四肢）；src/entities.ts:2659-2720（生物腿/臂/翅/尾）
- 条件: `settings.rm=true`（减弱动效）时，镜头摆动、手持摆动、降水粒子、光柱呼吸、UI 过渡已被抑制；但 `walkPhase` 仍按速度累加，玩家摆腿/摆臂、生物步态/扇翅/摆尾照常播放。main.ts:218 注释明确「第三人称四肢动画不受影响」，即当前为有意范围限定。
- 影响: 对前庭敏感用户，跑动摆腿、扇翅、摆尾仍在画面中持续运动；与 `prefers-reduced-motion` 的通用预期存在差距。属无障碍覆盖缺口，非崩溃类缺陷。
- 复现: 静态可核实：steve.ts / entities.ts 姿态段未 import `reducedMotion()`；main.ts:222 的相位推进不随 rm 门控。
- 最小修复（候选，需产品确认范围）: rm 开启时将腿/臂/翅/尾振幅钳为 0，或冻结 `phase/walkPhase` 推进；保留攻击挥臂、受击红闪等反馈类必要动效。
- 回归: 设置切换 rm 开/关，第三人称下采样肢体骨骼角，断言 rm 开启时振幅趋零。
- 分类: 设计约定 / 待复核（现有注释为有意边界，是否扩展到肢体需决策）
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\src\main.ts` 217-222；`C:\Users\Saturn\Desktop\Minecraft Clone\src\steve.ts` 全文；`C:\Users\Saturn\Desktop\Minecraft Clone\src\entities.ts` 2659-2720

## FND-E-003
- 位置: src/map.ts:187-243（`ensureMapBase`）；src/map.ts:75-101（`refreshMiniTerrain`）；src/map.ts:122-151（`scanCivSites`/`refreshCivSites`）；src/map.ts:245-267（`listLandmarks`）
- 条件: 打开地图、平移超阈值、切缩放档位时，`ensureMapBase` 在主循环内同步重建 256×256=65536 格地形底图：两遍循环先取 `heightAt()`，着色通道再查 `overworldBiomeAt()`（下界走 `netherBiomeNameAt()`）；`ensureMapBase` 末尾 242 行嵌套触发 `refreshCivSites(true)`。小地图 64×64=4096 格，100ms 节流；地标扫描按 12 类结构中心在 ±300 格内循环。全链路无 Worker、无分片让出、无任务令牌/过期取消。
- 影响: 大地图首开与每次缩放/大平移可能在主线程同步阻塞；样本规模见上。既有减负措施：迷雾层按粗格降采样（314-319 行）、文明扫描 4s/1024 格节流（156 行）。
- 实测帧耗时: 本轮未持锁测量，不给臆造数字。可观测钩子：`window.__mcFrameCpuMs`（main.ts:554）、`__frameProfile`（main.ts:158-162）；既有性能探针 `tools/perf_visual_quality.mjs` README 已含「地图缩放」帧时间采集路径，建议在 B/C 锁定窗口补测 P50/P95/峰值。
- 增量可行性与代价:
  1. 分块增量缓存：按 `(区块格, mapScaleIndex)` 缓存已采样瓦片，平移只补新落入视口的瓦片，缩放复用同档；代价是缓存内存与编辑/探索失效同步。
  2. 过期取消：扫描携带递增令牌，回调落地前比对令牌，丢弃过期结果；代价是少量废算，可避免旧底图覆盖新视野。
  3. 异步下沉：高度/群系采样移入 Worker，主线程只提交视口范围、回贴位图；代价是采样接口可序列化、与世界编辑/存档的一致性保证，跨 D/B 域需单独评估。
- 复现: 静态可核实源码路径；脚本 `tools/ux_map_scan_audit.mjs` 输出 `test/artifacts/round-2026-12-05/E/map-scan-audit.json`（4 个扫点、worker=false、cancelToken=false）。
- 最小修复: 优先做方案 1（瓦片缓存）+ 方案 2（令牌取消）；方案 3 仅在锁定窗口实测确认主线程峰值不可接受后立项。
- 分类: 静态可核实 / 优化实验
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\E\map-scan-audit.json`

## FND-E-004
- 位置: 覆盖矩阵详见 `docs/round-2026-12-05/E/animation-matrix.md`；源码入口分布见下
- 条件: 逐条核对 104 例后确认以下 E 关键路径无自动化用例：
  1. 死亡 → 死亡屏 → 重生全流程（见 FND-E-001）；
  2. 地图/罗盘/小地图：Tab 开合、缩放档位、玩家/出生点/村庄/天空之城标记、文明地标列表（autotest 内无 `map`/`compass`/`landmark` 断言；仅 `test/ux_walkthrough.mjs` 做过基础开合）；
  3. Boss：末影龙/凋灵仅有 `/summon dragon` 应被拒绝的命令校验（autotest command2），阶段状态机/血条/翼与姿态无采样；
  4. 骑乘姿态：`mountMob/dismountMob` 状态由 `minecart`、`mobs-horse` 两例覆盖，但座位跟随偏移与骑乘姿态动画未取证；
  5. 后台/失焦恢复：`visibilitychange`/`blur` 后按键与指针状态恢复无断言；
  6. 反复进出世界 / 频繁切档的全局与随机状态隔离无长程回归。
- 影响: 上述路径回归无自动化兜底；本轮结论以代码走查 + 既有动画探针证据为准，不能视为已测通。
- 复现: 静态可核实：`src/autotest.ts` 全文 grep 无 `mapOpen`/`toggleMap`/`addMapMarker`/`respawn`/`visibilitychange`/`gamepad` 断言。
- 最小修复: 按优先级补浏览器用例：死亡-重生 → 地图开合/缩放/标记 → 骑乘姿态 → 后台恢复；脚本落 `tools/ux_*.mjs`，不改动 `test/` 共享脚本。
- 回归: 每条新用例接入 `verify` 编排前先在本地 dev/dist 双跑通过。
- 分类: 边界缺口 / 测试缺口（静态可核实）
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\E\baseline-npm-test.log`（104 例清单）；`C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\E\lifecycle-audit.json`（gaps）

## FND-E-005
- 位置: E 运行期随机数热点：src/entities.ts（163 处 `Math.random`）、src/fx.ts（39）、src/chest.ts（21）、src/crops.ts（21）、src/mobrules.ts（26）、src/weather.ts（14）、src/interaction.ts（14）；src/player.ts:397 践踏农田
- 条件: 无全局可注入的固定随机种子 / RNG 替换入口。同一提交连跑两轮 `npm test`，随机相关中间值漂移：砂轮返还经验 `xp=17/credited=22` → `18/12`；附魔书词条 `[22,1] type 327 dur 465` → `[0,1] type 500 dur 59`；交易升级经验 `137` → `135`；女巫掉落球 `3` → `2`。断言阈值宽松故两轮均 pass。
- 影响: 回归比对无法逐值复现；涉及掉落、附魔、交易、AI 绕行的场景在自动化中只能容忍区间断言。建议在需要确定性的测试路径上提供种子注入钩子（契约测试传固定值，运行期默认 `Math.random`）。
- 复现: 本轮基线日志 vs F 域历史基线日志逐行对比；计数见 `lifecycle-audit.json` randomHotspots。
- 最小修复: 评估在配置层暴露可替换 RNG（默认 `Math.random`，测试可注入种子 PRNG）；纯展示/粒子类随机可不接入。
- 分类: 设计约定 / 隔离缺口（静态可核实 + 两轮基线对比）
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\E\baseline-npm-test.log`；`C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\F\baseline-npm-test.log`（历史参照，非本轮产物）

## FND-E-006
- 位置: 全 src 检索无 `gamepad`/`Gamepad`/`navigator.getGamepads` 调用；输入路径仅键鼠（input.ts）+ 触屏（touch.ts/touch_state.ts）
- 条件: 任务清单「罗盘、手柄（若已有支持）」——核查结论：当前版本**无手柄输入支持**。
- 影响: 手柄玩家无法操作；属功能缺口而非运行缺陷。罗盘绘制已有（map.ts `drawCompassRose`），随地图/小地图路径一并缺自动化覆盖（见 FND-E-004）。
- 复现: 静态可核实：`Grep gamepad|Gamepad src/` 无命中。
- 最小修复: 若列入路线图，新增 `gamepad.ts` 轮询循环，映射摇杆移动/视角、按键跳跃/攻击/放置，复用既有 `keys`/触屏动作分发；本轮不实现。
- 分类: 边界缺口（设计约定）
- 证据: 源码检索记录见 `C:\Users\Saturn\Desktop\Minecraft Clone\docs\round-2026-12-05\E\findings.md` 本节；`lifecycle-audit.json` LIFE-004 对照

## FND-E-007
- 位置: src/steve.ts:177-182（游泳姿态）
- 条件: 水中移动时 `swim = sin(walkPhase*1.5)*1.1` 叠加进 `swing`；手臂 `armL/armR` 与腿部 `legL/legR` 共用同一 `swing` 相位（腿角 ∓swing）。腿部没有独立的打水/蛙泳相位，随手臂同一摆动带起带落；对比官方游泳姿态腿部有独立交替踢水。
- 影响: 水中姿态近似「摆腿」而非蛙泳/踢水；纯视觉问题，不影响碰撞/物理。
- 复现: 静态可核实姿态段；运行时复现：入水后水平移动，第三人称观察腿部与手臂同相、无独立踢水相位。
- 最小修复（候选）: 游泳态下腿部按独立相位做小幅交替踢水，幅度小于陆地步态；手臂保留划水相位。
- 回归: 水下移动帧序列采样腿部骨骼角，断言腿相与臂相存在相位差。
- 分类: 待复核 / 优化实验
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\src\steve.ts` 175-182

## FND-E-008
- 位置: src/survival.ts:211-239（`respawn()`）；src/player.ts:36（玩家状态字段）
- 条件: 重生重置 `health/hunger/saturation/exhaustion/air/vel/fallDist`，但未显式复位 `eatT`、`onGround`、`inWater`、`headInWater`、`lavaT`、`stepAcc`、`swimAcc` 等瞬时/环境累加器；`attackT/hurtT/shieldBlocking` 等配置级计时也未在重生路径清零。
- 影响: 复活瞬间可能残留受伤红闪、攻击摆臂、划水/着地判定等短时状态；具体是否可见需运行时确认。
- 复现: 静态可核实字段清单见 `lifecycle-audit.json` LIFE-003。
- 最小修复: `respawn()` 内补齐上述累加器复位，与 FND-E-001 的效果清理同批处理。
- 回归: 死亡前触发受击/进食/涉水，重生后下一帧断言相关计时归零。
- 分类: 待复核（静态可核实字段未复位）
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\E\lifecycle-audit.json`（LIFE-003）

---

## 第二轮修复回填（2026-12-05，commit `549becd`）

> 回归基线：`npm test` = **104 pass / 0 fail / TEST:DONE=true**，退出码 0（日志 `test/artifacts/round-2026-12-05/E/post-change-npm-test-r2.log`）；`npm run typecheck` 退出码 0（`typecheck-round2.log`）。
> 探针：`node tools/ux_lifecycle_audit.mjs`（静态接线核查）；`node tools/ux_lifecycle_audit.mjs --browser`（隔离 profile 真实浏览器探针，7 PASS / 0 FAIL，报告 `lifecycle-browser.json`）。本轮未持 DUT 锁，未做帧耗时/性能采样。

### FND-E-001 · 死亡/重生残留持续效果 —— 已修复

| 栏位 | 内容 |
| --- | --- |
| 修复 commit | `549becd`（`src/survival.ts` `respawn()`） |
| 修复前复现 | 静态核实 `die()`/`respawn()` 两函数体均无 `clearEffects(` 调用；运行时旧路径：`/effect poison 30` → 致命伤害进死亡屏 → 点 `#btnRespawn` → `effectRemaining('poison')` 残留 >0。第一轮证据：`lifecycle-audit.json` 旧版 `clearEffects.callers.survival=false`。 |
| 修复后断言 | 隔离浏览器探针：`addEffect('poison',30,0)` + `addEffect('regeneration',10,0)` → `effectCount()=2`；`damage(999)` 进死亡态（死亡时计数仍为 2，死亡特效读取 `activeEffects` 的路径未受影响）；`respawn()` 后 `effectCount()=0`。静态 LIFE-001 `callsClearEffects=true`。证据：`lifecycle-browser.json`（「施加效果后计数=2」「重生后效果计数=0」）。 |
| 代价 | `respawn()` 入口一次 `clearEffects()`：清 `activeEffects`/吸收点数/剩余计时并钳制生命；无新内存分配。清理放在重生入口而非 `die()`，以保留死亡屏特效对 `activeEffects` 的读数。除持续效果外，生命/饥饿/饱和/疲劳/氧气/速度的既有复位口径不变。 |

### FND-E-008 · 重生未复位瞬态累加器 —— 已修复

| 栏位 | 内容 |
| --- | --- |
| 修复 commit | `549becd`（`src/player.ts` 新增 `resetPlayerTransient()` / `playerTransientSnapshot()`；`src/survival.ts` `respawn()` 调用） |
| 修复前复现 | 静态核实重生路径未复位 14 项瞬态/环境累加器：`eatT`、`onGround`、`inWater`、`headInWater`、`lavaT`、`stepAcc`、`swimAcc`、`drownT`、`regenT`、`starveT`、`hurtT`、`attackT`、`shieldBlocking`、`shieldBlockT`；修复前在死亡前置脏这些字段，重生后下一帧仍读得到残留。第一轮证据：旧版 `lifecycle-audit.json` LIFE-003 清单。 |
| 修复后断言 | 探针 A2 弄脏累加器（`stepAcc=2`、`swimAcc=1.5`、`drownT=2`、`regenT=1`、`starveT=1`、`hurtT=0.4`、`attackT=0.3`、`shieldBlocking=true`、`shieldBlockT=0.3`、`eatT=0.5`、`inWater/onGround=true`）；A4 `respawn()` 后快照 14 项全部归零 / 置 `false`。静态 LIFE-003 覆盖 14/14，`missing=[]`。证据：`lifecycle-browser.json`（「重生前累加器可被弄脏」「重生后累加器归零/举盾态清除」）。 |
| 代价 | 新增一个纯复位函数与一个只读快照（诊断/测试钩子，正常游戏流程不读取）；配置级计时经既有 `_setXxx(0|false)` setter 复位。不触碰生命/饥饿/氧气/速度/跌落距离（仍由 `survival.respawn` 复位），与 FND-E-001 同批处理。 |

### FND-E-003 · 地图底图同步全量扫描 —— 最小可行改进落地（按列分片 + 帧预算开关）

| 栏位 | 内容 |
| --- | --- |
| 修复 commit | `549becd`（`src/map.ts` `ensureMapBase()` 重构为分片续作） |
| 修复前复现 | `ensureMapBase` 在主循环内单次同步遍历 256×256=65536 格：先 `heightAt()` 取高，着色通道再查 `overworldBiomeAt()` / `netherBiomeNameAt()`，末尾嵌套触发 `refreshCivSites(true)`；无 Worker、无分片让出、无取消令牌。第一轮证据：`map-scan-audit.json`（`worker=false`、`cancelToken=false`）。本轮未持锁，未给帧耗时数字。 |
| 修复后断言 | 方案选择「按列分片 + 帧预算常量」（代价小、可回退；未做瓦片缓存）。常量 `MAP_BASE_COLS_PER_FRAME = 64`：每帧最多填 64 列，256 列约 4 帧续作；目标中心 / 缩放档位变化则丢弃旧 `pendingBase`；填满 256 列才 `swap` `mapBase`、收集图标、触发文明扫描；渐进期间保留旧底图，`drawMap` 不擦除。着色邻域（左格 `hx`、上格 `hz`）在列流式采样下仍可取到。开关：把 `MAP_BASE_COLS_PER_FRAME` 置 `0` 即退回旧的单帧同步构建，供 A/B 对照。静态接线核查见 `lifecycle-audit.json`；地图扫点复跑 `tools/ux_map_scan_audit.mjs` 更新 `map-scan-audit.json`。 |
| 预期收益 | 把单次 65536 格的同步采样拆到约 4 帧，消除单帧长尾阻塞；采样口径、配色与阴影计算不变。 |
| 代价 | 首开地图约 4 帧内底图为旧/空；`pendingBase` 额外持有一份 256×256 `hgrid`（Float32Array）+ 一份 `ImageData`；续作期间每次 `ensureMapBase` 按预算推进。实测 P50/P95/峰值帧耗时留给 B/C 持 DUT 锁窗口，本轮不测量、不臆造。 |

### 设计约定项：本轮不改默认行为

- **FND-E-002（rm 不抑制肢体动画）**：维持既有范围限定，未改默认行为。候选的 rm 肢体门控需要在设置 schema（`src/config.ts`，属本轮禁改域）新增可选开关；实现成本虽低，但属跨域协同，本轮不擅自加 schema。留待配置域协同后做成「可选设置项 + 默认关闭」。若后续开启，影响面：仅冻结/钳制腿/臂/翅/尾振幅，攻击挥臂、受击红闪等反馈类必要动效保留。
- **FND-E-006（无 Gamepad 支持）**：维持边界缺口记录，本轮不实现手柄轮询；输入路径仍为键鼠 + 触屏。

---

## 已核对、本轮不报缺陷的项

- 指针锁释放/恢复：`input.ts:338` 在 `visibilitychange` hidden 时 `releaseGameInput(false)` 清空 keys 与鼠标键；`touch.ts:401-405` blur/hidden 清触屏动作。回到页面后需点击画布重新锁指针（浏览器指针锁要求用户手势），无自动重锁属合规边界，非缺陷。
- 面板互斥：`src/ui/panels.ts` 提供同组 `closePanelsInGroup` 与 `topHotkeyPanel/closeTopPanel`；容器/工作台/成就/统计面板走统一注册表，交错关闭有归属路径。
- 寻路：`src/pathfind.ts` A* 带 400 节点预算（追击/逃跑 24 格内、0.6s 冷却调用，entities.ts:2626-2639），超预算回退贪心侧移，不卡死主线程；本轮未发现路径缓存缺失导致的明显卡顿证据。
- 粒子池：`src/fx.ts:67-88` 固定容量顶点色池轮转，稳态零分配；页面级切档走整页重载，无跨世界粒子残留证据。
- 第三人称防穿墙：main.ts:231-248 逐距检测实体碰撞，封闭空间 `fpFallback` 回退第一人称，门控存在。
