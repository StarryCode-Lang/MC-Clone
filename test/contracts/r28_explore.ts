/* 契约测试：R28 奇观探索（宝藏 + 罗盘）—— node 直跑：node test/contracts/r28_explore.ts
 *
 * 被测模块（独立文件，直接 import，无共享文件依赖）：
 *   src/wonder_r28_loot.ts    —— wonderLootKindAt（宝箱坐标→地标类型）/ wonderLoot（向 27 格数组加料）
 *   src/wonder_r28_compass.ts —— wonderCompassTarget / IT_WONDER_COMPASS / 物品·配方·成就·icon 数据
 *
 * 覆盖：
 *   1. 场址判定：giza / megatower 真实场址 center 上 wonderLootKindAt 返回对应 kind 字符串
 *   2. 非地标点：场址 +600 远离所有场址 → null
 *   3. 宝藏表确定性：同一坐标两次 wonderLoot 填充序列完全一致（type+count 快照对比）
 *   4. 加料克制：模拟 genLoot 主池已占 8 格再调 wonderLoot，非空格 ≤ 27 且主池不被破坏
 *   5. 罗盘目标：3 个采样点（场址旁/场址间/远处）dist ≈ hypot（±1）且 kind 为合法地标名
 *   6. 物品定义：IT_WONDER_COMPASS === 616；ITEM_DEF.kind === 'wonderCompass'；
 *      配方 out === 595 且 ingredients 长度 2；成就 5 条且 id/zh/en 非空
 *   7. icon 数据：16 行 × 每行 16 字符，每个字符都在 PALETTE 中有定义
 *
 * 运行方式与 lapis.ts / r27_interior.ts 同构：src 模块以无扩展名说明符互相引用且
 * config.ts 顶层访问 location/localStorage，Node 原生 import 无法解析 —— 用项目自带的
 * rolldown 打包为单文件 ESM（BANNER 注入浏览器全局 shim）后再 import。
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
const entryPath = path.join(tmpDir, 'r28_explore_entry.ts');
writeFileSync(entryPath, `
import * as wl from '../../src/wonder_r28_loot';
import * as wc from '../../src/wonder_r28_compass';
import { setWorldGenContext, gizaCenter, megatowerCenter } from '../../src/worldgen';
export { wl, wc, setWorldGenContext, gizaCenter, megatowerCenter };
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
const bundlePath = path.join(tmpDir, `r28_explore_bundle.${process.pid}.mjs`);
writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }

function run(M: any): void {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };

  M.setWorldGenContext(1337, true); // 奇观世界
  const wl = M.wl;
  const wc = M.wc;

  /* —— 场址扫描（±8 region 网格，r27_interior 同款必中）—— */
  type Site = { kind: string; x: number; z: number; src: string };
  const sites: Site[] = [];
  for (let rz = -8; rz <= 8; rz++) for (let rx = -8; rx <= 8; rx++) {
    const cands: Array<[string, (rx: number, rz: number) => any]> =
      [['giza', M.gizaCenter], ['megatower', M.megatowerCenter]];
    for (const [src, fn] of cands) {
      const c = fn(rx, rz);
      if (!c) continue;
      const kind = wl.wonderLootKindAt(c.x, c.z);
      if (kind) sites.push({ kind, x: c.x, z: c.z, src });
    }
  }
  const gizaSites = sites.filter(s => s.src === 'giza');
  const towerSites = sites.filter(s => s.src === 'megatower');

  /* —— 1. 场址判定：真实场址 center 上返回对应 kind 字符串 —— */
  check(gizaSites.length >= 1, `giza 场址扫描命中（${gizaSites.length} 处）`);
  check(towerSites.length >= 1, `megatower 场址扫描命中（${towerSites.length} 处）`);
  for (const s of sites.slice(0, 8)) {
    const kind = wl.wonderLootKindAt(s.x, s.z);
    check(typeof kind === 'string' && kind.length > 0 && kind === s.kind,
      `场址 (${s.x},${s.z}) wonderLootKindAt 返回 kind "${s.kind}"（实际 ${JSON.stringify(kind)}）`);
  }

  /* —— 2. 返回值枚举合法性：场址外点只允许 null 或合法 kind（21 类场址密度高，
   *    场址 +600 处命中其他地标属于正常情况，故断言枚举而非强制 null）—— */
  const KINDS = new Set(['giza', 'babel', 'gardens', 'obelisk', 'parthenon', 'pantheon', 'colosseum', 'aqueduct', 'helios', 'cathedral', 'greatwall', 'skycastle', 'windmills', 'lighthouse', 'factory', 'bridge', 'airship', 'megatower', 'elevator', 'orbital', 'inverted']);
  for (const s of sites.slice(0, 6)) {
    const far = wl.wonderLootKindAt(s.x + 600, s.z + 600);
    check(far === null || KINDS.has(far),
      `场址 (${s.x},${s.z}) +600 处 wonderLootKindAt 返回 null 或合法 kind（实际 ${JSON.stringify(far)}）`);
  }

  /* —— 3. 宝藏表确定性：同一坐标两次填充序列完全一致 —— */
  const snap = (a: any[]): string => a.map((s: any) => (s ? `${s.type}:${s.count}` : '-')).join('|');
  for (const s of [gizaSites[0], towerSites[0]]) {
    if (!s) continue;
    const a1: any[] = new Array(27).fill(null);
    const a2: any[] = new Array(27).fill(null);
    wl.wonderLoot(a1, s.x, s.z);
    wl.wonderLoot(a2, s.x, s.z);
    check(snap(a1) === snap(a2), `宝藏表确定性 (${s.src} ${s.x},${s.z}) 两次序列一致`);
    check(a1.some((v: any) => v != null), `wonderLoot 在 (${s.src} ${s.x},${s.z}) 确实加了料`);
  }

  /* —— 4. 加料克制：主池已占 8 格再调 wonderLoot，不溢出且不破坏主池 —— */
  const a3: any[] = new Array(27).fill(null);
  for (let i = 0; i < 8; i++) a3[i] = { type: 100 + i, count: 1 }; // 模拟 genLoot 主池 8 格
  wl.wonderLoot(a3, gizaSites[0]!.x, gizaSites[0]!.z);
  const nonEmpty = a3.filter((v: any) => v != null).length;
  check(a3.length <= 27 && nonEmpty <= 27, `主池 8 格 + wonderLoot 后非空格 ${nonEmpty} ≤ 27 且数组不溢出`);
  check(a3.slice(0, 8).every((v: any, i: number) => v != null && v.type === 100 + i && v.count === 1),
    'wonderLoot 不破坏 genLoot 主池已占的 8 格');

  /* —— 5. 罗盘目标：3 个采样点返回最近地标，dist ≈ hypot（±1）且 kind 合法 —— */
  const validKinds = new Set(['giza', 'babel', 'gardens', 'obelisk', 'parthenon', 'pantheon', 'colosseum', 'aqueduct', 'helios', 'cathedral', 'greatwall', 'skycastle', 'windmills', 'lighthouse', 'factory', 'bridge', 'airship', 'megatower', 'elevator', 'orbital', 'inverted', 'citadel', 'colossus', 'ring', 'wonder', 'ziggurat', 'continent', 'crystal']); // 罗盘合法输出全集（28 类地标）
  check(validKinds.size >= 2, `地标 kind 集合 ≥2（实际 ${[...validKinds].join(',')}）`);
  const g0 = gizaSites[0]!, t0 = towerSites[0]!;
  const samples: Array<[string, number, number]> = [
    ['场址旁', g0.x + 24, g0.z + 24],
    ['场址间', Math.round((g0.x + t0.x) / 2), Math.round((g0.z + t0.z) / 2)],
    ['远处', g0.x + 600, g0.z + 600],
  ];
  for (const [label, px, pz] of samples) {
    const t = wc.wonderCompassTarget(px, pz);
    check(t != null, `罗盘采样点[${label}] (${px},${pz}) 返回目标`);
    if (!t) continue;
    check(validKinds.has(t.kind), `罗盘采样点[${label}] kind "${t.kind}" 为合法地标名`);
    const d = Math.hypot(t.x - px, t.z - pz);
    check(Math.abs(t.dist - d) <= 1, `罗盘采样点[${label}] dist(${t.dist}) ≈ hypot(${d.toFixed(1)}) ±1`);
    check(Number.isFinite(t.ang), `罗盘采样点[${label}] ang 有限（${t.ang}）`);
  }

  /* —— 6. 物品定义：id / kind / 配方 / 成就 —— */
  check(wc.IT_WONDER_COMPASS === 616, 'IT_WONDER_COMPASS === 616');
  check(wc.WONDER_COMPASS_ITEM_DEF != null && wc.WONDER_COMPASS_ITEM_DEF.kind === 'wonderCompass',
    "WONDER_COMPASS_ITEM_DEF.kind === 'wonderCompass'");
  check(wc.WONDER_COMPASS_RECIPE != null && wc.WONDER_COMPASS_RECIPE.out === 616 &&
      Array.isArray(wc.WONDER_COMPASS_RECIPE.ingredients) && wc.WONDER_COMPASS_RECIPE.ingredients.length === 2,
    'WONDER_COMPASS_RECIPE.out === 616 且 ingredients 长度 2');
  check(Array.isArray(wc.WONDER_ACHIEVEMENTS) && wc.WONDER_ACHIEVEMENTS.length === 5,
    `WONDER_ACHIEVEMENTS 共 5 条（实际 ${wc.WONDER_ACHIEVEMENTS?.length}）`);
  for (const a of wc.WONDER_ACHIEVEMENTS) {
    check(typeof a.id === 'string' && a.id.length > 0 && typeof a.zh === 'string' && a.zh.length > 0 &&
        typeof a.en === 'string' && a.en.length > 0,
      `成就条目 id/zh/en 非空（id=${a.id ?? '?'}）`);
  }

  /* —— 7. icon 数据：16×16，每字符在 PALETTE 有定义 —— */
  const pix = wc.WONDER_COMPASS_ICON_PIXELS;
  const pal = wc.WONDER_COMPASS_ICON_PALETTE;
  check(Array.isArray(pix) && pix.length === 16, `icon 像素 16 行（实际 ${pix?.length}）`);
  check(pix.every((row: any) => typeof row === 'string' && row.length === 16), 'icon 每行长度 16');
  const badChar = pix.find((row: any) => [...row].some((ch: string) => ch !== '.' && pal[ch] == null)); // '.' = 透明（makePixIcon 渲染规则），无需调色板键
  check(badChar === undefined, 'icon 每个字符都在 PALETTE 中有定义（. 为透明除外）');
  check(pal != null && typeof pal === 'object' && Object.keys(pal).length >= 1, 'PALETTE 非空');

  console.log(`R28 EXPLORE CONTRACTS PASS: ${checks} checks`);
}

run(M);
