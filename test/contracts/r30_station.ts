/* 契约测试：R30 村民工作站 —— node 直跑：node test/contracts/r30_station.ts
 *
 * 被测模块（独立文件，直接 import，无共享文件依赖）：
 *   src/wonder_r30_station.ts —— WORKSTATIONS / STATION_BLOCKS / STATION_BLOCK_DEFS /
 *                                STATION_RECIPES / StationClaim / claimWorkstation /
 *                                professionOfStation / EXTRA_TRADES
 *
 * 覆盖：
 *   1. WORKSTATIONS：4 键（629-632）、每个职业 ∈ PROFESSIONS（trading_rules 真实导出）
 *   2. STATION_BLOCK_DEFS：4 条；tiles 6 元素且 0-187 合法索引；drop === 自身 ID；name/en 非空、hard 2.5
 *   3. claimWorkstation：13×7×13 假 scan（±6/±3/±6 闭区间，AIR=0）——空场景 null 且全格扫描；
 *      命中返回职业 + pos；已占用（occupied 含 "x,y,z" key）→ 跳过找扫描序下一个；范围外找不到
 *   4. STATION_RECIPES：4 条；out ∈ STATION_BLOCKS；pattern 每行等宽（1-3 行）；key 与图案字符双向一致
 *   5. EXTRA_TRADES：键 ∈ PROFESSIONS；give/give2/want 物品都在 blocks.ts ITEMS 注册表；
 *      与 TIERED_TRADES 现有条目无重复（补边界不重录）
 *   6. 主线程挂接前后兼容：B.STATION_COMPOSTER 等 4 常量、B.BLOCKS[629..632] 均可选检测（undefined 或 === 镜像）
 *   7. blocks.ts 回归：ext 段锚点 SMITHING_TABLE=610 / ANCIENT_DEBRIS_BLOCK=612 未漂移
 *
 * 运行方式（与 lapis.ts / r29_alloy.ts 同构）：src 模块以无扩展名说明符互相引用且 config.ts 顶层访问
 * location/localStorage —— Node 原生 import 无法解析，用项目自带的 rolldown 打包为单文件 ESM 再 import。
 * trading_rules.ts 的 UI 依赖（inventory/input/player/savedata/creative/audio/armor）以桩模块替换——
 * 只为取得 PROFESSIONS / TIERED_TRADES 纯数据；blocks / wonder_r30_station / enchants / experience 走真实代码。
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
const entryPath = path.join(tmpDir, 'r30_station_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import * as A from '../../src/wonder_r30_station';
import { PROFESSIONS, TIERED_TRADES } from '../../src/trading_rules';
export { B, A, PROFESSIONS, TIERED_TRADES };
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

/* —— UI 桩：trading_rules 的渲染/输入/存档依赖置空（被测对象只有 PROFESSIONS / TIERED_TRADES 纯数据）—— */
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
  name: 'r30-station-ui-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !importer.replace(/\\/g, '/').includes('/src/')) return null;
    const m = /^\.\/(inventory|creative|player|input|audio|armor|savedata)$/.exec(source);
    return m ? 'stub:' + m[1] : null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const rolldownPath = path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs');
const rolldown = await import(pathToFileURL(rolldownPath).href);
const built = await rolldown.rolldown({
  input: { p: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
  plugins: [uiStubs],
});
const out = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, `r30_station_bundle.${process.pid}.mjs`);
writeFileSync(bundlePath, out.output[0].code);
const M = await import(pathToFileURL(bundlePath).href);
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }

function run(M: any): void {
  let checks = 0;
  const check = (ok: boolean, msg: string): void => { checks++; assert.ok(ok, msg); };
  const B = M.B, A = M.A, PROFESSIONS = M.PROFESSIONS;
  const professions: readonly string[] = PROFESSIONS;
  const inItems = (id: number): boolean => (B as any).ITEMS != null && (B as any).ITEMS[id] != null;

  /* —— 1. WORKSTATIONS：4 键、职业 ∈ PROFESSIONS、逐键数值 —— */
  const W = A.WORKSTATIONS;
  const wKeys = Object.keys(W);
  check(W != null && wKeys.length === 4, `WORKSTATIONS 4 键（实际 ${W == null ? 'null' : wKeys.length}）`);
  check(wKeys.every((k) => professions.includes(W[k])), '每个职业都在 PROFESSIONS 内');
  check(W[629] === 'farmer' && W[630] === 'shepherd' && W[631] === 'cartographer' && W[632] === 'butcher',
    `WORKSTATIONS 逐键 629-632（实际 ${W[629]}/${W[630]}/${W[631]}/${W[632]}）`);

  /* —— 2. STATION_BLOCKS 与镜像一致 + professionOfStation —— */
  const SB = A.STATION_BLOCKS as readonly number[];
  check(Array.isArray(A.STATION_BLOCKS) && SB.length === 4, 'STATION_BLOCKS 4 个');
  check(SB.join(',') === '629,630,631,632', `STATION_BLOCKS = 629-632 连号（实际 ${SB.join(',')}）`);
  check(new Set(SB).size === 4, 'STATION_BLOCKS 互不重复');
  check(SB.every((id) => W[id] !== undefined), 'STATION_BLOCKS 与 WORKSTATIONS 键集一致');
  check(A.professionOfStation(629) === 'farmer' && A.professionOfStation(630) === 'shepherd' &&
      A.professionOfStation(631) === 'cartographer' && A.professionOfStation(632) === 'butcher',
    'professionOfStation 四工作站逐个正确');
  check(A.professionOfStation(0) === null && A.professionOfStation(612) === null && A.professionOfStation(610) === null,
    'professionOfStation 非工作站（AIR/远古残骸/锻造台）返回 null');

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
    `堆肥桶 = 木板×7 U 形（官方近似，与箱子 pattern 区分）'?'}）`);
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
}

run(M);
