# B 域 Findings（流送与内核域，round-2026-12-05）

- 负责人：B（stream / world / mesher / chunk_group / mesh_pool / far_columns / far_lod / horizon / lighting / wasm / rust）。
- 基线 commit：`6c4ed95`（本轮开工时点；A 域 S1–S5 与主控 CR-01 已先行合入，见 `../A/findings.md`、`../main/findings.md`，source=peer）。
- 环境（source=peer，F 域实测）：i7-11370H（4C8T）/ 15.8 GB / Iris Xe 核显；系统 Chrome 158.0.8127.108；Node v22.23.2；主显示器逻辑分辨率 1260×840（另有向日葵虚拟屏 OrayIddDriver）；本机不存在原生 2560×1440。
- 字段口径：位置 / 条件 / 影响 / 复现 / 修复 / 回归 / 分类 / 证据（绝对路径或仓库相对路径）。
- 分类：`bug`（运行/逻辑缺陷）、`hardening`（可信度/加固）、`observation`（现象记录，不在本轮修复范围）、`test-gap`（覆盖边界）、`positive`（复核通过项）、`candidate`（待复测确认的疑似缺口）。
- 阶段二（持锁测量）结论在本文末节追加；历史 8 格 `test/artifacts/perf-matrix/matrix.json` 原样保留，不并入本轮目录。

---

## FND-B-001　CR-02：入缓存的底图已含玩家编辑，命中后回放一次 → 脏底图 / 重复落格（本轮已修复）

- **位置**：`src/mesher.ts` 释放路径（旧 :803 `cachePut(cx, cz, c.data, c.maxY)`）；缓存命中路径（旧 :1001–1015，`applyChunkEdits(c2)` 回放）；编辑落格 `src/world.ts:setBlock`。
- **来源**：A 域移交 CR-02（`../A/change-requests.md`，source=peer）。cache 层只能做到家族/版本/种子隔离，编码层无法区分「纯生成」与「含编辑」。
- **条件**：玩家在某区块放置/挖除方块 → 该区块数据已含落格编辑；远景内存管理把它释放入 IndexedDB 缓存；之后再次进入命中缓存，命中路径在已含编辑的底图上再 `applyChunkEdits` 回放一次编辑表。
- **影响**：
  1. 脏底图：缓存 blob 携带实时编辑；一旦存档层编辑表与内存不一致（回滚/未及落盘的崩溃/跨会话残留），旧编辑会以「生成地形」身份复活成幽灵方块，并可能在下次保存时被烘焙进存档，污染不可逆。
  2. 重复落格：回放对整格 ext 方块幂等，但回放副作用（`notifySpawnerEdit` / `notifyGeology` / `extCellRegister`）在含编辑底图上二次执行，登记态可能重复注册；旁表/整格边界存在重复落格风险。
- **复现（旧逻辑推演 + 代码路径核实）**：放置方块 → 卸载出近景（释放入缓存）→ 重载命中缓存 → 检查落格与编辑表一致性；旧路径底图已带编辑，回放再叠一层。
- **方案选择**：采用 A 给的**方向一（首次编辑前快照纯生成底图）**，未采用方向二（缓存记录带编辑代际/指纹）。
  - **理由**：
    1. 方向一不触碰 `src/cache.ts` / `src/chunkcodec.ts` 的记录格式与 ABI，无需 schema 版本迁移与 A 域交叉改码；方向二要在缓存记录里挂指纹并做命中校验，涉及编码格式变更，blast radius 落在 A 域。
    2. 方向一与架构声明一致（`docs/architecture.md`：「玩家修改由存档层单独回放，不能依赖可丢弃的区块缓存」）：可丢弃缓存只存纯底图，编辑权威源始终是 `chunkEdits`。
  - **代价**：
    1. 每个被编辑过的驻留区块在首次编辑时多一次 256 KiB（16×16×512×2B）`slice()` 拷贝，存活到该区块释放为止；`recentChunkData` 本就有 64 块 LRU 快照，量级同阶。
    2. 重建后 `baseData` 复位为 `undefined`，待下次实时编辑前重新快照；未编辑区块不产生这份拷贝。
  - **实现**：
    - `src/chunktypes.ts`：`Chunk` 新增可选 `baseData?: Uint16Array | null`（首次编辑前纯底图，含存档层回放、不含本会话实时编辑）。
    - `src/world.ts:setBlock`：变更判定通过后、写格之前，若 `c.baseData === undefined` 则 `c.baseData = data.slice()`。
    - `src/world.ts` 已释放重建分支：回放完成后 `c.baseData = undefined`（新会话编辑前重新快照）。
    - `src/mesher.ts` 释放路径：`cachePut(cx, cz, c.baseData ?? c.data, c.maxY)`，随后 `c.baseData = null; c.data = null`；远景列摘要 `encodeFarColumns` 仍用当前已编辑数据（远景应反映现状，不走纯底图）。
- **回归用例**：`test/contracts/cr02_cache_base.ts`（已登记 `test/contracts_manifest.mjs` 第 1 组）。场景：生成 → 两处落格 → 卸载（data=null，编辑表保留）→ 同步重建回放 → 二次手动回放幂等 → 重建结果与纯底图差异格数 == 编辑条数（2），无重复落格。
- **回归结果**：契约单跑 16 断言 PASS；全量 `npm test` 104 pass / 0 fail；`npm run typecheck` 0 错误；`npm run build` 665ms 通过。
- **残留边界（test-gap）**：异步 `cacheGet` 命中分支复用同一个 `applyChunkEdits`，本契约在 world 同步路径锁定同一不变量；浏览器 IDB 往返的端到端「放置→卸载→重载→命中」本轮未单独截图取证（A 域 13/13 IDB 探针已覆盖往返读写，source=peer）。
- **分类**：`bug`（已修复）/ `hardening`。
- **证据**：
  - `test/contracts/cr02_cache_base.ts`
  - `test/artifacts/round-2026-12-05/B/after-cr02-npm-test.log`（104 pass / 0 fail）
  - `test/artifacts/round-2026-12-05/B/baseline-typecheck.log`、`baseline-parity.log`、`baseline-delta-full.log`

## FND-B-002　sweepChunks 对快飞越过的区块可能旁路 IDB 缓存直接丢数据（疑似缺口，待长测复测）

- **位置**：`src/mesher.ts:896–900`（sweep 记录清理分支）；对照释放队列 `src/mesher.ts:803`（唯一 `cachePut` 主线程路径）。
- **条件**：正常顺序下，数据先在 `NEAR_R+6` 距离进 `releaseQueue` 异步编码入缓存，再到 `UNLOAD=RD+4` 距离被 sweep 摘记录。释放队列单帧有批次数/时长/扫描上限（`RELEASE_BATCH_MAX` / `RELEASE_MS_MAX` / `RELEASE_SCAN_MAX=4096`）；若玩家高速飞行（创造极速 ≈105 m/s）或释放积压，区块在队列尚未编码时就越过 `UNLOAD`，sweep 分支见到 `c.data !== null` 直接置 `null`，**不经 `cachePut`**。
- **影响**：这类区块重载时只能走噪声重生成或 64 块 `recentChunkData` 同步快照；若快照也已淘汰，近景编辑之外的地形与 IDB 缓存命中路径不一致。属回收收敛边界，不是可见崩溃。
- **复现**：阶段二长跑/极速飞行轨迹后，统计 cache miss 与重建来源；本轮代码走查定位，未在真机复现到具体丢格。
- **最小修复（候选，待复测后再定）**：sweep 丢弃 `data` 前若仍有未入队的纯底图，补一次 `cachePut`；或把「待编码」标记纳入 sweep 保留条件。
- **分类**：`candidate`（保护有洞，触发条件待测量确认）。
- **证据**：`src/mesher.ts:771–809`、`src/mesher.ts:886–915`。

## FND-B-003　网格回包排队窗口内存在重复派发的窄窗口（观察项）

- **位置**：`src/stream.ts`：在途表 `meshFlight` 在 worker 消息到达时即删除（入 `meshReplies` 排队），而版本/邻域校验 + `applyMeshResult` 由 `pumpMeshReplies` 在预算内逐条消化。
- **条件**：一个网格回包已排队但尚未应用期间，`pumpGenDone` / `pumpMeshQueue` / 脏网格刷新可能再次 `requestMesh`；此时 `meshFlight` 已无记录，去重只查在途表，不查待应用队列，于是同一版本可能再派发一次。
- **影响**：多一次 worker 派发与 3×3 负载；晚到回包覆盖先到结果，版本校验仍兜底，不会落错网格。量级取决于同帧回包积压，本轮未测到可观测浪费。
- **复现**：压测下观察 `stats.meshRedundant` 与重复派发计数。
- **分类**：`observation`（窄窗口，非正确性缺陷）。
- **证据**：`src/stream.ts:90–96`（回包排队注释）、`:415–495`（requestMesh 去重）、`:700–730`（消息到达记账）。

## FND-B-004　注释失真：`APPLY_PER_FRAME` 实为 4，邻近注释仍写「落地 1 个」

- **位置**：`src/mesher.ts:764` `const APPLY_PER_FRAME = 4`；`:938` 附近注释写「落地 1 个」。
- **条件**：常量与注释口径不一致；行为以常量 4 为准（每帧最多落地 4 个网格回包）。
- **影响**：读码/调参时误判每帧落地数；无运行时行为缺陷。
- **修复**：注释对齐常量（本轮随 CR-02 一并核对，未改行为）。
- **分类**：`observation`（注释漂移）。
- **证据**：`src/mesher.ts:764`、`:938–943`。

## FND-B-007　拆掉 main ↔ mesher/stream 的真实模块环（frameNo 改指叶子模块）

- **位置**：`src/mesher.ts:32`、`src/stream.ts:21`（旧 `import { frameNo } from './main'`）；叶子模块 `src/frame_clock.ts`（提交 8b4da69，主控抽好）。
- **条件**：main 是带顶层 await 的入口模块；mesher/stream 反向 import main 构成环。任何把 autotest 挪成动态 import 的分包尝试都会撞上「动态块等 main 求值、main 又 await 该动态块」的死锁，表现为 autotest 静默 0/104、`#testlog` 不出现。
- **本轮动作**：两行导入改指 `./frame_clock`（ESM 活绑定，读方语义不变）；`main.ts` 的兼容转出暂留，待主控删。
- **验证**：`npm run typecheck` 0 错误；`npm test` 104 pass / 0 fail（channel=cdp，9.36s）；`npm run build` 通过。`src/` 下已无任何 `from './main'` 残留环边。
- **预期收益（主控动态分包实验复核，不在本轮自测范围）**：主包 941.60 → 879.70 kB、gzip 329.42 → 308.63 kB，autotest 独立成 65.8 kB 块；以主控重放结果为准。
- **分类**：`hardening`（初始化耦合解环）。
- **证据**：`src/frame_clock.ts`；`test/artifacts/round-2026-12-05/B/after-cycle-break-npm-test.log`。

## FND-B-005　内核一致性基线：WASM 产物哈希一致，parity / delta 全绿（正向复核）

- **位置**：`src/wasm/mcvoxel.wasm`（受版本控制）对照 `rust/mcvoxel/target/wasm32-unknown-unknown/release/mcvoxel.wasm`；`tools/worldgen_wasm_parity_test.mjs`；`tools/delta_test.mjs --full`；ABI 表面 `rust/mcvoxel/src/lib.rs`。
- **条件 / 结果**：
  - SHA-256：受版本控制 WASM 与本地 Rust release 构建**一致**（76,725 字节；哈希见基线日志）。
  - `worldgen_wasm_parity_test`：PASS，5 种子 × 30 区块 × 3,932,160 字节逐字节一致。
  - `delta_test --full`：3000 步 / 2656 编辑 / 0 不一致，PARITY OK，emitter 守卫稳定。
  - ABI：`ABI_VERSION=3`、`TABLE_N=2048`；`init` 第 11 参 `table_n`；线性内存 `OFF_*` 布局表由 `offsets()` 暴露给 JS。
- **约束（交接给后续轮次）**：任何 ABI 变更必须同步：升 `ABI_VERSION`、核对 `src/blocktables.ts` 的 `KERNEL_ID_COUNT` 与 `TABLE_N`、迁移 `kernel.ts` 传表参数，并重跑 parity + `delta_test --full`；Rust 侧 `mesher.rs` / `lighting.rs` 本轮未逐行通读，等价性由 parity/delta/哈希三重守护。
- **分类**：`positive`。
- **证据**：
  - `test/artifacts/round-2026-12-05/B/baseline-parity.log`
  - `test/artifacts/round-2026-12-05/B/baseline-delta-full.log`
  - `rust/mcvoxel/src/lib.rs:41,59,100–147`

## FND-B-006　Worker 协议保护矩阵（阶段一审计结论）

逐项判定口径：**有保护** / **无保护** / **保护有洞**。证据行号见 `src/stream.ts`、`src/wasm/worker.ts`。

| # | 协议项 | 判定 | 依据与边界 |
|---|--------|------|-----------|
| 1 | 版本号（目标 + 邻域） | **有保护** | 网格回包校验目标 `meshVer` 与派发时 9 槽邻域快照 `vers[]`；光照回包同语义；失配丢弃并计数 `stats.stale`。 |
| 2 | 请求去重 | **基本有保护，窄窗口见 FND-B-003** | 在途 `meshFlight` / `inflightGen` / `lightPending` 查重；回包排队期间不在去重视野内。 |
| 3 | 取消（编辑/卸载） | **有保护** | 编辑递增 `meshVer` 使在途结果过期；`dropChunkState` 清全部主账本；`retiredGen` 阻止迟到 gen 复活远景。 |
| 4 | 乱序回包 | **有保护** | rid 记账：`releaseInflight` 迟到/重复回包删不到即判无效；版本 + 邻域二次校验。 |
| 5 | 缺包 | **有保护（靠超时兜底）** | 无显式缺包探测；`pruneStale` 5s `INFLIGHT_STALE_MS` 未收到即按超时重派。 |
| 6 | 超时重派 | **有保护** | 超时后清在途、重入 `meshQueue` / `genDone`；worker 崩溃 `retireWorker` 重派其在途请求。 |
| 7 | 邻域失配 | **有保护** | 回包比对派发时邻域版本快照；worker 缓存失步（cache miss）清 `cver/lver` 并重派。 |
| 8 | 绑定失效 | **有保护** | `retireWorker` 摘池、清在途与缓存版本；`lightOwner` 残留引用在派发前经 `workers.includes(owner)` 守门。 |
| 9 | 退化模式（pool=0 / worker 不可用） | **有保护** | gen 无 worker → 主线程 `getChunk` 同步生成；light 无 worker/超时 → `relightRegion` 主线程兜底；mesh 失败/空网格 → `buildChunkMesh` 主线程重建。 |
| 10 | 池回收 | **有保护，一处候选旁路见 FND-B-002** | `meshReplies` 48 条有界；`meshQueued` 去重；worker LRU 缓存 256；sweep 摘空记录并注销各登记表；主账本随 `dropChunkState` 清理。 |

---

## 流送状态分类（穿洞 / 闪烁 / 黑帧根因区分手段）

探针 `classifyCore()`（`tools/perf_visual_quality.mjs:262–289`）把近景 ±R 区块分为五类，与本轮审计口径对齐：

| 状态 | 判定条件 | 对应现象 / 根因 |
|------|----------|----------------|
| 数据未到 `dataPending` | 记录不存在或 `data === null` | 转镜/高速移动后新邻域尚未 gen；穿洞的首要来源。 |
| 网格未到 `meshPending` | 数据在、无 `mesh/wmesh`，且非空块 | gen 已到但网格未派发/未回包；含「组提交待同步」`groupSyncPending` 暂态（几何已建、组槽未提交）。 |
| 真实空块 `emptyHandled` | 数据在、无网格、`maxY≤0` 且无水体 | 不应显示缺口；误判会把空当缺网格。 |
| LOD 已覆盖 `lodFarHandled` | `lodFar=true`，由远景合并组负责 | 近景不期待高精网格；缺口计数应排除。 |
| 已建未显示 `meshBuiltNotShown` | 几何已建，但组槽缺失/被摘出场景/不可见 | 上传/可见性延迟；与 `meshPending` 的区别是几何确实存在。 |

场景映射（阶段二按此归类实测帧）：

- **快速转镜**：新方位 `dataPending` → `meshPending` 尖峰；收敛后回落。
- **跨水面**：水体网格 `wmesh` 未到；空块判定含 `WATER` 检查，避免把水面洞误判成空块。
- **高架巨构**：数据在但 `meshPending` / `meshBuiltNotShown`；远景列摘要 `farColumns` 兜底。
- **边流送边破坏方块**：`meshVer` 递增 → 旧网格过期丢弃 → 脏网格重建；期间出现 `groupSyncPending`。
- **下界洞穴**：洞腔 `dataPending` + 光照 `lightPending`；补光未回前偏暗。
- **末地孤岛**：周围空气列 `emptyHandled`，岛体 `meshPending`。

## 碰撞与远近交接边界

- **查询入口**：`getBlock`（`src/world.ts:172–187`）。从未生成坐标 → 按需 `getChunk` 生成；记录存在但 `data===null` 且距流送锚点 `> SYNC_REBUILD_RADIUS=8` → 返回 AIR（不触发链式重建）；≤8 区块 → 同步重建一次作物理兜底。
- **高精网格恢复**：释放后回到近景，`getChunk` 优先 `recentChunkData` 快照，否则噪声重生成，再 `applyChunkEdits` 回放；`meshVer+1` 使 worker 旧缓存失效。
- **回收收敛**：sweep 仅在 `data===null && 无 mesh/wmesh && 无编辑记录 && 不在远景组 && 不在脏队列` 时摘记录；被编辑区块保留（编辑表是权威源）。
- **回到原点收敛**：地形由确定性世界生成 + 存档层回放恢复；`recentChunkData`（64 块）与 IDB 缓存两级加速；FND-B-002 标记了快飞旁路缓存的疑似不收敛点，待长测复测。
- **边界风险**：远处实体/登记表若在 `data===null` 区块上轮询 `getBlock`，必须先过 `isChunkDataLoaded` 门控（`src/world.ts:154`），否则会击穿帧预算。

---

## 阶段二：持锁测量结论（2026-12-05 晚，B 持 DUT 锁）

> 明细：`matrix-2026-12-05.md`、`ab-results.md`、`longrun.md`；原始 JSON 在 `test/artifacts/round-2026-12-05/B/`。

### FND-B-008 分档瓶颈归因（observation / positive）

- **q0 飞行工况为 CPU/流送受限**：GPU p50 ≈5.1ms，CPU p50 ≈16.2ms；瓶颈在主线程回包装配与几何落地，不在像素填充。
- **q2 为 GPU/后处理受限**：GPU p50 30.7–32.8ms，CPU 同步抬高；后处理管线（C 域）为主因，B 域流送非主瓶颈。
- q1 混合：fantasy fly CPU 13.5 / GPU 12.2 双段贴近；nether/end fly CPU 5.4–6.0、GPU 9.3，贴近 11.11ms 预算，p95 仍有 22.3ms 双帧孤峰。
- 本轮 8 个采样行核心缺口 max=0：近景 ±R 无常驻空洞，流送收敛达标。
- 分段归因（natural q1 稳态）：render avg 12.17ms 为主，B 域 streaming avg 0.85ms / peak 3.9ms、sim avg 0.65ms；稳态 B 主线程开销可控，飞行抬升主要来自落地尖峰。

### FND-B-009 落地节流 A/B（candidate，待多轮复核，未改默认源码）

- 诊断旋钮 `?mn=N` 收紧每帧网格落地：natural survival q0 fly，mn=4 → mn=1，CPU p50 15.2→12.1ms（−20.4%），fps 57.43→72.74，超 16.7ms 帧 50.1%→22.4%，缺口保持 0、meshFail=0、relightFallback=0。
- 代价：细节追平变慢、外层环 LOD 追平更慢；本轮单轮证据，需 ≥3 轮 + 长跑确认近景不空洞后，再决定默认落地数 4→1/2。详见 `ab-results.md`。

### FND-B-010 长跑堆保留增长候选（candidate，待根因）

- 20 分钟 headless 探索：块数/几何数/LRU 趋平，但 JS 堆第二圈 +559.5MB（1650.1→2209.6MB），超探针 +320MB/圈阈值；`meshFail=0`、`relightFallback=0`、近景缺口 0、采样时刻无 meshQueued 积压。
- 嫌疑方向：长路线区块/网格视图超窗口保留、回包或几何属性数组释放路径残留引用、headless SwiftShader 口径放大；需 headed + IDB 复跑与堆快照对比定位。明细见 `longrun.md`。

### 测量口径限制（如实标注）

- 本轮实测格为单轮 30s 采样（规范目标 ≥3 轮）；creative 轴 12 格与部分世界画质格未测，原因与覆盖矩阵见 `matrix-2026-12-05.md`。
- 2560×1440 为 CDP 仿真视口，非原生 2K；90fps@原生 2K 在本机核显物理不可达，不做背书。
- 长跑默认 headless + SwiftShader，GPU 趋势不可外推，仅 CPU/收敛/内存趋势可比。
