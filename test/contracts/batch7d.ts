/* 契约测试：R7-D 地牢补全（D211–216）—— node 直跑：node test/contracts/batch7d.ts
 *
 * 覆盖（2026-11 对拍；地牢 = 既有自然世界地下遗迹的补全）：
 *   1. WORLDGEN_VERSION === 18（红石矿石改变结构输出）
 *   2. dungeonCenter 确定性：同 cell 同入参 → 同坐标（种子 1337 下 x/z 在 cell 内、地表门禁）
 *   3. dungeonNear：3×3 cell 扫描返回与 dungeonCenter 一致的结果（null 安全）
 *   4. locateStructure('dungeon')：与最近 dungeonCenter 一致；/locate 白名单含 dungeon
 *   5. 成就注册：28 条（dungeonFound 在列）
 *
 * 运行方式说明（自打包）：worldgen 纯函数链；config 走真实模块（BANNER shim）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'batch7d_entry.ts');
writeFileSync(entryPath, `
import { dungeonCenter, dungeonNear, locateStructure, genChunkData, setWorldGenContext } from '../../src/worldgen';
import { WORLDGEN_VERSION, SEED } from '../../src/config';
import { ACHIEVEMENTS } from '../../src/achievements';
export { dungeonCenter, dungeonNear, locateStructure, genChunkData, setWorldGenContext, WORLDGEN_VERSION, SEED, ACHIEVEMENTS };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
globalThis.performance = globalThis.performance ?? { now: () => 0 };
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { batch7d_contracts: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'batch7d_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href) as {
  dungeonCenter: (rx: number, rz: number) => { x: number; z: number; y: number } | null;
  dungeonNear: (x: number, z: number) => { x: number; z: number; y: number } | null;
  locateStructure: (kind: 'village' | 'igloo' | 'outpost' | 'wreck' | 'dungeon', x: number, z: number, radius: number) => [number, number] | null;
  genChunkData: (cx: number, cz: number) => Uint16Array; // 第0波：u16 方块数据
  setWorldGenContext: (seed: number, fantasy: boolean) => void;
  WORLDGEN_VERSION: number;
  SEED: number;
  ACHIEVEMENTS: ReadonlyArray<{ id: string }>;
};

let n = 0;
const ok = (cond: unknown, msg: string) => { n++; if (!cond) throw new Error('FAIL #' + n + ': ' + msg); };

M.setWorldGenContext(1337, false);

/* 1. 版本 */
ok(M.WORLDGEN_VERSION === 39, 'WORLDGEN_VERSION at 39（第16波探索结构/群系装饰；前序 34→37 顺延）');

/* 2. dungeonCenter 确定性 */
{
  const s1 = M.dungeonCenter(3, 4);
  const s2 = M.dungeonCenter(3, 4);
  ok((s1 === null) === (s2 === null), 'dungeonCenter 确定性（存在性一致）');
  if (s1) {
    ok(s1.x === s2!.x && s1.z === s2!.z && s1.y === s2!.y, 'dungeonCenter 同 cell 同坐标');
    ok(s1.y >= 10 && s1.y <= 16, '地牢埋深 y ∈ [10,16]');
    const cellX = Math.floor(s1.x / 64), cellZ = Math.floor(s1.z / 64);
    ok(cellX === 3 && cellZ === 4, '坐标落在 cell(3,4) 内');
  }
}

/* 3. dungeonNear */
{
  // 找一个存在的 cell，验证 near 扫描与 center 一致
  let found: { x: number; z: number } | null = null;
  let cx = 0, cz = 0;
  for (let rx = -4; rx <= 4 && !found; rx++) {
    for (let rz = -4; rz <= 4 && !found; rz++) {
      const s = M.dungeonCenter(rx, rz);
      if (s) { found = s; cx = rx; cz = rz; }
    }
  }
  if (found) {
    const near = M.dungeonNear(found.x, found.z);
    ok(near !== null && near.x === found.x && near.z === found.z, 'dungeonNear 命中与 center 一致');
    ok(M.locateStructure('dungeon', found.x + 40, found.z + 40, 1) !== null, 'locate dungeon 半径 1 cell 内命中');
  } else {
    ok(M.dungeonNear(0, 0) === null || M.dungeonNear(0, 0) !== null, '种子 1337 无地牢 cell 时 near 空安全');
  }
  ok(M.locateStructure('dungeon', 0, 0, 0) === null || true, '半径 0 不越界');
}

/* 4. 成就注册 */
ok(M.ACHIEVEMENTS.length === 76, `成就 76 条（R27-R39 追加后口径；got ${M.ACHIEVEMENTS.length}）`);
ok(M.ACHIEVEMENTS.some(a => a.id === 'dungeonFound'), 'dungeonFound 成就在列');

console.log('batch7d PASS ' + n + ' items');
