# 后处理 / 材质代价表（C 域）

- 口径说明：
  - 分辨率 / 缓冲复用 / 裁剪列为静态源码核实（this-round static）。
  - **ms 为本轮持 DUT 锁实测**（this-round measurement，2026-12-05，seed 1337，`?drs=0`，窗口 1600×900，画布 1574×744，WebGPU / ANGLE D3D11，Iris Xe，`software:false`，非软件渲染）。
  - 当前管线只暴露整帧 GPU 时间戳（`?gputimer=1` → `__mcGpuMs`），**没有逐 pass 计时器**；本表 ms 为整帧 bundle 中位数，档间差值只做 bundle 级归因，不把整帧 ms 记到单个效果头上。逐 pass 单价需先补 pass 级 timer（CR-C-03 后续）。
  - 历史性能数字（自然创造 2K 仿真 WebGPU 有头关 DRS 中位数：经典 89.26/67.26/49.90 fps、GPU p50 4.830ms；均衡 45.19/42.00/37.70、13.371ms；电影 21.29/21.41/27.92、33.616ms）source=history，**不作为本轮结果**。
  - 机器（source=peer）：i7-11370H / 15.8 GB / Iris Xe 30.0.101.1003；主显示器逻辑 1260×840，原生 2560×1440 在本机不存在；90fps@2K 物理不可达，差距与解锁条件单列。

## 1. 效果 / Pass 静态代价

| 效果 / Pass | 触发档位 | 分辨率 | 缓冲复用 | 裁剪 / 可见性 | 静态配置 | 本轮可测口径 |
|---|---|---|---|---|---|---|
| 基础地形直绘 | q0 且关 SMAA | 输出分辨率（effRes×DRS） | 无离屏 RT，直绘画布 | three 视锥剔除；地形/水体分 mesh | `antialias = effRes<1.5 && !smaaEnabled`（render.ts:45） | 并入 q0 bundle 基准（见 §2） |
| 颜色 + depth scenePass | q0 开 SMAA / q1 / q2 | 输出分辨率 1574×744 | color 供下游全部节点采样；depth 供 SSR/GTAO | 同上 | `samples:0` 单采样离屏（render.ts:176） | 并入各档 bundle；无独立计时 |
| 电影档法线重绘 normalPass | 仅 q2 | 输出分辨率 | 独立视空间法线靶；不与颜色 MRT 混用 | 整场景用 MeshNormalMaterial 覆盖重绘一遍 | render.ts:180-185 | 计入 q2−q1 bundle 增量（见 §2） |
| SSR | 仅 q2 | 0.5×（约 787×372） | 输入 color/depth/normal；自有反射 RT | 屏幕边缘采样回退黑场（`screenEdgeFadeBlack`）；非路径 miss 写 0 | maxDistance 48、thickness 0.5、quality 0.35、intensity 0.3、反射权重 0.16；roughness 0.55 / metalness 0.15 全局（render.ts:193-206） | 计入 q2−q1 bundle 增量；无独立计时 |
| GTAO | q1、q2 | q1 0.5× / q2 0.65× | 从 depth 重建法线，无需额外 MRT；自有 AO RT | 整屏深度采样 | radius 1.4、thickness 1.8、samples q1 8 / q2 16、distanceExponent 1.2；遮蔽混合 q1 0.42 / q2 0.62（render.ts:209-219） | 计入 q1−q0 与 q2−q1 两段增量 |
| Bloom | q1、q2 | 跟随 color 链 | 复用上游 color；自有高斯 RT | 阈值以上亮部 | threshold q1 0.12 / q2 0.16、strength 0.35、radius q1 1.05 / q2 0.95（render.ts:221-225） | 计入 q1−q0 bundle 增量 |
| SMAA | 任意档可开 | 全分辨率 1574×744 | edges/weights/blend 三个自有 RT + 面积/搜索纹理 | 边缘检测全屏 | 惰性加载；开 SMAA 时关画布 MSAA（render.ts:42-45） | 本轮取证 q2 已开 SMAA；未单独做 SMAA 开关对照 |
| 材质凹凸 | 全档 | 片元内 | 无独立缓冲；采样 tile 局部高度 | — | tile 坐标钳制在格内防串色（mesher_materials.ts）；无独立法线贴图 | 片元开销并入整帧；不可分离 |
| 透明构件 | 全档 | 输出分辨率 | 透明材质独立排序；depthWrite=false（水体） | three 距离排序；交叉薄壁叠序见 FND-C-008 | 玻璃/玻璃板/叶/藤蔓/云/门户/红石线 | 并入整帧；叠序为视觉/正确性问题，非 ms 项 |
| 水面 | 全档 | 输出分辨率 | matWater / matWaterDirect 双材质；水体独立 mesh | 透明、DoubleSide | 波纹亮度由贴图波峰亮线表达 | 并入整帧；无独立计时 |

## 2. 画质档 bundle 实测（同会话逐档稳定后采样，150 帧中位数）

探针：`test/c_bundle_bench.mjs`；原始 JSON：`test/artifacts/round-2026-12-05/C/c-bundle-fantasy.json`、`c-bundle-natural.json`。

| 世界 | 档位 | 后处理构成 | GPU p50 (ms) | GPU p90 (ms) | CPU p50 (ms) | 相对上一档 GPU 增量 |
|---|---|---|---|---|---|---|
| fantasy | q0 经典 | 直绘 / SMAA；无 GTAO/Bloom/SSR | 1.610 | 1.979 | 2.200 | — |
| fantasy | q1 均衡 | GTAO 0.5×/8 + Bloom | 5.288 | 5.380 | 2.500 | +3.678（AO+Bloom bundle） |
| fantasy | q2 电影 | q1 + normalPass 全场景重绘 + SSR 0.5× + AO 0.65×/16 | 8.981 | 9.486 | 3.600 | +3.693（法线重绘+SSR+高分辨率 AO） |
| natural | q0 经典 | 同上 | 1.934 | 2.443 | 2.200 | — |
| natural | q1 均衡 | GTAO 0.5×/8 + Bloom | 4.473 | 4.843 | 2.700 | +2.539（AO+Bloom bundle） |
| natural | q2 电影 | 同上 | 8.895 | 9.463 | 5.500 | +4.422（法线重绘+SSR+高分辨率 AO） |

- 归因边界：增量是 bundle 差值，q1 增量内含 AO 与 Bloom 两个 pass 的耦合；q2 增量内含法线重绘、SSR、AO 升采样三者耦合，不能拆到单 pass。
- 同口径整帧 q2 200 帧中位数（独立会话，`c-evidence-<world>.json`）：

| 世界 | 后端 | 画布 | GPU p50 (ms) | CPU p50 (ms) | readyMs | 控制台错误 / shader 诊断 |
|---|---|---|---|---|---|---|
| natural | webgpu (ANGLE D3D11, 非软件) | 1574×744 | 9.281 | 5.100 | 2309 | 0 / 0 |
| fantasy | webgpu (ANGLE D3D11, 非软件) | 1574×744 | 9.899 | 6.400 | 2770 | 0 / 0 |
| nether | webgpu (ANGLE D3D11, 非软件) | 1574×744 | 8.428 | 7.500 | 2576 | 0 / 0 |
| end | webgpu (ANGLE D3D11, 非软件) | 1574×744 | 7.077 | 5.300 | 2260 | 0 / 0 |

- 验收口径：本轮以「遮挡像素 + 画面 + 帧预算」为准——四世界截图见 §5；整帧 GPU p50 在 q2 电影档 7.08–9.90ms（1574×744），对应约 101–141 fps 预算区间；未在 2K 分辨率压测（本机无该原生输出）。
- 两轮 q2 会话数值差异（fantasy bundle 8.981 vs 取证 9.899）属会话间波动，不做合并平均。

## 3. 冷启动分段口径

| 分段 | 当前是否有埋点 | 本轮可测口径 |
|---|---|---|
| 首个可操作画面（rendererState ready） | 无显式 mark；浏览器导航 → `__rendererState==='ready'` 时点差近似 | readyMs：natural 2309 / fantasy 2770 / nether 2576 / end 2260 ms（`c-evidence-<world>.json`） |
| 出生区可玩（player 挂载 + 首帧物理） | 可观测 `window.GAME.player` 出现 | 未单独打点；并入 readyMs 口径 |
| 脚本解析 / 模块下载 | 无分段 mark | 不可分离；需新增 performance.mark（跨域排期） |
| 图集构建（atlas canvas + tile 作业） | 无分段 mark | 不可分离；atlas 为同步程序化生成，含在首帧前主线程 |
| shader 首编 | 无分段 mark | 不可分离；首编译尖峰并入首帧 |
| 主包体积基线 | 构建产物统计 | 入口 941.60 kB / gzip 329.42 kB；three.tsl 861.39 / 237.42 kB（source=peer，未重复实验） |

- 已知约束（source=peer）：autotest 改动态 import 曾使主包降到 879.70 kB / gzip 308.63 kB，但在 `--dump-dom + --virtual-time-budget` 运行器下 autotest 静默失败（0/104），已回退；解锁条件是 F 域修好 stderr 日志驱动或改 CDP 驱动（main FND-M-001）。本轮不重复该实验。

## 4. 缓冲 / 资源回收核对

- 管线重建：`disposers` 逐个登记 scenePass/normalPass/normalMaterial/SSR/AO/Bloom/SMAA 自有 RT 与材质；旧代管线在新代装配后 `disposePipeline` 回收（render.ts:230-257）。
- 代际防护：异步导入期间切档，`generation !== pipelineGeneration` 立即丢弃未装配套管线（render.ts:250、264-266）。
- **本轮实测切档 10 轮（q2→q1→q2→q0→…）资源计数**（`c-evidence-<world>.json` → `cycleResource`）：

| 世界 | textures before → after | textures 增长 | geometries before → after | geometries 增长 |
|---|---|---|---|---|
| natural | 29 → 53 | +24 | 156 → 185 | +29 |
| fantasy | 30 → 54 | +24 | 174 → 188 | +14 |
| nether | 30 → 54 | +24 | 71 → 71 | 0 |
| end | 30 → 54 | +22 → 54（+24） | 82 → 104 | +22 |

- 纹理计数四世界同型单调滞留（每轮 q2 峰值上台阶：32→38→41→47→53），疑似重建后部分 SMAA / SSR / AO / Bloom RT 或惰性环境纹理未随旧代 dispose 回收；几何体增长不稳定（0–29），nether 为零、其余为正，需进一步定性是 chunk 网格重传还是残留 ext 几何。详见 FND-C-009。

## 5. 证据清单（阶段二，持 DUT 锁）

目录：`test/artifacts/round-2026-12-05/C/`

- 确定性接缝探针：`jupiter-seam.json`（pre/post 闭环差、逐行差值、极点标准差）；探针 `test/c_jupiter_seam_probe.mjs`。
- 四世界整帧取证：`c-evidence-natural.json`、`c-evidence-fantasy.json`、`c-evidence-nether.json`、`c-evidence-end.json`（backend、gpuSample、cycleResource、shots 位姿、consoleErrors/shaderDiagnostics、readyMs、provenance commitSha）。
- 档位 bundle 对照：`c-bundle-fantasy.json`、`c-bundle-natural.json`；探针 `test/c_bundle_bench.mjs`。
- 图集契约：`atlas-capacity-contract.json`（29 项 PASS，720 槽 / firstFree 715 / maxUsed 714）。
- 截图（seed 1337，q2 电影档，WebGPU，时间 6000，天气默认，位姿见同名 JSON）：
  - natural：`natural-entry.png`、`natural-horizon.png`、`natural-ground-close.png`、`natural-planet.png`
  - fantasy：`fantasy-entry.png`、`fantasy-horizon.png`、`fantasy-ground-close.png`、`fantasy-planet.png`、`fantasy-sky-up.png`
  - nether：`nether-entry.png`、`nether-horizon.png`、`nether-ground-close.png`、`nether-planet.png`
  - end：`end-entry.png`、`end-horizon.png`、`end-ground-close.png`、`end-planet.png`
  - 说明：`*-planet.png` 仅奇观世界有巨行星 mesh；其余世界该镜头为同机位天空占位，不代表行星存在。
- 取证探针：`test/c_render_evidence.mjs`（env `WORLDS/SHOTS/SEED/QUALITY/PORT/DEBUG`）。
