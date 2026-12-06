# D 域 Findings（round-2026-12-06 · 短跑轮）

- 仓库：`C:\Users\Saturn\Desktop\Minecraft Clone`，分支 `main`，HEAD `c3cfa1838028ee77afb5e649e7c6cbb0a0d8d149`，`WORLDGEN_VERSION=41`（`src/config.ts:50`），`CACHE_FORMAT=2`（`src/cache.ts:57`）。
- 本轮定位：**短跑取证轮**。只做纯 Node 离线复算 + 明确目的的短复跑；**未启动任何 Chrome / WebGPU / GPU 探针**，未跑 `--mode=segments` / `--mode=all`（主控正在独占计时窗口做验证提速实测）。
- 源码边界：D 域 `src/` 零改动，未递增 `WORLDGEN_VERSION`，未生成 v42 基线，未 commit。所有新增文件仅落在 `docs/round-2026-12-06/` 与 `test/artifacts/round-2026-12-06/`。
- 结论等级口径：
  - **实测**＝本轮命令真跑出数（给命令 + 退出码 + 产物绝对路径）；
  - **历史复用**＝引上一轮文件、仅作对照，不当本轮实测；
  - **未测**＝写清为什么没测。
- 上一轮结论的基点是 `9f2ec0f7`；本轮同为 c3cfa18 干净源码，两轮的 A* 数值因此可逐项对账。上一轮 8 小时离线采集（`test/artifacts/offline-runs/20261205-221230-c3cfa18-28688/`，`run.json` 记 `head=c3cfa18`、`dirtyAtStart=[]`）只完成了 build / Node 验证 / WASM 重建 / 普查 / 结构审计，浏览器阶段被空退出码误判后整体跳过——本报告凡引用该目录，均按「同 HEAD 的既有离线产物」使用，不当作本轮实测。

---

## 0. 工作树状态（本轮实测）

| 项 | 状态 | 说明 |
|---|---|---|
| HEAD | `c3cfa18`（`docs(round): fix section numbering`） | 与主控核对基线一致，未移动 |
| D 域生成源码 | 零改动 | `src/config.ts`、`src/wonder_civ.ts`、`src/worldgen.ts` 均无 diff |
| `M src/save.ts` | 主控在途 | 存档就绪信号 `__mcSaveReady`，D 侧未读未改未回退 |
| `M test/autotest_manifest.mjs` / `test/run_autotest.mjs` / `test/verify.mjs` / `tools/save_compat_test.mjs` | 主控在途 | 验证提速线，保持原样 |
| `?? tools/offline_run.mjs` / `?? tools/autotest_shard_bench.mjs` | 主控在途 | 新编排器与分片基准，D 侧只读 |
| `?? docs/round-2026-12-06/` | 本轮新增 | 本报告及全部小节稿 |

---

## 1. 结论总表

| # | 事项 | 上一轮状态（`9f2ec0f7`） | 本轮判定（`c3cfa18`） | 等级 | 下一步 |
|---|---|---|---|---|---|
| D-1.1 | jovian j2 斜梯→上环 | A* 可达；物理回放坠约 63 格 | **部分复现**：A* 可达逐项一致；直连线 x=-1004…-1016 脚下无支撑，缺过渡平台的前提仍在；物理三态未测 | 网格=实测 / 物理=历史复用 | 需浏览器补跑物理三态 |
| D-1.2 | jovian j3 上环→中央天梯 | A* 不可达 10800；物理末帧悬空 | **复现**：A* 不可达 10800、最近点与高差 32 逐项一致；x=-1030…-1034 列内无结构 | 网格=实测 / 物理=历史复用 | 需浏览器补跑物理三态 |
| D-1.3 | mycelia m2 菌丝桥中段 | 仅历史 F1 网格证据，无新回放 | **部分复现**：自建探针 A* 不可达 28188、高差 3；stock 脚本白名单不含 m2 | 网格=实测 / 物理=未测 | 需补 `--kinds=mycelia` 物理回放 |
| D-1.4 | O8 十二块高空空带 | 12 点 air / below air / solidCount=0 | **复现**：12 点逐点该格空气、下方空气、3×3×3 实心 0，与上轮逐条一致 | 实测 | 仍需人工定性（设计悬浮 vs 脱支撑） |
| D-2 | aurelian a1/a2 不可达 | 疑「真缺陷候选」，卡点待物理回放 | **归因为锚点落位偏差为主**：真实步行层 y=358，四条真实步面 A* 全可达（6/9/17/17 节点）；未取得桥面真不通的体素证据 | 实测 | 降级为「取证口径缺陷」，改几何前须物理回放 |
| D-3 | `WORLDGEN_VERSION` 41→42 协议 | 草案散在 aurelian-route.md §4/§5 | **核对完成，未实施**：爆炸半径 41 条、落地 17 步、回滚 7 条、触发门槛 6 项 | 文档核对（非运行） | 待物理回放闭环后由主控决策 |

**一句话**：上一轮 D 域两个「真缺陷候选」里，aurelian 这一条本轮被证伪为锚点偏差；jovian j2/j3 与 O8 则在新 HEAD 上稳定复现，可以继续按缺陷推进。

---

## 2. D-1　j2 / j3 / m2 / O8 复现判定

完整表格与逐条证据见 `docs/round-2026-12-06/D/sections/01-repro.md`。下面是给主控的压缩版。

### 2.1 命令与退出码（本轮实测）

| 命令 | 退出码 | 墙钟 s | 主要产物 |
|---|---|---|---|
| `node tools/civ_walk.mjs --mode=astar --kinds=jovian` | 0 | 2.059 | `test\artifacts\round-2026-12-06\D\logs\astar-jovian.stdout.log`、`.stderr.log`（空）、`.meta.txt` |
| `node tools/civ_walk.mjs --mode=astar --kinds=mycelia` | 0 | 1.358 | `...\D\logs\astar-mycelia.stdout.log`（**未评估 m2**，见 2.5） |
| `node test/artifacts/round-2026-12-06/D/probes/d1_repro_probe.mjs` | 0 | 1.852 | `...\D\data\d1-repro-probe.json` |
| `node test/artifacts/round-2026-12-06/D/probes/d1_line_scan.mjs` | 0 | 0.403 | `...\D\data\d1-line-scan.json` |

历史原件保护（本轮实测）：跑前备份 `test/artifacts/civ-design/walk-connectivity.json` 为 `...\D\backup\walk-connectivity.pre.json`，跑后存 `.post.json`，两者 SHA256 均为 `E2CA096D…37A0D5B`，**F1 原件未被覆盖**。

### 2.2 jovian j2（部分复现）

- 网格（实测）：**可达**，83 格 / 长 84.8 / 最大上升 1 / 下落 0 / 跳跃 2 / nodeCount 6110；与上一轮 `test\artifacts\round-2026-12-05\D\civ-astar-dry.log` 第 3、19–21 行逐项一致。
- 体素（实测，`d1-repro-probe.json` `segments.j2`）：起点 `(-999,369,735)` 脚下石英(34)实心、8/8 水平邻接可站立；终点 `(-1017,371,735)` 脚下金块(32)实心、5/8 可站立。
- 卡点前提（实测，`d1-line-scan.json` `j2 direct`）：x=-999…-1003 顶面 y=368 有支撑；**x=-1004、-1005 脚下无实心**；x=-1006…-1012 头部净空被占且无脚下支撑；x=-1015、-1016 为空廊但无支撑；终点 -1017 实心。历史挂账的「斜梯顶端与上环搭接缺 1–2 格过渡平台」在体素层面仍然成立。
- 物理三态（未测）：上一轮末帧 `(-1013.23,307.64,736.26)`、`onGround=false`、`vy=-62.4`、自 y369 坠约 63 格（`docs\round-2026-12-05\D\findings.md` FND-D-001；`o1-o8.md` O6 表）——**仅历史复用，本轮未复跑**。

### 2.3 jovian j3（复现）

- 网格（实测）：**不可达**，探索 10800 节点，最近可达点 `(-1056,371,738)`，`verticalGap=32`，净宽 9/9；与 `civ-astar-dry.log` 第 4、23–26 行一致。
- 体素（实测）：起点 `(-1017,371,747)` 金块(32)实心 5/8；终点 `(-1056,403,738)` 萤石(13)实心 6/8；直连线 x=-1030…-1034 一段 `top=-1`（列内无结构，开放天空）。32 格竖向缺口未闭环。
- 物理三态（未测）：上一轮末帧 `(-1030.70,369.31,743.64)`、`vy=-10.13`、距终点 25.92（FND-D-003）——历史复用。

### 2.4 mycelia m2（部分复现）

- 网格（实测，自建探针）：起点 `(1176,424,742)` → 终点 `(1203,421,736)`，**不可达**，探索 28188 节点，最近可达点 `(1203,424,736)`，高差 3，净宽 9/9，未触预算上限。
- 受阻点体素（实测）：`(1192.7,423.0,733.7)` 取整 `(1192,423,733)` 该格空气、脚下红色羊毛(38)实心、`standable=true`，3×3 内脚下实心 41 格 → **不是「掉下去」型缺口，更像净空/净宽方向受阻**（留物理判定）。
- 口径差异（必须写清）：上一轮 F1 记受阻点 `(1192.7,423.0,733.7)`、高差 2、净宽 17/17（FND-D-004）。本轮最近可达点 `(1203,424,736)` 与 F1 不是同一坐标，**方向一致但不能逐项对齐**。
- 物理三态（未测）：两轮均未做真实物理回放。

### 2.5 工具缺口（新发现，建议进 F 域清单）

`tools/civ_walk.mjs:657` 的 `TARGETS` 白名单硬编码为 `['aurelian/a1','aurelian/a2','jovian/j2','jovian/j3']`，**不含 mycelia/m2**；且 `--kinds` 只在浏览器走查路径生效（`:25` 定义、`:242` 使用），在 `--mode=astar` 路径**不参与过滤**。后果：`--mode=astar --kinds=mycelia` 退出 0 但结果集里没有 m2 —— 极易被误读成「m2 通过」。本轮 m2 结论因此改由自建探针给出。

直接证据（本轮实测，可复核）：`test\artifacts\round-2026-12-06\D\logs\astar-mycelia.stdout.log` 的末段与 `astar-jovian.stdout.log` **逐字相同**（同样输出 `aurelian/a1`、`aurelian/a2`、`jovian/j2 reachable=true pathLen=84.8`、`jovian/j3 expandedNodes=10800`），没有任何 mycelia 行——参数被静默忽略。建议 F 域把 `TARGETS` 扩到全段，或在 astar 路径接上 `--kinds` 过滤并打印实际评估集（另建议在结果里显式打印 `evaluated: [...]` 名单，避免静默空跑）。

### 2.6 O8 十二锚点（复现）

12 点全部：该格空气(id 0)、正下方空气(id 0)、3×3×3 邻域实心计数 0；与上一轮 `test\artifacts\round-2026-12-05\D\backup\natural-trail-new\floating-evidence.json` 逐条一致。站点分布：citadel ×3、obelisk ×3、parthenon ×3、windmills ×3（全部属 fantasy）。

- 同 HEAD 结构审计（历史复用，`logs/08-structures-fantasy.out.log`）：citadel `float=28`、obelisk `float=4`、parthenon `float=4`、windmills `float=4`。注意这是**结构级悬空列计数**，不是这 12 个锚点本身，两套口径不要混用。
- 定性（维持 FND-D-005）：仍需人工结合站点截图判断「设计悬浮装饰件」还是「脱支撑碎段」；**定性前不改几何**。

---

## 3. D-2　aurelian a1/a2 可达性归因（本轮最重要的结论）

完整表格见 `docs/round-2026-12-06/D/sections/02-aurelian.md`。站点 `(-702,1066)`、`sd=-31914192`、`cy=338`、`RR=130`（本轮复刻实测，与上轮一致）。

### 3.1 真实步面（实测）

v41 的可站立步行层统一落在**世界 y=358**（地板实心层 357，上方净空 42 格）；甲板 annulus、连廊中段、城邦 disc 平台同层。

| 位置 | r | (x,z) | 步面 y | 实心层 | 净宽 |
|---|---|---|---|---|---|
| 甲板 annulus 内缘 | 124 | (-578,1066) | 358 | 357 | 9/9 |
| 甲板 annulus 外缘 | 137 | (-565,1066) | 358 | 357 | 9/9 |
| 城邦平台侧 | 140 / 143 | (-562,1066) / (-559,1066) | 358 | 357 | 9/9 |
| a1 内半段（r=111…123） | 111–123 | — | 324/341/375/397 或带内无步面 | 内环晶簇、填实壁、斜坡壳 | — |

读数要点：**r=111…123 根本不是步行面**（被内环晶簇/填实壁/斜坡壳占据），这也是历史锚点落错的根源。

### 3.2 离线 A*（实测）

| 用例 | 起点 | 终点 | walkable | 探索节点 |
|---|---|---|---|---|
| real a1 甲板→连廊口 | (-581,358,1078) | (-576,358,1078) | **可达** | 6 |
| real a2 连廊口→平台 | (-576,358,1078) | (-571,358,1079) | **可达** | 9 |
| real 全程 | (-581,358,1078) | (-571,358,1079) | **可达** | 17 |
| real ang0 名义径向线 | (-578,358,1066) | (-562,358,1066) | **可达** | 17 |
| hist a1（官方引擎，锚点解析后入搜） | (-594,311,1063) | (-579,366,1063) | **不可达** | 15552 |
| hist a2（官方引擎） | (-594,311,1069) | (-575,358,1055) | **不可达** | 19000 |

- 四条真实步面 A* 全部 0 升降、0 跳跃，路径 5–16 格，耗时 0.21–1.43 ms（`aurelian/diag-aurelian-d2-astar.json`）。
- 官方引擎 `node tools/civ_walk.mjs --mode=astar`（退出 0，2687.9 ms）复跑历史锚点，15552 / 19000 / 高差 54 / 46 与上一轮 `civ-astar-dry-post.log` 及 F1 逐项一致（`aurelian/civ-walk-astar.log`）。

### 3.3 错在哪（实测）

| 锚点 | r | 实心层 | 材质 | 所在表面 | 是否步面 |
|---|---|---|---|---|---|
| a1 起 `(-594,311,1063)` | 108.0 | 298..310 | QUARTZ(34) | 内环结构壁/晶簇顶面 | 否 |
| a1 终 `(-579,366,1063)` | 123.0 | 350..365 | QUARTZ(34)/GLOWSTONE(13) | 城邦塔冠/穹顶薄壳 | 否 |
| a2 终 `(-575,358,1055)` | 127.5 | 357 | IRON_BLOCK(31) | 与甲板同一 358 步行层 | **是** |

结论：a1 两端都落在装饰壳体上；a2 的终点本来就对，卡住它的仍是起点侧的壁面锚点。

> **警告（必须传达给后续执行方）**：`tools/civ_walk.mjs` 的离线 A* 在不可达时自动打印 `minRepair` 建议——本轮实测 a2 给出 `start (-575,312,1055) → end (-575,358,1055)`、`estimatedBlocks=138`，j3 给出 `96`。这些建议是**从错误锚点直接推出来的**（a2 那条相当于从内环壁顶 y=312 硬修一条 46 格高、138 块的坡道）。照抄施工会把装饰壳体与步面焊死，属于「修复制造新缺陷」。**在任何施工前必须先按 §3.1 把 waypoint 解析到真实步面**，再让引擎重算 `minRepair`（此时 a1/a2 应直接判可达、不产生建议）。


### 3.4 甲板碎化（实测，次级线索）

- 全带（y=280…420）：2334 个可站立分量（上轮 2324，差异来自本轮额外排除水/岩浆）；最大分量 10157 格，位于 r=149…200 的环外鳍/碎块区；甲板起点落在 **#52 分量（155 格）**，不在最大分量内。
- 甲板步面带（y=355…360，r=115…145）：**78 个短弧分量**，最大仅 43 格 → annulus 沿环向确实被切碎，但**径向是通的**。
- 判定边界：环向碎化是否让物理 walker 走不动、有没有 1 格宽卡位，**离线 A*（容差上跳 1 格、对角可穿）复现不了**，留物理回放（`aurelian/diag-aurelian-components-d2.json`）。产物：`aurelian/diag-aurelian-components-d2.json`。

### 3.5 归因与对下一轮的含义

**判定：a1/a2 的「不可达」以历史锚点落位偏差为主因；v41 当前几何下未取得径向桥面真不通的体素证据。** 按本轮规则（真实步面可达 ⇒ 归因锚点），FND-D-002 的「真缺陷候选」应在下一轮总报告里降级为**取证口径缺陷**，并同步修正 `tools/civ_walk.mjs:59-63` 的 a1/a2 waypoint（把 `r=111` 的内环壁起点改成 `r≈124` 的甲板面，y 用 358 层解析值）——这是工具修正，不是几何修改，不需要升版本。

同时保留两条未闭合项：①环向 78 段碎化是否影响物理走动；②F1 记录的「被竖向墙面卡住、原地踏步」需要在物理回放里定位到具体卡口。二者都要浏览器窗口。

---

## 4. D-3　`WORLDGEN_VERSION` 41→42 协议核对（未实施）

完整清单见 `docs/round-2026-12-06/D/sections/03-v42-and-ledger.md`（41 条爆炸半径、17 步落地、7 条回滚）。

### 4.1 关键机制（带 file:line）

- 版本号进缓存键：`src/cache.ts:204` 拼 `mc${CACHE_FORMAT}:${family}-v${WORLDGEN_VERSION}:${seed}:`，最终键 `mc2:<family>-v41:<seed>:<cx>:<cz>`。
- 升版本即整体失效：`initCache`（`src/cache.ts:199-229`）启动先 `sweepStale`（`:221`），后者凡不以当前前缀开头的键一律 `delete`（`src/cache.ts:29-50`，删除在 `:37,42`），**不迁移**。
- 格式代际与生成器版本分离：`CACHE_FORMAT=2`（`src/cache.ts:57`）不随 `WORLDGEN_VERSION` 抬。
- 存档不按版本分槽：`SLOT_NAME` 固定（`src/save.ts:46-47`），版本写进 `worldStyle`（`:276`）；同家族旧版本放行（`:56-69`），跨家族与未来版本拒绝。
- 对本轮 P0 的影响：纯 Node 探针在 `indexedDB === undefined` 时直接跳过缓存（`src/cache.ts:206`），census/count/bbox/audit 的可复算性不依赖 IDB；但**升版本会改源码快照 → `tools/offline_run.mjs:222-230` 的步骤指纹失效 → 上一轮 PASS 条目不再 `REUSED`**，v42 必须整批重跑。

### 4.2 爆炸半径（41 条）

A 必须跟着升 15 条（`src/config.ts:50` 定义、cache 命名空间、parity 结果字段、断言字面量等）／B 硬编码字面量断言 6 条（不升就挂）／C 必须保留不升的历史基线 11 条（`tools/parity_baseline.json`、v40/v41 快照、R97 记录）／D 无关数字 9 条。完整逐条见 `sections/03-v42-and-ledger.md` §D-3.1。

### 4.3 落地步骤与耗时

17 步，从「改 `src/config.ts:50`」到「物理回放闭环」。有 steps.csv 历史基准的 Node 安全步骤 9 条合计 **205.31 s ≈ 3 分 25 秒**（历史基准，非本轮实测）；最重的是 r2048 计数 `wonder_civ_count` 130.12 s。无历史基准、未计入：parity 基线另存/自比对、两种子 bbox、O8 浏览器取证、A* 与物理回放。

### 4.4 触发条件（本轮不满足，故未动）

须**全部**满足：①浏览器物理回放证明「修前不通、修后可达」并留 onGround/vy/坐标序列 + 关键帧；②离线 A* 对照无旁溢（其余七族、自然结构、地形指纹不动）；③`node test/verify.mjs --node-only` 通过且 WASM 重建哈希一致；④v42 基线写新文件、v41 原样保留、`worldgenVersion=42` 门禁通过；⑤差异逐项归因；⑥不夹带 j2/j3/m2/O8/mansion/giza 等其他挂账。

本轮 a1/a2 已归因为锚点偏差，**连第①条的前提（修前不通）都还没被物理证据确认**，因此不触发、不升版本、不生成 v42 基线。

### 4.5 账本缺口接续

- 本轮实际通读补齐：`src/wonder_civ.ts` aurelian 823-955、mycelia 1121-1254、jovian 1534-1713；`src/wonder_r31_mansion.ts` 1-192（确认三层之间无梯/梯井，`178` 井顶被一楼楼板掩盖）；`src/wonder_r27_a.ts` 1-96（确认竖井 `62-63` 为 AIR 直落无踏步）；另补 `tools/civ_walk.mjs:22-30,438-443`、`tools/offline_run.mjs:68-144,222-230,246-250` 等。
- 未覆盖：`src/worldgen.ts` 74-1411、1511-1519、1630-2605；`src/wonder_civ.ts` 的 voidchoir / prism / titan / seraph / cloudreef 五族 build 段与基础原语群；`src/worldgen_wonders.ts` 11 段；`src/extworldgen.ts` 既有缺口；`tools/wonder_civ_count.mjs:61-191` 等。逐段见 §D-3.6.3。

---

## 5. D 域长测任务清单（供下一条离线指令直接采用）

耗时凡标「steps.csv」者为上一轮同 HEAD 的实测历史基准，非本轮实测；标「未知」者无历史基准。

| # | 任务 | CLI / 参数 | 预计耗时 | 磁盘 / 内存 | 依赖 | 成功判据 | 结果路径 | 中断恢复 |
|---|---|---|---|---|---|---|---|---|
| 1 | jovian 物理回放（j1/j2/j3） | `node tools/civ_walk.mjs --mode=segments --kinds=jovian` | 未知（上轮跑通未记时，建议按 1 族预留 10 min 量级） | 轨迹 JSON ~100 KB + 每段 3 张截图；内存未采集 | 浏览器 / WebGPU；端口 `CIV_PORT` 默认 8793；`dut_lock` 空闲 | 三段 `onGround/vy/坐标序列` 落盘，卡点截图可读；j2/j3 应重现「下落未落地」 | 默认写回 `test/artifacts/civ-design/walk-connectivity.json`（**先备份**）；另存 `test/artifacts/round-<date>/D/` | 脚本末尾一次写盘（`tools/civ_walk.mjs:429-430`），中途挂掉整份丢；按 `--kinds` 单族重跑 |
| 2 | mycelia 物理回放（m1/m2/m3） | `node tools/civ_walk.mjs --mode=segments --kinds=mycelia` | 未知 | 同上 | 同上 | m2 三态明确：桥中段是否被方块阻挡、是否净空不足 | 同上 | 同上 |
| 3 | aurelian 物理回放（a1/a2 闭环） | `node tools/civ_walk.mjs --mode=segments --kinds=aurelian`（**先把 waypoint 改到 y358 步面**） | 未知 | 同上 | 同上 | 从环甲板可站立面走到城邦平台；留起锚/中段/落点关键帧 | 同上 | 同上 |
| 4 | O8 九站 floating 取证 | `node tools/floating_cols_evidence.mjs`（无参数，seed 1337，九站 25 锚点硬编码 `:36-45`，端口 8792/8794） | 未知（上轮浏览器阶段整体跳过，**从未执行**） | `floating-evidence.json` ~42 KB + 截图 | 浏览器；端口避让 | 九站邻接读数 + 近景截图；12 空带可逐站定性 | `test/artifacts/structures-audit/natural-trail/`（本轮归档到 `D/evidence/`） | 重跑即可；探针不改源码 |
| 5 | 四档站点普查 | `node tools/wonder_site_census.mjs --radii=2048,4096,8192,16384 --seed=1337 --out=<json>` | 0.98 s（steps.csv） | 输出 ~30 KB | 纯 Node | 四行 `[census]`；v41 快照 5051/47、22024/148、81423/594、321893/2292 | `<--out>` | 先算后写（`:75-76`），无半写 |
| 6 | r2048 方块计数 | `node tools/wonder_civ_count.mjs --radius=2048 --min=100000 --seed=1337 --out=<json>` | 130.12 s（steps.csv） | 输出 ~19 KB | 纯 Node | `passed=true`；八族分项与普查闭合 | `<--out>` | 重跑；预留 ≥3 min |
| 7 | 八族 bbox（两种子） | `node tools/wonder_civ_bbox.mjs --seed=1337\|7777 --radius=2048 --out=<json>` | 未知 | 输出 ~10 KB | 纯 Node | 八族 `topClip=0/floorClip=0`，y∈1..486；seed7777 每族 ≥1 站 | `<--out>` | 重跑 |
| 8 | 结构实例审计（两世界） | `node tools/structure_instance_audit.mjs --world=fantasy\|natural --seed=1337 --out=<json>` | 34.35 s / 0.53 s（steps.csv） | 113 KB / 38 KB | 纯 Node | 每类 `[audit]` 行 + JSON 字段齐全，与 v41 逐类对账 | `<--out>` | 内存合并后写盘，重跑即覆盖 |
| 9 | 离线 A* 对照 | `node tools/civ_walk.mjs --mode=astar --dry` | 2.06 s（本轮实测，jovian） | 无落盘（`--dry`） | 纯 Node | 可达性/节点数与基线一致或差异可归因 | 日志 | 无副作用 |
| 10 | v42 基线另存 | `node tools/structure_parity_check.mjs test/artifacts/parity/parity-baseline-v42-fantasy.json` | 未知 | 基线 JSON | 纯 Node；**仅触发条件满足后** | `worldgenVersion=42`、五区 cols 各 5329 | 新文件；v41 原样保留 | 重跑覆盖草稿 |

内存需求一项统一说明：本轮未采任何堆峰值（未跑浏览器、未加计时器），**不要在报告里写成已测**；上一轮 steps.csv 无 OOM 记录，可作为「未触上限」的弱证据。

---

## 6. 8 小时内调度建议（D 域切片）

1. **先抢浏览器窗口的一个连跑批次**：任务 1+2+3（jovian → mycelia → aurelian），顺序按「已复现、价值确认」排，aurelian 放最后——因为它现在是「归因已完成、只差闭环」的状态，最不容易翻车。同窗口串行任务 4（O8 取证），避免二次抢锁。
2. **再跑 Node 批量**：任务 5→6→7→8，合计约 3 分钟，不与他域抢独占窗口，可并行在后台。
3. **只有任务 3 给出「修前不通」的物理证据**，才进入几何改动 + v42 全流程（Node 段 ~3.5 min，浏览器段另算）；否则维持 v41，把物理证据留作观测项。
4. **预算不足时的保留优先级**：① `walk-connectivity.pre/post.json`（F1 原件哈希锚点）② aurelian 真实步面 A* JSON（本轮推翻旧结论的核心证据）③ `d1-repro-probe.json`（j2/j3/m2 体素 + O8 12 点）④ census/count 的 v41 快照。

---

## 7. 未测清单（明确边界，避免被当已执行）

| 事项 | 状态 | 原因 |
|---|---|---|
| j2/j3/m2 物理三态 | 未测 | 主控独占计时窗口；本轮硬约束禁止浏览器/WebGPU/GPU/segments/all |
| aurelian 环向碎化的物理影响 | 未测 | 同上，离线 A* 复现不了物理 walker 行为 |
| O8 12 块的定性（悬浮装饰 vs 脱支撑） | 未测 | 需站点近景截图；上一轮浏览器阶段从未执行 |
| 14 项浏览器长测（IDB / 20 min 长跑 / 堆快照 / 24 格矩阵 / mn A-B） | 未执行（沿用上一轮记账） | 20261205 采集在 `02-browser-check` 后整体跳过 |
| 内存/堆峰值 | 未测 | 本轮未加计时/计内存 |

---

## 8. 本轮产物索引

| 产物 | 绝对路径 |
|---|---|
| 本报告 | `C:\Users\Saturn\Desktop\Minecraft Clone\docs\round-2026-12-06\D\findings.md` |
| 主控摘要（≤15 行） | `...\docs\round-2026-12-06\D\summary.md` |
| 复现判定小节 | `...\docs\round-2026-12-06\D\sections\01-repro.md` |
| aurelian 归因小节 | `...\docs\round-2026-12-06\D\sections\02-aurelian.md` |
| v42 协议与账本小节 | `...\docs\round-2026-12-06\D\sections\03-v42-and-ledger.md` |
| A* 日志 | `...\test\artifacts\round-2026-12-06\D\logs\astar-jovian.*`、`astar-mycelia.*` |
| 体素/O8 探针结果 | `...\test\artifacts\round-2026-12-06\D\data\d1-repro-probe.json`、`d1-line-scan.json` |
| aurelian 取证 | `...\test\artifacts\round-2026-12-06\D\aurelian\diag-aurelian-*.log\|.json` |
| 探针源码 | `...\test\artifacts\round-2026-12-06\D\probes\`（7 个） |
| 历史原件备份 | `...\test\artifacts\round-2026-12-06\D\backup\walk-connectivity.pre.json` / `.post.json` |
