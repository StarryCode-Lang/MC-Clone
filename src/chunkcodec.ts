/* 区块压缩编解码器：调色板 + RLE，面向 16×16×512 Uint8Array（index = x + z*16 + y*256）
 *
 * 格式（v1）：
 *   [0]    version = 1 (u8)
 *   [1:3]  maxYHint (u16 LE)：内容最高 y+1，仅作提示
 *   [3]    paletteLen (u8)
 *   [4..]  palette 条目（原始方块 id，各 u8）
 *   [...]  RLE run 序列：(paletteIdx u8, count varint LE128)，count>=1
 * 解码严格无损。若压缩不划算（结果 >= 原始大小或调色板 >255），回退为 v0 = 原样存储。
 * 兼容旧库：长度恰为 CHUNK_BYTES 的记录视为旧版原始数据。
 */

export const CHUNK_X = 16;
export const CHUNK_Z = 16;
export const CHUNK_Y = 512;
export const CHUNK_BYTES = CHUNK_X * CHUNK_Z * CHUNK_Y; // 131072

const VERSION_RLE = 1;
const VERSION_RAW = 0;

function writeVarint(out: number[], v: number) {
  while (v >= 0x80) { out.push((v & 0x7f) | 0x80); v >>>= 7; }
  out.push(v);
}

/** 调色板 + RLE 压缩。返回（可能原样的）Uint8Array，无损。 */
export function encodeChunk(src: Uint8Array): Uint8Array {
  if (src.length !== CHUNK_BYTES) return src; // 非标准尺寸：不动
  // maxYHint：跳过数组扫描的近似 —— 从高到低找第一个非零
  let maxYHint = CHUNK_Y;
  outer: for (let y = CHUNK_Y - 1; y >= 0; y--) {
    const base = y * 256;
    for (let i = 0; i < 256; i++) {
      if (src[base + i] !== 0) { maxYHint = y + 1; break outer; }
    }
  }
  // 调色板
  const palette: number[] = [];
  const paletteIdx = new Int32Array(256).fill(-1);
  const runs: number[] = []; // [paletteIdx, count, ...]
  let v = src[0], run = 1;
  for (let i = 1; i < src.length; i++) {
    const b = src[i];
    if (b === v) { run++; continue; }
    let pi = paletteIdx[v];
    if (pi < 0) { pi = palette.length; paletteIdx[v] = pi; palette.push(v); }
    runs.push(pi, run);
    v = b; run = 1;
  }
  let pi = paletteIdx[v];
  if (pi < 0) { pi = palette.length; paletteIdx[v] = pi; palette.push(v); }
  runs.push(pi, run);
  if (palette.length > 255) return src; // 调色板溢出：回退原样
  // 组装
  const out: number[] = [VERSION_RLE, maxYHint & 0xff, (maxYHint >>> 8) & 0xff, palette.length];
  for (let i = 0; i < palette.length; i++) out.push(palette[i]);
  for (let i = 0; i < runs.length; i += 2) {
    out.push(runs[i]);
    writeVarint(out, runs[i + 1]);
  }
  const packed = Uint8Array.from(out);
  if (packed.length >= CHUNK_BYTES) return src; // 不划算：回退原样
  return packed;
}

/** 解压。接受压缩格式与旧版原始数据，返回长度为 CHUNK_BYTES 的新 Uint8Array。 */
export function decodeChunk(data: Uint8Array): Uint8Array {
  if (data.length === CHUNK_BYTES) return new Uint8Array(data); // 旧版原始数据
  if (data.length < 4 || data[0] !== VERSION_RLE) throw new Error('unknown chunk codec or truncated header');
  const p = new Uint8Array(CHUNK_BYTES);
  let off = 3;
  const paletteLen = data[off++];
  if (paletteLen === 0 || off + paletteLen > data.length) throw new Error('invalid chunk palette');
  const palette = data.subarray(off, off + paletteLen);
  off += paletteLen;
  let o = 0;
  while (off < data.length && o < CHUNK_BYTES) {
    const pi = data[off++];
    if (pi >= paletteLen) throw new Error('invalid chunk palette index');
    // varint
    let count = 0, shift = 0, b = 0;
    do {
      if (off >= data.length || shift > 28) throw new Error('invalid chunk run length');
      b = data[off++]; count += (b & 0x7f) * 2 ** shift; shift += 7;
    } while (b & 0x80);
    if (count < 1 || o + count > CHUNK_BYTES) throw new Error('chunk run exceeds payload');
    p.fill(palette[pi], o, o + count);
    o += count;
  }
  if (o !== CHUNK_BYTES || off !== data.length) throw new Error('truncated chunk payload');
  return p;
}
