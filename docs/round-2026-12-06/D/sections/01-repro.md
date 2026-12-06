## D-1  j2 / j3 / m2 / O8 复现判定（c3cfa18）

- 基准：HEAD `c3cfa1838028ee77afb5e649e7c6cbb0a0d8d149`，WORLDGEN_VERSION=41，CACHE_FORMAT=2，seed 1337，fantasy；本轮本地 Node `v22.23.2`（上轮离线运行环境记录为 Node v26.13.1，口径已注明）。
- 取证边界：本轮只做纯 Node 离线取证；未启动任何 Chrome / WebGPU / GPU 探针，未跑 `--mode=segments` / `--mode=all`；`civ_walk.mjs` 仅以 `--mode=astar` 调用（脚本 :33 在 astar 模式下跑离线 A* 后直接 `process.exit(0)`，不启浏览器）。
- 源码边界：本轮探针不写 `src/`，未改 WORLDGEN_VERSION，未 commit。工作树中 `M src/save.ts` 为并发在途改动（存档就绪信号，属 save 兼容测试线），与 D-1 取证无关，本轮未回退、未触碰。
- 历史原件保护：跑前备份 `test/artifacts/civ-design/walk-connectivity.json` 到本轮 `backup/walk-connectivity.pre.json`，跑后存 `backup/walk-connectivity.post.json`；两份 SHA256 均为 `E2CA096D…37A0D5B`（与上轮归位记录一致），F1 原件内容未被覆盖。
- 等级口径：**实测**＝本轮命令真跑出数；**历史证据复用**＝引上轮文件并给路径，不当本轮实测；**未测**＝写明原因。

### D-1.1 jovian j2

- 判定：部分复现（网格 A* 可达复现；物理闭环本轮未测）
- 结论等级：实测（网格 A* ＋ 体素探针）；物理三态＝未测（原因：主控独占计时窗口，本轮硬约束禁止 Chrome / WebGPU / GPU / segments / all 探针，D 侧不启动物理步回放）
- 本轮命令：
  - `node tools/civ_walk.mjs --mode=astar --kinds=jovian`（退出码 0，墙钟 2.059s）
  - `node test/artifacts/round-2026-12-06/D/probes/d1_repro_probe.mjs`（退出码 0，墙钟 1.852s）
  - `node test/artifacts/round-2026-12-06/D/probes/d1_line_scan.mjs`（退出码 0，墙钟 0.403s）
- 产物：
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\D\logs\astar-jovian.stdout.log`
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\D\logs\astar-jovian.stderr.log`（空）
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\D\logs\astar-jovian.meta.txt`
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\D\data\d1-repro-probe.json`
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\D\data\d1-line-scan.json`
- 证据：
  - 本轮 A*（实测）：**可达**；路径 83 格，长 84.8，最大上升 1，最大下落 0，跳跃 2，nodeCount 6110（`walk-connectivity.json` j2.astar，post 备份同值）。与上轮 `test\artifacts\round-2026-12-05\D\civ-astar-dry.log` 第 3、19–21 行口径逐项一致。
  - 体素锚点（实测，`d1-repro-probe.json` segments.j2）：起点 `(-999,369,735)` 脚下石英块(id 34)实心，8/8 水平邻接可站立；终点 `(-1017,371,735)` 脚下金块(id 32)实心，5/8 邻接可站立。
  - 直连线扫描（实测，`d1-line-scan.json` j2 direct）：x=-999…-1003 脚下有支撑（顶面 y=368）；x=-1004/-1005 脚下无实心；x=-1006…-1012 头部净空被占且无脚下支撑；x=-1013/-1014 脚层被占；x=-1015/-1016 为空气走廊但脚下无支撑；终点 -1017 脚下实心。历史挂账的「斜梯顶端与上环搭接缺 1–2 格过渡平台 / 台阶高差」前提在当前体素中段仍可见。
  - 历史证据复用（非本轮实测）：2026-12-05 浏览器物理回放末帧 `(-1013.23,307.64,736.26)`，onGround=false，vy=-62.4，自 y369 坠约 63 格未落地（FND-D-001；`docs\round-2026-12-05\D\findings.md`；`o1-o8.md` O6 表）。本轮未补物理回放，该「物理不通」结论不能由本轮实测重新背书。

### D-1.2 jovian j3

- 判定：复现（网格 A* 不可达复现）；物理闭环本轮未测
- 结论等级：实测（网格 A* ＋ 体素探针）；物理三态＝未测（原因同 D-1.1：浏览器 / 物理步回放属主控独占窗口，本轮 D 侧禁止启动）
- 本轮命令：
  - `node tools/civ_walk.mjs --mode=astar --kinds=jovian`（退出码 0，墙钟 2.059s）
  - `node test/artifacts/round-2026-12-06/D/probes/d1_repro_probe.mjs`（退出码 0，墙钟 1.852s）
  - `node test/artifacts/round-2026-12-06/D/probes/d1_line_scan.mjs`（退出码 0，墙钟 0.403s）
- 产物：
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\D\logs\astar-jovian.stdout.log`
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\D\logs\astar-jovian.meta.txt`
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\D\data\d1-repro-probe.json`
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\D\data\d1-line-scan.json`
- 证据：
  - 本轮 A*（实测）：**不可达**；探索 10800 节点，最近可达点 `(-1056,371,738)`，高差（verticalGap）32，净宽 9/9；与上轮 `civ-astar-dry.log` 第 4、23–26 行一致。
  - 体素锚点（实测，`segments.j3`）：起点 `(-1017,371,747)` 脚下金块(id 32)实心，5/8 邻接可站立；终点 `(-1056,403,738)` 脚下荧石(id 13)实心，6/8 邻接可站立。
  - 直连线扫描（实测，`j3 direct`）：上环侧沿对角抬升；x=-1030…-1034 一段为开放天空、列内无结构（top=-1）；终点落在天梯顶面。上环步道 → 中央十字天梯之间 32 格竖向缺口在当前体素仍未闭环。
  - 历史证据复用（非本轮实测）：物理回放末帧 `(-1030.70,369.31,743.64)`，onGround=false，vy=-10.13，距终点 25.92（FND-D-003；`o1-o8.md` O6 表）。本轮未补物理回放。

### D-1.3 mycelia m2

- 判定：部分复现（本轮自定义探针网格 A* 不可达；stock 脚本白名单不覆盖 m2；物理回放未测）
- 结论等级：
  - 网格 A*：实测（本轮自定义探针，规则与 `civ_walk.mjs` 离线 A* 同口径：脚下实心 ＋ 脚/头两格净空、对角双正交可站立、单跳上 1 格、无伤落差 ≤3、水/岩浆不可穿）。
  - F1 受阻点坐标 / 高差 / 净宽：历史证据复用（FND-D-004）。
  - 物理回放：未测。原因：上一轮即未重放物理步；本轮主控独占计时窗口，硬约束禁止浏览器 / 物理步探针，D 侧不得启动。待窗口释放后需补 `--mode=segments --kinds=mycelia` 物理三态。
- 本轮命令：
  - `node tools/civ_walk.mjs --mode=astar --kinds=mycelia`（退出码 0，墙钟 1.358s；**注意：该命令未评估 m2**，见下「工具口径说明」）
  - `node test/artifacts/round-2026-12-06/D/probes/d1_repro_probe.mjs`（退出码 0，墙钟 1.852s；探针内含 m2 独立 A*）
- 产物：
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\D\logs\astar-mycelia.stdout.log`
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\D\logs\astar-mycelia.meta.txt`
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\D\data\d1-repro-probe.json`（segments.m2）
- 证据：
  - 本轮探针 A*（实测）：起点 `(1176,424,742)` → 终点 `(1203,421,736)`，**不可达**；探索 28188 节点，最近可达点 `(1203,424,736)`，高差 3，净宽 9/9，未触发预算上限。
  - 受阻点体素（实测）：`(1192,423,733.7)` 取整 `(1192,423,733)`，该格空气，脚下红色羊毛(id 38)实心，standable=true；3×3 内脚下实心 41 格。
  - 历史证据复用：F1 记录受阻点 `(1192.7,423.0,733.7)`，高差 2，净宽 17/17（FND-D-004；历史原件 `test\artifacts\civ-design\walk-connectivity.json` m2 行）。
  - 口径差异：本轮探针最近可达点 `(1203,424,736)` 与 F1 受阻点 `(1192.7,423.0,733.7)` 不是同一坐标；两侧「桥中段不闭环」方向一致，但最近点 / 高差数值口径不同，不可逐项对齐。
  - 走到哪一步 / 未测边界：本轮网格 A* ＋ 体素采样已走到「菌丝桥中点方向不可达、受阻点脚下有支撑」；物理步是否在桥中段被方块阻挡、是否净空被占，两轮均未做真实物理回放，本轮不能下物理结论。
- 工具口径说明：`civ_walk.mjs` 离线 A* 的 `TARGETS` 白名单硬编码为 `['aurelian/a1','aurelian/a2','jovian/j2','jovian/j3']`（脚本 :657），`--kinds` 参数在 astar 路径不参与过滤（:25 的 KINDS 仅用于浏览器段走查 :242）。因此 `--mode=astar --kinds=mycelia` 退出 0、但结果集仍只有 a1/a2/j2/j3，**m2 不在 stock 脚本评估范围内**；本轮 m2 网格结论来自自定义探针 `d1_repro_probe.mjs`。

### D-1.4 O8 十二锚点

对照基准：上轮 `test\artifacts\round-2026-12-05\D\backup\natural-trail-new\floating-evidence.json`（commit 9f2ec0f7，worktreeDirty=true；12 点均 target 空气 / below 空气 / solidCount=0）。本轮探针在 c3cfa18 同种子 fantasy 体素逐点复采；「与上轮是否一致」＝本轮该点空气、下方空气与上轮记录逐条比对。

| 站 | 坐标 | 该点方块 | 下方邻接 | 与上轮是否一致 |
|---|---|---|---|---|
| citadel | (-608,70,-543) | 空气(id 0) | 空气(id 0) | 一致（上轮 air/air/solidCount 0） |
| citadel | (-602,70,-543) | 空气(id 0) | 空气(id 0) | 一致（上轮 air/air/solidCount 0） |
| citadel | (-596,70,-543) | 空气(id 0) | 空气(id 0) | 一致（上轮 air/air/solidCount 0） |
| obelisk | (-1138,110,-1896) | 空气(id 0) | 空气(id 0) | 一致（上轮 air/air/solidCount 0） |
| obelisk | (-1074,77,-1896) | 空气(id 0) | 空气(id 0) | 一致（上轮 air/air/solidCount 0） |
| obelisk | (-1068,77,-1902) | 空气(id 0) | 空气(id 0) | 一致（上轮 air/air/solidCount 0） |
| parthenon | (1651,101,-1725) | 空气(id 0) | 空气(id 0) | 一致（上轮 air/air/solidCount 0） |
| parthenon | (1677,101,-1723) | 空气(id 0) | 空气(id 0) | 一致（上轮 air/air/solidCount 0） |
| parthenon | (1645,101,-1645) | 空气(id 0) | 空气(id 0) | 一致（上轮 air/air/solidCount 0） |
| windmills | (2151,187,-1111) | 空气(id 0) | 空气(id 0) | 一致（上轮 air/air/solidCount 0） |
| windmills | (2075,109,-1088) | 空气(id 0) | 空气(id 0) | 一致（上轮 air/air/solidCount 0） |
| windmills | (2075,97,-1001) | 空气(id 0) | 空气(id 0) | 一致（上轮 air/air/solidCount 0） |

- 本轮体素复核（实测）：12 点 3×3×3 邻域实心计数均为 0；`d1-repro-probe.json` o8 数组 `consistent=true` 逐条成立。
- 同 HEAD 离线结构审计（历史证据复用，`test\artifacts\offline-runs\20261205-221230-c3cfa18-28688\logs\08-structures-fantasy.out.log`）：citadel float=28、obelisk float=4、parthenon float=4、windmills float=4。该 float 计数为**结构级悬空列**统计口径，不是这 12 个锚点本身；12 点在当前生成输出中仍位于高空空带、周边无块，与上轮结论一致，未复现「脱支撑碎段落地 / 出现残留邻接」。
- 定性结论维持 FND-D-005：是否为设计悬浮装饰件（垂链 / 檐口 / 悬垂灯具）还是脱支撑碎段，仍需人工结合站点截图定性；定性前不改几何。

### D-1.5 本轮新增命令与耗时

| 命令 | 退出码 | 墙钟 s | 产物 |
|---|---|---|---|
| `node tools/civ_walk.mjs --mode=astar --kinds=jovian` | 0 | 2.059 | `logs\astar-jovian.stdout.log`、`logs\astar-jovian.stderr.log`（空）、`logs\astar-jovian.meta.txt`；回写 `walk-connectivity.json`（post 备份哈希同 pre） |
| `node tools/civ_walk.mjs --mode=astar --kinds=mycelia` | 0 | 1.358 | `logs\astar-mycelia.stdout.log`、`logs\astar-mycelia.stderr.log`（空）、`logs\astar-mycelia.meta.txt`；未评估 m2（见 D-1.3 工具口径说明） |
| `node test/artifacts/round-2026-12-06/D/probes/d1_repro_probe.mjs` | 0 | 1.852 | `data\d1-repro-probe.json`；`logs\d1-probe.stdout.log`、`logs\d1-probe.stderr.log`（空）、`logs\d1-probe.meta.txt` |
| `node test/artifacts/round-2026-12-06/D/probes/d1_line_scan.mjs` | 0 | 0.403 | `data\d1-line-scan.json`；`logs\d1-line-scan.stdout.log`、`logs\d1-line-scan.stderr.log`（空）、`logs\d1-line-scan.meta.txt` |

- 备份与溯源：
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\D\backup\walk-connectivity.pre.json`（SHA256 `E2CA096D…37A0D5B`）
  - `C:\Users\Saturn\Desktop\Minecraft Clone\test\artifacts\round-2026-12-06\D\backup\walk-connectivity.post.json`（SHA256 `E2CA096D…37A0D5B`，与 pre 一致）
  - 探针源码：`test\artifacts\round-2026-12-06\D\probes\d1_repro_probe.mjs`、`test\artifacts\round-2026-12-06\D\probes\d1_line_scan.mjs`
