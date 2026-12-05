# D 域 Change Requests（round-2026-12-05）

> 规则：D 域可改 `src/worldgen*.ts`、`src/wonder*.ts`、`src/extworldgen.ts` 及结构专用探针/测试；共享文件（`src/main.ts`、`src/mesher.ts`、`src/config.ts`、`src/render*`、`src/save*`）只在此登记请求，不直接改动。
> 本轮结论：**无强制共享文件改动**。下列均为非阻塞建议，归属他域评估。

## CR-D-01　探针经 harness 句柄读取 renderer.info（renderer/main 域，建议）

- **关联 finding**：FND-D-010。
- **现状**：本轮截图探针 tri/drawCalls 采集为 0，取数路径未拿到 renderer 实例；截图画面与相机位正常。
- **请求**：在 harness 暴露或可访问的句柄上读取 `renderer.info.render.triangles` / `drawCalls`，随镜头清单落盘；探针侧 `d_shots.mjs` 只负责调用与记录。
- **影响面**：只读 renderer 状态，不改生成/渲染逻辑；无生成指纹变化。
- **优先级**：低（证据增强，不阻塞本轮验收）。

## CR-D-02　远景机位避让背景巨行星/其他巨构（render/main 相机域，建议）

- **关联 finding**：FND-D-006、FND-D-007。
- **现状**：机位自动避让其余文明中心，但未避让背景气态巨行星；aurelian/titan/seraph/cloudreef 的 far 镜头主体被遮挡或占比过低。
- **请求**：机位选择时把背景行星/邻近巨构纳入遮挡评估，必要时换方位或拉远；属相机取景策略，不影响生成几何。
- **影响面**：纯取景；无生成指纹变化。
- **优先级**：低。

## CR-D-03　worldgen.ts 过时注释（已在 D 域自行修正，仅备案）

- **来源**：A 域 CR-03。
- **现状**：`src/worldgen.ts:61-66`、`69-71` 旧注释仍写「initCache 命名空间只有 natural/fantasy 二值 / fantasy-v29 命名空间」。
- **处理**：本轮已在 D 域文件内改为现状口径（四家族 + WORLDGEN_VERSION 41 + 种子；`mc2:<family>-v41:<seed>:<cx>:<cz>`；CACHE_FORMAT=2；sweepStale 不迁移；FANTASY 标志位仅复用为非自然系门控）。纯注释，不改行为，生成指纹不变。
- **备案**：无需他域跟进；若后续移除 `_setFantasyWorld` 兼容位，需同步复核这两段注释。

## CR-D-04　config.ts 版本号 41→42 递增（主控文件，条件触发，D 只出草案）

- **关联 finding**：FND-D-002；背景与前置条件见 `D/aurelian-route.md` §4。
- **前置门禁**：浏览器物理回放确认修前不通、修后可走到城邦平台目标点；离线 A* 对照无旁溢。门禁未过前**不得**递增版本、不得另存基线。
- **现状原行**（`src/config.ts:50`）：
  ```ts
  export const WORLDGEN_VERSION = 41; // 第20波 …（v41 长注释，原文保留）…
  ```
- **建议值**：
  ```ts
  export const WORLDGEN_VERSION = 42; // 第21波 …（注释正文草案见下）…
  ```
- **注释正文草案**（按既有「哪一族几何变了、影响面」约定，前缀在 v41 长注释之前）：
  > 第21波（候选，待回放确认）：aurelian 径向入口连廊补 3 宽坡道桥面 + 双侧立柱与顶扶手（`wonder_civ.ts` `walkRamp` 原语 + 城邦循环调用）；仅 aurelian 一族几何改变，戴森环/太阳帆/城邦平台/塔/穹顶/天线/云海碎块与其余七族输出不变。parity 基线另存 v42 新文件（`test/artifacts/parity/…-v42.json`），旧 v41 基线原样保留不覆盖；fantasy 缓存命名空间按版本隔离重建。
- **影响面**：版本号本身是缓存隔离门禁；几何改动范围仅限 aurelian 连廊。落地后 D 侧重跑 parity/r2048 计数/四档普查/八族 bbox/wonder_civ_count 并逐项归因。

## CR-D-05　aurelian 连廊 `walkRamp` 加固草案（D 域自有文件，待回放决策，未写入工作区）

- **关联 finding**：FND-D-002；草案代码与调用替换见 `D/aurelian-route.md` §5.1–5.2。
- **现状**：v41 城邦循环用 `walkway` 生成径向入口连廊；离线复核显示甲板↔城邦段体素 A* 已局部连通，F1 不可达与锚点落位偏差相关，连廊口墙面卡点待物理回放定位。
- **请求**：回放确认后，按草案新增 `walkRamp` 原语（3 宽桥面 + 双侧每 2 步立柱 + 双侧 line3 顶扶手），城邦循环内端搭接 r=RR-9、外端到城邦中心，坡道 y cy+2→cy+6；保留戴森环/太阳帆/城邦平台/塔/穹顶/天线/云海碎块与整体轮廓。
- **未覆盖项**：若卡点在登板处（内环壁→甲板面缺坡道/台阶），本草案不覆盖，需另补登板坡道并并入同一 v42 波次。
- **影响面**：生成几何仅动 16 条 aurelian 入口连廊；落地即按 CR-D-04 走版本递增与基线另存流程。

## 未登记为 CR 的事项

- FND-D-001/002/003/004 几何重修：归属 D 域生成器，待主控与用户决策；动几何须递增 WORLDGEN_VERSION 并重跑 parity/bbox/普查/计数/录像基线。
- FND-D-011 四世界总量口径：待主控定义口径后再扩脚本，不涉及共享文件改动。
- O3（E 性能矩阵/长途探索）、O4（G 浏览器存档分片）：归属他域，D 侧不登记。
