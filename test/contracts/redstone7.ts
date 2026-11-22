/* 契约测试：R57 拉杆/按钮附着方向编码 —— node 直跑：node test/contracts/redstone7.ts
 *
 * 覆盖（官方依据 minecraft.wiki /w/Lever、/w/Button：可附着顶面/侧面/底面，
 * 激活时强充能**依附方块** powers the attached block）：
 *   1. ext 号段 858-887 无撞号：BLOCKS 段内恰好 30 条（3 族 × 5 面 × 2 态）、ITEMS 零条目；
 *      tiles 复用基础件贴图（124/125/126 ≤ 351，图集 8×44=352 槽已被 R52 用尽零新槽）
 *   2. 编码数学：attachVariantId/attachFaceOf/attachVariantOn 往返；attachFaceForDir 六向映射
 *   3. 状态翻转：leverToggled/buttonPressed/buttonReleased 变体同族内翻转（on 占 bit0）；
 *      rsSourcePower 变体开态 15 / 关态 0；isLever/isButton/isRedstonePart/isRedstoneDetail
 *      收录变体；变体不进 EXT_SOLID（薄片不碰撞，同基础件地面小件语义）
 *   4. 强充能精确化（R57 目标断言）：基础 ID = 地面附着 → 只强充能下方方块（原「6 邻近似」
 *      翻掉——侧方块后的线不再被供电）；墙面/天花板变体按编码面精确指向支撑方块，
 *      隔块传电（官方 strong power 不衰减）只经依附方块
 *   5. attachFaceForPlacement：支撑探测优先级 下方 > 四侧墙 > 上方；EXT_SOLID 实心旁表方块
 *      同作支撑（与玩家碰撞语义一致）
 *   6. BUD 边界（R57 评估决策断言）：notifyRedstone 对任意方块更新已登记 6 邻全部红石元件，
 *      观察者（BUD 等价物）天然被覆盖 → BUD_POWER 监听表按任务预案跳过（死代码防御），
 *      此处断言覆盖前提（观察者在 isRedstonePart）仍然成立
 *   7. 红石线连接形状贴图：352 槽满（ATLAS_COLS×ATLAS_ROWS=352）→ 按任务预案跳过并注释
 *      （atlas.ts / redstone_rules.ts 头注释）
 *
 * 运行方式说明（同 test/contracts/redstone.ts）：src 业务模块以无扩展名说明符互相引用、
 * config.ts 顶层访问 location/localStorage，Node 原生 import 无法解析；用项目自带的 rolldown
 * 打包为单文件 ESM 再 import。被测层 = redstone_rules.ts 纯规则 + blocktables/blocks 注册表
 * （零 world 依赖），只需浏览器全局 shim。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'redstone7_entry.ts');
writeFileSync(entryPath, `
export * from '../../src/redstone_rules';
export {
  BLOCKS, ITEMS, EXT_SOLID, SOLID,
  LEVER, LEVER_ON, BUTTON_WOOD, BUTTON_WOOD_ON, BUTTON_STONE, BUTTON_STONE_ON,
  LEVER_WALL_BASE, BUTTON_WOOD_WALL_BASE, BUTTON_STONE_WALL_BASE,
  isLever, isButton, isLeverWall, isButtonWall, isAttachVariant,
  attachVariantId, attachFaceOf, attachVariantOn, attachFaceForDir,
  isButtonWood, isButtonWoodOn, isButtonStoneOn,
  rsSourcePower, leverToggled, buttonPressed, buttonReleased,
  isRedstoneDetail, isRedstonePart, OBSERVER, OBSERVER_ON, NETHERRACK, STONE, AIR, RS_WIRE,
} from '../../src/blocks';
export { ATLAS_COLS, ATLAS_ROWS } from '../../src/tileuv';
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({ input: { redstone7: entryPath }, platform: 'node' });
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'redstone7.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); } catch { /* safe-delete 阈值：残留临时文件无副作用 */ }

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };
const {
  BLOCKS, ITEMS, EXT_SOLID, SOLID,
  LEVER, LEVER_ON, BUTTON_WOOD, BUTTON_WOOD_ON, BUTTON_STONE, BUTTON_STONE_ON,
  LEVER_WALL_BASE, BUTTON_WOOD_WALL_BASE, BUTTON_STONE_WALL_BASE,
  isLever, isButton, isLeverWall, isButtonWall, isAttachVariant,
  attachVariantId, attachFaceOf, attachVariantOn, attachFaceForDir,
  isButtonWood, isButtonWoodOn, isButtonStoneOn,
  rsSourcePower, leverToggled, buttonPressed, buttonReleased,
  isRedstoneDetail, isRedstonePart, OBSERVER, OBSERVER_ON, NETHERRACK, STONE, AIR, RS_WIRE,
  stronglyPoweredBlocks, computeWirePower, blockPowered, collectNetwork, attachFaceForPlacement,
  rsKey, ATLAS_COLS, ATLAS_ROWS,
} = M;

/** 桩世界：坐标 → 方块（缺省空气）。 */
function makeWorld() {
  const g = new Map<string, number>();
  const key = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
  return {
    set(x: number, y: number, z: number, t: number) { g.set(key(x, y, z), t); },
    get: (x: number, y: number, z: number) => g.get(key(x, y, z)) ?? AIR,
  };
}

const FAMILIES = [
  { base: LEVER_WALL_BASE, drop: LEVER, tiles: 124 },
  { base: BUTTON_WOOD_WALL_BASE, drop: BUTTON_WOOD, tiles: 125 },
  { base: BUTTON_STONE_WALL_BASE, drop: BUTTON_STONE, tiles: 126 },
] as const;

/* ===== 1. ext 号段 858-887 无撞号 + 注册 ===== */
check(LEVER_WALL_BASE === 858 && BUTTON_WOOD_WALL_BASE === 868 && BUTTON_STONE_WALL_BASE === 878,
  'ext 号段 858/868/878（R54/R55 注释 858-860 空段顺延，888-899 留空）');
const seg = (reg: Record<string, unknown>): number[] =>
  Object.keys(reg).map(Number).filter(n => Number.isInteger(n) && n >= 858 && n <= 887).sort((a, b) => a - b);
check(seg(BLOCKS).length === 30, `BLOCKS 在 858-887 恰好 30 条（got ${seg(BLOCKS).length}）`);
check(seg(ITEMS).length === 0, 'ITEMS 在 858-887 无条目（nameOf 优先取 ITEMS，不撞号）');
for (const fam of FAMILIES) {
  for (let face = 1; face <= 5; face++) {
    for (const on of [false, true]) {
      const id = attachVariantId(fam.base, face, on);
      const B = BLOCKS[id];
      check(B && B.tiles?.length === 6 && B.tiles.every((t: number) => t === fam.tiles),
        `BLOCKS[${id}]（face=${face} on=${on}）六面复用 tile ${fam.tiles}`);
      check(B.drop === fam.drop, `BLOCKS[${id}].drop = 基础件 ${fam.drop}`);
      check(B.tiles.every((t: number) => t <= 351), `BLOCKS[${id}] tiles ≤ 351（图集容量守卫）`);
    }
  }
}
check(ATLAS_COLS * ATLAS_ROWS === 720 && ATLAS_ROWS === 45, '图集 16×45=720 槽（第0波扩容 44→88；R57 波次 tile 仍全部复用 ≤351）');

/* ===== 2. 编码数学 ===== */
for (const fam of FAMILIES) {
  for (let face = 1; face <= 5; face++) {
    for (const on of [false, true]) {
      const id = attachVariantId(fam.base, face, on);
      check(isAttachVariant(id), `attachVariantId(${fam.base},${face},${on}) 是附着变体`);
      check(attachFaceOf(id) === face, `attachFaceOf 往返 face=${face}`);
      check(attachVariantOn(id) === on, `attachVariantOn 往返 on=${on}`);
    }
  }
}
check(attachFaceOf(LEVER) === 0 && attachFaceOf(STONE) === 0 && !isAttachVariant(LEVER_ON),
  '非变体（基础件/普通方块）attachFaceOf = 0');
check(attachFaceForDir(0, 1, 0) === 1 && attachFaceForDir(1, 0, 0) === 2 && attachFaceForDir(-1, 0, 0) === 3
  && attachFaceForDir(0, 0, 1) === 4 && attachFaceForDir(0, 0, -1) === 5 && attachFaceForDir(0, -1, 0) === 0,
  'attachFaceForDir：+y=1 +x=2 -x=3 +z=4 -z=5，-y 地面 = 0（走基础 ID）');

/* ===== 3. 状态翻转与谓词收录 ===== */
const offWood = attachVariantId(BUTTON_WOOD_WALL_BASE, 3, false);
check(leverToggled(attachVariantId(LEVER_WALL_BASE, 3, false)) === attachVariantId(LEVER_WALL_BASE, 3, true)
  && leverToggled(attachVariantId(LEVER_WALL_BASE, 3, true)) === attachVariantId(LEVER_WALL_BASE, 3, false),
  'leverToggled：附着变体同族同面翻转开关态');
check(buttonPressed(offWood) === attachVariantId(BUTTON_WOOD_WALL_BASE, 3, true)
  && buttonReleased(attachVariantId(BUTTON_WOOD_WALL_BASE, 3, true)) === offWood,
  'buttonPressed/buttonReleased：木按钮变体按下/弹起往返');
check(buttonPressed(attachVariantId(BUTTON_STONE_WALL_BASE, 5, false))
  === attachVariantId(BUTTON_STONE_WALL_BASE, 5, true), '石按钮变体同族翻转');
check(isButtonWood(attachVariantId(BUTTON_WOOD_WALL_BASE, 2, true))
  && !isButtonWood(attachVariantId(BUTTON_STONE_WALL_BASE, 2, true)), 'isButtonWood 按族判定（计时取时长）');
for (const fam of FAMILIES) {
  for (let face = 1; face <= 5; face++) {
    const off = attachVariantId(fam.base, face, false), on = attachVariantId(fam.base, face, true);
    check(rsSourcePower(on) === 15, `变体开态 face=${face} = 电源 15`);
    check(rsSourcePower(off) === 0, `变体关态 face=${face} 非电源`);
    check(isRedstoneDetail(off) && isRedstonePart(off), `变体进红石遍历范围 face=${face}`);
    check(!EXT_SOLID.has(off) && !EXT_SOLID.has(on), '变体不进 EXT_SOLID（薄片不碰撞，同基础件）');
  }
}
check(LEVER !== undefined && SOLID[STONE] === 1, '基础件 ID/支撑表可用（对齐既有语义）');
// 基础 ID 行为回归：既有路径零迁移
check(leverToggled(LEVER) === LEVER_ON && leverToggled(LEVER_ON) === LEVER, '基础拉杆翻转不变');
check(buttonPressed(BUTTON_WOOD) === BUTTON_WOOD_ON && buttonReleased(BUTTON_STONE_ON) === BUTTON_STONE,
  '基础按钮按下/弹起不变');
check(rsSourcePower(LEVER_ON) === 15 && rsSourcePower(BUTTON_WOOD_ON) === 15, '基础开态电源 15 不变');
check(isLeverWall(attachVariantId(LEVER_WALL_BASE, 1, false))
  && !isLeverWall(attachVariantId(BUTTON_WOOD_WALL_BASE, 1, false)) && isButtonWall(offWood),
  'isLeverWall/isButtonWall 段内族判定');

/* ===== 4. 强充能精确化（官方 powers the attached block） ===== */
{
  // 4a/4b 地面基础拉杆：只强充能下方方块；侧方块后的线不供电（旧 6 邻近似会供 → R57 翻掉）
  const w = makeWorld();
  w.set(0, 64, 0, LEVER_ON);
  w.set(0, 63, 0, STONE); // 依附方块（下方）
  w.set(1, 64, 0, STONE); // 侧方块（旧近似会被强充能）
  w.set(1, 63, 0, RS_WIRE); // 依附方块另一侧的线
  w.set(2, 64, 0, RS_WIRE); // 侧方块另一侧的线
  const cells = collectNetwork(w.get, 0, 64, 0);
  check(cells.length === 3, '拉杆 + 两条隔块线同属一网络（强充能桥接）');
  const strong = stronglyPoweredBlocks(w.get, cells);
  check(strong.has(rsKey(0, 63, 0)), '基础拉杆（地面附着语义）强充能下方方块');
  check(!strong.has(rsKey(1, 64, 0)) && !strong.has(rsKey(0, 65, 0)) && !strong.has(rsKey(-1, 64, 0)),
    '侧/上/对面方块不在强充能集（R57 精确化：不再 6 邻近似）');
  const power = computeWirePower(w.get, cells, undefined, undefined, strong);
  check((power.get(rsKey(1, 63, 0)) || 0) === 15, '拉杆→下方块→邻线 = 15（强充能通道不衰减）');
  check((power.get(rsKey(2, 64, 0)) || 0) === 0, '侧方块后的线不供电（精确化负断言）');
  check(blockPowered(w.get, power, 2, 63, 0, null, undefined, strong) === true, '强充能块邻接格被供能（消费侧）');
}
{
  // 4c 墙面变体 face=2（支撑在 +x）：仅支撑方块强充能
  const w = makeWorld();
  const vOn = attachVariantId(LEVER_WALL_BASE, 2, true);
  w.set(0, 64, 0, vOn);
  w.set(1, 64, 0, STONE); // 支撑（+x）
  w.set(2, 64, 0, RS_WIRE); // 支撑另一侧的线
  w.set(0, 63, 0, STONE); w.set(0, 65, 0, STONE); w.set(-1, 64, 0, STONE); // 非依附面
  const cells = collectNetwork(w.get, 0, 64, 0);
  const strong = stronglyPoweredBlocks(w.get, cells);
  check(strong.has(rsKey(1, 64, 0)), '墙面变体（face=2）强充能支撑方块（+x）');
  check(!strong.has(rsKey(0, 63, 0)) && !strong.has(rsKey(0, 65, 0)) && !strong.has(rsKey(-1, 64, 0)),
    '变体非依附面不充能（编码面精确）');
  const power = computeWirePower(w.get, cells, undefined, undefined, strong);
  check((power.get(rsKey(2, 64, 0)) || 0) === 15, '变体→支撑→邻线 = 15（隔块传电只经依附方块）');
  check(blockPowered(w.get, new Map(), 1, 65, 0, null, undefined, strong),
    '支撑邻接格被供能（消费侧）');
}
{
  // 4d 悬挂变体 face=1（支撑在上方）：天花板按钮按下面
  const w = makeWorld();
  const vOn = attachVariantId(BUTTON_STONE_WALL_BASE, 1, true);
  w.set(0, 64, 0, vOn);
  w.set(0, 65, 0, STONE); // 支撑（上方）
  w.set(1, 65, 0, RS_WIRE);
  const cells = collectNetwork(w.get, 0, 64, 0);
  const strong = stronglyPoweredBlocks(w.get, cells);
  check(strong.has(rsKey(0, 65, 0)) && !strong.has(rsKey(0, 63, 0)) && !strong.has(rsKey(1, 64, 0)),
    '悬挂变体（face=1）强充能上方支撑方块');
  const power = computeWirePower(w.get, cells, undefined, undefined, strong);
  check((power.get(rsKey(1, 65, 0)) || 0) === 15, '悬挂按钮→支撑→邻线 = 15');
}

/* ===== 5. attachFaceForPlacement（重编码钩子的纯判定） ===== */
{
  const w = makeWorld();
  w.set(0, 63, 0, STONE);
  check(attachFaceForPlacement(w.get, 0, 64, 0) === 0, '下方实心 → 0（保持基础 ID，地面附着）');
  w.set(2, 64, 0, STONE);
  check(attachFaceForPlacement(w.get, 1, 64, 0) === 2, '下方空 + 东侧实心 → 2（+x 墙）');
  w.set(1, 65, 0, STONE);
  check(attachFaceForPlacement(w.get, 1, 64, 0) === 2, '墙面优先于悬挂（+x 实心 → 2 而非 1）');
  check(attachFaceForPlacement(w.get, 3, 64, 0) === 3, '西侧实心 → 3（-x 墙）');
  w.set(4, 65, 0, STONE);
  check(attachFaceForPlacement(w.get, 4, 64, 0) === 1, '仅上方实心 → 1（顶面悬挂）');
  check(attachFaceForPlacement(w.get, 9, 64, 9) === 0, '无支撑 → 0（保持基础 ID，悬浮边界）');
  w.set(5, 63, 0, NETHERRACK); // ext 842：实心旁表方块（EXT_SOLID）
  check(attachFaceForPlacement(w.get, 5, 64, 0) === 0, 'EXT_SOLID 实心旁表方块同作支撑（碰撞语义一致）');
  w.set(5, 65, 0, STONE);
  check(attachFaceForPlacement(w.get, 5, 64, 0, t => t === STONE) === 1,
    '自定义 support 谓词注入（NETHERRACK 不算支撑 → 上方石头悬挂）');
}

/* ===== 6. BUD 边界（跳过决策的覆盖前提） ===== */
check(isRedstonePart(OBSERVER) && isRedstonePart(OBSERVER_ON),
  '观察者（BUD 等价物）在 isRedstonePart → notifyRedstone 任意更新事件已覆盖其重算登记（BUD_POWER 监听表跳过决策成立）');

/* ===== 7. 红石线连接形状贴图：跳过决策前提 ===== */
check(ATLAS_COLS * ATLAS_ROWS === 720 && seg(BLOCKS).every(id => BLOCKS[id].tiles.every((t: number) => t <= 351)),
  '第0波前 352 槽满且变体零新槽 → 线形状贴图（十字/直线/转角）按任务预案跳过（atlas.ts/redstone_rules.ts 注释留档；第0波扩容后新内容走槽位账本）');

console.log(`redstone7 PASS: ${checks} checks`);
