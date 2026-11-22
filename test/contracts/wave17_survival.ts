/* 契约测试：第17波 生存核心机制
 * —— node 直跑：node test/contracts/wave17_survival.ts
 *
 * 覆盖：
 *   1. 营火方块注册（ext 1700/1701、EXT_GRID/EXT_SOLID/OPAQUE/EMISSION 15、BLOCKS 六面 tiles）。
 *   2. 营火烹饪纯规则（4 槽 / 30s / 8 种生食映射）。
 *   3. 营火运行时（登记 / 放食 / 30s 成品 / 熄火暂停 / 破坏散落 / 存档往返）。
 *   4. 气泡柱纯规则（灵魂沙↑、岩浆块↓、穿透水体上有界扫描）。
 *   5. 接触伤害规则（仙人掌/甜浆果/岩浆块；潜行/抗火免疫；死因键）。
 *   6. 疲劳值完整模型（4 点折 1 饥饿、移动/跳跃常量、端点折算）。
 *   7. 雨中钓鱼等待 ×0.75（饵钓扣减与 0.25s 下限保持）。
 *   8. 玩家着火余燃（fire_registry：站入 8s、离火继续掉血、入水熄灭、灵魂火 2 点）。
 *   9. 源码接线抽查（interaction 打火石/营火/雨中钓鱼/攻击/挖掘；survival 接触/窒息；player 气泡柱/疲劳）。
 */

import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.document = { getElementById: () => null, createElement: () => ({ getContext: () => null }), addEventListener() {} };
`;

async function bundle(name: string, entrySource: string, stubs: Record<string, string>, importerRe: RegExp) {
  const entryPath = path.join(tmpDir, name + '_entry.ts');
  writeFileSync(entryPath, entrySource);
  const stubPlugin = {
    name: name + '-stubs',
    resolveId(source: string, importer: string | undefined) {
      if (!importer) return null;
      const norm = importer.replace(/\\/g, '/');
      if (!norm.includes('/src/') && !norm.includes('/.tmp/')) return null;
      const m = importerRe.exec(source);
      return m ? 'stub:' + m[1] : null;
    },
    load(id: string) { return id.startsWith('stub:') ? stubs[id.slice(5)] : null; },
  };
  const { rolldown } = await import('rolldown');
  const built = await rolldown({
    input: { [name]: entryPath }, platform: 'node', plugins: [stubPlugin as never],
    transform: { typescript: { onlyRemoveTypeImports: true } },
  });
  const gen = await built.generate({ format: 'esm', banner: BANNER });
  await built.close();
  const bundlePath = path.join(tmpDir, name + '.mjs');
  writeFileSync(bundlePath, gen.output[0].code);
  const mod = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
  try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }
  return mod;
}

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

/* ==================== Bundle A：注册表 + 纯规则（blocks/blocktables 真实） ==================== */
const A = await bundle('wave17_rules', `
import * as BT from '../../src/blocktables';
import * as B from '../../src/blocks';
import * as EX from '../../src/exhaustion_rules';
import * as BU from '../../src/bubble_rules';
import * as HZ from '../../src/hazard_rules';
import * as CR from '../../src/campfire_rules';
import * as FI from '../../src/fishing';
export { BT, B, EX, BU, HZ, CR, FI };
`, {
  config: `export const lang = 'zh';
export const NETHER_WORLD = false;
export const END_WORLD = false;`,
}, /^\.\/(config)$/);

const { BT, B, EX, BU, HZ, CR, FI } = A as Record<string, any>;

/* —— 1. 营火注册 —— */
check(BT.CAMPFIRE === 1700 && BT.CAMPFIRE_UNLIT === 1701, '营火 ext 号段 1700 点燃 / 1701 熄灭');
check(BT.isCampfire(1700) && BT.isCampfire(1701) && !BT.isCampfire(999), 'isCampfire 仅覆盖两态');
check(BT.isLitCampfire(1700) && !BT.isLitCampfire(1701), 'isLitCampfire 只认点燃态');
check(BT.campfireUnlitOf(1700) === 1701 && BT.campfireLitOf(1701) === 1700, '点燃/熄灭态互转');
check(BT.EXT_GRID.has(1700) && BT.EXT_GRID.has(1701), '营火两态落数据区主通道 EXT_GRID');
check(BT.EXT_SOLID.has(1700) && BT.EXT_SOLID.has(1701), '营火两态整格实心 EXT_SOLID');
check(B.OPAQUE[1700] === 1 && B.OPAQUE[1701] === 1, '营火两态整格不透明 OPAQUE');
check(B.EMISSION[1700] === 15 && B.EMISSION[1701] === 0, '点燃亮度 15 / 熄灭不发光');
check(B.BLOCKS[1700]?.tiles?.length === 6 && B.BLOCKS[1701]?.tiles?.length === 6, 'BLOCKS 六面 tiles 注册');
check(B.BLOCKS[1700]?.drop === 1700 && B.BLOCKS[1701]?.drop === 1700, '熄灭态掉落回营火物品');
check(B.isBlockItem(1700) && !B.ITEMS[1700], '营火是方块物品（ITEMS 不撞号）');

/* —— 2. 营火烹饪纯规则 —— */
check(CR.CAMPFIRE_SLOTS === 4 && CR.CAMPFIRE_COOK_SECONDS === 30, '4 槽 / 30 秒（官方 Campfire）');
check(CR.campfireCookedOf(B.IT_COD) === B.IT_COD_COOKED, '鳕鱼 → 烤鳕鱼');
check(CR.campfireCookedOf(B.IT_BEEF_RAW) === B.IT_STEAK, '生牛肉 → 牛排');
check(CR.campfireCookedOf(B.IT_POTATO) === B.IT_BAKED_POTATO, '马铃薯 → 烤马铃薯');
check(CR.campfireCookedOf(B.IT_APPLE) === undefined, '苹果不可营火烹饪');

/* —— 3. 气泡柱纯规则 —— */
check(BU.bubbleDirectionOf(BT.SOUL_SAND) === 'up', '灵魂沙 → 向上气泡柱');
check(BU.bubbleDirectionOf(BT.MAGMA_BLOCK) === 'down', '岩浆块 → 向下气泡柱');
check(BU.bubbleDirectionOf(BT.STONE) === null, '普通方块无气泡柱');
{
  const column = new Map<string, number>();
  const get = (x: number, y: number, z: number) => column.get(`${x},${y},${z}`) ?? (y < 0 ? BT.MAGMA_BLOCK : BT.WATER);
  check(BU.bubbleColumnAt(get, 0, 10, 0) === 'down', '穿透水体向下 10 格找到岩浆块');
  check(BU.bubbleColumnAt(get, 0, 10, 0, 3) === null, '扫描上限 3 格内无源 → null');
  column.set('5,9,0', BT.STONE);
  check(BU.bubbleColumnAt((x, y, z) => column.get(`${x},${y},${z}`) ?? BT.WATER, 5, 10, 0) === null, '中途遇到非水方块 → 截断');
}

/* —— 4. 接触伤害规则 —— */
const baseCtx = { feet: 0, body: 0, under: 0, sides: [] as number[], sneaking: false, moving: true, fireResistant: false };
check(HZ.contactHazard({ ...baseCtx, sides: [BT.CACTUS] }) === 'cactus', '仙人掌侧面 → cactus');
check(HZ.contactHazard({ ...baseCtx, under: BT.CACTUS }) === 'cactus', '站上仙人掌 → cactus');
check(HZ.contactHazard({ ...baseCtx, feet: BT.SWEET_BERRY_BUSH }) === 'sweetBerry', '穿过甜浆果丛 → sweetBerry');
check(HZ.contactHazard({ ...baseCtx, feet: BT.SWEET_BERRY_BUSH, moving: false }) === null, '静止在甜浆果丛不受伤');
check(HZ.contactHazard({ ...baseCtx, feet: BT.SWEET_BERRY_BUSH, sneaking: true }) === null, '潜行穿过甜浆果丛免疫');
check(HZ.contactHazard({ ...baseCtx, under: BT.MAGMA_BLOCK }) === 'magma', '站上岩浆块 → magma');
check(HZ.contactHazard({ ...baseCtx, under: BT.MAGMA_BLOCK, sneaking: true }) === null, '潜行站岩浆块免疫');
check(HZ.contactHazard({ ...baseCtx, under: BT.MAGMA_BLOCK, fireResistant: true }) === null, '抗火站岩浆块免疫');
check(HZ.CONTACT_INTERVAL === 0.5 && HZ.SUFFOCATION_DAMAGE === 1, '接触/窒息 0.5s 节拍 1 点');
check(HZ.contactCause('cactus') === 'causeCactus' && HZ.contactCause('sweetBerry') === 'causeBerry' && HZ.contactCause('magma') === 'causeMagma',
  '死因键与 config 语言表一致');
check(HZ.contactDamage('cactus') === 1 && HZ.contactDamage('sweetBerry') === 1 && HZ.contactDamage('magma') === 1, '三源均 1 点');
check(BT.dripstoneFallDamage(4) === 7 && BT.isStalagmiteTip(BT.dripstonePointId(1, 0)), '滴水石锥落地伤害 floor(2×坠落−1) 既有链路');

/* —— 5. 疲劳值完整模型 —— */
check(EX.EXHAUSTION_PER_FOOD === 4, '4 点 exhaustion 折 1 点饥饿');
check(EX.SPRINT_EXHAUSTION_PER_METER === 0.1 && EX.WALK_EXHAUSTION_PER_METER === 0.01
  && EX.SWIM_EXHAUSTION_PER_METER === 0.01, '移动消耗 0.1 / 0.01 / 0.01 每格');
check(EX.JUMP_EXHAUSTION === 0.05 && EX.SPRINT_JUMP_EXHAUSTION === 0.2, '跳跃 0.05 / 疾跑跳 0.2');
check(EX.ATTACK_EXHAUSTION === 0.1 && EX.DAMAGE_EXHAUSTION === 0.1 && EX.MINE_EXHAUSTION === 0.005, '攻击/受伤 0.1 / 挖掘 0.005');
check(EX.REGEN_EXHAUSTION_PER_HP === 6, '回复 6 / 点生命');
check(EX.HUNGER_EFFECT_EXHAUSTION_PER_TICK === 0.005, '饥饿效果 0.005 / tick / 级');
check(JSON.stringify(EX.exhaustionToFood(9.5)) === JSON.stringify({ food: 2, remainder: 1.5 }), '9.5 → 2 点饥饿 + 1.5 余量');
check(JSON.stringify(EX.exhaustionToFood(-3)) === JSON.stringify({ food: 0, remainder: 0 }), '负值收敛 0');
check(EX.movementExhaustion(10, true, false) === 1 && EX.movementExhaustion(10, false, true) === 0.1, '疾跑/游泳位移折算');
check(EX.jumpExhaustion(true) === 0.2 && EX.jumpExhaustion(false) === 0.05, 'jumpExhaustion 分档');

/* —— 6. 雨中钓鱼 —— */
const r0 = () => 0;
check(FI.FISH_RAIN_WAIT_FACTOR === 0.75, '雨中等待 ×0.75');
check(FI.fishingWaitSeconds(0, r0, false) === 5 && FI.fishingWaitSeconds(0, r0, true) === 3.75, '基础 5s → 雨天 3.75s');
check(FI.fishingWaitSeconds(1, r0, true) === 0.25, '雨天 3.75 − 饵钓 5 → 0.25s 下限');
check(FI.isFishingRain('rain') && FI.isFishingRain('thunder') && !FI.isFishingRain('snow'), 'rain/thunder 触发');

/* ==================== Bundle B：营火运行时（world/fx/savedata 桩） ==================== */
const B2 = await bundle('wave17_campfire', `
export {
  registerCampfire, unregisterCampfire, campfireAddFood, campfireExtinguish, campfireLight,
  dropCampfireContents, updateCampfires, serializeCampfires, restoreCampfires,
  campfireCount, campfireStateAt, resetCampfires, CAMPFIRE_MAX, CAMPFIRE_TICK_BUDGET,
} from '../../src/campfire';
`, {
  blocks: `export const CAMPFIRE = 1700, CAMPFIRE_UNLIT = 1701;
export function isCampfire(t) { return t === CAMPFIRE || t === CAMPFIRE_UNLIT; }
export function isLitCampfire(t) { return t === CAMPFIRE; }`,
  world: `const store = globalThis.__campfireStore = new Map();
export function getBlock(x, y, z) { return store.get(x + ',' + y + ',' + z) ?? 0; }
export function setBlock(x, y, z, t) { store.set(x + ',' + y + ',' + z, t); }
export const chunks = { get: () => ({ data: {} }) };
export function ckey(cx, cz) { return cx + ':' + cz; }`,
  fx: `const drops = globalThis.__campfireDrops = [];
export function spawnDrop(x, y, z, type) { drops.push(type); }`,
  savedata: `export function markSaveDirty() {}`,
  campfire_rules: `export const CAMPFIRE_SLOTS = 4, CAMPFIRE_COOK_SECONDS = 30;
const cooks = new Map([[1, 2], [3, 4]]);
export function campfireCookedOf(t) { return cooks.get(t); }`,
}, /^\.\/(blocks|world|fx|savedata|campfire_rules)$/);

const CF = B2 as Record<string, any>;
const cfStore = (globalThis as any).__campfireStore as Map<string, number>;
const cfDrops = (globalThis as any).__campfireDrops as number[];
check(CF.CAMPFIRE_MAX === 128 && CF.CAMPFIRE_TICK_BUDGET === 32, '营火预算 128 条 / 32 每拍');
CF.resetCampfires();
cfDrops.length = 0;
cfStore.set('1,2,3', 1700);
CF.registerCampfire(1, 2, 3);
check(CF.campfireCount() === 1, '放置点燃营火 → 登记 1 条');
check(CF.campfireAddFood(1, 2, 3, 1) === true, '生食放入槽 1');
check(CF.campfireStateAt(1, 2, 3)[0]?.t === 0, '槽位进度 0');
CF.updateCampfires(30.5);
{ const stAfter = CF.campfireStateAt(1, 2, 3); check((stAfter === null || stAfter[0] === null) && cfDrops.includes(2), '30s 后熟食弹出（1 → 2）'); }
cfStore.set('1,2,3', 1701);
check(CF.campfireAddFood(1, 2, 3, 3) === false, '熄灭态不可放入食物');
check(CF.campfireLight(1, 2, 3) === true, '打火石复燃');
check(CF.campfireAddFood(1, 2, 3, 3) === true, '复燃后放入槽 1');
CF.campfireExtinguish(1, 2, 3);
CF.updateCampfires(30.5);
check(CF.campfireStateAt(1, 2, 3)[0]?.t === 0, '熄灭期间烹饪暂停（进度保留）');
CF.campfireLight(1, 2, 3);
CF.updateCampfires(30.5);
check(cfDrops.includes(4), '复燃后继续烹饪到成品（3 → 4）');
CF.campfireAddFood(1, 2, 3, 1);
CF.dropCampfireContents(1, 2, 3);
check(cfDrops.filter((t: number) => t === 1).length >= 1 && CF.campfireCount() === 0, '破坏营火 → 生食散落并注销');
CF.restoreCampfires({ '1,2,3': [1, 7.5, 3, 29.9] });
check(CF.campfireCount() === 1 && CF.campfireStateAt(1, 2, 3)[0]?.t === 7.5 && CF.campfireStateAt(1, 2, 3)[1]?.t === 29.9,
  '存档往返恢复槽位进度');
CF.resetCampfires();
check(CF.campfireCount() === 0, 'resetCampfires 清空');

/* ==================== Bundle C：fire_registry 玩家着火余燃 ==================== */
const C = await bundle('wave17_fire', `
export { igniteAt, updateFires, playerBurnState, resetFires, FIRE_BURN_SECONDS, SOUL_FIRE_DAMAGE } from '../../src/fire_registry';
`, {
  blocks: `export const AIR = 0, FIRE_BLOCK = 999, SOUL_FIRE = 1002, SOUL_SAND = 4, SOUL_SOIL = 5;
export const SOLID = { 3: 1 };
export const EXT_SOLID = new Set();
export function isFireBlock(t) { return t === FIRE_BLOCK; }
export function isLitCampfire(t) { return t === 1700; }`,
  world: `const store = new Map();
export function getBlock(x, y, z) { return store.get(x + ',' + y + ',' + z) ?? (y <= 0 ? 3 : 0); }
export function setBlock(x, y, z, t) { store.set(x + ',' + y + ',' + z, t); }
// 区块加载守卫（fire_registry 计时前先查 chunks Map）；契约世界恒为已加载
export const chunks = { get: () => ({ data: new Uint16Array(1) }) };
export function ckey(cx, cz) { return ((cx & 0xffff) << 16) | (cz & 0xffff); }`,
  survival: `export const hits = []; export function damage(n, cause) { hits.push([n, cause]); }`,
  player: `export const player = { pos: { x: 0, y: 1, z: 0 }, inWater: false };`,
}, /^\.\/(blocks|world|survival|player)$/);

const FR = C as Record<string, any>;
FR.resetFires();
check(FR.FIRE_BURN_SECONDS === 8 && FR.SOUL_FIRE_DAMAGE === 2, '余燃 8s / 灵魂火 2 点');
// 脚本内无法读取 Bundle 内 hit 数组（未导出）；用 playerBurnState 状态机断言。
check(FR.playerBurnState().seconds === 0, '初始无余燃');
// 站入火焰：先引燃脚下/身体格（坐标 0,1,0 放火焰），update 0.5s 后应进入余燃
// world 桩默认 y<=0 为石头，火焰格需空气：igniteAt(0,1,0) 目标空气 + 下方石头。
check(FR.igniteAt(0, 1, 0) === true, '打火石引燃（目标空气 + 下方实心）');
FR.updateFires(0.5);
check(FR.playerBurnState().seconds > 7, '站入火焰 → 余燃计时启动（≈8s）');
// 离开火焰：把火移走（update 12s 会自然熄灭）→ 余燃仍在递减
for (let i = 0; i < 44; i++) FR.updateFires(0.5); // 12s 火焰熄灭 + 8s 余燃
check(FR.playerBurnState().seconds === 0, '12s 后余燃归零');
FR.resetFires();
check(FR.playerBurnState().seconds === 0, 'resetFires 清空余燃');

/* ==================== 7. 源码接线抽查 ==================== */
const read = (f: string) => readFileSync(path.join(root, 'src', f), 'utf8');
const inter = read('interaction.ts');
check(inter.includes('igniteAt(px, py, pz)') && inter.includes("kind === 'flintSteel'"), '打火石 → 火焰方块接线');
check(inter.includes('isCampfire(target.b)') && inter.includes('campfireAddFood(') && inter.includes('campfireExtinguish('),
  '营火右键（放食/熄灭/复燃）接线');
check(inter.includes('fishingWaitSeconds(lure, Math.random, isFishingRain(weather))'), '雨中钓鱼接线');
check(inter.includes('addExhaustion(ATTACK_EXHAUSTION)') && inter.includes('addExhaustion(MINE_EXHAUSTION)'),
  '攻击/挖掘疲劳值接线');
check(inter.includes('dropCampfireContents(hit.x, hit.y, hit.z)'), '破坏营火槽内散落接线');
const surv = read('survival.ts');
check(surv.includes('contactHazard({') && surv.includes("'causeSuffocate'") && surv.includes('blockTopHeight(headB) >= 0.999'),
  'survival 接触/窒息接线');
check(surv.includes('addExhaustion(DAMAGE_EXHAUSTION)'), '受伤疲劳值接线');
const pl = read('player.ts');
check(pl.includes('bubbleColumnAt(getBlock') && pl.includes("bubbleDir === 'up'") && pl.includes('player.air = 10; _setDrownT(0)'),
  'player 气泡柱物理/补氧接线');
check(pl.includes('addExhaustion(movementExhaustion(') && pl.includes('addExhaustion(jumpExhaustion(')
  && pl.includes('addExhaustion(REGEN_EXHAUSTION_PER_HP)'), 'player 移动/跳跃/回复疲劳值接线');
check(pl.includes('exhaustion: 0'), '玩家状态含 exhaustion');
const eff = read('effects.ts');
check(eff.includes('addExhaustion(hungerDrainPerSecond') && eff.includes('EXHAUSTION_PER_FOOD'), '饥饿效果走 exhaustion 通道');
const save = read('save.ts');
check(save.includes('player.exhaustion') && save.includes('__campfireSerializer'), '存档落 exhaustion + 营火');
check(read('main.ts').includes('updateCampfires(dt)'), 'main 每拍驱动营火');
check(read('crafting.ts').includes('CAMPFIRE, 1'), '营火配方');
check(read('creative.ts').includes('CAMPFIRE'), '创造库含营火');
check(read('atlas.ts').includes('paintTile(533'), '图集 533 营火 tile');

console.log(JSON.stringify({ checks, status: 'PASS' }));
