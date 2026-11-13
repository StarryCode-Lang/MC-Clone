/* R36（D1003-1032）附魔 III：横扫边缘 / 深海探索者 / 激流（官方 Enchanting 表三条新增）。
 * 定义/等级/权重/互斥纯数据；消费端挂接（combat 横扫 / 玩家水中移速 / 三叉戟雨天位移）由主线程完成。
 *
 * 官方依据（minecraft.wiki，2026-11-14 实抓）：
 *   /w/Sweeping_Edge —— max III / weight 2 / 主物品剑；横扫溅射比 50% + 25%×级
 *                       （现行 wiki 公式为 1 + base×level/(level+1)，本项目按长期通行的 50%+25%×级 口径）
 *   /w/Depth_Strider —— max III / weight 2 / 主物品靴子；每级减免 30% 水中减速（水中效率 +1/3，III 级 ≈ 陆地步速）；
 *                       与 Frost Walker 互斥（exclusive_set；本项目无 Frost Walker，暂不建组）
 *   /w/Riptide       —— max III / weight 2 / 主物品三叉戟；雨天/水中右键发射玩家；
 *                       与忠诚/引雷互斥（exclusive_set: #minecraft:exclusive_set/riptide）
 *
 * 官方定义另带 minCost/maxCost 花费字段；本项目花费区间集中在 enchants.ts 的 COST_RANGES
 * （挂接数值见交付报告），注册表条目沿用 EnchantDef 精简字段，主线程直接贴入 ENCHANTS 尾部即可。
 */
import type { EnchantDef } from './enchants';
import { ENCH_CHANNELING, ENCH_LOYALTY } from './enchants';

/* ---- 附魔 ID（写进存档的整数，只能追加；接续 ENCH_VANISHING = 30）---- */
export const ENCH_SWEEPING = 31, ENCH_DEPTH_STRIDER = 32, ENCH_RIPTIDE = 33;

/** 扩展形状（文档用）：官方 enchantment 定义还带的花费字段。本项目花费集中在 enchants.ts 的
 *  COST_RANGES，注册表条目直接用 EnchantDef（见 ENCH3_DEFS），挂接无需任何转换。 */
export interface EnchDefX { id: number; key: string; zh: string; en: string; max: number; weight: number; kinds: readonly string[]; cost?: readonly [number, number] }

/** 三条新增附魔的定义（字段结构与 ENCHANTS 条目一致；主线程挂接时逐条贴入 ENCHANTS 尾部）。 */
export const ENCH3_DEFS: readonly EnchantDef[] = [
  { id: ENCH_SWEEPING, key: 'sweepingEdge', zh: '横扫边缘', en: 'Sweeping Edge', max: 3, weight: 2, kinds: ['sword'] },
  { id: ENCH_DEPTH_STRIDER, key: 'depthStrider', zh: '深海探索者', en: 'Depth Strider', max: 3, weight: 2, kinds: ['boots'] },
  { id: ENCH_RIPTIDE, key: 'riptide', zh: '激流', en: 'Riptide', max: 3, weight: 2, kinds: ['trident'] },
];

/** 官方互斥组追加（挂接时并入 ENCH_EXCLUSIVE_GROUPS 尾部；组只在尾部追加，既有索引不变）：
 *  - 激流 ↔ 忠诚 ↔ 引雷（官方 /w/Riptide 的 exclusive_set）。
 *  - 深海探索者 ↔ Frost Walker（官方互斥）暂不建组：单元素组不产生任何约束，引入 Frost Walker
 *    时把两者放进同一组即可。 */
export const ENCH3_EXCLUSIVE: ReadonlyArray<readonly number[]> = [[ENCH_RIPTIDE, ENCH_LOYALTY, ENCH_CHANNELING]];

/** 横扫边缘：横扫溅射伤害比 = 50% + 25%×级（I 0.75 / II 1.0 / III 1.25）。
 *  0 级返回 0.5——官方无此附魔时横扫固定 1 点，消费端结算须守卫（见挂接清单 interaction.ts）。 */
export function sweepingDamageRatio(level: number): number { return 0.5 + 0.25 * Math.max(0, level); }

/** 深海探索者：水中减速的保留乘数 = 1 − 30%×级（0 级 1 = 全额减速；III 级 0.1 ≈ 陆地步速，官方每级 +1/3 水中效率）。
 *  消费端：水中速度 = 陆地步速 −（陆地步速 − 现水中速度 3.1）× 本乘数（见挂接清单 player.ts）。 */
export function depthStriderMul(level: number): number { return 1 - 0.3 * Math.max(0, level); }

/** 激流：雨天/水中右键发射玩家的位移倍率 = 5 + 4×级（官方 level×9 格发射距离口径的近似；1→9 / 2→13 / 3→17）。
 *  消费端：interaction.ts 三叉戟右键分支命中激流时给 player.vel 沿视角方向 × 本倍率（见挂接清单）。 */
export function riptideLaunch(level: number): number { return 5 + 4 * Math.max(0, level); }

/** 本轮无专属成就（官方亦无对应成就）；保留挂载位与中英文名，主线程按 null 跳过。 */
export const ENCH3_ACHIEVEMENT: { id: 'enchant3', zh: '风急浪高', en: 'Surge and Sweep' } | null = null;
