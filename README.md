# MCC

一个可直接在浏览器中运行的程序化体素世界（Three.js WebGPU + Rust WASM 内核，TypeScript + Vite）。纹理、音效、模型全部程序化生成，零素材文件。

- **两种世界**：自然世界（村庄、矿井、要塞、下界、末地…）与奇观世界（大金字塔、巴别塔、哥特大教堂、太空电梯等 26 类时代地标，地平线即可见剪影）
- **玩法**：生存/创造、合成熔炼酿造附魔（488 配方）、红石 I–V、农业流体、钓鱼、药水、附魔 42 种、村民交易与袭击、Boss（凋灵/末影龙）、成就统计
- **生物**：27 种（含驯服/繁殖/变体/工作方块 AI）
- **体验**：昼夜天气、键鼠 + 触屏双操控、程序化音效与空间化声像、本地存档 + 备份轮转
- **性能**（Iris Xe 集显实测，3 次中位数）：fly 87.0 FPS、render 段 2.15ms、p95 11.3ms、>50ms 长帧 0、idle 贴 90Hz 上限；量化报告见 [docs/perf-optimization.md](docs/perf-optimization.md)

当前版本 **v12.4.0**。逐版本变更与原版对齐账本见 [docs/minecraft-alignment.md](docs/minecraft-alignment.md)。

## 本地运行

需要 Node.js 22.18+（默认开启 TypeScript 类型剥离；CI 与开发均用 26.x）。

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

## 存档迁移

浏览器按域名隔离存档。删除线上站点前先迁移：线上主菜单「下载存档备份」存 JSON → 本地主菜单「导入存档备份」选择该文件 → 从 `http://127.0.0.1:8765/` 继续游戏。JSON 同时覆盖自然与奇观世界，建议长期保留。

## 操作

- `WASD` 移动，`Shift` 冲刺；空格跳跃（创造双击空格飞行，`Ctrl` 下降）
- 左键破坏/攻击，右键放置/使用，中键选取方块；滚轮/数字键切快捷栏
- `E` 物品栏，`Q` 丢弃，`V` 生存/创造切换，`F5` 视角，`M` 声音，`/` 命令条（`/help`）
- 浏览器不允许锁定鼠标时仍可游玩，点击画面会继续尝试锁定

## 验证

| 命令 | 内容 |
|---|---|
| `npm run verify`（112 项 / ~25s） | typecheck + 91 契约 + 13 个 node 步骤 + 结构奇偶分片 + 浏览器 autotest 104 项（4 Chrome 分片） |
| `npm run verify:full`（120 项） | verify + delta 模糊 3000 步 + 双渲染冒烟 + 远景/奇观/视点/触屏/窄屏/模式钮审计 |
| `npm run verify:quick`（14 项 / ~7s） | 日常快速抽查 |
| `npm run test:contracts`（96 项 / ~10s） | 91 个契约（纯 node，CI 用） |
| `npm run test:ux` / `test:touch` | 真实浏览器 UX 走查（10 步） / 触屏三设备审计 |

契约清单以 `test/contracts_manifest.mjs` 为事实源；`WORLDGEN_VERSION`（`src/config.ts`）升级时须同步 `tools/parity_baseline.json`，不得覆盖旧基线消除差异。

## 代码结构

- `src/` 游戏运行时 · `src/wasm/`（WASM 内核 + worker；构建产物入库，CI 用重建产物跑差分与生成一致性校验）· `rust/mcvoxel/` Rust 源码
- `test/` 契约/浏览器/渲染审计 · `tools/` 构建与诊断探针（见 [tools/README.md](tools/README.md)）· `docs/` 架构与对齐记录

模块关系详见 [docs/architecture.md](docs/architecture.md)。

## 调试参数

URL 支持 `world=fantasy`、`seed=1337`、`rd=18`、`time=6000`、`weather=rain`；`demo=1&struct=citadel` 直达指定奇观（可选 `sky/ruin/dungeon/pyramid/wizard/circle/ring/wonder/citadel/colossus/crystal/ziggurat/continent`）。

本项目不含 Mojang 原版资源包，不兼容原版存档、网络协议或世界种子。

## 许可证

[MIT](LICENSE) © 2026 StarryCode-Lang。本项目为独立实现（程序化生成纹理/音效/模型，零官方素材），与 Mojang/Microsoft 无关联。
