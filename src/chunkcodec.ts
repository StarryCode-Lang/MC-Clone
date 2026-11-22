/* 区块压缩编解码器：调色板 + RLE，面向 16×16×512 Uint16Array（index = x + z*16 + y*256）
 *
 * 第0波架构重构：区块存储 u8 → u16（16 位方块 ID 全域），编解码同步升版——
 *   格式（v2）：
 *   [0]    version = 2 (u8)
 *   [1:3]  maxYHint (u16 LE)：内容最高 y+1，仅作提示
 *   [3:5]  paletteLen (u16 LE)
 *   [5..]  palette 条目（u16 LE 方块 ID）
 *   [...]  RLE run 序列：(paletteIdx u16 LE, count varint LE128)，count>=1
 * 解码严格无损。若压缩不划算（结果 >= 原始大小），回退为原始 u16 字节（长度 = CHUNK_BYTES）。
 * 兼容旧库：
 *   - v1 记录（旧 u8 数据：paletteLen u8 + palette u8 + paletteIdx u8）→ 解码扩展为 u16；
 *   - 旧原始 u8 记录（长度恰为 CHUNK_U8_BYTES）→ 按 u8 原样展开为 u16；
 *   - 新原始 u16 记录（长度 = CHUNK_BYTES）→ 原样返回。
 */

export const CHUNK_X = 16;
export const CHUNK_Z = 16;
export const CHUNK_Y = 512;
/** 格数（16×16×512）。 */
export const CHUNK_CELLS = CHUNK_X * CHUNK_Z * CHUNK_Y; // 131072
/** 旧 v0 原始记录字节数（u8 时代）。 */
export const CHUNK_U8_BYTES = CHUNK_CELLS; // 131072
/** 新原始记录字节数（u16 时代）。 */
export const CHUNK_BYTES = CHUNK_CELLS * 2; // 262144

const VERSION_RLE_U16 = 2;

/* RLE 游程暂存（[paletteIdx, count, ...]）：模块级复用，编码路径零中间分配。
 * 最坏情况（逐格交替）run 数 = CHUNK_CELLS，因此容量取 2×CHUNK_CELLS 个 i32。 */
const RUN_SCRATCH = new Int32Array(CHUNK_CELLS * 2);
/* 调色板反查（方块 ID → palette 下标）：u16 ID 全域键空间，模块级复用。 */
const PALETTE_IDX = new Int32Array(65536).fill(-1);

/** 调色板 + RLE 压缩。返回（可能原样的）Uint8Array，无损。
 *  maxYHint 为区块最高非空气方块的 y（computeTops 已有）：调用方传入时省掉一次
 *  自顶向下的全列扫描（远景释放路径每区块都要编码一次）。 */
export function encodeChunk(src: Uint16Array, maxYHintIn?: number): Uint8Array {
  if (src.length !== CHUNK_CELLS) return rawBytes(src); // 非标准尺寸：原样字节
  // maxYHint：缺省时从高到低找第一个非零（仅作提示字段，不影响解码）
  let maxYHint = CHUNK_Y;
  if (maxYHintIn !== undefined && Number.isFinite(maxYHintIn)) maxYHint = Math.min(CHUNK_Y, Math.max(1, (maxYHintIn | 0) + 1));
  else outer: for (let y = CHUNK_Y - 1; y >= 0; y--) {
    const base = y * 256;
    for (let i = 0; i < 256; i++) {
      if (src[base + i] !== 0) { maxYHint = y + 1; break outer; }
    }
  }
  // 调色板 + 游程（写入复用暂存）
  const palette: number[] = [];
  PALETTE_IDX.fill(-1, 0, 65536);
  let runCount = 0;
  let v = src[0], run = 1;
  for (let i = 1; i < src.length; i++) {
    const b = src[i];
    if (b === v) { run++; continue; }
    let pi = PALETTE_IDX[v];
    if (pi < 0) { pi = palette.length; PALETTE_IDX[v] = pi; palette.push(v); }
    RUN_SCRATCH[runCount * 2] = pi; RUN_SCRATCH[runCount * 2 + 1] = run; runCount++;
    v = b; run = 1;
  }
  let pi = PALETTE_IDX[v];
  if (pi < 0) { pi = palette.length; PALETTE_IDX[v] = pi; palette.push(v); }
  RUN_SCRATCH[runCount * 2] = pi; RUN_SCRATCH[runCount * 2 + 1] = run; runCount++;
  // 精确计算输出长度后一次分配（varint ≤ 3 字节：count 最大 = CHUNK_CELLS = 0x20000）
  let payload = 0;
  for (let r = 0; r < runCount; r++) {
    const c = RUN_SCRATCH[r * 2 + 1];
    payload += 2 + (c < 0x80 ? 1 : c < 0x4000 ? 2 : 3);
  }
  const total = 5 + palette.length * 2 + payload;
  if (total >= CHUNK_BYTES) return rawBytes(src); // 不划算：回退原样
  // 组装
  const out = new Uint8Array(total);
  out[0] = VERSION_RLE_U16; out[1] = maxYHint & 0xff; out[2] = (maxYHint >>> 8) & 0xff;
  out[3] = palette.length & 0xff; out[4] = (palette.length >>> 8) & 0xff;
  let o = 5;
  for (let i = 0; i < palette.length; i++) { const t = palette[i]; out[o++] = t & 0xff; out[o++] = (t >>> 8) & 0xff; }
  for (let r = 0; r < runCount; r++) {
    const piV = RUN_SCRATCH[r * 2];
    out[o++] = piV & 0xff; out[o++] = (piV >>> 8) & 0xff;
    let c = RUN_SCRATCH[r * 2 + 1];
    while (c >= 0x80) { out[o++] = (c & 0x7f) | 0x80; c >>>= 7; }
    out[o++] = c;
  }
  return out;
}

/** u16 数据 → 原始字节记录（回退路径；拷贝一份避免与源缓冲共享生命周期）。 */
function rawBytes(src: Uint16Array): Uint8Array {
  const out = new Uint8Array(src.byteLength);
  out.set(new Uint8Array(src.buffer, src.byteOffset, src.byteLength));
  return out;
}

/** 解压。接受 v2 / v1 / 新旧原始记录，返回长度为 CHUNK_CELLS 的新 Uint16Array。 */
export function decodeChunk(data: Uint8Array): Uint16Array {
  if (data.length === CHUNK_BYTES) return new Uint16Array(data.buffer.slice(0)); // 新原始 u16 记录
  if (data.length === CHUNK_U8_BYTES) { // 旧原始 u8 记录 → 扩展
    const p = new Uint16Array(CHUNK_CELLS);
    for (let i = 0; i < CHUNK_CELLS; i++) p[i] = data[i];
    return p;
  }
  if (data.length < 4) throw new Error('unknown chunk codec or truncated header');
  const ver = data[0];
  if (ver === VERSION_RLE_U16) {
    const p = new Uint16Array(CHUNK_CELLS);
    let off = 3;
    const paletteLen = data[off] | (data[off + 1] << 8);
    off += 2;
    if (paletteLen === 0 || off + paletteLen * 2 > data.length) throw new Error('invalid chunk palette');
    const palette = new Uint16Array(paletteLen);
    for (let i = 0; i < paletteLen; i++) palette[i] = data[off] | (data[off + 1] << 8), off += 2;
    let o = 0;
    while (off < data.length && o < CHUNK_CELLS) {
      const pi = data[off] | (data[off + 1] << 8);
      off += 2;
      if (pi >= paletteLen) throw new Error('invalid chunk palette index');
      // varint
      let count = 0, shift = 0, b = 0;
      do {
        if (off >= data.length || shift > 28) throw new Error('invalid chunk run length');
        b = data[off++]; count += (b & 0x7f) * 2 ** shift; shift += 7;
      } while (b & 0x80);
      if (count < 1 || o + count > CHUNK_CELLS) throw new Error('chunk run exceeds payload');
      p.fill(palette[pi], o, o + count);
      o += count;
    }
    if (o !== CHUNK_CELLS || off !== data.length) throw new Error('truncated chunk payload');
    return p;
  }
  if (ver === 1) {
    // 旧 v1（u8 数据）：[1:3] maxYHint、[3] paletteLen u8、palette u8×len、run (pi u8, varint)
    const p = new Uint16Array(CHUNK_CELLS);
    let off = 3;
    const paletteLen = data[off++];
    if (paletteLen === 0 || off + paletteLen > data.length) throw new Error('invalid chunk palette');
    const palette = data.subarray(off, off + paletteLen);
    off += paletteLen;
    let o = 0;
    while (off < data.length && o < CHUNK_CELLS) {
      const pi = data[off++];
      if (pi >= paletteLen) throw new Error('invalid chunk palette index');
      let count = 0, shift = 0, b = 0;
      do {
        if (off >= data.length || shift > 28) throw new Error('invalid chunk run length');
        b = data[off++]; count += (b & 0x7f) * 2 ** shift; shift += 7;
      } while (b & 0x80);
      if (count < 1 || o + count > CHUNK_CELLS) throw new Error('chunk run exceeds payload');
      p.fill(palette[pi], o, o + count);
      o += count;
    }
    if (o !== CHUNK_CELLS || off !== data.length) throw new Error('truncated chunk payload');
    return p;
  }
  throw new Error('unknown chunk codec or truncated header');
}
