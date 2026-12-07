# MCC

浏览器体素沙盒，支持自然世界、奇观世界、下界和末地，以及生存、创造、存档和触屏操作。纹理、音效和建筑由程序生成。

## 运行

需要 Node.js 22.18+。Windows 可双击 `start.bat`，脚本会按需安装依赖并构建生产版本，在默认浏览器打开 `http://127.0.0.1:8765/`。

手动运行时，先在项目目录执行 `npm ci`。开发使用 `npm run dev`，预览发布版本先执行 `npm run build`，成功后再执行 `npm run preview`。两者默认使用 8765 端口，一次启动一个。构建会生成 `dist/`，也可用 `npm run local` 打开已经构建好的版本。

## 操作与存档

`WASD` 移动，`Shift` 冲刺，空格跳跃，`Esc` 暂停，`E` 打开背包，`V` 切换模式，`F5` 切换视角。创造模式双击空格起飞，`Ctrl` 下降，飞行中按 `X` 切换极速。左键破坏或攻击，右键放置或使用。

生存背包有 27 格储物栏、9 格快捷栏和 2×2 合成区。工作台提供 3×3 合成区。用鼠标移动物品堆，右键可取半堆或放一件。

存档保存在当前浏览器配置和站点地址下。切换浏览器、端口或在 `localhost` 与 `127.0.0.1` 之间切换前，可在主菜单导出备份，再到目标地址导入。主菜单也提供恢复备份入口。区块缓存可根据世界种子和存档重建。

## 画面

视距默认根据输出像素自动选择。也可以在设置中指定真实区块视距。地平线使用独立的地形和结构远景。均衡档使用轻量抗锯齿、接触阴影和泛光，电影档提高采样并加入屏幕空间反射。

奇观世界在可见区内持续使用同一套完整体素网格，建筑和地形都来自真实区块。区块在视野边缘外提前生成，雾线只向已经提交网格的区域扩张。默认流送 16 个区块，设置可手动调整。飞得超过流送速度时，雾线会暂时收近，直到前方区块就绪。

可用地址参数 `?world=fantasy&demo=1&struct=titan` 查看泰坦锻炉。`?rd=16` 覆盖区块视距，`?drs=0` 固定分辨率用于对照测量。

2560×1440 下，飞行时区块生成和网格更新仍会带来帧时间尖峰。现有实测尚未达到原生 2K 全场景稳定 90 FPS。

## 开发与验证

- `src/` 存放游戏代码，`rust/mcvoxel/` 存放 WASM 内核源码，`public/sw.js` 定义生产版离线缓存。游戏构建自带 WASM，日常运行只需 Node.js 工具链。
- `src/wonders/` 存放奇观生成和内部结构，`src/content/` 存放扩展方块、物品和生物数据，`src/rules/` 存放玩法规则，`src/storage/` 存放存档与缓存编解码，`src/ui/` 存放界面组件和交互状态。
- `test/` 顶层是回归入口与共用编排。`test/contracts/` 存放玩法用例，`test/browser/` 存放浏览器交互与画面审计，`test/checks/` 存放游戏模块和离线策略的直接检查。
- `tools/` 顶层提供本地服务、WASM 构建和导出扫描。数据与内核校验在 `tools/checks/`，性能探针在 `tools/perf/`，奇观统计在 `tools/world/`。
- 截图与报告默认写入 `test/artifacts/`。契约打包缓存位于 `node_modules/.tmp/contract-bundle-cache/`，每次 Node 回归后保留至多 128 MiB。
- `npm run verify` 检查类型、玩法契约和浏览器行为。可用 `npm run verify:quick` 抽查核心契约，或用 `npm run verify:full` 扩大覆盖。浏览器验证使用本机 Chrome、Edge 或 Chromium，也可通过 `CHROME_PATH` 指定。
- `npm test` 运行自动玩法检查，`npm run test:ux` 验证交互流程，`npm run test:backpack` 检查背包拖拽、分堆、回收和存档兼容。
- `npm run perf:visual-quality -- --world fantasy` 采样 2560×1440 下的静止、移动和飞行。对照测量时，固定分辨率、视距、画质和路径，并记录多轮帧时间。
- 修改 Rust 内核后，安装 `wasm32-unknown-unknown` 目标并运行 `node tools/build_wasm.mjs` 更新 WASM，再执行 `node tools/checks/delta_test.mjs --full` 和 `node tools/checks/worldgen_wasm_parity_test.mjs`。修改世界生成后，更新生成版本并重新比对区块指纹。

[MIT](LICENSE) © 2026 StarryCode-Lang
