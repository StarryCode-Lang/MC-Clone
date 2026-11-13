/* 契约测试：R34 凋灵 Boss 纯逻辑 —— node 直跑：node test/contracts/r34_wither.ts
 *
 * 被测模块（独立文件，直接 import）：
 *   src/wonder_r34_wither.ts —— WITHER_STATS / WITHER_IDS / PHASES / witherNextPhase / witherSteer /
 *                               buildWitherMesh / 三件套 ITEM_DEF / RECIPE / 三 ICON / WITHER_ACHIEVEMENT
 *   src/blocks.ts —— STONE 常量（配方 key 校验）与 ITEMS 注册表（634-636 无冲突占用校验）
 *
 * 覆盖：
 *   1. WITHER_STATS：hp 300、dmg 12、exp 50、starItem === 635、speed 2.8 / orbitR 16 / hitbox 2.5×3.5
 *   2. WITHER_IDS：talisman 634 / star 635 / skull 636 互不重复且 ∈ [634, 636]；ITEMS 当前无冲突占用
 *   3. witherNextPhase 状态机表驱动（含 hp<150 狂暴提前冲撞）
 *   4. witherSteer 纯度：冻结入参不抛错、JSON 快照不变；orbit 期望点水平距 anchor ≈ 16 ± 2
 *   5. buildWitherMesh：返回 THREE.Group、children ≥ 8（躯干+3头+3肋+尾椎+2眼=10）、parent === null
 *   6. 三 ITEM_DEF kind/name/en 非空；RECIPE pattern 行等长、key 值为已存在 ID（S=B.STONE / B=骷髅头镜像）
 *   7. 三 ICON：12×12、每字符在自身 palette 或 '.'（透明）
 *   8. WITHER_ACHIEVEMENT.id === 'theBeginning'
 *   9. THREE / hash2 / blocks 打包后 import 正常
 *
 * 运行方式与 r32_altar.ts 同构：src 模块以无扩展名说明符互相引用，用项目自带的 rolldown
 * 打包为单文件 ESM 后 import。blocks.ts 经 config.ts 顶层需要 DOM shim（banner 注入）。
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
const entryPath = path.join(tmpDir, 'r34_wither_entry.ts');
writeFileSync(entryPath, `
import * as A from '../../src/wonder_r34_wither';
import * as B from '../../src/blocks';
import { hash2 } from '../../src/noise';
import * as THREE from 'three';
export { A, B, hash2, THREE };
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
const bundlePath = path.join(tmpDir, `r34_wither_bundle.${process.pid}.mjs`);
writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }

function run(M: any): void {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const A = M.A, B = M.B, THREE = M.THREE;

  /* —— 1. 属性表 —— */
  check(A.WITHER_STATS.hp === 300, `hp 300（实际 ${A.WITHER_STATS.hp}）`);
  check(A.WITHER_STATS.dmg === 12, `dmg 12（实际 ${A.WITHER_STATS.dmg}）`);
  check(A.WITHER_STATS.exp === 50, `exp 50（实际 ${A.WITHER_STATS.exp}）`);
  check(A.WITHER_STATS.starItem === 635, `starItem === 635（实际 ${A.WITHER_STATS.starItem}）`);
  check(A.WITHER_STATS.speed === 2.8 && A.WITHER_STATS.orbitR === 16 && A.WITHER_STATS.hitW === 2.5 && A.WITHER_STATS.hitH === 3.5,
    `speed 2.8 / orbitR 16 / hitbox 2.5×3.5（实际 ${A.WITHER_STATS.speed}/${A.WITHER_STATS.orbitR}/${A.WITHER_STATS.hitW}×${A.WITHER_STATS.hitH}）`);

  /* —— 2. WITHER_IDS：互不重复且 ∈ [634, 636]，ITEMS 当前无冲突占用 —— */
  const ids = A.WITHER_IDS;
  check(ids.talisman === 634 && ids.star === 635 && ids.skull === 636,
    `WITHER_IDS = 634/635/636（实际 ${ids.talisman}/${ids.star}/${ids.skull}）`);
  check(new Set([ids.talisman, ids.star, ids.skull]).size === 3, '三 ID 互不重复');
  check([ids.talisman, ids.star, ids.skull].every((v: number) => v >= 634 && v <= 636), '三 ID ∈ [634, 636]');
  check(B.ITEMS[ids.talisman] !== undefined && B.ITEMS[ids.star] !== undefined && B.ITEMS[ids.skull] !== undefined,
    'blocks.ts ITEMS 已挂接 634-636（name/kind 非空）');

  /* —— 3. witherNextPhase 状态机表驱动 —— */
  check(JSON.stringify(A.PHASES) === JSON.stringify(['orbit', 'charge', 'rest']),
    `PHASES = [orbit, charge, rest]（实际 ${A.PHASES.join(',')}）`);
  const cases: Array<[string, number, number, number, string]> = [
    ['orbit', 10.1, 300, 0.2, 'charge'], // 10s 到时 + rand<0.5 → 冲撞
    ['orbit', 10.1, 300, 0.8, 'rest'],   // 10s 到时 + rand≥0.5 → 停留重击
    ['charge', 5.1, 300, 0.5, 'orbit'],  // 冲撞 5s 结束回盘旋
    ['rest', 4.1, 300, 0.5, 'orbit'],    // 停留 4s 结束回盘旋
    ['orbit', 10, 100, 0.2, 'charge'],   // hp<150 且 rand<0.35 → 狂暴提前冲撞
  ];
  for (const [phase, phaseT, hp, rand, want] of cases) {
    const got = A.witherNextPhase(phase as any, phaseT, hp, rand);
    check(got === want, `witherNextPhase(${phase},${phaseT},hp${hp},${rand}) → ${want}（实际 ${got}）`);
  }

  /* —— 4. witherSteer 纯度 + orbit 轨道半径 —— */
  const pos = Object.freeze({ x: 10, y: 30, z: -8 });
  const anchor = Object.freeze({ x: 100, y: 64, z: 200 });
  const snapP = JSON.stringify(pos), snapA = JSON.stringify(anchor);
  for (const ph of A.PHASES) {
    let pt: any = null;
    try { pt = A.witherSteer(pos, anchor, ph, 1, 5.5); } catch (e) { check(false, `witherSteer(${ph}) 冻结入参不应抛错：${e}`); }
    check(pt != null && Number.isFinite(pt.x) && Number.isFinite(pt.y) && Number.isFinite(pt.z),
      `witherSteer(${ph}) 返回有限坐标（实际 ${pt ? `${pt.x.toFixed(1)},${pt.y.toFixed(1)},${pt.z.toFixed(1)}` : 'null'}）`);
  }
  check(JSON.stringify(pos) === snapP && JSON.stringify(anchor) === snapA, 'witherSteer 不修改入参（JSON 快照一致）');
  const orb = A.witherSteer(pos, anchor, 'orbit', 1, 5.5);
  const hd = Math.hypot(orb.x - anchor.x, orb.z - anchor.z);
  check(Math.abs(hd - A.WITHER_STATS.orbitR) <= 2, `orbit 期望点水平距 anchor ≈ orbitR=16 ±2（实际 ${hd.toFixed(2)}）`);

  /* —— 5. buildWitherMesh —— */
  const g = A.buildWitherMesh();
  check(g instanceof THREE.Group, `buildWitherMesh 返回 THREE.Group（实际 ${g ? g.constructor.name : 'null'}）`);
  check(g.children.length >= 8, `children ≥ 8（躯干+3头+3肋+尾椎+2眼=10，实际 ${g.children.length}）`);
  check(g.parent === null, '场景无关（未 add 到任何 scene，parent === null）');

  /* —— 6. 物品三件套 + 配方 —— */
  for (const [label, def] of [['talisman', A.WITHER_TALISMAN_DEF], ['star', A.NETHER_STAR_DEF], ['skull', A.SKULL_WITHER_DEF]] as const) {
    check(typeof def.kind === 'string' && def.kind.length > 0 && def.name.length > 0 && def.en.length > 0,
      `${label} DEF kind/name/en 非空（实际 ${def.kind}/${def.name}/${def.en}）`);
  }
  const rec = A.WITHER_TALISMAN_RECIPE;
  check(rec.kind === 'shaped' && rec.pattern.length === 3 && rec.pattern.every((r: string) => r.length === rec.pattern[0].length),
    `RECIPE pattern 三行等长（实际 ${JSON.stringify(rec.pattern)}）`);
  check(B.STONE === 3 && rec.key.S === B.STONE, `key.S === STONE=3（灵魂沙不存在改用石头；实际 S=${rec.key.S}，B.STONE=${B.STONE}）`);
  check(rec.key.B === A.WITHER_IDS.skull && rec.key.B === 636, `key.B === 骷髅头镜像 636（实际 ${rec.key.B}）`);

  /* —— 7. 三 ICON：12×12、字符闭合 —— */
  for (const [label, icon] of [['talisman', A.WITHER_TALISMAN_ICON], ['star', A.NETHER_STAR_ICON], ['skull', A.SKULL_WITHER_ICON]] as const) {
    check(icon.pixels.length === 12 && icon.pixels.every((r: string) => r.length === 12),
      `${label} ICON 像素 12×12（实际 ${icon.pixels.length} 行 / 行宽 ${icon.pixels[0]?.length}）`);
    const bad = new Set<string>();
    for (const r of icon.pixels) for (const ch of r) if (ch !== '.' && !icon.palette[ch]) bad.add(ch);
    check(bad.size === 0, `${label} ICON 字符均在 palette 或 '.'（越界：${bad.size ? [...bad].join(',') : '无'}）`);
  }

  /* —— 8. 成就 —— */
  check(A.WITHER_ACHIEVEMENT.id === 'theBeginning' && A.WITHER_ACHIEVEMENT.zh === '开端' && A.WITHER_ACHIEVEMENT.en === 'The Beginning',
    `WITHER_ACHIEVEMENT = theBeginning / 开端 / The Beginning（实际 ${A.WITHER_ACHIEVEMENT.id}）`);

  /* —— 9. THREE / hash2 / blocks 打包后可用 —— */
  check(typeof THREE.Group === 'function', 'THREE 打包后 import 正常（Group 构造器可用）');
  check(M.hash2(1, 2, 3) === M.hash2(1, 2, 3), 'hash2 确定性（同参同值，witherSteer 相位偏移依赖）');
  check(typeof B.STONE === 'number' && typeof B.ITEMS === 'object', 'blocks.ts 打包后 import 正常（STONE/ITEMS 可用）');

  console.log(`R34 WITHER CONTRACTS PASS: ${checks} checks`);
}

run(M);
