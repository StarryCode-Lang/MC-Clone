/* 奇观世界的单批次环境粒子：所有地标共享一个 Points draw call。
 * 粒子只在已知程序化巨构附近出现，用稀疏的符文微光强化轮廓与纵深。 */
import * as THREE from 'three';
import { AC, FANTASY_WORLD, muted, reducedMotion } from './config';
import { achvWonder } from './achievements';
import { hash2 } from './noise';
import { player } from './player';
import { scene } from './render';
import {
  airshipCenter, aqueductCenter, babelCenter, bridgeCenter, cathedralCenter, citadelCenter,
  colossusCenter, colosseumCenter, continentCenter, crystalCenter, elevatorCenter, factoryCenter,
  gardensCenter, gizaCenter, heliosCenter, invertedCenter, lighthouseCenter, megatowerCenter,
  obeliskCenter, orbitalCenter, pantheonCenter, parthenonCenter, ringCenter, skycastleCenter, wallCenter,
  windmillCenter, wonderCenter, zigguratCenter,
} from './worldgen';

const MAX_MOTES = 144;
const positions = new Float32Array(MAX_MOTES * 3);
const colors = new Float32Array(MAX_MOTES * 3);
const bases: Array<{ x: number; y: number; z: number; phase: number; drift: number }> = [];
for (let i = 0; i < MAX_MOTES; i++) positions[i * 3 + 1] = -9999;
const geometry = new THREE.BufferGeometry();
geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
geometry.setDrawRange(0, 0);
const material = new THREE.PointsMaterial({
  size: 0.82,
  vertexColors: true,
  transparent: true,
  opacity: 0.72,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  fog: true,
});
const motes = new THREE.Points(geometry, material);
motes.frustumCulled = false;
motes.renderOrder = 3;
motes.visible = FANTASY_WORLD;
scene.add(motes);

type WonderCenter = { x: number; z: number; y?: number; topY?: number; h?: number; sd?: number; R?: number };
type WonderDefinition = { kind: string; cell: number; center: (rx: number, rz: number) => WonderCenter | null; radius: number; lift: number; span: number; color: number };

const defs: WonderDefinition[] = [
  { kind: 'citadel', cell: 320, center: citadelCenter, radius: 108, lift: 24, span: 300, color: 0xffd36b },
  { kind: 'colossus', cell: 320, center: colossusCenter, radius: 30, lift: 10, span: 145, color: 0x79d9ff },
  { kind: 'ring', cell: 400, center: ringCenter, radius: 116, lift: -18, span: 42, color: 0xc6ecff },
  { kind: 'wonder', cell: 192, center: wonderCenter, radius: 100, lift: 12, span: 220, color: 0xd9a5ff },
  { kind: 'ziggurat', cell: 288, center: zigguratCenter, radius: 205, lift: 8, span: 105, color: 0xffc65a },
  { kind: 'continent', cell: 448, center: continentCenter, radius: 230, lift: -24, span: 120, color: 0x8ef2c2 },
  { kind: 'crystal', cell: 512, center: crystalCenter, radius: 205, lift: 8, span: 210, color: 0x8ce8ff },
  // R21 远古时代巨构
  { kind: 'giza', cell: 352, center: gizaCenter, radius: 120, lift: 40, span: 130, color: 0xffd36b },
  { kind: 'babel', cell: 448, center: babelCenter, radius: 60, lift: 120, span: 300, color: 0x9db8ff },
  { kind: 'gardens', cell: 384, center: gardensCenter, radius: 66, lift: 30, span: 110, color: 0x8ef2a2 },
  { kind: 'obelisk', cell: 288, center: obeliskCenter, radius: 90, lift: 50, span: 160, color: 0xffe9a0 },
  // R22 古典时代巨构
  { kind: 'parthenon', cell: 384, center: parthenonCenter, radius: 68, lift: 26, span: 90, color: 0xfdf6e3 },
  { kind: 'pantheon', cell: 448, center: pantheonCenter, radius: 46, lift: 44, span: 120, color: 0xffe0b0 },
  { kind: 'colosseum', cell: 448, center: colosseumCenter, radius: 84, lift: 26, span: 100, color: 0xe8d5a3 },
  { kind: 'aqueduct', cell: 320, center: aqueductCenter, radius: 150, lift: 20, span: 60, color: 0xcfe0ff },
  { kind: 'helios', cell: 512, center: heliosCenter, radius: 24, lift: 46, span: 130, color: 0x9fe0c0 },
  // R23 中世纪巨构
  { kind: 'cathedral', cell: 400, center: cathedralCenter, radius: 58, lift: 60, span: 260, color: 0xcfd8ff },
  { kind: 'greatwall', cell: 448, center: wallCenter, radius: 250, lift: 16, span: 40, color: 0xd8cfc0 },
  { kind: 'skycastle', cell: 352, center: skycastleCenter, radius: 44, lift: 100, span: 120, color: 0xa8c8ff },
  { kind: 'windmills', cell: 288, center: windmillCenter, radius: 62, lift: 40, span: 90, color: 0xe8d0a0 },
  // R24 近代工业巨构
  { kind: 'lighthouse', cell: 320, center: lighthouseCenter, radius: 17, lift: 110, span: 120, color: 0xfff2b0 },
  { kind: 'factory', cell: 448, center: factoryCenter, radius: 60, lift: 44, span: 100, color: 0xffb090 },
  { kind: 'bridge', cell: 448, center: bridgeCenter, radius: 200, lift: 50, span: 60, color: 0xc0d0e0 },
  { kind: 'airship', cell: 448, center: airshipCenter, radius: 66, lift: 90, span: 110, color: 0xd0e8ff },
  // R25 现代未来巨构
  { kind: 'megatower', cell: 448, center: megatowerCenter, radius: 44, lift: 160, span: 320, color: 0xbfe8ff },
  { kind: 'elevator', cell: 448, center: elevatorCenter, radius: 60, lift: 220, span: 260, color: 0xe0f0ff },
  { kind: 'orbital', cell: 512, center: orbitalCenter, radius: 180, lift: 0, span: 30, color: 0xa0c8ff },
  { kind: 'inverted', cell: 512, center: invertedCenter, radius: 54, lift: -40, span: 180, color: 0xc0a8ff },
];
let anchorX = Infinity;
let anchorZ = Infinity;
let closestWonder: { kind: string; d2: number } | null = null; // R28 邻近成就用

function rebuildMotes() {
  anchorX = player.pos.x;
  anchorZ = player.pos.z;
  const candidates: Array<WonderDefinition & WonderCenter & { d2: number }> = [];
  const searchRadius = 720;
  for (const def of defs) {
    const rx0 = Math.floor((player.pos.x - searchRadius) / def.cell);
    const rx1 = Math.floor((player.pos.x + searchRadius) / def.cell);
    const rz0 = Math.floor((player.pos.z - searchRadius) / def.cell);
    const rz1 = Math.floor((player.pos.z + searchRadius) / def.cell);
    for (let rz = rz0; rz <= rz1; rz++) for (let rx = rx0; rx <= rx1; rx++) {
      const c = def.center(rx, rz);
      if (!c) continue;
      const d2 = (c.x - player.pos.x) ** 2 + (c.z - player.pos.z) ** 2;
      if (d2 <= searchRadius * searchRadius) candidates.push({ ...def, ...c, d2 });
    }
  }
  candidates.sort((a, b) => a.d2 - b.d2);
  closestWonder = candidates[0] ? { kind: candidates[0].kind, d2: candidates[0].d2 } : null;
  bases.length = 0;
  const anchors = candidates.slice(0, 6);
  const perAnchor = Math.max(12, Math.min(32, Math.floor(MAX_MOTES / Math.max(1, anchors.length))));
  let cursor = 0;
  for (const a of anchors) {
    const baseY = a.y ?? a.topY ?? a.h ?? 40;
    const color = new THREE.Color(a.color);
    for (let i = 0; i < perAnchor && cursor < MAX_MOTES; i++, cursor++) {
      const seed = hash2(a.x + i * 31, a.z - i * 17, 0x71a5);
      const angle = seed * Math.PI * 2 + i * 2.399963;
      const radius = a.radius * (0.2 + hash2(a.x - i * 7, a.z + i * 13, 0x33e1) * 0.8);
      const y = baseY + a.lift + hash2(a.x + i * 19, a.z + i * 23, 0x9e37) * a.span;
      const x = a.x + Math.cos(angle) * radius;
      const z = a.z + Math.sin(angle) * radius;
      bases.push({ x, y, z, phase: angle, drift: 0.3 + seed * 0.7 });
      positions[cursor * 3] = x;
      positions[cursor * 3 + 1] = y;
      positions[cursor * 3 + 2] = z;
      colors[cursor * 3] = color.r;
      colors[cursor * 3 + 1] = color.g;
      colors[cursor * 3 + 2] = color.b;
    }
  }
  geometry.setDrawRange(0, cursor);
  geometry.attributes.color.needsUpdate = true;
}

export function updateWonderFx(now: number) {
  if (!FANTASY_WORLD) return;
  if ((player.pos.x - anchorX) ** 2 + (player.pos.z - anchorZ) ** 2 > 96 * 96) rebuildMotes();
  // R28 邻近成就：最近地标 < 96 格触发时代探索成就（rebuildMotes 已按 d2 排序）
  if (closestWonder && closestWonder.d2 <= 96 * 96) achvWonder(closestWonder.kind);
  const still = reducedMotion();
  for (let i = 0; i < bases.length; i++) {
    const p = bases[i];
    const wobble = still ? 0 : Math.sin(now * p.drift + p.phase) * 0.7;
    positions[i * 3] = p.x + wobble;
    positions[i * 3 + 1] = p.y + (still ? 0 : Math.sin(now * 0.45 + p.phase) * 1.4);
    positions[i * 3 + 2] = p.z + (still ? 0 : Math.cos(now * p.drift + p.phase) * 0.7);
  }
  geometry.attributes.position.needsUpdate = bases.length > 0;
  material.opacity = still ? 0.5 : 0.66 + Math.sin(now * 1.3) * 0.06;
  updateWonderDrone();
}

/* —— R26 巨物音景：靠近巨型地标时的低频嗡鸣（双振荡器拍频 + 距离驱动音量）——
 * 走全局 AudioContext（initAudio 之后可用）；M 静音与 reducedMotion 直接归零。 */
let droneGain: GainNode | null = null;
let droneOscA: OscillatorNode | null = null;
let droneOscB: OscillatorNode | null = null;
let droneDist2 = Infinity;
function ensureDrone(): void {
  if (droneGain || !AC) return;
  try {
    droneGain = AC.createGain();
    droneGain.gain.value = 0;
    droneGain.connect(AC.destination);
    const mk = (freq: number): OscillatorNode => {
      const o = AC!.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq;
      o.connect(droneGain!);
      o.start();
      return o;
    };
    droneOscA = mk(43.2); // 双振荡器 1.3Hz 拍频 → 缓慢起伏的「巨物心跳」
    droneOscB = mk(44.5);
  } catch { /* AudioContext 不可用时静默降级 */ }
}
function updateWonderDrone(): void {
  if (!AC) return;
  ensureDrone();
  if (!droneGain || !droneOscA || !droneOscB) return;
  // 取最近候选距离（rebuildMotes 的 bases 是粒子位置，直接用粒子最近距离近似）
  let best2 = Infinity;
  for (const p of bases) {
    const d2 = (p.x - player.pos.x) ** 2 + (p.z - player.pos.z) ** 2;
    if (d2 < best2) best2 = d2;
  }
  droneDist2 = best2;
  const near = Math.sqrt(best2);
  const t = Math.max(0, Math.min(1, 1 - near / 300)); // 300 格内线性渐强
  const target = muted ? 0 : t * t * 0.24;
  droneGain.gain.setTargetAtTime(target, AC.currentTime, 0.6);
  const wobble = 1 + Math.sin(performance.now() * 0.00021) * 0.04;
  droneOscA.frequency.setTargetAtTime(43.2 * wobble, AC.currentTime, 1.2);
  droneOscB.frequency.setTargetAtTime(44.5 * wobble, AC.currentTime, 1.2);
}
