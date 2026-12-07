declare global {
  var __WASM_BYTES: Uint8Array;
  var __WORLDGEN_WASM_PARITY: { seeds: number; chunks: number; bytes: number } | undefined;
}
import { genChunkData, setWorldGenContext } from '../../src/worldgen';
import { setW } from '../../src/wasm/registry';
import { GEN_IDS } from '../../src/blocktables';
import { BLOCKS, OPAQUE, isPlant, isTorch, LC_T, EMISSION, lightBlocks, lightExtra,
  WATER, GLASS, GLOWSTONE, CANDLE } from '../../src/blocks';

type Exports = {
  memory: WebAssembly.Memory;
  offsets(): number;
  init(...args: number[]): void;
  height_at(x: number, z: number): number;
  biome_at(x: number, z: number): number;
  tree_at(x: number, z: number): number;
  gen_terrain(cx: number, cz: number): void;
};

const { instance } = await WebAssembly.instantiate(globalThis.__WASM_BYTES.slice().buffer as ArrayBuffer, {});
const ex = instance.exports as unknown as Exports;
const offsets = new Int32Array(ex.memory.buffer, ex.offsets(), 22);
const O_GEN = offsets[6];
const DATA_SIZE = 16 * 16 * 512;

function initKernel(seed: number) {
  const bytes = new Uint8Array(ex.memory.buffer);
  const ids = Array.from(GEN_IDS);
  const flags = new Uint32Array(256);
  for (let t = 0; t < 256; t++) {
    let f = 0;
    if (OPAQUE[t]) f |= 1;
    if (isPlant(t)) f |= 2;
    if (isTorch(t)) f |= 4;
    if (t === GLOWSTONE) f |= 8;
    if (t === WATER) f |= 16;
    if (t === GLASS) f |= 32;
    if (t === CANDLE) f |= 64;
    flags[t] = f;
  }
  const uv = new Float32Array(256 * 6 * 4);
  for (let t = 0; t < 256; t++) {
    const block = BLOCKS[t];
    if (!block?.tiles) continue;
    for (let face = 0; face < 6; face++) {
      const tile = block.tiles[face] ?? 0;
      const x = tile % 8, y = (tile / 8) | 0, base = (t * 6 + face) * 4;
      uv[base] = x; uv[base + 1] = 7 - y; uv[base + 2] = x + 1; uv[base + 3] = 8 - y;
    }
  }
  const idsPtr = O_GEN;
  const flagsPtr = idsPtr + ids.length * 4;
  const uvPtr = flagsPtr + flags.byteLength;
  const lbPtr = uvPtr + uv.byteLength;
  const lePtr = lbPtr + 256;
  const emPtr = lePtr + 256;
  const lcPtr = emPtr + 256;
  new Int32Array(ex.memory.buffer, idsPtr, ids.length).set(ids);
  new Uint32Array(ex.memory.buffer, flagsPtr, 256).set(flags);
  new Float32Array(ex.memory.buffer, uvPtr, uv.length).set(uv);
  const lb = new Uint8Array(256), le = new Uint8Array(256), em = new Uint8Array(256);
  for (let t = 0; t < 256; t++) {
    lb[t] = lightBlocks(t) ? 1 : 0;
    le[t] = lightExtra(t) | 0;
    em[t] = EMISSION[t] | 0;
  }
  bytes.set(lb, lbPtr); bytes.set(le, lePtr); bytes.set(em, emPtr);
  new Float32Array(ex.memory.buffer, lcPtr, LC_T.length).set(LC_T);
  ex.init(seed | 0, 34, idsPtr, ids.length, flagsPtr, uvPtr, lbPtr, lePtr, emPtr, lcPtr);
  const kernel = {
    heightAt: (x: number, z: number) => ex.height_at(x | 0, z | 0),
    biomeAt: (x: number, z: number) => ex.biome_at(x | 0, z | 0),
    treeAt: (x: number, z: number) => ex.tree_at(x | 0, z | 0),
    genTerrain: (cx: number, cz: number) => {
      ex.gen_terrain(cx | 0, cz | 0);
      return new Uint16Array(ex.memory.buffer, O_GEN, DATA_SIZE); // 第0波：u16 方块数据视图
    },
  };
  return kernel;
}

const seeds = [0, 1, 1337, 0x7fffffff, 0xffffffff];
const chunks = [[0, 0], [-1, 0], [0, -1], [-7, -11], [31, -29], [-257, 193]];
let compared = 0;
for (const seed of seeds) {
  setW(null);
  setWorldGenContext(seed, true);
  const expected = chunks.map(([cx, cz]) => genChunkData(cx, cz));
  setW(initKernel(seed) as never);
  setWorldGenContext(seed, true);
  for (let k = 0; k < chunks.length; k++) {
    const actual = genChunkData(chunks[k][0], chunks[k][1]);
    const reference = expected[k];
    for (let i = 0; i < reference.length; i++) {
      if (reference[i] !== actual[i]) {
        throw new Error(`seed=${seed} chunk=${chunks[k]} byte=${i}: JS=${reference[i]} WASM=${actual[i]}`);
      }
    }
    compared++;
  }
}
setW(null);
globalThis.__WORLDGEN_WASM_PARITY = { seeds: seeds.length, chunks: compared, bytes: compared * DATA_SIZE };
