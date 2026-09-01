/* 我的世界 — 网页版
 * 音效（WebAudio 程序化合成，零素材文件）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */
import { AC, _noiseBuf, _setAC, _setSndLPF, _setSndMaster, _set_noiseBuf, muted, sndLPF, sndMaster } from './config';
import { BEDROCK, BRICKS, COBBLE, GRAVEL, LOG, PLANKS, SAND, STONE } from './blocks';
import { sunDir } from './render';


/* ============================================================
   音效（WebAudio 程序化合成：脚步 / 挖掘 / 放置 / 环境音）
============================================================ */
export function initAudio() {
  if (AC) { if (AC.state === 'suspended') AC.resume().catch(() => {}); return; }
  try { _setAC(new ((window as any).AudioContext || (window as any).webkitAudioContext)()); } catch (e) { return; }
  _setSndMaster(AC.createGain()); sndMaster.gain.value = 0.55;
  _setSndLPF(AC.createBiquadFilter()); sndLPF.type = 'lowpass'; sndLPF.frequency.value = 20000;
  sndMaster.connect(sndLPF); sndLPF.connect(AC.destination);
  startAmbient();
}
function getNoiseBuf() {
  if (!_noiseBuf) {
    _set_noiseBuf(AC.createBuffer(1, AC.sampleRate, AC.sampleRate));
    const d = _noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return _noiseBuf;
}
export function playNoise(dur, type?, freq?, vol?, q?, slideTo?) {
  if (!AC || muted) return;
  try {
    const src = AC.createBufferSource();
    src.buffer = getNoiseBuf(); src.loop = true;
    src.playbackRate.value = 0.7 + Math.random() * 0.6;
    const f = AC.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    if (q) f.Q.value = q;
    if (slideTo) f.frequency.linearRampToValueAtTime(slideTo, AC.currentTime + dur);
    const g = AC.createGain();
    g.gain.setValueAtTime(vol, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + dur);
    src.connect(f); f.connect(g); g.connect(sndMaster);
    src.start(); src.stop(AC.currentTime + dur + 0.05);
  } catch (e) { /* 忽略音频错误 */ }
}
export function playTone(freq, dur, type?, vol?, slideTo?) {
  if (!AC || muted) return;
  try {
    const o = AC.createOscillator(); o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, AC.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), AC.currentTime + dur);
    const g = AC.createGain();
    g.gain.setValueAtTime(vol, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + dur);
    o.connect(g); g.connect(sndMaster);
    o.start(); o.stop(AC.currentTime + dur + 0.05);
  } catch (e) { /* 忽略音频错误 */ }
}
export function sndStep(mat) {
  const v = 0.07;
  if (mat === STONE || mat === COBBLE || mat === BRICKS || mat === BEDROCK) playNoise(0.09, 'bandpass', 1300 + Math.random() * 300, v, 2);
  else if (mat === SAND || mat === GRAVEL) playNoise(0.12, 'lowpass', 900, v + 0.02);
  else if (mat === LOG || mat === PLANKS) { playNoise(0.08, 'lowpass', 500, v); playTone(170 + Math.random() * 30, 0.06, 'triangle', 0.05); }
  else playNoise(0.1, 'lowpass', 650, v); // 草 / 泥土 / 树叶
}
export function sndDig(mat) { playNoise(0.07, 'bandpass', (mat === STONE || mat === COBBLE) ? 1100 : 700, 0.06, 1.5); }
export function sndBreak(mat) {
  playNoise(0.18, 'lowpass', (mat === STONE || mat === COBBLE || mat === BRICKS) ? 950 : 600, 0.16);
  playTone((mat === STONE || mat === COBBLE) ? 320 : 200, 0.12, 'triangle', 0.08, 90);
}
export function sndPlace() { playNoise(0.09, 'lowpass', 600, 0.13); playTone(150, 0.07, 'triangle', 0.06, 100); }
export function sndSplash(v) { playNoise(0.32, 'bandpass', 520, 0.22 * (v === undefined ? 1 : v), 0.8, 1500); }
export function sndLand(v) { playNoise(0.12, 'lowpass', 320, Math.min(0.25, v / 55)); }
export function sndClick() { playTone(880, 0.05, 'square', 0.045); }
function startAmbient() {
  // 持续的风声（低通噪声 + 慢速调制）
  const wind = AC.createBufferSource();
  wind.buffer = getNoiseBuf(); wind.loop = true;
  const wf = AC.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 320;
  const wg = AC.createGain(); wg.gain.value = 0.028;
  const lfo = AC.createOscillator(); lfo.frequency.value = 0.09;
  const lfoG = AC.createGain(); lfoG.gain.value = 150;
  lfo.connect(lfoG); lfoG.connect(wf.frequency);
  wind.connect(wf); wf.connect(wg); wg.connect(sndMaster);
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
export function sndHurt(v?) { playTone(180, 0.14, 'square', 0.11 * (v === undefined ? 1 : v), 90); playNoise(0.08, 'lowpass', 500, 0.06); }
export function sndMob(type, v?) {
  const vol = 0.08 * (v === undefined ? 1 : v);
  if (type === 'pig') playTone(300, 0.12, 'sawtooth', vol, 210);
  else if (type === 'sheep') { playTone(360, 0.2, 'sawtooth', vol * 0.9, 305); playTone(352, 0.18, 'sawtooth', vol * 0.5, 300); }
  else if (type === 'cow') playTone(150, 0.34, 'sawtooth', vol, 105);
  else if (type === 'chicken') { playTone(640, 0.07, 'square', vol * 0.7); setTimeout(() => playTone(560, 0.08, 'square', vol * 0.6), 110); }
  else if (type === 'villager') playTone(210, 0.24, 'triangle', vol, 158);
}
