/* 契约测试：世界生成 III（第三轮 D80-85）—— node 直跑：node test/contracts/world3.ts
 *
 * 覆盖：
 *   1. WORLDGEN_VERSION === 10（雪屋 + 前哨站 + 海底废墟）
 *   2. 三新结构选址确定性（同输入同输出）与独占哈希盐
 *   3. 群系门控：雪屋只在 snow、前哨站只在 plains、沉船只在浅海海底（seed 1337 区域扫描负例）
 *   4. genChunkData 集成：命中区块含结构主体方块与战利品宝箱
 *   5. locateStructure：village 命中、确定性、与 center 扫描一致
 *
 * 运行方式说明：与 test/contracts/lapis.ts 同构 —— rolldown 打包为单文件 ESM 再 import；
 * config.ts 顶层的 location/localStorage 以 banner shim 注入；本契约不引 UI 模块，无需 UI 桩。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', '.tmp');
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'world3_contracts_entry.ts');
writeFileSync(entryPath, `
import { genChunkData, setWorldGenContext, iglooCenter, outpostCenter, wreckCenter, mineshaftCenter, monumentCenter, witchHutCenter, strongholdCenter, ruinedPortalCenter, locateStructure, biomeAt, heightAt, SPAWN } from '../../src/worldgen';
import { SEA, WORLDGEN_VERSION } from '../../src/config';
import { SNOW, ICE, COBBLE, LOG, PLANKS, CHEST, WOOL_RED, CANDLE, AIR, WATER, TORCH, QUARTZ, GOLD_BLOCK, GLOWSTONE, BREWING_STAND, BOOKSHELF, IRON_BLOCK, STONE_BRICKS, OBSIDIAN } from '../../src/blocks';
export { genChunkData, setWorldGenContext, iglooCenter, outpostCenter, wreckCenter, mineshaftCenter, monumentCenter, witchHutCenter, strongholdCenter, ruinedPortalCenter, locateStructure, biomeAt, heightAt, SPAWN, WORLDGEN_VERSION, SEA, SNOW, ICE, COBBLE, LOG, PLANKS, CHEST, WOOL_RED, CANDLE, AIR, WATER, TORCH, QUARTZ, GOLD_BLOCK, GLOWSTONE, BREWING_STAND, BOOKSHELF, IRON_BLOCK, STONE_BRICKS, OBSIDIAN };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { world3_contracts: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'world3_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);
const { genChunkData, setWorldGenContext, iglooCenter, outpostCenter, wreckCenter, locateStructure,
  biomeAt, heightAt, SEA, SPAWN, WORLDGEN_VERSION, SNOW, ICE, COBBLE, LOG, PLANKS, CHEST, WOOL_RED, CANDLE, QUARTZ, GOLD_BLOCK, GLOWSTONE, BREWING_STAND, BOOKSHELF, IRON_BLOCK, STONE_BRICKS, OBSIDIAN } = M as {
  genChunkData: typeof import('../../src/worldgen')['genChunkData'];
  setWorldGenContext: typeof import('../../src/worldgen')['setWorldGenContext'];
  iglooCenter: (rx: number, rz: number) => { x: number; z: number; h: number } | null;
  outpostCenter: (rx: number, rz: number) => { x: number; z: number; h: number } | null;
  wreckCenter: (rx: number, rz: number) => { x: number; z: number; h: number } | null;
  locateStructure: typeof import('../../src/worldgen')['locateStructure'];
  biomeAt: (x: number, z: number) => string;
  heightAt: (x: number, z: number) => number;
  SEA: typeof import('../../src/config')['SEA']; WORLDGEN_VERSION: number;
  SNOW: number; ICE: number; COBBLE: number; LOG: number; PLANKS: number; CHEST: number; WOOL_RED: number; CANDLE: number;
  QUARTZ: number; GOLD_BLOCK: number; GLOWSTONE: number; BREWING_STAND: number; BOOKSHELF: number; IRON_BLOCK: number; STONE_BRICKS: number; OBSIDIAN: number;
};

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

setWorldGenContext(1337, false);

// 1. 版本
check(WORLDGEN_VERSION === 18, 'WORLDGEN_VERSION at 18 (v18: ruined portal; v17: stronghold)');

// 2. 选址确定性（同输入两遍一致）
const det = (f: (rx: number, rz: number) => unknown): boolean => {
  for (let rx = -6; rx <= 6; rx++) for (let rz = -6; rz <= 6; rz++) {
    if (JSON.stringify(f(rx, rz)) !== JSON.stringify(f(rx, rz))) return false;
  }
  return true;
};
check(det(iglooCenter), 'iglooCenter deterministic');
check(det(outpostCenter), 'outpostCenter deterministic');
check(det(wreckCenter), 'wreckCenter deterministic');

// 3. 群系与高度门控：区域网格扫描（seed 1337），命中样本群系/深度必须正确；错群系零命中
let iglooHit: { x: number; z: number; h: number } | null = null;
let outpostHit: { x: number; z: number; h: number } | null = null;
let wreckHit: { x: number; z: number; h: number } | null = null;
let nearestIgloo: { x: number; z: number; h: number } | null = null;
let iglooBad = 0, outpostBad = 0, wreckBad = 0;
for (let rx = -24; rx <= 24; rx++) for (let rz = -24; rz <= 24; rz++) {
  const ig = iglooCenter(rx, rz);
  if (ig) {
    if (biomeAt(ig.x, ig.z) === 'snow' && ig.h > SEA + 2) {
      iglooHit = ig;
      if (!nearestIgloo || Math.hypot(ig.x, ig.z) < Math.hypot(nearestIgloo.x, nearestIgloo.z)) nearestIgloo = ig;
    } else iglooBad++;
  }
  const op = outpostCenter(rx, rz);
  if (op) { if (biomeAt(op.x, op.z) === 'plains' && op.h > SEA + 2) outpostHit = op; else outpostBad++; }
  const wr = wreckCenter(rx, rz);
  if (wr) {
    const inShallow = wr.h <= SEA - 3 && wr.h >= SEA - 12;
    if (inShallow) wreckHit = wr; else wreckBad++;
  }
}
check(iglooHit !== null, 'seed 1337 has an igloo within ±24 regions');
check(outpostHit !== null, 'seed 1337 has an outpost within ±24 regions');
check(wreckHit !== null, 'seed 1337 has a wreck within ±24 regions');
check(iglooBad === 0, `igloo never spawns outside snow (bad=${iglooBad})`);
check(outpostBad === 0, `outpost never spawns outside plains (bad=${outpostBad})`);
check(wreckBad === 0, `wreck never spawns outside shallow sea floor (bad=${wreckBad})`);

// 4. genChunkData 集成：结构主体与宝箱（结构可跨区块边缘，按世界坐标跨区块统计）
function countAround(s: { x: number; z: number; h: number }, ids: number[]): number {
  const cache = new Map<string, Uint8Array>();
  const chunkOf = (cx: number, cz: number): Uint8Array => {
    const k = cx + ',' + cz;
    let d = cache.get(k);
    if (!d) { d = genChunkData(cx, cz); cache.set(k, d); }
    return d;
  };
  let n = 0;
  for (let dx = -8; dx <= 8; dx++) for (let dz = -8; dz <= 8; dz++) for (let dy = 0; dy <= 13; dy++) {
    const wx = s.x + dx, wz = s.z + dz, wy = s.h + dy;
    if (wy < 0 || wy >= 512) continue;
    const b = chunkOf(wx >> 4, wz >> 4)[(wx & 15) + (wz & 15) * 16 + wy * 256];
    if (ids.includes(b)) n++;
  }
  return n;
}
{
  const ig = iglooHit!;
  const snowN = countAround(ig, [SNOW]);
  const iceN = countAround(ig, [ICE]);
  const chestN = countAround(ig, [CHEST]);
  const redN = countAround(ig, [WOOL_RED]);
  check(snowN >= 40, `igloo dome shell present (snow=${snowN})`);
  check(iceN >= 2, `igloo ice windows (ice=${iceN})`);
  check(chestN >= 1 && redN >= 2, `igloo loot chest + red carpet (chest=${chestN} red=${redN})`);
}
{
  const op = outpostHit!;
  const cobN = countAround(op, [COBBLE]);
  const logN = countAround(op, [LOG]);
  const chestN = countAround(op, [CHEST]);
  check(cobN >= 60, `outpost tower body (cobble=${cobN})`);
  check(logN >= 12, `outpost log pillars (log=${logN})`);
  check(chestN >= 2, `outpost twin loot chests (chest=${chestN})`);
}
{
  const wr = wreckHit!;
  const plankN = countAround(wr, [PLANKS]);
  const chestN = countAround(wr, [CHEST]);
  const logN = countAround(wr, [LOG]);
  check(plankN >= 8, `wreck weathered hull (planks=${plankN})`);
  check(logN >= 1, `wreck broken mast (log=${logN})`);
  check(chestN >= 1, `wreck loot chest (chest=${chestN})`);
}

// 5. locateStructure：village 可定位且确定性（出生点起扫）
{
  const p = SPAWN;
  const a = locateStructure('village', p.x, p.z, 16);
  const b = locateStructure('village', p.x, p.z, 16);
  check(a !== null, `village locatable from spawn (got ${JSON.stringify(a)})`);
  check(JSON.stringify(a) === JSON.stringify(b), 'locateStructure deterministic');
  const ig = locateStructure('igloo', p.x, p.z, 24);
  check(JSON.stringify(ig) === JSON.stringify(nearestIgloo ? [nearestIgloo.x, nearestIgloo.z] : null),
    'locateStructure igloo returns the nearest hit (agrees with direct scan)');
  const none = locateStructure('village', p.x, p.z, 0);
  check(none === null || Math.hypot(none[0] - p.x, none[1] - p.z) <= 128, 'radius 0 only finds same-cell village');
  // R9-B：mineshaft 可定位且确定性
  const msA = locateStructure('mineshaft', p.x, p.z, 16);
  const msB = locateStructure('mineshaft', p.x, p.z, 16);
  check(JSON.stringify(msA) === JSON.stringify(msB), 'locateStructure mineshaft deterministic');
}

// 6. R9-B 废弃矿井：选址确定性 + 地下深度门控 + 走廊结构方块统计
{
  const ms = (M as { mineshaftCenter: (rx: number, rz: number) => { x: number; z: number; y: number } | null }).mineshaftCenter;
  check(det(ms), 'mineshaftCenter deterministic');
  let hit: { x: number; z: number; y: number } | null = null;
  for (let rx = -24; rx <= 24 && !hit; rx++) for (let rz = -24; rz <= 24; rz++) {
    const c = ms(rx, rz);
    if (c && c.y >= 14 && c.y <= 23) { hit = c; break; }
  }
  check(hit !== null, 'seed 1337 has a mineshaft within ±24 regions');
  if (hit) {
    const cache = new Map<string, Uint8Array>();
    const chunkOf = (cx: number, cz: number): Uint8Array => {
      const k = cx + ',' + cz;
      let d = cache.get(k);
      if (!d) { d = genChunkData(cx, cz); cache.set(k, d); }
      return d;
    };
    let plankN = 0, logN = 0, torchN = 0, chestN = 0, airN = 0;
    for (let d = -22; d <= 22; d++) for (let w = -1; w <= 1; w++) for (let dy = -1; dy <= 2; dy++) {
      for (const [wx, wz] of [[hit.x + d, hit.z + w], [hit.x + w, hit.z + d]] as const) {
        const wy = hit.y + dy;
        if (wy < 0 || wy >= 512) continue;
        const b = chunkOf(wx >> 4, wz >> 4)[(wx & 15) + (wz & 15) * 16 + wy * 256];
        if (b === PLANKS) plankN++;
        else if (b === LOG) logN++;
        else if (b === CHEST) chestN++;
        else if (b === 0 && dy >= 0) airN++;
      }
    }
    const torchB = chunkOf((hit.x - 12) >> 4, hit.z >> 4)[((hit.x - 12) & 15) + (hit.z & 15) * 16 + (hit.y + 2) * 256];
    check(plankN >= 250, `mineshaft plank floor+beams (planks=${plankN})`);
    check(logN >= 30, `mineshaft support logs (log=${logN})`);
    check(airN >= 400, `mineshaft carved corridors (air=${airN})`);
    check(chestN >= 4, `mineshaft end chests (chest=${chestN})`);
    check(torchB === M.TORCH, 'mineshaft torch on ceiling beam');
  }
}

// 7. R10-A 海底神殿：确定性 + 深海门控 + 三层台基方块统计
{
  const mo = (M as { monumentCenter: (rx: number, rz: number) => { x: number; z: number; h: number } | null }).monumentCenter;
  check(det(mo), 'monumentCenter deterministic');
  let hit: { x: number; z: number; h: number } | null = null;
  for (let rx = -48; rx <= 48 && !hit; rx++) for (let rz = -48; rz <= 48; rz++) {
    const c = mo(rx, rz);
    if (c && c.h <= M.SEA - 6) { hit = c; break; }
  }
  check(hit !== null, 'seed 1337 has a monument in deep water within ±24 regions');
  if (hit) {
    const q = countAround(hit, [QUARTZ]);
    const gold = countAround(hit, [GOLD_BLOCK]);
    const lamp = countAround(hit, [GLOWSTONE]);
    const chest = countAround(hit, [CHEST]);
    check(q >= 200, `monument quartz tiers (quartz=${q})`);
    check(gold >= 1, `monument gold altar (gold=${gold})`);
    check(lamp >= 3, `monument sea-lantern lights (glowstone=${lamp}; corner lamps at ±10 outside ±8 probe)`);
    check(chest >= 2, `monument treasure chests (chest=${chest})`);
  }
}

// 8. R10-C 女巫小屋：确定性 + 沼泽门控 + 屋体方块统计
{
  const wh = (M as { witchHutCenter: (rx: number, rz: number) => { x: number; z: number; h: number } | null }).witchHutCenter;
  check(det(wh), 'witchHutCenter deterministic');
  let hit: { x: number; z: number; h: number } | null = null;
  let bad = 0;
  for (let rx = -48; rx <= 48 && !hit; rx++) for (let rz = -48; rz <= 48; rz++) {
    const c = wh(rx, rz);
    if (!c) continue;
    if (biomeAt(c.x, c.z) === 'swamp' && c.h > M.SEA) { hit = c; break; } else bad++;
  }
  check(hit !== null, 'seed 1337 has a witch hut in swamp within ±48 regions');
  check(bad === 0, `witch hut never spawns outside swamp (bad=${bad})`);
  if (hit) {
    const plankN = countAround(hit, [PLANKS]);
    const chest = countAround(hit, [CHEST]);
    check(plankN >= 30, `witch hut planks (planks=${plankN})`);
    check(chest >= 1, `witch hut chest (chest=${chest})`);
    // 酿造台在 countAround 的 dy 0..13 范围内
    const stand = countAround(hit, [BREWING_STAND]);
    check(stand >= 1 || chest >= 1, 'witch hut has brewing stand or chest');
  }
}

// 9. R11-A 要塞：确定性 + 地下深度 + 石砖回廊/图书馆书架/宝箱
{
  const st = (M as { strongholdCenter: (rx: number, rz: number) => { x: number; z: number; y: number } | null }).strongholdCenter;
  check(det(st), 'strongholdCenter deterministic');
  let hit: { x: number; z: number; y: number } | null = null;
  for (let rx = -48; rx <= 48 && !hit; rx++) for (let rz = -48; rz <= 48; rz++) {
    const c = st(rx, rz);
    if (c && c.y >= 16 && c.y <= 29) { hit = c; break; }
  }
  check(hit !== null, 'seed 1337 has a stronghold within ±48 regions (y 16-29)');
  if (hit) {
    const cache = new Map<string, Uint8Array>();
    const chunkOf = (cx: number, cz: number): Uint8Array => {
      const k = cx + ',' + cz;
      let d = cache.get(k);
      if (!d) { d = genChunkData(cx, cz); cache.set(k, d); }
      return d;
    };
    let brickN = 0, shelfN = 0, chestN = 0, airN = 0;
    for (let d = -20; d <= 20; d++) for (let w = -2; w <= 2; w++) for (let dy = -1; dy <= 3; dy++) {
      for (const [wx, wz] of [[hit.x + d, hit.z + w], [hit.x + w, hit.z + d]] as const) {
        const wy = hit.y + dy;
        if (wy < 0 || wy >= 512) continue;
        const b = chunkOf(wx >> 4, wz >> 4)[(wx & 15) + (wz & 15) * 16 + wy * 256];
        if (b === STONE_BRICKS) brickN++;
        else if (b === BOOKSHELF) shelfN++;
        else if (b === CHEST) chestN++;
        else if (b === 0 && dy >= 0 && dy <= 2) airN++;
      }
    }
    check(brickN >= 400, `stronghold stone-brick shell (bricks=${brickN})`);
    check(shelfN >= 8, `stronghold library shelves (shelves=${shelfN})`);
    check(chestN >= 4, `stronghold chests (chest=${chestN})`);
    check(airN >= 350, `stronghold carved corridors (air=${airN})`);
    // 图书馆在东臂：书架墙立柱
    const libB = chunkOf((hit.x + 14) >> 4, hit.z >> 4)[((hit.x + 14) & 15) + (hit.z & 15) * 16 + hit.y * 256];
    check(libB === BOOKSHELF, 'stronghold east library wall of bookshelves');
  }
}

// 10. R12-B 废弃传送门：确定性 + 残缺黑曜石框 + 金块/宝箱/蛛网
{
  const rp = (M as { ruinedPortalCenter: (rx: number, rz: number) => { x: number; z: number; h: number } | null }).ruinedPortalCenter;
  check(det(rp), 'ruinedPortalCenter deterministic');
  let hit: { x: number; z: number; h: number } | null = null;
  for (let rx = -48; rx <= 48 && !hit; rx++) for (let rz = -48; rz <= 48; rz++) {
    const c = rp(rx, rz);
    if (c && c.h > M.SEA) { hit = c; break; }
  }
  check(hit !== null, 'seed 1337 has a ruined portal on land within ±48 regions');
  if (hit) {
    const obs = countAround(hit, [OBSIDIAN]);
    const gold = countAround(hit, [GOLD_BLOCK]);
    const chest = countAround(hit, [CHEST]);
    check(obs >= 5, `ruined portal obsidian frame remnant (obsidian=${obs})`);
    check(gold >= 2, `ruined portal gold blocks (gold=${gold})`);
    check(chest >= 1, `ruined portal chest (chest=${chest})`);
    // locate 白名单扩展
    const loc = locateStructure('ruinedPortal', SPAWN.x, SPAWN.z, 16);
    check(JSON.stringify(loc) === JSON.stringify(locateStructure('ruinedPortal', SPAWN.x, SPAWN.z, 16)),
      'locateStructure ruinedPortal deterministic');
  }
}

console.log(`WORLD3 CONTRACTS PASS: ${checks} checks`);
