/* 契约测试：R75 附魔扩展确认 + R76 红石 IX（QC / 阳光探测器 / 比较器容量读数）
 * —— node 直跑：node test/contracts/r75_r76.ts
 *
 * 本批为「侦察确认批」：目标功能均已在前序回合落地，契约把实现口径行为级锁死，防回归。
 *
 * 覆盖（4 个自打包 bundle，各自独立桩集，r71_r72 模式）：
 *   A. r75_ench（enchants/blocks 真实，零桩）
 *      1. 附魔注册确认：经验修补 Mending(7，Day3)、绑定诅咒 Binding(29)/消失诅咒 Vanishing(30，
 *         R12-E D355-356)、冰霜行者 Frost Walker(34)/疾行(35)/灵魂疾行(36，R39-F)——id/名称/
 *         上限/权重/kinds/宝物级（TREASURE 恰含 7/29/30，Frost Walker 为可附魔台非宝物）；
 *         COST_RANGES 费用区间行为级（enchantLevelForCost）；enchLevelOf/setEnchant 扁平编码；
 *         applicableEnchants(靴子) 含 Mending/Frost Walker/Binding。
 *   B. r75_mending（experience/armor/enchants/blocks 真实；桩 config/savedata）
 *      2. 经验修补行为级（官方 Mending：每 1 点经验修 2 点耐久、只修带附魔的受损物品、
 *         未修满前经验不入玩家条、溢出照常入账；armorSlots 装备路径 + registerMendingSource
 *         快捷栏晚绑定路径）。
 *   C. r75_qc_detector（redstone_rules/redstone_ext_rules/blocks 真实，零桩——两模块零 world 依赖）
 *      3. R47 QC（准连接性）确认：blockPowered 对「侧下一层且指向覆盖元件正下格」的带强线
 *         弱供能；强度 0 / 线被连接导向他方 → 不供能；孤立线 4 向全开；正下格线走常规路径
 *         且不重复触发 QC。
 *      4. 阳光探测器信号曲线确认（D613）：官方逐刻表端点——晴天正午平台 15（4295-7705）、
 *         午夜 0（13670-22330）、雨天峰值 12（×0.8）、反相 = 15 − 内部天空光照（午夜 11）、
 *         过渡段 0-15 单调、daylightFactor = 内部天空光照/15。
 *   D. r75_ext_container（redstone_ext/redstone.ts/blocks 真实 + 消费者桩 + world 桩带 chunk.ext 侧表）
 *      5. R47 天空光缩放行为级（redstone_ext refreshSensor/updateSensors 同式）：
 *         level = round(官方曲线 × getLightRaw 天空光比例 /15)——满天空光 15、7/15 天空光 → 7、
 *         遮挡 → 0；反相 + 夜 + 缩放组合（11 × 7/15 → 5）。
 *      6. 比较器容器容量读数精确公式（D434，走真实 containerFillAt → computeAnalog →
 *         __mcComparatorLevel 落表全链）：signal = floor(1 + 占用率 × 14)——空容器 0、
 *         27/27 满箱 15、14/27 → 8、1/27 → 1（占用率按 count/maxStackFor 折算）。
 *
 * 运行方式说明（同 r71_r72/r73_r74 自打包模式）：重依赖以桩模块替换；blocks/redstone_rules/
 * redstone_ext_rules/enchants/experience/armor/redstone_ext/redstone.ts 全走真实代码。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

async function bundle(name: string, entrySource: string, stubs: Record<string, string>, stubMatch: RegExp) {
  const entryPath = path.join(tmpDir, name + '_entry.ts');
  writeFileSync(entryPath, entrySource);
  const leafStubs = {
    name: name + '-leaf-stubs',
    resolveId(source: string, importer: string | undefined) {
      if (!importer) return null;
      const imp = importer.replace(/\\/g, '/');
      if (!imp.includes('/src/') && !imp.includes(name + '_entry')) return null;
      const m = stubMatch.exec(source.replace(/^\.\//, ''));
      return m ? 'stub:' + m[2] : null; // 组 2 = 模块名（r71_r72 同款）
    },
    load(id: string) {
      return id.startsWith('stub:') ? stubs[id.slice(5)] : null;
    },
  };
  const { rolldown } = await import('rolldown');
  const built = await rolldown({
    input: { [name]: entryPath },
    platform: 'node',
    plugins: [leafStubs as never],
    transform: { typescript: { onlyRemoveTypeImports: true } },
  });
  const gen = await built.generate({ format: 'esm', banner: BANNER });
  await built.close();
  const bundlePath = path.join(tmpDir, name + '.mjs');
  writeFileSync(bundlePath, gen.output[0].code);
  const M = await import(pathToFileURL(bundlePath).href) as Record<string, unknown>;
  try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }
  return M;
}

/* —— 通用 banner：DOM/location 桩（r71 同款，config.ts 等真实模块顶层加载保险）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
const fakeGradient = () => ({ addColorStop() {} });
const fakeCtx = {
  fillStyle: '', strokeStyle: '', globalAlpha: 1, font: '', textAlign: '', textBaseline: '',
  drawImage() {}, clearRect() {}, fillRect() {}, strokeRect() {}, fillText() {}, strokeText() {},
  beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {}, quadraticCurveTo() {}, arc() {}, ellipse() {}, rect() {}, fill() {}, stroke() {}, clip() {},
  save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, setTransform() {}, setLineDash() {},
  createRadialGradient: fakeGradient, createLinearGradient: fakeGradient, createPattern() { return null; },
  getImageData() { return { data: new Uint8ClampedArray(4) }; }, putImageData() {},
};
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, removeEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => fakeCtx, width: 0, height: 0, textContent: '', title: '', parentNode: null, innerHTML: '' });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, pointerLockElement: null, body: { appendChild() {} } };
globalThis.performance = globalThis.performance ?? { now: () => Date.now() };
`;

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const approx = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

/* ==================== Bundle A：附魔注册确认（Mending / 诅咒 / Frost Walker） ==================== */
const A = await bundle('r75_ench', `
import {
  ENCH_MENDING, ENCH_BINDING, ENCH_VANISHING, ENCH_FROST_WALKER, ENCH_SWIFT_SNEAK, ENCH_SOUL_SPEED,
  ENCHANTS, enchantDef, TREASURE_ENCHANTS, enchantLevelForCost, enchLevelOf, setEnchant, applicableEnchants,
} from '../../src/enchants';
import { IT_PICK_I, IT_LEATHER_BOOTS } from '../../src/blocks';
export {
  ENCH_MENDING, ENCH_BINDING, ENCH_VANISHING, ENCH_FROST_WALKER, ENCH_SWIFT_SNEAK, ENCH_SOUL_SPEED,
  ENCHANTS, enchantDef, TREASURE_ENCHANTS, enchantLevelForCost, enchLevelOf, setEnchant, applicableEnchants,
  IT_PICK_I, IT_LEATHER_BOOTS,
};
`, {
  // blocks.ts 依赖 config 的三个导出（lang 名称表 / 维度会话开关）——最小桩（bundle D 同款 lang）
  config: `export let lang = 'zh';
export const NETHER_WORLD = false;
export const END_WORLD = false;`,
}, /^(\.\.\/\.\.\/)?\.?\/?(config)$/);
{
  const a = A as unknown as {
    ENCH_MENDING: number; ENCH_BINDING: number; ENCH_VANISHING: number; ENCH_FROST_WALKER: number;
    ENCH_SWIFT_SNEAK: number; ENCH_SOUL_SPEED: number;
    ENCHANTS: ReadonlyArray<{ id: number; key: string; zh: string; en: string; max: number; weight: number; kinds: string[] }>;
    enchantDef: (id: number) => { id: number; key: string; zh: string; en: string; max: number; weight: number; kinds: string[] } | undefined;
    TREASURE_ENCHANTS: ReadonlySet<number>;
    enchantLevelForCost: (id: number, cost: number) => number;
    enchLevelOf: (s: unknown, id: number) => number;
    setEnchant: (s: { ench?: number[] }, id: number, level: number) => boolean;
    applicableEnchants: (type: number) => ReadonlyArray<{ id: number }>;
    IT_PICK_I: number; IT_LEATHER_BOOTS: number;
  };

  /* —— 1a. id 常量（追加式编码：经验修补 Day3 / 诅咒 R12-E / 冰霜行者 R39-F）—— */
  check(a.ENCH_MENDING === 7, 'ENCH_MENDING = 7（Day3 追加段）');
  check(a.ENCH_BINDING === 29 && a.ENCH_VANISHING === 30, 'ENCH_BINDING = 29 / ENCH_VANISHING = 30（R12-E D355-356）');
  check(a.ENCH_FROST_WALKER === 34 && a.ENCH_SWIFT_SNEAK === 35 && a.ENCH_SOUL_SPEED === 36,
    'ENCH_FROST_WALKER = 34 / SWIFT_SNEAK = 35 / SOUL_SPEED = 36（R39-F）');

  /* —— 1b. 注册条目：名称 / 上限 / 权重 / kinds（官方 Enchantment 表口径）—— */
  const mend = a.enchantDef(7);
  check(!!mend && mend.key === 'mending' && mend.zh === '经验修补' && mend.en === 'Mending'
    && mend.max === 1 && mend.weight === 2 && mend.kinds.length === 17 && mend.kinds.includes('trident') && mend.kinds.includes('boots') && mend.kinds.includes('spear'),
    '经验修补注册：max I / weight 2 / 一切有耐久的物品（17 kinds，第5波 +矛 + 第16波重锤）');
  const bind = a.enchantDef(29);
  check(!!bind && bind.key === 'bindingCurse' && bind.zh === '绑定诅咒' && bind.en === 'Curse of Binding'
    && bind.max === 1 && bind.weight === 1
    && JSON.stringify(bind.kinds) === JSON.stringify(['helmet', 'chestplate', 'leggings', 'boots']),
    '绑定诅咒注册：max I / weight 1 / 四类盔甲（官方）');
  const van = a.enchantDef(30);
  check(!!van && van.key === 'vanishingCurse' && van.zh === '消失诅咒' && van.en === 'Curse of Vanishing'
    && van.max === 1 && van.weight === 1 && van.kinds.length === 16 && van.kinds.includes('trident') && van.kinds.includes('helmet'),
    '消失诅咒注册：max I / weight 1 / 全品类（16 kinds，无剪刀——官方不含 shears；第5波 +矛 + 第16波重锤）');
  const frost = a.enchantDef(34);
  check(!!frost && frost.key === 'frostWalker' && frost.zh === '冰霜行者' && frost.en === 'Frost Walker'
    && frost.max === 2 && frost.weight === 1 && JSON.stringify(frost.kinds) === JSON.stringify(['boots']),
    '冰霜行者注册：max II / weight 1 / 仅靴子（官方）');
  const swift = a.enchantDef(35), soul = a.enchantDef(36);
  check(!!swift && swift.max === 3 && JSON.stringify(swift.kinds) === JSON.stringify(['leggings'])
    && !!soul && soul.max === 3 && JSON.stringify(soul.kinds) === JSON.stringify(['boots']),
    '疾行（护腿）/ 灵魂疾行（靴子）max III 不回归（R63 已确认项）');

  /* —— 1c. 宝物级：官方 Treasure 不能从附魔台抽出（rollOffers 跳过本集合）—— */
  check(a.TREASURE_ENCHANTS.has(7) && a.TREASURE_ENCHANTS.has(29) && a.TREASURE_ENCHANTS.has(30)
    && a.TREASURE_ENCHANTS.has(35) && a.TREASURE_ENCHANTS.has(36) && a.TREASURE_ENCHANTS.size === 5,
    'TREASURE_ENCHANTS 恰含 经验修补 + 两诅咒 + 迅捷潜行/灵魂疾行（第5波官方校准 /w/Swift_Sneak /w/Soul_Speed 宝藏级）');
  check(!a.TREASURE_ENCHANTS.has(34), '冰霜行者非宝物（官方可附魔台）');

  /* —— 1d. COST_RANGES 费用区间行为级（官方 Enchanting/Levels 表近似）—— */
  const lv = a.enchantLevelForCost;
  check(lv(7, 25) === 1 && lv(7, 74) === 1 && lv(7, 75) === 1 && lv(7, 24) === 0 && lv(7, 76) === 0,
    '经验修补费用区间 [25, 75]（官方 I 级 25-75）');
  check(lv(29, 25) === 1 && lv(29, 50) === 1 && lv(29, 24) === 0 && lv(29, 51) === 0,
    '绑定诅咒费用区间 [25, 50]（官方 I 级近似）');
  check(lv(30, 25) === 1 && lv(30, 50) === 1 && lv(30, 24) === 0, '消失诅咒费用区间与绑定诅咒同带');
  check(lv(34, 4) === 1 && lv(34, 13) === 2 && lv(34, 29) === 2 && lv(34, 38) === 2
    && lv(34, 3) === 0 && lv(34, 39) === 0,
    '冰霜行者费用区间 [[1, 4, 29], [2, 13, 38]]（官方 II 级 13-38）');

  /* —— 1e. 扁平 ench 编码 + 靴子适用集 —— */
  const stack = { type: a.IT_PICK_I, count: 1 };
  check(a.setEnchant(stack, 7, 1) && a.enchLevelOf(stack, 7) === 1
    && JSON.stringify(stack.ench) === JSON.stringify([7, 1]),
    'setEnchant/enchLevelOf：扁平 [id, level] 编码不回归');
  const boots = a.applicableEnchants(a.IT_LEATHER_BOOTS).map(d => d.id);
  check(boots.includes(7) && boots.includes(29) && boots.includes(34) && !boots.includes(35),
    'applicableEnchants(靴子) 含 经验修补/绑定诅咒/冰霜行者、不含护腿专属疾行');
}

/* ==================== Bundle B：经验修补行为级（官方 Mending 消费端） ==================== */
const B = await bundle('r75_mending', `
import { addXp, registerMendingSource } from '../../src/experience';
import { armorSlots } from '../../src/armor';
import { durabilityFor, IT_PICK_I, IT_HELMET } from '../../src/blocks';
import { ENCH_MENDING } from '../../src/enchants';
export { addXp, registerMendingSource, armorSlots, durabilityFor, IT_PICK_I, IT_HELMET, ENCH_MENDING };
`, {
  config: `export const AC = null;
export const FANTASY_WORLD = true;
export let lang = 'zh';
export let muted = false;
export function reducedMotion() { return false; }
export let dayTime = 800;
export const H = 512;
export const SEA = 34;
export const NETHER_WORLD = false;
export const END_WORLD = false;
export function T(k) { return k; }
export let creative = false; // 真实 config 为布尔（addXp 创造早退判定）——桩必须同型
export let dead = false;`,
  savedata: 'export function markSaveDirty() {}',
}, /^(\.\.\/\.\.\/)?\.?\/?(config|savedata)$/);
{
  const b = B as unknown as {
    addXp: (n: number) => number;
    registerMendingSource: (key: string, src: { slots: () => ReadonlyArray<unknown>; refresh?: () => void }) => void;
    armorSlots: Array<{ type: number; count: number; dur?: number; ench?: number[] } | null>;
    durabilityFor: (type: number) => number;
    IT_PICK_I: number; IT_HELMET: number; ENCH_MENDING: number;
  };

  /* —— 2. 经验修补：每 1 点经验修 2 点耐久 / 未修满不入账 / 溢出照常（官方 Mending）—— */
  const hotbar: Array<{ type: number; count: number; dur?: number; ench?: number[] } | null> = [];
  b.registerMendingSource('hotbar', { slots: () => hotbar });
  const maxPick = b.durabilityFor(b.IT_PICK_I);
  const pick = { type: b.IT_PICK_I, count: 1, dur: maxPick - 150, ench: [b.ENCH_MENDING, 1] };
  hotbar.push(pick);
  check(b.addXp(2) === 0 && pick.dur === maxPick - 146,
    'addXp(2)：修 4 点耐久（每 1 经验修 2）、物品未修满前经验不入玩家条');
  check(b.addXp(100) === 27 && pick.dur === maxPick,
    '缺口 146 耐久耗 73 经验、溢出 27 点入账（官方溢出语义）');
  const plain = { type: b.IT_PICK_I, count: 1, dur: 1 };
  hotbar.length = 0; hotbar.push(plain);
  check(b.addXp(1) === 1 && plain.dur === 1,
    '无经验修补附魔的受损物品不消耗经验（官方只修带附魔物品）');
  const helmMax = b.durabilityFor(b.IT_HELMET);
  const helm = { type: b.IT_HELMET, count: 1, dur: helmMax - 10, ench: [b.ENCH_MENDING, 1] };
  hotbar.length = 0;
  b.armorSlots[0] = helm;
  check(b.addXp(2) === 0 && helm.dur === helmMax - 6,
    'armorSlots 装备路径修补（扫描序：注册源 → 装备槽头→脚）');
  b.armorSlots[0] = null;
  check(b.addXp(1) === 1, '无受损修补目标 → 经验全额入账（不回归）');
}

/* ==================== Bundle C：R47 QC + 阳光探测器信号曲线（纯规则层，零桩） ==================== */
const C = await bundle('r75_qc_detector', `
import { blockPowered, wireDirections, qcPoweredByWire, rsKey } from '../../src/redstone_rules';
import { RS_LAMP, RS_WIRE, RS_TORCH } from '../../src/blocks';
import {
  DAY_TICKS, NOON_START, NOON_END, NIGHT_START, NIGHT_END, NIGHT_SKY, PRECIP_FACTOR,
  daylightLevel, daylightInvertedLevel, daylightFactor,
} from '../../src/redstone_ext_rules';
const store = new Map();
const get = (x, y, z) => store.get(x + ',' + y + ',' + z) || 0;
const put = (x, y, z, t) => { store.set(x + ',' + y + ',' + z, t); };
const del = (x, y, z) => { store.delete(x + ',' + y + ',' + z); };
export { blockPowered, wireDirections, qcPoweredByWire, rsKey, RS_LAMP, RS_WIRE, RS_TORCH,
  DAY_TICKS, NOON_START, NOON_END, NIGHT_START, NIGHT_END, NIGHT_SKY, PRECIP_FACTOR,
  daylightLevel, daylightInvertedLevel, daylightFactor, get, put, del };
`, {}, /^$/);
{
  const c = C as unknown as {
    blockPowered: (get: (x: number, y: number, z: number) => number, power: ReadonlyMap<number, number>,
      x: number, y: number, z: number) => boolean;
    wireDirections: (get: (x: number, y: number, z: number) => number, x: number, y: number, z: number) => Set<number>;
    qcPoweredByWire: (get: (x: number, y: number, z: number) => number, power: ReadonlyMap<number, number>,
      x: number, y: number, z: number) => boolean;
    rsKey: (x: number, y: number, z: number) => number;
    RS_LAMP: number; RS_WIRE: number; RS_TORCH: number;
    DAY_TICKS: number; NOON_START: number; NOON_END: number; NIGHT_START: number; NIGHT_END: number;
    NIGHT_SKY: number; PRECIP_FACTOR: number;
    daylightLevel: (t: number, rain?: boolean) => number;
    daylightInvertedLevel: (t: number, rain?: boolean) => number;
    daylightFactor: (t: number) => number;
    get: (x: number, y: number, z: number) => number;
    put: (x: number, y: number, z: number, t: number) => void;
    del: (x: number, y: number, z: number) => void;
  };

  /* —— 3. R47 QC（准连接性）：线激活它指向的方块上方的元件（官方 quasi-connectivity）—— */
  c.put(5, 64, 5, c.RS_LAMP);   // 元件（红石灯）
  c.put(4, 63, 5, c.RS_WIRE);   // 侧下一层线（非 6 面邻 → 常规供能分支不触发）
  const power15 = new Map([[c.rsKey(4, 63, 5), 15]]);
  check(c.blockPowered(c.get, power15, 5, 64, 5) === true,
    'QC：侧下带强线、指向覆盖元件正下格 → 弱供能');
  check(c.blockPowered(c.get, new Map(), 5, 64, 5) === false,
    'QC：线强度 0 → 不供能（QC 需带强线）');
  c.put(3, 63, 5, c.RS_TORCH);  // 火把邻接 → 线指向被连接导向 -x
  check(c.blockPowered(c.get, power15, 5, 64, 5) === false,
    'QC：线被连接导向他方、不含正下格 → 不供能');
  const dirs = c.wireDirections(c.get, 4, 63, 5);
  check(dirs.size === 1 && dirs.has(1), 'wireDirections：有连接时只指向连接方向（-x = 索引 1）');
  c.del(3, 63, 5);
  check(c.wireDirections(c.get, 4, 63, 5).size === 4, '孤立线 4 向全开（官方语义）');
  c.del(4, 63, 5);
  c.put(5, 63, 5, c.RS_WIRE);   // 线在元件正下格（6 面邻 → 常规分支）
  const powerDown = new Map([[c.rsKey(5, 63, 5), 15]]);
  check(c.blockPowered(c.get, powerDown, 5, 64, 5) === true,
    '正下格带强线 → 常规供能（与 QC 路径互斥对照）');
  check(c.qcPoweredByWire(c.get, powerDown, 5, 64, 5) === false,
    'QC 只查侧下格：正下格线不重复触发 QC');

  /* —— 4. 阳光探测器信号曲线（D613，官方逐刻表端点）—— */
  check(c.DAY_TICKS === 24000 && c.NOON_START === 4295 && c.NOON_END === 7705
    && c.NIGHT_START === 13670 && c.NIGHT_END === 22330 && c.NIGHT_SKY === 4 && c.PRECIP_FACTOR === 0.8,
    '官方表常量：24000 刻 / 正午平台 4295-7705 / 零信号 13670-22330 / 夜间天空光 4 / 雨天 ×0.8');
  check(c.daylightLevel(5000) === 15 && c.daylightLevel(7000) === 15,
    '晴天正午平台输出 15（普通模式只取内部天空光照）');
  check(c.daylightLevel(18000) === 0, '晴天午夜输出 0');
  check(c.daylightLevel(5000, true) === 12, '雨天峰值 12（15 × 0.8）');
  check(c.daylightInvertedLevel(18000) === 11, '反相模式午夜 11 = 15 − 夜间天空光 4（官方）');
  check(c.daylightInvertedLevel(5000) === 0, '反相模式正午 0');
  const t1 = c.daylightLevel(9000), t2 = c.daylightLevel(13000), t3 = c.daylightLevel(23000);
  check(t1 > t2 && t1 <= 15 && t2 >= 0 && t3 >= 0 && t3 <= 15 && t3 < 15,
    '过渡段（黄昏/黎明）输出在 0-15 内且黄昏递减（两端各 5965 刻线性过渡建模）');
  check(approx(c.daylightFactor(5000), 1) && approx(c.daylightFactor(18000), 0),
    'daylightFactor = skyLevelAt / 15（正午 1、午夜 0——夜间天空光 4 由反相公式单独折算，D613 语义）');
}

/* ==================== Bundle D：R47 天空光缩放 + 比较器容器容量读数（运行时全链） ==================== */
const D = await bundle('r75_ext_container', `
import { updateRedstoneExt, resetRedstoneExtRuntime, analogLevelAt, toggleDaylightSensor } from '../../src/redstone_ext';
import { notifyRedstone, updateRedstone, resetRedstoneRuntime } from '../../src/redstone';
import { DAYLIGHT_SENSOR, sensorInverted, CHEST, RS_WIRE, comparatorId, IT_APPLE, maxStackFor } from '../../src/blocks';
import { extCellRegister, extCellUnregister } from '../../src/ext_registry';
import { setBlock, getBlock } from './world';
(globalThis as Record<string, unknown>).__extCellRegister = extCellRegister;
(globalThis as Record<string, unknown>).__extCellUnregister = extCellUnregister;
import { setSkyRaw } from './lighting';
import { setDayTime } from './config';
import { chestContents } from './chest';
const levels: Array<[number, number, number, number]> = [];
(globalThis as Record<string, unknown>).__mcComparatorLevel = (x: number, y: number, z: number, lv: number) => { levels.push([x, y, z, lv]); };
export {
  updateRedstoneExt, resetRedstoneExtRuntime, analogLevelAt, toggleDaylightSensor,
  notifyRedstone, updateRedstone, resetRedstoneRuntime,
  DAYLIGHT_SENSOR, sensorInverted, CHEST, RS_WIRE, comparatorId, IT_APPLE, maxStackFor,
  setBlock, getBlock, setSkyRaw, setDayTime, chestContents,
};
export function levelsArr() { return levels; }
`, {
  // world 桩：Map 存储 + chunk.ext 侧表（updateSensors 遍历 chunks 的 ext 表取探测器）
  world: `const store = new Map();
export const ckey = (cx, cz) => cx + ',' + cz;
export const ckeyDecode = () => [0, 0]; // 第0波：数值区块键反解（桩）
export const chunks = new Map();
function chunkOf(cx, cz) {
  const k = cx + ',' + cz;
  let c = chunks.get(k);
  if (!c) { c = { cx, cz, ext: new Map() }; chunks.set(k, c); }
  return c;
}
export function getBlock(x, y, z) { return store.get(x + ',' + y + ',' + z) ?? 0; }
export function setBlock(x, y, z, t) {
  store.set(x + ',' + y + ',' + z, t);
  const __g = globalThis;
  if (__g.__extCellUnregister) __g.__extCellUnregister(x, y, z);
  if (t > 255) {
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    const lx = x - cx * 16, lz = z - cz * 16;
    chunkOf(cx, cz).ext.set(y * 256 + lz * 16 + lx, t);
    if (__g.__extCellRegister) __g.__extCellRegister(x, y, z, t); // 第0波：updateSensors 读增量登记表
  }
}`,
  lighting: `let skyRaw = 0xf0;
export function getLightRaw() { return skyRaw; }
export function setSkyRaw(v) { skyRaw = v; }`,
  config: `export let dayTime = 5000;
export let lang = 'zh';
export const AC = null;
export const FANTASY_WORLD = true;
export let muted = false;
export function reducedMotion() { return false; }
export const H = 512;
export const SEA = 34;
export const NETHER_WORLD = false;
export const END_WORLD = false;
export function T(k) { return k; }
export const creative = { enabled: false };
export let dead = false;
export function setDayTime(v) { dayTime = v; }`,
  weather: `export let weather = 'clear';
export const wCur = { rain: 0, snow: 0 };`,
  savedata: `export function markSaveDirty() {}
export function serializeFurnaces(m) { return JSON.stringify([...m]); }
export function deserializeFurnaces(s) { return new Map(); }`,
  render: `export const added = [];
export const removed = [];
export const scene = { add() {}, remove() {} };
export const camera = { position: { x: 0, y: 0, z: 0 } };`,
  atlas: 'export const atlasTex = {};',
  tileuv: 'export function tileUV() { return [0, 0, 1, 1]; }',
  mesher_materials: 'export const matFurniture = {};',
  worldgen: 'export function heightAt() { return 64; }',
  crops: 'export function berryStageOf() { return 0; }',
  player: `export const player = { pos: { x: 8.5, y: 64, z: 8.5 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 };`,
  entities: 'export const mobs = [];',
  tnt: 'export function igniteTnt() {}',
  notes: 'export function playNoteBlock() {} export function ringBell() {} export function jukeboxIsPlaying() { return false; }',
  achievements: 'export function achvIronDoor() {} export function achvNetherEnter() {} export function achvEndEnter() {}',
  chest: 'export const chestContents = new Map();\nexport function chestPartner() { return null; }',
  frames: 'export const frameContents = new Map(); export function frameRotation() { return 0; }',
  furnace: 'export const furnaceState = new Map();',
  brew: 'export const brewState = new Map();',
  dispenser: 'export function notifyDispenserPower() {}',
  hopper: 'export function notifyHopperPower() {} export function hopperContentsAt() { return []; }',
}, /^(\.\.\/\.\.\/)?\.?\/?(world|render|atlas|tileuv|mesher_materials|lighting|weather|savedata|worldgen|crops|player|entities|config|tnt|notes|achievements|chest|frames|furnace|brew|dispenser|hopper)$/);
{
  const d = D as unknown as {
    updateRedstoneExt: (dt: number) => void;
    resetRedstoneExtRuntime: () => void;
    analogLevelAt: (x: number, y: number, z: number, t: number) => number;
    toggleDaylightSensor: (x: number, y: number, z: number) => boolean;
    notifyRedstone: (x: number, y: number, z: number, o: number, t: number) => void;
    updateRedstone: (dt: number) => void;
    resetRedstoneRuntime: () => void;
    DAYLIGHT_SENSOR: number;
    sensorInverted: (t: number) => boolean;
    CHEST: number; RS_WIRE: number;
    comparatorId: (dir: number, sub: number, on: boolean) => number;
    IT_APPLE: number; maxStackFor: (type: number) => number;
    setBlock: (x: number, y: number, z: number, t: number) => void;
    getBlock: (x: number, y: number, z: number) => number;
    setSkyRaw: (v: number) => void;
    setDayTime: (v: number) => void;
    chestContents: Map<string, Array<{ type: number; count: number } | null>>;
    levelsArr: () => Array<[number, number, number, number]>;
  };

  /* —— 5. R47 天空光缩放：level = round(官方曲线 × 天空光比例)（探测器所在格遮挡感知）—— */
  d.resetRedstoneExtRuntime();
  d.setDayTime(5000); // 正午平台 → 官方曲线 15
  d.setBlock(5, 64, 5, d.DAYLIGHT_SENSOR);
  const sensorId = d.DAYLIGHT_SENSOR;
  d.setSkyRaw(0xf0); // 天空光 15/15
  d.updateRedstoneExt(0.3); // sweepT 归零 → 立即 updateSensors
  check(d.analogLevelAt(5, 64, 5, sensorId) === 15,
    `满天空光：探测器输出 15（got ${d.analogLevelAt(5, 64, 5, sensorId)}）`);
  d.setSkyRaw(0x70); // 天空光 7/15（部分遮挡）
  d.updateRedstoneExt(0.3);
  check(d.analogLevelAt(5, 64, 5, sensorId) === 7,
    `R47 缩放：round(15 × 7/15) = 7（got ${d.analogLevelAt(5, 64, 5, sensorId)}）`);
  d.setSkyRaw(0x00); // 全遮挡
  d.updateRedstoneExt(0.3);
  check(d.analogLevelAt(5, 64, 5, sensorId) === 0, '全遮挡 → 0（天空光传播语义）');
  d.setSkyRaw(0xf0);
  d.setDayTime(18000); // 午夜 → 普通曲线 0
  d.updateRedstoneExt(0.3);
  check(d.analogLevelAt(5, 64, 5, sensorId) === 0, '午夜普通模式 0（时间驱动不回归）');
  check(d.toggleDaylightSensor(5, 64, 5) === true, '右键切换反相（refreshSensor 立即重算路径）');
  check(d.sensorInverted(d.getBlock(5, 64, 5)), '方块切到反相变体');
  check(d.analogLevelAt(5, 64, 5, d.getBlock(5, 64, 5)) === 11,
    '反相 + 午夜 + 满天空光 = 11 = 15 − 4（官方夜间天空光照）');
  d.setSkyRaw(0x70);
  d.updateRedstoneExt(0.3); // 0.25s 节拍重算（updateSensors 缩放路径——table 驱动的 analogLevelAt 不实时重算）
  check(d.analogLevelAt(5, 64, 5, d.getBlock(5, 64, 5)) === 5,
    `反相 + 缩放组合：round(11 × 7/15) = 5（got ${d.analogLevelAt(5, 64, 5, d.getBlock(5, 64, 5))}）`);
  d.resetRedstoneExtRuntime();

  /* —— 6. 比较器容器容量读数（D434 精确公式，真实 containerFillAt → computeAnalog 全链）—— */
  d.resetRedstoneRuntime();
  const comp = d.comparatorId(0, 0, false); // dir 0 → 背面 -x = 箱子方向
  d.setBlock(6, 64, 5, d.CHEST);
  d.setBlock(7, 64, 5, comp);
  d.setBlock(8, 64, 5, d.RS_WIRE);
  const ck = '6,64,5';
  const slot = () => ({ type: d.IT_APPLE, count: 64 });
  check(d.maxStackFor(d.IT_APPLE) === 64, '苹果堆叠 64（占用率折算分母）');
  const lastCompLevel = (): number | undefined => {
    const lv = d.levelsArr().filter(l => l[0] === 7 && l[1] === 64 && l[2] === 5);
    return lv.at(-1)?.[3];
  };
  d.chestContents.set(ck, new Array(27).fill(null));
  d.notifyRedstone(7, 64, 5, 0, comp);
  d.updateRedstone(0.3);
  check(lastCompLevel() === 0, `空容器 → 0（got ${lastCompLevel()}）`);
  d.chestContents.set(ck, Array.from({ length: 27 }, () => slot()));
  d.updateRedstone(0.3);
  check(lastCompLevel() === 15, `27/27 满箱 → floor(1 + 1 × 14) = 15（got ${lastCompLevel()}）`);
  d.chestContents.set(ck, Array.from({ length: 27 }, (_, i) => (i < 14 ? slot() : null)));
  d.updateRedstone(0.3);
  check(lastCompLevel() === 8, `14/27 占用 → floor(1 + (14/27) × 14) = 8（got ${lastCompLevel()}）`);
  d.chestContents.set(ck, [slot(), ...Array(26).fill(null)]);
  d.updateRedstone(0.3);
  check(lastCompLevel() === 1, `1/27 占用 → floor(1 + (1/27) × 14) = 1（got ${lastCompLevel()}）`);
  d.chestContents.set(ck, new Array(27).fill(null));
  d.updateRedstone(0.3);
  check(lastCompLevel() === 0, `清空 → 归 0（轮询重采样注销语义）`);
  d.resetRedstoneRuntime();
}

console.log(`{"checks":${checks},"status":"PASS"}`);
