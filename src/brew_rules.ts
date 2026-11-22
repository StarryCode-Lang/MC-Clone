/* 我的世界 — 网页版
 * 酿造规则（D62，纯函数；无 DOM / 无运行时依赖，node 契约测试可直接 import）。
 *
 * 官方依据（minecraft.wiki，D62 抓取）：
 *   /w/Brewing —— 水瓶 + 下界疣 = 粗制的药水；粗制 + 材料 = 效果药水；
 *     任意药水 + 火药 = 对应喷溅药水；单次酿造 20 秒（400 tick）。
 *   /w/Brewing_Stand —— 燃料烈焰粉，1 份 = 20 次酿造。
 *
 * 材料替代（本项目无下界维度，边界见 docs/minecraft-alignment.md）：
 *   闪烁的西瓜片 → 西瓜片；恶魂之泪 → 金胡萝卜。D74 起蜘蛛/女巫上线，剧毒材料改回官方蜘蛛眼。
 *
 * D89 药水修饰（官方 Potion「Modifiers」段，2026-11 抓取）：
 *   「Adding glowstone dust into certain potions enhances their level of effect.」
 *   「Adding redstone extends the duration of the effect.」
 *   「The modifications of enhancement and extension are mutually exclusive.」
 *   「Extending a potion generally makes it last 8⁄3 times as long as its base potion.」
 *   官方边界：虚弱可延长不可增强；治疗是瞬间药水不可延长。
 *
 * D103 喷溅链路修正（官方 Splash Potion 页，2026-11-05 实抓）：
 *   「Splash and drinkable forms have the same duration.」
 *   喷溅型由「任意药水 + 火药」得到，修饰（红石/荧石）只作用于饮用型阶段；
 *   旧实现把「喷溅 + 红石/荧石」当修饰入口，属非官方路径，本批移除。
 */
import {
  IT_BLAZE_POWDER, IT_FERMENTED_SPIDER_EYE, IT_GOLDEN_CARROT, IT_GLOWSTONE_DUST, IT_GUNPOWDER, IT_MELON_SLICE, IT_GLISTERING_MELON,
  IT_NETHER_WART, IT_POTION_AWKWARD, IT_POTION_HEAL, IT_POTION_HEAL_II, IT_POTION_POISON, IT_POTION_POISON_EXT,
  IT_POTION_POISON_II, IT_POTION_REGEN, IT_POTION_REGEN_EXT, IT_POTION_REGEN_II, IT_POTION_SPEED,
  IT_POTION_SPEED_EXT, IT_POTION_SPEED_II, IT_POTION_STRENGTH, IT_POTION_STRENGTH_EXT, IT_POTION_STRENGTH_II,
  IT_POTION_WEAKNESS, IT_POTION_WEAKNESS_EXT, IT_REDSTONE,
  IT_SPLASH_HEAL, IT_SPLASH_HEAL_II, IT_SPLASH_POISON, IT_SPLASH_POISON_EXT, IT_SPLASH_POISON_II, IT_SPLASH_REGEN,
  IT_SPLASH_REGEN_EXT, IT_SPLASH_REGEN_II, IT_SPLASH_SPEED, IT_SPLASH_SPEED_EXT, IT_SPLASH_SPEED_II,
  IT_SPLASH_STRENGTH, IT_SPLASH_STRENGTH_EXT, IT_SPLASH_STRENGTH_II, IT_SPLASH_WEAKNESS, IT_SPLASH_WEAKNESS_EXT,
  IT_SPIDER_EYE, IT_SUGAR, IT_WATER_BOTTLE,
  IT_POTION_WATER_BREATHING, IT_POTION_WATER_BREATHING_EXT, IT_POTION_NIGHT_VISION, IT_POTION_NIGHT_VISION_EXT,
  IT_SPLASH_WATER_BREATHING, IT_SPLASH_WATER_BREATHING_EXT, IT_SPLASH_NIGHT_VISION, IT_SPLASH_NIGHT_VISION_EXT,
  IT_PUFFERFISH,
  IT_POTION_SLOW_FALLING, IT_POTION_SLOW_FALLING_EXT, IT_POTION_LEAPING, IT_POTION_LEAPING_EXT, IT_POTION_LEAPING_II,
  IT_POTION_INVIS, IT_POTION_INVIS_EXT, IT_POTION_HARMING, IT_POTION_HARMING_II,
  IT_POTION_SLOWNESS, IT_POTION_SLOWNESS_EXT, IT_POTION_SLOWNESS_IV,
  IT_SPLASH_SLOW_FALLING, IT_SPLASH_SLOW_FALLING_EXT, IT_SPLASH_LEAPING, IT_SPLASH_LEAPING_EXT, IT_SPLASH_LEAPING_II,
  IT_SPLASH_INVIS, IT_SPLASH_INVIS_EXT, IT_SPLASH_HARMING, IT_SPLASH_HARMING_II,
  IT_SPLASH_SLOWNESS, IT_SPLASH_SLOWNESS_EXT, IT_SPLASH_SLOWNESS_IV,
  IT_PHANTOM_MEMBRANE, IT_RABBIT_FOOT,
  // —— 第6波（2026-11-21）：抗火 / 平凡·浓稠 / 幸运 / 1.21 四药 / 龙息滞留 ——
  IT_MAGMA_CREAM, IT_DRAGON_BREATH, LINGER_OF_SPLASH,
  IT_POTION_FIRE_RES, IT_POTION_FIRE_RES_EXT, IT_SPLASH_FIRE_RES, IT_SPLASH_FIRE_RES_EXT,
  IT_POTION_MUNDANE, IT_POTION_THICK, IT_POTION_LUCK, IT_SPLASH_LUCK, IT_BREEZE_ROD,
  IT_POTION_WIND_CHARGED, IT_POTION_WEAVING, IT_POTION_OOZING, IT_POTION_INFESTATION,
  IT_SPLASH_WIND_CHARGED, IT_SPLASH_WEAVING, IT_SPLASH_OOZING, IT_SPLASH_INFESTATION,
  // 第9波：神龟药水（海龟壳 + 粗制 → 缓慢 IV + 抗性提升 III；红石 0:40 / 荧石 II）
  IT_TURTLE_SHELL, IT_POTION_TURTLE_MASTER, IT_POTION_TURTLE_MASTER_EXT, IT_POTION_TURTLE_MASTER_II,
  IT_SPLASH_TURTLE_MASTER, IT_SPLASH_TURTLE_MASTER_EXT, IT_SPLASH_TURTLE_MASTER_II,
  COBWEB, SLIME_BLOCK, STONE,
} from './blocks';

/** 单次酿造时长（秒）：官方 400 tick = 20 秒。 */
export const BREW_SECONDS = 20;
/** 1 份烈焰粉可支持的酿造次数（官方 20）。 */
export const BREW_FUEL_USES = 20;

/** 可放入瓶位的物品（水瓶与各类药水，含喷溅型 —— 官方喷溅也可作修饰底液）。 */
export const BOTTLE_ITEMS: ReadonlySet<number> = new Set([
  IT_WATER_BOTTLE, IT_POTION_AWKWARD, IT_POTION_HEAL, IT_POTION_REGEN,
  IT_POTION_SPEED, IT_POTION_STRENGTH, IT_POTION_POISON, IT_SPLASH_POISON, IT_POTION_WEAKNESS,
  // D89 药水修饰产物（长效 / 强效）同样可入瓶继续修饰
  IT_POTION_SPEED_EXT, IT_POTION_STRENGTH_EXT, IT_POTION_REGEN_EXT, IT_POTION_POISON_EXT, IT_POTION_WEAKNESS_EXT,
  IT_POTION_HEAL_II, IT_POTION_SPEED_II, IT_POTION_STRENGTH_II, IT_POTION_REGEN_II, IT_POTION_POISON_II,
  // D93 喷溅全链（官方 Splash Potion：任意药水 + 火药；喷溅可继续修饰）
  IT_SPLASH_SPEED, IT_SPLASH_HEAL, IT_SPLASH_REGEN, IT_SPLASH_STRENGTH, IT_SPLASH_WEAKNESS,
  // R7-A 水肺/夜视（含长效与喷溅）
  IT_POTION_WATER_BREATHING, IT_POTION_WATER_BREATHING_EXT, IT_POTION_NIGHT_VISION, IT_POTION_NIGHT_VISION_EXT,
  IT_SPLASH_WATER_BREATHING, IT_SPLASH_WATER_BREATHING_EXT, IT_SPLASH_NIGHT_VISION, IT_SPLASH_NIGHT_VISION_EXT,
  IT_SPLASH_POISON_EXT, IT_SPLASH_POISON_II, IT_SPLASH_WEAKNESS_EXT,
  // D103 补齐的喷溅变体（由对应的修饰型饮用药水 + 火药得到）
  IT_SPLASH_SPEED_EXT, IT_SPLASH_STRENGTH_EXT, IT_SPLASH_REGEN_EXT, IT_SPLASH_HEAL_II,
  IT_SPLASH_SPEED_II, IT_SPLASH_STRENGTH_II, IT_SPLASH_REGEN_II,
  // R7-B 缓降/跳跃/隐身/伤害/缓慢（含长效/强效与喷溅）
  IT_POTION_SLOW_FALLING, IT_POTION_SLOW_FALLING_EXT, IT_POTION_LEAPING, IT_POTION_LEAPING_EXT, IT_POTION_LEAPING_II,
  IT_POTION_INVIS, IT_POTION_INVIS_EXT, IT_POTION_HARMING, IT_POTION_HARMING_II,
  IT_POTION_SLOWNESS, IT_POTION_SLOWNESS_EXT, IT_POTION_SLOWNESS_IV,
  IT_SPLASH_SLOW_FALLING, IT_SPLASH_SLOW_FALLING_EXT, IT_SPLASH_LEAPING, IT_SPLASH_LEAPING_EXT, IT_SPLASH_LEAPING_II,
  IT_SPLASH_INVIS, IT_SPLASH_INVIS_EXT, IT_SPLASH_HARMING, IT_SPLASH_HARMING_II,
  IT_SPLASH_SLOWNESS, IT_SPLASH_SLOWNESS_EXT, IT_SPLASH_SLOWNESS_IV,
  // 第6波：抗火 / 平凡·浓稠 / 幸运 / 1.21 四药 + 全量滞留（LINGER_OF_SPLASH 表驱动）
  IT_POTION_FIRE_RES, IT_POTION_FIRE_RES_EXT, IT_SPLASH_FIRE_RES, IT_SPLASH_FIRE_RES_EXT,
  IT_POTION_MUNDANE, IT_POTION_THICK, IT_POTION_LUCK, IT_SPLASH_LUCK,
  IT_POTION_WIND_CHARGED, IT_POTION_WEAVING, IT_POTION_OOZING, IT_POTION_INFESTATION,
  IT_SPLASH_WIND_CHARGED, IT_SPLASH_WEAVING, IT_SPLASH_OOZING, IT_SPLASH_INFESTATION,
  // 第9波：神龟药水三档饮用/喷溅 + 滞留（LINGER_OF_SPLASH 表驱动已含）
  IT_POTION_TURTLE_MASTER, IT_POTION_TURTLE_MASTER_EXT, IT_POTION_TURTLE_MASTER_II,
  IT_SPLASH_TURTLE_MASTER, IT_SPLASH_TURTLE_MASTER_EXT, IT_SPLASH_TURTLE_MASTER_II,
  ...LINGER_OF_SPLASH.map(x => x[1]),
]);

export interface BrewRecipe { from: number; ing: number; to: number }

/* R63 复核（抗火 Fire Resistance）：效果 id 'fireres' 已存在——survival 伤害链岩浆免疫
 * （D107 附魔金苹果 /w/Golden_Apple「抗火 5:00」经 rollFoodEffects 授予 + 不死图腾 40s）。
 * 官方另有抗火酿造药水（粗制 + 烈焰粉），但物品注册（ID/ITEMS 表/饮用效果映射）在 blocks.ts、
 * 伤害消费在 survival.ts——本批白名单外，保持边界：抗火由附魔金苹果/图腾承载，酿造树不新增物品。 */
/** 基础效果药水 → 可用的修饰产物（官方 Potion「Modifiers」）。
 *  D89 药水源码：红石粉 = 延长时长（×8⁄3）、荧石粉 = 增强等级（+1 且时长减半），两者**互斥**
 *  （官方原文：The modifications of enhancement and extension are mutually exclusive）。
 *  官方边界：虚弱（Weakness）可延长但**不可增强**；治疗（Healing）是瞬间药水，**不可延长**。 */
export const POTION_MODIFIERS: ReadonlyArray<{ base: number; extended?: number; enhanced?: number }> = [
  { base: IT_POTION_SPEED, extended: IT_POTION_SPEED_EXT, enhanced: IT_POTION_SPEED_II },
  { base: IT_POTION_STRENGTH, extended: IT_POTION_STRENGTH_EXT, enhanced: IT_POTION_STRENGTH_II },
  { base: IT_POTION_REGEN, extended: IT_POTION_REGEN_EXT, enhanced: IT_POTION_REGEN_II },
  { base: IT_POTION_POISON, extended: IT_POTION_POISON_EXT, enhanced: IT_POTION_POISON_II },
  { base: IT_POTION_WEAKNESS, extended: IT_POTION_WEAKNESS_EXT },
  { base: IT_POTION_HEAL, enhanced: IT_POTION_HEAL_II },
  // R7-A（D197/198 官方：水肺/夜视可延长、不可增强）
  { base: IT_POTION_WATER_BREATHING, extended: IT_POTION_WATER_BREATHING_EXT },
  { base: IT_POTION_NIGHT_VISION, extended: IT_POTION_NIGHT_VISION_EXT },
  // R7-B（D199–203 官方修饰：缓降/隐身只可延长；跳跃/伤害/缓慢可延长或增强）
  { base: IT_POTION_SLOW_FALLING, extended: IT_POTION_SLOW_FALLING_EXT },
  { base: IT_POTION_LEAPING, extended: IT_POTION_LEAPING_EXT, enhanced: IT_POTION_LEAPING_II },
  { base: IT_POTION_INVIS, extended: IT_POTION_INVIS_EXT },
  { base: IT_POTION_HARMING, enhanced: IT_POTION_HARMING_II },
  { base: IT_POTION_SLOWNESS, extended: IT_POTION_SLOWNESS_EXT, enhanced: IT_POTION_SLOWNESS_IV },
  // 第6波官方 /w/Brewing：抗火可延长（3:00 → 8:00）不可增强；幸运与 1.21 四药无修饰版。
  { base: IT_POTION_FIRE_RES, extended: IT_POTION_FIRE_RES_EXT },
  // 第9波官方 /w/Potion_of_the_Turtle_Master：红石 → 0:40；荧石 → 强效（缓慢 VI + 抗性提升 IV）。
  { base: IT_POTION_TURTLE_MASTER, extended: IT_POTION_TURTLE_MASTER_EXT, enhanced: IT_POTION_TURTLE_MASTER_II },
];

/** 修饰产物 → 修饰种类（'extended' 长效 / 'enhanced' 强效）。 */
export const POTION_MODIFIER_KIND: ReadonlyMap<number, 'extended' | 'enhanced'> = new Map(
  POTION_MODIFIERS.flatMap(m => [
    ...(m.extended !== undefined ? [[m.extended, 'extended'] as const] : []),
    ...(m.enhanced !== undefined ? [[m.enhanced, 'enhanced'] as const] : []),
  ]),
);

/** 该物品是长效（extended）还是强效（enhanced）药水；非修饰产物返回 null。 */
export function potionModifierOf(type: number): 'extended' | 'enhanced' | null {
  return POTION_MODIFIER_KIND.get(type) ?? null;
}

/** 饮用型药水 → 喷溅型（官方 Splash Potion：**任意**药水 + 火药；修饰在饮用型阶段完成）。
 *  D103 修正：旧实现只映射 5 种基础药水，且把「喷溅 + 红石/荧石」当成修饰入口 ——
 *  官方修饰只作用于饮用型（喷溅型由修饰后的饮用型 + 火药得到），故此处覆盖全部 16 种。 */
export const SPLASH_OF: ReadonlyMap<number, number> = new Map([
  // 基础（6）
  [IT_POTION_SPEED, IT_SPLASH_SPEED],
  [IT_POTION_HEAL, IT_SPLASH_HEAL],
  [IT_POTION_REGEN, IT_SPLASH_REGEN],
  [IT_POTION_STRENGTH, IT_SPLASH_STRENGTH],
  [IT_POTION_WEAKNESS, IT_SPLASH_WEAKNESS],
  [IT_POTION_POISON, IT_SPLASH_POISON],
  // 长效（5；治疗是瞬间药水，官方无延长版）
  [IT_POTION_SPEED_EXT, IT_SPLASH_SPEED_EXT],
  [IT_POTION_STRENGTH_EXT, IT_SPLASH_STRENGTH_EXT],
  [IT_POTION_REGEN_EXT, IT_SPLASH_REGEN_EXT],
  [IT_POTION_POISON_EXT, IT_SPLASH_POISON_EXT],
  [IT_POTION_WEAKNESS_EXT, IT_SPLASH_WEAKNESS_EXT],
  // 强效（5；虚弱官方无增强版）
  [IT_POTION_HEAL_II, IT_SPLASH_HEAL_II],
  [IT_POTION_SPEED_II, IT_SPLASH_SPEED_II],
  [IT_POTION_STRENGTH_II, IT_SPLASH_STRENGTH_II],
  [IT_POTION_REGEN_II, IT_SPLASH_REGEN_II],
  [IT_POTION_POISON_II, IT_SPLASH_POISON_II],
  // R7-A 水肺/夜视（饮用 ↔ 喷溅一一对应，含长效）
  [IT_POTION_WATER_BREATHING, IT_SPLASH_WATER_BREATHING],
  [IT_POTION_WATER_BREATHING_EXT, IT_SPLASH_WATER_BREATHING_EXT],
  [IT_POTION_NIGHT_VISION, IT_SPLASH_NIGHT_VISION],
  [IT_POTION_NIGHT_VISION_EXT, IT_SPLASH_NIGHT_VISION_EXT],
  // R7-B 缓降/跳跃/隐身/伤害/缓慢（饮用 ↔ 喷溅一一对应，含修饰版）
  [IT_POTION_SLOW_FALLING, IT_SPLASH_SLOW_FALLING],
  [IT_POTION_SLOW_FALLING_EXT, IT_SPLASH_SLOW_FALLING_EXT],
  [IT_POTION_LEAPING, IT_SPLASH_LEAPING],
  [IT_POTION_LEAPING_EXT, IT_SPLASH_LEAPING_EXT],
  [IT_POTION_LEAPING_II, IT_SPLASH_LEAPING_II],
  [IT_POTION_INVIS, IT_SPLASH_INVIS],
  [IT_POTION_INVIS_EXT, IT_SPLASH_INVIS_EXT],
  [IT_POTION_HARMING, IT_SPLASH_HARMING],
  [IT_POTION_HARMING_II, IT_SPLASH_HARMING_II],
  [IT_POTION_SLOWNESS, IT_SPLASH_SLOWNESS],
  [IT_POTION_SLOWNESS_EXT, IT_SPLASH_SLOWNESS_EXT],
  [IT_POTION_SLOWNESS_IV, IT_SPLASH_SLOWNESS_IV],
  // 第6波（官方「任意药水 + 火药 = 喷溅」）：抗火（含长效）/ 幸运 / 1.21 四药
  [IT_POTION_FIRE_RES, IT_SPLASH_FIRE_RES],
  [IT_POTION_FIRE_RES_EXT, IT_SPLASH_FIRE_RES_EXT],
  [IT_POTION_LUCK, IT_SPLASH_LUCK],
  [IT_POTION_WIND_CHARGED, IT_SPLASH_WIND_CHARGED],
  [IT_POTION_WEAVING, IT_SPLASH_WEAVING],
  [IT_POTION_OOZING, IT_SPLASH_OOZING],
  [IT_POTION_INFESTATION, IT_SPLASH_INFESTATION],
  // 第9波：神龟药水三档
  [IT_POTION_TURTLE_MASTER, IT_SPLASH_TURTLE_MASTER],
  [IT_POTION_TURTLE_MASTER_EXT, IT_SPLASH_TURTLE_MASTER_EXT],
  [IT_POTION_TURTLE_MASTER_II, IT_SPLASH_TURTLE_MASTER_II],
]);

/** 纯函数：饮用型药水 + 修饰材料 → 修饰后药水（无对应修饰 → null，材料不消耗）。
 *  表里只列**基础**药水，所以「长效 + 荧石」「强效 + 红石」自动返回 null —— 即官方互斥语义。
 *  喷溅型不在此表：官方修饰只在饮用型阶段进行（D103 修正）。 */
export function brewModifierResult(from: number, ing: number): number | null {
  if (ing !== IT_REDSTONE && ing !== IT_GLOWSTONE_DUST) return null;
  const m = POTION_MODIFIERS.find(x => x.base === from);
  if (!m) return null;
  return ing === IT_REDSTONE ? (m.extended ?? null) : (m.enhanced ?? null);
}

/** 官方 /w/Brewing 基础药水（第6波实抓，2026-11-21）：
 *  - Mundane（平凡）：水瓶 + 红石粉/糖/兔子脚/闪烁西瓜片/蜘蛛眼/岩浆膏/烈焰粉/旋风棒/石头/蛛网/粘液块
 *    （官方表另有恶魂之泪——项目无该物品，边界记录）。
 *  - Thick（浓稠）：水瓶 + 荧石粉。
 *  - Weakness：水瓶 + 发酵蜘蛛眼（官方唯一不经粗制的效果药水）。
 *  三者在 Java 均无进一步用途，但保留为完整酿造树身份（可入瓶位、可继续观察）。 */
export const MUNDANE_MATERIALS: readonly number[] = [
  IT_REDSTONE, IT_SUGAR, IT_RABBIT_FOOT, IT_GLISTERING_MELON, IT_SPIDER_EYE,
  IT_MAGMA_CREAM, IT_BLAZE_POWDER, IT_BREEZE_ROD, STONE, COBWEB, SLIME_BLOCK,
];

/** 酿造配方表（官方酿造树；替代材料见文件头）。
 *  D74 酿造 II：剧毒材料改回官方蜘蛛眼（D62 因缺蜘蛛以腐肉替代）；新增官方 Awkward + 发酵蜘蛛眼 → 虚弱。 */
export const BREW_RECIPES: readonly BrewRecipe[] = [
  { from: IT_WATER_BOTTLE, ing: IT_NETHER_WART, to: IT_POTION_AWKWARD },
  // —— 第6波基础药水：平凡 / 浓稠 / 水瓶直接虚弱 ——
  ...MUNDANE_MATERIALS.map(ing => ({ from: IT_WATER_BOTTLE, ing, to: IT_POTION_MUNDANE }) as BrewRecipe),
  { from: IT_WATER_BOTTLE, ing: IT_GLOWSTONE_DUST, to: IT_POTION_THICK },
  { from: IT_WATER_BOTTLE, ing: IT_FERMENTED_SPIDER_EYE, to: IT_POTION_WEAKNESS },
  { from: IT_POTION_AWKWARD, ing: IT_SUGAR, to: IT_POTION_SPEED },
  { from: IT_POTION_AWKWARD, ing: IT_GLISTERING_MELON, to: IT_POTION_HEAL },
  { from: IT_POTION_AWKWARD, ing: IT_GOLDEN_CARROT, to: IT_POTION_REGEN },
  { from: IT_POTION_AWKWARD, ing: IT_BLAZE_POWDER, to: IT_POTION_STRENGTH },
  { from: IT_POTION_AWKWARD, ing: IT_SPIDER_EYE, to: IT_POTION_POISON },
  { from: IT_POTION_AWKWARD, ing: IT_FERMENTED_SPIDER_EYE, to: IT_POTION_WEAKNESS },
  // —— R7-A（D197/198 官方酿造材料：河豚 → 水肺、金胡萝卜 → 夜视）——
  { from: IT_POTION_AWKWARD, ing: IT_PUFFERFISH, to: IT_POTION_WATER_BREATHING },
  { from: IT_POTION_AWKWARD, ing: IT_GOLDEN_CARROT, to: IT_POTION_NIGHT_VISION },
  // —— R7-B（D199/200 基础材料：幻翼膜 → 缓降、兔子脚 → 跳跃）——
  { from: IT_POTION_AWKWARD, ing: IT_PHANTOM_MEMBRANE, to: IT_POTION_SLOW_FALLING },
  { from: IT_POTION_AWKWARD, ing: IT_RABBIT_FOOT, to: IT_POTION_LEAPING },
  // —— 第6波：抗火（岩浆膏）与 1.21 四药（旋风棒/蛛网/粘液块/石头）——
  { from: IT_POTION_AWKWARD, ing: IT_MAGMA_CREAM, to: IT_POTION_FIRE_RES },
  // 第9波：官方 粗制 + 海龟壳 → 神龟药水（/w/Potion_of_the_Turtle_Master）
  { from: IT_POTION_AWKWARD, ing: IT_TURTLE_SHELL, to: IT_POTION_TURTLE_MASTER },
  { from: IT_POTION_AWKWARD, ing: IT_BREEZE_ROD, to: IT_POTION_WIND_CHARGED },
  { from: IT_POTION_AWKWARD, ing: COBWEB, to: IT_POTION_WEAVING },
  { from: IT_POTION_AWKWARD, ing: SLIME_BLOCK, to: IT_POTION_OOZING },
  { from: IT_POTION_AWKWARD, ing: STONE, to: IT_POTION_INFESTATION },
  // —— R7-B（D201-203 官方腐化链：发酵蜘蛛眼反转；夜视特例 → 隐身）——
  { from: IT_POTION_NIGHT_VISION, ing: IT_FERMENTED_SPIDER_EYE, to: IT_POTION_INVIS },
  { from: IT_POTION_HEAL, ing: IT_FERMENTED_SPIDER_EYE, to: IT_POTION_HARMING },
  { from: IT_POTION_POISON, ing: IT_FERMENTED_SPIDER_EYE, to: IT_POTION_HARMING },
  { from: IT_POTION_SPEED, ing: IT_FERMENTED_SPIDER_EYE, to: IT_POTION_SLOWNESS },
  { from: IT_POTION_LEAPING, ing: IT_FERMENTED_SPIDER_EYE, to: IT_POTION_SLOWNESS },
  // —— D93/D103 喷溅全链：官方「任意药水 + 火药 = 对应喷溅型」（含修饰后的长效/强效版）——
  ...[...SPLASH_OF.entries()].map(([base, splash]) => ({ from: base, ing: IT_GUNPOWDER, to: splash }) as BrewRecipe),
  // —— D89 药水修饰：红石粉延长 / 荧石粉增强（展开自 POTION_MODIFIERS，保证表与规则一致）——
  ...POTION_MODIFIERS.flatMap(m => [
    ...(m.extended !== undefined ? [{ from: m.base, ing: IT_REDSTONE, to: m.extended } as BrewRecipe] : []),
    ...(m.enhanced !== undefined ? [{ from: m.base, ing: IT_GLOWSTONE_DUST, to: m.enhanced } as BrewRecipe] : []),
  ]),
  // —— 第6波：官方「任意喷溅药水 + 龙息 = 对应滞留药水」全链（39 条，LINGER_OF_SPLASH 表展开）——
  ...LINGER_OF_SPLASH.map(([splash, linger]) => ({ from: splash, ing: IT_DRAGON_BREATH, to: linger }) as BrewRecipe),
];

/** 纯函数：给定瓶内物品与材料，返回产物（无配方 → null）。 */
export function brewResultOf(from: number, ing: number): number | null {
  for (const r of BREW_RECIPES) if (r.from === from && r.ing === ing) return r.to;
  return null;
}
/** 该物品能否作为酿造材料（配方表里出现过）。 */
export function isBrewIngredient(type: number): boolean {
  return BREW_RECIPES.some(r => r.ing === type);
}
/** 该材料能作用于哪些瓶位（无效配方不消耗材料）。 */
export function brewActiveSlots(bottles: ReadonlyArray<{ type: number } | null>, ing: number | null): number[] {
  if (ing === null) return [];
  const out: number[] = [];
  for (let k = 0; k < bottles.length; k++) {
    const s = bottles[k];
    if (s && brewResultOf(s.type, ing) !== null) out.push(k);
  }
  return out;
}
