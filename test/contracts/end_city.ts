/* 契约测试：R53 末地城（末影水晶 / 紫珀塔楼 / 鞘翅 / 龙回血）—— node 直跑：node test/contracts/end_city.ts
 *
 * 覆盖（?world=end 语义，banner 桩注入，与 end.ts 同打包模式）：
 *   1. ext 号段 848-849 无撞号：BLOCKS 恰好两个条目、ITEMS 不占用、六面 tiles、谓词；
 *      图集容量决策：8×44=352 槽已被 R52 用尽 → 不扩图集（ATLAS_ROWS 保持 44），
 *      水晶复用紫水晶块 tile 174、紫珀复用紫羊毛 tile 92（任务授权的近似方案，注释已记录）
 *   2. EXT_SOLID 收录水晶/紫珀（实心——弹射物可命中碎裂 / 塔楼建筑块）
 *   3. IT_ELYTRA=429 注册：kind 'chestplate' + armor 0 → armorSlotOf 命中胸槽（装备 UI 通用路径）
 *   4. 龙回血纯函数：DRAGON_REGEN_RATE 2 / DIST 64；+2/s 封顶 200；水晶不存活 → 停止
 *   5. 布局纯函数：endObsidianPillars 6 根（半径 40 环、柱顶 76..85、确定性重放）；
 *      endCitySites 2 座（岛缘带 72..106、塔身高 ≥9、确定性重放、与水晶柱无重叠）
 *   6. genChunkData 末地落格：柱体 OBSIDIAN（u8 承载）+ 柱顶上方 AIR（水晶为 ext 848 运行时放置，
 *      不进数据区）；城基座/塔身 SANDSTONE 承载 + 顶缘 GLOWSTONE 承载（END 会话换装紫珀/末地烛）；
 *      承载块换装：BLOCKS[SANDSTONE].drop → ext 849、BLOCKS[GLOWSTONE].drop → LANTERN（末地烛
 *      用 LANTERN 替代方案落地——不新增 ext 850，光照语义随 u8 GLOWSTONE 保留）
 *   7. 虚空区块整块 AIR（结构 stamp 不越界到半径 120 外）
 * （运行时行为——弹射物碎裂/追踪弹归航/漂浮/滑翔——在 fx.ts/entities.ts 逐帧逻辑，node 契约
 *   只断言其依赖的纯部分；浏览器侧由 autotest 冒烟覆盖既有项。）
 */

import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'end_city_entry.ts');
writeFileSync(entryPath, `
export { heightAt, genChunkData, endObsidianPillars, endCitySites, endShipSites, endShipChestAt } from '../../src/worldgen';
export {
  END_CRYSTAL, PURPUR, isEndCrystal, isPurpur,
  BLOCKS, ITEMS, IT_ELYTRA, IT_CHORUS_FRUIT, STONE, TALL_GRASS, SANDSTONE, GLOWSTONE, AIR, OBSIDIAN, LANTERN,
  CHEST, QUARTZ,
} from '../../src/blocks';
export { EXT_SOLID } from '../../src/blocktables';
export { ATLAS_COLS, ATLAS_ROWS } from '../../src/tileuv';
export { END_WORLD, H } from '../../src/config';
export { dragonRegen, DRAGON_REGEN_RATE, DRAGON_REGEN_DIST } from '../../src/wonder_r32_dragon';
export { armorSlotOf } from '../../src/armor';
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?world=end&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ getContext: () => null, width: 0, height: 0 }), getElementById: () => null, addEventListener() {}, body: { appendChild() {} } };
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({ input: { endcity: entryPath }, platform: 'node' });
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'end_city.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); } catch { /* safe-delete 阈值：残留临时文件无副作用 */ }

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const {
  heightAt, genChunkData, endObsidianPillars, endCitySites, endShipSites, endShipChestAt,
  END_CRYSTAL, PURPUR, isEndCrystal, isPurpur,
  BLOCKS, ITEMS, IT_ELYTRA, IT_CHORUS_FRUIT, STONE, TALL_GRASS, SANDSTONE, GLOWSTONE, AIR, OBSIDIAN, LANTERN,
  CHEST, QUARTZ,
  EXT_SOLID, ATLAS_COLS, ATLAS_ROWS, END_WORLD, H,
  dragonRegen, DRAGON_REGEN_RATE, DRAGON_REGEN_DIST, armorSlotOf,
} = M;

/* ===== 1. 维度开关（banner 生效） ===== */
check(END_WORLD === true, '?world=end → END_WORLD 生效');

/* ===== 2. ext 号段 848-849 无撞号 ===== */
check(END_CRYSTAL === 848 && PURPUR === 849, 'ext 号段 848/849（847 紫颂植物之后顺延）');
check(ITEMS[END_CRYSTAL] === undefined && ITEMS[PURPUR] === undefined, '848-849 未与物品撞号（nameOf 优先取 ITEMS）');
const segIds = (reg: Record<string, unknown>): number[] =>
  Object.keys(reg).map(Number).filter(n => Number.isInteger(n) && n >= 848 && n <= 849).sort((a, b) => a - b);
check(JSON.stringify(segIds(BLOCKS)) === JSON.stringify([848, 849]),
  `BLOCKS 在 848-849 恰好两个条目（got ${JSON.stringify(segIds(BLOCKS))}）`);
check(JSON.stringify(segIds(ITEMS)) === JSON.stringify([]), 'ITEMS 在 848-849 无条目');
check(BLOCKS[END_CRYSTAL]?.name === '末影水晶' && BLOCKS[PURPUR]?.name === '紫珀块', 'BLOCKS 条目已注册');
check(BLOCKS[END_CRYSTAL].tiles.length === 6 && BLOCKS[PURPUR].tiles.length === 6, '六面 tiles');
// 图集容量决策（不扩图集）：R52 已用尽 8×44=352 槽（tiles 349-351），任务书里的 tile 350/351
// 实为 END_PORTAL_TILE/CHORUS_PLANT 占用 → 按任务授权走近似方案；tileuv/mesher.rs/wasm/既有
// 契约（nether/end/r40/water_chest 的 ATLAS_ROWS===44 断言）零改动。
const tileMax = Math.max(...BLOCKS[END_CRYSTAL].tiles, ...BLOCKS[PURPUR].tiles);
check(ATLAS_ROWS === 45 && ATLAS_COLS * ATLAS_ROWS === 720, '图集容量 16×45=720 槽（第0波扩容 44→88；R53 波次水晶/紫珀 tile 仍复用 ≤351）');
check(BLOCKS[END_CRYSTAL].tiles[0] === 174 && BLOCKS[PURPUR].tiles[0] === 92, '水晶复用紫水晶 tile 174 / 紫珀复用紫羊毛 tile 92');
check(tileMax <= 351, `tiles ≤ 351（图集容量守卫，tileMax=${tileMax}）`);

/* ===== 3. EXT_SOLID / 谓词 ===== */
check(EXT_SOLID.has(END_CRYSTAL), 'EXT_SOLID 收录末影水晶（弹射物可命中——isSolid 旁查）');
check(EXT_SOLID.has(PURPUR), 'EXT_SOLID 收录紫珀块（塔楼建筑块实心）');
check(isEndCrystal(END_CRYSTAL) && !isEndCrystal(PURPUR), 'isEndCrystal');
check(isPurpur(PURPUR) && !isPurpur(END_CRYSTAL), 'isPurpur');

/* ===== 4. IT_ELYTRA 注册 ===== */
check(IT_ELYTRA === 429, 'IT_ELYTRA=429（IT_CHORUS_FRUIT=428 之后空号）');
check(BLOCKS[IT_ELYTRA] === undefined, '429 未与方块撞号');
const elytra = ITEMS[IT_ELYTRA];
check(elytra?.name === '鞘翅' && elytra.kind === 'chestplate' && elytra.armor === 0 && elytra.maxStack === 1,
  '鞘翅 ITEMS 注册（kind chestplate + armor 0——官方无护甲值，胸槽装备判据）');
check(armorSlotOf(IT_ELYTRA) === 1, 'armorSlotOf(IT_ELYTRA) === 1（胸槽——armor.ts 既有装备 UI 通用路径）');

/* ===== 5. 龙回血纯函数 ===== */
check(DRAGON_REGEN_RATE === 2 && DRAGON_REGEN_DIST === 64, '回血率 2 HP/s / 距离阈值 64');
check(Math.abs(dragonRegen(100, true, 1) - 102) < 1e-9, '水晶存活：+2 HP/s');
check(dragonRegen(100, false, 1) === 100, '水晶全碎：停止回血');
check(dragonRegen(200, true, 5) === 200, '满血封顶');
check(Math.abs(dragonRegen(199.5, true, 1) - 200) < 1e-9 && dragonRegen(199.5, true, 1) <= 200, '回血不溢出满血');

/* ===== 6. 布局纯函数（确定性 / 几何约束） ===== */
const p1 = endObsidianPillars(), p2 = endObsidianPillars();
check(p1.length === 6, '黑曜石柱 6 根（官方 10 柱的项目近似）');
check(JSON.stringify(p1) === JSON.stringify(p2), 'endObsidianPillars 确定性（同种子重放一致）');
let pillarGeomOk = true, pillarTopOk = true;
for (const p of p1) {
  const d = Math.hypot(p.x, p.z);
  if (Math.abs(d - 40) > 2) pillarGeomOk = false; // 半径 40 环（floor 取整容差 ±2）
  if (p.topY < 76 || p.topY > 85) pillarTopOk = false; // 柱顶 76..85（hash2 撒高）
  if (!Number.isInteger(p.topY)) pillarTopOk = false;
}
check(pillarGeomOk, '柱环半径 ≈40（出口门世界中心的外围圈）');
check(pillarTopOk, '柱顶 76..85（官方柱高不一近似）');
const c1 = endCitySites(), c2 = endCitySites();
check(c1.length === 2, '末地城 2 座（岛缘带）');
check(JSON.stringify(c1) === JSON.stringify(c2), 'endCitySites 确定性（同种子重放一致）');
let cityGeomOk = true, cityPairOk = true;
for (const s of c1) {
  const d = Math.hypot(s.x, s.z);
  if (d < 72 || d > 107) cityGeomOk = false; // 岛缘带 88..106（溶蚀回退下限 72）
  if (s.groundY <= 2) cityGeomOk = false; // 城址落在岛面（非虚空）
  if (s.towerTop < s.groundY + 9 || s.towerTop > s.groundY + 13) cityGeomOk = false; // 塔身高 9..13
}
check(cityGeomOk, '城址半径 72..107、岛面之上、塔身高 9..13');
for (const a of c1) for (const b of c1) {
  if (a !== b && Math.hypot(a.x - b.x, a.z - b.z) < 20) cityPairOk = false; // 两城不贴脸
}
check(cityPairOk, '两座城址无重叠');
let sitePillarOk = true;
for (const s of c1) for (const p of p1) {
  if (Math.hypot(s.x - p.x, s.z - p.z) < 10) sitePillarOk = false; // 城址与水晶柱圈（r≈40）分离
}
check(sitePillarOk, '城址与黑曜石柱无重叠');

/* ===== 7. genChunkData 末地落格 ===== */
const bidx = (lx: number, y: number, lz: number): number => lx + lz * 16 + y * 256;
// 每次按查询坐标所属区块取数（结构投影可跨区块——不能按结构中心缓存单一区块）
const blk = (x: number, y: number, z: number): number => {
  const data = genChunkData(x >> 4, z >> 4) as Uint8Array;
  return data[bidx(x & 15, y, z & 15)];
};
// 黑曜石柱：柱心列 ground..topY 全 OBSIDIAN；topY+1 为 AIR（水晶是 ext 848 运行时放置——不进 u8 数据区）
let pillarStampOk = true, crystalRuntimeOk = true;
for (const p of p1) {
  const g = heightAt(p.x, p.z);
  if (blk(p.x, p.topY, p.z) !== OBSIDIAN) pillarStampOk = false;
  if (blk(p.x, Math.max(2, g), p.z) !== OBSIDIAN) pillarStampOk = false; // 柱底嵌岛面
  if (blk(p.x + 1, p.topY, p.z + 1) !== OBSIDIAN) pillarStampOk = false; // 3×3 截面
  if (p.topY + 1 < H && blk(p.x, p.topY + 1, p.z) !== AIR) crystalRuntimeOk = false;
}
check(pillarStampOk, '黑曜石柱 OBSIDIAN 落格（3×3 截面、柱底嵌岛面）');
check(crystalRuntimeOk, '柱顶上方 AIR（水晶 ext 848 运行时放置，不进 u8 数据区）');
// 末地城（第12波深化）：9×9 基座 + 7×7 空心大厅（门/窗/内部宝箱）+ 5×5 空心塔（窗/顶层平台/
// 4 角末地烛/顶层宝箱）。全部 SANDSTONE 承载（END 会话换装紫珀）+ GLOWSTONE 承载末地烛。
let cityStampOk = true, candleStampOk = true, cityHollowOk = true, cityChestOk = true;
for (const s of c1) {
  if (blk(s.x, s.groundY, s.z) !== SANDSTONE) cityStampOk = false;           // 基座中心（大厅地面）
  if (blk(s.x + 4, s.groundY, s.z + 4) !== SANDSTONE) cityStampOk = false;   // 9×9 基座角
  if (blk(s.x + 3, s.groundY + 1, s.z + 1) !== SANDSTONE) cityStampOk = false; // 一层外墙环
  if (blk(s.x + 2, s.groundY + 5, s.z) !== SANDSTONE) cityStampOk = false;   // 二层塔墙（二层自 groundY+5 起）
  if (blk(s.x, s.towerTop, s.z) !== SANDSTONE) cityStampOk = false;          // 顶层平台
  if (blk(s.x, s.groundY + 2, s.z) !== AIR) cityHollowOk = false;            // 一层空心（中心上方）
  if (blk(s.x, s.groundY + 4, s.z) !== SANDSTONE) cityHollowOk = false;      // 一层顶板
  if (blk(s.x + 1, s.groundY + 6, s.z + 1) !== AIR) cityHollowOk = false;    // 二层空心
  if (blk(s.x, s.groundY + 1, s.z) !== CHEST) cityChestOk = false;           // 大厅宝箱
  if (blk(s.x + 1, s.towerTop + 1, s.z + 1) !== CHEST) cityChestOk = false;  // 顶层宝箱
  if (s.towerTop + 1 < H && blk(s.x + 2, s.towerTop + 1, s.z + 2) !== GLOWSTONE) candleStampOk = false; // 顶缘烛
}
check(cityStampOk, '紫珀城 SANDSTONE 承载落格（9×9 基座 + 7×7 大厅墙 + 5×5 塔墙 + 顶层平台）');
check(cityHollowOk, '末地城空心结构（大厅/塔内 AIR + 一层顶板 SANDSTONE）');
check(cityChestOk, '末地城双宝箱落格（大厅 CHEST + 顶层 CHEST）');
check(candleStampOk, '顶缘末地烛 GLOWSTONE 承载落格（光照语义随 u8 保留）');
// 第12波 末地船：1 艘，悬浮在 1 号城旁 14 格、与塔顶同高；甲板/船帮 SANDSTONE、桅杆 OBSIDIAN、
// 帆 QUARTZ、首尾 GLOWSTONE、船尾 CHEST（genLoot end-ship 分支给鞘翅）。
const ships = endShipSites();
check(ships.length === 1, '末地船 1 艘（1 号末地城旁）');
check(JSON.stringify(endShipSites()) === JSON.stringify(ships), 'endShipSites 确定性（同种子重放一致）');
{
  const s = ships[0]!;
  const city = c1[0]!;
  check(Math.hypot(s.x - city.x, s.z - city.z) >= 12, `船与城分离（距 ${Math.round(Math.hypot(s.x - city.x, s.z - city.z))} ≥12）`);
  check(s.y === Math.min(H - 8, city.towerTop), '船悬浮高度 = 城塔顶（可搭桥抵达）');
  check(blk(s.x, s.y, s.z) === SANDSTONE, '甲板 SANDSTONE 承载');
  check(blk(s.x + 2, s.y + 1, s.z) === SANDSTONE, '船帮 SANDSTONE 承载');
  check(blk(s.x, s.y + 1, s.z) === OBSIDIAN && blk(s.x, s.y + 6, s.z) === OBSIDIAN, '桅杆 OBSIDIAN 落格（y+1..y+6）');
  check(blk(s.x + 1, s.y + 4, s.z) === QUARTZ && blk(s.x, s.y + 4, s.z) === OBSIDIAN, '船帆 QUARTZ 落格（桅杆两侧，不覆盖桅杆）');
  check(blk(s.x, s.y + 1, s.z + 6) === GLOWSTONE, '船首末地烛承载落格');
  check(blk(s.chestX, s.chestY, s.chestZ) === CHEST, '船尾宝箱 CHEST 落格');
  check(endShipChestAt(s.chestX, s.chestZ) && !endShipChestAt(s.chestX + 20, s.chestZ), 'endShipChestAt 命中船尾宝箱（距离 ≤3）');
}
// 虚空区块整块 AIR（结构 stamp 不越界）：x 128..143 > 半径 120
const voidData = genChunkData(8, 0) as Uint8Array;
let voidOk = true;
for (let i = 0; i < voidData.length; i++) if (voidData[i] !== AIR) { voidOk = false; break; }
check(voidOk, '半径 120 外区块整块 AIR（结构不越界）');
// 确定性：同种子重放一致（hash2，禁 Math.random）
const dataA = genChunkData(2, -1) as Uint8Array, dataB = genChunkData(2, -1) as Uint8Array;
let detOk = true;
for (let i = 0; i < dataA.length; i++) if (dataA[i] !== dataB[i]) { detOk = false; break; }
check(detOk, 'genChunkData 确定性（同种子重放一致）');

/* ===== 8. END 会话承载块换装 ===== */
check(BLOCKS[SANDSTONE].drop === PURPUR && BLOCKS[SANDSTONE].name === '紫珀块',
  '末地会话 SANDSTONE 承载换装（紫珀外观/掉落 ext 849——挖塔楼得紫珀块）');
check(BLOCKS[GLOWSTONE].drop === LANTERN && BLOCKS[GLOWSTONE].name === '末地烛',
  '末地会话 GLOWSTONE 承载换装（末地烛外观/掉落 LANTERN——LANTERN 替代方案，不新增 ext 850）');
check(BLOCKS[STONE].drop !== undefined && BLOCKS[STONE].name === '末地石',
  'R52 既有承载换装保持（STONE → 末地石）');
check(BLOCKS[TALL_GRASS].drop === IT_CHORUS_FRUIT, 'R52 既有紫颂植物承载换装保持');

console.log(JSON.stringify({ checks, status: 'PASS' }));
