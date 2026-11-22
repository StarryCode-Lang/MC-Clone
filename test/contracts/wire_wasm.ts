/* 契约测试：红石线形状贴图的 JS↔WASM 双实现守护（docs/remaining-issues.md §1.4）
 *
 * 背景：红石线连接形状由 (亮度档 5 × 邻接掩码 16) = 80 张图集 tile 表达，账本 [609, 688]。
 *   JS 唯一实现：src/blocktables.ts 的 wireShapeBandOf / wireShapeBaseTile / wireShapeTile；
 *   src/blocks.ts 把基址写进 BLOCKS[t].tiles[1]（face 1 = -x，Detail 几何不消费该面），
 *   src/wasm/kernel.ts 按六面 tile 建 UVT 表传入 wasm；
 *   rust/mcvoxel/src/mesher.rs 的 wire_shape_base 从 UVT face1 反解基 tile，只加邻接掩码。
 * 本契约守护的正是这条「JS 注册表 → UVT → Rust 反解」参数化链路：
 *   1. 基址/档位：WIRE_SHAPE_TILE_BASE=609、END=688、5 档、档间隔 16、旧 221 归无电档；
 *   2. UVT 往返：kernel.ts 的六面 UV 表（cell 坐标）经 rust wire_shape_base 同式反解必须回到基 tile；
 *   3. 真实 wasm：实例化 mcvoxel.wasm，按 kernel.ts 同式构造 2048 项内核表，5×1×5 小世界，
 *      5 亮度档（含旧 221）× 16 邻接掩码逐格网格化，解析输出顶点 UV，断言红石线形状 tile
 *      == wireShapeTile(t, mask)，且落在 609..688。
 *
 * 前置（重建 wasm 后必须重跑本契约）：node tools/build_wasm.mjs
 * 运行：node test/contracts/wire_wasm.ts
 *
 * 运行方式（自打包，同 water_chest.ts）：src 模块以无扩展名说明符互相引用、config.ts 顶层
 * 访问 location/localStorage，Node 原生 import 无法解析，用项目 rolldown 打包为单文件 ESM
 * 再 import。blocks/blocktables 均为纯数据（config + 族数据模块，无 three/DOM 运行时依赖），
 * 仅需浏览器全局 shim。wasm 构建产物用 readFileSync 实例化。
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const tmpDir = path.join(root, 'node_modules', `.tmp-contracts.${process.pid}`);
mkdirSync(tmpDir, { recursive: true });

/* —— 虚拟打包入口：只聚合被测符号（无顶层逻辑）—— */
const entryPath = path.join(tmpDir, 'wire_wasm_entry.ts');
writeFileSync(entryPath, `
import * as B from '../../src/blocks';
import * as BT from '../../src/blocktables';
import { tileUV, tileCell, ATLAS_COLS, ATLAS_ROWS } from '../../src/tileuv';
export { B, BT, tileUV, tileCell, ATLAS_COLS, ATLAS_ROWS };
`);

/* —— 浏览器全局 shim（config.ts 顶层需要 location/localStorage）—— */
const BANNER = `
globalThis.location = new URL('http://localhost/?seed=1337');
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.window = globalThis;
const fakeEl = () => ({ appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  style: {}, dataset: {}, setAttribute() {}, getContext: () => null, width: 0, height: 0 });
globalThis.document = { getElementById: () => fakeEl(), createElement: () => fakeEl(), pointerLockElement: null,
  addEventListener() {}, removeEventListener() {} };
`;

const { rolldown } = await import('rolldown');
const built = await rolldown({
  input: { wire_wasm: entryPath },
  platform: 'node',
  transform: { typescript: { onlyRemoveTypeImports: true } },
});
const gen = await built.generate({ format: 'esm', banner: BANNER });
await built.close();
const bundlePath = path.join(tmpDir, 'wire_wasm.mjs');
writeFileSync(bundlePath, gen.output[0].code);

const M = await import(pathToFileURL(bundlePath).href);
const { B, BT, tileUV, ATLAS_COLS, ATLAS_ROWS } = M as {
  B: typeof import('../../src/blocks');
  BT: typeof import('../../src/blocktables');
  tileUV: (t: number) => [number, number, number, number];
  ATLAS_COLS: number;
  ATLAS_ROWS: number;
};

let checks = 0;
function check(ok: boolean, message: string) { checks++; assert.ok(ok, message); }

/* ============================================================
   1. 常量账本与亮度档映射（JS 权威实现）
============================================================ */
const WIRE_BASE = BT.WIRE_SHAPE_TILE_BASE;
const WIRE_END = BT.WIRE_SHAPE_TILE_END;
check(WIRE_BASE === 609, 'WIRE_SHAPE_TILE_BASE = 609');
check(WIRE_END === 688, 'WIRE_SHAPE_TILE_END = 688');
check(BT.WIRE_SHAPE_BANDS === 5, 'WIRE_SHAPE_BANDS = 5');
check(WIRE_END - WIRE_BASE + 1 === BT.WIRE_SHAPE_BANDS * 16, 'tile ledger = 5 bands × 16 masks = 80 tiles');

/** 五个亮度档的代表 ID：旧 221（无电档）+ RS_WIRE+0/1/5/9/13（0..4 档）。 */
const BAND_IDS = [BT.RS_WIRE_LEGACY, BT.RS_WIRE, BT.RS_WIRE + 1, BT.RS_WIRE + 5, BT.RS_WIRE + 9, BT.RS_WIRE + 13];
const EXPECTED_BASES = [609, 609, 625, 641, 657, 673];
for (let k = 0; k < BAND_IDS.length; k++) {
  check(BT.wireShapeBaseTile(BAND_IDS[k]) === EXPECTED_BASES[k],
    `base tile of id ${BAND_IDS[k]} = ${EXPECTED_BASES[k]} (band ${BT.wireShapeBandOf(BAND_IDS[k])})`);
}
check(BT.wireShapeBandOf(BT.RS_WIRE_LEGACY) === 0, 'legacy 221 maps to band 0 (same as RS_WIRE+0)');
check(BT.wireShapeBandOf(BT.RS_WIRE + 4) === 1 && BT.wireShapeBandOf(BT.RS_WIRE + 5) === 2,
  'band boundary: level 1-4 → band 1, level 5-8 → band 2');
check(BT.wireShapeBandOf(BT.RS_WIRE + 12) === 3 && BT.wireShapeBandOf(BT.RS_WIRE + 13) === 4,
  'band boundary: level 9-12 → band 3, level 13-15 → band 4');
check(BT.wireShapeBaseTile(BT.RS_WIRE + 15) + 15 === WIRE_END, 'band 4 mask 15 = WIRE_SHAPE_TILE_END');

/* ============================================================
   2. wasm 内核装载 + 与 src/wasm/kernel.ts 同式的内核表构建
============================================================ */
const wasmPath = path.join(root, 'src', 'wasm', 'mcvoxel.wasm');
const wasmBytes = readFileSync(wasmPath);
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const ex = instance.exports as unknown as {
  memory: WebAssembly.Memory;
  abi_version(): number;
  offsets(): number;
  init(...a: number[]): void;
  mesh_chunk(...a: number[]): number;
};
check(typeof ex.abi_version === 'function' && ex.abi_version() === 3,
  'wasm ABI version = 3（kernel.ts ABI_VERSION）');

const DSZ_CELLS = 16 * 16 * 512;
const DSZ = DSZ_CELLS * 2; // u16 数据区字节数
const OFF = Array.from(new Int32Array(ex.memory.buffer, ex.offsets(), 22));
const O_DATA = OFF[0], O_LIGHT = OFF[1], O_GEN = OFF[6];
const O_OPOS = OFF[7], O_OSHADE = OFF[8], O_OSKYL = OFF[9], O_OBLOCKL = OFF[10], O_OUV = OFF[11], O_OIND = OFF[12];
const O_COUNTS = OFF[19];

// kernel.ts:110-160 的同式构建（第0波：KERNEL_ID_COUNT 条，u16 ID 全域索引）
const N = B.KERNEL_ID_COUNT;
const IDS = BT.GEN_IDS;
const flags = new Uint32Array(N);
for (let t = 0; t < N; t++) {
  let f = 0;
  if (B.OPAQUE[t]) f |= 1;
  if (B.isPlant(t)) f |= 2;
  if (B.isTorch(t) || B.isRedstoneTorch(t)) f |= 4;
  if (t === B.GLOWSTONE) f |= 8;
  if (t === B.WATER) f |= 16;
  if (t === B.GLASS) f |= 32;
  if (t === B.CANDLE) f |= 64;
  if (B.isRedstoneDetail(t)) f |= 128; // 非整格红石元件 → emit_special
  flags[t] = f;
}
const uv = new Float32Array(N * 6 * 4);
for (let t = 0; t < N; t++) {
  const def = B.BLOCKS[t];
  if (!def || !def.tiles) continue;
  for (let f = 0; f < 6; f++) {
    const tt = def.tiles[f] ?? 0;
    const cx = tt % ATLAS_COLS, cy = (tt / ATLAS_COLS) | 0;
    const base = (t * 6 + f) * 4;
    uv[base] = cx; uv[base + 1] = ATLAS_ROWS - 1 - cy; uv[base + 2] = cx + 1; uv[base + 3] = ATLAS_ROWS - cy;
  }
}
const lb = new Uint8Array(N), le = new Uint8Array(N), em = new Uint8Array(N);
for (let t = 0; t < N; t++) {
  lb[t] = B.lightBlocks(t) ? 1 : 0;
  le[t] = B.lightExtra(t) | 0;
  em[t] = B.EMISSION[t] | 0;
}
const lcf = new Float32Array(B.LC_T);
{
  const mem = ex.memory.buffer;
  let o = O_GEN;
  new Int32Array(mem, o, IDS.length).set(IDS); o += IDS.length * 4;
  new Uint32Array(mem, o, N).set(flags); o += N * 4;
  new Float32Array(mem, o, N * 6 * 4).set(uv); o += N * 6 * 4;
  new Uint8Array(mem, o, N).set(lb); o += N;
  new Uint8Array(mem, o, N).set(le); o += N;
  new Uint8Array(mem, o, N).set(em); o += N;
  new Float32Array(mem, o, 16).set(lcf); o += 16 * 4;
  const idsPtr = O_GEN, flagsPtr = idsPtr + IDS.length * 4, uvPtr = flagsPtr + N * 4;
  const lbPtr = uvPtr + N * 6 * 4, lePtr = lbPtr + N, emPtr = lePtr + N, lcPtr = emPtr + N;
  ex.init(1337, 34, idsPtr, IDS.length, flagsPtr, uvPtr, lbPtr, lePtr, emPtr, lcPtr, N);
}

/* —— UVT 往返：rust wire_shape_base 同式从 face1（-x）反解 cell 坐标 → tile —— */
function tileFromUvtFace1(t: number): number {
  const b = t * 6 * 4 + 4;
  const cx = Math.round(uv[b]);
  const cy = ATLAS_ROWS - 1 - Math.round(uv[b + 1]);
  return cy * ATLAS_COLS + cx;
}
for (let id = BT.RS_WIRE; id <= BT.RS_WIRE_END; id++) {
  check(tileFromUvtFace1(id) === BT.wireShapeBaseTile(id),
    `UVT face1 round-trip for wire id ${id}: ${tileFromUvtFace1(id)} == wireShapeBaseTile`);
}
check(tileFromUvtFace1(BT.RS_WIRE_LEGACY) === BT.wireShapeBaseTile(BT.RS_WIRE_LEGACY),
  'UVT face1 round-trip for legacy 221 = band 0 base');

/* ============================================================
   3. 5×1×5 小世界网格化（真实 wasm）
============================================================ */
type Region = Uint16Array[];
const makeRegion = (): Region => Array.from({ length: 9 }, () => new Uint16Array(DSZ_CELLS));
const rSet = (r: Region, wx: number, wy: number, wz: number, t: number) => {
  const k = ((wx >> 4) + 1) + ((wz >> 4) + 1) * 3;
  r[k][(wx & 15) + (wz & 15) * 16 + wy * 256] = t;
};

interface Quad { corners: number[][]; uv: number[][]; tile: number }

/** 从四边形 UV 包围盒反解形状 tile：逐一比对账本 [609,688] 的 tileUV 矩形
 *  （rust mesher.rs tile_uv 与 src/tileuv.ts tileUV 同式，故矩形应逐值相等）。 */
function tileFromUvRect(us: number[], vs: number[]): number {
  const u0 = Math.min(...us), u1 = Math.max(...us);
  const v0 = Math.min(...vs), v1 = Math.max(...vs);
  for (let tile = WIRE_BASE; tile <= WIRE_END; tile++) {
    const [tu0, tv0, tu1, tv1] = tileUV(tile);
    if (Math.abs(u0 - tu0) < 1e-5 && Math.abs(v0 - tv0) < 1e-5 &&
        Math.abs(u1 - tu1) < 1e-5 && Math.abs(v1 - tv1) < 1e-5) return tile;
  }
  return -1; // 不落在红石线形状账本内
}

function runWasm(r: Region, yTop: number): Quad[] {
  const mem = ex.memory.buffer;
  for (let k = 0; k < 9; k++) new Uint16Array(mem, O_DATA + k * DSZ, DSZ_CELLS).set(r[k]);
  new Uint8Array(mem, O_LIGHT, 9 * DSZ_CELLS).fill(0); // 无光照 → 与 ll=0 的 0xF0 路径一致
  const my = [32, 32, 32, 32, yTop - 1, 32, 32, 32, 32];
  const rc = ex.mesh_chunk(0, 0, yTop, my[0], my[1], my[2], my[3], my[4], my[5], my[6], my[7], my[8],
    0, 0, 0, 0, 0, 0, 0, 0, 0);
  if (rc !== 0) throw new Error('mesh_chunk rc=' + rc);
  const counts = new Int32Array(ex.memory.buffer, O_COUNTS, 4);
  const vCount = counts[0], fCount = counts[1];
  const m2 = ex.memory.buffer;
  const pos = new Float32Array(m2, O_OPOS, vCount * 3);
  const uvA = new Float32Array(m2, O_OUV, vCount * 2);
  const ind = new Uint32Array(m2, O_OIND, fCount * 6);
  const out: Quad[] = [];
  for (let q = 0; q < fCount; q++) {
    const v = [ind[q * 6], ind[q * 6 + 1], ind[q * 6 + 2], ind[q * 6 + 5]]; // 四角循环序
    const us: number[] = [], vs: number[] = [];
    for (const vi of v) { us.push(uvA[vi * 2]); vs.push(uvA[vi * 2 + 1]); }
    out.push({
      corners: v.map(vi => [pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2]]),
      uv: v.map(vi => [uvA[vi * 2], uvA[vi * 2 + 1]]),
      tile: tileFromUvRect(us, vs),
    });
  }
  return out;
}

// 四邻使用不同亮度档/旧 ID 的红石线，验证 rust is_wire_id 通过 UVT 基址识别全族（而非单一 ID 特判）
const NEIGHBOR_IDS = [BT.RS_WIRE, BT.RS_WIRE + 5, BT.RS_WIRE + 13, BT.RS_WIRE_LEGACY];
/** 中心 (2,0,2) 放 centerId，按 mask bit 放四邻（bit0=+x 1=-x 2=+z 3=-z）。 */
function buildWorld(centerId: number, mask: number): Region {
  const r = makeRegion();
  rSet(r, 2, 0, 2, centerId);
  if (mask & 1) rSet(r, 3, 0, 2, NEIGHBOR_IDS[0]);
  if (mask & 2) rSet(r, 1, 0, 2, NEIGHBOR_IDS[1]);
  if (mask & 4) rSet(r, 2, 0, 3, NEIGHBOR_IDS[2]);
  if (mask & 8) rSet(r, 2, 0, 1, NEIGHBOR_IDS[3]);
  return r;
}

const TOL = 1e-4;
/** 中心线的顶面（y=1/16，footprint x/z∈[2,3]）——唯一属于中心格的判别面（邻格顶面越出 footprint）。 */
function centerTop(quads: Quad[]): Quad | undefined {
  return quads.find(q => q.corners.every(c =>
    Math.abs(c[1] - 0.0625) < TOL &&
    c[0] >= 2 - TOL && c[0] <= 3 + TOL &&
    c[2] >= 2 - TOL && c[2] <= 3 + TOL));
}

/* —— 3a. 亮度档 × 16 掩码矩阵 —— */
for (let bi = 0; bi < BAND_IDS.length; bi++) {
  const id = BAND_IDS[bi];
  const base = BT.wireShapeBaseTile(id);
  for (let mask = 0; mask < 16; mask++) {
    const quads = runWasm(buildWorld(id, mask), 2);
    const top = centerTop(quads);
    check(!!top, `id ${id} mask ${mask}: center wire emits a top face`);
    const expected = BT.wireShapeTile(id, mask);
    check(top!.tile === expected,
      `id ${id} mask ${mask}: shape tile ${top!.tile} == wireShapeTile(${id}, ${mask}) = ${expected}`);
    check(top!.tile >= WIRE_BASE && top!.tile <= WIRE_END,
      `id ${id} mask ${mask}: tile ${top!.tile} inside ledger [609,688]`);
    const xs = top!.corners.map(c => c[0]), zs = top!.corners.map(c => c[2]);
    check(Math.min(...xs) === 2 && Math.max(...xs) === 3 && Math.min(...zs) === 2 && Math.max(...zs) === 3,
      `id ${id} mask ${mask}: wire top face keeps full 1×1 footprint`);
    if (mask === 0) {
      // 孤立线：世界里只有这一根线，5 面盒体应全部使用同一形状 tile
      check(quads.length === 5 && quads.every(q => q.tile === expected),
        `id ${id} mask 0 (isolated): 5 faces all use base tile ${base}`);
    }
  }
}

/* —— 3b. 全 17 个强度 ID + 旧 221 的整族扫描（固定掩码 0b0101 / 0b1111）—— */
for (let mask of [0b0101, 0b1111]) {
  for (let id = BT.RS_WIRE; id <= BT.RS_WIRE_END; id++) {
    const top = centerTop(runWasm(buildWorld(id, mask), 2));
    check(!!top && top.tile === BT.wireShapeTile(id, mask),
      `sweep id ${id} mask ${mask}: tile == wireShapeTile = ${BT.wireShapeTile(id, mask)} (got ${top?.tile})`);
  }
  const top = centerTop(runWasm(buildWorld(BT.RS_WIRE_LEGACY, mask), 2));
  check(!!top && top.tile === BT.wireShapeTile(BT.RS_WIRE_LEGACY, mask),
    `sweep legacy 221 mask ${mask}: tile == wireShapeTile = ${BT.wireShapeTile(BT.RS_WIRE_LEGACY, mask)} (got ${top?.tile})`);
}

/* —— 3c. 五档基址间隔 16：同掩码下相邻亮度档的 tile 恰差 16 —— */
for (let mask = 0; mask < 16; mask++) {
  const tiles = BAND_IDS.slice(1).map(id => centerTop(runWasm(buildWorld(id, mask), 2))!.tile);
  const step = (k: number) => tiles[k + 1] - tiles[k];
  check(step(0) === 16 && step(1) === 16 && step(2) === 16 && step(3) === 16,
    `mask ${mask}: five band bases are 16 apart (${tiles.join(',')})`);
}

try { rmSync(bundlePath, { force: true }); rmSync(entryPath, { force: true }); } catch { /* 清理失败不影响契约结果 */ }
console.log(JSON.stringify({ checks, wasmBytes: wasmBytes.length, base: WIRE_BASE, end: WIRE_END, status: 'PASS' }));
