# 奇观世界 · 第二纪元：截图、参考图与跨主机复算

## 截图清单

- `test/artifacts/wonder-civ/jupiter-sky.png`：木星巨行星 + 环带 + 浮空巨构
- `test/artifacts/wonder-civ/mycelia.png`：菌丝王朝巨型菌盖群
- `test/artifacts/wonder-civ/aurelian.png`：极光圣环戴森环与环上城邦
- `test/artifacts/wonder-civ/jovian.png`：朱庇特云宫塔群
- `test/artifacts/wonder-civ/prism.png`：棱镜档案晶柱群
- `test/artifacts/wonder-civ/seraph.png`：炽天使座圣台巨像
- `test/artifacts/wonder-civ/titan.png`：泰坦锻炉浮空工业平台
- `test/artifacts/wonder-civ/voidchoir.png`：虚空圣咏倒悬大教堂
- `test/artifacts/wonder-civ/cloudreef.png`：云海礁三叠云环

## 参考图（设计灵感）

- [戴森环 / 恒星格栅](https://aka.doubaocdn.com/l/5UN4oeldKu)
- [黄色恒星大环](https://aka.doubaocdn.com/l/JWdvvXWjAN)
- [机械感戴森球](https://aka.doubaocdn.com/l/zkBKngIBsG)
- [蓝色发光同心环](https://aka.doubaocdn.com/l/VmInadI9FK)
- [轨道环形城市](https://aka.doubaocdn.com/l/VqmV3CaHXf)
- [云海漂浮首都](https://aka.doubaocdn.com/l/yQOv7q0TbB)
- [气态巨行星上的环形浮空城](https://aka.doubaocdn.com/l/VwrkJiD5i0)
- [深空圆盘城市](https://aka.doubaocdn.com/l/8f3mihSsjU)

## 云主机复算

在 Linux 云主机重新 clone `67391aa` 后：

- `npm run typecheck` 通过。
- `wonder_civ_count --radius=2048`：70,654,273 方块 / 5,072 站点 / 71 文明站点 / 58,140 区块，`passed=true`。
- `wonder_civ_count --radius=4096`：238,397,564 方块 / 22,115 站点 / 241 文明站点 / 210,251 区块，`passed=true`。
- `wonder_site_census --radii=4096,8192,16384,24576`：22,115 / 81,881 / 323,956 / 725,947，与本地结果逐位一致。

说明：云主机为软件 WebGL，渲染帧率不可用于性能结论；计数只依赖 CPU，结果可复算。

## 参数修正

定点演示参数是 `?struct=aurelian|voidchoir|mycelia|prism|titan|jovian|seraph|cloudreef`，不是 `?structure=`；`?struct=` 会跳过出生点锚定，直接把相机放到对应文明。
