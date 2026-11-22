/* 契约测试：第6波「药水酿造分支与缺失状态效果」—— node 直跑：node test/contracts/r84_brew_wave6.ts
 *
 * 覆盖（官方依据 2026-11-21 经 https://r.jina.ai 实抓 /w/Brewing、/w/Conduit、/w/Effect）：
 *   1. 抗火药水：粗制 + 岩浆膏 → 3:00；红石 → 8:00（不可增强）；火药 → 喷溅；
 *      岩浆膏物品注册（官方烈焰粉 + 粘液球配方由 crafting_grid 计数 380 守护）
 *   2. 平凡 / 浓稠：水瓶 + 材料全表（MUNDANE_MATERIALS 11 条）→ 平凡；荧石 → 浓稠；
 *      水瓶 + 发酵蜘蛛眼 → 虚弱；两者无效果、可入瓶位
 *   3. 滞留药水：官方「任意喷溅 + 龙息 = 滞留」——SPLASH_OF 39 种与 LINGER_OF_SPLASH 39 对
 *      一一对应、效果/颜色继承；扩展段 ID = 1500 + i 连续；龙息物品注册且为酿造材料
 *   4. 幸运药水：物品/喷溅注册、effect luck 5:00、不可酿造（无任何配方产物 = luck potion）；
 *      luckFishingBonus 1/2/3（每级 +1 幸运，接钓鱼三档）
 *   5. 女巫药水掉落：官方 8.5% 一瓶（治疗/抗火/迅捷/水肺等概率）；木棍 0-2；注入随机端点
 *   6. 缺失状态效果：饱和瞬时 +1 饥饿 +2 饱和度/级；生命提升 +4 最大生命/级（到期/清除钳制）；
 *      盘丝蛛网减速 0.2875（-25% 惩罚）；急迫 × 潮涌能量不叠加；HUD 图标 / /effect id 静态接线
 *   7. 1.21 四药：蓄风/盘丝/渗浆/虫蚀 各 3:00、无延长/增强、喷溅一一对应；
 *      盘丝/渗浆/蓄风死亡效果经 globalThis.__mcDeathEffect（fx）与 survival.die 接线
 *   8. 潮涌核心：ext 1330 方块注册（EXT_GRID/EXT_SOLID/OPAQUE/EMISSION 15/tile 488）；
 *      三向 5×5 开口方框并集 42 格；3×3×3 水体 26 格；框数 → 半径 16→32/21→48/28→64/35→80/42→96
 *
 * 运行方式说明（自打包）：Bundle A = 纯数据（blocks/brew_rules/effect_rules/mobrules/
 * conduit_rules，BANNER 提供 location/localStorage）；Bundle B = effects（player/savedata 桩，
 * 只验瞬时/最大生命纯行为）；静态接线（HUD/命令/死亡钩子）读源码断言。
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* —— Bundle A：纯数据模块 —— */
const entryA = path.join(tmpDir, 'r84_wave6_a_entry.ts');
writeFileSync(entryA, `
import * as B from '../../src/blocks';
import {
  BREW_RECIPES, SPLASH_OF, MUNDANE_MATERIALS, BOTTLE_ITEMS,
  POTION_MODIFIERS, brewResultOf, potionModifierOf,
} from '../../src/brew_rules';
import {
  saturationRestore, healthBoostBonus, luckFishingBonus, webSpeedFactor, effectiveHasteAmp, WEAVING_WEB_SPEED_FACTOR,
} from '../../src/effect_rules';
import { mobDrops } from '../../src/mobrules';
import { FISHING_TREASURE_WEIGHTS } from '../../src/fishing';
import {
  CONDUIT_FRAME_IDS, CONDUIT_FRAME_OFFSETS, CONDUIT_WATER_OFFSETS,
  conduitFrameCount, conduitWaterShellCount, conduitRange, conduitStateAt, conduitBuffAt, conduitFullyPowered,
} from '../../src/conduit_rules';
export {
  B, BREW_RECIPES, SPLASH_OF, MUNDANE_MATERIALS, BOTTLE_ITEMS,
  POTION_MODIFIERS, brewResultOf, potionModifierOf,
  saturationRestore, healthBoostBonus, luckFishingBonus, webSpeedFactor, effectiveHasteAmp, WEAVING_WEB_SPEED_FACTOR,
  mobDrops,
  FISHING_TREASURE_WEIGHTS,
  CONDUIT_FRAME_IDS, CONDUIT_FRAME_OFFSETS, CONDUIT_WATER_OFFSETS,
  conduitFrameCount, conduitWaterShellCount, conduitRange, conduitStateAt, conduitBuffAt, conduitFullyPowered,
};
`);

/* —— Bundle B：effects（player / savedata 桩）—— */
const entryB = path.join(tmpDir, 'r84_wave6_b_entry.ts');
writeFileSync(entryB, `
import { addEffect, maxHealth, updateEffects, clearEffects, activeEffects, effectRemaining } from '../../src/effects';
import { player } from '../../src/player';
export { addEffect, maxHealth, updateEffects, clearEffects, activeEffects, effectRemaining, player };
`);
const STUB_SOURCE: Record<string, string> = {
  player: 'export const player = { health: 20, hunger: 10, saturation: 0 };\n' +
    'export function drainFood(n) { player.hunger = Math.max(0, player.hunger - n); }\nexport function addExhaustion() {}',
  savedata: 'export function markSaveDirty() {}\n' +
    'export function serializeEffects() { return []; }\n' +
    'export function deserializeEffects() { return []; }',
};
const effectStubs = {
  name: 'r84-wave6-effect-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    const imp = importer.replace(/\\/g, '/');
    if (!imp.includes('/src/') && !imp.includes('r84_wave6_b_entry')) return null;
    const m = /(^|\/)(player|savedata)$/.exec(source);
    if (m) return 'stub:' + m[2];
    return null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.performance = globalThis.performance ?? { now: () => Date.now() };
`;

const { rolldown } = await import('rolldown');
const builtA = await rolldown({
  input: { r84_wave6_a: entryA },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const genA = await builtA.generate({ format: 'esm', banner: BANNER });
await builtA.close();
const pathA = path.join(tmpDir, 'r84_wave6_a.mjs');
writeFileSync(pathA, genA.output[0].code);

const builtB = await rolldown({
  input: { r84_wave6_b: entryB },
  platform: 'node',
  plugins: [effectStubs],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const genB = await builtB.generate({ format: 'esm', banner: BANNER });
await builtB.close();
const pathB = path.join(tmpDir, 'r84_wave6_b.mjs');
writeFileSync(pathB, genB.output[0].code);

const A = await import(pathToFileURL(pathA).href);
const E = await import(pathToFileURL(pathB).href);
const { B } = A;

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

/* ===== 1. 抗火药水 ===== */
{
  check(B.ITEMS[B.IT_POTION_FIRE_RES]?.effects?.[0]?.id === 'fireres'
    && B.ITEMS[B.IT_POTION_FIRE_RES].effects[0].seconds === 180, '抗火药水 fireres 3:00（官方）');
  check(B.ITEMS[B.IT_POTION_FIRE_RES_EXT]?.effects?.[0]?.seconds === 480, '长效抗火 8:00（官方）');
  check(B.ITEMS[B.IT_MAGMA_CREAM]?.name === '岩浆膏', '岩浆膏物品注册（酿造材料）');
  check(A.brewResultOf(B.IT_POTION_AWKWARD, B.IT_MAGMA_CREAM) === B.IT_POTION_FIRE_RES, '粗制 + 岩浆膏 → 抗火（官方）');
  check(A.brewResultOf(B.IT_POTION_FIRE_RES, B.IT_REDSTONE) === B.IT_POTION_FIRE_RES_EXT, '抗火 + 红石 → 长效（官方）');
  check(A.brewResultOf(B.IT_POTION_FIRE_RES, B.IT_GLOWSTONE_DUST) === null, '抗火 + 荧石 → null（官方不可增强）');
  check(A.brewResultOf(B.IT_POTION_FIRE_RES, B.IT_GUNPOWDER) === B.IT_SPLASH_FIRE_RES, '抗火 + 火药 → 喷溅（官方）');
  check(A.brewResultOf(B.IT_POTION_FIRE_RES_EXT, B.IT_GUNPOWDER) === B.IT_SPLASH_FIRE_RES_EXT, '长效抗火 + 火药 → 喷溅长效');
  check(B.LINGER_OF_SPLASH.some(([s, l]: [number, number, string]) => s === B.IT_SPLASH_FIRE_RES && A.brewResultOf(s, B.IT_DRAGON_BREATH) === l), '抗火喷溅 + 龙息 → 滞留（官方）');
  check(A.potionModifierOf(B.IT_POTION_FIRE_RES_EXT) === 'extended', '抗火长效标注 extended');
  check(A.POTION_MODIFIERS.length === 15, `修饰表 15 项（抗火延长 + 第9波神龟药水；got ${A.POTION_MODIFIERS.length}）`);
}

/* ===== 2. 平凡 / 浓稠 ===== */
{
  check(B.ITEMS[B.IT_POTION_MUNDANE]?.name === '平凡的药水' && B.ITEMS[B.IT_POTION_THICK]?.name === '浓稠的药水', '平凡/浓稠物品注册');
  check(B.ITEMS[B.IT_POTION_MUNDANE]?.effects === undefined && B.ITEMS[B.IT_POTION_THICK]?.effects === undefined, '平凡/浓稠无效果（官方）');
  check(A.MUNDANE_MATERIALS.length === 11, `平凡材料 11 条（官方表去除恶魂之泪；got ${A.MUNDANE_MATERIALS.length}）`);
  for (const ing of A.MUNDANE_MATERIALS) check(A.brewResultOf(B.IT_WATER_BOTTLE, ing) === B.IT_POTION_MUNDANE, `水瓶 + ${ing} → 平凡`);
  check(A.brewResultOf(B.IT_WATER_BOTTLE, B.IT_GLOWSTONE_DUST) === B.IT_POTION_THICK, '水瓶 + 荧石 → 浓稠（官方）');
  check(A.brewResultOf(B.IT_WATER_BOTTLE, B.IT_FERMENTED_SPIDER_EYE) === B.IT_POTION_WEAKNESS, '水瓶 + 发酵蛛眼 → 虚弱（官方）');
  check(A.BOTTLE_ITEMS.has(B.IT_POTION_MUNDANE) && A.BOTTLE_ITEMS.has(B.IT_POTION_THICK), '平凡/浓稠可入瓶位');
}

/* ===== 3. 滞留药水（龙息全链） ===== */
{
  check(A.SPLASH_OF.size === 42, `SPLASH_OF 42 种饮用型（第9波 +3 神龟药水；got ${A.SPLASH_OF.size}）`);
  check(B.LINGER_OF_SPLASH.length === 42, `LINGER_OF_SPLASH 42 对（与 SPLASH_OF 全量一一对应；got ${B.LINGER_OF_SPLASH.length}）`);
  check(B.LINGER_OF_SPLASH.length === A.SPLASH_OF.size, '喷溅 ↔ 滞留数量一致（官方任意喷溅可转滞留）');
  check(B.ITEMS[B.IT_DRAGON_BREATH]?.name === '龙息', '龙息物品注册（R39-E 650）');
  check(A.BREW_RECIPES.some(r => r.ing === B.IT_DRAGON_BREATH), '龙息为酿造材料');
  let pairOk = true;
  B.LINGER_OF_SPLASH.forEach(([splash, linger, kind]: [number, number, string], i: number) => {
    const sp = B.ITEMS[splash], li = B.ITEMS[linger];
    if (!sp || !li) { pairOk = false; return; }
    if (typeof li.kind !== 'string' || !li.kind.startsWith('lingering')) pairOk = false;
    if (JSON.stringify(li.effects) !== JSON.stringify(sp.effects) || li.col !== sp.col) pairOk = false;
    if (A.brewResultOf(splash, B.IT_DRAGON_BREATH) !== linger) pairOk = false;
    if (i >= 6 && linger !== 1500 + (i - 6)) pairOk = false; // 扩展段 ID 连续
    if (i < 6 && kind === 'lingeringPotion') pairOk = false;
  });
  check(pairOk, '39 对滞留：kind/效果/颜色继承 + 龙息配方 + 扩展段 1500+i 连续');
  check(B.ITEMS[1500]?.kind === 'lingeringPotion' && B.ITEMS[1532] !== undefined, '滞留扩展段 1500-1532 全注册（kind lingeringPotion）');
  check(A.BOTTLE_ITEMS.has(B.IT_LINGER_HEAL) && A.BOTTLE_ITEMS.has(1500), '既有与扩展滞留型均可入瓶位');
}

/* ===== 4. 幸运药水 ===== */
{
  check(B.ITEMS[B.IT_POTION_LUCK]?.effects?.[0]?.id === 'luck' && B.ITEMS[B.IT_POTION_LUCK].effects[0].seconds === 300, '幸运药水 luck 5:00');
  check(A.SPLASH_OF.get(B.IT_POTION_LUCK) === B.IT_SPLASH_LUCK, '幸运饮用 → 喷溅（创造来源）');
  check(!A.BREW_RECIPES.some(r => r.to === B.IT_POTION_LUCK), '幸运药水本体不可酿造（官方 Java 仅创造/命令；喷溅由火药路径得到）');
  check(A.luckFishingBonus(0) === 1 && A.luckFishingBonus(1) === 2 && A.luckFishingBonus(3) === 4, '幸运每级 +1 钓鱼幸运（1/2/4）');
}

/* ===== 5. 女巫药水掉落 ===== */
{
  const seq = [...Array(10).fill(0.999), 0, 0.3]; // 10 次 add → 无小件；8.5% 命中；池序号 1 = 抗火
  let i = 0;
  const rnd = () => seq[Math.min(i++, seq.length - 1)];
  const drops = A.mobDrops('witch', rnd);
  check(drops.some(d => d.type === B.IT_POTION_FIRE_RES && d.count === 1), '女巫 8.5% 掉抗火药水（池序 1）');
  const none = A.mobDrops('witch', () => 0.999);
  check(!none.some(d => d.type === B.IT_POTION_HEAL || d.type === B.IT_POTION_FIRE_RES), '女巫 8.5% 未命中不掉药水');
  check(A.mobDrops('witch', () => 0.999).some(d => d.type === B.IT_STICK), '女巫掉木棍 0-2（官方掉落池）');
  check(A.mobDrops('witch', () => 0).some(d => d.type === B.IT_POTION_HEAL && d.count === 1), '女巫药水池含治疗（随机端点 0）');
}

/* ===== 6. 缺失状态效果（数值 + 静态接线） ===== */
{
  const s0 = A.saturationRestore(0), s1 = A.saturationRestore(1);
  check(s0.hunger === 1 && s0.saturation === 2, '饱和 I：+1 饥饿 +2 饱和度');
  check(s1.hunger === 2 && s1.saturation === 4, '饱和 II：+2 饥饿 +4 饱和度');
  check(A.healthBoostBonus(0) === 4 && A.healthBoostBonus(2) === 12, '生命提升 +4/级（4/12）');
  check(A.WEAVING_WEB_SPEED_FACTOR === 0.2875 && A.webSpeedFactor(false) === 0.05 && A.webSpeedFactor(true) === 0.2875,
    '盘丝：蛛网减速惩罚 -25%（0.05 → 0.2875）');
  check(A.effectiveHasteAmp(null, true) === 0 && A.effectiveHasteAmp(1, true) === 1 && A.effectiveHasteAmp(null, false) === -1,
    '急迫 × 潮涌能量不叠加（取较高等级）');
  // effects 模块行为（Bundle B；player/savedata 为桩）
  E.clearEffects();
  E.player.hunger = 10; E.player.saturation = 0; E.player.health = 20;
  E.addEffect('saturation', 0, 1);
  check(E.player.hunger === 12 && E.player.saturation === 4, '饱和 II 施加后饥饿 10→12 / 饱和度 0→4（瞬时）');
  E.addEffect('healthBoost', 30, 1);
  check(E.maxHealth() === 28, `生命提升 II 最大生命 28（got ${E.maxHealth()}）`);
  E.player.health = 28;
  E.updateEffects(31);
  check(E.maxHealth() === 20, '生命提升到期后最大生命回落 20');
  check(E.player.health === 20, '到期后当前生命钳制到 20');
  check(E.activeEffects.length === 0, '到期效果出清');
  // 静态接线：HUD 图标 / /effect id / 死亡钩子 / 失明消费
  const hud = readFileSync(path.join(root, 'src', 'survival_hud.ts'), 'utf8');
  for (const id of ['fireres', 'luck', 'blindness', 'darkness', 'saturation', 'healthBoost', 'glowing', 'conduitPower', 'windCharged', 'weaving', 'oozing', 'infested'])
    check(hud.includes(id + ':'), `HUD 效果图标 ${id}`);
  const cmdSrc = readFileSync(path.join(root, 'src', 'commands.ts'), 'utf8');
  for (const id of ['fireres', 'blindness', 'darkness', 'saturation', 'healthBoost', 'glowing', 'luck', 'conduitPower', 'windCharged', 'weaving', 'oozing', 'infested'])
    check(cmdSrc.includes(`'${id}'`), `/effect 支持 ${id}`);
  const surv = readFileSync(path.join(root, 'src', 'survival.ts'), 'utf8');
  check(surv.includes('__mcDeathEffect'), 'survival.die 接死亡效果钩子');
  const fxSrc = readFileSync(path.join(root, 'src', 'fx.ts'), 'utf8');
  check(fxSrc.includes("id === 'weaving'") && fxSrc.includes("id === 'oozing'") && fxSrc.includes("id === 'windCharged'"), 'fx 实现盘丝/渗浆/蓄风死亡效果');
  // 官方 Potion：药水不受饥饿门控（满饥饿仍可饮）——进食门控对 potion* kind 豁免。
  const interSrc = readFileSync(path.join(root, 'src', 'interaction.ts'), 'utf8');
  check(/it\.kind === 'milkBucket' \|\| it\.kind\.startsWith\('potion'\) \|\| player\.hunger < 20/.test(interSrc),
    '药水满饥饿可饮（官方 Potion 不进饥饿门控）');
}

/* ===== 7. 1.21 四药 ===== */
{
  const pairs: Array<[number, number, string, number]> = [
    [B.IT_POTION_WIND_CHARGED, B.IT_SPLASH_WIND_CHARGED, 'windCharged', B.IT_BREEZE_ROD],
    [B.IT_POTION_WEAVING, B.IT_SPLASH_WEAVING, 'weaving', B.COBWEB],
    [B.IT_POTION_OOZING, B.IT_SPLASH_OOZING, 'oozing', B.SLIME_BLOCK],
    [B.IT_POTION_INFESTATION, B.IT_SPLASH_INFESTATION, 'infested', B.STONE],
  ];
  for (const [potion, splash, eff, ing] of pairs) {
    check(B.ITEMS[potion]?.effects?.[0]?.id === eff && B.ITEMS[potion].effects[0].seconds === 180, `1.21 ${eff} 3:00`);
    check(A.brewResultOf(B.IT_POTION_AWKWARD, ing) === potion, `粗制 + 材料 → ${eff}（官方）`);
    check(A.brewResultOf(potion, B.IT_GUNPOWDER) === splash, `${eff} + 火药 → 喷溅`);
    check(A.brewResultOf(potion, B.IT_REDSTONE) === null && A.brewResultOf(potion, B.IT_GLOWSTONE_DUST) === null, `${eff} 无延长/增强（官方）`);
    check(A.BOTTLE_ITEMS.has(potion) && A.BOTTLE_ITEMS.has(splash), `${eff} 饮用/喷溅可入瓶位`);
  }
  check(B.ITEMS[B.IT_BREEZE_ROD]?.name === '旋风棒', '旋风棒物品注册');
}

/* ===== 8. 潮涌核心 ===== */
{
  check(B.CONDUIT === 1330 && B.isConduit(1330), '潮涌核心 ext 1330');
  check(B.BLOCKS[B.CONDUIT]?.name === '潮涌核心' && B.BLOCKS[B.CONDUIT].hard === 3, 'BLOCKS 条目 + 官方硬度 3');
  check(JSON.stringify(B.BLOCKS[B.CONDUIT].tiles) === JSON.stringify([488, 488, 488, 488, 488, 488]), '潮涌核心 tile 488（第6波账本首槽）');
  check(B.isBlockItem(B.CONDUIT) && !B.isItem(B.CONDUIT), '方块物品（无 ITEMS 同号覆盖）');
  check(B.EXT_GRID.has(B.CONDUIT) && B.EXT_SOLID.has(B.CONDUIT) && B.OPAQUE[B.CONDUIT] === 1, 'EXT_GRID + EXT_SOLID + OPAQUE 三表收录');
  check(B.EMISSION[B.CONDUIT] === 15, '官方亮度 15（EMISSION）');
  // 官方合成材料：1 鹦鹉螺壳（钓鱼宝藏）+ 1 海洋之心（海滩带宝箱）；配方本体由 crafting_grid 计数 405 守护
  check(B.ITEMS[B.IT_NAUTILUS_SHELL]?.name === '鹦鹉螺壳' && B.ITEMS[B.IT_HEART_OF_THE_SEA]?.name === '海洋之心', '潮涌核心官方合成材料物品注册');
  check(A.FISHING_TREASURE_WEIGHTS.some((x: [number, number]) => x[0] === B.IT_NAUTILUS_SHELL), '鹦鹉螺壳在钓鱼宝藏池（官方来源）');
  check(readFileSync(path.join(root, 'src', 'chest.ts'), 'utf8').includes('IT_HEART_OF_THE_SEA'), '海洋之心接入海滩带结构宝箱（埋藏宝藏近似）');
  check(A.CONDUIT_FRAME_OFFSETS.length === 42, `三向 5×5 开口方框并集 42 格（got ${A.CONDUIT_FRAME_OFFSETS.length}）`);
  check(new Set(A.CONDUIT_FRAME_OFFSETS.map((p: number[]) => p.join(','))).size === 42, '框架偏移无重复');
  check(!A.CONDUIT_FRAME_OFFSETS.some((p: number[]) => p[0] === 0 && p[1] === 0 && p[2] === 0), '框架不含核心自身');
  check(A.CONDUIT_WATER_OFFSETS.length === 26, '3×3×3 水体壳 26 格');
  check(A.CONDUIT_FRAME_IDS.has(787) && A.CONDUIT_FRAME_IDS.has(788)
    && A.CONDUIT_FRAME_IDS.has(B.PRISMARINE_BRICKS) && A.CONDUIT_FRAME_IDS.has(B.DARK_PRISMARINE), '官方四类框架方块');
  check(!A.CONDUIT_FRAME_IDS.has(B.END_STONE_BRICKS), '末地石砖不是框架方块');
  // 框数 → 半径分级
  check(A.conduitRange(15) === 0 && A.conduitRange(16) === 32 && A.conduitRange(20) === 32
    && A.conduitRange(21) === 48 && A.conduitRange(27) === 48 && A.conduitRange(28) === 64
    && A.conduitRange(35) === 80 && A.conduitRange(42) === 96, '框数→半径 16/21/28/35/42 → 32/48/64/80/96');
  // 假世界：核心 + 26 水 + 全框架
  const world = new Map<string, number>();
  const key = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
  const set = (x: number, y: number, z: number, t: number) => world.set(key(x, y, z), t);
  const scan = (x: number, y: number, z: number) => world.get(key(x, y, z)) ?? 0;
  set(0, 10, 0, B.CONDUIT);
  for (const [dx, dy, dz] of A.CONDUIT_WATER_OFFSETS) set(dx, 10 + dy, dz, B.WATER);
  for (const [dx, dy, dz] of A.CONDUIT_FRAME_OFFSETS) set(dx, 10 + dy, dz, B.PRISMARINE_BRICKS);
  check(A.conduitWaterShellCount(0, 10, 0, scan) === 26, '水体壳计数 26/26');
  check(A.conduitFrameCount(0, 10, 0, scan) === 42, '框架计数 42/42');
  const full = A.conduitStateAt(0, 10, 0, scan);
  check(full && full.frame === 42 && full.range === 96 && A.conduitFullyPowered(full), '完整框架激活：42 格 / 半径 96 / 可电击');
  check(A.conduitBuffAt({ x: 0.5, y: 10, z: 0.5 }, [{ x: 0, y: 10, z: 0 }], scan)?.range === 96, '玩家在范围内获得增益');
  check(A.conduitBuffAt({ x: 200, y: 10, z: 0.5 }, [{ x: 0, y: 10, z: 0 }], scan) === null, '范围外无增益');
  // 部分框架：16 格 → 半径 32；21 格 → 48
  const world16 = new Map(world);
  const scan16 = (x: number, y: number, z: number) => world16.get(key(x, y, z)) ?? 0;
  let removed = 0;
  for (const [dx, dy, dz] of A.CONDUIT_FRAME_OFFSETS) {
    if (removed >= 26) break;
    world16.set(key(dx, 10 + dy, dz), B.AIR); removed++;
  }
  check(A.conduitFrameCount(0, 10, 0, scan16) === 16, '拆 26 框后剩 16 格');
  check(A.conduitStateAt(0, 10, 0, scan16)?.range === 32, '16 框 → 半径 32（激活下限）');
  // 水体缺失：核心不激活
  const dry = new Map(world); dry.set(key(1, 10, 0), B.AIR);
  const scanDry = (x: number, y: number, z: number) => dry.get(key(x, y, z)) ?? 0;
  check(A.conduitStateAt(0, 10, 0, scanDry) === null, '缺水 → 不激活');
  // 核心被挖：登记过期自检
  const gone = new Map(world); gone.set(key(0, 10, 0), B.AIR);
  check(A.conduitStateAt(0, 10, 0, (x: number, y: number, z: number) => gone.get(key(x, y, z)) ?? 0) === null, '核心被破坏 → 登记自检跳过');
  // 15 框 → 仍不激活
  const thin = new Map(world);
  let rm2 = 0;
  for (const [dx, dy, dz] of A.CONDUIT_FRAME_OFFSETS) {
    if (rm2 >= 27) break;
    thin.set(key(dx, 10 + dy, dz), B.AIR); rm2++;
  }
  check(A.conduitStateAt(0, 10, 0, (x: number, y: number, z: number) => thin.get(key(x, y, z)) ?? 0) === null, '15 框 → 未激活（官方下限 16）');
}

console.log(JSON.stringify({ checks, status: 'PASS', recipes: A.BREW_RECIPES.length, splashes: A.SPLASH_OF.size, lingering: B.LINGER_OF_SPLASH.length }));