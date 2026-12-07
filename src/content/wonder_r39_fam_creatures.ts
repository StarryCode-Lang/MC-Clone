/* 我的世界 — 网页版
 * R39-F 批次：12 新生物 + 3 新附魔 + 19 新成就 —— 数据与纯逻辑模块。
 *
 * 职责边界（与主线程的分工）：本文件只产出「数据 + 纯函数」，零运行时依赖
 * （仅 type-only import，保证可被 node 契约测试直接打包）。实体注册 / AI / 模型挂接 /
 * 掉落表接入 mobDrops / 成就触发点接线全部由主线程完成，消费方式见各导出的注释。
 *
 * 数值口径：minecraft.wiki 各生物词条（HP / hitbox / 近战分档 / 掉落表）；
 * 项目不存在或未实现的掉落物按先例近似（墨囊≈发光墨囊、烈焰粉≈岩浆膏），
 * 完全不存在的置 drops=null 并在条目注释注明官方值。
 *
 * 物品 id 一律用字面量（与 blocks.ts 2026-11 实抓值一致，只读对照）：
 *   IT_COD=524 生鳕鱼 / IT_INK_SAC=413 墨囊 / IT_BONE=535 骨头 / IT_COAL=518 煤炭
 *   IT_BLAZE_POWDER=306 烈焰粉 / IT_GOLD_NUGGET=365 金粒 / IT_FLESH=534 腐肉
 *   IT_PORK_RAW=537 生猪排 / IT_STRING=556 线
 */
import type { EnchantDef } from '../enchants';
import type { AchvDef } from '../achievements';

/* ============================================================
   一、12 新生物数据
============================================================ */

export interface CreatureDef {
  type: string;
  zh: string;
  en: string;
  hp: number;
  /** true = 主动敌对（entities hostile 链追加）；false = 被动或中立（中立激怒逻辑主线程处理） */
  hostile: boolean;
  hitW: number;
  hitH: number;
  /** 近战三档伤害 [简单, 普通, 困难]；纯被动 null（中立生物激怒后可用，如北极熊/僵尸猪灵） */
  dmg: [number, number, number] | null;
  drops: Array<{ item: number; min: number; max: number; chance: number }> | null;
  /** 击杀经验代表值：敌对 5（官方统一口径）、烈焰人 10（官方）、岩浆怪大档 4（官方按 size 分档）、
   *  被动 2（主线程默认 1–3 随机）、蝙蝠/骷髅马 0（官方不掉） */
  xp: number;
  bodyColor: number;
  accentColor: number;
  /** 模型骨架类别：quadruped 四足（腿×4）/ biped 人形（腿×2）/ floater 悬浮（无腿）/
   *  cuber 立方分档体（无腿）/ fish 鱼形（无腿）——腿数映射与 walkAnim 接线见 mob_models 消费注释 */
  model: 'quadruped' | 'biped' | 'floater' | 'cuber' | 'fish';
}

import { EXTRA_CREATURE_MODEL } from './wonder_r39_fam_quartz.ts'; // 批 5 生物模型（.ts 扩展名）

export const CREATURES: readonly CreatureDef[] = [
  // —— R39 批 5 生物补 2（海豚 / 哞菇；数据同构）——
  { type: 'dolphin', zh: '海豚', en: 'Dolphin', hp: 10, hostile: false, hitW: 0.9, hitH: 0.6, dmg: null, drops: null, xp: 0, bodyColor: 0x5A7A8A, accentColor: 0xE0E8EC, model: 'fish' },
  { type: 'mooshroom', zh: '哞菇', en: 'Mooshroom', hp: 10, hostile: false, hitW: 0.9, hitH: 1.4, dmg: null, drops: [{ item: 536, min: 1, max: 3, chance: 1 }], xp: 0, bodyColor: 0xA30E0E, accentColor: 0xE8E0D8, model: 'quadruped' },
  // 1. 北极熊：中立（激怒后 4/6/9，官方 Polar Bear）；hitbox 1.4×1.4（官方）；官方掉生鳕鱼 0-2（IT_COD 已实现，按官方）
  { type: 'polar_bear', zh: '北极熊', en: 'Polar Bear', hp: 30, hostile: false, hitW: 1.4, hitH: 1.4,
    dmg: [4, 6, 9], drops: [{ item: 524, min: 0, max: 2, chance: 1 }], xp: 2,
    bodyColor: 0xe8e8ec, accentColor: 0xd8d8e0, model: 'quadruped' },
  // 2. 海龟：被动；hitbox 1.2×0.4（任务口径）；不掉落——官方掉海藻 0-2 但本项目无海藻物品，海龟壳（鳞甲）走合成不存在（drops=null）
  { type: 'sea_turtle', zh: '海龟', en: 'Sea Turtle', hp: 30, hostile: false, hitW: 1.2, hitH: 0.4,
    dmg: null, drops: null, xp: 2,
    bodyColor: 0x3e8e5a, accentColor: 0xc8d8a0, model: 'quadruped' },
  // 3. 发光鱿鱼：被动；hitbox 0.8×0.8（同 squid）；掉墨囊 1-3（官方掉发光墨囊 1-3，本项目以 IT_INK_SAC 近似）
  { type: 'glow_squid', zh: '发光鱿鱼', en: 'Glow Squid', hp: 10, hostile: false, hitW: 0.8, hitH: 0.8,
    dmg: null, drops: [{ item: 413, min: 1, max: 3, chance: 1 }], xp: 2,
    bodyColor: 0x1e3a5c, accentColor: 0x5fd7e8, model: 'floater' },
  // 4. 岩浆怪：敌对；大档 hitbox 2.4×2.4（官方 2.04 近似；中小档 0.8/1.6 由主线程 size 缩放，先例 slime）；
  //    伤害 [2.4,3,4.5]（官方大岩浆怪分档）；官方掉岩浆膏 0-1 / 25%——岩浆膏未实现，以 IT_BLAZE_POWDER 近似（边界）
  { type: 'magma_cube', zh: '岩浆怪', en: 'Magma Cube', hp: 16, hostile: true, hitW: 2.4, hitH: 2.4,
    dmg: [2.4, 3, 4.5], drops: [{ item: 306, min: 0, max: 1, chance: 0.25 }], xp: 4,
    bodyColor: 0x8e2b18, accentColor: 0xff7b1a, model: 'cuber' },
  // 5. 蝙蝠：被动；hitbox 0.5×0.9（官方）；无掉落、无经验（官方不掉 XP）
  { type: 'bat', zh: '蝙蝠', en: 'Bat', hp: 6, hostile: false, hitW: 0.5, hitH: 0.9,
    dmg: null, drops: null, xp: 0,
    bodyColor: 0x4a3a34, accentColor: 0x6b5548, model: 'floater' },
  // 6. 骷髅马：被动（可骑乘近似，先例 horse）；hitbox 1.2×1.35；官方掉骨头 0-2
  { type: 'skeleton_horse', zh: '骷髅马', en: 'Skeleton Horse', hp: 15, hostile: false, hitW: 1.2, hitH: 1.35,
    dmg: null, drops: [{ item: 535, min: 0, max: 2, chance: 1 }], xp: 0,
    bodyColor: 0xb8b8b0, accentColor: 0x8e8e88, model: 'quadruped' },
  // 7. 凋灵骷髅：敌对；hitbox 0.7×2.4（官方）；官方掉煤 0-1 + 骨头 0-2（石剑装备生成主线程按先例）
  { type: 'wither_skeleton', zh: '凋灵骷髅', en: 'Wither Skeleton', hp: 20, hostile: true, hitW: 0.7, hitH: 2.4,
    dmg: [5, 8, 12], drops: [{ item: 518, min: 0, max: 1, chance: 1 }, { item: 535, min: 0, max: 2, chance: 1 }], xp: 5,
    bodyColor: 0x3a3a3a, accentColor: 0x5a5a52, model: 'biped' },
  // 8. 烈焰人：敌对；hitbox 0.5×1.8（官方）；官方掉烈焰粉 0-1；官方击杀 10 XP（敌对统一 5 的例外，mobXp 特列）
  { type: 'blaze', zh: '烈焰人', en: 'Blaze', hp: 20, hostile: true, hitW: 0.5, hitH: 1.8,
    dmg: [4, 6, 9], drops: [{ item: 306, min: 0, max: 1, chance: 1 }], xp: 10,
    bodyColor: 0xd8a020, accentColor: 0x8a6a10, model: 'biped' },
  // 9. 炽足兽：被动；hitbox 0.9×1.7（官方）；官方掉线 2-5
  { type: 'strider', zh: '炽足兽', en: 'Strider', hp: 20, hostile: false, hitW: 0.9, hitH: 1.7,
    dmg: null, drops: [{ item: 556, min: 2, max: 5, chance: 1 }], xp: 2,
    bodyColor: 0x9a3030, accentColor: 0xe8c0c0, model: 'biped' },
  // 10. 羊驼：被动；hitbox 0.9×1.87（官方）；HP 官方 15-30 区间取 20（先例 horse 16）；不掉落——
  //     任务口径掉无（官方掉皮革 0-2；如需对齐 horse 先例可挂 IT_LEATHER 0-2，主线程自行取舍）
  { type: 'llama', zh: '羊驼', en: 'Llama', hp: 20, hostile: false, hitW: 0.9, hitH: 1.87,
    dmg: null, drops: null, xp: 2,
    bodyColor: 0xd8c8a8, accentColor: 0x9a7a50, model: 'quadruped' },
  // 11. 疣猪兽：敌对；hitbox 1.396×1.4（官方）；官方掉生猪排 2-4（IT_PORK_RAW；烧死转熟排走 burned 参数，主线程处理）；
  //     伤害官方随机区间 3-9/5-13/7-18，取下限口径（先例 vindicator 项目口径修正）
  { type: 'hoglin', zh: '疣猪兽', en: 'Hoglin', hp: 40, hostile: true, hitW: 1.396, hitH: 1.4,
    dmg: [3, 5, 8], drops: [{ item: 537, min: 2, max: 4, chance: 1 }], xp: 5,
    bodyColor: 0xa05a3a, accentColor: 0xe8d8c0, model: 'quadruped' },
  // 12. 僵尸猪灵：中立（被击激怒，主线程处理）；hitbox 0.6×1.95（官方）；官方掉金粒 0-1 + 腐肉 0-1；
  //     伤害 [5,8,12]（官方持金剑口径）
  { type: 'zombified_piglin', zh: '僵尸猪灵', en: 'Zombified Piglin', hp: 20, hostile: false, hitW: 0.6, hitH: 1.95,
    dmg: [5, 8, 12], drops: [{ item: 365, min: 0, max: 1, chance: 1 }, { item: 534, min: 0, max: 1, chance: 1 }], xp: 5,
    bodyColor: 0xc888a0, accentColor: 0x5a8a4a, model: 'biped' },
];

/* ============================================================
   二、模型构建参数（纯数据；主线程在 mob_models.ts 消费映射到 mobBox）
============================================================ */

export interface CreatureBox { w: number; h: number; d: number; color: number; x: number; y: number; z: number }
export interface CreatureEye { x: number; y: number; z: number; color: number }

/** 盒体坐标约定（与 mob_models.ts 的 mobBox 一致）：
 *  - x/y/z 为盒中心：y = 盒中心离地高度，-z 朝前（头/吻部 z 为负，与 pig 分支同向）；
 *  - 盒序 = 身体件在前、腿盒垫底（腿数由 model 类别映射：quadruped→4 / biped→2 / 其余→0），
 *    主线程按序拆分：前 bodyN 个直接 mobBox 挂 group，末尾 legCount 个走 piv 组（髋部 y+h/2）进 mm.legs；
 *  - eyes 为眼睛小贴盒参数（主线程以 0.08×0.08×0.06 定尺寸，只取位置与颜色）。 */
export function creatureModel(type: string): { boxes: CreatureBox[]; eyes: CreatureEye[] } | null {
  switch (type) {
    case 'polar_bear': // 身 / 头 / 吻 / 耳×2 / 腿×4 = 9 盒
      return {
        boxes: [
          { w: 1.3, h: 0.9, d: 2.0, color: 0xe8e8ec, x: 0, y: 1.0, z: 0.05 },
          { w: 0.6, h: 0.55, d: 0.6, color: 0xeeeef2, x: 0, y: 1.25, z: -1.2 },
          { w: 0.3, h: 0.25, d: 0.2, color: 0xf2f0ea, x: 0, y: 1.15, z: -1.55 },
          { w: 0.12, h: 0.12, d: 0.08, color: 0xd8d8e0, x: -0.22, y: 1.55, z: -1.2 },
          { w: 0.12, h: 0.12, d: 0.08, color: 0xd8d8e0, x: 0.22, y: 1.55, z: -1.2 },
          { w: 0.35, h: 0.55, d: 0.35, color: 0xe0e0e6, x: -0.45, y: 0.275, z: -0.65 },
          { w: 0.35, h: 0.55, d: 0.35, color: 0xe0e0e6, x: 0.45, y: 0.275, z: -0.65 },
          { w: 0.35, h: 0.55, d: 0.35, color: 0xe0e0e6, x: -0.45, y: 0.275, z: 0.65 },
          { w: 0.35, h: 0.55, d: 0.35, color: 0xe0e0e6, x: 0.45, y: 0.275, z: 0.65 },
        ],
        eyes: [
          { x: -0.16, y: 1.32, z: -1.51, color: 0x1a1a20 },
          { x: 0.16, y: 1.32, z: -1.51, color: 0x1a1a20 },
        ],
      };
    case 'sea_turtle': // 壳 / 腹 / 头 / 鳍×4（鳍当腿走摆动）= 7 盒
      return {
        boxes: [
          { w: 1.0, h: 0.45, d: 1.1, color: 0x3e8e5a, x: 0, y: 0.45, z: 0 },
          { w: 0.9, h: 0.15, d: 1.0, color: 0xc8d8a0, x: 0, y: 0.22, z: 0 },
          { w: 0.35, h: 0.3, d: 0.35, color: 0x4a9a66, x: 0, y: 0.5, z: -0.75 },
          { w: 0.3, h: 0.1, d: 0.4, color: 0x3a7a50, x: -0.55, y: 0.3, z: -0.3 },
          { w: 0.3, h: 0.1, d: 0.4, color: 0x3a7a50, x: 0.55, y: 0.3, z: -0.3 },
          { w: 0.25, h: 0.1, d: 0.35, color: 0x3a7a50, x: -0.5, y: 0.3, z: 0.45 },
          { w: 0.25, h: 0.1, d: 0.35, color: 0x3a7a50, x: 0.5, y: 0.3, z: 0.45 },
        ],
        eyes: [
          { x: -0.1, y: 0.55, z: -0.93, color: 0x141414 },
          { x: 0.1, y: 0.55, z: -0.93, color: 0x141414 },
        ],
      };
    case 'glow_squid': // 头/外套 / 触手×4 / 发光贴片×2 = 7 盒（悬浮无腿）
      return {
        boxes: [
          { w: 0.7, h: 0.7, d: 0.7, color: 0x1e3a5c, x: 0, y: 0.9, z: 0 },
          { w: 0.15, h: 0.5, d: 0.15, color: 0x24466e, x: -0.2, y: 0.3, z: -0.2 },
          { w: 0.15, h: 0.5, d: 0.15, color: 0x24466e, x: 0.2, y: 0.3, z: -0.2 },
          { w: 0.15, h: 0.5, d: 0.15, color: 0x24466e, x: -0.2, y: 0.3, z: 0.2 },
          { w: 0.15, h: 0.5, d: 0.15, color: 0x24466e, x: 0.2, y: 0.3, z: 0.2 },
          { w: 0.2, h: 0.1, d: 0.05, color: 0x5fd7e8, x: -0.18, y: 1.1, z: -0.36 },
          { w: 0.2, h: 0.1, d: 0.05, color: 0x5fd7e8, x: 0.18, y: 1.1, z: -0.36 },
        ],
        eyes: [
          { x: -0.25, y: 0.95, z: -0.3, color: 0x5fd7e8 },
          { x: 0.25, y: 0.95, z: -0.3, color: 0x5fd7e8 },
        ],
      };
    case 'magma_cube': // 外层 / 内核 / 眼板 / 底裙 / 顶刺 = 5 盒（cuber 无腿，弹跳动画主线程走 slime 分支近似）
      return {
        boxes: [
          { w: 1.6, h: 1.6, d: 1.6, color: 0x8e2b18, x: 0, y: 0.8, z: 0 },
          { w: 1.0, h: 1.0, d: 1.0, color: 0xff7b1a, x: 0, y: 0.8, z: 0 },
          { w: 0.9, h: 0.2, d: 0.1, color: 0x6a1a0e, x: 0, y: 1.05, z: -0.75 },
          { w: 1.7, h: 0.2, d: 1.7, color: 0x7a2414, x: 0, y: 0.1, z: 0 },
          { w: 0.3, h: 0.2, d: 0.3, color: 0x7a2414, x: 0, y: 1.75, z: 0 },
        ],
        eyes: [
          { x: -0.22, y: 1.05, z: -0.81, color: 0xffd23e },
          { x: 0.22, y: 1.05, z: -0.81, color: 0xffd23e },
        ],
      };
    case 'bat': // 身 / 头 / 耳×2 / 翼×2 = 6 盒（悬浮无腿）
      return {
        boxes: [
          { w: 0.35, h: 0.35, d: 0.35, color: 0x4a3a34, x: 0, y: 0.6, z: 0 },
          { w: 0.3, h: 0.3, d: 0.3, color: 0x52423a, x: 0, y: 0.75, z: -0.2 },
          { w: 0.08, h: 0.15, d: 0.06, color: 0x3a2e28, x: -0.1, y: 0.95, z: -0.2 },
          { w: 0.08, h: 0.15, d: 0.06, color: 0x3a2e28, x: 0.1, y: 0.95, z: -0.2 },
          { w: 0.5, h: 0.05, d: 0.3, color: 0x6b5548, x: -0.4, y: 0.65, z: 0 },
          { w: 0.5, h: 0.05, d: 0.3, color: 0x6b5548, x: 0.4, y: 0.65, z: 0 },
        ],
        eyes: [
          { x: -0.08, y: 0.78, z: -0.36, color: 0x1a1210 },
          { x: 0.08, y: 0.78, z: -0.36, color: 0x1a1210 },
        ],
      };
    case 'skeleton_horse': // 身 / 颈 / 头 / 腿×4 = 7 盒
      return {
        boxes: [
          { w: 0.55, h: 0.6, d: 1.2, color: 0xb8b8b0, x: 0, y: 0.95, z: 0.05 },
          { w: 0.25, h: 0.5, d: 0.3, color: 0xb0b0a8, x: 0, y: 1.45, z: -0.5 },
          { w: 0.3, h: 0.3, d: 0.6, color: 0xc0c0b8, x: 0, y: 1.65, z: -0.85 },
          { w: 0.15, h: 0.7, d: 0.15, color: 0x9e9e96, x: -0.22, y: 0.35, z: -0.45 },
          { w: 0.15, h: 0.7, d: 0.15, color: 0x9e9e96, x: 0.22, y: 0.35, z: -0.45 },
          { w: 0.15, h: 0.7, d: 0.15, color: 0x9e9e96, x: -0.22, y: 0.35, z: 0.45 },
          { w: 0.15, h: 0.7, d: 0.15, color: 0x9e9e96, x: 0.22, y: 0.35, z: 0.45 },
        ],
        eyes: [
          { x: -0.1, y: 1.7, z: -1.15, color: 0x2a2a2a },
          { x: 0.1, y: 1.7, z: -1.15, color: 0x2a2a2a },
        ],
      };
    case 'wither_skeleton': // 头 / 躯干 / 臂×2 / 腿×2 = 6 盒
      return {
        boxes: [
          { w: 0.45, h: 0.45, d: 0.45, color: 0x3a3a3a, x: 0, y: 2.05, z: 0 },
          { w: 0.45, h: 0.65, d: 0.25, color: 0x444444, x: 0, y: 1.5, z: 0 },
          { w: 0.15, h: 0.6, d: 0.15, color: 0x5a5a52, x: -0.32, y: 1.55, z: 0 },
          { w: 0.15, h: 0.6, d: 0.15, color: 0x5a5a52, x: 0.32, y: 1.55, z: 0 },
          { w: 0.15, h: 0.75, d: 0.15, color: 0x5a5a52, x: -0.13, y: 0.4, z: 0 },
          { w: 0.15, h: 0.75, d: 0.15, color: 0x5a5a52, x: 0.13, y: 0.4, z: 0 },
        ],
        eyes: [
          { x: -0.11, y: 2.1, z: -0.23, color: 0xff9a20 },
          { x: 0.11, y: 2.1, z: -0.23, color: 0xff9a20 },
        ],
      };
    case 'blaze': // 头 / 核心柱 / 环绕棒×4 = 6 盒（biped 但悬浮：腿数 0，棒随核心慢转，主线程近似）
      return {
        boxes: [
          { w: 0.4, h: 0.4, d: 0.4, color: 0xd8a020, x: 0, y: 1.55, z: 0 },
          { w: 0.35, h: 0.5, d: 0.35, color: 0x8a6a10, x: 0, y: 1.0, z: 0 },
          { w: 0.12, h: 0.55, d: 0.12, color: 0xf0b030, x: -0.32, y: 1.0, z: 0 },
          { w: 0.12, h: 0.55, d: 0.12, color: 0xf0b030, x: 0.32, y: 1.0, z: 0 },
          { w: 0.12, h: 0.55, d: 0.12, color: 0xf0b030, x: 0, y: 1.0, z: -0.32 },
          { w: 0.12, h: 0.55, d: 0.12, color: 0xf0b030, x: 0, y: 1.0, z: 0.32 },
        ],
        eyes: [
          { x: -0.1, y: 1.6, z: -0.21, color: 0xfff0a0 },
          { x: 0.1, y: 1.6, z: -0.21, color: 0xfff0a0 },
        ],
      };
    case 'strider': // 身 / 头 / 顶鬃 / 长腿×2 = 6 盒（biped：长腿摆动与 zombie 同轴）
      return {
        boxes: [
          { w: 0.6, h: 0.5, d: 0.9, color: 0x9a3030, x: 0, y: 1.35, z: 0 },
          { w: 0.35, h: 0.15, d: 0.3, color: 0xa83a3a, x: 0, y: 1.7, z: -0.55 },
          { w: 0.2, h: 0.15, d: 0.3, color: 0xe8c0c0, x: 0, y: 1.95, z: -0.3 },
          { w: 0.18, h: 1.1, d: 0.18, color: 0x7a2626, x: -0.25, y: 0.55, z: 0.1 },
          { w: 0.18, h: 1.1, d: 0.18, color: 0x7a2626, x: 0.25, y: 0.55, z: 0.1 },
        ],
        eyes: [
          { x: -0.12, y: 1.72, z: -0.73, color: 0xe8e8e8 },
          { x: 0.12, y: 1.72, z: -0.73, color: 0xe8e8e8 },
        ],
      };
    case 'llama': // 身 / 颈 / 头 / 耳×2 / 腿×4 = 9 盒
      return {
        boxes: [
          { w: 0.55, h: 0.7, d: 0.9, color: 0xd8c8a8, x: 0, y: 1.3, z: 0.05 },
          { w: 0.25, h: 0.55, d: 0.3, color: 0xd0c0a0, x: 0, y: 1.85, z: -0.35 },
          { w: 0.3, h: 0.3, d: 0.4, color: 0xdccca9, x: 0, y: 2.2, z: -0.42 },
          { w: 0.08, h: 0.15, d: 0.08, color: 0xc0b090, x: -0.1, y: 2.45, z: -0.45 },
          { w: 0.08, h: 0.15, d: 0.08, color: 0xc0b090, x: 0.1, y: 2.45, z: -0.45 },
          { w: 0.18, h: 0.85, d: 0.18, color: 0xb8a488, x: -0.2, y: 0.425, z: -0.3 },
          { w: 0.18, h: 0.85, d: 0.18, color: 0xb8a488, x: 0.2, y: 0.425, z: -0.3 },
          { w: 0.18, h: 0.85, d: 0.18, color: 0xb8a488, x: -0.2, y: 0.425, z: 0.3 },
          { w: 0.18, h: 0.85, d: 0.18, color: 0xb8a488, x: 0.2, y: 0.425, z: 0.3 },
        ],
        eyes: [
          { x: -0.11, y: 2.25, z: -0.63, color: 0x241a10 },
          { x: 0.11, y: 2.25, z: -0.63, color: 0x241a10 },
        ],
      };
    case 'hoglin': // 身 / 头 / 鼻 / 獠牙×2 / 腿×4 = 9 盒
      return {
        boxes: [
          { w: 1.25, h: 0.9, d: 1.4, color: 0xa05a3a, x: 0, y: 1.0, z: 0.05 },
          { w: 0.6, h: 0.55, d: 0.5, color: 0xaa6242, x: 0, y: 1.15, z: -1.0 },
          { w: 0.3, h: 0.25, d: 0.25, color: 0x94503a, x: 0, y: 1.0, z: -1.35 },
          { w: 0.08, h: 0.15, d: 0.08, color: 0xe8d8c0, x: -0.18, y: 0.95, z: -1.4 },
          { w: 0.08, h: 0.15, d: 0.08, color: 0xe8d8c0, x: 0.18, y: 0.95, z: -1.4 },
          { w: 0.28, h: 0.55, d: 0.28, color: 0x8a4c30, x: -0.45, y: 0.275, z: -0.5 },
          { w: 0.28, h: 0.55, d: 0.28, color: 0x8a4c30, x: 0.45, y: 0.275, z: -0.5 },
          { w: 0.28, h: 0.55, d: 0.28, color: 0x8a4c30, x: -0.45, y: 0.275, z: 0.5 },
          { w: 0.28, h: 0.55, d: 0.28, color: 0x8a4c30, x: 0.45, y: 0.275, z: 0.5 },
        ],
        eyes: [
          { x: -0.16, y: 1.3, z: -1.26, color: 0x1a0e08 },
          { x: 0.16, y: 1.3, z: -1.26, color: 0x1a0e08 },
        ],
      };
    case 'zombified_piglin': // 头 / 躯干 / 臂×2 / 腿×2 / 鼻吻 = 7 盒
      return {
        boxes: [
          { w: 0.45, h: 0.45, d: 0.45, color: 0xc888a0, x: 0, y: 1.7, z: 0 },
          { w: 0.5, h: 0.6, d: 0.28, color: 0x5a8a4a, x: 0, y: 1.15, z: 0 },
          { w: 0.16, h: 0.55, d: 0.16, color: 0xbe8098, x: -0.35, y: 1.2, z: 0 },
          { w: 0.16, h: 0.55, d: 0.16, color: 0xbe8098, x: 0.35, y: 1.2, z: 0 },
          { w: 0.18, h: 0.6, d: 0.18, color: 0x4a7a3c, x: -0.14, y: 0.32, z: 0 },
          { w: 0.18, h: 0.6, d: 0.18, color: 0x4a7a3c, x: 0.14, y: 0.32, z: 0 },
          { w: 0.2, h: 0.12, d: 0.08, color: 0xb8788f, x: 0, y: 1.72, z: -0.26 },
        ],
        eyes: [
          { x: -0.12, y: 1.78, z: -0.23, color: 0x3a6a2a },
          { x: 0.12, y: 1.78, z: -0.23, color: 0x3a6a2a },
        ],
      };
    case 'dolphin': {
      const spec = EXTRA_CREATURE_MODEL('dolphin');
      if (spec) return { boxes: spec.boxes.map(b => ({ ...b })), eyes: spec.eyes.map(e => ({ ...e })) };
      return null;
    }
    case 'mooshroom': {
      const spec = EXTRA_CREATURE_MODEL('mooshroom');
      if (spec) return { boxes: spec.boxes.map(b => ({ ...b })), eyes: spec.eyes.map(e => ({ ...e })) };
      return null;
    }
    default:
      return null;
  }
}

/* ============================================================
   三、掉落滚动（纯函数，rand 注入可测端点）
============================================================ */

/** 按 CREATURES.drops 滚动一次掉落：chance<1 先过概率门，再在 [min,max] 均匀取数；
 *  count=0 的条目不产出（与 mobDrops 语义一致）。未知类型 / drops=null → 空数组。 */
export function creatureDropRoll(type: string, rand: () => number): Array<{ item: number; count: number }> {
  const def = CREATURES.find(c => c.type === type);
  if (!def || !def.drops) return [];
  const out: Array<{ item: number; count: number }> = [];
  for (const d of def.drops) {
    if (d.chance < 1 && rand() >= d.chance) continue;
    const count = d.min + Math.floor(rand() * (d.max - d.min + 1));
    if (count > 0) out.push({ item: d.item, count });
  }
  return out;
}

/* ============================================================
   四、主线程贴表数据（12 条 × 3 表）
============================================================ */

/** mobrules.ts MOB_BODY 追加段（12 条；magma_cube 为大档，中小档由主线程 size 缩放，先例 slime）。 */
export const CREATURE_MOB_BODY: Record<string, { w: number; h: number }> = Object.fromEntries(
  CREATURES.map(c => [c.type, { w: c.hitW, h: c.hitH }]),
);

/** entities.ts MOB_HEALTH 追加段（12 条；与 CREATURES.hp 同源，主线程直接展开）。 */
export const CREATURE_MOB_HEALTH: Record<string, number> = Object.fromEntries(
  CREATURES.map(c => [c.type, c.hp]),
);

/** mobrules.ts MELEE_DAMAGE 追加段（6 条带伤害的：2 敌对 + 2 中立激怒可用；
 *  纯被动生物不进表——mobMeleeDamage 未知类型返回 0 的既有语义兜底）。 */
export const CREATURE_MELEE: Record<string, [number, number, number]> = Object.fromEntries(
  CREATURES.filter(c => c.dmg).map(c => [c.type, c.dmg as [number, number, number]]),
);

/* ============================================================
   五、3 新附魔（id 34-36 字面量；enchants.ts 定义同名常量后替换）
============================================================ */

/** enchants.ts ENCHANTS 数组追加段（EnchantDef 兼容形态）：
 *  - 34 冰霜行者 Frost Walker：max II / weight 1 / boots——消费端：水中站立生成冰（主线程简化为水中移速+，边界）
 *  - 35 疾行 Swift Sneak：max III / weight 1 / leggings——消费端：潜行移速 +
 *  - 36 灵魂疾行 Soul Speed：max III / weight 1 / boots——消费端：灵魂沙上方移速 +（soul_sand 方块族已在 R? 796）
 *  互斥建议：34 ↔ 32（Depth Strider，官方 Frost Walker ↔ Depth Strider 互斥）、34 ↔ 36（官方 Soul Speed ↔ Frost Walker 互斥）
 *  → 追加进 ENCH_EXCLUSIVE_GROUPS：[32, 34], [34, 36]。 */
export const ENCH_R39_DEFS: readonly EnchantDef[] = [
  { id: 34, key: 'frostWalker', zh: '冰霜行者', en: 'Frost Walker', max: 2, weight: 1, kinds: ['boots'] },
  { id: 35, key: 'swiftSneak', zh: '疾行', en: 'Swift Sneak', max: 3, weight: 1, kinds: ['leggings'] },
  { id: 36, key: 'soulSpeed', zh: '灵魂疾行', en: 'Soul Speed', max: 3, weight: 1, kinds: ['boots'] },
];

/** 占位导出：原计划第 4 条附魔经查重排除（sweeping=31 已占用），本批附魔定为 3 条。
 *  manifest 口径：生物 12 + 附魔 3 + 成就 19 = 34（总条目 122+24+34 = 180）。 */
export const CREATURE_ENCH4 = null;

/* ============================================================
   六、19 新成就（官方成就/进度表中项目未收录的可触发条目）
============================================================ */

/** achievements.ts ACHIEVEMENTS 数组追加段（19 条，id 全部不在现有 45 条中；AchvDef 兼容形态）。
 *  每条注释触发点（均在现有系统内：挖矿/合成/装备/熔炉/吃/钓鱼/铁轨/矿车/床/剪毛/砂轮/下界）。 */
export const ACHV19: readonly AchvDef[] = [
  { id: 'stoneAge', zh: '石器时代', en: 'Stone Age' },               // 触发：首次挖到圆石（mining 掉 COBBLE 拾取）
  { id: 'gettingAnUpgrade', zh: '升级啦', en: 'Getting an Upgrade' }, // 触发：首次合成石质工具（crafting 产出石镐/斧/锹，IT_PICK_S 等）
  { id: 'suitUp', zh: '整装待发', en: 'Suit Up' },                   // 触发：首次穿上任意盔甲（armor equip）
  { id: 'ironBelly', zh: '钢铁肚皮', en: 'Iron Belly' },             // 触发：熔炉首次熔出铁锭（furnace 产出 IT_IRON_INGOT，与拾取型 acquireHardware 区分）
  { id: 'fishyBusiness', zh: '腥味生意', en: 'Fishy Business' },     // 触发：首次钓起鱼（fishing 收线获得鱼类物品，与累计型 fisherman 区分）
  { id: 'delicious', zh: '大快朵颐', en: 'Time for Something Delicious' }, // 触发：首次吃下任意食物（eat）
  { id: 'onARail', zh: '轨道飞驰', en: 'On A Rail' },                // 触发：首次乘矿车移动（minecart ride 位移判定，先例 boatRider）
  { id: 'coverMeWithDiamonds', zh: '钻石护体', en: 'Cover Me with Diamonds' }, // 触发：首次穿上钻石盔甲件（armor equip 钻石档）
  { id: 'iceBucketChallenge', zh: '冰桶挑战', en: 'Ice Bucket Challenge' },   // 触发：首次获得冰块（拾取 ICE 方块物品）
  { id: 'aSeedyPlace', zh: '播种希望', en: 'A Seedy Place' },        // 触发：首次种下作物种子（crops plant）
  { id: 'sweetDreams', zh: '甜甜的梦', en: 'Sweet Dreams' },         // 触发：首次睡过一觉（bed 睡眠完成，先例 boatRider 事件型）
  { id: 'cutestPredator', zh: '最萌捕手', en: 'The Cutest Predator' }, // 触发：首次驯服猫（cat tame，先例 tameWolf）
  { id: 'glowAndBehold', zh: '微光乍现', en: 'Glow and Behold' },    // 触发：首次获得墨囊（拾取 IT_INK_SAC=413，本批 glow_squid 配套）
  { id: 'sneak100', zh: '潜行高手', en: 'Sneak 100' },               // 触发：潜行累计移动 100 格（潜行位移计数，与 35 疾行附魔呼应）
  { id: 'disenchanted', zh: '卸下魔法', en: 'Disenchanted' },        // 触发：首次用砂轮移除附魔（grindstone，先例 enchanter）
  { id: 'balancedDiet', zh: '营养均衡', en: 'A Balanced Diet' },     // 触发：吃过 5 种不同食物（eat 去重集合 ≥5）
  { id: 'weNeedToGoDeeper', zh: '更深处见', en: 'We Need to Go Deeper' }, // 触发：首次进入下界（portal 传送落地，下界合金链已有先例）
  { id: 'shearBrilliance', zh: '剪出光采', en: 'Shear Brilliance' }, // 触发：首次剪羊毛（shearWool 调用点，先例 cowTipper）
  { id: 'takeAim', zh: '箭在弦上', en: 'Take Aim' },                 // 触发：首次用弩射出箭（crossbow fire，先例 tippedBolt）
];
