# F 域盘点账本：文件归属、规模与未认领清单

- 轮次：`round-2026-12-05`；盘点命令：`node tools/review_ledger.mjs --init`（写入 `docs/round-2026-12-05/ledger/targets.json`）
- 扫描口径：`targets.json` 为权威总数；分域表是 F 按 `docs/round-2026-12-05/00-plan.md` 归属表做的辅助归类，两套口径不可混用。

## 1. 总量（targets.json 权威口径）

| 指标 | 数值 |
| --- | --- |
| 提交基线 | `8bbe8e4`（扫描时工作区在途改动另计） |
| 总文件 | 436 |
| 文本文件 | 427 |
| 文本行数 | 130100 |
| 源码文件（`src/`） | 378 |
| 源码行数 | 115876 |
| 二进制文件 | 9 |
| Git 跟踪 / 未跟踪 | 430 / 8（`git ls-files` 与 `git ls-files --others --exclude-standard`） |

> 注：分域辅助归类在工作区实际文件集上跑，样本总数 438（含尚未被 ledger 扫描的新增 untracked），与上表 436 有 2 文件差，属扫描时点差，不影响分域比例判断。

## 2. 分域归属（辅助归类）

归属表来源：`00-plan.md` 第 1 节。

| 域 | 文件数 | 行数 | 归属范围（计划口径） |
| --- | --- | --- | --- |
| F | 189 | 43024 | `test/`、`tools/`、`public/sw.js`、CI（`.github/`）、锁文件、启动器 `.bat` |
| 文档 | 37 | 12057 | `docs/` |
| 工程元数据 | 12 | 1035 | `package.json`、`vite.config.ts`、`tsconfig*.json`、`.gitignore`、`.mailmap`、`.openai`、`LICENSE`、`README.md`、`index.html` |
| B | 21 | 6398 | `stream/world/mesher/chunk_group/mesh_pool/far_columns/far_lod/horizon/lighting.ts`、`wasm/`、`rust/` |
| C | 11 | 4676 | `render/renderer_boot/async_recovery/drs/mesher_materials/atlas/tileuv/lighting_quality/weather.ts`、`tsl/` |
| D | 28 | 10963 | `worldgen*/wonder*/extworldgen`、结构探针 |
| E | 15 | 13411 | `entities*/mob*/steve/player/interaction/fx/input/touch*/map/menus.ts` |
| 主控 | 5 | 6388 | `main/config/blocks/blocktables/types.ts` + 共享清单 |
| A | 8 | 2702 | `save*/savedata.ts/cache.ts/chunkcodec.ts` + 测试 |
| 未认领 | 110 | 29446 | 见第 4 节 |

## 3. 测试用例并集（实测清单）

| 集合 | 数量 | 来源 |
| --- | --- | --- |
| Node 契约（`ALL_CONTRACTS`） | 91 | `test/contracts_manifest.mjs` |
| 浏览器用例（`ALL_TESTS`） | 104 | `test/autotest_manifest.mjs` |
| 浏览器分片数（`AUTOTEST_SHARDS`） | 4 | `test/autotest_manifest.mjs` |

verify 工具用例分段（`test/verify.mjs`）：Node 池与浏览器池双池隔离；浏览器后端标签集合 `BROWSER_BACKED_LABELS = {'存档兼容'}`。本轮新登记 Node 用例 3 项：SW 策略、UX 地图扫点审计、UX 生命周期静态核查（均独立直跑 exit 0）。

## 4. 未认领清单（110 项）

严格按计划归属表匹配后，未被任何域认领的文件：109 个 `src/*.ts`（含 `src/ui/panels.ts`）+ `.openai/hosting.json`。

### 4.1 建议主控再分派的 provisional 判断

> 以下是 F 域按文件名与职责给出的**建议归属**，不是最终裁定；玩法规则集应随其主体系统归属。

**倾向 E 域（玩法 / 交互 / 实体状态 / 物品机制）**

- 装备与耐久：`armor.ts`、`armor_dye.ts`、`mace_rules.ts`、`experience.ts`
- 合成与加工：`crafting.ts`、`anvil.ts`、`grindstone.ts`、`smithing.ts`、`stonecutter.ts`、`furnace.ts`、`campfire.ts`、`campfire_rules.ts`、`brew.ts`、`brew_rules.ts`、`agri_rules.ts`、`crops.ts`、`dripleaf.ts`、`fishing.ts`
- 容器与物流：`chest.ts`、`chest_lid.ts`、`hopper.ts`、`dispenser.ts`、`lectern.ts`、`llama_inventory.ts`、`inventory.ts`
- 战斗与风险：`effects.ts`、`effect_rules.ts`、`exhaustion_rules.ts`、`explosion.ts`、`tnt.ts`、`targeting.ts`、`observer.ts`、`spawner.ts`、`spawner_registry.ts`、`raid.ts`、`pathfind.ts`、`orbs.ts`
- 生存与统计：`survival.ts`、`stats.ts`、`mining.ts`、`creative.ts`、`creative_icon_data.ts`、`trading.ts`、`trading_rules.ts`
- 红石 / 机械：`redstone.ts`、`redstone_ext.ts`、`redstone_rules.ts`、`redstone_ext_rules.ts`、`rails.ts`、`rail_rules.ts`、`comparator_readings.ts`、`sticky_rules.ts`、`tripwire.ts`、`tripwire_rules.ts`、`piston_anim.ts`
- 地形交互与采集：`geology_growth.ts`、`geology_registry.ts`、`archaeology.ts`、`bubble_rules.ts`、`conduit_rules.ts`、`hazard_rules.ts`、`end_rules.ts`、`portal_rules.ts`、`frosted_ice.ts`、`chorus.ts`、`scaffold_rules.ts`、`dripleaf.ts`
- 世界规则与结构：`village_rules.ts`、`trial_chamber.ts`、`trial_site.ts`、`wave19_ecology.ts`、`wave19_light.ts`、`notes.ts`、`note_instruments.ts`、`gossip.ts`

**E / C 交界（界面外壳与可视化，需主控裁定）**

`gui_draw.ts`、`gui_station.ts`、`beacon_ui.ts`、`crafter_ui.ts`、`mode_button.ts`、`survival_hud.ts`、`ui/panels.ts`、`painting.ts`、`painting_rules.ts`、`frames.ts`

**主控 / B / C 交界（注册、常量、类型、基础结构）**

`chunktypes.ts`、`ext_registry.ts`、`fire_registry.ts`、`globals.d.ts`、`noise.ts`、`nav_math.ts`、`fluid.ts`、`device.ts`

**测试链与调试工具（在 `src/` 内，归属需明确）**

`autotest.ts`（测试页装配，与 F 域测试链直接相关）、`bench.ts`、`debug_boot.ts`、`debug_surface.ts`、`demo.ts`

**配置/服务遗留**

`.openai/hosting.json`（部署元数据，建议主控或发布负责人认领）

### 4.2 完整未认领 `src/` 清单

```
src/achievements.ts          src/advancements.ts         src/agri_rules.ts
src/anvil.ts                 src/archaeology.ts          src/armor.ts
src/armor_dye.ts             src/audio.ts                src/autotest.ts
src/beacon_ui.ts             src/bench.ts                src/brew.ts
src/brew_rules.ts            src/bubble_rules.ts         src/campfire.ts
src/campfire_rules.ts        src/chest.ts                src/chest_lid.ts
src/chorus.ts                src/chunktypes.ts           src/commands.ts
src/comparator_readings.ts   src/conduit_rules.ts        src/crafter.ts
src/crafter_ui.ts            src/crafting.ts             src/creative.ts
src/creative_icon_data.ts    src/crops.ts                src/debug_boot.ts
src/debug_surface.ts         src/demo.ts                 src/device.ts
src/dispenser.ts             src/dripleaf.ts             src/effect_rules.ts
src/effects.ts               src/enchanting.ts           src/enchants.ts
src/end_rules.ts             src/exhaustion_rules.ts     src/experience.ts
src/explosion.ts             src/ext_registry.ts         src/fire_registry.ts
src/fishing.ts               src/fluid.ts                src/frames.ts
src/frosted_ice.ts           src/furnace.ts              src/geology_growth.ts
src/geology_registry.ts      src/globals.d.ts            src/gossip.ts
src/grindstone.ts            src/gui_draw.ts             src/gui_station.ts
src/hazard_rules.ts          src/hopper.ts               src/inventory.ts
src/lectern.ts               src/lightning.ts            src/lightning_rod.ts
src/llama_inventory.ts       src/mace_rules.ts           src/mining.ts
src/mode_button.ts           src/nav_math.ts             src/noise.ts
src/note_instruments.ts      src/notes.ts                src/observer.ts
src/orbs.ts                  src/painting.ts             src/painting_rules.ts
src/pathfind.ts              src/piston_anim.ts          src/portal_rules.ts
src/raid.ts                  src/rail_rules.ts           src/rails.ts
src/redstone.ts              src/redstone_ext.ts         src/redstone_ext_rules.ts
src/redstone_rules.ts        src/scaffold_rules.ts       src/sign_facing.ts
src/signs.ts                 src/smithing.ts             src/spawner.ts
src/spawner_registry.ts      src/stack_ops.ts            src/stats.ts
src/sticky_rules.ts          src/stonecutter.ts          src/survival.ts
src/survival_hud.ts          src/targeting.ts            src/tnt.ts
src/trading.ts               src/trading_rules.ts        src/trial_chamber.ts
src/trial_site.ts            src/tripwire.ts             src/tripwire_rules.ts
src/ui/panels.ts             src/village_rules.ts        src/wave19_ecology.ts
src/wave19_light.ts
```

## 5. 本轮 F 域改动文件清单（供提交分组）

- 修改：`test/browser_path.mjs`、`test/run_autotest.mjs`、`test/verify.mjs`、`tools/perf_matrix_run.mjs`、`public/sw.js`
- 新建：`tools/browser_capability_probe.mjs`、`test/sw_policy_test.mjs`
- 证据产物（不入源码提交口径）：`test/artifacts/round-2026-12-05/F/`
