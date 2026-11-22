/* 契约测试：R6-B 战斗与装备（D169–174）—— node 直跑：node test/contracts/batch6b.ts
 *
 * 覆盖（数值来源 minecraft.wiki/w/Pillager、/w/Difficulty、/w/Zombie、/w/Skeleton，2026-11 对拍）：
 *   1. D169 掠夺者掉弩：8.5% + 抢夺每级 +10%；注入 random 的端点（箭档不掉、弩掉/不掉）
 *   2. D172 区域难度：和平恒 0；三因子端点（游戏日 0/3、月相满/新、深度 0/4）；
 *      全局档系数（简单 0.6 / 普通 1.0 / 困难 1.5）；封顶 3；月相取模循环（8 → 0）
 *   3. D173/D174 装备生成：rollHelmetTier 概率端点（region 0 → 恒 0；注入序列取档位）；
 *      HELMET_ITEM_OF_TIER = [0, 铁, 金, 钻石头盔] 真实物品 id
 *   4. mobDrops 既有口径零回归：掠夺者 0–2 箭在无抢夺时保持
 *
 * 运行方式说明（自打包，同 batch6a）：mobrules 只依赖 blocks，BANNER 注入即可求值。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'batch6b_entry.ts');
writeFileSync(entryPath, `
import { mobDrops, regionalDifficulty, rollHelmetTier, HELMET_ITEM_OF_TIER, HELMET_COLOR_OF_TIER } from '../../src/mobrules';
import { IT_CROSSBOW, IT_HELMET, IT_GOLD_HELMET, IT_DIAMOND_HELMET, IT_ARROW } from '../../src/blocks';
export { mobDrops, regionalDifficulty, rollHelmetTier, HELMET_ITEM_OF_TIER, HELMET_COLOR_OF_TIER,
  IT_CROSSBOW, IT_HELMET, IT_GOLD_HELMET, IT_DIAMOND_HELMET, IT_ARROW };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { batch6b_contracts: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'batch6b_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as {
  mobDrops: (type: string, random?: () => number, burned?: boolean, sheared?: boolean, looting?: number, color?: number) => Array<{ type: number; count: number }>;
  regionalDifficulty: (gameDays: number, moonPhase: number, depthBelowSea: number, diff: number) => number;
  rollHelmetTier: (regional: number, random: () => number) => number;
  HELMET_ITEM_OF_TIER: readonly number[];
  HELMET_COLOR_OF_TIER: readonly number[];
  IT_CROSSBOW: number; IT_HELMET: number; IT_GOLD_HELMET: number; IT_DIAMOND_HELMET: number; IT_ARROW: number;
};

let n = 0;
const ok = (cond: unknown, msg: string) => { n++; if (!cond) throw new Error('FAIL #' + n + ': ' + msg); };
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

/* 1. 掠夺者掉弩（D169） */
{
  // random=0.999 ×2：箭 0–2 取上限 2、0.999 ≥ 8.5% → 不掉弩
  const noBow = M.mobDrops('pillager', () => 0.999);
  ok(noBow.length === 1 && noBow[0]!.type === M.IT_ARROW && noBow[0]!.count === 2, '掠夺者 0.999 探针：2 箭、无弩（官方 8.5%）');
  // random=0：箭取下限 0（不入表）、0 < 8.5% → 掉弩
  const withBow = M.mobDrops('pillager', () => 0);
  ok(withBow.length === 1 && withBow[0]!.type === M.IT_CROSSBOW && withBow[0]!.count === 1, '掠夺者 0 探针：掉弩 ×1');
  // 抢夺 III：8.5% + 30% = 38.5%，0.3 < 0.385 → 掉弩；箭 0–5 取 1
  const loot3 = M.mobDrops('pillager', () => 0.3, false, false, 3);
  ok(loot3.some(d => d.type === M.IT_CROSSBOW), '抢夺 III 概率 38.5%（0.3 探针掉弩）');
  // 抢夺 III：0.4 ≥ 0.385 → 不掉弩
  const loot3No = M.mobDrops('pillager', () => 0.4, false, false, 3);
  ok(!loot3No.some(d => d.type === M.IT_CROSSBOW), '抢夺 III 概率上界（0.4 探针不掉弩）');
}

/* 2. 区域难度（D172） */
ok(M.regionalDifficulty(0, 0, 0, 0) === 0, '和平恒 0');
ok(near(M.regionalDifficulty(0, 0, 0, 2), 0.8), '第 0 天满月海平面普通档 = 0.8（月因子 0.8）');
ok(near(M.regionalDifficulty(3, 0, 0, 2), 2.0), '第 3 天满月普通档 = 2.0（时间 1.2 + 月 0.8）');
ok(near(M.regionalDifficulty(3, 7, 4, 2), 2.65), '新月 + 4 格深：1.2 + 0.5625×0.8 + 1.0 = 2.65');
ok(M.regionalDifficulty(3, 0, 4, 3) === 3, '困难档满因子 4.5 → 封顶 3');
ok(near(M.regionalDifficulty(3, 0, 4, 1), 1.8), '简单档满因子 = 3.0×0.6 = 1.8');
ok(M.regionalDifficulty(10, 8, 0, 2) === M.regionalDifficulty(10, 0, 0, 2), '月相 % 8 循环（8 ≡ 0 满月）');
ok(M.regionalDifficulty(5, 0, 100, 2) === M.regionalDifficulty(5, 0, 4, 2), '深度因子封顶 4 格');
ok(M.regionalDifficulty(0, 0, 0, 1) >= 0 && M.regionalDifficulty(0, 0, 0, 1) <= 3, '结果域 0..3');

/* 3. 装备生成（D173/D174） */
ok(M.rollHelmetTier(0, () => 0) === 0, '区域难度 0 → 恒不戴盔');
ok(M.rollHelmetTier(3, () => 0.999) === 0, '概率上界探针不戴盔');
{
  const seq = (vals: number[]) => { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; };
  ok(M.rollHelmetTier(3, seq([0.29, 0])) === 1, '0.29<0.3 命中、二掷 0 → 铁');
  ok(M.rollHelmetTier(3, seq([0.29, 0.8])) === 2, '二掷 0.8 → 金（<0.85）');
  ok(M.rollHelmetTier(3, seq([0.29, 0.9])) === 3, '二掷 0.9 → 钻石');
  ok(M.rollHelmetTier(1.2, seq([0.1, 0])) === 1, '区域难度 1.2 → 概率 12%（0.1 探针命中）');
}
ok(M.HELMET_ITEM_OF_TIER.length === 4, '档位表 4 项');
ok(M.HELMET_ITEM_OF_TIER[0] === 0, '档位 0 = 不掉落');
ok(M.HELMET_ITEM_OF_TIER[1] === M.IT_HELMET, '档位 1 = 铁头盔');
ok(M.HELMET_ITEM_OF_TIER[2] === M.IT_GOLD_HELMET, '档位 2 = 金头盔');
ok(M.HELMET_ITEM_OF_TIER[3] === M.IT_DIAMOND_HELMET, '档位 3 = 钻石头盔');
ok(M.HELMET_COLOR_OF_TIER[1] !== 0 && M.HELMET_COLOR_OF_TIER.length === 4, '头盔配色表 4 项');

console.log('batch6b PASS ' + n + ' items');
