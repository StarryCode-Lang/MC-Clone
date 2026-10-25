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

/* RLE 游程暂存（[paletteIdx, count, ...]）：模块级复用，编码路径零中间分配。
 * 最坏情况（逐字节交替）run 数 = CHUNK_BYTES，因此容量取 2×CHUNK_BYTES 个 i32（1MB）。 */
const RUN_SCRATCH = new Int32Array(CHUNK_BYTES * 2);

/** 调色板 + RLE 压缩。返回（可能原样的）Uint8Array，无损；输出字节与旧 number[] 实现逐位一致。 */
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
  // 调色板 + 游程（写入复用暂存，避免旧实现里可达数十万元素的 number[] 分配）
  const palette: number[] = [];
  const paletteIdx = new Int32Array(256).fill(-1);
  let runCount = 0;
  let v = src[0], run = 1;
  for (let i = 1; i < src.length; i++) {
    const b = src[i];
    if (b === v) { run++; continue; }
    let pi = paletteIdx[v];
    if (pi < 0) { pi = palette.length; paletteIdx[v] = pi; palette.push(v); }
    RUN_SCRATCH[runCount * 2] = pi; RUN_SCRATCH[runCount * 2 + 1] = run; runCount++;
    v = b; run = 1;
  }
  let pi = paletteIdx[v];
  if (pi < 0) { pi = palette.length; paletteIdx[v] = pi; palette.push(v); }
  RUN_SCRATCH[runCount * 2] = pi; RUN_SCRATCH[runCount * 2 + 1] = run; runCount++;
  if (palette.length > 255) return src; // 调色板溢出：回退原样
  // 精确计算输出长度后一次分配（varint ≤ 3 字节：count 最大 = CHUNK_BYTES = 0x20000）
  let payload = 0;
  for (let r = 0; r < runCount; r++) {
    const c = RUN_SCRATCH[r * 2 + 1];
    payload += 1 + (c < 0x80 ? 1 : c < 0x4000 ? 2 : 3);
  }
  const total = 4 + palette.length + payload;
  if (total >= CHUNK_BYTES) return src; // 不划算：回退原样
  // 组装
  const out = new Uint8Array(total);
  out[0] = VERSION_RLE; out[1] = maxYHint & 0xff; out[2] = (maxYHint >>> 8) & 0xff; out[3] = palette.length;
  let o = 4;
  for (let i = 0; i < palette.length; i++) out[o++] = palette[i];
  for (let r = 0; r < runCount; r++) {
    out[o++] = RUN_SCRATCH[r * 2];
    let c = RUN_SCRATCH[r * 2 + 1];
    while (c >= 0x80) { out[o++] = (c & 0x7f) | 0x80; c >>>= 7; }
    out[o++] = c;
  }
  return out;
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
