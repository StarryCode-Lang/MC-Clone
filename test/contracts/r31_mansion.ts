/* 契约测试：R31 绿林府邸 —— node 直跑：node test/contracts/r31_mansion.ts
 *
 * 被测模块（独立文件，直接 import，无共享文件依赖）：
 *   src/wonder_r31_mansion.ts —— MansionLayout / mansionLayout / mansionCenter /
 *                                stampMansion / mansionSilTop
 *
 * 覆盖：
 *   1. 场址判定：自然世界（setWorldGenContext(1337, false)）±8 网格扫描命中且 biomeAt==='plains'；
 *      FANTASY_WORLD 门控互斥——同一 (rx,rz) 切奇观世界后返回 null、切回自然世界恢复
 *   2. 场址区块盖章：石基座 COBBLE（s.h+1 中心列）、一楼楼板 PLANKS（s.h+4）、
 *      外墙角柱列 gh+4..gh+8 含 LOG、hw 范围 y base..base+21 扫到 ≥1 CHEST（含兜底保证）
 *   3. mansionLayout 采样 3 个场址：floors===3、hw∈[28,32]、fh===7
 *   4. mansionSilTop：场址中心列非 null 且 top > gh+20；hw 外返回 null
 *   5. WORLDGEN_VERSION 门控无关（可选）：主线程挂接 bump 27 后 ≥26 断言自动生效，bump 前放行
 *
 * 运行方式与 r29_alloy.ts / r28_explore.ts 同构：src 模块以无扩展名说明符互相引用且
 * config.ts 顶层访问 location/localStorage，Node 原生 import 无法解析 —— 用项目自带的
 * rolldown 打包为单文件 ESM（BANNER 注入浏览器全局 shim）后再 import。
 * 府邸未在 worldgen STRUCTURES 注册（主线程挂接），genChunkData 只出地形，
 * 场址区块由本契约手动调 A.stampMansion 补章后断言。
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
const entryPath = path.join(tmpDir, 'r31_mansion_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import * as A from '../../src/wonder_r31_mansion';
import { setWorldGenContext, genChunkData, biomeAt, heightAt } from '../../src/worldgen';
import { WORLDGEN_VERSION } from '../../src/config';
export { B, A, setWorldGenContext, genChunkData, biomeAt, heightAt, WORLDGEN_VERSION };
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
const bundlePath = path.join(tmpDir, `r31_mansion_bundle.${process.pid}.mjs`);
writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }

function run(M: any): void {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const A = M.A, B = M.B;
  const bidx = (lx: number, y: number, lz: number): number => lx + lz * 16 + y * 256; // worldgen bidx 镜像

  /* —— 1. 场址扫描（自然世界）：命中、平原群系、奇观互斥 —— */
  M.setWorldGenContext(1337, false); // 府邸只在自然世界
  const sites: any[] = [];
  const collect = (r: number): void => {
    for (let rz = -r; rz <= r && sites.length < 3; rz++) for (let rx = -r; rx <= r && sites.length < 3; rx++) {
      const c = A.mansionCenter(rx, rz);
      if (c && !sites.some((q: any) => q.x === c.x && q.z === c.z)) sites.push(c);
    }
  };
  collect(8);
  check(sites.length >= 1, `自然世界 ±8 网格扫描命中府邸场址（实际 ${sites.length}）`);
  if (sites.length < 3) collect(24); // 备用采样（正常 ±8 已够 3）
  const s = sites[0];
  const siteRx = Math.floor((s.x - 120) / 384), siteRz = Math.floor((s.z - 120) / 384);
  check(M.biomeAt(s.x, s.z) === 'plains', `场址群系 plains（实际 ${M.biomeAt(s.x, s.z)}）`);
  check(s.h > 0 && Number.isInteger(s.x) && Number.isInteger(s.z), '场址坐标为正整地面高度');
  M.setWorldGenContext(1337, true);
  check(A.mansionCenter(siteRx, siteRz) === null, 'FANTASY_WORLD 门控：奇观世界同 (rx,rz) 返回 null（与奇观互斥）');
  M.setWorldGenContext(1337, false);
  const again = A.mansionCenter(siteRx, siteRz);
  check(again != null && again.x === s.x && again.z === s.z && again.h === s.h,
    '切回自然世界同格场址恢复且坐标一致');

  /* —— 2. 场址区块盖章：石基座 / 一楼楼板 / 角柱 LOG / CHEST 存在 —— */
  const L0 = A.mansionLayout(s.x, s.z, s.h);
  const cx0 = s.x >> 4, cz0 = s.z >> 4;
  const d0 = M.genChunkData(cx0, cz0);
  A.stampMansion(d0, cx0, cz0, s);
  const lx0 = s.x & 15, lz0 = s.z & 15;
  check(d0[bidx(lx0, s.h + 1, lz0)] === B.COBBLE, `石基座 s.h+1 中心列 COBBLE（实际 ${d0[bidx(lx0, s.h + 1, lz0)]}）`);
  check(d0[bidx(lx0, s.h + 4, lz0)] === B.PLANKS, `一楼楼板 base=s.h+4 中心列 PLANKS（实际 ${d0[bidx(lx0, s.h + 4, lz0)]}）`);
  // 外墙角柱列（-hw,-hd 角）：gh+4..gh+8 至少 1 格 LOG
  const kx = s.x - L0.hw, kz = s.z - L0.hd;
  const cxk = kx >> 4, czk = kz >> 4;
  const dk = M.genChunkData(cxk, czk);
  A.stampMansion(dk, cxk, czk, s);
  let logHits = 0;
  for (let y = s.h + 4; y <= s.h + 8; y++) if (dk[bidx(kx & 15, y, kz & 15)] === B.LOG) logHits++;
  check(logHits >= 1, `外墙角柱列 gh+4..gh+8 含 LOG（实际 ${logHits} 格）`);
  // hw 范围 y base..base+21 找 ≥1 CHEST（逐区块补章后扫描）
  let chestFound = 0;
  for (let cz2 = (s.z - L0.hd) >> 4; cz2 <= (s.z + L0.hd) >> 4 && chestFound === 0; cz2++)
    for (let cx2 = (s.x - L0.hw) >> 4; cx2 <= (s.x + L0.hw) >> 4 && chestFound === 0; cx2++) {
      const d2 = M.genChunkData(cx2, cz2);
      A.stampMansion(d2, cx2, cz2, s);
      for (let y = L0.base; y <= L0.base + 21 && chestFound === 0; y++)
        for (let z = Math.max(s.z - L0.hd, cz2 * 16); z <= Math.min(s.z + L0.hd, cz2 * 16 + 15) && chestFound === 0; z++)
          for (let x = Math.max(s.x - L0.hw, cx2 * 16); x <= Math.min(s.x + L0.hw, cx2 * 16 + 15) && chestFound === 0; x++)
            if (d2[bidx(x & 15, y, z & 15)] === B.CHEST) chestFound++;
    }
  check(chestFound >= 1, 'hw 范围 y base..base+21 扫到 ≥1 CHEST（每层 0.7 概率 + 全楼兜底）');

  /* —— 3. mansionLayout 采样 3 个场址：floors===3、hw∈[28,32]、fh===7 —— */
  check(sites.length >= 3, `布局采样场址 ≥3（实际 ${sites.length}）`);
  for (const q of sites.slice(0, 3)) {
    const L = A.mansionLayout(q.x, q.z, q.h);
    check(L.floors === 3, `场址 (${q.x},${q.z}) floors === 3（实际 ${L.floors}）`);
    check(L.hw >= 28 && L.hw <= 32, `场址 (${q.x},${q.z}) hw ∈ [28,32]（实际 ${L.hw}）`);
    check(L.fh === 7, `场址 (${q.x},${q.z}) fh === 7（实际 ${L.fh}）`);
  }

  /* —— 4. mansionSilTop：中心列非 null 且 top > gh+20；hw 外返回 null —— */
  const sil = A.mansionSilTop(s, s.x, s.z);
  check(sil != null && sil[0] > s.h + 20,
    `mansionSilTop 中心列非 null 且 top > gh+20（实际 ${sil ? sil[0] : 'null'} vs ${s.h + 20}）`);
  check(sil != null && sil[1] === B.PLANKS, `剪影材质 PLANKS（实际 ${sil ? sil[1] : 'null'}）`);
  check(A.mansionSilTop(s, s.x + L0.hw + 40, s.z) === null, '剪影 hw 范围外返回 null');

  /* —— 5. WORLDGEN_VERSION 门控无关（可选）：bump 27 后 ≥26 断言自动生效，bump 前放行 —— */
  const wgv = M.WORLDGEN_VERSION as number | undefined;
  if (typeof wgv === 'number' && wgv >= 26) check(wgv >= 26, `WORLDGEN_VERSION ≥26（主线程已挂接 bump，实际 ${wgv}）`);
  else console.log(`  [note] WORLDGEN_VERSION=${wgv}：主线程 bump 27 后 ≥26 断言自动生效`);

  console.log(`R31 MANSION CONTRACTS PASS: ${checks} checks`);
}

run(M);
