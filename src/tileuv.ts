/* 图集 UV 映射（纯函数，worker 安全——atlas.ts 依赖 DOM canvas，worker 不可导入）
 * 图集为 8 列 × 16 行、每格 128px（1024×2048），共 128 个图块槽位；贴图 64px 居中，四周 32px 边距。 */

export const TILE_PAD = 0.0006;
export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 16;
export const ATLAS_W = ATLAS_COLS * 128;
export const ATLAS_H = ATLAS_ROWS * 128;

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

/** 图块索引 → 单元格坐标（列, 行）。 */
export const tileCell = (t: number): [number, number] => [t % ATLAS_COLS, (t / ATLAS_COLS) | 0];

export function tileUV(t: number): [number, number, number, number] {
  const [cx, cy] = tileCell(t);
  const x0 = cx * 128 + 32, y0 = cy * 128 + 32; // 128px 单元格中的 64px 贴图
  return [x0 / ATLAS_W + TILE_PAD, 1 - (y0 + 64) / ATLAS_H + TILE_PAD, (x0 + 64) / ATLAS_W - TILE_PAD, 1 - y0 / ATLAS_H - TILE_PAD];
}
