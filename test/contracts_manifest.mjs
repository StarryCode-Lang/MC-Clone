// 契约运行清单（verify / test:contracts 的唯一事实来源）
//
// 为什么需要清单：91 个契约如果各自 spawn 一个 node 进程，每文件 ~0.3s 的
// node 启动 + rolldown 原生模块加载会占掉总时长的一半。按依赖/耗时把契约分组，
// 每组一个进程内顺序多路复用，进程数从 79 降到 5；断言与语义完全不变。
//
// 分组规则（LPT 贪心，权重 = 实测单跑耗时，见 verify 输出的 契约:name 行）：
//   - 每组独立进程；组内顺序 import，组间并行；
//   - 组内跨契约的 globalThis 污染由 contracts_group_runner 的 snapshot/restore 隔离；
//   - 新增契约必须同时加入本清单（verify 启动时与 test/contracts/*.ts 目录对账，
//     不一致直接 FATAL，杜绝静默漏跑；meta_contract_manifest 契约再断一次）。
//
// GROUPS 的顺序按负载均衡排列；组内名单按字典序（与目录扫描一致，输出稳定）。

export const CONTRACT_GROUPS = [
  // load ≈ 2889
  [
    'batch10', 'batch6c', 'batch7d', 'batchd', 'batchf', 'batchg', 'cr02_cache_base', 'difficulty',
    'meta_contract_manifest', 'r27_r37_families', 'r75_r76', 'r77_deco', 'r80_mobs',
    'r81_geology', 'r83_combat_wave5', 'redstone_ext', 'wave16_fire', 'wave17_survival',
    'wire_wasm', 'wave19_light', 'wave19_ecology',
  ],
  // load ≈ 2878
  [
    'batch6a', 'batch8a', 'batch_r58', 'batchj', 'bed_geometry', 'dye_sheep', 'orbs',
    'r41_piston_anim', 'r61_deco2', 'r63_r64', 'r69_r70', 'r79_quick_wins',
    'r84_brew_wave6', 'redstone', 'wave13_redstone_base', 'wave16_explore',
    'lod_urgent', 'wave19_trial',
  ],
  // load ≈ 2878
  [
    'anvil_grindstone', 'batch6b', 'batche', 'enchant_deep', 'end', 'nether', 'nether2',
    'r40_sticky', 'r54_r55', 'r59_deco', 'r62_cmds', 'r65_r66', 'r86_wave8', 'smithing',
    'wave12_end_deep', 'world3', 'world_far_read', 'wave19_llama',
  ],
  // load ≈ 2879
  [
    'batch9', 'batchi', 'crafting_grid', 'enchant_combat', 'r39_families', 'r67_r68',
    'r71_r72', 'r82_dye_wood', 'r87_wave9', 'r88_hostile_spawners', 'r89_nether_deep',
    'redstone7', 'w7_agri', 'water_chest', 'wave14_copper_automation',
    'wave15_interactive_growth', 'honey_compost', 'wave19_polish',
  ],
  // load ≈ 2916
  [
    'atlas_capacity', 'batch7a', 'batch7b', 'batch7c', 'batch8b', 'batchc', 'creeper',
    'crops2', 'end_city', 'lapis', 'r60_ambient', 'r73_r74', 'trading', 'village_economy',
    'scaffolding', 'wave19_beacon', 'wave19_mode_button',
  ],
];

/** 清单内全部契约（去重后的字典序）。verify 与 meta 契约都用它做覆盖断言。 */
export const ALL_CONTRACTS = [...new Set(CONTRACT_GROUPS.flat())].sort();

export const MANIFEST_VERSION = 1;