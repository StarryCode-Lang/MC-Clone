/* R28-A（D823-852）奇观宝藏表：宝箱落在时代巨构场址范围内时，按地标类型加料专属战利品。
 * 由 chest.ts genLoot 末尾调用（仅奇观世界 FANTASY_WORLD）。
 * 确定性：概率全部 hash2 直推（不用 Math.random），同位置箱子内容恒定。 */
import { FANTASY_WORLD } from '../config';
import { hash2 } from '../noise';
import {
  gizaCenter, babelCenter, gardensCenter, obeliskCenter, parthenonCenter, pantheonCenter,
  colosseumCenter, aqueductCenter, heliosCenter, cathedralCenter, wallCenter, skycastleCenter,
  windmillCenter, lighthouseCenter, factoryCenter, bridgeCenter, airshipCenter, megatowerCenter,
  elevatorCenter, orbitalCenter, invertedCenter, type StructureCenter,
} from '../worldgen';
import {
  IT_GOLD_INGOT, IT_IRON_INGOT, IT_DIAMOND, IT_EMERALD, IT_LAPIS, IT_ENCH_BOOK,
  IT_GAPPLE, IT_ENCH_GOLDEN_APPLE, IT_EXP_BOTTLE, IT_BONE, IT_ARROW, IT_COAL,
  IT_BREAD, IT_PAPER, IT_STRING, IT_SNOWBALL, IT_MELON_SLICE, IT_COD, IT_SALMON,
  IT_GOLD_NUGGET,
} from '../blocks';

export type WonderLootKind =
  | 'giza' | 'babel' | 'gardens' | 'obelisk' | 'parthenon' | 'pantheon' | 'colosseum'
  | 'aqueduct' | 'helios' | 'cathedral' | 'greatwall' | 'skycastle' | 'windmills'
  | 'lighthouse' | 'factory' | 'bridge' | 'airship' | 'megatower' | 'elevator'
  | 'orbital' | 'inverted';

/* 场址判定表：cell 与 STRUCTURES 表一致；radius 覆盖地标宝箱分布范围 */
type LootSite = { kind: WonderLootKind; cell: number; radius: number; center: (rx: number, rz: number) => StructureCenter | null };
const SITES: LootSite[] = [
  { kind: 'giza', cell: 352, radius: 190, center: gizaCenter },
  { kind: 'babel', cell: 448, radius: 70, center: babelCenter },
  { kind: 'gardens', cell: 384, radius: 80, center: gardensCenter },
  { kind: 'obelisk', cell: 288, radius: 110, center: obeliskCenter },
  { kind: 'parthenon', cell: 384, radius: 80, center: parthenonCenter },
  { kind: 'pantheon', cell: 448, radius: 60, center: pantheonCenter },
  { kind: 'colosseum', cell: 448, radius: 100, center: colosseumCenter },
  { kind: 'aqueduct', cell: 320, radius: 170, center: aqueductCenter },
  { kind: 'helios', cell: 512, radius: 30, center: heliosCenter },
  { kind: 'cathedral', cell: 400, radius: 70, center: cathedralCenter },
  { kind: 'greatwall', cell: 448, radius: 260, center: wallCenter },
  { kind: 'skycastle', cell: 352, radius: 60, center: skycastleCenter },
  { kind: 'windmills', cell: 288, radius: 85, center: windmillCenter },
  { kind: 'lighthouse', cell: 320, radius: 25, center: lighthouseCenter },
  { kind: 'factory', cell: 448, radius: 80, center: factoryCenter },
  { kind: 'bridge', cell: 448, radius: 210, center: bridgeCenter },
  { kind: 'airship', cell: 448, radius: 80, center: airshipCenter },
  { kind: 'megatower', cell: 448, radius: 70, center: megatowerCenter },
  { kind: 'elevator', cell: 448, radius: 85, center: elevatorCenter },
  { kind: 'orbital', cell: 512, radius: 210, center: orbitalCenter },
  { kind: 'inverted', cell: 512, radius: 70, center: invertedCenter },
];

const _memo = new Map<string, WonderLootKind | null>();
function kindMemoKey(x: number, z: number): string { return (x >> 4) + ',' + (z >> 4); } // 区块粒度记忆化

/* 宝箱坐标 → 最近地标类型（不在任何场址范围返回 null） */
export function wonderLootKindAt(x: number, z: number): WonderLootKind | null {
  if (!FANTASY_WORLD) return null;
  const k = kindMemoKey(x, z);
  const hit = _memo.get(k);
  if (hit !== undefined) return hit;
  let best: WonderLootKind | null = null, bestD2 = Infinity;
  const R = 280; // 扫描覆盖最大 radius(260) + 场址内偏移
  for (const s of SITES) {
    const r0x = Math.floor((x - R) / s.cell), r1x = Math.floor((x + R) / s.cell);
    const r0z = Math.floor((z - R) / s.cell), r1z = Math.floor((z + R) / s.cell);
    for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) {
      const c = s.center(rx, rz);
      if (!c) continue;
      const d2 = (c.x - x) ** 2 + (c.z - z) ** 2;
      if (d2 <= s.radius * s.radius && d2 < bestD2) { bestD2 = d2; best = s.kind; }
    }
  }
  if (_memo.size > 256) _memo.clear();
  _memo.set(k, best);
  return best;
}

/* 奇观宝藏加料：每个宝箱按地标类型 2-4 件专属物品（hash 确定性概率） */
export function wonderLoot(arr: Array<{ type: number; count: number } | null>, x: number, z: number): void {
  const kind = wonderLootKindAt(x, z);
  if (!kind) return;
  const put = (type: number, count = 1): void => {
    for (let i = 0; i < 27; i++) if (!arr[i]) { arr[i] = { type, count }; return; }
  };
  const salt = 0x28a0 + SITES.findIndex(s => s.kind === kind);
  const h = (n: number): number => hash2(x * 3 + n, z * 5 - n, salt);
  const add = (p: number, type: number, n: number, cMax: number): void => {
    if (h(n) < p) put(type, 1 + ((h(n + 100) * cMax) | 0));
  };
  switch (kind) {
    case 'giza': add(0.5, IT_GOLD_INGOT, 1, 3); add(0.4, IT_BONE, 2, 3); add(0.08, IT_GAPPLE, 1, 1); break;
    case 'babel': add(0.4, IT_ENCH_BOOK, 1, 1); add(0.5, IT_LAPIS, 2, 4); add(0.3, IT_EXP_BOTTLE, 1, 2); break;
    case 'gardens': add(0.4, IT_BREAD, 2, 3); add(0.3, IT_STRING, 1, 3); add(0.1, IT_EMERALD, 1, 2); break;
    case 'obelisk': add(0.45, IT_GOLD_INGOT, 1, 2); add(0.3, IT_BONE, 2, 4); break;
    case 'parthenon': add(0.3, IT_GAPPLE, 1, 1); add(0.4, IT_IRON_INGOT, 2, 3); add(0.35, IT_PAPER, 2, 3); break;
    case 'pantheon': add(0.35, IT_GAPPLE, 1, 1); add(0.4, IT_GOLD_INGOT, 1, 3); add(0.3, IT_PAPER, 2, 4); break;
    case 'colosseum': add(0.5, IT_IRON_INGOT, 2, 4); add(0.4, IT_BONE, 2, 3); add(0.45, IT_ARROW, 4, 6); break;
    case 'aqueduct': add(0.35, IT_IRON_INGOT, 1, 3); add(0.3, IT_BREAD, 1, 3); break;
    case 'helios': add(0.5, IT_GOLD_INGOT, 2, 4); add(0.15, IT_DIAMOND, 1, 1); break;
    case 'cathedral': add(0.5, IT_ENCH_BOOK, 1, 1); add(0.25, IT_GAPPLE, 1, 1); add(0.35, IT_BREAD, 2, 3); break;
    case 'greatwall': add(0.4, IT_ARROW, 4, 8); add(0.35, IT_BREAD, 2, 4); add(0.25, IT_COAL, 2, 4); break;
    case 'skycastle': add(0.3, IT_EMERALD, 1, 2); add(0.35, IT_GOLD_INGOT, 1, 3); break;
    case 'windmills': add(0.4, IT_BREAD, 2, 4); add(0.3, IT_STRING, 1, 3); break;
    case 'lighthouse': add(0.35, IT_COD, 2, 3); add(0.25, IT_SALMON, 2, 3); add(0.2, IT_SNOWBALL, 2, 4); break;
    case 'factory': add(0.5, IT_IRON_INGOT, 2, 5); add(0.45, IT_COAL, 3, 6); break;
    case 'bridge': add(0.4, IT_IRON_INGOT, 2, 4); add(0.25, IT_COD, 2, 3); break;
    case 'airship': add(0.35, IT_GOLD_NUGGET, 1, 3); add(0.3, IT_STRING, 1, 3); break;
    case 'megatower': add(0.15, IT_DIAMOND, 1, 2); add(0.4, IT_EXP_BOTTLE, 1, 2); add(0.4, IT_IRON_INGOT, 2, 4); break;
    case 'elevator': add(0.2, IT_DIAMOND, 1, 1); add(0.4, IT_EXP_BOTTLE, 1, 3); break;
    case 'orbital': add(0.25, IT_DIAMOND, 1, 2); add(0.45, IT_EXP_BOTTLE, 2, 3); break;
    case 'inverted': add(0.3, IT_ENCH_GOLDEN_APPLE, 1, 1); add(0.4, IT_MELON_SLICE, 2, 4); break;
  }
}
