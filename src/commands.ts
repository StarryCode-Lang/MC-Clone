/* 我的世界 — 网页版
 * 命令系统（Day21）：'/' 打开命令条，Enter 执行。
 *  - parseCommand 纯函数（token 化 + 参数校验），executeCommand 结算副作用。
 *  - /give 按物品名（中/英）匹配 —— nameOf 表即权威；/time /gamemode /tp /weather /xp /kill /heal。
 *  - 命令条是模块自建 DOM（不进 index.html），Esc / 失焦关闭；执行结果走 showToast。
 *  - 仅单人本地：无权限体系（官方 Cheat Switch 语义省略）。
 */
import { T, SEED, _setDayTime, creative, _setCreative, dead, dayTime, dayCount, params } from './config';
import { player } from './player';
import { ITEMS, BLOCKS, BLOCK_EN, isItem, nameOf } from './blocks';
import { getBlock, setBlock } from './world';
// 命名空间导入：批量 API 只在真实 world 存在；契约桩（stub）里没有这两个导出也不会崩。
import * as worldBatch from './world';
/** R9 A/B 开关：?fillbatch=0 关闭批量语义，用于对照实测（默认开）。 */
const FILL_BATCH = params.get('fillbatch') !== '0' && typeof worldBatch.beginBlockBatch === 'function';
const batchBegin = () => { if (FILL_BATCH) worldBatch.beginBlockBatch!(); };
const batchEnd = () => { if (FILL_BATCH) worldBatch.endBlockBatch!(); };
import { spawnDrop } from './fx';
import { addItem, selIdx, slots, updateHotbar } from './inventory';
import { setRespawnPos } from './player';
import { setArmorSlots, armorSlots } from './armor';
import { addXp, setXpTotal, xpForLevel } from './experience';
import { damage } from './survival';
import { showToast } from './creative';
import { releaseGameInput } from './input';
import { closePanelAndResume, markPanelOpen, registerPanel } from './ui/panels';
import { markSaveDirty } from './savedata';
import { wonderCompassTarget } from './wonders/wonder_r28_compass';
import { buriedLocate } from './wonders/wonder_r33_buried';
import { surveyText, surveyWorld, SURVEY_KINDS } from './wonders/wonder_r37_survey';
import { gameRules } from './config';
import { statsText } from './stats';
import { _setWeather } from './weather';
import { addEffect, clearEffects } from './effects';
import { setDifficulty } from './mobrules';
import { ENCHANTS, enchantDef, enchantsConflict } from './enchants';
import { killMob, mobs, spawnMobAt } from './entities';
import { locateStructure } from './worldgen';
import { RECIPES } from './crafting'; // R62：/recipe give 的配方目录（crafting 不反向依赖 commands；input→commands→crafting→input 的环内双方均延迟使用绑定，安全）

/* —— 命令 II（D87）状态与白名单 —— */
/** /sethome 的家点（D103 起随存档持久化，重载后仍可用）。 */
let homePos: { x: number; y: number; z: number } | null = null;
/** 家点只读访问（D182 指南针右键指向家点；无家点返回 null）。 */
export function getHomePos(): { x: number; y: number; z: number } | null { return homePos; }
/** 全部命令名（Tab 补全与 /help 的唯一来源）。 */
const COMMANDS: readonly string[] = [
  'help', 'stats', 'feed', 'day', 'night', 'gamerule', 'time', 'gamemode', 'tp', 'weather', 'xp', 'give',
  'kill', 'heal', 'enchant', 'seed', 'wonders', 'difficulty', 'summon', 'effect', 'sethome', 'home', 'locate', 'title', 'say',
  'setblock', 'fill', 'clone', 'clear', 'spawnpoint', 'recipe', // R62 /recipe give
  'playsound', // R65 /playsound <sound> [volume]
];
/** 可召唤的生物（含第三轮新增；坐标可选，缺省玩家位置）。 */
const SUMMONABLE: ReadonlySet<string> = new Set([
  'zombie', 'skeleton', 'creeper', 'witch', 'cow', 'pig', 'sheep', 'chicken', 'villager', 'rabbit',
  'wolf', 'irongolem', 'spider', 'phantom', 'cat', 'pillager', 'husk', 'stray', 'drowned', // R9-F D267 变体
  'guardian', 'fox', 'bee', // R10 D287-299 守卫者/狐狸/蜜蜂
  'slime', // R12-A D343 史莱姆
  'horse', 'donkey', // R13-A D375 马/驴
  'vindicator', 'polar_bear', // R13-B/C 卫道士/北极熊（R80 口径统一：'polarbear' → 'polar_bear'）
  'armorstand', 'wanderer', // R14 盔甲架/流浪商人
  'bat', 'mooshroom', 'glow_squid', 'dolphin', // R80 生物点亮与繁殖接线（主世界被动族）
  // 第10波：六种补全敌对生物 + 骷髅骑士复合体（刷怪笼/陷阱产物的调试入口）
  'elder_guardian', 'cave_spider', 'silverfish', 'endermite', 'illusioner', 'giant', 'skeleton_horseman',
  // R83 下界深化
  'piglin', 'piglin_brute',
]);
/** /effect 可用的效果 id（清除走 /effect clear）。 */
const EFFECT_IDS: ReadonlySet<string> = new Set(['poison', 'regeneration', 'absorption', 'hunger', 'speed', 'strength', 'weakness', 'badOmen', 'heroVillage', 'nausea', 'waterBreathing', 'nightVision', 'slowFalling', 'jumpBoost', 'invisibility', 'slowness', 'instantDamage', 'haste',
  // 第6波缺失效果补全 + 潮涌/1.21 药水效果（/effect 入口）
  'fireres', 'blindness', 'darkness', 'saturation', 'healthBoost', 'glowing', 'luck', 'conduitPower', 'windCharged', 'weaving', 'oozing', 'infested',
  'mining_fatigue']); // 第10波：远古守卫者诅咒效果（/effect 入口）

/* —— 家点存档钩子（save.ts 经全局钩子调用，避免 save→commands 的循环依赖）—— */
function serializeHome(): [number, number, number] | undefined {
  return homePos ? [homePos.x, homePos.y, homePos.z] : undefined;
}
function restoreHome(v: unknown): void {
  homePos = null;
  if (!Array.isArray(v) || v.length !== 3) return;
  const [x, y, z] = v as unknown[];
  if (![x, y, z].every(n => typeof n === 'number' && Number.isFinite(n))) return;
  homePos = { x: x as number, y: y as number, z: z as number };
}
(globalThis as Record<string, unknown>).__homeSerializer = serializeHome;
(globalThis as Record<string, unknown>).__homeRestorer = restoreHome;

export interface ParsedCommand { cmd: string; args: string[] }
export interface CmdResult { ok: boolean; msg: string }

/** 命令词法：/cmd a b c → { cmd: 'cmd', args: [a,b,c] }；非 '/' 开头或空 → null。 */
export function parseCommand(line: string): ParsedCommand | null {
  const t = line.trim();
  if (!t.startsWith('/') || t.length < 2) return null;
  const parts = t.slice(1).split(/\s+/);
  return { cmd: parts[0]!.toLowerCase(), args: parts.slice(1) };
}

/** 物品名匹配（中文名精确 → 英文名不区分大小写 → id 直填）。返回物品 ID 或 0。 */
export function findItemIdByName(name: string): number {
  const q = name.trim();
  if (!q) return 0;
  if (/^\d+$/.test(q)) { const id = +q; return isItem(id) && ITEMS[id] ? id : 0; }
  for (const [id, def] of Object.entries(ITEMS)) if (def.name === q) return +id;
  const lower = q.toLowerCase();
  for (const [id, def] of Object.entries(ITEMS)) if ((def.en ?? '').toLowerCase() === lower) return +id;
  return 0;
}

function num(s: string | undefined): number | null {
  if (s === undefined || !/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

/** 方块名匹配（中文名精确 → 英文名忽略大小写 → 数字 id）。返回方块 ID 或 -1。
 *  R9-C：/setblock /fill /clone 的 <block> 参数。 */
export function findBlockIdByName(name: string): number {
  const q = name.trim();
  if (!q) return -1;
  if (q === '空气' || q.toLowerCase() === 'air') return 0; // 空气没有 BLOCKS 条目，单独放行
  if (/^\d+$/.test(q)) { const id = +q; return id === 0 ? 0 : (id > 0 && id < 256 && BLOCKS[id] ? id : -1); }
  for (const [id, def] of Object.entries(BLOCKS)) if (def.name === q) return +id;
  const lower = q.toLowerCase();
  for (const [id, def] of Object.entries(BLOCKS)) if ((def.en ?? BLOCK_EN[+id] ?? '').toLowerCase() === lower) return +id;
  return -1;
}
/** 方块 ID → 展示名（空气无注册项，单独显示）。 */
const blockLabel = (id: number): string => id === 0 ? '空气' : nameOf(id);

/** 坐标 token：绝对数字 / `~` / `~5` / `~-3`（相对当前分量）。R62 导出供契约直测（/tp /setblock /fill /clone /spawnpoint 共用）。 */
export function relCoord(tok: string | undefined, cur: number): number | null {
  if (tok === undefined) return null;
  if (tok === '~') return cur;
  if (tok.startsWith('~')) { const d = num(tok.slice(1)); return d === null ? null : cur + d; }
  return num(tok);
}

/** /fill /clone 的官方体积上限（32768 格）。 */
const BUILD_LIMIT = 32768;

/** 执行命令。副作用直接落（时间/模式/位置/天气/经验/生命/给物）。 */
export function executeCommand(line: string): CmdResult {
  const p = parseCommand(line);
  if (!p) return { ok: false, msg: T('cmdUnknown').replace('{0}', line) };
  const { cmd, args: args0 } = p;
  let args = args0; // R8-B D229：/effect 首参选择器剥离需要重绑
  if (cmd === 'help') return { ok: true, msg: T('cmdHelp') };
  if (cmd === 'stats') return { ok: true, msg: statsText() };
  if (cmd === 'feed') {
    player.hunger = 20; player.saturation = 5;
    markSaveDirty();
    return { ok: true, msg: 'feed -> 20' };
  }
  if (cmd === 'day') { _setDayTime(0); return { ok: true, msg: 'time = 0' }; }
  if (cmd === 'night') { _setDayTime(13000); return { ok: true, msg: 'time = 13000' }; }
  if (cmd === 'gamerule') {
    const key = args[0] ?? '';
    // R8-B D234 官方 randomTickSpeed：作物随机刻倍率（0 = 停止生长，默认 1；数值型规则不入档）
    if (key === 'randomTickSpeed') {
      const v = num(args[1]) ?? 1;
      if (v < 0 || v > 4096) return { ok: false, msg: T('cmdHelp') };
      (globalThis as Record<string, unknown>).__randomTickSpeed = v;
      return { ok: true, msg: `randomTickSpeed = ${v}` };
    }
    // R62 官方 doFireTick：火焰蔓延开关。config.gameRules 不含该键（config.ts/save.ts 均在 R62
    // 白名单外），先以 __doFireTick 全局门面落地（同 __randomTickSpeed 先例，默认未设置 = 开）；
    // 火焰 tick 系统接入处与 save.ts rules 序列化接线时改读/接管该值。
    if (key === 'doFireTick') {
      const val = (args[1] ?? '').toLowerCase();
      if (val !== 'true' && val !== 'false') return { ok: false, msg: T('cmdHelp') };
      (globalThis as Record<string, unknown>).__doFireTick = val === 'true';
      markSaveDirty();
      return { ok: true, msg: `doFireTick = ${val}` };
    }
    const val = (args[1] ?? '').toLowerCase();
    if ((key !== 'keepInventory' && key !== 'doDaylightCycle' && key !== 'doMobSpawning' && key !== 'doMobLoot') || (val !== 'true' && val !== 'false')) return { ok: false, msg: T('cmdHelp') };
    gameRules[key as 'keepInventory' | 'doDaylightCycle' | 'doMobSpawning' | 'doMobLoot'] = val === 'true';
    markSaveDirty(); // D103：规则随存档持久化
    return { ok: true, msg: key + ' = ' + val };
  }
  if (cmd === 'time') {
    // D151 官方 /time set 别名：day/noon/sunset/night/midnight/sunrise
    const alias: Record<string, number> = { day: 1000, noon: 6000, sunset: 12000, night: 13000, midnight: 18000, sunrise: 23000 };
    const a = alias[(args[1] ?? '').toLowerCase()];
    const v = a !== undefined ? a : num(args[1]);
    // R8-B D232 官方 /time query daytime|day|gametime
    if (args[0] === 'query') {
      const q = (args[1] ?? '').toLowerCase();
      if (q === 'daytime') return { ok: true, msg: `daytime = ${Math.floor(dayTime % 24000)}` };
      if (q === 'day') return { ok: true, msg: `day = ${dayCount + 1}` };
      if (q === 'gametime') return { ok: true, msg: `gametime = ${(dayCount + 1) * 24000 + Math.floor(dayTime % 24000)}` };
      return { ok: false, msg: T('cmdHelp') };
    }
    if (args[0] !== 'set' || v === null || v < 0 || v > 24000) return { ok: false, msg: T('cmdHelp') };
    _setDayTime(v);
    return { ok: true, msg: `time = ${v}` };
  }
  if (cmd === 'gamemode') {
    // D154 官方缩写：c = creative、s = survival（/gamemode @s creative 的本项目近似）
    const mode = (args[0] ?? '').toLowerCase();
    const norm = mode === 'c' ? 'creative' : mode === 's' ? 'survival' : mode;
    if (norm !== 'survival' && norm !== 'creative') return { ok: false, msg: T('cmdHelp') };
    setGamemode(norm === 'creative');
    return { ok: true, msg: 'gamemode = ' + norm };
  }
  if (cmd === 'tp') {
    // R8-B D230 官方相对坐标：~ / ~5 / ~-3（相对当前分量），绝对值混用合法
    // （R62：收敛到共享 relCoord——与 /setblock /fill /clone 同一实现，语义不变）
    const x = relCoord(args[0], player.pos.x), y = relCoord(args[1], player.pos.y), z = relCoord(args[2], player.pos.z);
    if (x === null || y === null || z === null || y < -64 || y > 512) return { ok: false, msg: T('cmdHelp') };
    player.pos.set(Math.floor(x) + 0.5, y, Math.floor(z) + 0.5);
    player.vel.set(0, 0, 0);
    return { ok: true, msg: `tp → ${Math.floor(x) + 0.5} ${y} ${Math.floor(z) + 0.5}` };
  }
  if (cmd === 'weather') {
    const w = (args[0] ?? '').toLowerCase();
    if (w !== 'clear' && w !== 'rain' && w !== 'thunder') return { ok: false, msg: T('cmdHelp') }; // R8-B D231 官方雷暴档
    _setWeather(w);
    return { ok: true, msg: `weather = ${w}` };
  }
  if (cmd === 'xp') {
    // R62 官方子命令化：/xp add <amount> / /xp set <level>（等级 L ⇔ 累计经验 xpForLevel(L)）；
    // 原有 /xp <amount> 纯加法保留兼容
    const sub = (args[0] ?? '').toLowerCase();
    if (sub === 'add') {
      const v = num(args[1]);
      if (v === null || v <= 0 || v > 100000) return { ok: false, msg: '/xp add <amount>' };
      const got = addXp(Math.floor(v)); // 实际入账（修补附魔会分摊，返回真实增量）
      return { ok: true, msg: `xp +${got}` };
    }
    if (sub === 'set') {
      const lv = num(args[1]);
      if (lv === null || lv < 0 || lv > 10000) return { ok: false, msg: '/xp set <level>' };
      setXpTotal(xpForLevel(Math.floor(lv)));
      return { ok: true, msg: `xp level = ${Math.floor(lv)}` };
    }
    const v = num(args[0]);
    if (v === null || v <= 0 || v > 100000) return { ok: false, msg: T('cmdHelp') };
    addXp(Math.floor(v));
    return { ok: true, msg: `xp +${Math.floor(v)}` };
  }
  if (cmd === 'give') {
    const id = findItemIdByName(args[0] ?? '');
    const n = num(args[1]) ?? 1;
    if (!id || n < 1 || n > 64) return { ok: false, msg: T('cmdHelp') };
    let left = Math.floor(n);
    while (left > 0) { if (!addItem(id)) break; left--; }
    return { ok: left < Math.floor(n), msg: left < Math.floor(n) ? `${nameOf(id)} ×${Math.floor(n) - left}` : T('cmdUnknown').replace('{0}', args[0] ?? '') };
  }
  if (cmd === 'recipe') {
    // R62 官方 /recipe give <all|配方名>：解锁配方书（配方全亮）。crafted 私有集经 crafting 的
    // __craftedSerializer/__craftedRestorer 全局钩子读写（不入 crafted 模块内部；存档走既有钩子）。
    if ((args[0] ?? '').toLowerCase() !== 'give') return { ok: false, msg: '/recipe give <all|配方名>' };
    const g = globalThis as Record<string, unknown>;
    const ser = g.__craftedSerializer as (() => unknown) | undefined;
    const restore = g.__craftedRestorer as ((v: unknown) => void) | undefined;
    if (typeof ser !== 'function' || typeof restore !== 'function') return { ok: false, msg: 'recipe: 配方系统未就绪' };
    const cur = new Set<number>(Array.isArray(ser()) ? (ser() as unknown[]).filter((x): x is number => typeof x === 'number') : []);
    const target = args.slice(1).join(' ').trim(); // 多词英文名（官方引号语义的简化：余参全拼）
    if (target.toLowerCase() === 'all') {
      for (const r of RECIPES) cur.add(r.out);
      restore([...cur]);
      markSaveDirty();
      return { ok: true, msg: `recipe give all → 配方书已全亮（${cur.size} 项）` };
    }
    const id = findItemIdByName(target);
    if (!id) return { ok: false, msg: `recipe: 未知配方 ${target || '(空)'}` };
    cur.add(id);
    restore([...cur]);
    markSaveDirty();
    return { ok: true, msg: `recipe give ${nameOf(id)} → 已解锁` };
  }
  // —— R9-C 建造类命令：/setblock /fill /clone（官方语义；单人本地无权限体系）——
  if (cmd === 'setblock') {
    const x = relCoord(args[0], player.pos.x), y = relCoord(args[1], player.pos.y), z = relCoord(args[2], player.pos.z);
    const id = findBlockIdByName(args[3] ?? '');
    const mode = (args[4] ?? 'replace').toLowerCase();
    if (x === null || y === null || z === null || id < 0 || (mode !== 'replace' && mode !== 'keep' && mode !== 'destroy')) {
      return { ok: false, msg: '/setblock <x> <y> <z> <block> [replace|keep|destroy]' };
    }
    const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
    if (by < 1 || by >= 512) return { ok: false, msg: 'setblock: y 超出 1-511' };
    const old = getBlock(bx, by, bz);
    if (mode === 'keep' && old !== 0) return { ok: false, msg: `setblock: ${bx} ${by} ${bz} 已有方块（keep）` };
    if (mode === 'destroy' && old !== 0 && old !== id) spawnDrop(bx + 0.5, by + 0.5, bz + 0.5, old);
    setBlock(bx, by, bz, id);
    markSaveDirty();
    return { ok: true, msg: `setblock ${bx} ${by} ${bz} → ${blockLabel(id)}` };
  }
  if (cmd === 'fill') {
    const x1 = relCoord(args[0], player.pos.x), y1 = relCoord(args[1], player.pos.y), z1 = relCoord(args[2], player.pos.z);
    const x2 = relCoord(args[3], player.pos.x), y2 = relCoord(args[4], player.pos.y), z2 = relCoord(args[5], player.pos.z);
    const id = findBlockIdByName(args[6] ?? '');
    const mode = (args[7] ?? 'replace').toLowerCase();
    const modes = ['replace', 'destroy', 'keep', 'hollow', 'outline'];
    if (x1 === null || y1 === null || z1 === null || x2 === null || y2 === null || z2 === null || id < 0 || !modes.includes(mode)) {
      return { ok: false, msg: '/fill <x1> <y1> <z1> <x2> <y2> <z2> <block> [replace|destroy|keep|hollow|outline]' };
    }
    const ax = Math.min(Math.floor(x1), Math.floor(x2)), bx = Math.max(Math.floor(x1), Math.floor(x2));
    const ay = Math.min(Math.floor(y1), Math.floor(y2)), by = Math.max(Math.floor(y1), Math.floor(y2));
    const az = Math.min(Math.floor(z1), Math.floor(z2)), bz = Math.max(Math.floor(z1), Math.floor(z2));
    if (ay < 1 || by >= 512) return { ok: false, msg: 'fill: y 超出 1-511' };
    const vol = (bx - ax + 1) * (by - ay + 1) * (bz - az + 1);
    if (vol > BUILD_LIMIT) return { ok: false, msg: `fill: 体积 ${vol} 超过上限 ${BUILD_LIMIT}` };
    let changed = 0;
    batchBegin(); // R9：批量会话——列摘要/光照按区块各算一次，其余语义逐格保留
    try {
      for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) {
        const edge = x === ax || x === bx || y === ay || y === by || z === az || z === bz;
        const old = getBlock(x, y, z);
        if (mode === 'hollow') {
          // 官方 hollow：外壳填目标方块、内部清空
          if (edge) { if (old !== id) { setBlock(x, y, z, id); changed++; } }
          else if (old !== 0) { setBlock(x, y, z, 0); changed++; }
          continue;
        }
        if (mode === 'outline' && !edge) continue;       // 官方 outline：只填外壳、内部不动
        if (mode === 'keep' && old !== 0) continue;      // 官方 keep：只填空气
        if (mode === 'destroy' && old !== 0 && old !== id) spawnDrop(x + 0.5, y + 0.5, z + 0.5, old);
        if (old !== id) { setBlock(x, y, z, id); changed++; }
      }
    } finally { batchEnd(); }
    markSaveDirty();
    return { ok: true, msg: `fill ${vol} 格（改动 ${changed}）` };
  }
  if (cmd === 'clone') {
    const src = [0, 1, 2, 3, 4, 5].map(i => relCoord(args[i], i % 3 === 0 ? player.pos.x : i % 3 === 1 ? player.pos.y : player.pos.z));
    const dst = [0, 1, 2].map(i => relCoord(args[6 + i], i === 0 ? player.pos.x : i === 1 ? player.pos.y : player.pos.z));
    const mode = (args[9] ?? 'replace').toLowerCase();
    if (src.some(v => v === null) || dst.some(v => v === null) || (mode !== 'replace' && mode !== 'masked')) {
      return { ok: false, msg: '/clone <x1> <y1> <z1> <x2> <y2> <z2> <dx> <dy> <dz> [replace|masked]' };
    }
    const ax = Math.min(Math.floor(src[0]!), Math.floor(src[3]!)), bx = Math.max(Math.floor(src[0]!), Math.floor(src[3]!));
    const ay = Math.min(Math.floor(src[1]!), Math.floor(src[4]!)), by = Math.max(Math.floor(src[1]!), Math.floor(src[4]!));
    const az = Math.min(Math.floor(src[2]!), Math.floor(src[5]!)), bz = Math.max(Math.floor(src[2]!), Math.floor(src[5]!));
    if (ay < 1 || by >= 512) return { ok: false, msg: 'clone: 源区域 y 超出 1-511' };
    const vol = (bx - ax + 1) * (by - ay + 1) * (bz - az + 1);
    if (vol > BUILD_LIMIT) return { ok: false, msg: `clone: 体积 ${vol} 超过上限 ${BUILD_LIMIT}` };
    const dx = Math.floor(dst[0]!) - ax, dy = Math.floor(dst[1]!) - ay, dz = Math.floor(dst[2]!) - az;
    // 先快照再写，允许源与目标重叠（官方行为）
    const snap = new Uint16Array(vol); // 第0波：快照携带 u16 方块 ID（整格 ext 块 >255 不截断）
    let n = 0;
    for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) snap[n++] = getBlock(x, y, z);
    let changed = 0;
    n = 0;
    batchBegin(); // R9：clone 与 fill 同一批量语义（先快照后写，源目标可重叠）
    try {
      for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) {
        const t = snap[n++];
        const tx = x + dx, ty = y + dy, tz = z + dz;
        if (ty < 1 || ty >= 512) continue;
        if (mode === 'masked' && getBlock(tx, ty, tz) !== 0) continue;
        if (getBlock(tx, ty, tz) !== t) { setBlock(tx, ty, tz, t); changed++; }
      }
    } finally { batchEnd(); }
    markSaveDirty();
    return { ok: true, msg: `clone ${vol} 格 → ${dx >= 0 ? '+' : ''}${dx} ${dy >= 0 ? '+' : ''}${dy} ${dz >= 0 ? '+' : ''}${dz}（改动 ${changed}）` };
  }
  // —— R9-E 命令 III：/clear（清空背包+盔甲；官方 <item> 过滤参数不实现——边界）与 /spawnpoint（相对坐标）——
  if (cmd === 'clear') {
    let n = 0;
    for (let i = 0; i < slots.length; i++) { const s = slots[i]; if (s) { n += s.count; slots[i] = null; } }
    for (let i = 0; i < 4; i++) { const s = armorSlots[i]; if (s) { n += s.count; armorSlots[i] = null; } }
    setArmorSlots(armorSlots); // 触发盔甲栏 UI/属性刷新（数组就地清空后重挂）
    updateHotbar();
    markSaveDirty();
    return { ok: true, msg: n ? `/clear → 清除 ${n} 件物品` : '/clear：背包已空' };
  }
  if (cmd === 'spawnpoint') {
    const x = relCoord(args[0], player.pos.x), y = relCoord(args[1], player.pos.y), z = relCoord(args[2], player.pos.z);
    const px = Math.floor(x ?? player.pos.x) + 0.5, py = Math.floor(y ?? player.pos.y), pz = Math.floor(z ?? player.pos.z) + 0.5;
    if (py < 1 || py >= 512) return { ok: false, msg: 'spawnpoint: y 超出 1-511' };
    setRespawnPos({ x: px, y: py, z: pz });
    markSaveDirty();
    return { ok: true, msg: T('respawnSet') };
  }
  if (cmd === 'kill' && (args[0] ?? '').startsWith('@e')) {    // D142 官方 /kill @e：清除全部生物（含被动；掉落与经验按常规结算）；R8-B D229 经选择器入口
    // R62 官方扩展 @e[type=<mob>]：按类型清除（简化：type 匹配 + 全清/按类清；已在死亡动画中的跳过）
    const sel = args[0]!;
    const selm = /^@e(?:\[type=([^\]]*)\])?$/.exec(sel);
    if (!selm || selm[1] === '') return { ok: false, msg: '/kill [@e|@e[type=<mob>]]' };
    const killType = selm[1];
    let n = 0;
    for (const m of mobs) if (m.dying === undefined && (killType === undefined || m.type === killType)) { killMob(m); n++; }
    return { ok: true, msg: `kill ${sel} → ${n}` };
  }
  if (cmd === 'kill') {
    if (!dead) damage(1000, 'causeCommand');
    return { ok: true, msg: 'kill' };
  }
  if (cmd === 'heal') {
    player.health = 20;
    markSaveDirty();
    return { ok: true, msg: 'heal → 20' };
  }
  if (cmd === 'enchant') {
    // D119：手持物附魔（/enchant <附魔id|key> [等级]；等级钳到上限，互斥与铁砧一致）
    const held = slots[selIdx];
    if (!held) return { ok: false, msg: 'enchant: hold an item first' };
    const key = (args[0] ?? '').toLowerCase();
    const def = /^d+$/.test(key) ? enchantDef(Number(key)) : ENCHANTS.find(e => e.key === key || e.zh === (args[0] ?? ''));
    if (!def) return { ok: false, msg: 'enchant: unknown enchantment ' + key };
    const lv = Math.max(1, Math.min(def.max, num(args[1]) ?? 1));
    // 官方 /enchant：附魔不适用于该物品类型时拒绝（enchants 注册表 kinds 与物品 kind 对齐）
    const heldKind = held.type !== undefined ? (ITEMS[held.type]?.kind ?? '') : '';
    if (!def.kinds.includes(heldKind)) return { ok: false, msg: 'enchant: ' + def.zh + ' cannot apply to this item' };
    // 附魔扁平存储 [id, lv, ...]：互斥与既有效率检查后经 enchants 的 flatSet 语义就地写入
    const ench = held.ench ?? [];
    for (let i = 0; i + 1 < ench.length; i += 2) {
      if (enchantsConflict(ench[i], def.id)) return { ok: false, msg: 'enchant: conflicts with existing ' + def.zh };
      if (ench[i] === def.id) { ench[i + 1] = Math.max(ench[i + 1], lv); held.ench = ench; return { ok: true, msg: def.zh + ' ' + lv }; }
    }
    ench.push(def.id, lv);
    held.ench = ench;
    markSaveDirty();
    return { ok: true, msg: def.zh + ' ' + lv };
  }
  // —— 命令 II（D87）——
  if (cmd === 'seed') return { ok: true, msg: `seed = ${SEED}
` + surveyText(Math.floor(player.pos.x), Math.floor(player.pos.z)) }; // R37 世界普查
  if (cmd === 'wonders') {
    // R37 /wonders：全地标图鉴（发现 + 未发现清单）
    const px = Math.floor(player.pos.x), pz = Math.floor(player.pos.z);
    // 全量普查此前跑了两遍（surveyWorld + surveyText 内部再来一遍）→ 只算一次并复用
    const entries = surveyWorld(px, pz);
    const foundSet = new Set(entries.map(e => e.kind));
    const unfound = SURVEY_KINDS.filter(k => !foundSet.has(k)); // Set 判定：此前 52×52 次字符串比较
    let msg = surveyText(px, pz, undefined, entries);
    if (unfound.length) msg += `\n未发现：${unfound.join('、')}`;
    return { ok: true, msg };
  }
  if (cmd === 'difficulty') {
    const d = (args[0] ?? '').toLowerCase();
    const map: Record<string, number> = { peaceful: 0, easy: 1, normal: 2, hard: 3 };
    if (!(d in map)) return { ok: false, msg: 'difficulty: peaceful / easy / normal / hard' };
    setDifficulty(map[d]);
    return { ok: true, msg: 'difficulty = ' + d };
  }
  if (cmd === 'summon') {
    // R65 官方 /summon <type> [x y z]：坐标可选——3 参沿用旧 x z 口径（缺 y 落地生成），
    // 4 参 x y z 三维齐全（官方在精确坐标生成，落地生成后覆写高度；spawnMobAt 只认 x/z 列）。
    // 相对坐标 ~ / ~N / 绝对值混用走共享 relCoord（与 /tp 同实现）。
    const bad = T('cmdSummon').replace('{0}', [...SUMMONABLE].join(' / '));
    const type = (args[0] ?? '').toLowerCase();
    if (!SUMMONABLE.has(type)) return { ok: false, msg: bad };
    if (args.length > 4) return { ok: false, msg: bad };
    const x = relCoord(args[1], player.pos.x), z = relCoord(args[2], player.pos.z);
    if (args.length === 4) {
      const y = relCoord(args[2], player.pos.y), z3 = relCoord(args[3], player.pos.z);
      if (x === null || y === null || z3 === null || y < 1 || y > 511) return { ok: false, msg: bad };
      const m = spawnMobAt(Math.floor(x), Math.floor(z3), type);
      m.pos.y = y;
      return { ok: true, msg: `summon ${type} @ ${Math.floor(x)} ${y} ${Math.floor(z3)}` };
    }
    if (args.length >= 3 && (x === null || z === null)) return { ok: false, msg: bad };
    const sx = x !== null ? Math.floor(x) : Math.floor(player.pos.x);
    const sz = z !== null ? Math.floor(z) : Math.floor(player.pos.z);
    spawnMobAt(sx, sz, type);
    return { ok: true, msg: `summon ${type} @ ${sx} ${sz}` };
  }
  if (cmd === 'effect') {
    // R8-B D229 官方 /effect <targets> <effect>：单人近似 —— 首参可为选择器（= 自己）
    if (resolveSelector(args[0]) !== null) { args = args.slice(1); }
    const id = (args[0] ?? '').toLowerCase();
    if (id === 'clear') {
      // R62：/effect clear [目标]——可选目标选择器参数（官方 /effect 只作用玩家，单人只认
      // @s/@p/@a；@e 与非选择器参数拒绝）。/effect @s clear 形式由上方选择器剥离天然支持。
      if (args[1] !== undefined && resolveSelector(args[1]) !== 'self') return { ok: false, msg: T('cmdEffect').replace('{0}', [...EFFECT_IDS, 'clear'].join(' / ')) };
      clearEffects();
      return { ok: true, msg: 'effect clear' };
    }
    const sec = num(args[1]) ?? 30;
    const amp = num(args[2]) ?? 0;
    if (!EFFECT_IDS.has(id) || sec < 1 || sec > 6000 || amp < 0 || amp > 4) return { ok: false, msg: T('cmdEffect').replace('{0}', [...EFFECT_IDS, 'clear'].join(' / ')) };
    addEffect(id, sec, amp);
    return { ok: true, msg: `effect ${id} ${sec}s${amp > 0 ? ' ×' + (amp + 1) : ''}` };
  }
  if (cmd === 'sethome') {
    homePos = { x: player.pos.x, y: player.pos.y, z: player.pos.z };
    markSaveDirty(); // D103：家点随存档持久化
    return { ok: true, msg: `sethome @ ${homePos.x.toFixed(0)} ${homePos.y.toFixed(0)} ${homePos.z.toFixed(0)}` };
  }
  if (cmd === 'home') {
    if (!homePos) return { ok: false, msg: T('cmdHome') };
    player.pos.set(homePos.x, homePos.y + 0.02, homePos.z);
    player.vel.set(0, 0, 0);
    return { ok: true, msg: `home → ${homePos.x.toFixed(0)} ${homePos.y.toFixed(0)} ${homePos.z.toFixed(0)}` };
  }
  if (cmd === 'say') {
    // R8-B D233 官方 /say：<sender> 文本 广播（单人 = 自己）
    const text = args.join(' ').trim();
    if (!text) return { ok: false, msg: '/say <text>' };
    showToast('<You> ' + text);
    return { ok: true, msg: '<You> ' + text };
  }
  if (cmd === 'title') {
    // R65 官方 /title <player> <title> [subtitle]：首参为选择器（@s/@p/@a 单人都指自己）时进入
    // 玩家模式——args[1] 为标题、余参拼接为副标题（标题+副标题分显示）；官方子命令形态
    // /title @s title|subtitle <text> 也认。非选择器首参保持 D228 旧口径（全参拼接为标题，
    // batch8a 契约依赖）；位置形态下若副标题恰为字面 title/subtitle 需改用子命令形态消歧。
    const sel = resolveSelector(args[0]);
    if (sel !== null) {
      const sub = (args[1] ?? '').toLowerCase();
      if (sub === 'title' || sub === 'subtitle') {
        const text = args.slice(2).join(' ').trim();
        if (!text) return { ok: false, msg: `/title <player> ${sub} <text>` };
        if (sub === 'title') showTitleOverlay(text);
        else showTitleOverlay('', text);
        return { ok: true, msg: text };
      }
      const title = args[1] ?? '';
      const subtitle = args.slice(2).join(' ').trim();
      if (!title) return { ok: false, msg: '/title <player> <title> [subtitle]' };
      showTitleOverlay(title, subtitle || undefined);
      return { ok: true, msg: subtitle ? `${title} | ${subtitle}` : title };
    }
    const text = args.join(' ').trim();
    if (!text) return { ok: false, msg: '/title <text>' };
    showTitleOverlay(text);
    return { ok: true, msg: text };
  }
  if (cmd === 'playsound') {
    // R65 官方 /playsound <sound> [volume]：播放注册音效（audio 的 PLAYSOUND_REGISTRY 经
    // __playsoundRegistry 全局钩子暴露——同 __craftedSerializer 先例；钩子缺失（老契约
    // audio 桩）时优雅降级为「音效系统未就绪」）。volume 为音量乘数，钳 0-10。
    const reg = (globalThis as Record<string, unknown>).__playsoundRegistry as Record<string, (v: number) => void> | undefined;
    const names = (globalThis as Record<string, unknown>).__playsoundNames as (() => string[]) | undefined;
    const name = (args[0] ?? '').toLowerCase();
    const fn = reg?.[name];
    if (typeof fn !== 'function') return { ok: false, msg: '/playsound <' + (typeof names === 'function' ? names().join('|') : 'sound') + '> [volume]' };
    const vol = num(args[1]) ?? 1;
    if (vol < 0 || vol > 10) return { ok: false, msg: '/playsound <sound> [volume 0-10]' };
    fn(vol);
    return { ok: true, msg: `playsound ${name} ×${vol}` };
  }
  if (cmd === 'locate') {
    const kind = (args[0] ?? '').toLowerCase();
    // R33：埋藏宝藏定位（extworldgen 海滩场址，独立于 locateStructure）
    if (kind === 'buriedTreasure') {
      const r2 = num(args[1]) ?? 8;
      if (r2 < 1 || r2 > 64) return { ok: false, msg: T('cmdLocate') };
      const hit = buriedLocate(Math.floor(player.pos.x), Math.floor(player.pos.z), r2 * 12);
      if (!hit) return { ok: true, msg: T('cmdLocateNone').replace('{0}', kind) };
      return { ok: true, msg: `buriedTreasure @ ${hit[0]} ${hit[1]}（${Math.round(Math.hypot(hit[0] - player.pos.x, hit[1] - player.pos.z))} 格）` };
    }
    // R28：奇观世界 /locate wonder —— 报告最近奇观地标（28 类，走 wonderCompassTarget 扫描）
    if (kind === 'wonder') {
      const t = wonderCompassTarget(Math.floor(player.pos.x), Math.floor(player.pos.z));
      if (!t) return { ok: true, msg: T('cmdLocateNone').replace('{0}', kind) };
      return { ok: true, msg: `${t.kind} @ ${t.x} ${t.z}（${t.dist} 格）` };
    }
    if (kind !== 'village' && kind !== 'igloo' && kind !== 'outpost' && kind !== 'wreck' && kind !== 'dungeon' && kind !== 'mineshaft' && kind !== 'monument' && kind !== 'stronghold' && kind !== 'ruinedPortal'
      && kind !== 'camp' && kind !== 'oceanRuin' && kind !== 'trailRuins' && kind !== 'trialChamber' && kind !== 'mansion'
      && kind !== 'fortress') return { ok: false, msg: T('cmdLocate') }; // R7-D D215 / R9-B 矿井 / 第16波 / R83 下界要塞
    const r = num(args[1]) ?? 8;
    if (r < 1 || r > 64) return { ok: false, msg: T('cmdLocate') };
    const hit = locateStructure(kind, Math.floor(player.pos.x), Math.floor(player.pos.z), r);
    if (!hit) return { ok: true, msg: T('cmdLocateNone').replace('{0}', kind) };
    return { ok: true, msg: `${kind} @ ${hit[0]} ${hit[1]}（${Math.round(Math.hypot(hit[0] - player.pos.x, hit[1] - player.pos.z))} 格）` };
  }
  return { ok: false, msg: T('cmdUnknown').replace('{0}', '/' + cmd) };
}

function setGamemode(v: boolean) {
  _setCreative(v);
  // creative.setCreative 处理 UI/飞行等（经动态解耦：直接调用会引环，走全局门面）
  (globalThis as { __setGameMode?: (on: boolean) => void }).__setGameMode?.(v);
}

/* —— Tab 补全（D103）：命令名与参数候选；同一行重复 Tab 循环候选 —— */
const GAMEMODE_ARGS = ['survival', 'creative'];
const WEATHER_ARGS = ['clear', 'rain', 'thunder'];
const DIFFICULTY_ARGS = ['peaceful', 'easy', 'normal', 'hard'];
const LOCATE_ARGS = ['village', 'igloo', 'outpost', 'wreck', 'dungeon', 'mineshaft', 'monument', 'stronghold', 'ruinedPortal', 'wonder', 'buriedTreasure',
  'camp', 'oceanRuin', 'trailRuins', 'trialChamber', 'mansion', 'fortress']; // R7-D D215 / R9-B 矿井 / R10-A 海底神殿 / 第16波探索结构四类 / R83 下界要塞
const GAMERULE_KEYS = ['keepInventory', 'doDaylightCycle', 'doMobSpawning', 'doMobLoot', 'randomTickSpeed', 'doFireTick']; // R8-B D234 数值型 + R9-E D265 掉落开关 + R62 火蔓延开关
const BOOL_ARGS = ['true', 'false'];

/** R65 /playsound 候选（audio 注册表经 __playsoundNames 全局钩子；钩子缺失时为空表）。 */
function playsoundNamePool(): readonly string[] {
  const f = (globalThis as Record<string, unknown>).__playsoundNames;
  return typeof f === 'function' ? (f as () => string[])() : [];
}

/** R62：配方书补全名（RECIPES 产物去重，模块加载期算一次）。 */
const RECIPE_NAMES: readonly string[] = [...new Set(RECIPES.map(r => nameOf(r.out)))];

function argCandidates(cmd: string, argIndex: number, tokens: readonly string[] = []): readonly string[] {
  switch (cmd) {
    case 'gamemode': return argIndex === 0 ? GAMEMODE_ARGS : [];
    case 'weather': return argIndex === 0 ? WEATHER_ARGS : [];
    case 'difficulty': return argIndex === 0 ? DIFFICULTY_ARGS : [];
    case 'locate': return argIndex === 0 ? LOCATE_ARGS : [];
    case 'summon': return argIndex === 0 ? [...SUMMONABLE] : [];
    case 'title': return argIndex === 0 ? ['@s'] : []; // R65 /title <player> 首参选择器
    case 'playsound': return argIndex === 0 ? playsoundNamePool() : []; // R65 音效名补全
    case 'effect': return argIndex === 0 ? [...EFFECT_IDS, 'clear'] : argIndex === 1 && tokens[1] === 'clear' ? ['@s'] : []; // R62 /effect clear [目标]
    case 'xp': return argIndex === 0 ? ['add', 'set'] : []; // R62 子命令化
    case 'recipe': return argIndex === 0 ? ['give'] : argIndex === 1 ? ['all', ...RECIPE_NAMES] : []; // R62
    case 'time': return argIndex === 0 ? ['set'] : [];
    case 'gamerule': return argIndex === 0 ? GAMERULE_KEYS : argIndex === 1 ? BOOL_ARGS : [];
    case 'give': return argIndex === 0 ? Object.values(ITEMS).map(d => d.name) : [];
    case 'setblock': return argIndex === 3 ? Object.values(BLOCKS).map(d => d.name) : argIndex === 4 ? ['replace', 'keep', 'destroy'] : [];
    case 'fill': return argIndex === 6 ? Object.values(BLOCKS).map(d => d.name) : argIndex === 7 ? ['replace', 'destroy', 'keep', 'hollow', 'outline'] : [];
    case 'clone': return argIndex === 9 ? ['replace', 'masked'] : [];
    default: return [];
  }
}

/** 当前输入行的补全候选（纯函数，契约测试直接调用）。 */
export function commandCandidates(line: string): string[] {
  const body = line.startsWith('/') ? line.slice(1) : line;
  const cur = /(\S*)$/.exec(body)?.[1] ?? '';
  const before = body.slice(0, body.length - cur.length).trim();
  const tokens = before ? before.split(/\s+/) : [];
  const pool = tokens.length === 0
    ? COMMANDS
    : argCandidates(tokens[0]!.toLowerCase(), tokens.length - 1, tokens);
  const lower = cur.toLowerCase();
  return pool.filter(c => c.toLowerCase().startsWith(lower));
}

let compLine = '';
let compIdx = 0;
/** 最长公共前缀（忽略大小写，返回首个候选的原始大小写片段）。 */
function commonPrefix(list: readonly string[]): string {
  if (list.length === 0) return '';
  let p = list[0]!;
  for (const s of list) {
    let i = 0;
    while (i < p.length && i < s.length && p[i]!.toLowerCase() === s[i]!.toLowerCase()) i++;
    p = p.slice(0, i);
    if (!p) break;
  }
  return p;
}
/** Tab 补全：返回补全后的整行；无候选返回 null。首次按补到公共前缀，同一行重复按循环候选。 */
export function completeCommand(line: string): string | null {
  const cands = commandCandidates(line);
  if (cands.length === 0) return null;
  const body = line.startsWith('/') ? line.slice(1) : line;
  const cur = /(\S*)$/.exec(body)?.[1] ?? '';
  const head = line.slice(0, line.length - cur.length);
  if (compLine !== line) {
    compLine = line; compIdx = 0;
    const lcp = commonPrefix(cands);
    if (lcp.length > cur.length && !cands.includes(lcp)) return head + lcp;
  } else {
    compIdx = (compIdx + 1) % cands.length;
  }
  return head + cands[compIdx];
}

/* —— 命令条 UI（'/' 打开，Enter 执行，Esc 关闭；↑↓ 历史 R8-A D227）—— */
let bar: HTMLInputElement | null = null;
const cmdHistory: string[] = [];
let histIdx = -1; // -1 = 输入态（未在翻历史）
/* —— R8-B D229 官方 Target selectors（单人近似）：@s/@p/@a 都解析为玩家本人（单人游戏语义
 *    等价），@e 仅 /kill 支持（清全场）。返回 null 表示选择器无效。 —— */
export function resolveSelector(token: string | undefined): 'self' | 'entities' | null {
  const s = (token ?? '').toLowerCase();
  if (s === '@s' || s === '@p' || s === '@a') return 'self';
  if (s === '@e') return 'entities';
  return null;
}

/* —— R8-A D228 /title 大标题：屏幕中央渐隐文字（自包含 overlay，与 cmdBar 同型）——
 * R65 副标题分显示：第二行居中小字（官方 subtitle 语义），无副标题时隐藏、渐隐同拍。 */
let titleEl: HTMLDivElement | null = null;
let subtitleEl: HTMLDivElement | null = null;
let titleT = 0;
function showTitleOverlay(text: string, subtitle?: string): void {
  if (!titleEl) {
    titleEl = document.createElement('div');
    titleEl.style.cssText = 'position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:var(--z-title);pointer-events:none;' +
      'font:bold 28px sans-serif;color:#fff;text-shadow:2px 2px 0 #202020;opacity:0;transition:opacity .4s;';
    document.body.appendChild(titleEl);
  }
  if (!subtitleEl) {
    subtitleEl = document.createElement('div');
    subtitleEl.style.cssText = 'position:fixed;left:50%;top:25%;transform:translateX(-50%);z-index:var(--z-title);pointer-events:none;' +
      'font:bold 16px sans-serif;color:#e8e8e8;text-shadow:1px 1px 0 #202020;opacity:0;transition:opacity .4s;';
    document.body.appendChild(subtitleEl);
  }
  titleEl.textContent = text;
  titleEl.style.opacity = '1';
  subtitleEl.textContent = subtitle ?? '';
  subtitleEl.style.opacity = subtitle ? '1' : '0';
  if (titleT) clearTimeout(titleT);
  titleT = setTimeout(() => {
    if (titleEl) titleEl.style.opacity = '0';
    if (subtitleEl) subtitleEl.style.opacity = '0';
    titleT = 0;
  }, 2600) as unknown as number;
}
/** 测试钩子：最近一次标题/副标题文本（契约断言分显示；无 DOM 时返回空串）。 */
export function titleOverlayState(): { title: string; subtitle: string } {
  return { title: titleEl?.textContent ?? '', subtitle: subtitleEl?.textContent ?? '' };
}

let cmdOpen = false;
export function openCmdBar(): void {
  if (cmdOpen) return;
  if (!bar) {
    bar = document.createElement('input');
    bar.id = 'cmdBar';
    bar.setAttribute('placeholder', T('cmdHint'));
    bar.className = 'uiInput'; // 统一输入框外观（此前是第三套手写样式）
    bar.style.cssText = 'position:fixed;left:50%;bottom:18%;transform:translateX(-50%);z-index:var(--z-cursor);display:none;' +
      'width:min(560px,80vw);font-family:var(--font-mono);font-size:14px;';
    bar.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Tab') {
        // D103：Tab 补全（命令名 / 参数），同一行重复按循环候选
        e.preventDefault();
        const next = completeCommand(bar!.value);
        if (next !== null) bar!.value = next;
      } else if (e.key === 'Enter') {
        const line = bar!.value;
        if (line.trim().length > 1 && cmdHistory[cmdHistory.length - 1] !== line) cmdHistory.push(line); // D227 历史（去连续重复）
        if (cmdHistory.length > 50) cmdHistory.shift();
        histIdx = -1;
        closeCmdBar();
        const r = executeCommand(line);
        showToast(r.ok ? T('cmdDone').replace('{0}', r.msg) : r.msg);
      } else if (e.key === 'ArrowUp') {
        // D227 命令历史：↑ 上一条、↓ 下一条（到输入态）
        e.preventDefault();
        if (cmdHistory.length === 0) return;
        histIdx = histIdx < 0 ? cmdHistory.length - 1 : Math.max(0, histIdx - 1);
        bar!.value = cmdHistory[histIdx];
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (histIdx < 0) return;
        histIdx++;
        if (histIdx >= cmdHistory.length) { histIdx = -1; bar!.value = '/'; }
        else bar!.value = cmdHistory[histIdx];
      } else if (e.key === 'Escape') closeCmdBar();
    });
    document.body.appendChild(bar);
  }
  cmdOpen = true;
  // 打字时不转视角 / WASD 不误触（同铁砧 / 告示牌编辑框；否则指针锁定下 Esc 被浏览器
  // 拦走 → 退回暂停层而命令条残留且仍可执行）。
  releaseGameInput(false);
  markPanelOpen('cmdBar');
  bar.style.display = 'block';
  bar.value = '/';
  setTimeout(() => bar?.focus(), 0);
}

export function closeCmdBar(): void {
  if (!cmdOpen) return;
  cmdOpen = false;
  if (bar) bar.style.display = 'none';
  bar?.blur();
  closePanelAndResume(); // 统一收尾：恢复游戏输入（关闭与 Enter 执行共用此路径）
}
/* —— 面板注册表：E / Esc 与触屏「返回游戏」统一关闭；暂停层与命令条互斥 —— */
registerPanel({ id: 'cmdBar', isOpen: () => cmdOpen, close: () => closeCmdBar(), group: 'panel' });

