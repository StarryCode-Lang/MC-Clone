# MCC

一个可直接在浏览器中运行的程序化体素世界（Three.js WebGPU + Rust WASM 内核，TypeScript + Vite）。纹理、音效、模型全部程序化生成，零素材文件。

- **两种世界**：自然世界（村庄、矿井、要塞、下界、末地…）与奇观世界（大金字塔、巴别塔、哥特大教堂、太空电梯等时代地标，地平线即可见剪影）
- **玩法**：生存/创造、合成熔炼酿造附魔、红石 I–V、农业流体、钓鱼、药水、附魔、村民交易与袭击、Boss（凋灵/末影龙）、成就统计
- **生物**：多种生物（含驯服/繁殖/变体/工作方块 AI）
- **体验**：昼夜天气、键鼠 + 触屏双操控、程序化音效与空间化声像、本地存档 + 备份轮转
- **性能**：本机（Intel Iris Xe 集显、ANGLE D3D11、真实 GPU）**2560×1440** 实测：稳态（站定）仍 **90.0–90.2fps**，p50/p95 11.1/11.3–11.5ms，超帧 0，`coreMissing` 恒 0；105 m/s 直线飞行 + 左右扫视时 **78–84fps**（超帧 6–13%，`test/artifacts/perf/f2k-r{1,2}-*.json`）。做法：视距按输出像素定标（2K→16、1080p→32、更小→48）、worker 网格回包排队后每帧最多落地 4 个（高速飞行时平均 2.4 个）、派发名额按「近景 / 远景标记」拆分、DRS 兜底（贴壁抖动只降一档 0.92× 且不来回跳）、流送收敛守卫（过期回包重派 + 核心区无网格区块每帧补 2 个）。口径与逐项归因见 [docs/perf-optimization.md](docs/perf-optimization.md)：移动时 fps 低于稳态是「细节到得快、几何变多」的已知代价（在飞时可见区块网格数 373 → 761、三角面 58 万 → 106 万），不是新引入的像素成本。换更强硬件时阈值可重定标跑更高画质（4K120），机制不变。

当前版本 **v12.4.0**。原版对齐账本与刻意简化边界见 [docs/minecraft-alignment.md](docs/minecraft-alignment.md)。

## 本地运行

需要 Node.js 22.18+。

- Windows：双击 `start.bat`（更新本地生产版并打开 `http://127.0.0.1:8765/`，固定地址才能持续读取同一份本地存档）
- macOS/Linux：`npm run local`

开发模式：

```text
npm ci
npm run dev
```

首次重编 WASM（改 `rust/mcvoxel/` 后）：

```text
rustup target add wasm32-unknown-unknown
node tools/build_wasm.mjs
```

## 存档与迁移

浏览器按域名隔离存档。删除线上站点前先迁移：线上主菜单「下载存档备份」存 JSON → 本地主菜单「导入存档备份」选择该文件 → 从 `http://127.0.0.1:8765/` 继续游戏。JSON 同时覆盖自然与奇观世界，建议长期保留。

- 存档按世界类型分槽：奇观 `default`、自然 `natural-v1`、下界 `nether-v1`、末地 `end-v1`；存档内 `worldStyle` 带 `WORLDGEN_VERSION` 标记，版本不匹配的旧档不会被误读覆盖。
- 落盘为「固定段 + 每区块分片」的分段格式；读取时先找分段清单，清单缺失或任一层指纹不符则回退旧版单条大记录；首次分段写入成功后在同一事务里删除旧记录，完成干净迁移。备份、恢复、清档路径同时兼容新旧两种格式。
- 世界种子、玩家物品栏、实体与各子系统状态随存档单独回放，区块缓存可丢弃重建，不能依赖缓存保留编辑。
- 浏览器验收使用隔离临时 profile 与端口，未读取、覆盖或删除用户日常 profile 中的真实自然/奇观存档；真实日常 profile 的存档合并链路本轮未单独压测。

## 操作

- `WASD` 移动，`Shift` 冲刺；空格跳跃（创造双击空格飞行，`Ctrl` 下降）
- **极速飞行**：仅创造模式且已飞行时按 `X` 切换（生存模式按 X 不开启）；开启后水平/垂直目标速度严格为加速飞行的 5 倍（加速飞行 21 m/s → 极速目标 105 m/s）。1.5s 飞行采样实测水平约 96.84 m/s，差值为起步加速与采样窗口误差。该状态为会话态，退出创造、落地、死亡、暂停/失焦或读档时自动复位；触屏另有 ⚡ 极速按钮。
- 左键破坏/攻击，右键放置/使用，中键选取方块；滚轮/数字键切快捷栏
- `E` 物品栏，`Q` 丢弃，`V` 生存/创造切换，`F5` 视角，`M` 声音，`/` 命令条（`/help`）
- 浏览器不允许锁定鼠标时仍可游玩，点击画面会继续尝试锁定

## 验证

| 命令 | 内容 |
|---|---|
| `npm run verify` | typecheck + 全部契约（`test/contracts_manifest.mjs` 为事实源，91 个契约分 5 组进程内复用）+ node 侧步骤 + 结构奇偶分片 + 浏览器 autotest（104 例，分片并行，父进程校验用例并集） |
| `npm run verify:full` | verify + delta 模糊测试深层档（3000 步）+ 双渲染冒烟 + 远景/奇观/视点/触屏/窄屏/模式钮审计 |
| `npm run verify:quick` | 日常快速抽查（增量 typecheck + 核心契约抽样 + 工具检查 + 结构奇偶分片） |
| `npm run test:contracts` | 纯 node 契约集（CI static job 用这条） |
| `npm run test:ux` / `npm run test:touch` | 真实浏览器 UX 走查 / 触屏多视口审计 |

契约清单以 `test/contracts_manifest.mjs` 为事实源；`WORLDGEN_VERSION`（`src/config.ts`）升级时须同步 `tools/parity_baseline.json`，不得覆盖旧基线消除差异。

最终 release 轮证据（`test/artifacts/r95-candidate/`）：独立 typecheck 与生产 build PASS；`verify:full` 最终有效轮 120/120、0 FAIL、0 aborted（376.3s，浏览器 autotest 4 分片 / 104 例）；真实 Chrome 验收 63/63、0 console error。基线轮 `verify:full` 退出码 1（失败短路），不存在同合同完整成功基线轮，测试耗时不作减半比较。

## 画面

2560×1440 实拍巡检（`test/artifacts/visual/`）确认方块贴图映射、树木草叶、水面沙滩、生物模型与光照、昼夜天空均正常。近景锐度用"图集缩小时最近邻 mip"、天空云层用 256px 软边 fbm 贴图、水面加太阳镜面高光；这三项在 2K `rd=16` 复测下稳态仍是 90fps（p50 恒 11.1ms）。细节与代价见 [docs/perf-optimization.md](docs/perf-optimization.md)「画面质量」一节。

## 代码结构

- `src/` 游戏运行时 · `src/wasm/`（WASM 内核 + worker；构建产物入库，CI 用重建产物跑差分与生成一致性校验）· `rust/mcvoxel/` Rust 源码
- `test/` 契约/浏览器/渲染审计 · `tools/` 构建与诊断探针（见 [tools/README.md](tools/README.md)）· `docs/` 架构与对齐记录

模块关系详见 [docs/architecture.md](docs/architecture.md)。

## 调试参数

URL 支持 `world=fantasy|nether|end`、`seed=1337`、`rd=18`、`time=6000`、`weather=rain`；`demo=1&struct=` 直达指定奇观/结构（可选 `mountain/sky/ruin/pyramid/wizard/circle/ring/wonder/citadel/colossus/crystal/ziggurat/continent`）；`pr=` 可覆盖像素比（手动兜底，见性能文档）。

本项目不含 Mojang 原版资源包，不兼容原版存档、网络协议或世界种子。

## 许可证

[MIT](LICENSE) © 2026 StarryCode-Lang。本项目为独立实现（程序化生成纹理/音效/模型，零官方素材），与 Mojang/Microsoft 无关联。
