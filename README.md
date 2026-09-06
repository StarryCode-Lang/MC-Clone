# MCC

MCC 是一个可直接在浏览器中运行的程序化体素世界。项目包含自然世界和奇观世界、创造与生存玩法、昼夜天气、村庄与大型奇观、合成与熔炼、方块交互、生物、存档以及键鼠和触屏控制。

线上版本：[mcc.roberfan.chatgpt.site](https://mcc.roberfan.chatgpt.site/)

## 本地运行

需要 Node.js 20 或更新版本。

```text
npm install
npm run dev
```

打开 `http://localhost:8765/`。生产构建使用：

```text
npm run build
npm run preview
```

## 操作

- `W A S D` 移动；按住 `Shift` 向前冲刺。
- 空格跳跃；创造模式双击空格切换飞行，空格上升，`Shift + 空格` 快速上升，`Ctrl` 下降。
- 鼠标左键破坏或攻击，右键放置或使用，滚轮或数字键切换快捷栏。
- `E` 打开物品栏，`Q` 丢弃，`V` 切换生存与创造，`F5` 切换视角，`M` 切换声音。
- “开始游戏”和“继续游戏”都会一次进入当前世界；浏览器不允许锁定鼠标时仍可游玩，再次点击画面会继续尝试锁定。

## 代码结构

- `src/`：唯一的游戏运行时代码。
- `src/wasm/`：浏览器中的 WASM 内核、worker 和后端注册。
- `rust/mcvoxel/`：WASM 的 Rust 源码；编译产物不会提交。
- `test/`：规则测试、浏览器测试和真实渲染审计。
- `tools/`：WASM 构建、性能基准、缓存和生成一致性检查。
- `docs/`：架构和 Minecraft 对照记录。
- `.openai/hosting.json`：OpenAI Sites 的静态托管配置。

更详细的模块关系见 [docs/architecture.md](docs/architecture.md)，已完成的原版风格对照与明确边界见 [docs/minecraft-alignment.md](docs/minecraft-alignment.md)。

## 验证

```text
npm run typecheck
npm run build
npm run test:all
node tools/save_roundtrip_test.mjs
node test/render_audit.mjs
node test/fantasy_audit.mjs
```

`test:all` 检查玩法规则、方块表、WASM 光照、缓存编码、结构生成指纹、罗盘方向和浏览器交互。两个渲染审计分别检查普通世界的多后端完整性，以及城堡、水晶群、天空巨环三个奇观场景的帧率、绘制量和玩家周围 7×7 区块连续性。

## 调试参数

URL 可使用 `world=fantasy`、`seed=1337`、`rd=18`、`time=6000`、`weather=rain`。`demo=1&struct=citadel` 可直接查看指定奇观；可选值包括 `sky`、`ruin`、`dungeon`、`pyramid`、`wizard`、`circle`、`ring`、`wonder`、`citadel`、`colossus`、`crystal`、`ziggurat` 和 `continent`。

MCC 使用自制的程序化像素材质和简化玩法规则，不包含 Mojang 的原版资源包，也不兼容原版存档、网络协议或世界种子。
