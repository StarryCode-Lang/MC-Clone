# D-3　WORLDGEN_VERSION 41→42 变更协议核对（未实施）

> 基准 HEAD：`c3cfa1838028ee77afb5e649e7c6cbb0a0d8d149`；分支 `main`；当前 `WORLDGEN_VERSION=41`、`CACHE_FORMAT=2`。
> 本轮性质：**只读核对 + 文档记账，不实施任何变更**。未递增版本号、未生成 v42 基线、未改 `src/`、未 commit。工作树 4 个主控未提交测试工具改动（`test/autotest_manifest.mjs`、`test/run_autotest.mjs`、`test/verify.mjs`、`tools/save_compat_test.mjs`，另含未跟踪 `tools/autotest_shard_bench.mjs`、`tools/offline_run.mjs`）保持原样，未回退、未修改。
> 耗时口径：凡引用 `test/artifacts/offline-runs/20261205-221230-c3cfa18-28688/steps.csv` 的数字，均标注「历史基准（steps.csv）」，**不是本轮实测**；steps.csv 未覆盖的步骤标「未知（无历史基准）」。
> 域边界：本文件只做 D 域（生成器 / 奇观结构 / 离线探针）；A 域堆与缓存、B 域流送、C 域渲染的结论以各自报告为准，不越界复述。

---

## D-3.1 版本常量与爆炸半径清单（表：file:line | 内容 | 分类）

分类口径：
- **必须跟着升**：版本定义处或版本消费方；定义改 42 后这些位置要么随定义自动生效，要么其中硬编码字面量断言必须同步改，否则 v42 下行为/断言出错。
- **必须保留不升的历史断言**：v41（及 v40）冻结基线、历史快照数字与纪律陈述；升版本时禁止覆盖、禁止回改。
- **无关数字**：独立常量、历史波次注释、宽松下限断言、另一通道的前缀测试，本轮不参与递增。

### A. 版本定义与代码消费方

| file:line | 内容 | 分类 |
|---|---|---|
| `src/config.ts:50` | `export const WORLDGEN_VERSION = 41;`（唯一定义处；行尾长注释记录第 20 波及历代波次） | **必须跟着升**（唯一需要改字面量的源码行；v42 注释草案见 `D/aurelian-route.md` §4.1 与 CR-D-04） |
| `src/cache.ts:11` | `import { WORLDGEN_VERSION, worldFamily, type WorldFamily } from './config.ts';` | 必须跟着升（消费方；无需改代码，随定义自动生效） |
| `src/cache.ts:204` | `worldNamespace = \`mc${CACHE_FORMAT}:${family}-v${WORLDGEN_VERSION}:${seedV}:\`;` 区块缓存键拼接 | 必须跟着升（消费方；版本号进入键形的位置，机制见 D-3.2） |
| `src/save.ts:1` | `import { SEED_STORAGE_KEY, WORLDGEN_VERSION, ... } from './config';` | 必须跟着升（消费方） |
| `src/save.ts:58` | `expected = ... \`${family}-v${WORLDGEN_VERSION}\`` 存档兼容判定的期望风格串 | 必须跟着升（消费方；同家族旧版本放行逻辑在 `src/save.ts:56-69`） |
| `src/save.ts:276` | 写档 `worldStyle: ... \`${family}-v${WORLDGEN_VERSION}\`` | 必须跟着升（消费方；新存档写入当前版本标记） |
| `src/worldgen.ts:5` | `import { ..., WORLDGEN_VERSION, ... } from './config';` | 必须跟着升（消费方） |
| `src/worldgen.ts:36` | 初始 `WORLD_CONTEXT.generationVersion = WORLDGEN_VERSION` | 必须跟着升（消费方；模块求值时的初始上下文） |
| `src/worldgen.ts:282` | `setWorldGenContext` 内重设 `WORLD_CONTEXT = { ..., generationVersion: WORLDGEN_VERSION, ... }` | 必须跟着升（消费方；会话上下文版本字段） |
| `tools/parity_entry_impl.ts:5` | `import { WORLDGEN_VERSION } from '../src/config';` | 必须跟着升（消费方） |
| `tools/parity_entry_impl.ts:31` | `results = { seed, worldgenVersion: WORLDGEN_VERSION, ... }` 基线结果携带版本字段 | 必须跟着升（消费方；写出的 v42 基线 JSON 内 `worldgenVersion` 必须为 42） |
| `tools/structure_parity_check.mjs:116-118` | 比对门禁：`base.worldgenVersion !== results.worldgenVersion` 时打印 `WORLDGEN_VERSION mismatch` 并 `process.exit(1)` | **必须跟着升**（门禁）；v42 新基线文件内版本字段必须为 42，否则比对模式直接非零退出 |
| `tools/gen_cost_probe.mjs:53-54,101-102,164` | 透传 `WORLDGEN_VERSION` 并在末行打印 `WORLDGEN_VERSION=${versionSeen}` | 必须跟着升（消费方；探针只读打印，无需改代码） |
| `test/contracts/batch7d.ts:17,19,30`；`batchj.ts:22,25`；`crops2.ts:96,99,109,119`；`lapis.ts:39,42,52,60`；`r81_geology.ts:117,118,127`；`r82_dye_wood.ts:129,131,141`；`r88_hostile_spawners.ts:34,35`；`r89_nether_deep.ts:67,98`；`water_chest.ts:67,68,75,83`；`wave15_interactive_growth.ts:57,58`；`wave16_explore.ts:62`；`world3.ts:18,20,29,38`；`r27_r37_families.ts:52,69`；`r81/r82/r88` 类型标注行 | 契约测试内 import / 透传 / 类型标注 `WORLDGEN_VERSION` | 必须跟着升（消费方；全部从 `src/config` 取活值，无字面量依赖，无需改代码） |
| `test/contracts/wave19_ecology.ts:160` | 正则 `/WORLDGEN_VERSION\s*=\s*(\d+)/` 从 `src/config.ts` 读版本号 | 必须跟着升（消费方；动态读取，无需改代码） |

### B. 测试 / 探针中硬编码 v41 字面量的断言（必须跟着升，否则 v42 下断言失败）

| file:line | 内容 | 分类 |
|---|---|---|
| `tools/cache_codec_test.mjs:99` | `kNat.includes('natural-v41:1337')` 自然键家族/版本/种子段断言 | **必须跟着升**（字面量断言；v42 键形为 `natural-v42:1337`，不改则此抛错） |
| `tools/cache_codec_test.mjs:100` | `kNet.includes('nether-v41:1337')` 下界键断言 | 必须跟着升（同上） |
| `tools/cache_codec_test.mjs:101` | `kEnd.includes('end-v41:1337')` 末地键断言 | 必须跟着升（同上） |
| `tools/cache_codec_test.mjs:111` | 布尔 shim `true→natural`：`cacheKey(0,0).includes('natural-v41:1337')` | 必须跟着升（同上） |
| `tools/cache_codec_test.mjs:113` | 布尔 shim `false→fantasy`：`cacheKey(0,0).includes('fantasy-v41:1337')` | 必须跟着升（同上） |
| `tools/save_idb_probe.mjs:130` | `kNat.includes('natural-v41:1337') && kNet.includes('nether-v41:1337')` 探针记录断言 | 必须跟着升（字面量断言；v42 下需同步改） |

### C. 必须保留不升的历史基线与冻结数字

| file:line | 内容 | 分类 |
|---|---|---|
| `tools/parity_baseline.json` | v41 现行基线：`seed 1337`、`worldgenVersion 41`；spawn `af50bf40` / crystal `a592b90c` / citadel `608fbb00` / ziggurat `8d140ca8` / continent `cb729894`；五区各 5329 列（哈希与列数见 `test/artifacts/parity/PARITY-NOTE.md`） | **必须保留不升**（只读基线；v42 另存新文件，禁止覆盖本文件） |
| `test/artifacts/parity/parity-baseline-v40-fantasy.json` | v40→v41 变更前留档基线 | 必须保留不升（历史留档，禁止改动） |
| `test/artifacts/parity/PARITY-NOTE.md` | v40→v41 五区指纹对照表与归因记录 | 必须保留不升（历史叙述；v42 对照另写新 NOTE，不回改本表） |
| `docs/wonder-r97-acceptance.md:12-50,87-91` | R97 冻结计数（sites 5,048 / civSites 47 等）与字段定义；v41 复跑数字明确标注不作为 R97 验收数 | 必须保留不升（R97 只读基线，不随 v42 回改） |
| `docs/wonder-civ-era2.md:80-88` | v41 复跑附记：sites 5,051 / generatedInstances 5,051 / uniqueNonNaturalBlocks 103,695,735；四档站点 5,051/22,024/81,423/321,893 | 必须保留不升（v41 快照数字；v42 新数另列，不回填本表） |
| `docs/round-2026-12-05/D/findings.md`、`D/aurelian-route.md`、`D/o1-o8.md`、`D/civ-coverage.md` | 上一轮 D 域 v41 快照：r2048 计数 33,042,443（civBlocks）/ 5,051 站、四档普查、八族 bbox 样本与 y 区间、jovian 物理回放轨迹 | 必须保留不升（历史证据档；v42 回归结果另行记账） |
| `test/artifacts/regression/wonder-count-seed1337-r2048-v41.json`、`wonder-site-census-seed1337-v41.json`、`census-comparison-v41.json`、`wonder-civ-bbox-v41.json`（及同目录 v41 日志） | v41 离线复算原始 JSON 与日志 | 必须保留不升（原始证据；v42 产物落新路径） |
| `README.md:38` | 存档按世界类型分槽、`worldStyle` 带 `WORLDGEN_VERSION` 标记、版本不匹配旧档不误读覆盖的纪律陈述 | 必须保留不升（规则描述；非待改字面量） |
| `README.md:61` | 契约事实源为 `test/contracts_manifest.mjs`；`WORLDGEN_VERSION` 升级时须同步 `tools/parity_baseline.json`，不得覆盖旧基线消除差异 | 必须保留不升（纪律陈述；与 D-3.5 触发条件一致） |
| `docs/minecraft-alignment.md:49` | 写「`WORLDGEN_VERSION` 当前为 40」的陈旧断言 | 必须保留不升（历史快照文档；本轮不改，标注为已知陈旧，v42 落地时由文档维护者统一复核） |
| `docs/perf-optimization.md:235-238`、`docs/remaining-issues.md:66`、`docs/visual-quality-performance.md:3` | v41 阶段性能口径标注（历史轮次基线，不外推 v41 四世界结论） | 必须保留不升（阶段叙述，非版本常量） |

### D. 无关数字（本轮不动、不参与递增）

| file:line | 内容 | 分类 |
|---|---|---|
| `src/cache.ts:57` | `const CACHE_FORMAT = 2;`（缓存键格式代际，S4 起家族+种子入键） | 无关数字（与 `WORLDGEN_VERSION` 是两个独立常量；本轮不抬 CACHE_FORMAT） |
| `src/extworldgen.ts:14,141,182,238,570`；`src/wave19_ecology.ts:6` | 历代波次版本号注释（32 / 34 / 35 / 38 / 38→39 等历史叙述） | 无关数字（历史波次注释，冻结叙述，不改） |
| `test/contracts/atlas_capacity.ts:39` | `export const WORLDGEN_VERSION = 33;` 测试文件内本地影子常量 | 无关数字（与 `src/config.ts` 无关的本地常量，不参与版本递增） |
| `test/contracts/batch7d.ts:41`、`r81_geology.ts:363`、`r82_dye_wood.ts:390`、`r88_hostile_spawners.ts:183`、`r89_nether_deep.ts:103`、`wave15_interactive_growth.ts:171`、`wave16_explore.ts:256` | 宽松下限断言 `WORLDGEN_VERSION >= 40`（不写死等值） | 无关数字（下限门禁；42 仍满足，无需改） |
| `test/contracts/r27_r37_families.ts:660,661,746,747,890` | 宽松断言 `>=26 / >=27 / >=28`（历史波次下限，bump 前放行） | 无关数字（同上；版本抬高后持续生效，无需改） |
| `src/save_segments.ts:17,117` | 存档分段槽位前缀 `mc2:<slot>`（`slotPrefix`） | 无关数字（存档分片通道，不含生成版本号；与区块缓存键是两套存储） |
| `tools/save_segment_test.mjs:78`；`tools/save_transaction_test.mjs:57-58`；`tools/save_compat_test.mjs:67,69,76,85,107,115,119,123,131,133,174,175` | 存档分片 `mc2:` 前缀存在性 / 清理测试 | 无关数字（分片通道测试，与区块缓存命名空间无关） |
| `tools/save_compat_test.mjs:94` | 注释示例「升到 41 后旧档写着 fantasy-v40」；逻辑见同文件 `:105` 动态 `olderStyle = family + '-v' + (verNow - 1)` | 无关数字（注释文案；代码按当前版本动态推导，无字面量依赖，无需改代码） |
| `src/worldgen.ts:63,73` | 注释内示例键形 `` `mc2:nether-v41:1337:7:9` `` 与 `` `mc2:end-v41:<seed>:<cx>:<cz>` `` | 注释示例（非代码）；v42 落地时随注释口径同步改为 v42 示例，不影响行为；本轮不改 |

**清单条目计数**：A 段 15 行、B 段 6 行、C 段 11 行、D 段 9 行，合计 **41 条**（其中合并展开的契约透传行按 1 条计）。

---

## D-3.2 缓存 / 断点身份影响（键形、CACHE_FORMAT、sweepStale，带 file:line）

### D-3.2.1 版本号进入缓存键的具体机制

1. **键形拼接**（`src/cache.ts:204`）：
   `worldNamespace = \`mc${CACHE_FORMAT}:${family}-v${WORLDGEN_VERSION}:${seedV}:\``，最终区块键为 `<namespace><cx>:<cz>`，即 `mc2:<family>-v41:<seed>:<cx>:<cz>`。
2. **家族取值**：`resolveFamily`（`src/cache.ts:21-26`）传 `WorldFamily` 直用；布尔 shim `true→natural / false→fantasy`；缺省读 `worldFamily()`。四家族 `natural / fantasy / nether / end` 由 `worldFamily()` 权威取值（`src/worldgen.ts:61-67,72-77` 注释）。
3. **失效与清理**：`initCache`（`src/cache.ts:199-229`）打开 IDB `mc-chunks` 后，先调 `sweepStale(db, worldNamespace)`（`src/cache.ts:221`）；`sweepStale`（`src/cache.ts:29-50`）遍历 `chunks` 仓库全部键，凡**不以当前命名空间前缀开头**的键一律 `store.delete(k)`（`:37,42`）。
4. **不迁移**：旧代 / 跨世界混用记录整体删除、不做原地转换（`src/cache.ts:28` 注释「安全失效……不迁移混用数据」；`src/worldgen.ts:64-65` 注释「旧代/跨世界混用记录由 sweepStale 整体删除、不迁移」）。
5. **版本与格式代际分离**：`CACHE_FORMAT=2`（`src/cache.ts:57`）是键格式代际；`WORLDGEN_VERSION` 是生成器版本。二者独立：升 `WORLDGEN_VERSION` 不抬 `CACHE_FORMAT`。

### D-3.2.2 升 41→42 后旧缓存的命运

- 版本号从键形 `v41` 段进入 `v42` 段：新会话命名空间变为 `mc2:fantasy-v42:1337:` 等。
- 所有 `mc2:* -v41:*` 记录在下次 `initCache` 时因前缀不匹配被 `sweepStale` 整体删除；**不会**出现 v41 旧区块被 v42 生成器回放混用的情况。
- 代价：v42 会话首跑为冷启动，远景区块需重新生成；这是项目既有预期语义（宁可冷启动一次，不可读错地形，见 `docs/round-2026-12-05/REPORT.md:46,95`）。
- 存档槽位不受版本号直接分槽：`SLOT_NAME` 固定为 `default / natural-v1 / nether-v1 / end-v1`（`src/save.ts:46-47`）；版本只写在 `worldStyle` 元数据（`src/save.ts:276`）。兼容判定对**同家族旧版本放行**（`src/save.ts:56-69`：`got.family === want.family && got.version <= want.version`），接纳后下次写档即升到当前版本；跨家族与未来版本仍拒绝。因此升版本**不会**把旧存档挤出槽位；但回滚场景下 v42 写出的存档在 v41 代码里属「未来版本」会被拒（见 D-3.4）。

### D-3.2.3 对本轮 P0 断点续跑 / 缓存复用的影响

- **离线 Node 探针不触达 IDB**：`initCache` 在 `indexedDB === undefined` 时直接 `resolve(false)`（`src/cache.ts:206`）。census / count / bbox / audit / parity 均在纯 Node 内打包重放（bundle 落 `node_modules/.tmp`，见 `tools/_wonder_bundle.mjs` 的 `loadWorldgen`），其产物可复算性不依赖浏览器缓存；版本递增不会使这些历史 JSON 被「缓存失效」，但 v42 新跑必须与 v41 快照逐项对账。
- **parity 指纹缓存**：`computeParityStamp`（`tools/parity_stamp.mjs:23-39`）输入 = 格式代际 + `src/**/*` 全部内容 + `parity_entry_impl.ts` + seed。`src/config.ts` 版本号改动会改变 stamp → `node_modules/.tmp/parity-cache/<stamp>.*.json` 旧缓存条目自然失效并重算；基线比对仍每次执行（缓存的是纯函数输出，不是 PASS/FAIL，`tools/parity_stamp.mjs:4-6`）。
- **编排续跑指纹**：`tools/offline_run.mjs:222-230` 的 `stepFingerprint` = HEAD + 源码快照（`src/` 全量哈希）+ 依赖锁 + 步骤命令/参数 + 脚本自身哈希。版本递增改变源码快照 → 上一轮 PASS 条目不再满足 `REUSED` 条件（`offline_run.mjs:273-279`），相关步骤需重跑，不能复用上轮结果。
- **浏览器侧缓存本轮未执行**：20261205 离线采集在 `02-browser-check` 后浏览器全量阶段被跳过（空退出码误判失败），IndexedDB 读写、20 分钟长跑、堆快照、24 格矩阵、mn A-B **均未执行**（`run.json` 的 `browser-dependent-data: skipped`；见 agent-hint A）。本轮及 v42 落地前都不得把这些任务的历史结论当作已执行证据。

---

## D-3.3 v42 落地步骤（表：步骤 | 命令 | 预期耗时（来源） | 成功判据 | 产物路径 | 中断恢复）

> 前提：D-3.5 触发条件全部满足后才执行；本表是给未来执行轮次的可照抄清单，**本轮一条都未跑**。命令参数均核对自脚本头部用法注释与参数解析（`tools/*.mjs`），非臆造。产物根目录建议 `test/artifacts/parity/v42/` 与 `test/artifacts/round-2026-12-06/D/evidence/`；下列 `--out` 路径可按当轮目录调整，但 v41 既有路径不得覆盖。

| # | 步骤 | 命令（仓库根目录） | 预期耗时（来源） | 成功判据 | 产物路径 | 中断恢复 |
|---|---|---|---|---|---|---|
| 1 | 递增版本常量（主控文件；D 只出草案，由主控落地） | 编辑 `src/config.ts:50`：`41`→`42`，并按 CR-D-04 / `aurelian-route.md` §4.1 追加第 21 波注释正文 | 未知（无历史基准；纯文本编辑） | `git diff src/config.ts` 仅版本字面量 + 注释变化；`typecheck:worldgen` 退出 0 | 源码改动（不单独落产物文件） | 未保存即中断：重新按草案编辑；已改未验证：回到本步复查字面量与注释 |
| 2 | Rust 单测（内核侧） | `cargo test`（cwd `rust/mcvoxel`；等价于 steps.csv `04-rust-test`） | 9.83 s（历史基准，steps.csv 04-rust-test；该 crate 当前 0 个 `#[test]`，历史日志 `running 0 tests / test result: ok`） | 退出 0；`test result: ok` | 无产物（编译缓存 `rust/mcvoxel/target/`） | 中断后重跑 `cargo test`；编译缓存可复用 |
| 3 | 重建 WASM 并比对哈希 | 先记录基线：`(Get-FileHash src/wasm/mcvoxel.wasm -Algorithm SHA256).Hash`；再 `node tools/build_wasm.mjs`；重建后再次取 SHA256 比对 | 3.15 s（历史基准，steps.csv 05-wasm-rebuild；脚本内 `cargo build --release --target wasm32-unknown-unknown` 后拷到 `src/wasm/mcvoxel.wasm` 并 chmod 644，见 `tools/build_wasm.mjs:11-17`） | 脚本打印 `copied → ... mcvoxel.wasm <size> bytes`；仅改 `src/config.ts` 版本号（Rust 内核不依赖该常量）时前后哈希应一致；若不一致需排查是否误改 `rust/mcvoxel/src/` | `src/wasm/mcvoxel.wasm`（被构建产物覆盖；哈希记录写入当轮日志） | 中断后重跑 `node tools/build_wasm.mjs`；`target/` 编译缓存可复用；哈希以重建前留存值为准 |
| 4 | Node 分段校验（含生成一致性 / 结构奇偶 / 纯 Node 工具） | `node test/verify.mjs --node-only`（参数解析见 `test/verify.mjs:77`；内含 `tools/worldgen_wasm_parity_test.mjs` 生成一致性，`test/verify.mjs:185`） | 24.75 s（历史基准，steps.csv 03-verify-node；上一轮 115 项通过） | 日志出现 `VERIFY PASS`；退出 0；浏览器分段按 `--node-only` 标记 blocked，不计失败 | 校验日志落当轮 `test/artifacts/offline-runs/<run>/logs/`；无独立 JSON | 中断后重跑该命令；parity bundle 在 `node_modules/.tmp/parity-cache` 按 stamp 复用 |
| 5 | 另存 v42 parity 基线（写模式） | `node tools/structure_parity_check.mjs test/artifacts/parity/parity-baseline-v42-fantasy.json`（位置参数为首参；用法见脚本 `:2`，写模式指纹入 JSON） | 未知（无独立历史基准；parity 分片含在 03-verify-node 24.75 s 内，未单列） | JSON 可解析；`worldgenVersion === 42`；五区 `cols` 各 5329；`seed === '1337'` | `test/artifacts/parity/parity-baseline-v42-fantasy.json`（新文件；`tools/parity_baseline.json` v41 原样保留） | 中断后重跑写模式；写文件前结果在内存，重跑即覆盖草稿 |
| 6 | v42 基线自比对（比对模式） | `node tools/structure_parity_check.mjs node_modules/.tmp/parity-now.json --baseline test/artifacts/parity/parity-baseline-v42-fantasy.json`（复现命令口径见 `PARITY-NOTE.md` 末节） | 未知（无历史基准） | 五区 `PARITY OK`；版本字段一致（`structure_parity_check.mjs:116-118` 门禁不触发）；退出 0 | 比对日志落当轮目录；不写新基线 | 中断后重跑比对命令；基线文件已在步骤 5 落盘，无需重生成 |
| 7 | 四档站点普查 | `node tools/wonder_site_census.mjs --radii=2048,4096,8192,16384 --seed=1337 --out=test/artifacts/parity/v42/wonder-site-census-v42.json`（参数：`--radii` / `--seed` / `--out`，脚本 `:24-26`） | 0.98 s（历史基准，steps.csv 06-wonder-sites；v41 快照 5051/47、22024/148、81423/594、321893/2292） | 四行 `[census] radius=... sites=... civSites=...`；JSON 可解析；各档 `rows[].sites` 求和与 `sites` 一致 | 上述 `--out` JSON | 中断后重跑；脚本先算完再 `writeFileSync`（`:75-76`），无半写产物 |
| 8 | r2048 非自然方块计数 | `node tools/wonder_civ_count.mjs --radius=2048 --min=100000 --seed=1337 --out=test/artifacts/parity/v42/wonder-count-r2048-v42.json`（参数：`--radius` / `--min` / `--seed` / `--out`，脚本 `:36-39`） | 130.12 s（历史基准，steps.csv 07-wonder-blocks；v41 快照 sites 5051 / generatedInstances 5051 / uniqueNonNaturalBlocks 103,695,735） | JSON 可解析；`passed=true`；八族分项与普查站点数闭合；差异逐项归因到 aurelian 几何改动，无旁溢 | 上述 `--out` JSON | 中断后重跑；这是全流程最重的一步，预算单独留 3 min 以上 |
| 9 | 八族 bbox · seed 1337 | `node tools/wonder_civ_bbox.mjs --seed=1337 --radius=2048 --out=test/artifacts/parity/v42/wonder-civ-bbox-v42-seed1337.json`（参数：`--seed` / `--radius` / `--out` / `--kinds` / `--limit`，脚本 `:28-32`） | 未知（无历史基准；steps.csv 未单列 bbox） | 八族样本 `topClip=0 / floorClip=0`；y 区间落在 1..486；JSON 可解析 | 上述 `--out` JSON | 中断后重跑；bundle 落 `node_modules/.tmp`，重打包成本低 |
| 10 | 八族 bbox · seed 7777 | `node tools/wonder_civ_bbox.mjs --seed=7777 --radius=2048 --out=test/artifacts/parity/v42/wonder-civ-bbox-v42-seed7777.json` | 未知（无历史基准） | 八族 r2048 内均 ≥1 站点；`topClip=0 / floorClip=0`（v41 快照站点数 4/1/5/4/1/2/1/13） | 上述 `--out` JSON | 同步骤 9 |
| 11 | 结构实例审计 · fantasy | `node tools/structure_instance_audit.mjs --world=fantasy --seed=1337 --out=test/artifacts/parity/v42/instance-fantasy-1337-v42.json`（参数：`--seed` / `--world` / `--radius` / `--out`，脚本 `:34-38`） | 34.35 s（历史基准，steps.csv 08-structures-fantasy） | 每类 `[audit]` 行落盘；JSON 可解析；floating/sparse/sealed/entry 字段齐全；与 v41 `instance-fantasy-1337.json` 逐类对账 | 上述 `--out` JSON | 中断后重跑；audit 在内存合并后写 `--out` |
| 12 | 结构实例审计 · natural | `node tools/structure_instance_audit.mjs --world=natural --seed=1337 --out=test/artifacts/parity/v42/instance-natural-1337-v42.json` | 0.53 s（历史基准，steps.csv 08-structures-natural） | 同上；natural 族例（含 mansion）对账无异常漂移 | 上述 `--out` JSON | 同步骤 11 |
| 13 | 材料族覆盖矩阵（依赖步骤 11/12 产物） | `node tools/material_family_matrix.mjs`（无 CLI 参数；读范围一两份实例 JSON，输出到 `test/artifacts/structures-audit/`，脚本 `:10,18`） | 0.20 s（历史基准，steps.csv 09-material-families；15 族） | `material-matrix.json` / `.md` 生成；族计数与 audit 输入闭合 | `test/artifacts/structures-audit/material-matrix.json`、`.md`（v42 复跑时按当轮目录另存，不覆盖 v41） | 中断后先确认步骤 11/12 产物在位，再重跑 |
| 14 | O8 九站 floating 取证（**浏览器探针**） | `node tools/floating_cols_evidence.mjs`（无 CLI 参数；固定 seed 1337，九站 25 锚点硬编码于脚本 `:36-45`；端口 8792/8794 避让） | 未知（无历史基准；上一轮浏览器阶段整体跳过，**未执行**） | 九站邻接读数 + 近景截图落盘；12 块空带逐站定性为设计悬浮装饰或脱支撑碎段 | `test/artifacts/structures-audit/natural-trail/floating-evidence.json` 及 `shots/*.png`（v42 归档到当轮 `D/evidence/` 子目录） | 浏览器中断后重跑；探针不改源码；需先确认 `dut_lock` 无他域持锁、端口避让 |
| 15 | 离线 A* 对照（纯 Node） | `node tools/civ_walk.mjs --mode=astar --dry`（参数：`--mode` / `--kinds` / `--dry`，脚本 `:25-27,440`） | 未知（无历史基准；上一轮 `civ-astar-dry-post.log` 为离线干跑） | A* 可达性与节点数落日志；与 v41 离线对照一致或差异可归因 | 日志落当轮 `D/evidence/`；`--dry` 不写 `walk-connectivity.json` | 中断后重跑；干跑无写盘副作用 |
| 16 | 物理回放（**浏览器探针**，闭环判据） | `node tools/civ_walk.mjs --mode=segments`（可加 `--kinds=aurelian`；物理步 `physicsStep(1/60)`，端口 `CIV_PORT` 默认 8793，脚本 `:28-30`） | 未知（无历史基准；上一轮仅闭环 jovian 三段，aurelian/mycelia 物理步未重放） | 修前不通（沿用历史样本）、修后从环甲板可站立面走到城邦平台目标点；完整步日志（onGround/vy/坐标序列）+ 起锚/连廊中段/落点关键帧截图 | 轨迹与截图归档 `test/artifacts/round-2026-12-06/D/evidence/aurelian-route/` | 浏览器中断后重跑；历史 F1 原件 `test/artifacts/civ-design/walk-connectivity.json` 只读不覆盖 |
| 17 | 生产构建（浏览器步骤来源，可选） | `node node_modules/vite/bin/vite.js build`（等价 steps.csv 01-build；`offline_run.mjs:71`） | 1.40 s（历史基准，steps.csv 01-build） | 出现 `built in`；`dist/index.html` 生成 | `dist/` | 中断后重跑构建 |

### 耗时汇总口径

- **有 steps.csv 历史基准的 Node 安全步骤**（步骤 2/3/4/7/8/11/12/13/17）：合计 **205.31 s ≈ 3 分 25 秒**（历史基准，steps.csv；非本轮实测）。
- **无历史基准、未计入合计**：步骤 1（编辑）、5/6（parity 基线另存与自比对）、9/10（两种子 bbox）、14（O8 浏览器取证）、15/16（A* 与物理回放）。其中浏览器 / GPU 探针在主控独占计时窗口内一律不跑；上一轮 IDB、20 分钟长跑、堆快照、24 格矩阵、mn A-B 均未执行，不在本清单承诺耗时内。
- 全流程预计总耗时：**≥ 205.31 s（Node 安全部分历史基准合计）+ 上述未知项**；浏览器段需单独占窗口预算，不得并入 Node 计时。

---

## D-3.4 回滚路径

适用情形：v42 落地过程中任一步失败、归因不清，或触发条件事后被发现不成立。回滚只针对本轮 / 本波次改动；**不得**回退主控既有的 4 个未提交测试工具改动。

| # | 回退动作 | 具体做法 | 回退后验证方式 |
|---|---|---|---|
| R1 | 还原生成器源码 | 仅还原本波次触碰的文件：`git checkout -- src/config.ts src/wonder_civ.ts`（若草案还涉及其他 D 域文件，按 `git status` 单列后还原）；**不要**用 `git checkout -- .`，以免带走主控在途脏文件 | `git status` 中 `src/` 回到 HEAD 状态；`git diff -- src/` 为空 |
| R2 | 重建 v41 WASM | `node tools/build_wasm.mjs`；取 `src/wasm/mcvoxel.wasm` SHA256 与步骤 3 留存的重建前 v41 哈希比对 | 哈希一致（Rust 内核未动时应逐位相同）；不一致则排查 `rust/mcvoxel/src/` 是否被误改 |
| R3 | 处置 v42 草稿产物 | v42 基线 / 计数 / 普查 / bbox / audit JSON 均为本波次新文件：确认未误写 `tools/parity_baseline.json` 与 `test/artifacts/parity/parity-baseline-v40-fantasy.json`；v42 草稿 JSON 可删除或移入当轮 `backup/` 留档，不并入 v41 证据目录 | `tools/parity_baseline.json` 仍为 `worldgenVersion 41` 与五区 v41 哈希；`PARITY-NOTE.md` 未改 |
| R4 | 缓存命名空间注意点 | 若回滚前跑过 v42 会话，IDB 内可能残留 `mc2:* -v42:*` 前缀记录；回到 v41 后 `initCache` 的 `sweepStale` 会按 v41 前缀清理非 v41 键（`src/cache.ts:29-50`）。**禁止**手工把 v42 区块数据拷回 v41 命名空间（几何不同，回放即错） | v41 会话启动后无 v42 前缀键残留；旧 v41 缓存若已被 v42 会话清掉，按冷启动重新生成，属预期 |
| R5 | 存档兼容注意点 | 若 v42 会话写过存档，其 `worldStyle` 为 `fantasy-v42`；回到 v41 代码后该档按「未来版本」拒绝读取（`src/save.ts:66-68`）。回滚轮次不得承诺该档可直接继续；同家族 v41 及更早档仍放行 | 用 v41 既有存档验证可加载；v42 写档在 v41 下不出现在继续游戏列表（符合拒绝语义） |
| R6 | 回归校验 | `node test/verify.mjs --node-only` 通过；`node tools/structure_parity_check.mjs <tmp.json> --baseline tools/parity_baseline.json` 五区 PARITY OK；census / count / bbox / audit 数值与 v41 快照闭合 | 退出 0；五区哈希与 v41 基线一致；无新增漂移归因挂账 |
| R7 | 提交边界 | 本波次未 commit；回滚不涉及历史提交还原。若已误入提交，由主控按 git 历史单独处理，D 侧不执行 reset/rebase | `git log` 无本波次新增提交；工作树只剩主控既有脏文件 |

---

## D-3.5 触发条件

### D-3.5.1 本轮明确不做

- **不递增 `WORLDGEN_VERSION`**（`src/config.ts:50` 保持 41）。
- **不生成 v42 parity 基线**（不写 `parity-baseline-v42-fantasy.json`，不动 `tools/parity_baseline.json`）。
- 不改 `src/` 生成几何；不跑浏览器 / WebGPU / GPU 探针；不 commit。

### D-3.5.2 允许升版本的证据门槛（须全部满足）

1. **物理回放闭环**（唯一可走性终判）：浏览器物理回放证明「修前不通、修后从环甲板可站立面走到城邦平台目标点」；留存完整物理步日志（onGround / vy / 坐标序列）与起锚、连廊中段、落点关键帧截图，归档 D 域证据目录。A* 仅作候选定位，不能替代物理回放判据（口径见 `D/aurelian-route.md` §6.2、`findings.md` FND-D-002）。
2. **离线 A* 对照无旁溢**：体素 A* 对照结果与改动范围一致；其余七族、自然结构、地形指纹不出现非预期漂移。
3. **Node 校验通过**：`node test/verify.mjs --node-only` 退出 0；WASM 重建哈希核对一致；`worldgen_wasm_parity_test` PASS。
4. **基线另存纪律**：v42 基线写新文件（`test/artifacts/parity/parity-baseline-v42-fantasy.json` 口径），v41 基线与 v40 留档原样保留；基线 JSON 内 `worldgenVersion=42`，版本门禁（`structure_parity_check.mjs:116-118`）通过。
5. **差异归因闭合**：v42 回归的计数 / 普查 / bbox / audit 差异逐项归因到本波次 aurelian 连廊几何改动；凡非本改动引起的漂移，先排查再记录，不得并入 v42 结论（`D/aurelian-route.md` §4.3 口径）。
6. **其他挂账项未夹带**：jovian j2/j3、mycelia m2、O8 十二空带、mansion 竖向、giza 竖井若同波次动几何，须在同一波次注释与基线范围中显式列明；未定性前不借 v42 波次夹带。

### D-3.5.3 不满足时的处置

- 证据停留在离线 A* / 源码通读 / 历史锚点复核阶段：维持 v41，版本号与基线均不动；候选修复草案保留在 CR-D-05 与 `aurelian-route.md` §5。
- 物理回放被他域设备锁 / 窗口占用：顺延到空闲窗口，不抢浏览器、不改用离线结论冒充可走性证据。

---

## D-3.6 D 域账本缺口接续（已覆盖 file:line / 未覆盖）

### D-3.6.1 上一轮 D 域账本既有记录（`ledger/D.jsonl`，基准 commit `9f2ec0f7`）

| 文件 | 既有认领行段 | 状态 | 关联 finding |
|---|---|---|---|
| `src/wonder_civ.ts` | 全段 1-1948（条目 1）；第二轮补 572-602、860-979（条目 18） | 历史通读记录；本轮按当前 HEAD 复核三段（见下） | FND-D-001/002/003/004/012 |
| `src/worldgen.ts` | 14-15、1412-1510、1520-1629（条目 2）；55-73 纯注释修正（条目 17） | partial；地形 / 群系主体未逐行通读 | FND-D-012 / CR-D-03 |
| `src/extworldgen.ts` | 56-95、164-165、187-227、260-301、353-498、529-591、631-675、686-759 | partial | FND-D-011 |
| `src/worldgen_wonders.ts` | 1-30、40-109、122-188、201-215、289-307、373-387、446-460、516-530、578-592、646-661、722-736 | partial | — |
| `src/wonder_r27_a.ts` | 1-97（full） | 历史 full；本轮复核 1-96 | FND-D-009 |
| `src/wonder_r31_mansion.ts` | 1-193（full） | 历史 full；本轮复核 1-192 | FND-D-008 |
| `tools/civ_walk.mjs` | 1-120、196-325、600-799 | partial | FND-D-001/002/003/004 |
| `tools/structure_parity_check.mjs` | 1-86（full） | full；本轮补读 61-135 比对门禁 | FND-D-012 |
| `tools/wonder_civ_count.mjs` | 1-39 | partial（40-191 未认领） | FND-D-011 |
| `tools/wonder_site_census.mjs` | 1-40 | partial（41-77 未认领） | — |
| `tools/structure_instance_audit.mjs` | 8-12、44-54、164-259、314 | partial（1-7、13-43、55-163、260-313、315-324 未认领） | FND-D-008/009 |
| `tools/floating_cols_evidence.mjs` | 1-103 | partial | FND-D-005 |
| `tools/wonder_civ_bbox.mjs` | 69-171 | partial（1-68 未认领） | FND-D-012 |
| `tools/civ_design_shots.mjs` | 1-272（full） | full | FND-D-006/007 |
| `test/_browser_harness.mjs` | 59-66、86-121、128-200、216-266 | partial | — |

> 行数口径偏差：`targets.json` 记 `wonder_civ.ts` 1947 行、`wonder_r31_mansion.ts` 192 行、`wonder_r27_a.ts` 96 行；D.jsonl 早期条目记 1948/193/97 为记录偏差（条目 17 已注）。本轮实测当前 HEAD 行数：1947 / 192 / 96。

### D-3.6.2 本轮（HEAD c3cfa18）实际通读并补齐的 file:line

以下行段为本轮逐行读过，未凭历史记录转抄：

| 文件 | 本轮通读书段 | 读到的要点（仅记账，不改代码） |
|---|---|---|
| `src/worldgen.ts` | 1-98；278-284 | 模块导入与初始 `WORLD_CONTEXT`（33-39）；下界/末地隔离注释与 `pool=0`、`_setFantasyWorld` 门控（55-77）；`biomeAt` 分流（83-98）；`setWorldGenContext` 重设上下文与版本字段（279-283） |
| `src/config.ts` | 47-50（grep -C3 上下文） | `WORLDGEN_VERSION = 41` 定义行与历代波次长注释；未通读 61 行之后设置 / 文本表 |
| `src/cache.ts` | 1-120；195-239 | 家族解析、`sweepStale` 清理语义、`CACHE_FORMAT=2`、LRU/合批写入常量；`initCache` 命名空间拼接与兜底、`estimateCount` |
| `src/save.ts` | 45-70；270-284 | 存档槽位名固定、`worldStyle` 版本标记、同家族旧版本放行 / 跨家族与未来版本拒绝；写档字段 |
| `src/wonder_civ.ts` · aurelian 段 | 823-955 | `aurelianCenterRaw` 选址（823-830）；`stampAurelian`/`buildAurelian`：三主环、`walkDeck` 环甲板（843）、晶核晶簇、16 城邦 `disc` + `walkway` 径向连廊（856-866）、太阳帆、环外碎块、辐条、立体街区、空港环、对接臂、云海底座（867-954） |
| `src/wonder_civ.ts` · mycelia 段 | 1121-1254 | `myceliaCenterRaw`（1121-1128）；中央菌柄 + 梯田、7 菌盖（盖/褶/底板/菌柄/盖上小村）、四座卫星菌丝桥 `walkway`（1184-1190）、孢子灯、盖顶纹理 / 菌根 / 梯田栏杆拱撑、云海（1132-1253） |
| `src/wonder_civ.ts` · jovian 段 | 1534-1713 | `jovianCenterRaw`（1534-1541）；三层云环 + 两层 `ringDeck` 步道、层间斜梯 `walkway` 三段（1557-1564）、云眼、云上宫殿八塔 / 柱廊、3 宽十字天梯与天梯环、云海碎岛、外环廊灯塔、16 塔、天桥、云瀑与浮空岛城（1545-1712） |
| `src/wonder_r31_mansion.ts` | 1-192（全段） | 布局直推 `mansionLayout`（17-29）；场址门控 `mansionCenter`（33-43）；主体板 / 外墙 / 清腔 / 侧翼（50-116）；隔墙 / 门洞 / 宝箱 / 角灯（119-153）；两坡屋顶（156-172）；地下室 2×2 通道井 + 小室（175-183）；远景剪影 `mansionSilTop`（188-191）。**确认：三层之间无梯 / 梯井；地下井顶被一楼楼板掩盖（178）**，与 FND-D-008 一致 |
| `src/wonder_r27_a.ts` | 1-96（全段） | `fillBox` 裁剪（12-22）；giza 中央大厅 + 四向甬道侧墓室 + 石棺 / 烛台 / 宝箱（27-60）；地表 2×2 竖井（61-66）；Babel 32 间层间宝室（72-95）。**确认：竖井为 AIR 直落、无踏步台阶（62-63）**，与 FND-D-009 一致 |
| `tools/wonder_site_census.mjs` | 1-77（全段） | `--radii/--seed/--out` 参数；reach = radius + d.ext 枚举 / 过滤同口径；四档报告结构 |
| `tools/wonder_civ_count.mjs` | 1-60 | `--radius/--min/--seed/--out` 参数；指标口径（sites / generatedInstances / uniqueNonNaturalBlocks / independentStampBlocks）；61 行之后汇总写盘段未通读 |
| `tools/wonder_civ_bbox.mjs` | 1-70 | `--seed/--radius/--out/--kinds/--limit` 参数；bundle 打包 banner；`measure` 入口；71 行之后逐站测量段未通读 |
| `tools/structure_instance_audit.mjs` | 1-60 | `--seed/--world/--radius/--out` 参数；打包入口与 banner；61 行之后测量 / 洪泛段未通读 |
| `tools/build_wasm.mjs` | 1-18（全段） | 无 CLI 参数；`cargo build --release --target wasm32-unknown-unknown` → 拷贝 `src/wasm/mcvoxel.wasm` → chmod 644 |
| `tools/worldgen_wasm_parity_test.mjs` | 1-35（全段） | 无 CLI 参数；读 `src/wasm/mcvoxel.wasm` 注入 banner，走 `contracts_bundle_cache` 打包，断言结果 `__WORLDGEN_WASM_PARITY` |
| `tools/structure_parity_check.mjs` | 1-60；61-135 | 位置参数 / `--baseline` / `--region` 语义；bundle 单飞与 stamp 缓存；版本与五区比对门禁 |
| `tools/parity_stamp.mjs` | 1-39（全段） | 指纹输入 = 格式代际 + `src/**` + `parity_entry_impl.ts` + seed；缓存存纯函数输出不存 PASS/FAIL |
| `tools/parity_entry_impl.ts` | 1-54（全段） | 五区采样窗、列指纹 FNV-1a 口径；`worldgenVersion` 入结果 |
| `tools/material_family_matrix.mjs` | 1-30 | 无 CLI 参数；范围二材料族矩阵，读 audit 实例 JSON |
| `tools/floating_cols_evidence.mjs` | 1-45 | 浏览器探针；九站锚点表；端口避让；46 行之后邻接读数 / 截图段未通读 |
| `tools/civ_walk.mjs` | 22-30；438-443（参数与 A* 入口） | `--kinds/--mode/--probe-only/--dry/--max-steps`；离线 A* 干跑入口；物理步实现段未本轮通读 |
| `tools/offline_run.mjs` | 68-144；222-230；246-250 | 步骤注册表、身份指纹构成、plan 输出口径（新编排器；与上一轮临时脚本步骤名不同） |

### D-3.6.3 仍未覆盖 / 下一轮可补的 D 域缺口

| 文件 | 未覆盖行段（按当前 HEAD） | 说明 |
|---|---|---|
| `src/worldgen.ts` | 74-1411、1511-1519、1630-2605 | 地形 / 群系 / 主体 stamp 分派与文明锚定主体未逐行通读；本轮仅读注释与上下文片段 |
| `src/wonder_civ.ts` | 1-41；64-571；605-822；958-1120（voidchoir）；1257-1359（prism）；1360-1533（titan）；1716-1894（seraph / cloudreef）；1895-1937；1938-1947 | 常量 / Kit 绑定 / 基础原语群，以及 voidchoir、prism、titan、seraph、cloudreef 五族 build 段、`civAirspaceAt`、`scaledCivDesc` 与描述表；本轮只复核 aurelian / mycelia / jovian 三段 |
| `src/extworldgen.ts` | 1-55、96-163、166-186、228-259、302-352、499-528 等既有缺口（见 coverage.md:52） | 自然世界确定性后处理分派清单外的主体段未认领 |
| `src/worldgen_wonders.ts` | 31-39、110-121、189-200、216-288、308-372、388-445 等 11 段（coverage.md:42） | 自然 / 奇观地标 Layout + center + stamp 导出清单主体未通读 |
| `tools/wonder_civ_count.mjs` | 61-191 | 站点枚举循环、去重汇总与写盘段 |
| `tools/wonder_site_census.mjs` | 41-77 | 报告组装与写盘段（参数与枚举口径已读） |
| `tools/wonder_civ_bbox.mjs` | 71-171 | 逐站测量、层计数 / 顶部平台 / 裁剪计数与 failed 判据段 |
| `tools/structure_instance_audit.mjs` | 1-7、13-43、55-163、260-313、315-324 | 洪泛 / sealedAir / entryCheck 口径主体 |
| `tools/floating_cols_evidence.mjs` | 46-155 | 浏览器邻接读数、截图与归档段 |
| 其他 wonder 附属文件 | `src/wonder_r27_b.ts`、`src/wonder_r28_loot.ts`、`src/wonder_r30_station.ts`、`src/wonder_r32_altar.ts`、`src/wonder_r32_dragon.ts`、`src/wonder_r34_wither.ts`、`src/wonder_r35_beacon.ts` 等 | 上一轮 D 账本未认领；本轮未通读，不计入已覆盖 |

> 记账纪律：本表「本轮通读」列只记录本轮实际打开读过的行段；历史账本已认领但本轮未复核的段，保留在 D-3.6.1 既有记录中，不冒充本轮新读。后续轮次续跑时，应先核对当前 HEAD 行数与行号漂移，再补 D-3.6.3 缺口。
