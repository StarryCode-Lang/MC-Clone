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
/* ---- R20（D588）：锻造台 + 末地传送门框架（ext 段）---- */
export const SMITHING_TABLE = 610, END_PORTAL_FRAME = 611;
export const ANCIENT_DEBRIS_BLOCK = 612; // R29：远古残骸矿石（ext 段；掉落 IT_ANCIENT_DEBRIS）
/* ---- R30：村民工作站（ext 段 629-632）---- */
export const STATION_COMPOSTER = 629, STATION_LOOM = 630, STATION_CARTOGRAPHY = 631, STATION_SMOKER = 632;
export const BEACON_BLOCK = 637; // R35：信标方块（ext 段；镜像 wonder_r35_beacon.ts）
export const isStation = (t: number): boolean => t >= STATION_COMPOSTER && t <= STATION_SMOKER;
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
export const isBanner = (t: number): boolean => t === BANNER_RED || t === BANNER_BLUE || t === BANNER_WHITE;
export const isStainedPane = (t: number): boolean =>
  t === RED_STAINED_PANE || t === BLUE_STAINED_PANE || t === YELLOW_STAINED_PANE || t === GREEN_STAINED_PANE
  || t === MAGENTA_STAINED_PANE || t === LIME_STAINED_PANE || t === PINK_STAINED_PANE
  || t === GRAY_STAINED_PANE || t === LIGHT_GRAY_STAINED_PANE || t === BROWN_STAINED_PANE; // R61 扩 6 新色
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
/** R59 楼梯四族（888/891/894/897）+ R61 染色陶瓦楼梯五色（900/903/906/909/912）+ R73 石材楼梯三族（930/933/936）+ R77 瓷砖（939）/ 海晶石（942）。 */
export const isStairBlock = (t: number): boolean =>
  t === STAIRS_STONE_BRICKS || t === STAIRS_SANDSTONE || t === STAIRS_BRICKS || t === STAIRS_QUARTZ
  || STAIRS_TERRACOTTA_IDS.includes(t)
  || t === STAIRS_ANDESITE || t === STAIRS_DIORITE || t === STAIRS_GRANITE
  || t === STAIRS_TILE || t === STAIRS_PRISMARINE;
/** R59 台阶四族（889/892/895/898）+ R61 染色陶瓦台阶五色（901/904/907/910/913）+ R73 石材台阶三族（931/934/937）+ R77 瓷砖（940）/ 海晶石（943）——半格顶面（EXT_TOP_HEIGHTS 0.5）。 */
export const isSlabBlock = (t: number): boolean =>
  t === SLAB_STONE_BRICKS || t === SLAB_SANDSTONE || t === SLAB_BRICKS || t === SLAB_QUARTZ
  || SLAB_TERRACOTTA_IDS.includes(t)
  || t === SLAB_ANDESITE || t === SLAB_DIORITE || t === SLAB_GRANITE
  || t === SLAB_TILE || t === SLAB_PRISMARINE;
/** R59 墙四族（890/893/896/899）+ R61 染色陶瓦墙五色（902/905/908/911/914）+ R73 石材墙三族（932/935/938）+ R77 瓷砖（941）/ 海晶石（944）——整格实心。 */
export const isWallBlock = (t: number): boolean =>
  t === WALL_STONE_BRICKS || t === WALL_SANDSTONE || t === WALL_BRICKS || t === WALL_QUARTZ
  || WALL_TERRACOTTA_IDS.includes(t)
  || t === WALL_ANDESITE || t === WALL_DIORITE || t === WALL_GRANITE
  || t === WALL_TILE || t === WALL_PRISMARINE;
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
export const DECO_SHAPE_IDS: readonly number[] = [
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
/** R78 下界群系地表整格实心 3 块（EXT_SOLID 展开 + blockGeoFor 分派 + 契约遍历共用）。 */
export const NETHER2_SOLID_IDS: readonly number[] = [SOUL_SAND, CRIMSON_NYLIUM, WARPED_NYLIUM];
/** R78 下界群系整格立方判别（redstone_ext 出盒分派用）。 */
export const isNether2Cube = (t: number): boolean => NETHER2_SOLID_IDS.includes(t);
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
  ...FAMILY_SOLID_IDS]); // 玻璃板/铁栏杆为薄片不碰撞（边界）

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
]);
/** 任意轨道（铁轨/充能铁轨/探测铁轨，含通断与形状）。 */
export const isRailFamily = (t: number): boolean => t >= 590 && t <= 603;
export const isRail = (t: number): boolean => t >= RAIL_X && t <= RAIL_SW;
export const isPrail = (t: number): boolean => t >= PRAIL_X_OFF && t <= PRAIL_Z_ON;
export const isDrail = (t: number): boolean => t >= DRAIL_X_OFF && t <= DRAIL_Z_ON;
export const prailOn = (t: number): boolean => t === PRAIL_X_ON || t === PRAIL_Z_ON;
export const drailOn = (t: number): boolean => t === DRAIL_X_ON || t === DRAIL_Z_ON;
/** 轨道轴向（0 = x 轴 / 1 = z 轴；弯轨无轴向，返回 -1）。 */
export const railAxisOf = (t: number): number =>
  isRail(t) ? (t === RAIL_X ? 0 : t === RAIL_Z ? 1 : -1)
    : isPrail(t) ? (t === PRAIL_X_OFF || t === PRAIL_X_ON ? 0 : 1)
      : isDrail(t) ? (t === DRAIL_X_OFF || t === DRAIL_X_ON ? 0 : 1) : -1;
export const isDispenser = (t: number): boolean => t === DISPENSER;
export const isDropper = (t: number): boolean => t === DROPPER;
/** 漏斗（D448）：5 格 + 朝向侧表；上方容器/掉落物 → 自身 → 朝向容器输出；供能锁定。 */
export const isHopper = (t: number): boolean => t === HOPPER;

/** 红石线。 */
export const isRedstoneWire = (t: number): boolean => (t >= RS_WIRE && t <= RS_WIRE_END) || t === RS_WIRE_LEGACY;
/** 红石线 → 指定强度的方块 ID（旧 221 一并归一化到 151 段）。 */
export const wireOfLevel = (t: number, level: number): number =>
  RS_WIRE + Math.max(0, Math.min(15, level | 0));
/** 红石火把（亮/灭）。 */
export const isRedstoneTorch = (t: number): boolean => t === RS_TORCH || t === RS_TORCH_OFF;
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
/** 任意红石元件（含灯与铁门）：红石网络重算的遍历范围。 */
export const isRedstonePart = (t: number): boolean => isRedstoneDetail(t) || isRedstoneLamp(t) || isIronDoor(t) || t === REDSTONE_BLOCK || isTripwireHook(t) || isObserver(t) || isDrail(t)
  || isDaylightSensor(t) || isTargetBlock(t) || isPiston(t) || isPlate(t);
/** 元件自身的强充能等级（0 = 不是电源）。红石火把 15、拉杆开 15、按钮按下 15、红石块 15、
 *  激活态压力板 15（R41 修复：压力板此前不在电源表也不在网络遍历范围，踩踏切换与供电整体缺失）、
 *  激活态绊线钩 15（官方：钩与依附方块强充能，本项目无强/弱充能区分，边界见日志）。
 *  红石 V（D613）：有输出的阳光探测器 15、被命中的目标方块 15（模拟强度由运行时表另给）。
 *  R57：拉杆/按钮的墙面/天花板附着变体开态同样为电源 15（基础 ID 开态沿用既有条目）。 */
export const rsSourcePower = (t: number): number =>
  t === RS_TORCH || t === LEVER_ON || t === BUTTON_WOOD_ON || t === BUTTON_STONE_ON || t === REDSTONE_BLOCK || tripwireHookOn(t) || t === OBSERVER_ON || drailOn(t)
    || t === PLATE_WOOD_ON || t === PLATE_STONE_ON
    || t === DAYLIGHT_SENSOR_ON || t === DAYLIGHT_SENSOR_INV_ON || t === TARGET_BLOCK_ON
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
  t === FURNACE || (t >= FURNACE_PX && t <= FURNACE_NZ) || isLitFurnace(t) || isSmoker(t);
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
/** 箱子（任意朝向）。 */
export const isChest = (t: number): boolean => t === CHEST || (t >= CHEST_PX && t <= CHEST_NZ);
/** 放置箱子时的朝向 ID：正面（锁扣）朝玩家，即视线水平方向的相反侧。 */
export const chestFacingId = (dx: number, dz: number): number =>
  Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? CHEST_NX : CHEST_PX) : (dz > 0 ? CHEST_NZ : CHEST);
/** 箱子正面朝外的水平方向（供开盖动画决定铰链位置）。 */
export function chestFrontDir(t: number): [number, number] {
  if (t === CHEST_PX) return [1, 0];
  if (t === CHEST_NX) return [-1, 0];
  if (t === CHEST_NZ) return [0, -1];
  return [0, 1];
}
/** 床（任意半部、任意朝向）。 */
export const isBed = (t: number): boolean => t === BED || (t >= BED_HEAD && t <= BED_NZ);
/** 床的该格是否为床头（有枕头的一格）。 */
export const bedIsHead = (t: number): boolean => t >= BED_HEAD && t <= BED_HEAD_NZ;
/** 床朝向（0=+z 1=+x 2=-z 3=-x，由床脚指向床头）。 */
export function bedFacingOf(t: number): number {
  if (t === BED || t === BED_HEAD) return 0;
  if (t === BED_PX || t === BED_HEAD_PX) return 1;
  if (t === BED_NZ || t === BED_HEAD_NZ) return 2;
  return 3; // BED_NX / BED_HEAD_NX
}
/** (朝向, 是否床头) → 方块 ID。 */
export function bedOf(facing: number, head: boolean): number {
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
];
export const OPAQUE_SET = new Set(OPAQUE_IDS);

/* ---- 光照参数 ---- */
// 方块光阻挡表：与 blocks.ts `lightBlocks` 语义一致——不透明且不是树叶
// 的方块阻挡方块光；树叶/玻璃/水的额外衰减由 LE 单独表达。
export const LIGHT_BLOCK_IDS = OPAQUE_IDS.filter(t => t !== LEAVES);
// 额外衰减表：水 2 / 树叶 1（blocks.ts lightExtra）
export const LIGHT_EXTRA_ID = LEAVES; // le[6]=1
export const EMISSION_TABLE: Record<number, number> = {
  [GLOWSTONE]: 15,
  [CANDLE]: 3,
  [LAVA]: 15,
  [TORCH]: 14, [TORCH_PX]: 14, [TORCH_NX]: 14, [TORCH_PZ]: 14, [TORCH_NZ]: 14,
  // 燃烧中的熔炉：官方亮度 13（Block light 13）
  [FURNACE_LIT]: 13, [FURNACE_LIT_PX]: 13, [FURNACE_LIT_NX]: 13, [FURNACE_LIT_NZ]: 13,
  // 红石火把：官方亮度 7；点亮红石灯：官方亮度 15（熄灭为 0）
  [RS_TORCH]: 7, [RS_LAMP_LIT]: 15,
};

/* ---- wasm 内核 flags 位域 ---- */
// bit0 opaque / bit1 交叉面(植物) / bit2 火把族 / bit3 光源 / bit4 水体 / bit5 玻璃 / bit6 蜡烛
// bit7 非整格红石元件（线/火把/拉杆/按钮：不参与贪心合并，走 emit_special 特判）
export const FLAG_OPAQUE = 1, FLAG_CROSS = 2, FLAG_TORCH = 4, FLAG_LIGHT = 8, FLAG_WATER = 16, FLAG_GLASS = 32, FLAG_CANDLE = 64;
export const FLAG_DETAIL = 128;
export function buildFlags(): Uint32Array {
  const flags = new Uint32Array(256);
  for (let t = 0; t < 256; t++) {
    let f = 0;
    if (OPAQUE_SET.has(t)) f |= FLAG_OPAQUE;
    if (t >= TALL_GRASS && t <= POPPY || t === SUGAR_CANE || isCrop(t) || (t >= RS_WIRE && t <= RS_WIRE_END) || t === RS_WIRE_LEGACY || (t >= RS_TORCH && t <= BUTTON_STONE) || t === ITEM_FRAME || t === COBWEB
      || isTripwireHook(t) || isTripwire(t)) f |= FLAG_CROSS;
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

/* ---- 内核辅助表（lb / le / em / lc）—— 与 tools/delta_test.mjs 装配逻辑一致 ---- */
export const LB = new Uint8Array(256); LIGHT_BLOCK_IDS.forEach(t => (LB[t] = 1));
export const LE = new Uint8Array(256); LE[LIGHT_EXTRA_ID] = 1; LE[WATER] = 2;
export const EM = new Uint8Array(256); for (const [t, v] of Object.entries(EMISSION_TABLE)) EM[+t] = v;
export const LC = new Float32Array(16); // 光照等级 → 亮度曲线 0.8^(15-l)
for (let i = 0; i < 16; i++) LC[i] = Math.pow(0.8, 15 - i);
