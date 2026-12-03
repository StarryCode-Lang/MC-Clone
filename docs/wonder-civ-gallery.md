# 奇观世界 · 第二纪元：R97 截图与本地复算

## 截图清单

R97 八类近景统一使用仓库内相对路径，均由本地 Intel Iris Xe 硬件 GPU 的 headless Chrome 强制网格后拍摄；不使用旧外链替代。

| 图像 | 本地路径 | 内容 |
| --- | --- | --- |
| 极光圣环 | `docs/assets/wonder-r97/aurelian-close.png` | 戴森环与环上城邦 |
| 虚空圣咏 | `docs/assets/wonder-r97/voidchoir-close.png` | 倒悬大教堂 |
| 菌丝王朝 | `docs/assets/wonder-r97/mycelia-close.png` | 巨型菌盖群 |
| 棱镜档案 | `docs/assets/wonder-r97/prism-close.png` | 晶柱阵列与档案立方 |
| 泰坦锻炉 | `docs/assets/wonder-r97/titan-close.png` | 浮空工业平台与发动机 |
| 朱庇特云宫 | `docs/assets/wonder-r97/jovian-close.png` | 三层云环与塔群 |
| 炽天使座 | `docs/assets/wonder-r97/seraph-close.png` | 圣台巨像与翼 |
| 云海礁 | `docs/assets/wonder-r97/cloudreef-close.png` | 三叠云环与云塔 |

`test/artifacts/wonder-civ/*-close.json` 保存每类的中心、相机、强制网格统计与 renderer；旧全景图仅作历史文件名，不替代本轮近景证据。

## 参考图（设计灵感）

- [戴森环 / 恒星格栅](https://aka.doubaocdn.com/l/5UN4oeldKu)
- [黄色恒星大环](https://aka.doubaocdn.com/l/JWdvvXWjAN)
- [机械感戴森球](https://aka.doubaocdn.com/l/zkBKngIBsG)
- [蓝色发光同心环](https://aka.doubaocdn.com/l/VmInadI9FK)
- [轨道环形城市](https://aka.doubaocdn.com/l/VqmV3CaHXf)
- [云海漂浮首都](https://aka.doubaocdn.com/l/yQOv7q0TbB)
- [气态巨行星上的环形浮空城](https://aka.doubaocdn.com/l/VwrkJiD5i0)
- [深空圆盘城市](https://aka.doubaocdn.com/l/8f3mihSsjU)

## 本地原始 JSON 复算

R97 以当前本地源码和以下原始 JSON 为准，不依赖云主机：

- `docs/assets/wonder-r97/data/wonder-site-census-r97-final.json`：2048 / 4096 / 8192 / 16384 半径分别为 5,048 / 22,022 / 81,420 / 321,887 个 `sites`，文明站点分别为 47 / 148 / 593 / 2,289。
- `docs/assets/wonder-r97/data/wonder-count-2048-r97-final.json`：2048 半径非自然方块、去重区块与 `passed` 的最终值以该文件为准。
- 每个 census 报告的 `sites` 与 58 行 `rows[].sites` 之和一致，`civSites` 与八类文明分项之和一致。
- 4096、8192、16384 当前只有站点普查 JSON，不得外推其非自然方块数、去重区块数或 `passed`。

复现命令：

```powershell
node tools/wonder_civ_count.mjs --radius=2048 --min=100000 --seed=1337 --out=test/artifacts/wonder-count-2048-r97-final.json
node tools/wonder_site_census.mjs --radii=2048,4096,8192,16384 --seed=1337 --out=test/artifacts/wonder-site-census-r97-final.json
```

字段定义、`radius + ext` 边界及验收限制见 `docs/wonder-r97-acceptance.md`。旧版计数与云主机结论均不作为 R97 证据。

## 参数修正

定点演示参数是 `?struct=aurelian|voidchoir|mycelia|prism|titan|jovian|seraph|cloudreef`，不是 `?structure=`；`?struct=` 会跳过出生点锚定，直接把相机放到对应文明。
