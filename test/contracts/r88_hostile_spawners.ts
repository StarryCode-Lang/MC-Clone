/* 契约测试：第10波「敌对生物生成与刷怪系统」—— node 直跑：node test/contracts/r88_hostile_spawners.ts
 *
 * 覆盖：
 *   1. 刷怪笼方块注册（ext 2003-2007）：BLOCKS 名称/tile 539/无精准不掉落、EXT_GRID/EXT_SOLID/
 *      OPAQUE_SET 收录、spawnerMobOf/isSpawnerBlock/spawnerIdOfMob 双向映射、dungeonSpawnerId 分档。
 *   2. 采掘：任意镐可采、空手不可采；无精准 blockLoot 为空、精准 silkProbe 掉本体。
 *   3. 刷怪笼登记表：register/notifySpawnerBlock/notifySpawnerEdit/unregisterChunkSpawners 语义。
 *   4. 六种敌对生物数据：MOB_BODY / mobMeleeDamage / mobDrops / mobBaseHealth 来源（entities 源级
 *      断言 MOB_HEALTH）/ mobXp 源级断言；刷怪蛋 1600-1605 注册与双向映射。
 *   5. 骷髅马陷阱 / 恶魂火球 / 幻术师纯规则端点（skeletonTrapTriggers、ghastFireballDeflectVelocity、
 *      GHAST_FIREBALL、ILLUSIONER）。
 *   6. 源码级接线（契约不入 bundle）：entities AI/陷阱/刷怪、fx 火球爆炸反弹/末影螨/虫蚀蠹虫、
 *      explosion 全局钩子、extworldgen 结构刷怪笼、world/mesher 登记与注销、interaction 刷怪蛋配置/
 *      火球反打、creative 创造库、survival_hud 图标、commands /effect、WORLDGEN_VERSION 39 与
 *      parity 基线版本字段。
 *
 * 运行方式：纯 node + rolldown 自打包（REG bundle 走真实 blocks/blocktables/mobrules/mining/
 * spawner_registry；config 由 banner 提供 DOM shim）。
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
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0, innerHTML: '' });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, body: fakeEl(), pointerLockElement: null };
globalThis.performance = globalThis.performance || { now: () => 0 };
`;

const entryPath = path.join(tmpDir, 'r88_hostile_entry.ts');
writeFileSync(entryPath, `
import * as BT from '../../src/blocktables';
import * as B from '../../src/blocks';
import * as MR from '../../src/mobrules';
import * as MIN from '../../src/mining';
import * as SR from '../../src/spawner_registry';
import { WORLDGEN_VERSION } from '../../src/config';
export { BT, B, MR, MIN, SR, WORLDGEN_VERSION };
`);
const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { r88: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'r88_hostile_entry.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }
const { BT, B, MR, MIN, SR } = M;

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const src = (p: string) => readFileSync(path.join(root, 'src', p), 'utf8');

/* ===== 1. 刷怪笼方块注册 ===== */
check(JSON.stringify(BT.SPAWNER_IDS) === JSON.stringify([2003, 2004, 2005, 2006, 2007, 2047, 1011]),
  '刷怪笼 7 型（2003-2007 + R83 烈焰笼 2047 + R92 凋灵骷髅笼 1011；KERNEL_ID_COUNT 2048 内）');
check(BT.SPAWNER === 2003 && BT.SPAWNER_SILVERFISH === 2007 && BT.SPAWNER_BLAZE === 2047, 'SPAWNER/SPAWNER_SILVERFISH/SPAWNER_BLAZE 端点');
for (const [id, mob] of [[BT.SPAWNER, 'zombie'], [BT.SPAWNER_SKELETON, 'skeleton'], [BT.SPAWNER_SPIDER, 'spider'],
  [BT.SPAWNER_CAVE_SPIDER, 'cave_spider'], [BT.SPAWNER_SILVERFISH, 'silverfish'], [BT.SPAWNER_BLAZE, 'blaze'],
  [BT.SPAWNER_WITHER, 'wither_skeleton']] as const) {
  check(BT.spawnerMobOf(id) === mob, `spawnerMobOf(${id}) = ${mob}`);
  check(BT.spawnerIdOfMob(mob) === id, `spawnerIdOfMob(${mob}) = ${id}`);
  check(BT.isSpawnerBlock(id), `isSpawnerBlock(${id})`);
  check(B.BLOCKS[id]?.name === '刷怪笼' && B.BLOCKS[id]?.en === 'Monster Spawner', `BLOCKS[${id}] 名称/英文名`);
  check(B.BLOCKS[id]?.tiles.every((t: number) => t === 539), `BLOCKS[${id}] tile 539 专用笼状面（内容注册修复批由铁栏杆 93 迁出）`);
  check(B.BLOCKS[id]?.drop === 0 && B.BLOCKS[id]?.hard === 5, `BLOCKS[${id}] 无精准不掉落（drop 0）/ 硬度 5`);
  check(BT.EXT_GRID.has(id) && BT.EXT_SOLID.has(id) && BT.OPAQUE_SET.has(id), `EXT_GRID/EXT_SOLID/OPAQUE ${id}`);
}
check(BT.spawnerMobOf(0) === undefined && !BT.isSpawnerBlock(0), '非刷怪笼返回 undefined/false');
check(BT.spawnerIdOfMob('witch') === 0, '不支持的生物类型返回 0（拒绝配置）');
check(BT.dungeonSpawnerId(0, 0, 0.1) === BT.SPAWNER && BT.dungeonSpawnerId(0, 0, 0.5) === BT.SPAWNER_SKELETON
  && BT.dungeonSpawnerId(0, 0, 0.9) === BT.SPAWNER_SPIDER, '地牢刷怪笼三型按哈希三分');
check(B.isBlockItem(BT.SPAWNER) && B.ITEMS[BT.SPAWNER] === undefined, '刷怪笼是方块物品（BLOCKS 有 / ITEMS 无）');

/* ===== 2. 采掘与精准采集 ===== */
check(!MIN.canHarvest(BT.SPAWNER, null), '刷怪笼空手不可采（官方 Pickaxe required）');
check(MIN.canHarvest(BT.SPAWNER, { kind: 'pick', tier: 1 }), '任意镐可采（pick level 1）');
check(MIN.blockLoot(BT.SPAWNER, { kind: 'pick', tier: 1 }).length === 0, '无精准采集不掉落');
const silk = MIN.silkProbe(BT.SPAWNER);
check(silk.length === 1 && silk[0]!.type === BT.SPAWNER && silk[0]!.count === 1, '精准采集掉刷怪笼本体');

/* ===== 3. 登记表语义 ===== */
SR.resetSpawnerRegistry();
check(SR.spawnerCellCount() === 0, '登记表初始为空');
check(SR.registerSpawner(10, 20, 30, BT.SPAWNER), '登记僵尸刷怪笼');
check(SR.spawnerTypeAt(10, 20, 30) === 'zombie' && SR.spawnerCellCount() === 1, '坐标 → 类型查询');
check(SR.spawnerCellsArray().length === 1, '登记集合快照');
SR.registerSpawner(10, 20, 30, BT.SPAWNER_SKELETON); // 同格改型
check(SR.spawnerTypeAt(10, 20, 30) === 'skeleton', '同格改型覆盖（刷怪蛋配置路径）');
SR.notifySpawnerBlock(10, 20, 30, BT.SPAWNER_SKELETON, 0);
check(SR.spawnerTypeAt(10, 20, 30) === undefined && SR.spawnerCellCount() === 0, '破坏方块注销登记');
SR.notifySpawnerEdit(11, 20, 30, BT.SPAWNER_CAVE_SPIDER);
check(SR.spawnerTypeAt(11, 20, 30) === 'cave_spider', 'applyChunkEdits 直写登记');
SR.registerSpawner(40, 5, 50, BT.SPAWNER_SILVERFISH);
SR.unregisterChunkSpawners(2, 3); // 区块 (2,3) = x32-47 / z48-63
check(SR.spawnerTypeAt(40, 5, 50) === undefined, '区块卸载按区间注销');
SR.resetSpawnerRegistry();

/* ===== 4. 六种敌对生物数据 ===== */
for (const [type, wh] of [
  ['elder_guardian', [2, 2]], ['cave_spider', [0.7, 0.5]], ['silverfish', [0.4, 0.3]],
  ['endermite', [0.4, 0.3]], ['illusioner', [0.6, 1.95]], ['giant', [3.6, 12]],
] as const) {
  check(MR.MOB_BODY[type]?.w === wh[0] && MR.MOB_BODY[type]?.h === wh[1], `MOB_BODY.${type} = ${wh.join('×')}`);
}
check(MR.mobMeleeDamage('elder_guardian') === 8 && MR.mobMeleeDamage('cave_spider') === 2
  && MR.mobMeleeDamage('silverfish') === 1 && MR.mobMeleeDamage('endermite') === 2
  && MR.mobMeleeDamage('illusioner') === 5 && MR.mobMeleeDamage('giant') === 50
  && MR.mobMeleeDamage('wither_skeleton') === 8, '六新生物 + 凋灵骷髅普通档近战伤害');
check(MR.mobMeleeDamage('giant', 0) === 26 && MR.mobMeleeDamage('giant', 3) === 75, '巨人分档 26/50/75');
const rnd = () => 0.5;
const dropTypes = (type: string) => MR.mobDrops(type, rnd).map((d: { type: number }) => d.type);
check(dropTypes('wither_skeleton').includes(B.IT_COAL) && dropTypes('wither_skeleton').includes(B.IT_BONE),
  '凋灵骷髅掉煤/骨');
check(dropTypes('elder_guardian').includes(B.IT_COPPER_INGOT) && dropTypes('elder_guardian').includes(B.WET_SPONGE),
  '远古守卫者掉铜锭（海晶碎片近似）+ 湿海绵');
check(dropTypes('cave_spider').includes(B.IT_STRING), '洞穴蜘蛛掉线');
check(dropTypes('silverfish').length === 0 && dropTypes('endermite').length === 0 && dropTypes('giant').length === 0,
  '蠹虫/末影螨/巨人无掉落');
check(dropTypes('skeleton_horseman').includes(B.IT_BONE) && dropTypes('skeleton_horseman').includes(B.IT_ARROW),
  '骷髅骑士掉骨/箭');
const entSrc = src('entities.ts');
for (const [type, hp] of [['elder_guardian', 80], ['cave_spider', 12], ['silverfish', 8], ['endermite', 8],
  ['illusioner', 32], ['giant', 100], ['skeleton_horseman', 15]] as const) {
  check(new RegExp(`${type}: ${hp}`).test(entSrc), `MOB_HEALTH.${type} = ${hp}（entities 源级）`);
}
const xpSrc = src('experience.ts');
check(/elder_guardian'\) return 10/.test(xpSrc) && /giant'\) return 0/.test(xpSrc)
  && /cave_spider.*silverfish.*endermite.*illusioner/.test(xpSrc), 'mobXp：远古守卫者 10 / 巨人 0 / 其余敌对 5（源级）');

/* 刷怪蛋 1600-1605 */
const eggs = [
  [1600, 'elder_guardian'], [1601, 'cave_spider'], [1602, 'silverfish'],
  [1603, 'endermite'], [1604, 'illusioner'], [1605, 'giant'],
] as const;
for (const [id, mob] of eggs) {
  check(B.ITEMS[id]?.kind === 'spawnEgg', `ITEMS[${id}] 刷怪蛋注册`);
  check(B.spawnEggMob(id) === mob, `spawnEggMob(${id}) = ${mob}`);
  check(B.SPAWN_EGG_OF_MOB.get(mob) === id, `SPAWN_EGG_OF_MOB[${mob}] = ${id}`);
}

/* ===== 5. 纯规则端点 ===== */
check(MR.skeletonTrapTriggers(10) && !MR.skeletonTrapTriggers(10.01) && !MR.skeletonTrapTriggers(NaN),
  '骷髅马陷阱 10 格触发阈值');
check(MR.SKELETON_TRAP.horsemen === 4 && MR.SKELETON_TRAP.spawnChance > 0, '骷髅马陷阱 4 骑士 / 雷暴生成概率');
const dv = MR.ghastFireballDeflectVelocity(0, 0, -2);
check(Math.abs(Math.hypot(dv.vx, dv.vy, dv.vz) - MR.GHAST_FIREBALL.deflectSpeed) < 1e-9 && dv.vz < 0,
  '火球反弹速度单位化 × deflectSpeed');
check(MR.GHAST_FIREBALL.power === 1 && MR.GHAST_FIREBALL.explosionDamage.join(',') === '3,5,7',
  '火球爆炸威力 1 / 伤害 3-5-7');
check(MR.ILLUSIONER.cloneCount === 2 && MR.ILLUSIONER.blindSeconds === 5 && MR.ILLUSIONER.blindCooldown === 10,
  '幻术师失明 5s / 冷却 10s / 2 镜像');

/* ===== 6. 源码级接线 ===== */
const fxSrc = src('fx.ts');
check(fxSrc.includes("'fireball'") && fxSrc.includes('deflectFireballsNear') && fxSrc.includes('__mcFireballExplode'),
  'fx：fireball 弹型/反弹/爆炸钩子');
check(fxSrc.includes('spawnEndermiteAt') && fxSrc.includes("id === 'infested'"), 'fx：末影珍珠 5% 末影螨 + 虫蚀蠹虫');
const expSrc = src('explosion.ts');
check(expSrc.includes('__mcFireballExplode') && expSrc.includes('GHAST_FIREBALL.power'), 'explosion：火球爆炸全局钩子');
const extSrc = src('extworldgen.ts');
check(extSrc.includes('stampStructureSpawners') && extSrc.includes('SPAWNER_CAVE_SPIDER') && extSrc.includes('SPAWNER_SILVERFISH'),
  'extworldgen：地牢/矿井/要塞结构刷怪笼自然放置');
check(extSrc.includes('registerSpawner'), 'extworldgen：自然放置同步登记表');
const worldSrc = src('world.ts');
check(worldSrc.includes('notifySpawnerBlock') && worldSrc.includes('notifySpawnerEdit'), 'world：setBlock/编辑回放登记');
check(src('mesher.ts').includes('unregisterChunkSpawners'), 'mesher：区块数据释放/卸载注销');
const intSrc = src('interaction.ts');
check(intSrc.includes('isSpawnerBlock(target.b)') && intSrc.includes('spawnerIdOfMob'), 'interaction：刷怪蛋配置刷怪笼');
check(intSrc.includes('deflectFireballsNear'), 'interaction：近战反打火球');
check(entSrc.includes("m.type === 'skeleton_horseman'") && entSrc.includes('skeletonTrapTriggers')
  && entSrc.includes("'skeleton_horseman'"), 'entities：骷髅马陷阱触发/骷髅骑士生成与 AI');
check(entSrc.includes("addEffect('wither', 10, 0)") && entSrc.includes("addEffect('poison', 7, 0)")
  && entSrc.includes("addEffect('mining_fatigue', 300, 2)"), 'entities：凋灵/洞穴蜘蛛毒/挖掘疲劳命中效果');
check(entSrc.includes("spawnProj('fireball'"), 'entities：恶魂改射 fireball 弹型');
check(entSrc.includes("m.type === 'illusioner'") && entSrc.includes('clone.decoy = true'), 'entities：幻术师失明/镜像分身 AI');
check(entSrc.includes("m.type === 'giant'") && entSrc.includes("m.type === 'giant' || m.decoy || m.trap"),
  'entities：巨人/镜像/陷阱待触发静止分支');
check(src('creative.ts').includes('SPAWNER') && src('creative.ts').includes('IT_SPAWN_EGG_ELDER_GUARDIAN'),
  'creative：刷怪笼 + 六枚刷怪蛋');
const modelSrc = src('mob_models.ts');
for (const type of ['elder_guardian', 'silverfish', 'endermite', 'giant', 'skeleton_horseman', 'cave_spider', 'illusioner']) {
  check(modelSrc.includes(`type === '${type}'`) || modelSrc.includes(`${type}: { base:`), `mob_models：${type} 模型/变体`);
}
check(src('blocks.ts').includes('for (const id of SPAWNER_IDS) BLOCKS[id]'), 'blocks：刷怪笼 BLOCKS 注册');
check(src('survival_hud.ts').includes('mining_fatigue'), 'survival_hud：挖掘疲劳图标');
check(src('commands.ts').includes("'mining_fatigue'") && src('commands.ts').includes("'elder_guardian'"),
  'commands：/effect mining_fatigue + /summon 新敌对生物入口');
check(M.WORLDGEN_VERSION === 39, 'WORLDGEN_VERSION = 39（结构刷怪笼可观察输出改变）');
const baseline = JSON.parse(readFileSync(path.join(root, 'tools/parity_baseline.json'), 'utf8'));
check(baseline.worldgenVersion === 39, 'parity 基线 worldgenVersion 字段单独更新为 39（第12波末地 + 第15波紫水晶晶洞）');

console.log(JSON.stringify({ checks, status: 'PASS', spawners: B.SPAWNER_IDS, eggs: eggs.map(e => e[0]) }));