import { SEED_STORAGE_KEY } from './config';
/* 我的世界 — 网页版
 * 存档系统：IndexedDB（库名 mc-saves，store slots，键 = 存档名，默认 "default"）
 * 持久化：玩家状态（位置/朝向/血量/饥饿/氧气/物品栏/创造标记/重生点）+ 昼夜时间 + 天气
 *          + 全部区块玩家编辑（chunkEdits）+ 箱子内容物 + 熔炉状态 + 实体快照 + 世界种子（保证区块再生一致）
 * 写入策略：每 30s 定时保存 + pagehide / visibilitychange(hidden) 兜底；
 *          setBlock 等高频事件只置脏标记（savedata.markSaveDirty），绝不每帧序列化。
 * 版本：ver 2（2026-09）—— 新增 furnaces / entities 字段；
 *       ver 1 → 2 迁移：旧档两字段缺省 → 熔炉全部为空、实体按世界规则重新生成（无需数据变换）；
 *       实体条目为可选扩展：村民追加 [homeX, homeZ]（长度 8，无 home 仍为长度 6）——
 *       纯可选字段、解析向后兼容，因此 SAVE_VER 保持 2 不递增。
 */
import { SEED, FANTASY_WORLD, _setCreative, _setDayTime, creative, dayTime } from './config';
import { chunkEdits } from './world';
import { player, respawnPos, setRespawnPos } from './player';
import { slots, selIdx } from './inventory';
import { weather, weatherTarget, wCur, _setWeather, _setWeatherT } from './weather';
import { clearSaveDirty, deserializeEdits, deserializeSlots, markSaveDirty, saveDirty, serializeEdits, serializeSlots } from './savedata';

const SAVE_VER = 2;
const SLOT_NAME = FANTASY_WORLD ? 'default' : 'natural-v1';
const AUTOSAVE_MS = 30000;

let db: IDBDatabase | null = null;
let ready = false;
let gameStarted = false; // 只有真正开始游玩后才允许写档（防止打开页面不动就覆盖旧档）
let lastJSON = '';       // 内容未变化时跳过重复序列化（脏标记+快照双保险）

/* —— IndexedDB 就绪（失败静默降级：游戏照常运行，只是不存档）—— */
export function initSave(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') { resolve(false); return; }
    try {
      const req = indexedDB.open('mc-saves', 1);
      req.onupgradeneeded = () => { req.result.createObjectStore('slots'); };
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
        resolve(true);
      };
      req.onerror = () => resolve(false);
      setTimeout(() => { if (!ready) resolve(false); }, 2000);
    } catch (e) { resolve(false); }
  });
}

/* —— 种子持久化：存档时同步写入 localStorage，刷新后区块再生一致 —— */
function persistSeed() { try { localStorage.setItem(SEED_STORAGE_KEY, String(SEED)); } catch (e) { /* 忽略 */ } }

/* —— 收集当前游戏状态为可序列化对象 —— */
function buildSave() {
  const chests = {};
  try {
    // 箱子内容物（chest.ts 提供，避免循环导入：经全局钩子注册）
    const ser = (globalThis as any).__chestSerializer;
    if (ser) Object.assign(chests, ser());
  } catch (e) { /* 忽略 */ }
  let furnaces = {};
  try {
    // 熔炉状态（furnace.ts 提供，同样经全局钩子注册）
    const ser = (globalThis as any).__furnaceSerializer;
    if (ser) furnaces = ser();
  } catch (e) { /* 忽略 */ }
  let entities: any = [];
  try {
    // 实体快照（entities.ts 提供：类型/位置/朝向/血量，上限 64 只取最近）
    const ser = (globalThis as any).__mobSerializer;
    if (ser) entities = ser();
  } catch (e) { /* 忽略 */ }
  return {
    ver: SAVE_VER,
    seed: SEED,
    worldStyle: FANTASY_WORLD ? 'fantasy' : 'natural-v1',
    savedAt: Date.now(),
    player: {
      x: player.pos.x, y: player.pos.y, z: player.pos.z,
      yaw: player.yaw, pitch: player.pitch,
      health: player.health, hunger: player.hunger, air: player.air,
    },
    inv: serializeSlots(slots),
    sel: selIdx,
    creative,
    dayTime,
    weather,
    respawn: respawnPos ? { x: respawnPos.x, y: respawnPos.y, z: respawnPos.z } : null,
    edits: serializeEdits(chunkEdits),
    chests,
    furnaces,
    entities,
  };
}

/* —— 写档（sync=true 时为页面卸载兜底，尽力同步 put）—— */
export function saveGame(sync = false) {
  if (!ready || !db || !gameStarted) return;
  if (!sync && !saveDirty) return; // 未变化：跳过序列化与写盘
  clearSaveDirty();
  let data: any;
  try {
    data = buildSave();
    const json = JSON.stringify(data);
    if (json === lastJSON) return; // 内容没变（只置脏未改内容）：跳过写盘
    lastJSON = json;
  } catch (e) { return; }
  persistSeed();
  try {
    const tx = db.transaction('slots', 'readwrite');
    tx.objectStore('slots').put(data, SLOT_NAME);
  } catch (e) { /* 配额/事务失败：静默（下个周期重试） */ }
}

/* —— 读档：返回存档对象或 null —— */
export function loadGame(): Promise<any> {
  return new Promise((resolve) => {
    if (!db) { resolve(null); return; }
    try {
      const req = db.transaction('slots').objectStore('slots').get(SLOT_NAME);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  });
}

export function hasSave(): Promise<boolean> {
  return new Promise((resolve) => {
    if (!db) { resolve(false); return; }
    try {
      // 自然世界和奇幻世界共用一个数据库，但使用不同的 slot。只查当前世界，避免错显示“继续游戏”。
      const req = db.transaction('slots').objectStore('slots').get(SLOT_NAME);
      req.onsuccess = () => resolve(!!req.result);
      req.onerror = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

/* —— 清档（新世界）—— */
export function clearSave(): Promise<void> {
  return new Promise((resolve) => {
    lastJSON = '';
    if (!db) { resolve(); return; }
    try {
      const tx = db.transaction('slots', 'readwrite');
      tx.objectStore('slots').delete(SLOT_NAME);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch (e) { resolve(); }
  });
}

/* —— 把读到的存档应用到游戏状态（须在区块大量生成前调用）—— */
export function applySaveData(d: any) {
  if (!d || typeof d !== 'object') return;
  // 区块编辑记录：先回填，后续 getChunk 生成时会幂等回放
  const edits = deserializeEdits(d.edits);
  chunkEdits.clear();
  for (const [k, v] of edits) chunkEdits.set(k, v);
  // 箱子内容物（chest.ts 注册的恢复钩子）
  try { (globalThis as any).__chestRestorer && (globalThis as any).__chestRestorer(d.chests); } catch (e) { /* 忽略 */ }
  // 熔炉状态（furnace.ts 注册的恢复钩子；ver1 旧档无此字段 → 全部为空，即迁移语义）
  try { (globalThis as any).__furnaceRestorer && (globalThis as any).__furnaceRestorer(d.furnaces); } catch (e) { /* 忽略 */ }
  // 实体快照（entities.ts 注册的恢复钩子；ver1 旧档无此字段 → 不恢复，按世界规则重新生成）
  try { (globalThis as any).__mobRestorer && (globalThis as any).__mobRestorer(d.entities); } catch (e) { /* 忽略 */ }
  // 玩家状态
  if (d.player) {
    player.pos.set(d.player.x, d.player.y, d.player.z);
    player.vel.set(0, 0, 0);
    player.yaw = d.player.yaw || 0;
    player.pitch = d.player.pitch || 0;
    player.health = d.player.health ?? 20;
    player.hunger = d.player.hunger ?? 20;
    player.air = d.player.air ?? 10;
  }
  const inv = deserializeSlots(d.inv);
  for (let i = 0; i < 9; i++) slots[i] = inv[i];
  // 物品栏 UI 与手持模型在 main.ts 存档应用后统一刷新
  (applySaveData as any).pendingSel = d.sel ?? 0;
  _setCreative(!!d.creative);
  if (typeof d.dayTime === 'number') _setDayTime(((d.dayTime % 24000) + 24000) % 24000);
  if (d.weather) { _setWeather(d.weather); _setWeatherT(9999); const tg = weatherTarget(d.weather); if (tg) Object.assign(wCur, tg); }
  if (d.respawn) setRespawnPos({ x: d.respawn.x, y: d.respawn.y, z: d.respawn.z });
  gameStarted = true;
  clearSaveDirty();
  markSaveDirty(); // 首次保存基线
  lastJSON = '';
}

/* —— 首次开始游玩时激活存档（防止打开页面不玩就覆盖旧档）—— */
export function markGameStarted() {
  if (!gameStarted) {
    gameStarted = true;
    markSaveDirty();
  }
}
