/* 我的世界 — 网页版
 * 音效（WebAudio 程序化合成，零素材文件）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { AC, _noiseBuf, _setAC, _setSndLPF, _setSndMaster, _set_noiseBuf, muted, settings, sndMaster, NETHER_WORLD, END_WORLD } from './config';
import { BEDROCK, BRICKS, COBBLE, GRAVEL, LOG, PLANKS, SAND, STONE } from './blocks';
import { sunDir } from './render';


/* ============================================================
   空间化与并发预算
   官方 Sound：多数音效的衰减距离是 16 格（weather.rain 0.2 / weather.rain.above 0.1 且更闷）。
   本项目用 16 格线性衰减近似（未做 HRTF / 多普勒），并对一次性音效加并发上限。
============================================================ */
export const SND_RANGE = 16;
export const MAX_VOICES = 24;
let listenerX = 0, listenerY = 0, listenerZ = 0, listenerSet = false;
/** 每帧由主循环写入听者（相机）位置；未设置时不做衰减，保持旧的全局音量行为 */
export function setAudioListener(x: number, y: number, z: number) {
  listenerX = x; listenerY = y; listenerZ = z; listenerSet = true;
}
/** 距离衰减：0 格 = 1，SND_RANGE 格及以上 = 0（线性近似官方 16 格衰减距离） */
export function attenuationGain(dist: number, range = SND_RANGE): number {
  if (!(dist > 0)) return 1;
  if (!(range > 0) || dist >= range) return 0;
  return 1 - dist / range;
}
export function spatialGain(x: number, y: number, z: number): number {
  if (!listenerSet) return 1;
  return attenuationGain(Math.hypot(x - listenerX, y - listenerY, z - listenerZ));
}
/* —— R65 PannerNode 简版空间化：一次性音效可选经 PannerNode 接入主总线——
 * 距离衰减沿用线性模型（linear distanceModel / maxDistance = SND_RANGE，与 attenuationGain 同口径），
 * 声像由 WebAudio 按 PannerNode 与 listener 的相对方位自动摆位（equalpower，无需 HRTF）。
 * listener 位置每帧由 main 的 setAudioListener 写入本模块，这里同步进 AudioContext.listener。
 * 无音频设备（fake AC 缺 createPanner）或异常时回退直连 master——行为退化为既有距离增益。 */
function spatialDest(context: AudioContext, master: AudioNode, at: readonly number[]): { node: AudioNode; panner: AudioNode | null } {
  try {
    const p = context.createPanner();
    p.panningModel = 'equalpower';
    p.distanceModel = 'linear';
    p.refDistance = 1;
    p.maxDistance = SND_RANGE;
    p.rolloffFactor = 1;
    const px = p as unknown as { positionX?: AudioParam; setPosition?: (x: number, y: number, z: number) => void };
    if (px.positionX) { px.positionX.value = at[0]; (p as unknown as { positionY: AudioParam }).positionY.value = at[1]; (p as unknown as { positionZ: AudioParam }).positionZ.value = at[2]; }
    else px.setPosition?.(at[0], at[1], at[2]);
    const L = context.listener as AudioListener & { positionX?: AudioParam; setPosition?: (x: number, y: number, z: number) => void } | undefined;
    if (L && listenerSet) {
      if (L.positionX) { L.positionX.value = listenerX; L.positionY.value = listenerY; L.positionZ.value = listenerZ; }
      else L.setPosition?.(listenerX, listenerY, listenerZ);
    }
    p.connect(master);
    return { node: p, panner: p };
  } catch { return { node: master, panner: null }; }
}
/* 一次性音效并发预算：同时最多 MAX_VOICES 个，超出直接丢弃（雨声等持续音不计入） */
const voices: number[] = [];
function audioClock() { return AC ? AC.currentTime : performance.now() / 1000; }
/** 预留一个一次性音效槽位；并发已满返回 false（无音频设备时用 performance.now 计时，便于无头测试） */
export function reserveVoice(dur: number): boolean {
  const now = audioClock();
  for (let i = voices.length - 1; i >= 0; i--) if (voices[i] <= now) voices.splice(i, 1);
  if (voices.length >= MAX_VOICES) return false;
  voices.push(now + Math.max(0.02, dur));
  return true;
}
export function activeVoiceCount() { return voices.length; }
export function resetVoices() { voices.length = 0; }


/* ============================================================
   音效（WebAudio 程序化合成：脚步 / 挖掘 / 放置 / 环境音）
============================================================ */
export function initAudio() {
  if (AC) { if (AC.state === 'suspended') AC.resume().catch(() => {}); return; }
  try {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return;
    const context = new AudioContextCtor();
    _setAC(context);
    const master = context.createGain();
    const lpf = context.createBiquadFilter();
    _setSndMaster(master); _setSndLPF(lpf);
    resetVoices(); // 时钟从 AudioContext.currentTime 重新计时
    master.gain.value = Math.max(0, Math.min(1, Number(settings.vol) || 0));
    lpf.type = 'lowpass'; lpf.frequency.value = 20000;
    master.connect(lpf); lpf.connect(context.destination);
    startAmbient(context, master);
    return;
  } catch (e) { return; }
}
function getNoiseBuf() {
  const context = AC;
  if (!context) throw new Error('audio context unavailable');
  if (!_noiseBuf) {
    const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    _set_noiseBuf(buffer);
    const d = buffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return _noiseBuf;
}
export function playNoise(dur: number, type: BiquadFilterType = 'lowpass', freq = 800, vol = 0.1, q = 0, slideTo?: number, at?: readonly number[]) {
  const context = AC, master = sndMaster;
  if (!context || !master || muted) return;
  if (!reserveVoice(dur)) return;
  try {
    const src = context.createBufferSource();
    src.buffer = getNoiseBuf(); src.loop = true;
    src.playbackRate.value = 0.7 + Math.random() * 0.6;
    const f = context.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    if (q) f.Q.value = q;
    if (slideTo) f.frequency.linearRampToValueAtTime(slideTo, context.currentTime + dur);
    const g = context.createGain();
    g.gain.setValueAtTime(vol, context.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, context.currentTime + dur);
    const dest = at ? spatialDest(context, master, at) : { node: master as AudioNode, panner: null as AudioNode | null };
    src.connect(f); f.connect(g); g.connect(dest.node);
    src.start(); src.stop(context.currentTime + dur + 0.05);
    // 一次性链用完即拆：onended 里断开 gain/filter/panner，避免长会话节点累积
    // （Safari 及旧 Chrome 对「仍连主线的静默链」不回收；fakeAC 桩不会触发 onended，赋值无害）
    src.onended = () => {
      try { g.disconnect(); f.disconnect(); dest.panner?.disconnect(); } catch { /* 忽略 */ }
    };
  } catch (e) { /* 忽略音频错误 */ }
}
export function playTone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.1, slideTo?: number, at?: readonly number[]) {
  const context = AC, master = sndMaster;
  if (!context || !master || muted) return;
  if (!reserveVoice(dur)) return;
  try {
    const o = context.createOscillator(); o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, context.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), context.currentTime + dur);
    const g = context.createGain();
    g.gain.setValueAtTime(vol, context.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, context.currentTime + dur);
    const dest = at ? spatialDest(context, master, at) : { node: master as AudioNode, panner: null as AudioNode | null };
    o.connect(g); g.connect(dest.node);
    o.start(); o.stop(context.currentTime + dur + 0.05);
    o.onended = () => {
      try { g.disconnect(); dest.panner?.disconnect(); } catch { /* 忽略 */ }
    };
  } catch (e) { /* 忽略音频错误 */ }
}
export function sndStep(mat: number) {
  const v = 0.07;
  if (mat === STONE || mat === COBBLE || mat === BRICKS || mat === BEDROCK) playNoise(0.09, 'bandpass', 1300 + Math.random() * 300, v, 2);
  else if (mat === SAND || mat === GRAVEL) playNoise(0.12, 'lowpass', 900, v + 0.02);
  else if (mat === LOG || mat === PLANKS) { playNoise(0.08, 'lowpass', 500, v); playTone(170 + Math.random() * 30, 0.06, 'triangle', 0.05); }
  else playNoise(0.1, 'lowpass', 650, v); // 草 / 泥土 / 树叶
}
export function sndDig(mat: number) { playNoise(0.07, 'bandpass', (mat === STONE || mat === COBBLE) ? 1100 : 700, 0.06, 1.5); }
export function sndBreak(mat: number, v = 1) {
  playNoise(0.18, 'lowpass', (mat === STONE || mat === COBBLE || mat === BRICKS) ? 950 : 600, 0.16 * v);
  playTone((mat === STONE || mat === COBBLE) ? 320 : 200, 0.12, 'triangle', 0.08 * v, 90);
}
export function sndPlace() { playNoise(0.09, 'lowpass', 600, 0.13); playTone(150, 0.07, 'triangle', 0.06, 100); }
export function sndSplash(v?: number) { playNoise(0.32, 'bandpass', 520, 0.22 * (v === undefined ? 1 : v), 0.8, 1500); }
export function sndLand(v: number) { playNoise(0.12, 'lowpass', 320, Math.min(0.25, v / 55)); }
/** D238 袭击号角（官方 Raid horn 近似：锯齿波下行三连音）。R65 起音量乘数可选（/playsound 复用）。 */
export function sndHorn(v = 1): void {
  playTone(196, 0.35, 'sawtooth', 0.14 * v, 80);
  playTone(165, 0.35, 'sawtooth', 0.14 * v, 60);
  playTone(131, 0.5, 'sawtooth', 0.16 * v, 40);
}
/** D240 鱿鱼音色（官方 Squid：水泡喷出 = 短促带通噪声上扫）。 */
export function sndSquid(v = 1): void {
  playNoise(0.15, 'bandpass', 900, 0.08 * v, 1.4, 2000);
}
export function sndClick(v = 1) { playTone(880, 0.05, 'square', 0.045 * v); }
/* —— 画（官方 entity.painting.break / entity.painting.place，对应 Painting_break1..3 / Painting_place1..4）——
 * 破坏：木质画框崩裂（短促带通噪声 + 下滑音）；放置：画布绷上墙面的轻拍（低频推拉）。 */
export function sndPaintingBreak(v = 1) {
  playNoise(0.16, 'bandpass', 950, 0.11 * v, 1.3, 380);
  playTone(240, 0.14, 'triangle', 0.07 * v, 110);
}
export function sndPaintingPlace(v = 1) {
  playNoise(0.1, 'lowpass', 700, 0.1 * v);
  playTone(180, 0.09, 'triangle', 0.055 * v, 260);
}
export function sndChest(open: boolean, v = 1, at?: readonly number[]) {
  // 官方 chest.open/close 是木质闩锁声：带通噪声 + 低频滑音近似（开盖下滑、关盖上滑）
  playNoise(0.16, 'bandpass', open ? 400 : 300, 0.09 * v, 1.4, open ? 240 : 360, at);
  playTone(open ? 190 : 150, 0.16, 'triangle', 0.05 * v, open ? 140 : 200, at);
}
/** R65 木质门开合（官方 block.wooden_door.open/close 近似：比箱子更低沉的闩锁滑音）。
 *  接线点：门的开关逻辑在 blocks/redstone_rules 分支处理（本轮白名单外，未接线）——
 *  交互开门处调用 sndDoor(true/false) 即可。 */
export function sndDoor(open: boolean, v = 1, at?: readonly number[]) {
  playNoise(0.14, 'bandpass', open ? 340 : 260, 0.08 * v, 1.3, open ? 210 : 300, at);
  playTone(open ? 150 : 120, 0.12, 'triangle', 0.045 * v, open ? 110 : 160, at);
}
/** R65 作物收获（官方 item.sweet_berries.pick_from_bush / block.crop.break 近似：短促上扬 pop + 植被窸窣）。
 *  接线点：src/interaction.ts 收获作物分支（白名单外，本轮未接线）——收获成功处调用 sndHarvest()。 */
export function sndHarvest(v = 1) {
  playNoise(0.12, 'bandpass', 1400, 0.08 * v, 1.2, 700);
  playTone(520, 0.09, 'sine', 0.05 * v, 640);
}
/** R65 箱子开关 3D 空间化（PannerNode 简版）：16 格外静默（spatialGain 口径），
 *  16 格内经 PannerNode 摆位播放（距离衰减由 PannerNode linear 模型接管，与既有增益口径一致）。
 *  接线点：src/chest.ts L349/L366 的 sndChest(true/false)（白名单外，本轮未接线）——
 *  换成 sndChestAt(open, 箱子坐标) 即得 3D 声像。 */
export function sndChestAt(open: boolean, x: number, y: number, z: number, v = 1): void {
  if (spatialGain(x, y, z) <= 0.002) return;
  sndChest(open, v, [x, y, z]);
}
/** R65 门开关 3D 空间化（同 sndChestAt 口径；接线点见 sndDoor）。 */
export function sndDoorAt(open: boolean, x: number, y: number, z: number, v = 1): void {
  if (spatialGain(x, y, z) <= 0.002) return;
  sndDoor(open, v, [x, y, z]);
}
/* —— R19 酿造完成反馈（官方 /w/Brewing_Stand：block.brewing_stand.brew 完成瞬间）——
 * 短促上扬双音（纯五度起、八度收，总时长 ~0.18s）+ 轻微气泡嘶声。
 * at 给酿造台坐标时按 sndChestAt/sndDoorAt 口径走 PannerNode：16 格内摆位、16 格外静默；
 * 无音频设备时 playTone/playNoise 内部 catch 静默降级。
 * 接线点：src/brew.ts updateBrews 的「一次酿造完成」结算分支（本文件已接线）。 */
export function sndBrewDone(at?: { x: number; y: number; z: number }): void {
  let pos: readonly number[] | undefined;
  if (at) {
    if (spatialGain(at.x, at.y, at.z) <= 0.002) return;
    pos = [at.x, at.y, at.z];
  }
  playTone(659.25, 0.18, 'sine', 0.055, 987.77, pos);
  playTone(987.77, 0.16, 'triangle', 0.035, 1318.51, pos);
  playNoise(0.14, 'bandpass', 900, 0.045, 1.2, 1800, pos);
}
/** R19 信标激活（官方 block.beacon.activate 近似：低频起音 + 上扬八度）。
 *  只提供函数、不做接线——信标集成方（wonder_r35_beacon）激活成功处调用即可；
 *  at 可选，坐标化时按 sndChestAt 同口径 PannerNode 摆位。 */
export function sndBeaconActivate(v = 1, at?: { x: number; y: number; z: number }): void {
  const pos = at ? [at.x, at.y, at.z] as const : undefined;
  playTone(392, 0.35, 'sine', 0.08 * v, 587.33, pos);
  playTone(587.33, 0.5, 'triangle', 0.05 * v, 783.99, pos);
}
/* —— R71 维度环境音（官方 ambient.nether 低频轰鸣 / ambient.end 虚空回响近似）——
 * 按会话维度切换环境音层：维度切换是 location.href 整页跳转，AudioContext 随页面销毁重建，
 * 会话内维度恒定 → startAmbient 启动时按 NETHER_WORLD/END_WORLD 分支即「切换」语义。
 * nether 低频轰鸣：双低频振荡器拍频（55/56.7Hz ≈ 1.7Hz 心跳感）+ 深低通噪声垫底，慢 LFO 起伏；
 * end 虚空回响：空灵纯五度双振荡器（392/588.6Hz）+ 深低频垫底，极慢 LFO 漂移营造空洞感。
 * 两维度都不启动鸟鸣/蟋蟀（scheduleBirds/scheduleCrickets 是主世界专属）。参数为常量表
 * （零随机，禁 Math.random 口径），dimensionAmbientVoice 纯函数供契约断言端点。 */
export type DimensionAmbientKind = 'overworld' | 'nether' | 'end';
/** 当前会话的环境音维度（config 的 NETHER_WORLD/END_WORLD 互斥编码）。 */
export function dimensionAmbientKind(): DimensionAmbientKind {
  return NETHER_WORLD ? 'nether' : END_WORLD ? 'end' : 'overworld';
}
export interface DimensionAmbientVoice {
  /** 双振荡器频率（拍频 = B − A，nether 心跳感 / end 五度和声）。 */
  freqA: number; freqB: number;
  /** 振荡器层总增益 / 噪声垫底增益 / 噪声低通截止（Hz）/ LFO 调制频率（Hz）。 */
  oscGain: number; noiseGain: number; noiseLPF: number; lfoHz: number;
}
export const DIMENSION_AMBIENT_VOICES: Record<'nether' | 'end', DimensionAmbientVoice> = {
  nether: { freqA: 55, freqB: 56.7, oscGain: 0.05, noiseGain: 0.02, noiseLPF: 140, lfoHz: 0.07 },
  end: { freqA: 392, freqB: 588.6, oscGain: 0.018, noiseGain: 0.012, noiseLPF: 220, lfoHz: 0.045 },
};
/** 维度环境音层参数（纯函数，契约测；overworld 不走持续层——主世界是风声 + 鸟/蟋蟀）。 */
export function dimensionAmbientVoice(kind: 'nether' | 'end'): DimensionAmbientVoice {
  return DIMENSION_AMBIENT_VOICES[kind];
}
/** 启动维度持续环境音层：双振荡器（LFO 调制增益起伏）+ 深低通噪声垫底。
 *  无音频设备（无头测试）时 fake AC 节点缺失抛错 → catch 静默降级（同 initAudio 边界）。 */
function startDimensionAmbient(context: AudioContext, master: GainNode, kind: 'nether' | 'end'): void {
  try {
    const v = dimensionAmbientVoice(kind);
    const g = context.createGain();
    g.gain.value = v.oscGain;
    g.connect(master);
    const lfo = context.createOscillator();
    lfo.frequency.value = v.lfoHz;
    const lfoG = context.createGain();
    lfoG.gain.value = v.oscGain * 0.5;
    lfo.connect(lfoG); lfoG.connect(g.gain);
    lfo.start();
    for (const f of [v.freqA, v.freqB]) {
      const o = context.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.connect(g);
      o.start();
    }
    const src = context.createBufferSource();
    src.buffer = getNoiseBuf(); src.loop = true;
    const nf = context.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = v.noiseLPF;
    const ng = context.createGain(); ng.gain.value = v.noiseGain;
    src.connect(nf); nf.connect(ng); ng.connect(master);
    src.start();
  } catch { /* AudioContext 不可用时静默降级 */ }
}
function startAmbient(context: AudioContext, master: GainNode) {
  // R71 维度环境音：nether/end 会话切换到对应持续层（主世界保持风声 + 鸟/蟋蟀）
  const kind = dimensionAmbientKind();
  if (kind !== 'overworld') { startDimensionAmbient(context, master, kind); return; }
  // 持续的风声（低通噪声 + 慢速调制）
  const wind = context.createBufferSource();
  wind.buffer = getNoiseBuf(); wind.loop = true;
  const wf = context.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 320;
  const wg = context.createGain(); wg.gain.value = 0.028;
  const lfo = context.createOscillator(); lfo.frequency.value = 0.09;
  const lfoG = context.createGain(); lfoG.gain.value = 150;
  lfo.connect(lfoG); lfoG.connect(wf.frequency);
  wind.connect(wf); wf.connect(wg); wg.connect(master);
  wind.start(); lfo.start();
  scheduleBirds();
  scheduleCrickets();
}
function scheduleBirds() {
  // 白天随机鸟鸣
  setTimeout(() => {
    if (AC && !muted && sunDir.y > 0.05) {
      const n = 2 + (Math.random() * 3 | 0);
      for (let i = 0; i < n; i++) {
        const f = 2600 + Math.random() * 1400;
        setTimeout(() => playTone(f, 0.09, 'sine', 0.04, f * (0.8 + Math.random() * 0.5)), i * 130);
      }
    }
    scheduleBirds();
  }, 3500 + Math.random() * 8000);
}
function scheduleCrickets() {
  // 夜晚蟋蟀声
  setTimeout(() => {
    if (AC && !muted && sunDir.y < -0.05 && Math.random() < 0.65) {
      for (let i = 0; i < 3; i++) setTimeout(() => playTone(4200, 0.04, 'sine', 0.02), i * 70);
    }
    scheduleCrickets();
  }, 620);
}
export function sndHurt(v?: number) { playTone(180, 0.14, 'square', 0.11 * (v === undefined ? 1 : v), 90); playNoise(0.08, 'lowpass', 500, 0.06); }
/** 第5波官方暴击音（/w/Critical_hit：跳劈暴击有独立高频碰撞声——高频短音近似）。 */
export function sndCrit() { playTone(1200, 0.06, 'square', 0.05, 340); playNoise(0.05, 'highpass', 2400, 0.04); }
/* —— R78 恶魂哭嚎（官方 entity.ghast.hoot 近似：低频颤音）——
 * 双振荡器失谐拍频（130/135.5 Hz ≈ 5.5Hz 颤动）+ 下滑音（哀嚎下探），R60 巨构音色/R69 狐狸
 * chirp 同款双 playTone 风格；参数常量表（零随机，禁 Math.random 口径），ghastVoice 纯函数
 * 契约端点。R77 先例：entities 已有 sndMobAt('ghast') 调用点（当时音色未入图静默）。
 * 无音频设备时 playTone 内部 catch 静默降级（同 sndMob 既有防护）。 */
export interface GhastVoice {
  /** 双振荡器基频（拍频 = freqB − freqA ≈ 5.5Hz 颤音感）。 */
  freqA: number; freqB: number;
  /** 持续时长（秒）/ 下滑目标频率（Hz，哀嚎下探）。 */
  dur: number; slideA: number; slideB: number;
  /** 音量乘数（恶魂体量大，比一般生物叫声明显）。 */
  volMul: number;
}
export const GHAST_VOICE: GhastVoice = { freqA: 130, freqB: 135.5, dur: 1.1, slideA: 72, slideB: 75, volMul: 1.3 };
/** 恶魂音色参数（纯函数，契约测端点）。 */
export function ghastVoice(): GhastVoice { return GHAST_VOICE; }
export function sndMob(type: string, v?: number, at?: readonly number[]) {
  const vol = 0.08 * (v === undefined ? 1 : v);
  // —— R12 音色 III（sndMob 内新增类型分支；不新增导出 → 契约桩零成本）——
  if (type === 'slime') { playTone(140, 0.18, 'sawtooth', vol, 90, at); playTone(110, 0.14, 'sawtooth', vol * 0.6, 70, at); } // 官方 Slime bounce：低频闷响
  else if (type === 'bee') { playTone(240, 0.16, 'square', vol * 0.5, undefined, at); setTimeout(() => playTone(260, 0.16, 'square', vol * 0.5, undefined, at), 90); } // 官方 Bee buzz：快速颤音近似
  else if (type === 'guardian') { playTone(880, 0.3, 'sawtooth', vol * 0.8, 120, at); } // 官方 Guardian laser：高频下扫
  if (type === 'pig') playTone(300, 0.12, 'sawtooth', vol, 210, at);
  else if (type === 'sheep') { playTone(360, 0.2, 'sawtooth', vol * 0.9, 305, at); playTone(352, 0.18, 'sawtooth', vol * 0.5, 300, at); }
  else if (type === 'cow') playTone(150, 0.34, 'sawtooth', vol, 105, at);
  else if (type === 'chicken') { playTone(640, 0.07, 'square', vol * 0.7, undefined, at); setTimeout(() => playTone(560, 0.08, 'square', vol * 0.6, undefined, at), 110); }
  else if (type === 'villager') playTone(210, 0.24, 'triangle', vol, 158, at);
  else if (type === 'creeper') playNoise(vol * 2.4, 'highpass', 2800, 0.5, 1.2, 900, at); // 点燃嘶嘶（官方 hiss：白噪声拉高）
  // —— D96 第三轮新生物音色（官方 Sound 事件近似；触发点已在 entities 的攻击/受击/驯服处）——
  else if (type === 'wolf') { playTone(430, 0.16, 'sawtooth', vol * 0.9, 320, at); setTimeout(() => playTone(380, 0.22, 'sawtooth', vol * 0.7, 280, at), 130); } // 狼吠（短促双音下探）
  else if (type === 'cat') { playTone(760, 0.18, 'triangle', vol * 0.8, 640, at); setTimeout(() => playTone(820, 0.14, 'triangle', vol * 0.6, 700, at), 150); } // 猫叫（高频上扬）
  else if (type === 'spider') playNoise(vol * 2.2, 'highpass', 3400, 0.4, 0.9, 1200, at); // 蜘蛛嘶嘶（比苦力怕尖细）
  else if (type === 'phantom') { playTone(520, 0.3, 'sawtooth', vol, 380, at); setTimeout(() => playTone(660, 0.26, 'sawtooth', vol * 0.8, 470, at), 180); } // 幻翼尖啸（上扬双音）
  else if (type === 'irongolem') { playTone(110, 0.26, 'square', vol, 78, at); setTimeout(() => playTone(88, 0.3, 'square', vol * 0.8, 62, at), 160); } // 铁傀儡低鸣（金属重音下探）
  else if (type === 'pillager') { playTone(240, 0.14, 'square', vol * 0.8, 180, at); setTimeout(() => playTone(200, 0.18, 'square', vol * 0.7, 150, at), 120); } // 掠夺者咕哝
  else if (type === 'witch') playTone(310, 0.2, 'sawtooth', vol * 0.7, 240, at); // 女巫咯咯
  // —— R70 狐狸叫（官方 Fox 高音急促「kek-kek」近似：上扬 + 回落双 chirp；sndMobAt 位置化后自动 3D）——
  else if (type === 'fox') { playTone(760, 0.12, 'triangle', vol * 0.7, 900, at); setTimeout(() => playTone(980, 0.1, 'triangle', vol * 0.55, 700, at), 110); }
  // —— 第9波：水陆生物音色（程序化合成近似）——
  else if (type === 'goat') { playTone(420, 0.18, 'sawtooth', vol * 0.8, 360, at); setTimeout(() => playTone(380, 0.2, 'sawtooth', vol * 0.6, 300, at), 130); } // 山羊咩叫
  else if (type === 'panda') { playTone(210, 0.24, 'triangle', vol * 0.9, 170, at); setTimeout(() => playTone(190, 0.2, 'triangle', vol * 0.6, 150, at), 160); } // 熊猫低鸣
  else if (type === 'axolotl') playTone(680, 0.12, 'sine', vol * 0.5, 620, at); // 美西螈轻响
  else if (type === 'frog') { playTone(180, 0.12, 'square', vol * 0.7, 150, at); setTimeout(() => playTone(200, 0.1, 'square', vol * 0.5, 170, at), 90); } // 蛙鸣
  else if (type === 'tadpole') playTone(1200, 0.06, 'sine', vol * 0.3, 1100, at);
  else if (type === 'sniffer') { playTone(120, 0.3, 'sawtooth', vol * 0.8, 100, at); setTimeout(() => playTone(95, 0.35, 'sawtooth', vol * 0.6, 80, at), 180); } // 嗅探兽低吼
  else if (type === 'armadillo') playTone(300, 0.1, 'triangle', vol * 0.6, 260, at); // 犰狳轻响
  else if (type === 'sea_turtle') playTone(240, 0.2, 'sine', vol * 0.6, 210, at); // 海龟低鸣
  // —— R78 恶魂哭嚎（低频颤音：双振荡器失谐拍频 + 下滑哀嚎，ghastVoice 常量参数表）——
  else if (type === 'ghast') {
    const gv = ghastVoice();
    playTone(gv.freqA, gv.dur, 'sine', vol * gv.volMul, gv.slideA, at);
    playTone(gv.freqB, gv.dur * 0.82, 'sine', vol * gv.volMul * 0.7, gv.slideB, at);
  }
}
/** 位置化的生物叫声：16 格外静默（spatialGain 口径）；16 格内经 PannerNode 3D 空间化
 *  （R69 升级：原为纯距离增益——摆位与距离衰减由 spatialDest 的 panner 接管，sndChestAt 同口径）。 */
export function sndMobAt(type: string, x: number, y: number, z: number, v = 1) {
  if (spatialGain(x, y, z) <= 0.002) return;
  sndMob(type, v, [x, y, z]);
}
/* —— R69 掠夺者巡逻队号角（巡逻队生成时吹响；官方 Pillager Patrol 低鸣号角近似，比袭击号角 sndHorn 低沉）——
 * 巡逻队生成于 24-36 格外，超出箱子/门那套 16 格口径 → 本号角用 48 格线性衰减独立门禁：
 * 近场（<16）仍走 PannerNode 摆位；中场（16-48）全局直连按距离衰减（panner maxDistance=16 会截断远场）。 */
export const PATROL_HORN_RANGE = 48;
/** 号角距离增益（纯函数，契约测端点）：0 格 = 1，48 格及以上 = 0（线性）。 */
export function patrolHornGain(dist: number): number {
  if (dist >= PATROL_HORN_RANGE) return 0;
  return Math.max(0, 1 - Math.max(0, dist) / PATROL_HORN_RANGE);
}
export function sndPatrolHorn(x: number, y: number, z: number, v = 1): void {
  const d = listenerSet ? Math.hypot(x - listenerX, y - listenerY, z - listenerZ) : 0;
  const g = patrolHornGain(d) * (v === undefined ? 1 : v);
  if (g <= 0.002) return;
  const at = d < SND_RANGE ? [x, y, z] as const : undefined;
  playTone(131, 0.4, 'sawtooth', 0.12 * g, 98, at);
  playTone(110, 0.55, 'sawtooth', 0.14 * g, 78, at);
}

/* —— R71 爆炸距离衰减音（官方 Explosion 音量随距离衰减）——
 * 衰减口径：爆炸声比一般音效传得远（官方无固定常数），本项目按 32 格线性衰减
 *（SND_RANGE 两倍，介于一般音效 16 格与雷声回声 96 格之间）；近场（<16 格）仍走
 * PannerNode 摆位（sndPatrolHorn 同口径：panner maxDistance=16 会截断远场，
 * 中远场全局直连按距离增益衰减）。
 * 接线点：src/explosion.ts explodeAt 末尾的 playNoise/playTone 两行（白名单外，本轮未接线，
 * 同 R65 sndDoor/sndChestAt 先例）——换成 sndExplosionAt(cx + 0.5, cy + 0.5, cz + 0.5) 即得。 */
export const EXPLOSION_RANGE = 32;
/** 爆炸距离增益（纯函数，契约测端点）：0 格 = 1，EXPLOSION_RANGE 格及以上 = 0（线性）。 */
export function explosionGain(dist: number): number {
  if (dist >= EXPLOSION_RANGE) return 0;
  return Math.max(0, 1 - Math.max(0, dist) / EXPLOSION_RANGE);
}
/** 位置化爆炸音：距离衰减（explosionGain）× 音量乘数 + 近场 PannerNode 摆位（spatialDest）。
 *  合成与既有爆炸音（explosion.ts 直接 playNoise/playTone）同参数，只乘距离增益。 */
export function sndExplosionAt(x: number, y: number, z: number, v = 1): void {
  const d = listenerSet ? Math.hypot(x - listenerX, y - listenerY, z - listenerZ) : 0;
  const g = explosionGain(d) * (v === undefined ? 1 : v);
  if (g <= 0.002) return;
  const at = d < SND_RANGE ? [x, y, z] as const : undefined;
  playNoise(0.5, 'lowpass', 380, 0.55 * g, 0.8, 60, at);
  playTone(90, 0.6, 'square', 0.5 * g, 40);
}

/* —— R65 /playsound 音效注册表（命令深化 II）——
 * name → 音量乘数播放函数（v = /playsound <sound> [volume] 的乘数，1 = 原始音量）。
 * 全部走既有 playNoise/playTone/snd* 合成器，零新素材；entries 与官方 sound event 名
 * 对齐（step/dig/place/splash/…），未知名字 /playsound 侧拒绝。
 * 经 __playsoundRegistry / __playsoundNames 全局钩子暴露给 commands.ts（同
 * __craftedSerializer 先例：老契约的 audio 桩没有这张表，钩子缺失时 /playsound 优雅降级）。 */
export const PLAYSOUND_REGISTRY: Record<string, (v: number) => void> = {
  step: (v) => playNoise(0.09, 'lowpass', 650, 0.07 * v),
  dig: (v) => playNoise(0.07, 'bandpass', 700, 0.06 * v, 1.5),
  break: (v) => sndBreak(0, v),
  place: (v) => { playNoise(0.09, 'lowpass', 600, 0.13 * v); playTone(150, 0.07, 'triangle', 0.06 * v, 100); },
  splash: (v) => sndSplash(v),
  land: (v) => playNoise(0.12, 'lowpass', 320, Math.min(0.25, 0.35 * v)),
  hurt: (v) => sndHurt(v),
  horn: (v) => sndHorn(v),
  squid: (v) => sndSquid(v),
  click: (v) => sndClick(v),
  chestOpen: (v) => sndChest(true, v),
  chestClose: (v) => sndChest(false, v),
  doorOpen: (v) => sndDoor(true, v),
  doorClose: (v) => sndDoor(false, v),
  paintingBreak: (v) => sndPaintingBreak(v),
  paintingPlace: (v) => sndPaintingPlace(v),
  harvest: (v) => sndHarvest(v),
  furnaceCrackle: (v) => sndFurnaceCrackle(v),
  thunder: (v) => playNoise(0.55, 'lowpass', 240, 0.5 * v, 0.9, 50),
  caveAmbient: (v) => { playNoise(3.4, 'lowpass', 240, 0.05 * v, 0.7, 90); playTone(150, 2.8, 'sine', 0.06 * v, 85); },
};
export function playsoundNames(): string[] { return Object.keys(PLAYSOUND_REGISTRY); }
(globalThis as Record<string, unknown>).__playsoundRegistry = PLAYSOUND_REGISTRY;
(globalThis as Record<string, unknown>).__playsoundNames = playsoundNames;

/* —— 熔炉噼啪声（官方 block.furnace.fire_crackle：燃烧中随机播放、16 格衰减）——
 * 连续带通噪声承载「炉火」底噪，随机短促爆点承载「噼啪」；与雨声一样惰性创建，
 * 没有音频设备（无头测试）时直接返回，不影响逻辑。 */
let crackleSrc: AudioBufferSourceNode | null = null;
let crackleGainNode: GainNode | null = null;
let crackleFilter: BiquadFilterNode | null = null;
export function setFurnaceCrackle(level: number) {
  const context = AC, master = sndMaster;
  if (!context || !master) return;
  if (!crackleSrc) {
    if (level <= 0.002) return;
    try {
      const src = context.createBufferSource();
      src.buffer = getNoiseBuf(); src.loop = true;
      const f = context.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 0.8;
      const g = context.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(master);
      src.start();
      crackleSrc = src; crackleFilter = f; crackleGainNode = g;
    } catch { return; }
  }
  if (!crackleGainNode || !crackleFilter) return;
  crackleGainNode.gain.setTargetAtTime(Math.min(0.05, Math.max(0, level) * 0.05), context.currentTime, 0.3);
  crackleFilter.frequency.setTargetAtTime(900 + 700 * Math.min(1, level), context.currentTime, 0.3);
}
/** 单次噼啪爆点（音量已按距离衰减；走一次性音效并发预算） */
export function sndFurnaceCrackle(level: number) {
  const v = 0.05 * Math.max(0, Math.min(1, level));
  if (v <= 0.002) return;
  playTone(240 + Math.random() * 220, 0.03, 'square', v, 120 + Math.random() * 120);
}

/* —— 雨声环境音 ——
 * 官方 weather.rain 音量 0.2、16 格内可听；头顶有方块时改用更轻更闷的 weather.rain.above（0.1）。
 * 首次需要时创建循环噪声，之后只改增益与低通频率（无稳态分配）。
 * R60：室内（columnTopAt 覆盖，调用方传 muffled=true）雨声 gain 降 60%（官方雨在室内变闷）——
 * 增益衰减收进本函数，调用方只传原始降雨强度与遮挡标志。 */
let rainSrc: AudioBufferSourceNode | null = null;
let rainGainNode: GainNode | null = null;
let rainLPF: BiquadFilterNode | null = null;
let rainGainSent = -1;
let rainLpfMuffled: boolean | null = null;
/** 室内雨声增益系数：sheltered（头顶有遮挡）×0.4（降 60%），露天 ×1 */
export const INDOOR_RAIN_GAIN = 0.4;
export function rainIndoorGain(sheltered: boolean): number { return sheltered ? INDOOR_RAIN_GAIN : 1; }
export function setRainAmbient(level: number, muffled: boolean) {
  const context = AC, master = sndMaster;
  if (!context || !master) return;
  if (!rainSrc) {
    if (level <= 0.002) return;
    try {
      const src = context.createBufferSource();
      src.buffer = getNoiseBuf(); src.loop = true;
      const f = context.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 3200; f.Q.value = 0.4;
      const g = context.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(master);
      src.start();
      rainSrc = src; rainLPF = f; rainGainNode = g;
    } catch (e) { return; }
  }
  if (!rainGainNode || !rainLPF) return;
  const target = Math.min(0.2, Math.max(0, level) * 0.16 * rainIndoorGain(muffled));
  // 值变化才发：每帧 setTargetAtTime 会让 WebAudio 时间线事件表无谓增长（隐性抖动源）
  if (Math.abs(target - rainGainSent) > 0.002) {
    rainGainSent = target;
    rainGainNode.gain.setTargetAtTime(target, context.currentTime, 0.25);
  }
  if (rainLpfMuffled !== muffled) {
    rainLpfMuffled = muffled;
    rainLPF.frequency.setTargetAtTime(muffled ? 700 : 3200, context.currentTime, 0.2);
  }
}

/* —— R60 雷声距离延迟 ——
 * 闪电（光速）即时可见，雷声按声速传播：delay = dist / 340 秒——先见光、后闻声。
 * lightning.ts 的即时雷鸣承担贴身落雷（官方 16 格衰减距离内），本模块的回声层只补远场：
 * 落雷 16 格外开始出现随距离延迟到达的隆隆回声，96 格外不可闻。 */
export const SOUND_SPEED = 340; // 声速（格/秒）
export const THUNDER_ECHO_NEAR = 16; // 即时雷鸣覆盖半径（格）
export const THUNDER_ECHO_FAR = 96;  // 回声可闻上限（格）
/** 雷声传播延迟（秒）= dist / 340；负距离钳为 0 */
export function thunderDelay(dist: number): number {
  return Math.max(0, dist) / SOUND_SPEED;
}
/** 远场回声增益系数：≤NEAR 为 0（即时雷鸣已覆盖），NEAR→NEAR+32 线性升至峰值 1，→FAR 线性归 0 */
export function thunderEchoGain(dist: number): number {
  const d = Math.max(0, dist) - THUNDER_ECHO_NEAR;
  if (d <= 0) return 0;
  if (d >= THUNDER_ECHO_FAR - THUNDER_ECHO_NEAR) return 0;
  return Math.min(1, d / 32) * (1 - d / (THUNDER_ECHO_FAR - THUNDER_ECHO_NEAR));
}
/** 远场雷声回声：按 thunderDelay(dist) 延迟播放低频隆隆（音量随 thunderEchoGain 衰减）。
 *  无音频设备 / 回声不可闻时直接不排定时器。 */
export function scheduleThunder(dist: number): void {
  const g = thunderEchoGain(dist);
  if (g <= 0.002) return;
  const vol = 0.5 * g;
  const ms = Math.round(thunderDelay(dist) * 1000);
  setTimeout(() => playNoise(0.55, 'lowpass', 240, vol, 0.9, 50), ms);
}

/* —— 洞穴氛围音（官方 ambient.cave 近似）——
 * 边界：官方洞穴氛围音没有固定的播放周期常数（随机采样触发），25~60s 的间隔为体验校准值。
 * 本模块不做 DOM/Three 依赖；undergroundDark（光照+深度判断）由调用方（main.ts）每帧传入。
 * 无音频设备（无头测试）时所有调用安全 no-op（AC 为空直接返回）。 */
const CAVE_AMBIENCE_MIN = 25; // 播放间隔下限（秒）
const CAVE_AMBIENCE_MAX = 60; // 播放间隔上限（秒）
let caveAmbienceTimer = CAVE_AMBIENCE_MIN + Math.random() * (CAVE_AMBIENCE_MAX - CAVE_AMBIENCE_MIN);
/** 单次洞穴氛围：低通噪声垫底 + 随机音高的低频长音下滑衰减（官方为随机采样组，此处程序化近似；音量刻意压低）。 */
function playCaveAmbientSound() {
  const base = 90 + Math.random() * 130; // 随机基频 ~90..220Hz
  playNoise(3.4, 'lowpass', 240 + Math.random() * 160, 0.05, 0.7, 90);
  playTone(base, 2.8 + Math.random() * 1.6, 'sine', 0.06, base * 0.55);
}
/** 每帧推进：undergroundDark=true（玩家在黑暗地下）时按 25~60s 随机间隔播一次洞穴氛围。
 *  不在黑暗地下时计时不下探到最小间隔以下（重新进洞后至少再等一个最小间隔，避免进洞瞬间爆音）。 */
export function updateCaveAmbience(dt: number, undergroundDark: boolean): void {
  if (!AC) return;
  if (!(dt > 0)) return; // NaN / 非正 dt 直接忽略
  if (!undergroundDark) { caveAmbienceTimer = Math.max(caveAmbienceTimer, CAVE_AMBIENCE_MIN); return; }
  caveAmbienceTimer -= dt;
  if (caveAmbienceTimer > 0) return;
  playCaveAmbientSound();
  caveAmbienceTimer = CAVE_AMBIENCE_MIN + Math.random() * (CAVE_AMBIENCE_MAX - CAVE_AMBIENCE_MIN);
}
