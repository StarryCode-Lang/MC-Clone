# 剩余问题总清单（2026-11-22 收口轮）

> 本文档是上一版「收官后遗留清单」的收口版：上一版列出的 **P1 6 条、P2 4 条、工程遗留 5 条已全部关闭**；
> 内容边界中 **9 项落地**，剩余部分改为「需新系统/新资产的扩展项」并给出明确理由，不再作为缺陷跟踪。
>
> **当前基线（本机 i7-11370H / Intel Iris Xe）**
> - `npm run verify` → **VERIFY PASS，103 项，26.6s**
> - `npm run verify:full` → **VERIFY PASS，109 项，176.8s**（含 delta 3000 步 + 双渲染冒烟 + 远景/奇观/视点/触屏）
> - `npm run test:contracts` → **89 项，18.7s**（84 契约 / 5 组）
> - `npm run test:all` → **TEST:ALL PASS**（84 契约逐进程 + autotest 104 用例）
> - 两个 `npm run verify` **并行**实跑均 PASS（26.6s / 32.3s）；两个 `verify:quick` 并行亦 PASS
> - 浏览器 autotest **104 项**；配方 **488**；契约 **84**；图集 **8×88=704**；`WORLDGEN_VERSION 38`；世界普查 **52 类**
> - 工作树提交见文末「提交」
>
> 上一轮 10 个 workflow run（两轮 wiki 对齐 18 波 + 性能清洗收官 + 清理批 + 两个演示流）的执行记录已复核；
> 本文只保留与代码现状对应的结论，历史过程见 git log 与 `docs/minecraft-alignment.md`。

---

## 一、P1 真实风险：全部关闭

### 1.1 updateChunks 帧预算残余 → 释放编码拆帧 + 真实 deadline
- **修复**：`src/mesher.ts:686-735` 新增两级释放队列：
  - `scanReleaseCandidates()` 每 8 帧只登记候选（数值键去重，单次 ≤4096 条，游标随 queue 重建归零）；
  - `processReleaseQueue()` 每帧按「≤0.75ms 或 ≤8 块」执行 `encodeFarColumns + cachePut + data=null + 5 个 unregister`，处理时重新校验距离/数据驻留；
  - `src/mesher.ts:781` `deadline = t0 + budgetMs`，far/horizon/释放队列统一用 `deadline - now` 求剩余（`src/mesher.ts:884-885`），不再各自重新取样满额预算。
- **仍保留的边界**：单次 `buildFarGroup/buildHorizonTile/buildChunkMesh` 不可抢占（原 1.1c），`flushDirtyMeshes` 只在两次 build 之间查预算；这是现有网格化 API 的结构约束，未在本轮强行改。
- **量级**：快速传送「数百区块同时变远」时释放摊到约 1–1.5s，稳态飞行远低于排空速度。

### 1.2 containerComparators 未加载区块同步生成 → loaded 门控
- **修复**：`src/world.ts:152` 新增 `isChunkDataLoaded()`（不触发按需生成）；`src/redstone.ts:164-172` 经 `globalThis.__mcChunkDataLoaded` 钩子取用（world 桩契约不识别新命名导出，钩子缺失时退化为旧行为）；`src/redstone.ts:500/506` 对比较器自身格与容器背面格都判，未加载则 `continue` 且**保留**登记。
- **效果**：玩家远离后残留比较器不再每 0.25s 触发一次同步区块重建；回到附近自动恢复轮询。

### 1.3 beaconBuffAt 每秒全扫 → 距离/高度/加载三重门控
- **修复**：`src/main.ts:32-45` `nearbyLoadedBeacons()`：水平轴距 ≤ `BEACON_TIERS` 末项（33）、`|dy| ≤ 12`、信标所在区块已加载；`src/main.ts:311` 改为传过滤后的列表。真正是否生效仍由 `beaconBuffAt` 逐层数基座决定（只早退必然无增益项）。
- **保留**：登记表项不删除（信标数量极小），已破坏信标由 `beaconBuffAt` 的 `scan` 读到非 BEACON 后跳过。

### 1.4 红石线形状 JS/Rust 双实现 → 472 断言 wasm 契约
- **修复**：新增 `test/contracts/wire_wasm.ts`（真实 `mcvoxel.wasm`）：
  - 常量账本（609/688、5 档、80 tile、旧 221 归无电档）；
  - 17 个红石线 ID 的 UVT face1 反解往返；
  - 5 亮度档 × 16 邻接掩码真实网格化对拍 + 五档基址间隔 16；
  - 已用「临时注入 +1 → 契约失败 → 还原重建」验证契约确实守护 wasm，而非空转。
- **结论**：Rust 侧保持 UVT 参数化，未发现漂移；`node tools/build_wasm.mjs` 重建产物 76,892 bytes 与 HEAD 逐字节一致。

### 1.5 getBlock 远距读语义 → 契约锁定
- **口径**：已存在但 `data=null` 的区块，距流送锚点 >8 区块 → 返回 AIR，且不得触发 `genChunkData`；锚点内同步重建；从未生成的坐标仍按需生成（既有语义）。
- **修复**：新增 `test/contracts/world_far_read.ts`（16 断言）锁定上述三态 + 锚点移动反证；`docs/minecraft-alignment.md` 增补边界口径。
- **注意**：远处实体/天气读路径会看到 AIR，这是有意的性能取舍，契约即文档。

### 1.6 ext 登记表淘汰上限 → 一次性诊断告警
- **修复**：`src/ext_registry.ts:16-23` 注释明确「硬上限 FIFO 淘汰、被淘汰仍加载格暂不参与对账、消费者忽略 evicted 是既定策略」；`src/ext_registry.ts:42/71-75` 首次淘汰 `console.warn`（带硬上限与被淘汰 key），不改变策略。

---

## 二、P2 画质/架构/容量：全部关闭

### 2.1 LOD/地平线去抖瞬态 → 结构变化立即重建
- **修复**：
  - `src/far_lod.ts:21/54-68` 组加 `urgent`；`markFarDirty` 用 `ckey` 记忆上次 `lodFar`，**首次见到且为远景**或真实翻转时置 urgent；`src/far_lod.ts:281` 入队条件加 `g.urgent` 绕过去抖，构建开始清 urgent。
  - `src/horizon.ts:25/687/706/716` 瓦片加 `urgent`；公开 `markDirtyForChunk/markDirtyForRegion` 置 urgent，内部玩家跨区块 focus 标脏仍走 250ms 去抖。
- **契约**：`test/contracts/lod_urgent.ts` 22 断言（翻转立即重建、新区块首次以 far 进入已建组立即重建、同状态重复标脏仍去抖、horizon 公开/内部两条路径）。
- **保留**：urgent 仍受每帧 `maxN`/3 瓦片 + 7ms 预算约束，多组同时翻转会分摊到数帧（毫秒级），不是硬同帧。

### 2.2 stampBiomeDecor 未实测预算 → 探针实测，结论不优化
- **新增** `tools/gen_cost_probe.mjs`（`npm run probe:gen`）：自然世界 3 区域 × 64 区块，分段计时 `genChunkData / stampWorldgenExt / stampBiomeDecor`，含预热，输出 p50/p95/max。
- **实测**（稳态，ms/区块）：`stampBiomeDecor p50 0.115 / p95 0.243 / max 0.964`（双种子 p95 0.410），占 ext 总耗时 26–37%，**远低于 1ms**；`stampWorldgenExt` 整体 p95 1.29–1.41ms。
- **决策**：不做 4×4/8×8 粗格群系缓存——`overworldBiomeAt` 是 fbm 平滑噪声 + 阈值切分，粗格跨阈值会改变树/花/红沙输出，破坏 parity；且触发条件不成立。探针只加计时钩子（`src/extworldgen.ts:700/784`），**生成输出零改动**。

### 2.3 重复实现清单 → 16 文件重构 + 零引用导出可复核
- **新增** `src/gui_station.ts:66` `createStationIo()`：统一铁砧/砂轮/锻造台的 givePlayer/dropAtFeet/takeBack/clearSlotToHotbar/putSelected/slotClick（9 格惰性 getter，避免 inventory↔creative 循环依赖 TDZ）。
- **新增** `src/gui_draw.ts:34` `drawItemStack()`：四处 48×48 物品堆绘制逐像素同原实现（chest 的独立 count 元素变体保留）。
- **新增** `src/stack_ops.ts:88` `takeOneOf()`：合成台/切石机共用扣料。
- **结果**：anvil −47 行、grindstone −47、smithing −34、crafting −26、stonecutter −8；`poweredByComparator/repeaterLockedBy` 确认为真重复但语义等价，保留双导出（别名会丢文档注释），已在报告中记录。
- **零引用导出**：新增 `tools/unused_exports.mjs`（`npm run audit:exports`）与 `docs/dead-exports.md`：4140 导出 / 167 文件 → used 3361 / 仅契约·工具 406 / 动态钩子 10 / 仅自用 355 / 真死 8。原「95 个」因旧扫描口径未留档无法复现，已在新报告中写明差异；真死 8 项列在报告第二节，本轮不删（公开面收敛另立一轮）。

### 2.4 ravager 未进统一生成表 → 袭击入口接总量门
- **修复**：`src/raid.ts:95-120` 每波先算 `room = NATURAL_MOB_CAP - mobs.length`：
  - `room <= 0` → 不推进 wave、不进入 `fighting`，停在 `between` 重试（避免空波被 `alive===0` 判胜）；
  - `room > 0` → 只生成可容纳数量（截断 composition 尾部），逐只递减。
- **取舍**：袭击是事件驱动通道，但仍受统一实体总量上限约束；容量不足时该波截短而非卡死，已在注释记录。

---

## 三、内容边界：本轮落地 9 项

| 边界 | 落地内容 | 证据 |
|---|---|---|
| 蜜脾自然获取 | 蜜 level 5 蜂巢用剪刀 → 3 蜜脾 + 蜜位归 0 + 剪刀 −1 耐久；未满提示不耗耐久 | `src/interaction.ts:2030`；`test/contracts/honey_compost.ts` |
| 堆肥桶漏斗自动化 | 上方满 7 层 → 漏斗抽 1 骨粉并清零；朝向下可堆肥物按官方概率消耗 1 件推进一层；满层/不可堆肥拒收 | `src/hopper.ts:111/134/191`；`honey_compost` 18 断言 |
| 下界要塞 /locate | `/locate fortress` + Tab 补全 + 世界普查第 52 类；自然/奇观世界返回 null，下界放行（NETHER 会话强制 FANTASY，已特判） | `src/worldgen.ts:1409`、`src/commands.ts:538/559`、`src/wonder_r37_survey.ts:64` |
| 鹦鹉停肩 | 驯服鹦鹉右键停肩/离肩，右肩优先、两肩满拒绝；位置跟随肩点、跳过 AI/物理；玩家受伤/潜行跳跃/死亡离肩 | `src/entities.ts:1278`、`src/interaction.ts:1741`；`r80_mobs` +5 断言 |
| 曲奇致死 | 喂曲奇给鹦鹉 → health=0 + 绿色粒子 + 音效 + 正常掉落；非鹦鹉无效 | `src/entities.ts:1291`、`src/interaction.ts:1733` |
| 豹猫避苦力怕 | 苦力怕 6 格内有猫/豹猫 → 复用 flee 通道逃离并复位引信；豹猫自身避玩家不变 | `src/entities.ts:1426/2158` |
| 盾牌 node 契约 | 爆炸全额格挡/不刷新无敌帧/耐久 −ceil(n)/<3 不磨盾/0.25s 起手/摔落·溺水·饥饿不挡/盾碎清槽/斧禁盾门控 | `test/contracts/r79_quick_wins.ts:456`（97→117 checks） |
| 脚手架 | 顶面单向碰撞（下方/侧面可穿过）；无支撑（下方非实心/脚手架且四邻无脚手架）→ 移除+掉落；0.5s 拍、±8 格、512 格/拍预算 | `src/scaffold_rules.ts:43/116`、`src/player.ts:125`、`src/main.ts:356`；`test/contracts/scaffolding.ts` 39 断言 |
| 合成器 3×3 UI | 空手右键打开 9 格面板；左键放/取整堆、右键取 1；关闭保留内容；红石合成时界面跟随刷新；既有手持快投保留 | `src/crafter_ui.ts:209`、`index.html:354`、`wave14_copper_automation` Bundle F |

**本轮确认「此前已修、无需重复」**：蛋糕半格碰撞（`EXT_TOP_HEIGHTS` 已含 CAKE_BLOCK_BASE…）、海带 1.6s（`EAT_SECONDS=1.6`）、马铠近战减伤（`damageAfterHorseArmor`）、悬挂式告示牌铁链配方、潮涌/铜灯桶化注销、ext 镜像增量、干草块面序。

---

## 四、工程/流程遗留：全部关闭

1. **verify:full**：本轮实跑 **PASS 109 项 / 176.8s**（wasm+auto 与 js+worker 双渲染冒烟、远景结构、奇观、11 视点、触屏全绿）。首次运行曾在「注册表总图」阶段卡住 1h+；定位为 1700+ 图标拼 960×20000 画布经 CDP 回传 base64 在集显无头 Chrome 上挂起。已改为**默认不生成总图**，仅在 `node test/render_audit.mjs --sheets` 时生成；图标覆盖率断言仍在 `details` 段逐项执行（1704 图标），未削弱。
2. **test:all**：本轮实跑 **TEST:ALL PASS**（84 契约逐进程 + autotest 104 用例）。
3. **并发 verify / 临时文件**：两个 `npm run verify` / 两个 `verify:quick` 并行实跑均 PASS。临时 bundle 按 pid 落 `node_modules/.tmp-contracts.<pid>`；`tools/worldgen_wasm_parity_test.mjs` 的 bundle 也从 `tools/` 迁到 `node_modules/.tmp`（Windows 上删除刚 import 的 .mjs 偶发 EPERM，并发 verify 曾在 tools/ 留下 7 个残件），parity/tsbuildinfo/bundle 缓存均原子替换。`verify:full` 的浏览器审计仍用固定调试端口，**两个 full 并行不在支持范围**（已写入 `tools/README.md`）。
4. **注释过期**：`src/mob_save.ts:118` 已改 17/20（15 列 + color + name / 15 列 + 拴绳桩 3 + color + name）。
5. **文档**：`tools/README.md` 已补 `gen_cost_probe` / `unused_exports`、契约清单/并发说明，并修正乱码；`docs/architecture.md`、`README.md`、`docs/minecraft-alignment.md` 计数同步（84 契约 / 103 项 / 109 full / 52 普查）。
6. **测试瘦身**：未追 1/5 物理下限。新增 5 个契约后 `verify` 仍 26.6s（基线 27.7s），`test:contracts` 18.7s；进一步压缩需删断言或减覆盖，不做。
7. **merge:save**：仍未执行——它会写入个人存档备份（IndexedDB `mc-saves`），属于需要用户在场确认的手工操作，**有意不纳入自动门禁**。

---

## 五、仍需新系统/新资产的扩展项（不是回归，不再作为缺陷）

以下条目在 `docs/minecraft-alignment.md` 有逐项边界记录，本轮**不做假实现**：

1. **自然生成扩展**：蘑菇岛/菌丝体、灰化土/砂土斑块、橡木/白桦/丛林/深色橡木树、巨型菌、滴水石锥自然洞穴。需要群系/树生成通道扩展，且会改变 `genChunkData` 输出 → 必须同步 `WORLDGEN_VERSION`、parity 基线与缓存命名空间，属于独立世界生成轮次。
2. **光照语义**：紫水晶芽簇真实 BFS 点光、灵魂火把真实 BFS 点光、冰霜行者真霜冰。前两者是 `Chunk.ext` 旁表件，不参与 wasm 光照 BFS；要做需给内核增加旁表光源通道（ABI 变更），不是在 JS 侧加表能解决。
3. **羊驼储物 UI**：强度→格数已算（`chestSlots`），但移动实体容器 UI + 存档 schema 扩展（每只羊驼的物品栏与稳定身份）未接；需要独立 UI/存档轮次。
4. **试炼波次与宝库钥匙动画**：试炼密室结构与宝库战利品已在（`trialChamberVaultAt`），但波次刷怪与钥匙开锁动画需要新的试炼刷怪笼/宝库状态机。
5. **刷怪笼第 7 型（凋灵骷髅）**：`KERNEL_ID_COUNT=2048` 已满，需扩内核 ID 位宽或复用通道，属 ABI 级变更。
6. **刻意简化（by design）**：巨型菌固定 5×5 冠、玄武岩柱固定 3–8 高（确定性口径）；木墙无配方（官方无木墙，且会与木门/活板门配方同输入歧义）；脚手架掉落用「移除+掉落物」近似（无 falling-block 实体）；合成器无输出预览格（官方一致）。

---

## 六、本轮新增/变更契约（84 总）

| 契约 | 断言 | 守护 |
|---|---:|---|
| `wire_wasm`（新） | 472 | 红石线 5 档 × 16 掩码 × 真实 wasm UV/tile |
| `world_far_read`（新） | 16 | getBlock 远距 AIR / 近距重建 / 未生成按需 |
| `lod_urgent`（新） | 22 | far/horizon 结构变化立即重建、重复标脏去抖 |
| `honey_compost`（新） | 18 | 蜜脾剪取结构守卫 + 堆肥桶漏斗行为 |
| `scaffolding`（新） | 39 | 支撑/落点纯函数 + 0.5s 扫描掉落 |
| `r79_quick_wins`（扩） | 97→117 | 盾牌爆炸格挡/斧禁盾 node 侧 |
| `r80_mobs`（扩） | 100→105 | 鹦鹉停肩/曲奇致死 |
| `wave14_copper_automation`（扩） | 432 | 合成器 3×3 UI 数据层 + DOM 结构 |
| `w7_agri` / `wave15_interactive_growth`（桩同步） | 133 / 490 | `stack_ops.takeOneOf` 桩 |

---

## 七、复验命令

```bash
npm run typecheck            # 主 tsc（五路已合一）
npm run test:contracts       # 84 契约 / 5 组 / 89 项（18.7s）
npm run verify               # 收官门 103 项（26.6s；可并行跑两个）
npm run verify:full          # 深档 109 项（176.8s；双渲染/远景/奇观/视点/触屏）
npm run test:all             # 兼容入口（84 契约逐进程 + autotest 104）
npm run probe:gen            # 世界生成单区块 p50/p95/max（含 stampBiomeDecor）
npm run audit:exports        # 零引用导出 → docs/dead-exports.md
node tools/table_drift_check.mjs      # 内核表一致性
node tools/delta_test.mjs             # JS↔WASM 光照差分（1000 步；--full 3000）
node tools/save_roundtrip_test.mjs    # 存档编解码
node test/render_audit.mjs --sheets   # 需要注册表总图时显式加 --sheets
```

---

## 提交

- 上一检查点：`2d78aa5`（剩余问题总清单初版）
- 本轮收口提交：见 `git log -1`（提交信息含 P1/P2/内容/工程四类关闭项与 84 契约/103 项基线）。
