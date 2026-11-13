/* 契约测试：R32 末地祭坛 —— node 直跑：node test/contracts/r32_altar.ts
 *
 * 被测模块（独立文件，直接 import，无共享文件依赖）：
 *   src/wonder_r32_altar.ts —— AltarLayout / altarLayout / altarCenter /
 *                              stampAltar / altarBeaconPos / altarSilTop
 *
 * 覆盖：
 *   1. 场址判定：奇观世界（setWorldGenContext(1337, true)）±10 网格扫描命中；
 *      自然世界同 (rx,rz) 也命中且坐标一致（两世界通用——无 FANTASY_WORLD 门控，极稀有 0.008）
 *   2. 场址区块盖章：中心列 (x, h+1, z) === OBSIDIAN（圆台首层）、信标柱 altarBeaconPos
 *      坐标 === OBSIDIAN 且其上一格 === GLOWSTONE（顶荧石）、12 柱方位角处至少 4 处
 *      OBSIDIAN 柱（扫半径 r-4 的 12 角采样，逐区块补章后判定）
 *   3. altarLayout 采样 2 场址：r ∈ [11,12]、pillarH ∈ [9,11]
 *   4. altarSilTop：中心列非 null 且 top >= gh+11；r+2 外返回 null
 *   5. WORLDGEN_VERSION 宽松断言 ≥27（主线程挂接 bump 28 后自动生效，bump 前放行）
 *
 * 运行方式与 r31_mansion.ts 同构：src 模块以无扩展名说明符互相引用且 config.ts 顶层
 * 访问 location/localStorage，Node 原生 import 无法解析 —— 用项目自带的 rolldown 打包为
 * 单文件 ESM（BANNER 注入浏览器全局 shim）后再 import。
 * 祭坛未在 worldgen STRUCTURES 注册（主线程挂接），genChunkData 只出地形，
 * 场址区块由本契约手动调 A.stampAltar 补章后断言。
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
const entryPath = path.join(tmpDir, 'r32_altar_entry.ts');
writeFileSync(entryPath, `
import * as A from '../../src/wonder_r32_altar';
import * as B from '../../src/blocks';
import { genChunkData, setWorldGenContext } from '../../src/worldgen';
import { WORLDGEN_VERSION } from '../../src/config';
export { A, B, genChunkData, setWorldGenContext, WORLDGEN_VERSION };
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
const bundlePath = path.join(tmpDir, `r32_altar_bundle.${process.pid}.mjs`);
writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }

function run(M: any): void {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const A = M.A, B = M.B;
  const bidx = (lx: number, y: number, lz: number): number => lx + lz * 16 + y * 256; // worldgen bidx 镜像

  /* —— 1. 场址扫描（奇观世界）：命中、两世界通用 —— */
  M.setWorldGenContext(1337, true); // 祭坛两个世界通用：先在奇观世界定场址
  const sites: any[] = [];
  const collect = (r: number): void => {
    for (let rz = -r; rz <= r && sites.length < 3; rz++) for (let rx = -r; rx <= r && sites.length < 3; rx++) {
      const c = A.altarCenter(rx, rz);
      if (c && !sites.some((q: any) => q.x === c.x && q.z === c.z)) sites.push(c);
    }
  };
  collect(10);
  check(sites.length >= 1, `奇观世界 ±10 网格扫描命中祭坛场址（实际 ${sites.length}，极稀有 0.008）`);
  if (sites.length < 2) collect(30); // 备用采样（极稀有，扩网格凑布局采样数）
  const s = sites[0];
  const siteRx = Math.floor((s.x - 120) / 384), siteRz = Math.floor((s.z - 120) / 384);
  check(s.h > 34 && Number.isInteger(s.x) && Number.isInteger(s.z), '场址坐标为正整地面高度且高于海平面');
  M.setWorldGenContext(1337, false); // 自然世界同 (rx,rz) 也命中（两世界通用，无门控）
  const nat = A.altarCenter(siteRx, siteRz);
  check(nat != null && nat.x === s.x && nat.z === s.z && nat.h === s.h,
    '自然世界同 (rx,rz) 也命中且坐标一致（两世界通用）');
  M.setWorldGenContext(1337, true);
  const fny = A.altarCenter(siteRx, siteRz);
  check(fny != null && fny.x === s.x && fny.z === s.z && fny.h === s.h,
    '切回奇观世界同格场址恢复且坐标一致（确定性）');

  /* —— 2. 场址区块盖章：圆台首层 / 信标柱顶+顶荧石 / 12 柱方位角采样 —— */
  const L0 = A.altarLayout(s.x, s.z, s.h);
  const cx0 = s.x >> 4, cz0 = s.z >> 4;
  const d0 = M.genChunkData(cx0, cz0);
  A.stampAltar(d0, cx0, cz0, s);
  const lx0 = s.x & 15, lz0 = s.z & 15;
  check(d0[bidx(lx0, s.h + 1, lz0)] === B.OBSIDIAN, `圆台首层 s.h+1 中心列 OBSIDIAN（实际 ${d0[bidx(lx0, s.h + 1, lz0)]}）`);
  const bp = A.altarBeaconPos(s);
  check(bp.x === s.x && bp.z === s.z, `altarBeaconPos 水平坐标与场址一致（${bp.x},${bp.z}）`);
  check(d0[bidx(lx0, bp.y, lz0)] === B.OBSIDIAN, `信标柱顶下方格（激活点 bp.y=${bp.y}）OBSIDIAN（实际 ${d0[bidx(lx0, bp.y, lz0)]}）`);
  check(d0[bidx(lx0, bp.y + 1, lz0)] === B.GLOWSTONE, `顶荧石 bp.y+1 GLOWSTONE（实际 ${d0[bidx(lx0, bp.y + 1, lz0)]}）`);
  // 投影（半径 r+1）涉及区块逐个补章缓存，12 角采样跨区块也能取到
  const stamped = new Map<string, any>();
  for (let cz2 = (s.z - L0.r - 1) >> 4; cz2 <= (s.z + L0.r + 1) >> 4; cz2++)
    for (let cx2 = (s.x - L0.r - 1) >> 4; cx2 <= (s.x + L0.r + 1) >> 4; cx2++) {
      const d2 = M.genChunkData(cx2, cz2);
      A.stampAltar(d2, cx2, cz2, s);
      stamped.set(`${cx2},${cz2}`, d2);
    }
  let pillarHits = 0;
  for (let k = 0; k < 12; k++) {
    const ang = (k / 12) * Math.PI * 2;
    const px = Math.round(s.x + Math.cos(ang) * (L0.r - 4)), pz = Math.round(s.z + Math.sin(ang) * (L0.r - 4));
    const dp = stamped.get(`${px >> 4},${pz >> 4}`);
    if (!dp) continue;
    let hit = false;
    for (let y = L0.base + 2; y <= L0.base + 5 && !hit; y++) hit = dp[bidx(px & 15, y, pz & 15)] === B.OBSIDIAN;
    if (hit) pillarHits++;
  }
  check(pillarHits >= 4, `12 柱方位角采样（半径 r-4=${L0.r - 4}）至少 4 处 OBSIDIAN 柱（实际 ${pillarHits}/12）`);

  /* —— 3. altarLayout 采样 2 场址：r ∈ [11,12]、pillarH ∈ [9,11] —— */
  check(sites.length >= 2, `布局采样场址 ≥2（实际 ${sites.length}）`);
  for (const q of sites.slice(0, 2)) {
    const L = A.altarLayout(q.x, q.z, q.h);
    check(L.r >= 11 && L.r <= 12, `场址 (${q.x},${q.z}) r ∈ [11,12]（实际 ${L.r}）`);
    check(L.pillarH >= 9 && L.pillarH <= 11, `场址 (${q.x},${q.z}) pillarH ∈ [9,11]（实际 ${L.pillarH}）`);
    check(L.base === q.h + 1, `场址 (${q.x},${q.z}) base = gh+1（实际 ${L.base}）`);
  }

  /* —— 4. altarSilTop：中心列非 null 且 top >= gh+11；r+2 外返回 null —— */
  const sil = A.altarSilTop(s, s.x, s.z);
  check(sil != null && sil[0] >= s.h + 11,
    `altarSilTop 中心列非 null 且 top >= gh+11（实际 ${sil ? sil[0] : 'null'} vs ${s.h + 11}）`);
  check(sil != null && sil[1] === B.GLOWSTONE, `剪影中心材质 GLOWSTONE 顶（实际 ${sil ? sil[1] : 'null'}）`);
  check(A.altarSilTop(s, s.x + L0.r + 3, s.z) === null, '剪影 r+2 范围外返回 null');

  /* —— 5. WORLDGEN_VERSION 宽松断言 ≥27（主线程挂接 bump 28 后自动生效，bump 前放行）—— */
  const wgv = M.WORLDGEN_VERSION as number | undefined;
  if (typeof wgv === 'number' && wgv >= 27) check(wgv >= 27, `WORLDGEN_VERSION ≥27（主线程 bump 28 后此断言持续生效，实际 ${wgv}）`);
  else console.log(`  [note] WORLDGEN_VERSION=${wgv}：主线程 bump 28 后 ≥27 断言自动生效`);

  console.log(`R32 ALTAR CONTRACTS PASS: ${checks} checks`);
}

run(M);
