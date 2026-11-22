/* 契约测试：红石 V（D613）纯规则层 —— node 直跑：node test/contracts/redstone_ext.ts
 *
 * 覆盖（数值来源 2026-11-12 实抓 minecraft.wiki：/w/Daylight_Detector、/w/Target、/w/Piston）：
 *   1. 昼夜折线：正午 6000 满值、午夜 18000 零值、官方表端点 4295/7705/13670/22330
 *   2. 阳光探测器：晴天正午 15 / 午夜 0；雨雪峰值 12；反相午夜 11 / 正午 0
 *   3. 目标方块：命中中心 15、边缘 1、单调不增
 *   4. 活塞：可推/不可推集合、12 格上限、终点被占/不可推方块时整体不伸出
 *   5. 活塞朝向编码与视线映射、探测器开关/反相谓词
 *   6. 注册表一致性：物品 ID 与方块 ID 不得撞号（D613 P0：IT_ENDER_EYE 曾与 RAIL_X 同为 590）
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'redstone_ext_contracts_entry.ts');
writeFileSync(entryPath, `
export * from '../../src/redstone_ext_rules';
export {
  BLOCKS, ITEMS, DAYLIGHT_SENSOR, DAYLIGHT_SENSOR_ON, DAYLIGHT_SENSOR_INV, DAYLIGHT_SENSOR_INV_ON,
  TARGET_BLOCK, TARGET_BLOCK_ON, PISTON_BASE, STICKY_PISTON_BASE, PISTON_HEAD_BASE, RAIL_X,
  isDaylightSensor, sensorInverted, sensorLit, sensorOf, sensorToggleInverted,
  isTargetBlock, isPiston, isStickyPiston, pistonDir, pistonExtended, pistonId,
  isPistonHead, pistonHeadDir, pistonHeadId, pistonFacingOf, EXT_SOLID,
  isRedstonePart, rsSourcePower, SMITHING_TABLE, END_PORTAL_FRAME,
} from '../../src/blocks';
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({ input: { redstone_ext_contracts: entryPath }, platform: 'node' });
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'redstone_ext_contracts.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const R = await import(pathToFileURL(bundlePath).href) as typeof import('../../src/redstone_ext_rules') & typeof import('../../src/blocks');

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

/* —— 1. 昼夜折线（官方时间表）—— */
check(R.skyLevelAt(6000) === 15, 'skyLevelAt noon = 15');
check(R.skyLevelAt(18000) === 0, 'skyLevelAt midnight = 0');
check(R.skyLevelAt(R.NOON_START) === 15, 'skyLevelAt plateau start');
check(R.skyLevelAt(R.NOON_END) === 15, 'skyLevelAt plateau end');
check(R.skyLevelAt(R.NIGHT_START) === 0, 'skyLevelAt night start');
check(R.skyLevelAt(R.NIGHT_END) === 0, 'skyLevelAt night end');
check(R.skyLevelAt(0) === 7, 'skyLevelAt 黎明 0 刻 = 7（官方表 23961-166 档）');
check(R.skyLevelAt(23961) === 7, 'skyLevelAt 23961 = 7');
check(R.skyLevelAt(167) === 8, 'skyLevelAt 167 = 8');
check(R.skyLevelAt(13219) === 1, 'skyLevelAt 13219 = 1');
check(R.skyLevelAt(8825) === 14 && R.skyLevelAt(8826) === 13, 'skyLevelAt 下降档边界 8825/8826');
check(R.skyLevelAt(24000 + 6000) === 15, 'skyLevelAt 跨日回绕');

/* —— 2. 阳光探测器 —— */
check(R.daylightLevel(6000) === 15, 'daylight noon = 15');
check(R.daylightLevel(18000) === 0, 'daylight midnight = 0');
check(R.daylightLevel(6000, true) === 12, 'daylight rain peak = 12（官方 12）');
check(R.daylightInvertedLevel(18000) === 11, 'inverted midnight = 11（官方 11）');
check(R.daylightInvertedLevel(6000) === 0, 'inverted noon = 0');
check(R.daylightLevel(0) === 7, 'daylight 黎明 = 7（官方表）');
// 单调性：正午 → 午夜 递减
let prev = 16;
for (let t = 6000; t <= 13670; t += 250) {
  const v = R.daylightLevel(t);
  check(v <= prev, `daylight 递减 t=${t}`);
  prev = v;
}

/* —— 3. 目标方块命中强度 —— */
check(R.targetLevelFromHit(0, 0, 0) === 15, 'target center = 15');
check(R.targetLevelFromHit(0.5, 0, 0) === 1, 'target edge = 1');
check(R.targetLevelFromHit(0.25, 0, 0) > 1 && R.targetLevelFromHit(0.25, 0, 0) < 15, 'target mid 中间档');
check(R.targetLevelFromHit(0.1, 0, 0) >= R.targetLevelFromHit(0.4, 0, 0), 'target 越远越弱');

/* —— 4. 活塞推动 —— */
const B = R;
check(R.pistonImmovable(B.BLOCKS ? 8 : 8) === true, 'bedrock immovable');       // BEDROCK = 8
check(R.pistonImmovable(3) === false, 'stone movable');
check(R.pistonReplaceable(0) === true, 'air replaceable');
check(R.pistonReplaceable(3) === false, 'stone not replaceable');
check(R.pistonImmovable(B.PISTON_BASE) === false, '未伸出活塞可推（R41 官方语义修正）');
check(R.pistonImmovable(B.pistonId(0, true, false)) === true, '已伸出活塞不可推（官方）');
check(R.pistonImmovable(B.pistonId(0, true, true)) === true, '已伸出粘性活塞不可推（官方）');
check(R.pistonImmovable(B.PISTON_HEAD_BASE) === true, 'piston head immovable');
check(R.PISTON_PUSH_LIMIT === 12, 'push limit = 12（官方 12）');

/** 桩世界。 */
function makeWorld() {
  const g = new Map<string, number>();
  const key = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
  return {
    set(x: number, y: number, z: number, t: number) { g.set(key(x, y, z), t); },
    get: (x: number, y: number, z: number) => g.get(key(x, y, z)) ?? 0,
  };
}

// 单个方块：推到前方空气
{
  const w = makeWorld();
  w.set(5, 10, 0, 3); // 石头在活塞正前方（+x）
  const plan = R.pistonPlan(w.get, 4, 10, 0, 0, 512);
  check(plan.ok && plan.chain.length === 1, 'plan 单方块推动');
  check(plan.chain[0].from[0] === 5 && plan.chain[0].to[0] === 6, 'plan 位移 +x');
  check(plan.head[0] === 5 && plan.head[1] === 10, 'plan 活塞头位置');
}
// 空前方：只伸头
{
  const w = makeWorld();
  const plan = R.pistonPlan(w.get, 4, 10, 0, 0, 512);
  check(plan.ok && plan.chain.length === 0, 'plan 空前方只伸头');
}
// 12 格上限：13 个方块 → 失败
{
  const w = makeWorld();
  for (let i = 1; i <= 13; i++) w.set(4 + i, 10, 0, 3);
  const plan = R.pistonPlan(w.get, 4, 10, 0, 0, 512);
  check(!plan.ok && plan.reason === 'limit', 'plan 13 格触发上限');
}
// 恰好 12 格 → 成功
{
  const w = makeWorld();
  for (let i = 1; i <= 12; i++) w.set(4 + i, 10, 0, 3);
  const plan = R.pistonPlan(w.get, 4, 10, 0, 0, 512);
  check(plan.ok && plan.chain.length === 12, 'plan 12 格可推');
}
// 不可推方块挡在链中 → 整体不伸出
{
  const w = makeWorld();
  w.set(5, 10, 0, 3);
  w.set(6, 10, 0, 8); // 基岩
  const plan = R.pistonPlan(w.get, 4, 10, 0, 0, 512);
  check(!plan.ok && plan.reason === 'immovable', 'plan 基岩阻断');
}
// 越界（推到世界顶部外）
{
  const w = makeWorld();
  const plan = R.pistonPlan(w.get, 4, 511, 0, 2, 512);
  check(!plan.ok && plan.reason === 'bounds', 'plan 超高度失败');
}
// 粘性活塞拉回目标
{
  const w = makeWorld();
  w.set(6, 10, 0, 3); // 活塞 (4,10,0) 伸出后头在 5，被推方块在 6
  const pull = R.stickyPullTarget(w.get, 4, 10, 0, 0);
  check(!!pull && pull.t === 3 && pull.from[0] === 6, 'sticky pull 取前方一格');
  const w2 = makeWorld();
  check(R.stickyPullTarget(w2.get, 4, 10, 0, 0) === null, 'sticky pull 空气 → null');
}

/* —— 5. 编码与谓词 —— */
for (let d = 0; d < 6; d++) {
  for (const sticky of [false, true]) {
    for (const ext of [false, true]) {
      const id = B.pistonId(d, ext, sticky);
      check(B.isPiston(id), `pistonId(${d},${ext},${sticky}) 是活塞`);
      check(B.pistonDir(id) === d, `pistonDir 往返 ${d}`);
      check(B.pistonExtended(id) === ext, `pistonExtended 往返 ${ext}`);
      check(B.isStickyPiston(id) === sticky, `isStickyPiston 往返 ${sticky}`);
    }
  }
  const hid = B.pistonHeadId(d);
  check(B.isPistonHead(hid) && B.pistonHeadDir(hid) === d, `pistonHead 往返 ${d}`);
  check(B.EXT_SOLID.has(hid), `活塞头是 ext 实心 ${d}`);
}
check(B.pistonFacingOf(1, 0, 0) === 0 && B.pistonFacingOf(-1, 0, 0) === 1, 'pistonFacing ±x');
check(B.pistonFacingOf(0, 1, 0) === 2 && B.pistonFacingOf(0, -1, 0) === 3, 'pistonFacing ±y');
check(B.pistonFacingOf(0, 0, 1) === 4 && B.pistonFacingOf(0, 0, -1) === 5, 'pistonFacing ±z');
check(B.pistonFacingOf(0.3, -0.9, 0.2) === 3, 'pistonFacing 取主轴（俯视）');

// 探测器：开关/反相
check(B.isDaylightSensor(B.DAYLIGHT_SENSOR) && B.isDaylightSensor(B.DAYLIGHT_SENSOR_ON), 'sensor 谓词');
check(B.sensorInverted(B.DAYLIGHT_SENSOR_INV) && !B.sensorInverted(B.DAYLIGHT_SENSOR), 'sensorInverted');
check(B.sensorOf(B.DAYLIGHT_SENSOR, true) === B.DAYLIGHT_SENSOR_ON, 'sensorOf on');
check(B.sensorOf(B.DAYLIGHT_SENSOR_ON, false) === B.DAYLIGHT_SENSOR, 'sensorOf off');
check(B.sensorToggleInverted(B.DAYLIGHT_SENSOR) === B.DAYLIGHT_SENSOR_INV, 'toggle → 反相');
check(B.sensorToggleInverted(B.DAYLIGHT_SENSOR_INV_ON) === B.DAYLIGHT_SENSOR_ON, 'toggle 反相 → 普通（保持开态）');
check(B.sensorLit(B.DAYLIGHT_SENSOR_INV_ON) && !B.sensorLit(B.DAYLIGHT_SENSOR_INV), 'sensorLit');

// 红石语义：有输出的探测器/被命中的目标方块是电源，关态不是
check(B.rsSourcePower(B.DAYLIGHT_SENSOR_ON) === 15, 'sensor on 是电源 15');
check(B.rsSourcePower(B.DAYLIGHT_SENSOR) === 0, 'sensor off 不是电源');
check(B.rsSourcePower(B.DAYLIGHT_SENSOR_INV_ON) === 15, 'inverted on 是电源');
check(B.rsSourcePower(B.TARGET_BLOCK_ON) === 15, 'target on 是电源');
check(B.rsSourcePower(B.TARGET_BLOCK) === 0, 'target off 不是电源');
check(B.isRedstonePart(B.PISTON_BASE) && B.isRedstonePart(B.DAYLIGHT_SENSOR) && B.isRedstonePart(B.TARGET_BLOCK), '新元件进入红石网络遍历范围');

/* —— 6. 注册表一致性：物品与方块不得撞号 —— */
const itemIds = Object.keys(R.ITEMS).map(Number);
const blockIds = Object.keys(R.BLOCKS).map(Number);
const collide = itemIds.filter(id => blockIds.includes(id));
check(collide.length === 0, `物品/方块 ID 撞号：${collide.map(id => `${id}=${R.ITEMS[id].name}/${R.BLOCKS[id].name}`).join(', ')}`);
check(R.RAIL_X >= 590 && R.PISTON_HEAD_BASE > R.RAIL_X, 'ext 方块段在物品段之上');
// 并发批次（锻造台 610 / 末地传送门框架 611）与本批号段不得重叠：红石 V 整段在 660-699
check(R.DAYLIGHT_SENSOR > R.END_PORTAL_FRAME && R.PISTON_HEAD_BASE >= R.DAYLIGHT_SENSOR, '红石 V 号段不与并发批次重叠');
check(R.SMITHING_TABLE === 610 && R.END_PORTAL_FRAME === 611, '并发批次占用 610/611（号段避让基准）');
check(!R.ITEMS[R.RAIL_X], '铁轨不被当成物品（D613 P0 回归）');

console.log(`REDSTONE_EXT: ${checks} checks PASS`);
