/* 导航地图的纯计算：方位以正北为 0°、顺时针增长，与 HUD 罗盘保持一致。 */
export interface NavPoint {
  id: string;
  x: number;
  z: number;
  distance: number;
  bearing: number;
}

export function navDistance(dx: number, dz: number): number {
  return Math.hypot(dx, dz);
}

/** 北=0°，东=90°，南=180°，西=270°。 */
export function navBearing(dx: number, dz: number): number {
  if (dx === 0 && dz === 0) return 0;
  return (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360;
}

export function navCompass(bearing: number, lang: 'zh' | 'en' = 'zh'): string {
  const zh = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
  const en = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const dirs = lang === 'en' ? en : zh;
  return dirs[Math.round(((bearing % 360) + 360) % 360 / 45) % 8];
}

export function navDistanceText(distance: number, lang: 'zh' | 'en' = 'zh'): string {
  if (distance < 1000) return `${Math.round(distance)} ${lang === 'en' ? 'm' : '格'}`;
  return `${(distance / 1000).toFixed(distance < 10000 ? 2 : 1)}k ${lang === 'en' ? 'm' : '格'}`;
}

export function navPoint(id: string, x: number, z: number, fromX: number, fromZ: number): NavPoint {
  const dx = x - fromX, dz = z - fromZ;
  return { id, x, z, distance: navDistance(dx, dz), bearing: navBearing(dx, dz) };
}

/** 把目标夹到矩形边缘，返回边缘箭头的归一化位置（-1..1）。 */
export function navEdgePosition(dx: number, dz: number): { x: number; y: number; visible: boolean } {
  const scale = Math.max(1, Math.abs(dx), Math.abs(dz));
  return { x: dx / scale, y: dz / scale, visible: Math.abs(dx) <= 1 && Math.abs(dz) <= 1 };
}
