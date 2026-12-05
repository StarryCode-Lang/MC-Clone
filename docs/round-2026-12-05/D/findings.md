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

## FND-D-002　aurelian a1 / a2 径向连廊：设计契约为地面可走，v41 未兑现（真缺陷候选，第二轮复核）

- **位置**：aurelian 文明，段 a1/a2；a1 最近未达点 `(-579,312,1063)` 高差 54，a2 最近未达点 `(-575,312,1055)` 高差 46；净宽 9/9；生成侧 `src/wonder_civ.ts:831-965`。
- **定性（第二轮，详见 `D/aurelian-route.md` §1）**：walkDeck 环形步道（桥面 + 内外护栏立柱 + 顶扶手环）与 walkway 径向连廊（3 宽桥面 + 双侧灯柱）是步行原语；源码注释「环与 16 座城邦真连通，步道可站立可走」「径向连通到城邦平台，3 宽可走进去」，设计表 `civ_walk.mjs` 标 `expect: walkable`。对照纯装饰段在表内显式标注壳体/立柱/拱环。**结论：设计契约属地面可走，不是飞行观赏段；v41 未兑现契约，属实现缺陷候选。**
- **第二轮离线复核**：
  - 站点 `(-702,1066)`，cy=338、RR=130；离线体素 A* 甲板→城邦平台 7 个采样城全部可达（修前/修复稿对照数值一致），说明甲板↔城邦段桥面在 v41 已局部连通。
  - 历史锚点复核：a1 起点 `(-594,311,1063)` 实心层 298..310，落在内环结构壁/晶簇表面，非甲板面；终点 `(-579,366,1063)` 落塔冠薄壳，非 disc 平台面；a2 同类。F1「被竖向墙面卡住、原地踏步」的具体卡点（环管内侧 / 城邦楼壳 / 连廊口净空）离线 A* 不能复现，需浏览器物理回放定位。
  - 分量洪泛显示环甲板可站立面存在碎化（站点周边 2324 个分量，甲板 annulus 未形成单一大分量），线索待复核。
- **条件**：fantasy / seed 1337；用历史锚点复跑离线 A*（`D/civ-astar-dry-post.log`）：a1 探索 15,552 不可达、a2 探索 19,000 不可达，与 F1 一致；该不可达与锚点落位偏差相关，不能单独作为桥面断裂证据。
- **影响**：环甲板通往城邦平台的两条径向路径在自动 walker 下未闭环；物理三态本轮因设备锁被 C 持有（ttl 5400s）未回放。
- **复现**：`node tools/civ_walk.mjs --mode=astar --dry`；探针 `D/probes/diag_aurelian_astar.mjs`、`diag_aurelian_components.mjs`；日志 `D/diag-aurelian-astar-pre.log`、`diag-aurelian-astar-post.log`、`diag-aurelian-components.log`；历史 F1 对照 `test\artifacts\civ-design\walk-connectivity.json`（原件未覆盖）。
- **最小修复（候选，未落地）**：`wonder_civ.ts` 拟新增 `walkRamp`（3 宽坡道桥面 + 双侧立柱 + 顶扶手），城邦循环入口连廊两端搭接进环甲板与城邦平台；草案见 `aurelian-route.md` §5。落地前需物理回放确认修前不通、修后可达；若卡点在登板处（内环壁→甲板面缺坡道/台阶），另补登坡道并并入同一波次。
- **回归（条件触发）**：物理回放闭环后递增 WORLDGEN_VERSION 41→42；parity 基线另存 v42 新文件（旧 v41 保留）；重跑 r2048 计数、四档普查、八族 bbox、wonder_civ_count，逐项归因到 aurelian 几何改动、无旁溢。详见 `aurelian-route.md` §4。
- **分类**：真缺陷候选（设计可走契约；缺陷卡点待物理回放定位，本轮未改生成源码、未递增版本）。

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

- 第二轮（aurelian 专项）：D 域生成源码相对 HEAD **零改动**；诊断稿加固已回退，未递增 WORLDGEN_VERSION，未生成 v42 基线。定性与证据链见 `D/aurelian-route.md`。
- 提交前复核：D 路径 `git status` 边界（不带入他域在途脏文件）；历史产物哈希未变；R97 原件未触碰。
- 未决决策项：FND-D-001/002/003/004 是否重修几何；FND-D-005 人工定性；FND-D-008/009 可达性取舍；FND-D-011 总量口径。动几何须递增 WORLDGEN_VERSION 并重跑 parity/bbox/普查/计数/录像。
- 其余候选修复代价（版本号/基线重跑范围/影响面）汇总见 `aurelian-route.md` §7。
