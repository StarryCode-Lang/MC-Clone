/* 纯数据边界类型。此文件不导入 DOM、Three.js 或运行时模块，供存档和 worker
 * 协议逐步收紧类型时复用。运行时仍会对外部数据做完整校验。 */

export interface ItemStack {
  type: number;
  count: number;
  dur?: number;          // 当前剩余耐久（仅工具/盔甲；undefined = 非工具）
  /** 附魔（扁平 [id, level, id, level...]；undefined = 无附魔）。规则见 src/enchants.ts。 */
  ench?: number[];
  /** 第5波官方 Anvil 改名：自定义名（undefined = 未改名）。改名物品与无名/异名物品不再同堆
   *  （enchants.sameItem 比较）；存档经 serializeSlot 第 5 元素落档。 */
  name?: string;
  /** 第5波官方 Anvil 累积惩罚（prior work penalty）：合并/修复/应用书后 = max×2+1，
   *  纯改名不累积、砂轮重置为 0；铁砧花费 += max(左.pw, 右.pw)（enchants.priorWorkCost）。 */
  pw?: number;
  /** D171 官方 Crossbow：弩的已装填弹药类型（1 箭 / 2-4 烟花层级 / 5-20 药水箭）。
   *  跟随「物品实例」（换槽/换手自动跟随）；serializeSlot 不落该字段——存档仍走
   *  既有 [slot, ammo] 记录（D148 编码 1..20），恢复时写回该槽物品实例。 */
  loadedAmmo?: number;
  /** R86 官方皮革盔甲染色：24 位 RGB 自定义色（undefined = 未染色 → 注册表默认色）。
   *  只对四件皮革盔甲有意义；染色后与不同色/未染色盔甲不再同堆（enchants.sameItem），
   *  存档经 serializeSlot 第 5 元素 extras 的第三个值落档（旧 [name,pw] 形状不变）。 */
  tint?: number;
}

export interface FurnaceSave {
  i: ItemStack | null;
  f: ItemStack | null;
  o: ItemStack | null;
  prog: number;
  burn: number;
  burnMax: number;
  /** 待领取的熔炼经验（官方：取出产物时才结算）。随存档持久化（序列化数组第 7 元素，为 0 时省略）。 */
  xp?: number;
}

/** 酿造台状态：3 个瓶位 + 材料 + 燃料（烈焰粉堆）+ 剩余燃料次数 + 当前酿造进度（秒）。 */
export interface BrewSave {
  b: Array<ItemStack | null>;
  i: ItemStack | null;
  f: ItemStack | null;
  uses: number;
  prog: number;
}

export interface EntityLike {
  type: string;
  pos: { x: number; y: number; z: number };
  yaw: number;
  health: number;
  dying?: unknown;
  home?: { x: number; z: number } | null;
  /** 羊：已剪毛（无毛外观、不再掉羊毛；吃草后恢复） */
  sheared?: boolean;
  /** 幼崽（体型 0.5 倍、不掉落、不参与繁殖） */
  baby?: boolean;
}

export interface EntitySave {
  type: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  health: number;
  home?: { x: number; z: number };
  sheared?: boolean;
  baby?: boolean;
}

/** 物品格快照：0 = 空；长度 2 = [type,count]；3 = +dur；4 = +dur(可为 null) + 附魔扁平数组；
 *  5 = +extras [name, pw, tint?]（第5波：仅「有自定义名或有累积惩罚」时出现；R86 追加可选的
 *  第三个值 tint = 皮革盔甲染色 24 位 RGB。旧档的 [name,pw] 两值形状与 2/3/4 长度完全不变）。 */
export type SerializedSlot =
  | 0
  | [type: number, count: number]
  | [type: number, count: number, dur: number]
  | [type: number, count: number, dur: number | null, ench: number[]]
  | [type: number, count: number, dur: number | null, ench: number[] | null, extras: [name: string, pw: number] | [name: string, pw: number, tint: number]];
export type SerializedFurnace = [SerializedSlot, SerializedSlot, SerializedSlot, number, number, number, number?];
/** 酿造台快照：[瓶0, 瓶1, 瓶2, 材料, 燃料, 剩余燃料次数, 进度秒]。 */
export type SerializedBrew = [SerializedSlot, SerializedSlot, SerializedSlot, SerializedSlot, SerializedSlot, number, number];
/** 发射器/投掷器快照（D444）：[朝向 0-5（+x/-x/+y/-y/+z/-z）, 9 个内容槽]。 */
export type SerializedDispenser = [number, SerializedSlot, SerializedSlot, SerializedSlot, SerializedSlot, SerializedSlot, SerializedSlot, SerializedSlot, SerializedSlot, SerializedSlot];
/** 第14波：合成器 [朝向, 9 格库存, 输出缓冲]（输出缓冲为官方「合成完成后推出的产物堆」近似）。 */
export type SerializedCrafter = [number, SerializedSlot, SerializedSlot, SerializedSlot, SerializedSlot, SerializedSlot, SerializedSlot, SerializedSlot, SerializedSlot, SerializedSlot, SerializedSlot];
/** 状态效果快照：[id, amplifier, 剩余秒]。吸收点数不单独存——重载按等级恢复满额（官方存 AbsorptionAmount，此处简化）。 */
export type SerializedEffect = [id: string, amp: number, seconds: number];
/** 实体快照。长度语义：6 = 基础；7 = 基础 + flags；8 = 基础 + 村民 home；9 = 基础 + home + flags；
 *  10 = 9 形状末尾追加 color（0..15，羊 16 色；仅 color ≠ 0 的实体使用，缺省 = 白色）；
 *  11/14 = 老式项圈色尾项（R41）；13 = 拴绳桩（+3 坐标）；15/18 = R86 扩展行
 *  （9 元素基础行 + 6 数字：马生命、马速×100、马跳×1000、马铠物品、flags2、项圈色；带拴绳桩时 18）。
 *  17/20 = R90 命名行（15 列扩展行 + color + 行尾 name；20 为扩展行 + 拴绳桩 3 + color + name）。
 *  flags2 bit0 = 已装鞍；bit1-3 = 羊驼强度-1；bit4-7 = 地毯色序；bit8 = 有地毯；
 *  bit9-15 = 驯化 temper；bit16-22 = 驯化阈值。
 *  flags bit0 = 羊已剪毛（sheared），bit1 = 幼崽（baby），bit13 = 有名字（name）。旧档只有 6 / 8，
 *  7/9/10 是新增且不与旧格式冲突。 */
export type SerializedEntity =
  | [type: string, x: number, y: number, z: number, yaw: number, health: number]
  | [type: string, x: number, y: number, z: number, yaw: number, health: number, flags: number]
  | [type: string, x: number, y: number, z: number, yaw: number, health: number, homeX: number, homeZ: number]
  | [type: string, x: number, y: number, z: number, yaw: number, health: number, homeX: number, homeZ: number, flags: number]
  | [type: string, x: number, y: number, z: number, yaw: number, health: number, homeX: number, homeZ: number, flags: number, color: number]
  | [type: string, x: number, y: number, z: number, yaw: number, health: number, homeX: number, homeZ: number, flags: number, color: number, ...tail: Array<number | string>];
/** 流体流动层级快照：[x, y, z, level 1..MAX_SPREAD]。源方块（无流动记录）不入表。 */
export type SerializedFluidCell = [x: number, y: number, z: number, level: number];

export interface PlayerSave {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  health: number;
  hunger: number;
  /** 饱和度（ver 2 可选字段；缺省 = 旧档，按原版初始值 5 处理，且不超过饥饿值） */
  saturation?: number;
  /** 累计经验点（ver 2 可选字段；缺省 = 旧档，按 0 处理）。等级由累计点数按官方公式反解。 */
  xp?: number;
  /** 第17波疲劳值（可选字段；缺省 = 旧档，按 0 处理；每 4 点折 1 点饥饿）。 */
  exhaustion?: number;
  air: number;
}

export interface SaveData {
  /** ver 4（D433）：物品 ID 段迁到 500-583；旧档在读入时由 savedata.migrateSaveData 重映射。 */
  ver: 1 | 2 | 3 | 4;
  seed: number;
  worldStyle?: string;
  savedAt?: number;
  player: PlayerSave;
  inv: SerializedSlot[];
  /** 背包主区 27 格（可选字段：旧档缺省 = 全空；长度 ≤ 27，索引 0..26 与快捷栏分离）。 */
  bp?: SerializedSlot[];
  /** 装备槽（ver 2 可选字段：头/胸/腿/脚 4 格；缺省 = 旧档，全部为空） */
  armor?: SerializedSlot[];
  sel?: number;
  creative?: boolean;
  /** 难度（0 和平 / 1 简单 / 2 普通 / 3 困难；可选字段，旧档缺省 = 普通）。 */
  difficulty?: number;
  dayTime?: number;
  weather?: string;
  respawn?: { x: number; y: number; z: number } | null;
  edits?: Record<string, number[]>;
  chests?: Record<string, SerializedSlot[]>;
  furnaces?: Record<string, SerializedFurnace>;
  /** 第17波营火烹饪槽（可选；键 'x,y,z' → [type, 已烹饪秒数, ...]。旧档缺省 = 无记录）。 */
  campfires?: Record<string, number[]>;
  /** 酿造台状态（ver 3 可选；键 'x,y,z' → 快照。旧档缺省 = 无记录）。 */
  brews?: Record<string, SerializedBrew>;
  /** 发射器/投掷器（D444 可选；键 'x,y,z' → [朝向, 9 槽]。旧档缺省 = 无记录）。 */
  dispensers?: Record<string, SerializedDispenser>;
  /** 漏斗（D448 可选；键 'x,y,z' → [朝向, 5 槽]；复用发射器元组形状）。旧档缺省 = 无记录。 */
  hoppers?: Record<string, SerializedDispenser>;
  /** 合成器（第14波可选；键 'x,y,z' → [朝向, 9 格库存, 输出缓冲]。旧档缺省 = 无记录）。 */
  crafters?: Record<string, SerializedCrafter>;
  /** 观察者朝向（D453 可选；[[x,y,z,face], ...]，face 0-5 = 输出方向）。旧档缺省 = 无。 */
  observers?: number[][];
  /** 展示框内容物（ver 3 可选；键 'x,y,z' → 物品 ID。旧档缺省 = 全空）。 */
  frames?: Record<string, number>;
  /** 展示框内物品旋转档（可选；键 'x,y,z' → 0..7。旧档缺省 = 全部 0 档）。 */
  frameRot?: Record<string, number>;
  /** 第15波 告示牌/悬挂牌（可选；键 'x,y,z' → [站立朝向 0..3, 文字行 ≤4×15 字符]）。
   *  墙面/悬挂牌朝向在方块 ID 内；站立牌朝向存此记录。旧档缺省 = 无记录。 */
  signs?: Record<string, [number, string[]]>;
  /** 画（ver 3 可选；[[x,y,z,f,w,h,motif], ...]，f=墙面朝向 0..3。旧档缺省 = 无画）。 */
  paintings?: number[][];
  /** 空拴绳桩（ver 3 可选；[[x,y,z], ...]。「拴着生物」的桩已在实体快照长度 13 中）。 */
  leashKnots?: Array<[number, number, number]>;
  /** 距上次睡眠的秒数（ver 3 可选；幻翼失眠计时，连续 3 游戏日未睡开始生成）。 */
  rest?: number;
  /** 地图标记（ver 3 可选；世界坐标 + 可选名字。旧档缺省 = 无标记）。 */
  markers?: Array<{ x: number; z: number; name?: string }>;
  /** /sethome 家点（ver 3 可选；旧档缺省 = 未设置）。 */
  home?: { x: number; y: number; z: number } | null;
  /** 游戏规则（ver 3 可选；旧档缺省 = 默认值）。 */
  rules?: { keepInventory?: boolean; doDaylightCycle?: boolean; doMobSpawning?: boolean };
  /** 弩的已装填状态（ver 3 可选；[槽位 0..8, 弹药 1 箭 / 2 烟花火箭]。旧档缺省 = 未装填）。 */
  crossbow?: [number, number];
  /** 已解锁成就 id 列表（ver 3 可选；旧档缺省 = 全空）。 */
  achv?: string[];
  /** 统计计数（ver 3 可选；旧档缺省 = 全零）。 */
  stats?: Record<string, number>;
  /** 村民交易经验（ver 3 可选；[[交易种子, 经验], ...]，等级由经验反解。旧档缺省 = 全零）。 */
  tradeXp?: Array<[number, number]>;
  /** R9-G 交易状态（可选；当日剩余次数 + 需求浮动 + 补货日。旧档缺省 = 满次数 + 零需求）。 */
  tradeState?: { day: number; uses: Array<[string, number]>; demand: Array<[string, number]> };
  /** 第18波 袭击状态（可选；村庄中心/等级/波次/阶段/倒计时。旧档缺省 = 无袭击）。 */
  raidState?: { cx: number; cz: number; level: number; wave: number; phase: 'fighting' | 'between'; t: number };
  /** 第18波 村民声望与八卦（可选；[[交易种子, [trading, major+, minor+, minor-, major-]], ...]）。 */
  gossip?: Array<[number, number[]]>;
  /** R8-A D224 已合成配方产物 id 列表（ver 3 可选；配方书 ✓ 角标。旧档缺省 = 全空）。 */
  crafted?: number[];
  entities?: SerializedEntity[];
  /** 流动层级（ver 2 可选字段；缺省 = 旧档，重载后全部按源处理） */
  fluid?: SerializedFluidCell[];
  /** 活动状态效果（ver 2 可选字段；缺省 = 旧档，重载后效果清空） */
  effects?: SerializedEffect[];
  cursorStack?: SerializedSlot | null;
  /** 界面暂存物品溢出（ver 3 可选；铁砧/砂轮等多格界面开着时崩溃兜底：
   *  cursorStack 之外的多余暂存格，读档时按光标规则掉在玩家脚下） */
  heldOverflow?: SerializedSlot[];
}

export interface WorldContext {
  seed: number;
  fantasy: boolean;
  generationVersion: number;
  sea: number;
  height: number;
}

export type WorkerRequest =
  | { type: 'init'; seed: number; sea: number; fantasy: boolean }
  | { type: 'gen'; rid: number; cx: number; cz: number }
  | { type: 'mesh' | 'light'; rid: number; id: number; cx: number; cz: number; vers: number[]; my: number[]; data: (ArrayBuffer | null)[]; light: (ArrayBuffer | null)[]; ytop?: number };

/** computeTops 的最小输入，主线程 Chunk 与 worker 生成结果共用。
 *  第0波：方块数据 u16（区块存储扩位），topType/botType 同步 u16（ext 整格块 ID 可 >255）。 */
export interface TopSummary {
  data: Uint16Array | null;
  maxY: number;
  tops: Int16Array | null;
  topType: Uint16Array | null;
  bots: Int16Array | null;
  botType: Uint16Array | null;
}

/** 主线程与 worker 共用的 WASM 视图/调用边界。内部 ABI 细节留在 kernel.ts。
 *  第0波：data/gen/rdata 为 u16 方块数据视图；light/rsky/rblk 仍为 u8（4+4 位打包）。 */
export interface VoxelKernel {
  seed: number;
  sea: number;
  maxEmit: number;
  offs: { O_GEN: number };
  data: Uint16Array<ArrayBufferLike>;
  light: Uint8Array<ArrayBufferLike>;
  rdata: Uint16Array<ArrayBufferLike>;
  rsky: Uint8Array<ArrayBufferLike>;
  rblk: Uint8Array<ArrayBufferLike>;
  gen: Uint16Array<ArrayBufferLike>;
  oPos: Float32Array;
  oShade: Float32Array;
  oSkyl: Float32Array;
  oBlockl: Float32Array;
  oUv: Float32Array;
  oInd: Uint32Array;
  wPos: Float32Array;
  wShade: Float32Array;
  wSkyl: Float32Array;
  wBlockl: Float32Array;
  wUv: Float32Array;
  wInd: Uint32Array;
  counts: Int32Array;
  emit: Uint8Array<ArrayBufferLike>;
  emitF32: Float32Array;
  ensureViews(): void;
  heightAt(x: number, z: number): number;
  biomeAt(x: number, z: number): number;
  treeAt(x: number, z: number): number;
  genTerrain(cx: number, cz: number): Uint16Array;
  relight(cx: number, cz: number, hmax: number): number;
  deltaLight(cx: number, cz: number, hmax: number, wx: number, wy: number, wz: number): number;
  meshChunk(cx: number, cz: number, ytop: number, my: number[], ll: number[]): number;
}

/** 自动化入口使用的最小调试面；实现模块不再通过 `window.GAME: any` 暴露。 */
export type DebugFn = (...args: never[]) => unknown;
export interface GameDebugSurface {
  player: object;
  keys: Record<string, boolean>;
  slots: Array<ItemStack | null>;
  selIdx: number;
  getBlock: DebugFn;
  setBlock: DebugFn;
  heightAt: DebugFn;
  chunkCount: () => number;
  breakBlock: DebugFn;
  tryPlace: DebugFn;
  selectSlot: DebugFn;
  addItem: DebugFn;
  totalItems: () => number;
  raycast: DebugFn;
  camDir: DebugFn;
  camera: object;
  setCreative: DebugFn;
  openInventory: DebugFn;
  closeInventory: DebugFn;
  showToast: DebugFn;
  getLightRaw: DebugFn;
  getFurnace: DebugFn;
  updateFurnaces: DebugFn;
  updateFluid: DebugFn;
  serializeMobs: DebugFn;
  restoreMobs: DebugFn;
  readonly creative: boolean;
  readonly flying: boolean;
  readonly dayTime: number;
  /** R9 自动化：执行一条命令（/fill 等实测用）；批量会话由 beginBatch/endBatch 包住。 */
  command?: (cmd: string) => { ok: boolean; msg?: string };
  beginBatch?: () => void;
  endBatch?: () => void;
}
