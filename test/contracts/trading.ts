/* 契约测试：村民交易（Day13 批次）—— node 直跑：node test/contracts/trading.ts
 *
 * 覆盖（数值来源 2026-10 实抓 minecraft.wiki：/w/Trading、/w/Farmer、/w/Librarian、/w/Shepherd）：
 *   1. 三职业新手级交易表逐条数量/价格（小麦 20、马铃薯 26、胡萝卜 22、甜菜根 15、面包 6、
 *      纸 24、书架 9 绿宝石、剪刀 22 绿宝石、羊毛 18、附魔书 绿宝石 5..64 + 书 1）
 *   2. 职业分配确定性（professionOf 稳定、覆盖三职业）
 *   3. pickTrades 确定性（同 seed 同表）+ 必含买卖两个方向 + 数量上限
 *   4. canTrade 端点（恰好够 / 差一个 / 次数用尽）
 *   5. executeTrade 纯度与落账（扣材料、加产物、不改入参、物品栏满则整笔作废）
 *   6. 附魔书交易：产物带 1 条附魔、价格 = enchantedBookPrice(等级)、书被消耗
 *
 * 运行方式（同 test/contracts/difficulty.ts）：src 模块以无扩展名说明符互相引用、config.ts 顶层
 * 访问 location/localStorage，Node 原生 import 无法解析；用项目自带的 rolldown 打包，并把
 * inventory/input/player/savedata/creative/audio 这些叶子模块替换为桩（本测试只验证纯函数）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'trading_contracts_entry.ts');
writeFileSync(entryPath, `export * from '../../src/trading';
export { IT_WHEAT, IT_POTATO, IT_CARROT, IT_BEETROOT, IT_EMERALD, IT_BREAD, IT_PAPER, IT_BOOK,
  IT_ENCH_BOOK, BOOKSHELF, IT_SHEARS, WOOL_WHITE, WOOL_BROWN, WOOL_BLACK, WOOL_GRAY, STONE,
  PUMPKIN, IT_PUMPKIN_PIE, IT_APPLE, IT_BONE_MEAL, IT_DYE_GRAY, IT_DYE_BLACK, IT_DYE_LIGHT_BLUE, IT_DYE_LIME,
  MELON, GLASS, CANDLE, BED, IT_DYE_YELLOW, IT_DYE_BROWN, IT_GOLDEN_CARROT, IT_MELON_SLICE,
  IT_COAL, IT_IRON_INGOT, IT_HELMET, IT_CHESTPLATE, IT_IRON_LEGGINGS, IT_IRON_BOOTS, IT_DIAMOND, BELL,
  IT_SHIELD, IT_CHAINMAIL_HELMET, IT_CHAINMAIL_CHESTPLATE, IT_CHAINMAIL_LEGGINGS, IT_CHAINMAIL_BOOTS,
  IT_DIAMOND_HELMET, IT_DIAMOND_CHESTPLATE, IT_DIAMOND_LEGGINGS, IT_DIAMOND_BOOTS } from '../../src/blocks';
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, style: {}, classList: { add() {}, remove() {}, toggle() {} },
  setAttribute() {}, getContext: () => ({ clearRect() {}, setTransform() {}, drawImage() {}, fillRect() {}, fillText() {} }), width: 0, height: 0, textContent: '' });
globalThis.document = { getElementById: () => null, createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null };
`;

const STUB_SOURCE: Record<string, string> = {
  inventory: 'export const slots = [];\nexport function updateHotbar() {}\nexport function updateHeld() {}\n',
  input: 'export function _setMouseL() {}\nexport function _setMouseR() {}\nexport function releaseGameInput() {}\n',
  player: 'export const keys = {};\n',
  savedata: 'export function markSaveDirty() {}\n',
  creative: 'export function iconFor() { return { width: 16, height: 16 }; }\nexport function showToast() {}\n',
  audio: 'export function playNoise() {}\n',
};
const leafStubs = {
  name: 'trading-contracts-leaf-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/')) return null;
    const m = /^\.\/(inventory|input|player|savedata|creative|audio)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { trading_contracts: entryPath },
  platform: 'node',
  plugins: [leafStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'trading_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as typeof import('../../src/trading');
const B = M as unknown as Record<string, number>;

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

const { NOVICE_TRADES, APPRENTICE_TRADES, JOURNEYMAN_TRADES, EXPERT_TRADES, MASTER_TRADES, TIERED_TRADES, WANDER_TRADES, pickWanderTrades,
  pickTrades, professionOf, canTrade, executeTrade, enchantedBookPrice, tradePrice, PRICE_MULTIPLIER, PRICE_MULTIPLIER_GEAR,
  MAX_TRADE_LEVEL, levelForXp, PROFESSIONS } = M;

/* —— 1. 交易表逐条数值（wiki）—— */
{
  const f = NOVICE_TRADES.farmer;
  const byGive = (type: number) => f.find(t => t.give.type === type)!;
  check(byGive(B.IT_WHEAT).give.count === 20 && byGive(B.IT_WHEAT).want.type === B.IT_EMERALD, 'farmer: 20 wheat → 1 emerald');
  check(byGive(B.IT_POTATO).give.count === 26, 'farmer: 26 potato → 1 emerald');
  check(byGive(B.IT_CARROT).give.count === 22, 'farmer: 22 carrot → 1 emerald');
  check(byGive(B.IT_BEETROOT).give.count === 15, 'farmer: 15 beetroot → 1 emerald');
  const bread = f.find(t => t.want.type === B.IT_BREAD)!;
  check(bread.give.type === B.IT_EMERALD && bread.give.count === 1 && bread.want.count === 6, 'farmer: 1 emerald → 6 bread');
  check(f.every(t => t.maxUses === 16), 'farmer novice trades all have 16 uses');

  const l = NOVICE_TRADES.librarian;
  const paper = l.find(t => t.give.type === B.IT_PAPER)!;
  check(paper.give.count === 24 && paper.want.type === B.IT_EMERALD && paper.maxUses === 16, 'librarian: 24 paper → 1 emerald (16 uses)');
  const shelf = l.find(t => t.want.type === B.BOOKSHELF)!;
  check(shelf.give.type === B.IT_EMERALD && shelf.give.count === 9 && shelf.maxUses === 12, 'librarian: 9 emerald → bookshelf (12 uses)');
  const book = l.find(t => t.want.type === B.IT_ENCH_BOOK)!;
  check(!!book.give2 && book.give2.type === B.IT_BOOK && book.give2.count === 1, 'librarian: enchanted book needs 1 book');
  check(book.give.type === B.IT_EMERALD && book.give.count >= 5 && book.give.count <= 64, 'librarian: book price 5..64 emeralds');

  const s = NOVICE_TRADES.shepherd;
  for (const wool of [B.WOOL_WHITE, B.WOOL_BROWN, B.WOOL_BLACK, B.WOOL_GRAY]) {
    const t = s.find(x => x.give.type === wool)!;
    check(t.give.count === 18 && t.want.type === B.IT_EMERALD && t.maxUses === 16, 'shepherd: 18 wool#' + wool + ' → 1 emerald');
  }
  const shears = s.find(t => t.want.type === B.IT_SHEARS)!;
  check(shears.give.count === 22 && shears.maxUses === 12, 'shepherd: 22 emerald → shears (12 uses)');
}

/* —— 2. 职业分配 —— */
{
  const seen = new Set<string>();
  for (let seed = 0; seed < 60; seed++) seen.add(professionOf(seed));
  check(seen.size === 13, 'all thirteen professions reachable: ' + [...seen].join(','));
  check(PROFESSIONS.every(p => seen.has(p)), 'profession list matches');
  check(professionOf(12345) === professionOf(12345), 'professionOf is deterministic');
}

/* —— 2b. 第18波 盔甲匠 13 职业与官方交易表 —— */
{
  check(PROFESSIONS.length === 13 && (PROFESSIONS as readonly string[]).includes('armorer'), '13 professions incl. armorer');
  const n = NOVICE_TRADES.armorer;
  const coal = n.find(t => t.give.type === B.IT_COAL)!;
  check(!!coal && coal.give.count === 15 && coal.maxUses === 16 && coal.xp === 2, 'armorer novice: 15 coal -> emerald (16/2)');
  const helm = n.find(t => t.want.type === B.IT_HELMET)!;
  check(!!helm && helm.give.count === 5 && helm.mult === 0.2, 'armorer novice: 5 emerald -> iron helmet (mult 0.2)');
  check(n.some(t => t.want.type === B.IT_CHESTPLATE && t.give.count === 9), 'armorer novice: 9 emerald -> iron chestplate');
  check(n.some(t => t.want.type === B.IT_IRON_LEGGINGS && t.give.count === 7), 'armorer novice: 7 emerald -> iron leggings');
  check(n.some(t => t.want.type === B.IT_IRON_BOOTS && t.give.count === 4), 'armorer novice: 4 emerald -> iron boots');
  const a = APPRENTICE_TRADES.armorer;
  check(a.some(t => t.give.type === B.IT_IRON_INGOT && t.give.count === 4 && t.xp === 10), 'armorer apprentice: 4 iron -> emerald');
  check(a.some(t => t.want.type === B.BELL && t.give.count === 36 && t.maxUses === 1), 'armorer apprentice: 36 emerald -> bell');
  check(a.some(t => t.want.type === B.IT_CHAINMAIL_LEGGINGS && t.give.count === 3), 'armorer apprentice: 3 emerald -> chain leggings');
  check(a.some(t => t.want.type === B.IT_CHAINMAIL_BOOTS && t.give.count === 1), 'armorer apprentice: 1 emerald -> chain boots');
  const j = JOURNEYMAN_TRADES.armorer;
  check(j.some(t => t.give.type === B.IT_DIAMOND && t.give.count === 1), 'armorer journeyman: 1 diamond -> emerald');
  check(j.some(t => t.want.type === B.IT_CHAINMAIL_HELMET && t.give.count === 7), 'armorer journeyman: 7 emerald -> chain helmet');
  check(j.some(t => t.want.type === B.IT_CHAINMAIL_CHESTPLATE && t.give.count === 4), 'armorer journeyman: 4 emerald -> chain chestplate');
  check(j.some(t => t.want.type === B.IT_SHIELD && t.give.count === 5), 'armorer journeyman: 5 emerald -> shield');
  const e = EXPERT_TRADES.armorer;
  check(e.some(t => t.want.type === B.IT_DIAMOND_LEGGINGS && t.enchGear?.min === 19 && t.enchGear?.max === 33 && t.maxUses === 3),
    'armorer expert: enchanted diamond leggings 19..33 / 3 uses');
  check(e.some(t => t.want.type === B.IT_DIAMOND_BOOTS && t.enchGear?.min === 13 && t.enchGear?.max === 27),
    'armorer expert: enchanted diamond boots 13..27');
  const m = MASTER_TRADES.armorer;
  check(m.some(t => t.want.type === B.IT_DIAMOND_HELMET && t.enchGear?.min === 13 && t.enchGear?.max === 27 && t.xp === 30),
    'armorer master: enchanted diamond helmet 13..27');
  check(m.some(t => t.want.type === B.IT_DIAMOND_CHESTPLATE && t.enchGear?.min === 21 && t.enchGear?.max === 35),
    'armorer master: enchanted diamond chestplate 21..35');
  // 职业覆盖到交易表：pickTrades 按工作站职业返回盔甲匠条目
  const at = pickTrades(7, 4, 'armorer');
  check(at.length > 0 && at.every(t => t.level >= 0 && t.level <= 4), 'pickTrades honors workstation profession');
  const enchTrade = at.find(t => t.outEnch !== undefined);
  check(!!enchTrade, 'armorer enchanted gear carries a rolled enchant (when its tier is offered)');
}

/* —— 3. pickTrades 确定性 —— */
{
  for (const seed of [0, 1, 42, 987654321]) {
    const a = JSON.stringify(pickTrades(seed));
    const b = JSON.stringify(pickTrades(seed));
    check(a === b, 'pickTrades deterministic for seed ' + seed);
    const trades = pickTrades(seed);
    const novice = trades.filter(t => t.level === 0);
    const appr = trades.filter(t => t.level === 1);
    check(novice.length <= 4, 'novice trade count bounded for seed ' + seed);
    check(appr.length <= 2, 'apprentice offers bounded (<=2; 第五轮批次 G 新职业学徒层为空) for seed ' + seed);
    check(trades.every(t => t.level >= 0 && t.level <= MAX_TRADE_LEVEL), 'only implemented levels are offered');
    // D62：老手/专家/大师每级最多 2 条（官方每级 2 条；池为空时该级 0 条）
    for (let lv = 2; lv <= 4; lv++) {
      check(trades.filter(t => t.level === lv).length <= 2, `level ${lv} offers at most 2 trades`);
    }
    check(trades.some(t => t.kind === 'sell') && trades.some(t => t.kind === 'buy'),
      'both directions present for seed ' + seed);
  }
  // 不同种子应给出不同组合（避免退化成同一张表）
  const shapes = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(s => JSON.stringify(pickTrades(s))));
  check(shapes.size > 3, 'different seeds produce different trade sets: ' + shapes.size);
}

/* —— 4. canTrade 端点 —— */
{
  const trade = { give: { type: B.IT_WHEAT, count: 20 }, want: { type: B.IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell' as const };
  const inv = (n: number) => [{ type: B.IT_WHEAT, count: n }];
  check(!canTrade(inv(19), trade), '19 wheat is not enough for 20');
  check(canTrade(inv(20), trade), 'exactly 20 wheat is enough');
  check(canTrade(inv(20).concat([{ type: B.IT_WHEAT, count: 5 }]), trade), 'stacks are summed across slots');
  check(!canTrade(inv(20), trade, 0), 'no uses left → cannot trade');
  check(canTrade(inv(20), trade, 1), 'one use left → can trade');
}

/* —— 5. executeTrade 纯度与落账 —— */
{
  const trade = { give: { type: B.IT_WHEAT, count: 20 }, want: { type: B.IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell' as const };
  const inv = [{ type: B.IT_WHEAT, count: 25 }, null];
  const before = JSON.stringify(inv);
  const res = executeTrade(inv, trade)!;
  check(!!res, 'trade executes');
  check(JSON.stringify(inv) === before, 'input inventory is not mutated');
  const wheat = res.slots.filter(s => s && s.type === B.IT_WHEAT).reduce((n, s) => n + (s ? s.count : 0), 0);
  const em = res.slots.filter(s => s && s.type === B.IT_EMERALD).reduce((n, s) => n + (s ? s.count : 0), 0);
  check(wheat === 5, 'wheat 25 → 5 after trading 20 (got ' + wheat + ')');
  check(em === 1, 'one emerald received');
  check(res.removed.length === 1 && res.removed[0].type === B.IT_WHEAT && res.removed[0].count === 20, 'removed list records the cost');
  // 物品栏满：整笔作废（不扣材料）
  const full = Array.from({ length: 9 }, () => ({ type: B.STONE, count: 64 }));
  check(executeTrade(full, trade) === null, 'full inventory rejects the trade');
  // 材料不足
  check(executeTrade([{ type: B.IT_WHEAT, count: 3 }], trade) === null, 'insufficient materials → null');
}

/* —— 6. 附魔书交易 —— */
{
  let seed = -1;
  for (let s = 0; s < 400 && seed < 0; s++) {
    if (professionOf(s) !== 'librarian') continue;
    if (pickTrades(s).some(t => t.want.type === B.IT_ENCH_BOOK)) seed = s;
  }
  check(seed >= 0, 'found a librarian seed offering an enchanted book');
  const trade = pickTrades(seed).find(t => t.want.type === B.IT_ENCH_BOOK)!;
  check(!!trade.book && trade.book.level >= 1, 'book trade carries a rolled enchant');
  check(trade.give.count >= enchantedBookPrice(trade.book!.level, 0)
    && trade.give.count <= enchantedBookPrice(trade.book!.level, 1),
    'price within the official 2+3L .. 6+13L band: ' + trade.give.count);
  check(trade.give.count >= 5 && trade.give.count <= 64, 'price clamped to 5..64');
  const inv = [{ type: B.IT_EMERALD, count: 64 }, { type: B.IT_BOOK, count: 2 }, null];
  const res = executeTrade(inv, trade)!;
  check(!!res, 'enchanted book trade executes');
  const got = res.slots.find(s => s && s.type === B.IT_ENCH_BOOK)!;
  check(!!got && got.ench && got.ench.length === 2, 'result is an enchanted book with 1 enchant (id,level pair)');
  check(got.ench![0] === trade.book!.enchId && got.ench![1] === trade.book!.level, 'enchant matches the offered one');
  const books = res.slots.filter(s => s && s.type === B.IT_BOOK).reduce((n, s) => n + (s ? s.count : 0), 0);
  check(books === 1, 'one book consumed');
  check(enchantedBookPrice(1, 0) === 5 && enchantedBookPrice(2, 0) === 8, 'lower bound 2+3L');
  check(enchantedBookPrice(1, 1) === 19 && enchantedBookPrice(2, 1) === 32, 'upper bound 6+13L');
  check(enchantedBookPrice(5, 1) === 64 && enchantedBookPrice(99, 1) === 64, 'price capped at 64, level clamped to 5');
}

/* —— 7. 村民等级与学徒级交易（D61）—— */
{
  const { TRADE_LEVELS, APPRENTICE_TRADES, levelForXp, xpToNextLevel } = M;
  check(TRADE_LEVELS.length === 5, 'five villager levels');
  check(TRADE_LEVELS.map(l => l.xp).join(',') === '0,10,70,150,250', 'official xp thresholds 0/10/70/150/250');
  check(levelForXp(0) === 0 && levelForXp(9) === 0, 'novice below 10 xp');
  check(levelForXp(10) === 1 && levelForXp(69) === 1, 'apprentice 10..69');
  check(levelForXp(70) === 2 && levelForXp(150) === 3 && levelForXp(250) === 4, 'journeyman/expert/master thresholds');
  check(xpToNextLevel(0) === 10 && xpToNextLevel(4) === 6 && xpToNextLevel(250) === 0, 'xp to next level');

  // 农民学徒：6 南瓜 → 1 绿宝石（12 次、10 xp）；1 绿宝石 → 4 南瓜派 / 4 苹果
  const fa = APPRENTICE_TRADES.farmer;
  const pump = fa.find(t => t.give.type === B.PUMPKIN)!;
  check(pump.give.count === 6 && pump.maxUses === 12 && pump.xp === 10 && pump.level === 1, 'farmer apprentice: 6 pumpkin → 1 emerald (12 uses, 10 xp)');
  check(fa.some(t => t.want.type === B.IT_PUMPKIN_PIE && t.want.count === 4 && t.give.count === 1), 'farmer apprentice: 1 emerald → 4 pumpkin pie');
  check(fa.some(t => t.want.type === B.IT_APPLE && t.want.count === 4), 'farmer apprentice: 1 emerald → 4 apple');

  // 图书管理员学徒：4 书 → 1 绿宝石（12 次、10 xp）；附魔书交易为 12 次、5 xp
  const la = APPRENTICE_TRADES.librarian;
  const lb = la.find(t => t.give.type === B.IT_BOOK)!;
  check(lb.give.count === 4 && lb.maxUses === 12 && lb.xp === 10, 'librarian apprentice: 4 book → 1 emerald');
  const lbook = la.find(t => t.want.type === B.IT_ENCH_BOOK)!;
  check(!!lbook && lbook.maxUses === 12 && lbook.xp === 5 && !!lbook.give2, 'librarian apprentice: enchanted book trade');

  // 牧羊人学徒：12 染料 → 1 绿宝石（16 次、10 xp）× 5 色；1 绿宝石 → 1 羊毛
  const sa = APPRENTICE_TRADES.shepherd;
  const dyes = [B.IT_BONE_MEAL, B.IT_DYE_GRAY, B.IT_DYE_BLACK, B.IT_DYE_LIGHT_BLUE, B.IT_DYE_LIME];
  for (const d of dyes) {
    const t = sa.find(x => x.give.type === d)!;
    check(!!t && t.give.count === 12 && t.maxUses === 16 && t.xp === 10 && t.want.type === B.IT_EMERALD,
      'shepherd apprentice: 12 dye#' + d + ' → 1 emerald');
  }
  check(sa.some(t => t.give.type === B.IT_EMERALD && t.want.type === B.WOOL_WHITE && t.want.count === 1), 'shepherd apprentice: 1 emerald → 1 wool');

  // 新手级经验列（官方 Villager experience）
  check(NOVICE_TRADES.farmer.every(t => t.xp === (t.kind === 'sell' ? 2 : 1)), 'novice farmer xp 2 / 1');
  check(NOVICE_TRADES.librarian.every(t => t.xp === (t.kind === 'sell' ? 2 : 1)), 'novice librarian xp 2 / 1');
}

/* —— 7. D62：老手/专家/大师表 + 价格浮动 + 等级门槛 —— */
{
  check(MAX_TRADE_LEVEL === 4, 'all five villager levels implemented');
  check(levelForXp(0) === 0 && levelForXp(10) === 1 && levelForXp(70) === 2 && levelForXp(150) === 3 && levelForXp(250) === 4,
    'level thresholds 0/10/70/150/250');
  for (const prof of PROFESSIONS) {
    const tiers = TIERED_TRADES[prof];
    check(tiers.length === 5, `five tier tables for ${prof}`);
    for (let lv = 0; lv < 5; lv++) {
      for (const t of tiers[lv]) {
        check(t.level === lv, `${prof} tier ${lv} entries carry the right level`);
        check(t.xp > 0 && t.maxUses > 0, `${prof} tier ${lv} has xp and uses`);
        check(t.give.count > 0 && t.want.count > 0, `${prof} tier ${lv} has non-empty stacks`);
      }
    }
  }
  // wiki 逐条数值（Farmer/Librarian/Shepherd 的 Journeyman/Expert/Master 行）
  check(JOURNEYMAN_TRADES.farmer[0].give.count === 4 && JOURNEYMAN_TRADES.farmer[0].give.type === B.MELON
    && JOURNEYMAN_TRADES.farmer[0].maxUses === 12 && JOURNEYMAN_TRADES.farmer[0].xp === 20, 'farmer journeyman: 4 melon -> 1 emerald (12/20)');
  check(JOURNEYMAN_TRADES.librarian.some(t => t.give.type === B.IT_EMERALD && t.give.count === 1 && t.want.type === B.GLASS && t.want.count === 4),
    'librarian journeyman: 1 emerald -> 4 glass');
  check(JOURNEYMAN_TRADES.shepherd.some(t => t.give.type === B.IT_DYE_YELLOW && t.give.count === 12 && t.maxUses === 16 && t.xp === 20),
    'shepherd journeyman: 12 yellow dye -> emerald (16/20)');
  check(JOURNEYMAN_TRADES.shepherd.some(t => t.give.type === B.IT_EMERALD && t.give.count === 3 && t.want.type === B.BED),
    'shepherd journeyman: 3 emerald -> bed');
  check(EXPERT_TRADES.shepherd.some(t => t.give.type === B.IT_DYE_BROWN && t.xp === 30), 'shepherd expert: brown dye (30 xp)');
  check(MASTER_TRADES.farmer.some(t => t.give.type === B.IT_EMERALD && t.give.count === 3 && t.want.type === B.IT_GOLDEN_CARROT && t.want.count === 3),
    'farmer master: 3 emerald -> 3 golden carrot');
  check(MASTER_TRADES.librarian.some(t => t.give.count === 3 && t.want.type === B.CANDLE), 'librarian master: 3 emerald -> candle');
  // 价格浮动：只涨不降、下限 1、上限堆叠上限
  check(PRICE_MULTIPLIER === 0.05, 'price multiplier 0.05');
  check(tradePrice(20, 0) === 20, 'demand 0 keeps base price');
  check(tradePrice(20, 10) === 30, 'demand 10 raises 20 -> 30 (0.05 multiplier)');
  check(tradePrice(1, 64) >= 1, 'price never drops below 1');
  check(tradePrice(20, -5) === 20, 'negative demand never discounts');
  check(tradePrice(20, 1000) === tradePrice(20, 64), 'demand is clamped at 64');
  check(tradePrice(20, 10) > tradePrice(20, 5), 'higher demand is strictly more expensive');
}

/* —— 7b. 第18波 价格乘数 / 声望 / 英雄折扣公式 —— */
{
  check(PRICE_MULTIPLIER === 0.05 && PRICE_MULTIPLIER_GEAR === 0.2, 'official multipliers 0.05 / 0.2');
  check(tradePrice(20, 10, 0, 0.2) === 60, 'gear multiplier 0.2: 20 demand 10 -> 60');
  check(tradePrice(20, 0, 0, 0.2, 20) === 16, 'reputation 20 at m=0.2 reduces 20 -> 16');
  check(tradePrice(20, 0, 0, 0.2, -20) === 24, 'negative reputation raises price (Java semantics)');
  check(tradePrice(20, 0, 0.3) === 14, 'hero discount I: 20 -> 14 (30%)');
  check(tradePrice(20, 0, 0.55) === 9, 'hero discount V: 20 -> 9 (55%)');
  check(tradePrice(1, 0, 0.55) === 1, 'hero discount never below 1');
  M.setTradeDiscount(0.9);
  check(M.tradeDiscount() === 0.55, 'setTradeDiscount clamps at 55%');
  M.setTradeDiscount(0);
}

/* —— 8. R14-B 流浪商人交易池 —— */
{
  const a = JSON.stringify(pickWanderTrades(12345));
  const b = JSON.stringify(pickWanderTrades(12345));
  const t = pickWanderTrades(12345);
  check(a === b && t.length === 6 && t.every(x => x.level === 0), 'wanderer trades: deterministic 6 entries, all novice (R14-B)');
  check(t.some(x => x.kind === 'sell') && t.some(x => x.kind === 'buy'), 'wanderer trades both directions');
  check(pickWanderTrades(1).length === 6 && JSON.stringify(pickWanderTrades(1)) !== a, 'wanderer trades vary by seed');
  check(WANDER_TRADES.length === 8, 'wanderer pool has 8 entries');
}

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
console.log(JSON.stringify({ checks, status: 'PASS' }));
