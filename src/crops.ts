/* 我的世界 — 网页版
 * 耕地湿度与作物生长模拟（C04 农业循环：小麦 / 胡萝卜 / 马铃薯 + Day8：甜菜根 / 西瓜茎 / 南瓜茎 / 甘蔗）
 *
 * 官方规则（2026-10-18 抓取 minecraft.wiki 词条，见 docs/minecraft-alignment.md 参考节；
 * Day8 增补 2026-10-26 抓取 /w/Beetroot_Seeds、/w/Melon_Seeds、/w/Pumpkin_Seeds、/w/Sugar_Cane）：
 *   - 耕地：锄头翻耕泥土/草方块得到；湿度 0-7；水平 4 格内（含对角）、与耕地同层或
 *     高一层的水（流动/静止均可，中间方块无影响）使耕地湿润（湿度 7）；下雨同样湿润。
 *   - 干燥（湿度 0）且上方无作物的耕地退化为泥土；任意湿度下顶面被固块覆盖也退化；
 *     踩踏（概率 = 坠落距离 - 0.5，潜行免疫）与活塞同样退化（踩踏见 player.ts）。
 *   - 作物：小麦/胡萝卜/马铃薯 8 个 age（0-7，7 = 成熟），但只有 4 个外观阶段（age 0-1 / 2-3 / 4-6 / 7）；
 *     甜菜根官方只有 4 个 age（0-3，3 = 成熟，见 /w/Beetroot_Seeds "only four growth stages"）；
 *     西瓜/南瓜茎 8 个 age（外观阶段同 4 档惯例）。
 *   - 光照：种植需 ≥ 8（Java 版），生长需 ≥ 9；光照不足**不破坏作物**，只是停止生长
 *     （minecraft.wiki Wheat Seeds：「Crops break if pushed by a piston or if their supporting
 *     farmland breaks or turns to dirt」—— 与光照无关）。
 *   - 生长判定：随机刻命中后按生长点数 points 取概率 1/(floor(25/points)+1)。
 *     points = 中心耕地(干 1 / 湿 3) + 周围 8 格耕地各(干 1 / 湿 3)/4，最大 9。
 *     因此「孤立干耕地 1/26、孤立湿耕地 1/9、9 点满水 1/3」。
 *     甜菜根额外有 1/3 概率不推进（官方 "each growth tick has a 1/3 chance of not advancing"）。
 *   - 随机刻频率：原版每个 16³ section 每游戏刻 3 次。本实现按登记集合等价换算
 *     （单格每 tick 概率 = 3/4096），因此成熟时间与官方量级一致：
 *     9 点满水单阶段约 3.4 分钟（7 阶段 ≈ 24 分钟），孤立干耕地单阶段约 30 分钟。
 *   - 茎结瓜（官方 StemBlock / /w/Melon_Seeds）：茎成熟（age 7）后随机刻尝试在水平邻格
 *     生成果实——目标格为空气、其下为泥土/草方块/耕地（官方 supported 列表在本项目的子集）；
 *     「If a melon is already occupying a spot adjacent to a stem it does not grow more melons
 *     until the melon is removed」→ 本实现以「茎旁已有同类果实则跳过」实现（收获后可再结）。
 *     果实生成无光照门槛（官方光照 9 只约束茎的生长阶段）。
 *   - 骨粉：随机推进 2-5 个阶段（官方：bone meal increases growth stage by 2-5；对茎只加速
 *     茎生长、不直接结果，官方 /w/Melon_Seeds）。
 *   - 甘蔗（官方 /w/Sugar_Cane）：随机刻推进 age 0-15，age 15 的顶端甘蔗在柱高 < 3 时向上
 *     长一格（平均 16 次随机刻 1 格），光照无关；本实现不逐格存 age——以每次随机刻 1/16
 *     概率等价。破坏任一格时上方整串逐格各掉 1 甘蔗（world.setBlock 依附物递归 + notifyCrops
 *     掉落钩子）；Java 版骨粉对甘蔗无效（Bedrock 才有，见 wiki，本实现遵循 Java）。
 *   - 收获：小麦成熟 = 小麦 1 + 种子 1-4；胡萝卜/马铃薯成熟 = 固定 2 + 3 次 4/7 追加，
 *     马铃薯另有 2% 毒马铃薯；未成熟 = 该作物 1 个（小麦未成熟只掉 1 种子）；
 *     甜菜根成熟 = 甜菜根 1 + 种子 1-4（官方 1 + Binomial(3, 4/7)，均值 2 5/7）；
 *     茎 0-3 枚种子随 age 增大（见 blocks.ts cropDrops）。
 *
 * 简化（文档化，与原版的已知差异）：
 *   - 耕地湿度不是原版的 neighborChanged 驱动，而是每 MOISTURE_TICK 秒巡检一次（有界批量）。
 *   - 作物登记集合上限 MAX_TRACKED；超出后新作物不参与随机刻（不会生长，但可正常收获）。
 *   - 大农场（超过 CROP_TICK_BUDGET）按比例放大单格概率以保持平均速率，避免只长前 N 格。
 *   - 耕地按整格实心方块处理（原版 15/16 高、不可生成生物）。
 *   - 甘蔗不实现「邻水消失/支撑被挖后枯死」的 block-update 判定（只在被破坏时掉落）。
 *   - 未实现：活塞破坏耕地、雪落顶面、末影人传送踩踏、生物踩踏（仅玩家坠落）、
 *     兔子啃食、时运附魔加成。
 *   - 蜜蜂授粉（R10-G 全局随机株 → R54 坐标化 30% 推进一阶段，见 pollinateCropAt）与
 *     西瓜/南瓜茎果自动断蒂（结果 30s 后掉果实本体、茎保留再结——官方无此机制，
 *     任务授权 QoL 近似）在本文件落地。
 *   - R67 农业 III：甜浆果丛（ext 921，4 生长阶段走运行时侧表 berryStages + 右键采集掉
 *     1-3 甜浆果回阶段 2 + 骨粉 +1 阶段）与仙人掌自动收获（ext 929，随机刻生长走甘蔗
 *     1/16 等价 + 柱高 ≥ 2 顶段 30s 自动断蒂掉绿染料 IT_DYE_GREEN，底段永不自毁）；
 *     ext 作物登记由 notifyCrops（放置路径）+ sweepExtCrops（读档/重载周期兜底）双入口。
 */
import { AIR, DIRT, GRASS, GRASS_JUNGLE, GRASS_SWAMP, MELON, PUMPKIN, SAND, SUGAR_CANE, SOLID, WATER,
  cropDrops, cropKindOf, cropMaxStageOf, cropOfStage, cropStageOf, CROP_BEETROOT, CROP_MELON_STEM, CROP_PUMPKIN_STEM, CROP_MAX_STAGE,
  farmlandOf, growthChance, growthPoints, hydratedByWater, isCrop, isFarmland, isPlant, moistureOf,
  SWEET_BERRY_BUSH, CACTUS, IT_SWEET_BERRIES, IT_DYE_GREEN,
  MUSHROOM_RED, MUSHROOM_BROWN, isMushroomPlant, KELP, isKelp, COCOA_BASE, COCOA_END, isCocoa, cocoaAgeOf, cocoaFaceOf, cocoaId,
  BAMBOO, BAMBOO_SHOOT, isBamboo, isBambooShoot, GLOW_VINE, GLOW_VINE_BERRIES, isGlowVine, glowVineHasBerries, glowVineOf,
  attachedPlantSupportOk, IT_KELP, IT_COCOA_BEANS, IT_BAMBOO, IT_BAMBOO_SHOOT, IT_GLOW_BERRIES,
  IT_MUSHROOM_RED, IT_MUSHROOM_BROWN,
  isNetherWartPlant, netherWartStageOf, netherWartOfStage, NETHER_WART_MAX_STAGE, SOUL_SAND } from './blocks'; // R83 下界疣
import { cocoaDropCount, glowBerryDropCount, sweetBerryDropCount, giantMushroomLayout, giantMushroomAirCells } from './agri_rules';
import { creative } from './config';
import { chunks, ckey, getBlock, setBlock } from './world';
import { extCellsArray } from './ext_registry'; // 第0波：ext 作物重登记走增量登记表
import { spawnDrop } from './fx';
import { playNoise } from './audio';
import { getLightRaw } from './lighting';
import { wCur } from './weather';


/* ============================================================
   常量与登记
============================================================ */
const GAME_TICK = 1 / 20;             // 模拟刻（20 tick/s，与 fluid.ts 同规约）
const RANDOM_TICKS_PER_SECTION = 3;   // 官方：每个 16³ section 每游戏刻 3 次随机刻
const SECTION_VOLUME = 4096;          // 16³
const CROP_TICK_BUDGET = 512;         // 每游戏刻最多检查的作物数（超出按比例放大单格概率）
const MAX_CATCHUP_TICKS = 4;          // 单帧最多补算的游戏刻数（长卡顿后不追算）
const MOISTURE_TICK = 3.0;            // 耕地湿度/退化巡检周期（秒，简化实现）
const MOISTURE_BUDGET = 64;           // 每周期最多处理的耕地数
const MAX_TRACKED = 16384;            // 登记上限（防止巨量农场拖慢模拟）
/** ext 作物重登记的单周期遍历预算（登记表上限 32768；3s 周期按游标轮转覆盖）。 */
const EXT_CROP_SWEEP_BUDGET = 4096;
let extCropCursor = 0;
const RAIN_ON = 0.3;                  // wCur.rain 超过该值视为下雨

const crops = new Set<number>();  // 作物位置（随机刻驱动）
const farms = new Set<number>();  // 耕地位置（湿度巡检驱动）
let cropArr: number[] = [];       // crops 的数组镜像（轮转游标用；集合变化后懒重建）
let cropDirty = true;
let cropCursor = 0;
let cropAcc = 0, farmAcc = 0;

/* —— 坐标打包/解包（与 fluid.ts 同规约：x/z ±32767，y ≤ 511）—— */
const pack = (x: number, y: number, z: number): number => (x & 0xFFFF) + (z & 0xFFFF) * 65536 + y * 4294967296;
const unpack = (k: number): [number, number, number] => {
  const y = Math.floor(k / 4294967296);
  const rem = k - y * 4294967296;
  const zr = Math.floor(rem / 65536);
  const xr = rem - zr * 65536;
  return [xr >= 32768 ? xr - 65536 : xr, y, zr >= 32768 ? zr - 65536 : zr];
};


/* ============================================================
   登记（world.setBlock 钩子 + 区块数据就绪扫描）
============================================================ */
/** 破坏方块的时运等级（interaction.breakBlock 在 setBlock 前写入；依附植物整串掉落共用）。
 *  globalThis 钩子是项目既有模式（redstone 的 __mcAnalogLevel 等），避免 crops → interaction 循环导入。 */
const harvestFortune = (): number => {
  const v = (globalThis as Record<string, unknown>).__mcBreakFortune;
  return typeof v === 'number' ? v : 0;
};
export function notifyCrops(x: number, y: number, z: number, oldT: number, newT: number): void {
  const k = pack(x, y, z);
  // R67/R85：ext 作物（甜浆果丛/仙人掌/蘑菇/海带/可可果/竹/洞穴藤蔓）与 u8 作物/甘蔗同入随机刻登记集合
  if (isCrop(newT) || newT === SUGAR_CANE || newT === SWEET_BERRY_BUSH || newT === CACTUS
    || isMushroomPlant(newT) || isKelp(newT) || isCocoa(newT) || isBamboo(newT) || isGlowVine(newT)
    || isNetherWartPlant(newT)) {
    if (crops.size < MAX_TRACKED) { crops.add(k); cropDirty = true; }
  }
  else if (crops.delete(k)) cropDirty = true;
  if (isFarmland(newT)) { if (farms.size < MAX_TRACKED) farms.add(k); }
  else farms.delete(k);
  // R67：丛被移除 → 阶段侧表清理；仙人掌被移除 → 该格自动断蒂登记作废
  if (oldT === SWEET_BERRY_BUSH && newT !== SWEET_BERRY_BUSH) berryStages.delete(k);
  if (oldT === CACTUS && newT !== CACTUS) cactusBreaks.delete(`${x},${y},${z}`);
  // 甘蔗整串掉落（官方 Sugar Cane：破坏任一格，整串随依附物递归逐格各掉 1 甘蔗）。
  // blockLoot(SUGAR_CANE) 不掉（避免玩家直接挖的那格双份）：每格甘蔗的掉落统一走本钩子，
  // 包括玩家直接破坏格（world.setBlock → 依附物递归自上而下逐格 setBlock(AIR) → 每格触发一次）。
  // 创造模式不掉落（与 interaction 的创造无掉落口径一致）。
  if (oldT === SUGAR_CANE && newT === AIR && !creative) {
    spawnDrop(x + 0.5, y + 0.3, z + 0.5, SUGAR_CANE);
  }
  // R85：柱状/挂藤/可可果掉落统一走本钩子（blockLoot 返回空，避免玩家直接挖的那格双份）：
  //  - 海带/竹 → 每格 1 个本体；竹笋 → 1 竹笋；
  //  - 洞穴藤蔓：有浆果掉 1-2（时运加成），无浆果不掉（官方无剪刀不掉藤）；
  //  - 可可果：按 age 1/2/3 + 时运（cocoaDropCount）。
  if (newT === AIR && !creative) {
    if (oldT === KELP) spawnDrop(x + 0.5, y + 0.3, z + 0.5, IT_KELP);
    else if (oldT === MUSHROOM_RED) spawnDrop(x + 0.5, y + 0.3, z + 0.5, IT_MUSHROOM_RED);
    else if (oldT === MUSHROOM_BROWN) spawnDrop(x + 0.5, y + 0.3, z + 0.5, IT_MUSHROOM_BROWN);
    else if (oldT === BAMBOO) spawnDrop(x + 0.5, y + 0.3, z + 0.5, IT_BAMBOO);
    else if (oldT === BAMBOO_SHOOT) spawnDrop(x + 0.5, y + 0.3, z + 0.5, IT_BAMBOO_SHOOT);
    else if (isGlowVine(oldT)) {
      const n = glowBerryDropCount(glowVineHasBerries(oldT), harvestFortune());
      for (let i = 0; i < n; i++) spawnDrop(x + 0.5, y + 0.3, z + 0.5, IT_GLOW_BERRIES);
    } else if (isCocoa(oldT)) {
      const n = cocoaDropCount(cocoaAgeOf(oldT), harvestFortune());
      for (let i = 0; i < n; i++) spawnDrop(x + 0.5, y + 0.3, z + 0.5, IT_COCOA_BEANS);
    }
  }
}
/* 方块 ID → 登记类别位（1=作物/可生长植株，2=耕地）。u16 ID 全域查表，懒构建一次。
 * 扫描热路径原先每格 5 个谓词（含多次比较），改为一次类型化数组读取。 */
let CROP_FLAG: Uint8Array | null = null;
function cropFlags(): Uint8Array {
  if (CROP_FLAG) return CROP_FLAG;
  const f = new Uint8Array(65536);
  for (let id = 0; id < 65536; id++) {
    if (isCrop(id) || id === SUGAR_CANE || isGlowVine(id) || isNetherWartPlant(id)) f[id] = 1;
    else if (isFarmland(id)) f[id] = 2;
  }
  CROP_FLAG = f;
  return f;
}
/** 区块数据就绪后登记其中全部耕地/作物（世界生成/存档回放不走 setBlock，需扫描登记）。
 *  maxY 为该区块最高非空气方块（computeTops 已算好）：作物/耕地不可能在其之上，
 *  只扫到 maxY+1 层即可，把每区块固定 131072 格的全高扫描降到地形实际高度（通常 4-6× 更少）。 */
export function registerChunkCrops(cx: number, cz: number, data: Uint16Array, maxY?: number): void { // 第0波：u16 方块数据
  const cells = maxY === undefined ? data.length : Math.min(data.length, (Math.max(0, maxY | 0) + 1) * 256);
  const flags = cropFlags();
  for (let i = 0; i < cells; i++) {
    const f = flags[data[i]];
    if (!f) continue;
    const y = (i / 256) | 0, rem = i - y * 256;
    const k = pack(cx * 16 + (rem % 16), y, cz * 16 + ((rem / 16) | 0));
    if (f === 1) { if (crops.size < MAX_TRACKED) { crops.add(k); cropDirty = true; } }
    else if (farms.size < MAX_TRACKED) farms.add(k);
  }
}


/* ============================================================
   生长模型（官方 CropBlock.getGrowthSpeed 语义，纯函数在 blocktables.ts）
============================================================ */
export { growthPoints, growthChance } from './blocks';


/* ============================================================
   单格规则
============================================================ */
/** 耕地（任意湿度）→ 泥土；上方作物按常规掉落（踩踏 / 顶面被固块覆盖 / 支撑破坏共用）。 */
export function trampleFarmland(x: number, y: number, z: number): void {
  dropCropAbove(x, y, z);
  setBlock(x, y, z, DIRT);
  playNoise(0.09, 'lowpass', 380, 0.11);
}
export function dropCropAbove(x: number, y: number, z: number): void {
  const above = getBlock(x, y + 1, z);
  if (!isCrop(above)) return;
  for (const d of cropDrops(above)) {
    for (let i = 0; i < d.count; i++) spawnDrop(x + 0.5, y + 0.3, z + 0.5, d.type);
  }
}
/** 作物失去支撑（下方不是耕地）→ 破坏并掉常规掉落（官方：supporting farmland breaks）。 */
function uprootCrop(x: number, y: number, z: number, t: number): void {
  for (const d of cropDrops(t)) {
    for (let i = 0; i < d.count; i++) spawnDrop(x + 0.5, y + 0.3, z + 0.5, d.type);
  }
  setBlock(x, y, z, AIR);
}
function tickFarmland(x: number, y: number, z: number, raining: boolean): void {
  const t = getBlock(x, y, z);
  if (!isFarmland(t)) { farms.delete(pack(x, y, z)); return; }
  const above = getBlock(x, y + 1, z);
  // 顶面被固块覆盖 → 任意湿度都退化（官方：南瓜/西瓜生长、树生长、雪落等）
  if (above !== AIR && !isCrop(above) && SOLID[above]) {
    trampleFarmland(x, y, z);
    return;
  }
  const m = moistureOf(t);
  if (raining || hydratedByWater(getBlock, x, y, z)) {
    if (m !== 7) setBlock(x, y, z, farmlandOf(7));
    return;
  }
  if (m > 0) { setBlock(x, y, z, farmlandOf(m - 1)); return; }
  // 干燥且上方无作物 → 退化泥土（官方规则）
  if (!isCrop(above)) setBlock(x, y, z, DIRT);
}
/** 甘蔗随机刻（官方 Sugar Cane：age 0-15 逐随机刻推进，age 15 的顶端在柱高 < 3 时长出一格，
 *  平均 16 次随机刻 1 格、光照无关；本实现不逐格存 age——以每次随机刻 1/16 概率等价，
 *  自然生长上限 3 格）。 */
function tickSugarcane(x: number, y: number, z: number, force: boolean): void {
  if (getBlock(x, y + 1, z) !== AIR) return; // 只处理顶端甘蔗
  if (!force && Math.random() >= 1 / 16) return;
  let bottom = y;
  while (bottom > 0 && getBlock(x, bottom - 1, z) === SUGAR_CANE) bottom--;
  if (y - bottom + 1 >= 3) return;           // 自然生长上限 3 格
  setBlock(x, y + 1, z, SUGAR_CANE);
}

const HORIZ: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
/** 茎结瓜（官方 StemBlock：成熟茎随机刻时尝试在水平邻格生成果实——目标格为空气、
 *  其下为泥土/草方块/耕地（官方 supported 列表在本项目方块集中的子集）；
 *  茎旁已有同类果实则跳过 = 官方「一茎同时至多一果，收获后可再结」。 */
function tryGrowFruit(kind: number, x: number, y: number, z: number): void {
  const fruit = kind === CROP_MELON_STEM ? MELON : PUMPKIN;
  for (const [dx, dz] of HORIZ) if (getBlock(x + dx, y, z + dz) === fruit) return;
  const [dx, dz] = HORIZ[Math.floor(Math.random() * 4)];
  const tx = x + dx, tz = z + dz;
  if (getBlock(tx, y, tz) !== AIR) return;
  const below = getBlock(tx, y - 1, tz);
  if (below !== DIRT && below !== GRASS && below !== GRASS_SWAMP && below !== GRASS_JUNGLE && !isFarmland(below)) return;
  setBlock(tx, y, tz, fruit);
  scheduleFruitBreak(tx, y, tz, fruit); // R54 QoL：结果 30s 后自动断蒂掉落（茎保留再结）
}
/* —— R54 农业 QoL：茎果自动断蒂（西瓜/南瓜成熟后自动掉落，茎保留再结——AFK 农场闭环）——
 * 官方 StemBlock 无此机制（瓜需玩家/活塞采集）；任务授权的 QoL 近似：结果后 30s 自动
 * 断蒂掉落果实本体（西瓜掉 MELON 方块、南瓜掉 PUMPKIN 方块——比手工挖的 3-7 片更省事，
 * 边界注明）。创造模式不掉落（与 notifyCrops 甘蔗整串掉落同口径）。 */
const FRUIT_BREAK_SECONDS = 30;
const fruitBreaks = new Map<string, { t: number; fruit: number; x: number; y: number; z: number }>();
function scheduleFruitBreak(x: number, y: number, z: number, fruit: number): void {
  fruitBreaks.set(`${x},${y},${z}`, { t: FRUIT_BREAK_SECONDS, fruit, x, y, z });
}
/** 到点断蒂：果实仍在原位 → 破坏 + 掉果实本体；已被破坏/替换 → 定时器作废。 */
function popFruit(x: number, y: number, z: number, fruit: number): void {
  if (getBlock(x, y, z) !== fruit) return;
  setBlock(x, y, z, AIR);
  if (!creative) spawnDrop(x + 0.5, y + 0.3, z + 0.5, fruit);
}
function processFruitBreaks(dt: number): void {
  if (fruitBreaks.size === 0) return;
  for (const [k, fb] of fruitBreaks) {
    fb.t -= dt;
    if (fb.t <= 0) { popFruit(fb.x, fb.y, fb.z, fb.fruit); fruitBreaks.delete(k); }
  }
}
/** 测试钩子：当前待断蒂果实数。 */
export function pendingFruitBreaks(): number { return fruitBreaks.size; }
/** 测试钩子：立即结算全部待断蒂果实（跳过 30s 计时），返回实际掉落格数。 */
export function forceFruitBreaks(): number {
  let n = 0;
  for (const fb of fruitBreaks.values()) {
    const before = getBlock(fb.x, fb.y, fb.z);
    popFruit(fb.x, fb.y, fb.z, fb.fruit);
    if (getBlock(fb.x, fb.y, fb.z) !== before) n++;
  }
  fruitBreaks.clear();
  return n;
}

/* —— R67 农业 III：甜浆果丛（官方 /w/Sweet_Berry_Bush，ext 921）——
 * 4 个生长阶段（0 幼株 → 3 成熟），阶段侧表 berryStages（键 = 打包坐标；ext 单 ID 无法承载
 * 4 阶段编码，与蜂巢蜜_level hiveHoney 同款运行时侧表——读档归零边界，丛回幼株重新生长，
 * 重登记由 sweepExtCrops 周期扫描兜底）。随机刻生长走作物族同款生长概率（耕地湿度点数），
 * 无光照门槛（官方浆果丛生长不受 light 9 约束——/w/Sweet_Berry_Bush 无光照条件）。
 * 右键采集：成熟丛掉 1-3 甜浆果并回到阶段 2（官方 harvest → age 2；本批口径 1-3）；
 * 骨粉推进 1 阶段（官方 bone meal advances one stage）。 */
const berryStages = new Map<number, number>();
/** 测试钩子/渲染查询：该格甜浆果丛当前阶段（0-3；未登记默认 0 幼株）。 */
export function berryStageOf(x: number, y: number, z: number): number { return berryStages.get(pack(x, y, z)) ?? 0; }
function tickBerryBush(x: number, y: number, z: number, force: boolean): void {
  const k = pack(x, y, z);
  const stage = berryStages.get(k) ?? 0;
  if (stage >= 3) return;
  if (!isFarmland(getBlock(x, y - 1, z))) return; // 只在耕地上生长（任务口径；官方为泥土/耕地族子集）
  if (!force && Math.random() >= growthChance(growthPoints(getBlock, x, y, z))) return;
  berryStages.set(k, stage + 1);
}
/** 骨粉（官方 bone meal：推进 1 个生长阶段）：未成熟 → 阶段 +1 返回 true；已成熟/非丛 → false。 */
export function bonemealBerryBush(x: number, y: number, z: number): boolean {
  if (getBlock(x, y, z) !== SWEET_BERRY_BUSH) return false;
  const k = pack(x, y, z);
  const stage = berryStages.get(k) ?? 0;
  if (stage >= 3) return false;
  berryStages.set(k, stage + 1);
  return true;
}
/** 右键采集（官方 harvest：成熟丛掉浆果并回到 age 2）：未成熟 → 0 无掉落。
 *  random 可注入（契约确定性对拍）；创造模式不掉落（与 popFruit 同口径）。 */
export function harvestSweetBerries(x: number, y: number, z: number, random: () => number = Math.random,
  fortune = 0): number {
  if (getBlock(x, y, z) !== SWEET_BERRY_BUSH) return 0;
  const k = pack(x, y, z);
  if ((berryStages.get(k) ?? 0) < 3) return 0;
  const n = sweetBerryDropCount(fortune, random); // 基础 1-3；时运每级最多 +1（R85）
  berryStages.set(k, 2);
  if (!creative) for (let i = 0; i < n; i++) spawnDrop(x + 0.5, y + 0.3, z + 0.5, IT_SWEET_BERRIES);
  return n;
}

/* —— R67 仙人掌自动收获（ext 929，同瓜果断蒂 QoL 口径）——
 * 官方 Cactus（/w/Cactus）：随机刻生长 1 格、柱高上限 3、底段须坐在沙子上。本项目此前无
 * 仙人掌方块（orbs.ts 记录为边界），本批以 ext 929 注册：生长走甘蔗同款「每随机刻 1/16
 * 概率等价」；顶段（柱高 ≥ 2）登记自动断蒂——30s 后破坏该段并掉 1 仙人掌绿染色 IT_DYE_GREEN
 * （官方仙人掌 → 绿染料的产物直落，AFK 农场闭环——任务授权 QoL，同西瓜/南瓜断蒂边界；
 * 柱高 ≥ 2 才登记，底段永不自毁，农场可持续）。创造模式不掉落（与 popFruit 同口径）。 */
function tickCactus(x: number, y: number, z: number, force: boolean): void {
  if (getBlock(x, y + 1, z) !== AIR) return; // 只处理顶端仙人掌
  let bottom = y;
  while (bottom > 0 && getBlock(x, bottom - 1, z) === CACTUS) bottom--;
  const height = y - bottom + 1;
  if (height >= 2 && !cactusBreaks.has(`${x},${y},${z}`)) scheduleCactusBreak(x, y, z); // 柱高 ≥ 2：顶段自动收获登记（去重防计时重置）
  if (height >= 3) return;                          // 自然生长上限 3（官方）
  if (getBlock(x, bottom - 1, z) !== SAND) return;  // 官方：底段须坐在沙子上
  if (!force && Math.random() >= 1 / 16) return;    // 甘蔗同款 1/16 等价（不逐格存 age）
  setBlock(x, y + 1, z, CACTUS);
  scheduleCactusBreak(x, y + 1, z); // 新顶段（柱高 ≥ 2）立即登记自动断蒂——不必等下一次随机刻命中
}
const CACTUS_BREAK_SECONDS = 30; // 同 FRUIT_BREAK_SECONDS（断蒂 QoL 统一口径）
const cactusBreaks = new Map<string, { t: number; x: number; y: number; z: number }>();
function scheduleCactusBreak(x: number, y: number, z: number): void {
  cactusBreaks.set(`${x},${y},${z}`, { t: CACTUS_BREAK_SECONDS, x, y, z });
}
/** 到点断蒂：顶段仍在原位 → 破坏 + 掉仙人掌绿染色；已被破坏/替换 → 定时器作废。 */
function popCactus(x: number, y: number, z: number): void {
  if (getBlock(x, y, z) !== CACTUS) return;
  setBlock(x, y, z, AIR);
  if (!creative) spawnDrop(x + 0.5, y + 0.3, z + 0.5, IT_DYE_GREEN);
}
function processCactusBreaks(dt: number): void {
  if (cactusBreaks.size === 0) return;
  for (const [k, cb] of cactusBreaks) {
    cb.t -= dt;
    if (cb.t <= 0) { popCactus(cb.x, cb.y, cb.z); cactusBreaks.delete(k); }
  }
}
/** 测试钩子：当前待自动断蒂仙人掌顶段数。 */
export function pendingCactusBreaks(): number { return cactusBreaks.size; }
/** 测试钩子：立即结算全部待断蒂仙人掌顶段（跳过 30s 计时），返回实际掉落格数。 */
export function forceCactusBreaks(): number {
  let n = 0;
  for (const cb of cactusBreaks.values()) {
    const before = getBlock(cb.x, cb.y, cb.z);
    popCactus(cb.x, cb.y, cb.z);
    if (getBlock(cb.x, cb.y, cb.z) !== before) n++;
  }
  cactusBreaks.clear();
  return n;
}
/** R67：ext 登记表中的仙人掌/甜浆果丛重新登记——读档编辑回放（applyChunkEdits）与缓存重建
 *  直接写旁表、不经过 notifyCrops，卸载重载后若不扫描，ext 作物将永久停止随机刻。
 *  第0波：走 ext_registry 增量登记表（此前 3s 周期全扫 chunks.values() × 全部 ext 条目）；
 *  与耕地巡检同拍（MOISTURE_TICK 3s）执行，登记表稀疏，代价与已放置的 ext 作物数同阶。 */
function sweepExtCrops(): void {
  const registry = extCellsArray();
  const n = registry.length;
  if (!n) return;
  const scanned = Math.min(n, EXT_CROP_SWEEP_BUDGET);
  const full = crops.size >= MAX_TRACKED;
  for (let i = 0; i < scanned; i++) {
    const [cellKey, t] = registry[(extCropCursor + i) % n]!;
    if (t !== CACTUS && t !== SWEET_BERRY_BUSH
      && !isMushroomPlant(t) && !isKelp(t) && !isCocoa(t) && !isBamboo(t) && !isGlowVine(t)) continue;
    if (full) break; // 登记已满：本周期不再入表（游标仍推进，避免固定段饿死）
    const [x, y, z] = cellKey.split(',').map(Number);
    const k = pack(x, y, z);
    if (!crops.has(k)) { crops.add(k); cropDirty = true; }
  }
  extCropCursor = (extCropCursor + scanned) % n;
}

/* —— R85（第7波）：蘑菇 / 海带 / 可可果 / 竹 / 洞穴藤蔓随机刻 ——
 * 全部为 ext 旁表方块：阶段编码进 ID（可可果 age、藤蔓有果态、竹笋/竹）或堆叠高度（海带/竹），
 * setBlock 变化天然触发网格重建（redstone_ext.syncSweep 按 meshTypes 变化换几何）。
 * 登记集合沿用 crops Set（notifyCrops/sweepExtCrops 双入口），预算与既有作物一致。 */
/** 同族柱高（含当前格，向下扫描；海带/竹共用）。 */
function columnHeight(x: number, y: number, z: number, t: number): number {
  let h = 1, yy = y - 1;
  while (yy > 0 && getBlock(x, yy, z) === t) { h++; yy--; }
  return h;
}
/** ext 植物失去支撑 → 移除（掉落由 notifyCrops 统一处理）。 */
function uprootExtPlant(x: number, y: number, z: number): void {
  setBlock(x, y, z, AIR);
}
/* R83 下界疣：只长在灵魂沙上（不受光照限制），每次随机刻 1/10 推进 1 阶段；
 * 骨粉与成熟收获在 interaction；破坏支撑由 world.setBlock 依附物级联处理。 */
function tickNetherWart(x: number, y: number, z: number, force: boolean): void {
  const t = getBlock(x, y, z);
  const st = netherWartStageOf(t);
  if (st < 0) return;
  if (getBlock(x, y - 1, z) !== SOUL_SAND) { setBlock(x, y, z, AIR); return; }
  if (st >= NETHER_WART_MAX_STAGE) return;
  if (!force && Math.random() >= 1 / 10) return;
  setBlock(x, y, z, netherWartOfStage(st + 1));
}
/** 蘑菇：光照 < 13 时缓慢向邻近可站立格扩散（官方蘑菇在暗处扩散；本项目 1/25/随机刻）。 */
function tickMushroom(x: number, y: number, z: number, force: boolean): void {
  const t = getBlock(x, y, z);
  if (!isMushroomPlant(t)) return;
  if (!attachedPlantSupportOk(getBlock, x, y, z, t)) { uprootExtPlant(x, y, z); return; }
  if (!force && Math.random() >= 1 / 25) return;
  const lv = getLightRaw(x, y, z);
  if (Math.max(lv >> 4, lv & 15) >= 13) return; // 光照 ≥13 停止扩散（官方蘑菇需暗处）
  const dirs: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const [dx, dz] = dirs[Math.floor(Math.random() * 4)] ?? dirs[0]!;
  const tx = x + dx, tz = z + dz;
  if (getBlock(tx, y, tz) !== AIR) return;
  if (!attachedPlantSupportOk(getBlock, tx, y, tz, t)) return;
  setBlock(tx, y, tz, t);
}
/** 海带：顶端上方为水且柱高 < 26 时 1/10 概率向上长一格（官方 Kelp 水中柱状）。 */
function tickKelp(x: number, y: number, z: number, force: boolean): void {
  if (getBlock(x, y, z) !== KELP) return;
  if (!attachedPlantSupportOk(getBlock, x, y, z, KELP)) { uprootExtPlant(x, y, z); return; }
  if (getBlock(x, y + 1, z) !== WATER) return; // 只处理顶端（上方水/非海带）
  if (columnHeight(x, y, z, KELP) >= 26) return;
  if (!force && Math.random() >= 1 / 10) return;
  setBlock(x, y + 1, z, KELP);
}
/** 可可果：age 0→1→2（1/5 概率/随机刻；force 直推）；失去原木支撑 → 移除掉落。 */
function tickCocoa(x: number, y: number, z: number, force: boolean): void {
  const t = getBlock(x, y, z);
  if (!isCocoa(t)) return;
  if (!attachedPlantSupportOk(getBlock, x, y, z, t)) { uprootExtPlant(x, y, z); return; }
  const age = cocoaAgeOf(t);
  if (age >= 2) return;
  if (!force && Math.random() >= 1 / 5) return;
  setBlock(x, y, z, cocoaId(age + 1, cocoaFaceOf(t)));
}
/** 竹：竹笋 → 1 格竹（随机刻 + 骨粉）；竹顶上方空气且柱高 < 12 → 1/16 概率长高一格。 */
function tickBamboo(x: number, y: number, z: number, force: boolean): void {
  const t = getBlock(x, y, z);
  if (!isBamboo(t)) return;
  if (!attachedPlantSupportOk(getBlock, x, y, z, t)) { uprootExtPlant(x, y, z); return; }
  if (isBambooShoot(t)) {
    if (!force && Math.random() >= 1 / 8) return;
    if (getBlock(x, y + 1, z) === AIR) setBlock(x, y, z, BAMBOO);
    return;
  }
  if (getBlock(x, y + 1, z) !== AIR) return; // 只处理顶端竹
  if (columnHeight(x, y, z, BAMBOO) >= 12) return;
  if (!force && Math.random() >= 1 / 16) return;
  setBlock(x, y + 1, z, BAMBOO);
}
/** 洞穴藤蔓：顶段向下生长（1/12）或未结果时重新结果（1/20）；有果亮度 14。 */
function tickGlowVine(x: number, y: number, z: number, force: boolean): void {
  const t = getBlock(x, y, z);
  if (!isGlowVine(t)) return;
  if (!attachedPlantSupportOk(getBlock, x, y, z, t)) { uprootExtPlant(x, y, z); return; }
  const has = glowVineHasBerries(t);
  if (!has && force) { setBlock(x, y, z, GLOW_VINE_BERRIES); return; }
  if (getBlock(x, y - 1, z) === AIR && !has) {
    if (force || Math.random() < 1 / 12) { if (columnHeightDown(x, y, z) < 12) setBlock(x, y - 1, z, GLOW_VINE); return; }
  }
  if (!has && (force || Math.random() < 1 / 20)) setBlock(x, y, z, GLOW_VINE_BERRIES);
}
function columnHeightDown(x: number, y: number, z: number): number {
  let h = 1, yy = y + 1;
  while (yy < 512 && getBlock(x, yy, z) === GLOW_VINE) { h++; yy++; }
  return h;
}
/** 右键采集发光浆果：有果 → 掉 1-2（时运加成）并回到无果态；无果 → 0（不消耗）。 */
export function harvestGlowBerries(x: number, y: number, z: number, random: () => number = Math.random,
  fortune = 0): number {
  const t = getBlock(x, y, z);
  if (!isGlowVine(t) || !glowVineHasBerries(t)) return 0;
  const n = glowBerryDropCount(true, fortune, random);
  setBlock(x, y, z, GLOW_VINE);
  if (!creative) for (let i = 0; i < n; i++) spawnDrop(x + 0.5, y + 0.3, z + 0.5, IT_GLOW_BERRIES);
  return n;
}
/** 骨粉催熟巨型蘑菇：空间检查（柄 3 + 盖 3×3×2 全为空气/植物）通过则建结构并返回 true。 */
export function growGiantMushroom(x: number, y: number, z: number): boolean {
  const t = getBlock(x, y, z);
  if (!isMushroomPlant(t)) return false;
  for (const [dx, dy, dz] of giantMushroomAirCells()) {
    const cur = getBlock(x + dx, y + dy, z + dz);
    if (cur !== AIR && !isPlant(cur)) return false;
  }
  const red = t === MUSHROOM_RED;
  for (const b of giantMushroomLayout(red)) setBlock(x + b.dx, y + b.dy, z + b.dz, b.type);
  return true;
}
/** 骨粉对竹子/竹笋/洞穴藤蔓/海带/可可果：成功返回 true（交互层统一消耗骨粉）。 */
export function bonemealWave7Plant(x: number, y: number, z: number): boolean {
  const t = getBlock(x, y, z);
  // 海带：官方 /w/Kelp「grows ... from bone meal usage」——顶端上方为水且柱高 < 26 时长一格。
  if (t === KELP) {
    if (getBlock(x, y + 1, z) !== WATER || columnHeight(x, y, z, KELP) >= 26) return false;
    setBlock(x, y + 1, z, KELP);
    return true;
  }
  // 可可果：官方 /w/Cocoa「Bone meal can be used to force the cocoa pod forward by one growth stage」。
  if (isCocoa(t)) {
    const age = cocoaAgeOf(t);
    if (age >= 2 || !attachedPlantSupportOk(getBlock, x, y, z, t)) return false;
    setBlock(x, y, z, cocoaId(age + 1, cocoaFaceOf(t)));
    return true;
  }
  if (isBambooShoot(t)) {
    if (getBlock(x, y + 1, z) !== AIR) return false;
    setBlock(x, y, z, BAMBOO);
    return true;
  }
  if (t === BAMBOO) {
    let h = columnHeight(x, y, z, BAMBOO);
    if (getBlock(x, y + 1, z) !== AIR || h >= 12) return false;
    for (let i = 0; i < 2 + Math.floor(Math.random() * 3) && h < 12; i++, h++) setBlock(x, y + 1 + i, z, BAMBOO);
    return true;
  }
  if (isGlowVine(t)) {
    if (!glowVineHasBerries(t)) { setBlock(x, y, z, GLOW_VINE_BERRIES); return true; }
    if (getBlock(x, y - 1, z) === AIR && columnHeightDown(x, y, z) < 12) {
      setBlock(x, y - 1, z, GLOW_VINE);
      return true;
    }
  }
  return false;
}

/** 一次随机刻命中后的处理（生长概率已由 growthChance 决定）。 */
function tickCrop(x: number, y: number, z: number, force = false): void {
  const t = getBlock(x, y, z);
  if (t === SUGAR_CANE) { tickSugarcane(x, y, z, force); return; }
  if (t === SWEET_BERRY_BUSH) { tickBerryBush(x, y, z, force); return; } // R67：甜浆果丛（阶段侧表推进）
  if (t === CACTUS) { tickCactus(x, y, z, force); return; }              // R67：仙人掌（生长 + 顶段自动收获登记）
  if (isMushroomPlant(t)) { tickMushroom(x, y, z, force); return; }      // R85
  if (isKelp(t)) { tickKelp(x, y, z, force); return; }                   // R85
  if (isCocoa(t)) { tickCocoa(x, y, z, force); return; }                 // R85
  if (isBamboo(t)) { tickBamboo(x, y, z, force); return; }               // R85
  if (isGlowVine(t)) { tickGlowVine(x, y, z, force); return; }           // R85
  if (isNetherWartPlant(t)) { tickNetherWart(x, y, z, force); return; }  // R83
  if (!isCrop(t)) { crops.delete(pack(x, y, z)); return; }
  const below = getBlock(x, y - 1, z);
  if (!isFarmland(below)) { uprootCrop(x, y, z, t); return; } // 支撑消失：断裂掉落（成熟作物同样适用）
  const kind = cropKindOf(t);
  const stage = cropStageOf(t);
  const maxStage = cropMaxStageOf(kind); // 甜菜根官方 4 阶段（0-3），其余 0-7
  if (stage >= maxStage) {
    // 官方 StemBlock：成熟茎每次随机刻尝试结瓜（无光照门槛；果实生成不属于「生长」）。
    if (kind === CROP_MELON_STEM || kind === CROP_PUMPKIN_STEM) tryGrowFruit(kind, x, y, z);
    return;
  }
  const lv = getLightRaw(x, y, z);
  if (Math.max(lv >> 4, lv & 15) < 9) return; // 光照不足：停止生长（不破坏）
  const p = growthChance(growthPoints(getBlock, x, y, z));
  if (!force && Math.random() >= p) return;
  // 甜菜根：官方 "each growth tick has a 1/3 chance of not advancing the growth stage"
  if (kind === CROP_BEETROOT && !force && Math.random() < 1 / 3) return;
  setBlock(x, y, z, cropOfStage(kind, stage + 1));
}


/* ============================================================
   帧驱动（main 循环在 simulationActive 时调用；暂停即停）
============================================================ */
/* 每个游戏刻：从登记集合中轮转取 CROP_TICK_BUDGET 个作物，各自以 3/4096（大农场时按比例放大）
 * 的概率获得一次随机刻。轮转保证长农场里每一格机会均等，不会只长前 N 格。 */
function randomTickCrops(): void {
  const n = crops.size;
  if (n === 0) { cropArr = []; cropCursor = 0; cropDirty = false; return; }
  if (cropDirty) { cropArr = Array.from(crops); cropCursor = 0; cropDirty = false; }
  const budget = Math.min(n, CROP_TICK_BUDGET);
  // R8-B D234 官方 randomTickSpeed：倍率挂 gamerule（默认 1 = 官方 3/4096；0 = 停止生长）
  const rts = Math.max(0, Math.min(4096, ((globalThis as Record<string, unknown>).__randomTickSpeed as number | undefined) ?? 1));
  const pTick = (RANDOM_TICKS_PER_SECTION / SECTION_VOLUME) * (n / budget) * rts;
  for (let i = 0; i < budget; i++) {
    const k = cropArr[(cropCursor + i) % n];
    if (k === undefined) continue; // 本 tick 内集合已重建，尾部索引留到下一 tick
    if (Math.random() >= pTick) continue;
    const [x, y, z] = unpack(k);
    const cc = chunks.get(ckey(x >> 4, z >> 4));
    if (!cc || !cc.data) { crops.delete(k); cropDirty = true; continue; } // 区块已卸载：移除登记（重载时再登记）
    tickCrop(x, y, z);
  }
  cropCursor = (cropCursor + budget) % n;
}
function sweepFarmland(): void {
  if (farms.size === 0) return;
  let budget = MOISTURE_BUDGET;
  const raining = wCur.rain > RAIN_ON;
  for (const k of farms) {
    if (budget-- <= 0) break;
    const [x, y, z] = unpack(k);
    const cc = chunks.get(ckey(x >> 4, z >> 4));
    if (!cc || !cc.data) { farms.delete(k); continue; }
    tickFarmland(x, y, z, raining);
  }
}
export function updateCrops(dt: number): void {
  cropAcc += dt;
  for (let i = 0; i < MAX_CATCHUP_TICKS && cropAcc >= GAME_TICK; i++) {
    cropAcc -= GAME_TICK;
    randomTickCrops();
  }
  if (cropAcc > GAME_TICK) cropAcc = 0; // 超出补算上限的积压直接丢弃
  farmAcc += dt;
  if (farmAcc >= MOISTURE_TICK) { farmAcc -= MOISTURE_TICK; sweepFarmland(); sweepExtCrops(); } // R67：ext 作物重登记
  processFruitBreaks(dt); // R54：茎果 30s 自动断蒂计时（无果实登记时空转）
  processCactusBreaks(dt); // R67：仙人掌顶段 30s 自动断蒂计时（无登记时空转）
}
/* —— 测试钩子：清空登记（autotest 隔离用）—— */
export function resetCrops(): void { crops.clear(); farms.clear(); cropArr = []; cropDirty = true; cropCursor = 0; cropAcc = 0; farmAcc = 0; extCropCursor = 0; fruitBreaks.clear(); berryStages.clear(); cactusBreaks.clear(); }
/* —— 诊断：当前登记数量 —— */
export function cropTrackCount(): number { return crops.size; }
/** 测试钩子：强制让所有登记作物各推进 1 个阶段（跳过随机刻与生长概率，仍受光照/支撑限制）。 */
export function forceCropGrowth(): number {
  if (cropDirty) { cropArr = Array.from(crops); cropDirty = false; }
  let grown = 0;
  for (const k of cropArr) {
    const [x, y, z] = unpack(k);
    const before = getBlock(x, y, z);
    tickCrop(x, y, z, true);
    if (getBlock(x, y, z) !== before) grown++;
  }
  return grown;
}
(globalThis as Record<string, unknown>).__pollinateOneCrop = pollinateOneCrop;
/** R10-G D299 蜜蜂授粉：随机催熟一株已跟踪作物（force 路径，骨粉同族）；无作物返回 false。 */
export function pollinateOneCrop(): boolean {
  if (cropDirty) { cropArr = Array.from(crops); cropDirty = false; }
  if (cropArr.length === 0) return false;
  const k = cropArr[(Math.random() * cropArr.length) | 0];
  const [x, y, z] = unpack(k);
  const before = getBlock(x, y, z);
  tickCrop(x, y, z, true);
  return getBlock(x, y, z) !== before;
}
/** R54 官方 Bee fertilizes plants 的坐标化接口：该格是未成熟作物 → 推进且仅推进 1 个生长阶段
 *  （official：每次授粉 age +1；force 路径跳过随机刻概率，仍受支撑/光照/封顶约束）。
 *  非作物 / 已成熟 → false（30% 概率判定在 entities.ts 蜜蜂 AI 侧）。 */
export function pollinateCropAt(x: number, y: number, z: number): boolean {
  const t = getBlock(x, y, z);
  if (!isCrop(t)) return false;
  if (cropStageOf(t) >= cropMaxStageOf(cropKindOf(t))) return false;
  const before = t;
  tickCrop(x, y, z, true);
  return getBlock(x, y, z) !== before;
}
(globalThis as Record<string, unknown>).__mcPollinateCropAt = pollinateCropAt;
/** 骨粉催熟（interaction.ts 调用）：随机推进 2-5 个阶段，到 7 为止（官方：bone meal +2..5）。
 *  甜菜根的阶段钳制由 cropOfStage 分族完成（对 3 阶段甜菜根再喂骨粉停在成熟 ID）。 */
export function bonemealAdvance(stage: number): number {
  return Math.min(CROP_MAX_STAGE, stage + 2 + Math.floor(Math.random() * 4));
}
