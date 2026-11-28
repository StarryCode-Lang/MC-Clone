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
const bases: Array<{ x: number; y: number; z: number; phase: number; drift: number; kind: string; isShard?: boolean; baseColor?: THREE.Color }> = [];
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
type WonderDefinition = { kind: string; cell: number; center: (rx: number, rz: number) => WonderCenter | null; radius: number; lift: number; span: number; color: number;
  /** R43 碎块环（与 worldgen stampWonder 的 floatShards 参数同步；[dy, radius, count]）+ 碎块 mote 亮色。
   *  R60 起：worldgen 没有 floatShards 的巨构（wonder/aqueduct/megatower 等 13 个）也配碎块 mote 环——
   *  纯光点装饰环，不依赖 worldgen 方块，只为「每座巨构一种粒子色」。 */
  shards?: Array<[number, number, number]>; shardColor?: number; }

/* —— R60 巨构专属音色映射：kind → 双振荡器频率 [A, B]（拍频 = B - A 决定「心跳」快慢）——
 * citadel 低沉号角 / crystal 清脆晶振 / factory 工业炉火低吼 / inverted 倒悬塔虚空回响；
 * 未入表的 kind 走默认（原 R26 双振荡器 1.3Hz 拍频）。 */
export const WONDER_DRONE_VOICES: Record<string, [number, number]> = {
  citadel: [43, 44],        // 低沉号角（1Hz 拍频巨物心跳）
  crystal: [880, 884],      // 清脆晶振（4Hz 拍频高频颤鸣）
  factory: [30, 33],        // 工业炉火低吼（3Hz 拍频）
  inverted: [55, 55.5],     // 虚空回响（0.5Hz 拍频，倒悬塔）
  wonder: [65.4, 66],       // 主奇观圣咏（C2 基频）
  colossus: [32.7, 34],     // 巨像心跳（1.3Hz 拍频、更低沉）
  orbital: [110, 110.9],    // 天环嗡鸣（近高频持续共振）
  megatower: [82.4, 83.2],  // 摩天塔风鸣（E2）
  ziggurat: [49, 49.6],     // 神庙低吟（G1）
  continent: [41.2, 41.8],  // 浮空大陆低鸣（E1）
};
/** 默认音色（R26 原始 43.2/44.5，1.3Hz 拍频）——未知 kind 与无地标时使用 */
export const WONDER_DRONE_DEFAULT: [number, number] = [43.2, 44.5];
/** 查巨构音色（返回副本，调用方可安全改写）；未知 kind → 默认音色 */
export function wonderDroneVoice(kind: string | null | undefined): [number, number] {
  const v = kind ? WONDER_DRONE_VOICES[kind] : undefined;
  return v ? [v[0], v[1]] : [WONDER_DRONE_DEFAULT[0], WONDER_DRONE_DEFAULT[1]];
}

/* —— R66 每巨构环境音变奏 II：节拍脉冲节奏 ——
 * R60 只做了双振荡器频率（拍频 = 「心跳」快慢），本轮给每 kind 加周期性脉冲节奏：
 * { bpm, pattern } —— pattern 是每拍音量权重循环（1 = 整拍最强、0 = 休止），
 * updateWonderDrone 按全局时间推进拍号，鼓点式衰减包络调制 drone 增益，
 * 同一座巨构的嗡鸣因此带可辨识的呼吸节奏，不同巨构节奏模式互不相同。
 * 全 10 个 R60 音色 kind 一一入表（未入表的 kind 与无地标走默认缓拍）。 */
export interface WonderDroneRhythm { bpm: number; pattern: readonly number[] }
export const WONDER_DRONE_RHYTHMS: Record<string, WonderDroneRhythm> = {
  citadel:   { bpm: 24, pattern: [1, 0, 0.55, 0] },            // 号角：慢双鼓点
  crystal:   { bpm: 108, pattern: [1, 0.35, 0.6, 0.35] },      // 晶振：碎拍闪烁
  factory:   { bpm: 60, pattern: [1, 0.2, 1, 0.2] },           // 炉火：规整活塞脉冲
  inverted:  { bpm: 12, pattern: [1, 0.25] },                  // 倒悬塔：极缓潮汐
  wonder:    { bpm: 30, pattern: [1, 0.5, 0.75, 0.5] },        // 圣咏：咏叹起伏
  colossus:  { bpm: 26, pattern: [1, 0.3, 0, 0.6, 0, 0.3] },   // 巨像：心跳三连
  orbital:   { bpm: 84, pattern: [0.6, 1, 0.6, 0.3] },         // 天环：共振摆动
  megatower: { bpm: 48, pattern: [1, 0.4, 0.7, 0.4, 0.85, 0.4] }, // 风鸣：层楼错拍
  ziggurat:  { bpm: 20, pattern: [1, 0, 0.4] },                // 神庙：石门缓叩
  continent: { bpm: 15, pattern: [1, 0.45, 0.7] },             // 浮空大陆：漂移呼吸
};
/** 默认节奏（未知 kind / 无地标：39bpm 双拍缓动，对应 R26 1.3Hz 拍频量级） */
export const WONDER_DRONE_RHYTHM_DEFAULT: WonderDroneRhythm = { bpm: 39, pattern: [1, 0.3] };
/** 查巨构节奏（未知 kind → 默认节奏；返回表内对象，调用方不得改写） */
export function wonderDroneRhythm(kind: string | null | undefined): WonderDroneRhythm {
  const r = kind ? WONDER_DRONE_RHYTHMS[kind] : undefined;
  return r ?? WONDER_DRONE_RHYTHM_DEFAULT;
}
/** 单拍时长（秒）= 60 / bpm（契约 / 调试用）。 */
export function wonderDroneBeatSec(kind: string | null | undefined): number {
  return 60 / wonderDroneRhythm(kind).bpm;
}
/** 完整节奏周期（秒）= 拍长 × pattern 长度；pulse(t) 以此为周期循环（契约断言用）。 */
export function wonderDroneCycleSec(kind: string | null | undefined): number {
  const r = wonderDroneRhythm(kind);
  return (60 / r.bpm) * r.pattern.length;
}
/** 节拍脉冲包络（纯函数）：tSec 时刻的音量权重 0..1 —— 拍头取 pattern[i]、拍内线性衰减到 0
 *  （鼓点质感）；负时间钳为 0。updateWonderDrone 以 (floor + pulse×range) 调制 drone 增益。 */
export function wonderDronePulse(kind: string | null | undefined, tSec: number): number {
  const r = wonderDroneRhythm(kind);
  if (!(tSec > 0)) return 0;
  const beatLen = 60 / r.bpm;
  const beat = tSec / beatLen;
  const i = Math.floor(beat) % r.pattern.length;
  const frac = beat - Math.floor(beat);
  const w = r.pattern[i] ?? 0;
  return w * (1 - frac);
}
/** 全部巨构 kind（契约 / 调试用） */
export function wonderKinds(): string[] { return defs.map(d => d.kind); }
/** 巨构定义快照（粒子色 / 碎块环；契约断言用） */
export function wonderDef(kind: string): { kind: string; color: number; shardColor?: number; shards?: ReadonlyArray<[number, number, number]> } | undefined {
  const d = defs.find(x => x.kind === kind);
  return d ? { kind: d.kind, color: d.color, shardColor: d.shardColor, shards: d.shards } : undefined;
}

const defs: WonderDefinition[] = [
  { kind: 'citadel', cell: 320, center: citadelCenter, radius: 108, lift: 24, span: 300, color: 0xffd36b , shards: [[120, 40, 10], [210, 55, 10], [300, 44, 10]], shardColor: 0xfff2b0 },
  { kind: 'colossus', cell: 320, center: colossusCenter, radius: 30, lift: 10, span: 145, color: 0x79d9ff , shards: [[20, 26, 10], [34, 40, 12], [46, 30, 8]], shardColor: 0x79d9ff },
  { kind: 'ring', cell: 400, center: ringCenter, radius: 116, lift: -18, span: 42, color: 0xc6ecff , shards: [[40, 62, 14], [-30, 55, 12]], shardColor: 0xc6ecff },
  { kind: 'wonder', cell: 192, center: wonderCenter, radius: 100, lift: 12, span: 220, color: 0xd9a5ff , shards: [[80, 52, 10], [150, 38, 8]], shardColor: 0xe7c2ff },
  { kind: 'ziggurat', cell: 288, center: zigguratCenter, radius: 205, lift: 8, span: 105, color: 0xffc65a , shards: [[60, 90, 14], [130, 60, 10]], shardColor: 0xffe9a0 },
  { kind: 'continent', cell: 448, center: continentCenter, radius: 230, lift: -24, span: 120, color: 0x8ef2c2 , shards: [[70, 138, 16], [140, 103, 12]], shardColor: 0x8ef2c2 },
  { kind: 'crystal', cell: 512, center: crystalCenter, radius: 205, lift: 8, span: 210, color: 0x8ce8ff , shards: [[150, 130, 16], [240, 90, 12]], shardColor: 0x8ce8ff },
  // R21 远古时代巨构
  { kind: 'giza', cell: 352, center: gizaCenter, radius: 120, lift: 40, span: 130, color: 0xffd36b , shards: [[90, 70, 12]], shardColor: 0xffd36b },
  { kind: 'babel', cell: 448, center: babelCenter, radius: 60, lift: 120, span: 300, color: 0x9db8ff , shards: [[50, 46, 12], [110, 30, 10]], shardColor: 0x9db8ff },
  { kind: 'gardens', cell: 384, center: gardensCenter, radius: 66, lift: 30, span: 110, color: 0x8ef2a2 , shards: [[40, 60, 12]], shardColor: 0x8ef2a2 },
  { kind: 'obelisk', cell: 288, center: obeliskCenter, radius: 90, lift: 50, span: 160, color: 0xffe9a0 , shards: [[150, 40, 10], [210, 26, 8]], shardColor: 0xffe9a0 },
  // R22 古典时代巨构
  { kind: 'parthenon', cell: 384, center: parthenonCenter, radius: 68, lift: 26, span: 90, color: 0xfdf6e3 , shards: [[60, 46, 10]], shardColor: 0xfdf6e3 },
  { kind: 'pantheon', cell: 448, center: pantheonCenter, radius: 46, lift: 44, span: 120, color: 0xffe0b0 , shards: [[50, 40, 10]], shardColor: 0xffe0b0 },
  { kind: 'colosseum', cell: 448, center: colosseumCenter, radius: 84, lift: 26, span: 100, color: 0xe8d5a3 , shards: [[40, 42, 12]], shardColor: 0xe8d5a3 },
  { kind: 'aqueduct', cell: 320, center: aqueductCenter, radius: 150, lift: 20, span: 60, color: 0xcfe0ff , shards: [[30, 108, 12]], shardColor: 0xe2ecff },
  { kind: 'helios', cell: 512, center: heliosCenter, radius: 24, lift: 46, span: 130, color: 0x9fe0c0 , shards: [[40, 40, 10]], shardColor: 0xfff2b0 },
  // R23 中世纪巨构
  { kind: 'cathedral', cell: 400, center: cathedralCenter, radius: 58, lift: 60, span: 260, color: 0xcfd8ff , shards: [[110, 50, 12]], shardColor: 0xcfd8ff },
  { kind: 'greatwall', cell: 448, center: wallCenter, radius: 250, lift: 16, span: 40, color: 0xd8cfc0 , shards: [[18, 170, 14]], shardColor: 0xeae2d2 },
  { kind: 'skycastle', cell: 352, center: skycastleCenter, radius: 44, lift: 100, span: 120, color: 0xa8c8ff , shards: [[55, 28, 8], [105, 20, 8]], shardColor: 0xc2dcff },
  { kind: 'windmills', cell: 288, center: windmillCenter, radius: 62, lift: 40, span: 90, color: 0xe8d0a0 , shards: [[45, 42, 10]], shardColor: 0xf2dfb4 },
  // R24 近代工业巨构
  { kind: 'lighthouse', cell: 320, center: lighthouseCenter, radius: 17, lift: 110, span: 120, color: 0xfff2b0 , shards: [[55, 11, 8], [95, 8, 8]], shardColor: 0xfff8cc },
  { kind: 'factory', cell: 448, center: factoryCenter, radius: 60, lift: 44, span: 100, color: 0xffb090 , shards: [[48, 42, 10]], shardColor: 0xffc4a8 },
  { kind: 'bridge', cell: 448, center: bridgeCenter, radius: 200, lift: 50, span: 60, color: 0xc0d0e0 , shards: [[28, 140, 12]], shardColor: 0xd4e2ee },
  { kind: 'airship', cell: 448, center: airshipCenter, radius: 66, lift: 90, span: 110, color: 0xd0e8ff , shards: [[52, 46, 10]], shardColor: 0xdff1ff },
  // R25 现代未来巨构
  { kind: 'megatower', cell: 448, center: megatowerCenter, radius: 44, lift: 160, span: 320, color: 0xbfe8ff , shards: [[110, 28, 8], [210, 22, 8]], shardColor: 0xd6f0ff },
  { kind: 'elevator', cell: 448, center: elevatorCenter, radius: 60, lift: 220, span: 260, color: 0xe0f0ff , shards: [[85, 40, 8], [170, 30, 8]], shardColor: 0xeff7ff },
  { kind: 'orbital', cell: 512, center: orbitalCenter, radius: 180, lift: 0, span: 30, color: 0xa0c8ff , shards: [[12, 150, 14]], shardColor: 0xbcdcff },
  { kind: 'inverted', cell: 512, center: invertedCenter, radius: 54, lift: -40, span: 180, color: 0xc0a8ff , shards: [[60, 36, 10], [-80, 30, 8]], shardColor: 0xd4c0ff },
];
/* —— R61 environment challenge：挑战光柱（地标中心垂直光柱粒子束）——
 * 每座入表巨构一根半透明 additive 光柱（THREE.CylinderGeometry 开口圆台，上端无盖），
 * 颜色取该巨构 defs.color（与粒子色同源），高度按 5 档挑战梯度（32/48/64/80/96）。
 * 光柱在 updateWonderFx 每帧自旋 + 呼吸闪烁（additive 半透明，reducedMotion 静止定亮）；
 * 候选与 mote 锚点同源（rebuildMotes 的 candidates，取最近 ≤6 根），无二次扫格。
 * 10 座先做（余 18 座按后续批次扩展）：入表 kind → 高度档序号（0-4）。 */
export const CHALLENGE_PILLAR_HEIGHTS: readonly number[] = [32, 48, 64, 80, 96];
const CHALLENGE_PILLAR_TIERS: Record<string, number> = {
  citadel: 4, colossus: 1, wonder: 2, crystal: 3, ziggurat: 1,
  giza: 2, babel: 4, lighthouse: 0, megatower: 3, inverted: 0,
};
/** 挑战光柱定义快照（契约/调试用）：kind / 高度 / 颜色（= defs.color 粒子色同源）。 */
export function challengePillarDef(kind: string): { kind: string; h: number; color: number } | undefined {
  const tier = CHALLENGE_PILLAR_TIERS[kind];
  const d = tier === undefined ? undefined : defs.find(x => x.kind === kind);
  return d ? { kind, h: CHALLENGE_PILLAR_HEIGHTS[tier], color: d.color } : undefined;
}
/** 全部入表巨构 kind（契约/调试用）。 */
export function challengePillarKinds(): string[] { return Object.keys(CHALLENGE_PILLAR_TIERS); }

interface PillarBeam { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; x: number; z: number; y0: number; h: number; phase: number; spin: number }
const pillars: PillarBeam[] = [];
const PILLAR_GEO_CACHE = new Map<number, THREE.CylinderGeometry>();
/** 光柱几何（按高度档缓存共享；开口圆台 12 段，底部略宽的粒子束轮廓）。 */
function pillarGeo(h: number): THREE.CylinderGeometry {
  let g = PILLAR_GEO_CACHE.get(h);
  if (!g) { g = new THREE.CylinderGeometry(0.55, 0.7, h, 12, 1, true); PILLAR_GEO_CACHE.set(h, g); }
  return g;
}
/** 挑战光柱运行时快照（契约/调试用）：活跃光柱的位置/高度/自旋角/透明度。 */
export function challengePillarState(): Array<{ x: number; z: number; h: number; rotY: number; opacity: number }> {
  return pillars.map(p => ({ x: p.x, z: p.z, h: p.h, rotY: p.mesh.rotation.y, opacity: p.mat.opacity }));
}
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
      bases.push({ x, y, z, phase: angle, drift: 0.3 + seed * 0.7, kind: a.kind });
      positions[cursor * 3] = x;
      positions[cursor * 3 + 1] = y;
      positions[cursor * 3 + 2] = z;
      colors[cursor * 3] = color.r;
      colors[cursor * 3 + 1] = color.g;
      colors[cursor * 3 + 2] = color.b;
    }
  }
  // R46-D1213：碎块环 mote（悬浮碎块的精灵光点，随环呼吸浮动闪烁）——与 stamp floatShards 同参数语言
  for (const a of anchors) {
    if (!a.shards || !a.shardColor || cursor >= MAX_MOTES) continue;
    const sc = new THREE.Color(a.shardColor);
    const baseY = a.y ?? a.topY ?? a.h ?? 40;
    for (const [dy, rr, n] of a.shards) {
      for (let i = 0; i < n && cursor < MAX_MOTES; i++) {
        const seed = hash2(a.x * 3 + i * 7, a.z * 5 - i * 11, 0x5a15);
        const angle = (i / n) * Math.PI * 2 + seed * 0.4;
        const radius = rr * (0.85 + ((seed * 31) % 100) / 100 * 0.3);
        const x = a.x + Math.cos(angle) * radius;
        const z = a.z + Math.sin(angle) * radius;
        const y = baseY + a.lift + dy + Math.sin(angle * 3) * 2;
        bases.push({ x, y, z, phase: angle * 2.1, drift: 0.5 + seed * 0.6, kind: a.kind, isShard: true, baseColor: sc });
        positions[cursor * 3] = x;
        positions[cursor * 3 + 1] = y;
        positions[cursor * 3 + 2] = z;
        colors[cursor * 3] = sc.r;
        colors[cursor * 3 + 1] = sc.g;
        colors[cursor * 3 + 2] = sc.b;
        cursor++;
      }
    }
  }
  // R61：挑战光柱重建（入表 kind 的候选取最近 ≤6 根——与 mote 锚点 slice(0,6) 同上限；
  // 光柱颜色与 defs.color 粒子色同源，高度按 5 档挑战梯度，锚点基高口径同 mote baseY）。
  for (const p of pillars) { scene.remove(p.mesh); p.mat.dispose(); }
  pillars.length = 0;
  for (const a of candidates) {
    if (pillars.length >= 6) break;
    const tier = CHALLENGE_PILLAR_TIERS[a.kind];
    if (tier === undefined) continue;
    const h = CHALLENGE_PILLAR_HEIGHTS[tier];
    const mat = new THREE.MeshBasicMaterial({
      color: a.color, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending,
      depthWrite: false, fog: true, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(pillarGeo(h), mat);
    const y0 = a.y ?? a.topY ?? a.h ?? 40;
    mesh.position.set(a.x, y0 + h / 2, a.z);
    mesh.renderOrder = 3;
    mesh.frustumCulled = false;
    mesh.visible = FANTASY_WORLD;
    scene.add(mesh);
    pillars.push({
      mesh, mat, x: a.x, z: a.z, y0, h,
      phase: hash2(a.x | 0, a.z | 0, 0x61a1) * Math.PI * 2,
      spin: 0.5 + hash2(a.x | 0, a.z | 0, 0x2b7d) * 0.5,
    });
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
  // R46-D1213：碎块 mote 的呼吸闪烁（sin 脉动写 color，wobble 振幅加倍营造悬浮失重感）
  let colorDirty = false;
  for (let i = 0; i < bases.length; i++) {
    const p = bases[i];
    if (!p.isShard || !p.baseColor) continue;
    const pulse = still ? 0.8 : 0.62 + 0.38 * Math.sin(now * 2.6 + p.phase * 3);
    colors[i * 3] = p.baseColor.r * pulse;
    colors[i * 3 + 1] = p.baseColor.g * pulse;
    colors[i * 3 + 2] = p.baseColor.b * pulse;
    colorDirty = true;
    const amp = still ? 0 : 1.4;
    positions[i * 3 + 1] = p.y + Math.sin(now * p.drift * 1.6 + p.phase) * amp;
  }
  geometry.attributes.color.needsUpdate = colorDirty;
  material.opacity = still ? 0.5 : 0.66 + Math.sin(now * 1.3) * 0.06;
  // R61：挑战光柱自旋 + 呼吸闪烁（additive 半透明；reducedMotion 静止定亮）
  for (const p of pillars) {
    p.mesh.rotation.y = still ? 0 : now * p.spin;
    p.mat.opacity = still ? 0.26 : 0.22 + 0.14 * Math.sin(now * 2.2 + p.phase);
  }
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
  // 取最近候选距离与 kind（rebuildMotes 的 bases 是粒子位置，直接用粒子最近距离近似）
  let best2 = Infinity;
  let bestKind: string | undefined;
  for (const p of bases) {
    const d2 = (p.x - player.pos.x) ** 2 + (p.z - player.pos.z) ** 2;
    if (d2 < best2) { best2 = d2; bestKind = p.kind; }
  }
  droneDist2 = best2;
  const near = Math.sqrt(best2);
  const t = Math.max(0, Math.min(1, 1 - near / 300)); // 300 格内线性渐强
  // R66 节拍脉冲调制：gain = 距离包络 × (底线 0.45 + 脉冲 0.55)——拍头鼓起、拍尾回落，
  // pattern 中的休止拍落到底线而非静音（巨物心跳是起伏，不是断续）
  const pulse = wonderDronePulse(bestKind, performance.now() / 1000);
  const target = muted ? 0 : t * t * 0.24 * (0.45 + 0.55 * pulse);
  droneGain.gain.setTargetAtTime(target, AC.currentTime, 0.6);
  const wobble = 1 + Math.sin(performance.now() * 0.00021) * 0.04;
  // R60 音色按最近巨构 kind 切换（未知 kind → 默认 43.2/44.5）
  const voice = wonderDroneVoice(bestKind);
  const fa = voice[0], fb = voice[1];
  droneOscA.frequency.setTargetAtTime(fa * wobble, AC.currentTime, 1.2);
  droneOscB.frequency.setTargetAtTime(fb * wobble, AC.currentTime, 1.2);
}
