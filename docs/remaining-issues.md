# 剩余问题总清单（2026-11-22 收官后）

> 本文档汇总本会话全部工作流执行后的所有遗留问题：两轮 wiki 全量对齐（18 波 + 架构重构）、性能与清洗收官轮（清理/结构违规修复/遗留补齐/测试瘦身/性能画质），以及四条独立复核 lane 的未消化发现。
> 文中所有「证据」均为当前代码的真实文件:行或实测命令输出（2026-11-22 验证）。
>
> **当前基线**：`npm run verify` → VERIFY PASS，98 项，27.7–34.6s（本机 i7-11370H）；`test:contracts` → 84 项 PASS 13.1s；浏览器 autotest 104 用例 2 分片；typecheck 五路合一；配方 488；契约 79；图集 8×88=704 槽；WORLDGEN_VERSION 38。
> **提交**：`1d6b633`（wiki 对齐检查点）、`e7d0e55`（性能与清洗收官最终提交）。

---

## 一、P1：真实性能/稳定性风险（未修，按优先级排序）

### 1.1 updateChunks 帧预算残余（预存在）
- **证据**：`src/mesher.ts:815-838`、`src/main.ts:263`
- **问题**：
  a) 每 8 帧的释放循环遍历整个 queue，对数据已释放区块同步执行 `encodeFarColumns + cachePut→encodeChunk`，不检查预算（maxY 只省一次 512×256 扫描，RLE/调色板仍 O(体积)），批量释放可单帧数 ms。
  b) `farBudget`/`horizonBudget` 用 `budgetMs - (performance.now() - _t)` 且 `_t` 紧邻取样（mesher.ts:837-838），实际各只拿到 ~3ms×0.22≈0.66ms，与 3ms 主预算叠加最坏 ~4.3ms，仍越 4ms 红线。
  c) `buildFarGroup`/`buildHorizonTile`/`buildChunkMesh` 不可抢占；`flushDirtyMeshes` 只在两次 build 之间查预算（world.ts:318-329），单次构建可数 ms，2ms 非硬保证。
- **建议**：释放编码移入拆帧队列（overBudget 模式，与 pumpGenDone 同型）；far/horizon 预算改为「主预算消耗后剩余时间×比例」而非重新取样；对单次 build 设时长上限并允许跨帧续建。

### 1.2 containerComparators 轮询对未加载区块 getBlock（预存在）
- **证据**：`src/redstone.ts:473-482`（每 0.25s 对每个键直接 `getBlock`）；`src/world.ts` getBlock 对 data=null 区块走同步 `genChunkData`
- **问题**：玩家远离后，背面读容器的比较器仍留在集合里，每 0.25s 触发一次同步区块重建（重算 tops/作物登记），可重复击穿 4ms。
- **建议**：轮询前加 loaded 判定（`chunks.get(ckey)?.data !== null`），未加载则跳过并保留条目；或按区块桶注销、加载时由区块重建补登记（参照本轮 bulb/rod 的桶化模式）。

### 1.3 beaconBuffAt 每秒全扫 + 未加载区块同步生成（预存在，残桩已缓解）
- **证据**：`src/main.ts:290-292` 每 1s 调用；`src/wonder_r35_beacon.ts:104-106` 每个登记先 `scan`(=getBlock) 再判距离
- **问题**：远处/已拆信标会每秒触发同步区块生成；登记表无 loaded 过滤。
- **本轮已修**：普通破坏路径现在会注销登记（interaction.ts breakBlock）。
- **剩余**：`beaconBuffAt` 调用前加距离/loaded 门控（或按区块桶注销 + 重载补登记）。

### 1.4 红石线形状 JS/Rust 双实现残余（漂移风险）
- **证据**：`rust/mcvoxel/src/mesher.rs:810-824`（硬编码基址 609、亮度档 688、UVT face1 范围反判）；`src/blocktables.ts:1500-1505`（JS 侧已统一 `wireShapeBaseTile`）
- **问题**：JS 基址/段宽变更时 Rust 静默退化为 uv_rect；仓库无 wire 的 wasm 契约（wave14 只测 JS，water_chest 不覆盖 wire）。临时脚本实测 tile_uv(674/675) PASS，但无守护。
- **建议**：段边界经 UVT/参数传入 wasm，或补一条 wire wasm 契约（真实 wasm 网格化 16 形 × 5 档对拍）。

### 1.5 getBlock 远距读语义变更（性能轮引入，需确认口径）
- **证据**：`src/world.ts:161-169`（距玩家 >8 区块且数据已释放的区块，`getBlock` 直接返回 AIR、跳过 ext）
- **影响**：远处实体/天气/红石读路径会看到空气。这是有意的性能取舍，但目前只有复核记录、没有正式边界文档与契约锁定。
- **建议**：写入 `docs/minecraft-alignment.md` 边界段；补契约断言（远距 getBlock 必须返回 AIR 且不得触发 genChunkData）。

### 1.6 ext 登记表淘汰上限的极端可见性
- **证据**：`src/ext_registry.ts:58-65`（硬上限 131072 后淘汰最旧）；`src/world.ts:173` 忽略返回的 `evicted`
- **影响**：极端世界（>131072 条 ext 登记）中被淘汰的仍加载格不可见，直到重载/换块编辑。触发概率极低。
- **建议**：接受该策略则补诊断告警（eviction 计数已入 `extRegistryStats`），或在淘汰时强制重登记同区块优先级。

---

## 二、P2：画质/架构/容量

### 2.1 LOD/地平线去抖瞬态（画质权衡）
- **证据**：`src/far_lod.ts:51-57,259-264`、`src/horizon.ts:669-685,714-723`
- **问题**：300/250ms 去抖对已建组延迟重建——新增远成员最坏等 300ms+构建时间才入远网格；成员转近后旧远网格最多再保留 300ms，瞬态近/远双绘。`far_structure_audit` 只断言稳态（收敛后 600ms），不覆盖瞬态。
- **建议**：若「代理不入侵交互范围」是硬不变量，改为成员/覆盖变化立即重建、仅对重复标脏去抖。

### 2.2 stampBiomeDecor 未实测预算风险
- **证据**：`src/extworldgen.ts:698` 附近（每区块 22×22=484 列，每列 `overworldBiomeAt` 内部再调 biomeAt）
- **问题**：`stampWorldgenExt` 在 chunk 创建路径同步执行，updateChunks 只在条目间查 4ms 预算，pass 内部未拆帧。未实测是否超限。
- **建议**：加微基准（单区块耗时 p95）或 pass 内部按列分批。

### 2.3 重复实现清单（重构专项，非死代码）
| 重复内容 | 位置 |
|---|---|
| givePlayer/dropAtFeet/takeBack/clearSlotToHotbar/putSelected/slotClick ×6 | src/anvil.ts、src/grindstone.ts |
| takeOneFromHotbar / takeMaterial | src/crafting.ts、src/stonecutter.ts |
| drawStack | src/grindstone.ts、src/smithing.ts |
| poweredByComparator / repeaterLockedBy | src/redstone_rules.ts |
| hexRgb ×3 | src/wonder_r39_fam_glass_carpet.ts / wonder_r39_fam_stone.ts / wonder_r39_fam_world.ts（族模块「零依赖纯数据」是刻意约束，抽取前先确认保留） |
| 零引用导出 95 个（扫描总览只给数量，未逐项列出） | 全 src |

### 2.4 ravager 未进统一生成表
- **证据**：`src/entities.ts:254,324,773` 有数据/HP；唯一生成点是 `src/raid.ts:93-97` 消费 `mobrules.raidWaveComposition`（mobrules.ts:1129）袭击波次表
- **问题**：统一生成表（NATURAL_MOB_CAP + per-type 上限）未覆盖袭击渠道，袭击 composition 的 ravager 无全局上限检查。
- **建议**：在 raid 生成入口接统一的 entity 总量门，或在 mobrules 表行加 cap 字段并消费。

---

## 三、内容边界（不阻塞，需新系统/群系/资产；均在 docs/minecraft-alignment.md 有记录）

1. **自然生成接入**：灰化土/菌丝体/砂土/红沙（无针叶林/蘑菇岛/恶地群系）；六木材族树叶/树苗/树生成（需群系树更新通道）；菌类方块与绯红/诡异菌自然来源；滴水石锥自然生成（繁茂洞穴）。
2. **光照/渲染语义**：紫水晶芽簇真实发光（ext 旁表件不参与 wasm BFS）；灵魂火把真实 BFS 点光（EMISSION 仅兜底）；冰霜行者真霜冰（现复用 ICE 近似，零新方块）。
3. **UI/交互**：羊驼储物 UI（强度→格数已算，容器 UI 未接移动实体）；合成器无 3×3 排布 UI；鹦鹉停肩/曲奇致死、豹猫避苦力怕；马铠非玩家近战减伤。
4. **进度/结构细节**：试炼波次与宝库钥匙动画（结构/附魔已实现，刷怪笼复用普通 SPAWNER 通道）；下界要塞 /locate 与世界普查注册；刷怪笼第 7 型（凋灵骷髅，KERNEL_ID_COUNT=2048 已满）。
5. **配方/获取**：蜜脾自然获取（蜂巢剪取）未接线——蜜脾物品/蜡烛链已完成但仅创造库；木墙生存配方（官方无木墙，无标签匹配器会与木门/活板门配方同输入歧义，刻意不做）；悬挂式告示牌已补铁链配方（本轮完成）。
6. **形状/数值简化**：巨型菌固定 5×5 冠、玄武岩柱固定 3-8 高（项目确定性口径）；蛋糕半格碰撞；脚手架无顶面站立与无支撑掉落；堆肥桶无漏斗自动化；海带食用 1.6s 等——见 alignment 各波边界行。
7. **契约锁定缺口**：盾牌爆炸格挡/斧禁盾仅浏览器 autotest 覆盖（survival/entities 为浏览器模块，node 侧需 r79 式桩 bundle）。

---

## 四、工程/流程遗留

1. **未重跑的审计**：`verify:full`（3000 步 delta 深档 + 双渲染/远景/奇观/视点/触屏）本轮未执行；`test:all` 兼容入口未重跑；`npm run merge:save` 未执行（会写个人存档备份）。
2. **并发 verify**：临时 bundle 已唯一化并迁移到 `node_modules/.tmp`（Windows EPERM 不再泄漏进仓库），但「同时跑两个 verify」仍不是受支持场景（契约内部还有固定临时名）。
3. **注释过期**：`src/mob_save.ts:118` 注释写长度 16/19，实际 serializeMobs/savedata.ts:431/types.ts 均为 17/20。
4. **文档**：`tools/README.md` 旧编排描述需人工核对（本次未匹配到旧文案，但未逐段验证）。
5. **测试瘦身目标**：1/5 未达（物理下限 15.2s，交付 27.7s）。若要接近下限：把重复 fixture 去重、浏览器分片进一步并行——需在断言零删减前提下再做一轮，预期收益有限。

---

## 五、本轮已修复（供追溯，勿重复劳动）

- 铜灯/钟卸载全表扫描 → 按区块桶注销（redstone.ts）
- 信标破坏不注销 → 移出床分支，任何破坏路径注销（interaction.ts）
- 潮涌核心 data-release 过度注销 → 保留条目，loaded 过滤（interaction.ts）
- ext 登记镜像 31.5ms 全量重建 → 增量 mirror O(1)（ext_registry.ts）
- litGeo 顶点数变化泄漏 → 按顶点数池化复用（redstone_ext.ts）
- cubeGeo/geoForAnim 面序错位（干草块上下互换）→ tilesBoxOrder（redstone_ext.ts）
- decoBatchSet 无条件置脏 → prev.t/light 比较后才置脏（redstone_ext.ts:1165-1173）
- syncSweep 滚动驱逐 → seen 窗口清理 + 登记缺失即摘（redstone_ext.ts:1845-1910）
- updateSensors 全表扫描 → sensorCells 专用集合 + 预算轮转（redstone_ext.ts:1539+）
- 并发 verify 假失败 + 临时文件泄漏 → 唯一化 + 落 node_modules/.tmp（test/verify.mjs、tools/structure_parity_check.mjs）
- ux/prod 探针审计目录自建（test/ux_walkthrough.mjs、tools/prod_memory_bundle.mjs）
- 干草块/陷阱箱/测重板面序、珊瑚单路径、图集新槽账本、PLANT_SET、生成表统一、fire/campfire/rod/conduit 注销、命名牌持久化、铁链/蜜脾/木板三形、以物易物 19 项等（见 docs/minecraft-alignment.md R90 行与提交 e7d0e55）

---

## 六、复验方式

```bash
npm run typecheck          # 增量主 tsc（~3s 热态）
npm run test:contracts     # 84 项 / ~13s
npm run verify:quick       # 日常门（14 项 / ~5s）
npm run verify             # 收官门（98 项 / 27.7–34.6s）
node tools/table_drift_check.mjs        # 内核表一致性
node tools/delta_test.mjs               # JS↔WASM 光照差分（1000 步）
node tools/save_roundtrip_test.mjs      # 存档编解码
npm run test:perf          # fantasy 三视点性能审计（vsync 90Hz 钳制）
npm run test:long          # 长时探索审计
```