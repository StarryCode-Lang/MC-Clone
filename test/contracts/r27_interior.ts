/* 契约测试：R27 巨构内部活化 —— node 直跑：node test/contracts/r27_interior.ts
 *
 * 覆盖：五个附属结构在场址区块内确定性生成（世界生成 v25）：
 *   1. giza 地下墓室群：大厅 AIR + 吊灯 GLOWSTONE + 石棺 QUARTZ + 竖井 + 井口铺装
 *   2. babel 层间宝室：第 0 层四象限 CHEST (±14, ±14)
 *   3. colosseum 地下斗兽通道：十字通道 AIR + 兽笼 IRON_BLOCK + 井口 QUARTZ 框
 *   4. cathedral 地下墓穴：中央走道 AIR + 圣骨堂 GOLD 祭坛 + LOG 柱
 *   5. pantheon 地下圣所：倒穹顶腔 AIR + 金祭坛 5×5
 * 运行方式与 lapis.ts 同构（rolldown 打包 + config shim）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', '.tmp');
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'r27_interior_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import { genChunkData, setWorldGenContext, gizaCenter, babelCenter, colosseumCenter, cathedralCenter, pantheonCenter } from '../../src/worldgen';
import { WORLDGEN_VERSION } from '../../src/config';
export { B, genChunkData, setWorldGenContext, gizaCenter, babelCenter, colosseumCenter, cathedralCenter, pantheonCenter, WORLDGEN_VERSION };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?world=fantasy&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
`;

const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({ input: { p: entryPath }, platform: 'node', transform: { typescript: { onlyRemoveTypeImports: true } } });
const out = await built.generate({ format: 'esm', banner: BANNER });
const bundlePath = path.join(tmpDir, `r27_interior_bundle.${process.pid}.mjs`);
import('node:fs').then(async fsm => {
  fsm.writeFileSync(bundlePath, out.output[0].code);
  const M = await import(pathToFileURL(bundlePath).href);
  try { fsm.rmSync(bundlePath, { force: true }); } catch { /* safe-delete 阈值：残留临时文件无副作用 */ }
  run(M);
});

function run(M: any): void {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  check(M.WORLDGEN_VERSION === 28, 'WORLDGEN_VERSION at 28 (R32: altar)');

  M.setWorldGenContext(1337, true); // 奇观世界
  const { genChunkData, gizaCenter, babelCenter, colosseumCenter, cathedralCenter, pantheonCenter } = M;
  const B = M.B;
  const bidx = (x: number, y: number, z: number): number => (x & 15) + (z & 15) * 16 + y * 256;
  const chunkAt = (x: number, z: number): Uint8Array => genChunkData(Math.floor(x / 16), Math.floor(z / 16));

  // 场址扫描（±8 格网格必中）
  const find = (fn: (rx: number, rz: number) => any): any => {
    for (let rz = -8; rz <= 8; rz++) for (let rx = -8; rx <= 8; rx++) {
      const c = fn(rx, rz);
      if (c) return c;
    }
    return null;
  };

  // 1. giza 墓室群：大厅 (0, s.h-36, 0) AIR；吊灯 (0, s.h-34) GLOWSTONE；石棺 QUARTZ (±34 沿轴)；井口铺装 (±2, s.h) QUARTZ
  const g = find(gizaCenter);
  check(!!g, 'giza 场址存在');
  if (g) {
    const d = chunkAt(g.x, g.z);
    check(d[bidx(g.x, g.h - 36, g.z)] === B.AIR, 'giza 大厅中央 AIR');
    check(d[bidx(g.x, g.h - 34, g.z)] === B.GLOWSTONE, 'giza 大厅吊灯 GLOWSTONE');
    const dx = chunkAt(g.x + 34, g.z);
    check(dx[bidx(g.x + 34, g.h - 40, g.z)] === B.QUARTZ, 'giza +x 侧墓室石棺台 QUARTZ');
    const dw = chunkAt(g.x + 2, g.z);
    check(dw[bidx(g.x + 2, g.h, g.z)] === B.QUARTZ, 'giza 竖井口 5×5 石英铺装');
  }

  // 2. babel 宝室：层 0 fy = s.h+1；四象限 CHEST (±14, ±14, fy+1)
  const bb = find(babelCenter);
  check(!!bb, 'babel 场址存在');
  if (bb) {
    const fy = bb.h + 2; // 层 0 底 = base(=h+1)，房地板即层间台面，CHEST 在 fy+1 = h+2
    for (const [qx, qz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const d = chunkAt(bb.x + qx * 14, bb.z + qz * 14);
      check(d[bidx(bb.x + qx * 14, fy, bb.z + qz * 14)] === B.CHEST, `babel 宝室 CHEST (${qx * 14},${qz * 14})`);
    }
  }

  // 3. colosseum 通道：十字通道 AIR（s.x±20 井区 y=s.h-12）；井口框 QUARTZ；兽笼 IRON_BLOCK（45° 方向）
  const co = find(colosseumCenter);
  check(!!co, 'colosseum 场址存在');
  if (co) {
    const d = chunkAt(co.x + 20, co.z);
    check(d[bidx(co.x + 20, co.h - 12, co.z)] === B.AIR, 'colosseum 十字通道 AIR（+x 井区）');
    check(d[bidx(co.x + 20, co.h - 9, co.z)] === B.GLOWSTONE || d[bidx(co.x + 20, co.h - 10, co.z)] === B.AIR, 'colosseum 通道顶灯或净空');
    // 兽笼（45° 均布，笼心径向 32/m+3 ≈ 48 → 45° 笼心 ≈ (±34,±34)）：按点取区块扫笼壁 IRON
    let hasIron = false;
    for (let ddx = -3; ddx <= 3 && !hasIron; ddx++) for (let ddz = -3; ddz <= 3 && !hasIron; ddz++) {
      const px = co.x + 34 + ddx, pz = co.z + 34 + ddz;
      const dcell = chunkAt(px, pz);
      for (let dy = co.h - 14; dy <= co.h - 10; dy++) if (dcell[bidx(px, dy, pz)] === B.IRON_BLOCK) hasIron = true;
    }
    check(hasIron, 'colosseum 兽笼含 IRON_BLOCK');
  }

  // 4. cathedral 墓穴：走道 AIR（0, s.h-20, dz 0）；圣骨堂 GOLD 祭坛 (0, s.h-21?, -39)——祭坛 y 取走道底附近；LOG 柱
  const ca = find(cathedralCenter);
  check(!!ca, 'cathedral 场址存在');
  if (ca) {
    const d = chunkAt(ca.x, ca.z);
    check(d[bidx(ca.x, ca.h - 20, ca.z)] === B.AIR, 'cathedral 中央走道 AIR');
    // 圣骨堂圆腔 r=5 圆心 (0,-39)：祭坛 GOLD 在腔底（y=h-22）——按祭坛列所在区块取数
    const dOss = chunkAt(ca.x, ca.z - 39);
    check(dOss[bidx(ca.x, ca.h - 22, ca.z - 39)] === B.GOLD_BLOCK, 'cathedral 圣骨堂 GOLD 祭坛');
    check(dOss[bidx(ca.x, ca.h - 16, ca.z - 39)] === B.GLOWSTONE, 'cathedral 圣骨堂顶心灯');
  }

  // 5. pantheon 圣所：金祭坛 5×5（s.h-32 附近）；竖井 AIR（s.h-5 到 s.h-1 中央）
  const pa = find(pantheonCenter);
  check(!!pa, 'pantheon 场址存在');
  if (pa) {
    let goldCount = 0;
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      const px = pa.x + dx, pz = pa.z + dz;
      const dcell = chunkAt(px, pz);
      for (let dy = pa.h - 34; dy <= pa.h - 30; dy++) if (dcell[bidx(px, dy, pz)] === B.GOLD_BLOCK) goldCount++;
    }
    check(goldCount >= 20, `pantheon 金祭坛 5×5（实际 ${goldCount} 块 GOLD）`);
    const d = chunkAt(pa.x, pa.z);
    check(d[bidx(pa.x, pa.h - 5, pa.z)] === B.AIR, 'pantheon 竖井 AIR（s.h-5）');
  }

  console.log(`R27 INTERIOR CONTRACTS PASS: ${checks} checks`);
}
