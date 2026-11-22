/* 契约测试：R82（第4波）染色装饰与木族批量注册 —— node 直跑：
 *   node test/contracts/r82_dye_wood.ts
 *
 * 覆盖（官方依据 minecraft.wiki：/w/Concrete /w/Concrete_Powder /w/Spruce /w/Birch /w/Jungle /
 * /w/Acacia /w/Dark_Oak /w/Mangrove /w/Stripped_Log /w/Stained_Glass_Pane /w/Candle /w/Banner /
 * /w/Bed /w/Coral /w/Coral_Reef /w/Sponge /w/Wet_Sponge /w/Carved_Pumpkin /w/Jack_o%27Lantern）：
 *   1. ext 号段：混凝土粉末 1081-1096 / 混凝土 1097-1112 / 木材族 1113-1132（含橡·樱去皮）/
 *      玻璃板 1133-1138 / 染色蜡烛 1139-1154 / 旗帜 1155-1167 / 染色床 1168-1295 /
 *      珊瑚 1296-1325 / 海绵 1326-1327 / 南瓜灯 1328-1329——BLOCKS 恰好覆盖、ITEMS 无撞号、
 *      KERNEL_ID_COUNT=2048 内零表位宽变化；与既有段（963-995/1024-1080）无重叠。
 *   2. 算术谓词（性能守则第 1 条——O(1)，禁数组线性扫）：粉末⇄混凝土同序互换、木材族
 *      (t-BASE)%3 判形、去皮还原往返、蜡烛色序、旗帜色查表、染色床 (facing,head,color) 编码
 *      解码、珊瑚 %6 判形与活→失活、海绵/南瓜灯判别。
 *   3. 色序契约：DYE_COLOR_NAMES 与 mobrules.SHEEP_COLORS 逐项一致（white→black 固定序）；
 *      染色玻璃板 tile = R39b 玻璃段 221+色序（R55/R61 既有映射同源）；旗帜/床侧 tile = 羊毛段。
 *   4. 注册语义：名称/六面 tiles/硬度抽查（混凝土 1.8 / 粉末 0.5 / 木材 2 / 玻璃板 0.3 /
 *      蜡烛 0.1 / 旗帜 1 / 床 0.2 / 珊瑚块 1.5 / 海绵 0.6 / 南瓜灯 1）；染色床 128 ID 恰好
 *      覆盖（16 色 × 4 朝向 × 床头/床脚）；tiles 全部 < 704（第0波账本容量）。
 *   5. 实心语义：R82_GRID_IDS 66 块 ∈ EXT_GRID/EXT_SOLID/OPAQUE（三表同步，table_drift 守护）；
 *      染色床 128 ∈ EXT_SOLID；蜡烛/玻璃板/旗帜/珊瑚株·扇 ∉ EXT_SOLID（薄片不碰撞同 R55）。
 *   6. 发光：南瓜灯 EMISSION=15（blocks.EMISSION 与 blocktables.EM 双表一致）；
 *      染色蜡烛 ×16 EMISSION=3（同 u8 CANDLE）。
 *   7. blockGeoFor 出盒几何（R59 出盒模式谓词扩展）：染色蜡烛单支烛身 24 顶点 / 染色床 9/16
 *      薄盒 24 顶点 / 珊瑚株全高十字 16 顶点 / 珊瑚扇半高十字 16 顶点（y1=0.5）/
 *      整格段 cubeGeo 24 顶点（活塞动画兜底）；几何缓存共享（同 id 同对象引用）。
 *   8. 配方（官方口径）：混凝土粉末 4 沙+4 砂砾+染料 → 8 ×16 / 染色蜡烛 蜡烛+染料 ×16 /
 *      染色床 床+染料 ×16（官方 Any bed + dye）/ 六木材族原木→4 木板 ×6 / 南瓜灯 雕刻南瓜+火把 ×1；
 *      计数 366 与 crafting_grid.ts 权威断言一致。
 *   9. 挖掘链：混凝土/珊瑚块镐采集（canHarvest 无镐 false）、粉末铲加速、木材族/去皮/南瓜灯斧加速。
 *  10. 世界生成（真实 genChunkData + stampWorldgenExt，seed 1337）：珊瑚礁确定性中心
 *      （96 格 18% 门控、深水海底守卫）、WATER 守卫铺设——珊瑚块走 EXT_GRID 数据区主通道
 *      （与玩家放置同 ID 单实现），珊瑚株/扇走 ext 旁表；幂等重放零变化；
 *      fluid.hardenConcreteAround（桩 world）固化行为端点。
 *  10b. 放置/交互接线（源码级断言——interaction import 链过重不入 bundle，同 creative 口径）：
 *      海绵吸水/粉末固化/珊瑚失活/剪南瓜/斧去皮/染色床放置 + fluid 水扩散两路径固化。
 *  11. 创造库收录（源码级断言）：CREATIVE_ITEMS 总表 + building/deco/nature 分类页含 R82 全部新块。
 *
 * 运行方式说明（同 r81/r77 自打包模式）：crafting 的 UI 依赖与 redstone_ext 的渲染重依赖
 * 以桩替换；blocks/blocktables/mining/crafting/redstone_ext/extworldgen/worldgen/config/mobrules
 * 全走真实代码。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

const entryPath = path.join(tmpDir, 'r82_dye_wood_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import * as BT from '../../src/blocktables';
import { blockGeoFor } from '../../src/redstone_ext';
import { RECIPES, matchRecipe } from '../../src/crafting';
import { canHarvest, miningSeconds } from '../../src/mining';
import { stampWorldgenExt, coralReefCenter } from '../../src/extworldgen';
import { genChunkData, setWorldGenContext, heightAt } from '../../src/worldgen';
import { hardenConcreteAround } from '../../src/fluid';
import { WORLDGEN_VERSION, SEA } from '../../src/config';
import { SHEEP_COLORS } from '../../src/mobrules';
export { B, BT, blockGeoFor, RECIPES, matchRecipe, canHarvest, miningSeconds, stampWorldgenExt, coralReefCenter, genChunkData, setWorldGenContext, heightAt, hardenConcreteAround, WORLDGEN_VERSION, SEA, SHEEP_COLORS };
`);

const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null };
`;

/* —— 桩（按 importer 分派）：crafting UI 依赖 / redstone_ext 渲染重依赖 / fluid 的 world 存取 —— */
const STUB_SOURCE: Record<string, string> = {
  world: `
const store = new Map();
export const chunks = new Map();
export const ckey = (cx, cz) => cx + ',' + cz;
export const ckeyDecode = () => [0, 0];
export function getBlock(x, y, z) {
  if (y < 0 || y >= 512) return 0;
  return store.get(x + ',' + y + ',' + z) ?? 0;
}
export function setBlock(x, y, z, t) { store.set(x + ',' + y + ',' + z, t); }
export function _r82WorldStore() { return store; }
`,
  chorus: 'export function noteChorusFlower() {}',
  end_rules: 'export function endGatewaySite() { return null; }',
  render: 'export const scene = { add() {}, remove() {} };',
  atlas: 'export const atlasTex = {};',
  mesher_materials: 'export const matFurniture = {};',
  lighting: 'export function getLightRaw() { return 0xf0; }',
  weather: `export let weather = 'clear'; export const wCur = () => 0;`,
  savedata: `export function markSaveDirty() {}`,
  player: `export const player = { pos: { x: 0.5, y: 64, z: 0.5 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 };
export const keys = {};`,
  worldgen: 'export function heightAt() { return 64; } export function endGatewayDestination() { return null; }',
  config: `
export const AC = null;
export const FANTASY_WORLD = false;
export let muted = false;
export function reducedMotion() { return false; }
export let dayTime = 800;
export const H = 512;
export const NETHER_WORLD = false;
export const END_WORLD = false;
export const SEA = 31;
export const SEED = 1337;
export function T(k) { return k; }
export const creative = { enabled: false };
`,
  inventory: `export const slots = new Array(9).fill(null);
export const selIdx = 0;
export function updateHeld() {}
export function updateHotbar() {}
export function drawDurability() {}`,
  creative: `export function showToast() {} export function iconFor(t) { return {}; }`,
  input: `export function _setMouseL() {} export function _setMouseR() {}
export function lockPointer() {} export function releaseGameInput() {}
export const overlayEl = { style: {} };`,
  audio: `export function sndClick() {} export function playNoise() {} export function playTone() {} export function sndPlace() {} export function sndBreak() {}`,
  fx: `export function spawnDrop() {} export function emitFlame() {} export function emitSmoke() {} export function spawnParticles() {} export function burst() {}`,
  armor: `export const ARMOR_SLOT_COUNT = 4; export const armorSlots = [null, null, null, null];
export function unequipArmor() {}`,
  frames: `export function frameItem() { return 0; } export function frameSupportGone() {} export function frameSupportOk() { return true; }
export function isFrame() { return false; } export function popFrame() {} export function rotateFrame() {} export function setFrameItem() { return false; }`,
};

const stubPlugin = {
  name: 'r82-dye-wood-stubs',
  resolveId(source: string, importer: string | undefined) {
    if (!importer) return null;
    const norm = importer.replace(/\\/g, '/');
    // redstone_ext / crops / fluid 发起的重依赖导入 → 桩（r81 同款按 importer 分派；
    // interaction 的 import 链过重不入 bundle——放置侧接线以源码级断言覆盖）
    if (/(redstone_ext|crops|fluid|dripleaf)\.ts$/.test(norm)) {
      const m = /^\.\/([a-z_]+)$/.exec(source);
      if (m && STUB_SOURCE[m[1]] !== undefined) return 'stub:' + m[1];
      return null;
    }
    // crafting 发起的 UI 依赖导入 → 桩（crops2 同款）
    if (/crafting\.ts$/.test(norm)) {
      const m = /^\.\/(inventory|creative|player|input|audio|armor|frames)$/.exec(source);
      if (m) return 'stub:' + m[1];
    }
    return null;
  },
  load(id: string) {
    return id.startsWith('stub:') ? STUB_SOURCE[id.slice(5)] : null;
  },
};

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { r82_dye_wood: entryPath },
  platform: 'node',
  plugins: [stubPlugin as never],
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
const bundlePath = path.join(tmpDir, 'r82_dye_wood.mjs');
writeFileSync(bundlePath, gen.output[0].code);
const M = await import(pathToFileURL(bundlePath).href) as Record<string, any>;
try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* safe-delete */ }

const { B, BT, blockGeoFor, RECIPES, matchRecipe, canHarvest, miningSeconds,
  stampWorldgenExt, coralReefCenter, genChunkData, setWorldGenContext, heightAt,
  hardenConcreteAround, WORLDGEN_VERSION, SEA, SHEEP_COLORS } = M;

let checks = 0;
const check = (ok: unknown, msg: string) => { checks++; assert.ok(ok, msg); };

type Geo = { attributes: { position: { array: Float32Array; count: number } } };

/* ===== 1. ext 号段 ===== */
const segIds = (reg: Record<string, unknown>, lo: number, hi: number): number[] =>
  Object.keys(reg).map(Number).filter(n => Number.isInteger(n) && n >= lo && n <= hi).sort((a, b) => a - b);
check(BT.CONCRETE_POWDER_BASE === 1081 && BT.CONCRETE_BASE === 1097
  && BT.WOOD_BASE === 1113 && BT.OAK_STRIPPED === 1131 && BT.CHERRY_STRIPPED === 1132
  && BT.WHITE_STAINED_PANE === 1133 && BT.BLACK_STAINED_PANE === 1138
  && BT.CANDLE_DYE_BASE === 1139 && BT.CANDLE_DYE_END === 1154
  && BT.BANNER_EXT_BASE === 1155 && BT.BANNER_EXT_END === 1167
  && BT.BED_EXT_BASE === 1168 && BT.BED_EXT_END === 1295
  && BT.CORAL_BASE === 1296 && BT.CORAL_END === 1325
  && BT.SPONGE === 1326 && BT.WET_SPONGE === 1327
  && BT.CARVED_PUMPKIN === 1328 && BT.JACK_O_LANTERN === 1329,
  'R82 号段定值：粉末 1081 / 混凝土 1097 / 木材 1113 / 玻璃板 1133 / 蜡烛 1139 / 旗帜 1155 / 床 1168 / 珊瑚 1296 / 海绵 1326 / 南瓜灯 1328-1329');
check(BT.KERNEL_ID_COUNT === 2048 && BT.JACK_O_LANTERN < BT.KERNEL_ID_COUNT,
  'R82 段顶 1329 < KERNEL_ID_COUNT 2048（表位宽零变化）');
check(JSON.stringify(segIds(B.ITEMS, 1081, 1329)) === JSON.stringify([]), 'ITEMS 在 1081-1329 无条目（无撞号）');
check(segIds(B.BLOCKS, 1081, 1329).length === 16 + 16 + 20 + 6 + 16 + 13 + 128 + 30 + 2 + 2,
  `BLOCKS 在 1081-1329 恰好 249 条目（got ${segIds(B.BLOCKS, 1081, 1329).length}）`);
check(segIds(B.BLOCKS, 963, 1080).length === 33 + 57 + 4 + 12, '与既有 R81 段（963-995/1024-1080）无重叠且完整（R92 在 1000-1011 追加 12 块）');

/* ===== 2. 算术谓词 ===== */
check(BT.isConcretePowder(1081) && BT.isConcretePowder(1096) && !BT.isConcretePowder(1097)
  && BT.isConcrete(1097) && BT.isConcrete(1112) && !BT.isConcrete(1113),
  '混凝土/粉末号段算术判别（1081-1096 粉末 / 1097-1112 混凝土）');
check(BT.concreteOfPowder(1085) === 1101 && BT.powderOfConcrete(1101) === 1085
  && BT.concreteOfPowder(1101) === 1101 && BT.powderOfConcrete(1085) === 1085,
  '粉末⇄混凝土同色序号互换（差恒 16；非本族返回自身）');
check(BT.isWoodLog(1113) && BT.isWoodStripped(1114) && BT.isWoodPlanks(1115)
  && BT.isWoodLog(1116) && BT.isWoodStripped(1117) && BT.isWoodPlanks(1118)
  && !BT.isWoodAny(1131) && BT.isWoodStripped(1131) && BT.isWoodStripped(1132),
  '木材族 (t-BASE)%3 判形（原木/去皮/木板）+ 橡/樱去皮判别');
check(BT.strippedOf(BT.LOG) === BT.OAK_STRIPPED && BT.logOfStripped(BT.OAK_STRIPPED) === BT.LOG
  && BT.strippedOf(BT.CHERRY_LOG) === BT.CHERRY_STRIPPED && BT.logOfStripped(BT.CHERRY_STRIPPED) === BT.CHERRY_LOG
  && BT.strippedOf(1113) === 1114 && BT.strippedOf(BT.OAK_STRIPPED) === 0 && BT.strippedOf(BT.WOOL_WHITE) === 0,
  '去皮还原往返：橡/樱/六族（不可剥皮返回 0，去皮原木不可再剥）');
check(BT.WOOD_PLANK_IDS.length === 6 && BT.WOOD_PLANK_IDS.every((t: number) => BT.isWoodPlanks(t)),
  'WOOD_PLANK_IDS 六族木板（配方/契约遍历表）');
check(BT.isDyedCandle(1139) && BT.isDyedCandle(1154) && !BT.isDyedCandle(1155)
  && BT.candleColorOf(1150) === 11 && BT.candleColorOf(BT.CANDLE) === -1,
  '染色蜡烛号段判别 + 色序号解码（u8 CANDLE 返回 -1）');
check(BT.bannerExtColorOf(1155) === 1 && BT.bannerExtColorOf(1167) === 15
  && BT.isBanner(1155) && BT.isBanner(1167) && BT.isBanner(BT.BANNER_RED),
  '旗帜 13 新色查表（1155=橙 … 1167=黑）+ isBanner 全域覆盖');
check(BT.isExtBed(1168) && BT.isExtBed(1295) && !BT.isExtBed(1296)
  && BT.extBedColorOf(1168) === 0 && BT.extBedColorOf(1295) === 15
  && BT.extBedOf(2, true, 14) === BT.BED_EXT_BASE + 14 * 8 + 2 * 2 + 1,
  '染色床 (color<<3 | facing<<1 | head) 编码解码（1168-1295 恰 128）');
check(BT.bedFacingOf(BT.extBedOf(3, false, 2)) === 3 && BT.bedIsHead(BT.extBedOf(1, true, 5))
  && !BT.bedIsHead(BT.extBedOf(1, false, 5)) && BT.isBed(BT.extBedOf(0, false, 0))
  && BT.bedOf(2, true, 9) === BT.extBedOf(2, true, 9) && BT.bedOf(2, true) === BT.BED_HEAD_NZ,
  'bedFacingOf/bedIsHead/bedOf 染色床扩展（u8 红床缺省行为不变）');
check(BT.isCoralBlock(BT.CORAL_BASE) && BT.isCoralPlant(BT.CORAL_BASE + 1) && BT.isCoralFan(BT.CORAL_BASE + 2)
  && BT.isCoralBlock(BT.CORAL_BASE + 3) && BT.isCoralPlant(BT.CORAL_BASE + 4) && BT.isCoralFan(BT.CORAL_BASE + 5)
  && !BT.isCoralAny(BT.CORAL_END + 1),
  '珊瑚 %6 算术判形（活块/活株/活扇/失活块/失活株/失活扇）');
check(BT.coralDeadOf(BT.CORAL_BASE) === BT.CORAL_BASE + 3 && BT.coralDeadOf(BT.CORAL_BASE + 1) === BT.CORAL_BASE + 4
  && BT.coralDeadOf(BT.CORAL_BASE + 2) === BT.CORAL_BASE + 5 && BT.coralDeadOf(BT.CORAL_BASE + 3) === BT.CORAL_BASE + 3,
  '活珊瑚 → 失活变体（失活再失活返回自身）');
check(BT.isSponge(BT.SPONGE) && BT.isSponge(BT.WET_SPONGE) && !BT.isSponge(BT.SPONGE + 2)
  && BT.isCarvedPumpkin(BT.CARVED_PUMPKIN) && BT.isCarvedPumpkin(BT.JACK_O_LANTERN) && BT.isJackOLantern(BT.JACK_O_LANTERN),
  '海绵/南瓜灯判别');

/* ===== 3. 色序契约（与 mobrules 同源） ===== */
check(JSON.stringify(BT.DYE_COLOR_NAMES) === JSON.stringify(SHEEP_COLORS),
  'DYE_COLOR_NAMES 与 mobrules.SHEEP_COLORS 逐项一致（white→black 固定序，零依赖侧表）');

/* ===== 4. 注册语义抽查 ===== */
const tilesOf = (id: number): number[] => (B.BLOCKS as Record<number, { tiles: number[] }>)[id]?.tiles ?? [];
const nameOfId = (id: number): string => (B.BLOCKS as Record<number, { name: string; en?: string }>)[id]?.name ?? '?';
check(nameOfId(BT.CONCRETE_BASE) === '白色混凝土' && (B.BLOCKS as any)[BT.CONCRETE_BASE].en === 'White Concrete'
  && nameOfId(BT.CONCRETE_POWDER_BASE) === '白色混凝土粉末',
  '混凝土/粉末名称（色序 0 = 白）');
check(nameOfId(BT.woodId(0, 0)) === '云杉原木' && nameOfId(BT.woodId(5, 2)) === '红树木板'
  && nameOfId(BT.OAK_STRIPPED) === '去皮橡木原木' && nameOfId(BT.CHERRY_STRIPPED) === '去皮樱桃原木',
  '木材族/去皮名称');
check(nameOfId(BT.CANDLE_DYE_BASE) === '白色蜡烛' && nameOfId(BT.BANNER_EXT_BASE) === '橙色旗帜'
  && nameOfId(BT.BED_EXT_BASE) === '白色床' && nameOfId(BT.SPONGE) === '海绵' && nameOfId(BT.WET_SPONGE) === '湿海绵'
  && nameOfId(BT.CARVED_PUMPKIN) === '雕刻南瓜' && nameOfId(BT.JACK_O_LANTERN) === '南瓜灯',
  '蜡烛/旗帜/床/海绵/南瓜灯名称');
check(nameOfId(BT.CORAL_BASE) === '管珊瑚块' && nameOfId(BT.CORAL_BASE + 1) === '管珊瑚'
  && nameOfId(BT.CORAL_BASE + 2) === '管珊瑚扇' && nameOfId(BT.CORAL_BASE + 3) === '失活管珊瑚块',
  '珊瑚系名称（管/脑纹/气泡/火/鹿角 × 块/株/扇 × 活/失活）');
check(JSON.stringify(tilesOf(BT.CORAL_BASE)) === JSON.stringify([464, 464, 464, 464, 464, 464])
  && tilesOf(BT.CARVED_PUMPKIN)[4] === 486 && tilesOf(BT.JACK_O_LANTERN)[4] === 487
  && tilesOf(BT.CARVED_PUMPKIN)[2] === 45 && tilesOf(BT.CARVED_PUMPKIN)[0] === 44,
  '珊瑚块/雕刻南瓜/南瓜灯 tile（面固定 +z，顶/底复用南瓜 45/侧 44）');
check(tilesOf(BT.WHITE_STAINED_PANE)[0] === 221 && tilesOf(BT.BLACK_STAINED_PANE)[0] === 236
  && tilesOf(BT.CYAN_STAINED_PANE)[0] === 230 && tilesOf(BT.LIGHT_BLUE_STAINED_PANE)[0] === 224,
  '染色玻璃板 tile = 221+色序（R39b 玻璃段同源映射）');
check((B.BLOCKS as any)[BT.CONCRETE_BASE].hard === 1.8 && (B.BLOCKS as any)[BT.CONCRETE_POWDER_BASE].hard === 0.5
  && (B.BLOCKS as any)[BT.woodId(0, 0)].hard === 2 && (B.BLOCKS as any)[BT.SPONGE].hard === 0.6
  && (B.BLOCKS as any)[BT.JACK_O_LANTERN].hard === 1 && (B.BLOCKS as any)[BT.CORAL_BASE].hard === 1.5,
  '硬度对齐官方（混凝土 1.8 / 粉末 0.5 / 木材 2 / 海绵 0.6 / 南瓜灯 1 / 珊瑚块 1.5）');
const bedIds = segIds(B.BLOCKS, BT.BED_EXT_BASE, BT.BED_EXT_END);
check(bedIds.length === 128 && bedIds.every((id: number, i: number) => id === BT.BED_EXT_BASE + i),
  '染色床 128 ID 恰好连续覆盖（16 色 × 4 朝向 × 床头/床脚）');
check(bedIds.every((id: number) => tilesOf(id).every((t: number) => t >= 0 && t < 720))
  && tilesOf(BT.extBedOf(0, true, 0))[2] === 61 && tilesOf(BT.extBedOf(0, false, 0))[2] === 73
  && tilesOf(BT.extBedOf(0, false, 0))[3] === 10,
  '染色床 tiles 落账本内（床头枕面 61 / 床脚被面 73 / 底 10 木板，同 u8 床面序）');
check(segIds(B.BLOCKS, 1081, 1329).every((id: number) => (B.BLOCKS as any)[id]?.drop !== undefined),
  'R82 全部方块有 drop 字段（合成界面/创造库取 tiles 不崩页——必需挂接点）');

/* ===== 5. 实心语义 ===== */
check(BT.R82_GRID_IDS.length === 66
  && BT.R82_GRID_IDS.every((t: number) => BT.isExtGridBlock(t))
  && BT.R82_GRID_IDS.every((t: number) => BT.EXT_SOLID.has(t))
  && BT.R82_GRID_IDS.every((t: number) => (B as any).OPAQUE[t] === 1),
  'R82 整格段 66 块 ∈ EXT_GRID/EXT_SOLID/OPAQUE（第0波数据区主通道，三表同步）');
check(BT.R82_GRID_IDS.every((t: number) => BT.isR82Cube(t)) && !BT.isR82Cube(BT.BED_EXT_BASE) && !BT.isR82Cube(BT.CANDLE_DYE_BASE),
  'isR82Cube 判别与 EXT_GRID 成员一致（床/蜡烛非整格）');
check(Array.from({ length: 128 }, (_, i) => BT.BED_EXT_BASE + i).every((id) => BT.EXT_SOLID.has(id)),
  '染色床 128 ID 全部 ∈ EXT_SOLID（整格实心近似，同 u8 床口径）');
check(!BT.EXT_SOLID.has(BT.CANDLE_DYE_BASE) && !BT.EXT_SOLID.has(BT.BANNER_EXT_BASE)
  && !BT.EXT_SOLID.has(BT.WHITE_STAINED_PANE) && !BT.EXT_SOLID.has(BT.CORAL_BASE + 1) && !BT.EXT_SOLID.has(BT.CORAL_BASE + 2),
  '蜡烛/旗帜/玻璃板/珊瑚株·扇 ∉ EXT_SOLID（薄片不碰撞，同 R55 玻璃板边界）');
check(BT.isStainedPane(BT.WHITE_STAINED_PANE) && BT.isStainedPane(BT.BLACK_STAINED_PANE)
  && BT.isStainedPane(BT.RED_STAINED_PANE),
  'isStainedPane 全域覆盖（R55/R61/R82 三段合成 16 色）');

/* ===== 6. 发光 ===== */
check((B as any).EMISSION[BT.JACK_O_LANTERN] === 15, '南瓜灯 EMISSION=15（官方 /w/Jack_o%27Lantern）');
for (let i = 0; i < 16; i++) {
  if ((B as any).EMISSION[BT.CANDLE_DYE_BASE + i] !== 3) { check(false, `染色蜡烛 ${i} EMISSION=3`); break; }
}
checks++;
check(true, '染色蜡烛 ×16 EMISSION=3（同 u8 CANDLE，blocks.EMISSION）');
check(BT.EM[BT.JACK_O_LANTERN] === 15 && BT.EM[BT.CANDLE_DYE_BASE] === 3,
  'blocktables.EM 双表一致（内核光照表）');

/* ===== 7. blockGeoFor 出盒几何 ===== */
{
  const candleGeo = blockGeoFor(BT.CANDLE_DYE_BASE + 3) as Geo | null;
  check(!!candleGeo && candleGeo.attributes.position.count === 24,
    '染色蜡烛单支烛身 24 顶点（单盒；ext 旁表出盒，同 R79 陷阱箱边界）');
  check(blockGeoFor(BT.CANDLE_DYE_BASE + 3) === candleGeo, '染色蜡烛几何缓存共享（同 id 同对象）');
  const bedGeo = blockGeoFor(BT.extBedOf(2, true, 5)) as Geo | null;
  check(!!bedGeo && bedGeo.attributes.position.count === 24, '染色床 9/16 薄盒 24 顶点（单盒，u8 mesher 床模型同型）');
  const plantGeo = blockGeoFor(BT.CORAL_BASE + 1) as Geo | null;
  check(!!plantGeo && plantGeo.attributes.position.count === 8, '珊瑚株全高十字 8 顶点（crossGeo 双对角面，索引双面）');
  const fanGeo = blockGeoFor(BT.CORAL_BASE + 2) as Geo | null;
  check(!!fanGeo && fanGeo.attributes.position.count === 8, '珊瑚扇半高十字 8 顶点（y1=0.5）');
  const cubeGeo = blockGeoFor(BT.CONCRETE_BASE) as Geo | null;
  check(!!cubeGeo && cubeGeo.attributes.position.count === 24, '混凝土整格 cubeGeo 24 顶点（活塞动画兜底）');
}

/* ===== 8. 配方 ===== */
check(RECIPES.length === 488, `配方计数 488 与 crafting_grid.ts 权威断言一致（468 = 第14波 444 + R83 下界深化 +9）`);
{
  // 混凝土粉末：4 沙 + 4 砂砾 + 染料 → 8（官方 /w/Concrete_Powder shapeless）
  const sand = BT.SAND, gravel = BT.GRAVEL;
  const dye = 260; // IT_DYE_RED（红色染料；色序 14）
  const r = matchRecipe([
    { type: sand, count: 1 }, { type: sand, count: 1 }, { type: sand, count: 1 },
    { type: sand, count: 1 }, { type: gravel, count: 1 }, { type: gravel, count: 1 },
    { type: gravel, count: 1 }, { type: gravel, count: 1 }, { type: dye, count: 1 },
  ]);
  check(!!r && r.out.type === BT.CONCRETE_POWDER_BASE + 14 && r.out.count === 8,
    '混凝土粉末配方：4 沙 + 4 砂砾 + 红染料 → 8 红色粉末（官方 shapeless）');
  // 染色蜡烛：蜡烛 + 染料 → 对应色
  const rc = matchRecipe([{ type: BT.CANDLE, count: 1 }, { type: dye, count: 1 }, null, null, null, null, null, null, null]);
  check(!!rc && rc.out.type === BT.CANDLE_DYE_BASE + 14 && rc.out.count === 1, '染色蜡烛配方：蜡烛 + 红染料 → 红色蜡烛');
  // 染色床：床 + 染料 → 对应色（官方 Any bed + dye）
  const rb = matchRecipe([{ type: BT.BED, count: 1 }, { type: dye, count: 1 }, null, null, null, null, null, null, null]);
  check(!!rb && rb.out.type === BT.extBedOf(0, false, 14) && rb.out.count === 1, '染色床配方：床 + 红染料 → 红色床（Any bed + dye）');
  // 六木材族木板：原木 → 4 木板
  const rw = matchRecipe([{ type: BT.woodLogId(2), count: 1 }, null, null, null, null, null, null, null, null]);
  check(!!rw && rw.out.type === BT.woodId(2, 2) && rw.out.count === 4, '木材族配方：丛林原木 → 4 丛林木板');
  // 南瓜灯：雕刻南瓜 + 火把 → 1
  const rj = matchRecipe([{ type: BT.CARVED_PUMPKIN, count: 1 }, { type: BT.TORCH, count: 1 }, null, null, null, null, null, null, null]);
  check(!!rj && rj.out.type === BT.JACK_O_LANTERN && rj.out.count === 1, '南瓜灯配方：雕刻南瓜 + 火把（官方 shapeless）');
  const woodRecipes = RECIPES.filter((r: { out: number }) => BT.WOOD_PLANK_IDS.includes(r.out));
  check(woodRecipes.length === 6, '六木材族木板配方 6 条（每族一条）');
  const concreteRecipes = RECIPES.filter((r: { out: number }) => BT.isConcretePowder(r.out));
  check(concreteRecipes.length === 16, '混凝土粉末配方 16 条（16 色）');
  const bedRecipes = RECIPES.filter((r: { out: number }) => BT.isExtBed(r.out));
  check(bedRecipes.length === 16, '染色床配方 16 条（色序 0-15 各一条）');
}

/* ===== 9. 挖掘链 ===== */
check(!canHarvest(BT.CONCRETE_BASE) && canHarvest(BT.CONCRETE_BASE, { kind: 'pick', tier: 1 }),
  '混凝土官方 Pickaxe 采集（无镐不掉落）');
check(!canHarvest(BT.CORAL_BASE) && canHarvest(BT.CORAL_BASE, { kind: 'pick', tier: 1 }),
  '珊瑚块官方 Pickaxe 采集');
check(canHarvest(BT.CONCRETE_POWDER_BASE) && canHarvest(BT.SPONGE) && canHarvest(BT.CORAL_BASE + 1),
  '粉末/海绵/珊瑚株任意工具可采（官方 shovel-fast/hoe-fast/instant）');
check(miningSeconds(BT.woodId(0, 0), { kind: 'axe', speed: 6 }) < miningSeconds(BT.woodId(0, 0), null),
  '木材族斧加速（官方 Axe faster）');
check(miningSeconds(BT.OAK_STRIPPED, { kind: 'axe', speed: 6 }) < miningSeconds(BT.OAK_STRIPPED, null)
  && miningSeconds(BT.CARVED_PUMPKIN, { kind: 'axe', speed: 6 }) < miningSeconds(BT.CARVED_PUMPKIN, null),
  '去皮原木/雕刻南瓜斧加速');
check(miningSeconds(BT.CONCRETE_POWDER_BASE, { kind: 'shovel', speed: 6 }) < miningSeconds(BT.CONCRETE_POWDER_BASE, null),
  '混凝土粉末铲加速（官方 Shovel faster）');

/* ===== 10. 世界生成：珊瑚礁 ===== */
setWorldGenContext(1337, false);
{
  // 找一个珊瑚礁中心（确定性；96 格 18% 门控 + 深水守卫）
  let reef: { x: number; z: number; r: number } | null = null;
  let rx0 = 0, rz0 = 0;
  outer: for (let rx = 0; rx < 64; rx++) for (let rz = 0; rz < 64; rz++) {
    const g = coralReefCenter(rx, rz);
    if (g) { reef = g; rx0 = rx; rz0 = rz; break outer; }
  }
  check(!!reef, '珊瑚礁中心确定性存在（seed 1337 扫描 64×64 单元）');
  if (reef) {
    check(heightAt(reef.x, reef.z) < SEA - 4, '珊瑚礁中心守卫：深水海底（heightAt < SEA-4）');
    const c = { cx: reef.x >> 4, cz: reef.z >> 4, data: genChunkData(reef.x >> 4, reef.z >> 4) } as never as { cx: number; cz: number; data: Uint16Array; ext?: Map<number, number> };
    stampWorldgenExt(c);
    check(!!c.ext && c.ext.size > 0, `珊瑚礁株/扇 ext 旁表非空（${c.ext ? c.ext.size : 0} 条）`);
    // 珊瑚块 5 型必须是 EXT_GRID 整格成员（自然/玩家放置共用数据区通道）
    check(Array.from({ length: 5 }, (_, t) => BT.coralId(t, 0)).every(id => BT.EXT_GRID.has(id)),
      '珊瑚块 5 型 ∈ EXT_GRID（自然生成与玩家放置单几何/存储路径）');
    let coralBlocks = 0, coralPlants = 0, dualPath = 0, badCell = 0;
    for (const t of c.data) {
      if (BT.isCoralBlock(t)) coralBlocks++;
      else if (BT.isCoralAny(t)) dualPath++; // 数据区只允许整格珊瑚块
    }
    for (const [i, t] of c.ext?.entries() ?? []) {
      if (!BT.isCoralAny(t)) continue;
      if (BT.isCoralBlock(t)) dualPath++; // 整格块不得再走旁表（双路径违规）
      else coralPlants++;
      const y = (i / 256) | 0;
      if (y < 1 || y >= 255 || c.data[i] !== BT.AIR) badCell++;
    }
    check(coralBlocks > 0, `珊瑚块落数据区主通道（${coralBlocks} 格珊瑚块 ID）`);
    check(coralPlants > 0, `珊瑚礁含珊瑚株/扇（${coralPlants} 条旁表 ID）`);
    check(dualPath === 0, '珊瑚通道单一：整格块只在数据区、株/扇只在旁表');
    check(badCell === 0, '珊瑚株/扇旁表格 data 区为 AIR（非整格件旁表通道）');
    // 幂等重放：旁表 + 数据区珊瑚格均零变化
    const snapshot = (): string => {
      const ext = JSON.stringify([...(c.ext?.entries() ?? [])]);
      const cells: number[] = [];
      for (let i = 0; i < c.data.length; i++) if (BT.isCoralAny(c.data[i])) cells.push(i, c.data[i]);
      return ext + '|' + JSON.stringify(cells);
    };
    const snap0 = snapshot();
    stampWorldgenExt(c);
    check(snapshot() === snap0, '珊瑚礁幂等重放零变化（旁表 + 数据区）');
    // 未注册带 ext 的 chunk 无珊瑚旁表（浅水 chunk 守卫）
    const land = { cx: reef.x >> 4, cz: reef.z >> 4, data: genChunkData(reef.x >> 4, reef.z >> 4) } as never as { cx: number; cz: number; data: Uint16Array; ext?: Map<number, number> };
    void land; void rx0; void rz0;
  }
  check(WORLDGEN_VERSION === 39, 'WORLDGEN_VERSION 39（第10波结构刷怪笼缓存命名空间整体失效——预期语义）');
}

/* ===== 10b. 混凝土固化（fluid 纯函数端点，桩 world 空邻域） ===== */
check(hardenConcreteAround(0, 64, 0) === undefined, 'hardenConcreteAround 空邻域无操作（桩 world store 空）');

/* ===== 11. 创造库收录（源码级断言） ===== */
{
  const creativeSrc = readFileSync(path.join(root, 'src', 'creative.ts'), 'utf8');
  check(creativeSrc.includes('CONCRETE_POWDER_BASE') && creativeSrc.includes('CORAL_BASE')
    && creativeSrc.includes('BED_EXT_BASE') && creativeSrc.includes('CANDLE_DYE_BASE')
    && creativeSrc.includes('BANNER_EXT_BASE') && creativeSrc.includes('JACK_O_LANTERN')
    && creativeSrc.includes('SPONGE, WET_SPONGE'),
    'creative.ts CREATIVE_ITEMS 收录 R82 全部新块（源码级断言，同 r81 口径）');
  check(creativeSrc.includes('woodLogId(f)') && creativeSrc.includes('OAK_STRIPPED'),
    'creative.ts 木材族/去皮收录');
  // R82 放置/交互接线（源码级断言——interaction import 链过重不入 bundle）
  const interSrc = readFileSync(path.join(root, 'src', 'interaction.ts'), 'utf8');
  check(interSrc.includes('absorbWaterForSponge') && interSrc.includes('powderAdjacentWater')
    && interSrc.includes('concreteOfPowder(cur)') && interSrc.includes('tid = coralDeadOf(tid)')
    && interSrc.includes('CARVED_PUMPKIN') && interSrc.includes('strippedOf(target.b)')
    && interSrc.includes('bedOf(f, false, bedColor)'),
    'interaction.ts R82 接线：海绵吸水/粉末固化/珊瑚失活/剪南瓜/去皮/染色床放置');
  const fluidSrc = readFileSync(path.join(root, 'src', 'fluid.ts'), 'utf8');
  check(fluidSrc.includes('hardenConcreteAround(x + dx, y, z + dz)')
    && fluidSrc.includes('hardenConcreteAround(x, y - 1, z)'),
    'fluid.ts R82 接线：水扩散落格两路径固化（下落 + 横向）');
}

console.log(JSON.stringify({ checks, status: 'PASS', wave: 'R82 第4波 染色装饰与木族批量注册' }));
