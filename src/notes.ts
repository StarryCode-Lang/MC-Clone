/* 我的世界 — 网页版
 * 音符盒 / 唱片机（Day25）：复用木板贴图的装饰方块运行时。
 *  - 音符盒（NOTE_BLOCK=244）：右键按命中高度定音高（官方 Note Block：
 *    音高 = 0.5 × 2^(档位/12)，25 档 0.5..2.0，由点击面高度线性映射）。
 *  - 唱片机（JUKEBOX=245）：手持唱片右键放入 → 循环播放旋律；再次右键 → 弹出唱片。
 *    旋律为内置短句（本项目无 OGG 资源，用 playTone 序列近似「音乐」—— 边界见 alignment）。
 *  - 纯函数（notePitch / melodyForDisc / jukeboxToggle）可注入测试；副作用仅 playTone。
 */
import { playTone } from './audio';
import { instrumentForBlock } from './note_instruments'; // 第13波：16 种官方乐器音色表（纯函数层）

/** 音高档位（0..24）→ 频率倍率（官方公式 0.5 × 2^(k/12)）。 */
export function notePitch(step: number): number {
  const k = Math.max(0, Math.min(24, Math.round(step)));
  return 0.5 * Math.pow(2, k / 12);
}
/** 命中面高度（0..1，顶面为 1）→ 音高档位（官方：pitch 由点击高度决定）。 */
export const stepFromHit = (fy: number): number => Math.max(0, Math.min(24, Math.round(fy * 24)));

export interface Note { t: number; f: number; d: number }
/** 唱片旋律：内置 16 音短句，t = 起始秒。disc = 唱片物品 id（IT_DISC=13 风格 / IT_DISC_CAT=cat 风格）。
 *  R13-F D395：两张唱片不同旋律（cat = A 小调下行琶音对拍；官方 melody 风格近似）。 */
export function melodyForDisc(disc = 0): Note[] {
  const C = 261.63;
  if (disc === 425) {
    const seq = [12, 8, 5, 0, 12, 8, 5, 0, 10, 7, 3, 0, 10, 7, 3, 0];
    return seq.map((semi, i) => ({ t: i * 0.3, f: C * Math.pow(2, semi / 12), d: 0.26 }));
  }
  const scale = [0, 2, 4, 5, 7, 9, 11, 12, 12, 11, 9, 7, 5, 4, 2, 0];
  return scale.map((semi, i) => ({ t: i * 0.32, f: C * Math.pow(2, semi / 12), d: 0.28 }));
}
/** 唱片机状态机：空+持唱片 → 放入（返回旋律）；播放中再次右键 → 弹出。
 *  state: 0 = 空、1 = 播放中。返回 { action: 'play'|'eject'|'none' }。 */
export function jukeboxToggle(state: 0 | 1, holdingDisc: boolean): { action: 'play' | 'eject' | 'none' } {
  if (state === 0) return holdingDisc ? { action: 'play' } : { action: 'none' };
  return { action: 'eject' }; // 官方：播放中右键弹出唱片（无论是否手持）
}

/* —— 副作用（interaction 调用；独立成函数便于将来接红石触发）—— */
let melodyTimer: number | null = null;
/** 已排程的逐音符定时器（弹出/重开/重置时一并取消，避免残留音符继续播放或两段旋律叠加）。 */
let noteTimers: number[] = [];
let jukeboxPlaying = false;

function clearNoteTimers(): void {
  for (const t of noteTimers) clearTimeout(t);
  noteTimers = [];
}

export function playNoteBlock(hitFy: number, belowType?: number): void {
  // 官方音符盒基频近似 F#4（366Hz 中值区）；档位偏移直接乘在频率上。
  // 第13波：16 种官方乐器按下方方块选取（note_instruments 纯函数表；波形/八度/时长近似）。
  const inst = instrumentForBlock(belowType);
  playTone(366 * notePitch(stepFromHit(hitFy)) * inst.octave, inst.dur, inst.wave, inst.gain);
}

/** 钟右键/红石鸣响（第13波）：基频 660Hz 上滑 + 高八度泛音，空间化到钟格。 */
export function ringBell(x: number, y: number, z: number): void {
  const at: [number, number, number] = [x + 0.5, y + 0.5, z + 0.5];
  playTone(660, 1.2, 'sine', 0.22, 820, at);
  playTone(990, 0.9, 'sine', 0.10, undefined, at);
}

/** 放入/弹出唱片机（x,y,z 仅用于将来按坐标记录播放状态；当前全局单播放器）。 */
export function toggleJukebox(holdingDisc: boolean, disc = 0): 'play' | 'eject' | 'none' {
  const r = jukeboxToggle(jukeboxPlaying ? 1 : 0, holdingDisc);
  if (r.action === 'play') {
    jukeboxPlaying = true;
    const melody = melodyForDisc(disc);
    clearNoteTimers(); // 重开前取消上一轮未播完的音符，避免两段旋律叠加
    for (const n of melody) {
      const id = setTimeout(() => {
        noteTimers = noteTimers.filter(t => t !== id);
        playTone(n.f, n.d, 'square', 0.16);
      }, n.t * 1000) as unknown as number;
      noteTimers.push(id);
    }
    // 播放周期 = 旋律长度；结束后回到空态（可再次放入）
    if (melodyTimer) clearTimeout(melodyTimer);
    melodyTimer = setTimeout(() => { jukeboxPlaying = false; }, melody.length * 320 + 400) as unknown as number;
  } else if (r.action === 'eject') {
    jukeboxPlaying = false;
    if (melodyTimer) { clearTimeout(melodyTimer); melodyTimer = null; }
    clearNoteTimers(); // 弹出唱片后取消尚未播放的音符
  }
  return r.action;
}

/** 测试钩子。 */
export function resetNotesRuntime(): void {
  jukeboxPlaying = false;
  if (melodyTimer) { clearTimeout(melodyTimer); melodyTimer = null; }
  clearNoteTimers();
}
/** 当前是否播放中（autotest / 契约）。 */
export const jukeboxIsPlaying = (): boolean => jukeboxPlaying;
