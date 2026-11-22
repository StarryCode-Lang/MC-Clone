/* 契约测试：第13波 红石基础件补齐（node 直跑：node test/contracts/wave13_redstone_base.ts）
 *
 * 覆盖（官方依据 minecraft.wiki /w/Trapdoor /w/Fence /w/Fence_Gate /w/Redstone_Torch /
 * /w/Activator_Rail /w/Bell /w/Lightning_Rod /w/Redstone_Comparator /w/Note_Block）：
 *   1. ext 号段 1900-1942 注册：活板门 3×6 态、栅栏/下界砖栅栏/栅栏门、钟、避雷针关/开、
 *      激活铁轨 4 态、红石火把墙面 8 态；无 ITEMS 撞号；tiles 600-608 账本内。
 *   2. 状态数学往返：trapdoorBaseOf/open/closed/powered、栅栏门、墙面火把面/通断、铁轨轴向。
 *   3. 红石语义：墙面火把经依附方块入网 + 反相；活板门/栅栏门供能开闭；
 *      充能/激活铁轨通断落态；钟入网；避雷针 ON=电源 15。
 *   4. 比较器读数扩展：漏斗 5 格容量、唱片机 1、展示框旋转档 1-8。
 *   5. 音符盒 16 种乐器映射（官方 instrument id 全表）。
 *   6. 避雷针登记/最近点/0.4s 信号到期关断。
 *
 * 运行方式同 redstone7.ts：rolldown 打包 + 浏览器全局 shim（config.ts 顶层读 location）。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'wave13_entry.ts');
writeFileSync(entryPath, `
export * as B from '../../src/blocks';
export * as BT from '../../src/blocktables';
export * as RS from '../../src/redstone_rules';
export * as RR from '../../src/rail_rules';
export * as CR from '../../src/comparator_readings';
export * as NI from '../../src/note_instruments';
export * as LR from '../../src/lightning_rod';
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({ input: { wave13: entryPath }, platform: 'node' });
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'wave13.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); } catch { /* safe-delete */ }

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

const { B, BT, RS, RR, CR, NI, LR } = M;

/* ===== 1. 注册表 / 号段 / 图集 ===== */
check(B.TRAPDOOR_WOOD_BASE === 1900 && B.TRAPDOOR_IRON_BASE === 1908 && B.TRAPDOOR_COPPER_BASE === 1916,
  `活板门三段 1900/1908/1916（got ${B.TRAPDOOR_WOOD_BASE}/${B.TRAPDOOR_IRON_BASE}/${B.TRAPDOOR_COPPER_BASE}）`);
check(B.OAK_FENCE === 1924 && B.NETHER_BRICK_FENCE === 1925 && B.FENCE_GATE === 1926 && B.FENCE_GATE_OPEN === 1927,
  '栅栏/下界砖栅栏/栅栏门号段 1924-1927');
check(B.BELL === 1928 && B.LIGHTNING_ROD === 1929 && B.LIGHTNING_ROD_ON === 1930, '钟/避雷针 1928-1930');
check(B.ARAIL_X_OFF === 1931 && B.ARAIL_Z_ON === 1934, '激活铁轨 1931-1934');
check(B.RS_TORCH_WALL_BASE === 1935 && B.RS_TORCH_WALL_END === 1942, '红石火把墙面 1935-1942');
const newIds = [
  ...Array.from({ length: 6 }, (_, i) => B.TRAPDOOR_WOOD_BASE + i),
  ...Array.from({ length: 6 }, (_, i) => B.TRAPDOOR_IRON_BASE + i),
  ...Array.from({ length: 6 }, (_, i) => B.TRAPDOOR_COPPER_BASE + i),
  B.OAK_FENCE, B.NETHER_BRICK_FENCE, B.FENCE_GATE, B.FENCE_GATE_OPEN, B.BELL,
  B.LIGHTNING_ROD, B.LIGHTNING_ROD_ON,
  B.ARAIL_X_OFF, B.ARAIL_X_ON, B.ARAIL_Z_OFF, B.ARAIL_Z_ON,
  ...Array.from({ length: 8 }, (_, i) => B.RS_TORCH_WALL_BASE + i),
];
for (const id of newIds) {
  check(B.BLOCKS[id] && B.BLOCKS[id].tiles?.length === 6, `BLOCKS[${id}] 六面 tiles 注册`);
  check(B.ITEMS[id] === undefined, `ITEMS[${id}] 无撞号（nameOf 优先 ITEMS）`);
  check(B.isBlockItem(id), `BLOCKS[${id}] 可作方块物品放置`);
  check(B.BLOCKS[id].tiles.every((t: number) => t >= 600 && t <= 608 || t === 120 || t === 121),
    `BLOCKS[${id}] tile 在账本段（新画 600-608 / 红石火把复用 120-121）`);
}
check(B.BLOCKS[B.BELL].tiles[0] === 605 && B.BLOCKS[B.ARAIL_X_OFF].tiles[0] === 608,
  '钟 tile 605 / 激活铁轨 tile 608（账本 [600,608]）');
check(B.BLOCKS[B.OAK_FENCE].en === 'Oak Fence' && B.BLOCKS[B.FENCE_GATE_OPEN].drop === B.FENCE_GATE,
  '英文名 + 开态栅栏门掉落关态本体');

/* ===== 2. 状态数学 ===== */
check(B.isTrapdoor(B.TRAPDOOR_WOOD_BASE) && !B.isTrapdoor(B.OAK_FENCE), 'isTrapdoor 族判定');
check(B.trapdoorBaseOf(B.TRAPDOOR_IRON_BASE + 5) === B.TRAPDOOR_IRON_BASE && B.trapdoorBaseOf(B.AIR) === -1,
  'trapdoorBaseOf 往返 / 非族 -1');
for (let dir = 0; dir < 4; dir++) {
  const open = B.trapdoorOpenId(B.TRAPDOOR_WOOD_BASE, dir);
  check(B.trapdoorOpen(open) && B.trapdoorOpenDir(open) === dir && B.trapdoorStateOf(open) === 2 + dir,
    `活板门开态 dir=${dir} 往返`);
  check(B.trapdoorClosedId(open) === B.TRAPDOOR_WOOD_BASE, `活板门开→关回下半格 dir=${dir}`);
}
check(B.trapdoorClosedId(B.TRAPDOOR_COPPER_BASE, true) === B.TRAPDOOR_COPPER_BASE + 1, '上半格关态');
check(B.trapdoorHandOpenable(B.TRAPDOOR_WOOD_BASE) && B.trapdoorHandOpenable(B.TRAPDOOR_COPPER_BASE)
  && !B.trapdoorHandOpenable(B.TRAPDOOR_IRON_BASE), '木/铜可手开、铁仅红石');
check(B.trapdoorPowered(B.TRAPDOOR_WOOD_BASE, true, 1) === B.TRAPDOOR_WOOD_BASE + 3, '供能 → 开（铰链 -x）');
check(B.trapdoorPowered(B.TRAPDOOR_WOOD_BASE + 3, false, 1) === B.TRAPDOOR_WOOD_BASE, '断电 → 关');
check(B.trapdoorHandToggle(B.TRAPDOOR_WOOD_BASE, 2) === B.TRAPDOOR_WOOD_BASE + 4, '手开按方向 +z');
check(B.isFence(B.OAK_FENCE) && B.isFence(B.NETHER_BRICK_FENCE) && !B.isFence(B.FENCE_GATE), 'isFence');
check(B.isFenceGate(B.FENCE_GATE) && B.isFenceGate(B.FENCE_GATE_OPEN), 'isFenceGate');
check(B.fenceGatePowered(B.FENCE_GATE, true) === B.FENCE_GATE_OPEN && B.fenceGatePowered(B.FENCE_GATE_OPEN, false) === B.FENCE_GATE,
  '栅栏门供能开 / 断电关');
check(B.fenceGateToggle(B.FENCE_GATE) === B.FENCE_GATE_OPEN && B.fenceGateToggle(B.FENCE_GATE_OPEN) === B.FENCE_GATE,
  '栅栏门手开往返');
for (const face of [2, 3, 4, 5]) {
  const on = B.rsTorchWallId(face, true), off = B.rsTorchWallId(face, false);
  check(B.isRsTorchWall(on) && B.rsTorchWallFace(on) === face && B.rsTorchWallOn(on), `墙面火把 face=${face} on`);
  check(B.rsTorchWallFace(off) === face && !B.rsTorchWallOn(off), `墙面火把 face=${face} off`);
  check(B.rsTorchOnOf(off) === on && B.rsTorchOffOf(on) === off, `墙面火把 face=${face} 通断互转`);
}
check(B.isRedstoneTorch(B.rsTorchWallId(2, true)) && B.rsTorchLit(B.RS_TORCH) && !B.rsTorchLit(B.RS_TORCH_OFF),
  'isRedstoneTorch/rsTorchLit 含墙面变体');
{
  const [sx, sy, sz] = B.torchSupportOf(B.rsTorchWallId(3, true), 5, 10, 7);
  check(sx === 4 && sy === 10 && sz === 7, '墙面火把 face=3 支撑在 -x');
  const [ux, uy, uz] = B.torchSupportOf(B.RS_TORCH, 5, 10, 7);
  check(ux === 5 && uy === 9 && uz === 7, '站立火把支撑在下方');
}
check(B.isArail(B.ARAIL_X_OFF) && B.isArail(B.ARAIL_Z_ON) && !B.isArail(B.PRAIL_X_OFF), 'isArail');
check(B.arailOn(B.ARAIL_X_ON) && !B.arailOn(B.ARAIL_X_OFF), 'arailOn');
check(B.isRailFamily(B.ARAIL_X_OFF) && B.isRailFamily(B.RAIL_X) && B.railAxisOf(B.ARAIL_Z_ON) === 1,
  'isRailFamily 两段判定 + 轴向');
check(B.prailPoweredOf(B.PRAIL_X_OFF, true) === B.PRAIL_X_ON && B.prailPoweredOf(B.PRAIL_Z_ON, false) === B.PRAIL_Z_OFF,
  '充能铁轨通断目标态');
check(B.prailPoweredOf(B.ARAIL_X_OFF, true) === B.ARAIL_X_OFF, 'prailPoweredOf 不改其它轨道');

/* ===== 3. 红石规则：墙面火把 / 活板门 / 栅栏门 / 铁轨 ===== */
function makeWorld() {
  const g = new Map<string, number>();
  const key = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
  return {
    set(x: number, y: number, z: number, t: number) { g.set(key(x, y, z), t); },
    get: (x: number, y: number, z: number) => g.get(key(x, y, z)) ?? B.AIR,
  };
}
{
  // 拉杆（开）→ 石头支撑 → 墙面红石火把：网络应经支撑方块把火把纳入并反相熄灭
  const w = makeWorld();
  w.set(0, 0, 0, B.STONE);
  w.set(1, 0, 0, B.rsTorchWallId(3, true));
  w.set(0, 1, 0, B.LEVER_ON);
  const cells = RS.collectNetwork(w.get, 0, 1, 0);
  check(cells.some((c: any) => c.x === 1 && c.y === 0 && c.z === 0), '墙面火把经依附方块入网');
  const { power, compOut, strong } = RS.computeAnalog(w.get, cells, null);
  const changes = RS.resolveStates(w.get, cells, power, compOut, strong);
  check(changes.some((c: any) => c.x === 1 && c.y === 0 && c.z === 0 && c.to === B.rsTorchWallId(3, false)),
    '支撑被供能 → 墙面火把熄灭');
  w.set(0, 1, 0, B.LEVER);
  w.set(1, 0, 0, B.rsTorchWallId(3, false)); // 先落熄灭态再验证重新点亮
  const cells2 = RS.collectNetwork(w.get, 0, 1, 0);
  const a2 = RS.computeAnalog(w.get, cells2, null);
  const ch2 = RS.resolveStates(w.get, cells2, a2.power, a2.compOut, a2.strong);
  check(ch2.some((c: any) => c.x === 1 && c.y === 0 && c.z === 0 && c.to === B.rsTorchWallId(3, true)),
    '断电 → 墙面火把重新点亮');
}
{
  const w = makeWorld();
  w.set(0, 0, 0, B.REDSTONE_BLOCK);
  w.set(1, 0, 0, B.TRAPDOOR_WOOD_BASE);
  const cells = RS.collectNetwork(w.get, 1, 0, 0);
  const a = RS.computeAnalog(w.get, cells, null);
  const ch = RS.resolveStates(w.get, cells, a.power, a.compOut, a.strong);
  check(ch.some((c: any) => c.x === 1 && c.to === B.TRAPDOOR_WOOD_BASE + 3), '木活板门供能 → 开（铰链 -x）');
}
{
  const w = makeWorld();
  w.set(0, 0, 0, B.REDSTONE_BLOCK);
  w.set(1, 0, 0, B.FENCE_GATE);
  const cells = RS.collectNetwork(w.get, 1, 0, 0);
  const a = RS.computeAnalog(w.get, cells, null);
  const ch = RS.resolveStates(w.get, cells, a.power, a.compOut, a.strong);
  check(ch.some((c: any) => c.x === 1 && c.to === B.FENCE_GATE_OPEN), '栅栏门供能 → 开');
}
{
  const w = makeWorld();
  w.set(0, 0, 0, B.REDSTONE_BLOCK);
  w.set(1, 0, 0, B.ARAIL_X_OFF);
  const cells = RS.collectNetwork(w.get, 1, 0, 0);
  const a = RS.computeAnalog(w.get, cells, null);
  const ch = RS.resolveStates(w.get, cells, a.power, a.compOut, a.strong);
  check(ch.some((c: any) => c.x === 1 && c.to === B.ARAIL_X_ON), '激活铁轨供能 → ON');
}
{
  const w = makeWorld();
  w.set(0, 0, 0, B.REDSTONE_BLOCK);
  w.set(1, 0, 0, B.PRAIL_Z_OFF);
  const cells = RS.collectNetwork(w.get, 1, 0, 0);
  const a = RS.computeAnalog(w.get, cells, null);
  const ch = RS.resolveStates(w.get, cells, a.power, a.compOut, a.strong);
  check(ch.some((c: any) => c.x === 1 && c.to === B.PRAIL_Z_ON), '充能铁轨供能 → ON（R87 运行时补全）');
}
check(B.isRedstonePart(B.BELL) && B.isRedstonePart(B.TRAPDOOR_IRON_BASE) && B.isRedstonePart(B.FENCE_GATE),
  '钟/活板门/栅栏门入红石网络遍历');
check(B.rsSourcePower(B.LIGHTNING_ROD_ON) === 15 && B.rsSourcePower(B.LIGHTNING_ROD) === 0,
  '避雷针 ON=15 / OFF=0');
check(BT.EMISSION_TABLE[B.rsTorchWallId(2, true)] === 7 && BT.EMISSION_TABLE[B.rsTorchWallId(2, false)] === undefined,
  '墙面火把点亮态亮度 7（熄灭段不入表）');
check(BT.EXT_SOLID.has(B.OAK_FENCE) && BT.EXT_SOLID.has(B.FENCE_GATE) && BT.EXT_SOLID.has(B.BELL)
  && BT.EXT_SOLID.has(B.TRAPDOOR_WOOD_BASE) && !BT.EXT_SOLID.has(B.TRAPDOOR_WOOD_BASE + 2),
  'EXT_SOLID：栅栏/关态门/钟/关态活板门实心，开态可穿过');
check(BT.EXT_TOP_HEIGHTS.get(B.OAK_FENCE) === 1.5 && BT.EXT_TOP_HEIGHTS.get(B.TRAPDOOR_IRON_BASE) === 3 / 16,
  'EXT_TOP_HEIGHTS：栅栏 1.5 / 关态活板门 3/16');

/* ===== 4. 比较器读数扩展 ===== */
check(CR.fillSignal(0, 5) === 0 && CR.fillSignal(5, 5) === 15, 'fillSignal 空 0 / 满 15');
check(CR.fillSignal(1, 5) === 3, `漏斗 1/5 占用 → floor(1+0.2*14)=3（got ${CR.fillSignal(1, 5)}）`);
{
  const full = Array.from({ length: 5 }, () => ({ type: 1, count: 64 }));
  check(CR.slotsSignal(full, () => 64) === 15, '漏斗 5 满格 → 15');
  const one = [{ type: 1, count: 64 }, null, null, null, null];
  check(CR.slotsSignal(one, () => 64) === 3, '漏斗 1 满格 + 4 空 → 3');
  check(CR.slotsSignal([], () => 64) === 0, '未登记漏斗（空数组）→ 0');
}
check(CR.frameSignal(0, 3) === 0, '空展示框 → 0');
for (let rot = 0; rot < 8; rot++) check(CR.frameSignal(1, rot) === rot + 1, `展示框旋转 ${rot} → ${rot + 1}`);
check(CR.JUKEBOX_PLAYING_SIGNAL === 1, '唱片机播放中信号 1');

/* ===== 5. 音符盒 16 乐器 ===== */
check(NI.NOTE_INSTRUMENT_IDS.length === 16 && new Set(NI.NOTE_INSTRUMENT_IDS).size === 16, '16 种官方乐器 id 唯一');
const expect: Array<[number, string]> = [
  [B.LOG, 'bass'], [B.PLANKS, 'bass'], [B.STONE, 'basedrum'], [B.COBBLE, 'basedrum'],
  [B.SAND, 'snare'], [B.GRAVEL, 'snare'], [B.GLASS, 'hat'], [B.GOLD_BLOCK, 'bell'],
  [B.IRON_BLOCK, 'iron_xylophone'], [B.ICE, 'chime'], [B.WOOL_WHITE, 'guitar'],
  [B.BONE_BLOCK, 'xylophone'], [B.SOUL_SAND, 'cow_bell'], [B.PUMPKIN, 'didgeridoo'],
  [B.EMERALD_BLOCK, 'bit'], [B.HAY_BLOCK, 'banjo'], [B.GLOWSTONE, 'pling'], [B.BRICKS, 'flute'],
];
for (const [t, id] of expect) check(NI.instrumentForBlock(t).id === id, `乐器 ${id}（方块 ${t}）`);
check(NI.instrumentForBlock(B.AIR).id === 'harp' && NI.instrumentForBlock(undefined).id === 'harp',
  '默认/空气 → 竖琴');

/* ===== 6. 避雷针登记 / 最近点 / 0.4s 信号 ===== */
LR.resetLightningRodRuntime();
LR.noteLightningRod(0, 0, 0, B.LIGHTNING_ROD);
LR.noteLightningRod(80, 0, 0, B.LIGHTNING_ROD);
check(LR.lightningRodCount() === 2, `避雷针登记 2 座（got ${LR.lightningRodCount()}）`);
const rodGet = (x: number, y: number, z: number) => (x === 0 || x === 80 ? B.LIGHTNING_ROD : B.AIR);
const near = LR.nearestLightningRod(5, 0, rodGet);
check(near && near.x === 0, '最近避雷针（128 格内取最近）');
check(LR.nearestLightningRod(400, 0, rodGet) === null, '超出 128 格不引雷');
LR.strikeLightningRod(0, 0, 0);
const writes: Array<[number, number, number, number]> = [];
LR.updateLightningRods(0.5, () => B.LIGHTNING_ROD_ON, (x: number, y: number, z: number, t: number) => writes.push([x, y, z, t]));
check(writes.length === 1 && writes[0]![3] === B.LIGHTNING_ROD, '0.4s 后避雷针由 ON 关断为 OFF');
LR.resetLightningRodRuntime();
check(LR.lightningRodCount() === 0 && LR.lightningRodLitCount() === 0, 'reset 清空登记/计时');

/* ===== 7. 铁轨重排（激活铁轨保持通断） ===== */
const linksZ = { e: false, w: false, s: true, n: true };
check(RR.railRetarget(B.ARAIL_X_ON, linksZ) === B.ARAIL_Z_ON, '激活铁轨 axis z 保持 ON');
check(RR.railRetarget(B.ARAIL_Z_OFF, { e: true, w: true, s: false, n: false }) === B.ARAIL_X_OFF,
  '激活铁轨 axis x 保持 OFF');
check(RR.railBaseOf(B.ARAIL_Z_ON) === B.ARAIL_X_OFF, '激活铁轨基段');
check(RR.railExitDir(B.ARAIL_X_OFF, [1, 0])![0] === 1, '激活铁轨直行出口');

console.log(JSON.stringify({ checks, status: 'PASS', blocks: newIds.length }));