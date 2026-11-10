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
const tmpDir = path.join(root, 'node_modules', '.tmp');
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'redstone_contracts_entry.ts');
writeFileSync(entryPath, `
export * from '../../src/redstone_rules';
export { BLOCKS, REDSTONE_BLOCK, IT_REPEATER } from '../../src/blocks';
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
  AIR: 0, STONE: 3, WIRE: 221, TORCH: 222, TORCH_OFF: 223, LAMP: 224, LAMP_LIT: 225,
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
  const B = R as unknown as { BLOCKS: Record<number, { hard: number; drop: number }>; IT_REPEATER: number; REDSTONE_BLOCK: number };
  check(B.BLOCKS[B.REDSTONE_BLOCK].hard === 5, 'redstone block hardness 5 (official)');
  check(B.BLOCKS[bt.repeaterId(0, 1, false)].drop === B.IT_REPEATER, 'repeater drops itself');
  check(B.BLOCKS[bt.repeaterId(0, 4, true)].hard === 0, 'repeater hardness 0 (instant break, official)');
}

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果（回收站/批量阈值等环境限制） */ }
console.log(JSON.stringify({ checks, status: 'PASS' }));
