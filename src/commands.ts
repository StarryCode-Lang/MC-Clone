/* 我的世界 — 网页版
 * 命令系统（Day21）：'/' 打开命令条，Enter 执行。
 *  - parseCommand 纯函数（token 化 + 参数校验），executeCommand 结算副作用。
 *  - /give 按物品名（中/英）匹配 —— nameOf 表即权威；/time /gamemode /tp /weather /xp /kill /heal。
 *  - 命令条是模块自建 DOM（不进 index.html），Esc / 失焦关闭；执行结果走 showToast。
 *  - 仅单人本地：无权限体系（官方 Cheat Switch 语义省略）。
 */
import { T, _setDayTime, creative, _setCreative, dead } from './config';
import { player } from './player';
import { ITEMS, isItem, nameOf } from './blocks';
import { addItem } from './inventory';
import { addXp } from './experience';
import { damage } from './survival';
import { showToast } from './creative';
import { markSaveDirty } from './savedata';
import { gameRules } from './config';
import { statsText } from './stats';
import { _setWeather } from './weather';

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

/** 执行命令。副作用直接落（时间/模式/位置/天气/经验/生命/给物）。 */
export function executeCommand(line: string): CmdResult {
  const p = parseCommand(line);
  if (!p) return { ok: false, msg: T('cmdUnknown').replace('{0}', line) };
  const { cmd, args } = p;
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
    const val = (args[1] ?? '').toLowerCase();
    if ((key !== 'keepInventory' && key !== 'doDaylightCycle') || (val !== 'true' && val !== 'false')) return { ok: false, msg: T('cmdHelp') };
    gameRules[key as 'keepInventory' | 'doDaylightCycle'] = val === 'true';
    return { ok: true, msg: key + ' = ' + val };
  }
  if (cmd === 'time') {
    const v = num(args[1]);
    if (args[0] !== 'set' || v === null || v < 0 || v > 24000) return { ok: false, msg: T('cmdHelp') };
    _setDayTime(v);
    return { ok: true, msg: `time = ${v}` };
  }
  if (cmd === 'gamemode') {
    const mode = (args[0] ?? '').toLowerCase();
    if (mode !== 'survival' && mode !== 'creative') return { ok: false, msg: T('cmdHelp') };
    setGamemode(mode === 'creative');
    return { ok: true, msg: `gamemode = ${mode}` };
  }
  if (cmd === 'tp') {
    const x = num(args[0]), y = num(args[1]), z = num(args[2]);
    if (x === null || y === null || z === null || y < -64 || y > 512) return { ok: false, msg: T('cmdHelp') };
    player.pos.set(x + 0.5, y, z + 0.5);
    player.vel.set(0, 0, 0);
    return { ok: true, msg: `tp → ${x + 0.5} ${y} ${z + 0.5}` };
  }
  if (cmd === 'weather') {
    const w = (args[0] ?? '').toLowerCase();
    if (w !== 'clear' && w !== 'rain') return { ok: false, msg: T('cmdHelp') };
    _setWeather(w);
    return { ok: true, msg: `weather = ${w}` };
  }
  if (cmd === 'xp') {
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
  if (cmd === 'kill') {
    if (!dead) damage(1000, 'causeCommand');
    return { ok: true, msg: 'kill' };
  }
  if (cmd === 'heal') {
    player.health = 20;
    markSaveDirty();
    return { ok: true, msg: 'heal → 20' };
  }
  return { ok: false, msg: T('cmdUnknown').replace('{0}', '/' + cmd) };
}

function setGamemode(v: boolean) {
  _setCreative(v);
  // creative.setCreative 处理 UI/飞行等（经动态解耦：直接调用会引环，走全局门面）
  (globalThis as { __setGameMode?: (on: boolean) => void }).__setGameMode?.(v);
}

/* —— 命令条 UI（模块自建；'/' 打开，Enter 执行，Esc 关闭）—— */
let bar: HTMLInputElement | null = null;
export function cmdBarOpen(): boolean { return !!bar && bar.style.display === 'block'; }

export function openCmdBar(): void {
  if (!bar) {
    bar = document.createElement('input');
    bar.id = 'cmdBar';
    bar.setAttribute('placeholder', T('cmdHint'));
    bar.style.cssText = 'position:fixed;left:50%;bottom:18%;transform:translateX(-50%);z-index:60;display:none;' +
      'width:min(560px,80vw);padding:8px 12px;font:14px monospace;color:#fff;background:rgba(0,0,0,.72);' +
      'border:1px solid #666;border-radius:4px;outline:none;';
    bar.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const line = bar!.value;
        closeCmdBar();
        const r = executeCommand(line);
        showToast(r.ok ? T('cmdDone').replace('{0}', r.msg) : r.msg);
      } else if (e.key === 'Escape') closeCmdBar();
    });
    document.body.appendChild(bar);
  }
  bar.style.display = 'block';
  bar.value = '/';
  setTimeout(() => bar?.focus(), 0);
}

export function closeCmdBar(): void {
  if (bar) bar.style.display = 'none';
  bar?.blur();
}

/** 测试钩子：销毁命令条 DOM。 */
export function resetCmdBar(): void { bar?.remove(); bar = null; }
