import { SEED_STORAGE_KEY, WORLDGEN_VERSION, NETHER_WORLD, END_WORLD, WORLD_FAMILY, worldFamily, type WorldFamily } from './config';
/* 我的世界 — 网页版
 * 存档系统：IndexedDB（库名 mc-saves，store slots，键 = 存档名，默认 "default"）
 * 持久化：玩家状态（位置/朝向/血量/饥饿/氧气/物品栏/创造标记/重生点）+ 昼夜时间 + 天气
 *          + 全部区块玩家编辑（chunkEdits）+ 箱子内容物 + 熔炉状态（含待领经验）+ 实体快照
 *          + 流体流动层级 + 状态效果 + 世界种子（保证区块再生一致）
 * 写入策略：每 30s 定时保存 + pagehide / visibilitychange(hidden) 兜底；
 *          setBlock 等高频事件只置脏标记（savedata.markSaveDirty），绝不每帧序列化。
 * 版本：ver 4（D433）—— 物品 ID 段迁移：100-183 的 84 个 IT_* 常量整体后移到 500-583，
 *       把 102-183 让给红石 II 等新方块；旧档的物品栏/装备/光标/溢出/箱子/熔炉/酿造台/
 *       展示框/弩弹药由 migrateSaveData 重映射（偏移 +400）。
 *       ver 3（2026-10-26）—— 方块 ID 重编号（附魔台 102→255、铁砧 253、砂轮 254、
 *       青金石 251/252，让位给物品 ID 空间）：旧档 edits 由 migrateSaveData 重映射；
 *       新增 heldOverflow（多格界面崩溃时 cursorStack 之外的暂存物品，读档掉在脚下）。
 *       ver 2（2026-09）—— 新增 furnaces / entities 字段；
 *       ver 1 → 2 迁移：旧档两字段缺省 → 熔炉全部为空、实体按世界规则重新生成（无需数据变换）；
 *       实体条目为可选扩展：村民追加 [homeX, homeZ]（长度 8，无 home 仍为长度 6）——
 *       纯可选字段、解析向后兼容，因此 SAVE_VER 保持 2 不递增。
 *       流体流动层级同为 ver 2 可选字段（fluid：[[x,y,z,level], ...]）——缺省 = 旧档，
 *       重载后此前的流动格按源处理（不干涸），与旧行为一致，因此 SAVE_VER 保持 2。
 *       饱和度同为 ver 2 可选字段（player.saturation）——缺省 = 旧档，按原版初始值 5 处理并夹到饥饿值以内。
 */
import { SEED, FANTASY_WORLD, _setCreative, _setDayTime, _setRestT, creative, dayTime, restT, gameRules } from './config';
import { chunkEdits } from './world';
import { player, respawnPos, setRespawnPos } from './player';
import { slots, selIdx, backpack, BACKPACK_SLOTS, refreshStorageUI } from './inventory';
import { armorSlots, setArmorSlots } from './armor';
import { maxStackFor, durabilityFor } from './blocks';
import { weather, weatherTarget, wCur, _setWeather, _setWeatherT } from './weather';
import { clearSaveDirty, deserializeEdits, deserializeSlots, markSaveDirty, migrateSaveData, saveDirty, saveRevision, serializeEdits, serializeSlot, serializeSlots, validateSaveData } from './savedata';
import { deserializeFluidFlow, serializeFluidFlow } from './fluid';
import type { SaveData, SerializedEffect, SerializedEntity, SerializedSlot, ItemStack } from './types';
import { hashNumberArray, hashStructure, revisionStillCurrent, saveContentFingerprint, writeIndexedBatch } from './storage/save_transaction';
import { saveStats } from './storage/save_stats';
import {
  SAVE_SEGMENT_FORMAT, assembleSave, backupPrefix, editChunkKey, editShardKey, groupEditsByShard,
  manifestKey, segKey, slotPrefix, splitSave,
  type EditChunkRecord, type EditShardManifest, type SaveManifest, type SegmentPayload, type SegmentRecord,
} from './storage/save_segments';
import { createSaveBackup, parseSaveBackup, familyOfStyle, WORLD_SLOTS, type BackupWorld, type SaveBackup, type WorldSlot } from './storage/save_backup';
import { setXpTotal, xpTotal } from './experience';
import { difficulty as currentDifficulty, setDifficulty, DIFF_PEACEFUL } from './mobrules';
import { clearHostileMobs } from './entities';

const SAVE_VER = 4;
const SLOT_NAME = END_WORLD ? 'end-v1' : NETHER_WORLD ? 'nether-v1' : FANTASY_WORLD ? 'default' : 'natural-v1';
const SLOT_KEYS: Record<WorldSlot, string> = { fantasy: 'default', natural: 'natural-v1', nether: 'nether-v1', end: 'end-v1' };
const AUTOSAVE_MS = 30000;

/** 把 `fantasy-v41` 这类存档风格串拆成「家族 + 生成版本」。 */
function styleFamilyVersion(style: string): { family: string; version: number } | null {
  const m = /^(natural|fantasy|nether|end)-v(\d+)$/.exec(style);
  return m ? { family: m[1], version: Number(m[2]) } : null;
}

function compatibleWorldStyle(d: Pick<SaveData, 'worldStyle'> | null | undefined) {
  if (!d || d.worldStyle === undefined) return true; // ver 1 legacy saves
  const expected = END_WORLD ? `end-v${WORLDGEN_VERSION}` : NETHER_WORLD ? `nether-v${WORLDGEN_VERSION}` : FANTASY_WORLD ? `fantasy-v${WORLDGEN_VERSION}` : 'natural-v1';
  if (d.worldStyle === expected || (FANTASY_WORLD && d.worldStyle === 'fantasy')) return true;
  /* 同家族旧版本必须放行，否则每次 WORLDGEN_VERSION 升级都会把旧档判成"不兼容"、
   * 在继续游戏里直接消失（等于旧档不可用，违反存档兼容要求）。
   * 安全性依据：存档只保存玩家侧状态（edits / 物品栏 / 实体快照 / 流体），地形与结构
   * 全部由 seed + 当前版本重新生成，所以接纳 fantasy-v40 不会把旧几何带回来；
   * 下一步写档就会把它升到当前版本。跨家族（下界档在自然页面打开）与未来版本
   * （比当前代码更新的档，可能是回滚后打开）仍然拒绝，避免读到不认识的格式。 */
  const got = styleFamilyVersion(d.worldStyle);
  const want = styleFamilyVersion(expected);
  if (got && want && got.family === want.family && got.version <= want.version) return true;
  return false;
}

let db: IDBDatabase | null = null;
let ready = false;
let gameStarted = false; // 只有真正开始游玩后才允许写档（防止打开页面不动就覆盖旧档）
let saveInFlight = false;
/* 存档代号：clearSave（清档/换世界）时递增。在飞写入捕获代号，
 * 若写入期间代号变了，说明期间发生了清档 → 该写入的结果已过期（残留 manifest 会让
 * 新世界 hasSave() 仍为 true），落定后必须把刚写的记录再删一次。 */
let saveEpoch = 0;
let pendingCursorDrops: Array<{ type: number, count: number }> = [];
export function takePendingCursorDrops() { const out = pendingCursorDrops; pendingCursorDrops = []; return out; }

export type SaveResult = 'saved' | 'unchanged' | 'clean' | 'busy' | 'unavailable' | 'failed';

/* —— IndexedDB 就绪（失败静默降级：游戏照常运行，只是不存档）——
 * `__mcSaveReady` 是给测试的**就绪信号**：`__mcSaveStats` 在模块加载时就存在，
 * 探针若以它为准会在 initSave 完成前开库 —— 存档层此时 db=null，loadGame 返回 null，
 * 整组存档用例假失败（实测：与 4 个 autotest 分片并发时 12 项失败、单独跑全绿）。
 * 语义：true = 库已就绪可读写；false = 明确降级；undefined = 还没结束。 */
export function initSave(): Promise<boolean> {
  const mark = (state: boolean) => { try { (globalThis as Record<string, unknown>).__mcSaveReady = state; } catch { /* 忽略 */ } };
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') { mark(false); resolve(false); return; }
    try {
      const req = indexedDB.open('mc-saves', 2);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('slots')) d.createObjectStore('slots');
        if (!d.objectStoreNames.contains('backups')) d.createObjectStore('backups'); // Day28 备份轮转
      };
      req.onsuccess = () => {
        db = req.result;
        ready = true;
        // 生命周期兜底：关闭/隐藏时立即落盘
        if (typeof document !== 'undefined') {
          document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveGame(true); });
        }
        if (typeof window !== 'undefined') {
          window.addEventListener('pagehide', () => saveGame(true));
          window.addEventListener('beforeunload', () => saveGame(true));
        }
        setInterval(() => { if (gameStarted) saveGame(); }, AUTOSAVE_MS);
        mark(true);
        resolve(true);
      };
      req.onerror = () => { mark(false); resolve(false); };
      setTimeout(() => { if (!ready) { mark(false); resolve(false); } }, 2000);
    } catch (e) { mark(false); resolve(false); }
  });
}

/* —— 种子持久化：存档时同步写入 localStorage，刷新后区块再生一致 —— */
function persistSeed() { try { localStorage.setItem(SEED_STORAGE_KEY, String(SEED)); } catch (e) { /* 忽略 */ } }

/* —— 收集当前游戏状态为可序列化对象 —— */
export function buildSave(): SaveData {
  const chests = {};
  try {
    // 箱子内容物（chest.ts 提供，避免循环导入：经全局钩子注册）
    const ser = globalThis.__chestSerializer;
    if (ser) Object.assign(chests, ser());
  } catch (e) { /* 忽略 */ }
  let furnaces = {};
  try {
    // 熔炉状态（furnace.ts 提供，同样经全局钩子注册）
    const ser = globalThis.__furnaceSerializer;
    if (ser) furnaces = ser();
  } catch (e) { /* 忽略 */ }
  let campfires = {};
  try {
    // 第17波：营火烹饪槽（campfire.ts 全局钩子；空表落档省略字段）
    const ser = globalThis.__campfireSerializer;
    if (ser) campfires = ser();
  } catch (e) { /* 忽略 */ }
  let brews = {};
  try {
    // 酿造台状态（brew.ts 提供，同型全局钩子；D62）
    const ser = globalThis.__brewSerializer;
    if (ser) brews = ser();
  } catch (e) { /* 忽略 */ }
  let dispensers: Record<string, unknown> = {};
  try {
    // 发射器/投掷器（dispenser.ts 提供，同型全局钩子；D444）
    const ser = globalThis.__dispenserSerializer;
    if (ser) dispensers = ser();
  } catch (e) { /* 忽略 */ }
  let hoppers: Record<string, unknown> = {};
  try {
    // 漏斗（hopper.ts 提供，同型全局钩子；D448）
    const ser = globalThis.__hopperSerializer;
    if (ser) hoppers = ser();
  } catch (e) { /* 忽略 */ }
  let crafters: Record<string, unknown> = {};
  try {
    // 合成器（crafter.ts 提供，同型全局钩子；第14波）
    const ser = globalThis.__crafterSerializer;
    if (ser) crafters = ser();
  } catch (e) { /* 忽略 */ }
  let observers: number[][] | undefined;
  try {
    // 观察者朝向（observer.ts 提供，同型全局钩子；D453）
    const ser = globalThis.__observerSerializer;
    if (ser) observers = ser();
  } catch (e) { /* 忽略 */ }
  let frames: Record<string, number> = {};
  try {
    // 展示框内容物（frames.ts 提供，同型全局钩子；Day16）
    const ser = globalThis.__frameSerializer;
    if (ser) frames = ser();
  } catch (e) { /* 忽略 */ }
  let frameRot: Record<string, number> = {};
  try {
    // 展示框旋转档（frames.ts 提供，同型全局钩子；R9-D）
    const ser = globalThis.__frameRotSerializer;
    if (ser) frameRot = ser();
  } catch (e) { /* 忽略 */ }
  let signs: SaveData['signs'];
  try {
    // 第15波：告示牌文字 + 站立朝向（signs.ts 全局钩子；空表 → 落档省略字段）
    const ser = globalThis.__signSerializer;
    if (ser) signs = ser();
  } catch (e) { /* 忽略 */ }
  let paintings: SaveData['paintings'];
  try {
    // 画（painting.ts 提供，同型全局钩子；空表返回 undefined → 落档省略字段）
    const ser = globalThis.__paintingSerializer;
    if (ser) paintings = ser();
  } catch (e) { /* 忽略 */ }
  let leashKnots: SaveData['leashKnots'];
  try {
    // 空拴绳桩（entities.ts 提供；被拴生物的桩已随实体快照长度 13 落档）
    const ser = globalThis.__leashSerializer;
    if (ser) leashKnots = ser();
  } catch (e) { /* 忽略 */ }
  let markers: SaveData['markers'];
  try {
    // 地图标记（map.ts 提供，同型全局钩子；空表返回 undefined → 落档省略字段）
    const ser = globalThis.__mapMarkerSerializer;
    if (ser) markers = ser();
  } catch (e) { /* 忽略 */ }
  let home: SaveData['home'];
  try {
    // /sethome 家点（commands.ts 提供；未设置返回 undefined → 落档省略字段）
    const ser = globalThis.__homeSerializer;
    const h = ser?.();
    if (h) home = { x: h[0], y: h[1], z: h[2] };
  } catch (e) { /* 忽略 */ }
  let crossbow: SaveData['crossbow'];
  let crafted: SaveData['crafted']; // R8-A D224
  try {
    // 弩的已装填状态（interaction.ts 提供；未装填返回 undefined）
    const ser = globalThis.__crossbowSerializer;
    if (ser) crossbow = ser();
  } catch (e) { /* 忽略 */ }
  let statBlock: Record<string, number> = {};
  try {
    // 统计（D41，stats.ts 全局钩子）
    const ser = globalThis.__statsSerializer;
    if (ser) statBlock = ser();
  } catch (e) { /* 忽略 */ }
  let tradeXp: SaveData['tradeXp'];
  let tradeState: SaveData['tradeState'];
  try {
    // 村民交易经验（trading.ts 全局钩子；空表返回 undefined → 落档省略字段）
    const cser = (globalThis as Record<string, unknown>).__craftedSerializer as (() => number[] | undefined) | undefined; // R8-A D224（无记录时省略字段）
    if (cser) crafted = cser() as number[] | undefined;
    const ser = globalThis.__tradeXpSerializer;
    if (ser) tradeXp = ser();
    // R9-G D269 交易状态（uses/demand/补货日；trading.ts 全局钩子，空会话省略字段）
    const tser = globalThis.__tradeStateSerializer;
    if (tser) tradeState = tser();
  } catch (e) { /* 忽略 */ }
  let achv: string[] = [];
  try {
    // 已解锁成就（achievements.ts 提供，同型全局钩子；Day17）
    const ser = globalThis.__achvSerializer;
    if (ser) achv = ser();
  } catch (e) { /* 忽略 */ }
  let raidState: SaveData['raidState'];
  let gossip: SaveData['gossip'];
  try {
    // 第18波：袭击状态 + 村民声望（raid.ts / gossip.ts 全局钩子；空会话省略字段）
    const rser = (globalThis as Record<string, unknown>).__raidStateSerializer as (() => SaveData['raidState'] | undefined) | undefined;
    if (rser) raidState = rser();
    const gser = (globalThis as Record<string, unknown>).__gossipSerializer as (() => SaveData['gossip'] | undefined) | undefined;
    if (gser) gossip = gser();
  } catch (e) { /* 忽略 */ }
  let entities: SerializedEntity[] = [];
  try {
    // 实体快照（entities.ts 提供：类型/位置/朝向/血量，上限 64 只取最近）
    const ser = globalThis.__mobSerializer;
    if (ser) entities = ser();
  } catch (e) { /* 忽略 */ }
  let effects: SerializedEffect[] = [];
  try {
    // 状态效果（effects.ts 提供，同样经全局钩子注册）
    const ser = globalThis.__effectsSerializer;
    if (ser) effects = ser();
  } catch (e) { /* 忽略 */ }
  let cursorStack: SerializedSlot | null = null;
  const overflow: SerializedSlot[] = [];
  try {
    const hooks = globalThis.__containerCursorSerializers;
    if (Array.isArray(hooks)) for (const hook of hooks) {
      const s = hook();
      // 用统一槽位编码：光标上的工具/盔甲要保留耐久与附魔（旧实现只存 type/count，读档后满耐久且掉附魔）
      if (!s) continue;
      const ser = serializeSlot(s);
      if (!cursorStack) cursorStack = ser;   // 第一件沿用光标槽语义（读档合并进物品栏）
      else if (overflow.length < 8) overflow.push(ser); // 铁砧/砂轮等多格界面的其余暂存格
    }
  } catch (e) { /* 忽略 */ }
  return {
    ver: SAVE_VER,
    seed: SEED,
    worldStyle: END_WORLD ? `end-v${WORLDGEN_VERSION}` : NETHER_WORLD ? `nether-v${WORLDGEN_VERSION}` : FANTASY_WORLD ? `fantasy-v${WORLDGEN_VERSION}` : 'natural-v1',
    savedAt: Date.now(),
    player: {
      x: player.pos.x, y: player.pos.y, z: player.pos.z,
      yaw: player.yaw, pitch: player.pitch,
      health: player.health, hunger: player.hunger, saturation: player.saturation, exhaustion: player.exhaustion, air: player.air,
      xp: xpTotal,
    },
    inv: serializeSlots(slots),
    bp: serializeSlots(backpack),
    armor: serializeSlots(armorSlots),
    sel: selIdx,
    creative,
    difficulty: currentDifficulty,
    dayTime,
    weather,
    respawn: respawnPos ? { x: respawnPos.x, y: respawnPos.y, z: respawnPos.z } : null,
    edits: serializeEdits(chunkEdits),
    chests,
    furnaces,
    campfires,
    brews,
    dispensers: dispensers as SaveData['dispensers'],
    hoppers: hoppers as SaveData['hoppers'],
    crafters: crafters as SaveData['crafters'],
    observers,
    frames,
    frameRot,
    signs,
    paintings,
    leashKnots,
    rest: restT,
    markers,
    home,
    // 游戏规则（D103）：/gamerule 改动随存档持久化
    rules: { keepInventory: gameRules.keepInventory, doDaylightCycle: gameRules.doDaylightCycle },
    crossbow,
    crafted,
    stats: statBlock,
    tradeXp,
    tradeState,
    raidState,
    gossip,
    achv,
    entities,
    fluid: serializeFluidFlow(),
    effects,
    cursorStack,
    heldOverflow: overflow.length ? overflow : undefined,
  };
}

/* ============================================================
 * 分段落盘（增量落盘）
 *
 * 旧路径：整份 SaveData → 一条 IndexedDB 记录（slots 槽），备份轮转再把同一份完整数据
 *         写进 backups 的 3 个滚动槽之一 → 每次存档 2 次全量写。
 * 新路径（见 save_segments.ts 的格式说明）：
 *   - 固定段（meta / player / blocks / world）各一条记录；
 *   - 区块编辑表按 32 个分片拆分，每个区块一条记录 + 每个分片一条清单；
 *   - 每次存档只写「内容变了」的段/区块 + 对应清单（段级指纹比对），其余一律跳过；
 *   - 同一次存档的所有 put 在**同一个事务**里 → 要么整体提交、要么整体回滚，
 *     不会出现「段数据新、清单旧」的半新半旧状态。
 * 兼容：读不到分段清单时回退旧版「单条大记录」，旧备份记录同样保留读兼容。
 * ============================================================ */

/** 分段状态的内存镜像（与磁盘上的清单一致）——用于「这段变了才写」。 */
interface SegmentState {
  segs: Record<string, string>;                 // 固定段 id → 指纹
  shards: Map<number, Record<string, string>>;  // 分片号 → { chunkKey → 指纹 }
}
const emptySegmentState = (): SegmentState => ({ segs: {}, shards: new Map() });
/** 当前世界主槽在磁盘上的分段状态。 */
let mainState: SegmentState = emptySegmentState();
/** 最近一次读档读到的分段状态（applySaveData 时并入 mainState → 下次存档只写变化的段）。 */
let loadedState: SegmentState = emptySegmentState();
/** 事务内读一条记录（失败/不存在 → undefined）。 */
function reqGet<T>(store: IDBObjectStore, key: IDBValidKey): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => resolve(undefined);
    } catch { resolve(undefined); }
  });
}

/** 读一个前缀下的分段存档（总清单 + 固定段 + 分片清单 + 区块记录）。
 *  清单缺失或指纹不符（数据损坏）→ 返回 null（调用方回退旧版单条大记录）。
 *  固定段 / 分片清单 / 区块记录都用 **getAll + 键范围**一次性取回（比逐条 get / 游标逐条
 *  continue 少一个数量级的往返 —— 世界越大差别越明显）。 */
interface SegmentedRead {
  manifest: SaveManifest;
  segs: Record<string, SegmentPayload>;
  shards: Map<number, Record<string, string>>;
  edits: Record<string, number[]>;
  /** 清单未引用的孤儿记录键（上次覆盖/异常中断残留），供调用方在同一清理事务里删除。 */
  orphans: string[];
}
/** 事务内按前缀范围一次性取回全部记录（getAll + 键范围：
 *  比逐条 get / 游标逐条 continue 少一个数量级的往返 —— 世界越大差别越明显）。 */
function readPrefixRange<T>(store: IDBObjectStore, prefix: string, sub: string): Promise<T[]> {
  return new Promise((resolve) => {
    try {
      const range = IDBKeyRange.bound(prefix + sub, prefix + sub + '\uffff');
      const req = store.getAll(range);
      req.onsuccess = () => resolve((req.result || []) as T[]);
      req.onerror = () => resolve([]);
    } catch { resolve([]); }
  });
}

/** 事务内按前缀范围取回全部键（清档 / 覆盖写清理孤儿记录用；不依赖清单可读）。 */
function readPrefixKeys(store: IDBObjectStore, prefix: string, sub: string): Promise<IDBValidKey[]> {
  return new Promise((resolve) => {
    try {
      const range = IDBKeyRange.bound(prefix + sub, prefix + sub + '\uffff');
      const req = store.getAllKeys(range);
      req.onsuccess = () => resolve((req.result || []) as IDBValidKey[]);
      req.onerror = () => resolve([]);
    } catch { resolve([]); }
  });
}
/** 分段读结果的三态：ok=完整读到；missing=无清单（全新档）；corrupt=清单存在但指纹不符（损坏）。
 *  区分 missing 与 corrupt 是 P0 修复的前提：损坏时不能再回退到「已删除的旧版单条记录」
 *  （那条记录在首次分段写入成功后就被删了 → 回退必然读不到 → 整档静默消失）。 */
type SegmentedReadResult =
  | { status: 'ok'; read: SegmentedRead }
  | { status: 'missing' }
  | { status: 'corrupt' };

async function readSegmented(prefix: string, storeName: string): Promise<SegmentedReadResult> {
  const database = db;
  if (!database) return { status: 'missing' };
  let store: IDBObjectStore;
  try { store = database.transaction(storeName, 'readonly').objectStore(storeName); } catch { return { status: 'missing' }; }
  const manifest = await reqGet<SaveManifest>(store, manifestKey(prefix));
  if (!manifest || manifest.v !== SAVE_SEGMENT_FORMAT || !manifest.segs || !manifest.shards) return { status: 'missing' };
  const orphans: string[] = [];
  // 固定段：清单引用的记录指纹不符 = 损坏；清单未引用的旧记录 = 孤儿（跳过并收集）。
  const segRecs = await readPrefixRange<SegmentRecord>(store, prefix, ':seg:');
  const segs: Record<string, SegmentPayload> = {};
  for (const rec of segRecs) {
    if (!rec || !rec.seg) { orphans.push(segKey(prefix, '')); continue; }
    if (!(rec.seg in manifest.segs)) { orphans.push(segKey(prefix, rec.seg)); continue; }
    if (rec.fp !== manifest.segs[rec.seg]) return { status: 'corrupt' }; // 被引用的段指纹不符 = 损坏
    segs[rec.seg] = rec.data;
  }
  for (const id of Object.keys(manifest.segs)) if (!(id in segs)) return { status: 'corrupt' };
  // 编辑分片清单
  const shardRecs = await readPrefixRange<EditShardManifest>(store, prefix, ':em:');
  const shards = new Map<number, Record<string, string>>();
  for (const rec of shardRecs) {
    if (!rec) continue;
    if (!(String(rec.shard) in manifest.shards)) { orphans.push(editShardKey(prefix, rec.shard)); continue; }
    if (rec.fp !== manifest.shards[String(rec.shard)]) return { status: 'corrupt' };
    shards.set(rec.shard, rec.segs);
  }
  for (const id of Object.keys(manifest.shards)) if (!shards.has(Number(id))) return { status: 'corrupt' };
  // 区块编辑记录
  const chunkRecs = await readPrefixRange<EditChunkRecord>(store, prefix, ':ec:');
  const edits: Record<string, number[]> = {};
  for (const rec of chunkRecs) {
    if (!rec) continue;
    const fp = shards.get(rec.shard)?.[rec.key];
    if (fp === undefined) { orphans.push(editChunkKey(prefix, rec.shard, rec.key)); continue; } // 孤儿区块记录
    if (rec.fp !== fp) return { status: 'corrupt' }; // 被引用的区块记录指纹不符 = 损坏
    edits[rec.key] = rec.data;
  }
  for (const [shard, map] of shards) {
    for (const key of Object.keys(map)) if (!(key in edits)) return { status: 'corrupt' }; // 清单里有、记录缺 = 损坏
  }
  return { status: 'ok', read: { manifest, segs, shards, edits, orphans } };
}

/** 一次存档的写入计划：哪些记录要写、哪些要删、清单长什么样。 */
interface SavePlan {
  dirty: boolean;
  puts: Array<{ key: string; value: unknown }>;
  deletes: string[];
  segFps: Record<string, string>;
  shardFps: Record<string, string>;
  shardManifests: Map<number, Record<string, string>>;
  /** 切分结果（备份轮转复用，避免二次切分）。 */
  segPayloads: Record<string, SegmentPayload>;
  edits: Record<string, number[]>;
  writtenSegs: string[];
  writtenChunks: string[];
  skippedSegs: number;
  skippedChunks: number;
}

/** 比对当前存档内容与磁盘状态，算出「这次要写什么」。 */
function planSegments(data: SaveData, state: SegmentState, prefix: string): SavePlan {
  const { segs, edits } = splitSave(data);
  // 固定段指纹
  const segFps: Record<string, string> = {};
  for (const id of Object.keys(segs)) segFps[id] = saveContentFingerprint(segs[id]);
  // 编辑表：按分片归组 + 逐区块指纹
  const grouped = groupEditsByShard(edits);
  const chunkFps = new Map<string, string>();
  for (const key of Object.keys(edits)) chunkFps.set(key, hashNumberArray(edits[key]));
  const puts: Array<{ key: string; value: unknown }> = [];
  const deletes: string[] = [];
  const writtenSegs: string[] = [];
  const writtenChunks: string[] = [];
  let skippedSegs = 0, skippedChunks = 0;
  for (const id of Object.keys(segFps)) {
    if (state.segs[id] === segFps[id]) { skippedSegs++; continue; } // 未变 → 跳过
    writtenSegs.push(id);
    puts.push({ key: segKey(prefix, id), value: { v: SAVE_SEGMENT_FORMAT, seg: id, fp: segFps[id], data: segs[id] } });
  }
  const shardManifests = new Map<number, Record<string, string>>();
  const shardFps: Record<string, string> = {};
  for (const [shard, bucket] of grouped) {
    const old = state.shards.get(shard) || {};
    const next: Record<string, string> = {};
    let dirty = false;
    for (const key of Object.keys(bucket)) {
      const fp = chunkFps.get(key) as string;
      next[key] = fp;
      if (old[key] === fp) { skippedChunks++; continue; }
      dirty = true;
      writtenChunks.push(key);
      puts.push({ key: editChunkKey(prefix, shard, key), value: { v: SAVE_SEGMENT_FORMAT, shard, key, fp, data: bucket[key] } });
    }
    for (const key of Object.keys(old)) {
      if (!(key in next)) { dirty = true; deletes.push(editChunkKey(prefix, shard, key)); } // 区块编辑被清掉
    }
    shardManifests.set(shard, next);
    shardFps[String(shard)] = hashStructure(next);
    if (dirty) puts.push({ key: editShardKey(prefix, shard), value: { v: SAVE_SEGMENT_FORMAT, shard, fp: shardFps[String(shard)], segs: next } });
  }
  // 分片整体消失（该片所有区块都没了）→ 删掉它的清单记录与该片全部区块记录，
  // 否则旧 `:ec:` 记录成为孤儿：下次读档按清单指纹比对时会把整份分段存档判成损坏。
  for (const shard of state.shards.keys()) {
    if (!grouped.has(shard)) {
      const oldMap = state.shards.get(shard);
      if (oldMap) for (const key of Object.keys(oldMap)) deletes.push(editChunkKey(prefix, shard, key));
      deletes.push(editShardKey(prefix, shard));
    }
  }
  return {
    dirty: writtenSegs.length > 0 || writtenChunks.length > 0 || deletes.length > 0,
    puts, deletes, segFps, shardFps, shardManifests, segPayloads: segs, edits,
    writtenSegs, writtenChunks, skippedSegs, skippedChunks,
  };
}

/** 全量写一份存档（分段格式）：所有段 + 所有区块 + 所有清单，一个事务。 */
async function writeFullSegmented(database: IDBDatabase, slot: string, data: SaveData): Promise<{ ok: boolean; state: SegmentState }> {
  const prefix = slotPrefix(slot);
  const { segs, edits } = splitSave(data);
  const segFps: Record<string, string> = {};
  for (const id of Object.keys(segs)) segFps[id] = saveContentFingerprint(segs[id]);
  const grouped = groupEditsByShard(edits);
  const shardManifests = new Map<number, Record<string, string>>();
  const shardFps: Record<string, string> = {};
  const puts: Array<{ key: string; value: unknown }> = [];
  for (const [shard, bucket] of grouped) {
    const next: Record<string, string> = {};
    for (const key of Object.keys(bucket)) next[key] = hashNumberArray(bucket[key]);
    shardManifests.set(shard, next);
    shardFps[String(shard)] = hashStructure(next);
    for (const key of Object.keys(bucket)) {
      puts.push({ key: editChunkKey(prefix, shard, key), value: { v: SAVE_SEGMENT_FORMAT, shard, key, fp: next[key], data: bucket[key] } });
    }
    puts.push({ key: editShardKey(prefix, shard), value: { v: SAVE_SEGMENT_FORMAT, shard, fp: shardFps[String(shard)], segs: next } });
  }
  for (const id of Object.keys(segs)) {
    puts.push({ key: segKey(prefix, id), value: { v: SAVE_SEGMENT_FORMAT, seg: id, fp: segFps[id], data: segs[id] } });
  }
  puts.push({
    key: manifestKey(prefix),
    value: {
      v: SAVE_SEGMENT_FORMAT, ver: data.ver, seed: data.seed, worldStyle: data.worldStyle,
      family: WORLD_FAMILY,
      savedAt: data.savedAt ?? Date.now(), segs: segFps, shards: shardFps,
    } as SaveManifest,
  });
  // 覆盖写（导入 / 备份恢复）：新计划不含的旧段 / 分片清单 / 区块记录必须一并删除，
  // 与本次 puts 放在同一事务里 —— 否则残留的旧记录成为孤儿，下次读档被指纹比对判成整档损坏。
  const newKeys = new Set(puts.map(p => String(p.key)));
  const deletes: IDBValidKey[] = [slot]; // [slot] = 删旧版单条大记录（迁移）
  try {
    let store: IDBObjectStore;
    store = database.transaction('slots', 'readonly').objectStore('slots');
    for (const sub of [':seg:', ':em:', ':ec:']) {
      for (const k of await readPrefixKeys(store, prefix, sub)) {
        if (!newKeys.has(String(k))) deletes.push(k);
      }
    }
  } catch { /* 枚举失败不阻断主写；残留孤儿由下次容错读档清理 */ }
  const ok = await writeIndexedBatch(database, 'slots', puts, deletes);
  return { ok, state: { segs: segFps, shards: shardManifests } };
}

/* —— 写档（sync=true 时为页面卸载兜底，尽力同步 put）—— */
export function saveGame(sync = false): Promise<SaveResult> {
  if (restorePending) return Promise.resolve('unchanged'); // D120：备份恢复进行中，禁止自动保存覆盖
  if (!ready || !db || !gameStarted) return Promise.resolve('unavailable');
  /* 并发闸门前置（P0）：原先这个判断在 buildSave()+planSegments() 之后，
   * 而关闭标签页时 pagehide / beforeunload / visibilitychange 三个事件会连发三次
   * saveGame(true) → 每次都白做一遍全量序列化 + 指纹比对才发现自己忙。
   * 前置后：第一次进入写入，其余两次立刻返回 busy（不改写盘语义）。 */
  if (saveInFlight) { saveStats.busy++; return Promise.resolve('busy'); }
  const database = db;
  if (!sync && !saveDirty) { saveStats.clean++; return Promise.resolve('clean'); } // 未变化：跳过序列化与写盘
  const revision = saveRevision;
  const epoch = saveEpoch; // 捕获存档代号（清档期间本写入失效）
  const prefix = slotPrefix(SLOT_NAME);
  const t0 = performance.now();
  let data: SaveData;
  let plan: SavePlan;
  let tPrep = t0;
  try {
    data = buildSave();
    const tBuild = performance.now();
    plan = planSegments(data, mainState, prefix);
    tPrep = performance.now();
    saveStats.buildMsLast = tBuild - t0;
    saveStats.fpMsLast = tPrep - tBuild;
  } catch (e) { saveStats.failed++; return Promise.resolve('failed'); }
  /* 序列化期间发生了清档 → 本次快照已过期，不落盘（否则会用旧世界的段覆盖新世界）。 */
  if (epoch !== saveEpoch) { saveStats.unchanged++; return Promise.resolve('unchanged'); }
  if (!plan.dirty) {
    // 所有段指纹都没变 → 内容未变化，跳过写盘（与旧版 lastJSON 比对等价）
    if (revisionStillCurrent(revision, saveRevision)) clearSaveDirty();
    saveStats.unchanged++;
    return Promise.resolve('unchanged');
  }
  saveInFlight = true;
  const manifest: SaveManifest = {
    v: SAVE_SEGMENT_FORMAT, ver: data.ver, seed: data.seed, worldStyle: data.worldStyle,
    family: WORLD_FAMILY,
    savedAt: data.savedAt ?? Date.now(), segs: plan.segFps, shards: plan.shardFps,
  };
  const puts = [...plan.puts, { key: manifestKey(prefix), value: manifest }];
  const deletes = [...plan.deletes, SLOT_NAME]; // 迁移：删掉旧版单条大记录（不存在时是空操作）
  const tPut = performance.now();
  const putPromise = writeIndexedBatch(database, 'slots', puts, deletes);
  const putSyncMs = performance.now() - tPut; // 结构化克隆在主线程同步完成（这段是帧尖峰来源）
  saveStats.putSyncMsLast = putSyncMs;
  saveStats.recordsLast = puts.length;
  saveStats.segmentsWrittenLast = plan.writtenSegs.length;
  saveStats.segmentsSkippedLast = plan.skippedSegs;
  saveStats.writtenSegments = plan.writtenSegs;
  saveStats.writtenChunks = plan.writtenChunks;
  saveStats.format = 'segmented';
  const settle = (ok: boolean): SaveResult => {
    saveInFlight = false;
    saveStats.putMsLast = performance.now() - tPut;
    saveStats.mainThreadMsLast = (tPrep - t0) + putSyncMs; // 主线程同步占用：序列化 + 指纹 + 结构化克隆
    if (!ok) { saveStats.failed++; return 'failed'; } // Keep dirty and retry on the next autosave.
    /* 写入期间发生了清档（P0）：本次落盘的是已被清掉的旧世界 → 把刚写的记录再删一次。
     * 否则残留 manifest 会让新世界的 hasSave() 仍为 true（菜单显示「继续游戏」但档已不存在）。 */
    if (epoch !== saveEpoch) { void purgeSlotRecords(prefix); saveStats.failed++; return 'failed'; }
    saveStats.saves++;
    mainState = { segs: plan.segFps, shards: plan.shardManifests };
    persistSeed();
    rotateBackups(database, plan, data); // 主档成功后滚动写一份备份（失败不影响主档）
    if (revisionStillCurrent(revision, saveRevision)) clearSaveDirty();
    return 'saved';
  };
  return putPromise.then(settle, () => { saveInFlight = false; saveStats.failed++; return 'failed' as SaveResult; });
}

/* —— 存档备份轮转（Day28）：3 个滚动槽位 backup_1..3，覆盖最旧的一份。
 *   主档损坏时可用恢复工具从备份找回（restoreBackup 供未来 UI/调试入口调用）。
 *   分段格式下备份同样按段写：只写「与该槽上次快照不同」的段/区块 → 写放大从
 *   「每次 2 次全量」降到「每次 1 次增量 + 备份槽增量」。 —— */
export const BACKUP_SLOTS = 3;
/** 纯函数：轮转指针 → 下一个要写的槽位（1..3 循环）。 */
export const nextBackupSlot = (n: number): number => (n % BACKUP_SLOTS) + 1;
/** 轮转指针按世界家族持久化；冷启动从 localStorage 恢复，缺失时从备份清单最晚记录推断。 */
const backupPointerKey = (family: WorldFamily) => `mc_backup_n_${family}`;
function loadBackupN(family: WorldFamily): number {
  try {
    const v = Number(localStorage.getItem(backupPointerKey(family)));
    return Number.isInteger(v) && v >= 0 && v <= BACKUP_SLOTS ? v : 0;
  } catch { return 0; }
}
function saveBackupN(family: WorldFamily, n: number): void {
  try { localStorage.setItem(backupPointerKey(family), String(n)); } catch { /* 忽略 */ }
}
/** 读某个备份槽当前持有的分段状态（清单 + 各分片的区块指纹）。 */
async function readBackupState(database: IDBDatabase, family: WorldFamily, n: number): Promise<{ segs: Record<string, string>; shardFps: Record<string, string>; shards: Map<number, Record<string, string>> } | null> {
  const prefix = backupPrefix(family, n);
  let store: IDBObjectStore;
  try { store = database.transaction('backups', 'readonly').objectStore('backups'); } catch { return null; }
  const manifest = await reqGet<SaveManifest>(store, manifestKey(prefix));
  if (!manifest || manifest.v !== SAVE_SEGMENT_FORMAT || !manifest.segs || !manifest.shards) return null;
  const shardIds = Object.keys(manifest.shards);
  const recs = await Promise.all(shardIds.map(id => reqGet<EditShardManifest>(store, editShardKey(prefix, Number(id)))));
  const shards = new Map<number, Record<string, string>>();
  for (let i = 0; i < shardIds.length; i++) {
    const rec = recs[i];
    if (!rec || rec.fp !== manifest.shards[shardIds[i]]) return null;
    shards.set(Number(shardIds[i]), rec.segs);
  }
  return { segs: manifest.segs, shardFps: manifest.shards, shards };
}
/** 冷启动指针恢复：扫三个备份槽清单，取 savedAt 最晚的槽作为当前指针；无备份返回 0。 */
async function recoverBackupPointer(database: IDBDatabase, family: WorldFamily): Promise<number> {
  let latest = 0;
  let latestAt = -1;
  for (let n = 1; n <= BACKUP_SLOTS; n++) {
    const prefix = backupPrefix(family, n);
    let store: IDBObjectStore;
    try { store = database.transaction('backups', 'readonly').objectStore('backups'); } catch { return 0; }
    const m = await reqGet<SaveManifest>(store, manifestKey(prefix));
    if (m && typeof m.savedAt === 'number' && m.savedAt > latestAt) { latestAt = m.savedAt; latest = n; }
  }
  return latest;
}

function rotateBackups(database: IDBDatabase, plan: SavePlan, data: SaveData): void {
  try {
    if (!database.objectStoreNames.contains('backups')) return;
    const family = WORLD_FAMILY;
    const t0 = performance.now();
    void (async () => {
      try {
        let n = loadBackupN(family);
        if (n === 0) n = await recoverBackupPointer(database, family);
        n = nextBackupSlot(n);
        saveBackupN(family, n);
        const prefix = backupPrefix(family, n);
        const old = await readBackupState(database, family, n);
        const segs = plan.segPayloads;
        const edits = plan.edits;
        const puts: Array<{ key: string; value: unknown }> = [];
        const deletes: string[] = [];
        const writtenSegs: string[] = [];
        const writtenChunks: string[] = [];
        // 固定段：与该槽上次快照不同的才写
        for (const id of Object.keys(plan.segFps)) {
          if (old && old.segs[id] === plan.segFps[id]) continue;
          writtenSegs.push(id);
          puts.push({ key: segKey(prefix, id), value: { v: SAVE_SEGMENT_FORMAT, seg: id, fp: plan.segFps[id], data: segs[id] } });
        }
        // 编辑分片：分片指纹没变就整片跳过；变了才逐区块比对
        for (const [shard, next] of plan.shardManifests) {
          const shardFp = plan.shardFps[String(shard)];
          if (old && old.shardFps[String(shard)] === shardFp) continue;
          const oldMap = (old && old.shards.get(shard)) || {};
          for (const key of Object.keys(next)) {
            if (oldMap[key] === next[key]) continue;
            writtenChunks.push(key);
            puts.push({ key: editChunkKey(prefix, shard, key), value: { v: SAVE_SEGMENT_FORMAT, shard, key, fp: next[key], data: edits[key] } });
          }
          for (const key of Object.keys(oldMap)) {
            if (!(key in next)) deletes.push(editChunkKey(prefix, shard, key));
          }
          puts.push({ key: editShardKey(prefix, shard), value: { v: SAVE_SEGMENT_FORMAT, shard, fp: shardFp, segs: next } });
        }
        if (old) {
          for (const shard of old.shards.keys()) {
            if (!plan.shardManifests.has(shard)) {
              // 整片消失：清单与该片全部区块记录一并删，避免孤儿 `:ec:` 残留
              const oldMap = old.shards.get(shard);
              if (oldMap) for (const key of Object.keys(oldMap)) deletes.push(editChunkKey(prefix, shard, key));
              deletes.push(editShardKey(prefix, shard));
            }
          }
        }
        puts.push({
          key: manifestKey(prefix),
          value: {
            v: SAVE_SEGMENT_FORMAT, ver: data.ver, seed: data.seed, worldStyle: data.worldStyle,
            savedAt: data.savedAt ?? Date.now(), segs: plan.segFps, shards: plan.shardFps,
          } as SaveManifest,
        });
        deletes.push('backup_' + n); // 旧版完整备份记录（迁移）
        await writeIndexedBatch(database, 'backups', puts, deletes);
        saveStats.backupMsLast = performance.now() - t0;
        saveStats.backupRecordsLast = puts.length;
        saveStats.backupWrittenSegments = writtenSegs;
        saveStats.backupWrittenChunks = writtenChunks;
      } catch { /* 备份失败不影响主存档 */ }
    })();
  } catch { /* 备份失败不影响主存档 */ }
}
/** 读指定槽位的备份（无返回 null）。 */
/** D120 备份恢复 UI：把指定备份槽写回主档槽（返回是否成功；调用方随后整页重载应用）。 */
let restorePending = false;
export function markRestorePending(): void { restorePending = true; }
export async function restoreFromBackupSlot(slot = 0): Promise<boolean> {
  const d = await restoreBackup(slot);
  if (!d) return false;
  markRestorePending();
  if (!db) return false;
  const res = await writeFullSegmented(db, SLOT_NAME, d);
  if (res.ok) mainState = res.state;
  return res.ok;
}
export function restoreBackup(slot = 0): Promise<SaveData | null> {
  const s = slot >= 1 && slot <= BACKUP_SLOTS ? slot : loadBackupN(WORLD_FAMILY);
  if (!db || s < 1) return Promise.resolve(null);
  const prefix = backupPrefix(WORLD_FAMILY, s);
  const familyOk = (d: SaveData) => {
    // 家族校验：跨家族备份（如下界档写进自然槽）一律拒绝，避免换装语义被静默读错后回写污染。
    const family = familyOfStyle(d.worldStyle);
    return family === null ? false : family === worldFamily();
  };
  return readSegmented(prefix, 'backups').then((seg) => {
    if (seg.status === 'ok') {
      const s = seg.read;
      const d = assembleSave(s.manifest, s.segs, s.edits);
      if (!validateSaveData(d) || !familyOk(d)) return null;
      return migrateSaveData(d);
    }
    // missing/corrupt 都回退旧版完整备份记录（Day28 格式）
    // 回退旧版完整备份记录（Day28 格式）
    return reqGet<unknown>(db!.transaction('backups', 'readonly').objectStore('backups'), 'backup_' + s)
      .then(rec => {
        if (!validateSaveData(rec) || !familyOk(rec)) return null;
        return migrateSaveData(rec);
      });
  }).catch(() => null);
}

/* —— 读档：返回存档对象或 null（ver ≤ 2 先做方块 ID 重编号迁移）——
 * 分段格式优先；读不到分段清单（或分段数据指纹不符 = 损坏）→ 回退旧版单条大记录。 */
export function loadGame(): Promise<SaveData | null> {
  return readSlotData(SLOT_NAME).then((d) => (d && compatibleWorldStyle(d) ? d : null)).catch(() => null);
}

/** 删除清单未引用的孤儿记录（容错读档后调用；单事务，失败不影响已读出的存档）。 */
function cleanupOrphans(storeName: string, prefix: string, orphans: string[]): void {
  if (!db || orphans.length === 0) return;
  try {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const key of orphans) store.delete(key);
    tx.onerror = () => { /* 残留孤儿下次读档再清 */ };
    tx.onabort = () => { /* 同上 */ };
  } catch { /* 忽略 */ }
}

/** 读一个槽的存档（分段优先，回退旧版单条大记录）；读档同时记录磁盘上的分段状态。 */
async function readSlotData(slot: string): Promise<SaveData | null> {
  const seg = await readSegmented(slotPrefix(slot), 'slots');
  if (seg.status === 'ok') {
    const s = seg.read;
    const d = assembleSave(s.manifest, s.segs, s.edits);
    if (validateSaveData(d)) {
      cleanupOrphans('slots', slotPrefix(slot), s.orphans);
      if (slot === SLOT_NAME) loadedState = { segs: { ...s.manifest.segs }, shards: s.shards };
      return migrateSaveData(d);
    }
    // 拼装结果不合法 → 同样按损坏处理（走备份回退）
  } else if (seg.status === 'corrupt') {
    // P0：分段损坏时不再回退到「已删除的旧版单条记录」（首次分段写入成功后那条记录已被删 →
    // 回退必然读不到 → 整档静默消失）。改为依次尝试 3 个滚动备份槽（backup_1..3），
    // 取最新的可用备份恢复；备份也全坏才返回 null（此时「继续游戏」按钮消失，属真实无数据）。
    const recovered = await recoverFromBackupSlots();
    if (recovered) {
      if (slot === SLOT_NAME) loadedState = emptySegmentState();
      return recovered;
    }
    return null;
  }
  // missing：全新档或旧版单条大记录格式 → 尝试旧版记录
  const legacy = await readLegacySlot(slot);
  if (!legacy) return null;
  if (slot === SLOT_NAME) loadedState = emptySegmentState();
  return migrateSaveData(legacy);
}

/** 主档分段损坏时的恢复：依次读 3 个滚动备份槽，取 savedAt 最新且校验通过的一份。 */
async function recoverFromBackupSlots(): Promise<SaveData | null> {
  let best: SaveData | null = null;
  let bestAt = -1;
  for (let n = 1; n <= BACKUP_SLOTS; n++) {
    const d = await restoreBackup(n);
    if (!d) continue;
    const at = typeof d.savedAt === 'number' ? d.savedAt : 0;
    if (at > bestAt) { best = d; bestAt = at; }
  }
  return best;
}

/** 读旧版「单条大记录」。 */
async function readLegacySlot(slot: string): Promise<SaveData | null> {
  if (!db) return null;
  try {
    const rec = await reqGet<unknown>(db.transaction('slots', 'readonly').objectStore('slots'), slot);
    return validateSaveData(rec) ? rec : null;
  } catch { return null; }
}

export function hasSave(): Promise<boolean> {
  if (!db) return Promise.resolve(false);
  // 自然世界和奇观世界共用一个数据库，但使用不同的 slot。只查当前世界，避免错显示“继续游戏”。
  return (async () => {
    let store: IDBObjectStore;
    try { store = db!.transaction('slots', 'readonly').objectStore('slots'); } catch { return false; }
    // 分段格式：只看总清单即可（不必拉全部区块记录）
    const manifest = await reqGet<SaveManifest>(store, manifestKey(slotPrefix(SLOT_NAME)));
    if (manifest && manifest.v === SAVE_SEGMENT_FORMAT) {
      return compatibleWorldStyle({ worldStyle: manifest.worldStyle });
    }
    const rec = await reqGet<unknown>(store, SLOT_NAME);
    if (!validateSaveData(rec)) return false;
    return compatibleWorldStyle(migrateSaveData(rec));
  })().catch(() => false);
}

/** 删除一个槽位下的全部记录（旧版单条大记录 + 分段清单 / 固定段 / 分片清单 / 区块记录）。
 *  不依赖清单可读：清单损坏 / 缺失时分段孤儿仍须按前缀枚举删净。
 *  返回是否成功提交。 */
async function purgeSlotRecords(prefix: string): Promise<boolean> {
  if (!db) return true;
  try {
    const deletes: IDBValidKey[] = [SLOT_NAME];
    const roStore = db.transaction('slots', 'readonly').objectStore('slots');
    for (const sub of [':seg:', ':em:', ':ec:', ':manifest']) {
      for (const k of await readPrefixKeys(roStore, prefix, sub)) deletes.push(k);
    }
    const tx = db.transaction('slots', 'readwrite');
    const store = tx.objectStore('slots');
    for (const key of deletes) store.delete(key);
    return await new Promise<boolean>((resolve) => {
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    });
  } catch { return false; }
}

/* —— 清档（新世界）—— */
export function clearSave(): Promise<boolean> {
  return new Promise((resolve) => {
    // A new-world navigation can trigger pagehide before the reload. Disable
    // lifecycle/autosave writes first so the old world cannot be written back
    // after its slot is deleted.
    gameStarted = false;
    /* 代号递增（P0）：让此刻在飞的写入失效 —— 它的落定回调会发现代号已变，
     * 从而把刚写的记录再删一次。否则「清档后残留 manifest」会让新世界 hasSave() 仍为 true。 */
    saveEpoch++;
    mainState = emptySegmentState();
    loadedState = emptySegmentState();
    if (!db) { resolve(true); return; }
    void (async () => {
      try {
        // 旧版单条大记录 + 分段记录（清单 / 固定段 / 分片清单 / 区块记录）全删。
        // 不能依赖清单可读：清单损坏 / 缺失时分段孤儿仍须按前缀枚举删净。
        const ok = await purgeSlotRecords(slotPrefix(SLOT_NAME));
        resolve(ok);
      } catch { resolve(false); }
    })();
  });
}

/** 读某个槽的存档（导出备份用；分段优先，回退旧版单条大记录）。 */
function readSlot(key: string): Promise<SaveData | null> {
  return readSlotData(key).catch(() => null);
}

/** 导出同一浏览器来源中的自然与奇观世界，供域名迁移和离线备份。 */
/** 四世界种子在 localStorage 里的分键（与 config.SEED_STORAGE_KEY 四分支一致）。 */
const SEED_KEY_BY_SLOT: Record<WorldSlot, string> = {
  fantasy: 'mc_seed', natural: 'mc_seed_natural', nether: 'mc_seed_nether', end: 'mc_seed_end',
};

export async function exportWorldBackup(): Promise<SaveBackup | null> {
  if (!db) return null;
  if (gameStarted) {
    const result = await saveGame(true);
    if (result === 'busy') {
      await new Promise(resolve => setTimeout(resolve, 100));
      await saveGame(true);
    }
  }
  // 自然 / 奇观 / 下界 / 末地四槽全部读出（旧实现只覆盖自然与奇观）。
  const worlds: BackupWorld[] = [];
  for (const slot of WORLD_SLOTS) {
    const data = await readSlot(SLOT_KEYS[slot]);
    if (data) worlds.push({ slot, data });
  }
  return worlds.length ? createSaveBackup(worlds) : null;
}

/** 校验完整文件后才覆盖对应 slot；返回首个世界，供页面切换到已导入世界。 */
export async function importWorldBackup(value: unknown): Promise<{ imported: number; slot: WorldSlot; seed: number } | null> {
  if (!db) return null;
  const worlds = parseSaveBackup(value, WORLD_FAMILY);
  if (!worlds) return null;
  // 写回前预校验：家族 / 同家族旧版本 / 未来版本不兼容的条目整批拒绝，不落任何槽。
  for (const world of worlds) {
    if (!compatibleWorldStyle(world.data)) return null;
  }
  // 快照被覆盖的原档：任一步写入失败，回滚本次已写槽位，避免半导入态残留。
  const snapshots = new Map<WorldSlot, SaveData | null>();
  for (const world of worlds) snapshots.set(world.slot, await readSlotData(SLOT_KEYS[world.slot]));
  const written: WorldSlot[] = [];
  try {
    for (const world of worlds) {
      // 导入的世界同样按分段格式落盘（否则下次读档会优先读到旧的分段数据）
      const res = await writeFullSegmented(db, SLOT_KEYS[world.slot], world.data);
      if (!res.ok) throw new Error('segmented write failed');
      written.push(world.slot);
    }
  } catch {
    for (const slot of written) {
      const snap = snapshots.get(slot);
      if (snap) await writeFullSegmented(db, SLOT_KEYS[slot], snap);
    }
    return null;
  }
  for (const world of worlds) {
    try { localStorage.setItem(SEED_KEY_BY_SLOT[world.slot], String(world.data.seed)); } catch { /* 忽略 */ }
  }
  const first = worlds[0];
  return { imported: worlds.length, slot: first.slot, seed: first.data.seed };
}

/* —— 把读到的存档应用到游戏状态（须在区块大量生成前调用）—— */
export function applySaveData(d: unknown) {
  if (!validateSaveData(d) || !compatibleWorldStyle(d)) return false;
  const save = migrateSaveData(d);
  // 区块编辑记录：先回填，后续 getChunk 生成时会幂等回放（ver ≤ 2 已按 ver 3 重映射方块 ID）
  const edits = deserializeEdits(save.edits);
  chunkEdits.clear();
  for (const [k, v] of edits) chunkEdits.set(k, v);
  // 箱子内容物（chest.ts 注册的恢复钩子）
  try { globalThis.__chestRestorer?.(save.chests); } catch (e) { /* 忽略 */ }
  // 熔炉状态（furnace.ts 注册的恢复钩子；ver1 旧档无此字段 → 全部为空，即迁移语义）
  try { globalThis.__furnaceRestorer?.(save.furnaces); } catch (e) { /* 忽略 */ }
  // 第17波：营火烹饪槽（旧档无字段 → 空表）
  try { globalThis.__campfireRestorer?.(save.campfires); } catch (e) { /* 忽略 */ }
  // 酿造台状态（brew.ts 注册的恢复钩子；旧档无此字段 → 全部为空）
  try { globalThis.__brewRestorer?.(save.brews); } catch (e) { /* 忽略 */ }
  // 发射器/投掷器（dispenser.ts 注册的恢复钩子；旧档无此字段 → 全部为空）
  try { globalThis.__dispenserRestorer?.(save.dispensers); } catch (e) { /* 忽略 */ }
  // 漏斗（hopper.ts 注册的恢复钩子；旧档无此字段 → 全部为空）
  try { globalThis.__hopperRestorer?.(save.hoppers); } catch (e) { /* 忽略 */ }
  // 合成器（crafter.ts 注册的恢复钩子；旧档无此字段 → 全部为空）
  try { globalThis.__crafterRestorer?.(save.crafters); } catch (e) { /* 忽略 */ }
  // 观察者朝向（observer.ts 注册的恢复钩子；旧档无此字段 → 无）
  try { globalThis.__observerRestorer?.(save.observers); } catch (e) { /* 忽略 */ }
  // 展示框内容物（frames.ts 注册的恢复钩子；旧档无此字段 → 全空）
  try { globalThis.__frameRestorer?.(save.frames); } catch (e) { /* 忽略 */ }
  // 展示框旋转档（R9-D；旧档无此字段 → 全部 0 档）
  try { globalThis.__frameRotRestorer?.(save.frameRot); } catch (e) { /* 忽略 */ }
  // 第15波：告示牌文字 + 站立朝向（signs.ts 钩子；旧档无此字段 → 无记录）
  try { globalThis.__signRestorer?.(save.signs); } catch (e) { /* 忽略 */ }
  // 画（painting.ts 注册的恢复钩子；旧档无此字段 → 无画）
  try { globalThis.__paintingRestorer?.(save.paintings); } catch (e) { /* 忽略 */ }
  // 空拴绳桩（entities.ts 注册的恢复钩子；被拴生物的桩由实体快照长度 13 恢复）
  try { globalThis.__leashRestorer?.(save.leashKnots); } catch (e) { /* 忽略 */ }
  // 幻翼失眠计时（旧档缺省 = 0，按「刚睡过」处理，不会立刻刷幻翼）
  _setRestT(save.rest ?? 0);
  // 地图标记（map.ts 注册的恢复钩子；旧档无此字段 → 标记清空）
  try { globalThis.__mapMarkerRestorer?.(save.markers); } catch (e) { /* 忽略 */ }
  try { globalThis.__homeRestorer?.(save.home); } catch (e) { /* 忽略 */ }
  try { globalThis.__crossbowRestorer?.(save.crossbow); } catch (e) { /* 忽略 */ }
  try { ((globalThis as Record<string, unknown>).__craftedRestorer as ((v: unknown) => void) | undefined)?.(save.crafted); } catch (e) { /* 忽略 */ } // R8-A D224
  if (save.rules) {
    if (typeof save.rules.keepInventory === 'boolean') gameRules.keepInventory = save.rules.keepInventory;
    if (typeof save.rules.doDaylightCycle === 'boolean') gameRules.doDaylightCycle = save.rules.doDaylightCycle;
  }
  // 已解锁成就（achievements.ts 注册的恢复钩子；旧档无此字段 → 全空）
  try { globalThis.__achvRestorer?.(save.achv); } catch (e) { /* 忽略 */ }
  // 统计（D41；旧档缺省 = 全零）
  try { globalThis.__statsRestorer?.(save.stats); } catch (e) { /* 忽略 */ }
  // 村民交易经验（旧档缺省 = 全零 → 全部村民回到新手级）
  try { globalThis.__tradeXpRestorer?.(save.tradeXp); } catch (e) { /* 忽略 */ }
  // R9-G 交易状态（uses/demand/补货日；旧档缺省 = 满次数 + 零需求）
  try { globalThis.__tradeStateRestorer?.(save.tradeState); } catch (e) { /* 忽略 */ }
  // 第18波：袭击状态 + 村民声望（旧档缺省 = 无袭击/零声望）
  try { ((globalThis as Record<string, unknown>).__raidStateRestorer as ((v: unknown) => void) | undefined)?.(save.raidState); } catch (e) { /* 忽略 */ }
  try { ((globalThis as Record<string, unknown>).__gossipRestorer as ((v: unknown) => void) | undefined)?.(save.gossip); } catch (e) { /* 忽略 */ }
  // 实体快照（entities.ts 注册的恢复钩子；ver1 旧档无此字段 → 不恢复，按世界规则重新生成）
  try { globalThis.__mobRestorer?.(save.entities); } catch (e) { /* 忽略 */ }
  // 流体流动层级（旧档/无字段 → 空表，重载后此前的流动格按源处理）
  deserializeFluidFlow(save.fluid);
  // 状态效果（effects.ts 注册的恢复钩子；旧档/无字段 → 效果清空，与旧行为一致）
  try { globalThis.__effectsRestorer?.(save.effects); } catch (e) { /* 忽略 */ }
  // 玩家状态
  if (save.player) {
    player.pos.set(save.player.x, save.player.y, save.player.z);
    player.vel.set(0, 0, 0);
    player.yaw = save.player.yaw || 0;
    player.pitch = save.player.pitch || 0;
    player.health = save.player.health ?? 20;
    player.hunger = save.player.hunger ?? 20;
    // 饱和度：旧档无该字段按原版初始值 5；任何时候不超过饥饿值（官方 Hunger）
    player.saturation = Math.min(player.hunger, save.player.saturation ?? 5);
    player.exhaustion = Math.max(0, Math.min(100, save.player.exhaustion ?? 0)); // 第17波疲劳值（旧档缺省 0）
    player.air = save.player.air ?? 10;
    // 经验：旧档无该字段 → 0（迁移语义）
    setXpTotal(save.player.xp ?? 0);
  }
  const inv = deserializeSlots(save.inv);
  for (let i = 0; i < 9; i++) {
    slots[i] = inv[i];
    // 旧档迁移：工具/盔甲无 dur 字段时，初始化为最大耐久
    const s = slots[i];
    if (s && s.dur === undefined) {
      const dur = durabilityFor(s.type);
      if (dur > 0) s.dur = dur;
    }
  }
  // 背包主区（可选字段 bp；旧档缺省 → 全空）
  const bp = deserializeSlots(save.bp, BACKPACK_SLOTS);
  for (let i = 0; i < BACKPACK_SLOTS; i++) {
    backpack[i] = bp[i];
    const s = backpack[i];
    if (s && s.dur === undefined) { const dur = durabilityFor(s.type); if (dur > 0) s.dur = dur; }
  }
  refreshStorageUI();
  // 装备槽（旧档无该字段 → 全部为空；缺 dur 的护甲按最大耐久补）
  const armorInv = deserializeSlots(save.armor, 4);
  for (const s of armorInv) {
    if (s && s.dur === undefined) {
      const dur = durabilityFor(s.type);
      if (dur > 0) s.dur = dur;
    }
  }
  setArmorSlots(armorInv);
  const restoreSlot = (raw: unknown): ItemStack | null => {
    const st = deserializeSlots(raw ? [raw] : [], 1)[0];
    if (!st) return null;
    if (st.dur === undefined) {
      const dur = durabilityFor(st.type);
      if (dur > 0) st.dur = dur;
    }
    return st;
  };
  // 光标堆：优先合并回物品栏（保留耐久），放不下由 pendingCursorDrops 掉在脚下
  const cursor = restoreSlot(save.cursorStack);
  if (cursor) {
    let rest = cursor;
    const limit = maxStackFor(rest.type);
    for (const s of slots) if (s && s.type === rest.type && s.count < limit && rest.count > 0) {
      const move = Math.min(limit - s.count, rest.count); s.count += move; rest.count -= move;
    }
    for (let i = 0; i < slots.length && rest.count > 0; i++) if (!slots[i]) {
      const move = Math.min(limit, rest.count); slots[i] = rest.dur !== undefined ? { type: rest.type, count: move, dur: rest.dur } : { type: rest.type, count: move }; rest.count -= move;
    }
    if (rest.count > 0) pendingCursorDrops.push(rest);
  }
  // 多格界面暂存溢出（ver 3；铁砧/砂轮开着崩溃时第二格之后的物品）：与光标同语义掉在脚下
  if (Array.isArray(save.heldOverflow)) {
    for (const raw of save.heldOverflow) {
      const st = restoreSlot(raw);
      if (st) pendingCursorDrops.push(st);
    }
  }
  // 物品栏 UI 与手持模型在 main.ts 存档应用后统一刷新
  pendingSavedSelection = save.sel ?? 0;
  _setCreative(!!save.creative);
  // 难度（旧档缺省 = 普通）：恢复后若为和平档，官方语义「敌对生物立即消失」也适用于存档里的怪
  setDifficulty(save.difficulty ?? 2);
  if ((save.difficulty ?? 2) === DIFF_PEACEFUL) clearHostileMobs();
  if (typeof d.dayTime === 'number') _setDayTime(((d.dayTime % 24000) + 24000) % 24000);
  if (d.weather) { _setWeather(d.weather); _setWeatherT(9999); const tg = weatherTarget(d.weather); if (tg) Object.assign(wCur, tg); }
  if (d.respawn) setRespawnPos({ x: d.respawn.x, y: d.respawn.y, z: d.respawn.z });
  clearSaveDirty();
  // 读档后：磁盘上的分段状态即「已落盘状态」→ 下次自动存档只写变化的段/区块
  mainState = loadedState;
  return true;
}

/** 存档应用后由 bootstrap 读取，避免把状态属性挂到函数对象上。 */
export let pendingSavedSelection = 0;

/* —— 首次开始游玩时激活存档（防止打开页面不玩就覆盖旧档）—— */
export function markGameStarted() {
  if (!gameStarted) {
    gameStarted = true;
    markSaveDirty();
  }
}
