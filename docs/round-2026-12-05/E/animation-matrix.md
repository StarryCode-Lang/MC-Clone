# E 域动画一致性矩阵 · round-2026-12-05

- 口径：固定实体句柄（既有探针挂 `globalThis.__probe`，不按类型重找个体）与同一时间轴（`walkPhase` / `m.phase` / `atkAnimT` / `hurtT` / `deathT` 均由主循环 dt 驱动）。
- 取证来源：
  - 历史既有探针（seed 1337，提交 `b1c41e4`）：`test/artifacts/structures-audit/anim/`（ANIM-REPORT.md + attack/gait/wings/tail/death/hurt-chest JSON + shots/）。
  - 本轮源码走查：`src/steve.ts`、`src/entities.ts`、`src/mob_models.ts`、`src/pathfind.ts`、`src/player.ts`、`src/survival.ts`、`src/main.ts`。
- 状态标记：**已取证**（运行时骨骼/材质读数通过）｜**代码核对**（源码路径与参数已核，未在本轮跑运行时采样）｜**未覆盖**（无代码外证据，列入缺口）。
- 本轮未跑帧率/低帧/后台恢复的动画序列采样（测量窗口归 B/C 锁定）；远近场与低帧结论以静态门控为准，待锁定窗口补帧序列。

## 1. 玩家（steve）

| 动作 / 姿态 | 驱动句柄 · 时间轴 | 源码位置 | 结论 | 缺口 / 待复核 |
|---|---|---|---|---|
| 第一人称 | 相机 + `heldGroup`/`heldItemModel`；无玩家本体渲染 | main.ts:226-227、inventory.ts:178-181 | 代码核对：手持物随步摆动由 `bobAmp` 门控，rm 关闭 | 首人称无肢体需求；装备即时替换见下 |
| 第三人称（背面/正面） | `camMode` 0/1/2；`updateSteve` 每帧装配 | main.ts:231-248、steve.ts:155-178 | 代码核对：防穿墙逐距检测，封闭空间 `fpFallback` 回退 | 第三人称肢体相位与速度一致性未在本轮采样 |
| 步态（走/跑） | `walkPhase`（main.ts:222）→ 腿/臂 `sin(walkPhase)` | steve.ts:163-176 | 代码核对：摆幅随步频；生物侧走/跑已由既有探针取证（gait.json） | 玩家步态缺独立帧序列；rm 下相位仍推进（FND-E-002） |
| 转身（yaw） | `player.yaw` → 模型 `group.rotation.y` | steve.ts:157 | 代码核对：朝向跟随视角 | 转身无躯干/头部滞后动画（官方有轻微头部跟随），非缺陷 |
| 跳跃 | `onGround`/vel；空中腿摆置 0 | steve.ts:166、player.ts 物理段 | 代码核对：离地后步态摆动冻结 | 空中无收腿姿态；待运行时复核观感 |
| 游泳 | `swim` 正弦叠加进 `swing`；臂腿共用同一相位，腿无独立打水 | steve.ts:177-182 | 代码核对：腿部随臂同相摆动，无独立蛙泳/踢水相位（FND-E-007） | 需补独立腿部踢水相位 |
| 飞行 | `flying` 门控镜头摆动；姿态同空中 | main.ts:220、steve.ts | 代码核对：飞行不切专用姿态 | 悬停/俯冲无姿态区分，待产品确认 |
| 攻击（挥臂） | `attackT`（main.ts:252 衰减）→ 右臂下劈 | steve.ts:172-176 | 代码核对；生物挥臂既有探针取证（attack.json：0.32s、峰值 ~1.82rad） | 玩家攻击臂波次未单独采样 |
| 受击（红闪） | `hurtT`（main.ts:253 衰减）→ 材质 lerp | steve.ts、fx 受击通道 | 已取证（hurt-chest.json：hurtT 0.257→0，色 `f3bbbb`→基色） | 玩家本体受击闪红路径未单独截图 |
| 死亡 | `deathT` 0.8s；侧倒 1.35rad、下沉 0.15、透明度→0.25，≥1.2s 隐藏 | steve.ts:120-128 | 已取证（death.json：侧倒/下沉/渐隐/隐藏门控符合参数） | — |
| 装备切换 | `updateHeld` 即时替换手持模型；护甲 `setArmorVisual` 改色 | inventory.ts:236-238、steve.ts:130 | 代码核对：**无过渡动画**，模型即时更换（by design） | 若需要切换过渡需单独立项 |
| 骑乘跟随 | `__mcRiding()` 取坐骑位置 + `rideSeatOffset(type)` | player.ts:202-205、entities.ts:785-813 | 代码核对：座位高度按类型偏移，速度随坐骑 vel | 骑乘姿态/腿部收拢未取证（FND-E-004） |

## 2. 生物（mob）

| 类别（代表类型） | 动作 / 姿态 | 驱动句柄 · 时间轴 | 源码位置 | 结论 | 缺口 / 待复核 |
|---|---|---|---|---|---|
| 陆地被动（牛/猪/羊/鸡/ mooshroom/兔/狐狸/熊猫…） | 走/跑步态 | `m.phase` 按 `dt*sp*freq` 推进；腿 `sin(phase)` 正反相 | entities.ts:2659-2680 | 已取证（gait.json：羊走 0.544rad/5.60rad·s⁻¹，跑 0.780rad/runGait 正确） | 单脚触地无落地冲击校验；脚长/髋高按盒体近似，未见穿模证据 |
| 陆地敌对人形（僵尸/骷髅/掠夺者/卫道士/幻魔者…） | 移动 + 攻击挥臂 | `atkAnimT` 衰减；臂枢轴 `arms[].rotation.x` | entities.ts:2681-2690、mob_models.ts:53 | 已取证（attack.json：zombie 右臂波次与骨骼数一致）；卫道士单臂/四腿与模型池一致 | 受击后退、硬直与速度脱节情况未采样 |
| 飞行（蜜蜂/幻翼/蝙蝠/恶魂/vex/phantom） | 扇翅（移动/悬停） | 翅枢轴 `wings[].rotation.z = ±flap`；相位 `phase*(fastFlap?3:1.6)` | entities.ts:2691-2700 | 已取证（wings.json：bee/vex 移动/悬停振幅分层、双翅反相符合） | vex/phantom 自然 AI 不置 `moving=true`，移动翅幅分支靠冻结 seam 取证 |
| 水生（cod/salmon/河豚/热带鱼/鱿鱼/发光鱿鱼/海豚/蝾螈/守卫者） | 摆尾划水 | 尾枢轴 `tail.rotation.y = sin(phase*2)*coef` | entities.ts:2701-2706 | 已取证（tail.json：移动 0.291 vs 静止 0.156，约 1.86×） | 水生生物身体俯仰/侧倾未逐项核对 |
| 节肢/史莱姆（蜘蛛/洞穴蜘蛛/史莱姆/岩浆怪） | 贴墙攀爬 + 跳跃 | 追击撞墙分支：vel.y=3 上爬 / 6.4 跳格 | entities.ts:2642-2648 | 代码核对：蜘蛛爬墙、通用跳一格有分支 | 攀爬姿态无专用骨骼动作 |
| 坐骑（马/驴/骡/骆驼/羊驼/猪/船/矿车） | 乘骑移动 + 跳跃 | 骑乘分支直接推进 `m.pos`；速度 `rideSpeedOf`/个体属性 | entities.ts:1162-1205 | 代码核对：坐骑位移与碰撞分轴；玩家跟随见玩家行 | 坐骑自身步态与骑乘者姿态未取证 |
| 村民 / 僵尸村民 / 流浪商人 | 常态站立 + 社交/交易 | 复用通用腿/臂姿态；职业染色由 `applyVillagerVariant` | mob_models.ts:159、entities.ts:510-511 | 代码核对：无专用村民动作集 | 交易时无表情/手势动作；未采样 |
| 鹦鹉（停肩） | 肩部驻留 | `perched` 分支跳过 AI/物理，位置取玩家肩点；受伤/潜行跳/死亡离肩 | entities.ts:1207-1214 | 代码核对：挂点跟随玩家 | 离肩落回 AI 的落地姿态未复核 |

## 3. Boss 与机械 / 容器

| 对象 | 动作 / 姿态 | 驱动句柄 · 时间轴 | 源码位置 | 结论 | 缺口 / 待复核 |
|---|---|---|---|---|---|
| 末影龙（dragon） | orbit 盘旋 → charge 冲撞 / rest 恢复；低血狂暴 | 纯状态机 `dragonNextPhase`；模型独立构建不走模型池 | wonder_r32_dragon.ts:16-57、63-85；entities.ts 挂接 | **未覆盖**：阶段切换、盘旋浮沉、双翼扇动、冲撞朝向均无运行时采样；autotest 仅校验 `/summon dragon` 被拒绝 | 需 Boss 专项帧序列：阶段门控、翼相、碰撞体 7×4 与位移一致性 |
| 凋灵（wither） | 三阶段/回血/召唤（按 R34 实现） | 纯逻辑在 wonder_r34_wither.ts；主线程挂接 entities.ts | wonder_r34_wither.ts；entities.ts:383 | **未覆盖**：同上，无 Boss 行为/姿态取证 | 同上 |
| 铁傀儡 / 雪傀儡 | 行走 + 攻击；铁傀儡裂纹三层显隐 | 通用步态；裂纹层 `cracks[]` 按血量档位 | mob_models.ts:63、entities.ts | 代码核对：修复（golem-repair 用例覆盖数值） | 攻击挥拳姿态未采样 |
| 箱子 / 大箱 | 箱盖开合缓动 | `OPEN_ANGLE=1.45rad`，`k=min(1,dt*13)` | chest_lid.ts；既有探针 hurt-chest.json | 已取证端点：开盖 1.45rad/visible，合盖 0/隐藏；**缓动中段未采到**（帧 dt 尖峰 + CDP 往返错过 ramp），公式经源码核对 | 非逻辑缺陷；如需中段曲线需慢动作探针 |
| 活塞 / 合成器 / 发射器等机械 | 推臂/产物动画 | 红石规则驱动；容器面板状态 | redstone*.ts、crafter.ts | 代码核对：`pistonanim` 用例覆盖活塞臂动作状态 | 机械与容器联动的姿态时序未逐项帧采样 |

## 4. 环境与设置敏感性

| 维度 | 现状 | 结论 | 缺口 |
|---|---|---|---|
| 远近场 | 模型/材质按类型池化，`frustumCulled=false` 仅粒子；生物包围盒跟随 `m.pos` | 代码核对：远场无 LOD 骨骼降级需求（盒体模型） | 远场抖动/穿模未在本轮实测 |
| 低帧 / 大 dt | 姿态系数均用 `dt` 衰减/推进；堆预算 150-400 节点防寻路卡死 | 代码核对：无逐帧累加的固定步长假设 | 低帧下箱盖 `k=min(1,dt*13)` 易单帧直达端点（既有报告已记） |
| 后台恢复 | hidden/blur 释放输入；返回后需点击重新锁指针 | 代码核对（FND-E-004 未覆盖项） | 无恢复后动画状态连续性断言 |
| 减少动效（rm） | 抑制镜头/手持/粒子/雨雪/光柱/UI 过渡；**不抑制**肢体与翅尾动画 | 代码核对（FND-E-002） | 需决策是否把振幅/相位纳入 rm 范围 |
| 随机状态隔离 | 运行期 `Math.random` 无种子注入入口；跨轮中间值漂移已记录 | 静态可核实（FND-E-005） | 测试路径需可注入固定 PRNG |

## 5. 矩阵缺项汇总（必须补测）

1. 玩家：第三人称步态/攻击/游泳/飞行姿态帧序列；骑乘姿态与座位跟随。
2. Boss：末影龙、凋灵阶段状态机 + 翼/身姿态 + 碰撞体与位移一致性。
3. 水生/坐骑/村民：身体俯仰、坐骑步态、交易手势。
4. 后台恢复与低帧下的动画连续性；rm 开关对肢体振幅的影响基线。
5. 箱盖缓动中段曲线（慢动作探针补采）。
