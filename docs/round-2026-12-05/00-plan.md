# 本轮执行计划（2026-12-05 续作）

审阅起点：`9235144980fb58931fafa0aaf129136c04fcb380`（HEAD `9235144`，main，工作树干净）。
本文件是本轮所有子域共用的口径契约。任何与本文件冲突的临时约定以本文件为准。

## 0. 环境实测事实（本轮重新核实，勿沿用旧结论）

| 项 | 实测值 |
| --- | --- |
| 机型 | 笔记本 HKD-WXX |
| CPU | Intel i7-11370H（4 核 8 线程 / 3.30GHz） |
| RAM | 15.8 GB |
| GPU | Intel Iris Xe 核显，驱动 30.0.101.1003 |
| 显示器 | 逻辑分辨率 1260×840（另有 OrayIddDriver 虚拟屏，需区分主屏与虚拟屏） |
| Node / npm | v22.23.2 / 10.9.8 |
| 系统 Chrome | `C:\Program Files\Google\Chrome\Application\chrome.exe` 158.0.8127.108 |
| 浏览器可启动性 | **本轮实测可启动**：`resolveSpawnableBrowser()` 返回系统 Chrome（`--dump-dom about:blank` 通过）。上一轮"全部探测失败"结论不再成立。 |
| 已知工具缺陷 | `test/browser_path.mjs:playwrightCandidates()` 用 `chrome-win`，实际目录是 `chrome-win64`，导致完整 Chromium 永不被发现 |

**结论性约束**：原生 2560×1440 在此面板上不可达（逻辑分辨率 1260×840）。凡涉及原生 2K，
必须写明"仿真 viewport 2560×1440 + devicePixelRatio 与真实面板不一致"，并单列真实面板实测。
禁止把窗口尺寸冒充原生面板，禁止在任何未测格填推测数字。

## 1. 领域归属（互斥）

| Agent | 拥有文件 |
| --- | --- |
| A 存档/缓存 | `src/save*.ts`、`src/savedata.ts`、`src/cache.ts`、`src/chunkcodec.ts` 及其测试 |
| B 流送/内核 | `src/stream.ts`、`src/world.ts`、`src/mesher.ts`、`src/chunk_group.ts`、`src/mesh_pool.ts`、`src/far_columns.ts`、`src/far_lod.ts`、`src/horizon.ts`、`src/lighting.ts`、`src/wasm/`、`rust/` |
| C 画质/GPU | `src/render.ts`、`src/renderer_boot.ts`、`src/async_recovery.ts`、`src/drs.ts`、`src/mesher_materials.ts`、`src/atlas.ts`、`src/tileuv.ts`、`src/lighting_quality.ts`、`src/tsl/`、`src/weather.ts` |
| D 世界/奇观 | `src/worldgen*.ts`、`src/wonder*.ts`、`src/extworldgen.ts`、结构专用探针与测试 |
| E 玩法/体验 | `src/entities*`、`src/mob*`、`src/steve.ts`、`src/player.ts`、`src/interaction.ts`、`src/fx.ts`、`src/input.ts`、`src/touch*`、`src/map.ts`、`src/menus.ts`、`index.html` |
| F 工具/发布 | `test/`（共享测试脚本）、`tools/`、`public/sw.js`、CI、锁文件、启动器 |
| 主控 | `src/main.ts`、`src/config.ts`、`src/blocks.ts`、`src/blocktables.ts`、`src/types.ts`、共享清单 |

规则：
- 只改自己拥有的文件。需要改共享文件（`types.ts` / `config.ts` / `blocks.ts` / `blocktables.ts` / `main.ts`）时，
  在交付物里写"请求变更：文件 → 行段 → 建议 diff → 理由"，由主控统一合并。
- `test/` 由 F 拥有；其他域新增的测试放 `test/<领域>_*.mjs` 并在交付里报文件名，F 负责登记进 verify。
- 存档格式、生成指纹、WASM ABI 变更必须由两个域交叉复核（改动方 + 一个独立复核域）。

## 2. 设备独占（硬规则）

测量类工作（性能矩阵、GPU 计时、长跑、DPR/分辨率扫描）必须持有 DUT 锁：

```powershell
node tools/dut_lock.mjs acquire --owner B --ttl 5400   # 退出码 0=拿到，2=被占用
node tools/dut_lock.mjs status
node tools/dut_lock.mjs release --owner B
```

持锁期间禁止：并行 `npm run build`、浏览器审计、压测、其他 agent 的 perf 脚本。
被打断的测量格必须单独标记 `interfered: true`，不得进入中位数。

## 3. 证据口径

每条结论至少带：真实命令、commit、产物绝对路径、测试 ID 或截图/视频。
历史证据与本轮新测必须分列：`source: "history" | "this-round"`。
凡是"应该修好了""理论上更快"一律视为未完成。

## 4. 逐行审阅账本 schema

每个域在自己的交付目录写 `ledger/<域>.jsonl`，每行一条：

```json
{"path":"src/save.ts","commit":"9235144","agent":"A","totalLines":812,"ranges":[[1,120],[140,400]],"mode":"read","status":"partial","findings":["FND-A-003"],"note":"分段写路径未覆盖 520-600"}
```

- `ranges`：本域**实际读过**的行段（1-based，闭区间），多段求并集。
- `status`：`full` 全覆盖 / `partial` 部分 / `none` 未读。
- `findings`：指向 `findings/<域>.md` 里的条目 ID。
- 合并与缺口核算由主控执行：`node tools/review_ledger.mjs --merge`。

## 5. 发现条目格式（`findings/<域>.md`）

```
## FND-A-003
- 位置: src/save.ts:608-658
- 条件: 第二次保存覆盖为无编辑存档
- 影响: 分段读档返回空，玩家进度丢失
- 复现: node test/save_segment_test.mjs --case overwrite-empty  （退出码 1，日志见 artifacts/...）
- 最小修复: 保存时删除整个分片而非逐段覆盖
- 回归: node test/save_segment_test.mjs  （12/12 通过）
- 分类: 本轮复现 | 静态可核实 | 待复核 | 优化实验 | 设计约定
- 证据: absolute path
```

## 6. 波次

1. 波次一（并行）：A 存档/事务/缓存、F 工具链/浏览器、D 世界/奇观。
2. 波次二（并行，接管设备测量）：B 流送/内核 + 正式矩阵、E 玩法/动画。
3. 波次三：C 画质/GPU（需要 B 修好的测量管线）。
4. 主控：账本合并、覆盖缺口、总报告。

## 7. 不可破坏项

- `docs/` 与 `test/artifacts/` 下的历史 JSON / PNG / webm 原样保留，只能新增文件，不得覆盖。
- 用户真实存档与 1337 种子存档不得用于破坏性故障注入；故障注入只用隔离 profile 或合成夹具。
- 允许本地 `git commit`（约定式提交、按领域拆分）；**不得 push**。