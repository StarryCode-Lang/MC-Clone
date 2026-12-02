# 奇观世界 R97 八文明巨构验收

- 代码提交：`00c0d29`（远端 `main`，由 `5c6bc91` 同步）
- 源码：`src/wonder_civ.ts`（1133 行改动）、`src/worldgen.ts`（净空裁剪）、`tools/parity_baseline.json`
- 验证：`npm run typecheck` PASS；`npm run test:contracts` PASS（96 项）；`npm run build` PASS；结构奇偶契约 PASS

## 单存档非自然造物

- 2048 半径：`uniqueNonNaturalBlocks = 70,797,068`，`sites = 5,023`，`civSites = 22`，`passed = true`
- 4096 半径站点普查：`sites = 21,952`，`civSites = 78`
- 8192：`81,173 / 346`；16384：`320,979 / 1,381`
- 阈值：`minRequired = 100,000`

## 八类近景实拍

| 文明 | 巨构 | 截图 |
|---|---|---|
| aurelian | 极光圣环 / 戴森环 + 太阳晶核 | https://aka.doubaocdn.com/s/QJtlBVyaSL |
| voidchoir | 虚空圣咏 / 倒悬黑曜大教堂 | https://aka.doubaocdn.com/s/LiwStaVVdp |
| mycelia | 菌丝王朝 / 巨型菌盖梯田 | https://aka.doubaocdn.com/s/fHqa6mZikn |
| prism | 棱镜档案 / 晶柱阵列 + 档案立方 | https://aka.doubaocdn.com/s/Q6BDKMjM9s |
| titan | 泰坦锻炉 / 行星发动机 | https://aka.doubaocdn.com/s/ndk2lpfcIP |
| jovian | 朱庇特云宫 / 三层云环 + 天梯 | https://aka.doubaocdn.com/s/BmYCTxVm1N |
| seraph | 炽天使座 / 200 格巨像 + 六翼 | https://aka.doubaocdn.com/s/C8tEgiwT5a |
| cloudreef | 云海礁 / 三叠云甲板 | https://aka.doubaocdn.com/s/bN8wHbIIVx |

## 远端与本地

- 仓库：https://github.com/StarryCode-Lang/MC-Clone
- R97 提交：https://github.com/StarryCode-Lang/MC-Clone/commit/00c0d29d5e9d5ba25b5ae6f69d7ff908b84b266d
- 验收脚本：https://github.com/StarryCode-Lang/MC-Clone/blob/main/test/civ_close_shot.mjs
- 本地工程已合并：`C:\Users\Saturn\Desktop\Minecraft Clone` 已执行 `git pull --ff-only origin main`，从 `67391aa` 快进到 `00c0d29`。
