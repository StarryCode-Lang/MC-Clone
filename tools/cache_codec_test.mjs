// 区块编解码器 round-trip 测试：node tools/cache_codec_test.mjs
// 用 esbuild（vite 自带依赖）把 src/chunkcodec.ts 转成 JS 后加载，生成
// flat / mountainous / structure-heavy 三类合成区块做无损往返 + 压缩比测量。
// Node >=23.6 原生类型剥离，直接加载 TS 模块
const { encodeChunk, decodeChunk, CHUNK_BYTES } = await import('../src/chunkcodec.ts');

const CX = 16, CZ = 16, CY = 512;
const AIR = 0, STONE = 1, GRASS = 2, DIRT = 3, WOOD = 4, LEAF = 5, WATER = 6;

function flatChunk() {
  const d = new Uint8Array(CHUNK_BYTES);
  for (let x = 0; x < CX; x++) for (let z = 0; z < CZ; z++) {
    for (let y = 0; y < 60; y++) d[x + z * 16 + y * 256] = y < 56 ? STONE : (y < 59 ? DIRT : GRASS);
  }
  return d;
}
function mountainousChunk(seed = 42) {
  const d = new Uint8Array(CHUNK_BYTES);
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
  // 树 + 零散建筑：高频小 run，最坏情况
  for (let n = 0; n < 24; n++) {
    const x = Math.floor(rnd() * CX), z = Math.floor(rnd() * CZ);
    const base = Math.floor(rnd() * 120);
    for (let y = base; y < base + 6; y++) {
      if (x < CX && z < CZ) d[x + z * 16 + y * 256] = WOOD;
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
  ['all-stone', new Uint8Array(CHUNK_BYTES).fill(STONE)],
  ['random-noise', (() => { const d = new Uint8Array(CHUNK_BYTES); let s = 1; for (let i = 0; i < d.length; i++) { s = (s * 48271) % 2147483647; d[i] = s & 0xff; } return d; })()],
  ['legacy-raw', flatChunk()], // 旧库原始数据路径由长度判断，单独在 decode 测
];

let ok = true;
for (const [name, chunk] of cases) {
  const enc = encodeChunk(chunk);
  const dec = decodeChunk(enc);
  const same = dec.length === chunk.length && dec.every((b, i) => b === chunk[i]);
  const rawKB = chunk.length / 1024;
  const encKB = enc.length / 1024;
  const ratio = (chunk.length / enc.length).toFixed(1);
  const storedAs = enc === chunk ? 'RAW-fallback' : 'RLE';
  if (!same) { ok = false; console.log(`FAIL ${name}: decode mismatch`); }
  else console.log(`PASS ${name.padEnd(16)} ${rawKB.toFixed(0)}KB -> ${encKB.toFixed(1)}KB  (${ratio}x, ${storedAs})`);
}

// 额外：随机噪声应回退原样且仍无损（已在上面 PASS/RAW-fallback 覆盖）
// 兼容性：旧版原始 131072 字节记录直接 decode 应原样返回
const legacy = flatChunk();
const decLegacy = decodeChunk(legacy);
if (!decLegacy.every((b, i) => b === legacy[i]) || decLegacy.length !== CHUNK_BYTES) { ok = false; console.log('FAIL legacy-raw passthrough'); }
else console.log('PASS legacy-raw passthrough (old DB rows)');

if (!ok) process.exit(1);
console.log('ALL PASS');
