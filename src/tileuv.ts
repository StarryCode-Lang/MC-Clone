/* 图集 UV 映射（纯函数，worker 安全——atlas.ts 依赖 DOM canvas，worker 不可导入） */

export const TILE_PAD = 0.0006;

export function tileUV(t) {
  const cx = t % 8, cy = (t / 8) | 0;
  const x0 = cx * 128 + 32, y0 = cy * 128 + 32; // 128px 单元格中的 64px 贴图
  return [x0 / 1024 + TILE_PAD, 1 - (y0 + 64) / 768 + TILE_PAD, (x0 + 64) / 1024 - TILE_PAD, 1 - y0 / 768 - TILE_PAD];
}
