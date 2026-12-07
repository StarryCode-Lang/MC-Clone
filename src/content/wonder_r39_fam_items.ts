/* R39-E 物品族（13 条目）：白色染料 1 + 杂物 12。
 * 零依赖纯数据模块（禁止 import——被 blocks/atlas/blocktables/crafting 经聚合模块
 * wonder_r39_families.ts 消费；item id 以 blocks.ts/blocktables.ts 实测值字面量写死）。
 *
 * 号段：
 *   白色染料 822（物品段）。原计划 819-828，但 R39-D 世界族方块占 787-821
 *   （moss_block=819，聚合挂接后 B.BLOCKS[819] 已存在）——同号双注册会造成
 *   isBlockItem 槽位歧义，染料顺延至 822；823-828 留空给后续批次。
 *   杂物 648-659：blocktables.ts 原注释「616-659 留空给后续 ext 方块」，R39-E 起该段
 *   改派物品族（638-647 仍留空）；号段注释/文档同步属主线程职责（本批禁止改现有文件）。
 *
 * 前勘修正（blocks.ts 162-165 行实测）：官方 16 色染料已全部存在——
 *   IT_DYE_RED=260/ORANGE=261/YELLOW=262/LIME=263/GREEN=264/CYAN=265/LIGHT_BLUE=266/
 *   PURPLE=267/MAGENTA=268/PINK=269/BROWN=270/BLACK=271/GRAY=272/LIGHT_GRAY=273/BLUE=274，
 *   白色由骨粉 IT_BONE_MEAL=559 充当（DYE_WOOL 白色行）。
 * 故本族染料只补「白色染料独立物品」这一真实缺口；其余颜色不重复建条目
 * （重复建同名染料会在创造库出现双条目、且不接入 DYE_WOOL/DYE_MIXES）。
 *
 * 杂项边界（均为纯物品，noMine=true 与 ITEM_DEFS 物品风格一致）：
 *   海绵/湿海绵：官方为方块，本项目简化为不可放置物品（kind 'sponge'/'spongeWet'，
 *     放置/吸水交互未做）；海绵 → 湿海绵无合成（炉烧/吸水路径省略）。
 *   龙息：喷溅→滞留酿造材料（第6波：末影龙击杀掉 2-4 瓶；无龙息云实体，边界见 alignment）。
 *   马铠 ×2 / 海龟壳：装备语义由 kind（'horseArmor'/'helmet'）承载，maxStack 1。
 *   陶片 ×3：考古系统未做，创造库存取；三片共用 kind+col（同底模），纹样差异待 icon 展开按 id 区分。
 *   矿车变体 ×2：放置/乘坐交互未做，物品语义先行（官方配方同型：1×2 竖排 shaped）。
 *
 * 配方 4 条（其余按官方语义省略：花→染料已有 DYE_OF_FLOWER 直映射；龙息=末影龙击杀掉落 + 酿造材料；
 * 马铠无配方；海龟壳需 5 鳞甲片✗；陶片=考古产出✗）：
 *   1. 骨粉 → 白色染料 1:1——官方无此配方（官方来源铃兰，本项目无此花），
 *      骨粉即项目白色染料替身，此条为独立条目的桥接配方。
 *   2. 火药 + 红色染料 → 烟花之星（官方：火药 + 任意染料 shapeless；red 为代表，
 *      其余染料色按同型扩展，未枚举）。
 *   3. 漏斗/矿车 → 漏斗矿车、4. TNT/矿车 → TNT 矿车（官方 1×2 竖排 shaped 同型）。
 */

export interface ItemsFamilyItem { id: number; def: { name: string; en: string; kind: string; col: number; noMine?: boolean; maxStack?: number; food?: number; sat?: number; armor?: number; tough?: number; durability?: number } }
export interface ItemsFamilyRecipe { pattern: string[]; key: Record<string, number>; out: number; n?: number }

/* id 镜像对照（配方材料，blocks.ts/blocktables.ts 实测）：IT_BONE_MEAL=559、IT_GUNPOWDER=283、
 * IT_DYE_RED=260、IT_MINECART=586（物品）；HOPPER=181、TNT=236（方块，crafting.ts 有方块材料先例）。 */

/** 染料族物品（补全官方 16 色：仅白色缺独立条目，其余 15 色 = blocks.ts 260-274 已存在）。 */
export const DYE_FAMILY_ITEMS: ItemsFamilyItem[] = [
  { id: 822, def: { name: '白色染料', en: 'White Dye', kind: 'dyeWhite', col: 0xE9ECEC, noMine: true, maxStack: 64 } },
];

/** 杂物族物品（648-659 连续 12 条）。 */
export const MISC_FAMILY_ITEMS: ItemsFamilyItem[] = [
  { id: 648, def: { name: '海绵', en: 'Sponge', kind: 'sponge', col: 0xC3C34D, noMine: true, maxStack: 64 } },
  { id: 649, def: { name: '湿海绵', en: 'Wet Sponge', kind: 'spongeWet', col: 0x7A9A3E, noMine: true, maxStack: 64 } },
  { id: 650, def: { name: '龙息', en: 'Dragon Breath', kind: 'dragonBreath', col: 0xE0A0F0, noMine: true, maxStack: 64 } },
  { id: 651, def: { name: '铁马铠', en: 'Iron Horse Armor', kind: 'horseArmor', col: 0xA8A8A8, noMine: true, maxStack: 1 } },
  { id: 652, def: { name: '钻石马铠', en: 'Diamond Horse Armor', kind: 'horseArmor', col: 0x4AEDD9, noMine: true, maxStack: 1 } },
  { id: 653, def: { name: '海龟壳', en: 'Turtle Shell', kind: 'helmet', col: 0x5A8F5A, noMine: true, maxStack: 1, armor: 2, durability: 275 } },
  { id: 654, def: { name: '烟花之星', en: 'Firework Star', kind: 'fireworkStar', col: 0xE8E8E8, noMine: true, maxStack: 64 } },
  { id: 655, def: { name: '棱纹陶片', en: 'Prism Sherd', kind: 'potterySherd', col: 0x9A6B4A, noMine: true, maxStack: 64 } },
  { id: 656, def: { name: '怒目陶片', en: 'Anger Sherd', kind: 'potterySherd', col: 0x9A6B4A, noMine: true, maxStack: 64 } },
  { id: 657, def: { name: '爱心陶片', en: 'Heart Sherd', kind: 'potterySherd', col: 0x9A6B4A, noMine: true, maxStack: 64 } },
  { id: 658, def: { name: '漏斗矿车', en: 'Minecart with Hopper', kind: 'minecartVariant', col: 0x8F8F8F, noMine: true, maxStack: 1 } },
  { id: 659, def: { name: 'TNT 矿车', en: 'Minecart with TNT', kind: 'minecartVariant', col: 0x8F8F8F, noMine: true, maxStack: 1 } },
];

/** 物品族配方（4 条；n 缺省 1，crafting.ts r.n ?? 1）。 */
export const ITEMS_FAMILY_RECIPES: ItemsFamilyRecipe[] = [
  { pattern: ['B'], key: { B: 559 }, out: 822 },              // 骨粉 → 白色染料（桥接，见头注）
  { pattern: ['G', 'D'], key: { G: 283, D: 260 }, out: 654 }, // 火药 + 红色染料 → 烟花之星
  { pattern: ['H', 'M'], key: { H: 181, M: 586 }, out: 658 }, // 漏斗 + 矿车 → 漏斗矿车
  { pattern: ['T', 'M'], key: { T: 236, M: 586 }, out: 659 }, // TNT + 矿车 → TNT 矿车
];
