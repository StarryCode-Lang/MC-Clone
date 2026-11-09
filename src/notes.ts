/* 我的世界 — 网页版
 * 音符盒 / 唱片机（Day25）：复用木板贴图的装饰方块运行时。
 *  - 音符盒（NOTE_BLOCK=244）：右键按命中高度定音高（官方 Note Block：
 *    音高 = 0.5 × 2^(档位/12)，25 档 0.5..2.0，由点击面高度线性映射）。
 *  - 唱片机（JUKEBOX=245）：手持唱片右键放入 → 循环播放旋律；再次右键 → 弹出唱片。
 *    旋律为内置短句（本项目无 OGG 资源，用 playTone 序列近似「音乐」—— 边界见 alignment）。
 *  - 纯函数（notePitch / melodyForDisc / jukeboxToggle）可注入测试；副作用仅 playTone。
 */
import { BOOKSHELF, COBBLE, CRAFTING_TABLE, LOG, PLANKS, STONE, STONE_BRICKS } from './blocks';
import { playTone } from './audio';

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
let jukeboxPlaying = false;

export function playNoteBlock(hitFy: number, belowType?: number): void {
  // 官方音符盒基频近似 F#4（366Hz 中值区）；档位偏移直接乘在频率上
  // D124 乐器音色近似：木类=三角波（贝司）、石类=方波（底鼓）、其余=正弦（竖笛）
  const wave = belowType === undefined ? 'triangle'
    : (belowType === PLANKS || belowType === LOG || belowType === CRAFTING_TABLE || belowType === BOOKSHELF) ? 'triangle'
    : (belowType === STONE || belowType === COBBLE || belowType === STONE_BRICKS) ? 'square'
    : 'sine';
  playTone(366 * notePitch(stepFromHit(hitFy)), 0.45, wave as 'triangle' | 'square' | 'sine', 0.22);
}

/** 放入/弹出唱片机（x,y,z 仅用于将来按坐标记录播放状态；当前全局单播放器）。 */
export function toggleJukebox(holdingDisc: boolean, disc = 0): 'play' | 'eject' | 'none' {
  const r = jukeboxToggle(jukeboxPlaying ? 1 : 0, holdingDisc);
  if (r.action === 'play') {
    jukeboxPlaying = true;
    const melody = melodyForDisc(disc);
    for (const n of melody) setTimeout(() => playTone(n.f, n.d, 'square', 0.16), n.t * 1000);
    // 播放周期 = 旋律长度；结束后回到空态（可再次放入）
    if (melodyTimer) clearTimeout(melodyTimer);
    melodyTimer = setTimeout(() => { jukeboxPlaying = false; }, melody.length * 320 + 400) as unknown as number;
  } else if (r.action === 'eject') {
    jukeboxPlaying = false;
    if (melodyTimer) { clearTimeout(melodyTimer); melodyTimer = null; }
  }
  return r.action;
}

/** 测试钩子。 */
export function resetNotesRuntime(): void {
  jukeboxPlaying = false;
  if (melodyTimer) { clearTimeout(melodyTimer); melodyTimer = null; }
}
/** 当前是否播放中（autotest / 契约）。 */
export const jukeboxIsPlaying = (): boolean => jukeboxPlaying;
