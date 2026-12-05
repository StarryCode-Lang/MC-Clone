# 主控域发现（共享文件：main.ts / config.ts / blocks.ts / blocktables.ts / types.ts）

## FND-M-001 按需加载 autotest 会在现有运行器下静默打死全部浏览器用例（本轮复现，已回退）
- 位置: src/main.ts:128（静态 `import { createAutotest } from './autotest'`）、main.ts:575
- 动机: src/autotest.ts 为 3084 行 / 189.6 KB，仅 `?autotest=1` 使用，却静态进生产包。
- 改动: 改为 `const autoTestFn = AUTOTEST ? (await import('./autotest')).createAutotest() : null;`
- 结果:
  - 构建收益成立：主包 941.60 kB → 879.70 kB（-61.9 kB），gzip 329.42 kB → 308.63 kB（-20.8 kB），
    新增独立分包 `dist/assets/autotest-BZlVcEiR.js` 65.80 kB。
  - 但 `npm test` 由 **104 pass / 0 fail / TEST:DONE=true** 变成 **0 pass / 1 fail / TEST:DONE=false**，
    且 `缺少必需用例` 列出全部 37 条。
- A/B 对照（同一构建流程，仅 src/main.ts 不同）:
  - HEAD 版 main.ts：`npm test` → 104 pass, 0 fail, TEST:DONE=true（TIMING total=7010ms）
  - 按需加载版：`npm test` → 0 pass, 1 fail, TEST:DONE=false；页面 DOM 中不存在 `id="testlog"` 节点，
    说明 `createAutotest()` 根本没被执行到（autotest.ts:74-77 会立即建该节点）。
- 根因（本轮确认的作用链，不是猜测）:
  1. `test/run_autotest.mjs` 主路径靠 `--enable-logging=stderr` 实时读 `TEST:` 行，
     该路径在 Chrome 158.0.8127.108 上失败：日志原文 `stderr 日志驱动失败，回退 dump-dom: 未从 stderr 捕获到页面 console 输出`。
  2. 回退路径用 `--dump-dom --virtual-time-budget=N`；动态 `import()` 的分包抓取在虚拟时间预算内未完成，
     页面在 `await import('./autotest')` 处停住，因此测试节点与用例全部不出现。
- 处置: **已回退**（`git checkout -- src/main.ts`），回退后 `npm test` 恢复 104 pass / 0 fail。回退的依据是
  「测试可达性 > 62 kB 体积收益」，不是"来不及做"。
- 解锁条件（移交 F 域）: 运行器改为不依赖虚拟时间（真实时间 + CDP/事件驱动，或修好 stderr 捕获）后，
  本优化可直接重放（改动仅 2 处、A/B 数据已在上面），预期收益同上。
- 证据: 两次 `npm test` 摘要见本轮终端记录；构建产物 `dist/assets/`。

## FND-M-002 存档无世界家族字段 + 方块 ID 世界相关语义 = 跨世界污染是不可逆的数据事故（本轮静态可核实）
- 位置: src/savedata.ts（校验仅 seed/version，无 world/family 字段；grep `world|family|dimension` 无命中）；
  src/blocks.ts:2460-2475（NETHER_WORLD / END_WORLD 分支在模块加载时覆盖同一批 u8 ID 的名称/贴图/掉落/硬度）
- 机制: 同一份 u8 区块数据被不同世界会话解释成不同方块——下界里 `STONE(3)` 是下界岩（落格仍是 STONE），
  末地里 `STONE` 是末地石、`TALL_GRASS` 是紫颂植物、`SANDSTONE` 是紫珀、`GLOWSTONE` 是末地烛。
  差异不止外观：掉落物、硬度、发光等级都变。
- 后果: 跨家族导入若被接受，会把整片下界岩地形读成石头，再保存回目标槽后原语义不可恢复。
  这条比"缓存串世界"高一个危害等级，因为它写进用户存档且不可逆。
- 移交: A 域 S3/S5 必须做家族字段 + 写回前拒绝 + 旧档推断策略（不默认 natural）；回归要有
  "下界档导入自然世界→拒绝且原档不变"与"末地换装语义导出-导入后保持一致"两条用例。
- 证据: 本轮 grep 与源码行段；`docs/round-2026-12-05/00-plan.md` 不可破坏项。

## FND-M-003 方块表与内核权威表当前无漂移（本轮实测）
- 命令: `node tools/table_drift_check.mjs`（exit=0）
- 结果: 272 个块 ID 一致；OPAQUE 302 项一致；EMISSION 63 项一致；delta_test 硬拷贝 GEN_IDS 58 项、
  OPAQUE_SET、lb/le/em/lc 全一致；blocktables 0..2048 flags/LB/LE/EM 域全部一致。
- 说明: 这是本轮基线，不是历史结论。若后续任何域改动 blocks.ts / blocktables.ts，必须重跑本命令。

## FND-M-004 世界身份缺少统一取值，是缓存串世界的结构性成因（本轮静态可核实 + 已加接口）
- 位置: src/config.ts:21-27
- 现状: 世界身份只有三个互斥布尔 `FANTASY_WORLD / NETHER_WORLD / END_WORLD`，自然世界是"三者皆假"的隐含默认。
  唯一已有的规范化是 `SEED_STORAGE_KEY` 的四分支三元式；其他调用点各自重写，越界即静默串用。
  区块缓存把自然/下界/末地压成同一命名空间（`src/main.ts:579` 传 `!FANTASY_WORLD` → `src/cache.ts:162-168`），
  就是这个模式漏了一处。
- 修复（已提交 ae3fb4d）: 新增 `type WorldFamily = 'natural'|'fantasy'|'nether'|'end'`、
  `worldFamily()`、`WORLD_FAMILY`，分支顺序与 SEED_STORAGE_KEY 对齐（下界 > 末地 > 奇观 > 自然）。
  纯新增，`npm run typecheck` 通过，不改任何生成或存档行为。
- 用途: A 域修 cache.ts 键、S3 备份轮转、导出封装一律用它；main.ts:579 的调用改动由主控在收到 A 的
  change-request 后合并。