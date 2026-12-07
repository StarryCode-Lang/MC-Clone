/* —— R37 世界普查：seed + 附近地标统计（/seed 升级）与 /wonders 全类型最近距离 ——
 *
 * 数据来源：不依赖 worldgen 的 STRUCTURES 私有表，直接 import 全部 52 个 center 函数
 * 逐类网格扫描。生成门控（FANTASY_WORLD / 群系 / 概率）内嵌于各 center 函数本体，
 * 本模块只做「格距扫描 + 计数 + 最近距离」，无需读取 FANTASY_WORLD —— 世界切换
 * （setWorldGenContext → config._setFantasyWorld 活绑定）后 center 结果自动跟随。
 *
 * 扫描方式：对每类以其 cell 格距取 [px-radius, px+radius] 相交格 range（与
 * stampStructures 同构的格交法），逐格调 center()，命中即计数并取最近距离。
 * cell 大表与 worldgen STRUCTURES 逐项一致（下界 fortress 不在 STRUCTURES——它由
 * extworldgen 逐区块盖章——本表按 fortressCenter 的 cell 160 单独登记）；
 * villageCenter 格距为
 * FANTASY_WORLD ? 160 : 128，扫描取上限 160（cell 相交法对更大格距是超集，不漏不重）。
 *
 * 性能边界：52 类 × 各自格距范围合计约 4.8k 格，每格 1 次 hash2 门控
 * （仅门控通过才做 biome/height 细查），单次 surveyWorld 亚毫秒级；
 * 命令触发一次性调用，无逐帧成本。零命中类型不进结果（/wonders 全类型
 * 列表用 SURVEY_KINDS 补齐，未发现显示为无命中）。
 */
import {
  villageCenter, ruinCenter, skyCenter, dungeonCenter, mineshaftCenter, witchHutCenter,
  strongholdCenter, monumentCenter, ruinedPortalCenter, pyramidCenter, desertTempleCenter,
  jungleTempleCenter, iglooCenter, outpostCenter, wreckCenter,
  campCenter, oceanRuinCenter, trailRuinsCenter, trialChamberCenter, // R16 探索结构四类
  fortressCenter, // R83 下界要塞（NETHER_WORLD 门控）
  circleCenter, wizardCenter,
  citadelCenter, colossusCenter, ringCenter, wonderCenter, zigguratCenter, continentCenter,
  crystalCenter, gizaCenter, babelCenter, gardensCenter, obeliskCenter, parthenonCenter,
  pantheonCenter, colosseumCenter, aqueductCenter, heliosCenter, cathedralCenter, wallCenter,
  skycastleCenter, windmillCenter, lighthouseCenter, factoryCenter, bridgeCenter, airshipCenter,
  megatowerCenter, elevatorCenter, orbitalCenter, invertedCenter,
} from '../worldgen';
import { mansionCenter } from './wonder_r31_mansion';
import { altarCenter } from './wonder_r32_altar';

/** 普查单项：kind 结构名、count 半径内命中数、nearest 最近距离格（无命中 -1，零命中不产出）。 */
export interface SurveyEntry { kind: string; count: number; nearest: number }

/** 普查半径（48 区块 = 768 格，与默认视距一致）。 */
export const SURVEY_RADIUS = 768;

type CenterFn = (rx: number, rz: number) => { x: number; z: number } | null;

/* —— 普查表：kind 名与 STRUCTURES / locate 名一致，cell 与其逐项相同 —— */
const SURVEY_TABLE: { kind: string; cell: number; center: CenterFn }[] = [
  // 自然（无门控：两世界通用）
  { kind: 'dungeon',      cell: 64,  center: dungeonCenter },
  { kind: 'mineshaft',    cell: 96,  center: mineshaftCenter },
  { kind: 'witchHut',     cell: 128, center: witchHutCenter },
  { kind: 'stronghold',   cell: 128, center: strongholdCenter },
  { kind: 'monument',     cell: 160, center: monumentCenter },
  { kind: 'ruinedPortal', cell: 128, center: ruinedPortalCenter },
  { kind: 'village',      cell: 160, center: villageCenter },   // 格距 FANTASY 160 / 自然 128，取上限
  { kind: 'altar',        cell: 384, center: altarCenter },     // R32 两世界通用（极稀有 0.008）
  // 自然（!FANTASY 门控：自然世界限定）
  { kind: 'desertTemple', cell: 128, center: desertTempleCenter },
  { kind: 'jungleTemple', cell: 128, center: jungleTempleCenter },
  { kind: 'igloo',        cell: 128, center: iglooCenter },
  { kind: 'outpost',      cell: 128, center: outpostCenter },
  { kind: 'wreck',        cell: 96,  center: wreckCenter },
  { kind: 'camp',         cell: 112, center: campCenter },        // 第16波：废弃营地
  { kind: 'oceanRuin',    cell: 112, center: oceanRuinCenter },   // 第16波：海底废墟
  { kind: 'trailRuins',   cell: 160, center: trailRuinsCenter },  // 第16波：古迹废墟（考古）
  { kind: 'trialChamber', cell: 192, center: trialChamberCenter },// 第16波：试炼密室（重锤）
  { kind: 'mansion',      cell: 384, center: mansionCenter },   // R31 自然世界限定
  // 下界（NETHER_WORLD 门控：自然/奇观世界零命中）
  { kind: 'fortress',     cell: 160, center: fortressCenter },  // R83 下界要塞
  // 自然（FANTASY 门控：奇观世界限定风格）
  { kind: 'ruins',        cell: 72,  center: ruinCenter },
  { kind: 'sky',          cell: 160, center: skyCenter },
  { kind: 'pyramid',      cell: 144, center: pyramidCenter },
  { kind: 'circle',       cell: 96,  center: circleCenter },
  { kind: 'wizard',       cell: 128, center: wizardCenter },
  // 奇观（FANTASY 世界限定，28 类）
  { kind: 'citadel',    cell: 320, center: citadelCenter },
  { kind: 'colossus',   cell: 320, center: colossusCenter },
  { kind: 'ring',       cell: 400, center: ringCenter },
  { kind: 'wonder',     cell: 192, center: wonderCenter },
  { kind: 'ziggurat',   cell: 288, center: zigguratCenter },
  { kind: 'continent',  cell: 448, center: continentCenter },
  { kind: 'crystal',    cell: 512, center: crystalCenter },
  { kind: 'giza',       cell: 352, center: gizaCenter },
  { kind: 'babel',      cell: 448, center: babelCenter },
  { kind: 'gardens',    cell: 384, center: gardensCenter },
  { kind: 'obelisk',    cell: 288, center: obeliskCenter },
  { kind: 'parthenon',  cell: 384, center: parthenonCenter },
  { kind: 'pantheon',   cell: 448, center: pantheonCenter },
  { kind: 'colosseum',  cell: 448, center: colosseumCenter },
  { kind: 'aqueduct',   cell: 320, center: aqueductCenter },
  { kind: 'helios',     cell: 512, center: heliosCenter },
  { kind: 'cathedral',  cell: 400, center: cathedralCenter },
  { kind: 'greatwall',  cell: 448, center: wallCenter },
  { kind: 'skycastle',  cell: 352, center: skycastleCenter },
  { kind: 'windmills',  cell: 288, center: windmillCenter },
  { kind: 'lighthouse', cell: 320, center: lighthouseCenter },
  { kind: 'factory',    cell: 448, center: factoryCenter },
  { kind: 'bridge',     cell: 448, center: bridgeCenter },
  { kind: 'airship',    cell: 448, center: airshipCenter },
  { kind: 'megatower',  cell: 448, center: megatowerCenter },
  { kind: 'elevator',   cell: 448, center: elevatorCenter },
  { kind: 'orbital',    cell: 512, center: orbitalCenter },
  { kind: 'inverted',   cell: 512, center: invertedCenter },
];

/** 全部普查类型名（52 类；供 /wonders 全列表：零命中类型显示「未发现」）。 */
export const SURVEY_KINDS: readonly string[] = SURVEY_TABLE.map(d => d.kind);

/** 世界普查：以 (px,pz) 为中心 radius 格内逐类扫描 center 函数，命中项按最近距离升序。 */
export function surveyWorld(px: number, pz: number, radius = SURVEY_RADIUS): SurveyEntry[] {
  const out: SurveyEntry[] = [];
  for (const d of SURVEY_TABLE) {
    const r0x = Math.floor((px - radius) / d.cell), r1x = Math.floor((px + radius) / d.cell);
    const r0z = Math.floor((pz - radius) / d.cell), r1z = Math.floor((pz + radius) / d.cell);
    let count = 0, nearest = -1;
    for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
      const c = d.center(rx, rz);
      if (!c) continue;
      count++;
      const dist = Math.round(Math.hypot(c.x - px, c.z - pz));
      if (nearest < 0 || dist < nearest) nearest = dist;
    }
    if (count > 0) out.push({ kind: d.kind, count, nearest });
  }
  // 最近距离升序；防御性处理：-1（无命中）排在最后
  out.sort((a, b) => (a.nearest < 0 ? Infinity : a.nearest) - (b.nearest < 0 ? Infinity : b.nearest));
  return out;
}

/** 普查文本（供 /seed 与 /wonders 直接显示）：首行汇总 + 逐类一行。 */
export function surveyText(px: number, pz: number, radius = SURVEY_RADIUS, entries?: SurveyEntry[]): string {
  // entries 可复用调用方已算好的普查结果（/wonders 此前把全量普查跑了两遍）
  const list = entries ?? surveyWorld(px, pz, radius);
  if (list.length === 0) return `世界普查（${radius} 格）：0 处地标`;
  const total = list.reduce((s, e) => s + e.count, 0);
  const best = list[0]!;
  const lines = [`世界普查（${radius} 格）：${total} 处地标 / 最近：${best.kind} ${best.nearest} 格`];
  for (const e of list) lines.push(`${e.kind} ×${e.count}（最近 ${e.nearest} 格）`);
  return lines.join('\n');
}
