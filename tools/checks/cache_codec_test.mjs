// 区块编解码器 round-trip 测试：node tools/checks/cache_codec_test.mjs
// 用 esbuild（vite 自带依赖）把 src/storage/chunkcodec.ts 转成 JS 后加载，生成
// flat / mountainous / structure-heavy 三类合成区块做无损往返 + 压缩比测量。
// Node >=23.6 原生类型剥离，直接加载 TS 模块
// 第0波：区块数据 u8 → u16（v2 编解码），旧 v0 原始 u8 记录与旧 v1 RLE 记录仍可解码。
const { encodeChunk, decodeChunk, CHUNK_CELLS, CHUNK_U8_BYTES, CHUNK_BYTES } = await import('../../src/storage/chunkcodec.ts');

const CX = 16, CZ = 16, CY = 512;
const AIR = 0, STONE = 1, GRASS = 2, DIRT = 3, WOOD = 4, LEAF = 5, WATER = 6;
const EXT_ID = 946; // SOUL_SAND（第0波整格 ext 方块；>255 的 u16 ID 语义）

function flatChunk() {
  const d = new Uint16Array(CHUNK_CELLS);
  for (let x = 0; x < CX; x++) for (let z = 0; z < CZ; z++) {
    for (let y = 0; y < 60; y++) d[x + z * 16 + y * 256] = y < 56 ? STONE : (y < 59 ? DIRT : GRASS);
  }
  return d;
}
function mountainousChunk(seed = 42) {
  const d = new Uint16Array(CHUNK_CELLS);
  let s = seed;
  const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let x = 0; x < CX; x++) for (let z = 0; z < CZ; z++) {
    const h = Math.floor(80 + 60 * Math.sin(x * 0.4 + seed) * Math.cos(z * 0.35) + rnd() * 6);
    for (let y = 0; y < h; y++) d[x + z * 16 + y * 256] = y < h - 4 ? STONE : (y < h - 1 ? DIRT : GRASS);
    for (let y = 100; y < 110; y++) if (rnd() < 0.1) d[x + z * 16 + y * 256] = WATER; // 湖
  }
  return d;
}
function structureHeavyChunk(seed = 7) {
  const d = mountainousChunk(seed);
  let s = seed * 99;
  const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
  // 树 + 零散建筑：高频小 run，最坏情况；穿插 ext 段 u16 ID（第0波）
  for (let n = 0; n < 24; n++) {
    const x = Math.floor(rnd() * CX), z = Math.floor(rnd() * CZ);
    const base = Math.floor(rnd() * 120);
    for (let y = base; y < base + 6; y++) {
      if (x < CX && z < CZ) d[x + z * 16 + y * 256] = n % 3 === 0 ? EXT_ID + n : WOOD;
      if (x + 1 < CX) d[x + 1 + z * 16 + y * 256] = LEAF;
      if (z + 1 < CZ) d[x + (z + 1) * 16 + y * 256] = LEAF;
    }
    for (let y = 200; y < 205; y++) d[x + z * 16 + y * 256] = n % 2 ? WOOD : LEAF;
  }
  return d;
}

const cases = [
  ['flat', flatChunk()],
  ['mountainous', mountainousChunk()],
  ['structure-heavy', structureHeavyChunk()],
  ['ext-u16-ids', (() => { const d = flatChunk(); for (let y = 30; y < 34; y++) d[7 + 7 * 16 + y * 256] = EXT_ID + y - 30; return d; })()],
  ['all-stone', new Uint16Array(CHUNK_CELLS).fill(STONE)],
  ['random-noise', (() => { const d = new Uint16Array(CHUNK_CELLS); let s = 1; for (let i = 0; i < d.length; i++) { s = (s * 48271) % 2147483647; d[i] = s & 0xffff; } return d; })()],
];

let ok = true;
for (const [name, chunk] of cases) {
  const enc = encodeChunk(chunk);
  const dec = decodeChunk(enc);
  const same = dec.length === chunk.length && dec.every((b, i) => b === chunk[i]);
  const rawKB = chunk.byteLength / 1024;
  const encKB = enc.byteLength / 1024;
  const ratio = (chunk.byteLength / enc.byteLength).toFixed(1);
  const storedAs = enc.byteLength === chunk.byteLength ? 'RAW-fallback' : 'RLE';
  if (!same) { ok = false; console.log(`FAIL ${name}: decode mismatch`); }
  else console.log(`PASS ${name.padEnd(16)} ${rawKB.toFixed(0)}KB -> ${encKB.toFixed(1)}KB  (${ratio}x, ${storedAs})`);
}

// 随机噪声应回退原样且仍无损（已在上面 PASS/RAW-fallback 覆盖）
// 兼容性：旧 v0 原始 131072 字节（u8）记录直接 decode 应扩展为 u16 且逐值一致
{
  const legacy = new Uint8Array(CHUNK_U8_BYTES);
  for (let x = 0; x < CX; x++) for (let z = 0; z < CZ; z++) {
    for (let y = 0; y < 60; y++) legacy[x + z * 16 + y * 256] = y < 56 ? STONE : (y < 59 ? DIRT : GRASS);
  }
  const dec = decodeChunk(legacy);
  const same = dec.length === CHUNK_CELLS && dec.every((b, i) => b === legacy[i]);
  if (!same) { ok = false; console.log('FAIL legacy-u8-raw passthrough'); }
  else console.log('PASS legacy-u8-raw passthrough (old DB rows)');
}
if (CHUNK_BYTES !== CHUNK_CELLS * 2 || CHUNK_U8_BYTES !== CHUNK_CELLS) { ok = false; console.log('FAIL size constants'); }

if (!ok) process.exit(1);
// ---- S4 缓存键家族/版本/种子隔离 ----
const { WORLDGEN_VERSION } = await import('../../src/config.ts');
const { initCache, cacheKey } = await import('../../src/cache.ts');

await initCache(1337, 'natural');
const kNat = cacheKey(7, 9);
await initCache(1337, 'nether');
const kNet = cacheKey(7, 9);
await initCache(1337, 'end');
const kEnd = cacheKey(7, 9);
await initCache(1337, 'fantasy');
const kFan = cacheKey(7, 9);

if (kNat === kNet || kNat === kEnd || kNet === kEnd) throw new Error('同种子同坐标：自然/下界/末地缓存键不得相同');
if (kFan === kNat) throw new Error('奇观与自然缓存键不得相同');
if (!kNat.includes(`natural-v${WORLDGEN_VERSION}:1337:`)) throw new Error('自然键缺家族/版本/种子段: ' + kNat);
if (!kNet.includes(`nether-v${WORLDGEN_VERSION}:1337:`)) throw new Error('下界键缺家族/版本/种子段: ' + kNet);
if (!kEnd.includes(`end-v${WORLDGEN_VERSION}:1337:`)) throw new Error('末地键缺家族/版本/种子段: ' + kEnd);
console.log('PASS family-isolated keys:', kNat, '|', kNet, '|', kEnd, '|', kFan);

await initCache(1337, 'natural');
if (cacheKey(7, 9) !== kNat) throw new Error('同家族同种子同坐标键必须稳定');
await initCache(1338, 'natural');
if (cacheKey(7, 9) === kNat) throw new Error('不同种子键必须不同');

// 旧布尔签名 shim：true→natural，false→fantasy（旧 main.ts 调用口径，过渡用）
await initCache(1337, true);
if (!cacheKey(0, 0).includes(`natural-v${WORLDGEN_VERSION}:1337:`)) throw new Error('布尔 shim true 应映射 natural');
await initCache(1337, false);
if (!cacheKey(0, 0).includes(`fantasy-v${WORLDGEN_VERSION}:1337:`)) throw new Error('布尔 shim false 应映射 fantasy');

console.log('ALL PASS');
