# MCC

浏览器体素沙盒，支持自然世界、奇观世界、下界和末地，以及生存、创造、存档和触屏操作。纹理、音效和建筑由程序生成。

## 运行

需要 Node.js 22.18+。Windows 可双击 `start.bat`，也可运行 `npm ci` 后执行 `npm run local`。固定使用同一浏览器和地址可继续读取本地存档。开发模式使用 `npm run dev`，发布产物通过 `npm run build` 生成到 `dist/`。

主菜单可导出、导入和恢复世界备份。备份可以跨运行地址迁移。世界种子和玩家修改属于存档，区块缓存可重建。

`WASD` 移动，`Shift` 冲刺，空格跳跃，`E` 打开背包，`V` 切换模式，`F5` 切换视角。创造模式双击空格起飞，`Ctrl` 下降，飞行中按 `X` 切换极速。左键破坏或攻击，右键放置或使用。

## 画面

视距默认根据输出像素自动选择。也可以在设置中指定真实区块视距。地平线使用独立的地形和结构远景。均衡档使用轻量抗锯齿、接触阴影和泛光，电影档提高采样并加入屏幕空间反射。

可用地址参数 `?world=fantasy&demo=1&struct=titan` 查看泰坦锻炉。`?rd=16` 覆盖区块视距，`?drs=0` 固定分辨率用于对照测量。

## 开发与验证

- `src/` 游戏代码，`public/` 离线缓存入口，`rust/mcvoxel/` WASM 内核源码。
- `npm run verify` 检查类型、玩法契约和浏览器行为。缩短或扩展覆盖可用 `verify:quick`、`verify:full`。
- `npm run perf:visual-quality` 采样 2560×1440 的静止、步行和极速飞行，支持通过 `--world fantasy` 调整场景。
- 修改 Rust 内核后，安装 `wasm32-unknown-unknown` 目标并运行 `node tools/build_wasm.mjs`。修改世界生成后，更新生成版本并重新比对区块指纹。

[MIT](LICENSE) © 2026 StarryCode-Lang
