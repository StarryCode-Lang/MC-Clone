/* R39 批 5（石英族 9 方块 + 生物补 2）—— 零依赖纯数据，主线程直接产出。
 * wiki 依据：/w/Quartz_Block（平滑/錾制/柱/砖）、/w/Polished_Blackstone_Bricks、
 * /w/Gilded_Blackstone、/w/Dolphin、/w/Mooshroom。
 * 官方色近似：石英 #ECE9DF / 平滑 #F2EFE8 / 柱 #E4E1D6 / 砖 #E5E2D8；
 * 磨制黑石砖 #2C272E / 錾制 #2E2A31 / 镶金 #2C2529（金斑 #C9A13D）/ 裂纹 #292329；
 * 海豚 #5A7A8A / 哞菇 #A30E0E（白斑 #E8E0D8）。 */

export interface FamilyBlock { id: number; def: { name: string; en: string; tiles: number[]; drop: number; hard: number } }
export interface FamilyTileJob { tile: number; paint: (x: number, y: number, R: () => number) => [number, number, number] | [number, number, number, number] | string }

export const QUARTZ_FAMILY_BLOCKS: FamilyBlock[] = [
  { id: 823, def: { name: '磨制黑石砖', en: 'Polished Blackstone Bricks', tiles: [311, 311, 311, 311, 311, 311], drop: 823, hard: 1.5 } },
  { id: 824, def: { name: '錾制磨制黑石', en: 'Chiseled Polished Blackstone', tiles: [312, 312, 312, 312, 312, 312], drop: 824, hard: 1.5 } },
  { id: 825, def: { name: '镶金黑石', en: 'Gilded Blackstone', tiles: [313, 313, 313, 313, 313, 313], drop: 825, hard: 1.5 } },
  { id: 826, def: { name: '裂纹磨制黑石砖', en: 'Cracked Polished Blackstone Bricks', tiles: [314, 314, 314, 314, 314, 314], drop: 826, hard: 1.5 } },
  { id: 827, def: { name: '石英块', en: 'Quartz Block', tiles: [315, 315, 315, 315, 315, 315], drop: 827, hard: 0.8 } },
  { id: 828, def: { name: '平滑石英块', en: 'Smooth Quartz', tiles: [316, 316, 316, 316, 316, 316], drop: 828, hard: 2 } },
  { id: 829, def: { name: '石英柱', en: 'Quartz Pillar', tiles: [317, 317, 317, 317, 317, 317], drop: 829, hard: 0.8 } },
  { id: 830, def: { name: '錾制石英块', en: 'Chiseled Quartz Block', tiles: [318, 318, 318, 318, 318, 318], drop: 830, hard: 0.8 } },
  { id: 831, def: { name: '石英砖', en: 'Quartz Bricks', tiles: [319, 319, 319, 319, 319, 319], drop: 831, hard: 0.8 } },
];
export const QUARTZ_FAMILY_SOLID = [823, 824, 825, 826, 827, 828, 829, 830, 831];

const noise = (R: () => number): number => (R() - 0.5) * 12;
const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const shade = (c: [number, number, number], k: number): [number, number, number] => [c[0] * k, c[1] * k, c[2] * k];

export const QUARTZ_TILE_JOBS: FamilyTileJob[] = [
  { tile: 311, paint: (x, y, R) => { const b = hex('#2C272E'); const k = (y % 4 === 0 || (x + (y >> 2) * 4) % 8 === 0) ? 0.8 : 1; return shade(b, k + noise(R) / 255); } },
  { tile: 312, paint: (x, y, R) => { const b = hex('#2E2A31'); const d = Math.abs(x - 8) < 2 || Math.abs(y - 8) < 2 ? 1.15 : 1; return shade(b, d + noise(R) / 255); } },
  { tile: 313, paint: (x, y, R) => { const b = hex('#2C2529'); const gold = (x * 5 + y * 11) % 17 < 3; return gold ? shade(hex('#C9A13D'), 1 + noise(R) / 400) : shade(b, 1 + noise(R) / 255); } },
  { tile: 314, paint: (x, y, R) => { const b = hex('#292329'); const crack = (x + y) % 11 === 0 || (x - y + 16) % 13 === 0; return shade(b, crack ? 0.7 : 1 + noise(R) / 255); } },
  { tile: 315, paint: (x, y, R) => shade(hex('#ECE9DF'), 1 + noise(R) / 200) },
  { tile: 316, paint: (x, y, R) => shade(hex('#F2EFE8'), 1 + noise(R) / 160) },
  { tile: 317, paint: (x, y, R) => { const b = hex('#E4E1D6'); const k = x % 5 < 1 ? 0.9 : 1; return shade(b, k + noise(R) / 200); } },
  { tile: 318, paint: (x, y, R) => { const b = hex('#E8E5DA'); const d = Math.abs(x - 8) < 2 || Math.abs(y - 8) < 2 ? 1.06 : 1; return shade(b, d + noise(R) / 200); } },
  { tile: 319, paint: (x, y, R) => { const b = hex('#E5E2D8'); const k = (x % 4 === 0 || y % 4 === 0) ? 0.92 : 1; return shade(b, k + noise(R) / 200); } },
];

/* 生物补 2（海豚 / 哞菇）：数据形态与 wonder_r39_fam_creatures.CREATURES 同构，主线程追加。 */
export const EXTRA_CREATURES = [
  { type: 'dolphin', zh: '海豚', en: 'Dolphin', hp: 10, hostile: false, hitW: 0.9, hitH: 0.6, dmg: null as [number, number, number] | null, drops: null as null, xp: 0, bodyColor: 0x5A7A8A, accentColor: 0xE0E8EC, model: 'fish' as const },
  { type: 'mooshroom', zh: '哞菇', en: 'Mooshroom', hp: 10, hostile: false, hitW: 0.9, hitH: 1.4, dmg: null as [number, number, number] | null, drops: [{ item: 536, min: 1, max: 3, chance: 1 }], xp: 0, bodyColor: 0xA30E0E, accentColor: 0xE8E0D8, model: 'quadruped' as const },
];
export const EXTRA_CREATURE_MODEL = (type: string): { boxes: Array<{ w: number; h: number; d: number; color: number; x: number; y: number; z: number }>; eyes: Array<{ x: number; y: number; z: number; color: number }> } | null => {
  if (type === 'dolphin') return {
    boxes: [
      { w: 0.8, h: 0.7, d: 2.2, color: 0x5A7A8A, x: 0, y: 0.3, z: 0 },
      { w: 0.5, h: 0.5, d: 0.8, color: 0x5A7A8A, x: 0, y: 0.45, z: 1.3 },
      { w: 0.15, h: 0.4, d: 0.35, color: 0x5A7A8A, x: 0, y: 0.85, z: 0.1 },
      { w: 0.12, h: 0.5, d: 0.35, color: 0x4A6A7A, x: 0, y: 0.55, z: -1.0 },
    ],
    eyes: [{ x: 0.26, y: 0.5, z: 1.4, color: 0x101418 }],
  };
  if (type === 'mooshroom') return {
    boxes: [
      { w: 0.9, h: 0.8, d: 1.3, color: 0xA30E0E, x: 0, y: 0.9, z: 0 },
      { w: 0.55, h: 0.45, d: 0.5, color: 0xA30E0E, x: 0, y: 1.55, z: 0.6 },
      { w: 0.25, h: 0.75, d: 0.25, color: 0x8A0B0B, x: -0.3, y: 0.45, z: 0.45 },
      { w: 0.25, h: 0.75, d: 0.25, color: 0x8A0B0B, x: 0.3, y: 0.45, z: 0.45 },
      { w: 0.25, h: 0.75, d: 0.25, color: 0x8A0B0B, x: -0.3, y: 0.45, z: -0.45 },
      { w: 0.25, h: 0.75, d: 0.25, color: 0x8A0B0B, x: 0.3, y: 0.45, z: -0.45 },
      { w: 0.7, h: 0.1, d: 0.5, color: 0xE8E0D8, x: 0, y: 2.0, z: 0.6 },
    ],
    eyes: [{ x: -0.24, y: 1.7, z: 0.82, color: 0x1a1a1a }, { x: 0.24, y: 1.7, z: 0.82, color: 0x1a1a1a }],
  };
  return null;
};
