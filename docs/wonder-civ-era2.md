# 奇观世界 · 第二纪元：多文明巨构 + 木星天空

## 目标

把「奇观世界（fantasy）」从单个巨型地标，推进到**多文明、宇宙尺度、建在木星大气层**的完整图景；同时保证非自然造物总量可复算，并保留可截图、可复查的证据。

## 本轮新增

### 1. 8 类文明巨构（`src/wonder_civ.ts`）

| 类型 | 名称 | 形态 | Cell / 运行时 Ext |
| --- | --- | --- | --- |
| `aurelian` | 极光圣环 | 戴森环 + 正交双环 + 太阳晶核 + 环上城邦 + 太阳帆 | 448 / 295 |
| `voidchoir` | 虚空圣咏 | 镂空云环 + 倒悬黑曜大教堂 + 7 座倒锥尖塔 + 钟室 + 垂链 | 448 / 243 |
| `mycelia` | 菌丝王朝 | 中央菌柄 + 螺旋梯田 + 5 个巨型菌盖 + 菌褶 + 菌丝桥 + 孢子灯 | 448 / 192 |
| `prism` | 棱镜档案 | 9 根六角晶柱 + 玻璃档案立方 + 数据环 + 倒悬晶刺 | 448 / 192 |
| `titan` | 泰坦锻炉 | 浮空工业平台 + 发动机 + 巨齿轮 + 烟囱 + 活塞群 + 吊臂 | 448 / 262 |
| `jovian` | 朱庇特云宫 | 三层云环 + 云上宫殿 + 6 塔 + 环形柱廊 + 直插 H-8 的天梯 | 448 / 288 |
| `seraph` | 炽天使座 | 浮空圣台 + 172 格高巨像 + 光环 + 四翼 + 24 柱廊 | 448 / 474 |
| `cloudreef` | 云海礁 | 三叠镂空云环 + 云塔 + 下垂云根 + 小灯塔 | 224 / 186 |

表中 Ext 是 `CIV_STRUCTURES` 经 `ceil(设计 Ext × 1.28)` 后的运行时包围盒半宽，也是 `radius + ext` 站点筛选实际使用的值；巨像“172 格高”是 R96 设计坐标，经几何放大后约为 220 格。

R97 密度与尺度升级：七类主文明网格由 512 收紧为 448（缩减 12.5%），云海礁网格由 256 收紧为 224（同样缩减 12.5%）；几何围绕站点中心与地表高度统一放大 `1.28` 倍；文明互斥半径由 360 收紧为 320（缩减 11.1%），出生点净空改为 720。仍采用薄壳/镂空几何，不主动清空地形。更高的几何尺度与更密的站点网格叠加，但块数仍按 stamp 实写结果统计，不把包围盒体积当作造物量。

设计纪律：

- 全部纯函数、零 `Math.random`，同种子逐位可复现。
- 所有几何先按当前区块 `x/z` 裁剪，只在空中写块，不清空地形。
- 用「壳 + 环 + 窗 + 鳍 + 雕像」而非实心体，保证细节和薄壳性能。
- `civSpot` 只落低地/海面之上（`heightAt <= 96`，`cloudreef <= 112`），并且**出生点 720 格内留空**，避免默认 RD=48 的加载圈被 8 类巨构挤满。

接入点：

- `src/worldgen.ts`：`STRUCTURES` 表尾展开 `CIV_STRUCTURES`；`SCALE_CUE_KINDS` 追加 7 类；`wonderSpawnAnchor` 追加 8 类扫描；`STRUCTURES` 改为 `export` 供计数/审计使用。
- `src/demo.ts`：`?structure=aurelian|voidchoir|...` 可直接取景。

### 2. 木星天空（`src/render.ts` + `src/main.ts`）

- 新增程序化 **1024×512 木星条带纹理**：暖褐/奶油色带、湍流、 大红斑涡旋、稀薄环带。
- 低垂在天空的 **半径 168 格气态巨行星**，位于天空穹顶内，随相机移动，永远占据远景。
- 奇观世界的天空顶部/地平线颜色压成木星暖褐色；云层染色为奶油/琥珀色。
- 只增加 **2 个 draw call**（球体 + 环带），无后处理成本。
- `?hand=0` 可隐藏第一人称手持方块，供截图/演示。

### 3. 计数与普查工具

- `tools/wonder_civ_count.mjs`：逐区块重放全部结构 stamp，统计**非自然方块数**（区块去重，不含地形、实体、宝箱）。
- `tools/wonder_site_census.mjs`：只扫描结构中心，统计**独立构筑物座数**，覆盖任意半径。

## R97 本地可复算结果（seed=1337）

计数只依据当前本地源码生成的原始 JSON。2048 半径非自然方块报告为 `docs/assets/wonder-r97/data/wonder-count-2048-r97-final.json`；站点普查报告为 `docs/assets/wonder-r97/data/wonder-site-census-r97-final.json`。完整字段定义与验收边界见 `docs/wonder-r97-acceptance.md`。

### 独立构筑物座数

| 半径 | sites | civSites |
| --- | ---: | ---: |
| 2048 | 5,048 | 47 |
| 4096 | 22,022 | 148 |
| 8192 | 81,420 | 593 |
| 16384 | 321,887 | 2,289 |

八类分项：

| 类型 | 2048 | 4096 | 8192 | 16384 |
| --- | ---: | ---: | ---: | ---: |
| aurelian | 5 | 15 | 100 | 335 |
| voidchoir | 1 | 13 | 56 | 248 |
| mycelia | 5 | 16 | 57 | 222 |
| prism | 5 | 13 | 42 | 175 |
| titan | 5 | 7 | 30 | 123 |
| jovian | 2 | 7 | 24 | 104 |
| seraph | 1 | 5 | 28 | 112 |
| cloudreef | 23 | 72 | 256 | 970 |
| **合计** | **47** | **148** | **593** | **2,289** |

`sites` 是结构中心通过 `radius + ext` 筛选后的实例数；`civSites` 仅合计上述八类。`rows[].sites` 求和已与每个半径的总数核对一致。旧版计数属于旧源码，不再作为 R97 结果。

### v41 复跑附记（2026-12-05，新 reach 口径）

在 v41 源码上以 `reach = radius + d.ext` 新口径重跑（seed 1337，radius 2048），结果与上文 R97 历史基线分属不同快照，上表 R97 数字保持冻结、不回改：

- 三项核心指标：`sites` **5,051**、`generatedInstances` **5,051**、`uniqueNonNaturalBlocks` **103,695,735**。
- 归因分解（对历史基线）：口径修复（枚举 reach 修正）`uniqueNonNaturalBlocks` +7,762,868；八文明几何定稿 +1,305,857（独立 stamp 口径 +1,308,030，与八类增量合计闭合）。
- 四档站点：2048 5,051/47；4096 22,024/148；8192 81,423/594；16384 321,893/2,292（sites / civSites）。
- 证据：`test/artifacts/regression/wonder-count-seed1337-r2048-v41.json`、`wonder-site-census-seed1337-v41.json`、`census-comparison-v41.json`；汇总 `test/artifacts/regression/phase1-report.md` §4–5。
- 旧中间值 102.39M 已作废，不作结论。

## 验收

- `npm run typecheck` 通过。
- `node test/fantasy_audit.mjs`：3 个场景 `coreMissing=0`，fps 85.6–87.4，`errors=[]`。
- R97 八类文明近景已落盘到 `docs/assets/wonder-r97/`，清单与逐类说明见 `docs/wonder-civ-gallery.md`；`test/artifacts/wonder-civ/audit.json` 记录相机、网格与 renderer。
- 木星天空图未纳入本轮八类近景验收；旧文件名 `jupiter-sky.png` 不构成本轮图像证据。

## 性能说明

`tools/perf_probe.mjs` 的基准场景是 `world=natural`，8 类文明巨构只存在于 `fantasy` 世界，因此**不会进入该基准的生成路径**。当前机器上 2K 实测出现 29–56 fps 的波动，同时段有用户浏览器标签和后台进程占用 GPU；这与文明巨构无关，不能作为 `fantasy` 存档的性能结论。`fantasy_audit` 的 85–87 fps 是奇观世界在本机的直接证据。

## 复现命令

```powershell
npm run typecheck
node tools/wonder_civ_count.mjs --radius=2048 --min=100000 --seed=1337 --out=test/artifacts/wonder-count-2048-r97-final.json
node tools/wonder_site_census.mjs --radii=2048,4096,8192,16384 --seed=1337 --out=test/artifacts/wonder-site-census-r97-final.json
node test/fantasy_audit.mjs
node test/wonder_civ_showcase.mjs
node test/fantasy_sky_shot.mjs
```
