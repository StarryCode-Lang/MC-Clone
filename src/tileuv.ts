/* 图集 UV 映射（纯函数，worker 安全——atlas.ts 依赖 DOM canvas，worker 不可导入）
 * 图集为 16 列 × 45 行、每格 128px；贴图 64px 居中，四周 32px 边距。
 * 第0波架构重构：44 → 88 行一次扩容到 18 波总容量（8×88 = 704 槽；此前 352 槽已被 R52 用尽，
 * R53 起的内容全靠复用旧槽硬撑）。此后内容波次只允许占用空闲槽位并在槽位账本
 * （test/contracts/atlas_capacity.ts）登记，不得再改本常量。
 * 同步点（六处，一次改完）：本文件、atlas.ts 画布高度（ATLAS_ROWS 推导）、mesher_materials 的
 * .div(vec2(COLS,ROWS))（推导）、far_lod 行翻转（推导）、rust/mcvoxel/src/mesher.rs 的
 * ATLAS_ROWS、test/browser/render_audit.mjs 的反解公式。 */

export const TILE_PAD = 0.0006;
/* R92 修复（WebGPU Device Lost）：原 8×90 画布高 11264/11520 px 超过 WebGPU 的
 * maxTextureDimension2D = 8192，图集纹理创建失败 → 设备丢失 → 全黑屏（HUD 仍在）。
 * 改为 16 列 × 45 行：槽位仍 720（tile 索引 0-719 不变），画布 2048×5760，宽高都 < 8192。
 * 六个同步点（本文件 / atlas.ts 绘制坐标 / mesher_materials 除法 / far_lod 行翻转 /
 * rust mesher.rs / kernel.ts UVT）全部按 ATLAS_COLS/ATLAS_ROWS 推导，改布局只动这两个常量。 */
export const ATLAS_COLS = 16;
export const ATLAS_ROWS = 45; // 16×45 = 720 槽；[704, 714] 为 R92 新占，余 715-719 空闲
export const ATLAS_W = ATLAS_COLS * 128;
export const ATLAS_H = ATLAS_ROWS * 128;

// WASM emits four independent vertices per quad. Keep its tile origin separate
// from the repeated local UV: floor(interpolated UV) changes tiles on long faces.
/** 就地写入 quad 的 tile 原点（零分配）。
 *  原 quadTileOrigins 每次调用都 `new Float32Array(uv.length)`：
 *   - chunk_group.ts:223 每同步一个区块就调一次，结果立即 `.set()` 进组缓冲后丢弃 —— 纯临时；
 *   - mesher.ts:171 把它挂成 BufferAttribute，且 releaseBuf 因 `pooledBufs.has()` 为 false
 *     直接 return，从不归还缓冲池（最大 2.4MB/网格，全靠 GC）。
 *  这里提供写入版，两处调用点都改为零分配。 */
export function writeQuadTileOrigins(uv: ArrayLike<number>, dst: Float32Array, dstOffset = 0): void {
  for (let q = 0; q < uv.length; q += 8) {
    const x = Math.floor(Math.min(uv[q], uv[q + 2], uv[q + 4], uv[q + 6]));
    const y = Math.floor(Math.min(uv[q + 1], uv[q + 3], uv[q + 5], uv[q + 7]));
    const o = dstOffset + q;
    for (let k = 0; k < 8; k += 2) { dst[o + k] = x; dst[o + k + 1] = y; }
  }
}
export function quadTileOrigins(uv: ArrayLike<number>): Float32Array {
  const origins = new Float32Array(uv.length);
  writeQuadTileOrigins(uv, origins, 0);
  return origins;
}

/** 图块索引 → 单元格坐标（列, 行）。 */
export const tileCell = (t: number): [number, number] => [t % ATLAS_COLS, (t / ATLAS_COLS) | 0];

export function tileUV(t: number): [number, number, number, number] {
  const [cx, cy] = tileCell(t);
  const x0 = cx * 128 + 32, y0 = cy * 128 + 32; // 128px 单元格中的 64px 贴图
  return [x0 / ATLAS_W + TILE_PAD, 1 - (y0 + 64) / ATLAS_H + TILE_PAD, (x0 + 64) / ATLAS_W - TILE_PAD, 1 - y0 / ATLAS_H - TILE_PAD];
}
