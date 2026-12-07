/* R30 村民工作站（Villager Workstations）——独立数据模块，无 DOM/Three.js/游戏状态依赖。
 *
 * 集成方式（主线程后续挂接，本文件不改任何现有代码）：
 *  - STATION_COMPOSTER/LOOM/CARTOGRAPHY/SMOKER = 629-632 → blocktables.ts（ext 段 613-659 空闲：
 *    ANCIENT_DEBRIS_BLOCK=612 之后、红石 V 段 660 之前，号段无冲突，见 blocktables.ts 号段注释）
 *  - STATION_BLOCK_DEFS 4 条 → blocks.ts BLOCKS 表（SMITHING_TABLE / ANCIENT_DEBRIS_BLOCK 条目之后）
 *  - blocktables.ts EXT_SOLID 追加 629-632（工作站为实心方块，碰撞/支撑语义同锻造台）
 *  - STATION_RECIPES 4 条 → crafting.ts RECIPES 数组（逐条换成 shaped(pattern, key, out, n) 调用）
 *  - EXTRA_TRADES → trading_rules.ts pickTrades 输出合并（条目为完整 Trade，自带 level，面板按 level 锁定）
 *  - claimWorkstation → entities.ts 村民 AI（scan 注入 getBlock；occupied 为 "x,y,z" key 集）
 *
 * 官方依据（minecraft.wiki，2026-11 任务口径）：
 *   /w/Composter /w/Loom /w/Cartography_Table /w/Smoker —— 工作站方块决定村民职业；
 *   第18波补齐到 12 个工位（13 职业中皮匠无炼药锅），讲台 8 态归 librarian。
 *   村民每天在工作站补货 2 次（trading_rules 已按世界日补满近似）。
 *
 * 边界记录：
 *  - 第18波起村民职业由认领的工作站决定（entities 写入 m.prof）；无工作站时仍按 tradeSeed 确定性推导。
 *  - tiles 为现有图集索引近似（任务口径）：堆肥桶 9/15、织布机 9/36、制图台 9/185、烟熏炉 10/91；
 *    图集索引上界 187（ANCIENT_DEBRIS_BLOCK 实测使用）。主线程挂接后可换更贴近的 tile。
 *  - EXTRA_TRADES 只收录 ITEMS 注册表内物品（LANTERN=609 是方块不在 ITEMS，交易面板按 isItem 渲染）；
 *    librarian 的指南针/时钟已由 D184 收进 EXPERT_TRADES.librarian，此处不重复。
 *  - 指南针/时钟常量（IT_COMPASS/IT_CLOCK）与曲奇（IT_COOKIE）、墨囊（IT_INK_SAC）、兔子皮
 *    （IT_RABBIT_HIDE）均在 blocks.ts ITEMS 注册表（契约第 5 组逐条断言）。
 */
import {
  FURNACE, IT_COMPASS, IT_COOKIE, IT_COPPER_INGOT, IT_EMERALD, IT_INK_SAC, IT_PAPER, IT_RABBIT_HIDE,
  IT_STRING, LOG, PLANKS,
} from '../blocks';
import {
  BARREL, BLAST_FURNACE, STONECUTTER, FLETCHING_TABLE, LECTERN_BASE, LECTERN_END,
  GRINDSTONE, SMITHING_TABLE, BREWING_STAND,
  STATION_COMPOSTER, STATION_LOOM, STATION_CARTOGRAPHY, STATION_SMOKER,
} from '../blocktables';
import type { Trade } from '../rules/trading_rules';

/* —— 第18波：工作站 → 职业全表（官方 13 职业中的 12 个工位；炼药锅未注册 → 皮匠无工作站，边界）——
 * 官方 /w/Villager#Professions：农民堆肥桶、渔夫木桶、牧羊人织布机、制图师制图台、图书管理员讲台、
 * 牧师酿造台、盔甲匠高炉、武器匠砂轮、工具匠锻造台、石匠切石机、屠夫烟熏炉、制箭师制箭台。
 * 讲台有 8 个状态（4 朝向 × 书态），用区间判定；其余为单 ID。 */
export const WORKSTATIONS: Record<number, string> = {
  [STATION_COMPOSTER]: 'farmer',
  [STATION_LOOM]: 'shepherd',
  [STATION_CARTOGRAPHY]: 'cartographer',
  [STATION_SMOKER]: 'butcher',
  [BARREL]: 'fisherman',
  [BLAST_FURNACE]: 'armorer',
  [STONECUTTER]: 'mason',
  [FLETCHING_TABLE]: 'fletcher',
  [GRINDSTONE]: 'weaponsmith',
  [SMITHING_TABLE]: 'toolsmith',
  [BREWING_STAND]: 'cleric',
};

/** 工作站方块 ID 集（讲台的全部 8 个状态展开；契约断言）。 */
export const STATION_BLOCKS: readonly number[] = [
  STATION_COMPOSTER, STATION_LOOM, STATION_CARTOGRAPHY, STATION_SMOKER,
  BARREL, BLAST_FURNACE, STONECUTTER, FLETCHING_TABLE, GRINDSTONE, SMITHING_TABLE, BREWING_STAND,
  ...Array.from({ length: LECTERN_END - LECTERN_BASE + 1 }, (_, i) => LECTERN_BASE + i),
];

/** 工作站方块定义（BLOCKS 表条目镜像；tiles 复用现有图集索引，drop 为自身，hard 2.5）。
 *  主线程挂接：blocks.ts 的 BLOCKS[SMITHING_TABLE] 条目之后逐条 `BLOCKS[d.id] = { ...d.def };`。 */
export const STATION_BLOCK_DEFS: Array<{ id: number; def: { name: string; en: string; tiles: number[]; drop: number; hard: number } }> = [
  { id: STATION_COMPOSTER,   def: { name: '堆肥桶', en: 'Composter',         tiles: [9, 9, 15, 15, 9, 9],    drop: STATION_COMPOSTER,   hard: 2.5 } },
  { id: STATION_LOOM,        def: { name: '织布机', en: 'Loom',              tiles: [9, 9, 36, 36, 9, 9],    drop: STATION_LOOM,        hard: 2.5 } },
  { id: STATION_CARTOGRAPHY, def: { name: '制图台', en: 'Cartography Table', tiles: [9, 9, 185, 185, 9, 9],  drop: STATION_CARTOGRAPHY, hard: 2.5 } },
  { id: STATION_SMOKER,      def: { name: '烟熏炉', en: 'Smoker',            tiles: [10, 10, 91, 91, 10, 10], drop: STATION_SMOKER,     hard: 2.5 } },
];

/** 工作站合成配方（crafting.ts shaped() 的数据镜像；主线程挂接为 shaped(pattern, key, out, n) 调用）。
 *  官方近似（minecraft.wiki 各方块词条）：
 *   - 堆肥桶 = 8 木板环形（官方 7 木台阶 U 形、空顶开口；任务口径取闭合环 ['PPP','P P','PPP'] = 8）；
 *   - 织布机 = 2 线 + 4 木板（官方同量，2 宽 3 行图案）；
 *   - 制图台 = 4 木板 + 1 铜 + 1 纸（任务口径 1 纸 + 2 铜 + 4 木板的 2 行近似：板/纸足额，铜 1）；
 *   - 烟熏炉 = 4 原木 + 1 熔炉（官方同形：云杉木 → 任意原木，项目原木只有 LOG）。 */
export const STATION_RECIPES: Array<{ kind: 'shaped'; pattern: string[]; key: Record<string, number>; out: number; n: number }> = [
  { kind: 'shaped', pattern: ['P P', 'P P', 'PPP'], key: { P: PLANKS }, out: STATION_COMPOSTER, n: 1 }, // 官方 U 形近似（上两行留空格，与箱子 pattern 区分）
  { kind: 'shaped', pattern: ['SS', 'PP', 'PP'], key: { S: IT_STRING, P: PLANKS }, out: STATION_LOOM, n: 1 },
  { kind: 'shaped', pattern: ['PCP', 'DPP'], key: { P: PLANKS, C: IT_COPPER_INGOT, D: IT_PAPER }, out: STATION_CARTOGRAPHY, n: 1 },
  { kind: 'shaped', pattern: ['L L', 'LFL'], key: { L: LOG, F: FURNACE }, out: STATION_SMOKER, n: 1 },
];

/** 认领结果。pos 为任务规格的补充字段：主线程需要它把工作站坐标写入 occupied（key = "x,y,z"）。 */
export interface StationClaim {
  stationId: number;
  prof: string;
  pos: { x: number; y: number; z: number };
}

/** 扫描半径（官方村民认领范围近似：水平 ±6、竖直 ±3，闭区间）。 */
const R_X = 6, R_Y = 3, R_Z = 6;

/** 坐标 → occupied/Map key（与项目其它坐标 key 约定一致）。 */
const keyOf = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** 在 pos 周围 ±6×±3×±6 扫描第一个未被认领的工作站方块。
 *  scan 由调用方注入（entities.ts 传 getBlock；返回方块 ID，AIR=0），本函数不访问游戏状态。
 *  扫描顺序：dy(-R_Y..R_Y) → dz(-R_Z..R_Z) → dx(-R_X..R_X)，首个「ID ∈ STATION_BLOCKS 且未占用」的返回。
 *  occupied 为已占工作站坐标 key 集（"x,y,z"）；找到后由调用方把返回的 pos key 加入。 */
export function claimWorkstation(
  pos: { x: number; y: number; z: number },
  occupied: Set<string>,
  scan: (cx: number, cy: number, cz: number) => number,
): StationClaim | null {
  for (let dy = -R_Y; dy <= R_Y; dy++) {
    for (let dz = -R_Z; dz <= R_Z; dz++) {
      for (let dx = -R_X; dx <= R_X; dx++) {
        const x = pos.x + dx, y = pos.y + dy, z = pos.z + dz;
        const id = scan(x, y, z);
        const prof = professionOfStation(id);
        if (prof === null) continue;
        const k = keyOf(x, y, z);
        if (occupied.has(k)) continue;
        return { stationId: id, prof, pos: { x, y, z } };
      }
    }
  }
  return null;
}

/** 工作站方块 → 职业（非工作站返回 null；讲台状态区间 → librarian）。 */
export function professionOfStation(blockId: number): string | null {
  if (blockId >= LECTERN_BASE && blockId <= LECTERN_END) return 'librarian';
  const prof = WORKSTATIONS[blockId];
  return prof === undefined ? null : prof;
}

/** 交易补全（先前边界条目按职业归位；完整 Trade 结构，主线程合并进 pickTrades 输出）。
 *  只收录 ITEMS 注册表内物品（方块不在 ITEMS，交易面板 isItem 约束，见文件头边界）；
 *  条目自带 level/ xp / maxUses，合并后由面板按 level 锁定，与 TIERED_TRADES 现有条目无重复（契约断言）。 */
export const EXTRA_TRADES: Record<string, Trade[]> = {
  // 官方 Farmer Journeyman 卖曲奇（trading_rules JOURNEYMAN_TRADES 头注记录的未收录边界）
  farmer: [
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_COOKIE, count: 8 }, maxUses: 12, kind: 'buy', level: 2, xp: 10 },
  ],
  // 官方 Cartographer 学徒级收购指南针（该职业学徒级原为空；指南针右键指向家点，出售有玩家价值）
  cartographer: [
    { give: { type: IT_COMPASS, count: 1 }, want: { type: IT_EMERALD, count: 7 }, maxUses: 12, kind: 'sell', level: 1, xp: 10 },
  ],
  // 任务口径补墨囊（墨囊 → 黑染料闭环的补给侧；官方由流浪商人出售，本项目按职业归位到 cleric）
  cleric: [
    { give: { type: IT_EMERALD, count: 1 }, want: { type: IT_INK_SAC, count: 2 }, maxUses: 12, kind: 'buy', level: 1, xp: 5 },
  ],
  // 兔子皮回收（官方 leatherworker 收购皮革系原料的近似；4 皮 → 1 绿宝石）
  leatherworker: [
    { give: { type: IT_RABBIT_HIDE, count: 4 }, want: { type: IT_EMERALD, count: 1 }, maxUses: 16, kind: 'sell', level: 1, xp: 10 },
  ],
};
