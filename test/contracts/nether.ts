/* 契约测试：R48 下界维度 —— node 直跑：node test/contracts/nether.ts
 *
 * 覆盖（?world=nether 语义，banner 桩注入）：
 *   1. 维度开关：NETHER_WORLD 生效；biomeAt 全域 'nether'（非自然群系）；
 *      heightAt 在 12..200（地狱岩高地钳制）
 *   2. ext 号段 842-844 无撞号：ITEMS 不占用；BLOCKS/ITEMS 数值键在段内恰好三个；
 *      下界岩/传送门框架/门体注册（缺条目会让合成界面/创造库取 tiles 崩页）
 *   3. 图集：tiles 346-348 ≤ 351（8×44=352 槽内）
 *   4. 传送门方块断言：EXT_SOLID 收录下界岩/框架、门体非实心（站入触发维度切换）；
 *      isNetherrack/isPortalFrame/isPortalGate
 *   5. genChunkData 下界落格：顶部 4 层基岩顶盖、地表承载块实心、SEA-2 以下岩浆海（LAVA=48）、
 *      SEA-2 以上空气（MAGMA 点缀用 GLOWSTONE 承载）；LAVA/BEDROCK 用现有 ID（8/48）
 *   6. 承载块换装：下界会话 BLOCKS[STONE] 外观/名称/掉落换装为下界岩（网格/碰撞语义不变）
 *   （配方断言不在此处：RECIPES 在 crafting.ts，其 UI 依赖链由 crafting_grid.ts 契约打包——
 *    下界三块官方无配方，创造库/采集来源。）
 */

import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'nether_entry.ts');
writeFileSync(entryPath, `
export { biomeAt, heightAt, genChunkData } from '../../src/worldgen';
export {
  NETHERRACK, OBSIDIAN_PORTAL_FRAME, PORTAL_GATE, isNetherrack, isPortalFrame, isPortalGate,
  BLOCKS, ITEMS, LAVA, BEDROCK, STONE, GLOWSTONE, AIR,
} from '../../src/blocks';
export { EXT_SOLID } from '../../src/blocktables';
export { ATLAS_COLS, ATLAS_ROWS } from '../../src/tileuv';
export { NETHER_WORLD, SEA, H } from '../../src/config';
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?world=nether&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ getContext: () => null, width: 0, height: 0 }), getElementById: () => null, addEventListener() {}, body: { appendChild() {} } };
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({ input: { nether: entryPath }, platform: 'node' });
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'nether.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); } catch { /* safe-delete 阈值：残留临时文件无副作用 */ }

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const {
  biomeAt, heightAt, genChunkData,
  NETHERRACK, OBSIDIAN_PORTAL_FRAME, PORTAL_GATE, isNetherrack, isPortalFrame, isPortalGate,
  BLOCKS, ITEMS, LAVA, BEDROCK, STONE, GLOWSTONE, AIR,
  EXT_SOLID, ATLAS_COLS, ATLAS_ROWS, NETHER_WORLD, SEA, H,
} = M;

/* ===== 1. 维度开关与地形 ===== */
check(NETHER_WORLD === true, '?world=nether → NETHER_WORLD 生效');
check(biomeAt(0, 0) === 'nether' && biomeAt(1024, -1024) === 'nether' && biomeAt(-512, 512) === 'nether',
  'biomeAt 全域 nether（非自然群系）');
// heightAt 钳制 12..200（地狱岩高地）：黄金比例低差异确定性采样（禁 Math.random）
let inRange = true, minH = Infinity, maxH = -Infinity;
for (let i = 0; i < 400; i++) {
  const x = Math.floor((i * 0.61803398875) % 1 * 4096 - 2048);
  const z = Math.floor((i * 0.75487766624) % 1 * 4096 - 2048);
  const h = heightAt(x, z);
  if (!Number.isInteger(h) || h < 12 || h > 200) inRange = false;
  minH = Math.min(minH, h); maxH = Math.max(maxH, h);
}
check(inRange, `heightAt 在 12..200（采样 [${minH}, ${maxH}]）`);

/* ===== 2. ext 号段 842-844 无撞号 ===== */
check(NETHERRACK === 842 && OBSIDIAN_PORTAL_FRAME === 843 && PORTAL_GATE === 844, 'ext 号段 842/843/844');
check(ITEMS[NETHERRACK] === undefined && ITEMS[OBSIDIAN_PORTAL_FRAME] === undefined && ITEMS[PORTAL_GATE] === undefined,
  '842-844 未与物品撞号（nameOf 优先取 ITEMS）');
const segIds = (reg: Record<string, unknown>): number[] =>
  Object.keys(reg).map(Number).filter(n => Number.isInteger(n) && n >= 842 && n <= 844).sort((a, b) => a - b);
check(JSON.stringify(segIds(BLOCKS)) === JSON.stringify([842, 843, 844]),
  `BLOCKS 在 842-844 恰好三个条目（got ${JSON.stringify(segIds(BLOCKS))}）`);
check(JSON.stringify(segIds(ITEMS)) === JSON.stringify([]), 'ITEMS 在 842-844 无条目');
check(BLOCKS[NETHERRACK]?.name === '下界岩' && BLOCKS[OBSIDIAN_PORTAL_FRAME]?.name === '下界传送门框架'
  && BLOCKS[PORTAL_GATE]?.name === '下界传送门', 'BLOCKS 条目已注册');
check(BLOCKS[NETHERRACK].tiles.length === 6 && BLOCKS[OBSIDIAN_PORTAL_FRAME].tiles.length === 6
  && BLOCKS[PORTAL_GATE].tiles.length === 6, '六面 tiles');

/* ===== 3. 图集槽位 ===== */
const tileMax = Math.max(...BLOCKS[NETHERRACK].tiles, ...BLOCKS[OBSIDIAN_PORTAL_FRAME].tiles, ...BLOCKS[PORTAL_GATE].tiles);
check(tileMax === 348 && ATLAS_COLS * ATLAS_ROWS === 704 && ATLAS_ROWS === 88,
  `图集槽 346-348 在 8×44=352 槽内（tileMax=${tileMax}）`);
check(tileMax <= 351, 'tiles ≤ 351（图集容量守卫）');

/* ===== 4. 传送门方块注册断言 ===== */
check(EXT_SOLID.has(NETHERRACK) && EXT_SOLID.has(OBSIDIAN_PORTAL_FRAME), 'EXT_SOLID 收录下界岩/框架（isSolid 旁查）');
check(!EXT_SOLID.has(PORTAL_GATE), '门体非实心（玩家站入触发维度切换）');
check(isNetherrack(NETHERRACK) && !isNetherrack(OBSIDIAN_PORTAL_FRAME), 'isNetherrack');
check(isPortalFrame(OBSIDIAN_PORTAL_FRAME) && !isPortalFrame(NETHERRACK), 'isPortalFrame');
check(isPortalGate(PORTAL_GATE) && !isPortalGate(OBSIDIAN_PORTAL_FRAME), 'isPortalGate');
check(LAVA === 48 && BEDROCK === 8, '岩浆海/顶盖用现有 ID（LAVA=48 / BEDROCK=8）');
check(BLOCKS[STONE].tiles[0] === 346 && BLOCKS[STONE].drop === NETHERRACK && BLOCKS[STONE].name === '下界岩',
  '下界会话承载块换装（STONE 外观/掉落 → 下界岩；ID=3 不变，网格/碰撞语义不变）');

/* ===== 5. genChunkData 下界落格 ===== */
const data = genChunkData(0, 0) as Uint8Array;
check(data.length === 16 * 16 * H, `区块数据 16×16×${H}`);
const bidx = (lx: number, y: number, lz: number): number => lx + lz * 16 + y * 256;
// 顶部 4 层基岩顶盖（H-4..H-1）
let roofOk = true;
for (const [lx, lz] of [[0, 0], [7, 9], [15, 15], [3, 12]] as const) {
  for (let y = H - 4; y < H; y++) if (data[bidx(lx, y, lz)] !== BEDROCK) roofOk = false;
}
check(roofOk, '顶部 4 层 BEDROCK 顶盖');
// 列语义：y=0 实心（下界岩承载）；h 处实心（承载块或辉光岩点缀）；h+1..SEA-2 岩浆（h < SEA-2 时）；SEA-2 以上（顶盖下）空气
let columnOk = true, lavaOk = true, airOk = true, solidSurface = true;
for (let i = 0; i < 24; i++) {
  const lx = (i * 7) % 16, lz = (i * 11) % 16;
  const h = heightAt(lx, lz);
  if (data[bidx(lx, 0, lz)] === AIR) columnOk = false;
  const surf = data[bidx(lx, h, lz)];
  if (surf !== STONE && surf !== GLOWSTONE) solidSurface = false; // 承载块（STONE）/ MAGMA 点缀（GLOWSTONE）
  for (let y = h + 1; y <= SEA - 2; y++) if (data[bidx(lx, y, lz)] !== LAVA) lavaOk = false;
  if (h < SEA - 3 && data[bidx(lx, SEA + 5, lz)] !== AIR) airOk = false; // 顶盖下方远离地表处为空气
}
check(columnOk, '柱底实心（下界岩承载）');
check(solidSurface, '地表为承载块/辉光岩点缀');
check(lavaOk, `岩浆海：h+1..SEA-2 全为 LAVA（SEA=${SEA}）`);
check(airOk, 'SEA-2 以上（顶盖下）为空气');
// MAGMA 点缀确定性：同种子同区块撒点一致（hash2，禁 Math.random）
const data2 = genChunkData(0, 0) as Uint8Array;
let dotOk = true;
for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
  if (data[bidx(lx, 40, lz)] !== data2[bidx(lx, 40, lz)]) dotOk = false;
}
check(dotOk, 'genChunkData 确定性（同种子重放一致）');

console.log(JSON.stringify({ checks, status: 'PASS' }));
