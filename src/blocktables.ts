import { FAMILY_SOLID_IDS } from './wonder_r39_families.ts'; // 带 .ts：table_drift 的 Node 直连（strip-types）要求可解析扩展名

/* 方块注册表 —— 单一权威数据源（wasm 内核表 / 光照表 / 块 ID）
 * 设计约束：纯 TS、零依赖、零 DOM —— Node 24 类型剥离可直接 import（tools/table_drift_check.mjs）。
 *
 * 与 src/blocks.ts 的关系：blocks.ts 直接重导出这里的方块 ID，运行时名称、贴图、掉落和交互语义
 * 仍由 blocks.ts 维护；OPAQUE/EMISSION 的语义由 tools/table_drift_check.mjs 与本表逐项校验。
 */

/* ---- 块 ID（权威定义；blocks.ts 的 export const 与此一一对应） ---- */
export const AIR = 0, GRASS = 1, DIRT = 2, STONE = 3, LOG = 4, LEAVES = 5, WATER = 6, SAND = 7, BEDROCK = 8;
export const PLANKS = 9, COBBLE = 10, GLASS = 11, BRICKS = 12, GLOWSTONE = 13, GRAVEL = 14;
export const STONE_BRICKS = 15, SANDSTONE = 16, COAL_ORE = 17, IRON_ORE = 18, DIAMOND_ORE = 19;
export const TALL_GRASS = 20, DANDELION = 21, POPPY = 22, CANDLE = 23;
export const SNOW = 24, GRASS_SWAMP = 25, GRASS_JUNGLE = 26, ICE = 27, WHEAT = 28, CHEST = 29;
export const MOSS_COBBLE = 30, IRON_BLOCK = 31, GOLD_BLOCK = 32, DIAMOND_BLOCK = 33, QUARTZ = 34;
export const OBSIDIAN = 35, BOOKSHELF = 36, WOOL_WHITE = 37, WOOL_RED = 38, WOOL_BLUE = 39, PUMPKIN = 40;
export const TORCH = 41, TORCH_PX = 42, TORCH_NX = 43, TORCH_PZ = 44, TORCH_NZ = 45;
export const BED = 46; // 床（仅玩家放置；gen 表不含，镜像 blocks.ts 追加块）
export const FURNACE = 47; // 熔炉（仅玩家放置；镜像 blocks.ts 追加块）
export const LAVA = 48; // 熔岩（简化流体，15 级自发光；镜像 blocks.ts 追加块）
export const GOLD_ORE = 49, COPPER_ORE = 50, EMERALD_ORE = 51; // 新增矿石（镜像 blocks.ts 追加块）
export const COPPER_BLOCK = 52, EMERALD_BLOCK = 53; // 新增存储块（镜像 blocks.ts 追加块）
/* ---- 农业（C04：耕地湿度 0-7、小麦/胡萝卜/马铃薯各 8 个生长阶段；仅玩家放置，gen 表不含）----
 * 耕地：FARMLAND(54)=湿度 0（干）…FARMLAND_M7(61)=湿度 7（湿）；破坏一律掉泥土。
 * 小麦：WHEAT_S0(62)..WHEAT_S6(68) = 阶段 0..6；阶段 7（成熟）= 既有 WHEAT(28)。
 * 胡萝卜：CARROT_S0(69)..CARROT_S7(76) = 阶段 0..7（成熟在范围内，无历史遗留 ID）。
 * 马铃薯：POTATO_S0(77)..POTATO_S7(84) = 阶段 0..7。 */
export const FARMLAND = 54;
export const FARMLAND_M1 = 55, FARMLAND_M2 = 56, FARMLAND_M3 = 57, FARMLAND_M4 = 58;
export const FARMLAND_M5 = 59, FARMLAND_M6 = 60, FARMLAND_M7 = 61;
export const WHEAT_S0 = 62, WHEAT_S1 = 63, WHEAT_S2 = 64, WHEAT_S3 = 65;
export const WHEAT_S4 = 66, WHEAT_S5 = 67, WHEAT_S6 = 68;
export const CARROT_S0 = 69, CARROT_S1 = 70, CARROT_S2 = 71, CARROT_S3 = 72;
export const CARROT_S4 = 73, CARROT_S5 = 74, CARROT_S6 = 75, CARROT_S7 = 76;
export const POTATO_S0 = 77, POTATO_S1 = 78, POTATO_S2 = 79, POTATO_S3 = 80;
export const POTATO_S4 = 81, POTATO_S5 = 82, POTATO_S6 = 83, POTATO_S7 = 84;
/* ---- 熔炉朝向（C02：正面 = 炉口所在面；FURNACE(47) 正面为 +z，追加另外三个方向）---- */
export const FURNACE_PX = 85, FURNACE_NX = 86, FURNACE_NZ = 87; // 正面 +z 复用 FURNACE(47)
/* ---- 箱子朝向（C02：正面 = 带锁扣的一面，放置时朝玩家；CHEST(29) 正面为 +z）---- */
export const CHEST_PX = 88, CHEST_NX = 89, CHEST_NZ = 90;
/* ---- 熔炉燃烧态（C02：燃烧中炉口发光，发出 13 级方块光；熄火恢复普通朝向 ID）---- */
export const FURNACE_LIT = 91, FURNACE_LIT_PX = 92, FURNACE_LIT_NX = 93, FURNACE_LIT_NZ = 94;
/* ---- 床（C02：双格 = 床头 + 床脚；facing 0=+z 1=+x 2=-z 3=-x，方向由床脚指向床头）----
 * 既有 BED(46) 保持「床脚、朝 +z」语义（旧存档与旧放置路径继续有效）。 */
export const BED_HEAD = 95, BED_HEAD_PX = 96, BED_HEAD_NX = 97, BED_HEAD_NZ = 98;
export const BED_PX = 99, BED_NX = 100, BED_NZ = 101;
/* ---- 附魔台（255；仅玩家放置，gen 表不含；无朝向，方块本身不发光）----
 * 102 → 255：让位给物品 ID 空间（此前 isItem(id)=id>=100 使 102 号附魔台被当作
 * 钻石剑 IT_SWORD_D，创造库里的附魔台无法放置）；旧档 edits 由 ver 3 迁移重映射。 */
export const ENCHANTING_TABLE = 255;
/* ---- 附魔闭环（Day1/D2：铁砧、砂轮、青金石；仅玩家/生成放置）----
 * 铁砧：合并与修复已附魔物品（官方硬度 5，任意等级镐可采集，掉自身）。
 * 砂轮：祛魔返经验 + 修理（官方硬度 2，任意等级镐，掉自身）。
 * 青金石矿石：附魔台的官方消耗材料（生成于石层，需石镐），青金石块为存储块。
 * ID 251-255：物品注册表占用 100-181（历史），方块 ID 必须避开该号段——
 * 旧附魔台 102 与铁砧/砂轮/青金石统一迁移到 u8 空间顶段（区块数据为 u8，合法），
 * 旧档的 edits 由 savedata.migrateSaveData 重映射（存档 ver 3）。 */
export const ANVIL = 253, GRINDSTONE = 254, LAPIS_ORE = 251, LAPIS_BLOCK = 252;
/** 红石矿石（R9-A）：铁镐及以上，掉 4–5 红石粉（时运按 ore_drops 放大），挖掘给 1–5 经验。
 *  ID 取 207 —— 方块与物品共用数值空间，102-183 已被 IT_ 工具/材料占用，
 *  只有 184-255 段与物品不冲突（该段仅 207 空闲）。 */
export const REDSTONE_ORE = 207;
/* ---- 工作台（239；仅玩家放置，gen 表不含）----
 * 官方 Crafting Table：硬度 2.5、斧加速、掉自身；右键打开 3×3 形状合成网格（Day4）。 */
export const CRAFTING_TABLE = 239;
/* ---- 染料系统（Day9：花/羊毛 16 色；仅玩家/生成放置）----
 * 花：ALLIUM 紫红 / CORNFLOWER 蓝色 / AZURE_BLUET 淡灰 / OXEYE_DAISY 淡灰（世界生成在 W5 接入）。
 * 羊毛 13 个新色（白 37/红 38/蓝 39 已有）；染料物品 260-274（白=骨粉、蓝=青金石之外官方身份独立）。 */
export const ALLIUM = 240, CORNFLOWER = 241, AZURE_BLUET = 242, OXEYE_DAISY = 243;
/* ---- Day8 新作物（W7：甘蔗 / 甜菜根 / 西瓜 / 南瓜茎；染料花世界生成同批接入）----
 * 号段：任务原计划 182-207，但 182/183 已被物品注册表占用（IT_LAPIS=182、IT_ENCH_BOOK=183，
 * 存档背包已含该编号）。isItem(id)=id>=100 的粗判使「方块 ID ≥100 且与物品同号」时物品解释
 * 优先（isBlockItem = BLOCKS 有而 ITEMS 无才按方块），方块物品将无法放置/渲染——沿用
 * 102→255 迁移先例，方块区顺延到 184 起（184-207 共 24 格，本批用 184-205，206/207 留空）：
 *   SUGAR_CANE=184（甘蔗，十字植物 1 张贴图；可拾取方块物品，必须避开物品号段）
 *   BEETROOT_S0..S3=185-188（甜菜根官方仅 4 个 age：0-3，3 = 成熟）
 *   MELON=189（西瓜实心方块；破坏掉 3-7 西瓜片）
 *   MELON_STEM0..S7=190-197（西瓜茎 8 age，4 外观阶段 0-1/2-3/4-6/7）
 *   PUMPKIN_STEM0..S7=198-205（南瓜茎同构） */
export const SUGAR_CANE = 184;
export const BEETROOT_S0 = 185, BEETROOT_S1 = 186, BEETROOT_S2 = 187, BEETROOT_S3 = 188;
export const MELON = 189;
export const MELON_STEM0 = 190, MELON_STEM1 = 191, MELON_STEM2 = 192, MELON_STEM3 = 193;
export const MELON_STEM4 = 194, MELON_STEM5 = 195, MELON_STEM6 = 196, MELON_STEM7 = 197;
export const PUMPKIN_STEM0 = 198, PUMPKIN_STEM1 = 199, PUMPKIN_STEM2 = 200, PUMPKIN_STEM3 = 201;
export const PUMPKIN_STEM4 = 202, PUMPKIN_STEM5 = 203, PUMPKIN_STEM6 = 204, PUMPKIN_STEM7 = 205;
export const WOOL_ORANGE = 208, WOOL_YELLOW = 209, WOOL_LIME = 210, WOOL_GREEN = 211;
export const WOOL_CYAN = 212, WOOL_LIGHT_BLUE = 213, WOOL_PURPLE = 214, WOOL_MAGENTA = 215;
export const WOOL_PINK = 216, WOOL_BROWN = 217, WOOL_BLACK = 218, WOOL_GRAY = 219, WOOL_LIGHT_GRAY = 220;
/* ---- 红石 I（Day11；仅玩家放置）----
 * 线 / 火把（亮）/ 火把（灭）/ 灯（亮）/ 灯（灭）/ 拉杆（关/开）/ 木质按钮（弹起/按下）/
 * 石质按钮（弹起/按下）。
 * 状态直接编码进方块 ID（与熔炉燃烧态、床朝向同型）：拉杆开=LEVER_ON、按钮按下=*_ON。
 * 好处是状态随 chunkEdits 自动持久化，无需新增存档字段。
 * 线/火把/拉杆/按钮为非整格（线=薄板、火把=站立小棍、拉杆/按钮=地面小件），
 * 由 mesher.ts 与 rust/mcvoxel/src/mesher.rs 的特判路径输出（flags bit7 = FLAG_DETAIL），
 * 只有灯进 OPAQUE。红石粉物品 IT_REDSTONE 暂为创造库来源（无红石矿石，边界见日志）。 */
/* ---- 红石 III（D437）：红石线按信号强度编码（官方 power 是 block state 0-15）----
 * 151-166 = 16 个强度等级（0=暗红 → 15=亮红）；旧 221 保留为合法方块（旧档读档后首次
 * 重算自动升级到 151+lvl）。 */
export const RS_WIRE = 151, RS_WIRE_END = 166, RS_WIRE_LEGACY = 221;
export const RS_TORCH = 222, RS_TORCH_OFF = 223;
export const PLATE_WOOD = 232, PLATE_STONE = 233, PLATE_WOOD_ON = 234, PLATE_STONE_ON = 235;
/* ---- Day16 展示框 / Day25 音符盒·唱片机 ----
 * ITEM_FRAME=238（贴墙展示物品，方块实体语义由运行时侧表承载）；
 * NOTE_BLOCK=244 / JUKEBOX=245（实心方块；音符盒右键调音、唱片机放唱片）。 */
export const ITEM_FRAME = 238, NOTE_BLOCK = 244, JUKEBOX = 245;
/** 雪片（Day26；官方 Snow layer 2px = 1/8 格薄板；只可玩家放置，不参与世界生成）。 */
export const SNOW_LAYER = 246;
/* ---- Day31-35（第二轮批 F）：方块段最后一批 ----
 * TNT=236（威力 4 爆炸物）、COBWEB=237（蛛网减速）、BREWING_STAND=206（酿造台）、
 * 门四态 247-250：木门关/开、铁门关/开（单格门边界，官方为双格高）。 */
export const TNT = 236, COBWEB = 237, BREWING_STAND = 206;
export const DOOR_WOOD = 247, DOOR_WOOD_OPEN = 248, DOOR_IRON = 249, DOOR_IRON_OPEN = 250;
/** 门（木/铁，关/开）。 */
export const isDoor = (t: number): boolean => t >= DOOR_WOOD && t <= DOOR_IRON_OPEN;
/** 铁门（红石供电开启）。 */
export const isIronDoor = (t: number): boolean => t === DOOR_IRON || t === DOOR_IRON_OPEN;
/** 铁门开闭态迁移。 */
export const doorIronPowered = (t: number, powered: boolean): number =>
  t === DOOR_IRON && powered ? DOOR_IRON_OPEN : t === DOOR_IRON_OPEN && !powered ? DOOR_IRON : t;
export const RS_LAMP = 224, RS_LAMP_LIT = 225, LEVER = 226, BUTTON_WOOD = 227, BUTTON_STONE = 228;
export const LEVER_ON = 229, BUTTON_WOOD_ON = 230, BUTTON_STONE_ON = 231;

/* ---- R57（2026-11-18）拉杆/按钮附着方向编码（ext 段 858-887）----
 * 官方（/w/Lever、/w/Button）：可附着于方块顶面/侧面/底面，激活时强充能**依附方块**。
 * u8 号段已满 → 附着变体走 ext 段：858-887（R54/R55 号段注释的 858-860 空段顺延取用，
 * 888-899 留空）。编码：familyBase + (face-1)*2 + on（on 占 bit0，族基址均为偶数 → ^1 即
 * 翻转开关态）；face（从元件格指向支撑方块的方向）：1=顶面悬挂（支撑在上方）2=+x 3=-x 4=+z 5=-z。
 * 地面附着（支撑在下方）沿用既有 u8 基础 ID（226-231）——历史存档/autotest 直放路径零迁移，
 * 基础 ID 语义自 R57 起明确为「地面附着」。附着面判定/重编码钩子在 redstone.ts notifyRedstone
 * （setBlock 后处理，参照 R48 ignitePortal 的白名单外接线模式），几何在 redstone_ext.blockGeoFor
 * （ext 旁表出盒模式），强充能按附着面精确（redstone_rules.stronglyPoweredBlocks）。 */
export const LEVER_WALL_BASE = 858, BUTTON_WOOD_WALL_BASE = 868, BUTTON_STONE_WALL_BASE = 878;
/** 附着变体段内族谓词（墙面/天花板；地面附着 = 基础 ID，不在此列）。 */
export const isLeverWall = (t: number): boolean => t >= LEVER_WALL_BASE && t < LEVER_WALL_BASE + 10;
export const isButtonWoodWall = (t: number): boolean => t >= BUTTON_WOOD_WALL_BASE && t < BUTTON_WOOD_WALL_BASE + 10;
export const isButtonStoneWall = (t: number): boolean => t >= BUTTON_STONE_WALL_BASE && t < BUTTON_STONE_WALL_BASE + 10;
export const isButtonWall = (t: number): boolean => isButtonWoodWall(t) || isButtonStoneWall(t);
/** 任一族附着变体。 */
export const isAttachVariant = (t: number): boolean => isLeverWall(t) || isButtonWall(t);
/** (族基址, face 1-5, on) → 附着变体 ID。 */
export const attachVariantId = (base: number, face: number, on: boolean): number =>
  base + ((face - 1) << 1) + (on ? 1 : 0);
/** 变体附着面（1=顶面悬挂 2=+x 3=-x 4=+z 5=-z；非变体返回 0）。 */
export const attachFaceOf = (t: number): number => {
  if (isLeverWall(t)) return ((t - LEVER_WALL_BASE) >> 1) + 1;
  if (isButtonWoodWall(t)) return ((t - BUTTON_WOOD_WALL_BASE) >> 1) + 1;
  if (isButtonStoneWall(t)) return ((t - BUTTON_STONE_WALL_BASE) >> 1) + 1;
  return 0;
};
/** 变体开关态（on 占 bit0；仅对附着变体合法——基础 BUTTON_WOOD(227) 为奇数，勿混用）。 */
export const attachVariantOn = (t: number): boolean => (t & 1) === 1;
/** 方向向量 → 附着面（1=+y 2=+x 3=-x 4=+z 5=-z；-y 地面 = 0，走基础 ID）。 */
export const attachFaceForDir = (dx: number, dy: number, dz: number): number =>
  dy === 1 ? 1 : dx === 1 ? 2 : dx === -1 ? 3 : dz === 1 ? 4 : dz === -1 ? 5 : 0;
/** 木质/石质按钮（弹起/按下，含附着变体）——按钮计时与弹起路径按族取时长。 */
export const isButtonWood = (t: number): boolean => t === BUTTON_WOOD || t === BUTTON_WOOD_ON || isButtonWoodWall(t);
export const isButtonStone = (t: number): boolean => t === BUTTON_STONE || t === BUTTON_STONE_ON || isButtonStoneWall(t);
/** 按下中的木/石按钮（含附着变体）。 */
export const isButtonWoodOn = (t: number): boolean => t === BUTTON_WOOD_ON || (isButtonWoodWall(t) && attachVariantOn(t));
export const isButtonStoneOn = (t: number): boolean => t === BUTTON_STONE_ON || (isButtonStoneWall(t) && attachVariantOn(t));

/* ---- 红石 II（D433）：红石块 + 红石中继器 ----
 * 物品 ID 段迁到 500-583 后，方块号段腾出 102-183；本批用 102-134。
 * 红石块（官方 Block of Redstone）：硬度 5、任意等级镐采集、持续向 6 邻元件输出 15（自身不发光）。
 * 红石中继器（官方 Redstone Repeater）：1-4 红石刻延迟（0.1/0.2/0.3/0.4s，右键循环）、
 *   只从背面取电、正面输出满强度 15、单向（二极管）、侧面输入无效。
 * 状态编码进方块 ID（与拉杆/按钮/门同型，随 chunkEdits 自动持久化）：
 *   103 + dir*8 + (delay-1)*2 + (on?1:0)，dir: 0=+x 1=-x 2=+z 3=-z（dir = 输出方向）。 */
export const REDSTONE_BLOCK = 102;
export const REPEATER_BASE = 103, REPEATER_END = 134;
export const isRepeater = (t: number): boolean => t >= REPEATER_BASE && t <= REPEATER_END;
/** 中继器输出方向（0=+x 1=-x 2=+z 3=-z）。 */
export const repeaterDir = (t: number): number => (t - REPEATER_BASE) >> 3;
/** 中继器延迟档（1..4 红石刻 = 0.1..0.4s）。 */
export const repeaterDelay = (t: number): number => (((t - REPEATER_BASE) >> 1) & 3) + 1;
/** 中继器是否处于通电（输出）态。 */
export const repeaterOn = (t: number): boolean => isRepeater(t) && ((t - REPEATER_BASE) & 1) === 1;
/** 组装中继器 ID。 */
export const repeaterId = (dir: number, delay: number, on: boolean): number =>
  REPEATER_BASE + (dir << 3) + (((delay - 1) & 3) << 1) + (on ? 1 : 0);
/** 右键循环延迟 1→2→3→4→1（官方每次使用 +1 红石刻，到 4 后回到 1）。 */
export const repeaterCycleDelay = (t: number): number =>
  isRepeater(t) ? repeaterId(repeaterDir(t), (repeaterDelay(t) % 4) + 1, repeaterOn(t)) : t;
/** 中继器单档延迟秒数（1 红石刻 = 2 游戏刻 = 0.1s）。 */
export const REPEATER_SECONDS_PER_TICK = 0.1;
/** 中继器输出方向向量。 */
export const REPEATER_DIRS: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
/** 放置朝向：官方「箭头（输出）指向玩家视线方向」（facing 状态记录输出→输入，与玩家朝向相反）。 */
export function repeaterFacing(dx: number, dz: number): number {
  if (Math.abs(dx) >= Math.abs(dz)) return dx > 0 ? 0 : 1;
  return dz > 0 ? 2 : 3;
}

/* ---- 红石 III（D434）：红石比较器 ----
 * 16 个状态 ID（4 输出方向 × 比较/减法 × 通/断）：135 + dir*4 + subtract*2 + (on?1:0)。
 * 官方（/w/Redstone_Comparator）：比较模式 输出 = rear（任一侧 > rear → 0）；
 * 减法模式 输出 = max(rear − max(左, 右), 0)；背面无输入 → 0。
 * 背面可读容器容量（信号 = floor(1 + 占用率 × 14)，空容器 0）；右键切换比较/减法。 */
export const COMPARATOR_BASE = 135, COMPARATOR_END = 150;
export const isComparator = (t: number): boolean => t >= COMPARATOR_BASE && t <= COMPARATOR_END;
/** 比较器输出方向（0=+x 1=-x 2=+z 3=-z，同中继器）。 */
export const comparatorDir = (t: number): number => (t - COMPARATOR_BASE) >> 2;
/** 比较器是否为减法模式（官方 front torch 朝上）。 */
export const comparatorSubtract = (t: number): number => ((t - COMPARATOR_BASE) >> 1) & 1;
/** 比较器是否处于输出态（输出 > 0）。 */
export const comparatorOn = (t: number): boolean => isComparator(t) && ((t - COMPARATOR_BASE) & 1) === 1;
/** 组装比较器 ID。 */
export const comparatorId = (dir: number, subtract: number, on: boolean): number =>
  COMPARATOR_BASE + ((dir & 3) << 2) + ((subtract & 1) << 1) + (on ? 1 : 0);
/** 右键切换 比较 ⇄ 减法（官方：切换正面火把朝向）。 */
export const comparatorToggleMode = (t: number): number =>
  isComparator(t) ? comparatorId(comparatorDir(t), comparatorSubtract(t) ^ 1, comparatorOn(t)) : t;
/** 放置朝向：与中继器同型（输出指向玩家视线方向）。 */
export function comparatorFacing(dx: number, dz: number): number {
  if (Math.abs(dx) >= Math.abs(dz)) return dx > 0 ? 0 : 1;
  return dz > 0 ? 2 : 3;
}

/* ---- 红石 III（D440）：绊线钩 + 绊线 ----
 * 官方（/w/Tripwire_Hook 2026-11-11 实抓）：钩挂墙面（本项目只支持侧面挂载）、钩面对面、
 * 中间 1-40 格水平绊线；实体命中盒穿过绊线 → 钩输出 15（满强度、非分级）；
 * 无剪刀破坏绊线 → 钩发 0.5s 脉冲；剪刀剪线 → 无脉冲；钩配方 铁锭+木棍+木板 → 2（既有）。
 * 钩 167-174 = 4 朝向 × 通/断；绊线 175-178 = 轴向（x/z）× 激活。
 * 钩/绊线只走 FLAG_CROSS 十字面渲染（JS 与 Rust 一致，不进 FLAG_DETAIL）。 */
export const TRIPWIRE_HOOK_BASE = 167, TRIPWIRE_HOOK_END = 174;
export const TRIPWIRE_BASE = 175, TRIPWIRE_END = 178;
export const isTripwireHook = (t: number): boolean => t >= TRIPWIRE_HOOK_BASE && t <= TRIPWIRE_HOOK_END;
export const isTripwire = (t: number): boolean => t >= TRIPWIRE_BASE && t <= TRIPWIRE_END;
/** 钩的朝向（0=+x 1=-x 2=+z 3=-z，指向绊线方向，与支撑方块相反）。 */
export const tripwireHookDir = (t: number): number => (t - TRIPWIRE_HOOK_BASE) >> 1;
export const tripwireHookOn = (t: number): boolean => isTripwireHook(t) && ((t - TRIPWIRE_HOOK_BASE) & 1) === 1;
export const tripwireHookId = (dir: number, on: boolean): number =>
  TRIPWIRE_HOOK_BASE + ((dir & 3) << 1) + (on ? 1 : 0);
/** 绊线的轴向（0=x 轴 1=z 轴）与激活态。 */
export const tripwireAxis = (t: number): number => (t - TRIPWIRE_BASE) >> 1;
export const tripwireActive = (t: number): boolean => isTripwire(t) && ((t - TRIPWIRE_BASE) & 1) === 1;
export const tripwireId = (axis: number, active: boolean): number =>
  TRIPWIRE_BASE + ((axis & 1) << 1) + (active ? 1 : 0);

/* ---- 红石 III（D444）：发射器/投掷器 ----
 * 官方 /w/Dispenser：7 圆石 + 弓 + 红石粉（箭/喷溅药水/水桶/TNT 点燃等行为）；
 * /w/Dropper：7 圆石 + 红石粉（只弹射物品）。红石上升沿触发（本项目 blockPowered 边沿检测）。
 * 朝向不进方块 ID（号段仅剩 179-183 五个空号）：单一 ID + 运行时侧表（存档 dispensers），
 * 贴图六面对称（正面无独立朝向贴图，边界）。 */
export const DISPENSER = 179, DROPPER = 180, HOPPER = 181;
/* ---- 红石 III（D453）：观察者 ----
 * 官方 /w/Observer：检测背面方块的更新（放置/破坏/状态变化），正面输出 2 游戏刻（0.1s）脉冲；
 * 配方 6 圆石 + 2 红石粉 + 下界石英。朝向走运行时侧表（存档 observers），182 关 / 183 开（开态 = 电源 15）。 */
export const OBSERVER = 182, OBSERVER_ON = 183;
export const isObserver = (t: number): boolean => t === OBSERVER || t === OBSERVER_ON;
/* ---- 红石 IV（D466）：铁轨 ----
 * u8 号段 0-255 已满 → 铁轨走**扩展方块段 590-603**（Chunk.ext 旁表 + 专用池化渲染，
 * 不进区块网格/光照/wasm，边界见 docs）。官方（/w/Rail 等）：
 *   铁轨 6 铁 + 木棍 → 16；充能铁轨 6 金 + 木棍 + 红石粉 → 6（供能加速）；
 *   探测铁轨 6 铁 + 石质压力板 + 红石粉 → 6（矿车经过 → 信号 15）。
 * 形状：直线 x/z + 弯轨 4（北东/北西/南东/南西；只支持平轨，斜坡轨道未实现，边界）。 */
export const RAIL_X = 590, RAIL_Z = 591, RAIL_NX = 592, RAIL_NW = 593, RAIL_SX = 594, RAIL_SW = 595;
export const PRAIL_X_OFF = 596, PRAIL_X_ON = 597, PRAIL_Z_OFF = 598, PRAIL_Z_ON = 599;
export const DRAIL_X_OFF = 600, DRAIL_X_ON = 601, DRAIL_Z_OFF = 602, DRAIL_Z_ON = 603;
/* ---- R18（D532）：紫水晶（ext 段 343+）---- */
export const AMETHYST_BLOCK = 604;
export const isAmethystBlock = (t: number): boolean => t === AMETHYST_BLOCK;
/* ---- R18（D537）：樱花树（ext 段 344-345；樱花树林群系为 JS 后处理带，见 extworldgen）---- */
export const CHERRY_LOG = 605, CHERRY_LEAVES = 606;
/* ---- R19（D571）：交易缺物/建筑补块（ext 段）---- */
export const GLASS_PANE = 607, IRON_BARS = 608, LANTERN = 609;

/* —— Wave19（R92）：自然生态补全 / 霜冰 / 试炼密室方块（ext 1000-1011）——
 * 号段核对：运行期 BLOCKS+ITEMS 双表实测空闲段 1000-1023（256-267 与物品染料段撞号，不可用）。全部整格 → EXT_GRID 数据区主通道
 * （网格/光照/AO/远景 LOD 原生生效）；图集账本 [704, 714]（ATLAS_ROWS 88→90 扩容）。
 * 官方依据：/w/Leaves（六树种各一贴图）、/w/Frosted_Ice（冰霜行者产物，无掉落）、
 * /w/Trial_Spawner（试炼刷怪笼 关/激活两态）、/w/Vault（宝库 关/开两态）、/w/Monster_Spawner（凋灵骷髅型）。
 * 定义位置在 EXT_GRID_IDS / SPAWNER_IDS 之前（模块初始化期展开引用，后置会触发 TDZ）。 */
export const LEAVES_SPRUCE = 1000, LEAVES_BIRCH = 1001, LEAVES_JUNGLE = 1002;
export const LEAVES_ACACIA = 1003, LEAVES_DARK_OAK = 1004, LEAVES_MANGROVE = 1005;
/** 霜冰：冰霜行者冻结水源生成，无掉落、渐融（官方 4-7s 分档融化）。 */
export const FROSTED_ICE = 1006;
/** 试炼刷怪笼：关（未触发）/ 激活（波次进行中）。 */
export const TRIAL_SPAWNER = 1007, TRIAL_SPAWNER_ACTIVE = 1008;
/** 宝库：关（需试炼钥匙）/ 开（已解锁，喷出战利品）。 */
export const VAULT = 1009, VAULT_OPEN = 1010;
/** 凋灵骷髅刷怪笼（第 7 型；KERNEL_ID_COUNT 已满的旧边界改由空闲段 1011 解决）。 */
export const SPAWNER_WITHER = 1011;
export const W19_GRID_IDS: readonly number[] = [
  LEAVES_SPRUCE, LEAVES_BIRCH, LEAVES_JUNGLE, LEAVES_ACACIA, LEAVES_DARK_OAK, LEAVES_MANGROVE,
  FROSTED_ICE, TRIAL_SPAWNER, TRIAL_SPAWNER_ACTIVE, VAULT, VAULT_OPEN, SPAWNER_WITHER,
];
/** 树叶族（含橡木 LEAVES）：面剔除按不透明处理，但方块光穿透并额外衰减 1。 */
export const LEAVES_FAMILY: readonly number[] = [LEAVES, CHERRY_LEAVES, LEAVES_SPRUCE, LEAVES_BIRCH, LEAVES_JUNGLE, LEAVES_ACACIA, LEAVES_DARK_OAK, LEAVES_MANGROVE];
export const isLeavesBlock = (t: number): boolean => t === LEAVES || t === CHERRY_LEAVES || (t >= LEAVES_SPRUCE && t <= LEAVES_MANGROVE);
export const isTrialSpawner = (t: number): boolean => t === TRIAL_SPAWNER || t === TRIAL_SPAWNER_ACTIVE;
export const isVaultBlock = (t: number): boolean => t === VAULT || t === VAULT_OPEN;

/* ---- R20（D588）：锻造台 + 末地传送门框架（ext 段）---- */
export const SMITHING_TABLE = 610, END_PORTAL_FRAME = 611;
export const ANCIENT_DEBRIS_BLOCK = 612; // R29：远古残骸矿石（ext 段；掉落 IT_ANCIENT_DEBRIS）
/* ---- R30：村民工作站（ext 段 629-632）---- */
export const STATION_COMPOSTER = 629, STATION_LOOM = 630, STATION_CARTOGRAPHY = 631, STATION_SMOKER = 632;
export const BEACON_BLOCK = 637; // R35：信标方块（ext 段；镜像 wonder_r35_beacon.ts）
export const isStation = (t: number): boolean =>
  (t >= STATION_COMPOSTER && t <= STATION_SMOKER)
  || (t >= COMPOSTER_LEVEL_BASE && t <= COMPOSTER_LEVEL_END); // R85 堆肥桶填充等级 1-7 仍为工作站
export const isSmithingTable = (t: number): boolean => t === SMITHING_TABLE;
export const isEndPortalFrame = (t: number): boolean => t === END_PORTAL_FRAME;
export const isPane = (t: number): boolean => t === GLASS_PANE;
export const isBars = (t: number): boolean => t === IRON_BARS;
export const isLantern = (t: number): boolean => t === LANTERN;
/* ---- 红石 V（D613）：阳光探测器 / 目标方块 / 活塞（ext 段 660-699）----
 * 官方依据（2026-11-12 实抓）：
 *   /w/Daylight_Detector —— 输出只取「内部天空光照」：普通模式 15 级满光照 → 15、无光 → 0；
 *     反相模式 = 15 − 内部天空光照（晴天午夜 11，因夜间天空光照为 4）；方块光完全不影响；
 *     右键切换反相；每 20 游戏刻（1s）刷新一次；不充能毗邻方块，只激活毗邻线/中继器/比较器。
 *   /w/Target —— 弹射物命中 → 信号 1-15（越靠中心越强），箭/三叉戟持续 20 刻（1s）；
 *     硬度 0.5、任意工具可挖、锄最快。
 *   /w/Piston —— 最多推 12 格；任一格不可推则整个活塞不伸出；粘性活塞收回时拉回 1 格；
 *     伸出/收回各 2 游戏刻；方块实体（箱子/熔炉/漏斗/酿造台/发射器等）与黑曜石/基岩/
 *     已伸出的活塞/活塞头不可推。
 * 号段（D613 定稿）：660/661 探测器（普通 关/开）、662/663 探测器（反相 关/开）、664/665 目标方块（关/开）、
 *   670-681 活塞（6 朝向 × 关/开）、682-693 粘性活塞、694-699 活塞头（6 朝向）。
 * 开关态落在方块 ID 上（同拉杆/火把的既有约定）→ 随 chunkEdits 自动持久化；
 *   模拟强度（0-15）不落 ID，由运行时表按时间/命中点重算（见 redstone_ext_rules.ts）。 */
/* 号段避让：610/611 已被锻造台与末地传送门框架占用（并发批次），红石 V 整段改用 660-699，
 * 中间 616-659 留空给后续 ext 方块。改号段必须同步本段注释与 docs 的号段说明。 */
export const DAYLIGHT_SENSOR = 660, DAYLIGHT_SENSOR_ON = 661;
export const DAYLIGHT_SENSOR_INV = 662, DAYLIGHT_SENSOR_INV_ON = 663;
export const TARGET_BLOCK = 664, TARGET_BLOCK_ON = 665;
export const PISTON_BASE = 670, STICKY_PISTON_BASE = 682, PISTON_HEAD_BASE = 694;
/* R40（2026-11-14）粘液块/蜂蜜块：ext 段 840/841。
 * 号段核对：590-612 / 629-632 / 637 / 660-699 / 700-831 均已被方块或物品占用，
 * 832-860 全空（rg 全量 blocktables/blocks/wonder_r39_fam_*.ts 确认），取 840 起并留 8 格间隔。
 * 依据 https://minecraft.wiki/w/Slime_Block 与 /w/Honey_Block ：
 *   两者均为整格可推方块、硬度 0、瞬时破坏；被活塞移动时会带动相邻方块（12 格上限），
 *   但 slime 与 honey **永不互相粘连**；釉陶瓦被忽略。碰撞箱官方 honey 为 14×15 px，
 *   本项目 ext 旁表无部分高度通道 → 按整格近似（边界见 docs/minecraft-alignment.md）。 */
export const SLIME_BLOCK = 840, HONEY_BLOCK = 841;
export const isSlimeBlock = (t: number): boolean => t === SLIME_BLOCK;
export const isHoneyBlock = (t: number): boolean => t === HONEY_BLOCK;
/** 会带动相邻方块的「粘性结构块」（不含粘液/蜂蜜互粘）。 */
export const isStickyStructureBlock = (t: number): boolean => t === SLIME_BLOCK || t === HONEY_BLOCK;
/* R48（2026-11-17）下界维度：ext 段 842-844。
 * 号段核对：832-860 全空（R40 已 rg 全量确认），840/841 粘液/蜂蜜之后取 842 起。
 *   NETHERRACK(842)：下界地形方块。u8 号段 0-255 已满且下界岩必须可网格化/光照/碰撞——
 *   三者都只认 u8 数据区，故 genChunkData 落格用 u8 承载块（STONE）承载网格语义，
 *   ext 842 是注册表/物品身份（创造库放置 → 旁表 + 池化渲染），边界见 docs/minecraft-alignment.md。
 * OBSIDIAN_PORTAL_FRAME(843)：下界传送门框架（黑曜石 + 紫镶边贴图）；打火石右键框架顶部
 *   → 门洞生成单格 PORTAL_GATE（简化：单格传送门，边界见 alignment）。
 * PORTAL_GATE(844)：紫色门体（非实心——玩家站入 1.5s 触发维度切换，
 *   不进 EXT_SOLID 走「可穿过」语义）。 */
export const NETHERRACK = 842, OBSIDIAN_PORTAL_FRAME = 843, PORTAL_GATE = 844;
export const isNetherrack = (t: number): boolean => t === NETHERRACK;
export const isPortalFrame = (t: number): boolean => t === OBSIDIAN_PORTAL_FRAME;
export const isPortalGate = (t: number): boolean => t === PORTAL_GATE;
/* R52（2026-11-17）末地维度：ext 段 845-847。
 * 号段核对：842-844 下界三块之后顺延（832-860 全空段见 R40/R48 注释）。
 *   END_STONE(845)：末地石。u8 号段 0-255 已满——genChunkData 落格用 STONE 承载网格/光照/碰撞
 *   （末地会话把承载块换装为末地石外观/掉落，同 NETHERRACK 842 模式），ext 845 是注册表/物品身份。
 * END_PORTAL_TILE(846)：末地传送门门体（非实心——玩家站入 1.5s 切 ?world=end，
 *   不进 EXT_SOLID 走「可穿过」语义；末影之眼右键 END_PORTAL_FRAME(611) 激活，见 redstone_ext/input）。
 * CHORUS_PLANT(847)：紫颂植物（植物形态，非实心；genChunkData 用 TALL_GRASS 承载 + 末地会话换装，
 *   挖掘掉紫颂果 IT_CHORUS_FRUIT）。 */
export const END_STONE = 845, END_PORTAL_TILE = 846, CHORUS_PLANT = 847;
export const isEndStone = (t: number): boolean => t === END_STONE;
export const isEndPortalTile = (t: number): boolean => t === END_PORTAL_TILE;
export const isChorusPlant = (t: number): boolean => t === CHORUS_PLANT;
/* R53（2026-11-17）末地城：ext 段 848-849。
 * 号段核对：845-847 末地三块之后顺延（832-860 空段，850+ 仍空闲）。
 *   END_CRYSTAL(848)：末影水晶（官方 /w/End_Crystal 柱顶结构）。u8 数据区无法承载 ext——
 *   黑曜石柱在 genChunkData 落 OBSIDIAN，水晶本体由 entities 在 END 会话内对柱顶运行时
 *   setBlock（ext 848 → Chunk.ext 旁表），弹射物命中碎裂（fx.ts）。图集 8×44=352 槽已被
 *   R52 用尽（349-351），按任务授权不扩图集：水晶复用紫水晶块 tile 174（紫晶纹理视觉同型）。
 *   PURPUR(849)：紫珀块。末地城塔楼 genChunkData 用 SANDSTONE 承载 + END 会话换装
 *   （外观 tile 92 紫羊毛近似紫珀色 / 掉落 ext 849）；ext 849 是注册表/物品身份（放置身份）。 */
export const END_CRYSTAL = 848, PURPUR = 849;
export const isEndCrystal = (t: number): boolean => t === END_CRYSTAL;
export const isPurpur = (t: number): boolean => t === PURPUR;
/* R54+R55（2026-11-17）农业自动化 II + 建筑装饰 II：ext 段 850-857。
 * 号段核对：850-860 空闲（R40/R48/R52/R53 注释「832-860 全空段」顺延；850 未被 R53 潜影壳
 * 材料链占用——潜影贝 50% 掉 IT_ELYTRA 直落，全量 grep 850 无方块/物品条目）。
 *   BEEHIVE(851)：蜂巢（实心整格进 EXT_SOLID）。图集 8×44=352 槽已被 R52 用尽——复用木板
 *   tile 10（换装模式，同 R53 END_CRYSTAL/PURPUR 授权）。
 *   BANNER_RED(852)/BLUE(856)/WHITE(857)：旗帜三色（红/蓝/白，官方 /w/Banner 墙面挂载）。
 *   非实心薄片（不碰撞、透光）；朝向不进方块 ID（号段不足，11 格需留 858-860 给后续）——
 *   渲染时按四邻实心墙判定挂靠方向（无状态、读档即重建， dispensers 侧表替代方案省略）。
 *   RED/BLUE/YELLOW/GREEN_STAINED_PANE(850/853/854/855)：染色玻璃板 4 主色（官方 16 色，
 *   ext 号段 11 格不足 → 按任务授权做红/蓝/黄/绿 4 主色）。非实心薄片（同 GLASS_PANE 607
 *   「薄片不碰撞」边界）；tile 复用 R39b 染色玻璃 221-236 段（红 235/蓝 232/黄 225/绿 234）。
 *   858-860 留空。 */
export const RED_STAINED_PANE = 850, BEEHIVE = 851, BANNER_RED = 852;
export const BLUE_STAINED_PANE = 853, YELLOW_STAINED_PANE = 854, GREEN_STAINED_PANE = 855;
export const BANNER_BLUE = 856, BANNER_WHITE = 857;
export const isBeehive = (t: number): boolean => t === BEEHIVE;
export const isBanner = (t: number): boolean =>
  t === BANNER_RED || t === BANNER_BLUE || t === BANNER_WHITE
  || (t >= BANNER_EXT_BASE && t <= BANNER_EXT_END); // R82 旗帜补 13 色（ext 1155-1167，色序号查表）
export const isStainedPane = (t: number): boolean =>
  t === RED_STAINED_PANE || t === BLUE_STAINED_PANE || t === YELLOW_STAINED_PANE || t === GREEN_STAINED_PANE
  || t === MAGENTA_STAINED_PANE || t === LIME_STAINED_PANE || t === PINK_STAINED_PANE
  || t === GRAY_STAINED_PANE || t === LIGHT_GRAY_STAINED_PANE || t === BROWN_STAINED_PANE // R61 扩 6 新色
  || t === WHITE_STAINED_PANE || t === ORANGE_STAINED_PANE || t === CYAN_STAINED_PANE // R82 染色系补全 6 色（16 色全）
  || t === LIGHT_BLUE_STAINED_PANE || t === PURPLE_STAINED_PANE || t === BLACK_STAINED_PANE;
/* R59（2026-11-18）建筑装饰 III：楼梯/台阶/墙 —— ext 段 888-899（4 材质 × 3 形 = 12 块）。
 * 号段核对：888-899 空闲（R57 注释「888-899 留空」顺延取用；858-887 拉杆/按钮附着变体之后），
 * 全量 grep src 无 888-899 条目；900+ 留给后续。
 * 官方依据 /w/Stairs、/w/Slab、/w/Wall 石族子集：石砖 / 砂岩 / 砖 / 石英四材质
 * （本项目 ext 号段 12 格恰好覆盖 4×3，不做更多材质）。
 * 图集 8×44=352 槽已被 R52 用尽——全部 tile 复用既有槽（换装模式，R53/R54/R55 先例）：
 *   石砖 16 / 砖 13 / 石英 38（母块全 faces 单 tile）；砂岩 [17,17,59,60,17,17]（同母块面序）。
 * 形状：
 *   楼梯（888/891/894/897）：三阶盒体（底 1/3 全底面 / 中 2/3 后半 / 顶全高后 1/3）。
 *     朝向不进方块 ID（号段恰满，无 4 向 × 4 材质余量）——放置时按玩家视线登记运行时
 *     朝向侧表（redstone_ext.registerStairFacing，同发射器/漏斗/观察者 D444/D448/D453 先例）；
 *     读档回退默认朝向 0=+x（边界：朝向不入档，同旗帜读档重建语义）。
 *   台阶（889/892/895/898）：半格薄板（渲染盒 y0=0..0.5；上半板变体需半位数据通道，
 *     号段不足不做——底板口径）。
 *   墙（890/893/896/899）：整底面基座 + 四角 1/4 见方凸柱（轮廓凸起简化）。
 * 碰撞：12 块全部实心进 EXT_SOLID；台阶部分顶面 0.5 走 EXT_TOP_HEIGHTS（玩家 blockTopHeight
 *   通道，床 9/16 同型）；楼梯/墙整格（楼梯阶梯形碰撞需多盒碰撞通道——blockTopHeight 单值
 *   表达不了分面高度，整格近似，同探测器 R41 先例；移动实体 entities isSolid 亦整格）。
 * 渲染：redstone_ext.blockGeoFor 出盒（ext 旁表渲染既有模式，R48/R53/R55 先例）。 */
export const STAIRS_STONE_BRICKS = 888, SLAB_STONE_BRICKS = 889, WALL_STONE_BRICKS = 890;
export const STAIRS_SANDSTONE = 891, SLAB_SANDSTONE = 892, WALL_SANDSTONE = 893;
export const STAIRS_BRICKS = 894, SLAB_BRICKS = 895, WALL_BRICKS = 896;
export const STAIRS_QUARTZ = 897, SLAB_QUARTZ = 898, WALL_QUARTZ = 899;
/** R59 楼梯四族（888/891/894/897）+ R61 染色陶瓦楼梯五色（900/903/906/909/912）+ R73 石材楼梯三族（930/933/936）+ R77 瓷砖（939）/ 海晶石（942）+ R81 三形段楼梯（1024-1080 段算术）。 */
export const isStairBlock = (t: number): boolean =>
  t === STAIRS_STONE_BRICKS || t === STAIRS_SANDSTONE || t === STAIRS_BRICKS || t === STAIRS_QUARTZ
  || STAIRS_TERRACOTTA_IDS.includes(t)
  || t === STAIRS_ANDESITE || t === STAIRS_DIORITE || t === STAIRS_GRANITE
  || t === STAIRS_TILE || t === STAIRS_PRISMARINE
  || isGeoStair(t) // R81 三形段（1024-1080，(t-base)%3===0 号段算术 O(1)）
  || isCopperStair(t); // 第14波：切制铜楼梯 4 氧化阶段（1950-1953 算术判定）
/** R59 台阶四族（889/892/895/898）+ R61 染色陶瓦台阶五色（901/904/907/910/913）+ R73 石材台阶三族（931/934/937）+ R77 瓷砖（940）/ 海晶石（943）+ R81 三形段台阶——半格顶面（EXT_TOP_HEIGHTS 0.5）。 */
export const isSlabBlock = (t: number): boolean =>
  t === SLAB_STONE_BRICKS || t === SLAB_SANDSTONE || t === SLAB_BRICKS || t === SLAB_QUARTZ
  || SLAB_TERRACOTTA_IDS.includes(t)
  || t === SLAB_ANDESITE || t === SLAB_DIORITE || t === SLAB_GRANITE
  || t === SLAB_TILE || t === SLAB_PRISMARINE
  || isGeoSlab(t) // R81 三形段（(t-base)%3===1 号段算术 O(1)）
  || isCopperSlab(t); // 第14波：切制铜台阶 4 氧化阶段（1954-1957 算术判定）
/** R59 墙四族（890/893/896/899）+ R61 染色陶瓦墙五色（902/905/908/911/914）+ R73 石材墙三族（932/935/938）+ R77 瓷砖（941）/ 海晶石（944）+ R81 三形段墙——整格实心。 */
export const isWallBlock = (t: number): boolean =>
  t === WALL_STONE_BRICKS || t === WALL_SANDSTONE || t === WALL_BRICKS || t === WALL_QUARTZ
  || WALL_TERRACOTTA_IDS.includes(t)
  || t === WALL_ANDESITE || t === WALL_DIORITE || t === WALL_GRANITE
  || t === WALL_TILE || t === WALL_PRISMARINE
  || isGeoWall(t) // R81 三形段（(t-base)%3===2 号段算术 O(1)）
  || isCopperWall(t); // 第14波：切制铜墙 4 氧化阶段（1958-1961 算术判定）
/** R59 楼梯/台阶/墙三形任一（blockGeoFor 分派 + EXT_SOLID 收录共用）。 */
export const isDecoShape = (t: number): boolean => isStairBlock(t) || isSlabBlock(t) || isWallBlock(t);
/* R61（2026-11-18）建筑装饰 IV：染色陶瓦楼梯/台阶/墙 ×5 主色 + 染色玻璃板扩展 ×6 新色
 * —— ext 段 900-920（15 + 6 = 21 块）。
 * 号段核对：900-950 空闲（R59 注释「900+ 留给后续」；全量 grep src 无 900-920 方块/物品条目
 * —— atlas/audio/fx 等处的 900+ 字面量均为纹理噪声种子/音频频率，非方块 ID）。
 * 图集 8×44=352 槽已被 R52 用尽——全部 tile 复用既有槽（换装模式，R53/R54/R55/R59 先例）：
 *   染色陶瓦三形 ×5 主色（白/橙/红/黑/青）：tile 复用 R39 染色陶瓦段 189-204（白 189 /
 *     橙 190 / 青 198 / 红 203 / 黑 204，母块全 faces 单 tile）；硬度对齐母块 1.25。
 *   染色玻璃板新 6 色（品红/黄绿/粉/灰/淡灰/棕）：tile 复用 R39b 染色玻璃段 221-236
 *     （品红 223 / 黄绿 226 / 粉 227 / 灰 228 / 淡灰 229 / 棕 233）；非实心薄片不碰撞
 *     （同 R55 四主色板 / GLASS_PANE 607「薄片不碰撞」边界），hard 0.3。
 * 形状与渲染：三阶楼梯（朝向侧表）/ 半格台阶（EXT_TOP_HEIGHTS 0.5）/ 凸柱墙——全部沿用
 *   R59 的 redstone_ext.blockGeoFor 出盒模式（isDecoShape 谓词扩展，几何代码零新增）；
 *   玻璃板走 R55 stainedPaneGeo（isStainedPane 谓词扩展，全高薄板 + 轴向邻接判定）。 */
export const STAIRS_WHITE_TERRACOTTA = 900, SLAB_WHITE_TERRACOTTA = 901, WALL_WHITE_TERRACOTTA = 902;
export const STAIRS_ORANGE_TERRACOTTA = 903, SLAB_ORANGE_TERRACOTTA = 904, WALL_ORANGE_TERRACOTTA = 905;
export const STAIRS_RED_TERRACOTTA = 906, SLAB_RED_TERRACOTTA = 907, WALL_RED_TERRACOTTA = 908;
export const STAIRS_BLACK_TERRACOTTA = 909, SLAB_BLACK_TERRACOTTA = 910, WALL_BLACK_TERRACOTTA = 911;
export const STAIRS_CYAN_TERRACOTTA = 912, SLAB_CYAN_TERRACOTTA = 913, WALL_CYAN_TERRACOTTA = 914;
export const MAGENTA_STAINED_PANE = 915, LIME_STAINED_PANE = 916, PINK_STAINED_PANE = 917;
export const GRAY_STAINED_PANE = 918, LIGHT_GRAY_STAINED_PANE = 919, BROWN_STAINED_PANE = 920;
/** R61 染色陶瓦楼梯五色（900/903/906/909/912）。 */
export const STAIRS_TERRACOTTA_IDS: readonly number[] = [
  STAIRS_WHITE_TERRACOTTA, STAIRS_ORANGE_TERRACOTTA, STAIRS_RED_TERRACOTTA, STAIRS_BLACK_TERRACOTTA, STAIRS_CYAN_TERRACOTTA,
];
/** R61 染色陶瓦台阶五色（901/904/907/910/913）——半格顶面（EXT_TOP_HEIGHTS 0.5）。 */
export const SLAB_TERRACOTTA_IDS: readonly number[] = [
  SLAB_WHITE_TERRACOTTA, SLAB_ORANGE_TERRACOTTA, SLAB_RED_TERRACOTTA, SLAB_BLACK_TERRACOTTA, SLAB_CYAN_TERRACOTTA,
];
/** R61 染色陶瓦墙五色（902/905/908/911/914）。 */
export const WALL_TERRACOTTA_IDS: readonly number[] = [
  WALL_WHITE_TERRACOTTA, WALL_ORANGE_TERRACOTTA, WALL_RED_TERRACOTTA, WALL_BLACK_TERRACOTTA, WALL_CYAN_TERRACOTTA,
];
/* R73（2026-11-18）建筑装饰 VI：安山岩/闪长岩/花岗岩楼梯/台阶/墙 ×3 石材—— ext 段 930-938（9 块）。
 * 号段核对：930-950 空闲（R61/R67 注释顺延；全量 grep src 无 930-938 方块/物品条目
 * —— atlas/audio 的 949 字面量为纹理噪声种子，非方块 ID）。
 * 图集 8×44=352 槽已被 R52 用尽——全部 tile 复用既有槽（换装模式，R59/R61/R67 先例；
 * 本项目无安山岩/闪长岩/花岗岩裸石 tile，按任务授权取近缘石材槽）：
 *   安山岩三形（930-932）：tile 复用石砖 16（灰石质近似）；
 *   闪长岩三形（933-935）：tile 复用石英 38（白色石质近似）；
 *   花岗岩三形（936-938）：tile 复用砖 13（红石质近似）。
 * 硬度对齐官方母石（/w/Andesite /w/Diorite /w/Granite 均 1.5，Stairs/Slab/Wall 继承材质硬度）。
 * 形状与渲染：三阶楼梯（朝向侧表）/ 半格台阶（EXT_TOP_HEIGHTS 0.5）/ 凸柱墙——全部沿用
 *   R59 的 redstone_ext.blockGeoFor 出盒模式（isDecoShape 谓词扩展，几何代码零新增）。
 * 碰撞：9 块实心进 EXT_SOLID（经 DECO_SHAPE_IDS 展开）；台阶部分顶面 0.5 走 EXT_TOP_HEIGHTS。 */
export const STAIRS_ANDESITE = 930, SLAB_ANDESITE = 931, WALL_ANDESITE = 932;
export const STAIRS_DIORITE = 933, SLAB_DIORITE = 934, WALL_DIORITE = 935;
export const STAIRS_GRANITE = 936, SLAB_GRANITE = 937, WALL_GRANITE = 938;
/** R73 安山岩楼梯（930）/ 台阶（931）/ 墙（932）。 */
export const ANDESITE_SHAPE_IDS: readonly number[] = [STAIRS_ANDESITE, SLAB_ANDESITE, WALL_ANDESITE];
/** R73 闪长岩楼梯（933）/ 台阶（934）/ 墙（935）。 */
export const DIORITE_SHAPE_IDS: readonly number[] = [STAIRS_DIORITE, SLAB_DIORITE, WALL_DIORITE];
/** R73 花岗岩楼梯（936）/ 台阶（937）/ 墙（938）。 */
export const GRANITE_SHAPE_IDS: readonly number[] = [STAIRS_GRANITE, SLAB_GRANITE, WALL_GRANITE];
/* R77（2026-11-18）建筑装饰 VII：瓷砖/海晶石楼梯/台阶/墙 ×2 材质 + 末地石砖—— ext 段 939-945（6 + 1 = 7 块）。
 * 号段核对：939-950 空闲（R73 注释「930-950 空闲」顺延取用；全量 grep src 无 939-945 方块/物品条目）。
 * 图集 8×44=352 槽已被 R52 用尽——全部 tile 复用既有槽（换装模式，R59/R61/R67/R73 先例）：
 *   瓷砖三形（939-941）：tile 复用石英 38（白瓷砖语义——全 faces 单 tile）；
 *   海晶石三形（942-944）：tile 复用砂岩面序 [17,17,59,60,17,17]（顶/底带纹理的砂岩族同款）；
 *   末地石砖（945）：tile 复用末地石 349（整格实心装饰，仅装饰无三形——号段经济口径）。
 * 硬度对齐官方母块（/w/Quartz 0.8 / /w/Prismarine 1.5 / /w/End_Stone_Bricks 3；三形继承材质硬度）。
 * 形状与渲染：三形沿用 R59 的 redstone_ext.blockGeoFor 出盒模式（isDecoShape 谓词扩展，几何代码
 *   零新增）；末地石砖整格实心走 blockGeoFor 整格盒体分支（isEndStoneBrick 谓词，R52 末地石同款）。
 * 碰撞：6 块三形实心进 EXT_SOLID（经 DECO_SHAPE_IDS 展开）+ 台阶部分顶面 0.5 走 EXT_TOP_HEIGHTS；
 *   末地石砖单独进 EXT_SOLID（R67_CUBE 同款整格实心口径）。 */
export const STAIRS_TILE = 939, SLAB_TILE = 940, WALL_TILE = 941;
export const STAIRS_PRISMARINE = 942, SLAB_PRISMARINE = 943, WALL_PRISMARINE = 944;
export const END_STONE_BRICKS = 945;
/** R77 瓷砖楼梯（939）/ 台阶（940）/ 墙（941）。 */
export const TILE_SHAPE_IDS: readonly number[] = [STAIRS_TILE, SLAB_TILE, WALL_TILE];
/** R77 海晶石楼梯（942）/ 台阶（943）/ 墙（944）。 */
export const PRISMARINE_SHAPE_IDS: readonly number[] = [STAIRS_PRISMARINE, SLAB_PRISMARINE, WALL_PRISMARINE];
/** R77 末地石砖整格装饰判别（redstone_ext 出盒分派 + EXT_SOLID + 契约遍历共用）。 */
export const isEndStoneBrick = (t: number): boolean => t === END_STONE_BRICKS;

/** R59 全部 12 块 + R61 染色陶瓦三形 15 块 + R73 石材三形 9 块 + R77 瓷砖/海晶石三形 6 块
 *  （EXT_SOLID 展开 + 契约遍历共用）。 */
/** R59 全部 12 块 + R61 染色陶瓦三形 15 块 + R73 石材三形 9 块 + R77 瓷砖/海晶石三形 6 块
 *  （EXT_SOLID 展开 + 契约遍历共用）。R81 三形 57 块由模块尾部 push 追加
 *  （GEO_TRIAD_MATERIALS 引用 R67 段母块——初始化顺序：三形段定义晚于本声明，
 *  立即展开会 TDZ；const 数组引用 push 合法，EXT_SOLID 展开在两者之后）。 */
export const DECO_SHAPE_IDS: number[] = [
  STAIRS_STONE_BRICKS, SLAB_STONE_BRICKS, WALL_STONE_BRICKS,
  STAIRS_SANDSTONE, SLAB_SANDSTONE, WALL_SANDSTONE,
  STAIRS_BRICKS, SLAB_BRICKS, WALL_BRICKS,
  STAIRS_QUARTZ, SLAB_QUARTZ, WALL_QUARTZ,
  ...STAIRS_TERRACOTTA_IDS, ...SLAB_TERRACOTTA_IDS, ...WALL_TERRACOTTA_IDS,
  ...ANDESITE_SHAPE_IDS, ...DIORITE_SHAPE_IDS, ...GRANITE_SHAPE_IDS,
  ...TILE_SHAPE_IDS, ...PRISMARINE_SHAPE_IDS,
];
/* R67+R68（2026-11-18）农业 III + 装饰 V：甜浆果丛 / 黑石家族 / 平滑·切制石族 / 仙人掌
 * —— ext 段 921-929（农业 1 + 装饰 7 + 仙人掌 1）。
 * 号段核对：921-950 空闲（R61 注释「900-950 空闲」顺延；全量 grep src 无 921-929 方块/物品条目）。
 * 图集 8×44=352 槽已被 R52 用尽——全部 tile 复用既有槽（换装模式，R53/R54/R55/R59/R61 先例）：
 *   甜浆果丛(921)：tile 复用虞美人 23（官方 sweet_berry_bush 十字面植物，本批无甜浆果贴图槽）。
 *   黑石家族：磨制黑石(922)/黑石砖(924) 复用黑曜石 tile 39（深黑石质近似）、玄武岩(923) 复用石头 tile 3。
 *   平滑石(925)/平滑砂岩(926)/切制砂岩(927)/切制红砂岩(928)：复用石头 3 / 砂岩面序 [17,17,59,60,17,17]
 *     （红砂岩无槽——切制红砂岩按砂岩外观近似，边界记录）。
 *   仙人掌(929)：tile 复用绿色羊毛 89（官方仙人掌绿色；此前仙人掌仅 orbs.ts 记录为边界，
 *     本批补注册——ext 旁表身份 + crops 随机刻生长 + 顶段自动断蒂掉绿染料）。
 * 硬度对齐官方（/w/Polished_Blackstone /w/Basalt /w/Smooth_Stone /w/Cut_Sandstone /w/Cactus）：
 *   磨制黑石 2 / 玄武岩 1.25 / 黑石砖 1.5 / 平滑石 2 / 平滑砂岩 2 / 切制砂岩 0.8 / 切制红砂岩 0.8 / 仙人掌 0.4。
 * 实心：8 块整格立方进 EXT_SOLID（R67_CUBE_IDS 展开）；甜浆果丛为十字面植物非实心（不碰撞可穿过）。
 * 渲染：8 块整格走 redstone_ext.blockGeoFor 出盒（BLOCKS.tiles 单盒，R40 模式）；甜浆果丛走
 *   crossGeo 十字面（R52 紫颂植物同族，高度随生长阶段缩放，阶段侧表在 crops.berryStages）。 */
export const SWEET_BERRY_BUSH = 921;
export const POLISHED_BLACKSTONE = 922, BASALT = 923, BLACKSTONE_BRICKS = 924;
export const SMOOTH_STONE = 925, SMOOTH_SANDSTONE = 926;
export const CUT_SANDSTONE = 927, CUT_RED_SANDSTONE = 928;
export const CACTUS = 929;
export const isSweetBerryBush = (t: number): boolean => t === SWEET_BERRY_BUSH;
export const isCactus = (t: number): boolean => t === CACTUS;
/** R67 整格实心 ext 方块 8 块（EXT_SOLID 展开 + blockGeoFor 分派 + 契约遍历共用）。 */
export const R67_CUBE_IDS: readonly number[] = [
  POLISHED_BLACKSTONE, BASALT, BLACKSTONE_BRICKS,
  SMOOTH_STONE, SMOOTH_SANDSTONE, CUT_SANDSTONE, CUT_RED_SANDSTONE,
  CACTUS,
];
/** R67 整格立方判别（redstone_ext 出盒分派用）。 */
export const isR67Cube = (t: number): boolean => R67_CUBE_IDS.includes(t);

/* R78（2026-11-19）下界群系 II：灵魂沙 / 绯红菌岩 / 诡异菌岩 —— ext 段 946-948（3 块整格）。
 * 号段核对：946-950 空闲（R77 注释「939-950 空闲」顺延取 946-948；全量 grep src/test 无 946-948
 * 方块/物品条目）。图集 8×44=352 槽已被 R52 用尽——全部 tile 复用既有槽（换装模式，
 * R48/R53/R59/R61/R67 先例；侦察 blocks.ts 定槽）：
 *   灵魂沙(946)：tile 复用泥土棕 2（DIRT——灵魂沙深棕近缘；项目无灵魂沙贴图槽，边界记录）。
 *   绯红菌岩(947)：tile 复用红色羊毛 42（WOOL_RED——R55 旗帜红同槽；绯红菌盖红色近缘）。
 *   诡异菌岩(948)：tile 复用青色羊毛 90（WOOL_CYAN——诡异青色近缘）。
 * 硬度对齐官方（/w/Soul_Sand 0.5；菌岩同下界岩 0.4 项目口径）。
 * 玄武岩三角洲地表复用既有 BASALT(923)（R67 已注册：EXT_SOLID/blockGeoFor/创造库全通），
 * 不加新 ID（号段经济口径）。实心：3 块整格立方进 EXT_SOLID（NETHER2_SOLID_IDS 展开，
 * R67_CUBE_IDS 同款口径）；渲染走 redstone_ext.blockGeoFor 出盒（isNether2Cube 分派，R40 模式）。
 * 地表落格：extworldgen.stampNetherSurface 逐格 ext 登记（ext 旁表通道，u8 数据区零 schema 变化）。 */
export const SOUL_SAND = 946, CRIMSON_NYLIUM = 947, WARPED_NYLIUM = 948;
/* R79（2026-11-21）快赢补丁：陷阱箱子 / 测重压力板 / 干草块 —— ext 段 950-962。
 * 号段核对：949-962 空闲（R78 注释「946-950 空闲」顺延取 950-962（949 留空对齐偶数基址约定）；
 * 全量 grep src/test 无 950-962 方块/物品条目——atlas.ts 的 949 字面量为纹理噪声种子，
 * crops/fluid 的 4294967296 为位运算乘数，均非方块 ID）。
 * 图集：内容注册修复批（2026-11-22）已把这批从历史复用槽迁入空闲带 [534, 539]
 * （陷阱箱 536 / 轻质测重板 537 / 重质测重板 538 / 干草块侧 534·顶 535；账本见
 * test/contracts/atlas_capacity.ts 修复批追列与 alignment）：
 *   陷阱箱子（950-957）：tile 536 专用（带锁扣，四面对称——mesher 的双箱左右半贴图
 *     特判只走 u8 数据区路径，ext 旁表出盒渲染拿不到世界上下文，边界记录）。
 *     官方 /w/Trapped_Chest：箱子 + 绊线钩 shapeless → 1；「inactive while not being accessed，
 *     but activates when accessed」，激活时 power = 访问玩家数（单人 = 15），并强充能下方
 *     不透明方块（同压力板）；比较器读容量不读开关（isChest 泛化后 containerFillAt 自动覆盖）。
 *     开/关两态直接编码进方块 ID（on 占 bit0，族基址 950 为偶数 → ^1 翻转，同 R57 拉杆/
 *     按钮附着变体编码；朝向序对齐 CHEST 29/88/89/90：+z/+x/-x/-z 每朝向 off/on 两 ID）。
 *     openChest/closeChest 经 setBlock 切态 → notifyRedstone 天然触发网络重算（无需模拟通道）。
 *   测重压力板（958-961）：轻质（金）958/959、重质（铁）960/961，off/on 两态。
 *     官方 /w/Light_Weighted_Pressure_Plate：1 金锭 → 1，信号 = 实体数（上限 15）；
 *     /w/Heavy_Weighted_Pressure_Plate：2 铁锭 → 1，信号 = ceil(实体数/10)（上限 15）；硬度均 0.5。
 *     踩踏开关复用压力板通道（redstone.ts plateCells 反向检测扩展），模拟强度经
 *     __mcWeightedPlateLevels 侧表 + analogLevelAt 注入线 BFS（探测器/目标方块 D613 通道同款）。
 *   干草块（962）：整格实心储方块；官方 /w/Hay_Block：9 小麦 3×3 → 1、1 → 9 小麦双向、
 *     「Falling onto a hay bale reduces the fall damage by 80%」（摔落伤害 ×0.2）；硬度 0.5。
 *     tile 534 干草块侧 / 535 干草块顶（项目专属程序化纹理，不再复用羊毛槽）。
 * 渲染：陷阱箱/测重板/干草块均走 redstone_ext.blockGeoFor 出盒（R40 粘液块整格同款；
 * 测重板为薄板盒体 y ∈ 0..0.0625，官方 1px 高，非实心不碰撞——同 u8 压力板「地面小件」语义）。 */
export const TRAPPED_CHEST_BASE = 950;
export const LIGHT_WEIGHTED_PLATE = 958, LIGHT_WEIGHTED_PLATE_ON = 959;
export const HEAVY_WEIGHTED_PLATE = 960, HEAVY_WEIGHTED_PLATE_ON = 961;
export const HAY_BLOCK = 962;
/** 陷阱箱子（4 朝向 × 开/关，950-957；on 占 bit0，同族翻转）。 */
export const isTrappedChest = (t: number): boolean => t >= TRAPPED_CHEST_BASE && t < TRAPPED_CHEST_BASE + 8;
/** 陷阱箱子开态（官方：打开容器时激活输出 15）。 */
export const trappedChestOn = (t: number): boolean => isTrappedChest(t) && (t & 1) === 1;
/** 陷阱箱子开/关态翻转（同族 bit0 翻转；非陷阱箱返回自身）。 */
export const trappedChestToggle = (t: number): number => isTrappedChest(t) ? t ^ 1 : t;
/** 测重压力板（轻质金 958/959、重质铁 960/961；off/on 两态）。 */
export const isWeightedPlate = (t: number): boolean =>
  (t >= LIGHT_WEIGHTED_PLATE && t <= HEAVY_WEIGHTED_PLATE_ON);
/** 测重板 off/on 同族翻转（非测重板返回自身）。 */
export const weightedPlatePressed = (t: number): number =>
  t === LIGHT_WEIGHTED_PLATE ? LIGHT_WEIGHTED_PLATE_ON : t === LIGHT_WEIGHTED_PLATE_ON ? LIGHT_WEIGHTED_PLATE
    : t === HEAVY_WEIGHTED_PLATE ? HEAVY_WEIGHTED_PLATE_ON : t === HEAVY_WEIGHTED_PLATE_ON ? HEAVY_WEIGHTED_PLATE : t;
/** 测重板族（金=轻质 / 铁=重质）。 */
export const isLightWeightedPlate = (t: number): boolean => t === LIGHT_WEIGHTED_PLATE || t === LIGHT_WEIGHTED_PLATE_ON;
export const isHeavyWeightedPlate = (t: number): boolean => t === HEAVY_WEIGHTED_PLATE || t === HEAVY_WEIGHTED_PLATE_ON;
/** 官方信号公式（/w/Light_Weighted_Pressure_Plate / /w/Heavy_Weighted_Pressure_Plate）：
 *  轻质 = 实体数（上限 15）；重质 = ceil(实体数 / 10)（上限 15）。 */
export const weightedPlateSignal = (count: number, heavy: boolean): number =>
  Math.max(0, Math.min(15, heavy ? Math.ceil(count / 10) : Math.floor(count)));
/** 陷阱箱放置朝向：正面（锁扣）朝玩家（视线水平方向的相反侧），语义同 chestFacingId
 *  （off 态基址：+z=950、+x=952、-x=954、-z=956）。 */
export const trappedChestFacingId = (dx: number, dz: number): number =>
  Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? 954 : 952) : (dz > 0 ? 956 : 950);
/** 干草块摔落伤害系数（官方 /w/Hay_Block：摔落伤害 -80% → 保留 20%）。 */
export const HAY_FALL_DAMAGE_FACTOR = 0.2;
export const isHayBlock = (t: number): boolean => t === HAY_BLOCK;
/** R78 下界群系地表整格实心 3 块（EXT_SOLID 展开 + blockGeoFor 分派 + 契约遍历共用）。 */
export const NETHER2_SOLID_IDS: readonly number[] = [SOUL_SAND, CRIMSON_NYLIUM, WARPED_NYLIUM];
/** R78 下界群系整格立方判别（redstone_ext 出盒分派用）。 */
export const isNether2Cube = (t: number): boolean => NETHER2_SOLID_IDS.includes(t);

/* 第16波（2026-11-21）探索结构 / 考古 / 细雪 / 落雷引燃 —— ext 段 996-999（4 块）
 * 号段核对：R81 注释「996-1023 留空给后续」的前四位（全库 rg 确认 996-999 无方块/物品条目；
 * 同批伙伴为村民经济/袭击/进度体系，不取方块号段）。KERNEL_ID_COUNT=2048 内零表位宽变化。
 *   POWDER_SNOW 996：细雪（整格 EXT_GRID 数据区主通道；OPAQUE 渲染、非实心——实体/玩家下陷）。
 *   SUSPICIOUS_SAND 997 / SUSPICIOUS_GRAVEL 998：可疑的沙/沙砾（考古刷子目标；整格实心）。
 *   FIRE_BLOCK 999：火焰（十字面植物 + 亮度 15；数据区主通道，落雷/Campfire 引燃）。
 * 图集：第16波账本段 [529, 532]（第12/15波未占用的 [529, 596) 空闲带；见 atlas_capacity）。
 * 官方依据（minecraft.wiki，2026-11-21 抓取）：/w/Powder_Snow /w/Suspicious_Sand /
 *   /w/Suspicious_Gravel /w/Fire /w/Brush /w/Archaeology。 */
export const POWDER_SNOW = 996, SUSPICIOUS_SAND = 997, SUSPICIOUS_GRAVEL = 998, FIRE_BLOCK = 999;
/** 细雪（实体下陷 + 冰冻伤害；非实心）。 */
export const isPowderSnow = (t: number): boolean => t === POWDER_SNOW;
/** 考古可疑方块（刷子右键目标）。 */
export const isSuspiciousBlock = (t: number): boolean => t === SUSPICIOUS_SAND || t === SUSPICIOUS_GRAVEL;
/** 可疑方块刷净后的承载方块（沙 / 沙砾）。 */
export const suspiciousRevealedAs = (t: number): number =>
  t === SUSPICIOUS_SAND ? SAND : t === SUSPICIOUS_GRAVEL ? GRAVEL : t;
/** 火焰方块（十字面、自发光、非实心）。 */
export const isFireBlock = (t: number): boolean => t === FIRE_BLOCK;
/** 第16波整格主通道 4 块（EXT_GRID/OPAQUE/EMISSION 展开共用）。 */
export const W16_GRID_IDS: readonly number[] = [POWDER_SNOW, SUSPICIOUS_SAND, SUSPICIOUS_GRAVEL, FIRE_BLOCK];
/** 第16波实心整格（可疑沙/砾；细雪下陷、火焰可穿过）。 */
export const W16_SOLID_IDS: readonly number[] = [SUSPICIOUS_SAND, SUSPICIOUS_GRAVEL];

/* 第17波（2026-11-22）生存核心：营火 —— ext 段 1700-1701（2 块）
 * 号段核对：第15波占用 1610-1699、第12波占用 1800-1803；1700-1799 为空闲段（R81 注释
 *「1700-1899 留给后续」；全库 rg 确认 1700/1701 无方块/物品条目）。KERNEL_ID_COUNT=2048
 * 内零表位宽变化；同时避开 963-1080 段（r82_dye_wood 对该段做完整性计数）。
 *   CAMPFIRE(1700)：点燃态（亮度 15 → 必须落数据区主通道 EXT_GRID，参与 wasm 光照 BFS）。
 *   CAMPFIRE_UNLIT(1701)：熄灭态（同整格主通道；放置/熄火切换 ID，同熔炉 lit/unlit 先例）。
 * 图集：第17波账本槽 533（[533,596] 空闲带；见 atlas_capacity 第17波追列），ATLAS_ROWS 不动。
 * 官方依据（minecraft.wiki，2026-11-22 抓取）：/w/Campfire（亮度 15、4 格烹饪槽 30s/件、
 *   站上每 0.5s 1 点火焰伤害、水/水桶熄灭、3 木棍 + 3 原木 + 1 煤/木炭合成）。 */
export const CAMPFIRE = 1700, CAMPFIRE_UNLIT = 1701;
export const isCampfire = (t: number): boolean => t === CAMPFIRE || t === CAMPFIRE_UNLIT;
export const isLitCampfire = (t: number): boolean => t === CAMPFIRE;
export const campfireLitOf = (t: number): number => isCampfire(t) ? CAMPFIRE : t;
export const campfireUnlitOf = (t: number): number => isCampfire(t) ? CAMPFIRE_UNLIT : t;
/** 第17波整格主通道 2 块（EXT_GRID/OPAQUE/EXT_SOLID 展开共用）。 */
export const W17_GRID_IDS: readonly number[] = [CAMPFIRE, CAMPFIRE_UNLIT];
/** 官方细雪冰冻：进入 7s 后每 2s 1 点伤害（/w/Powder_Snow "starts freezing after 7 seconds"）。 */
export const POWDER_FREEZE_DELAY = 7, POWDER_FREEZE_INTERVAL = 2;
/** 官方虚空伤害：每 1s 4 点（/w/Void "deals 4 damage per second"）。 */
export const VOID_DAMAGE = 4, VOID_INTERVAL = 1;
/** 虚空判定高度（世界底部以下；末地外岛掉出即触发）。 */
export const VOID_Y = -2;

/* R81（2026-11-21）地质方块批量注册与石材三形大补齐 —— ext 段 963-995（本体 33 块，连续段）
 * + 1024-1080（三形 19 材质 × 楼梯/台阶/墙 = 57 块）。
 * 号段核对：949 保持留空（R79 偶数基址约定）、963-995 顺延取满、996-1023 留空给后续、
 * 1024-1080 为三形专用段（基址 1024 对齐 2^10，材质 ×3 + 形 → (t-1024)%3 算术判形，
 * 热路径 O(1)，禁数组线性扫——性能守则第 1 条）；KERNEL_ID_COUNT=2048 内零表位宽变化。
 * 全量 grep src/test 无 963-1080 方块/物品条目（atlas/audio 的 949+ 字面量为纹理种子，非 ID）。
 * 图集：第0波已扩容 8×88=704 槽（LEDGER_FIRST_FREE=352 起），本批新画 tile 352-388（37 张，
 * 见 atlas.ts R81 段与 test/contracts/atlas_capacity.ts 账本追列），三形 tile 全复用母块槽。
 * 官方依据（minecraft.wiki）：/w/Deepslate（硬度 3、挖掉圆石变体）系列 / /w/Tuff 1.5 /
 * /w/Calcite 0.75 / /w/Red_Sandstone / /w/Coarse_Dirt / /w/Podzol / /w/Mycelium /
 * /w/Rooted_Dirt / /w/Dirt_Path 0.65（顶面 15/16 高） / /w/Prismarine_Bricks 1.5 /
 * /w/Dark_Prismarine 1.5 / /w/Bone_Block 2 / /w/Froglight 0.3（亮度 15） /
 * /w/Nether_Wart_Block 1 / /w/Shroomlight 1（亮度 15） / /w/Blackstone 1.5。
 * 整格实心 33 块全部进 EXT_GRID（第0波数据区主通道：网格/光照/AO/远景 LOD 原生生效），
 * EXT_SOLID/OPAQUE 同步收录；蛙明灯 ×3 / 菌光体进 EMISSION（官方亮度 15）。
 * 三形沿用 R59 blockGeoFor 出盒模式（isDecoShape 谓词扩展，几何代码零新增）；台阶半格顶面
 * 0.5 进 EXT_TOP_HEIGHTS；土径顶面 15/16 = 0.9375 进 EXT_TOP_HEIGHTS（玩家碰撞通道）。 */
export const DEEPSLATE = 963, COBBLED_DEEPSLATE = 964, POLISHED_DEEPSLATE = 965;
export const DEEPSLATE_BRICKS = 966, DEEPSLATE_TILES = 967;
export const DEEPSLATE_COAL_ORE = 968, DEEPSLATE_IRON_ORE = 969, DEEPSLATE_COPPER_ORE = 970;
export const DEEPSLATE_GOLD_ORE = 971, DEEPSLATE_REDSTONE_ORE = 972, DEEPSLATE_LAPIS_ORE = 973;
export const DEEPSLATE_DIAMOND_ORE = 974, DEEPSLATE_EMERALD_ORE = 975;
export const TUFF = 976, CALCITE = 977;
export const RED_SAND = 978, RED_SANDSTONE = 979, SMOOTH_RED_SANDSTONE = 980;
export const COARSE_DIRT = 981, PODZOL = 982, MYCELIUM = 983, ROOTED_DIRT = 984, DIRT_PATH = 985;
export const PRISMARINE_BRICKS = 986, DARK_PRISMARINE = 987;
export const BONE_BLOCK = 988;
export const FROGLIGHT_OCHRE = 989, FROGLIGHT_VERDANT = 990, FROGLIGHT_PEARLESCENT = 991;
export const NETHER_WART_BLOCK = 992, WARPED_WART_BLOCK = 993, SHROOMLIGHT = 994;
export const BLACKSTONE = 995;
/** R81 整格立方段（963-995 连续 33 块）：EXT_GRID/EXT_SOLID/OPAQUE 展开与 redstone_ext
 *  动画兜底分派共用；号段算术判别 O(1)。 */
export const GEO_CUBE_IDS: readonly number[] = Array.from({ length: 33 }, (_, i) => 963 + i);
/** R81 整格立方判别（963-995 连续段算术；EXT_GRID 成员 + blockGeoFor 活塞动画兜底共用）。 */
export const isGeoCube = (t: number): boolean => t >= 963 && t <= 995;
/** 土径（985）：官方顶面 15/16 高（0.9375）——玩家碰撞通道（床 9/16 同型）。 */
export const DIRT_PATH_TOP = 0.9375;
/** 铲子可压实为土径的方块（官方 /w/Dirt_Path：dirt/grass/coarse dirt/podzol/mycelium/
 * rooted dirt；沼泽/丛林草方块沿用项目变体同语义）。Set 判别 O(1)。 */
export const PATHABLE_SET: ReadonlySet<number> = new Set([
  DIRT, GRASS, GRASS_SWAMP, GRASS_JUNGLE, COARSE_DIRT, PODZOL, MYCELIUM, ROOTED_DIRT,
]);
export const canPath = (t: number): boolean => PATHABLE_SET.has(t);

/* —— R81 石材三形大补齐（1024-1080）：19 材质 × 楼梯/台阶/墙 ——
 * 材质序 = GEO_TRIAD_MATERIALS（母块 ID）；id = 1024 + 材质*3 + (0 楼梯 / 1 台阶 / 2 墙)。
 * 官方三形存在性对齐：深板岩五变体 / 海晶石砖 / 暗海晶石 / 黑石 / 磨制黑石 / 磨制黑石砖（=
 * 既有 924 黑石砖语义）/ 红砂岩 / 凝灰岩 / 末地石砖（既有 945 本体补三形）官方 stairs+slab+wall
 * 全齐；紫珀官方无 wall、平滑石/平滑·切制砂岩官方仅 slab——按「系列完整性」项目口径补全
 * 三形（同 R73 安山岩三形对无三形裸石的扩展口径，边界见 alignment R81 行）。
 * tile 全复用母块槽（零新槽）；母块本身在本波或此前已注册。 */
export const GEO_TRIAD_BASE = 1024, GEO_TRIAD_END = 1080;
/** 木板三形段（7 材质 × 楼梯/台阶/墙 = 21 块）：1702-1722。
 *  号段核对：1700/1701 为第17波营火；1702-1799 空闲（第15波注释「1702-1899 留给后续」），
 *  全库 rg 确认 1702-1722 无方块/物品条目。与石材段解耦为第二段，保持 1024-1080 既有
 *  号段/契约不变；isGeoStair/Slab/Wall 统一走两段算术（O(1)）。 */
export const WOOD_TRIAD_BASE = 1702, WOOD_TRIAD_END = 1722;
/** 三形材质序（母块 ID，19 项）——契约遍历与配方表驱动共用。 */
export const GEO_TRIAD_MATERIALS: readonly number[] = [
  DEEPSLATE, COBBLED_DEEPSLATE, POLISHED_DEEPSLATE, DEEPSLATE_BRICKS, DEEPSLATE_TILES,
  PRISMARINE_BRICKS, DARK_PRISMARINE, BLACKSTONE, POLISHED_BLACKSTONE, BLACKSTONE_BRICKS,
  RED_SANDSTONE, TUFF, CALCITE, END_STONE_BRICKS, PURPUR,
  SMOOTH_STONE, SMOOTH_SANDSTONE, CUT_SANDSTONE, CUT_RED_SANDSTONE,
];
/** (材质序号, 形 0 楼梯/1 台阶/2 墙) → 三形 ID。 */
export const geoTriadId = (matIdx: number, shape: number): number => GEO_TRIAD_BASE + matIdx * 3 + shape;
/** 三形段形序号（0 楼梯 / 1 台阶 / 2 墙；石材段 + 木板段；-1 = 非三形）。 */
const triadShapeOf = (t: number): number => {
  if (t >= GEO_TRIAD_BASE && t <= GEO_TRIAD_END) return (t - GEO_TRIAD_BASE) % 3;
  if (t >= WOOD_TRIAD_BASE && t <= WOOD_TRIAD_END) return (t - WOOD_TRIAD_BASE) % 3;
  return -1;
};
/** 三形段任一（石材 1024-1080 + 木板 1702-1722）。 */
export const isGeoTriad = (t: number): boolean => triadShapeOf(t) >= 0;
/** 三形段内楼梯（段算术 O(1)）。 */
export const isGeoStair = (t: number): boolean => triadShapeOf(t) === 0;
/** 三形段内台阶（半格顶面 0.5）。 */
export const isGeoSlab = (t: number): boolean => triadShapeOf(t) === 1;
/** 三形段内墙。 */
export const isGeoWall = (t: number): boolean => triadShapeOf(t) === 2;
/** R81 三形全部 57 块（DECO_SHAPE_IDS 展开 + 契约遍历共用）。 */
export const GEO_TRIAD_IDS: readonly number[] = (() => {
  const ids: number[] = [];
  for (let m = 0; m < GEO_TRIAD_MATERIALS.length; m++) for (let s = 0; s < 3; s++) ids.push(geoTriadId(m, s));
  return ids;
})();
DECO_SHAPE_IDS.push(...GEO_TRIAD_IDS); // R81 三形入装饰形状总表（EXT_SOLID 展开在本行之后）

/* ---- R82（第4波）染色装饰与木族批量注册 —— ext 段 1081-1329（249 块）----
 * 号段核对：1081-2047 空闲（R81 注释「996-1023 留空给后续、1024-1080 三形专用段」顺延；
 * 全量 grep src/test 无 1081-1329 方块/物品条目）。KERNEL_ID_COUNT=2048 内零表位宽变化。
 * 图集：第0波账本段 [352,704)，R81 已用 [352,389]；本批新画 [390,487] 98 张（atlas.ts R82 段 +
 * test/contracts/atlas_capacity.ts 账本追列基线 488），染色玻璃板/旗帜/床全复用既有槽零新画。
 * 色序约定：white→black（= mobrules.SHEEP_COLORS / DYE_OF_COLOR / R39b 玻璃 tile 221-236 同序；
 * 本文件零依赖不 import mobrules——契约断言两处色序一致）。 */

/** 16 色名（white→black 固定序；与 mobrules.SHEEP_COLORS 逐项一致，契约守护）。 */
export const DYE_COLOR_NAMES: readonly string[] = [
  'white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray',
  'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black',
];

/* —— 混凝土（官方 /w/Concrete：粉末遇水固化；粉末/混凝土各 16 色）——
 *   粉末 1081-1096、混凝土 1097-1112（同色序号对齐：粉末 i ⇄ 混凝土 i，差恒 16）。
 *   固化接线：放置时邻水即固化（interaction）+ 水扩散到粉末邻格时固化（fluid tickWater），
 *   事件驱动零周期扫描。粉末放置下落同沙/沙砾（interaction 既有通道）。 */
export const CONCRETE_POWDER_BASE = 1081, CONCRETE_BASE = 1097;
export const isConcretePowder = (t: number): boolean => t >= CONCRETE_POWDER_BASE && t < CONCRETE_BASE;
export const isConcrete = (t: number): boolean => t >= CONCRETE_BASE && t < CONCRETE_BASE + 16;
/** 粉末 ⇄ 混凝土 同色互换（非粉末/混凝土返回自身）。 */
export const concreteOfPowder = (t: number): number => isConcretePowder(t) ? t - CONCRETE_POWDER_BASE + CONCRETE_BASE : t;
export const powderOfConcrete = (t: number): number => isConcrete(t) ? t - CONCRETE_BASE + CONCRETE_POWDER_BASE : t;

/* —— 六个新木材族（官方 /w/Spruce /w/Birch /w/Jungle /w/Acacia /w/Dark_Oak /w/Mangrove）——
 *   每族 3 块：原木 0 / 去皮原木 1 / 木板 2（1113-1130 连续段，(t-BASE)%3 算术判形 O(1)）。
 *   另：既有橡木/樱木的去皮原木（1131/1132）——斧头右键剥皮（interaction）全 8 种原木覆盖。
 *   不做树叶/树苗/树生成（无群系树更新，世界生成输出不变——WG 33 仅为珊瑚礁缓存口径）；
 *   木板三形（楼梯/台阶/墙）由本文件尾部 WOOD_TRIAD_MATERIALS 第二段 1702-1722 落地。 */
export const WOOD_BASE = 1113;
export const WOOD_FAMILIES: readonly { key: string; zh: string; en: string }[] = [
  { key: 'spruce', zh: '云杉', en: 'Spruce' },
  { key: 'birch', zh: '白桦', en: 'Birch' },
  { key: 'jungle', zh: '丛林', en: 'Jungle' },
  { key: 'acacia', zh: '金合欢', en: 'Acacia' },
  { key: 'dark_oak', zh: '深色橡木', en: 'Dark Oak' },
  { key: 'mangrove', zh: '红树', en: 'Mangrove' },
];
/** (族序号, kind 0 原木/1 去皮/2 木板) → 方块 ID。 */
export const woodId = (fam: number, kind: number): number => WOOD_BASE + fam * 3 + kind;
export const OAK_STRIPPED = 1131, CHERRY_STRIPPED = 1132;
/** 六族任一原木/去皮/木板（号段算术 O(1)）。 */
export const isWoodAny = (t: number): boolean => t >= WOOD_BASE && t <= WOOD_BASE + 17;
export const isWoodLog = (t: number): boolean => isWoodAny(t) && (t - WOOD_BASE) % 3 === 0;
export const isWoodStripped = (t: number): boolean =>
  (isWoodAny(t) && (t - WOOD_BASE) % 3 === 1) || t === OAK_STRIPPED || t === CHERRY_STRIPPED;
export const isWoodPlanks = (t: number): boolean => isWoodAny(t) && (t - WOOD_BASE) % 3 === 2;
/** 任意可剥皮原木（六族 + 橡木 LOG(4) + 樱木 CHERRY_LOG(605)）→ 剥皮后 ID；不可剥返回 0。 */
export const strippedOf = (t: number): number => {
  if (isWoodLog(t)) return t + 1;
  if (t === LOG) return OAK_STRIPPED;
  if (t === CHERRY_LOG) return CHERRY_STRIPPED;
  return 0;
};
/** 剥皮原木 → 原本体（不可逆剥皮不还原——官方同语义；未知返回 0）。 */
export const logOfStripped = (t: number): number => {
  if (isWoodAny(t) && (t - WOOD_BASE) % 3 === 1) return t - 1;
  if (t === OAK_STRIPPED) return LOG;
  if (t === CHERRY_STRIPPED) return CHERRY_LOG;
  return 0;
};
/** (族序号) → 族原木 ID（配方/创造库遍历用）。 */
export const woodLogId = (fam: number): number => woodId(fam, 0);
/** 六族木板 ID 序（配方/契约遍历用）。 */
export const WOOD_PLANK_IDS: readonly number[] = WOOD_FAMILIES.map((_, f) => woodId(f, 2));
/* —— 木板三形（ext 1702-1722）：橡木 + 六族木板 × 楼梯/台阶/墙 ——
 * 官方木楼梯/木台阶存在；木墙官方无（同紫珀墙的项目「系列完整性」口径，边界记录）。
 * id = WOOD_TRIAD_BASE + 材质序号*3 + 形（0 楼梯 / 1 台阶 / 2 墙）；材质序 = 橡木 + 六族。 */
export const WOOD_TRIAD_MATERIALS: readonly number[] = [PLANKS, ...WOOD_PLANK_IDS];
/** (材质序号, 形 0 楼梯/1 台阶/2 墙) → 木板三形 ID。 */
export const woodTriadId = (matIdx: number, shape: number): number => WOOD_TRIAD_BASE + matIdx * 3 + shape;
/** 木板三形全部 21 块（DECO_SHAPE_IDS 展开 + 契约遍历共用）。 */
export const WOOD_TRIAD_IDS: readonly number[] = (() => {
  const ids: number[] = [];
  for (let m = 0; m < WOOD_TRIAD_MATERIALS.length; m++) for (let s = 0; s < 3; s++) ids.push(woodTriadId(m, s));
  return ids;
})();
DECO_SHAPE_IDS.push(...WOOD_TRIAD_IDS); // 木板三形入装饰形状总表（EXT_SOLID/EXT_TOP_HEIGHTS 展开在其后）

/* —— 染色系补全 —— */
/* 染色玻璃板补 6 色（官方 16 色剩余：白/橙/青/淡蓝/紫/黑；R55 4 主色 + R61 6 色 + 本批 6 色 = 16 全）。
 * tile 复用 R39b 染色玻璃段 221-236（tile = 221 + 色序号，R55/R61 既有同源）。 */
export const WHITE_STAINED_PANE = 1133, ORANGE_STAINED_PANE = 1134, CYAN_STAINED_PANE = 1135;
export const LIGHT_BLUE_STAINED_PANE = 1136, PURPLE_STAINED_PANE = 1137, BLACK_STAINED_PANE = 1138;
/* 染色蜡烛 ×16（官方 /w/Candle：蜡烛 + 染料 → 对应色蜡烛；1139-1154 色序号 = t - 基址）。
 * 既有 u8 CANDLE(23) 为未染色蜡烛；几何 blockGeoFor 小烛身（FLAG_CANDLE mesher 特判只走 u8 路径，
 * ext 旁表出盒渲染拿不到 mesher 通道——同 R79 陷阱箱边界）。 */
export const CANDLE_DYE_BASE = 1139, CANDLE_DYE_END = 1154;
export const isDyedCandle = (t: number): boolean => t >= CANDLE_DYE_BASE && t <= CANDLE_DYE_END;
export const candleColorOf = (t: number): number => isDyedCandle(t) ? t - CANDLE_DYE_BASE : -1;
/* 旗帜补 13 色（官方 16 色剩余；1155-1167 色序号按 BANNER_EXT_COLORS 表序——red/blue/white 既有
 * u8 段外的其余 13 色）。tile 复用羊毛段（同 R55 三色先例）。 */
export const BANNER_EXT_BASE = 1155, BANNER_EXT_END = 1167;
/** 旗帜 13 新色的色序号表（DYE_COLOR_NAMES 序号；1155+i ↔ 该色）。 */
export const BANNER_EXT_COLORS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 15];
export const bannerExtColorOf = (t: number): number =>
  t >= BANNER_EXT_BASE && t <= BANNER_EXT_END ? BANNER_EXT_COLORS[t - BANNER_EXT_BASE]! : -1;
/* 染色床 ×16（官方 /w/Bed：任意床 + 染料 → 对应色；1168-1295 = 16 色 × 8 ID）。
 * 编码：BED_EXT_BASE + color*8 + facing*2 + head（facing 0=+z 1=+x 2=-z 3=-x 与 u8 床一致，
 * head 占 bit0）。u8 既有床（46/95-101）保持「床（红色）」语义不动——旧档零迁移；
 * 本表色序号 = DYE_COLOR_NAMES 序（红 = 14 号）。 */
export const BED_EXT_BASE = 1168, BED_EXT_END = 1295;
export const isExtBed = (t: number): boolean => t >= BED_EXT_BASE && t <= BED_EXT_END;
/** 染色床 → 色序号（-1 非染色床）。 */
export const extBedColorOf = (t: number): number => isExtBed(t) ? (t - BED_EXT_BASE) >> 3 : -1;
/** (朝向, 是否床头, 色序号) → 染色床 ID。 */
export const extBedOf = (facing: number, head: boolean, color: number): number =>
  BED_EXT_BASE + ((color & 15) << 3) + (((facing % 4) + 4) % 4) * 2 + (head ? 1 : 0);

/* —— 珊瑚系（官方 /w/Coral：5 型 × (块/株/扇) × (活/失活)；1296-1325 = 5 × 6）——
 *   型序：管/脑/气泡/火/鹿角（官方 5 型）。每型 6 块：活块 0 / 活株 1 / 活扇 2 /
 *   失活块 3 / 失活株 4 / 失活扇 5（(t-BASE)%6 算术判别 O(1)）。
 *   失活接线：活珊瑚放置时 6 邻无水 → 立即失活（官方 "dies within a few seconds"
 *     的放置瞬时近似，无渐进衰减 tick——边界记录）。珊瑚礁走 extworldgen 确定性后处理。 */
export const CORAL_BASE = 1296, CORAL_END = 1325;
export const CORAL_TYPES: readonly { zh: string; en: string; col: readonly [number, number, number] }[] = [
  { zh: '管', en: 'Tube', col: [50, 100, 165] },
  { zh: '脑纹', en: 'Brain', col: [200, 100, 150] },
  { zh: '气泡', en: 'Bubble', col: [145, 80, 185] },
  { zh: '火', en: 'Fire', col: [195, 45, 45] },
  { zh: '鹿角', en: 'Horn', col: [220, 190, 75] },
];
/** (型序号, 形 0 活块/1 活株/2 活扇/3 失活块/4 失活株/5 失活扇) → 珊瑚 ID。 */
export const coralId = (type: number, variant: number): number => CORAL_BASE + type * 6 + variant;
export const isCoralAny = (t: number): boolean => t >= CORAL_BASE && t <= CORAL_END;
export const isCoralBlock = (t: number): boolean => isCoralAny(t) && (t - CORAL_BASE) % 3 === 0; // 变体 0 活块 / 3 失活块
export const isCoralPlant = (t: number): boolean => isCoralAny(t) && (t - CORAL_BASE) % 6 % 3 === 1;
export const isCoralFan = (t: number): boolean => isCoralAny(t) && (t - CORAL_BASE) % 6 % 3 === 2;
export const isCoralDead = (t: number): boolean => isCoralAny(t) && (t - CORAL_BASE) % 6 >= 3;
/** 活珊瑚 → 失活变体（失活块/株/扇各自对应；非活珊瑚返回自身）。 */
export const coralDeadOf = (t: number): number => {
  if (!isCoralAny(t) || isCoralDead(t)) return t;
  return t + 3;
};

/* —— 海绵 / 湿海绵（官方 /w/Sponge：放置吸水 ≤65 格、曼哈顿距离 7；湿海绵熔炼回干）—— */
export const SPONGE = 1326, WET_SPONGE = 1327;
export const isSponge = (t: number): boolean => t === SPONGE || t === WET_SPONGE;
/** 海绵吸水半径（官方 taxicab distance 7）与单块上限（官方 65）。 */
export const SPONGE_ABSORB_RADIUS = 7, SPONGE_ABSORB_MAX = 65;

/* —— 南瓜灯（官方 /w/Carved_Pumpkin /w/Jack_o%27Lantern）——
 *   雕刻南瓜：剪刀右键南瓜（interaction）；南瓜灯 = 雕刻南瓜 + 火把 shapeless，亮度 15（EMISSION）。
 *   面朝向：固定 +z（同 u8 南瓜无朝向语义；官方按玩家朝向放置——侧表经济口径不做，边界记录）。 */
export const CARVED_PUMPKIN = 1328, JACK_O_LANTERN = 1329;
export const isCarvedPumpkin = (t: number): boolean => t === CARVED_PUMPKIN || t === JACK_O_LANTERN;
export const isJackOLantern = (t: number): boolean => t === JACK_O_LANTERN;

/* —— 第6波 潮涌核心（官方 /w/Conduit，2026-11-21 实抓）—— ext 段 1330。
 * 号段核对：1330 为 R82 注释「1330-2047 空闲」的首个空号；全量 grep src/test 无 1330 方块/物品条目。
 * 官方：海晶石/暗海晶石/海晶石砖/海晶灯三向 5×5 边框至少 16 块、3×3×3 水体 26 格、
 * 激活后给予潮涌能量（水下呼吸 + 夜视 + 急迫），基座满 42 块时每 2s 电击 8 格内敌对水生生物 4 点。
 * 本项目口径：整格 EXT_GRID 主通道（网格/光照/AO 原生生效）+ EMISSION 15（官方亮度 15）；
 * 水体判定只认 WATER（流动/水源同 ID，等价官方 source/flowing）；潮湿条件 = 玩家在水中或淋雨。
 * 框架几何/范围纯函数在 conduit_rules.ts（契约可测），运行时登记表在 interaction.ts（同信标模式）。 */
export const CONDUIT = 1330;
export const isConduit = (t: number): boolean => t === CONDUIT;
/** 潮涌核心框架计数上限（官方完整框架 42 块）与激活下限（官方 16 块）。 */
export const CONDUIT_MIN_FRAME = 16, CONDUIT_MAX_FRAME = 42;
/** 3×3×3 水体：中心外 26 格（官方要求全部为水）。 */
export const CONDUIT_WATER_SHELL = 26;

/* R82 整格段（EXT_GRID 成员展开）：混凝土粉末 16 + 混凝土 16 + 六木材族 (原木/去皮/木板) 18 +
 * 橡/樱去皮 2 + 珊瑚块活/失活 10 + 海绵/湿海绵 2 + 雕刻南瓜/南瓜灯 2 = 66 块单一整格盒体
 * （无逐格状态机/无邻接形状）→ 全部落数据区主通道。染色床（128）/染色蜡烛（16）/旗帜 13/
 * 玻璃板 6/珊瑚株·扇 20 为多盒或薄片件——走 ext 旁表 blockGeoFor 出盒渲染，不入本表。 */
export const R82_GRID_IDS: readonly number[] = [
  ...Array.from({ length: 16 }, (_, i) => CONCRETE_POWDER_BASE + i),
  ...Array.from({ length: 16 }, (_, i) => CONCRETE_BASE + i),
  ...Array.from({ length: 18 }, (_, i) => WOOD_BASE + i),
  OAK_STRIPPED, CHERRY_STRIPPED,
  ...Array.from({ length: 5 }, (_, i) => CORAL_BASE + i * 6), // 珊瑚块 5 型活块（%6===0）
  ...Array.from({ length: 5 }, (_, i) => CORAL_BASE + i * 6 + 3), // 珊瑚块 5 型失活（%6===3）
  SPONGE, WET_SPONGE,
  CARVED_PUMPKIN, JACK_O_LANTERN,
];
/** R82 整格段判别（redstone_ext blockGeoFor 活塞动画兜底分派共用；号段算术 O(1)）。 */
export const isR82Cube = (t: number): boolean =>
  (t >= CONCRETE_POWDER_BASE && t <= CONCRETE_BASE + 15)
  || isWoodAny(t) || t === OAK_STRIPPED || t === CHERRY_STRIPPED
  || isCoralBlock(t) || isSponge(t) || isCarvedPumpkin(t);

/* R85（第7波 2026-11-21）农业作物与食物合成链 —— ext 段 1331-1368（38 块）。
 * 号段核对：1330 潮涌核心之后、1400-1406 / 1500-1532 物品段之前的 1331-1399 空闲；
 * 全量 grep src/test 无 1331-1368 方块/物品条目。KERNEL_ID_COUNT=2048 内零表位宽变化。
 * 图集：第0波账本段 [352,704)，第6波基线 489；本批新画 [489, 507] 19 张（atlas.ts R85 段 +
 * test/contracts/atlas_capacity.ts 追列基线 508），其余复用本批槽位。
 * 官方依据（minecraft.wiki，2026-11-21 抓取）：/w/Mushroom、/w/Huge_Mushroom、/w/Kelp、
 * /w/Dried_Kelp、/w/Cocoa_Beans、/w/Cocoa、/w/Bamboo、/w/Bamboo_Shoot、/w/Scaffolding、
 * /w/Glow_Berries、/w/Cake、/w/Composter、/w/Fortune。
 * 整格主通道 4 块（蘑菇柄/红·棕蘑菇块/竹块）进 EXT_GRID；洞穴藤蔓因有果亮度 14 必须参与
 * wasm 光照 BFS，也进数据区（FLAG_CROSS 十字面）；其余十字植物/可可果/蛋糕/堆肥桶/脚手架为
 * 状态件走 ext 旁表 + redstone_ext.blockGeoFor 出盒。 */
export const MUSHROOM_STEM = 1331, MUSHROOM_RED_BLOCK = 1332, MUSHROOM_BROWN_BLOCK = 1333;
export const BAMBOO_BLOCK = 1334;
export const MUSHROOM_RED = 1335, MUSHROOM_BROWN = 1336;
export const KELP = 1337;
/** 可可果：3 个 age × 4 个附着面（age*4 + face；face 0=+z 1=+x 2=-z 3=-x）。 */
export const COCOA_BASE = 1338, COCOA_END = 1349;
export const BAMBOO = 1350, BAMBOO_SHOOT = 1351;
export const SCAFFOLDING = 1352;
/** 蛋糕 7 个分片状态（bites 0..6；bites=7 = 吃完移除）。 */
export const CAKE_BLOCK_BASE = 1353, CAKE_BLOCK_END = 1359;
/** 堆肥桶填充等级 1-7（等级 0 = 既有 STATION_COMPOSTER 629——村民工作站身份不变）。 */
export const COMPOSTER_LEVEL_BASE = 1360, COMPOSTER_LEVEL_END = 1366;
export const GLOW_VINE = 1367, GLOW_VINE_BERRIES = 1368;
/* 第9波（2026-11-21）火把花/瓶子草：ext 段 1369-1370。
 * 号段核对：R85 段顶 1368 之后首个空号；BLOCKS/ITEMS 全表扫描确认 1369/1370 无占用。
 * 两者为十字面植物（非实心、不碰撞），走 redstone_ext.blockGeoFor 的 crossGeo 旁表出盒；
 * 种子/荚果种植后直接成株（官方 4 阶段生长在本项目按「嗅探兽→种子→成株」链简化，
 * 边界见 docs/minecraft-alignment.md）。图集账本槽 508/509。 */
export const TORCHFLOWER = 1369, PITCHER_PLANT = 1370;
export const isW9Plant = (t: number): boolean => t === TORCHFLOWER || t === PITCHER_PLANT;
/** R85 整格主通道 4 块（EXT_GRID/OPAQUE 展开 + 活塞动画兜底分派共用）。 */
export const W7_GRID_IDS: readonly number[] = [MUSHROOM_STEM, MUSHROOM_RED_BLOCK, MUSHROOM_BROWN_BLOCK, BAMBOO_BLOCK];
/** R85 蘑菇块族（红/棕/柄）——SILK_DROPS 与 blockLoot 分派共用。 */
export const isMushroomBlock = (t: number): boolean =>
  t === MUSHROOM_STEM || t === MUSHROOM_RED_BLOCK || t === MUSHROOM_BROWN_BLOCK;
/** 蘑菇植物（可种植；骨粉长成巨型蘑菇）。 */
export const isMushroomPlant = (t: number): boolean => t === MUSHROOM_RED || t === MUSHROOM_BROWN;
/** 海带植物（水中柱状，随机刻向上生长）。 */
export const isKelp = (t: number): boolean => t === KELP;
/** 可可果（3 age × 4 face）。 */
export const isCocoa = (t: number): boolean => t >= COCOA_BASE && t <= COCOA_END;
export const cocoaId = (age: number, face: number): number =>
  COCOA_BASE + (Math.max(0, Math.min(2, age | 0)) * 4) + (((face | 0) % 4 + 4) % 4);
export const cocoaAgeOf = (t: number): number => isCocoa(t) ? (t - COCOA_BASE) >> 2 : -1;
export const cocoaFaceOf = (t: number): number => isCocoa(t) ? (t - COCOA_BASE) & 3 : -1;
/** 可可果附着面法线（face 0=+z 1=+x 2=-z 3=-x）。 */
export const COCOA_DIRS: ReadonlyArray<readonly [number, number]> = [[0, 1], [1, 0], [0, -1], [-1, 0]];
/** 竹/竹笋（柱状植物；竹笋长成竹子）。 */
export const isBamboo = (t: number): boolean => t === BAMBOO || t === BAMBOO_SHOOT;
export const isBambooShoot = (t: number): boolean => t === BAMBOO_SHOOT;
/** 脚手架（可攀爬非实心状态件）。 */
export const isScaffolding = (t: number): boolean => t === SCAFFOLDING;
/** 蛋糕方块（分片状态）。 */
export const isCakeBlock = (t: number): boolean => t >= CAKE_BLOCK_BASE && t <= CAKE_BLOCK_END;
export const cakeBitesOf = (t: number): number => isCakeBlock(t) ? t - CAKE_BLOCK_BASE : -1;
export const cakeBlockOf = (bites: number): number =>
  CAKE_BLOCK_BASE + Math.max(0, Math.min(6, bites | 0));
/** 堆肥桶（等级 0 = STATION_COMPOSTER；1-7 = 填充段）。 */
export const isComposter = (t: number): boolean =>
  t === STATION_COMPOSTER || (t >= COMPOSTER_LEVEL_BASE && t <= COMPOSTER_LEVEL_END);
export const composterLevelOf = (t: number): number =>
  t === STATION_COMPOSTER ? 0 : (t >= COMPOSTER_LEVEL_BASE && t <= COMPOSTER_LEVEL_END ? t - COMPOSTER_LEVEL_BASE + 1 : -1);
export const composterOfLevel = (level: number): number => {
  const lv = Math.max(0, Math.min(7, level | 0));
  return lv === 0 ? STATION_COMPOSTER : COMPOSTER_LEVEL_BASE + lv - 1;
};
/** 蛋糕分片（7 片；每片 2 饥饿 / 0.4 饱和度，官方 /w/Cake）。 */
export const CAKE_SLICES = 7, CAKE_SLICE_FOOD = 2, CAKE_SLICE_SAT = 0.4;
/** 洞穴藤蔓（有/无发光浆果两态；有果亮度 14 进 EMISSION）。 */
export const isGlowVine = (t: number): boolean => t === GLOW_VINE || t === GLOW_VINE_BERRIES;
export const glowVineHasBerries = (t: number): boolean => t === GLOW_VINE_BERRIES;
export const glowVineOf = (berries: boolean): number => berries ? GLOW_VINE_BERRIES : GLOW_VINE;
/** R85 非整格实心状态件（蛋糕半格顶面 / 堆肥桶等级 1-7；脚手架可攀爬非碰撞、植物不碰撞）。 */
export const W7_SOLID_IDS: readonly number[] = [
  ...Array.from({ length: CAKE_SLICES }, (_, i) => CAKE_BLOCK_BASE + i),
  ...Array.from({ length: 7 }, (_, i) => COMPOSTER_LEVEL_BASE + i),
];
/** 蛋糕碰撞顶面 0.5（EXT_TOP_HEIGHTS；官方 8/16 高、14/16 宽，按半格近似）。 */
export const CAKE_TOP_HEIGHT = 0.5;

/* ---- 第13波 红石基础件补齐（2026-11-21）——ext 1900-1942 ----
 * 号段核对：1369-1370 已被并行的第9波（火把花/瓶子草）占用；1371-1399 / 1400-1442 为
 * 同批/既有物品段风险区（物品与方块共用数字空间，nameOf 优先 ITEMS）。取 1900-1942
 * 高位空闲段（KERNEL_ID_COUNT=2048 内；全库 rg 确认 1533-2047 无方块/物品占用），
 * 避开同批伙伴可能继续取用的 1369-1532 区间。
 * 本批：1900-1923 活板门（3 材质 × 8 步长）/ 1924-1927 栅栏·下界砖栅栏·栅栏门 /
 * 1928 钟 / 1929-1930 避雷针 / 1931-1934 激活铁轨 / 1935-1942 红石火把墙面。
 * 全部为非整格状态件或带红石状态机的旁表方块（不进 EXT_GRID/OPAQUE）。
 *
 * 状态编码（同拉杆/门/中继器的既有「状态进 ID」约定，随 chunkEdits 自动持久化）：
 *   活板门：族基址 + 0 关（下半）/ +1 关（上半）/ +2..5 开（面 0=+x 1=-x 2=+z 3=-z）；
 *     木质/铜质可手开（红石同权），铁质仅红石（官方 /w/Trapdoor：铁活板门只能红石开启）。
 *   栅栏门：1926 关 / 1927 开（木质可手开 + 红石）。
 *   激活铁轨：x/z × 关/开 4 态（1931-1934）；供能 → ON（官方 /w:Activator_Rail）。
 *   红石火把墙面：面 2..5 × 关/开 8 态（1935-1942）；面 = 火把格指向支撑方块的方向
 *     （与 R57 拉杆/按钮 attachFaceOf 同向）。站立式沿用 u8 RS_TORCH/RS_TORCH_OFF。
 *   钟/避雷针：单态 + 避雷针 ON 态（被闪电命中 0.4s 输出 15）。
 * 官方依据（minecraft.wiki，2026-11-21 抓取）：/w/Trapdoor、/w/Fence、/w/Fence_Gate、
 * /w/Activator_Rail、/w/Bell、/w/Redstone_Torch、/w/Lightning_Rod、/w/Note_Block。 */
export const TRAPDOOR_WOOD_BASE = 1900, TRAPDOOR_IRON_BASE = 1908, TRAPDOOR_COPPER_BASE = 1916;
/** 活板门族基址（非活板门返回 -1；族步长 8，实际用 0/1/2..5）。 */
export function trapdoorBaseOf(t: number): number {
  // 族步长 8 只为算术对齐；实际占用 0..5（0/1 关、2..5 开四向）
  if (t >= TRAPDOOR_WOOD_BASE && t < TRAPDOOR_WOOD_BASE + 6) return TRAPDOOR_WOOD_BASE;
  if (t >= TRAPDOOR_IRON_BASE && t < TRAPDOOR_IRON_BASE + 6) return TRAPDOOR_IRON_BASE;
  if (t >= TRAPDOOR_COPPER_BASE && t < TRAPDOOR_COPPER_BASE + 6) return TRAPDOOR_COPPER_BASE;
  return -1;
}
export const isTrapdoor = (t: number): boolean => trapdoorBaseOf(t) >= 0;
export const isTrapdoorWood = (t: number): boolean => trapdoorBaseOf(t) === TRAPDOOR_WOOD_BASE;
export const isTrapdoorIron = (t: number): boolean => trapdoorBaseOf(t) === TRAPDOOR_IRON_BASE;
export const isTrapdoorCopper = (t: number): boolean => trapdoorBaseOf(t) === TRAPDOOR_COPPER_BASE;
/** 活板门状态序号（0/1 = 关；2..5 = 开，面 0=+x 1=-x 2=+z 3=-z）。 */
export const trapdoorStateOf = (t: number): number => isTrapdoor(t) ? t - trapdoorBaseOf(t) : -1;
export const trapdoorOpen = (t: number): boolean => trapdoorStateOf(t) >= 2;
/** 关态 ID（top=true = 上半格；开态收回关态时回下半格）。 */
export const trapdoorClosedId = (t: number, top = false): number => {
  const b = trapdoorBaseOf(t);
  return b < 0 ? t : b + (top ? 1 : 0);
};
/** 开态 ID（dir 0=+x 1=-x 2=+z 3=-z）。 */
export const trapdoorOpenId = (t: number, dir: number): number => {
  const b = trapdoorBaseOf(t);
  return b < 0 ? t : b + 2 + (((dir | 0) % 4 + 4) % 4);
};
/** 红石/手开：木质与铜质可手开；铁质只能红石（官方 /w/Trapdoor）。 */
export const trapdoorHandOpenable = (t: number): boolean => isTrapdoorWood(t) || isTrapdoorCopper(t);
/** 红石供能目标态：关 + 供能 → 开（dir 由铰链侧决定）；开 + 断电 → 关（回下半格）。 */
export const trapdoorPowered = (t: number, powered: boolean, dir: number): number =>
  !isTrapdoor(t) ? t : powered ? (trapdoorOpen(t) ? t : trapdoorOpenId(t, dir)) : (trapdoorOpen(t) ? trapdoorClosedId(t) : t);
/** 手开（木质/铜质）：开 → 关；关 → 按视线方向开。 */
export const trapdoorHandToggle = (t: number, dir: number): number =>
  trapdoorOpen(t) ? trapdoorClosedId(t) : trapdoorOpenId(t, dir);
/** 开态板面方向（0=+x 1=-x 2=+z 3=-z；关态返回 -1）。 */
export const trapdoorOpenDir = (t: number): number => trapdoorOpen(t) ? trapdoorStateOf(t) - 2 : -1;

export const OAK_FENCE = 1924, NETHER_BRICK_FENCE = 1925;
export const FENCE_GATE = 1926, FENCE_GATE_OPEN = 1927;
export const isFence = (t: number): boolean => t === OAK_FENCE || t === NETHER_BRICK_FENCE;
export const isFenceGate = (t: number): boolean => t === FENCE_GATE || t === FENCE_GATE_OPEN;
export const fenceGateOpen = (t: number): boolean => t === FENCE_GATE_OPEN;
/** 红石供能目标态：关 + 供能 → 开；开 + 断电 → 关。 */
export const fenceGatePowered = (t: number, powered: boolean): number =>
  !isFenceGate(t) ? t : powered ? FENCE_GATE_OPEN : FENCE_GATE;
export const fenceGateToggle = (t: number): number => t === FENCE_GATE ? FENCE_GATE_OPEN : t === FENCE_GATE_OPEN ? FENCE_GATE : t;

export const BELL = 1928;
export const isBell = (t: number): boolean => t === BELL;

export const LIGHTNING_ROD = 1929, LIGHTNING_ROD_ON = 1930;
export const isLightningRod = (t: number): boolean => t === LIGHTNING_ROD || t === LIGHTNING_ROD_ON;
export const lightningRodLit = (t: number): boolean => t === LIGHTNING_ROD_ON;
export const lightningRodOnOf = (t: number): number => isLightningRod(t) ? LIGHTNING_ROD_ON : t;
export const lightningRodOffOf = (t: number): number => isLightningRod(t) ? LIGHTNING_ROD : t;

/* 激活铁轨（1931-1934）：x/z × 关/开；独立高位段避开 1369-1532 并发热区。
 * isRailFamily 扩展为「590-603 ∪ 1931-1934」两段算术判定（O(1)）。 */
export const ARAIL_X_OFF = 1931, ARAIL_X_ON = 1932, ARAIL_Z_OFF = 1933, ARAIL_Z_ON = 1934;
export const isArail = (t: number): boolean => t >= ARAIL_X_OFF && t <= ARAIL_Z_ON;
export const arailOn = (t: number): boolean => t === ARAIL_X_ON || t === ARAIL_Z_ON;
export const arailId = (axis: number, on: boolean): number =>
  axis === 0 ? (on ? ARAIL_X_ON : ARAIL_X_OFF) : (on ? ARAIL_Z_ON : ARAIL_Z_OFF);
export const arailPoweredOf = (t: number, powered: boolean): number => {
  if (!isArail(t)) return t;
  const axis = t === ARAIL_X_OFF || t === ARAIL_X_ON ? 0 : 1;
  return arailId(axis, powered);
};
/** 充能铁轨通断目标态（R87 顺带修复：此前 PRAIL_*_ON 无红石落态路径，只能由测试直放）。 */
export const prailPoweredOf = (t: number, powered: boolean): number => {
  if (t !== PRAIL_X_OFF && t !== PRAIL_X_ON && t !== PRAIL_Z_OFF && t !== PRAIL_Z_ON) return t;
  const axis = t === PRAIL_X_OFF || t === PRAIL_X_ON ? 0 : 1;
  return axis === 0 ? (powered ? PRAIL_X_ON : PRAIL_X_OFF) : (powered ? PRAIL_Z_ON : PRAIL_Z_OFF);
};

/* 红石火把墙面附着（1935-1942）：点亮段 1935-1938 + 熄灭段 1939-1942（各面 2..5）。
 * 面 = 火把格指向支撑方块的方向（2=+x 3=-x 4=+z 5=-z），与 R57 attachFaceForDir 同向；
 * 站立式沿用 u8 222/223。点亮/熄灭分段（而非交错）让 EMISSION 表可用 table_drift
 * 支持的 `for (i<4) EMISSION[BASE+i]=7` 循环形式声明。 */
export const RS_TORCH_WALL_BASE = 1935, RS_TORCH_WALL_END = 1942;
export const isRsTorchWall = (t: number): boolean => t >= RS_TORCH_WALL_BASE && t <= RS_TORCH_WALL_END;
/** 墙面火把附着面（2..5；非墙面火把返回 0）。 */
export const rsTorchWallFace = (t: number): number => isRsTorchWall(t) ? ((t - RS_TORCH_WALL_BASE) & 3) + 2 : 0;
/** 点亮段 = 基址起 4 个（面序 2..5）；熄灭段 = 基址+4..+7。 */
export const rsTorchWallOn = (t: number): boolean => isRsTorchWall(t) && t < RS_TORCH_WALL_BASE + 4;
export const rsTorchWallId = (face: number, on: boolean): number =>
  RS_TORCH_WALL_BASE + (Math.max(2, Math.min(5, face | 0)) - 2) + (on ? 0 : 4);
/** 墙面火把面 → 水平方向向量（索引 = face-2）。 */
export const RS_TORCH_WALL_DIRS: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
/** 任意红石火把（站立/墙面）是否点亮。 */
export const rsTorchLit = (t: number): boolean => t === RS_TORCH || rsTorchWallOn(t);
/** 任意红石火把点亮态 ID（站立/墙面同族）。 */
export const rsTorchOnOf = (t: number): number => isRsTorchWall(t) ? rsTorchWallId(rsTorchWallFace(t), true) : t === RS_TORCH_OFF ? RS_TORCH : t;
/** 任意红石火把熄灭态 ID（站立/墙面同族）。 */
export const rsTorchOffOf = (t: number): number => isRsTorchWall(t) ? rsTorchWallId(rsTorchWallFace(t), false) : t === RS_TORCH ? RS_TORCH_OFF : t;
/** 火把依附的支撑方块坐标：站立式 = 下方；墙面 = 编码面方向。 */
export function torchSupportOf(t: number, x: number, y: number, z: number): [number, number, number] {
  const face = rsTorchWallFace(t);
  if (face >= 2) {
    const [dx, dz] = RS_TORCH_WALL_DIRS[face - 2]!;
    return [x + dx, y, z + dz];
  }
  return [x, y - 1, z];
}

/** 本批关态活板门（实心 + EXT_TOP_HEIGHTS 3/16）。 */
export const TRAPDOOR_CLOSED_IDS: readonly number[] = [
  TRAPDOOR_WOOD_BASE, TRAPDOOR_WOOD_BASE + 1,
  TRAPDOOR_IRON_BASE, TRAPDOOR_IRON_BASE + 1,
  TRAPDOOR_COPPER_BASE, TRAPDOOR_COPPER_BASE + 1,
];
/** 1.5 格高碰撞（栅栏/关态栅栏门；官方 Fence 碰撞箱 1.5）。 */
export const FENCE_SOLID_IDS: readonly number[] = [OAK_FENCE, NETHER_BRICK_FENCE, FENCE_GATE];

/* ============================================================
   第14波（2026-11-21）铜族方块 + 讲台 / 垂滴叶 / 合成器
   —— ext 1943-2002（高位空闲段：第13波 1900-1942 之后顺延）
   ============================================================
 * 号段核对：1943-2047 空闲（KERNEL_ID_COUNT=2048 内；第13波注释「1900-1942 取高位空闲段」
 * 之后顺延；本轮不触碰物品号段）。全部走既有 ext 双通道：
 *   整格族（铜块/切制铜/铜格栅/铜灯/合成器）→ EXT_GRID 数据区主通道（网格/光照/AO 原生）；
 *   状态件（铜门/讲台/大型垂滴叶）→ ext 旁表 + redstone_ext.deco 按区块合批；
 *   十字植物（小型垂滴叶）→ ext 旁表 crossGeo。
 * 官方依据（minecraft.wiki，2026-11-21 抓取）：
 *   /w/Block_of_Copper /w/Cut_Copper /w/Copper_Grate /w/Copper_Bulb /w/Copper_Door /
 *   /w/Copper_Stairs /w/Copper_Slab /w/Copper_Wall /w/Lectern /w/Big_Dripleaf /
 *   /w/Small_Dripleaf /w/Crafter —— 行为口径与简化边界见 docs/minecraft-alignment.md 第14波行。
 *
 * 铜氧化阶段（0=普通 1=斑驳 2=风化 3=氧化；与官方 oxidation 四级同名）：
 *   - 铜块阶段 0 = 既有 u8 COPPER_BLOCK(52)；阶段 1-3 = ext 1943-1945（整格）。
 *   - 切制铜/楼梯/台阶/墙/格栅/铜灯/铜门全部 4 阶段（号段连续，族内 (t-base) 算术判定）。
 *   - 斧右键刮除一级（官方 scrape：不耗耐久、反向氧化），honeycomb 蜡封不做（项目无蜜脾物品）。
 *   - 自然氧化不做（官方随机刻数小时级；ext 号段不接入随机刻登记表——边界记录）。
 *
 * 铜灯（Copper Bulb）：官方红石上升沿切换亮/灭（非电平跟随），点亮亮度 15。ID = 基址 + 阶段×2
 *   + 亮态位；运行时上升沿在 redstone.ts 的消费者通知里切换（同钟/陷阱箱边沿模式）。
 * 铜门：官方可手开 + 红石开闭（同木门 + 氧化阶段）；ID = 基址 + 阶段×2 + 开态位。
 * 铜格栅：整格镂空装饰块；本项目按整格不透明近似（无 waterlog/透光通道——边界）。
 * 切制铜三形：复用 R59/R81 楼梯/台阶/墙几何（isStairBlock/isSlabBlock/isWallBlock 扩展）。
 * 讲台（Lectern）：4 朝向 × 有书/无书 = 8 ID；有书时比较器输出 = 当前页（1-15，官方页号）。
 *   页号走运行时侧表（不落档，同楼梯朝向边界）；右键放书/取书，潜行右键翻页。
 * 大型垂滴叶：4 倾斜档（0 无 / 1 部分 / 2 不稳 / 3 完全）；0-2 可站，3 非实心（玩家下落），
 *   站上累积倾斜、完全倾斜 1s 后复位（运行时在 0.25s 节拍内，O(1) 只查玩家格）。
 *   小型垂滴叶：十字植物；骨粉长成大型垂滴叶。
 * 合成器（Crafter）：4 朝向 × 触发态 2 = 8 ID；9 格内部库存 + 红石上升沿按 RECIPES 合成一次，
 *   产物从前方向喷出；比较器按 9 格容量读数。 */

/** 铜块氧化阶段 1-3（阶段 0 = 既有 COPPER_BLOCK 52）。 */
export const COPPER_OXIDIZED_BLOCK_BASE = 1943;
/** 切制铜 4 阶段（1946-1949）。 */
export const CUT_COPPER_BASE = 1946;
/** 切制铜楼梯 4 阶段（1950-1953）。 */
export const CUT_COPPER_STAIRS_BASE = 1950;
/** 切制铜台阶 4 阶段（1954-1957）。 */
export const CUT_COPPER_SLAB_BASE = 1954;
/** 切制铜墙 4 阶段（1958-1961）。 */
export const CUT_COPPER_WALL_BASE = 1958;
/** 铜格栅 4 阶段（1962-1965）。 */
export const COPPER_GRATE_BASE = 1962;
/** 铜灯 4 阶段：熄灭段 1966-1969 / 点亮段 1970-1973（分段让 EMISSION 可用
 *  `for (let i = 0; i < 4; i++) EMISSION[BASE + i]` 的账本可解析形式声明）。 */
export const COPPER_BULB_BASE = 1966, COPPER_BULB_OFF_BASE = 1966, COPPER_BULB_LIT_BASE = 1970;
/** 铜门 4 阶段 × 关/开（1974-1981）。 */
export const COPPER_DOOR_BASE = 1974;
/** 讲台 4 朝向 × 无书/有书（1982-1989）。 */
export const LECTERN_BASE = 1982, LECTERN_END = 1989;
/** 大型垂滴叶 4 倾斜档（1990-1993）。 */
export const BIG_DRIPLEAF_BASE = 1990, BIG_DRIPLEAF_END = 1993;
/** 小型垂滴叶（1994，十字植物）。 */
export const SMALL_DRIPLEAF = 1994;
/** 合成器 4 朝向 × 未触发/触发（1995-2002）。 */
export const CRAFTER_BASE = 1995, CRAFTER_END = 2002;

/** 氧化阶段钳制（0-3）。 */
const copperStage = (stage: number): number => Math.max(0, Math.min(3, stage | 0));
/** 铜块 ID（阶段 0 = 既有 COPPER_BLOCK）。 */
export const copperBlockId = (stage: number): number => {
  const s = copperStage(stage);
  return s === 0 ? COPPER_BLOCK : COPPER_OXIDIZED_BLOCK_BASE + s - 1;
};
export const isCopperBlockStage = (t: number): boolean =>
  t === COPPER_BLOCK || (t >= COPPER_OXIDIZED_BLOCK_BASE && t <= COPPER_OXIDIZED_BLOCK_BASE + 2);
export const isCutCopper = (t: number): boolean => t >= CUT_COPPER_BASE && t <= CUT_COPPER_BASE + 3;
export const cutCopperId = (stage: number): number => CUT_COPPER_BASE + copperStage(stage);
export const isCopperStair = (t: number): boolean => t >= CUT_COPPER_STAIRS_BASE && t <= CUT_COPPER_STAIRS_BASE + 3;
export const copperStairId = (stage: number): number => CUT_COPPER_STAIRS_BASE + copperStage(stage);
export const isCopperSlab = (t: number): boolean => t >= CUT_COPPER_SLAB_BASE && t <= CUT_COPPER_SLAB_BASE + 3;
export const copperSlabId = (stage: number): number => CUT_COPPER_SLAB_BASE + copperStage(stage);
export const isCopperWall = (t: number): boolean => t >= CUT_COPPER_WALL_BASE && t <= CUT_COPPER_WALL_BASE + 3;
export const copperWallId = (stage: number): number => CUT_COPPER_WALL_BASE + copperStage(stage);
export const isCopperGrate = (t: number): boolean => t >= COPPER_GRATE_BASE && t <= COPPER_GRATE_BASE + 3;
export const copperGrateId = (stage: number): number => COPPER_GRATE_BASE + copperStage(stage);
export const isCopperBulb = (t: number): boolean => t >= COPPER_BULB_BASE && t <= COPPER_BULB_BASE + 7;
/** 铜灯 ID（阶段 0-3 × 亮态；熄灭段 1966-1969 / 点亮段 1970-1973）。 */
export const copperBulbId = (stage: number, lit: boolean): number =>
  (lit ? COPPER_BULB_LIT_BASE : COPPER_BULB_OFF_BASE) + copperStage(stage);
export const copperBulbStageOf = (t: number): number =>
  isCopperBulb(t) ? (t >= COPPER_BULB_LIT_BASE ? t - COPPER_BULB_LIT_BASE : t - COPPER_BULB_OFF_BASE) : -1;
export const copperBulbLit = (t: number): boolean => isCopperBulb(t) && t >= COPPER_BULB_LIT_BASE;
/** 上升沿切换亮灭（保留氧化阶段）。 */
export const copperBulbToggled = (t: number): number =>
  isCopperBulb(t) ? copperBulbId(copperBulbStageOf(t), !copperBulbLit(t)) : t;
export const isCopperDoor = (t: number): boolean => t >= COPPER_DOOR_BASE && t <= COPPER_DOOR_BASE + 7;
export const copperDoorId = (stage: number, open: boolean): number => COPPER_DOOR_BASE + copperStage(stage) * 2 + (open ? 1 : 0);
export const copperDoorStageOf = (t: number): number => isCopperDoor(t) ? (t - COPPER_DOOR_BASE) >> 1 : -1;
export const copperDoorOpen = (t: number): boolean => isCopperDoor(t) && ((t - COPPER_DOOR_BASE) & 1) === 1;
export const copperDoorPowered = (t: number, powered: boolean): number =>
  isCopperDoor(t) ? copperDoorId(copperDoorStageOf(t), powered) : t;
export const copperDoorToggled = (t: number): number =>
  isCopperDoor(t) ? copperDoorId(copperDoorStageOf(t), !copperDoorOpen(t)) : t;

/** 铜族任一（块/切制/三形/格栅/灯/门/既有铜活板门与避雷针）。 */
export const isCopperFamily = (t: number): boolean =>
  t === COPPER_BLOCK || isCopperBlockStage(t) || isCutCopper(t) || isCopperStair(t) || isCopperSlab(t)
  || isCopperWall(t) || isCopperGrate(t) || isCopperBulb(t) || isCopperDoor(t)
  || isTrapdoorCopper(t) || t === LIGHTNING_ROD || t === LIGHTNING_ROD_ON;

/** 铜族氧化阶段（0-3；非铜族 -1）。 */
export function copperOxidationStageOf(t: number): number {
  if (t === COPPER_BLOCK) return 0;
  if (t >= COPPER_OXIDIZED_BLOCK_BASE && t <= COPPER_OXIDIZED_BLOCK_BASE + 2) return t - COPPER_OXIDIZED_BLOCK_BASE + 1;
  if (isCutCopper(t)) return t - CUT_COPPER_BASE;
  if (isCopperStair(t)) return t - CUT_COPPER_STAIRS_BASE;
  if (isCopperSlab(t)) return t - CUT_COPPER_SLAB_BASE;
  if (isCopperWall(t)) return t - CUT_COPPER_WALL_BASE;
  if (isCopperGrate(t)) return t - COPPER_GRATE_BASE;
  if (isCopperBulb(t)) return copperBulbStageOf(t);
  if (isCopperDoor(t)) return copperDoorStageOf(t);
  if (isTrapdoorCopper(t)) return 0; // 铜活板门不做氧化阶段（第13波号段满；创造直取普通态）
  if (t === LIGHTNING_ROD || t === LIGHTNING_ROD_ON) return 0; // 避雷针不做氧化（同上）
  return -1;
}
/** 斧刮除一级（官方 scrape）：阶段 -1，保留形/开态/亮态；阶段 0 返回原 ID（调用方判定无变化）。 */
export function copperScraped(t: number): number {
  const stage = copperOxidationStageOf(t);
  if (stage <= 0) return t;
  const s = stage - 1;
  if (t === COPPER_BLOCK || (t >= COPPER_OXIDIZED_BLOCK_BASE && t <= COPPER_OXIDIZED_BLOCK_BASE + 2)) return copperBlockId(s);
  if (isCutCopper(t)) return cutCopperId(s);
  if (isCopperStair(t)) return copperStairId(s);
  if (isCopperSlab(t)) return copperSlabId(s);
  if (isCopperWall(t)) return copperWallId(s);
  if (isCopperGrate(t)) return copperGrateId(s);
  if (isCopperBulb(t)) return copperBulbId(s, copperBulbLit(t));
  if (isCopperDoor(t)) return copperDoorId(s, copperDoorOpen(t));
  return t;
}

/* —— 讲台 —— */
export const isLectern = (t: number): boolean => t >= LECTERN_BASE && t <= LECTERN_END;
/** 朝向 0=+z 1=+x 2=-z 3=-x（同床朝向序）；有书位 = bit0。 */
export const lecternId = (facing: number, hasBook: boolean): number =>
  LECTERN_BASE + ((((facing | 0) % 4) + 4) % 4) * 2 + (hasBook ? 1 : 0);
export const lecternFacingOf = (t: number): number => isLectern(t) ? ((t - LECTERN_BASE) >> 1) & 3 : 0;
export const lecternHasBook = (t: number): boolean => isLectern(t) && ((t - LECTERN_BASE) & 1) === 1;
/** 讲台朝向 → 水平方向（书页/正面朝向，0=+z 1=+x 2=-z 3=-x）。 */
export const LECTERN_DIRS: ReadonlyArray<readonly [number, number]> = [[0, 1], [1, 0], [0, -1], [-1, 0]];

/* —— 垂滴叶 —— */
export const isBigDripleaf = (t: number): boolean => t >= BIG_DRIPLEAF_BASE && t <= BIG_DRIPLEAF_END;
export const bigDripleafId = (tilt: number): number => BIG_DRIPLEAF_BASE + Math.max(0, Math.min(3, tilt | 0));
export const bigDripleafTiltOf = (t: number): number => isBigDripleaf(t) ? t - BIG_DRIPLEAF_BASE : -1;
/** 0 无 / 1 部分 / 2 不稳 / 3 完全倾斜（完全倾斜非实心，玩家下坠）。 */
export const bigDripleafSolid = (t: number): boolean => isBigDripleaf(t) && t < BIG_DRIPLEAF_BASE + 3;
export const isSmallDripleaf = (t: number): boolean => t === SMALL_DRIPLEAF;
export const BIG_DRIPLEAF_SOLID_IDS: readonly number[] = [BIG_DRIPLEAF_BASE, BIG_DRIPLEAF_BASE + 1, BIG_DRIPLEAF_BASE + 2];

/* —— 合成器 —— */
export const isCrafter = (t: number): boolean => t >= CRAFTER_BASE && t <= CRAFTER_END;
/** 朝向 0=+z 1=+x 2=-z 3=-x（投料/输出正面）；触发位 = bit0。 */
export const crafterId = (facing: number, triggered: boolean): number =>
  CRAFTER_BASE + ((((facing | 0) % 4) + 4) % 4) * 2 + (triggered ? 1 : 0);
export const crafterFacingOf = (t: number): number => isCrafter(t) ? ((t - CRAFTER_BASE) >> 1) & 3 : 0;
export const crafterTriggered = (t: number): boolean => isCrafter(t) && ((t - CRAFTER_BASE) & 1) === 1;
export const crafterTriggeredId = (t: number, on: boolean): number => isCrafter(t) ? crafterId(crafterFacingOf(t), on) : t;
export const CRAFTER_DIRS: ReadonlyArray<readonly [number, number]> = [[0, 1], [1, 0], [0, -1], [-1, 0]];

/** 铜族切制三形全部 12 块（DECO_SHAPE_IDS 展开 + 契约遍历共用）。 */
export const COPPER_SHAPE_IDS: readonly number[] = (() => {
  const ids: number[] = [];
  for (let s = 0; s < 4; s++) ids.push(copperStairId(s), copperSlabId(s), copperWallId(s));
  return ids;
})();
DECO_SHAPE_IDS.push(...COPPER_SHAPE_IDS); // 第14波：切制铜三形入装饰形状总表（EXT_SOLID 展开在本行之后）
/** 关态铜门（实心；开态可穿过——渲染薄板同 u8 门）。 */
export const COPPER_DOOR_CLOSED_IDS: readonly number[] = [0, 1, 2, 3].map(s => copperDoorId(s, false));
/** 铜族整格数据区成员（氧化块 3 + 切制铜 4 + 铜格栅 4 + 铜灯 8）——EXT_GRID/OPAQUE 共用，
 *  便于 blocks.ts 以 `...COPPER_GRID_IDS` 的账本可解析形式展开。 */
export const COPPER_GRID_IDS: readonly number[] = (() => {
  const ids: number[] = [];
  for (let s = 1; s <= 3; s++) ids.push(copperBlockId(s));
  for (let s = 0; s < 4; s++) ids.push(cutCopperId(s));
  for (let s = 0; s < 4; s++) ids.push(copperGrateId(s));
  for (let s = 0; s < 4; s++) ids.push(copperBulbId(s, false), copperBulbId(s, true));
  return ids;
})();
/** 合成器 8 态（4 朝向 × 触发位）整格数据区成员。 */
export const CRAFTER_IDS: readonly number[] = Array.from({ length: 8 }, (_, i) => CRAFTER_BASE + i);

/* —— 第10波「敌对生物生成与刷怪系统」：刷怪笼方块（ext 2003-2007，第14波铜族 2002 之后顺延）——
 * 官方 Spawner 为单一方块 + NBT 生物类型；本项目沿用既有「状态编码进 ID」口径
 * （熔炉朝向/床色/作物阶段先例）拆成 5 个类型 ID，状态随方块数据持久化，零运行时侧表：
 *   2003 僵尸 / 2004 骷髅 / 2005 蜘蛛 / 2006 洞穴蜘蛛 / 2007 蠹虫。
 * 整格实心（OPAQUE/SOLID），渲染走区块网格主通道（专用笼状 tile 539——内容注册修复批
 * 由铁栏杆 93 复用槽迁出，账本见 atlas_capacity/alignment）。
 * 自然放置：地牢中心（僵尸/骷髅/蜘蛛按位置哈希）、废弃矿井中心（洞穴蜘蛛）、
 * 要塞东臂壁龛（蠹虫），见 extworldgen.stampStructureSpawners。
 * R83 追加 2047 烈焰人刷怪笼（下界要塞核心，官方 Blaze Spawner 项目口径）。 */
export const SPAWNER = 2003, SPAWNER_SKELETON = 2004, SPAWNER_SPIDER = 2005;
export const SPAWNER_CAVE_SPIDER = 2006, SPAWNER_SILVERFISH = 2007, SPAWNER_BLAZE = 2047;
export const SPAWNER_IDS: readonly number[] = [SPAWNER, SPAWNER_SKELETON, SPAWNER_SPIDER, SPAWNER_CAVE_SPIDER, SPAWNER_SILVERFISH, SPAWNER_BLAZE, SPAWNER_WITHER];
/** 刷怪笼方块 → 生成生物类型（非刷怪笼返回 undefined）。 */
export function spawnerMobOf(t: number): string | undefined {
  switch (t) {
    case SPAWNER: return 'zombie';
    case SPAWNER_SKELETON: return 'skeleton';
    case SPAWNER_SPIDER: return 'spider';
    case SPAWNER_CAVE_SPIDER: return 'cave_spider';
    case SPAWNER_SILVERFISH: return 'silverfish';
    case SPAWNER_BLAZE: return 'blaze';
    case SPAWNER_WITHER: return 'wither_skeleton';
    default: return undefined;
  }
}
export const isSpawnerBlock = (t: number): boolean => spawnerMobOf(t) !== undefined;
/** 生物类型 → 刷怪笼方块 ID（不支持的生物返回 0，调用方拒绝配置）。 */
export function spawnerIdOfMob(type: string): number {
  switch (type) {
    case 'zombie': return SPAWNER;
    case 'skeleton': return SPAWNER_SKELETON;
    case 'spider': return SPAWNER_SPIDER;
    case 'cave_spider': return SPAWNER_CAVE_SPIDER;
    case 'silverfish': return SPAWNER_SILVERFISH;
    case 'blaze': return SPAWNER_BLAZE;
    case 'wither_skeleton': return SPAWNER_WITHER;
    default: return 0;
  }
}

/* —— R83（2026-11-21）下界深化：结构 / 矿石 / 灵魂火 / 巨型菌 / 玄武岩 / 重生锚 ——
 * ext 段 2008-2047（第10波刷怪笼 2003-2007 之后顺延；KERNEL_ID_COUNT=2048 内最后 40 槽，
 * 之后新内容必须先扩内核表位宽）。号段分配：
 *   2008-2013 下界砖族（本体/红砖/裂纹/錾制/楼梯/台阶）
 *   2014-2015 下界石英矿 / 下界金矿
 *   2016-2017 灵魂土 / 哭泣的黑曜石
 *   2018 鎏金黑石
 *   2019-2023 重生锚充能 0-4
 *   2024-2028 灵魂火把（站立 + 4 墙面）
 *   2029-2030 灵魂灯笼 / 灵魂火
 *   2031-2032 绯红/诡异菌柄
 *   2033-2039 绯红/诡异菌、缠怨藤/垂泪藤、下界苗、绯红/诡异菌索
 *   2040-2043 下界疣植株 4 阶段
 *   2044-2046 磨制玄武岩 / 平滑玄武岩 / 岩浆块
 *   2047 烈焰人刷怪笼（见上）
 * 整格块进 EXT_GRID 数据区主通道；十字植物同入 EXT_GRID（isR83Plant → FLAG_CROSS），
 * 灵魂火把为非整格状态件（Chunk.ext 旁表 + redstone_ext.blockGeoFor 出盒，同 R48 火把语义）。
 * 图集只用第 0 波最后空闲槽 703 画灵魂火（torch/fire 共用），其余 tile 全复用既有槽位。 */
export const NETHER_BRICKS = 2008, RED_NETHER_BRICKS = 2009, CRACKED_NETHER_BRICKS = 2010;
export const CHISELED_NETHER_BRICKS = 2011, NETHER_BRICK_STAIRS = 2012, NETHER_BRICK_SLAB = 2013;
export const NETHER_QUARTZ_ORE = 2014, NETHER_GOLD_ORE = 2015;
export const SOUL_SOIL = 2016, CRYING_OBSIDIAN = 2017, GILDED_BLACKSTONE = 2018;
export const RESPAWN_ANCHOR_BASE = 2019, RESPAWN_ANCHOR_END = 2023;
/** 已充能锚段基址（1-4 充能 = 2020-2023；EMISSION 循环展开锚点）。 */
export const RESPAWN_ANCHOR_LIT_BASE = 2020;
export const SOUL_TORCH = 2024, SOUL_TORCH_PX = 2025, SOUL_TORCH_NX = 2026;
export const SOUL_TORCH_PZ = 2027, SOUL_TORCH_NZ = 2028;
export const SOUL_LANTERN = 2029, SOUL_FIRE = 2030;
export const CRIMSON_STEM = 2031, WARPED_STEM = 2032;
export const CRIMSON_FUNGUS = 2033, WARPED_FUNGUS = 2034;
export const TWISTING_VINES = 2035, WEEPING_VINES = 2036;
export const NETHER_SPROUTS = 2037, CRIMSON_ROOTS = 2038, WARPED_ROOTS = 2039;
export const NETHER_WART_PLANT_BASE = 2040, NETHER_WART_PLANT_END = 2043;
export const NETHER_WART_MAX_STAGE = 3;
export const POLISHED_BASALT = 2044, SMOOTH_BASALT = 2045, MAGMA_BLOCK = 2046;
/** 重生锚充能（0-4）→ 方块 ID；越界钳制到 0..4。 */
export const respawnAnchorOf = (charge: number): number =>
  RESPAWN_ANCHOR_BASE + Math.max(0, Math.min(4, charge | 0));
/** 重生锚方块 → 充能数（非重生锚返回 -1）。 */
export const respawnAnchorCharge = (t: number): number =>
  t >= RESPAWN_ANCHOR_BASE && t <= RESPAWN_ANCHOR_END ? t - RESPAWN_ANCHOR_BASE : -1;
export const isRespawnAnchor = (t: number): boolean => respawnAnchorCharge(t) >= 0;
/** 灵魂火把族（站立 + 4 墙面；非整格旁表状态件）。 */
export const isSoulTorch = (t: number): boolean => t >= SOUL_TORCH && t <= SOUL_TORCH_NZ;
/** 放置面 → 灵魂火把 ID（fy=1 站立；侧面按 hit 法线）。 */
export const soulTorchIdForFace = (fy: number, fx: number, fz: number): number =>
  fy === 1 ? SOUL_TORCH : fx === 1 ? SOUL_TORCH_PX : fx === -1 ? SOUL_TORCH_NX : fz === 1 ? SOUL_TORCH_PZ : SOUL_TORCH_NZ;
/** 下界疣植株阶段（0-3；非植株返回 -1）。 */
export const netherWartStageOf = (t: number): number =>
  t >= NETHER_WART_PLANT_BASE && t <= NETHER_WART_PLANT_END ? t - NETHER_WART_PLANT_BASE : -1;
export const isNetherWartPlant = (t: number): boolean => netherWartStageOf(t) >= 0;
export const netherWartOfStage = (stage: number): number =>
  NETHER_WART_PLANT_BASE + Math.max(0, Math.min(NETHER_WART_MAX_STAGE, stage | 0));
/** R83 十字面植物（灵魂火/菌/藤/苗/菌索/疣植株）：数据区主通道 + FLAG_CROSS。 */
export const isR83Plant = (t: number): boolean =>
  t === SOUL_FIRE || (t >= CRIMSON_FUNGUS && t <= WARPED_ROOTS) || (t >= NETHER_WART_PLANT_BASE && t <= NETHER_WART_PLANT_END);
/** R83 依附型植物（支撑破坏级联移除；world.setBlock 钩子消费）。 */
export const isR83AttachedPlant = (t: number): boolean => isR83Plant(t);
/** R83 整格立方段（EXT_GRID/OPAQUE/EXT_SOLID 展开 + blockGeoFor 动画兜底共用）。 */
export const NETHER_R83_GRID_IDS: readonly number[] = [
  NETHER_BRICKS, RED_NETHER_BRICKS, CRACKED_NETHER_BRICKS, CHISELED_NETHER_BRICKS,
  NETHER_QUARTZ_ORE, NETHER_GOLD_ORE, SOUL_SOIL, CRYING_OBSIDIAN, GILDED_BLACKSTONE,
  ...Array.from({ length: 5 }, (_, i) => RESPAWN_ANCHOR_BASE + i),
  SOUL_LANTERN, CRIMSON_STEM, WARPED_STEM, POLISHED_BASALT, SMOOTH_BASALT, MAGMA_BLOCK,
  SPAWNER_BLAZE,
];
const NETHER_R83_GRID_SET: ReadonlySet<number> = new Set(NETHER_R83_GRID_IDS);
export const isNetherR83Cube = (t: number): boolean => NETHER_R83_GRID_SET.has(t);
/** 地牢刷怪笼类型（官方 Dungeon 三种：僵尸/骷髅/蜘蛛；位置哈希确定性）。 */
export function dungeonSpawnerId(x: number, z: number, r: number): number {
  return r < 1 / 3 ? SPAWNER : r < 2 / 3 ? SPAWNER_SKELETON : SPAWNER_SPIDER;
}

/* —— 第12波（2026-11-21）末地深化：末地烛 / 末影箱 / 紫颂花 / 末地折跃门 ——
 * ext 段 1800-1803（1610-1899 空闲段中部取号，避开同批伙伴可能占用的低位段；
 * 全量扫描确认 1800-1803 无方块/物品条目；KERNEL_ID_COUNT=2048 内零表位宽变化）。
 * 图集：第0波扩容后的空闲槽 [510, 600) 内取 597-599 三张（账本追列见
 * test/contracts/atlas_capacity.ts 第12波登记；ATLAS_ROWS 不动）：
 *   597 末地烛（白杆）/ 598 末影箱 / 599 紫颂花。
 * 类型与存储通道：
 *   END_ROD(1801)：发光 14（官方 /w/End_Rod）→ 必须落数据区主通道（旁表不参与 wasm 光照 BFS，
 *     铜灯/发光浆果同先例）；十字面渲染（FLAG_CROSS，复用既有 emit_special 植物几何——
 *     mesher.ts / rust 双路径零新增特判），非实心、可穿过（地面小件口径同火把）。
 *   ENDER_CHEST(1802)：整格实心（EXT_GRID + EXT_SOLID + OPAQUE）+ 发光 7（官方 /w/Ender_Chest）；
 *     容器语义（共享 27 格，chest.ts）不落 ID。
 *   CHORUS_FLOWER(1800)：非实心十字植物（旁表出盒 crossGeo），生长 tick 在 chorus.ts；
 *     挖掉掉自身（官方花掉花、植株掉果）。
 *   END_GATEWAY(1803)：非实心块体（旁表 cubeGeo，同 PORTAL_GATE 语义），站入 1.5s 传送到外岛。
 * 号段边界：1800-1803 之后 1804-1809 留空，物品段取 1810（IT_POPPED_CHORUS_FRUIT）。 */
export const CHORUS_FLOWER = 1800, END_ROD = 1801, ENDER_CHEST = 1802, END_GATEWAY = 1803;
export const isChorusFlower = (t: number): boolean => t === CHORUS_FLOWER;
export const isEndRod = (t: number): boolean => t === END_ROD;
export const isEnderChest = (t: number): boolean => t === ENDER_CHEST;
export const isEndGateway = (t: number): boolean => t === END_GATEWAY;

/* —— 红石线连接形状贴图（第14波）——
 * 官方红石线按四邻连接出 直线/拐角/T/十字/端点 共 16 种形状；本项目把形状编码为
 * (亮度档 5 × 邻接掩码 16) = 80 张图集 tile（账本 [609, 688]，见 atlas.ts 第14波段）。
 * 亮度档：0 = 无电（level 0）暗红；1-4 档 = level 1-4 / 5-8 / 9-12 / 13-15（4 档渐变，
 *   16 级强度仍在方块 ID/BFS 中完整保留，贴图按档近似——边界见 alignment）。
 * 邻接掩码 bit：0=+x 1=-x 2=+z 3=-z；掩码 0 = 孤立线（中心圆点）。
 * 连接判定只看相邻红石线（元件端按端点/圆点处理——官方元件连接形状的视觉近似，边界记录）。
 * 形状求解是纯函数（O(1) 四邻读取），mesher.ts 与 rust/mesher.rs 同式调用。 */
export const WIRE_SHAPE_TILE_BASE = 609, WIRE_SHAPE_TILE_END = 688;
export const WIRE_SHAPE_BANDS = 5;
/** 四邻红石线连接掩码（bit 0=+x 1=-x 2=+z 3=-z；无连接 = 0）。 */
export function wireShapeMask(get: (x: number, y: number, z: number) => number,
  x: number, y: number, z: number): number {
  let m = 0;
  if (isRedstoneWire(get(x + 1, y, z))) m |= 1;
  if (isRedstoneWire(get(x - 1, y, z))) m |= 2;
  if (isRedstoneWire(get(x, y, z + 1))) m |= 4;
  if (isRedstoneWire(get(x, y, z - 1))) m |= 8;
  return m;
}
/** 红石线强度 → 亮度档（0 = level 0；1-4 = 1-4 / 5-8 / 9-12 / 13-15）。 */
export function wireShapeBandOf(t: number): number {
  if (t === RS_WIRE_LEGACY) return 0; // 旧 221 统一按无电档（与 rust mesher 同式）
  const lv = Math.max(0, Math.min(15, t - RS_WIRE));
  if (lv <= 0) return 0;
  return 1 + Math.min(3, (lv - 1) >> 2);
}
/** 红石线强度 → 形状贴图基址（该亮度档 mask 0 的 tile；BLOCKS 注册与 mesher 共用）。
 *  这是「ID → 亮度档 → 贴图基址」的唯一实现：blocks.ts 把结果写进 BLOCKS[t].tiles[1]，
 *  kernel.ts 经 UVT 表传给 wasm，rust/mcvoxel/src/mesher.rs 只加邻接掩码，不再复制档位映射。 */
export function wireShapeBaseTile(t: number): number {
  return WIRE_SHAPE_TILE_BASE + wireShapeBandOf(t) * 16;
}
/** (线 ID, 邻接掩码) → 图集 tile（形状贴图；越界掩码按 0 处理）。 */
export function wireShapeTile(t: number, mask: number): number {
  return wireShapeBaseTile(t) + (mask & 15);
}

/* ============================================================
   第15波（2026-11-21）交互方块与生长系 —— ext 1610-1699（90 块）
   ============================================================
 * 号段核对：1610-1899 为空闲段（R83 段 2008-2047 之前；全库 rg 确认 1610-1699 无
 * 方块/物品条目），本波占用 1610-1699；1700-1701 由第17波营火占用，1702-1899 留给后续波次。
 * 布局（连续无跳号）：
 *   1610-1613 梯子 4 朝向（面 2..5 = 指向支撑方块）
 *   1614-1623 告示牌（站立 1 + 墙面 4）+ 悬挂式告示牌（天花板 1 + 墙面 4）
 *   1624-1661 上半台阶 38 材质（SLAB_BOTTOM_IDS 序；t-1624 = 底台阶索引）
 *   1662-1665 木桶 / 高炉 / 切石机 / 制箭台
 *   1666-1690 紫水晶生长系（母岩 1 + 4 阶段 × 6 面 = 25）
 *   1691-1699 滴水石（本体 1 + 石锥 2 朝向 × 4 粗细 = 9）
 * 图集：704 槽已被 R83 用满——本波零新槽，全部复用既有近缘 tile（换装模式，R53/R54/
 *   R59/R81 先例；账本 test/contracts/atlas_capacity.ts 零改动）。这是架构守则
 *   「不得复用他族槽位」在当前 704 满槽下的唯一可行解，边界记录于 alignment 第15波行。
 *
 * 官方依据（minecraft.wiki，2026-11-21 实抓）：
 *   /w/Ladder（7 木棍 → 3、攀爬 2.35 格/秒、贴墙四面）
 *   /w/Sign /w/Hanging_Sign（6 木板 + 1 木棍 → 3；悬挂式 6 去皮原木 + 2 铁链 → 6，
 *     项目无铁链物品 → 悬挂式只做创造/合成跳过，边界记录）
 *   /w/Slab（top/bottom 状态：底面点击/侧面下半 → 下半，顶面点击 → 上半）
 *   /w/Barrel（6 木板 + 2 木台阶 → 1；27 格容器）/ /w/Blast_Furnace（5 铁锭 + 2
 *     平滑石 + 熔炉；只熔矿石/金属、2× 速度）/ /w/Stonecutter（1 铁锭 + 3 石头；
 *     石材 1 换 1 楼梯/2 台阶/1 墙）/ /w/Fletching_Table（4 木板 + 2 燧石；原版无界面）
 *   /w/Amethyst_Cluster（母岩 20%/随机刻选一面长芽，4 阶段成熟；镐 4 碎片/徒手 2/
 *     时运提升；未成熟芽无掉落；精准采集保留芽本体）
 *   /w/Pointed_Dripstone（任何工具可采、1.5 硬度；悬于滴水石下方且上方有水才生长，
 *     单次 1.138%/随机刻、最长 8 格；落地石锥伤害按实抓口径 floor(2×坠落−1)）。
 */

/* —— 梯子（1610-1613）：面 2..5 = 梯子格指向支撑方块的方向（与 R57 attachFace 同向）。
 * 非实心薄片（不碰撞）；攀爬在 player.physicsStep（2.35 格/秒，官方 Ladder speed）。 */
export const LADDER_BASE = 1610, LADDER_END = 1613;
export const isLadder = (t: number): boolean => t >= LADDER_BASE && t <= LADDER_END;
/** 梯子附着面（2=+x 3=-x 4=+z 5=-z；非梯子 0）。 */
export const ladderFaceOf = (t: number): number => isLadder(t) ? t - LADDER_BASE + 2 : 0;
export const ladderId = (face: number): number => LADDER_BASE + Math.max(2, Math.min(5, face | 0)) - 2;
/** 面 → 水平方向（索引 = face-2；方向从梯子格指向支撑方块）。 */
export const LADDER_DIRS: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
/** 官方攀爬速度 2.35 格/秒（/w/Ladder）。 */
export const LADDER_CLIMB_SPEED = 2.35;

/* —— 告示牌 / 悬挂式告示牌（1614-1623）——
 * 站立式 1 ID：朝向（4 向）存 signs.ts 的运行时侧表并随存档持久化（牌面文字记录同表）；
 * 墙面式 4 ID：面编码进 ID（同梯子）；悬挂式天花板 1 + 墙面 4（面编码进 ID）。
 * 文字最多 4 行 × 每行 15 字符（官方 Sign 编辑框口径）；渲染为木板/链条几何 + 准星
 * 指向时的 DOM 文字浮层（无逐牌纹理——性能守则禁止按内容新建世界网格）。 */
export const SIGN_STAND = 1614;
export const SIGN_WALL_BASE = 1615, SIGN_WALL_END = 1618;
export const HANGING_SIGN_CEIL = 1619;
export const HANGING_SIGN_WALL_BASE = 1620, HANGING_SIGN_WALL_END = 1623;
export const isSignStand = (t: number): boolean => t === SIGN_STAND;
export const isSignWall = (t: number): boolean => t >= SIGN_WALL_BASE && t <= SIGN_WALL_END;
export const isHangingSignCeil = (t: number): boolean => t === HANGING_SIGN_CEIL;
export const isHangingSignWall = (t: number): boolean => t >= HANGING_SIGN_WALL_BASE && t <= HANGING_SIGN_WALL_END;
export const isSign = (t: number): boolean => isSignStand(t) || isSignWall(t);
export const isHangingSign = (t: number): boolean => isHangingSignCeil(t) || isHangingSignWall(t);
export const isAnySign = (t: number): boolean => isSign(t) || isHangingSign(t);
export const signWallFaceOf = (t: number): number => isSignWall(t) ? t - SIGN_WALL_BASE + 2 : 0;
export const signWallId = (face: number): number => SIGN_WALL_BASE + Math.max(2, Math.min(5, face | 0)) - 2;
export const hangingSignWallFaceOf = (t: number): number => isHangingSignWall(t) ? t - HANGING_SIGN_WALL_BASE + 2 : 0;
export const hangingSignWallId = (face: number): number => HANGING_SIGN_WALL_BASE + Math.max(2, Math.min(5, face | 0)) - 2;
/** 任一告示牌/悬挂牌 → 可放置物品（站立牌 / 悬挂牌本体）。 */
export const signItemOf = (t: number): number => isHangingSign(t) ? HANGING_SIGN_CEIL : isAnySign(t) ? SIGN_STAND : t;
export const SIGN_LINES = 4, SIGN_LINE_CHARS = 15;

/* —— 上半台阶（1624-1661）：38 个既有台阶材质的 top 变体——
 * 底台阶序 = SLAB_BOTTOM_IDS（R59 4 + R61 5 + R73 3 + R77 2 + R81 三形 19 + R83 下界砖 1
 * + 第14波切制铜 4 = 38）。ID = TOP_SLAB_BASE + 底台阶索引；放置时点击底面 → top 变体，
 * 掉落/选取统一回底台阶物品（官方 Slab 单物品语义）。 */
export const SLAB_BOTTOM_IDS: readonly number[] = [
  SLAB_STONE_BRICKS, SLAB_SANDSTONE, SLAB_BRICKS, SLAB_QUARTZ,
  ...SLAB_TERRACOTTA_IDS,
  SLAB_ANDESITE, SLAB_DIORITE, SLAB_GRANITE,
  SLAB_TILE, SLAB_PRISMARINE,
  ...GEO_TRIAD_IDS.filter(isGeoSlab),
  NETHER_BRICK_SLAB,
  ...Array.from({ length: 4 }, (_, s) => copperSlabId(s)),
];
export const TOP_SLAB_BASE = 1624, TOP_SLAB_END = 1661;
const TOP_SLAB_INDEX: ReadonlyMap<number, number> = new Map(SLAB_BOTTOM_IDS.map((t, i) => [t, i] as const));
export const isTopSlab = (t: number): boolean => t >= TOP_SLAB_BASE && t <= TOP_SLAB_END;
/** 底台阶 → 上半台阶 ID（非台阶返回 -1）。 */
export const topSlabIdOf = (t: number): number => {
  const i = TOP_SLAB_INDEX.get(t);
  return i === undefined ? -1 : TOP_SLAB_BASE + i;
};
/** 上半台阶 → 底台阶（非上半台阶返回 -1；掉落/选取/配方共用）。 */
export const bottomSlabOfTop = (t: number): number => isTopSlab(t) ? SLAB_BOTTOM_IDS[t - TOP_SLAB_BASE]! : -1;
/** 任意台阶（下半 / 上半 / R83 下界砖台阶）。 */
export const isSlabLike = (t: number): boolean => isSlabBlock(t) || t === NETHER_BRICK_SLAB || isTopSlab(t);

/* —— 木桶 / 高炉 / 切石机 / 制箭台（1662-1665）——
 * 全部整格实心（EXT_GRID 主通道）；木桶 27 格容器（复用 chestContents + 箱子面板，不合并
 * 大箱、无开盖动画）；高炉 = 熔炉变体（只熔矿石/金属、2× 速度、无点亮态 ID——同烟熏炉
 * 边界）；切石机 = stonecutter.ts 面板（1 材料 → 形）；制箭台原版无界面（工作站装饰）。 */
export const BARREL = 1662, BLAST_FURNACE = 1663, STONECUTTER = 1664, FLETCHING_TABLE = 1665;
export const isBarrel = (t: number): boolean => t === BARREL;
export const isBlastFurnace = (t: number): boolean => t === BLAST_FURNACE;
export const isStonecutter = (t: number): boolean => t === STONECUTTER;
export const isFletchingTable = (t: number): boolean => t === FLETCHING_TABLE;
export const W15_STATION_IDS: readonly number[] = [BARREL, BLAST_FURNACE, STONECUTTER, FLETCHING_TABLE];

/* —— 紫水晶生长系（1666-1690）——
 * 母岩 1666（整格 EXT_GRID）+ 4 阶段 × 6 面 = 1667-1690。
 * 面序 0=+x 1=-x 2=+y 3=-y 4=+z 5=-z（芽指向母岩外法线）；阶段 0 小芽 / 1 中芽 /
 * 2 大芽 / 3 紫水晶簇。母岩随机刻长芽的运行时侧表在 geology_growth.ts（登记制）。 */
export const BUDDING_AMETHYST = 1666;
export const AMETHYST_BUD_BASE = 1667, AMETHYST_BUD_END = 1690;
export const AMETHYST_STAGES = 4, AMETHYST_FACES = 6;
export const amethystBudId = (face: number, stage: number): number =>
  AMETHYST_BUD_BASE + ((((face | 0) % 6) + 6) % 6) * AMETHYST_STAGES + Math.max(0, Math.min(AMETHYST_STAGES - 1, stage | 0));
export const isAmethystBud = (t: number): boolean => t >= AMETHYST_BUD_BASE && t <= AMETHYST_BUD_END;
export const amethystBudFaceOf = (t: number): number => isAmethystBud(t) ? ((t - AMETHYST_BUD_BASE) / AMETHYST_STAGES) | 0 : -1;
export const amethystBudStageOf = (t: number): number => isAmethystBud(t) ? (t - AMETHYST_BUD_BASE) % AMETHYST_STAGES : -1;
export const isAmethystCluster = (t: number): boolean => isAmethystBud(t) && (t - AMETHYST_BUD_BASE) % AMETHYST_STAGES === 3;
export const isBuddingAmethyst = (t: number): boolean => t === BUDDING_AMETHYST;
/** 面 → 方向（芽从母岩指向空气格）。 */
export const AMETHYST_FACE_DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];
/** 官方芽阶段亮度 1/2/4/5（旁表方块不参与 wasm 光照 BFS；表值供内核/远景兜底）。 */
export const AMETHYST_STAGE_LIGHT: readonly number[] = [1, 2, 4, 5];
/** 母岩每 0.25s 处理拍的生长概率（官方 20%/随机刻选一面，随机刻 3/4096/刻 → 5 刻/拍 ≈ 0.00073）。 */
export const BUDDING_GROWTH_CHANCE = 0.0007;

/* —— 滴水石锥（1691-1699）——
 * 滴水石 1691（整格 EXT_GRID）+ 石锥 1692-1699：orient 0 下垂（钟乳石）/ 1 上指（石笋），
 * 粗细 0 尖端 / 1 锥部 / 2 中段 / 3 基部。放置：点击底面 → 下垂尖端；点击顶面 → 上指尖端；
 * 手持石锥点击同类石锥 → 沿其朝向延长一段（≤8 格）。生长：下垂石锥顶部上方为水且悬挂于
 * 滴水石下方 → 随机延长；滴落粒子由 fx.spawnParticles 近似。 */
export const DRIPSTONE_BLOCK = 1691;
export const DRIPSTONE_POINT_BASE = 1692, DRIPSTONE_POINT_END = 1699;
/** 可放置/掉落的石锥物品 = 下垂尖端（放置时按点击面重编码朝向）。 */
export const DRIPSTONE_ITEM = DRIPSTONE_POINT_BASE;
export const DRIPSTONE_MAX_LENGTH = 8;
export const dripstonePointId = (orient: number, thickness: number): number =>
  DRIPSTONE_POINT_BASE + (orient ? 4 : 0) + Math.max(0, Math.min(3, thickness | 0));
export const isPointedDripstone = (t: number): boolean => t >= DRIPSTONE_POINT_BASE && t <= DRIPSTONE_POINT_END;
/** 0 下垂 / 1 上指（非石锥 -1）。 */
export const dripstoneOrientOf = (t: number): number => isPointedDripstone(t) ? ((t - DRIPSTONE_POINT_BASE) / 4) | 0 : -1;
/** 0 尖端 / 1 锥部 / 2 中段 / 3 基部（非石锥 -1）。 */
export const dripstoneThicknessOf = (t: number): number => isPointedDripstone(t) ? (t - DRIPSTONE_POINT_BASE) % 4 : -1;
export const isStalactite = (t: number): boolean => dripstoneOrientOf(t) === 0;
export const isStalagmite = (t: number): boolean => dripstoneOrientOf(t) === 1;
/** 上指尖端（落地伤害判定）。 */
export const isStalagmiteTip = (t: number): boolean => isStalagmite(t) && dripstoneThicknessOf(t) === 0;
/** 官方落差伤害口径（2026-11-21 实抓；版本间公式有差异，项目取 floor(2×坠落−1) 上限 1 下限）。 */
export const dripstoneFallDamage = (fallDist: number): number =>
  Math.max(1, Math.floor(fallDist * 2 - 1));
/** 单次生长随机刻概率 1.138% = 64/5625（/w/Pointed_Dripstone）。 */
export const DRIPSTONE_GROWTH_CHANCE = 64 / 5625;

/* —— 第15波整格段（EXT_GRID/OPAQUE/EXT_SOLID 展开 + 活塞动画兜底）—— */
export const W15_GRID_IDS: readonly number[] = [
  BARREL, BLAST_FURNACE, STONECUTTER, FLETCHING_TABLE, BUDDING_AMETHYST, DRIPSTONE_BLOCK,
];
export const isW15Cube = (t: number): boolean => t === BARREL || t === BLAST_FURNACE || t === STONECUTTER
  || t === FLETCHING_TABLE || t === BUDDING_AMETHYST || t === DRIPSTONE_BLOCK;
/** 本波全部非整格装饰/状态件（deco 合批 + EXT_SOLID 分派共用）。 */
export const W15_DECO_IDS: readonly number[] = [
  LADDER_BASE, LADDER_BASE + 1, LADDER_BASE + 2, LADDER_BASE + 3,
  SIGN_STAND, SIGN_WALL_BASE, SIGN_WALL_BASE + 1, SIGN_WALL_BASE + 2, SIGN_WALL_BASE + 3,
  HANGING_SIGN_CEIL, HANGING_SIGN_WALL_BASE, HANGING_SIGN_WALL_BASE + 1, HANGING_SIGN_WALL_BASE + 2, HANGING_SIGN_WALL_BASE + 3,
  ...Array.from({ length: SLAB_BOTTOM_IDS.length }, (_, i) => TOP_SLAB_BASE + i),
  ...Array.from({ length: AMETHYST_STAGES * AMETHYST_FACES }, (_, i) => AMETHYST_BUD_BASE + i),
  ...Array.from({ length: 8 }, (_, i) => DRIPSTONE_POINT_BASE + i),
];

/* ---- 第0波架构重构：整格 ext 方块回归区块网格主通道 ----
 * 区块存储已扩为 u16（0-65535 全域可寻址），下列 ext ID 不再走 Chunk.ext 旁表 +
 * 每格独立 Mesh 兜底，而是与 u8 方块同语义落进数据区：区块贪心网格（AO/贪心合并）、
 * 光照 BFS（OPAQUE 阻挡 / EMISSION 参与与否）、wasm 内核表（FLAGS/UVT/LB/LE/EM 按
 * 16 位 ID 索引）、远景 LOD topType 全部原生生效。
 * 入选标准：单一整格盒体（无逐格状态机 / 无邻接形状 / 无运行时侧表）。
 * 仍留旁表的：楼梯/台阶/墙三形（blockGeoFor 多盒）、活塞/门/陷阱箱（状态机）、
 * 蜂巢（蜜位侧表）、旗帜/玻璃板（邻接轴向）、铁轨等。
 * 旁表语义此后只剩真正的运行时侧表（朝向/阶段/开关态等不进 ID 的状态）。
 * 存档迁移：旧档 edits 里这些 ID 仍按格索引记录，applyChunkEdits 读取时按本表写回数据区（零迁移成本）。 */
export const EXT_GRID_IDS: readonly number[] = [
  AMETHYST_BLOCK, ANCIENT_DEBRIS_BLOCK, CHERRY_LOG, CHERRY_LEAVES,
  SLIME_BLOCK, HONEY_BLOCK,
  NETHERRACK, END_STONE, PURPUR,
  END_STONE_BRICKS,
  ...R67_CUBE_IDS, // 磨制黑石/玄武岩/黑石砖/平滑石/平滑砂岩/切制砂岩/切制红砂岩/仙人掌（8 块整格）
  ...NETHER2_SOLID_IDS, // 灵魂沙/绯红菌岩/诡异菌岩（R78 下界群系地表）
  HAY_BLOCK,
  CONDUIT, // 第6波：潮涌核心整格实心（官方亮度 15 → EMISSION；框架/水体激活见 conduit_rules）
  ...GEO_CUBE_IDS, // R81 地质本体 33 块（963-995：深板岩系/深层矿石/凝灰岩/方解石/红沙系/泥土系/海晶石砖/骨块/蛙明灯/疣块/菌光体/黑石）
  ...R82_GRID_IDS, // R82（第4波）：混凝土/粉末/木材族/珊瑚块/海绵/南瓜灯 整格段 66 块（见上方 R82 段）
  ...W7_GRID_IDS, // R85（第7波）：蘑菇柄/红·棕蘑菇块/竹块 4 块（整格主通道）
  // R85 洞穴藤蔓（有/无果）：十字面植物但带亮度 14（有果）——必须落数据区主通道，
  // 旁表方块不参与 wasm 光照 BFS，放旁表会导致发光浆果不发光。FLAG_CROSS 由 buildFlags 打开。
  GLOW_VINE, GLOW_VINE_BERRIES,
  // 第14波：铜族整格（氧化铜块 3 + 切制铜 4 + 铜格栅 4 + 铜灯 8 + 合成器 8）。
  // 铜灯亮态亮度 15 必须走数据区（旁表不参与 wasm 光照 BFS，同 R85 发光浆果先例）。
  ...COPPER_GRID_IDS,
  ...CRAFTER_IDS,
  ...SPAWNER_IDS, // 第10波：刷怪笼 5 型整格（数据区主通道；专用笼状 tile 539）
  ...NETHER_R83_GRID_IDS, // R83：下界砖族/矿石/灵魂土/哭泣黑曜石/鎏金黑石/重生锚/灵魂灯笼/菌柄/玄武岩/岩浆块/烈焰刷怪笼
  SOUL_FIRE, CRIMSON_FUNGUS, WARPED_FUNGUS, TWISTING_VINES, WEEPING_VINES,
  NETHER_SPROUTS, CRIMSON_ROOTS, WARPED_ROOTS,
  ...Array.from({ length: 4 }, (_, i) => NETHER_WART_PLANT_BASE + i), // R83 十字植物（数据区主通道，FLAG_CROSS 原生渲染）
  ...W15_GRID_IDS, // 第15波：木桶/高炉/切石机/制箭台 + 紫水晶母岩 + 滴水石 6 块整格主通道
  END_ROD, ENDER_CHEST, // 第12波：末地烛（发光 14 必须走数据区，FLAG_CROSS 十字面）/ 末影箱（整格实心 + 发光 7）
  ...W16_GRID_IDS, // 第16波：细雪/可疑沙/可疑砾/火焰（火焰发光 15 必须走数据区）
  ...W17_GRID_IDS, // 第17波：营火点燃/熄灭两态（点燃态亮度 15，必须走数据区主通道）
  ...W19_GRID_IDS, // R92：树叶六树种/霜冰/试炼刷怪笼/宝库/凋灵骷髅刷怪笼（整格主通道）
];
/** 整格 ext 方块判别（setBlock/applyChunkEdits/extworldgen 落格分派共用）。 */
export const EXT_GRID: ReadonlySet<number> = new Set(EXT_GRID_IDS);
export const isExtGridBlock = (t: number): boolean => EXT_GRID.has(t);

/* ---- 内核表位宽（第0波）：区块存储 u16 后，内核 FLAGS/UVT/LB/LE/EM 按 16 位 ID 全域索引。
 * 容量 = 当前最大 ext ID（2047，R83 下界烈焰刷怪笼；2008-2047 段已用满）向后取整到 2048；
 * 下次扩容只需改本常量并重建 wasm（lib.rs TABLE_N 同步）。UVT 显存代价
 * 2048×24×4B ≈ 196KB（线性内存），可忽略。 */
export const KERNEL_ID_COUNT = 2048;
/** R78 灵魂沙减速（官方 /w/Soul_Sand 速度表近似：水平速度 ×0.4，任务书口径）。
 *  纯函数端点（契约测）；player.physicsStep 速度链乘入（与蛛网/粘液块同取脚下方块），
 *  entities 生物移动不接（边界记录）。 */
export const SOUL_SAND_SPEED_FACTOR = 0.4;
export const soulSandSpeedFactor = (under: number): number => under === SOUL_SAND ? SOUL_SAND_SPEED_FACTOR : 1;

/** R39 带釉陶瓦 717-732（官方：相邻粘性块移动时被忽略）。
 * 与 wonder_r39_fam_terracotta.ts 的 GLAZED_BASE 同源；契约断言两处一致，避免号段漂移。 */
export const GLAZED_TERRACOTTA_BASE = 717, GLAZED_TERRACOTTA_END = 732;
export const isGlazedTerracotta = (t: number): boolean => t >= GLAZED_TERRACOTTA_BASE && t <= GLAZED_TERRACOTTA_END;
/** 活塞朝向编码：0=+x 1=-x 2=+y 3=-y 4=+z 5=-z（与 PISTON_DIRS 一致）。 */
export const PISTON_DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];
export const isDaylightSensor = (t: number): boolean =>
  t === DAYLIGHT_SENSOR || t === DAYLIGHT_SENSOR_ON || t === DAYLIGHT_SENSOR_INV || t === DAYLIGHT_SENSOR_INV_ON;
/** 探测器是否反相模式。 */
export const sensorInverted = (t: number): boolean => t === DAYLIGHT_SENSOR_INV || t === DAYLIGHT_SENSOR_INV_ON;
/** 探测器当前是否有输出（ID 开关态）。 */
export const sensorLit = (t: number): boolean => t === DAYLIGHT_SENSOR_ON || t === DAYLIGHT_SENSOR_INV_ON;
/** 探测器开关态 → 同模式的另一个 ID。 */
export const sensorOf = (t: number, lit: boolean): number =>
  t === DAYLIGHT_SENSOR ? (lit ? DAYLIGHT_SENSOR_ON : DAYLIGHT_SENSOR)
    : t === DAYLIGHT_SENSOR_ON ? (lit ? DAYLIGHT_SENSOR_ON : DAYLIGHT_SENSOR)
      : t === DAYLIGHT_SENSOR_INV ? (lit ? DAYLIGHT_SENSOR_INV_ON : DAYLIGHT_SENSOR_INV)
        : (lit ? DAYLIGHT_SENSOR_INV_ON : DAYLIGHT_SENSOR_INV);
/** 探测器 → 反相/普通切换（保持开关态）。 */
export const sensorToggleInverted = (t: number): number =>
  t === DAYLIGHT_SENSOR ? DAYLIGHT_SENSOR_INV : t === DAYLIGHT_SENSOR_ON ? DAYLIGHT_SENSOR_INV_ON
    : t === DAYLIGHT_SENSOR_INV ? DAYLIGHT_SENSOR : DAYLIGHT_SENSOR_ON;
export const isTargetBlock = (t: number): boolean => t === TARGET_BLOCK || t === TARGET_BLOCK_ON;
export const isPiston = (t: number): boolean => (t >= PISTON_BASE && t <= PISTON_BASE + 11) || (t >= STICKY_PISTON_BASE && t <= STICKY_PISTON_BASE + 11);
export const isStickyPiston = (t: number): boolean => t >= STICKY_PISTON_BASE && t <= STICKY_PISTON_BASE + 11;
/** 活塞朝向（0-5）。 */
export const pistonDir = (t: number): number => (isStickyPiston(t) ? (t - STICKY_PISTON_BASE) : (t - PISTON_BASE)) >> 1;
/** 活塞是否伸出。 */
export const pistonExtended = (t: number): boolean => isPiston(t) && (((t - (isStickyPiston(t) ? STICKY_PISTON_BASE : PISTON_BASE)) & 1) === 1);
export const pistonId = (dir: number, extended: boolean, sticky: boolean): number =>
  (sticky ? STICKY_PISTON_BASE : PISTON_BASE) + ((dir & 7) << 1) + (extended ? 1 : 0);
export const isPistonHead = (t: number): boolean => t >= PISTON_HEAD_BASE && t <= PISTON_HEAD_BASE + 5;
export const pistonHeadDir = (t: number): number => t - PISTON_HEAD_BASE;
export const pistonHeadId = (dir: number): number => PISTON_HEAD_BASE + (dir & 7);
/** 视线方向 → 活塞朝向（取主轴；官方：活塞头朝玩家看的方向）。 */
export const pistonFacingOf = (dx: number, dy: number, dz: number): number => {
  const ax = Math.abs(dx), ay = Math.abs(dy), az = Math.abs(dz);
  if (ay >= ax && ay >= az) return dy >= 0 ? 2 : 3;
  if (ax >= az) return dx >= 0 ? 0 : 1;
  return dz >= 0 ? 4 : 5;
};

export const isCherryLog = (t: number): boolean => t === CHERRY_LOG;
export const isCherryLeaves = (t: number): boolean => t === CHERRY_LEAVES;
/** 扩展实心方块（>255 且有碰撞/支撑语义——u8 数据区为 AIR，isSolid 旁查此表）。 */
export const EXT_SOLID: ReadonlySet<number> = new Set([
  AMETHYST_BLOCK, CHERRY_LOG, LANTERN,
  // 红石 V（D613）：活塞本体/活塞头/探测器/目标方块均为实心（探测器官方 3/8 高，
  // 本项目无 ext 部分高度碰撞，按整格近似——边界见 docs）
  DAYLIGHT_SENSOR, DAYLIGHT_SENSOR_ON, DAYLIGHT_SENSOR_INV, DAYLIGHT_SENSOR_INV_ON,
  TARGET_BLOCK, TARGET_BLOCK_ON,
  ...Array.from({ length: 12 }, (_, i) => PISTON_BASE + i),
  ...Array.from({ length: 12 }, (_, i) => STICKY_PISTON_BASE + i),
  ...Array.from({ length: 6 }, (_, i) => PISTON_HEAD_BASE + i),

  SMITHING_TABLE, END_PORTAL_FRAME, ANCIENT_DEBRIS_BLOCK,
  SLIME_BLOCK, HONEY_BLOCK, // R40：两者为实心整格（官方 honey 14×15px 碰撞箱按整格近似）
  NETHERRACK, OBSIDIAN_PORTAL_FRAME, // R48：实心整格（PORTAL_GATE 非实心——玩家站入触发维度切换）
  END_STONE, // R52：实心整格（END_PORTAL_TILE/CHORUS_PLANT 非实心——站入切换 / 植物可穿过）
  END_CRYSTAL, PURPUR, // R53：水晶实心（弹射物可命中碎裂，fx.ts）/ 紫珀实心整格（塔楼建筑块）
  BEEHIVE, // R54：蜂巢实心整格（旗帜/玻璃板为薄片不碰撞——同 GLASS_PANE 607 边界）
  STATION_COMPOSTER, STATION_LOOM, STATION_CARTOGRAPHY, STATION_SMOKER, BEACON_BLOCK,
  ...DECO_SHAPE_IDS, // R59：楼梯/台阶/墙 12 块实心（台阶部分顶面 0.5 → EXT_TOP_HEIGHTS；楼梯/墙整格）
  ...R67_CUBE_IDS, // R67：黑石家族/平滑·切制石族/仙人掌 8 块整格实心（甜浆果丛为植物不收录）
  END_STONE_BRICKS, // R77：末地石砖整格实心（三形族之外的独立装饰方块——R67_CUBE 同款整格实心口径）
  ...NETHER2_SOLID_IDS, // R78：下界群系地表 3 块整格实心（灵魂沙/绯红菌岩/诡异菌岩；玄武岩三角洲走既有 BASALT 923）
  HAY_BLOCK, // R79：干草块整格实心（官方储方块；摔落伤害 ×0.2 见 HAY_FALL_DAMAGE_FACTOR）
  CONDUIT, // 第6波：潮涌核心整格实心（官方硬度 3 / 亮度 15 / 三向 5×5 框架激活）
  ...GEO_CUBE_IDS, // R81：地质本体 33 块整格实心（深板岩系/深层矿石/凝灰岩/方解石/红沙系/泥土系/海晶石砖/骨块/蛙明灯/疣块/菌光体/黑石）
  ...R82_GRID_IDS, // R82：混凝土/粉末/木材族/珊瑚块/海绵/南瓜灯 整格实心（66 块）
  ...Array.from({ length: 128 }, (_, i) => BED_EXT_BASE + i), // R82：染色床 16 色 × 8（实心整格近似，同 u8 床口径；渲染 blockGeoFor 9/16 薄盒）
  ...Array.from({ length: 8 }, (_, i) => TRAPPED_CHEST_BASE + i), // R79：陷阱箱子 4 朝向 × 开/关（u8 CHEST 同族实心整格）
  ...W7_SOLID_IDS, // R85：蛋糕分片 7 + 堆肥桶等级 1-7（蛋糕半格顶面走 EXT_TOP_HEIGHTS；脚手架/植物不碰撞）
  ...TRAPDOOR_CLOSED_IDS, // 第13波：关态活板门 6 块（半格顶面 3/16 走 EXT_TOP_HEIGHTS；开态可穿过）
  ...FENCE_SOLID_IDS, // 第13波：栅栏/下界砖栅栏/关态栅栏门（1.5 格高碰撞走 EXT_TOP_HEIGHTS）
  BELL, // 第13波：钟（实心装饰件）
  ...FAMILY_SOLID_IDS, // 玻璃板/铁栏杆为薄片不碰撞（边界）
  // 第14波：铜族整格（氧化块 3 / 切制 4 / 格栅 4 / 铜灯 8）+ 合成器 8 + 关态铜门 4
  ...COPPER_GRID_IDS,
  ...CRAFTER_IDS,
  ...COPPER_DOOR_CLOSED_IDS,
  ...Array.from({ length: 8 }, (_, i) => LECTERN_BASE + i), // 讲台（整格近似；渲染出盒）
  ...BIG_DRIPLEAF_SOLID_IDS, // 大型垂滴叶 0-2 档可站；3 档完全倾斜非实心（玩家下坠）
  ...SPAWNER_IDS, // 第10波：刷怪笼 5 型整格实心（玩家碰撞）
  ...NETHER_R83_GRID_IDS, // R83：下界整格段实心（十字植物不碰撞）
  NETHER_BRICK_STAIRS, NETHER_BRICK_SLAB, // R83：下界砖三形（旁表出盒几何；台阶顶面 0.5 见 EXT_TOP_HEIGHTS）
  ...W15_GRID_IDS, // 第15波：木桶/高炉/切石机/制箭台/紫水晶母岩/滴水石（整格实心）
  ...W16_SOLID_IDS, // 第16波：可疑沙/可疑砾整格实心（细雪下陷/火焰可穿过不收录）
  ...W17_GRID_IDS, // 第17波：营火点燃/熄灭两态整格实心（站上/穿行碰撞）
  ...Array.from({ length: SLAB_BOTTOM_IDS.length }, (_, i) => TOP_SLAB_BASE + i), // 第15波：上半台阶 38 材质（碰撞整格，顶面 1）
  ENDER_CHEST, // 第12波：末影箱整格实心（末地烛/紫颂花/折跃门为非实心件——火把/植物/门体同口径）
  ...W19_GRID_IDS, // R92：树叶/霜冰/试炼刷怪笼/宝库/凋灵骷髅刷怪笼（整格实心）
]);

/** R41 ext 方块部分顶面高度（玩家碰撞通道）：探测器官方 3/8 = 0.375（渲染盒 y1=0.375 同高，
 *  此前整格近似——alignment 边界翻掉）。移动实体（entities isSolid）仍整格，边界保留。
 *  R59：台阶半格 0.5（官方 Slab 碰撞箱半格；渲染盒 y1=0.5 同高）。 */
export const EXT_TOP_HEIGHTS: ReadonlyMap<number, number> = new Map([
  [DAYLIGHT_SENSOR, 0.375], [DAYLIGHT_SENSOR_ON, 0.375],
  [DAYLIGHT_SENSOR_INV, 0.375], [DAYLIGHT_SENSOR_INV_ON, 0.375],
  [SLAB_STONE_BRICKS, 0.5], [SLAB_SANDSTONE, 0.5], [SLAB_BRICKS, 0.5], [SLAB_QUARTZ, 0.5], // R59 台阶半格
  ...SLAB_TERRACOTTA_IDS.map(t => [t, 0.5] as const), // R61 染色陶瓦台阶半格（901/904/907/910/913）
  [SLAB_ANDESITE, 0.5], [SLAB_DIORITE, 0.5], [SLAB_GRANITE, 0.5], // R73 石材台阶半格（931/934/937）
  [SLAB_TILE, 0.5], [SLAB_PRISMARINE, 0.5], // R77 瓷砖/海晶石台阶半格（940/943，同 R59/R73 口径）
  ...GEO_TRIAD_IDS.filter(isGeoSlab).map(t => [t, 0.5] as const), // R81 三形段台阶半格 ×19（(t-1024)%3===1）
  ...WOOD_TRIAD_IDS.filter(isGeoSlab).map(t => [t, 0.5] as const), // 木板三形台阶半格 ×7（1702 段 %3===1）
  [NETHER_BRICK_SLAB, 0.5], // R83 下界砖台阶半格（EXT_SOLID 收录；渲染同三形台阶口径）
  [DIRT_PATH, DIRT_PATH_TOP], // R81 土径：官方顶面 15/16 = 0.9375（玩家碰撞，渲染整格近似）
  ...Array.from({ length: CAKE_SLICES }, (_, i) => [CAKE_BLOCK_BASE + i, CAKE_TOP_HEIGHT] as const), // R85 蛋糕半格
  ...TRAPDOOR_CLOSED_IDS.map(t => [t, 3 / 16] as const), // 第13波：关态活板门 3/16（官方薄板）
  ...FENCE_SOLID_IDS.map(t => [t, 1.5] as const), // 第13波：栅栏/关态栅栏门 1.5 格高（官方碰撞箱）
  ...Array.from({ length: 4 }, (_, s) => [copperSlabId(s), 0.5] as const), // 第14波：切制铜台阶半格 ×4
]);
/** 任意轨道（铁轨/充能铁轨/探测铁轨/激活铁轨，含通断与形状）。
 *  第13波：激活铁轨独占 1443-1446（避开 1400-1442 物品段）→ 两段算术 O(1) 判定。 */
export const isRailFamily = (t: number): boolean => (t >= 590 && t <= 603) || isArail(t);
export const isRail = (t: number): boolean => t >= RAIL_X && t <= RAIL_SW;
export const isPrail = (t: number): boolean => t >= PRAIL_X_OFF && t <= PRAIL_Z_ON;
export const isDrail = (t: number): boolean => t >= DRAIL_X_OFF && t <= DRAIL_Z_ON;
export const prailOn = (t: number): boolean => t === PRAIL_X_ON || t === PRAIL_Z_ON;
export const drailOn = (t: number): boolean => t === DRAIL_X_ON || t === DRAIL_Z_ON;
/** 轨道轴向（0 = x 轴 / 1 = z 轴；弯轨无轴向，返回 -1）。 */
export const railAxisOf = (t: number): number =>
  isRail(t) ? (t === RAIL_X ? 0 : t === RAIL_Z ? 1 : -1)
    : isPrail(t) ? (t === PRAIL_X_OFF || t === PRAIL_X_ON ? 0 : 1)
      : isDrail(t) ? (t === DRAIL_X_OFF || t === DRAIL_X_ON ? 0 : 1)
        : isArail(t) ? (t === ARAIL_X_OFF || t === ARAIL_X_ON ? 0 : 1) : -1;
export const isDispenser = (t: number): boolean => t === DISPENSER;
export const isDropper = (t: number): boolean => t === DROPPER;
/** 漏斗（D448）：5 格 + 朝向侧表；上方容器/掉落物 → 自身 → 朝向容器输出；供能锁定。 */
export const isHopper = (t: number): boolean => t === HOPPER;

/** 红石线。 */
export const isRedstoneWire = (t: number): boolean => (t >= RS_WIRE && t <= RS_WIRE_END) || t === RS_WIRE_LEGACY;
/** 红石线 → 指定强度的方块 ID（旧 221 一并归一化到 151 段）。 */
export const wireOfLevel = (t: number, level: number): number =>
  RS_WIRE + Math.max(0, Math.min(15, level | 0));
/** 红石火把（亮/灭；第13波起含墙面附着变体 ext 1447-1454）。 */
export const isRedstoneTorch = (t: number): boolean => t === RS_TORCH || t === RS_TORCH_OFF || isRsTorchWall(t);
/** 拉杆（关/开；R57 起含墙面/天花板附着变体 ext 858-867，地面 = 基础 ID）。 */
export const isLever = (t: number): boolean => t === LEVER || t === LEVER_ON || isLeverWall(t);
/** 按钮（木质/石质 × 弹起/按下；R57 起含附着变体 ext 868-887）。 */
export const isButton = (t: number): boolean =>
  t === BUTTON_WOOD || t === BUTTON_WOOD_ON || t === BUTTON_STONE || t === BUTTON_STONE_ON || isButtonWall(t);
/** 红石灯（灭/亮）。 */
export const isRedstoneLamp = (t: number): boolean => t === RS_LAMP || t === RS_LAMP_LIT;
/** 非整格红石元件（线/火把/拉杆/按钮）：走 mesher 特判，不参与贪心合并。 */
export const isPlate = (t: number): boolean => t === PLATE_WOOD || t === PLATE_STONE || t === PLATE_WOOD_ON || t === PLATE_STONE_ON;
export const platePressed = (t: number): number => t === PLATE_WOOD_ON ? PLATE_WOOD : t === PLATE_STONE_ON ? PLATE_STONE : t === PLATE_WOOD ? PLATE_WOOD_ON : t === PLATE_STONE ? PLATE_STONE_ON : t;
export const isRedstoneDetail = (t: number): boolean =>
  isRedstoneWire(t) || isRedstoneTorch(t) || isLever(t) || isButton(t) || isRepeater(t) || isComparator(t);
/** 任意红石元件（含灯与铁门）：红石网络重算的遍历范围。
 *  R79：测重压力板（958-961）与陷阱箱子（950-957）入网（电源/供能语义见 rsSourcePower）。 */
export const isRedstonePart = (t: number): boolean => isRedstoneDetail(t) || isRedstoneLamp(t) || isIronDoor(t) || t === REDSTONE_BLOCK || isTripwireHook(t) || isObserver(t) || isDrail(t)
  || isDaylightSensor(t) || isTargetBlock(t) || isPiston(t) || isPlate(t) || isWeightedPlate(t) || isTrappedChest(t)
  // 第13波 红石基础件：活板门/栅栏门/钟/避雷针/激活铁轨（含充能铁轨：顺带补上通断落态路径）
  || isTrapdoor(t) || isFenceGate(t) || isBell(t) || isLightningRod(t) || isPrail(t) || isArail(t)
  // 第14波：铜灯（上升沿切换）/ 铜门（红石开闭）/ 合成器（上升沿合成）
  || isCopperBulb(t) || isCopperDoor(t) || isCrafter(t);
/** 元件自身的强充能等级（0 = 不是电源）。红石火把 15、拉杆开 15、按钮按下 15、红石块 15、
 *  激活态压力板 15（R41 修复：压力板此前不在电源表也不在网络遍历范围，踩踏切换与供电整体缺失）、
 *  激活态绊线钩 15（官方：钩与依附方块强充能，本项目无强/弱充能区分，边界见日志）。
 *  红石 V（D613）：有输出的阳光探测器 15、被命中的目标方块 15（模拟强度由运行时表另给）。
 *  R57：拉杆/按钮的墙面/天花板附着变体开态同样为电源 15（基础 ID 开态沿用既有条目）。
 *  R79：测重板 on 态（电源资格 15，模拟强度由 __mcWeightedPlateLevels 侧表另给）、
 *  开着的陷阱箱子 15（官方 /w/Trapped_Chest：激活时 power = 访问玩家数，单人 = 15）。 */
export const rsSourcePower = (t: number): number =>
  rsTorchLit(t) || t === LEVER_ON || t === BUTTON_WOOD_ON || t === BUTTON_STONE_ON || t === REDSTONE_BLOCK || tripwireHookOn(t) || t === OBSERVER_ON || drailOn(t)
    || t === PLATE_WOOD_ON || t === PLATE_STONE_ON
    || t === DAYLIGHT_SENSOR_ON || t === DAYLIGHT_SENSOR_INV_ON || t === TARGET_BLOCK_ON
    || t === LIGHT_WEIGHTED_PLATE_ON || t === HEAVY_WEIGHTED_PLATE_ON || trappedChestOn(t)
    || lightningRodLit(t) // 第13波：被闪电命中的避雷针输出 15（0.4s，见 lightning_rod.ts）
    || ((isLeverWall(t) || isButtonWall(t)) && attachVariantOn(t)) ? 15 : 0;
/** 拉杆：关 → 开 / 开 → 关（附着变体 on 占 bit0，同族内翻转）。 */
export const leverToggled = (t: number): number => (isLeverWall(t) ? t ^ 1 : t === LEVER ? LEVER_ON : LEVER);
/** 按钮 → 按下态（附着变体同族内翻转；非按钮返回自身）。 */
export const buttonPressed = (t: number): number =>
  isButtonWall(t) ? t ^ 1 : t === BUTTON_WOOD ? BUTTON_WOOD_ON : t === BUTTON_STONE ? BUTTON_STONE_ON : t;
/** 按钮 → 弹起态（附着变体同族内翻转；非按钮返回自身）。 */
export const buttonReleased = (t: number): number =>
  isButtonWall(t) ? t ^ 1 : t === BUTTON_WOOD_ON ? BUTTON_WOOD : t === BUTTON_STONE_ON ? BUTTON_STONE : t;
/** 灯 → 亮/灭（非灯返回自身）。 */
export const lampOf = (t: number, lit: boolean): number =>
  isRedstoneLamp(t) ? (lit ? RS_LAMP_LIT : RS_LAMP) : t;

/** 熔炉燃烧态（任意朝向）。 */
export const isLitFurnace = (t: number): boolean => t >= FURNACE_LIT && t <= FURNACE_LIT_NZ;
/** 烟熏炉（R74 生效接线：块 632 已注册为装饰工作站——此前右键无 UI 不生效；
 * 纳入 isFurnace 后 interaction 右键 openFurnace / 破坏清容器记录自动接管，
 * 熔炼走 furnace.ts 同一状态机（2× 食物熔炼速度，烟熏炉无点亮变体方块——lit 外观跳过）。 */
export const isSmoker = (t: number): boolean => t === STATION_SMOKER;
/** 熔炉（任意朝向、任意燃烧态；正面朝向由方块 ID 编码）。 */
export const isFurnace = (t: number): boolean =>
  t === FURNACE || (t >= FURNACE_PX && t <= FURNACE_NZ) || isLitFurnace(t) || isSmoker(t) || isBlastFurnace(t); // 第15波：高炉走熔炉状态机
/** 熔炉 → 点燃态（保持朝向）。 */
export const furnaceLitOf = (t: number): number => {
  if (t === FURNACE) return FURNACE_LIT;
  if (t === FURNACE_PX) return FURNACE_LIT_PX;
  if (t === FURNACE_NX) return FURNACE_LIT_NX;
  if (t === FURNACE_NZ) return FURNACE_LIT_NZ;
  return t;
};
/** 熔炉 → 熄灭态（保持朝向）。 */
export const furnaceUnlitOf = (t: number): number => {
  if (t === FURNACE_LIT) return FURNACE;
  if (t === FURNACE_LIT_PX) return FURNACE_PX;
  if (t === FURNACE_LIT_NX) return FURNACE_NX;
  if (t === FURNACE_LIT_NZ) return FURNACE_NZ;
  return t;
};
/** 熔炉炉口朝外的水平方向（火苗粒子定位；燃烧态沿用熄灭态的朝向）。 */
export function furnaceFrontDir(t: number): [number, number] {
  const u = furnaceUnlitOf(t);
  if (u === FURNACE_PX) return [1, 0];
  if (u === FURNACE_NX) return [-1, 0];
  if (u === FURNACE_NZ) return [0, -1];
  return [0, 1];
}
/** 箱子（任意朝向）。R79 起含陷阱箱子（ext 950-957，同族 4 朝向）。 */
export const isChest = (t: number): boolean => t === CHEST || (t >= CHEST_PX && t <= CHEST_NZ) || isTrappedChest(t);
/** 放置箱子时的朝向 ID：正面（锁扣）朝玩家，即视线水平方向的相反侧。 */
export const chestFacingId = (dx: number, dz: number): number =>
  Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? CHEST_NX : CHEST_PX) : (dz > 0 ? CHEST_NZ : CHEST);
/** 箱子正面朝外的水平方向（供开盖动画决定铰链位置）。
 *  R79：陷阱箱子（ext 950-957）朝向编码在 ID 内：基址 +z，+2 步进 = +x/-x/-z（对齐 CHEST 朝向序）。 */
export function chestFrontDir(t: number): [number, number] {
  if (isTrappedChest(t)) {
    const f = ((t - TRAPPED_CHEST_BASE) >> 1) & 3;
    return f === 0 ? [0, 1] : f === 1 ? [1, 0] : f === 2 ? [-1, 0] : [0, -1];
  }
  if (t === CHEST_PX) return [1, 0];
  if (t === CHEST_NX) return [-1, 0];
  if (t === CHEST_NZ) return [0, -1];
  return [0, 1];
}
/** 床（任意半部、任意朝向）。R82 起含染色床 ext 段（1168-1295）。 */
export const isBed = (t: number): boolean => t === BED || (t >= BED_HEAD && t <= BED_NZ) || isExtBed(t);
/** 床的该格是否为床头（有枕头的一格）。 */
export const bedIsHead = (t: number): boolean =>
  (t >= BED_HEAD && t <= BED_HEAD_NZ) || (isExtBed(t) && ((t - BED_EXT_BASE) & 1) === 1);
/** 床朝向（0=+z 1=+x 2=-z 3=-x，由床脚指向床头）。 */
export function bedFacingOf(t: number): number {
  if (isExtBed(t)) return ((t - BED_EXT_BASE) >> 1) & 3;
  if (t === BED || t === BED_HEAD) return 0;
  if (t === BED_PX || t === BED_HEAD_PX) return 1;
  if (t === BED_NZ || t === BED_HEAD_NZ) return 2;
  return 3; // BED_NX / BED_HEAD_NX
}
/** (朝向, 是否床头) → 方块 ID。color 传 0-15 时返回对应染色床（ext 段），缺省为既有 u8 床（红色）。 */
export function bedOf(facing: number, head: boolean, color = -1): number {
  if (color >= 0) return extBedOf(facing, head, color);
  const f = ((facing % 4) + 4) % 4;
  if (f === 0) return head ? BED_HEAD : BED;
  if (f === 1) return head ? BED_HEAD_PX : BED_PX;
  if (f === 2) return head ? BED_HEAD_NZ : BED_NZ;
  return head ? BED_HEAD_NX : BED_NX;
}
/** 朝向 → 单位方向（床脚指向床头）。 */
export const BED_DIR: ReadonlyArray<readonly [number, number]> = [[0, 1], [1, 0], [0, -1], [-1, 0]];
/** 水平方向 → 最近的床朝向。 */
export const bedFacingFromDir = (dx: number, dz: number): number =>
  Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? 1 : 3) : (dz > 0 ? 0 : 2);
/** 耕地（任意湿度状态）。 */
export const isFarmland = (t: number): boolean => t >= FARMLAND && t <= FARMLAND_M7;
/** 湿度 → 耕地 ID（0=干 … 7=湿）。 */
export const farmlandOf = (moisture: number): number => FARMLAND + moisture;
/** 耕地 ID → 湿度（0-7）。 */
export const moistureOf = (t: number): number => t - FARMLAND;

/* ---- 作物族（kind 用于区分掉落与贴图；小麦/胡萝卜/马铃薯/茎 stage 0-7，7 = 成熟；
 *      甜菜根官方仅 4 个 age：stage 0-3，3 = 成熟——由 cropMaxStageOf 分族钳制）---- */
export const CROP_WHEAT = 0, CROP_CARROT = 1, CROP_POTATO = 2;
export const CROP_BEETROOT = 3, CROP_MELON_STEM = 4, CROP_PUMPKIN_STEM = 5;
export const CROP_MAX_STAGE = 7;
/** 作物族 → 最大生长阶段（官方 Beetroot Seeds：甜菜根仅 4 个生长阶段，其余作物 8 个）。 */
export const cropMaxStageOf = (kind: number): number => (kind === CROP_BEETROOT ? 3 : CROP_MAX_STAGE);
/** 小麦作物（任意生长阶段；成熟阶段沿用既有 WHEAT(28)）。 */
export const isWheatCrop = (t: number): boolean => t === WHEAT || (t >= WHEAT_S0 && t <= WHEAT_S6);
/** 胡萝卜作物（任意生长阶段，成熟 = CARROT_S7）。 */
export const isCarrotCrop = (t: number): boolean => t >= CARROT_S0 && t <= CARROT_S7;
/** 马铃薯作物（任意生长阶段，成熟 = POTATO_S7）。 */
export const isPotatoCrop = (t: number): boolean => t >= POTATO_S0 && t <= POTATO_S7;
/** 甜菜根作物（官方 4 个 age：BEETROOT_S0..S3，成熟 = S3）。 */
export const isBeetrootCrop = (t: number): boolean => t >= BEETROOT_S0 && t <= BEETROOT_S3;
/** 西瓜茎（8 个 age，成熟 = MELON_STEM7；随机刻成熟后在邻格结瓜）。 */
export const isMelonStem = (t: number): boolean => t >= MELON_STEM0 && t <= MELON_STEM7;
/** 南瓜茎（同西瓜茎同构）。 */
export const isPumpkinStem = (t: number): boolean => t >= PUMPKIN_STEM0 && t <= PUMPKIN_STEM7;
/** 任意作物（小麦/胡萝卜/马铃薯/甜菜根/西瓜茎/南瓜茎）。 */
export const isCrop = (t: number): boolean =>
  isWheatCrop(t) || isCarrotCrop(t) || isPotatoCrop(t) || isBeetrootCrop(t) || isMelonStem(t) || isPumpkinStem(t);
/** 作物 ID → 族（CROP_WHEAT/CARROT/POTATO/BEETROOT/MELON_STEM/PUMPKIN_STEM；非作物返回 -1）。 */
export const cropKindOf = (t: number): number =>
  isWheatCrop(t) ? CROP_WHEAT : isCarrotCrop(t) ? CROP_CARROT : isPotatoCrop(t) ? CROP_POTATO :
  isBeetrootCrop(t) ? CROP_BEETROOT : isMelonStem(t) ? CROP_MELON_STEM : isPumpkinStem(t) ? CROP_PUMPKIN_STEM : -1;
/** 作物 ID → 生长阶段（0-7；甜菜根 0-3）。 */
export const cropStageOf = (t: number): number => {
  if (t === WHEAT) return CROP_MAX_STAGE;
  if (isWheatCrop(t)) return t - WHEAT_S0;
  if (isCarrotCrop(t)) return t - CARROT_S0;
  if (isPotatoCrop(t)) return t - POTATO_S0;
  if (isBeetrootCrop(t)) return t - BEETROOT_S0;
  if (isMelonStem(t)) return t - MELON_STEM0;
  if (isPumpkinStem(t)) return t - PUMPKIN_STEM0;
  return -1;
};
/** (族, 阶段) → 作物 ID（阶段按族钳制：甜菜根 ≥3 取成熟 ID，其余 ≥7 取成熟 ID）。 */
export const cropOfStage = (kind: number, stage: number): number => {
  const max = cropMaxStageOf(kind);
  const s = stage >= max ? max : stage < 0 ? 0 : stage;
  if (kind === CROP_CARROT) return CARROT_S0 + s;
  if (kind === CROP_POTATO) return POTATO_S0 + s;
  if (kind === CROP_BEETROOT) return BEETROOT_S0 + s;
  if (kind === CROP_MELON_STEM) return MELON_STEM0 + s;
  if (kind === CROP_PUMPKIN_STEM) return PUMPKIN_STEM0 + s;
  return s >= CROP_MAX_STAGE ? WHEAT : WHEAT_S0 + s;
};
/** 小麦作物 ID → 生长阶段（0-7）。 */
export const wheatStageOf = (t: number): number => t === WHEAT ? CROP_MAX_STAGE : t - WHEAT_S0;
/** 生长阶段 → 小麦作物 ID（阶段 7 = WHEAT）。 */
export const wheatOfStage = (stage: number): number => cropOfStage(CROP_WHEAT, stage);
/** 作物生长点数（官方 CropBlock.getGrowthSpeed）：中心耕地干 1 / 湿 3；周围 8 格耕地各 (干 1 / 湿 3)/4。
 *  因此孤立干耕地 1 点、孤立湿耕地 3 点、9 格全湿 9 点。 */
export function growthPoints(get: (x: number, y: number, z: number) => number, x: number, y: number, z: number): number {
  let f = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const below = get(x + dx, y - 1, z + dz);
    let g = 0;
    if (isFarmland(below)) g = moistureOf(below) > 0 ? 3 : 1;
    if (dx !== 0 || dz !== 0) g /= 4;
    f += g;
  }
  return f;
}
/** 点数 → 每次随机刻的生长概率：1/(floor(25/points)+1)（官方公式：1→1/26、3→1/9、9→1/3）。 */
export const growthChance = (points: number): number => points <= 0 ? 0 : 1 / (Math.floor(25 / points) + 1);

/* ---- wasm 内核 gen 表块 ID 序列：地形基础块 + 火把 + 新增矿石 ---- */
export const GEN_IDS: number[] = Array.from({ length: 37 }, (_, i) => i);
/* 内核索引 37-41 = 火把/金/铜/绿宝石/青金石矿（worldgen.rs 矿石分支）；
 * 索引 42-47 = Day8 世界生成新块：SUGAR_CANE(184)/PUMPKIN(40)/ALLIUM(240)/CORNFLOWER(241)/
 * AZURE_BLUET(242)/OXEYE_DAISY(243)（worldgen.rs 甘蔗/南瓜/染料花分支）。只在尾部追加，
 * 既有索引 0-41 不得变动（kernel.ts / mesher.rs / delta_test.mjs 的 ID 顺序契约）。 */
GEN_IDS.push(TORCH, GOLD_ORE, COPPER_ORE, EMERALD_ORE, LAPIS_ORE,
  SUGAR_CANE, PUMPKIN, ALLIUM, CORNFLOWER, AZURE_BLUET, OXEYE_DAISY, SNOW_LAYER,
  TNT, COBWEB, BREWING_STAND, DOOR_WOOD, DOOR_WOOD_OPEN, DOOR_IRON, DOOR_IRON_OPEN,
  /* 索引 56/57（R9-A）：MELON 此前漏登记 —— worldgen.rs 用 id(48) 取西瓜，而 48 实际是
   * SNOW_LAYER(246)，WASM 路径的丛林西瓜被生成成雪片（JS/WASM 世界生成不一致，本次修复）。
   * 只在尾部追加，既有 0-55 索引不变。 */
  MELON, REDSTONE_ORE);

/* ---- 不透明集合（wasm flags bit0）----
 * = blocks.ts 的 OPAQUE 列表（注意含 WOOL_WHITE/WOOL_BLUE/PUMPKIN，与内核 OPAQUE_SET 一致） */
export const OPAQUE_IDS = [
  GRASS, DIRT, STONE, LOG, LEAVES, SAND, BEDROCK, PLANKS, COBBLE, BRICKS, GLOWSTONE, GRAVEL,
  STONE_BRICKS, SANDSTONE, COAL_ORE, IRON_ORE, DIAMOND_ORE, SNOW, GRASS_SWAMP, GRASS_JUNGLE,
  ICE, CHEST, MOSS_COBBLE, IRON_BLOCK, GOLD_BLOCK, DIAMOND_BLOCK, QUARTZ, OBSIDIAN, BOOKSHELF,
  WOOL_WHITE, WOOL_RED, WOOL_BLUE, PUMPKIN, BED, FURNACE, FURNACE_PX, FURNACE_NX, FURNACE_NZ, LAVA,
  GOLD_ORE, COPPER_ORE, EMERALD_ORE, COPPER_BLOCK, EMERALD_BLOCK,
  CHEST_PX, CHEST_NX, CHEST_NZ, // 箱子朝向（C02）
  FURNACE_LIT, FURNACE_LIT_PX, FURNACE_LIT_NX, FURNACE_LIT_NZ, // 熔炉燃烧态（C02）
  BED_HEAD, BED_HEAD_PX, BED_HEAD_NX, BED_HEAD_NZ, BED_PX, BED_NX, BED_NZ, // 双格床（C02）
  ENCHANTING_TABLE, // 附魔台
  ANVIL, GRINDSTONE, // 附魔闭环（铁砧/砂轮）
  LAPIS_ORE, LAPIS_BLOCK, // 青金石
  REDSTONE_ORE, // 红石矿石（R9-A，整格实心）
  CRAFTING_TABLE, // 工作台（Day4）
  WOOL_ORANGE, WOOL_YELLOW, WOOL_LIME, WOOL_GREEN, WOOL_CYAN, WOOL_LIGHT_BLUE,
  WOOL_PURPLE, WOOL_MAGENTA, WOOL_PINK, WOOL_BROWN, WOOL_BLACK, WOOL_GRAY, WOOL_LIGHT_GRAY, // 羊毛 13 色
  RS_LAMP, RS_LAMP_LIT, // 红石灯（实心；线/火把/拉杆/按钮为非整格）
  NOTE_BLOCK, JUKEBOX, // 音符盒/唱片机（实心）
  ...Array.from({ length: 8 }, (_, i) => FARMLAND + i), // 耕地湿度 0-7（整格实心简化）
  MELON, // 西瓜（Day8 实心方块；甘蔗/甜菜根/茎是十字植物不在此列）
  REDSTONE_BLOCK, // 红石块（D433 整格实心；中继器为非整格薄台）
  TNT, // TNT（Day31 实心爆炸物）
  BREWING_STAND, // 酿造台（Day34 实心方块；几何走 detail 薄件）
  DISPENSER, DROPPER, // 发射器/投掷器（D444 实心；朝向走运行时侧表，贴图对称化，边界见日志）
  HOPPER, // 漏斗（D448 实心整格简化；官方为顶面实心底带漏口，边界见日志）
  OBSERVER, OBSERVER_ON, // 观察者（D453 实心整格；朝向侧表）
  // —— 第0波架构重构：整格 ext 方块回归区块网格主通道（EXT_GRID_IDS 成员；两表必须同步，table_drift 守护）——
  AMETHYST_BLOCK, ANCIENT_DEBRIS_BLOCK, CHERRY_LOG, CHERRY_LEAVES, SLIME_BLOCK, HONEY_BLOCK,
  NETHERRACK, END_STONE, PURPUR, END_STONE_BRICKS,
  POLISHED_BLACKSTONE, BASALT, BLACKSTONE_BRICKS,
  SMOOTH_STONE, SMOOTH_SANDSTONE, CUT_SANDSTONE, CUT_RED_SANDSTONE, CACTUS,
  SOUL_SAND, CRIMSON_NYLIUM, WARPED_NYLIUM, HAY_BLOCK,
  CONDUIT, // 第6波：潮涌核心整格不透明（EXT_GRID 主通道；网格/光照/AO 原生生效）
  ...GEO_CUBE_IDS, // R81 地质本体 33 块（深板岩系/深层矿石/凝灰岩/方解石/红沙系/泥土系/海晶石砖/骨块/蛙明灯/疣块/菌光体/黑石——整格不透明）
  ...R82_GRID_IDS, // R82 整格段 66 块（混凝土/粉末/木材族/珊瑚块/海绵/雕刻南瓜/南瓜灯——整格不透明）
  ...W7_GRID_IDS, // R85 蘑菇柄/红·棕蘑菇块/竹块 4 块（整格不透明）
  // 第14波：铜族整格（氧化铜块 3 + 切制铜 4 + 铜格栅 4 + 铜灯 8）+ 合成器 8
  ...COPPER_GRID_IDS,
  ...CRAFTER_IDS,
  ...SPAWNER_IDS, // 第10波：刷怪笼 5 型（ext 2003-2007，整格不透明；渲染走区块网格主通道）
  ...NETHER_R83_GRID_IDS, // R83：下界整格段（2008-2047 立方体成员；十字植物不在此列）
  ...W15_GRID_IDS, // 第15波：木桶/高炉/切石机/制箭台 + 紫水晶母岩 + 滴水石（整格不透明）
  ENDER_CHEST, // 第12波：末影箱整格不透明（末地烛为十字面植物、紫颂花/折跃门为薄件，不入本表）
  POWDER_SNOW, SUSPICIOUS_SAND, SUSPICIOUS_GRAVEL, // 第16波：细雪/可疑沙/可疑砾整格不透明（火焰为十字面不入本表）
  ...W17_GRID_IDS, // 第17波：营火点燃/熄灭两态整格不透明
  ...W19_GRID_IDS, // R92：树叶六树种/霜冰/试炼刷怪笼两态/宝库两态/凋灵骷髅刷怪笼（整格）
];
export const OPAQUE_SET = new Set(OPAQUE_IDS);

/* ---- 光照参数 ---- */
// 方块光阻挡表：与 blocks.ts `lightBlocks` 语义一致——不透明且不是树叶
// 的方块阻挡方块光；树叶/玻璃/水的额外衰减由 LE 单独表达。
export const LIGHT_BLOCK_IDS = OPAQUE_IDS.filter(t => !isLeavesBlock(t));
// 额外衰减表：水 2 / 树叶族 1（blocks.ts lightExtra）
export const EMISSION_TABLE: Record<number, number> = {
  [GLOWSTONE]: 15,
  [CANDLE]: 3,
  [LAVA]: 15,
  [TORCH]: 14, [TORCH_PX]: 14, [TORCH_NX]: 14, [TORCH_PZ]: 14, [TORCH_NZ]: 14,
  // 燃烧中的熔炉：官方亮度 13（Block light 13）
  [FURNACE_LIT]: 13, [FURNACE_LIT_PX]: 13, [FURNACE_LIT_NX]: 13, [FURNACE_LIT_NZ]: 13,
  // 红石火把：官方亮度 7；点亮红石灯：官方亮度 15（熄灭为 0）
  [RS_TORCH]: 7, [RS_LAMP_LIT]: 15,
  // R81 蛙明灯 ×3 / 菌光体：官方亮度 15（/w/Froglight /w/Shroomlight）
  [FROGLIGHT_OCHRE]: 15, [FROGLIGHT_VERDANT]: 15, [FROGLIGHT_PEARLESCENT]: 15, [SHROOMLIGHT]: 15,
  // R82 南瓜灯：官方亮度 15（/w/Jack_o%27Lantern）
  [JACK_O_LANTERN]: 15,
  // 第6波 潮涌核心：官方亮度 15（激活与否均发光）
  [CONDUIT]: 15,
  [BEACON_BLOCK]: 15, // R92：信标（旁表件；旁表光源通道 seedExtLights 注入，表值供内核/远景兜底）
  // R85 洞穴藤蔓（有发光浆果）：官方亮度 14
  [GLOW_VINE_BERRIES]: 14,
  // R83：哭泣的黑曜石亮度 10 / 灵魂灯笼 10 / 灵魂火 10 / 灵魂火把 10（旁表，表值供内核/远景兜底）
  [CRYING_OBSIDIAN]: 10, [SOUL_LANTERN]: 10, [SOUL_FIRE]: 10,
  [SOUL_TORCH]: 10, [SOUL_TORCH_PX]: 10, [SOUL_TORCH_NX]: 10, [SOUL_TORCH_PZ]: 10, [SOUL_TORCH_NZ]: 10,
  // 岩浆块亮度 3（官方 Magma Block light 3）
  [MAGMA_BLOCK]: 3,
  // 第16波：火焰亮度 15（官方 /w/Fire light 15；数据区主通道参与 wasm 光照 BFS）
  [FIRE_BLOCK]: 15,
  // 第17波：点燃营火亮度 15（熄灭态 1701 不入表 = 0）
  [CAMPFIRE]: 15,
};
// R82 染色蜡烛 ×16：官方亮度 3（同 u8 CANDLE；1139-1154）
for (let i = 0; i < 16; i++) EMISSION_TABLE[CANDLE_DYE_BASE + i] = 3;
// 第13波 红石火把墙面附着：点亮态 7（同站立式；ext 旁表不参与 wasm 光照 BFS，表值供内核/远景兜底）
for (let face = 2; face <= 5; face++) EMISSION_TABLE[rsTorchWallId(face, true)] = 7;
// 第14波 铜灯：点亮态亮度 15（氧化 4 阶段同亮度，官方 Copper Bulb light 15；点亮段 1970-1973）
for (let i = 0; i < 4; i++) EMISSION_TABLE[COPPER_BULB_LIT_BASE + i] = 15;
// R83 重生锚：已充能（1-4）亮度 15（官方 Respawn Anchor light 15；0 充能不发光）
for (let i = 0; i < 4; i++) EMISSION_TABLE[RESPAWN_ANCHOR_LIT_BASE + i] = 15;
// 第12波：末地烛亮度 14（/w/End_Rod）/ 末影箱亮度 7（/w/Ender_Chest）——两方块均在数据区主通道，原生参与光照 BFS
EMISSION_TABLE[END_ROD] = 14;
EMISSION_TABLE[ENDER_CHEST] = 7;

/* ---- wasm 内核 flags 位域 ---- */
// bit0 opaque / bit1 交叉面(植物) / bit2 火把族 / bit3 光源 / bit4 水体 / bit5 玻璃 / bit6 蜡烛
// bit7 非整格红石元件（线/火把/拉杆/按钮：不参与贪心合并，走 emit_special 特判）
export const FLAG_OPAQUE = 1, FLAG_CROSS = 2, FLAG_TORCH = 4, FLAG_LIGHT = 8, FLAG_WATER = 16, FLAG_GLASS = 32, FLAG_CANDLE = 64;
export const FLAG_DETAIL = 128;
export function buildFlags(): Uint32Array {
  const flags = new Uint32Array(KERNEL_ID_COUNT);
  for (let t = 0; t < KERNEL_ID_COUNT; t++) {
    let f = 0;
    if (OPAQUE_SET.has(t)) f |= FLAG_OPAQUE;
    if (t >= TALL_GRASS && t <= POPPY || t === SUGAR_CANE || isCrop(t) || (t >= RS_WIRE && t <= RS_WIRE_END) || t === RS_WIRE_LEGACY || (t >= RS_TORCH && t <= BUTTON_STONE) || t === ITEM_FRAME || t === COBWEB
      || isTripwireHook(t) || isTripwire(t) || isGlowVine(t) || isR83Plant(t) || isEndRod(t) || isFireBlock(t)) f |= FLAG_CROSS; // R85 洞穴藤蔓（数据区十字面，亮度 14）/ R83 下界十字植物 / 第12波末地烛（发光 14，十字面）/ 第16波火焰
    if (t >= TORCH && t <= TORCH_NZ) f |= FLAG_TORCH;
    if (t === GLOWSTONE) f |= FLAG_LIGHT;
    if (t === WATER) f |= FLAG_WATER;
    if (t === GLASS) f |= FLAG_GLASS;
    if (t === CANDLE) f |= FLAG_CANDLE;
    if (isRedstoneDetail(t) || t === SNOW_LAYER || t === BREWING_STAND || isDoor(t)) f |= FLAG_DETAIL;
    flags[t] = f;
  }
  return flags;
}
export const FLAGS: Uint32Array = buildFlags();

/* ---- 内核辅助表（lb / le / em / lc）—— 与 tools/delta_test.mjs 装配逻辑一致 ----
 * 第0波：位宽 256 → KERNEL_ID_COUNT（u16 方块 ID 全域索引；ext 整格块的 OPAQUE/光照语义原生生效）。 */
export const LB = new Uint8Array(KERNEL_ID_COUNT); LIGHT_BLOCK_IDS.forEach(t => (LB[t] = 1));
export const LE = new Uint8Array(KERNEL_ID_COUNT); for (const t of LEAVES_FAMILY) LE[t] = 1; LE[WATER] = 2;
export const EM = new Uint8Array(KERNEL_ID_COUNT); for (const [t, v] of Object.entries(EMISSION_TABLE)) EM[+t] = v;
export const LC = new Float32Array(16); // 光照等级 → 亮度曲线 0.8^(15-l)
for (let i = 0; i < 16; i++) LC[i] = Math.pow(0.8, 15 - i);
