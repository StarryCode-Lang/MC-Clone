// 浏览器 autotest 用例清单（run_autotest / verify 共用，分片模式的唯一事实来源）
//
// 为什么需要：verify 现在把 104 条用例分到 2 个 Chrome 分片并行执行（每个分片一个
// 独立页面/世界）。分片后单个 runner 只看得到自己那部分用例，必须由父进程按本清单
// 校验「所有用例都至少跑过一次、没有任何一条被漏掉」——校验强度与单进程全量一致。
//
// 维护：src/autotest.ts 里新增/删除 log('name', ...) 时同步更新 ALL_TESTS；
// verify 启动时若发现分片输出的用例集合与清单不一致会直接 FAIL（不静默漏跑）。
// REQUIRED_TESTS 保留原有子集语义（单分片直跑时 runner 用它做必需用例检查）。

export const ALL_TESTS = [
  'start', 'single-click-entry', 'escape-cursor-release', 'overlay-clickable', 'worker-fault-recovery',
  'wasm-kernel', 'mob-lifecycle-100', 'equipment-replace-100', 'projectile-thin-wall-100', 'spawn-grounded',
  'jump', 'walk', 'collision', 'mine-collect', 'place', 'creative-fly-place', 'daynight-clock', 'lighting',
  'lighting-delta', 'mobs', 'terrain', 'torch', 'underground', 'dig-down', 'spawn-underground', 'deep-dig',
  'roundtrip', 'furnace-smelt', 'furnace-facing', 'chest-facing', 'furnace-lit', 'bed', 'fluid-flow',
  'fluid-persist', 'eating', 'crops', 'mob-save', 'precip-shelter', 'audio-spatial', 'mob-los', 'shear',
  'armor', 'breed', 'effects', 'fx-pool', 'large-chest', 'chest-blocked', 'mesh-pool', 'xp', 'creative-filter',
  'durability-bar', 'craft-status', 'pick-block', 'enchant', 'anvil', 'grindstone', 'lapis', 'craft3',
  'craftcontainers', 'enchbook', 'orbs', 'crops2', 'redstone2', 'redstone3', 'tripwire', 'dispenser', 'hopper',
  'observer', 'rail', 'minecart', 'redstoneext', 'sticky', 'pistonanim', 'pistonpush', 'platepower', 'evoker',
  'aqua', 'amethyst', 'totem', 'difficulty', 'redstone', 'trading', 'trading-level', 'brew', 'swim',
  'trade-tiers', 'shield', 'effecthud', 'command2', 'milk', 'wolfcollar', 'mobs3', 'painting', 'frame-rotate',
  'mobs-slime', 'mobs-horse', 'mobs-variants', 'golem-repair', 'insomnia', 'crossbow', 'combat4', 'mobs4',
  'nether', 'nether2',
];

export const REQUIRED_TESTS = new Set([
  'single-click-entry', 'escape-cursor-release', 'overlay-clickable', 'wasm-kernel',
  'spawn-grounded', 'jump', 'walk', 'collision', 'mine-collect', 'place',
  'creative-fly-place', 'daynight-clock', 'lighting', 'lighting-delta', 'mobs',
  'terrain', 'torch', 'underground', 'dig-down', 'spawn-underground', 'deep-dig',
  'roundtrip', 'furnace-smelt', 'fluid-flow', 'mob-save', 'mob-los', 'shear', 'effects', 'fx-pool', 'large-chest', 'mesh-pool',
  'armor', 'breed', 'equipment-replace-100', 'redstone2', 'totem', 'redstoneext',
]);

/** 分片数：verify 用 4 个 Chrome 并行跑 4 个**成本均衡**的片段；run_autotest 单独跑默认 1（全量单页）。
 *
 *  改造前是 2：src/autotest.ts 只有两个真正���分片边界（第 818 行），两段用例数 36 : 68
 *  （76% 挤在一段）。现在按实测用例耗时把 19.2s 总成本切成 4 段（≈3.7/5.1/4.6/4.9s），
 *  一个用例也不劈开。SHARDS=2 时片段归属与改造前的两段划分完全一致。
 *  父进程始终按本清单校验「各分片用例并集 = ALL_TESTS」，分片数变化不影响漏跑检测。
 *
 *  分片数是**可标定的**，且本机实测的结论是「不要分片」：
 *  tools/perf/autotest_shard_bench.mjs 在 4C8T 上跑同一套 104 用例（各 2 轮，中位数）——
 *    1 分片 20.6s；2 分片 26.1s；4 分片 28.8s（每轮并集都完整）。
 *  4 分片各自页内 3.7~5.5s 的前提是独占核；4 个 Chrome 同时跑时每个都被饿到 28s 级，
 *  而且 verify 里还与 2 个存档兼容 Chrome + 契约组抢核，实测 4 分片整段 43.3s、
 *  单分片 28.6s。所以默认 1；要复现分片收益请在独占机器上用 MCC_AUTOTEST_SHARDS 标定。 */
export const AUTOTEST_SHARDS = Math.max(1, Math.min(4,
  Number.parseInt(process.env.MCC_AUTOTEST_SHARDS || '', 10) || 1));