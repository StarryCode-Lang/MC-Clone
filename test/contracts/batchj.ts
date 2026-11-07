/* 契约测试：世界生成结构补完（排期裁撤项）——丛林神庙 + 村庄铁匠铺（D48）——
 * node 直跑：node test/contracts/batchj.ts
 *
 * 覆盖（布局为官方近似，见 worldgen.ts 注释；不实抓 wiki）：
 *   1. WORLDGEN_VERSION === 9（新结构改变地形输出 → 版本递增，缓存/存档整体失效）
 *   2. jungleTempleCenter 门控：非丛林群系返回 null、海平面以上、四向 ±11 平整度 ≤4、
 *      自然世界限定（同种子 fantasy 上下文全量返回 null）、经验证平原区内无神庙中心
 *   3. 丛林神庙盖章：13x13 苔石/圆石殿体、南门敞开、战利品宝箱与蜡烛就位
 *      （宝箱战利品为按坐标通用填充：chest.ts getChest 首次访问走 genLoot）
 *   4. 村庄铁匠铺：villageSmithyCenter 确定性（同参同果、纯哈希无 Math.random）、
 *      村庄内 FURNACE + 战利品 CHEST 标记（旧村庄盖章路径无熔炉，FURNACE 即铁匠铺标记）、
 *      圆石地板 / 木板墙 / 南门
 *
 * 运行方式：同 batchf —— rolldown 自打包；worldgen 及其依赖（config/blocks/
 * blocktables/noise/wasm registry）全部真实无桩（与 tools/structure_parity_check 同构，
 * 仅需 config 顶层 location/localStorage 的 banner shim）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', '.tmp');
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'batchj_entry.ts');
writeFileSync(entryPath, `
import { WORLDGEN_VERSION, SEA } from '../../src/config';
import { jungleTempleCenter, villageCenter, villageSmithyCenter, genChunkData, biomeAt, heightAt, setWorldGenContext, SPAWN } from '../../src/worldgen';
import { FURNACE, CHEST, MOSS_COBBLE, COBBLE, PLANKS, CANDLE, AIR } from '../../src/blocks';
export const wg = { WORLDGEN_VERSION, SEA, jungleTempleCenter, villageCenter, villageSmithyCenter, genChunkData, biomeAt, heightAt, setWorldGenContext, SPAWN };
export const blk = { FURNACE, CHEST, MOSS_COBBLE, COBBLE, PLANKS, CANDLE, AIR };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
try { globalThis.navigator = globalThis.navigator || { hardwareConcurrency: 4 }; } catch (e) { /* Node 21+ navigator 只读 */ }
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { batchj: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'batchj.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

/* 区块读取助手：genChunkData 按需生成并缓存（与 worldgen.bidx 同式） */
const chunkCache = new Map<string, Uint8Array>();
function blockAtGen(x: number, y: number, z: number): number {
  const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
  const k = cx + ',' + cz;
  let d = chunkCache.get(k);
  if (!d) { d = M.wg.genChunkData(cx, cz); chunkCache.set(k, d); }
  return d[(x & 15) + (z & 15) * 16 + y * 256];
}

/* ============ 1. 版本（D48）============ */
check(M.wg.WORLDGEN_VERSION === 12, 'WORLDGEN_VERSION at 12 (R7-D dungeon cobweb enrichment; v11 farm diversification)');

/* ============ 2. 丛林神庙门控 ============ */
M.wg.setWorldGenContext(1337, false); // 自然世界
const SEA = M.wg.SEA as number;

// 粗扫丛林样本点（群系频率 ~0.0011，步长 128 足够命中斑块）
const junglePts: Array<[number, number]> = [];
for (let x = -8000; x <= 8000 && junglePts.length < 6; x += 128)
  for (let z = -8000; z <= 8000 && junglePts.length < 6; z += 128)
    if (M.wg.biomeAt(x, z) === 'jungle') { junglePts.push([x, z]); break; }
check(junglePts.length > 0, 'seed 1337 natural world contains jungle biome samples');

// 中心门控逐条校验：丛林群系 / 海平面以上 / 四向 ±11 平整度 ≤4
let temples = 0;
const templeCells: Array<[number, number]> = [];
for (const [jx, jz] of junglePts) {
  const rx0 = Math.floor(jx / 128), rz0 = Math.floor(jz / 128);
  for (let rz = rz0 - 3; rz <= rz0 + 3; rz++) for (let rx = rx0 - 3; rx <= rx0 + 3; rx++) {
    const s = M.wg.jungleTempleCenter(rx, rz);
    if (!s) continue;
    temples++;
    templeCells.push([rx, rz]);
    check(M.wg.biomeAt(s.x, s.z) === 'jungle', 'temple center gated to jungle biome');
    check(s.h > SEA + 2, 'temple center above sea level');
    check(Math.abs(M.wg.heightAt(s.x + 11, s.z) - s.h) <= 4 && Math.abs(M.wg.heightAt(s.x - 11, s.z) - s.h) <= 4
      && Math.abs(M.wg.heightAt(s.x, s.z + 11) - s.h) <= 4 && Math.abs(M.wg.heightAt(s.x, s.z - 11) - s.h) <= 4,
      'temple ground flatness: |dh| <= 4 within +-11 all directions');
  }
}
check(temples > 0, 'at least one jungle temple center found near jungle samples (seed 1337)');

// 同种子 fantasy 上下文：同一批 cell 全量返回 null（自然遗迹只在自然世界生成）
M.wg.setWorldGenContext(1337, true);
for (const [rx, rz] of templeCells) {
  check(M.wg.jungleTempleCenter(rx, rz) === null, 'fantasy world context: jungleTempleCenter returns null');
}
M.wg.setWorldGenContext(1337, false);

// 非丛林门控：找一片 3x3（间距 96）全为非丛林的平原区，区内若有神庙中心即违约
let plainsPt: [number, number] | null = null;
outer:
for (let x = -8000; x <= 8000 && !plainsPt; x += 256)
  for (let z = -8000; z <= 8000; z += 256) {
    let allPlains = true;
    for (let dx = -1; dx <= 1 && allPlains; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (M.wg.biomeAt(x + dx * 96, z + dz * 96) !== 'plains') { allPlains = false; break; }
    }
    if (allPlains) { plainsPt = [x, z]; break outer; }
  }
check(plainsPt !== null, 'verified all-plains zone found (seed 1337)');
if (plainsPt) {
  const [px, pz] = plainsPt;
  for (let rz = Math.floor((pz - 96) / 128); rz <= Math.floor((pz + 96) / 128); rz++)
    for (let rx = Math.floor((px - 96) / 128); rx <= Math.floor((px + 96) / 128); rx++) {
      const s = M.wg.jungleTempleCenter(rx, rz);
      if (s && Math.abs(s.x - px) <= 96 && Math.abs(s.z - pz) <= 96) {
        check(false, 'non-jungle (verified plains) zone must not produce a temple center');
      }
    }
  checks++;
}

/* ============ 3. 丛林神庙盖章 ============ */
// 取离出生点最远的神庙（stampStructures 对出生点 220 格内有保护区）
const spawn = M.wg.SPAWN as { x: number; z: number };
let stampTarget: { x: number; z: number; h: number } | null = null;
for (const [rx, rz] of templeCells) {
  const s = M.wg.jungleTempleCenter(rx, rz);
  if (!s) continue;
  if (Math.hypot(s.x - spawn.x, s.z - spawn.z) > 260) { stampTarget = s; break; }
}
if (!stampTarget && templeCells.length > 0) stampTarget = M.wg.jungleTempleCenter(templeCells[0]![0], templeCells[0]![1]);
check(stampTarget !== null, 'temple stamp target selected');
if (stampTarget) {
  const t = stampTarget as { x: number; z: number; h: number };
  check(blockAtGen(t.x, t.h + 1, t.z - 2) === M.blk.CHEST, 'temple loot chest placed inside hall');
  check(blockAtGen(t.x - 2, t.h + 1, t.z + 2) === M.blk.CANDLE || blockAtGen(t.x + 2, t.h + 1, t.z + 2) === M.blk.CANDLE,
    'temple candle lighting placed');
  check(blockAtGen(t.x, t.h + 1, t.z + 6) === M.blk.AIR && blockAtGen(t.x, t.h + 2, t.z + 6) === M.blk.AIR,
    'temple south gate open (2 blocks high)');
  const wall = blockAtGen(t.x + 6, t.h + 1, t.z);
  check(wall === M.blk.MOSS_COBBLE || wall === M.blk.COBBLE, 'temple wall is mossy cobble / cobble mix');
  check(blockAtGen(t.x, t.h, t.z) === M.blk.MOSS_COBBLE || blockAtGen(t.x, t.h, t.z) === M.blk.COBBLE,
    'temple floor is mossy cobble / cobble mix');
}

/* ============ 4. 村庄铁匠铺 ============ */
let villages = 0, smithies = 0, smithyVerified = 0;
for (let rz = -12; rz <= 12; rz++) for (let rx = -12; rx <= 12; rx++) {
  const v = M.wg.villageCenter(rx, rz) as { x: number; z: number; h: number; n: number } | null;
  if (!v) continue;
  villages++;
  const sm = M.wg.villageSmithyCenter(v) as { x: number; z: number; h: number } | null;
  if (!sm) continue; // 候选点全落水：本村无铁匠铺（边界）
  const sm2 = M.wg.villageSmithyCenter(v) as { x: number; z: number; h: number } | null;
  check(sm2 !== null && sm2!.x === sm.x && sm2!.z === sm.z && sm2!.h === sm.h, 'smithy spot deterministic (same input -> same spot)');
  smithies++;
  // 盖章标记：旧村庄路径无 FURNACE，出现即铁匠铺；与战利品宝箱/门/地板逐格校验
  const ok = blockAtGen(sm.x - 1, sm.h + 1, sm.z - 1) === M.blk.FURNACE
    && blockAtGen(sm.x + 1, sm.h + 1, sm.z - 1) === M.blk.CHEST
    && blockAtGen(sm.x, sm.h + 1, sm.z + 2) === M.blk.AIR
    && blockAtGen(sm.x, sm.h, sm.z) === M.blk.COBBLE
    && blockAtGen(sm.x + 2, sm.h + 1, sm.z) === M.blk.PLANKS;
  if (ok) smithyVerified++;
}
check(villages > 0, 'natural seed 1337 has villages in scan range');
check(smithies > 0, 'at least one village gets a smithy spot');
check(smithyVerified > 0, 'at least one smithy fully stamped (furnace + loot chest + door + cobble floor + plank wall)');

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
console.log(JSON.stringify({ checks, temples, villages, smithies, smithyVerified, status: 'PASS' }));
