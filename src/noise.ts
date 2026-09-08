/* 我的世界 — 网页版
 * 随机数与噪声（地形生成的基础函数）
 * 加载顺序见 index.html（依赖前序模块的全局符号）
 */

/* ============================================================
   RNG + NOISE
============================================================ */
export function mulberry32(a: number): () => number {
  return function (): number {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash2(x: number, z: number, s: number): number {
  let h = (Math.imul(x, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1) ^ (s | 0)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function fade(t: number): number { return t * t * t * (t * (t * 6 - 15) + 10); }
export function vnoise(x: number, z: number, s: number): number {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = fade(xf), v = fade(zf);
  const a = hash2(xi, zi, s), b = hash2(xi + 1, zi, s);
  const c = hash2(xi, zi + 1, s), d = hash2(xi + 1, zi + 1, s);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
export function fbm(x: number, z: number, oct: number, s: number): number {
  let sum = 0, amp = 1, tot = 0;
  for (let i = 0; i < oct; i++) { sum += vnoise(x, z, s + i * 1013) * amp; tot += amp; amp *= 0.5; x *= 2; z *= 2; }
  return sum / tot;
}
