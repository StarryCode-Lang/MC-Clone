import { SEED_STORAGE_KEY, WORLDGEN_VERSION } from './config';
/* 我的世界 — 网页版
 * 存档系统：IndexedDB（库名 mc-saves，store slots，键 = 存档名，默认 "default"）
 * 持久化：玩家状态（位置/朝向/血量/饥饿/氧气/物品栏/创造标记/重生点）+ 昼夜时间 + 天气
 *          + 全部区块玩家编辑（chunkEdits）+ 箱子内容物 + 熔炉状态（含待领经验）+ 实体快照
 *          + 流体流动层级 + 状态效果 + 世界种子（保证区块再生一致）
 * 写入策略：每 30s 定时保存 + pagehide / visibilitychange(hidden) 兜底；
 *          setBlock 等高频事件只置脏标记（savedata.markSaveDirty），绝不每帧序列化。
 * 版本：ver 2（2026-09）—— 新增 furnaces / entities 字段；
 *       ver 1 → 2 迁移：旧档两字段缺省 → 熔炉全部为空、实体按世界规则重新生成（无需数据变换）；
 *       实体条目为可选扩展：村民追加 [homeX, homeZ]（长度 8，无 home 仍为长度 6）——
 *       纯可选字段、解析向后兼容，因此 SAVE_VER 保持 2 不递增。
 *       流体流动层级同为 ver 2 可选字段（fluid：[[x,y,z,level], ...]）——缺省 = 旧档，
 *       重载后此前的流动格按源处理（不干涸），与旧行为一致，因此 SAVE_VER 保持 2。
 *       饱和度同为 ver 2 可选字段（player.saturation）——缺省 = 旧档，按原版初始值 5 处理并夹到饥饿值以内。
 */
import { SEED, FANTASY_WORLD, _setCreative, _setDayTime, creative, dayTime } from './config';
import { chunkEdits } from './world';
import { player, respawnPos, setRespawnPos } from './player';
import { slots, selIdx } from './inventory';
import { armorSlots, setArmorSlots } from './armor';
import { maxStackFor, durabilityFor } from './blocks';
import { weather, weatherTarget, wCur, _setWeather, _setWeatherT } from './weather';
import { clearSaveDirty, deserializeEdits, deserializeSlots, markSaveDirty, saveDirty, saveRevision, serializeEdits, serializeSlot, serializeSlots, validateSaveData } from './savedata';
import { deserializeFluidFlow, serializeFluidFlow } from './fluid';
import type { SaveData, SerializedEffect, SerializedEntity, SerializedSlot } from './types';
import { revisionStillCurrent, saveContentFingerprint, writeIndexedRecord } from './save_transaction';
import { createSaveBackup, parseSaveBackup, type SaveBackup, type WorldSlot } from './save_backup';
import { setXpTotal, xpTotal } from './experience';

const SAVE_VER = 2;
const SLOT_NAME = FANTASY_WORLD ? 'default' : 'natural-v1';
const SLOT_KEYS: Record<WorldSlot, string> = { fantasy: 'default', natural: 'natural-v1' };
const AUTOSAVE_MS = 30000;

function compatibleWorldStyle(d: Pick<SaveData, 'worldStyle'> | null | undefined) {
  if (!d || d.worldStyle === undefined) return true; // ver 1 legacy saves
  const expected = FANTASY_WORLD ? `fantasy-v${WORLDGEN_VERSION}` : 'natural-v1';
  return d.worldStyle === expected || (FANTASY_WORLD && d.worldStyle === 'fantasy');
}

let db: IDBDatabase | null = null;
let ready = false;
let gameStarted = false; // 只有真正开始游玩后才允许写档（防止打开页面不动就覆盖旧档）
let lastJSON = '';       // 内容未变化时跳过重复序列化（脏标记+快照双保险）
let saveInFlight = false;
let pendingCursorDrops: Array<{ type: number, count: number }> = [];
export function takePendingCursorDrops() { const out = pendingCursorDrops; pendingCursorDrops = []; return out; }

export type SaveResult = 'saved' | 'unchanged' | 'clean' | 'busy' | 'unavailable' | 'failed';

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
function buildSave(): SaveData {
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
  try {
    const hooks = globalThis.__containerCursorSerializers;
    if (Array.isArray(hooks)) for (const hook of hooks) {
      const s = hook();
      // 用统一槽位编码：光标上的工具/盔甲要保留耐久与附魔（旧实现只存 type/count，读档后满耐久且掉附魔）
      if (s) { cursorStack = serializeSlot(s); break; }
    }
  } catch (e) { /* 忽略 */ }
  return {
    ver: SAVE_VER,
    seed: SEED,
    worldStyle: FANTASY_WORLD ? `fantasy-v${WORLDGEN_VERSION}` : 'natural-v1',
    savedAt: Date.now(),
    player: {
      x: player.pos.x, y: player.pos.y, z: player.pos.z,
      yaw: player.yaw, pitch: player.pitch,
      health: player.health, hunger: player.hunger, saturation: player.saturation, air: player.air,
      xp: xpTotal,
    },
    inv: serializeSlots(slots),
    armor: serializeSlots(armorSlots),
    sel: selIdx,
    creative,
    dayTime,
    weather,
    respawn: respawnPos ? { x: respawnPos.x, y: respawnPos.y, z: respawnPos.z } : null,
    edits: serializeEdits(chunkEdits),
    chests,
    furnaces,
    entities,
    fluid: serializeFluidFlow(),
    effects,
    cursorStack,
  };
}

/* —— 写档（sync=true 时为页面卸载兜底，尽力同步 put）—— */
export function saveGame(sync = false): Promise<SaveResult> {
  if (!ready || !db || !gameStarted) return Promise.resolve('unavailable');
  const database = db;
  if (!sync && !saveDirty) return Promise.resolve('clean'); // 未变化：跳过序列化与写盘
  let data: SaveData;
  const revision = saveRevision;
  let fingerprint: string;
  try {
    data = buildSave();
    fingerprint = saveContentFingerprint(data);
    if (fingerprint === lastJSON) { if (revisionStillCurrent(revision, saveRevision)) clearSaveDirty(); return Promise.resolve('unchanged'); }
  } catch (e) { return Promise.resolve('failed'); }
  if (saveInFlight) return Promise.resolve('busy');
  saveInFlight = true;
  return writeIndexedRecord(database, 'slots', SLOT_NAME, data).then((ok): SaveResult => {
    saveInFlight = false;
    if (!ok) return 'failed'; // Keep dirty and retry on the next autosave.
    lastJSON = fingerprint;
    persistSeed();
    if (revisionStillCurrent(revision, saveRevision)) clearSaveDirty();
    return 'saved';
  });
}

/* —— 读档：返回存档对象或 null —— */
export function loadGame(): Promise<SaveData | null> {
  return new Promise((resolve) => {
    if (!db) { resolve(null); return; }
    try {
      const req = db.transaction('slots').objectStore('slots').get(SLOT_NAME);
      req.onsuccess = () => resolve(validateSaveData(req.result) && compatibleWorldStyle(req.result) ? req.result : null);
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
      req.onsuccess = () => resolve(validateSaveData(req.result) && compatibleWorldStyle(req.result));
      req.onerror = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

/* —— 清档（新世界）—— */
export function clearSave(): Promise<boolean> {
  return new Promise((resolve) => {
    // A new-world navigation can trigger pagehide before the reload. Disable
    // lifecycle/autosave writes first so the old world cannot be written back
    // after its slot is deleted.
    gameStarted = false;
    lastJSON = '';
    if (!db) { resolve(true); return; }
    try {
      const tx = db.transaction('slots', 'readwrite');
      tx.objectStore('slots').delete(SLOT_NAME);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

function readSlot(key: string): Promise<SaveData | null> {
  return new Promise((resolve) => {
    if (!db) { resolve(null); return; }
    try {
      const req = db.transaction('slots').objectStore('slots').get(key);
      req.onsuccess = () => resolve(validateSaveData(req.result) ? req.result : null);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

/** 导出同一浏览器来源中的自然与奇观世界，供域名迁移和离线备份。 */
export async function exportWorldBackup(): Promise<SaveBackup | null> {
  if (!db) return null;
  if (gameStarted) {
    const result = await saveGame(true);
    if (result === 'busy') {
      await new Promise(resolve => setTimeout(resolve, 100));
      await saveGame(true);
    }
  }
  const [fantasy, natural] = await Promise.all([readSlot(SLOT_KEYS.fantasy), readSlot(SLOT_KEYS.natural)]);
  const worlds = [];
  if (fantasy) worlds.push({ slot: 'fantasy' as const, data: fantasy });
  if (natural) worlds.push({ slot: 'natural' as const, data: natural });
  return worlds.length ? createSaveBackup(worlds) : null;
}

/** 校验完整文件后才覆盖对应 slot；返回首个世界，供页面切换到已导入世界。 */
export async function importWorldBackup(value: unknown): Promise<{ imported: number; slot: WorldSlot; seed: number } | null> {
  if (!db) return null;
  const worlds = parseSaveBackup(value, FANTASY_WORLD ? 'fantasy' : 'natural');
  if (!worlds) return null;
  for (const world of worlds) {
    if (!await writeIndexedRecord(db, 'slots', SLOT_KEYS[world.slot], world.data)) return null;
    try { localStorage.setItem(world.slot === 'fantasy' ? 'mc_seed' : 'mc_seed_natural', String(world.data.seed)); } catch { /* 忽略 */ }
  }
  const first = worlds[0];
  return { imported: worlds.length, slot: first.slot, seed: first.data.seed };
}

/* —— 把读到的存档应用到游戏状态（须在区块大量生成前调用）—— */
export function applySaveData(d: unknown) {
  if (!validateSaveData(d) || !compatibleWorldStyle(d)) return false;
  // 区块编辑记录：先回填，后续 getChunk 生成时会幂等回放
  const edits = deserializeEdits(d.edits);
  chunkEdits.clear();
  for (const [k, v] of edits) chunkEdits.set(k, v);
  // 箱子内容物（chest.ts 注册的恢复钩子）
  try { globalThis.__chestRestorer?.(d.chests); } catch (e) { /* 忽略 */ }
  // 熔炉状态（furnace.ts 注册的恢复钩子；ver1 旧档无此字段 → 全部为空，即迁移语义）
  try { globalThis.__furnaceRestorer?.(d.furnaces); } catch (e) { /* 忽略 */ }
  // 实体快照（entities.ts 注册的恢复钩子；ver1 旧档无此字段 → 不恢复，按世界规则重新生成）
  try { globalThis.__mobRestorer?.(d.entities); } catch (e) { /* 忽略 */ }
  // 流体流动层级（旧档/无字段 → 空表，重载后此前的流动格按源处理）
  deserializeFluidFlow(d.fluid);
  // 状态效果（effects.ts 注册的恢复钩子；旧档/无字段 → 效果清空，与旧行为一致）
  try { globalThis.__effectsRestorer?.(d.effects); } catch (e) { /* 忽略 */ }
  // 玩家状态
  if (d.player) {
    player.pos.set(d.player.x, d.player.y, d.player.z);
    player.vel.set(0, 0, 0);
    player.yaw = d.player.yaw || 0;
    player.pitch = d.player.pitch || 0;
    player.health = d.player.health ?? 20;
    player.hunger = d.player.hunger ?? 20;
    // 饱和度：旧档无该字段按原版初始值 5；任何时候不超过饥饿值（官方 Hunger）
    player.saturation = Math.min(player.hunger, d.player.saturation ?? 5);
    player.air = d.player.air ?? 10;
    // 经验：旧档无该字段 → 0（迁移语义）
    setXpTotal(d.player.xp ?? 0);
  }
  const inv = deserializeSlots(d.inv);
  for (let i = 0; i < 9; i++) {
    slots[i] = inv[i];
    // 旧档迁移：工具/盔甲无 dur 字段时，初始化为最大耐久
    const s = slots[i];
    if (s && s.dur === undefined) {
      const dur = durabilityFor(s.type);
      if (dur > 0) s.dur = dur;
    }
  }
  // 装备槽（旧档无该字段 → 全部为空；缺 dur 的护甲按最大耐久补）
  const armorInv = deserializeSlots(d.armor, 4);
  for (const s of armorInv) {
    if (s && s.dur === undefined) {
      const dur = durabilityFor(s.type);
      if (dur > 0) s.dur = dur;
    }
  }
  setArmorSlots(armorInv);
  const cursor = deserializeSlots(d.cursorStack ? [d.cursorStack] : [], 1)[0];
  if (cursor) {
    if (cursor.dur === undefined) {
      const dur = durabilityFor(cursor.type);
      if (dur > 0) cursor.dur = dur;
    }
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
  // 物品栏 UI 与手持模型在 main.ts 存档应用后统一刷新
  pendingSavedSelection = d.sel ?? 0;
  _setCreative(!!d.creative);
  if (typeof d.dayTime === 'number') _setDayTime(((d.dayTime % 24000) + 24000) % 24000);
  if (d.weather) { _setWeather(d.weather); _setWeatherT(9999); const tg = weatherTarget(d.weather); if (tg) Object.assign(wCur, tg); }
  if (d.respawn) setRespawnPos({ x: d.respawn.x, y: d.respawn.y, z: d.respawn.z });
  clearSaveDirty();
  lastJSON = '';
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
