/* 契约测试：红石 I（Day11 批次）纯规则层 —— node 直跑：node test/contracts/redstone.ts
 *
 * 覆盖（数值来源 2026-10 实抓 minecraft.wiki：/w/Redstone_dust、/w/Redstone_torch、/w/Lever、
 * /w/Button、/w/Redstone_Lamp）：
 *   1. 坐标键 rsKey/rsUnkey 往返（含负坐标、边界、越界返回 -1）
 *   2. collectNetwork：连通元件洪泛（线/火把/拉杆/按钮/灯），遇空气与非元件停止
 *   3. computeWirePower：电源 → 首格线 15，逐格 −1（官方衰减）；熄灭火把不是电源；灯不是电源
 *   4. blockPowered：邻接电源或带电线 → true；exclude 自身（火把不能给自身上方供能自锁）
 *   5. resolveStates：火把反相（依附方块被充能 → RS_TORCH_OFF）、红石灯点亮/熄灭
 *   6. 长链衰减端点：15 格内到 1，第 16 格断电（官方「强度 0 不传递」）
 *   7. 常量：WIRE_MAX=15、按钮时长（木质 1.5s / 石质 1.0s）
 *
 * 运行方式说明（同 test/contracts/difficulty.ts / lapis.ts）：src 业务模块以无扩展名说明符
 * 互相引用、config.ts 顶层访问 location/localStorage，Node 原生 import 无法解析；用项目自带的
 * rolldown 打包为单文件 ESM 再 import。被测模块 redstone_rules.ts 是零 world 依赖的纯规则层
 * （只依赖 blocks → blocktables），因此不需要渲染/输入桩，只需浏览器全局 shim。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'redstone_contracts_entry.ts');
writeFileSync(entryPath, `
export * from '../../src/redstone_rules';
export * from '../../src/tripwire_rules';
export * from '../../src/rail_rules';
export { BLOCKS, REDSTONE_BLOCK, IT_REPEATER, IT_COMPARATOR, IT_REDSTONE } from '../../src/blocks';
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({ input: { redstone_contracts: entryPath }, platform: 'node' });
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'redstone_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const R = await import(pathToFileURL(bundlePath).href) as typeof import('../../src/redstone_rules') & {
  default?: unknown;
};

/* —— 方块 ID（与 src/blocktables.ts 对齐；直接读权威表，避免硬拷贝漂移）—— */
const bt = await import('../../src/blocktables.ts') as Record<string, number>;
const ID = {
  AIR: 0, STONE: 3, WIRE: 151, TORCH: 222, TORCH_OFF: 223, LAMP: 224, LAMP_LIT: 225,
  LEVER: 226, LEVER_ON: 229, BUTTON_W: 227, BUTTON_W_ON: 230,
};
if (bt) {
  assert.equal(bt.RS_WIRE, ID.WIRE);
  assert.equal(bt.RS_TORCH, ID.TORCH);
  assert.equal(bt.RS_TORCH_OFF, ID.TORCH_OFF);
  assert.equal(bt.RS_LAMP, ID.LAMP);
  assert.equal(bt.RS_LAMP_LIT, ID.LAMP_LIT);
  assert.equal(bt.LEVER, ID.LEVER);
  assert.equal(bt.LEVER_ON, ID.LEVER_ON);
  assert.equal(bt.BUTTON_WOOD, ID.BUTTON_W);
  assert.equal(bt.BUTTON_WOOD_ON, ID.BUTTON_W_ON);
}
let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

/** 桩世界：坐标 → 方块（缺省空气）。 */
function makeWorld() {
  const g = new Map<string, number>();
  const key = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
  return {
    set(x: number, y: number, z: number, t: number) { g.set(key(x, y, z), t); },
    get: (x: number, y: number, z: number) => g.get(key(x, y, z)) ?? ID.AIR,
    has(x: number, y: number, z: number) { return g.has(key(x, y, z)); },
  };
}

/* —— 1. 坐标键 —— */
for (const [x, y, z] of [[0, 0, 0], [1, 64, -1], [-32768, 0, 32767], [32767, 1023, -32768]] as const) {
  const k = R.rsKey(x, y, z);
  check(k >= 0, `rsKey in range ${x},${y},${z}`);
  const back = R.rsUnkey(k);
  check(back[0] === x && back[1] === y && back[2] === z, `rsKey roundtrip ${x},${y},${z} → ${back.join(',')}`);
}
check(R.rsKey(32768, 0, 0) === -1, 'rsKey rejects x out of range');
check(R.rsKey(0, -1, 0) === -1 && R.rsKey(0, 1024, 0) === -1, 'rsKey rejects y out of range');

/* —— 2. 连通洪泛 —— */
{
  const w = makeWorld();
  for (let x = 0; x < 5; x++) w.set(x, 64, 0, ID.WIRE);
  const cells = R.collectNetwork(w.get, 0, 64, 0);
  check(cells.length === 5, 'collectNetwork finds the 5-cell wire run');
  check(R.collectNetwork(w.get, 10, 64, 0).length === 0, 'collectNetwork on air returns empty');
  // 元件相连：拉杆在末端上方？本项目元件都是平铺的 → 拉杆放线的一端
  w.set(5, 64, 0, ID.LEVER);
  const withLever = R.collectNetwork(w.get, 0, 64, 0);
  check(withLever.length === 6, 'lever joins the network');
  check(withLever.some(c => c.t === ID.LEVER), 'network contains the lever');
}

/* —— 3. 红石线强度衰减 —— */
{
  const w = makeWorld();
  w.set(0, 64, 0, ID.LEVER_ON);
  for (let x = 1; x <= 5; x++) w.set(x, 64, 0, ID.WIRE);
  const cells = R.collectNetwork(w.get, 1, 64, 0);
  const power = R.computeWirePower(w.get, cells);
  const levels = [1, 2, 3, 4, 5].map(x => power.get(R.rsKey(x, 64, 0)) || 0);
  check(levels.join(',') === '15,14,13,12,11', `wire decay from lever: ${levels.join(',')}`);
  // 熄灭的火把不是电源
  const w2 = makeWorld();
  w2.set(0, 64, 0, ID.TORCH_OFF);
  w2.set(1, 64, 0, ID.WIRE);
  check(R.wirePowerAt(w2.get, 1, 64, 0) === 0, 'unlit redstone torch provides no power');
  // 点亮的火把是电源
  const w3 = makeWorld();
  w3.set(0, 64, 0, ID.TORCH);
  w3.set(1, 64, 0, ID.WIRE);
  check(R.wirePowerAt(w3.get, 1, 64, 0) === 15, 'lit redstone torch powers the first wire at 15');
  // 红石灯不是电源
  const w4 = makeWorld();
  w4.set(0, 64, 0, ID.LAMP_LIT);
  w4.set(1, 64, 0, ID.WIRE);
  check(R.wirePowerAt(w4.get, 1, 64, 0) === 0, 'redstone lamp is a load, not a source');
  // 按下按钮是电源
  const w5 = makeWorld();
  w5.set(0, 64, 0, ID.BUTTON_W_ON);
  w5.set(1, 64, 0, ID.WIRE);
  check(R.wirePowerAt(w5.get, 1, 64, 0) === 15, 'pressed button powers the wire');
}

/* —— 4. 15 格衰减端点（第 16 格断电）—— */
{
  const w = makeWorld();
  w.set(0, 64, 0, ID.LEVER_ON);
  for (let x = 1; x <= 16; x++) w.set(x, 64, 0, ID.WIRE);
  const cells = R.collectNetwork(w.get, 1, 64, 0);
  const power = R.computeWirePower(w.get, cells);
  check((power.get(R.rsKey(15, 64, 0)) || 0) === 1, 'the 15th wire still carries strength 1');
  check((power.get(R.rsKey(16, 64, 0)) || 0) === 0, 'the 16th wire carries 0 (official cut-off)');
}

/* —— 5. blockPowered 与 exclude —— */
{
  const w = makeWorld();
  w.set(0, 64, 0, ID.LEVER_ON);
  w.set(1, 64, 0, ID.WIRE);
  const cells = R.collectNetwork(w.get, 1, 64, 0);
  const power = R.computeWirePower(w.get, cells);
  check(R.blockPowered(w.get, power, 2, 64, 0), 'block next to a powered wire is powered');
  check(!R.blockPowered(w.get, power, 2, 70, 0), 'far block is not powered');
  // 火把自身不能算作依附方块的电源（否则反相器自锁）
  w.set(2, 65, 0, ID.TORCH); // 火把站在 (2,64,0) 上
  check(R.blockPowered(w.get, power, 2, 64, 0, [2, 65, 0]),
    'exclude keeps the torch out of its own support check (wire still powers it)');
  // 只有火把、没有线：不 exclude 时被自己"充能"，exclude 后不充能 —— 反相器不自锁的关键
  const w2 = makeWorld();
  w2.set(2, 65, 0, ID.TORCH);
  check(R.blockPowered(w2.get, new Map(), 2, 64, 0), 'without exclude the lone torch counts as a source');
  check(!R.blockPowered(w2.get, new Map(), 2, 64, 0, [2, 65, 0]), 'a lone torch does not power its own support');
}

/* —— 6. resolveStates：火把反相 + 灯点亮 —— */
{
  const w = makeWorld();
  // 拉杆 → 线 → 火把下方的方块被充能 → 火把熄灭
  w.set(0, 64, 0, ID.LEVER_ON);
  w.set(1, 64, 0, ID.WIRE);
  w.set(1, 65, 0, ID.STONE);       // 火把依附方块（线在其旁 → 被充能）
  w.set(1, 66, 0, ID.TORCH);       // 火把站在石头上
  const cells = R.collectNetwork(w.get, 1, 64, 0);
  const power = R.computeWirePower(w.get, cells);
  const ch = R.resolveStates(w.get, cells, power);
  const torchCh = ch.find(c => c.y === 66);
  check(!!torchCh && torchCh.to === ID.TORCH_OFF, 'inverter: powered support turns the torch off');
  // 拉杆关闭（=普通拉杆）→ 火把点亮
  w.set(0, 64, 0, ID.LEVER);
  const cellsOff = R.collectNetwork(w.get, 1, 64, 0);
  const powerOff = R.computeWirePower(w.get, cellsOff);
  const chOff = R.resolveStates(w.get, cellsOff, powerOff).find(c => c.y === 66);
  check(!chOff || chOff.to === ID.TORCH, 'inverter: unpowered support keeps the torch lit');
  // 灯：邻接带电线的灯应点亮，已点亮的灯不重复上报
  w.set(0, 64, 0, ID.LEVER_ON); // 重新通电
  w.set(2, 64, 0, ID.LAMP);
  const cells2 = R.collectNetwork(w.get, 1, 64, 0);
  const power2 = R.computeWirePower(w.get, cells2);
  const lampCh = R.resolveStates(w.get, cells2, power2).find(c => c.from === ID.LAMP);
  check(!!lampCh && lampCh.to === ID.LAMP_LIT, 'lamp next to a powered wire lights up');
  w.set(2, 64, 0, ID.LAMP_LIT);
  const cells3 = R.collectNetwork(w.get, 1, 64, 0);
  const power3 = R.computeWirePower(w.get, cells3);
  check(!R.resolveStates(w.get, cells3, power3).some(c => c.from === ID.LAMP_LIT), 'already lit lamp is stable');
  // 断电：灯熄灭
  w.set(0, 64, 0, ID.LEVER);
  w.set(1, 64, 0, ID.AIR);
  const cells4 = R.collectNetwork(w.get, 2, 64, 0);
  const power4 = R.computeWirePower(w.get, cells4);
  const off = R.resolveStates(w.get, cells4, power4).find(c => c.from === ID.LAMP_LIT);
  check(!!off && off.to === ID.LAMP, 'lamp goes dark when the wire is removed');
}

/* —— 7. 常量 —— */
check(R.WIRE_MAX === 15, 'wire max strength is 15');
check(R.BUTTON_SECONDS_WOOD === 1.5 && R.BUTTON_SECONDS_STONE === 1.0, 'button durations 1.5s wood / 1.0s stone');
check(R.NET_LIMIT >= 1024, 'network recompute limit is bounded but generous');
check(R.NEIGHBORS.length === 6, '6-neighbour propagation');


/* —— 8. 红石 II（D433）：红石块 + 中继器 —— */
{
  // 编码：4 方向 × 4 延迟 × 通/断 = 32 个 ID，解码可逆
  for (let dir = 0; dir < 4; dir++) for (let d = 1; d <= 4; d++) for (const on of [false, true]) {
    const t = bt.repeaterId(dir, d, on);
    check(bt.isRepeater(t) && bt.repeaterDir(t) === dir && bt.repeaterDelay(t) === d && bt.repeaterOn(t) === on,
      `repeater encode/decode dir=${dir} delay=${d} on=${on}`);
  }
  // 延迟循环 1→2→3→4→1（官方每次使用 +1 红石刻）
  let t = bt.repeaterId(0, 1, false);
  const seq: number[] = [];
  for (let i = 0; i < 4; i++) { t = bt.repeaterCycleDelay(t); seq.push(bt.repeaterDelay(t)); }
  check(JSON.stringify(seq) === JSON.stringify([2, 3, 4, 1]), 'repeater delay cycles 1→2→3→4→1');
  check(bt.REPEATER_SECONDS_PER_TICK === 0.1, '1 redstone tick = 0.1s (2 game ticks)');
  // 放置朝向：输出端朝玩家视线方向（官方 facing = 输出→输入，与玩家朝向相反）
  check(bt.repeaterFacing(1, 0) === 0 && bt.repeaterFacing(-1, 0) === 1, 'facing +x/-x');
  check(bt.repeaterFacing(0, 1) === 2 && bt.repeaterFacing(0, -1) === 3, 'facing +z/-z');

  // 输入只取背面：拉杆在背面 → 通电；拉杆在侧面 → 不通电
  const w = makeWorld();
  const rep = bt.repeaterId(0, 1, false); // 输出 +x，输入 -x
  w.set(10, 64, 10, rep);
  w.set(9, 64, 10, ID.LEVER_ON);
  let cells = R.collectNetwork(w.get, 10, 64, 10);
  let power = R.computeWirePower(w.get, cells);
  check(R.repeaterInputPowered(w.get, power, 10, 64, 10, rep), 'lever on the BACK face powers the repeater');
  check(R.resolveStates(w.get, cells, power).some(c => c.to === bt.repeaterId(0, 1, true)), 'repeater targets ON');

  w.set(9, 64, 10, ID.AIR);
  w.set(10, 64, 9, ID.LEVER_ON); // 侧面
  cells = R.collectNetwork(w.get, 10, 64, 10);
  power = R.computeWirePower(w.get, cells);
  check(!R.repeaterInputPowered(w.get, power, 10, 64, 10, rep), 'side input is ignored (official: back only)');

  // 输出只从正面注能：正面的线 15，背面的线不通电
  const w2 = makeWorld();
  const repOn = bt.repeaterId(0, 1, true);
  w2.set(10, 64, 10, repOn);
  w2.set(11, 64, 10, ID.WIRE);
  w2.set(12, 64, 10, ID.WIRE);
  w2.set(9, 64, 10, ID.WIRE);
  const c2 = R.collectNetwork(w2.get, 10, 64, 10);
  const p2 = R.computeWirePower(w2.get, c2);
  check((p2.get(R.rsKey(11, 64, 10)) || 0) === 15, 'wire in FRONT gets full 15');
  check((p2.get(R.rsKey(12, 64, 10)) || 0) === 14, 'wire decays 15→14 one cell further');
  check((p2.get(R.rsKey(9, 64, 10)) || 0) === 0, 'wire BEHIND stays unpowered (diode)');

  // 红石块：6 邻电源（官方持续输出 15）
  const w3 = makeWorld();
  w3.set(4, 64, 4, bt.REDSTONE_BLOCK);
  w3.set(5, 64, 4, ID.WIRE);
  const c3 = R.collectNetwork(w3.get, 5, 64, 4);
  const p3 = R.computeWirePower(w3.get, c3);
  check((p3.get(R.rsKey(5, 64, 4)) || 0) === 15, 'redstone block powers adjacent wire at 15');
  check(R.blockPowered(w3.get, p3, 4, 65, 4), 'redstone block powers adjacent components');
  const B = R as unknown as { BLOCKS: Record<number, { hard: number; drop: number }>; IT_REPEATER: number; REDSTONE_BLOCK: number; IT_COMPARATOR: number };
  check(B.BLOCKS[B.REDSTONE_BLOCK].hard === 5, 'redstone block hardness 5 (official)');
  check(B.BLOCKS[bt.repeaterId(0, 1, false)].drop === B.IT_REPEATER, 'repeater drops itself');
  check(B.BLOCKS[bt.repeaterId(0, 4, true)].hard === 0, 'repeater hardness 0 (instant break, official)');
}

/* —— 红石 III（D434）：比较器（官方 /w/Redstone_Comparator，2026-11-10 经 r.jina.ai 实抓）——
 * 1. 编码：16 状态（4 方向 × 比较/减法 × 通断）+ 右键模式切换
 * 2. 比较模式：rear 输出，side > rear → 0；减法模式：max(rear − max(左右), 0)
 * 3. 正面注能 = 模拟强度（非恒 15）
 * 4. 容器容量：floor(1 + 占用率 × 14)，空容器 0，-1 不可读
 * 5. 正面供能元件（灯）+ 中继器锁定（侧面朝向的有输出比较器 → 保持当前输出） */
{
  // 编码往返（16 组）+ 模式切换
  for (let dir = 0; dir < 4; dir++) {
    for (const sub of [0, 1]) {
      for (const on of [false, true]) {
        const t = bt.comparatorId(dir, sub, on);
        check(bt.isComparator(t) && bt.comparatorDir(t) === dir && bt.comparatorSubtract(t) === sub && bt.comparatorOn(t) === on,
          `comparator encoding roundtrip dir=${dir} sub=${sub} on=${on}`);
        check(bt.comparatorToggleMode(bt.comparatorToggleMode(t)) === t, 'mode toggle is an involution');
      }
    }
  }
  check(!bt.isComparator(bt.repeaterId(0, 1, false)) && !bt.isComparator(151) && !bt.isComparator(134), 'comparator range excludes neighbors');
  check(bt.comparatorId(1, 0, false) === bt.comparatorId(1, 0, false), 'deterministic id');
  check(bt.comparatorFacing(2, 1) === 0 && bt.comparatorFacing(-1, 3) === 2 && bt.comparatorFacing(1, 4) === 2 && bt.comparatorFacing(4, -1) === 0, 'placement facing mirrors repeaterFacing');

  // 比较模式：rear 15 直通；正面线获得模拟强度 15 → 14
  const wA = makeWorld();
  wA.set(8, 64, 10, ID.LEVER_ON);
  wA.set(9, 64, 10, ID.WIRE);
  wA.set(10, 64, 10, bt.comparatorId(0, 0, false)); // dir 0 = +x 输出
  wA.set(11, 64, 10, ID.WIRE);
  wA.set(12, 64, 10, ID.WIRE);
  const aA = R.computeAnalog(wA.get, R.collectNetwork(wA.get, 10, 64, 10));
  check((aA.compOut.get(R.rsKey(10, 64, 10)) || 0) === 15, 'compare mode passes rear 15 through');
  check((aA.power.get(R.rsKey(11, 64, 10)) || 0) === 15, 'front wire gets analog strength 15');
  check((aA.power.get(R.rsKey(12, 64, 10)) || 0) === 14, 'front wire decays 15→14');
  const stA = R.resolveStates(wA.get, R.collectNetwork(wA.get, 10, 64, 10), aA.power, aA.compOut);
  check(stA.some(c => c.to === bt.comparatorId(0, 0, true)), 'comparator targets ON state');

  // side > rear → 0（比较模式）；side ≤ rear → rear
  const wB = makeWorld();
  wB.set(6, 64, 10, ID.LEVER_ON); // rear 链：15→14→13
  wB.set(7, 64, 10, ID.WIRE);
  wB.set(8, 64, 10, ID.WIRE);
  wB.set(9, 64, 10, ID.WIRE);
  wB.set(10, 64, 10, bt.comparatorId(0, 0, false)); // rear = 13
  wB.set(10, 64, 11, ID.WIRE); // side wire
  wB.set(10, 64, 12, bt.REDSTONE_BLOCK); // side = 15 > rear
  const aB = R.computeAnalog(wB.get, R.collectNetwork(wB.get, 10, 64, 10));
  check((aB.compOut.get(R.rsKey(10, 64, 10)) || 0) === 0, 'compare mode: side 15 > rear 13 → output 0');

  // 减法模式：max(rear − max(左右), 0)
  const wC = makeWorld();
  wC.set(6, 64, 10, ID.LEVER_ON);
  wC.set(7, 64, 10, ID.WIRE);
  wC.set(8, 64, 10, ID.WIRE);
  wC.set(9, 64, 10, ID.WIRE);
  wC.set(10, 64, 10, bt.comparatorId(0, 1, false)); // rear = 13，减法
  wC.set(11, 64, 10, ID.WIRE); // 正面线（接收模拟强度）
  wC.set(10, 64, 11, ID.WIRE);
  wC.set(10, 64, 12, bt.REDSTONE_BLOCK); // side = 15 → 13-15 < 0 → 0
  const aC = R.computeAnalog(wC.get, R.collectNetwork(wC.get, 10, 64, 10));
  check((aC.compOut.get(R.rsKey(10, 64, 10)) || 0) === 0, 'subtract mode: rear 13 − side 15 → 0');
  wC.set(10, 64, 11, ID.WIRE);
  wC.set(10, 64, 12, ID.WIRE);
  wC.set(10, 64, 13, bt.REDSTONE_BLOCK); // side 线 14（块 13 → 线 12 = 15 → 线 11 = 14）
  const aC2 = R.computeAnalog(wC.get, R.collectNetwork(wC.get, 10, 64, 10));
  check((aC2.compOut.get(R.rsKey(10, 64, 10)) || 0) === 0, 'subtract mode: rear 13 − side 14 → 0');
  wC.set(10, 64, 12, ID.WIRE);
  wC.set(10, 64, 13, ID.WIRE);
  wC.set(10, 64, 14, ID.WIRE);
  wC.set(10, 64, 15, ID.WIRE);
  wC.set(10, 64, 16, ID.WIRE);
  wC.set(10, 64, 17, ID.WIRE);
  wC.set(10, 64, 18, ID.WIRE);
  wC.set(10, 64, 19, ID.WIRE);
  wC.set(10, 64, 20, bt.REDSTONE_BLOCK); // side = 15-(19-11) = 7 → 13-7 = 6
  const aC3 = R.computeAnalog(wC.get, R.collectNetwork(wC.get, 10, 64, 10));
  check((aC3.compOut.get(R.rsKey(10, 64, 10)) || 0) === 6, 'subtract mode: rear 13 − side 7 → 6');
  check((aC3.power.get(R.rsKey(11, 64, 10)) || 0) === 6, 'front wire gets subtracted level 6');

  // 容器容量：fill 回调注入（官方 floor(1 + 占用率 × 14)）
  const wD = makeWorld();
  wD.set(10, 64, 10, bt.comparatorId(0, 0, false));
  wD.set(11, 64, 10, ID.WIRE);
  const fillStub = (x: number, y: number, z: number): number => (x === 9 && y === 64 && z === 10 ? 7 : -1);
  const aD = R.computeAnalog(wD.get, R.collectNetwork(wD.get, 10, 64, 10), fillStub);
  check((aD.compOut.get(R.rsKey(10, 64, 10)) || 0) === 7, 'container fill 7 → rear 7 → output 7');
  check((aD.power.get(R.rsKey(11, 64, 10)) || 0) === 7, 'container strength reaches front wire');
  const fillEmpty = (x: number, y: number, z: number): number => (x === 9 && y === 64 && z === 10 ? 0 : -1);
  const aD2 = R.computeAnalog(wD.get, R.collectNetwork(wD.get, 10, 64, 10), fillEmpty);
  check((aD2.compOut.get(R.rsKey(10, 64, 10)) || 0) === 0, 'empty container → 0');
  const aD3 = R.computeAnalog(wD.get, R.collectNetwork(wD.get, 10, 64, 10), () => -1);
  check((aD3.compOut.get(R.rsKey(10, 64, 10)) || 0) === 0, 'unreadable block (-1) → no input → 0');

  // 正面供能：有输出比较器点亮正面相邻的灯（官方强充能前方）
  const wE = makeWorld();
  wE.set(8, 64, 10, ID.LEVER_ON);
  wE.set(9, 64, 10, ID.WIRE);
  wE.set(10, 64, 10, bt.comparatorId(0, 0, false));
  wE.set(11, 64, 10, ID.LAMP);
  const cellsE = R.collectNetwork(wE.get, 10, 64, 10);
  const aE = R.computeAnalog(wE.get, cellsE);
  const stE = R.resolveStates(wE.get, cellsE, aE.power, aE.compOut);
  check(stE.some(c => c.to === ID.LAMP_LIT), 'comparator output lights the lamp in front');

  // 中继器锁定：侧面朝向的有输出比较器 → 保持当前输出（官方 Repeater locking）
  const wF = makeWorld();
  wF.set(12, 64, 10, bt.repeaterId(0, 1, false)); // 中继器输出 +x，关闭态
  wF.set(12, 64, 9, bt.comparatorId(2, 0, false)); // 比较器 dir 2=+z，正面朝中继器侧面
  wF.set(12, 64, 8, ID.LEVER_ON); // 比较器背面输入 → 输出 15 → 锁定生效
  const cellsF = R.collectNetwork(wF.get, 12, 64, 9);
  const aF = R.computeAnalog(wF.get, cellsF);
  check(R.repeaterLockedBy(wF.get, aF.compOut, 12, 64, 10), 'side comparator with output locks the repeater');
  check(R.repeaterInputPowered(wF.get, aF.power, 12, 64, 10, bt.repeaterId(0, 1, false), aF.compOut) === false,
    'locked repeater stays OFF (ignores inputs)');
  const repOnF = bt.repeaterId(0, 1, true);
  check(R.repeaterInputPowered(wF.get, aF.power, 12, 64, 10, repOnF, aF.compOut) === true,
    'locked repeater stays ON (ignores inputs)');
  check(R.repeaterLockedBy(wF.get, new Map(), 12, 64, 10) === false, 'comparator with no output does not lock');
  check(R.repeaterLockedBy(wF.get, aF.compOut, 12, 64, 11) === false, 'comparator not facing the repeater does not lock');

  // 注册表：掉自身 + 硬度 0
  const BC = R as unknown as { BLOCKS: Record<number, { hard: number; drop: number }>; IT_COMPARATOR: number; IT_REDSTONE: number };
  check(BC.BLOCKS[bt.comparatorId(0, 0, false)].drop === BC.IT_COMPARATOR, 'comparator drops itself');
  check(BC.BLOCKS[bt.comparatorId(3, 1, true)].hard === 0, 'comparator hardness 0 (instant break, official)');
}

/* —— 红石 III（D437）：红石线强度编码（官方 power 是 block state 0-15，/w/Redstone_Dust）——
 * 1. ID 段 151-166 + 旧 221 兼容；2. resolveStates 把线重定位到强度 ID（0=暗红 … 15=亮红）；
 * 3. 线衰减链逐格降档（15→14→…→1），第 16 格 0；4. 注册表掉红石粉。 */
{
  const BC = R as unknown as { BLOCKS: Record<number, { hard: number; drop: number }>; IT_REDSTONE: number };
  check(bt.RS_WIRE === 151 && bt.RS_WIRE_END === 166 && bt.RS_WIRE_LEGACY === 221, 'wire level ids 151-166 + legacy 221');
  check(bt.isRedstoneWire(bt.RS_WIRE) && bt.isRedstoneWire(bt.RS_WIRE_END) && bt.isRedstoneWire(221)
    && !bt.isRedstoneWire(150) && !bt.isRedstoneWire(167), 'isRedstoneWire covers 151-166 + 221 only');
  check(bt.wireOfLevel(221, 7) === 158 && bt.wireOfLevel(155, 7) === 158 && bt.wireOfLevel(151, 0) === 151
    && bt.wireOfLevel(151, 99) === 166 && bt.wireOfLevel(151, -3) === 151, 'wireOfLevel normalizes legacy and clamps 0-15');

  // 供电链：拉杆 → 3 格线 → 逐格降档落 ID（15/14/13）
  const wG = makeWorld();
  wG.set(4, 64, 4, ID.LEVER_ON);
  wG.set(5, 64, 4, ID.WIRE);
  wG.set(6, 64, 4, ID.WIRE);
  wG.set(7, 64, 4, ID.WIRE);
  const cellsG = R.collectNetwork(wG.get, 5, 64, 4);
  const aG = R.computeAnalog(wG.get, cellsG);
  const chG = R.resolveStates(wG.get, cellsG, aG.power, aG.compOut);
  const wireTo = (z: number) => chG.find(c => c.x === z && c.y === 64 && c.z === 4)?.to;
  check(wireTo(5) === 166, 'wire at level 15 retargets id 166');
  check(wireTo(6) === 165, 'wire decay 15→14 retargets id 165');
  check(wireTo(7) === 164, 'wire decay 15→13 retargets id 164');
  // 全 16 档渐变端点：满链第 16 格不供电（官方「强度 0 不传递」）
  const wH = makeWorld();
  wH.set(0, 64, 0, ID.LEVER_ON);
  for (let i = 1; i <= 17; i++) wH.set(i, 64, 0, ID.WIRE);
  const cellsH = R.collectNetwork(wH.get, 1, 64, 0);
  const aH = R.computeAnalog(wH.get, cellsH);
  const chH = R.resolveStates(wH.get, cellsH, aH.power, aH.compOut);
  const lvlTo = (x: number) => chH.find(c => c.x === x)?.to;
  check(lvlTo(1) === 166 && lvlTo(15) === 152 && lvlTo(16) === undefined, 'full chain levels 15..1 across ids (level 0 keeps id 151, no diff)');
  check((aH.power.get(R.rsKey(17, 64, 0)) || 0) === 0, 'wire beyond 15 cells unpowered');
  check(BC.BLOCKS[bt.RS_WIRE].drop === BC.IT_REDSTONE, 'wire drops redstone dust');
}

/* —— 红石 III（D440）：绊线钩 + 绊线（官方 /w/Tripwire_Hook，2026-11-11 实抓）——
 * 1. 编码：钩 167-174（4 朝向 × 通断）、绊线 175-178（轴向 × 激活）
 * 2. 链接扫描：面对面钩 ≤40 格、钩必须面向绊线、中间其他方块断开
 * 3. 钩为电源（激活态 15）；4. 注册表：钩掉自身（328）、绊线掉线（556） */
{
  const BC = R as unknown as { BLOCKS: Record<number, { hard: number; drop: number }> };
  const TW = bt as unknown as Record<string, any>;
  for (let dir = 0; dir < 4; dir++) {
    for (const on of [false, true]) {
      const id = TW.tripwireHookId(dir, on);
      check(TW.isTripwireHook(id) && TW.tripwireHookDir(id) === dir && TW.tripwireHookOn(id) === on,
        `hook encoding roundtrip dir=${dir} on=${on}`);
    }
  }
  check(bt.TRIPWIRE_HOOK_BASE === 167 && bt.TRIPWIRE_HOOK_END === 174, 'hook ids 167-174');
  check(bt.TRIPWIRE_BASE === 175 && bt.TRIPWIRE_END === 178, 'tripwire ids 175-178');
  check(bt.tripwireId(0, false) === 175 && bt.tripwireId(1, true) === 178, 'tripwire encoding');
  check((BC.BLOCKS[bt.TRIPWIRE_HOOK_BASE] as { drop: number }).drop === 328, 'hook drops itself');
  check((BC.BLOCKS[bt.TRIPWIRE_BASE] as { drop: number }).drop === 556, 'tripwire drops string');
  check((BC.BLOCKS[bt.TRIPWIRE_HOOK_BASE] as { hard: number }).hard === 0, 'hook instant break');

  // 链接扫描：两端面对面钩 → axis；单钩 / 背向钩 / 中断方块 → 未链接
  const wT2 = makeWorld();
  wT2.set(3, 64, 5, bt.tripwireHookId(0, false)); // 钩 +x，面向绊线
  wT2.set(8, 64, 5, bt.tripwireHookId(1, false)); // 钩 -x，面向绊线
  for (let x = 4; x <= 7; x++) wT2.set(x, 64, 5, bt.tripwireId(0, false));
  const scanT2 = R.tripwireLinkScan(wT2.get, 5, 64, 5);
  check(scanT2.axis === 0 && scanT2.hooks.length === 2 && scanT2.hooks[0]![0] === 8 && scanT2.hooks[1]![0] === 3, 'linked: both facing hooks on x axis');
  const wT3 = makeWorld();
  wT3.set(3, 64, 5, bt.tripwireHookId(0, false));
  check(R.tripwireLinkScan(wT3.get, 5, 64, 5).axis === -1, 'single hook → unlinked');
  const wT4 = makeWorld();
  wT4.set(3, 64, 5, bt.tripwireHookId(1, false)); // 背对绊线
  wT4.set(8, 64, 5, bt.tripwireHookId(1, false));
  for (let x = 4; x <= 7; x++) wT4.set(x, 64, 5, bt.tripwireId(0, false));
  check(R.tripwireLinkScan(wT4.get, 5, 64, 5).axis === -1, 'hooks facing away → unlinked');
  const wT5 = makeWorld();
  wT5.set(3, 64, 5, bt.tripwireHookId(0, false));
  wT5.set(8, 64, 5, bt.tripwireHookId(1, false));
  for (let x = 4; x <= 7; x++) wT5.set(x, 64, 5, bt.tripwireId(0, false));
  wT5.set(6, 64, 5, 3); // STONE 挡住
  check(R.tripwireLinkScan(wT5.get, 5, 64, 5).axis === -1, 'solid block in line → unlinked');
  // z 轴链接
  const wT6 = makeWorld();
  wT6.set(9, 64, 2, bt.tripwireHookId(2, false)); // +z 朝向
  wT6.set(9, 64, 7, bt.tripwireHookId(3, false)); // -z 朝向
  for (let z = 3; z <= 6; z++) wT6.set(9, 64, z, bt.tripwireId(1, false));
  const scanT6 = R.tripwireLinkScan(wT6.get, 9, 64, 4);
  check(scanT6.axis === 1 && scanT6.hooks[0]![2] === 7 && scanT6.hooks[1]![2] === 2, 'linked on z axis');
  // 距离上限 40：41 格外的钩不链接
  const wT7 = makeWorld();
  wT7.set(0, 64, 5, bt.tripwireHookId(0, false));
  wT7.set(42, 64, 5, bt.tripwireHookId(1, false));
  for (let x = 1; x <= 41; x++) wT7.set(x, 64, 5, bt.tripwireId(0, false));
  check(R.tripwireLinkScan(wT7.get, 20, 64, 5).axis === -1, 'hooks 42 apart exceed the 40 limit');
  // 钩激活 = 电源（rsSourcePower 15）
  check(bt.rsSourcePower(bt.tripwireHookId(0, true)) === 15, 'active hook is a 15 source');
  check(bt.rsSourcePower(bt.tripwireHookId(0, false)) === 0, 'idle hook is not a source');
}


/* —— 红石 IV（D466）：铁轨（官方 /w/Rail 等，2026-11-11 实抓）——
 * 1. ID 段 329-342（扩展方块，物品带 300-328 不重叠）；2. 形状推导（直线/弯轨）；
 * 3. 重排保通断；4. 矿车出口方向（直线直行、弯轨转弯）。 */
{
  const TW = bt as unknown as Record<string, any>;
  check(bt.RAIL_X === 590 && bt.RAIL_Z === 591 && bt.RAIL_NX === 592 && bt.RAIL_SW === 595
    && bt.PRAIL_X_OFF === 596 && bt.PRAIL_Z_ON === 599 && bt.DRAIL_X_OFF === 600 && bt.DRAIL_Z_ON === 603,
    'rail ids 590-603 (above item band 300-328)');
  check(TW.isRailFamily(bt.RAIL_X) && TW.isRailFamily(bt.DRAIL_Z_ON) && !TW.isRailFamily(bt.OBSERVER_ON), 'isRailFamily range');
  check(TW.isPrail(bt.PRAIL_X_ON) && !TW.isPrail(bt.RAIL_X) && TW.isDrail(bt.DRAIL_X_OFF) && !TW.isDrail(bt.PRAIL_X_ON), 'family predicates');
  check(TW.prailOn(bt.PRAIL_X_ON) && !TW.prailOn(bt.PRAIL_X_OFF) && TW.drailOn(bt.DRAIL_Z_ON) && !TW.drailOn(bt.DRAIL_Z_OFF), 'on-state predicates');
  check(bt.rsSourcePower(bt.DRAIL_X_ON) === 15 && bt.rsSourcePower(bt.DRAIL_X_OFF) === 0, 'detector rail on = source 15');
  check(bt.railAxisOf(bt.RAIL_X) === 0 && bt.railAxisOf(bt.RAIL_Z) === 1 && bt.railAxisOf(bt.RAIL_NX) === -1, 'rail axis helper');

  // 形状推导：两垂直连接 → 弯轨；两相反 → 直线；无/单连接 → 直线
  const L = (e: boolean, w: boolean, s: boolean, n: boolean) => ({ e, w, s, n });
  check(R.railShapeOf(L(true, false, false, false), bt.RAIL_X) === bt.RAIL_X, 'single east → straight x');
  check(R.railShapeOf(L(true, true, false, false), bt.RAIL_X) === bt.RAIL_X, 'east+west → straight x');
  check(R.railShapeOf(L(false, false, true, true), bt.RAIL_X) === bt.RAIL_Z, 'north+south → straight z');
  check(R.railShapeOf(L(true, false, false, true), bt.RAIL_X) === bt.RAIL_NX, 'north+east → curve NE');
  check(R.railShapeOf(L(false, true, false, true), bt.RAIL_X) === bt.RAIL_NW, 'north+west → curve NW');
  check(R.railShapeOf(L(true, false, true, false), bt.RAIL_X) === bt.RAIL_SX, 'south+east → curve SE');
  check(R.railShapeOf(L(false, true, true, false), bt.RAIL_X) === bt.RAIL_SW, 'south+west → curve SW');
  // 重排：保族保通断
  check(R.railRetarget(bt.RAIL_X, L(false, false, true, true)) === bt.RAIL_Z, 'rail retarget straight z');
  check(R.railRetarget(bt.PRAIL_X_ON, L(false, false, true, true)) === bt.PRAIL_Z_ON, 'powered retarget keeps ON + axis');
  check(R.railRetarget(bt.DRAIL_Z_OFF, L(true, false, false, false)) === bt.DRAIL_X_OFF, 'detector retarget keeps OFF + axis');
  check(R.railRetarget(bt.RAIL_NX, L(true, true, false, false)) === bt.RAIL_X, 'curve → straight when connections change');
  // 出口方向：直线直行、弯轨转向
  check(R.railExitDir(bt.RAIL_X, [1, 0])[0] === 1, 'straight x: entering eastward exits eastward');
  check(R.railExitDir(bt.RAIL_Z, [1, 0]) === null || R.railExitDir(bt.RAIL_Z, [1, 0])[0] === 0, 'straight z does not accept eastward entry');
  check(R.railExitDir(bt.RAIL_NX, [0, 1])[0] === 1, 'curve NE: entering from south → exits east');
  check(R.railExitDir(bt.RAIL_NX, [-1, 0])[1] === -1, 'curve NE: entering from east → exits north');
  check(R.railExitDir(bt.RAIL_X, [0, 1]) === null, 'straight x: perpendicular entry invalid');
}

/* —— R41（D1167-1174）：强充能块 + 压力板供电语义（官方 strong power）—— */
{
  // 压力板修复：电源表 + 网络遍历（此前踩踏切换与供电整体缺失——plateCells 从未填充的死代码）
  check(bt.rsSourcePower(bt.PLATE_STONE_ON) === 15 && bt.rsSourcePower(bt.PLATE_WOOD_ON) === 15,
    'R41 压力板按下 = 电源 15');
  check(bt.rsSourcePower(bt.PLATE_STONE) === 0 && bt.rsSourcePower(bt.PLATE_WOOD) === 0,
    '压力板未按下非电源');
  check(bt.isRedstonePart(bt.PLATE_STONE) && bt.isRedstonePart(bt.PLATE_STONE_ON),
    '压力板进入网络遍历范围（isRedstonePart）');

  // 强充能块集合：红石块 6 邻不透明 / 压力板下方 / 拉杆按钮 6 邻近似（无朝向编码，边界）
  const w = makeWorld();
  w.set(0, 64, 0, bt.REDSTONE_BLOCK);
  w.set(1, 64, 0, ID.STONE);
  w.set(2, 64, 0, ID.WIRE);
  w.set(0, 63, 0, ID.STONE);
  const cells = R.collectNetwork(w.get, 0, 64, 0);
  check(cells.length === 2, 'R41 强充能传播：红石块 + 墙后线同属一网络（隔块成网）');
  const strong = R.stronglyPoweredBlocks(w.get, cells);
  check(strong.has(R.rsKey(1, 64, 0)) && strong.has(R.rsKey(0, 63, 0)) && !strong.has(R.rsKey(0, 65, 0)),
    '红石块强充能全部 6 邻不透明方块（世界只放了东西两侧与下方，空气邻不入集）');
  check(!strong.has(R.rsKey(2, 64, 0)), '线自身不在强充能集');
  const power = R.computeWirePower(w.get, cells, undefined, undefined, strong);
  check((power.get(R.rsKey(2, 64, 0)) || 0) === 15, '红石块→石头→线：线 = 15（强充能通道不衰减）');

  // 压力板下方块强充能 + 下方块的邻线（官方 Pressure Plate：powers the block below）
  const w2 = makeWorld();
  w2.set(0, 64, 0, bt.PLATE_STONE_ON);
  w2.set(0, 63, 0, ID.STONE);
  w2.set(1, 63, 0, ID.WIRE);
  const cells2 = R.collectNetwork(w2.get, 0, 64, 0);
  check(cells2.length === 2, 'R41：压力板 + 下方块另一侧的线同属一网络');
  const strong2 = R.stronglyPoweredBlocks(w2.get, cells2);
  check(strong2.has(R.rsKey(0, 63, 0)), '压力板强充能下方方块（官方）');
  const power2 = R.computeWirePower(w2.get, cells2, undefined, undefined, strong2);
  check((power2.get(R.rsKey(1, 63, 0)) || 0) === 15, '压力板→下方块→邻线 = 15');

  // blockPowered 消费强充能块（活塞/发射器隔块供能的消费侧）
  const w3 = makeWorld();
  w3.set(0, 64, 0, bt.REDSTONE_BLOCK);
  w3.set(1, 64, 0, ID.STONE);
  const cells3 = R.collectNetwork(w3.get, 0, 64, 0);
  const strong3 = R.stronglyPoweredBlocks(w3.get, cells3);
  const power3 = R.computeWirePower(w3.get, cells3, undefined, undefined, strong3);
  check(R.blockPowered(w3.get, power3, 2, 64, 0, null, undefined, strong3),
    'blockPowered：相邻强充能块 → 供能（隔块传电消费侧）');
  check(!R.blockPowered(w3.get, new Map(), 2, 64, 0, null, undefined, null),
    '无强充能集时不供能（参数向后兼容）');

  // —— R47 QC（准连接性）：斜下指向线弱供能元件 ——
  {
    const w4 = makeWorld();
    // 线 (0,63,0) 带强度、其指向端 (1,63,0) 是石头、石头上方 (1,64,0) 是活塞位——QC 供能
    w4.set(0, 63, 0, bt.RS_WIRE);
    w4.set(1, 63, 0, ID.STONE);
    const cells4 = R.collectNetwork(w4.get, 0, 63, 0);
    check(cells4.length === 1, 'QC 网络仅线自身');
    const power4 = R.computeWirePower(w4.get, cells4);
    check((power4.get(R.rsKey(0, 63, 0)) || 0) === 0, '孤立线无电源强度 0（QC 不给线充能）');
    check(R.qcPoweredByWire(w4.get, new Map([[R.rsKey(0, 63, 0), 15]]), 1, 64, 0),
      'QC：线 (0,63) 指向 (1,63) 石头 → 石头上方 (1,64) 被弱供能');
    check(!R.qcPoweredByWire(w4.get, new Map(), 1, 64, 0), 'QC：无电源线不供能');
    // 方向过滤：线在 (0,63,0) 但指向集不含 (0,63,1) 方向（该向是线自身连接）——放置 (0,63,1) 石头后
    // 指向仍含（石头是可连接元件）→ 直下格 (0,64,1) QC 成立
    w4.set(0, 63, 1, ID.STONE);
    check(R.qcPoweredByWire(w4.get, new Map([[R.rsKey(0, 63, 0), 15]]), 0, 64, 1),
      'QC：线正上方 (0,64,1) 属于「线指向可连接元件 (0,63,1)」的端点上方 → 成立');
  }
  // 部分碰撞：阳光探测器 ext 顶面 3/8（玩家通道，渲染盒同高）
  check((bt.EXT_TOP_HEIGHTS as unknown as Map<number, number>).get(bt.DAYLIGHT_SENSOR) === 0.375,
    'R41 探测器 ext 顶面高度表 = 3/8');
}

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
console.log(JSON.stringify({ checks, status: 'PASS' }));
