/* R28 奇观罗盘（Wonder Compass）——独立数据与定位模块，无 DOM/Three.js/游戏状态依赖。
 *
 * 集成方式（主线程后续挂接，本文件不改任何现有代码）：
 *  - WONDER_COMPASS_ITEM_DEF        → 贴进 blocks.ts 的 ITEMS 表（键 IT_WONDER_COMPASS = 616）
 *  - WONDER_COMPASS_ICON_PIXELS/PALETTE → 贴进 creative_icon_data.ts（ITEM_MAPS['wonderCompass'] / ITEM_COLORS['wonderCompass']）
 *  - WONDER_COMPASS_RECIPE          → 贴进 crafting.ts（shapeless([IT_COMPASS, IT_ENDER_EYE], IT_WONDER_COMPASS, 1)）
 *  - wonderCompassTarget            → interaction.ts 右键分支（参考 it.kind === 'compass' 的方向/距离播报）
 *  - WONDER_ACHIEVEMENTS            → 仅定义，待挂接成就系统
 *
 * 像素画渲染规则（与 creative.ts makePixIcon 一致）：'.' 及缺字符 = 透明；
 * 调色板未映射的非 '.' 字符会回落为描边色 #1c1c1c —— 本文件只使用调色板已定义字符。
 */
import { IT_COMPASS, IT_ENDER_EYE } from '../blocks';
import type { StructureCenter } from '../worldgen';
import {
  citadelCenter, colossusCenter, ringCenter, wonderCenter, zigguratCenter, continentCenter, crystalCenter,
  gizaCenter, babelCenter, gardensCenter, obeliskCenter, parthenonCenter, pantheonCenter, colosseumCenter,
  aqueductCenter, heliosCenter, cathedralCenter, wallCenter, skycastleCenter, windmillCenter, lighthouseCenter,
  factoryCenter, bridgeCenter, airshipCenter, megatowerCenter, elevatorCenter, orbitalCenter, invertedCenter,
} from '../worldgen';

export const IT_WONDER_COMPASS = 616;

/* 主线程贴进 blocks.ts ITEMS 表的条目（格式同 [IT_ENDER_EYE] 行） */
export const WONDER_COMPASS_ITEM_DEF = {
  name: '奇观罗盘', en: 'Wonder Compass', kind: 'wonderCompass', col: 0xd9a5ff, noMine: true, maxStack: 1,
};

/* 主线程贴进 crafting.ts：shapeless([IT_COMPASS, IT_ENDER_EYE], IT_WONDER_COMPASS, 1)（罗盘 + 末影之眼） */
export const WONDER_COMPASS_RECIPE = { ingredients: [IT_COMPASS, IT_ENDER_EYE], out: IT_WONDER_COMPASS, n: 1 };

/* 16×16 紫色罗盘像素画：'X' 深紫外壳环 / 'x' 浅紫盘面 / 'N' 金色指北针（箭头朝上）/ 'o' 白色轴心 */
export const WONDER_COMPASS_ICON_PIXELS: string[] = [
  '................',
  '....XXXXXXXX....',
  '...XXXxNNxXXX...',
  '..XXxxxNNxxxXX..',
  '.XXxxxNNNNxxxXX.',
  '.XXxxxNNNNxxxXX.',
  '.XxxxxNNNNxxxxX.',
  '.XxxxxxooxxxxxX.',
  '.XxxxxxooxxxxxX.',
  '.XxxxxxxxxxxxxX.',
  '.XXxxxxxxxxxxXX.',
  '.XXxxxxxxxxxxXX.',
  '..XXxxxxxxxxXX..',
  '...XXXxxxxXXX...',
  '....XXXXXXXX....',
  '................',
];

export const WONDER_COMPASS_ICON_PALETTE: Record<string, string> = {
  X: '#5a2a8a',
  x: '#a86ad0',
  N: '#f0c840',
  o: '#ffffff',
};

export interface WonderCompassTarget { kind: string; x: number; z: number; dist: number; ang: number }

/* 扫描奇观世界全部地标（旧 7 类 + R21-R25 新 21 类），返回距玩家最近者。
 * cell 尺寸与 worldgen.ts STRUCTURES 表 / wonderSpawnAnchor 的 scan 一致；场址名同 STRUCTURES.name
 * （wallCenter 对应场址 'greatwall'）。扫描范围 ±1.5 cell。
 * 非奇观世界：各 *Center 内部 FANTASY_WORLD 守卫直接返回 null → 本函数返回 null。 */
export function wonderCompassTarget(px: number, pz: number): WonderCompassTarget | null {
  let best: WonderCompassTarget | null = null;
  let bestD2 = Infinity; // 哨兵：避免闭包赋值导致的 TS 收窄问题（同 wonderSpawnAnchor）
  const scan = (cell: number, kind: string, fn: (rx: number, rz: number) => StructureCenter | null) => {
    const r0x = Math.floor((px - 1.5 * cell) / cell), r1x = Math.floor((px + 1.5 * cell) / cell);
    const r0z = Math.floor((pz - 1.5 * cell) / cell), r1z = Math.floor((pz + 1.5 * cell) / cell);
    for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
      const s = fn(rx, rz);
      if (!s) continue;
      const d2 = (s.x - px) ** 2 + (s.z - pz) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = {
          kind,
          x: s.x,
          z: s.z,
          dist: Math.round(Math.sqrt(d2)),
          ang: Math.atan2(-(s.x - px), -(s.z - pz)), // 与玩家 yaw 同语义：0 = 北（-z）
        };
      }
    }
  };
  // 旧 7 类
  scan(320, 'citadel', citadelCenter); scan(320, 'colossus', colossusCenter); scan(400, 'ring', ringCenter);
  scan(192, 'wonder', wonderCenter); scan(288, 'ziggurat', zigguratCenter);
  scan(448, 'continent', continentCenter); scan(512, 'crystal', crystalCenter);
  // R21-R25 新类
  scan(352, 'giza', gizaCenter); scan(448, 'babel', babelCenter); scan(384, 'gardens', gardensCenter);
  scan(288, 'obelisk', obeliskCenter); scan(384, 'parthenon', parthenonCenter); scan(448, 'pantheon', pantheonCenter);
  scan(448, 'colosseum', colosseumCenter); scan(320, 'aqueduct', aqueductCenter); scan(512, 'helios', heliosCenter);
  scan(400, 'cathedral', cathedralCenter); scan(448, 'greatwall', wallCenter); scan(352, 'skycastle', skycastleCenter);
  scan(288, 'windmills', windmillCenter); scan(320, 'lighthouse', lighthouseCenter); scan(448, 'factory', factoryCenter);
  scan(448, 'bridge', bridgeCenter); scan(448, 'airship', airshipCenter); scan(448, 'megatower', megatowerCenter);
  scan(448, 'elevator', elevatorCenter); scan(512, 'orbital', orbitalCenter); scan(512, 'inverted', invertedCenter);
  return best;
}

/* 5 条奇观成就定义（按时代分组；仅定义，待挂接成就系统） */
export const WONDER_ACHIEVEMENTS: readonly { id: string; zh: string; en: string }[] = [
  { id: 'wonderAncient', zh: '远古之旅', en: 'Ancient Expedition' },
  { id: 'wonderClassical', zh: '古典巡礼', en: 'Classical Tour' },
  { id: 'wonderMedieval', zh: '中世纪编年', en: 'Medieval Chronicle' },
  { id: 'wonderIndustrial', zh: '蒸汽时代', en: 'Age of Steam' },
  { id: 'wonderFuture', zh: '未来回响', en: 'Echoes of Tomorrow' },
];
