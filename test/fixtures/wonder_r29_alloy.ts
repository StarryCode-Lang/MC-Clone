/* R29 下界合金链（Netherite Alloy）——独立数据模块，无 DOM/Three.js/游戏状态依赖。
 *
 * 集成方式（主线程后续挂接，本文件不改任何现有代码）：
 *  - IT_* 镜像常量（597-608）       → 主线程在 blocks.ts 物品常量段定义同名常量后，本文件镜像可直接对齐
 *  - ALLOY_ITEM_ENTRIES 12 条 def   → 贴进 blocks.ts 的 ITEMS 表（键 = 对应 IT_* 常量）
 *  - ANCIENT_DEBRIS_BLOCK = 612     → 贴进 blocktables.ts（ext 段 612 起空闲，SMITHING_TABLE=610/END_PORTAL_FRAME=611 之后）
 *  - ALLOY_RECIPES 10 条            → 贴进 crafting.ts RECIPES 数组（逐条换成 shapeless(ingredients, out, n) 调用）
 *  - ALLOY_FURNACE                  → 贴进 furnace.ts SMELTS 表（一行 [IT_ANCIENT_DEBRIS, IT_NETHERITE_SCRAP]；xp 由 smeltXp 自动计）
 *  - ALLOY_ICON_PIXELS / ALLOY_ICON_TONES → 贴进 creative_icon_data.ts（ITEM_MAPS['alloy*'] / ITEM_TONES['alloy*']）
 *  - NETHERITE_TONE                 → 贴进 creative_icon_data.ts ITEM_TONES.netherite + creative.ts itemTone 加 col 分支（见下）
 *
 * icon 着色机制侦察结论（creative.ts makeItemIcon + itemTone，2026-11 实读）：
 *  - 形状：ITEM_MAPS[it.kind]（12×12 字符画，'.' = 透明；新 kind 必须有 ITEM_MAPS 键，否则 makeItemIcon 崩）
 *  - 配色：itemTone(it) —— 盔甲四 kind 按 it.col 三选一（皮革/钻/金）其余回落铁色；
 *    其余 kind 先查 ITEM_TONES[it.kind]（扩展物品按种类配色），查不到再按 col 启发式（木/石/钻/金），仍不中回落铁色
 *  - 结论：既不是「按 col 单色着色」也不是「单一 PALETTES[kind]」→
 *      ① 三个材料物品用新 kind（alloyDebris/alloyScrap/alloyIngot），需要新 ITEM_MAPS 键 → 本文件导出 12×12 像素画
 *        + 新 ITEM_TONES 键（ALLOY_ICON_TONES，itemTone 第 82 行 `ITEM_TONES[it.kind]` 命中即生效，无需改 itemTone）
 *      ② 9 件装备复用现有 kind 的形状（sword/pick/axe/shovel/hoe/helmet/chestplate/leggings/boots 均已有 ITEM_MAPS），
 *        但 col 0x4a3f3a 不在 itemTone 的 col 分支里 → 装备会回落铁色。主线程需在 itemTone 的盔甲分支与
 *        col 启发式各加一行 `if (it.col === 0x4a3f3a) return NETHERITE_TONE;`（NETHERITE_TONE 由本文件提供），
 *        合金装备才与铁装区分；不加也能渲染（铁色回落），不阻塞集成
 *
 * 边界记录：
 *  - 锄：本项目只有木锄 IT_HOE_W = 558（无钻石/铁锄条目），合金锄升级配方以木锄为基底（官方为钻石锄，边界）
 *  - ItemDefinition 无击退抗性字段（全表 grep 确认），合金盔甲按现有条目风格不带 knockbackResist
 *    （官方合金盔甲击退抗性 0.1/kb，待字段上线再补）
 *  - shapeless 同物品多份 = ingredients 数组重复同一 ID（crafting.ts shapeless() 是多重集合语义；
 *    TNT 配方 5 火药 + 4 沙为先例）→ 锭配方：碎片 ×4 + 金锭 ×4 共 8 格（3×3 内，TNT 9 格先例）
 *  - 号段提示：物品 597-608 与 blocktables ext 方块段 597-608（PRAIL_X_ON=597 … IRON_BARS=608）数字重叠。
 *    物品/方块共用数字空间且 nameOf 优先取 ITEMS（IT_ENDER_EYE 撞号先例，D613 P0）——主线程挂接时需先迁移/确认
 *    ext 方块段，再在 blocks.ts 定义这批物品 ID；本文件按任务契约镜像 597-608。
 */
import {
  IT_GOLD_INGOT, IT_SWORD_D, IT_PICK_D, IT_AXE_D, IT_SHOVEL_D,
  IT_HOE_W, IT_DIAMOND_HELMET, IT_DIAMOND_CHESTPLATE, IT_DIAMOND_LEGGINGS, IT_DIAMOND_BOOTS,
} from '../../src/blocks';
import type { ItemDefinition } from '../../src/blocks';

/* 主线程将在 blocks.ts 定义以下常量；本文件用本地镜像常量避免循环依赖，
 * 值必须与 blocks.ts 保持一致（契约里有一致性断言，见 test/contracts/r27_r37_families.ts 的 R29 组）。 */
const IT_ANCIENT_DEBRIS = 617;
const IT_NETHERITE_SCRAP = 618;
const IT_NETHERITE_INGOT = 619;
const IT_SWORD_N = 620, IT_PICK_N = 621, IT_AXE_N = 622, IT_SHOVEL_N = 623, IT_HOE_N = 624;
const IT_HELMET_N = 625, IT_CHESTPLATE_N = 626, IT_LEGGINGS_N = 627, IT_BOOTS_N = 628;

/* 镜像常量表（主线程贴 blocks.ts 常量段的键值对来源） */
export const NETHERITE_IDS = {
  debris: 617, scrap: 618, ingot: 619,
  sword: 620, pick: 621, axe: 622, shovel: 623, hoe: 624,
  helmet: 625, chestplate: 626, leggings: 627, boots: 628,
};

/* —— ITEMS 表 12 条（官方数值：minecraft.wiki/w/Netherite_Ingot 等；字段风格同钻石条目）——
 * 主线程贴进 blocks.ts ITEMS 表：`[IT_ANCIENT_DEBRIS]: { … },` 逐条取 def。 */
export interface AlloyItemEntry { id: number; def: ItemDefinition }

export const ALLOY_ITEM_ENTRIES: AlloyItemEntry[] = [
  { id: IT_ANCIENT_DEBRIS,   def: { name: '远古残骸', en: 'Ancient Debris', kind: 'alloyDebris', col: 0x6a5244, noMine: true, maxStack: 64 } },
  { id: IT_NETHERITE_SCRAP,  def: { name: '下界合金碎片', en: 'Netherite Scrap', kind: 'alloyScrap', col: 0x8a6a52, noMine: true } },
  { id: IT_NETHERITE_INGOT,  def: { name: '下界合金锭', en: 'Netherite Ingot', kind: 'alloyIngot', col: 0x4a3f3a, noMine: true } },
  // 工具（官方：攻击伤害/攻速/采掘速度/耐久 2031；字段风格同 IT_SWORD_D / IT_PICK_D 行）
  { id: IT_SWORD_N,   def: { name: '下界合金剑', en: 'Netherite Sword', dmg: 8, atkSpeed: 1.6, kind: 'sword', col: 0x4a3f3a, noMine: true, maxStack: 1, durability: 2031 } }, // 第5波官方口径校准（/w/Sword 信息框）
  { id: IT_PICK_N,    def: { name: '下界合金镐', en: 'Netherite Pickaxe', speed: 9, tier: 4, kind: 'pick', col: 0x4a3f3a, maxStack: 1, durability: 2031 } },
  { id: IT_AXE_N,     def: { name: '下界合金斧', en: 'Netherite Axe', speed: 9, dmg: 10, atkSpeed: 1.0, kind: 'axe', col: 0x4a3f3a, maxStack: 1, durability: 2031 } }, // 钻石斧无 tier 字段，斧不上 tier（同 IT_AXE_D 风格）
  { id: IT_SHOVEL_N,  def: { name: '下界合金锹', en: 'Netherite Shovel', speed: 9, dmg: 5.5, kind: 'shovel', col: 0x4a3f3a, maxStack: 1, durability: 2031 } },
  { id: IT_HOE_N,     def: { name: '下界合金锄', en: 'Netherite Hoe', speed: 9, tier: 4, kind: 'hoe', col: 0x4a3f3a, noMine: true, maxStack: 1, durability: 2031 } }, // IT_HOE_W 风格 + 官方速度/耐久
  // 盔甲（官方：护甲点 3/8/6/3、韧性 3、耐久 407/592/555/481；字段风格同 IT_DIAMOND_* 行）
  { id: IT_HELMET_N,     def: { name: '下界合金头盔', en: 'Netherite Helmet', armor: 3, tough: 3, kind: 'helmet', col: 0x4a3f3a, noMine: true, maxStack: 1, durability: 407 } },
  { id: IT_CHESTPLATE_N, def: { name: '下界合金胸甲', en: 'Netherite Chestplate', armor: 8, tough: 3, kind: 'chestplate', col: 0x4a3f3a, noMine: true, maxStack: 1, durability: 592 } },
  { id: IT_LEGGINGS_N,   def: { name: '下界合金护腿', en: 'Netherite Leggings', armor: 6, tough: 3, kind: 'leggings', col: 0x4a3f3a, noMine: true, maxStack: 1, durability: 555 } },
  { id: IT_BOOTS_N,      def: { name: '下界合金靴子', en: 'Netherite Boots', armor: 3, tough: 3, kind: 'boots', col: 0x4a3f3a, noMine: true, maxStack: 1, durability: 481 } },
];

/* —— 配方 10 条（crafting.ts shapeless() 调用参数镜像；kind 字段名与 Recipe 接口一致）——
 * 主线程贴进 crafting.ts RECIPES 数组：逐条换成 shapeless(ingredients, out, n)。
 * 锭配方：官方「碎片 ×4 + 金锭 ×4」无序（多重集合：同一 ID 重复即多份）；升级配方：锭 + 对应钻石装备 → 合金装备。 */
export interface AlloyRecipe { kind: 'shaped' | 'shapeless'; ingredients: number[]; out: number; n: number }

export const ALLOY_RECIPES: AlloyRecipe[] = [
  // 锭：碎片 ×4 + 金锭 ×4 → 1（官方 2×2 无序）
  { kind: 'shapeless', ingredients: [IT_NETHERITE_SCRAP, IT_NETHERITE_SCRAP, IT_NETHERITE_SCRAP, IT_NETHERITE_SCRAP, IT_GOLD_INGOT, IT_GOLD_INGOT, IT_GOLD_INGOT, IT_GOLD_INGOT], out: IT_NETHERITE_INGOT, n: 1 },
  // 装备升级 9 条：锭 + 基底装备 → 合金装备（官方 Smithing；本项目无锻造台配方语义，用工作台无序近似）
  { kind: 'shapeless', ingredients: [IT_NETHERITE_INGOT, IT_SWORD_D],   out: IT_SWORD_N,   n: 1 },
  { kind: 'shapeless', ingredients: [IT_NETHERITE_INGOT, IT_PICK_D],    out: IT_PICK_N,    n: 1 },
  { kind: 'shapeless', ingredients: [IT_NETHERITE_INGOT, IT_AXE_D],     out: IT_AXE_N,     n: 1 },
  { kind: 'shapeless', ingredients: [IT_NETHERITE_INGOT, IT_SHOVEL_D],  out: IT_SHOVEL_N,  n: 1 },
  { kind: 'shapeless', ingredients: [IT_NETHERITE_INGOT, IT_HOE_W],     out: IT_HOE_N,     n: 1 }, // 边界：无钻石锄，木锄为基底
  { kind: 'shapeless', ingredients: [IT_NETHERITE_INGOT, IT_DIAMOND_HELMET],    out: IT_HELMET_N,     n: 1 },
  { kind: 'shapeless', ingredients: [IT_NETHERITE_INGOT, IT_DIAMOND_CHESTPLATE], out: IT_CHESTPLATE_N, n: 1 },
  { kind: 'shapeless', ingredients: [IT_NETHERITE_INGOT, IT_DIAMOND_LEGGINGS],  out: IT_LEGGINGS_N,   n: 1 },
  { kind: 'shapeless', ingredients: [IT_NETHERITE_INGOT, IT_DIAMOND_BOOTS],     out: IT_BOOTS_N,      n: 1 },
];

/* —— 熔炼：远古残骸 → 下界合金碎片（官方炉方）——
 * furnace.ts SMELTS 为 Map<number, number>，xp 由 smeltXp(输入) 自动计（无需 xp 字段）。 */
export const ALLOY_FURNACE: { in: number; out: number; xp?: number } = { in: IT_ANCIENT_DEBRIS, out: IT_NETHERITE_SCRAP };

/* —— ext 方块 ID 镜像：远古残骸方块（主线程在 blocktables.ts 定义 ANCIENT_DEBRIS_BLOCK = 612）—— */
export const ANCIENT_DEBRIS_BLOCK = 612;

/* —— 12×12 像素画（makePixIcon 规则：'.' = 透明；每字符须在对应调色板有定义）——
 * 装备 9 件复用现有 kind 的 ITEM_MAPS（sword/pick/… 均已有），无需新像素画；仅三个新 kind 材料物品需要。 */
export const ALLOY_ICON_PIXELS: Record<string, string[]> = {
  // 远古残骸：暗棕块面 + 浅棕螺旋纹（官方 Ancient Debris 纹理近似）
  alloyDebris: [
    '............',
    '..XXXxXX....',
    '.XoXXxXXX...',
    '.XxXXoXXXx..',
    '..XXXxXXoX..',
    '..XoXXxXXX..',
    '.XXxXXXoXX..',
    '.XXXxXXXX...',
    '..XXoXXx....',
    '............',
    '............',
    '............',
  ],
  // 下界合金碎片：四块不规则碎屑（官方 Netherite Scrap 纹理近似）
  alloyScrap: [
    '............',
    '..XX...XX...',
    '.XxXX.XXXx..',
    '.XXXX..XXX..',
    '..oXX...Xo..',
    '............',
    '....XX..XX..',
    '...XXXX.XXx.',
    '...XxXX.XXX.',
    '....XX...o..',
    '............',
    '............',
  ],
  // 下界合金锭：深色锭体 + 金点（官方 Netherite Ingot 复合材质近似）
  alloyIngot: [
    '............',
    '............',
    '...XXXXXX...',
    '..XxXXXXXX..',
    '.XXxXXXXXXo.',
    '.XXXXXXXXXo.',
    '..XXXXXXGo..',
    '..oXXXXXo...',
    '...ooooo....',
    '............',
    '............',
    '............',
  ],
};

/* 配套调色板（键须覆盖对应像素画用到的所有字母；贴进 creative_icon_data.ts ITEM_TONES，
 * itemTone 第 82 行 `ITEM_TONES[it.kind]` 按 kind 命中即生效）。 */
export const ALLOY_ICON_TONES: Record<string, Record<string, string>> = {
  alloyDebris: { X: '#6a5244', x: '#8a6a52', o: '#4e3a2f' },
  alloyScrap:  { X: '#8a6a52', x: '#a8825f', o: '#5f4638' },
  alloyIngot:  { X: '#4a3f3a', x: '#6f6158', o: '#2c2521', G: '#c9a13d' },
};

/* 合金装备配色（贴进 ITEM_TONES.netherite + creative.ts itemTone 加
 * `if (it.col === 0x4a3f3a) return NETHERITE_TONE;` 分支——盔甲分支与 col 启发式各一行；
 * G/H/L/S 沿用工具调色板公共柄部色，与 ITEM_TONES.diamond 同构）。 */
export const NETHERITE_TONE: Record<string, string> = {
  X: '#4a3f3a', x: '#6f6158', o: '#2c2521',
  G: '#4a3620', H: '#5a3a1a', L: '#5a9e2a', S: '#e8e2d0',
};
