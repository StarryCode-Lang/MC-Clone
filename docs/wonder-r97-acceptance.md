# 奇观世界 R97 八文明巨构验收

## 验收依据与范围

- 本报告以本地原始 JSON 为唯一计数依据，不使用旧报告、远端截图或云主机结果反推数字。
- R97 在当前本地工作树的 `src/wonder_civ.ts` 中升级了八类文明巨构的密度与尺度：主网格 `cell = 448`、云海礁网格 `cell = 224`、几何尺度 `1.28`、文明互斥半径 `320`、出生点净空 `720`。
- 计数工具仍按原口径重放结构 stamp；密度与尺度升级不是通过放宽统计边界实现的。
- 验收只覆盖奇观世界（`world=fantasy`）的程序化结构内容，不代表玩家手改后的存档，也不以渲染帧率作为计数依据。

## 原始 JSON 计数

计数产物：`docs/assets/wonder-r97/data/wonder-count-2048-r97-final.json`（seed=1337，radius=2048，minRequired=100000）。

2048 半径最终值：`uniqueNonNaturalBlocks = 76,752,262`、`independentStampBlocks = 77,446,724`、`civBlocks = 13,787,968`、`uniqueChunks = 64,048`、`sites = 5,048`、`civSites = 47`、`passed = true`。八类文明分项合计 47，与同半径站点普查一致。

### 独立构筑物普查

普查产物：`docs/assets/wonder-r97/data/wonder-site-census-r97-final.json`。每个报告的 `sites` 均等于其 58 个 `rows[].sites` 之和，`civSites` 均等于八类文明分项之和。

| 半径 | sites | civSites |
| --- | ---: | ---: |
| 2048 | 5,048 | 47 |
| 4096 | 22,022 | 148 |
| 8192 | 81,420 | 593 |
| 16384 | 321,887 | 2,289 |

八类文明分项：

| 类型 | 2048 | 4096 | 8192 | 16384 |
| --- | ---: | ---: | ---: | ---: |
| aurelian | 5 | 15 | 100 | 335 |
| voidchoir | 1 | 13 | 56 | 248 |
| mycelia | 5 | 16 | 57 | 222 |
| prism | 5 | 13 | 42 | 175 |
| titan | 5 | 7 | 30 | 123 |
| jovian | 2 | 7 | 24 | 104 |
| seraph | 1 | 5 | 28 | 112 |
| cloudreef | 23 | 72 | 256 | 970 |
| **合计** | **47** | **148** | **593** | **2,289** |

## 字段精确定义

- `sites`：结构中心通过筛选的实例数。对 `STRUCTURES` 中每个描述符，先按世界窗口 `[center ± (radius + d.ext)]` 反推 `floor((center ± (radius + d.ext)) / cell)` 枚举候选网格，再要求 `d.center(rx, rz)` 返回非空，且 `hypot(site.x - center.x, site.z - center.z) <= radius + d.ext`；枚举窗口与过滤阈值使用同一 reach，保证枚举集 ⊇ 入选集。它是“筛查后的结构实例数”，不是玩家到访数，也不保证整个结构包围盒都落在半径内。两个工具都用未取整的出生锚点 `(102.5, -50.5)` 做筛选；计数报告中的 `center` 另显示为取整后的 `(103, -51)`，不参与距离计算。
- `civSites`：上述 `sites` 中类型属于 `aurelian`、`voidchoir`、`mycelia`、`prism`、`titan`、`jovian`、`seraph`、`cloudreef` 的实例数之和。
- `uniqueNonNaturalBlocks`：在空白区块中按结构 stamp 顺序重放所有已筛查实例后，按 16×512×16 区块合并，统计值不为 0 的方块位置数。同一区块内跨类型、跨站点重叠只算一次；不含地形、空气、实体或宝箱内容。
- `independentStampBlocks`：每个已筛查实例单独 stamp 后统计的非空气方块数之和。不同实例之间不去重，因此与 `uniqueNonNaturalBlocks` 使用不同口径，不能互相替代。
- `rows`：`wonder_civ_count` 中按 `kind` 去重、每类一行的分项数组，包含 `sites`、`blocks` 与 `generated`（该类型入选实例中独立 stamp 后留下非空气方块的实例数），按 `blocks` 降序排列；`blocks` 是该类型的独立 stamp 量。站点普查的 `rows` 则列出每个结构描述符的 `{ kind, sites }`。本次 JSON 中两者均为 58 个不同类型，总数已与 `rows` 求和核对。
- `uniqueChunks`：至少与一个已筛查实例的 `[site.x ± ext, site.z ± ext]` 水平包围盒相交的区块数。它统计登记的重放任务区块，不保证每个区块最终都有非空气写入。
- `radius + ext` 边界：站点是否入选按“中心到普查圆心的水平欧氏距离 ≤ radius + 该类型 ext”判定；ext 仅参与站点筛选和区块任务包围盒，不把站点中心限制在 radius 内。枚举候选 cell 窗口同样按 `radius + d.ext` 展开；旧版只按 radius 展开，会漏掉环带 `(radius, radius + d.ext]` 内的站点，R97 历史 JSON 即受此缺陷影响。该口径不要求 `ext <= cell`：正确性只依赖枚举 reach 与过滤阈值相等，与 ext/cell 大小无关。实测 seraph 的 `cell=448`、`ext=474`（设计 ext 370 × 几何放大 1.28 后向上取整），属于 `ext > cell` 类型；加宽枚举窗口后仍被正确覆盖。
- `passed`：`uniqueNonNaturalBlocks >= minRequired` 的布尔结果；本次 `minRequired = 100000`。

复现命令：

```powershell
node tools/wonder_civ_count.mjs --radius=2048 --min=100000 --seed=1337 --out=test/artifacts/wonder-count-2048-r97-final.json
node tools/wonder_site_census.mjs --radii=2048,4096,8192,16384 --seed=1337 --out=test/artifacts/wonder-site-census-r97-final.json
```

## 八类近景实拍

截图均由 `test/civ_close_shot.mjs` 在本地 Chrome（Intel Iris Xe / Direct3D11）强制物化、重建网格并清空 dirty 组后拍摄；图片只证明视觉完整性，不作为 GPU 帧率结论。完整元数据见 `test/artifacts/wonder-civ/audit.json`。

| 文明 | 巨构 | 截图 |
|---|---|---|
| aurelian | 极光圣环 / 戴森环 + 太阳晶核 | ![aurelian](assets/wonder-r97/aurelian-close.png) |
| voidchoir | 虚空圣咏 / 倒悬黑曜大教堂 | ![voidchoir](assets/wonder-r97/voidchoir-close.png) |
| mycelia | 菌丝王朝 / 巨型菌盖梯田 | ![mycelia](assets/wonder-r97/mycelia-close.png) |
| prism | 棱镜档案 / 晶柱阵列 + 档案立方 | ![prism](assets/wonder-r97/prism-close.png) |
| titan | 泰坦锻炉 / 行星发动机 | ![titan](assets/wonder-r97/titan-close.png) |
| jovian | 朱庇特云宫 / 三层云环 + 天梯 | ![jovian](assets/wonder-r97/jovian-close.png) |
| seraph | 炽天使座 / 巨像 + 翼 | ![seraph](assets/wonder-r97/seraph-close.png) |
| cloudreef | 云海礁 / 三叠云甲板 | ![cloudreef](assets/wonder-r97/cloudreef-close.png) |

## 写实光影与性能

三档画质已完成真实浏览器功能回归：1280×720、2560×1440 及触屏共 79/79 项通过，`consoleErrors=0`、`shaderDiagnostics=0`，renderer 为 Intel Iris Xe 硬件 GPU。原始报告见 `docs/assets/wonder-r97/data/visual-quality-browser-report.json`。

2K 性能数据与边界见 `docs/visual-quality-performance.md`：本轮 headless 会话 p50 为 12.4–13.1ms，不能证明 2K@90 包线；三档 p50 差异小于 0.7ms，高速飞行的 p90 双周期帧是主要缺口。电影档使用 GTAO 接触阴影与 SSR 近似反射，未启用几何阴影贴图，也未宣称硬件光追。

## 验收边界

- 旧版站点计数及旧外链图片结论已移除，不作为 R97 证据。
- 2048 方块计数来自完整退出并落盘的 JSON；中断运行与旧版数字不构成验收证据。
- 4096/8192/16384 的本地 JSON 只提供站点普查，不提供这些半径的 `uniqueNonNaturalBlocks`、`uniqueChunks` 或 `passed`，不得据 2048 结果外推。
- 本报告不宣称远端或云主机复算通过；所有数字均来自本地原始 JSON。

## 附记：v41 复跑与本报告的关系（2026-12-05）

- 本报告正文的 R97 计数、字段定义（含 `radius + ext` 枚举/过滤同 reach 口径、`ext > cell` 正确性只依赖枚举 reach 与阈值相等）与验收边界，均为 **R97 只读基线**，不随 v41 源码复跑结果回改；两份历史 JSON 哈希已复核未变。
- v41 源码在新 reach 口径下的复跑结果（sites 5,051 / generatedInstances 5,051 / uniqueNonNaturalBlocks 103,695,735，及四档站点、八类增量）另见 `test/artifacts/regression/` 与 `test/artifacts/acceptance-matrix.md` §C，不作为本 R97 报告的验收数字。
- 枚举规则与 `ext > cell` 更正维持本报告「字段精确定义」一节原文：正确性只依赖枚举 reach 与过滤阈值相等，与 `ext/cell` 大小无关。
