# MCC

MCC 是一个可直接在浏览器中运行的程序化体素世界。项目包含自然世界和奇观世界、创造与生存玩法、昼夜天气、村庄与大型奇观、合成与熔炼、农业与流体、经验等级与护甲、生物 AI 与繁殖、方块交互、存档以及键鼠和触屏控制。 v2.2.0 继续加入：狼/猫/蜘蛛/幻翼/掠夺者/铁傀儡六种新生物（驯服、坐下、拴绳、箱子坐镇、苦力怕逃离、失眠夜袭）、盾牌格挡、弩、奶桶与官方蛋糕配方、酿造 II（虚弱药水与红石延长/荧石增强修饰）、官方钓鱼三档战利品与饵钓/海之眷顾、画（9 种画布）、绊线钩、命令 II（/seed /summon /effect /locate /sethome /home）、状态效果 HUD、成就与统计扩展、世界生成 v10（雪屋/掠夺者前哨站/沉船）。v2.1.0 加入：TNT 与通用爆炸、木门/铁门（红石供电开启）、蜘蛛网、玻璃瓶与药水、女巫、雪傀儡、鞍与骑猪、船、沙漠神殿、统计系统、红石触发音符盒。v2.0.0 加入：附魔台闭环与战斗·保护附魔（EPF 减伤体系）、苦力怕、红石 I、村民交易、经验球、难度分级、状态效果、展示框、成就、雷暴闪电、命令系统、音符盒与唱片机、雪片方块、水下呼吸与划水动画、存档备份轮转。

## 本地运行

长期使用推荐直接双击 `start.bat`。它会更新本地生产版本并打开 `http://127.0.0.1:8765/`；以后每次都使用这个固定地址，浏览器才能持续读取同一份本地存档。站点删除后不影响本地游戏。

需要 Node.js 20.19+ 或 22.12+。仓库已经有 `dist/` 时，即使没有安装项目依赖也能直接启动现有版本；需要从源码更新时，启动器会使用现有依赖重新构建。开发模式使用：

```text
npm ci
npm run dev
```

只有修改依赖声明时才使用 `npm install`，并提交同步更新的 lock 文件。

首次构建 WASM：

```text
rustup target add wasm32-unknown-unknown
node tools/build_wasm.mjs
```

生产构建也可手动使用：

```text
npm run build
npm run local
```

## 删除站点前迁移存档

浏览器会按域名隔离存档，线上站点的世界不会自动出现在本地地址。删除站点前必须完成一次迁移：

1. 打开尚未删除的线上站点，在主菜单点击“下载存档备份”，保存 JSON 文件。
2. 双击 `start.bat`，在本地主菜单点击“导入存档备份”，选择刚下载的文件。
3. 进入导入的世界并正常退出；以后始终从 `http://127.0.0.1:8765/` 运行。

备份会同时包含当前浏览器中的自然世界和奇观世界。建议保留 JSON 文件，换电脑或清理浏览器数据后也能恢复。

## 操作

- `W A S D` 移动；按住 `Shift` 向前冲刺。
- 空格跳跃；创造模式双击空格切换飞行，空格上升，`Shift + 空格` 快速上升，`Ctrl` 下降。
- 鼠标左键破坏或攻击，右键放置或使用，**中键选取方块**（创造模式把准星处方块放进手持格，含朝向/状态变体归一；生存模式切换到快捷栏中已有的那一格），滚轮或数字键切换快捷栏。
- `E` 打开物品栏，`Q` 丢弃，`V` 切换生存与创造，`F5` 切换视角，`M` 切换声音。
- `/` 打开命令条（`/help` 查看：/time /gamemode /tp /weather /xp /give /kill /heal）。
- “开始游戏”和“继续游戏”都会一次进入当前世界；浏览器不允许锁定鼠标时仍可游玩，再次点击画面会继续尝试锁定。
- 奇观世界新档（无存档时）会出生在最近的奇观地标旁并面朝它，而不是普通地形。

## 代码结构

- `src/`：唯一的游戏运行时代码。
- `src/wasm/`：浏览器中的 WASM 内核、worker 和后端注册；`mcvoxel.wasm` 是与源码同步的可追溯构建产物。
- `rust/mcvoxel/`：WASM 的 Rust 源码；修改后用上面的命令重建并重新跑 ABI/差分检查。
- `test/`：规则测试、浏览器测试和真实渲染审计。
- `tools/`：WASM 构建、性能基准、缓存和生成一致性检查。
- `docs/`：架构和 Minecraft 对照记录。
- `src/creative_icon_data.ts`：与物品库逻辑分离的静态像素图标数据，不包含运行时状态或 DOM 依赖。
- `.openai/hosting.json`：OpenAI Sites 的静态托管配置。

更详细的模块关系见 [docs/architecture.md](docs/architecture.md)，已完成的原版风格对照与明确边界见 [docs/minecraft-alignment.md](docs/minecraft-alignment.md)。

## 验证

- **npm run verify**（每波，~60s）：typecheck×5 + 全部契约 + 全部 node 侧步骤（并行）+ 浏览器 autotest 全量（62 项）+ 渲染冒烟（wasm/auto 两后端全断言）。
- **npm run verify:full**（天级/提交前）：verify + js/worker 渲染后端 + far/fantasy/viewpoints 审计 + 触屏审计。
- **npm run verify:quick**：跳过 typecheck 与 delta 差分（纯 UI/逻辑波次用）。
- **npm run test:all**：原全量编排保留（兼容每日自动化）。
- npm run test:long：20 分钟长测（改流送/生成时跑）。
器交互和触屏模拟。四个浏览器审计分别检查普通世界的多后端完整性、远景结构表面交接、城堡/水晶群/天空巨环的帧率与绘制量，以及五个高空奇观视点的核心区块连续性。`test:long` 运行 20 分钟重复探索路线，对比两圈的活动区块、缓存、JS 堆和 GPU 资源是否进入稳定平台。

结构生成版本写入 `src/config.ts` 的 `WORLDGEN_VERSION`，奇观缓存按版本隔离；升级生成算法时应同步更新 `tools/parity_baseline.json`，不能用覆盖旧数据的方式消除差异。

## 调试参数

URL 可使用 `world=fantasy`、`seed=1337`、`rd=18`、`time=6000`、`weather=rain`。`demo=1&struct=citadel` 可直接查看指定奇观；可选值包括 `sky`、`ruin`、`dungeon`、`pyramid`、`wizard`、`circle`、`ring`、`wonder`、`citadel`、`colossus`、`crystal`、`ziggurat` 和 `continent`。

MCC 使用自制的程序化像素材质和简化玩法规则，不包含 Mojang 的原版资源包，也不兼容原版存档、网络协议或世界种子。
