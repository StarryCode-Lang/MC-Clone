/* 我的世界 — 网页版
 * 护甲：装备槽、护甲点数与减伤、耐久消耗
 *
 * 数值与公式按 https://minecraft.wiki/w/Armor ：
 *  - 护甲点数按件累加（皮革全套 7、金 11、铁 15、钻石 20），上限 30（本项目装备只有 4 件，实际最高 20）。
 *  - 减伤 = min(20, max(armor/5, armor − 4×damage/(min(toughness,20)+8))) / 25，最高 80%。
 *    也就是说护甲对高伤害的减免会衰减，韧性（只有钻石护甲有）能缓解衰减。
 *  - 每次受到可被护甲减免的伤害，每件护甲扣 floor(damage/4) 点耐久，最低 1 点。
 *  - 溺水与饥饿造成的伤害不被护甲减免（官方：armor 不作用于 drowning / starvation）。
 *
 * 本模块只维护状态与纯函数，不直接碰 DOM / Three.js，便于契约测试直接调用。
 */
import { ITEMS, IT_TURTLE_SHELL } from './blocks';
import {
  ENCH_BINDING, ENCH_UNBREAKING, ENCH_RESPIRATION, ENCH_DEPTH_STRIDER, ENCH_AQUA_AFFINITY,
  ENCH_FROST_WALKER, ENCH_SOUL_SPEED, ENCH_SWIFT_SNEAK, SOUL_SPEED_WEAR_CHANCE,
  enchLevelOf, epfFor, unbreakingSave, type DamageKind,
} from './enchants';
import type { ItemStack } from './types';

export const ARMOR_SLOT_COUNT = 4;
export type ArmorKind = 'helmet' | 'chestplate' | 'leggings' | 'boots';
/** 槽位顺序与官方装备栏一致：头 → 胸 → 腿 → 脚。 */
export const ARMOR_KINDS: readonly ArmorKind[] = ['helmet', 'chestplate', 'leggings', 'boots'];

/** 装备槽（0 头 / 1 胸 / 2 腿 / 3 脚）。生存与创造共用，随存档持久化。 */
export const armorSlots: Array<ItemStack | null> = new Array<ItemStack | null>(ARMOR_SLOT_COUNT).fill(null);

/** 物品对应的装备槽下标；不是护甲返回 -1。 */
export function armorSlotOf(type: number): number {
  const it = ITEMS[type];
  if (!it || it.armor === undefined) return -1;
  const i = ARMOR_KINDS.indexOf(it.kind as ArmorKind);
  return i;
}
export function isArmor(type: number): boolean {
  return armorSlotOf(type) >= 0;
}
/** 已装备的护甲点数总和。 */
export function armorPoints(): number {
  let n = 0;
  for (const s of armorSlots) if (s) n += ITEMS[s.type]?.armor ?? 0;
  return n;
}
/** 已装备的护甲韧性总和（只有钻石护甲有）。 */
export function armorToughness(): number {
  let n = 0;
  for (const s of armorSlots) if (s) n += ITEMS[s.type]?.tough ?? 0;
  return n;
}
/** 官方减伤比例（0–0.8）。纯函数，便于契约测试。 */
export function armorReduction(damage: number, points = armorPoints(), toughness = armorToughness()): number {
  if (points <= 0 || damage <= 0) return 0;
  const t = Math.min(toughness, 20);
  const reduced = Math.min(20, Math.max(points / 5, points - (4 * damage) / (t + 8)));
  return Math.max(0, Math.min(0.8, reduced / 25));
}
/** 护甲减免后的伤害（保留 0.1 精度；至少 0）。 */
export function damageAfterArmor(damage: number, points = armorPoints(), toughness = armorToughness()): number {
  if (damage <= 0) return 0;
  return Math.max(0, Math.round(damage * (1 - armorReduction(damage, points, toughness)) * 10) / 10);
}
/** 这些死因不被护甲减免（官方：护甲不阻挡溺水/饥饿/虚空）。 */
export function armorApplies(cause: string): boolean {
  return cause !== 'causeDrown' && cause !== 'causeStarve' && cause !== 'causeVoid' && cause !== 'causeMagma';
}
/** survival.damage 的 cause 字符串 → EPF 伤害类别。 */
export function causeDamageKind(cause: string): DamageKind {
  if (cause === 'causeFire' || cause === 'causeLava' || cause === 'causeMagma') return 'fire';
  if (cause === 'causeExplosion') return 'blast';
  if (cause === 'causeArrow') return 'projectile';
  if (cause === 'causeFall') return 'fall';
  return 'generic';
}
/** 保护系附魔的额外减伤倍率（官方 EPF：Σ因子×等级 上限 20，减伤 = EPF × 4%）。
 *  与护甲点数减伤**相乘**叠加（官方也是两套独立计算后再相乘）。 */
export function enchantProtectionMultiplier(cause = 'generic'): number {
  return 1 - epfFor(armorSlots.map(s => s?.ench), causeDamageKind(cause)) * 0.04;
}
/** 头盔上的水下呼吸等级（Respiration；0 = 无）。 */
export const respirationLevel = (): number => enchLevelOf(armorSlots[0], ENCH_RESPIRATION);
/** 头盔上的水下速掘等级（R79 Aqua Affinity；0 = 无）——>0 时水下挖掘不乘 ×5 惩罚（官方语义）。 */
export const aquaAffinityLevel = (): number => enchLevelOf(armorSlots[0], ENCH_AQUA_AFFINITY);
export const depthStriderLevel = (): number => enchLevelOf(armorSlots[3], ENCH_DEPTH_STRIDER); // R36 深海探索者（靴子 = armorSlots[3]）
// 第5波移动附魔访问器（官方 /w/Frost_Walker 靴子 II / /w/Soul_Speed 靴子 III / /w/Swift_Sneak 护腿 III）：
// 消费端在 player 移动链（灵魂沙移速替代减速 / 潜行移速 / 水面结冰），数值公式见 enchants 纯函数。
export const frostWalkerLevel = (): number => enchLevelOf(armorSlots[3], ENCH_FROST_WALKER);
export const soulSpeedLevel = (): number => enchLevelOf(armorSlots[3], ENCH_SOUL_SPEED);
export const swiftSneakLevel = (): number => enchLevelOf(armorSlots[2], ENCH_SWIFT_SNEAK); // 护腿 = armorSlots[2]
/**
 * 第5波灵魂疾行靴子磨损（官方 /w/Soul_Speed：每踩过一个灵魂沙格 4% 概率 -1 耐久，
 * unbreaking 按 1/(等级+1) 概率保护）。返回是否实际磨损（含磨毁——磨毁时该槽清空）。
 * 不做音效/UI —— 调用方（player.ts 移动链）负责 markSaveDirty。
 */
export function wearSoulSpeedBoots(random: () => number = Math.random): boolean {
  const s = armorSlots[3];
  if (!s || s.dur === undefined) return false;
  if (random() >= SOUL_SPEED_WEAR_CHANCE) return false;
  if (unbreakingSave(enchLevelOf(s, ENCH_UNBREAKING), random)) return false;
  s.dur -= 1;
  if (s.dur <= 0) armorSlots[3] = null;
  return true;
}
/** 每件护甲应扣的耐久（官方：每 4 点伤害 1 点，向下取整，最低 1）。 */
export function armorDurabilityCost(damage: number): number {
  return Math.max(1, Math.floor(damage / 4));
}
/**
 * 结算一次受伤的护甲耐久。返回损毁的槽位下标（护甲碎掉时该槽清空）。
 * 不在这里做音效/UI —— 调用方（survival.damage）负责。
 */
export function wearArmor(damage: number, random: () => number = Math.random): number[] {
  const broken: number[] = [];
  const cost = armorDurabilityCost(damage);
  for (let i = 0; i < armorSlots.length; i++) {
    const s = armorSlots[i];
    if (!s || s.dur === undefined) continue;
    // 耐久附魔：每件独立按 1/(等级+1) 概率免掉这次损耗（官方 Unbreaking）
    if (unbreakingSave(enchLevelOf(s, ENCH_UNBREAKING), random)) continue;
    s.dur -= cost;
    if (s.dur <= 0) { armorSlots[i] = null; broken.push(i); }
  }
  return broken;
}
/** 穿上护甲（同槽已有则替换，旧件通过返回值交回调用方）。 */
export function equipArmor(slot: number, stack: ItemStack): ItemStack | null {
  if (slot < 0 || slot >= ARMOR_SLOT_COUNT) return stack;
  const prev = armorSlots[slot];
  armorSlots[slot] = stack;
  return prev;
}
/** 脱下某槽护甲。 */
export function unequipArmor(slot: number): ItemStack | null {
  if (slot < 0 || slot >= ARMOR_SLOT_COUNT) return null;
  const s = armorSlots[slot];
  if (s && enchLevelOf(s, ENCH_BINDING) > 0) return null; // R12-E 官方 Curse of Binding：穿上后不可脱下（死亡才解除——死亡清装备走 setArmorSlots/直接置空）
  armorSlots[slot] = null;
  return s;
}
/** 存档恢复用：整体替换装备槽（长度不足按空补齐，多余的忽略）。 */
export function setArmorSlots(list: Array<ItemStack | null>): void {
  for (let i = 0; i < ARMOR_SLOT_COUNT; i++) armorSlots[i] = list[i] ?? null;
}
/** 测试钩子：当前装备摘要。 */
export function armorState() {
  return {
    slots: armorSlots.map(s => (s ? { type: s.type, dur: s.dur } : null)),
    points: armorPoints(),
    toughness: armorToughness(),
  };
}

/** 第9波：海龟壳是否戴在头盔槽（官方 Turtle Shell：入水获得 10s 水下呼吸）。 */
export const turtleShellEquipped = (): boolean => armorSlots[0]?.type === IT_TURTLE_SHELL;
