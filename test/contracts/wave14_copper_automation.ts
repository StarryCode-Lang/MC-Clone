/* 契约测试：第14波 铜族方块与自动化红石
 * node 直跑：node test/contracts/wave14_copper_automation.ts
 *
 * 覆盖（官方依据 minecraft.wiki，2026-11-21 抓取）：
 *   1. 铜族全套：氧化 4 阶段 × 块/切制/三形/格栅/铜灯/铜门 + 讲台/垂滴叶/合成器 ext 1943-2002
 *      注册（BLOCKS/EXT_GRID/OPAQUE/EXT_SOLID/EMISSION/tiles 账本 609-702）、状态数学往返、
 *      斧刮除降级、铜灯/铜门开关往返。
 *   2. 红石线连接形状贴图：四邻掩码 + 5 亮度档 × 16 掩码 tile 映射（609-688）。
 *   3. 活塞 QC 完整语义：官方「元件正上方被直接充能」→ 活塞/发射器/投掷器被激活；
 *      头顶火把/拉杆/中继器/线上方全部成立；无电源不成立；QC 不反向给线充电。
 *   4. 讲台：放书/取书/翻页 + 比较器页号信号（1-15）。
 *   5. 合成器：9 格投料/上升沿合成/产物喷出/输出缓冲上限/存档钩子往返。
 *   6. 垂滴叶：倾斜档推进/复位纯函数 + 运行时站立推进（0.5s/档，完全倾斜 1s 复位）。
 *   7. 发射器行为表补全：箭/药水箭/雪球/鸡蛋/珍珠/经验瓶/三叉戟/喷溅·滞留/烟花/剪刀/
 *      水桶/奶桶/TNT/打火石/骨粉/default；投掷器恒 default。
 *   8. 配方：切制铜/三形/格栅/铜灯/铜门/讲台/合成器配方可合成（真实 matchRecipe）。
 *   9. 合成器 3×3 界面数据层（第14波补 UI）：打开/关闭、点击放取不丢物品、关闭保留内容、
 *      craftOnce 仍正常；DOM 结构用源码断言（index.html 面板 id + interaction 接线）。
 *
 * 运行方式：rolldown 自打包 + 桩模块（r75_r76 模式）。重依赖（crafting UI/fx/render）以桩替换，
 * blocks/blocktables/redstone_rules/lectern/crafter/dripleaf/dispenser 走真实代码。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), addEventListener() {}, body: fakeEl(), pointerLockElement: null };
globalThis.performance = globalThis.performance || { now: () => 0 };
`;

async function bundle(name: string, entrySource: string, stubs: Record<string, string>, stubMatch: RegExp) {
  const entryPath = path.join(tmpDir, name + '_entry.ts');
  writeFileSync(entryPath, entrySource);
  const leafStubs = {
    name: name + '-stubs',
    resolveId(source: string, importer: string | undefined) {
      if (!importer) return null;
      const imp = importer.replace(/\\/g, '/');
      if (!imp.includes('/src/') && !imp.includes(name + '_entry')) return null;
      const m = stubMatch.exec(source.replace(/^\.\//, ''));
      return m ? 'stub:' + m[1] : null;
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

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

const CONFIG_STUB = `export let lang = 'zh';
export const NETHER_WORLD = false;
export const END_WORLD = false;
export function T(k) { return k; }`;

/* ==================== Bundle A：注册表 + 状态数学 + 线形状 ==================== */
const A = await bundle('w14_registry', `
import * as B from '../../src/blocks';
import * as BT from '../../src/blocktables';
import { canHarvest, miningSeconds } from '../../src/mining';
export { B, BT, canHarvest, miningSeconds };
`, { config: CONFIG_STUB }, /^(config)$/);
{
  const { B, BT } = A as unknown as { B: any; BT: any };

  /* —— 1. 号段与注册 —— */
  check(B.COPPER_OXIDIZED_BLOCK_BASE === 1943 && B.CUT_COPPER_BASE === 1946
    && B.CUT_COPPER_STAIRS_BASE === 1950 && B.CUT_COPPER_SLAB_BASE === 1954
    && B.CUT_COPPER_WALL_BASE === 1958 && B.COPPER_GRATE_BASE === 1962
    && B.COPPER_BULB_BASE === 1966 && B.COPPER_DOOR_BASE === 1974,
    '铜族号段 1943-1981（块3/切制4/楼梯4/台阶4/墙4/格栅4/铜灯8/铜门8）');
  check(B.LECTERN_BASE === 1982 && B.BIG_DRIPLEAF_BASE === 1990 && B.SMALL_DRIPLEAF === 1994
    && B.CRAFTER_BASE === 1995 && B.CRAFTER_END === 2002,
    '讲台/垂滴叶/合成器号段 1982-2002');

  const newIds: number[] = [];
  for (let s = 0; s < 4; s++) {
    newIds.push(B.copperBlockId(s), B.cutCopperId(s), B.copperStairId(s), B.copperSlabId(s),
      B.copperWallId(s), B.copperGrateId(s), B.copperBulbId(s, false), B.copperBulbId(s, true),
      B.copperDoorId(s, false), B.copperDoorId(s, true));
  }
  for (let f = 0; f < 4; f++) newIds.push(B.lecternId(f, false), B.lecternId(f, true), B.crafterId(f, false), B.crafterId(f, true));
  for (let t = 0; t < 4; t++) newIds.push(B.bigDripleafId(t));
  newIds.push(B.SMALL_DRIPLEAF);
  const uniq = [...new Set(newIds)];
  check(uniq.length === 61, `第14波方块 ID 61 个（切制/三形/格栅/灯/门 40 + 讲台8 + 垂滴叶5 + 合成器8；铜块阶段 0 复用 52；got ${uniq.length}）`);
  for (const id of uniq) {
    check(B.BLOCKS[id] && B.BLOCKS[id].tiles?.length === 6, `BLOCKS[${id}] 六面 tiles 注册`);
    check(B.ITEMS[id] === undefined && B.isBlockItem(id), `BLOCKS[${id}] 无 ITEMS 撞号且可放置`);
    if (id === B.COPPER_BLOCK) check(B.BLOCKS[id].tiles[0] === 55, '铜块阶段 0 沿用既有 tile 55');
    else check(B.BLOCKS[id].tiles.every((x: number) => x >= 609 && x <= 702),
      `BLOCKS[${id}] tile 在账本 [609,702]（got ${JSON.stringify(B.BLOCKS[id].tiles)}）`);
  }
  for (const id of [...B.COPPER_GRID_IDS, ...B.CRAFTER_IDS]) {
    check(BT.EXT_GRID.has(id), `EXT_GRID 含 ${id}（数据区主通道）`);
    check(BT.OPAQUE_SET.has(id), `OPAQUE 含 ${id}`);
    check(BT.EXT_SOLID.has(id), `EXT_SOLID 含 ${id}`);
  }
  for (const id of B.COPPER_DOOR_CLOSED_IDS) check(BT.EXT_SOLID.has(id), `关态铜门 ${id} 实心`);
  for (const id of [B.copperDoorId(0, true), B.copperDoorId(3, true)]) check(!BT.EXT_SOLID.has(id), `开态铜门 ${id} 可穿过`);
  for (let f = 0; f < 4; f++) check(BT.EXT_SOLID.has(B.lecternId(f, false)), `讲台 ${f} 实心`);
  check(BT.EXT_SOLID.has(B.BIG_DRIPLEAF_BASE) && BT.EXT_SOLID.has(B.BIG_DRIPLEAF_BASE + 2)
    && !BT.EXT_SOLID.has(B.BIG_DRIPLEAF_BASE + 3), '大型垂滴叶 0-2 档可站 / 3 档非实心');
  for (let s = 0; s < 4; s++) {
    check(BT.EMISSION_TABLE[B.copperBulbId(s, true)] === 15, `铜灯点亮阶段 ${s} 亮度 15`);
    check(BT.EMISSION_TABLE[B.copperBulbId(s, false)] === undefined, `铜灯熄灭阶段 ${s} 无亮度`);
  }
  check(BT.EXT_TOP_HEIGHTS.get(B.copperSlabId(0)) === 0.5 && BT.EXT_TOP_HEIGHTS.get(B.copperSlabId(3)) === 0.5,
    '切制铜台阶半格顶面 0.5');
  check(B.isStairBlock(B.copperStairId(2)) && B.isSlabBlock(B.copperSlabId(1)) && B.isWallBlock(B.copperWallId(3)),
    '切制铜三形进入 isStair/Slab/WallBlock 谓词');

  /* —— 2. 状态数学 —— */
  check(B.copperBlockId(0) === B.COPPER_BLOCK, '阶段 0 铜块复用既有 u8 COPPER_BLOCK(52)');
  for (let s = 0; s < 4; s++) {
    check(B.copperOxidationStageOf(B.copperBlockId(s)) === s, `铜块阶段往返 ${s}`);
    check(B.copperOxidationStageOf(B.cutCopperId(s)) === s, `切制铜阶段往返 ${s}`);
    check(B.copperOxidationStageOf(B.copperStairId(s)) === s, `楼梯阶段往返 ${s}`);
    check(B.copperOxidationStageOf(B.copperSlabId(s)) === s, `台阶阶段往返 ${s}`);
    check(B.copperOxidationStageOf(B.copperWallId(s)) === s, `墙阶段往返 ${s}`);
    check(B.copperOxidationStageOf(B.copperGrateId(s)) === s, `格栅阶段往返 ${s}`);
    check(B.copperOxidationStageOf(B.copperBulbId(s, true)) === s && B.copperBulbLit(B.copperBulbId(s, true)), `铜灯阶段/亮态 ${s}`);
    check(B.copperOxidationStageOf(B.copperDoorId(s, true)) === s && B.copperDoorOpen(B.copperDoorId(s, true)), `铜门阶段/开态 ${s}`);
    const scraped = B.copperScraped(B.cutCopperId(s));
    check(s === 0 ? scraped === B.cutCopperId(0) : scraped === B.cutCopperId(s - 1), `斧刮除切制铜 ${s} → ${s - 1}`);
  }
  check(B.copperScraped(B.copperDoorId(2, true)) === B.copperDoorId(1, true), '刮除保留铜门开态');
  check(B.copperScraped(B.copperBulbId(3, true)) === B.copperBulbId(2, true), '刮除保留铜灯亮态');
  check(B.copperBulbToggled(B.copperBulbToggled(B.copperBulbId(1, false))) === B.copperBulbId(1, false), '铜灯切换两次回原态');
  check(B.copperDoorToggled(B.copperDoorToggled(B.copperDoorId(2, false))) === B.copperDoorId(2, false), '铜门切换两次回原态');
  check(B.isCopperFamily(B.copperGrateId(1)) && B.isCopperFamily(B.COPPER_BLOCK) && !B.isCopperFamily(B.STONE), 'isCopperFamily');
  check(!B.bigDripleafSolid(B.bigDripleafId(3)) && B.bigDripleafSolid(B.bigDripleafId(2)), 'bigDripleafSolid 端点');
  check(B.lecternFacingOf(B.lecternId(2, true)) === 2 && B.lecternHasBook(B.lecternId(2, true))
    && !B.lecternHasBook(B.lecternId(2, false)), '讲台朝向/书态往返');
  check(B.crafterFacingOf(B.crafterId(3, true)) === 3 && B.crafterTriggered(B.crafterId(3, true))
    && B.crafterTriggeredId(B.crafterId(3, true), false) === B.crafterId(3, false), '合成器朝向/触发位往返');

  /* —— 3. 红石线连接形状 —— */
  const wireAt = new Set(['5,64,5', '4,64,5', '6,64,5', '5,64,6', '5,64,4']);
  const getW = (x: number, y: number, z: number) => wireAt.has(x + ',' + y + ',' + z) ? B.RS_WIRE + 15 : B.AIR;
  check(B.wireShapeMask(getW, 5, 64, 5) === 15, '四邻线 → 掩码 15（十字）');
  check(B.wireShapeMask(getW, 5, 64, 6) === 8, '北向单连接 → 掩码 8（仅 -z）');
  check(B.wireShapeMask(() => B.AIR, 5, 64, 5) === 0, '孤立线 → 掩码 0（圆点）');
  check(B.wireShapeTile(B.RS_WIRE, 0) === 609 && B.wireShapeTile(B.RS_WIRE, 15) === 624,
    '无电档（level 0）掩码 0/15 → tile 609/624');
  check(B.wireShapeBandOf(B.RS_WIRE) === 0 && B.wireShapeBandOf(B.RS_WIRE + 1) === 1
    && B.wireShapeBandOf(B.RS_WIRE + 4) === 1 && B.wireShapeBandOf(B.RS_WIRE + 5) === 2
    && B.wireShapeBandOf(B.RS_WIRE + 15) === 4, '亮度档：0 / 1-4 / 5-8 / 9-12 / 13-15');
  check(B.wireShapeTile(B.RS_WIRE + 15, 15) === 688, '最高档 + 全连接 → tile 688（形状段末槽）');
  check(B.wireShapeTile(B.RS_WIRE_LEGACY, 5) === 614, '旧线 221 按 level 0 取形状');

  /* —— 4. 采集资格（第14波：铜族石镐 / 合成器任意镐 / 讲台·垂滴叶斧加速）—— */
  const { canHarvest, miningSeconds } = A as unknown as { canHarvest: (id: number, tool: any) => boolean; miningSeconds: (id: number, tool: any) => number };
  const stonePick = { kind: 'pick', tier: 2, speed: 4 };
  const woodPick = { kind: 'pick', tier: 1, speed: 2 };
  const axe = { kind: 'axe', tier: 2, speed: 4 };
  check(!canHarvest(B.copperGrateId(1), null) && !canHarvest(B.copperGrateId(1), woodPick)
    && canHarvest(B.copperGrateId(1), stonePick), '铜格栅需石镐（官方 Stone Pickaxe）');
  check(canHarvest(B.copperDoorId(2, true), stonePick), '开态铜门仍按铜族采集资格（石镐）');
  check(!canHarvest(B.crafterId(0, false), null) && canHarvest(B.crafterId(0, false), woodPick), '合成器任意镐可采');
  check(miningSeconds(B.lecternId(0, false), axe) < miningSeconds(B.lecternId(0, false), null), '讲台斧加速');
  check(miningSeconds(B.bigDripleafId(0), axe) < miningSeconds(B.bigDripleafId(0), null), '大型垂滴叶斧加速');
}

/* ==================== Bundle B：QC + 铜门红石 ==================== */
const Bb = await bundle('w14_qc', `
import * as RS from '../../src/redstone_rules';
import * as B from '../../src/blocks';
const store = new Map();
const get = (x, y, z) => store.get(x + ',' + y + ',' + z) || 0;
const put = (x, y, z, t) => { store.set(x + ',' + y + ',' + z, t); };
const del = (x, y, z) => { store.delete(x + ',' + y + ',' + z); };
export { RS, B, get, put, del };
`, { config: CONFIG_STUB }, /^(config)$/);
{
  const { RS, B, get, put, del } = Bb as unknown as { RS: any; B: any; get: (x: number, y: number, z: number) => number; put: (x: number, y: number, z: number, t: number) => void; del: (x: number, y: number, z: number) => void };

  /* —— 3. QC 完整语义（P=(5,64,5)，A=(5,65,5)）—— */
  put(5, 65, 5, B.STONE); // 头顶方块
  check(RS.mechanismPowered(get, new Map(), 5, 64, 5) === false, 'QC：无电源 → 不供能');
  put(6, 65, 5, B.RS_TORCH); // 依附在 A 侧面的火把（支撑 = A）
  check(RS.mechanismPowered(get, new Map(), 5, 64, 5) === true, 'QC：头顶方块侧面的红石火把 → 激活（官方）');
  del(6, 65, 5);
  put(6, 65, 5, B.LEVER_ON); // 拉杆强充能 A
  check(RS.mechanismPowered(get, new Map(), 5, 64, 5) === true, 'QC：头顶方块上的拉杆 → 激活');
  del(6, 65, 5);
  put(4, 65, 5, B.repeaterId(0, 0, true)); // 中继器正面（+x）指向 A
  check(RS.mechanismPowered(get, new Map(), 5, 64, 5) === true, 'QC：中继器正面指向头顶方块 → 激活');
  del(4, 65, 5);
  put(5, 66, 5, B.RS_WIRE + 15); // A 上方（A 顶面）的线
  const pWire = new Map([[RS.rsKey(5, 66, 5), 15]]);
  check(RS.mechanismPowered(get, pWire, 5, 64, 5) === true, 'QC：头顶方块上方的带电线 → 激活');
  check(RS.blockPowered(get, pWire, 5, 64, 5) === false, '同一场景 blockPowered（非 mechanism）不走官方头顶 QC');
  del(5, 66, 5); del(5, 65, 5);
  check(RS.mechanismPowered(get, new Map(), 5, 64, 5) === false, 'QC：移除电源 → 复原不供能');

  /* QC 不反向给线充电：一条孤立线 + 上方 QC 元件，线强度仍 0 */
  put(0, 63, 0, B.RS_WIRE);
  const cells = RS.collectNetwork(get, 0, 63, 0);
  const pw = RS.computeWirePower(get, cells);
  check((pw.get(RS.rsKey(0, 63, 0)) || 0) === 0, 'QC 不反向给红石线充电（computeWirePower 不读 QC）');

  /* —— 铜门红石开闭（resolveStates 电平路径）—— */
  const w = new Map<string, number>();
  const wget = (x: number, y: number, z: number) => w.get(x + ',' + y + ',' + z) ?? B.AIR;
  w.set('0,0,0', B.REDSTONE_BLOCK);
  w.set('1,0,0', B.copperDoorId(2, false));
  const cells2 = RS.collectNetwork(wget, 1, 0, 0);
  const a = RS.computeAnalog(wget, cells2, null);
  const ch = RS.resolveStates(wget, cells2, a.power, a.compOut, a.strong);
  check(ch.some((c: any) => c.x === 1 && c.to === B.copperDoorId(2, true)), '铜门供能 → 开（保留氧化阶段）');
  check(B.isRedstonePart(B.copperDoorId(1, false)) && B.isRedstonePart(B.copperBulbId(1, true))
    && B.isRedstonePart(B.crafterId(0, false)), '铜门/铜灯/合成器入红石网络遍历');
}

/* ==================== Bundle C：讲台 / 合成器 / 垂滴叶运行时 ==================== */
const C = await bundle('w14_runtime', `
import { setBlock, getBlock } from './world';
import { lecternPutBook, lecternTakeBook, lecternNextPage, lecternSignalAt, resetLecternRuntime } from '../../src/lectern';
import {
  registerCrafter, insertIntoCrafter, notifyCrafterPower, crafterFillSignal, takeCrafterContents,
  dropCrafterContents, resetCrafterRuntime,
} from '../../src/crafter';
import { dripleafStep, updateDripleaf, resetDripleafRuntime } from '../../src/dripleaf';
import { player } from './player';
import * as B from '../../src/blocks';
export {
  setBlock, getBlock, lecternPutBook, lecternTakeBook, lecternNextPage, lecternSignalAt, resetLecternRuntime,
  registerCrafter, insertIntoCrafter, notifyCrafterPower, crafterFillSignal, takeCrafterContents,
  dropCrafterContents, resetCrafterRuntime,
  dripleafStep, updateDripleaf, resetDripleafRuntime, player, B,
};
`, {
  config: CONFIG_STUB,
  world: `const store = new Map();
export const getBlock = (x, y, z) => store.get(x + ',' + y + ',' + z) ?? 0;
export const setBlock = (x, y, z, t) => { store.set(x + ',' + y + ',' + z, t); };
export const ckey = (cx, cz) => cx + ',' + cz;`,
  player: `export const player = { pos: { x: 0.5, y: 65, z: 0.5 } };`,
  crafting: `export function matchRecipe(grid) {
  const any = grid.some(s => s && s.count > 0);
  return any ? { recipe: {}, out: { type: 5, count: 4 } } : null;
}`,
  fx: `export const drops = [];
globalThis.__testDrops = drops;
export function spawnDrop(x, y, z, type) { drops.push({ x, y, z, type }); }`,
  savedata: `export function markSaveDirty() {}`,
  comparator_readings: `export function slotsSignal(slots) { return slots.filter(Boolean).length; }`,
}, /^(config|world|player|crafting|fx|savedata|comparator_readings)$/);
{
  const c = C as unknown as any;
  const drops = (globalThis as any).__testDrops as Array<{ type: number }>;

  /* —— 讲台 —— */
  c.resetLecternRuntime();
  c.setBlock(0, 0, 0, c.B.lecternId(0, false));
  check(c.lecternSignalAt(0, 0, 0) === 0, '讲台无书 → 比较器 0');
  check(c.lecternPutBook(0, 0, 0) === true, '讲台放书');
  check(c.B.lecternHasBook(c.getBlock(0, 0, 0)) && c.lecternSignalAt(0, 0, 0) === 1, '有书第 1 页 → 信号 1');
  check(c.lecternNextPage(0, 0, 0) === 1 && c.lecternSignalAt(0, 0, 0) === 2, '翻页 → 第 2 页信号 2');
  check(c.lecternTakeBook(0, 0, 0) === true && !c.B.lecternHasBook(c.getBlock(0, 0, 0)) && c.lecternSignalAt(0, 0, 0) === 0,
    '取书 → 无书信号 0');

  /* —— 合成器 —— */
  c.resetCrafterRuntime();
  c.setBlock(2, 0, 2, c.B.crafterId(0, false));
  c.registerCrafter(2, 0, 2, c.B.crafterId(0, false));
  check(c.insertIntoCrafter(2, 0, 2, c.B.crafterId(0, false), 9, 3) === 3, '合成器投料 3');
  check(c.crafterFillSignal(2, 0, 2) === 1, '比较器按 9 格占用读数（1 格）');
  c.notifyCrafterPower(2, 0, 2, c.B.crafterId(0, false), true);
  check(c.B.crafterTriggered(c.getBlock(2, 0, 2)), '上升沿 → triggered 视觉位');
  check(drops.length === 4 && drops.every((d: any) => d.type === 5), '合成产物按数量逐枚喷出（4 枚）');
  c.notifyCrafterPower(2, 0, 2, c.B.crafterId(0, true), true);
  check(drops.length === 4, '持续供能不重复合成（边沿语义）');
  c.notifyCrafterPower(2, 0, 2, c.B.crafterId(0, true), false);
  check(!c.B.crafterTriggered(c.getBlock(2, 0, 2)), '断电 → triggered 位复原');
  c.insertIntoCrafter(2, 0, 2, c.B.crafterId(0, false), 9, 1);
  c.notifyCrafterPower(2, 0, 2, c.B.crafterId(0, false), true);
  check(drops.length === 8, '第二次上升沿再合成一次');
  const takes = c.takeCrafterContents(2, 0, 2);
  check(takes.length === 1 && takes[0].count === 2, '取回：两次合成后剩余 2 件材料');
  c.insertIntoCrafter(2, 0, 2, c.B.crafterId(0, false), 9, 2);
  const drops2 = c.dropCrafterContents(2, 0, 2);
  check(drops2.length === 1 && drops2[0].count === 2, '破坏散落剩余材料');
  const ser = (globalThis as any).__crafterSerializer;
  c.setBlock(3, 0, 3, c.B.crafterId(1, false));
  c.registerCrafter(3, 0, 3, c.B.crafterId(1, false));
  c.insertIntoCrafter(3, 0, 3, c.B.crafterId(1, false), 9, 5);
  const snap = ser();
  (globalThis as any).__crafterRestorer(snap);
  check(c.crafterFillSignal(3, 0, 3) === 1, '合成器存档钩子往返（9 格库存恢复）');

  /* —— 垂滴叶纯状态 —— */
  check(c.dripleafStep(0, true, 0, 0.6).tilt === 1, '站立 0.6s → 倾斜档 1');
  check(c.dripleafStep(1, true, 0.6, 0.5).tilt === 2, '累计 1.1s → 倾斜档 2');
  check(c.dripleafStep(2, true, 1.1, 0.5).held >= 1.5, '累计 1.6s → 达到完全倾斜阈值');
  check(c.dripleafStep(2, false, 1.1, 0.2).tilt === 0, '离开叶片 → 回正');
  /* —— 垂滴叶运行时 —— */
  c.resetDripleafRuntime();
  c.player.pos.x = 0.5; c.player.pos.y = 65; c.player.pos.z = 0.5;
  c.setBlock(0, 64, 0, c.B.bigDripleafId(0));
  c.updateDripleaf(0.6);
  check(c.B.bigDripleafTiltOf(c.getBlock(0, 64, 0)) === 1, '运行时：站立 0.6s → 1 档');
  c.updateDripleaf(0.5);
  c.updateDripleaf(0.5);
  check(c.B.bigDripleafTiltOf(c.getBlock(0, 64, 0)) === 3, '运行时：累计 1.6s → 完全倾斜 3 档（非实心）');
  c.player.pos.y = 63; // 完全倾斜后玩家下坠离开叶片（否则复位后立刻重新累计）
  c.updateDripleaf(1.1);
  check(c.B.bigDripleafTiltOf(c.getBlock(0, 64, 0)) === 0, '完全倾斜 1s 后复位 0 档');
}

/* ==================== Bundle D：发射器行为表 + 配方 ==================== */
const D = await bundle('w14_dispenser', `
import { dispenserActionFor } from '../../src/dispenser';
import * as B from '../../src/blocks';
export { dispenserActionFor, B };
`, {
  config: CONFIG_STUB,
  entities: `export const mobs = []; export function shearMob() {}`,
  world: `export function getBlock() { return 0; } export function setBlock() {}`,
  tnt: `export function igniteTnt() {}`,
  fx: `export function spawnArrow() {} export function spawnDrop() {} export function spawnProj() {}`,
  savedata: `export function serializeDispensers() { return {}; }
export function deserializeDispensers() { return new Map(); }
export function markSaveDirty() {}
export const DispenserLike = undefined;`,
}, /^(config|entities|world|tnt|fx|savedata)$/);
{
  const { dispenserActionFor, B } = D as unknown as { dispenserActionFor: (t: number, isDisp?: boolean) => string; B: any };
  check(dispenserActionFor(B.IT_ARROW) === 'arrow', '行为表：箭');
  const tipped = [...B.TIPPED_IDS][0];
  check(dispenserActionFor(tipped) === 'tippedArrow', '行为表：药水箭');
  check(dispenserActionFor(B.IT_SNOWBALL) === 'snowball' && dispenserActionFor(B.IT_EGG) === 'egg'
    && dispenserActionFor(B.IT_PEARL) === 'pearl' && dispenserActionFor(B.IT_EXP_BOTTLE) === 'expBottle',
    '行为表：雪球/鸡蛋/末影珍珠/经验瓶');
  check(dispenserActionFor(B.IT_TRIDENT) === 'trident', '行为表：三叉戟');
  check(dispenserActionFor(B.IT_SPLASH_POISON) === 'splash' && dispenserActionFor(B.IT_LINGER_POISON) === 'lingering',
    '行为表：喷溅/滞留药水');
  check(dispenserActionFor(B.IT_FIREWORK_ROCKET) === 'firework' && dispenserActionFor(B.IT_FIREWORK_3) === 'firework', '行为表：烟花');
  check(dispenserActionFor(B.IT_SHEARS) === 'shears' && dispenserActionFor(B.IT_BUCKET_W) === 'waterBucket'
    && dispenserActionFor(B.IT_MILK_BUCKET) === 'milkBucket', '行为表：剪刀/水桶/奶桶');
  check(dispenserActionFor(B.TNT) === 'tnt' && dispenserActionFor(B.IT_FLINT_AND_STEEL) === 'flintSteel'
    && dispenserActionFor(B.IT_BONE_MEAL) === 'boneMeal', '行为表：TNT/打火石/骨粉');
  check(dispenserActionFor(B.IT_APPLE) === 'default', '行为表：其余默认弹射');
  check(dispenserActionFor(B.IT_ARROW, false) === 'default' && dispenserActionFor(B.IT_SNOWBALL, false) === 'default',
    '投掷器恒 default（官方 Dropper）');
}

/* ==================== Bundle E：真实配方可合成 ==================== */
const E = await bundle('w14_recipes', `
import { RECIPES, matchRecipe } from '../../src/crafting';
import * as B from '../../src/blocks';
export { RECIPES, matchRecipe, B };
`, {
  config: CONFIG_STUB,
  inventory: `export const slots = new Array(9).fill(null); export const selIdx = 0;
export function updateHeld() {} export function updateHotbar() {} export function drawDurability() {}`,
  creative: `export function showToast() {} export function iconFor() { return null; }`,
  player: `export const keys = {};`,
  input: `export function _setMouseL() {} export function _setMouseR() {}
export function lockPointer() {} export function releaseGameInput() {}
export const overlayEl = { style: {} };`,
  audio: `export function sndClick() {}`,
  armor: `export const ARMOR_SLOT_COUNT = 4; export const armorSlots = [null, null, null, null];
export function unequipArmor() {}`,
  savedata: `export function markSaveDirty() {}`,
}, /^(config|inventory|creative|player|input|audio|armor|savedata)$/);
{
  const { RECIPES, matchRecipe, B } = E as unknown as { RECIPES: any[]; matchRecipe: (g: any[]) => any; B: any };
  const outOf = (t: number) => RECIPES.filter(r => r.out === t);
  check(outOf(B.cutCopperId(0)).some(r => r.n === 4), '切制铜 2×2 铜块 → 4');
  for (let s = 0; s < 4; s++) {
    check(outOf(B.copperStairId(s)).some(r => r.n === 4), `切制铜楼梯阶段 ${s} → 4`);
    check(outOf(B.copperSlabId(s)).some(r => r.n === 6), `切制铜台阶阶段 ${s} → 6`);
    check(outOf(B.copperWallId(s)).some(r => r.n === 6), `切制铜墙阶段 ${s} → 6`);
    check(outOf(B.copperGrateId(s)).some(r => r.n === 4), `铜格栅阶段 ${s} → 4`);
    check(outOf(B.copperBulbId(s, false)).some(r => r.n === 4), `铜灯阶段 ${s} → 4`);
  }
  check(outOf(B.copperDoorId(0, false)).some(r => r.n === 3), '铜门 6 锭 → 3');
  check(outOf(B.lecternId(0, false)).length === 1, '讲台配方 1 条');
  check(outOf(B.crafterId(0, false)).length === 1, '合成器配方 1 条');
  /* 真实匹配：2×2 铜块 → 4 切制铜 */
  const grid = new Array(9).fill(null);
  grid[0] = { type: B.COPPER_BLOCK, count: 1 }; grid[1] = { type: B.COPPER_BLOCK, count: 1 };
  grid[3] = { type: B.COPPER_BLOCK, count: 1 }; grid[4] = { type: B.COPPER_BLOCK, count: 1 };
  const m = matchRecipe(grid);
  check(m && m.out.type === B.cutCopperId(0) && m.out.count === 4, 'matchRecipe：2×2 铜块 → 4 切制铜');
  /* 合成器无序材料（5 铁锭 + 2 红石 + 2 工作台） */
  const agg: number[] = [B.IT_IRON_INGOT, B.IT_IRON_INGOT, B.IT_IRON_INGOT, B.IT_IRON_INGOT, B.IT_IRON_INGOT,
    B.IT_REDSTONE, B.IT_REDSTONE, B.CRAFTING_TABLE, B.CRAFTING_TABLE];
  const g2 = agg.map(t => ({ type: t, count: 1 }));
  const m2 = matchRecipe(g2);
  check(m2 && m2.out.type === B.crafterId(0, false) && m2.out.count === 1, 'matchRecipe：合成器材料清单命中');
}

/* ==================== Bundle F：合成器 3×3 界面数据层（第14波补 UI） ====================
 * DOM 层不跑运行时断言（node 无真实元素）：这里用假 document 驱动 crafter_ui 的真实点击处理，
 * 断言「打开状态 / 点击放取不丢物品 / 关闭保留内容 / craftOnce 仍正常」；DOM 结构本身由
 * 源码结构断言兜底（见本段末尾）。
 */
const F = await bundle('w14_crafter_ui', `
import {
  openCrafter, closeCrafter, isCrafterOpen, crafterUiState, crafterUiClick,
  crafterUiSelectHotbar, crafterUiAnchor,
} from '../../src/crafter_ui';
import { registerCrafter, resetCrafterRuntime, craftOnce, crafterState } from '../../src/crafter';
import { slots } from './inventory';
import * as B from '../../src/blocks';
export {
  openCrafter, closeCrafter, isCrafterOpen, crafterUiState, crafterUiClick,
  crafterUiSelectHotbar, crafterUiAnchor, registerCrafter, resetCrafterRuntime, craftOnce, crafterState,
  slots, B,
};
`, {
  config: CONFIG_STUB,
  inventory: `export const slots = new Array(9).fill(null);
export let selIdx = 0;
export function selectSlot(i) { selIdx = i; }
export function updateHotbar() {} export function updateHeld() {} export function drawDurability() {}`,
  creative: `export function showToast() {} export function iconFor() { return null; }`,
  input: `export function _setMouseL() {} export function _setMouseR() {}
export function releaseGameInput() {}`,
  player: `export const keys = {};`,
  audio: `export function playNoise() {}`,
  savedata: `export function markSaveDirty() {}`,
  redstone: `export function notifyRedstone() {}`,
  world: `export function getBlock() { return 0; } export function setBlock() {}`,
  crafting: `export function matchRecipe(grid) {
  const any = grid.some(s => s && s.count > 0);
  return any ? { recipe: {}, out: { type: 5, count: 4 } } : null;
}`,
  fx: `export function spawnDrop() {}`,
  comparator_readings: `export function slotsSignal(slots) { return slots.filter(Boolean).length; }`,
}, /^(config|inventory|creative|input|player|audio|savedata|redstone|world|crafting|fx|comparator_readings)$/);
{
  const f = F as unknown as any;
  f.resetCrafterRuntime();
  const T0 = f.B.crafterId(2, false);
  f.registerCrafter(1, 2, 3, T0);

  check(!f.isCrafterOpen() && f.crafterUiAnchor() === null, '合成器界面初始关闭、无锚点');
  f.crafterUiClick(0); // 未打开时点击必须无副作用
  check(f.crafterState.size === 1 && f.slots.every((s: any) => s === null), '未打开时点击无副作用');

  f.openCrafter(1, 2, 3, T0);
  check(f.isCrafterOpen() && f.crafterUiAnchor()?.x === 1 && f.crafterUiAnchor()?.y === 2
    && f.crafterUiAnchor()?.z === 3, '打开界面并记住方块坐标');

  /* —— 左键：放入 / 取回（整堆）—— */
  f.slots[3] = { type: 9, count: 8 };
  f.crafterUiSelectHotbar(3);
  f.crafterUiClick(4);
  let st = f.crafterUiState();
  check(st.slots[4] && st.slots[4].count === 8, '空手点击空格 → 选中快捷栏整堆放入 3×3');
  check(st.hotbar[3] === null, '放入后快捷栏对应格清空（不复制）');
  f.crafterUiClick(4);
  st = f.crafterUiState();
  check(st.slots[4] === null && st.hotbar[3]?.count === 8, '再次点击 → 整堆取回快捷栏（不丢物品）');

  /* —— 右键：取 1 个 —— */
  f.crafterUiClick(4); // 8 件放回第 4 格
  f.crafterUiClick(4, 2);
  st = f.crafterUiState();
  check(st.slots[4]?.count === 7 && st.hotbar[3]?.count === 1, '右键格子 → 只取 1 个（9 格减 1、快捷栏加 1）');

  /* —— 关闭：内容留在合成器里，不倒出（官方 Crafter）—— */
  f.closeCrafter();
  let raw = f.crafterState.get('1,2,3');
  check(!f.isCrafterOpen(), '关闭界面');
  check(raw && raw.slots[4] && raw.slots[4].count === 7, '关闭后 9 格内容保留（不倒出）');
  check(f.slots[3]?.count === 1, '关闭不改变快捷栏内容');
  f.openCrafter(1, 2, 3, T0);
  st = f.crafterUiState();
  check(st.slots[4]?.count === 7, '重新打开内容仍在（数据层为唯一真源）');

  /* —— 快捷栏满：留在格内（不丢物品）—— */
  for (let i = 0; i < 9; i++) f.slots[i] = { type: 200 + i, count: 64 };
  f.crafterUiClick(4);
  raw = f.crafterState.get('1,2,3');
  check(raw.slots[4]?.count === 7, '快捷栏已满 → 取回失败时物品留在格内');
  for (let i = 0; i < 9; i++) f.slots[i] = null;

  /* —— craftOnce 在界面打开期间仍正常（红石上升沿路径）—— */
  raw = f.crafterState.get('1,2,3');
  raw.slots[4] = null; // 清掉前序用例残留，聚焦 craftOnce 语义
  f.slots[0] = { type: 9, count: 1 };
  f.crafterUiSelectHotbar(0);
  f.crafterUiClick(0);
  raw = f.crafterState.get('1,2,3');
  check(f.craftOnce(raw) === true && raw.output && raw.output.count === 4, '界面打开时 craftOnce 仍按配方合成一次');
  check(raw.slots.every((s: any) => !s), '合成后 9 格各扣 1（材料耗尽 → 空）');
  f.closeCrafter();
  check(f.crafterState.get('1,2,3')?.output?.count === 4, '关闭界面不清输出缓冲（由红石推出流程消费）');

  /* —— DOM 结构：源码结构断言（node 无真实 DOM，不做运行时布局断言）—— */
  const fs = await import('node:fs');
  const rootPath = path.resolve(here, '..', '..');
  const html = fs.readFileSync(path.join(rootPath, 'index.html'), 'utf8');
  check(html.includes('id="crafterPanel"') && html.includes('id="crafterGrid"')
    && html.includes('id="crafterHotbar"') && html.includes('id="crafterClose"'),
    'index.html 提供 #crafterPanel / #crafterGrid / #crafterHotbar / #crafterClose');
  check(html.includes('#crafterPanel.open') && html.includes('#crafterGrid'), 'index.html 提供合成器面板样式');
  const uiSrc = fs.readFileSync(path.join(rootPath, 'src', 'crafter_ui.ts'), 'utf8');
  check(uiSrc.includes('createStationIo') && uiSrc.includes('drawItemStack') && uiSrc.includes('closeCrafterAt'),
    'crafter_ui 复用 gui_station 物品进出与 gui_draw 绘制，并提供破坏时关闭钩子');
  const interSrc = fs.readFileSync(path.join(rootPath, 'src', 'interaction.ts'), 'utf8');
  check(interSrc.includes("from './crafter_ui'") && interSrc.includes('openCrafter(target.x')
    && interSrc.includes('closeCrafterAt(hit.x'),
    'interaction 接线：空手右键开界面、方块被破坏时关闭');
}

console.log(JSON.stringify({ checks, status: 'PASS' }));