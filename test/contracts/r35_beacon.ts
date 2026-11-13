/* 契约测试：R35 信标纯逻辑 —— node 直跑：node test/contracts/r35_beacon.ts
 *
 * 被测模块（独立文件，直接 import）：
 *   src/wonder_r35_beacon.ts —— BEACON_BLOCK / BEACON_BLOCK_DEF / BEACON_RECIPE / BEACON_ICON /
 *                               BEACON_TIERS / beaconTier / beaconRange / beaconBuffAt /
 *                               BEACON_EFFECTS / BEACON_ACHIEVEMENT
 *   src/blocks.ts —— GLASS / OBSIDIAN / IT_NETHER_STAR / 基座五块（IRON/GOLD/DIAMOND/EMERALD/COPPER）
 *                    常量校验 + 主线程挂接前后 BEACON_BLOCK 兼容检测
 *
 * 覆盖：
 *   1. BEACON_BLOCK === 637；配方 key 用 blocks.ts 真实常量（G=GLASS=11 / S=IT_NETHER_STAR=635 /
 *      O=OBSIDIAN=35）、下界之星居中、out/n 正确
 *   2. beaconTier 分层表：0→0 / 9→1 / 33→1 / 34→2 / 82→2 / 83→3 / 163→3 / 164→4 / 200→4
 *   3. beaconRange：0→0 / 1→9 / 2→16 / 3→25 / 4→33（5→0 越界兜底）；BEACON_TIERS = [9,16,25,33]
 *   4. beaconBuffAt：假 scan 世界（Map 存方块）——9 宫格铁基座 level 1 range 9；玩家 range 内非 null、
 *      15 格外 null、竖直 >12 null；5×5 → level 2 range 16；基座中途挖断 → tier 断层回退；
 *      逐层补满 3×3→9×9（164）→ level 4 range 33；信标本体缺失（登记过期）→ 跳过；
 *      多信标取 level 最高者；纯度（冻结入参不抛错、JSON 快照不变）
 *   5. BEACON_ICON：12×12、字符全在 palette 或 '.'、palette 为合法 hex；DEF/EFFECTS/ACHIEVEMENT 字段
 *   6. 主线程挂接前后兼容：(B as any).BEACON_BLOCK undefined 或 === 637
 *
 * 运行方式与 r34_wither.ts 同构：src 模块以无扩展名说明符互相引用，用项目自带的 rolldown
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
const entryPath = path.join(tmpDir, 'r35_beacon_entry.ts');
writeFileSync(entryPath, `
import * as A from '../../src/wonder_r35_beacon';
import * as B from '../../src/blocks';
export { A, B };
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
const bundlePath = path.join(tmpDir, `r35_beacon_bundle.${process.pid}.mjs`);
writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }

function run(M: any): void {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const A = M.A, B = M.B;

  /* —— 1. ID / 配方 —— */
  check(A.BEACON_BLOCK === 637, `BEACON_BLOCK === 637（实际 ${A.BEACON_BLOCK}）`);
  const rec = A.BEACON_RECIPE;
  check(rec.kind === 'shaped' && rec.pattern.length === 3, `RECIPE shaped 三行（实际 kind=${rec.kind} 行数=${rec.pattern.length}）`);
  check(JSON.stringify(rec.pattern) === JSON.stringify(['GGG', 'GSG', 'OOO']), `pattern = GGG/GSG/OOO（实际 ${JSON.stringify(rec.pattern)}）`);
  check(rec.pattern.every((r: string) => r.length === 3), 'pattern 三行等长 3');
  check(B.GLASS === 11 && rec.key.G === B.GLASS, `key.G === GLASS=11（实际 G=${rec.key.G}，B.GLASS=${B.GLASS}）`);
  check(B.IT_NETHER_STAR === 635 && rec.key.S === B.IT_NETHER_STAR, `key.S === IT_NETHER_STAR=635（实际 S=${rec.key.S}，B.IT_NETHER_STAR=${B.IT_NETHER_STAR}）`);
  check(B.OBSIDIAN === 35 && rec.key.O === B.OBSIDIAN, `key.O === OBSIDIAN=35（实际 O=${rec.key.O}，B.OBSIDIAN=${B.OBSIDIAN}）`);
  check(rec.pattern[1][1] === 'S', '下界之星居于中排中列（官方）');
  check(rec.out === A.BEACON_BLOCK && rec.n === 1, `out === 637 且 n = 1（实际 out=${rec.out}，n=${rec.n}）`);

  /* —— 2. beaconTier 分层表 —— */
  const tierCases: Array<[number, number]> = [[0, 0], [8, 0], [9, 1], [33, 1], [34, 2], [82, 2], [83, 3], [163, 3], [164, 4], [200, 4]];
  for (const [n, want] of tierCases) {
    const got = A.beaconTier(n);
    check(got === want, `beaconTier(${n}) → ${want}（实际 ${got}）`);
  }

  /* —— 3. beaconRange + BEACON_TIERS —— */
  check(JSON.stringify([...A.BEACON_TIERS]) === JSON.stringify([9, 16, 25, 33]),
    `BEACON_TIERS = [9,16,25,33]（实际 ${JSON.stringify([...A.BEACON_TIERS])}）`);
  const rangeCases: Array<[number, number]> = [[0, 0], [1, 9], [2, 16], [3, 25], [4, 33], [5, 0]];
  for (const [t, want] of rangeCases) {
    const got = A.beaconRange(t);
    check(got === want, `beaconRange(${t}) → ${want}（实际 ${got}）`);
  }

  /* —— 4. beaconBuffAt：假 scan 世界 —— */
  const world = new Map<string, number>();
  const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
  const scan = (x: number, y: number, z: number): number => world.get(key(x, y, z)) ?? 0;
  const setB = (x: number, y: number, z: number, t: number): void => { world.set(key(x, y, z), t); };
  const fillSq = (cx: number, y: number, cz: number, s: number, t: number): void => {
    const half = (s - 1) / 2;
    for (let dx = -half; dx <= half; dx++) for (let dz = -half; dz <= half; dz++) setB(cx + dx, y, cz + dz, t);
  };
  // 信标 (0,10,0) + 3×3 铁基座（layer1 @ y=9）→ tier 1
  setB(0, 10, 0, A.BEACON_BLOCK);
  fillSq(0, 9, 0, 3, B.IRON_BLOCK);
  const beacons = [{ x: 0, y: 10, z: 0 }];
  let r = A.beaconBuffAt({ x: 3, y: 11, z: 2 }, beacons, scan);
  check(r != null && r.level === 1 && r.range === 9, `9 宫格铁基座 → level 1 range 9（实际 ${r ? `${r.level}/${r.range}` : 'null'}）`);
  r = A.beaconBuffAt({ x: 15, y: 10, z: 0 }, beacons, scan);
  check(r === null, `15 格外（> range 9）→ null（实际 ${r ? `${r.level}/${r.range}` : 'null'}）`);
  r = A.beaconBuffAt({ x: 0, y: 25, z: 0 }, beacons, scan);
  check(r === null, `竖直 |dy|=15 > 12 → null（实际 ${r ? `${r.level}/${r.range}` : 'null'}）`);
  // 补 5×5（layer2 @ y=8）→ tier 2
  fillSq(0, 8, 0, 5, B.IRON_BLOCK);
  r = A.beaconBuffAt({ x: 15, y: 10, z: 0 }, beacons, scan);
  check(r != null && r.level === 2 && r.range === 16, `5×5 铁基座 → level 2 range 16（实际 ${r ? `${r.level}/${r.range}` : 'null'}）`);
  // 基座中途挖断（layer2 缺中心）→ tier 断层回退 1
  world.delete(key(0, 8, 0));
  r = A.beaconBuffAt({ x: 15, y: 10, z: 0 }, beacons, scan);
  check(r === null, `断层后 15 格外 → null（实际 ${r ? `${r.level}/${r.range}` : 'null'}）`);
  r = A.beaconBuffAt({ x: 3, y: 11, z: 2 }, beacons, scan);
  check(r != null && r.level === 1 && r.range === 9, `断层后按完整层计 → level 1 range 9（实际 ${r ? `${r.level}/${r.range}` : 'null'}）`);
  setB(0, 8, 0, B.IRON_BLOCK); // 复原
  // 逐层补满 7×7 / 9×9（164 块）→ tier 4
  fillSq(0, 7, 0, 7, B.IRON_BLOCK);
  r = A.beaconBuffAt({ x: 24, y: 10, z: 0 }, beacons, scan);
  check(r != null && r.level === 3 && r.range === 25, `7×7 → level 3 range 25（实际 ${r ? `${r.level}/${r.range}` : 'null'}）`);
  fillSq(0, 6, 0, 9, B.IRON_BLOCK);
  r = A.beaconBuffAt({ x: 32, y: 10, z: 0 }, beacons, scan);
  check(r != null && r.level === 4 && r.range === 33, `9×9（164 块）→ level 4 range 33（实际 ${r ? `${r.level}/${r.range}` : 'null'}）`);
  // 登记过期：信标本体被破坏 → 跳过该信标
  world.delete(key(0, 10, 0));
  r = A.beaconBuffAt({ x: 3, y: 11, z: 2 }, beacons, scan);
  check(r === null, `信标本体缺失（登记过期）→ null（实际 ${r ? `${r.level}/${r.range}` : 'null'}）`);
  setB(0, 10, 0, A.BEACON_BLOCK); // 复原
  // 无基座信标 → tier 0 无增益
  const beacons2 = [...beacons, { x: 60, y: 10, z: 0 }];
  setB(60, 10, 0, A.BEACON_BLOCK);
  r = A.beaconBuffAt({ x: 60, y: 11, z: 0 }, beacons2, scan);
  check(r === null, `无基座信标 → null（实际 ${r ? `${r.level}/${r.range}` : 'null'}）`);
  // 多信标取 level 最高者：b2 (30,10,0) 3×3 铁基座，玩家 (24,10,0)——b1 距 24≤33 给 4、b2 距 6≤9 给 1
  setB(30, 10, 0, A.BEACON_BLOCK);
  fillSq(30, 9, 0, 3, B.IRON_BLOCK);
  beacons2.push({ x: 30, y: 10, z: 0 });
  r = A.beaconBuffAt({ x: 24, y: 10, z: 0 }, beacons2, scan);
  check(r != null && r.level === 4 && r.range === 33, `多信标取最高 level 4（实际 ${r ? `${r.level}/${r.range}` : 'null'}）`);
  // 玩家只落在 b2 范围内（距 b1 = 34 > range 33）→ level 1
  r = A.beaconBuffAt({ x: 34, y: 11, z: 0 }, beacons2, scan);
  check(r != null && r.level === 1 && r.range === 9, `玩家仅在 b2 range 内 → level 1 range 9（实际 ${r ? `${r.level}/${r.range}` : 'null'}）`);
  // 纯度：冻结入参不抛错、JSON 快照不变
  const pFrozen = Object.freeze({ x: 3, y: 11, z: 2 });
  const bFrozen: Array<{ x: number; y: number; z: number }> = Object.freeze([{ x: 0, y: 10, z: 0 }]) as any;
  const snapP = JSON.stringify(pFrozen), snapB = JSON.stringify(bFrozen);
  let pf: any = null;
  try { pf = A.beaconBuffAt(pFrozen, bFrozen, scan); } catch (e) { check(false, `冻结入参不应抛错：${e}`); }
  check(pf != null && pf.level === 4 && pf.range === 33, `冻结入参正常求解（实际 ${pf ? `${pf.level}/${pf.range}` : 'null'}）`);
  check(JSON.stringify(pFrozen) === snapP && JSON.stringify(bFrozen) === snapB, 'beaconBuffAt 不修改入参（JSON 快照一致）');

  /* —— 5. ICON / DEF / EFFECTS / ACHIEVEMENT —— */
  const icon = A.BEACON_ICON;
  check(icon.pixels.length === 12 && icon.pixels.every((row: string) => row.length === 12),
    `ICON 像素 12×12（实际 ${icon.pixels.length} 行 / 行宽 ${icon.pixels[0]?.length}）`);
  const bad = new Set<string>();
  for (const row of icon.pixels) for (const ch of row) if (ch !== '.' && !icon.palette[ch]) bad.add(ch);
  check(bad.size === 0, `ICON 字符均在 palette 或 '.'（越界：${bad.size ? [...bad].join(',') : '无'}）`);
  check(Object.values(icon.palette).every((v: any) => /^#[0-9a-fA-F]{6}$/.test(v)), 'palette 全为合法 hex 颜色');
  const def = A.BEACON_BLOCK_DEF;
  check(def.kind === 'beacon' && def.name === '信标' && def.en === 'Beacon' && def.noMine === true && def.maxStack === 1,
    `DEF 信标/Beacon/kind=beacon/noMine/maxStack 1（实际 ${def.name}/${def.en}/${def.kind}）`);
  const eff = A.BEACON_EFFECTS;
  check(eff[1].id === 'speed' && eff[1].seconds === 8 && eff[1].amp === 0, `EFFECTS[1] speed 8s I（实际 ${eff[1].id}/${eff[1].seconds}/${eff[1].amp}）`);
  check(eff[2].id === 'speed' && eff[2].seconds === 10 && eff[2].amp === 0, `EFFECTS[2] speed 10s I（实际 ${eff[2].id}/${eff[2].seconds}/${eff[2].amp}）`);
  check(eff[3].id === 'haste' && eff[3].seconds === 10 && eff[3].amp === 0, `EFFECTS[3] haste 10s I（实际 ${eff[3].id}/${eff[3].seconds}/${eff[3].amp}）`);
  check(eff[4].id === 'haste' && eff[4].seconds === 12 && eff[4].amp === 1, `EFFECTS[4] haste 12s II（实际 ${eff[4].id}/${eff[4].seconds}/${eff[4].amp}）`);
  check(eff[0] === undefined && eff[5] === undefined, 'EFFECTS 越界 tier 无条目');
  check(A.BEACON_ACHIEVEMENT.id === 'beaconator' && A.BEACON_ACHIEVEMENT.zh === '信标师' && A.BEACON_ACHIEVEMENT.en === 'The Beaconator',
    `ACHIEVEMENT = beaconator / 信标师 / The Beaconator（实际 ${A.BEACON_ACHIEVEMENT.id}）`);

  /* —— 6. 基座五块常量 + 主线程挂接前后兼容 —— */
  check(B.IRON_BLOCK === 31 && B.GOLD_BLOCK === 32 && B.DIAMOND_BLOCK === 33 && B.COPPER_BLOCK === 52 && B.EMERALD_BLOCK === 53,
    `基座五块常量 = 31/32/33/52/53（实际 ${B.IRON_BLOCK}/${B.GOLD_BLOCK}/${B.DIAMOND_BLOCK}/${B.COPPER_BLOCK}/${B.EMERALD_BLOCK}）`);
  const bbb = (B as any).BEACON_BLOCK;
  check(bbb === undefined || bbb === 637, `主线程挂接前后兼容：B.BEACON_BLOCK undefined 或 === 637（实际 ${bbb}）`);

  console.log(`R35 BEACON CONTRACTS PASS: ${checks} checks`);
}

run(M);
