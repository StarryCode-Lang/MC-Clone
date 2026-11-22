/* 契约测试：R7-A 钓鱼四鱼 + 水肺/夜视药水 + 反胃（D193–198）
 * —— node 直跑：node test/contracts/batch7a.ts
 *
 * 覆盖（时长/分布 2026-11 wiki /w/Potion、/w/Fishing 对拍）：
 *   1. 鱼档内部分布 FISH_WEIGHTS：鳕鱼 60 / 鲑鱼 25 / 河豚 13 / 热带鱼 2；fishingItem 注入探针端点
 *   2. 食物数值（官方 Food table）：鲑鱼 2/0.4、熟鲑鱼 6/9.6、河豚 1/0.2、热带鱼 1/0.2
 *   3. 河豚食用效果：中毒 II 60s + 反胃 I 15s + 饥饿 III 15s（amp 1/0/2）
 *   4. 药水时长（官方）：水肺 3:00 / + 8:00；夜视 3:00 / + 8:00；喷溅与饮用一致
 *   5. 酿造表：基础 9 + 喷溅 20 + 修饰 12 = 41 条；材料端点（河豚→水肺、金胡萝卜→夜视、
 *      水肺+红石→长效、水肺+荧石→null 不可增强、水肺+火药→喷溅、喷溅+修饰→null）
 *   6. SPLASH_OF 覆盖 20 种饮用型（16 既有 + 4 新）
 *
 * 运行方式说明（自打包）：fishing/brew_rules 只依赖 blocks；blocks 全量加载需 BANNER shim。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'batch7a_entry.ts');
writeFileSync(entryPath, `
import { fishingItem, fishingTier, FISH_WEIGHTS } from '../../src/fishing';
import { BREW_RECIPES, SPLASH_OF, brewResultOf, BOTTLE_ITEMS } from '../../src/brew_rules';
import { ITEMS, IT_COD, IT_SALMON, IT_SALMON_COOKED, IT_PUFFERFISH, IT_TROPICAL_FISH,
  IT_POTION_WATER_BREATHING, IT_POTION_WATER_BREATHING_EXT, IT_POTION_NIGHT_VISION, IT_POTION_NIGHT_VISION_EXT,
  IT_SPLASH_WATER_BREATHING, IT_SPLASH_WATER_BREATHING_EXT, IT_SPLASH_NIGHT_VISION, IT_SPLASH_NIGHT_VISION_EXT,
  IT_POTION_AWKWARD, IT_REDSTONE, IT_GLOWSTONE_DUST, IT_GUNPOWDER, IT_POTION_SPEED } from '../../src/blocks';
export { fishingItem, fishingTier, FISH_WEIGHTS, BREW_RECIPES, SPLASH_OF, brewResultOf, BOTTLE_ITEMS, ITEMS,
  IT_COD, IT_SALMON, IT_SALMON_COOKED, IT_PUFFERFISH, IT_TROPICAL_FISH,
  IT_POTION_WATER_BREATHING, IT_POTION_WATER_BREATHING_EXT, IT_POTION_NIGHT_VISION, IT_POTION_NIGHT_VISION_EXT,
  IT_SPLASH_WATER_BREATHING, IT_SPLASH_WATER_BREATHING_EXT, IT_SPLASH_NIGHT_VISION, IT_SPLASH_NIGHT_VISION_EXT,
  IT_POTION_AWKWARD, IT_REDSTONE, IT_GLOWSTONE_DUST, IT_GUNPOWDER, IT_POTION_SPEED };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { batch7a_contracts: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'batch7a_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as {
  fishingItem: (tier: 'treasure' | 'junk' | 'fish', random?: () => number) => number;
  fishingTier: (luck: number, random?: () => number) => 'treasure' | 'junk' | 'fish';
  FISH_WEIGHTS: ReadonlyArray<readonly [number, number]>;
  BREW_RECIPES: ReadonlyArray<{ from: number; ing: number; to: number }>;
  SPLASH_OF: ReadonlyMap<number, number>;
  brewResultOf: (from: number, ing: number) => number | null;
  BOTTLE_ITEMS: ReadonlySet<number>;
  ITEMS: Record<number, { name: string; food?: number; sat?: number; effects?: Array<{ id: string; chance: number; seconds: number; amp: number }> }>;
  IT_COD: number; IT_SALMON: number; IT_SALMON_COOKED: number; IT_PUFFERFISH: number; IT_TROPICAL_FISH: number;
  IT_POTION_WATER_BREATHING: number; IT_POTION_WATER_BREATHING_EXT: number;
  IT_POTION_NIGHT_VISION: number; IT_POTION_NIGHT_VISION_EXT: number;
  IT_SPLASH_WATER_BREATHING: number; IT_SPLASH_WATER_BREATHING_EXT: number;
  IT_SPLASH_NIGHT_VISION: number; IT_SPLASH_NIGHT_VISION_EXT: number;
  IT_POTION_AWKWARD: number; IT_REDSTONE: number; IT_GLOWSTONE_DUST: number; IT_GUNPOWDER: number; IT_POTION_SPEED: number;
};

let n = 0;
const ok = (cond: unknown, msg: string) => { n++; if (!cond) throw new Error('FAIL #' + n + ': ' + msg); };

/* 1. 鱼档分布 */
ok(JSON.stringify(M.FISH_WEIGHTS.map(x => x[1])) === '[60,25,13,2]', '官方 Fish 档分布 cod60/salmon25/puffer13/tropical2');
{
  const seq = (vals: number[]) => { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; };
  ok(M.fishingItem('fish', seq([0])) === M.IT_COD, '0 探针 → 鳕鱼');
  ok(M.fishingItem('fish', seq([0.599])) === M.IT_COD, '0.599 → 鳕鱼（60% 档内）');
  ok(M.fishingItem('fish', seq([0.6])) === M.IT_SALMON, '0.6 → 鲑鱼（25% 档）');
  ok(M.fishingItem('fish', seq([0.85])) === M.IT_PUFFERFISH, '0.85 → 河豚（13% 档）');
  ok(M.fishingItem('fish', seq([0.99])) === M.IT_TROPICAL_FISH, '0.99 → 热带鱼（2% 档）');
}

/* 2. 食物数值（官方 Food table） */
ok(M.ITEMS[M.IT_SALMON].food === 2 && M.ITEMS[M.IT_SALMON].sat === 0.4, '鲑鱼 2/0.4（官方）');
ok(M.ITEMS[M.IT_SALMON_COOKED].food === 6 && M.ITEMS[M.IT_SALMON_COOKED].sat === 9.6, '熟鲑鱼 6/9.6（官方）');
ok(M.ITEMS[M.IT_PUFFERFISH].food === 1 && M.ITEMS[M.IT_PUFFERFISH].sat === 0.2, '河豚 1/0.2（官方）');
ok(M.ITEMS[M.IT_TROPICAL_FISH].food === 1 && M.ITEMS[M.IT_TROPICAL_FISH].sat === 0.2, '热带鱼 1/0.2（官方）');

/* 3. 河豚食用效果（官方 Poison II 60s + Nausea I 15s + Hunger III 15s） */
{
  const e = M.ITEMS[M.IT_PUFFERFISH].effects ?? [];
  ok(e.length === 3, '河豚 3 条食用效果');
  ok(e.some(x => x.id === 'poison' && x.seconds === 60 && x.amp === 1), '中毒 II 60s');
  ok(e.some(x => x.id === 'nausea' && x.seconds === 15 && x.amp === 0), '反胃 I 15s');
  ok(e.some(x => x.id === 'hunger' && x.seconds === 15 && x.amp === 2), '饥饿 III 15s');
}

/* 4. 药水时长（官方 Potion 表） */
{
  const d = (id: number) => M.ITEMS[id].effects?.[0]?.seconds;
  ok(d(M.IT_POTION_WATER_BREATHING) === 180 && d(M.IT_POTION_WATER_BREATHING_EXT) === 480, '水肺 3:00 / + 8:00');
  ok(d(M.IT_POTION_NIGHT_VISION) === 180 && d(M.IT_POTION_NIGHT_VISION_EXT) === 480, '夜视 3:00 / + 8:00');
  ok(d(M.IT_SPLASH_WATER_BREATHING) === 180 && d(M.IT_SPLASH_WATER_BREATHING_EXT) === 480, '喷溅水肺时长与饮用一致');
  ok(d(M.IT_SPLASH_NIGHT_VISION) === 180 && d(M.IT_SPLASH_NIGHT_VISION_EXT) === 480, '喷溅夜视时长与饮用一致');
}

/* 5. 酿造表 */
ok(M.BREW_RECIPES.length === 141, `酿造 141 条（第6波 132 + 第9波神龟药水 9：基础 1 + 修饰 2 + 喷溅 3 + 滞留 3；got ${M.BREW_RECIPES.length}）`);
ok(M.brewResultOf(M.IT_POTION_AWKWARD, M.IT_PUFFERFISH) === M.IT_POTION_WATER_BREATHING, '粗制 + 河豚 → 水肺');
ok(M.brewResultOf(M.IT_POTION_WATER_BREATHING, M.IT_REDSTONE) === M.IT_POTION_WATER_BREATHING_EXT, '水肺 + 红石 → 长效');
ok(M.brewResultOf(M.IT_POTION_WATER_BREATHING, M.IT_GLOWSTONE_DUST) === null, '水肺 + 荧石 → null（官方不可增强）');
ok(M.brewResultOf(M.IT_POTION_NIGHT_VISION, M.IT_REDSTONE) === M.IT_POTION_NIGHT_VISION_EXT, '夜视 + 红石 → 长效');
ok(M.brewResultOf(M.IT_POTION_WATER_BREATHING, M.IT_GUNPOWDER) === M.IT_SPLASH_WATER_BREATHING, '水肺 + 火药 → 喷溅水肺');
ok(M.brewResultOf(M.IT_SPLASH_WATER_BREATHING, M.IT_REDSTONE) === null, '喷溅 + 修饰 → null（官方修饰只在饮用型）');

/* 6. SPLASH_OF 全覆盖 */
ok(M.SPLASH_OF.size === 42, `SPLASH_OF 覆盖 42 种饮用型（第9波 +3 神龟药水三档；got ${M.SPLASH_OF.size}）`);
ok(M.BOTTLE_ITEMS.has(M.IT_SPLASH_WATER_BREATHING_EXT) && M.BOTTLE_ITEMS.has(M.IT_POTION_NIGHT_VISION), '新药水可入瓶位');

console.log('batch7a PASS ' + n + ' items');
