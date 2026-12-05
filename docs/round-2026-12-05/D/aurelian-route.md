# aurelian a1/a2 路线定性与几何闭环记录（round-2026-12-05，D 域）

- 基准 HEAD：`9f2ec0f7a9ca1f731f6bfc3b8fcd3e3b423aa088`；WORLDGEN_VERSION=41；CACHE_FORMAT=2。
- 本轮范围：**只针对 aurelian 文明**；j2/j3/m2/O8 十二空带/mansion 竖向/mansion·giza 可达性本轮一律不动，处置见 §9。
- 设备约束：本轮执行时 `node tools/dut_lock.mjs status` 显示 **HELD**（owner=C，purpose=C 域渲染取证 + bundle GPU/CPU 时间，ttl 5400s）。按约束未抢浏览器，物理回放延后；本轮离线部分（源码定性、体素 A* 对照、分量洪泛、锚点复核）全部在 Node 内完成。
- 换装口径：本轮观察世界为 natural / fantasy；`src/blocks.ts:2460-2475` 的下界/末地 u8 ID 换装不参与本轮外观与悬空判定。

---

## 1. 定性：a1/a2 在设计上是「飞行到达/观赏」还是「地面可走」

### 1.1 判据

按任务要求，定性只依据现有代码与注释契约：谁 stamp 了这条路径、有没有为步行服务的构件（桥面/台阶/坡道/护栏/扶手）；纯视觉件在设计表（`tools/civ_walk.mjs` CHANNELS）中应显式标注为壳体/立柱/拱环/缆索。

### 1.2 契约证据表

| 证据 | 位置 | 内容 | 指向 |
|---|---|---|---|
| 环形步道原语 `walkDeck` | `src/wonder_civ.ts:572-584` | 环形 annulus 桥面 + 内外侧护栏立柱（y+1/y+2）+ 顶部扶手环（y+2 annulus）；构件同时服务站立与防护 | 步行面 |
| 直连步道原语 `walkway` | `src/wonder_civ.ts:587-602` | 2w+1 宽实体桥面 + 双侧灯柱；注释「A→B 可走可进」 | 步行面 |
| 城邦循环注释 | `src/wonder_civ.ts:868`（v41 行号） | 「连续环上步道：环与 16 座城邦真连通，步道可站立可走」 | 步行契约 |
| 入口连廊注释 | `src/wonder_civ.ts:862`（v41 行号） | 「街道入口：环上步道径向连通到城邦平台，3 宽可走进去」 | 步行契约 |
| 设计通道表 | `tools/civ_walk.mjs:56-60` | aurelian 通道 `expect: walkable`，链路标注 `walkDeck 环形步道 → walkway 径向入口连廊` | 步行契约 |
| 对照：纯装饰段 | 同表其他文明 | 壳体/立柱/torus 拱环/垂链在表内显式标注「无声明步道/结构件」，不出现桥面与扶手构件 | 装饰段有显式标注惯例 |

### 1.3 定性结论

**a1/a2 在设计契约上属于「地面可走」路线**，不是飞行观赏段：
- 环甲板（walkDeck）与径向入口连廊（walkway）是带桥面、立柱、扶手/灯柱的步行原语；源码注释与 `civ_walk.mjs` 设计表两处都声明可站立、可走进去。
- 若属纯观赏件，按本项目惯例应在设计表标注为壳体/结构件，且不应生成桥面与护栏；现状不满足该惯例。
- 因此：**当前 v41 几何未能兑现「地面可走」契约，属实现缺陷候选，而非刻意的飞行到达设计。** 但缺陷的精确卡点与修复范围，需在 v41 实测证据上定位，不能直接按 F1 的 A* 不可达结论归因。

---

## 2. v41 实测与离线诊断

### 2.1 站点几何（seed 1337，离线复刻 RNG）

- 站点：`(-702, 1066)`，sd=-31914192；复刻 `mulberry32(sd)` 得 `cy=338`、`RR=130`。
- 环甲板 annulus：r=RR-7..RR+7（123..137）；城邦 disc：半径 13，位于 r=RR；16 城邦角度 `i/16·2π + 0.1`。
- 诊断探针与日志：
  - `test/artifacts/round-2026-12-05/D/probes/diag_aurelian.mjs` → `D/diag-aurelian.log`（站点定位 + 17 条射线实心层 + 顶面热力图）
  - `probes/diag_aurelian2.mjs` → `D/diag-aurelian2.log`（RNG 复刻 cy/RR，城邦走廊可站立面扫描）
  - `probes/diag_aurelian3.mjs` → `D/diag-aurelian3.log`（起终点列实心层 + 环甲板可站立直方图 + 走廊逐 r 顶面）
  - `probes/diag_aurelian4.mjs`（起点周边 7×7 实体归属，stdout 现场记录）

### 2.2 离线体素 A*：甲板 → 城邦平台（按城市角逐城）

规则与 `tools/civ_walk.mjs` 离线 A* 一致：脚下实心 + 脚/头两格净空；对角双正交可站；上跳 1 格；无伤落差 ≤3；水/岩浆阻断；MAX_NODES=300000。探针：`probes/diag_aurelian_astar.mjs`。

| 城邦 | 修前（v41 快照，stash 对照） | 暂存修复稿对照 | 说明 |
|---|---|---|---|
| city#0 | reachable=true，path 54，长 62.5，nodes 234 | 同左（数值一致） | 甲板 r≈RR-8 → disc r≈RR+2 |
| city#1 | reachable=true，path 35，长 37.3，nodes 831 | 同左 | |
| city#2 | reachable=true，path 86，长 93.7，nodes 311 | 同左 | |
| city#3 | reachable=true，path 79，长 82.1，nodes 270 | 同左 | |
| city#7 | reachable=true，path 19，长 18.4，nodes 838 | 同左 | |
| city#11 | reachable=true，path 13，长 12.4，nodes 865 | 同左 | |
| city#15 | reachable=true，path 9，长 8.8，nodes 909 | 同左 | |

- 日志：修前 `D/diag-aurelian-astar-pre.log`；修复稿对照 `D/diag-aurelian-astar-post.log`（两次运行数值一致）。
- **关键发现**：在 v41 当前源码下，甲板可站立面到城邦平台可站立面的体素 A* 已可连通（7/7 采样城）。F1 记录的「环甲板通往城邦平台径向路径步行不可达」**不能直接归因于甲板↔城邦段桥面断裂**。

### 2.3 历史锚点复核（F1 自动 walker / A*）

历史记录原件：`test/artifacts/civ-design/walk-connectivity.json`（aurelian 段；哈希见 `D/o1-o8.md` 末节）。

| 段 | 起点锚点 | 终点锚点 | F1 断点记录 |
|---|---|---|---|
| a1 | `(-594, 311, 1063)`，r=108，sup=6 | `(-579, 366, 1063)`，r=123，sup=4 | 落地校验通过；向前即被竖向墙面卡住，原地踏步，水平仅推进约 1.8 格；终点锚点落在塔冠薄壳（y366） |
| a2 | `(-594, 311, 1069)`，r=107 | `(-575, 358, 1055)`，r=127 | 同类；A* 最近未达点高差 46 |

- 离线列扫描（diag3）：起点列实心层 298..310（内环结构壁/晶簇区域），**不在环甲板可站立面上**；a1 终点列实心 350..365，对应城邦塔冠/穹顶薄壳，**不在 disc 平台面**。
- 用历史锚点复跑 `node tools/civ_walk.mjs --mode=astar --dry`（日志 `D/civ-astar-dry-post.log`）：a1 探索 15552 节点不可达、最近点 `(-579,312,1063)` 高差 54；a2 探索 19000 节点不可达、最近点 `(-575,312,1055)` 高差 46——与 F1 记录一致，且与 §2.2 甲板↔城邦已连通的结果并存。
- **解释**：F1 自动 walker 的起锚落在内环壁/晶簇表面、终锚落在塔冠薄壳；锚点落位本身偏离步行面。「被竖向墙面卡住」的卡点究竟是环管内侧、城邦楼壳还是连廊口净空，离线体素 A*（容差上跳 1、对角可穿）不能复现物理 walker 的 1 格宽卡位，需浏览器物理回放定位。

### 2.4 分量洪泛（待复核线索）

探针 `probes/diag_aurelian_components.mjs`（26 邻接 + 落差 ≤3 洪泛，站点 ±170、y280..420）：站点周边可站立分量 2324 个；最大分量位于 r152..178、y361..362（环外鳍/碎块区）；r149..218、y364..367 多组等大分量对应城邦楼壳/盘片区。环甲板 annulus 未形成单一大连通分量，提示甲板可站立面存在碎化；该线索与 §2.2 并不矛盾（A* 走的是甲板与 disc 之间的局部连通），但需要物理回放与逐格核对才能定性。日志 `D/diag-aurelian-components.log`。

### 2.5 本轮源码改动状态（重要）

- 诊断过程中曾在 `src/wonder_civ.ts` 落地一版防御性加固（新增 `walkRamp` 原语：3 宽桥面 + 双侧每 2 步立柱 + 双侧顶扶手；城邦循环内 `walkway` 调用替换为 `walkRamp`，内端搭接 r=RR-9、外端到城邦中心，坡道 y cy+2→cy+6）。`typecheck:worldgen` 退出 0。
- 离线对照（§2.2）显示该加固未改变甲板↔城邦段可达性；F1 不可达是否由锚点落位偏差主导，本轮未能闭环证实。
- **按 parity 纪律，未取得物理回放可走性证据前，不递增 WORLDGEN_VERSION、不另存 v42 基线**；该版加固已从工作区 `git checkout -- src/wonder_civ.ts` 回退，工作区与 HEAD 在 D 域生成源码上零差异，避免旁溢 B/C 正在进行的性能测量。加固草案保留在 §5 作为待决策 CR。

---

## 3. 判定与处置口径

1. **定性**：a1/a2 设计契约为地面可走（§1）；v41 未兑现该契约，属实现缺陷候选。
2. **现状归因（本轮证据口径）**：
   - 甲板↔城邦平台段在 v41 体素 A* 下已连通（§2.2）；F1 的 A* 不可达与自动 walker 锚点落在内环壁/塔冠薄壳相关（§2.3）。
   - 未闭环项：物理 walker 在连廊口被墙面卡住的具体卡点；环甲板可站立面碎化是否影响步行连续性（§2.4）。
3. **不做的事**：本轮不动 j2/j3/m2/O8/mansion 竖向/mansion·giza（§9）；不递增版本号；不覆盖 `tools/parity_baseline.json` v41 基线。

---

## 4. 版本递增与基线要求（条件触发，待主控落地）

> 前置条件：物理回放确认「修前不通、修后可走到目标点」，且离线 A* 对照无旁溢。以下为落地时的操作清单与口径。

### 4.1 WORLDGEN_VERSION 递增（config.ts 属主控文件，D 只写 CR）

- 现状原行（`src/config.ts:50`）：
  ```ts
  export const WORLDGEN_VERSION = 41; // 第20波 …（v41 长注释，见原文）…
  ```
- 建议值：
  ```ts
  export const WORLDGEN_VERSION = 42; // 第21波 …（注释正文草案见下）…
  ```
- 注释正文草案（按项目既有「哪一族几何变了、影响面」约定，前缀在 v41 长注释之前）：
  > 第21波（候选，待回放确认）：aurelian 径向入口连廊补 3 宽坡道桥面 + 双侧立柱与顶扶手（`wonder_civ.ts` `walkRamp` 原语 + 城邦循环调用）；仅 aurelian 一族几何改变，戴森环/太阳帆/城邦平台/塔/穹顶/天线/云海碎块与其余七族输出不变。parity 基线另存 v42 新文件（`test/artifacts/parity/…-v42.json`），旧 v41 基线原样保留不覆盖；fantasy 缓存命名空间按版本隔离重建。
- 落地后 D 侧再跑 v42 parity 基线与全套回归（§6）。

### 4.2 parity 基线另存

- v41 基线：`tools/parity_baseline.json`（seed 1337，worldgenVersion 41；spawn `af50bf40` / crystal `a592b90c` / citadel `608fbb00` / ziggurat `8d140ca8` / continent `cb729894`；五区各 5329 列；stamp `7a16149e…`）——**只读，不得覆盖**。
- v42 基线：`node tools/structure_parity_check.mjs test/artifacts/parity/parity-baseline-v42.json`（另存新文件）；比对模式校验 seed/worldgenVersion 一致。
- 预期归因：若仅落地 §5 连廊加固，spawn 区 hash 不变；crystal/citadel/ziggurat/continent 四区是否随 aurelian 巨构邻接变化，以实测为准并逐区归因；不允许把非本改动引起的漂移记到 v42 头上。

### 4.3 回归重跑清单（v42 落地后）

| 项 | 命令（仓库根目录） | v41 快照 | v42 待回填 |
|---|---|---|---|
| parity 五区 | `node tools/structure_parity_check.mjs <out.json|baseline.json> [--baseline <file>] [--region <name>]` | §4.2 五区 hash | 待 v42 基线生成后逐区列差异 |
| r2048 方块数 | `node tools/wonder_civ_count.mjs --radius=2048 --min=100000 --out=...` | sites 5051 / instances 5051 / civSites 47 / civBlocks 33,042,443；aurelian 5 站 6,236,600 块 | 待回填 |
| 四档站点普查 | `node tools/wonder_site_census.mjs --radii=4096,8192,16384 --seed=1337` | 2048=5051/47；4096=22024/148；8192=81423/594；16384=321893/2292；aurelian 分档 5/15/100/335 | 待回填 |
| 八族 bbox | `node tools/wonder_civ_bbox.mjs --seed=1337 --radius=2048 --out=... [--kinds=...] [--limit=2]` | seed1337 八族 topClip/floorClip 全 0；seed7777 r2048 站点 4/1/5/4/1/2/1/13 | 待回填 |
| wonder_civ_count | 同 r2048 命令 | 见上 | 待回填 |

差异表口径：逐项列出 v41→v42 数值；凡差异必须归因到本轮 aurelian 几何改动（连廊桥面/扶手增减），并说明无旁溢（其余七族、自然结构、地形指纹不变）。若出现非预期漂移，先排查再记录，不得并入 v42 结论。

---

## 5. 拟议最小改动（CR 草案，未落地，待回放决策）

归属：`src/wonder_civ.ts`（D 域自有文件），但本轮未写入工作区。

### 5.1 新增 `walkRamp` 原语（置于 `walkway` 之后）

```ts
/** 径向坡道连廊：3 宽桥面 + 双侧立柱与顶扶手，两端各向内搭接 2–3 格；
 *  供环甲板 ↔ 城邦平台步行连通（区别于纯视觉缆索 routeLine）。 */
function walkRamp(k: Kit, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, w: number, floorT: number, railT: number, glow: number): void {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0), Math.abs(y1 - y0), 1);
  const nx = -(z1 - z0) / steps, nz = (x1 - x0) / steps;
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const px = Math.round(x0 + (x1 - x0) * f), pz = Math.round(z0 + (z1 - z0) * f);
    const py = Math.round(y0 + (y1 - y0) * f);
    for (let o = -w; o <= w; o++) {
      k.set(px + Math.round(nx * o), k.capY(py), pz + Math.round(nz * o), floorT, false);
    }
    if (i % 2 === 0) {
      for (const side of [-1, 1]) {
        const ox = Math.round(nx * (w + 1)) * side, oz = Math.round(nz * (w + 1)) * side;
        k.set(px + ox, k.capY(py + 1), pz + oz, railT, false);
        k.set(px + ox, k.capY(py + 2), pz + oz, railT, false);
      }
    }
  }
  for (const side of [-1, 1]) {
    const ox = Math.round(nx * (w + 1)) * side, oz = Math.round(nz * (w + 1)) * side;
    line3(k, x0 + ox, y0 + 2, z0 + oz, x1 + ox, y1 + 2, z1 + oz, railT, glow, 6);
  }
}
```

### 5.2 城邦循环内调用替换

v41 现状：

```ts
// 街道入口：环上步道径向连通到城邦平台，3 宽可走进去
walkway(k, s.x + nx * (RR - 7), cy + 2, s.z + nz * (RR - 7), px, cy + 6, pz, 1, QUARTZ, GOLD_BLOCK, GLOWSTONE);
```

拟议替换：

```ts
// 街道入口：环上步道径向连通到城邦平台，3 宽桥面 + 双侧扶手；两端各搭接进环甲板与城邦平台
walkRamp(k, s.x + nx * (RR - 9), cy + 2, s.z + nz * (RR - 9), px, cy + 6, pz, 1, QUARTZ, GOLD_BLOCK, GLOWSTONE);
```

### 5.3 改动边界

- 保留：戴森环（torusXZ/XY/YZ）、太阳晶核与晶簇、16 城邦 disc/塔/穹顶/天线、32 太阳帆、环外碎块、辐条、散热鳍、立体街区、空港环、对接臂与帆船、云海碎块及整体轮廓不变。
- 改动仅限：16 条径向入口连廊的桥面搭接长度、双侧立柱密度与顶扶手。
- 未定位项（落地前需补）：F1 记录的「连廊口竖向墙面卡点」具体是环管内侧、城邦楼壳还是净空收窄；若卡点不在连廊桥面而在环甲板登板处（内环壁到甲板面缺坡道/台阶），本草案不覆盖，需另补登板坡道并纳入同一 v42 波次。

---

## 6. 可走性证据状态

### 6.1 修前证据（沿用历史 F1 原件，未覆盖）

- 记录：`test/artifacts/civ-design/walk-connectivity.json` aurelian 段（a1/a2 三态、锚点、断点、缺口）。
- 截图：`test/artifacts/civ-design/walk-shots/aurelian-a1-refine-start.png`、`aurelian-a1-refine-broken.png`、`aurelian-a2-refine-start.png`、`aurelian-a2-refine-broken.png`（及 `aurelian-a1-start/stuck`、`aurelian-a2-start/stuck` 旧档）。
- 画面状态：walker 立于内环侧窄柱顶面，环甲板与城邦平台悬于上方/外侧，中间为开放天空；末帧原地踏步、未进入连廊。

### 6.2 修后证据（待物理回放，本轮未采集）

- 前置：`node tools/dut_lock.mjs status` 显示空闲（无 HELD 持锁）；本轮浏览器实例上限 1，端口避让 harness 8793/9461、jovian 回放 8797/9466，D 截图用 8798/9467。
- 回放要求：修前不通（沿用 §6.1 历史样本）、修后从环甲板可站立面走到城邦平台目标点；完整物理步日志（onGround/vy/坐标序列）+ 关键帧截图（起锚、连廊中段、城邦平台落点）存 `D/evidence/aurelian-route/`。
- A* 仅作候选定位，不作为可走性最终判定；物理回放通过后才进入 §4 版本递增与基线另存流程。

---

## 7. 其余候选处置（本轮不动，保留为待设计决策）

| Finding | 候选 | 本轮状态 | 若重修的代价（版本号 / 基线重跑范围 / 影响面） |
|---|---|---|---|
| FND-D-001 | jovian j2 斜梯→上环步道物理不通 | 待决策 | 动几何须 v43 递增；重跑 jovian 三段物理回放 + parity 五区 + r2048 计数 + 八族 bbox + 四档普查；影响面限 jovian 环间连廊 |
| FND-D-003 | jovian j3 上环→中央天梯不可达且物理不通 | 待决策 | 同上波次；补径向走道/斜梯并复核天梯净空与跳高（JUMP_V=9.2 / GRAVITY=32，跳高 1.3225 格） |
| FND-D-004 | mycelia m2 菌丝桥中段受阻 | 待决策 | 动几何须递增版本；补 m2 物理回放 + 指纹回归；影响面限 mycelia 中央→卫星菌盖桥 |
| FND-D-005 | O8 十二块高空空带锚点仍为空气 | 待人工定性（设计悬浮装饰 vs 脱支撑碎段） | 定性后若回补支撑列/删碎片，递增版本并重跑 O8 九站取证；parity 基线重对；natural/fantasy 分世界核对，排除换装误判 |
| FND-D-008 | mansion 三层之间无竖向通道 | 设计缺口，待决策 | 补木梯/楼梯间与梯井后，natural 世界 genChunkData 指纹回归；室内 A* 连通探针；影响面限 mansion 族例 |
| FND-D-009 | giza 墓室入口为竖向竖井、无踏步 | 设计缺口，待决策 | 补踏步/梯子后双向 A* 连通复核；生成指纹回归；影响面限 giza |

本轮未对上述任何一项改动源码、未重跑其回放与基线。

---

## 8. 本轮产物与探针清单

- 文档：`docs/round-2026-12-05/D/aurelian-route.md`（本文件）；`findings.md`（FND-D-002 重分类更新）；`change-requests.md`（新增 CR-D-04/05 登记）；`ledger/D.jsonl`（本轮条目）。
- 探针（`test/artifacts/round-2026-12-05/D/probes/`）：`diag_aurelian.mjs`、`diag_aurelian2.mjs`、`diag_aurelian3.mjs`、`diag_aurelian4.mjs`、`diag_aurelian_astar.mjs`、`diag_aurelian_components.mjs`。
- 日志：`D/diag-aurelian.log`、`diag-aurelian2.log`、`diag-aurelian3.log`、`diag-aurelian-astar-pre.log`、`diag-aurelian-astar-post.log`、`diag-aurelian-components.log`、`D/civ-astar-dry-post.log`。
- 历史只读对照：`test/artifacts/civ-design/walk-connectivity.json` 与 `walk-shots/aurelian-*`；历史 R97 原件与第一轮 D 产物未触碰、未覆盖。
