# D 域 Findings（round-2026-12-05）

- 基准 HEAD：`9f2ec0f7`；WORLDGEN_VERSION=41；CACHE_FORMAT=2；本轮 D 域源码仅 `src/worldgen.ts` 两处纯注释修正（见末节「本轮源码改动」），无生成逻辑变更。
- 分类口径：**真缺陷候选**（代码声明可走、当前几何/物理未闭环）/ **设计缺口**（功能存在但可达性/交互不完整，需产品决策）/ **证据覆盖**（取证侧限制，非游戏缺陷）/ **工具缺口**（探针或口径不足）/ **正向验收**（复核通过项）。
- 所有产物路径相对于 `C:\Users\Saturn\Desktop\Minecraft Clone\`；下文证据路径均为绝对目录。
- 换装口径：本轮观察世界为 natural / fantasy；`src/blocks.ts:2460-2475` 的下界/末地 ID 换装不影响本轮外观判定。

---

## FND-D-001　jovian j2 斜梯→上环步道物理不通（真缺陷候选）

- **位置**：jovian 文明，段 j2；锚点起 `(-999,369,735)`、终 `(-1017,371,735)`；生成侧 `src/wonder_civ.ts:1540-1722`。
- **条件**：fantasy / seed 1337；A* 网格规划可达（83 格 / 长 84.8 / 最大上升 1 / 下落 0 / 跳 2），但真实物理步不闭环。
- **影响**：玩家从中环经斜梯登不上上环；末帧悬空坠落约 63 格（y369→307.64），落点未在闭环平台上。
- **复现**：`node tools/civ_walk.mjs --mode=segments --kinds=jovian`（退出 0）；日志 `test\artifacts\round-2026-12-05\D\civ-walk-jovian-replay.log`；轨迹 `test\artifacts\round-2026-12-05\D\backup\walk-connectivity.jovian-replay.json`；卡点截图 `test\artifacts\round-2026-12-05\D\evidence\jovian-replay\jovian-j2-*.png`（start/end/stuck 共 3 张）。离线 A* 干跑：`node tools/civ_walk.mjs --mode=astar --dry`，日志 `D\civ-astar-dry.log`。
- **最小修复（候选，待决策）**：核对斜梯顶端与上环步道的搭接：补 1–2 格过渡平台或下调斜梯坡度，使物理步落脚面连续；若该段本就设计为装饰连接，则在连通声明中降级为设计不连。
- **回归**：重跑 jovian 三段物理回放；重跑 parity 五区与 r2048 计数；若改动几何必须递增 WORLDGEN_VERSION 并重跑 bbox/普查/录像基线。
- **分类**：真缺陷候选（A* 可达 ≠ 物理可走，本轮状态由「待回放」升级为「物理不通」）。

## FND-D-002　aurelian a1 / a2 径向连廊 A* 不可达（真缺陷候选）

- **位置**：aurelian 文明，段 a1/a2；a1 最近未达点 `(-579,312,1063)` 高差 54，a2 最近未达点 `(-575,312,1055)` 高差 46；净宽 9/9；生成侧 `src/wonder_civ.ts:831-965`。
- **条件**：fantasy / seed 1337；代码声明径向连廊可走，离线 A* 探索 15,552 / 19,000 节点均未连通。
- **影响**：环甲板通往城邦平台的两条径向路径步行不可达；本轮未做物理回放，结论基于网格 A*。
- **复现**：`node tools/civ_walk.mjs --mode=astar --dry`（退出 0），`D\civ-astar-dry.log`；历史 F1 对照 `test\artifacts\civ-design\walk-connectivity.json`（历史原件，哈希见 o1-o8.md 末节）。
- **最小修复（候选）**：检查连廊中段立柱/缺口是否留了可落脚面；补连续走道或拆除悬空段装饰；若连廊为视觉装饰则改声明。
- **回归**：A* 复跑两节点连通；物理回放补闭环；parity/计数回归同 FND-D-001。
- **分类**：真缺陷候选（网格不可达；物理三态未本轮复核）。

## FND-D-003　jovian j3 上环→中央天梯不可达且物理不通（真缺陷候选）

- **位置**：jovian 文明，段 j3；锚点起 `(-1017,371,747)`、终 `(-1056,403,738)`；A* 最近未达点 `(-1056,371,738)` 高差 32。
- **条件**：fantasy / seed 1337；A* 探索 10,800 节点未连通；物理回放末帧 `(-1030.70,369.31,743.64)`，悬空 vy=-10.13，距终点 25.92。
- **影响**：上环步道无法抵达中央十字天梯；网格与物理双侧未闭环。
- **复现**：同 FND-D-001 命令与日志；卡点截图 `D\evidence\jovian-replay\jovian-j3-*.png`。
- **最小修复（候选）**：中央天梯根部与上环之间补径向走道/斜梯；核对天梯净空与起跳高度。
- **回归**：jovian 三段回放；A* 复跑；生成指纹回归同前。
- **分类**：真缺陷候选。

## FND-D-004　mycelia m2 菌丝桥中段受阻（真缺陷候选，沿用 F1）

- **位置**：mycelia 文明，段 m2；菌柄基座→菌丝桥中点；受阻点 `(1192.7,423.0,733.7)`，高差 2，净宽 17/17；生成侧 `src/wonder_civ.ts:1127-1263`。
- **条件**：fantasy / seed 1337；F1 网格判定受阻；本轮未重放物理步。
- **影响**：中央菌柄到卫星菌盖的桥中段有阻挡，步行不可闭环。
- **复现**：历史证据 `test\artifacts\civ-design\walk-connectivity.json`（m2 行）；本轮未新增该段回放。
- **最小修复（候选）**：清除桥中段阻挡方块或拓宽桥面净空；核对菌盖底板与桥面搭接高度。
- **回归**：补 m2 物理回放；A* 复跑；生成指纹回归同前。
- **分类**：真缺陷候选（证据为历史 F1 闭环，本轮维持状态）。

## FND-D-005　O8 十二块高空空带锚点在当前源码下仍为空气（待人工定性）

- **位置**：九站中四站 12 锚点——citadel `(-608,70,-543)(-602,70,-543)(-596,70,-543)`；obelisk `(-1138,110,-1896)(-1074,77,-1896)(-1068,77,-1902)`；parthenon `(1651,101,-1725)(1677,101,-1723)(1645,101,-1645)`；windmills `(2151,187,-1111)(2075,109,-1088)(2075,97,-1001)`。
- **条件**：本轮浏览器重放时 solidCount=0、下方邻接为空气；世界：trailRuins 属 natural，其余站属 fantasy。
- **影响**：历史挂账时怀疑「未提交 worldgen 改动导致坐标/层位漂移」；当前 D 域工作区相对 HEAD 零改动、parity/计数/bbox 与 v41 验收一致，**漂移假设不成立**——12 块是当前生成输出的真实状态。
- **复现**：`node tools/floating_cols_evidence.mjs`（退出 0）；新证据 `test\artifacts\round-2026-12-05\D\backup\natural-trail-new\floating-evidence.json` 及截图；历史对照 `test\artifacts\structures-audit\natural-trail\floating-evidence.json`（原件未覆盖，哈希见 o1-o8.md）。
- **最小修复**：先人工逐站定性——是设计悬浮装饰件（垂链/檐口/悬垂灯具）还是脱支撑碎段；后者再回补支撑列或删除碎片。定性前不改几何。
- **回归**：定性后若动生成器，递增 WORLDGEN_VERSION 并重跑 O8 九站取证；parity 基线重对。
- **分类**：待人工定性（候选缺陷 vs 设计悬浮）；不归属换装误判（本轮无 nether/end 会话）。

## FND-D-006　titan 本轮采样实例与 E1 bbox 样本不同站，远景机位遮挡（证据覆盖）

- **位置**：titan 文明；本轮探针实例 `(-180,709)`，E1 v41 bbox 样本 `(730,280)`。
- **条件**：探针取 r2048 内最近原点实例；两站同 seed 不同站点。
- **影响**：本轮截图不能与 E1 体量 bbox 直接按同一站点比对；`titan-far/mid.png` 目标占比低、轮廓弱。
- **复现**：`D\wonder-civ-bbox.json`（seed1337 limit1）；`D\shots\titan-far.png` / `titan-mid.png` / `titan-close.png`；清单 `D\shots\shots-manifest.json`。
- **最小修复（取证侧）**：后续探针支持按站点坐标锚定机位，复采 E1 同站；远景方位避让背景巨行星（避让规则见 FND-D-010 关联项）。
- **回归**：同站 far/mid/close 三镜头与 v41 bbox 样本坐标对齐核对。
- **分类**：证据覆盖（采样选择 + 机位遮挡），非生成缺陷。

## FND-D-007　cloudreef / seraph 远景剪影证据弱（证据覆盖）

- **位置**：cloudreef 站点 `(128,-738)`；seraph 站点 `(-1137,-1137)`。
- **条件**：cloudreef footprint 151×151、体量为八族最小，far/mid 机位目标占比低；seraph 展开翼片在 far 镜头被背景气态巨行星遮挡，`seraph-far.png` 仅见金色碎片。
- **影响**：远景剪影与轮廓完整性本轮不能有效评判；中近景有限可读。
- **复现**：`D\shots\cloudreef-far.png` / `cloudreef-mid.png`；`D\shots\seraph-far.png` / `seraph-mid.png`；`D\wonder-civ-bbox.json` bbox 行。
- **最小修复（取证侧）**：补近景环绕机位；背景行星避让规则纳入机位选择；夜景/背光镜头另行采集。
- **分类**：证据覆盖。

## FND-D-008　绿林府邸三层之间无竖向通道（设计缺口）

- **位置**：mansion（自然族例），`src/wonder_r31_mansion.ts`；审计行 `D\instance-fantasy-1337.json` 中 mansion 因族例归属 natural 表（`D\instance-natural-1337.json`）。
- **条件**：外部三层主体+侧翼+坡顶；室内隔墙房间+地下室；每层宝箱可交互；但层与层之间无楼梯/梯子/梯井。
- **影响**：上层房间与地下室步行不可达；宝箱交互可达性受限。
- **复现**：审计 JSON 中 mansion 行（entry/block 计数）；源码通读 `src/wonder_r31_mansion.ts` 全段。
- **最小修复（候选，待决策）**：在一二层、一二层与地下室之间补竖向梯（木梯或楼梯间），对齐门洞口净宽；若定位为外观壳建筑，则在说明中明确不可进入多层。
- **回归**：补 mansion 室内 A* 连通探针；natural worldgen 指纹回归。
- **分类**：设计缺口（可达性）。

## FND-D-009　giza 墓室入口为竖向竖井、无踏步（设计缺口）

- **位置**：giza 大金字塔，`src/wonder_r27_a.ts:27-67`；审计行 `D\instance-fantasy-1337.json`（giza：537,977 块，reach 154×150，y1..141，sealed=skipped-large）。
- **条件**：地下中央大厅 + 四向甬道侧墓室；侧墓室宝箱/烛台；通往墓室仅地表 2×2 竖井竖向落井，无踏步台阶。
- **影响**：下行可落井，上行无台阶扶手路径；玩家难以自主返回地面。
- **复现**：源码段通读；审计 JSON giza 行；历史 O8 对照含 giza 3 块邻接残留（`D\backup\natural-trail-new\floating-evidence.json`）。
- **最小修复（候选）**：竖井内壁补踏步台阶或引入梯子；核对竖井净宽与上行跳高（JUMP_V=9.2 / GRAVITY=32，跳高 1.3225 格）。
- **回归**：giza 室内下行/上行双向 A* 连通；生成指纹回归。
- **分类**：设计缺口（可达性）。

## FND-D-010　探针 renderer.info 渲染计数读取为 0（工具缺口）

- **位置**：本轮截图探针 `test\artifacts\round-2026-12-05\D\probes\d_shots.mjs`；取数路径未拿到 `renderer.info.render.triangles / drawCalls`。
- **条件**：24 张镜头 tri/drawCalls 均采集为 0；截图画面与相机位采集正常。
- **影响**：本轮证据不附面数/绘制调用数；不影响生成产物判定。
- **复现**：`D\d-shots.log`；`D\shots\shots-manifest.json`（计数字段为 0）。
- **最小修复（建议，renderer/main 域）**：探针经 harness 句柄取 renderer 实例后读取 `info.render`；属共享文件接线，D 侧只提 change-request。
- **回归**：修复后重跑 24 镜头，tri/drawCalls 非零且与场景体量量级一致。
- **分类**：工具缺口（renderer 域建议；本轮未改共享文件）。

## FND-D-011　四类世界（natural/fantasy/nether/end）方块总量口径缺口（口径待定）

- **位置**：现存计数探针只覆盖 fantasy 文明/巨构；`tools/` 下无四世界总量统计脚本。
- **条件**：O5 挂账：先定口径再统计。本轮已复核 fantasy r2048 计数（sites 5051 / civSites 47 / civBlocks 33,042,443，见 `D\wonder-count-r2048.json`）；natural/nether/end 总量未跑。
- **影响**：无法回答「四类世界各生成多少方块、结构方块占比」的基线问题。
- **复现**：`D\wonder-count-r2048.json` / `.log`；四档普查 `D\wonder-site-census.json`（2048/4096/8192/16384：civSites 47/148/594/2292）。
- **最小修复（待主控）**：先定义总量口径（自然地形块 / 结构块 / 会话换装后语义块；是否含未加载区块），再扩脚本；D 不擅自扩统计面。
- **分类**：口径待定（归属主控决策）。

## FND-D-012　八文明 bbox 无顶/底裁剪，两种子均可发现（正向验收）

- **位置**：八族 seed1337 bbox 样本 + seed7777 离线核对。
- **条件**：seed1337 八族 topClip/floorClip 全 0；y 区间均落在 1..486 内；seed7777 r2048 内八族站点数 4/1/5/4/1/2/1/13，均 ≥1，无站点缺失。
- **影响**：当前几何未触世界顶/底板；换种子后文明可被选址算法发现。
- **复现**：`D\wonder-civ-bbox.json`、`D\wonder-civ-bbox-seed7777.json` 及对应 `.log`；普查 `D\wonder-site-census.json`。
- **备注**：prism capHit=1800、jovian capHit=169,344 为拟合前原始越界计数，经 bbox 拟合映射吸收，最终 topClip=0，口径见 `tools/wonder_civ_bbox.mjs:120-150`。
- **分类**：正向验收。

---

## 本轮源码改动（D 域）

| 文件 | 改动 | 性质 |
|---|---|---|
| `src/worldgen.ts:61-66`、`69-71` | 两条过时注释：旧「initCache 命名空间只有 natural/fantasy 二值 / fantasy-v29 命名空间」改为现状「世界家族 4 分支 + WORLDGEN_VERSION 41 + 种子，键形如 `mc2:nether-v41:1337:7:9`，CACHE_FORMAT=2，sweepStale 整体失效不迁移；FANTASY 标志位仅复用为非自然系门控」 | 纯注释，不改行为；生成指纹与 parity 基线不变 |

- 提交前复核：D 路径 `git status` 边界（不带入 A/E 域脏文件）；历史产物哈希未变；R97 原件未触碰。
- 未决决策项：FND-D-001/002/003/004 是否重修几何；FND-D-005 人工定性；FND-D-008/009 可达性取舍；FND-D-011 总量口径。动几何须递增 WORLDGEN_VERSION 并重跑 parity/bbox/普查/计数/录像。
