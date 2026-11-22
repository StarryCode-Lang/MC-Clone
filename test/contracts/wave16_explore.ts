/* 契约测试：第16波「探索结构、群系体系与气候环境」
 * —— node 直跑：node test/contracts/wave16_explore.ts
 *
 * 覆盖：
 *   1. 主世界群系扩展：overworldBiomeAt 确定性 / 值域 / 与基础 biomeAt 的兼容映射；
 *      overworldBiomeKeyAt 双语键；cherryZone 与樱花树林一致。
 *   2. 村庄群系变体：villageCenter.variant ∈ 0..4 且自然世界至少出现两种材料族；
 *      奇观世界群系中心门控保持不变（variant 仍为 0）。
 *   3. 探索结构四类：camp / oceanRuin / trailRuins / trialChamber 中心函数确定性、
 *      自然世界可达、奇观世界一律 null；trialChamberVaultAt 只命中宝库房间。
 *   4. 方块/物品注册：996-999 段 4 块（BLOCKS/EXT_GRID/OPAQUE/EMISSION/FLAGS/isPlant）；
 *      可疑沙砾实心、细雪/火焰非实心；图集槽 529-532；物品 1590-1595 段。
 *   5. 重锤规则：maceSmashBonus 分段端点 + 致密缩放；破甲系数；风爆半径/初速；
 *      ENCHANTS 三条新附魔 + mace kind + 互斥组。
 *   6. 考古：战利品确定性 / 3 步刷净 / 进度登记清零。
 *   7. 群系探索成就：6 条群系成就 + 全收集「群系环游」。
 *   8. 静态接线守卫：crafting/creative/atlas 源码含新内容；WORLDGEN_VERSION=38。
 */

import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'wave16_entry.ts');
writeFileSync(entryPath, `
export {
  biomeAt, overworldBiomeAt, overworldBiomeKeyAt, overworldBiomeNameAt, cherryZone,
  villageCenter, campCenter, oceanRuinCenter, trailRuinsCenter, trialChamberCenter, trialChamberVaultAt,
  setWorldGenContext, VILLAGE_VARIANT_INDEX,
} from '../../src/worldgen';
export {
  BLOCKS, ITEMS, OPAQUE, EXT_SOLID, EMISSION, isPlant, isPowderSnow, isSuspiciousBlock,
  suspiciousRevealedAs, isFireBlock, POWDER_SNOW, SUSPICIOUS_SAND, SUSPICIOUS_GRAVEL, FIRE_BLOCK,
  POWDER_FREEZE_DELAY, POWDER_FREEZE_INTERVAL, VOID_DAMAGE, VOID_INTERVAL, VOID_Y,
  IT_BRUSH, IT_MACE, IT_OCEAN_EXPLORER_MAP, IT_WOODLAND_EXPLORER_MAP, IT_HEAVY_CORE, IT_POTTERY_SHERD,
} from '../../src/blocks';
export { EXT_GRID, EXT_GRID_IDS, FLAGS, isExtGridBlock, W16_GRID_IDS, W16_SOLID_IDS, KERNEL_ID_COUNT } from '../../src/blocktables';
export { ENCHANTS, ENCH_DENSITY, ENCH_BREACH, ENCH_WIND_BURST, enchantabilityOf, enchantsConflict } from '../../src/enchants';
export { maceSmashBonus, maceBreachArmorFactor, windBurstRadius, windBurstLaunch, MACE_SMASH_MIN_FALL } from '../../src/mace_rules';
export { brushOnce, brushProgressAt, archaeologyLootAt, resetArchaeology, brushProgressCount, BRUSH_STEPS } from '../../src/archaeology';
export { ACHIEVEMENTS, achvBiome, resetAchievements, unlocked } from '../../src/achievements';
export { WORLDGEN_VERSION } from '../../src/config';
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
const fakeCtx = { fillStyle: '', drawImage() {}, clearRect() {}, fillRect() {} };
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => fakeCtx, width: 0, height: 0, textContent: '', title: '', parentNode: null });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null };
`;

const STUB_SOURCE: Record<string, string> = {
  render: 'export const scene = { add() {}, remove() {} };\nexport const camera = { position: { x: 0, y: 1.62, z: 0 } };',
  world: 'export const chunks = new Map();\nexport function getBlock() { return 0; }\nexport function setBlock() {}\nexport function ckey() { return ""; }\nexport const ckeyDecode = () => [0, 0];\nexport function getChunk() { return null; }',
  lighting: 'export function getLightRaw() { return 0; }',
  fx: 'export function burst() {}\nexport function emitSmoke() {}\nexport function spawnArrow() {}\nexport function spawnDrop() {}\nexport function spawnProj() {}\nexport function spawnParticles() {}',
  audio: 'export function playNoise() {}\nexport function playTone() {}\nexport function sndHurt() {}\nexport function sndMobAt() {}\nexport function sndClick() {}\nexport function sndLand() {}\nexport function sndSplash() {}\nexport function sndStep() {}',
  input: 'export function _setMouseL() {}\nexport function _setMouseR() {}\nexport function lockPointer() {}\nexport function releaseGameInput() {}\nexport const sprintLatch = false;',
  interaction: 'export let target = null;\nexport function camDir() { return { x: 0, y: 0, z: 1 }; }',
  inventory: 'export const selIdx = 0;\nexport const slots = [];\nexport function updateHotbar() {}\nexport function updateHeld() {}\nexport function addItem() { return true; }',
  creative: 'export function showToast() {}\nexport function makePixIcon() { return { width: 16, height: 14 }; }',
  weather: 'export const weather = ["clear"];\nexport const wCur = { rain: 0, snow: 0 };',
  crops: 'export function trampleFarmland() {}\nexport function berryStageOf() { return 0; }',
  menus: 'export function heldItem() { return null; }',
  atlas: 'export const atlasTex = {};',
  mesher_materials: 'export const matFurniture = {};',
  savedata: 'export function markSaveDirty() {}',
};
const leafStubs = {
  name: 'wave16-contracts-leaf-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/')) return null;
    const m = /^\.\/(render|world|lighting|fx|audio|input|interaction|inventory|creative|weather|crops|menus|atlas|mesher_materials|savedata)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) { return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null; },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { wave16: entryPath },
  platform: 'node',
  plugins: [leafStubs as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'wave16.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

/* ===== 1. 主世界群系扩展 ===== */
{
  const allowed = new Set(['plains', 'snow', 'swamp', 'jungle', 'meadow', 'taiga', 'savanna', 'badlands', 'cherry_grove', 'bamboo_jungle', 'desert', 'nether', 'end']);
  let seen = new Set<string>();
  for (let i = 0; i < 400; i++) {
    const x = i * 137 - 20000, z = i * 91 + 4000;
    const b = M.overworldBiomeAt(x, z);
    check(allowed.has(b), `overworldBiomeAt 值域 ${b}`);
    check(b === M.overworldBiomeAt(x, z), 'overworldBiomeAt 确定性（同坐标重放一致）');
    seen.add(b);
    const base = M.biomeAt(x, z);
    if (base === 'snow') check(b === 'snow' || b === 'taiga', '雪原基础群系 → snow/taiga');
    if (base === 'jungle') check(b === 'jungle' || b === 'bamboo_jungle', '丛林基础群系 → jungle/bamboo_jungle');
    if (base === 'swamp') check(b === 'swamp', '沼泽基础群系 → swamp');
    if (base === 'plains') check(b !== 'snow' && b !== 'taiga' && b !== 'jungle', '平原基础群系 → 平原子群系');
    check(typeof M.overworldBiomeKeyAt(x, z) === 'string' && M.overworldBiomeKeyAt(x, z).startsWith('b'), '群系键 b*');
    check(typeof M.overworldBiomeNameAt(x, z) === 'string' && M.overworldBiomeNameAt(x, z).length > 0, '群系中文名非空');
  }
  check(seen.size >= 5, `采样覆盖 ≥5 个群系（got ${seen.size}: ${[...seen].join(',')}）`);
  // 樱花树林：cherryZone 与 overworldBiomeAt 的 cherry_grove 必须同源
  let cherrySamples = 0;
  for (let x = -5000; x <= 5000 && cherrySamples < 20; x += 97) for (let z = -5000; z <= 5000 && cherrySamples < 20; z += 97) {
    if (M.cherryZone(x, z) && M.biomeAt(x, z) === 'plains') {
      cherrySamples++;
      check(M.overworldBiomeAt(x, z) === 'cherry_grove', '平原地带 cherryZone → cherry_grove');
    }
  }
  check(cherrySamples > 0, '采样中存在平原樱花树林带');
}

/* ===== 2. 村庄群系变体 ===== */
{
  M.setWorldGenContext(1337, false);
  const variants = new Set<number>();
  let villages = 0;
  for (let rz = 0; rz < 80; rz++) for (let rx = 0; rx < 80; rx++) {
    const v = M.villageCenter(rx, rz);
    if (!v) continue;
    villages++;
    variants.add(v.variant);
    check(Number.isInteger(v.variant) && v.variant >= 0 && v.variant <= 4, `村庄 variant 0..4（got ${v.variant}）`);
    check(v.n >= 6 && v.n <= 9, '村庄房屋数 6..9 不变');
  }
  check(villages > 20, `自然世界村庄样本 >20（got ${villages}）`);
  check(variants.size >= 2, `村庄至少两种群系材料族（got ${[...variants].join(',')}）`);
  check(Object.keys(M.VILLAGE_VARIANT_INDEX).length === 5, '5 种群系变体（平原/草原/针叶林/雪原/草甸）');
  // 奇观世界保持旧的平原限定 → 平原材料族 0
  M.setWorldGenContext(1337, true);
  for (let rz = 0; rz < 30; rz++) for (let rx = 0; rx < 30; rx++) {
    const v = M.villageCenter(rx, rz);
    if (v) check(v.variant === 0, '奇观世界村庄保持平原材料族（parity）');
  }
  M.setWorldGenContext(1337, false);
}

/* ===== 3. 探索结构四类 ===== */
{
  const kinds = [['camp', M.campCenter], ['oceanRuin', M.oceanRuinCenter], ['trailRuins', M.trailRuinsCenter], ['trialChamber', M.trialChamberCenter]] as const;
  M.setWorldGenContext(1337, false);
  for (const [name, fn] of kinds) {
    let found = 0;
    for (let rz = 0; rz < 40 && found < 3; rz++) for (let rx = 0; rx < 40 && found < 3; rx++) {
      const a = fn(rx, rz);
      if (!a) continue;
      found++;
      check(Number.isFinite(a.x) && Number.isFinite(a.z), `${name} 中心坐标有限`);
      const b = fn(rx, rz);
      check(b && b.x === a.x && b.z === a.z, `${name} 中心确定性`);
      if (name === 'oceanRuin') check(a.h <= 34 - 3, '海底废墟海床低于海面 ≥3 格');
      if (name === 'trialChamber') check(a.y! >= 12 && a.y! <= 23, '试炼密室 y 12-23');
    }
    check(found > 0, `${name} 自然世界可达`);
  }
  M.setWorldGenContext(1337, true);
  for (const [name, fn] of kinds) {
    let any = false;
    for (let rz = 0; rz < 20; rz++) for (let rx = 0; rx < 20; rx++) if (fn(rx, rz)) any = true;
    check(!any, `${name} 奇观世界一律 null（parity 零漂移）`);
  }
  M.setWorldGenContext(1337, false);
  // 宝库判定：命中中心 +12 附近；远离为 false
  let vault = 0;
  for (let rz = 0; rz < 60 && vault < 2; rz++) for (let rx = 0; rx < 60 && vault < 2; rx++) {
    const s = M.trialChamberCenter(rx, rz);
    if (!s) continue;
    vault++;
    check(M.trialChamberVaultAt(s.x + 13, s.z), 'trialChamberVaultAt 命中宝库');
    check(!M.trialChamberVaultAt(s.x + 40, s.z + 40), 'trialChamberVaultAt 远离不命中');
  }
  check(vault > 0, '试炼密室宝库样本 >0');
}

/* ===== 4. 方块/物品注册 ===== */
{
  const ids = [M.POWDER_SNOW, M.SUSPICIOUS_SAND, M.SUSPICIOUS_GRAVEL, M.FIRE_BLOCK];
  check(JSON.stringify(ids) === JSON.stringify([996, 997, 998, 999]), 'ext 号段 996-999');
  check(M.KERNEL_ID_COUNT === 2048, 'KERNEL_ID_COUNT 不扩容');
  for (const id of ids) {
    check(!!M.BLOCKS[id], `BLOCKS[${id}] 已注册`);
    check(M.EXT_GRID.has(id), `EXT_GRID 收录 ${id}`);
    check(M.isExtGridBlock(id), `isExtGridBlock(${id})`);
  }
  check(M.BLOCKS[M.POWDER_SNOW].tiles.every((t: number) => t === 529), '细雪 tile 529');
  check(M.BLOCKS[M.SUSPICIOUS_SAND].tiles.every((t: number) => t === 530), '可疑沙 tile 530');
  check(M.BLOCKS[M.SUSPICIOUS_GRAVEL].tiles.every((t: number) => t === 531), '可疑沙砾 tile 531');
  check(M.BLOCKS[M.FIRE_BLOCK].tiles.every((t: number) => t === 532), '火焰 tile 532');
  check(M.BLOCKS[M.POWDER_SNOW].drop === M.POWDER_SNOW && M.BLOCKS[M.SUSPICIOUS_SAND].drop === 0 && M.BLOCKS[M.SUSPICIOUS_GRAVEL].drop === 0, '掉落：细雪自指 / 可疑方块无掉落');
  check(M.OPAQUE[M.POWDER_SNOW] === 1 && M.OPAQUE[M.SUSPICIOUS_SAND] === 1 && M.OPAQUE[M.SUSPICIOUS_GRAVEL] === 1, '三块整格不透明');
  check(!M.EXT_SOLID.has(M.POWDER_SNOW) && M.EXT_SOLID.has(M.SUSPICIOUS_SAND) && M.EXT_SOLID.has(M.SUSPICIOUS_GRAVEL) && !M.EXT_SOLID.has(M.FIRE_BLOCK), '碰撞：可疑沙砾实心 / 细雪·火焰非实心');
  check(M.EMISSION[M.FIRE_BLOCK] === 15, '火焰亮度 15');
  check((M.FLAGS[M.FIRE_BLOCK] & 2) === 2 && M.isPlant(M.FIRE_BLOCK), '火焰十字面（FLAG_CROSS/isPlant）');
  check(M.isPowderSnow(M.POWDER_SNOW) && M.isSuspiciousBlock(M.SUSPICIOUS_SAND) && M.isSuspiciousBlock(M.SUSPICIOUS_GRAVEL) && M.isFireBlock(M.FIRE_BLOCK), '方块谓词');
  check(M.suspiciousRevealedAs(M.SUSPICIOUS_SAND) === 7 && M.suspiciousRevealedAs(M.SUSPICIOUS_GRAVEL) === 14, '刷净承载块 = 沙/沙砾');
  check(M.POWDER_FREEZE_DELAY === 7 && M.POWDER_FREEZE_INTERVAL === 2, '细雪 7s 后每 2s 伤害');
  check(M.VOID_DAMAGE === 4 && M.VOID_INTERVAL === 1 && M.VOID_Y === -2, '虚空 4 点/秒（y<-2）');
  // 物品段
  const itemIds = [M.IT_BRUSH, M.IT_MACE, M.IT_OCEAN_EXPLORER_MAP, M.IT_WOODLAND_EXPLORER_MAP, M.IT_HEAVY_CORE, M.IT_POTTERY_SHERD];
  check(new Set(itemIds).size === 6 && itemIds.every((id: number) => id >= 1590 && id <= 1595), '物品段 1590-1595 无撞号');
  check(M.ITEMS[M.IT_MACE].dmg === 6 && M.ITEMS[M.IT_MACE].atkSpeed === 0.6 && M.ITEMS[M.IT_MACE].durability === 500, '重锤 6 伤 / 0.6 攻速 / 500 耐久');
  check(M.ITEMS[M.IT_BRUSH].durability === 64, '刷子耐久 64');
  check(M.ITEMS[M.IT_OCEAN_EXPLORER_MAP].kind === 'oceanExplorerMap' && M.ITEMS[M.IT_WOODLAND_EXPLORER_MAP].kind === 'woodlandExplorerMap', '两种探险家地图 kind');
}

/* ===== 5. 重锤规则与附魔 ===== */
{
  check(M.maceSmashBonus(1.4) === 0, '下落 ≤1.5 格不触发重击');
  check(M.maceSmashBonus(2) === 8, '2 格重击 +8（前 3 格每格 4）');
  check(M.maceSmashBonus(4) === 14, '4 格重击 +14（第 4-8 格每格 2）');
  check(M.maceSmashBonus(10) === 24, '10 格重击 +24（超过 8 格每格 1）');
  check(M.maceSmashBonus(4, 3) === 20, '致密 III：4 格 +6（每级每格 0.5）');
  check(M.maceBreachArmorFactor(0) === 1 && Math.abs(M.maceBreachArmorFactor(2) - 0.7) < 1e-9 && M.maceBreachArmorFactor(9) === 0.4, '破甲每级 -15%，下限 0.4');
  check(M.windBurstRadius(0) === 0 && M.windBurstRadius(2) === 4 && M.windBurstLaunch(2) === 8, '风爆半径/初速');
  const defs = new Map(M.ENCHANTS.map((e: any) => [e.id, e]));
  for (const id of [M.ENCH_DENSITY, M.ENCH_BREACH, M.ENCH_WIND_BURST]) {
    check(defs.has(id), `附魔 ${id} 已注册`);
    check(defs.get(id)!.kinds.includes('mace'), `附魔 ${id} 可附重锤`);
  }
  check(defs.get(M.ENCH_DENSITY)!.max === 3 && defs.get(M.ENCH_BREACH)!.max === 4 && defs.get(M.ENCH_WIND_BURST)!.max === 3, '附魔上限 III/IV/III');
  check(M.enchantabilityOf(M.IT_MACE) === 15, '重锤附魔能力 15');
  check(M.enchantsConflict(M.ENCH_DENSITY, M.ENCH_BREACH) && M.enchantsConflict(M.ENCH_BREACH, M.ENCH_WIND_BURST) && !M.enchantsConflict(M.ENCH_DENSITY, 0), '重锤三附魔互斥（锋利 0 不误判）');
}

/* ===== 6. 考古 ===== */
{
  M.resetArchaeology();
  const a = M.archaeologyLootAt(10, 20, 30);
  const b = M.archaeologyLootAt(10, 20, 30);
  check(JSON.stringify(a) === JSON.stringify(b) && a.length === 1 && a[0].count === 1, '考古战利品确定性且单条');
  const r1 = M.brushOnce(1, 2, 3);
  check(r1.done === false && Math.abs(r1.progress - 1 / 3) < 1e-9 && M.brushProgressAt(1, 2, 3) === r1.progress, '第 1 次刷：进度 1/3');
  const r2 = M.brushOnce(1, 2, 3);
  check(r2.done === false && Math.abs(r2.progress - 2 / 3) < 1e-9, '第 2 次刷：进度 2/3');
  const r3 = M.brushOnce(1, 2, 3);
  check(r3.done === true && r3.loot.length === 1 && M.brushProgressCount() === 0, '第 3 次刷：完成并清空登记');
  check(M.BRUSH_STEPS === 3, '刷净 3 步');
}

/* ===== 7. 群系探索成就 ===== */
{
  M.resetAchievements();
  const ids = new Set(M.ACHIEVEMENTS.map((a: any) => a.id));
  for (const id of ['biomeMeadow', 'biomeTaiga', 'biomeSavanna', 'biomeBadlands', 'biomeCherryGrove', 'biomeBambooJungle', 'biomeExplorer']) {
    check(ids.has(id), `成就 ${id} 已注册`);
  }
  M.achvBiome('meadow');
  check(M.unlocked.has('biomeMeadow'), '进入草甸解锁草甸漫游');
  M.achvBiome('unknown'); // 未映射群系不产生条目
  for (const b of ['taiga', 'savanna', 'badlands', 'cherry_grove', 'bamboo_jungle']) M.achvBiome(b);
  check(M.unlocked.has('biomeExplorer'), '6 条群系成就 → 群系环游');
  M.resetAchievements();
  check(M.unlocked.size === 0, '成就测试钩子清空');
}

/* ===== 8. 静态接线守卫 ===== */
{
  const craftingSrc = readFileSync(path.join(root, 'src', 'crafting.ts'), 'utf8');
  const creativeSrc = readFileSync(path.join(root, 'src', 'creative.ts'), 'utf8');
  const atlasSrc = readFileSync(path.join(root, 'src', 'atlas.ts'), 'utf8');
  check(/IT_MACE/.test(craftingSrc) && /IT_HEAVY_CORE/.test(craftingSrc) && /IT_BREEZE_ROD/.test(craftingSrc), '重锤配方（重核 + 旋风棒）已接线');
  check(/IT_BRUSH/.test(craftingSrc) && /IT_OCEAN_EXPLORER_MAP/.test(craftingSrc) && /IT_WOODLAND_EXPLORER_MAP/.test(craftingSrc), '刷子/两种探险家地图配方已接线');
  check(/IT_BRUSH/.test(creativeSrc) && /IT_MACE/.test(creativeSrc) && /POWDER_SNOW/.test(creativeSrc), '创造库收录新方块/物品');
  check(/paintTile\(529/.test(atlasSrc) && /paintTile\(532/.test(atlasSrc), '图集 529-532 已绘制');
  check(M.WORLDGEN_VERSION === 38, `WORLDGEN_VERSION=38（got ${M.WORLDGEN_VERSION}）`);
}

console.log(JSON.stringify({ checks, status: 'PASS' }));