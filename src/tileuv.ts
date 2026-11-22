/* 图集 UV 映射（纯函数，worker 安全——atlas.ts 依赖 DOM canvas，worker 不可导入）
 * 图集为 8 列 × N 行、每格 128px；贴图 64px 居中，四周 32px 边距。
 * 第0波架构重构：44 → 88 行一次扩容到 18 波总容量（8×88 = 704 槽；此前 352 槽已被 R52 用尽，
 * R53 起的内容全靠复用旧槽硬撑）。此后内容波次只允许占用空闲槽位并在槽位账本
 * （test/contracts/atlas_capacity.ts）登记，不得再改本常量。
 * 同步点（六处，一次改完）：本文件、atlas.ts 画布高度（ATLAS_ROWS 推导）、mesher_materials 的
 * .div(vec2(COLS,ROWS))（推导）、far_lod 行翻转（推导）、rust/mcvoxel/src/mesher.rs 的
 * ATLAS_ROWS、test/render_audit.mjs 的反解公式。 */

export const TILE_PAD = 0.0006;
export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 90; // R92：8×88→8×90（720 槽；704 已用满，本轮占 [704, 714]，余 715-719 空闲）。mesher.rs ATLAS_ROWS 同步；六处同步点见 atlas_capacity 契约 // 第0波：8×44→8×88（704 槽，18 波总容量） // R39 180 条目族 8×44 // D613 红石 V 8×24 // D537 8×23 // D434-453 红石 III 8×20→8×22；tileuv 单点定义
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
