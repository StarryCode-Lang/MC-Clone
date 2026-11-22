/* 契约测试：R52 末地维度 —— node 直跑：node test/contracts/end.ts
 *
 * 覆盖（?world=end 语义，banner 桩注入）：
 *   1. 维度开关：END_WORLD 生效；biomeAt 全域 'end'（非自然群系）；
 *      heightAt 半径 120 外虚空（0）/ 70 内平台（末地石岛面）
 *   2. ext 号段 845-847 无撞号：ITEMS 不占用；BLOCKS/ITEMS 数值键在段内恰好三个；
 *      末地石/末地传送门门体/紫颂植物注册（缺条目会让合成界面/创造库取 tiles 崩页）
 *   3. 图集：tiles 349-351 ≤ 351（8×44=352 槽内最后三槽）
 *   4. 传送门注册断言：EXT_SOLID 收录末地石、门体/植物非实心（站入切换 / 可穿过）；
 *      END_PORTAL_FRAME(611) 既有框架 + isEndPortalTile/isChorusPlant 谓词
 *   5. genChunkData 末地落格：无顶底基岩、岛面承载块实心（STONE 承载）、虚空区块整块 AIR；
 *      承载块换装：末地会话 BLOCKS[STONE] 外观/掉落 → 末地石、BLOCKS[TALL_GRASS] → 紫颂植物
 *   6. 紫颂果注册：IT_CHORUS_FRUIT=428（与方块号段无撞）、ITEMS 条目 food/sat（interaction
 *      通用食物流判据）、紫颂植物掉落指向紫颂果
 *   （配方断言不在此处：RECIPES 在 crafting.ts，其 UI 依赖链由 crafting_grid.ts 契约打包；
 *     末影人生成表在 entities.ts——其 import 链拉 three/mob_models，不在本契约打包范围。）
 */

import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'end_entry.ts');
writeFileSync(entryPath, `
export { biomeAt, heightAt, genChunkData, endOuterIslandHeight, endOuterIslandAt, nearestOuterIsland, endGatewayDestination } from '../../src/worldgen';
export {
  END_STONE, END_PORTAL_TILE, CHORUS_PLANT, isEndStone, isEndPortalTile, isChorusPlant,
  END_PORTAL_FRAME, isEndPortalFrame,
  BLOCKS, ITEMS, BEDROCK, STONE, TALL_GRASS, AIR,
  IT_CHORUS_FRUIT,
} from '../../src/blocks';
export { EXT_SOLID } from '../../src/blocktables';
export { ATLAS_COLS, ATLAS_ROWS } from '../../src/tileuv';
export { END_WORLD, SEA, H } from '../../src/config';
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?world=end&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ getContext: () => null, width: 0, height: 0 }), getElementById: () => null, addEventListener() {}, body: { appendChild() {} } };
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({ input: { end: entryPath }, platform: 'node' });
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'end.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); } catch { /* safe-delete 阈值：残留临时文件无副作用 */ }

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const {
  biomeAt, heightAt, genChunkData,
  END_STONE, END_PORTAL_TILE, CHORUS_PLANT, isEndStone, isEndPortalTile, isChorusPlant,
  END_PORTAL_FRAME, isEndPortalFrame,
  BLOCKS, ITEMS, BEDROCK, STONE, TALL_GRASS, AIR, IT_CHORUS_FRUIT,
  EXT_SOLID, ATLAS_COLS, ATLAS_ROWS, END_WORLD, SEA, H,
  endOuterIslandHeight, endOuterIslandAt, nearestOuterIsland, endGatewayDestination,
} = M;

/* ===== 1. 维度开关与地形 ===== */
check(END_WORLD === true, '?world=end → END_WORLD 生效');
check(biomeAt(0, 0) === 'end' && biomeAt(1024, -1024) === 'end' && biomeAt(-512, 512) === 'end',
  'biomeAt 全域 end（非自然群系）');
// 末地虚空岛：半径 120 外 heightAt === 0（虚空）；70 内平台（末地石岛面）。
// 黄金比例低差异确定性采样（禁 Math.random）。
let voidOk = true, islandOk = true, minH = Infinity, maxH = -Infinity;
for (let i = 0; i < 400; i++) {
  const x = Math.floor((i * 0.61803398875) % 1 * 4096 - 2048);
  const z = Math.floor((i * 0.75487766624) % 1 * 4096 - 2048);
  const d = Math.hypot(x, z);
  const h = heightAt(x, z);
  if (d >= 120 && d < 200 && h !== 0) voidOk = false; // 120..200 = 主岛与外岛之间的虚空隔离带
  if (d <= 70) {
    if (!Number.isInteger(h) || h <= 2 || h > 200) islandOk = false; // 岛内平台
    minH = Math.min(minH, h); maxH = Math.max(maxH, h);
  }
}
check(voidOk, 'heightAt 120..200 = 0（主岛虚空隔离带）');
check(islandOk, `heightAt 半径 70 内平台末地石（采样 [${minH}, ${maxH}]）`);
// 第12波：外岛 cell 群岛（≥200 格才可能有地形；岛心距原点 ≥260、半径 22..44、高度 26..70）
{
  const isl = nearestOuterIsland(520, 0, 6);
  check(!!isl, '外岛 cell 群落在 (520,0) 附近存在（nearestOuterIsland）');
  if (isl) {
    const d0 = Math.hypot(isl.x, isl.z);
    check(d0 >= 260 && isl.r >= 22 && isl.r <= 44 && isl.top >= 50 && isl.top <= 70,
      `外岛几何：岛心距 ${Math.round(d0)} ≥260 / 半径 ${isl.r} ∈ [22,44] / 岛面 ${isl.top} ∈ [50,70]`);
    const hc = endOuterIslandHeight(isl.x, isl.z);
    check(hc > 2 && hc <= 200, `外岛岛心高度 ${hc} 在 (2,200]（heightAt 同时返回同值：${heightAt(isl.x, isl.z)}）`);
    check(heightAt(isl.x, isl.z) === hc, '外岛高度经 heightAt 出口与 endOuterIslandHeight 一致');
    check(JSON.stringify(endOuterIslandAt(isl.cx, isl.cz)) === JSON.stringify(isl), 'endOuterIslandAt 确定性（同 cell 重放一致）');
    const edge = endOuterIslandHeight(isl.x + isl.r + 8, isl.z);
    check(edge === 0, `外岛半径外 ${isl.r + 8} 格为虚空（edge=${edge}）`);
    // 外岛区块落格：岛心列 y=0..h 为末地石承载（STONE），岛心之上为空气/紫颂
    const od = genChunkData(isl.x >> 4, isl.z >> 4) as Uint16Array;
    const oi = (isl.x & 15) + (isl.z & 15) * 16;
    check(od[oi + hc * 256] === STONE && od[oi] === STONE, '外岛区块岛心列全末地石承载（y=0..h）');
    check(od[oi + Math.min(H - 1, hc + 1) * 256] === AIR || od[oi + Math.min(H - 1, hc + 1) * 256] === TALL_GRASS,
      '外岛岛心上方仅空气/紫颂植物承载');
  }
  const dest = endGatewayDestination(96, 0);
  const dd = Math.hypot(dest.x, dest.z);
  check(dd >= 260, `折跃门目的地落在主岛外（距离 ${Math.round(dd)} ≥260，get ${dest.x},${dest.z}）`);
}

/* ===== 2. ext 号段 845-847 无撞号 ===== */
check(END_STONE === 845 && END_PORTAL_TILE === 846 && CHORUS_PLANT === 847, 'ext 号段 845/846/847');
check(ITEMS[END_STONE] === undefined && ITEMS[END_PORTAL_TILE] === undefined && ITEMS[CHORUS_PLANT] === undefined,
  '845-847 未与物品撞号（nameOf 优先取 ITEMS）');
const segIds = (reg: Record<string, unknown>): number[] =>
  Object.keys(reg).map(Number).filter(n => Number.isInteger(n) && n >= 845 && n <= 847).sort((a, b) => a - b);
check(JSON.stringify(segIds(BLOCKS)) === JSON.stringify([845, 846, 847]),
  `BLOCKS 在 845-847 恰好三个条目（got ${JSON.stringify(segIds(BLOCKS))}）`);
check(JSON.stringify(segIds(ITEMS)) === JSON.stringify([]), 'ITEMS 在 845-847 无条目');
check(BLOCKS[END_STONE]?.name === '末地石' && BLOCKS[END_PORTAL_TILE]?.name === '末地传送门'
  && BLOCKS[CHORUS_PLANT]?.name === '紫颂植物', 'BLOCKS 条目已注册');
check(BLOCKS[END_STONE].tiles.length === 6 && BLOCKS[END_PORTAL_TILE].tiles.length === 6
  && BLOCKS[CHORUS_PLANT].tiles.length === 6, '六面 tiles');

/* ===== 3. 图集槽位 ===== */
const tileMax = Math.max(...BLOCKS[END_STONE].tiles, ...BLOCKS[END_PORTAL_TILE].tiles, ...BLOCKS[CHORUS_PLANT].tiles);
check(tileMax === 351 && ATLAS_COLS * ATLAS_ROWS === 720 && ATLAS_ROWS === 45,
  `图集槽 349-351 在 8×44=352 槽内（tileMax=${tileMax}）`);
check(tileMax <= 351, 'tiles ≤ 351（图集容量守卫）');

/* ===== 4. 传送门方块注册断言 ===== */
check(EXT_SOLID.has(END_STONE), 'EXT_SOLID 收录末地石（isSolid 旁查）');
check(!EXT_SOLID.has(END_PORTAL_TILE), '末地门体非实心（玩家站入触发维度切换）');
check(!EXT_SOLID.has(CHORUS_PLANT), '紫颂植物非实心（植物可穿过）');
check(isEndPortalFrame(END_PORTAL_FRAME) && END_PORTAL_FRAME === 611, '既有末地传送门框架 611（激活目标）');
check(isEndStone(END_STONE) && !isEndStone(END_PORTAL_TILE), 'isEndStone');
check(isEndPortalTile(END_PORTAL_TILE) && !isEndPortalTile(END_STONE), 'isEndPortalTile');
check(isChorusPlant(CHORUS_PLANT) && !isChorusPlant(END_STONE), 'isChorusPlant');

/* ===== 5. genChunkData 末地落格 ===== */
const bidx = (lx: number, y: number, lz: number): number => lx + lz * 16 + y * 256;
// 中心区块 (0,0)：全部列在岛内（0..15 半径 < 70）——岛面承载块实心 + 无基岩
const data = genChunkData(0, 0) as Uint8Array;
check(data.length === 16 * 16 * H, `区块数据 16×16×${H}`);
let islandGenOk = true, noBedrockOk = true, plantOk = true;
for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
  const h = heightAt(lx, lz);
  const surf = data[bidx(lx, h, lz)];
  if (surf !== STONE) islandGenOk = false; // 承载块（末地会话换装末地石）
  if (data[bidx(lx, 0, lz)] === BEDROCK || data[bidx(lx, H - 1, lz)] === BEDROCK) noBedrockOk = false; // 无顶底基岩
  const above = data[bidx(lx, h + 1, lz)];
  if (above !== AIR && above !== TALL_GRASS) plantOk = false; // 岛面之上只允许紫颂植物承载/空气
}
check(islandGenOk, '中心区块岛面为承载块（STONE 承载）');
check(noBedrockOk, '无顶底基岩（官方末地浮岛语义）');
check(plantOk, '岛面之上仅空气/紫颂植物承载');
// 虚空区块 (8,0)：x 128..143 > 半径 120 —— 整块 AIR（含 y=0，无底基岩）
const voidData = genChunkData(8, 0) as Uint8Array;
let voidChunkOk = true;
for (let i = 0; i < voidData.length; i++) if (voidData[i] !== AIR) { voidChunkOk = false; break; }
check(voidChunkOk, '半径 120 外区块整块 AIR（虚空，无底基岩）');
// 确定性：同种子重放一致（hash2 撒点，禁 Math.random）
const data2 = genChunkData(0, 0) as Uint8Array;
let detOk = true;
for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
  if (data[bidx(lx, 40, lz)] !== data2[bidx(lx, 40, lz)]) detOk = false;
}
check(detOk, 'genChunkData 确定性（同种子重放一致）');
// 承载块换装：末地会话 BLOCKS[STONE]/BLOCKS[TALL_GRASS] 换装为末地石/紫颂植物
check(BLOCKS[STONE].tiles[0] === 349 && BLOCKS[STONE].drop === END_STONE && BLOCKS[STONE].name === '末地石',
  '末地会话承载块换装（STONE 外观/掉落 → 末地石；ID=3 不变，网格/碰撞语义不变）');
check(BLOCKS[TALL_GRASS].tiles[0] === 351 && BLOCKS[TALL_GRASS].drop === IT_CHORUS_FRUIT && BLOCKS[TALL_GRASS].name === '紫颂植物',
  '末地会话紫颂植物承载换装（TALL_GRASS → 紫颂植物，挖出紫颂果）');

/* ===== 6. 紫颂果注册 ===== */
check(IT_CHORUS_FRUIT === 428, 'IT_CHORUS_FRUIT=428（IT_ENDER_EYE=427 之后空号）');
check(BLOCKS[IT_CHORUS_FRUIT] === undefined, '428 未与方块撞号');
const fruit = ITEMS[IT_CHORUS_FRUIT];
check(fruit?.name === '紫颂果' && typeof fruit.food === 'number' && typeof fruit.sat === 'number',
  '紫颂果 ITEMS 注册（food/sat——interaction 通用食物流判据）');

console.log(JSON.stringify({ checks, status: 'PASS' }));
