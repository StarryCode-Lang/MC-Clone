/* 我的世界 — 网页版
 * 接触类环境伤害规则（仙人掌 / 甜浆果丛 / 岩浆块）—— 纯常量 / 纯函数，零 DOM。
 *
 * 官方依据（minecraft.wiki，2026-11-22 实抓口径）：
 *   - 仙人掌：碰到侧面/顶面每 0.5s 1 点伤害；
 *   - 甜浆果丛：穿过时每 0.5s 1 点伤害（潜行可避免）；
 *   - 岩浆块：站上每 0.5s 1 点伤害（潜行/抗火免疫）；
 *   - 滴水石锥：只有摔落到石笋尖端才结算（见 blocks.dripstoneFallDamage，本模块不重复）。
 * 窒息：头部位于完整实心方块内每 0.5s 1 点——完整实心判定在 survival（blockTopHeight）。
 */
import { CACTUS, MAGMA_BLOCK, isCactus, isSweetBerryBush } from '../blocktables';

export const CONTACT_INTERVAL = 0.5;
export const CACTUS_CONTACT_DAMAGE = 1;
export const BERRY_CONTACT_DAMAGE = 1;
export const MAGMA_CONTACT_DAMAGE = 1;
export const SUFFOCATION_DAMAGE = 1;

export type ContactHazard = 'cactus' | 'sweetBerry' | 'magma';

export interface ContactContext {
  /** 脚部格方块。 */
  feet: number;
  /** 身体格方块（约 y+1.2）。 */
  body: number;
  /** 脚下格方块（约 y-0.1）。 */
  under: number;
  /** 脚部/身体层四邻方块（4 个）。 */
  sides: readonly number[];
  sneaking: boolean;
  /** 本拍是否有水平位移（甜浆果丛只对“穿过”生效）。 */
  moving: boolean;
  fireResistant: boolean;
}

/** 接触伤害来源判定（优先级：甜浆果 > 仙人掌 > 岩浆块；同拍只结算一次）。 */
export function contactHazard(c: ContactContext): ContactHazard | null {
  if (!c.sneaking && c.moving && (isSweetBerryBush(c.feet) || isSweetBerryBush(c.body))) return 'sweetBerry';
  if (c.under === CACTUS || c.sides.some(isCactus)) return 'cactus';
  if (!c.sneaking && !c.fireResistant && c.under === MAGMA_BLOCK) return 'magma';
  return null;
}

/** 接触伤害值（三源均为 1 点；函数保留以便官方数值差异时单点修改）。 */
export function contactDamage(h: ContactHazard): number {
  return h === 'cactus' ? CACTUS_CONTACT_DAMAGE : h === 'sweetBerry' ? BERRY_CONTACT_DAMAGE : MAGMA_CONTACT_DAMAGE;
}

/** 接触源 → 死因键（config 语言表）。 */
export function contactCause(h: ContactHazard): string {
  return h === 'cactus' ? 'causeCactus' : h === 'sweetBerry' ? 'causeBerry' : 'causeMagma';
}
