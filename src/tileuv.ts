/* 图集 UV 映射（纯函数，worker 安全——atlas.ts 依赖 DOM canvas，worker 不可导入） */

export const TILE_PAD = 0.0006;
export const ATLAS_GRID = 8;

// WASM emits four independent vertices per quad. Keep its tile origin separate
// from the repeated local UV: floor(interpolated UV) changes tiles on long faces.
export function quadTileOrigins(uv: ArrayLike<number>): Float32Array {
  const origins = new Float32Array(uv.length);
  for (let q = 0; q < uv.length; q += 8) {
    const x = Math.floor(Math.min(uv[q], uv[q + 2], uv[q + 4], uv[q + 6]));
    const y = Math.floor(Math.min(uv[q + 1], uv[q + 3], uv[q + 5], uv[q + 7]));
    for (let k = 0; k < 8; k += 2) { origins[q + k] = x; origins[q + k + 1] = y; }
  }
  return origins;
}

export function tileUV(t: number): [number, number, number, number] {
  const cx = t % 8, cy = (t / 8) | 0;
  const x0 = cx * 128 + 32, y0 = cy * 128 + 32; // 128px 单元格中的 64px 贴图
  return [x0 / 1024 + TILE_PAD, 1 - (y0 + 64) / 1024 + TILE_PAD, (x0 + 64) / 1024 - TILE_PAD, 1 - y0 / 1024 - TILE_PAD];
}
