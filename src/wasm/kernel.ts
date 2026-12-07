/* wasm 体素内核纯加载器（无 DOM/atlas 依赖——worker 与主线程共用）
 * 手写 ABI：offsets() 返回绝对线性内存地址；init() 接收方块表（scratch 位于 GEN 区）
 * 注意：任何 wasm 侧堆分配都可能 grow 内存并 detach 旧视图，故视图统一经 rebuildViews 重建
 */
import wasmUrl from './mcvoxel.wasm?url';
import { GEN_IDS } from '../blocktables';
import { ATLAS_COLS, ATLAS_ROWS } from '../tileuv';
import { BLOCKS, OPAQUE, isPlant, isTorch, isRedstoneTorch, isRedstoneDetail, LC_T, EMISSION, lightBlocks, lightExtra,
  WATER, GLASS, GLOWSTONE, CANDLE, KERNEL_ID_COUNT } from '../blocks';
import type { VoxelKernel } from '../types';

interface KernelExports {
  memory: WebAssembly.Memory;
  offsets(): number;
  abi_version?(): number;
  height_at(x: number, z: number): number;
  biome_at(x: number, z: number): number;
  tree_at(x: number, z: number): number;
  gen_terrain(cx: number, cz: number): void;
  relight(cx: number, cz: number, hmax: number): number;
  delta_light(cx: number, cz: number, hmax: number, wx: number, wy: number, wz: number): number;
  mesh_chunk(...args: number[]): number;
  init(...args: number[]): void;
  // 图集布局下发/回读（Rust 侧不再自带第二份 ATLAS_COLS/ROWS 常量）
  set_atlas_layout?(cols: number, rows: number): number;
  atlas_layout?(): number;
}
interface KernelViews {
  buffer: ArrayBuffer;
  data: Uint16Array; light: Uint8Array; rdata: Uint16Array; rsky: Uint8Array; rblk: Uint8Array; gen: Uint16Array;
  oPos: Float32Array; oShade: Float32Array; oSkyl: Float32Array; oBlockl: Float32Array; oUv: Float32Array; oInd: Uint32Array;
  wPos: Float32Array; wShade: Float32Array; wSkyl: Float32Array; wBlockl: Float32Array; wUv: Float32Array; wInd: Uint32Array;
  counts: Int32Array; emit: Uint8Array; emitF32: Float32Array;
}

// ID 顺序契约（与 rust/mcvoxel/src/mesher.rs 顶部一致）：索引 0..36 = 方块 ID 0..36，索引 37 = TORCH(41)，
// 索引 38..40 = GOLD_ORE(49)/COPPER_ORE(50)/EMERALD_ORE(51)、索引 41 = LAPIS_ORE(251)（worldgen.rs 矿石/青金石分支使用）
const IDS_REAL = GEN_IDS;

const DATA_CELLS = 16 * 16 * 512;
const DATA_SZ = DATA_CELLS * 2; // 第0波：u16 方块数据（字节）
const EMITTER_STRIDE = 20;
const ABI_VERSION = 3; // 第0波：u16 数据 + 2048 项内核表 + init 追加 table_n

export async function loadKernel(seed: number, sea: number): Promise<VoxelKernel> {
  const res = await fetch(wasmUrl);
  if (!res.ok) throw new Error('wasm fetch ' + res.status);
  const wasmBytes = new Uint8Array(await res.arrayBuffer());
  let sum = 0; for (let i = 0; i < wasmBytes.length; i += 997) sum = (sum + wasmBytes[i] * (i + 1)) >>> 0;
  globalThis.__wasmCheck = { len: wasmBytes.length, sum };
  const { instance } = await WebAssembly.instantiate(wasmBytes, {});
  const ex = instance.exports as unknown as KernelExports;
  const offPtr = ex.offsets() * 1;
  const off = new Int32Array(ex.memory.buffer, offPtr, 22);
  if (typeof ex.abi_version === 'function' && ex.abi_version() !== ABI_VERSION) throw new Error('wasm ABI version mismatch');
  // 图集布局的权威只有 src/tileuv.ts 一处：装载时下发并回读校验，改布局漏同步 Rust 会在此立刻失败，
  // 而不是在远处图块上静默错块。旧内核（无此导出）沿用其编译期常量，保持向后兼容。
  if (typeof ex.set_atlas_layout === 'function' && typeof ex.atlas_layout === 'function') {
    if (ex.set_atlas_layout(ATLAS_COLS, ATLAS_ROWS) !== 0) {
      throw new Error('wasm set_atlas_layout rejected ' + ATLAS_COLS + 'x' + ATLAS_ROWS);
    }
    const packed = ex.atlas_layout() >>> 0;
    if ((packed >>> 16) !== ATLAS_COLS || (packed & 0xffff) !== ATLAS_ROWS) {
      throw new Error(`wasm atlas layout mismatch: ${packed >>> 16}x${packed & 0xffff} != ${ATLAS_COLS}x${ATLAS_ROWS}`);
    }
  }
  const [O_DATA, O_LIGHT, O_RDATA, O_RSKY, O_RBLK, , O_GEN,
    O_OPOS, O_OSHADE, O_OSKYL, O_OBLOCKL, O_OUV, O_OIND,
    O_WPOS, O_WSHADE, O_WSKYL, O_WBLOCKL, O_WUV, O_WIND,
    O_COUNTS, O_EMIT, MAX_EMIT] = Array.from(off);
  const offsets = Array.from(off).slice(0, -1) as number[];
  for (let i = 1; i < offsets.length; i++) if (offsets[i] < offsets[i - 1]) throw new Error('wasm offsets overlap');
  if (O_EMIT + MAX_EMIT * EMITTER_STRIDE > offPtr || offPtr + off.byteLength > ex.memory.buffer.byteLength) throw new Error('wasm emitter/table overflow');

  const views = { buffer: ex.memory.buffer } as KernelViews;
  function rebuildViews() {
    const b = ex.memory.buffer;
    views.buffer = b;
    const u8 = (o: number, n: number) => new Uint8Array(b, o, n);
    const f32 = (o: number, n: number) => new Float32Array(b, o, n);
    const u32 = (o: number, n: number) => new Uint32Array(b, o, n);
    // 第0波：data/gen/rdata 为 u16 视图；light/rsky/rblk 仍 u8（每格 1 字节）
    views.data = new Uint16Array(b, O_DATA, 9 * DATA_CELLS);
    views.light = u8(O_LIGHT, 9 * DATA_CELLS);
    views.rdata = new Uint16Array(b, O_RDATA, 48 * 48 * 512);
    views.rsky = u8(O_RSKY, 48 * 48 * 512);
    views.rblk = u8(O_RBLK, 48 * 48 * 512);
    views.gen = new Uint16Array(b, O_GEN, DATA_CELLS);
    views.oPos = f32(O_OPOS, 300000 * 3); views.oShade = f32(O_OSHADE, 300000); views.oSkyl = f32(O_OSKYL, 300000);
    views.oBlockl = f32(O_OBLOCKL, 300000); views.oUv = f32(O_OUV, 300000 * 2); views.oInd = u32(O_OIND, 75000 * 6);
    views.wPos = f32(O_WPOS, 65536 * 3); views.wShade = f32(O_WSHADE, 65536); views.wSkyl = f32(O_WSKYL, 65536);
    views.wBlockl = f32(O_WBLOCKL, 65536); views.wUv = f32(O_WUV, 65536 * 2); views.wInd = u32(O_WIND, 16384 * 6);
    views.counts = new Int32Array(b, O_COUNTS, 4);
    views.emit = u8(O_EMIT, MAX_EMIT * EMITTER_STRIDE); views.emitF32 = f32(O_EMIT, MAX_EMIT * (EMITTER_STRIDE / 4));
  }
  rebuildViews();

  const K: VoxelKernel & { ex: KernelExports; mem: WebAssembly.Memory } = {
    ex, mem: ex.memory, offs: { O_GEN }, seed, sea, maxEmit: MAX_EMIT,
    ensureViews() { if (ex.memory.buffer !== views.buffer) rebuildViews(); },
    get rdata() { return views.rdata; }, get rsky() { return views.rsky; }, get rblk() { return views.rblk; },
    get data() { return views.data; }, get light() { return views.light; }, get gen() { return views.gen; },
    get oPos() { return views.oPos; }, get oShade() { return views.oShade; }, get oSkyl() { return views.oSkyl; },
    get oBlockl() { return views.oBlockl; }, get oUv() { return views.oUv; }, get oInd() { return views.oInd; },
    get wPos() { return views.wPos; }, get wShade() { return views.wShade; }, get wSkyl() { return views.wSkyl; },
    get wBlockl() { return views.wBlockl; }, get wUv() { return views.wUv; }, get wInd() { return views.wInd; },
    get counts() { return views.counts; }, get emit() { return views.emit; }, get emitF32() { return views.emitF32; },
    heightAt: (x: number, z: number) => ex.height_at(x | 0, z | 0),
    biomeAt: (x: number, z: number) => ex.biome_at(x | 0, z | 0), // 0 plains 1 snow 2 swamp 3 jungle
    treeAt: (x: number, z: number) => ex.tree_at(x | 0, z | 0),
    genTerrain: (cx: number, cz: number) => { ex.gen_terrain(cx | 0, cz | 0); K.ensureViews(); return K.gen; },
    relight: (cx: number, cz: number, hmax: number) => { K.ensureViews(); return ex.relight(cx | 0, cz | 0, hmax | 0); },
    deltaLight: (cx: number, cz: number, hmax: number, wx: number, wy: number, wz: number) => {
      K.ensureViews();
      return ex.delta_light(cx | 0, cz | 0, hmax | 0, wx | 0, wy | 0, wz | 0);
    },
    meshChunk: (cx: number, cz: number, ytop: number, my: number[], ll: number[]) => {
      K.ensureViews();
      return ex.mesh_chunk(cx | 0, cz | 0, ytop | 0, my[0], my[1], my[2], my[3], my[4], my[5], my[6], my[7], my[8],
        ll[0], ll[1], ll[2], ll[3], ll[4], ll[5], ll[6], ll[7], ll[8]);
    },
  };

  // —— 方块表构建 + init（第0波：KERNEL_ID_COUNT 条，u16 ID 全域索引）——
  const flags = new Uint32Array(KERNEL_ID_COUNT);
  for (let t = 0; t < KERNEL_ID_COUNT; t++) {
    let f = 0;
    if (OPAQUE[t]) f |= 1;
    if (isPlant(t)) f |= 2;
    if (isTorch(t) || isRedstoneTorch(t)) f |= 4; // 火把族（含红石火把：同一几何，站立式）
    if (t === GLOWSTONE) f |= 8;
    if (t === WATER) f |= 16;
    if (t === GLASS) f |= 32;
    if (t === CANDLE) f |= 64;
    if (isRedstoneDetail(t)) f |= 128; // 非整格红石元件（线/火把/拉杆/按钮）：走 emit_special
    flags[t] = f;
  }
  const uv = new Float32Array(KERNEL_ID_COUNT * 6 * 4);
  for (let t = 0; t < KERNEL_ID_COUNT; t++) {
    const B = BLOCKS[t];
    if (!B || !B.tiles) continue;
    // 图集"单元格坐标"（贪心合并用）：整数部分 = 贴图格 (cx, ROWS-1-cy)，小数部分 = 块内局部 [0,1]。
    // 材质端以 floor/fract 重映射回图集内部（(floor+0.25+fract*0.5)/(COLS,ROWS)），逐块纹理重复不变。
    // 行数必须取 ATLAS_ROWS（8 列 × 16 行图集扩容后，硬编码 8 行会把第 8 行以后的图块映射到图集外）。
    for (let f = 0; f < 6; f++) {
      const tt = B.tiles[f] ?? 0;
      const cx = tt % ATLAS_COLS, cy = (tt / ATLAS_COLS) | 0;
      const b = (t * 6 + f) * 4;
      uv[b] = cx; uv[b + 1] = ATLAS_ROWS - 1 - cy; uv[b + 2] = cx + 1; uv[b + 3] = ATLAS_ROWS - cy;
    }
  }
  const lb = new Uint8Array(KERNEL_ID_COUNT), le = new Uint8Array(KERNEL_ID_COUNT), em = new Uint8Array(KERNEL_ID_COUNT);
  for (let t = 0; t < KERNEL_ID_COUNT; t++) {
    lb[t] = lightBlocks(t) ? 1 : 0;
    le[t] = lightExtra(t) | 0;
    em[t] = EMISSION[t] | 0;
  }
  const lcf = new Float32Array(LC_T);
  // 表拷入 wasm 内存 scratch（第0波：约 196KB+8KB > GEN 区 256KB？——GEN 区 = DATA_SZ = 256KB，
  // 表合计 = 2048*4 + 2048*24*4 + 2048*3 ≈ 212KB < 256KB；init 后整块清零归 gen_terrain 使用）
  const scratchBase: number = K.offs.O_GEN;
  let o = scratchBase;
  new Int32Array(ex.memory.buffer, o, IDS_REAL.length).set(IDS_REAL);
  o += IDS_REAL.length * 4;
  const N = KERNEL_ID_COUNT;
  new Uint32Array(ex.memory.buffer, o, N).set(flags); o += N * 4;
  new Float32Array(ex.memory.buffer, o, N * 6 * 4).set(uv); o += N * 6 * 4;
  new Uint8Array(ex.memory.buffer, o, N).set(lb); o += N;
  new Uint8Array(ex.memory.buffer, o, N).set(le); o += N;
  new Uint8Array(ex.memory.buffer, o, N).set(em); o += N;
  new Float32Array(ex.memory.buffer, o, 16).set(lcf); o += 16 * 4;
  const idsPtr = scratchBase, flagsPtr = idsPtr + IDS_REAL.length * 4, uvPtr = flagsPtr + N * 4;
  const lbPtr = uvPtr + N * 6 * 4, lePtr = lbPtr + N, emPtr = lePtr + N, lcPtr = emPtr + N;
  ex.init(seed | 0, sea | 0, idsPtr, IDS_REAL.length, flagsPtr, uvPtr, lbPtr, lePtr, emPtr, lcPtr, N);
  // 清空 GEN 区（首次复制前必须无残留表数据）
  K.gen.fill(0);
  return K;
}
