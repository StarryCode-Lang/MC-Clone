# A 域 → 主控合并请求（main.ts / mesher.ts 不在 A 域，禁止 A 直接改）

## CR-01 main.ts：initCache 调用改为传世界家族（S4 接线）

- **文件**：`src/main.ts`（当前调用点约 579 行：`await initCache(SEED, !FANTASY_WORLD);`）
- **现状**：第二参是布尔 `!FANTASY_WORLD`，自然/下界/末地都落到 `natural` 命名空间，同种子同坐标三世界串档（旧缺陷来源）。
- **cache.ts 侧已实现的新签名**：
  ```ts
  export function initCache(seed: number, familyArg?: WorldFamily | boolean): Promise<boolean>
  ```
  - 传 `WorldFamily`（`'natural' | 'fantasy' | 'nether' | 'end'`）为新口径；
  - 兼容 shim：传 `true` → `natural`，`false` → `fantasy`（过渡用，接线完成后可移除布尔分支）；
  - 缺省参 → 读 `worldFamily()`。
- **建议 diff**：
  ```diff
  - await initCache(SEED, !FANTASY_WORLD);
  + await initCache(SEED, WORLD_FAMILY);
  ```
  并在 `src/main.ts` 顶部从 `./config` 补导入 `WORLD_FAMILY`（`NETHER_WORLD / END_WORLD / FANTASY_WORLD` 既有导入行旁）。
- **理由**：家族 + 生成版本 + 种子一起进缓存键；下界/末地不再共享 natural 命名空间。
- **验证方式**：
  1. `npm run typecheck` 通过；
  2. `node tools/cache_codec_test.mjs` 全绿（四家族键互不相同、同家族同种子稳定）；
  3. `node tools/save_idb_probe.mjs` 的 S4 段通过（同种子 1337、坐标 7,9 四世界键隔离、put/get 往返）。

## CR-02 mesher.ts：缓存只应存纯生成资料（编辑代际隔离，建议主控排期）

- **文件**：`src/mesher.ts:803`（释放路径 `cachePut(cx, cz, c.data, c.maxY)`）、`src/mesher.ts:1001-1015`（缓存命中后 `applyChunkEdits(c2)` 回放）。
- **现状**：释放入缓存的 `c.data` 是已被玩家编辑落格的区块数据；缓存命中后又在其上回放一次编辑表。编辑后底图被持久化，跨会话/跨世界复用，存在重复落格与脏底图风险。cache.ts 侧已做到家族/版本/种子隔离，但无法在编码层区分「纯生成」与「含编辑」数据。
- **建议方向（二选一，由主控定）**：
  1. **快照纯生成资料**：区块在首次被编辑前，把当时的生成数据快照入缓存；释放时入缓存的也应是未编辑底图，编辑永远走存档层回放（与现状 1013 行语义一致）；
  2. **编辑代际令牌**：缓存记录附带可验证的编辑代际/指纹，命中时代际不符即弃用缓存、回退生成。
- **理由**：S4 的键隔离只解决跨世界串档；脏底图问题属于 mesher 释放/命中路径，超出 A 域可改范围。
- **验证方式**：建议补一条浏览器用例——放置若干方块 → 卸载区块 → 重载 → 缓存命中后方块状态与编辑表一致，且不出现重复落格；回归 `node tools/save_roundtrip_test.mjs` 与缓存 codec 测试。

## CR-03 备注：worldgen.ts:61 注释口径待更新

`src/worldgen.ts:61` 注释仍写「initCache 命名空间只有 natural/fantasy 二值」。S4 后命名空间为四家族 + 版本 + 种子；注释随 CR-01 一并更新即可，无代码行为改动。
