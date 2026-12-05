# 写实光影三档性能回归（2K）

> **口径标注（2026-12-05）**：下文 p50/p90/p99、DRS 与切档尖峰均为 **2026-12-03 natural 世界基线**（headless Chrome 158，Iris Xe D3D11）。v41 四世界（natural/fantasy/nether/end）三档复测待 E 24 格矩阵回填；在 E 交数前不把本文件数字外推为 fantasy 巨构场景或 v41 整体性能结论。矩阵骨架：`test/artifacts/perf-matrix/PERF-MATRIX.md`；验收挂账：`test/artifacts/acceptance-matrix.md` §K。

## 结论

- 本轮最终运行无 TSL / WGSL / shader / 控制台错误。
- 经典档 0：静止/步行 `p50 12.4ms`，DRS 保持 `1.00×`；高速飞行 `p50 12.9ms`、`p90 13.2ms`，DRS `0.55×`。
- 均衡档 1：静止/步行 `p50 12.8/13.0ms`，DRS `0.66/0.69×`；高速飞行 `p50 12.9ms`、`p90 26.0ms`，DRS `0.55×`。
- 电影档 2：静止/步行 `p50 12.8/13.0ms`、`p90 25.5/26.0ms`，DRS `0.55×`；高速飞行 `p50 13.1ms`、`p90 26.0ms`，核心区最多 6 个区块未完成网格。
- **未证明 2K@90 包线**：本次 headless 会话的 p50 落在 `12.4–13.1ms`，对应约 76–81Hz 的刷新/调度周期，而不是 11.1ms。三档 p50 差异不超过 0.7ms，说明稳态瓶颈不在后处理分辨率；高速飞行的 p90 双周期帧和电影档 p90 才是主要缺口。需要在 90Hz 显示环境复测后才能声称 2K@90 达标。
- 电影档没有启用几何阴影贴图。three r185 的 `ShadowNode` 与自定义 TSL 地形材质直接组合会生成 `expected float` 错误；本轮已移除该节点，改用 GTAO 接触阴影 + 方向光高光，未把 SSR 宣称为硬件光追。

## 测试条件

| 项 | 值 |
|---|---|
| 视口 | 2560×1440，deviceScaleFactor=1 |
| 世界 | `world=natural&demo=1&fresh=1&seed=1337` |
| RD / FOV | 16 / 80° |
| 时间/天气 | 6000 / 晴天 |
| 预热 / 采样 | 15000ms / 5000ms 原始 rAF 帧间隔 |
| 浏览器 | Chrome Headless 158 |
| GPU | ANGLE Intel Iris Xe Graphics，Direct3D11，非 SwiftShader |
| 后端 | WebGPU 可用；运行时记录 WebGL2 回退路径 |
| 原始数据 | `docs/assets/wonder-r97/data/visual-quality-performance-results.json` |

## 分档数据

| 画质 | 场景 | p50 | p90 | p99 | DRS 终值 | 核心缺网格 |
|---|---|---:|---:|---:|---:|---:|
| 0 经典 | 静止 | 12.4 | 13.1 | 13.2 | 1.00 | 0 |
| 0 经典 | 步行 | 12.4 | 13.0 | 13.3 | 1.00 | 0 |
| 0 经典 | 高速飞行 | 12.9 | 13.2 | 38.3 | 0.55 | 0 |
| 1 均衡 | 静止 | 12.8 | 13.1 | 13.3 | 0.66 | 0 |
| 1 均衡 | 步行 | 13.0 | 13.1 | 13.6 | 0.69 | 0 |
| 1 均衡 | 高速飞行 | 12.9 | 26.0 | 50.8 | 0.55 | 0 |
| 2 电影 | 静止 | 12.8 | 25.5 | 38.4 | 0.55 | 0 |
| 2 电影 | 步行 | 13.0 | 26.0 | 39.2 | 0.55 | 0 |
| 2 电影 | 高速飞行 | 13.1 | 26.0 | 50.4 | 0.55 | 6 |

单位：毫秒。核心缺网格为 3×3 邻域内未同时具备 `mesh/wmesh` 的区块数。

## 切档尖峰

同一世界静止切档，首次与热切换各测一轮：

| 切换 | 首次 max | 热切换 max | 管线就绪 |
|---|---:|---:|---:|
| 1→2 | 141.0ms | 205.8ms | 约 713–793ms |
| 2→1 | 283.8ms | 129.4ms | 约 712–810ms |
| 1→0 | 114.8ms | 274.2ms | 约 718–1259ms |
| 0→1 | 152.3ms | 114.7ms | 约 713–721ms |

切档会重建后处理图并重置 DRS 自适应窗口；尖峰集中在切换瞬间，稳态恢复。浏览器功能回归中三档往返 0/1/2/0/2 均无黑屏、无材质编译错误、无管线残留。

## 地图缩放

| 世界 | 2048 格 | 8192 格 | 32768 格 | 512 格 |
|---|---:|---:|---:|---:|
| 自然 | 44.2ms | 42.9ms | 41.1ms | 37.5ms |
| 奇观 | 83.6ms | 60.5ms | 68.1ms | 42.6ms |

奇观世界多出八类文明地标扫描，单次同步重建仍低于 84ms；地图打开时 WASD/鼠标/触屏输入隔离与关闭后的指针恢复已在浏览器回归中通过。

## 复现

```powershell
node tools/perf_visual_quality.mjs --headless --width=2560 --height=1440 --rd=16 --fov=80 --ms=5000 --warm-ms=15000 --out=test/artifacts/perf/visual-quality/run-2026-12-03-clean
node test/visual_quality_browser_audit.mjs
```

浏览器功能验收：`docs/assets/wonder-r97/data/visual-quality-browser-report.json`，79/79 通过，`consoleErrors=0`、`shaderDiagnostics=0`、`softwareRenderer=false`。
