# A 域发现清单（存档 / 事务 / 备份 / 缓存 / 编解码）

- 域：A（src/save*.ts、src/savedata.ts、src/cache.ts、src/chunkcodec.ts 及 tools 测试）
- 起点 commit：`9235144`；本轮改动分域提交，哈希见交付回复
- 证据口径：`source: this-round` 为本轮新测；历史结论未复用。所有浏览器探针使用隔离临时 profile，未触碰用户真实存档与 1337 种子存档。

---

## FND-A-001
- 位置: src/save.ts `planSegments`（旧 461-483）、`rotateBackups`（旧 631-649）
- 条件: 第二次保存时某编辑分片整体消失（该片所有区块编辑都没了，或新档无编辑）。
- 影响: 旧 `:ec:` 区块记录未被删除，成为孤儿；下次读档按清单指纹比对时孤儿记录触发整档判损坏，分段读档返回空，回退旧版单条记录（迁移时已删）→ 玩家进度读不出。
- 复现: 静态可核实；旧逻辑仅对仍存在的分片清理旧映射键，整片消失分片只删 `:em:` 清单、不删 `:ec:`。节点侧回归 `node tools/save_segment_test.mjs`；真实 IDB 回归 `node tools/save_idb_probe.mjs`。
- 最小修复: 分片消失时，连同该片旧映射里的全部区块记录键一并 push 进 deletes，与清单删除放在同一写事务。
- 回归: tools/save_segment_test.mjs（12/12 项通过）；tools/save_compat_test.mjs 自然/奇观双趟全绿。
- 分类: 静态可核实
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\A\regression-save-segment.log`、`...\regression-save-compat.log`

## FND-A-002
- 位置: src/save.ts `writeFullSegmented`（旧 492-523，导入覆盖 / 备份恢复共用）
- 条件: 用一份编辑更少的存档覆盖既有分段存档（导入、恢复写回）。
- 影响: 新计划不含的旧段 / 分片清单 / 区块记录残留为孤儿；旧记录指纹与新清单不符，整档读失败。旧实现只 puts、不做差集删除。
- 复现: 静态可核实；覆盖写路径无任何 pre-existing 记录清理。
- 最小修复: 写事务前只读枚举当前前缀下 `:seg:`/`:em:`/`:ec:` 全部键，差集（新计划不含者）与本次 puts 放进同一 `writeIndexedBatch` 事务删除。
- 回归: tools/save_compat_test.mjs（备份恢复写回主槽后再读档一致）；tools/save_idb_probe.mjs S3 段。
- 分类: 静态可核实
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\A\regression-save-compat.log`、`...\idb-probe-result.json`

## FND-A-003
- 位置: src/save.ts `readSegmented`（旧 384-419）
- 条件: 库内存在清单未引用的孤儿记录（上次覆盖 / 异常中断残留）。
- 影响: 旧实现对任何指纹不符记录直接 `return null`，无法区分「被引用记录损坏」与「多余孤儿记录」；有效存档被孤儿遮蔽读不出。
- 复现: 静态可核实。
- 最小修复: 容错读档——清单未引用的段 / 分片 / 区块记录跳过并收集进 `orphans`；被引用记录指纹不符或缺失仍判损坏返回 null。读档成功后在独立事务清理孤儿（`cleanupOrphans`），失败不影响已读出的存档。
- 回归: tools/save_segment_test.mjs；tools/save_compat_test.mjs 清档后 0 残留。
- 分类: 静态可核实
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\A\regression-save-segment.log`

## FND-A-004
- 位置: src/save.ts `clearSave`（旧 758-767）
- 条件: 清单损坏 / 缺失时清档。
- 影响: 旧实现依赖 `readSegmented` 成功才枚举删除；读不出来时分段孤儿记录永久残留，下次仍干扰读档。
- 复现: 静态可核实。
- 最小修复: 清档不再依赖清单可读：只读枚举前缀下 `:seg:`/`:em:`/`:ec:`/`:manifest` 全部键，连同旧版单条记录在同一事务删除。
- 回归: tools/save_compat_test.mjs「清档后分段记录全部删除 — 0 条残留」双趟通过。
- 分类: 静态可核实
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\A\regression-save-compat.log`

## FND-A-005
- 位置: src/save_transaction.ts `writeIndexedBatch` / `writeIndexedRecord`（旧 90-114）
- 条件: 批量第二条 put 同步抛错（结构化克隆失败 / 无效键 / 配额）。
- 影响: 旧代码 catch 后直接 `finish(false)`，未 abort 事务；已排队的第一条 put 可能随事务后续提交，出现「第二项报错、第一项却落盘」的半提交态，第一项与清单 / 现存数据不统一。
- 复现: 节点桩测试复现（第二项抛错时旧实现不 abort）；真实 IDB 探针见 FND-A-006。
- 最小修复: catch 中先 `tx?.abort()` 再 `finish(false)`，保证已排队前置操作随事务整体回滚；`tx` 句柄在 try 外声明以便异常路径访问。
- 回归: tools/save_transaction_test.mjs（16 项检查，含批量 abort 与首条回滚断言）。
- 分类: 本轮复现
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\A\regression-save-transaction.log`

## FND-A-006
- 位置: src/save.ts `saveGame`（saveInFlight 释放路径）
- 条件: 写事务未决 / 回调异常时 `saveInFlight` 未释放。
- 影响: 旧实现仅在 `then` 回调里置 `saveInFlight = false`；若事务未决或回调抛错，标志永久占用，后续全部保存返回 busy。
- 复现: 静态可核实。
- 最小修复: 抽出 `settle(ok)` 统一释放标志；`putPromise.then(settle, 失败兜底释放并记 failed)`，保证无论成功 / 失败 / 异常都释放。
- 回归: tools/save_transaction_test.mjs；tools/save_idb_probe.mjs S2 段（真实 IDB：function / symbol 触发事务错误后整事务回滚，无首条排队行残留，现存行完整）。
- 分类: 静态可核实
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\A\idb-probe-result.json`

## FND-A-007
- 位置: src/save_backup.ts `parseSaveBackup` / `styleMatchesSlot`（旧 16-44）
- 条件: 封装含下界 / 末地条目，或 worldStyle 与槽位不一致。
- 影响: 旧解析只认 fantasy/natural 两槽；不校验家族与槽位一致性；无法判定家族的条目没有拒绝路径。结合方块 ID 按世界换装（blocks.ts:2460-2475，主控核实），跨家族写回会把下界岩 / 末地石地形静默读成石头并回写污染。
- 复现: tools/save_idb_probe.mjs S3 段：槽位 / 家族不一致拒绝、无法判定家族拒绝（不默认 natural）。
- 最小修复: 新增 `familyOfStyle(style)` 解析四家族，返回 null = 无法判定；`styleMatchesSlot` 校验家族与槽位一致；封装内重复槽位拒绝；单条旧档按目标槽推断家族。
- 回归: tools/save_idb_probe.mjs（mismatch / unknown-family 拒绝通过）。
- 分类: 本轮复现
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\A\idb-probe-result.json`

## FND-A-008
- 位置: src/save.ts `rotateBackups` / `restoreBackup`（旧 587-698、785-813）
- 条件: 四世界各自滚动备份；冷启动恢复轮转指针。
- 影响: 旧 `backupN` 为内存态、跨家族共享；备份前缀 `mc2b:<n>` 不带家族，自然 / 奇观 / 下界 / 末地备份互相覆盖；冷启动指针归零从槽 1 开始。
- 复现: 静态可核实。
- 最小修复: 前缀改为 `mc2b:<family>:<n>`；轮转指针按家族持久化到 localStorage（`mc_backup_n_<family>`）；冷启动扫描三槽清单 savedAt 最晚者恢复指针；恢复时按当前家族取前缀。
- 回归: tools/save_segment_test.mjs 前缀隔离断言；tools/save_compat_test.mjs 备份可读 / 恢复写回通过。
- 分类: 静态可核实
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\A\regression-save-segment.log`、`...\regression-save-compat.log`

## FND-A-009
- 位置: src/save.ts `exportWorldBackup` / `importWorldBackup`（旧 882-933）
- 条件: 四槽导出；跨批次导入写回。
- 影响: 旧导出只读自然 / 奇观两槽；导入不做写回前预校验，任一步失败留下半导入态；无原档快照回滚。
- 复现: 静态可核实；探针覆盖跨家族拒绝后原档不变。
- 最小修复: 导出遍历 `WORLD_SLOTS` 四槽；导入先逐条预校验家族 / 版本兼容性，不通过整批拒绝不落盘；写入前快照被覆盖原档，任一步失败回滚本次已写槽位；种子按槽位分键写回 localStorage。
- 回归: tools/save_idb_probe.mjs S3 段（跨家族导入拒绝、自然档 seed=1337 不变、封装四槽结构）。
- 分类: 静态可核实
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\A\idb-probe-result.json`

## FND-A-010
- 位置: src/save.ts `restoreBackup`（旧 753-777）
- 条件: 从备份槽恢复时备份属于另一世界家族。
- 影响: 旧恢复路径无家族校验，跨家族备份可写回主槽，换装语义被误解后再保存造成不可逆污染。
- 复现: tools/save_idb_probe.mjs：下界风格记录写入 nether 前缀，自然会话 `restoreBackup(1)` 返回 null。
- 最小修复: 恢复前校验清单 worldStyle 家族 === 当前会话家族；旧版完整记录路径同样校验；家族无法判定拒绝。
- 回归: tools/save_idb_probe.mjs「cross-family backup restore rejected」通过。
- 分类: 本轮复现
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\A\idb-probe-result.json`

## FND-A-011
- 位置: src/cache.ts `initCache` / `cacheKey`（旧 162-168、214）；调用点 src/main.ts:579（`initCache(SEED, !FANTASY_WORLD)`）
- 条件: 同种子 1337、坐标 7,9，自然 / 下界 / 末地会话分别启动。
- 影响: 旧键只按布尔 natural/fantasy 二值命名，自然 / 下界 / 末地都压进 `natural-v41:` 命名空间，三世界同坐标缓存互相串档。
- 复现: 节点测试复现旧口径三家族键相同；修复后 tools/cache_codec_test.mjs 断言四家族键互不相同。
- 最小修复: 键构造改为家族 + 生成版本 + 种子：`mc2:<family>-v<WORLDGEN_VERSION>:<seed>:<cx>:<cz>`；`initCache(seed, family?)`，保留布尔 shim（true→natural、false→fantasy）过渡；main.ts 接线见 `docs/round-2026-12-05/A/change-requests.md` CR-01。
- 回归: tools/cache_codec_test.mjs（家族隔离 / 同家族稳定 / 异种子不同 / shim 映射）；tools/save_idb_probe.mjs S4 段。
- 分类: 本轮复现
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\A\regression-cache-codec.log`、`...\idb-probe-result.json`

## FND-A-012
- 位置: src/cache.ts `sweepStale`（initCache 阶段）
- 条件: 升级后首次启动，库内残留旧 shared 命名空间或旧代际记录。
- 影响: 旧 natural-v41 共享前缀记录混有下界 / 末地数据，无法按键分辨归属；不失效会继续被误当本世界生成数据回放。
- 复现: 静态可核实。
- 最小修复: 新增缓存格式代际 `CACHE_FORMAT=2` 进命名空间；init 成功后只读枚举全部键，不属于当前命名空间的旧代 / 混用记录在独立事务清扫，不做原地迁移。
- 回归: tools/cache_codec_test.mjs；tools/save_idb_probe.mjs S4 段（init 后统计暴露、同家族 put/get 往返）。
- 分类: 静态可核实
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\A\regression-cache-codec.log`

## FND-A-013
- 位置: src/mesher.ts:803（释放入缓存）、1001-1015（缓存命中回放）；cache.ts 侧只能做键隔离
- 条件: 区块被玩家编辑后释放出内存，之后重载命中缓存。
- 影响: 入缓存的是已含编辑的 `c.data`；命中后又在其上回放编辑表，存在重复落格与脏底图风险。此问题在 mesher 释放 / 命中路径，超出 A 域可改范围。
- 复现: 待复核（需浏览器用例：放方块 → 卸载 → 重载 → 缓存命中后方块状态一致且不重复落格）。
- 最小修复: 见 change-requests.md CR-02（编辑前纯生成快照入缓存，或缓存记录附可验证编辑代际令牌）。
- 回归: 待主控排期后补浏览器用例；当前回归不覆盖此项。
- 分类: 待复核
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\docs\round-2026-12-05\A\change-requests.md`

## FND-A-014
- 位置: src/savedata.ts 校验链（seed/version/可选字段）；src/types.ts `SaveData.worldStyle?: string`
- 条件: 旧档 / 封装条目缺世界家族字段。
- 影响: 磁盘存档本体没有家族字段，只能靠槽位 / 存储键间接隔离；导入 / 备份恢复路径一旦丢家族信息就可能跨家族写回。
- 复现: 设计约定（主控已核实：savedata 校验只命中 seed/version/worldStyle，无 family 字段）。
- 最小修复: 清单（SaveManifest）新增可选 `family` 字段并在写出时盖戳；校验层不因缺 family 拒绝旧档；家族判定在导入 / 恢复层执行——槽位可推断则按槽位，推断不出拒绝自动写回并保留原副本（导入失败回滚已覆盖）。
- 回归: tools/save_roundtrip_test.mjs「legacy save without family field accepted at validation layer」。
- 分类: 设计约定
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\A\regression-save-roundtrip.log`

## FND-A-015
- 位置: src/chunkcodec.ts `decodeChunk`（97-156）；调用方 src/cache.ts:276、286
- 条件: 压缩包截断 / 调色板或运行长度坏数据。
- 影响: 解码层对坏包抛错；两处调用点均已 try/catch 并清除坏行、回退生成，但需确认边界不静默产出有效数据。
- 复现: tools/save_roundtrip_test.mjs：截断包被解码层拒绝（抛错由调用方捕获清行）。
- 最小修复: 解码保留严格校验（paletteLen / 索引 / varint 位移 / 运行越界 / 长度闭合）；缓存层捕获后删坏行并记统计，不把坏包当有效区块回放。
- 回归: tools/save_roundtrip_test.mjs「codec corrupt/truncated blob rejected by decoder」；tools/cache_codec_test.mjs 六类夹具 + legacy u8 直通。
- 分类: 静态可核实
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\A\regression-save-roundtrip.log`、`...\regression-cache-codec.log`

## FND-A-016
- 位置: src/save_segments.ts `SaveManifest`；src/save.ts 两处清单构造
- 条件: 存档 / 缓存格式演进。
- 影响: 清单新增 `family` 可选字段属向后兼容变更；旧分段清单缺字段可读，新清单多出字段不影响旧版本读取。缓存键代际变更不涉及存档本体。
- 复现: 迁移测试见 migration.md 第 3 节；节点回归覆盖旧档无字段放行、旧 ID 迁移（ver 2/3→4）、>255 物品 ID 往返。
- 最小修复: 格式 / 算法变更必须带迁移与回滚说明（migration.md）；本轮未改哈希 / 指纹算法，只新增可选字段与键命名空间。
- 回归: tools/save_roundtrip_test.mjs 全绿；tools/save_compat_test.mjs 双趟全绿。
- 分类: 设计约定
- 证据: `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-05\A\regression-save-roundtrip.log`

---

## 未覆盖 / 待复核清单（诚实标注）

- S2 竞态矩阵中以下场景本轮未做真实 IDB 注入：配额写满、请求报错路径、事务中止回调、版本升级阻塞、两标签写同槽、保存与恢复 / 清档 / 导入交错、页面隐藏立即跳转、导出时后台写入未结束；`saveInFlight` 早判、失败重试、代际 / 版本令牌、错误反馈、同步序列化帧内耗时为静态核实，未做运行时测量（性能测量归 B/C 且需 DUT 锁）。
- FND-A-013 脏底图问题待主控排期 mesher 侧修复后补浏览器回归。
- 旧 Day28 `backup_<n>` 完整备份记录与旧 `mc2b:<n>` 分段备份的自动兼容读取未在本轮实现；升级后首次恢复极旧备份建议走导出封装路径（见 migration.md 第 2 节）。
