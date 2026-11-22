/* 契约测试：R7-B 药水扩展 II（D199–204）—— node 直跑：node test/contracts/batch7b.ts
 *
 * 覆盖（时长/腐化链 2026-11 wiki /w/Potion、/w/Brewing 对拍）：
 *   1. 修饰端点（官方 Modifiers）：缓降/隐身只可延长不可增强；跳跃 II 1:30；伤害 II 瞬时；
 *      缓慢 + 4:00 / IV 0:20（−60%）
 *   2. 官方腐化链（发酵蜘蛛眼）：夜视→隐身（特例）、治疗/剧毒→伤害、迅捷/跳跃→缓慢；
 *      「强效 + 腐化」不可（表只列基础）；喷溅不可修饰
 *   3. 效果规则：slownessFactor I −15% … IV −60% 下限 0.4；jumpBoostMultiplier I 1.21 / II 1.42
 *   4. 物品注册：24 件新药水（饮用 12 + 喷溅 12）的时长/等级逐条
 *   5. 酿造表总数 67 与 batch7a 口径一致
 *
 * 运行方式说明（自打包）：brew_rules/effect_rules 只依赖 blocks/config 链，BANNER 即可求值。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'batch7b_entry.ts');
writeFileSync(entryPath, `
import { brewResultOf, BREW_RECIPES, POTION_MODIFIERS } from '../../src/brew_rules';
import { slownessFactor, jumpBoostMultiplier } from '../../src/effect_rules';
import { ITEMS, IT_POTION_SLOW_FALLING, IT_POTION_SLOW_FALLING_EXT, IT_POTION_LEAPING, IT_POTION_LEAPING_EXT, IT_POTION_LEAPING_II,
  IT_POTION_INVIS, IT_POTION_INVIS_EXT, IT_POTION_HARMING, IT_POTION_HARMING_II,
  IT_POTION_SLOWNESS, IT_POTION_SLOWNESS_EXT, IT_POTION_SLOWNESS_IV,
  IT_SPLASH_SLOW_FALLING, IT_SPLASH_LEAPING_II, IT_SPLASH_HARMING, IT_SPLASH_HARMING_II, IT_SPLASH_SLOWNESS_IV,
  IT_POTION_HEAL, IT_POTION_POISON, IT_POTION_SPEED, IT_POTION_NIGHT_VISION,
  IT_FERMENTED_SPIDER_EYE, IT_REDSTONE, IT_GLOWSTONE_DUST, IT_GUNPOWDER } from '../../src/blocks';
export { brewResultOf, BREW_RECIPES, POTION_MODIFIERS, slownessFactor, jumpBoostMultiplier, ITEMS,
  IT_POTION_SLOW_FALLING, IT_POTION_SLOW_FALLING_EXT, IT_POTION_LEAPING, IT_POTION_LEAPING_EXT, IT_POTION_LEAPING_II,
  IT_POTION_INVIS, IT_POTION_INVIS_EXT, IT_POTION_HARMING, IT_POTION_HARMING_II,
  IT_POTION_SLOWNESS, IT_POTION_SLOWNESS_EXT, IT_POTION_SLOWNESS_IV,
  IT_SPLASH_SLOW_FALLING, IT_SPLASH_LEAPING_II, IT_SPLASH_HARMING, IT_SPLASH_HARMING_II, IT_SPLASH_SLOWNESS_IV,
  IT_POTION_HEAL, IT_POTION_POISON, IT_POTION_SPEED, IT_POTION_NIGHT_VISION,
  IT_FERMENTED_SPIDER_EYE, IT_REDSTONE, IT_GLOWSTONE_DUST, IT_GUNPOWDER };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { batch7b_contracts: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'batch7b_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as {
  brewResultOf: (from: number, ing: number) => number | null;
  BREW_RECIPES: ReadonlyArray<{ from: number; ing: number; to: number }>;
  POTION_MODIFIERS: ReadonlyArray<{ base: number; extended?: number; enhanced?: number }>;
  slownessFactor: (amp: number) => number;
  jumpBoostMultiplier: (amp: number) => number;
  ITEMS: Record<number, { effects?: Array<{ id: string; seconds: number; amp: number }> }>;
  IT_POTION_SLOW_FALLING: number; IT_POTION_SLOW_FALLING_EXT: number;
  IT_POTION_LEAPING: number; IT_POTION_LEAPING_EXT: number; IT_POTION_LEAPING_II: number;
  IT_POTION_INVIS: number; IT_POTION_INVIS_EXT: number;
  IT_POTION_HARMING: number; IT_POTION_HARMING_II: number;
  IT_POTION_SLOWNESS: number; IT_POTION_SLOWNESS_EXT: number; IT_POTION_SLOWNESS_IV: number;
  IT_SPLASH_SLOW_FALLING: number; IT_SPLASH_LEAPING_II: number; IT_SPLASH_HARMING: number; IT_SPLASH_HARMING_II: number; IT_SPLASH_SLOWNESS_IV: number;
  IT_POTION_HEAL: number; IT_POTION_POISON: number; IT_POTION_SPEED: number; IT_POTION_NIGHT_VISION: number;
  IT_FERMENTED_SPIDER_EYE: number; IT_REDSTONE: number; IT_GLOWSTONE_DUST: number; IT_GUNPOWDER: number;
};

let n = 0;
const ok = (cond: unknown, msg: string) => { n++; if (!cond) throw new Error('FAIL #' + n + ': ' + msg); };
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;
const eff = (id: number) => M.ITEMS[id].effects?.[0];

/* 1. 修饰端点（官方） */
ok(M.brewResultOf(M.IT_POTION_SLOW_FALLING, M.IT_REDSTONE) === M.IT_POTION_SLOW_FALLING_EXT, '缓降 + 红石 → 长效（官方 + 4:00）');
ok(M.brewResultOf(M.IT_POTION_SLOW_FALLING, M.IT_GLOWSTONE_DUST) === null, '缓降 + 荧石 → null（官方不可增强）');
ok(M.brewResultOf(M.IT_POTION_INVIS, M.IT_REDSTONE) === M.IT_POTION_INVIS_EXT, '隐身 + 红石 → 长效（官方 + 8:00）');
ok(M.brewResultOf(M.IT_POTION_INVIS, M.IT_GLOWSTONE_DUST) === null, '隐身 + 荧石 → null（官方不可增强）');
ok(M.brewResultOf(M.IT_POTION_LEAPING, M.IT_GLOWSTONE_DUST) === M.IT_POTION_LEAPING_II, '跳跃 + 荧石 → II（官方 1:30）');
ok(M.brewResultOf(M.IT_POTION_SLOWNESS, M.IT_REDSTONE) === M.IT_POTION_SLOWNESS_EXT, '缓慢 + 红石 → 长效（官方 + 4:00）');
ok(M.brewResultOf(M.IT_POTION_SLOWNESS, M.IT_GLOWSTONE_DUST) === M.IT_POTION_SLOWNESS_IV, '缓慢 + 荧石 → IV（官方 0:20）');
ok(M.brewResultOf(M.IT_POTION_HARMING, M.IT_GLOWSTONE_DUST) === M.IT_POTION_HARMING_II, '伤害 + 荧石 → II');
ok(M.brewResultOf(M.IT_POTION_HARMING, M.IT_REDSTONE) === null, '伤害 + 红石 → null（官方瞬时不可延长）');

/* 2. 官方腐化链（发酵蜘蛛眼） */
ok(M.brewResultOf(M.IT_POTION_NIGHT_VISION, M.IT_FERMENTED_SPIDER_EYE) !== null
  && M.brewResultOf(M.IT_POTION_NIGHT_VISION, M.IT_FERMENTED_SPIDER_EYE) === M.IT_POTION_INVIS, '夜视 + 发酵蛛眼 → 隐身（官方特例）');
ok(M.brewResultOf(M.IT_POTION_HEAL, M.IT_FERMENTED_SPIDER_EYE) === M.IT_POTION_HARMING, '治疗 + 发酵蛛眼 → 伤害（官方腐化）');
ok(M.brewResultOf(M.IT_POTION_POISON, M.IT_FERMENTED_SPIDER_EYE) === M.IT_POTION_HARMING, '剧毒 + 发酵蛛眼 → 伤害（官方腐化）');
ok(M.brewResultOf(M.IT_POTION_SPEED, M.IT_FERMENTED_SPIDER_EYE) === M.IT_POTION_SLOWNESS, '迅捷 + 发酵蛛眼 → 缓慢（官方腐化）');
ok(M.brewResultOf(M.IT_SPLASH_HARMING, M.IT_REDSTONE) === null, '喷溅 + 修饰 → null（官方修饰只在饮用型）');

/* 3. 效果规则 */
ok(near(M.slownessFactor(0), 0.85), '缓慢 I → ×0.85（−15%）');
ok(near(M.slownessFactor(3), 0.4), '缓慢 IV → ×0.4（−60%）');
ok(near(M.jumpBoostMultiplier(0), 1.21), '跳跃 I → ×1.21（官方 1.83 块）');
ok(near(M.jumpBoostMultiplier(1), 1.42), '跳跃 II → ×1.42（官方 2.51 块）');

/* 4. 物品时长/等级逐条（官方 Potion 表） */
ok(eff(M.IT_POTION_SLOW_FALLING)?.seconds === 90 && eff(M.IT_POTION_SLOW_FALLING_EXT)?.seconds === 240, '缓降 1:30 / + 4:00');
ok(eff(M.IT_POTION_LEAPING)?.seconds === 180 && eff(M.IT_POTION_LEAPING_EXT)?.seconds === 480
  && eff(M.IT_POTION_LEAPING_II)?.seconds === 90 && eff(M.IT_POTION_LEAPING_II)?.amp === 1, '跳跃 3:00 / + 8:00 / II 1:30');
ok(eff(M.IT_POTION_INVIS)?.seconds === 180 && eff(M.IT_POTION_INVIS_EXT)?.seconds === 480, '隐身 3:00 / + 8:00');
ok(eff(M.IT_POTION_HARMING)?.id === 'instantDamage' && eff(M.IT_POTION_HARMING)?.amp === 0
  && eff(M.IT_POTION_HARMING_II)?.amp === 1, '伤害瞬时 I/II');
ok(eff(M.IT_POTION_SLOWNESS)?.seconds === 90 && eff(M.IT_POTION_SLOWNESS_EXT)?.seconds === 240
  && eff(M.IT_POTION_SLOWNESS_IV)?.seconds === 20 && eff(M.IT_POTION_SLOWNESS_IV)?.amp === 3, '缓慢 1:30 / + 4:00 / IV 0:20');
ok(eff(M.IT_SPLASH_SLOW_FALLING)?.seconds === 90 && eff(M.IT_SPLASH_LEAPING_II)?.seconds === 90, '喷溅时长与饮用一致');
ok(eff(M.IT_SPLASH_HARMING)?.amp === 0 && eff(M.IT_SPLASH_HARMING_II)?.amp === 1
  && eff(M.IT_SPLASH_SLOWNESS_IV)?.amp === 3, '喷溅等级与饮用一致');

/* 5. 酿造表总数（与 batch7a 口径一致） */
ok(M.BREW_RECIPES.length === 141, `酿造 141 条（第6波 132 + 第9波神龟药水 9）（got ${M.BREW_RECIPES.length}）`);
ok(M.POTION_MODIFIERS.length === 15, `修饰表 15 项（第6波抗火延长 + 第9波神龟药水；got ${M.POTION_MODIFIERS.length}）`);

console.log('batch7b PASS ' + n + ' items');
