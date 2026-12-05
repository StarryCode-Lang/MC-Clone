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

## 未登记为 CR 的事项

- FND-D-001/002/003/004 几何重修：归属 D 域生成器，待主控与用户决策；动几何须递增 WORLDGEN_VERSION 并重跑 parity/bbox/普查/计数/录像基线。
- FND-D-011 四世界总量口径：待主控定义口径后再扩脚本，不涉及共享文件改动。
- O3（E 性能矩阵/长途探索）、O4（G 浏览器存档分片）：归属他域，D 侧不登记。
