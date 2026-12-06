# E 域 · 存档与离线（save / IndexedDB / 备份 / 离线更新）— 可验证切片

- 轮次：2026-12-06（round-2026-12-06）
- 基线 HEAD：`008146f`（只读核对；未执行 `commit/checkout/stash/reset/clean`）
- 环境：Windows 11 / Node v22.23.2 / Chrome headless 隔离 profile；探针端口 9470（vite）/ 9471（CDP），单 Chrome 实例；仅功能性检查，未做 fps 计时 / 矩阵 / 多轮 A/B。
- 范围边界：本轮只做可判定切片，不做 20 分钟长跑、堆快照对、完整矩阵。未修改任何 `src/**` 源码；无「修前 / 修后」对照，候选问题一律不标已修。

## 1. 存档链路源码定位（通读结果）

| 模块 | 职责 | 关键行段 |
|---|---|---|
| `src/save.ts` | 存档主链：`initSave` / `saveGame` / `loadGame` / `hasSave` / `clearSave` / 备份轮转 / 导出导入 / 回滚 | 槽键映射 `:47`；`initSave` `:86`；`buildSave` `:122`；分段读 `readSegmented` `:358`；增量计划 `planSegments` `:468`；全量分段写 `writeFullSegmented` `:539`；`saveGame` `:571`；`rotateBackups` `:656`；`restoreBackup` `:759`；`loadGame` `:785`；`importWorldBackup` 回滚 `:915`；`markGameStarted` `:1084` |
| `src/save_segments.ts` | 键前缀 / 段划分 / 分片分类 / 指纹拼装（零 DOM 依赖） | `slotPrefix` `:20`；`backupPrefix` `:25`；`EDIT_SHARD_COUNT=32` `:40`；`groupEditsByShard` `:80` |
| `src/save_transaction.ts` | 事务批次：record/batch 成功/中止/回滚、修订号、内容指纹 | `:1` 起；`writeIndexedBatch`；`saveContentFingerprint`（忽略 `savedAt`） |
| `src/save_backup.ts` | 跨世界封装 `mcc-world-backup-v1`：四槽白名单 / 族匹配 / 旧版单条档挂载 | `WORLD_SLOTS` `:7`；`familyOfStyle` `:22`；`styleMatchesSlot` `:29`；`createSaveBackup` `:37`；`parseSaveBackup` `:51` |
| `src/savedata.ts` | schema 校验 / 迁移 / 置脏标记 / 修订号 | `saveDirty` `:288`；`markSaveDirty` `:290`；`clearSaveDirty` `:291`；`validateSaveData` `:293` |
| `src/save_stats.ts` | 存档计数与耗时统计（`__mcSaveStats`） | 全文件 |
| `src/cache.ts` | 区块缓存 IDB（缓存命名空间按族隔离） | 本轮不展开，隔离证据见既有 S4 探针 |

## 2. 已有覆盖 vs 本轮新增切片

| 主题 | 既有闸门（verify 编排域登记，本轮未改） | 既有证据 | 本轮新增探针 | 本轮结论 |
|---|---|---|---|---|
| 编解码 / 迁移 / 字段往返 | `tools/save_roundtrip_test.mjs`（Node） | 全量 schema、ver 1→4 迁移、封装两世界往返、拒绝路径 | — | 基线绿（EXIT=0），本轮复核未漂移 |
| 分段 / 分片 / 指纹 | `tools/save_segment_test.mjs`（Node） | 段覆盖、分片 32 落域、键前缀、指纹稳定性 | E-node A/D/E 组补充断言 | 基线绿；新增键形与确定性断言全过 |
| 事务中止回滚 | `tools/save_transaction_test.mjs`（Node）；`tools/save_idb_probe.mjs` S2（真实 IDB 非可序列化值 abort） | 失败批次回滚、旧值保留 | — | 主档写失败回滚路径已有证据，本轮不重复造探针 |
| 浏览器兼容读档 | `tools/save_compat_test.mjs`（真实 IDB，两 origin） | 旧版读取、迁移分段、分段往返、备份槽 1 恢复写回、`clearSave` | — | 既有结论沿用 |
| 跨族拒绝 / 缓存隔离 | `tools/save_idb_probe.mjs` S3/S4 | 跨族导入/恢复拒绝、缓存键族隔离 | E-node C 组复核封装层拒绝路径 | 全过 |
| **四槽键命名隔离** | 仅分段测试断言单槽前缀 | — | E-node A1–A10；E-browser 隔离 7 步 | **本轮实证：四槽 + 12 备份前缀两两不撞，写本槽不串他槽** |
| **备份三槽轮转覆盖** | 仅兼容测试读过备份槽 1 | 单槽可读 | E-browser 备份 5 步（三次脏存档后 1/2/3 齐备且逐槽可读） | **本轮实证：3 个滚动槽均有清单，三代快照可区分** |
| **残留分片识别 / 清理** | 仅有 `clearSave` 全槽清理 | — | E-browser 孤儿注入 2 步（本槽清理 / 异族边界保留） | **本轮实证：本槽孤儿成功读档后被清理；异族前缀不在清理范围** |
| **离线写读** | `test/sw_policy_test.mjs`（SW 外壳静态策略，fake 环境） | 离线 shell 回退策略 | E-browser 离线 1 步（CDP 断网 `saveGame`/`loadGame`） | **本轮实证：会话内断网存档可写可读；离线重载未跑（见 §5）** |
| **四槽导出封装** | roundtrip 两世界封装 | — | E-browser 导出 1 步；E-node C1–C10 | **本轮实证：四槽结构完整，预置三槽种子随封装带出** |

## 3. 本轮实证结果

### 3.1 四槽隔离（槽 A/B/C/D 互不污染）

- 判据（可判定断言，非目测）：
  - Node：四槽 `SLOT_KEYS` 互不相同；四个 `mc2:<slot>:` 前缀互不相同；4 族 × 3 槽共 12 个 `mc2b:<family>:<n>` 前缀互不相同；备份前缀不落在任一 slots 前缀命名空间内；同族 n1/n2/n3、异族同槽号均可区分。
  - 浏览器：预置 fantasy/`default`=seed 1111、nether/`nether-v1`=2222、end/`end-v1`=3333 三条旧版单条档与一份异族备份清单（seed 4444）；本槽（natural）三次存档后，其余三槽键集合前后一致、种子不变；本族轮转不写异族备份前缀；预置异族备份清单保留。
- 证据：
  - 日志：`C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\E\logs\e-node-gates.log`（A1–A10）
  - 日志：`C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\E\logs\e-browser-probe.log`（隔离 7 步）
  - 数据：`C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\E\data\e-browser-probe.json`（`exportSlots` = fantasy/natural/nether/end）

### 3.2 备份覆盖（四槽口径 + 三滚动槽）

- 口径澄清：**滚动备份按世界家族隔离**，每族 3 槽（`BACKUP_SLOTS=3`，`src/save.ts:634`）；跨世界备份只发生在导出/导入封装层（`mcc-world-backup-v1` 四槽）。不存在「一个构建把四槽同时滚进同一组备份槽」的设计。
- 判据：三次脏存档后，`mc2b:natural:1..3:manifest` 三份清单齐备；`restoreBackup(1/2/3)` 全部返回通过 schema 校验的存档；三代快照可区分（dayTime 分别 1000 / 2000 / 3000，种子 1337 一致）。
- 证据：`e-browser-probe.log` 第 8–12 行；`e-browser-probe.json` → `result.stats`（`saves=3, failed=0, busy=0, backupRecordsLast=5`）。
- 备份时机（代码事实，非本轮新判定）：主档事务提交成功后才 `rotateBackups`（`save.ts:623`），且为 fire-and-forget（`:623` 未 `await`）；备份失败被 `catch {}` 吞掉（`:742`、`:744`），不回滚主档，也不在统计/UI 上暴露失败。

### 3.3 残留分片（孤儿记录）识别与清理边界

- 判定方法（`readSegmented`，`save.ts:358-449`）：清单（manifest）未引用的段记录、分片清单、区块记录均计入 `orphans`；成功分段读档后 `cleanupOrphans` 按当前 `SLOT_NAME` 前缀删除（`:807` 调用点）。
- 判据与结果：
  - 注入本槽孤儿 `:ec:0:999,999` / `:em:31` / `:seg:ghost` → 成功读档后三条均被清理（`leaked=` 空）。
  - 异族前缀孤儿 `mc2:nether-v1:ec:0:888,888` 读档后保留（`present=true`）——**当前会话只清理本槽前缀，跨族孤儿不识别不清理**，记为设计边界而非缺陷。
- 证据：`e-browser-probe.log` 第 13–15 行；JSON `result.steps` 同名条目。
- 干净 profile 基线键集为空（`result.baseline.slots=[] / backups=[]`），因此本轮**未在真实日常数据上观测到存量残留分片**；存量普查列入 §5。

### 3.4 离线更新 / 离线读写

- 判据：CDP `Network.emulateNetworkConditions { offline: true }` 后，置脏一次并 `saveGame(true)` 返回 `saved`；`loadGame()` 返回可读存档（seed 1337）。
- 代码事实：存档链只依赖 IndexedDB + localStorage（`src/` 内 save 链路无 `fetch/WebSocket/onLine` 调用）；WASM/静态资源走 SW 或本地 dev server，与存档读写解耦。
- 证据：`e-browser-probe.log` 第 18 行；JSON `offlineResult = { result:'saved', seed:1337, readable:true }`。

### 3.5 闸门退出码

| 闸门 | 命令 | 退出码 |
|---|---|---|
| E-node 纯函数闸门（28 checks） | `node test/artifacts/round-2026-12-06/E/probes/e_node_gates.mjs` | 0 |
| E-browser 功能探针（16 步 + 离线） | `node test/artifacts/round-2026-12-06/E/probes/e_browser_probe.mjs` | 0 |
| E 域 tsc 增量 | `npx tsc --incremental --tsBuildInfoFile node_modules/.tmp/tsc-E.tsbuildinfo --noEmit` | 0（无错误无告警） |
| 既有 Node 存档闸门复核 | `save_segment_test.mjs` / `save_transaction_test.mjs` / `save_roundtrip_test.mjs` | 均 0 |

## 4. 观察到的限制 / 候选缺陷（本轮未修，未标已修）

> 以下均为代码走读 + 有限实证得出的观察；缺少闭环故障注入证据，不得在交付物里写成「已修复」。

- **E-OBS-1 备份失败不可见且不影响主档，但主档覆盖后仅能靠上一轮备份回退**
  - 位置：`save.ts:623`（fire-and-forget）、`:742` / `:744`（`catch {}`）。
  - 现象：`saveGame` 返回 `saved` 不等待备份落盘；备份批次失败时旧目标槽快照随批次 abort 保留（不半写），但本轮修改前的主档已被新主档覆盖，恢复点只剩上一轮备份。
  - 本轮未闭环：未注入备份批次失败（如强制 `put` 抛错）实证旧备份槽可用性；列入 §5。

- **E-OBS-2 导入回滚在「原槽无档」时无法复原空态**
  - 位置：`save.ts:915-932`。快照 `snapshot === null`（该槽此前无档）时，catch 分支 `if (snap)` 跳过回滚；中途失败的导入会在该槽留下部分/全部已导入记录。
  - 本轮未闭环：未做多槽分步写失败注入；候选修复方向是回滚时对 null 快照执行 `clearSave` 等价的前缀删除。

- **E-OBS-3 增量计划不枚举未知前缀键（旧版回退后的潜在孤儿来源）**
  - 位置：`planSegments` `save.ts:468-491`（只按 `mainState.shards` 比对删除）；对照 `writeFullSegmented` `:539-556`（枚举全前缀清理）。
  - 现象：若某次读档走旧版单条回退（`mainState = emptySegmentState`），此前已存在的分段记录不在状态表里，增量计划不会删除它们；只有导入/恢复走全量写时才枚举清理。
  - 本轮未闭环：未构造「旧版回退 → 增量存档 → 残留分段」序列实测；注入孤儿经成功读档清理的路径已实证（§3.3），不等于该路径无残留。

- **E-OBS-4 跨族孤儿记录本会话不清理**
  - 位置：`cleanupOrphans` 仅作用于当前 `SLOT_NAME`（`save.ts:807`）；探针边界已确认（§3.3）。
  - 定性：设计边界；若要清理需显式遍历四槽前缀，属独立增强项。

- **E-OBS-5 离线重载页面未实证**
  - 本轮只验证会话内断网写读；「离线启动 → SW shell 回退 → IDB 本地档加载」的重载链路属 dist/SW 范围（对照 F 域 `sw_policy_test.mjs` 静态策略），未在本轮浏览器切片中跑。

- **E-OBS-6 真实 profile 存量残留分片 / 孤儿普查未做**
  - 探针使用隔离临时 profile，基线为空；用户日常 profile 的四槽 + 备份前缀全量孤儿清单需要正式采集（只读枚举，不删改）。

## 5. 8h 正式采集条目（交主控排期，本轮不实现）

1. **备份失败注入**：在浏览器探针里劫持 `writeIndexedBatch`，让备份批次第二次 put 抛错/abort；断言 (a) 主档新档可读、(b) 旧备份槽快照仍完整可读、(c) `saveStats` 出现可观测的备份失败计数（当前被吞）。
2. **导入半失败回滚**：构造四槽封装，在第二槽分段写时注入失败；断言已写第一槽回到快照；对 null 快照槽验证是否留下半导入态（对应 E-OBS-2）。
3. **旧版回退残留序列**：先写分段档 → 手工回写旧版单条档使读档走 legacy 分支 → 增量存档一轮 → 枚举本槽前缀，检查旧分段 `:em:/:ec:` 是否残留（对应 E-OBS-3）。
4. **离线重载**：dist 构建产物 + 已注册 SW 下断网重载页面，验证 `loadGame` 在 shell 回退后仍读到本地档（注意：本轮按纪律未跑 `npm run build`，dist 由主控统一构建）。
5. **存量孤儿普查**：只读枚举日常 profile 的 `mc2:*` / `mc2b:*` 全前缀，对照各槽清单统计未引用记录数与体积，输出清单不做清理。
6. **备份三槽代际顺序核验**：正式采集时核验轮转指针冷启动恢复（`recoverBackupPointer`）与 localStorage 指针一致，三代备份与写入先后次序严格对应。

## 6. 产物清单（绝对路径）

- 发现文档：`C:\Users\Saturn\Desktop\Minecraft Clone\docs\round-2026-12-06\E\findings.md`
- Node 探针：`C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\E\probes\e_node_gates.mjs`
- 浏览器探针：`C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\E\probes\e_browser_probe.mjs`
- 浏览器数据：`C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\E\data\e-browser-probe.json`
- 日志：
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\E\logs\e-node-gates.log`
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\E\logs\e-browser-probe.log`
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\E\logs\tsc-E.log`

## 7. 共享文件触碰核对

| 共享文件 | 是否触碰 |
|---|---|
| `index.html` | 否 |
| `vite.config.ts` | 否 |
| `src/main.ts` | 否 |
| `test/contracts_manifest.mjs` | 否（未追加行；探针未登记进 verify 编排，如需登记请主控转交） |
| `tools/offline_run.mjs` | 否（验证编排域独占） |
| `test/verify.mjs` | 否（验证编排域独占） |
| `src/**` 源码 | 否（本轮零源码改动，无修前/修后对照） |

## 8. 耗时与备注

- 本轮切片约 35 分钟：源码通读约 12 分钟，Node 闸门约 5 分钟，浏览器探针两轮（首轮置脏标记缺口修正后复跑）约 14 分钟，文档与核对约 4 分钟。
- 首轮浏览器探针 4 项失败，根因：改 `dayTime` 后未调用 `markSaveDirty`，非同步存档在置脏检查处返回 `clean` 跳过写盘；探针内补齐置脏后复跑全绿。该现象同时印证 `save.ts:575` 的未置脏跳过语义与游戏内 `setBlock` 置脏路径一致。
- 探针未注册进 `verify.mjs` 的 `nodeToolJobs` / 浏览器分段；是否纳入正式编排由主控决定。
