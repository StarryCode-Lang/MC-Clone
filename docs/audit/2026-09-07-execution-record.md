# 2026-09-07 执行记录

开始基线：`41def8495ab9e765991b572e5107dea46de52971`。当前工作区仍为未提交差分；没有覆盖或删除用户数据。

## 已完成的工程修复

| 批次 | 状态 | 主要结果 |
| --- | --- | --- |
| B00 | 完成 | 差分/结构检查失败会返回非零；URL `rd`/`time=0` 优先级修正；autotest 检查 25 个必需用例和页面 rejection；render audit 区分 JS/WASM 路径，记录参数、后端、worker、提交 SHA 和 WASM SHA；drawCalls 口径修正。 |
| B01 | 完成 | 箱子/熔炉快速转移不再清零共享对象；合成先做容量预检并原子提交；游标物品进入存档并有无法归还时的掉落路径；键盘格操作可用。纯事务矩阵覆盖双向 1/32/64、部分合并、空槽、满目标、对象不别名及 4/9 产出，共 31 项。 |
| B02 | 完成 | 存档以 mutation revision 和 IndexedDB `complete/error/abort` 判定成功；`saveGame()` 返回 `SaveResult` 区分成功、未变化、忙碌、不可用和失败；失败保持 dirty；写入期间的新修订不会被旧事务清除。内容指纹排除 `savedAt`，未变化世界可以真正跳过重复写入。 |
| B03 | 完成 | 存档版本、种子、世界类型、有限坐标、物品槽、编辑索引、熔炉和实体数据校验；恢复实体幂等；存储初始化后再刷新继续按钮；旧 fantasy 存档保留兼容读取。事务同步抛错、put 抛错、error、abort 和不可用数据库均关闭失败路径。 |
| B04 | 完成 | 暂停停止物理、天气、生物、熔炼、流体、投射物、掉落物和粒子；容器统一释放输入；失焦/隐藏/指针锁丢失清理状态；暂停恢复不追赶时间。 |
| B05 | 完成 | worker 显式接收 seed/fantasy 上下文并重算出生点；主线程、WASM、worker 使用同一生成版本。5 个种子、30 个含负坐标区块、3,932,160 字节逐字节一致。 |
| B06 | 完成 | Rust/TS 统一 `EMITTER_STRIDE=20`，ABI version=2，检查 offset 排序、重叠、容量和内存边界；重建新的 WASM 二进制。5000 光源输入正确截断为 4096，最后记录有效且相邻 offset 表保持不变。 |
| B07 | 完成 | worker 光照缓存不再转移唯一缓存 buffer；缺缓存不伪造零区块；生成/光照所有权边界明确。 |
| B08 | 完成 | 请求使用 rid 账本；迟到/重复消息只结算一次；light 校验九区块版本；worker 死亡、超时、发送失败会回收并重排请求。浏览器故障注入直接覆盖超时、崩溃、发送失败、重复回复和迟到回复。 |
| B09 | 完成 | 缓存 miss、生成、mesh、light 队列不会因游标推进永久跳过；远近景交接保留旧覆盖并清理已释放 far 状态；低内存设备限制 worker 数量。 |
| B10 | 完成 | 编辑后 top/topType/maxY 摘要维护、光照扩容保留旧数组；worker 回放编辑后重算摘要；增量差分继续通过。 |
| B11 | 完成 | 缓存 namespace 绑定生成版本；pending/flush/配额/淘汰计账修正；损坏编码严格 miss；缓存测试全通过。 |
| B12/B13 | 完成 | 帧慢时流送预算下降；暂停和触屏使用不同预算；地图探索与重绘节流；熔炉 UI 节流；脏近景、far 与 horizon 共享帧预算；编辑回退快照复用当前区块数组，连续 `setBlock` 不再重复复制 128 KiB。性能、视点和 20 分钟长时审计均通过。 |
| B14 | 完成 | 区块卸载清理 stream 状态；实体、箭矢私有 geometry/material 释放；共享掉落资源不误 dispose；worker 数量按内存联动；mesh pool 命中统计修正。20 分钟两圈路线进入稳定平台；生物完整生命周期和头盔替换各 100 轮后对象数量均回到起点。 |
| B15 | 完成 | 村庄间距统一；水晶结构先确定随机描述再按区块裁剪；`WORLDGEN_VERSION=4` 并隔离缓存；结构基线更新为有说明的新指纹。 |
| B16 | 完成 | 交互统一从玩家眼睛射线；生物命中做墙体视线检查；投射物使用分段扫掠；珍珠传送检查玩家碰撞箱；入水前态与创造落地速度判断修正。54m/s 箭矢按 0.1 秒低帧步长连续 100 次均被单格墙截住并释放。 |
| B17 | 完成 | 菜单/设置 label 关联、`html.lang` 同步、Tab 不再被游戏快捷键拦截、物品格可键盘激活、失焦复位；减弱动效覆盖奇观 z 轴漂移。 |
| B18 | 完成 | 图标缓存；地图探索按跨区块更新、地图重绘节流；熔炉按变化或 100ms 更新。 |
| B19 | 完成（本地） | renderer 状态区分失败并停止绘制，失败时显示可见提示并提供 WebGL2 重试；SMAA 加载失败会释放加载锁并允许重试；像素比上限与 300% 选项一致；音量初始化采用持久设置。初始化失败、WebGL2 恢复、SMAA 失败/重试/并发抑制共 9 项通过；线上托管验证属于外部发布门。 |
| B20 | 完成 | `tsconfig.json` 已默认启用全仓 `strict`，主工程与 data/worldgen/worker/WASM 四个边界检查均为零错误；补充 `@types/three` 并将 TypeScript 固定为稳定的 5.9.3，避免 7.0 预览编译器在 Three.js 类型图上耗尽虚拟内存。SavedSlot、SaveData、WorldContext、worker 消息、WASM ABI、区块生命周期和全局调试面均有显式类型；main、mesher 已把 bench/demo/autotest/renderer/debug、TSL 材质、Steve、远景和地平线职责拆出。Three.js TSL 上游声明缺失的 6 个位置采用逐行、带原因的预期错误边界，没有关闭文件或项目检查。严格检查同时发现并修正下蛋和拾取音效把波形误传为滤波器类型的问题。 |
| B21 | 完成 | Node/Rust/WASM 文档、启动失败短路、直接依赖与 Node engines、审计证据字段、端口隔离、GitHub Actions 冷安装静态/WASM 校验和真实渲染产物更新均已落地；结构指纹临时 bundle 可安全并发并精确清理。稳定 TypeScript 固定为 5.9.3，npm 官方 registry 的生产与完整依赖审计均为 0 vulnerabilities。 |

## 实际验证

- `npm run typecheck`：通过。
- `npm run typecheck:data`：通过，纯数据边界启用 `strict`/`noImplicitAny`/`noImplicitReturns`。
- `npm run typecheck:worldgen`：通过，方块/噪声/世界生成纯数据边界启用 `strict`/`noImplicitAny`/`noImplicitReturns`。
- `npm ci --ignore-scripts`：通过，锁文件可在干净依赖目录安装。
- `npm run build`：通过；Vite 仅报告 three.tsl 大块体积提示。
- `npm run test:all`：在最新保存事务、清档生命周期和 renderer 错误提示改动后再次通过，721 条规则、WASM 差分、表漂移、缓存、结构指纹、25 项桌面用例和三种触屏场景通过。
- `npm run test:all`：在 B20 方块 ID 权威源收拢后再次通过；54 个方块 ID 通过 `blocktables.ts` 重导出，生成指纹、WASM 差分、25 项桌面用例和三种触屏场景仍全部通过。
- `npm run typecheck`、`npm run typecheck:data`、`npm run typecheck:worldgen`：在配方/WASM 异常边界收紧后再次通过。
- `npm run typecheck:worker`：通过，worker/kernel/registry/worldgen 协议边界启用 `strict`/`noImplicitAny`/`noImplicitReturns`。
- `npm run typecheck:wasm`：通过，主线程 WASM 加载器与 worker 共享 ABI 严格边界。
- `npm run build`：在 demo 入口拆分后再次通过，当前入口资源为 `assets/index-CYd6ZXkr.js`、worker 资源为 `assets/worker-BahpyJ3h.js`，WASM 资源为 `assets/mcvoxel-DUCq7wp2.wasm`。
- `npm run test:all`：在配方/WASM 异常边界收紧后再次通过，721 条规则、2656 次光照差分、5 个结构区域、25 项桌面用例和三种触屏场景全部通过。
- `npm run test:all`：在 worker `requireW()`、摘要/缓存不变量和主线程 `wasm.ts` 严格门禁加入后再次通过；721 条规则、2656 次光照差分、5 个结构区域、25 项桌面用例和三种触屏场景全部通过。
- `node tools/save_roundtrip_test.mjs`：通过。
- `node tools/cache_codec_test.mjs`：通过。
- `node tools/delta_test.mjs`：通过，2656 edits / 0 mismatch。
- `node tools/structure_parity_check.mjs node_modules/.tmp/parity_v4.json --baseline tools/parity_baseline.json`：通过，5 个区域指纹一致。
- `npm run test:render`：在 B20 方块注册表收拢后再次通过，WASM/JS/worker/WebGPU 四路径，WASM 与 Worker coverage 均为 7922/7922，四路径 `coreMissing=0`、`handoffGaps=0`、`errors=[]`。
- `npm run test:render`：在 worker/主线程 WASM 严格边界加入后再次通过，WASM/JS/worker/WebGPU 四路径，WASM 与 Worker coverage 均为 7922/7922，四路径 `coreMissing=0`、`handoffGaps=0`、`errors=[]`。
- `npm run test:all`、`npm run test:render`：在 `bench.ts` 入口拆分后再次通过；行为、结构指纹、桌面/触屏回归及四后端渲染证据均未变化。
- `npm run test:render`：在 `demo.ts` 场景入口拆分后再次通过；WASM/JS/worker/WebGPU 四路径仍为 `coreMissing=0`、`handoffGaps=0`、`errors=[]`，WASM/worker coverage 均为 7922/7922。
- `npm run typecheck`、`npm run build`：在 `mesher_materials.ts` 和 `steve.ts` 边界拆分后通过；四个严格子集 `typecheck:data/worldgen/worker/wasm` 也再次通过；当前入口资源为 `assets/index-CKYX3LnE.js`（245,590 bytes），worker 为 `assets/worker-BahpyJ3h.js`，WASM 为 `assets/mcvoxel-DUCq7wp2.wasm`。
- `npm run test:all`：在 `mesher_materials.ts` 与 `steve.ts` 拆分后再次通过，721 条规则、2656 次光照差分、5 个结构区域、25 项桌面用例和三种触屏场景全部通过。
- `npm run test:render`：在 `mesher_materials.ts` 与 `steve.ts` 拆分后再次通过；WASM/JS/worker/WebGPU 四路径均为 `coreMissing=0`、`handoffGaps=0`、`errors=[]`，WASM/worker coverage 均为 7922/7922。
- `npm run typecheck`、`npm run build`：在 `autotest.ts`、`renderer_boot.ts` 拆分后通过；当前入口资源为 `assets/index-B5ACrXbf.js`（245,690 bytes），worker 为 `assets/worker-BahpyJ3h.js`，WASM 为 `assets/mcvoxel-DUCq7wp2.wasm`。
- `npm run test:all`：在 `autotest.ts`、`renderer_boot.ts` 拆分后再次通过，721 条规则、2656 次光照差分、5 个结构区域、25 项桌面用例和三种触屏场景全部通过。
- `npm run test:render`：在 `autotest.ts`、`renderer_boot.ts` 拆分后再次通过；WASM/JS/worker/WebGPU 四路径均为 `coreMissing=0`、`handoffGaps=0`、`errors=[]`，WASM/worker coverage 均为 7922/7922。
- `npm run typecheck`、`npm run build`：在 `debug_boot.ts` 调试面绑定拆分后通过；当前入口资源为 `assets/index-DoM6mSwT.js`（245,710 bytes），worker 为 `assets/worker-BahpyJ3h.js`，WASM 为 `assets/mcvoxel-DUCq7wp2.wasm`。
- `npm run test:all`：在 `debug_boot.ts` 拆分后再次通过，721 条规则、2656 次光照差分、5 个结构区域、25 项桌面用例和三种触屏场景全部通过。
- `npm run test:render`：在 `debug_boot.ts` 拆分后再次通过；WASM/JS/worker/WebGPU 四路径均为 `coreMissing=0`、`handoffGaps=0`、`errors=[]`，WASM/worker coverage 均为 7922/7922。
- `npm run typecheck`、`npm run build`：在 `horizon.ts` 地平线 LOD 边界拆分后再次通过；当前入口资源为 `assets/index-BOWkpR2x.js`（246,836 bytes），worker 为 `assets/worker-BahpyJ3h.js`（36,491 bytes），WASM 为 `assets/mcvoxel-DUCq7wp2.wasm`（59,324 bytes）。
- `npm run test:all`、`npm run test:render`：在 `horizon.ts` 拆分后再次通过；721 条规则、2656 次光照差分、5 个结构区域、25 项桌面用例和三种触屏场景通过，四后端均 `coreMissing=0`、`handoffGaps=0`、`errors=[]`，WASM/worker coverage 均为 7922/7922。
- `npm run test:perf`：通过；城堡/水晶/巨环无页面错误，FPS 约 37.3—41.4，p95 帧时约 33.4—33.5 ms，`coreMissing=0`。
- `npm run test:viewpoints`：通过；五个高空视点 `coreMissing=0`、proxy 近区 0、重叠 0，FPS 约 37.4—53.4；p2/p4 各有 2 个长帧，仍属于本机无头 GPU 证据。
- `npm run typecheck`、`npm run build`：在 `far_lod.ts` 远景 LOD 边界拆分后再次通过；当前入口资源为 `assets/index-BxBtuofK.js`（247,076 bytes），worker 为 `assets/worker-BahpyJ3h.js`（36,491 bytes），WASM 为 `assets/mcvoxel-DUCq7wp2.wasm`（59,324 bytes）。
- `npm run test:all`、`npm run test:render`：在 `far_lod.ts` 拆分后再次通过；721 条规则、2656 次光照差分、5 个结构区域、25 项桌面用例和三种触屏场景通过，四后端均 `coreMissing=0`、`handoffGaps=0`、`errors=[]`，WASM/worker coverage 均为 7922/7922。
- `npm run typecheck`、`node tools/save_roundtrip_test.mjs`、`node tools/cache_codec_test.mjs`、`node tools/delta_test.mjs`、`npm run test:all`：在编辑回退快照复用优化后通过；存档、缓存、2656 次光照差分、结构指纹、25 项桌面用例和三种触屏场景均无回归。
- `npm run test:perf`、`npm run test:viewpoints`：在 `far_lod.ts` 拆分后通过；奇观审计无页面错误、`coreMissing=0`，五个高空视点 proxy 近区 0、重叠 0。长帧数量随本机无头 GPU 波动，不能替代真机结论。
- `npm run typecheck`、`npm run build`：在流送诊断计数加入后通过；当前入口资源为 `assets/index-MJEvp3At.js`（247,325 bytes），worker 为 `assets/worker-BahpyJ3h.js`（36,491 bytes），WASM 为 `assets/mcvoxel-DUCq7wp2.wasm`（59,324 bytes）。
- `npm run test:perf`、`npm run test:viewpoints`：审计报告现在同时记录 `performance.memory`（可用时）、WASM buffer 字节数、worker 在途占用、gen/mesh/light 派发量、transfer 字节、缓存库存和 mesh pool/fallback 计数；现有页面错误、核心覆盖和 proxy 门禁仍通过。
- `npm run preview` 静态冷启动探针：当前 `/`、`index.html`、入口资源、worker 和 WASM 均返回 200；WASM MIME 为 `application/wasm`。这仍不是线上部署证明。
- `npm run typecheck`、`npm run build`：在 `bench.ts` 入口拆分后通过；主入口资源为 `assets/index--FZ0z-k6.js`，产物主应用约 245.45 kB（gzip 89.46 kB）。
- 独立 Chrome `?bench=1&fresh=1&pool=0&rd=6` 探针：通过，页面仍生成 `#bench`，返回 `backend=webgpu`、`wasm=true`、`heightAt200k=0`、`gen12=0`、`light12=0`、`mesh12=0`、`acc=12264234`；证明拆分后的基准入口仍执行并保留原契约，零耗时显示为本机虚拟时间/快速路径结果，不作为性能结论。
- `npm run test:perf`：通过（单独运行），城堡/水晶/巨环审计无页面错误；本次 FPS 为 62.2 / 72.7 / 77.8，p95 帧时约 22.3—22.4 ms，longFrames=0。
- `npm run test:viewpoints`：通过（单独运行），5 个高空视点核心区块无缺块、proxy 近区 0 且重叠 0；本次 FPS 约 49.0—58.2，p95 帧时约 33.3—33.4 ms，longFrames=0。
- `npm run test:perf`、`npm run test:viewpoints`：在 `mesher_materials.ts` 与 `steve.ts` 拆分后再次通过，奇观审计 `errors=[]`、`coreMissing=0`；最新本机 FPS 约 43.6—76.1，p95 约 33.3 ms。五个高空视点均 `coreMissing=0`、proxy 近区 0、重叠 0；最新视点审计出现 1 个长帧（p3），其余视点为 0，属于本机无头 GPU 波动，不能当作真机结论。
- `npm run build` 体积复核：最新主应用约 245.4 kB（gzip 89.5 kB），`three.tsl` 约 860.3 kB（gzip 237.0 kB）；静态依赖来自 `three/webgpu`，替换天空材质不能移除该首屏依赖，因此没有合入无收益的材质改写。
- `npm run preview` 静态冷启动探针：最新构建的 `/`、`index.html`、`assets/index-BxBtuofK.js`、`assets/worker-BahpyJ3h.js` 和 `assets/mcvoxel-DUCq7wp2.wasm` 均返回 200；入口资源 247,076 bytes，worker 资源 36,491 bytes，WASM MIME 为 `application/wasm`、产物 59,324 bytes。尚未把这次本地预览当作线上部署证明。
- 并发运行 `npm run test:all` 与独立结构指纹审计：均通过，临时 bundle 未互相覆盖。
- 渲染/性能/视点报告记录 `commitSha=41def8495ab9e765991b572e5107dea46de52971`、`worktreeDirty=true` 和当前 WASM SHA `eaf77acbc0fc862a8052ed8f6cae2d05c1691f839fa426f0702b94682f8b30eb`；当前差分尚未提交，报告没有伪装成干净提交。

## 最新验证补充

- `npm run test:all`：证据闭环后通过；新增 31 项库存/合成事务、11 项存档事务、5 种子 30 区块 JS/WASM 逐字节一致、9 项渲染恢复、WASM 4096 光源容量守卫，以及浏览器 Worker 故障、生物/装备/高速箭各 100 轮用例。浏览器总计 29 项通过，既有 721 条规则、2656 次光照差分、结构指纹、缓存和三种触屏模拟均通过。
- `npm run typecheck`、`npm run typecheck:data`、`npm run typecheck:worldgen`、`npm run typecheck:worker`、`npm run typecheck:wasm`：证据闭环改动后全部通过。
- `npm run build`：通过；主应用 `assets/index-Cn4hObei.js` 为 251.92 kB（gzip 92.11 kB），worker 36.55 kB，WASM 59.32 kB；`three.tsl` 仍是量测候选提示。
- `npm run test:render`：证据闭环后通过；WASM/JS/worker/WebGPU 四路径均 `coreMissing=0`、`handoffGaps=0`、`errors=[]`，WASM/worker coverage 为 7922/7922。

- `npm run typecheck`、`npm run typecheck:data`、`npm run typecheck:worldgen`、`npm run typecheck:worker`、`npm run typecheck:wasm`：在全仓默认启用 `strict` 后全部通过，`npx tsc --noEmit --strict --noImplicitAny --skipLibCheck` 同样零错误。
- `npm run build`：严格化后通过；主应用 `assets/index-TChHj0W0.js` 为 249.70 kB（gzip 91.28 kB），worker 36.55 kB，WASM 59.32 kB。构建器仍只报告 `three.tsl` 体积提示。
- `npm run test:all`：严格化后通过；721 条规则、2656 次增量光照、5 个结构区域、25 项桌面浏览器用例与三种触屏场景全部通过。
- `npm run test:render`：严格化后通过；WASM/JS/worker/WebGPU 四路径均 `coreMissing=0`、`handoffGaps=0`、`errors=[]`，WASM/worker coverage 为 7922/7922。
- `npm run test:perf`：严格化后通过；城堡/水晶/巨环约 65.8/68.8/90.4 FPS，p95 约 22.3/22.4/11.3 ms，longFrames=0。
- `npm run test:viewpoints`：严格化后通过；五个视点约 51.4—90.4 FPS，全部 `coreMissing=0`、proxy 近区与近区重叠为 0；p5 有 1 个超过 50 ms 的长帧，属于本机无头 GPU 样本。
- `npm audit --omit=dev --registry=https://registry.npmjs.org` 与完整 `npm audit`：均为 0 vulnerabilities。默认镜像不实现 npm audit 接口，因此审计显式使用 npm 官方 registry。
- `git diff --check`：通过；只有工作区换行格式提示，没有空白错误。
- `npm run test:long`：20 分钟、120 个位置、两圈相同路线通过；第 10/20 分钟活动区块为 1398/1398、几何为 4/4、强制回收后 JS 堆为 1,184,734,193/1,183,681,737 bytes。缓存从 11,153 补齐到 11,236 后稳定，低于 20,000 上限；全程 `coreMissing=0`、WASM mesh failure=0、页面异常为 0。报告写入 `test/artifacts/long-exploration.json`。

- `npm run typecheck`、`npm run build`：在编辑回退快照复用、脏网格限时刷新和 far/horizon 共享帧预算后通过；当前入口资源为 `assets/index-qQ8W4qP9.js`（247,590 bytes），worker 为 `assets/worker-Bpv8d5Ea.js`（36,537 bytes），WASM 为 `assets/mcvoxel-DUCq7wp2.wasm`（59,324 bytes）。
- `npm run test:all`：在上述帧预算改动后通过；721 条规则、2656 次光照差分、5 个结构区域、25 项桌面用例和手机/平板触屏场景全部通过。
- `npm run test:render`：在上述帧预算改动后通过；WASM/JS/worker/WebGPU 四路径均 `coreMissing=0`、`handoffGaps=0`、`errors=[]`，WASM/worker coverage 均为 7922/7922。
- `npm run test:perf`：在上述帧预算改动后通过；城堡/水晶/巨环无页面错误，`coreMissing=0`，本次本机 FPS 约 90.2—90.7，p95 约 11.3 ms，longFrames=0。该结果是无头 GPU 样本，不替代真机。
- `npm run test:viewpoints`：在上述帧预算改动后通过；5 个高空视点均 `coreMissing=0`、proxy 近区 0，p3 有 1 个远景 proxy 重叠但 `overlapsNear=0`，无页面错误；本次本机 FPS 约 55.7—90.3。视点审计同时记录 worker transfer、cache、WASM、JS heap 和 mesh pool 计数，不能单凭一次运行宣称无长期内存泄漏。
- `git diff --check`：通过；仅报告 Git 对换行格式的提示，没有空白错误。
- `npx tsc --noEmit --strict --skipLibCheck`：该历史失败记录已失效；当前 `tsconfig.json` 默认启用 `strict`，全仓 `npm run typecheck` 与四个严格子集均通过。
- `computeTops` 数据边界收紧：`TopSummary.data` 明确允许已释放状态，`computeTops` 在读取前要求真实 `Uint8Array`；`npm run typecheck`、四个严格子集、`npm run build`、`npm run test:all`、`npm run test:render` 均再次通过。

## 未完成或需要外部环境的边界

1. 没有真实 Android/iOS 设备和线上部署环境；触屏结果是 Chrome 设备模拟，性能与 20 分钟长时审计是本机无头 GPU。这两项只能在对应外部环境关闭。
2. 构建器仍提示 `three.tsl` 大块；是否继续代码切分需结合真实首屏网络数据，不能只靠隐藏警告判断优化成立。
3. GitHub Actions 工作流已经落地，但当前未发布工作区差分，远端冷安装与 WASM 重建任务尚无可对应本差分的运行记录。
4. C01—C08 属于改变玩法或产品边界的可选批次，不计入 B00—B21 工程优化完成率。
