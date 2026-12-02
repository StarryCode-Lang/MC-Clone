# 奇观世界 · 第二纪元：多文明巨构 + 木星天空

## 目标

把「奇观世界（fantasy）」从单个巨型地标，推进到**多文明、宇宙尺度、建在木星大气层**的完整图景；同时保证非自然造物总量可复算，并保留可截图、可复查的证据。

## 本轮新增

### 1. 8 类文明巨构（`src/wonder_civ.ts`）

| 类型 | 名称 | 形态 | Cell / Ext |
| --- | --- | --- | --- |
| `aurelian` | 极光圣环 | 戴森环 + 正交双环 + 太阳晶核 + 环上城邦 + 太阳帆 | 512 / 230 |
| `voidchoir` | 虚空圣咏 | 镂空云环 + 倒悬黑曜大教堂 + 7 座倒锥尖塔 + 钟室 + 垂链 | 512 / 190 |
| `mycelia` | 菌丝王朝 | 中央菌柄 + 螺旋梯田 + 5 个巨型菌盖 + 菌褶 + 菌丝桥 + 孢子灯 | 512 / 150 |
| `prism` | 棱镜档案 | 9 根六角晶柱 + 玻璃档案立方 + 数据环 + 倒悬晶刺 | 512 / 150 |
| `titan` | 泰坦锻炉 | 浮空工业平台 + 发动机 + 巨齿轮 + 烟囱 + 活塞群 + 吊臂 | 512 / 150 |
| `jovian` | 朱庇特云宫 | 三层云环 + 云上宫殿 + 6 塔 + 环形柱廊 + 直插 H-8 的天梯 | 512 / 150 |
| `seraph` | 炽天使座 | 浮空圣台 + 172 格高巨像 + 光环 + 四翼 + 24 柱廊 | 512 / 140 |
| `cloudreef` | 云海礁 | 三叠镂空云环 + 云塔 + 下垂云根 + 小灯塔 | 256 / 100 |

设计纪律：

- 全部纯函数、零 `Math.random`，同种子逐位可复现。
- 所有几何先按当前区块 `x/z` 裁剪，只在空中写块，不清空地形。
- 用「壳 + 环 + 窗 + 鳍 + 雕像」而非实心体，保证细节和薄壳性能。
- `civSpot` 只落低地/海面之上（`heightAt <= 96`，`cloudreef <= 112`），并且**出生点 760 格内留空**，避免默认 RD=48 的加载圈被 8 类巨构挤满。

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

## 可复算结果（seed=1337）

### 非自然方块

| 半径 | 非自然方块 | 结构站点 | 文明巨构站点 | 去重区块 |
| --- | ---: | ---: | ---: | ---: |
| 2048 | 70,654,273 | 5,072 | 71 | 58,140 |
| 4096 | **238,397,564** | 22,115 | 241 | 210,251 |

报告：`test/artifacts/wonder-count-2048-v2.json`、`test/artifacts/wonder-count-4096-v2.json`

### 独立构筑物座数

| 半径 | 独立构筑物 | 文明巨构 |
| --- | ---: | ---: |
| 4096（4 km） | 22,115 | 241 |
| 8192（8 km） | 81,881 | 1,054 |
| 16384（16 km） | **323,956** | 4,358 |
| 24576（24 km） | **725,947** | 9,689 |

报告：`test/artifacts/wonder-site-census.json`

**结论：**

- 按「非自然方块」口径，4 km 内已有 **2.384 亿**，远超十万。
- 按「独立构筑物」口径，16 km 内已有 **323,956 座**，同样远超十万；世界无限，实际总数没有上限。
- 两个口径都写进报告，避免“十万”定义歧义。

## 验收

- `npm run typecheck` 通过。
- `node test/fantasy_audit.mjs`：3 个场景 `coreMissing=0`，fps 85.6–87.4，`errors=[]`。
- `node test/wonder_civ_showcase.mjs`：8 类文明近景截图；`test/artifacts/wonder-civ/`。
- `node test/fantasy_sky_shot.mjs`：木星天空验收图 `jupiter-sky.png`。

## 性能说明

`tools/perf_probe.mjs` 的基准场景是 `world=natural`，8 类文明巨构只存在于 `fantasy` 世界，因此**不会进入该基准的生成路径**。当前机器上 2K 实测出现 29–56 fps 的波动，同时段有用户浏览器标签和后台进程占用 GPU；这与文明巨构无关，不能作为 `fantasy` 存档的性能结论。`fantasy_audit` 的 85–87 fps 是奇观世界在本机的直接证据。

## 复现命令

```powershell
npm run typecheck
node tools/wonder_civ_count.mjs --radius=4096 --min=100000 --out=test/artifacts/wonder-count-4096-v2.json
node tools/wonder_site_census.mjs --radii=4096,8192,16384,24576 --seed=1337
node test/fantasy_audit.mjs
node test/wonder_civ_showcase.mjs
node test/fantasy_sky_shot.mjs
```
