/* 我的世界 — 网页版
 * 音符盒乐器音色表（第13波扩展；官方 /w/Note_Block「Instrument」16 种）。
 * 纯函数层：下方方块 → 乐器参数（零 audio/THREE 依赖，node 契约可直跑）。
 * notes.playNoteBlock 取本表参数调 audio.playTone；音高仍由点击高度决定（notePitch）。
 *
 * 官方乐器（下方方块）：
 *   harp 默认 / bass 木 / basedrum 石 / snare 沙·沙砾·混凝土粉末 / hat 玻璃 /
 *   bell 金块 / flute 黏土（本项目以砖块近似）/ chime 冰 / guitar 羊毛 /
 *   xylophone 骨块 / iron_xylophone 铁块 / cow_bell 灵魂沙 / didgeridoo 南瓜 /
 *   bit 绿宝石块 / banjo 干草块 / pling 荧石。
 * 合成简化：WebAudio 振荡器只有 4 种波形，以 waveform + 八度 + 时长/音量近似音色差异
 * （官方采样音源不下载，边界见 docs/minecraft-alignment.md）。 */
import {
  AIR, PLANKS, LOG, BOOKSHELF, CRAFTING_TABLE, OAK_STRIPPED, CHERRY_STRIPPED,
  isWoodAny, isWoolBlock, GLASS, ICE, SAND, GRAVEL, isConcretePowder,
  STONE, COBBLE, STONE_BRICKS, isGeoCube,
  GOLD_BLOCK, IRON_BLOCK, EMERALD_BLOCK, BONE_BLOCK, HAY_BLOCK, SOUL_SAND,
  PUMPKIN, CARVED_PUMPKIN, JACK_O_LANTERN, GLOWSTONE, BRICKS,
} from './blocks';

export type NoteWave = 'sine' | 'square' | 'triangle' | 'sawtooth';

export interface NoteInstrument {
  /** 官方乐器 id（契约断言用）。 */
  id: string;
  zh: string;
  wave: NoteWave;
  /** 相对基频倍率（366Hz 中值区 × notePitch × octave）。 */
  octave: number;
  /** 单音时长（秒）与音量。 */
  dur: number;
  gain: number;
}

/** 16 种官方乐器参数（音色近似；键 = 官方 instrument id）。 */
export const NOTE_INSTRUMENTS: Readonly<Record<string, NoteInstrument>> = {
  harp:            { id: 'harp',            zh: '竖琴',   wave: 'sine',     octave: 1,    dur: 0.45, gain: 0.22 },
  bass:            { id: 'bass',            zh: '贝司',   wave: 'triangle', octave: 0.5,  dur: 0.50, gain: 0.24 },
  basedrum:        { id: 'basedrum',        zh: '底鼓',   wave: 'square',   octave: 0.5,  dur: 0.30, gain: 0.24 },
  snare:           { id: 'snare',           zh: '军鼓',   wave: 'square',   octave: 1.5,  dur: 0.16, gain: 0.20 },
  hat:             { id: 'hat',             zh: '踩镲',   wave: 'sine',     octave: 2,    dur: 0.10, gain: 0.14 },
  bell:            { id: 'bell',            zh: '铃',     wave: 'sine',     octave: 2,    dur: 0.80, gain: 0.18 },
  flute:           { id: 'flute',           zh: '长笛',   wave: 'sine',     octave: 1.5,  dur: 0.50, gain: 0.18 },
  chime:           { id: 'chime',           zh: '风铃',   wave: 'sine',     octave: 2,    dur: 0.70, gain: 0.18 },
  guitar:          { id: 'guitar',          zh: '吉他',   wave: 'triangle', octave: 1,    dur: 0.40, gain: 0.20 },
  xylophone:       { id: 'xylophone',       zh: '木琴',   wave: 'sine',     octave: 2,    dur: 0.35, gain: 0.20 },
  iron_xylophone:  { id: 'iron_xylophone',  zh: '铁木琴', wave: 'sine',     octave: 1.7,  dur: 0.50, gain: 0.20 },
  cow_bell:        { id: 'cow_bell',        zh: '牛铃',   wave: 'triangle', octave: 0.8,  dur: 0.55, gain: 0.22 },
  didgeridoo:      { id: 'didgeridoo',      zh: '迪吉里杜管', wave: 'sawtooth', octave: 0.5, dur: 0.60, gain: 0.22 },
  bit:             { id: 'bit',             zh: '芯片',   wave: 'square',   octave: 1.5,  dur: 0.20, gain: 0.16 },
  banjo:           { id: 'banjo',           zh: '班卓琴', wave: 'triangle', octave: 1.2,  dur: 0.30, gain: 0.20 },
  pling:           { id: 'pling',           zh: '叮咚',   wave: 'sine',     octave: 2.2,  dur: 0.50, gain: 0.16 },
};

/** 官方 16 乐器 id 序（契约遍历；顺序 = 官方 wiki 表序）。 */
export const NOTE_INSTRUMENT_IDS: readonly string[] = [
  'harp', 'bass', 'basedrum', 'snare', 'hat', 'bell', 'flute', 'chime',
  'guitar', 'xylophone', 'iron_xylophone', 'cow_bell', 'didgeridoo', 'bit', 'banjo', 'pling',
];

/** 下方方块 → 乐器。默认竖琴；未映射方块同样回竖琴（官方默认）。 */
export function instrumentForBlock(belowType?: number): NoteInstrument {
  const t = belowType ?? AIR;
  if (t === GOLD_BLOCK) return NOTE_INSTRUMENTS.bell!;
  if (t === IRON_BLOCK) return NOTE_INSTRUMENTS.iron_xylophone!;
  if (t === EMERALD_BLOCK) return NOTE_INSTRUMENTS.bit!;
  if (t === BONE_BLOCK) return NOTE_INSTRUMENTS.xylophone!;
  if (t === GLOWSTONE) return NOTE_INSTRUMENTS.pling!;
  if (t === HAY_BLOCK) return NOTE_INSTRUMENTS.banjo!;
  if (t === SOUL_SAND) return NOTE_INSTRUMENTS.cow_bell!;
  if (t === PUMPKIN || t === CARVED_PUMPKIN || t === JACK_O_LANTERN) return NOTE_INSTRUMENTS.didgeridoo!;
  if (t === GLASS) return NOTE_INSTRUMENTS.hat!;
  if (t === ICE) return NOTE_INSTRUMENTS.chime!;
  if (t === BRICKS) return NOTE_INSTRUMENTS.flute!; // 官方黏土块；项目无黏土，砖块近似
  if (t === SAND || t === GRAVEL || isConcretePowder(t)) return NOTE_INSTRUMENTS.snare!;
  if (t === STONE || t === COBBLE || t === STONE_BRICKS || isGeoCube(t)) return NOTE_INSTRUMENTS.basedrum!;
  if (t === PLANKS || t === LOG || t === BOOKSHELF || t === CRAFTING_TABLE
    || t === OAK_STRIPPED || t === CHERRY_STRIPPED || isWoodAny(t)) return NOTE_INSTRUMENTS.bass!;
  if (isWoolBlock(t)) return NOTE_INSTRUMENTS.guitar!;
  return NOTE_INSTRUMENTS.harp!;
}