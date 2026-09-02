/* Rust→WASM 体素内核胶水层
 * - 加载 mcvoxel.wasm（no wasm-bindgen，手写 ABI）
 * - 构建方块表（flags/uv/light/emission）拷入 wasm 线性内存
 * - 暴露 heightAt/biomeAt/treeAt/genTerrain/relight/meshChunk
 * - 加载失败时 W 为 null，各调用方回退 JS 实现
 * 依赖 blocks/atlas/config（均为叶子模块，无循环）
 */
import wasmUrl from './mcvoxel.wasm?url';
import { BLOCKS, OPAQUE, isPlant, isTorch, LC_T, EMISSION, lightBlocks, lightExtra,
  AIR, WATER, GLASS, GLOWSTONE, CANDLE, TORCH } from '../blocks';
import { tileUV } from '../atlas';
import { SEED, SEA } from '../config';

// ID 顺序契约（与 rust/mcvoxel/src/mesher.rs 顶部一致）：索引 0..36 = 方块 ID 0..36，索引 37 = TORCH(41)
const IDS_REAL = [0, 1, 2, 3, 4, 5, WATER, 7, 8, 9, 10, GLASS, 12, GLOWSTONE, 14,
  15, 16, 17, 18, 19, 20, 21, 22, CANDLE, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, TORCH];

const DATA_SZ = 16 * 16 * 512;

export let W: any = null;

export async function initWasm(): Promise<boolean> {
  // ?nowasm=1：强制 JS 路径（回退测试钩子）
  if (new URLSearchParams(location.search).get('nowasm') === '1') return false;
  try {
    const res = await fetch(wasmUrl);
    if (!res.ok) throw new Error('wasm fetch ' + res.status);
    const wasmBytes = new Uint8Array(await res.arrayBuffer());
    // 简单校验和：定位浏览器/Node 拿到的字节是否一致
    let sum = 0; for (let i = 0; i < wasmBytes.length; i += 997) sum = (sum + wasmBytes[i] * (i + 1)) >>> 0;
    (globalThis as any).__wasmCheck = { len: wasmBytes.length, sum };
    const { instance } = await WebAssembly.instantiate(wasmBytes, {});
    const ex: any = instance.exports;
    const off = new Int32Array(ex.memory.buffer, ex.offsets() * 1, 22);
    const [O_DATA, O_LIGHT, O_RDATA, O_RSKY, O_RBLK, , O_GEN,
      O_OPOS, O_OSHADE, O_OSKYL, O_OBLOCKL, O_OUV, O_OIND,
      O_WPOS, O_WSHADE, O_WSKYL, O_WBLOCKL, O_WUV, O_WIND,
      O_COUNTS, O_EMIT, MAX_EMIT] = Array.from(off);
    const buf = ex.memory.buffer;
    // 内存增长会使旧视图 detach：所有视图统一从 rebuildViews() 取
    const views = { buffer: buf } as any;
    function rebuildViews() {
      const b = ex.memory.buffer;
      views.buffer = b;
      const u8 = (o: number, n: number) => new Uint8Array(b, o, n);
      const f32 = (o: number, n: number) => new Float32Array(b, o, n);
      const u32 = (o: number, n: number) => new Uint32Array(b, o, n);
      views.data = u8(O_DATA, 9 * DATA_SZ);
      views.light = u8(O_LIGHT, 9 * DATA_SZ);
      views.rdata = u8(O_RDATA, 48 * 48 * 512);
      views.rsky = u8(O_RSKY, 48 * 48 * 512);
      views.rblk = u8(O_RBLK, 48 * 48 * 512);
      views.gen = u8(O_GEN, DATA_SZ);
      views.oPos = f32(O_OPOS, 300000 * 3); views.oShade = f32(O_OSHADE, 300000); views.oSkyl = f32(O_OSKYL, 300000);
      views.oBlockl = f32(O_OBLOCKL, 300000); views.oUv = f32(O_OUV, 300000 * 2); views.oInd = u32(O_OIND, 75000 * 6);
      views.wPos = f32(O_WPOS, 65536 * 3); views.wShade = f32(O_WSHADE, 65536); views.wSkyl = f32(O_WSKYL, 65536);
      views.wBlockl = f32(O_WBLOCKL, 65536); views.wUv = f32(O_WUV, 65536 * 2); views.wInd = u32(O_WIND, 16384 * 6);
      views.counts = new Int32Array(b, O_COUNTS, 4);
      views.emit = u8(O_EMIT, MAX_EMIT * 20); views.emitF32 = f32(O_EMIT, MAX_EMIT * 5);
    }
    rebuildViews();
    W = {
      ex, mem: ex.memory, offs: { O_GEN }, seed: SEED, sea: SEA,
      ensureViews() { if (ex.memory.buffer !== views.buffer) rebuildViews(); },
      get rdata() { return views.rdata; }, get rsky() { return views.rsky; }, get rblk() { return views.rblk; },
      get data() { return views.data; }, get light() { return views.light; }, get gen() { return views.gen; },
      get oPos() { return views.oPos; }, get oShade() { return views.oShade; }, get oSkyl() { return views.oSkyl; },
      get oBlockl() { return views.oBlockl; }, get oUv() { return views.oUv; }, get oInd() { return views.oInd; },
      get wPos() { return views.wPos; }, get wShade() { return views.wShade; }, get wSkyl() { return views.wSkyl; },
      get wBlockl() { return views.wBlockl; }, get wUv() { return views.wUv; }, get wInd() { return views.wInd; },
      get counts() { return views.counts; }, get emit() { return views.emit; }, get emitF32() { return views.emitF32; },
      maxEmit: MAX_EMIT,
      heightAt: (x: number, z: number) => ex.height_at(x | 0, z | 0),
      biomeAt: (x: number, z: number) => ex.biome_at(x | 0, z | 0), // 0 plains 1 snow 2 swamp 3 jungle
      treeAt: (x: number, z: number) => ex.tree_at(x | 0, z | 0),
      genTerrain: (cx: number, cz: number) => { ex.gen_terrain(cx | 0, cz | 0); return W.gen; },
      relight: (cx: number, cz: number, hmax: number) => ex.relight(cx | 0, cz | 0, hmax | 0),
      deltaLight: (cx: number, cz: number, hmax: number, wx: number, wy: number, wz: number) =>
        ex.delta_light(cx | 0, cz | 0, hmax | 0, wx | 0, wy | 0, wz | 0),
      meshChunk: (cx: number, cz: number, ytop: number, my: number[], ll: number[]) =>
        ex.mesh_chunk(cx | 0, cz | 0, ytop | 0, my[0], my[1], my[2], my[3], my[4], my[5], my[6], my[7], my[8],
          ll[0], ll[1], ll[2], ll[3], ll[4], ll[5], ll[6], ll[7], ll[8]),
    };
    buildTablesAndInit();
    return true;
  } catch (e) {
    console.warn('[wasm] 初始化失败，回退 JS 实现:', e);
    (globalThis as any).__wasmErr = String((e as any) && (e as any).stack || e);
    W = null;
    return false;
  }
}

function buildTablesAndInit() {
  // FLAGS: bit0 OPAQUE bit1 PLANT bit2 TORCH bit8 GLOW bit16 WATER bit32 GLASS bit64 CANDLE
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
  // UV 表：每方块每面 [u0,v0,u1,v1]
  const uv = new Float32Array(256 * 6 * 4);
  for (let t = 0; t < 256; t++) {
    const B = BLOCKS[t];
    if (!B || !B.tiles) continue;
    for (let f = 0; f < 6; f++) {
      const [u0, v0, u1, v1] = tileUV(B.tiles[f] ?? 0);
      const b = (t * 6 + f) * 4;
      uv[b] = u0; uv[b + 1] = v0; uv[b + 2] = u1; uv[b + 3] = v1;
    }
  }
  const lb = new Uint8Array(256), le = new Uint8Array(256), em = new Uint8Array(256);
  for (let t = 0; t < 256; t++) {
    lb[t] = lightBlocks(t) ? 1 : 0;
    le[t] = lightExtra(t) | 0;
    em[t] = EMISSION[t] | 0;
  }
  const lc = new Float32Array(LC_T);
  // 表拷入 wasm 内存 scratch——必须放在 MEM 内部的 GEN 区（绝对地址 0 起是链接器布局的
  // Rust 静态区，乱写会覆盖 SEED/FLAGS 等静态，随后 fill 清理更是直接抹掉 init 结果）
  // 布局: [ids i32×38][flags u32×256][uv f32×6144][lb 256][le 256][em 256][lc f32×16]，约 26KB < GEN 128KB
  const scratchBase = W.offs.O_GEN;
  let o = scratchBase;
  new Int32Array(W.mem.buffer, o, IDS_REAL.length).set(IDS_REAL);
  o += IDS_REAL.length * 4;
  new Uint32Array(W.mem.buffer, o, 256).set(flags); o += 256 * 4;
  new Float32Array(W.mem.buffer, o, 256 * 6 * 4).set(uv); o += 256 * 6 * 4;
  new Uint8Array(W.mem.buffer, o, 256).set(lb); o += 256;
  new Uint8Array(W.mem.buffer, o, 256).set(le); o += 256;
  new Uint8Array(W.mem.buffer, o, 256).set(em); o += 256;
  new Float32Array(W.mem.buffer, o, 16).set(lc); o += 16 * 4;
  const idsPtr = scratchBase, flagsPtr = idsPtr + IDS_REAL.length * 4, uvPtr = flagsPtr + 256 * 4;
  const lbPtr = uvPtr + 256 * 6 * 4, lePtr = lbPtr + 256, emPtr = lePtr + 256, lcPtr = emPtr + 256;
  W.ex.init(SEED | 0, SEA | 0, idsPtr, IDS_REAL.length, flagsPtr, uvPtr, lbPtr, lePtr, emPtr, lcPtr);
  // 清空 GEN 区（后续 gen_terrain 会整块重写，但首次复制前必须无残留表数据）
  W.gen.fill(0);
}
