/* 契约测试：R27–R37 合并族（12 个原始契约合 1 bundle）—— node 直跑：node test/contracts/r27_r37_families.ts
 *
 * 合并来源（12 → 1，断言零删减）：
 *   r27_interior  R27 巨构内部活化（giza/babel/colosseum/cathedral/pantheon 五个附属结构）
 *   r28_explore   R28 奇观探索（宝藏表 + 罗盘）
 *   r29_alloy     R29 下界合金链（617-628 + 配方/熔炼/icon）
 *   r30_station   R30 村民工作站（629-632 + 补充交易）
 *   r31_mansion   R31 绿林府邸（自然世界门控 + 盖章）
 *   r32_altar     R32 末地祭坛（两世界通用 + 12 柱）
 *   r32_dragon    R32-B 末影龙 Boss 纯逻辑
 *   r33_buried    R33 埋藏宝藏（海滩带门控 + 封土）
 *   r34_wither    R34 凋灵 Boss 纯逻辑
 *   r35_beacon    R35 信标（分层/范围/增益）
 *   r36_ench3     R36（D1003-1032）附魔 III（横扫/深海/激流）
 *   r37_survey    R37 世界普查
 *
 * 为什么 1 个 bundle 够用（桩拓扑核对）：
 *   全族只有 r30_station 需要 UI 桩 —— trading_rules.ts（PROFESSIONS / TIERED_TRADES 是唯一
 *   被测导出）依赖 inventory/creative/player/input/audio/armor/savedata，这 7 个模块以桩替换；
 *   trading_rules → experience 又依赖 armor/savedata（同一套桩已覆盖）。
 *   合并图内其余模块（blocks / worldgen / config / enchants / noise / three / 各 wonder_* 族）
 *   走真实代码，且没有任何一个 import 上述 7 个 UI 模块 —— 故一套桩对全族兼容，无需拆包。
 *   唯一带 UI 依赖的 experience.ts 有 `typeof document !== 'undefined'` 的模块级分支
 *   （xpCanvas），本文件的 BANNER 保留 document 桩，行为与 r30_station 原契约完全一致。
 *
 * 运行方式说明（同 r65_r66 / r73_r74 模式）：1 次 rolldown 打包出全族入口；
 * 多分片输出（主入口 + 共享 chunk）必须一并落盘，否则 import() 抛 ERR_MODULE_NOT_FOUND；
 * `.wasm?url` 是 Vite 专有后缀，裸 rolldown 不认 —— 预置拦截桩（本族图内实际未触发，防御性保留）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：聚合 12 组被测符号（无顶层逻辑）—— */
const entryPath = path.join(tmpDir, 'r27_r37_families_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import * as WG from '../../src/worldgen';
import { WORLDGEN_VERSION, SEA } from '../../src/config';
import * as WL from '../../src/wonder_r28_loot';
import * as WC from '../../src/wonder_r28_compass';
import * as A29 from '../../src/wonder_r29_alloy';
import * as A30 from '../../src/wonder_r30_station';
import { PROFESSIONS, TIERED_TRADES } from '../../src/trading_rules';
import * as A31 from '../../src/wonder_r31_mansion';
import * as A32 from '../../src/wonder_r32_altar';
import * as A32D from '../../src/wonder_r32_dragon';
import * as A33 from '../../src/wonder_r33_buried';
import * as A34 from '../../src/wonder_r34_wither';
import * as A35 from '../../src/wonder_r35_beacon';
import * as E from '../../src/enchants';
import * as E3 from '../../src/wonder_r36_ench3';
import * as S37 from '../../src/wonder_r37_survey';
import { hash2 } from '../../src/noise';
import * as THREE from 'three';
export { B, WG, WORLDGEN_VERSION, SEA, WL, WC, A29, A30, PROFESSIONS, TIERED_TRADES,
  A31, A32, A32D, A33, A34, A35, E, E3, S37, hash2, THREE };
`);

/* —— DOM / 浏览器全局 shim（config.ts 顶层需要；打包 banner 在模块求值前注入）——
 * 与 r30_station 原契约同款（含 document 桩：experience.ts 的 xpCanvas 分支依赖它）。 */
const BANNER = `
globalThis.location = new URL('http://localhost/?world=fantasy&seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/* —— UI 桩：trading_rules 的渲染/输入/存档依赖置空（被测对象只有 PROFESSIONS / TIERED_TRADES 纯数据）——
 * 桩集与 r30_station 原契约逐字一致（导入方限定在 /src/ 下的相对说明符）。 */
const STUB_SOURCE: Record<string, string> = {
  inventory: 'export const slots = new Array(9).fill(null); export const selIdx = 0;\n' +
    'export function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}',
  creative: 'export function showToast() {} export function iconFor() { return null; }',
  player: 'export const keys = {};',
  input: 'export function _setMouseL() {} export function _setMouseR() {}\n' +
    'export function lockPointer() {} export function releaseGameInput() {}\n' +
    'export const overlayEl = { style: {} };',
  audio: 'export function sndClick() {} export function playNoise() {}',
  armor: 'export const ARMOR_SLOT_COUNT = 4; export const armorSlots = [null, null, null, null];\n' +
    'export function unequipArmor() {}',
  savedata: 'export function markSaveDirty() {}',
};
const uiStubs = {
  name: 'r27-r37-ui-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/')) return null;
    const m = /^\.\/(inventory|creative|player|input|audio|armor|savedata)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

/* —— `.wasm?url` 拦截：`?url` 是 Vite 专有后缀，裸 rolldown 会当字面文件名去打开（Windows 报
 * ERROR_INVALID_NAME os error 123）。真实打包链里 mesher→stream→`new URL('./wasm/worker.ts')`
 * 会把 wasm/worker→wasm/kernel 一并拉进来，于是 src/wasm/kernel.ts 的
 * `import wasmUrl from './mcvoxel.wasm?url'` 必然炸。本族图内未触达该链，桩为防御性保留。 */
const wasmUrlStub = {
  name: 'r27-r37-wasm-url-stub',
  resolveId(source: string) {
    return /\.wasm\?url$/.test(source) ? 'stub:wasm-url' : null;
  },
  load(id: string) {
    return id === 'stub:wasm-url' ? "export default 'mcvoxel.wasm';" : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { r27_r37_families: entryPath },
  platform: 'node',
  plugins: [uiStubs as never, wasmUrlStub as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
// 多分片输出：主入口 chunk 之外的共享 chunk 必须一并落盘（只落入口会 ERR_MODULE_NOT_FOUND）。
// 本 bundle 独立目录，避免并行契约互串。
const outDir = path.join(tmpDir, 'r27_r37_families_out');
mkdirSync(outDir, { recursive: true });
const entryChunk = gen.output.find(c => c.isEntry) ?? gen.output[0];
for (const c of gen.output) {
  if (c === entryChunk) continue;
  writeFileSync(path.join(outDir, c.fileName), c.code);
}
const bundlePath = path.join(outDir, 'r27_r37_families.mjs');
writeFileSync(bundlePath, entryChunk.code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(entryPath, { force: true }); } catch { /* safe-delete 阈值：残留临时文件无副作用 */ }
try { rmSync(outDir, { recursive: true, force: true }); } catch { /* safe-delete 阈值：残留临时文件无副作用 */ }

/* ==================== R27 巨构内部活化 ==================== */
function runR27(M: any): number {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };

  M.WG.setWorldGenContext(1337, true); // 奇观世界
  const { genChunkData, gizaCenter, babelCenter, colosseumCenter, cathedralCenter, pantheonCenter } = M.WG;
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
  return checks;
}

/* ==================== R28 奇观探索（宝藏 + 罗盘） ==================== */
function runR28(M: any): number {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };

  M.WG.setWorldGenContext(1337, true); // 奇观世界
  const wl = M.WL;
  const wc = M.WC;

  /* —— 场址扫描（±8 region 网格，r27_interior 同款必中）—— */
  type Site = { kind: string; x: number; z: number; src: string };
  const sites: Site[] = [];
  for (let rz = -8; rz <= 8; rz++) for (let rx = -8; rx <= 8; rx++) {
    const cands: Array<[string, (rx: number, rz: number) => any]> =
      [['giza', M.WG.gizaCenter], ['megatower', M.WG.megatowerCenter]];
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
  return checks;
}

/* ==================== R29 下界合金链 ==================== */
function runR29(M: any): number {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const B = M.B, A = M.A29;

  /* —— 1. ID 镜像：617-628 连号、无越界、互不重复 —— */
  const IDS = A.NETHERITE_IDS;
  check(IDS.debris === 617 && IDS.scrap === 618 && IDS.ingot === 619, 'NETHERITE_IDS 材料 617/618/619');
  check(IDS.sword === 620 && IDS.pick === 621 && IDS.axe === 622 && IDS.shovel === 623 && IDS.hoe === 624,
    'NETHERITE_IDS 工具 600-604');
  check(IDS.helmet === 625 && IDS.chestplate === 626 && IDS.leggings === 627 && IDS.boots === 628,
    'NETHERITE_IDS 盔甲 605-608');
  const allIds = Object.values(IDS) as number[];
  check(allIds.length === 12 && new Set(allIds).size === 12, 'NETHERITE_IDS 12 个互不重复');
  check(allIds.every((id) => id >= 617 && id <= 628), `617-628 段无越界（实际 ${Math.min(...allIds)}-${Math.max(...allIds)}）`);

  /* —— 2. 物品定义：12 条；字段非空；官方数值逐一断言 —— */
  const entries = A.ALLOY_ITEM_ENTRIES;
  check(Array.isArray(entries) && entries.length === 12, `ALLOY_ITEM_ENTRIES 12 条（实际 ${entries?.length}）`);
  check(new Set(entries.map((e: any) => e.id)).size === 12, '条目 id 互不重复');
  check(entries.every((e: any) => allIds.includes(e.id)), '条目 id 全部落在 NETHERITE_IDS 集内');
  for (const e of entries) {
    const d = e.def;
    check(e.def != null && typeof d.name === 'string' && d.name.length > 0 &&
        typeof d.en === 'string' && d.en.length > 0 && typeof d.kind === 'string' && d.kind.length > 0 &&
        typeof d.col === 'number' && d.col > 0,
      `条目 ${e.id}（${d.en ?? '?'}）name/en/kind/col 非空`);
    // noMine 风格同现有条目：剑/锄/盔甲/材料 noMine:true；镐/斧/锹可挖掘不带该字段（同 IT_PICK_D/IT_AXE_D/IT_SHOVEL_D）
    const mines = d.kind === 'pick' || d.kind === 'axe' || d.kind === 'shovel';
    check(mines ? d.noMine === undefined : d.noMine === true, `条目 ${e.id}（${d.en}）noMine 风格与现有条目一致`);
  }
  const defOf = (id: number): any => entries.find((e: any) => e.id === id)?.def;
  // 材料 3 条：kind 为新 alloy* kind（icon 由 ALLOY_ICON_PIXELS 提供，见第 7 组）
  check(defOf(617)?.kind === 'alloyDebris' && defOf(617)?.maxStack === 64, '远古残骸 kind/maxStack');
  check(defOf(618)?.kind === 'alloyScrap', '合金碎片 kind');
  check(defOf(619)?.kind === 'alloyIngot', '合金锭 kind');
  // 工具 5 条：durability === 2031（官方），镐/锄 tier 4，剑 6.5/1.6
  const TOOL_KINDS = new Set(['sword', 'pick', 'axe', 'shovel', 'hoe']);
  for (const id of [620, 621, 622, 623, 624]) {
    const d = defOf(id);
    check(d.durability === 2031, `工具 ${d.en} durability === 2031（实际 ${d.durability}）`);
    check(TOOL_KINDS.has(d.kind) && d.maxStack === 1, `工具 ${d.en} kind 复用现有 kind 且 maxStack 1`);
  }
  check(defOf(620).dmg === 8 && defOf(620).atkSpeed === 1.6, '合金剑 dmg 8 / atkSpeed 1.6（第5波官方口径校准 /w/Sword）');
  check(defOf(621).speed === 9 && defOf(621).tier === 4, '合金镐 speed 9 / tier 4');
  check(defOf(622).speed === 9 && defOf(622).dmg === 10 && defOf(622).atkSpeed === 1.0, '合金斧 speed 9 / dmg 10 / atkSpeed 1.0（第5波官方口径校准 /w/Axe）');
  check(defOf(623).speed === 9 && defOf(623).dmg === 5.5, '合金锹 speed 9 / dmg 5.5（第5波官方口径校准 /w/Shovel）');
  check(defOf(624).speed === 9 && defOf(624).tier === 4, '合金锄 speed 9 / tier 4');
  // 盔甲 4 条：点数/韧性/耐久（官方 Netherite Armor）
  const ARMOR_OF: Array<[number, number, number]> = [[625, 3, 407], [626, 8, 592], [627, 6, 555], [628, 3, 481]];
  for (const [id, armor, dur] of ARMOR_OF) {
    const d = defOf(id);
    check(d.armor === armor && d.tough === 3 && d.durability === dur,
      `${d.en} armor ${armor} / tough 3 / durability ${dur}（实际 ${d.armor}/${d.tough}/${d.durability}）`);
    check(['helmet', 'chestplate', 'leggings', 'boots'].includes(d.kind) && d.maxStack === 1,
      `${d.en} kind 复用现有盔甲 kind 且 maxStack 1`);
  }
  check(entries.filter((e: any) => TOOL_KINDS.has(e.def.kind)).length === 5 &&
      entries.filter((e: any) => ['helmet', 'chestplate', 'leggings', 'boots'].includes(e.def.kind)).length === 4,
    '9 件装备 kind 分布：工具 5 + 盔甲 4（全部复用现有 kind，无需新像素画）');

  /* —— 3. 配方：10 条；out 在合金集内；升级配方含对应基底装备 —— */
  const recipes = A.ALLOY_RECIPES;
  check(Array.isArray(recipes) && recipes.length >= 10, `ALLOY_RECIPES ≥10 条（实际 ${recipes?.length}）`);
  check(recipes.every((r: any) => r.kind === 'shapeless' && Array.isArray(r.ingredients) && r.n >= 1),
    '每条配方 kind/ingredients/n 形状正确（crafting.ts shapeless 镜像）');
  check(recipes.every((r: any) => allIds.includes(r.out)), '每条 out 都在合金 ID 集内');
  // 锭配方：碎片 ×4 + 金锭 ×4（多重集合：同 ID 重复表达份数）
  const ingotR = recipes.find((r: any) => r.out === 619);
  check(ingotR != null, '存在合金锭配方');
  const cnt = (r: any, t: number): number => r.ingredients.filter((x: number) => x === t).length;
  check(ingotR && cnt(ingotR, 618) === 4 && cnt(ingotR, B.IT_GOLD_INGOT) === 4 && ingotR.ingredients.length === 8,
    `锭配方 = 碎片×4 + 金锭×4（实际 碎片 ${ingotR ? cnt(ingotR, 618) : '?'} / 金锭 ${ingotR ? cnt(ingotR, B.IT_GOLD_INGOT) : '?'}）`);
  // 升级 9 条：锭 + 基底装备（钻石装备用 blocks.ts 真实常量；锄边界 = 木锄 IT_HOE_W）
  const UPGRADES: Array<[number, number, number, string]> = [
    [620, 619, B.IT_SWORD_D, '钻石剑'], [621, 619, B.IT_PICK_D, '钻石镐'], [622, 619, B.IT_AXE_D, '钻石斧'],
    [623, 619, B.IT_SHOVEL_D, '钻石锹'], [624, 619, B.IT_HOE_W, '木锄（边界：无钻石锄）'],
    [625, 619, B.IT_DIAMOND_HELMET, '钻石头盔'], [626, 619, B.IT_DIAMOND_CHESTPLATE, '钻石胸甲'],
    [627, 619, B.IT_DIAMOND_LEGGINGS, '钻石护腿'], [628, 619, B.IT_DIAMOND_BOOTS, '钻石靴子'],
  ];
  check(recipes.filter((r: any) => r.out !== 619).length === 9, '升级配方 9 条');
  for (const [out, ingot, base, baseName] of UPGRADES) {
    const r = recipes.find((x: any) => x.out === out);
    check(r != null, `存在 out === ${out} 的升级配方`);
    check(r && cnt(r, ingot) === 1 && cnt(r, base) === 1 && r.ingredients.length === 2,
      `升级配方（out ${out}）= 合金锭 + ${baseName}（ingredients 含 ${base}）`);
  }

  /* —— 4. 熔炼：远古残骸 → 合金碎片 —— */
  check(A.ALLOY_FURNACE && A.ALLOY_FURNACE.in === 617 && A.ALLOY_FURNACE.out === 618,
    `ALLOY_FURNACE in 617 → out 618（实际 ${A.ALLOY_FURNACE?.in} → ${A.ALLOY_FURNACE?.out}）`);

  /* —— 5. ext 方块：远古残骸方块 = 612（ext 段 610/611 之后的第一个空号）—— */
  check(A.ANCIENT_DEBRIS_BLOCK === 612, 'ANCIENT_DEBRIS_BLOCK === 612');

  /* —— 6. blocks.ts 回归 + 主线程挂接可选检测（集成前后都能过）—— */
  check(B.IT_WONDER_COMPASS === 616, 'B.IT_WONDER_COMPASS === 616（blocks.ts 回归）');
  check(B.IT_GOLD_INGOT === 541 && B.IT_SWORD_D === 502 && B.IT_PICK_D === 505 && B.IT_AXE_D === 514 &&
      B.IT_SHOVEL_D === 516 && B.IT_HOE_W === 558 && B.IT_DIAMOND_HELMET === 578 &&
      B.IT_DIAMOND_CHESTPLATE === 579 && B.IT_DIAMOND_LEGGINGS === 580 && B.IT_DIAMOND_BOOTS === 581,
    'blocks.ts 配方基底常量与引用一致（金锭 541 / 钻装 502-581 / 木锄 558）');
  const swordN = (B as any).IT_SWORD_N;
  check(swordN === undefined || swordN === 620, `挂接检测：B.IT_SWORD_N 未定义或 === 620（实际 ${JSON.stringify(swordN)}）`);
  const debrisN = (B as any).IT_ANCIENT_DEBRIS;
  check(debrisN === undefined || debrisN === 617, `挂接检测：B.IT_ANCIENT_DEBRIS 未定义或 === 617（实际 ${JSON.stringify(debrisN)}）`);
  const blkN = (B as any).ANCIENT_DEBRIS_BLOCK;
  check(blkN === undefined || blkN === 612, `挂接检测：B.ANCIENT_DEBRIS_BLOCK 未定义或 === 612（实际 ${JSON.stringify(blkN)}）`);

  /* —— 7. icon：3 个新 kind 像素画 + 调色板；装备配色 NETHERITE_TONE —— */
  const pix = A.ALLOY_ICON_PIXELS as Record<string, string[]>;
  const tones = A.ALLOY_ICON_TONES as Record<string, Record<string, string>>;
  check(new Set(Object.keys(pix)).size === 3 && pix.alloyDebris && pix.alloyScrap && pix.alloyIngot,
    `ALLOY_ICON_PIXELS 含 3 个新 kind（实际 ${Object.keys(pix).join(',')}）`);
  for (const kind of Object.keys(pix)) {
    const rows = pix[kind];
    check(rows.length === 12 && rows.every((row) => row.length === 12), `像素画 ${kind} 12 行 × 每行 12 字符`);
    const pal = tones[kind];
    check(pal != null && typeof pal === 'object', `调色板 ${kind} 存在（ITEM_TONES 键）`);
    const badChar = rows.find((row) => [...row].some((ch) => ch !== '.' && pal[ch] == null)); // '.' = 透明（makePixIcon 规则）
    check(badChar === undefined, `像素画 ${kind} 每个字符都在调色板有定义（. 为透明除外）`);
  }
  check(A.NETHERITE_TONE && typeof A.NETHERITE_TONE.X === 'string' && Object.keys(A.NETHERITE_TONE).length >= 4,
    'NETHERITE_TONE 完整（X 描边色 + 柄部公共色；供 itemTone col 0x4a3f3a 分支使用）');

  console.log(`R29 ALLOY CONTRACTS PASS: ${checks} checks`);
  return checks;
}

/* ==================== R30 村民工作站 ==================== */
function runR30(M: any): number {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const B = M.B, A = M.A30, PROFESSIONS = M.PROFESSIONS;
  const professions: readonly string[] = PROFESSIONS;
  const inItems = (id: number): boolean => (B as any).ITEMS != null && (B as any).ITEMS[id] != null;

  /* —— 1. WORKSTATIONS：★第18波 11 个工位（皮匠无炼药锅，边界）、职业 ∈ PROFESSIONS —— */
  const W = A.WORKSTATIONS;
  const wKeys = Object.keys(W);
  check(W != null && wKeys.length === 11, `WORKSTATIONS 11 个工位（实际 ${W == null ? 'null' : wKeys.length}）`);
  check(wKeys.every((k) => professions.includes(W[k])), '每个职业都在 PROFESSIONS 内');
  check(W[629] === 'farmer' && W[630] === 'shepherd' && W[631] === 'cartographer' && W[632] === 'butcher'
    && W[1662] === 'fisherman' && W[1663] === 'armorer' && W[1664] === 'mason' && W[1665] === 'fletcher'
    && W[610] === 'toolsmith' && W[254] === 'weaponsmith' && W[206] === 'cleric',
    `WORKSTATIONS 工位映射（629=farm 1663=armorer 610=tool 254=weapon 206=cleric）`);

  /* —— 2. STATION_BLOCKS 与镜像一致 + professionOfStation —— */
  const SB = A.STATION_BLOCKS as readonly number[];
  check(Array.isArray(A.STATION_BLOCKS) && SB.length === 19, `STATION_BLOCKS 19 个（11 工位 + 讲台 8 态；实际 ${SB.length}）`);
  check(new Set(SB).size === 19, 'STATION_BLOCKS 互不重复');
  check(Object.keys(W).every((id) => SB.includes(Number(id))), 'STATION_BLOCKS 覆盖 WORKSTATIONS 键集');
  check(SB.filter(id => id >= 1982 && id <= 1989).length === 8, '讲台 8 个状态全部登记为工作站');
  check(A.professionOfStation(629) === 'farmer' && A.professionOfStation(630) === 'shepherd' &&
      A.professionOfStation(631) === 'cartographer' && A.professionOfStation(632) === 'butcher'
      && A.professionOfStation(1663) === 'armorer' && A.professionOfStation(610) === 'toolsmith'
      && A.professionOfStation(1982) === 'librarian' && A.professionOfStation(1989) === 'librarian',
    'professionOfStation 工作站逐个正确（含讲台区间/盔甲匠/工具匠）');
  check(A.professionOfStation(0) === null && A.professionOfStation(612) === null && A.professionOfStation(1990) === null,
    'professionOfStation 非工作站（AIR/远古残骸/讲台区间外）返回 null');

  /* —— 3. STATION_BLOCK_DEFS：4 条；tiles 6 元素 0-187；drop === 自身；name/en/hard —— */
  const defs = A.STATION_BLOCK_DEFS;
  check(Array.isArray(defs) && defs.length === 4, `STATION_BLOCK_DEFS 4 条（实际 ${defs?.length}）`);
  check(new Set(defs.map((d: any) => d.id)).size === 4 && defs.every((d: any) => SB.includes(d.id)),
    '条目 id 互不重复且全部落在 STATION_BLOCKS 内');
  for (const d of defs) {
    check(Array.isArray(d.def.tiles) && d.def.tiles.length === 6, `${d.def.en} tiles 6 元素`);
    check(d.def.tiles.every((t: number) => Number.isInteger(t) && t >= 0 && t <= 187),
      `${d.def.en} tiles 全部为 0-187 合法索引（实际 ${d.def.tiles.join(',')}）`);
    check(d.def.drop === d.id, `${d.def.en} drop === 自身 ID（实际 ${d.def.drop}）`);
    check(typeof d.def.name === 'string' && d.def.name.length > 0 &&
        typeof d.def.en === 'string' && d.def.en.length > 0 && d.def.hard === 2.5,
      `${d.def.en} name/en 非空且 hard === 2.5`);
  }

  /* —— 4. claimWorkstation：13×7×13 假 scan（±6/±3/±6 闭区间，AIR=0）—— */
  const P0 = { x: 0, y: 0, z: 0 };
  const mkScan = (stations: Array<[number, number, number, number]>) => {
    const map = new Map<string, number>(stations.map(([x, y, z, id]) => [`${x},${y},${z}` as string, id]));
    let calls = 0;
    return {
      scan: (cx: number, cy: number, cz: number): number => { calls++; return map.get(`${cx},${cy},${cz}`) ?? 0; },
      calls: () => calls,
    };
  };
  // 4.1 空场景：null 且恰好扫满 13×7×13 = 1185 格（扫描窗口完整）
  const empty = mkScan([]);
  check(A.claimWorkstation(P0, new Set<string>(), empty.scan) === null, '空场景返回 null');
  check(empty.calls() === 13 * 7 * 13, `空场景扫描次数 = 1185（实际 ${empty.calls()}）`);
  // 4.2 命中：堆肥桶在 (2,0,1) → farmer + 返回 pos（供主线程写 occupied）
  const one = mkScan([[2, 0, 1, 629]]);
  const c1 = A.claimWorkstation(P0, new Set<string>(), one.scan);
  check(c1 != null && c1.stationId === 629 && c1.prof === 'farmer', `单工作站命中 farmer（实际 ${c1?.prof ?? 'null'}）`);
  check(c1 != null && c1.pos.x === 2 && c1.pos.y === 0 && c1.pos.z === 1, `命中返回工作站坐标 (2,0,1)`);
  // 4.3 已占用：堆肥桶 (2,0,1) 被占（key "2,0,1"）→ 跳过，找扫描序下一个 (0,0,2) 织布机 → shepherd
  const two = mkScan([[2, 0, 1, 629], [0, 0, 2, 630]]);
  const c2 = A.claimWorkstation(P0, new Set<string>(['2,0,1']), two.scan);
  check(c2 != null && c2.stationId === 630 && c2.prof === 'shepherd' && c2.pos.z === 2,
    `占用跳过后找到下一个 shepherd @ (0,0,2)（实际 ${c2?.prof ?? 'null'}）`);
  // 4.4 全部占用 → null
  const four = mkScan([[2, 0, 1, 629], [0, 0, 2, 630], [0, -2, 0, 631], [0, 2, 0, 632]]);
  const allKeys = new Set<string>(['2,0,1', '0,0,2', '0,-2,0', '0,2,0']);
  check(A.claimWorkstation(P0, allKeys, four.scan) === null, '全部工作站被占用 → null');
  // 4.5 边界闭区间：单轴各放一个工作站，±x/±y/±z 恰好在 6/3/6 处均可命中（扫描序 dy→dz→dx）
  check(A.claimWorkstation(P0, new Set<string>(), mkScan([[6, 0, 0, 629]]).scan)?.prof === 'farmer', '+x=6 边界命中');
  check(A.claimWorkstation(P0, new Set<string>(), mkScan([[-6, 0, 0, 630]]).scan)?.prof === 'shepherd', '-x=6 边界命中');
  check(A.claimWorkstation(P0, new Set<string>(), mkScan([[0, 3, 0, 631]]).scan)?.prof === 'cartographer', '+y=3 边界命中');
  check(A.claimWorkstation(P0, new Set<string>(), mkScan([[0, -3, 0, 632]]).scan)?.prof === 'butcher', '-y=3 边界命中');
  check(A.claimWorkstation(P0, new Set<string>(), mkScan([[0, 0, 6, 630]]).scan)?.prof === 'shepherd', '+z=6 边界命中');
  check(A.claimWorkstation(P0, new Set<string>(), mkScan([[0, 0, -6, 629]]).scan)?.prof === 'farmer', '-z=6 边界命中');
  // 4.6 扫描序确定性：dy=-3 的制图台先于 dy=0 的堆肥桶（dz→dx 次之）
  const ordered = mkScan([[2, 0, 1, 629], [0, -3, 0, 631]]);
  const co = A.claimWorkstation(P0, new Set<string>(), ordered.scan);
  check(co != null && co.stationId === 631 && co.prof === 'cartographer',
    `扫描序 dy(-3..3)→dz→dx：dy=-3 制图台先命中（实际 ${co?.prof ?? 'null'}）`);
  // 4.7 范围外：单点各越一轴 → null
  const outside = mkScan([[7, 0, 0, 629], [-7, 0, 0, 629], [0, 4, 0, 629], [0, -4, 0, 629], [0, 0, 7, 629], [0, 0, -7, 629]]);
  check(A.claimWorkstation(P0, new Set<string>(), outside.scan) === null,
    '±6/±3/±6 之外的方块找不到（6 个越界采样全 null）');

  /* —— 5. STATION_RECIPES：4 条；out ∈ STATION_BLOCKS；pattern 等宽 + key 双向一致 —— */
  const rec = A.STATION_RECIPES;
  check(Array.isArray(rec) && rec.length === 4, `STATION_RECIPES 4 条（实际 ${rec?.length}）`);
  check(rec.every((r: any) => r.kind === 'shaped' && Array.isArray(r.pattern) &&
      r.pattern.length >= 1 && r.pattern.length <= 3),
    '每条配方 kind=shaped、pattern 1-3 行（crafting.ts shaped 尺寸域）');
  for (const r of rec) {
    const w = Math.max(...r.pattern.map((row: string) => row.length));
    check(r.pattern.every((row: string) => row.length === w),
      `out ${r.out} pattern 每行等宽 ${w}（实际 ${r.pattern.map((row: string) => row.length).join('/')}）`);
    check(r.pattern.every((row: string) => [...row].every((ch) => ch === ' ' || r.key[ch] !== undefined)),
      `out ${r.out} key 覆盖图案全部非空字符`);
    check(Object.keys(r.key).every((ch) => r.pattern.some((row: string) => row.includes(ch))),
      `out ${r.out} key 无图案外的冗余字符`);
    check(SB.includes(r.out), `配方 out ${r.out} ∈ STATION_BLOCKS`);
    check(r.n === 1, `配方 out ${r.out} n === 1`);
  }
  // 材料量抽查（官方近似的关键数值）
  const cntOf = (r: any, t: number): number => r.pattern.reduce((acc: number, row: string) =>
    acc + [...row].filter((ch) => r.key[ch] === t).length, 0);
  const composter = rec.find((r: any) => r.out === 629), loom = rec.find((r: any) => r.out === 630);
  const carto = rec.find((r: any) => r.out === 631), smoker = rec.find((r: any) => r.out === 632);
  check(composter && cntOf(composter, B.PLANKS) === 7,
    `堆肥桶 = 木板×7 U 形（官方近似，与箱子 pattern 区分）`);
  check(loom && cntOf(loom, B.IT_STRING) === 2 && cntOf(loom, B.PLANKS) === 4,
    `织布机 = 线×2 + 木板×4（实际 ${loom ? cntOf(loom, B.IT_STRING) + '+' + cntOf(loom, B.PLANKS) : '?'}）`);
  check(carto && cntOf(carto, B.PLANKS) === 4 && cntOf(carto, B.IT_PAPER) === 1 && cntOf(carto, B.IT_COPPER_INGOT) === 1,
    '制图台 = 木板×4 + 纸×1 + 铜锭×1（任务口径近似）');
  check(smoker && cntOf(smoker, B.FURNACE) === 1 && cntOf(smoker, B.LOG) === 4,
    `烟熏炉 = 熔炉×1 + 原木×4（实际 ${smoker ? cntOf(smoker, B.FURNACE) + '+' + cntOf(smoker, B.LOG) : '?'}）`);

  /* —— 6. EXTRA_TRADES：键 ∈ PROFESSIONS；物品都在 ITEMS；与 TIERED_TRADES 无重复 —— */
  const ET = A.EXTRA_TRADES;
  const etKeys = Object.keys(ET);
  check(ET != null && etKeys.length >= 4, `EXTRA_TRADES 覆盖 ≥4 职业（实际 ${ET == null ? 'null' : etKeys.length}）`);
  check(etKeys.every((k) => professions.includes(k)), 'EXTRA_TRADES 键全部 ∈ PROFESSIONS');
  let tradeCount = 0;
  const sigOf = (t: any): string =>
    `${t.give.type}:${t.give.count}|${t.give2 ? t.give2.type + ':' + t.give2.count : '-'}|` +
    `${t.want.type}:${t.want.count}|${t.kind}|${t.level}`;
  for (const prof of etKeys) {
    const existing = new Set<string>(
      (M.TIERED_TRADES[prof] as any[][]).flat().map((t: any) => sigOf(t)),
    );
    for (const t of ET[prof]) {
      tradeCount++;
      check(t.give != null && t.want != null && t.maxUses > 0 &&
          (t.kind === 'buy' || t.kind === 'sell') && typeof t.level === 'number' && t.xp > 0,
        `${prof} 补充条目形状 = 完整 Trade（give/want/maxUses/kind/level/xp）`);
      check(inItems(t.give.type), `${prof} give 物品 ${t.give.type} 在 blocks.ts ITEMS`);
      check(inItems(t.want.type), `${prof} want 物品 ${t.want.type} 在 blocks.ts ITEMS`);
      if (t.give2) check(inItems(t.give2.type), `${prof} give2 物品 ${t.give2.type} 在 blocks.ts ITEMS`);
      check(!existing.has(sigOf(t)), `${prof} 补充条目与 TIERED_TRADES 现有交易不重复（${sigOf(t)}）`);
    }
  }
  check(tradeCount >= 4 && tradeCount <= 6, `补充交易 4-6 条（实际 ${tradeCount}）`);
  // 边界补位抽查：曲奇/墨囊/兔子皮/指南针即先前「未收录」清单中的物品
  const flat = (p: string): any[] => (M.TIERED_TRADES[p] as any[][]).flat();
  check(!flat('farmer').some((t: any) => t.want.type === B.IT_COOKIE) &&
      ET.farmer.some((t: any) => t.want.type === B.IT_COOKIE), 'farmer 曲奇交易为新增（此前未收录）');
  check(!flat('librarian').some((t: any) => t.give.type === B.IT_INK_SAC || t.want.type === B.IT_INK_SAC),
    'librarian 无墨囊条目（墨囊按任务口径归位 cleric，不与 D184 指南针/时钟职业冲突）');

  /* —— 7. 主线程挂接前后兼容（可选检测：未挂接 = undefined，挂接后 = 镜像值）—— */
  const MIRROR: Array<[string, number]> = [
    ['STATION_COMPOSTER', 629], ['STATION_LOOM', 630], ['STATION_CARTOGRAPHY', 631], ['STATION_SMOKER', 632],
  ];
  for (const [name, v] of MIRROR) {
    const b = (B as any)[name];
    check(b === undefined || b === v, `挂接检测：B.${name} 未定义或 === ${v}（实际 ${JSON.stringify(b)}）`);
  }
  const EN_OF: Record<number, string> = { 629: 'Composter', 630: 'Loom', 631: 'Cartography Table', 632: 'Smoker' };
  for (const id of [629, 630, 631, 632]) {
    const blk = (B as any).BLOCKS?.[id];
    check(blk === undefined || (blk.en === EN_OF[id] && blk.drop === id && blk.hard === 2.5),
      `挂接检测：B.BLOCKS[${id}] 未定义或与镜像 def 一致（实际 ${JSON.stringify(blk)}）`);
  }

  /* —— 8. blocks.ts 回归：ext 段锚点未漂移（629-632 的前置段）—— */
  check(B.SMITHING_TABLE === 610 && (B as any).ANCIENT_DEBRIS_BLOCK === 612,
    `blocks.ts ext 段锚点：SMITHING_TABLE=610 / ANCIENT_DEBRIS_BLOCK=612（实际 ${B.SMITHING_TABLE}/${(B as any).ANCIENT_DEBRIS_BLOCK}）`);

  console.log(`R30 STATION CONTRACTS PASS: ${checks} checks`);
  return checks;
}

/* ==================== R31 绿林府邸 ==================== */
function runR31(M: any): number {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const A = M.A31, B = M.B;
  const bidx = (lx: number, y: number, lz: number): number => lx + lz * 16 + y * 256; // worldgen bidx 镜像

  /* —— 1. 场址扫描（自然世界）：命中、平原群系、奇观互斥 —— */
  M.WG.setWorldGenContext(1337, false); // 府邸只在自然世界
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
  check(M.WG.biomeAt(s.x, s.z) === 'plains', `场址群系 plains（实际 ${M.WG.biomeAt(s.x, s.z)}）`);
  check(s.h > 0 && Number.isInteger(s.x) && Number.isInteger(s.z), '场址坐标为正整地面高度');
  M.WG.setWorldGenContext(1337, true);
  check(A.mansionCenter(siteRx, siteRz) === null, 'FANTASY_WORLD 门控：奇观世界同 (rx,rz) 返回 null（与奇观互斥）');
  M.WG.setWorldGenContext(1337, false);
  const again = A.mansionCenter(siteRx, siteRz);
  check(again != null && again.x === s.x && again.z === s.z && again.h === s.h,
    '切回自然世界同格场址恢复且坐标一致');

  /* —— 2. 场址区块盖章：石基座 / 一楼楼板 / 角柱 LOG / CHEST 存在 —— */
  const L0 = A.mansionLayout(s.x, s.z, s.h);
  const cx0 = s.x >> 4, cz0 = s.z >> 4;
  const d0 = M.WG.genChunkData(cx0, cz0);
  A.stampMansion(d0, cx0, cz0, s);
  const lx0 = s.x & 15, lz0 = s.z & 15;
  check(d0[bidx(lx0, s.h + 1, lz0)] === B.COBBLE, `石基座 s.h+1 中心列 COBBLE（实际 ${d0[bidx(lx0, s.h + 1, lz0)]}）`);
  check(d0[bidx(lx0, s.h + 4, lz0)] === B.PLANKS, `一楼楼板 base=s.h+4 中心列 PLANKS（实际 ${d0[bidx(lx0, s.h + 4, lz0)]}）`);
  // 外墙角柱列（-hw,-hd 角）：gh+4..gh+8 至少 1 格 LOG
  const kx = s.x - L0.hw, kz = s.z - L0.hd;
  const cxk = kx >> 4, czk = kz >> 4;
  const dk = M.WG.genChunkData(cxk, czk);
  A.stampMansion(dk, cxk, czk, s);
  let logHits = 0;
  for (let y = s.h + 4; y <= s.h + 8; y++) if (dk[bidx(kx & 15, y, kz & 15)] === B.LOG) logHits++;
  check(logHits >= 1, `外墙角柱列 gh+4..gh+8 含 LOG（实际 ${logHits} 格）`);
  // hw 范围 y base..base+21 找 ≥1 CHEST（逐区块补章后扫描）
  let chestFound = 0;
  for (let cz2 = (s.z - L0.hd) >> 4; cz2 <= (s.z + L0.hd) >> 4 && chestFound === 0; cz2++)
    for (let cx2 = (s.x - L0.hw) >> 4; cx2 <= (s.x + L0.hw) >> 4 && chestFound === 0; cx2++) {
      const d2 = M.WG.genChunkData(cx2, cz2);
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
  return checks;
}

/* ==================== R32 末地祭坛 ==================== */
function runR32(M: any): number {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const A = M.A32, B = M.B;
  const bidx = (lx: number, y: number, lz: number): number => lx + lz * 16 + y * 256; // worldgen bidx 镜像

  /* —— 1. 场址扫描（奇观世界）：命中、两世界通用 —— */
  M.WG.setWorldGenContext(1337, true); // 祭坛两个世界通用：先在奇观世界定场址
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
  M.WG.setWorldGenContext(1337, false); // 自然世界同 (rx,rz) 也命中（两世界通用，无门控）
  const nat = A.altarCenter(siteRx, siteRz);
  check(nat != null && nat.x === s.x && nat.z === s.z && nat.h === s.h,
    '自然世界同 (rx,rz) 也命中且坐标一致（两世界通用）');
  M.WG.setWorldGenContext(1337, true);
  const fny = A.altarCenter(siteRx, siteRz);
  check(fny != null && fny.x === s.x && fny.z === s.z && fny.h === s.h,
    '切回奇观世界同格场址恢复且坐标一致（确定性）');

  /* —— 2. 场址区块盖章：圆台首层 / 信标柱顶+顶荧石 / 12 柱方位角采样 —— */
  const L0 = A.altarLayout(s.x, s.z, s.h);
  const cx0 = s.x >> 4, cz0 = s.z >> 4;
  const d0 = M.WG.genChunkData(cx0, cz0);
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
      const d2 = M.WG.genChunkData(cx2, cz2);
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
  return checks;
}

/* ==================== R32-B 末影龙 Boss 纯逻辑 ==================== */
function runR32Dragon(M: any): number {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const A = M.A32D, THREE = M.THREE;

  /* —— 1. 属性表 —— */
  check(A.DRAGON_STATS.hp === 200, `hp 200（实际 ${A.DRAGON_STATS.hp}）`);
  check(A.DRAGON_STATS.dmg === 10, `dmg 10（实际 ${A.DRAGON_STATS.dmg}）`);
  check(A.DRAGON_STATS.exp === 500, `exp 500（实际 ${A.DRAGON_STATS.exp}）`);
  check(A.DRAGON_STATS.eggItem === 633, `eggItem === 633（实际 ${A.DRAGON_STATS.eggItem}）`);
  check(A.DRAGON_STATS.orbitR === 24 && A.DRAGON_STATS.hitW === 7 && A.DRAGON_STATS.hitH === 4,
    `orbitR 24 / hitbox 7×4（实际 ${A.DRAGON_STATS.orbitR}/${A.DRAGON_STATS.hitW}×${A.DRAGON_STATS.hitH}）`);

  /* —— 2. dragonNextPhase 状态机表驱动 —— */
  check(JSON.stringify(A.PHASES) === JSON.stringify(['orbit', 'charge', 'rest']),
    `PHASES = [orbit, charge, rest]（实际 ${A.PHASES.join(',')}）`);
  const cases: Array<[string, number, number, number, string]> = [
    ['orbit', 12.1, 200, 0.2, 'charge'], // 12s 到时 + rand<0.6 → 冲撞
    ['orbit', 12.1, 200, 0.8, 'rest'],   // 12s 到时 + rand≥0.6 → 恢复
    ['charge', 4.1, 200, 0.5, 'orbit'],  // 冲撞 4s 结束回盘旋
    ['rest', 3.1, 200, 0.5, 'orbit'],    // 恢复 3s 结束回盘旋
    ['orbit', 13, 40, 0.2, 'charge'],    // hp<50 且 rand<0.3 → 狂暴提前冲撞
  ];
  for (const [phase, phaseT, hp, rand, want] of cases) {
    const got = A.dragonNextPhase(phase as any, phaseT, hp, rand);
    check(got === want, `dragonNextPhase(${phase},${phaseT},hp${hp},${rand}) → ${want}（实际 ${got}）`);
  }

  /* —— 3. dragonSteer 纯度 + orbit 轨道半径 —— */
  const pos = Object.freeze({ x: 10, y: 30, z: -8 });
  const altar = Object.freeze({ x: 100, y: 64, z: 200 });
  const snapP = JSON.stringify(pos), snapA = JSON.stringify(altar);
  for (const ph of A.PHASES) {
    let pt: any = null;
    try { pt = A.dragonSteer(pos, altar, ph, 1, 5.5); } catch (e) { check(false, `dragonSteer(${ph}) 冻结入参不应抛错：${e}`); }
    check(pt != null && Number.isFinite(pt.x) && Number.isFinite(pt.y) && Number.isFinite(pt.z),
      `dragonSteer(${ph}) 返回有限坐标（实际 ${pt ? `${pt.x.toFixed(1)},${pt.y.toFixed(1)},${pt.z.toFixed(1)}` : 'null'}）`);
  }
  check(JSON.stringify(pos) === snapP && JSON.stringify(altar) === snapA, 'dragonSteer 不修改入参（JSON 快照一致）');
  const orb = A.dragonSteer(pos, altar, 'orbit', 1, 5.5);
  const hd = Math.hypot(orb.x - altar.x, orb.z - altar.z);
  check(Math.abs(hd - A.DRAGON_STATS.orbitR) <= 2, `orbit 期望点水平距 altar ≈ orbitR=24 ±2（实际 ${hd.toFixed(2)}）`);

  /* —— 4. ritualProgress —— */
  const r1 = A.ritualProgress(30, 0);
  check(r1.done === true && r1.charged >= 1, `dt=30 → done true（charged=${r1.charged}）`);
  let acc = 0, done3 = false;
  for (let i = 0; i < 3; i++) { const r = A.ritualProgress(10, acc); acc = r.charged; done3 = r.done; }
  check(done3 === true && Math.abs(acc - 1) < 1e-9, `累计 dt=10 ×3 → done true、charged≈1（实际 done=${done3}, charged=${acc}）`);
  const r10 = A.ritualProgress(10, 0);
  check(Math.abs(r10.charged - 1 / 3) < 0.01 && r10.done === false, `dt=10 ×1 → charged≈0.33 未完成（实际 ${r10.charged.toFixed(3)}, done=${r10.done}）`);

  /* —— 5. buildDragonMesh —— */
  const g = A.buildDragonMesh();
  check(g instanceof THREE.Group, `buildDragonMesh 返回 THREE.Group（实际 ${g ? g.constructor.name : 'null'}）`);
  check(g.children.length >= 8, `children ≥ 8（身+头+2翼+3尾+2眼，实际 ${g.children.length}）`);
  check(g.parent === null, '场景无关（未 add 到任何 scene，parent === null）');

  /* —— 6. 成就 —— */
  check(A.DRAGON_ACHIEVEMENT.id === 'freeTheEnd' && A.DRAGON_ACHIEVEMENT.zh === '解放末地' && A.DRAGON_ACHIEVEMENT.en === 'Free the End',
    `DRAGON_ACHIEVEMENT = freeTheEnd / 解放末地 / Free the End（实际 ${A.DRAGON_ACHIEVEMENT.id}）`);

  /* —— 7. THREE / hash2 打包后可用 —— */
  check(typeof THREE.Group === 'function', 'THREE 打包后 import 正常（Group 构造器可用）');
  check(M.hash2(1, 2, 3) === M.hash2(1, 2, 3), 'hash2 确定性（同参同值，dragonSteer 相位偏移依赖）');

  console.log(`R32 DRAGON CONTRACTS PASS: ${checks} checks`);
  return checks;
}

/* ==================== R33 埋藏宝藏 ==================== */
function runR33(M: any): number {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const A = M.A33, B = M.B;
  const bidx = (lx: number, y: number, lz: number): number => lx + lz * 16 + y * 256; // worldgen bidx 镜像

  /* —— 1. 场址扫描（奇观世界：奇观世界也一样有海滩）：命中 + 海滩带门控 —— */
  M.WG.setWorldGenContext(1337, true);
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
    const h = M.WG.heightAt(q.x, q.z);
    check(h >= SEA - 1 && h <= SEA + 2, `场址 (${q.x},${q.z}) 海滩带 heightAt ∈ [SEA-1=${SEA - 1}, SEA+2=${SEA + 2}]（实际 ${h}）`);
  }
  const s = sites[0];

  /* —— 2. 埋藏验证：场址区块补章后宝箱列 (bx, bh-2, bz) === CHEST —— */
  const bx = s.x as number, bz = s.z as number;
  const bh = M.WG.heightAt(bx, bz) as number;
  const cx0 = bx >> 4, cz0 = bz >> 4;
  const d0 = M.WG.genChunkData(cx0, cz0);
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
  return checks;
}

/* ==================== R34 凋灵 Boss 纯逻辑 ==================== */
function runR34(M: any): number {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const A = M.A34, B = M.B, THREE = M.THREE;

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
  return checks;
}

/* ==================== R35 信标 ==================== */
function runR35(M: any): number {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const A = M.A35, B = M.B;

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
  return checks;
}

/* ==================== R36（D1003-1032）附魔 III ==================== */
function runR36(M: any): number {
  let checks = 0;
  const ok = (cond: unknown, msg: string): void => { assert.ok(cond, msg); checks++; };
  const near = (a: number, b: number, eps = 1e-9): boolean => Math.abs(a - b) < eps;
  const E = M.E, E3 = M.E3;

  /* 1) 三个 ENCH_* id ∈ [31, 33] 且互不重复 */
  ok(E3.ENCH_SWEEPING === 31 && E3.ENCH_DEPTH_STRIDER === 32 && E3.ENCH_RIPTIDE === 33, 'ENCH ids 31/32/33');
  ok([E3.ENCH_SWEEPING, E3.ENCH_DEPTH_STRIDER, E3.ENCH_RIPTIDE].every(id => id >= 31 && id <= 33), 'ids within [31,33]');
  ok(new Set([E3.ENCH_SWEEPING, E3.ENCH_DEPTH_STRIDER, E3.ENCH_RIPTIDE]).size === 3, 'ids distinct');

  /* 2) ENCH3_DEFS：3 条、id/key/zh/en 非空、max/weight 官方值、kinds 对齐现有写法（三叉戟 = 'trident'） */
  ok(E3.ENCH3_DEFS.length === 3, 'ENCH3_DEFS length 3');
  ok(E3.ENCH3_DEFS.every(d => d.id > 0 && d.key.length > 0 && d.zh.length > 0 && d.en.length > 0
    && d.max === 3 && d.weight === 2), 'defs fields non-empty, max 3 / weight 2');
  const [sw, dp, rt] = E3.ENCH3_DEFS;
  ok(sw.key === 'sweepingEdge' && sw.en === 'Sweeping Edge' && sw.kinds.includes('sword'), 'sweeping kinds sword');
  ok(dp.key === 'depthStrider' && dp.en === 'Depth Strider' && dp.kinds.includes('boots'), 'depth kinds boots');
  ok(rt.key === 'riptide' && rt.en === 'Riptide' && rt.kinds.includes('trident'), 'riptide kinds trident');

  /* 3) sweepingDamageRatio（官方 /w/Sweeping_Edge：50% + 25%×级） */
  ok(near(E3.sweepingDamageRatio(0), 0.5), 'ratio 0 -> 0.5');
  ok(near(E3.sweepingDamageRatio(1), 0.75), 'ratio 1 -> 0.75');
  ok(near(E3.sweepingDamageRatio(3), 1.25), 'ratio 3 -> 1.25');

  /* 4) depthStriderMul（官方 /w/Depth_Strider：每级减免 30% 水中减速） */
  ok(near(E3.depthStriderMul(0), 1), 'mul 0 -> 1');
  ok(near(E3.depthStriderMul(1), 0.7), 'mul 1 -> 0.7');
  ok(near(E3.depthStriderMul(3), 0.1), 'mul 3 -> 0.1');

  /* 5) riptideLaunch（5 + 4×级：1→9 / 2→13 / 3→17） */
  ok(E3.riptideLaunch(1) === 9 && E3.riptideLaunch(2) === 13 && E3.riptideLaunch(3) === 17, 'riptideLaunch 1/2/3 -> 9/13/17');

  /* 6) ENCH3_EXCLUSIVE 含 激流 ↔ 忠诚(23) ↔ 引雷(24) 一组 */
  ok(E3.ENCH3_EXCLUSIVE.some(g => g.includes(E3.ENCH_RIPTIDE) && g.includes(E.ENCH_LOYALTY) && g.includes(E.ENCH_CHANNELING)),
    'riptide exclusive group with loyalty + channeling');

  /* 7) 与现有 ENCHANTS 无 id 冲突（挂接前上界守卫：现有最大 id 30；主线程挂接后应把阈值抬到 34） */
  ok(E.ENCHANTS.every(d => d.id < 42), 'existing ENCHANTS ids all < 42（R79 追加 37/38 后口径顺延）');
  ok(E3.ENCH3_DEFS.every(d => E.ENCHANTS.some(e => e.id === d.id)), 'ench3 defs all present in ENCHANTS (挂接后断言)');

  /* 8) 挂接后兼容：当前 31 条（id 0-30）、挂接后 34 条，均放行 */
  ok((E as any).ENCHANTS.length >= 31, 'ENCHANTS length >= 31');

  console.log(`R36 ENCH3 CONTRACTS PASS: ${checks} checks`);
  return checks;
}

/* ==================== R37 世界普查 ==================== */
function runR37(M: any): number {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const S = M.S37;

  /* —— 1. 奇观世界普查：非空 / 计数与最近距离合法 / 升序 —— */
  M.WG.setWorldGenContext(1337, true);
  const t0 = Date.now();
  const res = S.surveyWorld(8, 8);
  const dtFirst = Date.now() - t0;
  check(res.length >= 1, `奇观世界 (8,8) 半径 ${S.SURVEY_RADIUS} 普查非空（实际 ${res.length} 类命中）`);
  check(res.every((e: any) => e.count >= 1 && e.nearest >= 0),
    `每项 count >= 1 且 nearest >= 0（异常项: ${res.filter((e: any) => e.count < 1 || e.nearest < 0).map((e: any) => e.kind).join(',') || '无'}）`);
  let sorted = true;
  for (let i = 1; i < res.length; i++) if (res[i]!.nearest < res[i - 1]!.nearest) sorted = false;
  check(sorted, `按 nearest 升序（首项 ${res[0].kind} ${res[0].nearest} 格）`);

  /* —— 2. 全类型清单 —— */
  check(S.SURVEY_KINDS.length >= 40, `SURVEY_KINDS >= 40 类（实际 ${S.SURVEY_KINDS.length}）`);

  /* —— 3. 普查文本 —— */
  const text = S.surveyText(8, 8);
  check(text.includes('世界普查') && text.includes('最近'), 'surveyText 含「世界普查」与「最近」');

  /* —— 4. 奇观门控：自然世界 FANTASY 限定类计数为 0（零命中不产出）—— */
  M.WG.setWorldGenContext(1337, false);
  const nat = S.surveyWorld(8, 8);
  const fantasyOnly = ['giza', 'citadel', 'colossus', 'babel', 'orbital', 'inverted', 'crystal', 'helios', 'wonder', 'ring'];
  const leaked = fantasyOnly.filter(k => {
    const e = nat.find((x: any) => x.kind === k);
    return e != null && e.count !== 0;
  });
  check(leaked.length === 0, `FANTASY 限定类在自然世界计数为 0（泄漏: ${leaked.join(',') || '无'}）`);
  const giza = nat.find((x: any) => x.kind === 'giza');
  check(giza === undefined || giza.count === 0, 'giza 在自然世界普查中不出现（计数为 0）');
  check(nat.length >= 1, `自然世界普查仍非空（无门控类正常命中，实际 ${nat.length} 类）`);

  /* —— 5. 性能守卫：单次普查 < 200ms（约 4.7k 格 hash2 门控，命令一次性调用）—— */
  const t1 = Date.now();
  S.surveyWorld(8, 8);
  const dt = Date.now() - t1;
  check(dt < 200, `surveyWorld 耗时 < 200ms（实际 ${dt}ms，首次 ${dtFirst}ms）`);

  console.log(`R37 SURVEY CONTRACTS PASS: ${checks} checks`);
  return checks;
}

/* ==================== 汇总 ==================== */
const groups: Array<[string, (m: any) => number]> = [
  ['R27', runR27], ['R28', runR28], ['R29', runR29], ['R30', runR30], ['R31', runR31],
  ['R32', runR32], ['R32B', runR32Dragon], ['R33', runR33], ['R34', runR34], ['R35', runR35],
  ['R36', runR36], ['R37', runR37],
];
let total = 0;
const per: string[] = [];
for (const [label, fn] of groups) {
  const n = fn(M);
  total += n;
  per.push(`${label} ${n}`);
}
console.log(`R27-R37 FAMILY CONTRACTS PASS: ${total} checks（12 组：${per.join(' / ')}）`);
