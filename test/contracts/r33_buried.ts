/* 契约测试：R33 埋藏宝藏 —— node 直跑：node test/contracts/r33_buried.ts
 *
 * 被测模块（独立文件，直接 import，无共享文件依赖）：
 *   src/wonder_r33_buried.ts —— BURIED_SALT / buriedCenter / stampBuriedTreasure / buriedLocate
 *
 * 覆盖：
 *   1. 场址判定：奇观世界（setWorldGenContext(1337, true)——奇观世界也一样有海滩）±12 区域
 *      网格扫描命中 ≥1 个场址（海滩带门控过滤率高，未命中则扩大扫描）；且 heightAt ∈ [SEA-1, SEA+2]
 *   2. 埋藏验证：genChunkData(场址区块) 后手动跑 stampBuriedTreasure（extworldgen 通道在
 *      主线程区块创建后重放，契约用假 Chunk 复现），宝箱列 (bx, bh-2, bz) === CHEST
 *      （bh=heightAt(bx,bz)；宝箱单列必在自身区块，恒成立）
 *   3. 四周覆盖：宝箱列 4 邻列 (bh-2) 层 === SAND（区块边缘邻列属邻区块，按本区块内列计，
 *      至少 2 侧）+ (bh-1) 层本列 === SAND（顶部封土）
 *   4. buriedLocate(场址附近点) 返回最近场址（与手动复刻扫描逐一对比）
 *   5. WORLDGEN_VERSION >= 28（宽松）
 *
 * 运行方式与 r32_altar.ts 同构：src 模块以无扩展名说明符互相引用且 config.ts 顶层
 * 访问 location/localStorage，Node 原生 import 无法解析 —— 用项目自带的 rolldown 打包为
 * 单文件 ESM（BANNER 注入浏览器全局 shim）后再 import。
 * 埋藏宝藏未在 worldgen STRUCTURES 注册（走 extworldgen 主线程挂接），genChunkData 只出
 * 地形，场址区块由本契约手动调 A.stampBuriedTreasure 补章后断言。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', '.tmp');
mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：只聚合被测符号（无顶层逻辑）—— */
const entryPath = path.join(tmpDir, 'r33_buried_entry.ts');
writeFileSync(entryPath, `
import * as A from '../../src/wonder_r33_buried';
import * as B from '../../src/blocks';
import { genChunkData, setWorldGenContext, heightAt } from '../../src/worldgen';
import { WORLDGEN_VERSION, SEA } from '../../src/config';
export { A, B, genChunkData, setWorldGenContext, heightAt, WORLDGEN_VERSION, SEA };
`);

/* —— DOM / 浏览器全局 shim（config.ts 顶层需要；打包 banner 在模块求值前注入）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?world=fantasy&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({
  input: { p: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const out = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, `r33_buried_bundle.${process.pid}.mjs`);
writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }

function run(M: any): void {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const A = M.A, B = M.B;
  const bidx = (lx: number, y: number, lz: number): number => lx + lz * 16 + y * 256; // worldgen bidx 镜像

  /* —— 1. 场址扫描（奇观世界：奇观世界也一样有海滩）：命中 + 海滩带门控 —— */
  M.setWorldGenContext(1337, true);
  const SEA = M.SEA as number;
  const sites: any[] = [];
  const collect = (r: number): void => {
    for (let rz = -r; rz <= r; rz++) for (let rx = -r; rx <= r; rx++) {
      const v = A.buriedCenter(rx, rz);
      if (v && !sites.some((q: any) => q.x === v.x && q.z === v.z)) sites.push(v);
    }
  };
  collect(12); // 海滩带门控过滤率高（h ∈ [SEA-1, SEA+2] 窄带），±12 未命中则扩大扫描
  if (sites.length < 1) collect(30);
  check(sites.length >= 1, `奇观世界区域网格扫描命中埋藏宝藏场址（实际 ${sites.length}，40% 区域率 × 海滩带门控）`);
  for (const q of sites.slice(0, 3)) {
    const h = M.heightAt(q.x, q.z);
    check(h >= SEA - 1 && h <= SEA + 2, `场址 (${q.x},${q.z}) 海滩带 heightAt ∈ [SEA-1=${SEA - 1}, SEA+2=${SEA + 2}]（实际 ${h}）`);
  }
  const s = sites[0];

  /* —— 2. 埋藏验证：场址区块补章后宝箱列 (bx, bh-2, bz) === CHEST —— */
  const bx = s.x as number, bz = s.z as number;
  const bh = M.heightAt(bx, bz) as number;
  const cx0 = bx >> 4, cz0 = bz >> 4;
  const d0 = M.genChunkData(cx0, cz0);
  const fc = { cx: cx0, cz: cz0, data: d0, light: null, mesh: null }; // 假 Chunk（stamp 只读 cx/cz/data）
  A.stampBuriedTreasure(fc);
  const lx0 = bx & 15, lz0 = bz & 15;
  check(bh - 2 >= 1 && d0[bidx(lx0, bh - 2, lz0)] === B.CHEST,
    `宝箱列 (bx,bh-2=${bh - 2},bz) === CHEST（实际 ${d0[bidx(lx0, bh - 2, lz0)]}；单宝箱单列必在自身区块）`);

  /* —— 3. 四周覆盖：4 邻列 (bh-2) 层 SAND（本区块内列 ≥2 侧）+ (bh-1) 层封土 —— */
  const nb: [number, number][] = [[bx - 1, bz], [bx + 1, bz], [bx, bz - 1], [bx, bz + 1]];
  let sandSides = 0, inChunkNb = 0;
  for (const [nx, nz] of nb) {
    if ((nx >> 4) !== cx0 || (nz >> 4) !== cz0) continue; // 区块边缘邻列属邻区块（由邻区块 stamp 补）
    inChunkNb++;
    if (d0[bidx(nx & 15, bh - 2, nz & 15)] === B.SAND) sandSides++;
  }
  check(inChunkNb >= 2 && sandSides >= 2,
    `四周 4 邻列 (bh-2) 层 SAND 覆盖（本区块内邻列 ${inChunkNb}，命中 ${sandSides}，≥2 侧）`);
  check(d0[bidx(lx0, bh - 1, lz0)] === B.SAND, `宝箱列顶部 (bh-1=${bh - 1}) 封土 SAND（实际 ${d0[bidx(lx0, bh - 1, lz0)]}）`);

  /* —— 4. buriedLocate：场址附近点返回最近场址（与手动复刻扫描一致）—— */
  const fx = bx + 5, fz = bz - 3;
  const loc = A.buriedLocate(fx, fz);
  check(loc != null && Array.isArray(loc) && loc.length === 2, `buriedLocate(${fx},${fz}) 命中场址（实际 ${loc}）`);
  const r = Math.ceil(128 / 96);
  const rx0 = Math.floor(fx / 96), rz0 = Math.floor(fz / 96);
  let best: any = null, bd = Infinity;
  for (let rx = rx0 - r; rx <= rx0 + r; rx++) for (let rz = rz0 - r; rz <= rz0 + r; rz++) {
    const v = A.buriedCenter(rx, rz);
    if (!v) continue;
    const d = (v.x - fx) * (v.x - fx) + (v.z - fz) * (v.z - fz);
    if (d < bd) { bd = d; best = v; }
  }
  check(best != null && loc != null && best.x === loc[0] && best.z === loc[1],
    `buriedLocate 返回最近场址（手动扫描 (${best ? best.x : '?'},${best ? best.z : '?'}) vs ${loc}）`);
  check(A.buriedLocate(fx, fz, 128) != null, 'buriedLocate 显式 radius=128 与默认一致命中');

  /* —— 5. WORLDGEN_VERSION 宽松断言 ≥28（extworldgen 通道不影响 u8 parity，无需 bump）—— */
  const wgv = M.WORLDGEN_VERSION as number | undefined;
  check(typeof wgv === 'number' && wgv >= 28, `WORLDGEN_VERSION ≥28（实际 ${wgv}）`);

  console.log(`R33 BURIED CONTRACTS PASS: ${checks} checks`);
}

run(M);
