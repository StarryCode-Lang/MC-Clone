/** Lossless occupied column intervals, retained after voxel buffers are evicted.
 * Air gaps are significant: a roof must never erase the floors below it. */
export interface FarColumns { offsets: Uint32Array; runs: Uint16Array }
export type SurfaceRect = [number, number, number, number]; // u0, v0, u1, v1
export function mergeSurfaceRects(rects: SurfaceRect[]): SurfaceRect[] {
  rects.sort((a,b) => a[1]-b[1] || a[3]-b[3] || a[0]-b[0]);
  const rows: SurfaceRect[] = [];
  for (const r of rects) {
    const last = rows[rows.length-1];
    if (last && last[1]===r[1] && last[3]===r[3] && last[2]===r[0]) last[2]=r[2];
    else rows.push([...r]);
  }
  rows.sort((a,b) => a[0]-b[0] || a[2]-b[2] || a[1]-b[1]);
  const out: SurfaceRect[] = [];
  for (const r of rows) {
    const last = out[out.length-1];
    if (last && last[0]===r[0] && last[2]===r[2] && last[3]===r[1]) last[3]=r[3];
    else out.push(r);
  }
  return out;
}
export function encodeFarColumns(data: Uint16Array, maxY: number): FarColumns { // 第0波：u16 方块数据（bottomType/topType 可为 ext 整格 ID）
  const offsets = new Uint32Array(257), runs: number[] = [];
  for (let i = 0; i < 256; i++) {
    offsets[i] = runs.length;
    for (let y = 0; y <= maxY; y++) {
      const bottomType = data[i + y * 256];
      if (!bottomType) continue;
      const lo = y;
      while (y < maxY && data[i + (y + 1) * 256] === bottomType) y++;
      runs.push(lo, y + 1, bottomType, data[i + y * 256]);
    }
  }
  offsets[256] = runs.length;
  return { offsets, runs: new Uint16Array(runs) };
}

/** Subtract all adjacent occupied intervals, including overhangs and caves. */
export function exposedIntervals(lo: number, hi: number, columns: FarColumns | undefined, index: number): number[] {
  const out: number[] = [];
  const n = exposedIntervalsInto(lo, hi, columns, index, out);
  out.length = n;
  return out;
}
/** 无分配版本（远景组构建热路径）：把 [lo,hi] 对写入调用方复用的 out，返回元素个数。
 *  每列每方向的 span 数极少（通常 0-4），复用 scratch 可避免每次组构建上万次数组分配。 */
export function exposedIntervalsInto(lo: number, hi: number, columns: FarColumns | undefined, index: number, out: number[]): number {
  let n = 0;
  if (columns) for (let p = columns.offsets[index]; p < columns.offsets[index + 1]; p += 4) {
    const a = columns.runs[p], b = columns.runs[p + 1];
    if (b <= lo) continue;
    if (a >= hi) break;
    if (a > lo) { out[n++] = lo; out[n++] = a; }
    lo = Math.max(lo, b);
    if (lo >= hi) break;
  }
  if (lo < hi) { out[n++] = lo; out[n++] = hi; }
  return n;
}
